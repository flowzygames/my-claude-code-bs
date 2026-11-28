// Procedural humanoids: one instanced batch renders every person in the city. Animation is fully procedural.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, lerp, TAU, pick, rand } from '../util.js';

const MAXC = 110;
// pose indices
const HIP = 0, RPITCH = 1, RROLL = 2, SPITCH = 3, SYAW = 4, HYAW = 5, HPITCH = 6,
  LSP = 7, LSR = 8, LEL = 9, RSP = 10, RSR = 11, REL = 12,
  LHP = 13, LHR = 14, LKN = 15, RHP = 16, RHR = 17, RKN = 18, YOFF = 19, NPOSE = 20;

export const SKIN = [0xf0c8a0, 0xe0ac80, 0xc68a5c, 0xa06a40, 0x7a4a2c, 0x5a3620, 0xf4d4b8, 0xd09a6c];
export const HAIR = [0x1a1410, 0x2c1e14, 0x4a3020, 0x6a4a2a, 0xa07a40, 0xd0b070, 0x8a8a8a, 0x101010, 0x5a2a1a];
const SHIRTS = [0xc83a32, 0x2a6a8a, 0x2f8a52, 0xd8a028, 0x7a3a8a, 0xe8e8e8, 0x1c1c22, 0xd86a28, 0x4a5a6a, 0x8a2a4a, 0x3a3a8a, 0xb8b0a0, 0x5a8a8a, 0x9a9a9a, 0x283848];
const PANTS = [0x1c2230, 0x2a3a5a, 0x3a3a3a, 0x5a4a3a, 0x8a7a5a, 0x101014, 0x4a5568, 0x6a6a70];
const SHOES = [0x18181a, 0x3a2a1a, 0xe8e8e8, 0x5a1a1a, 0x2a2a3a];

// ---- tiny matrix helpers working on Float32Array(16)/Array(16), column-major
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
const mRoot = A(), mPel = A(), mTor = A(), mHead = A(), mJ = A(), mJ2 = A(), mJ3 = A(), mTmp = A();
const _col = new THREE.Color();

