// Vehicle dynamics on the rigid-body engine (src/engine/physics.js).
// Each car near the player is one rigid body (sprung mass) on four raycast wheels:
//   suspension: a wheel-profile shape cast against the terrain (kerbs are climbed, not teleported over), spring with static
//               preload, bump / rebound damping, anti-roll bars, and progressive bump stops that soak up a hard hit
//               instead of handing it back (ramps launch a car on its speed, not on its springs). The body really pitches
//               and rolls on it.
//   tyres:      every wheel spins on its own: its speed is stepped against drive, brake and tyre torque. Slip ratio and
//               slip angle are each scaled by their peak and share one Pacejka-like curve (combined slip on a friction
//               ellipse), with load sensitivity and a sliding plateau, so wheelspin, lock-ups, power oversteer and
//               handbrake slides all come out of the same tyre. Kerb trips when a sliding tyre meets a step.
//   drivetrain: torque curve, automatic gearbox on real ratios (shift points follow the throttle, kick-down, a slipping
//               clutch off the line), open or limited-slip differentials, FWD / RWD / AWD by class, engine braking,
//               ABS on the service brakes, a handbrake that locks the rear wheels, aero drag and downforce.
//   classes:    a handling table (super, sports, muscle, police, sedan, compact, luxury, SUV, pickup, van, truck, bus,
//               armoured, motorbike) sets grip balance, power, brakes, springs, diffs and downforce.
//   player:     arcade-sim. A key ramps the steering in within ~0.1 s and lets it go as fast; a stick gets a response
//               curve. The steering asks for a yaw rate (nearly all of the grip in town, less at motorway speeds) and a
//               stability control holds the car to it: no turn-in delay, no overshoot, nothing turning on after the key
//               is let go, and a slide past ~11 deg is always brought back. It stands back on the handbrake (which helps
//               the car pivot), after a knock from another car and while a wall glance turns the car away. The front
//               wheels drift toward the direction of travel with the tail out; traction help keeps the tail lively but
//               never snappy. In the air the car eases toward its flight path and takes mild pitch / roll input; on its
//               side or roof it can be rocked back onto its wheels.
//   AI drivers: the same car with a firm stability system, traction control and ABS. Their control interface is
//               unchanged: v.throttle (-1..1), v.brakeIn (0..1), v.steerIn (-1..1, + = left), v.handbrake.
// Bikes run on two wheels: the rider leans into a turn at a limited roll rate and the bike's yaw follows the lean (the
// counter-steer delay), until a crash throws the rider off.
// Far traffic stays kinematic (the lane-following model in vehicles.js) and wakes to a rigid body on proximity or contact.
import { G } from '../g.js';
import { Body, PhysWorld, STEP, GRAV, stepNormal, _sn, CONTACT_KIND } from '../engine/physics.js';
import { groundHeight, surfaceAt, WATER_Y } from '../world/map.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const DYN_IN = 72, DYN_OUT = 92, MAX_STEPS = 12; // 12 steps = the 0.1 s frame clamp in main.js
let WORLD = null;

// ---------------------------------------------------------------- handling classes
// pow: engine power factor (P = mass x accel x top x pow)   brk: brake force (x the type's brake decel)
// lsd: limited-slip locking (0 = open diff)                 cl / cd: downforce / drag coefficients (N per (m/s)^2)
// f: spring frequencies front / rear (Hz)                   zeta: damping ratio      bump / droop: wheel travel (m)
// shift: shift time (s)   red: redline (rpm)                rear: rear grip (x; < 1 = a looser tail, > 1 = safe understeer)
// tc: how far past its peak the player's traction help lets a driven tyre spin (x peak slip)   ar: anti-roll stiffness
// mu: tyre grip against the class's figure (tall and heavy vehicles grip less)
const HC = {
  super: { pow: 0.33, brk: 1.05, lsd: 0.5, cl: 1.15, cd: 0.3, f: [1.85, 2.0], zeta: 0.62, bump: 0.11, droop: 0.14, shift: 0.08, red: 8800, rear: 1.04, tc: 2.6, ar: 1.0, mu: 1 },
  sports: { pow: 0.46, brk: 1.05, lsd: 0.55, cl: 0.4, cd: 0.33, f: [1.55, 1.7], zeta: 0.6, bump: 0.12, droop: 0.15, shift: 0.11, red: 7600, rear: 1.03, tc: 3.0, ar: 1.0, mu: 1 },
  muscle: { pow: 0.64, brk: 1.0, lsd: 0.45, cl: 0.05, cd: 0.4, f: [1.2, 1.35], zeta: 0.56, bump: 0.14, droop: 0.17, shift: 0.15, red: 6400, rear: 1.0, tc: 3.0, ar: 0.85, mu: 1 },
  police: { pow: 0.42, brk: 1.0, lsd: 0.5, cl: 0.1, cd: 0.36, f: [1.35, 1.5], zeta: 0.58, bump: 0.13, droop: 0.16, shift: 0.13, red: 6800, rear: 1.03, tc: 3.0, ar: 1.0, mu: 1 },
  sedan: { pow: 0.5, brk: 1.0, lsd: 0, cl: 0.03, cd: 0.36, f: [1.2, 1.35], zeta: 0.56, bump: 0.14, droop: 0.17, shift: 0.16, red: 6500, rear: 1.05, tc: 2.6, ar: 0.9, mu: 1 },
  compact: { pow: 0.48, brk: 1.0, lsd: 0, cl: 0.03, cd: 0.36, f: [1.3, 1.45], zeta: 0.56, bump: 0.13, droop: 0.16, shift: 0.15, red: 7000, rear: 1.04, tc: 2.6, ar: 0.95, mu: 1 },
  luxury: { pow: 0.4, brk: 1.0, lsd: 0, cl: 0.05, cd: 0.34, f: [1.05, 1.18], zeta: 0.52, bump: 0.15, droop: 0.18, shift: 0.18, red: 6200, rear: 1.05, tc: 2.6, ar: 0.85, mu: 1 },
  suv: { pow: 0.4, brk: 1.0, lsd: 0.3, cl: 0, cd: 0.5, f: [1.1, 1.25], zeta: 0.52, bump: 0.17, droop: 0.2, shift: 0.2, red: 6000, rear: 1.06, tc: 2.6, ar: 0.8, mu: 0.95 },
  pickup: { pow: 0.42, brk: 1.0, lsd: 0.3, cl: 0, cd: 0.55, f: [1.1, 1.3], zeta: 0.52, bump: 0.17, droop: 0.2, shift: 0.2, red: 5600, rear: 1.03, tc: 3.4, ar: 0.8, mu: 0.95 },
  van: { pow: 0.5, brk: 1.0, lsd: 0, cl: 0, cd: 0.62, f: [1.1, 1.22], zeta: 0.52, bump: 0.16, droop: 0.19, shift: 0.22, red: 5200, rear: 1.07, tc: 2.6, ar: 0.8, mu: 0.88 },
  truck: { pow: 0.5, brk: 1.0, lsd: 0, cl: 0, cd: 0.95, f: [1.25, 1.35], zeta: 0.52, bump: 0.16, droop: 0.19, shift: 0.32, red: 3200, rear: 1.06, tc: 2.6, ar: 0.8, mu: 0.86 },
  bus: { pow: 0.28, brk: 1.0, lsd: 0, cl: 0, cd: 1.25, f: [1.0, 1.05], zeta: 0.52, bump: 0.16, droop: 0.19, shift: 0.32, red: 3200, rear: 1.06, tc: 2.6, ar: 0.8, mu: 0.84 },
  armored: { pow: 0.48, brk: 1.0, lsd: 0.4, cl: 0, cd: 0.8, f: [1.25, 1.35], zeta: 0.52, bump: 0.16, droop: 0.19, shift: 0.3, red: 4200, rear: 1.04, tc: 2.6, ar: 0.85, mu: 0.9 },
  bike: { pow: 0.33, brk: 1, lsd: 0, cl: 0, cd: 0.24, f: [1.9, 2.0], zeta: 0.42, bump: 0.12, droop: 0.12, shift: 0.09, red: 11000, rear: 1.0, tc: 2.6, ar: 0 },
};
export function handlingClass(s) {
  const c = (s.cls || '').toLowerCase();
  if (s.kind === 'bike') return 'bike';
  if (c === 'super' || s.id === 'vireo') return 'super';
  if (c === 'sports') return 'sports';
  if (c === 'muscle') return 'muscle';
  if (s.bus) return 'bus';
  if (c === 'truck' || s.id === 'atlas') return 'truck';
  if (c === 'armored') return 'armored';
  if (s.kind === 'box') return 'van';
  if (c.includes('suv')) return 'suv';
  if (c === 'pickup') return 'pickup';
  if (s.police) return 'police';
  if (c === 'compact') return 'compact';
  if (c === 'luxury') return 'luxury';
  return 'sedan';
}

// ---------------------------------------------------------------- per-type physical spec, derived from vehicleTypes
export function specOf(s) {
  if (s._ph) return s._ph;
  const kind = handlingClass(s), H = HC[kind], bike = kind === 'bike', box = s.kind === 'box', bus = !!s.bus;
  const tall = box || kind === 'suv' || kind === 'pickup', truck = kind === 'truck' || kind === 'armored';
  const m = s.mass * 1000;
  let wx, zf, zr;
  if (bike) { wx = 0; zf = 0.72; zr = -0.7; }
  else if (box) { const ww = clamp(s.wr * 0.74, 0.26, 0.36); wx = s.W / 2 - ww * 0.5 - 0.04; zf = s.L / 2 - s.hood - 0.75 - (bus ? 1.4 : 0); zr = zf - s.wb; }
  else { const st = s.st || {}, ww = clamp(s.wr * 0.72, 0.21, 0.31); wx = s.W / 2 - ww * 0.5 - 0.035 - Math.max(st.flareF || 0, st.flareR || 0) * 0.3; zf = s.wb / 2 + (s.axle || 0); zr = -s.wb / 2 + (s.axle || 0); }
  // tyre grip from the type's figure: high and confidence-inspiring (a sedan holds ~1.25 g, a supercar ~1.6 g, a van
  // ~1.0 g), the spread between the grippiest and the loosest kept narrower than the raw figures. Bikes keep their own.
  const gp = s.gripG / GRAV, muLat = bike ? (gp <= 1.4 ? gp * 0.85 : 1.19 + (gp - 1.4) * 0.45) : (0.9 + 0.42 * gp) * (H.mu || 1);
  // centre of mass height. A car on flat ground slides before it rolls (kerbs, ramps and crashes still roll it); vans
  // and SUVs come closer to the edge
  const geoCg = bike ? 0.62 : box ? 0.25 + s.H * 0.3 : 0.17 + s.H * 0.27;
  // (kept where it was when the tyres were grippier, so crashes, PIT manoeuvres and T-bones spin cars rather than roll them)
  const cgH = bike ? geoCg : Math.min(geoCg, wx / (gp * 1.04 * (tall ? 0.92 : 1.32)), wx / (muLat * (tall ? 1.2 : 1.35)));
  const wf = bike ? 0.5 : kind === 'super' ? 0.42 : s.id === 'tempest' ? 0.47 : bus ? 0.4 : box ? 0.53 : s.rwd ? 0.53 : kind === 'luxury' ? 0.55 : 0.6;
  const comZ = zr + (zf - zr) * wf;
  const drive = bike || s.rwd ? 'r' : (tall && !box) || kind === 'armored' || kind === 'luxury' ? 'a' : box ? 'r' : 'f';
  const g6 = kind === 'super' || kind === 'sports' || kind === 'muscle';
  const gears = bike ? [0.2, 0.36, 0.53, 0.7, 0.86, 1.02] : g6 ? [0.15, 0.28, 0.42, 0.58, 0.78, 1.02] : bus || truck ? [0.16, 0.3, 0.48, 0.7, 1.02] : [0.17, 0.33, 0.52, 0.74, 1.02];
  const P = m * s.accel * s.top * H.pow;
  const hgt = s.H - s.gc;
  const S = {
    kind, bike, box, m, wx, zf, zr, cgH, comZ, wf, drive, freq: H.f, zeta: H.zeta, bump: H.bump, droop: H.droop, muLat, muLong: muLat * (bike ? 1.06 : 1.15),
    apkF: bike ? 0.16 : 0.1, apkR: bike ? 0.15 : 0.09, kpk: bike ? 0.12 : 0.11, slide: bike ? 0.8 : tall ? 0.84 : 0.86, loadSens: 0.1, rearMu: H.rear, tc: H.tc, ar: H.ar,
    gears, redline: H.red, P, cd: H.cd, cl: H.cl, rr: 0.012, lsd: H.lsd, shiftT: H.shift,
    // brakes (a bike's are limited to what it can take without lifting the rear wheel)
    brakeF: (bike ? Math.min(s.brake, 0.85 * GRAV * (comZ - zr) / cgH) : s.brake * H.brk) * m * 1.06, brakeBias: bike ? 0.62 : 0.64, ebrake: m * (bus || truck ? 1.0 : 0.7),
    // wheel + tyre spin inertia, as a mass at the tread (kg)
    Jw: m * (bike ? 0.03 : 0.0075),
    wr: s.wr, track: wx * 2, wb: zf - zr,
    // collision box (local, from the COM): from ground clearance to roof, full length and width
    hx: s.W / 2, hy: hgt / 2, hz: s.L / 2, oy: s.gc + hgt / 2 - cgH, oz: -comZ,
    // inertia of the body (kg m^2) about local x (pitch), y (yaw), z (roll)
    Ix: m * (hgt * hgt + s.L * s.L) / 12 * 0.86, Iy: m * (s.W * s.W + s.L * s.L) / 12 * 0.9, Iz: m * (s.W * s.W + hgt * hgt) / 12 * (bike ? 0.7 : 1.0),
    ssf: bike ? 9 : wx / cgH,
    tall,
  };
  if (bike) { S.hx = 0.22; }
  s._ph = S; return S;
}
// torque curve (fraction of redline -> fraction of peak torque)
function torque(x) { return x < 0.15 ? 0.55 : x < 0.55 ? 0.55 + 0.45 * (x - 0.15) / 0.4 : x < 0.86 ? 1 : 1 - (x - 0.86) * 1.3; }
// the tyre curve: combined normalised slip -> fraction of mu N. Pacejka-like: linear, a rounded peak at 1, then a gentle
// fall to a sliding plateau (so a drift holds, and grip comes back as the car straightens)
function curve(x, slide) { if (x < 1) return x * (1.5 - 0.5 * x * x); const k = x - 1; return slide + (1 - slide) * Math.exp(-k * 1.4); }

