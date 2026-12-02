// Procedural humanoids. Every person in the city is drawn from a few dozen instanced, sculpted body parts
// (lofted torsos, tapered limbs with overlapping joints, a shaped head with a working face, hair, hats, clothes).
// Animation is procedural: pose targets per state, analytic leg IK for the gaits, gesture / face / look-at overlays.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, lerp, TAU, wrapAngle, smoothstep as sm } from '../util.js';
import { TEX } from '../world/textures.js';

const MAXC = 110;
// pose indices (the first 20 keep their historic meaning)
const HIP = 0, RPITCH = 1, RROLL = 2, SPITCH = 3, SYAW = 4, HYAW = 5, HPITCH = 6,
  LSP = 7, LSR = 8, LEL = 9, RSP = 10, RSR = 11, REL = 12,
  LHP = 13, LHR = 14, LKN = 15, RHP = 16, RHR = 17, RKN = 18, YOFF = 19,
  PYAW = 20, PROLL = 21, SROLL = 22, HROLL = 23, LST = 24, RST = 25, LAN = 26, RAN = 27, LWR = 28, RWR = 29, NPOSE = 30;
// skeleton (metres at height 1)
const TL = 0.54, UARM = 0.30, FARM = 0.27, THIGH = 0.45, SHIN = 0.43, ANKLE = 0.065;

export const SKIN = [0xf0c8a0, 0xe0ac80, 0xc68a5c, 0xa06a40, 0x7a4a2c, 0x5a3620, 0xf4d4b8, 0xd09a6c];
export const HAIR = [0x1a1410, 0x2c1e14, 0x4a3020, 0x6a4a2a, 0xa07a40, 0xd0b070, 0x8a8a8a, 0x101010, 0x5a2a1a];
const SHIRTS = [0xc83a32, 0x2a6a8a, 0x2f8a52, 0xd8a028, 0x7a3a8a, 0xe8e8e8, 0x1c1c22, 0xd86a28, 0x4a5a6a, 0x8a2a4a, 0x3a3a8a, 0xb8b0a0, 0x5a8a8a, 0x9a9a9a, 0x283848];
const PANTS = [0x1c2230, 0x2a3a5a, 0x3a3a3a, 0x5a4a3a, 0x8a7a5a, 0x101014, 0x4a5568, 0x6a6a70];
const SHOES = [0x18181a, 0x3a2a1a, 0xe8e8e8, 0x5a1a1a, 0x2a2a3a];
const EYES = [0x3a2414, 0x3a2414, 0x2a1a10, 0x4a3018, 0x4a6a8a, 0x5a7a5a, 0x6a5a3a, 0x3a5a7a];

// ---- tiny matrix helpers working on Float32Array(16), column-major
function mT(o, a, x, y, z) { if (o !== a) for (let i = 0; i < 12; i++) o[i] = a[i]; o[12] = a[0] * x + a[4] * y + a[8] * z + a[12]; o[13] = a[1] * x + a[5] * y + a[9] * z + a[13]; o[14] = a[2] * x + a[6] * y + a[10] * z + a[14]; o[15] = 1; }
function mRX(o, a, t) { const c = Math.cos(t), s = Math.sin(t); const y0 = a[4], y1 = a[5], y2 = a[6], z0 = a[8], z1 = a[9], z2 = a[10]; o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; o[4] = y0 * c + z0 * s; o[5] = y1 * c + z1 * s; o[6] = y2 * c + z2 * s; o[8] = -y0 * s + z0 * c; o[9] = -y1 * s + z1 * c; o[10] = -y2 * s + z2 * c; o[12] = a[12]; o[13] = a[13]; o[14] = a[14]; o[3] = o[7] = o[11] = 0; o[15] = 1; }
function mRY(o, a, t) { const c = Math.cos(t), s = Math.sin(t); const x0 = a[0], x1 = a[1], x2 = a[2], z0 = a[8], z1 = a[9], z2 = a[10]; o[0] = x0 * c - z0 * s; o[1] = x1 * c - z1 * s; o[2] = x2 * c - z2 * s; o[4] = a[4]; o[5] = a[5]; o[6] = a[6]; o[8] = x0 * s + z0 * c; o[9] = x1 * s + z1 * c; o[10] = x2 * s + z2 * c; o[12] = a[12]; o[13] = a[13]; o[14] = a[14]; o[3] = o[7] = o[11] = 0; o[15] = 1; }
function mRZ(o, a, t) { const c = Math.cos(t), s = Math.sin(t); const x0 = a[0], x1 = a[1], x2 = a[2], y0 = a[4], y1 = a[5], y2 = a[6]; o[0] = x0 * c + y0 * s; o[1] = x1 * c + y1 * s; o[2] = x2 * c + y2 * s; o[4] = -x0 * s + y0 * c; o[5] = -x1 * s + y1 * c; o[6] = -x2 * s + y2 * c; o[8] = a[8]; o[9] = a[9]; o[10] = a[10]; o[12] = a[12]; o[13] = a[13]; o[14] = a[14]; o[3] = o[7] = o[11] = 0; o[15] = 1; }
// write a * T(x,y,z) * S(sx,sy,sz) into an instance buffer
function put(arr, off, a, x, y, z, sx, sy, sz) {
  arr[off] = a[0] * sx; arr[off + 1] = a[1] * sx; arr[off + 2] = a[2] * sx; arr[off + 3] = 0;
  arr[off + 4] = a[4] * sy; arr[off + 5] = a[5] * sy; arr[off + 6] = a[6] * sy; arr[off + 7] = 0;
  arr[off + 8] = a[8] * sz; arr[off + 9] = a[9] * sz; arr[off + 10] = a[10] * sz; arr[off + 11] = 0;
  arr[off + 12] = a[0] * x + a[4] * y + a[8] * z + a[12]; arr[off + 13] = a[1] * x + a[5] * y + a[9] * z + a[13]; arr[off + 14] = a[2] * x + a[6] * y + a[10] * z + a[14]; arr[off + 15] = 1;
}
const A = () => new Float32Array(16);
const mRoot = A(), mPel = A(), mTor = A(), mHead = A(), mJ = A(), mJ2 = A(), mJ3 = A(), mE = A(), mF = A();
const _col = new THREE.Color();
const LIN = new Map();
function lin(hex) { let c = LIN.get(hex); if (!c) { _col.setHex(hex); c = [_col.r, _col.g, _col.b]; const m = Math.max(c[0], c[1], c[2]); if (m > 0.5) { const k = (0.5 + (m - 0.5) * 0.32) / m; c[0] *= k; c[1] *= k; c[2] *= k; } if (LIN.size < 6000) LIN.set(hex, c); } return c; }
// one instance of part r in frame a
function E(r, a, x, y, z, sx, sy, sz, hex, mul = 1) {
  if (r.n >= r.cap) return;
  put(r.m, r.n * 16, a, x, y, z, sx, sy, sz);
  const c = lin(hex), o = r.n * 3; r.c[o] = c[0] * mul; r.c[o + 1] = c[1] * mul; r.c[o + 2] = c[2] * mul; r.n++;
}
function mixHex(a, b, k) { const ar = a >> 16 & 255, ag = a >> 8 & 255, ab = a & 255, br = b >> 16 & 255, bg = b >> 8 & 255, bb = b & 255; return (Math.round(ar + (br - ar) * k) << 16) | (Math.round(ag + (bg - ag) * k) << 8) | Math.round(ab + (bb - ab) * k); }
function mulHex(a, r, g, b) { return (Math.min(255, Math.round((a >> 16 & 255) * r)) << 16) | (Math.min(255, Math.round((a >> 8 & 255) * g)) << 8) | Math.min(255, Math.round((a & 255) * b)); }

// =====================================================================================================
// geometry toolkit: parametric surfaces with baked per-vertex shading
// =====================================================================================================
const _o3 = [0, 0, 0];
function mkGeo(pos, col, idx) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; }
// fn(u, v, out) fills a position and returns a shade multiplier. u wraps (angle), v runs bottom to top.
function surf(nu, nv, fn, wrap = true, capA = true, capB = true) {
  const cols = wrap ? nu : nu + 1, pos = [], col = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) { const s = fn(i / nu, j / nv, _o3); pos.push(_o3[0], _o3[1], _o3[2]); const k = s === undefined ? 1 : s; col.push(k, k, k); }
  const at = (i, j) => j * cols + (wrap ? i % nu : i);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); idx.push(a, c, b, b, c, d); }
  if (wrap) for (const [on, j, top] of [[capA, 0, false], [capB, nv, true]]) {
    if (!on) continue;
    let x = 0, y = 0, z = 0, s = 0; for (let i = 0; i < nu; i++) { const o = at(i, j) * 3; x += pos[o]; y += pos[o + 1]; z += pos[o + 2]; s += col[o]; }
    const ci = pos.length / 3; pos.push(x / nu, y / nu, z / nu); col.push(s / nu, s / nu, s / nu);
    for (let i = 0; i < nu; i++) { const a = at(i, j), b = at(i + 1, j); if (top) idx.push(ci, b, a); else idx.push(ci, a, b); }
  }
  return mkGeo(pos, col, idx);
}
function merge(list) {
  const pos = [], col = [], idx = []; let base = 0;
  for (const g of list) { const p = g.attributes.position.array, c = g.attributes.color.array, ix = g.index.array; for (let i = 0; i < p.length; i++) { pos.push(p[i]); col.push(c[i]); } for (let i = 0; i < ix.length; i++) idx.push(ix[i] + base); base += p.length / 3; }
  return mkGeo(pos, col, idx);
}
// a stack of super-elliptical rings [y, rx, rFront, rBack, cz, cx, n] interpolated smoothly
function profile(rings) {
  const R = rings.map((r) => [r[0], r[1], r[2], r[3] ?? r[2], r[4] || 0, r[5] || 0, r[6] || 2]);
  const N = R.length;
  const cr = (k, t) => { const i = clamp(Math.floor(t), 0, N - 2), f = t - i; const p0 = R[Math.max(0, i - 1)][k], p1 = R[i][k], p2 = R[i + 1][k], p3 = R[Math.min(N - 1, i + 2)][k]; return 0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f); };
  return {
    n: N, y0: R[0][0], y1: R[N - 1][0],
    tOfY(y) { if (y <= R[0][0]) return 0; for (let i = 0; i < N - 1; i++) if (y <= R[i + 1][0]) return i + (y - R[i][0]) / (R[i + 1][0] - R[i][0]); return N - 1; },
    // surface point at ring-parameter t and angle th (0 = +x, PI/2 = front), optionally grown outwards
    at(t, th, o, grow = 0) {
      const i = clamp(Math.floor(t), 0, N - 2), f = t - i, c = Math.cos(th), s = Math.sin(th), e = 2 / cr(6, t);
      const rx = Math.max(0.001, cr(1, t)) + grow, rz = Math.max(0.001, s >= 0 ? cr(2, t) : cr(3, t)) + grow;
      o[0] = cr(5, t) + rx * Math.sign(c) * Math.pow(Math.abs(c), e); o[1] = lerp(R[i][0], R[i + 1][0], f); o[2] = cr(4, t) + rz * Math.sign(s) * Math.pow(Math.abs(s), e); return o;
    },
  };
}
function loft(rings, nu, sub = 2, shade = null) { const P = profile(rings), nv = (P.n - 1) * sub; return surf(nu, nv, (u, v, o) => { P.at(v * (P.n - 1), u * TAU, o); return shade ? shade(o[0], o[1], o[2]) : 1; }); }
function ball(rx, ry, rz, nu = 10, nv = 6, shade = null) { return surf(nu, nv, (u, v, o) => { const a = lerp(-1.42, 1.42, v), c = Math.cos(a), th = u * TAU; o[0] = rx * c * Math.cos(th); o[1] = ry * Math.sin(a); o[2] = rz * c * Math.sin(th); return shade ? shade(o[0], o[1], o[2]) : 1; }); }
function plain(g) { const n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3)); g.deleteAttribute('uv'); return g; }

// ---- body profiles ---------------------------------------------------------------------------------
const TORSO_M = [[-0.075, 0.1, 0.06, 0.07, 0, 0, 2.2], [-0.03, 0.135, 0.078, 0.092, 0, 0, 2.3], [0.05, 0.14, 0.094, 0.095, 0.002, 0, 2.3], [0.14, 0.142, 0.1, 0.096, 0.004, 0, 2.3], [0.24, 0.151, 0.11, 0.102, 0.006, 0, 2.4], [0.33, 0.161, 0.122, 0.108, 0.008, 0, 2.5], [0.405, 0.17, 0.118, 0.113, 0.005, 0, 2.6], [0.455, 0.175, 0.102, 0.108, -0.002, 0, 2.6], [0.482, 0.165, 0.09, 0.104, -0.005, 0, 2.5], [0.503, 0.125, 0.074, 0.09, -0.008, 0, 2.3], [0.522, 0.08, 0.058, 0.072, -0.011, 0, 2.1], [0.54, 0.055, 0.05, 0.06, -0.013, 0, 2], [0.556, 0.04, 0.04, 0.046, -0.014, 0, 2]];
const TORSO_F = [[-0.075, 0.1, 0.06, 0.07, 0, 0, 2.2], [-0.03, 0.135, 0.078, 0.094, 0, 0, 2.2], [0.05, 0.124, 0.086, 0.088, 0.002, 0, 2.2], [0.13, 0.118, 0.086, 0.084, 0.003, 0, 2.2], [0.22, 0.128, 0.094, 0.09, 0.005, 0, 2.3], [0.29, 0.14, 0.118, 0.096, 0.007, 0, 2.5], [0.345, 0.146, 0.128, 0.098, 0.007, 0, 2.5], [0.405, 0.15, 0.108, 0.102, 0.004, 0, 2.5], [0.455, 0.153, 0.09, 0.096, -0.002, 0, 2.5], [0.482, 0.144, 0.08, 0.09, -0.005, 0, 2.4], [0.503, 0.108, 0.066, 0.08, -0.008, 0, 2.2], [0.522, 0.07, 0.052, 0.064, -0.011, 0, 2.1], [0.54, 0.05, 0.046, 0.056, -0.013, 0, 2], [0.556, 0.036, 0.036, 0.042, -0.014, 0, 2]];
const PELVIS = [[-0.17, 0.045, 0.04, 0.045], [-0.14, 0.1, 0.07, 0.085], [-0.09, 0.146, 0.084, 0.108], [-0.03, 0.156, 0.088, 0.112], [0.03, 0.154, 0.098, 0.108], [0.075, 0.15, 0.104, 0.104], [0.092, 0.12, 0.08, 0.08]];
const capDown = (yc, rx, rz, k = 3) => { const out = [[yc - Math.max(rx, rz), 0.003, 0.003]]; for (let i = k; i >= 1; i--) { const a = i / (k + 1) * Math.PI / 2; out.push([yc - Math.max(rx, rz) * Math.sin(a), rx * Math.cos(a), rz * Math.cos(a)]); } return out; };
const UARM_R = [...capDown(-0.3, 0.042, 0.043), [-0.3, 0.042, 0.043], [-0.22, 0.045, 0.047], [-0.12, 0.052, 0.055], [-0.04, 0.058, 0.06], [0, 0.06, 0.062], [0.022, 0.054, 0.056], [0.036, 0.036, 0.038], [0.043, 0.012, 0.012]];
const capUp = (yc, rx, rz, k = 3) => { const out = []; for (let i = 1; i <= k; i++) { const a = i / (k + 1) * Math.PI / 2; out.push([yc + Math.max(rx, rz) * Math.sin(a), rx * Math.cos(a), rz * Math.cos(a)]); } out.push([yc + Math.max(rx, rz), 0.003, 0.003]); return out; };
const FARM_R = [[-0.285, 0.014, 0.012], [-0.27, 0.029, 0.024], [-0.2, 0.034, 0.031], [-0.1, 0.044, 0.042], [-0.05, 0.044, 0.044], [0, 0.042, 0.043], ...capUp(0, 0.042, 0.043)];
const THIGH_R = [...capDown(-0.45, 0.057, 0.058), [-0.45, 0.057, 0.058], [-0.38, 0.06, 0.062], [-0.25, 0.073, 0.077], [-0.12, 0.083, 0.088], [-0.03, 0.087, 0.09], [0.02, 0.07, 0.074], [0.045, 0.04, 0.042], [0.055, 0.012, 0.012]];
const SHIN_R = [[-0.455, 0.022, 0.022], [-0.43, 0.043, 0.046, 0.046], [-0.36, 0.044, 0.045, 0.048], [-0.24, 0.05, 0.047, 0.06], [-0.13, 0.055, 0.05, 0.064], [-0.05, 0.056, 0.055, 0.059], [0, 0.057, 0.058, 0.058], ...capUp(0, 0.057, 0.058)];
const HAND_R = [[-0.178, 0.008, 0.018, 0.018, 0.006], [-0.166, 0.013, 0.034, 0.034, 0.005], [-0.13, 0.016, 0.04, 0.04, 0.005], [-0.09, 0.019, 0.044, 0.042, 0.003], [-0.04, 0.02, 0.04, 0.038, 0], [-0.005, 0.02, 0.03, 0.028, 0], [0.012, 0.014, 0.02, 0.02, 0]].map((r) => [...r, 0, 2.6]);
const FIST_R = [[-0.108, 0.014, 0.03, 0.028, 0.006], [-0.096, 0.025, 0.042, 0.038, 0.006], [-0.06, 0.029, 0.046, 0.04, 0.006], [-0.03, 0.026, 0.04, 0.036, 0.003], [-0.005, 0.021, 0.03, 0.028, 0], [0.012, 0.014, 0.02, 0.02, 0]].map((r) => [...r, 0, 3]);
const HEAD_M = [[-0.13, 0.054, 0.054, 0.056, -0.018, 0, 2], [-0.035, 0.052, 0.053, 0.055, -0.014, 0, 2], [0, 0.052, 0.058, 0.057, -0.01, 0, 2], [0.016, 0.056, 0.088, 0.064, -0.004, 0, 2.2], [0.034, 0.068, 0.101, 0.076, -0.002, 0, 2.5], [0.06, 0.078, 0.104, 0.088, 0, 0, 2.5], [0.095, 0.083, 0.102, 0.097, 0, 0, 2.3], [0.128, 0.083, 0.097, 0.101, 0, 0, 2.2], [0.155, 0.084, 0.103, 0.103, 0, 0, 2.2], [0.19, 0.082, 0.1, 0.103, 0, 0, 2.1], [0.22, 0.071, 0.086, 0.092, -0.002, 0, 2], [0.241, 0.048, 0.056, 0.062, -0.004, 0, 2], [0.251, 0.02, 0.022, 0.026, -0.006, 0, 2]];
const HEAD_F = [[-0.13, 0.044, 0.045, 0.047, -0.018, 0, 2], [-0.035, 0.043, 0.044, 0.047, -0.014, 0, 2], [0, 0.044, 0.051, 0.051, -0.01, 0, 2], [0.016, 0.046, 0.082, 0.06, -0.004, 0, 2.1], [0.034, 0.054, 0.097, 0.074, -0.002, 0, 2.2], [0.06, 0.066, 0.1, 0.086, 0, 0, 2.3], [0.095, 0.077, 0.1, 0.096, 0, 0, 2.2], [0.128, 0.081, 0.096, 0.1, 0, 0, 2.2], [0.155, 0.082, 0.1, 0.102, 0, 0, 2.2], [0.19, 0.08, 0.098, 0.102, 0, 0, 2.1], [0.22, 0.069, 0.084, 0.091, -0.002, 0, 2], [0.241, 0.047, 0.055, 0.061, -0.004, 0, 2], [0.251, 0.02, 0.022, 0.026, -0.006, 0, 2]];
const HC = [0, 0.13, -0.002]; // head centre used to push hair and hats outwards
const EYE_Y = 0.128, EYE_A = 0.35, EYE_R = 0.0955, MOUTH_Y = 0.058;
const PROF = { m: profile(TORSO_M), f: profile(TORSO_F) };
const frontZ = (fem, y) => (fem ? PROF.f : PROF.m).at((fem ? PROF.f : PROF.m).tOfY(y), Math.PI / 2, _o3)[2];

