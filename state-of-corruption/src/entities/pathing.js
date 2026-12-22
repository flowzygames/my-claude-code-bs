// Finding a way round. The steering in pednav.js sees about four metres: enough for a lamp post or a parked car, not for
// a building, a fence or a room with one door. This is the layer above it: a search over a small grid laid on the real
// collision world (walls, furniture, street props, parked cars, steps, water) between where somebody is and where they
// want to be, pulled tight into a few corner points that the steering then walks between.
//
// route(p, tx, tz, ty, out): called from Ped._moveTo for everyone who is going somewhere in particular. While the way is
// clear it writes the goal itself; when it is not, it asks for a path and writes the next corner of it. Searches are
// queued and run a slice at a time (BUDGET ms a frame), so a room full of people looking for the door never costs a frame.
import { G } from '../g.js';
import * as M from '../world/map.js';

const R0 = 0.27, R1 = 0.5;           // clear radius a cell must have; the radius it would like to have (else it costs more)
const MAXN = 190;                    // cells along one side of the search window
const STEP_UP = 0.6, DROP = 1.1;     // m a walker climbs or steps down between neighbouring cells
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

// ---------------------------------------------------------------- what is solid
const _q = [], _pq = [];
// clear radius at a point for somebody whose feet are at y (0 = blocked), up to R1. big: vehicles, gathered once a search
function clearAt(x, z, y, cars) {
  let best = R1;
  const L = G.col.query(x - R1, z - R1, x + R1, z + R1, _q);
  for (let i = 0; i < L.length; i++) {
    const b = L[i]; if (b.y0 > y + 1.55 || b.y1 < y + 0.4 || (b.door && !b.locked)) continue; // (a door that is not locked opens for whoever walks up to it)
    const ex = Math.max(b.x0 - x, 0, x - b.x1), ez = Math.max(b.z0 - z, 0, z - b.z1), d = Math.hypot(ex, ez);
    if (d < best) { if (d < R0) return 0; best = d; }
  }
  const PL = G.props.near(x, z, 1.6, _pq);
  for (let i = 0; i < PL.length; i++) {
    const q = PL[i], r = q.def.r * q.scale; if (r < 0.05) continue;
    const d = Math.hypot(q.x - x, q.z - z) - r * 0.75; if (d < best) { if (d < R0 * 0.8) return 0; best = d; }
  }
  for (let i = 0; i < cars.length; i++) {
    const v = cars[i], dx = x - v.x, dz = z - v.z; if (dx * dx + dz * dz > 30 || Math.abs(v.y - y) > 1.8) continue;
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw), lx = Math.abs(dx * c - dz * s) - v.hw, lz = Math.abs(dx * s + dz * c) - v.hl, d = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
    if (d < best) { if (d < R0) return 0; best = d; }
  }
  return best;
}
// can somebody walk the straight line from a to b? (sampled with a body's width; ground steps and water count)
export function clearLine(ax, az, ay, bx, bz, cars = _none, want = 0.3) {
  const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz), n = Math.ceil(d / 0.4); let y = ay;
  for (let i = 1; i <= n; i++) {
    const k = i / n, x = ax + dx * k, z = az + dz * k, c = clearAt(x, z, y, cars);
    if (c === 0 || (c < want && i < n - 1)) return false;
    const h = M.groundHeight(x, z, y); if (h - y > STEP_UP || y - h > DROP || h < M.waterAt(x, z) - 0.4) return false; y = h;
  }
  return true;
}
const _none = [];
// a cheap version of the same question for every other frame's use: two rays at knee height, a body's width apart
function rayClear(ax, az, ay, bx, bz) {
  const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz) || 1, nx = -dz / d * 0.24, nz = dx / d * 0.24, y = ay + 0.55, by = M.groundHeight(bx, bz, ay) + 0.55;
  return G.col.lineOfSight(ax + nx, y, az + nz, bx + nx, by, bz + nz) && G.col.lineOfSight(ax - nx, y, az - nz, bx - nx, by, bz - nz);
}
function parkedCars(x0, z0, x1, z1) {
  const out = []; for (const v of G.vehicles.list) { if (v.removed || v.speed > 1 || v.x < x0 || v.x > x1 || v.z < z0 || v.z > z1) continue; out.push(v); } return out;
}

