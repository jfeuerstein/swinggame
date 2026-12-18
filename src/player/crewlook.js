// How the crew is painted.  Each crew member is one textured model (generated with Tripo, fitted to the game rig by
// tools/blender/fit_tripo_crew.py).  Their material is a toon material patched here so they sit in the same picture
// as the city: a few brush strokes over the painted texture, the buildings' cast shadows (the sun shadow map from
// src/world/shadows.js), print hatching in the shade and a rim of sky light round the figure.
import { INK_GLSL } from '../world/sky.js';

const COMMON = /* glsl */ `
${INK_GLSL}
varying vec3 vRest;
varying vec3 vWorldP;
float cline(float d, float w){ float a = fwidth(d) * 1.2 + 1e-4; return 1.0 - smoothstep(w - a, w + a, abs(d)); }
`;

/**
 * Patch a crew member's toon material.  restK scales the mesh's stored positions to metres (the files are
 * quantised, so `position` is in the quantiser's units), which keeps the brush strokes the same size on everyone.
 */
export function applyCrewLook(mat, envU, restK = 1) {
  const prev = mat.onBeforeCompile,
    key = mat.customProgramCacheKey; // keep what was patched before (keepComic)
  mat.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    Object.assign(sh.uniforms, envU);
    sh.uniforms.uRestK = { value: restK };
    sh.vertexShader =
      'uniform float uRestK;\nvarying vec3 vRest;\nvarying vec3 vWorldP;\n' +
      sh.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRest = position * uRestK;')
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n  vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          // a little more ink in the colour than the generator painted, and brush strokes laid along the body
          vec3 c = diffuseColor.rgb;
          float l = dot(c, vec3(.299, .587, .114));
          c = clamp(mix(vec3(l), c, 1.12), 0.0, 1.0);
          float pv = paintAt(vec2((vRest.x + vRest.z * .8) * 11.0, vRest.y * 6.0));
          diffuseColor.rgb = painted(c, pv, .35);
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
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
        // rim light: a soft edge of sky colour round the figure, so it reads against any wall, and with the print on
        // a crisp coloured kicker as the films light their heroes: cool and saturated on the shade side, hot on the sun side
        float fres = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        outgoingLight += mix(uLit, uZen, .45) * pow(fres, 3.0) * .24 * (1.0 - uNight * .4);
        float band = smoothstep(.6, .68, fres) * uPrint;
        vec3 kick = mix(mix(uZen * 1.4, vec3(1.0, .35, .8), .42), uDisc * 1.1, smoothstep(-.1, .35, ndl));
        outgoingLight = mix(outgoingLight, kick, band * .5 * (1.0 - uNight * .2));
      }
      #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = function () {
    return key.call(this) + '|crewtex';
  };
  mat.needsUpdate = true;
}

/** Scale from a geometry's stored positions to metres, from its height (the crew stand about 1.75 m tall). */
export function restScale(geometry, metres = 1.75) {
  geometry.computeBoundingBox();
  const b = geometry.boundingBox;
  return metres / Math.max(b.max.y - b.min.y, 1e-6);
}
