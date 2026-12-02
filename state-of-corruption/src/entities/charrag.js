// Ragdolls for CharBatch (moved out of character.js as is). Installed onto CharBatch.prototype by installRagdolls(),
// which also hands over the skeleton scratch buffers and pose helpers this code shares with the animated skeleton.
import { G } from '../g.js';
import { clamp, lerp } from '../util.js';
import { NB, BN, SK, mT, mRX, mRZ } from './charmesh.js';

let _W, Wb, _R, _t2, derive, YOFF, RPITCH, RROLL;
export function installRagdolls(CharBatch, K) {
  ({ _W, Wb, _R, _t2, derive, YOFF, RPITCH, RROLL } = K);
  Object.assign(CharBatch.prototype, RAG);
}
// =====================================================================================================
// ragdolls: 15 verlet particles held together by distance constraints, hinge limits on knees and elbows, colliding
// with the ground, kerbs and steps (ground height), walls and props (collision boxes) and vehicle bodies. The particles
// drive the same skeleton the animation drives, so every body tier (and everything worn) follows. Settled bodies
// freeze into a static pose that stays until the character is removed.
// =====================================================================================================
const RP = { pel: 0, chest: 1, head: 2, shL: 3, elL: 4, haL: 5, shR: 6, elR: 7, haR: 8, hipL: 9, knL: 10, ftL: 11, hipR: 12, knR: 13, ftR: 14 };
const NRP = 15;
const RRAD = [0.11, 0.12, 0.1, 0.06, 0.045, 0.04, 0.06, 0.045, 0.04, 0.085, 0.055, 0.05, 0.085, 0.055, 0.05];
// [a, b, stiffness]  (1 = bone, < 1 = soft brace)
const RCON = [
  [0, 9, 1], [0, 12, 1], [9, 12, 1], [0, 1, 1], [1, 3, 1], [1, 6, 1], [3, 6, 1], [1, 2, 1], [3, 4, 1], [4, 5, 1], [6, 7, 1], [7, 8, 1], [9, 10, 1], [10, 11, 1], [12, 13, 1], [13, 14, 1],
  [9, 3, 0.9], [12, 6, 0.9], [9, 6, 0.7], [12, 3, 0.7], [0, 3, 0.8], [0, 6, 0.8], [9, 1, 0.8], [12, 1, 0.8],
  [2, 3, 0.5], [2, 6, 0.5], [2, 0, 0.35],
];
// minimum separations (fraction of the initial distance): no folding limbs through each other
const RMIN = [[3, 5, 0.42], [6, 8, 0.42], [9, 11, 0.5], [12, 14, 0.5], [10, 1, 0.62], [13, 1, 0.62], [11, 2, 0.5], [14, 2, 0.5], [5, 9, 0.2], [8, 12, 0.2], [10, 13, 0.3], [11, 14, 0.2]];
const RAG_MAX = 8;
const _rv = new Float32Array(3), _rx = new Float32Array(3), _ry = new Float32Array(3), _rz = new Float32Array(3), _rp = { x: 0, z: 0 };
function rframe(out, X0, X1, X2, Y0, Y1, Y2, ox, oy, oz, h) { // Y primary (bone axis), X secondary
  let yl = Math.hypot(Y0, Y1, Y2) || 1; const y0 = Y0 / yl, y1 = Y1 / yl, y2 = Y2 / yl;
  const d = X0 * y0 + X1 * y1 + X2 * y2; let x0 = X0 - y0 * d, x1 = X1 - y1 * d, x2 = X2 - y2 * d; let xl = Math.hypot(x0, x1, x2);
  if (xl < 1e-5) { x0 = y1; x1 = -y0; x2 = 0; xl = Math.hypot(x0, x1) || 1; if (xl < 1e-5) { x0 = 1; x1 = 0; xl = 1; } }
  x0 /= xl; x1 /= xl; x2 /= xl; const z0 = x1 * y2 - x2 * y1, z1 = x2 * y0 - x0 * y2, z2 = x0 * y1 - x1 * y0;
  out[0] = x0 * h; out[1] = x1 * h; out[2] = x2 * h; out[3] = 0; out[4] = y0 * h; out[5] = y1 * h; out[6] = y2 * h; out[7] = 0; out[8] = z0 * h; out[9] = z1 * h; out[10] = z2 * h; out[11] = 0; out[12] = ox; out[13] = oy; out[14] = oz; out[15] = 1;
}
const RAG_BONE = { head: 2, neck: 2, chest: 1, spine: 1, pelvis: 0, hips: 0, armL: 4, armR: 7, handL: 5, handR: 8, legL: 10, legR: 13, footL: 11, footR: 14 };
const RAG = {
  // start a ragdoll for c from its current animated pose; returns false when it cannot (not drawn nearby)
  startRagdoll(c, o = {}) {
    const cam = G.camera; if (!cam) return false;
    if (c._rag && !c._rag.frozen) { this._ragKick(c, o); return true; }
    const d2 = (c.x - cam.position.x) ** 2 + (c.z - cam.position.z) ** 2;
    if (d2 > 75 * 75 || !this.list.includes(c)) return false;
    if (this.low && d2 > 30 * 30) return false;
    // the pose as drawn right now
    const lk = c.look, D = derive(lk), h = lk.height || 1, p = c.pose, ycos = Math.cos(c.yaw), ysin = Math.sin(c.yaw);
    _R[0] = ycos * h; _R[1] = 0; _R[2] = -ysin * h; _R[3] = 0; _R[4] = 0; _R[5] = h; _R[6] = 0; _R[7] = 0; _R[8] = ysin * h; _R[9] = 0; _R[10] = ycos * h; _R[11] = 0; _R[12] = c.x; _R[13] = c.y + p[YOFF]; _R[14] = c.z; _R[15] = 1;
    if (p[RPITCH] !== 0) mRX(_R, _R, p[RPITCH]); if (p[RROLL] !== 0) mRZ(_R, _R, p[RROLL]);
    if (c._rag && c._rag.frozen && c._rag.W) _W.set(c._rag.W); // a corpse thrown about again starts from where it lies
    else { const saveR = this.R; this.R = this._nullR || (this._nullR = { sphere: { n: 1e9, cap: 0 }, box: { n: 1e9, cap: 0 }, rbox: { n: 1e9, cap: 0 }, cyl: { n: 1e9, cap: 0 }, ring: { n: 1e9, cap: 0 } }); this._skeleton(c, _R, D); this.R = saveR; }
    const P = new Float32Array(NRP * 3), Q = new Float32Array(NRP * 3);
    const at = (i, b, lx, ly, lz) => { const m = Wb(b); P[i * 3] = m[0] * lx + m[4] * ly + m[8] * lz + m[12]; P[i * 3 + 1] = m[1] * lx + m[5] * ly + m[9] * lz + m[13]; P[i * 3 + 2] = m[2] * lx + m[6] * ly + m[10] * lz + m[14]; };
    at(0, BN.pelvis, 0, 0, 0); at(1, BN.neck, 0, 0, 0); at(2, BN.head, 0, 0.07, 0.01);
    at(3, BN.uarmL, 0, 0, 0); at(4, BN.farmL, 0, 0, 0); at(5, BN.handL, 0, -0.07, 0); at(6, BN.uarmR, 0, 0, 0); at(7, BN.farmR, 0, 0, 0); at(8, BN.handR, 0, -0.07, 0);
    at(9, BN.thighL, 0, 0, 0); at(10, BN.shinL, 0, 0, 0); at(11, BN.footL, 0, 0, 0); at(12, BN.thighR, 0, 0, 0); at(13, BN.shinR, 0, 0, 0); at(14, BN.footR, 0, 0, 0);
    for (let i = 0; i < NRP * 3; i++) if (!Number.isFinite(P[i])) return false;
    const L = new Float32Array(RCON.length), Lm = new Float32Array(RMIN.length);
    const dist = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    RCON.forEach(([a, b], k) => { L[k] = dist(a, b); });
    RMIN.forEach(([a, b, f], k) => { Lm[k] = Math.max(0.05, dist(a, b) * f); });
    // velocity from the walk / run the body was in
    // (velocities go into V and are turned into verlet offsets with the next step's substep length)
    const vx = c._vx || 0, vz = c._vz || 0, V = new Float32Array(NRP * 3);
    Q.set(P); for (let i = 0; i < NRP; i++) { V[i * 3] = vx; V[i * 3 + 2] = vz; }
    const il = Math.hypot(o.ix || 0, o.iz || 0) || 1;
    const r = c._rag = { P, Q, V, L, Lm, h, t: 0, calm: 0, frozen: false, W: null, out: 0, x: c.x, y: c.y, z: c.z, kind: o.kind || 'bullet', seed: Math.random(), D, crumple: 1, dx: (o.ix || 0) / il, dz: (o.iz || 0) / il };
    this.rags = this.rags || [];
    while (this.rags.length >= RAG_MAX) this._ragFreeze(this.rags[0]);
    this.rags.push(c);
    this._ragKick(c, o, true);
    c._ragF = G.frame;
    return true;
  },
  // add an impulse (m/s at a world point) to a running ragdoll
  _ragKick(c, o, first = false) {
    const r = c._rag; if (!r || r.frozen) return;
    const P = r.P, Q = r.Q, kind = o.kind || r.kind;
    let ix = o.ix || 0, iy = o.iy || 0, iz = o.iz || 0; const im = Math.hypot(ix, iy, iz); if (im > 26) { ix *= 26 / im; iy *= 26 / im; iz *= 26 / im; }
    let hi = RAG_BONE[o.bone] ?? -1;
    if (hi < 0) { const px = o.px ?? P[3], py = o.py ?? P[4], pz = o.pz ?? P[5]; let bd = 1e9; for (let i = 0; i < NRP; i++) { const d = (P[i * 3] - px) ** 2 + (P[i * 3 + 1] - py) ** 2 + (P[i * 3 + 2] - pz) ** 2; if (d < bd) { bd = d; hi = i; } } }
    const V = r.V, add = (i, x, y, z) => { V[i * 3] += x; V[i * 3 + 1] += y; V[i * 3 + 2] += z; };
    // body forward (for knees buckling)
    const lx = P[27] - P[36], ly = P[28] - P[37], lz = P[29] - P[38], ux = P[3] - P[0], uy = P[4] - P[1], uz = P[5] - P[2];
    let fx = ly * uz - lz * uy, fz = lx * uy - ly * ux; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    if (kind === 'explosion') { // launched and tumbling: more lift on one end than the other
      const spin = (r.seed - 0.5) * 2;
      for (let i = 0; i < NRP; i++) { const up = i === 2 || i <= 1 || (i >= 3 && i <= 8) ? 1 : 0, k = 0.75 + 0.5 * Math.random(); add(i, ix * k + (up ? spin : -spin) * 1.2, iy * k + (up ? 1.2 : -0.4), iz * k + (up ? -spin : spin) * 1.2); }
    } else if (kind === 'car') { // legs swept, the torso thrown onto the bonnet
      for (let i = 0; i < NRP; i++) { const low = i >= 9, k = low ? 1.25 : 0.8; add(i, ix * k, iy * (low ? 1.2 : 0.7), iz * k); }
    } else { // bullets, blows, falls: the hit part jerks, the rest carries a little; knees buckle and the body crumples
      for (let i = 0; i < NRP; i++) { const k = i === hi ? 1 : (RCON.some(([a, b, s]) => s === 1 && ((a === hi && b === i) || (b === hi && a === i))) ? 0.45 : 0.12); add(i, ix * k, iy * k, iz * k); }
      if (first && kind !== 'fall') { const b = kind === 'melee' ? 1.0 : 1.35, w = 0.85 + 0.3 * r.seed; add(RP.knL, fx * b * w, -1.0, fz * b * w); add(RP.knR, fx * b / w, -1.0, fz * b / w); add(RP.hipL, 0, -1.3, 0); add(RP.hipR, 0, -1.3, 0); add(RP.pel, fx * 0.2, -1.6, fz * 0.2); add(RP.chest, fx * 0.5, -0.4, fz * 0.5); add(RP.head, fx * 0.6, -0.2, fz * 0.6); }
    }
    r.calm = 0;
  },
  _ragFreeze(c) {
    const r = c._rag; if (!r) return;
    if (!r.frozen) { if (!r.W) r.W = new Float32Array(NB * 16); this._ragBones(c, r.D); r.W.set(_W); r.frozen = true; }
    const i = this.rags ? this.rags.indexOf(c) : -1; if (i >= 0) this.rags.splice(i, 1);
  },
  ragStop(c, blend = 0.35) {
    const r = c._rag; if (!r) return;
    if (!(blend > 0)) { const i = this.rags ? this.rags.indexOf(c) : -1; if (i >= 0) this.rags.splice(i, 1); c._rag = null; return; }
    if (!r.frozen) this._ragFreeze(c);
    r.out = blend; r.outT = blend; // blend from the last ragdoll pose back to the animation
    const i = this.rags ? this.rags.indexOf(c) : -1; if (i >= 0) this.rags.splice(i, 1);
  },
  // simulate every running ragdoll
  _ragStep(dt) {
    const L = this.rags; if (!L || !L.length) return;
    const g = G.map && G.map.groundHeight, col = G.col, V = G.vehicles ? G.vehicles.list : null;
    const sub = 3, h = Math.min(dt, 1 / 20) / sub;
    for (let ri = L.length - 1; ri >= 0; ri--) {
      const c = L[ri], r = c._rag; if (!r || r.frozen) { L.splice(ri, 1); continue; }
      if (!this.list.includes(c)) { L.splice(ri, 1); continue; }
      const P = r.P, Q = r.Q, Vk = r.V;
      for (let i = 0; i < NRP * 3; i++) if (Vk[i] !== 0) { Q[i] -= Vk[i] * h; Vk[i] = 0; } // pending impulses
      r.t += dt; r.crumple = (r.kind === 'bullet' || r.kind === 'melee') ? Math.max(0, 1 - r.t / 0.55) : 0;
      // vehicles near this body
      let near = null; if (V) for (const v of V) { if (v.hidden || v.removed) continue; if ((v.x - P[0]) ** 2 + (v.z - P[2]) ** 2 < 49) (near || (near = [])).push(v); }
      for (let s = 0; s < sub; s++) {
        // integrate
        for (let i = 0; i < NRP; i++) {
          const o = i * 3; const x = P[o], y = P[o + 1], z = P[o + 2];
          P[o] += (x - Q[o]) * 0.996; P[o + 1] += (y - Q[o + 1]) * 0.996 - 9.8 * h * h; P[o + 2] += (z - Q[o + 2]) * 0.996;
          Q[o] = x; Q[o + 1] = y; Q[o + 2] = z;
        }
        for (let it = 0; it < 4; it++) {
          for (let k = 0; k < RCON.length; k++) {
            const [a, b, st] = RCON[k], ao = a * 3, bo = b * 3;
            const dx = P[bo] - P[ao], dy = P[bo + 1] - P[ao + 1], dz = P[bo + 2] - P[ao + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
            const f = (d - r.L[k]) / d * 0.5 * st, wa = a === 0 || a === 1 ? 0.75 : 1, wb = b === 0 || b === 1 ? 0.75 : 1;
            P[ao] += dx * f * wa; P[ao + 1] += dy * f * wa; P[ao + 2] += dz * f * wa; P[bo] -= dx * f * wb; P[bo + 1] -= dy * f * wb; P[bo + 2] -= dz * f * wb;
          }
          for (let k = 0; k < RMIN.length; k++) {
            const [a, b] = RMIN[k], ao = a * 3, bo = b * 3;
            const dx = P[bo] - P[ao], dy = P[bo + 1] - P[ao + 1], dz = P[bo + 2] - P[ao + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
            if (d >= r.Lm[k]) continue; const f = (d - r.Lm[k]) / d * 0.5;
            P[ao] += dx * f; P[ao + 1] += dy * f; P[ao + 2] += dz * f; P[bo] -= dx * f; P[bo + 1] -= dy * f; P[bo + 2] -= dz * f;
          }
          // hinges: knees bend forward, elbows backward
          const lx = P[27] - P[36], ly = P[28] - P[37], lz = P[29] - P[38], ux = P[3] - P[0], uy = P[4] - P[1], uz = P[5] - P[2];
          let fx = ly * uz - lz * uy, fy = lz * ux - lx * uz, fz = lx * uy - ly * ux; const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
          // hips: thighs and feet may not swing up past the torso, nor far behind it
          const ul = Math.hypot(ux, uy, uz) || 1, Ux = ux / ul, Uy = uy / ul, Uz = uz / ul;
          for (let q = 0; q < 2; q++) {
            const hip = q ? 12 : 9, kn = q ? 13 : 10, ft = q ? 14 : 11, ho = hip * 3;
            for (const [j, lim, back] of [[kn, 0.3, 0.4], [ft, 0.12, 0.5]]) {
              const jo = j * 3, dx = P[jo] - P[ho], dy = P[jo + 1] - P[ho + 1], dz = P[jo + 2] - P[ho + 2], dl = Math.hypot(dx, dy, dz) || 1;
              const du = (dx * Ux + dy * Uy + dz * Uz) / dl; if (du > lim) { const k = (du - lim) * dl; P[jo] -= Ux * k; P[jo + 1] -= Uy * k; P[jo + 2] -= Uz * k; }
              const df = (dx * fx + dy * fy + dz * fz) / dl; if (df < -back) { const k = (-back - df) * dl; P[jo] += fx * k; P[jo + 1] += fy * k; P[jo + 2] += fz * k; }
            }
          }
          // the first moments of a shot or a blow: the legs give, the torso sinks over the hips instead of toppling like a plank
          if (r.crumple > 0) {
            // kinematic nudges (P and Q move together, so they add no velocity), horizontal only: gravity does the sinking
            const k = r.crumple * 0.1, px0 = P[0], pz0 = P[2], lean = 1 - r.crumple;
            for (const [i, hgt] of [[1, 0.5], [2, 0.66]]) { const o = i * 3; const tx = px0 + r.dx * hgt * lean * 0.6, tz = pz0 + r.dz * hgt * lean * 0.6; const mx = (tx - P[o]) * k, mz = (tz - P[o + 2]) * k; P[o] += mx; Q[o] += mx; P[o + 2] += mz; Q[o + 2] += mz; }
            for (const [hip, kn] of [[9, 10], [12, 13]]) { const ho = hip * 3, ko = kn * 3; const tx = P[ho] + fx * 0.3 * r.h, tz = P[ho + 2] + fz * 0.3 * r.h; const mx = (tx - P[ko]) * k * 0.6, mz = (tz - P[ko + 2]) * k * 0.6; P[ko] += mx; Q[ko] += mx; P[ko + 2] += mz; Q[ko + 2] += mz; }
          }
          for (const [a, m, b, sgn] of HINGES) {
            const ao = a * 3, mo = m * 3, bo = b * 3;
            let ax = P[bo] - P[ao], ay = P[bo + 1] - P[ao + 1], az = P[bo + 2] - P[ao + 2]; const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
            let dx = P[mo] - (P[ao] + P[bo]) * 0.5, dy = P[mo + 1] - (P[ao + 1] + P[bo + 1]) * 0.5, dz = P[mo + 2] - (P[ao + 2] + P[bo + 2]) * 0.5;
            const t = dx * ax + dy * ay + dz * az; dx -= ax * t; dy -= ay * t; dz -= az * t;
            const side = (dx * fx + dy * fy + dz * fz) * sgn;
            if (side < 0.008) { const k = (0.008 - side) * sgn * 0.5; P[mo] += fx * k; P[mo + 1] += fy * k; P[mo + 2] += fz * k; }
          }
        }
        // collisions
        let ground = 0;
        for (let i = 0; i < NRP; i++) {
          const o = i * 3, rad = RRAD[i] * r.h;
          if (col && (i <= 2 || i === 9 || i === 12 || i === 5 || i === 8 || i === 11 || i === 14)) { _rp.x = P[o]; _rp.z = P[o + 2]; if (col.resolveCircle(_rp, rad, P[o + 1] - rad, P[o + 1] + rad)) { P[o] = _rp.x; P[o + 2] = _rp.z; Q[o] = lerp(Q[o], P[o], 0.5); Q[o + 2] = lerp(Q[o + 2], P[o + 2], 0.5); } }
          if (near) for (const v of near) {
            const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), dx = P[o] - v.x, dz = P[o + 2] - v.z, lf = dx * fx + dz * fz, lr = dx * fz - dz * fx;
            const hl = v.hl + rad * 0.6, hw = v.hw + rad * 0.6; if (Math.abs(lf) > hl || Math.abs(lr) > hw) continue;
            const H = v.s.H || 1.4, top = v.y + H * (Math.abs(lf) < v.hl * 0.3 ? 0.97 : 0.68) + rad * 0.6;
            if (P[o + 1] > top || P[o + 1] < v.y + 0.1) continue;
            const up = top - P[o + 1], pf = hl - Math.abs(lf), ps = hw - Math.abs(lr);
            if (up < 0.35 || (up < pf && up < ps)) P[o + 1] += up; // onto the bonnet / roof
            else if (pf < ps) { const k = Math.sign(lf) * pf; P[o] += fx * k; P[o + 2] += fz * k; }
            else { const k = Math.sign(lr) * ps; P[o] += fz * k; P[o + 2] -= fx * k; }
            const cv = 0.9 * h; Q[o] = P[o] - (v.vx || 0) * cv - (P[o] - Q[o]) * 0.3; Q[o + 2] = P[o + 2] - (v.vz || 0) * cv - (P[o + 2] - Q[o + 2]) * 0.3; if (Q[o + 1] > P[o + 1]) Q[o + 1] = P[o + 1];
          }
          const gy = (g ? g(P[o], P[o + 2]) : 0) + rad;
          if (P[o + 1] < gy) { P[o + 1] = gy; Q[o + 1] = Math.min(Q[o + 1], P[o + 1]); Q[o] = lerp(Q[o], P[o], 0.62); Q[o + 2] = lerp(Q[o + 2], P[o + 2], 0.62); ground++; }
        }
        r.ground = ground;
      }
      // settle: slow for a while, or time's up
      let mv = 0; for (let i = 0; i < NRP * 3; i++) { const d = Math.abs(P[i] - Q[i]); if (d > mv) mv = d; }
      const speed = mv / h;
      if (!Number.isFinite(speed)) { r.P.set(r.Q); this._ragFreeze(c); continue; }
      r.calm = speed < 0.25 && r.ground > 3 ? r.calm + dt : 0;
      r.x = P[0]; r.y = P[1] - 0.5 * r.h; r.z = P[2];
      if (r.calm > 0.5 || r.t > 4) this._ragFreeze(c);
    }
  },
  // bone world matrices from the particles (and the face / fingers from the head and hands)
  _ragBones(c, D) {
    const r = c._rag, P = r.P, h = r.h;
    const v = (i, k) => P[i * 3 + k];
    const sub = (a, b, o) => { o[0] = P[a * 3] - P[b * 3]; o[1] = P[a * 3 + 1] - P[b * 3 + 1]; o[2] = P[a * 3 + 2] - P[b * 3 + 2]; return o; };
    const hx = sub(RP.hipL, RP.hipR, _rx), up = sub(RP.chest, RP.pel, _ry), sx = sub(RP.shL, RP.shR, _rz);
    rframe(Wb(BN.pelvis), hx[0], hx[1], hx[2], up[0], up[1], up[2], v(0, 0), v(0, 1), v(0, 2), h);
    rframe(Wb(BN.spine), hx[0] + sx[0], hx[1] + sx[1], hx[2] + sx[2], up[0], up[1], up[2], v(0, 0), v(0, 1), v(0, 2), h);
    const cl = Math.hypot(up[0], up[1], up[2]) || 1, k = SK.chestY * h / cl;
    rframe(Wb(BN.chest), sx[0], sx[1], sx[2], up[0], up[1], up[2], v(0, 0) + up[0] * k, v(0, 1) + up[1] * k, v(0, 2) + up[2] * k, h);
    mT(_t2, Wb(BN.chest), 0, -SK.chestY, 0);
    const hu = sub(RP.head, RP.chest, _rv);
    rframe(Wb(BN.neck), sx[0], sx[1], sx[2], hu[0] + up[0] * 0.3, hu[1] + up[1] * 0.3, hu[2] + up[2] * 0.3, v(1, 0), v(1, 1), v(1, 2), h);
    const hl = Math.hypot(hu[0], hu[1], hu[2]) || 1, kh = SK.headY * h / hl;
    rframe(Wb(BN.head), sx[0], sx[1], sx[2], hu[0], hu[1], hu[2], v(1, 0) + hu[0] * kh, v(1, 1) + hu[1] * kh, v(1, 2) + hu[2] * kh, h);
    const limb = (b, a, e, X, oi) => { const d = sub(a, e, _rv); rframe(Wb(b), X[0], X[1], X[2], d[0], d[1], d[2], v(oi, 0), v(oi, 1), v(oi, 2), h); };
    const ch = Wb(BN.chest), pe = Wb(BN.pelvis), cx = [ch[0], ch[1], ch[2]], px = [pe[0], pe[1], pe[2]];
    for (let s = 0; s < 2; s++) {
      const L = s === 0, sh = L ? RP.shL : RP.shR, el = L ? RP.elL : RP.elR, ha = L ? RP.haL : RP.haR, hip = L ? RP.hipL : RP.hipR, kn = L ? RP.knL : RP.knR, ft = L ? RP.ftL : RP.ftR;
      const bU = L ? BN.uarmL : BN.uarmR, bF = L ? BN.farmL : BN.farmR, bH = L ? BN.handL : BN.handR, bT = L ? BN.thighL : BN.thighR, bS = L ? BN.shinL : BN.shinR, bFt = L ? BN.footL : BN.footR;
      limb(bU, sh, el, cx, sh); const U = Wb(bU); limb(bF, el, ha, [U[0], U[1], U[2]], el);
      const F = Wb(bF), H = Wb(bH); for (let i = 0; i < 12; i++) H[i] = F[i]; H[12] = F[12] - F[4] * SK.FARM; H[13] = F[13] - F[5] * SK.FARM; H[14] = F[14] - F[6] * SK.FARM; H[15] = 1;
      limb(bT, hip, kn, px, hip); const T = Wb(bT); limb(bS, kn, ft, [T[0], T[1], T[2]], kn);
      const S = Wb(bS), Ft = Wb(bFt); for (let i = 0; i < 12; i++) Ft[i] = S[i]; Ft[12] = v(ft, 0); Ft[13] = v(ft, 1); Ft[14] = v(ft, 2); Ft[15] = 1;
      const sg = L ? 1 : -1, f1 = Wb(L ? BN.fing1L : BN.fing1R), f2 = Wb(L ? BN.fing2L : BN.fing2R), th = Wb(L ? BN.thumbL : BN.thumbR);
      mT(f1, H, 0, -SK.fing1, 0); mRZ(f1, f1, sg * 0.55); mT(f2, f1, 0, -SK.fing2, 0); mRZ(f2, f2, sg * 0.7); mT(th, H, 0, SK.thumb[1], SK.thumb[2]); mRZ(th, th, sg * 0.2);
    }
    this._face(c, Wb(BN.head));
  },
};
// [hip/shoulder, knee/elbow, foot/hand, +1 bend forward / -1 bend backward]
const HINGES = [[9, 10, 11, 1], [12, 13, 14, 1], [3, 4, 5, -1], [6, 7, 8, -1]];
