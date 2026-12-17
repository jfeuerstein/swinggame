// Motion graphics in the poster's language: speed lines that stream out from where
// you are heading, printed rings and cracks where you land, a paper star where a line
// bites, and a print-misregistration flash (the ink layers jump apart) on big moments.
import * as THREE from 'three';
import { INK_GLSL } from '../world/sky.js';
import { INK } from '../core/toon.js';
import { lineUniforms } from '../world/inklines.js';

const N_LINES = 56;

export class SpeedLines {
  constructor(scene) {
    const seed = new Float32Array(N_LINES * 4 * 3), q = new Float32Array(N_LINES * 4 * 2), idx = [];
    let s = 1234567;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N_LINES; i++) {
      const a = r(), b = r(), c = r();
      for (let k = 0; k < 4; k++) { seed.set([a, b, c], (i * 4 + k) * 3); }
      q.set([0, -1, 1, -1, 1, 1, 0, 1], i * 8);
      const o = i * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_LINES * 12), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    g.setAttribute('aQ', new THREE.BufferAttribute(q, 2));
    g.setIndex(idx);
    this.uniforms = { uVP: { value: new THREE.Vector2() }, uAmt: { value: 0 }, uT: { value: 0 }, uCol: { value: new THREE.Color(INK.paper) }, uInk: { value: new THREE.Color(INK.ink) }, uRes: lineUniforms.uRes, uPr: { value: 1 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false,
      vertexShader: /* glsl */ `attribute vec3 aSeed; attribute vec2 aQ; uniform vec2 uVP, uRes; uniform float uAmt, uT, uPr; varying vec2 vQ;
        void main(){
          float asp = uRes.x / uRes.y;
          // fewer lines at low intensity: each line has a threshold
          if (aSeed.y * .75 + .05 > uAmt) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          float ang = aSeed.x * 6.2832; vec2 dir = vec2(cos(ang), sin(ang));
          float ph = fract(aSeed.y * 3.7 + uT * (.9 + aSeed.z * .9));
          // spread over an ellipse the shape of the screen, so streaks hug every edge and leave the middle clear
          float r0 = mix(.5, 1.35, ph);
          float len = (.18 + .36 * aSeed.z) * (.5 + uAmt) * (.6 + ph);
          vec2 e = normalize(dir * vec2(asp, 1.0));
          vec2 p = uVP * vec2(asp, 1.0) + dir * vec2(asp, 1.0) * r0 + e * len * aQ.x;
          dir = e;
          float w = (3.6 + 4.0 * aSeed.z) * uPr / uRes.y * (1.0 - abs(aQ.x * 2.0 - 1.0) * .75);
          p += vec2(-dir.y, dir.x) * aQ.y * w;
          vQ = aQ; gl_Position = vec4(p.x / asp, p.y, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `uniform vec3 uCol, uInk; varying vec2 vQ;
        void main(){ gl_FragColor = vec4(abs(vQ.y) > .45 ? uInk : uCol, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1000;
    scene.add(this.mesh);
    this.amt = 0; this.burst = 0;
  }

  update(dt, camera, player, tier, active, pr = 1) {
    this.uniforms.uPr.value = pr;
    const v = player.vel, sp = v.length();
    let want = active ? Math.max(0, Math.min(1, (sp - 30) / 26)) : 0;
    if (active && player.diving) want = Math.max(want, Math.min(1, -v.y / 30));
    this.burst = Math.max(0, this.burst - dt * 2.2);
    want = Math.min(1, want + this.burst);
    this.amt += (want - this.amt) * (1 - Math.exp(-6 * dt));
    this.uniforms.uAmt.value = this.amt * (this.scale === undefined ? 1 : this.scale);
    this.uniforms.uT.value += dt * (0.6 + this.amt * 0.9);
    this.mesh.visible = this.amt > 0.02;
    if (sp > 1) {
      const p = (this._p ||= new THREE.Vector3()).copy(v).multiplyScalar(80 / sp).add(camera.position).project(camera);
      const behind = (this._d ||= new THREE.Vector3()).copy(v).dot(camera.getWorldDirection(this._f ||= new THREE.Vector3())) < 0;
      const tx = behind ? 0 : Math.max(-0.9, Math.min(0.9, p.x)), ty = behind ? 0 : Math.max(-0.9, Math.min(0.9, p.y));
      const u = this.uniforms.uVP.value, k = Math.min(1, dt * 8);
      u.x += (tx - u.x) * k; u.y += (ty - u.y) * k;
    }
    this.uniforms.uCol.value.set(tier >= 5 ? INK.red : tier >= 3 ? INK.gold : INK.paper);
  }
}

/** Printed decals: landing rings, impact cracks, and the star where a line bites. */
export class Decals {
  constructor(scene, env) {
    this.scene = scene;
    const flat = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
    const card = new THREE.PlaneGeometry(2, 2);
    const mk = (geo, frag, billboard) => {
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: { ...env.uniforms, uK: { value: 0 }, uSeed: { value: 0 }, uInk: { value: new THREE.Color(INK.ink) }, uPaper: { value: new THREE.Color(INK.paper) } },
        polygonOffset: !billboard, polygonOffsetFactor: -7, polygonOffsetUnits: -7, depthWrite: false,
        vertexShader: billboard
          ? `varying vec2 vP; void main(){ vP = position.xy; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); float s = length(modelMatrix[0].xyz); mv.xy += position.xy * s; gl_Position = projectionMatrix * mv; }`
          : `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `precision highp float; uniform float uK, uSeed; uniform vec3 uInk, uPaper; varying vec2 vP;
          ${INK_GLSL}
          void main(){ ${frag}
            #include <colorspace_fragment>
          }`,
      }));
      m.visible = false; m.frustumCulled = false; m.renderOrder = 8;
      scene.add(m);
      return { m, t: 0, dur: 1 };
    };
    // expanding ring that thins to nothing
    const RING = `float r = length(vP), w = mix(.22, .02, uK), aa = fwidth(r) * 1.2;
      float a = smoothstep(1.0 - w - aa, 1.0 - w, r) - smoothstep(1.0 - aa, 1.0, r); if (a < .5) discard; gl_FragColor = vec4(mix(uDeep, uInk, .5), 1.0);`;
    // starburst crack that dissolves through a halftone
    const CRACK = `float r = length(vP), a = atan(vP.y, vP.x);
      float rays = abs(fract(a * 1.4324 + uSeed) - .5);            // 9 rays
      float jag = .035 + .02 * sin(r * 30.0 + uSeed * 9.0);
      float on = step(rays, jag * (1.2 - r)) * step(r, .95) + step(r, .16);
      if (on < .5 || halftone(1.0 - smoothstep(.55, 1.0, uK)) < .5) discard;
      gl_FragColor = vec4(mix(uDeep, uInk, .6), 1.0);`;
    // eight-point paper star with an ink rim
    const STAR = `float r = length(vP), a = atan(vP.y, vP.x); float e = mix(.45, 1.0, pow(abs(cos(a * 4.0)), 6.0)) * (1.0 - uK * .3);
      if (r > e) discard; gl_FragColor = vec4(r > e - .14 ? uInk : uPaper, 1.0);`;
    this.rings = [0, 1, 2, 3, 4].map(() => mk(flat, RING));
    this.cracks = [0, 1].map(() => mk(flat, CRACK));
    this.stars = [0, 1, 2].map(() => mk(card, STAR, true));
    this.i = { rings: 0, cracks: 0, stars: 0 };
  }

  _take(kind) { const list = this[kind], d = list[this.i[kind] % list.length]; this.i[kind]++; return d; }

  ring(x, y, z, size = 3) { const d = this._take('rings'); d.t = 0; d.dur = 0.42; d.size = size; d.m.position.set(x, y + 0.05, z); d.m.visible = true; }
  crack(x, y, z, size = 3) { const d = this._take('cracks'); d.t = 0; d.dur = 1.8; d.m.position.set(x, y + 0.04, z); d.m.scale.setScalar(size); d.m.rotation.y = Math.random() * 6.28; d.m.material.uniforms.uSeed.value = Math.random(); d.m.visible = true; }
  star(pos, size = 1.2) { const d = this._take('stars'); d.t = 0; d.dur = 0.22; d.size = size; d.m.position.copy(pos); d.m.visible = true; }

  update(dt) {
    for (const d of this.rings) if (d.m.visible) { d.t += dt; const k = d.t / d.dur; if (k >= 1) d.m.visible = false; else { d.m.scale.setScalar(0.5 + d.size * (1 - (1 - k) * (1 - k))); d.m.material.uniforms.uK.value = k; } }
    for (const d of this.cracks) if (d.m.visible) { d.t += dt; const k = d.t / d.dur; if (k >= 1) d.m.visible = false; else d.m.material.uniforms.uK.value = k; }
    for (const d of this.stars) if (d.m.visible) { d.t += dt; const k = d.t / d.dur; if (k >= 1) d.m.visible = false; else { d.m.scale.setScalar(d.size * (0.35 + 0.9 * Math.sin(k * Math.PI * 0.5))); d.m.material.uniforms.uK.value = k; } }
  }
}

/** Print misregistration: for a moment the ink layers jump apart and settle back. */
export class Misprint {
  // The print pass.  With the comic print on, every frame goes through it: the scene is drawn to a target
  // with its depth, and the composite separates the cyan and magenta plates by how far each pixel is from
  // the hero's depth (a misregistered page instead of depth of field, so the hero stays crisp), and lays
  // Ben-Day dots into the highlights.  A hit (perfect release, strike, hard landing) is a spike of the
  // same slip.  With the print off the scene draws straight to the screen and only hits use the pass.
  constructor(renderer) {
    this.renderer = renderer; this.t = 0; this.dur = 0.3; this.amp = 0; this.rt = null; this.scale = 1;
    this.print = false; this.heroZ = 10;
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tMap: { value: null }, tDepth: { value: null }, uOff: { value: new THREE.Vector2() }, uZoom: { value: 0 }, uPrint: { value: 0 },
        uHeroZ: { value: 10 }, uNear: { value: 0.4 }, uFar: { value: 26000 }, uRes: { value: new THREE.Vector2(1, 1) }, uPx: { value: 1 },
        uPaper: { value: new THREE.Color(INK.paper) } },
      depthTest: false, depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `uniform sampler2D tMap, tDepth; uniform vec2 uOff, uRes; uniform float uZoom, uPrint, uHeroZ, uNear, uFar, uPx; uniform vec3 uPaper;
        varying vec2 vUv;
        void main(){
          vec2 uv = (vUv - .5) * (1.0 - uZoom) + .5;
          vec3 base = texture2D(tMap, uv).rgb;
          // how far out of focus, in stops of distance from the hero (the hero's own depth stays in register)
          float d = texture2D(tDepth, uv).x;
          float z = (uNear * uFar) / (uFar - d * (uFar - uNear));
          float stops = abs(log2(max(z, .3) / max(uHeroZ, 1.5)));
          // the midground stays nearly in register; the plates part properly only well behind (or in front of) the hero
          float reg = smoothstep(1.0, 4.6, stops) * uPrint;
          vec2 px = uPx / uRes;
          // the cyan plate slips up-left and the magenta plate down-right, as on a badly registered press
          vec2 oc = vec2(-1.0, .6) * px * 1.1 * reg + uOff * .9, om = vec2(1.0, -.45) * px * 1.1 * reg - uOff;
          float r = texture2D(tMap, uv + oc).r, g = texture2D(tMap, uv + om).g;
          vec3 c = vec3(r, g, base.b);
          // Ben-Day dots in the light: a 45 degree screen locked to the page, dots growing into the highlights
          float L = dot(c, vec3(.2126, .7152, .0722));
          vec2 q = gl_FragCoord.xy / (uPx * 5.0); q = vec2(q.x + q.y, q.x - q.y) * .7071;
          float rr = length(fract(q) - .5);
          // ink dots carry the falloff of the light (mid tones), the brightest highlights stay clean paper-white
          float mid = smoothstep(.12, .3, L) * (1.0 - smoothstep(.55, .85, L));
          // the print texture lives away from the focus, like the films' backgrounds; around the hero the page stays clean
          float away = .25 + .75 * smoothstep(.1, 1.0, reg);
          float dotm = 1.0 - smoothstep(-.05, .05, rr - .36 * sqrt(mid * away));
          c *= 1.0 - dotm * mid * .15 * away * uPrint;
          c = mix(c, c * 1.06 + .02, smoothstep(.7, .95, L) * uPrint);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat));
  }
  hit(amp = 1, dur = 0.32) {
    amp *= this.scale;            // reduced motion turns the print slip down (or off)
    if (amp > 0.01 && amp >= this.amp * (1 - this.t / this.dur)) { this.amp = amp; this.t = 0; this.dur = dur; }
  }
  get active() { return this.t < this.dur && this.amp > 0; }
  /** The offscreen target (colour and depth) is sized ahead of time, never on the frame of the first hit. */
  _target() {
    const r = this.renderer, size = r.getDrawingBufferSize(this._s ||= new THREE.Vector2());
    if (!this.rt || this.rt.width !== size.x || this.rt.height !== size.y) {
      if (this.rt) this.rt.setSize(size.x, size.y);
      else {
        this.rt = new THREE.WebGLRenderTarget(size.x, size.y, { samples: 4, depthTexture: new THREE.DepthTexture(size.x, size.y) });
        this.rt.texture.colorSpace = THREE.SRGBColorSpace;
      }
    }
    return size;
  }
  /** Allocate the target and compile the pass at load time. */
  warm() { this._target(); this.mat.uniforms.tMap.value = this.rt.texture; this.mat.uniforms.tDepth.value = this.rt.depthTexture; this.renderer.compile(this.scene, this.cam); }
  render(scene, camera, dt) {
    const r = this.renderer;
    if ((this._chk = (this._chk || 0) + 1) % 30 === 0) this._target();      // follow resizes in quiet frames
    const hit = this.active;
    if (!hit && !this.print) { r.render(scene, camera); return; }
    if (hit) this.t += dt;
    const size = this._target(), u = this.mat.uniforms;
    const k = hit ? Math.max(0, 1 - this.t / this.dur) : 0, e = k * k * this.amp;
    u.uOff.value.set((7 / size.x) * e * r.getPixelRatio(), (-4 / size.y) * e * r.getPixelRatio());
    u.uZoom.value = 0.018 * e;
    u.uPrint.value = this.print ? 1 : 0;
    u.uHeroZ.value = this.heroZ; u.uNear.value = camera.near; u.uFar.value = camera.far;
    u.uRes.value.set(size.x, size.y); u.uPx.value = r.getPixelRatio();
    u.tMap.value = this.rt.texture; u.tDepth.value = this.rt.depthTexture;
    r.setRenderTarget(this.rt); r.render(scene, camera);
    r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
}
