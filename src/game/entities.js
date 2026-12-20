// Dynamic world objects: Halcyon drones, the district boss, projectiles,
// pickups, fly-through rings, waypoint pins and particle bursts.
// Models: Quaternius Sci-Fi Essentials Kit (CC0).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Emitter, clamp, TAU, damp, angDiff } from '../core/util.js';
import { toonMaterial, addOutline, outlineMaterial, keepComic, keepComicTree, INK } from '../core/toon.js';
import { INK_GLSL } from '../world/sky.js';
import { lineUniforms } from '../world/inklines.js';

const _hit = {};
const _v = new THREE.Vector3(),
  _c = new THREE.Color();
const MAX_P = 600;

class Particles {
  constructor(scene) {
    this.n = 0;
    this.pos = new Float32Array(MAX_P * 3);
    this.vel = new Float32Array(MAX_P * 3);
    this.col = new Float32Array(MAX_P * 3);
    this.life = new Float32Array(MAX_P);
    this.max = new Float32Array(MAX_P);
    this.size = new Float32Array(MAX_P);
    this.grav = new Float32Array(MAX_P);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.mesh = new THREE.Points(
      g,
      keepComic(
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          vertexColors: true,
          vertexShader: `attribute float aSize; varying vec3 vC; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * 420.0 / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }`,
          fragmentShader: `varying vec3 vC; void main(){ vec2 q = abs(gl_PointCoord - .5); float a = step(q.x + q.y, .5); if (a < .5) discard; gl_FragColor = vec4(vC, 1.0);
        #include <colorspace_fragment>
      }`,
        }),
      ),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    scene.add(this.mesh);
    this.cursor = 0;
  }
  emit(x, y, z, vx, vy, vz, color, size, life, grav = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_P;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    _c.set(color);
    this.col[i * 3] = _c.r;
    this.col[i * 3 + 1] = _c.g;
    this.col[i * 3 + 2] = _c.b;
    this.size[i] = size;
    this.life[i] = life;
    this.max[i] = life;
    this.grav[i] = grav;
  }
  burst(x, y, z, color, count = 16, speed = 9, size = 0.5, life = 0.6, grav = 6) {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * TAU,
        e = Math.acos(2 * Math.random() - 1),
        s = speed * (0.4 + Math.random() * 0.8);
      this.emit(
        x,
        y,
        z,
        Math.sin(e) * Math.cos(a) * s,
        Math.cos(e) * s,
        Math.sin(e) * Math.sin(a) * s,
        color,
        size * (0.6 + Math.random() * 0.8),
        life * (0.6 + Math.random() * 0.7),
        grav,
      );
    }
  }
  update(dt) {
    const { pos, vel, life, size, max, grav } = this;
    for (let i = 0; i < MAX_P; i++) {
      if (life[i] <= 0) {
        if (size[i] !== 0) {
          size[i] = 0;
        }
        continue;
      }
      life[i] -= dt;
      vel[i * 3 + 1] -= grav[i] * dt;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (life[i] <= 0) size[i] = 0;
      else if (life[i] < max[i] * 0.5) size[i] *= 1 - 2.5 * dt;
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
  }
}

