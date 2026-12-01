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
import { makeLineMaterial, buildLineGeometry } from './inklines.js';
import { lookFor } from './buildinglook.js';

const VERT = /* glsl */ `
attribute vec4 aInfo; attribute vec3 aCenter; attribute vec4 aLook; attribute vec4 aCol; attribute vec3 aTrim;
uniform float uFogDensity;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec4 vInfo; varying float vHaze;
varying vec3 vCol; varying vec3 vTrim; varying vec4 vLook; varying float vCell; varying float vTop;
void main(){
  vUv = uv; vN = normal; vInfo = aInfo; vLook = aLook;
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
varying vec3 vCol; varying vec3 vTrim; varying vec4 vLook; varying float vCell; varying float vTop;
${INK_GLSL}
float bit(float v, float b){ return mod(floor(v / b + .001), 2.0); }
// a real material, graded into the print: the light band sets the value, the print's inks set the mood
vec3 grade(vec3 alb, float band){
  vec3 inkc = band > 1.5 ? uLit : band > .5 ? uHalf : uShade;
  float lv = band > 1.5 ? 1.0 : band > .5 ? .8 : .58;
  // neutral materials (concrete, white brick, stone) take more of the print's colour, so the mood survives
  float sat = max(alb.r, max(alb.g, alb.b)) - min(alb.r, min(alb.g, alb.b));
  float k = (band > 1.5 ? .40 : band > .5 ? .50 : .60) + .3 * uNight + .16 * (1.0 - smoothstep(.05, .3, sat));
  return mix(alb * lv, inkc, clamp(k, 0.0, .9));
}
float rect(vec2 f, vec4 r, vec2 aa){
  return smoothstep(r.x - aa.x, r.x + aa.x, f.x) * smoothstep(r.y + aa.x, r.y - aa.x, f.x) * smoothstep(r.z - aa.y, r.z + aa.y, f.y) * smoothstep(r.w + aa.y, r.w - aa.y, f.y);
}
void main(){
  // per-building constants are rounded so interpolation jitter cannot leak into the hashes
  float style = floor(vInfo.x + .5), kind = floor(vInfo.w + .5);
  float seed = (floor(vInfo.y + .5) + floor(vInfo.z + .5) * 256.0) / 65535.0;
  float s2 = fract(seed * 37.73), s3 = fract(seed * 91.17);
  float ws = floor(vLook.x + .5), floorH = max(2.4, floor(vLook.y + .5) / 10.0), baseH = floor(vLook.z + .5) * .2, flags = floor(vLook.w + .5);
  vec3 N = normalize(vN);
  float haze = layered(vHaze);
  float detail = 1.0 - smoothstep(.12, .55, vHaze);      // far layers print as plain silhouettes
  float ndl = dot(N, uSunDir);
  float band = N.y > .5 ? 2.0 : N.y < -.5 ? 0.0 : ndl > .42 ? 2.0 : ndl > -.05 ? 1.0 : 0.0;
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
      col = mix(col, mix(col, uDeep, .42), max(seam, cross_ * step(.5, fract(floor(r.x / per) * .5))) * near * .8);
      vec2 gg = vUv / .55; vec2 gid = floor(gg);
      float gd = length(fract(gg) - .5 - (vec2(hash(gid), hash(gid + 5.0)) - .5) * .5);
      float gnear = 1.0 - smoothstep(.02, .09, fwidth(gg.x));
      col = mix(col, mix(col, uDeep, .25), (1.0 - smoothstep(.07, .1, gd)) * step(.5, hash(gid + seed)) * gnear * .5);
      // the felt is laid in strips that have weathered to two tones, with big re-coated patches across them
      float fade = 1.0 - smoothstep(.12, .5, vHaze);
      col = mix(col, mix(col, uDeep, .17), step(.5, fract(floor(r.x / per) * .5)) * (1.0 - smoothstep(.2, .6, fw)) * fade);
      float pn = noise(vUv * .085 + seed * 40.0);
      col = mix(col, mix(col, uLow, .26), step(.62, pn) * fade);
      col = mix(col, mix(col, uDeep, .2), step(pn, .3) * fade);
      // roof furniture drawn flat: drains, vent caps and access hatches, one to a bay
      vec2 bg = vUv / 7.5 + seed * 7.0, bid = floor(bg), bf = (fract(bg) - .5) * 7.5;
      float bh = hash(bid + 3.0), bnear = (1.0 - smoothstep(.08, .4, fwidth(vUv.x) + fwidth(vUv.y))) * fade;
      vec2 bo = bf - (vec2(hash(bid + 9.0), hash(bid + 5.0)) - .5) * 3.6;
      float bl = length(bo);
      if (bh < .3) {
        // a vent: dark cap, pale collar
        col = mix(col, mix(uLow, col, .35), (1.0 - smoothstep(.44, .49, bl)) * bnear);
        col = mix(col, mix(uDeep, col, .25), (1.0 - smoothstep(.27, .31, bl)) * bnear);
      } else if (bh < .48) {
        // a hatch: a pale lid with an inked edge
        float hx = max(abs(bo.x), abs(bo.y));
        col = mix(col, mix(uDeep, col, .3), (1.0 - smoothstep(.78, .83, hx)) * bnear);
        col = mix(col, mix(uLow, col, .3), (1.0 - smoothstep(.62, .67, hx)) * bnear);
      } else if (bh < .62) {
        // a drain: a ring and a dot
        col = mix(col, mix(uDeep, col, .35), (1.0 - smoothstep(.03, .07, abs(bl - .42))) * bnear);
        col = mix(col, mix(uDeep, col, .35), (1.0 - smoothstep(.13, .17, bl)) * bnear);
      }
    }
  } else {
    vec3 tone = grade(vCol, band);
    vec3 trim = grade(vTrim, band);
    vec3 under = band > 1.5 ? uHalf : band > .5 ? uShade : uDeep;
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
      float lod = smoothstep(.10, .5, max(fw.x, fw.y));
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
      // the glass: dark interiors with a sky reflection that brightens toward the top of a tower
      float hsh = hash(id + seed * 71.0), h2 = hash(id * 1.7 + seed * 13.0);
      vec3 sky = mix(mix(uMid, uLow, .3), uZen, clamp(vW.y / 320.0 + .1, 0.0, 1.0));     // the sky's warm middle band low down, the zenith up high
      vec3 glass = mix(mix(uDeep, under, .45), sky, .22 + .2 * step(.5, fract((u * .07 + y * .035) + s2)));
      if (ws > 3.5 && ws < 4.5) {
        // a glass tower is its own colour: the material graded, streaked with reflected sky
        glass = mix(tone, sky, .25 + .25 * step(.55, fract(u * .045 + y * .02 + s3)));
        glass = mix(glass, mix(glass, uDeep, .35), spand * .9);
      }
      // blinds half down and the odd window unit, the way a lived-in facade looks
      float blinds = step(h2, .26) * step(r.z + (r.w - r.z) * .55, fx.y) * step(ws, 2.5);
      glass = mix(glass, mix(uLow, tone, .45), blinds * .75);
      float ac = bit(flags, 8.0) * step(hsh, .13) * rect(fx, vec4(r.x + (r.y - r.x) * .18, r.y - (r.y - r.x) * .18, r.z + .01, r.z + (r.w - r.z) * .26), aa);
      // after dark: runs of lit rooms along a floor, some buildings mostly awake and some mostly asleep
      float litP = uNight * mix(.13, .24, step(3.5, ws) * step(ws, 4.5));
      float awake = .3 + 1.4 * s3;
      float runW = 2.0 + floor(s2 * 4.0);
      float run = hash(vec2(floor(id.x / runW), id.y) + seed * 13.0);
      float lit = mix(step(1.0 - litP * awake * 1.35, run) * step(.2, hsh), litP * awake, lod);
      // on glass towers a lit floor is a strip of ceiling light, not a whole pane of glass
      if (ws > 2.5 && ws < 4.5) lit *= mix(step(.62, f.y) * step(f.y, .9), .3, lod);
      vec3 lamp = mix(uAccent, uDisc, step(.9, hsh) * .7);
      col = mix(col, trim, (frame + sill) * detail * .9);
      col = mix(col, mix(trim, tone, .3), fin * detail);
      col = mix(col, glass, win * detail);
      col = mix(col, mix(glass, trim, .5), mull * above * detail * (1.0 - lod) * .9);
      col = mix(col, lamp, win * lit * (1.0 - blinds * .4) * mix(1.0, .55, haze));
      col = mix(col, mix(uLow, trim, .4), ac * above * detail * (1.0 - lod));
      col = mix(col, uDeep, ac * above * detail * (1.0 - lod) * step(.5, fract(fx.y * 60.0)) * .35);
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
      // ---- shopfronts
      if (y < shopH && detail > 0.0) {
        vec2 sg = vec2(u / 4.8, y / shopH); vec2 sf = fract(sg); float sh = hash(floor(sg) + seed * 13.0);
        float slod = smoothstep(.15, .5, fwidth(sg.x));
        float glassA = step(.08, sf.x) * step(sf.x, .92) * step(.08, sf.y) * step(sf.y, .66);
        // sign boards in bright inks, each with a stroke of lettering
        vec3 signC = sh < .18 ? uAccent : sh < .34 ? vec3(.06, .38, .35) : sh < .5 ? vec3(.62, .09, .07) : sh < .64 ? vec3(.88, .62, .14) : sh < .78 ? mix(uLow, uLit, .3) : sh < .9 ? uDeep : vec3(.1, .2, .45);
        float signBand = step(.78, sf.y) * step(sf.y, .96);
        float letters = step(.86, sf.y) * step(sf.y, .92) * step(.2, sf.x) * step(sf.x, .8) * step(.4, hash(floor(vec2(u * 2.2, sh * 9.0))));
        vec3 sc = mix(trim, uDeep, .35);                 // piers between the shops
        vec3 glassDay = mix(mix(under, uZen, .3), uLow, step(.5, fract((sf.x + sf.y * .7) * 1.6 + sh)) * .2);
        // inside: shelves and a counter, then lit up after dark
        float shelf = step(.5, fract(sf.y * 9.0)) * step(sf.y, .5) * .25;
        vec3 inside = mix(glassDay, mix(uDeep, tone, .3), shelf);
        vec3 glassC = mix(inside, mix(uDeep, uAccent, step(.35, sh) * .9), smoothstep(.3, .8, uNight));
        sc = mix(sc, glassC, glassA * (1.0 - slod));
        float hasSign = bit(flags, 64.0) > .5 ? 1.0 : step(.45, sh);
        vec3 lettersC = sh < .5 ? uLow : uDeep;
        vec3 signLit = mix(signC, signC * 1.0 + uAccent * .25, uNight);
        sc = mix(sc, mix(signLit, lettersC, letters), signBand * hasSign);
        // awnings: striped canvas over some of the doors
        if (bit(flags, 32.0) > .5 && sh > .4) {
          float aw = step(.6, sf.y) * step(sf.y, .78);
          vec3 awc = sh < .55 ? vec3(.12, .35, .22) : sh < .7 ? vec3(.62, .09, .07) : sh < .85 ? vec3(.1, .2, .45) : uAccent;
          awc = mix(awc, uLow, step(.5, fract(sf.x * 8.0)) * step(.7, sh) * .8);
          sc = mix(sc, mix(awc, awc * .7, step(.7, sf.y)), aw);
        }
        sc = mix(sc, mix(trim, uDeep, .5), step(sf.y, .07));
        col = mix(col, sc, mix(1.0, .5, slod));
      }
    }
    // the parapet: the wall carries on past the roof under a pale coping
    if (style < 3.5 && vUv.y > vTop + .01) {
      col = mix(tone, trim, .3);
      col = mix(col, mix(grade(vTrim, 2.0), uLow, .2), step(vTop + 0.57, vUv.y));
    }
    // a flat band of shadow at the foot of the canyon grounds every block
    col = mix(col, uDeep, (1.0 - smoothstep(0.0, 9.0, vW.y)) * .2 * detail);
  }
  col = mix(col, uHaze, haze * .94);
  gl_FragColor = vec4(printGrain(col), 1.0);
  #include <colorspace_fragment>
}`;

