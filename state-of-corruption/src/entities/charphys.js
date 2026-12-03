// Character physics: every person in the city becomes an active (powered) ragdoll when something happens to them.
//
// Body: 14 rigid bodies with capsule shapes (pelvis, abdomen, chest, head, upper arms, forearms with hands, thighs,
// shins, feet) joined by ball joints with elliptical swing cones and twist limits (spine, neck, shoulders, hips) and
// hinges with angle limits (elbows, knees, ankles). Solved with extended position-based dynamics (XPBD): fixed small
// substeps (1/240 s near the camera), one constraint pass per substep, joint motors as compliant angular constraints
// that track a target pose, positional contacts with Coulomb friction against the ground, walls and props, vehicles
// (their real bonnet, windscreen and roof profile, moving, with continuous collision against the front and the top)
// and the body's own limbs.
//
// Modes (r.mode):
//   react   alive and standing: pelvis and legs follow the animation, the upper body is physical and tracks it with
//           motors (a hit arm flails, the torso snaps back, the head whips) and settles back into the animation
//   stagger the legs belong to a balance controller (linear inverted pendulum + capture point): it takes recovery steps,
//           and either regains balance or gives up and falls; the upper body stays physical
//   fall    everything physical; protective reflexes (arms reach for the ground, head tucks, the torso twists toward the
//           fall), flailing in the air
//   down    alive on the ground: clutching the wound, writhing, crawling; waits for a get-up
//   dead    limp with a short collapse program (the knees go first), then heavy and still; sleeps when settled
//   getup   a get-up (face up or face down, matched to how the body lies) played from the lying pose into the animation
//   out     blending back into the animation
// The bodies drive the same skeleton the animation drives, so every body tier and everything worn follows.
//
// API (Character methods in character.js forward here; G.chars.phys is the CharPhys instance):
//   ch.startRagdoll({ ix, iy, iz, px, py, pz, kind, dead })  full ragdoll ('bullet' | 'melee' | 'explosion' | 'car' |
//                                    'fall'); false when too far away (keep the 'dead' animation then)
//   ch.stopRagdoll(blend)            0: straight back to the animation; otherwise a lying body gets up when it is ready
//   ch.physHit({ kind, w, strike, px, py, pz, dx, dy, dz, from, dmg, wounded, flinch })   an alive hit: kind 'bullet'
//                                    (w = weapon id) | 'melee' (strike = jab, cross, hook, uppercut, body, heavy, run,
//                                    bat, knife, kick, tackle) | 'push'; flinch: upper body only, no balance loss
//   ch.carHit(vehicle, closingSpeed, nx, nz)   'stumble' | 'fall' | false
//   ch.physBusy / ch.gettingUp / ch.downReady / ch.ragdoll / ch.ragdolling, ch.ragdollPos() -> { x, y, z, yaw, mode,
//                                    faceUp, landV }: while physBusy the owner follows ragdollPos() and holds its AI
//   G.chars.phys.getUpHook = (ch, faceUp) => clip | null   supply get-up clips (GETUP_CLIPS.build format)
//   G.chars.phys.onVehicleImpact = (vehicle, { speed, part, x, y, z, ch }) => {}
//   G.chars.phys.capsules(x, z, r)   world capsules of the bodies near a point (for a rigid-body vehicle to feel)
//   G.chars.phys.stats               active / react / frozen bodies, ms this frame, average, peak, per body
// Vehicles are read from G.phys.vehicleList() when a rigid-body engine provides it, otherwise G.vehicles.list.
import { G } from '../g.js';
import { NB, BN, SK, FP, mT, mRX, mRZ } from './charmesh.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const GRAV = 9.81;

// pose parameters (character.js layout)
const HIP = 0, RPITCH = 1, RROLL = 2, SPITCH = 3, SYAW = 4, HYAW = 5, HPITCH = 6, LSP = 7, LSR = 8, LEL = 9, RSP = 10, RSR = 11, REL = 12,
  LHP = 13, LHR = 14, LKN = 15, RHP = 16, RHR = 17, RKN = 18, YOFF = 19, PYAW = 20, PROLL = 21, SROLL = 22, HROLL = 23, LST = 24, RST = 25, LAN = 26, RAN = 27, LWR = 28, RWR = 29, NPOSE = 30;
export const POSE = { HIP, RPITCH, RROLL, SPITCH, SYAW, HYAW, HPITCH, LSP, LSR, LEL, RSP, RSR, REL, LHP, LHR, LKN, RHP, RHR, RKN, YOFF, PYAW, PROLL, SROLL, HROLL, LST, RST, LAN, RAN, LWR, RWR, NPOSE };

// =====================================================================================================================
// body model
// =====================================================================================================================
const PEL = 0, ABD = 1, CHE = 2, HED = 3, UAL = 4, FAL = 5, UAR = 6, FAR = 7, THL = 8, SHL = 9, FTL = 10, THR = 11, SHR = 12, FTR = 13, NBD = 14;
export const BODY = { PEL, ABD, CHE, HED, UAL, FAL, UAR, FAR, THL, SHL, FTL, THR, SHR, FTR, NBD };
const BONE_OF = [BN.pelvis, BN.spine, BN.chest, BN.head, BN.uarmL, BN.farmL, BN.uarmR, BN.farmR, BN.thighL, BN.shinL, BN.footL, BN.thighR, BN.shinR, BN.footR];
// m: kg (at height 1, average build); com, capsule ends a / b and radius r in the body frame (= the bone frame, metres
// at height 1); box: inertia box (w, h, d), otherwise a capsule along y
const BD = [
  { m: 11, com: [0, -0.02, -0.01], a: [-0.085, -0.03, -0.015], b: [0.085, -0.03, -0.015], r: 0.115, box: [0.34, 0.22, 0.24] },
  { m: 8, com: [0, 0.11, 0], a: [0, 0.07, 0.01], b: [0, 0.16, 0.005], r: 0.118, box: [0.3, 0.22, 0.21] },
  { m: 16, com: [0, 0.14, -0.005], a: [-0.075, 0.15, -0.01], b: [0.075, 0.15, -0.01], r: 0.125, box: [0.36, 0.3, 0.23] },
  { m: 5.5, com: [0, 0.17, 0.02], a: [0, 0.135, 0.022], b: [0, 0.215, 0.02], r: 0.095, box: [0.2, 0.25, 0.22] },
  { m: 2.1, com: [0, -0.14, 0], a: [0, -0.04, 0], b: [0, -0.26, 0], r: 0.05 },
  { m: 1.6, com: [0, -0.19, 0], a: [0, -0.03, 0], b: [0, -0.385, 0.01], r: 0.044 },
  { m: 2.1, com: [0, -0.14, 0], a: [0, -0.04, 0], b: [0, -0.26, 0], r: 0.05 },
  { m: 1.6, com: [0, -0.19, 0], a: [0, -0.03, 0], b: [0, -0.385, 0.01], r: 0.044 },
  { m: 9, com: [0, -0.19, 0], a: [0, -0.06, 0], b: [0, -0.4, 0], r: 0.074 },
  { m: 3.8, com: [0, -0.18, 0], a: [0, -0.05, 0], b: [0, -0.39, 0], r: 0.054 },
  { m: 1.1, com: [0, -0.04, 0.05], a: [0, -0.035, -0.045], b: [0, -0.035, 0.145], r: 0.032, box: [0.09, 0.07, 0.25] },
  { m: 9, com: [0, -0.19, 0], a: [0, -0.06, 0], b: [0, -0.4, 0], r: 0.074 },
  { m: 3.8, com: [0, -0.18, 0], a: [0, -0.05, 0], b: [0, -0.39, 0], r: 0.054 },
  { m: 1.1, com: [0, -0.04, 0.05], a: [0, -0.035, -0.045], b: [0, -0.035, 0.145], r: 0.032, box: [0.09, 0.07, 0.25] },
];
const MID = [0, 1, 1, 0, 0, 1, 0, 1, 1, 1, 0, 1, 1, 0]; // capsules long enough to need a third contact sphere
// joints: child, parent, pivot in the parent frame (sx: x is the look's shoulder / hip offset times sx), kind
//   ball: up = +1 bone runs up (spine, neck), -1 down (limbs); lim [forward, back, out, in] cone half-angles; tw twist range
//   hinge about local x: [min, max] of the rotation angle (knee bends +, elbow -, ankle + is toes down)
// k: motor stiffness at full strength (N m / rad at height 1)
const JD = [
  { c: ABD, p: PEL, piv: [0, 0, 0], up: 1, lim: [0.6, 0.38, 0.36, 0.36], tw: [-0.38, 0.38], k: 1500 },
  { c: CHE, p: ABD, piv: [0, SK.chestY, 0], up: 1, lim: [0.5, 0.35, 0.32, 0.32], tw: [-0.36, 0.36], k: 1200 },
  { c: HED, p: CHE, piv: [0, SK.neckY - SK.chestY, 0], up: 1, lim: [0.85, 0.75, 0.6, 0.6], tw: [-1.15, 1.15], k: 260 },
  { c: UAL, p: CHE, piv: [0, SK.shY - SK.chestY, 0], sx: 1, up: -1, side: 1, lim: [2.75, 1.05, 2.5, 0.75], tw: [-1.5, 1.5], k: 240 },
  { c: FAL, p: UAL, piv: [0, -SK.UARM, 0], hinge: [-2.6, 0.04], k: 120 },
  { c: UAR, p: CHE, piv: [0, SK.shY - SK.chestY, 0], sx: -1, up: -1, side: -1, lim: [2.75, 1.05, 2.5, 0.75], tw: [-1.5, 1.5], k: 240 },
  { c: FAR, p: UAR, piv: [0, -SK.UARM, 0], hinge: [-2.6, 0.04], k: 120 },
  { c: THL, p: PEL, piv: [0, SK.hipY, 0], hx: 1, up: -1, side: 1, lim: [2.25, 0.5, 0.95, 0.32], tw: [-0.65, 0.65], k: 1600 },
  { c: SHL, p: THL, piv: [0, -SK.THIGH, 0], hinge: [-0.04, 2.55], k: 1150 },
  { c: FTL, p: SHL, piv: [0, -SK.SHIN, 0], hinge: [-0.45, 1.0], k: 320 },
  { c: THR, p: PEL, piv: [0, SK.hipY, 0], hx: -1, up: -1, side: -1, lim: [2.25, 0.5, 0.95, 0.32], tw: [-0.65, 0.65], k: 1600 },
  { c: SHR, p: THR, piv: [0, -SK.THIGH, 0], hinge: [-0.04, 2.55], k: 1150 },
  { c: FTR, p: SHR, piv: [0, -SK.SHIN, 0], hinge: [-0.45, 1.0], k: 320 },
];
const NJ = JD.length;
// rough inertia of what each joint moves (kg m^2 at height 1): motor damping scales with sqrt(k / I) so a stiff neck
// does not wobble and a strong spine does not overshoot
const JI = [2.6, 1.6, 0.07, 0.16, 0.045, 0.16, 0.045, 1.3, 0.32, 0.02, 1.3, 0.32, 0.02];
const ZETA = 0.75;
const J_SP = 0, J_CH = 1, J_NK = 2, J_SL = 3, J_EL = 4, J_SR = 5, J_ER = 6, J_HL = 7, J_KL = 8, J_AL = 9, J_HR = 10, J_KR = 11, J_AR = 12;
const JOINT_OF_BODY = new Int8Array(NBD).fill(-1); JD.forEach((j, k) => { JOINT_OF_BODY[j.c] = k; });
// self-collision: limbs against the trunk and each other
const SELF = [[FAL, CHE], [FAL, ABD], [FAL, PEL], [FAR, CHE], [FAR, ABD], [FAR, PEL], [FAL, HED], [FAR, HED], [FAL, FAR], [UAL, ABD], [UAR, ABD],
  [FAL, THL], [FAL, THR], [FAR, THL], [FAR, THR], [THL, THR], [SHL, SHR], [SHL, THR], [SHR, THL], [FTL, FTR], [FTL, SHR], [FTR, SHL], [HED, THL], [HED, THR]];

// body state layout
const ST = 26, X = 0, Q = 3, PX = 7, PQ = 10, V = 14, W = 17, IM = 20, II = 21, GS = 24, KIN = 25;

