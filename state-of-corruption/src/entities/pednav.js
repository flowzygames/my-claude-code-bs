// How people on foot get about: steering round street furniture, parked cars, walls and each other, a crowd grid for
// neighbour queries, and picking a sensible way to run when something frightens them.
//
// Steering is two layers, both applied inside Ped._moveTo:
//  - people: predictive avoidance (time to closest approach against everyone within a few metres, keep to the right
//    when it is head-on) plus a separation push when someone is already too close;
//  - things: a fan of rays (props as circles, collision boxes as boxes, vehicles as oriented boxes, all inflated by a
//    body radius) cast every ~0.15 s; the ped takes the free heading closest to where it wants to go. Obstacles that
//    hold the goal itself (a bench seat, a car door, a cover spot) are shrunk so the goal stays reachable.
// Crowd.build() runs once per frame from Peds.update; everything else is per ped and cheap.
import { G } from '../g.js';

const CELL = 2.5;
const ck = (x, z) => (Math.floor(x / CELL) + 4096) * 8192 + (Math.floor(z / CELL) + 4096);
const _pr = [], _bx = [], _vh = [], _nb = [];
const FAN = [0, 0.32, -0.32, 0.64, -0.64, 0.98, -0.98, 1.36, -1.36, 1.85, -1.85, 2.5, -2.5];

// ---------------------------------------------------------------- the crowd grid
export class Crowd {
  constructor() { this.m = new Map(); this.free = []; }
  build(list, cx, cz, R) {
    for (const a of this.m.values()) { a.length = 0; this.free.push(a); }
    this.m.clear();
    for (let i = 0; i < list.length; i++) {
      const p = list[i]; if (p.dead || p.vehicle || p.hidden || p.removed) continue;
      if (Math.abs(p.x - cx) > R || Math.abs(p.z - cz) > R) continue;
      const k = ck(p.x, p.z); let a = this.m.get(k); if (!a) { a = this.free.pop() || []; this.m.set(k, a); } a.push(p);
    }
  }
  near(x, z, r, out = _nb) {
    out.length = 0;
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL), z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const a = this.m.get((i + 4096) * 8192 + (j + 4096)); if (a) for (let k = 0; k < a.length; k++) out.push(a[k]); }
    return out;
  }
}

// ---------------------------------------------------------------- ray tests (2D, on the ground plane)
// distance along unit (ux,uz) from (ox,oz) to a circle of radius R, or Infinity. Starting inside: 0 unless heading out.
function rayCircle(ox, oz, ux, uz, cx, cz, R) {
  const fx = cx - ox, fz = cz - oz, tc = fx * ux + fz * uz, f2 = fx * fx + fz * fz;
  if (f2 < R * R) return tc > 0 ? 0 : Infinity;
  if (tc <= 0) return Infinity;
  const d2 = f2 - tc * tc; if (d2 > R * R) return Infinity;
  return tc - Math.sqrt(R * R - d2);
}
function rayBox(ox, oz, ux, uz, x0, z0, x1, z1) {
  if (ox > x0 && ox < x1 && oz > z0 && oz < z1) { // inside: free only when heading out through the nearest face
    const l = ox - x0, r = x1 - ox, t = oz - z0, b = z1 - oz, m = Math.min(l, r, t, b);
    const out = m === l ? -ux : m === r ? ux : m === t ? -uz : uz; return out > 0.2 ? Infinity : 0;
  }
  let tmin = 0, tmax = Infinity;
  if (Math.abs(ux) < 1e-9) { if (ox < x0 || ox > x1) return Infinity; } else { let a = (x0 - ox) / ux, b = (x1 - ox) / ux; if (a > b) { const t = a; a = b; b = t; } tmin = Math.max(tmin, a); tmax = Math.min(tmax, b); }
  if (Math.abs(uz) < 1e-9) { if (oz < z0 || oz > z1) return Infinity; } else { let a = (z0 - oz) / uz, b = (z1 - oz) / uz; if (a > b) { const t = a; a = b; b = t; } tmin = Math.max(tmin, a); tmax = Math.min(tmax, b); }
  return tmin <= tmax ? tmin : Infinity;
}
// a vehicle as an oriented box (hw across, hl along) grown by r
function rayVeh(ox, oz, ux, uz, v, r) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = ox - v.x, dz = oz - v.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c, vx = ux * c - uz * s, vz = ux * s + uz * c;
  return rayBox(lx, lz, vx, vz, -v.hw - r, -v.hl - r, v.hw + r, v.hl + r);
}

