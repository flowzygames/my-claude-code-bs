// Procedural humanoids. Every person in the city is one continuous, skinned body (charmesh.js) drawn with GPU skinning:
// bone matrices for all characters go into one float texture each frame and a handful of instanced meshes read them
// (three body detail tiers, hair styles, beards, hats, glasses, garments), so a crowd costs a fixed number of draws.
// Clothing, skin, faces and eyes are shaded procedurally (charshade.js).
// Animation is procedural: pose targets per state, analytic leg IK for the gaits, gesture / face / look-at overlays.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, lerp, TAU, wrapAngle, smoothstep as sm } from '../util.js';
import { TEX } from '../world/textures.js';
import { NB, BN, SK, FP, HEAD_BASE, skel, bindPose, buildBody, mT, mRX, mRY, mRZ, mMul, mInvRigid, mCopy } from './charmesh.js';
import { buildAttachments, ATT } from './charatt.js';
import { charMaterial, charDepthMaterial, ROW, BONE_TEXELS } from './charshade.js';
import { animate as animStep, resetPose, hitReact } from './charanim.js'; // [anim]
import { CharPhys } from './charphys.js';

let MAXC = 110; // HOOK(npc): CharBatch raises this from G.quality.maxChars (the crowd budget set in pedtypes.js)
// pose indices (the first 20 keep their historic meaning)
const HIP = 0, RPITCH = 1, RROLL = 2, SPITCH = 3, SYAW = 4, HYAW = 5, HPITCH = 6,
  LSP = 7, LSR = 8, LEL = 9, RSP = 10, RSR = 11, REL = 12,
  LHP = 13, LHR = 14, LKN = 15, RHP = 16, RHR = 17, RKN = 18, YOFF = 19,
  PYAW = 20, PROLL = 21, SROLL = 22, HROLL = 23, LST = 24, RST = 25, LAN = 26, RAN = 27, LWR = 28, RWR = 29,
  // [anim] channels added by the animation system (charanim.js): pelvis offset, leg twist, shoulder raise / protraction, finger curl
  PX = 30, PZ = 31, LTW = 32, RTW = 33, LSH = 34, RSH = 35, LSF = 36, RSF = 37, LFC = 38, RFC = 39, NPOSE = 40;
// HOOK(npc): pose indices for the walk-style / held-prop overlay in pedtypes.js (Character.styleFn)
export { POSE } from './animclips.js';
// skeleton (metres at height 1)
const TL = 0.54, UARM = 0.30, FARM = 0.27, THIGH = 0.45, SHIN = 0.43, ANKLE = 0.065;

export const SKIN = [0xf0c8a0, 0xe0ac80, 0xc68a5c, 0xa06a40, 0x7a4a2c, 0x5a3620, 0xf4d4b8, 0xd09a6c];
export const HAIR = [0x1a1410, 0x2c1e14, 0x4a3020, 0x6a4a2a, 0xa07a40, 0xd0b070, 0x8a8a8a, 0x101010, 0x5a2a1a];
const SHIRTS = [0xc83a32, 0x2a6a8a, 0x2f8a52, 0xd8a028, 0x7a3a8a, 0xe8e8e8, 0x1c1c22, 0xd86a28, 0x4a5a6a, 0x8a2a4a, 0x3a3a8a, 0xb8b0a0, 0x5a8a8a, 0x9a9a9a, 0x283848];
const PANTS = [0x1c2230, 0x2a3a5a, 0x3a3a3a, 0x5a4a3a, 0x8a7a5a, 0x101014, 0x4a5568, 0x6a6a70];
const SHOES = [0x18181a, 0x3a2a1a, 0xe8e8e8, 0x5a1a1a, 0x2a2a3a];
const EYES = [0x3a2414, 0x3a2414, 0x2a1a10, 0x4a3018, 0x4a6a8a, 0x5a7a5a, 0x6a5a3a, 0x3a5a7a];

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