// =====================================================================================================================
// quaternion and frame helpers ([x, y, z, w]; frames as column-major Float32Array(16) scaled by the character height)
// =====================================================================================================================
const _q = new Float64Array(4), _q2 = new Float64Array(4), _q3 = new Float64Array(4), _v3 = new Float64Array(3), _v4 = new Float64Array(3);
function qmul(o, oo, a, ao, b, bo) { // o[oo] = a[ao] * b[bo]; o may alias neither
  const ax = a[ao], ay = a[ao + 1], az = a[ao + 2], aw = a[ao + 3], bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3];
  o[oo] = aw * bx + ax * bw + ay * bz - az * by; o[oo + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oo + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oo + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
function qmulConj(o, oo, a, ao, b, bo) { // o = a * conj(b)
  const ax = a[ao], ay = a[ao + 1], az = a[ao + 2], aw = a[ao + 3], bx = -b[bo], by = -b[bo + 1], bz = -b[bo + 2], bw = b[bo + 3];
  o[oo] = aw * bx + ax * bw + ay * bz - az * by; o[oo + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oo + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oo + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
function qconjMul(o, oo, a, ao, b, bo) { // o = conj(a) * b
  const ax = -a[ao], ay = -a[ao + 1], az = -a[ao + 2], aw = a[ao + 3], bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3];
  o[oo] = aw * bx + ax * bw + ay * bz - az * by; o[oo + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oo + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oo + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
function qnorm(o, oo) { const l = Math.hypot(o[oo], o[oo + 1], o[oo + 2], o[oo + 3]) || 1; o[oo] /= l; o[oo + 1] /= l; o[oo + 2] /= l; o[oo + 3] /= l; }
// rotate (x, y, z) by q[qo] (inverse when inv) into out
function qrot(out, q, qo, x, y, z, inv) {
  const qx = inv ? -q[qo] : q[qo], qy = inv ? -q[qo + 1] : q[qo + 1], qz = inv ? -q[qo + 2] : q[qo + 2], qw = q[qo + 3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  out[0] = x + qw * tx + (qy * tz - qz * ty); out[1] = y + qw * ty + (qz * tx - qx * tz); out[2] = z + qw * tz + (qx * ty - qy * tx);
}
function qslerp(o, oo, a, ao, b, bo, t) {
  let bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3];
  let c = a[ao] * bx + a[ao + 1] * by + a[ao + 2] * bz + a[ao + 3] * bw;
  if (c < 0) { c = -c; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let k0 = 1 - t, k1 = t;
  if (c < 0.9995) { const th = Math.acos(c), s = Math.sin(th); k0 = Math.sin(k0 * th) / s; k1 = Math.sin(k1 * th) / s; }
  o[oo] = a[ao] * k0 + bx * k1; o[oo + 1] = a[ao + 1] * k0 + by * k1; o[oo + 2] = a[ao + 2] * k0 + bz * k1; o[oo + 3] = a[ao + 3] * k0 + bw * k1;
  qnorm(o, oo);
}
// quaternion from the rotation part of a (scaled) column-major frame
function qFromM(o, oo, m, mo) {
  const s = 1 / (Math.hypot(m[mo], m[mo + 1], m[mo + 2]) || 1);
  const m00 = m[mo] * s, m10 = m[mo + 1] * s, m20 = m[mo + 2] * s, m01 = m[mo + 4] * s, m11 = m[mo + 5] * s, m21 = m[mo + 6] * s, m02 = m[mo + 8] * s, m12 = m[mo + 9] * s, m22 = m[mo + 10] * s;
  const tr = m00 + m11 + m22;
  if (tr > 0) { const S = Math.sqrt(tr + 1) * 2; o[oo + 3] = 0.25 * S; o[oo] = (m21 - m12) / S; o[oo + 1] = (m02 - m20) / S; o[oo + 2] = (m10 - m01) / S; }
  else if (m00 > m11 && m00 > m22) { const S = Math.sqrt(1 + m00 - m11 - m22) * 2; o[oo + 3] = (m21 - m12) / S; o[oo] = 0.25 * S; o[oo + 1] = (m01 + m10) / S; o[oo + 2] = (m02 + m20) / S; }
  else if (m11 > m22) { const S = Math.sqrt(1 + m11 - m00 - m22) * 2; o[oo + 3] = (m02 - m20) / S; o[oo] = (m01 + m10) / S; o[oo + 1] = 0.25 * S; o[oo + 2] = (m12 + m21) / S; }
  else { const S = Math.sqrt(1 + m22 - m00 - m11) * 2; o[oo + 3] = (m10 - m01) / S; o[oo] = (m02 + m20) / S; o[oo + 1] = (m12 + m21) / S; o[oo + 2] = 0.25 * S; }
  qnorm(o, oo);
}
// frame from a quaternion, an origin and a scale
function mFromQ(m, mo, q, qo, px, py, pz, s) {
  const x = q[qo], y = q[qo + 1], z = q[qo + 2], w = q[qo + 3];
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  m[mo] = (1 - 2 * (yy + zz)) * s; m[mo + 1] = 2 * (xy + wz) * s; m[mo + 2] = 2 * (xz - wy) * s; m[mo + 3] = 0;
  m[mo + 4] = 2 * (xy - wz) * s; m[mo + 5] = (1 - 2 * (xx + zz)) * s; m[mo + 6] = 2 * (yz + wx) * s; m[mo + 7] = 0;
  m[mo + 8] = 2 * (xz + wy) * s; m[mo + 9] = 2 * (yz - wx) * s; m[mo + 10] = (1 - 2 * (xx + yy)) * s; m[mo + 11] = 0;
  m[mo + 12] = px; m[mo + 13] = py; m[mo + 14] = pz; m[mo + 15] = 1;
}
// q = RY(a) RX(b) RZ(c)
function qYXZ(o, oo, a, b, c) {
  const ca = Math.cos(a / 2), sa = Math.sin(a / 2), cb = Math.cos(b / 2), sb = Math.sin(b / 2), cc = Math.cos(c / 2), sc = Math.sin(c / 2);
  // RY*RX
  const x1 = ca * sb, y1 = sa * cb, z1 = -sa * sb, w1 = ca * cb;
  o[oo] = w1 * 0 + x1 * cc + y1 * sc; o[oo + 1] = y1 * cc - x1 * sc; o[oo + 2] = w1 * sc + z1 * cc; o[oo + 3] = w1 * cc - z1 * sc;
}
// q = RZ(a) RX(b) RY(c)
function qZXY(o, oo, a, b, c) {
  const ca = Math.cos(a / 2), sa = Math.sin(a / 2), cb = Math.cos(b / 2), sb = Math.sin(b / 2), cc = Math.cos(c / 2), sc = Math.sin(c / 2);
  const x1 = ca * sb, y1 = sa * sb, z1 = sa * cb, w1 = ca * cb; // RZ*RX
  o[oo] = x1 * cc - z1 * sc; o[oo + 1] = w1 * sc + y1 * cc; o[oo + 2] = z1 * cc + x1 * sc; o[oo + 3] = w1 * cc - y1 * sc;
}
function qX(o, oo, a) { o[oo] = Math.sin(a / 2); o[oo + 1] = 0; o[oo + 2] = 0; o[oo + 3] = Math.cos(a / 2); }
function qAxis(o, oo, x, y, z, a) { const l = Math.hypot(x, y, z) || 1, s = Math.sin(a / 2) / l; o[oo] = x * s; o[oo + 1] = y * s; o[oo + 2] = z * s; o[oo + 3] = Math.cos(a / 2); }
// shortest-arc rotation taking unit a to unit b
function qArc(o, oo, ax, ay, az, bx, by, bz) {
  const d = ax * bx + ay * by + az * bz;
  if (d < -0.9999) { o[oo] = 1; o[oo + 1] = 0; o[oo + 2] = 0; o[oo + 3] = 0; return; }
  o[oo] = ay * bz - az * by; o[oo + 1] = az * bx - ax * bz; o[oo + 2] = ax * by - ay * bx; o[oo + 3] = 1 + d; qnorm(o, oo);
}

// relative joint rotations (child in its parent's frame) from a pose vector, the way character.js builds the skeleton
const _hq = new Float64Array(8);
export function relFromPose(p, out) {
  qYXZ(out, 0, p[SYAW] * 0.5, p[SPITCH] * 0.5, p[SROLL] * 0.5);
  qYXZ(out, 4, p[SYAW] * 0.5, p[SPITCH] * 0.5, p[SROLL] * 0.5);
  qYXZ(_hq, 0, p[HYAW] * 0.45, p[HPITCH] * 0.45, p[HROLL] * 0.45); qYXZ(_hq, 4, p[HYAW] * 0.55, p[HPITCH] * 0.55, p[HROLL] * 0.55); qmul(out, 8, _hq, 0, _hq, 4);
  qZXY(out, 12, p[LSR], -p[LSP], -p[LST]); qX(out, 16, -p[LEL]);
  qZXY(out, 20, -p[RSR], -p[RSP], p[RST]); qX(out, 24, -p[REL]);
  qZXY(out, 28, p[LHR], -p[LHP], 0); qX(out, 32, p[LKN]); qX(out, 36, -(p[LKN] - p[LHP]) + p[LAN]);
  qZXY(out, 40, -p[RHR], -p[RHP], 0); qX(out, 44, p[RKN]); qX(out, 48, -(p[RKN] - p[RHP]) + p[RAN]);
}
// a relaxed standing pose
export function basePose(p) {
  p.fill(0); p[HIP] = 0.95; p[SPITCH] = 0.02; p[LSP] = 0.03; p[LSR] = 0.085; p[LEL] = 0.2; p[RSP] = 0.03; p[RSR] = 0.085; p[REL] = 0.2;
  p[LHR] = 0.035; p[LKN] = 0.03; p[RHR] = 0.035; p[RKN] = 0.03; p[LST] = 0.28; p[RST] = 0.28; return p;
}

// =====================================================================================================================
// the world as the solver sees it (swappable for the test bench)
// =====================================================================================================================
const NONE = [];
export const WORLD = {
  ground(x, z, y) { const m = G.map; return m && m.groundHeight ? Math.max(m.groundHeight(x, z, y), m.waterAt ? m.waterAt(x, z) - 1.4 : m.WATER_Y !== undefined ? m.WATER_Y - 1.4 : -1e9) : 0; },
  boxes(x0, z0, x1, z1) { return G.col ? G.col.query(x0, z0, x1, z1, this._bx || (this._bx = [])) : NONE; },
  props(x, z, r) { return G.props && G.props.near ? G.props.near(x, z, r, this._pr || (this._pr = [])) : NONE; },
  vehicles() { const ph = G.phys; if (ph && ph.vehicleList) return ph.vehicleList(); return G.vehicles && G.vehicles.list ? G.vehicles.list : NONE; },
};

// the top of a vehicle above its base at local forward offset lf (bonnet, windscreen, roof, rear window, boot), its
// slope d(top)/d(lf), and what part it is (1 bonnet, 2 windscreen, 3 roof, 4 rear)
const _vt = { y: 0, s: 0, part: 0, nose: 0 };
function vehTop(s, lf) {
  const hl = s.L / 2;
  if (s.kind === 'car') {
    const roof = s.H - 0.03, belt = s.belt, cowl = s.cowl, zWT = cowl - s.wind, zRT = s.deck + s.rear;
    _vt.nose = s.nose;
    if (lf >= cowl) { const L = Math.max(0.2, hl - cowl), t = clamp((lf - cowl) / L, 0, 1); _vt.y = belt + (s.nose - belt) * t; _vt.s = (s.nose - belt) / L; _vt.part = 1; }
    else if (lf >= zWT) { _vt.y = belt + (roof - belt) * (cowl - lf) / s.wind; _vt.s = -(roof - belt) / s.wind; _vt.part = 2; }
    else if (lf >= zRT) { _vt.y = roof; _vt.s = 0; _vt.part = 3; }
    else if (lf >= s.deck) { _vt.y = belt + (roof - belt) * (lf - s.deck) / s.rear; _vt.s = (roof - belt) / s.rear; _vt.part = 4; }
    else { const L = Math.max(0.2, s.deck + hl), t = clamp((s.deck - lf) / L, 0, 1); _vt.y = belt + (s.tail - belt) * t; _vt.s = (belt - s.tail) / L; _vt.part = 4; }
  } else if (s.kind === 'box') {
    const top = s.H - 0.05, belt = s.bus ? 1.22 : 1.3 + (s.gc - 0.26), hood = belt - (s.bus ? 0.02 : 0.3), zWB = hl - (s.hood || 0.5), zWT = zWB - (s.wsl || 0.5);
    _vt.nose = hood;
    if (lf >= zWB) { const L = Math.max(0.1, hl - zWB); _vt.y = belt + (hood - belt) * clamp((lf - zWB) / L, 0, 1); _vt.s = (hood - belt) / L; _vt.part = 1; }
    else if (lf >= zWT) { const L = s.wsl || 0.5; _vt.y = belt + (top - belt) * (zWB - lf) / L; _vt.s = -(top - belt) / L; _vt.part = 2; }
    else { _vt.y = top; _vt.s = 0; _vt.part = 3; }
  } else { _vt.y = s.H * 0.8; _vt.s = 0; _vt.part = 3; _vt.nose = s.H * 0.6; }
  return _vt;
}

// =====================================================================================================================
// the solver
// =====================================================================================================================
const _a = new Float64Array(3), _b = new Float64Array(3), _c = new Float64Array(3), _d = new Float64Array(3);
const CON = new Float64Array(64 * 12); // contacts of the current substep for the velocity pass
let nCon = 0, cVn = 0;

// body o rotated by the world vector (x, y, z) (an angular displacement)
function rotBy(S, o, x, y, z) {
  const qx = S[o + 3], qy = S[o + 4], qz = S[o + 5], qw = S[o + 6];
  S[o + 3] += 0.5 * (x * qw + y * qz - z * qy); S[o + 4] += 0.5 * (-x * qz + y * qw + z * qx);
  S[o + 5] += 0.5 * (x * qy - y * qx + z * qw); S[o + 6] += 0.5 * (-x * qx - y * qy - z * qz);
  const l = Math.hypot(S[o + 3], S[o + 4], S[o + 5], S[o + 6]) || 1; S[o + 3] /= l; S[o + 4] /= l; S[o + 5] /= l; S[o + 6] /= l;
}
// generalised inverse mass of body o for an angular push about the world unit n (local components left in _a)
function wAng(S, o, nx, ny, nz) {
  if (S[o + KIN]) { _a[0] = _a[1] = _a[2] = 0; return 0; }
  qrot(_a, S, o + 3, nx, ny, nz, true);
  return _a[0] * _a[0] * S[o + II] + _a[1] * _a[1] * S[o + II + 1] + _a[2] * _a[2] * S[o + II + 2];
}
// apply the angular impulse lambda * (I^-1 n) using the local components in L
function applyAng(S, o, L, lam) {
  if (S[o + KIN]) return;
  qrot(_d, S, o + 3, L[0] * S[o + II] * lam, L[1] * S[o + II + 1] * lam, L[2] * S[o + II + 2] * lam, false);
  rotBy(S, o, _d[0], _d[1], _d[2]);
}
// angular constraint: remove the rotation error e (rotation of b relative to a, world) with compliance at (= alpha/h^2)
function solveAng(S, oa, ob, ex, ey, ez, at) {
  const th = Math.hypot(ex, ey, ez); if (th < 1e-9) return 0;
  const nx = ex / th, ny = ey / th, nz = ez / th;
  const wa = wAng(S, oa, nx, ny, nz); _b[0] = _a[0]; _b[1] = _a[1]; _b[2] = _a[2];
  const wb = wAng(S, ob, nx, ny, nz);
  const w = wa + wb + at; if (w < 1e-12) return 0;
  const lam = th / w;
  if (wa > 0) applyAng(S, oa, _b, lam);
  if (wb > 0) applyAng(S, ob, _a, -lam);
  return lam;
}
// positional constraint between a point on a (lever ra) and a point on b (lever rb): close the gap d = Pb - Pa
function solvePos(S, oa, ob, rax, ray, raz, rbx, rby, rbz, dx, dy, dz, at) {
  const c = Math.hypot(dx, dy, dz); if (c < 1e-9) return 0;
  const nx = dx / c, ny = dy / c, nz = dz / c;
  const ka = S[oa + KIN] ? 0 : 1, kb = S[ob + KIN] ? 0 : 1;
  let wa = 0, wb = 0, ax = 0, ay = 0, az = 0;
  if (ka) { qrot(_a, S, oa + 3, ray * nz - raz * ny, raz * nx - rax * nz, rax * ny - ray * nx, true); ax = _a[0]; ay = _a[1]; az = _a[2]; wa = S[oa + IM] + ax * ax * S[oa + II] + ay * ay * S[oa + II + 1] + az * az * S[oa + II + 2]; }
  if (kb) { qrot(_c, S, ob + 3, rby * nz - rbz * ny, rbz * nx - rbx * nz, rbx * ny - rby * nx, true); wb = S[ob + IM] + _c[0] * _c[0] * S[ob + II] + _c[1] * _c[1] * S[ob + II + 1] + _c[2] * _c[2] * S[ob + II + 2]; }
  const w = wa + wb + at; if (w < 1e-12) return 0;
  const lam = c / w;
  if (ka) { const im = S[oa + IM] * lam; S[oa] += nx * im; S[oa + 1] += ny * im; S[oa + 2] += nz * im; _b[0] = ax; _b[1] = ay; _b[2] = az; applyAng(S, oa, _b, lam); }
  if (kb) { const im = S[ob + IM] * lam; S[ob] -= nx * im; S[ob + 1] -= ny * im; S[ob + 2] -= nz * im; applyAng(S, ob, _c, -lam); }
  return lam;
}
// a contact of body o (sphere centre at world lever r from the centre of mass, local lever rl) against a surface with
// normal n and penetration pen; the surface moved by (svx, svy, svz) this substep (vehicles); Coulomb friction mu
function contact(S, o, rlx, rly, rlz, nx, ny, nz, pen, mu, svx, svy, svz, vsx, vsy, vsz) {
  qrot(_v3, S, o + 3, rlx, rly, rlz, false); const rx = _v3[0], ry = _v3[1], rz = _v3[2];
  // velocity of the point before this substep's corrections, for the velocity pass
  const vx = S[o + V] + S[o + W + 1] * rz - S[o + W + 2] * ry, vy = S[o + V + 1] + S[o + W + 2] * rx - S[o + W] * rz, vz = S[o + V + 2] + S[o + W] * ry - S[o + W + 1] * rx;
  const vnPre = (vx - vsx) * nx + (vy - vsy) * ny + (vz - vsz) * nz; cVn = vnPre;
  qrot(_a, S, o + 3, ry * nz - rz * ny, rz * nx - rx * nz, rx * ny - ry * nx, true);
  const w = S[o + IM] + _a[0] * _a[0] * S[o + II] + _a[1] * _a[1] * S[o + II + 1] + _a[2] * _a[2] * S[o + II + 2];
  const ln = pen / w, im = S[o + IM] * ln;
  S[o] += nx * im; S[o + 1] += ny * im; S[o + 2] += nz * im; _b[0] = _a[0]; _b[1] = _a[1]; _b[2] = _a[2]; applyAng(S, o, _b, ln);
  // friction: how far the contact point slid over the surface this substep
  if (mu > 0) {
    qrot(_v3, S, o + 3, rlx, rly, rlz, false); qrot(_v4, S, o + PQ, rlx, rly, rlz, false);
    let dx = S[o] + _v3[0] - S[o + PX] - _v4[0] - svx, dy = S[o + 1] + _v3[1] - S[o + PX + 1] - _v4[1] - svy, dz = S[o + 2] + _v3[2] - S[o + PX + 2] - _v4[2] - svz;
    const dn = dx * nx + dy * ny + dz * nz; dx -= nx * dn; dy -= ny * dn; dz -= nz * dn;
    const lt = Math.hypot(dx, dy, dz);
    if (lt > 1e-9) {
      const tx = dx / lt, ty = dy / lt, tz = dz / lt, r2x = _v3[0], r2y = _v3[1], r2z = _v3[2];
      qrot(_a, S, o + 3, r2y * tz - r2z * ty, r2z * tx - r2x * tz, r2x * ty - r2y * tx, true);
      const wt = S[o + IM] + _a[0] * _a[0] * S[o + II] + _a[1] * _a[1] * S[o + II + 1] + _a[2] * _a[2] * S[o + II + 2];
      const lt2 = Math.min(lt / wt, mu * ln), it = S[o + IM] * lt2;
      S[o] -= tx * it; S[o + 1] -= ty * it; S[o + 2] -= tz * it; _b[0] = _a[0]; _b[1] = _a[1]; _b[2] = _a[2]; applyAng(S, o, _b, -lt2);
    }
  }
  if (nCon < 64) { const k = nCon++ * 12; CON[k] = o; CON[k + 1] = nx; CON[k + 2] = ny; CON[k + 3] = nz; CON[k + 4] = rlx; CON[k + 5] = rly; CON[k + 6] = rlz; CON[k + 7] = vnPre; CON[k + 8] = vsx; CON[k + 9] = vsy; CON[k + 10] = vsz; CON[k + 11] = mu; }
  return ln;
}

// closest points between segments p1-q1 and p2-q2: returns s, t in _c[0], _c[1]
function segSeg(p1x, p1y, p1z, q1x, q1y, q1z, p2x, p2y, p2z, q2x, q2y, q2z) {
  const d1x = q1x - p1x, d1y = q1y - p1y, d1z = q1z - p1z, d2x = q2x - p2x, d2y = q2y - p2y, d2z = q2z - p2z, rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz;
  let s, t;
  const c = d1x * rx + d1y * ry + d1z * rz, b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b;
  s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0;
  t = (b * s + f) / e;
  if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
  _c[0] = s; _c[1] = t;
}

// =====================================================================================================================
// one body record
// =====================================================================================================================
const _jt = new Float64Array(NJ * 4), _pose = new Float32Array(NPOSE);
// a small deterministic random stream per body
function rnd(r) { r.rs = (Math.imul(r.rs ^ (r.rs >>> 15), 2246822519) + 0x9e3779b9) | 0; return ((r.rs >>> 0) % 100000) / 100000; }
function newRec(c) {
  const rec = {
    c, mode: 'react', S: new Float64Array(NBD * ST), K: new Float64Array(NBD * 14), JA: new Float64Array(NJ * 6), JT: new Float64Array(NJ * 4),
    js: new Float32Array(NJ), jd: new Float32Array(NJ), kick: new Float64Array(NJ * 3), kickT: 0,
    PT: null, PR: null, gy: null, gyAt: null, h: 1, mass: 75, init: false, W: null, frozen: false, fade: 0, fadeT: 0,
    x: c.x, y: c.y, z: c.z, yaw: c.yaw, t: 0, calm: 0, settle: 0, airT: 0, gcount: 0, torsoGround: false, landV: 0, impact: 0, maxV: 0,
    hits: [], kind: 'bullet', beh: 'limp', dead: false, rs: (c.variant || Math.random()) * 1e9 | 0, wound: null, woundB: -1, wounded: 0, faceUp: true, fallDir: [0, 1], spin: 0, seed: (c.variant ?? Math.random()) % 1,
    st: null, getup: null, lod: 0, drawnF: -1, budgetMs: 0, veh: [], vehHit: new Map(), lastGood: null, resets: 0, cheap: false, wantUp: false, upAt: 0, noUp: false, downT: 0,
    nOth: 0, oth: null, waterY: -1e9, mu: 0.75, linDamp: 0.05, angDamp: 0.6, gn: new Float64Array([0, 1, 0]), gHit: new Uint8Array(NBD), wHit: 0, boxes: null, props: new Float64Array(32), nprops: 0, ground: WORLD.ground,
  };
  // inside a building with more than one level (world/inworld.js floor zones) the body lands on the level it fell from
  rec.ground = (x, z) => WORLD.ground(x, z, rec.c.y);
  return rec;
}

// body masses, inertia, joint anchors and contact spheres for this character's size and build
function setupBody(r, c, D) {
  const h = r.h = c.look.height || 1, fat = Math.max(-0.3, D ? D.fat || 0 : 0), belly = D ? D.belly || 0 : 0, sk = D && D.sk ? D.sk : { shX: 0.185, hipX: 0.092 };
  const S = r.S; let M = 0;
  r.PT = new Float64Array(NBD * 12); r.PN = new Uint8Array(NBD); r.PR = new Float64Array(NBD * 7);
  for (let i = 0; i < NBD; i++) {
    const b = BD[i], o = i * ST, trunk = i <= CHE, wide = trunk ? 1 + 0.1 * fat + (i === ABD ? 0.12 * belly : 0) : 1 + 0.05 * fat;
    const m = b.m * h * h * h * (trunk ? 1 + 0.18 * fat : 1 + 0.08 * fat); M += m;
    S[o + IM] = 1 / m;
    let Ix, Iy, Iz;
    if (b.box) { const w = b.box[0] * h * wide, hh = b.box[1] * h, d = b.box[2] * h * wide; Ix = m * (hh * hh + d * d) / 12; Iy = m * (w * w + d * d) / 12; Iz = m * (w * w + hh * hh) / 12; }
    else { const L = Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1], b.b[2] - b.a[2]) * h + 2 * b.r * h, rr = b.r * h; Ix = Iz = m * (L * L / 12 + rr * rr / 4); Iy = Math.max(m * rr * rr / 2, Ix * 0.3); }
    S[o + II] = 1 / Ix; S[o + II + 1] = 1 / Iy; S[o + II + 2] = 1 / Iz;
    S[o + GS] = 1; S[o + KIN] = 0;
    const cx = b.com[0] * h, cy = b.com[1] * h, cz = b.com[2] * h, rad = b.r * h * wide;
    const P = r.PT, pk = i * 12;
    P[pk] = b.a[0] * h * wide - cx; P[pk + 1] = b.a[1] * h - cy; P[pk + 2] = b.a[2] * h - cz; P[pk + 3] = rad;
    P[pk + 4] = b.b[0] * h * wide - cx; P[pk + 5] = b.b[1] * h - cy; P[pk + 6] = b.b[2] * h - cz; P[pk + 7] = rad;
    if (MID[i]) { P[pk + 8] = (P[pk] + P[pk + 4]) / 2; P[pk + 9] = (P[pk + 1] + P[pk + 5]) / 2; P[pk + 10] = (P[pk + 2] + P[pk + 6]) / 2; P[pk + 11] = rad; r.PN[i] = 3; } else r.PN[i] = 2;
    const R = r.PR, rk = i * 7; R[rk] = P[pk]; R[rk + 1] = P[pk + 1]; R[rk + 2] = P[pk + 2]; R[rk + 3] = P[pk + 4]; R[rk + 4] = P[pk + 5]; R[rk + 5] = P[pk + 6]; R[rk + 6] = rad;
  }
  r.mass = M; r.kscale = Math.pow(h, 4) * (1 + 0.15 * fat);
  // joint anchors relative to each body's centre of mass
  for (let j = 0; j < NJ; j++) {
    const J = JD[j], bp = BD[J.p], bc = BD[J.c], k = j * 6;
    const px = J.sx ? J.sx * sk.shX * h : J.hx ? J.hx * sk.hipX * h : J.piv[0] * h, py = J.piv[1] * h, pz = J.piv[2] * h;
    r.JA[k] = px - bp.com[0] * h; r.JA[k + 1] = py - bp.com[1] * h; r.JA[k + 2] = pz - bp.com[2] * h;
    r.JA[k + 3] = -bc.com[0] * h; r.JA[k + 4] = -bc.com[1] * h; r.JA[k + 5] = -bc.com[2] * h;
  }
  r.gy = new Float64Array(NBD * 3); r.gyAt = new Float64Array(NBD * 6).fill(1e9);
  r.lastGood = new Float64Array(NBD * ST);
}
// a body's state from the skeleton: frame orientation and origin (the head body sits on the neck pivot). kinSlot -1
// writes the live state, 0 / 7 the kinematic start / end slot
function bodyFromW(r, Wm, i, kinSlot) {
  const S = r.S, o = i * ST, mo = BONE_OF[i] * 16, b = BD[i], h = r.h;
  const q = kinSlot >= 0 ? r.K : S, po = kinSlot >= 0 ? i * 14 + kinSlot : o;
  qFromM(q, po + 3, Wm, mo);
  let ox = Wm[mo + 12], oy = Wm[mo + 13], oz = Wm[mo + 14];
  if (i === HED) { const n = BN.neck * 16; ox = Wm[n + 12]; oy = Wm[n + 13]; oz = Wm[n + 14]; }
  qrot(_v3, q, po + 3, b.com[0] * h, b.com[1] * h, b.com[2] * h, false);
  q[po] = ox + _v3[0]; q[po + 1] = oy + _v3[1]; q[po + 2] = oz + _v3[2];
}
// the frame origin of body i (where its bone starts)
function bodyOrigin(r, i, out) {
  const S = r.S, o = i * ST, b = BD[i], h = r.h;
  qrot(out, S, o + 3, b.com[0] * h, b.com[1] * h, b.com[2] * h, false);
  out[0] = S[o] - out[0]; out[1] = S[o + 1] - out[1]; out[2] = S[o + 2] - out[2];
}
// copy a body's current state into both kinematic slots
function kinHold(r, i) { const S = r.S, K = r.K, o = i * ST, k = i * 14; for (let a = 0; a < 7; a++) { K[k + a] = S[o + a]; K[k + 7 + a] = S[o + a]; } }
// joint relative rotation of the current state (child in the parent frame)
function relOf(r, j, out, oo) { const J = JD[j]; qconjMul(out, oo, r.S, J.p * ST + Q, r.S, J.c * ST + Q); }

// ---------------------------------------------------------------------------------------------------------------------
// one substep
// ---------------------------------------------------------------------------------------------------------------------
const _e = new Float64Array(4), _t = new Float64Array(4);
function substep(r, h, a, n, cheap) {
  const S = r.S, K = r.K, h2 = h * h;
  // integrate
  for (let i = 0; i < NBD; i++) {
    const o = i * ST;
    S[o + PX] = S[o]; S[o + PX + 1] = S[o + 1]; S[o + PX + 2] = S[o + 2];
    S[o + PQ] = S[o + 3]; S[o + PQ + 1] = S[o + 4]; S[o + PQ + 2] = S[o + 5]; S[o + PQ + 3] = S[o + 6];
    if (S[o + KIN]) {
      const k = i * 14;
      S[o] = lerp(K[k], K[k + 7], a); S[o + 1] = lerp(K[k + 1], K[k + 8], a); S[o + 2] = lerp(K[k + 2], K[k + 9], a);
      qslerp(S, o + 3, K, k + 3, K, k + 10, a);
      continue;
    }
    S[o + V + 1] -= GRAV * S[o + GS] * h;
    if (S[o + 1] < r.waterY) { // afloat: buoyancy (a body barely floats) and the drag of the water
      const k = Math.min(1, (r.waterY - S[o + 1]) / 0.25); S[o + V + 1] += GRAV * (i <= HED ? 1.12 : 0.95) * k * h;
      const d = Math.max(0, 1 - 2.5 * h); S[o + V] *= d; S[o + V + 1] *= d; S[o + V + 2] *= d; S[o + W] *= d; S[o + W + 1] *= d; S[o + W + 2] *= d;
    }
    S[o] += S[o + V] * h; S[o + 1] += S[o + V + 1] * h; S[o + 2] += S[o + V + 2] * h;
    const wx = S[o + W] * h, wy = S[o + W + 1] * h, wz = S[o + W + 2] * h;
    if (wx !== 0 || wy !== 0 || wz !== 0) rotBy(S, o, wx, wy, wz);
  }
  // joints: attachment points meet
  for (let j = 0; j < NJ; j++) {
    const J = JD[j], oa = J.p * ST, ob = J.c * ST, k = j * 6;
    qrot(_v3, S, oa + 3, r.JA[k], r.JA[k + 1], r.JA[k + 2], false); const rax = _v3[0], ray = _v3[1], raz = _v3[2];
    qrot(_v4, S, ob + 3, r.JA[k + 3], r.JA[k + 4], r.JA[k + 5], false);
    solvePos(S, oa, ob, rax, ray, raz, _v4[0], _v4[1], _v4[2], S[ob] + _v4[0] - S[oa] - rax, S[ob + 1] + _v4[1] - S[oa + 1] - ray, S[ob + 2] + _v4[2] - S[oa + 2] - raz, 0);
  }
  // motors: track the target pose with the compliance of the current muscle strength
  const ks = r.kscale;
  for (let j = 0; j < NJ; j++) {
    const s = r.js[j]; if (s < 0.002) continue;
    const J = JD[j], oa = J.p * ST, ob = J.c * ST;
    if (S[oa + KIN] && S[ob + KIN]) continue;
    const kk = j * 3, kx = r.kick[kk], ky = r.kick[kk + 1], kz = r.kick[kk + 2];
    if (kx !== 0 || ky !== 0 || kz !== 0) { qAxis(_t, 0, kx, ky, kz, Math.hypot(kx, ky, kz)); qmul(_q3, 0, _t, 0, r.JT, j * 4); qmul(_q2, 0, S, oa + 3, _q3, 0); }
    else qmul(_q2, 0, S, oa + 3, r.JT, j * 4);
    qmulConj(_e, 0, S, ob + 3, _q2, 0); if (_e[3] < 0) { _e[0] = -_e[0]; _e[1] = -_e[1]; _e[2] = -_e[2]; }
    solveAng(S, oa, ob, 2 * _e[0], 2 * _e[1], 2 * _e[2], 1 / (J.k * ks * s) / h2);
  }
  // joint limits (after the motors, so a strong motor never drives a limb through them)
  for (let j = 0; j < NJ; j++) {
    const J = JD[j], oa = J.p * ST, ob = J.c * ST;
    if (S[oa + KIN] && S[ob + KIN]) continue;
    if (J.hinge) {
      qrot(_v3, S, oa + 3, 1, 0, 0, false); qrot(_v4, S, ob + 3, 1, 0, 0, false);
      solveAng(S, oa, ob, _v3[1] * _v4[2] - _v3[2] * _v4[1], _v3[2] * _v4[0] - _v3[0] * _v4[2], _v3[0] * _v4[1] - _v3[1] * _v4[0], 0);
      qrot(_v3, S, oa + 3, 1, 0, 0, false); const nx = _v3[0], ny = _v3[1], nz = _v3[2];
      qrot(_v3, S, oa + 3, 0, -1, 0, false); qrot(_v4, S, ob + 3, 0, -1, 0, false);
      const cx = _v3[1] * _v4[2] - _v3[2] * _v4[1], cy = _v3[2] * _v4[0] - _v3[0] * _v4[2], cz = _v3[0] * _v4[1] - _v3[1] * _v4[0];
      const phi = Math.atan2(nx * cx + ny * cy + nz * cz, _v3[0] * _v4[0] + _v3[1] * _v4[1] + _v3[2] * _v4[2]);
      const lo = J.hinge[0], hi = J.hinge[1];
      if (phi < lo) solveAng(S, oa, ob, (phi - lo) * nx, (phi - lo) * ny, (phi - lo) * nz, 0);
      else if (phi > hi) solveAng(S, oa, ob, (phi - hi) * nx, (phi - hi) * ny, (phi - hi) * nz, 0);
    } else {
      // swing: the child's bone axis in the parent frame, inside an elliptical cone
      const up = J.up;
      qrot(_v4, S, ob + 3, 0, up, 0, false); qrot(_v3, S, oa + 3, _v4[0], _v4[1], _v4[2], true);
      const dx = _v3[0], dy = _v3[1], dz = _v3[2], rho = Math.hypot(dx, dz);
      if (rho > 1e-6) {
        const th = Math.atan2(rho, dy * up), uf = dz / rho, ul = dx * (J.side || 1) / rho;
        const L = J.lim, A = uf >= 0 ? L[0] : L[1], B = ul >= 0 ? L[2] : L[3], tm = 1 / Math.sqrt(uf * uf / (A * A) + ul * ul / (B * B));
        if (th > tm) { qrot(_v3, S, oa + 3, up * dz / rho, 0, -up * dx / rho, false); const ex = th - tm; solveAng(S, oa, ob, _v3[0] * ex, _v3[1] * ex, _v3[2] * ex, 0); }
      }
      // twist about the mean bone axis
      qrot(_v3, S, oa + 3, 0, up, 0, false); qrot(_v4, S, ob + 3, 0, up, 0, false);
      let nx = _v3[0] + _v4[0], ny = _v3[1] + _v4[1], nz = _v3[2] + _v4[2]; const nl = Math.hypot(nx, ny, nz);
      if (nl > 1e-3) {
        nx /= nl; ny /= nl; nz /= nl;
        qrot(_v3, S, oa + 3, 0, 0, 1, false); qrot(_v4, S, ob + 3, 0, 0, 1, false);
        let d1 = _v3[0] * nx + _v3[1] * ny + _v3[2] * nz; const b1x = _v3[0] - nx * d1, b1y = _v3[1] - ny * d1, b1z = _v3[2] - nz * d1;
        d1 = _v4[0] * nx + _v4[1] * ny + _v4[2] * nz; const b2x = _v4[0] - nx * d1, b2y = _v4[1] - ny * d1, b2z = _v4[2] - nz * d1;
        const cx = b1y * b2z - b1z * b2y, cy = b1z * b2x - b1x * b2z, cz = b1x * b2y - b1y * b2x;
        const phi = Math.atan2(nx * cx + ny * cy + nz * cz, b1x * b2x + b1y * b2y + b1z * b2z);
        if (phi < J.tw[0]) solveAng(S, oa, ob, (phi - J.tw[0]) * nx, (phi - J.tw[0]) * ny, (phi - J.tw[0]) * nz, 0);
        else if (phi > J.tw[1]) solveAng(S, oa, ob, (phi - J.tw[1]) * nx, (phi - J.tw[1]) * ny, (phi - J.tw[1]) * nz, 0);
      }
    }
  }
  // contacts with the world
  nCon = 0;
  const P = r.PT, mu = r.mu, vehs = r.veh, nv = vehs.length, boxes = r.boxes, nb = boxes ? boxes.length : 0, gnx = r.gn[0], gny = r.gn[1], gnz = r.gn[2];
  let gc = 0;
  for (let i = 0; i < NBD; i++) {
    const o = i * ST; if (S[o + KIN]) continue;
    const np = r.PN[i];
    for (let pi = 0; pi < np; pi++) {
      const pk = i * 12 + pi * 4, lx = P[pk], ly = P[pk + 1], lz = P[pk + 2], rad = P[pk + 3];
      qrot(_v3, S, o + 3, lx, ly, lz, false);
      const cx = S[o] + _v3[0], cy = S[o + 1] + _v3[1], cz = S[o + 2] + _v3[2];
      // ground (height cached per sphere, refreshed when it moves away)
      const gi = i * 3 + pi, gk = gi * 2;
      if (Math.abs(cx - r.gyAt[gk]) + Math.abs(cz - r.gyAt[gk + 1]) > 0.15) { r.gy[gi] = r.ground(cx, cz); r.gyAt[gk] = cx; r.gyAt[gk + 1] = cz; }
      const pen = (r.gy[gi] + rad - cy) * gny;
      if (pen > 0) { contact(S, o, lx, ly, lz, gnx, gny, gnz, pen, mu, 0, 0, 0, 0, 0, 0); gc++; r.gHit[i] = 1; }
      // walls, kerbs, low cover (axis-aligned boxes)
      for (let bi = 0; bi < nb; bi++) {
        const B = boxes[bi];
        const qx = cx < B.x0 ? B.x0 : cx > B.x1 ? B.x1 : cx, qy = cy < B.y0 ? B.y0 : cy > B.y1 ? B.y1 : cy, qz = cz < B.z0 ? B.z0 : cz > B.z1 ? B.z1 : cz;
        const ex = cx - qx, ey = cy - qy, ez = cz - qz, d2 = ex * ex + ey * ey + ez * ez;
        if (d2 >= rad * rad) continue;
        if (d2 > 1e-10) { const d = Math.sqrt(d2); contact(S, o, lx, ly, lz, ex / d, ey / d, ez / d, rad - d, mu, 0, 0, 0, 0, 0, 0); }
        else { // inside: out through the nearest side or the top
          const l = cx - B.x0, rr = B.x1 - cx, t = cz - B.z0, bb = B.z1 - cz, up2 = B.y1 - cy, m = Math.min(l, rr, t, bb, up2);
          if (m === up2) contact(S, o, lx, ly, lz, 0, 1, 0, up2 + rad, mu, 0, 0, 0, 0, 0, 0);
          else if (m === l) contact(S, o, lx, ly, lz, -1, 0, 0, l + rad, mu, 0, 0, 0, 0, 0, 0);
          else if (m === rr) contact(S, o, lx, ly, lz, 1, 0, 0, rr + rad, mu, 0, 0, 0, 0, 0, 0);
          else if (m === t) contact(S, o, lx, ly, lz, 0, 0, -1, t + rad, mu, 0, 0, 0, 0, 0, 0);
          else contact(S, o, lx, ly, lz, 0, 0, 1, bb + rad, mu, 0, 0, 0, 0, 0, 0);
        }
        r.wHit = 1;
      }
      // round props: posts, hydrants, bins
      for (let k = 0; k < r.nprops; k++) {
        const pk2 = k * 4, px = r.props[pk2], pz = r.props[pk2 + 1], pr = r.props[pk2 + 2] + rad, top = r.props[pk2 + 3];
        if (cy - rad > top) continue;
        const ex = cx - px, ez = cz - pz, d2 = ex * ex + ez * ez; if (d2 >= pr * pr || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), side = pr - d, over = top + rad - cy;
        if (over < side && over < 0.25) contact(S, o, lx, ly, lz, 0, 1, 0, over, mu, 0, 0, 0, 0, 0, 0);
        else contact(S, o, lx, ly, lz, ex / d, 0, ez / d, side, mu, 0, 0, 0, 0, 0, 0);
      }
      // other bodies (a pile-up, a body falling onto a corpse)
      for (let k = 0; k < r.nOth; k++) {
        const O = r.oth, w = k * 7, ax = O[w], ay = O[w + 1], az = O[w + 2], ex = O[w + 3] - ax, ey = O[w + 4] - ay, ez = O[w + 5] - az, rr = O[w + 6] + rad;
        const t = clamp(((cx - ax) * ex + (cy - ay) * ey + (cz - az) * ez) / (ex * ex + ey * ey + ez * ez || 1), 0, 1);
        const dx = cx - ax - ex * t, dy = cy - ay - ey * t, dz = cz - az - ez * t, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= rr * rr || d2 < 1e-8) continue;
        const d = Math.sqrt(d2); contact(S, o, lx, ly, lz, dx / d, dy / d, dz / d, (rr - d) * 0.5, 0.6, 0, 0, 0, 0, 0, 0);
      }
      // vehicles: their bonnet, windscreen and roof profile; moving, with the face decided by where the point came from
      for (let vi = 0; vi < nv; vi++) {
        const E = vehs[vi], s = E.s, hl = E.hl, hw = E.hw;
        const vx0 = lerp(E.x0, E.x1, a), vz0 = lerp(E.z0, E.z1, a), yaw = lerp(E.yaw0, E.yaw1, a), fx = Math.sin(yaw), fz = Math.cos(yaw);
        const dx = cx - vx0, dz = cz - vz0, lf = dx * fx + dz * fz, ll = dx * fz - dz * fx, ly2 = cy - E.y;
        if (lf > hl + rad || lf < -hl - rad || ll > hw + rad || ll < -hw - rad || ly2 > E.H + rad || ly2 < -rad) continue;
        const T = vehTop(s, lf > hl ? hl : lf < -hl ? -hl : lf), topY = T.y, sl = T.s, part = T.part, nose = T.nose;
        if (ly2 > topY + rad) continue;
        const svx = E.vx + E.av * dz, svz = E.vz - E.av * dx; // the car's surface velocity at this point
        if (ly2 < E.gc) { // under the car: dragged along, and the car rides over
          if (ly2 + rad > E.gc) contact(S, o, lx, ly, lz, 0, -1, 0, (ly2 + rad - E.gc) * 0.4, 0.3, svx * h, 0, svz * h, svx, 0, svz);
          E.under++; continue;
        }
        // where was this point a substep ago, relative to the car then?
        qrot(_v4, S, o + PQ, lx, ly, lz, false);
        const pxp = S[o + PX] + _v4[0], pyp = S[o + PX + 1] + _v4[1], pzp = S[o + PX + 2] + _v4[2], ap = a - 1 / n;
        const vxp = lerp(E.x0, E.x1, ap), vzp = lerp(E.z0, E.z1, ap), yp = lerp(E.yaw0, E.yaw1, ap), fxp = Math.sin(yp), fzp = Math.cos(yp);
        const lfp = (pxp - vxp) * fxp + (pzp - vzp) * fzp, llp = (pxp - vxp) * fzp - (pzp - vzp) * fxp, lyp = pyp - E.y;
        const nrm = Math.sqrt(1 + sl * sl);
        const pT = (topY + rad - ly2) / nrm, pF = hl + rad - lf, pB = hl + rad + lf, pS = hw + rad - Math.abs(ll);
        let face;
        const wasTop = lyp > vehTop(s, clamp(lfp, -hl, hl)).y + rad * 0.3;
        if (lfp > hl + rad * 0.3 && Math.abs(llp) < hw + rad && ly2 < nose + rad && lf > 0) face = 1;
        else if (wasTop) face = 0;
        else if (Math.abs(llp) > hw + rad * 0.3) face = 3;
        else if (lfp < -hl - rad * 0.3) face = 2;
        else { const m = Math.min(pT, pF, pB, pS); face = m === pT ? 0 : m === pF ? 1 : m === pB ? 2 : 3; }
        let nx, ny, nz, pen;
        if (face === 0) { nx = -sl * fx / nrm; ny = 1 / nrm; nz = -sl * fz / nrm; pen = pT; }
        else if (face === 1) { nx = fx; ny = 0; nz = fz; pen = pF; }
        else if (face === 2) { nx = -fx; ny = 0; nz = -fz; pen = pB; }
        else { const sg = ll >= 0 ? 1 : -1; nx = fz * sg; ny = 0; nz = -fx * sg; pen = pS; }
        if (pen <= 0) continue;
        contact(S, o, lx, ly, lz, nx, ny, nz, pen, 0.42, svx * h, 0, svz * h, svx, 0, svz);
        const vn = -cVn;
        if (vn > E.imp) { E.imp = vn; E.part = face === 0 ? part : 0; E.px = cx; E.py = cy; E.pz = cz; E.body = i; }
        E.touch++;
      }
    }
  }
  r.gcount += gc;
  // the body against itself
  if (!cheap) {
    const R = r.PR;
    for (let k = 0; k < SELF.length; k++) {
      const i = SELF[k][0], j = SELF[k][1], oi = i * ST, oj = j * ST;
      if (S[oi + KIN] && S[oj + KIN]) continue;
      const ri = i * 7, rj = j * 7, rsum = R[ri + 6] + R[rj + 6];
      const mx = S[oi] - S[oj], my = S[oi + 1] - S[oj + 1], mz = S[oi + 2] - S[oj + 2], reach = rsum + 0.5 * r.h;
      if (mx * mx + my * my + mz * mz > reach * reach) continue;
      qrot(_v3, S, oi + 3, R[ri], R[ri + 1], R[ri + 2], false); const a0x = _v3[0], a0y = _v3[1], a0z = _v3[2];
      qrot(_v3, S, oi + 3, R[ri + 3], R[ri + 4], R[ri + 5], false); const a1x = _v3[0], a1y = _v3[1], a1z = _v3[2];
      qrot(_v3, S, oj + 3, R[rj], R[rj + 1], R[rj + 2], false); const b0x = _v3[0], b0y = _v3[1], b0z = _v3[2];
      qrot(_v3, S, oj + 3, R[rj + 3], R[rj + 4], R[rj + 5], false); const b1x = _v3[0], b1y = _v3[1], b1z = _v3[2];
      segSeg(S[oi] + a0x, S[oi + 1] + a0y, S[oi + 2] + a0z, S[oi] + a1x, S[oi + 1] + a1y, S[oi + 2] + a1z, S[oj] + b0x, S[oj + 1] + b0y, S[oj + 2] + b0z, S[oj] + b1x, S[oj + 1] + b1y, S[oj + 2] + b1z);
      const s = _c[0], t = _c[1];
      const rix = a0x + (a1x - a0x) * s, riy = a0y + (a1y - a0y) * s, riz = a0z + (a1z - a0z) * s, rjx = b0x + (b1x - b0x) * t, rjy = b0y + (b1y - b0y) * t, rjz = b0z + (b1z - b0z) * t;
      const dx = S[oj] + rjx - S[oi] - rix, dy = S[oj + 1] + rjy - S[oi + 1] - riy, dz = S[oj + 2] + rjz - S[oi + 2] - riz, d = Math.hypot(dx, dy, dz);
      if (d >= rsum || d < 1e-6) continue;
      const pen = rsum - d;
      solvePos(S, oi, oj, rix, riy, riz, rjx, rjy, rjz, -dx / d * pen, -dy / d * pen, -dz / d * pen, 0);
    }
  }
  // velocities from the positions
  for (let i = 0; i < NBD; i++) {
    const o = i * ST;
    S[o + V] = (S[o] - S[o + PX]) / h; S[o + V + 1] = (S[o + 1] - S[o + PX + 1]) / h; S[o + V + 2] = (S[o + 2] - S[o + PX + 2]) / h;
    qmulConj(_q, 0, S, o + 3, S, o + PQ); const sg = _q[3] < 0 ? -2 / h : 2 / h;
    S[o + W] = _q[0] * sg; S[o + W + 1] = _q[1] * sg; S[o + W + 2] = _q[2] * sg;
  }
  // velocity pass: contacts lose the pop of the position correction (and keep a little bounce on hard impacts)
  for (let k = 0; k < nCon; k++) {
    const c = k * 12, o = CON[c]; if (S[o + KIN]) continue;
    const nx = CON[c + 1], ny = CON[c + 2], nz = CON[c + 3];
    qrot(_v3, S, o + 3, CON[c + 4], CON[c + 5], CON[c + 6], false); const rx = _v3[0], ry = _v3[1], rz = _v3[2];
    const vx = S[o + V] + S[o + W + 1] * rz - S[o + W + 2] * ry - CON[c + 8], vy = S[o + V + 1] + S[o + W + 2] * rx - S[o + W] * rz - CON[c + 9], vz = S[o + V + 2] + S[o + W] * ry - S[o + W + 1] * rx - CON[c + 10];
    const vn = vx * nx + vy * ny + vz * nz, pre = CON[c + 7], want = pre < -2 ? -0.12 * pre : 0;
    if (vn <= want) continue;
    qrot(_a, S, o + 3, ry * nz - rz * ny, rz * nx - rx * nz, rx * ny - ry * nx, true);
    const w = S[o + IM] + _a[0] * _a[0] * S[o + II] + _a[1] * _a[1] * S[o + II + 1] + _a[2] * _a[2] * S[o + II + 2];
    const J = (want - vn) / w, im = J * S[o + IM];
    S[o + V] += nx * im; S[o + V + 1] += ny * im; S[o + V + 2] += nz * im;
    qrot(_d, S, o + 3, _a[0] * S[o + II] * J, _a[1] * S[o + II + 1] * J, _a[2] * S[o + II + 2] * J, false);
    S[o + W] += _d[0]; S[o + W + 1] += _d[1]; S[o + W + 2] += _d[2];
  }
  // joint damping: muscle and soft tissue soak up relative motion
  for (let j = 0; j < NJ; j++) {
    const kd = r.jd[j]; if (kd <= 0) continue;
    const J = JD[j], oa = J.p * ST, ob = J.c * ST; if (S[oa + KIN] && S[ob + KIN]) continue;
    const f = Math.min(1, kd * h), dx = (S[ob + W] - S[oa + W]) * f, dy = (S[ob + W + 1] - S[oa + W + 1]) * f, dz = (S[ob + W + 2] - S[oa + W + 2]) * f, m = Math.hypot(dx, dy, dz);
    if (m < 1e-6) continue;
    const nx = dx / m, ny = dy / m, nz = dz / m;
    const wa = wAng(S, oa, nx, ny, nz); _b[0] = _a[0] * S[oa + II]; _b[1] = _a[1] * S[oa + II + 1]; _b[2] = _a[2] * S[oa + II + 2];
    const wb = wAng(S, ob, nx, ny, nz); if (wa + wb < 1e-12) continue;
    const L = m / (wa + wb);
    if (wa > 0) { qrot(_d, S, oa + 3, _b[0] * L, _b[1] * L, _b[2] * L, false); S[oa + W] += _d[0]; S[oa + W + 1] += _d[1]; S[oa + W + 2] += _d[2]; }
    if (wb > 0) { qrot(_d, S, ob + 3, _a[0] * S[ob + II] * L, _a[1] * S[ob + II + 1] * L, _a[2] * S[ob + II + 2] * L, false); S[ob + W] -= _d[0]; S[ob + W + 1] -= _d[1]; S[ob + W + 2] -= _d[2]; }
  }
  // air drag, and a hard cap on anything wild
  const ld = Math.max(0, 1 - r.linDamp * h), ad = Math.max(0, 1 - r.angDamp * h);
  for (let i = 0; i < NBD; i++) {
    const o = i * ST; if (S[o + KIN]) continue;
    S[o + V] *= ld; S[o + V + 1] *= ld; S[o + V + 2] *= ld; S[o + W] *= ad; S[o + W + 1] *= ad; S[o + W + 2] *= ad;
    const v2 = S[o + V] * S[o + V] + S[o + V + 1] * S[o + V + 1] + S[o + V + 2] * S[o + V + 2]; if (v2 > 45 * 45) { const k = 45 / Math.sqrt(v2); S[o + V] *= k; S[o + V + 1] *= k; S[o + V + 2] *= k; }
    const w2 = S[o + W] * S[o + W] + S[o + W + 1] * S[o + W + 1] + S[o + W + 2] * S[o + W + 2]; if (w2 > 50 * 50) { const k = 50 / Math.sqrt(w2); S[o + W] *= k; S[o + W + 1] *= k; S[o + W + 2] *= k; }
  }
}

// =====================================================================================================================
// per-frame simulation of one body
// =====================================================================================================================
const VEH_POOL = [];
const PROP_TOP = { lamp: 6, hydrant: 0.85, trash: 1.0, bench: 0.55, mailbox: 1.25, newsbox: 1.15, phone: 2.3, busstop: 2.4, tree: 4, tree2: 4, pine: 4, palm: 5, crate: 1.1, barrier: 1.05, dumpster: 1.5, sign: 2.5, meter: 1.3, bollard: 1.0, cone: 0.7 };
function prepare(r, dt, world) {
  const S = r.S;
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (let i = 0; i < NBD; i++) { const o = i * ST, x = S[o], z = S[o + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const m = 0.6 * r.h + Math.min(2, r.maxV * dt * 2);
  const bx = world.boxes(x0 - m, z0 - m, x1 + m, z1 + m), own = r.bx || (r.bx = []); own.length = 0; for (let i = 0; i < bx.length; i++) own.push(bx[i]); r.boxes = own;
  // round props
  r.nprops = 0;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rad = Math.max(x1 - x0, z1 - z0) / 2 + m;
  const PL = world.props(cx, cz, rad + 1);
  for (let k = 0; k < PL.length && r.nprops < 8; k++) {
    const p = PL[k]; if (p.alive === false || p.knocked || !p.def) continue;
    const pr = (p.def.r || 0.2) * (p.scale || 1); if (Math.abs(p.x - cx) > rad + pr || Math.abs(p.z - cz) > rad + pr) continue;
    const o = r.nprops++ * 4; r.props[o] = p.x; r.props[o + 1] = p.z; r.props[o + 2] = pr; r.props[o + 3] = (p.y || 0) + (PROP_TOP[p.type] || 1.0) * (p.scale || 1);
  }
  // vehicles near: start and end poses this frame (they have already moved)
  let fast = false;
  for (const E of r.veh) VEH_POOL.push(E);
  r.veh.length = 0;
  const VL = world.vehicles();
  for (let k = 0; k < VL.length; k++) {
    const v = VL[k]; if (v.hidden || v.removed || !v.s) continue;
    const rr = v.hl + 2.5 + Math.hypot(v.vx || 0, v.vz || 0) * dt;
    if (v.x < x0 - rr || v.x > x1 + rr || v.z < z0 - rr || v.z > z1 + rr) continue;
    if ((v.y || 0) > S[1] + 3 || (v.y || 0) + v.s.H < S[1] - 3) continue;
    const E = VEH_POOL.pop() || {};
    E.v = v; E.s = v.s; E.hl = v.hl; E.hw = v.hw; E.H = v.s.H; E.gc = (v.s.gc || 0.2) + 0.04; E.y = v.y || 0;
    E.vx = v.vx || 0; E.vz = v.vz || 0; E.av = v.angVel || 0;
    E.x1 = v.x; E.z1 = v.z; E.yaw1 = v.yaw; E.x0 = v.x - E.vx * dt; E.z0 = v.z - E.vz * dt; E.yaw0 = v.yaw - E.av * dt;
    E.imp = 0; E.part = 0; E.under = 0; E.touch = 0; E.body = -1;
    r.veh.push(E);
    if (Math.hypot(E.vx, E.vz) > 10 && Math.abs(v.x - S[0]) < v.hl + 3 && Math.abs(v.z - S[2]) < v.hl + 3) fast = true;
  }
  r.fastVeh = fast;
  // deep water under the body: it floats
  const wy = G.map && (G.map.waterAt ? G.map.waterAt(S[0], S[2]) : G.map.WATER_Y); r.waterY = wy !== undefined && wy > -1e8 && G.map.groundHeight && G.map.groundHeight(S[0], S[2], S[1]) < wy - 0.6 ? wy - 0.05 : -1e9;
  // ground slope under the pelvis (stairs read as their mean incline; walls of kerbs as flat)
  const px = S[0], pz = S[2], g0x = r.ground(px - 0.3, pz), g1x = r.ground(px + 0.3, pz), g0z = r.ground(px, pz - 0.3), g1z = r.ground(px, pz + 0.3);
  let gx = (g1x - g0x) / 0.6, gz = (g1z - g0z) / 0.6;
  if (Math.abs(gx) > 1.1 || Math.abs(gz) > 1.1) { gx = 0; gz = 0; }
  const gl = Math.hypot(gx, 1, gz); r.gn[0] = -gx / gl; r.gn[1] = 1 / gl; r.gn[2] = -gz / gl;
  r.gHit.fill(0); r.wHit = 0; r.gcount = 0;
}
const OTHER_B = [PEL, ABD, CHE, HED, THL, THR, SHL, SHR];
function gatherOthers(P, r) {
  r.nOth = 0; const S0 = r.S;
  for (const q of P.list) {
    if (q === r || !q.init || r.nOth >= 24) continue;
    if (!(FULL[q.mode] || q.frozen)) continue;
    const S = q.S; if ((S[0] - S0[0]) ** 2 + (S[2] - S0[2]) ** 2 > 2.6 * 2.6 || Math.abs(S[1] - S0[1]) > 2) continue;
    const O = r.oth || (r.oth = new Float64Array(24 * 7));
    for (const i of OTHER_B) {
      if (r.nOth >= 24) break;
      const o = i * ST, k = i * 7, R = q.PR, w = r.nOth++ * 7;
      qrot(_v3, S, o + 3, R[k], R[k + 1], R[k + 2], false); qrot(_v4, S, o + 3, R[k + 3], R[k + 4], R[k + 5], false);
      O[w] = S[o] + _v3[0]; O[w + 1] = S[o + 1] + _v3[1]; O[w + 2] = S[o + 2] + _v3[2]; O[w + 3] = S[o] + _v4[0]; O[w + 4] = S[o + 1] + _v4[1]; O[w + 5] = S[o + 2] + _v4[2]; O[w + 6] = R[k + 6];
    }
  }
}
function simulate(P, r, dt) {
  prepare(r, dt, P.world);
  if (FULL[r.mode]) gatherOthers(P, r); else r.nOth = 0;
  let hmax = r.lod === 0 ? 1 / 240 : r.lod === 1 ? 1 / 150 : 1 / 90;
  if (r.mode === 'dead' && r.t > 1.2 && r.maxV < 2) hmax = Math.max(hmax, 1 / 120); // past the collapse: cheaper
  if (r.fastVeh) hmax = Math.min(hmax, 1 / 480); // a car at speed is in contact: finer steps keep the joints together
  const n = clamp(Math.ceil(dt / hmax - 1e-6), 1, 16), h = dt / n;
  for (let k = 1; k <= n; k++) substep(r, h, k / n, n, r.lod > 0);
  // a body that went wrong (NaN, or torn apart by a bad contact) goes back to its last good state
  const S = r.S; let bad = false, vmax = 0;
  for (let i = 0; i < NBD; i++) { const o = i * ST; const v = S[o] + S[o + 1] + S[o + 2] + S[o + 3] + S[o + V] + S[o + W]; if (!Number.isFinite(v)) { bad = true; break; } const sp = S[o + V] * S[o + V] + S[o + V + 1] * S[o + V + 1] + S[o + V + 2] * S[o + V + 2]; if (sp > vmax) vmax = sp; }
  // joints pulled apart by a violent contact: a few position-only passes bring them back together
  if (!bad) for (let pass = 0; pass < 8; pass++) {
    let gap = 0;
    for (let j = 0; j < NJ; j++) {
      const J = JD[j], oa = J.p * ST, ob = J.c * ST, k = j * 6;
      qrot(_v3, S, oa + 3, r.JA[k], r.JA[k + 1], r.JA[k + 2], false); const rax = _v3[0], ray = _v3[1], raz = _v3[2];
      qrot(_v4, S, ob + 3, r.JA[k + 3], r.JA[k + 4], r.JA[k + 5], false);
      const dx = S[ob] + _v4[0] - S[oa] - rax, dy = S[ob + 1] + _v4[1] - S[oa + 1] - ray, dz = S[ob + 2] + _v4[2] - S[oa + 2] - raz, g = Math.hypot(dx, dy, dz);
      if (g > gap) gap = g;
      if (pass > 0 || g > 0.03 * r.h) solvePos(S, oa, ob, rax, ray, raz, _v4[0], _v4[1], _v4[2], dx, dy, dz, 0);
    }
    if (gap < 0.03 * r.h) break;
    if (pass === 7 && gap > 0.3 * r.h) bad = true;
  }
  if (bad) { S.set(r.lastGood); for (let i = 0; i < NBD; i++) { const o = i * ST; S[o + V] = S[o + V + 1] = S[o + V + 2] = S[o + W] = S[o + W + 1] = S[o + W + 2] = 0; } r.resets++; P.stats.resets++; }
  else r.lastGood.set(S);
  r.maxV = Math.sqrt(vmax);
  // vehicle impacts: the car takes damage, its windscreen cracks, a body under it makes it bump
  for (let k = 0; k < r.veh.length; k++) { const E = r.veh[k]; if (E.imp > 2.5 || E.under) P._vehImpact(r, E); }
  r.x = S[0]; r.z = S[2]; r.y = r.ground(S[0], S[2]);
}

// =====================================================================================================================
// bones out of the bodies
// =====================================================================================================================
let WBV = null, WBsrc = null;
function views(Wm) { if (WBsrc !== Wm) { WBsrc = Wm; WBV = []; for (let b = 0; b < NB; b++) WBV.push(Wm.subarray(b * 16, b * 16 + 16)); } return WBV; }
const _o3 = new Float64Array(3);
function writeBones(P, r, Wm, c) {
  const S = r.S, h = r.h, Wv = views(Wm);
  for (let i = 0; i < NBD; i++) {
    if (i === HED) continue;
    bodyOrigin(r, i, _o3); mFromQ(Wm, BONE_OF[i] * 16, S, i * ST + 3, _o3[0], _o3[1], _o3[2], h);
  }
  // neck and head: the neck takes part of the head's turn
  bodyOrigin(r, HED, _o3);
  qslerp(_q, 0, S, CHE * ST + 3, S, HED * ST + 3, 0.45); mFromQ(Wm, BN.neck * 16, _q, 0, _o3[0], _o3[1], _o3[2], h);
  qrot(_v3, _q, 0, 0, SK.headY * h, 0, false); mFromQ(Wm, BN.head * 16, S, HED * ST + 3, _o3[0] + _v3[0], _o3[1] + _v3[1], _o3[2] + _v3[2], h);
  // hands, fingers
  for (let s = 0; s < 2; s++) {
    const L = s === 0, sg = L ? 1 : -1, F = Wv[L ? BN.farmL : BN.farmR], H = Wv[L ? BN.handL : BN.handR];
    mT(H, F, 0, -SK.FARM, 0); mRX(H, H, -(L ? r.wristL : r.wristR)); if (r.handYaw) mRZ(H, H, sg * r.handYaw);
    const c1 = L ? r.curlL : r.curlR, f1 = Wv[L ? BN.fing1L : BN.fing1R], f2 = Wv[L ? BN.fing2L : BN.fing2R], th = Wv[L ? BN.thumbL : BN.thumbR];
    mT(f1, H, 0, -SK.fing1, 0); mRZ(f1, f1, sg * (0.3 + c1)); mT(f2, f1, 0, -SK.fing2, 0); mRZ(f2, f2, sg * (0.45 + c1 * 1.1));
    mT(th, H, 0, SK.thumb[1], SK.thumb[2]); mRX(th, th, -0.3 * c1); mRZ(th, th, sg * (0.2 + 0.5 * c1));
  }
  P.batch._face(c, Wv[BN.head]);
}
// blend Wm toward the stored pose B by k (per bone: rotation slerp, origin lerp)
function blendW(Wm, B, k) {
  if (k <= 0) return; if (k >= 1) { Wm.set(B); return; }
  for (let b = 0; b < BN.browInL; b++) {
    if (b === BN.jaw) continue;
    const o = b * 16, s0 = Math.hypot(Wm[o], Wm[o + 1], Wm[o + 2]);
    qFromM(_q, 0, Wm, o); qFromM(_q2, 0, B, o); qslerp(_q3, 0, _q, 0, _q2, 0, k);
    mFromQ(Wm, o, _q3, 0, lerp(Wm[o + 12], B[o + 12], k), lerp(Wm[o + 13], B[o + 13], k), lerp(Wm[o + 14], B[o + 14], k), s0);
  }
}

// =====================================================================================================================
// targets
// =====================================================================================================================
const _bq = new Float64Array(NBD * 4);
// joint targets (and kinematic slots) from an animated skeleton
function targetsFromW(r, Wm) {
  for (let i = 0; i < NBD; i++) qFromM(_bq, i * 4, Wm, BONE_OF[i] * 16);
  for (let j = 0; j < NJ; j++) qconjMul(r.JT, j * 4, _bq, JD[j].p * 4, _bq, JD[j].c * 4);
}
function targetsFromPose(r, p) { relFromPose(p, r.JT); }
// override one ball joint's target so its bone points along the world direction (dx, dy, dz) (twist kept from the pose)
function aimJoint(r, j, dx, dy, dz) {
  const J = JD[j], S = r.S; qrot(_v3, S, J.p * ST + 3, dx, dy, dz, true);
  const l = Math.hypot(_v3[0], _v3[1], _v3[2]) || 1, up = J.up;
  qArc(_q, 0, 0, up, 0, _v3[0] / l, _v3[1] / l, _v3[2] / l);
  // keep the pose's twist: swing-twist split of the existing target about the bone axis
  const T = r.JT, t = j * 4; let tx = 0, ty = T[t + 1], tz = 0, tw = T[t + 3]; const tl = Math.hypot(ty, tw) || 1; ty /= tl; tw /= tl;
  _q2[0] = tx; _q2[1] = ty; _q2[2] = tz; _q2[3] = tw; qmul(T, t, _q, 0, _q2, 0);
}
// two-bone IK in the chest frame for an arm: shoulder target relative rotation and elbow angle that put the palm at
// chest-frame (x, y, z) (frame origin at the chest bone); the elbow goes back, down and out
function armTargets(r, side, x, y, z) {
  const jS = side > 0 ? J_SL : J_SR, jE = side > 0 ? J_EL : J_ER, h = r.h;
  const sx = r.JA[jS * 6] + BD[CHE].com[0] * h, sy = r.JA[jS * 6 + 1] + BD[CHE].com[1] * h, sz = r.JA[jS * 6 + 2] + BD[CHE].com[2] * h;
  ik2(sx, sy, sz, x, y, z, side * 0.45, -0.35, -0.8, SK.UARM * h, (SK.FARM + 0.07) * h, true);
  qFromAxes(r.JT, jS * 4, IK[0], IK[1], IK[2], IK[3], IK[4], IK[5], IK[6], IK[7], IK[8]);
  qX(r.JT, jE * 4, -IK[24]);
}

// =====================================================================================================================
// IK for the balance controller and the get-ups (world space, writes kinematic end slots)
// =====================================================================================================================
const _ik = new Float64Array(16);
function qFromAxes(o, oo, Xx, Xy, Xz, Yx, Yy, Yz, Zx, Zy, Zz) {
  _ik[0] = Xx; _ik[1] = Xy; _ik[2] = Xz; _ik[4] = Yx; _ik[5] = Yy; _ik[6] = Yz; _ik[8] = Zx; _ik[9] = Zy; _ik[10] = Zz; qFromM(o, oo, _ik, 0);
}
// two-bone IK, world or any frame: root (hx, hy, hz) to the end target, the middle joint toward the pole. Fills IK:
// [0..8] upper bone axes X, Y, Z; [9..17] lower bone axes; [18..20] middle joint; [21..23] end; [24] bend angle.
// Legs bend the knee toward the pole with X = pole x bone; arms bend the elbow away from it with X = bone x pole.
const IK = new Float64Array(25);
function ik2(hx, hy, hz, ax, ay, az, pkx, pky, pkz, l1, l2, arm) {
  let dx = ax - hx, dy = ay - hy, dz = az - hz, L = Math.hypot(dx, dy, dz) || 1e-4; dx /= L; dy /= L; dz /= L;
  L = clamp(L, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.9995);
  const ca = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), sa = Math.sqrt(1 - ca * ca);
  const pd = pkx * dx + pky * dy + pkz * dz; let px = pkx - dx * pd, py = pky - dy * pd, pz = pkz - dz * pd; let pl = Math.hypot(px, py, pz);
  if (pl < 1e-4) { px = dy; py = -dx; pz = 0; pl = Math.hypot(px, py) || 1; } px /= pl; py /= pl; pz /= pl;
  const sgn = arm ? 1 : 1; // the middle joint goes toward the pole either way
  const tx = dx * ca + px * sa * sgn, ty = dy * ca + py * sa * sgn, tz = dz * ca + pz * sa * sgn;
  const kx = hx + tx * l1, ky = hy + ty * l1, kz = hz + tz * l1, ex = hx + dx * L, ey = hy + dy * L, ez = hz + dz * L;
  let sx = ex - kx, sy = ey - ky, sz = ez - kz; const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
  let Xx, Xy, Xz;
  if (arm) { Xx = ty * pz - tz * py; Xy = tz * px - tx * pz; Xz = tx * py - ty * px; } else { Xx = py * tz - pz * ty; Xy = pz * tx - px * tz; Xz = px * ty - py * tx; }
  let xl = Math.hypot(Xx, Xy, Xz) || 1; Xx /= xl; Xy /= xl; Xz /= xl;
  IK[0] = Xx; IK[1] = Xy; IK[2] = Xz; IK[3] = -tx; IK[4] = -ty; IK[5] = -tz;
  IK[6] = Xy * -tz - Xz * -ty; IK[7] = Xz * -tx - Xx * -tz; IK[8] = Xx * -ty - Xy * -tx;
  const Yx = -sx, Yy = -sy, Yz = -sz, dX = Xx * Yx + Xy * Yy + Xz * Yz; let X2x = Xx - Yx * dX, X2y = Xy - Yy * dX, X2z = Xz - Yz * dX; xl = Math.hypot(X2x, X2y, X2z) || 1; X2x /= xl; X2y /= xl; X2z /= xl;
  IK[9] = X2x; IK[10] = X2y; IK[11] = X2z; IK[12] = Yx; IK[13] = Yy; IK[14] = Yz; IK[15] = X2y * Yz - X2z * Yy; IK[16] = X2z * Yx - X2x * Yz; IK[17] = X2x * Yy - X2y * Yx;
  IK[18] = kx; IK[19] = ky; IK[20] = kz; IK[21] = ex; IK[22] = ey; IK[23] = ez;
  IK[24] = Math.PI - Math.acos(clamp((l1 * l1 + l2 * l2 - L * L) / (2 * l1 * l2), -1, 1));
}
// foot frame flat on the ground at yaw fy, toes pitched down by fp: axes into IK[0..8] of scratch F
const FT = new Float64Array(9);
function footAxes(fy, fp) {
  const cy = Math.cos(fy), sy = Math.sin(fy), cp = Math.cos(fp), sp = Math.sin(fp), Zx = sy * cp, Zy = -sp, Zz = cy * cp;
  FT[0] = cy; FT[1] = 0; FT[2] = -sy; FT[6] = Zx; FT[7] = Zy; FT[8] = Zz;
  FT[3] = Zy * -sy - Zz * 0; FT[4] = Zz * cy - Zx * -sy; FT[5] = Zx * 0 - Zy * cy;
}
// body-level leg: writes the thigh, shin and foot of side into the kinematic end slots
function putKin(r, i, ox, oy, oz) { const b = BD[i], h = r.h, po = i * 14 + 7; qrot(_v3, r.K, po + 3, b.com[0] * h, b.com[1] * h, b.com[2] * h, false); r.K[po] = ox + _v3[0]; r.K[po + 1] = oy + _v3[1]; r.K[po + 2] = oz + _v3[2]; }
function legIK(r, side, hx, hy, hz, ax, ay, az, pkx, pky, pkz, footYaw, footPitch) {
  const h = r.h, iT = side > 0 ? THL : THR, iS = side > 0 ? SHL : SHR, iF = side > 0 ? FTL : FTR;
  ik2(hx, hy, hz, ax, ay, az, pkx, pky, pkz, SK.THIGH * h, SK.SHIN * h, false);
  qFromAxes(r.K, iT * 14 + 10, IK[0], IK[1], IK[2], IK[3], IK[4], IK[5], IK[6], IK[7], IK[8]); putKin(r, iT, hx, hy, hz);
  qFromAxes(r.K, iS * 14 + 10, IK[9], IK[10], IK[11], IK[12], IK[13], IK[14], IK[15], IK[16], IK[17]); putKin(r, iS, IK[18], IK[19], IK[20]);
  footAxes(footYaw, footPitch);
  qFromAxes(r.K, iF * 14 + 10, FT[0], FT[1], FT[2], FT[3], FT[4], FT[5], FT[6], FT[7], FT[8]); putKin(r, iF, IK[21], IK[22], IK[23]);
}

// =====================================================================================================================
// get-up clips (procedural keys; the animation system can supply its own through CharPhys.getUpHook)
// channels: ph pelvis height (x height), pf pelvis forward of the start (x height), pp pelvis pitch (+ forward), pr roll,
// pose parameters by name, feet planted at [forward, left] (x height) with weights fwl / fwr, hands at [forward, left,
// height] with weights hwl / hwr
// =====================================================================================================================
const PNAME = { SPITCH, SYAW, SROLL, HPITCH, HYAW, HROLL, LSP, LSR, LEL, LST, RSP, RSR, REL, RST, LHP, LHR, LKN, RHP, RHR, RKN, LAN, RAN, LWR, RWR, PYAW, PROLL };
const CH = ['ph', 'pf', 'pp', 'pr', 'fwl', 'fwr', 'hwl', 'hwr', 'flf', 'fll', 'frf', 'frl', 'hlf', 'hll', 'hly', 'hrf', 'hrl', 'hry'];
const NCH = CH.length;
function buildClip(def) {
  const base = basePose(new Float32Array(NPOSE)), keys = def.keys, n = keys.length, nc = NCH + NPOSE;
  const M = new Float32Array(n * nc), T = new Float32Array(n);
  const prev = new Float32Array(nc);
  for (let c = 0; c < NCH; c++) prev[c] = 0;
  prev[0] = 0.975; for (let p = 0; p < NPOSE; p++) prev[NCH + p] = base[p];
  for (let k = 0; k < n; k++) {
    const K = keys[k]; T[k] = K.t;
    for (let c = 0; c < NCH; c++) { const nm = CH[c]; if (K[nm] !== undefined) prev[c] = K[nm]; }
    if (K.fl) { prev[8] = K.fl[0]; prev[9] = K.fl[1]; } if (K.fr) { prev[10] = K.fr[0]; prev[11] = K.fr[1]; }
    if (K.hl) { prev[12] = K.hl[0]; prev[13] = K.hl[1]; prev[14] = K.hl[2]; } if (K.hr) { prev[15] = K.hr[0]; prev[16] = K.hr[1]; prev[17] = K.hr[2]; }
    if (K.P) for (const nm in K.P) prev[NCH + PNAME[nm]] = K.P[nm];
    M.set(prev, k * nc);
  }
  return { dur: T[n - 1], T, M, n, nc, name: def.name };
}
// cubic Hermite through the keys (Catmull-Rom tangents) into out (nc floats)
function clipEval(C, t, out) {
  const T = C.T, n = C.n, nc = C.nc, M = C.M;
  if (t <= T[0]) { for (let c = 0; c < nc; c++) out[c] = M[c]; return; }
  if (t >= T[n - 1]) { for (let c = 0; c < nc; c++) out[c] = M[(n - 1) * nc + c]; return; }
  let k = 0; while (k < n - 2 && t > T[k + 1]) k++;
  const t0 = T[k], t1 = T[k + 1], dt = t1 - t0, u = (t - t0) / dt, u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  const km = Math.max(0, k - 1), kp = Math.min(n - 1, k + 2), tm = T[km], tp = T[kp];
  for (let c = 0; c < nc; c++) {
    const p0 = M[k * nc + c], p1 = M[(k + 1) * nc + c];
    const m0 = k > 0 ? (p1 - M[km * nc + c]) / (t1 - tm) * dt : 0, m1 = k + 2 < n ? (M[kp * nc + c] - p0) / (tp - t0) * dt : 0;
    out[c] = h00 * p0 + h10 * m0 * 0.8 + h01 * p1 + h11 * m1 * 0.8;
  }
}
const GETUP_BACK = buildClip({ name: 'getupBack', keys: [
  { t: 0, ph: 0.12, pf: 0, pp: -1.5, P: { SPITCH: 0.04, HPITCH: 0.12, LHP: 0.12, RHP: 0.06, LKN: 0.12, RKN: 0.18, LAN: 0.55, RAN: 0.5, LSP: -0.05, LSR: 0.38, LEL: 0.3, RSP: -0.05, RSR: 0.42, REL: 0.35, LST: 0, RST: 0 } },
  { t: 0.42, ph: 0.12, pp: -1.42, fwl: 1, fwr: 1, fl: [0.5, 0.15], fr: [0.46, -0.15], P: { HPITCH: 0.55, LSP: -0.45, LSR: 0.32, LEL: 1.35, RSP: -0.4, RSR: 0.35, REL: 1.3, SPITCH: 0.12 } },
  { t: 0.82, ph: 0.15, pf: 0.02, pp: -0.62, hwl: 0.85, hwr: 0.85, hl: [-0.2, 0.3, 0.0], hr: [-0.18, -0.3, 0.0], P: { SPITCH: 0.32, HPITCH: 0.28, LSP: -0.7, RSP: -0.7, LEL: 0.35, REL: 0.35 } },
  { t: 1.22, ph: 0.4, pf: 0.3, pp: 0.25, hwl: 0, hwr: 0, P: { SPITCH: 0.78, HPITCH: -0.25, LSP: 0.85, RSP: 0.75, LSR: 0.25, RSR: 0.25, LEL: 0.6, REL: 0.65 } },
  { t: 1.62, ph: 0.72, pf: 0.42, pp: 0.12, P: { SPITCH: 0.42, HPITCH: -0.05, LSP: 0.35, RSP: 0.3, LEL: 0.45, REL: 0.45, LSR: 0.15, RSR: 0.15 } },
  { t: 2.02, ph: 0.975, pf: 0.48, pp: 0, fl: [0.5, 0.12], fr: [0.46, -0.12], P: { SPITCH: 0.03, HPITCH: 0, LSP: 0.03, RSP: 0.03, LEL: 0.2, REL: 0.2, LSR: 0.085, RSR: 0.085, LST: 0.28, RST: 0.28 } },
] });
const GETUP_FRONT = buildClip({ name: 'getupFront', keys: [
  { t: 0, ph: 0.12, pf: 0, pp: 1.5, P: { SPITCH: 0.0, HPITCH: -0.25, HYAW: 0.9, LHP: 0.05, RHP: 0.02, LKN: 0.15, RKN: 0.1, LAN: 0.9, RAN: 0.9, LSP: 0.4, LSR: 0.75, LEL: 1.4, RSP: 0.35, RSR: 0.8, REL: 1.35, LST: 0.6, RST: 0.6 } },
  { t: 0.45, ph: 0.2, pf: -0.02, pp: 1.3, hwl: 1, hwr: 1, hl: [0.62, 0.24, 0.0], hr: [0.6, -0.24, 0.0], P: { SPITCH: -0.5, HPITCH: -0.4, HYAW: 0, LAN: 0.9, RAN: 0.9 } },
  { t: 0.9, ph: 0.5, pf: -0.1, pp: 1.45, P: { SPITCH: -0.15, HPITCH: -0.5, LHP: 1.45, RHP: 1.4, LKN: 1.75, RKN: 1.7, LAN: 0.6, RAN: 0.6 } },
  { t: 1.32, ph: 0.55, pf: -0.02, pp: 0.4, hwl: 0, hwr: 0, fwl: 1, fl: [0.38, 0.15], P: { SPITCH: 0.45, HPITCH: -0.1, LHP: 1.3, LKN: 1.6, RHP: 0.1, RKN: 1.8, RAN: 1.0, LSP: 0.55, LEL: 0.9, RSP: 0.4, REL: 0.8, LSR: 0.2, RSR: 0.3 } },
  { t: 1.78, ph: 0.84, pf: 0.18, pp: 0.12, fwr: 1, fr: [0.24, -0.13], P: { SPITCH: 0.28, HPITCH: 0, LSP: 0.25, RSP: 0.25, LEL: 0.4, REL: 0.4, RAN: 0.2 } },
  { t: 2.18, ph: 0.975, pf: 0.3, pp: 0, fl: [0.34, 0.12], fr: [0.3, -0.12], P: { SPITCH: 0.03, HPITCH: 0, LSP: 0.03, RSP: 0.03, LEL: 0.2, REL: 0.2, LSR: 0.085, RSR: 0.085, LST: 0.28, RST: 0.28, RAN: 0, LAN: 0 } },
] });
export const GETUP_CLIPS = { back: GETUP_BACK, front: GETUP_FRONT, build: buildClip };

// =====================================================================================================================
// reactions by weapon and by strike
// =====================================================================================================================
// J: impulse (N s) at the hit part; push: share of it the balance has to absorb; tone: how far the hit part's muscles
// let go; kick: pose kick (rad) of the hit chain
const WEAPON_HIT = {
  pistol: { J: 50, push: 0.85, tone: 0.25, kick: 0.32 }, smg: { J: 34, push: 0.7, tone: 0.3, kick: 0.24 }, rifle: { J: 72, push: 0.95, tone: 0.2, kick: 0.4 },
  shotgun: { J: 22, push: 1.15, tone: 0.15, kick: 0.18, low: 0.45 }, sniper: { J: 120, push: 1.2, tone: 0.1, kick: 0.6 }, default: { J: 50, push: 0.85, tone: 0.25, kick: 0.3 },
};
const STRIKE = {
  jab: { zone: HED, J: 26, push: 0.35, tone: 0.2, kick: 0.45, up: 0.05 },
  cross: { zone: HED, J: 40, push: 0.55, tone: 0.15, kick: 0.6, up: 0.0, twist: 0.5 },
  hook: { zone: HED, J: 52, push: 0.7, tone: 0.1, kick: 0.7, side: 1, spin: 2.6 },
  uppercut: { zone: HED, J: 48, push: 0.6, tone: 0.1, kick: 0.75, up: 0.8 },
  body: { zone: ABD, J: 58, push: 0.55, tone: 0.2, kick: 0.55, fold: 0.75 },
  heavy: { zone: HED, J: 82, push: 1.35, tone: 0.05, kick: 0.85, spin: 1.2, down: 0.45 },
  run: { zone: HED, J: 95, push: 1.9, tone: 0.05, kick: 0.9, down: 0.8 },
  bat: { zone: CHE, J: 120, push: 1.7, tone: 0.05, kick: 0.8, down: 0.6 },
  knife: { zone: ABD, J: 26, push: 0.25, tone: 0.3, kick: 0.3, fold: 0.5 },
  kick: { zone: ABD, J: 85, push: 1.3, tone: 0.15, kick: 0.6, fold: 0.6, down: 0.35 },
  tackle: { zone: CHE, J: 120, push: 2.6, tone: 0.1, kick: 0.5, down: 1 },
};
const REGION = [0, 0, 0, 1, 2, 2, 3, 3, 4, 4, 4, 5, 5, 5]; // 0 trunk, 1 head, 2 left arm, 3 right arm, 4 left leg, 5 right leg
const CHAIN = [[J_SP, J_CH], [J_NK], [J_SL, J_EL], [J_SR, J_ER], [J_HL, J_KL, J_AL], [J_HR, J_KR, J_AR]];
const UPPER_J = [J_SP, J_CH, J_NK, J_SL, J_EL, J_SR, J_ER];
const LEG_B = [PEL, THL, SHL, FTL, THR, SHR, FTR], UP_B = [ABD, CHE, HED, UAL, FAL, UAR, FAR];

// =====================================================================================================================
// the manager
// =====================================================================================================================
const _wp = [0, 0];
const _P = new Float32Array(NPOSE), _CL = new Float32Array(NCH + NPOSE), _RM = new Float32Array(16), _A = new Float32Array(NB * 16);
const FULL = { fall: 1, down: 1, dead: 1 };
export class CharPhys {
  constructor(batch) {
    this.batch = batch; this.world = WORLD; this.list = [];
    this.maxActive = 8;   // fully simulated bodies at once (more freeze the least important)
    this.maxReact = 6;    // standing hit reactions on top of those
    this.getUpHook = null; // (ch, faceUp) => a clip from GETUP_CLIPS.build(...) or null for the built-in ones
    this.onVehicleImpact = null; // (vehicle, { speed, part, x, y, z, ch }) after the car has been damaged
    this.stats = { active: 0, react: 0, frozen: 0, ms: 0, msAvg: 0, msPeak: 0, perBody: 0, steps: 0, resets: 0, starts: 0, hits: 0, getups: 0 };
    this._ms = 0; this._n = 0;
  }
  // ------------------------------------------------------------------------------------------------- public API
  // full ragdoll (death, knockdown, launch). o = { ix, iy, iz, px, py, pz, kind, bone, dead }
  start(c, o = {}) {
    if (!c || (c._seat && c._seatF === G.frame)) return false;
    const r0 = c._rag, kind = o.kind || 'bullet', dead = o.dead ?? (c.anim === 'dead');
    if (r0 && r0.init && FULL[r0.mode] && !r0.frozen) { // already down / thrown: it dies where it is, or takes the new push
      if (dead && !r0.dead) { r0.dead = true; r0.mode = 'dead'; r0.collapse = 0.08; r0.t = 0; r0.calm = 0; }
      const im = Math.hypot(o.ix || 0, o.iy || 0, o.iz || 0);
      if (kind === 'explosion' && im > 1) this._launch(r0, o.ix || 0, o.iy || 0, o.iz || 0, 1);
      else if (im > 2.5 && kind !== 'car') this._toFull(r0, kind, o, r0.dead);
      return true;
    }
    if (r0 && r0.mode !== 'out' && r0.mode !== 'getup') { if (r0.frozen) this._wake(r0); this._toFull(r0, kind, o, dead); return true; }
    if (!this._near(c, 75)) return false;
    const r = r0 && r0.init ? this._rebuild(c, r0) : (c._rag = newRec(c));
    r.pend = { kind, o, dead }; this.stats.starts++;
    if (!this.list.includes(r)) this.list.push(r);
    this._budget(r);
    return true;
  }
  // alive hit reaction. o = { kind: 'bullet' | 'melee' | 'push' | 'blast', w, strike, px, py, pz, dx, dy, dz, from, dmg, spin }
  hit(c, o = {}) {
    if (!c || !c.visible || (c._seat && c._seatF === G.frame)) return null;
    let r = c._rag;
    if (r && r.frozen) this._wake(r);
    if (r && (r.mode === 'getup' || r.mode === 'out')) { if ((o.kind === 'melee' || o.kind === 'push') && r.mode === 'getup') return r; r = this._rebuild(c, r); }
    if (!r) {
      if (!this._near(c, 45)) return null;
      if (this.list.filter((q) => q.mode === 'react').length >= this.maxReact) return null;
      r = c._rag = newRec(c); this.list.push(r);
    }
    o.f = G.frame; r.hits.push(o); this.stats.hits++;
    if (o.kind === 'bullet' || o.strike === 'knife' || o.kind === 'blast') { c._hurt = Math.min(1, (c._hurt || 0) + (o.dmg || 20) / 85); c._hurtT = G.time; }
    r.wounded = Math.max(r.wounded, o.wounded ?? (c._hurt || 0));
    return r;
  }
  // a vehicle strikes c at the closing speed s (m/s): a stumble below ~20 km/h, otherwise the car does the rest
  carHit(c, v, s = 0, nx = 0, nz = 0) {
    if (!c || !v) return false;
    const vs = Math.hypot(v.vx || 0, v.vz || 0);
    if (s < 5.4 && vs < 6.5) {
      const r = this.hit(c, { kind: 'push', px: c.x, py: c.y + 0.7 * (c.look.height || 1), pz: c.z, dx: nx || (v.vx || 0) / (vs || 1), dy: 0, dz: nz || (v.vz || 0) / (vs || 1), J: 0, dv: Math.max(s, vs) * 0.5, spin: ((Math.random() - 0.5) * 2.4), veh: v });
      return r ? 'stumble' : false;
    }
    if (!this.start(c, { kind: 'car', ix: 0, iy: 0, iz: 0, dead: c.anim === 'dead', veh: v })) return false;
    return 'fall';
  }
  // end a ragdoll: 0 snaps straight back to the animation; otherwise a lying body gets up (when it is ready)
  stop(c, blend = 0.35) {
    const r = c._rag; if (!r) return;
    if (!(blend > 0)) { this._drop(r); return; }
    if (!r.init) { this._drop(r); return; }
    if (r.mode === 'fall' || r.mode === 'down') { r.wantUp = true; return; }
    if (r.mode === 'getup') return;
    this._toOut(r, blend);
  }
  // Capsules of every simulated body near (x, z) for other systems (a rigid-body vehicle feeling the bump of a body under
  // its wheels): out gets { ch, ax, ay, az, bx, by, bz, r } in world space
  capsules(x, z, rad, out = []) {
    out.length = 0;
    for (const r of this.list) {
      if (!r.init || r.frozen || !FULL[r.mode]) continue;
      const S = r.S; if ((S[0] - x) ** 2 + (S[2] - z) ** 2 > (rad + 1.2) ** 2) continue;
      for (let i = 0; i < NBD; i++) {
        const o = i * ST, k = i * 7, R = r.PR;
        qrot(_v3, S, o + 3, R[k], R[k + 1], R[k + 2], false); qrot(_v4, S, o + 3, R[k + 3], R[k + 4], R[k + 5], false);
        out.push({ ch: r.c, body: i, ax: S[o] + _v3[0], ay: S[o + 1] + _v3[1], az: S[o + 2] + _v3[2], bx: S[o] + _v4[0], by: S[o + 1] + _v4[1], bz: S[o + 2] + _v4[2], r: R[k + 6] });
      }
    }
    return out;
  }
  // ------------------------------------------------------------------------------------------------- state queries
  isFull(c) { const r = c._rag; return !!r && (FULL[r.mode] || !!(r.pend && !r.init)); }
  isBusy(c) { const r = c._rag; return !!r && (r.mode === 'stagger' || r.mode === 'getup' || FULL[r.mode] === 1 || !!(r.pend && !r.init)) && !r.dead; }
  isGettingUp(c) { const r = c._rag; return !!r && (r.mode === 'getup' || (r.wantUp && (r.mode === 'down' || r.mode === 'fall'))); }
  isDownReady(c) { const r = c._rag; return !!r && r.mode === 'down' && r.calm > 0.3; }

  // ------------------------------------------------------------------------------------------------- per character
  // Called by the batch for each drawn character with a record, after it animated. Writes the skeleton into Wm.
  frame(c, dt, D, root, Wm) {
    const r = c._rag, B = this.batch;
    r.drawnF = G.frame;
    if (r.frozen && ((G.frame + r.c.variant * 8) & 3) === 0 && this._carNear(r)) this._wake(r); // a car rolling onto a body wakes it
    if (r.frozen) { Wm.set(r.W); B._face(c, Wm.subarray(BN.head * 16, BN.head * 16 + 16)); c.x = r.x; c.z = r.z; return; }
    const t0 = performance.now();
    if (dt > 1 / 20) dt = 1 / 20;
    const cam = G.camera, d2 = cam ? (c.x - cam.position.x) ** 2 + (c.z - cam.position.z) ** 2 : 0;
    r.lod = d2 < 22 * 22 ? 0 : d2 < 45 * 45 ? 1 : 2;
    if (!r.init) {
      B._skeleton(c, root, D);
      setupBody(r, c, D);
      for (let i = 0; i < NBD; i++) bodyFromW(r, Wm, i, -1);
      const vx = c._vx || 0, vz = c._vz || 0, S = r.S;
      for (let i = 0; i < NBD; i++) { const o = i * ST; S[o + V] = vx; S[o + V + 1] = 0; S[o + V + 2] = vz; S[o + W] = S[o + W + 1] = S[o + W + 2] = 0; }
      r.lastGood.set(S); r.init = true; r.t = 0; r.yaw = c.yaw; r.x = c.x; r.z = c.z; r.y = c.y;
      if (!r.A) r.A = new Float32Array(NB * 16);
      r.tone = new Float32Array(NJ).fill(1); r.wristL = r.wristR = 0.2; r.curlL = r.curlR = 0.6; r.handYaw = 0;
      if (r.pend) {
        const p = r.pend; r.pend = null; r.mode = 'react';
        // where the hit that started this landed (the hits themselves are applied in the first step)
        if (r.hits.length) { const o = r.hits[r.hits.length - 1], st = o.kind === 'melee' ? STRIKE[o.strike] : null; r.lastHitB = st ? st.zone : o.px !== undefined ? this._nearestBody(r, o.px, o.py, o.pz) : CHE; if (o.kind === 'bullet') { const wh = WEAPON_HIT[o.w] || WEAPON_HIT.default; r.lastPush = wh.J * wh.push * r.hits.length / r.mass; } }
        this._toFull(r, p.kind, p.o, p.dead);
      }
      else this._enterReact(r);
    }
    r.t += dt;
    switch (r.mode) {
      case 'react': case 'stagger': this._standing(r, c, dt, D, root, Wm); break;
      case 'fall': case 'down': case 'dead': this._lying(r, c, dt, Wm); break;
      case 'getup': this._getup(r, c, dt, D, Wm); break;
      case 'out': {
        B._skeleton(c, root, D);
        r.fade -= dt; const k = r.fadeT > 0 ? Math.max(0, r.fade / r.fadeT) : 0;
        blendW(Wm, r.W, k * k * (3 - 2 * k)); B._face(c, Wm.subarray(BN.head * 16, BN.head * 16 + 16));
        if (r.fade <= 0) this._drop(r);
        break;
      }
      default: B._skeleton(c, root, D); break;
    }
    const ms = performance.now() - t0; this._ms += ms; this._n++;
  }
  // after the batch has drawn everyone: bodies nobody drew settle where they are, stats
  endFrame(dt) {
    const L = this.list; let act = 0, re = 0, fr = 0;
    for (let i = L.length - 1; i >= 0; i--) {
      const r = L[i], c = r.c;
      if (c._rag !== r) { L.splice(i, 1); continue; }
      if (r.frozen) { fr++; if (G.frame % 61 === 0 && !this.batch.list.includes(c)) this._drop(r); continue; }
      if (r.drawnF !== G.frame) { // not drawn: no simulation; let time pass so owners waiting on it move on
        r.t += dt; r.calm += dt; r.idleF = (r.idleF || 0) + 1;
        if (!this.batch.list.includes(c) || !r.init) this._drop(r);
        else if (r.idleF > 30) { if (r.dead || FULL[r.mode]) this._freeze(r, true); else this._drop(r); }
        continue;
      }
      r.idleF = 0;
      if (r.mode === 'react' || r.mode === 'stagger') re++; else if (FULL[r.mode]) act++;
    }
    const S = this.stats; S.active = act; S.react = re; S.frozen = fr; S.ms = this._ms; S.steps = this._n;
    S.msAvg = S.msAvg * 0.95 + this._ms * 0.05; S.msPeak = Math.max(S.msPeak * 0.995, this._ms); S.perBody = this._n ? this._ms / this._n : 0;
    this._ms = 0; this._n = 0;
  }

  // ------------------------------------------------------------------------------------------------- internals
  _near(c, dmax) {
    const cam = G.camera; if (!cam) return true;
    const d2 = (c.x - cam.position.x) ** 2 + (c.z - cam.position.z) ** 2;
    if (d2 > dmax * dmax || !this.batch.list.includes(c)) return false;
    if (this.batch.low && d2 > 30 * 30) return false;
    return true;
  }
  _budget(rNew) {
    const L = this.list.filter((r) => !r.frozen && r !== rNew && (FULL[r.mode] || r.pend));
    while (L.length >= this.maxActive) {
      // the least important: dead, settled, far from the camera
      let best = null, bs = -1e9; const cam = G.camera;
      for (const r of L) { const d = cam ? Math.hypot(r.x - cam.position.x, r.z - cam.position.z) : 0; const s = (r.dead ? 50 : 0) + r.calm * 20 + d + (r.c.isPlayer ? -1e6 : 0); if (s > bs) { bs = s; best = r; } }
      if (!best) break;
      if (best.dead || best.mode === 'dead') this._freeze(best, false); else { best.lod = 2; L.splice(L.indexOf(best), 1); continue; }
      L.splice(L.indexOf(best), 1);
    }
  }
  _drop(r) { const c = r.c; if (c._rag === r) c._rag = null; const i = this.list.indexOf(r); if (i >= 0) this.list.splice(i, 1); }
  _freeze(r, snap) {
    if (r.frozen) return;
    if (!r.init) { this._drop(r); return; }
    if (!r.W) r.W = new Float32Array(NB * 16);
    if (r.init && !snap) writeBones(this, r, r.W, r.c);
    else if (r.init) writeBones(this, r, r.W, r.c);
    r.frozen = true; r.calm = 9;
  }
  _carNear(r) {
    const VL = this.world.vehicles(), x = r.x, z = r.z;
    for (let k = 0; k < VL.length; k++) {
      const v = VL[k]; if (v.hidden || v.removed || !v.s) continue;
      const sp = Math.hypot(v.vx || 0, v.vz || 0); if (sp < 1.5) continue;
      const rr = v.hl + 1.2 + sp * 0.1; if (Math.abs(v.x - x) < rr && Math.abs(v.z - z) < rr && Math.abs((v.y || 0) - r.y) < 2) return true;
    }
    return false;
  }
  _wake(r) { r.frozen = false; r.calm = 0; r.settle = 0; if (!this.list.includes(r)) this.list.push(r); const S = r.S; for (let i = 0; i < NBD; i++) { const o = i * ST; S[o + V] = S[o + V + 1] = S[o + V + 2] = S[o + W] = S[o + W + 1] = S[o + W + 2] = 0; } }
  // a record that left the physics (getting up, blending out) starts again from the pose drawn now
  _rebuild(c, r) {
    const n = newRec(c); n.W = r.W; c._rag = n;
    const i = this.list.indexOf(r); if (i >= 0) this.list[i] = n; else this.list.push(n);
    return n;
  }
  _toOut(r, blend) {
    if (!r.W) r.W = new Float32Array(NB * 16);
    if (r.init) { writeBones(this, r, r.W, r.c); if (r.mode === 'react' || r.mode === 'stagger') this._handsFromAnim(r, r.W); }
    r.mode = 'out'; r.fade = r.fadeT = blend;
  }
  _enterReact(r) {
    r.mode = 'react'; r.st = null;
    for (let i = 0; i < NBD; i++) { const leg = LEG_B.includes(i); r.S[i * ST + KIN] = leg ? 1 : 0; r.S[i * ST + GS] = leg ? 1 : 0.3; if (leg) kinHold(r, i); }
    r.calm = 0; r.lastHitT = r.t;
  }
  // switch to a full ragdoll: everything physical. kind decides the first reaction
  _toFull(r, kind, o, dead) {
    if (!r.init) { r.pend = { kind, o, dead }; return; }
    const S = r.S, c = r.c, wasStanding = r.mode === 'react' || r.mode === 'stagger';
    for (let i = 0; i < NBD; i++) { S[i * ST + KIN] = 0; S[i * ST + GS] = 1; }
    r.kind = kind; r.dead = !!dead; r.t = 0; r.calm = 0; r.settle = 0; r.airT = 0; r.landV = 0; r.wantUp = false; r.st = null;
    r.mode = dead ? 'dead' : 'fall';
    if (o.veh) r.carV = o.veh;
    if (o.wounded !== undefined) r.wounded = o.wounded;
    // a hit this frame already put its impulse into the body
    const recent = r.hits.length > 0 || r.hitF === G.frame;
    const ix = o.ix || 0, iy = o.iy || 0, iz = o.iz || 0;
    if (kind === 'explosion') this._launch(r, ix, iy, iz, 1);
    else if (kind === 'car' && !o.veh && (ix || iz)) this._launch(r, ix, iy, iz, 0.35);
    else if (kind === 'fall') { for (let i = 0; i < NBD; i++) { const k = i * ST; S[k + V] = ix; S[k + V + 1] = iy; S[k + V + 2] = iz; } }
    else if (!recent && (ix || iy || iz)) { // bullets and blows reported without a hit: a push at the hit point
      const b = o.px !== undefined ? this._nearestBody(r, o.px, o.py, o.pz) : CHE, l = Math.hypot(ix, iy, iz) || 1, J = Math.min(90, l * 14);
      this._impulse(r, b, o.px ?? S[b * ST], o.py ?? S[b * ST + 1], o.pz ?? S[b * ST + 2], ix / l * J, iy / l * J, iz / l * J);
    }
    r.collapse = dead ? (r.lastHitB === HED ? 0.3 : kind === 'bullet' || kind === 'melee' ? 0.32 + 0.2 * r.seed : 0.15) : 0;
    // a body shot that kills, while standing: a step or two on failing legs first
    if (dead && wasStanding && !o.final && (kind === 'bullet' || kind === 'melee') && r.lastHitB !== HED && (r.lastPush || 0) < 2.2 && r.lod < 2 && r.seed < 0.75) {
      this._enterStagger(r, 0, 0, { dying: 0.28 + 0.45 * r.seed, maxSteps: 2, strength: 0.6 });
      return;
    }
    this._fallDir(r);
  }
  _launch(r, ix, iy, iz, spin) {
    // launched: the whole body takes the velocity, with a tumble about the horizontal axis across the blast
    const S = r.S, l = Math.hypot(ix, iz) || 1, ax = iz / l, az = -ix / l, w = (3 + 4 * r.seed) * spin * (Math.hypot(ix, iy, iz) > 4 ? 1 : 0.4);
    const cx = S[CHE * ST], cy = S[CHE * ST + 1], cz = S[CHE * ST + 2];
    for (let i = 0; i < NBD; i++) {
      const o = i * ST, rx = S[o] - cx, ry = S[o + 1] - cy, rz = S[o + 2] - cz, k = 0.85 + 0.3 * ((i * 7.3 + r.seed * 11) % 1);
      // v = v0 + w x r with w = (ax, 0, az) * w
      S[o + V] += ix * k + w * (0 * rz - az * ry); S[o + V + 1] += iy * k + w * (az * rx - ax * rz); S[o + V + 2] += iz * k + w * (ax * ry - 0 * rx);
      S[o + W] += ax * w; S[o + W + 2] += az * w; S[o + W + 1] += (r.seed - 0.5) * 2 * spin;
    }
  }
  _impulse(r, b, px, py, pz, jx, jy, jz) {
    const S = r.S, o = b * ST; if (S[o + KIN]) return;
    const im = S[o + IM]; S[o + V] += jx * im; S[o + V + 1] += jy * im; S[o + V + 2] += jz * im;
    const rx = px - S[o], ry = py - S[o + 1], rz = pz - S[o + 2];
    qrot(_a, S, o + 3, ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx, true);
    qrot(_d, S, o + 3, _a[0] * S[o + II], _a[1] * S[o + II + 1], _a[2] * S[o + II + 2], false);
    S[o + W] += _d[0]; S[o + W + 1] += _d[1]; S[o + W + 2] += _d[2];
  }
  _nearestBody(r, px, py, pz) {
    const S = r.S, R = r.PR; let best = CHE, bd = 1e9;
    for (let i = 0; i < NBD; i++) {
      const o = i * ST, k = i * 7;
      qrot(_v3, S, o + 3, R[k], R[k + 1], R[k + 2], false); qrot(_v4, S, o + 3, R[k + 3], R[k + 4], R[k + 5], false);
      const ax = S[o] + _v3[0], ay = S[o + 1] + _v3[1], az = S[o + 2] + _v3[2], bx = S[o] + _v4[0] - ax, by = S[o + 1] + _v4[1] - ay, bz = S[o + 2] + _v4[2] - az;
      const t = clamp(((px - ax) * bx + (py - ay) * by + (pz - az) * bz) / (bx * bx + by * by + bz * bz || 1), 0, 1);
      const d = Math.hypot(ax + bx * t - px, ay + by * t - py, az + bz * t - pz) - R[k + 6];
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  // which way the body is going over: the chest's horizontal velocity, else its lean
  _fallDir(r) {
    const S = r.S, o = CHE * ST; let fx = S[o + V], fz = S[o + V + 2];
    if (Math.hypot(fx, fz) < 0.6) { fx = S[HED * ST] - S[0]; fz = S[HED * ST + 2] - S[2]; }
    const l = Math.hypot(fx, fz); if (l > 1e-3) { r.fallDir[0] = fx / l; r.fallDir[1] = fz / l; }
  }

  // ---- hits on a standing body: impulses, muscle tone drops, pose kicks; what is left for the balance to absorb
  _hits(r) {
    if (!r.hits.length) return;
    const S = r.S; let pvx = 0, pvz = 0, spin = 0, down = 0, leg = -1, head = false, maxP = 0;
    for (const o of r.hits) {
      const st = o.kind === 'melee' ? STRIKE[o.strike] || STRIKE.jab : null, wh = o.kind === 'bullet' ? WEAPON_HIT[o.w] || WEAPON_HIT.default : null;
      let dx = o.dx || 0, dy = o.dy || 0, dz = o.dz || 0; let dl = Math.hypot(dx, dy, dz);
      if (dl < 1e-3 && o.from) { dx = r.c.x - o.from.x; dz = r.c.z - o.from.z; dy = 0; dl = Math.hypot(dx, dz) || 1; }
      if (dl < 1e-3) { dx = -Math.sin(r.c.yaw); dz = -Math.cos(r.c.yaw); dl = 1; }
      dx /= dl; dy /= dl; dz /= dl;
      let b, px = o.px, py = o.py, pz = o.pz;
      if (st && st.zone !== undefined) { b = st.zone; if (o.strike === 'cross' && r.seed > 0.7) b = ABD; const bo = b * ST; px = S[bo]; py = S[bo + 1] + (b === HED ? 0.02 : 0); pz = S[bo + 2]; }
      else if (px !== undefined) b = this._nearestBody(r, px, py, pz);
      else { b = CHE; px = S[CHE * ST]; py = S[CHE * ST + 1]; pz = S[CHE * ST + 2]; }
      let J = st ? st.J : wh ? wh.J : o.J ?? 40, push = st ? st.push : wh ? wh.push : 1;
      if (o.kind === 'push') { pvx += dx * (o.dv || 1); pvz += dz * (o.dv || 1); spin += o.spin || 0; J = (o.dv || 1) * 20; push = 0; }
      if (st && st.up) dy += st.up; if (st && st.side) { const sx = Math.cos(r.c.yaw), sz = -Math.sin(r.c.yaw), sg = r.seed > 0.5 ? 1 : -1; dx += sx * sg * 0.6; dz += sz * sg * 0.6; spin += sg * (st.spin || 0); }
      else if (st && st.spin) spin += (r.seed > 0.5 ? 1 : -1) * st.spin;
      // the hit part jerks (a head snaps; it does not drag the body along)
      if (b === HED && !st) J *= 0.45;
      if (o.noimp) J = 0;
      if (wh && wh.low && b !== PEL) { const jl = J * wh.low; J -= jl; this._impulse(r, PEL, S[PEL * ST], S[PEL * ST + 1], S[PEL * ST + 2], dx * jl, dy * jl * 0.2, dz * jl); } // a blast shoves the whole body, not just the chest
      if (b === HED && st) { const jc = J * 0.6; J *= 0.4; this._impulse(r, CHE, S[CHE * ST], S[CHE * ST + 1] + 0.1 * r.h, S[CHE * ST + 2], dx * jc, dy * jc * 0.3, dz * jc); }
      this._impulse(r, b, px, py, pz, dx * J, dy * J, dz * J);
      r.lastHitB = b; r.hitF = G.frame;
      // muscles of that chain let go, and the pose is kicked away from the blow
      const reg = REGION[b], tone = st ? st.tone : wh ? wh.tone : 0.4, kick = st ? st.kick : wh ? wh.kick : 0.3;
      for (const j of CHAIN[reg]) r.tone[j] = Math.min(r.tone[j], tone);
      if (reg === 0 || reg === 1) for (const j of CHAIN[reg === 1 ? 0 : 1]) r.tone[j] = Math.min(r.tone[j], reg === 1 ? 0.8 : 0.5);
      if (!o.nokick) this._kick(r, reg, dx, dy, dz, kick, st);
      if (reg === 1) head = true;
      if (reg >= 4) leg = reg - 4;
      // what the balance has to absorb: the share of the impulse that reaches the centre of mass
      const share = reg >= 2 && reg <= 3 ? 0.25 : reg >= 4 ? 0.55 : 1;
      pvx += dx * J * push * share / r.mass; pvz += dz * J * push * share / r.mass;
      maxP = Math.max(maxP, J * push / r.mass);
      if (st && st.down) down = Math.max(down, st.down);
      // remember the wound for clutching
      if (o.kind === 'bullet' || (st && o.strike === 'knife')) { const bo = b * ST; qrot(_v3, S, bo + 3, px - S[bo], py - S[bo + 1], pz - S[bo + 2], true); r.wound = [_v3[0], _v3[1], _v3[2]]; r.woundB = b; }
      if (o.wounded !== undefined) r.wounded = o.wounded;
      if (o.veh) r.carV = o.veh;
      if (o.flinch) this._flinch = true;
    }
    r.hits.length = 0;
    const pv = Math.hypot(pvx, pvz); r.lastPush = pv; r.lastHitT = r.t;
    if (r.dead || FULL[r.mode]) return;
    // the reaction: a flinch, recovery steps, or a fall
    if (pv > 3.4 || (down > 0 && rnd(r) < down && pv > 0.9)) {
      for (let i = 0; i < NBD; i++) { const o = i * ST; S[o + V] += pvx * 0.6; S[o + V + 2] += pvz * 0.6; }
      this._fallNow(r); return;
    }
    if (this._flinch) { this._flinch = false; return; }
    if (pv > 0.22 || leg >= 0 || Math.abs(spin) > 0.5 || head) {
      const maxSteps = pv < 0.9 ? 3 : pv < 1.7 ? 2 : 1 + (r.carV ? 1 : 0);
      this._enterStagger(r, pvx, pvz, { maxSteps, spin, leg, strength: leg >= 0 ? 0.7 : 1 });
    }
  }
  _kick(r, reg, dx, dy, dz, kick, st) {
    // the kick in the parent frame of the chain's first joint: bend away from the blow
    const j0 = CHAIN[reg][0], J = JD[j0], S = r.S;
    qrot(_v3, S, J.p * ST + 3, dx, dy, dz, true);
    // rotation axis that tips the bone's tip along the blow: up x d (for upward bones) or the opposite for limbs
    const up = J.up || -1; let ax = up * _v3[2], az = -up * _v3[0];
    const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    const k = j0 * 3; r.kick[k] += ax * kick; r.kick[k + 2] += az * kick;
    if (st && st.fold) { const kk = J_SP * 3; r.kick[kk] += st.fold; r.kick[J_CH * 3] += st.fold * 0.7; r.kick[J_NK * 3] += st.fold * 0.4; }
    if (st && st.twist) { r.kick[J_CH * 3 + 1] += (r.seed > 0.5 ? 1 : -1) * st.twist; }
    if (reg === 1) { r.kick[J_CH * 3] += ax * kick * 0.35; r.kick[J_CH * 3 + 2] += az * kick * 0.35; }
    r.kickT = 1;
  }

  // ---- standing: react (animation legs) and stagger (balance controller legs)
  _standing(r, c, dt, D, root, Wm) {
    const B = this.batch, S = r.S;
    // the animation for this frame: targets for the upper body, legs and pelvis when they follow it
    B._noWeap = true; B._skeleton(c, root, D); B._noWeap = false; r.A.set(Wm);
    for (let i = 0; i < NBD; i++) if (S[i * ST + KIN]) { const k = i * 14; for (let a = 0; a < 7; a++) r.K[k + a] = S[i * ST + a]; }
    if (r.mode === 'react') {
      for (const i of LEG_B) bodyFromW(r, Wm, i, 7);
      if (r.legBlend > 0) { // easing the legs from where the stagger left them into the animation
        const k = r.legBlend / 0.35; r.legBlend -= dt;
        for (const i of LEG_B) { const o = i * 14 + 7; for (let a = 0; a < 3; a++) r.K[o + a] = lerp(r.K[o + a], r.LF[o + a], k); qslerp(r.K, o + 3, r.K, o + 3, r.LF, o + 3, k); }
      }
    }
    targetsFromW(r, Wm);
    this._hits(r);
    if (FULL[r.mode]) { this._lying(r, c, dt, Wm, true); return; }
    if (r.mode === 'stagger') { this._stagger(r, c, dt); if (FULL[r.mode]) { this._lying(r, c, dt, Wm, true); return; } }
    // muscle tone recovers; pose kicks fade
    const rec = r.mode === 'stagger' ? (r.st.dying ? -1.2 : 1.4) : 2.4;
    for (const j of UPPER_J) { r.tone[j] = clamp(r.tone[j] + rec * dt, 0.02, 1); const s = r.tone[j]; r.js[j] = j === J_SP || j === J_CH ? 0.8 * s : 0.85 * s * s; r.jd[j] = 4 + 2 * ZETA * Math.sqrt(JD[j].k * r.js[j] / JI[j]); }
    for (let j = 0; j < NJ; j++) if (!UPPER_J.includes(j)) { r.js[j] = 0; r.jd[j] = 0; }
    const kd = Math.exp(-7 * dt); for (let k = 0; k < NJ * 3; k++) r.kick[k] *= kd;
    for (const i of UP_B) S[i * ST + GS] = 0.15 + 0.45 * (1 - r.tone[JOINT_OF_BODY[i]]);
    r.linDamp = 0.05; r.angDamp = 0.6; r.mu = 0.7;
    simulate(this, r, dt);
    writeBones(this, r, Wm, c);
    this._handsFromAnim(r, Wm); B._drawWeapon(c);
    if (r.mode === 'stagger') { c.x = r.st.X[0]; c.z = r.st.X[1]; c.yaw = r.st.yaw; r.yaw = r.st.yaw; r.x = c.x; r.z = c.z; r.y = r.ground(c.x, c.z); }
    else {
      r.x = c.x; r.z = c.z; r.y = c.y; r.yaw = c.yaw;
      // settled back into the animation?
      let err = 0; for (const j of UPPER_J) { relOf(r, j, _q, 0); qconjMul(_q2, 0, r.JT, j * 4, _q, 0); err = Math.max(err, 1 - Math.abs(_q2[3])); }
      if (r.t - r.lastHitT > 0.5 && err < 0.012 && !(r.legBlend > 0)) this._toOut(r, 0.18);
      else if (r.t - r.lastHitT > 2.5) this._toOut(r, 0.25);
    }
  }
  // hands and fingers keep the animation's grip relative to the physical forearms
  _handsFromAnim(r, Wm) {
    const A = r.A, Wv = views(Wm);
    for (let s = 0; s < 2; s++) {
      const fa = s ? BN.farmR : BN.farmL, bones = s ? [BN.handR, BN.fing1R, BN.fing2R, BN.thumbR] : [BN.handL, BN.fing1L, BN.fing2L, BN.thumbL];
      mInvRigid16(_RM, A, fa * 16);
      for (const b of bones) { mMul16(_IKM, _RM, 0, A, b * 16); mMul16(Wm, Wm, fa * 16, _IKM, 0, b * 16); }
    }
    void Wv;
  }
  _enterStagger(r, pvx, pvz, o) {
    const S = r.S, c = r.c, h = r.h;
    if (r.mode !== 'stagger' || !r.st) {
      const st = r.st = { X: [S[0], S[2]], V: [(c._vx || 0) + pvx, (c._vz || 0) + pvz], yaw: c.yaw, yawV: o.spin || 0, F: [[0, 0, 0], [0, 0, 0]], sw: -1, u: 0, dur: 0.3, from: [0, 0], to: [0, 0], steps: 0, maxSteps: o.maxSteps || 2, drop: 0, strength: o.strength ?? 1, leg: o.leg ?? -1, t: 0, okT: 0, lastTouch: -1, dying: o.dying || 0, lean: 0, liftH: 0.1 * h };
      for (let s = 0; s < 2; s++) { const i = s ? FTR : FTL; bodyOrigin(r, i, _o3); st.F[s][0] = _o3[0]; st.F[s][1] = _o3[2]; st.F[s][2] = c.yaw; }
      r.mode = 'stagger';
      for (const i of LEG_B) S[i * ST + KIN] = 1;
    } else {
      const st = r.st; st.V[0] += pvx; st.V[1] += pvz; st.yawV += o.spin || 0; st.maxSteps = Math.min(st.maxSteps, Math.max(st.steps + 1, o.maxSteps || 2));
      if (o.dying) st.dying = o.dying; if (o.leg >= 0) st.leg = o.leg;
    }
  }
  // the balance controller: a linear inverted pendulum over the support feet; steps toward the capture point
  _stagger(r, c, dt) {
    const st = r.st, S = r.S, h = r.h, g = r.ground, Lc = 0.95 * h, w0 = Math.sqrt(GRAV / Lc);
    st.t += dt;
    if (st.dying) { st.dying -= dt; st.strength = Math.max(0.15, st.strength - dt * 1.4); if (st.dying <= 0) { this._toFull(r, 'bullet', { final: true }, true); r.collapse = 0.3; return; } }
    // vehicles pushing the person along
    for (const E of r.veh) {
      const v = E.v, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), dx = st.X[0] - v.x, dz = st.X[1] - v.z, lf = dx * fx + dz * fz, ll = dx * fz - dz * fx, rr = 0.28 * h;
      if (Math.abs(lf) < v.hl + rr && Math.abs(ll) < v.hw + rr) {
        const pf = v.hl + rr - Math.abs(lf), ps = v.hw + rr - Math.abs(ll);
        let nx, nz, pen; if (pf < ps) { nx = fx * Math.sign(lf); nz = fz * Math.sign(lf); pen = pf; } else { nx = fz * Math.sign(ll); nz = -fx * Math.sign(ll); pen = ps; }
        st.X[0] += nx * pen; st.X[1] += nz * pen;
        const vn = (E.vx - st.V[0]) * nx + (E.vz - st.V[1]) * nz; if (vn > 0) { st.V[0] += nx * vn * 1.05; st.V[1] += nz * vn * 1.05; if (vn > 5) { this._toFull(r, 'car', { veh: v }, false); return; } }
      }
    }
    const F = st.F, sw = st.sw;
    // support: both feet (a capsule between them) or the stance foot
    let ax, az, bx, bz, sr;
    if (sw < 0) { ax = F[0][0]; az = F[0][1]; bx = F[1][0]; bz = F[1][1]; sr = 0.09 * h * st.strength; }
    else { ax = bx = F[1 - sw][0]; az = bz = F[1 - sw][1]; sr = 0.06 * h * st.strength; }
    const cpx = st.X[0] + st.V[0] / w0, cpz = st.X[1] + st.V[1] / w0;
    const ex = bx - ax, ez = bz - az, el = ex * ex + ez * ez, tt = el > 1e-8 ? clamp(((cpx - ax) * ex + (cpz - az) * ez) / el, 0, 1) : 0;
    const sx = ax + ex * tt, sz = az + ez * tt; let ox = cpx - sx, oz = cpz - sz; const od = Math.hypot(ox, oz);
    // centre of pressure: under the capture point if it is inside the support, otherwise at its edge
    let copx = cpx, copz = cpz; if (od > sr) { copx = sx + ox / od * sr; copz = sz + oz / od * sr; }
    if (st.cl && st.sw >= 0) { const u = Math.min(1, st.u + dt / st.dur), e = u * u * (3 - 2 * u); st.X[0] = lerp(st.cl[0], st.cl[2], e); st.X[1] = lerp(st.cl[1], st.cl[3], e); st.V[0] = st.V[1] = 0; }
    else {
      st.V[0] += w0 * w0 * (st.X[0] - copx) * dt; st.V[1] += w0 * w0 * (st.X[1] - copz) * dt;
      if (sw < 0 && od <= sr) { const k = Math.exp(-3.2 * st.strength * dt); st.V[0] *= k; st.V[1] *= k; }
      st.X[0] += st.V[0] * dt; st.X[1] += st.V[1] * dt;
    }
    st.yaw += st.yawV * dt; st.yawV *= Math.exp(-2.5 * dt);
    // walls: staggering into one ends on it
    if (this._wallPush(r, st.X, 0.24 * h, st.V) > 1.3) { this._fallNow(r); return; }
    const outside = od - sr, sp = Math.hypot(st.V[0], st.V[1]);
    // the injured leg gives way under load
    if (st.leg >= 0 && (sw < 0 || sw !== st.leg) && st.t > 0.1 && st.t < 0.5 && r.seed < 0.45) { r.buckle = st.leg; this._fallNow(r); return; }
    // take a step
    if (sw < 0 && outside > 0.03 * h && st.t - st.lastTouch > 0.06 && (st.t > 0.09 || outside > 0.15 * h)) {
      if (st.steps >= st.maxSteps) { this._fallNow(r); return; }
      const fwx = Math.sin(st.yaw), fwz = Math.cos(st.yaw), lx = fwz, lz = -fwx; // left
      const mx = (F[0][0] + F[1][0]) / 2, mz = (F[0][1] + F[1][1]) / 2, rlx = (cpx - mx) * lx + (cpz - mz) * lz, rlz = (cpx - mx) * fwx + (cpz - mz) * fwz;
      let s;
      if (Math.abs(rlx) > Math.abs(rlz) * 1.2) s = rlx > 0 ? 0 : 1; // sideways: the foot on that side
      else { const d0 = Math.hypot(F[0][0] - cpx, F[0][1] - cpz), d1 = Math.hypot(F[1][0] - cpx, F[1][1] - cpz); s = d0 > d1 ? 0 : 1; }
      if (st.leg === s && r.seed < 0.5) s = 1 - s;
      const stx = F[1 - s][0], stz = F[1 - s][1];
      st.dur = clamp(0.3 - 0.04 * sp, 0.2, 0.3) / Math.max(0.6, st.strength);
      // aim at where the capture point will be when the foot lands (it runs away from the stance foot meanwhile), a
      // little past it; no further than a long stride, never crossing the stance leg
      const ex2 = Math.exp(w0 * st.dur), m = 0.04 * h / Math.max(0.2, sp);
      let tx = stx + (cpx - stx) * ex2 + st.V[0] * m, tz = stz + (cpz - stz) * ex2 + st.V[1] * m;
      let dl = Math.hypot(tx - stx, tz - stz), maxL = 0.8 * h * (st.leg === s ? 0.6 : 1);
      if (dl > maxL * 1.35) { this._fallNow(r); return; }
      if (dl > maxL) { tx = stx + (tx - stx) / dl * maxL; tz = stz + (tz - stz) / dl * maxL; }
      const side = s === 0 ? 1 : -1, lat = (tx - stx) * lx + (tz - stz) * lz;
      if (lat * side < 0.13 * h) { const add = 0.13 * h - lat * side; tx += lx * side * add; tz += lz * side * add; }
      _wp[0] = tx; _wp[1] = tz; this._wallPush(r, _wp, 0.1 * h, null); tx = _wp[0]; tz = _wp[1];
      st.sw = s; st.u = 0; st.from[0] = F[s][0]; st.from[1] = F[s][1]; st.to[0] = tx; st.to[1] = tz; st.fromYaw = F[s][2];
    }
    if (st.sw >= 0) {
      const s = st.sw; st.u += dt / st.dur;
      if (st.u < 0.75 && !st.noRetarget) { // steer the step toward where the capture point will be at touchdown
        const stx = F[1 - s][0], stz = F[1 - s][1], ex2 = Math.exp(w0 * Math.max(0, 1 - st.u) * st.dur), m = 0.04 * h / Math.max(0.2, sp);
        let tx = stx + (cpx - stx) * ex2 + st.V[0] * m, tz = stz + (cpz - stz) * ex2 + st.V[1] * m; const dl = Math.hypot(tx - stx, tz - stz), maxL = 0.85 * h;
        if (dl > maxL) { tx = stx + (tx - stx) / dl * maxL; tz = stz + (tz - stz) / dl * maxL; }
        const fwx = Math.sin(st.yaw), fwz = Math.cos(st.yaw), lx = fwz, lz = -fwx, side = s === 0 ? 1 : -1, lat = (tx - stx) * lx + (tz - stz) * lz;
        if (lat * side < 0.12 * h) { const add = 0.12 * h - lat * side; tx += lx * side * add; tz += lz * side * add; }
        st.to[0] += (tx - st.to[0]) * Math.min(1, dt * 12); st.to[1] += (tz - st.to[1]) * Math.min(1, dt * 12);
      }
      const u = Math.min(1, st.u), e = u * u * (3 - 2 * u);
      F[s][0] = lerp(st.from[0], st.to[0], e); F[s][1] = lerp(st.from[1], st.to[1], e); F[s][2] = st.fromYaw + (st.yaw - st.fromYaw) * e;
      if (st.u >= 1) { st.sw = -1; if (!st.noRetarget) st.steps++; st.noRetarget = false; if (st.cl) { st.cl = null; st.okT = 1; } st.lastTouch = st.t; if (G.audio && G.audio.step && r.lod === 0) { try { G.audio.step(0, 0.35); } catch (e) { /* no audio */ } } }
    }
    // recovered?
    if (st.sw < 0 && sp < 0.2 && outside <= 0) {
      st.okT += dt;
      if (st.okT > 0.1 && !st.dying) {
        // feet split wide after the catch: bring the far one back under the body first
        const fwx = Math.sin(st.yaw), fwz = Math.cos(st.yaw), lx = fwz, lz = -fwx;
        const d0 = Math.hypot(F[0][0] - st.X[0], F[0][1] - st.X[1]), d1 = Math.hypot(F[1][0] - st.X[0], F[1][1] - st.X[1]);
        if (!st.closed && Math.max(d0, d1) > 0.24 * h) {
          const s = d0 > d1 ? 0 : 1, sg = s === 0 ? 1 : -1, o = F[1 - s];
          const along = (o[0] - st.X[0]) * fwx + (o[1] - st.X[1]) * fwz;
          st.closed = true; st.sw = s; st.u = 0; st.dur = 0.3; st.from[0] = F[s][0]; st.from[1] = F[s][1]; st.fromYaw = F[s][2];
          const cx = o[0] + lx * sg * 0.105 * h, cz = o[1] + lz * sg * 0.105 * h; // the final stance centre: beside the planted foot
          st.to[0] = cx + lx * sg * 0.105 * h; st.to[1] = cz + lz * sg * 0.105 * h; st.noRetarget = true; st.okT = 0;
          st.cl = [st.X[0], st.X[1], cx, cz]; void along;
        } else { this._recover(r); return; }
      }
    } else st.okT = 0;
    // fell too far over the feet
    const mx2 = (F[0][0] + F[1][0]) / 2, mz2 = (F[0][1] + F[1][1]) / 2, lean = Math.hypot(st.X[0] - (st.sw < 0 ? mx2 : F[1 - st.sw][0]), st.X[1] - (st.sw < 0 ? mz2 : F[1 - st.sw][1])) / Lc;
    st.lean = lean;
    if (lean > 0.62 || st.t > 4) { this._fallNow(r); return; }
    this._stagPose(r, c, dt);
  }
  // pelvis and legs from the controller (kinematic end slots); the upper body's targets
  _stagPose(r, c, dt) {
    const st = r.st, h = r.h, g = r.ground, F = st.F, K = r.K;
    const gy = g(st.X[0], st.X[1]);
    // lean of the pendulum: from the support toward the centre of mass
    const mx = st.sw < 0 ? (F[0][0] + F[1][0]) / 2 : F[1 - st.sw][0], mz = st.sw < 0 ? (F[0][1] + F[1][1]) / 2 : F[1 - st.sw][1];
    let lx = st.X[0] - mx, lz = st.X[1] - mz; const ll = Math.hypot(lx, lz), tilt = Math.min(0.5, ll / (0.95 * h)) * 0.55;
    const sp = Math.hypot(st.V[0], st.V[1]);
    st.drop += ((0.035 + 0.05 * Math.min(1, sp) + (st.dying ? 0.12 : 0) + (st.leg >= 0 ? 0.05 : 0)) * h - st.drop) * Math.min(1, dt * 8);
    // pelvis frame: yaw, then tipped toward the lean
    qAxis(_q, 0, 0, 1, 0, st.yaw); if (ll > 1e-4) { qAxis(_q2, 0, lz / ll, 0, -lx / ll, tilt); qmul(_q3, 0, _q2, 0, _q, 0); } else { _q3[0] = _q[0]; _q3[1] = _q[1]; _q3[2] = _q[2]; _q3[3] = _q[3]; }
    let py = gy + (SK.pelvY * Math.cos(tilt)) * h - st.drop;
    // low enough for both stance feet to reach the ground
    const hipX = r.JA[J_HL * 6] + BD[PEL].com[0] * h;
    for (let s = 0; s < 2; s++) {
      if (s === st.sw) continue;
      qrot(_v3, _q3, 0, (s ? -1 : 1) * Math.abs(hipX), SK.hipY * h, 0, false);
      const hx = st.X[0] + _v3[0], hz = st.X[1] + _v3[2], fy = g(F[s][0], F[s][1]) + 0.065 * h, dxz = Math.hypot(hx - F[s][0], hz - F[s][1]), reach = (SK.THIGH + SK.SHIN) * h * 0.985;
      if (dxz < reach) { const need = fy + Math.sqrt(reach * reach - dxz * dxz) - _v3[1]; if (py > need) py = need; } else py = Math.min(py, fy - _v3[1] + 0.05);
    }
    const kp = PEL * 14 + 7; K[kp + 3] = _q3[0]; K[kp + 4] = _q3[1]; K[kp + 5] = _q3[2]; K[kp + 6] = _q3[3]; putKin(r, PEL, st.X[0], py, st.X[1]);
    const fwx = Math.sin(st.yaw), fwz = Math.cos(st.yaw);
    for (let s = 0; s < 2; s++) {
      const sg = s ? -1 : 1; qrot(_v3, _q3, 0, sg * Math.abs(hipX), SK.hipY * h, 0, false);
      const hx = st.X[0] + _v3[0], hy = py + _v3[1], hz = st.X[1] + _v3[2];
      let fy = g(F[s][0], F[s][1]) + 0.065 * h, pitch = 0;
      if (s === st.sw) { const u = Math.min(1, st.u); fy += st.liftH * Math.sin(Math.PI * u) * (st.leg === s ? 0.5 : 1); pitch = 0.35 * Math.sin(Math.PI * u) - 0.25 * (1 - u) * (u < 0.3 ? 1 : 0); }
      const fy2 = F[s][2], pkx = fwx + Math.sin(fy2), pkz = fwz + Math.cos(fy2);
      legIK(r, sg, hx, hy, hz, F[s][0], fy, F[s][1], pkx, 0.15, pkz, fy2, pitch);
    }
    // upper body: arms out for balance, the torso holding itself up against the lean
    const P = _P; basePose(P);
    const inst = clamp(sp / 1.4 + st.lean * 1.5, 0, 1), rl = ll > 1e-4 ? ((lx / ll) * Math.cos(st.yaw) - (lz / ll) * Math.sin(st.yaw)) : 0, rf = ll > 1e-4 ? (lx * fwx + lz * fwz) / ll : 0;
    P[LSR] = P[RSR] = 0.2 + 0.75 * inst; P[LSP] = 0.1 + 0.25 * inst * Math.max(0, -rf) + 0.35 * inst * Math.sin(st.t * 8 + r.seed * 5); P[RSP] = 0.1 + 0.25 * inst * Math.max(0, -rf) - 0.35 * inst * Math.sin(st.t * 7 + r.seed * 3);
    P[LSR] += 0.45 * inst * Math.max(0, -rl); P[RSR] += 0.45 * inst * Math.max(0, rl);
    P[LEL] = P[REL] = 0.55 + 0.5 * inst; P[LST] = P[RST] = -0.6 * inst;
    P[SPITCH] = -rf * tilt * 0.7 + 0.05 + (st.dying ? 0.4 : 0); P[SROLL] = rl * tilt * 1.2; P[HPITCH] = 0.05 - rf * 0.3 * tilt + (st.dying ? 0.3 : 0);
    if (st.dying) { P[LSP] = P[RSP] = 0.3; P[LSR] = P[RSR] = 0.2; P[LEL] = P[REL] = 0.9; }
    // blend the animation's upper body (in JT) toward the balance pose
    relFromPose(P, _jt);
    const wb = clamp(0.35 + inst, 0, 1) * sstep(0.08, 0.3, st.t);
    for (const j of UPPER_J) qslerp(r.JT, j * 4, r.JT, j * 4, _jt, j * 4, wb);
  }
  // push a ground point out of the walls (boxes from the last prepare) by radius rad; returns the speed lost into them
  _wallPush(r, X, rad, Vel) {
    const B = r.boxes; if (!B || !B.length) return 0;
    const gy = r.ground(X[0], X[1]); let lost = 0;
    for (let i = 0; i < B.length; i++) {
      const b = B[i]; if (b.y1 < gy + 0.35 || b.y0 > gy + 1.6) continue;
      const qx = clamp(X[0], b.x0, b.x1), qz = clamp(X[1], b.z0, b.z1); let dx = X[0] - qx, dz = X[1] - qz; const d2 = dx * dx + dz * dz;
      if (d2 >= rad * rad) continue;
      let d = Math.sqrt(d2);
      if (d < 1e-6) { const l = X[0] - b.x0, rr = b.x1 - X[0], t = X[1] - b.z0, bb = b.z1 - X[1], m = Math.min(l, rr, t, bb); dx = m === l ? -1 : m === rr ? 1 : 0; dz = m === t ? -1 : m === bb ? 1 : 0; d = 0; X[0] = m === l ? b.x0 : m === rr ? b.x1 : X[0]; X[1] = m === t ? b.z0 : m === bb ? b.z1 : X[1]; }
      else { dx /= d; dz /= d; }
      X[0] += dx * (rad - d); X[1] += dz * (rad - d);
      if (Vel) { const vn = Vel[0] * dx + Vel[1] * dz; if (vn < 0) { Vel[0] -= dx * vn; Vel[1] -= dz * vn; lost = Math.max(lost, -vn); } }
    }
    return lost;
  }
  _fallNow(r) { const d = r.dead; this._toFull(r, d ? 'bullet' : 'melee', { final: true }, d); }
  _recover(r) {
    // the legs ease from the stagger stance into the animation
    if (!r.LF) r.LF = new Float64Array(NBD * 14);
    r.LF.set(r.K); r.legBlend = 0.35;
    const st = r.st; r.c.x = st.X[0]; r.c.z = st.X[1]; r.c.yaw = st.yaw; r.x = st.X[0]; r.z = st.X[1]; r.yaw = st.yaw;
    r.mode = 'react'; r.st = null; r.lastHitT = r.t;
  }

  // ---- lying, falling, dead: everything physical, behaviours by mode
  _lying(r, c, dt, Wm, fresh) {
    const S = r.S;
    if (r.hits.length) this._hits(r);
    this._behave(r, c, dt);
    simulate(this, r, dt);
    this._after(r, c, dt);
    if (r.frozen) { Wm.set(r.W); this.batch._face(c, Wm.subarray(BN.head * 16, BN.head * 16 + 16)); }
    else writeBones(this, r, Wm, c);
    c.x = r.x; c.z = r.z; void fresh; void S;
  }
  _behave(r, c, dt) {
    const S = r.S, P = _P, t = r.t, h = r.h; basePose(P);
    const kd = Math.exp(-5 * dt); for (let k = 0; k < NJ * 3; k++) r.kick[k] *= kd;
    let base = 0.3, legs = 0.3, arms = 0.4, neck = 0.4, damp = 9;
    r.linDamp = 0.04; r.angDamp = 0.5; r.mu = 0.8; r.wristL = r.wristR = 0.35; r.curlL = r.curlR = 0.5;
    if (r.mode === 'dead') {
      const cT = r.collapse;
      const sd = r.seed, sd2 = (sd * 7.31) % 1, sd3 = (sd * 13.7) % 1;
      if (t < cT + 0.05) { // the last of the muscle: knees and hips give, the trunk folds, then nothing
        const k = 1 - t / (cT + 0.05);
        P[LKN] = 1.7 + 0.3 * sd2; P[RKN] = 1.5 + 0.3 * sd3; P[LHP] = 1.0; P[RHP] = 0.9; P[SPITCH] = 0.4; P[HPITCH] = 0.55; P[LEL] = P[REL] = 0.5; P[LSR] = P[RSR] = 0.3;
        if (r.buckle !== undefined) { P[r.buckle ? RKN : LKN] = 2.2; }
        base = 0.24 * k; legs = 0.5 * k; arms = 0.04 * k; neck = 0.2 * k; damp = 8;
      } else { // loose: what is left of the tone lets the limbs fall unevenly
        const k = Math.max(0, 1 - (t - cT) / 1.4);
        P[LSR] = 0.5 + 0.8 * sd; P[RSR] = 0.5 + 0.8 * sd2; P[LSP] = (sd3 - 0.5) * 1.2; P[RSP] = (sd - 0.5) * 1.2; P[LEL] = 0.3 + 1.0 * sd2; P[REL] = 0.3 + 1.0 * sd3;
        P[LKN] = sd > 0.5 ? 0.9 * sd2 : 0.15; P[RKN] = sd <= 0.5 ? 0.9 * sd3 : 0.2; P[LHP] = P[LKN] * 0.5; P[RHP] = P[RKN] * 0.5; P[LHR] = 0.15 + 0.2 * sd3; P[RHR] = 0.15 + 0.2 * sd;
        P[HYAW] = (sd2 - 0.5) * 2.0; P[HROLL] = (sd3 - 0.5) * 0.6; P[SYAW] = (sd - 0.5) * 0.4; P[LAN] = P[RAN] = 0.5;
        const k2 = k * k; base = 0.01 + 0.04 * k2; legs = 0.012 + 0.1 * k2; arms = 0.006 + 0.14 * k2; neck = 0.02 + 0.08 * k2; damp = r.t < 1.5 ? 5 : 3;
        r.splay = 0.45 + 0.35 * sd3;
      }
      r.curlL = r.curlR = 0.65; r.wristL = r.wristR = 0.45; r.mu = 0.9; r.angDamp = 1.2;
    } else if (r.mode === 'fall') {
      const air = r.airT > 0.18 && r.hAbove > 0.55 * h;
      this._fallDir(r);
      if (air) { // flailing: windmilling arms, cycling legs
        const ph = t * 9 + r.seed * 10;
        P[LSP] = 1.1 + 1.3 * Math.sin(ph); P[RSP] = 1.1 + 1.3 * Math.sin(ph + 2.7); P[LSR] = 0.9 + 0.5 * Math.sin(ph * 0.7); P[RSR] = 0.9 + 0.5 * Math.cos(ph * 0.8);
        P[LEL] = 0.8 + 0.5 * Math.sin(ph * 1.3); P[REL] = 0.8 + 0.5 * Math.cos(ph * 1.1);
        P[LHP] = 0.55 + 0.7 * Math.sin(ph * 0.8); P[RHP] = 0.55 - 0.7 * Math.sin(ph * 0.8); P[LKN] = 0.9 + 0.5 * Math.cos(ph * 0.8); P[RKN] = 0.9 - 0.5 * Math.cos(ph * 0.8);
        P[SPITCH] = -0.15 + 0.25 * Math.sin(ph * 0.5); P[HPITCH] = 0.25; P[SYAW] = 0.3 * Math.sin(ph * 0.4);
        base = 0.28; legs = 0.3; arms = 0.35; neck = 0.4; damp = 6;
        // about to land feet or hands first
        if (r.hAbove < 1.6 * h && S[1 + V] < -3) { P[LKN] = P[RKN] = 0.5; P[LHP] = P[RHP] = 0.4; legs = 0.5; }
      } else this._brace(r, P);
      if (r.buckle !== undefined && r.t < 0.5) legs = 0.6;
      if (r.carV) { base *= 0.7; arms *= 0.8; }
    } else if (r.mode === 'down') {
      this._writhe(r, P, t, dt);
      base = r.writhe ? 0.24 : 0.1; legs = r.writhe ? 0.26 : 0.1; arms = r.writhe ? 0.4 : 0.1; neck = r.writhe ? 0.35 : 0.2; damp = 7;
      if (r.wantUp && r.downT > r.minDown) { base = 0.35; arms = 0.45; }
    }
    relFromPose(P, r.JT);
    if (r.splay && r.mode === 'dead') { // limp legs roll outward at the hip
      qAxis(_t, 0, 0, 1, 0, r.splay); qmul(_q, 0, r.JT, J_HL * 4, _t, 0); r.JT.set(_q, J_HL * 4);
      qAxis(_t, 0, 0, 1, 0, -r.splay * 0.85); qmul(_q, 0, r.JT, J_HR * 4, _t, 0); r.JT.set(_q, J_HR * 4);
    }
    if (r.mode === 'fall' && !(r.airT > 0.18 && r.hAbove > 0.55 * h)) this._braceArms(r);
    if (r.mode === 'down' && r.writhe && r.woundB >= 0) this._clutch(r);
    for (let j = 0; j < NJ; j++) {
      const s = j === J_NK ? neck : j === J_SP || j === J_CH ? base : j === J_SL || j === J_EL || j === J_SR || j === J_ER ? arms : legs;
      r.js[j] = s; r.jd[j] = damp + 2 * ZETA * 0.8 * Math.sqrt(JD[j].k * s / JI[j]);
    }
  }
  // falling: arms toward the ground on the side we are going, head tucked, the torso turning into the fall
  _brace(r, P) {
    const S = r.S, fx = r.fallDir[0], fz = r.fallDir[1];
    // fall direction in the pelvis frame
    qrot(_v3, S, PEL * ST + 3, fx, 0, fz, true); const f = _v3[2], l = _v3[0];
    const wf = Math.max(0, f), wb = Math.max(0, -f);
    P[SPITCH] = 0.38 * wb - 0.12 * wf + 0.1; P[HPITCH] = 0.8 * wb - 0.45 * wf; P[HROLL] = -0.45 * l; P[SROLL] = -0.3 * l;
    P[SYAW] = 0.6 * wb * (r.seed > 0.5 ? 1 : -1) + 0.3 * l;
    P[LHP] = P[RHP] = 0.35 + 0.4 * wb; P[LKN] = P[RKN] = 0.5 + 0.4 * wb; P[LEL] = P[REL] = 0.35;
    if (r.buckle !== undefined && r.t < 0.6) { P[r.buckle ? RKN : LKN] = 2.1; P[r.buckle ? RHP : LHP] = 0.9; }
  }
  _braceArms(r) {
    const fx = r.fallDir[0], fz = r.fallDir[1];
    for (let s = 0; s < 2; s++) {
      // reach down and out toward the fall
      const S = r.S, sg = s ? -1 : 1; qrot(_v3, S, CHE * ST + 3, sg, 0, 0, false);
      const dx = fx * 0.7 + _v3[0] * 0.25, dz = fz * 0.7 + _v3[2] * 0.25;
      aimJoint(r, s ? J_SR : J_SL, dx, -0.75, dz);
    }
  }
  _writhe(r, P, t, dt) {
    const S = r.S, up = this._faceUp(r), hurt = r.wounded;
    r.downT = (r.downT || 0) + dt;
    r.writhe = hurt > 0.35 && !r.wantUp;
    if (r.writhe) {
      const w = 0.6 + 0.4 * hurt, a = t * (0.9 + r.seed * 0.4);
      P[LHP] = 0.65 + 0.5 * Math.sin(a) * w; P[LKN] = 1.15 + 0.55 * Math.sin(a) * w; P[RHP] = 0.45 + 0.55 * Math.sin(a * 0.8 + 2) * w; P[RKN] = 0.95 + 0.6 * Math.sin(a * 0.8 + 2) * w;
      P[SPITCH] = 0.4 + 0.18 * Math.sin(a * 0.6); P[SYAW] = 0.4 * Math.sin(a * 0.45) * w; P[SROLL] = 0.3 * Math.sin(a * 0.5 + 1) * w;
      P[HPITCH] = (up ? 0.35 : -0.2) + 0.3 * Math.sin(a * 0.8); P[HYAW] = 0.6 * Math.sin(a * 0.4); P[HROLL] = 0.2 * Math.sin(a * 0.7);
      P[LSP] = 0.15 + 0.2 * Math.sin(a * 1.1); P[LSR] = 0.75 + 0.2 * Math.sin(a * 0.7); P[LEL] = 0.7 + 0.4 * Math.sin(a * 1.3); P[RSP] = 0.15 + 0.2 * Math.cos(a * 0.9); P[RSR] = 0.75 + 0.2 * Math.cos(a * 0.6); P[REL] = 0.7 + 0.4 * Math.cos(a * 1.2);
      r.curlL = r.curlR = 0.9; r.wristL = r.wristR = 0.25;
      // face down: drag yourself away on the forearms
      if (!up && hurt < 0.8 && r.downT > 1.2) this._crawl(r, P, t, dt);
    } else if (r.wantUp && r.downT > r.minDown) { // gathering before the get-up
      P[LHP] = P[RHP] = 0.5; P[LKN] = P[RKN] = 0.9; P[SPITCH] = up ? 0.3 : -0.2; P[HPITCH] = up ? 0.4 : -0.3; P[LEL] = P[REL] = 1.0;
    } else { // stunned: breathing, a slow lift of the head
      P[HPITCH] = (up ? 0.25 : -0.1) + 0.12 * Math.sin(t * 0.9); P[LKN] = 0.35; P[RKN] = 0.5; P[LHP] = 0.25; P[RHP] = 0.3; P[LEL] = P[REL] = 0.6; P[SPITCH] = 0.1;
    }
  }
  _crawl(r, P, t, dt) {
    const S = r.S, ph = (t * 0.7 + r.seed) % 1, side = ph < 0.5 ? 0 : 1, u = (ph % 0.5) * 2;
    // the reaching arm goes forward over the head, then pulls back under the shoulder
    const reach = u < 0.35, a = reach ? u / 0.35 : (u - 0.35) / 0.65;
    const sp = reach ? lerp(0.9, 2.6, a) : lerp(2.6, 0.9, a), el = reach ? lerp(1.4, 0.4, a) : lerp(0.4, 1.6, a);
    if (side === 0) { P[LSP] = sp; P[LEL] = el; P[RSP] = 1.0; P[REL] = 1.4; } else { P[RSP] = sp; P[REL] = el; P[LSP] = 1.0; P[LEL] = 1.4; }
    P[LSR] = P[RSR] = 0.35; P[HPITCH] = -0.35; P[SPITCH] = -0.1;
    P[side ? RHP : LHP] = 0.7 * (1 - a); P[side ? RKN : LKN] = 1.2 * (1 - a) + 0.2;
    // the pull drags the body along the ground (hands grip, the assist stands in for the friction work of the arms)
    if (!reach) {
      qrot(_v3, S, CHE * ST + 3, 0, 1, 0, false); let dx = _v3[0], dz = _v3[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const k = 0.55 * Math.sin(Math.PI * a) * dt * 4;
      for (const i of [PEL, ABD, CHE]) { const o = i * ST; S[o + V] += dx * k; S[o + V + 2] += dz * k; }
    }
  }
  _clutch(r) {
    // the hand nearest the wound presses on it
    const S = r.S, b = r.woundB, w = r.wound, bo = b * ST;
    qrot(_v3, S, bo + 3, w[0], w[1], w[2], false);
    const wx = S[bo] + _v3[0], wy = S[bo + 1] + _v3[1], wz = S[bo + 2] + _v3[2];
    bodyOrigin(r, CHE, _o3);
    qrot(_v4, S, CHE * ST + 3, wx - _o3[0], wy - _o3[1], wz - _o3[2], true);
    const side = REGION[b] === 2 ? -1 : REGION[b] === 3 ? 1 : _v4[0] > 0 ? 1 : -1;
    // out from the body surface a little, so the palm lies on it rather than in it
    const lx = _v4[0] * 1.12, ly = _v4[1], lz = _v4[2] + 0.07 * r.h;
    armTargets(r, side, lx, ly, lz);
    if (side > 0) r.curlL = 0.4; else r.curlR = 0.4;
  }
  _faceUp(r) { qrot(_v3, r.S, CHE * ST + 3, 0, 0, 1, false); return _v3[1] > 0; }
  // after the step: contacts, landings, settling, the next mode
  _after(r, c, dt) {
    const S = r.S, h = r.h;
    const torso = r.gHit[PEL] || r.gHit[ABD] || r.gHit[CHE] || r.gHit[HED];
    r.airT = r.gcount > 0 ? 0 : r.airT + dt;
    r.hAbove = S[1] - r.ground(S[0], S[2]);
    const sp = r.maxV;
    if (r.gcount > 0 && r.prevVy !== undefined && r.prevVy < -2) r.landV = Math.max(r.landV, -r.prevVy);
    r.prevVy = S[1 + V];
    r.calm = sp < 0.18 && r.gcount > 2 ? r.calm + dt : 0;
    r.faceUp = this._faceUp(r);
    if (r.mode === 'fall') {
      if (torso && sp < 1.4 && r.t > 0.35) r.settle += dt; else r.settle = Math.max(0, r.settle - dt);
      if (r.settle > 0.25 || r.t > 7) { r.mode = 'down'; r.downT = 0; r.minDown = r.wounded > 0.35 ? 2.2 + 3 * r.wounded : r.c.isPlayer ? 0.35 : 0.6 + 0.6 * r.seed; }
    } else if (r.mode === 'down') {
      if (r.wantUp && r.downT > r.minDown && sp < 1.2) this._startGetUp(r, c);
      else if (r.autoUp !== false && r.downT > r.minDown) r.wantUp = true;
    } else if (r.mode === 'dead') {
      if (r.calm > 0.5 && r.t > 1.2) this._freeze(r, false);
    }
  }

  // ---- get-ups
  _startGetUp(r, c) {
    const S = r.S, up = this._faceUp(r);
    let clip = null; if (this.getUpHook) { try { clip = this.getUpHook(c, up); } catch (e) { clip = null; } }
    if (!clip) clip = up ? GETUP_BACK : GETUP_FRONT;
    // heading from the body: face up, the feet point the way we will stand; face down, the head does
    const hx = S[HED * ST] - S[0], hz = S[HED * ST + 2] - S[2];
    const yaw = up ? Math.atan2(-hx, -hz) : Math.atan2(hx, hz);
    if (!r.W) r.W = new Float32Array(NB * 16);
    writeBones(this, r, r.W, c);
    const gx = S[0], gz = S[2];
    r.getup = { clip, t: 0, x0: gx, z0: gz, yaw, gy: r.ground(gx, gz), up, blend: 0.45, side: r.seed > 0.5 ? 1 : -1 };
    r.mode = 'getup'; r.wantUp = false; this.stats.getups++;
    c.yaw = yaw; c.x = gx; c.z = gz;
    if (c.anim === 'dead' || c.anim === 'ragdoll') c.anim = 'idle';
  }
  _getup(r, c, dt, D, Wm) {
    const g = r.getup, C = g.clip, h = r.h, B = this.batch;
    g.t += dt;
    clipEval(C, g.t, _CL);
    const ph = _CL[0], pf = _CL[1], pp = _CL[2], pr = _CL[3];
    // the pose (face, eyes and blinks keep animating from the character)
    const p = c.pose; for (let k = 0; k < NPOSE; k++) if (k !== RPITCH && k !== RROLL && k !== YOFF) p[k] = _CL[NCH + k];
    p[RPITCH] = 0; p[RROLL] = 0; p[YOFF] = 0; p[HIP] = 0.95;
    if (!g.up) p[HYAW] *= g.side;
    const fx = Math.sin(g.yaw), fz = Math.cos(g.yaw), lx = fz, lz = -fx;
    const ox = g.x0 + fx * pf * h, oz = g.z0 + fz * pf * h, oy = g.gy + ph * h;
    // root frame: pelvis point, yaw, pelvis pitch / roll, then down to where the skeleton's root sits
    const R = _RM; R.fill(0); R[0] = fz * h; R[2] = -fx * h; R[5] = h; R[8] = fx * h; R[10] = fz * h; R[15] = 1; R[12] = ox; R[13] = oy; R[14] = oz;
    if (pp !== 0) mRX(R, R, pp); if (pr !== 0) mRZ(R, R, pr);
    mT(R, R, 0, -(p[HIP] + 0.025), 0);
    B._skeleton(c, R, D);
    // planted feet and hands
    const Wv = views(Wm);
    for (let s = 0; s < 2; s++) {
      const wF = _CL[4 + s]; if (wF > 0.01) {
        const sg = s ? -1 : 1, ff = _CL[8 + s * 2], fl = _CL[9 + s * 2], tx = g.x0 + (fx * ff + lx * fl) * h, tz = g.z0 + (fz * ff + lz * fl) * h, ty = g.gy + 0.065 * h;
        const Th = s ? BN.thighR : BN.thighL, Sh = s ? BN.shinR : BN.shinL, Ft = s ? BN.footR : BN.footL, T = Wv[Th];
        const pel = Wv[BN.pelvis]; void pel; void sg;
        ik2(T[12], T[13], T[14], tx, ty, tz, T[8] + fx * 0.5, T[9] + 0.3, T[10] + fz * 0.5, SK.THIGH * h, SK.SHIN * h, false);
        this._ikBones(Wm, Th, Sh, wF, h, 0); footAxes(g.yaw, 0); this._ikEnd(Wm, Ft, FT, IK[21], IK[22], IK[23], wF, h);
      }
      const wH = _CL[6 + s]; if (wH > 0.01) {
        const hf = _CL[12 + s * 3], hl = _CL[13 + s * 3], hy = _CL[14 + s * 3], tx = g.x0 + (fx * hf + lx * hl) * h, tz = g.z0 + (fz * hf + lz * hl) * h, ty = g.gy + (0.03 + hy) * h;
        const U = s ? BN.uarmR : BN.uarmL, Fa = s ? BN.farmR : BN.farmL, Ha = s ? BN.handR : BN.handL, Uw = Wv[U], sg = s ? -1 : 1;
        // elbows out and back
        ik2(Uw[12], Uw[13], Uw[14], tx, ty, tz, -Uw[8] * 0.7 + Uw[0] * sg * 0.6, 0.2, -Uw[10] * 0.7 + Uw[2] * sg * 0.6, SK.UARM * h, (SK.FARM + 0.07) * h, true);
        this._ikBones(Wm, U, Fa, wH, h, 1);
        const F2 = Wv[Fa], H2 = Wv[Ha]; mT(H2, F2, 0, -SK.FARM, 0); mRX(H2, H2, 0.9 * wH);
        const f1 = Wv[s ? BN.fing1R : BN.fing1L], f2 = Wv[s ? BN.fing2R : BN.fing2L], th = Wv[s ? BN.thumbR : BN.thumbL];
        mT(f1, H2, 0, -SK.fing1, 0); mRZ(f1, f1, sg * 0.15); mT(f2, f1, 0, -SK.fing2, 0); mRZ(f2, f2, sg * 0.2); mT(th, H2, 0, SK.thumb[1], SK.thumb[2]); mRZ(th, th, sg * 0.3);
      }
    }
    // out of the lying pose
    const k = 1 - sstep(0, g.blend, g.t); if (k > 0) blendW(Wm, r.W, k);
    this.batch._face(c, Wv[BN.head]);
    r.x = ox; r.z = oz; r.y = g.gy; r.yaw = g.yaw; c.x = ox; c.z = oz; c.y = g.gy; c.yaw = g.yaw;
    if (g.t >= C.dur) { r.W.set(Wm); r.mode = 'out'; r.fade = r.fadeT = 0.22; c._px = c.x; c._pz = c.z; }
  }
  // write two IK'd bones (upper, lower) over the skeleton with weight w
  _ikBones(Wm, bU, bL, w, h, arm) {
    void arm;
    qFromAxes(_q, 0, IK[0], IK[1], IK[2], IK[3], IK[4], IK[5], IK[6], IK[7], IK[8]);
    this._putBone(Wm, bU, _q, Wm[bU * 16 + 12], Wm[bU * 16 + 13], Wm[bU * 16 + 14], w, h);
    qFromAxes(_q, 0, IK[9], IK[10], IK[11], IK[12], IK[13], IK[14], IK[15], IK[16], IK[17]);
    this._putBone(Wm, bL, _q, lerp(Wm[bL * 16 + 12], IK[18], w), lerp(Wm[bL * 16 + 13], IK[19], w), lerp(Wm[bL * 16 + 14], IK[20], w), w, h);
  }
  _ikEnd(Wm, b, Ax, x, y, z, w, h) {
    qFromAxes(_q, 0, Ax[0], Ax[1], Ax[2], Ax[3], Ax[4], Ax[5], Ax[6], Ax[7], Ax[8]);
    this._putBone(Wm, b, _q, lerp(Wm[b * 16 + 12], x, w), lerp(Wm[b * 16 + 13], y, w), lerp(Wm[b * 16 + 14], z, w), w, h);
  }
  _putBone(Wm, b, q, x, y, z, w, h) {
    const o = b * 16;
    if (w < 0.999) { qFromM(_q2, 0, Wm, o); qslerp(_q3, 0, _q2, 0, q, 0, w); mFromQ(Wm, o, _q3, 0, x, y, z, h); }
    else mFromQ(Wm, o, q, 0, x, y, z, h);
  }

  // ---- vehicles: damage, windscreen, the bump of a body under the wheels
  _vehImpact(r, E) {
    const v = E.v, key = (v.id ?? 0) * 8 + E.part, prev = r.vehHit.get(key) || 0;
    if (E.imp > 2.5 && E.imp > prev * 1.3) {
      r.vehHit.set(key, E.imp);
      const s = E.imp, tot = r.vehDmg || 0, dmg = Math.min(Math.max(0, s - 2.5) * 2.4 * (prev ? 0.4 : 1), Math.max(0, 70 - tot)); r.vehDmg = tot + dmg;
      try {
        if (v.damage && dmg > 0.5) v.damage(dmg, null, false);
        if (E.part === 2) { const k = Math.min(1, (v.glassCrack || 0) + s / 14); v.glassCrack = k; if (v.crackWindscreen) v.crackWindscreen(E.px, E.py, E.pz, s / 14); else if (v.vis && v.vis.glass) v.vis.glass[0] = Math.max(v.vis.glass[0], k); }
        else if (E.part === 0 && s > 6 && v.crushF !== undefined) v.crushF = Math.min(1, v.crushF + s * 0.004);
        if (G.audio && G.audio.playAt && r.lod < 2) G.audio.playAt(E.part === 2 ? 'glass' : 'bodyHit', E.px, E.py, E.pz, clamp(s / 16, 0.25, 1));
        if (this.onVehicleImpact) this.onVehicleImpact(v, { speed: s, part: E.part === 2 ? 'windscreen' : E.part === 1 ? 'bonnet' : E.part === 3 ? 'roof' : 'body', x: E.px, y: E.py, z: E.pz, ch: r.c });
        if (G.vehicles && G.vehicles.onPedImpact) G.vehicles.onPedImpact(v, s, E.px, E.py, E.pz, r.c);
      } catch (e) { /* the vehicle API is optional */ }
      r.impact = Math.max(r.impact, s);
    }
    if (E.under && Math.hypot(E.vx, E.vz) > 1.5 && r.t - (r.underT || -9) > 0.3) { // a wheel over the body
      r.underT = r.t;
      try { if (v.pitchV !== undefined) { v.pitchV += 0.6; v.rollV = (v.rollV || 0) + (r.seed - 0.5) * 0.8; } if (v.damage) v.damage(1.5, null, false); v.vx *= 0.985; v.vz *= 0.985; } catch (e) { /* optional */ }
    }
  }
}
// rigid 4x4 helpers on flat arrays with offsets
const _IKM = new Float32Array(16);
function mInvRigid16(o, a, ao) {
  const s2 = a[ao] * a[ao] + a[ao + 1] * a[ao + 1] + a[ao + 2] * a[ao + 2], k = 1 / (s2 || 1);
  const r00 = a[ao] * k, r01 = a[ao + 1] * k, r02 = a[ao + 2] * k, r10 = a[ao + 4] * k, r11 = a[ao + 5] * k, r12 = a[ao + 6] * k, r20 = a[ao + 8] * k, r21 = a[ao + 9] * k, r22 = a[ao + 10] * k;
  o[0] = r00; o[1] = r10; o[2] = r20; o[3] = 0; o[4] = r01; o[5] = r11; o[6] = r21; o[7] = 0; o[8] = r02; o[9] = r12; o[10] = r22; o[11] = 0;
  const tx = a[ao + 12], ty = a[ao + 13], tz = a[ao + 14];
  o[12] = -(r00 * tx + r01 * ty + r02 * tz); o[13] = -(r10 * tx + r11 * ty + r12 * tz); o[14] = -(r20 * tx + r21 * ty + r22 * tz); o[15] = 1;
}
function mMul16(o, a, ao, b, bo, oo = 0) { // o[oo] = a[ao] * b[bo]; o must not alias b
  const a0 = a[ao], a1 = a[ao + 1], a2 = a[ao + 2], a4 = a[ao + 4], a5 = a[ao + 5], a6 = a[ao + 6], a8 = a[ao + 8], a9 = a[ao + 9], a10 = a[ao + 10], a12 = a[ao + 12], a13 = a[ao + 13], a14 = a[ao + 14];
  for (let c = 0; c < 4; c++) {
    const b0 = b[bo + c * 4], b1 = b[bo + c * 4 + 1], b2 = b[bo + c * 4 + 2], b3 = b[bo + c * 4 + 3];
    _mm[c * 4] = a0 * b0 + a4 * b1 + a8 * b2 + a12 * b3; _mm[c * 4 + 1] = a1 * b0 + a5 * b1 + a9 * b2 + a13 * b3; _mm[c * 4 + 2] = a2 * b0 + a6 * b1 + a10 * b2 + a14 * b3; _mm[c * 4 + 3] = c === 3 ? 1 : 0;
  }
  for (let i = 0; i < 16; i++) o[oo + i] = _mm[i];
}
const _mm = new Float32Array(16);
