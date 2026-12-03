// Character animation: the state machine, blend trees and procedural layers that turn gameplay state (ch.anim,
// position, yaw, weapon, gest, talk, expr, lookAt ...) into the pose vector the rig (character.js) skins.
//
// How it works
//  - Feet are planted in WORLD space. Locomotion is a phase-driven gait (cadence, stride and duty factor from the
//    measured speed and the style); a stance foot never moves, a swing foot flies from its lift-off point to a landing
//    point predicted from the body's velocity and turn rate. Legs are solved by IK every frame (twist, abduction, hip,
//    knee, ankle roll heel-to-toe), so walking, running, strafing, backpedalling, turning on the spot, starts and stops
//    all keep the feet still on the ground. Standing anims keep the same planted feet and take corrective steps when
//    the body turns or the stance changes. Foot targets use the world's ground height (kerbs, steps, ramps).
//  - The pelvis carries the weight: it sways over the stance foot, drops to keep the legs in reach, bobs with the
//    gait, and the upper body counter-rotates, leans into turns and accelerations through springs (overshoot on stops).
//  - Upper-body layers stack on top: idle behaviour (breathing, weight shifts, fidgets, resting poses, looking around),
//    weapons (aim, ready, recoil, reload, draw), melee combos, gestures (ch.gest, or picked automatically while
//    ch.talk is active), hit reactions, look-at, the face.
//  - Changes of state never snap: the displayed pose is the new target plus an offset that decays like a critically
//    damped spring (inertialization), which keeps the old motion's velocity through the blend.
//  - Far characters update at a lower rate. Clip data lives in animclips.js.
//
// ch.anim values (unknown names behave as 'idle'):
//   on foot   idle wait walk jog run sprint shuffle walkGun runGun strafe panic carry injured drunk  (the gait comes from
//             the measured speed and direction, so any of these walks, runs, strafes or backpedals as the body moves)
//   combat    aim crouch crouchAim cover coverLow coverPeek coverPeekLow blindfire punch kick throw guard reload stagger
//   traversal jump fall vault climb roll getup                      (vault / climb / roll run on ch.actionT / ch.actionLen)
//   vehicles  drive sit sitTalk ride enterCar exitCar carjack pulledOut  (getting in / out also plays by itself)
//   social    talk argue phone text smoke drink wave arms hips think clap salute point shrug lean dance handsup cower kneel
//   down      dead ragdoll lie sleep tied swim tread
// Fields read on a Character (besides the gameplay basics x/y/z/yaw/anim/speed/weapon/aimPitch/actionT):
//   ch.style   { swagger, elderly, tired, cocky, nervous, fem, heavy, athletic, injured, injuredSide, rain, panic,
//                drunk, oneHand, energy, idle }  (see STYLE_FIELDS / STYLE_PRESETS in animclips.js)
//   ch.gest    gesture name (GESTURES in animclips.js, aliases in GEST_ALIAS); '' for none
//   ch.talk / ch.expr / ch.lookAt   as before (talk drives the mouth and automatic gestures)
//   ch.coverSide  +1 / -1: which side the cover edge is on, for 'cover', 'coverLow', 'coverPeek', 'blindfire'
//   ch.reload  0..1 reload progress for NPCs (the player's comes from G.combat)
//   ch.actionLen  duration (s) of 'vault' / 'climb' / 'roll' / 'enterCar' / 'exitCar' / 'carjack' (default per clip)
//   ch.melee   force the next melee move: 'jab' | 'cross' | 'hook' | 'uppercut' | 'kick'
//   ch.poseHook(t, p, snap)  optional gameplay override after the layers (returns a snap rate to take over the frame)
import { G } from '../g.js';
import { clamp, lerp, TAU, wrapAngle, smoothstep as sm } from '../util.js';
import { skel } from './charmesh.js';
import { babble } from '../engine/lipsync.js';
import { CHN, NPOSE, XCH, CI, MIRROR, MSIGN, POSE, CLIPS, DEATH, GESTURES, GEST_ALIAS, TALK_SET, FIDGETS, WCLASS, RELOAD_TIME, STYLE_PRESETS, STYLE_FIELDS } from './animclips.js';
export { NPOSE, STYLE_PRESETS, STYLE_FIELDS, GESTURES };

const HIP = 0, RPITCH = 1, RROLL = 2, SPITCH = 3, SYAW = 4, HYAW = 5, HPITCH = 6, LSP = 7, LSR = 8, LEL = 9, RSP = 10, RSR = 11, REL = 12,
  LHP = 13, LHR = 14, LKN = 15, RHP = 16, RHR = 17, RKN = 18, YOFF = 19, PYAW = 20, PROLL = 21, SROLL = 22, HROLL = 23, LST = 24, RST = 25,
  LAN = 26, RAN = 27, LWR = 28, RWR = 29, PX = 30, PZ = 31, LTW = 32, RTW = 33, LSH = 34, RSH = 35, LSF = 36, RSF = 37, LFC = 38, RFC = 39;
const XIK = NPOSE, XGX = NPOSE + 1, XGY = NPOSE + 2, XGZ = NPOSE + 3, NX = NPOSE + XCH.length;
const NAMES = [...CHN, ...XCH];
const THIGH = 0.45, SHIN = 0.43, LEG = THIGH + SHIN, ANK = 0.064, HEELZ = 0.07, BALLZ = 0.14;
const LEGS = [LHP, LHR, LKN, LAN, LTW, RHP, RHR, RKN, RAN, RTW];
const ISLEG = new Uint8Array(NPOSE); for (const i of LEGS) ISLEG[i] = 1;
const ANGW = new Uint8Array(NPOSE); for (const i of [RPITCH, RROLL, PYAW, SYAW, HYAW]) ANGW[i] = 1;
const ARMS = [LSP, LSR, LEL, LST, RSP, RSR, REL, RST];
const k1 = (r, dt) => 1 - Math.exp(-r * dt);
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ease = (x) => { x = sat(x); return x * x * (3 - 2 * x); };
function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = Math.imul(n, 9); n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; }

// =====================================================================================================
// clips: compiled keyframes sampled with Catmull-Rom (Hermite) curves; NaN = the layer underneath ("base")
// =====================================================================================================
function compile(c) {
  if (!c || c._c) return c && c._c;
  const used = new Set(); for (const k of c.k) for (const n in k[1]) if (CI[n] !== undefined) used.add(CI[n]);
  const ch = [...used].sort((a, b) => a - b), nc = ch.length, nk = c.k.length;
  const T = new Float32Array(nk), V = new Float32Array(nk * nc), Z = new Uint8Array(nk), cur = new Float32Array(nc).fill(NaN);
  c.k.forEach((k, i) => { T[i] = k[0]; Z[i] = k[2] ? 1 : 0; for (let j = 0; j < nc; j++) { const v = k[1][NAMES[ch[j]]]; if (v !== undefined) cur[j] = v === 'B' ? NaN : v; V[i * nc + j] = cur[j]; } });
  let legs = 0; for (const i of ch) if (ISLEG[i] || i === HIP || i === RPITCH || i === YOFF) legs = 1;
  return (c._c = { d: c.d, T, V, Z, ch, nc, loop: c.loop, full: c.full, add: !!c.add, mir: !!c.mir, prop: c.prop, head: c.head, legs });
}
for (const lib of [CLIPS, DEATH, GESTURES, FIDGETS]) for (const k in lib) compile(lib[k]);
const PA = {}; for (const k in POSE) { const A = new Float32Array(NPOSE).fill(NaN); for (const n in POSE[k]) A[CI[n]] = POSE[k][n]; PA[k] = A; }
// write pose P (precompiled) over t with weight w; mask: optional channel list
function pose(t, P, w = 1, mask = null) { if (mask) { for (let j = 0; j < mask.length; j++) { const i = mask[j], v = P[i]; if (v === v) t[i] += (v - t[i]) * w; } } else for (let i = 0; i < NPOSE; i++) { const v = P[i]; if (v === v) t[i] += (v - t[i]) * w; } }
const LOOSE = [LSP, RSP, LEL, REL];
const NEUTRAL = new Float32Array(NPOSE); NEUTRAL[HIP] = 0.95; NEUTRAL[SPITCH] = 0.02; pose(NEUTRAL, PA.relaxed); NEUTRAL[LHR] = NEUTRAL[RHR] = 0.035; NEUTRAL[LKN] = NEUTRAL[RKN] = 0.03;
const IDLE_CH = [LSP, LSR, LEL, LST, RSP, RSR, REL, RST, LWR, RWR, LFC, RFC, LSH, RSH, LSF, RSF, HPITCH];
const LARM = [LSP, LSR, LEL, LST, LFC], RARM = [RSP, RSR, REL, RST, RWR, RFC];
const _s = new Float32Array(NX);
// sample clip C at time t into out (only its channels); base[] gives the values NaN keys stand for
function sample(C, t, base, out, mir) {
  const T = C.T, n = T.length, nc = C.nc, V = C.V, add = C.add;
  if (t <= T[0]) t = T[0]; else if (t >= T[n - 1]) t = T[n - 1];
  let i = 0; while (i < n - 2 && t > T[i + 1]) i++;
  const t0 = T[i], t1 = T[i + 1], dk = t1 - t0, u = dk > 0 ? (t - t0) / dk : 0, u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  const ia = i > 0 ? i - 1 : 0, ib = i + 2 < n ? i + 2 : n - 1;
  for (let j = 0; j < nc; j++) {
    const ci = C.ch[j], o = mir && ci < NPOSE ? MIRROR[ci] : ci, sg = mir && ci < NPOSE ? MSIGN[ci] : 1;
    const bv = add ? 0 : (base ? base[o] : 0) * sg;
    let p0 = V[i * nc + j], p1 = V[(i + 1) * nc + j], pa = V[ia * nc + j], pb = V[ib * nc + j];
    if (p0 !== p0) p0 = bv; if (p1 !== p1) p1 = bv; if (pa !== pa) pa = bv; if (pb !== pb) pb = bv;
    const m0 = C.Z[i] || i === 0 ? 0 : (p1 - pa) / Math.max(1e-4, t1 - T[ia]), m1 = C.Z[i + 1] || i + 1 === n - 1 ? 0 : (pb - p0) / Math.max(1e-4, T[ib] - t0);
    out[o] = (h00 * p0 + h10 * dk * m0 + h01 * p1 + h11 * dk * m1) * sg;
  }
}
// apply clip C at time t over t[] with weight w (only upper-body channels unless legsToo)
const _bx = new Float32Array(NX);
function play(C, tm, t, w, mir, legsToo, x) {
  if (w <= 0.001) return;
  let base = t;
  if (C.ch[C.nc - 1] >= NPOSE) { _bx.set(t); for (let i = 0; i < XCH.length; i++) _bx[NPOSE + i] = x ? x[i] : 0; base = _bx; } // clip-only tracks start from the current support-hand state
  sample(C, tm, base, _s, mir);
  const add = C.add;
  for (let j = 0; j < C.nc; j++) {
    const ci = C.ch[j], o = mir && ci < NPOSE ? MIRROR[ci] : ci;
    if (o >= NPOSE) { if (x) x[o - NPOSE] = lerp(x[o - NPOSE], _s[o], w); continue; }
    if (!legsToo && (ISLEG[o] || o === HIP || o === YOFF || o === RPITCH)) continue;
    if (add) t[o] += _s[o] * w; else t[o] += (_s[o] - t[o]) * w;
  }
}

// =====================================================================================================
// small helpers: springs, noise
// =====================================================================================================
// damped spring toward target: s = [x, v]; f natural frequency (Hz), z damping ratio
function spring(s, i, target, f, z, dt) {
  const w = TAU * f; let n = Math.min(12, Math.ceil(dt * w / 0.45)) || 1; const h = dt / n; // substeps keep the integrator stable at any frame time
  while (n--) { const acc = -w * w * (s[i] - target) - 2 * z * w * s[i + 1]; s[i + 1] += acc * h; s[i] += s[i + 1] * h; }
  return s[i];
}
const hl2d = (hl) => (4 * 0.6931) / (hl + 1e-5);
function noise(t, s) { return Math.sin(t * 1.31 + s * 17) * 0.5 + Math.sin(t * 0.73 + s * 31) * 0.32 + Math.sin(t * 2.87 + s * 7) * 0.18; }
// the world's ground under a foot; a sample far from the character's own height (interiors, roofs, decks) is not trusted
const ground = (x, z, fb) => { const M = G.map; if (!M || !M.groundHeight) return fb; const g = M.groundHeight(x, z); return Number.isFinite(g) && Math.abs(g - fb) < 0.6 ? g : fb; };

// =====================================================================================================
// anim families
// =====================================================================================================
// detached: the clip / handler drives the legs (no planted feet)
const DETACHED = { sit: 1, sitTalk: 1, drive: 1, ride: 1, dead: 1, ragdoll: 1, swim: 1, tread: 1, cower: 1, kneel: 1, tied: 1, jump: 1, fall: 1, crouch: 1, crouchAim: 1, coverLow: 1, coverPeekLow: 1, blindfire: 1, dance: 1, vault: 1, climb: 1, roll: 1, getup: 1, lie: 1, sleep: 1 };
const AIMING = { aim: 1, strafe: 1, crouchAim: 1, coverPeek: 1, coverPeekLow: 1 };
const NO_GEST = { aim: 1, strafe: 1, punch: 1, guard: 1, dead: 1, ragdoll: 1, swim: 1, tread: 1, drive: 1, ride: 1, cower: 1, handsup: 1, tied: 1, carry: 1, jump: 1, fall: 1, crouchAim: 1, sprint: 1, vault: 1, climb: 1, roll: 1, coverPeek: 1, coverPeekLow: 1, blindfire: 1, getup: 1 };
const TALKY = { talk: 1, argue: 1, sitTalk: 1, phone: 1 };
const IDLEISH = { idle: 1, talk: 1, argue: 1, wait: 1, phone: 1, smoke: 1, wave: 1, arms: 1, hips: 1, think: 1, drink: 1, text: 1 };
// anims that are really a gesture over the idle body
const ANIM_GEST = { phone: 'phone', smoke: 'smoke', wave: 'wave', arms: 'arms', hips: 'hips', think: 'think', drink: 'drink', text: 'text', clap: 'clap', salute: 'salute', point: 'point', shrug: 'shrug', handsup: 'handsUp' };
const KNOWN = new Set(['idle', 'walk', 'run', 'sprint', 'jog', 'shuffle', 'walkGun', 'runGun', 'strafe', 'aim', 'jump', 'fall', 'punch', 'kick', 'guard', 'stagger', 'dead', 'ragdoll', 'handsup', 'cower', 'sit', 'drive', 'sitTalk', 'ride', 'dance', 'talk', 'argue', 'phone', 'lean', 'smoke', 'swim', 'tread', 'carry', 'wave', 'kneel', 'crouch', 'crouchAim', 'tied', 'arms', 'hips', 'think', 'drink', 'text', 'clap', 'salute', 'point', 'shrug', 'panic', 'cover', 'coverLow', 'coverPeek', 'coverPeekLow', 'blindfire', 'reload', 'throw', 'vault', 'climb', 'roll', 'getup', 'enterCar', 'exitCar', 'carjack', 'pulledOut', 'injured', 'drunk', 'wait', 'lie', 'sleep']);
// inertial blend half-life into each anim (s)
const BLEND = { punch: 0.05, kick: 0.06, stagger: 0.05, dead: 0.08, ragdoll: 0.06, jump: 0.09, fall: 0.12, aim: 0.07, strafe: 0.08, crouchAim: 0.09, sit: 0.22, drive: 0.2, ride: 0.18, cower: 0.12, handsup: 0.14, crouch: 0.12, roll: 0.05, vault: 0.06, climb: 0.08 };

