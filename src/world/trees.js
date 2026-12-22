// Modelled trees near the camera.  The ground plan's 147,000 trees are flat cards (src/world/ground.js), which
// read well across a park or down an avenue but flat as stage scenery up close.  Within about a hundred metres of
// the camera each tree is drawn instead as a modelled tree (tools/blender/trees_kit.py) of its crown shape (round,
// oval, airy, conifer), scaled by its own crown radius and height, turned by its own seed, lit in the hour's two
// tones with an ink rim, and casting a real shadow on the street.  The nearest few dozen get the detailed model.
//
// The hand-over never pops: both the cards and the models fade through the same dither over the last
// fourteen metres of the near radius, the cards keeping the inside of each dot and the models the outside, so
// across that band every pixel shows exactly one of them.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { INK_GLSL } from './sky.js';
import { lineUniforms } from './inklines.js';
import { CASTER_LAYER } from './shadows.js';

const SHAPES = ['round', 'oval', 'airy', 'conifer'];
const NEAR_R = 110; // metres (horizontal) inside which trees are modelled
const HI_R = 42; // ... and the detailed model inside this
const CAP = 300; // at most this many modelled trees; in a dense park the radius shrinks to fit
const HI_CAP = 64;
const CELL = 64;
const FADE = 14; // the hand-over band at the edge of the near radius

export class NearTrees {
  /** list: the plan's trees as (x, z, crown radius, height, shape) runs; nearR: the uniform the cards read. */
  constructor(scene, env, list, nearR) {
    this.scene = scene;
    this.env = env;
    this.list = list;
    this.nearR = nearR;
    this.meshes = [];
    this.enabled = true;
    this._last = { x: 1e9, z: 1e9, y: 1e9, t: 0 };
    // room for every tree in reach even in the thickest woods (about 1,500 within 110 m), so the nearest are
    // always the ones kept
    this._sel = new Int32Array(12000);
    this._dist = new Float32Array(12000);
    // a grid of 64 m cells over the island so a query touches only the cells in reach
    const n = list.length / 5;
    const cells = new Map();
    for (let i = 0; i < n; i++) {
      const k = this._key(Math.floor(list[i * 5] / CELL), Math.floor(list[i * 5 + 1] / CELL));
      let c = cells.get(k);
      if (!c) cells.set(k, (c = []));
      c.push(i);
    }
    this.cells = new Map();
    for (const [k, v] of cells) this.cells.set(k, Int32Array.from(v));
  }

  _key(ix, iz) {
    return (ix + 4096) * 8192 + (iz + 4096);
  }