export function makeBuildingMaterial(env) {
  return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: env.uniforms });
}

const _v2pool = [];
function v2(i) { return _v2pool[i] || (_v2pool[i] = new THREE.Vector2()); }

export const PARAPET = 0.75;      // metres a flat roof's walls stand above it
// window cell width by style (metres), varied a little per building
const CELL = [2.6, 5.4, 2.8, 1.6, 1.5, 3.1, 2.15, 1.7];

/** Build one merged geometry for a list of prisms.  `zone(x, z)` names the neighbourhood (optional). */
export function buildPrismGeometry(prisms, zone = null) {
  let nv = 0, ni = 0;
  for (const p of prisms) {
    const L = lookFor(p, zone), c = L.corn > 0 ? 1 : 0;
    // a parapet: the walls of a flat-roofed building carry on a little past the roof (rooftop furniture and crowns do not)
    // (only on roofs big and plain enough to stand about on: it costs two triangles an edge)
    const par = (p._par = !c && !p.clutter && p.style <= 3 && p.y1 - p.y0 > 5 && p.n <= 10 && p.maxx - p.minx > 12 && p.maxz - p.minz > 12 ? PARAPET : 0) > 0 ? 1 : 0;
    nv += p.n * 4 + p.n + c * p.n * 8 + par * p.n * 4; ni += p.n * 6 + (p.n - 2) * 3 + c * p.n * 12 + par * p.n * 6;
  }
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const nrm = new Int8Array(nv * 3), info = new Uint8Array(nv * 4), ctr = new Float32Array(nv * 3);
  const look = new Uint8Array(nv * 4), colA = new Uint8Array(nv * 4), trimA = new Uint8Array(nv * 3);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, ii = 0;
  let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9, maxy = 0;
  for (const p of prisms) {
    const { pts, n, y0, y1, style, seed } = p;
    const L = p._look;
    const s0 = seed & 255, s1 = seed >> 8, v0 = v;
    const ccx = p.cx !== undefined ? p.cx : (p.minx + p.maxx) / 2, ccz = p.cz !== undefined ? p.cz : (p.minz + p.maxz) / 2;
    if (p.minx < minx) minx = p.minx; if (p.maxx > maxx) maxx = p.maxx;
    if (p.minz < minz) minz = p.minz; if (p.maxz > maxz) maxz = p.maxz;
    if (y1 > maxy) maxy = y1;
    const cell = CELL[L.win] * (L.win === 1 || L.win === 5 || L.win === 0 ? 0.92 + ((seed >> 3) % 17) / 100 : 1);
    const setV = (k, kind) => {
      info[k * 4] = style; info[k * 4 + 1] = s0; info[k * 4 + 2] = s1; info[k * 4 + 3] = kind;
      look[k * 4] = L.win; look[k * 4 + 1] = Math.round(L.floor * 10); look[k * 4 + 2] = Math.min(255, Math.round(L.base * 5)); look[k * 4 + 3] = L.flags;
      colA[k * 4] = L.wallRGB[0]; colA[k * 4 + 1] = L.wallRGB[1]; colA[k * 4 + 2] = L.wallRGB[2]; colA[k * 4 + 3] = Math.round(cell * 20);
      trimA[k * 3] = L.trimRGB[0]; trimA[k * 3 + 1] = L.trimRGB[1]; trimA[k * 3 + 2] = L.trimRGB[2];
    };
    for (let a = 0; a < n; a++) {
      const b = (a + 1) % n;
      const ax = pts[a * 2], az = pts[a * 2 + 1], bx = pts[b * 2], bz = pts[b * 2 + 1];
      const ex = bx - ax, ez = bz - az, len = Math.hypot(ex, ez) || 1;
      const nx = Math.round((ez / len) * 127), nz = Math.round((-ex / len) * 127);
      // each facade's window grid is centred on it, so windows never straddle a corner; jogs too short for a window stay blank
      const margin = (len % cell) / 2, u0 = len < cell * 0.85 ? -500 - len : cell * (4 + 40 * a) - margin, u1 = u0 + len;
      const o = v * 3, t = v * 2, m = v * 3, yt = y1 + p._par;
      pos[o] = ax; pos[o + 1] = y0; pos[o + 2] = az;
      pos[o + 3] = bx; pos[o + 4] = y0; pos[o + 5] = bz;
      pos[o + 6] = bx; pos[o + 7] = yt; pos[o + 8] = bz;
      pos[o + 9] = ax; pos[o + 10] = yt; pos[o + 11] = az;
      uv[t] = u0; uv[t + 1] = y0; uv[t + 2] = u1; uv[t + 3] = y0; uv[t + 4] = u1; uv[t + 5] = yt; uv[t + 6] = u0; uv[t + 7] = yt;
      for (let k = 0; k < 4; k++) { nrm[m + k * 3] = nx; nrm[m + k * 3 + 1] = 0; nrm[m + k * 3 + 2] = nz; setV(v + k, 0); }
      idx[ii++] = v; idx[ii++] = v + 2; idx[ii++] = v + 1;
      idx[ii++] = v; idx[ii++] = v + 3; idx[ii++] = v + 2;
      v += 4;
      if (p._par) {
        // the parapet's inner face, seen from the roof
        const o2 = v * 3, t2 = v * 2;
        pos[o2] = ax; pos[o2 + 1] = y1; pos[o2 + 2] = az;
        pos[o2 + 3] = bx; pos[o2 + 4] = y1; pos[o2 + 5] = bz;
        pos[o2 + 6] = bx; pos[o2 + 7] = yt; pos[o2 + 8] = bz;
        pos[o2 + 9] = ax; pos[o2 + 10] = yt; pos[o2 + 11] = az;
        uv[t2] = -600; uv[t2 + 1] = y1; uv[t2 + 2] = -600 + len; uv[t2 + 3] = y1; uv[t2 + 4] = -600 + len; uv[t2 + 5] = yt; uv[t2 + 6] = -600; uv[t2 + 7] = yt;
        for (let k = 0; k < 4; k++) { nrm[o2 + k * 3] = -nx; nrm[o2 + k * 3 + 1] = 0; nrm[o2 + k * 3 + 2] = -nz; setV(v + k, 0); }
        idx[ii++] = v; idx[ii++] = v + 1; idx[ii++] = v + 2;
        idx[ii++] = v; idx[ii++] = v + 2; idx[ii++] = v + 3;
        v += 4;
      }
    }
    // roof
    const contour = [];
    for (let a = 0; a < n; a++) contour.push(v2(a).set(pts[a * 2], pts[a * 2 + 1]));
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    const rv = v;
    for (let a = 0; a < n; a++) {
      const o = v * 3, t = v * 2;
      pos[o] = pts[a * 2]; pos[o + 1] = y1; pos[o + 2] = pts[a * 2 + 1];
      uv[t] = pts[a * 2]; uv[t + 1] = pts[a * 2 + 1];
      nrm[o] = 0; nrm[o + 1] = 127; nrm[o + 2] = 0;
      setV(v, 1);
      v++;
    }
    for (const fc of faces) { idx[ii++] = rv + fc[0]; idx[ii++] = rv + fc[2]; idx[ii++] = rv + fc[1]; }
    // cornice: a ledge that projects from the top of the wall all the way round (mitred at the corners)
    if (L.corn > 0) {
      const d = L.corn, ch = L.cornH, ring = (p._corn = new Float32Array(n * 2));
      for (let a = 0; a < n; a++) {
        const pr = (a + n - 1) % n, nx2 = (a + 1) % n;
        let e0x = pts[a * 2] - pts[pr * 2], e0z = pts[a * 2 + 1] - pts[pr * 2 + 1], e1x = pts[nx2 * 2] - pts[a * 2], e1z = pts[nx2 * 2 + 1] - pts[a * 2 + 1];
        const l0 = Math.hypot(e0x, e0z) || 1, l1 = Math.hypot(e1x, e1z) || 1;
        const n0x = e0z / l0, n0z = -e0x / l0, n1x = e1z / l1, n1z = -e1x / l1;
        const den = Math.max(0.35, 1 + n0x * n1x + n0z * n1z);
        ring[a * 2] = pts[a * 2] + ((n0x + n1x) / den) * d; ring[a * 2 + 1] = pts[a * 2 + 1] + ((n0z + n1z) / den) * d;
      }
      for (let a = 0; a < n; a++) {
        const b = (a + 1) % n;
        const ax = pts[a * 2], az = pts[a * 2 + 1], bx = pts[b * 2], bz = pts[b * 2 + 1];
        const qx = ring[a * 2], qz = ring[a * 2 + 1], rx = ring[b * 2], rz = ring[b * 2 + 1];
        const ex = bx - ax, ez = bz - az, len = Math.hypot(ex, ez) || 1;
        const nx = Math.round((ez / len) * 127), nz = Math.round((-ex / len) * 127);
        // outer face of the ledge
        let o = v * 3, t = v * 2;
        pos.set([qx, y1 - ch, qz, rx, y1 - ch, rz, rx, y1, rz, qx, y1, qz], o);
        const ul = a * 37.0;
        uv.set([ul, y1 - ch, ul + len, y1 - ch, ul + len, y1, ul, y1], t);
        for (let k = 0; k < 4; k++) { nrm[o + k * 3] = nx; nrm[o + k * 3 + 1] = 0; nrm[o + k * 3 + 2] = nz; setV(v + k, 2); }
        idx[ii++] = v; idx[ii++] = v + 2; idx[ii++] = v + 1; idx[ii++] = v; idx[ii++] = v + 3; idx[ii++] = v + 2;
        v += 4;
        // its top, flush with the roof
        o = v * 3; t = v * 2;
        pos.set([ax, y1, az, qx, y1, qz, rx, y1, rz, bx, y1, bz], o);
        uv.set([ax, az, qx, qz, rx, rz, bx, bz], t);
        for (let k = 0; k < 4; k++) { nrm[o + k * 3] = 0; nrm[o + k * 3 + 1] = 127; nrm[o + k * 3 + 2] = 0; setV(v + k, 3); }
        idx[ii++] = v; idx[ii++] = v + 1; idx[ii++] = v + 2; idx[ii++] = v; idx[ii++] = v + 2; idx[ii++] = v + 3;
        v += 4;
      }
    }
    for (let k = v0; k < v; k++) { ctr[k * 3] = ccx; ctr[k * 3 + 1] = ccz; ctr[k * 3 + 2] = y1; }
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
  g.setIndex(new THREE.BufferAttribute(ii === ni ? idx : idx.subarray(0, ii), 1));
  const cx = (minx + maxx) / 2, cz = (minz + maxz) / 2;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, maxy / 2, cz), Math.hypot(maxx - minx, maxy, maxz - minz) / 2 + 1);
  return g;
}

