// Art direction lives here.  The game is drawn as a screen-printed Art Deco
// travel poster: every district is one "print" made from a handful of flat
// inks.  All custom shaders read the same ink uniforms, so swapping a palette
// re-inks the whole city.
//
// Ink roles
//   zen / mid / low   sky bands, zenith to horizon (low doubles as the paper)
//   disc              sun or moon
//   lit / half / shade   building faces: sunlit, glancing, in shadow
//   deep              darkest ink: street-level shadow, outlines
//   accent            lit windows, highlights
//   haze              colour distant layers print in (atmospheric perspective)
//   street / walk / park / parkLit / water / waterLine   ground inks
import * as THREE from 'three';
import { mediaUniforms, MEDIA } from './media.js';

const C = (h) => new THREE.Color(h);
const P = (label, sun, night, inks) => {
  const o = { label, sun, night };
  for (const k in inks) o[k] = C(inks[k]);
  return o;
};

export const TIMES = {
  golden: P('Brass Hour', [-0.62, 0.36, 0.48], 0.12, {
    zen: '#2f7186',
    mid: '#f3b77c',
    low: '#fbe7c0',
    disc: '#fff3d2',
    lit: '#f2ac6b',
    half: '#cf6d4b',
    shade: '#8c5262',
    deep: '#3a2d50',
    accent: '#ffd866',
    haze: '#f1cf9e',
    street: '#56425c',
    walk: '#c2907a',
    park: '#66885a',
    parkLit: '#a7b879',
    water: '#3d8190',
    waterLine: '#f6d9a8',
  }),
  day: P('Harbor Blue', [0.42, 0.74, 0.46], 0.0, {
    zen: '#2d7cb6',
    mid: '#84c6e2',
    low: '#eef4e2',
    disc: '#fffbe6',
    lit: '#f7ebd2',
    half: '#e59c6c',
    shade: '#5584ab',
    deep: '#264b6e',
    accent: '#ff6b4a',
    haze: '#cfe5e8',
    street: '#4a5e75',
    walk: '#cfd5c8',
    park: '#4d8a72',
    parkLit: '#9dc28c',
    water: '#3586b4',
    waterLine: '#c6e9f0',
  }),
  morning: P('Mint Morning', [0.68, 0.34, -0.38], 0.04, {
    zen: '#58ad9f',
    mid: '#bfe2c6',
    low: '#fdf2d4',
    disc: '#ffffff',
    lit: '#fff0cf',
    half: '#f1b47a',
    shade: '#5b9893',
    deep: '#2c5860',
    accent: '#e8503a',
    haze: '#e3eed4',
    street: '#48686f',
    walk: '#d9d3b9',
    park: '#589a76',
    parkLit: '#a6cf96',
    water: '#3c9896',
    waterLine: '#e0f5e8',
  }),
  dusk: P('Marquee', [-0.74, 0.16, -0.22], 0.8, {
    zen: '#281d5a',
    mid: '#a03c85',
    low: '#ff9c5c',
    disc: '#ffdc8f',
    lit: '#ff916c',
    half: '#c25689',
    shade: '#5d3d8c',
    deep: '#2a1f55',
    accent: '#ffe066',
    haze: '#d6658a',
    street: '#3a2d5e',
    walk: '#7a5a96',
    park: '#3c7a68',
    parkLit: '#5ea486',
    water: '#3b2f7b',
    waterLine: '#ff9cb0',
  }),
  sunset: P('Sunset Limited', [-0.78, 0.13, 0.3], 0.38, {
    zen: '#3a3577',
    mid: '#df5f78',
    low: '#ffc47c',
    disc: '#fff1bb',
    lit: '#ffb27a',
    half: '#d8667b',
    shade: '#68488a',
    deep: '#33245a',
    accent: '#ffe27a',
    haze: '#f0a28b',
    street: '#47355e',
    walk: '#9a6a7e',
    park: '#4f7a5e',
    parkLit: '#8aa86e',
    water: '#5a4a8a',
    waterLine: '#ffbaa2',
  }),
  storm: P('Slate & Signal', [0.25, 0.7, 0.32], 0.22, {
    zen: '#4d5d71',
    mid: '#8d9aa6',
    low: '#dcdbce',
    disc: '#f0f1e6',
    lit: '#d8d4c4',
    half: '#9ca59d',
    shade: '#66747e',
    deep: '#34404c',
    accent: '#f4c22e',
    haze: '#c3c8c2',
    street: '#465260',
    walk: '#a8aca2',
    park: '#4f7f5f',
    parkLit: '#86a878',
    water: '#4b6b7b',
    waterLine: '#c2d0d2',
  }),
  night: P('Midnight Edition', [0.34, 0.5, 0.52], 1.0, {
    zen: '#0b0f2e',
    mid: '#24357a',
    low: '#4a5ea8',
    disc: '#f5edd2',
    lit: '#5872c4',
    half: '#3b4f9c',
    shade: '#283672',
    deep: '#121a3e',
    accent: '#ffd866',
    haze: '#3e5299',
    street: '#1d2652',
    walk: '#35448c',
    park: '#285a58',
    parkLit: '#3d8270',
    water: '#1f2e6c',
    waterLine: '#5c7ad2',
  }),
};