// =====================================================================================================
// state
// =====================================================================================================
let NID = 1;
function mkFoot() { return { x: 0, y: 0, z: 0, yaw: 0, sl: 0, st: 0, s: 0, T: 0.4, t: 0, ax: 0, ay: 0, az: 0, ayaw: 0, apsi: 0, tx: 0, ty: NaN, tz: 0, tyaw: 0, psi: 0, land: -0.2, lift: 0.5, timed: 0, k: 0, ex: 0, ey: 0, ez: 0, eyaw: 0, epsi: 0, gy0: 0, pivot: 0 }; }
function init(ch) {
  const v = Math.floor((ch.variant || 0) * 1e6) | 0;
  const a = ch._a = {
    id: NID++, r: [hash(v + 1), hash(v + 2), hash(v + 3), hash(v + 4), hash(v + 5), hash(v + 6)],
    off: new Float32Array(NPOSE), offV: new Float32Array(NPOSE), pv: new Float32Array(NPOSE), prev: new Float32Array(NPOSE), hl: 0.2, blend: 0,
    anim: '', base: '', animT: 0, fresh: 1, skip: 0,
    lx: ch.x, ly: ch.y, lz: ch.z, lyaw: ch.yaw, vx: 0, vy: 0, vz: 0, ax: 0, az: 0, yr: 0, spd: 0, vf: 0, vs: 0,
    F: [mkFoot(), mkFoot()], att: 0, moving: 0, ph: 0, cad: 2, duty: 0.6, step: 0.7, zhs: 0.3, runW: 0, hipYaw: 0, back: 0, crouch: 0, stepCd: 0,
    H: 0.95, Hs: [0, 0], vyMin: 0, lean: new Float32Array(4), arm: new Float32Array(16), armT: new Float32Array(8), exert: 0, breath: 0,
    ws: 0, wsSide: 1, wsT: 2 + hash(v + 7) * 5, mode: '', modeT: 0, fid: '', fidT: 0, fidN: 4 + hash(v + 8) * 8, fidM: 0,
    lookT: 1 + hash(v + 9) * 3, lkY: 0, lkP: 0, hY: 0, hP: 0, gaze: 0,
    gn: '', gt: 0, gw: 0, gm: 0, gC: null, atN: '', atT: 0, atLast: '', beat: 0,
    aimW: 0, readyW: 0, alertT: 99, rec: new Float32Array(2), lastRec: 0, shots: 0, pumpT: 9, gw0: 'none', drawT: 9, drawC: null, prop: 0,
    ikWant: 0, grip: new Float32Array(3), gripOn: 0, xs: new Float32Array(4),
    mClip: null, mT: 9, mMir: 0, mLastT: -9, combo: 0, lastAct: 0,
    hitK: new Float32Array(2), hitDx: 0, hitDz: 0, hitS: 0, lastHitT: 0,
    land: 0, landK: 0, roll: 0, vyAir: 0, air: 0, deadT: 0, deadC: null, getT: 9, getC: null, seatT: 9, seatWas: 0, exitT: 9, enterT: 9,
    sway: new Float32Array(4), sv: [0, 0, 0, 0], lastSeat: -9, rideRoll: 0, outRR: 0,
    eyeX: 0, eyeY: 0, lookW: 0, st: { swagger: 0, cocky: 0, nervous: 0, athletic: 0, drunk: 0, elderly: 0, tired: 0, fem: 0, heavy: 0, injured: 0, injSide: 1, rain: 0, panic: 0, oneHand: 0, energy: 1, idle: '' },
    // declared up front (numbers stay unboxed)
    af: 0, as: 0, anim2: '', bsig: -1, hipX: 0.092, cMove: false, coverK: 0, coverT: 9, exitM: 0, eyeLead: 0, gestProp: 0, hipsYaw: 0, hitSet: -9,
    idleArm: null, kick: new Float32Array(3), kickW: 0, latA: 0, locoW: 0, loose: 0, mName: '', mouthS: 0, prevSeat: -9, rest: { ...REST, px: 0, pz: 0 },
    restSig: NaN, sitT: 9, standT: 9, stN: 0, stRef: null, yrS: 0, dbg: null, talkSeen: 0, h: 1, X: 0, Y: 0, Z: 0, YAW: 0,
  };
  return a;
}
// clear the transition offsets (after a pose snap)
export function resetPose(ch) { const a = ch._a; if (!a) return; a.off.fill(0); a.offV.fill(0); a.pv.fill(0); a.prev.set(ch.pose); a.att = 0; }

// =====================================================================================================
// style
// =====================================================================================================
function rainAt(ch) { const sk = G.sky; if (!sk || !sk.w || sk.interior || ch.x > 3000) return 0; return clamp((sk.w.rain || 0) * 1.4 - 0.2, 0, 1); }
const NOSTYLE = {};
function styleOf(ch, a) {
  const S = ch.style || NOSTYLE, lk = ch.look, s = a.st;
  s.swagger = S.swagger || 0; s.cocky = S.cocky || 0; s.nervous = S.nervous || 0; s.athletic = S.athletic || 0; s.drunk = S.drunk || 0;
  s.elderly = S.elderly ?? (lk.age ? 0.5 : 0);
  s.tired = S.tired || 0;
  s.fem = S.fem ?? (lk.female ? 0.6 : -0.35);
  s.heavy = S.heavy ?? clamp((lk.bulk || 1) - (lk.female ? 1.0 : 1.08), 0, 0.3) * 3 + clamp((lk.belly || 0) - 0.3, 0, 1) * 0.5;
  let inj = S.injured; if (inj === undefined) { inj = 0; if (ch.isPlayer && G.player && !G.player.dead) inj = clamp((32 - G.player.health) / 24, 0, 1); }
  s.injured = inj; s.injSide = S.injuredSide || 1;
  s.rain = S.rain ?? rainAt(ch);
  s.panic = S.panic ?? 0;
  s.oneHand = S.oneHand ?? (s.cocky > 0.6 || s.swagger > 0.75 ? 1 : 0);
  s.energy = (S.energy ?? 1) * (1 + s.nervous * 0.8 - s.tired * 0.35 - s.elderly * 0.3);
  s.idle = S.idle || '';
  return s;
}

// =====================================================================================================
// root / pelvis transforms (unit-height root-local frame)
// =====================================================================================================
const _v = [0, 0, 0], _w = [0, 0, 0];
// one-entry sine / cosine caches: the same yaw, root and pelvis angles are reused many times per character per frame
const TC = () => ({ a: NaN, c: 1, s: 0 });
function cs(T, a) { if (a !== T.a) { T.a = a; T.c = Math.cos(a); T.s = Math.sin(a); } return T; }
const _cY = TC(), _cP = TC(), _cR = TC(), _cPY = TC(), _cPR = TC();
// world -> root-local (unit height); uses the displayed root pitch / roll
function toLocal(a, p, wx, wy, wz, out) {
  const h = a.h, Y = cs(_cY, a.YAW), c = Y.c, s = Y.s;
  let x = (wx - a.X) / h, y = (wy - a.Y - p[YOFF]) / h, z = (wz - a.Z) / h;
  let x1 = x * c - z * s, z1 = x * s + z * c; // RY(-yaw)
  const rp = p[RPITCH], rr = p[RROLL];
  if (rp !== 0) { const P = cs(_cP, rp), cp = P.c, sp = P.s, y1 = y * cp + z1 * sp; z1 = -y * sp + z1 * cp; y = y1; }
  if (rr !== 0) { const R = cs(_cR, rr), cr = R.c, sr = R.s, x2 = x1 * cr + y * sr; y = -x1 * sr + y * cr; x1 = x2; }
  out[0] = x1; out[1] = y; out[2] = z1; return out;
}
// root-local -> world
function toWorld(a, p, lx, ly, lz, out) {
  const h = a.h, rp = p[RPITCH], rr = p[RROLL];
  let x = lx, y = ly, z = lz;
  if (rr !== 0) { const R = cs(_cR, rr), cr = R.c, sr = R.s, x1 = x * cr - y * sr; y = x * sr + y * cr; x = x1; }
  if (rp !== 0) { const P = cs(_cP, rp), cp = P.c, sp = P.s, y1 = y * cp - z * sp; z = y * sp + z * cp; y = y1; }
  const Y = cs(_cY, a.YAW), c = Y.c, s = Y.s;
  out[0] = a.X + (x * c + z * s) * h; out[1] = a.Y + p[YOFF] + y * h; out[2] = a.Z + (-x * s + z * c) * h; return out;
}
// hip joint of side sg in root-local
function hipJoint(p, sg, hipX, out) {
  const PY = cs(_cPY, p[PYAW]), PR = cs(_cPR, p[PROLL]), cy = PY.c, sy = PY.s, cr = PR.c, sr = PR.s;
  const x0 = sg * hipX, y0 = -0.03; const x1 = x0 * cr - y0 * sr, y1 = x0 * sr + y0 * cr; // RZ
  out[0] = p[PX] + x1 * cy; out[1] = p[HIP] + 0.025 + y1; out[2] = p[PZ] - x1 * sy; return out;
}
// leg FK: ankle position (root-local) from the leg channels
function ankleFK(p, s, hipX, out) {
  const sg = s ? -1 : 1, hp = p[s ? RHP : LHP], kn = p[s ? RKN : LKN], th = sg * p[s ? RHR : LHR], ph = sg * p[s ? RTW : LTW];
  let y = -THIGH * Math.cos(hp) - SHIN * Math.cos(kn - hp), z = THIGH * Math.sin(hp) + SHIN * Math.sin(hp - kn), x = 0;
  const ct = Math.cos(th), st = Math.sin(th); x = -y * st; y = y * ct;
  const cf = Math.cos(ph), sf = Math.sin(ph), x2 = x * cf + z * sf; z = -x * sf + z * cf; x = x2;
  const PR = cs(_cPR, p[PROLL]), cr = PR.c, sr = PR.s, x3 = x * cr - y * sr; y = x * sr + y * cr; x = x3;
  const PY = cs(_cPY, p[PYAW]), cy = PY.c, sy = PY.s, x4 = x * cy + z * sy; z = -x * sy + z * cy; x = x4;
  hipJoint(p, sg, hipX, _w); out[0] = _w[0] + x; out[1] = _w[1] + y; out[2] = _w[2] + z; return out;
}
// two-bone leg in its plane: target (z forward, y up) from the hip
function leg2(p, hp, kn, z, y) {
  let d = Math.hypot(z, y); const mx = LEG - 0.003;
  if (d > mx) { z *= mx / d; y *= mx / d; d = mx; } if (d < 0.22) d = 0.22;
  p[hp] = Math.atan2(z, -y) + Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
  p[kn] = Math.PI - Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1));
}
// full leg IK: ankle (root-local), foot yaw relative to the root, foot pitch (+ toe down) -> leg channels of side s
function solveLeg(p, s, ax, ay, az, fyaw, fpitch, hipX) {
  const sg = s ? -1 : 1;
  hipJoint(p, sg, hipX, _w);
  let dx = ax - _w[0], dy = ay - _w[1], dz = az - _w[2];
  const PY = cs(_cPY, p[PYAW]), cy = PY.c, sy = PY.s; { const x = dx * cy - dz * sy; dz = dx * sy + dz * cy; dx = x; } // RY(-pyaw)
  const PR = cs(_cPR, p[PROLL]), cr = PR.c, sr = PR.s; { const x = dx * cr + dy * sr; dy = -dx * sr + dy * cr; dx = x; } // RZ(-proll)
  let tw = clamp(wrapAngle(fyaw - p[PYAW]), -1.25, 1.25) * sg; // twist (+ toe out)
  const ph = sg * tw, cf = Math.cos(ph), sf = Math.sin(ph);
  const x1 = dx * cf - dz * sf, z1 = dx * sf + dz * cf; // RY(-ph)
  const th = Math.atan2(x1, -dy), y2 = -Math.hypot(x1, dy);
  p[s ? RTW : LTW] = tw; p[s ? RHR : LHR] = th * sg;
  leg2(p, s ? RHP : LHP, s ? RKN : LKN, z1, y2);
  p[s ? RAN : LAN] = fpitch - p[RPITCH];
}

// =====================================================================================================
// the feet
// =====================================================================================================
// ankle position (world) of a foot planted at its ground point with roll psi (+ heel up about the ball, - toe up about the heel)
function plantedAnkle(F, psi, h, out) {
  const fx = Math.sin(F.yaw), fz = Math.cos(F.yaw), sl = F.sl;
  let pz, ay, az; // pivot offset along the foot, ankle relative to the pivot (foot frame)
  if (psi >= 0) { pz = BALLZ; ay = ANK; az = -BALLZ; } else { pz = -HEELZ; ay = ANK; az = HEELZ; }
  const a = psi + sl, c = Math.cos(a), sn = Math.sin(a);
  // rotate (az, ay) clockwise by a (toe down): the toe (1, 0) goes to (c, -s), points behind the pivot rise
  const ry = ay * c - az * sn, rz = az * c + ay * sn;
  const pyv = Math.tan(sl) * -pz; // pivot height on the slope (sl + = toe down = falling forward)
  out[0] = F.x + fx * (pz + rz) * h; out[1] = F.y + (pyv + ry) * h; out[2] = F.z + fz * (pz + rz) * h; return out;
}
function plantFoot(F, x, z, yaw, gy, lod, fb, h = 1) {
  F.x = x; F.z = z; F.yaw = yaw; F.st = 0; F.t = 0;
  if (lod === 0) {
    const fx = Math.sin(yaw) * h, fz = Math.cos(yaw) * h, y0 = ground(x, z, fb), yh = ground(x - fx * 0.1, z - fz * 0.1, y0), yt = ground(x + fx * 0.16, z + fz * 0.16, y0);
    if (Math.abs(yt - yh) > 0.06) { F.y = Math.max(y0, yh, yt); F.sl = 0; } // over a step edge: flat on the higher side
    else { F.y = y0; F.sl = clamp(-Math.atan2(yt - yh, 0.26 * h), -0.35, 0.35); }
  } else { F.y = gy; F.sl = 0; }
}

