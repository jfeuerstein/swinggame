// Motion graphics in the poster's language: speed lines that stream out from where
// you are heading, printed rings and cracks where you land, a paper star where a line
// bites, and a print-misregistration flash (the ink layers jump apart) on big moments.
import * as THREE from 'three';
import { INK_GLSL } from '../world/sky.js';
import { INK, keepComic } from '../core/toon.js';
import { lineUniforms } from '../world/inklines.js';
import { MEDIUM_GLSL, MEDIUM_MAIN, HELD_GLSL } from './mediumpass.js';
import { mediaUniforms } from '../world/media.js';

const N_LINES = 56;

export class SpeedLines {
  constructor(scene) {
    const seed = new Float32Array(N_LINES * 4 * 3),
      q = new Float32Array(N_LINES * 4 * 2),
      idx = [];
    let s = 1234567;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < N_LINES; i++) {
      const a = r(),
        b = r(),
        c = r();
      for (let k = 0; k < 4; k++) {
        seed.set([a, b, c], (i * 4 + k) * 3);
      }
      q.set([0, -1, 1, -1, 1, 1, 0, 1], i * 8);
      const o = i * 4;
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_LINES * 12), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    g.setAttribute('aQ', new THREE.BufferAttribute(q, 2));
    g.setIndex(idx);
    this.uniforms = {
      uVP: { value: new THREE.Vector2() },
      uAmt: { value: 0 },
      uT: { value: 0 },
      uCol: { value: new THREE.Color(INK.paper) },
      uInk: { value: new THREE.Color(INK.ink) },
      uRes: lineUniforms.uRes,
      uPr: { value: 1 },
    };
    this.mesh = new THREE.Mesh(
      g,
      keepComic(
        new THREE.ShaderMaterial({
          uniforms: this.uniforms,
          depthTest: false,
          depthWrite: false,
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
        }),
      ),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
    scene.add(this.mesh);
    this.amt = 0;
    this.burst = 0;
  }