/** Shared GLSL: ink uniforms, print grain, halftone screen, layered haze. */
export const INK_GLSL = /* glsl */ `
uniform vec3 uSunDir, uZen, uMid, uLow, uDisc, uLit, uHalf, uShade, uDeep, uAccent, uHaze, uStreet, uWalk, uPark, uParkLit, uWater, uWaterLine;
uniform float uFogDensity, uNight, uTime, uPx, uFlow, uBoil, uPrint, uTempo; // uTempo 0..1: back-to-back perfect releases tighten the print
uniform vec4 uHero;      // the hero on screen: ndc x, ndc y, view depth, clearing radius (ndc)
uniform sampler2D uShadowMap; uniform mat4 uShadowMat; uniform float uShadowOn, uShadowTexel;
// how much of the sun a point sees (src/world/shadows.js draws the map): 0 in a building's shadow, 1 in the open.
// n pushes the lookup off the surface, so a wall never shadows itself
float sunLight(vec3 wp, vec3 n){
  if (uShadowOn < .5) return 1.0;
  vec3 c = (uShadowMat * vec4(wp + n * .45, 1.0)).xyz;
  vec2 e2 = abs(c.xy * 2.0 - 1.0);
  float edge = smoothstep(.82, .98, max(e2.x, e2.y));
  if (edge >= 1.0 || c.z >= 1.0) return 1.0;
  float z = c.z - .00012, t = uShadowTexel;
  float s = step(z, texture2D(uShadowMap, c.xy + vec2(-.6, -.6) * t).x) + step(z, texture2D(uShadowMap, c.xy + vec2(.6, -.6) * t).x)
          + step(z, texture2D(uShadowMap, c.xy + vec2(-.6, .6) * t).x) + step(z, texture2D(uShadowMap, c.xy + vec2(.6, .6) * t).x);
  return mix(s * .25, 1.0, edge);
}
float hash(vec2 p){ p = fract(mod(p, 289.0) * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }     // mod first: grid ids far from the origin would otherwise run out of float precision and stripe
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
// paper tooth: a little uneven ink lay-down, locked to the screen like a print
vec3 printGrain(vec3 c){ float g = hash(floor(gl_FragCoord.xy / uPx)); return c * (0.982 + 0.036 * g * (1.0 - uTempo * .5)); }
// 45 degree halftone screen; v is ink coverage 0..1
float halftone(float v){ vec2 p = gl_FragCoord.xy / (uPx * (4.5 - uTempo * .9)); p = vec2(p.x + p.y, p.x - p.y) * .7071; vec2 f = fract(p) - .5;
  return 1.0 - smoothstep(-.06, .06, length(f) - .72 * sqrt(clamp(v, 0.0, 1.0))); }
// distance haze, used un-banded for the ground and banded per building for the skyline layers
float hazeAmount(float depth){ float fd = depth * uFogDensity; return clamp(1.0 - exp(-fd * fd), 0.0, 1.0); }
float layered(float f){ float x = f * 6.0; return (floor(x) + smoothstep(.3, .7, fract(x))) / 6.0; }
// Comic shading drawn onto surfaces (p in metres on the surface, so it never slides across the screen).
// Like a printer's screen, the spacing doubles each time the distance doubles, so the marks keep their size in
// the picture; between octaves every second mark fades out.  Hatching redraws ("boils") twelve times a second.
float hatchAt(vec2 p, vec2 d, float s, float width){
  float t = dot(p, d) / s, a = dot(p, vec2(-d.y, d.x)) / s;
  t += .035 * sin(a * .7 + uBoil * 2.3) + fract(sin(uBoil * 12.9898 + d.y * 4.1) * 43758.5453) * .3;
  float id = floor(t + .5);
  // a drawn stroke: it swells and thins along its length, and the pen lifts now and then
  float w = width * (.55 + .8 * (.5 + .5 * sin(a * .22 + id * 2.7)));
  float lift = step(.09, fract(a * .022 + id * .37));
  float fw = fwidth(t), dl = abs(fract(t + .5) - .5);
  return (1.0 - smoothstep(w * .5 - fw, w * .5 + fw, dl)) * lift;
}
// dir > 0: the main 45 degree hatch; dir < 0: the cross hatch, at a shallower angle so the two never make a mesh
float hatchLines(vec2 p, float dir, float dist, float width){
  vec2 d = dir > 0.0 ? vec2(.7071, .7071) : vec2(.92, -.39);
  float oct = log2(max(dist * .009, .4) / .4), lo = floor(oct), k = oct - lo, s = .4 * exp2(lo);
  return mix(hatchAt(p, d, s, width), hatchAt(p, d, s * 2.0, width), k);
}
// Painted surfaces: overlapping brush strokes laid along the surface (p in metres), each a slightly different
// value, with ragged edges.  Like the hatch, the strokes double in size each time the distance doubles, so they
// keep their size in the picture.  Returns 0..1.
float paintAt(vec2 p){
  vec2 w = vec2(noise(p * .9 + 3.1), noise(p * .9 + 8.3)) - .5;
  vec2 q = p + w * 1.2;
  float a = noise(vec2(q.x * .45, q.y * 2.1));
  float b = noise(vec2(q.x * 1.5 + q.y * 1.1, q.y * .5 - q.x * .35) + 17.0);
  return smoothstep(.2, .8, a * .62 + b * .38);
}
float paint(vec2 p, float dist){
  float oct = log2(max(dist * .025, 1.0)), lo = floor(oct), k = oct - lo, s = exp2(lo);
  return mix(paintAt(p / s), paintAt(p / (s * 2.0) + 31.0), k);
}
// lay paint over a colour: darker strokes run cool, lighter ones warm, the way a painter mixes on the canvas
vec3 painted(vec3 c, float v, float amt){ return c * mix(vec3(1.0), mix(vec3(.9, .93, 1.0), vec3(1.07, 1.03, .95), v), amt); }
// printed dots on a surface at coverage v, on the same doubling screen
float dotsAt(vec2 p, float s, float v){
  vec2 g = p / s; g = vec2(g.x + g.y, g.x - g.y) * .7071;
  float fw = fwidth(g.x), r = length(fract(g) - .5);
  return 1.0 - smoothstep(-fw, fw, r - .45 * sqrt(v));
}
float surfDots(vec2 p, float dist, float v){
  float oct = log2(max(dist * .0062, .26) / .26), lo = floor(oct), k = oct - lo, s = .26 * exp2(lo);
  return mix(dotsAt(p, s, v), dotsAt(p, s * 2.0, v), k);
}
`;