// =====================================================================================================
// main
// =====================================================================================================
const _t = new Float32Array(NPOSE), _a3 = [0, 0, 0], _b3 = [0, 0, 0], _c3 = [0, 0, 0];
export function animate(ch, dt) {
  dt = dt > 0 ? Math.min(dt, 0.1) : 0;
  const a = ch._a || init(ch), t = ch.tgt, p = ch.pose;
  ch.actionT += dt;
  if (ch.recoil > 0 && ch.recoil <= a.lastRec + 1e-6) ch.recoil = Math.max(0, ch.recoil - dt * 9);
  if (ch.hitT > 0 && ch.hitT <= a.lastHitT + 1e-6) ch.hitT -= dt;
  // a physics ragdoll owns the body: nothing to pose until it hands back (stopRagdoll blends from its pose)
  if (ch.ragdoll) { /* the physics owns the whole body (falling, down, dead); during a stagger it still tracks this animation */ a.att = 0; a.lastRec = ch.recoil; a.lastHitT = ch.hitT; if (ch.talk > 0) ch.talk = Math.max(0, ch.talk - dt * 5); ch._footLock = 0; return; }
  // far away: animate at a lower rate
  const d2 = ch._d2 ?? 0, lod = ch.isPlayer || d2 < 17 * 17 ? 0 : d2 < 42 * 42 ? 1 : 2;
  if (lod > 0 && dt > 0 && !a.fresh) { a.skip += dt; const still = a.spd < 0.15 && !a.moving; if ((G.frame + a.id) % (lod === 1 ? (still ? 3 : 2) : still ? 8 : 5)) { a.lastRec = ch.recoil; a.lastHitT = ch.hitT; if (ch.talk > 0) ch.talk = Math.max(0, ch.talk - dt * 5); return; } dt = Math.min(0.1, a.skip); } else a.skip = 0;
  a.skip = 0;
  if (G.animStats) { const S0 = G.animStats; S0.full++; S0.lod[lod]++; } // test hook: full updates per LOD
  const lk = ch.look, h = lk.height || 1, T = G.time + a.r[0] * 50;
  a.h = h; a.X = ch.x; a.Y = ch.y; a.Z = ch.z; a.YAW = ch.yaw; // read once: hot helpers use these
  if (!(a.stN-- > 0) || ch.style !== a.stRef) { styleOf(ch, a); a.stN = 6; a.stRef = ch.style; }
  const S = a.st;
  const bsig = (lk.bulk || 1) * 2 + (lk.female ? 1 : 0); if (a.bsig !== bsig) { a.bsig = bsig; const fat = clamp(((lk.bulk || 1) - (lk.female ? 0.93 : 1.0)) * 3.4, -0.45, 1.1); a.hipX = skel(lk.female ? 1 : 0, Math.max(0, fat)).hipX; }
  const hipX = a.hipX;
  const seated = !!(ch._seat && ch._seatF === G.frame);
  // ---- measured motion
  {
    const dx = ch.x - a.lx, dz = ch.z - a.lz, dy = ch.y - a.ly;
    if (a.fresh || dx * dx + dz * dz > Math.max(4, 900 * dt * dt) || !(dt > 0)) { if (a.fresh || dt > 0) { a.vx = a.vz = a.vy = a.ax = a.az = 0; a.yr = 0; if (!a.fresh) a.att = 0; } }
    else {
      const kv = k1(18, dt), nvx = a.vx + (dx / dt - a.vx) * kv, nvz = a.vz + (dz / dt - a.vz) * kv, ka = k1(7, dt);
      a.ax += ((nvx - a.vx) / dt - a.ax) * ka; a.az += ((nvz - a.vz) / dt - a.az) * ka; a.vx = nvx; a.vz = nvz;
      const vyr = clamp(dy / dt, -40, 40); a.vy += (vyr - a.vy) * k1(12, dt); a.vyMin = Math.min(vyr, a.vyMin + dt * 30);
      a.yr += (clamp(wrapAngle(ch.yaw - a.lyaw) / dt, -12, 12) - a.yr) * k1(14, dt);
    }
    a.lx = ch.x; a.lz = ch.z; a.ly = ch.y; a.lyaw = ch.yaw;
    const fx = Math.sin(ch.yaw), fz = Math.cos(ch.yaw);
    a.vf = (a.vx * fx + a.vz * fz) / h; a.vs = (a.vx * fz - a.vz * fx) / h; a.spd = Math.hypot(a.vx, a.vz) / h;
    a.af = (a.ax * fx + a.az * fz) / h; a.as = (a.ax * fz - a.az * fx) / h;
  }
  // ---- anim change
  let an = ch.anim || 'idle'; if (!KNOWN.has(an)) an = 'idle';
  if (an !== a.anim) {
    const prevA = a.anim;
    a.animT = 0; if (!a.fresh) { a.blend = BLEND[an] ?? 0.16; if (DETACHED[an] !== DETACHED[prevA]) a.blend = Math.max(a.blend, 0.12); }
    const SIT = { sit: 1, sitTalk: 1, tied: 1 };
    if (!a.fresh && SIT[an] && !DETACHED[prevA] && !seated) { a.sitT = 0; a.blend = 0.3; }
    if (!a.fresh && SIT[prevA] && !DETACHED[an] && an !== 'dead' && !(G.frame - a.lastSeat < 4)) { a.standT = 0; a.blend = 0.28; }
    const COVER = { cover: 1, coverLow: 1, crouch: 1 };
    if (!a.fresh && COVER[an] && !COVER[prevA] && a.spd > 1.8) { a.coverT = 0; a.coverK = clamp(a.spd / 5, 0.3, 1); }
    if (an === 'dead') { a.deadT = a.fresh ? 9 : 0; a.deadC = compile(ch.deathDir > 0 ? DEATH.back : DEATH.front); }
    if (prevA === 'jump' || prevA === 'fall') { a.land = 0.001; a.landK = clamp((-a.vyAir - 2.5) / 7, 0, 1); if (a.vyAir < -10.5 && a.spd > 2.2 && an !== 'dead' && an !== 'ragdoll') a.roll = 0.001; }
    if (an === 'getup' || ch._rag && ch._rag.out > 0 && an !== 'dead' && an !== 'ragdoll' && an !== 'jump') { a.getT = 0; a.getC = compile(ragFaceUp(ch) ? CLIPS.getupBack : CLIPS.getupFront); }
    if ((prevA === 'drive' || prevA === 'sit' || prevA === 'ride' || prevA === 'sitTalk') && !DETACHED[an] && G.frame - a.lastSeat < 4 && an !== 'dead') { a.exitT = 0; const dx = a.sv[0] - ch.x, dz = a.sv[1] - ch.z; a.exitM = dx * Math.cos(ch.yaw) - dz * Math.sin(ch.yaw) > 0 ? 1 : 0; }
    a.anim = an;
  } else a.animT += dt;
  if (seated && G.frame - a.lastSeat > 30 && !a.fresh && a.seatWas === 0) a.enterT = 0;
  a.prevSeat = a.lastSeat; if (seated) a.lastSeat = G.frame; a.seatWas = seated ? 1 : 0;
  if (an === 'jump' || an === 'fall') a.vyAir = Math.min(a.vy, a.vyMin);
  // ---- base
  neutral(t, a, S, T);
  a.cMove = an === 'crouch' && a.spd > (a.cMove ? 0.15 : 0.35);
  const detached = !!DETACHED[an] && !a.cMove || seated || (a.roll > 0) || (a.getT < 1.1 && a.getC);
  let mode = detached ? 0 : 1; // 0 legs from the clip, 1 planted feet
  a.crouch += ((an === 'crouch' || an === 'crouchAim' || an === 'coverLow' || an === 'coverPeekLow' || an === 'blindfire' ? 1 : 0) - a.crouch) * k1(8, dt);
  base(ch, a, t, dt, S, an, T, seated);
  // gameplay roll / special full-body overrides
  if (a.roll > 0) { a.roll += dt; rollPose(t, a, a.roll / 0.75); if (a.roll > 0.75) { a.roll = 0; } }
  if (a.getT < 1.1 && a.getC && a.getT > 0.45 && a.spd > 1.4 && an !== 'getup') a.getT = 1.1; // up and running: hand over to the legs
  if (a.getT < 1.1 && a.getC) { a.getT += dt; const w = 1 - sm(0.7, 1.1, a.getT) * (a.spd > 1 ? 1 : 0); play(a.getC, a.getT, t, w, false, true); }
  // ---- feet (planted) or the clip's legs
  if (mode === 1) feet(ch, a, t, dt, S, an, lod, hipX, h);
  else a.att = 0;
  // ---- upper-body layers
  layers(ch, a, t, dt, S, an, T, lod);
  // ---- face
  if (lod === 0) face(ch, a, t, dt, an, T);
  // ---- per-character posture overlay (walk styles, held-prop arm poses; pedtypes.js applyStyle)
  if (ch.styleFn) ch.styleFn(ch, t, an, G.time + (ch.variant || 0) * 10, dt);
  // ---- gameplay override (roll / vault hooks)
  let hookSnap = 0;
  if (ch.poseHook) { const r = ch.poseHook(t, p, 16); if (typeof r === 'number' && r !== 16) hookSnap = r; }
  // ---- output: inertialized blend, leg IK on the displayed pelvis
  output(ch, a, t, p, dt, mode, hookSnap, lod, hipX, h);
  a.fresh = 0; a.lastRec = ch.recoil; a.lastHitT = ch.hitT;
  if (ch.talk > 0) ch.talk = Math.max(0, ch.talk - dt * 5); // the voice system refreshes this every frame while speaking
}

// relaxed standing defaults for the upper body
function neutral(t) { t.set(NEUTRAL); }
function ragFaceUp(ch) { const r = ch._rag; if (!r || !r.P) return true; const P = r.P; const ux = P[3] - P[0], uy = P[4] - P[1], uz = P[5] - P[2], lx = P[27] - P[36], ly = P[28] - P[37], lz = P[29] - P[38]; const fy = lz * ux - lx * uz; void uy; void ly; return fy > 0; }