// ---------------------------------------------------------------- the per-vehicle physics state
class Wheel {
  constructor(i, lx, lz, front, S) {
    this.i = i; this.lx = lx; this.lz = lz; this.front = front; this.r = S.wr;
    const frq = front ? S.freq[0] : S.freq[1], share = (front ? S.wf : 1 - S.wf) * (S.bike ? 1 : 0.5);
    this.static = S.m * GRAV * share; const mq = S.m * share; this.k = mq * (2 * Math.PI * frq) ** 2; this.c = 2 * S.zeta * Math.sqrt(this.k * mq);
    this.x = 0; this.xp = 0; this.N = 0; this.contact = false; this.cx = 0; this.cy = 0; this.cz = 0; this.nx = 0; this.ny = 1; this.nz = 0; this.gy = 0;
    this.vlong = 0; this.vlat = 0; this.slipA = 0; this.kap = 0; this.ws = 0; this.J = S.Jw; this.locked = false; this.spinning = false; this.steer = 0; this.rot = 0; this.surf = 0; this.fx = 0; this.fy = 0;
    this.yRender = S.wr; this.kerbT = 0; this.sliding = 0; this.Fs = 0; this.was = false; this.hdx = 0; this.hdz = 1; this.surfT = 0; this.gPrev = 0; this.tripT = 0; this.stopX = 0;
    // which wheels the engine drives, and each one's share of the drive
    this.drv = S.bike ? !front : S.drive === 'a' ? true : S.drive === 'f' ? front : !front;
    this.share = !this.drv ? 0 : S.bike ? 1 : S.drive === 'a' ? (front ? 0.36 : 0.64) * 0.5 : 0.5;
  }
}
class VPhys {
  constructor(v) {
    const s = v.s, S = this.S = specOf(s); this.v = v;
    // against walls the body scrapes (low friction) and gives a little back (restitution), so a glance keeps its speed
    const b = this.body = new Body({ kind: 'veh', owner: v, mu: 0.45, e: 0.12, muW: 0.24, eW: 0.22, maxPush: 1.2, linDamp: 0.01, angDamp: 0.05, terrain: 2, canSleep: true });
    b.setBox(S.hx, S.hy, S.hz, 0, S.oy, S.oz); b.setMass(S.m, S.Ix, S.Iy, S.Iz);
    this.w = [];
    if (S.bike) { this.w.push(new Wheel(0, 0, S.zf - S.comZ, true, S), new Wheel(1, 0, S.zr - S.comZ, false, S)); }
    else for (let i = 0; i < 4; i++) this.w.push(new Wheel(i, i & 1 ? -S.wx : S.wx, (i < 2 ? S.zf : S.zr) - S.comZ, i < 2, S));
    this.dF = [0, 0, 0, 0]; this.tsA = this.w.map(() => 0); this.gone = this.w.map(() => 0);
    // mod-shop tuning (v.tune multipliers, read every step): power, grip, brake, suspension, shift speed, top speed
    this.tPow = 1; this.tGrip = 1; this.tBrake = 1; this.tSusp = 1; this.tShift = 1; this.tTop = 1; this.rideDrop = 0;
    this.gear = 1; this.shiftT = 0; this.lockT = 0; this.x = 0.2; this.xs = 0.2; this.rev = false; this.nGround = 0; this.airT = 0; this.wasAir = false; this.lean = 0; this.down = false; this.downT = 0; this.downWhy = '';
    this.prevVy = 0; this.waterT = 0; this.landV = 0; this.contactT = -9; this.lastHit = 0; this.skidT = 0; this.spinVis = 0;
    // per-step scratch (declared here so the object keeps one shape)
    this.on = false; this.sync = null; this.props = null; this.kerbJ = 0; this.vGear = 10; this.slip = 0; this.nearStep = false; this.maxX = 0; this.sumN = 0; this.tiltOk = true; this.stopK = 1; this.nd = 2; this.teleT = -9; this.v0x = 0; this.v0y = 0; this.v0z = 0;
    this.fx = 0; this.fy = 0; this.fz = 1; this.ex = 1; this.ey = 0; this.ez = 0; this.ux = 0; this.uy = 1; this.uz = 0; this.ax = 1; this.ay = 0; this.az = 0; this.Ux = 0; this.Uy = 1; this.Uz = 0;
    this.vf = 0; this.vl = 0; this.spd = 0; this.accF = 0; this.vfp = 0; this.wetK = 1; this.stun = 0; this.alive = true; this.isP = false; this.ai = true; this.hasDriver = false; this.driverless = true;
    this.parked = false; this.handbrake = false; this.engineOn = true; this.inWater = false; this.dmgK = 1; this.assistK = 1; this.wheelieIn = false; this.wg = null; this.ts = null; this.burst = false;
    this.thr = 0; this.rawThr = 0; this.steerIn = 0; this.hb = false; this.brake = 0; this.steer = 0; this.driveF = 0;
    // player feel: shaped steering input, keyboard or analog, time since the handbrake, upside-down timer, kerb and slide
    // events for the pad rumble, bike lean target and the yaw it holds
    this.steerU = 0; this.rDes = 0; this.gripK = 1; this.dig = true; this.thrDig = true; this.hbT = 9; this.drift = 0; this.beta0 = 0; this.upT = 0; this.kerbHit = 0; this.kerbRT = -9; this.slideAmt = 0; this.bikeYaw = 0; this.absT = 0; this.absRT = -9;
  }
}