// ---------------------------------------------------------------- the search
const N2 = MAXN * MAXN, st = new Uint8Array(N2), gc = new Float32Array(N2), yy = new Float32Array(N2), from = new Int32Array(N2), clr = new Float32Array(N2);
const heapK = new Int32Array(N2 * 2), heapF = new Float32Array(N2 * 2); let hn = 0;
function push(k, f) { let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (heapF[p] <= f) break; heapF[i] = heapF[p]; heapK[i] = heapK[p]; i = p; } heapF[i] = f; heapK[i] = k; }
function pop() {
  const top = heapK[0], f = heapF[--hn], k = heapK[hn]; let i = 0;
  for (;;) { let c = i * 2 + 1; if (c >= hn) break; if (c + 1 < hn && heapF[c + 1] < heapF[c]) c++; if (heapF[c] >= f) break; heapF[i] = heapF[c]; heapK[i] = heapK[c]; i = c; }
  heapF[i] = f; heapK[i] = k; return top;
}
// A generator so that it can be run in slices: yields every few dozen cells, returns { pts: [{x,z}...], ok (reached the
// goal), left (m still to go from its end) } or null when there is no getting any closer than here.
export function* search(ax, az, ay, bx, bz, by, o = {}) {
  const dist = Math.hypot(bx - ax, bz - az), pad = o.pad ?? Math.min(45, Math.max(10, dist * 0.6));
  const x0 = Math.min(ax, bx) - pad, z0 = Math.min(az, bz) - pad, span = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) + pad * 2;
  const cs = Math.max(0.42, span / (MAXN - 2)), W = Math.min(MAXN, Math.ceil(span / cs) + 1);
  if (cs > 1.2) return null; // too far for people on foot
  const cars = parkedCars(x0 - 4, z0 - 4, x0 + span + 4, z0 + span + 4), limit = o.limit || 9000;
  st.fill(0, 0, W * W); hn = 0;
  const ci = (x) => Math.min(W - 1, Math.max(0, Math.round((x - x0) / cs))), at = (i, j) => j * W + i;
  const s = at(ci(ax), ci2(az)), e = at(ci(bx), ci2(bz)), ei = e % W, ej = (e / W) | 0;
  function ci2(z) { return Math.min(W - 1, Math.max(0, Math.round((z - z0) / cs))); }
  const H = (k) => { const dx = Math.abs(k % W - ei), dz = Math.abs(((k / W) | 0) - ej); return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) * 1.15; };
  st[s] = 1; gc[s] = 0; yy[s] = ay; from[s] = -1; clr[s] = R1; push(s, H(s));
  let bk = s, bh = H(s), n = 0, hit = -1;
  while (hn > 0 && n < limit) {
    const k = pop(); if (st[k] === 3) continue; st[k] = 3; n++;
    const h = H(k); if (h < bh) { bh = h; bk = k; }
    if (k === e || h * cs <= (o.tol || 0.5)) { hit = k; break; }
    if (n % 40 === 0) yield n;
    const i = k % W, j = (k / W) | 0, y = yy[k];
    for (let d = 0; d < 8; d++) {
      const a = i + DX[d], b = j + DZ[d]; if (a < 0 || b < 0 || a >= W || b >= W) continue;
      const q = b * W + a; if (st[q] === 3 || st[q] === 2) continue;
      if (d > 3 && (st[j * W + a] === 2 || st[b * W + i] === 2)) continue; // no squeezing past a corner
      const x = x0 + a * cs, z = z0 + b * cs;
      if (st[q] === 0) { const c = clearAt(x, z, y, cars); if (c === 0 && q !== e) { st[q] = 2; continue; } clr[q] = c || 0.3; }
      const gy = M.groundHeight(x, z, y); if (gy - y > STEP_UP || y - gy > DROP) continue; // (from this side)
      if (gy < M.waterAt(x, z) - 0.4) { st[q] = 2; continue; }
      let w = (d > 3 ? 1.414 : 1) * (clr[q] < R1 ? 1 + (R1 - clr[q]) * 3 : 1);
      if (o.civ && M.isRoad(x, z)) w *= 1.8;
      const g = gc[k] + w; if (st[q] === 1 && g >= gc[q] - 1e-4) continue;
      st[q] = 1; gc[q] = g; yy[q] = gy; from[q] = k; push(q, g + H(q));
    }
  }
  const end = hit >= 0 ? hit : bk; if (end === s) return null;
  // cells back to the start, then pulled tight: keep a corner only where the straight line past it is not clear
  const pts = []; for (let k = end; k >= 0; k = from[k]) pts.push({ x: x0 + (k % W) * cs, z: z0 + ((k / W) | 0) * cs, y: yy[k] });
  pts.reverse(); pts[0].x = ax; pts[0].z = az; if (hit >= 0) { pts[pts.length - 1].x = bx; pts[pts.length - 1].z = bz; }
  yield n;
  const out = []; let a = 0;
  while (a < pts.length - 1) {
    let lo = a + 1, far = Math.min(pts.length - 1, a + 60), step = Math.max(1, (far - a) >> 1);
    while (step >= 1) { if (lo + step <= far && clearLine(pts[a].x, pts[a].z, pts[a].y, pts[lo + step].x, pts[lo + step].z, cars, 0.34)) lo += step; else step >>= 1; }
    out.push(pts[lo]); a = lo; yield n;
  }
  return { pts: out, ok: hit >= 0, left: Math.hypot(bx - pts[pts.length - 1].x, bz - pts[pts.length - 1].z), n };
}
export function findPath(ax, az, ay, bx, bz, by, o) { const it = search(ax, az, ay, bx, bz, by, o); let r = it.next(); while (!r.done) r = it.next(); return r.value; }

