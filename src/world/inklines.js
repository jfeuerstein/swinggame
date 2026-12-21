// Ink linework for the city: every roof edge and every real building corner gets a
// line of constant screen width, the way a poster artist outlines a block before
// filling it.  Lines are camera-facing ribbons expanded in the vertex shader, take
// the same haze step as their building, and thin out to nothing in the far layers.
import * as THREE from 'three';
import { INK_GLSL } from './sky.js';

export const lineUniforms = { uRes: { value: new THREE.Vector2(780, 1688) }, uLineW: { value: 1.35 } };
export function setLineViewport(w, h, pr) {
  lineUniforms.uRes.value.set(w * pr, h * pr);
}

const VERT = /* glsl */ `
attribute vec3 aB; attribute float aSide; attribute vec2 aCenter; attribute float aEnd;
uniform vec2 uRes; uniform float uLineW, uPx, uFogDensity, uPrint, uBoil, uRoofR;
varying float vHaze; varying float vEnd; varying float vSeg;
float lh(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
void main(){
  // (a rooftop box's outline folds away with it where the modelled plant stands in: aEnd 2 and 3 mark those)
  if (aEnd > 1.5 && distance(cameraPosition.xz, aCenter) < uRoofR) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  vEnd = mod(aEnd, 2.0); vSeg = lh(position.xz + aB.xz);
  float fd = distance(cameraPosition.xz, aCenter) * uFogDensity;
  vHaze = 1.0 - exp(-fd * fd);
  vec4 va = viewMatrix * vec4(position, 1.0), vb = viewMatrix * vec4(aB, 1.0);
  // clip the segment against a near plane so lines running past the camera never flip
  float nz = -0.4;
  if (va.z > nz && vb.z > nz) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  if (va.z > nz) va = mix(va, vb, (va.z - nz) / (va.z - vb.z));
  else if (vb.z > nz) vb = mix(vb, va, (vb.z - nz) / (vb.z - va.z));
  // pull the line toward the eye along its own view ray (screen position unchanged) so it wins against the faces
  // it sits on: a few centimetres up close, a few metres far away.  A constant clip-space bias would grow with the
  // square of distance and let far lines show through nearer buildings.
  va.xyz *= 1.0 - 0.04 / max(0.4, -va.z) - 0.004;
  vec4 ca = projectionMatrix * va, cb = projectionMatrix * vb;
  vec2 sa = ca.xy / ca.w * uRes, sb = cb.xy / cb.w * uRes;
  vec2 d = sb - sa; float L = length(d);
  vec2 n = L > 1e-4 ? vec2(-d.y, d.x) / L : vec2(0.0, 1.0);
  float w = uLineW * uPx * (1.0 - smoothstep(.22, .62, vHaze));
  // drawn, not plotted: each end of a line has its own pen pressure, and the whole line wobbles a hair on twos
  w *= mix(1.0, mix(.45, 1.55, lh(position.xz * .37)), uPrint);
  vec2 wob = (vec2(lh(position.xz + uBoil), lh(position.zx - uBoil * 1.3)) - .5) * .9 * uPx * uPrint;
  ca.xy += (n * aSide * w + wob) / uRes * ca.w;
  gl_Position = ca;
}`;

const FRAG = /* glsl */ `precision highp float;
varying float vHaze; varying float vEnd; varying float vSeg;
${INK_GLSL}
void main(){
  // the pen lifts now and then: a short gap in some lines
  if (uPrint > .5 && vSeg < .45) { float g = fract(vEnd * (2.0 + floor(vSeg * 6.0)) + vSeg * 3.0); if (g > .8 && g < .9) discard; }
  gl_FragColor = vec4(mix(uDeep, uHaze, layered(vHaze) * .94), 1.0);
  #include <colorspace_fragment>
}`;

export function makeLineMaterial(env) {
  return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...env.uniforms, ...lineUniforms } });
}

