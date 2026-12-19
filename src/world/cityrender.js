// Turns building prisms into merged meshes.  Tall buildings (the skyline) are
// built once in big chunks and are always visible; everything else streams in
// around the player one 256 m tile at a time.
//
// The look is a screen print: every face is one of three flat inks (sunlit,
// glancing, shadow), and each building takes a single haze step from its
// distance, so the skyline reads as stacked paper layers.
import * as THREE from 'three';
import { TALL } from './citydata.js';
import { INK_GLSL } from './sky.js';
import { SIGNS_GLSL, WORDS_GLSL, WORD_W, WORD_H } from './signs.js';
import { makeLineMaterial, buildLineGeometry } from './inklines.js';
import { lookFor, D } from './buildinglook.js';
import { CASTER_LAYER } from './shadows.js';

const VERT = /* glsl */ `
attribute vec4 aInfo; attribute vec3 aCenter; attribute vec4 aLook; attribute vec4 aCol; attribute vec3 aTrim; attribute vec4 aShop;
uniform float uFogDensity;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec4 vInfo; varying float vHaze;
varying vec3 vCol; varying vec3 vTrim; varying vec4 vLook; varying float vCell; varying float vTop; varying vec4 vShop;
void main(){
  vUv = uv; vN = normal; vInfo = aInfo; vLook = aLook; vShop = aShop;
  // materials arrive as sRGB bytes; the print works in linear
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
varying vec3 vCol; varying vec3 vTrim; varying vec4 vLook; varying float vCell; varying float vTop; varying vec4 vShop;
${INK_GLSL}
${SIGNS_GLSL}
${WORDS_GLSL}
float bit(float v, float b){ return mod(floor(v / b + .001), 2.0); }
// a real material, graded into the print: the light band sets the value, the print's inks set the mood
vec3 grade(vec3 alb, float band){
  vec3 inkc = band > 1.5 ? uLit : band > .5 ? uHalf : uShade;
  float lv = band > 1.5 ? 1.0 : band > .5 ? .84 : .68;
  // neutral materials (concrete, white brick, stone) take more of the print's colour, so the mood survives
  float sat = max(alb.r, max(alb.g, alb.b)) - min(alb.r, min(alb.g, alb.b));
  float k = (band > 1.5 ? .40 : band > .5 ? .50 : .60) + .3 * uNight + .16 * (1.0 - smoothstep(.05, .3, sat));
  return mix(alb * lv, inkc, clamp(k, 0.0, .9));
}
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
  vec3 night = c * lamp * (1.25 - .55 * deep) * (t == ty && d.y > 0.0 ? 1.25 : 1.0);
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
      vec3 cloth = g < .3 ? vec3(.15, .15, .2) : g < .5 ? vec3(.85, .82, .76) : g < .7 ? vec3(.6, .2, .25) : g < .85 ? vec3(.3, .45, .6) : vec3(.75, .6, .4);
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
  float style = floor(vInfo.x + .5), kw = floor(vInfo.w + .5), kind = mod(kw, 4.0), mat = floor(kw / 4.0 + .01);
  float seed = (floor(vInfo.y + .5) + floor(vInfo.z + .5) * 256.0) / 65535.0;
  float s2 = fract(seed * 37.73), s3 = fract(seed * 91.17);
  float ws = floor(vLook.x + .5), floorH = max(2.4, floor(vLook.y + .5) / 10.0), baseH = floor(vLook.z + .5) * .2, flags = floor(vLook.w + .5);
  vec3 N = normalize(vN);
  float haze = layered(vHaze);
  float detail = 1.0 - smoothstep(.12, .55, vHaze);      // far layers print as plain silhouettes
  float ndl = dot(N, uSunDir);
  float band = N.y > .5 ? 2.0 : N.y < -.5 ? 0.0 : ndl > .42 ? 2.0 : ndl > -.05 ? 1.0 : 0.0;
  // a cast shadow from the buildings around drops a sunlit face into the shade ink (and its hatching)
  float sunL = band > .5 && detail > 0.0 ? sunLight(vW, N) : 1.0;
  float castSh = 1.0 - step(.5, sunL);
  if (castSh > .5) band = 0.0;
  vec3 col;
  if (kind > 2.5) {
    // the top of a cornice: a pale stone cap that crisps the roof edge
    col = mix(grade(vTrim, 2.0), uLow, .18);
  } else if (kind > 1.5) {
    // the cornice band: a projecting stone or pressed-metal ledge with a cap, a row of dentils and a shadow line under it
    col = grade(vTrim, band);
    float fromTop = vTop - vW.y;
    float dent = step(.5, fract(vUv.x / .45)) * step(.3, fromTop) * step(fromTop, .55) * detail;
    col = mix(col, mix(col, uDeep, .45), dent * .8);
    col = mix(col, mix(col, uLow, .35), step(fromTop, .14));
  } else if (kind > .5) {
    // roofs: tar, silver coating, gravel, the odd green roof or brick pavers
    float rt = fract(seed * 13.17);
    vec3 roofC = rt < .34 ? mix(uDeep, uShade, .55) : rt < .62 ? mix(uLow, uLit, .35) : rt < .84 ? mix(mix(uLit, uLow, .4), uHalf, .25) : rt < .93 ? mix(uParkLit, uPark, .35) : mix(uHalf, vec3(.55, .25, .17), .28);
    col = roofC;
    if (style > 5.5) col = style < 6.5 ? grade(vCol, 1.0) : grade(vCol, 2.0);
    if (style > 3.5 && style < 4.5) col = mix(grade(vCol, 2.0), uDisc, .25);
    if (style < 3.5) {
      float ang = s2 * 1.5708;
      vec2 r = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * vUv;
      float per = 5.0 + s3 * 4.0;
      float fw = fwidth(r.x / per);
      float near = 1.0 - smoothstep(.04, .3, fw);
      float seam = 1.0 - smoothstep(.0, fw * 1.5 + .004, abs(fract(r.x / per) - .5) - .484);
      float cross_ = 1.0 - smoothstep(.0, fw * 1.5 + .004, abs(fract(r.y / (per * 1.7)) - .5) - .49);
      col = mix(col, mix(col, uDeep, .3), max(seam, cross_ * step(.5, fract(floor(r.x / per) * .5))) * near * .7);
      vec2 gg = vUv / .55; vec2 gid = floor(gg);
      float gd = length(fract(gg) - .5 - (vec2(hash(gid), hash(gid + 5.0)) - .5) * .5);
      float gnear = 1.0 - smoothstep(.02, .09, fwidth(gg.x));
      col = mix(col, mix(col, uDeep, .25), (1.0 - smoothstep(.07, .1, gd)) * step(.5, hash(gid + seed)) * gnear * .5);
    }
  } else {
    vec3 tone = grade(vCol, band);
    vec3 trim = grade(vTrim, band);
    vec3 under = band > 1.5 ? uHalf : band > .5 ? uShade : uDeep;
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
      float lod = smoothstep(.08, .36, max(fw.x, fw.y));
      vec2 aa = fw * .75 + .001;
      vec4 r = ws < .5 ? vec4(.30, .70, .20, .80) : ws < 1.5 ? vec4(.12, .44, .20, .80) : ws < 2.5 ? vec4(.12, .88, .12, .86)
             : ws < 3.5 ? vec4(0.0, 1.0, .40, .88) : ws < 4.5 ? vec4(0.0, 1.0, 0.0, 1.0) : ws < 5.5 ? vec4(.22, .78, .26, .74)
             : ws < 6.5 ? vec4(.27, .73, .16, .84) : vec4(.24, .76, .1, .9);
      vec2 fx = f;
      if (ws > .5 && ws < 1.5) fx.x = f.x < .5 ? f.x : 1.0 - f.x;           // paired windows mirror about the cell centre
      float win = rect(fx, r, aa);
      // arched heads on cast-iron lofts
      if (ws > 1.5 && ws < 2.5 && bit(flags, 16.0) > .5) {
        float ah = .18, cx0 = (r.x + r.y) * .5, rw = (r.y - r.x) * .5;
        vec2 q = vec2((fx.x - cx0) / rw, (fx.y - (r.w - ah)) / (ah * cw / floorH * 1.4));
        win *= fx.y < r.w - ah ? 1.0 : step(length(vec2(q.x, max(q.y, 0.0) * 1.0)), 1.0);
      }
      // window frames and sills in the trim colour
      float frame = rect(fx, r + vec4(-.06, .06, -.05, .04), aa) - win;
      float sill = rect(fx, vec4(r.x - .07, r.y + .07, r.z - .07, r.z - .015), aa);
      if (ws > 2.5 && ws < 4.5) { frame = 0.0; sill = 0.0; }
      // curtain wall and ribbon glazing: mullions and spandrels instead of punched openings
      float mull = 0.0, spand = 0.0;
      if (ws > 2.5 && ws < 4.5) {
        mull = 1.0 - smoothstep(.0, aa.x * 2.0 + .02, min(f.x, 1.0 - f.x) - .02);
        spand = ws > 3.5 ? step(f.y, .16) : 1.0 - win;
      }
      // office fins: deep vertical piers that catch the light
      float fin = 0.0;
      if (ws > 6.5) { fin = 1.0 - smoothstep(.0, aa.x * 2.0 + .01, min(f.x, 1.0 - f.x) - .11); win *= 1.0 - fin; }
      float cover = max(0.0, (r.y - r.x) * (r.w - r.z));
      win = mix(win, ws > 3.5 && ws < 4.5 ? .85 : cover * (ws > .5 && ws < 1.5 ? 2.0 : 1.0), lod);
      float above = step(0.0, gy) * step(y, vTop - .3);
      win *= above; frame *= above * (1.0 - lod); sill *= above * (1.0 - lod);
      float hsh = hash(id + seed * 71.0), h2 = hash(id * 1.7 + seed * 13.0);
      // after dark: runs of lit rooms along a floor, some buildings mostly awake and some mostly asleep
      float litP = uNight * mix(.13, .24, step(3.5, ws) * step(ws, 4.5));
      float awake = .3 + 1.4 * s3;
      float runW = 2.0 + floor(s2 * 4.0);
      float run = hash(vec2(floor(id.x / runW), id.y) + seed * 13.0);
      float lit = mix(step(1.0 - litP * awake * 1.35, run) * step(.2, hsh), litP * awake, lod);
      vec3 lamp = mix(uAccent, uDisc, step(.9, hsh) * .7);
      // the glass: a room behind every window (one room spans several panes of a curtain wall), with the
      // city reflected over it, more of it the flatter the glass is seen; looking up it holds the sky,
      // looking down the street and the buildings opposite
      vec3 T = vec3(-N.z, 0.0, N.x);
      vec3 V = normalize(vW - cameraPosition);
      vec3 vt = vec3(dot(V, T), V.y, max(-dot(V, N), .04));
      float curtainW = step(2.5, ws) * step(ws, 4.5);
      float roomW = cw * mix(1.0, 3.0, curtainW);
      vec2 rid = vec2(floor(u / roomW), id.y);
      float rh = hash(rid + seed * 41.0);
      float litR = curtainW > .5 ? step(1.0 - litP * awake * 1.35, hash(vec2(floor(rid.x / runW), rid.y) + seed * 13.0)) : lit;
      vec2 cp = vec2(u - rid.x * roomW, gy - id.y * floorH);
      vec3 inside = roomAt(cp, vec2(roomW, floorH), vt, rh, litR * (1.0 - lod), mix(vCol, tone, .5), lamp, under);
      vec3 sky = mix(mix(uMid, uLow, .35), uZen, smoothstep(.05, .7, V.y));
      vec3 refl = mix(mix(under, uHaze, .35), sky, smoothstep(-.1, .14, V.y));
      refl = mix(refl, mix(uStreet, uDeep, .3), smoothstep(-.12, -.55, V.y));
      float streak = step(.5, fract((u * .07 + y * .035) + s2));
      refl = mix(refl, mix(uLow, uDisc, .5), streak * .35 * (1.0 - uNight));
      refl = mix(refl, mix(uDeep, under, .3), uNight * .7);
      float fres = mix(.14 + .7 * pow(1.0 - vt.z, 3.0), .3, lod) * (1.0 - .55 * litR);
      vec3 glass = mix(mix(uDeep, under, .45), sky, .22 + .2 * streak);                    // the far, flat version
      if (curtainW > .5) {
        // a glass tower is its own colour: its tint over the room and the reflection
        inside *= mix(vec3(1.0), vCol * 1.6 + .1, .55);
        refl = mix(refl, tone, .35);
        glass = mix(tone, sky, .25 + .25 * step(.55, fract(u * .045 + y * .02 + s3)));
      }
      glass = mix(mix(inside, refl, fres), glass, lod);
      if (ws > 3.5 && ws < 4.5) glass = mix(glass, mix(tone, uDeep, .35), spand * .9);
      // curtains drawn to the sides, blinds half down and the odd window unit: a lived-in facade
      float curt = step(h2, .45) * step(ws, 2.5) * step(ws, 6.5) * (1.0 - lod);
      float side = min(fx.x - r.x, r.y - fx.x) / max(r.y - r.x, .01);
      vec3 curtC = mix(vec3(.75, .2, .22), mix(vec3(.9, .78, .45), vec3(.25, .45, .5), step(.5, fract(h2 * 7.1))), step(.25, fract(h2 * 3.7)));
      curtC = mix(mix(curtC, under, .35), curtC * lamp * 1.2, lit);
      glass = mix(glass, curtC * (.85 + .15 * step(.5, fract(fx.x * 40.0))), curt * step(side, .17 + .06 * hsh));
      float blinds = step(h2, .26) * step(r.z + (r.w - r.z) * .55, fx.y) * step(ws, 2.5);
      glass = mix(glass, mix(uLow, tone, .45) * mix(1.0, 1.6, lit), blinds * .75);
      // the reveal: the head and the side away from the sun throw a sliver of shadow on the glass
      float rv = (1.0 - lod) * step(.5, band) * step(ws, 2.5);
      float headSh = step(r.w - .09 * 3.3 / floorH, fx.y);
      float sideSh = dot(uSunDir, T) > 0.0 ? step(r.y - .07 * 2.6 / cw, fx.x) : step(fx.x, r.x + .07 * 2.6 / cw);
      glass = mix(glass, mix(glass, uDeep, .55), max(headSh, sideSh) * rv * (1.0 - lit * .7));
      float ac = bit(flags, 8.0) * step(hsh, .13) * rect(fx, vec4(r.x + (r.y - r.x) * .18, r.y - (r.y - r.x) * .18, r.z + .01, r.z + (r.w - r.z) * .26), aa);
      // on glass towers a lit floor is a strip of ceiling light, not a whole pane of glass
      if (ws > 2.5 && ws < 4.5) lit *= mix(step(.62, f.y) * step(f.y, .9), .3, lod);
      col = mix(col, trim, (frame + sill) * detail * .9);
      // the sill throws a short shadow down the wall
      float sillSh = rect(fx, vec4(r.x - .07, r.y + .07, r.z - .07 - .1 * 3.3 / floorH, r.z - .07), aa) * above * (1.0 - lod) * step(.5, band);
      col = mix(col, mix(col, uDeep, .35), sillSh * detail);
      col = mix(col, mix(trim, tone, .3), fin * detail);
      col = mix(col, glass, win * detail);
      col = mix(col, mix(glass, trim, .5), mull * above * detail * (1.0 - lod) * .9);
      // far off, a lit window is a dab of lamp colour; near, the lit room itself carries the light
      col = mix(col, lamp, win * lit * (1.0 - blinds * .4) * mix(1.0, .55, haze) * max(lod, 1.0 - detail));
      col = mix(col, mix(uLow, trim, .4), ac * above * detail * (1.0 - lod));
      col = mix(col, uDeep, ac * above * detail * (1.0 - lod) * step(.5, fract(fx.y * 60.0)) * .35);
      // an inked edge round every frame, the way the window would be drawn
      float edge = rect(fx, r + vec4(-.062, .062, -.052, .042), aa) - rect(fx, r + vec4(-.05, .05, -.04, .03), aa);
      col = mix(col, uDeep * .7, clamp(edge, 0.0, 1.0) * above * detail * (1.0 - lod) * .65 * step(ws, 2.5) * uPrint);
      // fire escapes: black iron platforms, railings and zig-zag stairs down the brick
      if (bit(flags, 4.0) > .5) {
        float k = floor(u / 12.0), lx = (u - k * 12.0 - 3.6) / 4.6;
        float fy = (y - baseTop) / floorH, fl = floor(fy), ff = fract(fy);
        if (hash(vec2(k, seed * 31.0)) < .6 && lx > 0.0 && lx < 1.0 && fy > 1.0 && y < vTop - floorH * .8) {
          vec2 e = vec2(fwidth(u), fwidth(y)) * 1.2 + .001;
          float plat = step(ff * floorH, .14);
          float rail = smoothstep(e.y, 0.0, abs(ff * floorH - .95) - .03);
          float bal = step(ff * floorH, .95) * smoothstep(e.x, 0.0, abs(fract(lx * 4.6 / .32) - .5) * .32 - .015);
          float sx = mod(fl, 2.0) < .5 ? lx : 1.0 - lx;
          float stair = smoothstep(e.y * 1.5, 0.0, abs(ff - (.08 + sx * .84)) * floorH - .06) * step(.08, lx) * step(lx, .92);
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
          steel = mix(steel, fract(sh * 6.7) < .5 ? vec3(.62, .09, .07) : vec3(.06, .3, .3), paint * .9);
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
        vec3 signC = sp < .18 ? uAccent : sp < .34 ? vec3(.06, .38, .35) : sp < .5 ? vec3(.62, .09, .07) : sp < .64 ? vec3(.88, .62, .14) : sp < .78 ? mix(uLow, uLit, .3) : sp < .9 ? uDeep : vec3(.1, .2, .45);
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
        if (sp < K.y && shut < .5 && slod < .9) {
          float aB = fasB - .95, ay = (by - aB) / .95;
          float ax0 = cat > 22.5 && cat < 23.5 ? d0 - .3 : pier, ax1 = cat > 22.5 && cat < 23.5 ? d1 + .3 : sW - pier;
          float scal = .12 * (1.0 - abs(fract(bx / .4) - .5) * 2.0);
          float aw = step(-scal, ay) * step(ay, 1.0) * step(ax0, bx) * step(bx, ax1);
          float ak = fract(sh * 23.3);
          vec3 awc = ak < .35 ? vec3(.12, .35, .22) : ak < .55 ? vec3(.62, .09, .07) : ak < .75 ? vec3(.1, .2, .45) : ak < .88 ? vec3(.05, .05, .06) : uAccent;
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
        if (stoop > .5) {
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
    // comic shading: printed dots where the light turns away, ink hatching in the shade, crossed where it is deepest,
    // and hatching down into the shadow at the foot of every canyon
    if (uPrint > .5 && detail > 0.0 && style < 5.5) {
      vec3 inkc = mix(uDeep, under, .2);
      float dist = length(vW - cameraPosition);
      float foot = 1.0 - smoothstep(0.0, 11.0, vW.y);
      // the hatching keeps one size on screen, so far away it would cover every facade in the picture with lines:
      // it is drawn on the buildings near the swing and fades out behind them, leaving the distance flat and calm
      float near = smoothstep(320.0, 90.0, dist);
      if (band < .5) {
        // the way a comic shades: a lighter fill, and the darkness carried by the ink lines over it
        float h1 = hatchLines(vUv, 1.0, dist, .15), h2 = hatchLines(vUv, -1.0, dist, .12) * smoothstep(-.45, -.7, ndl);
        col = mix(col, min(col * 1.18 + .02, vec3(1.0)), .6 * detail);
        col = mix(col, uDeep * .6, max(h1 * .26, h2 * .1) * detail * near);
      } else {
        if (band < 1.5) col = mix(col, uDeep * .6, hatchLines(vUv, 1.0, dist, .12) * .12 * detail * near);     // half light: a single light hatch
        col = mix(col, inkc, hatchLines(vUv, 1.0, dist, .22) * foot * .22 * detail);
      }
    }
    // a flat band of shadow at the foot of the canyon grounds every block
    col = mix(col, uDeep, (1.0 - smoothstep(0.0, 9.0, vW.y)) * .12 * detail);
  }
  // brush strokes over everything near enough to see them
  if (detail > 0.0) {
    float dist = length(vW - cameraPosition);
    vec2 pp = kind > .5 && kind < 1.5 ? vUv : vec2(vUv.x, vUv.y * 1.0);
    col = mix(col, painted(col, paint(pp + seed * 40.0, dist), .5), detail);
  }
  col = mix(col, uHaze, haze * .94);
  gl_FragColor = vec4(printGrain(col), 1.0);
  #include <colorspace_fragment>
}`;