const _rect = (x, z, w, d, y0, y1, style, seed) => ({ pts: Float32Array.from([x - w, z - d, x + w, z - d, x + w, z + d, x - w, z + d]), n: 4, y0, y1, style, seed, clutter: true, minx: x - w, maxx: x + w, minz: z - d, maxz: z + d, cx: x, cz: z, stamp: 0, id: -1 });
// fixed materials for some rooftop furniture (everything else takes its building's)
const _fixed = (wall, trim) => ({ win: 0, floor: 3.3, base: 0, flags: 0, corn: 0, cornH: 0, wallRGB: wall, trimRGB: trim });
const LOOK = { deck: _fixed([164, 122, 82], [70, 50, 38]), planter: _fixed([78, 128, 84], [60, 60, 66]), solar: _fixed([38, 62, 96], [200, 204, 210]) };
const _dress = (p, look) => { p._look = look; return p; };
function _oct(x, z, r, y0, y1, style, seed) {
  const pts = new Float32Array(16);
  for (let i = 0; i < 8; i++) { pts[i * 2] = x + Math.cos(i * 0.7854 + 0.39) * r; pts[i * 2 + 1] = z + Math.sin(i * 0.7854 + 0.39) * r; }
  return { pts, n: 8, y0, y1, style, seed, clutter: true, minx: x - r, maxx: x + r, minz: z - r, maxz: z + r, cx: x, cz: z, stamp: 0, id: -1 };
}
/**
 * Decorative rooftop furniture for a tile: stair bulkheads, the wooden water tanks
 * that define the New York roofscape, air-handling units, skylights and masts.
 * Deterministic per building, and only placed where the roof is really flat.
 */
