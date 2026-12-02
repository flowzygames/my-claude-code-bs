// Procedural humanoids. Every person in the city is one continuous, skinned body (charmesh.js) drawn with GPU skinning:
// bone matrices for all characters go into one float texture each frame and a handful of instanced meshes read them
// (three body detail tiers, hair styles, beards, hats, glasses, garments), so a crowd costs a fixed number of draws.
// Clothing, skin, faces and eyes are shaded procedurally (charshade.js).
// Animation is procedural: pose targets per state, analytic leg IK for the gaits, gesture / face / look-at overlays.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, lerp, TAU, wrapAngle, smoothstep as sm } from '../util.js';
import { TEX } from '../world/textures.js';
import { NB, BN, SK, FP, skel, bindPose, buildBody, mT, mRX, mRY, mRZ, mMul, mInvRigid, mCopy } from './charmesh.js';
import { buildAttachments, ATT } from './charatt.js';
import { charMaterial, charDepthMaterial, ROW, BONE_TEXELS } from './charshade.js';
import { installRagdolls } from './charrag.js';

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
  saintyoung: { skin: 0xe0ac80, hair: 0x1a1410, shirt: 0x2a2a30, jacket: 0x16161a, pants: 0x16161a, shoes: 0x101010, sleeves: true, female: false, height: 1.05, bulk: 1.08, hat: 0, hairStyle: 'short', beard: 'stubble', jacketStyle: 'bomber', eyes: 0x5a7a9a, gloves: 0x101012 },
  dannyyoung: { skin: 0xd9a57a, hair: 0x2c1e14, shirt: 0x8a2a2a, jacket: 0x2a2a30, pants: 0x2a3a5a, shoes: 0xe8e8e8, sleeves: true, female: false, height: 0.96, bulk: 0.88, hat: 0x2a2a30, hatStyle: 'beanie', hairStyle: 'curly', jacketStyle: 'hoodie', eyes: 0x4a5a4a },
  kessler: { skin: 0xf4d4b8, hair: 0xd0b070, shirt: 0xf8f8f8, jacket: 0xc83a32, pants: 0x1c1c22, shoes: 0xf0f0f0, sleeves: true, female: false, height: 1.0, bulk: 0.92, hat: 0, hairStyle: 'slick', jacketStyle: 'track', track: true, eyes: 0x5a7a9a, glasses: 'shades', freckles: 0.5 },
  pruitt: { skin: 0xf0c8a0, hair: 0x6a4a2a, shirt: 0x1c2a4a, jacket: 0, pants: 0x141c2e, shoes: 0x101010, sleeves: false, female: false, height: 1.02, bulk: 1.22, hat: 0x141c2e, hatStyle: 'police', hairStyle: 'short', beard: 'moustache', badge: true, belt: 0x101012, duty: true, tucked: true, top: 'shirt', belly: 0.9, boots: true, glasses: 'shades' },
};
G.castLook = (id) => { const l = CAST[String(id).toLowerCase()]; return l ? { ...l } : undefined; };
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
    this._mouth = 0; this._blinkT = 1 + Math.random() * 4; this._blink = 0; this._lid = 1; this._bt = 0; this._br = 0; this._smile = 0.08; this._gw = 0; this._gn = ''; this._eyeX = 0; this._eyeY = 0; this._ikw = 0;
    this._lidA = 0; this._jaw = 0; this._conv = 0; this._recline = 0; this._handIK = null; this._seat = null; this._seatF = -1; this._ikF = -1;
  }
  setPoseInstant() { this.animate(0.016); this.pose.set(this.tgt); }
  // physics ragdoll from the current pose. o = { ix, iy, iz (m/s), px, py, pz (world hit point), kind: 'bullet' | 'explosion' |
  // 'car' | 'fall' | 'melee', bone? }. Returns false when this body cannot ragdoll (too far away): keep the 'dead' animation then.
  startRagdoll(o = {}) { return G.chars && G.chars.startRagdoll ? G.chars.startRagdoll(this, o) : false; }
  // end it (getting back up): blends from the lying pose into the animation
  stopRagdoll(blend = 0.35) { if (this._rag && G.chars) G.chars.ragStop(this, blend); }
  get ragdolling() { return !!this._rag && !this._rag.frozen && !this._rag.out; }
  get ragdoll() { return !!this._rag && !this._rag.out; }
  // where the body lies ({ x, y, z } of the pelvis), or null
  ragdollPos() { return this._rag ? this._rag : null; }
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
        if (this._recline > 0) { t[SPITCH] -= this._recline; t[HPITCH] += this._recline * 0.75; t[HIP] -= this._recline * 0.06; }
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
    let eyeX = 0, eyeY = 0;
    if (this.lookAt && a !== 'dead' && a !== 'ragdoll') {
      const L = this.lookAt, dx = L.x - this.x, dz = L.z - this.z, d = Math.hypot(dx, dz);
      if (d > 0.05) {
        const rel = clamp(wrapAngle(Math.atan2(dx, dz) - this.yaw) - (t[PYAW] + t[SYAW]), -1.5, 1.5), hy = clamp(rel * 0.82, -1.15, 1.15);
        t[HYAW] = hy; eyeX = clamp(rel - hy, -0.5, 0.5);
        const dy = (L.y ?? this.y + 1.6) - (this.y + (t[HIP] + 0.74) * (lk.height || 1));
        const want = -Math.atan2(dy, d); t[HPITCH] = clamp(want * 0.85, -0.55, 0.6) - t[SPITCH] * 0.7; eyeY = clamp(-(want - t[HPITCH] - t[SPITCH]) * 0.5, -0.25, 0.25);
      }
    }
    if (!this.lookAt) { const sac = Math.sin(tm * 0.37 + v * 11) * Math.sin(tm * 0.21); eyeX = Math.abs(sac) > 0.6 ? Math.sign(sac) * 0.12 : 0; }
    this._eyeX += (eyeX - this._eyeX) * (dt > 0 ? 1 - Math.exp(-14 * dt) : 1);
    this._eyeY += (eyeY - this._eyeY) * (dt > 0 ? 1 - Math.exp(-14 * dt) : 1);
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
    this._lidA = clamp((1 - this._lid) * 0.64, -0.2, 0.66);
    let talk = this.talk || 0;
    if (mouth || TALKY[a]) { // ambient chatter: phrases with pauses
      const on = Math.sin(tm * 0.6 + v * 20) > -0.25 ? 1 : 0; talk = Math.max(talk, on * (0.25 + 0.75 * Math.abs(Math.sin(tm * 11.3) * Math.sin(tm * 4.1 + v * 7))));
    }
    if (this.expr === 'fear') talk = Math.max(talk, 0.3);
    this._mouth += (clamp(talk, 0, 1) - this._mouth) * (dt > 0 ? 1 - Math.exp(-30 * dt) : 1);
    if (this.talk > 0) this.talk = Math.max(0, this.talk - dt * 5); // the voice system refreshes this every frame while speaking
    this._jaw = this._mouth * 0.17 + (this.expr === 'fear' ? 0.04 : 0) + (dead ? 0.1 : 0) + (this._smile > 0.5 ? 0.02 : 0);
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
}
// =====================================================================================================
// the batch
// =====================================================================================================
const FISTY = { punch: 1, guard: 1, run: 1, sprint: 1, carry: 1, cower: 1, tied: 1 };
const GRIPPY = { drive: 1, ride: 1 };
const NO_BLOB = { drive: 1, ride: 1, swim: 1, tread: 1, sit: 1, sitTalk: 1 };
const MAXR = 128; // rows in the bone texture (characters drawn per frame, seated occupants included)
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
  linCol(lk.mask ? 0x1a1c20 : lk.skin || 0xc68a5c, P, 0, 0.62); P[3] = D.fem;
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
    mT(pel, root, 0, p[HIP] + 0.025, 0); mRY(pel, pel, p[PYAW]); mRZ(pel, pel, p[PROLL]);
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
      mT(U, tor, sg * sk.shX, SK.shY, 0); mRZ(U, U, sg * p[sr]); mRX(U, U, -p[spI]); if (p[st] !== 0) mRY(U, U, -sg * p[st]);
      mT(Fa, U, 0, -SK.UARM, 0); mRX(Fa, Fa, -p[eb]);
      mT(Ha, Fa, 0, -SK.FARM, 0); const wr = p[s === 0 ? LWR : RWR]; if (wr !== 0) mRX(Ha, Ha, -wr);
      if (hik && hik.w > 0.01) { const T = sg > 0 ? hik.L : hik.R, w = hik.w; armIK(tor, sg * sk.shX, SK.shY, sg, h, lerp(Ha[12], T[0], w), lerp(Ha[13], T[1], w), lerp(Ha[14], T[2], w), U, Fa, Ha); if (hik.roll) mRY(Ha, Ha, sg * hik.roll); }
      else if (s === 0 && sup && c._ikw > 0.02) { const w = c._ikw; armIK(tor, sg * sk.shX, SK.shY, sg, h, lerp(Ha[12], supX, w), lerp(Ha[13], supY, w), lerp(Ha[14], supZ, w), U, Fa, Ha); }
      // fingers: curl by state
      const armed = s === 1 && twoH, grip = GRIPPY[an] || armed || (s === 0 && c._ikw > 0.5), fist = FISTY[an] || (an === 'aim' && !twoH && s === 0);
      const c1 = fist ? 1.55 : grip ? 1.2 : 0.28 + 0.08 * Math.sin(c.variant * 9 + s), c2 = fist ? 1.75 : grip ? 1.1 : 0.42;
      const f1 = Wb(sg > 0 ? BN.fing1L : BN.fing1R), f2 = Wb(sg > 0 ? BN.fing2L : BN.fing2R), th = Wb(sg > 0 ? BN.thumbL : BN.thumbR);
      mT(f1, Ha, 0, -SK.fing1, 0); mRZ(f1, f1, sg * c1);
      mT(f2, f1, 0, -SK.fing2, 0); mRZ(f2, f2, sg * c2);
      mT(th, Ha, 0, SK.thumb[1], SK.thumb[2]); const tc = fist ? 1 : grip ? 0.75 : 0.15; mRX(th, th, -0.35 * tc); mRZ(th, th, sg * 0.7 * tc);
      if (armed) {
        const W = c.drawWeapon === false ? null : WEAPON_PARTS[c.weapon]; if (W) for (let i = 0; i < W.length; i++) { const w = W[i]; E(this.R[w[0]], Ha, w[1], w[2], w[3], w[4], w[5], w[6], w[7]); }
        const gp = twoH.grip; if (gp) { sup = true; supX = Ha[0] * gp[0] + Ha[4] * gp[1] + Ha[8] * gp[2] + Ha[12]; supY = Ha[1] * gp[0] + Ha[5] * gp[1] + Ha[9] * gp[2] + Ha[13]; supZ = Ha[2] * gp[0] + Ha[6] * gp[1] + Ha[10] * gp[2] + Ha[14]; }
      }
    }
    // legs
    for (let s = 0; s < 2; s++) {
      const sg = s === 0 ? 1 : -1, hp = s === 0 ? LHP : RHP, hr = s === 0 ? LHR : RHR, kn = s === 0 ? LKN : RKN, ak = s === 0 ? LAN : RAN;
      const Th = Wb(sg > 0 ? BN.thighL : BN.thighR), Sh = Wb(sg > 0 ? BN.shinL : BN.shinR), Ft = Wb(sg > 0 ? BN.footL : BN.footR);
      mT(Th, pel, sg * sk.hipX, SK.hipY, 0); mRZ(Th, Th, sg * p[hr]); mRX(Th, Th, -p[hp]);
      mT(Sh, Th, 0, -SK.THIGH, 0); mRX(Sh, Sh, p[kn]);
      mT(Ft, Sh, 0, -SK.SHIN, 0); mRX(Ft, Ft, -(p[kn] - p[hp]) + p[ak]);
    }
    this._face(c, hd);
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
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z, lowQ = this.low, far2 = lowQ ? 85 * 85 : 140 * 140;
    const zoom = cam.fov ? clamp(50 / cam.fov, 0.7, 2.6) : 1;
    const heroD = (this.hi ? 4.8 : 3.4) * zoom, nearD = (this.hi ? 14 : lowQ ? 6 : 9) * zoom, midD = (this.hi ? 50 : lowQ ? 26 : 36) * zoom;
    const maxHero = this.tiers[0].mesh ? (this.hi ? 4 : 2) : 0, maxNear = this.hi ? 10 : lowQ ? 3 : 6;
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
    this._ragStep(dt);
    for (let i = 0; i < L.length; i++) if (L[i]._headNode) L[i]._headNode.visible = false;
    for (let ci = 0; ci < L.length; ci++) {
      const c = L[ci];
      const seat = c._seat && c._seatF === G.frame ? c._seat : null;
      if (c._handIK && c._ikF !== G.frame) c._handIK.w = 0;
      if (!c.visible && !seat) continue;
      const d2 = c._d2;
      if (d2 > far2 || row >= MAXR) continue;
      if (c.isPlayer && !c._cast) { c._cast = true; const V = CAST.vincent, l = c.look; for (const k of ['hairStyle', 'beard', 'eyes', 'jacketStyle']) if (l[k] === undefined) l[k] = V[k]; }
      c.animate(dt);
      const lk = c.look, D = derive(lk), h = lk.height || 1;
      // root frame
      if (seat) mCopy(_R, seat);
      else {
        const p = c.pose, ycos = Math.cos(c.yaw), ysin = Math.sin(c.yaw);
        _R[0] = ycos * h; _R[1] = 0; _R[2] = -ysin * h; _R[3] = 0; _R[4] = 0; _R[5] = h; _R[6] = 0; _R[7] = 0; _R[8] = ysin * h; _R[9] = 0; _R[10] = ycos * h; _R[11] = 0; _R[12] = c.x; _R[13] = c.y + p[YOFF]; _R[14] = c.z; _R[15] = 1;
        if (p[RPITCH] !== 0) mRX(_R, _R, p[RPITCH]);
        if (p[RROLL] !== 0) mRZ(_R, _R, p[RROLL]);
      }
      c._ikw += ((c.weapon !== 'none' && WEAPON_SHAPES[c.weapon] && WEAPON_SHAPES[c.weapon].grip && (WEAPON_SHAPES[c.weapon].two ? SUPPORT[c.anim] : AIMING[c.anim]) ? 1 : 0) - c._ikw) * kik;
      const rg = c._rag;
      if (rg && !rg.out) { // ragdoll: running or frozen
        if (rg.frozen) _W.set(rg.W); else this._ragBones(c, D);
        mT(_t2, Wb(BN.chest), 0, -SK.chestY, 0); this._face(c, Wb(BN.head));
        c.x = rg.x; c.z = rg.z;
      } else {
        this._skeleton(c, _R, D);
        if (seat && c._eyeT > 0) { const H = Wb(BN.head), err = H[13] + H[5] * 0.085 - c._vy0 - c._eyeT; c._sdrop = clamp((c._sdrop || 0) + err * 0.5, 0, 0.09); }
        if (rg && rg.out > 0) { // blend from the last ragdoll pose into the animation
          const k = rg.out / rg.outT; for (let i = 0; i < NB * 16; i++) _W[i] += (rg.W[i] - _W[i]) * k;
          rg.out = Math.max(0, rg.out - dt); if (rg.out <= 0) c._rag = null;
        }
      }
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
      if (tier < 3 || d2 < 70 * 70) this._attachments(c, lk, D, row, tier);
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
        const seat = bike ? [0, 0.86, -0.72, 1] : g.seats[Math.min(g.seats.length - 1, k)]; if (!seat) return;
        const h = c.look.height || 1, occF = seat[3] || 1;
        const dead = ped !== 'player' && ped.dead;
        if (!dead) c.anim = bike ? 'ride' : driver ? 'drive' : (c.anim === 'sitTalk' ? 'sitTalk' : 'sit');
        c._recline = bike ? 0 : Math.max(0, Math.acos(clamp((0.84 * occF - 0.1 - 0.03 * h) / (0.8 * h), 0.35, 1)) - 0.12); // lean back until the head clears the roof
        const S = c._seat || (c._seat = new Float32Array(16));
        // seat frame: hip point on the cushion; the root sits below it by the pose's hip height
        const e = _m4.elements; for (let i = 0; i < 16; i++) S[i] = e[i];
        const hipH = (c.pose[HIP] + 0.025) * h;
        // eyes about 60% of the way up the side window (cars): a feedback drop measured from last frame's head
        let eyeT = -1; if (!bike && g.kind === 'car' && g.steer) { const lo = g.steer[1] + 0.115, hi = (v.s.H || 1.4) - 0.145; if (hi > lo + 0.08) eyeT = lo + 0.6 * (hi - lo); }
        c._eyeT = eyeT; c._vy0 = _m4.elements[13];
        mT(S, S, seat[0], seat[1] - hipH + 0.03 * h - (eyeT > 0 ? c._sdrop || 0 : 0), seat[2] - 0.03);
        for (let i = 0; i < 12; i++) if ((i & 3) !== 3) S[i] *= h;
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
  _attachments(c, lk, D, row, tier) {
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
    const mH = hideH ? 0 : tier === 3 ? D.mHf : D.mH, mG = tier === 3 ? D.mGf : D.mG, o = (row * ROW + BONE_TEXELS) * 4;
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
    if (lk.duty || lk.belt) { const pel = Wb(BN.pelvis); E(R.cyl, pel, 0, 0.03, 0.002, 0.31 * bw * (fem ? 1.05 : 1), 0.038, 0.215 * bw, lk.belt || 0x141416); E(R.box, pel, 0, 0.03, 0.106 * bw, 0.034, 0.03, 0.012, 0xb0a070); }
    if (lk.duty) { const pel = Wb(BN.pelvis); E(R.rbox, pel, -0.16 * bw, -0.02, 0.02, 0.045, 0.13, 0.085, 0x101012); E(R.rbox, pel, 0.152 * bw, 0.0, 0.05, 0.04, 0.07, 0.06, 0x101012); E(R.rbox, pel, 0.09 * bw, 0.01, -0.105 * bw, 0.06, 0.07, 0.04, 0x101012); }
    if (lk.pads) { for (let s = -1; s <= 1; s += 2) { E(R.sphere, Wb(s > 0 ? BN.shinL : BN.shinR), 0, -0.01, 0.05, 0.12, 0.14, 0.09, 0x2e3640); E(R.sphere, Wb(s > 0 ? BN.farmL : BN.farmR), 0, 0.0, -0.035, 0.1, 0.1, 0.08, 0x2e3640); } }
  }
}

