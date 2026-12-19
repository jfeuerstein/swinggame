// The cedar water towers on the pre-war roofs, modelled (tools/blender/roof_kit.py): a wooden tank bound with
// steel hoops under a conical roof, on a braced steel stand with a ladder up its side.  The city's tiles say where
// each one stands as they stream in (roofClutter in cityrender.js); the towers within a few hundred metres of the
// camera are drawn from that list, the nearest few dozen in full detail, and the detailed and light versions hand
// over through the print's halftone like the trees and street fixtures do.  They catch the sun in two tones, carry
// an ink rim, throw real shadows on the roofs, and open up when they would hide the hero.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { INK_GLSL } from './sky.js';
import { lineUniforms } from './inklines.js';
import { CASTER_LAYER } from './shadows.js';
import { INK } from '../core/toon.js';

const LO_R = 700; // metres (horizontal) out to which towers are drawn
const CAP = 600;
const HI_R = 170; // ... and in full detail inside this
const HI_CAP = 40;
const FADE = 16; // the halftone hand-over band, detailed to light
const EDGE = 80; // ... and the light ones' dissolve at the edge of their reach

export class RoofTanks {
  constructor(scene, env, render) {
    this.scene = scene;
    this.env = env;
    this.render = render;
    this.meshes = [];
    this.reach = { uHiR: { value: HI_R }, uLoR: { value: LO_R } };
    this._last = { x: 1e9, z: 1e9, n: 0, tiles: -1 };
  }