export function roofClutter(prisms, city) {
  const out = [];
  for (const p of prisms) {
    if (p.style > 3 || p.y1 < 10 || p.y1 > 170 || p.y0 > 0) continue;
    const w = p.maxx - p.minx, d = p.maxz - p.minz;
    if (w < 8 || d < 8) continue;
    const y = p.y1, s = p.seed;
    let r = s * 9301 + 49297;
    const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
    const flat = (x, z, e) => city.heightAt(x - e, z - e) === y && city.heightAt(x + e, z + e) === y && city.heightAt(x + e, z - e) === y && city.heightAt(x - e, z + e) === y;
    const spot = (e) => { for (let k = 0; k < 6; k++) { const x = p.minx + w * (0.15 + 0.7 * rnd()), z = p.minz + d * (0.15 + 0.7 * rnd()); if (flat(x, z, e)) return { x, z }; } return null; };
    // stair bulkhead
    const bh = spot(2.6);
    if (bh) out.push(_rect(bh.x, bh.z, 1.9, 2.3, y, y + 2.9, 7, s));
    // cedar water tank on a steel stand: pre-war and mid-century roofs
    if (p.style <= 1 && y > 17 && y < 90 && s % 5 < 3) {
      const t = spot(2.0);
      if (t) {
        out.push(_rect(t.x, t.z, 1.25, 1.25, y, y + 3.0, 4, s));
        out.push(_oct(t.x, t.z, 1.75, y + 3.0, y + 6.4, 6, s));
        out.push(_oct(t.x, t.z, 1.15, y + 6.4, y + 7.0, 6, s));
      }
    }
    // air-handling units, more of them on bigger roofs
    const units = Math.min(4, Math.floor((w * d) / 260));
    for (let k = 0; k < units; k++) { const u = spot(1.4); if (u) out.push(_rect(u.x, u.z, 0.9 + rnd() * 0.6, 0.7 + rnd() * 0.4, y, y + 1.0 + rnd() * 0.5, 7, s + k)); }
    // skylights on older roofs
    if (p.style <= 1 && rnd() < 0.5) { const k = spot(1.6); if (k) out.push(_rect(k.x, k.z, 1.3, 0.8, y, y + 0.45, 2, s)); }
    // a roof deck on some of the older, lower buildings: boards, with planters at the corners
    if (p.style <= 1 && y < 60 && rnd() < 0.3) {
      const k = spot(4.2);
      if (k) {
        out.push(_dress(_rect(k.x, k.z, 3.4, 2.5, y, y + 0.22, 6, s), LOOK.deck));
        for (const [ox, oz] of [[-3.0, -2.1], [3.0, 2.1]]) out.push(_dress(_rect(k.x + ox, k.z + oz, 0.45, 0.45, y + 0.22, y + 0.95, 7, s), LOOK.planter));
      }
    }
    // solar panels in a tidy block on newer and larger roofs
    if ((p.style >= 1 || w * d > 500) && rnd() < 0.3) {
      const k = spot(4.6);
      if (k) for (let b = 0; b < 2; b++) out.push(_dress(_rect(k.x, k.z + (b - 0.5) * 3.6, 4.2, 1.5, y + 0.25, y + 0.45, 7, s), LOOK.solar));      // two rows; the shader's louvre lines divide them into panels
    }
    // a run of ductwork
    if (units >= 2) { const k = spot(3.2); if (k) out.push(_rect(k.x, k.z, rnd() < 0.5 ? 3.0 : 0.4, rnd() < 0.5 ? 0.4 : 3.0, y, y + 0.55, 7, s + 9)); }
    // a mast on taller buildings
    if (y > 55 && rnd() < 0.45) { const m = spot(0.4); if (m) out.push(_rect(m.x, m.z, 0.12, 0.12, y, y + 5 + rnd() * 6, 4, s)); }
  }
  return out;
}

