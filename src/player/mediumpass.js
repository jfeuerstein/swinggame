// The district media, drawn in the print pass (src/player/motionfx.js).  Every pixel of the city is put back into
// the world (from the depth buffer), looks up which medium it is printed in (src/world/media.js), and is redrawn in
// that medium from its colour, its brightness and its surface.  Marks that belong to a surface (engraved lines,
// gouge cuts) are laid out in metres on that surface and double their spacing each time the distance doubles, so
// they keep their size in the picture without sliding across it; marks that belong to the paper (toner grain,
// paper tooth, the linen weave) are locked to the page.
//
// The alpha channel of the scene target says what is city: the hero, the markers and the hero's motion graphics
// write 0 (keepComic in src/core/toon.js) and stay in the comic print; the media get a knock-out ring round the
// hero so the figure always reads against the page.
//
// A medium is laid over the city, not printed in place of it (calmed below): on its own each one redraws every pixel
// from a few inks in two or three tones, which reads as a print but hides what is near or far, lit or in shade,
// road or roof.  So part of the scene's own light and colour is laid back under the medium's marks, and no ink
// prints at full chroma; the place reads first and the medium second.
//
// The same pass prints the districts the Halcyon network holds (HELD_GLSL below, world.media.setHeld in
// src/world/media.js): machine-made, cool and drained of warmth, until a liberation wave floods the colour back.
import { MEDIA_GLSL, mediaInksGLSL } from '../world/media.js';