/** Line ribbons for a list of prisms: roof outlines plus corners that turn by more than ~40 degrees. */
/** `extras`: prisms whose walls are drawn (and lined) elsewhere, so only their roofline is lined here. */
export function buildLineGeometry(prisms, extras = null) {
  let segs = 0;
  for (const p of prisms) segs += p.n * (p.top ? 3 : 2);
  const pos = new Float32Array(segs * 12),
    b = new Float32Array(segs * 12),
    side = new Float32Array(segs * 4),
    ctr = new Float32Array(segs * 8),
    end = new Float32Array(segs * 4);
  let v = 0,
    fold = 0;
  const seg = (ax, ay, az, bx, by, bz, cx, cz) => {
    const o = v * 3;
    pos.set([ax, ay, az, ax, ay, az, bx, by, bz, bx, by, bz], o);
    b.set([bx, by, bz, bx, by, bz, ax, ay, az, ax, ay, az], o);
    side.set([1, -1, -1, 1], v);
    end.set([fold, fold, fold + 1, fold + 1], v);
    for (let k = 0; k < 4; k++) {
      ctr[(v + k) * 2] = cx;
      ctr[(v + k) * 2 + 1] = cz;
    }
    v += 4;
  };
  for (const p of prisms) {
    const { pts, n, y0, y1 } = p;
    const cx = p.cx !== undefined ? p.cx : (p.minx + p.maxx) / 2,
      cz = p.cz !== undefined ? p.cz : (p.minz + p.maxz) / 2;
    const T = p._top; // the roofline as built: per face, its outer ends and height (a parapet's coping, a cornice)
    fold = p.fold ? 2 : 0;
    if (p.top) {
      // a landmark's lofted prism: its top outline, the folds running up from each bottom corner to the top one
      // over it, and the soffit's outline when it is held up off the ground (all drawn with its walls, never as an extra)
      const t = p.top;
      for (let a = 0; a < n && !(extras && extras.has(p)); a++) {
        const c = (a + 1) % n;
        if (Math.hypot(t[c * 3] - t[a * 3], t[c * 3 + 2] - t[a * 3 + 2]) > 0.05)
          seg(t[a * 3], t[a * 3 + 1], t[a * 3 + 2], t[c * 3], t[c * 3 + 1], t[c * 3 + 2], cx, cz);
        seg(pts[a * 2], y0, pts[a * 2 + 1], t[a * 3], t[a * 3 + 1], t[a * 3 + 2], cx, cz);
        if (y0 > 0.5 && Math.hypot(pts[c * 2] - pts[a * 2], pts[c * 2 + 1] - pts[a * 2 + 1]) > 0.05)
          seg(pts[a * 2], y0, pts[a * 2 + 1], pts[c * 2], y0, pts[c * 2 + 1], cx, cz);
      }
      continue;
    }
    for (let a = 0; a < n; a++) {
      const c = (a + 1) % n,
        pr = (a + n - 1) % n;
      const ax = pts[a * 2],
        az = pts[a * 2 + 1],
        bx = pts[c * 2],
        bz = pts[c * 2 + 1];
      if (T) seg(T[a * 5], T[a * 5 + 4], T[a * 5 + 1], T[a * 5 + 2], T[a * 5 + 4], T[a * 5 + 3], cx, cz);
      else seg(ax, y1, az, bx, y1, bz, cx, cz);
      // a corner only where the outline really turns, so curved facades stay clean
      const ux = ax - pts[pr * 2],
        uz = az - pts[pr * 2 + 1],
        wx = bx - ax,
        wz = bz - az;
      const cos = (ux * wx + uz * wz) / (Math.hypot(ux, uz) * Math.hypot(wx, wz) || 1);
      if (cos < 0.76 && y1 - y0 > 1.2 && !(extras && extras.has(p))) seg(ax, y0, az, ax, T ? Math.max(T[pr * 5 + 4], T[a * 5 + 4]) : y1, az, cx, cz);
    }
  }
  const idx = new Uint32Array((v / 4) * 6);
  for (let q = 0, i = 0; q < v; q += 4) {
    idx[i++] = q;
    idx[i++] = q + 1;
    idx[i++] = q + 2;
    idx[i++] = q;
    idx[i++] = q + 2;
    idx[i++] = q + 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, v * 3), 3));
  g.setAttribute('aB', new THREE.BufferAttribute(b.subarray(0, v * 3), 3));
  g.setAttribute('aSide', new THREE.BufferAttribute(side.subarray(0, v), 1));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end.subarray(0, v), 1));
  g.setAttribute('aCenter', new THREE.BufferAttribute(ctr.subarray(0, v * 2), 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** Line ribbons along closed outlines lying flat at height y (shoreline, park edges). */
/** keep(ax, az, bx, bz), when given, drops the edges it returns false for (a seam between two parks). */
export function buildOutlineGeometry(polys, y, step = 1, keep = null) {
  const prisms = [];
  for (const flat of polys) {
    const pts = flat.length / 2 > 2 ? flat : null;
    if (!pts) continue;
    prisms.push({ pts, n: pts.length / 2, y0: y, y1: y, flat: true });
  }
  const skip = (p, a) => {
    if (!keep) return false;
    const c = Math.min(p.n, a + step) % p.n;
    return !keep(p.pts[a * 2], p.pts[a * 2 + 1], p.pts[c * 2], p.pts[c * 2 + 1]);
  };
  let segs = 0;
  for (const p of prisms) for (let a = 0; a < p.n; a += step) if (!skip(p, a)) segs++;
  const pos = new Float32Array(segs * 12),
    b = new Float32Array(segs * 12),
    side = new Float32Array(segs * 4),
    ctr = new Float32Array(segs * 8),
    end = new Float32Array(segs * 4);
  let v = 0;
  for (const p of prisms) {
    for (let a = 0; a < p.n; a += step) {
      if (skip(p, a)) continue;
      const c = Math.min(p.n, a + step) % p.n;
      const ax = p.pts[a * 2],
        az = p.pts[a * 2 + 1],
        bx = p.pts[c * 2],
        bz = p.pts[c * 2 + 1];
      const o = v * 3;
      pos.set([ax, y, az, ax, y, az, bx, y, bz, bx, y, bz], o);
      b.set([bx, y, bz, bx, y, bz, ax, y, az, ax, y, az], o);
      side.set([1, -1, -1, 1], v);
      end.set([0, 0, 1, 1], v);
      const mx = (ax + bx) / 2,
        mz = (az + bz) / 2;
      for (let k = 0; k < 4; k++) {
        ctr[(v + k) * 2] = mx;
        ctr[(v + k) * 2 + 1] = mz;
      }
      v += 4;
    }
  }
  const idx = new Uint32Array((v / 4) * 6);
  for (let q = 0, i = 0; q < v; q += 4) {
    idx[i++] = q;
    idx[i++] = q + 1;
    idx[i++] = q + 2;
    idx[i++] = q;
    idx[i++] = q + 2;
    idx[i++] = q + 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, v * 3), 3));
  g.setAttribute('aB', new THREE.BufferAttribute(b.subarray(0, v * 3), 3));
  g.setAttribute('aSide', new THREE.BufferAttribute(side.subarray(0, v), 1));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end.subarray(0, v), 1));
  g.setAttribute('aCenter', new THREE.BufferAttribute(ctr.subarray(0, v * 2), 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere = function () {
    this.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  };
  return g;
}