export class CityRenderer {
  constructor(city, scene, env, zone = null) {
    this.city = city; this.scene = scene; this.zone = zone;
    this.material = makeBuildingMaterial(env);
    this.lineMaterial = makeLineMaterial(env);
    this.group = new THREE.Group(); this.group.name = 'city';
    scene.add(this.group);
    this.live = new Map();      // key -> mesh
    this.solids = new Map();    // key -> the tile's rooftop furniture, while it is in the collision grid
    this.solidClutter = false;
    this.queue = [];
    this.radius = 1300;
    this._lastTx = 1e9; this._lastTz = 1e9;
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
      if (l) { const b = m.geometry.boundingSphere; l.visible = Math.hypot(b.center.x - x, b.center.z - z) - b.radius < 2300; }
    }
    const ts = this.city.tileSize;
    const tx = Math.floor(x / ts), tz = Math.floor(z / ts);
    if (tx !== this._lastTx || tz !== this._lastTz) {
      this._lastTx = tx; this._lastTz = tz;
      const R = Math.ceil(this.radius / ts);
      const want = [];
      for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
        const d = Math.hypot(a, b) * ts;
        if (d > this.radius) continue;
        const key = (tx + a) + ',' + (tz + b);
        if (!this.live.has(key) && this.city.tiles.has(key)) want.push({ key, d });
      }
      want.sort((p, q) => p.d - q.d);
      this.queue = want;
      // drop far tiles
      const drop = this.radius + ts * 2;
      for (const [key, mesh] of this.live) {
        const t = mesh.userData;
        if (Math.hypot((t.tx + .5) * ts - x, (t.tz + .5) * ts - z) > drop) {
          this.group.remove(mesh); mesh.geometry.dispose(); for (const c of mesh.children || []) c.geometry.dispose(); this.live.delete(key);
          this._unsolid(key);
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
      if (!low.length) { this.live.set(key, Object.assign(new THREE.Object3D(), { userData: tile, geometry: { dispose() {} } })); continue; }
      const clutter = roofClutter(low, this.city);
      const mesh = this._mesh(low.concat(clutter));
      mesh.userData = tile;
      mesh.clutter = clutter;
      if (this.solidClutter) this._solid(key, clutter);
      this.group.add(mesh);
      this.live.set(key, mesh);
      built++;
    }
    return this.queue.length;
  }