// concatenate attachment geometries (same attribute set)
function mergeGeos(list) {
  const out = new THREE.BufferGeometry(), keys = Object.keys(list[0].attributes);
  let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index.count; }
  for (const k of keys) { const a0 = list[0].attributes[k], arr = new a0.array.constructor(nv * a0.itemSize); let o = 0; for (const g of list) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(arr, a0.itemSize, a0.normalized)); }
  const idx = new Uint32Array(ni); let o = 0, base = 0; for (const g of list) { const ix = g.index.array; for (let i = 0; i < ix.length; i++) idx[o++] = ix[i] + base; base += g.attributes.position.count; }
  out.setIndex(new THREE.BufferAttribute(nv > 65535 ? idx : new Uint16Array(idx), 1));
  return out;
}
// generic shapes for props and accessories (weapons, badges, packs, belts)
function buildGeometries() {
  const g = {};
  g.sphere = ball(0.5, 0.5, 0.5, 8, 5);
  g.box = plain(new THREE.BoxGeometry(1, 1, 1));
  g.rbox = loft([[-0.5, 0.3, 0.3], [-0.46, 0.45, 0.45], [-0.3, 0.5, 0.5], [0.3, 0.5, 0.5], [0.46, 0.45, 0.45], [0.5, 0.3, 0.3]].map((r) => [...r, r[2], 0, 0, 5]), 12, 1);
  g.cyl = plain(new THREE.CylinderGeometry(0.5, 0.5, 1, 14));
  g.ring = plain(new THREE.TorusGeometry(0.5, 0.028, 5, 28)); // neck chains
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
  cup: { sx: 0.07, sy: 0.11, sz: 0.07, oy: -0.05, oz: 0.0, col: 0xf2efe6, two: false }, // a takeaway coffee (story scenes)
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
  cup: [['cyl', 0, -0.06, 0.035, 0.036, 0.1, 0.036, 0xf2efe6], ['cyl', 0, -0.05, 0.035, 0.038, 0.035, 0.038, 0x8a5a32], ['cyl', 0, -0.112, 0.035, 0.039, 0.014, 0.039, 0x3a2a1c]],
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
  else if (kind === 'cop') { l.shirt = 0x3a5684; l.pants = 0x141a28; l.shoes = 0x0c0c0e; l.sleeves = true; l.hat = 0x141a28; l.jacket = 0; l.female = rng() < 0.25; l.bulk = 1.08; } // police blue shirt, navy trousers and cap: reads as an officer from down the block
  else if (kind === 'detective') { l.shirt = pk([0xe8e8ea, 0xb8c8dc, 0xd8d0c0, 0xc8d0d8]); l.jacket = pk([0x3a3f4a, 0x5a4a3a, 0x2a2e38, 0x6a6458, 0x4a4238]); l.pants = pk([0x2a2a30, 0x3a3a40, 0x2a2622]); l.shoes = pk([0x18120c, 0x101010]); l.sleeves = true; l.tie = rng() < 0.55; l.tieColor = pk([0x7a1c1c, 0x1c2a4a, 0x3a3a3a, 0x5a4a2a]); l.female = rng() < 0.35; l.bulk = 1.02 + rng() * 0.1; }
  else if (kind === 'fed') { l.shirt = pk([0xe8e8ea, 0x2a2e38]); l.jacket = 0x161c2c; l.pants = 0x22252c; l.shoes = 0x0c0c0e; l.sleeves = true; l.hat = rng() < 0.5 ? 0x161c2c : 0; l.female = rng() < 0.25; l.bulk = 1.08; }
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
  else if (kind === 'detective') { l.jacketStyle = pk(['suit', 'suit', 'coat', 'jacket']); l.top = 'shirt'; l.tucked = true; l.belt = 0x18120c; l.beltBadge = true; l.holster = true; l.hat = 0; l.dress = l.skirt = 0; l.pack = 0; l.hairStyle = l.bald ? 'bald' : f ? pk(['bun', 'ponytail', 'bob']) : pk(['short', 'buzz', 'slick', 'balding']); if (rng() < 0.2) l.glasses = 'clear'; else if (l.glasses === 'shades') l.glasses = 0; l.watch = 0xb8b8b0; }
  else if (kind === 'fed') { l.jacketStyle = 'bomber'; l.label = 0xe0c030; l.top = 'shirt'; l.belt = 0x101012; l.beltBadge = true; l.holster = true; l.duty = false; l.hatStyle = 'cap'; l.dress = l.skirt = 0; l.pack = 0; l.beard = 0; l.hairStyle = l.bald ? 'bald' : f ? pk(['bun', 'ponytail']) : pk(['buzz', 'short']); if (rng() < 0.3) l.glasses = 'shades'; }
  else if (kind === 'cop') { l.hatStyle = 'police'; l.badge = true; l.belt = 0x101012; l.duty = true; l.top = 'shirt'; l.tucked = true; l.boots = true; l.radio = true; l.patches = 0xc8a850; l.nameTag = true; l.hairStyle = l.bald ? 'bald' : f ? pk(['bun', 'ponytail']) : pk(['buzz', 'short']); if (!f && rng() < 0.35) l.beard = 'moustache'; else if (l.beard !== 'stubble') l.beard = 0; if (rng() < 0.35) { l.sleeves = false; } if (rng() < 0.3) l.vest = 0x14161c; if (rng() < 0.2) l.glasses = 'shades'; else l.glasses = 0; l.dress = l.skirt = 0; l.pack = 0; }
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
  saintyoung: { skin: 0xe0ac80, hair: 0x1a1410, shirt: 0x2a2a30, jacket: 0x16161a, pants: 0x16161a, shoes: 0x101010, sleeves: true, female: false, height: 1.05, bulk: 1.08, hat: 0, hairStyle: 'short', beard: 'stubble', jacketStyle: 'bomber', eyes: 0x5a7a9a, gloves: 0x101012 },
  dannyyoung: { skin: 0xd9a57a, hair: 0x2c1e14, shirt: 0x8a2a2a, jacket: 0x2a2a30, pants: 0x2a3a5a, shoes: 0xe8e8e8, sleeves: true, female: false, height: 0.96, bulk: 0.88, hat: 0x2a2a30, hatStyle: 'beanie', hairStyle: 'curly', jacketStyle: 'hoodie', eyes: 0x4a5a4a },
  kessler: { skin: 0xf4d4b8, hair: 0xd0b070, shirt: 0xf8f8f8, jacket: 0xc83a32, pants: 0x1c1c22, shoes: 0xf0f0f0, sleeves: true, female: false, height: 1.0, bulk: 0.92, hat: 0, hairStyle: 'slick', jacketStyle: 'track', track: true, eyes: 0x5a7a9a, glasses: 'shades', freckles: 0.5 },
  pruitt: { skin: 0xf0c8a0, hair: 0x6a4a2a, shirt: 0x1c2a4a, jacket: 0, pants: 0x141c2e, shoes: 0x101010, sleeves: false, female: false, height: 1.02, bulk: 1.22, hat: 0x141c2e, hatStyle: 'police', hairStyle: 'short', beard: 'moustache', badge: true, belt: 0x101012, duty: true, tucked: true, top: 'shirt', belly: 0.9, boots: true, glasses: 'shades' },
};
G.castLook = (id) => { const l = CAST[String(id).toLowerCase()]; return l ? { ...l } : undefined; };
// =====================================================================================================
// animation
// =====================================================================================================
// [anim] pose targets, gaits, gestures and the face are computed in charanim.js; the rig below turns the pose into bones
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
    this._mouth = 0; this._blinkT = 1 + Math.random() * 4; this._blink = 0; this._lid = 1; this._bt = 0; this._br = 0; this._smile = 0.08; this._gw = 0; this._gn = ''; this._eyeX = 0; this._eyeY = 0; this._ikw = 0;
    this._lidA = 0; this._jaw = 0; this._conv = 0; this._recline = 0; this._handIK = null; this._seat = null; this._seatF = -1; this._ikF = -1;
    this._a = null; this._ikWant = 0; this._grip = null; this._footLock = 0; // [anim] animation state (charanim.js)
  }
  setPoseInstant() { this.animate(0.016); this.pose.set(this.tgt); resetPose(this); } // [anim] resetPose
  // Character physics (charphys.js). Full ragdoll from the current pose: o = { ix, iy, iz (m/s), px, py, pz (world hit
  // point), kind: 'bullet' | 'explosion' | 'car' | 'fall' | 'melee', dead? }. Returns false when this body cannot ragdoll
  // (too far away): keep the 'dead' animation then.
  startRagdoll(o = {}) { return G.chars && G.chars.phys ? G.chars.phys.start(this, o) : false; }
  // end it: 0 snaps back to the animation; otherwise a lying body gets up (face up or face down) when it is ready
  stopRagdoll(blend = 0.35) { if (this._rag && G.chars && G.chars.phys) G.chars.phys.stop(this, blend); }
  // an alive, physical hit reaction: o = { kind: 'bullet' | 'melee' | 'push', w (weapon id), strike ('jab' | 'cross' |
  // 'hook' | 'uppercut' | 'body' | 'heavy' | 'run' | 'bat' | 'knife' | 'kick' | 'tackle'), px, py, pz (hit point),
  // dx, dy, dz (direction), from, dmg, wounded (0..1) }. The physics decides: a flinch, recovery steps, or a fall.
  physHit(o) { return G.chars && G.chars.phys ? G.chars.phys.hit(this, o) : null; }
  // struck by vehicle v at closing speed s: 'stumble', 'fall' (the car's shape does the rest), or false
  carHit(v, s, nx, nz) { return G.chars && G.chars.phys ? G.chars.phys.carHit(this, v, s, nx, nz) : false; }
  get ragdolling() { const r = this._rag; return !!r && !r.frozen && (r.mode === 'fall' || r.mode === 'down' || r.mode === 'dead' || (!!r.pend && !r.init)); }
  get ragdoll() { const r = this._rag; return !!r && (r.mode === 'fall' || r.mode === 'down' || r.mode === 'dead' || (!!r.pend && !r.init)); }
  // the physics owns where this character is (staggering, falling, down, getting up): hold the AI, read ragdollPos()
  get physBusy() { return !!this._rag && !!G.chars && G.chars.phys.isBusy(this); }
  get gettingUp() { return !!this._rag && !!G.chars && G.chars.phys.isGettingUp(this); }
  get downReady() { return !!this._rag && !!G.chars && G.chars.phys.isDownReady(this); }
  // where the body is ({ x, y (ground), z, yaw } of the pelvis), or null
  ragdollPos() { return this._rag || null; }
  // a heavy non-lethal hit: a stagger leaning away from the blow
  stumble(o = {}) { if (this._rag) return; this.anim = 'stagger'; this.actionT = 0; this.hitT = 0.3; const l = Math.hypot(o.ix || 0, o.iz || 0) || 1; this.variant = clamp(0.5 + ((o.ix || 0) * Math.cos(this.yaw) - (o.iz || 0) * Math.sin(this.yaw)) / l * 0.5, 0, 1); }
  // the right hand's held-weapon socket (THREE.Matrix4, world, unit scale): origin in the palm, +Z along the barrel,
  // +Y toward the top of the gun. Valid while the character is drawn (handSocketFrame === G.frame). handSocketL() for the other hand.
  handSocket() { return this._sock || (this._sock = new THREE.Matrix4()); }
  handSocketL() { return this._sockL || (this._sockL = new THREE.Matrix4()); }
  get handSocketFrame() { return this._sockF ?? -1; }
  // the head's world transform as an Object3D in the scene (children follow it). Frame: origin at the head pivot (top of
  // the neck), +Y up the face, +Z out of the face, +X the character's left; scaled by look.height (1 unit = 1 m at
  // height 1). Eyes sit at (+-0.0315, 0.085, 0.064), the lip line at (0, 0.0075, 0.09). Updated whenever the character is drawn.
  headNode() {
    if (!this._headNode) { const o = this._headNode = new THREE.Object3D(); o.name = 'chr-head'; o.matrixAutoUpdate = false; if (G.scene) G.scene.add(o); }
    return this._headNode;
  }

  // [anim] animation lives in charanim.js (state machine, blend trees, procedural layers; clip data in animclips.js)
  animate(dt) { animStep(this, dt); }
  // a directional hit: impulse direction (world x / z) and strength 0..1.5 (bullets ~0.6, melee ~1)
  hitReact(dx, dz, strength) { hitReact(this, dx, dz, strength); }
  // world position of the weapon muzzle / right hand (approximate)
  muzzle(out) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), h = this.look.height;
    out.x = this.x + fx * 0.7 - fz * 0.18; out.z = this.z + fz * 0.7 + fx * 0.18; out.y = this.y + 1.42 * h + Math.sin(this.aimPitch) * 0.5;
    return out;
  }
  headY() { return this.y + (this.anim === 'cower' ? 0.9 : 1.62) * this.look.height; }
}
// =====================================================================================================
// the batch
// =====================================================================================================
const FISTY = { punch: 1, guard: 1, run: 1, sprint: 1, carry: 1, cower: 1, tied: 1 };
const GRIPPY = { drive: 1, ride: 1 };
const NO_BLOB = { drive: 1, ride: 1, swim: 1, tread: 1, sit: 1, sitTalk: 1 };
let MAXR = 128; // rows in the bone texture (characters drawn per frame, seated occupants included); raised for big crowds below
const _c3 = new THREE.Color();
// ---- look -> shape and shading parameters
const SIG_KEYS = ['skin', 'hair', 'shirt', 'jacket', 'pants', 'shoes', 'hat', 'female', 'bulk', 'belly', 'sleeves', 'shorts', 'tie', 'tieColor', 'jacketStyle', 'hatStyle', 'hairStyle', 'beard', 'glasses', 'vest', 'gloves', 'boots', 'top', 'tucked', 'dress', 'skirt', 'apron', 'mask', 'age', 'lips', 'eyes', 'bald', 'longHair', 'hood', 'goggles', 'label', 'pattern', 'height', 'track', 'cargo', 'freckles', 'tights', 'belt', 'duty', 'pads'];
function strH(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return h; }
function lookSig(lk) { let h = 17; for (let i = 0; i < SIG_KEYS.length; i++) { const v = lk[SIG_KEYS[i]]; const x = v === undefined || v === null ? 1 : v === true ? 3 : v === false ? 5 : typeof v === 'number' ? (v * 4096) | 0 : typeof v === 'string' ? strH(v) : 7; h = (Math.imul(h, 1000003) ^ x) | 0; } return h; }
function linCol(hex, out, o, cap = 0.78) { _c3.setHex(hex >>> 0); let r = _c3.r, g = _c3.g, b = _c3.b; const m = Math.max(r, g, b); if (m > cap) { const k = cap / m; r *= k; g *= k; b *= k; } out[o] = r; out[o + 1] = g; out[o + 2] = b; }
const JACKET_KIND = { jacket: 1, suit: 2, bomber: 3, coat: 4, cardigan: 5, hoodie: 6, sweater: 5, leather: 7, track: 3 };
const HAIR_LIKE = { 0x8a8a8a: 1 };
function shapeOf(lk, D) {
  const fem = lk.female ? 1 : 0, bulk = lk.bulk || 1;
  D.fem = fem; D.fat = clamp((bulk - (fem ? 0.93 : 1.0)) * 3.4, -0.45, 1.1); D.belly = clamp(lk.belly || 0, 0, 1.2);
  const r = D.seed;
  D.jaw = fem ? -0.3 + 0.5 * ((r * 7.3) % 1) : -0.3 + 1.2 * ((r * 7.3) % 1); D.nose = -0.5 + 1.4 * ((r * 13.7) % 1) - 0.3 * fem;
  if (lk.jawK !== undefined) D.jaw = lk.jawK; if (lk.noseK !== undefined) D.nose = lk.noseK;
  D.age = lk.age ? 0.75 + 0.25 * ((r * 3.1) % 1) : (r * 5.9) % 1 < 0.2 ? 0.35 : 0;
  D.ib = new Float32Array(NB * 16); const bp = bindPose(fem, Math.max(0, D.fat)); for (let b = 0; b < NB; b++) mInvRigid(D.ib.subarray(b * 16, b * 16 + 16), bp.subarray(b * 16, b * 16 + 16));
  D.sk = skel(fem, Math.max(0, D.fat));
}
function paramsOf(lk, D) {
  const P = D.par || (D.par = new Float32Array(80)), r = D.seed, rr = (k) => (r * k) % 1;
  P.fill(0);
  const jk = lk.jacket || 0;
  let jst = jk ? (lk.jacketStyle || (lk.tie ? 'suit' : 'jacket')) : '';
  if (jst === 'bomber' && lk.leather !== false && ((lk.jacket >> 16 & 255) < 70 && (lk.jacket & 255) < 60)) jst = rr(3.3) < 0.6 ? 'leather' : jst;
  const jKind = jk ? (JACKET_KIND[jst] || 1) : 0;
  linCol(lk.mask ? 0x1a1c20 : lk.skin || 0xc68a5c, P, 0, lk.castId ? 0.9 : 0.62); P[3] = D.fem; // the cast's skin matches their close-up head
  linCol(lk.hair || 0x2a2018, P, 4, 0.6); P[7] = D.fat;
  P[8] = D.belly; P[9] = D.jaw; P[10] = D.nose; P[11] = D.age;
  // shirt
  const top = lk.top, dress = !!lk.dress;
  let sKind = 1;
  if (top === 'tank' || (!lk.sleeves && !jk && rr(17.1) < 0.12 && !lk.tie)) sKind = 3;
  else if (top === 'shirt' || lk.tie || jst === 'suit') sKind = 2;
  else if (!jk && lk.sleeves && rr(5.7) < 0.3) sKind = 4;
  const shirtHex = lk.tie && jk && lk.shirt === jk ? 0xe8e8ea : lk.shirt;
  linCol(shirtHex || 0x808080, P, 12); P[15] = sKind;
  // jacket
  if (jk) { linCol(jk, P, 16); P[19] = jKind; }
  // trousers
  const skirt = dress || !!lk.skirt;
  let pKind = 0; const ph = skirt ? (dress ? shirtHex || 0x808080 : typeof lk.skirt === 'number' ? lk.skirt : lk.pants || 0x2a2a2e) : lk.pants || 0x2a2a2e;
  if (skirt) pKind = 5;
  else if (jst === 'suit' || (lk.tie && lk.pants === lk.jacket)) pKind = 2;
  else if (lk.duty || lk.pads || lk.cargo) pKind = 3;
  else if (lk.track) pKind = 4;
  else { const b = ph & 255, g = ph >> 8 & 255, rd = ph >> 16 & 255; if (b > rd + 20 && b > 70 && !lk.tie) pKind = 1; else if (rr(9.1) < 0.25 && !lk.tie && !lk.duty) pKind = 1; }
  linCol(ph, P, 20); P[23] = pKind;
  // shoes
  const shoesH = lk.shoes || 0x18181a, light = ((shoesH >> 16 & 255) + (shoesH >> 8 & 255) + (shoesH & 255)) > 450;
  linCol(shoesH, P, 24); P[27] = lk.boots ? 2 : (lk.tie || jst === 'suit' || lk.duty || (!light && rr(2.9) < 0.5)) ? 1 : 0;
  // accent (tie, labels) and vest kind
  linCol(lk.tieColor || lk.label || [0x7a1c1c, 0x1c2a4a, 0x2a2a2e, 0x5a4a2a, 0x3a1c3a][Math.floor(r * 5)], P, 28);
  const vest = lk.vest || 0;
  P[31] = lk.apron ? 4 : !vest ? 0 : lk.pads || lk.label || lk.duty ? 2 : (vest >> 16 & 255) > 150 ? 1 : 2;
  // eyes, lips
  linCol(lk.eyes || D.eye || 0x3a2414, P, 32); P[35] = lk.lips ? 0.5 : 0;
  linCol(lk.lips || 0xa04a48, P, 36); P[39] = D.fem && lk.lips ? 0.5 : 0;
  // layout: sleeve length, shirt hem, trouser bottom, neckline
  const sleeves = lk.sleeves !== false;
  P[40] = sKind === 3 ? 0 : !sleeves ? (sKind === 2 ? 0.2 : 0.165) : sKind === 2 ? (jk ? 0.56 : rr(4.3) < 0.3 ? 0.43 : 0.555) : 0.535;
  const tucked = lk.tucked ?? (!!lk.tie || !!lk.belt || jst === 'suit' || sKind === 2 && rr(6.1) < 0.4);
  P[41] = dress ? 0.94 : tucked ? 0.99 : 0.905;
  P[42] = skirt ? 9 : lk.shorts ? 0.585 : 0.0;
  P[43] = sKind === 2 ? (lk.tie ? 0.0 : 0.045) : sKind === 3 ? 0.05 : D.fem ? 0.035 : 0.0;
  // jacket opening and hem; socks / tights
  P[44] = jKind === 2 ? 0.26 : jKind === 4 ? 0.24 : jKind === 5 ? 0.3 : jKind === 6 ? 0 : jKind === 1 || jKind === 7 ? (rr(8.7) < 0.55 ? 0.32 : 0) : jKind === 3 ? (rr(8.7) < 0.4 ? 0.22 : 0) : 0;
  P[45] = jKind === 2 ? 0.885 : jKind === 4 ? 0.9 : jKind === 3 ? 0.965 : jKind === 6 ? 0.925 : 0.915;
  P[46] = !lk.boots && lk.shorts && P[27] === 0 ? 1 : 0; P[47] = skirt && (lk.tights || D.fem && rr(3.7) < 0.35) ? 1 : 0;
  if (lk.gloves) { linCol(lk.gloves, P, 48); P[51] = 1; }
  // beard, brows, freckles, stubble
  const bd = lk.beard;
  P[60] = bd === 'full' ? 2 : bd === 'goatee' ? 3 : bd === 'moustache' ? 4 : bd === 'stubble' ? 1 : 0;
  P[61] = D.fem ? (rr(2.3) < 0.5 ? 1 : 0) : rr(2.3) < 0.3 ? 2 : 0;
  P[62] = (lk.freckles ?? ((lk.skin >> 16 & 255) > 230 && rr(11.3) < 0.35 ? 0.6 : 0));
  P[63] = D.fem ? 0 : bd === 'stubble' ? 0.85 : bd ? 0.55 : rr(6.6) < 0.35 ? 0.35 : 0.06;
  linCol(vest || lk.apron || 0x2a2a2a, P, 68); P[71] = lk.pattern ?? (lk.label || lk.duty || lk.mask ? 0 : sKind === 1 && rr(14.9) < 0.25 ? 3 : sKind === 2 && rr(14.9) < 0.3 ? 1 + Math.floor(rr(21.1) * 2) : 0);
  P[72] = r; P[75] = lk.mask ? 1 : 0;
  linCol(lk.hat || 0x1c1c22, P, 76); P[79] = lk.hatStyle === 'beanie' ? 1 : 0;
  D.jKind = jKind; D.sKind = sKind; D.pKind = pKind; D.jst = jst; D.skirt = skirt;
}
function derive(lk) {
  let d = lk._d;
  if (!d) { d = { seed: Math.random(), sig: 0 }; Object.defineProperty(lk, '_d', { value: d, enumerable: false, writable: true }); }
  const s = lookSig(lk);
  if (s !== d.sig) {
    d.sig = s;
    const lum = (lk.skin >> 16 & 255) * 0.3 + (lk.skin >> 8 & 255) * 0.59 + (lk.skin & 255) * 0.11;
    d.eye = EYES[Math.floor(d.seed * (lum < 165 ? 4 : EYES.length))];
    d.hair = lk.bald ? 'bald' : lk.longHair ? (d.seed < 0.6 ? 'long' : 'ponytail') : lk.female ? (d.seed < 0.5 ? 'bob' : 'short') : (d.seed < 0.6 ? 'short' : d.seed < 0.8 ? 'buzz' : 'slick');
    shapeOf(lk, d); paramsOf(lk, d);
    d.att = null; // attachment list rebuilt lazily
  }
  return d;
}

