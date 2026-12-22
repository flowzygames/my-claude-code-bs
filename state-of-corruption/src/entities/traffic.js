// Traffic: AI drivers with their own temperament on the real road graph. Every driver runs the same closed loop:
// a path of waypoints (lanes and junction arcs, a mission route, or a pursuit line), pure-pursuit steering with yaw-rate
// feedback, a speed plan (road limit, corner speeds, stop lines) and car following with the intelligent driver model,
// turned into throttle and brake by a feed-forward + feedback speed controller. Only the car's controls are touched
// (throttle, brakeIn, steerIn), so the same drivers work on the kinematic lane model and on the rigid-body physics.
// On top: signals and give-way at junctions (and never blocking the box), lane changes and overtakes, going round
// parked or broken cars, pulling over for sirens, reactions to the player and to danger, unsticking, and the police
// pursuit driving (tail, PIT, box, ram, intercept). Ambient spawning happens out of sight only.
import { G } from '../g.js';
import { clamp, wrapAngle, rand, randInt, pick, chance, dist2, hash2 } from '../util.js';
import * as M from '../world/map.js';
import { VT } from './vehicleTypes.js';

const TYPES_BY_DISTRICT = {
  CROWN: ['vesta', 'calder', 'tempest', 'okami', 'cabbie', 'mesa', 'calder', 'cabbie', 'vesta', 'vireo', 'metro'],
  MIDTOWN: ['calder', 'okami', 'cabbie', 'mesa', 'packrat', 'calder', 'okami', 'metro', 'brigand', 'cabbie', 'wasp'],
  AZURE: ['tempest', 'vesta', 'okami', 'mesa', 'vireo', 'wasp', 'calder', 'cabbie', 'tempest'],
  NARROWS: ['okami', 'calder', 'bulldog', 'packrat', 'brigand', 'okami', 'calder', 'metro'],
  IRONSIDE: ['atlas', 'packrat', 'bulldog', 'calder', 'atlas', 'okami'], DOCKS: ['atlas', 'packrat', 'bulldog', 'atlas'],
  VISTA: ['vesta', 'mesa', 'tempest', 'vireo', 'vesta', 'calder'], EASTBROOK: ['calder', 'mesa', 'okami', 'bulldog', 'calder', 'packrat'],
  AIRPORT: ['cabbie', 'calder', 'metro', 'packrat', 'vesta', 'cabbie'],
};
const PARK_BY_TIER = { VISTA: ['vesta', 'tempest', 'mesa', 'vireo', 'vesta'], SUPER: ['vireo', 'tempest', 'vesta'], SHOW: ['tempest', 'vesta', 'vireo', 'mesa', 'brigand', 'wasp'], EASTBROOK: ['calder', 'mesa', 'okami', 'bulldog'], MIDTOWN: ['calder', 'okami', 'mesa', 'vesta', 'packrat'], CROWN: ['vesta', 'calder', 'tempest', 'mesa'], NARROWS: ['okami', 'calder', 'bulldog', 'brigand', 'packrat'], IRONSIDE: ['bulldog', 'packrat', 'atlas', 'calder'], DOCKS: ['bulldog', 'packrat', 'atlas'], AZURE: ['tempest', 'vesta', 'okami', 'wasp', 'mesa'], AIRPORT: ['calder', 'cabbie', 'okami'] };
const right = (d) => ({ x: -d.z, z: d.x });
const _e = { x: 0, z: 0 }, _pr = [], _lk = { x: 0, z: 0 }, _near = [], _near2 = [], _near3 = [];
const B_HARD = 8.5; // emergency braking, m/s^2

// ---- a per-frame grid of vehicles, so each driver only looks at its neighbours
const CELL = 48, _grid = new Map(), _gpool = [], _walkers = [];
function gridBuild() {
  for (const a of _grid.values()) { a.length = 0; _gpool.push(a); } _grid.clear();
  const L = G.vehicles.list;
  for (let i = 0; i < L.length; i++) { const v = L[i]; if (v.removed) continue; const k = ((Math.floor(v.x / CELL) + 512) << 10) | (Math.floor(v.z / CELL) + 512); let a = _grid.get(k); if (!a) { a = _gpool.pop() || []; _grid.set(k, a); } a.push(v); }
  // people on foot who could be in a lane (the player included)
  _walkers.length = 0; const Pl = G.player; if (Pl && !Pl.inVehicle && !Pl.dead && !Pl.interior) _walkers.push(Pl);
  const PL = G.peds ? G.peds.list : null; if (PL) for (let i = 0; i < PL.length; i++) { const p = PL[i]; if (!p.vehicle && !p.dead && !p.removed) _walkers.push(p); }
}
export function vehiclesNear(x, z, r, out = _near) {
  out.length = 0; const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = _grid.get(((i + 512) << 10) | (j + 512)); if (a) for (let k = 0; k < a.length; k++) out.push(a[k]); }
  return out;
}
// Can the player's camera see this spot? (on screen and in plain sight) - nothing appears or vanishes in view
const _cf = { x: 0, z: 0 };
export function inView(x, y, z, maxD = 330, margin = 0.18) {
  const cam = G.camera; if (!cam) return false; const c = cam.position, dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
  if (d > maxD) return false; if (d < 4) return true;
  const q = cam.quaternion, fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)), fl = Math.hypot(fx, fz) || 1; _cf.x = fx / fl; _cf.z = fz / fl;
  const half = Math.atan(Math.tan((cam.fov || 60) * Math.PI / 360) * (cam.aspect || 1.78)) + margin, cosA = (dx * _cf.x + dz * _cf.z) / d;
  if (cosA < Math.cos(Math.min(Math.PI, half))) return false;
  return G.col.lineOfSight(c.x, c.y, c.z, x, y + 0.9, z) || G.col.lineOfSight(c.x, c.y, c.z, x, y + 1.7, z);
}
// half extents of a car's box along and across a heading (fx,fz)
function extAlong(o, fx, fz) { const s = Math.sin(o.yaw), c = Math.cos(o.yaw), d = Math.abs(s * fx + c * fz); return o.hl * d + o.hw * Math.sqrt(Math.max(0, 1 - d * d)); }
function extAcross(o, fx, fz) { const s = Math.sin(o.yaw), c = Math.cos(o.yaw), d = Math.abs(s * fx + c * fz); return o.hw * d + o.hl * Math.sqrt(Math.max(0, 1 - d * d)); }
// a car going nowhere: parked, wrecked, empty, its driver out arguing, or stopped with its hazards on
function goingNowhere(o) { const a = o.ai; return o.dead || o.parked || !o.driver || (o.driver !== 'player' && o.driver.dead) || !!(a && (a.out || a.haltT > 3 || a.bailed)) || (!a && o.driver !== 'player') || o.hazard; }

// Lane-aware route along the road graph: each stretch in its own lane (lane 0 = nearest the centre line), corners turned
// on arcs. Returns [{x,z,v}] from (ax,az) to (bx,bz) or null.
export function laneRouteBetween(ax, az, bx, bz, opts = {}) {
  const a = M.nearestNode(ax + (opts.fx || 0) * 14, az + (opts.fz || 0) * 14), b = M.nearestNode(bx, bz);
  const p = opts.path || M.findPath(a, b); if (!p) return null; // (opts.path: the caller's own list of junctions, game/taxi.js)
  const off = (cls) => (opts.lane === 'out' ? M.LANE_OFFSETS[cls][M.LANE_OFFSETS[cls].length - 1] : M.LANE_OFFSETS[cls][0]) * (opts.offK ?? 1);
  // skip the first node if we are already past it toward the second, and the last if the goal lies before it
  let s = 0, e = p.length;
  if (p.length > 1) { const d0 = (p[1].x - ax) ** 2 + (p[1].z - az) ** 2, dn = (p[1].x - p[0].x) ** 2 + (p[1].z - p[0].z) ** 2; if (d0 < dn) s = 1; }
  if (p.length - s > 1) { const q = p[p.length - 2], l = p[p.length - 1]; if ((q.x - bx) ** 2 + (q.z - bz) ** 2 < (q.x - l.x) ** 2 + (q.z - l.z) ** 2) e--; }
  const nodes = p.slice(s, e), pts = [{ x: ax, z: az }];
  for (let k = 0; k < nodes.length; k++) {
    const n = nodes[k], prev = k > 0 ? nodes[k - 1] : null, next = k < nodes.length - 1 ? nodes[k + 1] : null;
    let din = prev ? { x: Math.sign(n.x - prev.x), z: Math.sign(n.z - prev.z) } : null; const dout = next ? { x: Math.sign(next.x - n.x), z: Math.sign(next.z - n.z) } : null;
    let lin = prev ? off(linkCls(prev, n)) : 0; const lout = next ? off(linkCls(n, next)) : 0;
    // the first junction: we come into it the way we are heading, so its corner gets an arc (and a corner speed) too
    if (!prev && k === 0) { const hx = n.x - ax, hz = n.z - az, far = Math.hypot(hx, hz) > 10; const ux = far ? hx : (opts.fx || 0), uz = far ? hz : (opts.fz || 0); if (Math.abs(ux) + Math.abs(uz) > 0.1) { din = Math.abs(ux) > Math.abs(uz) ? { x: Math.sign(ux), z: 0 } : { x: 0, z: Math.sign(uz) }; let c = 1; for (const l of n.links) if (l && M.DIRS[l.dir].x === -din.x && M.DIRS[l.dir].z === -din.z) c = l.cls; lin = off(c); } }
    if (din && dout) {
      const r1 = right(din), r2 = right(dout), dot = din.x * dout.x + din.z * dout.z;
      if (dot > 0.5) { pts.push({ x: n.x + r1.x * lin, z: n.z + r1.z * lin, jn: n.isX ? n : null }); continue; } // straight on
      // a corner: an arc from the end of one lane to the start of the next, through the point where the two lane lines meet
      const hwIn = Math.abs(din.x) > 0 ? n.hwV : n.hwH, hwOut = Math.abs(dout.x) > 0 ? n.hwV : n.hwH, e1 = Math.max(6, hwIn + 2), e2 = Math.max(6, hwOut + 2);
      const cx = n.x + r1.x * lin + r2.x * lout, cz = n.z + r1.z * lin + r2.z * lout;
      const E = { x: cx - din.x * e1, z: cz - din.z * e1 }, S = { x: cx + dout.x * e2, z: cz + dout.z * e2 };
      const leftTurn = r1.x * dout.x + r1.z * dout.z < 0, vc = dot < -0.5 ? 4 : leftTurn ? 8 : 6.5;
      pts.push({ x: E.x, z: E.z, v: 99 });
      for (const t of [0.25, 0.5, 0.75]) { const A = (1 - t) * (1 - t), B = 2 * t * (1 - t), C = t * t; pts.push({ x: A * E.x + B * cx + C * S.x, z: A * E.z + B * cz + C * S.z, v: vc, turn: leftTurn ? 1 : -1, jn: n }); }
      pts.push({ x: S.x, z: S.z, v: 99 });
    } else if (dout) pts.push({ x: n.x + right(dout).x * lout, z: n.z + right(dout).z * lout });
    else if (din) pts.push({ x: n.x + right(din).x * lin, z: n.z + right(din).z * lin });
  }
  pts.push({ x: bx, z: bz });
  // drop points that fold back on the start (the car is already past them)
  while (pts.length > 2) { const p0 = pts[0], p1 = pts[1], p2 = pts[2]; if ((p1.x - p0.x) * (p2.x - p1.x) + (p1.z - p0.z) * (p2.z - p1.z) < 0 && Math.hypot(p1.x - p0.x, p1.z - p0.z) < 25) pts.splice(1, 1); else break; }
  return pts;
}
function linkCls(a, b) { for (const l of a.links) if (l && l.to === b.key) return l.cls; return 1; }