const INKS = ['zen', 'mid', 'low', 'disc', 'lit', 'half', 'shade', 'deep', 'accent', 'haze', 'street', 'walk', 'park', 'parkLit', 'water', 'waterLine'];
const WHITE = new THREE.Color('#ffffff');
// the clean look has no print pass, so a district's medium arrives as its inks alone: every ink of the hour is
// re-mixed from the medium's paper, ink and key by its brightness (lit windows and signs take the first spot ink)
const MEDIUM_INKS = MEDIA.map((m) => ({
  d: [C(m.day.key), C(m.day.ink), C(m.day.paper)],
  n: [C(m.night.paper), C(m.night.key).lerp(C(m.night.ink), 0.35), C(m.night.ink)],
  spot: C(m.spots[0]),
  extra: C(m.extra),
}));
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const _t = new THREE.Color(),
  _r = new THREE.Color();
function ramp(out, [a, b, c], k) {
  return k < 0.35 ? out.copy(a).lerp(b, k / 0.35) : out.copy(b).lerp(c, (k - 0.35) / 0.65);
}

export class Environment {
  constructor(scene) {
    this.scene = scene;
    const u = (this.uniforms = {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uFogDensity: { value: 0.00036 },
      uNight: { value: 0 },
      uTime: { value: 0 },
      uPx: { value: 1 },
      uFlow: { value: 0 },
      uBoil: { value: 0 },
      uPrint: { value: 0 },
      uTempo: { value: 0 },
      uHero: { value: new THREE.Vector4(0, 0, -1, 0) },
    });
    for (const k of ['Zen', 'Mid', 'Low', 'Disc', 'Lit', 'Half', 'Shade', 'Deep', 'Accent', 'Haze', 'Street', 'Walk', 'Park', 'ParkLit', 'Water', 'WaterLine'])
      u['u' + k] = { value: new THREE.Color() };
    Object.assign(u, mediaUniforms()); // the district map (src/world/media.js), filled in by useMedia
    // real lights only drive the toon-shaded characters, drones and cars
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.0);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.0);
    scene.add(this.hemi, this.sun, this.sun.target);
    scene.fog = new THREE.FogExp2(0xffffff, 0.00036);

    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 18),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        uniforms: u,
        vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position * 100.0, 1.0); gl_Position = p.xyww; }`,
        fragmentShader: `precision highp float;
        varying vec3 vDir;
        ${INK_GLSL}
        // one row of cumulus around the horizon: q = (azimuth in turns, elevation in radians); returns the signed
        // distance to the nearest cloud's outline (negative inside) and how high up that cloud the point is (0 at its
        // flat base, 1 at its crown)
        vec2 cloudLayer(vec2 q, float cells, float base, float size, float seed) {
          float x = q.x * cells, best = 1e3, up = 0.0, k = 6.28318 / cells;
          for (int j = -1; j <= 1; j++) {
            float id = floor(x) + float(j), w = mod(id, cells);
            if (hash(vec2(w, seed)) < .3) continue;                          // an empty stretch of sky
            float sz = size * (.7 + .6 * hash(vec2(w, seed + 2.0)));
            float W = sz * (1.2 + .9 * hash(vec2(w, seed + 5.0)));
            float cx = id + .5 + (hash(vec2(w, seed + 1.0)) - .5) * .4;
            vec2 p = vec2((x - cx) * k * cos(q.y), q.y - base - (hash(vec2(w, seed + 3.0)) - .5) * size * 1.4);
            float dd = 1e3;
            for (int i = 0; i < 5; i++) {
              float t = float(i) * .5 - 1.0, r = sz * (1.0 - .42 * t * t) * (.8 + .4 * hash(vec2(w * 7.0 + float(i), seed + 4.0)));
              dd = min(dd, length(p - vec2(t * W, r * .5)) - r);
            }
            dd = max(dd, -p.y);                                              // the flat underside
            if (dd < best) { best = dd; up = p.y / (sz * 1.5); }
          }
          return vec2(best, up);
        }
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          // three flat bands whose edges break up into halftone dots
          vec3 col = mix(uLow, uMid, halftone(smoothstep(.03, .17, h)));
          col = mix(col, uZen, halftone(smoothstep(.30, .52, h)));
          // sunburst: alternating rays fanned out from the disc
          vec3 s = normalize(uSunDir);
          vec3 sx = normalize(cross(vec3(0.0, 1.0, 0.0), s)), sy = cross(s, sx);
          float cs = dot(d, s), ang = atan(dot(d, sy), dot(d, sx));
          float sd = acos(clamp(cs, -1.0, 1.0));
          float ray = step(.5, fract(ang * 2.8648 + .25));                       // 18 rays
          col = mix(col, uDisc, ray * (.13 + .2 * uFlow) * smoothstep(1.25, .12, sd) * smoothstep(-.02, .1, h) * (1.0 - .6 * uNight));
          // drawn cumulus: rows of puffy clouds with flat undersides, lit on top, shaded along the base and edged in ink
          if (h > 0.0 && h < 0.5) {
            float az = atan(d.z, d.x) / 6.28318 + .5, el = asin(h);
            // three rows, the higher the bigger and nearer, drifting at their own speeds
            vec2 a = cloudLayer(vec2(az + uTime * .0005, el), 11.0, .21, .052, 3.0);
            vec2 b = cloudLayer(vec2(az - uTime * .0003 + .37, el), 17.0, .11, .031, 11.0);
            vec2 c = cloudLayer(vec2(az + uTime * .0002 + .71, el), 27.0, .05, .017, 19.0);
            if (b.x < a.x) a = b;
            if (c.x < a.x) a = c;
            float aa = fwidth(a.x) * 1.2;
            float fill = 1.0 - smoothstep(-aa, 0.0, a.x);
            if (fill > 0.0) {
              vec3 lit = mix(uDisc, vec3(1.0), .3), shade = mix(lit, mix(uMid, uZen, .35), .5);
              vec3 cc = mix(lit, shade, halftone(smoothstep(.75, .15, a.y)));
              float edge = 1.0 - smoothstep(aa * .8, aa * 2.4, -a.x);
              cc = mix(cc, mix(uZen, uDeep, .55), edge * .85);
              cc = mix(cc, mix(uZen, uMid, .5), uNight * .7);
              col = mix(col, cc, fill * smoothstep(.0, .04, h));
            }
          }
          // concentric rings and the disc itself
          col = mix(col, uDisc, .22 * step(sd, .26) * smoothstep(-.02, .06, h));
          col = mix(col, uDisc, .32 * step(sd, .165) * smoothstep(-.02, .06, h));
          col = mix(col, uDisc, step(sd, .085));
          // stars: small crisp dots
          vec2 sc = vec2(atan(d.z, d.x) * 46.0, asin(clamp(h, -1.0, 1.0)) * 46.0), sf = fract(sc) - .5;
          float st = step(.93, hash(floor(sc))) * step(abs(sf.x) + abs(sf.y), .16) * uNight * smoothstep(.1, .3, h) * step(.2, sd);
          col = mix(col, uDisc, st);
          // below the horizon everything is haze
          col = mix(col, uHaze, smoothstep(.03, -.03, h));
          gl_FragColor = vec4(printGrain(col), 1.0);
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -100;
    scene.add(this.dome);
    this.set('golden');
  }

  set(name) {
    const t = TIMES[name] || TIMES.golden;
    this.name = name;
    this._apply(t);
  }

  /** Blend two prints (used by the open world's day cycle).  k = 0 is all `a`, 1 is all `b`. */
  mix(a, b, k) {
    const A = TIMES[a] || TIMES.golden,
      B = TIMES[b] || TIMES.golden;
    const m = (this._mixed ||= { sun: [0, 0, 0] });
    for (const key of INKS) (m[key] ||= new THREE.Color()).copy(A[key]).lerp(B[key], k);
    for (let i = 0; i < 3; i++) m.sun[i] = A.sun[i] + (B.sun[i] - A.sun[i]) * k;
    m.night = A.night + (B.night - A.night) * k;
    m.label = k < 0.5 ? A.label : B.label;
    this.name = k < 0.5 ? a : b;
    this._apply(m);
  }

  _apply(t) {
    this.preset = t;
    const u = this.uniforms;
    u.uSunDir.value.set(...t.sun).normalize();
    for (const k of INKS) u['u' + k[0].toUpperCase() + k.slice(1)].value.copy(t[k]);
    u.uNight.value = t.night;
    // toon lighting: a clean key so character inks stay close to their swatch colours
    const dark = t.night > 0.6;
    this.hemi.color
      .copy(t.low)
      .lerp(WHITE, 0.5)
      .multiplyScalar(dark ? 1.7 : 1.5);
    this.hemi.groundColor
      .copy(t.shade)
      .lerp(WHITE, 0.3)
      .multiplyScalar(dark ? 1.5 : 1.2);
    this.sun.color
      .copy(t.disc)
      .lerp(WHITE, 0.5)
      .multiplyScalar(dark ? 1.5 : 2.1);
    this.scene.fog.color.copy(t.haze);
    this.scene.fog.density = u.uFogDensity.value;
    this.scene.background = null;
    if (this._night !== dark) {
      this._night = dark;
      for (const fn of this.listeners || []) fn(t);
    }
  }

  /** Give the shaders the district map: which medium each part of the island is printed in. */
  useMedia(map) {
    const u = this.uniforms;
    this.media = map;
    u.uMediaA.value = map.texA;
    u.uMediaB.value = map.texB;
    u.uMediaBox.value.copy(map.box);
  }

  /**
   * The clean look's district inks: w is the weight of each medium where the hero is (null to clear).  Called every
   * frame by the game while the print is off; re-mixes the current hour's inks, so the clock still shows through.
   */
  tintMedia(w) {
    const t = this.preset,
      u = this.uniforms;
    if (!t) return;
    // a district the Halcyon network holds never shows its medium (src/world/media.js)
    if (w && this.media && this.media.heldActive) w = this.media.liveScale(w, (this._lw ||= []));
    for (const key of INKS) {
      const src = t[key],
        out = u['u' + key[0].toUpperCase() + key.slice(1)].value.copy(src);
      if (!w) continue;
      const L = Math.sqrt(Math.min(1, lum(src) * 1.6)); // perceptual-ish brightness of the ink
      _r.setRGB(0, 0, 0);
      let sum = 0;
      for (let m = 0; m < MEDIUM_INKS.length; m++) {
        if (w[m] < 0.01) continue;
        const M = MEDIUM_INKS[m],
          night = t.night > 0.6;
        ramp(_t, night ? M.n : M.d, L);
        if (key === 'accent') _t.copy(M.spot);
        else if (key === 'park' || key === 'parkLit' || key === 'water') _t.lerp(src, 0.5); // parks and water still read as themselves
        _r.r += _t.r * w[m];
        _r.g += _t.g * w[m];
        _r.b += _t.b * w[m];
        sum += w[m];
      }
      if (sum > 0) out.lerp(_r.multiplyScalar(1 / sum), 0.6 * Math.min(1, sum));
    }
  }

  onChange(fn) {
    (this.listeners ||= []).push(fn);
    fn(this.preset);
  }

  update(dt, camera) {
    this.uniforms.uTime.value += dt;
    this.uniforms.uBoil.value = Math.floor(this.uniforms.uTime.value * 12); // drawn things redraw on twos
    this.sun.position.copy(camera.position).addScaledVector(this.uniforms.uSunDir.value, 100);
    this.sun.target.position.copy(camera.position);
  }
}
