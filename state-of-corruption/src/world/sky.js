// Sky dome (scattering gradient, sun, moon, stars, two cloud layers), day/night lighting, weather, ocean, rain,
// lightning, shadow fitting, exposure and colour grade.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, lerp, smoothstep, rand, pick } from '../util.js';
import { WATER_Y, groundHeight, BOUNDS } from './map.js';
import { TEX } from './textures.js';
import { FOG_GLSL } from '../engine/renderer.js';
import { reactive } from '../engine/postfx.js';

const SKY_VS = `varying vec3 vDir; void main(){ vDir = position; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`;
const NOISE = `
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float hash3(vec3 p){ p = fract(p*vec3(443.897,441.423,437.195)); p += dot(p, p.yzx+19.19); return fract((p.x+p.y)*p.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+vec2(17.0,31.0); a*=0.5; } return s; }
float fbm5(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.07+vec2(13.0,29.0); a*=0.5; } return s; }
float fbm3(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=p*2.11+vec2(7.0,19.0); a*=0.5; } return s; }
`;
const SKY_FS = `
uniform vec3 uTop, uHorizon, uFog, uSunDir, uMoonDir, uSunColor, uCloudLit, uCloudDark, uCity, uFlashDir;
uniform float uNight, uDusk, uCloud, uTime, uSunGlow, uSunUp, uFlash, uHaze, uFogAmt, uDisc;
uniform vec2 uWindOff;
varying vec3 vDir;
${NOISE}
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0), hz = 1.0 - h;
  float mu = dot(d, uSunDir), mup = max(mu, 0.0);
  // gradient: by day the blue holds until low on the dome; at dusk the warm band climbs
  vec3 col = mix(uTop, uHorizon, pow(hz, mix(3.4, 1.7, uDusk)));
  // sunset: warm toward the sun, a rose anti-twilight belt opposite it
  float az = dot(normalize(d.xz + vec2(1.0e-5)), normalize(uSunDir.xz + vec2(1.0e-5)));
  float low = pow(hz, 2.6);
  col = mix(col, uSunColor * vec3(1.05, 0.6, 0.3), uDusk * low * smoothstep(-0.5, 1.0, az) * 0.75 * uSunUp);
  col += vec3(0.42, 0.18, 0.3) * uDusk * smoothstep(0.1, -1.0, az) * pow(hz, 5.0) * (1.0 - pow(hz, 26.0)) * 0.42 * (1.0 - uCloud);
  // night: stars, the galaxy and the glow of the city on the lower sky
  if (uNight > 0.02 && d.y > 0.0) {
    float vis = uNight * (1.0 - uCloud) * smoothstep(0.02, 0.3, d.y);
    vec3 p = d * 190.0; vec3 ip = floor(p); float r = hash3(ip);
    float tw = 0.65 + 0.35 * sin(uTime * 2.3 + r * 90.0);
    vec3 fp = fract(p) - 0.5; float fall = smoothstep(0.42, 0.0, length(fp));
    vec3 tint = mix(vec3(1.0, 0.86, 0.72), vec3(0.72, 0.84, 1.0), fract(r * 37.0));
    col += tint * step(0.9925, r) * fall * tw * vis * (0.6 + 2.4 * fract(r * 113.0));
    vec3 p2 = d * 420.0; float r2 = hash3(floor(p2)); float f2 = smoothstep(0.45, 0.0, length(fract(p2) - 0.5));
    col += vec3(0.8, 0.86, 1.0) * step(0.985, r2) * f2 * vis * 0.42;
    float band = exp(-pow(dot(d, normalize(vec3(0.42, 0.38, -0.82))) * 4.2, 2.0));
    col += vec3(0.5, 0.56, 0.75) * band * (0.35 + fbm3(d.xz * 5.0 + d.y * 3.0)) * 0.045 * vis;
  }
  col += uCity * uNight * (pow(hz, 4.0) * 0.5 + pow(hz, 14.0) * 0.7);
  // moon: shaded disc with maria, gibbous phase
  float md = dot(d, uMoonDir);
  if (md > 0.99 && uNight > 0.02) {
    vec3 mx = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0))), my = cross(mx, uMoonDir);
    vec2 mp = vec2(dot(d, mx), dot(d, my)) / 0.021; float mr = dot(mp, mp);
    if (mr < 1.0) {
      float mz = sqrt(1.0 - mr);
      float lit = smoothstep(-0.12, 0.3, mp.x * 0.72 + mp.y * 0.2 + mz * 0.66);
      float alb = 0.72 + 0.28 * smoothstep(0.35, 0.7, fbm(mp * 2.1 + 3.0));
      vec3 mc = vec3(0.9, 0.93, 1.0) * alb * (0.05 + 0.95 * lit) * (0.55 + 0.45 * mz) * 2.6;
      col = mix(col, mc * uNight, smoothstep(1.0, 0.88, mr));
    }
  }
  col += vec3(0.6, 0.7, 1.0) * (pow(max(md, 0.0), 400.0) * 0.35 + pow(max(md, 0.0), 24.0) * 0.07) * uNight * (1.0 - uCloud * 0.7);
  // clouds
  float sunThrough = 1.0;
  if (d.y > -0.01) {
    vec2 uv = d.xz / (d.y + 0.09);
    float fade = smoothstep(-0.01, 0.17, d.y);
    // high cirrus: thin, stretched streaks
    vec2 cu = uv * 0.3 + uWindOff * 0.35; cu = vec2(cu.x * 0.45 + cu.y * 0.2, cu.y * 1.7 - cu.x * 0.25);
    float ci = smoothstep(0.5, 0.86, fbm3(cu * 2.2)) * 0.34 * (1.0 - uCloud) * fade;
    col = mix(col, mix(uCloudLit, col, 0.35), ci);
    // cumulus / stratus deck
    vec2 p = uv * 0.52 + uWindOff;
    float warp = vnoise(p * 0.7 + 7.0);
    vec2 pw = p + warp * 0.55;
    float n = fbm5(pw);
    float thr = mix(0.8, 0.2, uCloud);
    float dens = smoothstep(thr, thr + 0.26, n);
    if (dens > 0.001) {
      vec2 sd = normalize(mix(uMoonDir.xz, uSunDir.xz, uSunUp) + vec2(1.0e-4)) * 0.2;
      float n2 = fbm(pw + sd);
      float light = 1.0 - smoothstep(thr - 0.06, thr + 0.42, n2) * 0.82;
      vec3 cc = mix(uCloudDark, uCloudLit, light);
      cc = mix(cc, uCloudDark * 0.85, smoothstep(0.55, 1.0, dens) * 0.3);
      cc += uSunColor * pow(mup, 7.0) * (1.0 - dens * 0.75) * 0.8 * uSunUp;       // silver lining
      // golden hour: the whole deck takes the low sun, hottest toward it; after sunset the undersides glow rose
      cc += uSunColor * vec3(1.0, 0.62, 0.4) * uDusk * uSunUp * (0.18 + 0.7 * smoothstep(-0.4, 1.0, az)) * (1.0 - dens * 0.45) * (0.35 + 0.65 * light) * 0.55;
      cc += vec3(0.55, 0.22, 0.32) * uDusk * (1.0 - uSunUp) * (1.0 - uNight) * smoothstep(-0.6, 1.0, az) * (1.0 - light * 0.5) * 0.35;
      cc += uCity * uNight * (0.25 + 0.5 * pow(hz, 3.0));                             // lit from the streets below
      float fd = max(dot(d, uFlashDir), 0.0);
      cc += vec3(0.75, 0.82, 1.0) * uFlash * (0.25 + 2.6 * pow(fd, 5.0)) * (0.6 + 0.8 * n2);
      cc = mix(cc, uFog, (1.0 - smoothstep(0.0, 0.32, d.y)) * 0.55);                  // far clouds sink into haze
      float a = dens * fade * 0.97;
      col = mix(col, cc, a); sunThrough = 1.0 - a;
    }
  }
  // haze: the horizon line takes the fog colour so distant geometry melts into the sky
  col = mix(col, uFog, max(smoothstep(uHaze, 0.0, d.y), uFogAmt));
  // sun: wide Mie glow, corona, disc
  float glow = pow(mup, 6.0) * 0.16 * (0.35 + 0.65 * low) + pow(mup, 48.0) * 0.4 + pow(mup, 420.0) * 1.6;
  col += uSunColor * glow * uSunGlow;
  float disc = smoothstep(0.999935, 0.99996, mu);
  col += uSunColor * disc * uDisc * uSunUp * sunThrough * sunThrough * (1.0 - uFogAmt);
  col += vec3(0.7, 0.76, 1.0) * uFlash * 0.12;
  gl_FragColor = vec4(col, 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const WATER_VS = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const WATER_FS = `
