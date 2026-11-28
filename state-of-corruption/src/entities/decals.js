// Decals: bullet holes by surface (concrete, metal, wood), cracked glass, blood spatter, scorch marks, fuel puddles and
// scrapes. One instanced quad batch with a procedural atlas, pooled and capped; decals on cars ride with the car.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, rand } from '../util.js';

export const DK = { concrete: 0, metal: 1, wood: 2, glass: 3, blood: 4, scorch: 5, fuel: 6, scrape: 7 };
const CAP = 300, VCAP = 90;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _n = new THREE.Vector3(), _s = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _cm = new THREE.Matrix4(), _inv = new THREE.Matrix4();

function atlas() {
  const S = 128, c = document.createElement('canvas'); c.width = S * 4; c.height = S * 2; const g = c.getContext('2d');
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cell = (i, f) => { g.save(); g.translate((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2); f(); g.restore(); };
  const blob = (x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill(); };
  const jag = (r0, r1, n, fill) => { g.beginPath(); for (let k = 0; k < n; k++) { const a = k / n * 6.283, r = r0 + (r1 - r0) * rnd(); g[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fillStyle = fill; g.fill(); };
  // 0 concrete: chipped crater, dust ring, dark core
  cell(0, () => { blob(0, 0, 44, 'rgba(60,58,54,0.55)'); jag(14, 26, 14, 'rgba(150,146,138,0.9)'); jag(8, 13, 10, 'rgba(70,66,62,1)'); blob(0, 0, 7, 'rgba(10,10,10,1)'); });
  // 1 metal: clean hole, bright scraped rim, a little scorch
  cell(1, () => { blob(0, 0, 30, 'rgba(20,18,16,0.5)'); g.strokeStyle = 'rgba(210,212,216,0.95)'; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 9, 0, 6.3); g.stroke(); g.strokeStyle = 'rgba(120,120,124,0.8)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 13, 0, 6.3); g.stroke(); blob(0, 0, 8, 'rgba(0,0,0,1)'); g.fillStyle = 'rgba(0,0,0,1)'; g.beginPath(); g.arc(0, 0, 6, 0, 6.3); g.fill(); });
  // 2 wood: splintered hole with streaks along the grain
  cell(2, () => { g.strokeStyle = 'rgba(200,160,110,0.9)'; g.lineWidth = 3; for (let k = 0; k < 9; k++) { const y = (rnd() - 0.5) * 18, l = 12 + rnd() * 26; g.beginPath(); g.moveTo(-l, y); g.lineTo(l * rnd(), y + (rnd() - 0.5) * 4); g.stroke(); } jag(6, 12, 9, 'rgba(40,26,14,1)'); blob(0, 0, 6, 'rgba(0,0,0,1)'); });
  // 3 glass: a star of cracks and concentric fractures around a white bruise
  cell(3, () => { g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1.6; const n = 11; const ang = []; for (let k = 0; k < n; k++) ang.push(k / n * 6.283 + rnd() * 0.4);
    for (const a of ang) { g.beginPath(); let x = 0, y = 0; g.moveTo(0, 0); const L = 34 + rnd() * 26; for (let s = 1; s <= 5; s++) { const r = L * s / 5, aa = a + (rnd() - 0.5) * 0.25; x = Math.cos(aa) * r; y = Math.sin(aa) * r; g.lineTo(x, y); } g.stroke(); }
    g.lineWidth = 1.1; for (const R of [9, 17, 27]) { g.beginPath(); for (let k = 0; k <= n; k++) { const a = ang[k % n], r = R * (0.85 + rnd() * 0.3); g[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } g.stroke(); }
    blob(0, 0, 9, 'rgba(255,255,255,0.9)'); blob(0, 0, 3, 'rgba(40,40,40,1)'); });
  // 4 blood: a few dark drops, small and matte
  cell(4, () => { for (let k = 0; k < 7; k++) { const a = rnd() * 6.283, r = rnd() * 30, s = 3 + rnd() * 10 * (1 - r / 40); g.fillStyle = 'rgba(70,6,8,0.92)'; g.beginPath(); g.ellipse(Math.cos(a) * r, Math.sin(a) * r, s, s * (0.6 + rnd() * 0.4), a, 0, 6.3); g.fill(); } jag(10, 18, 12, 'rgba(60,4,6,0.95)'); });
  // 5 scorch: burnt star with a sooty halo
  cell(5, () => { blob(0, 0, 62, 'rgba(0,0,0,0.75)'); for (let k = 0; k < 14; k++) { const a = rnd() * 6.283; g.save(); g.rotate(a); const gr = g.createLinearGradient(0, 0, 60, 0); gr.addColorStop(0, 'rgba(0,0,0,0.8)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(0, -6); g.lineTo(60, 0); g.lineTo(0, 6); g.fill(); g.restore(); } jag(18, 34, 18, 'rgba(8,6,6,0.85)'); });
  // 6 fuel: a glossy dark puddle with a rainbow sheen
  cell(6, () => { jag(34, 56, 16, 'rgba(14,12,10,0.8)'); const gr = g.createLinearGradient(-40, -40, 40, 40); gr.addColorStop(0, 'rgba(120,60,140,0.25)'); gr.addColorStop(0.5, 'rgba(60,140,120,0.22)'); gr.addColorStop(1, 'rgba(160,120,40,0.2)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 38, 0, 6.3); g.fill(); });
  // 7 scrape: bright gouges in paint
  cell(7, () => { g.strokeStyle = 'rgba(200,202,206,0.9)'; for (let k = 0; k < 7; k++) { g.lineWidth = 1 + rnd() * 2.5; const y = (rnd() - 0.5) * 30; g.beginPath(); g.moveTo(-50, y); g.lineTo(50, y + (rnd() - 0.5) * 8); g.stroke(); } });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class Decals {
  constructor(scene) {
    const geo = new THREE.PlaneGeometry(1, 1);
    this.fr = new Float32Array(CAP * 2); geo.setAttribute('aFr', new THREE.InstancedBufferAttribute(this.fr, 2).setUsage(THREE.DynamicDrawUsage));
    this.U = { uLight: { value: new THREE.Color(1, 1, 1) } };
    const mat = new THREE.MeshBasicMaterial({ map: atlas(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uLight = this.U.uLight;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aFr; varying float vA; varying float vK;').replace('#include <uv_vertex>', '#include <uv_vertex>\n  vA = aFr.y; vK = aFr.x;\n#ifdef USE_MAP\n  vMapUv = (uv + vec2(mod(aFr.x, 4.0), 1.0 - floor(aFr.x / 4.0))) * vec2(0.25, 0.5);\n#endif');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uLight; varying float vA; varying float vK;').replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.a *= vA; diffuseColor.rgb *= (vK > 2.5 && vK < 3.5) || vK > 6.5 ? max(uLight, vec3(0.35)) : uLight;');
    };
    mat.customProgramCacheKey = () => 'decals-v1';
    this.mesh = new THREE.InstancedMesh(geo, mat, CAP); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.mesh);
    this.list = []; this.nV = 0; this.puddles = [];
    this._tm = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); this._tm.matrixAutoUpdate = false; this._ray = new THREE.Raycaster(); this._hits = [];
  }
  get count() { return this.list.length; }
  // kind: DK id. (x,y,z) point, (nx,ny,nz) surface normal. o: { size, life, v (vehicle), alpha, roll }
  add(kind, x, y, z, nx, ny, nz, o = {}) {
    const L = this.list;
    if (o.v && this.nV >= VCAP) { const i = L.findIndex((d) => d.v); if (i >= 0) { L.splice(i, 1); this.nV--; } }
    if (L.length >= CAP) { const i = L.findIndex((d) => !d.v && d.k !== DK.scorch && d.k !== DK.fuel); L.splice(i >= 0 ? i : 0, 1); }
    _n.set(nx, ny, nz); if (_n.lengthSq() < 1e-6) _n.set(0, 1, 0); _n.normalize();
    _q.setFromUnitVectors(_z, _n); _q2.setFromAxisAngle(_z, o.roll ?? Math.random() * 6.283); _q.multiply(_q2);
    const off = o.v ? 0.006 : kind === DK.scorch || kind === DK.fuel ? 0.02 : 0.008, size = o.size ?? (kind === DK.glass ? 0.3 : kind === DK.concrete ? 0.11 : 0.09);
    const d = { k: kind, size, t: 0, life: o.life ?? (kind === DK.scorch ? 150 : kind === DK.fuel ? 60 : 100), a: o.alpha ?? 1, x: x + _n.x * off, y: y + _n.y * off, z: z + _n.z * off, q: _q.clone(), v: o.v || null, lp: null, lq: null, grow: o.grow || 0 };
    if (d.v) { // store in the car's frame
      this._carMatrix(d.v, _cm); _inv.copy(_cm).invert(); _p.set(d.x, d.y, d.z).applyMatrix4(_inv); d.lp = _p.clone();
      _cm.decompose(_s, _q2, new THREE.Vector3()); d.lq = _q2.clone().invert().multiply(d.q); this.nV++;
    }
    L.push(d); return d;
  }
  _carMatrix(v, out) { _e.set(v.pitch + (v.bodyPitch || 0), v.yaw, v.roll + (v.bodyRoll || 0)); if (v.q && v.qActive) _q2.copy(v.q); else _q2.setFromEuler(_e); return out.compose(_p.set(v.x, v.y, v.z), _q2, _s.set(1, 1, 1)); }
  // precise hit on a car's real body (or glass) mesh: { x, y, z, nx, ny, nz, glass } or null
  carSurface(v, ox, oy, oz, dx, dy, dz, maxT) {
    const geo = G.vehicles && G.vehicles.geo && G.vehicles.geo[v.type]; if (!geo || !geo.body) return null;
    const tm = this._tm; this._carMatrix(v, tm.matrixWorld); const R = this._ray; R.set(_p.set(ox, oy, oz), _n.set(dx, dy, dz)); R.far = maxT;
    let best = null;
    for (const k of ['body', 'glass']) {
      const g = geo[k]; if (!g) continue; tm.geometry = g; this._hits.length = 0;
      if (!g.boundingSphere) g.computeBoundingSphere();
      tm.raycast(R, this._hits);
      for (const h of this._hits) if (!best || h.distance < best.t) { _n.copy(h.face.normal).transformDirection(tm.matrixWorld); best = { t: h.distance, x: h.point.x, y: h.point.y, z: h.point.z, nx: _n.x, ny: _n.y, nz: _n.z, glass: k === 'glass' }; }
    }
    return best;
  }
  removeFor(v) { for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].v === v) { this.list.splice(i, 1); this.nV--; } }
  clearGlassFor(v) { for (let i = this.list.length - 1; i >= 0; i--) { const d = this.list[i]; if (d.v === v && d.k === DK.glass) { this.list.splice(i, 1); this.nV--; } } }
  puddle(x, z, y, size, v) { const d = this.add(DK.fuel, x, y, z, 0, 1, 0, { size, life: 70, alpha: 0.85 }); d.fuel = true; d.src = v; d.burnT = 0; this.puddles.push(d); if (this.puddles.length > 48) this.puddles.shift(); return d; }
  update(dt) {
    const L = this.list, F = this.fr; let n = 0;
    if (G.particles && G.particles.norm) this.U.uLight.value.copy(G.particles.norm.mat.uniforms.uLight.value).multiplyScalar(0.95);
    for (let i = L.length - 1; i >= 0; i--) { const d = L[i]; d.t += dt; if (d.t > d.life || (d.v && (d.v.removed || d.v.remove))) { if (d.v) this.nV--; L.splice(i, 1); } }
    for (let i = 0; i < this.puddles.length; i++) if (this.puddles[i].t >= this.puddles[i].life) { this.puddles.splice(i, 1); i--; }
    for (let i = 0; i < L.length && n < CAP; i++) {
      const d = L[i], fade = clamp((d.life - d.t) / 6, 0, 1), s = d.size * (d.grow ? Math.min(1, 0.3 + d.t / d.grow) : 1);
      if (d.v) { this._carMatrix(d.v, _cm); _p.copy(d.lp).applyMatrix4(_cm); _cm.decompose(_s, _q2, _n); _q.copy(_q2).multiply(d.lq); _m.compose(_p, _q, _s.set(s, s, s)); }
      else _m.compose(_p.set(d.x, d.y, d.z), d.q, _s.set(s, s, s));
      this.mesh.setMatrixAt(n, _m); F[n * 2] = d.k; F[n * 2 + 1] = d.a * fade; n++;
    }
    this.mesh.count = n; if (n) { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.geometry.attributes.aFr.needsUpdate = true; }
  }
}
void rand;