export const WEAPON_SHAPES = {
  none: null,
  pistol: { sx: 0.045, sy: 0.2, sz: 0.11, oy: -0.1, oz: 0.035, col: 0x1a1a1e, two: false },
  smg: { sx: 0.05, sy: 0.36, sz: 0.14, oy: -0.16, oz: 0.05, col: 0x1e1e22, two: true },
  shotgun: { sx: 0.05, sy: 0.82, sz: 0.09, oy: -0.3, oz: 0.03, col: 0x3a2a1c, two: true },
  rifle: { sx: 0.05, sy: 0.78, sz: 0.13, oy: -0.28, oz: 0.045, col: 0x18181c, two: true },
  bat: { sx: 0.05, sy: 0.8, sz: 0.05, oy: -0.42, oz: 0.0, col: 0x9a7a4a, two: false },
  knife: { sx: 0.02, sy: 0.24, sz: 0.04, oy: -0.14, oz: 0.0, col: 0xb0b4b8, two: false },
  grenade: { sx: 0.07, sy: 0.09, sz: 0.07, oy: -0.05, oz: 0.0, col: 0x2a3a22, two: false },
  bag: { sx: 0.14, sy: 0.3, sz: 0.34, oy: -0.2, oz: 0.0, col: 0x2a2a30, two: false },
  phone: { sx: 0.02, sy: 0.13, sz: 0.07, oy: -0.04, oz: 0.0, col: 0x101014, two: false },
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
  else if (kind === 'swat') { l.shirt = 0x15181c; l.pants = 0x15181c; l.shoes = 0x101010; l.sleeves = true; l.hat = 0x101214; l.jacket = 0x15181c; l.female = false; l.bulk = 1.18; l.skin = pk(SKIN); l.mask = true; }
  else if (kind === 'hale') { l.shirt = pk([0x101014, 0x2a0a0a, 0x1c1c22]); l.pants = 0x101014; l.jacket = pk([0x101014, 0x4a1010, 0x1c1c22]); l.sleeves = true; l.female = false; l.bulk = 1.1; }
  else if (kind === 'kozak') { l.shirt = pk([0x2a4a3a, 0x3a3a3a, 0x4a4030]); l.pants = pk([0x2a3a5a, 0x1c1c22]); l.jacket = pk([0x3a2a1c, 0x2a3a2a]); l.sleeves = true; l.female = false; l.bulk = 1.14; l.hat = rng() < 0.4 ? 0x1c1c22 : 0; }
  else if (kind === 'medic') { l.shirt = 0xe8e8f0; l.pants = 0x2a4a6a; l.sleeves = false; l.jacket = 0; }
  else if (kind === 'club') { l.shirt = pk([0xff3d9e, 0x3df0ff, 0x101014, 0xf8f8f8, 0xc98bff, 0xffd23d]); l.pants = pk([0x101014, 0x2a2a3a, 0xe8e8e8]); l.sleeves = rng() < 0.3; }
  return l;
}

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
  }
  setPoseInstant() { this.animate(0.016); this.pose.set(this.tgt); }

  animate(dt) {
    const t = this.tgt, a = this.anim, v = this.variant;
    const tm = G.time + v * 10;
    // defaults: relaxed standing
    t[HIP] = 0.95; t[RPITCH] = 0; t[RROLL] = 0; t[SPITCH] = 0.02 + Math.sin(tm * 1.6) * 0.012; t[SYAW] = 0; t[HYAW] = 0; t[HPITCH] = 0;
    t[LSP] = 0.04; t[LSR] = 0.1; t[LEL] = 0.18; t[RSP] = 0.04; t[RSR] = 0.1; t[REL] = 0.18;
    t[LHP] = 0; t[LHR] = 0.03; t[LKN] = 0.02; t[RHP] = 0; t[RHR] = 0.03; t[RKN] = 0.02; t[YOFF] = 0;
    let snap = 16;
    this.actionT += dt;
    switch (a) {
      case 'idle': {
        t[HYAW] = Math.sin(tm * 0.45) * 0.35 * (v > 0.5 ? 1 : 0.3);
        t[SYAW] = Math.sin(tm * 0.3) * 0.06;
        if (v > 0.7) { t[LSP] = 0.3; t[LEL] = 1.5; t[LSR] = -0.25; t[RSP] = 0.3; t[REL] = 1.5; t[RSR] = -0.25; } // arms crossed-ish
        break;
      }
      case 'walk': case 'run': case 'sprint': {
        const run = a !== 'walk', sp = a === 'sprint';
        const rate = run ? (sp ? 13.5 : 11) : 7.2 * clamp(this.speed / 1.5, 0.6, 1.6);
        this.phase += dt * rate;
        const s = Math.sin(this.phase), c = Math.cos(this.phase);
        const Aa = run ? (sp ? 1.05 : 0.9) : 0.5, Kk = run ? 1.55 : 0.75, Bb = run ? 1.0 : 0.42;
        t[LHP] = Aa * s + (run ? 0.18 : 0.04); t[RHP] = -Aa * s + (run ? 0.18 : 0.04);
        t[LKN] = Kk * Math.max(0, c) + (run ? 0.25 : 0.06); t[RKN] = Kk * Math.max(0, -c) + (run ? 0.25 : 0.06);
        t[LSP] = -Bb * s; t[RSP] = Bb * s;
        t[LEL] = run ? 1.45 : 0.3 + 0.2 * Math.max(0, -s); t[REL] = run ? 1.45 : 0.3 + 0.2 * Math.max(0, s);
        t[SPITCH] = run ? (sp ? 0.3 : 0.2) : 0.05; t[SYAW] = -s * (run ? 0.22 : 0.1);
        t[HIP] = 0.95 - (run ? 0.05 : 0.015) + Math.abs(c) * (run ? 0.05 : 0.02);
        t[RROLL] = -this.lean * 0.25; t[HPITCH] = run ? -0.12 : 0;
        snap = 26;
        if (this.weapon !== 'none' && WEAPON_SHAPES[this.weapon] && WEAPON_SHAPES[this.weapon].two) { t[RSP] = 0.35; t[REL] = 1.25; t[RSR] = -0.2; t[LSP] = 0.75; t[LEL] = 1.0; t[LSR] = -0.55; }
        break;
      }
      case 'strafe': { // moving while aiming
        this.phase += dt * 9;
        const s = Math.sin(this.phase), c = Math.cos(this.phase);
        t[LHP] = 0.4 * s; t[RHP] = -0.4 * s; t[LKN] = 0.6 * Math.max(0, c) + 0.15; t[RKN] = 0.6 * Math.max(0, -c) + 0.15; t[HIP] = 0.92;
        this._aimArms(t); snap = 24; break;
      }
      case 'aim': { this._aimArms(t); t[LKN] = 0.12; t[RKN] = 0.12; t[HIP] = 0.93; t[LHR] = 0.1; t[RHR] = 0.1; snap = 22; break; }
      case 'jump': case 'fall': {
        t[LHP] = 0.7; t[LKN] = 1.0; t[RHP] = -0.15; t[RKN] = 0.5; t[LSP] = 1.0; t[RSP] = -0.5; t[LSR] = 0.5; t[RSR] = 0.5; t[LEL] = 0.5; t[REL] = 0.5; t[SPITCH] = 0.12; snap = 14; break;
      }
      case 'punch': {
        const p = clamp(this.actionT / 0.32, 0, 1), k = Math.sin(p * Math.PI);
        const R = this.punchSide > 0;
        const guard = (S, E, Rr) => { t[S] = 0.9; t[E] = 2.0; t[Rr] = -0.1; };
        guard(LSP, LEL, LSR); guard(RSP, REL, RSR);
        if (this.weapon === 'bat' || this.weapon === 'knife') { t[RSP] = 2.4 - k * 2.0; t[REL] = 1.2 - k * 1.0; t[RSR] = 0.2; t[SYAW] = -0.5 + k * 1.0; t[LSP] = 0.5; }
        else if (R) { t[RSP] = 0.9 + k * 0.65; t[REL] = 2.0 - k * 1.9; t[SYAW] = -k * 0.55; }
        else { t[LSP] = 0.9 + k * 0.65; t[LEL] = 2.0 - k * 1.9; t[SYAW] = k * 0.55; }
        t[SPITCH] = 0.12 + k * 0.1; t[LHP] = 0.25; t[RHP] = -0.25; t[LKN] = 0.25; t[RKN] = 0.3; t[HIP] = 0.9; snap = 30; break;
      }
      case 'guard': { t[LSP] = 0.9; t[LEL] = 2.0; t[LSR] = -0.1; t[RSP] = 0.9; t[REL] = 2.0; t[RSR] = -0.1; t[LHP] = 0.2; t[RHP] = -0.2; t[LKN] = 0.2; t[RKN] = 0.25; t[HIP] = 0.91; t[SPITCH] = 0.1; break; }
      case 'stagger': { const k = Math.sin(clamp(this.actionT / 0.45, 0, 1) * Math.PI); t[SPITCH] = -0.35 * k; t[HPITCH] = -0.3 * k; t[LSR] = 0.8 * k; t[RSR] = 0.8 * k; t[LSP] = -0.3 * k; t[RSP] = -0.3 * k; t[LHP] = -0.2 * k; t[RHP] = 0.25 * k; t[RKN] = 0.4 * k; t[HIP] = 0.95 - 0.05 * k; snap = 24; break; }
      case 'dead': {
        const d = this.deathDir;
        t[RPITCH] = d > 0 ? -Math.PI / 2 : Math.PI / 2; t[YOFF] = 0.13; t[HIP] = 0.95;
        t[LSR] = 1.1 + v * 0.4; t[RSR] = 0.7 + v * 0.6; t[LSP] = d > 0 ? -0.2 : 0.3; t[RSP] = d > 0 ? -0.3 : 0.2; t[LEL] = 0.5; t[REL] = 0.2 + v;
        t[LHR] = 0.2 + v * 0.2; t[RHR] = 0.25; t[LKN] = d > 0 ? 0.1 : 0.5 * v; t[RKN] = d > 0 ? 0.6 * v : 0.2; t[HYAW] = (v - 0.5) * 1.4;
        snap = 7.5; break;
      }
      case 'ragdoll': { // airborne tumble
        t[RPITCH] = -1.2 + Math.sin(this.actionT * 9) * 0.6; t[RROLL] = Math.sin(this.actionT * 7) * 0.5; t[YOFF] = 0.3;
        t[LSR] = 1.2; t[RSR] = 1.2; t[LSP] = Math.sin(this.actionT * 11) * 1.2; t[RSP] = Math.cos(this.actionT * 10) * 1.2; t[LHP] = Math.sin(this.actionT * 9) * 0.8; t[RHP] = Math.cos(this.actionT * 8) * 0.8; t[LKN] = 0.8; t[RKN] = 0.5; snap = 18; break;
      }
      case 'handsup': { t[LSP] = 2.75; t[RSP] = 2.75; t[LSR] = 0.3; t[RSR] = 0.3; t[LEL] = 0.35; t[REL] = 0.35; t[HPITCH] = 0.1; t[LKN] = 0.1; t[RKN] = 0.1; break; }
      case 'cower': { t[HIP] = 0.5; t[LHP] = 1.75; t[RHP] = 1.75; t[LKN] = 2.3; t[RKN] = 2.3; t[SPITCH] = 0.75; t[LSP] = 2.5; t[RSP] = 2.5; t[LEL] = 2.2; t[REL] = 2.2; t[LSR] = 0.2; t[RSR] = 0.2; t[HPITCH] = 0.5; t[SPITCH] += Math.sin(tm * 20) * 0.015; break; }
      case 'sit': case 'drive': {
        t[HIP] = a === 'drive' ? 0.42 : 0.5; t[LHP] = 1.45; t[RHP] = 1.45; t[LKN] = a === 'drive' ? 1.0 : 1.5; t[RKN] = a === 'drive' ? 1.0 : 1.5; t[SPITCH] = a === 'drive' ? -0.12 : 0.05;
        if (a === 'drive') { t[LSP] = 1.05 + this.lean * 0.25; t[RSP] = 1.05 - this.lean * 0.25; t[LEL] = 0.6; t[REL] = 0.6; t[LSR] = -0.12; t[RSR] = -0.12; }
        else { t[LSP] = 0.35; t[RSP] = 0.35; t[LEL] = 1.0; t[REL] = 1.0; t[HYAW] = Math.sin(tm * 0.4) * 0.4; }
        break;
      }
      case 'ride': { // motorcycle
        t[HIP] = 0.62; t[LHP] = 1.1; t[RHP] = 1.1; t[LKN] = 1.5; t[RKN] = 1.5; t[LHR] = 0.3; t[RHR] = 0.3; t[SPITCH] = 0.5; t[LSP] = 1.05; t[RSP] = 1.05; t[LEL] = 0.35; t[REL] = 0.35; t[HPITCH] = -0.4; t[RROLL] = 0; break;
      }
      case 'dance': {
        const b = tm * (5.2 + v * 1.5), s = Math.sin(b), s2 = Math.sin(b * 0.5 + v * 5);
        t[HIP] = 0.9 + Math.abs(s) * 0.05; t[LKN] = 0.3 + 0.25 * Math.max(0, s); t[RKN] = 0.3 + 0.25 * Math.max(0, -s); t[LHP] = 0.15 * s; t[RHP] = -0.15 * s; t[LHR] = 0.12; t[RHR] = 0.12;
        t[SYAW] = 0.35 * s2; t[RROLL] = 0.06 * s; t[HYAW] = -0.3 * s2;
        if (v > 0.5) { t[LSP] = 1.6 + 0.9 * s2; t[RSP] = 1.6 - 0.9 * s2; t[LEL] = 1.0 + 0.4 * s; t[REL] = 1.0 - 0.4 * s; t[LSR] = 0.4; t[RSR] = 0.4; }
        else { t[LSP] = 0.5 + 0.4 * s; t[RSP] = 0.5 - 0.4 * s; t[LEL] = 1.5; t[REL] = 1.5; t[LSR] = 0.2 + 0.2 * s2; t[RSR] = 0.2 - 0.2 * s2; }
        snap = 14; break;
      }
      case 'talk': {
        const s = Math.sin(tm * 3.1), s2 = Math.sin(tm * 1.7 + 1);
        t[RSP] = 0.55 + 0.25 * s; t[REL] = 1.3 + 0.35 * s2; t[RSR] = 0.05 + 0.15 * s2; t[HYAW] = 0.12 * s2; t[HPITCH] = 0.06 * s; t[LSP] = 0.1; t[LEL] = 0.4;
        if (v > 0.6) { t[LSP] = 0.5 - 0.2 * s; t[LEL] = 1.2; }
        break;
      }
      case 'phone': { t[RSP] = 0.55; t[REL] = 2.45; t[RSR] = 0.2; t[HYAW] = -0.15; t[HPITCH] = 0.08 + Math.sin(tm * 0.8) * 0.05; break; }
      case 'lean': { t[SPITCH] = -0.08; t[LHP] = 0.25; t[LKN] = 0.5; t[LSP] = 0.3; t[LEL] = 1.6; t[LSR] = -0.25; t[RSP] = 0.3; t[REL] = 1.6; t[RSR] = -0.25; t[HYAW] = Math.sin(tm * 0.35) * 0.5; break; }
      case 'smoke': { const k = (Math.sin(tm * 0.9) > 0.55) ? 1 : 0; t[RSP] = 0.3 + k * 0.5; t[REL] = 1.0 + k * 1.4; t[RSR] = 0.1; t[LSP] = 0.1; t[LEL] = 0.3; t[HYAW] = Math.sin(tm * 0.3) * 0.3; snap = 6; break; }
      case 'swim': {
        const b = tm * 4.2, s = Math.sin(b), c = Math.cos(b);
        t[RPITCH] = 1.3; t[YOFF] = -0.08; t[LSP] = 2.6 + 0.5 * s; t[RSP] = 2.6 - 0.5 * s; t[LSR] = 0.4 + 0.3 * c; t[RSR] = 0.4 - 0.3 * c; t[LEL] = 0.4; t[REL] = 0.4; t[LHP] = 0.25 * s; t[RHP] = -0.25 * s; t[LKN] = 0.3 + 0.2 * c; t[RKN] = 0.3 - 0.2 * c; t[HPITCH] = -0.9; snap = 10; break;
      }
      case 'tread': { const b = tm * 3, s = Math.sin(b); t[YOFF] = -1.2; t[LSP] = 0.9 + 0.3 * s; t[RSP] = 0.9 - 0.3 * s; t[LSR] = 0.9; t[RSR] = 0.9; t[LHP] = 0.3 * s; t[RHP] = -0.3 * s; t[LKN] = 0.6; t[RKN] = 0.6; snap = 8; break; }
      case 'carry': { t[LSP] = 0.9; t[RSP] = 0.9; t[LEL] = 1.1; t[REL] = 1.1; t[LSR] = -0.1; t[RSR] = -0.1; break; }
      case 'wave': { t[RSP] = 2.6; t[REL] = 0.5 + Math.sin(tm * 9) * 0.4; t[RSR] = 0.35; break; }
      case 'kneel': { t[HIP] = 0.55; t[LHP] = 1.5; t[LKN] = 1.6; t[RHP] = 0.1; t[RKN] = 1.9; t[SPITCH] = 0.25; t[HPITCH] = 0.4; t[LSP] = 0.3; t[RSP] = 0.3; break; }
      case 'tied': { t[HIP] = 0.5; t[LHP] = 1.45; t[RHP] = 1.45; t[LKN] = 1.5; t[RKN] = 1.5; t[LSP] = -0.5; t[RSP] = -0.5; t[LSR] = -0.2; t[RSR] = -0.2; t[LEL] = 0.6; t[REL] = 0.6; t[HPITCH] = 0.45 + Math.sin(tm) * 0.05; t[SPITCH] = 0.2; break; }
      default: break;
    }
    // hit flinch overlay
    if (this.hitT > 0) { this.hitT -= dt; const k = this.hitT / 0.25; t[SPITCH] -= 0.3 * k; t[HPITCH] -= 0.2 * k; }
    if (this.recoil > 0) { this.recoil = Math.max(0, this.recoil - dt * 9); t[RSP] += this.recoil * 0.22; t[SPITCH] -= this.recoil * 0.05; }
    this.snap = snap;
    const k = dt > 0 ? 1 - Math.exp(-snap * dt) : 1, p = this.pose;
    for (let i = 0; i < NPOSE; i++) p[i] += (t[i] - p[i]) * k;
  }
  _aimArms(t) {
    const ap = this.aimPitch, w = WEAPON_SHAPES[this.weapon];
    if (w && w.two) { t[RSP] = 0.42 + ap * 0.8; t[REL] = 1.15 + ap * 0.2; t[RSR] = -0.12; t[LSP] = 1.05 + ap * 0.9; t[LEL] = 0.62; t[LSR] = -0.6; t[SYAW] = -0.35; t[HYAW] = 0.3; }
    else { t[RSP] = 1.5 + ap; t[REL] = 0.06; t[RSR] = -0.16; t[LSP] = 1.4 + ap; t[LEL] = 0.5; t[LSR] = -0.62; t[SYAW] = -0.12; t[HYAW] = 0.1; }
    t[SPITCH] = 0.06; t[HPITCH] = -ap * 0.5;
  }
  // world position of the weapon muzzle / right hand (approximate)
  muzzle(out) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), h = this.look.height;
    out.x = this.x + fx * 0.7 - fz * 0.18; out.z = this.z + fz * 0.7 + fx * 0.18; out.y = this.y + 1.42 * h + Math.sin(this.aimPitch) * 0.5;
    return out;
  }
  headY() { return this.y + (this.anim === 'cower' ? 0.9 : 1.62) * this.look.height; }
}

