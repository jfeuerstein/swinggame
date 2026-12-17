// How the crew is painted.  Every material on the hero is a toon material patched here so it sits in the same
// picture as the city: brush strokes laid over the flat colour, the buildings' cast shadows (the sun shadow map
// from src/world/shadows.js), print hatching in the shade and a rim of sky light round the figure.
//
// The hoodie's design is painted from the rest pose, so stripes and prints stay put while the body animates.
// The hero's positions are not quantised (tools/blender/optimize_glb.mjs), so `position` is the bind pose in
// metres, glTF axes: y up from the soles (crown ~1.85), +z forward, arms out along x in a T at y ~1.44, z ~-.065.
// Landmarks: shoulder seam |x| ~.2, wrist |x| ~.74, chest front z ~.12, hem y ~.88, neck y ~1.47.
//
// The face is a mask (R ink, G eye whites, B iris) in a 2 x 2 atlas of four faces drawn in Blender
// (tools/blender/make_hoodie_cast.py); the skin and eye colours come from the crew member.
import * as THREE from 'three';
import { INK_GLSL } from '../world/sky.js';

const COMMON = /* glsl */ `
${INK_GLSL}
uniform vec3 uHoodie, uSecond, uTrim, uSkin, uIris, uInkC;
uniform float uPattern, uDenim;
uniform vec2 uFaceOff;
uniform sampler2D uFaceMap;
varying vec3 vRest;
varying vec3 vWorldP;
varying vec2 vFaceUv;
float cline(float d, float w){ float a = fwidth(d) * 1.2 + 1e-4; return 1.0 - smoothstep(w - a, w + a, abs(d)); }
vec3 hoodieDesign(vec3 p){
  float ax = abs(p.x);
  float sleeve = smoothstep(.19, .205, ax) * step(1.28, p.y);
  float torso = 1.0 - sleeve;
  float hood = step(1.5, p.y) * step(ax, .2);
  vec3 c = uHoodie;
  if (uPattern < .5) {
  } else if (uPattern < 1.5) {
    // raglan: the sleeves and a yoke cut on the diagonal from the collar to the armpit
    float rag = step(.075 + (1.47 - p.y) * 1.15, ax) * step(1.2, p.y) * (1.0 - hood);
    c = mix(c, uSecond, max(rag, sleeve));
  } else if (uPattern < 2.5) {
    // a wide band round the chest and the forearms, edged in a pinline
    float band = torso * (1.0 - hood) * step(abs(p.y - 1.31), .045) + sleeve * step(abs(ax - .47), .035);
    c = mix(c, uSecond, band);
    c = mix(c, uTrim, torso * (1.0 - hood) * cline(abs(p.y - 1.31) - .045, .005) + sleeve * cline(abs(ax - .47) - .035, .005));
  } else if (uPattern < 3.5) {
    // two stripes down the outside of each sleeve, and down the back of the hood
    float a = atan(p.y - 1.441, p.z + .065);
    float s = cline(a - 1.35, .07) + cline(a - 1.79, .07);
    c = mix(c, uSecond, min(1.0, sleeve * s + hood * (cline(p.x - .028, .009) + cline(p.x + .028, .009)) * step(p.z, -.02)));
  } else if (uPattern < 4.5) {
    // colour block: the lower body and the forearms in the second colour, a trim line where they meet
    float low = torso * step(p.y, 1.13) + sleeve * step(.56, ax);
    c = mix(c, uSecond, low);
    c = mix(c, uTrim, torso * cline(p.y - 1.13, .006) + sleeve * cline(ax - .56, .006));
  } else if (uPattern < 5.5) {
    // a print on the left of the chest: a little skyline under a moon
    vec2 q = vec2(p.x - .075, p.y - 1.23);
    float front = step(.0, p.z) * torso;
    float i = floor((q.x + .06) / .024), fx = fract((q.x + .06) / .024);
    float h = .025 + .05 * fract(sin(i * 12.9898) * 43758.5453);
    float bars = step(abs(q.x), .06) * step(0.0, q.y) * step(q.y, h) * step(.12, fx) * step(fx, .88);
    float base = step(abs(q.x), .07) * step(abs(q.y + .008), .004);
    float moon = step(length(q - vec2(.035, .11)), .016) * (1.0 - step(length(q - vec2(.027, .116)), .014));
    c = mix(c, uSecond, front * max(max(bars, base), moon));
  } else {
    // halftone fade: dots of the second colour, growing toward the hem and the cuffs
    float v = torso * (1.0 - hood) * smoothstep(1.32, .9, p.y) + sleeve * smoothstep(.42, .72, ax);
    vec2 g = vec2(p.x + p.z * .7, p.y) / .026; g = vec2(g.x + g.y, g.x - g.y) * .7071;
    float d = length(fract(g) - .5), fw = fwidth(d);
    c = mix(c, uSecond, (1.0 - smoothstep(-fw, fw, d - .5 * sqrt(v))) * step(.03, v));
  }
  return c;
}
`;