function headGeo(rings, fem) {
  const skull = loft(rings, 20, 2, (x, y, z) => { let s = 0.8 + 0.2 * sm(-0.02, 0.04, y); if (z > 0.055 && y > 0.112 && y < 0.146) s *= 0.93; return s; });
  const k = fem ? 0.82 : 1;
  const nose = loft([[0.078, 0.009 * k, 0.007, 0.008, 0.094], [0.086, 0.0165 * k, 0.019 * k, 0.01, 0.098], [0.098, 0.0135 * k, 0.017 * k, 0.01, 0.097], [0.118, 0.0095, 0.011, 0.008, 0.094], [0.138, 0.0075, 0.006, 0.006, 0.093], [0.148, 0.006, 0.003, 0.004, 0.093]], 8, 1, (x, y) => (y < 0.083 ? 0.72 : 0.97));
  const parts = [skull, nose];
  for (const sg of [1, -1]) { const ear = ball(0.011, 0.03, 0.019, 8, 5, () => 0.92); ear.rotateY(-sg * 0.45); ear.translate(sg * (fem ? 0.081 : 0.084), 0.12, -0.014); parts.push(ear); }
  return merge(parts);
}
// hair / hat shell hugging a head profile. o: { T thickness, front/side/back hairline heights, lift, bump, freq, len, cover, flare, topOpen }
function hairCap(P, o, nu = 20, nv = 9) {
  const yTop = P.y1 - 0.003;
  return surf(nu, nv, (u, v, out) => {
    const th = u * TAU, f = Math.sin(th), cs = Math.cos(th);
    let yh = f > 0 ? lerp(o.side, o.front, sm(0.05, 0.8, f)) : lerp(o.side, o.back, sm(0, 0.75, -f));
    if (o.burn && f > 0 && f < 0.42) yh -= o.burn * sm(0, 0.2, f) * sm(0.42, 0.22, f); // sideburns
    if (o.len != null && f < o.cover) yh = lerp(yh, o.len, sm(o.cover, o.cover - 0.25, f)); // hanging curtain behind the face line
    const top = o.topOpen ? lerp(yh, yTop, o.topOpen) : yTop;
    const y = lerp(yh, top, Math.pow(v, 0.85));
    const hang = y < 0.09; // below the skull the hair hangs from the widest ring
    P.at(P.tOfY(hang ? 0.09 : y), th, out); out[1] = y;
    let t = o.T * sm(0, 0.3, v) + 0.0025;
    if (o.topOpen) t = o.T * sm(0, 0.25, v) * sm(1, 0.55, v) - 0.004 * sm(0.75, 1, v);
    if (hang) t += (o.flare || 0) * (0.09 - y) / 0.1;
    if (o.lift) t += o.lift * Math.max(0, f) * sm(0.3, 0.75, v) * sm(1.02, 0.8, v);
    if (o.back2) t += o.back2 * Math.max(0, -f) * sm(0.1, 0.6, v);
    if (o.bump) t += o.bump * (0.5 + 0.5 * Math.sin(th * o.freq + v * 9) * Math.sin(v * o.freq * 1.4 + th * 3)) * sm(0, 0.2, v);
    if (o.part) t += o.part * sm(0.6, 1, v) * (cs > 0 ? 1 : 0.35);
    const dx = out[0] - HC[0], dy = hang ? 0 : out[1] - HC[1], dz = out[2] - HC[2], d = Math.hypot(dx, dy, dz) || 1;
    out[0] += dx / d * t; out[1] += dy / d * t; out[2] += dz / d * t;
    if (o.peak) { const k = Math.max(0, f) * sm(0.0, 0.5, v) * sm(1, 0.6, v); out[2] += o.peak * k; }
    return (o.shade || 1) * (0.8 + 0.2 * sm(0, 0.5, v)) * (o.bump ? 0.86 + 0.14 * Math.sin(th * o.freq + v * 9) : 1);
  }, true, false, !o.topOpen);
}
// clothing shell following the torso profile. gap: open front (half-width in metres at hem and at collar)
function shell(P, o, nu = 24, nv = 12) {
  const open = o.gap0 != null;
  return surf(nu, nv, (u, v, out) => {
    const y = lerp(o.y0, o.y1, v), yy = Math.max(y, -0.03), t = P.tOfY(yy);
    let th;
    if (open) { P.at(t, Math.PI / 2, out); const rf = Math.max(0.03, out[2]); const a = Math.asin(clamp(lerp(o.gap0, o.gap1, sm(0.25, 1, v)) / rf, 0, 0.92)); th = Math.PI / 2 + a + u * (TAU - 2 * a); } else th = u * TAU;
    const edge = open ? Math.min(u, 1 - u) : 1;
    let grow = o.off + (o.flare || 0) * Math.max(0, 0.1 - y) + (y < -0.03 ? (o.skirt || 0) * (-0.03 - y) : 0);
    if (open && o.lapel) grow += o.lapel * sm(0.09, 0.03, edge) * sm(0, 0.012, edge) * sm(0.2, 0.75, v);
    P.at(t, th, out, grow); out[1] = y;
    return (open && edge < 0.035 ? 0.72 : 1) * (0.9 + 0.1 * sm(o.y0, o.y0 + 0.2, y));
  }, !open, false, false);
}

function buildGeometries() {
  const g = {};
  const PM = profile(TORSO_M), HM = profile(HEAD_M);
  const torsoShade = (x, y) => (Math.abs(x) > 0.12 && y > 0.3 && y < 0.43 ? 0.8 : 0.93 + 0.07 * sm(0, 0.3, y));
  g.torsoM = loft(TORSO_M, 18, 1, torsoShade);
  g.torsoF = loft(TORSO_F, 18, 1, torsoShade);
  g.pelvis = loft(PELVIS, 16, 1, (x, y) => 0.84 + 0.16 * sm(-0.16, -0.02, y));
  g.uarm = loft(UARM_R, 10, 1);
  g.farm = loft(FARM_R, 10, 1);
  g.thigh = loft(THIGH_R, 12, 1);
  g.shin = loft(SHIN_R, 12, 1, (x, y) => 0.92 + 0.08 * sm(-0.43, -0.3, y));
  { // hands: mitt with a thumb
    const thumb = (len, r) => { const t = loft([[-len, r * 0.5, r * 0.5], [-len * 0.85, r * 0.9, r * 0.9], [-len * 0.3, r, r], [0, r * 0.9, r * 0.9], [0.008, r * 0.4, r * 0.4]], 6, 1); return t; };
    const t1 = thumb(0.062, 0.012); t1.rotateX(-0.62); t1.translate(0, -0.03, 0.03);
    g.hand = merge([loft(HAND_R, 10, 1, (x, y) => 0.92 + 0.08 * sm(-0.17, -0.05, y)), t1]);
    const t2 = thumb(0.05, 0.013); t2.rotateX(-1.25); t2.translate(0.004, -0.028, 0.032);
    g.fist = merge([loft(FIST_R, 10, 1), t2]);
  }
  { // shoe, modelled along z: [z, half-width, top, bottom]
    const S = [[-0.074, 0.016, -0.02, -0.06], [-0.064, 0.034, 0.0, -0.065], [-0.025, 0.042, 0.04, -0.065], [0.03, 0.045, 0.034, -0.065], [0.085, 0.049, 0.002, -0.065], [0.145, 0.052, -0.02, -0.065], [0.19, 0.045, -0.03, -0.065], [0.207, 0.022, -0.044, -0.062]];
    const sh = loft(S.map(([z, w, t, b]) => [z, w, (t - b) / 2, (t - b) / 2, -(t + b) / 2, 0, 3.2]), 12, 1, (x, y, z) => (z > 0.046 ? 0.32 : 1));
    sh.rotateX(Math.PI / 2); g.shoe = sh;
  }
  g.headM = headGeo(HEAD_M, false);
  g.headF = headGeo(HEAD_F, true);
  g.headLo = loft(HEAD_M, 12, 1, (x, y) => 0.8 + 0.2 * sm(-0.02, 0.04, y)); // beyond close-up range
  // hair
  g.hShort = hairCap(HM, { T: 0.015, front: 0.188, side: 0.128, back: 0.05, lift: 0.014, burn: 0.02, part: 0.004 });
  g.hSlick = hairCap(HM, { T: 0.011, front: 0.195, side: 0.132, back: 0.03, back2: 0.012 });
  g.hBig = hairCap(HM, { T: 0.034, front: 0.184, side: 0.12, back: 0.045, bump: 0.014, freq: 9, lift: 0.006 }, 22, 10);
  g.hBald = hairCap(HM, { T: 0.012, front: 0.185, side: 0.128, back: 0.05, topOpen: 0.52, burn: 0.02 }, 20, 6);
  g.hLong = hairCap(HM, { T: 0.016, front: 0.19, side: 0.135, back: 0.06, len: -0.085, cover: 0.34, flare: 0.012, part: 0.006, lift: 0.004 }, 22, 12);
  g.hBob = hairCap(HM, { T: 0.019, front: 0.166, side: 0.135, back: 0.06, len: 0.012, cover: 0.46, flare: 0.016, lift: 0.004 }, 22, 10);
  g.hTail = surf(8, 6, (u, v, o) => { const s = 1 - v, th = u * TAU, r = 0.03 * (1 - 0.6 * s) * (0.55 + 0.45 * sm(0, 0.18, s)); o[0] = r * Math.cos(th); o[1] = 0.185 - 0.22 * s; o[2] = -0.112 - 0.05 * Math.sin(s * 2.5) + r * 0.85 * Math.sin(th); return 0.9; });
  g.beard = (() => { // jaw shell from ear to ear
    return surf(14, 5, (u, v, o) => {
      const th = lerp(-0.3, Math.PI + 0.3, u), f = Math.sin(th);
      const top = lerp(0.118, 0.041, sm(0.3, 0.97, f)), y = lerp(0.013, top, v);
      HM.at(HM.tOfY(y), th, o); o[1] = y;
      const t = 0.0075 * sm(0, 0.22, v) * sm(1.0, 0.7, v) + 0.003, dx = o[0], dz = o[2] - HC[2], d = Math.hypot(dx, dz) || 1;
      o[0] += dx / d * t; o[2] += dz / d * t; if (v < 0.2) o[1] -= 0.004 * (1 - v / 0.2);
      return 0.9;
    }, false);
  })();
  // hats
  g.dome = hairCap(HM, { T: 0.02, front: 0.174, side: 0.16, back: 0.138 }, 18, 7);
  g.hood = hairCap(HM, { T: 0.03, front: 0.2, side: 0.16, back: 0.05, len: -0.07, cover: 0.66, flare: 0.03, peak: 0.022, shade: 0.94 }, 20, 10);
  { const face = (flip) => surf(8, 3, (u, v, o) => { const x = lerp(-0.09, 0.09, flip ? 1 - u : u), k = x / 0.09; const zi = 0.1 * Math.sqrt(Math.max(0.05, 1 - k * k * 0.72)); const zo = zi + 0.075 * Math.pow(1 - k * k, 0.55) + 0.006; o[0] = x; o[2] = lerp(zi, zo, v); o[1] = 0.176 - 0.016 * v - 0.012 * k * k - (flip ? 0.007 : 0); return flip ? 0.7 : 1; }, false); g.visor = merge([face(false), face(true)]); }
  // clothes
  g.jacket = shell(PM, { y0: -0.1, y1: 0.522, off: 0.015, gap0: 0.034, gap1: 0.056, flare: 0.21, lapel: 0.012 }, 22, 10);
  g.coat = shell(PM, { y0: -0.43, y1: 0.522, off: 0.019, gap0: 0.03, gap1: 0.056, flare: 0.16, skirt: 0.07, lapel: 0.013 }, 22, 12);
  g.vest = shell(PM, { y0: 0.045, y1: 0.5, off: 0.026 }, 20, 8);
  { const PP = profile(PELVIS); g.hem = surf(16, 3, (u, v, o) => { const y = lerp(-0.056, 0.09, v); PP.at(PP.tOfY(y), u * TAU, o, 0.008 + 0.028 * Math.pow(1 - v, 0.7)); o[1] = y; return 0.88 + 0.1 * v; }, true, false, false); }
  g.skirt = surf(16, 5, (u, v, o) => { const th = u * TAU, y = lerp(-0.34, 0.085, v), k = 0.085 - y; o[0] = (0.147 + k * 0.15) * Math.cos(th); o[1] = y; const s = Math.sin(th); o[2] = (s > 0 ? 0.102 + k * 0.2 : 0.1 + k * 0.24) * s; return 0.84 + 0.16 * v + 0.05 * Math.sin(th * 8); }, true, false, false);
  g.collar = surf(14, 2, (u, v, o) => { const th = Math.PI / 2 + 0.3 + u * (TAU - 0.6), tip = sm(0.16, 0.0, Math.min(u, 1 - u)); const r = lerp(0.106, 0.066, v), y = lerp(0.514 - tip * 0.024, 0.56, v); o[0] = r * Math.cos(th) * 1.05; o[1] = y; o[2] = -0.012 + r * Math.sin(th) * 0.95 + tip * 0.012 * (1 - v); return 0.9 + 0.1 * v; }, false);
  g.tie = surf(2, 6, (u, v, o) => { const y = lerp(0.13, 0.52, v), w = v < 0.12 ? lerp(0.003, 0.03, v / 0.12) : lerp(0.03, 0.017, sm(0.12, 0.95, v)); PM.at(PM.tOfY(y), Math.PI / 2, o, 0.01); const z = o[2]; o[0] = (0.5 - u) * 2 * w; o[1] = y; o[2] = z - Math.abs(u - 0.5) * 0.006; return v > 0.9 ? 0.8 : 1; }, false);
  // generic
  g.sphere = ball(0.5, 0.5, 0.5, 8, 5);
  g.box = plain(new THREE.BoxGeometry(1, 1, 1));
  g.rbox = loft([[-0.5, 0.3, 0.3], [-0.46, 0.45, 0.45], [-0.3, 0.5, 0.5], [0.3, 0.5, 0.5], [0.46, 0.45, 0.45], [0.5, 0.3, 0.3]].map((r) => [...r, r[2], 0, 0, 5]), 12, 1);
  g.cyl = plain(new THREE.CylinderGeometry(0.5, 0.5, 1, 14));
  g.ring = plain(new THREE.TorusGeometry(0.5, 0.06, 5, 14));
  return g;
}

