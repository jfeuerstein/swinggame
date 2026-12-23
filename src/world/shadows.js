// Sun shadows.  The buildings around the camera are drawn a second time, from the sun, into a depth map, and
// the city's shaders ask it whether a point can see the sun.  A cast shadow is not a grey overlay: the wall or
// street drops into the hour's shade colour, the same one the shade side of a building gets, so long shadows across
// the avenues read as drawn, not rendered.
//
// Two maps, both centred a little ahead of the camera and snapped to whole texels so nothing shimmers as the hero
// moves.  The near one is drawn every frame and is fine enough that a shadow's edge on the roof you stand on is one
// clean line; the wide one carries the streets beyond, and as the city does not move it is only drawn again once the
// camera has gone some way.  Past its edges the far city simply goes unshadowed.
import * as THREE from 'three';

export const CASTER_LAYER = 2;
export const HERO_LAYER = 3; // the courier: in the near map only, which is drawn every frame

const NEAR = 84; // metres across the near map
const STEP = 24; // how far the wide map's centre moves before it is drawn again

export class SunShadow {
  constructor(env, { size = 2048, span = 720 } = {}) {
    this.env = env;
    this.size = size;
    const map = (across) => {
      const rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size), samples: 0 });
      rt.texture.generateMipmaps = false;
      // read through the GPU's own depth comparison: each look-up is already the blend of the four texels round it
      rt.depthTexture.compareFunction = THREE.LessEqualCompare;
      rt.depthTexture.magFilter = rt.depthTexture.minFilter = THREE.LinearFilter;
      const cam = new THREE.OrthographicCamera(-across / 2, across / 2, across / 2, -across / 2, 1, 4000);
      cam.layers.set(CASTER_LAYER);
      return { rt, cam, span: across, mat: new THREE.Matrix4(), at: new THREE.Vector3(1e9, 0, 0), sun: new THREE.Vector3(), age: 1e9 };
    };
    this.wide = map(span);
    this.near = map(NEAR);
    this.near.cam.layers.enable(HERO_LAYER);
    this.depthMat = new THREE.MeshDepthMaterial();
    this.depthMat.side = THREE.DoubleSide;
    const u = env.uniforms;
    u.uShadowMap.value = this.wide.rt.depthTexture;
    u.uShadowMat.value = this.wide.mat;
    u.uShadowNear.value = this.near.rt.depthTexture;
    u.uShadowNearMat.value = this.near.mat;
    u.uShadowTexel.value = 1 / size;
    this.enabled = true;
    this.hero = true; // whether the courier throws one
    this._c = new THREE.Vector3();
    this._f = new THREE.Vector3();
    this._li = new THREE.Matrix4();
    this._bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  }

  /** Mark an object (and everything under it) as casting into the sun's map. */
  static cast(obj) {
    obj.traverse((o) => {
      if (o.isMesh && !o.userData.noCast) o.layers.enable(CASTER_LAYER);
    });
  }

  setSize(size) {
    if (size === this.size) return;
    this.size = size;
    for (const m of [this.wide, this.near]) {
      m.rt.setSize(size, size);
      m.age = 1e9;
    }
    this.env.uniforms.uShadowTexel.value = 1 / size;
  }

  /** Point a map's camera down the sun's rays at `c`, snapped to whole texels. */
  _aim(m, c, sun) {
    const cam = m.cam;
    cam.up.set(Math.abs(sun.y) > 0.98 ? 1 : 0, Math.abs(sun.y) > 0.98 ? 0 : 1, 0);
    cam.position.copy(sun).multiplyScalar(2000);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    const lc = c.clone().applyMatrix4(this._li.copy(cam.matrixWorld).invert());
    const texel = m.span / this.size;
    lc.x = Math.round(lc.x / texel) * texel;
    lc.y = Math.round(lc.y / texel) * texel;
    lc.applyMatrix4(cam.matrixWorld);
    cam.position.copy(lc).addScaledVector(sun, 2000);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
    m.mat.copy(this._bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  }

  /** Draw the maps for this frame.  `camera` is the view camera; each map sits a third of its span ahead of it. */
  render(renderer, scene, camera) {
    const u = this.env.uniforms,
      sun = u.uSunDir.value;
    // with the sun nearly down there is nothing worth casting, and the long shadows would smear
    if (!this.enabled || sun.y < 0.06) {
      u.uShadowOn.value = 0;
      return;
    }
    const f = this._f;
    camera.getWorldDirection(f);
    f.y = 0;
    if (f.lengthSq() < 1e-4) f.set(0, 0, -1);
    f.normalize();
    // draw only the casters, all with one depth material
    const prevOverride = scene.overrideMaterial,
      prevBg = scene.background,
      prevFog = scene.fog,
      prevTarget = renderer.getRenderTarget();
    scene.overrideMaterial = this.depthMat;
    scene.background = null;
    scene.fog = null;
    this.near.cam.layers[this.hero ? 'enable' : 'disable'](HERO_LAYER);
    for (const m of [this.wide, this.near]) {
      const c = this._c.copy(camera.position).addScaledVector(f, m.span * 0.3);
      c.y = m === this.near ? Math.max(0, camera.position.y - 12) : 0;
      if (m === this.wide) {
        // the wide map holds until the camera has gone some way, the sun has moved, or streets have been built since
        m.age++;
        if (m.age < 40 && m.at.distanceTo(c) < STEP && m.sun.distanceTo(sun) < 0.004) continue;
        m.age = 0;
        m.at.copy(c);
        m.sun.copy(sun);
      }
      this._aim(m, c, sun);
      renderer.setRenderTarget(m.rt);
      renderer.clear(true, true, false);
      renderer.render(scene, m.cam);
    }
    renderer.setRenderTarget(prevTarget);
    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;
    scene.fog = prevFog;
    u.uShadowOn.value = 1;
  }

  dispose() {
    for (const m of [this.wide, this.near]) {
      m.rt.dispose();
      m.rt.depthTexture.dispose();
    }
    this.depthMat.dispose();
  }
}