export class CharBatch {
  constructor(scene) {
    const mat = new THREE.MeshLambertMaterial({ emissive: 0x141414 }); // a little lift so dark clothing still reads
    const limb = new THREE.CapsuleGeometry(0.5, 1, 3, 8); limb.translate(0, -0.5, 0); limb.scale(1, 1, 1);
    // squash cap height so scaling by length doesn't balloon the joints
    { const p = limb.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0) p.setY(i, y * 0.16); else if (y < -1) p.setY(i, -1 + (y + 1) * 0.16); } limb.computeVertexNormals(); }
    const torso = new THREE.CylinderGeometry(0.5, 0.4, 1, 10, 1); torso.translate(0, 0.5, 0);
    { const p = torso.attributes.position; for (let i = 0; i < p.count; i++) { if (p.getY(i) > 0.9) { p.setX(i, p.getX(i) * 0.86); } } torso.computeVertexNormals(); }
    const sphere = new THREE.SphereGeometry(0.5, 12, 9);
    const hair = new THREE.SphereGeometry(0.53, 12, 6, 0, TAU, 0, Math.PI * 0.52); hair.rotateX(-0.35);
    const box = new THREE.BoxGeometry(1, 1, 1);
    const mk = (g, n) => { const im = new THREE.InstancedMesh(g, mat, n); im.frustumCulled = false; im.castShadow = G.quality.shadows; im.receiveShadow = false; im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, _col.set(0xffffff)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); scene.add(im); return im; };
    this.limb = mk(limb, MAXC * 9); this.torso = mk(torso, MAXC * 3); this.sphere = mk(sphere, MAXC * 8); this.hair = mk(hair, MAXC * 2); this.box = mk(box, MAXC * 8);
    this.list = [];
    this.n = { limb: 0, torso: 0, sphere: 0, hair: 0, box: 0 };
    this.blobs = null;
  }
  add(c) { if (!this.list.includes(c)) this.list.push(c); return c; }
  remove(c) { const i = this.list.indexOf(c); if (i >= 0) this.list.splice(i, 1); }
  _color(im, idx, hex, mul = 1) { const a = im.instanceColor.array, o = idx * 3; _col.setHex(hex); a[o] = _col.r * mul; a[o + 1] = _col.g * mul; a[o + 2] = _col.b * mul; }

  update(dt, cam) {
    const n = this.n; n.limb = n.torso = n.sphere = n.hair = n.box = 0;
    const L = this.limb.instanceMatrix.array, T = this.torso.instanceMatrix.array, S = this.sphere.instanceMatrix.array, H = this.hair.instanceMatrix.array, Bx = this.box.instanceMatrix.array;
    const cx = cam.position.x, cz = cam.position.z, far2 = G.quality.level === 0 ? 85 * 85 : 130 * 130;
    let drawn = 0;
    for (let ci = 0; ci < this.list.length; ci++) {
      const c = this.list[ci];
      if (!c.visible) continue;
      const dx = c.x - cx, dz = c.z - cz, d2 = dx * dx + dz * dz;
      if (d2 > far2 || drawn >= MAXC) continue;
      c.animate(d2 > 60 * 60 ? dt * 1 : dt);
      drawn++;
      const p = c.pose, lk = c.look, h = lk.height, bw = lk.bulk * (lk.female ? 0.92 : 1);
      // root (feet on ground)
      const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
      mRoot[0] = cy * h; mRoot[1] = 0; mRoot[2] = -sy * h; mRoot[3] = 0; mRoot[4] = 0; mRoot[5] = h; mRoot[6] = 0; mRoot[7] = 0; mRoot[8] = sy * h; mRoot[9] = 0; mRoot[10] = cy * h; mRoot[11] = 0;
      mRoot[12] = c.x; mRoot[13] = c.y + p[YOFF]; mRoot[14] = c.z; mRoot[15] = 1;
      if (p[RPITCH] !== 0) mRX(mRoot, mRoot, p[RPITCH]);
      if (p[RROLL] !== 0) mRZ(mRoot, mRoot, p[RROLL]);
      mT(mPel, mRoot, 0, p[HIP] + 0.025, 0);
      // torso
      mRY(mTor, mPel, p[SYAW]); mRX(mTor, mTor, p[SPITCH]);
      const tl = 0.54, shW = 0.215 * bw;
      const shirt = lk.jacket || lk.shirt;
      put(T, n.torso * 16, mTor, 0, -0.04, 0, 0.44 * bw, tl + 0.04, lk.female ? 0.25 : 0.27 * bw); this._color(this.torso, n.torso++, shirt);
      put(T, n.torso * 16, mPel, 0, -0.17, 0, 0.36 * bw, 0.24, 0.24 * bw); this._color(this.torso, n.torso++, lk.pants);
      if (lk.jacket && lk.shirt !== lk.jacket) { put(T, n.torso * 16, mTor, 0, 0.06, 0.035, 0.2 * bw, tl - 0.1, 0.2 * bw); this._color(this.torso, n.torso++, lk.tie ? 0xe8e8e8 : lk.shirt); }
      // head
      mT(mHead, mTor, 0, tl + 0.07, 0); mRY(mHead, mHead, p[HYAW]); mRX(mHead, mHead, p[HPITCH]);
      put(S, n.sphere * 16, mHead, 0, 0.115, 0.005, 0.215, 0.25, 0.235); this._color(this.sphere, n.sphere++, lk.mask ? 0x15181c : lk.skin);
      if (d2 < 22 * 22) { // face detail up close
        put(S, n.sphere * 16, mHead, 0.043, 0.135, 0.098, 0.034, 0.024, 0.03); this._color(this.sphere, n.sphere++, 0x14100c); put(S, n.sphere * 16, mHead, -0.043, 0.135, 0.098, 0.034, 0.024, 0.03); this._color(this.sphere, n.sphere++, 0x14100c);
        if (!lk.mask) { put(S, n.sphere * 16, mHead, 0, 0.1, 0.112, 0.04, 0.055, 0.045); this._color(this.sphere, n.sphere++, lk.skin, 0.9); put(Bx, n.box * 16, mHead, 0, 0.052, 0.103, 0.06, 0.008, 0.02); this._color(this.box, n.box++, 0x5a2a22, 0.8); put(Bx, n.box * 16, mHead, 0.043, 0.158, 0.1, 0.045, 0.01, 0.02); this._color(this.box, n.box++, lk.hair || 0x2a2018); put(Bx, n.box * 16, mHead, -0.043, 0.158, 0.1, 0.045, 0.01, 0.02); this._color(this.box, n.box++, lk.hair || 0x2a2018); }
      }
      put(L, n.limb * 16, mTor, 0, tl + 0.1, 0, 0.1, 0.12, 0.1); this._color(this.limb, n.limb++, lk.skin, 0.92);
      if (lk.hat) { put(H, n.hair * 16, mHead, 0, 0.14, 0, 0.27, 0.27, 0.28); this._color(this.hair, n.hair++, lk.hat); put(Bx, n.box * 16, mHead, 0, 0.165, 0.13, 0.2, 0.025, 0.16); this._color(this.box, n.box++, lk.hat, 0.85); }
      else if (!lk.bald) { put(H, n.hair * 16, mHead, 0, 0.115, -0.012, 0.25, 0.28, 0.265); this._color(this.hair, n.hair++, lk.hair); if (lk.longHair) { put(S, n.sphere * 16, mHead, 0, 0.02, -0.075, 0.23, 0.3, 0.14); this._color(this.sphere, n.sphere++, lk.hair); } }
      // arms
      for (let s = 0; s < 2; s++) {
        const sg = s === 0 ? 1 : -1, sp = s === 0 ? LSP : RSP, sr = s === 0 ? LSR : RSR, eb = s === 0 ? LEL : REL;
        mT(mJ, mTor, sg * shW, tl - 0.07, 0); mRZ(mJ, mJ, sg * p[sr]); mRX(mJ, mJ, -p[sp]);
        const ar = 0.105 * bw * (lk.female ? 0.84 : 1);
        put(L, n.limb * 16, mJ, 0, 0, 0, ar, 0.3, ar); this._color(this.limb, n.limb++, lk.sleeves || lk.jacket ? shirt : lk.skin);
        mT(mJ2, mJ, 0, -0.3, 0); mRX(mJ2, mJ2, -p[eb]);
        put(L, n.limb * 16, mJ2, 0, 0, 0, ar * 0.86, 0.27, ar * 0.86); this._color(this.limb, n.limb++, lk.sleeves || lk.jacket ? shirt : lk.skin);
        put(S, n.sphere * 16, mJ2, 0, -0.31, 0, 0.085, 0.1, 0.085); this._color(this.sphere, n.sphere++, lk.skin);
        if (s === 1 && c.weapon !== 'none') { const w = WEAPON_SHAPES[c.weapon]; if (w) { put(Bx, n.box * 16, mJ2, 0, -0.3 + w.oy, w.oz, w.sx, w.sy, w.sz); this._color(this.box, n.box++, w.col); } }
      }
      // legs
      for (let s = 0; s < 2; s++) {
        const sg = s === 0 ? 1 : -1, hp = s === 0 ? LHP : RHP, hr = s === 0 ? LHR : RHR, kn = s === 0 ? LKN : RKN;
        mT(mJ, mPel, sg * 0.092 * bw, -0.03, 0); mRZ(mJ, mJ, sg * p[hr]); mRX(mJ, mJ, -p[hp]);
        const lr = 0.158 * bw * (lk.female ? 0.9 : 1);
        put(L, n.limb * 16, mJ, 0, 0, 0, lr, 0.45, lr); this._color(this.limb, n.limb++, lk.pants);
        mT(mJ2, mJ, 0, -0.45, 0); mRX(mJ2, mJ2, p[kn]);
        put(L, n.limb * 16, mJ2, 0, 0, 0, lr * 0.8, 0.43, lr * 0.8); this._color(this.limb, n.limb++, lk.shorts ? lk.skin : lk.pants);
        mT(mJ3, mJ2, 0, -0.43, 0); mRX(mJ3, mJ3, -(p[kn] - p[hp]) * 0.85);
        put(Bx, n.box * 16, mJ3, 0, -0.035, 0.055, 0.095, 0.075, 0.25); this._color(this.box, n.box++, lk.shoes);
      }
    }
    const fin = (im, cnt) => { im.count = cnt; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; };
    fin(this.limb, n.limb); fin(this.torso, n.torso); fin(this.sphere, n.sphere); fin(this.hair, n.hair); fin(this.box, n.box);
    this.drawn = drawn;
  }
}
void mTmp; void lerp; void pick; void rand;