// =====================================================================================================
// base poses per anim (writes the body; planted-feet anims also describe their stance in a.rest)
// =====================================================================================================
const REST = { w: 0.11, lz: 0.01, rz: -0.02, toe: 0.14, yaw: 0, H: 0.95, lhs: 0, rhs: 0 };
function base(ch, a, t, dt, S, an, T, seated) {
  const r = a.rest, v = a.r[1];
  // default stance, shaped by style
  r.w = 0.105 + 0.05 * S.heavy - 0.035 * Math.max(0, S.fem) + 0.04 * S.cocky + 0.02 * S.swagger + 0.015 * S.drunk;
  r.lz = 0.02 + (S.fem > 0.3 ? 0.04 * S.fem : 0); r.rz = -0.02; r.toe = 0.13 + 0.08 * S.heavy + 0.06 * S.swagger + 0.05 * S.elderly - 0.06 * Math.max(0, S.fem); r.yaw = 0;
  r.H = 0.95 - 0.02 * S.elderly - 0.01 * S.tired - 0.012 * S.heavy; r.px = 0; r.pz = 0; r.lhs = 0; r.rhs = 0;
  const wd = weaponClass(ch, a);
  switch (an) {
    case 'aim': case 'strafe': case 'coverPeek': {
      const long = wd && wd.hold === 'long';
      r.w = long ? 0.14 : 0.13; r.lz = long ? 0.17 : 0.11; r.rz = long ? -0.13 : -0.09; r.yaw = long ? -0.42 : -0.22; r.H = long ? 0.925 : 0.935; r.toe = 0.18;
      if (an === 'coverPeek') { const sd = ch.coverSide || 1; t[SROLL] -= sd * 0.22; r.px = sd * 0.06; }
      break;
    }
    case 'punch': case 'guard': case 'kick': {
      if (!wd || wd.hold !== 'melee' && wd.hold !== 'throw') { r.w = 0.13; r.lz = 0.17; r.rz = -0.13; r.yaw = -0.4; r.H = 0.905 + Math.sin(T * 5.5) * 0.008; r.toe = 0.22; pose(t, PA.guard); }
      else { r.w = 0.13; r.lz = 0.14; r.rz = -0.1; r.yaw = -0.3; r.H = 0.92; }
      break;
    }
    case 'stagger': {
      const k = Math.min(ch.actionT, a.animT + 1); const back = 0.2 * (1 - sm(0.45, 0.8, k));
      r.lz -= back; r.rz -= back * 0.6; r.H = 0.93; play(CLIPS.stagger._c, k, t, 1, ch.variant < 0.5, false);
      break;
    }
    case 'handsup': { const q = Math.sin(T * 9) * 0.012; pose(t, PA.handsup); t[LSR] += q; t[RSR] -= q; t[HPITCH] = 0.08; r.H = 0.94; break; }
    case 'carry': { pose(t, PA.carry); t[SPITCH] = -0.04; break; }
    case 'lean': { // against a wall behind: hips forward, shoulders back, one foot crossed
      t[SPITCH] = -0.12; r.pz = 0.05; r.lz = 0.18; r.rz = 0.02; r.w = 0.08; r.H = 0.93; r.lhs = 0.6; pose(t, PA.crossed); t[PROLL] = -0.04; break;
    }
    case 'cover': { const sd = ch.coverSide || 1; r.yaw = sd * 1.15; r.H = 0.915; r.w = 0.12; t[SYAW] = sd * 0.15; t[HYAW] = sd * 0.55; t[SPITCH] = 0.08; t[SROLL] = -sd * 0.05; break; }
    case 'enterCar': { const u = ch.actionT / (ch.actionLen || 0.9); play(CLIPS.doorReach._c, Math.min(0.5, u * 0.9), t, 1 - sm(0.6, 1, u), (ch.carSide || 1) < 0, false); t[SPITCH] += 0.35 * sm(0.5, 1, u); t[HPITCH] += 0.25 * sm(0.5, 1, u); r.H = 0.95 - 0.12 * sm(0.5, 1, u); break; }
    case 'exitCar': { a.exitT = Math.min(a.exitT, ch.actionT / (ch.actionLen || 0.7) * 0.7); break; }
    case 'carjack': { const C = CLIPS.carjack._c, u = ch.actionT / (ch.actionLen || C.d); play(C, u * C.d, t, 1, (ch.carSide || 1) < 0, false); r.H = 0.92; r.lz = 0.12; r.rz = -0.12; break; }
    case 'pulledOut': { const k = ch.actionT; play(CLIPS.stagger._c, Math.min(k, 0.7), t, 1, false, false); r.lz -= 0.3 * (1 - sm(0.5, 0.9, k)); r.rz -= 0.25 * (1 - sm(0.5, 0.9, k)); r.H = 0.9; t[SPITCH] -= 0.2 * (1 - sm(0.3, 0.8, k)); break; }
    case 'reload': break;
    case 'injured': S.injured = Math.max(S.injured, 0.8); break;
    case 'drunk': S.drunk = Math.max(S.drunk, 0.8); break;
    case 'panic': S.panic = 1; break;
    default: break;
  }
  if (S.injured > 0.05) { const sd = S.injSide; if (sd > 0) { r.rz -= 0.04 * S.injured; r.rhs = 0.35 * S.injured; } else { r.lz -= 0.04 * S.injured; r.lhs = 0.35 * S.injured; } r.px += sd * 0.03 * S.injured; }
  if (!DETACHED[an] && !seated) return;
  // ---- detached bodies
  const tm = T;
  switch (an) {
    case 'jump': case 'fall': airPose(ch, a, t, dt); break;
    case 'dead': {
      a.deadT += dt; const C = a.deadC || (a.deadC = compile(DEATH.back));
      play(C, Math.min(a.deadT, C.d), t, 1, v > 0.5, true);
      // per-body variety in where the limbs end up
      const w = sm(C.d * 0.6, C.d, a.deadT); t[LSR] += (a.r[2] - 0.5) * 0.6 * w; t[RSR] += (a.r[3] - 0.5) * 0.6 * w; t[RKN] += a.r[4] * 0.4 * w; t[HYAW] += (a.r[5] - 0.5) * 1.2 * w; t[LFC] = t[RFC] = 0.45;
      break;
    }
    case 'ragdoll': { const k = a.animT; t[RPITCH] = -1.2 + Math.sin(k * 9) * 0.6; t[RROLL] = Math.sin(k * 7) * 0.5; t[YOFF] = 0.3; t[LSR] = 1.2; t[RSR] = 1.2; t[LSP] = Math.sin(k * 11) * 1.2; t[RSP] = Math.cos(k * 10) * 1.2; t[LHP] = Math.sin(k * 9) * 0.8; t[RHP] = Math.cos(k * 8) * 0.8; t[LKN] = 0.8; t[RKN] = 0.5; t[SYAW] = Math.sin(k * 6) * 0.3; t[HPITCH] = -0.3; t[LFC] = t[RFC] = 0.6; break; }
    case 'cower': { const q = Math.sin(tm * 21) * 0.012 + noise(tm * 3, v) * 0.02; t[HIP] = 0.47; t[LHP] = 1.85; t[RHP] = 1.8; t[LKN] = 2.35; t[RKN] = 2.3; t[LHR] = 0.12; t[RHR] = 0.1; t[SPITCH] = 0.78 + q; t[LSP] = 2.35; t[RSP] = 2.45; t[LEL] = 2.25; t[REL] = 2.2; t[LSR] = 0.28; t[RSR] = 0.25; t[LST] = 0; t[RST] = 0; t[HPITCH] = 0.5; t[LAN] = 0.5; t[RAN] = 0.55; t[LSH] = t[RSH] = 0.9; t[LFC] = t[RFC] = 1.0; t[HYAW] = Math.sin(tm * 0.9 + v * 5) * 0.25 * sm(0.3, 0.9, Math.sin(tm * 0.37)); break; }
    case 'sit': case 'drive': case 'sitTalk': case 'tied': seatPose(ch, a, t, dt, an, tm, seated); break;
    case 'ride': ridePose(ch, a, t, dt); break;
    case 'dance': {
      const b = tm * (5.2 + v * 1.5), s = Math.sin(b), s2 = Math.sin(b * 0.5 + v * 5), bb = Math.abs(Math.sin(b * 0.5));
      t[HIP] = 0.9 + bb * 0.04; t[LKN] = 0.32 + 0.28 * Math.max(0, s); t[RKN] = 0.32 + 0.28 * Math.max(0, -s); t[LHP] = 0.18 * s + 0.15; t[RHP] = -0.18 * s + 0.15; t[LHR] = 0.13; t[RHR] = 0.13; t[LAN] = 0.1 + 0.15 * Math.max(0, s); t[RAN] = 0.1 + 0.15 * Math.max(0, -s);
      t[SYAW] = 0.35 * s2; t[RROLL] = 0.05 * s; t[HYAW] = -0.3 * s2; t[PROLL] = 0.09 * s; t[SROLL] = -0.12 * s; t[PYAW] = -0.2 * s2; t[HROLL] = 0.08 * s; t[PX] = 0.03 * s; t[SPITCH] = 0.08 + 0.05 * bb;
      if (v > 0.5) { t[LSP] = 1.6 + 0.9 * s2; t[RSP] = 1.6 - 0.9 * s2; t[LEL] = 1.0 + 0.4 * s; t[REL] = 1.0 - 0.4 * s; t[LSR] = 0.4; t[RSR] = 0.4; t[LFC] = t[RFC] = 0.6; }
      else { t[LSP] = 0.5 + 0.4 * s; t[RSP] = 0.5 - 0.4 * s; t[LEL] = 1.5; t[REL] = 1.5; t[LSR] = 0.2 + 0.2 * s2; t[RSR] = 0.2 - 0.2 * s2; t[LST] = 0.6; t[RST] = 0.6; t[LFC] = t[RFC] = 1.2; }
      break;
    }
    case 'swim': { const b = tm * 4.2, s = Math.sin(b), c = Math.cos(b); t[RPITCH] = 1.3; t[YOFF] = -0.08; t[LSP] = 2.6 + 0.5 * s; t[RSP] = 2.6 - 0.5 * s; t[LSR] = 0.4 + 0.3 * c; t[RSR] = 0.4 - 0.3 * c; t[LEL] = 0.4; t[REL] = 0.4; t[LST] = 0; t[RST] = 0; t[LHP] = 0.25 * s; t[RHP] = -0.25 * s; t[LKN] = 0.3 + 0.2 * c; t[RKN] = 0.3 - 0.2 * c; t[HPITCH] = -0.9; t[LAN] = 1.0; t[RAN] = 1.0; t[SROLL] = 0.12 * s; t[LFC] = t[RFC] = 0.2; break; }
    case 'tread': { const b = tm * 3, s = Math.sin(b); t[YOFF] = -1.2; t[LSP] = 0.9 + 0.3 * s; t[RSP] = 0.9 - 0.3 * s; t[LSR] = 0.9; t[RSR] = 0.9; t[LST] = 0; t[RST] = 0; t[LHP] = 0.3 * s; t[RHP] = -0.3 * s; t[LKN] = 0.6; t[RKN] = 0.6; t[LAN] = 0.6; t[RAN] = 0.6; t[LFC] = t[RFC] = 0.2; break; }
    case 'kneel': { t[HIP] = 0.53; leg2(t, LHP, LKN, 0.3, ANK - 0.525); t[LAN] = -t[LKN] + t[LHP]; t[LAN] = 0; t[RHP] = 0.08; t[RKN] = 1.93; t[RAN] = 1.25; t[SPITCH] = 0.25 + Math.sin(tm * 1.4) * 0.01; t[HPITCH] = 0.4; t[LSP] = 0.3; t[RSP] = 0.3; t[LEL] = 0.6; t[REL] = 0.5; break; }
    case 'crouch': case 'crouchAim': case 'coverLow': case 'coverPeekLow': case 'blindfire': crouchPose(ch, a, t, an, tm); break;
    case 'vault': case 'climb': case 'roll': { const C = an === 'roll' ? null : CLIPS[an]._c, len = ch.actionLen || (an === 'vault' ? 0.55 : an === 'climb' ? 1.0 : 0.6), u = clamp(ch.actionT / len, 0, 1); if (C) play(C, u * C.d, t, 1, false, true); else rollPose(t, a, u); break; }
    case 'lie': case 'sleep': { t[RPITCH] = -1.57; t[YOFF] = 0.12; t[HIP] = 0.02; t[LHP] = 0.1; t[RHP] = 0.25; t[LKN] = 0.15; t[RKN] = 0.35; t[LSR] = 0.3; t[RSR] = 0.5; t[LEL] = 0.4; t[REL] = 0.6; t[SPITCH] = 0.02 + Math.sin(tm * 1.3) * 0.01; t[HYAW] = 0.4; t[LAN] = 0.5; t[RAN] = 0.6; break; }
    default: break;
  }
}
function crouchPose(ch, a, t, an, tm) {
  // one knee down behind cover, weapon ready; crouchAim brings the gun up over the cover
  t[HIP] = 0.52; leg2(t, LHP, LKN, 0.3, ANK - 0.515); t[LAN] = 0; t[RHP] = 0.1; t[RKN] = 1.93; t[RAN] = 1.25; t[LHR] = 0.12; t[RHR] = 0.06; t[LTW] = 0.1; t[RTW] = 0.15;
  t[SPITCH] = 0.32; t[HPITCH] = -0.22; t[SYAW] = -0.1;
  if (an === 'crouch') { t[HYAW] = Math.sin(tm * 0.7 + a.r[1] * 4) * 0.3; t[SPITCH] += Math.sin(tm * 1.5) * 0.012; }
  if (an === 'crouchAim' || an === 'coverPeekLow') { t[SPITCH] = 0.14; t[HIP] = an === 'coverPeekLow' ? 0.6 : 0.56; }
  if (an === 'coverLow') { const sd = ch.coverSide || 1; t[HIP] = 0.5; t[SYAW] = sd * 0.3; t[HYAW] = sd * 0.5; t[SPITCH] = 0.38; }
  if (an === 'blindfire') { t[SPITCH] = 0.45; t[HPITCH] = 0.4; t[HYAW] = -0.2; }
}
// airborne: takeoff push, tuck at the apex, legs reaching down for the landing, flailing on long falls
function airPose(ch, a, t, dt) {
  const vy = a.vy, run = sm(1.5, 4.5, a.spd), k = a.animT, up = sm(0.5, 3.5, vy), down = sm(-1, -5, vy), flail = sm(-9, -16, vy);
  const push = 1 - sm(0.05, 0.22, k);
  const ph = a.ph * TAU, s = Math.sin(ph) >= 0 ? 1 : -1; // stride jump: lead leg from the gait phase
  // tuck
  let lhp = 0.85, lkn = 1.35, rhp = 0.4, rkn = 1.0;
  // stride (running jump)
  const sl = s > 0 ? [0.95, 0.55, -0.35, 1.25] : [-0.35, 1.25, 0.95, 0.55];
  lhp = lerp(lhp, sl[0], run); lkn = lerp(lkn, sl[1], run); rhp = lerp(rhp, sl[2], run); rkn = lerp(rkn, sl[3], run);
  // reaching down to land
  lhp = lerp(lhp, 0.45, down * 0.7); lkn = lerp(lkn, 0.5, down * 0.7); rhp = lerp(rhp, 0.25, down * 0.7); rkn = lerp(rkn, 0.45, down * 0.7);
  // push-off: legs still extending
  lhp = lerp(lhp, 0.1, push); lkn = lerp(lkn, 0.15, push); rhp = lerp(rhp, -0.25, push); rkn = lerp(rkn, 0.3, push);
  t[LHP] = lhp; t[LKN] = lkn; t[RHP] = rhp; t[RKN] = rkn; t[LAN] = 0.45 + push * 0.4; t[RAN] = 0.6 + push * 0.3; t[LHR] = 0.08; t[RHR] = 0.08;
  t[HIP] = 0.95; t[SPITCH] = 0.12 + 0.15 * run - 0.1 * down + 0.08 * up;
  t[LSP] = lerp(1.1, -0.3 * s, run) + 0.4 * up; t[RSP] = lerp(0.7, 0.9 * s, run) + 0.4 * up; t[LSR] = 0.35 + 0.5 * down; t[RSR] = 0.35 + 0.5 * down; t[LEL] = 0.7; t[REL] = 0.7; t[LST] = 0.1; t[RST] = 0.1;
  t[HPITCH] = 0.12 * down - 0.1 * up; t[LFC] = t[RFC] = 0.5;
  if (flail > 0) { const f = G.time * 9; t[LSP] = lerp(t[LSP], 1.5 + Math.sin(f) * 1.2, flail); t[RSP] = lerp(t[RSP], 1.5 + Math.sin(f + 2) * 1.2, flail); t[LSR] = lerp(t[LSR], 1.0, flail); t[RSR] = lerp(t[RSR], 1.0, flail); t[LHP] = lerp(t[LHP], 0.6 + Math.sin(f * 0.8) * 0.5, flail); t[RHP] = lerp(t[RHP], 0.6 - Math.sin(f * 0.8) * 0.5, flail); t[HPITCH] = lerp(t[HPITCH], -0.3, flail); }
}
// a forward roll: rotation about the centre of a tucked ball rolling along the ground (u 0..1)
function rollPose(t, a, u) {
  u = sat(u); const ang = ease(u) * TAU, tuck = Math.sin(Math.PI * sat(u * 1.15)), hc = 0.42;
  t[LHP] = lerp(0.3, 2.0, tuck); t[RHP] = lerp(0.2, 2.0, tuck); t[LKN] = lerp(0.4, 2.35, tuck); t[RKN] = lerp(0.3, 2.35, tuck); t[LAN] = 0.6; t[RAN] = 0.6;
  t[SPITCH] = lerp(0.3, 1.05, tuck); t[HPITCH] = lerp(0.2, 0.6, tuck); t[LSP] = lerp(1.2, 1.4, tuck); t[RSP] = lerp(1.2, 1.4, tuck); t[LEL] = 1.9; t[REL] = 1.9; t[LSR] = 0.25; t[RSR] = 0.25; t[LFC] = t[RFC] = 1.0;
  const Ht = lerp(0.95, 0.5, tuck); t[RPITCH] = ang; t[HIP] = Ht + hc * (Math.cos(ang) - 1); t[PZ] = -hc * Math.sin(ang); t[YOFF] = 0;
}
function seatPose(ch, a, t, dt, an, tm, seated) {
  const dr = an === 'drive', v = a.r[1];
  t[HIP] = dr ? 0.42 : 0.5; t[LHP] = 1.45; t[RHP] = 1.45; t[LKN] = dr ? 1.0 : 1.08; t[RKN] = dr ? 1.0 : 1.12; t[SPITCH] = dr ? -0.12 : 0.05; t[LHR] = 0.07; t[RHR] = 0.07; t[LAN] = -0.05; t[RAN] = dr ? 0.15 : -0.05;
  if (dr) { t[LSP] = 1.05; t[RSP] = 1.05; t[LEL] = 0.6; t[REL] = 0.6; t[LSR] = -0.12; t[RSR] = -0.12; t[LST] = 0; t[RST] = 0; t[LFC] = t[RFC] = 1.2; }
  else if (an === 'tied') { t[LHP] = 1.45; t[RHP] = 1.45; t[LKN] = 1.1; t[RKN] = 1.1; t[LSP] = -0.5; t[RSP] = -0.5; t[LSR] = -0.2; t[RSR] = -0.2; t[LEL] = 0.6; t[REL] = 0.6; t[LST] = 0.6; t[RST] = 0.6; t[HPITCH] = 0.45 + Math.sin(tm) * 0.05; t[SPITCH] = 0.2; t[LFC] = t[RFC] = 1.1; }
  else { t[LSP] = 0.42; t[RSP] = 0.42; t[LEL] = 1.05; t[REL] = 1.05; t[LST] = 0.5; t[RST] = 0.5; t[SPITCH] += Math.sin(tm * 1.5) * 0.01; t[LFC] = t[RFC] = 0.45; if (v > 0.6) { t[LKN] = 1.3; t[RHP] = 1.6; t[RKN] = 1.4; t[RHR] = -0.05; } }
  if (an === 'sitTalk') { t[SPITCH] = 0.14; }
  if (a.sitT < 0.9) { a.sitT += dt; const u = a.sitT / 0.9, b = Math.sin(Math.PI * sat(u)); t[SPITCH] += 0.5 * b; t[HPITCH] -= 0.25 * b; t[LSP] += 0.35 * b; t[RSP] += 0.35 * b; t[LEL] -= 0.4 * b; t[REL] -= 0.4 * b; t[LSR] += 0.2 * b; t[RSR] += 0.2 * b; }
  if (ch._recline > 0) { t[SPITCH] -= ch._recline; t[HPITCH] += ch._recline * 0.75; t[HIP] -= ch._recline * 0.06; }
  // sway from the vehicle's motion (seat frame): lean against acceleration and turns, the head rides it out
  if (seated && ch._seat) {
    const S = ch._seat, sx = S[12], sz = S[14], yaw = Math.atan2(S[8], S[10]), sv = a.sv;
    if (dt > 0 && a.prevSeat === G.frame - 1 && Math.hypot(sx - sv[0], sz - sv[1]) < 3) {
      const vx = (sx - sv[0]) / dt, vz = (sz - sv[1]) / dt, fx = Math.sin(yaw), fz = Math.cos(yaw);
      const vfw = vx * fx + vz * fz, yr = wrapAngle(yaw - sv[2]) / dt;
      const acc = (vfw - sv[3]) / dt; sv[3] += (vfw - sv[3]) * k1(10, dt);
      const lat = clamp(vfw * yr, -14, 14), lon = clamp(acc, -14, 14);
      spring(a.sway, 0, -lon * 0.009, 1.6, 0.5, dt); spring(a.sway, 2, lat * 0.011, 1.4, 0.5, dt);
      a.yrS += (clamp(yr, -2, 2) - a.yrS) * k1(4, dt);
    } else { a.sway[0] = a.sway[1] = a.sway[2] = a.sway[3] = 0; a.sv[3] = 0; }
    sv[0] = sx; sv[1] = sz; sv[2] = yaw;
    const pitch = clamp(a.sway[0], -0.2, 0.2), roll = clamp(a.sway[2], -0.22, 0.22);
    t[SPITCH] += pitch; t[SROLL] += roll; t[HROLL] -= roll * 0.65; t[HPITCH] -= pitch * 0.5;
    if (dr) t[HYAW] = clamp(a.yrS * 0.35, -0.45, 0.45) + noise(tm * 0.3, v) * 0.08;
    else t[HYAW] = Math.sin(tm * 0.31 + v * 9) * 0.45 * sm(-0.2, 0.6, Math.sin(tm * 0.13 + v * 3)) + noise(tm * 0.4, v) * 0.1;
  } else if (!dr) t[HYAW] = Math.sin(tm * 0.4) * 0.4;
  // sliding in: the seat transition from the door
  if (a.enterT < 0.6 && seated) { a.enterT += dt; play(CLIPS.getIn._c, a.enterT, t, 1 - sm(0.4, 0.6, a.enterT), false, true); }
}
function ridePose(ch, a, t, dt) {
  // motorbike: crouched over the bars, leaning with the bike (pose[RROLL] carries the bike's roll when the player sets it)
  const ext = ch.pose[RROLL] !== a.outRR ? ch.pose[RROLL] : a.rideRoll; a.rideRoll = ext;
  const sp = sm(0, 20, a.spd), stop = 1 - sm(0.3, 1.2, a.spd);
  t[HIP] = 0.62; t[LHP] = 1.1; t[RHP] = 1.1; t[LKN] = 1.55; t[RKN] = 1.55; t[LHR] = 0.28; t[RHR] = 0.28; t[LAN] = 0.25; t[RAN] = 0.25;
  t[SPITCH] = 0.45 + 0.25 * sp; t[LSP] = 1.05; t[RSP] = 1.05; t[LEL] = 0.4; t[REL] = 0.4; t[LST] = 0; t[RST] = 0; t[HPITCH] = -0.38 - 0.2 * sp; t[LFC] = t[RFC] = 1.2;
  t[RROLL] = ext; t[SROLL] = -ext * 0.3; t[HROLL] = -ext * 0.5;
  // a foot down at a standstill
  if (stop > 0.01) { t[LHP] = lerp(t[LHP], 0.35, stop); t[LKN] = lerp(t[LKN], 0.25, stop); t[LHR] = lerp(t[LHR], 0.42, stop); t[LAN] = lerp(t[LAN], 0.1, stop); t[SPITCH] = lerp(t[SPITCH], 0.32, stop); t[RROLL] -= 0.06 * stop; }
}

