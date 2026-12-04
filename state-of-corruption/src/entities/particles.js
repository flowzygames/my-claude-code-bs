// Effects: pooled sprite particles from a procedural atlas (smoke, fire, dust, water, debris), velocity-stretched
// sparks, ribbon bullet tracers, flash lights, ground decals (shock rings, scorch marks), rain splashes and the
// soft contact shadows that ground characters and cars.
import * as THREE from 'three';
import { G } from '../g.js';
import { rand, clamp } from '../util.js';
import { groundHeight, WATER_Y } from '../world/map.js';
import { TEX } from '../world/textures.js';
import { reactive } from '../engine/postfx.js';

// CPU copy of the shared noise texture, so splashes land in the same puddles the ground shader draws
let NOISE = null;
function noiseAt(u, v, ch) {
  if (NOISE === null) { NOISE = false; try { const img = TEX.noise && TEX.noise.image; if (img && img.getContext) NOISE = { d: img.getContext('2d').getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height }; } catch (e) { NOISE = false; } }
  if (!NOISE) return 0.5;
  const x = ((Math.floor(u * NOISE.w) % NOISE.w) + NOISE.w) % NOISE.w, y = ((Math.floor(v * NOISE.h) % NOISE.h) + NOISE.h) % NOISE.h;
  return NOISE.d[(y * NOISE.w + x) * 4 + ch] / 255;
}
function puddleAt(x, z, wet) {
  const n = noiseAt(x * 0.013, z * 0.013, 0) * 0.7 + noiseAt(x * 0.071 + 0.31, z * 0.071 + 0.31, 1) * 0.3;
  const a = 0.64 - wet * 0.1, t = Math.min(1, Math.max(0, (n - a) / 0.06));
  return t * t * (3 - 2 * t) * Math.min(1, Math.max(0, (wet - 0.2) / 0.4));
}