export const MEDIUM_GLSL = /* glsl */ `
${MEDIA_GLSL}
${mediaInksGLSL()}
uniform mat4 uProjInv, uCamMat; uniform vec3 uCamPos; uniform vec4 uCamA, uCamB, uHero; uniform float uBoilM, uMediaDebug, uNightM, uPlate, uForceM;

struct Px { vec3 c; float L; float Ln; float hue; float sat; vec3 wp; vec3 n; float z; vec2 sp; float sky; float edge; float night; float quiet; float boil; vec2 uv; };

float mh(vec2 p){ p = fract(mod(p, 289.0) * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float mn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mh(i), mh(i + vec2(1.0, 0.0)), f.x), mix(mh(i + vec2(0.0, 1.0)), mh(i + vec2(1.0, 1.0)), f.x), f.y); }
float luma(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
vec3 hsv(vec3 c){ vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0); vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r)); float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-5)), d / (q.x + 1e-5), q.x); }
float circ(float a, float b){ float d = abs(a - b); return min(d, 1.0 - d); }
// one of four inks by the source hue: reds and magentas, oranges and yellows, greens, blues and cyans (soft between)
vec3 byHue(float h, vec3 red, vec3 yel, vec3 grn, vec3 blu){
  float wr = exp(-pow(circ(h, .97) / .07, 2.0)), wy = exp(-pow(circ(h, .12) / .06, 2.0)), wg = exp(-pow(circ(h, .32) / .09, 2.0)), wb = exp(-pow(circ(h, .58) / .11, 2.0));
  return (red * wr + yel * wy + grn * wg + blu * wb) / (wr + wy + wg + wb + 1e-4);
}
// six-way: red, orange, yellow, green, blue, purple
vec3 byHue6(float h, vec3 red, vec3 ora, vec3 yel, vec3 grn, vec3 blu, vec3 pur){
  float a = exp(-pow(circ(h, .985) / .045, 2.0)), b = exp(-pow(circ(h, .065) / .035, 2.0)), c = exp(-pow(circ(h, .15) / .045, 2.0));
  float d = exp(-pow(circ(h, .33) / .09, 2.0)), e = exp(-pow(circ(h, .58) / .1, 2.0)), f = exp(-pow(circ(h, .8) / .07, 2.0));
  return (red * a + ora * b + yel * c + grn * d + blu * e + pur * f) / (a + b + c + d + e + f + 1e-4);
}
// a surface's own coordinates in metres: ground and roofs by plan position, walls by run and height
vec2 surfUV(vec3 wp, vec3 n){ vec3 a = abs(n); return a.y > .65 ? wp.xz : vec2(a.x > a.z ? wp.z : wp.x, wp.y); }
// parallel lines covering 'cover' of the surface; t is measured across the lines
float lineAt(float t, float cover){
  float fw = fwidth(t), d = abs(fract(t) - .5), w = cover * .5;
  float ink = 1.0 - smoothstep(w - fw * .75, w + fw * .75, .5 - d);
  return mix(ink, cover, smoothstep(.3, .55, fw));                 // too fine to draw: the average tone
}
// the spacing doubles each time the distance doubles (k blends one octave into the next)
float octave(float z, float base, out float k){ float o = log2(max(z * .0088 / base, 1.0)); float lo = floor(o); k = o - lo; return base * exp2(lo); }
// The spacing is picked from how many metres one pixel spans across the lines, so the lines stay at least
// nine pixels apart at any distance, any angle and any resolution: a wall seen edge-on, or a low-resolution
// screen, would otherwise squeeze them below the pixel grid and they would alias into stripes.
float lines(vec2 uv, vec2 dir, float z, float base, float cover){
  float t = dot(uv, dir), mpp = min(fwidth(t), 4.0);              // capped: across a silhouette the step is the depth jump
  float o = log2(max(mpp * 9.0 / base, 1.0)), lo = floor(o), k = o - lo, s = base * exp2(lo);
  return mix(lineAt(t / s, cover), lineAt(t / (s * 2.0), cover), k);
}
// an ordered 4x4 dither threshold in [0, 1)
float bayer2(vec2 a){ a = floor(a); return fract(dot(a, vec2(.5, a.y * .75))); }
float bayer4(vec2 a){ return bayer2(.5 * a) * .25 + bayer2(a); }
float paperTooth(vec2 sp){ return mn(sp * .5) * .55 + mn(sp * 1.4 + 9.0) * .45; }

// ------------------------------------------------------------------ The Engraved Note (FiDi)
vec3 sEngraved(Px p){
  vec3 paper = mix(M0_P0, M0_P1, p.night);
  // stock-certificate inks: the green carries the greys, saturated colour prints vermilion, gold or chart blue
  vec3 ink = mix(M0_I0, byHue(p.hue, M0_S0, M0_S1, M0_I0, M0_S2), smoothstep(.42, .62, p.sat) * (1.0 - p.quiet) * (1.0 - p.sky));
  // night: gold lines on green-black paper, bright where there is light and dim in the dark, so the lit faces lead
  ink = mix(ink, mix(mix(M0_P1, M0_I1, .45), M0_I1, smoothstep(.2, .8, p.Ln)), p.night);
  float cover = mix(1.0 - p.L, p.Ln * .8 + .14, p.night);          // night keeps a floor of faint rules: shape, not black
  cover = clamp((cover - .12) / .82, 0.0, 1.0);
  float m;
  if (p.sky > .5) {
    m = lineAt(p.sp.y / 4.0, cover);                               // the sky: a ruled tint, as behind a vignette
  } else {
    vec2 uv = surfUV(p.wp, p.n);
    // a die-cutter's gentle wave on the ground; walls are ruled straight, as a note's architecture is
    float wave = abs(p.n.y) > .65 ? .22 * sin(uv.x * .55 + uv.y * .08) : 0.0;
    float l1 = lines(uv + vec2(0.0, wave), vec2(0.0, 1.0), p.z, .14, cover);
    float l2 = lines(uv, vec2(.8, .6), p.z, .14, clamp(cover * 2.2 - 1.35, 0.0, 1.0));   // crossed only in the deepest shade
    m = max(l1, l2);
  }
  vec3 col = mix(paper, ink, m);
  col = mix(col, mix(M0_K0, M0_I1, p.night), p.edge * .9);         // silhouettes cut as a line
  return col;
}

// ------------------------------------------------------------------ The Photocopy (Downtown)
vec3 sPhotocopy(Px p){
  vec3 paper = mix(M1_P0, M1_P1, p.night);
  paper = mix(paper, M1_X, step(.65, p.n.y) * (1.0 - p.sky) * (1.0 - p.night) * .55);  // ground and roofs pasted down on kraft
  vec3 toner = mix(M1_I0, M1_I1, p.night);
  // the copier's contrast; at night a reversed copy, where the marks are the light
  // a copier's contrast is hard: most tones go to toner or to paper, only a narrow middle breaks into grain;
  // a bright sky blows out to paper, a dark one prints as a grey of clumped toner
  float t = mix(smoothstep(.34, .84, 1.0 - p.L), smoothstep(.3, .8, p.Ln), p.night);
  if (p.sky > .5) t = mix(smoothstep(.55, 1.0, 1.0 - p.L) * .3, smoothstep(.4, .9, p.Ln) * .5, p.night);
  // the road is copied lighter: a dark street would otherwise print as one slab of toner with no kerb or marking
  float gnd = step(.65, p.n.y) * (1.0 - p.sky) * (1.0 - p.night);
  t *= 1.0 - gnd * .3;
  // toner grain: a coarse threshold dither (specks and clumps), redrawn on threes
  float b = p.boil * 7.31;
  float dz = mh(floor(p.sp / 2.0) + b) * .5 + mn(p.sp / 6.0 + b * 3.0) * .5;
  // half the grain is an even screen, so a middle tone copies as grey rather than salt; the road is all screen
  dz = mix(dz, bayer4(floor(p.sp / 2.0)) + .03, max(gnd, .5));
  float mark = step(dz, t);
  mark = t > .93 ? 1.0 : t < .07 ? step(.998, mh(floor(p.sp / 2.0) + 7.0 + b)) : mark;
  mark = max(mark, p.edge);                                        // generation loss: every edge thickens into toner
  // spot inks: reds, oranges and magentas print fluoro pink, yellows and greens safety yellow, blues ballpoint blue
  float sp = smoothstep(.5, .7, p.sat) * smoothstep(.15, .4, p.L) * (1.0 - p.quiet) * (1.0 - p.sky);
  vec3 under = mix(paper, byHue(p.hue, M1_S0, M1_S1, M1_S1, M1_S2), sp);
  vec3 col = mix(under, toner, mark * (1.0 - sp * .55));
  // feeder streaks: faint lines at fixed places on the page
  col *= 1.0 - step(.988, mh(vec2(floor(p.sp.x / 2.0), 3.0))) * .12;
  return col;
}

// ------------------------------------------------------------------ The Silkscreen (Chelsea)
vec3 sSilkscreen(Px p, float Lk){
  vec3 paper = mix(M2_P0, M2_P1, p.night);
  // the colour plate: the hue picks magenta, yellow or cyan (greens overprint cyan on yellow); greys print silver
  vec3 plate = byHue6(p.hue, M2_S0 * M2_S2 * 1.3, M2_S0 * mix(vec3(1.0), M2_S2, .6) * 1.2, M2_S2, M2_S1 * M2_S2 * 1.6, M2_S1, M2_S0);
  plate = mix(M2_X, plate, smoothstep(.18, .4, p.sat));
  plate = mix(plate, p.c / max(luma(p.c), .05) * luma(plate), .3);   // a plate mixed toward the thing's own colour
  // flat colour almost everywhere, a dot screen in the light, clean paper in the highlights
  vec2 q = p.sp / 4.5; q = vec2(q.x + q.y, q.x - q.y) * .7071;
  float cov = 1.0 - smoothstep(.62, .9, p.L);
  float dots = 1.0 - smoothstep(-.06, .06, length(fract(q) - .5) - .7 * sqrt(cov));
  float flatSurf = step(.65, p.n.y) * (1.0 - p.sky);
  cov *= 1.0 - .32 * flatSurf;
  dots = 1.0 - smoothstep(-.06, .06, length(fract(q) - .5) - .7 * sqrt(cov));
  float cc = cov > .97 ? 1.0 : dots;                                // a roof filling the frame is a screen tint, not a slab
  // the black key plate, printed a little off register (Lk is the brightness a few pixels away)
  float key = 1.0 - smoothstep(.09, .15, Lk);                         // only the deepest shade: a road stays a road
  vec3 day = mix(mix(paper, plate, cc), M2_K0, key);
  // night: black stock, the colour plates in fluorescent ink where there is light
  float nc = smoothstep(.15, .7, p.Ln);
  vec3 night = mix(paper, plate, nc * (nc > .97 ? 1.0 : dots));
  night = mix(night, M2_I1, smoothstep(.75, .95, p.Ln));
  return mix(day, night, p.night);
}

// ------------------------------------------------------------------ Neon & Deco (Midtown)
vec3 sNeon(Px p, float wide){
  // day: Deco bands, airbrushed where they meet: night navy, slate, limestone; warm surfaces in Deco gold
  float L = p.L;
  vec3 slate = mix(M3_I0, M3_P0, .45);
  float warm = smoothstep(.18, .42, p.sat) * (1.0 - smoothstep(.12, .2, circ(p.hue, .09)));
  vec3 lime = mix(M3_P0, M3_X, warm * .8);
  vec3 day = mix(M3_I0, slate, smoothstep(.07, .15, L));              // only the deepest shade goes navy: streets stay slate
  day = mix(day, lime, smoothstep(.4, .5, L));
  day = mix(day, mix(M3_P0, vec3(1.0), .25), smoothstep(.78, .9, L) * (1.0 - p.sky));
  day = mix(day, M3_I0, p.edge * .85);
  if (p.sky > .5) day = mix(mix(M3_P0, M3_X, .35), slate, smoothstep(.5, .95, p.uv.y));     // an airbrushed sky
  // night: the city sinks into navy, every silhouette burns as a tube (each block its own colour), windows are bulbs
  float id = mh(floor(p.wp.xz / 46.0) + 11.0);
  vec3 tube = id < .38 ? M3_S0 : id < .74 ? M3_S1 : M3_S2;
  vec3 night = mix(mix(M3_K1, M3_P1, .6), M3_P1 * 2.2, smoothstep(.0, .6, p.Ln));   // navy, never black: the blocks keep their shape
  // lit windows are marquee bulbs: a grid of amber dots, locked to the page
  vec2 bq = fract(p.sp / 4.0) - .5;
  float bulb = 1.0 - smoothstep(.22, .34, length(bq));
  float lit = smoothstep(.7, .9, p.Ln) * (1.0 - p.sky);
  night = mix(night, mix(M3_S2 * .35, M3_S2 * 1.25, bulb), lit);
  float core = p.edge * (1.0 - p.sky), halo = wide * (1.0 - p.sky);
  night += tube * halo * .3;
  night = mix(night, mix(tube, vec3(1.0), .35), core * .7);
  if (p.sky > .5) night = mix(M3_P1, M3_K1, smoothstep(.2, .9, p.uv.y)) + M3_S0 * .08 * (1.0 - smoothstep(.0, .35, p.uv.y));
  return mix(day, night, p.night);
}

// ------------------------------------------------------------------ The Picture Book (Uptown)
vec3 sPicture(Px p, vec3 cw){
  vec3 paper = mix(M4_P0, M4_P1, p.night);
  vec3 h = hsv(cw); float L = luma(cw);
  // the wash: the hue picks leaf green, cerulean or coral (ochre for the yellows); greys and the shade go lavender
  vec3 ochre = vec3(.62, .4, .1);
  vec3 pig = byHue6(h.x, M4_S2, mix(M4_S2, ochre, .5), ochre, M4_S0, M4_S1, M4_X);
  pig = mix(mix(M4_X, M4_P0, .2), pig, smoothstep(.3, .55, h.y));                  // greys and the blue shade go lavender
  // density: more pigment where it is darker; it pools at the edges and settles in the paper's tooth
  float tooth = paperTooth(p.sp);
  float dens = clamp((1.0 - L) * 1.15 - .08, 0.0, 1.4);
  dens = floor(dens * 2.5 + mn(p.wp.xz * .08 + p.wp.y * .05) * .8) / 2.5 + .06;    // a few flat washes with wandering edges
  dens *= .78 + .44 * tooth;
  dens += p.edge * .6;
  vec3 col = paper * pow(max(pig, vec3(.02)), vec3(dens * .95));                    // glazing: each layer filters the light
  col = mix(col, M4_K0, p.edge * .55 * (1.0 - p.sky));                               // a sepia pen line round things
  // night: an indigo wash; what is lit is laid on in opaque gouache
  float Ln = clamp((L - .03) / .37, 0.0, 1.0);
  vec3 night = paper * (.45 + 1.4 * Ln) + pig * .06 * Ln;
  night = mix(night, M4_I1, smoothstep(.78, .95, Ln));
  night = mix(night, M4_K1, p.edge * .5);
  return mix(col, night, p.night);
}

// ------------------------------------------------------------------ The Relief Print (Harlem and the Heights)
float gougeAt(vec2 uv, float s){
  vec2 q = uv / s;
  float row = floor(q.y), along = q.x * .22 + mh(vec2(row, 1.0)) * 7.0, seg = floor(along);
  float on = step(.6, mh(vec2(row, seg)));
  float taper = sin(clamp(fract(along), 0.0, 1.0) * 3.1416);
  float d = abs(fract(q.y) - .5), fw = fwidth(q.y);
  return on * (1.0 - smoothstep(.16 * taper - fw, .16 * taper + fw, d));
}
vec3 sRelief(Px p){
  vec3 paper = mix(M5_P0, M5_P1, p.night);
  vec3 key = mix(M5_I0, M5_K1, p.night);
  // the colour block: poster red, brass, mural green, teal by hue; greys take dusk violet
  vec3 blk = byHue(p.hue, M5_S0, M5_S2, M5_X, M5_S1);
  blk = mix(mix(M5_P1, M5_P0, .25), blk, smoothstep(.14, .34, p.sat));
  blk = mix(blk, p.c / max(luma(p.c), .05) * luma(blk), .3);         // a block mixed toward the thing's own colour
  vec2 uv = p.sky > .5 ? p.sp * .05 : surfUV(p.wp, p.n);
  float k, s = octave(p.sky > .5 ? 600.0 : p.z, .16, k);
  float chew = (mn(uv / (s * 6.0)) - .5) * .16;                    // the block's edge is chewed by the gouge
  float t = (1.0 - p.L) * (1.0 - step(.65, p.n.y) * (1.0 - p.sky) * .3) + chew;    // a dark road prints in the colour block, not the key
  float cut = mix(gougeAt(uv, s), gougeAt(uv + 13.0, s * 2.0), k);
  vec3 col = mix(paper, blk, smoothstep(.4, .43, t));
  float keyM = smoothstep(.74, .77, t);
  keyM *= 1.0 - cut * (1.0 - smoothstep(.8, 1.05, t));             // white cuts carry the light into the dark
  col = mix(col, key, max(keyM, p.edge));
  // night: violet stock, the lights printed in brass
  float tn = 1.0 - p.Ln + chew;
  vec3 night = mix(paper, key, smoothstep(.8, .84, tn) * (1.0 - cut * .8));      // only deep shade is key: the violet stock reads
  night = mix(night, M5_I1, smoothstep(.72, .9, p.Ln) * (1.0 - cut * .6));
  night = mix(night, key, p.edge);
  col = mix(col, night, p.night);
  return col * (.965 + .05 * step(.5, fract(p.sp.x * .5)) * step(.5, fract(p.sp.y * .5)));   // linen weave
}

vec3 mediumStyle(int i, Px p, float Lk, vec3 cw, float wide){
  if (uMediaDebug > .5) {
    vec3 d = i == 0 ? M0_D : i == 1 ? M1_D : i == 2 ? M2_D : i == 3 ? M3_D : i == 4 ? M4_D : M5_D;
    return d * (.55 + .6 * p.L);
  }
  if (i == 0) return sEngraved(p);
  if (i == 1) return sPhotocopy(p);
  if (i == 2) return sSilkscreen(p, Lk);
  if (i == 3) return sNeon(p, wide);
  if (i == 4) return sPicture(p, cw);
  return sRelief(p);
}
// How much of the scene's own colour and light comes back under each medium (the Picture Book is a wash already),
// and the most chroma any ink prints at
float mediumCalm(int i){ return i == 0 ? .42 : i == 1 ? .45 : i == 2 ? .42 : i == 3 ? .35 : i == 4 ? .15 : .4; }
vec3 calmed(int i, Px p, vec3 m){
  m = mix(vec3(luma(m)), m, .82);
  return mix(m, p.c, mediumCalm(i));
}
vec3 mediumStock(int i, float night){
  vec3 d = i == 0 ? M0_P0 : i == 1 ? M1_P0 : i == 2 ? M2_P0 : i == 3 ? M3_P0 : i == 4 ? M4_P0 : M5_P0;
  vec3 n = i == 0 ? M0_P1 : i == 1 ? M1_P1 : i == 2 ? M2_P1 : i == 3 ? M3_P1 : i == 4 ? M4_P1 : M5_P1;
  return mix(d, n, night);
}
vec3 mediumPaper(int i, float night){
  vec3 d = i == 0 ? M0_P0 : i == 1 ? M1_P0 : i == 2 ? M2_P0 : i == 3 ? M3_P0 : i == 4 ? M4_P0 : M5_P0;
  vec3 n = i == 0 ? M0_I1 : i == 1 ? M1_I1 : i == 2 ? M2_I1 : i == 3 ? M3_S1 : i == 4 ? M4_I1 : M5_I1;
  return mix(d, n, night);
}
`;

