// Art direction lives here (the rules are in docs/DESIGN.md).  One technique draws everything: flat colour in two
// values to a plane, soft air between the planes, a thin tinted line on near edges.  The hour of the day picks the
// palette, warm where the light falls and cool where it does not, and the district you are in leans it a little.
// All custom shaders read the same uniforms, so a change of hour recolours the whole city.
//
// Colour roles
//   zen / mid / low   sky bands, zenith to horizon (low is the palest colour in the picture)
//   disc              sun or moon
//   lit / half / shade   building faces: sunlit, glancing, in shadow
//   deep              darkest colour: street-level shadow, lines
//   accent            lit windows, highlights
//   haze              colour the distance fades to (atmospheric perspective)
//   street / walk / park / parkLit / water / waterLine   ground colours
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
    zen: '#7f92c4',
    mid: '#f3bfa2',
    low: '#fde6bf',
    disc: '#fff4d8',
    lit: '#ffd39a',
    half: '#c9826c',
    shade: '#62558a',
    deep: '#2f2b4c',
    accent: '#ffd98e',
    haze: '#f5cda3',
    air: '#c99c9c',
    street: '#686379',
    walk: '#b49f97',
    park: '#6f8662',
    parkLit: '#a8b277',
    water: '#6d8ea4',
    waterLine: '#fbe2bc',
  }),
  day: P('Harbor Blue', [0.42, 0.74, 0.46], 0.0, {
    zen: '#4a94c6',
    mid: '#a2d2e6',
    low: '#eef4e8',
    disc: '#fffbec',
    lit: '#fdf2dd',
    half: '#cfb9a6',
    shade: '#728fb2',
    deep: '#2c4a6b',
    accent: '#f6c668',
    haze: '#d6e8ea',
    air: '#9fc0d6',
    street: '#62748a',
    walk: '#cbc6b8',
    park: '#5f9478',
    parkLit: '#a2c58d',
    water: '#4b93ba',
    waterLine: '#d6eff3',
  }),
  morning: P('Mint Morning', [0.68, 0.34, -0.38], 0.04, {
    zen: '#62a6ba',
    mid: '#c8e2d9',
    low: '#fff2da',
    disc: '#ffffff',
    lit: '#fff0d4',
    half: '#dcb898',
    shade: '#7292a4',
    deep: '#304f66',
    accent: '#f7cf86',
    haze: '#e9efdc',
    air: '#aaccd0',
    street: '#768f98',
    walk: '#d3cbb2',
    park: '#639a7c',
    parkLit: '#abcf9a',
    water: '#56a0a4',
    waterLine: '#e6f6ea',
  }),
  dusk: P('Marquee', [-0.74, 0.16, -0.22], 0.8, {
    zen: '#2d2f6b',
    mid: '#a45c96',
    low: '#ffb487',
    disc: '#ffe3a6',
    lit: '#e79c92',
    half: '#96638f',
    shade: '#4b4482',
    deep: '#211e4a',
    accent: '#ffdc94',
    haze: '#dd8b90',
    air: '#8a5c96',
    street: '#3f3d62',
    walk: '#6a5e90',
    park: '#3f686c',
    parkLit: '#5f9383',
    water: '#4b4688',
    waterLine: '#ffb9a8',
  }),
  sunset: P('Sunset Limited', [-0.78, 0.13, 0.3], 0.38, {
    zen: '#4b5490',
    mid: '#df8a8b',
    low: '#ffd598',
    disc: '#fff3c4',
    lit: '#ffc190',
    half: '#c07d88',
    shade: '#5f548c',
    deep: '#2a2650',
    accent: '#ffdd90',
    haze: '#f3b395',
    air: '#b57c92',
    street: '#55506c',
    walk: '#927d98',
    park: '#57775f',
    parkLit: '#8da473',
    water: '#66609a',
    waterLine: '#ffc6a8',
  }),
  storm: P('Slate & Signal', [0.25, 0.7, 0.32], 0.12, {
    zen: '#4a7f9a',
    mid: '#9ec8c6',
    low: '#f7edc6',
    disc: '#fffae0',
    lit: '#fdf0cd',
    half: '#cdbf9e',
    shade: '#6990a0',
    deep: '#2a485a',
    accent: '#f6cf78',
    haze: '#dfe7d0',
    air: '#a3c6c5',
    street: '#5d717d',
    walk: '#bcbfae',
    park: '#56906e',
    parkLit: '#9dc588',
    water: '#4e8596',
    waterLine: '#e4ecd8',
  }),
  night: P('Midnight Edition', [0.34, 0.5, 0.52], 1.0, {
    zen: '#0e1739',
    mid: '#22397a',
    low: '#4c67a8',
    disc: '#f7efd8',
    lit: '#4259a4',
    half: '#33458a',
    shade: '#232f69',
    deep: '#0d1433',
    accent: '#ffd58a',
    haze: '#354b8e',
    air: '#263a7c',
    street: '#1f294f',
    walk: '#334077',
    park: '#2c5a60',
    parkLit: '#438373',
    water: '#26387a',
    waterLine: '#6d8ad8',
  }),
};

