// Shared math / helper utilities
export const TAU = Math.PI * 2;
export const PI = Math.PI;

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
// frame-rate independent exponential approach
export function damp(a, b, lambda, dt) { return lerp(a, b, 1 - Math.exp(-lambda * dt)); }
export function wrapAngle(a) { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; }
export function angleDiff(a, b) { return wrapAngle(b - a); }
export function dampAngle(a, b, lambda, dt) { return a + angleDiff(a, b) * (1 - Math.exp(-lambda * dt)); }
export function dist2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }
export function distSq2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; }
export function sign(v) { return v < 0 ? -1 : v > 0 ? 1 : 0; }
export function approach(v, target, step) { return v < target ? Math.min(v + step, target) : Math.max(v - step, target); }

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class RNG {
  constructor(seed = 1) { this.f = mulberry32(seed); }
  next() { return this.f(); }
  range(a, b) { return a + (b - a) * this.f(); }
  int(a, b) { return Math.floor(a + (b - a + 1) * this.f()); }
  pick(arr) { return arr[Math.floor(this.f() * arr.length)]; }
  chance(p) { return this.f() < p; }
  sign() { return this.f() < 0.5 ? -1 : 1; }
}

export function hash2(i, j) {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0);
}

export function rand(a = 0, b = 1) { return a + Math.random() * (b - a); }
export function randInt(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); }
export function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
export function chance(p) { return Math.random() < p; }
export function shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }

export function fmtMoney(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
export function fmtTime(sec) { sec = Math.max(0, Math.ceil(sec)); const m = Math.floor(sec / 60), s = sec % 60; return m + ':' + (s < 10 ? '0' : '') + s; }

export function el(tag, cls, html, parent) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
}

// 2D oriented-box overlap (SAT). Boxes: {x,z,hw,hl,yaw} where hl is half-length along forward (sin yaw, cos yaw).
// Returns null or {nx,nz,depth} pushing A out of B.
const _axes = [0, 0, 0, 0, 0, 0, 0, 0];
export function obbOverlap(ax, az, ahw, ahl, ayaw, bx, bz, bhw, bhl, byaw, out) {
  const afx = Math.sin(ayaw), afz = Math.cos(ayaw); // forward
  const arx = afz, arz = -afx; // side
  const bfx = Math.sin(byaw), bfz = Math.cos(byaw);
  const brx = bfz, brz = -bfx;
  _axes[0] = afx; _axes[1] = afz; _axes[2] = arx; _axes[3] = arz; _axes[4] = bfx; _axes[5] = bfz; _axes[6] = brx; _axes[7] = brz;
  const dx = ax - bx, dz = az - bz;
  let best = Infinity, bnx = 0, bnz = 0;
  for (let k = 0; k < 8; k += 2) {
    const nx = _axes[k], nz = _axes[k + 1];
    const ra = ahl * Math.abs(afx * nx + afz * nz) + ahw * Math.abs(arx * nx + arz * nz);
    const rb = bhl * Math.abs(bfx * nx + bfz * nz) + bhw * Math.abs(brx * nx + brz * nz);
    const d = dx * nx + dz * nz;
    const pen = ra + rb - Math.abs(d);
    if (pen <= 0) return null;
    if (pen < best) { best = pen; const s = d < 0 ? -1 : 1; bnx = nx * s; bnz = nz * s; }
  }
  out.nx = bnx; out.nz = bnz; out.depth = best;
  return out;
}

// closest point on OBB to point; returns squared distance, writes to out {x,z}
export function closestOnObb(px, pz, bx, bz, bhw, bhl, byaw, out) {
  const fx = Math.sin(byaw), fz = Math.cos(byaw);
  const rx = fz, rz = -fx;
  const dx = px - bx, dz = pz - bz;
  let lf = dx * fx + dz * fz, lr = dx * rx + dz * rz;
  const inside = Math.abs(lf) <= bhl && Math.abs(lr) <= bhw;
  const cf = clamp(lf, -bhl, bhl), cr = clamp(lr, -bhw, bhw);
  out.x = bx + fx * cf + rx * cr; out.z = bz + fz * cf + rz * cr;
  out.inside = inside; out.lf = lf; out.lr = lr;
  const ex = px - out.x, ez = pz - out.z;
  return ex * ex + ez * ez;
}

// ray vs OBB box in 3D (box vertical extents y0..y1). Returns t or -1
export function rayObb(ox, oy, oz, dx, dy, dz, bx, bz, bhw, bhl, byaw, y0, y1) {
  const fx = Math.sin(byaw), fz = Math.cos(byaw);
  const rx = fz, rz = -fx;
  const px = ox - bx, pz = oz - bz;
  const lo_f = px * fx + pz * fz, lo_r = px * rx + pz * rz;
  const ld_f = dx * fx + dz * fz, ld_r = dx * rx + dz * rz;
  let tmin = 0, tmax = Infinity;
  // forward axis
  if (Math.abs(ld_f) < 1e-8) { if (Math.abs(lo_f) > bhl) return -1; }
  else { let t1 = (-bhl - lo_f) / ld_f, t2 = (bhl - lo_f) / ld_f; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return -1; }
  if (Math.abs(ld_r) < 1e-8) { if (Math.abs(lo_r) > bhw) return -1; }
  else { let t1 = (-bhw - lo_r) / ld_r, t2 = (bhw - lo_r) / ld_r; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return -1; }
  if (Math.abs(dy) < 1e-8) { if (oy < y0 || oy > y1) return -1; }
  else { let t1 = (y0 - oy) / dy, t2 = (y1 - oy) / dy; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return -1; }
  return tmin;
}

// ray vs vertical capsule approximated as cylinder (x,z,r,y0..y1). Returns t or -1
export function rayCylinder(ox, oy, oz, dx, dy, dz, cx, cz, r, y0, y1) {
  const px = ox - cx, pz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return -1;
  const b = 2 * (px * dx + pz * dz);
  const c = px * px + pz * pz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  let t = (-b - sq) / (2 * a);
  if (t < 0) t = (-b + sq) / (2 * a);
  if (t < 0) return -1;
  const y = oy + dy * t;
  if (y < y0 || y > y1) return -1;
  return t;
}