  update(dt, camera, player, tier, active, pr = 1) {
    this.uniforms.uPr.value = pr;
    const v = player.vel,
      sp = v.length();
    let want = active ? Math.max(0, Math.min(1, (sp - 30) / 26)) : 0;
    if (active && player.diving) want = Math.max(want, Math.min(1, -v.y / 30));
    this.burst = Math.max(0, this.burst - dt * 2.2);
    want = Math.min(1, want + this.burst);
    this.amt += (want - this.amt) * (1 - Math.exp(-6 * dt));
    this.uniforms.uAmt.value = this.amt * (this.scale === undefined ? 1 : this.scale);
    this.uniforms.uT.value += dt * (0.6 + this.amt * 0.9);
    this.mesh.visible = this.amt > 0.02;
    if (sp > 1) {
      const p = (this._p ||= new THREE.Vector3())
        .copy(v)
        .multiplyScalar(80 / sp)
        .add(camera.position)
        .project(camera);
      const behind = (this._d ||= new THREE.Vector3()).copy(v).dot(camera.getWorldDirection((this._f ||= new THREE.Vector3()))) < 0;
      const tx = behind ? 0 : Math.max(-0.9, Math.min(0.9, p.x)),
        ty = behind ? 0 : Math.max(-0.9, Math.min(0.9, p.y));
      const u = this.uniforms.uVP.value,
        k = Math.min(1, dt * 8);
      u.x += (tx - u.x) * k;
      u.y += (ty - u.y) * k;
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
      const m = new THREE.Mesh(
        geo,
        keepComic(
          new THREE.ShaderMaterial({
            uniforms: {
              ...env.uniforms,
              uK: { value: 0 },
              uSeed: { value: 0 },
              uInk: { value: new THREE.Color(INK.ink) },
              uPaper: { value: new THREE.Color(INK.paper) },
            },
            polygonOffset: !billboard,
            polygonOffsetFactor: -7,
            polygonOffsetUnits: -7,
            depthWrite: false,
            vertexShader: billboard
              ? `varying vec2 vP; void main(){ vP = position.xy; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); float s = length(modelMatrix[0].xyz); mv.xy += position.xy * s; gl_Position = projectionMatrix * mv; }`
              : `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
            fragmentShader: `precision highp float; uniform float uK, uSeed; uniform vec3 uInk, uPaper; varying vec2 vP;
          ${INK_GLSL}
          void main(){ ${frag}
            #include <colorspace_fragment>
          }`,
          }),
        ),
      );
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 8;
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

  _take(kind) {
    const list = this[kind],
      d = list[this.i[kind] % list.length];
    this.i[kind]++;
    return d;
  }

  ring(x, y, z, size = 3) {
    const d = this._take('rings');
    d.t = 0;
    d.dur = 0.42;
    d.size = size;
    d.m.position.set(x, y + 0.05, z);
    d.m.visible = true;
  }
  crack(x, y, z, size = 3) {
    const d = this._take('cracks');
    d.t = 0;
    d.dur = 1.8;
    d.m.position.set(x, y + 0.04, z);
    d.m.scale.setScalar(size);
    d.m.rotation.y = Math.random() * 6.28;
    d.m.material.uniforms.uSeed.value = Math.random();
    d.m.visible = true;
  }
  star(pos, size = 1.2) {
    const d = this._take('stars');
    d.t = 0;
    d.dur = 0.22;
    d.size = size;
    d.m.position.copy(pos);
    d.m.visible = true;
  }

  update(dt) {
    for (const d of this.rings)
      if (d.m.visible) {
        d.t += dt;
        const k = d.t / d.dur;
        if (k >= 1) d.m.visible = false;
        else {
          d.m.scale.setScalar(0.5 + d.size * (1 - (1 - k) * (1 - k)));
          d.m.material.uniforms.uK.value = k;
        }
      }
    for (const d of this.cracks)
      if (d.m.visible) {
        d.t += dt;
        const k = d.t / d.dur;
        if (k >= 1) d.m.visible = false;
        else d.m.material.uniforms.uK.value = k;
      }
    for (const d of this.stars)
      if (d.m.visible) {
        d.t += dt;
        const k = d.t / d.dur;
        if (k >= 1) d.m.visible = false;
        else {
          d.m.scale.setScalar(d.size * (0.35 + 0.9 * Math.sin(k * Math.PI * 0.5)));
          d.m.material.uniforms.uK.value = k;
        }
      }
  }
}

/** Print misregistration: for a moment the ink layers jump apart and settle back. */
export class Misprint {
  // The print pass.  With the comic print on, every frame goes through it: the scene is drawn to a target
  // with its depth, and the composite separates the cyan and magenta plates by how far each pixel is from
  // the hero's depth (a misregistered page instead of depth of field, so the hero stays crisp), and lays
  // Ben-Day dots into the highlights.  A hit (perfect release, strike, hard landing) is a spike of the
  // same slip.  With the print off the scene draws straight to the screen and only hits use the pass, and the
  // districts the Halcyon network holds (src/world/media.js): while any is held, or a wave is freeing one, the pass
  // runs in every look to print them machine-made.
  constructor(renderer) {
    this.renderer = renderer;
    this.t = 0;
    this.dur = 0.3;
    this.amp = 0;
    this.rt = null;
    this.scale = 1;
    this.print = false;
    this.heroZ = 10;
    this.flash = 0;
    this.flashCd = 0; // impact frames still to draw; time until the next may start
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tMap: { value: null },
        tDepth: { value: null },
        uOff: { value: new THREE.Vector2() },
        uZoom: { value: 0 },
        uPrint: { value: 0 },
        uHeroZ: { value: 10 },
        uNear: { value: 0.4 },
        uFar: { value: 26000 },
        uRes: { value: new THREE.Vector2(1, 1) },
        uPx: { value: 1 },
        uPaper: { value: new THREE.Color(INK.paper) },
        uInk: { value: new THREE.Color(INK.ink) },
        uImpact: { value: 0 },
        // the grade: the time of day's shade and deep inks (shared with the world, see attachEnv) and the Flow heat
        uShade: { value: new THREE.Color('#3f7198') },
        uDeep: { value: new THREE.Color('#173a5c') },
        uFlow: { value: 0 },
        uTempo: { value: 0 },
        uNight: { value: 0 },
        uHot: { value: new THREE.Color('#ff3d7f') },
        uGold: { value: new THREE.Color(INK.gold) },
        // the district media (src/player/mediumpass.js): the camera to put pixels back in the world, the media where the camera is (for the sky)
        ...mediaUniforms(),
        uProjInv: { value: new THREE.Matrix4() },
        uCamMat: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uCamA: { value: new THREE.Vector4() },
        uCamB: { value: new THREE.Vector4() },
        uHero: { value: new THREE.Vector4() },
        uBoilM: { value: 0 },
        uMediaDebug: { value: 0 },
        uNightM: { value: 0 },
        uPlate: { value: -1 },
        uForceM: { value: -1 },
        // the held districts (src/world/media.js heldUniforms replaces these in attachMedia)
        uHeldMap: { value: null },
        uHeldBox: { value: new THREE.Vector4(0, 0, 1, 1) },
        uHeldWave: { value: new THREE.Vector4(0, 0, -1, 0) },
        uHeldOn: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `uniform sampler2D tMap, tDepth; uniform vec2 uOff, uRes; uniform float uZoom, uPrint, uHeroZ, uNear, uFar, uPx, uImpact, uFlow, uNight, uTempo; uniform vec3 uPaper, uInk, uShade, uDeep, uHot, uGold;
        varying vec2 vUv;
        float linZ(vec2 q){ float d = texture2D(tDepth, q).x; return (uNear * uFar) / (uFar - d * (uFar - uNear)); }
        // the grade (comic print only): a film's colour script rather than a photograph's
        vec3 grade(vec3 c){
          float L0 = dot(c, vec3(.2126, .7152, .0722));
          vec3 g0 = c;
          // contrast: a gentle S around the middle, and a little more saturation
          g0 = mix(g0, g0 * g0 * (3.0 - 2.0 * g0), .18);
          g0 = mix(vec3(dot(g0, vec3(.2126, .7152, .0722))), g0, 1.08);
          // shadows take the hour's hue (never grey): the shade ink, kept at the shadow's own brightness
          float sh = 1.0 - smoothstep(.06, .42, L0);
          vec3 tint = uShade / max(dot(uShade, vec3(.2126, .7152, .0722)), .04);
          g0 = mix(g0, g0 * min(tint, vec3(1.8)), sh * .22);
          // the deepest shade is printed in solid ink, as a comic's blacks are (lighter at night, so the night keeps its detail)
          float inkK = 1.0 - smoothstep(.018, .05 - .02 * uNight, L0);
          g0 = mix(g0, mix(uInk, uDeep, .25), inkK * .5);
          return clamp(g0, 0.0, 1.0);
        }
        ${MEDIUM_GLSL}
        ${HELD_GLSL}
        ${MEDIUM_MAIN}
        void main(){
          vec2 uv = (vUv - .5) * (1.0 - uZoom) + .5;
          vec4 base4 = texture2D(tMap, uv);
          vec3 base = base4.rgb;
          // how far out of focus, in stops of distance from the hero (the hero's own depth stays in register)
          float d = texture2D(tDepth, uv).x;
          float z = (uNear * uFar) / (uFar - d * (uFar - uNear));
          // held ground (the city only: not the sky, not what the comic layer keeps, not a variant cover's page)
          float held = 0.0, fresh = 0.0;
          if (uHeldOn > .5 && d < .99999 && uForceM < -.5) {
            vec4 hv = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); hv /= hv.w;
            float city = smoothstep(.6, .95, base4.a);
            held = heldAt((uCamMat * hv).xyz, gl_FragCoord.xy / uPx, fresh) * city;
            fresh *= city;
          }
          float stops = abs(log2(max(z, .3) / max(uHeroZ, 1.5)));
          // the midground stays nearly in register; the plates part properly only well behind (or in front of) the hero
          float reg = smoothstep(1.4, 5.0, stops) * uPrint * (1.0 - uTempo * .6); // a run of perfect releases pulls the plates into register
          reg *= 1.0 - held;                                                         // a machine print is in perfect register
          vec2 px = uPx / uRes;
          // the cyan plate slips up-left and the magenta plate down-right, as on a badly registered press
          vec2 oc = vec2(-1.0, .6) * px * .7 * reg + uOff * .9, om = vec2(1.0, -.45) * px * .7 * reg - uOff;
          float r = texture2D(tMap, uv + oc).r, g = texture2D(tMap, uv + om).g;
          vec3 c = vec3(r, g, base.b);
          c = mix(c, grade(c), uPrint);
          // held: printed machine-made; just behind a liberation wave the ink comes back fresh and a little richer
          c = mix(vec3(luma(c)), c, 1.0 + fresh * .5);
          c = mix(c, heldGrade(c), held);
          // Flow heat: as the hero gets into it the light runs hot and the page edges warm up
          {
            float L0 = dot(c, vec3(.2126, .7152, .0722));
            float edge = smoothstep(.36, .74, length((vUv - .5) * vec2(1.0, 1.25)));
            vec3 g0 = mix(c, c * mix(vec3(1.0), uGold * 1.25, .5), smoothstep(.45, .9, L0) * uFlow * .4);
            g0 = mix(g0, mix(g0, uHot * (.35 + L0), .55), edge * uFlow * .55);
            c = mix(c, clamp(g0, 0.0, 1.0), uPrint);
          }
          // Ben-Day dots in the light: a 45 degree screen locked to the page, dots growing into the highlights
          float L = dot(c, vec3(.2126, .7152, .0722));
          vec2 q = gl_FragCoord.xy / (uPx * 5.0); q = vec2(q.x + q.y, q.x - q.y) * .7071;
          float rr = length(fract(q) - .5);
          // ink dots carry the falloff of the light (mid tones), the brightest highlights stay clean paper-white
          float mid = smoothstep(.12, .3, L) * (1.0 - smoothstep(.55, .85, L));
          // the print texture lives away from the focus, like the films' backgrounds; around the hero the page stays clean
          float away = .25 + .75 * smoothstep(.1, 1.0, reg);
          float dotm = 1.0 - smoothstep(-.05, .05, rr - .36 * sqrt(mid * away));
          c *= 1.0 - dotm * mid * .07 * away * uPrint * (1.0 - held);
          c = mix(c, c * 1.06 + .02, smoothstep(.7, .95, L) * uPrint);
          // the district's medium: the city (alpha 1) is reprinted; the hero and the markers (alpha 0) keep the comic print
          // a held district never shows its medium; the sky shows the medium of the camera's district while it is free
          float mAmt = uMedia * uPrint * base4.a * (1.0 - held);
          if (d >= .99999 && uForceM < -.5) mAmt *= clamp(uCamA.x + uCamA.y + uCamA.z + uCamA.w + uCamB.x + uCamB.y, 0.0, 1.0);
          // the hero in a plate writes alpha 0.5 (src/core/toon.js keepHero): printed in the plate's medium, near the hero only
          vec2 hq = (uv * 2.0 - 1.0 - uHero.xy) * vec2(uRes.x / uRes.y, 1.0);
          float plated = uPlate > -.5 && uHero.w > 0.0 && dot(hq, hq) < .09 ? 1.0 - smoothstep(.025, .06, abs(base4.a - .502)) : 0.0;
          if (plated > .5) mAmt = uPrint;
          if (mAmt > .002) {
            // the medium works from the registered colour (its own marks do the misregistering), with the comic's slip on top
            vec3 gm = grade(base);
            vec3 m = plated > .5 ? printPlate(uv, gm, d, z) : printMedium(uv, gm, d, z, base4.a);
            m += (vec3(r, g, base.b) - base) * .5 * step(.5, reg);
            c = mix(c, m, mAmt);
          }
          // impact frame: for a frame or two the page is printed in two inks only (the first frame inverted),
          // the way a comic film hammers a hit
          if (uImpact != 0.0) {
            float s = step(.5 + .14 * (fract(q.x * 1.0) - .5), L);
            vec3 two = mix(uInk, uPaper, uImpact > 0.0 ? s : 1.0 - s);
            c = two;
          }
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat));
  }
  /** Share the world's time-of-day inks and Flow with the grade. */
  attachEnv(env) {
    const u = this.mat.uniforms;
    u.uShade = env.uShade;
    u.uDeep = env.uDeep;
    u.uFlow = env.uFlow;
    u.uTempo = env.uTempo;
    u.uNight = env.uNight;
    u.uNightM = env.uNight;
    u.uHero = env.uHero;
    u.uMediaA = env.uMediaA;
    u.uMediaB = env.uMediaB;
    u.uMediaBox = env.uMediaBox;
    u.uMedia = env.uMedia;
  }
  /** The district map, for the media where the camera is (the sky is printed in the medium you are standing in), and the held districts. */
  attachMedia(map) {
    this.media = map;
    if (map && map.heldUniforms) Object.assign(this.mat.uniforms, map.heldUniforms);
  }
  hit(amp = 1, dur = 0.32) {
    amp *= this.scale; // reduced motion turns the print slip down (or off)
    if (amp > 0.01 && amp >= this.amp * (1 - this.t / this.dur)) {
      this.amp = amp;
      this.t = 0;
      this.dur = dur;
    }
  }
  /** A two-ink impact frame (two frames: inverted, then straight).  Off with reduced motion; never more than one every half second. */
  impact(strength = 1) {
    if (this.scale <= 0 || this.flashCd > 0 || strength <= 0) return;
    this.flash = 2;
    this.flashCd = 0.5;
    this.hit(Math.min(1, strength), 0.25);
  }
  get active() {
    return (this.t < this.dur && this.amp > 0) || this.flash > 0;
  }
  /** The offscreen target (colour and depth) is sized ahead of time, never on the frame of the first hit. */
  _target() {
    const r = this.renderer,
      size = r.getDrawingBufferSize((this._s ||= new THREE.Vector2()));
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
  warm() {
    this._target();
    this.mat.uniforms.tMap.value = this.rt.texture;
    this.mat.uniforms.tDepth.value = this.rt.depthTexture;
    this.renderer.compile(this.scene, this.cam);
  }
  render(scene, camera, dt) {
    const r = this.renderer,
      media = this.media;
    if ((this._chk = (this._chk || 0) + 1) % 30 === 0) this._target(); // follow resizes in quiet frames
    this.flashCd -= dt;
    // a liberation wave moves on only while the city is drawn (it waits under a paper screen)
    if (media && media.tick) media.tick(dt);
    const hit = this.active,
      held = !!(media && media.heldActive);
    if (!hit && !this.print && !held) {
      r.render(scene, camera);
      return;
    }
    if (hit) this.t += dt;
    this.mat.uniforms.uImpact.value = this.flash === 2 ? -1 : this.flash === 1 ? 1 : 0;
    if (this.flash > 0) this.flash--;
    const size = this._target(),
      u = this.mat.uniforms;
    const k = hit ? Math.max(0, 1 - this.t / this.dur) : 0,
      e = k * k * this.amp;
    u.uOff.value.set((7 / size.x) * e * r.getPixelRatio(), (-4 / size.y) * e * r.getPixelRatio());
    u.uZoom.value = 0.018 * e;
    u.uPrint.value = this.print ? 1 : 0;
    u.uHeroZ.value = this.heroZ;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uRes.value.set(size.x, size.y);
    u.uPx.value = r.getPixelRatio();
    u.tMap.value = this.rt.texture;
    u.tDepth.value = this.rt.depthTexture;
    if ((this.print && media) || held) {
      // to put each pixel back in the world (for the media and the held map)
      camera.updateMatrixWorld();
      u.uProjInv.value.copy(camera.projectionMatrixInverse);
      u.uCamMat.value.copy(camera.matrixWorld);
      u.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    }
    if (this.print && media) {
      const w = media.liveWeights(u.uCamPos.value.x, u.uCamPos.value.z, (this._w ||= []));
      u.uCamA.value.set(w[0], w[1], w[2], w[3]);
      u.uCamB.value.set(w[4], w[5], 0, 0);
      // media drawn on threes redraw their grain eight times a second (never with reduced motion)
      this.boilT = (this.boilT || 0) + dt;
      u.uBoilM.value = this.still ? 0 : Math.floor(this.boilT * 8) % 64;
    }
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    this.sceneInfo = { calls: r.info.render.calls, triangles: r.info.render.triangles }; // the scene's own cost (the composite resets the counters)
    r.setRenderTarget(null);
    r.render(this.scene, this.cam);
  }
}
