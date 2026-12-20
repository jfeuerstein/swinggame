// Things drifting down through a district, one instanced mesh each, recycled round the camera and shown only where
// their district's medium is printed (and the media are on), thinning out across the border:
//   tape     ticker tape in the Financial District's canyons: the Engraved Note's one moving line, and the one thing
//            in the district that never holds a pose (it moves every frame while the locals keep to eight a second)
//   leaves   leaves coming down uptown, the Picture Book's loose marks: green, ochre, coral and rust
// They sit on the comic layer, flat paper over the print, so the hatching or the wash never swallows them; they spawn
// in the camera's view cone and in open air.  Reduced motion keeps the air clear.
import * as THREE from 'three';
import { mulberry32 } from '../core/util.js';
import { keepComic } from '../core/toon.js';

function tapeGeometry() {
  // a strip of tape, a metre long and drawn twice as wide as the real thing so it reads at a distance, curled as it
  // falls (the curl is built into the geometry)
  const geo = new THREE.PlaneGeometry(0.13, 1.0, 1, 8),
    p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setX(i, p.getX(i) + Math.sin(y * 4.2) * 0.07);
    p.setZ(i, Math.cos(y * 4.2) * 0.07);
  }
  return geo;
}
function leafGeometry() {
  // a leaf a little larger than life, pointed at both ends and cupped along its midrib
  const sh = new THREE.Shape();
  sh.moveTo(0, -0.26);
  sh.bezierCurveTo(0.2, -0.16, 0.2, 0.12, 0, 0.26);
  sh.bezierCurveTo(-0.2, 0.12, -0.2, -0.16, 0, -0.26);
  const geo = new THREE.ShapeGeometry(sh, 6),
    p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getX(i) * p.getX(i) * 1.6);
  return geo;
}
export const DRIFTS = {
  // `band` is where a strip starts, above or below the camera; `top` is where it starts again once it has fallen through
  tape: {
    n: 140,
    geo: tapeGeometry,
    seed: 1886,
    fall: [0.9, 1.7],
    spin: 3,
    band: [-14, 26],
    top: [4, 28],
    tones: ['#FBF6E6', '#ffffff', '#E3C977', '#F4EBCF', '#C9A44C'],
  }, // 1886: the first ticker-tape parade
  leaves: {
    n: 90,
    geo: leafGeometry,
    seed: 1858,
    fall: [0.55, 1.1],
    spin: 5,
    band: [-16, 8],
    top: [1, 9],
    tones: ['#C9A43C', '#E98A6D', '#7FA36B', '#9a5a32', '#D9773F'],
  }, // 1858: the park's plan
};

export class Drift {
  constructor(group, world, mediumIndex = 0, kind = 'tape') {
    const spec = (this.spec = DRIFTS[kind]),
      N = (this.N = spec.n);
    this.world = world;
    this.mi = mediumIndex;
    this.k = 0;
    this.t = 0;
    this.still = false;
    this.yaw = 0;
    const geo = spec.geo();
    geo.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(geo, keepComic(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), N);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    const tones = spec.tones.map((h) => new THREE.Color(h));
    for (let i = 0; i < N; i++) this.mesh.setColorAt(i, tones[i % tones.length]);
    group.add(this.mesh);
    this.rnd = mulberry32(spec.seed);
    this.strips = [];
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this._w = [];
  }

  _spawn(s, cam, top) {
    // mostly in the cone the camera looks along (a portrait frame is narrow, so strips behind it are wasted), and
    // in open air: the canyons are narrow, and a strip spawned inside a tower is a strip nobody sees
    const r = this.rnd,
      city = this.world.city;
    for (let tries = 0; tries < 5; tries++) {
      const a = this.yaw + (r() - 0.5) * 2.3,
        d = 3 + r() * 27;
      s.x = cam.x + Math.sin(a) * d;
      s.z = cam.z + Math.cos(a) * d;
      const [lo, hi] = top ? this.spec.top : this.spec.band;
      s.y = Math.max(1, cam.y + lo + r() * (hi - lo));
      if (!city || !city.solidAt(s.x, s.y, s.z)) break;
    }
    const f = this.spec.fall;
    s.fall = f[0] + r() * (f[1] - f[0]);
    s.ph = r() * 6.28;
    s.spin = (r() - 0.5) * this.spec.spin;
    s.yaw = r() * 6.28;
    s.sway = 0.5 + r() * 0.8;
  }

  /** @param look  a point the camera looks toward (the hero), so new strips spawn where they will be seen */
  update(dt, cam, enabled, look) {
    const media = this.world.media,
      uMedia = this.world.env.uniforms.uMedia;
    const w = enabled && !this.still && media && uMedia && uMedia.value > 0.5 ? media.liveWeights(cam.x, cam.z, this._w)[this.mi] : 0;
    this.k += (w - this.k) * Math.min(1, dt * 1.5);
    const count = Math.round(this.N * this.k);
    this.mesh.visible = count > 0;
    if (!count) {
      this.mesh.count = 0;
      return;
    }
    this.t += dt;
    if (look) {
      const lx = look.x - cam.x,
        lz = look.z - cam.z;
      if (lx * lx + lz * lz > 0.01) this.yaw = Math.atan2(lx, lz);
    }
    const fx = Math.sin(this.yaw),
      fz = Math.cos(this.yaw);
    const S = this.strips;
    while (S.length < count) {
      const s = {};
      this._spawn(s, cam, false);
      S.push(s);
    }
    for (let i = 0; i < count; i++) {
      const s = S[i];
      s.y -= s.fall * dt;
      s.x += Math.sin(this.t * s.sway + s.ph) * 0.7 * dt + 0.35 * dt; // a little breeze off the harbour
      s.z += Math.cos(this.t * s.sway * 0.8 + s.ph) * 0.5 * dt;
      s.yaw += s.spin * dt;
      const rx = s.x - cam.x,
        rz = s.z - cam.z;
      if (s.y < 0.2 || rx * rx + rz * rz > 34 * 34 || s.y > cam.y + 44 || s.y < cam.y - 30) this._spawn(s, cam, true);
      else if (rx * fx + rz * fz < -6) this._spawn(s, cam, true); // left behind as the camera turns: drop it in ahead
      this._e.set(Math.sin(this.t * 1.7 + s.ph) * 0.6, s.yaw, Math.cos(this.t * 1.3 + s.ph) * 0.5);
      this._m.compose(this._v.set(s.x, s.y, s.z), this._q.setFromEuler(this._e), this._s);
      this.mesh.setMatrixAt(i, this._m);
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