// =====================================================================================================
// feet: gait, stepping, foot IK targets; writes the pelvis channels (legs are solved in output())
// =====================================================================================================
function weaponClass(ch, a) { const w = a.gw0 || 'none'; return WCLASS[w] || null; }
function feet(ch, a, t, dt, S, an, lod, hipX, h) {
  const F = a.F, r = a.rest, yaw = a.YAW, cy = Math.cos(yaw), sy = Math.sin(yaw), fb = a.Y;
  const gq = lod === 0 && dt > 0;
  // (re)attach: plant both feet where the current pose puts them
  if (!a.att) {
    for (let s = 0; s < 2; s++) {
      const f = F[s]; let x, z, fy;
      if (a.fresh) { const sg = s ? -1 : 1, lx = sg * r.w, lz = s ? r.rz : r.lz, ry = yaw + r.yaw; const c2 = Math.cos(ry), s2 = Math.sin(ry); x = a.X + (lx * c2 + lz * s2) * h; z = a.Z + (-lx * s2 + lz * c2) * h; fy = ry + sg * r.toe; }
      else { ankleFK(ch.pose, s, hipX, _a3); toWorld(a, ch.pose, _a3[0], _a3[1], _a3[2], _b3); x = _b3[0]; z = _b3[2]; fy = yaw + ch.pose[PYAW] + (s ? -1 : 1) * ch.pose[s ? RTW : LTW]; }
      plantFoot(f, x, z, fy, fb, gq ? 0 : 1, fb, h); f.psi = 0; f.k = 0; f.epsi = 0;
      plantedAnkle(f, 0, h, _b3); f.ex = _b3[0]; f.ey = _b3[1]; f.ez = _b3[2]; f.eyaw = f.yaw;
    }
    a.att = 1; a.moving = 0; a.stepCd = 0.15;
  }
  // gait parameters
  const v = a.spd, run = a.runW = sm(2.2, 3.3, v) * (1 - 0.7 * a.crouch);
  const styleCad = 1 + 0.15 * S.elderly - 0.1 * S.swagger - 0.06 * S.tired + 0.07 * S.nervous - 0.05 * S.heavy - 0.05 * S.cocky + 0.06 * S.rain + 0.12 * S.injured + 0.2 * a.crouch;
  const latA = Math.abs(Math.sin(Math.atan2(a.vs, a.vf))) * sm(0.3, 1, v), backA = sm(0, -1, a.vf / Math.max(0.3, v)) * sm(0.3, 1, v); a.latA = latA;
  const cad = (lerp(1.3 + 0.45 * v, 2.25 + 0.14 * v, run)) * styleCad * (1 + 0.45 * latA * (1 - run * 0.5) + 0.25 * backA); // steps / s
  const zhs = lerp(0.18 + 0.07 * v, 0.22 + 0.025 * v, run) * (1 - 0.35 * a.crouch) * (1 - 0.25 * S.elderly);
  const step = v / cad, back = lerp(0.64, 0.6, run) * (1 - 0.3 * a.crouch);
  let duty = clamp((zhs + back) / Math.max(0.05, 2 * step), 0.24, 0.66); if (S.injured > 0) duty = Math.min(0.7, duty + 0.04 * S.injured);
  a.cad = cad; a.duty = duty; a.zhs = zhs;
  // hips turn toward the direction of travel when it differs from the facing (strafing), or face away (backpedal)
  const mvA = Math.atan2(a.vs, a.vf), movingNow = v > (a.moving ? 0.16 : 0.38);
  let hipT = 0, bk = a.back;
  if (movingNow) { if (Math.abs(mvA) > (bk ? 1.75 : 2.05)) bk = 1; else if (Math.abs(mvA) < (bk ? 1.6 : 9)) bk = 0; a.back = bk; hipT = bk ? clamp(wrapAngle(mvA - Math.PI), -0.6, 0.6) * 0.5 : clamp(mvA, -1.25, 1.25) * 0.72; }
  a.hipYaw += (hipT - a.hipYaw) * k1(6, dt);
  const hipsYaw = yaw + a.hipYaw;
  // velocity direction (world)
  let vdx = a.vx, vdz = a.vz; const vl = Math.hypot(vdx, vdz); if (vl > 0.05) { vdx /= vl; vdz /= vl; } else { vdx = sy; vdz = cy; }
  // ---- start / stop
  if (movingNow && !a.moving) {
    a.moving = 1;
    // lift the foot that trails the direction of travel
    let best = 0, bd = 1e9; for (let s = 0; s < 2; s++) { if (F[s].st) { best = s; bd = -1e9; break; } const d = (F[s].x - a.X) * vdx + (F[s].z - a.Z) * vdz; if (d < bd) { bd = d; best = s; } }
    a.ph = (best ? 0.5 : 0) + duty; if (!F[best].st) liftFoot(a, F[best], (1 - duty) * 2 / cad);
  } else if (!movingNow && a.moving) {
    a.moving = 0;
    // a foot in the air when we stop: fly on from where it is to the resting stance
    for (let s = 0; s < 2; s++) { const f = F[s]; if (!f.st || f.timed) continue; const rem = clamp((1 - f.s) * f.T + 0.12, 0.18, 0.34); f.gy0 = f.ey - ANK * h; liftFoot(a, f, rem, 1); f.gy0 = f.ay - ANK * h; }
  }
  // ---- phase
  const dph = a.moving ? dt * cad / 2 : 0, ph0 = a.ph; a.ph += dph;
  if (a.moving) ch.phase += dph * TAU; if (ch.phase > 1e4) ch.phase -= TAU * 1000;
  const Tsw = (1 - duty) * 2 / cad, Tst = duty * 2 / cad;
  // ---- per foot
  let swinging = 0;
  for (let s = 0; s < 2; s++) {
    const f = F[s], sg = s ? -1 : 1, off = s ? 0.5 : 0;
    const u0 = ((ph0 - off) % 1 + 1) % 1, u1 = ((a.ph - off) % 1 + 1) % 1;
    if (f.st === 0) {
      f.t += dt;
      if (a.moving && ((u0 < duty && u1 >= duty) || (u1 < u0 && duty > u0))) liftFoot(a, f, Tsw);
    }
    if (f.st === 1) {
      // live swing duration: follows the cadence while moving, shortens on a stop
      f.T = a.moving && !f.timed ? Tsw : Math.min(f.T, 0.42);
      f.s += dt / Math.max(0.12, f.T);
      // landing target
      const tr = Math.max(-0.1, (1 - f.s) * f.T); // negative on the landing frame: the spot stays put
      let tx, tz, tyaw;
      if (a.moving && !f.timed) {
        const yawL = yaw + clamp(a.yr, -5, 5) * tr * 0.8, hy = yawL + a.hipYaw, sc = Math.cos(hy), ss = Math.sin(hy);
        const wid = (0.075 + 0.05 * S.heavy - 0.05 * Math.max(0, S.fem) + 0.02 * S.swagger + 0.03 * S.drunk) * (1 - 0.55 * run) + 0.01;
        const turn = clamp(a.yr, -5, 5) * tr * 0.5, ct = Math.cos(turn), st2 = Math.sin(turn); // chord of the arc
        const px = a.X + (a.vx * ct + a.vz * st2) * tr, pz = a.Z + (-a.vx * st2 + a.vz * ct) * tr;
        const zf = zhs * h * (a.back ? 0.8 : 1);
        tx = px + sc * sg * wid * h + vdx * zf; tz = pz - ss * sg * wid * h + vdz * zf;
        tyaw = hy + sg * (0.1 + 0.08 * S.swagger + 0.08 * S.heavy - 0.06 * Math.max(0, S.fem)) * (1 - run * 0.5);
      } else {
        const ry = yaw + r.yaw, c2 = Math.cos(ry), s2 = Math.sin(ry), lx = sg * r.w, lz = s ? r.rz : r.lz;
        tx = a.X + (lx * c2 + lz * s2) * h; tz = a.Z + (-lx * s2 + lz * c2) * h; tyaw = ry + sg * r.toe;
      }
      f.tx = tx; f.tz = tz; f.tyaw = tyaw;
      if (f.s >= 1) { plantFoot(f, tx, tz, tyaw, fb, gq ? 0 : 1, fb, h); f.psi = f.land; if (a.moving && !f.timed) { const want = off; const err = wrapAngle((a.ph - want) * TAU) / TAU; a.ph -= err * 0.5; } }
      else swinging++;
    }
  }
  // ---- standing: corrective / turning steps (one foot at a time)
  const sig = Math.round(r.w * 50) * 7 + Math.round(r.lz * 30) * 13 + Math.round(r.rz * 30) * 17 + Math.round(r.yaw * 10) * 19;
  if (sig !== a.restSig) { if (a.restSig === a.restSig) a.loose = 1.4; a.restSig = sig; }
  a.loose = Math.max(0, a.loose - dt);
  if (!a.moving && !swinging && dt > 0) {
    a.stepCd -= dt;
    if (a.stepCd <= 0) {
      let best = -1, be = 0;
      for (let s = 0; s < 2; s++) {
        const f = F[s], sg = s ? -1 : 1, ry = yaw + r.yaw, c2 = Math.cos(ry), s2 = Math.sin(ry), lx = sg * r.w, lz = s ? r.rz : r.lz;
        const tx = a.X + (lx * c2 + lz * s2) * h, tz = a.Z + (-lx * s2 + lz * c2) * h;
        const ed = Math.hypot(f.x - tx, f.z - tz) / h, ey = Math.abs(wrapAngle(f.yaw - (ry + sg * r.toe)));
        // how far the leg is twisted / stretched decides urgency
        const e = a.loose > 0 ? Math.max(ed / 0.05, ey / 0.18) : Math.max(ed / 0.16, ey / 0.62);
        if (e > be) { be = e; best = s; }
      }
      if (be > 1) { const f = F[best]; liftFoot(a, f, clamp(0.36 - 0.04 * S.nervous + 0.06 * S.elderly + 0.08 * S.tired, 0.26, 0.5), 1); a.stepCd = 0.04; }
      else a.stepCd = 0.1;
    }
  }
  // ---- a planted foot twisted past what a hip allows pivots on its ball (snap turns)
  for (let s = 0; s < 2; s++) {
    const f = F[s]; if (f.st) continue;
    const sg = s ? -1 : 1, e = wrapAngle(f.yaw - (yaw + a.hipYaw + sg * 0.12)), lim = 0.7;
    if (Math.abs(e) > lim) {
      const ny = f.yaw - Math.sign(e) * (Math.abs(e) - lim), bx = f.x + Math.sin(f.yaw) * BALLZ * h, bz = f.z + Math.cos(f.yaw) * BALLZ * h;
      f.yaw = ny; f.x = bx - Math.sin(ny) * BALLZ * h; f.z = bz - Math.cos(ny) * BALLZ * h; f.pivot = 0.25;
    }
    if (f.pivot > 0) f.pivot -= dt;
  }
  // ---- planted feet out of reach: step now
  for (let s = 0; s < 2; s++) {
    const f = F[s]; if (f.st) continue;
    toLocal(a, t, f.x, f.y, f.z, _a3); hipJoint(t, s ? -1 : 1, hipX, _b3);
    const hd = Math.hypot(_a3[0] - _b3[0], _a3[2] - _b3[2]);
    const o = F[1 - s];
    if (a.moving && f.t > 0.08) { // behind the hip (along the travel) by more than the toe-off distance
      const lc = Math.cos(yaw), ls = Math.sin(yaw), mvx = (vdx * lc - vdz * ls), mvz = (vdx * ls + vdz * lc); // travel direction, root-local
      const behind = -((_a3[0] - _b3[0]) * mvx + (_a3[2] - _b3[2]) * mvz);
      if (behind > back * 1.12 + 0.04 && (!o.st || o.s > 0.6)) { liftFoot(a, f, Tsw); const want = (s ? 0.5 : 0) + duty; const err = wrapAngle((a.ph - want) * TAU) / TAU; a.ph -= err; continue; }
    }
    if (hd > 0.78) { if (!o.st) liftFoot(a, f, a.moving ? Tsw * 0.8 : 0.3, a.moving ? 0 : 1); }
  }
  // ---- pelvis: height, sway, tilt and twist
  const fem = Math.max(0, S.fem), u = a.ph;
  const cyc = Math.cos(TAU * (u - duty / 2)); // + over the left foot's mid-stance
  const loco = a.moving || swinging ? 1 : 0;
  a.locoW += ((a.moving ? 1 : 0) - a.locoW) * k1(a.moving ? 6 : 3.5, dt);
  const lw = a.locoW;
  // standing: weight over the support foot
  let Hst = r.H, pxst = r.px, prst = 0;
  {
    const w = a.ws; pxst += w * 0.034 * (1 + 0.6 * S.heavy); prst = w * 0.04;
  }
  // walking / running
  const Hw = 0.948 - 0.012 * v - 0.02 * S.elderly - 0.015 * S.tired - 0.012 * S.heavy - 0.02 * S.rain - 0.025 * S.injured + 0.005 * S.athletic;
  const Hr = 0.93 - 0.008 * v - 0.025 * Math.cos(TAU * 2 * (u - duty / 2)) * (1 + 0.4 * S.athletic) - 0.01 * S.heavy;
  let Hl = lerp(Hw, Hr, run) - a.crouch * 0.27 - 0.03 * latA - 0.015 * backA;
  if (S.swagger > 0 && run < 0.5) Hl -= 0.01 * S.swagger * Math.abs(Math.cos(TAU * (u - duty / 2)));
  const swayA = lerp(0.024 + 0.012 * fem + 0.02 * S.heavy + 0.012 * S.swagger + 0.02 * S.drunk + 0.02 * S.injured, 0.008, run) * (1 - 0.6 * a.crouch);
  const pxl = swayA * cyc, prl = lerp(0.045 + 0.04 * fem + 0.02 * S.heavy + 0.02 * S.swagger, 0.02, run) * cyc;
  const pyl = -lerp(0.06 + 0.05 * fem + 0.03 * S.swagger, 0.12, run) * Math.cos(TAU * u);
  // a limp: the bad leg's stance is short and the pelvis drops onto it
  let limp = 0; if (S.injured > 0.05 && a.moving) { const bad = S.injSide > 0 ? 1 : 0, ub = ((u - (bad ? 0.5 : 0)) % 1 + 1) % 1; limp = S.injured * Math.sin(Math.PI * sat(ub / Math.max(0.1, duty))) * (ub < duty ? 1 : 0); }
  t[HIP] = lerp(Hst, Hl, lw) - 0.05 * limp; t[PX] = lerp(pxst, pxl, lw) - (S.injSide > 0 ? -1 : 1) * 0.02 * limp; t[PROLL] = lerp(prst, prl, lw) + (S.injSide > 0 ? 1 : -1) * 0.06 * limp; t[PYAW] = pyl * lw + a.hipYaw; t[PZ] = r.pz;
  t[SPITCH] += 0.06 * limp; t[SROLL] += (S.injSide > 0 ? -1 : 1) * 0.08 * limp;
  // feet in stance roll heel-to-toe; swing feet fly
  for (let s = 0; s < 2; s++) {
    const f = F[s], sg = s ? -1 : 1, rh = s ? r.rhs : r.lhs;
    if (f.st === 0) {
      const ts = a.moving ? f.t / Math.max(0.1, Tst) : 9;
      let psi = f.land * (1 - sm(0, 0.22, f.t / Math.max(0.1, Tst)));
      if (a.moving) psi += lerp(0.75, 1.0, run) * Math.pow(sm(0.45, 1.0, ts), 1.4);
      // the unloaded foot at rest lifts its heel (contrapposto)
      const free = (1 - lw) * Math.max(0, -sg * a.ws) * 0.22 + rh * (1 - lw) + (f.pivot > 0 ? 0.18 : 0);
      psi += free;
      f.psi += (psi - f.psi) * k1(a.moving ? 40 : 10, dt);
      plantedAnkle(f, f.psi, h, _b3); f.ex = _b3[0]; f.ey = _b3[1]; f.ez = _b3[2]; f.eyaw = f.yaw; f.epsi = f.psi + f.sl;
    } else {
      const sw = sat(f.s), runL = f.timed ? 0 : run;
      // horizontal: ease in world space (the foot trails, then whips through)
      const eh = lerp(sw * sw * sw * (sw * (sw * 6 - 15) + 10), sw * sw * (3 - 2 * sw), runL); // world space: the foot trails, whips through and paws back onto the spot
      // landing ankle with the heel-strike angle
      const landPsi = f.timed ? 0 : lerp(-0.22, a.back ? 0.35 : -0.02, runL) + (a.back ? 0.5 : 0) * (1 - runL);
      f.land = landPsi;
      const tyG = gq ? ground(f.tx, f.tz, fb) : fb;
      const fy0 = f.ty === f.ty && Math.abs(f.ty - tyG) < 0.5 ? f.ty : tyG; f.ty = fy0 + (tyG - fy0) * k1(20, dt);
      const tmp = _tmpF; tmp.x = f.tx; tmp.y = f.ty; tmp.z = f.tz; tmp.yaw = f.tyaw; tmp.sl = 0; plantedAnkle(tmp, landPsi, h, _a3);
      const gy0 = f.gy0, gy1 = f.ty, dG = gy1 - gy0; // ground under the lift-off and landing points
      const eg = dG > 0 ? sm(0.05, 0.55, sw) : sm(0.45, 0.95, sw);
      const ank0 = f.ay - gy0, ank1 = _a3[1] - gy1; // ankle heights above the ground (heel raised at lift-off)
      const liftA = (f.timed ? 0.045 : lerp(0.045 + 0.012 * v, 0.13 + 0.055 * v, runL)) * (1 - 0.55 * S.elderly - 0.3 * S.tired + 0.2 * S.athletic + 0.3 * a.crouch) * h;
      const bump = Math.pow(Math.sin(Math.PI * Math.pow(sw, lerp(1, 0.62, runL))), lerp(0.6, 1, runL));
      const lift = Math.max(liftA, Math.abs(dG) + 0.05 * h) * bump;
      const ey = gy0 + dG * eg + lerp(ank0, ank1, sm(0.0, lerp(0.55, 0.9, runL), sw)) + lift;
      f.ex = lerp(f.ax, _a3[0], eh); f.ez = lerp(f.az, _a3[2], eh); f.ey = ey;
      f.eyaw = f.ayaw + wrapAngle(f.tyaw - f.ayaw) * eh;
      f.epsi = lerp(f.apsi, landPsi, sm(lerp(0.02, 0.2, runL), lerp(0.55, 0.9, runL), sw)) - (f.timed ? 0.12 : lerp(0.3, -0.2, runL)) * Math.sin(Math.PI * sw);
      // keep the foot out of the ground
      const gy = gq ? ground(f.ex, f.ez, fb) : fb;
      if (f.ey < gy + ANK * h * 0.9) f.ey = gy + ANK * h * 0.9;
    }
  }
  // remember for output()
  a.hipsYaw = hipsYaw; void loco; void bk;
}
const _tmpF = { x: 0, y: 0, z: 0, yaw: 0, sl: 0 };
// is this planted foot, rolled by q, behind the hip (_b3) and out of the leg's reach?
function farFoot(a, p, f, q, h) { plantedAnkle(f, q, h, _c3); toLocal(a, p, _c3[0], _c3[1], _c3[2], _a3); const dz = _a3[2] - _b3[2]; return dz < 0 ? Math.hypot(_a3[0] - _b3[0], _a3[1] - _b3[1], dz) - LEG * 0.993 : -1; } // > 0: out of reach
function liftFoot(a, f, T, timed = 0) { const air = f.st === 1; f.gy0 = f.y; f.st = 1; f.s = 0; f.T = T; f.timed = timed; f.ax = f.ex || f.x; f.ay = f.ey || f.y; f.az = f.ez || f.z; f.ayaw = air ? f.eyaw : f.yaw; f.apsi = f.epsi; f.ty = NaN; }