/**
 * GLSL for the held districts (needs MEDIUM_GLSL first).  The held map (src/world/media.js) is read at the pixel's
 * world position: red is every held district, green the one being freed.  Held ground is graded by heldGrade; the
 * liberation wave frees the green from a point out to a growing radius, through a ragged front (ink bleeding into
 * the paper) where the colour comes back as halftone dots that grow and merge, with fresh ink just behind it.
 */
export const HELD_GLSL = /* glsl */ `
uniform sampler2D uHeldMap; uniform vec4 uHeldBox, uHeldWave; uniform float uHeldOn;
// Halcyon's print, run off an office printer: the shade and middle tones cast in steel, the light in a cool paper
const vec3 HELD_STEEL = vec3(.9, 1.0, 1.16), HELD_PAPER = vec3(.98, 1.0, 1.03);
// how held a world point is (0 free, 1 held); front: the fresh ink just behind the liberation wave
float heldAt(vec3 wp, vec2 sp, out float front){
  vec2 hm = texture2D(uHeldMap, (wp.xz - uHeldBox.xy) * uHeldBox.zw).rg;
  // the border wanders a few metres either way, so the map's 15 m cells never show along a diagonal
  float h = clamp(hm.r + (mn(wp.xz * .045) - .5) * .36 * hm.r * (1.0 - hm.r), 0.0, 1.0);
  front = 0.0;
  if (hm.g < .002) return h;
  float free = uHeldWave.w;                                         // reduced motion: the district fades back
  if (uHeldWave.z > 0.0) {
    float r = uHeldWave.z, band = 16.0 + r * .07;                     // waveBand() in media.js
    float s = r - length(wp.xz - uHeldWave.xy);                      // metres behind the front
    s += (mn(wp.xz * .03) * .6 + mn(wp.xz * .1 + 7.0) * .4 - .5) * band * 1.2;   // ink bleeding into the paper
    float k = clamp(s / band, 0.0, 1.0);
    vec2 q = sp / 6.0; q = vec2(q.x + q.y, q.x - q.y) * .7071;
    float dots = 1.0 - smoothstep(-.07, .07, length(fract(q) - .5) - .75 * sqrt(k));
    free = max(free, k > .995 ? 1.0 : dots);
    front = smoothstep(0.0, band * .4, s) * (1.0 - smoothstep(band, band * 4.0, s)) * hm.g;
  }
  return clamp(h - hm.g * free, 0.0, 1.0);
}
// The held print: most of the colour drained and the rest cast cool, the fills lifted a step toward the paper
// (flatter), the ink lines and solid blacks kept at their weight (crisper).  Brightness is kept or raised, never
// lowered, so a held district stays light and readable; a trace of each material's own colour is left in.
vec3 heldGrade(vec3 c){
  float L = luma(c), P = sqrt(max(L, 0.0));
  float ink = 1.0 - smoothstep(.12, .26, P);
  float Pf = mix(.08 + .92 * P, P, ink);
  vec3 g = Pf * Pf * mix(HELD_STEEL, HELD_PAPER, smoothstep(.45, 1.0, Pf));
  g *= 1.0 + clamp(c / max(L, .002) - 1.0, -1.0, 2.0) * .1;
  return clamp(g, 0.0, 1.0);
}
`;