  // Rooftop furniture is solid: tanks, bulkheads and plant can be stood on, run up and swung from, and decks,
  // skylights and ducts are stepped onto.  (Masts are too thin to be worth bumping into.)  It joins the collision
  // grid with its tile and leaves with it.
  _solid(key, clutter) {
    const list = clutter.filter((q) => q.maxx - q.minx > 0.7 && q.maxz - q.minz > 0.7);
    for (const q of list) this.city.addSolid(q);
    this.solids.set(key, list);
  }
  _unsolid(key) { const list = this.solids.get(key); if (list) { for (const q of list) this.city.removeSolid(q); this.solids.delete(key); } }
  /** Switched on once the open city has been laid out, so nothing it placed moves because of the furniture. */
  setSolidClutter(on) {
    this.solidClutter = on;
    for (const [key, mesh] of this.live) { this._unsolid(key); if (on && mesh.clutter) this._solid(key, mesh.clutter); }
  }

  /** Synchronously build everything around a point (used behind loading screens). */
  warm(x, z, radius = this.radius) {
    const full = this.radius;
    this.radius = radius; this._lastTx = 1e9;
    let guard = 0;
    while (this.update(x, z, 8) > 0 && guard++ < 200);
    this.radius = full; this._lastTx = 1e9;          // the next frame queues the rest of the full radius to stream in
  }
}
