// Turns building prisms into merged meshes.  Tall buildings (the skyline) are
// built once in big chunks and are always visible; everything else streams in
// around the player one 256 m tile at a time.
//
// Every face is one flat colour, sunlit or in shade, and each building takes a
// single haze step from its distance, so the skyline reads as stacked layers.
import * as THREE from 'three';
import { TALL } from './citydata.js';
import { INK_GLSL } from './sky.js';
import { SIGNS_GLSL, WORDS_GLSL, WORD_W, WORD_H } from './signs.js';
import { makeLineMaterial, buildLineGeometry } from './inklines.js';
import { lookFor, D, cellOf, gridOf, escapeFace } from './buildinglook.js';
import { CASTER_LAYER } from './shadows.js';
import { RoofSpace } from './roofspace.js';
import { FarCity } from './farcity.js';

export const GRADE_GLSL = /* glsl */ `
// a real material, graded into the hour's palette: the light band sets the value, the hour's colours set the mood
// (the edge of a cast shadow is a blend of the two: gSun is how much sun gets past it, gBand what the wall is in full sun)
float gSun = 1.0, gBand = 0.0;
vec3 graded(vec3 alb, float band){
  vec3 inkc = band > 1.5 ? uLit : band > .5 ? uHalf : uShade;
  float lv = band > 1.5 ? 1.06 : band > .5 ? .8 : .58;
  // neutral materials (concrete, white brick, stone) take more of the hour's colour, so the mood survives
  float sat = max(alb.r, max(alb.g, alb.b)) - min(alb.r, min(alb.g, alb.b));
  float k = (band > 1.5 ? .33 : band > .5 ? .46 : .6) + .34 * uNight + .16 * (1.0 - smoothstep(.05, .3, sat));
  // after dark a pale wall is only as bright as the sky lets it be: the windows carry the light
  vec3 o = mix(alb * lv * mix(1.0, .3, uNight), inkc, clamp(k, 0.0, .9));
  return o * mix(1.0, min(1.0, .062 / max(dot(o, vec3(.2126, .7152, .0722)), .001)), smoothstep(.85, 1.0, uNight));
}
vec3 grade(vec3 alb, float band){
  return gSun > .002 && gSun < .998 ? mix(graded(alb, 0.0), graded(alb, gBand), gSun) : graded(alb, band);
}
`;