// =====================================================================================================
// looks
// =====================================================================================================
export const WEAPON_SHAPES = {
  none: null,
  pistol: { sx: 0.045, sy: 0.2, sz: 0.11, oy: -0.1, oz: 0.035, col: 0x1a1a1e, two: false, grip: [0.012, -0.03, -0.022] },
  smg: { sx: 0.05, sy: 0.36, sz: 0.14, oy: -0.16, oz: 0.05, col: 0x1e1e22, two: true, grip: [0, -0.27, 0.02] },
  shotgun: { sx: 0.05, sy: 0.82, sz: 0.09, oy: -0.3, oz: 0.03, col: 0x3a2a1c, two: true, grip: [0, -0.34, 0.012] },
  rifle: { sx: 0.05, sy: 0.78, sz: 0.13, oy: -0.28, oz: 0.045, col: 0x18181c, two: true, grip: [0, -0.31, 0.032] },
  bat: { sx: 0.05, sy: 0.8, sz: 0.05, oy: -0.42, oz: 0.0, col: 0x9a7a4a, two: false },
  knife: { sx: 0.02, sy: 0.24, sz: 0.04, oy: -0.14, oz: 0.0, col: 0xb0b4b8, two: false },
  grenade: { sx: 0.07, sy: 0.09, sz: 0.07, oy: -0.05, oz: 0.0, col: 0x2a3a22, two: false },
  bag: { sx: 0.14, sy: 0.3, sz: 0.34, oy: -0.2, oz: 0.0, col: 0x2a2a30, two: false },
  phone: { sx: 0.02, sy: 0.13, sz: 0.07, oy: -0.04, oz: 0.0, col: 0x101014, two: false },
};
// weapon models in the hand frame: the barrel runs along -y (the forearm), +z is up when aiming. [part, x, y, z, sx, sy, sz, colour]
const WEAPON_PARTS = {
  pistol: [['box', 0, -0.15, 0.052, 0.03, 0.19, 0.042, 0x26262c], ['box', 0, -0.075, 0.0, 0.028, 0.05, 0.1, 0x16161a], ['box', 0, -0.235, 0.042, 0.012, 0.012, 0.02, 0x101012]],
  smg: [['box', 0, -0.19, 0.055, 0.044, 0.3, 0.07, 0x222228], ['box', 0, -0.17, -0.05, 0.03, 0.045, 0.15, 0x16161a], ['box', 0, -0.075, 0.0, 0.03, 0.045, 0.09, 0x16161a], ['cyl', 0, -0.39, 0.058, 0.026, 0.1, 0.026, 0x101012], ['box', 0, 0.02, 0.05, 0.028, 0.14, 0.036, 0x1a1a1e]],
  shotgun: [['cyl', 0, -0.42, 0.064, 0.032, 0.6, 0.032, 0x1c1c20], ['box', 0, -0.12, 0.052, 0.04, 0.27, 0.062, 0x26262a], ['rbox', 0, -0.4, 0.034, 0.046, 0.17, 0.046, 0x5a3c22], ['rbox', 0, 0.11, 0.03, 0.036, 0.26, 0.075, 0x5a3c22], ['box', 0, -0.07, 0.0, 0.03, 0.045, 0.08, 0x3a2a1c]],
  rifle: [['box', 0, -0.14, 0.058, 0.044, 0.3, 0.075, 0x1e1e22], ['cyl', 0, -0.47, 0.068, 0.024, 0.36, 0.024, 0x101012], ['rbox', 0, -0.36, 0.062, 0.042, 0.2, 0.052, 0x2a2a2e], ['box', 0, -0.2, -0.045, 0.028, 0.06, 0.15, 0x141416], ['rbox', 0, 0.11, 0.046, 0.034, 0.24, 0.07, 0x1a1a1e], ['box', 0, -0.07, 0.0, 0.03, 0.045, 0.085, 0x141416], ['box', 0, -0.16, 0.104, 0.012, 0.06, 0.02, 0x101012]],
  bat: [['cyl', 0, -0.2, 0.0, 0.032, 0.36, 0.032, 0x8a6a3a], ['cyl', 0, -0.6, 0.0, 0.062, 0.46, 0.062, 0xa8885a], ['sphere', 0, -0.02, 0.0, 0.046, 0.03, 0.046, 0x7a5a2a]],
  knife: [['box', 0, -0.2, 0.0, 0.006, 0.17, 0.03, 0xc0c4c8], ['rbox', 0, -0.065, 0.0, 0.024, 0.1, 0.03, 0x1c1c20]],
  grenade: [['sphere', 0, -0.075, 0.02, 0.07, 0.085, 0.07, 0x2a3a22], ['cyl', 0, -0.075, 0.066, 0.03, 0.03, 0.03, 0x8a8a72]],
  bag: [['rbox', 0, -0.26, 0.0, 0.17, 0.26, 0.4, 0x2a2a30], ['box', 0, -0.1, 0.0, 0.02, 0.1, 0.16, 0x1c1c20]],
  phone: [['rbox', 0.012, -0.075, 0.01, 0.012, 0.14, 0.07, 0x101014]],
};

export function randomLook(kind = 'civ', rng = Math.random) {
  const pk = (a) => a[Math.floor(rng() * a.length)];
  const l = { skin: pk(SKIN), hair: pk(HAIR), shirt: pk(SHIRTS), pants: pk(PANTS), shoes: pk(SHOES), sleeves: rng() < 0.55, shorts: false, hat: 0, bald: rng() < 0.08, female: rng() < 0.48, height: 0.94 + rng() * 0.12, bulk: 0.92 + rng() * 0.2 };
  l.jacket = rng() < 0.3 ? pk([0x1c1c22, 0x3a2a1c, 0x2a3440, 0x5a5a5a, 0x4a1a1a]) : 0;
  if (l.female) { l.height -= 0.06; l.bulk *= 0.9; l.longHair = rng() < 0.7; }
  if (kind === 'beach') { l.sleeves = false; l.shorts = true; l.jacket = 0; l.shirt = pk([0xffd23d, 0x3df0ff, 0xff7a5a, 0xf8f8f8, 0x7dff6a, 0xff3d9e]); l.pants = pk([0x2a6a8a, 0xc83a32, 0x1c1c22, 0xe8e8e8]); }
  else if (kind === 'suit') { l.shirt = pk([0x1c2030, 0x2a2a2e, 0x3a3f4a, 0x141418]); l.pants = l.shirt; l.sleeves = true; l.shoes = 0x101010; l.jacket = l.shirt; l.tie = true; }
  else if (kind === 'poor') { l.shirt = pk([0x5a5a52, 0x6a5a4a, 0x3a4a3a, 0x4a4a5a, 0x7a6a5a, 0x2a2a2a]); l.pants = pk([0x2a2a2e, 0x3a3428, 0x1c2230]); if (rng() < 0.35) l.hat = pk([0x1c1c22, 0x5a1a1a, 0x2a3a5a]); }
  else if (kind === 'worker') { l.shirt = pk([0xd8a028, 0xd86a28, 0x4a5a6a]); l.pants = 0x2a3a5a; l.hat = pk([0xd8c028, 0xe8e8e8, 0xd86a28]); l.sleeves = true; l.female = false; }
  else if (kind === 'cop') { l.shirt = 0x1c2a4a; l.pants = 0x141c2e; l.shoes = 0x101010; l.sleeves = true; l.hat = 0x141c2e; l.jacket = 0; l.female = rng() < 0.25; l.bulk = 1.08; }
  else if (kind === 'swat') { l.shirt = 0x1c222c; l.pants = 0x1c222c; l.shoes = 0x101010; l.sleeves = true; l.hat = 0x14181e; l.jacket = 0x1c222c; l.female = false; l.bulk = 1.18; l.skin = pk(SKIN); l.mask = true; }
  else if (kind === 'hale') { l.shirt = pk([0x101014, 0x2a0a0a, 0x1c1c22]); l.pants = 0x101014; l.jacket = pk([0x101014, 0x4a1010, 0x1c1c22]); l.sleeves = true; l.female = false; l.bulk = 1.1; }
  else if (kind === 'kozak') { l.shirt = pk([0x2a4a3a, 0x3a3a3a, 0x4a4030]); l.pants = pk([0x2a3a5a, 0x1c1c22]); l.jacket = pk([0x3a2a1c, 0x2a3a2a]); l.sleeves = true; l.female = false; l.bulk = 1.14; l.hat = rng() < 0.4 ? 0x1c1c22 : 0; }
  else if (kind === 'medic') { l.shirt = 0xe8e8f0; l.pants = 0x2a4a6a; l.sleeves = false; l.jacket = 0; }
  else if (kind === 'club') { l.shirt = pk([0xff3d9e, 0x3df0ff, 0x101014, 0xf8f8f8, 0xc98bff, 0xffd23d]); l.pants = pk([0x101014, 0x2a2a3a, 0xe8e8e8]); l.sleeves = rng() < 0.3; }
  // ---- silhouette, hair and accessories (all optional fields)
  const f = l.female, r = rng();
  if (l.hair === 0x8a8a8a && rng() < 0.6) l.age = 1;
  l.hairStyle = l.bald ? 'bald' : f ? (l.longHair ? pk(['long', 'long', 'ponytail', 'bob', 'curly']) : pk(['bob', 'short', 'bun', 'afro', 'ponytail'])) : pk(['short', 'short', 'short', 'buzz', 'slick', 'curly', 'afro', l.age ? 'balding' : 'short']);
  if (!f && rng() < 0.42) l.beard = pk(['stubble', 'stubble', 'full', 'goatee', 'moustache']);
  if (rng() < 0.13) l.glasses = rng() < 0.45 ? 'shades' : 'clear';
  l.eyes = pk(EYES);
  if (!f && rng() < 0.18) l.belly = 0.4 + rng() * 0.6;
  if (l.jacket) l.jacketStyle = l.tie ? 'suit' : pk(['jacket', 'jacket', 'hoodie', 'bomber', 'jacket']);
  else if (l.sleeves && rng() < 0.4) l.top = 'shirt';
  if (l.hat) l.hatStyle = rng() < 0.6 ? 'cap' : 'beanie';
  if (kind === 'civ' || kind === 'club' || kind === 'beach') {
    if (f && !l.jacket && r < 0.3) { l.dress = true; l.sleeves = rng() < 0.3; l.shorts = false; }
    else if (f && r < 0.45) { l.skirt = pk([0x1c1c22, 0x2a3a5a, 0x5a1a2a, 0x8a7a5a, 0x3a3a3a]); }
    if (!l.jacket && !l.sleeves && !l.dress && rng() < 0.12) l.top = 'tank';
    if (kind === 'civ' && rng() < 0.14) l.pack = pk([0x2a2a30, 0x4a1a1a, 0x1c2a4a, 0x3a4a2a]);
    if (f && rng() < 0.5) l.lips = pk([0xa83a3a, 0x8a2a3a, 0xc85a5a, 0x7a2a2a]);
  } else if (kind === 'suit') { if (rng() < 0.3) l.glasses = 'clear'; l.watch = 0xc8a850; l.hairStyle = l.bald ? 'bald' : f ? pk(['bob', 'bun', 'ponytail']) : pk(['short', 'slick', 'slick', 'balding']); if (f && rng() < 0.5) { l.skirt = l.pants; } if (rng() < 0.25) l.belly = 0.5; }
  else if (kind === 'poor') { if (l.jacket) l.jacketStyle = pk(['hoodie', 'jacket', 'coat']); if (!f && rng() < 0.6) l.beard = pk(['stubble', 'full', 'full']); if (l.hat) l.hatStyle = 'beanie'; if (l.jacketStyle === 'hoodie' && rng() < 0.35) { l.hood = true; l.hat = 0; } }
  else if (kind === 'worker') { l.hatStyle = 'hardhat'; l.vest = l.shirt === 0x4a5a6a ? 0xd8c028 : 0; l.boots = true; l.top = 'shirt'; l.gloves = rng() < 0.4 ? 0x8a7a4a : 0; }
  else if (kind === 'cop') { l.hatStyle = 'police'; l.badge = true; l.belt = 0x101012; l.duty = true; l.top = 'shirt'; l.tucked = true; l.boots = true; l.hairStyle = l.bald ? 'bald' : f ? pk(['bun', 'ponytail']) : pk(['buzz', 'short']); if (!f && rng() < 0.35) l.beard = 'moustache'; else if (l.beard !== 'stubble') l.beard = 0; if (rng() < 0.35) { l.sleeves = false; } if (rng() < 0.3) l.vest = 0x14161c; if (rng() < 0.2) l.glasses = 'shades'; else l.glasses = 0; l.dress = l.skirt = 0; l.pack = 0; }
  else if (kind === 'swat') { l.hatStyle = 'helmet'; l.vest = 0x2e3640; l.label = 0xc8ccd0; l.jacketStyle = 'jacket'; l.pads = true; l.boots = true; l.gloves = 0x101214; l.goggles = true; l.belt = 0x101012; l.duty = true; l.beard = 0; l.glasses = 0; }
  else if (kind === 'hale') { l.jacketStyle = pk(['jacket', 'bomber', 'suit']); l.hairStyle = l.bald ? 'bald' : pk(['buzz', 'slick', 'short']); if (rng() < 0.4) l.glasses = 'shades'; if (rng() < 0.35) l.chain = 0xd8b040; l.gloves = rng() < 0.25 ? 0x101012 : 0; }
  else if (kind === 'kozak') { l.jacketStyle = pk(['bomber', 'jacket', 'coat']); if (l.hat) l.hatStyle = 'flat'; l.beard = pk(['full', 'stubble', 'moustache', 0]); l.hairStyle = l.bald ? 'bald' : pk(['buzz', 'short', 'balding']); if (rng() < 0.4) l.belly = 0.6; if (rng() < 0.3) l.chain = 0xd8b040; }
  else if (kind === 'medic') { l.top = 'shirt'; l.tucked = true; l.gloves = 0x7ab0d0; l.hairStyle = l.bald ? 'bald' : f ? pk(['bun', 'ponytail', 'bob']) : pk(['short', 'buzz']); }
  return l;
}

