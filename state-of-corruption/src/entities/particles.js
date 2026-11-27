// Pooled particles (smoke, fire, sparks, water), bullet tracers, flash lights and ambient emitters.
import * as THREE from 'three';
import { G } from '../g.js';
import { rand, clamp } from '../util.js';
import { TEX } from '../world/textures.js';

// type: [r,g,b, alpha, size0, size1, life, gravity, drag, additive]
const TYPES = {
  smoke: [0.75, 0.75, 0.75, 0.38, 0.7, 3.2, 2.2, -0.6, 0.6, 0],
  smokeDark: [0.08, 0.08, 0.08, 0.6, 0.9, 4.4, 3.0, -0.9, 0.5, 0],
  stack: [0.6, 0.6, 0.62, 0.3, 4, 22, 9, -0.25, 0.1, 0],
  tire: [0.9, 0.9, 0.9, 0.3, 0.6, 2.4, 1.1, -0.3, 1.5, 0],
  dust: [0.72, 0.62, 0.45, 0.4, 0.6, 2.8, 1.2, -0.2, 1.5, 0],
  puff: [0.85, 0.83, 0.8, 0.5, 0.2, 0.9, 0.5, 0, 2, 0],
  blood: [0.35, 0.02, 0.02, 0.85, 0.12, 0.3, 0.5, 9, 1, 0],
  debris: [0.12, 0.12, 0.13, 1, 0.16, 0.12, 1.2, 14, 0.4, 0],
  glass: [0.75, 0.9, 1.0, 0.9, 0.09, 0.05, 0.8, 14, 0.4, 0],
  splash: [0.85, 0.93, 1.0, 0.7, 0.25, 0.7, 0.9, 12, 0.6, 0],
  water: [0.8, 0.9, 1.0, 0.55, 0.3, 1.0, 1.3, 12, 0.3, 0],
  mist: [0.9, 0.95, 1.0, 0.25, 0.4, 1.6, 1.4, 3, 0.8, 0],
  cash: [0.3, 0.8, 0.35, 1, 0.16, 0.16, 1.4, 5, 2.5, 0],
  fire: [1.0, 0.5, 0.12, 0.9, 0.9, 0.2, 0.55, -2.5, 1, 1],
  spark: [1.0, 0.8, 0.35, 1, 0.1, 0.03, 0.5, 12, 0.5, 1],
  flash: [1.0, 0.85, 0.5, 1, 0.9, 0.3, 0.06, 0, 0, 1],
  boom: [1.0, 0.6, 0.2, 1, 3.0, 9.0, 0.5, -1, 2.5, 1],
  ember: [1.0, 0.45, 0.1, 1, 0.12, 0.04, 1.6, 2, 0.8, 1],
  shock: [1.0, 0.9, 0.7, 0.6, 2, 16, 0.3, 0, 0, 1],
};
const VS = `attribute float size; attribute vec4 pcolor; varying vec4 vC; uniform float uScale;
void main(){ vC = pcolor; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = size * uScale / max(0.5, -mv.z); }`;
const FS = `uniform sampler2D map; varying vec4 vC; uniform vec3 uLight; uniform float uAdd;
void main(){ vec4 t = texture2D(map, gl_PointCoord); float a = t.a * vC.a; if (a < 0.004) discard; vec3 c = vC.rgb * mix(uLight, vec3(1.0), uAdd); gl_FragColor = vec4(c * mix(1.0, a, uAdd), mix(a, 1.0, uAdd));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Pool {
  constructor(scene, n, additive, tex) {
    this.n = n; this.additive = additive; this.count = 0;
    this.px = new Float32Array(n); this.py = new Float32Array(n); this.pz = new Float32Array(n);
    this.vx = new Float32Array(n); this.vy = new Float32Array(n); this.vz = new Float32Array(n);
    this.life = new Float32Array(n); this.max = new Float32Array(n); this.type = new Array(n); this.scale = new Float32Array(n);
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.size = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, uScale: { value: 500 }, uLight: { value: new THREE.Color(1, 1, 1) }, uAdd: { value: additive ? 1 : 0 } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = additive ? 11 : 10;
    scene.add(this.points);
  }
  spawn(def, x, y, z, vx, vy, vz, scale) {
    let i = this.count;
    if (i >= this.n) { i = Math.floor(Math.random() * this.n); } else this.count++;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = this.max[i] = def[6] * rand(0.75, 1.25); this.type[i] = def; this.scale[i] = scale;
  }
  update(dt) {
    let n = this.count;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { // swap-remove
        n--; this.px[i] = this.px[n]; this.py[i] = this.py[n]; this.pz[i] = this.pz[n]; this.vx[i] = this.vx[n]; this.vy[i] = this.vy[n]; this.vz[i] = this.vz[n]; this.life[i] = this.life[n]; this.max[i] = this.max[n]; this.type[i] = this.type[n]; this.scale[i] = this.scale[n]; i--; continue;
      }
      const d = this.type[i], k = Math.exp(-d[8] * dt);
      this.vy[i] -= d[7] * dt; this.vx[i] *= k; this.vz[i] *= k; if (d[7] <= 0) this.vy[i] *= k;
      this.px[i] += this.vx[i] * dt; this.py[i] += this.vy[i] * dt; this.pz[i] += this.vz[i] * dt;
      const t = 1 - this.life[i] / this.max[i], o = i * 3, c = i * 4;
      this.pos[o] = this.px[i]; this.pos[o + 1] = this.py[i]; this.pos[o + 2] = this.pz[i];
      const fade = t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88;
      this.col[c] = d[0]; this.col[c + 1] = d[1]; this.col[c + 2] = d[2]; this.col[c + 3] = d[3] * fade;
      this.size[i] = (d[4] + (d[5] - d[4]) * t) * this.scale[i];
    }
    this.count = n;
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.pcolor.needsUpdate = true; this.geo.attributes.size.needsUpdate = true;
  }
}

export class Particles {
  constructor(scene, world) {
    const q = G.quality.level;
    this.norm = new Pool(scene, q === 0 ? 500 : 1400, false, TEX.smoke);
    this.add = new Pool(scene, q === 0 ? 300 : 800, true, TEX.glow);
    this.emitters = []; this.world = world; this.ambient = (world && world.emitters) || [];
    // tracers
    const TN = 48; this.tn = TN; this.ti = 0;
    this.tpos = new Float32Array(TN * 6); this.tcol = new Float32Array(TN * 8); this.tlife = new Float32Array(TN);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(this.tpos, 3).setUsage(THREE.DynamicDrawUsage)); tg.setAttribute('color', new THREE.BufferAttribute(this.tcol, 4).setUsage(THREE.DynamicDrawUsage));
    this.tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.tracers.frustumCulled = false; this.tracers.renderOrder = 12; scene.add(this.tracers);
    // muzzle / explosion flash lights
    this.lights = [];
    for (let i = 0; i < (q === 0 ? 1 : 3); i++) { const l = new THREE.PointLight(0xffc880, 0, 30, 1.6); scene.add(l); this.lights.push({ l, t: 0, dur: 0.1, base: 0 }); }
    this.li = 0;
  }
  spawn(type, x, y, z, vx = 0, vy = 0, vz = 0, scale = 1) {
    const d = TYPES[type]; if (!d) return;
    (d[9] ? this.add : this.norm).spawn(d, x, y, z, vx, vy, vz, scale);
  }
  burst(type, x, y, z, count, speed, scale = 1) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283, u = Math.random() * 2 - 0.4, s = speed * rand(0.3, 1), h = Math.sqrt(Math.max(0, 1 - Math.min(1, u * u)));
      this.spawn(type, x, y, z, Math.cos(a) * h * s, Math.abs(u) * s, Math.sin(a) * h * s, scale);
    }
  }
  tracer(x0, y0, z0, x1, y1, z1, r = 1, g = 0.85, b = 0.5) {
    const i = this.ti; this.ti = (this.ti + 1) % this.tn;
    this.tpos.set([x0, y0, z0, x1, y1, z1], i * 6);
    this.tcol.set([r, g, b, 0.0, r, g, b, 0.9], i * 8); this.tlife[i] = 0.07;
  }
  flash(x, y, z, intensity = 60, dur = 0.07, color = 0xffc880, dist = 26) {
    const L = this.lights[this.li]; this.li = (this.li + 1) % this.lights.length;
    L.l.position.set(x, y, z); L.l.color.setHex(color); L.l.distance = dist; L.base = intensity; L.t = dur; L.dur = dur; L.l.intensity = intensity;
  }
  addEmitter(e) { e.t = 0; e.acc = 0; this.emitters.push(e); return e; }
  explosion(x, y, z, size = 1) {
    this.burst('boom', x, y + 0.5, z, 10, 6 * size, size); this.burst('fire', x, y + 0.5, z, 26, 9 * size, 1.8 * size);
    this.burst('smokeDark', x, y + 1, z, 22, 5 * size, 1.6 * size); this.burst('spark', x, y + 0.6, z, 34, 18 * size); this.burst('debris', x, y + 0.6, z, 20, 14 * size); this.burst('ember', x, y + 1, z, 20, 8 * size);
    this.spawn('shock', x, y + 0.4, z, 0, 0, 0, size);
    this.flash(x, y + 2, z, 900 * size, 0.35, 0xffa050, 70);
  }
  update(dt, cam) {
    const h = G.renderer.domElement.height;
    this.norm.mat.uniforms.uScale.value = h * 0.9; this.add.mat.uniforms.uScale.value = h * 0.9;
    if (G.sky) { const d = G.sky.interior ? 0.8 : 0.22 + 0.78 * G.sky.daylight; this.norm.mat.uniforms.uLight.value.setRGB(d, d, d * 1.03); }
    // emitters
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i]; e.t += dt; e.acc += dt;
      if (e.life && e.t > e.life) { this.emitters.splice(i, 1); continue; }
      if (e.follow) { e.x = e.follow.x; e.y = e.follow.y + (e.oy || 0); e.z = e.follow.z; }
      if (e.type === 'water') { while (e.acc > 0.012) { e.acc -= 0.012; this.spawn('water', e.x + rand(-0.1, 0.1), e.y, e.z + rand(-0.1, 0.1), rand(-1.2, 1.2), rand(8, 11), rand(-1.2, 1.2)); if (Math.random() < 0.3) this.spawn('mist', e.x + rand(-1, 1), e.y + rand(0, 3), e.z + rand(-1, 1), rand(-1, 1), 1, rand(-1, 1)); } }
      else if (e.type === 'fire') { while (e.acc > 0.03) { e.acc -= 0.03; this.spawn('fire', e.x + rand(-0.4, 0.4) * (e.size || 1), e.y, e.z + rand(-0.4, 0.4) * (e.size || 1), rand(-0.3, 0.3), rand(1.5, 3.2), rand(-0.3, 0.3), e.size || 1); if (Math.random() < 0.3) this.spawn('smokeDark', e.x, e.y + 1, e.z, rand(-0.3, 0.3), rand(1.5, 2.5), rand(-0.3, 0.3), e.size || 1); } }
      else if (e.type === 'smoke') { while (e.acc > 0.1) { e.acc -= 0.1; this.spawn('smoke', e.x, e.y, e.z, rand(-0.3, 0.3), rand(1, 2), rand(-0.3, 0.3), e.size || 1); } }
    }
    // ambient world emitters near the camera
    const cx = cam.position.x, cz = cam.position.z, wx = G.sky ? G.sky.wind.x : 1, wz = G.sky ? G.sky.wind.y : 0;
    for (let i = 0; i < this.ambient.length; i++) {
      const e = this.ambient[i], d2 = (e.x - cx) ** 2 + (e.z - cz) ** 2;
      e.acc = (e.acc || 0) + dt;
      if (e.type === 'stack') { if (d2 > 600 * 600) { e.acc = 0; continue; } const iv = e.big ? 0.22 : 0.4; while (e.acc > iv) { e.acc -= iv; this.spawn('stack', e.x, e.y, e.z, wx * 1.4 + rand(-0.4, 0.4), rand(2.5, 4), wz * 1.4 + rand(-0.4, 0.4), e.big ? 1.3 : 0.6); } }
      else if (e.type === 'fountain') { if (d2 > 90 * 90) { e.acc = 0; continue; } const iv = 0.03; while (e.acc > iv) { e.acc -= iv; const a = Math.random() * 6.28, r = e.big ? 2.2 : 1.2; this.spawn('water', e.x, e.y, e.z, Math.cos(a) * r, e.big ? rand(6, 8) : rand(4, 5.5), Math.sin(a) * r, 0.6); } }
    }
    this.norm.update(dt); this.add.update(dt);
    // tracers fade
    let any = false;
    for (let i = 0; i < this.tn; i++) { if (this.tlife[i] > 0) { this.tlife[i] -= dt; const a = clamp(this.tlife[i] / 0.07, 0, 1); this.tcol[i * 8 + 7] = 0.9 * a; this.tcol[i * 8 + 3] = 0; if (this.tlife[i] <= 0) { this.tpos.fill(0, i * 6, i * 6 + 6); } any = true; } }
    if (any) { this.tracers.geometry.attributes.position.needsUpdate = true; this.tracers.geometry.attributes.color.needsUpdate = true; }
    for (const L of this.lights) { if (L.t > 0) { L.t -= dt; L.l.intensity = L.base * clamp(L.t / L.dur, 0, 1); if (L.t <= 0) { L.l.intensity = 0; } } }
  }
}