// ---------------------------------------------------------------- vehicle forces for one step
// ground height under a wheel sample: terrain, or the top of a static box (a container, a low wall) under the hub
function groundAt(b, x, z, ymax) {
  let g = groundHeight(x, z); const c = b.cache;
  for (let k = 0; k < c.length; k++) { const s = c[k]; if (s.dead || x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue; if (s.y1 > g && s.y1 <= ymax) g = s.y1; }
  return g;
}
const PROF = [-0.8, -0.45, 0, 0.45, 0.8], PROF_AI = [-0.6, 0, 0.6];
export const TUNE = { trip: 1.3, esc: 1, cs: 1 }; let TRIP_K = 1.3;
// tyre grip multiplier: surface, rain, crash stun, tyre damage, and load sensitivity (a loaded tyre grips proportionally less)
const SURF_MU = [1, 1, 0.66, 0.74, 0.4], SURF_RR = [0, 0.004, 0.06, 0.035, 0.08];
function gripOf(ph, S, W, wetK, stun) {
  let m = (SURF_MU[W.surf] ?? 1) * wetK * (1 - stun * 0.55) * ph.tGrip;
  const wg = ph.wg; if (wg) { const g = wg[W.i]; if (g !== undefined) m *= g; }
  const ts = ph.ts ? ph.ts[W.i] || 0 : 0; if (ts) m *= ts >= 2 ? 0.3 : 0.5; else if (ph.burst) m *= 0.7;
  const N0 = W.static; if (N0 > 0) { const k = 1 - S.loadSens * (W.N / N0 - 1); m *= k < 0.7 ? 0.7 : k > 1.12 ? 1.12 : k; }
  return m;
}

// Each step a rigid car runs: gather (read the driver and the car into the stable state object), steering, drivetrain,
// suspension, tyres, chassis (aero, assists, air control, righting), then bikes and water.
function gather(ph, h) {
  const v = ph.v, b = ph.body, S = ph.S;
  ph.fx = b.r2; ph.fy = b.r5; ph.fz = b.r8; ph.ex = b.r0; ph.ey = b.r3; ph.ez = b.r6; ph.ux = b.r1; ph.uy = b.r4; ph.uz = b.r7;
  // frame the wheels hang from: the body, or for a riding bike the body without its lean
  if (S.bike && !ph.down) {
    const fx = ph.fx, fy = ph.fy, fz = ph.fz, l = Math.sqrt(fx * fx + fz * fz) || 1; const ax = fz / l, az = -fx / l;
    ph.ax = ax; ph.ay = 0; ph.az = az; ph.Ux = fy * az; ph.Uy = fz * ax - fx * az; ph.Uz = -fy * ax;
  } else { ph.ax = ph.ex; ph.ay = ph.ey; ph.az = ph.ez; ph.Ux = ph.ux; ph.Uy = ph.uy; ph.Uz = ph.uz; }
  const vx = b.vx, vy = b.vy, vz = b.vz;
  ph.vf = vx * ph.fx + vy * ph.fy + vz * ph.fz; ph.vl = vx * ph.ex + vy * ph.ey + vz * ph.ez; ph.spd = Math.sqrt(vx * vx + vy * vy + vz * vz);
  ph.accF += ((ph.vf - ph.vfp) / h - ph.accF) * 0.08; ph.vfp = ph.vf;
  const sky = G.sky; ph.wetK = 1 - (sky ? sky.wetness || 0 : 0) * 0.15;
  ph.stun = v.stunT > 0 ? clamp(v.stunT / 0.8, 0, 1) : 0;
  ph.alive = !v.dead && !v.exploded; ph.isP = !!v.isPlayer; ph.ai = !ph.isP || !!(v.ai && v.ai.isDriverAI);
  ph.hasDriver = !!v.driver && ph.alive && !ph.down; ph.driverless = !v.driver && !ph.isP;
  ph.parked = !!v.parked; ph.handbrake = !!v.handbrake; ph.engineOn = !!v.engineOn; ph.inWater = !!v.inWater;
  { const c = v.cond ? v.cond() : v.health / v.maxHealth; ph.dmgK = c < 0.2 ? 0.62 : c < 0.45 ? 0.85 : 1; }
  ph.assistK = v.assistK ?? 1; ph.wheelieIn = !!v.wheelieIn; ph.wg = v.wheelGrip || null; ph.burst = !!v.tireBurst;
  // tyre damage: the worse of the weapons' v.tyreState and the body's v.vis.tyre (v.setTyre); a wheel that came off
  // (v.loseWheel) leaves its corner on the chassis
  { const ts = v.tyreState, vis = v.vis, vt = vis ? vis.tyre : null, vg = vis && !S.bike ? vis.wgone : null; let any = 0;
    for (let i = 0; i < ph.w.length; i++) { const a = ts ? ts[i] || 0 : 0, c = vt ? vt[i] || 0 : 0; ph.tsA[i] = a > c ? a : c; any |= ph.tsA[i]; ph.gone[i] = vg ? vg[i] || 0 : 0; }
    ph.ts = any ? ph.tsA : null; }
  const tu = v.tune;
  if (tu) { ph.tPow = clamp(+tu.power || 1, 0.4, 2.5); ph.tGrip = clamp(+tu.grip || 1, 0.5, 1.8); ph.tBrake = clamp(+tu.brake || 1, 0.4, 2.5); ph.tSusp = clamp(+tu.susp || 1, 0.5, 2); ph.tShift = clamp(+tu.gearShift || 1, 0.3, 4); ph.tTop = clamp(+tu.topSpeed || 1, 0.6, 1.6); }
  else { ph.tPow = ph.tGrip = ph.tBrake = ph.tSusp = ph.tShift = ph.tTop = 1; }
  ph.rideDrop = S.bike ? 0 : clamp((ph.tSusp - 1) * 0.12, -0.04, 0.05); // stiffer sits lower
  let thr = ph.alive && ph.engineOn && !ph.inWater && ph.hasDriver ? +v.throttle || 0 : 0;
  ph.rawThr = +v.throttle || 0; ph.steerIn = ph.hasDriver ? +v.steerIn || 0 : 0;
  // keyboard or stick: remembered while the input rests at zero, so a released key eases back like a key
  if (ph.steerIn !== 0) ph.dig = v.steerDigital !== false; if (thr !== 0) ph.thrDig = v.throttleDigital !== false;
  ph.hb = (ph.handbrake && (ph.hasDriver || ph.driverless)) || (ph.parked && !v.driver);
  ph.hbT = ph.hb ? 0 : ph.hbT + h;
  const fwd = ph.vf > 0.8, back = ph.vf < -0.8;
  let brake = Math.max(+v.brakeIn || 0, thr < 0 && fwd ? -thr : 0, thr > 0 && back ? thr : 0);
  if (ph.driverless) brake = Math.max(brake, ph.handbrake || ph.parked ? 0.3 : !ph.alive ? 0.12 : 0.02);
  if (thr < 0 && fwd) thr = 0; if (thr > 0 && back) thr = 0;
  ph.thr = thr; ph.brake = brake;
  v.braking = brake > 0.1 || (ph.handbrake && ph.hasDriver);
  // a rider eases the front brake as the back wheel goes light (a stoppie, not a somersault): by the rear tyre's load,
  // so fork dive and downhill roads don't count
  if (S.bike) { const r = ph.w[1], share = r.contact ? r.N / (S.m * GRAV) : 0, k = clamp((share - 0.025) / 0.08, 0.2, 1); ph.stopK += (k - ph.stopK) * (k < ph.stopK ? 0.6 : 0.15); }
}
// the player's steering input: a key ramps in quickly (a touch slower at speed) and snaps back to the centre; a stick
// gets a response curve (fine near the centre, full lock at the rim) and a few milliseconds of smoothing
function shapeSteer(ph, h) {
  const raw = ph.steerIn; let u = ph.steerU;
  if (ph.dig) {
    const same = u * raw >= 0, grow = Math.abs(raw) > Math.abs(u) && same;
    // (at speed a key rolls the car into the turn over ~0.2 s and eases it out, rather than snapping it in and out)
    const ks = clamp((ph.spd - 8) / 30, 0, 1), kr = clamp((ph.spd - 15) / 30, 0, 1);
    const rate = grow ? 1 / (0.07 + 0.15 * ks) : (same ? 11 : 13) * (1 - 0.4 * kr);
    u += clamp(raw - u, -rate * h, rate * h);
  } else {
    const a = Math.abs(raw), c = (raw < 0 ? -1 : 1) * Math.pow(a, 1.3);
    u += (c - u) * (1 - Math.exp(-30 * h));
  }
  ph.steerU = u; return u;
}
// the lateral acceleration the player's tyres can hold right now (m/s^2): grip, surface, rain, tuning and downforce
// carving grip (the player's car only): the sideways acceleration it gets on top of its tyres at speed, so a fast car still
// turns with the bite of a slow one. It rises from ~45 km/h to full by ~145 km/h; nimble cars get the most, tall and
// heavy ones the least. It acts at the centre of mass (chassis()), so it adds no roll: cars still slide before they tip.
const CARVE = { super: 0.8, sports: 0.75, muscle: 0.6, police: 0.6, sedan: 0.5, compact: 0.5, luxury: 0.5, suv: 0.3, pickup: 0.3, van: 0.22, truck: 0.15, bus: 0.12, armored: 0.2, bike: 0 };
// Holding a slide (see chassis()): hands-off slip angle and how far the wheel moves it (rad), the gains of the hold, how
// much looser the rear tyres run, the slowest speed a drift lives at (m/s) and how long after the handbrake it can start (s).
const DRIFT = { base: 0.36, steer: 0.16, min: 0.14, max: 0.56, kp: 13, kd: 4.5, rear: 0.2, vMin: 5.5, arm: 1.3, cs: 0.8, bias: 0.14, push: 2.9 };
function carveA(ph, S, avf) { if (!ph.isP || ph.ai || S.bike) return 0; const k = clamp((avf - 12.5) / 27.5, 0, 1); return (CARVE[S.kind] ?? 0.4) * GRAV * k * k * (3 - 2 * k) * ph.wetK * ph.gripK; }
function latGrip(ph, S, avf) { return S.muLat * ph.tGrip * ph.wetK * ph.gripK * GRAV * 0.94 + S.cl * avf * avf / S.m * S.muLat * 0.5 + carveA(ph, S, avf); }
// steering: speed-sensitive lock, a rate-limited rack, counter-steer help with the tail out
function steering(ph, h) {
  const v = ph.v, s = v.s, S = ph.S, spd = ph.spd, avf = Math.abs(ph.vf);
  if (ph.isP && !ph.ai) {
    const u = shapeSteer(ph, h);
    // full lock asks for a yaw rate the tyres can hold with a margin: nearly all of the grip in town, less at motorway
    // speeds (a tap of the key at 150 km/h is a lane change, not a swerve), and never more than the rack
    const grip = latGrip(ph, S, avf), sk = clamp((avf - 14) / 28, 0, 1), aFull = grip * (0.95 - 0.1 * sk * sk * (3 - 2 * sk));
    const kin = avf > 1 ? Math.atan(S.wb * aFull / (avf * avf)) : s.steer;
    const dk = u * Math.min(s.steer, kin);
    // the turn this asks for: the stability control in chassis() holds the car to it
    ph.rDes = ph.vf * Math.tan(dk) / S.wb;
    // the wheels: that kinematic angle plus the slip the front tyres need to hold the turn
    const q = avf > 3 ? clamp(Math.abs(ph.rDes) * avf / grip, 0, 1) : 0;
    let tgt = dk + (dk > 0 ? 1 : -1) * q * S.apkF * 0.15;
    // counter-steer help: with the tail well out the front wheels drift toward the direction of travel (less while the
    // player steers, none on the handbrake or going backwards)
    const beta = avf > 2 ? Math.atan2(ph.vl, avf) : 0, ab = Math.abs(beta);
    if (ph.vf > 4 && ab > 0.1 && !ph.hb) {
      const k = (ph.dig ? 0.7 : 0.45) * TUNE.cs * ph.assistK * (1 - 0.6 * Math.abs(u)) * clamp(ph.hbT / 0.4, 0, 1);
      tgt += (beta - (beta > 0 ? 0.1 : -0.1)) * k;
    }
    // holding a drift: the front wheels run close to the direction of travel, so they roll instead of scrubbing the speed
    // off, leaning into the corner a little and by what the wheel asks (the wheel itself sets the slip angle: chassis())
    if (ph.drift > 0 && ph.vf > 4) tgt += (beta * DRIFT.cs + u * DRIFT.bias - tgt) * ph.drift;
    tgt = clamp(tgt, -s.steer, s.steer);
    // the rack: quick, so the keys' shaping is what the driver feels
    const st0 = +v.steer || 0, rate = 9;
    const st = st0 + clamp(tgt - st0, -rate * h, rate * h);
    v.steer = st; ph.steer = st;
    return;
  }
  const q = spd / 21, steerMax = s.steer / (1 + q * q);
  const tgt = ph.steerIn * steerMax; let st = +v.steer || 0;
  const k = Math.abs(tgt) > Math.abs(st) && Math.sign(tgt) === Math.sign(st || tgt) ? 9 : 11;
  st += (tgt - st) * (1 - Math.exp(-k * h)); v.steer = st; ph.steer = st;
}
// bikes: the rider leans into the turn at a limited roll rate and the bars hold the turn the lean asks for, so the yaw
// follows the lean (the counter-steer delay). AI riders keep direct steering.
function bikeSteering(ph, h) {
  const v = ph.v, s = v.s, S = ph.S, avf = Math.abs(ph.vf), dir = ph.vf >= 0 ? 1 : -1;
  if (!ph.isP || ph.ai) { steering(ph, h); return; }
  const u = shapeSteer(ph, h);
  const maxLean = Math.min(0.86, Math.atan(S.muLat * ph.tGrip * 0.92)), slowK = clamp((avf - 1.5) / 7, 0, 1);
  const want = -u * maxLean * slowK; // (a positive roll leans right: steering left leans left)
  // roll: a quick lean-in at town speeds, more deliberate flat out
  const rate = 3.4 - 1.2 * clamp(avf / 45, 0, 1);
  const dl = want - ph.lean; ph.lean += clamp(dl * (1 - Math.exp(-10 * h)), -rate * h, rate * h);
  const lean = ph.lean;
  ph.bikeYaw = avf > 2 ? -dir * GRAV * Math.tan(lean) / avf : 0;
  // bars: the steer that holds this lean's turn, blended into direct steering at walking pace
  const kin = avf > 2 ? Math.atan(S.wb * GRAV * Math.tan(Math.abs(lean)) / (avf * avf)) * (lean < 0 ? 1 : -1) * dir : 0;
  const direct = u * s.steer;
  const tgt = clamp(kin * slowK + direct * (1 - slowK), -s.steer, s.steer);
  const st0 = +v.steer || 0, st = st0 + clamp(tgt - st0, -3 * h, 3 * h);
  v.steer = st; ph.steer = st;
}
// engine and automatic gearbox (shift points follow the throttle, kick-down, a slipping clutch off the line), reverse
function drivetrain(ph, h) {
  const S = ph.S, v = ph.v, s = v.s, W = ph.w, thr = ph.thr;
  let wv = 0, gv = 0, nd = 0; // driven wheels: tread speed (with wheelspin) and ground speed
  for (let i = 0; i < W.length; i++) { const w = W[i]; if (!w.drv) continue; wv += w.ws; gv += w.contact ? w.vlong : w.ws; nd++; }
  wv /= nd || 1; gv /= nd || 1; ph.nd = nd || 1;
  let driveF = 0;
  const G0 = S.gears, top = s.top * ph.tTop, P = S.P * ph.tPow * ph.tTop;
  if (thr < 0) {
    // reverse: one low gear, capped at a believable backing-up speed
    ph.rev = true; const vr = Math.max(0, -wv), tr = Math.min(top * 0.3, 14); driveF = thr * P / (0.85 * G0[0] * top) * 0.75 * (vr < tr ? 1 - (vr / tr) * (vr / tr) : 0);
    ph.x = clamp(vr / (tr * 1.05), 0.15, 1); ph.vGear = tr * 1.05;
  } else {
    ph.rev = false;
    let g = ph.gear; const xg = Math.abs(gv) / (G0[g - 1] * top), xw = Math.abs(wv) / (G0[g - 1] * top);
    if (ph.shiftT > 0) ph.shiftT -= h; if (ph.lockT > 0) ph.lockT -= h;
    if (ph.shiftT <= 0 && ph.lockT <= 0) {
      // up near the redline flat out, early when cruising; down when it labours, or kick-down for a hard push
      const upAt = thr > 0.05 ? 0.58 + 0.38 * thr : 0.5;
      if (g < G0.length && (xg > upAt || xw > 0.97 && xg > 0.62 && thr > 0.05)) { ph.gear = g + 1; ph.shiftT = S.shiftT / ph.tShift; ph.lockT = 0.6; }
      else if (g > 1) { const xl = Math.abs(gv) / (G0[g - 2] * top); if (xl < 0.8 && (xg < 0.3 || ph.brake > 0.2 && xl < 0.72 || thr > 0.85 && xl < 0.72 && xg < 0.6)) { ph.gear = g - 1; ph.shiftT = S.shiftT * 0.4 / ph.tShift; ph.lockT = 0.45; } }
    }
    g = ph.gear; const x = Math.abs(wv) / (G0[g - 1] * top);
    ph.vGear = G0[g - 1] * top;
    const launch = thr > 0.05 && g === 1 ? 0.28 + 0.32 * thr : 0.15; // the clutch slips off the line
    const xe = Math.max(x, launch);
    // (a transmission upgrade: closer ratios pull harder through the middle of the range, and shifts are quicker)
    const rr = clamp(Math.abs(gv) / top, 0, 1), close = 1 + (ph.tShift - 1) * 4 * rr * (1 - rr);
    if (thr > 0 && ph.shiftT <= 0 && x < 1.0) driveF = thr * P / (0.85 * G0[g - 1] * top) * torque(xe) * ph.dmgK * close;
    ph.x = thr > 0.05 ? Math.max(xe, x) : Math.max(x, 0.12);
  }
  if (!ph.engineOn || !ph.alive) { driveF = 0; ph.x = 0; }
  // wheelie control: the rider (or the bike's electronics) eases off as the front comes up, unless they want it up
  if (S.bike && driveF > 0) { const pitch = -Math.asin(clamp(ph.fy, -1, 1)), lim = ph.wheelieIn ? -0.5 : -0.05; if (pitch < lim) driveF *= clamp(1 + (pitch - lim) * 7, 0.08, 1); }
  ph.driveF = driveF;
  // the engine and gearbox add to a driven wheel's inertia, most in the low gears
  const gi = ph.rev ? 1 : ph.gear;
  for (let i = 0; i < W.length; i++) { const w = W[i]; w.J = S.Jw * (w.drv ? 1 + 1.2 * G0[0] / G0[gi - 1] : 1); }
}
// suspension: a wheel-profile shape cast per wheel, preloaded spring, bump / rebound damper, progressive bump stop,
// anti-roll bars
function suspension(ph, h) {
  const b = ph.body, S = ph.S, W = ph.w, bike = S.bike, prof = ph.isP || bike ? PROF : PROF_AI, np = prof.length, mid = np >> 1;
  const ax = ph.ax, ay = ph.ay, az = ph.az, Ux = ph.Ux, Uy = ph.Uy, Uz = ph.Uz, fx = ph.fx, fy = ph.fy, fz = ph.fz, st = ph.steer;
  let nG = 0, nearStep = false, maxX = 0, kerb = 0;
  const tiltOk = Uy > 0.35; ph.tiltOk = tiltOk;
  const rd = ph.rideDrop, kS = ph.tSusp, cS = Math.sqrt(kS); // tuning: ride height and spring / damper rates
  const tn = Math.tan(st), stopX = 0.07; // bump-stop travel past the bump figure
  for (let i = 0; i < W.length; i++) {
    const w = W[i], tsv = ph.ts ? ph.ts[i] || 0 : 0, r = ph.gone[i] ? w.r * 0.42 : w.r * (tsv ? (tsv >= 2 ? 0.7 : 0.84) : 1); // a lost wheel: the corner rides on its hub
    w.xp = w.x; w.was = w.contact; w.contact = false; w.N = 0;
    // steer angle per wheel (Ackermann on the front axle)
    if (w.front && !bike) { if (Math.abs(tn) > 1e-4) { const R = S.wb / tn; w.steer = Math.atan(S.wb / (R - (w.lx > 0 ? 1 : -1) * S.track / 2)); } else w.steer = 0; }
    else w.steer = w.front ? st : 0;
    // hub at rest, in world space
    const ly = w.r + rd - S.cgH;
    const hx = b.x + ax * w.lx + Ux * ly + fx * w.lz, hy = b.y + ay * w.lx + Uy * ly + fy * w.lz, hz = b.z + az * w.lx + Uz * ly + fz * w.lz;
    if (!tiltOk) { w.x = -S.droop; w.yRender = w.r + rd - S.droop; continue; }
    const cs = Math.cos(w.steer), sn = Math.sin(w.steer);
    let dx = ax * sn + fx * cs, dz = az * sn + fz * cs; { const l = Math.sqrt(dx * dx + dz * dz) || 1; dx /= l; dz /= l; }
    w.hdx = dx; w.hdz = dz;
    // wheel-profile shape cast: the hub must clear every sample of the ground under the tyre's circle
    let yreq = -1e9, bk = 0, gb = 0, g0 = 0;
    const hmax = hy + S.bump + stopX + 0.12;
    for (let k = 0; k < np; k++) {
      const o = prof[k] * r, g = groundAt(b, hx + dx * o, hz + dz * o, hmax);
      if (k === mid) g0 = g;
      const y = g + Math.sqrt(r * r - o * o);
      if (y > yreq) { yreq = y; bk = o; gb = g; }
    }
    if (gb - g0 > r * 0.62) nearStep = true; // too tall to roll over: the body meets it
    // a tyre sliding sideways into a kerb cannot climb it: it stays on the low side and trips (see tyres())
    if (w.tripT > 0 && gb > w.gPrev + 0.05) { yreq -= gb - w.gPrev; gb = w.gPrev; bk = 0; } else w.gPrev = gb;
    const sx = (hy - yreq) / Uy; // extension below the rest position
    if (sx > S.droop) { w.x = -S.droop; w.yRender = w.r + rd - S.droop; continue; }
    let xc = -sx; if (xc > S.bump + stopX) xc = S.bump + stopX; w.x = xc; if (xc > maxX) maxX = xc;
    w.contact = true; nG++;
    // contact point and normal (on a kerb edge the normal leans back toward the hub)
    const cx = hx + dx * bk, cz = hz + dz * bk, cy = gb;
    let nx = 0, ny = 1, nz = 0;
    if (bk !== 0) { nx = hx - cx; ny = (hy - Uy * sx) - cy; nz = hz - cz; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l; }
    w.cx = cx; w.cy = cy; w.cz = cz; w.nx = nx; w.ny = ny; w.nz = nz;
    if (--w.surfT <= 0) { w.surfT = 6; w.surf = surfaceAt(cx, cz); }
    w.yRender = w.r + rd + Math.min(xc, S.bump + 0.02);
    // compression rate: step to step while the tyre stays down (kerbs, bumps); on first touch from the hub's own speed,
    // so a landing loads the springs without a one-step spike
    let xdot;
    if (w.was) xdot = clamp((w.x - w.xp) / h, -6, 6);
    else { const rx = hx - b.x, ry = hy - b.y, rz = hz - b.z, hvx = b.vx + b.wy * rz - b.wz * ry, hvy = b.vy + b.wz * rx - b.wx * rz, hvz = b.vz + b.wx * ry - b.wy * rx; xdot = clamp(-(hvx * Ux + hvy * Uy + hvz * Uz), -6, 9); }
    if (w.was && xdot > 0.9) kerb = Math.max(kerb, xdot);
    const k = w.k * kS, c = w.c * cS;
    let F = w.static + k * w.x + (xdot > 0 ? c : c * 1.45) * xdot;
    // bump stop: a stiff, progressive rubber that soaks up a hard hit (strong damping on the way in, little spring
    // force handed back on the way out, so a ramp or a kerb doesn't fire the car into the air)
    const excess = xc - S.bump;
    if (excess > 0) { const e = Math.min(excess, stopX), q = e / stopX; F += k * (2 + 10 * q) * e * (xdot > 0 ? 1 : 0.35) + c * (xdot > 0 ? 2.2 + 4 * q : 0.6) * xdot; }
    // a tyre on the ground keeps some load through fast rebound (the unsprung mass follows the road), fading out as the
    // wheel reaches full droop
    const floor = w.static * 0.25 * clamp((w.x + S.droop) / S.droop, 0, 1);
    w.Fs = clamp(F, floor, w.static * 16);
  }
  // anti-roll bars, with roll damping of their own (the bar adds roll stiffness, so without it the body would rock back
  // past level when a turn ends)
  if (!bike) for (let a = 0; a < 2; a++) {
    const L = W[a * 2], R = W[a * 2 + 1], k = (a === 0 ? 1.0 : S.drive === 'f' ? 0.75 : 0.55) * L.k * kS * S.ar;
    let d = (L.x - R.x) * k;
    if (L.contact && R.contact && L.was && R.was) d += clamp(((L.x - L.xp) - (R.x - R.xp)) / h, -3, 3) * L.c * cS * 0.9 * S.ar;
    if (L.contact) L.Fs += d; if (R.contact) R.Fs -= d;
  }
  let sumN = 0; for (let i = 0; i < W.length; i++) { const w = W[i]; w.N = w.contact ? Math.max(0, w.Fs) : 0; sumN += w.N; }
  ph.nGround = nG; ph.nearStep = nearStep; ph.maxX = maxX; ph.sumN = sumN;
  if (kerb > ph.kerbHit && ph.spd > 3) ph.kerbHit = kerb;
}
// tyres: each wheel's speed is stepped against drive, brakes and the tyre; slip ratio and slip angle share one curve
// (combined slip); differential, ABS, handbrake, traction help, kerb trips
function tyres(ph, h) {
  const b = ph.body, S = ph.S, W = ph.w, bike = S.bike, ai = ph.ai, thr = ph.thr, brake = ph.brake, hb = ph.hb;
  const ax = ph.ax, ay = ph.ay, az = ph.az, fx = ph.fx, fy = ph.fy, fz = ph.fz, wetK = ph.wetK, stun = ph.stun;
  const lowK = clamp(1 - (ph.spd - 1.2) / 2.5, 0, 1);
  // differential: each driven wheel gets its share; an open diff gives both sides the same (the light one spins up),
  // a limited-slip one passes drive from the faster wheel to the slower
  const dF = ph.dF, driveF = ph.driveF; dF[0] = dF[1] = dF[2] = dF[3] = 0;
  for (let i = 0; i < W.length; i++) if (W[i].drv && !(hb && !W[i].front && !bike)) dF[i] = driveF * W[i].share; // (on the handbrake the clutch is in for the rear wheels)
  if (!bike && driveF !== 0 && S.lsd > 0) {
    for (let a = 0; a < 2; a++) {
      const L = W[a * 2], R = W[a * 2 + 1]; if (!L.drv) continue;
      const half = Math.abs(dF[a * 2]), tr = clamp((L.ws - R.ws) * S.m * 0.6, -S.lsd * half, S.lsd * half);
      dF[a * 2] -= tr; dF[a * 2 + 1] += tr;
    }
  }
  let slipMax = 0, slideSum = 0;
  const lockable = ph.driverless && (ph.parked || ph.handbrake);
  // the player's traction help: off the line and in a straight line the driven tyres are held near their peak (a chirp,
  // not a smoky crawl); with the wheel turned or the tail out they may spin up a little for a lively tail, never so far
  // that holding the gas through a bend snaps the car round
  const turnK = clamp(Math.abs(ph.steerU) * 1.3 + Math.abs(ph.vl) / Math.max(4, Math.abs(ph.vf)) * 2, 0, 1);
  const tcK = ai ? 1.0 : (1.15 + (S.tc * (ph.thrDig ? 1 : 1.15) - 1.2) * turnK * (ph.thrDig ? 0.2 : 0.3)) * (ph.assistK < 1 ? 1.6 : 1);
  let gkS = 0, gkN = 0;
  for (let i = 0; i < W.length; i++) {
    const w = W[i], Fd = dF[i];
    w.locked = false; w.spinning = false; w.fx = 0; w.fy = 0; w.sliding = 0;
    const wantBrake = brake * S.brakeF * ph.tBrake * (w.front ? S.brakeBias * (bike ? ph.stopK : 1) : 1 - S.brakeBias) * (bike ? 1 : 0.5);
    if (!w.contact) {
      // off the ground the wheel spins free: drive spins it up (to the limiter), brakes stop it, bearings slow it
      let ws = w.ws + h * Fd / w.J; const bk = h * (wantBrake + (hb && !w.front ? S.m * 4 : 0)) / w.J;
      if (Math.abs(ws) <= bk) ws = 0; else ws -= (ws > 0 ? 1 : -1) * bk;
      ws *= Math.exp(-0.5 * h); if (w.drv && Math.abs(ws) > ph.vGear * 1.03) ws = (ws > 0 ? 1 : -1) * ph.vGear * 1.03;
      w.ws = ws; w.vlong = ph.vf; continue;
    }
    const N = w.N, nx = w.nx, ny = w.ny, nz = w.nz, cx = w.cx, cy = w.cy, cz = w.cz;
    { const ts = ph.ts ? ph.ts[i] || 0 : 0; gkS += (SURF_MU[w.surf] ?? 1) * (ts ? (ts >= 2 ? 0.3 : 0.5) : ph.burst ? 0.7 : 1) * (1 - stun * 0.55); gkN++; } // (for the player's steering)
    // wheel frame on the ground plane
    const cs = Math.cos(w.steer), sn = Math.sin(w.steer);
    let dx = ax * sn + fx * cs, dy = ay * sn + fy * cs, dz = az * sn + fz * cs;
    const dn = dx * nx + dy * ny + dz * nz; dx -= nx * dn; dy -= ny * dn; dz -= nz * dn; { const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; dx /= l; dy /= l; dz /= l; }
    const lx = ny * dz - nz * dy, ly = nz * dx - nx * dz, lz = nx * dy - ny * dx; // left
    const rx = cx - b.x, ry = cy - b.y, rz = cz - b.z;
    const pvx = b.vx + b.wy * rz - b.wz * ry, pvy = b.vy + b.wz * rx - b.wx * rz, pvz = b.vz + b.wx * ry - b.wy * rx;
    const vlong = pvx * dx + pvy * dy + pvz * dz, vlat = pvx * lx + pvy * ly + pvz * lz, avl = Math.abs(vlong);
    w.vlong = vlong; w.vlat = vlat;
    const mu = gripOf(ph, S, w, wetK, stun) * (w.front ? 1 : S.rearMu) * (hb && !w.front && !bike && w.ws === 0 ? 0.6 : 1) * (!w.front && ph.drift > 0 ? 1 - DRIFT.rear * ph.drift : 1), muY = mu * S.muLat * N, muX = mu * S.muLong * N;
    const mL = b.effMass(cx, cy, cz, lx, ly, lz) * (bike ? 0.9 : 0.5), mX = b.effMass(cx, cy, cz, dx, dy, dz) * (bike ? 0.9 : 0.5);
    let Fx = 0, Fy = 0;
    const sgl = vlong < 0 ? -1 : 1;
    // an empty parked car has its wheels locked (pushing it drags the tyres); a lost wheel's hub scrapes the road
    const gone = ph.gone[i], locked = gone || (lockable && avl > 0.05);
    if (locked) {
      w.locked = true; const sv = Math.sqrt(vlong * vlong + vlat * vlat) || 1e-6, f = gone ? 0.45 * N : mu * S.muLat * S.slide * N * (bike ? 0.9 : 1);
      const kf = gone ? Math.min(f / sv, (mX < mL ? mX : mL) / h) : f / sv; // (at a crawl it holds rather than jitters)
      Fx = -vlong * kf; Fy = -vlat * kf; w.sliding = sv; w.ws = 0;
    } else {
      const vden = avl > 2.5 ? avl : 2.5, vref = avl > 3 ? avl : 3, tA = vlat / vref, apk = w.front ? S.apkF : S.apkR, kpk = S.kpk;
      const sy = tA / apk;
      // handbrake: enough to lock the rear wheels of a car (a bike's rear just drags); engine braking through the drive
      const hbF = hb && !w.front && avl > 0.3 ? (bike ? 0.55 : 1.8) * muX : 0;
      const Feb = thr === 0 && w.drv && ph.engineOn && ph.alive && avl > 0.3 && !ph.rev ? S.ebrake / ph.nd * Math.min(1, avl / 3) : 0;
      // 1) wheel speed, stepped implicitly against the tyre's slope (stable at any speed)
      let ws = w.ws;
      { const sx = (ws - vlong) / vden / kpk, sl = Math.sqrt(sx * sx + sy * sy), F0 = sl > 1e-6 ? muX * curve(sl, S.slide) / sl * sx : 0;
        const Kx = 1.5 * muX / (kpk * vden) * (sl < 1 ? 1 : 0.12), den = w.J + h * Kx;
        ws += h * (Fd - F0 - (ws > 0 ? Feb : ws < 0 ? -Feb : 0)) / den;
        // brakes take wheel speed toward zero (and hold it there)
        const bk = h * (wantBrake + hbF) / den;
        if (bk > 0) { if (Math.abs(ws) <= bk) ws = 0; else ws -= (ws > 0 ? 1 : -1) * bk; }
      }
      // ABS on the service brake: the front treads are held at their peak slip, the rears well short of it (EBD), so a
      // car braking hard keeps its line and can still be steered; never locked (the handbrake is not ABS)
      if (wantBrake > 0 && !hbF && avl > 1) { const lim = (w.front || bike ? 1.05 : 0.55) * kpk * vden; if (vlong > 0 && ws < vlong - lim) { ws = vlong - lim; ph.absT = 0.12; } else if (vlong < 0 && ws > vlong + lim) { ws = vlong + lim; ph.absT = 0.12; } }
      // traction: AI cars keep the driven tyres at their peak; the player's help lets them spin up past it (burnouts,
      // power slides) but not run away
      if (w.drv && Fd !== 0) { const cap = tcK * kpk * vden; if (Fd > 0 && ws > vlong + cap) ws = vlong + cap; else if (Fd < 0 && ws < vlong - cap) ws = vlong - cap; }
      if (w.drv && Math.abs(ws) > ph.vGear * 1.04 && thr !== 0) ws = (ws > 0 ? 1 : -1) * ph.vGear * 1.04;
      w.ws = ws;
      // 2) the tyre force at the new wheel speed: slip ratio and slip angle on one curve (combined slip)
      const sx = (ws - vlong) / vden / kpk, sl = Math.sqrt(sx * sx + sy * sy);
      if (sl > 1e-6) { const f = curve(sl, S.slide) / sl; Fx = muX * f * sx; Fy = -muY * f * sy; }
      w.kap = sx * kpk; w.slipA = Math.atan(tA);
      w.spinning = w.drv && sx > 1.8 && Fd > 0; w.locked = (ws === 0 && avl > 0.6) || sx < -3;
      if (sl > 1.25) w.sliding = Math.sqrt((ws - vlong) * (ws - vlong) + vlat * vlat);
      // rolling resistance (a flat tyre or bare rim drags, so the car pulls to that side; sand and grass drag too)
      { const ts = ph.ts ? ph.ts[i] || 0 : 0; Fx -= sgl * (ts ? (ts >= 2 ? 0.32 : 0.16) : S.rr + (SURF_RR[w.surf] || 0)) * N * Math.min(1, avl); }
      // hold at a standstill (brake, handbrake, or simply stopped in gear)
      if (thr === 0 && (avl < 0.45 || (brake > 0.05 || hb) && avl < 0.7)) { Fx = clamp(-vlong * mX / h, -muX, muX); w.ws = vlong + Fx * h / mX; }
    }
    // never more sideways impulse than it takes to stop that tyre sliding (keeps the step stable)
    if (Fy * vlat < 0 && Math.abs(Fy * h) > Math.abs(vlat) * mL) Fy = -vlat * mL / h;
    if (lowK > 0 && !locked) Fy += (-vlat * mL / h - Fy) * lowK * 0.6;
    if (Fx * vlong < 0 && Math.abs(Fx * h) > avl * mX && !(dF[i] && thr > 0)) Fx = -vlong * mX / h;
    w.fx = Fx; w.fy = Fy;
    b.addForce(dx * Fx + lx * Fy + nx * N, dy * Fx + ly * Fy + ny * N, dz * Fx + lz * Fy + nz * N, cx, cy, cz);
    const sl = w.sliding;
    if (sl > slipMax) slipMax = sl; slideSum += sl;
    // kerb trip: a tyre sliding sideways into a step. The kerb face stops the wheel (up to what the tyre and rim can
    // take), the body pivots over it: a fast enough slide into a kerb rolls the car.
    if (w.tripT > 0) w.tripT -= h;
    if (!bike && Math.abs(vlat) > 1.2 && Math.abs(vlat) > Math.abs(vlong) * 0.5) {
      const sg = vlat > 0 ? 1 : -1, gs = groundHeight(cx + lx * sg * 0.24, cz + lz * sg * 0.24), step = gs - cy;
      if (step > 0.06 && step < 0.6) {
        const tilt = step < w.r * 0.5 ? 0.3 : 0.12, c = Math.cos(tilt), sN = Math.sin(tilt);
        const k = WORLD.contact(b, null, cx + lx * sg * 0.1, cy + Math.min(step, 0.12), cz + lz * sg * 0.1, -lx * sg * c, sN, -lz * sg * c, 0.0, 0.35, 0, CONTACT_KIND.KERB, null);
        k.jmax = S.m * GRAV * S.ssf * TRIP_K * h; w.kerbT = 0.3; w.tripT = 0.12;
      }
    }
  }
  ph.slip = slipMax; ph.slideAmt = slideSum / W.length;
  if (gkN) ph.gripK += (gkS / gkN - ph.gripK) * (1 - Math.exp(-8 * h));
}
// chassis: aero drag and downforce, stability (firm for AI drivers, light for the player), air control, righting
function chassis(ph, h) {
  const v = ph.v, b = ph.body, S = ph.S, bike = S.bike, ai = ph.ai, hb = ph.hb, nG = ph.nGround;
  // yaw is about the body's up axis (for a leaning bike, the upright frame's: the lean is the rider's)
  const ux = bike ? ph.Ux : ph.ux, uy = bike ? ph.Uy : ph.uy, uz = bike ? ph.Uz : ph.uz, fx = ph.fx, fy = ph.fy, fz = ph.fz, ex = ph.ex, ey = ph.ey, ez = ph.ez, vf = ph.vf, avf = Math.abs(vf), stun = ph.stun;
  const sp2 = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
  if (sp2 > 1) {
    const d = S.cd / (ph.tTop * ph.tTop) * Math.sqrt(sp2) * (ph.inWater ? 0 : 1); b.fx -= b.vx * d; b.fy -= b.vy * d; b.fz -= b.vz * d;
    // downforce, shared 40 / 60 front / rear so it steadies the tail at speed
    if (nG && S.cl > 0) { const dn = S.cl * vf * vf, pf = S.zf - S.comZ, pr = S.zr - S.comZ; b.addForce(-ux * dn * 0.4, -uy * dn * 0.4, -uz * dn * 0.4, b.x + fx * pf, b.y + fy * pf, b.z + fz * pf); b.addForce(-ux * dn * 0.6, -uy * dn * 0.6, -uz * dn * 0.6, b.x + fx * pr, b.y + fy * pr, b.z + fz * pr); }
  }
  const lowK = clamp(1 - (ph.spd - 1.2) / 2.5, 0, 1);
  const wyb = b.wx * ux + b.wy * uy + b.wz * uz; // yaw rate about the body's up axis
  if (nG >= (bike ? 1 : 3) && ph.tiltOk) {
    const yawK = vf * Math.tan(ph.steer) / S.wb;
    let tq = 0;
    if (ai || bike) {
      // (the yaw an AI driver asks for stays inside what its tyres can really hold: the grip, not the type's old figure)
      const maxYaw = (S.muLat * ph.tGrip * ph.wetK * GRAV * 0.95 + S.cl * avf * avf / S.m * S.muLat * 0.5) / Math.max(avf, 5) * (hb && ai ? 1.7 : 1);
      let want = bike && !ai ? ph.bikeYaw : clamp(yawK * (hb && ai ? 1.45 : 1), -maxYaw, maxYaw);
      // roll stability for AI in tall vehicles: never ask for more lateral g than the body can take
      if (ai && S.tall) { const lim = S.ssf * GRAV * 0.75 / Math.max(avf, 5); want = clamp(want, -lim, lim); }
      let assist;
      if (!ai) assist = 30 * (1 - stun * 0.5); // a rider holds a bike's line
      else assist = 9 * (1 - stun) * (1 - stun) * (G.time - b.touchT < 0.6 ? 0.3 : 1); // a car being shoved cannot be held straight
      if (ph.driverless || !ph.alive) assist = 0; // nobody at the wheel: nothing holds the car straight
      // a rider braking hard keeps the bike pointing straight (a light rear wheel has no grip to do it)
      if (bike && ph.brake > 0.2) { const rl = ph.w[1].contact ? 1 : 3; assist += 4 * ph.brake * rl; }
      const lim = S.m * GRAV * S.muLat * S.wb * (bike ? 1.0 : 0.3);
      tq = clamp((want - wyb) * assist * S.Iy, -lim, lim) * (1 - lowK * 0.5);
    } else if (ph.alive && !ph.driverless && avf > 1.5) {
      // the player's car: a stability control that holds the yaw rate the steering asks for (ph.rDes, from steering()).
      // It takes the delay and the overshoot out of a turn-in, stops the car turning on once the key is let go, and
      // catches a slide before it becomes a spin. On the handbrake it stands back and helps the car pivot instead, then
      // comes back in over ~0.4 s, so a handbrake slide straightens out by itself.
      const grip = latGrip(ph, S, avf), rMax = grip / Math.max(avf, 3) * 1.05;
      let rDes = clamp(ph.rDes, -rMax, rMax);
      // a slide always comes back: with the tail out past ~11 deg the car is asked to rotate a little less than the
      // steering says, even with the keys held (the geometric slip of a slow, tight turn has the other sign)
      const beta = Math.atan2(ph.vl, avf), ab = Math.abs(beta);
      // ---- drift: a slide started on the handbrake is kept for as long as the throttle is down. The stability help,
      // the carving grip and the self-straightening all stand back (by ph.drift, 0..1) and the yaw is steered toward a
      // slip angle instead: about 24 deg hands-off, more with the wheel turned into the corner, less against it.
      // Lifting off, slowing to a walk or bringing the tail in below ~7 deg ends it, and the car straightens as before.
      {
        const thr = ph.thr, keep = thr > 0.2 && ph.vf > DRIFT.vMin && ab > (ph.drift > 0.5 ? 0.12 : 0.16) && ab < 1.25 && (ph.hbT < DRIFT.arm || ph.drift > 0.3) && !ph.hb && stun < 0.3;
        if (keep && ph.drift === 0) ph.driftV0 = Math.sqrt(sp2); // the speed the slide started at
        ph.drift = keep ? Math.min(1, ph.drift + h * 6) : Math.max(0, ph.drift - h * (thr > 0.2 ? 2.5 : 4));
        // a slide scrubs speed off faster than a road car's engine puts it back: part of it is carried (never past the
        // speed the slide began at), so a drift flows through the corner instead of dying in it
        if (ph.drift > 0 && thr > 0.2) { const sp = Math.sqrt(sp2); if (sp > 3 && sp < (ph.driftV0 || 0)) { const a = DRIFT.push * ph.drift * thr * Math.min(1, ab / 0.45) * S.m / sp; b.fx += b.vx * a; b.fz += b.vz * a; } }
      }
      const dr = ph.drift, bDot = clamp((beta - ph.beta0) / h, -6, 6); ph.beta0 = beta;
      if (ab > 0.2 && ph.vf > 4 && beta * wyb < 0) rDes += (beta > 0 ? 1 : -1) * (ab - 0.2) * 2.5 * clamp((ph.vf - 4) / 4, 0, 1) * (1 - dr);
      const back = clamp((ph.hbT - 0.05) / 0.4, 0, 1);
      // knocked by another car: let it be knocked; glancing off a wall: the glance (below) turns it away from the wall
      const shoved = G.time - (b.carT || -9) < 0.5 ? 0.35 : 1, glance = G.time - (b.glT || -9) < 0.6 ? 0.1 : clamp((G.time - (b.glT || -9) - 0.6) / 0.3, 0.1, 1);
      const on = (1 - stun) * ph.assistK * TUNE.esc * shoved * glance * clamp((avf - 1.5) / 3, 0, 1) * (ph.vf < 0 ? 0.5 : 1);
      tq = (rDes - wyb) * (ph.dig ? 11 : 8.5) * S.Iy * back * (1 - dr);
      if (dr > 0) {
        // beta' = (rate the path turns) - (rate the car turns): torque against the error in slip angle, damped by its rate
        const sg = beta < 0 ? -1 : 1, bT = sg * clamp(DRIFT.base - sg * ph.steerU * DRIFT.steer, DRIFT.min, DRIFT.max);
        tq += (DRIFT.kp * (beta - bT) + DRIFT.kd * bDot) * S.Iy * dr;
      }
      if (ph.hb && ph.vf > 3) {
        // the handbrake pivot: the car swings into the turn the steering asks for
        const rHb = rDes * 1.3 + ph.steerU * 0.6 * clamp(avf / 12, 0, 1);
        tq += (rHb - wyb) * 3.5 * S.Iy * (1 - back);
      }
      tq *= on;
      const lim = S.m * GRAV * S.muLat * S.wb * 0.4; tq = clamp(tq, -lim, lim);
      // carving grip: the body's sideways slide is pulled out at the centre of mass (no roll moment), up to carveA, so the
      // car's path follows its nose at speed the way it does in town. Not on the handbrake (or just after it), not while
      // knocked about, not in reverse.
      const cA = ph.vf > 4 && !ph.hb ? carveA(ph, S, avf) * on * back * (1 - dr) : 0;
      if (cA > 0) { const vl = b.vx * ex + b.vy * ey + b.vz * ez, cl = S.m * cA, F = clamp(-vl * S.m * 8, -cl, cl); b.fx += ex * F; b.fy += ey * F; b.fz += ez * F; }
    }
    b.tx += ux * tq; b.ty += uy * tq; b.tz += uz * tq;
    // at walking pace the car rolls where it points (no slip): follow the steering
    if (lowK > 0 && ph.hasDriver) { const dq = (yawK - wyb) * lowK * S.Iy * 10; b.tx += ux * dq; b.ty += uy * dq; b.tz += uz * dq; }
  }
  // glancing off a wall: once the body has bounced, a car that is still moving along the wall is turned to run along it
  // or a few degrees away (not dragged into it nose first) and eased off it, so a scrape keeps its momentum instead of
  // sticking. A head-on hit is left to the crash.
  if (ph.hasDriver && G.time - (b.glT || -9) < 0.6 && sp2 > 36 && ph.tiltOk) {
    const nx = b.glNx, nz = b.glNz, sp = Math.sqrt(sp2), vin = (b.vx * nx + b.vz * nz) / sp, fin = fx * nx + fz * nz;
    if (vin > -0.5 && Math.abs(fin) < 0.6 && ph.vf > 4) {
      const g = ex * nx + ez * nz, err = 0.09 - fin; // how a left turn moves the nose off the wall; aim ~5 deg away
      // (and the spin the corner hit started is damped: the car runs on along the wall rather than swapping ends)
      const wyg = b.wx * ux + b.wy * uy + b.wz * uz;
      const tq = ((err > 0 ? (g > 0 ? 1 : -1) * Math.min(err, 0.25) * 22 : 0) - wyg * 5) * S.Iy; b.tx += ux * tq; b.ty += uy * tq; b.tz += uz * tq;
      const out = vin * sp; if (out < 1.1) { const k = S.m * (1.1 - out) * 5; b.fx += nx * k; b.fz += nz * k; }
    }
  }
  // in the air (all vehicles): the car eases toward its flight path in pitch and toward level in roll, so a jump lands on
  // its wheels; a car tumbling from a crash keeps tumbling
  if (nG === 0 && ph.airT > 0.08 && !ph.inWater && b.groundT <= 0 && !ph.down) {
    const wx = b.wx, wy = b.wy, wz = b.wz, w2 = wx * wx + wy * wy + wz * wz;
    if (ph.uy > 0.3 && w2 < 16 && sp2 > 9) {
      const sp = Math.sqrt(sp2), pathP = Math.asin(clamp(b.vy / sp, -1, 1)), noseP = Math.asin(clamp(fy, -1, 1)); // + = up
      const wp = wx * ex + wy * ey + wz * ez, wr = wx * fx + wy * fy + wz * fz; // pitch rate (+ = nose down), roll rate
      const roll = Math.asin(clamp(ey, -1, 1));
      const kp = S.Ix * ((noseP - pathP) * 3.2 - wp * 1.6), kr = S.Iz * (-roll * 2.4 - wr * 1.4);
      b.tx += ex * kp + fx * kr; b.ty += ey * kp + fy * kr; b.tz += ez * kp + fz * kr;
    }
  }
  if (ph.isP && !ai && ph.alive) {
    // air control: steering rolls, the pad's stick pitches (forward = nose down); a little, so jumps can be landed.
    // (Holding the throttle through a jump leaves the pitch alone: the car levels itself toward its flight path.)
    if (nG === 0 && ph.airT > 0.12 && !ph.inWater && b.groundT <= 0 && !bike) {
      const kp = S.Ix * 2.0 * clamp(+v.airPitch || 0, -1, 1), kr = S.Iz * 1.8 * -ph.steerIn;
      b.tx += ex * kp + fx * kr; b.ty += ey * kp + fy * kr; b.tz += ez * kp + fz * kr;
    }
    // on its side or roof and stopped: steering or throttle rocks it back over toward its wheels
    if (!bike && ph.Uy < 0.55 && ph.spd < 4 && (b.groundT > 0 || nG > 0)) {
      ph.upT += h;
      if (ph.upT > 0.4 && (Math.abs(ph.steerIn) > 0.2 || Math.abs(ph.rawThr) > 0.2)) {
        const side = Math.abs(ey) > 0.25 ? -Math.sign(ey) : (Math.sign(ph.steerIn) || 1);
        const wr = b.wx * fx + b.wy * fy + b.wz * fz, k = S.Iz * (wr * side < 3 ? 26 : 0) * side;
        b.tx += fx * k; b.ty += fy * k; b.tz += fz * k;
        if (ph.Uy < 0.2) b.fy += S.m * GRAV * 0.35; // a shove off the roof edge
      }
    } else ph.upT = 0;
  }
}
function vehicleForces(ph, h) {
  gather(ph, h);
  if (ph.S.bike) bikeSteering(ph, h); else steering(ph, h);
  drivetrain(ph, h); suspension(ph, h); tyres(ph, h); chassis(ph, h);
  if (ph.S.bike && !ph.down) bikeForces(ph, h, ph.thr, ph.brake, ph.vf);
  waterForces(ph, h);
  // the body meets the ground itself only when it can (on its side, landing hard, past the bump stops, at a step)
  const S = ph.S; ph.body.skipTerrain = ph.tiltOk && ph.nGround >= (S.bike ? 2 : 3) && ph.maxX < S.bump + 0.055 && !ph.nearStep && !ph.down;
}
function bikeForces(ph, h, thr, brake, vf) {
  const v = ph.v, b = ph.body, S = ph.S, F = ph.w[0], R = ph.w[1];
  const ex = b.r0, ey = b.r3, ez = b.r6;
  // pitch angle (nose up negative) from the forward axis
  const pitch = -Math.asin(clamp(b.r5, -1, 1)), wp = b.wx * ex + b.wy * ey + b.wz * ez; // pitch rate about the left axis (+ = nose down)
  const frontUp = !F.contact && R.contact;
  if (frontUp && vf > 1) {
    // the rider shifts weight to hold the balance point (or to bring the front back down)
    const target = v.wheelieIn ? -0.42 : 0, k = S.Ix * (v.wheelieIn ? 9 : 14), c = S.Ix * 3.2;
    const tq = -k * (pitch - target) - c * wp; // about the left axis: + noses down
    b.tx += ex * tq; b.ty += ey * tq; b.tz += ez * tq;
  }
  if (v.wheelieIn && R.contact && thr > 0.6 && vf > 2 && vf < 22) { const tq = -S.m * GRAV * 0.14 * (1 - vf / 22); b.tx += ex * tq; b.ty += ey * tq; b.tz += ez * tq; }
  // stoppie limit: past ~25 degrees nose down the rider comes off the front brake a little
  if (!R.contact && F.contact && pitch > 0.35) { const tq = S.Ix * (pitch - 0.35) * 18 + wp * S.Ix * 2; b.tx += ex * -tq; b.ty += ey * -tq; b.tz += ez * -tq; }
  void brake;
}
// water: the body is four columns (one per corner); each floats by how much of it is under the surface. Air trapped
// in the cabin keeps the car up for a few seconds, then it floods and sinks.
function waterForces(ph, h) {
  const v = ph.v, b = ph.body, S = ph.S;
  if (b.y - S.cgH - 0.5 > WATER_Y + 2.5) { ph.waterT = 0; return; }
  let sub = 0;
  const V0 = S.m / 1000 * (S.bike ? 1.15 : 1.7) * Math.max(0.55, 1 - ph.waterT / 13), per = V0 * 1000 * GRAV / 4, H2 = S.hy * 2;
  for (let k = 0; k < 4; k++) {
    const lx = (k & 1 ? S.hx : -S.hx), lz = (k & 2 ? S.hz : -S.hz) + S.oz;
    // the lower end of this column (whichever way up the car is)
    const ya = b.wpy(lx, S.oy - S.hy, lz), yb = b.wpy(lx, S.oy + S.hy, lz), ly = (ya < yb ? -S.hy : S.hy) + S.oy;
    const px = b.wpx(lx, ly, lz), py = Math.min(ya, yb), pz = b.wpz(lx, ly, lz);
    const d = WATER_Y - py; if (d <= 0) continue;
    if (groundHeight(px, pz) > WATER_Y - 0.3) continue; // shallows: just the ground
    const f = per * Math.min(1, d / H2); sub++;
    b.addForce(0, f, 0, px, py, pz);
    // water drag at the column
    const k2 = 240 * S.m / 1500 * Math.min(1, d / H2 + 0.2); b.addForce(-b.pvx(px, py, pz) * k2, -b.pvy(px, py, pz) * k2 * 1.2, -b.pvz(px, py, pz) * k2, px, py, pz);
  }
  if (sub >= 2) { if (!v.inWater) v.enterWater(); ph.waterT += h; b.angDamp = 1.2; } else { if (sub === 0) ph.waterT = Math.max(0, ph.waterT - h); b.angDamp = 0.05; }
}

// ---------------------------------------------------------------- the manager: LOD, fixed step, sync, impacts
export class VehiclePhysics {
  constructor() {
    this.world = WORLD = new PhysWorld();
    this.world.onContact = (c) => this.onContact(c);
    this.acc = 0; this.alpha = 1; this.dyn = []; this.lodT = 0; this.ms = 0; this.msMax = 0; this.steps = 0; this.frameSteps = 0;
    this.world.preStep = (h) => this._pre(h);
    this.world.postStep = (h) => this._post(h);
    this.hitList = []; this.pending = []; // bodies with impacts this frame / crash events still building (records live on the bodies)
    this.extraPre = []; this.extraPost = [];
  }
  isDyn(v) { return !!(v.ph && v.ph.on); }
  // ---- kinematic -> rigid body
  makeDynamic(v) {
    if (v.ph && v.ph.on) return v.ph;
    const ph = v.ph || (v.ph = new VPhys(v)), b = ph.body, S = ph.S;
    // orientation from the kinematic pose (yaw + ground pitch / roll)
    b.setYPR(v.yaw, v.pitch || 0, v.roll || 0);
    const oy = S.cgH; // the COM sits cgH above the vehicle origin
    b.x = v.x + b.r1 * oy; b.y = (v.y || 0) + b.r4 * oy; b.z = v.z + b.r7 * oy;
    b.vx = v.vx || 0; b.vy = v.onGround === false ? v.vy || 0 : 0; b.vz = v.vz || 0; b.wx = 0; b.wy = v.angVel || 0; b.wz = 0;
    b.px = b.x; b.py = b.y; b.pz = b.z; b.pqx = b.qx; b.pqy = b.qy; b.pqz = b.qz; b.pqw = b.qw; b.cacheX = 1e9;
    const vf0 = (v.vx || 0) * Math.sin(v.yaw) + (v.vz || 0) * Math.cos(v.yaw);
    for (const W of ph.w) { W.x = 0; W.xp = 0; W.ws = vf0; W.yRender = W.r; }
    ph.steerU = 0; ph.lean = 0; ph.hbT = 9; ph.drift = 0; ph.upT = 0;
    b.sleeping = !v.awake && v.speed < 0.05; b.sleepT = 0;
    ph.on = true; ph.airT = 0; ph.gear = 1; this.world.add(b); this.dyn.push(v);
    v.vf = (v.vx || 0) * Math.sin(v.yaw) + (v.vz || 0) * Math.cos(v.yaw);
    this._syncOut(v, 1);
    return ph;
  }
  // rigid body -> kinematic (far away, settled, upright)
  makeKinematic(v) {
    const ph = v.ph; if (!ph || !ph.on) return; ph.on = false; this.world.remove(ph.body);
    const i = this.dyn.indexOf(v); if (i >= 0) this.dyn.splice(i, 1);
    this._syncOut(v, 1); v.onGround = true; v.vy = 0; v.lift = 0; v.bodyPitch = 0; v.bodyRoll = 0; v.pitchV = 0; v.rollV = 0;
  }
  remove(v) { if (v.ph && v.ph.on) this.makeKinematic(v); }
  // run two throwaway cars into each other far outside the city during loading, so the step is compiled before play
  // starts (the first rigid car otherwise costs a long frame)
  warmup(make) {
    const t0 = performance.now(), a = make('calder', 6000, 6000, Math.PI / 2), b = make('mesa', 6030, 6000.6, -Math.PI / 2);
    for (const v of [a, b]) { v.driver = { warm: true }; v.ai = { isDriverAI: true }; this.makeDynamic(v); v.ph.body.vx = Math.sin(v.yaw) * 12; }
    for (let i = 0; i < 360; i++) { for (const v of [a, b]) { v.throttle = 0.7; v.steerIn = Math.sin(i * 0.05) * 0.4; } this.world.step(STEP); this.world.report(); if (i % 2) { for (const v of this.dyn) this._syncOut(v, 1); this._impacts(); } }
    this.remove(a); this.remove(b); this.ms = 0; this.msMax = 0; this.steps = 0;
    return performance.now() - t0;
  }
  _wantDyn(v, d2) {
    if (v.isPlayer || v.inWater || v.ph && v.ph.down) return true;
    if (v.hidden) return false;
    const recent = G.time - v.lastHitT < 5 || v.ph && G.time - v.ph.contactT < 4;
    const QL = G.quality, dIn = QL && QL.dynIn ? QL.dynIn : DYN_IN, dOut = QL && QL.dynOut ? QL.dynOut : DYN_OUT; // (Lite: fewer rigid bodies around the player, lite.js; the player's car is always one)
    if (d2 < dIn * dIn) return true;
    if (v.ph && v.ph.on) {
      if (d2 < dOut * dOut) return true;
      const b = v.ph.body;
      if (b.r4 < 0.9 || v.ph.nGround < (v.ph.S.bike ? 2 : 4) && !b.sleeping) return d2 < 260 * 260; // not settled
      if (recent && d2 < 150 * 150) return true;
      if ((v.owner === 'police' && v.siren || v.mission && v.ai) && d2 < 140 * 140) return true;
      return false;
    }
    if ((v.owner === 'police' && v.siren || v.mission && v.ai) && d2 < 110 * 110) return true;
    return recent && d2 < 130 * 130;
  }
  // per frame, from Vehicles.update
  update(dt, list) {
    const t0 = performance.now(), P = G.player, cx = P ? P.x : 0, cz = P ? P.z : 0;
    // ---- level of detail
    this.lodT -= dt;
    if (this.lodT <= 0) {
      this.lodT = 0.25;
      for (let i = 0; i < list.length; i++) {
        const v = list[i], d2 = (v.x - cx) ** 2 + (v.z - cz) ** 2, want = this._wantDyn(v, d2);
        if (want && !(v.ph && v.ph.on)) this.makeDynamic(v); else if (!want && v.ph && v.ph.on) this.makeKinematic(v);
      }
    }
    // a kinematic car touching a rigid one wakes up
    for (let i = 0; i < list.length; i++) {
      const k = list[i]; if (k.ph && k.ph.on) continue;
      if ((k.x - cx) ** 2 + (k.z - cz) ** 2 > 180 * 180) continue;
      for (let j = 0; j < this.dyn.length; j++) { const d = this.dyn[j], dx = d.x - k.x, dz = d.z - k.z, rr = d.hl + k.hl + 1.5; if (dx * dx + dz * dz < rr * rr && Math.abs(d.y - k.y) < 3) { this.makeDynamic(k); break; } }
    }
    // ---- external changes since the last frame (scripts teleport cars, set speeds, flip them)
    for (let i = 0; i < this.dyn.length; i++) { const d = this.dyn[i]; this._syncIn(d); const b = d.ph.body; d.ph.v0x = b.vx; d.ph.v0y = b.vy; d.ph.v0z = b.vz; }
    // ---- fixed steps
    this.acc += dt; let n = Math.floor(this.acc / STEP + 1e-6);
    if (n > MAX_STEPS) { n = MAX_STEPS; this.acc = n * STEP; }
    for (let s = 0; s < n; s++) { this.world.step(STEP); this.world.report(); }
    this.acc -= n * STEP; this.frameSteps = n; this.steps += n;
    this.alpha = clamp(this.acc / STEP, 0, 1);
    // ---- write the interpolated pose back to the vehicles, fire impacts
    for (let i = 0; i < this.dyn.length; i++) this._syncOut(this.dyn[i], this.alpha);
    this._impacts();
    const ms = performance.now() - t0; this.ms = this.ms * 0.95 + ms * 0.05; this.msLast = ms; if (ms > this.msMax) this.msMax = ms;
  }
  _pre(h) {
    for (let i = 0; i < this.dyn.length; i++) { const v = this.dyn[i], ph = v.ph; if (ph.body.sleeping) { ph.nGround = ph.S.bike ? 2 : 4; continue; } vehicleForces(ph, h); }
    for (const f of this.extraPre) f(h);
  }
  _post(h) {
    for (let i = 0; i < this.dyn.length; i++) {
      const v = this.dyn[i], ph = v.ph, b = ph.body;
      if (b.sleeping) continue;
      // just put somewhere by a script: it settles out of whatever it was put into without being launched or rolled
      if (G.time - ph.teleT < 0.4) { b.wx *= 0.6; b.wz *= 0.6; if (b.vy > 1.5) b.vy = 1.5; }
      if (b.groundT > 0) b.groundT -= h;
      if (ph.nGround === 0 && b.groundT <= 0) { ph.airT += h; } else { if (ph.airT > 0.25) this._landed(v, ph); ph.airT = 0; }
      if (ph.S.bike) bikePost(ph, h);
      // visual wheel rotation
      for (const W of ph.w) { W.rot += W.ws / W.r * h; W.vlong = W.contact ? W.vlong : W.vlong * Math.exp(-0.3 * h); }
    }
    for (const f of this.extraPost) f(h);
  }
  _landed(v, ph) {
    v.lastAir = ph.airT; v.landedT = G.time; const imp = -ph.prevVy;
    if (imp > 3 && G.audio) G.audio.playAt('bump', v.x, v.y, v.z, clamp(imp / 12, 0.2, 0.8));
    // the suspension takes a normal landing; only a drop it cannot soak up hurts the car
    if (imp > 11) v.impact((imp - 8) * 1.1, v.x, v.z, null);
    if (ph.airT > 0.8 && imp > 8) v.stunT = Math.max(v.stunT || 0, 0.2);
    if (v.isPlayer && G.cam && imp > 3) G.cam.shake(clamp(imp / 26, 0.05, 0.45));
    if (v.isPlayer && G.rumble && imp > 2.5) G.rumble.pulse(clamp(imp / 14, 0.15, 0.9), clamp(imp / 10, 0.2, 1), 90 + Math.min(200, imp * 14));
    if (ph.S.bike && !ph.down && (imp > 11 || Math.abs(ph.lean) > 0.9)) bikeCrash(v, 'landing');
  }
  // ---- impulses from the solver -> damage, crush, sounds, police
  onContact(c) {
    const a = c.a, b = c.b; if (c.kind === CONTACT_KIND.KERB) { const ph = a.owner && a.owner.ph; if (ph) ph.kerbJ = (ph.kerbJ || 0) + c.jn; return; }
    if (c.kind === CONTACT_KIND.TERRAIN) { a.groundT = 0.08; if (c.jn > 0) this._hit(a, null, c.jn, c, a.kind === 'veh' ? 0.35 : 0.6); return; }
    a.touchT = G.time; if (b) { b.touchT = G.time; if (b.kind === 'veh' && a.kind === 'veh') { a.carT = G.time; b.carT = G.time; } }
    // a wall (not the ground): remember which way is out, for the glance (chassis)
    if (!b && c.kind === CONTACT_KIND.WORLD && a.kind === 'veh' && Math.abs(c.ny) < 0.6) { const l = Math.hypot(c.nx, c.nz) || 1; a.glT = G.time; a.glNx = c.nx / l; a.glNz = c.nz / l; }
    if (!b && c.other && c.other.def && G.propPhys) G.propPhys.onStaticHit(c.other, c.jn, c, a); // a lamp post leans
    this._hit(a, b, c.jn, c, c.kind === CONTACT_KIND.WORLD ? 1 : 1.25);
    if (b) this._hit(b, a, c.jn, c, 1.25);
  }
  _hit(body, other, J, c, k) {
    let e = body.hitRec; if (!e) e = body.hitRec = { J: 0, max: 0, px: 0, py: 0, pz: 0, nx: 0, nz: 0, other: null, k: 1, scrape: 0, wall: false, live: false, ev: 0, evN: 0, quiet: 0, epx: 0, epz: 0, eOther: null, eMax: 0, pend: false };
    if (!e.live) { e.live = true; e.J = 0; e.max = 0; e.other = null; e.scrape = 0; e.wall = false; this.hitList.push(body); }
    e.J += J * k; if (J > e.max) { e.max = J; e.px = c.px; e.py = c.py; e.pz = c.pz; e.nx = c.nx; e.nz = c.nz; e.other = other; e.k = k; e.wall = !other && c.kind === CONTACT_KIND.WORLD; }
    if (!other && c.kind === CONTACT_KIND.WORLD) { const tvx = body.vx - c.nx * (body.vx * c.nx + body.vz * c.nz), tvz = body.vz - c.nz * (body.vx * c.nx + body.vz * c.nz); e.scrape = Math.max(e.scrape, Math.sqrt(tvx * tvx + tvz * tvz)); }
  }
  // A crash is one event even when the solver spreads its impulse over a few steps (and frames): the change of speed
  // is summed while it lasts, then handed to the damage, crush and sound hooks once.
  _impacts() {
    const HL = this.hitList, PE = this.pending;
    for (let hi = 0; hi < HL.length; hi++) {
      const body = HL[hi], e = body.hitRec; e.live = false;
      const v = body.kind === 'veh' ? body.owner : null;
      if (!v) { if (body.onImpact) body.onImpact(e); continue; }
      v.ph.contactT = G.time;
      if (e.scrape > 1.5 && v.isPlayer && G.audio && G.audio.scrape) G.audio.scrape(v, e.scrape);
      // change of speed this frame: the contact impulses, but never more than the body's own change of velocity
      // (a car wedged between surfaces that push opposite ways takes big impulses that cancel: not a crash)
      const ph = v.ph, ddx = body.vx - ph.v0x, ddy = body.vy - ph.v0y, ddz = body.vz - ph.v0z;
      const dv = Math.min(e.J / body.m, Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz) * 1.3 + 0.5);
      if (dv > 0.6) {
        e.ev += dv; e.evN++; e.quiet = 0; if (e.max > e.eMax) { e.eMax = e.max; e.epx = e.px; e.epz = e.pz; e.eOther = e.other; }
        if (!e.pend) { e.pend = true; PE.push(body); }
      }
    }
    HL.length = 0;
    for (let i = PE.length - 1; i >= 0; i--) {
      const body = PE[i], e = body.hitRec, v = body.owner;
      e.quiet++;
      if (e.quiet < 2 && e.evN < 4) continue; // wait one quiet frame (or four frames of contact) before firing
      PE.splice(i, 1); e.pend = false;
      const dv = e.ev, ov = e.eOther && e.eOther.kind === 'veh' ? e.eOther.owner : null;
      e.ev = 0; e.evN = 0; e.eMax = 0; const other = e.eOther; e.eOther = null;
      if (v.removed || dv <= 2.2 || G.time - v.ph.teleT < 0.4) continue;
      v.impact(dv, e.epx, e.epz, ov || (other && other.owner && other.owner.isPropBody ? { mass: other.m / 1000 } : null));
      if (ov) { if (!ov.awake) ov.wake(); v.awake = true; }
      if (G.police && ov && dv > 4 && v.isPlayer) { if (ov.owner === 'police') G.police.crime('hitCop', ov.x, ov.z); else if (ov.driver) G.police.crime('hitCar', e.epx, e.epz); }
      if (v.ph && v.ph.S.bike && !v.ph.down && dv > 7.5) bikeCrash(v, 'impact');
    }
  }

  // ---- pose sync
  _syncIn(v) {
    const ph = v.ph, b = ph.body, s = ph.sync; if (!s) return;
    let moved = false;
    // a body that has gone non-finite would freeze the car and carry the camera with it (a black or empty screen):
    // put it back at its last good pose, at rest, wheels and steering reset
    if (!Number.isFinite(b.x + b.y + b.z + b.qx + b.qy + b.qz + b.qw + b.vx + b.vy + b.vz + b.wx + b.wy + b.wz)) {
      const ok = Number.isFinite(s.x + s.y + s.z + s.yaw), x = ok ? s.x : Number.isFinite(v.x) ? v.x : 0, z = ok ? s.z : Number.isFinite(v.z) ? v.z : 0, yaw = ok ? s.yaw : 0;
      const y = (ok ? s.y : groundHeight(x, z)) + 0.05, oy = ph.S.cgH;
      b.setYPR(yaw, 0, 0); b.x = x + b.r1 * oy; b.y = y + b.r4 * oy; b.z = z + b.r7 * oy;
      b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; b.px = b.x; b.py = b.y; b.pz = b.z; b.pqx = b.qx; b.pqy = b.qy; b.pqz = b.qz; b.pqw = b.qw; b.cacheX = 1e9;
      for (const W of ph.w) { W.x = 0; W.xp = 0; W.ws = 0; W.steer = 0; W.yRender = W.r; }
      ph.steerU = 0; ph.rDes = 0; ph.gripK = 1; ph.lean = 0; ph.bikeYaw = 0; v.steer = 0;
      v.x = x; v.y = y; v.z = z; v.yaw = yaw; v.vx = v.vy = v.vz = 0; v.angVel = 0;
      s.x = x; s.y = y; s.z = z; s.vx = s.vy = s.vz = 0;
      G.physHeals = (G.physHeals || 0) + 1; if (G.physHeals < 4) console.warn('vehicle body was non-finite: reset to its last good pose');
      return;
    }
    if (!Number.isFinite(v.x) || !Number.isFinite(v.z)) { v.x = s.x; v.z = s.z; }
    if (!Number.isFinite(v.y)) v.y = groundHeight(v.x, v.z);
    if (!Number.isFinite(v.vx) || !Number.isFinite(v.vz) || !Number.isFinite(v.vy)) { v.vx = s.vx; v.vy = s.vy; v.vz = s.vz; }
    if (v.x !== s.x || v.y !== s.y || v.z !== s.z) {
      // a script moved the car. Unless it also set the height, the car keeps its height above the ground (so a move
      // onto a slope or a kerb doesn't bury it); the push out of anything it was put into is not a crash
      const dx = v.x - s.x, dz = v.z - s.z, d2 = dx * dx + dz * dz; let dy = v.y - s.y;
      if (dy === 0 && d2 > 0.04) { const gy = groundHeight(v.x, v.z) - groundHeight(s.x, s.z); if (Number.isFinite(gy) && gy !== 0 && Math.abs(gy) < 40) { dy = gy; v.y += gy; } }
      b.x += dx; b.y += dy; b.z += dz; b.px += dx; b.py += dy; b.pz += dz; moved = true;
      if (d2 > 4) ph.teleT = G.time;
      if (d2 > 25) { b.px = b.x; b.py = b.y; b.pz = b.z; for (const W of ph.w) { W.x = W.xp = 0; } b.cacheX = 1e9; }
    }
    if (v.pitch !== s.pitch || v.roll !== s.roll) { // a script posed the car: rebuild the orientation about its origin
      const ox = b.x - b.r1 * ph.S.cgH, oy = b.y - b.r4 * ph.S.cgH, oz = b.z - b.r7 * ph.S.cgH;
      b.setYPR(v.yaw, v.pitch, v.roll); b.x = ox + b.r1 * ph.S.cgH; b.y = oy + b.r4 * ph.S.cgH; b.z = oz + b.r7 * ph.S.cgH; b.pqx = b.qx; b.pqy = b.qy; b.pqz = b.qz; b.pqw = b.qw; moved = true;
    } else if (v.yaw !== s.yaw) { // turn about the vehicle origin, keeping pitch and roll
      const a = v.yaw - s.yaw, c = Math.cos(a / 2), sn = Math.sin(a / 2), ox = b.x - b.r1 * ph.S.cgH, oz = b.z - b.r7 * ph.S.cgH;
      const qx = b.qx, qy = b.qy, qz = b.qz, qw = b.qw; // q' = rotY(a) * q
      b.qx = c * qx + sn * qz; b.qy = c * qy + sn * qw; b.qz = c * qz - sn * qx; b.qw = c * qw - sn * qy; b.updateFrame();
      b.x = ox + b.r1 * ph.S.cgH; b.z = oz + b.r7 * ph.S.cgH; b.pqx = b.qx; b.pqy = b.qy; b.pqz = b.qz; b.pqw = b.qw;
      const vx = b.vx, vz = b.vz, ca = Math.cos(a), sa = Math.sin(a); b.vx = vx * ca + vz * sa; b.vz = -vx * sa + vz * ca; moved = true;
    }
    if (v.vx !== s.vx || v.vy !== s.vy || v.vz !== s.vz) {
      b.vx += v.vx - s.vx; b.vy += v.vy - s.vy; b.vz += v.vz - s.vz; moved = true;
      // a script set the speed: the wheels roll at it (no wheelspin or lock-up from the jump in speed)
      const dvf = (v.vx - s.vx) * b.r2 + (v.vz - s.vz) * b.r8; if (Math.abs(dvf) > 0.5) for (const W of ph.w) W.ws += dvf;
    }
    if (v.angVel !== s.angVel) { b.wy += v.angVel - s.angVel; moved = true; }
    // a car with someone at the wheel never sleeps; a parked one wakes when someone calls wake()
    const driven = !!v.driver || v.isPlayer; b.canSleep = !driven;
    if (moved || driven && b.sleeping || v.awake && b.sleeping) b.wake();
  }
  _syncOut(v, alpha) {
    const ph = v.ph, b = ph.body, S = ph.S;
    // interpolate between the last two steps for drawing (and for everything that reads the car's pose)
    const k = alpha, k1 = 1 - k;
    let qx = b.pqx * k1 + b.qx * k, qy = b.pqy * k1 + b.qy * k, qz = b.pqz * k1 + b.qz * k, qw = b.pqw * k1 + b.qw * k;
    if (b.pqx * b.qx + b.pqy * b.qy + b.pqz * b.qz + b.pqw * b.qw < 0) { qx = -b.pqx * k1 + b.qx * k; qy = -b.pqy * k1 + b.qy * k; qz = -b.pqz * k1 + b.qz * k; qw = -b.pqw * k1 + b.qw * k; }
    const l = Math.hypot(qx, qy, qz, qw) || 1; qx /= l; qy /= l; qz /= l; qw /= l;
    const r1 = 2 * (qx * qy - qw * qz), r4 = 1 - 2 * (qx * qx + qz * qz), r7 = 2 * (qy * qz + qw * qx);
    const cxp = b.px * k1 + b.x * k, cyp = b.py * k1 + b.y * k, czp = b.pz * k1 + b.z * k;
    v.x = cxp - r1 * S.cgH; v.y = cyp - r4 * S.cgH; v.z = czp - r7 * S.cgH;
    if (!v.q) v.q = { x: 0, y: 0, z: 0, w: 1, isQuaternion: true };
    if (v.q.set) v.q.set(qx, qy, qz, qw); else { v.q.x = qx; v.q.y = qy; v.q.z = qz; v.q.w = qw; }
    // Euler YXZ (yaw, pitch, roll) from the quaternion
    const r2 = 2 * (qx * qz + qw * qy), r5 = 2 * (qy * qz - qw * qx), r8 = 1 - 2 * (qx * qx + qy * qy), r3 = 2 * (qx * qy + qw * qz);
    const pitch = Math.asin(clamp(-r5, -1, 1));
    let yaw, roll;
    if (Math.abs(r5) < 0.9999) { yaw = Math.atan2(r2, r8); roll = Math.atan2(r3, r4); } else { yaw = Math.atan2(-2 * (qx * qz - qw * qy), 1 - 2 * (qy * qy + qz * qz)); roll = 0; }
    v.yaw = yaw; v.pitch = pitch; v.roll = roll;
    v.vx = b.vx; v.vy = b.vy; v.vz = b.vz; v.angVel = b.wy;
    const fx = b.r2, fy = b.r5, fz = b.r8, ex = b.r0, ez = b.r6;
    v.vf = b.vx * fx + b.vy * fy + b.vz * fz; v.vl = b.vx * ex + b.vz * ez; v.speed = Math.hypot(b.vx, b.vz);
    const wasGround = v.onGround;
    v.onGround = ph.nGround > 0 || b.groundT > 0;
    if (wasGround && !v.onGround && !v.inWater) { v.jumpFrom = { x: v.x, z: v.z }; v.airTime = 0; }
    if (!v.onGround) v.airTime = ph.airT;
    ph.prevVy = b.vy;
    v.awake = !b.sleeping;
    v.bodyPitch = 0; v.bodyRoll = S.bike && !ph.down ? ph.lean : 0; v.lift = 0; // a bike's lean is also read by the rider pose and the camera
    // wheel pose for the renderer (hub height in the vehicle frame, steer, spin)
    if (!v.wheelY) { v.wheelY = []; v.wheelRot = []; v.wheelSteer = []; }
    for (let i = 0; i < ph.w.length; i++) { const W = ph.w[i]; v.wheelY[i] = W.yRender; v.wheelRot[i] = W.rot; v.wheelSteer[i] = W.steer; }
    // drivetrain state for audio and the HUD
    // (the engine speed follows the driven wheels through the gearbox: wheelspin and a free-spinning wheel in the air
    // rev it, an upshift drops it; a touch of smoothing stands in for the flywheel)
    v.gear = ph.rev ? 1 : ph.gear;
    ph.xs += (clamp(ph.x, 0, 1.05) - ph.xs) * (1 - Math.exp(-(G.dt || 0.016) * 18));
    v.rpm = clamp(0.18 + 0.82 * ph.xs, 0.18, 1);
    const sl = ph.slip || 0; v.slip = Math.abs(v.vl);
    // the pad: a kerb strike thumps, a slide buzzes
    if (v.isPlayer) {
      const R = G.rumble;
      if (ph.kerbHit > 1.1 && G.time - (ph.kerbRT || -9) > 0.2) {
        ph.kerbRT = G.time; const m = clamp((ph.kerbHit - 0.7) / 4, 0.06, 0.5);
        if (R) R.kerb(m); if (G.audio) G.audio.playAt('bump', v.x, v.y, v.z, clamp(m * 1.6, 0.15, 0.6)); if (G.cam) G.cam.shake(clamp(m * 0.45, 0.03, 0.18));
      }
      if (R && R.slide) R.slide(v.onGround && !v.inWater ? clamp((sl - 1.5) / 9, 0, 1) : 0);
      // ABS at work: a fine judder through the pedal (the pad's weak motor)
      if (ph.absT > 0 && v.speed > 4 && R && G.time - (ph.absRT || -9) > 0.085) { ph.absRT = G.time; R.pulse(0.03, 0.2, 45); }
    }
    ph.absT = Math.max(0, (ph.absT || 0) - (G.dt || 0.016));
    ph.kerbHit = 0;
    v.screech = v.onGround && !v.inWater ? clamp(sl > 1.6 ? (sl - 1.2) / 6 + 0.25 : 0, 0, 1) : 0;
    let lk = 0; for (let i = 0; i < ph.w.length; i++) if (ph.w[i].locked) lk = 0.1; v.lockT = lk;
    v.ax = ph.accF;
    ph.sync = ph.sync || {};
    const s = ph.sync; s.x = v.x; s.y = v.y; s.z = v.z; s.yaw = v.yaw; s.pitch = v.pitch; s.roll = v.roll; s.vx = v.vx; s.vy = v.vy; s.vz = v.vz; s.angVel = v.angVel;
  }
}
// bike lean: the rider holds the bike at the lean the turn needs; a crash lets it fall
function bikePost(ph, h) {
  const v = ph.v, b = ph.body;
  if (ph.down) { ph.downT += h; return; }
  const fx = b.r2, fy = b.r5, fz = b.r8, vf = b.vx * fx + b.vy * fy + b.vz * fz;
  const grounded = ph.nGround > 0;
  const standing = !v.driver && Math.abs(vf) < 0.5;
  if (ph.isP && !ph.ai && !standing) { if (!grounded) ph.lean *= Math.exp(-1.2 * h); } // the player's lean is the rider's (bikeSteering)
  else {
    const lat = vf * b.wy; // centripetal acceleration (left turn positive)
    const want = grounded ? clamp(-Math.atan2(lat, GRAV) * 0.92, -0.85, 0.85) : ph.lean * 0.98;
    ph.lean += ((standing ? 0.12 : want) - ph.lean) * (1 - Math.exp(-7 * h));
  }
  // rebuild the orientation: keep yaw and pitch, set the roll to the lean
  const yaw = Math.atan2(b.r2, b.r8), pitch = Math.asin(clamp(-b.r5, -1, 1)); const wr = b.wx * fx + b.wy * fy + b.wz * fz;
  b.setYPR(yaw, pitch, ph.lean);
  b.wx -= fx * wr; b.wy -= fy * wr; b.wz -= fz * wr; // no free roll while ridden
}
export function bikeCrash(v, why) {
  const ph = v.ph; if (!ph || ph.down) return; ph.down = true; ph.downT = 0; ph.downWhy = why;
  const b = ph.body; b.wake();
  // the bike falls the way it leans, the rider comes off
  const fx = b.r2, fz = b.r8, side = ph.lean >= 0 ? 1 : -1, w = 1.8 * side;
  b.wx += fx * w; b.wz += fz * w;
  const d = v.driver, spd = v.speed;
  // a story rider (invincible, or on a mission's bike) goes down with it and picks it up again (Vehicle._updateDyn
  // stands it up while someone is on it): a scripted tail or chase must not end with the target lying in the road
  if (d && d !== 'player' && !v.isPlayer && (d.invincible || v.invincible || v.owner === 'mission')) return;
  if (d === 'player' || v.isPlayer) {
    const P = G.player; if (P && P.vehicle === v) { const vx = v.vx, vz = v.vz; P.leaveVehicle(true); if (P.knockDown) P.knockDown(vx * 0.85, vz * 0.85, clamp(spd * 1.4, 5, 60), null); if (P.ch && P.ch.startRagdoll) P.ch.startRagdoll({ ix: vx * 80, iy: 250, iz: vz * 80, px: P.x, py: P.y + 1, pz: P.z, kind: 'bike', speed: spd, vehicle: v }); }
  } else if (d && d.leaveVehicle) {
    const vx = v.vx, vz = v.vz; d.leaveVehicle(); if (d.launch) d.launch(vx * 0.85, 2.5 + spd * 0.08, vz * 0.85); if (d.ch && d.ch.startRagdoll) d.ch.startRagdoll({ ix: vx * 80, iy: 250, iz: vz * 80, px: d.x, py: d.y + 1, pz: d.z, kind: 'bike', speed: spd, vehicle: v }); if (d.damage) d.damage(clamp(spd * 2, 5, 80), null, 'fall', 0, 0);
  }
}
// stand a downed bike back up (when someone gets on it)
export function bikeUpright(v) {
  const ph = v.ph; if (!ph || !ph.down) return; ph.down = false; ph.lean = 0; const b = ph.body;
  const yaw = Math.atan2(b.r2, b.r8); b.setYPR(yaw, 0, 0); b.wx = b.wy = b.wz = 0; b.vx *= 0.2; b.vz *= 0.2;
  const g = groundHeight(b.x, b.z); b.y = g + ph.S.cgH + 0.05; b.px = b.x; b.py = b.y; b.pz = b.z; b.pqx = b.qx; b.pqy = b.qy; b.pqz = b.qz; b.pqw = b.qw;
}
void stepNormal; void _sn;
