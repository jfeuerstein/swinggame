// The city answering the hero, outside the moves themselves:
//   wind    funnelled down the streets the way their traffic runs: every one-way street and avenue is a wind lane
//           (the real directions, so even-numbered streets blow east and odd ones west, Fifth Avenue downtown and
//           Madison up), with loose paper and long streaks blown along it and a push at your back if you go with it
//           (a headwind if you fight it).  Two-way avenues only carry the prevailing gusts.
//   steam   the striped stacks over the avenue manholes lift a hero passing low over one
//   rain    now and then a shower in the open city: drawn rain, a murkier distance, slick walls (short wall-runs,
//           long slides; src/player reads `wet`)
// The pigeons (src/world/streetlife.js) and the onlookers (src/world/crowd.js) live with the rest of their kind.
import * as THREE from 'three';
import { INK_GLSL } from './sky.js';

const AVE = /Ave|Broadway|Bowery|Park Row|Blvd/;
const isAve = (s) => s.type === 1 && s.atGrade !== false && (s.w >= 20 || AVE.test(s.name || ''));
const PAPERS = 16,
  STREAKS = 14,
  DROPS = 520,
  CELL = 64;

export class CityFX {
  constructor(scene, world, vents = []) {
    this.world = world;
    this.streets = world.streets;
    this.city = world.city;
    this.env = world.env;
    this.enabled = false; // the open city and dispatch shifts
    // how much a tailwind and a headwind push (a courier's mods change them: src/game/mods.js)
    this.tail = 1;
    this.head = 1;
    this.t = 0;
    // the wind where the hero is: a unit direction along the avenue, how hard (0..1), and how much of it reaches them
    // `lane` is true on a one-way street (the wind keeps to its traffic), `with` how far the hero is going with it (-1..1)
    this.wind = { x: 0, z: 0, k: 0, reach: 0, name: '', lane: false, ave: false, with: 0 };
    this._windT = 0;
    this.rain = 0;
    this._rainWant = 0;
    this._rainT = 150 + Math.random() * 200;
    this.urlRain = typeof location !== 'undefined' && /[?&]weather=rain\b/.test(location.search);
    this.forceRain = this.urlRain; // a rain shift sets it too (src/game/game.js)
    this.showers = true; // passing showers: the open city's, not a dispatch shift's (rain there is a shift of its own)
    this.ventCd = 0;
    this.onSteam = null;
    this.onRain = null;
    // the steam stacks, bucketed so the check under the hero is a lookup
    this.vents = new Map();
    for (let i = 0; i < vents.length; i += 3) {
      const k = Math.floor(vents[i] / CELL) + ',' + Math.floor(vents[i + 1] / CELL);
      let a = this.vents.get(k);
      if (!a) this.vents.set(k, (a = []));
      a.push(vents[i], vents[i + 1]);
    }
    this.group = new THREE.Group();
    this.group.name = 'cityfx';
    scene.add(this.group);
    this._buildWind();
    this._buildRain();
  }

