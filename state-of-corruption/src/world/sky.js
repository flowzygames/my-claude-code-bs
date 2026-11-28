// Sky dome, sun & moon, day/night cycle, weather, ocean, rain, lightning and atmospheric fog.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, lerp, smoothstep, damp, rand, pick, TAU } from '../util.js';
import { WATER_Y } from './map.js';
import { TEX } from './textures.js';

const SKY_VS = `varying vec3 vDir; void main(){ vDir = position; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`;
const NOISE = `
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float hash3(vec3 p){ p = fract(p*vec3(443.897,441.423,437.195)); p += dot(p, p.yzx+19.19); return fract((p.x+p.y)*p.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+vec2(17.0,31.0); a*=0.5; } return s; }
`;
const SKY_FS = `
uniform vec3 uTop, uHorizon, uSunDir, uMoonDir, uSunColor, uCloudLit, uCloudDark;
uniform float uNight, uCloud, uTime, uSunGlow, uFlash;
varying vec3 vDir;
${NOISE}
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.42));
  col = mix(col, uHorizon * 0.8, smoothstep(0.0, -0.25, d.y));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 900.0) * 8.0 + pow(sd, 60.0) * 0.5 + pow(sd, 6.0) * 0.22) * uSunGlow;
  float md = max(dot(d, uMoonDir), 0.0);
  col += vec3(0.75, 0.82, 1.0) * (smoothstep(0.99955, 0.9997, md) * 1.6 + pow(md, 200.0) * 0.25 + pow(md, 12.0) * 0.05) * uNight;
  if (uNight > 0.02 && d.y > 0.0) {
    vec3 p = d * 190.0; vec3 ip = floor(p); float r = hash3(ip);
    float tw = 0.6 + 0.4 * sin(uTime * 2.5 + r * 90.0);
    vec3 fp = fract(p) - 0.5; float fall = smoothstep(0.42, 0.0, length(fp));
    col += vec3(0.9, 0.95, 1.0) * step(0.9935, r) * fall * tw * uNight * (1.0 - uCloud) * smoothstep(0.0, 0.25, d.y) * 1.6;
  }
  if (d.y > -0.02) {
    vec2 uv = d.xz / (d.y + 0.12) * 1.1 + vec2(uTime * 0.006, uTime * 0.0035);
    float n = fbm(uv * 1.6);
    float cov = smoothstep(1.0 - uCloud * 0.95 - 0.08, 1.0 - uCloud * 0.55 + 0.12, n + 0.18);
    float shade = fbm(uv * 3.1 + 4.0);
    vec3 cc = mix(uCloudDark, uCloudLit, shade);
    cc += uSunColor * pow(sd, 8.0) * 0.35 * uSunGlow;
    cc += vec3(0.7, 0.75, 1.0) * uFlash;
    col = mix(col, cc, cov * smoothstep(-0.02, 0.18, d.y) * 0.92);
  }
  gl_FragColor = vec4(col, 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const WATER_VS = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const WATER_FS = `
