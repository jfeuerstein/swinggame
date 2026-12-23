// Held ground.  The Halcyon network holds districts (src/world/media.js: setHeld, liberate); while it does, the last
// pass over the picture (src/player/motionfx.js FinalPass) drains them.  It is the same drawing with the colour
// gone: a cool slate-to-mist ramp that keeps the light, the depth and a trace of the hour, so a held district reads as
// an overcast morning rather than a fault.  A liberation wave lets the hour's own colour back in from where the
// parcel lands.
export const HELD_GLSL = /* glsl */ `
uniform sampler2D uHeldMap; uniform vec4 uHeldBox, uHeldWave; uniform float uHeldOn, uHeldNight; uniform vec3 uShade, uHalf;
float luma(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
float mh(vec2 p){ p = fract(mod(p, 289.0) * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float mn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mh(i), mh(i + vec2(1.0, 0.0)), f.x), mix(mh(i + vec2(0.0, 1.0)), mh(i + vec2(1.0, 1.0)), f.x), f.y); }
// how held a world point is (0 free, 1 held); front: the fresh colour just behind the liberation wave
float heldAt(vec3 wp, out float front){
  vec2 hm = texture2D(uHeldMap, (wp.xz - uHeldBox.xy) * uHeldBox.zw).rg;
  // the border wanders a few metres either way, so the map's 15 m cells never show along a diagonal
  float h = clamp(hm.r + (mn(wp.xz * .045) - .5) * .36 * hm.r * (1.0 - hm.r), 0.0, 1.0);
  front = 0.0;
  if (hm.g < .002) return h;
  float free = uHeldWave.w;                                         // reduced motion: the district fades back
  if (uHeldWave.z > 0.0) {
    float r = uHeldWave.z, band = 16.0 + r * .07;                     // waveBand() in media.js
    float s = r - length(wp.xz - uHeldWave.xy);                      // metres behind the front
    s += (mn(wp.xz * .03) * .6 + mn(wp.xz * .1 + 7.0) * .4 - .5) * band * 1.2;   // an uneven edge, as colour runs
    free = max(free, smoothstep(0.0, .8, s / band));
    front = smoothstep(0.0, band * .4, s) * (1.0 - smoothstep(band, band * 4.0, s)) * hm.g;
  }
  return clamp(h - hm.g * free, 0.0, 1.0);
}
// Brightness is kept or raised a little by day; about an eighth of each thing's own colour is left in.
vec3 heldGrade(vec3 c){
  float L = luma(c), P = sqrt(max(L, 0.0));
  // What was told apart by hue has to be told apart by light: as through a yellow filter, warm things go up and cool
  // ones down, and by day the middle greys are opened out from the hour's own middle.
  float day = 1.0 - uHeldNight, mid = sqrt(luma(mix(uShade, uHalf, .5)));
  P += clamp((c.r - c.b) / max(L, .02), -.8, .8) * .07 * day * smoothstep(.04, .2, P);
  float off = P - mid;
  P = clamp(P + off * day * .75 * exp(-off * off * 18.0), .02, .96);
  P -= .035 * day * smoothstep(.74, .95, P);                     // (a pale roof in full sun is stone, not snow)
  P = mix(P, .1 + .88 * P, .6);
  vec3 tint = mix(vec3(.9, .99, 1.14), vec3(.98, 1.0, 1.035), smoothstep(.2, .85, P));   // slate in the shade, mist in the light
  vec3 hour = uAir / max(luma(uAir), .03);
  // after dark it is a grey night, not a blue one, and the windows are office light, not lamps
  tint = mix(tint, vec3(.93, .99, 1.1), uHeldNight * .75);
  P *= 1.0 - uHeldNight * (.1 + .24 * smoothstep(.42, .75, P));
  vec3 g = P * P * mix(tint, hour, .1);
  g *= 1.0 + clamp(c / max(L, .002) - 1.0, -1.0, 1.5) * mix(.13, .1, uHeldNight);
  return clamp(g, 0.0, 1.0);
}
`;