const VERT = /* glsl */ `
attribute vec4 aInfo; attribute vec3 aCenter; attribute vec4 aLook; attribute vec4 aCol; attribute vec3 aTrim; attribute vec4 aShop; attribute vec3 aEsc; attribute vec4 aFace;
uniform float uFogDensity, uRoofR;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec4 vInfo; varying float vHaze;
varying vec3 vCol; varying vec3 vTrim; varying vec4 vLook; varying float vCell; varying float vTop; varying vec4 vShop; varying vec3 vEsc; varying vec4 vFace;
void main(){
  // the boxes standing in for rooftop plant fold away where src/world/archparts.js draws the modelled ones
  if (aInfo.w > 63.5 && distance(cameraPosition.xz, aCenter.xy) < uRoofR) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  vUv = uv; vN = normal; vInfo = aInfo; vLook = aLook; vShop = aShop; vEsc = aEsc; vFace = aFace;
  // materials arrive as sRGB bytes; the shader works in linear
  vCol = pow(aCol.rgb, vec3(2.2)); vTrim = pow(aTrim, vec3(2.2)); vCell = aCol.a * 255.0 / 20.0; vTop = aCenter.z;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  // one haze value for the whole building, measured from its footprint centre
  float fd = distance(cameraPosition.xz, aCenter.xy) * uFogDensity;
  vHaze = 1.0 - exp(-fd * fd);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec4 vInfo; varying float vHaze;
varying vec3 vCol; varying vec3 vTrim; varying vec4 vLook; varying float vCell; varying float vTop; varying vec4 vShop; varying vec3 vEsc; varying vec4 vFace;
uniform vec4 uArchR;    // how far out src/world/archparts.js models fire escapes, window units, awnings and stoops
${INK_GLSL}
${SIGNS_GLSL}
${WORDS_GLSL}
float bit(float v, float b){ return mod(floor(v / b + .001), 2.0); }
// the painted version of something src/world/archparts.js models within reach R: painted beyond it, and across the
// band at its edge exactly where the modelled one dissolves (the same dither, the other way round)
float farPart(float R, float band, float d){ return d > R || fade(1.0 - smoothstep(R - band, R, d)) < .5 ? 1.0 : 0.0; }
${GRADE_GLSL}
float rect(vec2 f, vec4 r, vec2 aa){
  return smoothstep(r.x - aa.x, r.x + aa.x, f.x) * smoothstep(r.y + aa.x, r.y - aa.x, f.x) * smoothstep(r.z - aa.y, r.z + aa.y, f.y) * smoothstep(r.w + aa.y, r.w - aa.y, f.y);
}
// ---- the wall's own material, drawn up close and dissolving into plain paint with distance (p: metres on the wall)
vec3 wallMaterial(vec3 tone, vec3 mortar, vec2 p, float mat, float seed){
  if (mat > 2.5) return tone;
  vec2 b, bw; float near, joint, t;
  if (mat < .5) {
    // brick in running bond, 21.5 x 7.75 cm courses, each brick fired a little differently
    b = vec2(p.x / .215, p.y / .0775); b.x += .5 * mod(floor(b.y), 2.0);
    bw = fwidth(b); near = 1.0 - smoothstep(.2, .55, max(bw.x, bw.y));
    if (near <= 0.0) return tone;
    vec2 f = fract(b);
    joint = max(1.0 - smoothstep(0.0, bw.y * 1.2 + .02, min(f.y, 1.0 - f.y) - .09), 1.0 - smoothstep(0.0, bw.x * 1.2 + .01, min(f.x, 1.0 - f.x) - .035));
    t = hash(floor(b) + seed * 17.0);
    vec3 c = tone * (1.0 + (t - .5) * .14 - step(.92, t) * .08);
    return mix(tone, mix(c, mortar, joint * .6), near);
  } else if (mat < 1.5) {
    // dressed stone: ashlar blocks with fine joints, each block cut from a slightly different bed
    b = vec2(p.x / 1.35, p.y / .61); b.x += .5 * mod(floor(b.y), 2.0);
    bw = fwidth(b); near = 1.0 - smoothstep(.12, .45, max(bw.x, bw.y));
    if (near <= 0.0) return tone;
    vec2 f = fract(b);
    joint = max(1.0 - smoothstep(0.0, bw.y * 1.2 + .01, min(f.y, 1.0 - f.y) - .018), 1.0 - smoothstep(0.0, bw.x * 1.2 + .005, min(f.x, 1.0 - f.x) - .008));
    t = hash(floor(b) + seed * 23.0);
    vec3 c = tone * (1.0 + (t - .5) * .1) * (1.0 - .06 * noise(p * 2.3));
    return mix(tone, mix(c, mortar * .92, joint * .55), near);
  }
  // stucco and concrete: a panel joint every couple of metres and a mottled, trowelled finish
  b = vec2(p.x / 2.9, p.y / 1.55); bw = fwidth(b); near = 1.0 - smoothstep(.08, .3, max(bw.x, bw.y));
  vec2 f = fract(b);
  joint = max(1.0 - smoothstep(0.0, bw.y * 1.2 + .004, min(f.y, 1.0 - f.y) - .006), 1.0 - smoothstep(0.0, bw.x * 1.2 + .003, min(f.x, 1.0 - f.x) - .004));
  vec3 c = tone * (1.0 - .09 * noise(p * vec2(.9, 2.7) + seed * 9.0) - .05 * noise(p * 6.0));
  return mix(tone, mix(c, tone * .8, joint * .5), near);
}
// A room behind the glass, by interior mapping: the view ray is traced into a box the size of the room, and
// whichever wall, floor or ceiling it reaches first is what shows.  cp: the point on the glass in the room's
// metres (0..cs); d: the view direction in the facade's frame, z going into the building.
vec3 roomAt(vec2 cp, vec2 cs, vec3 d, float rh, float lit, vec3 paintC, vec3 lamp, vec3 shadeC){
  float D = 3.0 + 4.0 * fract(rh * 7.3);
  float tx = (d.x > 0.0 ? cs.x - cp.x : -cp.x) / (abs(d.x) < 1e-4 ? 1e-4 : d.x);
  float ty = (d.y > 0.0 ? cs.y - cp.y : -cp.y) / (abs(d.y) < 1e-4 ? 1e-4 : d.y);
  float tz = D / d.z;
  float t = min(min(tx, ty), tz);
  vec3 h = vec3(cp, 0.0) + d * t;
  float deep = clamp(h.z / D, 0.0, 1.0);
  vec3 wallP = mix(paintC, vec3(.93, .88, .78), .45);
  vec3 c;
  if (t == tz) {
    c = wallP;
    // something against the back wall: a sofa, a bookcase or a desk, and a picture over it
    float kind = fract(rh * 13.7), x = h.x / cs.x;
    float furn = kind < .4 ? step(h.y, .85) * step(.18, x) * step(x, .78) : kind < .7 ? step(h.y, 2.0) * step(.6, x) * step(x, .92) : step(abs(h.y - .75), .04) * step(.2, x) * step(x, .7);
    vec3 fc = kind < .4 ? mix(vec3(.55, .2, .18), vec3(.2, .32, .5), step(.2, fract(rh * 5.1))) : vec3(.3, .2, .14);
    c = mix(c, fc, furn);
    c = mix(c, mix(vec3(.85, .55, .2), vec3(.2, .45, .55), fract(rh * 3.3)), step(abs(h.y - 1.65), .28) * step(abs(x - .45), .13) * step(.5, fract(rh * 9.1)));
  } else if (t == tx) c = wallP * .8;
  else if (d.y < 0.0) c = mix(vec3(.42, .27, .17), vec3(.5, .46, .44), step(.55, fract(rh * 4.7)));       // floorboards or carpet
  else c = vec3(.94, .92, .88);                                                                        // the ceiling
  // daylight falls off into the room; a lit room glows from the lamp hanging at its centre
  vec3 day = mix(c, shadeC, .45) * mix(.6, .3, deep);
  vec3 night = mix(c * lamp, lamp, .34) * (1.2 - .5 * deep) * (t == ty && d.y > 0.0 ? 1.2 : 1.0);
  vec3 dark = mix(c, shadeC, .7) * .16;
  return mix(mix(day, dark, uNight), night, lit);
}
// A shop seen through its window: a box a few metres deep (the same ray trick as roomAt), fitted out for the kind of
// shop it is (tools/lots.py): 0 shelves of stock in bright packets, 1 tables under pendant lamps, 2 a dark bar with
// its bottles lit, 3 bright white counters and shelving, 4 rails of clothes, 5 a row of round-doored machines, 6 chairs
// at mirrors, 7 crates of produce, 9 an empty unit.  Lit, it glows warm.
vec3 shopAt(vec2 cp, vec2 cs, vec3 d, float rh, float lit, vec3 lamp, vec3 shadeC, float kind){
  float D = 3.5 + 3.0 * fract(rh * 7.3);
  float tx = (d.x > 0.0 ? cs.x - cp.x : -cp.x) / (abs(d.x) < 1e-4 ? 1e-4 : d.x);
  float ty = (d.y > 0.0 ? 3.2 - cp.y : -cp.y) / (abs(d.y) < 1e-4 ? 1e-4 : d.y);
  float tz = D / d.z;
  float t = min(min(tx, ty), tz);
  vec3 h = vec3(cp, 0.0) + d * t;
  float deep = clamp(h.z / D, 0.0, 1.0);
  float k = fract(rh * 5.9);
  vec3 wallC = k < .25 ? vec3(.86, .9, .8) : k < .5 ? vec3(.95, .86, .74) : k < .75 ? vec3(.9, .78, .8) : vec3(.78, .84, .9);
  if (kind > 1.5 && kind < 2.5) wallC = vec3(.22, .13, .09);
  else if (kind > 2.5 && kind < 3.5) wallC = vec3(.95, .95, .93);
  else if (kind > .5 && kind < 1.5) wallC = k < .5 ? vec3(.78, .52, .36) : vec3(.62, .3, .22);
  else if (kind > 8.5) wallC = vec3(.7, .68, .64);
  vec3 c;
  if (t == tz || t == tx) {
    float along = t == tz ? h.x : h.z;
    c = wallC * (t == tx ? .85 : 1.0);
    if (kind < .5 || (kind > 6.5 && kind < 8.5) || (kind > 2.5 && kind < 3.5)) {
      // shelving: boards every half metre up to two metres, packets of stock between them (paler in a pharmacy)
      float shelfY = fract(h.y / .5);
      float onShelf = step(.3, h.y) * step(h.y, 2.15);
      vec2 cell = floor(vec2(along / .22, h.y / .5));
      float ph = hash(cell + rh * 17.0);
      vec3 stock = ph < .2 ? vec3(.85, .25, .17) : ph < .4 ? vec3(.95, .72, .2) : ph < .55 ? vec3(.2, .55, .5) : ph < .7 ? vec3(.25, .3, .55) : ph < .85 ? vec3(.92, .9, .84) : vec3(.5, .7, .3);
      if (kind > 2.5 && kind < 3.5) stock = mix(stock, vec3(.92), .55);
      float packet = step(.12, shelfY) * step(shelfY, .1 + .75 * (.5 + .5 * ph)) * step(.15, fract(along / .22)) * step(.25, hash(cell + 3.1 + rh));
      c = mix(c, stock, packet * onShelf);
      c = mix(c, kind > 2.5 && kind < 3.5 ? vec3(.8, .8, .82) : vec3(.32, .24, .18), step(shelfY, .08) * onShelf);
      c = mix(c, vec3(.36, .26, .2), step(.6, k) * step(h.y, 1.0) * step(.15, h.x / cs.x) * step(h.x / cs.x, .7) * step(.5, float(t == tz)));
    } else if (kind < 1.5) {
      // a dining room: dark wainscot, framed pictures, a banquette along the wall
      c = mix(c, vec3(.3, .18, .12), step(h.y, .95));
      float fr = step(abs(fract(along / 1.6) - .5), .2) * step(abs(h.y - 1.75), .28);
      c = mix(c, mix(vec3(.9, .8, .55), vec3(.25, .35, .45), step(.5, hash(floor(vec2(along / 1.6, rh * 9.0))))), fr);
      c = mix(c, vec3(.55, .16, .14), step(abs(h.y - .62), .2) * float(t == tz));
    } else if (kind < 2.5) {
      // the back bar: shelves of bottles lit from beneath
      float row = step(1.05, h.y) * step(h.y, 2.3);
      float bott = step(.55, fract(along / .11)) * step(fract(h.y / .42), .7) * row;
      vec3 glow = mix(vec3(.95, .6, .2), vec3(.5, .85, .7), step(.6, hash(floor(vec2(along / .11, h.y / .42)) + rh)));
      c = mix(c, glow, bott * .85);
      c = mix(c, vec3(.12, .07, .05), step(h.y, 1.05));
    } else if (kind < 4.5) {
      // rails of clothes along the walls
      float hang = step(.85, h.y) * step(h.y, 1.75);
      float g = hash(floor(vec2(along / .16, 0.0)) + rh * 5.0);
      vec3 cloth = g < .3 ? vec3(.15, .15, .2) : g < .5 ? vec3(.85, .82, .76) : g < .7 ? vec3(.5, .3, .28) : g < .85 ? vec3(.3, .45, .6) : vec3(.75, .6, .4);
      c = mix(c, cloth, hang * step(.12, fract(along / .16)));
      c = mix(c, vec3(.25), step(abs(h.y - 1.8), .02));
    } else if (kind < 5.5) {
      // machines: two rows of round doors
      vec2 q = vec2(fract(along / .72) - .5, mod(h.y, .8) - .42);
      float m = step(h.y, 1.6);
      c = mix(c, vec3(.92, .93, .95), m * step(abs(q.x), .46));
      c = mix(c, mix(vec3(.25, .3, .38), vec3(.55, .75, .85), step(length(q * vec2(.72, .8)), .16)), m * step(length(q * vec2(.72, .8)), .2));
    } else if (kind < 6.5) {
      // mirrors over a row of chairs
      float mir = step(abs(fract(along / 1.5) - .5), .32) * step(.95, h.y) * step(h.y, 1.95);
      c = mix(c, vec3(.85, .9, .92), mir);
      c = mix(c, vec3(.12, .12, .14), step(abs(fract(along / 1.5) - .5), .14) * step(.4, h.y) * step(h.y, 1.05));
    }
  } else if (t == ty && d.y < 0.0) {
    vec2 tl = floor(h.xz / .45);
    c = k < .5 ? mix(vec3(.9, .88, .82), vec3(.25, .26, .3), mod(tl.x + tl.y, 2.0)) : vec3(.5, .36, .24) * (.9 + .1 * step(.5, fract(h.x / .18)));
    if (kind > 1.5 && kind < 2.5) c = vec3(.16, .1, .07);
    if (kind > 2.5 && kind < 3.5) c = vec3(.9, .9, .88) * (.92 + .08 * mod(tl.x + tl.y, 2.0));
    // tables and chairs in a dining room, seen as dark tops on the floor
    if (kind > .5 && kind < 1.5) c = mix(c, vec3(.2, .12, .08), step(length(fract(h.xz / 1.4) - .5), .22));
  } else {
    c = mix(vec3(.94, .93, .9), vec3(1.0, .98, .9), step(.8, fract(h.z / 1.2)));                // strip lights
    if (kind > .5 && kind < 2.5) c = mix(vec3(.3, .2, .15), vec3(1.0, .85, .55), step(length(fract(h.xz / 1.4) - .5), .08));  // pendants
  }
  if (kind > 8.5) return mix(mix(c, shadeC, .5) * .55, mix(c, shadeC, .8) * .12, uNight);
  vec3 day = mix(c, shadeC, .38) * mix(.78, .42, deep);
  vec3 night = c * mix(lamp, vec3(1.0, .95, .85), .5) * (1.3 - .45 * deep) * (kind > 1.5 && kind < 2.5 ? 1.25 : 1.0);
  vec3 dark = mix(c, shadeC, .75) * .14;
  return mix(mix(day, dark, uNight), night, lit);
}
// What a shop of each kind looks like (tools/lots.py CATS): its fit-out (shopAt), how often it has an awning, the
// face its sign is lettered in (signs.js WORDS_GLSL: grotesque, slab, deco, engraved) and whether it stays open late.
vec4 shopKind(float c){
  if (c < 1.5) return vec4(0., .3, 0., 0.);     // a shop
  if (c < 2.5) return vec4(0., .85, 0., 1.);    // deli, grocery
  if (c < 3.5) return vec4(7., .7, 0., 1.);     // market
  if (c < 4.5) return vec4(1., .55, 1., 1.);    // restaurant
  if (c < 5.5) return vec4(1., .5, 2., 1.);     // cafe
  if (c < 6.5) return vec4(2., .25, 2., 1.);    // bar
  if (c < 7.5) return vec4(3., .45, 0., 1.);    // counter food: pizza, burgers, ice cream
  if (c < 8.5) return vec4(0., .65, 1., 0.);    // bakery
  if (c < 9.5) return vec4(3., .0, 0., 1.);     // pharmacy
  if (c < 10.5) return vec4(3., .0, 3., 0.);    // bank
  if (c < 11.5) return vec4(5., .55, 0., 1.);   // laundromat, cleaners
  if (c < 12.5) return vec4(6., .35, 2., 0.);   // salon, barber, nails
  if (c < 13.5) return vec4(4., .3, 3., 0.);    // clothes, shoes
  if (c < 14.5) return vec4(0., .35, 1., 1.);   // wine and liquor
  if (c < 15.5) return vec4(0., .5, 1., 0.);    // hardware
  if (c < 16.5) return vec4(7., .7, 2., 0.);    // florist
  if (c < 17.5) return vec4(0., .35, 3., 0.);   // books, news, records
  if (c < 18.5) return vec4(3., .1, 0., 0.);    // phones, electronics
  if (c < 19.5) return vec4(4., .2, 3., 0.);    // furniture, home
  if (c < 20.5) return vec4(3., .2, 3., 0.);    // jewelry
  if (c < 21.5) return vec4(3., .1, 0., 0.);    // optical
  if (c < 22.5) return vec4(6., .0, 0., 1.);    // gym
  if (c < 23.5) return vec4(1., 1.0, 3., 1.);   // hotel: a canopy over the door
  if (c < 24.5) return vec4(2., .0, 2., 1.);    // theater: a lit marquee
  if (c < 25.5) return vec4(3., .0, 3., 0.);    // gallery
  if (c < 26.5) return vec4(3., .2, 0., 0.);    // dentist, clinic
  if (c < 27.5) return vec4(9., .0, 0., 0.);    // vacant
  if (c < 32.5) return vec4(0., .2, 0., 0.);    // services
  return vec4(0., .0, 1., 0.);                   // garage, storage
}
void main(){
  // which way the facade's u runs as seen from outside (lettering on a face where it runs right to left is flipped,
  // so it never reads mirrored); worked out here, outside any branch, where the derivatives are defined
  vec3 rightW = vec3(vN.z, 0.0, -vN.x);
  float uMirror = step(dFdx(vUv.x) * dot(dFdx(vW), rightW) + dFdy(vUv.x) * dot(dFdy(vW), rightW), 0.0);
  // per-building constants are rounded so interpolation jitter cannot leak into the hashes
  float style = floor(vInfo.x + .5), kw = floor(vInfo.w + .5), kind = mod(kw, 8.0), mat = mod(floor(kw / 8.0 + .01), 8.0);
  float seed = (floor(vInfo.y + .5) + floor(vInfo.z + .5) * 256.0) / 65535.0;
  float s2 = fract(seed * 37.73), s3 = fract(seed * 91.17);
  float ws = floor(vLook.x + .5), floorH = max(2.4, floor(vLook.y + .5) / 10.0), baseH = floor(vLook.z + .5) * .2, flags = floor(vLook.w + .5);
  vec3 N = normalize(vN);
  float haze = layered(vHaze);
  float detail = 1.0 - smoothstep(.06, .4, vHaze);      // far layers are plain silhouettes
  float ndl = dot(N, uSunDir);
  float band = N.y > .5 ? 2.0 : N.y < -.5 ? 0.0 : ndl > .42 ? 2.0 : ndl > -.05 ? 1.0 : 0.0;
  // a cast shadow from the buildings around drops a sunlit face into the shade ink (and its hatching)
  float sunL = band > .5 && detail > 0.0 ? sunLight(vW, N) : 1.0;
  float castSh = 1.0 - step(.5, sunL);
  gSun = sunL; gBand = band;
  if (castSh > .5) band = 0.0;
  vec3 col;
  if (kind > 4.5) {
    // the inside face of a parapet: the wall's own material, no windows
    vec3 tone = grade(vCol, band);
    vec3 mortar = grade(mix(vec3(.7, .68, .64), vCol * .7, step(.75, dot(vCol, vec3(.33)))), band);
    col = style < 5.5 && detail > 0.0 ? mix(tone, wallMaterial(tone, mortar, vUv, mat, seed), detail) : tone;
  } else if (kind > 3.5) {
    // trim: a coping's lip, the storefront cornice, a belt course (its underside drops into the shade by itself)
    col = N.y > .5 ? mix(grade(vTrim, 2.0), uLow, .12) : grade(vTrim, band);
  } else if (kind > 2.5) {
    // the top of a cornice: a pale stone cap that crisps the roof edge
    col = mix(grade(vTrim, 2.0), uLow, .18);
  } else if (kind > 1.5) {
    // the cornice, on its profile: the bed moulding with its row of dentils, the soffit in shadow (its own face), the
    // corona with a lit cap and a drip line
    col = grade(vTrim, band);
    float part = floor(vUv.y), lv = fract(vUv.y), side = 1.0 - step(.5, abs(N.y));
    float dent = side * step(.5, part) * step(part, 1.5) * step(.5, fract(vUv.x / .32)) * step(lv, .78) * detail;
    col = mix(col, mix(col, uDeep, .45), dent * .8);
    float corona = side * step(2.5, part) * step(part, 3.5);
    col = mix(col, mix(col, uLow, .35), corona * step(.84, lv));
    col = mix(col, mix(col, uDeep, .4), corona * step(lv, .07) * detail);
  } else if (kind > .5) {
    // roofs: tar, silver coating, gravel, the odd green roof or brick pavers
    float rt = fract(seed * 13.17);
    vec3 gravel = mix(uWalk, uHalf, .3);
    vec3 roofC = rt < .34 ? mix(uStreet, uWalk, .42) : rt < .62 ? mix(uWalk, uLit, .55) : rt < .86 ? mix(gravel, uLit, .22) : rt < .92 ? mix(gravel, uPark, .5) : mix(uHalf, uWalk, .45);
    col = mix(mix(roofC * .62, uShade * .8, .36), mix(roofC, uLit, .3), sunL);
    if (style > 5.5) col = style < 6.5 ? grade(vCol, 1.0) : grade(vCol, 2.0);
    if (style > 3.5 && style < 4.5) col = mix(grade(vCol, 2.0), uDisc, .25);
    if (style < 3.5) {
      float ang = s2 * 1.5708;
      vec2 r = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * vUv;
      float per = 3.6 + s3 * 2.6;
      float fw = fwidth(r.x / per);
      float near = 1.0 - smoothstep(.04, .3, fw);
      float seam = 1.0 - smoothstep(.0, fw * 1.5 + .004, abs(fract(r.x / per) - .5) - .484);
      col = mix(col, mix(col, uDeep, .3), seam * near * .8);
      // the covering is one of three: felt in rolls, a pale coat brushed over it, or loose gravel
      float wide = 1.0 - smoothstep(.2, .7, fw), felt = step(rt, .34) + step(.92, rt), stone = step(.62, rt) * step(rt, .92);
      vec2 sheet = floor(vec2(r.x / per + .5, r.y / (per * 1.7) + .5));
      col *= 1.0 - (.05 * mod(sheet.x, 2.0) * felt + .1 * step(.86, hash(sheet + seed * 7.0)) * (1.0 - stone)) * wide;
      // underfoot, felt is long metre-wide rolls, each lapped over the last
      float roll = r.x / 1.05, rf = fwidth(roll), close = (1.0 - smoothstep(.06, .35, rf)) * detail;
      col *= 1.0 + (hash(vec2(floor(roll), seed * 3.0)) - .5) * .07 * close * felt;
      col = mix(col, mix(col, uDeep, .3), (1.0 - smoothstep(.02, .02 + rf * 1.5, fract(roll))) * close * felt * .5);
      // gravel is a scatter of darker and paler stones, in drifts
      vec2 gc = vUv / .19, gi = floor(gc); float gh = hash(gi + seed), gd = length(fract(gc) - .3 - .4 * vec2(hash(gi + 4.1), hash(gi + 8.7)));
      float gn = (1.0 - smoothstep(.05, .22, fwidth(gc.x))) * detail * stone;
      col = mix(col, gh > .5 ? mix(col, uLit, .4) : mix(col, uDeep, .24), (1.0 - smoothstep(.13, .2, gd)) * step(.5, abs(gh - .5) * 2.0) * gn * .62);
      // where the last rain is still standing on the odd roof: one shallow pool or two with the sky in them
      float pool = noise(vW.xz * .11 + seed * 31.0), pa = fwidth(pool) + .002;
      col = mix(col, mix(col, mix(uMid, uZen, .35) * mix(1.0, .55, castSh), .34), smoothstep(.8 - pa, .8 + pa, pool) * wide * step(.62, s2) * (1.0 - stone));
    }
  } else {
    vec3 tone = grade(vCol, band);
    vec3 trim = grade(vTrim, band);
    vec3 under = mix(uDeep, gBand > 1.5 ? uHalf : gBand > .5 ? uShade : uDeep, sunL);
    vec3 mortar = grade(mix(vec3(.7, .68, .64), vCol * .7, step(.75, dot(vCol, vec3(.33)))), band);
    vec3 bare = tone;
    if (style < 5.5 && detail > 0.0) tone = mix(tone, wallMaterial(tone, mortar, vUv, mat, seed), detail);
    col = tone;
    float y = vUv.y, u = vUv.x;
    float shopH = bit(flags, 1.0) > .5 ? max(4.2, floorH * 1.25) : 0.0;
    float baseTop = max(shopH, bit(flags, 2.0) > .5 ? baseH : 0.0);
    if (style > 5.5) {
      // rooftop furniture: cedar staves and steel hoops, or plain plant with a grille
      if (style < 6.5) { col = mix(tone, mix(tone, uDeep, .35), step(.82, fract(u / .38))); col = mix(col, uDeep, step(.88, fract(y / 1.15)) * .8); }
      else col = mix(tone, mix(tone, uDeep, .3), step(.75, fract(y / .22)) * step(y - floor(y), .5) * .6);
    } else if (style > 3.5 && style < 4.5) {
      // spires and crowns: polished metal with a running highlight
      col = mix(tone, uDisc, smoothstep(.75, .95, fract(u * .35 + s2)) * .55 * detail);
    } else if (u > -1.0) {
      // ---- the facade
      float blank = 0.0;
      // the window grid starts above the shopfronts or the stone base
      float gy = y - baseTop;
      float cw = max(1.0, vCell);
      vec2 g = vec2(u / cw, gy / floorH);
      vec2 id = floor(g); vec2 f = fract(g);
      vec2 fw = fwidth(g);
      float lod = smoothstep(.07, .28, max(fw.x, fw.y));
      float hair = 1.0 - smoothstep(.02, .09, max(fw.x, fw.y));       // lines a few centimetres wide go long before the windows do
      vec2 aa = fw * .75 + .001;
      vec4 r = ws < .5 ? vec4(.30, .70, .20, .80) : ws < 1.5 ? vec4(.12, .44, .20, .80) : ws < 2.5 ? vec4(.12, .88, .12, .86)
             : ws < 3.5 ? vec4(0.0, 1.0, .40, .88) : ws < 4.5 ? vec4(0.0, 1.0, 0.0, 1.0) : ws < 5.5 ? vec4(.22, .78, .26, .74)
             : ws < 6.5 ? vec4(.27, .73, .16, .84) : vec4(.24, .76, .1, .9);
      vec2 fx = f;
      if (ws > .5 && ws < 1.5) fx.x = f.x < .5 ? f.x : 1.0 - f.x;           // paired windows mirror about the cell centre
      // ---- the face: where its corners are (from its window count and the margins left at each end), and whether
      // it is a party wall rising past a lower neighbour (aFace, from buildPrismGeometry)
      float fCells = floor(vFace.x + .5), fMarg = vFace.y / 250.0 * cw, wb = vFace.w * .5;
      float tFace = (mod(u / cw - 3.0, 40.0) - 1.0) * cw + fMarg, fLen = fCells * cw + 2.0 * fMarg;
      float faceOK = step(.5, fCells) * step(fCells, 37.5);
      float party = step(.5, vFace.z) * (step(ws, 2.5) + step(4.5, ws) * step(ws, 6.5));
      // a party wall: common brick with no windows (the odd lot-line one aside), and the ghost of the building that
      // once stood against it: its gable or roof line, the paint of its rooms, the soot of its chimney flues
      float lotWin = 1.0;
      if (party > .5) {
        col = mix(col, col * vec3(1.0, .9, .84), .35);
        lotWin = step(fract(seed * 53.1), .3) * step(hash(vec2(id.x * .37, id.y) + seed * 5.3), .08);
        float gk = fract(seed * 71.3), hb = 1.5 + 5.0 * fract(seed * 29.1), gh = 2.5 + 4.0 * fract(seed * 17.9);
        float mid = abs(tFace - fLen * .5) / max(fLen * .5, 1.0);
        float yg = gk < .5 ? wb + hb + gh * (1.0 - mid) : gk < .8 ? wb + hb + 2.8 * step(tFace, fLen * .3) : -1.0;
        yg = min(yg, vTop - 1.5);
        float gOn = step(wb + .5, yg) * faceOK * detail;
        if (gOn > .5 && y < yg) {
          vec2 room = vec2(floor(tFace / 4.6), floor((y - wb) / 3.1));
          float rk = hash(room + seed * 9.1);
          vec3 paint = rk < .25 ? vec3(.86, .62, .62) : rk < .5 ? vec3(.62, .8, .7) : rk < .7 ? vec3(.62, .72, .86) : vec3(.92, .86, .7);
          col = mix(col, grade(paint, band), .36 * step(.2, hash(room * 1.3 + seed)));
          float fl = abs(fract((y - wb) / 3.1 + .5) - .5) * 3.1;
          col = mix(col, mix(col, uDeep, .35), (1.0 - smoothstep(.03, .03 + fwidth(y) * 1.5, fl)) * .5);
        }
        float flue = (1.0 - smoothstep(.17, .24, abs(tFace - fLen * .32))) + (1.0 - smoothstep(.17, .24, abs(tFace - fLen * .71)));
        col = mix(col, mix(col, uDeep, .4), flue * step(y, yg + 1.2) * gOn * .55);
        col = mix(col, mix(col, uDeep, .55), (1.0 - smoothstep(.05, .05 + fwidth(y) * 1.5, abs(y - yg))) * gOn * .8);
      }
      // ---- depth: the glass sits back in the wall.  The view ray is followed into the opening: it meets the glass
      // (and the sash round it) at the window's depth, or first a jamb, the head or the sill, each lit by the way it
      // faces.  With distance the depth runs out and the window is a flat dab again.
      vec3 T = vec3(-N.z, 0.0, N.x);
      vec3 V = normalize(vW - cameraPosition);
      vec3 vt = vec3(dot(V, T), V.y, max(-dot(V, N), .04));
      vec4 rO = r + vec4(-.06, .06, -.05, .04);                                         // the opening, sash and all
      float punched = 1.0 - step(2.5, ws) * step(ws, 4.5);
      float deep = punched * (mat < .5 ? .22 : mat < 1.5 ? .3 : mat > 3.5 && mat < 4.5 ? .18 : .15) * (1.0 - lod) * detail;
      float sgnX = ws > .5 && ws < 1.5 && f.x >= .5 ? -1.0 : 1.0;
      vec2 dir = vec2(vt.x * sgnX / cw, vt.y / floorH) / vt.z;                            // cell units per metre into the wall
      vec2 fg = fx + dir * deep;                                                          // where the ray meets the glass
      float tx = dir.x > 1e-5 ? (rO.y - fx.x) / dir.x : dir.x < -1e-5 ? (rO.x - fx.x) / dir.x : 1e3;
      float ty = dir.y > 1e-5 ? (rO.w - fx.y) / dir.y : dir.y < -1e-5 ? (rO.z - fx.y) / dir.y : 1e3;
      float opening = rect(fx, rO, aa) * punched;
      float reveal = opening * step(min(tx, ty), deep) * step(.001, deep);
      float win = rect(fg, r, aa) * (1.0 - reveal) * mix(1.0, opening, punched);
      // arched heads on cast-iron lofts
      if (ws > 1.5 && ws < 2.5 && bit(flags, 16.0) > .5) {
        float ah = .18, cx0 = (r.x + r.y) * .5, rw = (r.y - r.x) * .5;
        vec2 q = vec2((fg.x - cx0) / rw, (fg.y - (r.w - ah)) / (ah * cw / floorH * 1.4));
        win *= fg.y < r.w - ah ? 1.0 : step(length(vec2(q.x, max(q.y, 0.0) * 1.0)), 1.0);
      }
      // the sash round the glass in the trim colour, and the sill that juts out under the opening
      float frame = max(0.0, opening * (1.0 - reveal) - win);
      float sill = rect(fx, vec4(rO.x - .03, rO.y + .03, rO.z - .06, rO.z), aa);
      if (ws > 2.5 && ws < 4.5) { frame = 0.0; sill = 0.0; }
      // the reveal the ray met: a jamb, the head (in shadow, facing down) or the sill (lit, facing up)
      vec3 rN = tx < ty ? -sign(vt.x) * T : vec3(0.0, -sign(vt.y), 0.0);
      float rl = dot(rN, uSunDir);
      float rBand = castSh > .5 ? 0.0 : rN.y > .5 ? 2.0 : rN.y < -.5 ? 0.0 : rl > .42 ? 2.0 : rl > -.05 ? 1.0 : 0.0;
      vec3 revealC = mix(grade(vCol, rBand), grade(vTrim, rBand), step(.5, mat) * step(mat, 1.5) * .6) * (1.0 - .22 * clamp(min(tx, ty) / max(deep, .001), 0.0, 1.0));
      // curtain wall and ribbon glazing: mullions and spandrels instead of punched openings
      float mull = 0.0, spand = 0.0;
      if (ws > 2.5 && ws < 4.5) {
        mull = 1.0 - smoothstep(.0, aa.x * 2.0 + .02, min(f.x, 1.0 - f.x) - .02);
        spand = ws > 3.5 ? mix(1.0 - smoothstep(.16 - aa.y, .16 + aa.y, f.y), .16, lod) : 1.0 - win;
      }
      // office fins: deep vertical piers that catch the light
      float fin = 0.0;
      if (ws > 6.5) { fin = 1.0 - smoothstep(.0, aa.x * 2.0 + .01, min(f.x, 1.0 - f.x) - .11); win *= 1.0 - fin; }
      float cover = max(0.0, (r.y - r.x) * (r.w - r.z));
      win = mix(win, ws > 3.5 && ws < 4.5 ? .85 : cover * (ws > .5 && ws < 1.5 ? 2.0 : 1.0), lod);
      float above = step(0.0, gy) * step(y, vTop - .3);
      float pw = mix(1.0, lotWin, party);
      win *= above * pw; frame *= above * (1.0 - lod) * pw; sill *= above * (1.0 - lod) * pw; reveal *= above * pw;
      float hsh = hash(id + seed * 71.0), h2 = hash(id * 1.7 + seed * 13.0);
      // after dark: runs of lit rooms along a floor, some buildings mostly awake and some mostly asleep
      float litP = uNight * mix(.2, .27, step(3.5, ws) * step(ws, 4.5));
      float awake = .45 + 1.1 * s3;
      float runW = 2.0 + floor(s2 * 4.0);
      float run = hash(vec2(floor(id.x / runW), id.y) + seed * 13.0);
      // (too far off for a window to have a colour of its own, the run it is in still has: a few warm dashes along the
      // floors, and only an even glow once the floors themselves are gone)
      float runOn = step(1.0 - litP * awake * 1.35, run), farOn = step(1.0 - litP * awake * .62, run), gone = smoothstep(.22, .55, fw.y);
      float lit = mix(runOn * step(.2, hsh), mix(farOn * 1.9, litP * awake * .4, gone), lod);
      float lk2 = fract((lod > .5 ? run : hsh) * 13.7);
      vec3 lamp = lk2 < .6 ? uAccent : lk2 < .84 ? mix(uAccent, vec3(1.0, .96, .88), .55)
        : lk2 < .89 ? mix(uDisc, vec3(.5, .68, 1.0), .55) * (.78 + .22 * sin(uTime * 9.0 + hsh * 40.0) * sin(uTime * 3.3 + hsh * 11.0))
        : mix(uAccent, uDisc, .7);
      // the glass: a room behind every window (one room spans several panes of a curtain wall), with the
      // city reflected over it, more of it the flatter the glass is seen; looking up it holds the sky,
      // looking down the street and the buildings opposite
      float curtainW = step(2.5, ws) * step(ws, 4.5);
      float roomW = cw * mix(1.0, 3.0, curtainW);
      vec2 rid = vec2(floor(u / roomW), id.y);
      float rh = hash(rid + seed * 41.0);
      float litR = curtainW > .5 ? step(1.0 - litP * awake * 1.35, hash(vec2(floor(rid.x / runW), rid.y) + seed * 13.0)) : lit;
      vec2 cp = vec2(u - rid.x * roomW, gy - id.y * floorH) + vt.xy * deep / vt.z;
      vec3 inside = roomAt(cp, vec2(roomW, floorH), vt, rh, litR * (1.0 - lod), mix(vCol, tone, .5), lamp, under);
      vec3 sky = mix(mix(uMid, uLow, .35), uZen, smoothstep(.05, .7, V.y));
      vec3 refl = mix(mix(under, uHaze, .35), sky, smoothstep(-.1, .14, V.y));
      refl = mix(refl, mix(uStreet, uDeep, .3), smoothstep(-.12, -.55, V.y));
      // glass holds the sky: paler toward the top of the tower, deeper toward the street
      float rise = smoothstep(0.0, 1.0, y / max(vTop, 20.0));
      refl = mix(refl, uLow, rise * .28 * (1.0 - uNight));
      refl = mix(refl, mix(uDeep, under, .3), uNight * .7);
      float fres = mix(.14 + .7 * pow(1.0 - vt.z, 3.0), .3, lod) * (1.0 - .55 * litR);
      vec3 glass = mix(mix(uDeep, under, .55), sky, .24 + .12 * rise);                    // the far, flat version
      if (curtainW > .5) {
        // a glass tower is its own colour: its tint over the room and the reflection
        inside *= mix(vec3(1.0), vCol * 1.6 + .1, .55 * (1.0 - litR * uNight));
        refl = mix(refl, tone, .35);
        fres *= 1.0 - .5 * litR * uNight;
        glass = mix(tone, sky, .2 + .3 * rise);
      }
      glass = mix(mix(inside, refl, fres), glass, lod);
      if (ws > 3.5 && ws < 4.5) glass = mix(glass, mix(tone, uDeep, .22), spand * .8);
      // curtains drawn to the sides, blinds half down and the odd window unit: a lived-in facade
      float curt = step(h2, .45) * step(ws, 2.5) * step(ws, 6.5) * (1.0 - lod);
      float side = min(fg.x - r.x, r.y - fg.x) / max(r.y - r.x, .01);
      vec3 curtC = mix(vec3(.62, .4, .34), mix(vec3(.84, .76, .56), vec3(.36, .48, .52), step(.5, fract(h2 * 7.1))), step(.25, fract(h2 * 3.7)));
      curtC = mix(mix(curtC, under, .35), curtC * lamp * 1.2, lit);
      glass = mix(glass, curtC * (.85 + .15 * step(.5, fract(fx.x * 40.0))), curt * step(side, .17 + .06 * hsh));
      float blinds = step(h2, .26) * step(r.z + (r.w - r.z) * .55, fg.y) * step(ws, 2.5);
      glass = mix(glass, mix(uLow, tone, .45) * mix(1.0, 1.6, lit), blinds * .75);
      // the sun's shadow in the recess: a point of glass is in the shade when the way back to the sun leaves the
      // opening through the wall around it
      float sN = dot(uSunDir, N);
      vec2 toSun = vec2(dot(uSunDir, T) * sgnX / cw, uSunDir.y / floorH) / max(sN, .05);
      float inShade = sN > .05 ? 1.0 - rect(fg + toSun * deep, rO, aa) : 0.0;
      glass = mix(glass, mix(glass, uDeep, .55), inShade * step(.5, band) * step(.001, deep) * (1.0 - lit * .7));
      // (window units, like the fire escapes below, are modelled near the camera: the painted ones give way to them)
      float acFar = farPart(uArchR.y, 20.0, length(vW.xz - cameraPosition.xz));
      float ac = acFar * (1.0 - party) * bit(flags, 8.0) * step(hsh, .13) * rect(fx, vec4(r.x + (r.y - r.x) * .18, r.y - (r.y - r.x) * .18, r.z + .01, r.z + (r.w - r.z) * .26), aa);
      // on glass towers a lit floor is a strip of ceiling light, not a whole pane of glass
      if (ws > 2.5 && ws < 4.5) lit *= mix(step(.62, f.y) * step(f.y, .9), .3, lod);
      // the sash: the building's own colour, or the white or bronze of a replacement put in since
      float sk = hash(id * 2.3 + seed * 17.0);
      vec3 sashC = style > 1.5 || sk < .55 ? trim : sk < .87 ? grade(vec3(.93, .93, .9), band) : grade(vec3(.24, .21, .19), band);
      col = mix(col, sashC, frame * detail * .9);
      col = mix(col, trim, sill * detail * .9);
      // ---- the surround, by what the building is: stone lintels on the old brick walk-ups (some keyed, some hooded,
      // some a soldier course of brick), hoods on consoles and a pediment over the parlour floor on the row houses, a
      // moulded architrave on stone, and on the brick towers of the twenties, piers running up between the spandrels
      float near = detail * (1.0 - lod) * above * pw;
      if (style < .5 && near > 0.0 && punched > .5) {
        float lk = fract(seed * 47.3), cx0 = (r.x + r.y) * .5;
        if (ws < 1.5 && mat < .5 && vTop < 60.0) {
          float lt = rO.w + .24 / floorH;
          float lin = rect(fx, vec4(rO.x - .035, rO.y + .035, rO.w, lt), aa);
          if (lk < .8) {
            col = mix(col, trim, lin * near);
            if (lk > .35 && lk < .6) col = mix(col, mix(trim, uLow, .15), rect(fx, vec4(cx0 - .045, cx0 + .045, rO.w - .03, lt + .07 / floorH), aa) * near);
            if (lk > .6) {
              col = mix(col, mix(trim, uLow, .3), rect(fx, vec4(rO.x - .05, rO.y + .05, lt - .06 / floorH, lt), aa) * near);
              col = mix(col, mix(col, uDeep, .35), rect(fx, vec4(rO.x - .05, rO.y + .05, lt - .1 / floorH, lt - .06 / floorH), aa) * near * step(.5, band));
            }
          } else {
            col = mix(col, mix(tone, uDeep, .12), lin * near);
            col = mix(col, mix(tone, uDeep, .35), lin * near * step(.82, fract((fx.x - rO.x) * cw / .09)));
          }
        } else if (ws > 5.5 && ws < 6.5) {
          float ht = rO.w + .3 / floorH;
          vec3 hc = mat > .5 && mat < 1.5 ? mix(tone, trim, .3) : trim;
          float hood = rect(fx, vec4(rO.x - .06, rO.y + .06, rO.w, ht), aa);
          float cons = rect(fx, vec4(rO.x - .06, rO.x - .015, rO.w - .22 / floorH, rO.w), aa) + rect(fx, vec4(rO.y + .015, rO.y + .06, rO.w - .22 / floorH, rO.w), aa);
          col = mix(col, hc, min(hood + cons, 1.0) * near);
          col = mix(col, mix(hc, uLow, .25), rect(fx, vec4(rO.x - .07, rO.y + .07, ht - .06 / floorH, ht), aa) * near);
          if (id.y < .5) {
            // over the parlour floor a pediment: a triangle, or on some houses a segmental arch
            float py = (fx.y - ht) * floorH, hw = (rO.y - rO.x + .14) * cw * .5, px = abs(fx.x - cx0) * cw;
            float ped = fract(seed * 23.9) < .55 ? step(py, .55 * (1.0 - px / hw)) : step(py, .42 * sqrt(max(0.0, 1.0 - px * px / (hw * hw))));
            ped *= step(0.0, py) * step(px, hw);
            col = mix(col, hc, ped * near);
            col = mix(col, mix(hc, uDeep, .3), ped * step(py, .05) * near * .5);
          }
        } else if (mat > .5 && mat < 1.5 && ws < 1.5) {
          float arch = rect(fx, rO + vec4(-.055, .055, -.045, .06), aa) - rect(fx, rO, aa);
          col = mix(col, mix(trim, uLow, .12), max(arch, 0.0) * near * .8);
        }
        if (mat < .5 && ws < 1.5 && vTop >= 60.0) {
          float spand = step(rO.x, fx.x) * step(fx.x, rO.y) * (1.0 - rect(fx, rO, aa));
          col = mix(col, mix(tone, uDeep, .22), spand * near * .8);
          float sunT = dot(uSunDir, T) * sgnX;
          float eL = 1.0 - smoothstep(0.0, aa.x * 2.0 + .006, abs(fx.x - rO.x + .012) - .01);
          float eR = 1.0 - smoothstep(0.0, aa.x * 2.0 + .006, abs(fx.x - rO.y - .012) - .01);
          col = mix(col, mix(tone, uLow, .3), (sunT > 0.0 ? eL : eR) * near * .6);
          col = mix(col, mix(tone, uDeep, .4), (sunT > 0.0 ? eR : eL) * near * .6);
        }
      }
      // quoins: stone blocks up the corners of the old brick buildings, long and short course by course
      if (style < .5 && mat < .5 && ws < 1.5 && fract(seed * 61.7) < .45 && party < .5 && faceOK > .5 && detail > 0.0) {
        float qc = floor(y / .62), qw = mod(qc, 2.0) < .5 ? .95 : .58;
        qw = min(qw, fMarg + rO.x * cw - .1);
        float qn = step(min(tFace, fLen - tFace), qw) * step(.3, qw) * step(baseTop + .01, y) * step(y, vTop - .1);
        col = mix(col, trim, qn * detail);
        col = mix(col, mix(trim, uDeep, .35), qn * detail * (1.0 - lod) * step(fract(y / .62), .07));
      }
      col = mix(col, revealC, reveal * detail);
      // the sill throws a short shadow down the wall
      float sillSh = rect(fx, vec4(rO.x - .03, rO.y + .03, rO.z - .06 - .1 * 3.3 / floorH, rO.z - .06), aa) * above * pw * (1.0 - lod) * step(.5, band);
      col = mix(col, mix(col, uDeep, .35), sillSh * detail);
      col = mix(col, mix(trim, tone, .3), fin * detail);
      col = mix(col, glass, win * detail);
      // further off the windows run together but the floors and the piers between the bays do not; further still, broad
      // courses, a few to a tower, until the haze has them
      float soft = 1.0 - smoothstep(.5, .9, vHaze);
      float bay = u / (cw * (2.0 + floor(s3 * 3.0))), ba = fwidth(bay);
      float storey = smoothstep(r.z - aa.y, r.z + aa.y, f.y) * (1.0 - smoothstep(r.w - aa.y, r.w + aa.y, f.y));
      float pier = (1.0 - smoothstep(.09, .09 + ba * 1.5, .5 - abs(fract(bay) - .5))) * (1.0 - smoothstep(.2, .5, ba));
      col = mix(col, mix(col, under, .5), max(storey * (1.0 - pier) * (1.0 - gone), .0) * lod * soft * .5 * above * pw);
      float cy = y / (floorH * 4.0), ca = fwidth(cy);
      float course = smoothstep(.62 - ca, .62 + ca, fract(cy)) * (1.0 - smoothstep(.3, .8, ca));
      // (some towers are all courses, some all piers, and each has a dark floor of plant under its roof)
      float cv = u / (cw * 6.0), va = fwidth(cv);
      float ribs = smoothstep(.55 - va, .55 + va, fract(cv)) * (1.0 - smoothstep(.3, .8, va));
      float tall = step(30.0, vTop), plant = tall * step(vTop - 9.0, y) * step(y, vTop - 3.5);
      col = mix(col, mix(col, under, .5), max(s3 > .5 ? course : ribs * tall, plant) * max(1.0 - detail, lod) * gone * soft * .5 * above);
      // ---- lived in: the meeting rail of a sash window, old six-over-six panes on some buildings, a lower sash
      // pushed up on a warm day, child guards across the lower floors, and boxes of flowers
      if (near > 0.0 && (ws < 1.5 || (ws > 4.5 && ws < 6.5))) {
        vec2 ga = fwidth(fg) * .75 + .001;
        float gw = rect(fg, r, ga);
        float sk2 = hash(id * 3.1 + seed * 7.0), up = step(sk2, .06) * (1.0 - step(.5, uNight));
        float mr = r.z + (r.w - r.z) * mix(.52, .8, up);
        float rail = 1.0 - smoothstep(0.0, ga.y * 1.5, abs(fg.y - mr) - .014);
        col = mix(col, mix(col, uDeep, .5), gw * up * step(fg.y, r.z + (r.w - r.z) * .3) * near);
        float wx = (fg.x - r.x) / max(r.y - r.x, .01), wy = (fg.y - r.z) / max(r.w - r.z, .01);
        float mfade = 1.0 - smoothstep(.03, .09, fwidth(wx));
        float muntin = step(fract(seed * 83.1), .3) * step(style, .5) * mfade * max(
          1.0 - smoothstep(0.0, fwidth(wx) * 1.5, min(abs(wx - .3333), abs(wx - .6667)) - .012),
          1.0 - smoothstep(0.0, fwidth(wy) * 1.5, min(abs(wy - .26), abs(wy - .78)) - .012));
        col = mix(col, sashC, max(rail, muntin) * gw * near * .9);
        float resi = max(max(bit(flags, 8.0), bit(flags, 4.0)), step(5.5, ws) * step(ws, 6.5)) * step(style, 1.5);
        if (resi > .5 && id.y < 3.5 && hash(id * 1.9 + seed * 3.3) < .4) {
          float gy2 = r.z + (r.w - r.z) * .42, gb = (fg.x - r.x) * cw / .11;
          float bars = step(.8, fract(gb)) * (1.0 - smoothstep(.15, .45, fwidth(gb)));
          float gtop = 1.0 - smoothstep(0.0, ga.y * 1.5, abs(fg.y - gy2) - .01);
          col = mix(col, fract(sk2 * 5.3) < .6 ? grade(vec3(.92), band) : mix(uDeep, under, .2), gw * step(fg.y, gy2 + .012) * max(bars, gtop) * near);
        }
        if (resi > .5 && hsh > .13 && hash(id * 4.7 + seed * 2.1) < .08) {
          float bx0 = rO.x + .02, bx1 = rO.y - .02;
          float box = rect(fx, vec4(bx0, bx1, rO.z - .06 - .22 / floorH, rO.z - .06), aa);
          float ph = (.12 + .06 * sin(fx.x * cw * 23.0 + seed * 40.0) + .04 * sin(fx.x * cw * 51.0)) / floorH;
          float leaf = rect(fx, vec4(bx0, bx1, rO.z - .06, rO.z + ph), aa);
          vec3 boxC = fract(seed * 3.3 + id.x * .1) < .5 ? grade(vec3(.55, .28, .18), band) : grade(vec3(.25, .4, .3), band);
          vec3 leafC = mix(grade(vec3(.3, .55, .25), band), grade(vec3(.88, .3, .42), band), step(.72, hash(floor(fx * vec2(cw / .12, floorH / .1)) + id)));
          col = mix(col, boxC, box * near);
          col = mix(col, leafC, leaf * near);
        }
      }
      col = mix(col, mix(glass, trim, .5), mull * above * detail * hair * .8);
      // far off, a lit window is a dab of lamp colour; near, the lit room itself carries the light
      // (a dash the height of the glass and broken at the piers: never a panel laid over the wall between the floors)
      col = mix(col, lamp, win * lit * mix(1.0, min(1.0, storey * 1.15) * (1.0 - pier * .7), lod) * (1.0 - blinds * .4) * mix(1.0, .55, haze) * max(lod, 1.0 - detail));
      col = mix(col, mix(uLow, trim, .4), ac * above * detail * (1.0 - lod));
      col = mix(col, uDeep, ac * above * detail * (1.0 - lod) * step(.5, fract(fx.y * 60.0)) * .35);
      // fire escapes: black iron platforms, railings and zig-zag stairs down the brick, where the stacks hang
      // (buildinglook.js escapeFace).  Near the camera they are modelled (src/world/archparts.js) and the paint
      // gives way to them through a dither.
      if (vEsc.y > .5 && farPart(uArchR.x, 30.0, length(vW.xz - cameraPosition.xz)) > .5) {
        float en = mod(vEsc.x, 4.0), eo = floor(vEsc.x / 4.0 + .01), eP = 2.0 * en + 1.0;
        float lc = mod(u / cw - 4.0, 40.0) - eo, kb = floor(lc / eP), lx = (lc - kb * eP) / en;
        float fy = (y - baseTop) / floorH, fl = floor(fy), ff = fract(fy);
        float j1 = floor((vTop - floorH * .8 - baseTop) / floorH + .001), mir = step(127.5, vEsc.z), j0 = vEsc.z - 128.0 * mir;
        if (kb > -.5 && kb < 7.5 && lx < 1.0 && bit(vEsc.y, exp2(kb)) > .5 && fl > j0 - .5 && (fl < j1 - .5 || (fl < j1 + .5 && ff * floorH < 1.0))) {
          vec2 e = vec2(fwidth(u), fwidth(y)) * 1.2 + .001;
          float plat = step(ff * floorH, .14);
          float rail = smoothstep(e.y, 0.0, abs(ff * floorH - .95) - .03);
          float bal = step(ff * floorH, .95) * smoothstep(e.x, 0.0, abs(fract(lx * en * cw / .32) - .5) * .32 - .015);
          float sx = mir > .5 ? 1.0 - lx : lx;     // every flight climbs the same way, as the modelled ones do
          float stair = smoothstep(e.y * 1.5, 0.0, abs(ff - (.08 + sx * .84)) * floorH - .06) * step(.08, lx) * step(lx, .92) * step(fl, j1 - .5);
          float ironc = max(max(plat, rail), max(bal * .8, stair));
          col = mix(col, mix(uDeep, under, .2), ironc * detail * .92);
          // its shadow on the wall, down and to the side
          col = mix(col, mix(col, uDeep, .35), step(ff * floorH, .5) * step(.14, ff * floorH) * .5 * detail * band * .5);
        }
      }
      // stone base: rusticated courses below the window grid
      if (bit(flags, 2.0) > .5 && y < baseTop && y > shopH) {
        col = trim;
        col = mix(col, mix(trim, uDeep, .3), (1.0 - smoothstep(.0, fwidth(y) * 1.5 + .01, abs(fract(y / .7) - .5) - .45)) * detail);
      }
      // the cornice throws a band of shadow on the top of the wall
      col = mix(col, mix(col, uDeep, .4), bit(flags, 128.0) * step(vTop - 1.9, y) * step(y, vTop - .7) * detail * .8);
      // a belt course of trim at the top of the base
      col = mix(col, trim, step(abs(y - baseTop), .18) * step(.5, baseTop) * detail);
      // ---- the ground floor, as the data has it (tools/lots.py): each street face is cut into spans, and a span is a
      // storefront of the kind really there (its sign lettered with what it is, its window fitted out to match, an
      // awning where that kind of shop has one, the shutter down on the vacant ones), the building's own door (a
      // lobby, a stoop, an office entrance), or plain base wall where nothing opens onto the street
      float cat = floor(vShop.z + .5), sW = max(vShop.y * .25, .5), bx = clamp(vShop.x * .25, 0.0, sW), by = y;
      float isDoor = step(27.5, cat) * step(cat, 31.5);
      float doorH = cat > 28.5 && cat < 29.5 ? max(4.2, floorH * 1.3) : max(3.0, floorH * .98);
      float bandH = isDoor > .5 ? (shopH > 0.0 ? shopH : doorH) : shopH;
      vec2 e = fwidth(vec2(u, y)) * .8 + .004;
      float slod = smoothstep(.15, .5, fwidth(u / 4.8));
      float sh = hash(vec2(floor((u - bx) * 4.0 + .5), seed * 13.0));       // this shop's own constant
      // the shop glass reflects the street (T, V and vt are the wall's, from the windows above)
      vec3 sRefl = mix(mix(uStreet, uHaze, .3), sky, smoothstep(-.15, .2, V.y));
      sRefl = mix(sRefl, mix(uDeep, under, .3), uNight * .75);
      if (cat > .5 && isDoor < .5 && y < shopH && detail > 0.0) {
        vec4 K = shopKind(cat);
        float vacant = step(26.5, cat) * step(cat, 27.5);
        float pier = .3, fasB = shopH - 1.12, fasT = shopH - .16, glB = .52, glT = fasB - .2;
        // the shopfront stands back between its piers, under the fascia: followed into the recess, the view ray meets
        // the glass and the door there, or first the side of a pier, the soffit or the step (a shutter rolls down at
        // the front, so a shut shop is flush)
        float shut0 = max(vacant * step(.35, fract(sh * 7.7)), max(1.0 - mix(1.0, K.w, smoothstep(.6, .9, uNight)), step(.9, fract(sh * 7.7)) * (1.0 - K.w)));
        float rd = .32 * (1.0 - slod) * (1.0 - step(.5, shut0));
        float opX0 = pier, opX1 = sW - pier, opY1 = fasB - .22;
        float inOp = step(opX0, bx) * step(bx, opX1) * step(by, opY1);
        float tjX = vt.x > 1e-4 ? (opX1 - bx) / vt.x * vt.z : vt.x < -1e-4 ? (opX0 - bx) / vt.x * vt.z : 1e3;
        float tjY = vt.y > 1e-4 ? (opY1 - by) / vt.y * vt.z : vt.y < -1e-4 ? -by / vt.y * vt.z : 1e3;
        float ret = inOp * step(min(tjX, tjY), rd) * step(.001, rd);
        float bxF = bx, byF = by;
        if (inOp > .5 && ret < .5) { bx += vt.x / vt.z * rd; by += vt.y / vt.z * rd; }
        // a door at one end of the shop, the display window across the rest, mullions about every 1.8 m
        float doorLeft = step(.5, fract(sh * 3.7)), dw = step(3.0, sW);
        float d0 = mix(sW - pier - .1 - 1.0, pier + .1, doorLeft), d1 = d0 + 1.0;
        float winX0 = dw > .5 && doorLeft > .5 ? d1 + .1 : pier + .1, winX1 = dw > .5 && doorLeft < .5 ? d0 - .1 : sW - pier - .1;
        float pk = fract(sh * 11.3);
        vec3 frame = pk < .25 ? vec3(.1, .28, .2) : pk < .45 ? vec3(.08, .08, .1) : pk < .65 ? vec3(.42, .08, .07) : pk < .85 ? vec3(.08, .14, .3) : vec3(.86, .82, .7);
        if (K.x > 2.5 && K.x < 3.5) frame = mix(vec3(.75, .76, .78), vec3(.12), step(.6, pk));       // bright shops: steel or black
        frame = grade(frame, band);
        float inBay = step(pier, bx) * step(bx, sW - pier);
        float inDoor = dw * step(d0, bx) * step(bx, d1) * step(by, glT);
        float doorGlass = inDoor * step(d0 + .1, bx) * step(bx, d1 - .1) * step(.12, by) * step(by, glT - .5);
        float winGlass = step(winX0, bx) * step(bx, winX1) * step(glB + .08, by) * step(by, glT - .06);
        float nm = max(1.0, floor((winX1 - winX0) / 1.8 + .5)), mw = (winX1 - winX0) / nm, mx = fract((bx - winX0) / mw);
        float bars = (1.0 - smoothstep(e.x, e.x * 2.0, min(mx, 1.0 - mx) * mw - .035)) + (1.0 - smoothstep(e.y, e.y * 2.0, abs(by - (glT - .5)) - .035));
        bars = min(1.0, bars) * winGlass;
        float glass = max(winGlass * (1.0 - bars), doorGlass);
        // open late or not: after dark the day shops pull their shutters down, the bars and delis glow
        float openNow = mix(1.0, K.w, smoothstep(.55, .9, uNight)) * (1.0 - vacant);
        float litS = openNow * (step(.15, fract(sh * 5.3)) * smoothstep(.25, .6, uNight) + step(.6, fract(sh * 5.3)) * (1.0 - uNight) * .35);
        vec3 inside = shopAt(vec2(bx - pier, by), vec2(sW - 2.0 * pier, shopH), vt, sh, litS * (1.0 - slod), K.x > 1.5 && K.x < 2.5 ? mix(uAccent, vec3(1.0, .5, .2), .5) : uAccent, under, K.x);
        float fres = (.16 + .62 * pow(1.0 - vt.z, 3.0)) * (1.0 - .6 * litS);
        vec3 glassC = mix(inside, sRefl, fres);
        float glint = step(abs(fract((bx * .55 + by * .42) / 2.4 + sh) - .5), .035) + step(abs(fract((bx * .55 + by * .42) / 2.4 + sh + .09) - .5), .012);
        glassC = mix(glassC, mix(uLow, vec3(1.0), .5), min(1.0, glint) * .5 * (1.0 - uNight) * (1.0 - slod));
        // a vacant shop: whitewashed or papered glass, a bill in the window
        if (vacant > .5) {
          glassC = mix(glassC, fract(sh * 3.1) < .5 ? mix(uLow, vec3(.92, .9, .84), .6) : vec3(.62, .5, .36), .7 * step(.5, fract(sh * 9.7)));
          glassC = mix(glassC, vec3(.95), step(abs(bx - (winX0 + winX1) * .5), .3) * step(abs(by - 1.5), .22));
        }
        vec3 sc = trim;
        sc = mix(sc, mix(trim, uDeep, .28), 1.0 - smoothstep(e.x, e.x * 2.0, min(abs(bx - pier + .05), abs(bx - sW + pier - .05)) - .02));
        sc = mix(sc, mix(trim, vec3(1.0), .18), step(fasB - .22, by) * step(by, fasB) * (1.0 - inBay));
        sc = mix(sc, frame, inBay * step(by, fasB));
        float panel = step(winX0 + .1, bx) * step(bx, winX1 - .1) * step(.12, by) * step(by, glB - .08);
        sc = mix(sc, mix(frame, vec3(1.0), .12), panel * step(by, glB));
        sc = mix(sc, mix(frame, uDeep, .4), (1.0 - smoothstep(e.y, e.y * 2.0, abs(by - glB + .08) - .015)) * panel);
        // produce out front: crates of fruit and flowers stacked against the bulkhead of a market or florist
        if (K.x > 6.5 && K.x < 7.5 && openNow > .5) {
          float crate = step(.0, by) * step(by, .95) * step(winX0, bx) * step(bx, winX1);
          vec2 fc = vec2(bx / .5, by / .32);
          float fh = hash(floor(fc) + sh * 31.0);
          vec3 fruit = fh < .25 ? vec3(.85, .2, .12) : fh < .45 ? vec3(.95, .7, .15) : fh < .65 ? vec3(.35, .6, .2) : fh < .8 ? vec3(.9, .45, .55) : vec3(.55, .25, .5);
          float dots = step(length(fract(fc * vec2(2.0, 1.4)) - .5), .38);
          sc = mix(sc, mix(vec3(.45, .32, .2), fruit, dots), crate * (1.0 - slod * .5));
        }
        sc = mix(sc, glassC, glass * (1.0 - slod));
        sc = mix(sc, mix(glassC, frame, .5), glass * slod);
        sc = mix(sc, mix(uDisc, trim, .3), step(abs(bx - mix(d0 + .22, d1 - .22, doorLeft)), .025) * step(abs(by - 1.05), .14) * inDoor * (1.0 - slod));
        float doorTr = step(d0 + .1, bx) * step(bx, d1 - .1) * step(glT - .42, by) * step(by, glT - .08) * dw;
        sc = mix(sc, glassC * .9, doorTr * (1.0 - slod));
        // roller shutters: down on the vacant shops, and on the day shops after hours
        float shut = max(vacant * step(.35, fract(sh * 7.7)), 1.0 - mix(1.0, K.w, smoothstep(.6, .9, uNight)));
        shut = max(shut, step(.9, fract(sh * 7.7)) * (1.0 - K.w));
        if (shut > .5) {
          float rib = step(.5, fract(by / .09));
          vec3 steel = mix(mix(under, uLow, .45), uDeep, .12 + .12 * rib);
          // the shop's name painted across its own shutter, as the shops here do (a closed shop, not a vacant one)
          float pw = min(sW * .78, 6.0), ph = pw / ${(WORD_W / WORD_H).toFixed(2)}, pc = min(fasB * .62, 1.9);
          vec2 pst = vec2(mix((bx - sW * .5) / pw + .5, .5 - (bx - sW * .5) / pw, uMirror), (by - pc) / ph + .5);
          float paint = wordInk(floor(vShop.w + .5), K.z, pst) * (1.0 - vacant) * step(.4, fract(sh * 5.9)) * (1.0 - slod);
          steel = mix(steel, fract(sh * 6.7) < .5 ? vec3(.46, .2, .16) : vec3(.06, .3, .3), paint * .9);
          // or someone's tag: one looping stroke of spray paint with a dark outline
          float tx = bx - sW * .5, tagOn = step(.62, fract(sh * 13.1)) * step(abs(tx), min(sW * .32, 1.3)) * (1.0 - step(.05, paint));
          float yc = 1.2 + .2 * sin(tx * 4.7 + sh * 31.0) + .1 * sin(tx * 12.3 + sh * 7.0);
          float up = abs(fract((tx + (by - 1.2) * .4) / .42 + sh) - .5) * .42;
          float dist = min(abs(by - yc), mix(1.0, up, step(abs(by - 1.2 - .05 * sin(tx * 7.0)), .3)));
          vec3 spray = fract(sh * 3.3) < .5 ? vec3(.85, .3, .55) : vec3(.25, .75, .65);
          steel = mix(steel, uDeep, (1.0 - smoothstep(.07, .07 + e.y * 1.5, dist)) * tagOn * .8);
          steel = mix(steel, spray, (1.0 - smoothstep(.035, .035 + e.y * 1.5, dist)) * tagOn);
          sc = mix(sc, steel, inBay * step(by, fasB));
        }
        // the sign: a board across the whole shop in bright inks, lettered with what the shop is
        float word = floor(vShop.w + .5);
        float sp = fract(sh * 17.9);
        vec3 signC = sp < .18 ? uAccent : sp < .34 ? vec3(.06, .38, .35) : sp < .5 ? vec3(.4, .12, .1) : sp < .64 ? vec3(.88, .62, .14) : sp < .78 ? mix(uLow, uLit, .3) : sp < .9 ? uDeep : vec3(.1, .2, .45);
        if (cat > 9.5 && cat < 10.5) signC = vec3(.08, .12, .2);                       // banks: dark with gilt letters
        if (cat > 8.5 && cat < 9.5) signC = fract(sh * 4.1) < .5 ? vec3(.75, .1, .12) : vec3(.12, .3, .6);
        float signBand = step(fasB, by) * step(by, fasT);
        vec2 st = vec2(mix(bx / sW, 1.0 - bx / sW, uMirror), (by - fasB) / (fasT - fasB));
        // the word sits in the middle of the board, as tall as the board allows, squeezed to fit a narrow shop
        float tw = min(sW * .86, (fasT - fasB) * .72 * ${(WORD_W / WORD_H).toFixed(2)}) / sW;
        vec2 wst = vec2((st.x - .5) / tw + .5, (st.y - .14) / .72);
        float ink = wordInk(word, K.z, wst) * (1.0 - slod);
        // a name we do not know: a stroke of lettering
        float strokes = (1.0 - step(.5, word)) * step(.32, st.y) * step(st.y, .7) * step(.16, st.x) * step(st.x, .84) * step(.4, hash(floor(vec2(u * 2.2, sh * 9.0))));
        vec3 lettersC = sp < .5 ? uLow : uDeep;
        if (cat > 9.5 && cat < 10.5) lettersC = uDisc;
        vec3 signLit = mix(signC, signC + uAccent * .25, uNight * openNow);
        vec3 signFace = mix(signLit, lettersC, max(strokes, ink));
        // bars and theaters light their lettering
        if (K.z > 1.5 && K.z < 2.5) signFace = mix(signFace, mix(lettersC, uAccent + .4, uNight * openNow), ink);
        signFace = mix(signFace, mix(signLit, uDeep, .35), 1.0 - smoothstep(e.y, e.y * 2.0, min(abs(by - fasB), abs(by - fasT)) - .03));
        float hasSign = 1.0 - vacant * step(.3, fract(sh * 2.3));
        // where the signs are lettered in two scripts (Chinatown, src/world/signs.js) the boards carry both
        if (signScript(vW.xz) > .5 && slod < .9) {
          hasSign = 1.0;
          vec3 board = signBoard(sh, st);
          signFace = mix(board, board + uAccent * .2, uNight * .6);
        }
        // a theater's marquee: the board ringed with bulbs that light up at night
        if (cat > 23.5 && cat < 24.5) {
          float bulb = step(length(vec2(fract(bx / .3) - .5, (fract((by - fasB) / .25) - .5) * 1.2)), .22) * (1.0 - step(.12, st.y) * step(st.y, .88) * step(.04, st.x) * step(st.x, .96));
          signFace = mix(signFace, mix(vec3(.95, .85, .5), vec3(1.0, .95, .7) + uAccent * .3, uNight), bulb);
        }
        sc = mix(sc, mix(frame, trim, .3), signBand * (1.0 - hasSign));
        sc = mix(sc, signFace, signBand * hasSign);
        sc = mix(sc, mix(trim, uDeep, .45), step(fasT, by));
        // awnings over the kinds of shop that put them up, some lettered on the valance; a hotel's canopy is dark
        // the recess's returns: a pier's side (lit as the wall turns), the soffit (in shadow), the step (lit from above)
        if (ret > .5) {
          vec3 rN = tjX < tjY ? -sign(vt.x) * T : vec3(0.0, -sign(vt.y), 0.0);
          float rl = dot(rN, uSunDir);
          float rb = castSh > .5 ? 0.0 : rN.y > .5 ? 2.0 : rN.y < -.5 ? 0.0 : rl > .42 ? 2.0 : rl > -.05 ? 1.0 : 0.0;
          sc = mix(grade(vTrim, rb), grade(vCol, rb), .35) * (1.0 - .25 * clamp(min(tjX, tjY) / rd, 0.0, 1.0));
        }
        bx = bxF;
        by = byF;
        float awFar = cat > 22.5 && cat < 23.5 ? 1.0 : farPart(uArchR.z, 25.0, length(vW.xz - cameraPosition.xz));
        if (sp < K.y && shut < .5 && slod < .9 && awFar > .5) {
          float aB = fasB - .95, ay = (by - aB) / .95;
          float ax0 = cat > 22.5 && cat < 23.5 ? d0 - .3 : pier, ax1 = cat > 22.5 && cat < 23.5 ? d1 + .3 : sW - pier;
          float scal = .12 * (1.0 - abs(fract(bx / .4) - .5) * 2.0);
          float aw = step(-scal, ay) * step(ay, 1.0) * step(ax0, bx) * step(bx, ax1);
          float ak = fract(sh * 23.3);
          vec3 awc = ak < .35 ? vec3(.12, .35, .22) : ak < .55 ? vec3(.4, .12, .1) : ak < .75 ? vec3(.1, .2, .45) : ak < .88 ? vec3(.05, .05, .06) : uAccent;
          if (cat > 22.5 && cat < 23.5) awc = vec3(.08, .08, .1);
          awc = mix(awc, uLow, step(.5, fract(bx / .45)) * step(.8, ak) * .8);
          awc = mix(awc, awc * .72, smoothstep(.5, 0.0, ay));
          // the shop's word on the valance
          vec2 vst = vec2((st.x - .5) / (tw * .8) + .5, (ay - .06) / .3);
          awc = mix(awc, mix(uLow, vec3(1.0), .4), wordInk(word, 0.0, vst) * step(.5, fract(sh * 6.1)) * (1.0 - slod));
          sc = mix(sc, mix(sc, uDeep, .3), step(by, aB) * step(aB - .7, by) * inBay * (1.0 - uNight) * .6);
          sc = mix(sc, awc, aw);
        }
        sc = mix(sc, mix(trim, uDeep, .5), step(by, .06));
        col = mix(col, sc, mix(1.0, .55, slod));
      } else if (isDoor > .5 && y < bandH && detail > 0.0) {
        // the building's own door: a lobby in a stone surround, a stoop up to a parlour floor, or an office entrance
        float c0 = sW * .5, hw = cat > 28.5 && cat < 29.5 ? min(sW * .45, 3.6) : min(sW * .45, .78);
        float dx = abs(bx - c0);
        float stoop = step(29.5, cat) * step(cat, 30.5), church = step(30.5, cat);
        float sill = stoop * 1.35;
        float top = min(bandH - .35, sill + 2.55 + church * .9);
        float surround = step(dx, hw + .32) * step(by, top + .32);
        float opening = step(dx, hw) * step(sill, by) * step(by, top);
        vec3 sc = col;
        sc = mix(sc, mix(trim, vec3(1.0), .15), surround * (1.0 - opening));
        vec3 leaf = cat > 28.5 && cat < 29.5 ? mix(uDeep, under, .4) : stoop > .5 || church > .5 ? vec3(.24, .14, .09) : vec3(.12, .12, .13);
        leaf = grade(leaf, band);
        float lit = step(.35, fract(sh * 5.1)) * smoothstep(.3, .6, uNight);
        vec3 hall = mix(mix(uLow, vec3(1.0, .93, .8), .4) * .7, mix(uAccent, vec3(1.0, .9, .7), .6), lit);
        float pane = step(abs(fract((bx - c0 + hw) / (hw * .5)) - .5), .38) * step(sill + .25, by) * step(by, top - .55);
        float transom = step(top - .45, by) * step(by, top - .08) * step(dx, hw - .08);
        if (cat > 28.5 && cat < 29.5) {
          // an office lobby: tall glass between thin mullions, lit within
          pane = step(.06, fract((bx - c0 + hw) / 1.5)) * step(.12, by) * step(by, top - .1);
          sc = mix(sc, leaf, opening);
          sc = mix(sc, mix(hall, sRefl, .35 + .3 * (1.0 - vt.z)), opening * pane * (1.0 - slod));
        } else {
          sc = mix(sc, leaf, opening);
          sc = mix(sc, mix(hall, sRefl, .3), opening * max(pane * (1.0 - church), transom) * (1.0 - slod));
          sc = mix(sc, mix(leaf, uDeep, .5), opening * (1.0 - smoothstep(e.x, e.x * 2.0, dx - .02)));
        }
        // a stoop: the steps climbing to the door and their iron rail
        if (stoop > .5 && farPart(uArchR.w, 25.0, length(vW.xz - cameraPosition.xz)) > .5) {
          float stepN = floor(by / .19);
          float stair = step(by, sill) * step(dx, hw + .55 + (sill - by) * .5);
          sc = mix(sc, mix(trim, uDeep, .12 + .18 * mod(stepN, 2.0)), stair);
          sc = mix(sc, uDeep, step(abs(dx - hw - .55 - (sill + .9 - by) * .5), .035) * step(by, sill + .9) * step(.1, by));
        }
        // the lamps either side of a lobby door
        float lampD = length(vec2(dx - hw - .5, by - (top - .3)));
        sc = mix(sc, mix(uDeep, vec3(1.0, .9, .6) + uAccent * .3, uNight), step(lampD, .13) * (1.0 - stoop) * (1.0 - church));
        col = mix(col, sc, mix(1.0, .55, slod) * step(dx, hw + .7));
      } else if (cat < .5 && y < shopH && detail > 0.0) {
        // a face of a shop building with nothing on it: a plain base course
        col = mix(trim, tone, .35);
        col = mix(col, mix(col, uDeep, .3), (1.0 - smoothstep(.0, fwidth(y) * 1.5 + .01, abs(fract(y / .7) - .5) - .45)) * detail);
        col = mix(col, mix(trim, uDeep, .5), step(y, .06));
      }
    }
    // weather: rain streaks washed down the wall, soot that darkens toward the street, and a top that catches the sky
    if (style < 5.5 && detail > 0.0) {
      float sn = noise(vec2(vUv.x * 1.9, vUv.y * .09 + seed * 9.0)) * noise(vec2(vUv.x * 5.3 + 3.0, vUv.y * .35));
      float grime = smoothstep(.18, .5, sn) * (.55 + .45 * (1.0 - smoothstep(0.0, 40.0, vUv.y)));
      col = mix(col, col * mix(vec3(.72, .7, .74), vec3(.82), band * .5), grime * .3 * detail * step(mat, 2.5));
      col *= mix(.8, 1.0, smoothstep(0.0, 14.0, vW.y) * .7 + .3 * step(.5, vTop - 30.0) * 0.0 + .3);
      float top = smoothstep(.45, 1.0, vUv.y / max(vTop, 1.0)) * smoothstep(18.0, 60.0, vTop);
      col = mix(col, col * 1.1 + mix(uLow, uMid, .5) * .05, top * detail);
    }
    // after dark the crowns of some towers are floodlit, washed up from the ledge below in the district's colours
    if (vTop > 140.0 && fract(seed * 59.3) < .3 && uNight > .01 && style < 5.5) {
      float cH = max(10.0, vTop * .07), ck = fract(seed * 19.3);
      vec3 cc = mix(uAccent, uLow, ck * .5);
      col = mix(col, cc * mix(.75, 1.15, smoothstep(vTop - cH, vTop, vUv.y)), uNight * smoothstep(vTop - cH, vTop, vUv.y) * .42);
    }
    // a flat band of shadow at the foot of the canyon grounds every block
    col = mix(col, uDeep, (1.0 - smoothstep(0.0, 9.0, vW.y)) * .12 * detail);
  }
  // the air: each building steps back as one layer, and its foot stands in the mist its street holds
  float mist = smoothstep(.04, .5, vHaze) * exp(-max(vW.y, 0.0) / 46.0) * .55;
  col = air(col, mix(haze, 1.0, mist) * .96);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/** How far out src/world/archparts.js models what the facade shader would otherwise paint (fire escapes, window
 * units, awnings, stoops: x y z w) and the rooftop plant it draws in place of the stand-in boxes; 0 when it is off. */
export const archUniforms = { uArchR: { value: new THREE.Vector4(0, 0, 0, 0) }, uRoofR: { value: 0 } };

export function makeBuildingMaterial(env) {
  if (!env.uniforms.uArchR) Object.assign(env.uniforms, archUniforms);
  return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: env.uniforms });
}

const _v2pool = [];
function v2(i) {
  return _v2pool[i] || (_v2pool[i] = new THREE.Vector2());
}

/** A prism's faces cut at its storefront spans (city.bin v2): per edge null or [t0, t1, category, word, ...] in metres
 * along the edge, gaps between the spans as category 0.  Cached on the prism with the total quad count. */
export function edgeSegments(p) {
  if (p._segs) return p._segs;
  const per = [],
    sp = p.spans,
    pts = p.pts;
  let total = 0;
  for (let a = 0; a < p.n; a++) {
    const b = (a + 1) % p.n,
      len = Math.hypot(pts[b * 2] - pts[a * 2], pts[b * 2 + 1] - pts[a * 2 + 1]) || 1;
    let list = null;
    if (sp && sp.length)
      for (let j = 0; j < sp.length; j += 6)
        if (sp[j] === a) {
          if (!list) list = [];
          list.push(j);
        }
    if (!list) {
      per.push(null);
      total++;
      continue;
    }
    list.sort((i, j) => sp[i + 4] - sp[j + 4]);
    const out = [];
    let t = 0;
    for (const j of list) {
      const u0 = Math.max(t, Math.min(len, sp[j + 4])),
        u1 = Math.max(u0, Math.min(len, sp[j + 5]));
      if (u1 - u0 < 0.5) continue;
      if (u0 > t + 0.01) out.push(t, u0, 0, 0);
      out.push(u0, u1, sp[j + 1], sp[j + 2]);
      t = u1;
    }
    if (t < len - 0.01) out.push(t, len, 0, 0);
    per.push(out.length ? out : null);
    total += out.length ? out.length / 4 : 1;
  }
  p._segs = per;
  p._nseg = total;
  return per;
}

// ---------------------------------------------------------------- massing
// A footprint pushed up to its roof height is a box.  What makes it a building is where it meets the street and
// the sky: the walls rise past the roof into a parapet with a coping (or a cornice that juts out over the street
// on a stepped profile, its soffit in shadow), a storefront cornice runs over the shops, a belt course caps a stone
// base, and the walls a neighbour stands against are not drawn at all (in a packed block that is most of them,
// which pays for the rest).  Each face's neighbours are probed in the city's own height field: just outside it (who
// stands against it), and just inside it (a taller part of the same building rising flush from it).

const ROOFLINE_KIND = { WALL: 0, ROOF: 1, CORNICE: 2, CAP: 3, TRIM: 4, PLAIN: 5 };

/** Per face of a prism (cached): the lowest and highest neighbour against it and the tallest part just inside. */
export function edgeProbe(p, city) {
  if (p._probe) return p._probe;
  const n = p.n,
    pts = p.pts,
    out = new Float32Array(n * 3);
  for (let a = 0; a < n; a++) {
    const b = (a + 1) % n,
      ax = pts[a * 2],
      az = pts[a * 2 + 1],
      ex = pts[b * 2] - ax,
      ez = pts[b * 2 + 1] - az,
      len = Math.hypot(ex, ez) || 1,
      nx = ez / len,
      nz = -ex / len;
    let lo = 1e9,
      hi = 0,
      inn = 0;
    for (const f of [0.12, 0.5, 0.88]) {
      const mx = ax + ex * f,
        mz = az + ez * f,
        h = city.heightAt(mx + nx * 0.6, mz + nz * 0.6);
      if (h < lo) lo = h;
      if (h > hi) hi = h;
      const i = city.heightAt(mx - nx * 0.6, mz - nz * 0.6);
      if (i > inn) inn = i;
    }
    out[a * 3] = lo;
    out[a * 3 + 1] = hi;
    out[a * 3 + 2] = inn;
  }
  return (p._probe = out);
}

/** How high a building's walls rise past its roof: a low wall behind a cornice, a parapet on the rest. */
export function parapetOf(p, L) {
  if (p.clutter || (p.style > 3 && p.style !== 5) || p.y1 - p.y0 < 3) return 0;
  // a hut or a lift housing on a roof stays a plain box
  if (p._area === undefined) {
    let a = 0;
    for (let i = 0, j = p.n - 1; i < p.n; j = i++) a += (p.pts[j * 2] + p.pts[i * 2]) * (p.pts[j * 2 + 1] - p.pts[i * 2 + 1]);
    p._area = Math.abs(a) / 2;
  }
  if (p._area < 45 || p.maxx - p.minx < 5 || p.maxz - p.minz < 5) return 0;
  if (L.corn > 0) return 0.35;
  return p.y1 < 24 ? 0.55 : p.y1 < 60 ? 0.8 : 1.1;
}

/** Growable buffers for one merged building mesh. */
class MassBuf {
  constructor(nv) {
    this.v = 0;
    this.i = 0;
    this._grow(Math.max(64, nv), Math.max(96, Math.round(nv * 1.6)));
  }
  _grow(nv, ni) {
    const F = (Ctor, a, k) => {
      const b = new Ctor(nv * k);
      if (a) b.set(a.subarray(0, Math.min(a.length, b.length)));
      return b;
    };
    this.pos = F(Float32Array, this.pos, 3);
    this.uv = F(Float32Array, this.uv, 2);
    this.nrm = F(Int8Array, this.nrm, 3);
    this.info = F(Uint8Array, this.info, 4);
    this.ctr = F(Float32Array, this.ctr, 3);
    this.look = F(Uint8Array, this.look, 4);
    this.col = F(Uint8Array, this.col, 4);
    this.trim = F(Uint8Array, this.trim, 3);
    this.shop = F(Uint8Array, this.shop, 4);
    this.esc = F(Uint8Array, this.esc, 3);
    this.face = F(Uint8Array, this.face, 4);
    this.cap = nv;
    const idx = new Uint32Array(ni);
    if (this.idx) idx.set(this.idx.subarray(0, Math.min(this.idx.length, ni)));
    this.idx = idx;
    this.icap = ni;
  }
  need(nv, ni) {
    if (this.v + nv > this.cap || this.i + ni > this.icap) this._grow(Math.max(this.cap * 2, this.v + nv + 64), Math.max(this.icap * 2, this.i + ni + 96));
  }
}

/** A landmark's lofted prism (tools/build_city.py LANDMARKS: One World Trade's glass triangles, Citigroup's sliced
 * crown): each face ruled from a side of its outline up to the side of the top over it, its windows kept level and
 * centred on the face; the top capped, and a soffit under one held up off the ground.  setV is the building's vertex
 * constants (buildPrismGeometry). */
function loftShell(p, B, setV, cell, K) {
  const { pts, n, y0, y1, top } = p;
  const emit = (c, uv, nx, ny, nz, kind, out) => {
    const m = c.length / 3;
    B.need(m, (m - 2) * 3);
    const v = B.v;
    B.pos.set(c, v * 3);
    B.uv.set(uv, v * 2);
    for (let q = 0; q < m; q++) {
      B.nrm[(v + q) * 3] = Math.round(nx * 127);
      B.nrm[(v + q) * 3 + 1] = Math.round(ny * 127);
      B.nrm[(v + q) * 3 + 2] = Math.round(nz * 127);
      setV(v + q, kind, y1);
    }
    return v;
  };
  for (let a = 0; a < n; a++) {
    const b = (a + 1) % n,
      ax = pts[a * 2],
      az = pts[a * 2 + 1],
      bx = pts[b * 2],
      bz = pts[b * 2 + 1],
      tax = top[a * 3],
      tay = top[a * 3 + 1],
      taz = top[a * 3 + 2],
      tbx = top[b * 3],
      tby = top[b * 3 + 1],
      tbz = top[b * 3 + 2];
    const lb = Math.hypot(bx - ax, bz - az),
      lt = Math.hypot(tbx - tax, tbz - taz);
    if (lb < 0.05 && lt < 0.05) continue;
    // along the face (the longer of its two sides), and out from it as the outline winds
    const len = Math.max(lb, lt),
      ex = (lb >= lt ? bx - ax : tbx - tax) / len,
      ez = (lb >= lt ? bz - az : tbz - taz) / len;
    const c = [ax, y0, az, bx, y0, bz, tbx, tby, tbz, tax, tay, taz];
    // the face's normal (Newell's, so a side shrunk to a point still gives it), turned outward
    let nx = 0,
      ny = 0,
      nz = 0;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      nx += (c[i * 3 + 1] - c[j * 3 + 1]) * (c[i * 3 + 2] + c[j * 3 + 2]);
      ny += (c[i * 3 + 2] - c[j * 3 + 2]) * (c[i * 3] + c[j * 3]);
      nz += (c[i * 3] - c[j * 3]) * (c[i * 3 + 1] + c[j * 3 + 1]);
    }
    const nl = Math.hypot(nx, ny, nz) || 1,
      out = nx * ez - nz * ex >= 0;
    nx /= out ? nl : -nl;
    ny /= out ? nl : -nl;
    nz /= out ? nl : -nl;
    // windows level and centred on the face, as on any other wall (gridOf)
    const grid = gridOf(a, len, cell),
      mx = (ax + bx + tax + tbx) / 4,
      mz = (az + bz + taz + tbz) / 4,
      u = (x, z) => grid.u0 + len / 2 + (x - mx) * ex + (z - mz) * ez;
    const v = emit(c, [u(ax, az), y0, u(bx, bz), y0, u(tbx, tbz), tby, u(tax, taz), tay], nx, ny, nz, Math.abs(ny) < 0.35 ? K.WALL : K.PLAIN);
    const fc = [Math.min(255, grid.cells), Math.round((grid.margin / cell) * 250), 0, Math.min(255, Math.round(y0 * 2))];
    for (let q = 0; q < 4; q++) B.face.set(fc, (v + q) * 4);
    const I = B.idx;
    let i = B.i;
    if (out) I.set([v, v + 1, v + 2, v, v + 2, v + 3], i);
    else I.set([v, v + 2, v + 1, v, v + 3, v + 2], i);
    B.i = i + 6;
    B.v = v + 4;
  }
  // the top (flat, or One World Trade's diamond; sloped on Citigroup) and, held up on columns, the soffit under it
  for (const up of [true, false]) {
    if (!up && y0 < 0.5) continue;
    const ring = [];
    for (let a = 0; a < n; a++) {
      const x = up ? top[a * 3] : pts[a * 2],
        y = up ? top[a * 3 + 1] : y0,
        z = up ? top[a * 3 + 2] : pts[a * 2 + 1],
        l = ring[ring.length - 1];
      if (!l || Math.hypot(l[0] - x, l[2] - z) > 0.05) ring.push([x, y, z]);
    }
    if (ring.length > 1 && Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][2] - ring[ring.length - 1][2]) < 0.05) ring.pop();
    if (ring.length < 3) continue;
    let nx = 0,
      ny = 0,
      nz = 0;
    for (let i = 0; i < ring.length; i++) {
      const A = ring[i],
        C = ring[(i + 1) % ring.length];
      nx += (A[1] - C[1]) * (A[2] + C[2]);
      ny += (A[2] - C[2]) * (A[0] + C[0]);
      nz += (A[0] - C[0]) * (A[1] + C[1]);
    }
    const nl = Math.hypot(nx, ny, nz) || 1,
      sg = ny >= 0 === up ? 1 / nl : -1 / nl;
    const flat = ring.every((q) => Math.abs(q[1] - ring[0][1]) < 0.05);
    const v = emit(
      ring.flat(),
      ring.flatMap((q) => [q[0], q[2]]),
      nx * sg,
      ny * sg,
      nz * sg,
      up && flat ? K.ROOF : K.PLAIN,
    );
    const faces = THREE.ShapeUtils.triangulateShape(
      ring.map((q) => new THREE.Vector2(q[0], q[2])),
      [],
    );
    for (const f of faces) B.idx.set(up ? [v + f[0], v + f[2], v + f[1]] : [v + f[0], v + f[1], v + f[2]], (B.i += 3) - 3);
    B.v = v + ring.length;
  }
}

/** Build one merged geometry for a list of prisms.  `zone(x, z)` names the neighbourhood (optional); with the
 * `city` the faces are probed for their neighbours (hidden ones are left out) and, with `detail`, the roofline and
 * ledges are modelled.  Prisms in `extras` get only those (their walls and roof are drawn elsewhere, plain: the
 * towers of the always-loaded skyline, detailed only near the camera). */
export function buildPrismGeometry(prisms, zone = null, city = null, detail = true, extras = null) {
  let est = 0;
  for (const p of prisms) {
    lookFor(p, zone);
    edgeSegments(p);
    est += p._nseg * 4 + p.n * (city && detail ? 30 : 9);
  }
  const B = new MassBuf(est);
  let minx = 1e9,
    maxx = -1e9,
    minz = 1e9,
    maxz = -1e9,
    maxy = 0;
  const K = ROOFLINE_KIND;
  for (const p of prisms) {
    const { pts, n, y0, y1, style, seed } = p;
    const L = p._look;
    const s0 = seed & 255,
      s1 = seed >> 8;
    const ccx = p.cx !== undefined ? p.cx : (p.minx + p.maxx) / 2,
      ccz = p.cz !== undefined ? p.cz : (p.minz + p.maxz) / 2;
    if (p.minx < minx) minx = p.minx;
    if (p.maxx > maxx) maxx = p.maxx;
    if (p.minz < minz) minz = p.minz;
    if (p.maxz > maxz) maxz = p.maxz;
    const cell = cellOf(p, L);
    // what the roofline does on each face
    const loft = p.top,
      P = city && detail && !loft ? parapetOf(p, L) : 0,
      corn = P > 0 && L.corn > 0,
      probe = !loft && (P > 0 || (city && !p.clutter)) ? edgeProbe(p, city) : null;
    const hidden = new Uint8Array(n),
      open = new Uint8Array(n),
      party = new Uint8Array(n),
      bottom = new Float32Array(n);
    for (let a = 0; a < n; a++) {
      bottom[a] = y0;
      if (!probe) continue;
      const lo = probe[a * 3],
        hi = probe[a * 3 + 1],
        inn = probe[a * 3 + 2];
      if (lo >= y1 - 0.3 && !p.clutter) hidden[a] = 1;
      else if (lo > y0 + 0.5) {
        // a neighbour stands against the whole face: what shows above it is a party wall (blank brick, no cornice)
        bottom[a] = Math.min(lo, y1);
        party[a] = 1;
      }
      if (P > 0 && hi < y1 - 0.4 && inn < y1 + 0.3) open[a] = 1;
    }
    const top = y1 + P,
      only = extras !== null && extras.has(p);
    if (top > maxy) maxy = top;
    // storefront cornice and belt course heights (as the facade shader works them out)
    const shopH = L.flags & 1 ? Math.max(4.2, L.floor * 1.25) : 0,
      baseQ = Math.min(255, Math.round(L.base * 5)) * 0.2,
      baseTop = Math.max(shopH, L.flags & 2 ? baseQ : 0);
    const shopEdge = new Uint8Array(n),
      beltEdge = new Uint8Array(n);
    if (city && detail && !p.clutter && !loft && style <= 5 && style !== 4) {
      for (let a = 0; a < n; a++) {
        if (hidden[a]) continue;
        const b = (a + 1) % n,
          len = Math.hypot(pts[b * 2] - pts[a * 2], pts[b * 2 + 1] - pts[a * 2 + 1]);
        if (len < 2.5) continue;
        if (shopH > 0 && bottom[a] < shopH - 1 && y1 > shopH + 2) {
          const segs = p._segs[a];
          let store = !p.spans && len >= 4;
          if (segs) for (let k = 0; k < segs.length; k += 4) if (segs[k + 2] > 0 && (segs[k + 2] < 28 || segs[k + 2] > 31)) store = true;
          if (store) shopEdge[a] = 1;
        }
        if (baseTop > shopH + 1 && L.flags & 2 && bottom[a] < baseTop - 1 && y1 > baseTop + 2) beltEdge[a] = 1;
      }
    }
    const tm = p.n > 20 ? 0 : 1; // curvy outlines keep a plain parapet (no coping lip)
    // the vertex constants of this building; vTop (ctr.z) is the roof for the walls, the cornice's own top for it
    const setV = (k, kind, vtop) => {
      const I = B.info,
        Lk = B.look,
        C = B.col,
        T = B.trim,
        Q = B.ctr;
      I[k * 4] = style;
      I[k * 4 + 1] = s0;
      I[k * 4 + 2] = s1;
      I[k * 4 + 3] = kind + 8 * (L.mat || 0) + (p.fold ? 64 : 0);
      Lk[k * 4] = L.win;
      Lk[k * 4 + 1] = Math.round(L.floor * 10);
      Lk[k * 4 + 2] = Math.min(255, Math.round(L.base * 5));
      Lk[k * 4 + 3] = L.flags;
      C[k * 4] = L.wallRGB[0];
      C[k * 4 + 1] = L.wallRGB[1];
      C[k * 4 + 2] = L.wallRGB[2];
      C[k * 4 + 3] = Math.round(cell * 20);
      T[k * 3] = L.trimRGB[0];
      T[k * 3 + 1] = L.trimRGB[1];
      T[k * 3 + 2] = L.trimRGB[2];
      Q[k * 3] = ccx;
      Q[k * 3 + 1] = ccz;
      Q[k * 3 + 2] = vtop;
    };
    // a quad from four corners in order round it, wound to face (fx, fy, fz); uv per corner
    const quad = (c, uvs, fx, fy, fz, kind, vtop) => {
      B.need(4, 6);
      const v = B.v,
        o = v * 3;
      B.pos.set(c, o);
      B.uv.set(uvs, v * 2);
      const nx = Math.round(fx * 127),
        ny = Math.round(fy * 127),
        nz = Math.round(fz * 127);
      for (let q = 0; q < 4; q++) {
        B.nrm[o + q * 3] = nx;
        B.nrm[o + q * 3 + 1] = ny;
        B.nrm[o + q * 3 + 2] = nz;
        setV(v + q, kind, vtop);
      }
      const ux = c[3] - c[0],
        uy = c[4] - c[1],
        uz = c[5] - c[2],
        wx = c[6] - c[0],
        wy = c[7] - c[1],
        wz = c[8] - c[2];
      const flip = (uy * wz - uz * wy) * fx + (uz * wx - ux * wz) * fy + (ux * wy - uy * wx) * fz < 0;
      const I = B.idx;
      let i = B.i;
      if (flip) {
        I[i++] = v;
        I[i++] = v + 2;
        I[i++] = v + 1;
        I[i++] = v;
        I[i++] = v + 3;
        I[i++] = v + 2;
      } else {
        I[i++] = v;
        I[i++] = v + 1;
        I[i++] = v + 2;
        I[i++] = v;
        I[i++] = v + 2;
        I[i++] = v + 3;
      }
      B.i = i;
      B.v = v + 4;
    };
    if (loft) {
      if (!only) loftShell(p, B, setV, cell, K);
      continue;
    }
    // the offset of an edge's ends by d along its normal, mitred where the next face carries the same feature
    const NRM = new Float32Array(n * 2);
    for (let a = 0; a < n; a++) {
      const b = (a + 1) % n,
        ex = pts[b * 2] - pts[a * 2],
        ez = pts[b * 2 + 1] - pts[a * 2 + 1],
        l = Math.hypot(ex, ez) || 1;
      NRM[a * 2] = ez / l;
      NRM[a * 2 + 1] = -ex / l;
    }
    const ends = (a, d, mask) => {
      const pr = (a + n - 1) % n,
        b = (a + 1) % n,
        nx = NRM[a * 2],
        nz = NRM[a * 2 + 1];
      const off = (i, j) => {
        const mx = NRM[i * 2],
          mz = NRM[i * 2 + 1],
          kx = NRM[j * 2],
          kz = NRM[j * 2 + 1],
          den = Math.max(0.35, 1 + mx * kx + mz * kz);
        return [(mx + kx) / den, (mz + kz) / den];
      };
      const s = mask[pr] ? off(pr, a) : [nx, nz],
        e = mask[b] ? off(a, b) : [nx, nz];
      return [pts[a * 2] + s[0] * d, pts[a * 2 + 1] + s[1] * d, pts[b * 2] + e[0] * d, pts[b * 2 + 1] + e[1] * d];
    };
    // a horizontal band along an edge: its front at offset d1 from yb to yt, its underside and top from d0 to d1
    // (part, when given, marks a cornice's front faces for the shader: v runs part..part+1 from bottom to top)
    const band = (a, mask, d0, d1, yb, yt, kind, vtop, faces, part = -1) => {
      const r0 = ends(a, d0, mask),
        r1 = ends(a, d1, mask),
        nx = NRM[a * 2],
        nz = NRM[a * 2 + 1],
        ul = a * 37;
      const len = Math.hypot(r1[2] - r1[0], r1[3] - r1[1]),
        vb = part < 0 ? yb : part,
        vt = part < 0 ? yt : part + 0.999;
      if (faces & 1)
        quad([r1[0], yb, r1[1], r1[2], yb, r1[3], r1[2], yt, r1[3], r1[0], yt, r1[1]], [ul, vb, ul + len, vb, ul + len, vt, ul, vt], nx, 0, nz, kind, vtop);
      if (faces & 2)
        quad(
          [r0[0], yb, r0[1], r0[2], yb, r0[3], r1[2], yb, r1[3], r1[0], yb, r1[1]],
          [r0[0], r0[1], r0[2], r0[3], r1[2], r1[3], r1[0], r1[1]],
          0,
          -1,
          0,
          kind,
          vtop,
        );
      if (faces & 4)
        quad(
          [r0[0], yt, r0[1], r0[2], yt, r0[3], r1[2], yt, r1[3], r1[0], yt, r1[1]],
          [r0[0], r0[1], r0[2], r0[3], r1[2], r1[3], r1[0], r1[1]],
          0,
          1,
          0,
          kind,
          vtop,
        );
    };
    // an end cap where a band stops against a face without it: the band's section, d0..d1 by yb..yt
    const cap = (a, end, d0, d1, yb, yt, kind, vtop) => {
      const b = (a + 1) % n,
        i = end ? b : a,
        x = pts[i * 2],
        z = pts[i * 2 + 1],
        nx = NRM[a * 2],
        nz = NRM[a * 2 + 1],
        tx = (pts[b * 2] - pts[a * 2]) * (end ? 1 : -1),
        tz = (pts[b * 2 + 1] - pts[a * 2 + 1]) * (end ? 1 : -1),
        tl = Math.hypot(tx, tz) || 1;
      quad(
        [x + nx * d0, yb, z + nz * d0, x + nx * d1, yb, z + nz * d1, x + nx * d1, yt, z + nz * d1, x + nx * d0, yt, z + nz * d0],
        [0, yb, d1 - d0, yb, d1 - d0, yt, 0, yt],
        tx / tl,
        0,
        tz / tl,
        kind,
        vtop,
      );
    };
    // ---- the walls: each face cut where its storefronts begin and end (one quad when it has none), from the top of
    // whatever stands against it to the top of its parapet
    for (let a = 0; a < n; a++) {
      if (hidden[a] || (only && !open[a])) continue;
      const b = (a + 1) % n;
      const ax = pts[a * 2],
        az = pts[a * 2 + 1],
        bx = pts[b * 2],
        bz = pts[b * 2 + 1];
      const ex = bx - ax,
        ez = bz - az,
        len = Math.hypot(ex, ez) || 1;
      const nx = ez / len,
        nz = -ex / len;
      // each facade's window grid is centred on it, so windows never straddle a corner; jogs too short for a window stay blank
      const grid = gridOf(a, len, cell),
        u0 = grid.u0;
      // where its fire escapes hang (the shader paints them in the distance; archparts.js models them up close)
      const esc = only ? 0 : escapeFace(p, L, a, len, bottom[a]),
        e0 = esc ? esc.n + 4 * esc.o : 0,
        e1 = esc ? esc.mask : 0,
        e2 = esc ? esc.j0 + (esc.mirror ? 128 : 0) : 0;
      // (a skyline tower near the camera only gets the strip of wall its parapet adds)
      const wb = only ? y1 : bottom[a],
        wt = open[a] ? top : y1;
      const segs = only ? [0, len, 0, 0] : p._segs[a] || [0, len, 0, 0];
      for (let k = 0; k < segs.length; k += 4) {
        const t0 = segs[k],
          t1 = segs[k + 1],
          f0 = t0 / len,
          f1 = t1 / len;
        const sx = ax + ex * f0,
          sz = az + ez * f0,
          qx = ax + ex * f1,
          qz = az + ez * f1;
        const v = B.v;
        quad([sx, wb, sz, qx, wb, qz, qx, wt, qz, sx, wt, sz], [u0 + t0, wb, u0 + t1, wb, u0 + t1, wt, u0 + t0, wt], nx, 0, nz, K.WALL, y1);
        if (e1) for (let q = 0; q < 4; q++) B.esc.set([e0, e1, e2], (v + q) * 3);
        // the face for the shader: its windows and the margin at each corner (quoins), whether it is a party wall
        // and how high the neighbour against it stands (the ghost of the building that was there)
        const fc = [Math.min(255, grid.cells), Math.round((grid.margin / cell) * 250), party[a] && !only ? 1 : 0, Math.min(255, Math.round(wb * 2))];
        for (let q = 0; q < 4; q++) B.face.set(fc, (v + q) * 4);
        // the span: how far along it each corner is (quarter metres), its width, its kind and its sign's word
        const cat = segs[k + 2];
        if (cat > 0) {
          const w4 = Math.min(255, Math.round((t1 - t0) * 4));
          for (let q = 0; q < 4; q++) {
            const sv = v + q;
            B.shop[sv * 4] = q === 1 || q === 2 ? w4 : 0;
            B.shop[sv * 4 + 1] = w4;
            B.shop[sv * 4 + 2] = cat;
            B.shop[sv * 4 + 3] = segs[k + 3];
          }
        }
      }
    }
    // ---- the roof
    if (!only) {
      const contour = [];
      for (let a = 0; a < n; a++) contour.push(v2(a).set(pts[a * 2], pts[a * 2 + 1]));
      const faces = THREE.ShapeUtils.triangulateShape(contour, []);
      B.need(n, faces.length * 3);
      const rv = B.v;
      for (let a = 0; a < n; a++) {
        const o = B.v * 3,
          t = B.v * 2;
        B.pos[o] = pts[a * 2];
        B.pos[o + 1] = y1;
        B.pos[o + 2] = pts[a * 2 + 1];
        B.uv[t] = pts[a * 2];
        B.uv[t + 1] = pts[a * 2 + 1];
        B.nrm[o] = 0;
        B.nrm[o + 1] = 127;
        B.nrm[o + 2] = 0;
        setV(B.v, K.ROOF, y1);
        B.v++;
      }
      for (const fc of faces) {
        B.idx[B.i++] = rv + fc[0];
        B.idx[B.i++] = rv + fc[2];
        B.idx[B.i++] = rv + fc[1];
      }
    }
    // ---- the roofline: a cornice on its stepped profile, or a parapet with a coping, round every open face
    const topLine = (p._top = new Float32Array(n * 5)); // per face: the outline's ends and height, for the ink lines
    for (let a = 0; a < n; a++) {
      const b = (a + 1) % n;
      topLine.set([pts[a * 2], pts[a * 2 + 1], pts[b * 2], pts[b * 2 + 1], y1], a * 5);
    }
    if (P > 0) {
      const pr = (a) => (a + n - 1) % n,
        nx_ = (a) => (a + 1) % n,
        IN = -0.3;
      // the inside face of the parapet, facing the roof
      const inner = (a, d) => {
        const r = ends(a, d, open),
          len = Math.hypot(r[2] - r[0], r[3] - r[1]),
          ul = a * 37;
        quad(
          [r[0], y1, r[1], r[2], y1, r[3], r[2], top, r[3], r[0], top, r[1]],
          [ul, y1, ul + len, y1, ul + len, top, ul, top],
          -NRM[a * 2],
          0,
          -NRM[a * 2 + 1],
          K.PLAIN,
          top,
        );
      };
      // the cornice runs along the fronts; a party wall rising past a lower neighbour ends in a plain coping
      const cMask = open.map((o, a) => (corn && o && !party[a] ? 1 : 0)),
        pMask = open.map((o, a) => (o && !cMask[a] ? 1 : 0));
      for (let a = 0; a < n; a++) {
        if (!open[a]) continue;
        if (cMask[a]) {
          const d = L.corn,
            ch = L.cornH,
            d1 = d * 0.32,
            yb = top - ch,
            ys = top - ch * 0.6;
          band(a, cMask, 0, d1, yb, ys, K.CORNICE, top, 3, 1); // the bed moulding and its underside
          band(a, cMask, d1, d, ys, top, K.CORNICE, top, 3, 3); // the corona over its soffit
          band(a, cMask, IN, d, top, top, K.CAP, top, 4); // the top, back to the parapet behind it
          inner(a, IN);
          for (const end of [0, 1]) {
            const nb = end ? nx_(a) : pr(a);
            if (!open[nb]) cap(a, end, IN, 0, y1, top, K.PLAIN, top);
            if (!cMask[nb]) cap(a, end, 0, d, yb, top, K.CORNICE, top);
          }
          const o = ends(a, d, cMask);
          topLine.set([o[0], o[1], o[2], o[3], top], a * 5);
        } else {
          const lip = 0.06 * tm;
          if (tm) band(a, pMask, 0, lip, top - 0.14, top, K.TRIM, top, 3);
          band(a, pMask, IN, lip, top, top, K.CAP, top, 4);
          inner(a, IN);
          for (const end of [0, 1]) if (!open[end ? nx_(a) : pr(a)]) cap(a, end, IN, lip, y1, top, K.PLAIN, top);
          const o = ends(a, lip, pMask);
          topLine.set([o[0], o[1], o[2], o[3], top], a * 5);
        }
      }
    }
    // ---- the storefront cornice over the shops and the belt course over a stone base
    for (const [mask, yb, yt, d] of [
      [shopEdge, shopH - 0.12, shopH + 0.16, 0.24],
      [beltEdge, baseTop - 0.08, baseTop + 0.2, 0.12],
    ]) {
      for (let a = 0; a < n; a++) {
        if (!mask[a]) continue;
        band(a, mask, 0, d, yb, yt, K.TRIM, y1, 7);
        if (!mask[(a + n - 1) % n]) cap(a, 0, 0, d, yb, yt, K.TRIM, y1);
        if (!mask[(a + 1) % n]) cap(a, 1, 0, d, yb, yt, K.TRIM, y1);
      }
    }
  }
  const nv = B.v;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(B.pos.slice(0, nv * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(B.uv.slice(0, nv * 2), 2));
  g.setAttribute('normal', new THREE.BufferAttribute(B.nrm.slice(0, nv * 3), 3, true));
  g.setAttribute('aInfo', new THREE.BufferAttribute(B.info.slice(0, nv * 4), 4, false));
  g.setAttribute('aCenter', new THREE.BufferAttribute(B.ctr.slice(0, nv * 3), 3));
  g.setAttribute('aLook', new THREE.BufferAttribute(B.look.slice(0, nv * 4), 4, false));
  g.setAttribute('aCol', new THREE.BufferAttribute(B.col.slice(0, nv * 4), 4, true));
  g.setAttribute('aTrim', new THREE.BufferAttribute(B.trim.slice(0, nv * 3), 3, true));
  g.setAttribute('aShop', new THREE.BufferAttribute(B.shop.slice(0, nv * 4), 4, false));
  g.setAttribute('aEsc', new THREE.BufferAttribute(B.esc.slice(0, nv * 3), 3, false));
  g.setAttribute('aFace', new THREE.BufferAttribute(B.face.slice(0, nv * 4), 4, false));
  const idx = nv > 65535 ? B.idx.slice(0, B.i) : Uint16Array.from(B.idx.subarray(0, B.i));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const cx = (minx + maxx) / 2,
    cz = (minz + maxz) / 2;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, maxy / 2, cz), Math.hypot(maxx - minx, maxy, maxz - minz) / 2 + 1);
  return g;
}

const _rect = (x, z, w, d, y0, y1, style, seed) => ({
  clutter: true,
  pts: Float32Array.from([x - w, z - d, x + w, z - d, x + w, z + d, x - w, z + d]),
  n: 4,
  y0,
  y1,
  style,
  seed,
  minx: x - w,
  maxx: x + w,
  minz: z - d,
  maxz: z + d,
});
/** A box turned to angle `ang` (radians, about y): half sizes w along the angle, d across it. */
function _rrect(x, z, w, d, ang, y0, y1, style, seed) {
  const c = Math.cos(ang),
    s = Math.sin(ang),
    pts = new Float32Array(8);
  [
    [-w, -d],
    [w, -d],
    [w, d],
    [-w, d],
  ].forEach(([a, b], i) => {
    pts[i * 2] = x + a * c - b * s;
    pts[i * 2 + 1] = z + a * s + b * c;
  });
  const r = Math.hypot(w, d);
  return { clutter: true, pts, n: 4, y0, y1, style, seed, minx: x - r, maxx: x + r, minz: z - r, maxz: z + r, cx: x, cz: z };
}
function _oct(x, z, r, y0, y1, style, seed) {
  const pts = new Float32Array(16);
  for (let i = 0; i < 8; i++) {
    pts[i * 2] = x + Math.cos(i * 0.7854 + 0.39) * r;
    pts[i * 2 + 1] = z + Math.sin(i * 0.7854 + 0.39) * r;
  }
  return { clutter: true, pts, n: 8, y0, y1, style, seed, minx: x - r, maxx: x + r, minz: z - r, maxz: z + r };
}
/**
 * Decorative rooftop furniture for a tile: stair bulkheads, the wooden water tanks
 * that define the New York roofscape, air-handling units, skylights and masts.
 * Deterministic per building, and each thing stands wholly on its own building's roof, back from the parapet, clear of
 * anything taller over it and of the other things up there (RoofSpace in roofspace.js), the cooling towers the survey
 * puts there included.  Given a `tanks` list, the water tanks go into it as (x, z, roof height, seed) for
 * src/world/roofs.js to draw modelled, instead of as prisms.
 * Given a `parts` list, the bulkheads, plant and skylights go into it too (as ROOF_PART kind, x, z, roof height,
 * angle, width, height, depth, seed and the building's prism id) for src/world/archparts.js to model near the camera: their boxes stay for the
 * distance and fold away within its reach; and the chimney stacks and vent pipes, which only it draws, go in as well.
 * The list carries each roof's space (`parts.spaces`, by prism id), so what archparts.js adds keeps clear of it all.
 */
export const ROOF_PART = { bulkhead: 0, hvac: 1, skylight: 2, chimney: 3, vent: 4 };
// the modelled parts' footprints (arch_kit.py), per unit of the stand-in box's width (local x) and depth (local z): the
// detailed ones run a little past it (a bulkhead's door hood, a chimney's cap); a vent pipe is as modelled, in metres
const PART_FOOT = [
  [-0.5, 0.5, -0.5, 0.63],
  [-0.5, 0.5, -0.52, 0.52],
  [-0.5, 0.5, -0.5, 0.5],
  [-0.58, 0.58, -0.62, 0.62],
  [-0.6, 0.6, -0.4, 0.4],
];
const TANK_R = 1.95; // a water tower's half width on its roof (roof_kit.py's 1.87 m at the largest it is drawn, roofs.js)
const ROOF_M = 0.5; // how far the plant stands in from the roof's edges (a parapet's inner face is 0.3 m in)
export function roofClutter(prisms, city, tanks = null, parts = null) {
  const out = [];
  let pid = 0;
  const add = (kind, x, z, y, ang, w, h, d, s) => parts && parts.push(kind, x, z, y, ang, w, h, d, s, pid);
  const spaces = parts ? (parts.spaces ||= new Map()) : null;
  for (const p of prisms) {
    pid = p.id === undefined ? -1 : p.id;
    if (p.style > 3 || p.y0 > 0 || p.top) continue;
    const w = p.maxx - p.minx,
      d = p.maxz - p.minz,
      y = p.y1,
      s = p.seed,
      low = parts && y < 30 && y > 6 && w > 4 && d > 4,
      plant = !(p.y1 < 10 || p.y1 > 170 || w < 8 || d < 8);
    if (!low && !plant) continue;
    let r = s * 9301 + 49297;
    const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
    const R = new RoofSpace(p, city);
    if (city.roofPlant) city.roofPlant.takeOn(p, R);
    if (spaces) spaces.set(pid, R);
    // everything on a roof lines up with the building: the way its longest wall runs
    const yaw = R.yaw,
      ang = -yaw;
    const fit = (kind, w2, d2, tries) => {
      const f = PART_FOOT[kind];
      return R.spot(rnd, yaw, f[0] * w2, f[1] * w2, f[2] * d2, f[3] * d2, ROOF_M, tries);
    };
    // a piece of plant with its stand-in box for the distance
    const box = (kind, hw, hd, h, style, k, tries = 10) => {
      const c = fit(kind, hw * 2, hd * 2, tries);
      if (!c) return;
      const b = _rrect(c.x, c.z, hw, hd, ang, y, y + h, style, s + k);
      if (parts) {
        b.fold = true;
        add(kind, c.x, c.z, y, ang, hw * 2, h, hd * 2, s + k);
      }
      out.push(b);
    };
    if (plant) {
      // stair bulkhead
      box(ROOF_PART.bulkhead, 1.3, 1.7, 2.8, 7, 0);
      // cedar water tank on a steel stand: pre-war and mid-century roofs
      // (where the lot data is known: on every building of six storeys or more from before 1990, two on a big roof)
      const tankN = p.spans ? (p.feat & D.TANK && y < 130 ? (w * d > 1400 ? 2 : 1) : 0) : p.style <= 1 && y > 17 && y < 90 && s % 5 < 3 ? 1 : 0;
      for (let k = 0; k < tankN; k++) {
        const t = R.spot(rnd, yaw, -TANK_R, TANK_R, -TANK_R, TANK_R, ROOF_M, 10);
        if (t && tanks) tanks.push(t.x, t.z, y, s + k);
        else if (t) {
          out.push(_rect(t.x, t.z, 1.25, 1.25, y, y + 3.0, 4, s));
          out.push(_oct(t.x, t.z, 1.75, y + 3.0, y + 6.4, 6, s));
          out.push(_oct(t.x, t.z, 1.15, y + 6.4, y + 7.0, 6, s));
        }
      }
    }
    // chimney stacks along the party walls of the old walk-ups and row houses, a vent pipe or two on any low roof
    // (only modelled, near the camera: under a metre or two across, they need no stand-in in the distance)
    const old = low && ((p.year && p.year < 1935) || (!p.year && p.style <= 1));
    if (old && rnd() < 0.7) {
      // the walls a neighbour stands against, no taller than this roof: flush to it, or in behind the parapet where
      // the neighbour is lower
      const probe = edgeProbe(p, city),
        walls = [];
      for (let a = 0; a < p.n; a++) {
        const b = (a + 1) % p.n;
        if (Math.hypot(p.pts[b * 2] - p.pts[a * 2], p.pts[b * 2 + 1] - p.pts[a * 2 + 1]) < 2.5) continue;
        if (probe[a * 3] > p.y0 + 3 && probe[a * 3 + 1] <= y + 0.3) walls.push(a);
      }
      for (let k = 0, nC = rnd() < 0.4 ? 2 : 1; k < nC; k++) {
        const cw = 0.9 + rnd() * 0.5,
          ch = 1.4 + rnd() * 1.2,
          cd = 0.6 + rnd() * 0.25,
          f = PART_FOOT[ROOF_PART.chimney],
          a = walls.length ? walls[Math.floor(rnd() * walls.length)] : -1;
        let c = null;
        if (a >= 0) c = R.against(rnd, a, f[0] * cw, f[1] * cw, f[2] * cd, f[3] * cd, probe[a * 3 + 1] < y - 0.4 ? 0.42 : 0.06);
        else {
          const q = fit(ROOF_PART.chimney, cw, cd, 6);
          if (q) c = { x: q.x, z: q.z, yaw };
        }
        if (c) add(ROOF_PART.chimney, c.x, c.z, y, -c.yaw, cw, ch, cd, s + k);
      }
    }
    if (plant) {
      // air-handling units, more of them on bigger roofs
      const units = Math.min(4, Math.floor((w * d) / 260));
      for (let k = 0; k < units; k++) box(ROOF_PART.hvac, 0.9 + rnd() * 0.6, 0.7 + rnd() * 0.4, 1.0 + rnd() * 0.5, 7, 1 + k);
      // skylights on older roofs
      if (p.style <= 1 && rnd() < 0.5) box(ROOF_PART.skylight, 1.3, 0.8, 0.45, 8, 9);
      // a mast on taller buildings
      if (y > 55 && rnd() < 0.45) {
        const m = R.spot(rnd, yaw, -0.12, 0.12, -0.12, 0.12, ROOF_M, 6);
        if (m) out.push(_rect(m.x, m.z, 0.12, 0.12, y, y + 5 + rnd() * 6, 4, s));
      }
    }
    if (low)
      for (let k = 0, nV = 1 + Math.floor(rnd() * 2.4); k < nV; k++) {
        const vy = yaw - rnd() * 6.28,
          v = R.spot(rnd, vy, -0.6, 0.6, -0.4, 0.4, ROOF_M, 6);
        if (v) add(ROOF_PART.vent, v.x, v.z, y, -vy, 1, 0.8 + rnd() * 0.9, 1, s + 7 + k);
      }
  }
  return out;
}

export class CityRenderer {
  constructor(city, scene, env, zone = null) {
    this.city = city;
    this.scene = scene;
    this.zone = zone;
    this.material = makeBuildingMaterial(env);
    this.lineMaterial = makeLineMaterial(env);
    this.group = new THREE.Group();
    this.group.name = 'city';
    scene.add(this.group);
    this.live = new Map(); // key -> mesh
    this.queue = [];
    this.radius = 1300;
    // tiles this close are built with their rooflines modelled (parapets, cornices, ledges); further out, where those
    // are under a pixel, as plain boxes, and rebuilt as the camera comes and goes (a little slack against flicker)
    this.detailR = 430;
    this.detailSlack = 140;
    this._lastTx = 1e9;
    this._lastTz = 1e9;
    this._buildSkyline();
    this.far = new FarCity(city, scene, env, zone); // the low city past the tiles, as plain boxes
  }

  _buildSkyline() {
    const CH = 1024;
    const buckets = new Map();
    for (const p of this.city.prisms) {
      if (p.y1 <= TALL) continue;
      const k = Math.floor(p.cx / CH) + ',' + Math.floor(p.cz / CH);
      let b = buckets.get(k);
      if (!b) buckets.set(k, (b = []));
      b.push(p);
    }
    // plain: the towers' rooflines are added by the tiles near the camera (update)
    for (const list of buckets.values()) this.group.add(this._mesh(list, false));
  }

  /** Building mesh for a list of prisms, with its ink linework as a child. */
  _mesh(list, detail = true, extras = null) {
    const geo = buildPrismGeometry(list, this.zone, this.city, detail, extras);
    const m = new THREE.Mesh(geo, this.material);
    m.matrixAutoUpdate = false;
    m.layers.enable(CASTER_LAYER); // walls cast into the sun's shadow map (the ink lines do not)
    const lg = buildLineGeometry(list, extras);
    lg.boundingSphere = geo.boundingSphere;
    const lines = new THREE.Mesh(lg, this.lineMaterial);
    lines.matrixAutoUpdate = false;
    m.add(lines);
    m.userData.lines = lines;
    return m;
  }

  /** Call every frame with the focus position; builds `budget` tiles (up to four times that when they come cheap). */
  update(x, z, budget = 1) {
    // linework has thinned to nothing in the far haze layers, so far chunks skip its draw call
    for (const m of this.group.children) {
      const l = m.userData && m.userData.lines;
      if (l) {
        const b = m.geometry.boundingSphere;
        l.visible = Math.hypot(b.center.x - x, b.center.z - z) - b.radius < 2300;
      }
    }
    const ts = this.city.tileSize;
    const tx = Math.floor(x / ts),
      tz = Math.floor(z / ts);
    if (tx !== this._lastTx || tz !== this._lastTz) {
      this._lastTx = tx;
      this._lastTz = tz;
      const R = Math.ceil(this.radius / ts);
      const want = [];
      for (let a = -R; a <= R; a++)
        for (let b = -R; b <= R; b++) {
          const d = Math.hypot(a, b) * ts;
          if (d > this.radius) continue;
          const key = tx + a + ',' + (tz + b);
          if (!this.city.tiles.has(key)) continue;
          const m = this.live.get(key);
          if (!m) want.push({ key, d });
          else if (m.userData.detail !== undefined) {
            // a built tile whose level of detail no longer fits its distance is rebuilt in place
            const near = d < this.detailR,
              far = d > this.detailR + this.detailSlack;
            if ((near && !m.userData.detail) || (far && m.userData.detail)) want.push({ key, d, rebuild: true });
          }
        }
      want.sort((p, q) => p.d - q.d);
      this.queue = want;
      // drop far tiles
      const drop = this.radius + ts * 2;
      for (const [key, mesh] of this.live) {
        const t = mesh.userData;
        if (Math.hypot((t.tx + 0.5) * ts - x, (t.tz + 0.5) * ts - z) > drop) {
          this.group.remove(mesh);
          mesh.geometry.dispose();
          for (const c of mesh.children || []) c.geometry.dispose();
          this.live.delete(key);
        }
      }
    }
    // at least `budget` tiles, then more while the frame still has a couple of milliseconds to spare
    let built = 0;
    const t0 = performance.now();
    while (this.queue.length && (built < budget || (built < budget * 4 && performance.now() - t0 < 2.5))) {
      const { key, d, rebuild } = this.queue.shift();
      const old = this.live.get(key);
      if (old && !rebuild) continue;
      const tile = this.city.tiles.get(key);
      const low = tile.prisms.filter((p) => p.y1 <= TALL),
        tall = tile.prisms.filter((p) => p.y1 > TALL);
      if (!low.length && !tall.length) {
        this.live.set(key, Object.assign(new THREE.Object3D(), { userData: tile, geometry: { dispose() {} } }));
        continue;
      }
      const detail = d < this.detailR + (rebuild && old && old.userData.detail ? this.detailSlack : 0);
      tile.tanks = [];
      tile.roof = [];
      const list = low.concat(roofClutter(low, this.city, tile.tanks, tile.roof));
      const mesh = this._mesh(detail ? list.concat(tall) : list, detail, detail ? new Set(tall) : null);
      tile.detail = detail;
      mesh.userData = tile;
      if (old) {
        this.group.remove(old);
        old.geometry.dispose();
        for (const c of old.children || []) c.geometry.dispose();
      }
      this.group.add(mesh);
      this.live.set(key, mesh);
      built++;
    }
    this.far.update(x, z, this.live, budget > 4 ? 99 : 1);
    return this.queue.length;
  }

  /** Synchronously build everything around a point (used behind loading screens). */
  warm(x, z, radius = this.radius) {
    const full = this.radius;
    this.radius = radius;
    this._lastTx = 1e9;
    let guard = 0;
    while (this.update(x, z, 8) > 0 && guard++ < 200);
    this.radius = full;
    this._lastTx = 1e9; // the next frame queues the rest of the full radius to stream in
  }
}
