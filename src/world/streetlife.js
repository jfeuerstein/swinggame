// The things that make the street feel lived in, all instanced and placed deterministically:
//   billboards   stacked lit screens on the facades around Times Square, animated, glowing after dark
//   blade signs  vertical neon signs over the shops on the commercial blocks
//   steam stacks the orange-and-white striped Con Ed chimneys on the avenues, puffing steam
//   pigeons      flocks on the pavement that scatter into the air when the hero lands among them
//   wall art     painted ads for made-up brands, graffiti and pasted bills (see wallart.js)
import { Drift } from './ticker.js';
import { MEDIA } from './media.js';
import * as THREE from 'three';
import { INK_GLSL } from './sky.js';
import { mulberry32 } from '../core/util.js';
import { lookFor, F, MAT } from './buildinglook.js';
import { parapetOf } from './cityrender.js';
import { makeWallArtTexture, ART } from './wallart.js';

const quad = () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

/** Instances bucketed by 768 m cells, each bucket hidden beyond its draw distance. */
function bucketed(group, geo, material, list, stride, far, write) {
  const map = new Map(),
    out = [];
  for (let i = 0; i < list.length; i += stride) {
    const k = Math.floor(list[i] / 768) + ',' + Math.floor(list[i + 1] / 768);
    let b = map.get(k);
    if (!b) map.set(k, (b = []));
    b.push(i);
  }
  for (const idx of map.values()) {
    const mesh = new THREE.InstancedMesh(geo, material, idx.length);
    const extra = write(mesh, idx);
    let cx = 0,
      cz = 0;
    for (const i of idx) {
      cx += list[i];
      cz += list[i + 1];
    }
    cx /= idx.length;
    cz /= idx.length;
    let r = 0;
    for (const i of idx) r = Math.max(r, Math.hypot(list[i] - cx, list[i + 1] - cz));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.userData = { cx, cz, r, far, extra };
    group.add(mesh);
    out.push(mesh);
  }
  return out;
}

// the kinds of business that hang a blade sign out over the pavement (categories in assets/data/shops.json): bars,
// pharmacies, laundromats, liquor stores, medical offices and garages carry a small one, hotels and theatres a tall
// one; restaurants, delis and the rest sign their awnings and fascias, which the facade shader paints
const BLADE = new Set([6, 9, 11, 14, 26, 33]),
  MARQUEE = new Set([23, 24]);

/** Blade signs where the lot data puts a storefront that would hang one: at one end of its own frontage. */
function bladesAt(p, out) {
  const s = p.spans,
    pts = p.pts,
    n = p.n;
  for (let j = 0; j < s.length; j += 6) {
    const cat = s[j + 1],
      tall = MARQUEE.has(cat);
    if (!tall && !BLADE.has(cat)) continue;
    const a = s[j],
      b = (a + 1) % n,
      u0 = s[j + 4],
      u1 = s[j + 5];
    if (u1 - u0 < 3) continue;
    const ax = pts[a * 2],
      az = pts[a * 2 + 1],
      ex = pts[b * 2] - ax,
      ez = pts[b * 2 + 1] - az,
      len = Math.hypot(ex, ez);
    if (len < 3) continue;
    const word = s[j + 2],
      v = s[j + 3];
    // by the party wall at one end of the shop, the end set by the shop's variant so a row of them does not line up
    const u = v & 1 ? u0 + 0.6 : u1 - 0.6,
      t = u / len,
      nx = ez / len,
      nz = -ex / len;
    const h = tall ? 4.2 + (word % 3) * 0.8 : 1.8 + (word % 4) * 0.35,
      y = tall ? 4.4 : 4.2 + (v % 3) * 0.25; // the bottom of the sign, over the shop's own sign band
    out.push(ax + ex * t + nx * 0.75, az + ez * t + nz * 0.75, y, Math.atan2(nx, nz) + Math.PI / 2, tall ? 1.1 : 0.8, h, word * 7.3 + v * 1.9 + cat);
  }
}