// ---- atlas: 4 x 4 cells --------------------------------------------------------------------------------------
// 0-3 smoke puffs · 4-5 flames · 6 muzzle star · 7 glow · 8 ring · 9 dot · 10 chunk · 11 drop · 12 wisp · 13 shard · 14 bill · 15 soft blob
function makeAtlas(S) {
  const cv = document.createElement('canvas'); cv.width = cv.height = S * 4;
  const g = cv.getContext('2d');
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const cell = (i, fn) => { const cx = (i % 4) * S + S / 2, cy = Math.floor(i / 4) * S + S / 2; g.save(); g.beginPath(); g.rect(cx - S / 2, cy - S / 2, S, S); g.clip(); g.translate(cx, cy); fn(); g.restore(); };
  const blob = (x, y, r, col, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${col},${col},${col},${a})`); gr.addColorStop(1, `rgba(${col},${col},${col},0)`); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill(); };
  const mask = (r0, r1) => { g.globalCompositeOperation = 'destination-in'; const gr = g.createRadialGradient(0, 0, r0 * S, 0, 0, r1 * S); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(-S / 2, -S / 2, S, S); g.globalCompositeOperation = 'source-over'; };
  for (let v = 0; v < 4; v++) cell(v, () => { // billowing puffs: many soft lobes, lit lobes over shaded ones
    for (let k = 0; k < 34; k++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.27 * S; blob(Math.cos(a) * d, Math.sin(a) * d, (0.1 + rnd() * 0.14) * S, 255, 0.16); }
    g.globalCompositeOperation = 'source-atop';
    for (let k = 0; k < 16; k++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.3 * S; blob(Math.cos(a) * d + 0.05 * S, Math.sin(a) * d + 0.07 * S, (0.06 + rnd() * 0.1) * S, 70, 0.3); }
    for (let k = 0; k < 10; k++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.26 * S; blob(Math.cos(a) * d - 0.05 * S, Math.sin(a) * d - 0.07 * S, (0.05 + rnd() * 0.08) * S, 255, 0.25); }
    g.globalCompositeOperation = 'source-over'; mask(0.28, 0.49);
  });
  for (let v = 0; v < 2; v++) cell(4 + v, () => { // flames: a bright root and three or four licking tongues narrowing to points
    const tongues = 3 + v;
    for (let tg = 0; tg < tongues; tg++) {
      const ox = (tg / (tongues - 1) - 0.5) * 0.22 * S, tall = 0.55 + rnd() * 0.25, ph = rnd() * 6;
      for (let k = 0; k < 18; k++) { const t = k / 18, y = (0.28 - t * tall) * S, w = (0.13 * Math.pow(1 - t, 1.3) + 0.012) * S; blob(ox * (1 - t * 0.6) + Math.sin(t * 6 + ph) * 0.05 * S * t, y, w, 255, 0.2 + 0.12 * (1 - t)); }
    }
    blob(0, 0.2 * S, 0.17 * S, 255, 0.55); blob(0, 0.12 * S, 0.1 * S, 255, 0.4); mask(0.3, 0.49);
  });
  cell(6, () => { // muzzle star
    blob(0, 0, 0.11 * S, 255, 1); blob(0, 0, 0.24 * S, 255, 0.3);
    for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283 + rnd() * 0.5, len = (0.3 + rnd() * 0.18) * S, w = (0.022 + rnd() * 0.03) * S; g.save(); g.rotate(a); const gr = g.createLinearGradient(0, 0, len, 0); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(0, -w); g.lineTo(len, 0); g.lineTo(0, w); g.fill(); g.restore(); }
    mask(0.3, 0.49);
  });
  cell(7, () => { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 0.49 * S); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.22, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.13)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(-S / 2, -S / 2, S, S); });
  cell(8, () => { for (let k = 0; k < 6; k++) { g.strokeStyle = `rgba(255,255,255,${0.16 + k * 0.1})`; g.lineWidth = (0.11 - k * 0.017) * S; g.beginPath(); g.arc(0, 0, 0.36 * S, 0, 6.3); g.stroke(); } });
  cell(9, () => { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 0.4 * S); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(-S / 2, -S / 2, S, S); });
  cell(10, () => { g.fillStyle = 'rgb(200,200,200)'; g.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283, r = (0.2 + rnd() * 0.17) * S; g[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.globalCompositeOperation = 'source-atop'; blob(0.1 * S, 0.1 * S, 0.3 * S, 60, 0.6); blob(-0.12 * S, -0.12 * S, 0.2 * S, 255, 0.5); g.globalCompositeOperation = 'source-over'; });
  cell(11, () => { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 0.34 * S); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(-S / 2, -S / 2, S, S); });
  cell(12, () => { for (let k = 0; k < 22; k++) { const t = rnd(); blob((rnd() - 0.5) * 0.14 * S + Math.sin(t * 5) * 0.07 * S, (0.36 - t * 0.72) * S, (0.05 + rnd() * 0.07) * S, 255, 0.2); } mask(0.3, 0.49); });
  cell(13, () => { g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.moveTo(-0.3 * S, 0.22 * S); g.lineTo(0.05 * S, -0.34 * S); g.lineTo(0.32 * S, 0.12 * S); g.closePath(); g.fill(); });
  cell(14, () => { g.fillStyle = 'rgb(235,235,235)'; g.fillRect(-0.34 * S, -0.17 * S, 0.68 * S, 0.34 * S); g.fillStyle = 'rgb(150,150,150)'; g.fillRect(-0.3 * S, -0.13 * S, 0.6 * S, 0.26 * S); g.fillStyle = 'rgb(235,235,235)'; g.beginPath(); g.arc(0, 0, 0.08 * S, 0, 6.3); g.fill(); });
  cell(15, () => { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 0.49 * S); gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(-S / 2, -S / 2, S, S); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  return t;
}
function radialTexture(stops, n = 64) {
  const cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d');
  const gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); for (const [o, c] of stops) gr.addColorStop(o, c);
  g.fillStyle = gr; g.fillRect(0, 0, n, n);
  const t = new THREE.CanvasTexture(cv); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}

// ---- particle types -------------------------------------------------------------------------------------------
// c0 -> c1 -> c2 colour over life · a peak alpha · s0 -> s1 size (m) · g gravity (down +) · f0/fn atlas frames · rot random start angle
const D = (o) => Object.assign({ c0: [1, 1, 1], c1: null, c2: null, a: 1, s0: 1, s1: 1, life: 1, g: 0, drag: 0, add: 0, f0: 0, fn: 1, rot: 1, spin: 0, fin: 0.12, bounce: 0 }, o);
const TYPES = {
  smoke: D({ c0: [0.82, 0.82, 0.83], c1: [0.6, 0.6, 0.62], a: 0.34, s0: 0.6, s1: 3.6, life: 2.6, g: -0.7, drag: 0.6, fn: 4, spin: 0.6 }),
  smokeDark: D({ c0: [0.06, 0.06, 0.06], c1: [0.2, 0.2, 0.21], a: 0.64, s0: 0.9, s1: 5.2, life: 3.4, g: -1.0, drag: 0.5, fn: 4, spin: 0.5 }),
  stack: D({ c0: [0.6, 0.6, 0.63], c1: [0.76, 0.76, 0.78], a: 0.3, s0: 4, s1: 24, life: 9, g: -0.25, drag: 0.1, fn: 4, spin: 0.15 }),
  tire: D({ c0: [0.93, 0.93, 0.93], a: 0.3, s0: 0.5, s1: 2.9, life: 1.3, g: -0.35, drag: 1.5, fn: 4, spin: 1 }),
  dust: D({ c0: [0.74, 0.64, 0.48], c1: [0.82, 0.74, 0.6], a: 0.36, s0: 0.5, s1: 3.0, life: 1.4, g: -0.2, drag: 1.5, fn: 4, spin: 1 }),
  puff: D({ c0: [0.86, 0.84, 0.8], a: 0.5, s0: 0.15, s1: 1.0, life: 0.55, drag: 2.2, fn: 4, spin: 2 }),
  blood: D({ c0: [0.4, 0.012, 0.02], c1: [0.2, 0, 0], a: 0.9, s0: 0.1, s1: 0.2, life: 0.55, g: 9.5, drag: 1, f0: 11, rot: 0 }),
  bloodMist: D({ c0: [0.42, 0.02, 0.03], a: 0.32, s0: 0.15, s1: 0.75, life: 0.36, drag: 3, fn: 4 }),
  debris: D({ c0: [0.13, 0.13, 0.14], s0: 0.2, s1: 0.16, life: 1.7, g: 15, drag: 0.35, f0: 10, spin: 9, bounce: 0.35, fin: 0 }),
  chip: D({ c0: [0.62, 0.6, 0.56], s0: 0.07, s1: 0.05, life: 0.7, g: 14, drag: 0.5, f0: 10, spin: 12, bounce: 0.3, fin: 0 }),
  glass: D({ c0: [1.1, 1.3, 1.45], a: 0.85, s0: 0.1, s1: 0.07, life: 1.0, g: 14, drag: 0.4, f0: 13, spin: 12, bounce: 0.3, fin: 0 }),
  splash: D({ c0: [0.88, 0.94, 1.0], a: 0.7, s0: 0.12, s1: 0.3, life: 0.8, g: 12, drag: 0.5, f0: 11, rot: 0 }),
  water: D({ c0: [0.82, 0.9, 1.0], a: 0.55, s0: 0.22, s1: 0.7, life: 1.3, g: 12, drag: 0.3, f0: 11, rot: 0 }),
  mist: D({ c0: [0.92, 0.96, 1.0], a: 0.22, s0: 0.4, s1: 1.9, life: 1.5, g: 1.5, drag: 0.9, fn: 4, spin: 0.5 }),
  haze: D({ c0: [0.9, 0.94, 1.0], a: 0.07, s0: 2.5, s1: 8, life: 3.2, g: 0.2, drag: 0.6, fn: 4, spin: 0.2, fin: 0.3 }),
  cash: D({ c0: [0.32, 0.75, 0.36], s0: 0.18, s1: 0.18, life: 1.6, g: 5, drag: 2.5, f0: 14, spin: 7, bounce: 0.2, fin: 0 }),
  rsplash: D({ c0: [0.9, 0.94, 1.0], a: 0.5, s0: 0.04, s1: 0.15, life: 0.16, g: 6, f0: 11, rot: 0, fin: 0.05 }),
  fire: D({ add: 1, c0: [2.2, 1.35, 0.42], c1: [1.7, 0.5, 0.07], c2: [0.4, 0.06, 0.02], a: 0.62, s0: 0.55, s1: 1.25, life: 0.6, g: -3.2, drag: 1, f0: 4, fn: 2, rot: 0.25, fin: 0.08 }),
  boom: D({ add: 1, c0: [2.6, 1.7, 0.7], c1: [1.9, 0.6, 0.1], c2: [0.4, 0.07, 0.02], a: 0.6, s0: 2.2, s1: 7.5, life: 0.55, g: -1, drag: 2.6, fn: 4, spin: 0.8, fin: 0.04 }),
  flash: D({ add: 1, c0: [6.5, 4.8, 2.4], s0: 0.72, s1: 0.4, life: 0.055, f0: 6, fin: 0 }),
  glow: D({ add: 1, c0: [3.4, 2.6, 1.4], c1: [1.6, 0.6, 0.15], s0: 5, s1: 9, life: 0.14, f0: 7, rot: 0, fin: 0 }),
  ember: D({ add: 1, c0: [3.2, 1.3, 0.3], c1: [1.5, 0.3, 0.05], s0: 0.1, s1: 0.04, life: 1.9, g: 2.2, drag: 0.8, f0: 9, rot: 0 }),
  shock: D({ add: 1, c0: [1.7, 1.45, 1.1], a: 0.5, s0: 2, s1: 17, life: 0.32, f0: 8, rot: 0, fin: 0.02 }),
  // drift smoke that lingers and spreads, exhaust, spray off wet tyres, impact plumes, a smoke column seen across town
  tireCloud: D({ c0: [0.9, 0.9, 0.9], c1: [0.82, 0.82, 0.84], a: 0.17, s0: 1.0, s1: 6.5, life: 3.4, g: -0.3, drag: 1.2, fn: 4, spin: 0.35, fin: 0.3 }),
  exhaust: D({ c0: [0.7, 0.7, 0.72], a: 0.16, s0: 0.12, s1: 0.9, life: 0.9, g: -0.5, drag: 2.2, fn: 4, spin: 1.5 }),
  spray: D({ c0: [0.86, 0.9, 0.96], a: 0.2, s0: 0.4, s1: 2.6, life: 0.8, g: 1.2, drag: 2.2, fn: 4, spin: 0.8, fin: 0.1 }),
  drop: D({ c0: [0.85, 0.92, 1.0], a: 0.6, s0: 0.05, s1: 0.03, life: 0.5, g: 11, drag: 0.6, f0: 11, rot: 0 }),
  impact: D({ c0: [0.72, 0.68, 0.62], c1: [0.6, 0.58, 0.55], a: 0.42, s0: 0.12, s1: 1.4, life: 0.7, g: -0.2, drag: 3.2, fn: 4, spin: 2, fin: 0.05 }),
  column: D({ c0: [0.04, 0.04, 0.045], c1: [0.1, 0.1, 0.11], c2: [0.22, 0.22, 0.24], a: 0.8, s0: 5, s1: 48, life: 15, g: -1.5, drag: 0.12, fn: 4, spin: 0.08, fin: 0.06 }),
  glint: D({ add: 1, c0: [3.2, 3.4, 3.8], s0: 0.09, s1: 0.04, life: 0.5, g: 12, drag: 0.4, f0: 9, rot: 0, fin: 0 }),
  fireCore: D({ add: 1, c0: [3.4, 2.6, 1.3], c1: [2.6, 1.3, 0.35], a: 0.55, s0: 0.35, s1: 0.75, life: 0.32, g: -4.5, drag: 1.4, f0: 4, fn: 2, rot: 0.3, fin: 0.05 }),
  fireTip: D({ add: 1, c0: [1.9, 0.75, 0.16], c1: [0.9, 0.2, 0.04], c2: [0.2, 0.03, 0.01], a: 0.5, s0: 0.7, s1: 0.25, life: 0.75, g: -6, drag: 1.1, f0: 4, fn: 2, rot: 0.35, fin: 0.1 }),
};
const VS = `attribute float size; attribute vec4 pcolor; attribute vec2 pmisc; varying vec4 vC; varying vec3 vR; varying float vFog; uniform float uScale, uMax, uFogD;
void main(){ vC = pcolor; vR = vec3(cos(pmisc.x), sin(pmisc.x), pmisc.y); vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(size * uScale / max(0.5, -mv.z), uMax);
  float od = uFogD * -mv.z; vFog = 1.0 - exp(-(od * od + od * 0.2) * 0.8); }`;
const FS = `uniform sampler2D map; varying vec4 vC; varying vec3 vR; varying float vFog; uniform vec3 uLight, uFogC; uniform float uAdd;
void main(){
  vec2 pc = gl_PointCoord - 0.5; vec2 r = vec2(pc.x * vR.x - pc.y * vR.y, pc.x * vR.y + pc.y * vR.x);
  if (abs(r.x) > 0.49 || abs(r.y) > 0.49) discard;
  vec2 cell = vec2(mod(vR.z, 4.0), floor(vR.z * 0.25));
  vec4 t = texture2D(map, vec2((cell.x + r.x + 0.5) * 0.25, 1.0 - (cell.y + r.y + 0.5) * 0.25));
  float a = t.a * vC.a; if (a < 0.004) discard;
  vec3 c = vC.rgb * (0.62 + 0.38 * t.r) * mix(uLight, vec3(1.0), uAdd);
  c = mix(mix(c, uFogC, vFog), c * (1.0 - vFog), uAdd);
  gl_FragColor = vec4(c * mix(1.0, a, uAdd), mix(a, 1.0, uAdd));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Pool {
  constructor(scene, n, additive, tex) {
    this.n = n; this.additive = additive; this.count = 0;
    const F = (k = 1) => new Float32Array(n * k);
    this.px = F(); this.py = F(); this.pz = F(); this.vx = F(); this.vy = F(); this.vz = F(); this.life = F(); this.max = F(); this.scale = F(); this.rot = F(); this.spin = F(); this.frame = F(); this.floor = F(); this.type = new Array(n);
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = F(3); this.col = F(4); this.size = F(); this.misc = F(2);
    const attr = (a, k) => new THREE.BufferAttribute(a, k).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', attr(this.pos, 3)); g.setAttribute('pcolor', attr(this.col, 4)); g.setAttribute('size', attr(this.size, 1)); g.setAttribute('pmisc', attr(this.misc, 2));
    this.mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, uScale: { value: 500 }, uMax: { value: 400 }, uLight: { value: new THREE.Color(1, 1, 1) }, uAdd: { value: additive ? 1 : 0 }, uFogC: { value: new THREE.Color(0.5, 0.6, 0.7) }, uFogD: { value: 0 } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = additive ? 11 : 10;
    scene.add(this.points);
  }
  spawn(def, x, y, z, vx, vy, vz, scale) {
    let i = this.count;
    if (i >= this.n) { i = Math.floor(Math.random() * this.n); } else this.count++;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = this.max[i] = def.life * rand(0.75, 1.25); this.type[i] = def; this.scale[i] = scale;
    this.rot[i] = def.rot === 1 ? Math.random() * 6.283 : (Math.random() - 0.5) * 2 * def.rot; this.spin[i] = def.spin ? (Math.random() - 0.5) * 2 * def.spin : 0;
    this.frame[i] = def.f0 + (def.fn > 1 ? Math.floor(Math.random() * def.fn) : 0);
    this.floor[i] = def.bounce ? groundHeight(x, z) + 0.04 : -1e9;
  }
  update(dt) {
    let n = this.count;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { // swap-remove
        n--; this.px[i] = this.px[n]; this.py[i] = this.py[n]; this.pz[i] = this.pz[n]; this.vx[i] = this.vx[n]; this.vy[i] = this.vy[n]; this.vz[i] = this.vz[n]; this.life[i] = this.life[n]; this.max[i] = this.max[n]; this.type[i] = this.type[n]; this.scale[i] = this.scale[n]; this.rot[i] = this.rot[n]; this.spin[i] = this.spin[n]; this.frame[i] = this.frame[n]; this.floor[i] = this.floor[n]; i--; continue;
      }
      const d = this.type[i], k = Math.exp(-d.drag * dt);
      this.vy[i] -= d.g * dt; this.vx[i] *= k; this.vz[i] *= k; if (d.g <= 0) this.vy[i] *= k;
      this.px[i] += this.vx[i] * dt; this.py[i] += this.vy[i] * dt; this.pz[i] += this.vz[i] * dt;
      if (this.py[i] < this.floor[i]) { this.py[i] = this.floor[i]; this.vy[i] = -this.vy[i] * d.bounce; this.vx[i] *= 0.6; this.vz[i] *= 0.6; this.spin[i] *= 0.5; }
      this.rot[i] += this.spin[i] * dt;
      const t = 1 - this.life[i] / this.max[i], o = i * 3, c = i * 4;
      this.pos[o] = this.px[i]; this.pos[o + 1] = this.py[i]; this.pos[o + 2] = this.pz[i];
      const fade = t < d.fin ? t / d.fin : 1 - (t - d.fin) / (1 - d.fin);
      const c0 = d.c0, c1 = d.c1, c2 = d.c2;
      if (!c1) { this.col[c] = c0[0]; this.col[c + 1] = c0[1]; this.col[c + 2] = c0[2]; }
      else if (!c2) { this.col[c] = c0[0] + (c1[0] - c0[0]) * t; this.col[c + 1] = c0[1] + (c1[1] - c0[1]) * t; this.col[c + 2] = c0[2] + (c1[2] - c0[2]) * t; }
      else if (t < 0.4) { const u = t / 0.4; this.col[c] = c0[0] + (c1[0] - c0[0]) * u; this.col[c + 1] = c0[1] + (c1[1] - c0[1]) * u; this.col[c + 2] = c0[2] + (c1[2] - c0[2]) * u; }
      else { const u = (t - 0.4) / 0.6; this.col[c] = c1[0] + (c2[0] - c1[0]) * u; this.col[c + 1] = c1[1] + (c2[1] - c1[1]) * u; this.col[c + 2] = c1[2] + (c2[2] - c1[2]) * u; }
      this.col[c + 3] = d.a * fade;
      const e = 1 - (1 - t) * (1 - t); // sizes ease out: fast growth, then settle
      this.size[i] = (d.s0 + (d.s1 - d.s0) * e) * this.scale[i];
      this.misc[i * 2] = this.rot[i]; this.misc[i * 2 + 1] = this.frame[i];
    }
    this.count = n;
    this.geo.setDrawRange(0, n);
    const A = this.geo.attributes; A.position.needsUpdate = true; A.pcolor.needsUpdate = true; A.size.needsUpdate = true; A.pmisc.needsUpdate = true;
  }
}

// sparks drawn as short streaks along their velocity
class Streaks {
  constructor(scene, n) {
    this.n = n; this.count = 0; const F = () => new Float32Array(n);
    this.px = F(); this.py = F(); this.pz = F(); this.vx = F(); this.vy = F(); this.vz = F(); this.life = F(); this.max = F(); this.floor = F(); this.heat = F();
    this.pos = new Float32Array(n * 6); this.col = new Float32Array(n * 8);
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.lines = new THREE.LineSegments(g, reactive(new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }), true));
    this.lines.frustumCulled = false; this.lines.renderOrder = 12; scene.add(this.lines);
  }
  spawn(x, y, z, vx, vy, vz, life, heat) {
    let i = this.count; if (i >= this.n) i = Math.floor(Math.random() * this.n); else this.count++;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz; this.life[i] = this.max[i] = life; this.heat[i] = heat; this.floor[i] = groundHeight(x, z) + 0.02;
  }
  update(dt) {
    let n = this.count; const k = Math.exp(-0.6 * dt);
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { n--; this.px[i] = this.px[n]; this.py[i] = this.py[n]; this.pz[i] = this.pz[n]; this.vx[i] = this.vx[n]; this.vy[i] = this.vy[n]; this.vz[i] = this.vz[n]; this.life[i] = this.life[n]; this.max[i] = this.max[n]; this.floor[i] = this.floor[n]; this.heat[i] = this.heat[n]; i--; continue; }
      this.vy[i] -= 13 * dt; this.vx[i] *= k; this.vz[i] *= k;
      this.px[i] += this.vx[i] * dt; this.py[i] += this.vy[i] * dt; this.pz[i] += this.vz[i] * dt;
      if (this.py[i] < this.floor[i]) { this.py[i] = this.floor[i]; this.vy[i] = -this.vy[i] * 0.4; this.vx[i] *= 0.6; this.vz[i] *= 0.6; }
      const o = i * 6, c = i * 8, f = this.life[i] / this.max[i], h = this.heat[i] * (0.25 + 0.75 * f), tl = 0.035;
      this.pos[o] = this.px[i]; this.pos[o + 1] = this.py[i]; this.pos[o + 2] = this.pz[i];
      this.pos[o + 3] = this.px[i] - this.vx[i] * tl; this.pos[o + 4] = this.py[i] - this.vy[i] * tl; this.pos[o + 5] = this.pz[i] - this.vz[i] * tl;
      this.col[c] = 1.0 * h; this.col[c + 1] = (0.45 + 0.4 * f) * h; this.col[c + 2] = (0.1 + 0.4 * f * f) * h; this.col[c + 3] = 1;
      this.col[c + 4] = 1.0 * h; this.col[c + 5] = 0.4 * h; this.col[c + 6] = 0.08 * h; this.col[c + 7] = 0;
    }
    this.count = n; this.geo.setDrawRange(0, n * 2);
    if (n || this._had) { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true; }
    this._had = n > 0;
  }
}