uniform vec3 uTop, uHorizon, uSunDir, uMoonDir, uSunColor, uDeep, uShallow, uFogColor, uCity, uFoam;
uniform float uTime, uFogDensity, uSunGlow, uNight, uChop, uRain, uCloud;
uniform sampler2D tShore; uniform vec4 uShoreRect;
varying vec3 vW;
${NOISE}
${FOG_GLSL}
void wave(vec2 p, vec2 dir, float freq, float amp, float speed, inout vec2 grad, inout float hgt){
  float ph = dot(p, dir) * freq + uTime * speed; grad += dir * (cos(ph) * amp * freq); hgt += sin(ph) * amp;
}
void main(){
  vec2 p = vW.xz; float t = uTime;
  vec3 ray = vW - cameraPosition; float dist = length(ray); vec3 v = -ray / dist;
  // shore depth (metres of water; negative on land)
  vec2 suv = (p - uShoreRect.xy) * uShoreRect.zw;
  float depth = 6.0;
  if (suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0) depth = (texture2D(tShore, suv).r - 0.5) * 12.0;
  // swell + chop
  vec2 g = vec2(0.0); float hgt = 0.0;
  wave(p, vec2(0.944, 0.33), 0.085, 0.34, 0.85, g, hgt);
  wave(p, vec2(0.759, -0.651), 0.16, 0.17, 1.25, g, hgt);
  wave(p, vec2(-0.196, 0.981), 0.29, 0.085, 1.8, g, hgt);
  wave(p, vec2(0.707, 0.707), 0.61, 0.036, 2.5, g, hgt);
  float nearF = clamp(1.0 - dist / 120.0, 0.0, 1.0), midF = clamp(1.0 - dist / 650.0, 0.0, 1.0);
  g += (vec2(vnoise(p * 0.33 + t * 0.35), vnoise(p * 0.33 - t * 0.3 + 3.0)) - 0.5) * 0.3 * midF;
  float n1 = vnoise(p * 1.3 + t * 0.7), n2 = vnoise(p * 1.3 - t * 0.6 + 9.0);
  g += (vec2(n1, n2) - 0.5) * 0.55 * nearF;
  float nearF2 = nearF * nearF; nearF2 *= nearF2;
  g += (vec2(vnoise(p * 4.3 + t * 1.2), vnoise(p * 4.3 - t * 1.1 + 5.0)) - 0.5) * (0.4 + uRain * 0.6) * nearF2;
  g *= mix(0.3, 1.0, clamp(1.0 - dist / 1300.0, 0.0, 1.0)) * uChop * smoothstep(-0.2, 1.4, depth);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  float nv = max(dot(n, v), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
  vec3 r = reflect(-v, n); r.y = abs(r.y);
  vec3 sky = mix(uHorizon, uTop, pow(clamp(r.y, 0.0, 1.0), 0.45));
  sky = mix(sky, (uHorizon + uTop) * 0.5, uCloud * 0.5);
  float rs = max(dot(r, uSunDir), 0.0);
  sky += uSunColor * (pow(rs, 8.0) * 0.22) * uSunGlow;
  float glit = pow(rs, 520.0) * 26.0 * mix(1.0, 0.4 + 1.2 * n1, nearF) + pow(rs, 70.0) * 0.55;
  float rm = max(dot(r, uMoonDir), 0.0);
  vec3 spec = uSunColor * glit * uSunGlow + vec3(0.6, 0.7, 1.0) * (pow(rm, 300.0) * 5.0 + pow(rm, 40.0) * 0.12) * uNight * (1.0 - uCloud);
  // body colour: turquoise shallows over sand, deep blue-green offshore, light scattering through wave crests
  vec3 body = mix(uShallow, uDeep, 1.0 - exp(-max(depth, 0.0) * 0.5));
  body += uShallow * max(hgt, 0.0) * 0.35 * (1.0 - nv);
  vec3 col = mix(body, sky, fres) + spec;
  col += uCity * uNight * mix(0.9, 0.4 + n1, nearF) * fres * 0.7;
  // foam: surf lines rolling into the shallows, a lace at the waterline, whitecaps when it blows
  float shoreBand = smoothstep(1.6, 0.0, depth) * smoothstep(-0.25, 0.05, depth);
  float lines = 0.5 + 0.5 * sin(depth * 4.6 + t * 1.5 + n1 * 3.0);
  float foam = shoreBand * smoothstep(0.42, 0.9, lines * 0.6 + vnoise(p * 0.8 + t * 0.25) * 0.6 + shoreBand * 0.3);
  foam += smoothstep(0.35, 0.0, depth) * smoothstep(-0.25, 0.0, depth) * 0.8;
  foam += smoothstep(0.5, 0.95, hgt * 1.3 + vnoise(p * 0.16 + t * 0.12) * 0.8 - 0.25) * vnoise(p * vec2(0.35, 1.3) + t * 0.3) * clamp(uChop - 1.2, 0.0, 1.0) * clamp(1.0 - dist / 500.0, 0.0, 1.0);
  col = mix(col, uFoam, clamp(foam, 0.0, 1.0) * (0.55 + 0.45 * vnoise(p * 3.0 + t * 0.4)));
  col = mix(col, uFogColor, socFog(ray, uFogDensity));
  gl_FragColor = vec4(col, 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// rain: camera-facing streaks in a box that wraps around the camera
const RAIN_VS = `
attribute vec3 aPos; attribute vec2 aSeed;
uniform vec3 uCam; uniform float uTime, uAmount; uniform vec2 uWind, uDrift;
varying float vA; varying vec2 vQ;
void main(){
  const float H = 26.0, R = 22.0;
  vec3 p = aPos;
  p.y = mod(p.y - uTime * aSeed.x, H);
  p.xz = mod(p.xz + uDrift * (0.6 + aSeed.y * 0.6) - uCam.xz + R, 2.0 * R) - R;
  vec3 base = vec3(uCam.x + p.x, uCam.y - 9.0 + p.y, uCam.z + p.z);
  vec3 fall = normalize(vec3(uWind.x * 0.045, -1.0, uWind.y * 0.045));
  float len = 0.32 + aSeed.y * 0.5;
  vec3 a = base - fall * len * position.y;
  vec3 toCam = cameraPosition - a; float dist = length(toCam);
  vec3 side = normalize(cross(fall, toCam / dist));
  a += side * position.x * (0.005 + dist * 0.001);
  vQ = vec2(position.x * 2.0, position.y);
  vA = step(fract(aSeed.y * 7.13 + aSeed.x * 0.37), uAmount) * smoothstep(0.6, 2.2, dist) * (1.0 - smoothstep(16.0, 22.0, length(p.xz)));
  gl_Position = projectionMatrix * viewMatrix * vec4(a, 1.0);
}`;
const RAIN_FS = `uniform vec3 uColor; varying float vA; varying vec2 vQ;
void main(){ float a = vA * (1.0 - vQ.x * vQ.x) * (0.25 + 0.75 * (1.0 - vQ.y)); if (a < 0.01) discard; gl_FragColor = vec4(uColor, 0.36 * a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const WEATHERS = {
  clear: { cloud: 0.14, rain: 0, fog: 0, dark: 0 },
  cloudy: { cloud: 0.55, rain: 0, fog: 0.05, dark: 0.1 },
  overcast: { cloud: 0.95, rain: 0, fog: 0.15, dark: 0.3 },
  rain: { cloud: 0.98, rain: 0.6, fog: 0.3, dark: 0.42 },
  storm: { cloud: 1.0, rain: 1.0, fog: 0.42, dark: 0.6 },
  fog: { cloud: 0.7, rain: 0, fog: 1.0, dark: 0.25 },
};
const WEATHER_NAMES = { clear: 'Clear', cloudy: 'Partly cloudy', overcast: 'Overcast', rain: 'Rain', storm: 'Thunderstorm', fog: 'Fog' };

const C = (h) => new THREE.Color(h);
const K = {
  nightTop: C(0x02040b), nightHor: C(0x0a1122), duskTop: C(0x232c68), duskHor: C(0xff8a4c), dayTop: C(0x1b5cc9), dayHor: C(0xa6cdf2),
  sunDay: C(0xfff3de), sunGold: C(0xffc98a), sunLow: C(0xff8038), moon: C(0x8ea6dc), city: C(0xff9a4a), dawnHor: C(0xff9aa6), sunDawn: C(0xffb0a0),
};
const _c1 = new THREE.Color(), _c2 = new THREE.Color(), _c3 = new THREE.Color(), _v = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _sd = new THREE.Vector3(), _f = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0);

// depth of the bay sampled once into a small texture: drives shallows colour and shoreline foam
function shoreTexture(n) {
  const x0 = BOUNDS.x0 - 420, x1 = BOUNDS.x1 + 420, z0 = BOUNDS.z0 - 420, z1 = BOUNDS.z1 + 420;
  const data = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const h = groundHeight(x0 + (i + 0.5) / n * (x1 - x0), z0 + (j + 0.5) / n * (z1 - z0));
    data[i + j * n] = clamp(0.5 + (WATER_Y - h) / 12, 0, 1) * 255;
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return { tex: t, rect: new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)) };
}

export class Sky {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    const q = G.quality;
    this.hour = 8.5; this.dayCount = 1; this.timeScale = 1 / 60; // game hours per real second (1 day = 24 min)
    this.sunDir = new THREE.Vector3(0, 1, 0); this.moonDir = new THREE.Vector3(0, -1, 0);
    this.night = 0; this.lampsOn = 0; this.daylight = 1; this.wetness = 0; this.dusk = 0;
    this.weather = 'clear'; this.w = { ...WEATHERS.clear }; this.wt = { ...WEATHERS.clear };
    this.weatherTimer = rand(200, 420); this.locked = false; this.interior = false; this.remoteInterior = false; this.inK = 0; this.flash = 0; this.flashT = rand(4, 12);
    this.fogColor = new THREE.Color(); this.horizon = new THREE.Color(); this.top = new THREE.Color(); this.sunColor = new THREE.Color();
    this.t = 0; this.fogMul = 1; this.baseFog = q.fog;
    this.wind = new THREE.Vector2(2.5, 1.0); this.windOff = new THREE.Vector2(); this.rainDrift = new THREE.Vector2(); this.gust = 0;
    // read by the renderer's final pass
    this.grade = { exposure: 1, sat: 1.06, contrast: 0.2, vignette: 0.14, grain: 0.012, ao: 0.9, shadowTint: new THREE.Color(0, 0, 0), highTint: new THREE.Color(0, 0, 0), lift: new THREE.Vector3(), gamma: new THREE.Vector3(1, 1, 1), gain: new THREE.Vector3(1, 1, 1) };
    this.sunScreen = { x: 0.5, y: 0.5, flare: 0, shafts: 0, color: new THREE.Color(1, 0.9, 0.75) };

    const u = this.u = {
      uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uFog: { value: this.fogColor }, uSunDir: { value: this.sunDir }, uMoonDir: { value: this.moonDir },
      uSunColor: { value: new THREE.Color() }, uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() }, uCity: { value: new THREE.Color() }, uFlashDir: { value: new THREE.Vector3(1, 0.3, 0).normalize() },
      uNight: { value: 0 }, uDusk: { value: 0 }, uCloud: { value: 0.1 }, uTime: { value: 0 }, uSunGlow: { value: 1 }, uSunUp: { value: 1 }, uFlash: { value: 0 }, uHaze: { value: 0.03 }, uFogAmt: { value: 0 }, uDisc: { value: 42 },
      uWindOff: { value: this.windOff },
    };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ uniforms: u, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false }));
    this.dome.scale.setScalar(Math.min(900, q.far * 0.9)); this.dome.frustumCulled = false; this.dome.renderOrder = -10;
    scene.add(this.dome);

    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = q.shadows;
    if (q.shadows) {
      const s = this.sun.shadow; s.mapSize.set(q.shadowMap, q.shadowMap);
      const R = q.shadowRange; s.camera.left = -R; s.camera.right = R; s.camera.top = R; s.camera.bottom = -R; s.camera.near = 1; s.camera.far = 950;
      s.bias = -0.00035; s.normalBias = Math.max(0.035, (2 * R) / q.shadowMap * 0.7); s.radius = q.shadowSoft || 1;
    }
    scene.add(this.sun); scene.add(this.sun.target);
    // far shadow cascade: an unlit twin of the sun whose wide, coarse map the renderer's patched lighting uses past the near box
    this.sun2 = null;
    if (q.shadows && q.cascade) {
      const l = this.sun2 = new THREE.DirectionalLight(0xffffff, 0); l.castShadow = true;
      const s = l.shadow, R = q.cascadeRange || 600; s.mapSize.set(q.cascade, q.cascade);
      s.camera.left = -R; s.camera.right = R; s.camera.top = R; s.camera.bottom = -R; s.camera.near = 1; s.camera.far = 2400;
      s.bias = -0.0006; s.normalBias = Math.max(0.08, (2 * R) / q.cascade * 0.9); s.radius = 1.4; s.autoUpdate = false; s.needsUpdate = true;
      scene.add(l); scene.add(l.target); this._casT = 0;
    }
    this.hemi = new THREE.HemisphereLight(0xbcd4ff, 0x4a4438, 0.9);
    scene.add(this.hemi);
    this.amb = new THREE.AmbientLight(0xffffff, 0);
    scene.add(this.amb);
    scene.fog = new THREE.FogExp2(0x9cc6ee, 0.001);

    // ocean
    const shore = shoreTexture(q.level === 0 ? 192 : q.level === 1 ? 320 : 448);
    const wu = this.wu = {
      uTop: u.uTop, uHorizon: u.uHorizon, uSunDir: u.uSunDir, uMoonDir: u.uMoonDir, uSunColor: u.uSunColor, uDeep: { value: new THREE.Color(0x0a2a3a) }, uShallow: { value: new THREE.Color(0x1a7a78) }, uFoam: { value: new THREE.Color(1, 1, 1) },
      uFogColor: { value: this.fogColor }, uCity: u.uCity, uTime: u.uTime, uFogDensity: { value: 0.001 }, uSunGlow: u.uSunGlow, uNight: u.uNight, uChop: { value: 1 }, uRain: { value: 0 }, uCloud: u.uCloud,
      tShore: { value: shore.tex }, uShoreRect: { value: shore.rect },
    };
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000, 1, 1), new THREE.ShaderMaterial({ uniforms: wu, vertexShader: WATER_VS, fragmentShader: WATER_FS }));
    this.water.rotation.x = -Math.PI / 2; this.water.position.set(1000, WATER_Y, 1200); this.water.frustumCulled = false;
    scene.add(this.water);

    // rain streaks
    const N = q.rain, ap = new Float32Array(N * 3), as = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { ap[i * 3] = rand(-22, 22); ap[i * 3 + 1] = rand(0, 26); ap[i * 3 + 2] = rand(-22, 22); as[i * 2] = rand(19, 30); as[i * 2 + 1] = Math.random(); }
    const rg = new THREE.InstancedBufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3)); rg.setIndex([0, 1, 2, 0, 2, 3]);
    rg.setAttribute('aPos', new THREE.InstancedBufferAttribute(ap, 3)); rg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(as, 2)); rg.instanceCount = N;
    this.ru = { uCam: { value: new THREE.Vector3() }, uTime: u.uTime, uWind: { value: this.wind }, uDrift: { value: this.rainDrift }, uAmount: { value: 0 }, uColor: { value: new THREE.Color(0xaab8c8) } };
    this.rain = new THREE.Mesh(rg, reactive(new THREE.ShaderMaterial({ uniforms: this.ru, vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
    this.rain.frustumCulled = false; this.rain.visible = false; this.rain.renderOrder = 8;
    scene.add(this.rain);

    // lightning bolt: a jagged camera-facing ribbon rebuilt for every strike
    this.boltMax = 64;
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.boltMax * 6 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.boltMat = reactive(new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.6, 7), transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: true }), true);
    this.bolt = new THREE.Mesh(bg, this.boltMat); this.bolt.frustumCulled = false; this.bolt.visible = false; this.bolt.renderOrder = 9;
    scene.add(this.bolt);

    // environment reflections
    this.pmrem = null; this.envScene = null; this.envRT = null; this.envKey = '';
    if (q.env) {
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

  // a room far from the city (heist sets, the mod shop): the sky and the sea go away and the room's light takes over
  setInterior(on, tint = 0xfff0dc, level = 1.0) {
    this.remoteInterior = on; this.interior = on || this.inK > 0.5;
    this.rain.visible = false; this.bolt.visible = false;
    this.dome.visible = !on; this.water.visible = !on;
    if (on) { this.amb.color.set(tint); this._inLevel = level; this.amb.intensity = level * 0.62 + 0.3; this._inTint = this.amb.color.clone(); } // +0.3: even a nightclub needs readable faces
    else this.amb.intensity = this.inK * ((this._inLevel ?? 1) * 0.62 + 0.3);
  }
  // a room inside a city building (world/inworld.js): k is how far inside the camera is, 0 on the street, 1 well inside.
  // The street stays lit and visible through the windows; room light, fog and grade blend in with k.
  setBlend(k, tint = 0xfff0dc, level = 1.0) {
    if (this.remoteInterior) return;
    if (!Number.isFinite(k)) k = 0; if (!Number.isFinite(level)) level = 1;
    this.inK = k; this.interior = k > 0.5;
    if (k > 0) { if (tint !== this._bt) { this._bt = tint; this._inTint = (this._inTint || new THREE.Color()).set(tint); } this._inLevel = level; this.amb.color.copy(this._inTint); }
    this.amb.intensity = k * (level * 0.62 + 0.3);
  }

  _applyTime(dt, force) {
    const th = (this.hour - 6) / 12 * Math.PI;
    this.sunDir.set(Math.cos(th), Math.sin(th), 0.38).normalize();
    this.moonDir.set(-Math.cos(th) * 0.8, Math.max(0.25, -Math.sin(th)), -0.45).normalize();
    const e = this.sunDir.y; // sine of elevation
    const dusk = this.dusk = 1 - Math.abs(clamp((e - 0.02) / 0.3, -1, 1));
    this.night = smoothstep(0.06, -0.14, e);
    this.daylight = smoothstep(-0.1, 0.2, e);
    const w = this.w, dark = w.dark, cl2 = w.cloud * w.cloud;
    this.lampsOn = clamp(smoothstep(0.16, 0.0, e) + dark * 0.55, 0, 1);
    // sky colours
    const top = this.top, hor = this.horizon;
    top.copy(K.nightTop).lerp(K.duskTop, smoothstep(-0.22, 0.02, e)).lerp(K.dayTop, smoothstep(0.0, 0.32, e));
    const morning = this.hour < 12 ? 1 : 0; this.morning = morning;
    hor.copy(K.nightHor).lerp(morning ? _c3.copy(K.duskHor).lerp(K.dawnHor, 0.6) : K.duskHor, smoothstep(-0.2, 0.0, e) * dusk * 0.85 + smoothstep(-0.2, 0.02, e) * 0.15).lerp(K.dayHor, smoothstep(0.03, 0.36, e));
    // overcast greys things out
    const grey = _c1.setRGB(0.58, 0.62, 0.69).multiplyScalar(0.1 + 0.9 * this.daylight * (1 - dark * 0.62));
    top.lerp(grey, cl2 * 0.9); hor.lerp(_c2.copy(grey).multiplyScalar(1.12), cl2 * 0.85 + w.fog * 0.1);
    this.sunColor.copy(K.sunLow).lerp(K.sunGold, smoothstep(0.0, 0.16, e)).lerp(K.sunDay, smoothstep(0.12, 0.5, e));
    if (morning) this.sunColor.lerp(K.sunDawn, dusk * 0.45);
    const sunUp = smoothstep(-0.04, 0.1, e);
    const u = this.u;
    u.uTop.value.copy(top); u.uHorizon.value.copy(hor); u.uSunColor.value.copy(this.sunColor);
    u.uNight.value = this.night; u.uDusk.value = dusk * (1 - cl2 * 0.8); u.uCloud.value = w.cloud; u.uSunUp.value = sunUp;
    u.uSunGlow.value = smoothstep(-0.08, 0.02, e) * (1 - w.cloud * 0.88) * (1 - w.fog * 0.6);
    u.uCloudLit.value.setRGB(1, 1, 1).multiplyScalar(0.05 + 1.05 * this.daylight).lerp(_c1.copy(this.sunColor).multiplyScalar(1.15), dusk * 0.72 * this.daylight).multiplyScalar(1 - dark * 0.45);
    u.uCloudDark.value.setRGB(0.4, 0.45, 0.56).lerp(top, 0.3).multiplyScalar(0.05 + 0.8 * this.daylight * (1 - dark * 0.5));
    if (this.night > 0.3) { u.uCloudLit.value.lerp(_c1.setRGB(0.12, 0.13, 0.17), this.night * 0.85); u.uCloudDark.value.lerp(_c1.setRGB(0.035, 0.04, 0.06), this.night * 0.85); }
    u.uCity.value.copy(K.city).multiplyScalar(0.085 * (0.6 + 0.9 * w.cloud + 0.8 * w.fog));
    u.uFlash.value = this.flash;
    // lights
    const lightDir = sunUp > 0.01 ? this.sunDir : this.moonDir;
    const ik = this.remoteInterior ? 0 : (this.inK || 0);
    if (!this.remoteInterior) {
      this.sun.color.copy(sunUp > 0.01 ? this.sunColor : K.moon);
      this.sun.intensity = (sunUp > 0.01 ? lerp(0.0, 3.9, sunUp) * (1 + 0.45 * dusk * (1 - cl2)) * (1 - cl2 * 0.7) * (1 - dark * 0.35) : 0.45 * (1 - w.cloud * 0.5)) + this.flash * 2.5;
      // sky fill: blue from above by day (cool shadows against warm sun), warm bounce from the ground
      this.hemi.color.copy(top).lerp(hor, 0.45).lerp(_c1.setRGB(0.6, 0.74, 1.0), 0.62 * this.daylight * (1 - cl2 * 0.6)).lerp(_c1.setRGB(0.92, 0.92, 0.92), 0.5 * cl2 * this.daylight).lerp(_c1.setRGB(0.42, 0.5, 0.72), this.night * 0.65);
      this.hemi.groundColor.setRGB(0.36, 0.31, 0.25).multiplyScalar(0.3 + 0.7 * this.daylight).lerp(_c1.copy(K.city).multiplyScalar(0.16), this.night * 0.7);
      this.hemi.intensity = (lerp(0.7, 1.2, this.daylight) * (1 - dark * 0.2) * (1 - 0.2 * dusk * sunUp * (1 - cl2)) + w.cloud * 0.6 * this.daylight) * (G.quality.env ? 1 : 1.3) + this.night * w.cloud * 0.4 + this.flash * 2;
      if (ik > 0) { // inside a building in the city: the sun is the building's business, the room's own light takes over
        const lv = this._inLevel ?? 1;
        this.sun.intensity *= 1 - 0.85 * ik;
        this.hemi.color.lerp(this._inTint || _c1.set(0xfff0dc), ik); this.hemi.groundColor.lerp(_c1.setRGB(0.44, 0.39, 0.34), ik);
        this.hemi.intensity = lerp(this.hemi.intensity, 0.95 * lv + 0.45, ik);
      }
    } else {
      // rooms: light falls from the ceiling, floors and undersides fall off, so furniture and people read as solid
      const lv = this._inLevel ?? 1;
      this.sun.intensity = 0; this.hemi.intensity = 0.95 * lv + 0.45;
      this.hemi.color.copy(this._inTint || _c1.set(0xfff0dc)); this.hemi.groundColor.setRGB(0.44, 0.39, 0.34);
    }
    this._lightDir = lightDir;
    // fog
    this.fogColor.copy(hor).lerp(top, 0.22).multiplyScalar((1 - this.night * 0.2) * (1 - 0.08 * this.daylight * (1 - w.fog))).lerp(_c1.copy(this.sunColor).multiplyScalar(0.85), dusk * sunUp * 0.14 * (1 - cl2)).lerp(_c1.setRGB(0.05, 0.06, 0.09), this.night * 0.3).lerp(_c1.copy(K.city).multiplyScalar(0.07), this.night * (0.25 + 0.5 * w.fog));
    if (this.flash > 0) this.fogColor.lerp(_c1.setRGB(0.6, 0.65, 0.8), this.flash * 0.5);
    const dens = this.remoteInterior ? 0.0004 : lerp((this.baseFog * (1 + dusk * 0.1) + w.fog * 0.0056 + w.rain * 0.0016 + this.night * 0.0002) * this.fogMul, 0.0004, ik);
    this.scene.fog.color.copy(this.remoteInterior ? _c1.setRGB(0.02, 0.02, 0.025) : this.fogColor); this.scene.fog.density = dens;
    u.uHaze.value = 0.028 + w.fog * 0.3 + w.rain * 0.08 + dusk * 0.012; u.uFogAmt.value = clamp(w.fog * 0.72 + w.rain * 0.12, 0, 0.9);
    const wu = this.wu;
    wu.uFogDensity.value = dens;
    wu.uDeep.value.setRGB(0.012, 0.085, 0.14).multiplyScalar(0.08 + 0.92 * this.daylight).lerp(_c1.copy(hor).multiplyScalar(0.22), w.cloud * 0.5);
    wu.uShallow.value.setRGB(0.06, 0.4, 0.38).multiplyScalar(0.05 + 0.95 * this.daylight * (1 - dark * 0.4) * (0.32 + 0.68 * smoothstep(0.02, 0.45, e))).lerp(_c1.copy(hor).multiplyScalar(0.4), w.cloud * 0.35);
    wu.uFoam.value.setRGB(0.92, 0.96, 1).multiplyScalar(0.1 + 0.95 * this.daylight * (1 - dark * 0.3)).lerp(_c1.copy(this.sunColor), dusk * 0.3 * this.daylight);
    wu.uChop.value = 1 + w.rain * 0.9 + this.gust * 0.3; wu.uRain.value = w.rain;
    // exposure and grade: a little lift at night, cooler shadows, warm highlights, greyer in the rain
    const g = this.grade, n = this.night;
    if (this.remoteInterior) { g.exposure = 1.3; g.sat = 1.02; g.contrast = 0.04; g.vignette = 0.18; g.grain = 0.012; g.ao = 1.0; g.shadowTint.setRGB(0.004, 0.0, -0.004); g.highTint.setRGB(0.012, 0.006, -0.006); g.lift.set(0.004, 0.002, 0); g.gamma.set(1, 1, 1); g.gain.set(1.02, 1, 0.97); }
    else {
      g.exposure = (1.12 + n * 0.36 + dusk * 0.05) * (1 + dark * 0.08 * this.daylight);
      g.sat = 1.1 - w.cloud * 0.08 - w.rain * 0.1 + dusk * 0.03 * (1 - cl2) - n * 0.04;
      g.contrast = 0.16 + n * 0.04 + dusk * 0.04 - w.fog * 0.08 - w.rain * 0.03; g.vignette = 0.12 + n * 0.1 + dark * 0.05; g.grain = 0.01 + n * 0.012; g.ao = 0.92 - n * 0.15;
      g.shadowTint.setRGB(-0.004 - n * 0.006, 0.003, 0.012 + n * 0.012 + dusk * 0.006);
      g.highTint.setRGB(0.01 + dusk * 0.012, 0.005, -0.008 - dusk * 0.006);
      // filmic looks blended by time of day and weather: neutral noon, amber golden hour with teal shade, a cold blue
      // hour, sodium-orange night over blue-black, and milky, greener grey in rain and fog
      const gold = dusk * sunUp * (1 - cl2 * 0.7), blue = dusk * (1 - sunUp) * (1 - n * 0.5), dayK = this.daylight * (1 - dusk), rain = w.rain, fog = w.fog;
      const L = g.lift, Ga = g.gamma, Gn = g.gain;
      L.set(-0.006, -0.004, 0.0).multiplyScalar(dayK * (1 - fog));
      L.x += -0.004 * gold + 0.0 * blue + 0.003 * n + 0.012 * rain + 0.028 * fog; L.y += 0.006 * gold + 0.008 * blue + 0.009 * n + 0.016 * rain + 0.028 * fog; L.z += 0.02 * gold + 0.028 * blue + 0.024 * n + 0.02 * rain + 0.032 * fog;
      Gn.set(1.02, 1.0, 0.975).multiplyScalar(dayK);
      const mo = this.morning || 0;
      Gn.x += (mo ? 1.07 : 1.1) * gold + 0.94 * blue + 1.06 * n; Gn.y += (mo ? 0.96 : 1.0) * gold + 0.97 * blue + 0.97 * n; Gn.z += (mo ? 0.98 : 0.88) * gold + 1.08 * blue + 0.88 * n;
      if (mo) { L.x += 0.008 * gold; L.z += 0.006 * gold; }
      const gw = dayK + gold + blue + n; if (gw > 1e-3) Gn.multiplyScalar(1 / gw); else Gn.set(1, 1, 1);
      Gn.lerp(_v.set(0.97, 1.0, 1.02), rain * 0.6).lerp(_v.set(0.98, 0.99, 1.0), fog * 0.5);
      Ga.set(1, 1, 1).multiplyScalar(1 + 0.04 * gold - 0.02 * n + 0.03 * fog);
    }
    if (ik > 0) { // blend the grade towards the room's
      g.exposure = lerp(g.exposure, 1.3, ik); g.sat = lerp(g.sat, 1.02, ik); g.contrast = lerp(g.contrast, 0.04, ik); g.vignette = lerp(g.vignette, 0.18, ik); g.grain = lerp(g.grain, 0.012, ik); g.ao = lerp(g.ao, 1.0, ik);
      g.shadowTint.lerp(_c1.setRGB(0.004, 0.0, -0.004), ik); g.highTint.lerp(_c1.setRGB(0.012, 0.006, -0.006), ik); g.lift.lerp(_v.set(0.004, 0.002, 0), ik); g.gamma.lerp(_v.set(1, 1, 1), ik); g.gain.lerp(_v.set(1.02, 1, 0.97), ik);
    }
    if (this.scene.background !== null) this.scene.background = null;
    void force; void dt;
  }

  _strike(cam) {
    // pick a spot ahead of the camera, a few hundred metres out, and draw a forked bolt down to it
    cam.getWorldDirection(_f); const a = Math.atan2(_f.x, _f.z) + rand(-1.1, 1.1), dist = rand(380, 720);
    const bx = cam.position.x + Math.sin(a) * dist, bz = cam.position.z + Math.cos(a) * dist, top = rand(380, 460);
    this.u.uFlashDir.value.set(bx - cam.position.x, top * 0.75, bz - cam.position.z).normalize();
    const pos = this.bolt.geometry.attributes.position.array; let n = 0;
    const seg = (ax, ay, az, cx, cy, cz, wd) => {
      if (n >= this.boltMax) return;
      _v.set(cx - ax, cy - ay, cz - az); _r.set((ax + cx) / 2 - cam.position.x, (ay + cy) / 2 - cam.position.y, (az + cz) / 2 - cam.position.z);
      _u.crossVectors(_v, _r).normalize().multiplyScalar(wd);
      const o = n * 18;
      pos[o] = ax - _u.x; pos[o + 1] = ay - _u.y; pos[o + 2] = az - _u.z; pos[o + 3] = ax + _u.x; pos[o + 4] = ay + _u.y; pos[o + 5] = az + _u.z; pos[o + 6] = cx + _u.x; pos[o + 7] = cy + _u.y; pos[o + 8] = cz + _u.z;
      pos[o + 9] = ax - _u.x; pos[o + 10] = ay - _u.y; pos[o + 11] = az - _u.z; pos[o + 12] = cx + _u.x; pos[o + 13] = cy + _u.y; pos[o + 14] = cz + _u.z; pos[o + 15] = cx - _u.x; pos[o + 16] = cy - _u.y; pos[o + 17] = cz - _u.z;
      n++;
    };
    const walk = (x, y, z, yEnd, steps, wd, spread, fork) => {
      for (let i = 0; i < steps; i++) {
        const ny = y + (yEnd - y) / (steps - i), nx = x + rand(-spread, spread), nz = z + rand(-spread, spread);
        seg(x, y, z, nx, ny, nz, wd * (0.6 + 0.4 * (1 - i / steps)));
        if (fork && Math.random() < 0.22) walk(nx, ny, nz, ny - rand(60, 140), 5, wd * 0.5, spread * 1.3, false);
        x = nx; y = ny; z = nz;
      }
    };
    walk(bx + rand(-40, 40), top, bz + rand(-40, 40), rand(0, 40), 16, dist * 0.0042, 16, true);
    this.bolt.geometry.setDrawRange(0, n * 6); this.bolt.geometry.attributes.position.needsUpdate = true;
    this._boltT = 0.22;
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
    // wind: a steady breeze that swings slowly, stronger and gusty in bad weather
    this.gust = Math.max(0, Math.sin(this.t * 0.37) * Math.sin(this.t * 0.13 + 1.7)) * (0.3 + w.rain * 1.6);
    const wa = 0.38 + Math.sin(this.t * 0.011) * 0.5, ws = 2.4 + w.cloud * 1.6 + w.rain * 5.5 + this.gust * 3;
    this.wind.set(Math.cos(wa) * ws, Math.sin(wa) * ws);
    this.windOff.x += this.wind.x * dt * 0.0022; this.windOff.y += this.wind.y * dt * 0.0022;
    this.rainDrift.x += this.wind.x * dt * 0.6; this.rainDrift.y += this.wind.y * dt * 0.6;
    // lightning
    this.flash = Math.max(0, this.flash - dt * 5);
    if (w.rain > 0.8 && !this.interior) {
      this.flashT -= dt;
      if (this.flashT <= 0) { this.flashT = rand(5, 16); this.flash = 1; this._flash2 = 0.12; this._strike(cam); if (G.audio) G.audio.thunder(rand(0.3, 2.2)); }
      if (this._flash2 > 0) { this._flash2 -= dt; if (this._flash2 <= 0) this.flash = 0.8; }
    }
    if (this._boltT > 0) { this._boltT -= dt; this.bolt.visible = !this.interior; this.boltMat.opacity = clamp(this._boltT / 0.22, 0, 1) * (0.55 + 0.45 * Math.sin(this.t * 90)); if (this._boltT <= 0) this.bolt.visible = false; }
    this._applyTime(dt, false);
    // follow camera
    this.dome.position.copy(cam.position);
    const rainOn = w.rain > 0.03 && !this.remoteInterior && !((this.inK || 0) > 0.3);
    this.rain.visible = rainOn;
    if (rainOn) { this.ru.uCam.value.copy(cam.position); this.ru.uAmount.value = clamp(w.rain * 1.15, 0, 1); this.ru.uColor.value.setRGB(0.7, 0.76, 0.84).multiplyScalar(0.22 + 0.7 * this.daylight + this.night * 0.2 * this.lampsOn + this.flash * 1.5); }
    // sun and shadow box: centred ahead of the camera, snapped to shadow texels in light space so edges do not swim
    const f = focus || cam.position, d = this._lightDir, q = G.quality;
    _sd.copy(d); if (_sd.y < 0.26) { _sd.y = 0.26; _sd.normalize(); }
    if (q.shadows && !q.shadowsOff) {
      const R = q.shadowRange, texel = (2 * R) / q.shadowMap;
      cam.getWorldDirection(_f); _f.y = 0; if (_f.lengthSq() > 1e-4) _f.normalize();
      let cx = f.x + _f.x * R * 0.5, cz = f.z + _f.z * R * 0.5; const cy = f.y || 0;
      _r.crossVectors(_UP, _sd).normalize(); _u.crossVectors(_sd, _r);
      const px = cx * _r.x + cy * _r.y + cz * _r.z, py = cx * _u.x + cy * _u.y + cz * _u.z;
      const ox = Math.round(px / texel) * texel - px, oy = Math.round(py / texel) * texel - py;
      cx += _r.x * ox + _u.x * oy; cz += _r.z * ox + _u.z * oy; const ty = cy + _r.y * ox + _u.y * oy;
      this.sun.target.position.set(cx, ty, cz);
      this.sun.position.set(cx + _sd.x * 420, ty + _sd.y * 420, cz + _sd.z * 420);
      this.sun.castShadow = !this.remoteInterior && this.sun.intensity > 0.15;
      const c2 = this.sun2;
      if (c2) {
        const on = this.sun.castShadow && !q.cascadeOff;
        if (c2.castShadow !== on) { c2.castShadow = on; c2.shadow.needsUpdate = true; }
        // the far map follows the camera in big texel-snapped steps and is redrawn every few frames
        if (on && (this._casT = (this._casT || 0) - 1) <= 0) {
          this._casT = q.level >= 3 ? 4 : 8;
          const R2 = q.cascadeRange || 600, tx2 = (2 * R2) / q.cascade;
          let ex = f.x + _f.x * R2 * 0.55, ez = f.z + _f.z * R2 * 0.55;
          const qx = ex * _r.x + cy * _r.y + ez * _r.z, qy = ex * _u.x + cy * _u.y + ez * _u.z;
          const dx2 = Math.round(qx / tx2) * tx2 - qx, dy2 = Math.round(qy / tx2) * tx2 - qy;
          ex += _r.x * dx2 + _u.x * dy2; ez += _r.z * dx2 + _u.z * dy2; const ey = cy + _r.y * dx2 + _u.y * dy2;
          c2.target.position.set(ex, ey, ez); c2.position.set(ex + _sd.x * 1100, ey + _sd.y * 1100, ez + _sd.z * 1100);
          c2.target.updateMatrixWorld(); c2.updateMatrixWorld(); c2.shadow.needsUpdate = true;
        }
      }
    } else {
      if (this.sun2 && this.sun2.castShadow) this.sun2.castShadow = false;
      this.sun.target.position.set(f.x, 0, f.z); this.sun.position.set(f.x + _sd.x * 300, _sd.y * 300, f.z + _sd.z * 300);
      if (this.sun.castShadow) this.sun.castShadow = false;
    }
    this.sun.target.updateMatrixWorld();
    // where the sun sits on screen, for flare and light shafts
    const ss = this.sunScreen; cam.getWorldDirection(_f);
    const facing = _f.dot(this.sunDir), glow = this.u.uSunGlow.value * this.u.uSunUp.value;
    if (!this.interior && facing > 0.05 && glow > 0.02) {
      _v.copy(cam.position).addScaledVector(this.sunDir, 1000).project(cam);
      ss.x = _v.x * 0.5 + 0.5; ss.y = _v.y * 0.5 + 0.5;
      const on = smoothstep(1.5, 1.0, Math.max(Math.abs(_v.x), Math.abs(_v.y)));
      ss.flare = glow * (0.55 + 0.45 * this.dusk) * (Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05 ? 1 : 0);
      ss.shafts = glow * on * smoothstep(0.05, 0.35, facing) * (0.3 + 0.85 * this.dusk + 0.6 * w.fog) * 0.95;
      ss.color.copy(this.sunColor);
    } else { ss.flare = 0; ss.shafts = 0; }
    // environment map refresh (sparingly)
    if (this.pmrem) {
      const key = Math.round(this.sunDir.y * 9) + '|' + Math.round(w.cloud * 4) + '|' + (this.night > 0.5 ? 1 : 0) + '|' + Math.round(w.fog * 3);
      if (key !== this.envKey && (this._envCool = (this._envCool || 0) - dt) <= 0) {
        this.envKey = key; this._envCool = 4;
        // what surfaces reflect: a softer sky (the directional light already gives the sun's highlight), and below the
        // horizon the city itself rather than more sky, so shade is not drenched in blue
        const U = this.u, disc = U.uDisc.value, haze = U.uHaze.value, lum = this.top.r * 0.3 + this.top.g * 0.5 + this.top.b * 0.2;
        _c1.copy(U.uTop.value); _c2.copy(this.fogColor);
        U.uDisc.value = 2.5; U.uHaze.value = 0.1; U.uTop.value.lerp(_c3.setRGB(lum, lum, lum * 1.08), 0.6);
        this.fogColor.setRGB(0.36, 0.33, 0.3).multiplyScalar(0.04 + 0.6 * this.daylight * (1 - w.dark * 0.4)).lerp(_c3.copy(K.city).multiplyScalar(0.1), this.night * 0.6);
        const rt = this.pmrem.fromScene(this.envScene, 0, 1, 1000);
        U.uDisc.value = disc; U.uHaze.value = haze; U.uTop.value.copy(_c1); this.fogColor.copy(_c2);
        if (this.envRT) this.envRT.dispose();
        this.envRT = rt; this.scene.environment = rt.texture;
      }
      this.scene.environmentIntensity = this.remoteInterior ? 0.3 : lerp(0.32 + 0.4 * this.daylight + 0.5 * this.night * this.wetness, 0.3, this.inK || 0);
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
      fragmentShader: `uniform sampler2D map; uniform float uI; void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vec3(1.0,0.12,0.08)*t.a*uI*3.2,1.0);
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
    this.mat.uniforms.uScale.value = (G.gfx ? G.gfx.renderH : G.renderer.domElement.height) * 0.55;
    if (this.beam) { this.beam.rotation.y = t * 0.5; this.beamMat.opacity = 0.085 * sky.night * (1 + sky.w.fog + sky.w.rain * 0.6); this.beam.visible = sky.night > 0.05 && !sky.interior; }
    for (const f of this.world.updaters) f(dt, t);
  }
}