  // ------------------------------------------------------------------ meshes
  _buildWind() {
    const u = this.env.uniforms;
    const mat = (light) =>
      new THREE.ShaderMaterial({
        uniforms: u,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `varying vec3 vN; varying float vDepth; varying float vX;
          void main(){ vN = normalize(mat3(instanceMatrix) * normal); vX = position.x;
            vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: /* glsl */ `precision highp float; varying vec3 vN; varying float vDepth; varying float vX;
          ${INK_GLSL}
          void main(){
            ${
              light
                ? `// a streak: a pale stroke, broken where the pen lifts near its ends
              if (vDepth < 9.0 || (abs(vX) > .38 && fract(vX * 7.0) > .55)) discard;   // (none across the lens)
              vec3 c = mix(uHaze, vec3(.97, .95, .9), .75);`
                : `// newsprint: off-white, a darker side, a few grey lines of type
              float lit = abs(dot(normalize(vN), uSunDir)) * .35 + .65;
              vec3 c = vec3(.93, .9, .82) * lit;
              c = mix(c, c * .78, step(.6, fract(vX * 9.0)) * .5);`
            }
            gl_FragColor = vec4(air(c, hazeAmount(vDepth) * .9), 1.0);
            #include <colorspace_fragment>
          }`,
      });
    const paper = new THREE.PlaneGeometry(0.34, 0.44);
    this.paper = new THREE.InstancedMesh(paper, mat(false), PAPERS);
    // a streak: two crossed strips one metre long (stretched per instance), so it reads from above and from the side
    const a = new THREE.PlaneGeometry(1, 0.045),
      b = new THREE.PlaneGeometry(1, 0.045).rotateX(Math.PI / 2);
    const streak = mergeTwo(a, b);
    this.streak = new THREE.InstancedMesh(streak, mat(true), STREAKS);
    for (const m of [this.paper, this.streak]) {
      m.frustumCulled = false;
      m.count = 0;
      m.visible = false;
      this.group.add(m);
    }
    this.papers = [];
    this.streaks = [];
  }

  _buildRain() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const seed = new Float32Array(DROPS * 3);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 3));
    g.instanceCount = DROPS;
    this.rainU = { uCam: { value: new THREE.Vector3() }, uTilt: { value: new THREE.Vector2() }, uRainK: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.env.uniforms, ...this.rainU },
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `attribute vec3 aSeed; uniform vec3 uCam; uniform vec2 uTilt; uniform float uRainK, uTime; varying float vDepth;
        void main(){
          // each drop is fixed in the world and wraps round a box about the camera, so nothing swims as you move
          vec3 w;
          w.x = uCam.x + mod(aSeed.x * 36.0 - uCam.x, 36.0) - 18.0;
          w.z = uCam.z + mod(aSeed.z * 36.0 - uCam.z, 36.0) - 18.0;
          float fall = uTime * 20.0 * (.85 + aSeed.y * .3);
          w.y = uCam.y + mod(aSeed.y * 30.0 - fall - uCam.y, 30.0) - 15.0;
          vec3 dir = normalize(vec3(uTilt.x, -1.0, uTilt.y));
          vec3 side = normalize(cross(dir, w - cameraPosition) + vec3(1e-4));
          // a hair on the glass, near or far: never wider than two pixels of a phone's screen or longer than forty
          float away = distance(w, cameraPosition);
          vec3 p = w + dir * position.y * min(.8, away * .05) + side * position.x * min(.035, away * .0026);
          vec4 mv = viewMatrix * vec4(p, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv;
          if (fract(aSeed.x * 7.13 + aSeed.z * 3.7) > uRainK) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);   // a light shower has fewer drops
        }`,
      fragmentShader: /* glsl */ `precision highp float; varying float vDepth;
        ${INK_GLSL}
        void main(){ gl_FragColor = vec4(air(vec3(.86, .9, .97), .25 + hazeAmount(vDepth) * .5), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.rainMesh = new THREE.Mesh(g, mat);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.group.add(this.rainMesh);
  }

  // ------------------------------------------------------------------ per frame
  /** Before the hero's step: the pushes on them this frame (wind, steam) and how wet the walls are. */
  apply(dt, p) {
    p.ext.set(0, 0, 0);
    if (!this.enabled) {
      p.wet = 0;
      return;
    }
    this.t += dt;
    this._findWind(dt, p);
    const w = this.wind,
      air = p.mode === 'air' || p.mode === 'swing';
    // the wind at your back (or in your face) in the avenue's canyon: a light push along it, more the faster it blows
    const vh = Math.hypot(p.vel.x, p.vel.z);
    w.with = w.reach > 0.05 && vh > 6 ? (p.vel.x * w.x + p.vel.z * w.z) / vh : 0;
    if (air && w.reach > 0) {
      const f = (w.lane ? 3.4 : 2.1) * w.k * w.reach * (w.with >= 0 ? this.tail : this.head);
      p.ext.x += w.x * f;
      p.ext.z += w.z * f;
    }
    // steam: low over a stack, it lifts you
    this.ventCd -= dt;
    if (p.mode === 'air' && p.pos.y - p.radius < 18) {
      const v = this._ventNear(p.pos.x, p.pos.z, 2.6);
      if (v) {
        p.ext.y += 16;
        if (this.ventCd <= 0) {
          this.ventCd = 1.4;
          p.vel.y = Math.max(p.vel.y, 10);
          p.floatT = Math.max(p.floatT || 0, 0.25);
          p._link('steam');
          this.onSteam?.(v);
        }
      }
    }
    p.wet += (this.rain - p.wet) * Math.min(1, dt * 0.5);
  }

  /** After the step: move the paper and streaks, the rain. */
  update(dt, cam, p) {
    const vis = this.enabled;
    this._weather(dt, vis);
    const ru = this.rainU,
      k = this.rain;
    this.rainMesh.visible = vis && k > 0.02;
    if (this.rainMesh.visible) {
      ru.uCam.value.copy(cam);
      ru.uRainK.value = Math.min(1, k * 1.15);
      ru.uTilt.value.set(this.wind.x * this.wind.k * 0.25, this.wind.z * this.wind.k * 0.25);
    }
    const fog = this.env.uniforms.uFogDensity;
    this.env.uniforms.uWet.value = Math.min(1, k * 1.7); // the cloud is there before the worst of it
    if (this._fog0 === undefined) this._fog0 = fog.value;
    fog.value = this._fog0 * (1 + k * 0.9);
    this._blow(dt, cam, p, vis);
  }

  _findWind(dt, p) {
    const w = this.wind;
    // the prevailing wind turns slowly over the hour; gusts come and go
    const ga = 2.2 + Math.sin(this.t * 0.011) * 0.6,
      gx = Math.cos(ga),
      gz = Math.sin(ga),
      gust = 0.5 + 0.5 * Math.max(0, Math.sin(this.t * 0.29) * Math.sin(this.t * 0.11 + 1.3));
    if ((this._windT -= dt) <= 0) {
      this._windT = 0.3;
      const s = this.streets.nearest(p.pos.x, p.pos.z, 45),
        near = s && s.seg.type === 1 && s.d < s.seg.w / 2 + 8;
      const lane = near && (s.seg.dir === 1 || s.seg.dir === 2);
      w.seg = near && (lane || isAve(s.seg)) ? s : null;
      if (w.seg) {
        const L = Math.hypot(s.dx, s.dz) || 1,
          dx = s.dx / L,
          dz = s.dz / L,
          // a lane blows the way its traffic runs (dir 1: the way the street was drawn); elsewhere with the gust
          sg = lane ? (s.seg.dir === 1 ? 1 : -1) : gx * dx + gz * dz >= 0 ? 1 : -1;
        w.x = dx * sg;
        w.z = dz * sg;
        w.along = lane ? 1 : Math.abs(gx * dx + gz * dz);
        w.lane = lane;
        w.ave = isAve(s.seg);
        w.name = s.seg.name || '';
      } else w.lane = false;
    }
    // the canyon carries it up to about the roofs; above them the hero is out of it
    const reach = w.seg ? Math.max(0, Math.min(1, (70 - p.pos.y) / 25)) : 0;
    w.reach += (reach - w.reach) * Math.min(1, dt * 2);
    // a lane is steady (a courier can plan on it), stronger down a wide avenue than a side street; elsewhere it gusts
    w.k = w.lane ? (w.ave ? 1 : 0.72) * (0.82 + 0.18 * gust) : (0.45 + 0.55 * (w.along || 0)) * gust * 0.7;
  }

  _ventNear(x, z, r) {
    const a = this.vents.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
    if (!a) return null;
    for (let i = 0; i < a.length; i += 2) if (Math.abs(a[i] - x) < r && Math.abs(a[i + 1] - z) < r) return { x: a[i], z: a[i + 1] };
    return null;
  }

  /** Paper tumbling along the avenue at street level, long streaks higher up around the hero. */
  _blow(dt, cam, p, vis) {
    const w = this.wind,
      on = vis && w.reach > 0.05 && w.k > 0.25 && w.seg;
    const sp = 9 + 9 * w.k;
    const spawn = (list, max, mk) => {
      if (on && list.length < max && Math.random() < dt * max * 0.6) list.push(mk());
    };
    // upwind of the hero, across the avenue's width
    const at = (y0, y1) => {
      const s = w.seg,
        half = s ? s.seg.w / 2 : 10,
        back = 25 + Math.random() * 35,
        across = (Math.random() * 2 - 1) * half;
      return {
        x: p.pos.x - w.x * back - w.z * across,
        y: y0 + Math.random() * (y1 - y0),
        z: p.pos.z - w.z * back + w.x * across,
        t: 0,
        life: 3 + Math.random() * 3,
        a: Math.random() * 6.28,
        spin: 3 + Math.random() * 5,
        len: 3 + Math.random() * 5,
      };
    };
    spawn(this.papers, PAPERS, () => at(0.3, 3));
    spawn(this.streaks, STREAKS, () => at(2, Math.max(8, p.pos.y + 10)));
    const m4 = (this._m ||= new THREE.Matrix4()),
      q = (this._q ||= new THREE.Quaternion()),
      e = (this._e ||= new THREE.Euler()),
      v = (this._v ||= new THREE.Vector3()),
      s = (this._s ||= new THREE.Vector3());
    const yaw = Math.atan2(-w.z, w.x);
    let n = 0;
    for (let i = this.papers.length - 1; i >= 0; i--) {
      const o = this.papers[i];
      o.t += dt;
      o.a += o.spin * dt;
      o.x += w.x * sp * 0.8 * dt;
      o.z += w.z * sp * 0.8 * dt;
      // skipping and lifting: paper bounces along the street rather than flying straight
      o.y = Math.max(0.15, o.y + Math.sin(o.t * 2.3 + o.spin) * 1.4 * dt);
      if (o.t > o.life || !on) {
        this.papers.splice(i, 1);
        continue;
      }
      e.set(o.a, yaw + Math.sin(o.a * 0.5), o.a * 0.7);
      q.setFromEuler(e);
      const f = Math.min(1, o.t * 3, (o.life - o.t) * 3);
      this.paper.setMatrixAt(n++, m4.compose(v.set(o.x, o.y, o.z), q, s.set(f, f, f)));
    }
    this.paper.count = n;
    this.paper.visible = n > 0;
    if (n) this.paper.instanceMatrix.needsUpdate = true;
    n = 0;
    q.setFromAxisAngle((this._up ||= new THREE.Vector3(0, 1, 0)), yaw);
    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const o = this.streaks[i];
      o.t += dt;
      o.x += w.x * sp * 1.6 * dt;
      o.z += w.z * sp * 1.6 * dt;
      if (o.t > o.life * 0.5 || !on) {
        this.streaks.splice(i, 1);
        continue;
      }
      // a streak draws on and off: it grows from its tail, then shrinks into its head
      const k = o.t / (o.life * 0.5),
        L = o.len * Math.sin(k * Math.PI);
      this.streak.setMatrixAt(n++, m4.compose(v.set(o.x, o.y, o.z), q, s.set(Math.max(0.01, L), 1, 1)));
    }
    this.streak.count = n;
    this.streak.visible = n > 0;
    if (n) this.streak.instanceMatrix.needsUpdate = true;
  }

  /** Showers: now and then, for a minute or two. */
  _weather(dt, vis) {
    if (this.forceRain) this._rainWant = vis ? 1 : 0;
    else if (!vis || !this.showers) this._rainWant = 0;
    else if ((this._rainT -= dt) <= 0) {
      if (this._rainWant > 0) {
        this._rainWant = 0;
        this._rainT = 240 + Math.random() * 360;
      } else if (Math.random() < 0.45) {
        this._rainWant = 0.5 + Math.random() * 0.5;
        this._rainT = 70 + Math.random() * 80;
        this.onRain?.(true);
      } else this._rainT = 120 + Math.random() * 180;
    }
    const before = this.rain;
    this.rain += (this._rainWant - this.rain) * Math.min(1, dt * 0.25);
    if (Math.abs(this._rainWant - this.rain) < 0.003) this.rain = this._rainWant;
    if (before > 0.05 && this.rain <= 0.05 && !this._rainWant) this.onRain?.(false);
  }
}

/** Two plane geometries as one (positions, normals, uvs and indices). */
function mergeTwo(a, b) {
  const g = new THREE.BufferGeometry(),
    n = a.attributes.position.count;
  for (const k of ['position', 'normal', 'uv']) {
    const A = a.attributes[k].array,
      B = b.attributes[k].array,
      out = new Float32Array(A.length + B.length);
    out.set(A);
    out.set(B, A.length);
    g.setAttribute(k, new THREE.BufferAttribute(out, a.attributes[k].itemSize));
  }
  const ia = a.index.array,
    ib = b.index.array,
    idx = new Uint16Array(ia.length + ib.length);
  idx.set(ia);
  for (let i = 0; i < ib.length; i++) idx[ia.length + i] = ib[i] + n;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