// ---------------------------------------------------------------- gather what is around a ped once per fan
// gx,gz: the goal (obstacles are shrunk so it stays outside them); skipV: a vehicle we are walking up to
function gather(p, L, gx, gz, skipV) {
  const x = p.x, z = p.z, y = p.y, R = 0.36;
  _pr.length = 0; _bx.length = 0; _vh.length = 0;
  const PL = G.props.near(x, z, L + 1.5);
  for (let i = 0; i < PL.length; i++) {
    const q = PL[i], rr = q.def.r * q.scale; if (rr < 0.05) continue;
    const dx = q.x - x, dz = q.z - z; if (dx * dx + dz * dz > (L + rr + R) * (L + rr + R)) continue;
    let RR = rr + 0.27; const dg = Math.hypot(gx - q.x, gz - q.z); if (dg < RR + 0.05) RR = Math.max(rr * 0.6, dg - 0.08); // (props only push a body out at 0.7 of its radius: squeeze through what really fits)
    _pr.push(q.x, q.z, RR);
  }
  const BL = G.col.query(x - L - 1, z - L - 1, x + L + 1, z + L + 1, _boxQ);
  for (let i = 0; i < BL.length; i++) {
    const b = BL[i]; if (b.y0 > y + 1.5 || b.y1 < y + 0.35) continue;
    let r = R; const ex = Math.max(b.x0 - gx, 0, gx - b.x1), ez = Math.max(b.z0 - gz, 0, gz - b.z1), dg = Math.hypot(ex, ez); if (dg < r + 0.05) r = Math.max(0, dg - 0.08);
    _bx.push(b.x0 - r, b.z0 - r, b.x1 + r, b.z1 + r);
  }
  const VL = G.vehicles.list, VR = L + 4;
  for (let i = 0; i < VL.length; i++) {
    const v = VL[i]; if (v === skipV || v.removed || v.inWater) continue;
    if (Math.abs(v.x - x) > VR || Math.abs(v.z - z) > VR || Math.abs(v.y - y) > 1.8) continue;
    let r = R; const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = gx - v.x, dz = gz - v.z, lx = Math.abs(dx * c - dz * s) - v.hw, lz = Math.abs(dx * s + dz * c) - v.hl, dg = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
    if (dg < r + 0.05) r = Math.max(0, dg - 0.08);
    _vh.push(v, r);
  }
}
const _boxQ = [];
function cast(ox, oz, ux, uz, L) {
  let t = L;
  for (let i = 0; i < _pr.length; i += 3) { const d = rayCircle(ox, oz, ux, uz, _pr[i], _pr[i + 1], _pr[i + 2]); if (d < t) t = d; }
  for (let i = 0; i < _bx.length; i += 4) { const d = rayBox(ox, oz, ux, uz, _bx[i], _bx[i + 1], _bx[i + 2], _bx[i + 3]); if (d < t) t = d; }
  for (let i = 0; i < _vh.length; i += 2) { const d = rayVeh(ox, oz, ux, uz, _vh[i], _vh[i + 1]); if (d < t) t = d; }
  return t;
}