export class Driver {
  constructor(v, mode = 'cruise') {
    this.v = v; v.ai = this; this.mode = mode; this.wps = []; this.haltT = 0; this.honkT = rand(1, 4); this.blockedT = 0; this.stuckT = 0; this.revT = 0;
    // temperament: how fast, how close and how patient this driver is
    const t = Math.random();
    this.temp = t < 0.2 ? 'calm' : t < 0.8 ? 'normal' : 'pushy';
    this.speedMul = this.temp === 'calm' ? rand(0.8, 0.92) : this.temp === 'normal' ? rand(0.9, 1.04) : rand(1.04, 1.15);
    this.gapK = this.temp === 'calm' ? 1.4 : this.temp === 'normal' ? 1 : 0.72;
    this.patience = this.temp === 'calm' ? rand(9, 14) : this.temp === 'normal' ? rand(5.5, 9) : rand(3, 5);
    // car following (intelligent driver model): time gap, gap at a standstill, acceleration and comfortable braking
    this.T = this.temp === 'calm' ? rand(1.6, 1.9) : this.temp === 'normal' ? rand(1.2, 1.5) : rand(0.85, 1.05);
    this.s0 = this.temp === 'calm' ? 2.8 : this.temp === 'normal' ? 2.2 : 1.6;
    this.aMax = this.temp === 'calm' ? 1.7 : this.temp === 'normal' ? 2.3 : 3.0;
    this.bCom = this.temp === 'calm' ? 2.6 : this.temp === 'normal' ? 3.0 : 3.6;
    this.panicT = 0; this.swerveT = 0; this.target = null; this.replanT = 0; this.route = null; this.routeI = 0; this.maxSpeed = null; this.onArrive = null;
    this.planFrom = null; this.planTo = null; this.planDir = 0; this.planLane = 0; this.aggr = 0; this.isDriverAI = true; this.ramT = 0; this.loop = false; this.lastBlock = null;
    this.laneT = rand(3, 8); this.indT = 0; this.slowT = 0; this.pullT = 0; this.scanT = rand(0, 0.5); this.out = null; this.pullOutT = 0; this.hurryT = 0; this.stopCd = rand(0, 10); this.fare = null; this.crashT = 0;
    this.tactic = null; this.cap = null; this.atLight = false; this.creepT = 0; this.creepV = null; this.tokAt = 0; this.tokNode = null;
    // controller and planner state
    this.wPrev = { x: v.x, z: v.z }; this.gate = null; this.vRef = 0; this.vfPrev = 0; this.axM = 0; this.lead = null; this.leadGap = 1e9; this.vDes = 0;
    this.bypass = null; this.ignoreV = null; this.ignoreT = 0; this.stuckN = 0; this.stuckAt = -99; this.prog = { t: 0, x: v.x, z: v.z }; this.lat = 0; this.latT = 0;
    this.threatT = 0; this.threatSide = 0; this.waitJn = false; this.forceRouteT = 0; this.direct = false; this.pit = null; this.tacT = 0; this.dest = null; this.routeSpeed = null; this.vis = 1; this.visT = 0;
  }
  halt(t) { this.haltT = t; }
  release() { const i = G.traffic.drivers.indexOf(this); if (i >= 0) G.traffic.drivers.splice(i, 1); this.released = true; }
  onRemoved() { if (this.out) { const p = this.out.ped; this.out = null; if (p && !p.removed) { p.persist = false; if (!p.dead && p.state !== 'attack' && p.state !== 'flee') { p.block = null; p.setState('walk'); } } } this.release(); }
  onDestroyed() { this.release(); }
  onWater() { const d = this.v.driver; if (d && d !== 'player' && d.leaveVehicle) { d.leaveVehicle(); if (!d.persist) d.remove = true; } this.release(); this.v.ai = null; }
  onHit(imp, other) {
    if (this.mode === 'cruise' && !this.out && !this.bailed) {
      const v = this.v, d = v.driver, byP = other && other.isPlayer, lvl = G.police ? G.police.level : 0;
      if (imp > 4 && byP) {
        if (d && d.say && chance(0.6)) d.say('nearmiss', true);
        const r = Math.random(), hot = d && d.temper === 'hothead';
        if (d && d.leaveVehicle && imp < 14 && lvl < 2 && v.speed < 9 && (hot ? r < 0.6 : r < 0.14)) this._getOut('rage');          // out of the car, fists up
        else if (d && d.leaveVehicle && imp < 12 && lvl === 0 && v.speed < 9 && r < 0.45) this._getOut('argue');                       // stops to look at the damage
        else if (lvl >= 2 && v.speed < 6 && chance(0.35)) this._bail(G.player.x, G.player.z);                                         // a wanted maniac rammed them: run
        else this.panic(rand(8, 14));                                                                                                // floors it
      } else if (imp > 2) {
        if (G.audio && this.honkT <= 0) { G.audio.horn(v); this.honkT = 3; }
        if (imp > 5.5 && !byP && this.haltT <= 0 && chance(0.5)) this.halt(rand(1.2, 2.6)); // a moment of shock after a shunt
      }
      if (imp > 6 && G.peds && G.time > this.crashT) { this.crashT = G.time + 5; G.peds.alarm(v.x, v.z, 20, 'crash', null); }
    }
    if (!other && this.mode !== 'cruise' && this.v.speed < 4) this.stuckT += 0.6; // nosing into a wall: reverse out sooner
    if (this.onHitCb) this.onHitCb(imp, other);
  }
  // bullets hit the car: stuck in traffic or crawling, many drivers bail out and run; moving, they floor it
  onShot(by) {
    if (this.mode === 'cruise' && !this.out && !this.bailed) {
      const v = this.v, sx = by && by.x !== undefined ? by.x : G.player.x, sz = by && by.x !== undefined ? by.z : G.player.z;
      if ((v.speed < 5 || this.blockedT > 1) && chance(0.65)) this._bail(sx, sz); else this.panic(14);
    }
    if (this.onShotCb) this.onShotCb();
  }
  panic(t) { if (this.mode !== 'cruise') return; this.panicT = Math.max(this.panicT, t); }
  // the driver climbs out: to fight the player, or to inspect the dent and complain
  _getOut(kind) {
    const v = this.v, d = v.driver; if (!d || d === 'player' || d.dead || this.out) return;
    this.out = { kind, t: 0, ped: d, dur: rand(7, 11), back: false }; v.hazard = true; v.indicator = 0;
    d.leaveVehicle(1); d.persist = true;
    if (kind === 'rage') { d.attack(G.player); d.say('rage', true); }
    else { const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), e = (G.player.x - v.x) * fx + (G.player.z - v.z) * fz > 0 ? 1 : -1; d.goTo(v.x + fx * e * (v.hl + 0.9) + fz * 0.8, v.z + fz * e * (v.hl + 0.9) - fx * 0.8, false, (p) => { p.stand('idle', Math.atan2(v.x - p.x, v.z - p.z)); p.say('crash', true); }, 0.8); }
  }
  // everybody out and away: gunfire, a fire under the bonnet, a wanted maniac. The car stays where it stopped.
  _bail(fx, fz) {
    const v = this.v, d = v.driver; if (!d || d === 'player' || d.dead || this.out || this.bailed) return false;
    if (v.speed > 4) { this.bailAt = { x: fx, z: fz }; this.bailT = 1.2; return true; } // brake hard first, then out
    this.bailed = true; v.hazard = true; v.indicator = 0; v.throttle = 0; v.brakeIn = 1;
    const crew = [d, ...v.passengers.filter((p) => p && !p.dead && p.leaveVehicle)];
    for (const p of crew) { p.leaveVehicle(p === d ? 1 : -1); p.persist = false; if (p.flee) { p.flee(fx, fz, rand(10, 16)); } if (p === d && p.say) p.say('flee', true); }
    this.release(); v.ai = null;
    return true;
  }
  _outTick(dt) {
    const o = this.out, v = this.v, p = o.ped, P = G.player; o.t += dt;
    if (p.dead || p.removed) { this.out = null; v.hazard = false; return; }
    if (v.driver === 'player' || v.removed) { this.out = null; v.hazard = false; p.persist = false; if (!p.dead && p.state !== 'attack' && p.state !== 'flee') { p.say('jack', true); p.flee(v.x, v.z); } this.release(); v.ai = null; return; }
    if (p.vehicle === v) { this.out = null; v.hazard = false; this.haltT = 0.6; this.blockedT = 0; p.persist = false; return; }
    if (!o.back) {
      const done = o.kind === 'rage' ? (p.state !== 'attack' || o.t > 25 || dist2(p.x, p.z, P.x, P.z) > 28) : o.t > o.dur;
      if (done || p.state === 'flee' || p.state === 'cower') { o.back = true; o.t = 0; if (p.state === 'attack') { p.target = null; p._dropCover(); p.showWeapon(false); } }
    } else if (p.state !== 'goto' || o.t > 12) { // walk back to the door and get in
      v.doorPos(1, _e);
      if (dist2(p.x, p.z, _e.x, _e.z) < 1.8 || o.t > 12) { if (!v.driver) p.enterVehicle(v, 0); }
      else if (p.state !== 'flee' && p.state !== 'cower') p.goTo(_e.x, _e.z, false, null, 1.2);
    }
  }

  // ---- lane geometry
  static laneEnd(B, dir, lane, cls, out) { const d = M.DIRS[dir], r = right(d), off = M.LANE_OFFSETS[cls][Math.min(lane, M.LANE_OFFSETS[cls].length - 1)]; const hw = dir % 2 === 0 ? B.hwH : B.hwV, m = B.isX ? hw + 5.4 : 0; out.x = B.x - d.x * m + r.x * off; out.z = B.z - d.z * m + r.z * off; return out; }
  static laneStart(B, dir, lane, cls, out) { const d = M.DIRS[dir], r = right(d), off = M.LANE_OFFSETS[cls][Math.min(lane, M.LANE_OFFSETS[cls].length - 1)]; const hw = dir % 2 === 0 ? B.hwH : B.hwV, m = B.isX ? hw + 1.2 : 0; out.x = B.x + d.x * m + r.x * off; out.z = B.z + d.z * m + r.z * off; return out; }
  startOn(A, dir, lane) {
    const link = A.links[dir]; this.planFrom = A; this.planTo = M.nodes.get(link.to); this.planDir = dir; this.planLane = Math.min(lane, M.LANE_OFFSETS[link.cls].length - 1); this.cls = link.cls; this.wps.length = 0;
    this.wPrev = { x: this.v.x, z: this.v.z }; this.gate = null; this.bypass = null;
    this._extend(true);
  }
  // rejoin the road network from wherever the car is now, heading the way it points
  rejoin() {
    const v = this.v, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    const n = M.nearestNode(v.x + fx * 30, v.z + fz * 30) || M.nearestNode(v.x, v.z); if (!n) return false;
    let best = -1, bs = -9; for (let d = 0; d < 4; d++) { if (!n.links[d]) continue; const s = M.DIRS[d].x * fx + M.DIRS[d].z * fz; if (s > bs) { bs = s; best = d; } }
    if (best < 0) return false;
    // ahead of us or behind us? start from the node behind the car along that direction
    const D = M.DIRS[best], ahead = (n.x - v.x) * D.x + (n.z - v.z) * D.z > 0;
    let A = n, dir = best;
    if (ahead) { const back = n.links[(best + 2) % 4]; if (back) { A = M.nodes.get(back.to); } else { /* the node ahead is a terminus: drive into it and pick a way out */ } }
    if (!A.links[dir]) { for (let d = 0; d < 4; d++) if (A.links[d]) { dir = d; break; } }
    this.startOn(A, dir, M.LANE_OFFSETS[A.links[dir].cls].length - 1);
    // throw away lane points behind the car
    while (this.wps.length > 1) { const w = this.wps[0]; if ((w.x - v.x) * fx + (w.z - v.z) * fz < 2) this.wps.shift(); else break; }
    return true;
  }
  _extend(first = false) {
    const A = this.planFrom, B = this.planTo, dir = this.planDir, cls = A.links[dir].cls, lane = this.planLane;
    const lim = M.SPEED_LIMIT[cls];
    const E = Driver.laneEnd(B, dir, lane, cls, {});
    // seg: the stretch of road this waypoint ends, so the driver knows where it is while heading for it
    const we = { x: E.x, z: E.z, v: lim, stop: B.isX ? B : null, axis: dir % 2, cls, turn: 0, seg: { A, B, dir, lane, cls } };
    this.wps.push(we);
    // choose where to go next (never straight back the way we came)
    const opts = [];
    for (let d2 = 0; d2 < 4; d2++) { if (!B.links[d2] || d2 === (dir + 2) % 4) continue; let w = d2 === dir ? 3.2 : 1; if (B.links[d2].cls === 3) w *= 1.6; if (B.j >= 20 && d2 === 2) w *= 0.5; opts.push([d2, w]); }
    let nd = (dir + 2) % 4;
    if (opts.length) { let tot = 0; for (const o of opts) tot += o[1]; let r = Math.random() * tot; for (const o of opts) { r -= o[1]; if (r <= 0) { nd = o[0]; break; } } }
    const link = B.links[nd], C = M.nodes.get(link.to), cls2 = link.cls, nl = M.LANE_OFFSETS[cls2].length;
    let lane2 = Math.min(lane, nl - 1);
    if (nd === dir && nl > 1 && chance(0.2)) lane2 = randInt(0, nl - 1);
    if (nd !== dir) { const leftTurn = nd === (dir + 3) % 4; lane2 = leftTurn ? 0 : nl - 1; we.turn = nd === (dir + 2) % 4 ? 1 : leftTurn ? 1 : -1; }
    const S = Driver.laneStart(B, nd, lane2, cls2, {});
    we.exit = { x: S.x, z: S.z, dir: nd };
    if (nd !== dir && B.isX) {
      const d1 = M.DIRS[dir], r1 = right(d1), d2v = M.DIRS[nd], r2 = right(d2v);
      const o1 = M.LANE_OFFSETS[cls][Math.min(lane, M.LANE_OFFSETS[cls].length - 1)], o2 = M.LANE_OFFSETS[cls2][lane2];
      const cx = B.x + r1.x * o1 + r2.x * o2, cz = B.z + r1.z * o1 + r2.z * o2;
      // corner speed from the arc: a right turn is tight, a left turn sweeps wider
      const R = Math.min(Math.hypot(cx - E.x, cz - E.z), Math.hypot(S.x - cx, S.z - cz)), vc = clamp(Math.sqrt(3.2 * R), 4.5, 9);
      for (const t of [0.2, 0.4, 0.6, 0.8]) { const a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; this.wps.push({ x: a * E.x + b * cx + c * S.x, z: a * E.z + b * cz + c * S.z, v: vc, cls: cls2, jn: B }); }
    } else if (B.isX) this.wps.push({ x: (E.x + S.x) / 2, z: (E.z + S.z) / 2, v: Math.min(lim, M.SPEED_LIMIT[cls2]), cls: cls2, jn: B });
    this.wps.push({ x: S.x, z: S.z, v: M.SPEED_LIMIT[cls2], cls: cls2 });
    this.planFrom = B; this.planTo = C; this.planDir = nd; this.planLane = lane2;
    void first;
  }
  // is there room in another lane of the stretch we are on?
  _laneClear(sg, lane, dOff = null) {
    const v = this.v, d = M.DIRS[sg.dir], offs = M.LANE_OFFSETS[sg.cls]; if (dOff === null) dOff = offs[lane] - offs[sg.lane];
    const L = vehiclesNear(v.x, v.z, 50, _near2);
    for (let i = 0; i < L.length; i++) {
      const o = L[i]; if (o === v) continue;
      const rx = o.x - v.x, rz = o.z - v.z;
      const lf = rx * d.x + rz * d.z, lr = rx * -d.z + rz * d.x;
      if (Math.abs(lr - dOff) > 1.75) continue;
      if (lf > -(9 + Math.max(0, o.vx * d.x + o.vz * d.z - v.speed) * 2.2) - o.hl && lf < 12 + v.speed * 0.8 + o.hl) return false;
    }
    return true;
  }
  // slide over to another lane on the current stretch; returns false when there is no room or the junction is too close
  _changeLane(lane) {
    const v = this.v, w0 = this.wps[0], sg = w0 && w0.seg; if (!sg || lane === sg.lane || lane < 0 || lane >= M.LANE_OFFSETS[sg.cls].length) return false;
    const d = M.DIRS[sg.dir], E2 = Driver.laneEnd(sg.B, sg.dir, lane, sg.cls, _e);
    const s = (E2.x - v.x) * d.x + (E2.z - v.z) * d.z; if (s < 36) return false;
    if (!this._laneClear(sg, lane)) return false;
    const ahead = clamp(12 + v.speed * 1.0, 14, 30);
    const mx = E2.x - d.x * (s - ahead), mz = E2.z - d.z * (s - ahead);
    this.wps.length = 0; this.wps.push({ x: mx, z: mz, v: M.SPEED_LIMIT[sg.cls], cls: sg.cls });
    this.wPrev = { x: v.x, z: v.z }; this.gate = null;
    this.planFrom = sg.A; this.planTo = sg.B; this.planDir = sg.dir; this.planLane = lane; this._extend();
    this.laneT = rand(7, 13); this.indT = 2.4; this.indDir = lane < sg.lane ? 1 : -1; this.swerveT = 0;
    return true;
  }
  // go round a car that is going nowhere: out into the next lane (or the oncoming one, when it is clear) and back
  // (`side`: 1 on its left, -1 on its right; people are passed too, once they have been honked at for long enough)
  _goRound(o, gap, side = 1) {
    const v = this.v, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), lx = fz, lz = -fx;
    const w0 = this.wps[0], sg = w0 && w0.seg; const dir = sg ? M.DIRS[sg.dir] : { x: fx, z: fz }; const dl = { x: dir.z, z: -dir.x }; // left of the lane
    const ll = (o.x - v.x) * dl.x + (o.z - v.z) * dl.z; // its offset to our left
    const man = !o.hl, need = ll + side * ((man ? 0.45 : extAcross(o, dir.x, dir.z)) + v.hw + (man ? 0.85 : 0.7)); if (need * side > (side > 0 ? 6.5 : 4.2) || need * side < 0.4) return false;
    const len = man ? 0.8 : extAlong(o, dir.x, dir.z) * 2, s0 = Math.max(2, gap - 4), s1 = gap + len + v.hl * 2 + 5;
    // the oncoming lane must be clear for as long as it takes to get by
    const passT = (s1 + 6) / 6;
    const L = vehiclesNear(v.x, v.z, 70, _near2);
    for (const q of L) { if (q === v || q === o) continue; const dx = q.x - v.x, dz = q.z - v.z, lf = dx * dir.x + dz * dir.z, lq = dx * dl.x + dz * dl.z; if (lq < need - 2.6 || lq > need + 2.6) continue; const vq = q.vx * dir.x + q.vz * dir.z; if (lf > -6 && lf < s1 + 8 + Math.max(0, -vq) * passT) return false; if (lf > -12 - Math.max(0, vq - 6) * 2 && lf <= -6 && vq > 6) return false; }
    // nothing solid out there (a kerb post, a wall)
    const ax = v.x + dir.x * (s0 + 2) + dl.x * need, az = v.z + dir.z * (s0 + 2) + dl.z * need, bx = v.x + dir.x * (s1 - 3) + dl.x * need, bz = v.z + dir.z * (s1 - 3) + dl.z * need;
    if (G.col.pointBlocked(ax, az, v.hw, v.y + 0.3, v.y + 1.4) || G.col.pointBlocked(bx, bz, v.hw, v.y + 0.3, v.y + 1.4)) return false;
    if (man && !(M.isRoad(ax, az) && M.isRoad(bx, bz))) return false; // not over the pavement for that
    const back = Math.max(s1 + 9, 18);
    // keep the rest of the plan beyond the obstacle
    const rest = this.wps.filter((w) => (w.x - v.x) * dir.x + (w.z - v.z) * dir.z > back);
    const keepStop = this.wps.find((w) => w.stop && (w.x - v.x) * dir.x + (w.z - v.z) * dir.z <= back);
    if (keepStop) return false; // a junction in the way: wait instead
    this.wps.length = 0;
    this.wps.push({ x: v.x + dir.x * s0 + dl.x * need, z: v.z + dir.z * s0 + dl.z * need, v: 6.5, cls: sg ? sg.cls : 1 });
    this.wps.push({ x: bx, z: bz, v: 7, cls: sg ? sg.cls : 1 });
    for (const w of rest) this.wps.push(w);
    if (!rest.length) this.wps.push({ x: v.x + dir.x * back, z: v.z + dir.z * back, v: 8 });
    this.wPrev = { x: v.x, z: v.z }; this.ignoreV = o; this.ignoreT = 9; this.indT = 2; this.indDir = 1; this.bypass = { o, t: 0 };
    void lx; void lz;
    return true;
  }
  // follow an explicit list of points (missions, races, getaways)
  setRoute(points, speed = null, loop = false) { this.mode = 'route'; this.wps = smoothRoute(points.map((p) => ({ x: p.x, z: p.z, v: p.v || 99 })), this.v); this.maxSpeed = speed; this.loop = loop; this._loopPts = loop ? points : null; this.wPrev = { x: this.v.x, z: this.v.z }; this.gate = null; this.dest = points.length ? points[points.length - 1] : null; this.stuckN = 0; }
  driveTo(x, z, speed = 22, onArrive = null) {
    const v = this.v, pts = laneRouteBetween(v.x, v.z, x, z, { fx: Math.sin(v.yaw), fz: Math.cos(v.yaw) }); if (!pts) return false;
    pts.shift(); this.mode = 'route'; this.wps = pts.map((p) => ({ x: p.x, z: p.z, v: p.v || 99 })); this.maxSpeed = speed; this.loop = false; this._loopPts = null;
    this.wPrev = { x: v.x, z: v.z }; this.gate = null; this.onArrive = onArrive; this.dest = { x, z }; this.routeSpeed = speed; this.stuckN = 0; return true;
  }
  pursue(target) { this.mode = 'pursuit'; this.target = target; this.replanT = 0; this.wps.length = 0; this.wPrev = { x: this.v.x, z: this.v.z }; this.pathKey = null; }

  update(dt) {
    const v = this.v;
    if (this.out) { this._outTick(dt); v.throttle = 0; v.brakeIn = 1; v.steerIn = 0; return; }
    if (v.dead || !v.driver || v.driver === 'player' || v.driver.dead) { v.throttle = 0; v.brakeIn = 0.5; v.indicator = 0; return; }
    if (dt <= 0) return;
    this.honkT -= dt;
    // a fire under the bonnet: stop and get out (ordinary drivers; mission and police drivers are scripted)
    if (this.mode === 'cruise' && (v.burning > 0 || v.health < v.maxHealth * 0.12) && !this.bailAt) { this.bailAt = { x: v.x + Math.sin(v.yaw) * 3, z: v.z + Math.cos(v.yaw) * 3 }; this.bailT = 2; }
    if (this.bailAt) { this.bailT -= dt; v.throttle = 0; v.brakeIn = 1; v.steerIn = 0; v.hazard = true; if (v.speed < 1.5 || this.bailT <= 0) { const b = this.bailAt; this.bailAt = null; v.speed < 4 ? this._bail(b.x, b.z) : (this.bailT = 0.5, this.bailAt = b); } return; }
    if (this.pullOutT > 0) { // nosing out of a parking space: indicate, wait for a gap
      v.indicator = 1; v.throttle = 0; v.brakeIn = 1; v.steerIn = 0; this.pullOutT -= dt;
      if (this.pullOutT <= 0) { const sg = this.pullSeg; if (sg && !this._laneClear(sg, sg.lane, M.LANE_OFFSETS[sg.cls][sg.lane] - M.PARK_OFFSET[sg.cls])) this.pullOutT = 0.8; else this.indT = 2; this.indDir = 1; }
      return;
    }
    if (this.haltT > 0) { this.haltT -= dt; v.throttle = 0; v.brakeIn = 1; v.steerIn = 0; this.vRef = 0; return; }
    if (this.panicT > 0) this.panicT -= dt;
    if (this.ignoreT > 0) { this.ignoreT -= dt; if (this.ignoreT <= 0) this.ignoreV = null; }
    if (this.tokNode) { const n = this.tokNode, tk = n._tok; if (tk && tk.holder === this && Math.abs(v.x - n.x) < n.hwV + 3 && Math.abs(v.z - n.z) < n.hwH + 3) tk.until = Math.max(tk.until, G.time + 0.6); else this.tokNode = null; } // keep an unsignalled junction until we are through it
    const s = v.s, cruise = this.mode === 'cruise', pursuit = this.mode === 'pursuit', panic = this.panicT > 0;
    // chasers, getaways and blue lights drive the car to its limits; everyone else drives like a person
    this.aUse = pursuit || (this.mode === 'route' && (this.ignoreTraffic || v.siren)) ? Math.max(this.aMax, (s.accel || 7) * 0.95) : panic ? Math.max(this.aMax, 3.2) : 0;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), lx = fz, lz = -fx, vf = v.vf;
    // measured acceleration (for the speed controller)
    this.axM += ((vf - this.vfPrev) / dt - this.axM) * Math.min(1, dt * 8); this.vfPrev = vf;
    // ---- unstick: reversing out with opposite lock
    if (this.revT > 0) { this.revT -= dt; v.throttle = -0.75; v.steerIn = this.revSteer; v.brakeIn = 0; v.handbrake = false; v.indicator = 0; this.vRef = vf; if (this.revT <= 0) this._afterReverse(); return; }
    // ---- path upkeep
    if (pursuit) this._pursuitPlan(dt);
    else if (cruise) { if (!this.planFrom) { if (!this.rejoin()) { v.throttle = 0; v.brakeIn = 1; return; } } while (this.wps.length < 8) this._extend(); }
    else if (this.mode === 'route' && this.wps.length === 0) { if (this.loop && this._loopPts) { this.wps = smoothRoute(this._loopPts.map((p) => ({ x: p.x, z: p.z, v: 99 })), v); this.wPrev = { x: v.x, z: v.z }; } else { v.throttle = 0; v.brakeIn = 1; v.steerIn = 0; this.vRef = 0; if (this.onArrive) { const f = this.onArrive; this.onArrive = null; f(this); } return; } }
    const wps = this.wps;
    if (!wps.length) { v.throttle = 0; v.brakeIn = 1; return; }
    // ---- where are we on the plan: a junction ahead decides before we drop its stop line
    let w0 = wps[0], d0 = Math.hypot(w0.x - v.x, w0.z - v.z);
    let stopAt = Infinity; this.atLight = false; this.waitJn = false;
    if (cruise) { // the next stop line on the plan (it may sit behind a lane-change or go-round point)
      let ws = w0, ds = d0; for (let k = 0; k < wps.length && k < 4 && !ws.stop; k++) { if (k > 0) ds += Math.hypot(wps[k].x - wps[k - 1].x, wps[k].z - wps[k - 1].z); else ds = d0; if (wps[k].stop) { ws = wps[k]; break; } }
      stopAt = this._junction(ws.stop ? ws : w0, ws.stop ? ds : d0, dt, panic);
    }
    this._advance();
    if (!wps.length) { v.throttle = 0; v.brakeIn = 1; return; }
    w0 = wps[0]; d0 = Math.hypot(w0.x - v.x, w0.z - v.z);
    // ---- awareness (a few times a second): sirens behind, bus stops, a fare at the kerb, danger
    let ind = 0;
    if (cruise) {
      this.scanT -= dt; if (this.scanT <= 0) { this.scanT = 0.4; this._scan(fx, fz, lx, lz, panic); }
      if (this.laneT > 0) this.laneT -= dt; if (this.hurryT > 0) this.hurryT -= dt; if (this.stopCd > 0) this.stopCd -= dt;
      if (this.pullT > 0) { this.pullT -= dt; ind = -1; }
      if (this.indT > 0) { this.indT -= dt; ind = this.indDir; } else { const tw = this._nextTurn(40); if (tw) ind = tw; }
    }
    v.indicator = ind;
    // ---- steering: pure pursuit on the path, with a lateral offset (pull over, swerve, dodge) blended in
    const spd = Math.abs(vf);
    let look = clamp(3.2 + spd * 0.5, 5, pursuit ? 26 : 20);
    if (pursuit && this.direct) look = Math.min(look, Math.max(4, Math.hypot(w0.x - v.x, w0.z - v.z)));
    this._lookPoint(look, _lk);
    let tx = _lk.x, tz = _lk.z;
    // facing the wrong way at a crawl: back round with opposite lock first (a three-point turn), not a scrape along the kerb
    if (this.kturnCd > 0) this.kturnCd -= dt;
    if (!cruise && spd < 4.5 && !(this.kturnCd > 0)) { const he = wrapAngle(Math.atan2(tx - v.x, tz - v.z) - v.yaw); if (Math.abs(he) > 1.9) { this.revT = 1.25; this.revSteer = he > 0 ? -1 : 1; this.kturnCd = 3.5; v.throttle = -0.75; v.steerIn = this.revSteer; v.brakeIn = 0; return; } }
    let latWant = 0;
    if (this.pullT > 0) latWant = -this.pullOff || -1.2;                 // ease over to the right for a siren
    if (this.swerveT > 0) { this.swerveT -= dt; latWant = 3.1; }          // out round something (mission scripts set this)
    if (this.threatT > 0) { this.threatT -= dt; latWant = 2.4 * this.threatSide; }
    if (this.avoidLat) latWant = this.avoidLat;
    this.lat += (latWant - this.lat) * Math.min(1, dt * 2.2);
    if (Math.abs(this.lat) > 0.02) { const ux = tx - v.x, uz = tz - v.z, ul = Math.hypot(ux, uz) || 1; tx += -uz / ul * -this.lat; tz += ux / ul * -this.lat; } // + = left
    this._steerTo(tx, tz, dt);
    // ---- speed plan
    let vDes;
    // never ask for more sideways grip than the car has: speed from the curvature of the arc we are steering on
    const kap = Math.abs(this.kap || 0), aLatMax = cruise ? (panic ? 6 : 3.6) : (s.gripG || 12) * (pursuit ? 0.55 : 0.4);
    const vCurve = kap > 1e-3 ? Math.max(4, Math.sqrt(aLatMax / kap)) : 99;
    if (cruise) {
      const base = (w0.seg ? M.SPEED_LIMIT[w0.seg.cls] : w0.v && w0.v < 30 ? Math.max(w0.v, 8) : 12);
      vDes = base * this.speedMul * (panic ? 1.6 : this.hurryT > 0 ? 1.18 : 1);
      vDes = Math.min(vDes, this._cornerLimit(this.bCom * (panic ? 1.6 : 1), panic ? 1.3 : this.temp === 'pushy' ? 1.08 : 1));
      if (this.pullT > 0) vDes = Math.min(vDes, this.pullSlow ?? 3.5);
      if (G.sky && G.sky.w.rain > 0.5) vDes *= 0.88;
    } else {
      vDes = this.maxSpeed || s.top * 0.9;
      const aLat = (s.gripG || 12) * (pursuit ? 0.58 : 0.4);
      vDes = Math.min(vDes, this._cornerLimit(pursuit ? s.brake * 0.36 : 4.2, 1, aLat));
      // the end of a route: arrive, not overshoot
      if (this.mode === 'route' && !this.loop && wps.length <= 6) { const dl = this._distToEnd(); vDes = Math.min(vDes, Math.sqrt(2 * 3.5 * Math.max(0, dl - 2)) + 0.5); }
    }
    vDes = Math.min(vDes, vCurve);
    if (this.creepT > 0) { this.creepT -= dt; vDes = Math.min(vDes, 3); }
    if (this.bypass) { this.bypass.t += dt; vDes = Math.min(vDes, 8); if (this.bypass.t > 12 || this.ignoreT <= 0) this.bypass = null; }
    if (this.cap) vDes = Math.min(vDes, this.cap);
    this.vDes = vDes;
    // ---- what is in the way: vehicles and people on our path, and the stop line
    let aCmd = this._free(vf, vDes);
    const avoidOnly = (this.mode === 'route' && (this.ignoreTraffic || (v.siren && !this.ignoreTraffic))) || pursuit;
    this.avoidLat = 0;
    const L = this._scanPath(look, avoidOnly, pursuit);
    if (L && !avoidOnly) aCmd = Math.min(aCmd, this._idm(vf, vDes, L.gap, L.vl, L.ped ? 3 : this.s0 * (panic ? 0.6 : 1), panic ? this.T * 0.6 : this.T));
    else if (L && avoidOnly) { // chasers, getaways and ambulances thread round traffic instead of queueing behind it
      if (L.gap < 8 + spd * 0.4 && (L.vl < vf - 1.5 || L.vl < 2.5)) { const sdl = this._dodgeSide(L); if (sdl) this.avoidLat = sdl; else if (!pursuit || L.gap < 7) aCmd = Math.min(aCmd, this._idm(vf, vDes, L.gap, L.vl, 1.5, 0.5)); }
      if (L.ped || (this.mode === 'route' && v.siren && !this.ignoreTraffic && L.gap < 10 && !this.avoidLat)) aCmd = Math.min(aCmd, this._idm(vf, vDes, L.gap, L.vl, L.ped ? 2.5 : 3, 0.6)); // never through people; ambulances do not ram
      else if (L.gap < 3 && L.vl < 2 && !pursuit) aCmd = Math.min(aCmd, this._idm(vf, vDes, L.gap, L.vl, 1, 0.3));
      // boxed in with no way round: a getaway or a chaser shoves through (as a desperate driver would)
      if ((pursuit || this.ignoreTraffic) && !L.ped && L.gap < 4 && spd < 1.2 && !this.avoidLat) { this.shoveT = (this.shoveT || 0) + dt; if (this.shoveT > 2.5) { this.shoveT = 0; this.ignoreV = L.o; this.ignoreT = 3.5; } } else this.shoveT = 0;
    }
    if (stopAt < Infinity) { aCmd = Math.min(aCmd, this._idm(vf, vDes, stopAt, 0, 0.4, 0.45)); if (stopAt < 0.3) aCmd = Math.min(aCmd, -B_HARD); }
    if (pursuit) aCmd = Math.min(aCmd, this._pursuitSpeed(vf, vDes));
    // under lights and siren through a junction: slow right down, and give way to anyone already crossing
    if (this.mode === 'route' && v.siren && !this.ignoreTraffic) aCmd = Math.min(aCmd, this._sirenJunction(vf));
    // ---- danger: a car about to hit us
    if (cruise && !this.out) this._danger(dt, fx, fz);
    if (this.brakeHard > 0) { this.brakeHard -= dt; aCmd = -B_HARD; }
    // ---- queues, jams and deadlocks
    if (cruise || (this.mode === 'route' && !avoidOnly)) this._blocked(dt, L, stopAt, panic);
    // ---- throttle and brake
    this._actuate(aCmd, vDes, vf, dt);
    v.handbrake = false;
    v.lights = G.sky && !v.noLights ? G.sky.lampsOn > 0.3 : false;
    this._progress(dt, aCmd, vDes, L, stopAt);
  }

  // ---- path following
  // drop the waypoints we have reached or driven past (the junction stop line stays while we are held at it)
  _advance() {
    const v = this.v, w = this.wps, route = this.mode === 'route';
    while (w.length > 0) {
      const b = w[0], a = this.wPrev;
      if (b.stop && this.gate && this.gate.n === b.stop && !this.gate.go) break;
      if (w.length === 1 && !route) break; // cruise and pursuit always keep a point ahead
      const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz, t = l2 > 0.04 ? ((v.x - a.x) * dx + (v.z - a.z) * dz) / l2 : 1;
      const d = Math.hypot(b.x - v.x, b.z - v.z), r = w.length === 1 ? 4.5 : 2.2 + Math.abs(v.vf) * 0.09;
      if (d < r || (t >= 1 && d < 25)) { this.wPrev = b; w.shift(); if (b.seg && this.gate && b.stop === this.gate.n) this.gate.passed = true; continue; }
      break;
    }
  }
  // the point `L` metres along the path from where the car is
  _lookPoint(L, out) {
    const v = this.v, w = this.wps; let ax = this.wPrev.x, az = this.wPrev.z, bx = w[0].x, bz = w[0].z;
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = l2 > 0.04 ? clamp(((v.x - ax) * dx + (v.z - az) * dz) / l2, 0, 1) : 1;
    let sx = ax + dx * t, sz = az + dz * t, segRem = Math.sqrt(l2) * (1 - t), rem = L, i = 0;
    for (;;) {
      if (segRem >= rem) { const k = rem / Math.max(1e-6, segRem); out.x = sx + (bx - sx) * k; out.z = sz + (bz - sz) * k; return out; }
      rem -= segRem; sx = bx; sz = bz; i++;
      if (i >= w.length) { // past the last point: carry on along the last direction
        const px = i >= 2 ? w[i - 2].x : ax, pz = i >= 2 ? w[i - 2].z : az, ex = bx - px, ez = bz - pz, el = Math.hypot(ex, ez);
        if (el > 0.5 && this.mode !== 'route') { out.x = bx + ex / el * rem; out.z = bz + ez / el * rem; } else { out.x = bx; out.z = bz; }
        return out;
      }
      bx = w[i].x; bz = w[i].z; segRem = Math.hypot(bx - sx, bz - sz);
    }
  }
  // steer for a point: pure-pursuit curvature turned into a wheel angle, plus feedback on the measured yaw rate
  _steerTo(tx, tz, dt) {
    const v = this.v, s = v.s, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), vf = v.vf, spd = Math.abs(vf);
    const dx = tx - v.x, dz = tz - v.z, ld2 = Math.max(4, dx * dx + dz * dz);
    const lat = dx * fz - dz * fx, fwd = dx * fx + dz * fz; // + = left of us / ahead of us
    let k = 2 * lat / ld2; // curvature of the arc through the target
    this.kap = k;
    if (fwd < 0 && vf >= -0.5) k = Math.sign(lat || 1) * 0.35; // target behind: turn hard toward it
    const steerMax = s.steer / (1 + (spd / 21) * (spd / 21));
    let u = Math.atan(k * s.wb) / steerMax;
    if (spd > 2) u += clamp((k * vf - (v.angVel || 0)) * 0.3, -0.35, 0.35);
    if (vf < -0.5) u = -u;
    v.steerIn = clamp(u, -1, 1);
    void dt;
  }
  _sirenJunction(vf) {
    const v = this.v, w = this.wps; let n = null, d = Math.hypot(w[0].x - v.x, w[0].z - v.z);
    for (let k = 0; k < w.length && k < 10 && d < 45; k++) { if (w[k].jn) { n = w[k].jn; break; } if (k + 1 < w.length) d += Math.hypot(w[k + 1].x - w[k].x, w[k + 1].z - w[k].z); }
    if (!n || Math.hypot(n.x - v.x, n.z - v.z) > 48) return 99;
    let lim = 10; const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), L = vehiclesNear(n.x, n.z, 40, _near3);
    for (const o of L) { if (o === v || o.speed < 2) continue; const hd = Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz; if (Math.abs(hd) > 0.6) continue; if (Math.abs(o.x - n.x) < n.hwV + 6 + o.speed && Math.abs(o.z - n.z) < n.hwH + 6 + o.speed) { lim = 2.5; break; } }
    return clamp((Math.sqrt(lim * lim + 2 * 4 * Math.max(0, d - 6)) - vf) * 1.5, -B_HARD, 99);
  }
  // speed limit from the corners ahead: the slowest point we can still brake down to
  _cornerLimit(b, mul = 1, aLat = 0) {
    const v = this.v, w = this.wps; let dist = Math.hypot(w[0].x - v.x, w[0].z - v.z), lim = 1e9;
    for (let k = 0; k < w.length && dist < 120; k++) {
      let vc = (w[k].v || 99) * mul;
      if (aLat > 0 && k + 1 < w.length) { // a sharp bend in a route: corner speed from the radius
        const a = k > 0 ? w[k - 1] : this.wPrev, p = w[k], c = w[k + 1];
        const t1 = Math.atan2(p.x - a.x, p.z - a.z), t2 = Math.atan2(c.x - p.x, c.z - p.z), turn = Math.abs(wrapAngle(t2 - t1));
        if (turn > 0.12) { const sl = Math.min(Math.hypot(p.x - a.x, p.z - a.z), Math.hypot(c.x - p.x, c.z - p.z)), R = Math.max(3, sl * 0.5 / Math.tan(turn / 2)); vc = Math.min(vc, Math.max(4, Math.sqrt(aLat * R))); }
      }
      lim = Math.min(lim, Math.sqrt(vc * vc + 2 * b * Math.max(0, dist - 1.5)));
      if (k + 1 < w.length) dist += Math.hypot(w[k + 1].x - w[k].x, w[k + 1].z - w[k].z);
    }
    return lim;
  }
  _distToEnd() { const v = this.v, w = this.wps; let d = Math.hypot(w[0].x - v.x, w[0].z - v.z); for (let k = 1; k < w.length; k++) d += Math.hypot(w[k].x - w[k - 1].x, w[k].z - w[k - 1].z); return d; }
  // the turn we are about to make (for the indicator)
  _nextTurn(range) { const v = this.v; for (let k = 0; k < this.wps.length && k < 6; k++) { const w = this.wps[k]; if (w.turn && w.seg) { const d = Math.hypot(w.x - v.x, w.z - v.z); return d < range ? w.turn : 0; } } return 0; }
  // IDM acceleration on an open road
  _free(vf, v0) { v0 = Math.max(0.1, v0); const a = this.aUse || this.aMax; if (vf <= v0) return a * (1 - (Math.max(0, vf) / v0) ** 4); return -Math.min(B_HARD, (vf - v0) * 1.4 + 0.4); }
  // IDM acceleration behind something `gap` metres ahead moving at `vl`
  _idm(vf, v0, gap, vl, s0, T) {
    const a = this.aUse || this.aMax, b = this.aUse ? Math.max(this.bCom, 5) : this.bCom;
    const v = Math.max(0, vf), dv = v - vl, ss = s0 + Math.max(0, v * T + v * dv / (2 * Math.sqrt(a * b)));
    const g = Math.max(0.05, gap), free = this._free(vf, v0);
    return Math.max(-B_HARD, Math.min(free, a) - a * (ss / g) ** 2);
  }
  // desired acceleration into throttle and brake: feed-forward from the car's own figures, feedback on the speed error
  _actuate(aCmd, vDes, vf, dt) {
    const v = this.v, s = v.s, top = s.top || 40;
    if (vf < 0.4 && aCmd < 0.35 && (aCmd < 0 || vDes < 0.3 || this.held)) { v.throttle = 0; v.brakeIn = 0.6; this.vRef = Math.max(0, vf); this.held = true; return; } // standing: hold until there is a real reason to go
    this.held = false;
    this.vRef = clamp(this.vRef + aCmd * dt, vf - 2, vf + 2); if (this.vRef < 0) this.vRef = 0;
    const err = this.vRef - vf;
    if (aCmd > -0.35) {
      const A = Math.max(0.8, (s.accel || 7) * (1 - Math.min(1, (Math.max(0, vf) / top) ** 2) * 0.92));
      v.throttle = clamp(aCmd / A + 0.04 + err * 0.45, 0, 1); v.brakeIn = 0;
    } else {
      const B = Math.max(4, (s.brake || 13) * 0.9);
      v.throttle = 0; v.brakeIn = clamp((-aCmd - 1.0) / B - err * 0.12, 0, 1); // the first metre per second squared comes from lifting off
    }
  }

  // ---- junctions: lights, give way, and never into a box we cannot get out of
  _junction(w0, d0, dt, panic) {
    const v = this.v, n = w0.stop;
    this.minor = false;
    if (!n) { if (this.gate && this.gate.passed) this.gate = null; return Infinity; }
    const dFront = d0 - v.hl, vf = Math.max(0, v.vf);
    let g = this.gate; if (!g || g.n !== n) g = this.gate = { n, go: false, committed: false, passed: false, waitT: 0 };
    if (g.committed) return Infinity;
    if (dFront < 1.0 && g.go) { g.committed = true; return Infinity; }
    if (dFront > 40 + vf * 2.5) { g.go = true; return Infinity; } // too far off to matter yet
    let go = true, light = false;
    if (n.hasLight && !panic) {
      let p = (G.traffic.t + ((n.i + n.j) & 1) * 13) % M.LIGHT_CYCLE; if (w0.axis === 1) p = (p + 13) % M.LIGHT_CYCLE;
      const canStop = vf * vf / (2 * (this.bCom + 2.5)) < dFront - 0.3, mustGo = vf * vf / (2 * B_HARD * 0.85) > dFront + 1.5;
      if (p >= 10 && p < 13 && w0.turn === 1 && (g.sneak || g.waitT > 3) && dFront < 3) { go = true; g.sneak = true; } // a left turn that waited through the green goes as it changes
      else if (p >= 12) { go = mustGo; light = !go; }                                    // red
      else if (p >= 10) { const tTo = dFront / Math.max(vf, 1); go = !canStop || (g.go && tTo < 12 - p - 0.25 && this.temp !== 'calm'); light = !go; } // amber
    } else if (!n.hasLight && !panic && dFront < 15 && n.nlinks > 2) {
      // No signal. The bigger road has priority; between equals the two directions take turns (a stop sign each way):
      // whoever reaches the line first claims the junction for its axis, the opposite approach shares it, and after a
      // few seconds the other axis gets its go, so nobody waits forever and nothing locks up
      const ax = w0.axis, oa = ax === 0 ? [1, 3] : [0, 2], crossCls = Math.max(n.links[oa[0]] ? n.links[oa[0]].cls : 0, n.links[oa[1]] ? n.links[oa[1]].cls : 0), myCls = w0.cls || 1;
      if (crossCls > 0 && myCls <= crossCls) {
        if (dFront > 3.2 && vf > 2.5) go = false; // roll up to the line first
        let tk = n._tok; if (tk && (tk.holder.released || G.time > tk.until)) tk = n._tok = null;
        if (tk && tk.axis !== ax) go = false;
        else if (myCls < crossCls) { /* a side road: wait for a gap in the main road (the box check below) */ }
        else if (go) {
          if (!tk) tk = n._tok = { axis: ax, since: G.time, until: 0, holder: this };
          if (G.time - tk.since < 8 || tk.holder === this) { tk.until = Math.max(tk.until, G.time + 2.4); tk.holder = this; this.tokNode = n; } else go = false; // our axis has had its turn
        }
        this.minor = myCls < crossCls;
      }
    }
    // cross traffic still in the box, a left turn across oncoming traffic, or no room on the far side
    g.why = go ? null : light ? 'light' : 'token';
    if (go && dFront < 12 + vf * 1.6) { g.boxT = (g.boxT || 0) - dt; if (g.boxT <= 0) { g.box = this._boxBlocked(n, w0, dFront); g.boxT = g.box ? 0.15 : 0.08; } if (g.box) { go = false; this.waitJn = true; g.why = g.box; } }
    g.go = go;
    if (!go) { g.waitT += dt; if (light) this.atLight = dFront < 30; return Math.max(0, dFront - 0.6); }
    g.waitT = 0;
    return Infinity;
  }
  _boxBlocked(n, w0, dFront) {
    const v = this.v, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rr = Math.max(n.hwH, n.hwV) + 4, left = w0.turn === 1;
    const L = vehiclesNear(n.x, n.z, 60, _near2);
    for (let i = 0; i < L.length; i++) {
      const o = L[i]; if (o === v) continue; const ox = o.x - n.x, oz = o.z - n.z;
      const ofx = Math.sin(o.yaw), ofz = Math.cos(o.yaw), hd = ofx * fx + ofz * fz, inBox = Math.abs(ox) < n.hwV + 1.5 && Math.abs(oz) < n.hwH + 1.5;
      if (o.speed > 1.2 && Math.abs(hd) < 0.65) { // crossing: in the box, or about to run into it at speed
        const rq = rr + (o.speed > 4 && o.vx * ox + o.vz * oz < 0 ? o.speed * (this.minor ? 3 : 1.2) : 0); if (Math.abs(ox) < rq && Math.abs(oz) < rq) return 'cross';
      }
      if (inBox && o.speed < 1.2 && !o.parked && Math.abs(hd) < 0.65 && dFront < 6) return 'stuckInBox'; // someone stranded across our way
      if (left && hd < -0.7 && o.speed > 2.5 && !inBox) { const lf = (o.x - v.x) * fx + (o.z - v.z) * fz, ll = (o.x - v.x) * fz - (o.z - v.z) * fx; if (lf > 2 && lf < (this.gate && this.gate.sneak ? 16 + rr : 30 + o.speed * 3.2) && ll > -1 && ll < 12) return 'oncoming'; } // turning left: oncoming traffic goes first
      if (left && hd < -0.7 && inBox && o.speed > 1) return 'oncoming';
    }
    // room on the far side: the exit lane must have space for the whole car before we enter
    const ex = w0.exit; if (ex) {
      const d = M.DIRS[ex.dir], need = v.hl * 2 + 2.5;
      for (let i = 0; i < L.length; i++) {
        const o = L[i]; if (o === v || o.speed > 3) continue; const rx = o.x - ex.x, rz = o.z - ex.z, lf = rx * d.x + rz * d.z, ll = rx * -d.z + rz * d.x;
        if (Math.abs(ll) > 1.9 || lf < -2) continue;
        if (lf - extAlong(o, d.x, d.z) < need) return 'noRoom';
      }
    }
    return null;
  }

  // ---- perception along the path. Returns the nearest thing in our way { o, gap, vl, ped } (and sets this.lead)
  _scanPath(look, avoidOnly, pursuit) {
    const v = this.v, w = this.wps, spd = Math.max(0, v.vf), range = Math.max(14, Math.min(90, spd * (pursuit ? 2.2 : 3.2) + 12));
    // the path as a polyline from the car: the look point first (the car drives straight at it), then the plan beyond
    const P = this._pp || (this._pp = []); P.length = 0; P.push(v.x, v.z, _lk.x, _lk.z);
    let acc = Math.hypot(_lk.x - v.x, _lk.z - v.z), lastX = _lk.x, lastZ = _lk.z, started = false;
    for (let k = 0; k < w.length && acc < range; k++) { const p = w[k]; if (!started) { const t = (p.x - v.x) * (_lk.x - v.x) + (p.z - v.z) * (_lk.z - v.z); if (t < acc * acc) continue; started = true; } acc += Math.hypot(p.x - lastX, p.z - lastZ); P.push(p.x, p.z); lastX = p.x; lastZ = p.z; }
    if (P.length < 6 && this.mode !== 'route') { const ex = _lk.x - v.x, ez = _lk.z - v.z, el = Math.hypot(ex, ez) || 1; P.push(_lk.x + ex / el * range, _lk.z + ez / el * range); }
    const tv = pursuit && this.target ? (this.target.s ? this.target : this.target.inVehicle ? this.target.vehicle : this.target.vehicle || null) : null;
    const cw = v.hw + (pursuit ? 0.25 : 0.4);
    let best = null, bg = 1e9;
    const L = vehiclesNear(v.x, v.z, range + 8, _near2), rr = (range + 8) * (range + 8);
    for (let i = 0; i < L.length; i++) {
      const o = L[i]; if (o === v || o === tv || o === this.ignoreV || (o === this.creepV && this.creepT > 0)) continue;
      const ddx = o.x - v.x, ddz = o.z - v.z; if (ddx * ddx + ddz * ddz > rr) continue;
      const r = this._onPath(P, o.x, o.z); if (!r) continue;
      const along = extAlong(o, r.dx, r.dz), across = extAcross(o, r.dx, r.dz);
      if (Math.abs(r.lat) > cw + across - (o.parked ? 0.15 : 0)) continue;
      const gap = r.s - v.hl - along; if (r.s < v.hl * 0.4 || gap < -1.2) continue; // alongside or behind us
      let vl = o.vx * r.dx + o.vz * r.dz;
      // crossing our path and gone before we get there: ignore it
      const vlat = o.vx * r.dz - o.vz * r.dx, sideOut = cw + across + 0.4 - (vlat * r.lat > 0 ? Math.abs(r.lat) : -Math.abs(r.lat));
      if (Math.abs(vlat) > 2.5 && Math.abs(vl) < Math.abs(vlat)) { if (sideOut / Math.abs(vlat) < Math.max(0, gap) / Math.max(spd, 1) - 0.4) continue; vl = 0; }
      if (gap < bg) { bg = gap; best = this._lr || (this._lr = { o: null, gap: 0, vl: 0, ped: false, lat: 0, dx: 0, dz: 0 }); best.o = o; best.gap = gap; best.vl = vl; best.ped = false; best.lat = r.lat; best.dx = r.dx; best.dz = r.dz; }
    }
    // people in the road (and the player on foot)
    const pr2 = (range * 0.75) ** 2;
    for (let i = 0; i < _walkers.length; i++) {
      const p = _walkers[i];
      const dx = p.x - v.x, dz = p.z - v.z; if (dx * dx + dz * dz > pr2) continue;
      const r = this._onPath(P, p.x, p.z); if (!r || Math.abs(r.lat) > v.hw + 0.55) continue;
      const gap = r.s - v.hl - 0.3; if (gap < -0.5 || r.s < 0) continue;
      if (pursuit && p === this.target) continue;
      if (gap < bg) { bg = gap; best = this._lr || (this._lr = {}); best.o = p; best.gap = gap; best.vl = 0; best.ped = true; best.lat = r.lat; best.dx = r.dx; best.dz = r.dz; }
    }
    this.lead = best ? best.o : null; this.leadGap = best ? best.gap : 1e9;
    return best;
  }
  // along-path distance and side offset of a point against a polyline [x0,z0,x1,z1,...]
  _onPath(P, x, z) {
    let acc = 0, bestLat = 1e9, res = null;
    for (let k = 0; k + 3 < P.length; k += 2) {
      const ax = P[k], az = P[k + 1], bx = P[k + 2], bz = P[k + 3], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
      if (l < 0.01) continue; const ux = dx / l, uz = dz / l, rx = x - ax, rz = z - az, t = rx * ux + rz * uz;
      const lastSeg = k + 4 >= P.length;
      if ((t >= -1.5 || k === 0) && (t <= l + 1.5 || lastSeg && t <= l + 4)) { const lat = rx * uz - rz * ux; if (Math.abs(lat) < Math.abs(bestLat)) { bestLat = lat; res = this._op || (this._op = { s: 0, lat: 0, dx: 0, dz: 0 }); res.s = acc + clamp(t, 0, l + 4); res.lat = lat; res.dx = ux; res.dz = uz; } }
      acc += l;
    }
    return res;
  }
  // which way round a slower car ahead (for chasers and getaways): a lateral offset (+ = left), or 0 when neither side is free
  _dodgeSide(L) {
    const v = this.v, o = L.o; if (L.ped) return 0;
    const need = extAcross(o, L.dx, L.dz) + v.hw + 0.6, order = L.lat > 0 ? [-1, 1] : [1, -1]; // it leans left of our line: pass on its right first
    for (const sd of order) {
      const off = L.lat + sd * need; if (Math.abs(off) > 4.2) continue;
      const sx = o.x + L.dz * sd * need, sz = o.z - L.dx * sd * need; // beside it, on that side
      if (G.col.pointBlocked(sx, sz, v.hw * 0.9, v.y + 0.3, v.y + 1.4)) continue;
      let busy = false; const NL = vehiclesNear(sx, sz, 8, _near3); for (const q of NL) { if (q === v || q === o) continue; if (Math.hypot(q.x - sx, q.z - sz) < q.hl + v.hw + 0.3) { busy = true; break; } }
      if (!busy) return off;
    }
    return 0;
  }

  // ---- stuck behind something: queue, honk, change lane, go round, or (two of us nose to nose) let one through
  _blocked(dt, L, stopAt, panic) {
    const v = this.v, w0 = this.wps[0], spd = v.speed;
    const blocked = L && !L.ped && L.gap < 6 && spd < 0.6 && L.o.speed < 0.6 && stopAt === Infinity && this.vDes > 2;
    const lo = L && L.o;
    if (lo && lo.ai && lo.ai.atLight && L.gap < 12) this.atLight = true; // part of a queue at a red light
    if (L && L.ped && L.gap < 5 && spd < 0.5) { this.pedT = (this.pedT || 0) + dt; if (this.pedT > 2.5 && this.honkT <= 0) { if (G.audio) G.audio.horn(v); this.honkT = rand(3, 6); if (lo === G.player && v.driver && v.driver.say && chance(0.5)) v.driver.say('honk'); } } else this.pedT = 0;
    // he is not going to move: round him, on whichever side is free (a pushy one soon, a mild one after a while)
    if (this.pedT > (this.temp === 'pushy' ? 2.4 : this.temp === 'normal' ? 4.2 : 6.5) && stopAt === Infinity && G.time > (this.pedGo || 0)) {
      this.pedGo = G.time + 1; if (this._goRound(lo, L.gap, 1) || this._goRound(lo, L.gap, -1)) { this.pedT = 0; return; }
    }
    if (!blocked) { this.blockedT = Math.max(0, this.blockedT - dt * 2); this.slowT = L && L.gap < 25 && L.vl < this.vDes * 0.65 && !L.ped && spd > 3 ? this.slowT + dt : Math.max(0, this.slowT - dt); this._overtake(L, panic); return; }
    this.blockedT += dt;
    const pat = this.patience, cruise = this.mode === 'cruise';
    const ba = lo.ai, nowhere = goingNowhere(lo) || (ba && ba.bailed), queue = ba && (ba.atLight || ba.waitJn || (ba.lead && ba.leadGap < 8 && ba.blockedT > 0.5 && !goingNowhere(ba.lead)));
    // two cars each waiting for the other: the one with the lower plate number edges through
    if (ba && this.blockedT > 4 && ba.blockedT > 2.5 && v.id < lo.id && (ba.lead === v || (ba.lead && ba.lead.ai && ba.lead.ai.lead === v))) { this.creepV = lo; this.creepT = 3.5; this.blockedT = 2; }
    if (this.blockedT > pat * 0.5 && this.honkT <= 0 && !this.atLight && !queue) { if (G.audio) G.audio.horn(v); this.honkT = rand(2.5, 6); const d = v.driver; if (d && d.say && lo.isPlayer && chance(0.5)) d.say('honk'); }
    // a car really going nowhere (parked, wrecked, empty, its driver out arguing): change lane, or go round it
    if (this.blockedT > Math.min(pat, nowhere ? 3 : pat) && (nowhere || (!queue && this.blockedT > 20))) {
      const sg = w0 && w0.seg; let moved = false;
      if (cruise && sg && this.laneT <= 0) { const nl = M.LANE_OFFSETS[sg.cls].length; if (nl > 1) moved = this._changeLane(sg.lane > 0 ? sg.lane - 1 : sg.lane + 1) || (sg.lane > 0 && sg.lane < nl - 1 && this._changeLane(sg.lane + 1)); }
      if (!moved && this.laneT <= 0) moved = this._goRound(lo, L.gap);
      if (moved) this.blockedT = pat * 0.3; else this.laneT = 1.2; // try again shortly
    }
  }
  // held up by someone slower: overtake when the next lane is free
  _overtake(L, panic) {
    if (this.mode !== 'cruise' || !L || panic) return;
    const w0 = this.wps[0], sg = w0 && w0.seg; if (!sg || this.laneT > 0) return;
    if (this.slowT > (this.temp === 'pushy' ? 1.2 : this.temp === 'normal' ? 3 : 6)) {
      const nl = M.LANE_OFFSETS[sg.cls].length; this.slowT = 0;
      if (nl > 1 && !this._changeLane(sg.lane > 0 ? sg.lane - 1 : sg.lane + 1)) this.laneT = 1.5;
    }
  }
  // ---- danger: a car (usually the player's) about to hit us. Brake hard, and swerve away when there is room
  _danger(dt, fx, fz) {
    const v = this.v; if (this.dangerCd > 0) { this.dangerCd -= dt; return; } this.dangerCd = 0.1;
    const L = vehiclesNear(v.x, v.z, 45, _near2);
    for (let i = 0; i < L.length; i++) {
      const o = L[i]; if (o === v || o.speed < 7 || (o.ai && o.ai.mode === 'cruise' && !o.ai.panicT)) continue;
      const rx = o.x - v.x, rz = o.z - v.z, rvx = o.vx - v.vx, rvz = o.vz - v.vz, rv2 = rvx * rvx + rvz * rvz; if (rv2 < 25) continue;
      const tca = -(rx * rvx + rz * rvz) / rv2; if (tca < 0 || tca > 2.2) continue;
      const cx = rx + rvx * tca, cz = rz + rvz * tca, miss = Math.hypot(cx, cz), rl = Math.sqrt(rv2), ux = rvx / rl, uz = rvz / rl;
      if (miss > extAcross(v, ux, uz) + extAcross(o, ux, uz) + 0.45) continue; // they will pass clear
      // where is it coming from? swerve to the side away from it (only if that side is open road)
      const side = (rx * fz - rz * fx) > 0 ? -1 : 1, sx = v.x + fz * side * 2.8 + fx * 4, sz = v.z - fx * side * 2.8 + fz * 4;
      if (M.isRoad(sx, sz) && !G.col.pointBlocked(sx, sz, 1, v.y + 0.3, v.y + 1.4) && v.speed > 4) { this.threatT = 0.9; this.threatSide = side; }
      const ahead = rx * fx + rz * fz > -v.hl;
      if (ahead || v.speed < 6) this.brakeHard = 0.7; // coming at us or across us: stand on the brakes
      if (G.audio && this.honkT <= 0) { G.audio.horn(v); this.honkT = 2.5; }
      if (o.isPlayer && v.driver && v.driver.say && chance(0.5)) v.driver.say('nearmiss', true);
      this.dangerCd = 1.2; break;
    }
  }
  // ---- unsticking: no progress while trying to move
  _progress(dt, aCmd, vDes, L, stopAt) {
    const v = this.v, P = this.prog; P.t += dt;
    if (P.t < 1.2) return;
    const nudge = this.mode !== 'cruise' && L && L.gap < 5 && !L.ped && L.o.speed < 1; // a chaser or mission car boxed in by a stopped car
    const moved = Math.hypot(v.x - P.x, v.z - P.z), want = vDes > 1.5 && (aCmd > 0.2 || nudge) && stopAt === Infinity && !(L && L.gap < 4 && !L.ped && L.o.speed < 0.5 && this.mode === 'cruise');
    if (want && moved < 0.5 * P.t && (v.throttle > 0.25 || nudge)) this.stuckT += P.t; else this.stuckT = Math.max(0, this.stuckT - P.t * 1.5);
    P.t = 0; P.x = v.x; P.z = v.z;
    if (this.stuckT > (this.mode === 'cruise' ? 2.6 : this.mode === 'pursuit' ? 1.3 : 2)) {
      this.stuckT = 0; this.stuckN = G.time - this.stuckAt < 40 ? this.stuckN + 1 : 1; this.stuckAt = G.time;
      // back out with the wheel the other way to where we want to go
      const w = this.wps[0], tx = w ? w.x : v.x + Math.sin(v.yaw), tz = w ? w.z : v.z + Math.cos(v.yaw), err = wrapAngle(Math.atan2(tx - v.x, tz - v.z) - v.yaw);
      this.revT = rand(1.1, 1.7); this.revSteer = err > 0 ? -1 : 1; if (Math.abs(err) < 0.25) this.revSteer = chance(0.5) ? 0.6 : -0.6;
    }
  }
  _afterReverse() {
    const v = this.v;
    if (this.mode === 'cruise') this.rejoin();
    else if (this.mode === 'route' && this.dest && this.stuckN >= 2 && this.routeSpeed) { const d = this.dest, cb = this.onArrive, n = this.stuckN; this.driveTo(d.x, d.z, this.routeSpeed, cb); this.stuckN = n; } // (still counting: propphys.js lets him push a post over)
    else if (this.mode === 'pursuit') { this.forceRouteT = 3; this.replanT = 0; }
    this.wPrev = { x: v.x, z: v.z };
  }
  // nothing coming the other way where we would pull out?
  _oncomingClear(fx, fz, lx, lz) {
    const v = this.v, L = vehiclesNear(v.x, v.z, 45, _near2);
    for (let i = 0; i < L.length; i++) {
      const o = L[i]; if (o === v || o.speed < 1.5) continue;
      const dx = o.x - v.x, dz = o.z - v.z;
      const lf = dx * fx + dz * fz, ll = dx * lx + dz * lz;
      if (ll > 1.2 && ll < 6 && lf > -6 && lf < 34 && (o.vx * fx + o.vz * fz) < 2) return false;
    }
    return true;
  }
  // slow look around: emergency vehicles coming up behind, the bus stop ahead, a passenger waving
  _scan(fx, fz, lx, lz, panic) {
    const v = this.v, L = vehiclesNear(v.x, v.z, 62, _near2);
    if (!panic) {
      for (let i = 0; i < L.length; i++) {
        const o = L[i]; if (!o.siren || o === v || o.speed < 5) continue;
        const dx = o.x - v.x, dz = o.z - v.z;
        const lf = dx * fx + dz * fz, ll = dx * lx + dz * lz, same = (Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz);
        if (lf > -2 || lf < -60 || Math.abs(ll) > 11 || same < 0.6) continue;
        // pull over to the kerb side of our lane and let it by; stop if it is right behind us in our lane
        const sg = this.wps[0] && this.wps[0].seg;
        let room = 1.3; if (sg) { const offs = M.LANE_OFFSETS[sg.cls], o2 = offs[sg.lane], kerb = M.ROAD_W[sg.cls] / 2; room = sg.lane === offs.length - 1 ? clamp(kerb - o2 - v.hw - 0.35 - (M.PARK_OFFSET[sg.cls] ? 2.2 : 0), 0.4, 1.6) : 1.6; }
        this.pullT = 2.2; this.pullOff = room; this.pullSlow = Math.abs(ll) < 2.2 && lf > -25 ? 1.5 : 4;
        if (sg && this.laneT <= 0) { const nl = M.LANE_OFFSETS[sg.cls].length; if (sg.lane < nl - 1) this._changeLane(sg.lane + 1); } // clear the fast lane
        break;
      }
    }
    if (v.type === 'metro' && this.stopCd <= 0 && v.speed > 2 && !panic) { // buses pull in at shelters on their side of the road
      const PL = G.props.near(v.x, v.z, 13, _pr);
      for (let i = 0; i < PL.length; i++) {
        const q = PL[i]; if (q.type !== 'busstop') continue;
        const dx = q.x - v.x, dz = q.z - v.z, lf = dx * fx + dz * fz, ll = dx * lx + dz * lz;
        if (lf < 1 || lf > 11 || ll > -1.5 || ll < -10) continue;
        this.stopCd = 30; this.halt(rand(4.5, 7)); this.indT = 6; this.indDir = -1; v.indicator = -1;
        if (G.peds && dist2(v.x, v.z, G.player.x, G.player.z) < 85) { // someone gets off
          const n = randInt(0, 2); for (let k = 0; k < n; k++) { v.doorPos(-1, _e); const x = _e.x - lx * 1.2 + fx * (k * 1.6 + 1), z = _e.z - lz * 1.2 + fz * (k * 1.6 + 1); if (!G.col.pointBlocked(x, z, 0.4)) G.peds.spawn({ x, z, kind: 'civ', role: 'civ', state: 'walk' }); }
        }
        break;
      }
    }
    const f = this.fare; // a cab that has been flagged down
    if (f) {
      const p = f.ped; f.t += 0.4;
      if (p.dead || p.removed || f.t > 26 || panic || (p.state !== 'idle' && p.state !== 'goto' && !p.vehicle)) { this.fare = null; v.taxiFree = true; return; }
      if (p.vehicle === v) { this.fare = null; this.haltT = 0.8; this.indT = 2; this.indDir = 1; return; }
      if (!f.stopped && dist2(v.x, v.z, p.x, p.z) < 9 + v.speed * 0.6) { f.stopped = true; this.halt(9); this.indT = 9; this.indDir = -1; v.doorPos(-1, _e); p.goTo(_e.x, _e.z, true, (q) => { if (!v.removed && dist2(q.x, q.z, v.x, v.z) < 5 && v.driver && v.driver !== 'player') { q.enterVehicle(v, 1); } else { q.block = null; q.setState('walk'); } }, 1.3); }
    }
  }

  // ---- police (and gang) pursuit driving
  // Close and in plain sight: straight at the target, with a lead, and the unit's tactic. Otherwise: along the roads.
  _clearLine(x, z) {
    const v = this.v, y = v.y + 0.75, dx = x - v.x, dz = z - v.z, d = Math.hypot(dx, dz) || 1, px = -dz / d * (v.hw * 0.8), pz = dx / d * (v.hw * 0.8);
    return G.col.lineOfSight(v.x + px, y, v.z + pz, x + px, y, z + pz) && G.col.lineOfSight(v.x - px, y, v.z - pz, x - px, y, z - pz);
  }
  _pursuitPlan(dt) {
    const v = this.v, t = this.target; if (!t) return;
    this.replanT -= dt; if (this.forceRouteT > 0) this.forceRouteT -= dt; if (this.tacT > 0) this.tacT -= dt;
    const tv = t.s ? t : (t.inVehicle ? t.vehicle : (t.vehicle || null));
    const tx = t.x, tz = t.z, d = Math.hypot(tx - v.x, tz - v.z);
    this.checkT = (this.checkT || 0) - dt;
    if (this.checkT <= 0) { this.checkT = 0.25; this.pathOk = d < 85 && this.forceRouteT <= 0 && this._clearLine(tx, tz) && G.col.lineOfSight(v.x, v.y + 1.2, v.z, tx, (t.y || 0) + 1.2, tz); }
    this.direct = this.pathOk;
    if (this.direct) {
      const tvx = tv ? tv.vx : (t.vx || 0), tvz = tv ? tv.vz : (t.vz || 0), closing = Math.max(4, v.speed - ((tvx * (tx - v.x) + tvz * (tz - v.z)) / (d || 1)));
      const lead = clamp(d / closing, 0, 1.1);
      let ax = tx + tvx * lead, az = tz + tvz * lead;
      if (lead > 0.2 && Math.hypot(tvx, tvz) > 4 && !this._clearLine(ax, az)) { ax = tx; az = tz; } // the lead point is round a corner: aim at the car itself
      this.maxSpeed = v.s.top;
      const tsp = tv ? tv.speed : (t.speed || 0);
      if (tsp < 4 && this.noRam) { const stopAt = 8 + (this.slot || 0) * 5; this.maxSpeed = Math.min(this.maxSpeed, Math.max(d < stopAt ? 0.05 : 2, Math.sqrt(2 * 5 * Math.max(0, d - stopAt)))); } // pull up in a staggered ring round a stopped suspect, not on top of each other
      else if (d < 9 && tsp < 4) this.maxSpeed = Math.max(2, d - 5);
      if (this.noRam && !tv) this.maxSpeed = Math.min(this.maxSpeed, d < 11 ? 0.05 : Math.max(2.5, Math.sqrt(11 * (d - 11)))); // police pull up short of someone on foot instead of running them down
      this.matchV = null; this.follow = null;
      if (tv && tv.speed > 6 && this.tactic && this.tactic !== 'ram') { const a = this._tactic(tv, dt); if (a) { ax = a.x; az = a.z; } }
      this.wps.length = 0; this.wps.push({ x: ax, z: az, v: 99 }); this.wPrev.x = v.x; this.wPrev.z = v.z;
      this.replanT = Math.min(this.replanT, 0.3);
    } else {
      // along the roads: re-plan when the target has moved on, or now and then
      const n = M.nearestNode(tx, tz), key = n ? n.key : null;
      if (this.replanT <= 0 || this.wps.length === 0 || key !== this.pathKey) {
        this.replanT = 1.5; this.pathKey = key;
        const pts = laneRouteBetween(v.x, v.z, tx, tz, { fx: Math.sin(v.yaw), fz: Math.cos(v.yaw), offK: 0.6 });
        if (pts) { pts.shift(); this.wps = pts.map((p) => ({ x: p.x, z: p.z, v: p.v || 99 })); }
        else { this.wps.length = 0; this.wps.push({ x: tx, z: tz, v: 99 }); }
        this.wPrev = { x: v.x, z: v.z };
      } else if (this.wps.length) { const last = this.wps[this.wps.length - 1]; if (Math.hypot(last.x - tx, last.z - tz) < 30) { last.x = tx; last.z = tz; } } // the end of the line follows the target
      this.maxSpeed = v.s.top * 0.95;
    }
    if (this.cap) this.maxSpeed = Math.min(this.maxSpeed, this.cap);
  }
  // where a pursuit car wants to be relative to the target car: the unit's tactic
  _tactic(tv, dt) {
    const v = this.v, s = Math.sin(tv.yaw), c = Math.cos(tv.yaw), rx = v.x - tv.x, rz = v.z - tv.z, lf = rx * s + rz * c, ll = rx * c - rz * s;
    const side = ll >= 0 ? 1 : -1, wide = tv.hw + v.hw + 0.5, at = (px, pz) => { _e.x = tv.x + px * c + pz * s; _e.z = tv.z - px * s + pz * c; return _e; };
    const T = this.tactic;
    if (T === 'tail') { const k = this.slot || 0; this.follow = { o: tv, gap: 8 + k * 7 }; return k ? at((k & 1 ? 1 : -1) * 1.6, -(8 + k * 7) + 4) : null; } // the second and later cars stagger behind
    this.follow = null;
    if (T === 'pit') {
      const P = this.pit || (this.pit = { phase: 'line', t: 0, side, cd: 0 }); P.t += dt; if (P.cd > 0) { P.cd -= dt; return at(side * (wide + 1.5), -tv.hl - v.hl - 5); }
      // line up beside the target's rear quarter, matching its speed
      const want = -tv.hl * 0.5 - v.hl * 0.35;
      if (P.phase === 'line') {
        if (Math.abs(ll) < wide + 1.4 && Math.abs(lf - want) < 1.6 && Math.abs(v.speed - tv.speed) < 4) { P.phase = 'turn'; P.t = 0; P.side = side; }
        this.matchV = tv.speed + clamp((want - lf) * 0.8, -5, 7);
        return at(P.side * wide, want + 4 + tv.speed * 0.25);
      }
      // turn in across its tail, then peel off
      this.matchV = tv.speed + 2.5;
      if (P.t > 1.1 || Math.abs(ll) > wide + 3) { P.phase = 'line'; P.cd = rand(2.5, 4.5); P.side = -P.side; }
      return at(-P.side * 1.2, -tv.hl * 0.4 + 2.5);
    }
    this.matchV = null;
    if (T === 'box') {
      if (lf < tv.hl + v.hl + 4) return at(side * (wide + 0.6), lf + 14 + tv.speed * 0.3);                                     // go past
      this.matchV = Math.max(4, tv.speed * 0.55); return at(0, lf + 5);                                                        // then sit on the brakes in front
    }
    return null;
  }
  // speed for the pursuit: match the target when lined up, follow at a distance when tailing
  _pursuitSpeed(vf, vDes) {
    let a = 99;
    if (this.direct && this.matchV != null) a = Math.min(a, (this.matchV - vf) * 1.6);
    const f = this.follow; if (this.direct && f && f.o) { const o = f.o, gap = Math.hypot(o.x - this.v.x, o.z - this.v.z) - this.v.hl - o.hl; a = Math.min(a, this._idm(vf, vDes, gap, Math.max(0, o.vx * Math.sin(this.v.yaw) + o.vz * Math.cos(this.v.yaw)), f.gap, 0.45)); }
    return clamp(a, -B_HARD, 99);
  }
}
// round off the corners of a hand-made route so cars do not clip the kerb (only long legs; short ones are deliberate)
function smoothRoute(pts, v) {
  if (pts.length < 2) return pts;
  const out = []; let px = v.x, pz = v.z;
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k], n = pts[k + 1];
    if (!n) { out.push(p); break; }
    const ax = p.x - px, az = p.z - pz, bx = n.x - p.x, bz = n.z - p.z, la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    const turn = la > 0.1 && lb > 0.1 ? Math.acos(clamp((ax * bx + az * bz) / (la * lb), -1, 1)) : 0;
    if (turn > 0.5 && la > 18 && lb > 18 && turn < 2.6) {
      const e = Math.min(9, la * 0.4, lb * 0.4), E = { x: p.x - ax / la * e, z: p.z - az / la * e }, S = { x: p.x + bx / lb * e, z: p.z + bz / lb * e };
      out.push({ x: E.x, z: E.z, v: p.v });
      for (const t of [0.33, 0.66]) { const A = (1 - t) * (1 - t), B = 2 * t * (1 - t), C = t * t; out.push({ x: A * E.x + B * p.x + C * S.x, z: A * E.z + B * p.z + C * S.z, v: p.v }); }
      out.push({ x: S.x, z: S.z, v: p.v });
    } else out.push(p);
    px = p.x; pz = p.z;
  }
  return out;
}

