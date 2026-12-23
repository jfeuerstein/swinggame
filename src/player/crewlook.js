// How the crew is painted.  Each crew member is one textured model (generated with Tripo, fitted to the game rig by
// tools/blender/fit_tripo_crew.py).  Their material is a toon material patched here so they sit in the same picture
// as the city: the buildings' cast shadows (the sun shadow map from src/world/shadows.js), a shade that keeps the
// colour of the clothes, and a thin rim of sky light round the figure.
import { INK_GLSL } from '../world/sky.js';

const COMMON = /* glsl */ `
${INK_GLSL}
varying vec3 vWorldP;
`;

/** Patch a crew member's toon material. */
export function applyCrewLook(mat, envU) {
  const prev = mat.onBeforeCompile,
    key = mat.customProgramCacheKey; // keep what was patched before (keepColour)
  mat.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    Object.assign(sh.uniforms, envU);
    sh.vertexShader =
      'varying vec3 vWorldP;\n' +
      sh.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\n  vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          // a little more colour than the generator painted: nothing in the picture is stronger than the crew
          vec3 c = diffuseColor.rgb;
          float l = dot(c, vec3(.299, .587, .114));
          diffuseColor.rgb = clamp(mix(vec3(l), c, 1.18), 0.0, 1.0);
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
        // the courier is never lost in the dark: the shade keeps most of their colour, cooled by the hour
        outgoingLight = mix(outgoingLight, max(outgoingLight, diffuseColor.rgb * mix(vec3(.92, .8, .7), uShade * 1.4 + .45, .3)), shade * .85);
        // rim light: a thin edge of sky round the figure, strongest toward the sun, so it reads against any wall
        float fres = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        outgoingLight = mix(outgoingLight, mix(uDisc, uLow, .4), smoothstep(.62, .8, fres) * mix(.16, .5, smoothstep(-.1, .4, ndl)));
      }
      #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = function () {
    return key.call(this) + '|crewtex';
  };
  mat.needsUpdate = true;
}