// ragdolls live in charrag.js; the face rig is shared by the animated skeleton and the ragdoll
installRagdolls(CharBatch, { _W, Wb, _R, _t2, derive, YOFF, RPITCH, RROLL });
Object.assign(CharBatch.prototype, {
  // the face rig from a head frame (shared by the animated skeleton and the ragdoll)
  _face(c, hd) {
    const jaw = Wb(BN.jaw); mT(jaw, hd, FP.jaw[0], FP.jaw[1], FP.jaw[2]); mRX(jaw, jaw, c._jaw);
    const sm2 = c._smile, mo = c._mouth, bt = c._bt, br = c._br;
    for (let si = 0; si < 2; si++) {
      const s = si === 0 ? 1 : -1, L = s > 0;
      mT(Wb(L ? BN.cornerL : BN.cornerR), hd, s * (FP.corner[0] + 0.0035 * Math.max(0, sm2) - 0.0025 * mo), FP.corner[1] + 0.0038 * sm2 - 0.0012 * mo, FP.corner[2] - 0.002 * Math.max(0, sm2));
      mT(Wb(L ? BN.cheekL : BN.cheekR), hd, s * FP.cheek[0], FP.cheek[1] + 0.003 * Math.max(0, sm2), FP.cheek[2] + 0.0015 * Math.max(0, sm2));
      mT(Wb(L ? BN.browInL : BN.browInR), hd, s * (FP.browIn[0] - 0.002 * Math.max(0, bt)), FP.browIn[1] - 0.011 * bt + br * 0.9, FP.browIn[2] + 0.001 * Math.max(0, bt));
      mT(Wb(L ? BN.browOutL : BN.browOutR), hd, s * FP.browOut[0], FP.browOut[1] + 0.004 * bt + br * 0.9, FP.browOut[2]);
      const lid = Wb(L ? BN.lidL : BN.lidR); mT(lid, hd, s * FP.eye[0], FP.eye[1], FP.eye[2]); mRX(lid, lid, Math.min(0.66, c._lidA + 0.045)); // a relaxed lid rests on the top of the iris
      const eye = Wb(L ? BN.eyeL : BN.eyeR); mT(eye, hd, s * FP.eye[0], FP.eye[1], FP.eye[2]); mRY(eye, eye, c._eyeX * 0.9 + s * 0.02 * c._conv); mRX(eye, eye, -c._eyeY);
    }
  },
});