export function makeBuildingMaterial(env) {
  return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: env.uniforms });
}

const _v2pool = [];
function v2(i) {
  return _v2pool[i] || (_v2pool[i] = new THREE.Vector2());
}

// window cell width by style (metres), varied a little per building
const CELL = [2.6, 5.4, 2.8, 1.6, 1.5, 3.1, 2.15, 1.7];

/** A prism's faces cut at its storefront spans (city.bin v2): per edge null or [t0, t1, category, word, ...] in metres
 * along the edge, gaps between the spans as category 0.  Cached on the prism with the total quad count. */
function edgeSegments(p) {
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

/** Build one merged geometry for a list of prisms.  `zone(x, z)` names the neighbourhood (optional). */
export function buildPrismGeometry(prisms, zone = null) {
  let nv = 0,
    ni = 0;
  for (const p of prisms) {
    const L = lookFor(p, zone),
      c = L.corn > 0 ? 1 : 0;
    edgeSegments(p);
    nv += p._nseg * 4 + p.n + c * p.n * 8;
    ni += p._nseg * 6 + (p.n - 2) * 3 + c * p.n * 12;
  }
  const pos = new Float32Array(nv * 3),
    uv = new Float32Array(nv * 2);
  const nrm = new Int8Array(nv * 3),
    info = new Uint8Array(nv * 4),
    ctr = new Float32Array(nv * 3);
  const look = new Uint8Array(nv * 4),
    colA = new Uint8Array(nv * 4),
    trimA = new Uint8Array(nv * 3),
    shopA = new Uint8Array(nv * 4);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0,
    ii = 0;
  let minx = 1e9,
    maxx = -1e9,
    minz = 1e9,
    maxz = -1e9,
    maxy = 0;
  for (const p of prisms) {
    const { pts, n, y0, y1, style, seed } = p;
    const L = p._look;
    const s0 = seed & 255,
      s1 = seed >> 8,
      v0 = v;
    const ccx = p.cx !== undefined ? p.cx : (p.minx + p.maxx) / 2,
      ccz = p.cz !== undefined ? p.cz : (p.minz + p.maxz) / 2;
    if (p.minx < minx) minx = p.minx;
    if (p.maxx > maxx) maxx = p.maxx;
    if (p.minz < minz) minz = p.minz;
    if (p.maxz > maxz) maxz = p.maxz;
    if (y1 > maxy) maxy = y1;
    const cell = CELL[L.win] * (L.win === 1 || L.win === 5 || L.win === 0 ? 0.92 + ((seed >> 3) % 17) / 100 : 1);
    const setV = (k, kind) => {
      info[k * 4] = style;
      info[k * 4 + 1] = s0;
      info[k * 4 + 2] = s1;
      info[k * 4 + 3] = kind + 4 * (L.mat || 0);
      look[k * 4] = L.win;
      look[k * 4 + 1] = Math.round(L.floor * 10);
      look[k * 4 + 2] = Math.min(255, Math.round(L.base * 5));
      look[k * 4 + 3] = L.flags;
      colA[k * 4] = L.wallRGB[0];
      colA[k * 4 + 1] = L.wallRGB[1];
      colA[k * 4 + 2] = L.wallRGB[2];
      colA[k * 4 + 3] = Math.round(cell * 20);
      trimA[k * 3] = L.trimRGB[0];
      trimA[k * 3 + 1] = L.trimRGB[1];
      trimA[k * 3 + 2] = L.trimRGB[2];
    };
    for (let a = 0; a < n; a++) {
      const b = (a + 1) % n;
      const ax = pts[a * 2],
        az = pts[a * 2 + 1],
        bx = pts[b * 2],
        bz = pts[b * 2 + 1];
      const ex = bx - ax,
        ez = bz - az,
        len = Math.hypot(ex, ez) || 1;
      const nx = Math.round((ez / len) * 127),
        nz = Math.round((-ex / len) * 127);
      // each facade's window grid is centred on it, so windows never straddle a corner; jogs too short for a window stay blank
      const margin = (len % cell) / 2,
        u0 = len < cell * 0.85 ? -500 - len : cell * (4 + 40 * a) - margin;
      // the face, cut where its storefronts begin and end (one quad when it has none)
      const segs = p._segs[a] || [0, len, 0, 0];
      for (let k = 0; k < segs.length; k += 4) {
        const t0 = segs[k],
          t1 = segs[k + 1],
          f0 = t0 / len,
          f1 = t1 / len;
        const sx = ax + ex * f0,
          sz = az + ez * f0,
          qx = ax + ex * f1,
          qz = az + ez * f1;
        const o = v * 3,
          t = v * 2,
          m = v * 3;
        pos[o] = sx;
        pos[o + 1] = y0;
        pos[o + 2] = sz;
        pos[o + 3] = qx;
        pos[o + 4] = y0;
        pos[o + 5] = qz;
        pos[o + 6] = qx;
        pos[o + 7] = y1;
        pos[o + 8] = qz;
        pos[o + 9] = sx;
        pos[o + 10] = y1;
        pos[o + 11] = sz;
        uv[t] = u0 + t0;
        uv[t + 1] = y0;
        uv[t + 2] = u0 + t1;
        uv[t + 3] = y0;
        uv[t + 4] = u0 + t1;
        uv[t + 5] = y1;
        uv[t + 6] = u0 + t0;
        uv[t + 7] = y1;
        for (let q = 0; q < 4; q++) {
          nrm[m + q * 3] = nx;
          nrm[m + q * 3 + 1] = 0;
          nrm[m + q * 3 + 2] = nz;
          setV(v + q, 0);
        }
        // the span: how far along it each corner is (quarter metres), its width, its kind and its sign's word
        const cat = segs[k + 2];
        if (cat > 0) {
          const w4 = Math.min(255, Math.round((t1 - t0) * 4));
          for (let q = 0; q < 4; q++) {
            const sv = v + q;
            shopA[sv * 4] = q === 1 || q === 2 ? w4 : 0;
            shopA[sv * 4 + 1] = w4;
            shopA[sv * 4 + 2] = cat;
            shopA[sv * 4 + 3] = segs[k + 3];
          }
        }
        idx[ii++] = v;
        idx[ii++] = v + 2;
        idx[ii++] = v + 1;
        idx[ii++] = v;
        idx[ii++] = v + 3;
        idx[ii++] = v + 2;
        v += 4;
      }
    }
    // roof
    const contour = [];
    for (let a = 0; a < n; a++) contour.push(v2(a).set(pts[a * 2], pts[a * 2 + 1]));
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    const rv = v;
    for (let a = 0; a < n; a++) {
      const o = v * 3,
        t = v * 2;
      pos[o] = pts[a * 2];
      pos[o + 1] = y1;
      pos[o + 2] = pts[a * 2 + 1];
      uv[t] = pts[a * 2];
      uv[t + 1] = pts[a * 2 + 1];
      nrm[o] = 0;
      nrm[o + 1] = 127;
      nrm[o + 2] = 0;
      setV(v, 1);
      v++;
    }
    for (const fc of faces) {
      idx[ii++] = rv + fc[0];
      idx[ii++] = rv + fc[2];
      idx[ii++] = rv + fc[1];
    }
    // cornice: a ledge that projects from the top of the wall all the way round (mitred at the corners)
    if (L.corn > 0) {
      const d = L.corn,
        ch = L.cornH,
        ring = (p._corn = new Float32Array(n * 2));
      for (let a = 0; a < n; a++) {
        const pr = (a + n - 1) % n,
          nx2 = (a + 1) % n;
        let e0x = pts[a * 2] - pts[pr * 2],
          e0z = pts[a * 2 + 1] - pts[pr * 2 + 1],
          e1x = pts[nx2 * 2] - pts[a * 2],
          e1z = pts[nx2 * 2 + 1] - pts[a * 2 + 1];
        const l0 = Math.hypot(e0x, e0z) || 1,
          l1 = Math.hypot(e1x, e1z) || 1;
        const n0x = e0z / l0,
          n0z = -e0x / l0,
          n1x = e1z / l1,
          n1z = -e1x / l1;
        const den = Math.max(0.35, 1 + n0x * n1x + n0z * n1z);
        ring[a * 2] = pts[a * 2] + ((n0x + n1x) / den) * d;
        ring[a * 2 + 1] = pts[a * 2 + 1] + ((n0z + n1z) / den) * d;
      }
      for (let a = 0; a < n; a++) {
        const b = (a + 1) % n;
        const ax = pts[a * 2],
          az = pts[a * 2 + 1],
          bx = pts[b * 2],
          bz = pts[b * 2 + 1];
        const qx = ring[a * 2],
          qz = ring[a * 2 + 1],
          rx = ring[b * 2],
          rz = ring[b * 2 + 1];
        const ex = bx - ax,
          ez = bz - az,
          len = Math.hypot(ex, ez) || 1;
        const nx = Math.round((ez / len) * 127),
          nz = Math.round((-ex / len) * 127);
        // outer face of the ledge
        let o = v * 3,
          t = v * 2;
        pos.set([qx, y1 - ch, qz, rx, y1 - ch, rz, rx, y1, rz, qx, y1, qz], o);
        const ul = a * 37.0;
        uv.set([ul, y1 - ch, ul + len, y1 - ch, ul + len, y1, ul, y1], t);
        for (let k = 0; k < 4; k++) {
          nrm[o + k * 3] = nx;
          nrm[o + k * 3 + 1] = 0;
          nrm[o + k * 3 + 2] = nz;
          setV(v + k, 2);
        }
        idx[ii++] = v;
        idx[ii++] = v + 2;
        idx[ii++] = v + 1;
        idx[ii++] = v;
        idx[ii++] = v + 3;
        idx[ii++] = v + 2;
        v += 4;
        // its top, flush with the roof
        o = v * 3;
        t = v * 2;
        pos.set([ax, y1, az, qx, y1, qz, rx, y1, rz, bx, y1, bz], o);
        uv.set([ax, az, qx, qz, rx, rz, bx, bz], t);
        for (let k = 0; k < 4; k++) {
          nrm[o + k * 3] = 0;
          nrm[o + k * 3 + 1] = 127;
          nrm[o + k * 3 + 2] = 0;
          setV(v + k, 3);
        }
        idx[ii++] = v;
        idx[ii++] = v + 1;
        idx[ii++] = v + 2;
        idx[ii++] = v;
        idx[ii++] = v + 2;
        idx[ii++] = v + 3;
        v += 4;
      }
    }
    for (let k = v0; k < v; k++) {
      ctr[k * 3] = ccx;
      ctr[k * 3 + 1] = ccz;
      ctr[k * 3 + 2] = y1;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3, true));
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4, false));
  g.setAttribute('aCenter', new THREE.BufferAttribute(ctr, 3));
  g.setAttribute('aLook', new THREE.BufferAttribute(look, 4, false));
  g.setAttribute('aCol', new THREE.BufferAttribute(colA, 4, true));
  g.setAttribute('aTrim', new THREE.BufferAttribute(trimA, 3, true));
  g.setAttribute('aShop', new THREE.BufferAttribute(shopA, 4, false));
  g.setIndex(new THREE.BufferAttribute(ii === ni ? idx : idx.subarray(0, ii), 1));
  const cx = (minx + maxx) / 2,
    cz = (minz + maxz) / 2;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, maxy / 2, cz), Math.hypot(maxx - minx, maxy, maxz - minz) / 2 + 1);
  return g;
}