// the cast. `G.castLook(id)` hands out copies; ids are lowercase.
const CAST = {
  vincent: { skin: 0xd9a57a, hair: 0x1e1610, shirt: 0x3a3f48, jacket: 0x2a2420, pants: 0x1c2230, shoes: 0x2a1c14, sleeves: true, shorts: false, hat: 0, bald: false, female: false, height: 1.02, bulk: 1.06, hairStyle: 'short', beard: 'stubble', eyes: 0x4a5a4a, jacketStyle: 'jacket' },
  rosa: { skin: 0xc68a5c, hair: 0xa8a6a2, shirt: 0xf0e8d8, jacket: 0xc8463c, pants: 0x4a2a2a, shoes: 0x2a1c14, sleeves: true, female: true, longHair: false, height: 0.93, bulk: 1.08, hat: 0, hairStyle: 'bun', glasses: 'clear', jacketStyle: 'cardigan', apron: 0xf4f0e6, belly: 0.35, age: 1, lips: 0x9a4a42, eyes: 0x3a2414, top: 'shirt' },
  danny: { skin: 0xd9a57a, hair: 0x2c1e14, shirt: 0xd8d4c8, jacket: 0x3a6a4a, pants: 0x2a3a5a, shoes: 0xe8e8e8, sleeves: true, female: false, height: 0.99, bulk: 0.94, hat: 0, hairStyle: 'curly', jacketStyle: 'hoodie', eyes: 0x4a5a4a },
  saint: { skin: 0xe0ac80, hair: 0x1a1410, shirt: 0x101014, jacket: 0xf0ece4, pants: 0xf0ece4, shoes: 0xe8e8e8, sleeves: true, female: false, height: 1.05, bulk: 1.12, hat: 0, tie: false, hairStyle: 'slick', beard: 'goatee', jacketStyle: 'suit', chain: 0xd8b040, watch: 0xd8b040, eyes: 0x5a7a9a, tucked: true, top: 'shirt' },
  jax: { skin: 0x7a4a2c, hair: 0x101010, shirt: 0xd8d0c0, jacket: 0x3a5a78, pants: 0x34506c, shoes: 0x3a2a1a, sleeves: true, female: false, height: 0.98, bulk: 0.97, hat: 0xff8a3d, hatStyle: 'cap', hairStyle: 'buzz', beard: 'full', jacketStyle: 'jacket', gloves: 0, boots: true, eyes: 0x2a1a10 },
  elena: { skin: 0xd09a6c, hair: 0x2c1e14, shirt: 0xf0f0f0, jacket: 0x2a6a7a, pants: 0x1c2230, shoes: 0x18181a, sleeves: true, female: true, longHair: true, height: 0.97, bulk: 0.95, hat: 0, hairStyle: 'ponytail', jacketStyle: 'suit', lips: 0xa84a4a, eyes: 0x3a2414, top: 'shirt', pack: 0 },
  okafor: { skin: 0x5a3620, hair: 0x101010, shirt: 0x24345a, jacket: 0xb89a6a, pants: 0x2a2a2e, shoes: 0x18181a, sleeves: true, female: true, longHair: false, height: 1.0, bulk: 1.0, hat: 0, hairStyle: 'afro', jacketStyle: 'coat', badge: true, belt: 0x18120c, tucked: true, top: 'shirt', lips: 0x6a2a2a, eyes: 0x2a1a10 },
  petrov: { skin: 0xf4d4b8, hair: 0xb8b8b8, shirt: 0x4a4030, jacket: 0x2a3a2a, pants: 0x2a2a2e, shoes: 0x2a1c14, sleeves: true, female: false, height: 1.04, bulk: 1.28, hat: 0x3a3a3a, hatStyle: 'flat', hairStyle: 'balding', beard: 'full', jacketStyle: 'coat', belly: 1, chain: 0xd8b040, age: 1, eyes: 0x5a7a8a },
  lang: { skin: 0xf4d4b8, hair: 0xd8bc7a, shirt: 0x101014, jacket: 0xd8c8a0, pants: 0xd8c8a0, shoes: 0x101010, sleeves: true, female: true, longHair: true, height: 1.03, bulk: 0.94, hat: 0, hairStyle: 'bob', jacketStyle: 'suit', skirt: 0xd8c8a0, lips: 0xb02a32, eyes: 0x5a7a9a, chain: 0xe8e0d0, top: 'shirt' },
  deke: { skin: 0xf0c8a0, hair: 0x2a2018, bald: true, shirt: 0x2a0a0a, jacket: 0x16161a, pants: 0x101014, shoes: 0x101010, sleeves: true, female: false, height: 1.08, bulk: 1.24, hat: 0, hairStyle: 'bald', beard: 'goatee', jacketStyle: 'bomber', glasses: 'shades', gloves: 0x101012, boots: true },
  izzy: { skin: 0xe0ac80, hair: 0x8a5ad0, shirt: 0x26262e, jacket: 0x26262e, pants: 0x4a4e58, shoes: 0xe8e8e8, sleeves: true, female: true, longHair: false, height: 0.93, bulk: 0.88, hat: 0, hairStyle: 'bob', jacketStyle: 'hoodie', glasses: 'clear', eyes: 0x4a6a5a, lips: 0x7a3a5a, pack: 0x3a2a5a },
  aldane: { skin: 0xf0c8a0, hair: 0xc8c8c8, shirt: 0x1c2438, jacket: 0x1c2438, pants: 0x1c2438, shoes: 0x101010, sleeves: true, female: false, height: 1.02, bulk: 1.08, hat: 0, tie: true, tieColor: 0x9a1c22, hairStyle: 'slick', jacketStyle: 'suit', belly: 0.5, age: 1, watch: 0xc8a850, pin: 0xc83a32, eyes: 0x4a6a8a },
  brandt: { skin: 0xe0ac80, hair: 0x9a9a9a, shirt: 0x141c30, jacket: 0x141c30, pants: 0x141c30, shoes: 0x101010, sleeves: true, female: false, height: 1.04, bulk: 1.2, hat: 0, tie: true, tieColor: 0x101014, hairStyle: 'buzz', beard: 'moustache', jacketStyle: 'suit', badge: true, epaulettes: 0xc8a850, belly: 0.6, age: 1, eyes: 0x5a6a7a },
  pruitt: { skin: 0xf0c8a0, hair: 0x6a4a2a, shirt: 0x1c2a4a, jacket: 0, pants: 0x141c2e, shoes: 0x101010, sleeves: false, female: false, height: 1.02, bulk: 1.22, hat: 0x141c2e, hatStyle: 'police', hairStyle: 'short', beard: 'moustache', badge: true, belt: 0x101012, duty: true, tucked: true, top: 'shirt', belly: 0.9, boots: true, glasses: 'shades' },
};
G.castLook = (id) => { const l = CAST[String(id).toLowerCase()]; return l ? { ...l } : undefined; };
// per-look defaults that must stay stable (assigned once, never copied by spreads)
function derive(lk) {
  let d = lk._d;
  if (!d) { d = { seed: Math.random() }; Object.defineProperty(lk, '_d', { value: d, enumerable: false, writable: true }); }
  if (d.skin !== lk.skin || d.hairC !== lk.hair) {
    d.skin = lk.skin; d.hairC = lk.hair; const hair = lk.hair || 0x2a2018;
    d.brow = mixHex(hair, 0x18120c, 0.35); d.stubble = mixHex(mulHex(lk.skin, 0.95, 0.9, 0.86), hair, 0.3); d.lipM = lk.female ? mulHex(lk.skin, 0.84, 0.58, 0.58) : mulHex(lk.skin, 0.84, 0.68, 0.66); d.lid = mulHex(lk.skin, 0.86, 0.8, 0.77); d.buzz = mixHex(lk.skin, hair, 0.72);
    d.skinR = mulHex(lk.skin, 0.95, 0.9, 0.86); const lum = (lk.skin >> 16 & 255) * 0.3 + (lk.skin >> 8 & 255) * 0.59 + (lk.skin & 255) * 0.11; d.eye = EYES[Math.floor(d.seed * (lum < 165 ? 4 : EYES.length))];
    d.hair = lk.bald ? 'bald' : lk.longHair ? (d.seed < 0.6 ? 'long' : 'ponytail') : lk.female ? (d.seed < 0.5 ? 'bob' : 'short') : (d.seed < 0.6 ? 'short' : d.seed < 0.8 ? 'buzz' : 'slick');
    d.tie = [0x7a1c1c, 0x1c2a4a, 0x2a2a2e, 0x5a4a2a, 0x3a1c3a][Math.floor(d.seed * 5)];
  }
  return d;
}

// =====================================================================================================
// animation
// =====================================================================================================
// expression targets: [brow tilt (inner down +), brow raise, smile, lid]
const EXPR = { neutral: [0, 0, 0.08, 1], angry: [0.42, -0.004, -0.55, 0.78], smile: [-0.06, 0.002, 1, 0.8], sad: [-0.36, 0.002, -0.6, 0.82], fear: [-0.25, 0.007, -0.3, 1.25] };
const TALKY = { talk: 1, argue: 1, sitTalk: 1, phone: 1 };
const NO_GEST = { aim: 1, strafe: 1, punch: 1, guard: 1, dead: 1, ragdoll: 1, swim: 1, tread: 1, drive: 1, ride: 1, cower: 1, handsup: 1, tied: 1, carry: 1, jump: 1, fall: 1, crouchAim: 1, sprint: 1 };
// two-bone leg IK in the sagittal plane: ankle at (z forward, y up) relative to the hip joint
function legIK(t, hp, kn, z, y) {
  let d = Math.hypot(z, y); const mx = THIGH + SHIN - 0.004;
  if (d > mx) { z *= mx / d; y *= mx / d; d = mx; } if (d < 0.3) d = 0.3;
  t[hp] = Math.atan2(z, -y) + Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
  t[kn] = Math.PI - Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1));
}
const _leg = [0, 0, 0, 0, 0, 0];
// two-bone arm IK in world space: builds the upper-arm (mU), forearm (mF) and hand (mH) frames so the wrist reaches (tx,ty,tz).
// mTorso columns carry the body scale h; (shx, shy) is the shoulder in torso space, sg the side (+1 left).
function armIK(mTorso, shx, shy, sg, h, tx, ty, tz, mU, mF, mH) {
  const sx = mTorso[0] * shx + mTorso[4] * shy + mTorso[12], sy = mTorso[1] * shx + mTorso[5] * shy + mTorso[13], sz = mTorso[2] * shx + mTorso[6] * shy + mTorso[14];
  let dx = tx - sx, dy = ty - sy, dz = tz - sz; const d = Math.hypot(dx, dy, dz) || 1e-4; dx /= d; dy /= d; dz /= d;
  const L1 = UARM * h, L2 = (FARM + 0.05) * h, dc = clamp(d, Math.abs(L1 - L2) + 0.03 * h, L1 + L2 - 0.012 * h);
  const a = (L1 * L1 - L2 * L2 + dc * dc) / (2 * dc), hh = Math.sqrt(Math.max(1e-6, L1 * L1 - a * a));
  // pole: the elbow hangs down and out
  let px = -0.85 * mTorso[4] + 0.5 * sg * mTorso[0] - 0.15 * mTorso[8], py = -0.85 * mTorso[5] + 0.5 * sg * mTorso[1] - 0.15 * mTorso[9], pz = -0.85 * mTorso[6] + 0.5 * sg * mTorso[2] - 0.15 * mTorso[10];
  const pd = px * dx + py * dy + pz * dz; px -= pd * dx; py -= pd * dy; pz -= pd * dz; const pl = Math.hypot(px, py, pz) || 1e-4; px /= pl; py /= pl; pz /= pl;
  const ex = sx + dx * a + px * hh, ey = sy + dy * a + py * hh, ez = sz + dz * a + pz * hh;
  const wx = sx + dx * dc, wy = sy + dy * dc, wz = sz + dz * dc;
  const ux = (ex - sx) / L1, uy = (ey - sy) / L1, uz = (ez - sz) / L1, fx = (wx - ex) / L2, fy = (wy - ey) / L2, fz = (wz - ez) / L2;
  const fu = fx * ux + fy * uy + fz * uz; let zx = fx - fu * ux, zy = fy - fu * uy, zz = fz - fu * uz; const zl = Math.hypot(zx, zy, zz) || 1e-4; zx /= zl; zy /= zl; zz /= zl;
  // X = Y x Z with Y = -u
  const xx = -(uy * zz - uz * zy), xy = -(uz * zx - ux * zz), xz = -(ux * zy - uy * zx);
  mU[0] = xx * h; mU[1] = xy * h; mU[2] = xz * h; mU[3] = 0; mU[4] = -ux * h; mU[5] = -uy * h; mU[6] = -uz * h; mU[7] = 0; mU[8] = zx * h; mU[9] = zy * h; mU[10] = zz * h; mU[11] = 0; mU[12] = sx; mU[13] = sy; mU[14] = sz; mU[15] = 1;
  // forearm: Y = -f, same X, Z = X x Y
  const gx = xy * -fz - xz * -fy, gy = xz * -fx - xx * -fz, gz = xx * -fy - xy * -fx;
  mF[0] = xx * h; mF[1] = xy * h; mF[2] = xz * h; mF[3] = 0; mF[4] = -fx * h; mF[5] = -fy * h; mF[6] = -fz * h; mF[7] = 0; mF[8] = gx * h; mF[9] = gy * h; mF[10] = gz * h; mF[11] = 0; mF[12] = ex; mF[13] = ey; mF[14] = ez; mF[15] = 1;
  mT(mH, mF, 0, -FARM, 0);
}
const SUPPORT = { aim: 1, strafe: 1, crouchAim: 1, crouch: 1, walk: 1, run: 1, sprint: 1, idle: 1 }, AIMING = { aim: 1, strafe: 1, crouchAim: 1 };
function B(t, w, i, val) { t[i] += (val - t[i]) * w; }

export class Character {
  constructor(look) {
    this.x = 0; this.y = 0; this.z = 0; this.yaw = 0;
    this.look = look || randomLook();
    this.pose = new Float32Array(NPOSE); this.tgt = new Float32Array(NPOSE);
    this.pose[HIP] = this.tgt[HIP] = 0.95;
    this.anim = 'idle'; this.phase = Math.random() * TAU; this.speed = 0; this.actionT = 0; this.aimPitch = 0;
    this.weapon = 'none'; this.visible = true; this.snap = 16; this.recoil = 0; this.punchSide = 1; this.strafe = 0; this.hitT = 0;
    this.deathDir = 1; this.lean = 0; this.talkT = 0; this.variant = Math.random();
    this.shadow = true;
    // face and upper-body overlays, driven from outside
    this.talk = 0; this.expr = 'neutral'; this.lookAt = null; this.gest = '';
    this._mouth = 0; this._blinkT = 1 + Math.random() * 4; this._blink = 0; this._lid = 1; this._bt = 0; this._br = 0; this._smile = 0.08; this._gw = 0; this._gn = ''; this._eyeX = 0; this._ikw = 0;
  }
  setPoseInstant() { this.animate(0.016); this.pose.set(this.tgt); }