uniform vec3 uTop, uHorizon, uSunDir, uSunColor, uDeep, uFogColor, uCity;
uniform float uTime, uFogDensity, uSunGlow, uNight;
varying vec3 vW;
${NOISE}
void main(){
  vec2 p = vW.xz;
  float t = uTime;
  vec3 v = cameraPosition - vW; float dist = length(v); v /= dist;
  float fade = clamp(1.0 - dist / 900.0, 0.15, 1.0);
  vec2 g = vec2(0.0);
  g += vec2(cos(p.x * 0.11 + t * 0.9), cos(p.y * 0.13 + t * 0.7)) * 0.10;
  g += vec2(cos(p.x * 0.37 - p.y * 0.21 + t * 1.6), cos(p.y * 0.41 + p.x * 0.17 - t * 1.3)) * 0.10;
  float nn = vnoise(p * 0.9 + t * 0.6) - 0.5, n2 = vnoise(p * 2.3 - t * 0.9) - 0.5;
  g += vec2(nn, n2) * 0.35;
  vec3 n = normalize(vec3(g.x * fade, 1.0, g.y * fade));
  float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  vec3 r = reflect(-v, n); r.y = abs(r.y);
  vec3 sky = mix(uHorizon, uTop, pow(clamp(r.y, 0.0, 1.0), 0.5));
  float spec = pow(max(dot(r, uSunDir), 0.0), 220.0) * 6.0 + pow(max(dot(r, uSunDir), 0.0), 24.0) * 0.35;
  vec3 col = mix(uDeep, sky, 0.18 + 0.72 * fres) + uSunColor * spec * uSunGlow;
  // warm shimmer of city lights at night
  col += uCity * uNight * (0.5 + nn) * fres * 0.6;
  float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogColor, f);
  gl_FragColor = vec4(col, 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const RAIN_VS = `
attribute float aEnd; attribute float aSpeed;
uniform vec3 uCam; uniform float uTime; uniform vec2 uWind; uniform float uAmount;
varying float vA;
void main(){
  vec3 p = position;
  float H = 26.0, R = 22.0;
  p.y = mod(p.y - uTime * aSpeed, H);
  p.xz = mod(p.xz - uCam.xz + R, 2.0 * R) - R;
  vec3 w = vec3(uCam.x + p.x, uCam.y - 9.0 + p.y, uCam.z + p.z);
  w.y += aEnd * 0.75; w.xz -= uWind * aEnd * 0.06;
  w.xz += uWind * (H - p.y) * -0.03;
  vA = (1.0 - aEnd * 0.6) * step(fract(position.x * 7.13 + position.z * 3.7), uAmount);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const RAIN_FS = `uniform vec3 uColor; varying float vA; void main(){ if (vA < 0.01) discard; gl_FragColor = vec4(uColor, 0.34 * vA);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const WEATHERS = {
  clear: { cloud: 0.12, rain: 0, fog: 0, dark: 0 },
  cloudy: { cloud: 0.62, rain: 0, fog: 0.05, dark: 0.12 },
  overcast: { cloud: 0.95, rain: 0, fog: 0.15, dark: 0.3 },
  rain: { cloud: 0.98, rain: 0.6, fog: 0.3, dark: 0.42 },
  storm: { cloud: 1.0, rain: 1.0, fog: 0.42, dark: 0.6 },
  fog: { cloud: 0.7, rain: 0, fog: 1.0, dark: 0.25 },
};
const WEATHER_NAMES = { clear: 'Clear', cloudy: 'Partly cloudy', overcast: 'Overcast', rain: 'Rain', storm: 'Thunderstorm', fog: 'Fog' };

const C = (h) => new THREE.Color(h);
const K = {
  nightTop: C(0x03050c), nightHor: C(0x0b1222), duskTop: C(0x24376e), duskHor: C(0xff8648), dayTop: C(0x2460c4), dayHor: C(0x9cc6ee),
  sunDay: C(0xfff4e0), sunLow: C(0xff9a50), moon: C(0x8ea4d8),
};
const _c1 = new THREE.Color(), _c2 = new THREE.Color(), _v = new THREE.Vector3();

export class Sky {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.hour = 8.5; this.dayCount = 1; this.timeScale = 1 / 60; // game hours per real second (1 day = 24 min)
    this.sunDir = new THREE.Vector3(0, 1, 0); this.moonDir = new THREE.Vector3(0, -1, 0);
    this.night = 0; this.lampsOn = 0; this.daylight = 1; this.wetness = 0;
    this.weather = 'clear'; this.w = { cloud: 0.12, rain: 0, fog: 0, dark: 0 }; this.wt = { ...WEATHERS.clear };
    this.weatherTimer = rand(200, 420); this.locked = false; this.interior = false; this.flash = 0; this.flashT = rand(4, 12);
    this.fogColor = new THREE.Color(); this.horizon = new THREE.Color(); this.top = new THREE.Color(); this.sunColor = new THREE.Color();
    this.t = 0; this.fogMul = 1; this.baseFog = G.quality.fog;
    this.wind = new THREE.Vector2(2.5, 1.0);

    const u = this.u = {
      uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSunDir: { value: this.sunDir }, uMoonDir: { value: this.moonDir },
      uSunColor: { value: new THREE.Color() }, uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() },
      uNight: { value: 0 }, uCloud: { value: 0.1 }, uTime: { value: 0 }, uSunGlow: { value: 1 }, uFlash: { value: 0 },
    };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ uniforms: u, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false }));
    this.dome.scale.setScalar(900); this.dome.frustumCulled = false; this.dome.renderOrder = -10;
    scene.add(this.dome);

    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = G.quality.shadows;
    if (G.quality.shadows) {
      const s = this.sun.shadow; s.mapSize.set(G.quality.shadowMap, G.quality.shadowMap);
      const R = G.quality.shadowRange; s.camera.left = -R; s.camera.right = R; s.camera.top = R; s.camera.bottom = -R; s.camera.near = 1; s.camera.far = 600;
      s.bias = -0.0005; s.normalBias = 0.06;
    }
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbcd4ff, 0x4a4438, 0.9);
    scene.add(this.hemi);
    this.amb = new THREE.AmbientLight(0xffffff, 0);
    scene.add(this.amb);
    scene.fog = new THREE.FogExp2(0x9cc6ee, 0.001);

    // ocean
    const wu = this.wu = { uTop: u.uTop, uHorizon: u.uHorizon, uSunDir: u.uSunDir, uSunColor: u.uSunColor, uDeep: { value: new THREE.Color(0x0a2a3a) }, uFogColor: { value: this.fogColor }, uCity: { value: new THREE.Color(0xffb060) }, uTime: u.uTime, uFogDensity: { value: 0.001 }, uSunGlow: u.uSunGlow, uNight: u.uNight };
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000, 1, 1), new THREE.ShaderMaterial({ uniforms: wu, vertexShader: WATER_VS, fragmentShader: WATER_FS }));
    this.water.rotation.x = -Math.PI / 2; this.water.position.set(1000, WATER_Y, 1200); this.water.frustumCulled = false;
    scene.add(this.water);

    // rain
    const N = G.quality.rain, pos = new Float32Array(N * 6), end = new Float32Array(N * 2), spd = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const x = rand(-22, 22), y = rand(0, 26), z = rand(-22, 22), s = rand(20, 30);
      pos.set([x, y, z, x, y, z], i * 6); end[i * 2] = 0; end[i * 2 + 1] = 1; spd[i * 2] = s; spd[i * 2 + 1] = s;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rg.setAttribute('aEnd', new THREE.BufferAttribute(end, 1)); rg.setAttribute('aSpeed', new THREE.BufferAttribute(spd, 1));
    this.ru = { uCam: { value: new THREE.Vector3() }, uTime: u.uTime, uWind: { value: this.wind }, uAmount: { value: 0 }, uColor: { value: new THREE.Color(0xaab8c8) } };
    this.rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ uniforms: this.ru, vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false }));
    this.rain.frustumCulled = false; this.rain.visible = false; this.rain.renderOrder = 8;
    scene.add(this.rain);

    // environment reflections
    this.pmrem = null; this.envScene = null; this.envRT = null; this.envKey = '';
    if (G.quality.env) {
      this.pmrem = new THREE.PMREMGenerator(renderer);
      this.envScene = new THREE.Scene();
      const d2 = new THREE.Mesh(this.dome.geometry, this.dome.material); d2.scale.setScalar(100); d2.frustumCulled = false; this.envScene.add(d2);
    }
    this._applyTime(0, true);
  }

  setTime(h) { this.hour = ((h % 24) + 24) % 24; this._applyTime(0, true); }
  setWeather(type, instant = false, lock = null) {
    if (!WEATHERS[type]) return;
    this.weather = type; this.wt = { ...WEATHERS[type] };
    if (lock !== null) this.locked = lock;
    if (instant) { Object.assign(this.w, this.wt); this.wetness = this.wt.rain > 0 ? 1 : 0; }
    this.weatherTimer = rand(240, 480);
  }
  get weatherName() { return WEATHER_NAMES[this.weather]; }
  get clock() { const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60); return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m; }
  get isNight() { return this.night > 0.5; }

  setInterior(on, tint = 0xfff0dc, level = 1.0) {
    this.interior = on;
    this.rain.visible = false;
    this.dome.visible = !on; this.water.visible = !on;
    if (on) { this.amb.color.set(tint); this.amb.intensity = level; }
    else this.amb.intensity = 0;
  }

  _applyTime(dt, force) {
    const th = (this.hour - 6) / 12 * Math.PI;
    this.sunDir.set(Math.cos(th), Math.sin(th), 0.38).normalize();
    this.moonDir.set(-Math.cos(th) * 0.8, Math.max(0.25, -Math.sin(th)), -0.45).normalize();
    const e = this.sunDir.y; // sine of elevation
    const day = smoothstep(-0.06, 0.28, e), dusk = 1 - Math.abs(clamp((e - 0.02) / 0.3, -1, 1));
    this.night = smoothstep(0.06, -0.14, e);
    this.daylight = smoothstep(-0.1, 0.2, e);
    const w = this.w, dark = w.dark;
    this.lampsOn = clamp(smoothstep(0.16, 0.0, e) + dark * 0.55, 0, 1);
    // sky colours
    const top = this.top, hor = this.horizon;
    top.copy(K.nightTop).lerp(K.duskTop, smoothstep(-0.22, 0.02, e)).lerp(K.dayTop, smoothstep(0.0, 0.32, e));
    hor.copy(K.nightHor).lerp(K.duskHor, smoothstep(-0.2, 0.0, e) * dusk * 0.85 + smoothstep(-0.2, 0.02, e) * 0.15).lerp(K.dayHor, smoothstep(0.03, 0.36, e));
    // overcast greys things out
    const grey = _c1.setRGB(0.6, 0.64, 0.7).multiplyScalar(0.12 + 0.88 * this.daylight * (1 - dark * 0.6));
    top.lerp(grey, w.cloud * w.cloud * 0.9); hor.lerp(_c2.copy(grey).multiplyScalar(1.12), w.cloud * w.cloud * 0.85 + w.fog * 0.1);
    this.sunColor.copy(K.sunLow).lerp(K.sunDay, smoothstep(0.05, 0.4, e));
    const u = this.u;
    u.uTop.value.copy(top); u.uHorizon.value.copy(hor); u.uSunColor.value.copy(this.sunColor);
    u.uNight.value = this.night; u.uCloud.value = w.cloud; u.uSunGlow.value = smoothstep(-0.08, 0.02, e) * (1 - w.cloud * 0.85);
    u.uCloudLit.value.setRGB(1, 1, 1).multiplyScalar(0.06 + 0.94 * this.daylight).lerp(this.sunColor, dusk * 0.5 * this.daylight).multiplyScalar(1 - dark * 0.5);
    u.uCloudDark.value.setRGB(0.42, 0.46, 0.54).multiplyScalar(0.05 + 0.75 * this.daylight * (1 - dark * 0.55));
    if (this.night > 0.3) { u.uCloudLit.value.lerp(_c1.setRGB(0.16, 0.13, 0.12), this.night * 0.8); u.uCloudDark.value.lerp(_c1.setRGB(0.05, 0.05, 0.07), this.night * 0.8); }
    u.uFlash.value = this.flash;
    // lights
    const sunUp = smoothstep(-0.04, 0.1, e);
    const lightDir = sunUp > 0.01 ? this.sunDir : this.moonDir;
    if (!this.interior) {
      this.sun.color.copy(sunUp > 0.01 ? this.sunColor : K.moon);
      this.sun.intensity = (sunUp > 0.01 ? lerp(0.0, 3.0, sunUp) * (1 - w.cloud * w.cloud * 0.68) * (1 - dark * 0.35) : 0.32 * (1 - w.cloud * 0.7)) + this.flash * 2.5;
      this.hemi.color.copy(top).lerp(hor, 0.5).multiplyScalar(1.0).lerp(_c1.setRGB(0.5, 0.56, 0.72), this.night * 0.6);
      this.hemi.groundColor.setRGB(0.32, 0.29, 0.25).multiplyScalar(0.35 + 0.65 * this.daylight);
      this.hemi.intensity = (lerp(0.66, 1.3, this.daylight) * (1 - dark * 0.22) + w.cloud * 0.45 * this.daylight) * (G.quality.env ? 1 : 1.5) + this.flash * 2;
    } else { this.sun.intensity = 0; this.hemi.intensity = 0.25; this.hemi.color.set(0xffffff); this.hemi.groundColor.set(0x6a6258); }
    this._lightDir = lightDir;
    // fog
    this.fogColor.copy(hor).lerp(top, 0.25).multiplyScalar(1 - this.night * 0.25).lerp(_c1.setRGB(0.06, 0.07, 0.1), this.night * 0.35);
    if (this.flash > 0) this.fogColor.lerp(_c1.setRGB(0.6, 0.65, 0.8), this.flash * 0.6);
    const dens = this.interior ? 0.0004 : (this.baseFog + w.fog * 0.0052 + w.rain * 0.0014 + this.night * 0.0002) * this.fogMul;
    this.scene.fog.color.copy(this.interior ? _c1.setRGB(0.02, 0.02, 0.025) : this.fogColor); this.scene.fog.density = dens;
    this.wu.uFogDensity.value = dens;
    this.wu.uDeep.value.setRGB(0.03, 0.14, 0.2).multiplyScalar(0.1 + 0.9 * this.daylight).lerp(_c1.copy(hor).multiplyScalar(0.3), w.cloud * 0.5);
    if (this.scene.background !== null) this.scene.background = null;
    void force; void dt;
  }

  update(dt, cam, focus) {
    this.t += dt; this.u.uTime.value = this.t;
    if (!G.paused) {
      this.hour += dt * this.timeScale; if (this.hour >= 24) { this.hour -= 24; this.dayCount++; if (G.economy) G.economy.onNewDay(); }
    }
    // weather drift
    const w = this.w, k = 1 - Math.exp(-dt / 14);
    w.cloud += (this.wt.cloud - w.cloud) * k; w.rain += (this.wt.rain - w.rain) * k; w.fog += (this.wt.fog - w.fog) * k; w.dark += (this.wt.dark - w.dark) * k;
    if (!this.locked) { this.weatherTimer -= dt; if (this.weatherTimer <= 0) this.setWeather(pick(['clear', 'clear', 'clear', 'cloudy', 'cloudy', 'overcast', 'rain', 'rain', 'storm', 'fog'])); }
    this.wetness = clamp(this.wetness + (w.rain > 0.15 ? dt / 25 : -dt / 90), 0, 1);
    // lightning
    this.flash = Math.max(0, this.flash - dt * 5);
    if (w.rain > 0.8 && !this.interior) {
      this.flashT -= dt;
      if (this.flashT <= 0) { this.flashT = rand(5, 16); this.flash = 1; this._flash2 = 0.12; if (G.audio) G.audio.thunder(rand(0.3, 2.2)); }
      if (this._flash2 > 0) { this._flash2 -= dt; if (this._flash2 <= 0) this.flash = 0.8; }
    }
    this._applyTime(dt, false);
    // follow camera
    this.dome.position.copy(cam.position);
    const rainOn = w.rain > 0.03 && !this.interior;
    this.rain.visible = rainOn;
    if (rainOn) { this.ru.uCam.value.copy(cam.position); this.ru.uAmount.value = clamp(w.rain * 1.15, 0, 1); this.ru.uColor.value.setRGB(0.66, 0.72, 0.8).multiplyScalar(0.35 + 0.65 * this.daylight + this.flash); }
    // sun & shadows centred on the action
    const f = focus || cam.position;
    const d = this._lightDir;
    if (G.quality.shadows) {
      const R = G.quality.shadowRange, texel = (2 * R) / G.quality.shadowMap * 4;
      const fx = Math.round(f.x / texel) * texel, fz = Math.round(f.z / texel) * texel;
      this.sun.target.position.set(fx, 0, fz);
      this.sun.position.set(fx + d.x * 300, Math.max(40, d.y * 300), fz + d.z * 300);
      this.sun.castShadow = !this.interior && this.sun.intensity > 0.15;
    } else { this.sun.target.position.set(f.x, 0, f.z); this.sun.position.set(f.x + d.x * 300, Math.max(40, d.y * 300), f.z + d.z * 300); }
    this.sun.target.updateMatrixWorld();
    // environment map refresh (sparingly)
    if (this.pmrem) {
      const key = Math.round(this.sunDir.y * 9) + '|' + Math.round(w.cloud * 4) + '|' + (this.night > 0.5 ? 1 : 0);
      if (key !== this.envKey && (this._envCool = (this._envCool || 0) - dt) <= 0) {
        this.envKey = key; this._envCool = 4;
        const rt = this.pmrem.fromScene(this.envScene, 0, 1, 1000);
        if (this.envRT) this.envRT.dispose();
        this.envRT = rt; this.scene.environment = rt.texture;
      }
      this.scene.environmentIntensity = this.interior ? 0.25 : 0.25 + 0.75 * this.daylight;
    }
  }
}