const _rect = (x, z, w, d, y0, y1, style, seed) => ({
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
function _oct(x, z, r, y0, y1, style, seed) {
  const pts = new Float32Array(16);
  for (let i = 0; i < 8; i++) {
    pts[i * 2] = x + Math.cos(i * 0.7854 + 0.39) * r;
    pts[i * 2 + 1] = z + Math.sin(i * 0.7854 + 0.39) * r;
  }
  return { pts, n: 8, y0, y1, style, seed, minx: x - r, maxx: x + r, minz: z - r, maxz: z + r };
}
/**
 * Decorative rooftop furniture for a tile: stair bulkheads, the wooden water tanks
 * that define the New York roofscape, air-handling units, skylights and masts.
 * Deterministic per building, and only placed where the roof is really flat.  Given a `tanks` list, the water
 * tanks go into it as (x, z, roof height, seed) for src/world/roofs.js to draw modelled, instead of as prisms.
 */
export function roofClutter(prisms, city, tanks = null) {
  const out = [];
  for (const p of prisms) {
    if (p.style > 3 || p.y1 < 10 || p.y1 > 170 || p.y0 > 0) continue;
    const w = p.maxx - p.minx,
      d = p.maxz - p.minz;
    if (w < 8 || d < 8) continue;
    const y = p.y1,
      s = p.seed;
    let r = s * 9301 + 49297;
    const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
    const flat = (x, z, e) =>
      city.heightAt(x - e, z - e) === y && city.heightAt(x + e, z + e) === y && city.heightAt(x + e, z - e) === y && city.heightAt(x - e, z + e) === y;
    const spot = (e) => {
      for (let k = 0; k < 6; k++) {
        const x = p.minx + w * (0.15 + 0.7 * rnd()),
          z = p.minz + d * (0.15 + 0.7 * rnd());
        if (flat(x, z, e)) return { x, z };
      }
      return null;
    };
    // stair bulkhead
    const bh = spot(2.6);
    if (bh) out.push(_rect(bh.x, bh.z, 1.9, 2.3, y, y + 2.9, 7, s));
    // cedar water tank on a steel stand: pre-war and mid-century roofs
    // (where the lot data is known: on every building of six storeys or more from before 1990, two on a big roof)
    const tankN = p.spans ? (p.feat & D.TANK && y < 130 ? (w * d > 1400 ? 2 : 1) : 0) : p.style <= 1 && y > 17 && y < 90 && s % 5 < 3 ? 1 : 0;
    for (let k = 0; k < tankN; k++) {
      const t = spot(2.0);
      if (t && tanks) tanks.push(t.x, t.z, y, s + k);
      else if (t) {
        out.push(_rect(t.x, t.z, 1.25, 1.25, y, y + 3.0, 4, s));
        out.push(_oct(t.x, t.z, 1.75, y + 3.0, y + 6.4, 6, s));
        out.push(_oct(t.x, t.z, 1.15, y + 6.4, y + 7.0, 6, s));
      }
    }
    // air-handling units, more of them on bigger roofs
    const units = Math.min(4, Math.floor((w * d) / 260));
    for (let k = 0; k < units; k++) {
      const u = spot(1.4);
      if (u) out.push(_rect(u.x, u.z, 0.9 + rnd() * 0.6, 0.7 + rnd() * 0.4, y, y + 1.0 + rnd() * 0.5, 7, s + k));
    }
    // skylights on older roofs
    if (p.style <= 1 && rnd() < 0.5) {
      const k = spot(1.6);
      if (k) out.push(_rect(k.x, k.z, 1.3, 0.8, y, y + 0.45, 2, s));
    }
    // a mast on taller buildings
    if (y > 55 && rnd() < 0.45) {
      const m = spot(0.4);
      if (m) out.push(_rect(m.x, m.z, 0.12, 0.12, y, y + 5 + rnd() * 6, 4, s));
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
    this._lastTx = 1e9;
    this._lastTz = 1e9;
    this._buildSkyline();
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
    for (const list of buckets.values()) this.group.add(this._mesh(list));
  }

  /** Building mesh for a list of prisms, with its ink linework as a child. */
  _mesh(list) {
    const geo = buildPrismGeometry(list, this.zone);
    const m = new THREE.Mesh(geo, this.material);
    m.matrixAutoUpdate = false;
    m.layers.enable(CASTER_LAYER); // walls cast into the sun's shadow map (the ink lines do not)
    const lg = buildLineGeometry(list);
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
          if (!this.live.has(key) && this.city.tiles.has(key)) want.push({ key, d });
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
      const { key } = this.queue.shift();
      if (this.live.has(key)) continue;
      const tile = this.city.tiles.get(key);
      const low = tile.prisms.filter((p) => p.y1 <= TALL);
      if (!low.length) {
        this.live.set(key, Object.assign(new THREE.Object3D(), { userData: tile, geometry: { dispose() {} } }));
        continue;
      }
      tile.tanks = [];
      const mesh = this._mesh(low.concat(roofClutter(low, this.city, tile.tanks)));
      mesh.userData = tile;
      this.group.add(mesh);
      this.live.set(key, mesh);
      built++;
    }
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