  // walk / run / sprint / shuffle: feet follow planted ground contacts, the legs are solved by IK
  _gait(t, dt, mode) {
    const lk = this.look, h = lk.height || 1, fem = !!lk.female;
    let v = this.speed; if (!(v > 0.3)) v = mode === 0 ? 1.45 : mode === 1 ? 4.8 : mode === 2 ? 7 : 2.2;
    v /= h;
    let Ls, ds, zHS, lift, psiMax, Hcap, bob = 0, toeUp = 0.3;
    if (mode === 0) { Ls = clamp(0.5 + 0.15 * v, 0.58, 0.86); ds = 0.62; zHS = 0.29 + 0.02 * v; lift = 0.065; psiMax = 0.7; Hcap = 0.918; }
    else if (mode === 3) { Ls = 0.4; ds = 0.6; zHS = 0.15; lift = 0.07; psiMax = 0.3; Hcap = 0.885; toeUp = 0.1; }
    else { Ls = 1.25 + 0.085 * v; ds = (0.84 + 0.02 * v) / (2 * Ls); zHS = 0.3; lift = mode === 2 ? 0.34 : 0.25; psiMax = 1.0; Hcap = mode === 2 ? 0.865 : 0.875; bob = mode === 2 ? 0.028 : 0.036; toeUp = 0.08; }
    this.phase += dt * TAU * v / (2 * Ls);
    if (this.phase > 1e4) this.phase -= TAU * 1000;
    const uL = ((this.phase / TAU) % 1 + 1) % 1, D = ds * 2 * Ls;
    const dzMax = 0.15 * (1 - Math.cos(psiMax)) + ANKLE * Math.sin(psiMax), yMax = ANKLE * Math.cos(psiMax) + 0.15 * Math.sin(psiMax);
    let H = Hcap;
    for (let i = 0; i < 2; i++) {
      const u = i === 0 ? uL : (uL + 0.5) % 1; let z, y, psi;
      if (u < ds) { // stance: heel strike, flat, then roll over the toe
        const s = u / ds, rise = sm(0.5, 1, s), pp = psiMax * rise * rise;
        z = zHS - D * s + 0.15 * (1 - Math.cos(pp)) + ANKLE * Math.sin(pp); y = ANKLE * Math.cos(pp) + 0.15 * Math.sin(pp);
        psi = pp - toeUp * (1 - sm(0, 0.16, s));
      } else { // swing
        const w = (u - ds) / (1 - ds), e = w * w * (3 - 2 * w);
        z = lerp(zHS - D + dzMax, zHS, bob ? sm(0.05, 0.95, w) : e); y = lerp(yMax, ANKLE, e) + lift * Math.pow(Math.sin(Math.PI * Math.pow(w, bob ? 0.75 : 1)), bob ? 1.2 : 1);
        psi = bob ? lerp(psiMax, -toeUp, sm(0.35, 1, w)) : lerp(psiMax, -toeUp, sm(0, 0.8, w));
      }
      _leg[i * 3] = z; _leg[i * 3 + 1] = y; _leg[i * 3 + 2] = psi;
      if (!bob) H = Math.min(H, y + Math.sqrt(Math.max(0.04, 0.872 * 0.872 - z * z)));
    }
    if (bob) H = Hcap - bob * Math.cos(2 * TAU * (uL - ds / 2));
    t[HIP] = H + 0.005;
    legIK(t, LHP, LKN, _leg[0], _leg[1] - H); legIK(t, RHP, RKN, _leg[3], _leg[4] - H);
    t[LAN] = _leg[2]; t[RAN] = _leg[5];
    const c = Math.cos(TAU * uL), ca = Math.cos(TAU * (uL - 0.04)), run = mode === 1 || mode === 2;
    const ay = mode === 3 ? 0.03 : run ? 0.12 : fem ? 0.1 : 0.07, ash = run ? 0.16 : 0.06;
    t[PYAW] = -ay * c; t[SYAW] = (ash + ay) * c; t[HYAW] = -ash * c * 0.9;
    t[PROLL] = (run ? 0.03 : fem ? 0.07 : 0.045) * Math.cos(TAU * (uL - ds / 2)); t[SROLL] = -t[PROLL] * 0.85;
    t[LHR] = t[RHR] = run ? -0.03 : fem ? -0.05 : -0.02;
    if (mode === 3) return;
    const As = mode === 0 ? 0.2 + 0.12 * v : mode === 1 ? 0.72 : 0.98, e0 = mode === 0 ? 0.16 : 1.38, e1 = mode === 0 ? 0.3 : 0.32;
    t[LSP] = -As * ca + (run ? 0.1 : 0.03); t[RSP] = As * ca + (run ? 0.1 : 0.03);
    t[LEL] = e0 + e1 * (0.5 - 0.5 * ca); t[REL] = e0 + e1 * (0.5 + 0.5 * ca);
    t[LSR] = t[RSR] = run ? 0.12 : 0.08; t[LST] = t[RST] = run ? 0.45 : 0.25;
    t[SPITCH] = mode === 0 ? 0.03 + 0.015 * v : mode === 1 ? 0.17 : 0.3; t[HPITCH] = -t[SPITCH] * 0.6;
    t[RROLL] = -this.lean * (run ? 0.22 : 0.08);
    if (this.weapon !== 'none' && WEAPON_SHAPES[this.weapon] && WEAPON_SHAPES[this.weapon].two) { const b = run ? 0.06 * c : 0.02 * c; t[RSP] = 0.12 + b; t[REL] = 1.2; t[RSR] = 0.05; t[RST] = 0.55; t[LSP] = 0.75 + b; t[LEL] = 1.0; t[LSR] = -0.55; t[LST] = 0; } // low ready across the body
  }

  // planted two-foot stance: hip joint at height H, feet zl / zr ahead of the hips
  _stance(t, H, zl, zr) { t[HIP] = H + 0.005; legIK(t, LHP, LKN, zl, ANKLE - H); legIK(t, RHP, RKN, zr, ANKLE - H); }

  // upper-body gesture blended over the base pose with weight w
  _gesture(t, g, w, tm) {
    const s1 = Math.sin(tm * 3.1), s2 = Math.sin(tm * 2.3 + 1), s3 = Math.sin(tm * 5.3 + 2);
    switch (g) {
      case 'talk': B(t, w, RSP, 0.42 + 0.12 * s1); B(t, w, RSR, 0.1 + 0.08 * s2); B(t, w, RST, 0.55 + 0.25 * s2); B(t, w, REL, 1.3 + 0.22 * s3); B(t, w, LSP, 0.22 + 0.08 * s2); B(t, w, LST, 0.5); B(t, w, LEL, 1.0 + 0.2 * s1); t[HPITCH] += 0.04 * s3 * w; t[HROLL] += 0.04 * s2 * w; break;
      case 'point': B(t, w, RSP, 1.42 + 0.03 * s1); B(t, w, RSR, 0.02); B(t, w, RST, 0.1); B(t, w, REL, 0.12); t[SYAW] += -0.12 * w; t[SPITCH] += 0.05 * w; break;
      case 'shrug': B(t, w, RSP, 0.25); B(t, w, RSR, 0.34); B(t, w, RST, -0.75); B(t, w, REL, 1.35); B(t, w, LSP, 0.25); B(t, w, LSR, 0.34); B(t, w, LST, -0.75); B(t, w, LEL, 1.35); t[HROLL] += 0.14 * w; t[HPITCH] += 0.04 * w; break;
      case 'nod': t[HPITCH] += (0.1 + 0.14 * Math.sin(tm * 7)) * w; break;
      case 'shake': t[HYAW] += 0.3 * Math.sin(tm * 8) * w; break;
      case 'arms': B(t, w, LSP, 0.52); B(t, w, LSR, -0.1); B(t, w, LST, 1.22); B(t, w, LEL, 1.72); B(t, w, RSP, 0.44); B(t, w, RSR, -0.1); B(t, w, RST, 1.16); B(t, w, REL, 1.62); break;
      case 'hips': B(t, w, LSP, -0.22); B(t, w, LSR, 0.5); B(t, w, LST, 1.25); B(t, w, LEL, 1.55); B(t, w, RSP, -0.22); B(t, w, RSR, 0.5); B(t, w, RST, 1.25); B(t, w, REL, 1.55); break;
      case 'think': B(t, w, RSP, 0.8); B(t, w, RSR, -0.08); B(t, w, RST, 0.75); B(t, w, REL, 2.25); B(t, w, LSP, 0.4); B(t, w, LSR, -0.1); B(t, w, LST, 1.25); B(t, w, LEL, 1.55); t[HROLL] += -0.08 * w; t[HPITCH] += 0.08 * w; break;
      case 'wave': B(t, w, RSP, 2.55); B(t, w, RSR, 0.35); B(t, w, RST, 0); B(t, w, REL, 0.55 + 0.4 * Math.sin(tm * 9)); break;
      default: break;
    }
  }

  // weight shifts from foot to foot, the free knee relaxes, the head wanders
  _idle(t, tm, v) {
    const w = Math.sin(tm * 0.33 + v * 6), ws = sm(-0.25, 0.25, w) * 2 - 1;
    t[PROLL] = 0.04 * ws; t[SROLL] = -0.034 * ws; t[PYAW] = 0.03 * ws;
    if (ws > 0) { t[RKN] = 0.03 + 0.2 * ws; t[RHP] = 0.09 * ws; t[RAN] = 0.1 * ws; } else { t[LKN] = 0.03 - 0.2 * ws; t[LHP] = -0.09 * ws; t[LAN] = -0.1 * ws; }
    t[HIP] = 0.95 - 0.006 * Math.abs(ws);
    t[HYAW] = Math.sin(tm * 0.45) * 0.3 * (v > 0.5 ? 1 : 0.35) + Math.sin(tm * 0.17 + 2) * 0.1; t[HPITCH] = 0.03 * Math.sin(tm * 0.27 + 1);
    t[SYAW] = Math.sin(tm * 0.3) * 0.05;
    const br = Math.sin(tm * 1.6) * 0.012; t[LSR] += br; t[RSR] += br;
  }