const TR_VS = `attribute vec3 aB; attribute vec2 aC; attribute vec4 aCol; varying vec4 vCol; varying vec2 vQ; uniform float uW;
void main(){ vec3 p = mix(position, aB, aC.x); vec3 dir = aB - position; vec3 tc = cameraPosition - p; float dist = length(tc);
  vec3 side = normalize(cross(dir, tc) + vec3(1.0e-6)); p += side * aC.y * (uW + dist * 0.0017); vCol = aCol; vQ = aC; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
const TR_FS = `varying vec4 vCol; varying vec2 vQ;
void main(){ float a = (1.0 - vQ.y * vQ.y) * (0.08 + 0.92 * vQ.x * vQ.x) * vCol.a; gl_FragColor = vec4(vCol.rgb * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const BLOB_VS = `attribute vec2 aParam; varying vec2 vUv; varying vec2 vP;
void main(){ vUv = uv; vP = aParam; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`;
const BLOB_FS = `varying vec2 vUv; varying vec2 vP;
void main(){ vec2 q = abs(vUv - 0.5) * 2.0; float round = smoothstep(1.0, 0.2, length(q)); round *= round;
  float box = smoothstep(1.0, 0.5, q.x) * smoothstep(1.0, 0.62, q.y);
  float a = mix(round, box, vP.y) * vP.x; if (a < 0.004) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, a); }`;

const RIP_FS = `uniform vec3 uCol; varying vec2 vUv; varying vec2 vP;
void main(){ float d = length(vUv - 0.5) * 2.0; float a = smoothstep(0.6, 0.84, d) * smoothstep(1.0, 0.88, d) * vP.x; if (a < 0.004) discard; gl_FragColor = vec4(uCol, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// other systems add their own types (combat.js: splinters, smoke screens): PTYPES.name = ptype({...})
export const PTYPES = TYPES, ptype = D;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _fw = new THREE.Vector3();

export class Particles {
  constructor(scene, world) {
    const q = G.quality.level, low = q === 0;
    this.atlas = makeAtlas(low ? 128 : 256);
    this.norm = new Pool(scene, low ? 600 : 1800, false, this.atlas);
    this.add = new Pool(scene, low ? 360 : 900, true, this.atlas);
    this.sparks = new Streaks(scene, low ? 160 : 420);
    this.emitters = []; this.world = world; this.ambient = (world && world.emitters) || [];
    // bullet tracers: camera-facing ribbons whose head races from muzzle to impact
    const TN = 48; this.tn = TN; this.ti = 0; this.tr = [];
    for (let i = 0; i < TN; i++) this.tr.push({ t: 0, dur: 0, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, r: 1, g: 1, b: 1 });
    const tg = new THREE.BufferGeometry(), ac = new Float32Array(TN * 8), idx = [];
    this.tA = new Float32Array(TN * 12); this.tB = new Float32Array(TN * 12); this.tC = new Float32Array(TN * 16);
    for (let i = 0; i < TN; i++) { ac.set([0, -1, 0, 1, 1, 1, 1, -1], i * 8); const o = i * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    tg.setAttribute('position', new THREE.BufferAttribute(this.tA, 3).setUsage(THREE.DynamicDrawUsage)); tg.setAttribute('aB', new THREE.BufferAttribute(this.tB, 3).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute('aC', new THREE.BufferAttribute(ac, 2)); tg.setAttribute('aCol', new THREE.BufferAttribute(this.tC, 4).setUsage(THREE.DynamicDrawUsage)); tg.setIndex(idx);
    this.tracers = new THREE.Mesh(tg, reactive(new THREE.ShaderMaterial({ uniforms: { uW: { value: 0.012 } }, vertexShader: TR_VS, fragmentShader: TR_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide }), true));
    this.tracers.frustumCulled = false; this.tracers.renderOrder = 12; this.tracers.visible = false; scene.add(this.tracers);
    // muzzle / explosion flash lights, plus one that flickers over whatever is burning nearby
    this.lights = [];
    for (let i = 0; i < (low ? 1 : 3); i++) { const l = new THREE.PointLight(0xffc880, 0, 30, 1.6); scene.add(l); this.lights.push({ l, t: 0, dur: 0.1, base: 0 }); }
    this.li = 0;
    this.fireLight = null; this.fireT = 0; this.fireSize = 1;
    if (!low) { this.fireLight = new THREE.PointLight(0xff8a3a, 0, 26, 1.7); scene.add(this.fireLight); }
    // ground decals: expanding shock rings and scorch marks
    const flat = new THREE.PlaneGeometry(1, 1); flat.rotateX(-Math.PI / 2);
    const ringTex = radialTexture([[0, 'rgba(255,255,255,0)'], [0.62, 'rgba(255,255,255,0)'], [0.82, 'rgba(255,255,255,0.9)'], [0.92, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']], 128);
    const scorchTex = radialTexture([[0, 'rgba(0,0,0,0.85)'], [0.35, 'rgba(0,0,0,0.6)'], [0.7, 'rgba(0,0,0,0.22)'], [1, 'rgba(0,0,0,0)']], 64);
    this.rings = []; this.scorch = []; this.ri = 0; this.si = 0;
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: ringTex, color: new THREE.Color(2.2, 1.7, 1.1), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.visible = false; m.renderOrder = 4; scene.add(m); this.rings.push({ m, t: 0, size: 1 }); }
    for (let i = 0; i < (low ? 3 : 6); i++) { const m = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.visible = false; m.renderOrder = 2; scene.add(m); this.scorch.push({ m, t: 0 }); }
    // contact shadows: a soft dark patch under every character (and under cars when the vehicle system draws none)
    const BN = this.blobMax = 140, bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
    this.blobParam = new Float32Array(BN * 2);
    bg.setAttribute('aParam', new THREE.InstancedBufferAttribute(this.blobParam, 2).setUsage(THREE.DynamicDrawUsage));
    this.blobs = new THREE.InstancedMesh(bg, new THREE.ShaderMaterial({ vertexShader: BLOB_VS, fragmentShader: BLOB_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), BN);
    this.blobs.count = 0; this.blobs.frustumCulled = false; this.blobs.renderOrder = 1; this.blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.blobs);
    // ripples: rings lying flat where rain lands or something hits the water
    const RN = this.ripMax = low ? 48 : 128, rg = new THREE.PlaneGeometry(1, 1); rg.rotateX(-Math.PI / 2);
    this.ripParam = new Float32Array(RN * 2); this.rip = []; this.ripI = 0;
    for (let i = 0; i < RN; i++) this.rip.push({ t: 0, dur: 0, x: 0, y: 0, z: 0, s: 1, a: 1 });
    rg.setAttribute('aParam', new THREE.InstancedBufferAttribute(this.ripParam, 2).setUsage(THREE.DynamicDrawUsage));
    this.ripples = new THREE.InstancedMesh(rg, new THREE.ShaderMaterial({ uniforms: { uCol: { value: new THREE.Color(1, 1, 1) } }, vertexShader: BLOB_VS, fragmentShader: RIP_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), RN);
    this.ripples.count = 0; this.ripples.frustumCulled = false; this.ripples.renderOrder = 3; this.ripples.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.ripples);
    this.rainAcc = 0;
  }
  ripple(x, y, z, size = 0.4, dur = 0.35, alpha = 0.5) {
    const R = this.rip[this.ripI]; this.ripI = (this.ripI + 1) % this.ripMax;
    R.x = x; R.y = y; R.z = z; R.s = size; R.dur = dur; R.t = dur; R.a = alpha;
  }
  spawn(type, x, y, z, vx = 0, vy = 0, vz = 0, scale = 1) {
    if (type === 'spark') { this.sparks.spawn(x, y, z, vx, vy, vz, rand(0.25, 0.6), 3.2 * scale); return; }
    const d = TYPES[type]; if (!d) return;
    (d.add ? this.add : this.norm).spawn(d, x, y, z, vx, vy, vz, scale);
    if (type === 'fire') { this.fireT = 0.2; this.fireSize = scale; if (this.fireLight) this.fireLight.position.set(x, y + 1.2, z); if (Math.random() < 0.55) this.add.spawn(TYPES.fireCore, x + rand(-0.15, 0.15) * scale, y - 0.1, z + rand(-0.15, 0.15) * scale, vx * 0.5, vy * 0.6, vz * 0.5, scale); if (Math.random() < 0.45) this.add.spawn(TYPES.fireTip, x, y + 0.4 * scale, z, vx * 0.8 + rand(-0.4, 0.4), vy * 1.2, vz * 0.8 + rand(-0.4, 0.4), scale); }
    else if (type === 'tire') { if (Math.random() < (G.quality.level === 0 ? 0.12 : 0.3)) this.norm.spawn(TYPES.tireCloud, x, y + 0.2, z, vx * 0.5 + rand(-0.5, 0.5), rand(0.2, 0.7), vz * 0.5 + rand(-0.5, 0.5), scale); }
    else if (type === 'flash') { this.norm.spawn(TYPES.puff, x, y, z, rand(-0.4, 0.4), rand(0.3, 0.9), rand(-0.4, 0.4), 0.55 * scale); this.add.spawn(TYPES.glow, x, y, z, 0, 0, 0, 0.055 * scale); }
  }
  burst(type, x, y, z, count, speed, scale = 1) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283, u = Math.random() * 2 - 0.4, s = speed * rand(0.3, 1), h = Math.sqrt(Math.max(0, 1 - Math.min(1, u * u)));
      this.spawn(type, x, y, z, Math.cos(a) * h * s, Math.abs(u) * s, Math.sin(a) * h * s, scale);
    }
    if (type === 'blood') for (let i = 0; i < 2; i++) this.norm.spawn(TYPES.bloodMist, x, y, z, rand(-0.6, 0.6), rand(-0.2, 0.6), rand(-0.6, 0.6), scale);
    else if (type === 'puff') {
      // what was hit: the street (dust kicked up, a splash if it is wet), or a wall (plaster dust and chips)
      const gy = groundHeight(x, z), ground = y - gy < 0.35, wet = G.sky ? G.sky.wetness : 0;
      for (let i = 0; i < 2; i++) this.norm.spawn(TYPES.chip, x, y, z, rand(-2, 2), rand(1, 3.5), rand(-2, 2), scale);
      this.norm.spawn(TYPES.impact, x, y + 0.05, z, rand(-0.6, 0.6), ground ? rand(0.8, 1.6) : rand(-0.2, 0.4), rand(-0.6, 0.6), scale * (ground ? 1 : 0.8));
      if (ground && wet > 0.3) { for (let i = 0; i < 5; i++) this.norm.spawn(TYPES.drop, x, gy + 0.05, z, rand(-1.4, 1.4), rand(1.5, 3.5), rand(-1.4, 1.4), 1); this.ripple(x, gy + 0.03, z, 0.6, 0.4, 0.5); }
      else if (!ground && Math.random() < 0.3) this.sparks.spawn(x, y, z, rand(-3, 3), rand(0, 3), rand(-3, 3), rand(0.1, 0.25), 2.2);
    }
    else if (type === 'glass') { for (let i = 0; i < Math.ceil(count * 0.4); i++) this.add.spawn(TYPES.glint, x, y, z, rand(-3, 3), rand(1, 4), rand(-3, 3), 1); }
    else if (type === 'splash') { this.norm.spawn(TYPES.mist, x, y + 0.2, z, 0, 1.2, 0, 0.5 + count * 0.05); this.ripple(x, y + 0.03, z, 2.2 + count * 0.22, 0.9, 0.55); }
  }
  tracer(x0, y0, z0, x1, y1, z1, r = 1, g = 0.85, b = 0.5) {
    const T = this.tr[this.ti]; this.ti = (this.ti + 1) % this.tn;
    T.ax = x0; T.ay = y0; T.az = z0; T.bx = x1; T.by = y1; T.bz = z1; T.r = r; T.g = g; T.b = b;
    const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0); T.len = len; T.dur = clamp(len / 420, 0.045, 0.2) + 0.035; T.t = T.dur;
  }
  flash(x, y, z, intensity = 60, dur = 0.07, color = 0xffc880, dist = 26) {
    const L = this.lights[this.li]; this.li = (this.li + 1) % this.lights.length;
    L.l.position.set(x, y, z); L.l.color.setHex(color); L.l.distance = dist; L.base = intensity; L.t = dur; L.dur = dur; L.l.intensity = intensity;
  }
  addEmitter(e) { e.t = 0; e.acc = 0; this.emitters.push(e); return e; }
  explosion(x, y, z, size = 1) {
    const gy = Math.max(groundHeight(x, z), WATER_Y), nearGround = y - gy < 3 * size;
    this.add.spawn(TYPES.glow, x, y + 0.6, z, 0, 0, 0, 1.1 * size);
    this.burst('boom', x, y + 0.6, z, 8, 6.5 * size, 1.15 * size); this.burst('fire', x, y + 0.5, z, 14, 9 * size, 1.9 * size);
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283, r = rand(0, 2.6) * size; this.spawn('smokeDark', x + Math.cos(a) * r, y + rand(0.5, 2.5) * size, z + Math.sin(a) * r, Math.cos(a) * rand(0.8, 3.6) * size, rand(1.5, 5.5) * size, Math.sin(a) * rand(0.8, 3.6) * size, 2.2 * size); }
    this.burst('spark', x, y + 0.6, z, 44, 22 * size, 1.4); this.burst('debris', x, y + 0.6, z, 22, 15 * size); this.burst('ember', x, y + 1, z, 22, 8 * size);
    if (nearGround) {
      for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283 + rand(-0.2, 0.2), s = rand(7, 12) * size; this.spawn('dust', x + Math.cos(a) * size, gy + 0.3, z + Math.sin(a) * size, Math.cos(a) * s, rand(0.3, 1.2), Math.sin(a) * s, 1.5 * size); }
      const R = this.rings[this.ri]; this.ri = (this.ri + 1) % this.rings.length; R.t = 0.45; R.size = size; R.m.position.set(x, gy + 0.06, z); R.m.visible = true;
      if (gy > WATER_Y + 0.05) { const S = this.scorch[this.si]; this.si = (this.si + 1) % this.scorch.length; S.t = 45; S.m.position.set(x, gy + 0.035, z); S.m.scale.set(7.5 * size, 1, 7.5 * size); S.m.rotation.y = Math.random() * 6.283; S.m.visible = true; }
    }
    this.addEmitter({ type: 'fire', x, y: Math.max(y - 0.2, gy + 0.2), z, life: 2.2, size: 1.1 * size });
    this.addEmitter({ type: 'smoke', dark: true, x, y: y + 1, z, life: 5, size: 1.3 * size });
    this.addEmitter({ type: 'column', x, y: Math.max(y, gy) + 1.5, z, life: G.quality.level === 0 ? 22 : 45, size: size });
    this.burst('glass', x, y + 1, z, 10, 7);
    this.flash(x, y + 2, z, 620 * size, 0.32, 0xffa050, 70);
  }
  update(dt, cam) {
    const h = (G.gfx ? G.gfx.renderH : G.renderer.domElement.height), sky = G.sky, low = G.quality.level === 0;
    for (const P of [this.norm, this.add]) { P.mat.uniforms.uScale.value = h * 0.9; P.mat.uniforms.uMax.value = h * 0.62; }
    if (sky) { // smoke and dust take the colour of the light they sit in
      const L = this.norm.mat.uniforms.uLight.value;
      if (sky.interior) L.setRGB(0.85, 0.82, 0.78);
      else { const day = sky.daylight * (1 - sky.w.cloud * sky.w.cloud * 0.5), lamp = sky.lampsOn; L.copy(sky.sunColor).multiplyScalar(0.62 * day); L.r += 0.34 * sky.daylight + 0.09 + 0.14 * lamp; L.g += 0.38 * sky.daylight + 0.1 + 0.1 * lamp; L.b += 0.46 * sky.daylight + 0.13 + 0.05 * lamp; if (sky.flash > 0) L.addScalar(sky.flash); }
    }
    // emitters
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i]; e.t += dt; e.acc += dt;
      if (e.life && e.t > e.life) { this.emitters.splice(i, 1); continue; }
      if (e.follow) { e.x = e.follow.x; e.y = e.follow.y + (e.oy || 0); e.z = e.follow.z; }
      const sz = e.size || 1;
      if (e.type === 'water') { while (e.acc > 0.012) { e.acc -= 0.012; this.spawn('water', e.x + rand(-0.1, 0.1), e.y, e.z + rand(-0.1, 0.1), rand(-1.2, 1.2), rand(8, 11), rand(-1.2, 1.2)); if (Math.random() < 0.3) this.spawn('mist', e.x + rand(-1, 1), e.y + rand(0, 3), e.z + rand(-1, 1), rand(-1, 1), 1, rand(-1, 1)); } }
      else if (e.type === 'fire') { while (e.acc > 0.03) { e.acc -= 0.03; this.spawn('fire', e.x + rand(-0.4, 0.4) * sz, e.y, e.z + rand(-0.4, 0.4) * sz, rand(-0.3, 0.3), rand(1.5, 3.2), rand(-0.3, 0.3), sz); if (Math.random() < 0.3) this.spawn('smokeDark', e.x, e.y + 1, e.z, rand(-0.3, 0.3), rand(1.5, 2.5), rand(-0.3, 0.3), sz); if (Math.random() < 0.12) this.spawn('ember', e.x + rand(-0.4, 0.4), e.y + 0.5, e.z + rand(-0.4, 0.4), rand(-1, 1), rand(2, 4.5), rand(-1, 1)); } }
      else if (e.type === 'smoke') { while (e.acc > 0.1) { e.acc -= 0.1; this.spawn(e.dark ? 'smokeDark' : 'smoke', e.x, e.y, e.z, rand(-0.3, 0.3), rand(1, 2), rand(-0.3, 0.3), sz); } }
      else if (e.type === 'column') {
        const iv = G.quality.level === 0 ? 0.45 : 0.22, fade = e.life ? Math.min(1, (e.life - e.t) / 12) : 1;
        while (e.acc > iv) { e.acc -= iv; const wx = G.sky ? G.sky.wind.x : 1, wz = G.sky ? G.sky.wind.y : 0; this.norm.spawn(TYPES.column, e.x + rand(-1.2, 1.2) * sz, e.y, e.z + rand(-1.2, 1.2) * sz, wx * 0.5 + rand(-0.4, 0.4), rand(2, 3.4), wz * 0.5 + rand(-0.4, 0.4), sz * (0.55 + 0.45 * fade)); }
      }
    }
    if (G.scene && G.scene.fog) { const fc = G.scene.fog.color, fd = sky && sky.interior ? 0 : G.scene.fog.density; for (const P of [this.norm, this.add]) { P.mat.uniforms.uFogC.value.copy(fc); P.mat.uniforms.uFogD.value = fd; } }
    this._cars(dt, cam, sky, low);
    // ambient world emitters near the camera
    const cx = cam.position.x, cz = cam.position.z, wx = sky ? sky.wind.x : 1, wz = sky ? sky.wind.y : 0;
    for (let i = 0; i < this.ambient.length; i++) {
      const e = this.ambient[i], d2 = (e.x - cx) ** 2 + (e.z - cz) ** 2;
      e.acc = (e.acc || 0) + dt;
      if (e.type === 'stack') { if (d2 > 600 * 600) { e.acc = 0; continue; } const iv = e.big ? 0.22 : 0.4; while (e.acc > iv) { e.acc -= iv; this.spawn('stack', e.x, e.y, e.z, wx * 1.4 + rand(-0.4, 0.4), rand(2.5, 4), wz * 1.4 + rand(-0.4, 0.4), e.big ? 1.3 : 0.6); } }
      else if (e.type === 'fountain') { if (d2 > 90 * 90) { e.acc = 0; continue; } const iv = 0.03; while (e.acc > iv) { e.acc -= iv; const a = Math.random() * 6.28, r = e.big ? 2.2 : 1.2; this.spawn('water', e.x, e.y, e.z, Math.cos(a) * r, e.big ? rand(6, 8) : rand(4, 5.5), Math.sin(a) * r, 0.6); } }
    }
    // rain: rings and spray where drops land around the camera, weighted to what is in view
    if (sky && sky.w.rain > 0.05 && !sky.interior) {
      cam.getWorldDirection(_fw);
      this.rainAcc += dt * sky.w.rain * (low ? 80 : 240);
      while (this.rainAcc >= 1) {
        this.rainAcc--;
        const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 20, x = cx + _fw.x * 12 + Math.cos(a) * r, z = cz + _fw.z * 12 + Math.sin(a) * r;
        const gy = Math.max(groundHeight(x, z), WATER_Y);
        if (gy > cam.position.y + 1) continue;
        this.ripple(x, gy + 0.03, z, rand(0.22, 0.5), rand(0.28, 0.42), 0.42);
        if (Math.random() < 0.6) this.norm.spawn(TYPES.rsplash, x, gy + 0.05, z, rand(-0.3, 0.3), rand(0.8, 1.6), rand(-0.3, 0.3), rand(0.7, 1.3));
      }
      if (!low && sky.w.rain > 0.5 && Math.random() < dt * 5) { const a = Math.random() * 6.283, r = rand(5, 24); const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; this.norm.spawn(TYPES.haze, x, Math.max(groundHeight(x, z), WATER_Y) + 0.6, z, wx * 0.5, 0.1, wz * 0.5, 1); }
    }
    this.norm.update(dt); this.add.update(dt); this.sparks.update(dt);
    // tracers
    let any = false;
    for (let i = 0; i < this.tn; i++) {
      const T = this.tr[i], o = i * 12, c = i * 16;
      if (T.t > 0) {
        T.t -= dt; any = true;
        const u = 1 - Math.max(T.t, 0) / T.dur, span = Math.min(1, 16 / Math.max(T.len, 1)), head = Math.min(1, u * (1 + span)), tail = clamp(head - span, 0, 1), fade = clamp(T.t / 0.035, 0, 1);
        const ax = T.ax + (T.bx - T.ax) * tail, ay = T.ay + (T.by - T.ay) * tail, az = T.az + (T.bz - T.az) * tail, bx = T.ax + (T.bx - T.ax) * head, by = T.ay + (T.by - T.ay) * head, bz = T.az + (T.bz - T.az) * head;
        for (let k = 0; k < 4; k++) { this.tA[o + k * 3] = ax; this.tA[o + k * 3 + 1] = ay; this.tA[o + k * 3 + 2] = az; this.tB[o + k * 3] = bx; this.tB[o + k * 3 + 1] = by; this.tB[o + k * 3 + 2] = bz; this.tC[c + k * 4] = T.r * 3.2; this.tC[c + k * 4 + 1] = T.g * 3.2; this.tC[c + k * 4 + 2] = T.b * 3.2; this.tC[c + k * 4 + 3] = fade; }
      } else if (this.tC[c + 3] !== 0) { for (let k = 0; k < 4; k++) this.tC[c + k * 4 + 3] = 0; any = true; }
    }
    if (any) { const A = this.tracers.geometry.attributes; A.position.needsUpdate = true; A.aB.needsUpdate = true; A.aCol.needsUpdate = true; }
    this.tracers.visible = any;
    // lights
    for (const L of this.lights) { if (L.t > 0) { L.t -= dt; L.l.intensity = L.base * clamp(L.t / L.dur, 0, 1); if (L.t <= 0) { L.l.intensity = 0; } } }
    if (this.fireLight) { this.fireT -= dt; this.fireLight.intensity = this.fireT > 0 ? (26 + 22 * Math.random()) * Math.min(2.5, this.fireSize) : 0; }
    // decals
    for (const R of this.rings) if (R.t > 0) { R.t -= dt; const u = 1 - R.t / 0.45, s = (3 + 34 * (1 - (1 - u) * (1 - u))) * R.size; R.m.scale.set(s, 1, s); R.m.material.opacity = 0.75 * (1 - u) * (1 - u); if (R.t <= 0) R.m.visible = false; }
    for (const S of this.scorch) if (S.t > 0) { S.t -= dt; S.m.material.opacity = 0.75 * clamp(S.t / 12, 0, 1); if (S.t <= 0) S.m.visible = false; }
    // ripples
    let rn = 0; const RP = this.ripParam;
    for (const R of this.rip) if (R.t > 0) {
      R.t -= dt; const u = 1 - Math.max(R.t, 0) / R.dur, sc = R.s * (0.25 + 0.75 * Math.sqrt(u));
      _p.set(R.x, R.y, R.z); _q.identity(); _s.set(sc, 1, sc); _m.compose(_p, _q, _s); this.ripples.setMatrixAt(rn, _m); RP[rn * 2] = R.a * (1 - u); RP[rn * 2 + 1] = 0; rn++;
    }
    if (rn || this.ripples.count) { this.ripples.count = rn; this.ripples.instanceMatrix.needsUpdate = true; this.ripples.geometry.attributes.aParam.needsUpdate = true; this.ripples.material.uniforms.uCol.value.copy(this.norm.mat.uniforms.uLight.value).multiplyScalar(0.9); }
    this._blobs(cam);
  }
  // exhaust puffs off idling and accelerating cars, and spray thrown up from wet roads (heavier through puddles)
  _cars(dt, cam, sky, low) {
    const V = G.vehicles && G.vehicles.list; if (!V || (sky && sky.interior)) return;
    const cx = cam.position.x, cz = cam.position.z, wet = sky ? sky.wetness : 0, k = low ? 0.35 : 1;
    for (const v of V) {
      if (v.dead || v.exploded) continue;
      const dx = v.x - cx, dz = v.z - cz, d2 = dx * dx + dz * dz; if (d2 > 55 * 55) continue;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), sp = v.speed || 0, hl = v.hl || 2.2, hw = v.hw || 0.9, y = v.y || 0;
      const acc = (sp - (v._pSp ?? sp)) / Math.max(dt, 1e-3); v._pSp = sp;
      if (v.engineOn !== false && Math.abs(sp) < 25 && d2 < 35 * 35) {
        v._exT = (v._exT || 0) - dt * k * (1 + Math.max(0, acc) * 0.6);
        if (v._exT <= 0) { v._exT = 0.16 + Math.random() * 0.1; const ox = hw * 0.45; this.norm.spawn(TYPES.exhaust, v.x - fx * hl * 0.98 - fz * ox, y + 0.33, v.z - fz * hl * 0.98 + fx * ox, -fx * (1.2 + Math.abs(sp) * 0.25) + (v.vx || 0) * 0.6, 0.2, -fz * (1.2 + Math.abs(sp) * 0.25) + (v.vz || 0) * 0.6, 1); }
      }
      if (wet > 0.25 && Math.abs(sp) > 6 && v.onGround !== false) {
        const gy = groundHeight(v.x, v.z), pud = puddleAt(v.x, v.z, wet);
        v._spT = (v._spT || 0) - dt * k * wet * Math.min(1.8, Math.abs(sp) / 14) * (1 + pud * 3);
        if (v._spT <= 0) {
          v._spT = 0.05;
          for (const sd of [-1, 1]) {
            const bx = v.x - fx * hl * 0.62 + fz * hw * 0.85 * sd, bz = v.z - fz * hl * 0.62 - fx * hw * 0.85 * sd;
            this.norm.spawn(TYPES.spray, bx, gy + 0.25, bz, (v.vx || 0) * 0.35 + fz * sd * 1.2, rand(0.8, 1.8), (v.vz || 0) * 0.35 - fx * sd * 1.2, 0.7 + pud * 0.8);
            if (pud > 0.3) for (let i = 0; i < 3; i++) this.norm.spawn(TYPES.drop, bx, gy + 0.1, bz, (v.vx || 0) * 0.3 + fz * sd * rand(1, 3), rand(1.5, 4), (v.vz || 0) * 0.3 - fx * sd * rand(1, 3), 1);
          }
        }
      }
    }
  }
  _blobs(cam) {
    const q = G.quality, sky = G.sky, mapped = q.shadows && !q.shadowsOff;
    // strong where nothing else grounds the figure (no shadow maps, overcast, night, indoors); faint under a hard sun
    const sunny = sky && !sky.interior ? clamp(sky.sun.intensity / 2.2, 0, 1) : 0;
    const chStr = mapped ? 0.52 - 0.3 * sunny : 0.6, carStr = mapped ? 0.55 - 0.25 * sunny : 0.7;
    const cx = cam.position.x, cz = cam.position.z, P = this.blobParam; let n = 0;
    const put = (x, y, z, yaw, w, l, a, shape) => {
      if (n >= this.blobMax) return;
      _p.set(x, y, z); _e.set(0, yaw, 0); _q.setFromEuler(_e); _s.set(w, 1, l); _m.compose(_p, _q, _s); this.blobs.setMatrixAt(n, _m); P[n * 2] = a; P[n * 2 + 1] = shape; n++;
    };
    const person = (p, tall) => {
      if (!p || p.vehicle || p.removed) return;
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz; if (d2 > 70 * 70) return;
      const gy = p.x > 3000 ? p.y : Math.max(groundHeight(p.x, p.z), WATER_Y - 2), up = (p.y ?? gy) - gy;
      if (gy < WATER_Y - 0.2) return;
      const lying = p.dead || (p.ch && (p.ch.anim === 'dead' || p.ch.anim === 'ragdoll'));
      const a = chStr * clamp(1 - up / 3, 0, 1) * clamp(1.6 - Math.sqrt(d2) / 44, 0, 1);
      if (a > 0.01) put(p.x, Math.min(p.y ?? gy, gy + 0.6) + 0.035 - Math.max(0, Math.min(up, 0.6)), p.z, p.yaw || 0, lying ? 1.0 : 0.95, lying ? 2.0 : 0.95, a, 0);
      void tall;
    };
    person(G.player, true);
    if (G.peds && G.peds.list) for (const p of G.peds.list) person(p);
    if (G.vehicles && G.vehicles.list && !G.vehicles.blobs) for (const v of G.vehicles.list) {
      const dx = v.x - cx, dz = v.z - cz, d2 = dx * dx + dz * dz; if (d2 > 110 * 110 || !v.hw) continue;
      const gy = Math.max(groundHeight(v.x, v.z), WATER_Y - 2), up = v.y - gy; if (gy < WATER_Y - 0.3 || up > 4) continue;
      put(v.x, gy + 0.04, v.z, v.yaw, v.hw * 2 * 1.22, v.hl * 2 * 1.12, carStr * clamp(1 - up / 4, 0, 1) * clamp(1.5 - Math.sqrt(d2) / 80, 0, 1), 1);
    }
    this.blobs.count = n; this.blobs.instanceMatrix.needsUpdate = true; this.blobs.geometry.attributes.aParam.needsUpdate = true;
  }
}
