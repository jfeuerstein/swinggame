// Sun shadows.  The buildings around the camera are drawn a second time, from the sun, into a depth map, and
// the city's shaders ask it whether a point can see the sun.  In the print a cast shadow is not a grey
// overlay: the wall or street drops into the shade ink, with the same hatching the shade side of a building
// gets, so long shadows across the avenues read as drawn, not rendered.
//
// One map, centred a little ahead of the camera and snapped to whole texels so it never shimmers as the hero
// moves; it fades out toward its edges, so the far city simply goes unshadowed.
import * as THREE from 'three';

export const CASTER_LAYER = 2;

export class SunShadow {
  constructor(env, { size = 2048, span = 720 } = {}) {
    this.env = env;
    this.size = size;
    this.span = span;
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size), samples: 0 });
    this.rt.texture.generateMipmaps = false;
    this.cam = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 1, 4000);
    this.cam.layers.set(CASTER_LAYER);
    this.depthMat = new THREE.MeshDepthMaterial();
    this.depthMat.side = THREE.DoubleSide;
    const u = env.uniforms;
    u.uShadowMap = { value: this.rt.depthTexture };
    u.uShadowMat = { value: new THREE.Matrix4() };
    u.uShadowOn = { value: 0 };
    u.uShadowTexel = { value: 1 / size };
    this.enabled = true;
    this._c = new THREE.Vector3();
    this._f = new THREE.Vector3();
    this._l = new THREE.Matrix4();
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
    this.rt.setSize(size, size);
    this.env.uniforms.uShadowTexel.value = 1 / size;
  }

  /** Draw the map for this frame.  `camera` is the view camera; the map sits a third of its span ahead of it. */
  render(renderer, scene, camera) {
    const u = this.env.uniforms;
    if (!this.enabled) {
      u.uShadowOn.value = 0;
      return;
    }
    const sun = u.uSunDir.value;
    // with the sun nearly down there is nothing worth casting, and the long shadows would smear
    if (sun.y < 0.06) {
      u.uShadowOn.value = 0;
      return;
    }
    const c = this._c,
      f = this._f;
    camera.getWorldDirection(f);
    f.y = 0;
    if (f.lengthSq() < 1e-4) f.set(0, 0, -1);
    f.normalize();
    c.copy(camera.position).addScaledVector(f, this.span * 0.3);
    c.y = 0;
    // a light-space basis; the centre is snapped to whole texels in it
    const cam = this.cam;
    cam.up.set(Math.abs(sun.y) > 0.98 ? 1 : 0, Math.abs(sun.y) > 0.98 ? 0 : 1, 0);
    cam.position.copy(sun).multiplyScalar(2000);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    const li = this._li.copy(cam.matrixWorld).invert();
    const lc = c.clone().applyMatrix4(li);
    const texel = this.span / this.size;
    lc.x = Math.round(lc.x / texel) * texel;
    lc.y = Math.round(lc.y / texel) * texel;
    lc.applyMatrix4(cam.matrixWorld);
    cam.position.copy(lc).addScaledVector(sun, 2000);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
    u.uShadowMat.value.copy(this._bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // draw only the casters, all with one depth material
    const prevOverride = scene.overrideMaterial,
      prevBg = scene.background,
      prevFog = scene.fog;
    scene.overrideMaterial = this.depthMat;
    scene.background = null;
    scene.fog = null;
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    renderer.clear(true, true, false);
    renderer.render(scene, cam);
    renderer.setRenderTarget(prevTarget);
    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;
    scene.fog = prevFog;
    u.uShadowOn.value = 1;
  }

  dispose() {
    this.rt.dispose();
    this.rt.depthTexture.dispose();
    this.depthMat.dispose();
  }
}