// scratch matrices
const _pmL = new THREE.Matrix4(), _frL = new THREE.Frustum(), _spL = new THREE.Sphere();
const NBM = NB * 16;
const _W = new Float32Array(NBM), _F = new Float32Array(16), _R = new Float32Array(16), _t = new Float32Array(16), _t2 = new Float32Array(16);
const _WB = Array.from({ length: NB }, (_, b) => _W.subarray(b * 16, b * 16 + 16)); // fixed views: no allocation per call
const Wb = (b) => _WB[b];
const _m4 = new THREE.Matrix4(), _q4 = new THREE.Quaternion(), _e4 = new THREE.Euler(), _p4 = new THREE.Vector3(), _s4 = new THREE.Vector3(), _v4 = new THREE.Vector3();

export class CharBatch {
  constructor(scene) {
    const Q = G.quality, low = Q.level === 0, hi = Q.level >= 2;
    this.low = low; this.hi = hi;
    // bone texture: one row per drawn character
    MAXR = Math.max(128, Math.min(320, (G.quality.maxChars || 0) + 24)); // HOOK(npc): crowd budget (pedtypes.js applyCrowdBudget)
    this.boneData = new Float32Array(ROW * MAXR * 4);
    this.boneTex = new THREE.DataTexture(this.boneData, ROW, MAXR, THREE.RGBAFormat, THREE.FloatType);
    this.boneTex.magFilter = this.boneTex.minFilter = THREE.NearestFilter; this.boneTex.generateMipmaps = false; this.boneTex.needsUpdate = true;
    this.U = { tBones: { value: this.boneTex }, uTime: { value: 0 } };
    this.bodyMat = charMaterial('body', low, { uniforms: this.U });
    this.attMat = charMaterial('att', low, { uniforms: this.U, side: THREE.DoubleSide });
    this.attMatA = charMaterial('att', low, { uniforms: this.U, alphaTest: 0.5, side: THREE.DoubleSide });
    this.bodyDepth = charDepthMaterial('body', this.U); this.attDepth = charDepthMaterial('att', this.U);
    const t0 = performance.now();
    // body tiers: 0 near (fingers, face rig, eyes), 1 mid, 2 far
    // body tiers: 0 hero (close-ups; built in the background after start-up), 1 near (fingers, face rig, eyes), 2 mid, 3 far
    const geos = [null, buildBody('near'), buildBody('mid'), buildBody('far')];
    this.tiers = geos.map((g) => (g ? this._instanced(g, this.bodyMat, false, scene) : { n: 0, rows: new Float32Array(MAXR), mesh: null }));
    this.scene = scene;
    if (!low) setTimeout(() => { try { const t = performance.now(); this.tiers[0] = this._instanced(buildBody('hero'), this.bodyMat, false, scene); this.heroMs = performance.now() - t; } catch (e) { console.error(e); } }, 1500);
    // shadows come from a light proxy (the far tier) so the detailed tiers never go through the shadow pass
    this.shadowProxy = this._instanced(this.tiers[3].mesh.geometry, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthFunc: THREE.NeverDepth }), Q.shadows, scene, this.bodyDepth, true);
    // attachments: hair styles, beards, hats, glasses, garments
    // hair styles are one mesh each; beards, hats + glasses and garments are merged into three meshes whose items are
    // switched per character by bit masks in the parameter row
    this.att = {}; this.item = {};
    const atts = buildAttachments(Q, geos[1]), groups = { face: [], head: [], garm: [] };
    for (const key in atts) {
      const a = atts[key], grp = key.startsWith('beard') ? 'face' : key.startsWith('hat_') || key.startsWith('glasses') ? 'head' : key.startsWith('garm_') ? 'garm' : null;
      if (grp) { groups[grp].push(key); continue; }
      a.geo.setAttribute('aItem', new THREE.BufferAttribute(new Float32Array(a.geo.attributes.position.count).fill(-1), 1));
      this.att[key] = this._instanced(a.geo, a.alpha ? this.attMatA : this.attMat, Q.shadows && a.shadow, scene, this.attDepth); this.att[key].mesh.renderOrder = a.alpha ? 1 : 0;
    }
    let bitH = 0, bitG = 32;
    for (const grp of ['face', 'head', 'garm']) {
      const keys = groups[grp]; if (!keys.length) continue;
      const parts = keys.map((k) => { const g = atts[k].geo, id = grp === 'garm' ? bitG++ : bitH++; g.setAttribute('aItem', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(id), 1)); this.item[k] = { grp, bit: id & 31, far: !(k.startsWith('garm_c') || k === 'garm_tie' || k.startsWith('glasses') || k === 'garm_jcollar' || k.startsWith('beard')) }; return g; });
      const merged = mergeGeos(parts), alpha = grp === 'face';
      this.att['grp_' + grp] = this._instanced(merged, alpha ? this.attMatA : this.attMat, Q.shadows && grp !== 'face', scene, this.attDepth); this.att['grp_' + grp].mesh.renderOrder = alpha ? 1 : 0;
    }
    this._faceBits = 0; this._headBits = 0; for (const k in this.item) { const it = this.item[k]; if (it.grp === 'face') this._faceBits |= 1 << it.bit; else if (it.grp === 'head') this._headBits |= 1 << it.bit; }
    this.buildMs = performance.now() - t0;
    // rigid props (weapons, badges, packs, belts, watches, chains)
    const mk = (o) => (low ? new THREE.MeshLambertMaterial({ vertexColors: true, emissive: o.emissive || 0x0c0c0c }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.roughness, metalness: o.metalness || 0, emissive: o.emissive || 0x0a0a0a, envMapIntensity: o.env ?? 0.6 }));
    this.mats = { cloth: mk({ roughness: 0.86, env: 0.3 }), gloss: mk({ roughness: 0.16, env: 1.2, emissive: 0x080808 }), hard: mk({ roughness: 0.45, metalness: 0.25 }) };
    const geo = buildGeometries(), M = this.mats;
    const defs = [['sphere', M.cloth, 6, 0], ['box', M.hard, 10, 0], ['rbox', M.cloth, 6, 0], ['cyl', M.hard, 6, 0], ['ring', M.hard, 2, 0]];
    this.R = {}; this.recs = [];
    for (const [name, mat, per] of defs) {
      const cap = Math.min(MAXR * per, 600);
      const im = new THREE.InstancedMesh(geo[name], mat, cap); im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; im.count = 0;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, _col.set(0xffffff)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); scene.add(im);
      const r = { im, m: im.instanceMatrix.array, c: im.instanceColor.array, n: 0, cap }; this.R[name] = r; this.recs.push(r);
    }
    this.blobs = null;
    if (!Q.shadows && TEX.blob) {
      const bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
      this.blobs = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ map: TEX.blob, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MAXR);
      this.blobs.count = 0; this.blobs.frustumCulled = false; this.blobs.renderOrder = 1; scene.add(this.blobs);
    }
    this.list = []; this.drawn = 0; this.seated = 0;
    this.stats = { near: 0, mid: 0, far: 0, seated: 0, ms: 0 };
    this._lampT = 0; this._near = [];
    this.phys = new CharPhys(this);
  }
  // an instanced mesh over a static geometry; per instance only the bone-texture row
  _instanced(src, mat, shadow, scene, depthMat, proxy = false) {
    const g = new THREE.InstancedBufferGeometry();
    for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
    g.setIndex(src.index);
    const rows = new THREE.InstancedBufferAttribute(new Float32Array(MAXR), 1); rows.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aRow', rows);
    g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.castShadow = !!shadow; mesh.receiveShadow = !proxy && !this.low; mesh.visible = false;
    if (depthMat) mesh.customDepthMaterial = depthMat;
    scene.add(mesh);
    return { mesh, rows: rows.array, attr: rows, n: 0, tris: src.index.count / 3 };
  }
  add(c) { if (!this.list.includes(c)) this.list.push(c); return c; }
  remove(c) { const i = this.list.indexOf(c); if (i >= 0) this.list.splice(i, 1); if (c._headNode) c._headNode.visible = false; }

  // world matrices of every bone for character c with root frame root (feet on the ground, scale h)
  _skeleton(c, root, D) {
    const p = c.pose, h = c.look.height || 1, sk = D.sk;
    const pel = Wb(BN.pelvis), sp = Wb(BN.spine), ch = Wb(BN.chest), tor = _t2;
    mT(pel, root, p[PX], p[HIP] + 0.025, p[PZ]); mRY(pel, pel, p[PYAW]); mRZ(pel, pel, p[PROLL]); // [anim] pelvis offset
    mRY(sp, pel, p[SYAW] * 0.5); mRX(sp, sp, p[SPITCH] * 0.5); mRZ(sp, sp, p[SROLL] * 0.5);
    mT(ch, sp, 0, SK.chestY, 0); mRY(ch, ch, p[SYAW] * 0.5); mRX(ch, ch, p[SPITCH] * 0.5); mRZ(ch, ch, p[SROLL] * 0.5);
    mT(tor, ch, 0, -SK.chestY, 0);
    const nk = Wb(BN.neck), hd = Wb(BN.head);
    mT(nk, tor, 0, SK.neckY, 0); mRY(nk, nk, p[HYAW] * 0.45); mRX(nk, nk, p[HPITCH] * 0.45); mRZ(nk, nk, p[HROLL] * 0.45);
    mT(hd, nk, 0, SK.headY, 0); mRY(hd, hd, p[HYAW] * 0.55); mRX(hd, hd, p[HPITCH] * 0.55); mRZ(hd, hd, p[HROLL] * 0.55);
    // arms (with the support hand placed by IK on two-handed weapons, or both hands on a wheel / bars)
    const twoH = c.weapon !== 'none' && WEAPON_SHAPES[c.weapon];
    const an = c.anim, hik = c._handIK;
    let sup = false, supX = 0, supY = 0, supZ = 0;
    for (let q = 0; q < 2; q++) {
      const s = 1 - q, sg = s === 0 ? 1 : -1, spI = s === 0 ? LSP : RSP, sr = s === 0 ? LSR : RSR, eb = s === 0 ? LEL : REL, st = s === 0 ? LST : RST;
      const U = Wb(sg > 0 ? BN.uarmL : BN.uarmR), Fa = Wb(sg > 0 ? BN.farmL : BN.farmR), Ha = Wb(sg > 0 ? BN.handL : BN.handR);
      mT(U, tor, sg * sk.shX, SK.shY + p[s === 0 ? LSH : RSH] * 0.035, p[s === 0 ? LSF : RSF] * 0.03); mRZ(U, U, sg * p[sr]); mRX(U, U, -p[spI]); if (p[st] !== 0) mRY(U, U, -sg * p[st]); // [anim] shoulder raise / protraction
      mT(Fa, U, 0, -SK.UARM, 0); mRX(Fa, Fa, -p[eb]);
      mT(Ha, Fa, 0, -SK.FARM, 0); const wr = p[s === 0 ? LWR : RWR]; if (wr !== 0) mRX(Ha, Ha, -wr);
      if (hik && hik.w > 0.01) { const T = sg > 0 ? hik.L : hik.R, w = hik.w; armIK(tor, sg * sk.shX, SK.shY, sg, h, lerp(Ha[12], T[0], w), lerp(Ha[13], T[1], w), lerp(Ha[14], T[2], w), U, Fa, Ha); if (hik.roll) mRY(Ha, Ha, sg * hik.roll); }
      else if (s === 0 && sup && c._ikw > 0.02) { const w = c._ikw; armIK(tor, sg * sk.shX, SK.shY, sg, h, lerp(Ha[12], supX, w), lerp(Ha[13], supY, w), lerp(Ha[14], supZ, w), U, Fa, Ha); }
      // fingers: curl by state
      const armed = s === 1 && twoH, grip = GRIPPY[an] || armed || (s === 0 && c._ikw > 0.5), fist = FISTY[an] || (an === 'aim' && !twoH && s === 0);
      const fc = p[s === 0 ? LFC : RFC], c1 = grip ? 1.2 : fc, c2 = grip ? 1.1 : fc * 1.12; void fist; // [anim] finger curl from the pose
      const f1 = Wb(sg > 0 ? BN.fing1L : BN.fing1R), f2 = Wb(sg > 0 ? BN.fing2L : BN.fing2R), th = Wb(sg > 0 ? BN.thumbL : BN.thumbR);
      mT(f1, Ha, 0, -SK.fing1, 0); mRZ(f1, f1, sg * c1);
      mT(f2, f1, 0, -SK.fing2, 0); mRZ(f2, f2, sg * c2);
      mT(th, Ha, 0, SK.thumb[1], SK.thumb[2]); const tc = grip ? 0.75 : clamp(fc * 0.62, 0.1, 1); mRX(th, th, -0.35 * tc); mRZ(th, th, sg * 0.7 * tc); // [anim] curl from the pose
      if (armed) {
        const W = c.drawWeapon === false || this._noWeap ? null : WEAPON_PARTS[c.weapon]; if (W) for (let i = 0; i < W.length; i++) { const w = W[i]; E(this.R[w[0]], Ha, w[1], w[2], w[3], w[4], w[5], w[6], w[7]); }
        // [anim] the animation can move the support hand (reloads, pump, bat)
        const gp = c._grip || twoH.grip; if (gp) { sup = true; supX = Ha[0] * gp[0] + Ha[4] * gp[1] + Ha[8] * gp[2] + Ha[12]; supY = Ha[1] * gp[0] + Ha[5] * gp[1] + Ha[9] * gp[2] + Ha[13]; supZ = Ha[2] * gp[0] + Ha[6] * gp[1] + Ha[10] * gp[2] + Ha[14]; }
      }
    }
    // legs
    for (let s = 0; s < 2; s++) {
      const sg = s === 0 ? 1 : -1, hp = s === 0 ? LHP : RHP, hr = s === 0 ? LHR : RHR, kn = s === 0 ? LKN : RKN, ak = s === 0 ? LAN : RAN;
      const Th = Wb(sg > 0 ? BN.thighL : BN.thighR), Sh = Wb(sg > 0 ? BN.shinL : BN.shinR), Ft = Wb(sg > 0 ? BN.footL : BN.footR);
      mT(Th, pel, sg * sk.hipX, SK.hipY, 0); const tw = p[s === 0 ? LTW : RTW]; if (tw !== 0) mRY(Th, Th, sg * tw); mRZ(Th, Th, sg * p[hr]); mRX(Th, Th, -p[hp]); // [anim] leg twist
      mT(Sh, Th, 0, -SK.THIGH, 0); mRX(Sh, Sh, p[kn]);
      mT(Ft, Sh, 0, -SK.SHIN, 0);
      if (c._footLock) { // [anim] feet planted by the animation: world yaw / pitch as solved, not the leg chain's roll
        const fy = c.yaw + p[PYAW] + sg * tw, fp = p[ak] + p[RPITCH], cy = Math.cos(fy) * h, sy = Math.sin(fy) * h, cp = Math.cos(fp), spp = Math.sin(fp);
        Ft[0] = cy; Ft[1] = 0; Ft[2] = -sy; Ft[4] = sy * spp; Ft[5] = cp * h; Ft[6] = cy * spp; Ft[8] = sy * cp; Ft[9] = -spp * h; Ft[10] = cy * cp;
      } else { mRX(Ft, Ft, -(p[kn] - p[hp]) + p[ak]); if (p[hr] !== 0) mRZ(Ft, Ft, -sg * p[hr]); } // [anim] sole level with the ground
    }
    this._face(c, hd);
  }
  // the held weapon at the right hand as it is now (after the character physics moved the arm)
  _drawWeapon(c) {
    const W = c.drawWeapon === false || c.weapon === 'none' ? null : WEAPON_PARTS[c.weapon]; if (!W) return;
    const Ha = Wb(BN.handR); for (let i = 0; i < W.length; i++) { const w = W[i]; E(this.R[w[0]], Ha, w[1], w[2], w[3], w[4], w[5], w[6], w[7]); }
  }
  // the right hand's held-weapon socket: palm origin, +Z down the barrel, +Y up the gun, unit scale
  _socket(c) {
    const H = Wb(BN.handR), h = Math.hypot(H[0], H[1], H[2]) || 1;
    const zx = -H[4] / h, zy = -H[5] / h, zz = -H[6] / h, yx = H[8] / h, yy = H[9] / h, yz = H[10] / h;
    const xx = yy * zz - yz * zy, xy = yz * zx - yx * zz, xz = yx * zy - yy * zx;
    const m = c._sock || (c._sock = new THREE.Matrix4()), e = m.elements;
    e[0] = xx; e[1] = xy; e[2] = xz; e[3] = 0; e[4] = yx; e[5] = yy; e[6] = yz; e[7] = 0; e[8] = zx; e[9] = zy; e[10] = zz; e[11] = 0;
    e[12] = H[12] - H[4] * 0.075; e[13] = H[13] - H[5] * 0.075; e[14] = H[14] - H[6] * 0.075; e[15] = 1;
    c._sockF = G.frame;
    const L = Wb(BN.handL), ml = c._sockL || (c._sockL = new THREE.Matrix4()), el = ml.elements, hl = Math.hypot(L[0], L[1], L[2]) || 1;
    const lzx = -L[4] / hl, lzy = -L[5] / hl, lzz = -L[6] / hl, lyx = L[8] / hl, lyy = L[9] / hl, lyz = L[10] / hl;
    el[0] = lyy * lzz - lyz * lzy; el[1] = lyz * lzx - lyx * lzz; el[2] = lyx * lzy - lyy * lzx; el[3] = 0; el[4] = lyx; el[5] = lyy; el[6] = lyz; el[7] = 0; el[8] = lzx; el[9] = lzy; el[10] = lzz; el[11] = 0; el[12] = L[12] - L[4] * 0.075; el[13] = L[13] - L[5] * 0.075; el[14] = L[14] - L[6] * 0.075; el[15] = 1;
  }
  // final skinning matrices into texture row `row`
  _upload(row, D) {
    const B = this.boneData, o0 = row * ROW * 4, ib = D.ib;
    const W = _W;
    for (let b = 0; b < NB; b++) { // world x inverse bind (both affine), written as three rows
      const a = b * 16, o = o0 + b * 12;
      const a0 = W[a], a1 = W[a + 1], a2 = W[a + 2], a4 = W[a + 4], a5 = W[a + 5], a6 = W[a + 6], a8 = W[a + 8], a9 = W[a + 9], a10 = W[a + 10];
      const i0 = ib[a], i1 = ib[a + 1], i2 = ib[a + 2], i4 = ib[a + 4], i5 = ib[a + 5], i6 = ib[a + 6], i8 = ib[a + 8], i9 = ib[a + 9], i10 = ib[a + 10], i12 = ib[a + 12], i13 = ib[a + 13], i14 = ib[a + 14];
      B[o] = a0 * i0 + a4 * i1 + a8 * i2; B[o + 1] = a0 * i4 + a4 * i5 + a8 * i6; B[o + 2] = a0 * i8 + a4 * i9 + a8 * i10; B[o + 3] = a0 * i12 + a4 * i13 + a8 * i14 + W[a + 12];
      B[o + 4] = a1 * i0 + a5 * i1 + a9 * i2; B[o + 5] = a1 * i4 + a5 * i5 + a9 * i6; B[o + 6] = a1 * i8 + a5 * i9 + a9 * i10; B[o + 7] = a1 * i12 + a5 * i13 + a9 * i14 + W[a + 13];
      B[o + 8] = a2 * i0 + a6 * i1 + a10 * i2; B[o + 9] = a2 * i4 + a6 * i5 + a10 * i6; B[o + 10] = a2 * i8 + a6 * i9 + a10 * i10; B[o + 11] = a2 * i12 + a6 * i13 + a10 * i14 + W[a + 14];
    }
  }
  _params(row, c, D) {
    const B = this.boneData, o = (row * ROW + BONE_TEXELS) * 4, P = D.par;
    for (let i = 0; i < 80; i++) B[o + i] = P[i];
    // dynamic: street lamp, joint bends for folds
    const L = c._lamp; if (L && L.i > 0.001) { B[o + 52] = L.x; B[o + 53] = L.y; B[o + 54] = L.z; B[o + 55] = L.i; B[o + 56] = L.r; B[o + 57] = L.g; B[o + 58] = L.b; } else B[o + 55] = 0;
    B[o + 59] = c.hideHead ? 1 : 0; // a replacement head (hero.js) is attached: fold ours away
    const p = c.pose; B[o + 64] = clamp(p[LEL] / 2, 0, 1); B[o + 65] = clamp(p[REL] / 2, 0, 1); B[o + 66] = clamp(p[LKN] / 2, 0, 1); B[o + 67] = clamp(p[RKN] / 2, 0, 1);
  }
  _push(t, row) { if (t.n < MAXR) t.rows[t.n++] = row; }
  // nearest working street lamp for a character (cached, refreshed a few times a second)
  _lampFor(c, night) {
    let L = c._lamp; if (!L) L = c._lamp = { x: 0, y: 0, z: 0, i: 0, r: 1, g: 0.78, b: 0.5, t: -1 };
    if (night < 0.05 || (G.sky && G.sky.interior)) { L.i = 0; return; }
    if (G.time - L.t > 0.4 + Math.random() * 0.2) {
      L.t = G.time; L.i = 0;
      const gl = G.props && G.props.glows; if (!gl) return;
      if (!this._lampGrid) { const m = new Map(); for (const g of gl) { if (!g.pool) continue; const k = Math.floor(g.x / 20) * 4096 + Math.floor(g.z / 20); let a = m.get(k); if (!a) m.set(k, a = []); a.push(g); } this._lampGrid = m; }
      let best = null, bd = 15 * 15; const cx = Math.floor(c.x / 20), cz = Math.floor(c.z / 20);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = this._lampGrid.get((cx + i) * 4096 + cz + j); if (!a) continue; for (const g of a) { if (!g.alive) continue; const d = (g.x - c.x) ** 2 + (g.z - c.z) ** 2; if (d < bd) { bd = d; best = g; } } }
      if (best) { L.x = best.x; L.y = best.y - 0.2; L.z = best.z; L.i0 = 1; const cc = best.color || 0xffc98a; _c3.setHex(cc); L.r = _c3.r; L.g = _c3.g; L.b = _c3.b; } else L.i0 = 0;
    }
    L.i = (L.i0 || 0) * night * 2.6;
    // in a car with no street lamp near: the instrument glow
    if (c._cabinF === G.frame && c._cabin && L.i < 0.4) { const cb = c._cabin; L.x = cb[0]; L.y = cb[1]; L.z = cb[2]; L.r = 0.62; L.g = 0.74; L.b = 1; L.i = 0.55 * night; L.t = -1; }
  }

  update(dt, cam) {
    const t0 = performance.now();
    const R = this.R, recs = this.recs;
    for (let i = 0; i < recs.length; i++) recs[i].n = 0;
    for (const t of this.tiers) t.n = 0; this.shadowProxy.n = 0;
    for (const k in this.att) this.att[k].n = 0;
    this.U.uTime.value = G.time;
    const QL = G.quality, lite = !!QL.lite; // Lite (lite.js): nearer tiers, a shorter draw distance, and nobody outside the view is posed or drawn
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z, lowQ = this.low, far2 = lite && G.mode === 'play' && !(G.cam && G.cam.mode === 'cine') ? QL.charFar * QL.charFar : lowQ ? 85 * 85 : 140 * 140; // (a cutscene's wide shot keeps Low's reach)
    const zoom = cam.fov ? clamp(50 / cam.fov, 0.7, 2.6) : 1;
    const heroD = (this.hi ? 4.8 : 3.4) * zoom, nearD = (this.hi ? 14 : lite ? QL.charNear : lowQ ? 6 : 9) * zoom, midD = (this.hi ? 50 : lite ? QL.charMid : lowQ ? 26 : 36) * zoom;
    const maxHero = this.tiers[0].mesh ? (this.hi ? 4 : 2) : 0, maxNear = this.hi ? 10 : lite ? (G.mode === 'cutscene' ? 2 : QL.charMaxNear) : lowQ ? 3 : 6;
    if (lite) { _pmL.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _frL.setFromProjectionMatrix(_pmL); }
    const night = G.sky ? (G.sky.lampsOn || 0) : 0;
    const blobs = this.blobs, BM = blobs ? blobs.instanceMatrix.array : null; let bn = 0;
    const kik = dt > 0 ? 1 - Math.exp(-14 * dt) : 1;
    // who is close enough for the near tier
    const L = this.list, near = this._near; near.length = 0;
    for (let i = 0; i < L.length; i++) { const c = L[i]; c._d2 = (c.x - cx) ** 2 + (c.y - cy) ** 2 + (c.z - cz) ** 2; c._tier = 9; if ((c.visible || c._seat) && c._d2 < nearD * nearD) near.push(c); }
    if (near.length > maxNear) near.sort((a, b) => a._d2 - b._d2);
    for (let i = 0; i < near.length && i < maxNear; i++) near[i]._tier = i < maxHero && near[i]._d2 < heroD * heroD ? 0 : 1;
    let row = 0, nN = 0, nM = 0, nF = 0;
    const seats = this._seatPass(dt);
    for (let i = 0; i < L.length; i++) if (L[i]._headNode) L[i]._headNode.visible = false;
    for (let ci = 0; ci < L.length; ci++) {
      const c = L[ci];
      const seat = c._seat && c._seatF === G.frame ? c._seat : null;
      if (c._handIK && c._ikF !== G.frame) c._handIK.w = 0;
      if (!c.visible && !seat) continue;
      const d2 = c._d2;
      if (d2 > (lite && c.isPlayer ? 85 * 85 : far2) || row >= MAXR) continue;
      if (lite && !c.isPlayer && !c._rag && d2 > 9) { _spL.center.set(c.x, c.y + 0.9, c.z); _spL.radius = 2.4; if (!_frL.intersectsSphere(_spL)) continue; } // out of the picture: like someone too far away
      if (c.isPlayer && !c._cast) { c._cast = true; const V = CAST.vincent, l = c.look; for (const k of ['hairStyle', 'beard', 'eyes', 'jacketStyle']) if (l[k] === undefined) l[k] = V[k]; }
      c.animate(dt);
      const lk = c.look, D = derive(lk), h = lk.height || 1;
      // root frame
      if (seat) { mCopy(_R, seat); if (c._cab && !c._rag && c._d2 < 1600) this._fitCrown(c, _R, D, dt); } // (past 40 m the last fit holds)
      else {
        const p = c.pose, ycos = Math.cos(c.yaw), ysin = Math.sin(c.yaw);
        _R[0] = ycos * h; _R[1] = 0; _R[2] = -ysin * h; _R[3] = 0; _R[4] = 0; _R[5] = h; _R[6] = 0; _R[7] = 0; _R[8] = ysin * h; _R[9] = 0; _R[10] = ycos * h; _R[11] = 0; _R[12] = c.x; _R[13] = c.y + p[YOFF]; _R[14] = c.z; _R[15] = 1;
        if (p[RPITCH] !== 0) mRX(_R, _R, p[RPITCH]);
        if (p[RROLL] !== 0) mRZ(_R, _R, p[RROLL]);
      }
      c._ikw += ((c._ikWant !== undefined ? (c.weapon !== 'none' && WEAPON_SHAPES[c.weapon] ? c._ikWant : 0) : c.weapon !== 'none' && WEAPON_SHAPES[c.weapon] && WEAPON_SHAPES[c.weapon].grip && (WEAPON_SHAPES[c.weapon].two ? SUPPORT[c.anim] : AIMING[c.anim]) ? 1 : 0) - c._ikw) * kik; // [anim] the animation decides the support hand
      if (c._rag && seat) this.phys.stop(c, 0);
      if (c._rag) { this.phys.frame(c, dt, D, _R, _W); mT(_t2, Wb(BN.chest), 0, -SK.chestY, 0); } // the physics drives the skeleton
      else {
        this._skeleton(c, _R, D);
        if (seat && c._eyeT > 0) { const H = Wb(BN.head), err = H[13] + H[5] * 0.085 - c._vy0 - c._eyeT; c._sdrop = clamp((c._sdrop || 0) + err * 0.5, 0, 0.09); }
      }
      { const SKT = c.sockets; if (SKT) { SKT.torso.set(_t2); SKT.hand[0].set(Wb(BN.handL)); SKT.hand[1].set(Wb(BN.handR)); SKT.frame = G.frame; } } // HOOK(npc): torso / hand frames for held props (pedprops.js)
      // track speed for the ragdoll's initial velocity, and the held-weapon socket
      if (dt > 0) { c._vx = (c.x - (c._px ?? c.x)) / dt; c._vz = (c.z - (c._pz ?? c.z)) / dt; if (Math.abs(c._vx) > 30 || Math.abs(c._vz) > 30) c._vx = c._vz = 0; } c._px = c.x; c._pz = c.z;
      this._socket(c);
      if (c._headNode) { const n = c._headNode, e = n.matrix.elements, H = Wb(BN.head); for (let i = 0; i < 16; i++) e[i] = H[i]; n.matrixWorldNeedsUpdate = true; n.visible = true; n.userData.frame = G.frame; }
      if (!Number.isFinite(_W[BN.head * 16 + 12] + _W[BN.handL * 16 + 13] + _W[BN.footR * 16 + 14])) { c.pose.set(c.tgt); continue; } // never upload a broken pose
      this._lampFor(c, night);
      this._upload(row, D); this._params(row, c, D);
      const tier = c._tier <= 1 ? c._tier : d2 < midD * midD ? 2 : 3;
      this._push(this.tiers[tier], row); this._push(this.shadowProxy, row);
      if (tier <= 1) nN++; else if (tier === 2) nM++; else nF++;
      if (tier < 3 || d2 < (lite ? QL.charAtt * QL.charAtt : 70 * 70)) this._attachments(c, lk, D, row, tier, lite && tier === 3 && d2 > QL.charAttFar * QL.charAttFar);
      this._props(c, lk, D, tier);
      if (blobs && bn < MAXR && !NO_BLOB[c.anim] && !seat) { const o = bn * 16, s = (c.anim === 'dead' ? 1.6 : 1.1) * h, ycos = Math.cos(c.yaw), ysin = Math.sin(c.yaw); BM[o] = s; BM[o + 1] = 0; BM[o + 2] = 0; BM[o + 3] = 0; BM[o + 4] = 0; BM[o + 5] = 1; BM[o + 6] = 0; BM[o + 7] = 0; BM[o + 8] = 0; BM[o + 9] = 0; BM[o + 10] = s; BM[o + 11] = 0; BM[o + 12] = c.x - (c.anim === 'dead' ? ysin * 0.8 * c.deathDir : 0); BM[o + 13] = c.y + 0.03; BM[o + 14] = c.z - (c.anim === 'dead' ? ycos * 0.8 * c.deathDir : 0); BM[o + 15] = 1; bn++; }
      row++;
    }
    // upload
    if (row > 0) this.boneTex.needsUpdate = true;
    const fin = (t) => { const g = t.mesh.geometry; g.instanceCount = t.n; t.mesh.visible = t.n > 0; if (t.n) t.attr.needsUpdate = true; };
    for (const t of this.tiers) if (t.mesh) fin(t); fin(this.shadowProxy);
    for (const k in this.att) fin(this.att[k]);
    for (let i = 0; i < recs.length; i++) { const r = recs[i], im = r.im; im.count = r.n; im.visible = r.n > 0; if (r.n > 0) { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; } }
    if (blobs) { blobs.count = bn; blobs.visible = bn > 0; blobs.instanceMatrix.needsUpdate = true; }
    this.phys.endFrame(dt);
    this.drawn = row; this.seated = seats;
    const S = this.stats; S.near = nN; S.mid = nM; S.far = nF; S.seated = seats; S.ms = S.ms * 0.9 + (performance.now() - t0) * 0.1;
  }

  // ---- people in vehicles: seat frames for drivers and passengers hidden by the vehicle code
  _seatPass(dt) {
    const V = G.vehicles; if (!V || !V.list) return 0;
    let n = 0; const cam = G.camera, cx = cam.position.x, cz = cam.position.z, T = G.time;
    for (const v of V.list) {
      if (v.hidden || v.exploded) continue;
      if ((v.x - cx) ** 2 + (v.z - cz) ** 2 > 90 * 90) continue;
      const g = V.geo && V.geo[v.type]; if (!g) continue;
      const bike = v.s.kind === 'bike';
      if (!v.driver && !v.passengers.length) continue;
      // the body matrix exactly as the vehicle renderer builds it
      const lt = v.landedT !== undefined ? T - v.landedT : 9, heave = (lt < 0.8 ? -0.07 * Math.exp(-6 * lt) * Math.cos(17 * lt) : 0) + (v.onGround ? 0 : 0.04);
      _e4.set(v.pitch + (v.bodyPitch || 0), v.yaw, v.roll + (v.bodyRoll || 0)); _q4.setFromEuler(_e4); _p4.set(v.x, v.y + heave, v.z); _s4.set(1, 1, 1); _m4.compose(_p4, _q4, _s4);
      const occ = (ped, k, driver) => {
        if (!ped) return; const c = ped === 'player' ? G.player.ch : ped.ch; if (!c) return;
        if (c.visible) { // a rider placed by the player / ped code: just put the hands on the grips
          if (bike && driver && c.anim === 'ride') { const ik = c._handIK || (c._handIK = { L: [0, 0, 0], R: [0, 0, 0], w: 0, roll: 0 }); const st = clamp(v.steer || 0, -1, 1) * 0.25; for (let sd = -1; sd <= 1; sd += 2) { const tgt = sd > 0 ? ik.L : ik.R; _v4.set(sd * 0.27 * Math.cos(st) + 0.0, 0.965, 0.37 - sd * 0.27 * Math.sin(st)).applyMatrix4(_m4); tgt[0] = _v4.x; tgt[1] = _v4.y; tgt[2] = _v4.z; } ik.w = Math.min(1, ik.w + dt * 6); ik.roll = 0.2; c._ikF = G.frame; }
          return;
        }
        if (!this.list.includes(c)) return;
        // a passenger without a seat of their own rides out of sight (never stacked into someone else's seat)
        const seat = bike ? [0, 0.86, -0.72, 1] : k < g.seats.length ? g.seats[k] : null; if (!seat) return;
        const occF = seat[3] || 1;
        const dead = ped !== 'player' && ped.dead;
        if (!dead) c.anim = bike ? 'ride' : driver ? 'drive' : (c.anim === 'sitTalk' ? 'sitTalk' : 'sit');
        // headroom: a recline picked against the roof over this seat for this person's head (hair and hat included),
        // then the head measured every frame (_fitCrown) and the hip sunk / the frame scaled a touch if it still reaches the liner
        const h = (c.look.height || 1) * (bike ? 1 : c._seatS || 1);
        if (bike || !g.cabin) { c._cab = null; c._recline = bike ? 0 : Math.max(0, Math.acos(clamp((0.84 * occF - 0.1 - 0.03 * h) / (0.8 * h), 0.35, 1)) - 0.12); }
        else { c._cab = g.cabin; c._recline = this._recFor(c, g, seat, k, h, driver); }
        const S = c._seat || (c._seat = new Float32Array(16));
        // seat frame: hip point on the cushion; the root sits below it by the pose's hip height
        const e = _m4.elements; for (let i = 0; i < 16; i++) S[i] = e[i];
        const hipH = (c.pose[HIP] + 0.025) * h;
        // eyes about 60% of the way up the side window (cars): a feedback drop measured from last frame's head
        let eyeT = -1; if (!bike && g.kind === 'car' && g.steer) { const lo = g.steer[1] + 0.115, hi = (v.s.H || 1.4) - 0.145; if (hi > lo + 0.08) eyeT = lo + 0.6 * (hi - lo); }
        c._eyeT = eyeT; c._vy0 = _m4.elements[13];
        mT(S, S, seat[0], seat[1] - hipH + 0.03 * h - Math.max(eyeT > 0 ? c._sdrop || 0 : 0, c._cab ? c._sdropC || 0 : 0), seat[2] - 0.03);
        for (let i = 0; i < 12; i++) if ((i & 3) !== 3) S[i] *= h;
        if (c._cab) { if (c._seatF < G.frame - 1) { c._sdropC = 0; c._seatS = 1; } mInvRigid(c._vinv || (c._vinv = new Float32Array(16)), e); } // vehicle space, for the head check
        c._seatF = G.frame; c._ikF = G.frame; c.x = S[12]; c.z = S[14]; c.y = S[13];
        // a soft glow from the dash, so faces still read through the glass at night
        if (!bike) { const cb = c._cabin || (c._cabin = [0, 0, 0]); _v4.set(seat[0] * 0.6, seat[1] + 0.5 * h, seat[2] + 0.62).applyMatrix4(_m4); cb[0] = _v4.x; cb[1] = _v4.y; cb[2] = _v4.z; c._cabinF = G.frame; }
        // hands on the wheel (drivers of cars) or the bars
        const W = bike ? [0, 0.965, 0.37] : g.steer; const ik = c._handIK || (c._handIK = { L: [0, 0, 0], R: [0, 0, 0], w: 0, roll: 0 });
        if (driver && W && !dead) {
          const st = clamp(v.steer || 0, -1, 1) * (bike ? 0.2 : 1.6), rad = bike ? 0.27 : 0.175;
          for (let sd = -1; sd <= 1; sd += 2) { const a = sd * (Math.PI / 2 - 0.25) + st; const lx = W[0] + (bike ? sd * rad : Math.sin(a) * rad), ly = W[1] + (bike ? 0 : Math.cos(a) * rad * 0.913), lz = W[2] + (bike ? 0 : Math.cos(a) * rad * 0.408); _v4.set(lx, ly, lz).applyMatrix4(_m4); const tgt = sd > 0 ? ik.L : ik.R; tgt[0] = _v4.x; tgt[1] = _v4.y; tgt[2] = _v4.z; }
          ik.w = Math.min(1, ik.w + dt * 6); ik.roll = bike ? 0.3 : 0.6;
        } else ik.w = 0;
        n++;
      };
      occ(v.driver, 0, true);
      for (let k = 0; k < v.passengers.length; k++) { const p = v.passengers[k]; occ(p, p.seat || k + 1, false); }
    }
    return n;
  }

  // ---- hair, beard, hat, glasses and garment shells
  _attachments(c, lk, D, row, tier, hairOnly = false) { // (hairOnly: Lite, far tier past ~20 m: no hat, glasses or garment shells)
    const A = this.att, I = this.item;
    if (!D.att) {
      const list = []; D.att = list; let mH = 0, mG = 0, mHf = 0, mGf = 0;
      const use = (k) => { const it = I[k]; if (!it) { if (A[k]) list.push(k); return; } const b = 1 << it.bit; if (it.grp === 'garm') { mG |= b; if (it.far) mGf |= b; } else { mH |= b; if (it.far) mHf |= b; } };
      const hatHex = lk.hat || 0, hat = hatHex ? (lk.hatStyle || 'cap') : '', hst = lk.hairStyle || D.hair;
      if (!lk.mask && !lk.bald && hst !== 'bald' && !lk.hood) {
        let key = 'hair_' + hst;
        if (hat && hat !== 'hood' && !(hst === 'long' || hst === 'bob' || hst === 'ponytail')) key = hst === 'buzz' ? 'hair_buzz' : 'hair_sides';
        if (hat === 'helmet' || hat === 'hardhat') key = hst === 'long' || hst === 'ponytail' ? 'hair_ponytail' : 'hair_sides';
        use(A[key] ? key : 'hair_short');
      }
      if (!lk.mask && lk.beard && lk.beard !== 'stubble') use('beard_' + lk.beard);
      if (lk.hood) use('hat_hood'); else if (hat) use('hat_' + hat);
      if (lk.glasses === 'shades') use('glasses_shades'); else if (lk.glasses) use('glasses_clear');
      if (lk.goggles) use('glasses_goggles');
      if (D.skirt) use(lk.dress ? 'garm_dress' : 'garm_skirt');
      if (D.jKind === 4) use('garm_coat');
      if (D.sKind === 2 && D.jKind !== 6 && !lk.mask) use('garm_collar');
      if (D.jKind === 2 || D.jKind === 4) use('garm_lapels');
      else if (D.jKind === 1 || D.jKind === 3 || D.jKind === 7) use('garm_jcollar');
      if (lk.tie) use('garm_tie');
      if (D.jKind === 6 && !lk.hood) use('garm_hood');
      if (D.par[31] === 2) use('garm_armor');
      D.mH = mH; D.mG = mG; D.mHf = mHf; D.mGf = mGf;
    }
    const hideH = !!c.hideHead;
    if (!hideH) for (let i = 0; i < D.att.length; i++) this._push(A[D.att[i]], row);
    const mH = hideH || hairOnly ? 0 : tier === 3 ? D.mHf : D.mH, mG = hairOnly ? 0 : tier === 3 ? D.mGf : D.mG, o = (row * ROW + BONE_TEXELS) * 4;
    this.boneData[o + 73] = mH; this.boneData[o + 74] = mG;
    if (mH) { if (A.grp_face && (mH & this._faceBits)) this._push(A.grp_face, row); if (A.grp_head && (mH & this._headBits)) this._push(A.grp_head, row); }
    if (mG && A.grp_garm) this._push(A.grp_garm, row);
  }
  // ---- rigid props: weapons are drawn in _skeleton; here badges, belts, packs, watches, chains, pads
  _props(c, lk, D, tier) {
    if (tier === 3) return;
    const R = this.R, tor = _t2, bw = 1 + 0.12 * Math.max(0, D.fat), fem = !!lk.female;
    if (lk.badge) E(R.box, Wb(BN.chest), 0.075 * bw, 0.135, 0.118 * bw + (lk.jacket ? 0.02 : 0) + (lk.vest ? 0.03 : 0), 0.03, 0.036, 0.008, 0xd8b040);
    if (lk.pin) E(R.box, Wb(BN.chest), 0.095 * bw, 0.17, 0.13 * bw, 0.014, 0.014, 0.008, lk.pin);
    if (lk.epaulettes) for (let s = -1; s <= 1; s += 2) E(R.box, tor, s * D.sk.shX * 0.8, 0.49, -0.005, 0.085, 0.012, 0.05, lk.epaulettes);
    if (lk.chain) { mT(_t, Wb(BN.neck), 0, -0.03, 0.01); mRX(_t, _t, 1.9); E(R.ring, _t, 0, 0, 0, 0.17 * (fem ? 0.9 : 1) * bw, 0.2, 0.19, lk.chain); }
    if (lk.pack) { E(R.rbox, Wb(BN.chest), 0, 0.05, -0.17 * bw, 0.27 * bw, 0.36, 0.15, lk.pack); for (let s = -1; s <= 1; s += 2) E(R.box, tor, s * 0.11 * bw, 0.36, 0.0, 0.035, 0.32, 0.27 * bw, lk.pack, 0.8); }
    if (lk.watch && tier <= 1) E(R.cyl, Wb(BN.farmL), 0, -SK.FARM + 0.025, 0, 0.062, 0.02, 0.066, lk.watch);
    // police kit: a radio clipped high on the left chest, a name tag, shoulder patches, the cap badge; plain clothes
    // carry the badge on the belt beside a holster
    if (lk.radio) { const ch = Wb(BN.chest); E(R.rbox, ch, 0.085 * bw, 0.175, 0.118 * bw + (lk.vest ? 0.03 : 0), 0.034, 0.058, 0.022, 0x121214); E(R.cyl, ch, 0.095 * bw, 0.215, 0.118 * bw + (lk.vest ? 0.03 : 0), 0.008, 0.03, 0.008, 0x0c0c0c); }
    if (lk.nameTag) E(R.box, Wb(BN.chest), -0.08 * bw, 0.135, 0.118 * bw + (lk.vest ? 0.03 : 0), 0.05, 0.012, 0.005, 0xc8c8c4);
    if (lk.patches && tier <= 2) for (let s = -1; s <= 1; s += 2) E(R.sphere, Wb(s > 0 ? BN.uarmL : BN.uarmR), s * 0.052, -0.07, 0.0, 0.012, 0.075, 0.06, lk.patches);
    if (lk.hat && lk.hatStyle === 'police' && !c.hideHead) E(R.box, Wb(BN.head), 0, 0.172, 0.098, 0.024, 0.028, 0.008, 0xd8b040);
    if (lk.beltBadge) { const pel = Wb(BN.pelvis); E(R.box, pel, 0.085 * bw, 0.03, 0.112 * bw, 0.032, 0.038, 0.008, 0xd8b040); }
    if (lk.holster) { const pel = Wb(BN.pelvis); E(R.rbox, pel, -0.155 * bw, -0.03, 0.03, 0.04, 0.12, 0.08, 0x101012); }
    if (lk.duty || lk.belt) { const pel = Wb(BN.pelvis); E(R.cyl, pel, 0, 0.03, 0.002, 0.31 * bw * (fem ? 1.05 : 1), 0.038, 0.215 * bw, lk.belt || 0x141416); E(R.box, pel, 0, 0.03, 0.106 * bw, 0.034, 0.03, 0.012, 0xb0a070); }
    if (lk.duty) { const pel = Wb(BN.pelvis); E(R.rbox, pel, -0.16 * bw, -0.02, 0.02, 0.045, 0.13, 0.085, 0x101012); E(R.rbox, pel, 0.152 * bw, 0.0, 0.05, 0.04, 0.07, 0.06, 0x101012); E(R.rbox, pel, 0.09 * bw, 0.01, -0.105 * bw, 0.06, 0.07, 0.04, 0x101012); }
    if (lk.pads) { for (let s = -1; s <= 1; s += 2) { E(R.sphere, Wb(s > 0 ? BN.shinL : BN.shinR), 0, -0.01, 0.05, 0.12, 0.14, 0.09, 0x2e3640); E(R.sphere, Wb(s > 0 ? BN.farmL : BN.farmR), 0, 0.0, -0.035, 0.1, 0.1, 0.08, 0x2e3640); } }
  }
}

