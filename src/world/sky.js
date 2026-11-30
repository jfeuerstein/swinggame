// Shared lighting/fog environment + sky dome.  Every custom shader reads the
// same uniforms so one "time of day" preset recolours the whole city.
import * as THREE from 'three';

const C = (h) => new THREE.Color(h);
export const TIMES = {
  golden: { label: 'Golden Hour', sun: [-0.62, 0.34, 0.45], sunCol: C('#ffc58a').multiplyScalar(1.25), sky: C('#6f8fc4'), gnd: C('#5a4a4a'),
            zenith: C('#3b63b0'), horizon: C('#ffb98a'), fog: C('#e8b08e'), fog2: C('#b89bb4'), density: 0.00030, night: 0.10, exposure: 1.0 },
  day: { label: 'Clear Day', sun: [0.35, 0.82, 0.42], sunCol: C('#fff4e0').multiplyScalar(1.15), sky: C('#9cc0ee'), gnd: C('#6a6a66'),
         zenith: C('#2f6fd0'), horizon: C('#bfe0ff'), fog: C('#c4dcf2'), fog2: C('#a9cdf2'), density: 0.00034, night: 0.0, exposure: 1.0 },
  morning: { label: 'Morning Haze', sun: [0.7, 0.3, -0.35], sunCol: C('#ffe2b8').multiplyScalar(1.1), sky: C('#a8b8d0'), gnd: C('#6b6460'),
             zenith: C('#6f9ad8'), horizon: C('#ffe6c8'), fog: C('#f1dfc9'), fog2: C('#d6dbe6'), density: 0.00062, night: 0.03, exposure: 1.0 },
  dusk: { label: 'Dusk', sun: [-0.75, 0.12, -0.2], sunCol: C('#ff8a5c').multiplyScalar(0.9), sky: C('#5a5fa8'), gnd: C('#3a3048'),
          zenith: C('#1d2466'), horizon: C('#ff8f6b'), fog: C('#c9708a'), fog2: C('#6a5aa0'), density: 0.00046, night: 0.62, exposure: 1.0 },
  night: { label: 'Night', sun: [0.3, 0.55, 0.5], sunCol: C('#8fa8ff').multiplyScalar(0.30), sky: C('#1c2650'), gnd: C('#241c2c'),
           zenith: C('#060a1e'), horizon: C('#3a2a5a'), fog: C('#241c40'), fog2: C('#141a3c'), density: 0.0004, night: 1.0, exposure: 1.0 },
  storm: { label: 'Overcast', sun: [0.2, 0.7, 0.3], sunCol: C('#cfd6e0').multiplyScalar(0.55), sky: C('#8a94a6'), gnd: C('#55585e'),
           zenith: C('#59647a'), horizon: C('#a9b2c0'), fog: C('#9aa4b4'), fog2: C('#8791a4'), density: 0.00085, night: 0.25, exposure: 1.0 },
};

export const FOG_GLSL = /* glsl */ `
uniform vec3 uFogCol, uFogCol2; uniform float uFogDensity;
vec3 applyFog(vec3 c, float depth, float y){
  float fd = depth * uFogDensity; float fog = 1.0 - exp(-fd * fd);
  fog *= mix(1.0, .55, smoothstep(60.0, 420.0, y));
  return mix(c, mix(uFogCol, uFogCol2, smoothstep(0.0, 300.0, y)), clamp(fog, 0.0, 1.0));
}`;

export class Environment {
  constructor(scene) {
    this.scene = scene;
    this.uniforms = {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
      uSkyCol: { value: new THREE.Color() }, uGndCol: { value: new THREE.Color() },
      uFogCol: { value: new THREE.Color() }, uFogCol2: { value: new THREE.Color() },
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
      uFogDensity: { value: 0.0004 }, uNight: { value: 0 }, uTime: { value: 0 },
    };
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.0);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.0);
    scene.add(this.hemi, this.sun, this.sun.target);
    scene.fog = new THREE.FogExp2(0xffffff, 0.0004);

    const geo = new THREE.SphereGeometry(1, 24, 14);
    this.dome = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: this.uniforms,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position * 100.0, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `precision highp float;
        uniform vec3 uZenith, uHorizon, uFogCol, uSunDir, uSunCol; uniform float uNight, uTime; varying vec3 vDir;
        float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.2, 1.0);
          vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 1.0, max(h, 0.0)), .55));
          col = mix(col, uFogCol, smoothstep(.12, -.04, h));
          float sd = max(dot(d, uSunDir), 0.0);
          col += uSunCol * (pow(sd, 350.0) * 2.2 + pow(sd, 18.0) * .28 + pow(sd, 3.0) * .12);
          // soft cloud bands
          if (d.y > 0.02) {
            vec2 cp = d.xz / (d.y + .25) * 1.6 + vec2(uTime * .004, 0.0);
            float c = noise(cp * 1.3) * .6 + noise(cp * 3.1) * .3 + noise(cp * 7.0) * .1;
            c = smoothstep(.52, .82, c) * smoothstep(.02, .25, d.y);
            vec3 cc = mix(uHorizon, vec3(1.0), .55) * (.55 + .45 * (1.0 - uNight)) + uSunCol * .15 * pow(sd, 2.0);
            col = mix(col, cc, c * .55);
            // stars
            float st = step(.9975, hash(floor(d.xz / (d.y + .4) * 220.0))) * uNight * smoothstep(.1, .5, d.y);
            col += vec3(st) * (1.0 - c);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -100;
    scene.add(this.dome);
    this.set('golden');
  }

  set(name) {
    const t = TIMES[name] || TIMES.golden;
    this.name = name; this.preset = t;
    const u = this.uniforms;
    u.uSunDir.value.set(...t.sun).normalize();
    u.uSunCol.value.copy(t.sunCol); u.uSkyCol.value.copy(t.sky); u.uGndCol.value.copy(t.gnd);
    u.uFogCol.value.copy(t.fog); u.uFogCol2.value.copy(t.fog2);
    u.uZenith.value.copy(t.zenith); u.uHorizon.value.copy(t.horizon);
    u.uFogDensity.value = t.density; u.uNight.value = t.night;
    this.hemi.color.copy(t.sky).multiplyScalar(2.4); this.hemi.groundColor.copy(t.gnd).multiplyScalar(2.0);
    this.sun.color.copy(t.sunCol).multiplyScalar(2.6);
    this.scene.fog.color.copy(t.fog); this.scene.fog.density = t.density;
    this.scene.background = null;
  }

  update(dt, camera) {
    this.uniforms.uTime.value += dt;
    this.dome.position.copy(camera.position);
    this.sun.position.copy(camera.position).addScaledVector(this.uniforms.uSunDir.value, 100);
    this.sun.target.position.copy(camera.position);
  }
}