/** Shared GLSL: the hour's inks, the sun's shadow, the sky and the air every surface fades into. */
export const INK_GLSL = /* glsl */ `
uniform vec3 uSunDir, uZen, uMid, uLow, uDisc, uLit, uHalf, uShade, uDeep, uAccent, uHaze, uAir, uStreet, uWalk, uPark, uParkLit, uWater, uWaterLine;
uniform vec3 uEyeX, uEyeY, uEyeZ; uniform vec2 uPxInv;   // the camera's frame, scaled to the picture's edges (see Environment)
uniform float uFogDensity, uNight, uTime, uPx, uFlow;
uniform vec4 uHero;      // the hero on screen: ndc x, ndc y, view depth, clearing radius (ndc)
uniform highp sampler2DShadow uShadowMap, uShadowNear; uniform mat4 uShadowMat, uShadowNearMat; uniform float uShadowOn, uShadowTexel;
// Nine look-ups, each already a blend of four texels, weighted to add up to one even tent five texels across whatever the
// point's place on the map's grid; then cut at the half.  A shadow's edge runs clean and a little rounded, like a cut-out,
// instead of following the steps of the map.  d: how far the point moves across the map in a pixel: right by the
// camera under a low sun a texel is many pixels long, and there the edge goes soft rather than wavy
float sunTaps(highp sampler2DShadow m, vec2 p, float z, vec2 d){
  vec2 q = p / uShadowTexel, o = floor(q + .5), f = q + .5 - o;
  o = (o - .5) * uShadowTexel;
  vec3 wx = vec3(4.0 - 3.0 * f.x, 7.0, 1.0 + 3.0 * f.x), wy = vec3(4.0 - 3.0 * f.y, 7.0, 1.0 + 3.0 * f.y);
  vec3 ax = vec3((3.0 - 2.0 * f.x) / wx.x - 2.0, (3.0 + f.x) / 7.0, f.x / wx.z + 2.0) * uShadowTexel;
  vec3 ay = vec3((3.0 - 2.0 * f.y) / wy.x - 2.0, (3.0 + f.y) / 7.0, f.y / wy.z + 2.0) * uShadowTexel;
  #define TAP(i, j) texture(m, vec3(o + vec2(ax[i], ay[j]), z)) * wx[i] * wy[j]
  float k = TAP(0, 0) + TAP(1, 0) + TAP(2, 0) + TAP(0, 1) + TAP(1, 1) + TAP(2, 1) + TAP(0, 2) + TAP(1, 2) + TAP(2, 2);
  float s = clamp(.05 * uShadowTexel / max(min(d.x, d.y), 1e-7), .1, .5);
  return smoothstep(.5 - s, .5 + s, k / 144.0);
}
// how much of the sun a point sees (src/world/shadows.js draws the maps): 0 in a building's shadow, 1 in the open.
// n pushes the lookup off the surface, so a wall never shadows itself
float sunLight(vec3 wp, vec3 n){
  if (uShadowOn < .5) return 1.0;
  vec3 c = (uShadowNearMat * vec4(wp + n * .12, 1.0)).xyz, w = (uShadowMat * vec4(wp + n * .45, 1.0)).xyz;
  vec2 cd = fwidth(c.xy), wd = fwidth(w.xy);
  vec2 e2 = abs(c.xy * 2.0 - 1.0);
  if (max(e2.x, e2.y) < .97 && c.z < 1.0) return sunTaps(uShadowNear, c.xy, c.z - .00006, cd);
  c = w;
  e2 = abs(c.xy * 2.0 - 1.0);
  float edge = smoothstep(.82, .98, max(e2.x, e2.y));
  if (edge >= 1.0 || c.z >= 1.0) return 1.0;
  return mix(sunTaps(uShadowMap, c.xy, c.z - .00012, wd), 1.0, edge);
}
float hash(vec2 p){ p = fract(mod(p, 289.0) * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }     // mod first: grid ids far from the origin would otherwise run out of float precision and stripe
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
// even, structureless noise locked to the screen's pixels: for see-through fades and for breaking up gradient bands
float fine(){ return fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))); }
// a see-through fade without blending: 1 where a surface of coverage v is drawn.  Two surfaces that swap over (a model
// for its painted stand-in) use v and 1 - v and fit together exactly
float fade(float v){ return step(fine() + .004, v); }
// the sky, as one smooth fall of colour from the zenith to the horizon, warmer round the sun
vec3 skyAt(vec3 d){
  float h = max(d.y, 0.0);
  vec3 c = mix(uLow, uMid, smoothstep(0.0, .26, h));
  c = mix(c, uZen, smoothstep(.12, .78, h));
  float s = max(dot(normalize(d), uSunDir), 0.0);
  float glow = pow(s, 5.0) * .42 + pow(s, 40.0) * .35;
  return mix(c, mix(uLow, uDisc, .5), glow * (1.0 + uFlow * .5) * (1.0 - .72 * uNight));
}
vec3 viewRay(){ vec2 q = gl_FragCoord.xy * uPxInv * 2.0 - 1.0; return normalize(uEyeZ + uEyeX * q.x + uEyeY * q.y); }
// the thin line the city's things are drawn with: a darker step of the hour's own shade, never black.  Only the
// courier (and what Halcyon sends after them) is drawn in ink
vec3 lineInk(){ return mix(uDeep, uShade, .34); }
float hazeAmount(float depth){ float fd = depth * uFogDensity; return clamp(1.0 - exp(-fd * fd), 0.0, 1.0); }
// Air: a surface f of the way into the distance (0 here, 1 gone).  It turns first to the hour's air colour, so the
// middle distance is a layer of its own, and then into the sky that is really behind it.
vec3 air(vec3 c, float f){
  c = mix(c, uAir, smoothstep(0.0, .5, f) * .58);
  c = mix(c, mix(uHaze, skyAt(viewRay()), .5), smoothstep(.22, 1.0, f) * .97);
  return c + (fine() - .5) / 255.0;
}
// buildings step back in layers, like cut paper
float layered(float f){ float x = f * 7.0; return (floor(x) + smoothstep(.25, .75, fract(x))) / 7.0; }
`;