  async load() {
    const gltf = await new GLTFLoader().loadAsync('assets/models/trees.glb').catch(() => null);
    if (!gltf) return;
    gltf.scene.updateMatrixWorld(true);
    const u = this.env.uniforms;
    this.material = new THREE.ShaderMaterial({
      uniforms: { ...u, ...lineUniforms, uNearR: this.nearR, uShape: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float aRole;
        varying vec3 vN; varying vec3 vBall; varying vec3 vW; varying float vDepth; varying float vRole; varying float vSeed; varying float vNearF; varying vec2 vNdc;
        uniform float uNearR;
        void main(){
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
          vBall = mat3(modelMatrix) * mat3(instanceMatrix) * vec3(position.x, (position.y - 6.4) * .9, position.z);
          vW = wp.xyz; vRole = aRole;
          vSeed = fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453);
          vNearF = smoothstep(uNearR - ${FADE.toFixed(1)}, uNearR, length(cameraPosition.xz - root.xz));
          vec4 mv = viewMatrix * wp; vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
          vNdc = gl_Position.xy / gl_Position.w;
        }`,
      fragmentShader: /* glsl */ `precision highp float;
        varying vec3 vN; varying vec3 vBall; varying vec3 vW; varying float vDepth; varying float vRole; varying float vSeed; varying float vNearF; varying vec2 vNdc;
        uniform vec2 uRes; uniform float uShape;
        ${INK_GLSL}
        void main(){
          // the edge of the near radius: the cards keep the inside of each dither cell, the models the rest
          if (vNearF > 0.0 && fade(vNearF) > .5) discard;
          vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
          float l = dot(n, uSunDir);
          vec3 c;
          if (vRole < .5) {
            c = l > .1 ? mix(uDeep, uPark, .35) : uDeep;  // bark
          } else {
            vec3 lit = uShape > 1.5 && uShape < 2.5 ? mix(uParkLit, uLit, .18) : uParkLit;
            vec3 dark = uShape > 2.5 ? mix(uPark, uDeep, .28) : uPark;
            // the crown is lit as one mass, a cap of light over a body of shade that only follows its clumps a little;
            // the shadow asked for is a building's, from clear of the crown, so its own leaves never streak it
            float cap = dot(normalize(mix(normalize(vBall), n, .42)), normalize(uSunDir + vec3(0.0, .35, 0.0)));
            float sun = cap > .3 ? sunLight(vW + uSunDir * 7.0, n) : 0.0;
            c = sun > .5 ? lit : dark;
            // one tree in five is a darker species or in deeper shade
            c = mix(c, mix(uPark, uDeep, .25), step(.78, fract(vSeed * 7.13)) * .45);
            // the ink rim, where the crown turns away from the eye
            float rim = 1.0 - abs(dot(n, v));
            c = mix(c, mix(uPark, uDeep, .45), step(.9, rim) * .7);
          }
          // close to the camera a tree dissolves through a dither instead of filling the screen
          float near = 1.0 - smoothstep(4.5, 5.5, vDepth);
          if (near > 0.0 && fade(1.0 - near) < .5) discard;
          // trees between the camera and the hero open up so the hero is never lost
          vec2 dv = (vNdc - uHero.xy) * vec2(uRes.x / uRes.y, 1.0);
          float clear = (1.0 - smoothstep(uHero.w * .93, uHero.w, length(dv))) * step(vDepth, uHero.z - 1.0);
          if (clear > 0.0 && fade(1.0 - clear) < .5) discard;
          gl_FragColor = vec4(air(c, hazeAmount(vDepth) * .94), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    SHAPES.forEach((shape, si) => {
      for (const lod of ['hi', 'lo']) {
        const node = gltf.scene.getObjectByName('tree_' + shape + '_' + lod);
        if (!node) continue;
        const geos = [];
        node.traverse((o) => {
          if (!o.isMesh) return;
          const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
          for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
          const flat = g.index ? g.toNonIndexed() : g;
          const role = parseInt((o.material.name || '').split('_')[1], 10) || 0;
          flat.setAttribute('aRole', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count).fill(role), 1));
          geos.push(flat);
        });
        const mat = this.material.clone();
        mat.uniforms = { ...this.material.uniforms, uShape: { value: si } };
        const cap = lod === 'hi' ? HI_CAP : CAP;
        const mesh = new THREE.InstancedMesh(mergeGeometries(geos), mat, cap);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.layers.enable(CASTER_LAYER); // real crowns throw real shadows on the street
        mesh.userData = { shape: si, lod };
        mesh.name = 'tree_' + shape + '_' + lod;
        this.scene.add(mesh);
        this.meshes.push(mesh);
      }
    });
    this.bySlot = (si, lod) => this.meshes.find((m) => m.userData.shape === si && m.userData.lod === lod);
  }

  /** Re-pick the modelled trees when the camera has moved a few metres; cheap otherwise. */
  update(cam, dt = 1 / 60) {
    if (!this.meshes.length) return;
    const L = this._last;
    L.t += dt;
    if (!this.enabled) {
      if (this.nearR.value) for (const m of this.meshes) m.count = 0;
      this.nearR.value = 0;
      return;
    }
    if (Math.hypot(cam.x - L.x, cam.z - L.z) < 5 && Math.abs(cam.y - L.y) < 8 && L.t < 0.5) return;
    L.x = cam.x;
    L.z = cam.z;
    L.y = cam.y;
    L.t = 0;
    this._pick(cam);
  }

  _pick(cam) {
    const list = this.list,
      sel = this._sel,
      dist = this._dist;
    let n = 0;
    const r = NEAR_R,
      x0 = Math.floor((cam.x - r) / CELL),
      x1 = Math.floor((cam.x + r) / CELL),
      z0 = Math.floor((cam.z - r) / CELL),
      z1 = Math.floor((cam.z + r) / CELL);
    for (let ix = x0; ix <= x1 && n < sel.length; ix++)
      for (let iz = z0; iz <= z1 && n < sel.length; iz++) {
        const c = this.cells.get(this._key(ix, iz));
        if (!c) continue;
        for (let k = 0; k < c.length && n < sel.length; k++) {
          const i = c[k],
            d = Math.hypot(list[i * 5] - cam.x, list[i * 5 + 1] - cam.z);
          if (d < r) {
            sel[n] = i;
            dist[n++] = d;
          }
        }
      }
    // too many for the cap: keep the nearest, and pull the radius (and the cards' hand-over) in to match
    let reach = r;
    let order = null;
    if (n > CAP) {
      order = Array.from({ length: n }, (_, k) => k).sort((a, b) => dist[a] - dist[b]);
      reach = dist[order[CAP]];
      n = CAP;
    }
    this.nearR.value = reach;
    const counts = this.meshes.map(() => 0);
    const m4 = (this._m4 ||= new THREE.Matrix4()),
      q = (this._q ||= new THREE.Quaternion()),
      p = (this._p ||= new THREE.Vector3()),
      s = (this._s ||= new THREE.Vector3()),
      up = (this._up ||= new THREE.Vector3(0, 1, 0));
    let hi = 0;
    for (let k = 0; k < n; k++) {
      const j = order ? order[k] : k,
        i = sel[j],
        d = dist[j];
      const x = list[i * 5],
        z = list[i * 5 + 1],
        cr = list[i * 5 + 2],
        h = list[i * 5 + 3],
        shape = Math.min(3, Math.max(0, Math.round(list[i * 5 + 4])));
      const lod = d < HI_R && hi < HI_CAP ? 'hi' : 'lo';
      if (lod === 'hi') hi++;
      const mesh = this.bySlot(shape, lod);
      if (!mesh) continue;
      const slot = counts[this.meshes.indexOf(mesh)]++;
      if (slot >= mesh.instanceMatrix.count) continue;
      const seed = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
      q.setFromAxisAngle(up, seed * Math.PI * 2);
      s.set(cr / 4, h / 10, cr / 4);
      p.set(x, 0, z);
      mesh.setMatrixAt(slot, m4.compose(p, q, s));
    }
    this.meshes.forEach((m, k) => {
      m.count = Math.min(counts[k], m.instanceMatrix.count);
      m.visible = m.count > 0;
      if (!m.count) return;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, m.count * 16);
      m.instanceMatrix.needsUpdate = true;
    });
  }
}