// =====================================================================================================
// upper-body layers
// =====================================================================================================
function layers(ch, a, t, dt, S, an, T, lod) {
  const v = a.r[1], mode1 = !!a.att;
  const lw = mode1 ? a.locoW : 0, run = a.runW, sp = a.spd;
  const upright = !DETACHED[an];
  // ---- locomotion upper body: counter-rotation, arm swing, lean
  if (mode1 && lw < 0.002) { // standing: settle the lean springs, the head leads turns on the spot
    a.lean[0] *= 0.9; a.lean[1] *= 0.9; a.lean[2] *= 0.9; a.lean[3] *= 0.9;
    t[SYAW] -= t[PYAW]; t[SROLL] -= t[PROLL] * 0.8; t[SPITCH] += 0.12 * S.elderly + 0.06 * S.tired;
    if (a.yr !== 0) { t[HYAW] += clamp(a.yr * 0.2, -0.45, 0.45); t[SYAW] += clamp(a.yr * 0.06, -0.15, 0.15); }
  } else if (mode1) {
    const u = a.ph, c = Math.cos(TAU * u), ca = Math.cos(TAU * (u - 0.05)), fem = Math.max(0, S.fem), sprint = sm(5.6, 7.2, sp);
    const shA = lerp(0.07 + 0.08 * S.swagger + 0.03 * S.heavy - 0.03 * fem + 0.04 * S.cocky, 0.14 + 0.04 * sprint, run) * lw;
    t[SYAW] += shA * c - t[PYAW]; // shoulders stay on the facing while the hips swing / turn
    t[SROLL] += -t[PROLL] * 0.8;
    // arm swing with follow-through (springs below)
    const As = lerp(0.16 + 0.12 * sp + 0.12 * S.swagger + 0.06 * S.athletic - 0.12 * S.elderly - 0.08 * S.tired - 0.05 * S.nervous - 0.04 * fem - 0.1 * S.rain, 0.78 + 0.3 * sprint + 0.1 * S.athletic, run) * (1 - 0.5 * a.crouch);
    const e0 = lerp(0.22 + 0.04 * sp + 0.15 * S.nervous + 0.1 * fem + 0.35 * S.rain, 1.15 + 0.05 * sprint, run), e1 = lerp(0.32, 0.75, run);
    const off0 = lerp(-0.02, -0.17, run) + 0.12 * S.rain + 0.06 * S.nervous;
    const lspT = -As * ca + off0, rspT = As * ca + off0;
    const srT = lerp(0.1 + 0.12 * S.heavy + 0.08 * S.swagger - 0.04 * fem - 0.04 * S.rain, 0.12, run), stT = lerp(0.3 + 0.1 * fem, 0.55, run);
    t[LSP] = lerp(t[LSP], lspT, lw); t[RSP] = lerp(t[RSP], rspT, lw);
    t[LEL] = lerp(t[LEL], e0 + e1 * (0.5 - 0.5 * ca), lw); t[REL] = lerp(t[REL], e0 + e1 * (0.5 + 0.5 * ca), lw);
    t[LSR] = lerp(t[LSR], srT, lw); t[RSR] = lerp(t[RSR], srT, lw); t[LST] = lerp(t[LST], stT, lw); t[RST] = lerp(t[RST], stT, lw);
    t[LFC] = lerp(t[LFC], lerp(0.35, 1.05 + 0.2 * sprint, run), lw); t[RFC] = lerp(t[RFC], lerp(0.35, 1.05 + 0.2 * sprint, run), lw);
    // posture
    const lean = lerp(0.035 + 0.012 * sp, 0.1 + 0.03 * sp + 0.05 * sprint, run) + 0.2 * S.elderly + 0.1 * S.tired + 0.2 * S.rain + 0.1 * S.nervous - 0.06 * S.cocky - 0.03 * S.swagger + 0.05 * S.heavy + 0.12 * a.crouch;
    t[SPITCH] += lean * lw + (0.12 * S.elderly + 0.06 * S.tired) * (1 - lw);
    t[LSH] += 0.6 * S.rain + 0.3 * S.nervous; t[RSH] += 0.6 * S.rain + 0.3 * S.nervous; t[LSF] += 0.3 * S.rain + 0.2 * S.tired; t[RSF] += 0.3 * S.rain + 0.2 * S.tired;
    t[HPITCH] += 0.25 * S.rain + 0.14 * S.tired - 0.08 * S.cocky + 0.06 * S.elderly;
    // panic: arms thrown about, glancing back
    const pan = Math.max(S.panic, ch.expr === 'fear' && run > 0.5 && an !== 'aim' && an !== 'strafe' ? 0.8 : 0) * lw;
    if (pan > 0.01) { play(GESTURES.panic._c, (T * 1.25) % 1.2, t, pan * 0.8, a.r[2] > 0.5, false); t[HYAW] += pan * 1.0 * sm(0.6, 0.95, Math.sin(T * 0.8 + v * 6)); }
    // drunk: weaving
    if (S.drunk > 0) { t[SROLL] += S.drunk * 0.12 * Math.sin(T * 0.9); t[RROLL] += S.drunk * 0.05 * Math.sin(T * 0.7 + 1); t[HROLL] += S.drunk * 0.1 * Math.sin(T * 1.1); t[PX] += S.drunk * 0.03 * Math.sin(T * 0.8) * (1 - lw); }
    // leaning into turns and accelerations (springs: they overshoot on a stop)
    const latA = clamp(a.spd * a.yr * (a.back ? -1 : 1), -12, 12) * (1 - a.crouch * 0.5);
    const fwdA = clamp(a.af, -14, 14);
    const Lp = spring(a.lean, 0, clamp(fwdA * 0.011, -0.09, 0.15) + clamp(run * sp * 0.012, 0, 0.08), 2.0, 0.45, dt);
    const Lr = spring(a.lean, 2, clamp(-latA * 0.024, -0.3, 0.3), 2.4, 0.6, dt);
    t[RPITCH] += Lp * 0.35; t[SPITCH] += Lp * 0.65; t[RROLL] += Lr * lw; t[SROLL] += Lr * 0.25 * lw;
    // head: steady gaze while the body bobs and swings, looking into turns
    t[HYAW] += -shA * c * 0.85 + clamp(a.yr * 0.12, -0.35, 0.35) * lw;
    t[HROLL] += -(t[PROLL] + t[SROLL] + t[RROLL]) * 0.55;
    t[HPITCH] -= (Lp + lean * lw) * 0.5 * lw;
    t[HYAW] += clamp(a.yr * 0.2, -0.45, 0.45) * (1 - lw); t[SYAW] += clamp(a.yr * 0.06, -0.15, 0.15) * (1 - lw);
  } else { a.lean[0] *= 0.9; a.lean[2] *= 0.9; }
  // arms follow through (spring on the loose arms before the overriding layers)
  if (mode1 && lod === 0 && dt > 0 && !a.fresh) { for (let i = 0; i < 4; i++) { const ci = LOOSE[i]; t[ci] = spring(a.arm, i * 2, t[ci], lerp(3.2, 3.8, run), 0.55, dt); } }
  else for (let i = 0; i < 4; i++) { const ci = LOOSE[i]; a.arm[i * 2] = t[ci]; a.arm[i * 2 + 1] = 0; }
  // ---- idle behaviour (standing still in an idle-like anim)
  const idleW = mode1 ? (1 - lw) * (IDLEISH[an] ? 1 : 0) : 0;
  idleLayer(ch, a, t, dt, S, an, T, idleW, lod);
  // ---- weapons
  weaponLayer(ch, a, t, dt, S, an, T, lw);
  // ---- melee / throw
  meleeLayer(ch, a, t, dt, S, an);
  // ---- gestures
  gestureLayer(ch, a, t, dt, S, an, T);
  // ---- getting in / out of cars
  if (a.exitT < 0.7) { a.exitT += dt; play(CLIPS.getOut._c, a.exitT, t, 1 - sm(0.5, 0.7, a.exitT) - sm(1.2, 2.2, a.spd), !!a.exitM, false); if (mode1) t[HIP] += (-0.3 * (1 - sm(0, 0.6, a.exitT))) * (1 - sm(1.2, 2.2, a.spd)); }
  if (ch.isPlayer && G.player && G.player.state === 'entering' && G.player.enterV) { const P = G.player; P.enterV.doorPos(P.enterSide, _dp); const d = Math.hypot(_dp.x - P.x, _dp.z - P.z); const w = 1 - sm(0.6, 1.6, d); play(CLIPS.doorReach._c, 0.3 + 0.2 * w, t, w, P.enterSide < 0, false); }
  if (a.standT < 0.8) { a.standT += dt; const u = a.standT / 0.8, b = Math.sin(Math.PI * sat(u)) * (1 - sm(1, 2, a.spd)); t[SPITCH] += 0.55 * b; t[HPITCH] -= 0.3 * b; t[RPITCH] += 0.1 * b; t[LSP] += 0.4 * b; t[RSP] += 0.4 * b; t[LEL] -= 0.3 * b; t[REL] -= 0.3 * b; }
  if (a.coverT < 0.5) { a.coverT += dt; const b = Math.sin(Math.PI * sat(a.coverT / 0.5)) * Math.exp(-a.coverT * 4) * a.coverK; t[SPITCH] += 0.3 * b; t[HPITCH] += 0.15 * b; t[LSP] += 0.6 * b; t[LEL] -= 0.4 * b; t[LSR] += 0.2 * b; t[HIP] -= 0.04 * b; }
  // ---- landing absorb
  if (a.land > 0) {
    a.land += dt; const k = a.landK, D = 0.32 + 0.3 * k, u = a.land / D, env = Math.sin(Math.PI * sat(u)) * (u < 0.25 ? sm(0, 0.25, u) * 1.5 : 1);
    const rl = 1 - 0.5 * sm(2, 4, a.spd); // running landings roll through rather than sink
    t[HIP] -= (0.04 + 0.18 * k) * env * rl; t[SPITCH] += (0.12 + 0.3 * k) * env * rl; t[HPITCH] -= 0.15 * k * env; t[LSP] += 0.5 * k * env; t[RSP] += 0.5 * k * env; t[LSR] += 0.3 * env * k; t[RSR] += 0.3 * env * k; t[LEL] += 0.3 * env; t[REL] += 0.3 * env;
    if (a.land > D) a.land = 0;
  }
  // ---- hit reactions (additive, by direction)
  hitLayer(ch, a, t, dt, an);
  // ---- breathing, exertion, life
  if (an !== 'dead' && an !== 'ragdoll' && lod === 0) {
    a.exert = clamp(a.exert + dt * (sp > 5 ? 0.12 : sp > 3 ? 0.05 : -0.06), 0, 1);
    const rate = 0.23 + 0.35 * a.exert + 0.12 * S.nervous, depth = 0.4 + 1.2 * a.exert + 0.3 * S.nervous; a.breath += dt * TAU * rate;
    const b = Math.sin(a.breath), bw = 1 - lw * 0.6;
    t[SPITCH] -= 0.012 * b * depth * bw; t[LSH] += 0.08 * (b * 0.5 + 0.5) * depth * bw; t[RSH] += 0.08 * (b * 0.5 + 0.5) * depth * bw; t[HPITCH] += 0.008 * b * depth * bw;
    if (a.exert > 0.3 && lw < 0.5) { t[SPITCH] += 0.12 * a.exert; t[HPITCH] -= 0.04 * a.exert; }
    if (lod === 0) { const n1 = noise(T * 0.6, v), n2 = noise(T * 0.45 + 9, v), n3 = noise(T * 0.8 + 3, v); t[SPITCH] += 0.008 * n1; t[SYAW] += 0.012 * n2; t[HYAW] += 0.02 * n3; t[HPITCH] += 0.012 * n1; t[LSP] += 0.012 * n2 * (1 - lw); t[RSP] += 0.012 * n3 * (1 - lw); t[HROLL] += 0.01 * n2; if (S.elderly > 0.3) { t[RWR] += 0.02 * Math.sin(T * 31) * S.elderly; t[HYAW] += 0.008 * Math.sin(T * 27) * S.elderly; } }
  }
  // ---- look-at
  if (lod === 0 || ch.lookAt) lookLayer(ch, a, t, dt, an, T);
}
const _dp = { x: 0, z: 0 };

// ---- idle: resting poses, weight shifts, fidgets, glances
function idleLayer(ch, a, t, dt, S, an, T, w, lod) {
  // weight shift: from foot to foot every few seconds (also used when not idle, smoothed out)
  a.wsT -= dt * S.energy; if (a.wsT <= 0) { a.wsSide = -a.wsSide; a.wsT = (4 + a.r[3] * 6) * (0.6 + Math.random() * 0.8); }
  const wsT = an === 'idle' || an === 'talk' || an === 'phone' || an === 'smoke' || an === 'wait' || an === 'argue' ? a.wsSide * w : 0;
  a.ws += (wsT - a.ws) * k1(1.6, dt);
  if (w < 0.01) { a.eyeLead = 0; if (a.prop) { if (ch.weapon === 'phone') ch.weapon = 'none'; a.prop = 0; } return; }
  // resting pose (long period, per character)
  a.modeT -= dt;
  if (!a.mode || a.modeT <= 0) {
    const pref = S.idle, r = Math.random();
    let m = 'relaxed';
    if (pref && Math.random() < 0.7) m = pref;
    else if (S.elderly > 0.4) m = r < 0.55 ? 'behind' : r < 0.75 ? 'relaxed' : 'pockets';
    else if (S.cocky > 0.4 || S.swagger > 0.5) m = r < 0.4 ? 'arms' : r < 0.75 ? 'pockets' : 'relaxed';
    else if (S.rain > 0.4) m = r < 0.6 ? 'pockets' : 'arms';
    else if (ch.isPlayer) m = r < 0.55 ? 'relaxed' : r < 0.8 ? 'pockets' : 'arms';
    else if (ch.look.duty) m = r < 0.4 ? 'hips' : r < 0.6 ? 'behind' : r < 0.8 ? 'arms' : 'relaxed';
    else m = r < 0.38 ? 'relaxed' : r < 0.58 ? 'pockets' : r < 0.72 ? 'arms' : r < 0.82 ? 'hips' : r < 0.9 ? 'behind' : 'phone';
    if (a.fresh || !a.mode) { const k = a.r[4]; m = pref || (k > 0.84 ? 'arms' : k > 0.72 ? 'hips' : k > 0.56 ? 'pockets' : k > 0.5 ? 'phone' : 'relaxed'); }
    if (m === 'phone' && (ch.isPlayer || (ch.weapon !== 'none' && ch.weapon !== 'phone'))) m = 'relaxed';
    a.mode = m; a.modeT = (16 + Math.random() * 40) * (a.fresh ? 0.3 + a.r[5] : 1);
  }
  const armed = ch.weapon !== 'none' && ch.weapon !== 'phone';
  const busy = ch.gest || a.gw > 0.05 || armed || an !== 'idle' && an !== 'wait';
  const m = busy ? 'relaxed' : a.mode;
  const P = m === 'phone' ? PA.phoneLook : m === 'hips' ? (a.r[2] > 0.5 ? PA.hips : PA.hipL) : PA[m === 'arms' ? 'crossed' : m] || PA.relaxed;
  // smooth the resting pose of the arms
  if (!a.idleArm) { a.idleArm = new Float32Array(NPOSE); a.idleArm.set(t); pose(a.idleArm, P); }
  const ia = a.idleArm, kk = k1(2.6, dt);
  for (let j = 0; j < IDLE_CH.length; j++) { const ci = IDLE_CH[j], pv = P[ci], tv = pv === pv ? pv : t[ci]; ia[ci] += (tv - ia[ci]) * kk; t[ci] = lerp(t[ci], ia[ci], w); }
  // the phone as a prop while checking it
  const wantProp = m === 'phone' && w > 0.5 && !ch.isPlayer && (ch.weapon === 'none' || ch.weapon === 'phone');
  if (wantProp && ch.weapon === 'none') { ch.weapon = 'phone'; a.prop = 1; } else if (!wantProp && a.prop) { if (ch.weapon === 'phone' && !a.gestProp) ch.weapon = 'none'; a.prop = 0; }
  if (m === 'phone') { t[HPITCH] += 0.06 * Math.sin(T * 0.5); t[LFC] += 0.2 * Math.max(0, Math.sin(T * 7) * Math.sin(T * 1.3)); }
  // posture by style
  t[SPITCH] += (0.15 * S.elderly + 0.08 * S.tired - 0.05 * S.cocky + 0.04 * S.nervous) * w; t[HPITCH] += (0.12 * S.tired - 0.08 * S.cocky + 0.05 * S.elderly) * w;
  t[LSH] += (0.25 * S.nervous + 0.35 * S.rain) * w; t[RSH] += (0.25 * S.nervous + 0.35 * S.rain) * w; t[LSF] += 0.3 * S.tired * w; t[RSF] += 0.3 * S.tired * w;
  if (S.cocky > 0) { t[SPITCH] -= 0.04 * S.cocky * w; t[LSF] -= 0.2 * S.cocky * w; t[RSF] -= 0.2 * S.cocky * w; }
  if (lod > 0) return;
  // glances: the eyes lead, the head follows
  a.lookT -= dt * S.energy * (1 + 1.5 * S.nervous);
  if (a.lookT <= 0) {
    const big = Math.random() < 0.18 + 0.2 * S.nervous;
    a.lkY = clamp((Math.random() - 0.5) * (big ? 2.0 : 0.9), -1.1, 1.1); a.lkP = (Math.random() - 0.45) * 0.25;
    if (Math.random() < 0.3) { a.lkY *= 0.2; a.lkP = 0; }
    a.lookT = (big ? 1.2 : 2.2) + Math.random() * (5 - 3 * S.nervous); a.gaze = 0.18;
  }
  a.gaze -= dt;
  const kh = k1(a.gaze > 0 ? 2 : 5, dt); a.hY += (a.lkY - a.hY) * kh; a.hP += (a.lkP - a.hP) * kh;
  if (!ch.lookAt) { t[HYAW] += a.hY * w * (1 - (ch.talk > 0.1 ? 0.6 : 0)); t[HPITCH] += a.hP * w; if (Math.abs(a.hY) > 0.7) t[SYAW] += (a.hY - Math.sign(a.hY) * 0.7) * 0.35 * w; a.eyeLead = clamp((a.lkY - a.hY) * 0.8, -0.35, 0.35); }
  // fidgets
  if (lod < 2) {
    if (!a.fid) { a.fidN -= dt * S.energy * (1 + S.nervous); if (a.fidN <= 0 && !busy && m !== 'phone') { const keys = Object.keys(FIDGETS); let k = keys[Math.floor(Math.random() * keys.length)]; if (m === 'arms' || m === 'pockets' || m === 'behind') k = Math.random() < 0.5 ? 'stretchNeck' : Math.random() < 0.5 ? 'lookBehind' : 'shrugShoulders'; a.fid = k; a.fidT = 0; a.fidM = FIDGETS[k].mir && Math.random() < 0.5 ? 1 : 0; } }
    if (a.fid) { const C = FIDGETS[a.fid]._c; a.fidT += dt; if (a.fidT >= C.d || busy) { a.fid = ''; a.fidN = (5 + Math.random() * 10) * (1.2 - 0.5 * S.nervous); } else play(C, a.fidT, t, w, a.fidM, false); }
  }
}

