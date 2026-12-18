// Poster-style materials for everything that is not a building: three-step
// toon shading, a screen-space ink outline, and the fixed "spot inks" used by
// gameplay objects and the UI (these do not change with the district palette).
import * as THREE from 'three';

export const INK = { paper: '#f6ead0', ink: '#161c36', red: '#e8452c', gold: '#f5b83d', orange: '#f08a3c', teal: '#39c9bd', mint: '#7fdca4' };
export const inkHex = (name) => parseInt(INK[name].slice(1), 16);

let grad = null;
function gradient() {
  if (grad) return grad;
  grad = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 200, 200, 200, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter;
  grad.generateMipmaps = false;
  grad.needsUpdate = true;
  return grad;
}
/** Toon material for the comic layer (the hero, markers, pickups, drones): kept out of the district media. */
export function toonMaterial(opts = {}) {
  return keepComic(new THREE.MeshToonMaterial({ gradientMap: gradient(), ...opts }));
}

// The district media (src/world/media.js) reprint the city in the print pass.  What belongs to the comic layer (the
// hero, the markers and spot inks, the hero's motion graphics and lettering) leaves alpha 0 in the print target,
// which the pass reads as "leave this in the comic print".  Opaque materials write it; blended ones (sprites, ghosts)
// keep their normal colour blend and wipe the target's alpha by their own coverage instead.
const comicMats = new WeakSet();
const ALPHA0 = (src) => src.replace(/\}\s*$/, '  gl_FragColor.a = 0.0;\n}');
export function keepComic(mat) {
  if (!mat || comicMats.has(mat)) return mat;
  comicMats.add(mat);
  if (mat.transparent) {
    Object.assign(mat, {
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
  } else if (mat.isShaderMaterial) mat.fragmentShader = ALPHA0(mat.fragmentShader);
  else {
    const prev = mat.onBeforeCompile,
      key = mat.customProgramCacheKey;
    mat.onBeforeCompile = function (sh, r) {
      prev.call(this, sh, r);
      sh.fragmentShader = ALPHA0(sh.fragmentShader);
    };
    mat.customProgramCacheKey = function () {
      return key.call(this) + '|comic';
    };
  }
  mat.needsUpdate = true;
  return mat;
}
// The hero's own body is comic too, unless the player has picked a plate (src/game/plates.js): then it writes the
// plate's alpha (heroUniforms.uHeroA, 0.5) and the print pass prints the hero in that medium (src/player/mediumpass.js).
export const heroUniforms = { uHeroA: { value: 0 } };
const heroMats = new WeakSet();
const HEROA = (src) => 'uniform float uHeroA;\n' + src.replace('gl_FragColor.a = 0.0;', 'gl_FragColor.a = uHeroA;');
export function keepHero(mat) {
  if (!mat || heroMats.has(mat) || mat.transparent) return keepComic(mat);
  keepComic(mat);
  heroMats.add(mat);
  if (mat.isShaderMaterial) {
    mat.uniforms.uHeroA = heroUniforms.uHeroA;
    mat.fragmentShader = HEROA(mat.fragmentShader);
  } else {
    const prev = mat.onBeforeCompile,
      key = mat.customProgramCacheKey;
    mat.onBeforeCompile = function (sh, r) {
      prev.call(this, sh, r);
      sh.uniforms.uHeroA = heroUniforms.uHeroA;
      sh.fragmentShader = HEROA(sh.fragmentShader);
    };
    mat.customProgramCacheKey = function () {
      return key.call(this) + '|hero';
    };
  }
  mat.needsUpdate = true;
  return mat;
}
/** keepComic for every material under an object (clones lose the patch, so call this after cloning). */
export function keepComicTree(root) {
  root.traverse((o) => {
    if (o.material) for (const m of [].concat(o.material)) keepComic(m);
  });
  return root;
}

// outline width is set in screen space so figures stay readable at any distance
export const outlineUniforms = { uW: { value: 0.006 }, uAspect: { value: 0.5 }, uPrintO: { value: 0 }, uBoilO: { value: 0 } };
export function setOutlineViewport(w, h, px = 2.4) {
  outlineUniforms.uW.value = (2 * px) / h;
  outlineUniforms.uAspect.value = w / h;
}

/** near > 0: fragments closer to the camera than this are not drawn (for props the camera can fly through).
 *  uniforms.uPush > 0 sets the hull back by that many metres (for detailed meshes with deep folds). */
export function outlineMaterial(color, near = 0, comic = false) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    fog: false,
    uniforms: {
      uW: outlineUniforms.uW,
      uAspect: outlineUniforms.uAspect,
      uPrintO: outlineUniforms.uPrintO,
      uBoilO: outlineUniforms.uBoilO,
      uColor: { value: new THREE.Color(color) },
      uScale: { value: 1 },
      uNear: { value: near },
      uPush: { value: 0 },
    },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      uniform float uW, uAspect, uScale, uPrintO, uBoilO, uPush;
      varying float vDepth;
      void main(){
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        // three.js flips normals for back-side materials (FLIP_SIDED); the hull must grow along the real normal
        #ifdef FLIP_SIDED
          transformedNormal = -transformedNormal;
        #endif
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        // uPush (metres) sets the hull's depth back from the camera (not its place on screen), so creases and folds in a detailed mesh do not
        // show it through as blots; the silhouette, where the hull is behind the body anyway, keeps its line
        if (uPush > 0.0) { vec4 q = projectionMatrix * vec4(mvPosition.xy, mvPosition.z - uPush, 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }
        vec2 n = normalize(transformedNormal.xy + vec2(1e-5));
        float w = uW * uScale * clamp(14.0 / max(gl_Position.w, 0.1), 0.45, 1.6);
        // a brush, not a plotter: the line swells and thins around the figure, and redraws on twos
        float pen = .5 + .5 * sin(dot(position, vec3(13.1, 7.7, 11.3)) + uBoilO * 1.7);
        w *= mix(1.0, .55 + .95 * pen, uPrintO);
        gl_Position.xy += n * vec2(w / uAspect, w) * gl_Position.w;
        vDepth = gl_Position.w;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uNear; varying float vDepth; void main(){ if (vDepth < uNear) discard; gl_FragColor = vec4(uColor, 1.0);
      #include <colorspace_fragment>
    }`,
  });
  return comic ? keepComic(mat) : mat;
}

/** Adds an inverted-hull ink outline to every mesh under `root`. Returns the shared material. */
export function addOutline(root, color = INK.ink, scale = 1) {
  const mat = outlineMaterial(color, 0, true);
  mat.uniforms.uScale.value = scale;
  const list = [];
  root.traverse((o) => {
    if ((o.isMesh || o.isSkinnedMesh) && !o.userData.outline) list.push(o);
  });
  for (const m of list) {
    let twin;
    if (m.isSkinnedMesh) {
      twin = new THREE.SkinnedMesh(m.geometry, mat);
      twin.bind(m.skeleton, m.bindMatrix);
    } else twin = new THREE.Mesh(m.geometry, mat);
    twin.position.copy(m.position);
    twin.quaternion.copy(m.quaternion);
    twin.scale.copy(m.scale);
    twin.frustumCulled = false;
    twin.userData.outline = true;
    m.userData.twin = twin; // so hiding a piece can hide its outline too
    m.parent.add(twin);
  }
  return mat;
}