/**
 * GLSL for the body of the pass: given the graded colour of the city at uv (g), returns it printed in its medium.
 * Needs tMap, tDepth, uRes, uPx, uNear, uFar, grade() and linZ() from the pass.
 */
export const MEDIUM_MAIN = /* glsl */ `
// silhouettes and creases: on the near side of a depth step, and where the surface folds
float edgeAt(vec2 uv, float z){
  vec2 px = uPx / uRes * 1.2;
  float zl = linZ(uv - vec2(px.x, 0.0)), zr = linZ(uv + vec2(px.x, 0.0)), zd = linZ(uv - vec2(0.0, px.y)), zu = linZ(uv + vec2(0.0, px.y));
  float sil = max(max(zl - z, zr - z), max(zu - z, zd - z)) / z;
  float crease = (abs(zl + zr - 2.0 * z) + abs(zu + zd - 2.0 * z)) / z;
  return max(smoothstep(.03, .09, sil), smoothstep(.006, .02, crease) * .8) * smoothstep(2600.0, 900.0, z);
}
// the hero printed in the player's plate (src/game/plates.js): the plate's one medium, no torn border, no fade
vec3 printPlate(vec2 uv, vec3 g, float d, float z){
  Px p;
  // the figure is lit darker than the page around it: its tones are lifted first, so a copy of it keeps a face
  // and a hoodie instead of closing up into one black shape
  p.c = g; p.L = clamp(luma(g) * 1.8 + .04, 0.0, 1.0); vec3 h = hsv(g); p.hue = h.x; p.sat = h.y;
  p.Ln = clamp((p.L - .03) / .37, 0.0, 1.0);
  p.sp = gl_FragCoord.xy / uPx; p.uv = uv; p.z = z; p.sky = 0.0;
  vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); v /= v.w;
  p.wp = (uCamMat * v).xyz;
  vec3 n = normalize(cross(dFdx(p.wp), dFdy(p.wp)));
  p.n = dot(n, uCamPos - p.wp) < 0.0 ? -n : n;
  p.quiet = 0.0; p.boil = uBoilM; p.night = step(.6, uNightM);
  p.edge = edgeAt(uv, z);
  return mediumStyle(int(uPlate + .5), p, p.L, g, 0.0);
}
vec3 printMedium(vec2 uv, vec3 g, float d, float z, float alpha){
  Px p;
  p.c = g; p.L = luma(g); vec3 h = hsv(g); p.hue = h.x; p.sat = h.y;
  p.Ln = clamp((p.L - .03) / .37, 0.0, 1.0);                       // night: the dark range stretched, so lit faces and windows carry the print
  p.sp = gl_FragCoord.xy / uPx; p.uv = uv; p.z = z;
  p.sky = step(.99999, d);
  vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); v /= v.w;
  p.wp = (uCamMat * v).xyz;
  vec3 n = normalize(cross(dFdx(p.wp), dFdy(p.wp)));
  vec3 toCam = uCamPos - p.wp;
  p.n = dot(n, toCam) < 0.0 ? -n : n;
  vec4 a = uCamA, b = uCamB;
  if (p.sky < .5) mediaAt(p.wp.xz, a, b);
  p.quiet = b.z;
  p.boil = uBoilM * (1.0 - p.quiet);
  // the paper stock turns over block by block as the lights come on, not as a grey cross-fade
  float nk = smoothstep(.45, .75, uNightM);
  p.night = p.sky > .5 ? smoothstep(.3, .7, nk + (uv.y - .5) * .6) : step(mh(floor(p.wp.xz / 23.0) + 5.0), nk * 1.02 - .01);
  p.edge = p.sky > .5 ? 0.0 : edgeAt(uv, z);
  // the two strongest media here
  float w[6]; w[0] = a.x; w[1] = a.y; w[2] = a.z; w[3] = a.w; w[4] = b.x; w[5] = b.y;
  int i0 = 0; for (int i = 1; i < 6; i++) if (w[i] > w[i0]) i0 = i;
  int i1 = i0 == 0 ? 1 : 0; for (int i = 0; i < 6; i++) if (i != i0 && w[i] > w[i1]) i1 = i;
  // a variant cover (the hub) prints the whole page in one chosen medium
  if (uForceM > -.5) { i0 = int(uForceM + .5); i1 = i0 == 0 ? 1 : 0; w[i0] = 1.0; w[i1] = 0.0; }
  // what some media need from around the pixel: the key plate's offset, the wash's bleed, the tube's halo
  float Lk = p.L; vec3 cw = g; float wide = 0.0;
  bool need2 = w[i1] > .03;
  if (i0 == 2 || (need2 && i1 == 2)) Lk = luma(grade(texture2D(tMap, uv + vec2(2.5, -1.8) * uPx / uRes).rgb));
  if (i0 == 4 || (need2 && i1 == 4)) {
    vec2 wob = (vec2(mn(p.sp * .045), mn(p.sp * .045 + 17.0)) - .5) * 5.0 * uPx / uRes;
    cw = grade(texture2D(tMap, uv + wob).rgb);
  }
  if ((i0 == 3 || (need2 && i1 == 3)) && p.sky < .5 && uNightM > .3) {
    vec2 q = uPx / uRes * 3.5;
    float wl = linZ(uv - vec2(q.x, 0.0)), wr = linZ(uv + vec2(q.x, 0.0)), wd = linZ(uv - vec2(0.0, q.y)), wu = linZ(uv + vec2(0.0, q.y));
    wide = smoothstep(.03, .12, max(max(wl - z, wr - z), max(wu - z, wd - z)) / z) * smoothstep(2600.0, 900.0, z);
  }
  // a variant cover prints at full strength; the city is calmed (see the top of this file)
  bool calm = uForceM < -.5;
  vec3 col = mediumStyle(i0, p, Lk, cw, wide);
  if (calm) col = calmed(i0, p, col);
  if (need2) {
    // where two media meet the page is torn: a ragged edge through the blend band, with the paper's white fibre showing
    float k = (w[i0] - w[i1]) + (mn(p.wp.xz * .03) * .65 + mn(p.wp.xz * .11) * .35 - .5) * .55;
    if (p.sky > .5) k = w[i0] - w[i1];
    vec3 col2 = mediumStyle(i1, p, Lk, cw, wide);
    if (calm) col2 = calmed(i1, p, col2);
    float fw = fwidth(k) + 1e-4;
    col = mix(col2, col, smoothstep(-fw, fw, k));
    col = mix(col, mix(M1_P0, vec3(1.0), .4), (1.0 - smoothstep(fw * 1.2, fw * 2.6, abs(k))) * (1.0 - p.sky) * .85);
  }
  // distance prints thinner: far blocks fade toward the stock (less ink), as a print's background does
  float fz = z * .00036; float hz = (1.0 - exp(-fz * fz)) * (1.0 - p.sky);
  col = mix(col, mix(col, mediumStock(i0, p.night), .8), smoothstep(.15, .9, hz));
  // a knock-out ring round the hero (and anything else kept in the comic print, or in the hero's plate), so the
  // figure reads on any page
  vec2 hd = (uv * 2.0 - 1.0 - uHero.xy) * vec2(uRes.x / uRes.y, 1.0);
  if (uHero.w > 0.0 && dot(hd, hd) < .09) {
    vec2 o = 2.6 * uPx / uRes; float ring = 0.0;
    for (int k = 0; k < 8; k++) { float an = float(k) * .7854; ring = max(ring, 1.0 - smoothstep(.6, .95, texture2D(tMap, uv + vec2(cos(an), sin(an)) * o).a)); }
    col = mix(col, mediumPaper(i0, p.night), ring * alpha);
  }
  return col;
}
`;
