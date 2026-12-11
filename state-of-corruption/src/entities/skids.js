// Tyre marks: black rubber laid on the road under any tyre that slides (a drift, a locked brake, a burnout). One mesh, a
// ring buffer of quads, each wheel drawing its own continuous ribbon; old marks fade out and the oldest are written over.
import * as THREE from 'three';
import { G } from '../g.js';

const GAP = 0.3, STEP = 0.55, JUMP = 6; // s without a slide that ends a ribbon; m between points; m that is a teleport

export class Skids {
  constructor(scene) {
    const low = G.quality && G.quality.level === 0;
    const cap = this.cap = low ? 700 : 3200;
    this.life = low ? 30 : 70; this.fade = 12;
    this.pos = new Float32Array(cap * 12); this.col = new Float32Array(cap * 16);
    this.born = new Float32Array(cap).fill(-1); this.a0 = new Float32Array(cap * 2);
    const idx = new Uint16Array(cap * 6);
    for (let i = 0; i < cap; i++) { const a = i * 4; idx.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], i * 6); }
    for (let i = 0; i < cap * 4; i++) { this.col[i * 4] = 0.008; this.col[i * 4 + 1] = 0.008; this.col[i * 4 + 2] = 0.01; }
    const geo = this.geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos); geo.setAttribute('color', this.aCol); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.matrixAutoUpdate = false;
    scene.add(this.mesh);
    this.i = 0; this.n = 0; this.lo = cap; this.hi = -1; this.all = false; this.sweepT = 0; this.laid = 0;
  }
  // a tyre is sliding at (x, y, z): w is the wheel (it carries its own ribbon), k 0..1 how hard, hw the half width
  lay(w, x, y, z, k, hw) {
    const t = G.time, m = w.mk || (w.mk = { t: -9, x: 0, y: 0, z: 0, lx: 0, lz: 0, a: 0, on: false });
    const dx = x - m.x, dz = z - m.z, d = Math.sqrt(dx * dx + dz * dz), a = 0.34 + 0.6 * k;
    if (t - m.t > GAP || d > JUMP) { m.x = x; m.y = y; m.z = z; m.t = t; m.a = a * 0.4; m.on = false; return; } // a new ribbon starts here
    m.t = t; if (d < STEP) return;
    const sx = -dz / d * hw, sz = dx / d * hw, yy = y + 0.012;
    // the first quad of a ribbon has no edge behind it yet
    if (!m.on) { m.lx = sx; m.lz = sz; m.on = true; }
    const i = this.i, p = this.pos, o = i * 12, c = this.col, q = i * 16;
    p[o] = m.x - m.lx; p[o + 1] = m.y + 0.012; p[o + 2] = m.z - m.lz; p[o + 3] = m.x + m.lx; p[o + 4] = m.y + 0.012; p[o + 5] = m.z + m.lz;
    p[o + 6] = x - sx; p[o + 7] = yy; p[o + 8] = z - sz; p[o + 9] = x + sx; p[o + 10] = yy; p[o + 11] = z + sz;
    c[q + 3] = c[q + 7] = m.a; c[q + 11] = c[q + 15] = a;
    this.a0[i * 2] = m.a; this.a0[i * 2 + 1] = a; this.born[i] = t;
    if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i;
    this.i = (i + 1) % this.cap; if (this.n < this.cap) this.n++; this.laid++;
    m.x = x; m.y = y; m.z = z; m.lx = sx; m.lz = sz; m.a = a;
  }
  update(dt) {
    // old rubber fades, then its quad is free
    this.sweepT -= dt;
    if (this.sweepT <= 0 && this.n) {
      this.sweepT = 0.5; const t = G.time, L = this.life, F = this.fade, c = this.col, B = this.born, A = this.a0;
      for (let i = 0; i < this.n; i++) {
        const b = B[i]; if (b < 0) continue; const left = L - (t - b); if (left > F) continue;
        const f = left > 0 ? left / F : 0, q = i * 16;
        c[q + 3] = c[q + 7] = A[i * 2] * f; c[q + 11] = c[q + 15] = A[i * 2 + 1] * f;
        if (f === 0) B[i] = -1;
        this.all = true;
      }
    }
    if (this.all) { this.aPos.clearUpdateRanges(); this.aCol.clearUpdateRanges(); this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; }
    else if (this.hi >= 0) {
      const n = this.hi - this.lo + 1;
      this.aPos.addUpdateRange(this.lo * 12, n * 12); this.aCol.addUpdateRange(this.lo * 16, n * 16);
      this.aPos.needsUpdate = true; this.aCol.needsUpdate = true;
    }
    if (this.all || this.hi >= 0) this.geo.setDrawRange(0, this.n * 6);
    this.all = false; this.lo = this.cap; this.hi = -1;
  }
  clear() { this.pos.fill(0); this.born.fill(-1); this.i = 0; this.n = 0; this.all = true; this.geo.setDrawRange(0, 0); }
}