// ---- weapons: aim, ready, recoil, reload, draw / holster, pump; drives the support hand (ch._ikWant / ch._grip)
function weaponLayer(ch, a, t, dt, S, an, T, lw) {
  // the gameplay weapon (not our own props)
  let gw = ch.weapon || 'none'; if (gw === 'phone' && (a.prop || a.gestProp)) gw = 'none';
  if (gw !== a.gw0) { const wasNone = !a.gw0 || a.gw0 === 'none' || a.gw0 === 'phone'; const W2 = WCLASS[gw]; if (!a.fresh && an !== 'dead') { a.drawT = 0; a.drawC = gw === 'none' || gw === 'phone' || gw === 'bag' ? (wasNone ? null : CLIPS.holster._c) : W2 && W2.dr ? CLIPS[W2.dr]._c : null; } a.gw0 = gw; }
  const wd = WCLASS[gw]; let ik = 0;
  const aiming = (!!AIMING[an] || an === 'blindfire') && wd && (wd.hold === 'pistol' || wd.hold === 'long');
  if (aiming || ch.recoil > a.lastRec + 0.01) a.alertT = 0; else a.alertT += dt;
  a.aimW += ((aiming ? 1 : 0) - a.aimW) * k1(aiming ? 16 : 7, dt);
  const ap = clamp(ch.aimPitch || 0, -1, 1);
  const g = a.grip; let gripOn = 0;
  if (wd && (wd.hold === 'pistol' || wd.hold === 'long')) {
    const long = wd.hold === 'long', alert = 1 - sm(3, 6, a.alertT), sprinting = an === 'sprint' || a.spd > 5.6;
    // carry pose when not aiming
    const ready = long ? PA.lowReady : alert > 0.5 ? PA.pistolReady : PA.pistolDown, rw = 1 - a.aimW;
    if (long || alert > 0.5) pose(t, ready, rw, LARM);
    pose(t, ready, rw * (long ? 1 : 0.9), RARM);
    if (!long && alert <= 0.5 && lw > 0.1) t[RSP] += 0.15 * Math.cos(TAU * (a.ph - 0.05)) * lw;
    if (long && sprinting) { t[RSP] += 0.15; t[LSP] -= 0.1; }
    // aim
    if (a.aimW > 0.01) {
      const oneH = !long && S.oneHand >= 0.5, w = a.aimW, rk = a.rec[0];
      const R = WCLASS[gw].rec;
      if (long) {
        set(t, RSP, 0.12 + ap * 0.95, w); set(t, REL, 1.88 - ap * 0.15, w); set(t, RWR, -0.42 + ap * 0.1, w); set(t, RSR, 0.16, w); set(t, RST, 0.2, w);
        set(t, LSP, 1.05 + ap * 0.9, w); set(t, LEL, 0.62, w); set(t, LSR, -0.6, w); set(t, LST, 0.0, w);
        t[SYAW] += (-0.42 - t[PYAW] * 0) * w; t[HYAW] += 0.38 * w; t[HROLL] -= 0.12 * w; t[RSF] += 0.25 * w; t[RSH] += 0.15 * w; t[LSF] += 0.2 * w;
      } else if (oneH) {
        set(t, RSP, 1.52 + ap, w); set(t, REL, 0.05, w); set(t, RSR, -0.12, w); set(t, RST, 0.3, w); set(t, RWR, 0, w); t[RSF] += 0.6 * w;
        set(t, LSP, 0.05, w); set(t, LEL, 0.35, w); set(t, LSR, 0.1, w); t[SYAW] -= 0.45 * w; t[HYAW] += 0.42 * w; t[HROLL] += 0.05 * w;
      } else {
        set(t, RSP, 1.48 + ap, w); set(t, REL, 0.1, w); set(t, RSR, -0.18, w); set(t, RST, 0.25, w); set(t, RWR, 0, w);
        set(t, LSP, 1.38 + ap, w); set(t, LEL, 0.55, w); set(t, LSR, -0.62, w); set(t, LST, 0.2, w); t[SYAW] -= 0.14 * w; t[HYAW] += 0.12 * w; t[RSF] += 0.3 * w; t[LSF] += 0.3 * w;
      }
      if (an === 'blindfire') { set(t, RSP, 2.35, w); set(t, REL, 0.35, w); set(t, RSR, 0.1, w); set(t, RWR, -0.9, w); set(t, LSP, long ? 2.1 : 0.4, w); set(t, LEL, long ? 0.6 : 1.4, w); }
      // the torso carries part of the pitch, the head looks along the sights
      t[SPITCH] = lerp(t[SPITCH], 0.08 - ap * 0.28, w); t[HPITCH] = lerp(t[HPITCH], -ap * 0.5 + 0.02, w);
      t[LFC] = lerp(t[LFC], 1.0, w); t[RFC] = lerp(t[RFC], 1.2, w);
      if (an === 'blindfire') { t[HPITCH] = 0.5; t[HYAW] = -0.3; t[SPITCH] += 0.15 * w; } // head down behind the cover
      // recoil kick
      t[RSP] += rk * R[0]; t[REL] += rk * R[1]; t[RWR] -= rk * R[2]; t[SPITCH] -= rk * R[3]; t[HPITCH] -= rk * R[3] * 0.6; t[SYAW] += rk * R[4] * (a.shots & 1 ? 1 : -1);
      if (long) { t[LSP] += rk * R[0] * 0.8; t[RSF] -= rk * 0.4; t[LSF] -= rk * 0.3; t[PZ] -= rk * R[3] * 0.2; }
      ik = oneH ? 0 : 1;
    } else ik = long || (alert > 0.5) ? 1 : 0;
    // recoil spring
    const R = WCLASS[gw].rec, rf = Math.max(2.5, 2.2 / (R[5] * 6));
    if (ch.recoil > a.lastRec + 0.01) { a.shots++; a.rec[1] += (wd.auto ? 0.9 : 1.6) * TAU * rf * (0.85 + Math.random() * 0.3); if (wd.pump) a.pumpT = 0; }
    spring(a.rec, 0, 0, rf, 0.45, dt);
    // shotgun pump
    if (wd.pump && a.pumpT < 0.7) { a.pumpT += dt; const u = sat((a.pumpT - 0.18) / 0.4), k = Math.sin(Math.PI * u); g[0] = 0; g[1] = -0.34 + 0.1 * k; g[2] = 0.012; gripOn = u > 0 && u < 1 ? 1 : 0; t[SPITCH] -= 0.02 * k; }
    // reload
    const rl = ch.reload !== undefined ? ch.reload : an === 'reload' ? clamp(ch.actionT / (ch.actionLen || RELOAD_TIME[gw] || 1.5), 0, 1) : ch.isPlayer && G.combat && G.combat.reloadT > 0 ? 1 - G.combat.reloadT / (RELOAD_TIME[gw] || 1.5) : -1;
    if (rl >= 0 && rl <= 1 && wd.rl) {
      const C = CLIPS[wd.rl]._c, xs = a.xs; xs[0] = ik; xs[1] = g[0]; xs[2] = g[1]; xs[3] = g[2];
      const env = sm(0, 0.06, rl) * (1 - sm(0.94, 1, rl));
      play(C, rl, t, 1, false, false, xs); ik = xs[0]; g[0] = xs[1]; g[1] = xs[2]; g[2] = xs[3]; gripOn = 1; void env;
    }
  } else if (wd && wd.hold === 'melee' && gw === 'bat') {
    // bat over the shoulder at rest, both hands when fighting
    const fight = an === 'punch' || an === 'guard' ? 1 : 0;
    set(t, RSP, fight ? 0.85 : 0.55, 1); set(t, RSR, fight ? 0.1 : 0.32, 1); set(t, REL, fight ? 1.4 : 2.05, 1); set(t, RST, fight ? 0.55 : 0.2, 1); set(t, RFC, 1.3, 1);
    if (fight) { set(t, LSP, 0.75, 1); set(t, LEL, 1.3, 1); ik = 1; g[0] = 0; g[1] = -0.1; g[2] = 0; gripOn = 1; }
  } else if (wd && gw === 'knife') { if (an === 'punch' || an === 'guard') { set(t, RSP, 0.75, 1); set(t, REL, 1.5, 1); set(t, RST, 0.4, 1); set(t, LSP, 0.8, 1); set(t, LEL, 1.6, 1); set(t, LFC, 0.8, 1); } t[RFC] = 1.4; }
  else if (wd && gw === 'grenade') { t[RFC] = 1.3; t[REL] += 0.3; }
  // draw / holster
  if (a.drawC && a.drawT < a.drawC.d) { a.drawT += dt; const xs = a.xs; xs[0] = ik; xs[1] = g[0]; xs[2] = g[1]; xs[3] = g[2]; play(a.drawC, a.drawT, t, 1 - (a.aimW > 0.9 ? sm(0.2, 0.35, a.drawT) : 0), false, false, xs); ik = xs[0]; }
  if (!(ik === ik)) ik = 0; if (!(g[0] === g[0] && g[1] === g[1] && g[2] === g[2])) { g[0] = 0; g[1] = -0.2; g[2] = 0; gripOn = 0; }
  a.ikWant = ik; ch._ikWant = ik; ch._grip = gripOn ? g : null;
}
function set(t, i, v, w) { t[i] += (v - t[i]) * w; }

// ---- melee: punch combos, kicks, bat / knife swings, the grenade throw
const COMBO = ['jab', 'cross', 'hook', 'uppercut'];
function meleeLayer(ch, a, t, dt, S, an) {
  if (an === 'punch' || an === 'kick' || an === 'throw') {
    const fresh = a.mClip === null || ch.actionT < a.lastAct - 1e-4 || a.anim2 !== an;
    if (fresh) {
      const gw = a.gw0, wd = WCLASS[gw];
      const since = G.time - a.mLastT; a.combo = since < 0.95 ? a.combo + 1 : 0; a.mLastT = G.time;
      let name;
      if (an === 'kick' || ch.melee === 'kick') name = 'kick';
      else if (an === 'throw') name = 'throw';
      else if (gw === 'grenade') name = 'throw';
      else if (wd && wd.melee) name = wd.melee[a.combo % wd.melee.length];
      else if (ch.melee && CLIPS[ch.melee]) name = ch.melee;
      else if (ch.isPlayer) name = a.combo % 5 === 4 ? 'kick' : COMBO[a.combo % 4];
      else { const r = Math.random(); name = r < 0.12 ? 'kick' : r < 0.2 ? 'hook' : r < 0.26 ? 'uppercut' : ch.punchSide > 0 ? 'cross' : 'jab'; }
      ch.melee = undefined;
      a.mClip = CLIPS[name]._c; a.mName = name; a.mT = 0; a.mMir = 0;
    }
    a.anim2 = an;
    a.mT += dt;
  } else { a.anim2 = an; if (a.mClip && a.mT < a.mClip.d) a.mT += dt; else a.mClip = null; }
  a.lastAct = ch.actionT;
  const C = a.mClip; if (!C) return;
  const w = an === 'punch' || an === 'kick' || an === 'throw' ? 1 : 1 - sm(0, 0.12, a.mT - C.d * 0.7);
  if (w <= 0) return;
  const xs = a.xs; xs[0] = a.ikWant; xs[1] = a.grip[0]; xs[2] = a.grip[1]; xs[3] = a.grip[2];
  play(C, a.mT, t, w, a.mMir, false, xs);
  if (C.full === 'r') { // the kicking leg comes off the ground: drive it from the clip
    a.kickW = w * (1 - sm(C.d * 0.85, C.d, a.mT)); sample(C, a.mT, t, _s, false); a.kick[0] = _s[RHP]; a.kick[1] = _s[RKN]; a.kick[2] = _s[RAN];
  } else a.kickW = 0;
  if (C.ch.includes(XIK)) { ch._ikWant = a.ikWant = xs[0]; a.grip[0] = xs[1]; a.grip[1] = xs[2]; a.grip[2] = xs[3]; ch._grip = a.grip; }
}

// ---- gestures: explicit ch.gest, implied by the anim, or picked while talking
function gestureLayer(ch, a, t, dt, S, an, T) {
  const ok = !NO_GEST[an] || an === 'handsup' && false;
  let want = ok ? (ch.gest || '') : '';
  if (want) want = GEST_ALIAS[want] || want;
  if (!want && ANIM_GEST[an] && ok) want = ANIM_GEST[an];
  if (want && !GESTURES[want]) want = 'talk';
  // automatic gestures while speaking
  const speaking = ch.talk > 0.05 || TALKY[an] || an === 'sitTalk';
  if (!want && ok && speaking && an !== 'phone') {
    a.atT -= dt;
    if (a.atT <= 0) {
      const set0 = TALK_SET[an === 'argue' ? 'angry' : ch.expr] || TALK_SET.neutral; let tot = 0; for (const e of set0) tot += e[1];
      let pick = 'beat'; for (let tries = 0; tries < 3; tries++) { let r = Math.random() * tot; for (const e of set0) { r -= e[1]; if (r <= 0) { pick = e[0]; break; } } if (pick !== a.atLast || pick === 'beat') break; }
      if (an === 'argue' && pick === 'rest') pick = 'chop';
      a.atN = pick; a.atLast = pick; const C = GESTURES[pick] && GESTURES[pick]._c;
      a.atT = pick === 'rest' ? 0.6 + Math.random() * 1.4 : pick === 'beat' ? 1.0 + Math.random() * 1.8 : C ? Math.min(C.d + 0.4, (C.loop ? C.loop[0] : 0) + 1.2 + Math.random() * 1.2) : 1.5;
    }
    if (a.atN !== 'rest' && a.atN !== 'beat') want = a.atN;
    if (a.atN === 'beat') { // small beats on the stressed syllables
      const m = a.mouthS; a.beat += (m - a.beat) * k1(12, dt);
      t[RSP] = lerp(t[RSP], 0.36 + 0.18 * a.beat, 0.85); t[REL] = lerp(t[REL], 1.25 + 0.25 * a.beat, 0.85); t[RST] = lerp(t[RST], 0.55, 0.85); t[RSR] = lerp(t[RSR], 0.12, 0.85); t[RFC] = lerp(t[RFC], 0.4, 0.85);
      if (a.r[3] > 0.5) { t[LSP] = lerp(t[LSP], 0.22 + 0.06 * a.beat, 0.7); t[LEL] = lerp(t[LEL], 1.0, 0.7); t[LST] = lerp(t[LST], 0.5, 0.7); }
      t[HPITCH] += 0.05 * a.beat; t[HROLL] += 0.03 * Math.sin(T * 2.3);
    }
  } else if (!speaking) a.atT = 0;
  // fade / switch
  if (want !== a.gn) {
    if (a.gw < 0.06 || !a.gn) { a.gn = want; a.gt = 0; a.gC = want ? GESTURES[want]._c : null; a.gm = a.gC && a.gC.mir && Math.random() < 0.35 ? 1 : 0; if (want === 'point' && ch.lookAt) a.gm = pointSide(ch) > 0 ? 1 : 0; }
    else a.gw = Math.max(0, a.gw - dt / 0.22);
  } else if (want) a.gw = Math.min(1, a.gw + dt / 0.3);
  if (!want && a.gn) { a.gw = Math.max(0, a.gw - dt / 0.3); if (a.gw <= 0) { a.gn = ''; a.gC = null; } }
  const C = a.gC; if (!C) { if (a.gestProp) { if (ch.weapon === 'phone') ch.weapon = 'none'; a.gestProp = 0; } return; }
  a.gt += dt; if (C.loop && a.gt > C.loop[1]) a.gt = C.loop[0] + (a.gt - C.loop[1]) % Math.max(0.05, C.loop[1] - C.loop[0]);
  const w = ease(a.gw);
  play(C, a.gt, t, w, a.gm, false);
  if (C.head) { t[HPITCH] += C.head[0] * Math.sin(T * 5.1) * w; t[HROLL] += C.head[1] * Math.sin(T * 2.7) * w; }
  if (a.gn === 'point' && ch.lookAt && w > 0.01) { const rel = pointSide(ch); t[SYAW] += clamp(rel * 0.6 - (a.gm ? -0.15 : 0.15) * 0, -0.6, 0.6) * w; t[a.gm ? LSR : RSR] += clamp(Math.abs(rel) * 0.6 - 0.3, -0.3, 0.6) * w; }
  // props held by the gesture
  const wantProp = C.prop === 'phone' && w > 0.4 && (ch.weapon === 'none' || ch.weapon === 'phone');
  if (wantProp && ch.weapon === 'none') { ch.weapon = 'phone'; a.gestProp = 1; } else if (!wantProp && a.gestProp) { if (ch.weapon === 'phone') ch.weapon = 'none'; a.gestProp = 0; }
}
function pointSide(ch) { const L = ch.lookAt; if (!L) return 0; return wrapAngle(Math.atan2(L.x - ch.x, L.z - ch.z) - ch.yaw); }