// Blinking aviation beacons + lighthouse sweep
export class WorldFx {
  constructor(scene, world) {
    this.world = world;
    const n = world.beacons.length, pos = new Float32Array(n * 3), size = new Float32Array(n);
    world.beacons.forEach((b, i) => { pos[i * 3] = b.x; pos[i * 3 + 1] = b.y; pos[i * 3 + 2] = b.z; size[i] = b.big ? 9 : 5; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: TEX.glow }, uI: { value: 0 }, uScale: { value: 600 } },
      vertexShader: `attribute float size; uniform float uScale; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(size*uScale/-mv.z, 2.0, 60.0); }`,
      fragmentShader: `uniform sampler2D map; uniform float uI; void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vec3(1.0,0.12,0.08)*t.a*uI*2.2,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 6; scene.add(this.points);
    // lighthouse beam
    if (world.lighthouse) {
      const cg = new THREE.ConeGeometry(9, 150, 12, 1, true); cg.translate(0, -75, 0); cg.rotateX(-Math.PI / 2); // apex at origin, opening along -z ... flipped below
      this.beamMat = new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      this.beam = new THREE.Group();
      for (const s of [0, Math.PI]) { const m = new THREE.Mesh(cg, this.beamMat); m.rotation.y = s; this.beam.add(m); }
      this.beam.position.set(world.lighthouse.x, world.lighthouse.y, world.lighthouse.z); this.beam.renderOrder = 7;
      scene.add(this.beam);
    }
  }
  update(dt, t, sky) {
    const blink = (t % 1.6) < 0.22 ? 1 : (t % 1.6) < 0.5 ? 0.25 : 0.0;
    this.mat.uniforms.uI.value = blink * (0.35 + 0.65 * sky.lampsOn);
    this.mat.uniforms.uScale.value = G.renderer.domElement.height * 0.55;
    if (this.beam) { this.beam.rotation.y = t * 0.5; this.beamMat.opacity = 0.085 * sky.night * (1 + sky.w.fog); this.beam.visible = sky.night > 0.05 && !sky.interior; }
    for (const f of this.world.updaters) f(dt, t);
  }
}