export class Traffic {
  constructor() {
    this.drivers = []; this.t = rand(0, 20); this.spawnT = 0; this.parkT = 0; this.cap = G.quality.traffic; this.parkCap = G.quality.parked;
    this.parked = new Map(); this.fixedDone = new Map(); this.enabled = true; this.density = 1; this.pullT = rand(4, 9); this.visT = 0;
  }
  // something frightening nearby (gunfire, an explosion): drivers floor it, and some who are stuck bail out
  alarm(x, z, r, kind) {
    for (const d of this.drivers.slice()) {
      const v = d.v; if (d.mode !== 'cruise' || d.out || d.bailed || dist2(v.x, v.z, x, z) > r) continue;
      const near = dist2(v.x, v.z, x, z) < r * 0.55;
      if ((kind === 'gunfire' || kind === 'explosion') && near && (v.speed < 4 || d.blockedT > 1 || d.atLight) && chance(kind === 'explosion' ? 0.6 : 0.35)) d._bail(x, z);
      else d.panic(kind === 'explosion' ? 16 : 10);
    }
  }
  // the player leans on the horn: people ahead get a move on, or get out of the lane
  onHorn(pv) {
    const fx = Math.sin(pv.yaw), fz = Math.cos(pv.yaw), lx = fz, lz = -fx;
    for (const d of this.drivers) {
      if (d.mode !== 'cruise' || d.out) continue; const v = d.v;
      const dx = v.x - pv.x, dz = v.z - pv.z, lf = dx * fx + dz * fz, ll = dx * lx + dz * lz;
      if (lf < 2 || lf > 30 || Math.abs(ll) > 3.2 || (Math.sin(v.yaw) * fx + Math.cos(v.yaw) * fz) < 0.5) continue;
      if (d.atLight) { if (d.temp === 'pushy' && d.honkT <= 0) { if (G.audio) G.audio.horn(v); d.honkT = 4; } continue; }
      if (d.temp === 'calm' && chance(0.6)) continue;
      const sg = d.wps[0] && d.wps[0].seg; let moved = false;
      if (sg && d.laneT <= 0) { const nl = M.LANE_OFFSETS[sg.cls].length; if (sg.lane < nl - 1) moved = d._changeLane(sg.lane + 1); }
      if (!moved) d.hurryT = 5;
      if (d.temp === 'pushy' && v.driver && v.driver.say && chance(0.4)) v.driver.say('honk');
    }
  }
  // a walker wants a cab: the nearest free one coming their way pulls over for them
  hail(ped) {
    for (const d of this.drivers) {
      const v = d.v; if (v.type !== 'cabbie' || !v.taxiFree || d.mode !== 'cruise' || d.fare || d.out || d.panicT > 0) continue;
      const dx = ped.x - v.x, dz = ped.z - v.z, dd = Math.hypot(dx, dz); if (dd > 65 || dd < 14) continue;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); if ((dx * fx + dz * fz) / dd < 0.82) continue;
      if ((dx * fz - dz * fx) > 0) continue; // only cabs with the kerb on their right
      d.fare = { ped, t: 0, stopped: false }; v.taxiFree = false;
      ped.say('hail', true); ped._idleAt('wave', 24, Math.atan2(-dx, -dz));
      return true;
    }
    return false;
  }
  // create a car with an AI driver cruising from node A in direction dir
  spawnCruiser(type, A, dir, t = 0.5, lane = null, opts = {}) {
    const link = A.links[dir]; if (!link) return null;
    const B = M.nodes.get(link.to), d = M.DIRS[dir], r = right(d), cls = link.cls, nl = M.LANE_OFFSETS[cls].length;
    lane = lane ?? randInt(0, nl - 1); const off = M.LANE_OFFSETS[cls][lane];
    const x = A.x + (B.x - A.x) * t + r.x * off, z = A.z + (B.z - A.z) * t + r.z * off;
    if (!G.vehicles.isClear(x, z, 8)) return null;
    const v = G.vehicles.spawn(type, x, z, M.roadYawForDir(dir), opts);
    if (cls === 3 && dir % 2 === 0 && A.j >= 19 && A.j <= 21) v.y = M.groundHeight(x, z);
    const drv = new Driver(v, 'cruise'); drv.startOn(A, dir, lane);
    if (type === 'metro' || type === 'atlas') { drv.speedMul = Math.min(drv.speedMul, 0.92); drv.temp = drv.temp === 'pushy' ? 'normal' : drv.temp; drv.aMax = Math.min(drv.aMax, 1.6); }
    // already rolling at a sensible speed, so a car that comes into view is driving, not launching
    const v0 = M.SPEED_LIMIT[cls] * 0.7; v.vx = d.x * v0; v.vz = d.z * v0; drv.vRef = v0; drv.vfPrev = v0;
    this.drivers.push(drv);
    return v;
  }
  addDriverPed(v, kind = 'civ', opts = {}) { const p = G.peds.spawn({ x: v.x, z: v.z, kind, role: 'civ', state: 'stand', ...opts }); p.enterVehicle(v, 0); return p; }
  // an AI-driven vehicle for missions/police; returns {v, drv, ped}
  spawnDriven(type, x, z, yaw, pedOpts = {}, vehOpts = {}) {
    const v = G.vehicles.spawn(type, x, z, yaw, vehOpts); const ped = this.addDriverPed(v, pedOpts.kind || 'civ', pedOpts);
    const drv = new Driver(v, 'route'); this.drivers.push(drv); return { v, drv, ped };
  }
  // ambient cars come in out of sight: behind buildings, behind the camera, or far down a side street
  _spawnAmbient() {
    const P = G.player, pv = P.inVehicle ? P.vehicle : null;
    const i0 = Math.round(P.x / M.PITCH), j0 = Math.round(P.z / M.PITCH);
    // a driver is met by traffic coming the other way: bias the search ahead of a moving player
    const bx = pv && pv.speed > 6 ? Math.sin(pv.yaw) * 1.4 : 0, bz = pv && pv.speed > 6 ? Math.cos(pv.yaw) * 1.4 : 0;
    for (let tries = 0; tries < 6; tries++) {
      const n = M.getNode(i0 + Math.round(bx) + randInt(-3, 3), j0 + Math.round(bz) + randInt(-3, 3)); if (!n) continue;
      const dirs = []; for (let d = 0; d < 4; d++) if (n.links[d]) dirs.push(d); if (!dirs.length) continue;
      const dir = pick(dirs), link = n.links[dir], B = M.nodes.get(link.to), t = rand(0.25, 0.75);
      const x = n.x + (B.x - n.x) * t, z = n.z + (B.z - n.z) * t, dd = dist2(x, z, P.x, P.z);
      const SR = G.quality.trafficSpawn; if (SR ? (dd < SR[0] || dd > (tries < 3 ? SR[1] : SR[2])) : (dd < 70 || dd > (tries < 3 ? 165 : 200))) continue; // close in first, so the street around the player is busy
      if (inView(x, M.groundHeight(x, z), z, 300)) continue;
      const dist = M.districtAt(x, z); if (!dist) continue;
      let type = pick(TYPES_BY_DISTRICT[dist.id] || TYPES_BY_DISTRICT.MIDTOWN);
      if (link.cls === 1 && (type === 'metro' || type === 'atlas') && chance(0.7)) type = 'calder';
      const cop = chance(0.03);
      if (cop) type = 'cruiser';
      const v = this.spawnCruiser(type, n, dir, t, null, { owner: cop ? 'police' : 'traffic' });
      if (!v) continue;
      const ped = this.addDriverPed(v, cop ? 'cop' : (dist.id === 'CROWN' || dist.id === 'VISTA') ? 'suit' : 'civ', cop ? { role: 'cop', faction: 'police', weapon: 'pistol', health: 110, accuracy: 0.45 } : {});
      if (type === 'cabbie') v.taxiFree = true;
      void ped; return;
    }
  }
  // now and then a parked car gets an owner who indicates, waits for a gap and drives away
  _pullOut() {
    const P = G.player; let n = 0; for (const d of this.drivers) if (d.mode === 'cruise') n++;
    if (n >= this.cap + 2) return;
    for (const [key, v] of this.parked) {
      if (key[0] !== 'v' && key[0] !== 'h') continue;
      if (v.removed || !v.parked || v.driver || v.isPlayer || v.persist || v.mission || v.dead || v.health < v.maxHealth) continue;
      const dd = dist2(v.x, v.z, P.x, P.z); if (dd < 30 || dd > 115) continue;
      if (!chance(0.35)) continue;
      const q = key.slice(1).split('_').map(Number), i = q[0], j = q[1], s = q[3];
      let A, dir;
      if (key[0] === 'v') { dir = s > 0 ? 0 : 2; A = M.getNode(i, s > 0 ? j + 1 : j); } else { dir = s > 0 ? 1 : 3; A = M.getNode(s > 0 ? i : i + 1, j); }
      if (!A || !A.links[dir]) continue;
      const link = A.links[dir], B = M.nodes.get(link.to), cls = link.cls, lane = M.LANE_OFFSETS[cls].length - 1, d = M.DIRS[dir];
      const E = Driver.laneEnd(B, dir, lane, cls, _e), sgo = (E.x - v.x) * d.x + (E.z - v.z) * d.z; if (sgo < 32) continue;
      // room to swing out? nothing parked just ahead, nobody alongside in the lane
      let room = true; const lxr = -d.z, lzr = d.x;
      for (const o of G.vehicles.list) { if (o === v) continue; const rx = o.x - v.x, rz = o.z - v.z; if (Math.abs(rx) > 40 || Math.abs(rz) > 40) continue; const lf = rx * d.x + rz * d.z, lr = rx * lxr + rz * lzr; if ((lf > 2 && lf < 15 && lr > -1.6 && lr < 1.6) || (lr < -1.6 && lr > -5.2 && lf > -(12 + o.speed) && lf < 18)) { room = false; break; } }
      if (!room) continue;
      const dist = M.districtAt(v.x, v.z);
      this.addDriverPed(v, dist && (dist.id === 'CROWN' || dist.id === 'VISTA') ? 'suit' : 'civ');
      v.wake(); v.owner = 'traffic'; v.locked = false;
      const drv = new Driver(v, 'cruise');
      drv.wps.push({ x: E.x - d.x * (sgo - 13), z: E.z - d.z * (sgo - 13), v: M.SPEED_LIMIT[cls], cls });
      drv.planFrom = A; drv.planTo = B; drv.planDir = dir; drv.planLane = lane; drv._extend();
      drv.pullOutT = rand(1.6, 2.6); drv.pullSeg = { A, B, dir, lane, cls };
      this.drivers.push(drv); this.parked.delete(key);
      return;
    }
  }
  _parkSpots() {
    const P = G.player, i0 = Math.round(P.x / M.PITCH), j0 = Math.round(P.z / M.PITCH);
    let count = 0; for (const [, v] of this.parked) if (!v.removed) count++;
    const PR = G.quality.parkR, parkFar = PR ? PR[0] : 175, fixFar = PR ? PR[1] : 190, parkGone = PR ? PR[2] : 235; // (Lite: parked cars only where they can be seen through its fog, lite.js)
    const trySpot = (key, x, z, yaw, tier) => {
      if (this.parked.has(key)) return;
      if (count >= this.parkCap * 2.2) return;
      const d = dist2(x, z, P.x, P.z); if (d < 45 || d > parkFar) return;
      if (!G.vehicles.isClear(x, z, 5.5)) return;
      if (d < 120 && inView(x, M.groundHeight(x, z), z, 140)) return; // never pop into a parking space in front of the player
      const type = pick(PARK_BY_TIER[tier] || PARK_BY_TIER.MIDTOWN);
      const v = G.vehicles.spawn(type, x, z, yaw + rand(-0.03, 0.03), { parked: true, owner: 'parked' }); this.parked.set(key, v); count++;
    };
    for (let j = j0 - 2; j <= j0 + 2; j++) for (let i = i0 - 2; i <= i0 + 2; i++) {
      if (M.segV(i, j) && M.V_CLASS[i] < 3 && j <= 18) {
        const off = M.PARK_OFFSET[M.V_CLASS[i]], n1 = M.getNode(i, j), n2 = M.getNode(i, j + 1), z0 = j * M.PITCH + n1.hwH + 13, z1 = (j + 1) * M.PITCH - n2.hwH - 13;
        const dist = M.districtAt(i * M.PITCH + 20, j * M.PITCH + 50); const dens = dist && (dist.id === 'VISTA' || dist.id === 'DOCKS') ? 0.12 : 0.3;
        for (let k = 0, z = z0; z < z1; z += 6.6, k++) for (const s of [1, -1]) { const h = hash2(i * 131 + k * 7 + (s > 0 ? 3 : 0), j * 197 + k); if ((h % 100) / 100 < dens) trySpot(`v${i}_${j}_${k}_${s}`, i * M.PITCH + s * off, z, s > 0 ? Math.PI : 0, dist ? dist.id : 'MIDTOWN'); }
      }
      if (M.segH(i, j) && M.H_CLASS[j] < 3 && j <= 19) {
        const off = M.PARK_OFFSET[M.H_CLASS[j]], n1 = M.getNode(i, j), n2 = M.getNode(i + 1, j), x0 = i * M.PITCH + n1.hwV + 13, x1 = (i + 1) * M.PITCH - n2.hwV - 13;
        const dist = M.districtAt(i * M.PITCH + 50, j * M.PITCH - 20); const dens = dist && (dist.id === 'VISTA' || dist.id === 'DOCKS') ? 0.12 : 0.3;
        for (let k = 0, x = x0; x < x1; x += 6.6, k++) for (const s of [1, -1]) { const h = hash2(i * 173 + k * 5 + (s > 0 ? 1 : 0), j * 211 + k * 3); if ((h % 100) / 100 < dens) trySpot(`h${i}_${j}_${k}_${s}`, x, j * M.PITCH + s * off, s > 0 ? Math.PI / 2 : -Math.PI / 2, dist ? dist.id : 'MIDTOWN'); }
      }
    }
    // hand-placed spots (driveways, lots, showrooms, precincts)
    const fixed = G.world.parked;
    for (let k = 0; k < fixed.length; k++) {
      const s = fixed[k], key = 'f' + k; if (this.parked.has(key)) continue;
      const d = dist2(s.x, s.z, P.x, P.z); if (d < 40 || d > fixFar) continue;
      if (!G.vehicles.isClear(s.x, s.z, 4)) continue;
      const type = s.type || pick(PARK_BY_TIER[s.tier] || PARK_BY_TIER.MIDTOWN);
      const v = G.vehicles.spawn(type, s.x, s.z, s.yaw, { parked: true, owner: s.type === 'cruiser' ? 'police' : 'parked' }); if (s.showroom) v.showroom = true;
      this.parked.set(key, v);
    }
    // forget far-away untouched cars
    for (const [key, v] of this.parked) {
      if (v.removed) { if (dist2(v.x, v.z, P.x, P.z) > 230 || v.exploded) this.parked.delete(key); continue; }
      if (v.persist || v.isPlayer || v.mission) continue;
      if (dist2(v.x, v.z, P.x, P.z) > parkGone) { G.vehicles.removeVehicle(v); this.parked.delete(key); }
    }
  }
  update(dt) {
    this.t += dt;
    const P = G.player;
    gridBuild();
    const list = this._tmp || (this._tmp = []); list.length = 0; for (let i = 0; i < this.drivers.length; i++) list.push(this.drivers[i]);
    this.visT -= dt; const visNow = this.visT <= 0; if (visNow) this.visT = 0.5;
    const TG = G.quality.trafficGone, goneNear = TG ? TG[0] : 205, goneFar = TG ? TG[1] : 345, think2 = TG ? 70 : 140; // (Lite: a smaller traffic bubble, far cars think every other frame sooner)
    for (let i = 0; i < list.length; i++) {
      const d = list[i], v = d.v;
      if (v.removed || d.released) { const k = this.drivers.indexOf(d); if (k >= 0) this.drivers.splice(k, 1); continue; }
      // far, plain traffic thinks every other frame (its controls hold in between)
      if (d.mode === 'cruise' && ((G.frame + v.id) & 1) && (v.x - P.x) ** 2 + (v.z - P.z) ** 2 > think2 * think2 && !d.out) { d.skipDt = (d.skipDt || 0) + dt; continue; }
      d.update(dt + (d.skipDt || 0)); d.skipDt = 0;
      if (d.mode === 'cruise' && !v.persist && !v.mission) {
        // tidy away out of sight: far behind, or hopelessly stuck where nobody is looking
        const dd = dist2(v.x, v.z, P.x, P.z);
        if (visNow && (dd > goneNear - 5 || (dd > 60 && (d.blockedT > 30 || d.stuckN >= 3)))) d.vis = inView(v.x, v.y, v.z, 340) ? 1 : 0;
        if (dd > goneFar || ((dd > goneNear && !d.vis) || (dd > 60 && (d.blockedT > 30 || d.stuckN >= 3) && !d.vis && visNow)) && !inView(v.x, v.y, v.z, 340)) G.vehicles.removeVehicle(v); // releases this driver (a last look: the camera may have just turned)
      }
    }
    if (!this.enabled || P.remote) return;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 0.16;
      let n = 0; for (const d of this.drivers) if (d.mode === 'cruise') n++;
      const hour = G.sky ? G.sky.hour : 12, dens = (hour > 6.5 && hour < 22 ? 1 : 0.5) * this.density;
      if (n < this.cap * dens) this._spawnAmbient();
    }
    // a gun pointed at a driver: stopped, they get out and run; moving, they floor it
    this.aimT = (this.aimT || 0) - dt;
    if (this.aimT <= 0 && P.aiming && !P.inVehicle && G.combat && G.combat.current && G.combat.current().ranged) {
      this.aimT = 0.3; const ax = Math.sin(P.yaw), az = Math.cos(P.yaw);
      for (const d of this.drivers.slice()) { const v = d.v; if (d.mode !== 'cruise' || d.out || d.bailed) continue; const dx = v.x - P.x, dz = v.z - P.z, dd = Math.hypot(dx, dz); if (dd > 22 || dd < 1 || (dx * ax + dz * az) / dd < 0.93) continue; if (!d.aimedAt) { d.aimedAt = true; if (v.speed < 3 && chance(0.7)) d._bail(P.x, P.z); else d.panic(12); } }
    }
    this.parkT -= dt; if (this.parkT <= 0) { this.parkT = 0.6; this._parkSpots(); }
    this.pullT -= dt; if (this.pullT <= 0) { this.pullT = rand(14, 26); this._pullOut(); }
    // abandoned vehicles tidy-up
    for (const v of G.vehicles.list) { if (v.persist || v.mission || v.isPlayer || v.driver || v.owner === 'parked' && !v.stolenOk) continue; if (v.ai && v.ai.out) continue; if (dist2(v.x, v.z, P.x, P.z) > 260) v.remove = true; }
  }
}
void VT;