// ---- hits: a flinch by direction (ch.hitReact) or a generic one when ch.hitT is raised
export function hitReact(ch, dx = 0, dz = 0, strength = 0.6) {
  const a = ch._a || init(ch); const l = Math.hypot(dx, dz) || 1; a.hitDx = dx / l; a.hitDz = dz / l; a.hitS = clamp(strength, 0.1, 1.5); a.hitK[1] += 14 * a.hitS; a.hitSet = G.time;
  ch.hitT = Math.max(ch.hitT || 0, 0.25); a.lastHitT = ch.hitT;
}
function hitLayer(ch, a, t, dt, an) {
  if (ch.hitT > a.lastHitT + 0.01 && G.time - a.hitSet > 0.05) { // a hit with no direction: away from the camera-ish, varied
    const ang = ch.yaw + Math.PI + (Math.random() - 0.5) * 1.6; a.hitDx = Math.sin(ang); a.hitDz = Math.cos(ang); a.hitS = 0.7; a.hitK[1] += 12;
  }
  const k = spring(a.hitK, 0, 0, 2.6, 0.38, dt) * 1.6; if (Math.abs(k) < 1e-3 && Math.abs(a.hitK[1]) < 1e-3) return;
  if (an === 'dead' || an === 'ragdoll') return;
  const fx = Math.sin(ch.yaw), fz = Math.cos(ch.yaw), f = a.hitDx * fx + a.hitDz * fz, s = a.hitDx * fz - a.hitDz * fx; // impulse in the local frame (+f pushes forward)
  const K = k * a.hitS;
  t[SPITCH] += f * 0.55 * K; t[HPITCH] += f * 0.45 * K; // pushed back from the front, doubled forward from behind
  t[SROLL] += -s * 0.35 * K; t[SYAW] += s * 0.4 * K; t[HYAW] += s * 0.5 * K; t[HROLL] -= s * 0.3 * K;
  t[LSH] += 0.6 * Math.abs(K); t[RSH] += 0.6 * Math.abs(K); t[LSR] += 0.35 * Math.abs(K); t[RSR] += 0.35 * Math.abs(K); t[LEL] += 0.4 * Math.abs(K); t[REL] += 0.4 * Math.abs(K);
  t[HIP] -= 0.03 * Math.abs(K); t[PZ] += f * 0.04 * K;
}

// ---- look-at: head, then eyes, the torso helping on big turns
function lookLayer(ch, a, t, dt, an, T) {
  let eyeX = 0, eyeY = 0; const L = ch.lookAt;
  const on = L && an !== 'dead' && an !== 'ragdoll' ? 1 : 0;
  a.lookW += (on - a.lookW) * k1(on ? 7 : 4, dt);
  if (L && a.lookW > 0.01) {
    const dx = L.x - ch.x, dz = L.z - ch.z, d = Math.hypot(dx, dz), w = a.lookW;
    if (d > 0.05) {
      const rel = clamp(wrapAngle(Math.atan2(dx, dz) - ch.yaw) - (t[PYAW] + t[SYAW]), -1.9, 1.9);
      const tor = clamp(rel - clamp(rel, -1.1, 1.1), -0.6, 0.6) * 0.8;
      const hy = clamp((rel - tor) * 0.85, -1.15, 1.15);
      t[SYAW] += tor * w; t[HYAW] = lerp(t[HYAW], hy, w); eyeX = clamp(rel - tor - hy, -0.5, 0.5) * w;
      const dy = (L.y ?? ch.y + 1.6) - (ch.y + (t[HIP] + 0.74) * (ch.look.height || 1));
      const want = -Math.atan2(dy, d); t[HPITCH] = lerp(t[HPITCH], clamp(want * 0.85, -0.55, 0.6) - t[SPITCH] * 0.7, w); eyeY = clamp(-(want - t[HPITCH] - t[SPITCH]) * 0.5, -0.25, 0.25) * w;
    }
  }
  const gl = !L && ch.glance && ch.glance.f >= G.frame - 2 ? ch.glance : null; // eyes dart to whoever is talking (lipsync.js)
  if (gl) {
    const hn = ch._headNode, e = hn ? hn.matrix.elements : null, ex = e ? e[12] : ch.x, ez = e ? e[14] : ch.z, ey = e ? e[13] + e[5] * 0.085 : ch.y + 1.6 * (ch.look.height || 1);
    const dx = gl.x - ex, dz = gl.z - ez; eyeX = clamp(wrapAngle(Math.atan2(dx, dz) - ch.yaw) - (t[PYAW] + t[SYAW] + t[HYAW]), -0.5, 0.5); eyeY = clamp(Math.atan2(gl.y - ey, Math.hypot(dx, dz) + 0.01) * 0.6, -0.25, 0.25);
  }
  else if (!L) { const sac = Math.sin(T * 0.37) * Math.sin(T * 0.21 + a.r[2] * 7); eyeX = (Math.abs(sac) > 0.6 ? Math.sign(sac) * 0.12 : 0) + a.eyeLead; }
  a.eyeX += (eyeX - a.eyeX) * (dt > 0 ? k1(16, dt) : 1); a.eyeY += (eyeY - a.eyeY) * (dt > 0 ? k1(16, dt) : 1);
  if (!(a.eyeX === a.eyeX && a.eyeY === a.eyeY)) { a.eyeX = a.eyeY = 0; }
  ch._eyeX = a.eyeX; ch._eyeY = a.eyeY;
}

// ---- face: expression, blinks, the mouth (as before)
const EXPR = { neutral: [0, 0, 0.08, 1], angry: [0.42, -0.004, -0.55, 0.78], smile: [-0.06, 0.002, 1, 0.8], sad: [-0.36, 0.002, -0.6, 0.82], fear: [-0.25, 0.007, -0.3, 1.25] };
function face(ch, a, t, dt, an, T) {
  const ex = EXPR[ch.expr] || EXPR.neutral, kf = dt > 0 ? k1(9, dt) : 1, dead = an === 'dead';
  ch._bt += (ex[0] - ch._bt) * kf; ch._br += (ex[1] - ch._br) * kf; ch._smile += (ex[2] - ch._smile) * kf;
  ch._blinkT -= dt; if (ch._blinkT <= 0) { ch._blink = 0.13; ch._blinkT = 2 + Math.random() * 4.5; if (Math.abs(a.hY - a.lkY) > 0.3) ch._blinkT *= 0.5; } if (ch._blink > 0) ch._blink -= dt;
  // blink on big head turns too
  const lidT = dead ? 0.06 : ch._blink > 0 ? 0.05 : ex[3] - 0.1 * (a.st.tired || 0);
  ch._lid += (lidT - ch._lid) * (dt > 0 ? k1(40, dt) : 1);
  ch._lidA = clamp((1 - ch._lid) * 0.64, -0.2, 0.66);
  // the mouth: a lip-sync track (engine/lipsync.js: the voice that is playing) gives how open and which viseme; people
  // chatting with no recording babble in syllables (not between the lines of a voiced exchange); silent mouths rest closed
  const LS = ch.vis && ch.vis.f >= G.frame - 2 ? ch.vis : null;
  let talk = ch.talk || 0, rnd = 0, wid = 0, fv = 0;
  if (LS) { talk = LS.open; rnd = LS.O; wid = LS.E; fv = LS.FV; }
  else if (TALKY[an] && !(ch.vis && G.frame - ch.vis.f < 240)) { const b = babble(T, a.r[2] * 20 + a.r[3] * 7); if (b.open > talk) { talk = b.open; rnd = b.shape === 'O' ? 1 : 0; wid = b.shape === 'E' ? 1 : 0; fv = b.shape === 'FV' ? 1 : 0; } }
  if (ch.expr === 'fear') talk = Math.max(talk, 0.3);
  if (a.exert > 0.5 && !dead) talk = Math.max(talk, (a.exert - 0.5) * 0.6 * (0.5 + 0.5 * Math.sin(a.breath)));
  const km = dt > 0 ? k1(30, dt) : 1;
  ch._mouth += (clamp(talk, 0, 1) - ch._mouth) * km; a.mouthS = ch._mouth;
  ch._lipR = (ch._lipR || 0) + (rnd - (ch._lipR || 0)) * km; ch._lipW = (ch._lipW || 0) + (wid - (ch._lipW || 0)) * km; ch._lipF = (ch._lipF || 0) + (fv - (ch._lipF || 0)) * km;
  ch._jaw = ch._mouth * (0.19 - 0.07 * ch._lipW - 0.04 * ch._lipR) + 0.025 * ch._lipF + (ch.expr === 'fear' ? 0.04 : 0) + (dead ? 0.1 : 0) + (ch._smile > 0.5 ? 0.02 : 0);
  if (LS && LS.emph > 0.02) t[HPITCH] += 0.045 * LS.emph; // a nod on the stressed syllable
  else if (ch._mouth > 0.15 && !LS && !ch.gest && !NO_GEST[an] && !TALKY[an] && !a.gn) { t[HPITCH] += 0.025 * Math.sin(T * 6.3); t[HROLL] += 0.02 * Math.sin(T * 2.9); }
}

// =====================================================================================================
// output: transitions (inertialization), leg IK, pose
// =====================================================================================================
function output(ch, a, t, p, dt, mode, hookSnap, lod, hipX, h) {
  const off = a.off, ov = a.offV;
  // a new state: the offset from what is on screen to the new target decays like a critically damped spring
  if (a.blend > 0 && !a.fresh) {
    for (let i = 0; i < NPOSE; i++) { let d = p[i] - t[i]; if (ANGW[i]) d = wrapAngle(d); off[i] = d; ov[i] = clamp(a.pv[i], -30, 30); }
    a.hl = a.blend; a.blend = 0;
  }
  if (a.fresh) { off.fill(0); ov.fill(0); }
  const y = hl2d(a.hl) / 2, e = Math.exp(-y * dt);
  let any = 0;
  for (let i = 0; i < NPOSE; i++) {
    const x = off[i]; if (x === 0 && ov[i] === 0) continue;
    const j1 = ov[i] + x * y; off[i] = e * (x + j1 * dt); ov[i] = e * (ov[i] - j1 * y * dt);
    if (Math.abs(off[i]) < 1e-4 && Math.abs(ov[i]) < 1e-3) { off[i] = 0; ov[i] = 0; } else any = 1;
  }
  void any;
  const prev = a.prev; prev.set(p);
  if (hookSnap) { const k = dt > 0 ? k1(hookSnap, dt) : 1; for (let i = 0; i < NPOSE; i++) { p[i] += (t[i] - p[i]) * k; off[i] = p[i] - t[i]; ov[i] = 0; } }
  else for (let i = 0; i < NPOSE; i++) p[i] = t[i] + off[i];
  // planted feet: solve the legs on the displayed pelvis
  if (mode === 1 && a.att) {
    const F = a.F;
    // a planted foot behind the hip rolls onto its toes as far as it must to stay in reach
    for (let s = 0; s < 2; s++) {
      const f = F[s]; if (f.st || f.psi < -0.01) continue;
      hipJoint(p, s ? -1 : 1, hipX, _b3);
      let psi = f.psi;
      let e0 = farFoot(a, p, f, psi, h);
      if (e0 > 0) { // roll up until the leg reaches: secant steps on the signed reach excess
        let q0 = psi, q1 = Math.min(1.25, psi + 0.2), e1 = farFoot(a, p, f, q1, h);
        for (let it = 0; it < 4 && e1 > 1e-4 && q1 < 1.25; it++) { const q2 = Math.min(1.25, e0 - e1 > 1e-6 ? q1 + e1 * (q1 - q0) / (e0 - e1) * 1.05 : q1 + 0.2); q0 = q1; e0 = e1; q1 = q2; e1 = farFoot(a, p, f, q1, h); }
        psi = q1; plantedAnkle(f, psi, h, _c3);
      }
      if (psi > f.psi) { f.psi = psi; f.ex = _c3[0]; f.ey = _c3[1]; f.ez = _c3[2]; f.epsi = psi + f.sl; }
    }
    // keep the legs in reach: drop the pelvis if a planted / landing foot needs it
    let need = 0;
    for (let s = 0; s < 2; s++) {
      const f = F[s]; toLocal(a, p, f.ex, f.ey, f.ez, _a3); hipJoint(p, s ? -1 : 1, hipX, _b3);
      const dx = _a3[0] - _b3[0], dz = _a3[2] - _b3[2], hz = Math.hypot(dx, dz), reach = LEG * (f.st ? 0.995 : 0.992);
      if (hz < reach && f.st === 0) { const maxY = _a3[1] + Math.sqrt(reach * reach - hz * hz); const ex = _b3[1] - maxY; if (ex > need) need = ex; }
    }
    if (need > 0) { a.Hs[0] = Math.max(a.Hs[0], need); }
    a.Hs[0] += (0 - a.Hs[0]) * k1(10, dt); if (need > a.Hs[0]) a.Hs[0] = need;
    p[HIP] -= a.Hs[0]; t[HIP] -= a.Hs[0];
    for (let s = 0; s < 2; s++) {
      const f = F[s]; toLocal(a, p, f.ex, f.ey, f.ez, _a3);
      const fyaw = wrapAngle(f.eyaw - a.YAW), fp = f.epsi;
      solveLeg(p, s, _a3[0], _a3[1], _a3[2], fyaw, fp, hipX);
      if (G.animDebug) { const tx = _a3[0], ty = _a3[1], tz = _a3[2]; ankleFK(p, s, hipX, _c3); const res = Math.hypot(_c3[0] - tx, _c3[1] - ty, _c3[2] - tz); (a.dbg || (a.dbg = new Float32Array(4)))[s] = res; a.dbg[2 + s] = wrapAngle(fyaw - p[PYAW]); } // test hook: IK residual and leg twist per foot
    }
    if (a.kickW > 0.01 && a.kick) { const w = a.kickW; p[RHP] = lerp(p[RHP], a.kick[0], w); p[RKN] = lerp(p[RKN], a.kick[1], w); p[RAN] = lerp(p[RAN], a.kick[2], w); F[1].st = 0; }
    for (const i of LEGS) { t[i] = p[i]; off[i] = 0; ov[i] = 0; }
  }
  // velocities for the next transition; NaN guard
  let bad = false;
  for (let i = 0; i < NPOSE; i++) { const v = p[i]; if (!(v === v) || Math.abs(v) > 50) { bad = true; break; } a.pv[i] = dt > 0 ? (v - prev[i]) / dt : 0; }
  if (bad && G.animDebug) { let i = 0; while (i < NPOSE && Number.isFinite(p[i]) && Math.abs(p[i]) <= 50) i++; console.log('NAN pose', ch.anim, 'channel', CHN[i], 'tgt', t[i], 'off', off[i], 'weapon', ch.weapon, 'mode', mode); }
  if (bad) { a.eyeX = a.eyeY = 0; a.hY = a.hP = 0; neutral(t, a, a.st, 0); p.set(t); off.fill(0); ov.fill(0); a.pv.fill(0); a.att = 0; }
  a.outRR = p[RROLL];
  ch._footLock = mode === 1 && a.att ? 1 : 0; // the rig builds these feet level from yaw / pitch
  ch.snap = 16;
}