  animate(dt) {
    const t = this.tgt, a = this.anim, v = this.variant, lk = this.look;
    const tm = G.time + v * 10;
    // defaults: relaxed standing
    t[HIP] = 0.95; t[RPITCH] = 0; t[RROLL] = 0; t[SPITCH] = 0.02 + Math.sin(tm * 1.6) * 0.012; t[SYAW] = 0; t[HYAW] = 0; t[HPITCH] = 0;
    t[LSP] = 0.03; t[LSR] = 0.085; t[LEL] = 0.2; t[RSP] = 0.03; t[RSR] = 0.085; t[REL] = 0.2;
    t[LHP] = 0; t[LHR] = 0.035; t[LKN] = 0.03; t[RHP] = 0; t[RHR] = 0.035; t[RKN] = 0.03; t[YOFF] = 0;
    t[PYAW] = 0; t[PROLL] = 0; t[SROLL] = 0; t[HROLL] = 0; t[LST] = 0.28; t[RST] = 0.28; t[LAN] = 0; t[RAN] = 0; t[LWR] = 0; t[RWR] = 0;
    let snap = 16, mouth = 0;
    this.actionT += dt;
    switch (a) {
      case 'idle': {
        this._idle(t, tm, v);
        const wd = this.weapon !== 'none' && WEAPON_SHAPES[this.weapon];
        if (wd) { if (wd.two) { t[RSP] = 0.12; t[REL] = 1.15; t[RSR] = 0.05; t[RST] = 0.55; t[LSP] = 0.6; t[LEL] = 1.0; t[LSR] = -0.4; t[LST] = 0; } } // armed: low ready, no pockets
        else if (v > 0.84) this._gesture(t, 'arms', 1, tm);
        else if (v > 0.72) { t[LSP] = -0.2; t[LSR] = 0.5; t[LST] = 1.25; t[LEL] = 1.55; } // one hand on the hip
        else if (v > 0.56) { t[LSP] = -0.1; t[LSR] = 0.14; t[LEL] = 0.55; t[LST] = 0.5; t[RSP] = -0.1; t[RSR] = 0.14; t[REL] = 0.55; t[RST] = 0.5; } // hands in pockets
        break;
      }
      case 'walk': this._gait(t, dt, 0); snap = 30; break;
      case 'run': this._gait(t, dt, 1); snap = 34; break;
      case 'sprint': this._gait(t, dt, 2); snap = 36; break;
      case 'strafe': { this._gait(t, dt, 3); this._aimArms(t); snap = 28; break; } // moving while aiming
      case 'aim': { this._aimArms(t); this._stance(t, 0.912, 0.13, -0.14); t[LHR] = 0.09; t[RHR] = 0.09; snap = 22; break; }
      case 'jump': case 'fall': {
        t[LHP] = 0.75; t[LKN] = 1.1; t[RHP] = -0.2; t[RKN] = 0.55; t[LSP] = 1.0; t[RSP] = -0.5; t[LSR] = 0.5; t[RSR] = 0.5; t[LEL] = 0.6; t[REL] = 0.6; t[SPITCH] = 0.14; t[LAN] = 0.5; t[RAN] = 0.7; snap = 14; break;
      }
      case 'punch': {
        const p = clamp(this.actionT / 0.32, 0, 1), k = Math.sin(p * Math.PI);
        const R = this.punchSide > 0;
        t[LSP] = t[RSP] = 0.9; t[LEL] = t[REL] = 2.0; t[LSR] = t[RSR] = -0.1; t[LST] = t[RST] = 0.3;
        if (this.weapon === 'bat' || this.weapon === 'knife') { t[RSP] = 2.4 - k * 2.0; t[REL] = 1.2 - k * 1.0; t[RSR] = 0.2; t[SYAW] = -0.5 + k * 1.0; t[LSP] = 0.5; t[PYAW] = -0.15 + k * 0.3; }
        else if (R) { t[RSP] = 0.9 + k * 0.65; t[REL] = 2.0 - k * 1.9; t[SYAW] = -k * 0.55; t[PYAW] = -k * 0.2; t[RST] = 0; }
        else { t[LSP] = 0.9 + k * 0.65; t[LEL] = 2.0 - k * 1.9; t[SYAW] = k * 0.55; t[PYAW] = k * 0.2; t[LST] = 0; }
        t[SPITCH] = 0.12 + k * 0.12; this._stance(t, 0.895 - k * 0.015, 0.17 + k * 0.05, -0.17); t[RAN] = 0.25 * k; t[LHR] = t[RHR] = 0.07; snap = 30; break;
      }
      case 'guard': { t[LSP] = 0.9; t[LEL] = 2.0; t[LSR] = -0.1; t[RSP] = 0.9; t[REL] = 2.0; t[RSR] = -0.1; this._stance(t, 0.9 + Math.sin(tm * 5) * 0.008, 0.16, -0.15); t[LHR] = t[RHR] = 0.07; t[SPITCH] = 0.12; t[SYAW] = -0.25; t[HYAW] = 0.25; break; }
      case 'stagger': { const k = Math.sin(clamp(this.actionT / 0.45, 0, 1) * Math.PI); t[SPITCH] = -0.38 * k; t[HPITCH] = -0.3 * k; t[LSR] = 0.8 * k; t[RSR] = 0.8 * k; t[LSP] = -0.3 * k; t[RSP] = -0.3 * k; t[LHP] = -0.25 * k; t[RHP] = 0.28 * k; t[RKN] = 0.45 * k; t[LKN] = 0.12 * k; t[SROLL] = (v - 0.5) * 0.4 * k; t[SYAW] = (v - 0.5) * 0.6 * k; t[HIP] = 0.95 - 0.06 * k; snap = 24; break; }
      case 'dead': {
        const d = this.deathDir;
        t[RPITCH] = d > 0 ? -Math.PI / 2 : Math.PI / 2; t[YOFF] = d > 0 ? 0.125 : 0.135; t[HIP] = 0.95;
        t[LSR] = 1.1 + v * 0.4; t[RSR] = 0.7 + v * 0.6; t[LSP] = d > 0 ? -0.2 : 0.3; t[RSP] = d > 0 ? -0.3 : 0.2; t[LEL] = 0.5; t[REL] = 0.2 + v; t[LST] = 0.2; t[RST] = 0.8 * v;
        t[LHR] = 0.2 + v * 0.2; t[RHR] = 0.25; t[LKN] = d > 0 ? 0.1 : 0.45 * v; t[RKN] = d > 0 ? 0.55 * v : 0.15; t[RHP] = d > 0 ? 0.35 * v : 0;
        t[HYAW] = d > 0 ? (v - 0.5) * 1.4 : (v > 0.5 ? 1.2 : -1.2); t[SYAW] = (v - 0.5) * 0.2; t[LAN] = d > 0 ? 0.5 : 1.3; t[RAN] = d > 0 ? 0.6 : 1.3;
        snap = 7.5; break;
      }
      case 'ragdoll': { // airborne tumble
        t[RPITCH] = -1.2 + Math.sin(this.actionT * 9) * 0.6; t[RROLL] = Math.sin(this.actionT * 7) * 0.5; t[YOFF] = 0.3;
        t[LSR] = 1.2; t[RSR] = 1.2; t[LSP] = Math.sin(this.actionT * 11) * 1.2; t[RSP] = Math.cos(this.actionT * 10) * 1.2; t[LHP] = Math.sin(this.actionT * 9) * 0.8; t[RHP] = Math.cos(this.actionT * 8) * 0.8; t[LKN] = 0.8; t[RKN] = 0.5; t[SYAW] = Math.sin(this.actionT * 6) * 0.3; t[HPITCH] = -0.3; snap = 18; break;
      }
      case 'handsup': { const q = Math.sin(tm * 9) * 0.012; t[LSP] = 0.12; t[RSP] = 0.12; t[LSR] = 1.38 + q; t[RSR] = 1.38 - q; t[LEL] = 1.5; t[REL] = 1.5; t[LST] = -1.5; t[RST] = -1.5; t[HPITCH] = 0.08; t[LKN] = 0.12; t[RKN] = 0.12; t[HIP] = 0.94; t[SPITCH] = 0.03 + q * 0.5; break; }
      case 'cower': { t[HIP] = 0.5; t[LHP] = 1.75; t[RHP] = 1.75; t[LKN] = 2.3; t[RKN] = 2.3; t[SPITCH] = 0.75; t[LSP] = 2.5; t[RSP] = 2.5; t[LEL] = 2.2; t[REL] = 2.2; t[LSR] = 0.2; t[RSR] = 0.2; t[LST] = 0; t[RST] = 0; t[HPITCH] = 0.5; t[SPITCH] += Math.sin(tm * 20) * 0.015; t[LAN] = 0.45; t[RAN] = 0.45; break; }
      case 'sit': case 'drive': case 'sitTalk': {
        const dr = a === 'drive';
        t[HIP] = dr ? 0.42 : 0.5; t[LHP] = 1.45; t[RHP] = 1.45; t[LKN] = dr ? 1.0 : 1.08; t[RKN] = dr ? 1.0 : 1.12; t[SPITCH] = dr ? -0.12 : 0.05; t[LHR] = 0.07; t[RHR] = 0.07;
        if (dr) { t[LSP] = 1.05 + this.lean * 0.25; t[RSP] = 1.05 - this.lean * 0.25; t[LEL] = 0.6; t[REL] = 0.6; t[LSR] = -0.12; t[RSR] = -0.12; t[LST] = 0; t[RST] = 0; t[HYAW] = -this.lean * 0.2; }
        else { t[LSP] = 0.42; t[RSP] = 0.42; t[LEL] = 1.05; t[REL] = 1.05; t[LST] = 0.5; t[RST] = 0.5; t[HYAW] = Math.sin(tm * 0.4) * 0.4; t[SPITCH] += Math.sin(tm * 1.5) * 0.01; }
        if (a === 'sitTalk') { this._gesture(t, 'talk', 0.8, tm); t[SPITCH] = 0.14; t[HYAW] *= 0.3; mouth = 1; }
        break;
      }
      case 'ride': { // motorcycle
        t[HIP] = 0.62; t[LHP] = 1.1; t[RHP] = 1.1; t[LKN] = 1.5; t[RKN] = 1.5; t[LHR] = 0.3; t[RHR] = 0.3; t[SPITCH] = 0.5; t[LSP] = 1.05; t[RSP] = 1.05; t[LEL] = 0.35; t[REL] = 0.35; t[LST] = 0; t[RST] = 0; t[HPITCH] = -0.4; t[RROLL] = 0; break;
      }
      case 'dance': {
        const b = tm * (5.2 + v * 1.5), s = Math.sin(b), s2 = Math.sin(b * 0.5 + v * 5);
        t[HIP] = 0.9 + Math.abs(s) * 0.05; t[LKN] = 0.3 + 0.25 * Math.max(0, s); t[RKN] = 0.3 + 0.25 * Math.max(0, -s); t[LHP] = 0.15 * s; t[RHP] = -0.15 * s; t[LHR] = 0.12; t[RHR] = 0.12;
        t[SYAW] = 0.35 * s2; t[RROLL] = 0.06 * s; t[HYAW] = -0.3 * s2; t[PROLL] = 0.09 * s; t[SROLL] = -0.12 * s; t[PYAW] = -0.2 * s2; t[HROLL] = 0.08 * s;
        if (v > 0.5) { t[LSP] = 1.6 + 0.9 * s2; t[RSP] = 1.6 - 0.9 * s2; t[LEL] = 1.0 + 0.4 * s; t[REL] = 1.0 - 0.4 * s; t[LSR] = 0.4; t[RSR] = 0.4; }
        else { t[LSP] = 0.5 + 0.4 * s; t[RSP] = 0.5 - 0.4 * s; t[LEL] = 1.5; t[REL] = 1.5; t[LSR] = 0.2 + 0.2 * s2; t[RSR] = 0.2 - 0.2 * s2; t[LST] = 0.6; t[RST] = 0.6; }
        snap = 14; break;
      }
      case 'talk': {
        this._idle(t, tm, v); this._gesture(t, v > 0.6 ? 'talk' : 'talk', 0.85, tm + v * 3); t[HYAW] *= 0.3;
        if (v > 0.75) { t[LSP] = -0.2; t[LSR] = 0.5; t[LST] = 1.25; t[LEL] = 1.55; }
        mouth = 1; break;
      }
      case 'argue': {
        this._idle(t, tm, v); const ph = Math.floor(tm * 0.45 + v * 4) % 3; this._gesture(t, ph === 0 ? 'point' : ph === 1 ? 'shrug' : 'talk', 0.9, tm * 1.3);
        t[SPITCH] += 0.1 + 0.03 * Math.sin(tm * 4); t[HYAW] *= 0.2; t[HPITCH] += 0.05 * Math.sin(tm * 6); mouth = 1; break;
      }
      case 'phone': { this._idle(t, tm, v); t[RSP] = 0.6; t[REL] = 2.5; t[RSR] = 0.22; t[RST] = 0.25; t[HYAW] = -0.15; t[HROLL] = -0.1; t[HPITCH] = 0.08 + Math.sin(tm * 0.8) * 0.05; mouth = 1; break; }
      case 'lean': { t[SPITCH] = -0.1; t[LHP] = 0.3; t[LKN] = 0.62; t[LAN] = 0.3; this._gesture(t, 'arms', 1, tm); t[HYAW] = Math.sin(tm * 0.35) * 0.5; t[PROLL] = -0.04; break; }
      case 'smoke': { this._idle(t, tm, v); const k = (Math.sin(tm * 0.9) > 0.55) ? 1 : 0; t[RSP] = 0.3 + k * 0.5; t[REL] = 1.0 + k * 1.4; t[RSR] = 0.1; t[RST] = 0.4 + k * 0.4; t[LSP] = -0.1; t[LSR] = 0.14; t[LEL] = 0.55; t[LST] = 0.5; t[HYAW] = Math.sin(tm * 0.3) * 0.3; snap = 6; break; }
      case 'swim': {
        const b = tm * 4.2, s = Math.sin(b), c = Math.cos(b);
        t[RPITCH] = 1.3; t[YOFF] = -0.08; t[LSP] = 2.6 + 0.5 * s; t[RSP] = 2.6 - 0.5 * s; t[LSR] = 0.4 + 0.3 * c; t[RSR] = 0.4 - 0.3 * c; t[LEL] = 0.4; t[REL] = 0.4; t[LST] = 0; t[RST] = 0; t[LHP] = 0.25 * s; t[RHP] = -0.25 * s; t[LKN] = 0.3 + 0.2 * c; t[RKN] = 0.3 - 0.2 * c; t[HPITCH] = -0.9; t[LAN] = 1.0; t[RAN] = 1.0; t[SROLL] = 0.12 * s; snap = 10; break;
      }
      case 'tread': { const b = tm * 3, s = Math.sin(b); t[YOFF] = -1.2; t[LSP] = 0.9 + 0.3 * s; t[RSP] = 0.9 - 0.3 * s; t[LSR] = 0.9; t[RSR] = 0.9; t[LST] = 0; t[RST] = 0; t[LHP] = 0.3 * s; t[RHP] = -0.3 * s; t[LKN] = 0.6; t[RKN] = 0.6; t[LAN] = 0.6; t[RAN] = 0.6; snap = 8; break; }
      case 'carry': { t[LSP] = 0.9; t[RSP] = 0.9; t[LEL] = 1.1; t[REL] = 1.1; t[LSR] = -0.1; t[RSR] = -0.1; t[LST] = 0.3; t[RST] = 0.3; break; }
      case 'wave': { this._idle(t, tm, v); this._gesture(t, 'wave', 1, tm); break; }
      case 'kneel': { t[HIP] = 0.53; legIK(t, LHP, LKN, 0.3, ANKLE - 0.525); t[RHP] = 0.08; t[RKN] = 1.93; t[RAN] = 1.25; t[SPITCH] = 0.25; t[HPITCH] = 0.4; t[LSP] = 0.3; t[RSP] = 0.3; break; }
      case 'crouch': case 'crouchAim': { // behind cover: one knee down, weapon ready
        t[HIP] = 0.52; legIK(t, LHP, LKN, 0.3, ANKLE - 0.515); t[RHP] = 0.1; t[RKN] = 1.93; t[RAN] = 1.25; t[LHR] = 0.12; t[RHR] = 0.06; t[SPITCH] = 0.32; t[HPITCH] = -0.22; t[YOFF] = 0;
        if (a === 'crouchAim') { this._aimArms(t); t[SPITCH] = 0.16; t[HPITCH] = -this.aimPitch * 0.5 - 0.06; }
        else if (this.weapon !== 'none' && WEAPON_SHAPES[this.weapon] && WEAPON_SHAPES[this.weapon].two) { t[RSP] = 0.2; t[REL] = 1.5; t[RSR] = 0.05; t[RST] = 0.6; t[LSP] = 0.7; t[LEL] = 1.05; t[LSR] = -0.55; t[LST] = 0; }
        else { t[RSP] = 0.5; t[REL] = 1.5; t[RST] = 0.3; t[LSP] = 0.5; t[LEL] = 1.3; t[LST] = 0.6; }
        t[HYAW] = a === 'crouch' ? Math.sin(tm * 0.7) * 0.3 : t[HYAW]; snap = 18; break;
      }
      case 'tied': { t[HIP] = 0.5; t[LHP] = 1.45; t[RHP] = 1.45; t[LKN] = 1.1; t[RKN] = 1.1; t[LSP] = -0.5; t[RSP] = -0.5; t[LSR] = -0.2; t[RSR] = -0.2; t[LEL] = 0.6; t[REL] = 0.6; t[LST] = 0.6; t[RST] = 0.6; t[HPITCH] = 0.45 + Math.sin(tm) * 0.05; t[SPITCH] = 0.2; break; }
      default: this._idle(t, tm, v); break;
    }
    // ---- overlays
    const gestOk = !NO_GEST[a];
    const g = gestOk ? (this.gest || '') : '';
    if (g) { if (g !== this._gn && this._gw < 0.15) this._gn = g; if (this._gn === g) this._gw = Math.min(1, this._gw + dt * 4.5); else this._gw = Math.max(0, this._gw - dt * 6); } else this._gw = Math.max(0, this._gw - dt * 4.5);
    if (this._gw > 0.01 && this._gn) { const w = this._gw * this._gw * (3 - 2 * this._gw); this._gesture(t, this._gn, w, tm); }
    let eyeX = 0;
    if (this.lookAt && a !== 'dead' && a !== 'ragdoll') {
      const L = this.lookAt, dx = L.x - this.x, dz = L.z - this.z, d = Math.hypot(dx, dz);
      if (d > 0.05) {
        const rel = clamp(wrapAngle(Math.atan2(dx, dz) - this.yaw) - (t[PYAW] + t[SYAW]), -1.5, 1.5), hy = clamp(rel * 0.82, -1.15, 1.15);
        t[HYAW] = hy; eyeX = clamp(rel - hy, -0.5, 0.5);
        const dy = (L.y ?? this.y + 1.6) - (this.y + (t[HIP] + 0.74) * (lk.height || 1));
        t[HPITCH] = clamp(-Math.atan2(dy, d) * 0.85, -0.55, 0.6) - t[SPITCH] * 0.7;
      }
    }
    this._eyeX += (eyeX - this._eyeX) * (dt > 0 ? 1 - Math.exp(-12 * dt) : 1);
    // hit flinch, recoil
    if (this.hitT > 0) { this.hitT -= dt; const k = Math.max(0, this.hitT / 0.25); t[SPITCH] -= 0.3 * k; t[HPITCH] -= 0.2 * k; t[SYAW] += (v - 0.5) * 0.5 * k; t[HIP] -= 0.02 * k; }
    if (this.recoil > 0) { this.recoil = Math.max(0, this.recoil - dt * 9); t[RSP] += this.recoil * 0.22; t[SPITCH] -= this.recoil * 0.05; t[HPITCH] += this.recoil * 0.03; }
    // ---- face
    const ex = EXPR[this.expr] || EXPR.neutral, kf = dt > 0 ? 1 - Math.exp(-9 * dt) : 1;
    const dead = a === 'dead';
    this._bt += (ex[0] - this._bt) * kf; this._br += (ex[1] - this._br) * kf; this._smile += (ex[2] - this._smile) * kf;
    this._blinkT -= dt; if (this._blinkT <= 0) { this._blink = 0.13; this._blinkT = 2 + Math.random() * 4.5; } if (this._blink > 0) this._blink -= dt;
    const lidT = dead ? 0.06 : this._blink > 0 ? 0.05 : ex[3];
    this._lid += (lidT - this._lid) * (dt > 0 ? 1 - Math.exp(-40 * dt) : 1);
    let talk = this.talk || 0;
    if (mouth || TALKY[a]) { // ambient chatter: phrases with pauses
      const on = Math.sin(tm * 0.6 + v * 20) > -0.25 ? 1 : 0; talk = Math.max(talk, on * (0.25 + 0.75 * Math.abs(Math.sin(tm * 11.3) * Math.sin(tm * 4.1 + v * 7))));
    }
    if (this.expr === 'fear') talk = Math.max(talk, 0.3);
    this._mouth += (clamp(talk, 0, 1) - this._mouth) * (dt > 0 ? 1 - Math.exp(-30 * dt) : 1);
    if (this.talk > 0) this.talk = Math.max(0, this.talk - dt * 5); // the voice system refreshes this every frame while speaking
    if (this._mouth > 0.15 && !g && gestOk && !TALKY[a]) { t[HPITCH] += 0.025 * Math.sin(tm * 6.3); t[HROLL] += 0.02 * Math.sin(tm * 2.9); }
    if (this.poseHook) snap = this.poseHook(t, this.pose, snap) || snap; // gameplay overlays (player roll / vault)
    this.snap = snap;
    const k = dt > 0 ? 1 - Math.exp(-snap * dt) : 1, p = this.pose;
    for (let i = 0; i < NPOSE; i++) p[i] += (t[i] - p[i]) * k;
  }
  _aimArms(t) {
    const ap = this.aimPitch, w = WEAPON_SHAPES[this.weapon];
    if (w && w.two) { t[RSP] = 0.1 + ap; t[REL] = 1.9; t[RWR] = -0.43; t[RSR] = 0.14; t[LSP] = 1.05 + ap * 0.9; t[LEL] = 0.62; t[LSR] = -0.6; t[SYAW] += -0.35; t[HYAW] = 0.3; t[HROLL] = -0.1; } // stock in the shoulder; the support hand is placed by IK
    else { t[RSP] = 1.5 + ap; t[REL] = 0.06; t[RSR] = -0.16; t[LSP] = 1.4 + ap; t[LEL] = 0.5; t[LSR] = -0.62; t[SYAW] += -0.12; t[HYAW] = 0.1; }
    t[LST] = 0; t[RST] = 0; t[SPITCH] = 0.06; t[HPITCH] = -ap * 0.5;
  }
  // world position of the weapon muzzle / right hand (approximate)
  muzzle(out) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), h = this.look.height;
    out.x = this.x + fx * 0.7 - fz * 0.18; out.z = this.z + fz * 0.7 + fx * 0.18; out.y = this.y + 1.42 * h + Math.sin(this.aimPitch) * 0.5;
    return out;
  }
  headY() { return this.y + (this.anim === 'cower' ? 0.9 : 1.62) * this.look.height; }
  // [hero heads] the head's world transform as an Object3D (see the contract at the top of hero.js); updated while drawn
  headNode() { if (!this._headNode) { const o = this._headNode = new THREE.Object3D(); o.name = 'chr-head'; o.matrixAutoUpdate = false; o.userData.frame = -1; if (G.scene) G.scene.add(o); } return this._headNode; }
}
// [hero heads] head node = our scaled head matrix, unscaled to the body's height and moved so the eyes land at (0, 0.085, 0.064)
function headFrame(n, m, hs, fem) {
  const e = n.matrix.elements, k = 1 / hs, dy = fem ? 0.0494 : 0.0532, dz = fem ? 0.0302 : 0.0329;
  for (let i = 0; i < 12; i++) e[i] = m[i] * k;
  e[12] = m[12] + e[4] * dy + e[8] * dz; e[13] = m[13] + e[5] * dy + e[9] * dz; e[14] = m[14] + e[6] * dy + e[10] * dz; e[3] = e[7] = e[11] = 0; e[15] = 1;
  n.matrixWorldNeedsUpdate = true; n.visible = true; n.userData.frame = G.frame;
}