  async load() {
    const gltf = await new GLTFLoader().loadAsync('assets/models/roof.glb').catch(() => null);
    if (!gltf) return;
    gltf.scene.updateMatrixWorld(true);
    const base = new THREE.ShaderMaterial({
      uniforms: { ...this.env.uniforms, ...lineUniforms, ...this.reach, uLod: { value: 0 }, uInk: { value: new THREE.Color(INK.ink) } },
      vertexShader: /* glsl */ `attribute float aTone; uniform float uHiR, uLoR;
        varying vec3 vN; varying vec3 vW; varying vec3 vL; varying float vDepth; varying float vTone; varying float vHand; varying float vOut; varying vec2 vNdc;
        void main(){
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); vW = wp.xyz; vL = position; vTone = aTone;
          float d = length(cameraPosition.xz - root.xz);
          vHand = smoothstep(uHiR - ${FADE.toFixed(1)}, uHiR, d);
          vOut = smoothstep(uLoR - ${EDGE.toFixed(1)}, uLoR, d);
          vec4 mv = viewMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv;
          vNdc = gl_Position.xy / gl_Position.w; }`,
      fragmentShader: /* glsl */ `precision highp float; uniform vec3 uInk; uniform float uLod; uniform vec2 uRes;
        varying vec3 vN; varying vec3 vW; varying vec3 vL; varying float vDepth; varying float vTone; varying float vHand; varying float vOut; varying vec2 vNdc;
        ${INK_GLSL}
        void main(){
          if (uLod > .5) { if (vHand > 0.0 && halftone(vHand) > .5) discard; }
          else if ((vHand < 1.0 && halftone(vHand) < .5) || (vOut > 0.0 && halftone(1.0 - vOut) < .5)) discard;
          float near = 1.0 - smoothstep(3.0, 8.0, vDepth);
          if (vDepth < 3.0 || (near > 0.0 && halftone(1.0 - near) < .5)) discard;
          // towers between the camera and the hero open up so the hero is never lost
          vec2 dv = (vNdc - uHero.xy) * vec2(uRes.x / uRes.y, 1.0);
          float clear = (1.0 - smoothstep(uHero.w * .7, uHero.w, length(dv))) * step(vDepth, uHero.z - 1.0);
          if (clear > 0.0 && halftone(1.0 - clear) < .5) discard;
          vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
          float l = dot(n, uSunDir), sun = l > .05 ? sunLight(vW, n) : 0.0;
          vec3 steel = mix(uDeep, uInk, .5);
          vec3 c = vTone < .5 ? mix(steel, vec3(.85, .88, .92), sun * .14)
            : vTone < 1.5 ? vec3(.64, .44, .31) * mix(.68, 1.0, sun)
            : vTone < 2.5 ? mix(steel, vec3(.7), sun * .1)
            : mix(vec3(.42, .43, .47), vec3(.62, .63, .66), sun);
          // the staves: fine vertical seams round the tank, weathered darker toward its foot
          if (vTone > .5 && vTone < 1.5) {
            float a = atan(vL.x, vL.z) / 6.28318 * 48.0;
            c = mix(c, c * .72, (1.0 - smoothstep(0.0, fwidth(a) * 1.5 + .02, abs(fract(a) - .5) - .44)) * (1.0 - smoothstep(60.0, 140.0, vDepth)));
            c *= mix(.85, 1.0, smoothstep(3.1, 5.0, vL.y));
          }
          c = mix(c, sun > .5 ? uLit : uShade, .2 + .3 * uNight);
          // the ink rim, where the tank turns away from the eye
          c = mix(c, uDeep, step(.82, 1.0 - abs(dot(n, v))) * step(.5, vTone) * step(vTone, 1.5));
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    ['lo', 'hi'].forEach((lod, li) => {
      const node = gltf.scene.getObjectByName('tank_' + lod);
      if (!node) return;
      const geos = [];
      node.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
        const flat = g.index ? g.toNonIndexed() : g;
        const t = +((o.material.name || '').match(/tone_(\d+)/) || [0, 0])[1];
        flat.setAttribute('aTone', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count).fill(t), 1));
        geos.push(flat);
      });
      const geo = geos.length > 1 ? mergeFlat(geos) : geos[0];
      const mat = base.clone();
      mat.uniforms = { ...base.uniforms, uLod: { value: li } };
      const mesh = new THREE.InstancedMesh(geo, mat, li ? HI_CAP : CAP);
      mesh.name = 'tank_' + lod;
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      if (li) mesh.layers.enable(CASTER_LAYER);
      this.scene.add(mesh);
      this.meshes[li] = mesh;
    });
  }

  /** Re-pick the towers in reach when the camera has moved a few metres or new tiles have streamed in. */
  update(cam) {
    if (!this.meshes.length) return;
    const L = this._last,
      tiles = this.render.live.size;
    if (Math.hypot(cam.x - L.x, cam.z - L.z) < 6 && tiles === L.tiles && ++L.n < 40) return;
    L.x = cam.x;
    L.z = cam.z;
    L.n = 0;
    L.tiles = tiles;
    const found = [];
    for (const m of this.render.live.values()) {
      const t = m.userData && m.userData.tanks;
      if (!t) continue;
      for (let i = 0; i < t.length; i += 4) {
        const d = Math.hypot(t[i] - cam.x, t[i + 1] - cam.z);
        if (d < LO_R) found.push([d, t[i], t[i + 1], t[i + 2], t[i + 3]]);
      }
    }
    found.sort((a, b) => a[0] - b[0]);
    this.reach.uLoR.value = found.length > CAP ? found[CAP][0] : LO_R;
    this.reach.uHiR.value = Math.min(HI_R, found.length > HI_CAP ? found[HI_CAP][0] : HI_R);
    const hiR = this.reach.uHiR.value,
      m4 = (this._m4 ||= new THREE.Matrix4()),
      q = (this._q ||= new THREE.Quaternion()),
      p = (this._p ||= new THREE.Vector3()),
      sc = (this._s ||= new THREE.Vector3()),
      up = (this._up ||= new THREE.Vector3(0, 1, 0));
    const counts = [0, 0];
    for (let k = 0; k < Math.min(found.length, CAP); k++) {
      const [d, x, z, y, s] = found[k];
      q.setFromAxisAngle(up, (s % 628) / 100);
      sc.setScalar(0.88 + ((s * 7) % 23) / 100);
      m4.compose(p.set(x, y, z), q, sc);
      if (d < hiR && this.meshes[1] && counts[1] < HI_CAP) this.meshes[1].setMatrixAt(counts[1]++, m4);
      if (d > hiR - FADE && this.meshes[0] && counts[0] < CAP) this.meshes[0].setMatrixAt(counts[0]++, m4);
    }
    this.meshes.forEach((m, li) => {
      if (!m) return;
      m.count = counts[li];
      m.visible = m.count > 0;
      if (!m.count) return;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, m.count * 16);
      m.instanceMatrix.needsUpdate = true;
    });
  }
}

function mergeFlat(geos) {
  let n = 0;
  for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3),
    nor = new Float32Array(n * 3),
    tone = new Float32Array(n);
  let o = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    tone.set(g.attributes.aTone.array, o);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('aTone', new THREE.BufferAttribute(tone, 1));
  return out;
}