export class Entities extends Emitter {
  constructor(scene, world, player) {
    super();
    this.scene = scene;
    this.world = world;
    this.city = world.city;
    this.player = player;
    this.group = new THREE.Group();
    this.group.name = 'entities';
    scene.add(this.group);
    this.enemies = [];
    this.shots = [];
    this.pickups = [];
    this.rings = [];
    this.beacons = [];
    this.fx = new Particles(scene);
    this.models = {};
    this.time = 0;
    this.fireGate = 0;
    this.level = 1;
    // shared geometry / materials
    this.coinGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.12, 12).rotateX(Math.PI / 2);
    this.coinMat = toonMaterial({ color: 0xf5b83d, emissive: 0xf5b83d, emissiveIntensity: 0.35 });
    this.healthGeo = new THREE.OctahedronGeometry(0.7);
    this.healthMat = toonMaterial({ color: 0x7fdca4, emissive: 0x7fdca4, emissiveIntensity: 0.4 });
    this.signalGeo = new THREE.IcosahedronGeometry(0.8, 0);
    this.signalMat = keepComic(new THREE.MeshBasicMaterial({ color: 0x39c9bd, fog: false }));
    this.shotGeo = new THREE.SphereGeometry(0.45, 10, 8);
    this.shotMat = keepComic(new THREE.MeshBasicMaterial({ color: 0xe8452c, fog: false }));
    this.ringGeo = new THREE.TorusGeometry(1, 0.055, 8, 40);
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0);
    this.discGeo = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);
    this.crateGeo = new THREE.BoxGeometry(0.9, 0.9, 0.9);
    // world objects: lost parcels and the things people in the street ask you to fetch
    const balloon = new THREE.SphereGeometry(0.75, 10, 8).scale(1, 1.2, 1);
    const hat = new THREE.CylinderGeometry(0.34, 0.4, 0.34, 10).translate(0, 0.17, 0);
    const cat = new THREE.ConeGeometry(0.42, 0.9, 6).translate(0, 0.45, 0);
    this._late = () => {
      this.pickupKinds = {
        coin: [this.coinGeo, this.coinMat],
        health: [this.healthGeo, this.healthMat],
        package: [this.crateGeo, this.crateMat],
        signal: [this.signalGeo, this.signalMat, 1.3],
        parcel: [this.crateGeo, toonMaterial({ color: 0xf5b83d, emissive: 0xf5b83d, emissiveIntensity: 0.45 }), 1.25],
        balloon: [balloon, toonMaterial({ color: 0xe8452c, emissive: 0xe8452c, emissiveIntensity: 0.3 })],
        hat: [hat, toonMaterial({ color: 0x161c36 }), 1.4],
        cat: [cat, toonMaterial({ color: 0xf08a3c }), 1.2],
      };
    };
    this.crateMat = toonMaterial({ color: 0xd9a25a });
    this._late();
    this.pickupOutline = outlineMaterial(INK.ink, 0, true);
    // waypoint pins: one mesh holds the hairline thread (part 0, a strip from the spot up to the head) and the
    // camera-facing head (part 1, a card the emblem is drawn on), so a marker is one draw call; a flat quad on
    // the ground carries the ring, drawn only close by
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0, -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    q.setAttribute('aPart', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 1, 1, 1], 1));
    q.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    this.pinGeo = q;
    this.markGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.markerMats = new Map();
    this.markerU = { uStill: { value: 0 } }; // reduced motion: no bob, no pulse, no pop
  }

  /** Reduced motion holds the markers still (set from the comfort settings). */
  set still(v) {
    this.markerU.uStill.value = v ? 1 : 0;
  }
  get still() {
    return this.markerU.uStill.value > 0.5;
  }

  /**
   * Materials for a waypoint pin in one spot ink: the pin (hairline thread and emblem head, one mesh) and the
   * ground ring.  The emblem's shape says what it is, so nothing depends on telling the inks apart: 0 diamond
   * (jobs, calls), 1 circle (people asking for help), 2 triangle (summits), 3 square (postcard landmarks), 4 ring
   * (subway stations).  The shape is a uniform, so every marker shares one shader program.
   */
  _markerMats(color, shape = 0) {
    const key = color + ':' + shape;
    if (this.markerMats.has(key)) return this.markerMats.get(key);
    const uniforms = {
      ...this.world.env.uniforms,
      ...lineUniforms,
      ...this.markerU,
      uColor: { value: new THREE.Color(color) },
      uShape: { value: shape },
      uPaper: { value: new THREE.Color(INK.paper) },
      uInk: { value: new THREE.Color(INK.ink) },
    };
    const blend = { uniforms, fog: false, transparent: true, depthWrite: false };
    const mats = {
      pin: new THREE.ShaderMaterial({
        ...blend,
        vertexShader: /* glsl */ `
        attribute float aPart;
        uniform vec2 uRes; uniform float uPx, uTime, uStill;
        varying vec2 vQ; varying float vPart, vA, vDepth, vRp, vPing;
        void main(){
          vec3 root = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          // each marker's settings ride in its scale: x the height it settles to close by, y the height it rides at
          // from afar, z its birth time (+1)
          float hN = length(modelMatrix[0].xyz), hF = max(hN, length(modelMatrix[1].xyz)), born = length(modelMatrix[2].xyz) - 1.0;
          float d = distance(cameraPosition, root);
          // the pin rides over the rooftops from afar and settles onto its spot as you come in
          float hE = mix(hN, hF, smoothstep(30.0, 240.0, d));
          vec4 mc = viewMatrix * vec4(root + vec3(0.0, hE, 0.0), 1.0);
          float ppm = projectionMatrix[1][1] * uRes.y * .5; // pixels per metre, one metre from the lens
          float ph = fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453);
          vPart = aPart; vRp = 0.0; vPing = 0.0;
          if (aPart > .5) {
            if (mc.z > -.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vA = 0.0; vDepth = 0.0; vQ = vec2(0.0); return; }
            float px = ppm / -mc.z;
            // the head is a pip on screen: 9.5 px (half size) far off, growing to 13 px close by and no bigger.  Its
            // card is twice that, for the ping
            float s = clamp(px * 1.05, 9.5 * uPx, 13.0 * uPx);
            float t = clamp((uTime - born) / .4, 0.0, 1.0) - 1.0;
            float pop = uStill > .5 ? 1.0 : 1.0 + 2.70158 * t * t * t + 1.70158 * t * t; // springs in when it appears
            float bob = (1.0 - uStill) * sin(uTime * 1.9 + ph * 6.2832) * 1.5 * uPx;
            vec4 mv = mc;
            mv.xy += (position.xy * 2.0 * s * pop + vec2(0.0, bob)) / px;
            vQ = position.xy * 2.0;
            // from afar its outline pings out every few seconds, which catches the eye without adding any mass
            float k = fract(uTime / 3.2 + ph) / .45;
            vRp = 1.08 + .8 * k;
            vPing = k < 1.0 ? (1.0 - smoothstep(.3, 1.0, k)) * .9 * smoothstep(50.0, 110.0, d) * (1.0 - uStill) : 0.0;
            // close by it gets out of the way: gone by the time you stand on the spot, the ring takes over
            vA = smoothstep(7.0, 16.0, d);
            vDepth = -mv.z;
            gl_Position = projectionMatrix * mv;
          } else {
            vec3 p = root + vec3(0.0, position.y * hE, 0.0);
            vec4 mv = viewMatrix * vec4(p, 1.0);
            vec3 toCam = cameraPosition - p;
            vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-4, 0.0, 0.0));
            mv = viewMatrix * vec4(p + right * position.x * 1.5 * uPx * max(.05, -mv.z) / ppm, 1.0); // a hairline at any distance
            vQ = position.xy;
            // only where it helps: while the head rides high (not once it has settled over the ring), and not so
            // far off that it is a stray line
            float t = clamp((uTime - born) / .6, 0.0, 1.0);
            vA = smoothstep(40.0, 75.0, d) * (1.0 - smoothstep(320.0, 480.0, d)) * (uStill > .5 ? 1.0 : t);
            vDepth = -mv.z;
            gl_Position = projectionMatrix * mv;
          }
        }`,
        fragmentShader: /* glsl */ `precision highp float; uniform vec3 uColor, uPaper, uInk; uniform float uShape;
        varying vec2 vQ; varying float vPart, vA, vDepth, vRp, vPing;
        ${INK_GLSL}
        float shapeD(vec2 q){
          if (uShape < .5) return abs(q.x) + abs(q.y);
          if (uShape < 1.5 || uShape > 3.5) return length(q);
          if (uShape < 2.5) { q.y += .15; return max(-q.y / .7, abs(q.x) * 1.7 + q.y); }
          return max(abs(q.x), abs(q.y)) * 1.22;
        }
        void main(){
          vec3 c = uColor;
          float a;
          if (vPart < .5) {
            // the thread: a soft hairline in the spot ink, strongest under the head, fading toward the street
            a = (1.0 - smoothstep(.2, 1.0, abs(vQ.x))) * mix(.12, .85, smoothstep(0.0, .85, vQ.y)) * vA;
          } else {
            // the head: spot ink, an ink rim and a paper keyline round it, in pixels so every shape wears the same line
            float dd = shapeD(vQ), fw = max(fwidth(dd), 1e-4);
            float e = (1.0 - dd) / fw;
            float h = clamp(e + .5, 0.0, 1.0);
            float ink = clamp(e - 1.2 * uPx + .5, 0.0, 1.0), fill = clamp(e - 3.0 * uPx + .5, 0.0, 1.0);
            vec3 hc = mix(mix(uPaper, uInk, ink), uColor, fill);
            if (uShape > 3.5) {
              float o = (dd - .3) / fw; // a station is a roundel: hollow, its inner edge inked
              h *= clamp(o + .5, 0.0, 1.0);
              hc = mix(hc, uInk, 1.0 - clamp(o - 1.3 * uPx + .5, 0.0, 1.0));
            }
            // the ping: the same outline, thin, running outward and fading
            float ping = clamp(1.1 * uPx - abs(dd - vRp) / fw + .5, 0.0, 1.0) * vPing;
            a = (h + ping * (1.0 - h)) * vA;
            c = mix(uColor, hc, h);
          }
          if (a < .02) discard;
          gl_FragColor = vec4(mix(c, uHaze, hazeAmount(vDepth) * .3), a);
          #include <colorspace_fragment>
        }`,
      }),
      ring: new THREE.ShaderMaterial({
        ...blend,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
        vertexShader: /* glsl */ `varying vec2 vP; varying float vDepth, vA, vPh;
        void main(){
          vP = position.xz;
          vec3 root = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vA = 1.0 - smoothstep(46.0, 80.0, distance(cameraPosition, root)); // only close by
          vPh = fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453);
          vec4 mv = modelViewMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv;
        }`,
        fragmentShader: /* glsl */ `precision highp float; uniform vec3 uColor, uPaper, uInk; uniform float uStill;
          varying vec2 vP; varying float vDepth, vA, vPh;
          ${INK_GLSL}
          void main(){
            float r = length(vP), aa = fwidth(r) * 1.2;
            // a thin band of spot ink between two ink keylines, a halftone shading in toward it, and now and then
            // a ripple running out to the band
            float band = smoothstep(.87 - aa, .87, r) - smoothstep(.94, .94 + aa, r);
            float keys = smoothstep(.84 - aa, .84, r) - smoothstep(.87, .87 + aa, r) + smoothstep(.94, .94 + aa, r) - smoothstep(1.0 - aa, 1.0, r);
            float k = fract(uTime * .4 + vPh), w = mix(.18, .84, k);
            float wave = (1.0 - uStill) * (smoothstep(w - .04 - aa, w - .04, r) - smoothstep(w, w + aa, r)) * (1.0 - k) * .8;
            float wash = halftone(smoothstep(.45, .84, r) * .2) * (1.0 - smoothstep(.8, .84, r)) * .45;
            float a = max(max(band, keys), max(wave, wash)) * vA;
            if (a < .02) discard;
            vec3 c = keys > band ? uInk : uColor;
            gl_FragColor = vec4(mix(c, uHaze, hazeAmount(vDepth) * .4), a);
            #include <colorspace_fragment>
          }`,
      }),
    };
    for (const m of Object.values(mats)) keepComic(m); // marker shapes and spot inks never change with the district
    this.markerMats.set(key, mats);
    return mats;
  }

  async load() {
    const loader = new GLTFLoader();
    this.models.drone = this._prep(await loader.loadAsync('assets/models/drone.glb'), 2.6);
    // the boss is only needed at the end of a shift: fetch it in the background instead of holding up the start
    this.bossReady = loader
      .loadAsync('assets/models/boss.glb')
      .then((g) => {
        this.models.boss = this._prep(g, 11);
        return true;
      })
      .catch(() => false);
  }

  /** One of everything this module will ever draw, so its shader programs can be compiled at load time. */
  warmGroup() {
    const g = new THREE.Group();
    for (const kind of Object.values(this.pickupKinds)) {
      const m = new THREE.Mesh(kind[0], kind[1]);
      m.add(new THREE.Mesh(kind[0], this.pickupOutline));
      g.add(m);
    }
    g.add(new THREE.Mesh(this.ringGeo, keepComic(new THREE.MeshBasicMaterial({ color: 0xf5b83d, fog: false }))));
    g.add(new THREE.Mesh(this.shotGeo, this.shotMat));
    const mats = this._markerMats(0x39c9bd); // one program for every ink and shape
    g.add(new THREE.Mesh(this.pinGeo, mats.pin), new THREE.Mesh(this.markGeo, mats.ring));
    g.add(this._instance('drone').holder);
    if (this.models.boss) g.add(this._instance('boss').holder);
    g.traverse((o) => {
      o.frustumCulled = false;
    });
    return g;
  }

  _prep(gltf, size) {
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const s = size / Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z);
    const c = box.getCenter(new THREE.Vector3());
    gltf.scene.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        if (o.material) o.material = toonMaterial({ map: o.material.map || null, color: 0xffffff });
      }
    });
    return { scene: gltf.scene, clips: gltf.animations, scale: s, center: c };
  }

  _instance(kind) {
    const m = this.models[kind];
    const holder = new THREE.Group();
    const inst = cloneSkinned(m.scene);
    inst.scale.setScalar(m.scale);
    inst.position.copy(m.center).multiplyScalar(-m.scale);
    // each instance gets its own material so it can flash when hit
    inst.traverse((o) => {
      if (o.isMesh) {
        o.material = keepComic(o.material.clone());
      }
    });
    holder.add(inst);
    addOutline(inst, INK.red, kind === 'boss' ? 1.3 : 1); // hostile things are always ringed in vermilion
    const mixer = new THREE.AnimationMixer(inst);
    const actions = {};
    for (const clip of m.clips) actions[clip.name] = mixer.clipAction(clip);
    return { holder, inst, mixer, actions };
  }

  // ------------------------------------------------------------------ spawn
  spawnDrone(x, y, z, opts = {}) {
    const vis = this._instance('drone');
    const e = {
      type: 'drone',
      kind: opts.kind || 'guard',
      pos: new THREE.Vector3(x, y, z),
      home: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      hp: opts.hp || 1,
      maxHp: opts.hp || 1,
      radius: 1.5,
      dead: false,
      fireRate: opts.fireRate || 3.2,
      cool: 1 + Math.random() * 2.5,
      charge: 0,
      speed: opts.speed || 9,
      maxSpeed: opts.maxSpeed || 0,
      path: opts.path || null,
      pathI: 0,
      orbit: opts.orbit || null,
      phase: Math.random() * TAU,
      flash: 0,
      yaw: 0,
      coins: opts.coins === undefined ? 3 : opts.coins,
      passive: !!opts.passive,
      // a Halcyon courier (src/game/dispatch.js) is flown by its order: it sits wherever `track` says, can't be
      // struck, and faces the way it is going rather than the hero
      track: opts.track || null,
      untargetable: !!opts.untargetable,
      staticCd: 0,
      ...vis,
    };
    if (opts.cargo !== undefined) {
      // the parcel it carries, slung under it in the package's colour
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), new THREE.MeshBasicMaterial({ color: opts.cargo }));
      box.position.y = -1.1;
      box.visible = false;
      e.holder.add(box);
      e.cargo = box;
    }
    if (opts.tint)
      e.inst.traverse((o) => {
        if (o.isMesh && !o.userData.outline) o.material.color.set(opts.tint);
      });
    if (opts.scale) e.holder.scale.setScalar(opts.scale), (e.radius *= opts.scale);
    e.actions.Idle && e.actions.Idle.play();
    e.holder.position.copy(e.pos);
    this.group.add(e.holder);
    this.enemies.push(e);
    return e;
  }

  /**
   * A district's flagship.  `opts.race` makes it a racer for a showdown (src/game/showdown.js): no shield drones and
   * no shield bubble, flown along `opts.track` like a courier drone, firing only a light volley when the hero is close.
   */
  spawnBoss(spec, x, y, z, level, opts = {}) {
    const vis = this._instance('boss');
    const e = {
      type: 'boss',
      kind: 'boss',
      spec,
      pos: new THREE.Vector3(x, y, z),
      home: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      hp: spec.hp,
      maxHp: spec.hp,
      radius: 5.5,
      dead: false,
      fireRate: spec.fire,
      cool: 3,
      charge: 0,
      shields: [],
      vulnerable: 0,
      phase: 0,
      stage: 0,
      flash: 0,
      yaw: 0,
      coins: 40,
      level,
      wander: 0,
      windowDmg: 0,
      target: new THREE.Vector3(x, y, z),
      ...vis,
    };
    (e.actions.Idle || e.actions.Walk) && (e.actions.Idle || e.actions.Walk).play();
    // shield bubble
    e.bubble = new THREE.Mesh(
      new THREE.IcosahedronGeometry(8.2, 2),
      keepComic(new THREE.MeshBasicMaterial({ color: 0x39c9bd, transparent: true, opacity: 0.22, wireframe: true, fog: false })),
    );
    e.holder.add(e.bubble);
    e.holder.position.copy(e.pos);
    this.group.add(e.holder);
    this.enemies.push(e);
    if (opts.race) {
      e.track = opts.track;
      e.untargetable = true;
      e.bubble.visible = false;
      e.volley = opts.volley || 0;
    } else this._raiseShields(e);
    return e;
  }

  _raiseShields(b) {
    const n = b.spec.shields + Math.min(2, b.stage);
    for (let i = 0; i < n; i++) {
      const d = this.spawnDrone(b.pos.x, b.pos.y, b.pos.z, {
        kind: 'shield',
        hp: 1 + (b.level > 3 ? 1 : 0),
        orbit: { boss: b, a: (i / n) * TAU, r: 20 + (i % 2) * 7, h: ((i % 3) - 1) * 6 },
        tint: '#39c9bd',
        coins: 2,
        fireRate: 5 + Math.random() * 2,
      });
      b.shields.push(d);
    }
    b.vulnerable = 0;
    b.bubble.visible = true;
  }

  spawnPickup(type, x, y, z, value = 1) {
    const kind = this.pickupKinds[type] || this.pickupKinds.signal;
    const mesh = new THREE.Mesh(kind[0], kind[1]);
    const ol = new THREE.Mesh(kind[0], this.pickupOutline);
    ol.userData.outline = true;
    mesh.add(ol);
    mesh.position.set(x, y, z);
    if (kind[2]) mesh.scale.setScalar(kind[2]);
    this.group.add(mesh);
    const p = { type, mesh, pos: mesh.position, value, vel: new THREE.Vector3(), t: Math.random() * 10, taken: false, pulled: false };
    this.pickups.push(p);
    return p;
  }

  dropCoins(x, y, z, n, value = 1) {
    for (let i = 0; i < n; i++) {
      const p = this.spawnPickup('coin', x, y, z, value);
      const a = Math.random() * TAU;
      p.vel.set(Math.cos(a) * 6, 6 + Math.random() * 5, Math.sin(a) * 6);
      p.loose = 0.9;
    }
  }

  spawnRing(x, y, z, yaw, radius = 7, color = 0xf5b83d) {
    const mat = keepComic(new THREE.MeshBasicMaterial({ color, fog: false }));
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    mesh.scale.setScalar(radius);
    const ol = new THREE.Mesh(this.ringGeo, this.pickupOutline);
    ol.userData.outline = true;
    mesh.add(ol);
    this.group.add(mesh);
    const r = { mesh, pos: mesh.position, radius, done: false, active: false, mat, color: new THREE.Color(color) };
    this.rings.push(r);
    return r;
  }

  spawnBeacon(x, y, z, color = 0x39c9bd, radius = 6, height = 220, shape = 0) {
    // a waypoint pin: a small inked emblem whose shape says what it is, on a hairline thread down to its spot, and
    // a thin ring on the ground that only shows close by.  `height` is how high it rides from afar (it settles
    // to a few metres over its spot as you come in); see _markerMats for the look
    const g = new THREE.Group(),
      mats = this._markerMats(color, shape);
    const beam = new THREE.Mesh(this.pinGeo, mats.pin);
    // the shader reads its settings from the scale: settled height, height from afar, birth time (+1)
    beam.scale.set(3.2 + radius * 0.3, Math.min(height, 120) * 0.55, this.world.env.uniforms.uTime.value + 1);
    beam.frustumCulled = false;
    const disc = new THREE.Mesh(this.markGeo, mats.ring);
    disc.scale.setScalar(radius);
    disc.position.y = 0.06;
    g.add(beam, disc);
    g.position.set(x, y, z);
    this.group.add(g);
    const b = { group: g, pos: g.position, radius, disc, beam, color, t: 0, removed: false };
    this._ringNear(b);
    this.beacons.push(b);
    return b;
  }
  /** The ground ring only costs a draw call close by (its shader fades it out by 80 m from the camera). */
  _ringNear(b) {
    const pp = this.player.pos;
    b.disc.visible = Math.abs(b.pos.x - pp.x) < 100 && Math.abs(b.pos.z - pp.z) < 100 && Math.abs(b.pos.y - pp.y) < 100;
  }

  removeBeacon(b) {
    if (!b || b.removed) return;
    b.removed = true;
    this.group.remove(b.group);
    this.beacons = this.beacons.filter((x) => x !== b);
  }
  removeRing(r) {
    this.group.remove(r.mesh);
    r.mat.dispose();
    this.rings = this.rings.filter((x) => x !== r);
  }
  removePickup(p) {
    p.taken = true;
    this.group.remove(p.mesh);
  }
  removeEnemy(e) {
    e.dead = true;
    this.group.remove(e.holder);
    if (e.cargo) e.cargo.geometry.dispose(), e.cargo.material.dispose();
    e.inst.traverse((o) => {
      if (o.isMesh) o.material.dispose();
    });
  }

  clear() {
    for (const e of this.enemies) this.removeEnemy(e);
    for (const p of this.pickups) {
      this.group.remove(p.mesh);
      p.taken = true;
    }
    for (const r of this.rings) {
      this.group.remove(r.mesh);
      r.mat.dispose();
    }
    for (const b of this.beacons) {
      this.group.remove(b.group);
      b.removed = true;
    }
    for (const s of this.shots) this.group.remove(s.mesh);
    this.enemies = [];
    this.pickups = [];
    this.rings = [];
    this.beacons = [];
    this.shots = [];
  }

  // ------------------------------------------------------------------ combat
  /** Best enemy to strike: in range, roughly ahead, with a clear line. */
  targetFor(player) {
    const p = player.pos,
      range = player.stats.strikeRange;
    const fx = player.fx,
      fz = player.fz;
    let best = null,
      bs = 1e9;
    for (const e of this.enemies) {
      if (e.dead || e.untargetable) continue;
      if (e.type === 'boss' && e.vulnerable <= 0) continue;
      const dx = e.pos.x - p.x,
        dy = e.pos.y - p.y,
        dz = e.pos.z - p.z,
        d = Math.hypot(dx, dy, dz);
      if (d > range + e.radius) continue;
      const hd = Math.hypot(dx, dz) || 1;
      const ang = Math.acos(clamp((dx * fx + dz * fz) / hd, -1, 1));
      if (ang > 1.25 && d > 14) continue;
      const score = d + ang * 22;
      if (score >= bs) continue;
      if (this.city.raycast(p.x, p.y, p.z, dx / d, dy / d, dz / d, d - e.radius, _hit, true)) continue;
      bs = score;
      best = e;
    }
    return best;
  }

  damage(e, amount, why = 'strike') {
    if (e.dead) return false;
    if (e.type === 'boss' && e.vulnerable <= 0) {
      this.fx.burst(e.pos.x, e.pos.y, e.pos.z, 0x39c9bd, 10, 14, 0.5, 0.4, 0);
      this.emit('blocked', e);
      return false;
    }
    e.hp -= amount;
    e.flash = 0.25;
    if (e.type === 'boss' && e.hp > 0) {
      // the core only takes so much per opening, so every boss is a multi-phase fight
      e.windowDmg += amount;
      if (e.windowDmg >= Math.ceil(e.maxHp / 3)) e.vulnerable = Math.min(e.vulnerable, 0.6);
    }
    this.fx.burst(e.pos.x, e.pos.y, e.pos.z, 0xf5b83d, 14, 13, 0.55, 0.5, 8);
    if (e.actions.Hit) {
      e.actions.Hit.reset().setLoop(THREE.LoopOnce, 1).play();
    }
    this.emit('enemyHit', e, amount, why);
    if (e.hp <= 0) this.kill(e, why);
    return true;
  }

  kill(e, why) {
    if (e.dead) return;
    const { x, y, z } = e.pos;
    this.fx.burst(x, y, z, 0xf08a3c, e.type === 'boss' ? 90 : 34, e.type === 'boss' ? 30 : 16, e.type === 'boss' ? 1.6 : 0.8, 0.9, 6);
    this.fx.burst(x, y, z, 0xffffff, 12, 22, 0.5, 0.3, 0);
    if (e.coins) this.dropCoins(x, y, z, e.coins);
    if (e.type === 'boss') for (const s of e.shields) if (!s.dead) this.kill(s, 'boss');
    this.removeEnemy(e);
    this.emit('enemyDown', e, why);
  }

  fire(e, speed = 30, spread = 0, color = 0xe8452c) {
    const p = this.player;
    // lead the target a little
    const d0 = e.pos.distanceTo(p.pos),
      tt = Math.min(1.2, d0 / speed) * 0.7;
    _v.set(p.pos.x + p.vel.x * tt, p.pos.y + p.vel.y * tt, p.pos.z + p.vel.z * tt)
      .sub(e.pos)
      .normalize();
    if (spread) {
      _v.x += (Math.random() - 0.5) * spread;
      _v.y += (Math.random() - 0.5) * spread;
      _v.z += (Math.random() - 0.5) * spread;
      _v.normalize();
    }
    const mesh = new THREE.Mesh(this.shotGeo, this.shotMat);
    mesh.position.copy(e.pos);
    this.group.add(mesh);
    this.shots.push({
      mesh,
      pos: mesh.position,
      vel: _v.clone().multiplyScalar(speed),
      speed,
      life: 4.5,
      age: 0,
      turn: 0.8 + this.level * 0.14,
      dmg: 9 + this.level * 2.5,
    });
    this.emit('shot', e);
  }

  // ------------------------------------------------------------------ update
  update(dt) {
    this.time += dt;
    this.fireGate -= dt;
    const p = this.player,
      pp = p.pos;
    // --- enemies
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.mixer.update(dt);
      const dx = pp.x - e.pos.x,
        dy = pp.y - e.pos.y,
        dz = pp.z - e.pos.z,
        dist = Math.hypot(dx, dy, dz);
      if (e.type === 'boss') this._boss(e, dt, dist);
      else if (e.orbit) {
        const o = e.orbit;
        o.a += dt * 0.9;
        e.pos.set(o.boss.pos.x + Math.cos(o.a) * o.r, o.boss.pos.y + o.h + Math.sin(o.a * 2 + e.phase) * 2, o.boss.pos.z + Math.sin(o.a) * o.r);
      } else if (e.track) {
        const t = e.track;
        e.vel.set(t.x - e.pos.x, t.y - e.pos.y, t.z - e.pos.z).multiplyScalar(1 / Math.max(dt, 1e-4));
        e.pos.set(t.x, t.y, t.z);
      } else if (e.path) {
        const t = e.path[e.pathI];
        if (t) {
          _v.set(t.x - e.pos.x, t.y - e.pos.y, t.z - e.pos.z);
          const d = _v.length();
          // thieves speed up when the hero gets close, so the chase stays tense
          // it spurts when you close in, but never past its cap (so it can always be caught)
          const sp = Math.min(e.speed * (dist < 40 ? 1.1 : dist > 160 ? 0.75 : 1), e.maxSpeed || 1e9);
          if (d < sp * dt + 1) {
            e.pathI++;
            if (e.pathI >= e.path.length) this.emit('pathEnd', e);
          } else e.pos.addScaledVector(_v, (sp * dt) / d);
        }
      } else {
        // guard: bob around home, drift a little toward the player
        const tx = e.home.x + Math.cos(this.time * 0.5 + e.phase) * 5,
          tz = e.home.z + Math.sin(this.time * 0.4 + e.phase) * 5;
        const ty = e.home.y + Math.sin(this.time * 1.3 + e.phase) * 1.5;
        e.pos.x += (tx - e.pos.x) * Math.min(1, dt * 1.5);
        e.pos.y += (ty - e.pos.y) * Math.min(1, dt * 1.5);
        e.pos.z += (tz - e.pos.z) * Math.min(1, dt * 1.5);
      }
      // weapons
      if (e.type === 'drone' && !e.passive && e.kind !== 'thief') {
        e.cool -= dt;
        // only one drone winds up at a time, so a patrol reads as a rhythm of shots rather than a wall of them
        if (e.cool <= 0 && dist < 110 && e.charge <= 0 && this.fireGate <= 0) {
          if (!this.city.raycast(e.pos.x, e.pos.y, e.pos.z, dx / dist, dy / dist, dz / dist, dist, _hit, false)) {
            e.charge = 0.75;
            this.fireGate = Math.max(0.55, 1.5 - this.level * 0.15);
            if (e.actions.Charging) e.actions.Charging.reset().setLoop(THREE.LoopOnce, 1).play();
            this.emit('charge', e);
          } else e.cool = 0.6;
        }
        if (e.charge > 0) {
          e.charge -= dt;
          if (e.charge <= 0) {
            this.fire(e, 40 + this.level * 2);
            e.cool = e.fireRate * (0.8 + Math.random() * 0.5);
          }
        }
      }
      // static field mod: buzzing an enemy at speed hurts it
      if (this.staticField && e.type === 'drone' && !e.untargetable && dist < 7.5 + e.radius && p.speed > 28) {
        e.staticCd -= dt;
        if (e.staticCd <= 0) {
          e.staticCd = 1.2;
          this.damage(e, 1, 'static');
          if (e.dead) continue;
        }
      } else e.staticCd = 0;
      e.holder.position.copy(e.pos);
      const face = e.track ? (Math.hypot(e.vel.x, e.vel.z) > 0.5 ? Math.atan2(e.vel.x, e.vel.z) : e.yaw) : Math.atan2(dx, dz);
      e.yaw += angDiff(e.yaw, face) * Math.min(1, dt * 5);
      e.holder.rotation.y = e.yaw;
      if (e.flash > 0 || e.charge > 0) {
        e.flash -= dt;
        const k = e.flash > 0 ? 1.6 : 0.8 * (1 - e.charge / 0.75);
        e.inst.traverse((o) => {
          if (o.isMesh && o.material.emissive) {
            o.material.emissive.setRGB(k, k * (e.flash > 0 ? 1 : 0.15), k * (e.flash > 0 ? 1 : 0.1));
          }
        });
        e._lit = true;
      } else if (e._lit) {
        e._lit = false;
        e.inst.traverse((o) => {
          if (o.isMesh && o.material.emissive) o.material.emissive.setRGB(0, 0, 0);
        });
      }
    }
    if (this.enemies.some((e) => e.dead)) this.enemies = this.enemies.filter((e) => !e.dead);

    // --- shots
    for (const s of this.shots) {
      s.life -= dt;
      s.age += dt;
      const d = Math.hypot(s.pos.x - pp.x, s.pos.y - pp.y, s.pos.z - pp.z);
      if (s.age < 1.2 && d > 3) {
        // bolts curve toward the hero for a moment: break line of sight or change direction to shake them
        _v.set(pp.x - s.pos.x, pp.y - s.pos.y, pp.z - s.pos.z).multiplyScalar(s.speed / d);
        s.vel.lerp(_v, Math.min(1, s.turn * dt)).setLength(s.speed);
      }
      s.pos.addScaledVector(s.vel, dt);
      if (d < 1.9) {
        s.life = 0;
        const l = Math.hypot(s.vel.x, s.vel.z) || 1;
        if (p.hurt(s.dmg, s.vel.x / l, s.vel.z / l)) this.fx.burst(pp.x, pp.y, pp.z, 0xe8452c, 14, 10, 0.5, 0.4, 4);
      } else if (s.pos.y < 0.3 || this.city.solidAt(s.pos.x, s.pos.y, s.pos.z)) {
        s.life = 0;
        this.fx.burst(s.pos.x, s.pos.y, s.pos.z, 0xe8452c, 5, 6, 0.35, 0.3, 4);
      }
      if (Math.random() < 0.5) this.fx.emit(s.pos.x, s.pos.y, s.pos.z, 0, 0, 0, 0xe8452c, 0.45, 0.25, 0);
      if (s.life <= 0) this.group.remove(s.mesh);
    }
    if (this.shots.some((s) => s.life <= 0)) this.shots = this.shots.filter((s) => s.life > 0);

    // --- pickups
    const mag = p.stats.magnet;
    for (const k of this.pickups) {
      if (k.taken) continue;
      k.t += dt;
      const m = k.mesh;
      if (k.loose > 0) {
        // freshly dropped coins scatter, then hang in the air
        k.loose -= dt;
        k.vel.y -= 14 * dt;
        k.pos.addScaledVector(k.vel, dt);
        if (k.pos.y < 1) {
          k.pos.y = 1;
          k.vel.set(0, 0, 0);
        }
        if (this.city.solidAt(k.pos.x, k.pos.y, k.pos.z)) {
          k.pos.addScaledVector(k.vel, -dt);
          k.vel.set(0, 0, 0);
        }
      }
      m.rotation.y = k.t * 3;
      const dx = pp.x - k.pos.x,
        dy = pp.y - k.pos.y,
        dz = pp.z - k.pos.z,
        d = Math.hypot(dx, dy, dz);
      const reach = k.type === 'package' ? 3 : k.type === 'coin' || k.type === 'health' ? mag : Math.max(4.5, mag * 0.9);
      if (d < reach || k.pulled) {
        k.pulled = true;
        const sp = Math.max(30, p.speed * 1.5) * dt;
        if (d > 0.01) k.pos.addScaledVector(_v.set(dx, dy, dz), Math.min(1, sp / d));
      }
      if (d < 1.8) {
        this.removePickup(k);
        this.emit('pickup', k);
        this.fx.burst(pp.x, pp.y, pp.z, k.type === 'coin' ? 0xf5b83d : k.type === 'health' ? 0x7fdca4 : 0x39c9bd, 6, 6, 0.4, 0.35, 0);
      }
    }
    if (this.pickups.some((k) => k.taken)) this.pickups = this.pickups.filter((k) => !k.taken);

    // --- rings
    for (const r of this.rings) {
      r.mesh.rotation.z += dt * (r.active ? 1.6 : 0.3);
      const s = r.radius * (r.active ? 1 + Math.sin(this.time * 6) * 0.05 : 0.8);
      r.mesh.scale.setScalar(s);
      r.mat.color.set(r.active ? r.color : INK.paper);
      if (r.active && !r.done && Math.hypot(pp.x - r.pos.x, pp.y - r.pos.y, pp.z - r.pos.z) < r.radius + 1.2) {
        r.done = true;
        this.fx.burst(r.pos.x, r.pos.y, r.pos.z, 0xf5b83d, 24, 16, 0.6, 0.5, 0);
        this.emit('ring', r);
      }
    }
    // --- beacons (they animate in their shaders)
    for (const b of this.beacons) {
      b.t += dt;
      this._ringNear(b);
    }
    this.fx.update(dt);
  }

  _boss(b, dt, dist) {
    const p = this.player;
    if (b.track) {
      // a racer: it goes where its route says, and only snaps off a couple of shots at a hero right on its tail
      const t = b.track;
      b.vel.set(t.x - b.pos.x, t.y - b.pos.y, t.z - b.pos.z).multiplyScalar(1 / Math.max(dt, 1e-4));
      b.pos.set(t.x, t.y, t.z);
      b.cool -= dt;
      if (b.volley && b.cool <= 0 && dist < 60) {
        for (let i = 0; i < b.volley; i++) this.fire(b, 30 + b.level * 2, 0.3, 0xe8452c);
        b.cool = b.fireRate * 2.2;
        if (b.actions.Attack) b.actions.Attack.reset().setLoop(THREE.LoopOnce, 1).play();
      }
      return;
    }
    b.shields = b.shields.filter((s) => !s.dead);
    if (b.vulnerable > 0) {
      b.vulnerable -= dt;
      if (b.vulnerable <= 0) {
        b.stage++;
        this._raiseShields(b);
        this.emit('bossShield', b, true);
      }
    } else if (!b.shields.length) {
      b.vulnerable = 11;
      b.windowDmg = 0;
      b.bubble.visible = false;
      this.fx.burst(b.pos.x, b.pos.y, b.pos.z, 0x39c9bd, 40, 22, 0.8, 0.7, 0);
      this.emit('bossShield', b, false);
    }
    // drift between points around home
    b.wander -= dt;
    if (b.wander <= 0) {
      b.wander = 6 + Math.random() * 4;
      const a = Math.random() * TAU,
        r = 30 + Math.random() * 50;
      b.target.set(b.home.x + Math.cos(a) * r, b.home.y + (Math.random() - 0.5) * 24, b.home.z + Math.sin(a) * r);
      const minY = this.city.maxHeightNear(b.target.x, b.target.z, 14) + 14;
      if (b.target.y < minY) b.target.y = minY;
    }
    const k = b.vulnerable > 0 ? 0 : Math.min(1, dt * 0.45);
    b.pos.lerp(b.target, k);
    b.bubble.rotation.y += dt * 0.4;
    b.bubble.rotation.x += dt * 0.23;
    // volleys
    b.cool -= dt;
    if (b.cool <= 0 && b.vulnerable <= 0 && dist < 170) {
      const n = 3 + Math.min(4, b.stage + Math.floor(b.level / 2));
      for (let i = 0; i < n; i++) this.fire(b, 36 + b.level * 2, 0.22, 0xe8452c);
      b.cool = b.fireRate * (0.9 + Math.random() * 0.4);
      if (b.actions.Attack) b.actions.Attack.reset().setLoop(THREE.LoopOnce, 1).play();
    }
  }
}