// =====================================================================================================
// the batch
// =====================================================================================================
const FISTY = { punch: 1, guard: 1, run: 1, sprint: 1, drive: 1, ride: 1, carry: 1, cower: 1, tied: 1 };
const NO_BLOB = { drive: 1, ride: 1, swim: 1, tread: 1, sit: 1, sitTalk: 1 };

export class CharBatch {
  constructor(scene) {
    const low = G.quality.level === 0;
    const mk = (o) => (low ? new THREE.MeshLambertMaterial({ vertexColors: true, emissive: o.emissive || 0x0c0c0c }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.roughness, metalness: o.metalness || 0, emissive: o.emissive || 0x0a0a0a, envMapIntensity: o.env ?? 0.6 }));
    this.mats = { cloth: mk({ roughness: 0.86, env: 0.3 }), skin: mk({ roughness: 0.66, emissive: 0x0e0a08, env: 0.3 }), hair: mk({ roughness: 0.5, env: 0.6 }), gloss: mk({ roughness: 0.16, env: 1.2, emissive: 0x080808 }), hard: mk({ roughness: 0.45, metalness: 0.25 }) };
    const geo = buildGeometries(), M = this.mats;
    // [name, material, max instances per character, casts shadow]
    const defs = [
      ['torsoM', M.cloth, 2, 1], ['torsoF', M.cloth, 2, 1], ['pelvis', M.cloth, 1, 1], ['uarm', M.cloth, 4, 1], ['farm', M.cloth, 2, 1], ['thigh', M.cloth, 2, 1], ['shin', M.cloth, 2, 1], ['shoe', M.cloth, 2, 1],
      ['hand', M.skin, 2, 0], ['fist', M.skin, 2, 0], ['headM', M.skin, 1, 1], ['headF', M.skin, 1, 1], ['headLo', M.skin, 1, 1],
      ['hShort', M.hair, 1, 0], ['hSlick', M.hair, 1, 0], ['hBig', M.hair, 1, 1], ['hBald', M.hair, 1, 0], ['hLong', M.hair, 1, 1], ['hBob', M.hair, 1, 1], ['hTail', M.hair, 1, 0], ['beard', M.hair, 1, 0],
      ['dome', M.cloth, 1, 1], ['hood', M.cloth, 1, 1], ['visor', M.cloth, 1, 0],
      ['jacket', M.cloth, 1, 1], ['coat', M.cloth, 1, 1], ['vest', M.cloth, 1, 0], ['skirt', M.cloth, 2, 1], ['hem', M.cloth, 1, 0], ['collar', M.cloth, 2, 0], ['tie', M.cloth, 1, 0],
      ['sphere', M.cloth, 10, 0], ['eye', M.gloss, 5, 0, 'sphere'], ['box', M.hard, 12, 0], ['rbox', M.cloth, 5, 0], ['cyl', M.hard, 6, 0], ['ring', M.hard, 3, 0],
    ];
    this.R = {}; this.recs = [];
    for (const [name, mat, per, shadow, gname] of defs) {
      const cap = Math.min(MAXC * per, name === 'box' || name === 'sphere' ? 700 : MAXC * per);
      const im = new THREE.InstancedMesh(geo[gname || name], mat, cap); im.frustumCulled = false; im.castShadow = !!shadow && G.quality.shadows; im.receiveShadow = false; im.count = 0;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, _col.set(0xffffff)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); scene.add(im);
      const r = { im, m: im.instanceMatrix.array, c: im.instanceColor.array, n: 0, cap }; this.R[name] = r; this.recs.push(r);
    }
    // soft contact shadows when the sun casts none (low quality)
    this.blobs = null;
    if (!G.quality.shadows && TEX.blob) {
      const bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
      this.blobs = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ map: TEX.blob, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MAXC);
      this.blobs.count = 0; this.blobs.frustumCulled = false; this.blobs.renderOrder = 1; scene.add(this.blobs);
    }
    this.list = [];
    this.drawn = 0;
  }
  add(c) { if (!this.list.includes(c)) this.list.push(c); return c; }
  remove(c) { const i = this.list.indexOf(c); if (i >= 0) this.list.splice(i, 1); }

  update(dt, cam) {
    const R = this.R, recs = this.recs;
    for (let i = 0; i < recs.length; i++) recs[i].n = 0;
    const cx = cam.position.x, cz = cam.position.z, lowQ = G.quality.level === 0, far2 = lowQ ? 85 * 85 : 130 * 130;
    // tighter face LODs when the lens is wide, looser in cutscene close-ups
    const zoom = cam.fov ? clamp(50 / cam.fov, 0.7, 2.2) : 1, near2 = (lowQ ? 11 : 15) * zoom, nearSq = near2 * near2, mid2 = (lowQ ? 28 : 42) * zoom, midSq = mid2 * mid2, handSq = (lowQ ? 50 * 50 : 75 * 75) * zoom * zoom;
    const blobs = this.blobs, BM = blobs ? blobs.instanceMatrix.array : null; let bn = 0;
    let drawn = 0; const kik = dt > 0 ? 1 - Math.exp(-14 * dt) : 1;
    for (let ci = 0; ci < this.list.length; ci++) {
      const c = this.list[ci];
      if (!c.visible) continue;
      const dx = c.x - cx, dz = c.z - cz, d2 = dx * dx + dz * dz;
      if (d2 > far2 || drawn >= MAXC) continue;
      if (c.isPlayer && !c._cast) { c._cast = true; const V = CAST.vincent, l = c.look; for (const k of ['hairStyle', 'beard', 'eyes', 'jacketStyle']) if (l[k] === undefined) l[k] = V[k]; }
      c.animate(dt);
      drawn++;
      const p = c.pose, lk = c.look, D = derive(lk), fem = !!lk.female, h = lk.height || 1, bulk = lk.bulk || 1;
      const near = d2 < nearSq, mid = d2 < midSq;
      const bw = bulk * (fem ? 0.96 : 1), dzs = 0.8 + 0.2 * bulk, lt = (0.6 + 0.4 * bulk) * (fem ? 0.9 : 1);
      const skin = lk.mask ? 0x15181c : D.skinR, an = c.anim;
      // ---- root (feet on the ground), pelvis, torso
      const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
      mRoot[0] = cy * h; mRoot[1] = 0; mRoot[2] = -sy * h; mRoot[3] = 0; mRoot[4] = 0; mRoot[5] = h; mRoot[6] = 0; mRoot[7] = 0; mRoot[8] = sy * h; mRoot[9] = 0; mRoot[10] = cy * h; mRoot[11] = 0;
      mRoot[12] = c.x; mRoot[13] = c.y + p[YOFF]; mRoot[14] = c.z; mRoot[15] = 1;
      if (p[RPITCH] !== 0) mRX(mRoot, mRoot, p[RPITCH]);
      if (p[RROLL] !== 0) mRZ(mRoot, mRoot, p[RROLL]);
      mT(mPel, mRoot, 0, p[HIP] + 0.025, 0); mRY(mPel, mPel, p[PYAW]); mRZ(mPel, mPel, p[PROLL]);
      mRY(mTor, mPel, p[SYAW]); mRX(mTor, mTor, p[SPITCH]); mRZ(mTor, mTor, p[SROLL]);
      const shW = (fem ? 0.16 : 0.185) * bw;
      const jk = lk.jacket || 0, jst = jk ? (lk.jacketStyle || (lk.tie ? 'suit' : 'jacket')) : '';
      const closed = jst === 'hoodie' || jst === 'sweater';
      const shirt = lk.tie && jk && lk.shirt === jk ? 0xe8e8ea : lk.shirt;
      const dress = !!lk.dress, skirtHex = dress ? shirt : (lk.skirt || 0);
      const bareLegs = !!lk.shorts || !!skirtHex;
      const TORSO = fem ? R.torsoF : R.torsoM;
      const topHex = closed ? jk : shirt;
      E(TORSO, mTor, 0, 0, 0, bw * (closed ? 1.07 : 1), 1, dzs * (closed ? 1.09 : 1), topHex);
      if (jk && !closed) {
        const fs = fem ? 0.885 : 1;
        if (jst === 'coat') E(R.coat, mTor, 0, 0, 0, bw * fs, 1, dzs * (fem ? 1.0 : 1), jk);
        else E(R.jacket, mTor, 0, 0, 0, bw * fs, 1, dzs, jk, jst === 'bomber' ? 0.92 : 1);
        if (jst === 'bomber') E(R.cyl, mTor, 0, -0.06, 0.002, 0.335 * bw * fs, 0.05, 0.25 * dzs, jk, 0.7); // ribbed hem
        if (mid && jst !== 'cardigan') E(R.collar, mTor, 0, 0.005, 0, 1.07 * (fem ? 0.9 : 1), 1, 1.07, jk, 0.92);
      }
      if (lk.vest) { E(R.vest, mTor, 0, 0, 0, bw * (fem ? 0.9 : 1), 1, dzs * 1.02, lk.vest); if (lk.label && mid) { E(R.box, mTor, 0, 0.38, frontZ(fem, 0.38) * dzs * 1.02 + 0.027, 0.13, 0.034, 0.006, lk.label); E(R.box, mTor, 0, 0.38, -0.142 * dzs, 0.17, 0.04, 0.006, lk.label); } }
      if (lk.belly) { const b = lk.belly, open = jk && !closed; if (open) E(R.sphere, mTor, 0, 0.115, 0.026 + 0.032 * b, 0.325 * bw, 0.35, (0.16 + 0.05 * b) * dzs, jk, 0.97); else E(R.sphere, mTor, 0, 0.12, 0.018 + 0.032 * b, 0.3 * bw, 0.34, (0.16 + 0.05 * b) * dzs, topHex, 0.95); }
      if (mid) {
        if (!closed && (lk.top === 'shirt' || lk.tie || jst === 'suit') && !lk.mask) E(R.collar, mTor, 0, 0.0, 0, fem ? 0.86 : 0.96, 1, 0.96, shirt, 1.06);
        if (closed) E(R.collar, mTor, 0, -0.28, -0.03, 1.2, 1.55, 1.45, jk, 0.88); // hood resting on the shoulders
        if (lk.tie) E(R.tie, mTor, 0, 0, 0, 1, 1, dzs, lk.tieColor || D.tie);
        if (lk.badge) E(R.box, mTor, 0.085 * bw, 0.37, 0.118 * dzs + (jk ? 0.018 : 0) + (lk.vest ? 0.028 : 0), 0.03, 0.036, 0.008, 0xd8b040);
        if (lk.pin) E(R.box, mTor, 0.1 * bw, 0.4, 0.13 * dzs, 0.014, 0.014, 0.008, lk.pin);
        if (lk.epaulettes) { E(R.box, mTor, shW * 0.82, 0.488, -0.005, 0.085, 0.012, 0.05, lk.epaulettes); E(R.box, mTor, -shW * 0.82, 0.488, -0.005, 0.085, 0.012, 0.05, lk.epaulettes); }
        if (lk.chain) { mT(mE, mTor, 0, 0.497, 0.004); mRX(mE, mE, 1.98); E(R.ring, mE, 0, 0, 0, 0.17 * (fem ? 0.9 : 1), 0.2, 0.2, lk.chain); }
        if (lk.pack) { E(R.rbox, mTor, 0, 0.27, -0.185 * dzs, 0.27 * bw, 0.36, 0.15, lk.pack); E(R.box, mTor, 0.11 * bw, 0.36, 0.01, 0.035, 0.3, 0.26 * dzs + 0.04, lk.pack, 0.8); E(R.box, mTor, -0.11 * bw, 0.36, 0.01, 0.035, 0.3, 0.26 * dzs + 0.04, lk.pack, 0.8); }
        if (lk.apron) { E(R.rbox, mTor, 0, 0.27, 0.118 * dzs + (jk ? 0.004 : 0), 0.15 * bw, 0.2, 0.018, lk.apron); E(R.skirt, mPel, 0, 0.012, 0.012, 1.03 * bw, 0.62, 1.02 * dzs, lk.apron); }
        if (near && !lk.mask) {
          if (closed) { const z = frontZ(fem, 0.1) * dzs * 1.09; E(R.rbox, mTor, 0, 0.1, z + 0.003, 0.2 * bw, 0.1, 0.022, jk, 0.9); E(R.box, mTor, 0.03, 0.435, frontZ(fem, 0.435) * dzs * 1.09 + 0.008, 0.006, 0.1, 0.006, 0xd4d0c8); E(R.box, mTor, -0.03, 0.44, frontZ(fem, 0.44) * dzs * 1.09 + 0.008, 0.006, 0.09, 0.006, 0xd4d0c8); }
          else if (!jk && lk.top === 'shirt') { E(R.tie, mTor, 0, 0, -0.005, 0.3, 1, dzs, shirt, 0.88); for (let i = 0; i < 4; i++) { const y = 0.2 + i * 0.085; E(R.sphere, mTor, 0, y, frontZ(fem, y) * dzs + 0.006, 0.011, 0.011, 0.008, shirt, 0.55); } }
          else if (jst === 'suit') { for (let i = 0; i < 2; i++) { const y = 0.1 + i * 0.075; E(R.sphere, mTor, -0.026, y, frontZ(fem, y) * dzs + 0.017 + (0.1 - y > 0 ? (0.1 - y) * 0.2 : 0), 0.015, 0.015, 0.01, jk, 0.5); } }
        }
      }
      // ---- pelvis, belt, skirt
      E(R.pelvis, mPel, 0, 0, 0, bw * (fem ? 1.05 : 1), 1, dzs * (fem ? 1.04 : 1), skirtHex || lk.pants);
      if (skirtHex) E(R.skirt, mPel, 0, 0, 0, bw * 1.02, (lk.skirtLen || (dress ? 1.0 : 0.92)), (1 + clamp(Math.abs(p[LHP] - p[RHP]) * 0.32, 0, 0.5)) * dzs, skirtHex);
      const tucked = lk.tucked ?? (!!lk.tie || !!lk.belt || jst === 'suit');
      if (!skirtHex) {
        if (tucked || lk.belt) { if (mid) { E(R.cyl, mPel, 0, 0.066, 0.002, 0.302 * bw * (fem ? 1.03 : 1), 0.034, 0.212 * dzs, lk.belt || 0x1a1410); E(R.box, mPel, 0, 0.066, 0.104 * dzs, 0.032, 0.028, 0.012, 0xb0a070); } }
        else if (!jk || closed) E(R.hem, mPel, 0, 0, 0, bw * (fem ? 1.05 : 1) * (closed ? 1.04 : 1), 1, dzs * (fem ? 1.04 : 1) * (closed ? 1.05 : 1), topHex, 0.97); // untucked hem (an open jacket hides it)
        if (near && jst !== 'suit' && jst !== 'coat') { E(R.rbox, mPel, 0.066 * bw, -0.04, -0.108 * dzs * (fem ? 1.04 : 1), 0.07, 0.07, 0.008, lk.pants, 0.74); E(R.rbox, mPel, -0.066 * bw, -0.04, -0.108 * dzs * (fem ? 1.04 : 1), 0.07, 0.07, 0.008, lk.pants, 0.74); }
        if (lk.duty && mid) { E(R.rbox, mPel, -0.158 * bw, 0.0, 0.02, 0.045, 0.13, 0.085, 0x101012); E(R.rbox, mPel, 0.15 * bw, 0.04, 0.05, 0.04, 0.07, 0.06, 0x101012); E(R.rbox, mPel, 0.09 * bw, 0.045, -0.105 * dzs, 0.06, 0.07, 0.04, 0x101012); }
      }
      // ---- head
      mT(mHead, mTor, 0, TL + 0.056, 0); mRY(mHead, mHead, p[HYAW]); mRX(mHead, mHead, p[HPITCH]); if (p[HROLL] !== 0) mRZ(mHead, mHead, p[HROLL]);
      const hs = fem ? 1.05 : 1.08; for (let i = 0; i < 12; i++) mHead[i] *= hs;
      // [hero heads] publish the head frame (contract in hero.js) and fold our head away while a hero head replaces it
      if (c._headNode) headFrame(c._headNode, mHead, hs, fem);
      if (!c.hideHead) { // eslint-disable-line no-lone-blocks -- [hero heads] head, hair, hats and face below
      if (near) E(fem ? R.headF : R.headM, mHead, 0, 0, 0, 1, 1, 1, skin); else E(R.headLo, mHead, 0, 0, 0, fem ? 0.96 : 1, 1, fem ? 0.98 : 1, skin);
      const hair = lk.hair || 0x2a2018, hatHex = lk.hat || 0, hst = lk.hairStyle || D.hair, hat = hatHex ? (lk.hatStyle || 'cap') : '';
      // hair (under a hat only the sides and back show)
      if (!lk.mask && hst !== 'bald' && !lk.bald && !lk.hood) {
        if (hat && hst !== 'long' && hst !== 'bob' && hst !== 'ponytail') { if (hst !== 'buzz') E(R.hBald, mHead, 0, 0, 0, 1, 1, 1, hair); else E(R.hBald, mHead, 0, 0.004, 0, 0.975, 0.975, 0.975, D.buzz); }
        else switch (hst) {
          case 'buzz': E(R.hShort, mHead, 0, 0.005, 0, 0.962, 0.962, 0.962, D.buzz); break;
          case 'slick': E(R.hSlick, mHead, 0, 0, 0, 1, 1, 1, hair); break;
          case 'curly': E(R.hBig, mHead, 0, 0.012, 0, 0.9, 0.92, 0.9, hair); break;
          case 'afro': E(R.hBig, mHead, 0, -0.012, 0, 1.08, 1.1, 1.08, hair); break;
          case 'long': E(R.hLong, mHead, 0, 0, 0, 1, 1, 1, hair); break;
          case 'bob': E(R.hBob, mHead, 0, 0, 0, 1, 1, 1, hair); break;
          case 'ponytail': E(R.hSlick, mHead, 0, 0, 0, 1, 1, 1, hair); E(R.hTail, mHead, 0, 0, 0, 1, 1, 1, hair); break;
          case 'bun': E(R.hSlick, mHead, 0, 0, 0, 1, 1, 1, hair); E(R.sphere, mHead, 0, 0.215, -0.085, 0.085, 0.08, 0.085, hair, 0.92); break;
          case 'balding': E(R.hBald, mHead, 0, 0, 0, 1, 1, 1, hair); break;
          case 'mohawk': E(R.hBald, mHead, 0, 0.004, 0, 0.975, 0.975, 0.975, D.buzz); E(R.rbox, mHead, 0, 0.245, -0.01, 0.03, 0.06, 0.2, hair); break;
          default: E(R.hShort, mHead, 0, 0, 0, 1, 1, 1, hair); break;
        }
      }
      if (lk.hood) E(R.hood, mHead, 0, 0, 0, 1, 1, 1, jk || lk.shirt, 0.95);
      else if (hat) {
        if (hat === 'beanie') E(R.dome, mHead, 0, -0.014, -0.002, 1.035, 1.04, 1.035, hatHex);
        else if (hat === 'hardhat') { E(R.dome, mHead, 0, -0.008, 0, 1.07, 1.06, 1.07, hatHex); E(R.cyl, mHead, 0, 0.176, 0.008, 0.25, 0.012, 0.3, hatHex, 0.9); E(R.rbox, mHead, 0, 0.268, -0.005, 0.03, 0.02, 0.2, hatHex, 0.9); }
        else if (hat === 'police') { E(R.cyl, mHead, 0, 0.186, -0.002, 0.196, 0.036, 0.226, 0x0c0e14); mRX(mE, mHead, -0.1); E(R.cyl, mE, 0, 0.226, 0.014, 0.236, 0.05, 0.262, hatHex); E(R.visor, mHead, 0, -0.004, -0.004, 0.9, 1, 0.78, 0x0a0a0c); if (mid) E(R.box, mHead, 0, 0.2, 0.108, 0.026, 0.03, 0.008, 0xd8b040); }
        else if (hat === 'helmet') { E(R.dome, mHead, 0, -0.03, -0.004, 1.1, 1.12, 1.1, hatHex); if (mid) { E(R.rbox, mHead, 0.094, 0.11, -0.012, 0.03, 0.09, 0.08, hatHex); E(R.rbox, mHead, -0.094, 0.11, -0.012, 0.03, 0.09, 0.08, hatHex); } }
        else if (hat === 'flat') { E(R.dome, mHead, 0, 0.022, 0.004, 1.06, 0.88, 1.09, hatHex); E(R.visor, mHead, 0, -0.004, 0.0, 0.92, 1, 0.66, hatHex, 0.85); }
        else { E(R.dome, mHead, 0, 0, 0, 1, 1, 1, hatHex); E(R.visor, mHead, 0, 0, 0, 1, 1, 1, hatHex, 0.82); }
      }
      // ---- face
      if (mid && !lk.mask) {
        const lid = clamp(c._lid, 0.05, 1.3), open = Math.min(1, lid);
        for (let s = 0; s < 2; s++) {
          const sg = s === 0 ? 1 : -1;
          mRY(mE, mHead, sg * EYE_A);
          if (near) {
            E(R.eye, mE, 0, EYE_Y, EYE_R - 0.004, 0.031, 0.02 * (0.25 + 0.75 * open), 0.014, 0xd2cec6);
            E(R.eye, mE, c._eyeX * 0.016 - sg * 0.001, EYE_Y - 0.0005, EYE_R + 0.0012, 0.018, 0.0178 * open, 0.008, lk.eyes || D.eye, 0.8);
            E(R.sphere, mE, 0, EYE_Y + 0.0105 - (1 - open) * 0.008, EYE_R - 0.0025, 0.037, 0.011 + (1 - open) * 0.016, 0.019, D.lid);
          } else E(R.sphere, mE, 0, EYE_Y, EYE_R - 0.0015, 0.024, 0.014 * open + 0.003, 0.009, 0x1a1410);
          mT(mF, mE, 0, EYE_Y + 0.021 + c._br + (lid > 1 ? 0.004 : 0), EYE_R + 0.004); mRZ(mF, mF, sg * (c._bt + 0.06));
          E(R.sphere, mF, 0, 0, 0, 0.042, fem ? 0.007 : 0.011, 0.014, D.brow);
        }
        const MOUTH_Z = fem ? 0.1005 : 0.1045, mo = c._mouth, smile = c._smile, lipHex = lk.lips || D.lipM, wd = 1 + 0.16 * Math.max(0, smile) - 0.1 * mo;
        if (near) {
          for (let s = 0; s < 2; s++) {
            const sg = s === 0 ? 1 : -1;
            mT(mF, mHead, sg * 0.0105 * wd, MOUTH_Y + 0.0038 + mo * 0.002, MOUTH_Z + 0.001); mRY(mF, mF, sg * 0.3); mRZ(mF, mF, sg * smile * 0.13);
            E(R.sphere, mF, 0, 0, 0, 0.03 * wd, fem ? 0.0078 : 0.0066, 0.013, lipHex);
            mT(mF, mHead, sg * 0.01 * wd, MOUTH_Y - 0.0036 - mo * 0.014, MOUTH_Z); mRY(mF, mF, sg * 0.3); mRZ(mF, mF, sg * smile * 0.18);
            E(R.sphere, mF, 0, 0, 0, 0.028 * wd, fem ? 0.0092 : 0.0078, 0.0135, lipHex, 1.06);
          }
          E(R.sphere, mHead, 0, MOUTH_Y - mo * 0.006, MOUTH_Z - 0.002, 0.038 * wd, 0.002 + mo * 0.026, 0.012, 0x2a0e0c);
          if (mo > 0.18 || smile > 0.55) E(R.box, mHead, 0, MOUTH_Y + 0.0015, MOUTH_Z + 0.0025, 0.024 * wd, 0.005, 0.004, 0xe4e0d4);
        } else E(R.sphere, mHead, 0, MOUTH_Y - mo * 0.004, MOUTH_Z, 0.046, 0.008 + mo * 0.014, 0.012, lipHex, 0.8);
        const bd = lk.beard;
        if (bd === 'full') { E(R.beard, mHead, 0, 0, 0, 1, 1, 1, hair, 0.95); E(R.sphere, mHead, 0, MOUTH_Y + 0.0165, MOUTH_Z + 0.002, 0.058, 0.012, 0.016, hair, 0.95); }
        else if (bd === 'stubble') E(R.beard, mHead, 0, 0, -0.003, 0.99, 1, 1, D.stubble);
        else if (bd === 'goatee') { E(R.beard, mHead, 0, 0, -0.002, 0.46, 1, 1.01, hair, 0.95); E(R.sphere, mHead, 0, MOUTH_Y + 0.0165, MOUTH_Z + 0.002, 0.052, 0.011, 0.015, hair, 0.95); }
        else if (bd === 'moustache') E(R.sphere, mHead, 0, MOUTH_Y + 0.0165, MOUTH_Z + 0.003, 0.064, 0.014, 0.018, hair, 0.95);
        if (lk.glasses === 'shades') { for (let s = 0; s < 2; s++) { mRY(mE, mHead, (s ? -1 : 1) * EYE_A); E(R.eye, mE, 0, EYE_Y + 0.002, EYE_R + 0.009, 0.048, 0.034, 0.01, 0x0a0a0c); } E(R.box, mHead, 0, EYE_Y + 0.008, 0.103, 0.022, 0.006, 0.006, 0x0a0a0c); E(R.box, mHead, 0.084, EYE_Y + 0.006, 0.035, 0.004, 0.006, 0.13, 0x0a0a0c); E(R.box, mHead, -0.084, EYE_Y + 0.006, 0.035, 0.004, 0.006, 0.13, 0x0a0a0c); }
        else if (lk.glasses && near) { for (let s = 0; s < 2; s++) { mRY(mE, mHead, (s ? -1 : 1) * EYE_A); E(R.ring, mE, 0, EYE_Y + 0.001, EYE_R + 0.011, 0.044, 0.036, 0.03, 0x1a1a1e); } E(R.box, mHead, 0, EYE_Y + 0.006, 0.105, 0.02, 0.004, 0.004, 0x1a1a1e); E(R.box, mHead, 0.084, EYE_Y + 0.006, 0.035, 0.003, 0.004, 0.13, 0x1a1a1e); E(R.box, mHead, -0.084, EYE_Y + 0.006, 0.035, 0.003, 0.004, 0.13, 0x1a1a1e); }
      }
      if (lk.goggles && mid) E(R.eye, mHead, 0, EYE_Y + 0.004, 0.088, 0.17, 0.05, 0.05, 0x14181c);
      } // [hero heads] end of the hideable head
      // ---- arms
      const twoH = c.weapon !== 'none' && WEAPON_SHAPES[c.weapon];
      let sup = false, supX = 0, supY = 0, supZ = 0;
      c._ikw += ((twoH && twoH.grip && (twoH.two ? SUPPORT[an] : AIMING[an]) ? 1 : 0) - c._ikw) * kik;
      for (let q = 0; q < 2; q++) {
        const s = 1 - q, sg = s === 0 ? 1 : -1, sp = s === 0 ? LSP : RSP, sr = s === 0 ? LSR : RSR, eb = s === 0 ? LEL : REL, st = s === 0 ? LST : RST;
        mT(mJ, mTor, sg * shW, TL - 0.07, 0); mRZ(mJ, mJ, sg * p[sr]); mRX(mJ, mJ, -p[sp]); if (p[st] !== 0) mRY(mJ, mJ, -sg * p[st]);
        const sleeved = (jk && jst !== 'vest') || lk.sleeves, armHex = jk ? jk : lk.sleeves ? shirt : skin;
        const as = lt * (jk ? 1.13 : lk.sleeves ? 1.07 : 1.0);
        mT(mJ2, mJ, 0, -UARM, 0); mRX(mJ2, mJ2, -p[eb]);
        mT(mJ3, mJ2, 0, -FARM, 0); const wr = p[s === 0 ? LWR : RWR]; if (wr !== 0) mRX(mJ3, mJ3, -wr);
        if (s === 0 && sup && c._ikw > 0.02) { const w = c._ikw; armIK(mTor, sg * shW, TL - 0.07, sg, h, lerp(mJ3[12], supX, w), lerp(mJ3[13], supY, w), lerp(mJ3[14], supZ, w), mJ, mJ2, mJ3); }
        E(R.uarm, mJ, 0, 0, 0, as, 1, as, armHex);
        if (!sleeved && lk.top !== 'tank') E(R.uarm, mJ, 0, 0.002, 0, as * 1.11, 0.5, as * 1.11, shirt);
        E(R.farm, mJ2, 0, 0, 0, as, 1, as, armHex);
        const armed = s === 1 && twoH, fist = armed || FISTY[an] || (s === 0 && c._ikw > 0.5);
        const hsz = lt * (fem ? 0.92 : 1.04);
        if (d2 < handSq) E(fist ? R.fist : R.hand, mJ3, 0, 0, 0, hsz, hsz, hsz, lk.gloves || skin);
        if (lk.watch && s === 0 && near) E(R.cyl, mJ2, 0, -FARM + 0.02, 0, 0.066 * as, 0.022, 0.058 * as, lk.watch);
        if (lk.pads && mid) E(R.sphere, mJ, sg * 0.012, 0.0, 0, 0.16, 0.13, 0.16, 0x2e3640);
        if (armed) {
          const W = WEAPON_PARTS[c.weapon]; if (W) for (let i = 0; i < W.length; i++) { const w = W[i]; E(R[w[0]], mJ3, w[1], w[2], w[3], w[4], w[5], w[6], w[7]); }
          const gp = twoH.grip; if (gp) { sup = true; supX = mJ3[0] * gp[0] + mJ3[4] * gp[1] + mJ3[8] * gp[2] + mJ3[12]; supY = mJ3[1] * gp[0] + mJ3[5] * gp[1] + mJ3[9] * gp[2] + mJ3[13]; supZ = mJ3[2] * gp[0] + mJ3[6] * gp[1] + mJ3[10] * gp[2] + mJ3[14]; }
        }
      }
      // ---- legs
      for (let s = 0; s < 2; s++) {
        const sg = s === 0 ? 1 : -1, hp = s === 0 ? LHP : RHP, hr = s === 0 ? LHR : RHR, kn = s === 0 ? LKN : RKN, ak = s === 0 ? LAN : RAN;
        mT(mJ, mPel, sg * (fem ? 0.096 : 0.092) * bw, -0.03, 0); mRZ(mJ, mJ, sg * p[hr]); mRX(mJ, mJ, -p[hp]);
        const ls = lt * (skirtHex ? 0.93 : lk.shorts ? 1.1 : 1.06), ss = lt * (bareLegs ? 0.9 : 1.06);
        E(R.thigh, mJ, 0, 0, 0, ls, 1, ls, skirtHex ? (lk.tights || D.skinR) : lk.pants);
        mT(mJ2, mJ, 0, -THIGH, 0); mRX(mJ2, mJ2, p[kn]);
        E(R.shin, mJ2, 0, 0, 0, ss, 1, ss, bareLegs ? (lk.tights || D.skinR) : lk.pants);
        if (lk.pads && mid) E(R.sphere, mJ2, 0, -0.01, 0.045, 0.12, 0.14, 0.09, 0x2e3640);
        if (lk.boots) E(R.cyl, mJ2, 0, -0.35, 0, 0.115 * lt, 0.17, 0.12 * lt, lk.shoes);
        mT(mJ3, mJ2, 0, -SHIN, 0); mRX(mJ3, mJ3, -(p[kn] - p[hp]) + p[ak]);
        const fs = fem ? 0.9 : 1.02;
        E(R.shoe, mJ3, 0, 0, 0, fs * (0.9 + 0.1 * lt), 1, fs, lk.shoes);
      }
      if (blobs && bn < MAXC && !NO_BLOB[an]) { const o = bn * 16, s = (an === 'dead' ? 1.6 : 1.1) * h; BM[o] = s; BM[o + 1] = 0; BM[o + 2] = 0; BM[o + 3] = 0; BM[o + 4] = 0; BM[o + 5] = 1; BM[o + 6] = 0; BM[o + 7] = 0; BM[o + 8] = 0; BM[o + 9] = 0; BM[o + 10] = s; BM[o + 11] = 0; BM[o + 12] = c.x - (an === 'dead' ? sy * 0.8 * c.deathDir : 0); BM[o + 13] = c.y + 0.03; BM[o + 14] = c.z - (an === 'dead' ? cy * 0.8 * c.deathDir : 0); BM[o + 15] = 1; bn++; }
    }
    for (let i = 0; i < recs.length; i++) { const r = recs[i], im = r.im; im.count = r.n; im.visible = r.n > 0; if (r.n > 0) { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; } }
    if (blobs) { blobs.count = bn; blobs.visible = bn > 0; blobs.instanceMatrix.needsUpdate = true; }
    this.drawn = drawn;
  }
}