// kind -> [how strongly the brush strokes show, stroke direction squash]
const KIND = { hoodie: 0, cloth: 1, pants: 2, hair: 3, skin: 4, face: 5, hard: 6 };

/** The crew colours shared by every material on the hero. */
export function crewUniforms() {
  return { uHoodie: { value: new THREE.Color() }, uSecond: { value: new THREE.Color() }, uTrim: { value: new THREE.Color() },
    uSkin: { value: new THREE.Color() }, uIris: { value: new THREE.Color() }, uInkC: { value: new THREE.Color('#1d1412') },
    uPattern: { value: 0 }, uDenim: { value: 0 }, uFaceOff: { value: new THREE.Vector2() }, uFaceMap: { value: null } };
}

/** Patch a toon material on the hero.  kind: hoodie, cloth, pants, hair, skin, face or hard (shoes, bags). */
export function applyCrewLook(mat, kind, crewU, envU) {
  const k = KIND[kind] ?? 1;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, envU, crewU);
    sh.vertexShader = 'varying vec3 vRest;\nvarying vec3 vWorldP;\nvarying vec2 vFaceUv;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRest = position; vFaceUv = uv;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n  vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${k === 0 ? 'diffuseColor.rgb = hoodieDesign(vRest);' : ''}
        ${k === 5 ? `{ vec3 m = texture2D(uFaceMap, vFaceUv + uFaceOff).rgb;
          vec3 fc = mix(uSkin, vec3(.95, .93, .88), m.g);
          fc = mix(fc, uIris, m.b);
          diffuseColor.rgb = mix(fc, uInkC, m.r); }` : ''}
        ${k === 2 ? `// denim: a fine diagonal twill and an outseam of gold stitching
          if (uDenim > .5) {
            float tw = cline(fract((vRest.x * .7 + vRest.y) / .006) - .5, .18);
            diffuseColor.rgb *= 1.0 - tw * .08;
            float seam = cline(abs(vRest.x) - .155, .0025) * step(vRest.y, .95) * step(.5, fract(vRest.y / .012));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .66, .32), seam * .7);
          }` : ''}
        {
          // brush strokes, laid along the body (hair: down the strands)
          vec2 bp = ${k === 3 ? 'vec2((vRest.x + vRest.z) * 34.0, vRest.y * 7.0)' : 'vec2((vRest.x + vRest.z * .8) * 11.0, vRest.y * 6.0)'};
          float pv = paintAt(bp);
          diffuseColor.rgb = painted(diffuseColor.rgb, pv, ${['.75', '.6', '.55', '.9', '.35', '.3', '.4'][k]});
          ${k <= 2 ? 'diffuseColor.rgb *= .97 + .06 * hash(floor(vRest.xy * 900.0 + vRest.z * 600.0));       // the knit' : ''}
        }`)
      .replace('#include <opaque_fragment>', `{
        // the buildings' shadows: take the sun out where the shadow map says a building is in the way
        vec3 nW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        float sunV = sunLight(vWorldP, nW);
        outgoingLight -= reflectedLight.directDiffuse * (1.0 - sunV) * .7;
        float ndl = 1.0;
        #if NUM_DIR_LIGHTS > 0
          ndl = dot(normal, directionalLights[0].direction);
        #endif
        float shade = 1.0 - min(smoothstep(-.05, .2, ndl), sunV);
        // print hatching in the shade, locked to the screen like the rest of the print
        vec2 sp = gl_FragCoord.xy / (uPx * 3.2);
        float hl = cline(fract((sp.x + sp.y) * .5 + fract(uBoil * .37) * .3) - .5, .17);
        outgoingLight = mix(outgoingLight, outgoingLight * .55 + uShade * .12, hl * shade * mix(.35, .6, uPrint));
        // rim light: a thin edge of sky colour round the figure, so it reads against any wall
        float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        outgoingLight += mix(uLit, uZen, .45) * rim * ${k === 5 || k === 4 ? '.22' : '.3'} * (1.0 - uNight * .4);
      }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'crew' + k;
  mat.needsUpdate = true;
}