// ---------------------------------------------------------------- everyone who is going somewhere
const queue = []; let cur = null;
export const PathStats = { asked: 0, found: 0, partial: 0, none: 0, ms: 0, maxMs: 0, cells: 0 };
// run the queued searches, a slice a frame (called by Peds.update)
export function pathTick() {
  const lite = G.quality && G.quality.lite, budget = lite ? 0.8 : 1.6, t0 = performance.now();
  while (performance.now() - t0 < budget) {
    if (!cur) {
      cur = queue.shift(); if (!cur) break;
      const p = cur.p; if (p.dead || p.removed || p.vehicle || cur.r !== p._route) { cur = null; continue; }
      cur.it = search(p.x, p.z, p.y, cur.tx, cur.tz, cur.ty, { civ: p.role === 'civ' && !p.persist, limit: lite ? 4000 : 9000 });
    }
    const s = cur.it.next(); if (!s.done) continue;
    const r = cur.r, v = s.value; r.busy = false; r.at = G.time;
    if (v) { r.pts = v.pts; r.i = 0; r.ok = v.ok; r.left = v.left; PathStats[v.ok ? 'found' : 'partial']++; PathStats.cells += v.n; } else { r.pts = null; r.ok = false; r.left = 1e9; PathStats.none++; }
    cur = null;
  }
  const ms = performance.now() - t0; PathStats.ms += ms; if (ms > PathStats.maxMs) PathStats.maxMs = ms;
}
export function pathReset() { queue.length = 0; cur = null; }

// Where should p head this frame to get to (tx, tz)? Writes the point into out. Returns false when there is no way there
// that anyone could find (the caller may give up, or do something else).
export function route(p, tx, tz, out, dt) {
  out.x = tx; out.z = tz;
  const d = Math.hypot(tx - p.x, tz - p.z); if (d < 1.2 || p._noPath) return true;
  const r = p._route || (p._route = { t: Math.random() * 0.3, clear: true, pts: null, i: 0, gx: 1e9, gz: 1e9, at: -99, busy: false, ok: true, left: 0 });
  const moved = Math.hypot(tx - r.gx, tz - r.gz);
  if (moved > 6) { r.t = 0; r.pts = null; r.ok = true; r.gx = tx; r.gz = tz; } // somewhere else entirely
  r.t -= dt;
  if (r.t <= 0) {
    r.t = 0.35 + Math.random() * 0.15;
    // straight there? (far goals: the first stretch of it. A door that is shut or a long wall shows up as we get near)
    const L = Math.min(1, 32 / d), qx = p.x + (tx - p.x) * L, qz = p.z + (tz - p.z) * L;
    r.clear = rayClear(p.x, p.z, p.y, qx, qz);
    const stale = Math.hypot(tx - r.gx, tz - r.gz) > 1.8 || G.time - r.at > 6 || (r.pts && r.i >= r.pts.length);
    if (r.clear && !(r.jam > 0)) { r.pts = null; r.gx = tx; r.gz = tz; }
    else if (!r.busy && (!r.pts || stale) && G.time - r.at > (r.ok ? 0.8 : 2.5)) {
      r.gx = tx; r.gz = tz; r.busy = true; PathStats.asked++; queue.push({ p, r, tx, tz, ty: p.y });
    }
    if (r.jam > 0) r.jam -= 0.42;
  }
  if (r.pts && (!r.clear || r.jam > 0)) {
    let w = r.pts[r.i];
    while (w && Math.hypot(w.x - p.x, w.z - p.z) < (r.i < r.pts.length - 1 ? 0.55 : 0.4)) w = r.pts[++r.i];
    // cut a corner the moment the next one can be seen
    if (w && r.pts[r.i + 1] && (r.cut = (r.cut || 0) - dt) <= 0) { r.cut = 0.25; const q = r.pts[r.i + 1]; if (Math.hypot(q.x - p.x, q.z - p.z) < 9 && rayClear(p.x, p.z, p.y, q.x, q.z) && clearLine(p.x, p.z, p.y, q.x, q.z, _none, 0.3)) { r.i++; w = q; } }
    if (w) { out.x = w.x; out.z = w.z; }
  }
  return r.ok || r.clear || r.left < 2.5;
}
// something is in the way that the straight line did not show (a prop, a car, a crowd): look for a path for a while
export function jammed(p) { const r = p._route; if (r) { r.jam = 3; r.t = 0; if (r.pts && r.i < r.pts.length) r.at = -99; } }
G.pathing = { findPath, clearLine, stats: PathStats }; // (tests, debugging)
