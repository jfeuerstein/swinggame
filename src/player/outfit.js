// Suits are designed outfits painted onto the mannequin in its rest pose, so every stripe, panel and
// emblem stays put while the body animates.  The hero mesh is quantised: its raw position attribute
// is the bind pose in a normalised box (height along y from -0.94 at the soles to 0.94 at the crown,
// the T-posed arms along x out to +-1 at y ~0.53, +z facing forward).  The landmarks below were
// measured from that mesh: legs at |x| 0.04..0.16, hands beyond |x| 0.78, chest front at z ~0.1.
import * as THREE from 'three';

const GLSL = /* glsl */ `
uniform vec3 uBase, uSecond, uAccent, uTrim, uGlove, uBoot, uVisor;
uniform float uVisorOn, uVisorGlow;
uniform float uPattern, uGlow, uTimeO;
varying vec3 vRest;
float oh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float on(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(oh(i), oh(i + vec2(1, 0)), f.x), mix(oh(i + vec2(0, 1)), oh(i + vec2(1, 1)), f.x), f.y); }
float line(float d, float w){ float a = fwidth(d) * 1.2 + 1e-4; return 1.0 - smoothstep(w - a, w + a, abs(d)); }
// returns the suit colour at rest-pose point p; glow (0..1) marks the parts that light up after dark
vec3 outfit(vec3 p, out float glow){
  glow = 0.0;
  float ax = abs(p.x);
  float hand = step(.78, ax) * step(.3, p.y);
  float arm = step(.21, ax) * step(.3, p.y) * (1.0 - hand);
  float head = step(.645, p.y) * step(ax, .14);
  float boot = step(p.y, -.79);
  float leg = step(p.y, -.02) * (1.0 - boot);
  float torso = (1.0 - hand) * (1.0 - arm) * (1.0 - head) * (1.0 - boot) * (1.0 - leg);
  float front = step(.03, p.z);
  vec3 c = uBase;
  if (uPattern < .5) {
    // Night Courier: navy jumpsuit, vermilion side stripes on legs and arms, a chest chevron
    float stripe = leg * step(.128, ax) + arm * step(.565, p.y);
    float chev = torso * front * step(.2, p.y) * step(p.y, .44) * line(ax * 1.25 - (.44 - p.y) * 1.0, .016);
    c = mix(c, uAccent, max(stripe, chev));
    c = mix(c, uSecond, torso * step(abs(p.y - .06), .03));                 // belt
  } else if (uPattern < 1.5) {
    // Ember: rust with flames licking up from the boots and the gloves
    float t = uTimeO * 1.6;
    float fl = on(vec2(p.x * 22.0 + p.z * 14.0, p.y * 5.0 - t)) * .28 + on(vec2(p.x * 47.0 - p.z * 31.0, p.y * 11.0 - t * 1.7)) * .12;
    float legF = leg * step(p.y, -.48 + fl);
    float legF2 = leg * step(p.y, -.62 + fl * .8);
    float armF = arm * step(.66 - fl * .55, ax);
    c = mix(c, uAccent, max(legF, armF));
    c = mix(c, uSecond, max(legF2, arm * step(.72 - fl * .35, ax)));
    c = mix(c, uSecond, torso * step(abs(p.y - .06), .025));
    glow = max(legF, armF) * .6;
  } else if (uPattern < 2.5) {
    // Checker Cab: cab yellow with a checker belt and cuffs, black piping down the legs
    float ck = mod(floor(p.x / .045) + floor(p.y / .045) + floor(p.z / .045), 2.0);
    float band = torso * step(abs(p.y - .06), .05) + arm * step(.66, ax) * step(ax, .76) + leg * step(p.y, -.68);
    c = mix(c, mix(uSecond, uAccent, ck), band);
    c = mix(c, uSecond, leg * line(ax - .15, .008));
  } else if (uPattern < 3.5) {
    // Liberty Patina: weathered copper, a draped sash and a gilded torch hand
    float streak = step(.62, on(vec2(p.x * 38.0 + p.z * 38.0, p.y * 2.5)));
    c = mix(c, uAccent, streak * .55);
    float sash = torso * step(abs((p.y - .22) + p.x * .9), .055);
    c = mix(c, uSecond, sash);
    c = mix(c, uAccent, torso * line((p.y - .22) + p.x * .9 - .055, .006));
  } else if (uPattern < 4.5) {
    // Midnight Violet: neon piping along every seam
    float pipe = torso * front * line(p.x, .006) + torso * line(p.y - .06, .006) + leg * line(ax - .142, .007)
               + arm * line(p.y - .58, .006) + torso * front * step(.18, p.y) * step(p.y, .46) * line(ax - .1, .006)
               + torso * front * step(ax, .1) * line(p.y - .46, .006) + arm * line(ax - .74, .007) + leg * line(p.y + .74, .007);
    pipe = min(pipe, 1.0);
    c = mix(c, uSecond, torso * front * step(.18, p.y) * step(p.y, .46) * step(ax, .1));
    c = mix(c, uAccent, pipe);
    glow = pipe;
  } else if (uPattern < 5.5) {
    // Express Line: white subway tile, the line's colour band and a route bullet on the chest
    float row = floor(p.y / .03), off = mod(row, 2.0) * .5;
    vec2 tl = vec2(fract(p.x / .06 + off + p.z * 8.0), fract(p.y / .03));
    float grout = 1.0 - step(.08, tl.x) * step(tl.x, .96) * step(.12, tl.y) * step(tl.y, .92);
    c = mix(c, uSecond, grout * .8 * (1.0 - leg * .0));
    c = mix(c, uAccent, (torso + arm) * step(abs(p.y - .33), .035));
    c = mix(c, uTrim, (torso + arm) * step(abs(p.y - .285), .01));
    vec2 bc = vec2(p.x - .07, p.y - .46);
    float bullet = torso * front * step(length(bc), .042);
    c = mix(c, uAccent, bullet);
    c = mix(c, uBase, bullet * step(abs(bc.x), .007) * step(abs(bc.y), .026));           // the route number, a bold 1
    c = mix(c, uTrim, leg * line(ax - .14, .007));
  } else {
    // Gilded Age: black silk, gold pinstripes and a deco sunburst on the chest
    float pin = (torso + leg) * line(fract(p.x / .045) - .5, .035) + arm * line(fract(p.y / .045) - .5, .035);
    c = mix(c, uAccent, pin * .85);
    vec2 sc = vec2(p.x, p.y - .27);
    float r = length(sc), a = atan(sc.x, sc.y);
    float burst = torso * front * step(r, .15) * step(0.0, sc.y) * step(.5, fract(a * 9.0 / 3.14159));
    c = mix(c, uAccent, burst);
    c = mix(c, uBase, torso * front * step(r, .045) * step(0.0, sc.y));
    c = mix(c, uAccent, torso * front * line(r - .15, .005) * step(0.0, sc.y));
  }
  // a visor band across the eyes gives the blank head a face
  float visor = head * step(.02, p.z) * step(abs(p.y - .79), .021) * uVisorOn;
  c = mix(c, uVisor, visor);
  glow = max(glow, visor * uVisorGlow);
  // gloves and boots in their own colours; boots get a pale sole and a cuff
  c = mix(c, uGlove, hand);
  if (uPattern > 2.5 && uPattern < 3.5) c = mix(c, uTrim, hand * step(p.x, 0.0));         // Liberty: the torch hand is gilded
  c = mix(c, uBoot, boot);
  c = mix(c, mix(uTrim, uBoot, .2), boot * step(p.y, -.918));
  c = mix(c, uTrim, step(abs(p.y + .79), .012) * step(ax, .2));
  return c;
}`;

/** The suit uniforms, shared by the body and its joints. */
export function outfitUniforms() {
  return { uBase: { value: new THREE.Color() }, uSecond: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uTrim: { value: new THREE.Color() },
    uGlove: { value: new THREE.Color() }, uBoot: { value: new THREE.Color() }, uVisor: { value: new THREE.Color() }, uVisorOn: { value: 0 }, uVisorGlow: { value: 0 }, uPattern: { value: 0 }, uGlow: { value: 0 }, uTimeO: { value: 0 } };
}

/** Patch a toon material so it paints the outfit (and lights its glowing parts after dark). */
export function applyOutfit(mat, uniforms, joints = false) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = 'varying vec3 vRest;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRest = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float oglow; vec3 oc = outfit(vRest, oglow);
        diffuseColor.rgb = oc${joints ? ' * .82' : ''};`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += oc * oglow * uGlow;`);
  };
  mat.customProgramCacheKey = () => 'outfit' + (joints ? 'j' : '');
  mat.needsUpdate = true;
}