export class StreetLife {
  constructor(scene, world) {
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'streetlife';
    scene.add(this.group);
    this.buckets = [];
    const city = world.city,
      streets = world.streets,
      zone = world.zone,
      rnd = mulberry32(777);
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      v = new THREE.Vector3(),
      sc = new THREE.Vector3(),
      up = new THREE.Vector3(0, 1, 0);

    // ---------------------------------------------------------------- billboards and blade signs
    const boards = [],
      blades = []; // x, z, y, yaw, w, h, seed
    for (const p of city.prisms) {
      if (p.y0 > 0.5 || p.style > 3) continue;
      const z = zone(p.cx, p.cz);
      const L = lookFor(p, zone);
      const times = z === 'times';
      if (p.spans && !times) {
        bladesAt(p, blades);
        continue;
      }
      const shops = L.flags & F.SHOP && L.flags & F.SIGNS;
      if (!times && !shops) continue;
      const n = p.n,
        pts = p.pts;
      for (let a = 0; a < n; a++) {
        const b = (a + 1) % n,
          ax = pts[a * 2],
          az = pts[a * 2 + 1],
          bx = pts[b * 2],
          bz = pts[b * 2 + 1];
        const ex = bx - ax,
          ez = bz - az,
          len = Math.hypot(ex, ez);
        if (len < 6) continue;
        const nx = ez / len,
          nz = -ex / len,
          mx = (ax + bx) / 2,
          mz = (az + bz) / 2;
        const s = streets.nearest(mx + nx * 6, mz + nz * 6, 20);
        if (!s || s.d > s.seg.w / 2 + 7) continue; // only facades that face a street
        const yaw = Math.atan2(nx, nz);
        if (times && p.y1 > 16) {
          // stacked screens up the corner towers of the Crossroads of the World
          let y = 7 + rnd() * 3;
          const w = Math.min(len * (0.55 + rnd() * 0.3), 24);
          let stack = 0;
          while (y < Math.min(p.y1 - 3, 60) && stack++ < 3 && rnd() < 0.8) {
            const h = 5 + rnd() * 8;
            boards.push(mx + nx * 0.4, mz + nz * 0.4, y, yaw, w * (0.75 + rnd() * 0.25), h, rnd() * 1000);
            y += h + 1.5 + rnd() * 3;
          }
        }
        if ((times || shops) && len > 9 && rnd() < (times ? 0.8 : 0.32)) {
          // a blade sign standing out from the facade over the shops, near one end of it
          const t = 0.2 + rnd() * 0.6;
          blades.push(ax + ex * t + nx * 0.75, az + ez * t + nz * 0.75, 4.6 + rnd() * 1.6, yaw + Math.PI / 2, 0.85, 2.6 + rnd() * 1.6, rnd() * 1000);
        }
      }
    }
    this.boardCount = boards.length / 7;
    this.bladeCount = blades.length / 7;
    const signMat = (blade) =>
      new THREE.ShaderMaterial({
        uniforms: { ...world.env.uniforms },
        side: blade ? THREE.DoubleSide : THREE.FrontSide,
        vertexShader: /* glsl */ `attribute float aSeed; varying vec2 vUv; varying float vSeed; varying float vDepth; varying vec2 vSize;
        void main(){ vUv = uv; vSeed = aSeed; vSize = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
          vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: /* glsl */ `precision highp float; varying vec2 vUv; varying float vSeed; varying float vDepth; varying vec2 vSize;
        ${INK_GLSL}
        vec3 pick(float h){ return h < .2 ? vec3(.95, .2, .14) : h < .4 ? vec3(1., .78, .2) : h < .55 ? vec3(.2, .82, .76) : h < .7 ? vec3(.92, .3, .62) : h < .85 ? vec3(.97, .95, .88) : vec3(.25, .45, .95); }
        void main(){
          vec2 p = vUv * vSize; float h = fract(vSeed * .137), h2 = fract(vSeed * .731), t = uTime;
          vec3 a = pick(h), b = pick(fract(h + .37)), c = pick(fract(h + .61));
          vec3 col;
          ${
            blade
              ? `
          // a neon blade sign: an ink box, a coloured panel, letters stacked down it, lit tubes after dark
          col = mix(a, vec3(.06, .07, .12), .25);
          float letter = step(.25, vUv.x) * step(vUv.x, .75) * step(.18, fract(p.y / .6)) * step(fract(p.y / .6), .82) * step(vUv.y, .9) * step(.1, vUv.y);
          col = mix(col, mix(b, vec3(1.), .5), letter);
          float rim = 1.0 - step(.07, vUv.x) * step(vUv.x, .93) * step(.04, vUv.y) * step(vUv.y, .96);
          col = mix(col, c, rim);
          col *= .75 + .55 * uNight;`
              : `
          // a screen: one of a few layouts, slowly cycling, with an LED dot screen up close
          float lay = floor(fract(vSeed * .91 + floor(t / 7.0 + h * 5.0) * .37) * 4.0);
          if (lay < .5) { col = a; float disc = step(length((vUv - vec2(.3 + .05 * sin(t), .5)) * vec2(vSize.x / vSize.y, 1.0)), .32); col = mix(col, b, disc);
            col = mix(col, c, step(.58, vUv.x) * step(vUv.x, .92) * step(.5, fract(vUv.y * 4.0)) * step(.15, vUv.y) * step(vUv.y, .85)); }
          else if (lay < 1.5) { col = mix(a, b, step(.5, fract(vUv.x * 3.0 - t * .25 + vUv.y * .6))); col = mix(col, vec3(.97, .95, .88), step(abs(vUv.y - .5), .12) * step(.5, fract(p.x * .5 - t * 3.0))); }
          else if (lay < 2.5) { col = mix(b, c, smoothstep(.0, 1.0, vUv.y + .2 * sin(t * .7 + vSeed))); col = mix(col, a, step(abs(vUv.x - .5) + abs(vUv.y - .5) * vSize.y / vSize.x, .32)); }
          else { col = vec3(.06, .07, .12); col = mix(col, a, step(.5, fract(p.y * .5 - t * .6)) * step(.08, vUv.x) * step(vUv.x, .92)); col = mix(col, c, step(.85, vUv.y)); }
          float dots = smoothstep(.36, .3, length(fract(p * 3.0) - .5)) * smoothstep(60.0, 18.0, vDepth);
          col *= 1.0 - .35 * (1.0 - dots) * smoothstep(60.0, 18.0, vDepth);
          float rim = 1.0 - step(.015, vUv.x) * step(vUv.x, .985) * step(.03, vUv.y) * step(vUv.y, .97);
          col = mix(col, vec3(.04, .05, .09), rim);
          col *= .85 + .45 * uNight;`
          }
          gl_FragColor = vec4(printGrain(mix(col, uHaze, hazeAmount(vDepth) * .9)), 1.0);
          #include <colorspace_fragment>
        }`,
      });
    const writeSign = (list) => (mesh, idx) => {
      const seeds = new Float32Array(idx.length);
      idx.forEach((i, k) => {
        q.setFromAxisAngle(up, list[i + 3]);
        mesh.setMatrixAt(k, m4.compose(v.set(list[i], list[i + 2], list[i + 1]), q, sc.set(list[i + 4], list[i + 5], 1)));
        seeds[k] = list[i + 6];
      });
      mesh.geometry = mesh.geometry.clone();
      mesh.geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    };
    this.buckets.push(...bucketed(this.group, quad(), signMat(false), boards, 7, 900, writeSign(boards)));
    this.buckets.push(...bucketed(this.group, quad(), signMat(true), blades, 7, 380, writeSign(blades)));

    // ---------------------------------------------------------------- wall art
    // painted ads go on brick walls that face away from the street (the party walls that show above the roofs next
    // door); graffiti high on the parapets that face the street and low on the side walls; bills at street level
    const art = []; // x, z, y, yaw, w, h, cell
    const artRnd = mulberry32(4242);
    for (const p of city.prisms) {
      if (p.y0 > 0.5 || p.style > 3) continue;
      const L = lookFor(p, zone),
        brick = L.mat === MAT.BRICK || L.mat === MAT.STUCCO;
      const n = p.n,
        pts = p.pts,
        hgt = p.y1;
      for (let a = 0; a < n; a++) {
        const b = (a + 1) % n,
          ax = pts[a * 2],
          az = pts[a * 2 + 1],
          bx = pts[b * 2],
          bz = pts[b * 2 + 1];
        const ex = bx - ax,
          ez = bz - az,
          len = Math.hypot(ex, ez);
        if (len < 7) continue;
        const nx = ez / len,
          nz = -ex / len,
          mx = (ax + bx) / 2,
          mz = (az + bz) / 2,
          yaw = Math.atan2(nx, nz);
        const st = streets.nearest(mx + nx * 6, mz + nz * 6, 20);
        const street = !!st && st.d <= st.seg.w / 2 + 7;
        const rr = artRnd();
        if (!street && brick && hgt > 16 && hgt < 95 && len > 11 && rr < 0.16) {
          const w = Math.min(len * (0.55 + artRnd() * 0.25), 20),
            h = w * 0.5;
          art.push(mx + nx * 0.12, mz + nz * 0.12, hgt - h - 1.2 - artRnd() * Math.min(6, hgt * 0.15), yaw, w, h, Math.floor(artRnd() * ART.ADS));
        } else if (street && brick && hgt > 10 && hgt < 40 && rr < 0.07) {
          const w = Math.min(len * 0.6, 5 + artRnd() * 4),
            h = w * 0.5;
          art.push(mx + nx * 0.12, mz + nz * 0.12, hgt - h - 0.15, yaw, w, h, ART.ADS + Math.floor(artRnd() * ART.TAGS));
        } else if (street && !(L.flags & F.SHOP) && rr < 0.2) {
          const w = Math.min(len * 0.5, 3.4 + artRnd() * 1.6),
            h = w * 0.5,
            t = 0.2 + artRnd() * 0.6;
          const tag = artRnd() < 0.35;
          art.push(
            ax + ex * t + nx * 0.1,
            az + ez * t + nz * 0.1,
            tag ? 0.25 : 0.35,
            yaw,
            w,
            h,
            tag ? ART.ADS + Math.floor(artRnd() * ART.TAGS) : ART.ADS + ART.TAGS + Math.floor(artRnd() * ART.POSTERS),
          );
        }
      }
    }
    this.artCount = art.length / 7;
    const { tex: artTex, ready: artReady } = makeWallArtTexture();
    const artMat = new THREE.ShaderMaterial({
      uniforms: { ...world.env.uniforms, tArt: { value: artTex }, uArtReady: artReady },
      vertexShader: /* glsl */ `attribute float aCell; varying vec2 vUv; varying vec2 vAtlas; varying float vDepth; varying vec2 vSize; varying vec3 vN; varying vec3 vWorldP; varying float vCell;
        void main(){
          vUv = uv; vCell = aCell; vSize = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
          float cx = mod(aCell, ${ART.COLS}.0), cy = floor(aCell / ${ART.COLS}.0 + .001);
          vAtlas = vec2((cx + mix(.008, .992, uv.x)) / ${ART.COLS}.0, 1.0 - (cy + mix(.992, .008, uv.y)) / ${ART.ROWS}.0);
          vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0));
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vWorldP = wp.xyz;
          vec4 mv = viewMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `precision highp float; uniform sampler2D tArt; uniform float uArtReady;
        varying vec2 vUv; varying vec2 vAtlas; varying float vDepth; varying vec2 vSize; varying vec3 vN; varying vec3 vWorldP; varying float vCell;
        ${INK_GLSL}
        void main(){
          vec4 a = texture2D(tArt, vAtlas);
          vec2 p = vUv * vSize;
          float ad = step(vCell, ${ART.ADS}.0 - .5);
          // the old paint has flaked: the brick shows through in patches, and the courses of brick run through the letters
          float wear = noise(p * .55 + vCell * 7.0) * .65 + noise(p * 2.3 + vCell) * .35;
          float flake = ad * smoothstep(.56, .66, wear);
          if (a.a < .5 || uArtReady < .5 || flake > .5) discard;
          vec3 c = a.rgb;
          c *= 1.0 - ad * .14 * step(.84, fract(p.y / .076));
          c = mix(c, c * .82 + vec3(.05, .03, .02), ad * .35);
          // lit like the wall it is painted on: the hour's light, the shade ink on the far side, the buildings' shadows
          vec3 n = normalize(vN);
          float ndl = dot(n, uSunDir), band = ndl > .42 ? 2.0 : ndl > -.05 ? 1.0 : 0.0;
          if (band > .5 && sunLight(vWorldP, n) < .5) band = 0.0;
          vec3 inkc = band > 1.5 ? uLit : band > .5 ? uHalf : uShade;
          float lv = band > 1.5 ? 1.0 : band > .5 ? .8 : .6;
          c = mix(c * lv, inkc, .3 + .3 * uNight);
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.buckets.push(
      ...bucketed(this.group, quad(), artMat, art, 7, 700, (mesh, idx) => {
        const cells = new Float32Array(idx.length);
        idx.forEach((i, k) => {
          q.setFromAxisAngle(up, art[i + 3]);
          mesh.setMatrixAt(k, m4.compose(v.set(art[i], art[i + 2], art[i + 1]), q, sc.set(art[i + 4], art[i + 5], 1)));
          cells[k] = art[i + 6];
        });
        mesh.geometry = mesh.geometry.clone();
        mesh.geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 1));
      }),
    );

    // ---------------------------------------------------------------- steam stacks
    const vents = [];
    for (const sg of streets.segs) {
      if (!sg.atGrade || sg.type !== 1 || sg.w < 20 || sg.len < 60) continue;
      const h = Math.abs(Math.sin(sg.id * 12.9898) * 43758.5453) % 1;
      if (h > 0.08) continue;
      const p = sg.pts,
        i = Math.floor(p.length / 4) * 2;
      vents.push(p[i], p[i + 1], h * 1000);
    }
    this.ventCount = vents.length / 3;
    this.vents = vents; // x, z, seed: the steam stacks (src/world/cityfx.js lifts a hero over one)
    const stack = new THREE.CylinderGeometry(0.42, 0.5, 2.2, 10, 1, true).translate(0, 1.1, 0);
    const stackMat = new THREE.ShaderMaterial({
      uniforms: world.env.uniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `varying vec3 vN; varying float vY; varying float vDepth; void main(){ vN = normalize(mat3(instanceMatrix) * normal); vY = position.y;
        vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `precision highp float; varying vec3 vN; varying float vY; varying float vDepth;
        ${INK_GLSL}
        void main(){ float lit = dot(normalize(vN), uSunDir) > .1 ? 1.0 : .72;
          vec3 c = mix(vec3(.93, .38, .12), vec3(.96, .93, .86), step(.5, fract(vY / .44))) * lit;
          c = mix(c, uDeep, step(2.1, vY));
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.buckets.push(
      ...bucketed(this.group, stack, stackMat, vents, 3, 420, (mesh, idx) => {
        idx.forEach((i, k) => mesh.setMatrixAt(k, m4.compose(v.set(vents[i], 0, vents[i + 1]), q.identity(), sc.set(1, 1, 1))));
      }),
    );
    // the steam: camera-facing puffs that rise, swell and dissolve in a loop
    const PUFFS = 8,
      puffList = [];
    for (let i = 0; i < vents.length; i += 3) for (let k = 0; k < PUFFS; k++) puffList.push(vents[i], vents[i + 1], k / PUFFS + vents[i + 2] * 0.01);
    const puffMat = new THREE.ShaderMaterial({
      uniforms: world.env.uniforms,
      transparent: false,
      vertexShader: /* glsl */ `attribute float aPhase; varying vec2 vUv; varying float vLife; varying float vDepth;
        uniform float uTime;
        void main(){
          float life = fract(uTime * .22 + aPhase); vLife = life; vUv = uv;
          vec3 root = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 c = root + vec3(sin(aPhase * 40.0 + life * 3.0) * 1.4 * life + life * life * 2.0, 2.1 + life * 8.0, cos(aPhase * 23.0) * 1.1 * life);
          float s = .55 + life * 2.6;
          vec4 mv = viewMatrix * vec4(c, 1.0); mv.xy += (position.xy - vec2(0.0, .5)) * s;
          vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `precision highp float; varying vec2 vUv; varying float vLife; varying float vDepth;
        ${INK_GLSL}
        void main(){
          float d = length(vUv - .5) * 2.0;
          float cover = (1.0 - smoothstep(.3, 1.0, d)) * (1.0 - smoothstep(.2, 1.0, vLife)) * smoothstep(.0, .1, vLife) * .9;
          if (halftone(cover) < .5) discard;
          vec3 c = mix(uLow, vec3(1.0), .35);
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .9)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.buckets.push(
      ...bucketed(this.group, quad(), puffMat, puffList, 3, 420, (mesh, idx) => {
        const ph = new Float32Array(idx.length);
        idx.forEach((i, k) => {
          mesh.setMatrixAt(k, m4.compose(v.set(puffList[i], 0, puffList[i + 1]), q.identity(), sc.set(1, 1, 1)));
          ph[k] = puffList[i + 2];
        });
        mesh.geometry = mesh.geometry.clone();
        mesh.geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1));
      }),
    );

    // ---------------------------------------------------------------- pigeons
    this.birds = [];
    this.flocks = [];
    const MAXB = 120;
    const bg = new THREE.BufferGeometry();
    // body: a little wedge; wings: two triangles that flap about the body axis (aWing -1 / +1)
    bg.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          0, 0.12, 0.16, -0.07, 0.08, -0.12, 0.07, 0.08, -0.12, 0, 0.17, -0.02, 0, 0.12, 0.16, 0.07, 0.08, -0.12, 0, 0.13, 0.04, -0.26, 0.13, -0.02, 0, 0.13,
          -0.08, 0, 0.13, 0.04, 0, 0.13, -0.08, 0.26, 0.13, -0.02,
        ],
        3,
      ),
    );
    bg.setAttribute('aWing', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0, 1], 1));
    bg.computeVertexNormals();
    this.birdFlap = new Float32Array(MAXB * 2);
    bg.setAttribute('aFlap', new THREE.InstancedBufferAttribute(this.birdFlap, 2));
    const birdMat = new THREE.ShaderMaterial({
      uniforms: world.env.uniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `attribute float aWing; attribute vec2 aFlap; varying float vDepth; varying float vW; uniform float uTime;
        void main(){ vec3 p = position;
          // flying birds beat their wings; grounded ones keep them folded and bob their heads
          float beat = aFlap.y > .5 ? sin(uTime * 26.0 + aFlap.x) : -.9;
          if (aWing != 0.0) { float a = beat * .9; p.y += abs(p.x) * sin(a) * 1.0; p.x *= cos(a); }
          else if (aFlap.y < .5) p.z += max(0.0, sin(uTime * 7.0 + aFlap.x)) * .03 * step(.15, p.y);
          vW = abs(aWing);
          vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `precision highp float; varying float vDepth; varying float vW;
        ${INK_GLSL}
        void main(){ vec3 c = mix(mix(uShade, uLow, .25), uDeep, .25 + vW * .2);
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .9)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.birdMesh = new THREE.InstancedMesh(bg, birdMat, MAXB);
    this.birdMesh.count = 0;
    this.birdMesh.frustumCulled = false;
    this.group.add(this.birdMesh);
    this.rnd = mulberry32(4321);
    this.flockT = 0;
    this.enabled = false;
    // ticker tape in the Financial District's canyons, leaves coming down uptown (src/world/ticker.js)
    this.ticker = new Drift(
      this.group,
      world,
      MEDIA.findIndex((m) => m.id === 'engraved'),
      'tape',
    );
    this.leaves = new Drift(
      this.group,
      world,
      MEDIA.findIndex((m) => m.id === 'picture'),
      'leaves',
    );
  }

  /**
   * A spot for a flock up in the roofs near (x, z): the rim of a water tank or the coping of a parapet, within reach of
   * height y.  Returns { x, z, y, tx, tz, half } (a line to sit along) or null.
   */
  _ledge(x, z, y) {
    const city = this.world.city,
      ts = city.tileSize,
      t = city.getTile(Math.floor(x / ts), Math.floor(z / ts));
    const tk = t && t.tanks;
    if (tk && tk.length && this.rnd() < 0.5) {
      // a water tank: round its rim (the cone of its roof starts 6.4 m above the roof it stands on)
      let best = -1,
        bd = 60;
      for (let i = 0; i < tk.length; i += 4) {
        const d = Math.hypot(tk[i] - x, tk[i + 1] - z);
        if (d < bd && Math.abs(tk[i + 2] + 6.4 - y) < 40) {
          bd = d;
          best = i;
        }
      }
      if (best >= 0) {
        const a = this.rnd() * 6.28;
        return { x: tk[best] + Math.cos(a) * 1.55, z: tk[best + 1] + Math.sin(a) * 1.55, y: tk[best + 2] + 6.42, tx: -Math.sin(a), tz: Math.cos(a), half: 0.9 };
      }
    }
    let pick = null;
    city.forNear(x, z, 30, (p) => {
      if (pick || p.clutter || p.y1 < 9 || Math.abs(p.y1 - y) > 35 || p.n > 16) return;
      const L = lookFor(p, this.world.zone),
        P = parapetOf(p, L);
      if (!P) return;
      const n = p.n,
        a = Math.floor(this.rnd() * n),
        b = (a + 1) % n,
        ax = p.pts[a * 2],
        az = p.pts[a * 2 + 1],
        ex = p.pts[b * 2] - ax,
        ez = p.pts[b * 2 + 1] - az,
        len = Math.hypot(ex, ez);
      if (len < 6) return;
      // the middle of the face, a hand's width in from its outer edge, on top of the coping
      const tx = ex / len,
        tz = ez / len,
        mx = ax + ex / 2,
        mz = az + ez / 2,
        inx = p.cx - mx,
        inz = p.cz - mz,
        il = Math.hypot(inx, inz) || 1;
      pick = { x: mx + (inx / il) * 0.15, z: mz + (inz / il) * 0.15, y: p.y1 + P + 0.02, tx, tz, half: Math.min(4, len / 2 - 1) };
    });
    return pick;
  }

  /** A flock sat along a ledge. */
  _perchFlock(L) {
    const f = { x: L.x, z: L.z, birds: [], ledge: true };
    const n = 4 + Math.floor(this.rnd() * 6);
    for (let k = 0; k < n; k++) {
      const u = (this.rnd() * 2 - 1) * L.half,
        b = {
          x: L.x + L.tx * u,
          y: L.y,
          y0: L.y,
          z: L.z + L.tz * u,
          u,
          ledge: L,
          flock: f,
          yaw: this.rnd() * 6.28,
          vx: 0,
          vy: 0,
          vz: 0,
          fly: false,
          phase: this.rnd() * 6.28,
          hopT: this.rnd() * 2,
          gone: false,
        };
      f.birds.push(b);
      this.birds.push(b);
    }
    this.flocks.push(f);
  }

  /** Per frame: hide far buckets; run the pigeons around the hero (open city only). */
  update(dt, cam, hero) {
    for (const m of this.buckets) {
      const u = m.userData;
      m.visible = Math.hypot(u.cx - cam.x, u.cz - cam.z) - u.r < u.far;
    }
    this.ticker.update(dt, cam, this.enabled, hero);
    this.leaves.update(dt, cam, this.enabled, hero);
    const B = this.birds;
    if (!this.enabled) {
      this.birdMesh.count = 0;
      B.length = 0;
      this.flocks.length = 0;
      return;
    }
    // keep three or four flocks on the pavements near the hero
    this.flockT -= dt;
    if (this.flockT <= 0 && hero) {
      this.flockT = 1.2;
      this.flocks = this.flocks.filter((f) => f.birds.some((b) => !b.gone));
      if (this.flocks.length < 5 && B.length < 110) {
        const a = this.rnd() * Math.PI * 2,
          d = 25 + this.rnd() * 45;
        // up in the roofs, half the flocks sit on a parapet or a water tank instead of the pavement
        const ledge = hero.y > 10 && this.rnd() < 0.6 ? this._ledge(hero.x + Math.cos(a) * d, hero.z + Math.sin(a) * d, hero.y) : null;
        const s = ledge ? null : this.world.streets.nearest(hero.x + Math.cos(a) * d, hero.z + Math.sin(a) * d, 40);
        if (ledge) this._perchFlock(ledge);
        else if (s && s.seg.atGrade) {
          const L = Math.hypot(s.dx, s.dz) || 1,
            side = this.rnd() < 0.5 ? 1 : -1,
            off = s.seg.w / 2 + 1.5 + this.rnd() * 2;
          const fx = s.x - (s.dz / L) * off * side,
            fz = s.z + (s.dx / L) * off * side;
          const f = { x: fx, z: fz, birds: [] };
          const n = 6 + Math.floor(this.rnd() * 7);
          for (let k = 0; k < n; k++) {
            const b = {
              x: fx + (this.rnd() - 0.5) * 3,
              y: 0.02,
              z: fz + (this.rnd() - 0.5) * 3,
              yaw: this.rnd() * 6.28,
              vx: 0,
              vy: 0,
              vz: 0,
              fly: false,
              phase: this.rnd() * 6.28,
              hopT: this.rnd() * 2,
              gone: false,
              flock: f,
            };
            f.birds.push(b);
            B.push(b);
          }
          this.flocks.push(f);
        }
      }
    }
    let n = 0;
    const m4 = (this._m ||= new THREE.Matrix4()),
      q = (this._q ||= new THREE.Quaternion()),
      v = (this._v ||= new THREE.Vector3()),
      s = (this._s ||= new THREE.Vector3(1.2, 1.2, 1.2)),
      up = (this._up ||= new THREE.Vector3(0, 1, 0));
    for (let i = B.length - 1; i >= 0; i--) {
      const b = B[i];
      const dx = b.x - hero.x,
        dz = b.z - hero.z,
        d = Math.hypot(dx, dz);
      if (!b.fly && d < (b.ledge ? 9 : 7) && Math.abs(hero.y - b.y) < (b.ledge ? 7 : 14) && (hero.speed > 2.5 || hero.y - b.y < 3)) {
        // the first to go takes the rest of its flock with it, a beat apart
        if (b.flock && !b.flock.up) {
          b.flock.up = true;
          for (const o of b.flock.birds) if (!o.fly && o !== b) o.hopT = -1 - this.rnd() * 0.25;
          this.onScatter?.(b.flock, b);
        }
        // scatter: up and away from the hero, each at its own angle
        b.fly = true;
        const a = Math.atan2(dz, dx) + (this.rnd() - 0.5) * 1.6,
          sp = 5 + this.rnd() * 4;
        b.vx = Math.cos(a) * sp;
        b.vz = Math.sin(a) * sp;
        b.vy = 4 + this.rnd() * 3;
        b.yaw = Math.atan2(b.vx, b.vz);
      }
      if (b.fly) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        b.vy += (2.2 - b.vy) * dt * 0.8;
        if (b.y > (b.ledge ? b.y0 + 40 : 45) || d > 120) {
          b.gone = true;
          B.splice(i, 1);
          continue;
        }
      } else if (b.hopT < -1) {
        // the flock has gone up: this one follows a moment later
        b.hopT += dt;
        if (b.hopT >= -1) {
          b.fly = true;
          const a = Math.atan2(dz, dx) + (this.rnd() - 0.5) * 2,
            sp = 5 + this.rnd() * 4;
          b.vx = Math.cos(a) * sp;
          b.vz = Math.sin(a) * sp;
          b.vy = 4 + this.rnd() * 3;
          b.yaw = Math.atan2(b.vx, b.vz);
        }
      } else {
        // pecking about: the odd hop and turn
        b.hopT -= dt;
        if (b.hopT <= 0) {
          b.hopT = 0.6 + this.rnd() * 2.4;
          b.yaw += (this.rnd() - 0.5) * 2;
          if (b.ledge) {
            // along the coping, never off it
            const t = Math.max(-b.ledge.half, Math.min(b.ledge.half, b.u + (this.rnd() - 0.5) * 0.5));
            b.u = t;
            b.x = b.ledge.x + b.ledge.tx * t;
            b.z = b.ledge.z + b.ledge.tz * t;
          } else {
            b.x += Math.sin(b.yaw) * 0.25;
            b.z += Math.cos(b.yaw) * 0.25;
          }
        }
        if (d > 160) {
          b.gone = true;
          B.splice(i, 1);
          continue;
        }
      }
      if (n >= this.birdMesh.instanceMatrix.count) continue;
      q.setFromAxisAngle(up, b.yaw);
      this.birdMesh.setMatrixAt(n, m4.compose(v.set(b.x, b.y, b.z), q, s));
      this.birdFlap[n * 2] = b.phase;
      this.birdFlap[n * 2 + 1] = b.fly ? 1 : 0;
      n++;
    }
    this.birdMesh.count = n;
    this.birdMesh.instanceMatrix.needsUpdate = true;
    this.birdMesh.geometry.attributes.aFlap.needsUpdate = true;
  }
}