// ---------------------------------------------------------------- steering
// p: the ped; (dx,dz) unit heading toward the goal; d: distance to the goal; sp: wanted speed. Writes the steered unit
// heading into out and returns how much of the wanted speed to keep (slow down when boxed in).
export function steer(p, dx, dz, d, sp, dt, out) {
  const nav = p._nav || (p._nav = { a: 0, t: Math.random() * 0.15, free: 9, slow: 1 });
  let hx = dx, hz = dz;
  // ---- people
  const C = G.peds && G.peds.crowd;
  if (C && !p._noCrowd) {
    const N = C.near(p.x, p.z, 3.2), vx = dx * sp, vz = dz * sp; let fx = 0, fz = 0;
    for (let i = 0; i < N.length; i++) {
      const q = N[i]; if (q === p || q.dead || q.air) continue;
      const rx = q.x - p.x, rz = q.z - p.z, r2 = rx * rx + rz * rz; if (r2 > 10 || r2 < 1e-6 || Math.abs(q.y - p.y) > 1.2) continue;
      const r = Math.sqrt(r2), mate = (p.leader && (q === p.leader || q.leader === p.leader)) || q.leader === p;
      const rad = mate ? 0.5 : 0.72;
      if (r < rad) { const k = (rad - r) / rad * 2.2; fx -= rx / r * k; fz -= rz / r * k; } // already too close: step apart
      if (mate) continue;
      const wx = vx - q.vx, wz = vz - q.vz, w2 = wx * wx + wz * wz; if (w2 < 0.04) continue;
      const tca = (rx * wx + rz * wz) / w2; if (tca <= 0 || tca > 2.2) continue;
      const cx = rx - wx * tca, cz = rz - wz * tca, cd = Math.hypot(cx, cz); if (cd > 0.85) continue;
      const k = (0.85 - cd) / 0.85 * (1 - tca / 2.2) * 1.6;
      let nx, nz; if (cd > 0.08) { nx = -cx / cd; nz = -cz / cd; } else { nx = -dz; nz = dx; } // head-on: keep right (right of (dx,dz) is (-dz,dx))
      // someone standing still is passed on the side that is already free; people walking at us, on the right
      if (q.speed < 0.3 && cd <= 0.08) { const sd = (rx * -dz + rz * dx) > 0 ? -1 : 1; nx = -dz * sd; nz = dx * sd; }
      fx += nx * k; fz += nz * k;
    }
    if (fx || fz) { hx += fx; hz += fz; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l; }
  }
  // ---- things: a fan of rays every so often; keep the chosen offset in between
  nav.t -= dt;
  if (nav.t <= 0) {
    nav.t = 0.12 + Math.random() * 0.06;
    const L = Math.min(Math.max(1.4, sp * 0.95 + 0.9), 4.2, d + 0.25);
    gather(p, L, p.x + dx * d, p.z + dz * d, p._navSkipV || null);
    let best = 0, bs = -1e9, free0 = L;
    for (let k = 0; k < FAN.length; k++) {
      const a = FAN[k], ca = Math.cos(a), sa = Math.sin(a), ux = hx * ca - hz * sa, uz = hx * sa + hz * ca;
      const f = cast(p.x, p.z, ux, uz, L); if (k === 0) free0 = f;
      // prefer straight on, then the side we already chose (no dithering), then a little to the right
      const s = f / L * 2 - Math.abs(a) * 0.42 - Math.abs(a - nav.a) * 0.12 + (a > 0 ? 0.03 : 0); // (a > 0 turns right)
      if (s > bs + 1e-6) { bs = s; best = a; }
      if (k === 0 && f >= L - 1e-6) break; // clear ahead
    }
    nav.a = best; nav.free = free0;
    nav.slow = free0 < 0.5 && Math.abs(best) > 1.2 ? 0.55 : 1;
  }
  const a = nav.a;
  if (a) { const ca = Math.cos(a), sa = Math.sin(a), ux = hx * ca - hz * sa, uz = hx * sa + hz * ca; hx = ux; hz = uz; }
  out.x = hx; out.z = hz;
  return nav.slow;
}

// ---------------------------------------------------------------- running away
// the best way out from a threat at (tx,tz): away from it, down open space (sidewalks run along the axes), and the way
// we were already going. Writes a unit heading into out.
export function fleeHeading(p, tx, tz, out) {
  let ax = p.x - tx, az = p.z - tz; const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
  const L = 11; gather(p, L, p.x + ax * 60, p.z + az * 60, null);
  const px = p._fdx || ax, pz = p._fdz || az;
  let bx = ax, bz = az, bs = -1e9;
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2 + (p.id % 7) * 0.05, ux = Math.sin(a), uz = Math.cos(a);
    const away = ux * ax + uz * az; if (away < -0.35) continue;
    const f = cast(p.x, p.z, ux, uz, L);
    const axis = Math.max(Math.abs(ux), Math.abs(uz));
    const s = away * 2.2 + (f / L) * 1.8 + (ux * px + uz * pz) * 0.6 + (axis > 0.97 ? 0.3 : 0) - (f < 2 ? 2 : 0);
    if (s > bs) { bs = s; bx = ux; bz = uz; }
  }
  p._fdx = bx; p._fdz = bz; out.x = bx; out.z = bz; return out;
}

// is there room to throw yourself sideways along (ux,uz)? metres of clear ground up to L
export function clearance(p, ux, uz, L, skipV = null) {
  gather(p, L, p.x + ux * L * 3, p.z + uz * L * 3, skipV);
  return cast(p.x, p.z, ux, uz, L);
}