const INKS = ['zen', 'mid', 'low', 'disc', 'lit', 'half', 'shade', 'deep', 'accent', 'haze', 'air', 'street', 'walk', 'park', 'parkLit', 'water', 'waterLine'];
const WHITE = new THREE.Color('#ffffff');
const UNI = Object.fromEntries(INKS.map((k) => [k, 'u' + k[0].toUpperCase() + k.slice(1)]));
// what each district does to the hour: its warm (in the lights), its cool (in the shades), its air (in the distance)
const TONES = MEDIA.map((m) => ({ warm: C(m.tone.warm), cool: C(m.tone.cool), air: C(m.tone.air) }));
const LEAN = {
  warm: [
    ['lit', 0.4],
    ['half', 0.36],
    ['walk', 0.16],
  ],
  cool: [
    ['shade', 0.34],
    ['deep', 0.3],
    ['street', 0.12],
  ],
  air: [
    ['air', 0.5],
    ['haze', 0.35],
    ['mid', 0.2],
  ],
};
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const _t = new THREE.Color(),
  _r = new THREE.Color();
export class Environment {
  constructor(scene) {
    this.scene = scene;
    const u = (this.uniforms = {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uFogDensity: { value: 0.0006 },
      // the sun's shadow maps (src/world/shadows.js fills these in).  Declared here because materials copy this list as
      // they are made, and most of the city is made before the maps are
      uShadowMap: { value: null },
      uShadowNear: { value: null },
      uShadowMat: { value: new THREE.Matrix4() },
      uShadowNearMat: { value: new THREE.Matrix4() },
      uShadowOn: { value: 0 },
      uShadowTexel: { value: 1 / 2048 },
      uNight: { value: 0 },
      uTime: { value: 0 },
      uPx: { value: 1 },
      uFlow: { value: 0 },
      uWet: { value: 0 }, // how hard it is raining: the sky closes over
      uEyeX: { value: new THREE.Vector3(1, 0, 0) },
      uEyeY: { value: new THREE.Vector3(0, 1, 0) },
      uEyeZ: { value: new THREE.Vector3(0, 0, -1) },
      uPxInv: { value: new THREE.Vector2(1, 1) },
      uHero: { value: new THREE.Vector4(0, 0, -1, 0) },
    });
    for (const k of [
      'Zen',
      'Mid',
      'Low',
      'Disc',
      'Lit',
      'Half',
      'Shade',
      'Deep',
      'Accent',
      'Haze',
      'Air',
      'Street',
      'Walk',
      'Park',
      'ParkLit',
      'Water',
      'WaterLine',
    ])
      u['u' + k] = { value: new THREE.Color() };
    Object.assign(u, mediaUniforms()); // the district map (src/world/media.js), filled in by useMedia
    // real lights only drive the toon-shaded characters, drones and cars
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.0);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.0);
    scene.add(this.hemi, this.sun, this.sun.target);
    scene.fog = new THREE.FogExp2(0xffffff, 0.0006);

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
        varying vec3 vDir; uniform float uWet;
        ${INK_GLSL}
        // one row of cumulus around the horizon: q = (azimuth in turns, elevation in radians); returns the signed
        // distance to the nearest cloud's outline (negative inside) and how high up that cloud the point is (0 at its
        // flat base, 1 at its crown)
        vec2 cloudLayer(vec2 q, float cells, float base, float size, float seed) {
          float x = q.x * cells, best = 1e3, up = 0.0, k = 6.28318 / cells;
          for (int j = -1; j <= 1; j++) {
            float id = floor(x) + float(j), w = mod(id, cells);
            if (hash(vec2(w, seed)) < .38) continue;                         // an empty stretch of sky
            float sz = size * (.6 + .8 * hash(vec2(w, seed + 2.0)));
            float W = sz * (1.5 + 1.3 * hash(vec2(w, seed + 5.0)));
            float cx = id + .5 + (hash(vec2(w, seed + 1.0)) - .5) * .4;
            vec2 p = vec2((x - cx) * k * cos(q.y), q.y - base - (hash(vec2(w, seed + 3.0)) - .5) * size * 1.4);
            float dd = 1e3;
            for (int i = 0; i < 6; i++) {
              float t = float(i) * .4 - 1.0, r = sz * (1.0 - .62 * t * t) * (.62 + .6 * hash(vec2(w * 7.0 + float(i), seed + 4.0)));
              dd = min(dd, length((p - vec2(t * W, r * .35)) * vec2(.8, 1.0)) - r);
            }
            dd = max(dd, -p.y);                                              // the flat underside
            if (dd < best) { best = dd; up = p.y / (sz * 1.3); }
          }
          return vec2(best, up);
        }
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = skyAt(d);
          float sd = acos(clamp(dot(d, normalize(uSunDir)), -1.0, 1.0));
          // banks of cloud low over the city: two flat values, lit crown and shaded body, sinking into the air at their feet
          if (h > 0.0 && h < 0.5) {
            float az = atan(d.z, d.x) / 6.28318 + .5, el = asin(h);
            vec2 a = cloudLayer(vec2(az + uTime * .0005, el), 9.0, .2, .062, 3.0);
            vec2 b = cloudLayer(vec2(az - uTime * .0003 + .37, el), 14.0, .1, .036, 11.0);
            vec2 c = cloudLayer(vec2(az + uTime * .0002 + .71, el), 23.0, .04, .02, 19.0);
            float near = 1.0;
            if (b.x < 0.0 && a.x > 0.0) { a = b; near = .8; }
            else if (c.x < 0.0 && a.x > 0.0) { a = c; near = .6; }
            float aa = fwidth(a.x) * 1.2;
            float fill = 1.0 - smoothstep(-aa, 0.0, a.x);
            if (fill > 0.0) {
              vec3 crown = mix(mix(uLow, uDisc, .6), vec3(1.0), .25 * (1.0 - uNight)), body = mix(col, mix(uLow, uMid, .35), .6);
              vec3 cc = mix(body, crown, smoothstep(.3, .62, a.y));
              cc = mix(cc, mix(uMid, uLow, .3), uNight * .82);
              col = mix(col, cc, fill * smoothstep(.0, .3, a.y) * smoothstep(.0, .04, h) * near * (.92 - .35 * uNight));
            }
          }
          // rain comes out of a closed sky: one flat deck of cloud over the hour's own colours, and nothing shining through it
          vec3 deck = mix(mix(uMid, uLow, .3), uHaze, .25) * (.9 - .12 * smoothstep(.2, .8, h));
          col = mix(col, deck, uWet * smoothstep(.1, .3, h));
          // the sun or the moon: one clean disc
          col = mix(col, uDisc, (1.0 - smoothstep(.042, .044, sd)) * (1.0 - uWet));
          // stars, only once it is night: a scatter of small points
          vec2 sc = vec2(atan(d.z, d.x) * 42.0, asin(clamp(h, -1.0, 1.0)) * 42.0), sid = floor(sc), sf = fract(sc) - .5 - (vec2(hash(sid + 3.0), hash(sid + 9.0)) - .5) * .7;
          float sr = .035 + .05 * hash(sid + 5.0), sw = fwidth(sc.y);
          float st = step(.92, hash(sid)) * (1.0 - smoothstep(sr, sr + sw, length(sf))) * smoothstep(.85, 1.0, uNight) * smoothstep(.12, .45, h) * step(.2, sd);
          col = mix(col, uDisc, st * (.35 + .6 * hash(sid + 7.0)) * (1.0 - uWet));
          // below the horizon everything is haze
          col = mix(col, uHaze, smoothstep(.03, -.03, h));
          gl_FragColor = vec4(col + (fine() - .5) / 255.0, 1.0);
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.dome.frustumCulled = false;
    // the dome is drawn first in every picture, so it hands the shaders this camera: the sky behind any pixel is what
    // that pixel's surface fades into (air() above)
    this.dome.onBeforeRender = (r, sc, cam) => {
      const e = cam.matrixWorld.elements,
        p = cam.projectionMatrix.elements,
        rt = r.getRenderTarget(),
        size = rt || r.getDrawingBufferSize((this._sz ||= new THREE.Vector2()));
      u.uEyeX.value.set(e[0], e[1], e[2]).multiplyScalar(1 / p[0]);
      u.uEyeY.value.set(e[4], e[5], e[6]).multiplyScalar(1 / p[5]);
      u.uEyeZ.value.set(-e[8], -e[9], -e[10]);
      u.uPxInv.value.set(1 / (rt ? rt.width : size.x), 1 / (rt ? rt.height : size.y));
    };
    this.dome.renderOrder = -100;
    scene.add(this.dome);
    this.set('golden');
  }

  set(name) {
    const t = TIMES[name] || TIMES.golden;
    this.name = name;
    this._apply(t);
  }

  /** Blend two palettes (used by the open world's day cycle).  k = 0 is all `a`, 1 is all `b`. */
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
    for (const k of INKS) u[UNI[k]].value.copy(t[k]);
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

  /** Give the shaders the district map (which part of the island is whose: the locals' clothes, the shop signs' script). */
  useMedia(map) {
    const u = this.uniforms;
    this.media = map;
    u.uMediaA.value = map.texA;
    u.uMediaB.value = map.texB;
    u.uMediaBox.value.copy(map.box);
  }

  /**
   * Lean the hour's palette toward the district the camera is in.  w is each district's weight there (0 on held
   * ground): the lights take its warm, the shades its cool, the distance its air.  Every ink keeps its own brightness,
   * so the picture's values never move, and the change takes a second or two, as if the weather had turned.
   */
  lean(w, dt = 1) {
    const t = this.preset,
      u = this.uniforms,
      L = (this._lean ||= MEDIA.map(() => 0)),
      k = this._leant && dt < 0.5 ? 1 - Math.exp(-dt * 1.4) : 1;
    this._leant = true;
    let sum = 0;
    for (let i = 0; i < L.length; i++) sum += L[i] += ((w ? w[i] || 0 : 0) - L[i]) * k;
    for (const role in LEAN) {
      _r.setRGB(0, 0, 0);
      for (let i = 0; i < L.length; i++) {
        const c = TONES[i][role];
        _r.r += c.r * L[i];
        _r.g += c.g * L[i];
        _r.b += c.b * L[i];
      }
      for (const [ink, amt] of LEAN[role]) {
        const out = u[UNI[ink]].value.copy(t[ink]);
        if (sum < 0.004) continue;
        _t.copy(_r).multiplyScalar(lum(out) / Math.max(lum(_r), 1e-4));
        out.lerp(_t, amt * Math.min(1, sum) * (1 - 0.35 * t.night));
      }
    }
  }

  onChange(fn) {
    (this.listeners ||= []).push(fn);
    fn(this.preset);
  }

  update(dt, camera) {
    this.uniforms.uTime.value += dt;
    this.sun.position.copy(camera.position).addScaledVector(this.uniforms.uSunDir.value, 100);
    this.sun.target.position.copy(camera.position);
  }
}