// ---- headroom in vehicles: the top of a seated head (hair and hat included) is kept under the cabin's liner
const ROOF_MARGIN = 0.012, MAX_SINK = 0.1, _hP = new Float32Array(16), _hS = new Float32Array(16), _hC = new Float32Array(16), _hN = new Float32Array(16), _hH = new Float32Array(16);
// the top of a head as a few points: in each of 8 sectors round the crown the highest and the outermost of everything
// within 6 cm of the top (and the highest overall)
function capPoints(pts) {
  if (!pts.length) return pts;
  let my = -9, cz = 0; for (const q of pts) { if (q[1] > my) my = q[1]; cz += q[2]; } cz /= pts.length;
  const hi = new Array(8).fill(null), far = new Array(8).fill(null), out = []; let top = null;
  for (const q of pts) {
    if (q[1] < my - 0.06) continue; if (!top || q[1] > top[1]) top = q;
    const k = Math.floor((Math.atan2(q[0], q[2] - cz) / (Math.PI * 2) + 0.5) * 8) & 7, r = Math.hypot(q[0], q[2] - cz);
    if (!hi[k] || q[1] > hi[k][1]) hi[k] = q; if (!far[k] || r > far[k][3]) far[k] = [q[0], q[1], q[2], r];
  }
  if (top) out.push(top); for (let k = 0; k < 8; k++) { if (hi[k]) out.push(hi[k]); if (far[k]) out.push([far[k][0], far[k][1], far[k][2]]); }
  return out;
}
Object.assign(CharBatch.prototype, {
  // the highest point of this person's head in the head frame (height 1): skull, hair style, hat; the close-up hero head
  // when one is attached. Measured once per attachment from the built geometry.
  _crown(c, D) {
    if (c._crA === D.att && c._crM === D.mH && c._crH === !!c.hideHead && c._crV) return c._crV; // the same head as last time
    c._crA = D.att; c._crM = D.mH; c._crH = !!c.hideHead;
    const T = this._tops || (this._tops = this._buildTops());
    let pts = T.head.slice();
    if (D.att) { for (const k of D.att) if (T[k]) pts = pts.concat(T[k]); } else pts = pts.map((q) => [q[0], q[1] + 0.03, q[2]]); // not drawn yet: allow for hair
    if (D.mH) for (const k in this.item) { const it = this.item[k]; if (T[k] && it.grp === 'head' && (D.mH & (1 << it.bit))) pts = pts.concat(T[k]); }
    if (c.hideHead && G.heroes && G.heroes.crownOf) { const hc = G.heroes.crownOf(c); if (hc) pts = pts.concat(hc); }
    c._crV = capPoints(pts); return c._crV;
  },
  _buildTops() {
    const hb = HEAD_BASE[1], T = {};
    const cap = (geo, pick) => { const p = geo.attributes.position.array, out = []; for (let i = 0; i < p.length / 3; i++) { if (pick && !pick(i)) continue; out.push([p[i * 3], p[i * 3 + 1] - hb, p[i * 3 + 2]]); } return capPoints(out); };
    const g = this.tiers[1].mesh.geometry, ap = g.attributes.aPart.array;
    T.head = cap(g, (i) => ap[i * 4 + 1] > 0.5 && ap[i * 4] < 0.5); if (!T.head.length) T.head = [[0, 0.2, -0.01]];
    for (const k in this.att) { const a = this.att[k]; if (!a.mesh || !/^hair_/.test(k)) continue; const t = cap(a.mesh.geometry); if (t.length) T[k] = t; }
    const gh = this.att.grp_head; if (gh && gh.mesh) { const it = gh.mesh.geometry.attributes.aItem.array; for (const k in this.item) { const I = this.item[k]; if (I.grp !== 'head') continue; const t = cap(gh.mesh.geometry, (i) => Math.abs(it[i] - I.bit) < 0.1); if (t.length) T[k] = t; } }
    return T;
  },
  // the recline for this seat and this head: as the seat is raked if the roof clears it, else the nearest that does
  // (or the best there is), from the seated chain (pelvis, spine, chest, neck, head as _skeleton builds it)
  _recFor(c, g, seat, k, h, driver) {
    const D = derive(c.look), cr = this._crown(c, D), sunk = Math.round(Math.max(c._eyeT > 0 ? c._sdrop || 0 : 0, c._sdropC || 0) * 50) / 50;
    if (c._rfG === g && c._rfK === k && c._rfC === cr && c._rfH === h && c._rfD === driver && c._rfS === sunk) return c._rfR;
    // the chain model runs a few cm high (the live pose settles lower); the measured check in _fitCrown sinks what is left
    const cab = g.cabin, s0 = driver ? -0.12 : 0.05, rec0 = seat[4] ?? 0.32, py0 = seat[1] + 0.03 * h - sunk - 0.03, pz0 = seat[2] - 0.03, x0 = seat[0];
    const clear = (r) => {
      const s = s0 - r, hp = 0.75 * r, a = s + hp;
      const pz = pz0 + h * (0.22 * Math.sin(s / 2) + 0.3 * Math.sin(s) + 0.1 * Math.sin(s + 0.45 * hp)), py = py0 + h * (0.22 * Math.cos(s / 2) + 0.3 * Math.cos(s) + 0.1 * Math.cos(s + 0.45 * hp));
      let m = 9;
      for (const q of cr) { const yy = q[1], zz = q[2], y = py + h * (yy * Math.cos(a) - zz * Math.sin(a)), z = pz + h * (yy * Math.sin(a) + zz * Math.cos(a)); m = Math.min(m, cab.roofIn(x0 + h * q[0], z) - ROOF_MARGIN - y, (z - h * 0.03) - cab.back); }
      return m;
    };
    let best = rec0, bc = clear(rec0);
    if (bc < 0) for (let d = 0.05; d <= 0.5; d += 0.05) { let hit = false; for (const r of [rec0 + d, rec0 - d]) { if (r < 0.12 || r > 0.7) continue; const cl = clear(r); if (cl >= 0 && !hit) { best = r; bc = cl; hit = true; } else if (!hit && cl > bc) { best = r; bc = cl; } } if (hit) break; }
    c._rfG = g; c._rfK = k; c._rfC = cr; c._rfH = h; c._rfD = driver; c._rfS = sunk; c._rfR = best; c._rfP = bc;
    return best;
  },
  // every frame, before the skeleton: where this pose puts the top of the head, in vehicle space; anything above the
  // liner sinks the hip that far now (and stays sunk), and if the sink runs out the seated frame shrinks a little
  _fitCrown(c, R, D, dt) {
    const p = c.pose, cr = this._crown(c, D), cab = c._cab, V = c._vinv;
    mT(_hP, R, p[PX], p[HIP] + 0.025, p[PZ]); mRY(_hP, _hP, p[PYAW]); mRZ(_hP, _hP, p[PROLL]);
    mRY(_hS, _hP, p[SYAW] * 0.5); mRX(_hS, _hS, p[SPITCH] * 0.5); mRZ(_hS, _hS, p[SROLL] * 0.5);
    mT(_hC, _hS, 0, SK.chestY, 0); mRY(_hC, _hC, p[SYAW] * 0.5); mRX(_hC, _hC, p[SPITCH] * 0.5); mRZ(_hC, _hC, p[SROLL] * 0.5);
    mT(_hC, _hC, 0, -SK.chestY, 0);
    mT(_hN, _hC, 0, SK.neckY, 0); mRY(_hN, _hN, p[HYAW] * 0.45); mRX(_hN, _hN, p[HPITCH] * 0.45); mRZ(_hN, _hN, p[HROLL] * 0.45);
    mT(_hH, _hN, 0, SK.headY, 0); mRY(_hH, _hH, p[HYAW] * 0.55); mRX(_hH, _hH, p[HPITCH] * 0.55); mRZ(_hH, _hH, p[HROLL] * 0.55);
    let err = -9;
    for (const q of cr) {
      const hx = q[0], hy = q[1], hz = q[2];
      const wx = _hH[0] * hx + _hH[4] * hy + _hH[8] * hz + _hH[12], wy = _hH[1] * hx + _hH[5] * hy + _hH[9] * hz + _hH[13], wz = _hH[2] * hx + _hH[6] * hy + _hH[10] * hz + _hH[14];
      const lx = V[0] * wx + V[4] * wy + V[8] * wz + V[12], ly = V[1] * wx + V[5] * wy + V[9] * wz + V[13], lz = V[2] * wx + V[6] * wy + V[10] * wz + V[14];
      err = Math.max(err, ly - (cab.roofIn(lx, lz) - ROOF_MARGIN));
    }
    c._roofGap = -err; // for tests: clearance between the head and the liner margin this frame
    if (err > 0.002) {
      const sink = Math.min(err, MAX_SINK - (c._sdropC || 0));
      if (sink > 0) { c._sdropC = (c._sdropC || 0) + sink; const ux = R[4], uy = R[5], uz = R[6], ul = Math.hypot(ux, uy, uz) || 1; R[12] -= ux / ul * sink; R[13] -= uy / ul * sink; R[14] -= uz / ul * sink; }
      if (err - Math.max(0, sink) > 0.003) c._seatS = Math.max(0.9, (c._seatS || 1) - 0.006); // out of room to sink: a slightly smaller frame from next frame
    } else if (err < -0.025 && dt > 0) { if (c._sdropC > 0) c._sdropC = Math.max(0, c._sdropC - dt * 0.04); else if ((c._seatS || 1) < 1) c._seatS = Math.min(1, c._seatS + dt * 0.02); }
  },
  // the face rig from a head frame (shared by the animated skeleton and the ragdoll)
  _face(c, hd) {
    const jaw = Wb(BN.jaw); mT(jaw, hd, FP.jaw[0], FP.jaw[1], FP.jaw[2]); mRX(jaw, jaw, c._jaw);
    const sm2 = c._smile, mo = c._mouth, bt = c._bt, br = c._br, lr = c._lipR || 0, lw = c._lipW || 0; // lip-sync visemes: round (o, u, w) pulls the corners in and forward, wide (e, i) out
    for (let si = 0; si < 2; si++) {
      const s = si === 0 ? 1 : -1, L = s > 0;
      mT(Wb(L ? BN.cornerL : BN.cornerR), hd, s * (FP.corner[0] + 0.0035 * Math.max(0, sm2) - 0.0025 * mo + 0.0032 * lw - 0.0055 * lr), FP.corner[1] + 0.0038 * sm2 - 0.0012 * mo + 0.0007 * lw, FP.corner[2] - 0.002 * Math.max(0, sm2) + 0.0024 * lr - 0.0008 * lw);
      mT(Wb(L ? BN.cheekL : BN.cheekR), hd, s * FP.cheek[0], FP.cheek[1] + 0.003 * Math.max(0, sm2), FP.cheek[2] + 0.0015 * Math.max(0, sm2));
      mT(Wb(L ? BN.browInL : BN.browInR), hd, s * (FP.browIn[0] - 0.002 * Math.max(0, bt)), FP.browIn[1] - 0.011 * bt + br * 0.9, FP.browIn[2] + 0.001 * Math.max(0, bt));
      mT(Wb(L ? BN.browOutL : BN.browOutR), hd, s * FP.browOut[0], FP.browOut[1] + 0.004 * bt + br * 0.9, FP.browOut[2]);
      const lid = Wb(L ? BN.lidL : BN.lidR); mT(lid, hd, s * FP.eye[0], FP.eye[1], FP.eye[2]); mRX(lid, lid, Math.min(0.66, c._lidA + 0.045)); // a relaxed lid rests on the top of the iris
      const eye = Wb(L ? BN.eyeL : BN.eyeR); mT(eye, hd, s * FP.eye[0], FP.eye[1], FP.eye[2]); mRY(eye, eye, c._eyeX * 0.9 + s * 0.02 * c._conv); mRX(eye, eye, -c._eyeY);
    }
  },
});
