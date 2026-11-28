// Traffic: AI drivers with their own temperament who follow lanes, change lanes, signal, yield, pull over for sirens and
// react to trouble; pursuit driving for the police; ambient spawning, buses, cabs and parked cars.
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
const _l = { x: 0, z: 0 }, _e = { x: 0, z: 0 }, _pr = [];

export class Driver {
  constructor(v, mode = 'cruise') {
    this.v = v; v.ai = this; this.mode = mode; this.wps = []; this.haltT = 0; this.honkT = rand(1, 4); this.blockedT = 0; this.stuckT = 0; this.revT = 0;
    // temperament: how fast, how close and how patient this driver is
    const t = Math.random();
    this.temp = t < 0.2 ? 'calm' : t < 0.8 ? 'normal' : 'pushy';
    this.speedMul = this.temp === 'calm' ? rand(0.78, 0.9) : this.temp === 'normal' ? rand(0.88, 1.04) : rand(1.04, 1.16);
    this.gapK = this.temp === 'calm' ? 1.4 : this.temp === 'normal' ? 1 : 0.72;
    this.patience = this.temp === 'calm' ? rand(9, 14) : this.temp === 'normal' ? rand(5.5, 9) : rand(3, 5);
    this.panicT = 0; this.swerveT = 0; this.target = null; this.replanT = 0; this.route = null; this.routeI = 0; this.maxSpeed = null; this.onArrive = null;
    this.planFrom = null; this.planTo = null; this.planDir = 0; this.planLane = 0; this.aggr = 0; this.isDriverAI = true; this.ramT = 0; this.loop = false; this.lastBlock = null;
    this.laneT = rand(3, 8); this.indT = 0; this.slowT = 0; this.pullT = 0; this.scanT = rand(0, 0.5); this.out = null; this.pullOutT = 0; this.hurryT = 0; this.stopCd = rand(0, 10); this.fare = null; this.crashT = 0;
    this.tactic = null; this.cap = null; this.atLight = false; this.creepT = 0; this.creepV = null; this.tokAt = 0; this.tokNode = null;
  }
  halt(t) { this.haltT = t; }
  release() { const i = G.traffic.drivers.indexOf(this); if (i >= 0) G.traffic.drivers.splice(i, 1); this.released = true; }
  onRemoved() { if (this.out) { const p = this.out.ped; this.out = null; if (p && !p.removed) { p.persist = false; if (!p.dead && p.state !== 'attack' && p.state !== 'flee') { p.block = null; p.setState('walk'); } } } this.release(); }
  onDestroyed() { this.release(); }
  onWater() { const d = this.v.driver; if (d && d !== 'player' && d.leaveVehicle) { d.leaveVehicle(); if (!d.persist) d.remove = true; } this.release(); this.v.ai = null; }
  onHit(imp, other) {
    if (this.mode === 'cruise' && !this.out) {
      const v = this.v, d = v.driver, byP = other && other.isPlayer, lvl = G.police ? G.police.level : 0;
      if (imp > 4 && byP) {
        if (d && d.say && chance(0.6)) d.say('nearmiss', true);
        const r = Math.random(), hot = d && d.temper === 'hothead';
        if (d && d.leaveVehicle && imp < 14 && lvl < 2 && v.speed < 9 && (hot ? r < 0.6 : r < 0.12)) this._getOut('rage');          // out of the car, fists up
        else if (d && d.leaveVehicle && imp < 12 && lvl === 0 && v.speed < 9 && r < 0.45) this._getOut('argue');                       // stops to look at the damage
        else this.panic(rand(8, 14));                                                                                                // floors it
      } else if (imp > 2) {
        if (G.audio && this.honkT <= 0) { G.audio.horn(v); this.honkT = 3; }
        if (imp > 5.5 && !byP && this.haltT <= 0 && chance(0.5)) this.halt(rand(1.2, 2.6)); // a moment of shock after a shunt
      }
      if (imp > 6 && G.peds && G.time > this.crashT) { this.crashT = G.time + 5; G.peds.alarm(v.x, v.z, 20, 'crash', null); }
    }
    if (this.onHitCb) this.onHitCb(imp, other);
  }
  onShot() { if (this.mode === 'cruise') this.panic(14); if (this.onShotCb) this.onShotCb(); }
  panic(t) { if (this.mode !== 'cruise') return; this.panicT = Math.max(this.panicT, t); }
  // the driver climbs out: to fight the player, or to inspect the dent and complain
  _getOut(kind) {
    const v = this.v, d = v.driver; if (!d || d === 'player' || d.dead || this.out) return;
    this.out = { kind, t: 0, ped: d, dur: rand(7, 11), back: false }; v.hazard = true; v.indicator = 0;
    d.leaveVehicle(1); d.persist = true;
    if (kind === 'rage') { d.attack(G.player); d.say('rage', true); }
    else { const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), e = (G.player.x - v.x) * fx + (G.player.z - v.z) * fz > 0 ? 1 : -1; d.goTo(v.x + fx * e * (v.hl + 0.9) + fz * 0.8, v.z + fz * e * (v.hl + 0.9) - fx * 0.8, false, (p) => { p.stand('idle', Math.atan2(v.x - p.x, v.z - p.z)); p.say('crash', true); }, 0.8); }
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
    const link = A.links[dir]; this.planFrom = A; this.planTo = M.nodes.get(link.to); this.planDir = dir; this.planLane = lane; this.cls = link.cls; this.wps.length = 0;
    this._extend(true);
  }
  _extend(first = false) {
    const A = this.planFrom, B = this.planTo, dir = this.planDir, cls = A.links[dir].cls, lane = this.planLane;
    const lim = M.SPEED_LIMIT[cls];
    const E = Driver.laneEnd(B, dir, lane, cls, {});
    // seg: the stretch of road this waypoint ends, so the driver knows where it is while heading for it
    const we = { x: E.x, z: E.z, v: lim, stop: B.isX ? B : null, axis: dir % 2, cls, turn: 0, seg: { A, B, dir, lane, cls } };
    this.wps.push(we);
    // choose where to go next
    const opts = [];
    for (let d2 = 0; d2 < 4; d2++) { if (!B.links[d2] || d2 === (dir + 2) % 4) continue; let w = d2 === dir ? 3.2 : 1; if (B.links[d2].cls === 3) w *= 1.6; if (B.j >= 20 && d2 === 2) w *= 0.5; opts.push([d2, w]); }
    let nd = (dir + 2) % 4;
    if (opts.length) { let tot = 0; for (const o of opts) tot += o[1]; let r = Math.random() * tot; for (const o of opts) { r -= o[1]; if (r <= 0) { nd = o[0]; break; } } }
    const link = B.links[nd], C = M.nodes.get(link.to), cls2 = link.cls, nl = M.LANE_OFFSETS[cls2].length;
    let lane2 = Math.min(lane, nl - 1);
    if (nd === dir && nl > 1 && chance(0.2)) lane2 = randInt(0, nl - 1);
    if (nd !== dir) { const leftTurn = nd === (dir + 3) % 4; lane2 = leftTurn ? 0 : nl - 1; we.turn = nd === (dir + 2) % 4 ? 1 : leftTurn ? 1 : -1; }
    const S = Driver.laneStart(B, nd, lane2, cls2, {});
    if (nd !== dir && B.isX) {
      const d1 = M.DIRS[dir], r1 = right(d1), d2v = M.DIRS[nd], r2 = right(d2v);
      const o1 = M.LANE_OFFSETS[cls][Math.min(lane, M.LANE_OFFSETS[cls].length - 1)], o2 = M.LANE_OFFSETS[cls2][lane2];
      const cx = B.x + r1.x * o1 + r2.x * o2, cz = B.z + r1.z * o1 + r2.z * o2;
      for (const t of [0.3, 0.55, 0.8]) { const a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; this.wps.push({ x: a * E.x + b * cx + c * S.x, z: a * E.z + b * cz + c * S.z, v: 6.2, cls: cls2 }); }
    }
    this.wps.push({ x: S.x, z: S.z, v: M.SPEED_LIMIT[cls2], cls: cls2 });
    this.planFrom = B; this.planTo = C; this.planDir = nd; this.planLane = lane2;
    void first;
  }
  // is there room in another lane of the stretch we are on?
  _laneClear(sg, lane, dOff = null) {
    const v = this.v, d = M.DIRS[sg.dir], offs = M.LANE_OFFSETS[sg.cls]; if (dOff === null) dOff = offs[lane] - offs[sg.lane];
    const L = G.vehicles.list;
    for (let i = 0; i < L.length; i++) {
      const o = L[i]; if (o === v) continue;
      const rx = o.x - v.x, rz = o.z - v.z; if (Math.abs(rx) > 50 || Math.abs(rz) > 50) continue;
      const lf = rx * d.x + rz * d.z, lr = rx * -d.z + rz * d.x;
      if (Math.abs(lr - dOff) > 1.75) continue;
      if (lf > -(9 + o.speed * 0.7) - o.hl && lf < 15 + v.speed * 0.6 + o.hl) return false;
    }
    return true;
  }
  // slide over to another lane on the current stretch; returns false when there is no room or the junction is too close
  _changeLane(lane) {
    const v = this.v, w0 = this.wps[0], sg = w0 && w0.seg; if (!sg || lane === sg.lane || lane < 0 || lane >= M.LANE_OFFSETS[sg.cls].length) return false;
    const d = M.DIRS[sg.dir], E2 = Driver.laneEnd(sg.B, sg.dir, lane, sg.cls, _e);
    const s = (E2.x - v.x) * d.x + (E2.z - v.z) * d.z; if (s < 36) return false;
    if (!this._laneClear(sg, lane)) return false;
    const ahead = clamp(11 + v.speed * 0.9, 13, 27);
    const mx = E2.x - d.x * (s - ahead), mz = E2.z - d.z * (s - ahead);
    this.wps.length = 0; this.wps.push({ x: mx, z: mz, v: M.SPEED_LIMIT[sg.cls], cls: sg.cls });
    this.planFrom = sg.A; this.planTo = sg.B; this.planDir = sg.dir; this.planLane = lane; this._extend();
    this.laneT = rand(7, 13); this.indT = 2.4; this.indDir = lane < sg.lane ? 1 : -1; this.swerveT = 0;
    return true;
  }
  // follow an explicit list of points (missions, races, getaways)
  setRoute(points, speed = null, loop = false) { this.mode = 'route'; this.wps = points.map((p) => ({ x: p.x, z: p.z, v: speed || 30 })); this.maxSpeed = speed; this.loop = loop; this._loopPts = loop ? points : null; }
  driveTo(x, z, speed = 22, onArrive = null) { const pts = M.routeBetween(this.v.x, this.v.z, x, z); if (!pts) return false; pts.shift(); this.setRoute(pts, speed); this.onArrive = onArrive; return true; }
  pursue(target) { this.mode = 'pursuit'; this.target = target; this.replanT = 0; this.wps.length = 0; }

  update(dt) {
    const v = this.v;
    if (this.out) { this._outTick(dt); v.throttle = 0; v.brakeIn = 1; v.steerIn = 0; return; }
    if (v.dead || !v.driver || v.driver === 'player' || v.driver.dead) { v.throttle = 0; v.brakeIn = 0.5; v.indicator = 0; return; }
    this.honkT -= dt;
    if (this.pullOutT > 0) { // nosing out of a parking space: indicate, wait for a gap
      v.indicator = 1; v.throttle = 0; v.brakeIn = 1; v.steerIn = 0; this.pullOutT -= dt;
      if (this.pullOutT <= 0) { const sg = this.pullSeg; if (sg && !this._laneClear(sg, sg.lane, M.LANE_OFFSETS[sg.cls][sg.lane] - M.PARK_OFFSET[sg.cls])) this.pullOutT = 0.8; else this.indT = 2; this.indDir = 1; }
      return;
    }
    if (this.haltT > 0) { this.haltT -= dt; v.throttle = 0; v.brakeIn = 1; v.steerIn = 0; return; }
    if (this.panicT > 0) this.panicT -= dt;
    if (this.tokNode) { const n = this.tokNode; if (n._occ === this && G.time - this.tokAt < 9 && Math.abs(v.x - n.x) < 17 && Math.abs(v.z - n.z) < 17) n._occT = Math.max(n._occT, G.time + 0.8); else this.tokNode = null; } // keep an unsignalled junction until we are through it
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), lx = fz, lz = -fx;
    const speed = v.speed, panic = this.panicT > 0, cruise = this.mode === 'cruise';
    let vmax = 30;
    // ---- unstuck manoeuvre
    if (this.revT > 0) { this.revT -= dt; v.throttle = -0.8; v.steerIn = this.revSteer; v.brakeIn = 0; v.handbrake = false; return; }
    // ---- path upkeep
    if (this.mode === 'pursuit') this._pursuitPlan(dt);
    else if (cruise) { while (this.wps.length < 7) this._extend(); }
    else if (this.mode === 'route' && this.wps.length === 0) { if (this.loop && this._loopPts) { this.wps = this._loopPts.map((p) => ({ x: p.x, z: p.z, v: this.maxSpeed || 30 })); } else { v.throttle = 0; v.brakeIn = 1; v.steerIn = 0; if (this.onArrive) { const f = this.onArrive; this.onArrive = null; f(this); } return; } }
    const wps = this.wps;
    // drop reached waypoints
    while (wps.length > 1) { const w = wps[0], dx = w.x - v.x, dz = w.z - v.z, d = Math.hypot(dx, dz); if (d < 3.4 + speed * 0.12 || (d < 9 && dx * fx + dz * fz < 0)) wps.shift(); else break; }
    if (!wps.length) { v.throttle = 0; v.brakeIn = 1; return; }
    if (wps.length === 1 && this.mode === 'route') { const w = wps[0]; if (Math.hypot(w.x - v.x, w.z - v.z) < 5) { wps.shift(); return; } }
    // steering target: first waypoint beyond the look-ahead distance
    const look = clamp(4 + speed * 0.42, 5, 15);
    let tw = wps[0];
    for (let i = 0; i < wps.length && i < 5; i++) { tw = wps[i]; if (Math.hypot(tw.x - v.x, tw.z - v.z) > look) break; }
    let tx = tw.x, tz = tw.z;
    const w0 = wps[0], d0 = Math.hypot(w0.x - v.x, w0.z - v.z);
    // on a straight, steer for a point on the lane line a little way ahead: cars settle back into lane after a corner
    // instead of drifting diagonally toward the far end of the block (and into the parked cars)
    if (cruise && w0.seg) { const dr = M.DIRS[w0.seg.dir], sl = (w0.x - v.x) * dr.x + (w0.z - v.z) * dr.z, la = look + 1.5; if (sl > la) { tx = w0.x - dr.x * (sl - la); tz = w0.z - dr.z * (sl - la); } }
    if (this.swerveT > 0) { this.swerveT -= dt; tx += lx * 3.1; tz += lz * 3.1; }
    // ---- awareness (a few times a second): sirens behind, bus stops, a fare at the kerb
    let ind = 0;
    if (cruise) {
      this.scanT -= dt; if (this.scanT <= 0) { this.scanT = 0.45; this._scan(fx, fz, lx, lz, panic); }
      if (this.laneT > 0) this.laneT -= dt; if (this.hurryT > 0) this.hurryT -= dt; if (this.stopCd > 0) this.stopCd -= dt;
      if (this.pullT > 0) { this.pullT -= dt; tx -= lx * 1.1; tz -= lz * 1.1; ind = -1; } // ease over to the right for a siren
      if (this.indT > 0) { this.indT -= dt; ind = this.indDir; } else if (w0.turn && d0 < 34) ind = w0.turn;
    }
    v.indicator = ind;
    const err = wrapAngle(Math.atan2(tx - v.x, tz - v.z) - v.yaw);
    v.steerIn = clamp(err * 2.4, -1, 1);
    // ---- speed limits
    this.atLight = false;
    if (cruise) {
      vmax = (w0.v || 12) * this.speedMul * (panic ? 1.75 : this.hurryT > 0 ? 1.22 : 1);
      if (wps[1] && wps[1].v < vmax && d0 < 14) vmax = Math.max(wps[1].v, vmax * (d0 / 14));
      if (w0.stop && !panic) {
        const n = w0.stop;
        let hold = false;
        if (n.hasLight) {
          let p = (G.traffic.t + ((n.i + n.j) & 1) * 13) % M.LIGHT_CYCLE; if (w0.axis === 1) p = (p + 13) % M.LIGHT_CYCLE;
          if (p >= 12) hold = true;                                                    // red
          else if (p >= 10) { // amber: carry on only if we will be clear before the cross street starts, or it is too late to stop
            const tClear = (d0 + 15) / Math.max(speed, 3), canStop = speed * speed / 11 < d0 - 1;
            if (canStop && (this.temp === 'calm' || tClear > (this.temp === 'pushy' ? 13.3 : 12.8) - p)) hold = true;
          }
          if (hold) this.atLight = d0 < 30;
        }
        else if (d0 < 14) { // no signal: roll up slowly, first to the line goes first
          vmax = Math.min(vmax, 5.5);
          const occ = n._occ;
          if (occ && occ !== this && !occ.released && G.time < n._occT) { if (d0 < 9) hold = true; }
          else if (d0 < 9) { if (n._occ !== this) this.tokAt = G.time; n._occ = this; n._occT = G.time + 3.4; this.tokNode = n; }
        }
        // green, or our turn - but never drive into cross traffic that is still clearing the junction
        if (!hold && d0 < 9 + speed * 1.7) {
          const L = G.vehicles.list, rr = Math.max(n.hwH, n.hwV) + 5, left = w0.turn === 1 && d0 < 13;
          for (let i = 0; i < L.length; i++) {
            const o = L[i]; if (o === v || o.speed < 2) continue; const ox = o.x - n.x, oz = o.z - n.z; if (Math.abs(ox) > 45 || Math.abs(oz) > 45) continue;
            const hd = (o.vx * fx + o.vz * fz) / o.speed;
            if (hd > -0.6 && hd < 0.6) { // crossing: in the box already, or about to run into it at speed
              const rq = rr + (o.speed > 6.5 && o.vx * ox + o.vz * oz < 0 ? o.speed : 0); if (Math.abs(ox) < rq && Math.abs(oz) < rq) { hold = true; break; } }
            else if (left && hd < -0.7 && o.speed > 3) { const lf = (o.x - v.x) * fx + (o.z - v.z) * fz; if (lf > 4 && lf < 46 + o.speed) { hold = true; break; } } // turning left: oncoming traffic goes first
          }
        }
        if (hold) vmax = Math.min(vmax, d0 < 1.6 ? 0 : Math.sqrt(2 * 3.0 * Math.max(0, d0 - 1.2)));
      }
      if (this.pullT > 0) vmax = Math.min(vmax, 3.5);
      if (G.sky && G.sky.w.rain > 0.5) vmax *= 0.88;
    } else {
      vmax = this.maxSpeed || v.s.top * 0.9;
      const ae = Math.abs(err);
      vmax = Math.min(vmax, Math.max(7, v.s.top * (1 - clamp(ae / 1.1, 0, 0.82))));
      // brake for sharp corners ahead
      if (wps[1]) { const a1 = Math.atan2(wps[0].x - v.x, wps[0].z - v.z), a2 = Math.atan2(wps[1].x - wps[0].x, wps[1].z - wps[0].z), turn = Math.abs(wrapAngle(a2 - a1)); if (turn > 0.5) vmax = Math.min(vmax, Math.max(8, Math.sqrt(2 * 7 * Math.max(0, d0 - 4)) + 9 - turn * 2)); }
    }
    // ---- obstacles ahead
    let blocked = false, blocker = null, slowed = false, noseT = false;
    const range = v.hl + 5 + speed * (cruise ? 1.15 : 0.5), cw = v.hw + 0.55;
    const emergency = this.mode === 'route' && v.siren && !this.ignoreTraffic; // ambulances and the like thread through traffic
    if (cruise || this.mode === 'route' && !this.ignoreTraffic && !emergency) {
      const L = G.vehicles.list, free = vmax, gk = this.gapK, onStraight = !!w0.seg;
      for (let i = 0; i < L.length; i++) {
        const o = L[i]; if (o === v || (o === this.creepV && this.creepT > 0)) continue;
        const dx = o.x - v.x, dz = o.z - v.z; if (Math.abs(dx) > 45 || Math.abs(dz) > 45) continue;
        const lf = dx * fx + dz * fz, ll = dx * lx + dz * lz;
        if (lf < 0 || lf > range + o.hl) continue;
        const ohw = Math.abs(Math.sin(o.yaw - v.yaw)) * o.hl + Math.abs(Math.cos(o.yaw - v.yaw)) * o.hw;
        if (Math.abs(ll) > (o.parked ? v.hw + ohw + 0.3 : cw + ohw * 0.9)) continue; // parked cars only count when we would really touch them
        const gap = lf - v.hl - o.hl;
        const ov = o.vx * fx + o.vz * fz;
        if (onStraight && o.ai && !o.parked && o.ai.wps[0] && o.ai.wps[0].seg && Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz < -0.8) { // coming the other way along the same road
          if (ll > 1.0) continue;                                             // on its own side of the line: we simply pass
          if (ll > -1.0 && gap < 12) { noseT = true; vmax = Math.min(vmax, 2.2); continue; } // nose to nose: both keep right and squeeze by
        }
        const allow = Math.max(0, ov + (gap - 2.6 * gk) * 0.95 / gk);
        if (allow < vmax) { vmax = panic && gap > 1 ? Math.max(allow, vmax * 0.5) : allow; blocker = o; if (gap < 5 && ov < 1) blocked = true; }
      }
      if (blocker && vmax < free * 0.72) slowed = true;
      if (blocked && blocker && blocker.ai && blocker.ai.atLight && Math.sin(blocker.yaw) * fx + Math.cos(blocker.yaw) * fz > 0.7) this.atLight = true; // part of a queue at a red light
      if (noseT) v.steerIn = clamp(v.steerIn - 0.45, -1, 1);
      // people in the road
      const P = G.player;
      const test = (px, pz) => { const dx = px - v.x, dz = pz - v.z, lf = dx * fx + dz * fz, ll = dx * lx + dz * lz; if (lf > 0 && lf < range * 0.8 && Math.abs(ll) < cw + 0.5) { const gap = lf - v.hl; const a = Math.max(0, (gap - 2.2) * 1.2); if (a < vmax) { vmax = panic ? Math.max(a, 6) : a; if (gap < 4) blocked = true; } } };
      if (!P.inVehicle && !P.dead) test(P.x, P.z);
      const PL = G.peds.list; for (let i = 0; i < PL.length; i++) { const p = PL[i]; if (p.vehicle || p.dead) continue; if (Math.abs(p.x - v.x) < 30 && Math.abs(p.z - v.z) < 30) test(p.x, p.z); }
    } else if (this.mode === 'pursuit' || emergency) { // chasers jink round traffic instead of ploughing through it
      const L = G.vehicles.list, tv = this.target ? (this.target.inVehicle ? this.target.vehicle : (this.target.vehicle || null)) : null, rg = 7 + speed * 0.55;
      for (let i = 0; i < L.length; i++) {
        const o = L[i]; if (o === v || o === tv) continue;
        const dx = o.x - v.x, dz = o.z - v.z; if (Math.abs(dx) > 40 || Math.abs(dz) > 40) continue;
        const lf = dx * fx + dz * fz, ll = dx * lx + dz * lz; if (lf < 0 || lf > rg + o.hl) continue;
        const ohw = Math.abs(Math.sin(o.yaw - v.yaw)) * o.hl + Math.abs(Math.cos(o.yaw - v.yaw)) * o.hw;
        if (Math.abs(ll) > cw + ohw) continue;
        if ((o.vx * fx + o.vz * fz) > speed - 3) continue; // it is getting out of the way on its own
        v.steerIn = clamp(v.steerIn + (ll > 0 ? -0.75 : 0.75), -1, 1); if (lf - v.hl - o.hl < 6) vmax = Math.min(vmax, Math.max(emergency ? 4 : 8, speed * 0.8)); break;
      }
      if (emergency) { // but never through people
        const PL = G.peds.list, P = G.player;
        for (let i = -1; i < PL.length; i++) { const p = i < 0 ? P : PL[i]; if (i < 0 ? (P.inVehicle || P.dead) : (p.vehicle || p.dead)) continue; const dx = p.x - v.x, dz = p.z - v.z; if (Math.abs(dx) > 30 || Math.abs(dz) > 30) continue; const lf = dx * fx + dz * fz, ll = dx * lx + dz * lz; if (lf > 0 && lf < range && Math.abs(ll) < cw + 0.5) vmax = Math.min(vmax, Math.max(0, (lf - v.hl - 2.2) * 1.2)); }
      }
    }
    if (cruise || this.mode === 'route') {
      if (this.creepT > 0) { this.creepT -= dt; vmax = Math.min(vmax, 3); }
      if (blocked) {
        this.blockedT += dt;
        const pat = this.patience;
        // two cars each waiting for the other in a junction: the one with the lower plate number edges through
        if (blocker && blocker.ai && this.blockedT > 5 && blocker.speed < 0.3 && blocker.ai.blockedT > 2.5 && v.id < blocker.id && Math.sin(blocker.yaw) * fx + Math.cos(blocker.yaw) * fz < 0.7) { this.creepV = blocker; this.creepT = 3.5; this.blockedT = 2; }
        if (this.blockedT > pat * 0.5 && this.honkT <= 0 && !this.atLight) { if (G.audio) G.audio.horn(v); this.honkT = rand(2.5, 6); const d = v.driver; if (d && d.say && blocker && blocker.isPlayer && chance(0.5)) d.say('honk'); }
        // stuck behind something: change lane if there is one; pull out into the other side of the road only round a car that is
        // really going nowhere (wrecked, empty, parked, its driver out arguing) - never round a queue, or the junction locks up
        if (this.blockedT > pat && blocker && blocker.speed < 0.3 && !(blocker.ai && blocker.ai.atLight)) {
          const ba = blocker.ai, stuck = blocker.dead || !blocker.driver || blocker.driver === 'player' || blocker.parked || (ba && (ba.out || ba.haltT > 3 || ba.mode !== 'cruise'));
          const sg = w0.seg; let moved = false;
          if (cruise && sg && this.laneT <= 0) { const nl = M.LANE_OFFSETS[sg.cls].length; if (nl > 1) moved = this._changeLane(sg.lane > 0 ? sg.lane - 1 : sg.lane + 1) || (sg.lane > 0 && sg.lane < nl - 1 && this._changeLane(sg.lane + 1)); }
          if (!moved && (stuck || this.blockedT > (Math.sin(blocker.yaw) * fx + Math.cos(blocker.yaw) * fz > 0.7 ? 24 : 12)) && this.swerveT <= 0 && this._oncomingClear(fx, fz, lx, lz)) { this.swerveT = 4.5; this.indT = 2; this.indDir = 1; this.blockedT = pat * 0.45; }
          else if (moved) this.blockedT = pat * 0.45; else if (this.laneT <= 0) this.laneT = 1.2; // try again shortly
        }
      } else this.blockedT = Math.max(0, this.blockedT - dt * 2);
      // held up by someone slower: overtake when the next lane is free
      if (cruise && slowed && !blocked && !panic) { this.slowT += dt; if (this.slowT > (this.temp === 'pushy' ? 1.2 : this.temp === 'normal' ? 3 : 6) && this.laneT <= 0) { const sg = w0.seg; if (sg) { const nl = M.LANE_OFFSETS[sg.cls].length; if (nl > 1 && !this._changeLane(sg.lane > 0 ? sg.lane - 1 : sg.lane + 1)) this.laneT = 1.5; } this.slowT = 0; } }
      else this.slowT = Math.max(0, this.slowT - dt);
    }
    // ---- throttle / brake
    const vf = v.vf, dv = vmax - vf;
    if (vmax < 0.3) { v.throttle = 0; v.brakeIn = vf > 0.2 ? clamp(vf / 4 + 0.3, 0.3, 1) : 0.4; }
    else if (dv > 0) { v.throttle = clamp(dv * (cruise && !panic ? 0.35 : 0.8), 0.12, 1); v.brakeIn = 0; }
    else { v.throttle = 0; v.brakeIn = clamp(-dv * 0.28, 0, 1); }
    v.handbrake = false;
    v.lights = G.sky ? G.sky.lampsOn > 0.3 : false;
    // ---- stuck detection for chasers / racers
    if (v.throttle > 0.3 && speed < (cruise ? 0.4 : 1.0) && !(cruise && blocked)) { this.stuckT += dt; if (this.stuckT > (cruise ? 3 : 1.3)) { this.stuckT = 0; this.revT = rand(1.0, 1.6); this.revSteer = err > 0 ? -1 : 1; } } else this.stuckT = Math.max(0, this.stuckT - dt);
  }
  // nothing coming the other way where we would pull out?
  _oncomingClear(fx, fz, lx, lz) {
    const v = this.v, L = G.vehicles.list;
    for (let i = 0; i < L.length; i++) {
      const o = L[i]; if (o === v || o.speed < 1.5) continue;
      const dx = o.x - v.x, dz = o.z - v.z; if (Math.abs(dx) > 45 || Math.abs(dz) > 45) continue;
      const lf = dx * fx + dz * fz, ll = dx * lx + dz * lz;
      if (ll > 1.2 && ll < 6 && lf > -6 && lf < 34 && (o.vx * fx + o.vz * fz) < 2) return false;
    }
    return true;
  }
  // slow look around: emergency vehicles coming up behind, the bus stop ahead, a passenger waving
  _scan(fx, fz, lx, lz, panic) {
    const v = this.v, L = G.vehicles.list;
    if (!panic) {
      for (let i = 0; i < L.length; i++) {
        const o = L[i]; if (!o.siren || o === v || o.speed < 6) continue;
        const dx = o.x - v.x, dz = o.z - v.z; if (Math.abs(dx) > 60 || Math.abs(dz) > 60) continue;
        const lf = dx * fx + dz * fz, ll = dx * lx + dz * lz;
        if (lf > -2 || lf < -58 || Math.abs(ll) > 11 || (Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz) < 0.6) continue;
        this.pullT = 2.2;
        const sg = this.wps[0] && this.wps[0].seg; if (sg && this.laneT <= 0) { const nl = M.LANE_OFFSETS[sg.cls].length; if (sg.lane < nl - 1) this._changeLane(sg.lane + 1); } // clear the fast lane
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
      const p = f.ped; f.t += 0.45;
      if (p.dead || p.removed || f.t > 26 || panic || (p.state !== 'idle' && p.state !== 'goto' && !p.vehicle)) { this.fare = null; v.taxiFree = true; return; }
      if (p.vehicle === v) { this.fare = null; this.haltT = 0.8; this.indT = 2; this.indDir = 1; return; }
      if (!f.stopped && dist2(v.x, v.z, p.x, p.z) < 9 + v.speed * 0.6) { f.stopped = true; this.halt(9); this.indT = 9; this.indDir = -1; v.doorPos(-1, _e); p.goTo(_e.x, _e.z, true, (q) => { if (!v.removed && dist2(q.x, q.z, v.x, v.z) < 5 && v.driver && v.driver !== 'player') { q.enterVehicle(v, 1); } else { q.block = null; q.setState('walk'); } }, 1.3); }
    }
  }
  _pursuitPlan(dt) {
    const v = this.v, t = this.target; if (!t) return;
    this.replanT -= dt;
    const tx = t.x, tz = t.z, d = Math.hypot(tx - v.x, tz - v.z);
    const direct = d < 55 && G.col.lineOfSight(v.x, v.y + 1.2, v.z, tx, t.y + 1.2, tz);
    if (direct) {
      const lead = clamp(d / 30, 0, 0.9), tv = t.inVehicle ? t.vehicle : (t.vehicle || null), tvx = tv ? tv.vx : (t.vx || 0), tvz = tv ? tv.vz : (t.vz || 0);
      let ax = tx + tvx * lead, az = tz + tvz * lead;
      this.maxSpeed = v.s.top;
      if (d < 9 && (t.speed || 0) < 4) this.maxSpeed = Math.max(2, d - 5);
      if (this.noRam && !tv) this.maxSpeed = Math.min(this.maxSpeed, d < 11 ? 0.05 : Math.max(2.5, Math.sqrt(11 * (d - 11)))); // police pull up short of someone on foot instead of running them down
      if (tv && this.tactic && this.tactic !== 'ram' && tv.speed > 7) {
        // our position in the target's frame: lf ahead of it, ll to its left
        const s = Math.sin(tv.yaw), c = Math.cos(tv.yaw), rx = v.x - tv.x, rz = v.z - tv.z, lf = rx * s + rz * c, ll = rx * c - rz * s;
        const side = ll >= 0 ? 1 : -1, wide = tv.hw + v.hw + 0.45;
        let px = 0, pz = 0, set = false;
        if (this.tactic === 'pit') {
          if (lf < -tv.hl * 0.2 && !(Math.abs(ll) < wide + 1.0 && lf > -tv.hl - 2.5)) { px = side * wide; pz = -tv.hl * 0.2 + tv.speed * 0.45; set = true; }   // draw level with the rear quarter
          else if (Math.abs(ll) < wide + 1.3 && lf > -tv.hl - 2.5 && lf < tv.hl) { px = -side * 1.6; pz = lf + 3.5; set = true; }                              // then turn in across the tail
        } else if (this.tactic === 'box') {
          if (lf < tv.hl + v.hl + 4) { px = side * (wide + 0.5); pz = lf + 13 + tv.speed * 0.3; set = true; }                                              // go past
          else { px = 0; pz = lf + 5; set = true; this.maxSpeed = Math.max(5, tv.speed * 0.55); }                                                          // then sit on the brakes in front
        }
        if (set) { ax = tv.x + px * c + pz * s; az = tv.z - px * s + pz * c; }
      }
      this.wps.length = 0; this.wps.push({ x: ax, z: az, v: 40 });
      this.replanT = 0.4;
    } else if (this.replanT <= 0 || this.wps.length === 0) {
      this.replanT = 1.4;
      const pts = M.routeBetween(v.x, v.z, tx, tz);
      if (pts) { pts.shift(); this.wps = pts.map((p) => ({ x: p.x, z: p.z, v: 40 })); }
      else { this.wps.length = 0; this.wps.push({ x: tx, z: tz, v: 40 }); }
      this.maxSpeed = v.s.top * 0.92;
    }
    if (this.cap) this.maxSpeed = Math.min(this.maxSpeed, this.cap);
  }
}

export class Traffic {
  constructor() {
    this.drivers = []; this.t = rand(0, 20); this.spawnT = 0; this.parkT = 0; this.cap = G.quality.traffic; this.parkCap = G.quality.parked;
    this.parked = new Map(); this.fixedDone = new Map(); this.enabled = true; this.density = 1; this.pullT = rand(4, 9);
  }
  alarm(x, z, r, kind) { for (const d of this.drivers) { const v = d.v; if (dist2(v.x, v.z, x, z) < r && d.mode === 'cruise') d.panic(kind === 'explosion' ? 16 : 10); } }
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
    if (type === 'metro' || type === 'atlas') { drv.speedMul = Math.min(drv.speedMul, 0.92); drv.temp = drv.temp === 'pushy' ? 'normal' : drv.temp; }
    v.vx = d.x * 7; v.vz = d.z * 7;
    this.drivers.push(drv);
    return v;
  }
  addDriverPed(v, kind = 'civ', opts = {}) { const p = G.peds.spawn({ x: v.x, z: v.z, kind, role: 'civ', state: 'stand', ...opts }); p.enterVehicle(v, 0); return p; }
  // an AI-driven vehicle for missions/police; returns {v, drv, ped}
  spawnDriven(type, x, z, yaw, pedOpts = {}, vehOpts = {}) {
    const v = G.vehicles.spawn(type, x, z, yaw, vehOpts); const ped = this.addDriverPed(v, pedOpts.kind || 'civ', pedOpts);
    const drv = new Driver(v, 'route'); this.drivers.push(drv); return { v, drv, ped };
  }
  _spawnAmbient() {
    const P = G.player, cam = G.cam;
    const i0 = Math.round(P.x / M.PITCH), j0 = Math.round(P.z / M.PITCH);
    for (let tries = 0; tries < 5; tries++) {
      const n = M.getNode(i0 + randInt(-3, 3), j0 + randInt(-3, 3)); if (!n) continue;
      const dirs = []; for (let d = 0; d < 4; d++) if (n.links[d]) dirs.push(d); if (!dirs.length) continue;
      const dir = pick(dirs), link = n.links[dir], B = M.nodes.get(link.to), t = rand(0.25, 0.75);
      const x = n.x + (B.x - n.x) * t, z = n.z + (B.z - n.z) * t, dd = dist2(x, z, P.x, P.z);
      if (dd < 90 || dd > 215) continue;
      const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw); if (dd < 150 && ((x - P.x) * fx + (z - P.z) * fz) / dd > 0.35 && G.col.lineOfSight(P.x, P.y + 2, P.z, x, 2, z)) continue;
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
    const trySpot = (key, x, z, yaw, tier) => {
      if (this.parked.has(key)) return;
      if (count >= this.parkCap * 2.2) return;
      const d = dist2(x, z, P.x, P.z); if (d < 45 || d > 175) return;
      if (!G.vehicles.isClear(x, z, 5.5)) return;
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
      const d = dist2(s.x, s.z, P.x, P.z); if (d < 40 || d > 190) continue;
      if (!G.vehicles.isClear(s.x, s.z, 4)) continue;
      const type = s.type || pick(PARK_BY_TIER[s.tier] || PARK_BY_TIER.MIDTOWN);
      const v = G.vehicles.spawn(type, s.x, s.z, s.yaw, { parked: true, owner: s.type === 'cruiser' ? 'police' : 'parked' }); if (s.showroom) v.showroom = true;
      this.parked.set(key, v);
    }
    // forget far-away untouched cars
    for (const [key, v] of this.parked) {
      if (v.removed) { if (dist2(v.x, v.z, P.x, P.z) > 230 || v.exploded) this.parked.delete(key); continue; }
      if (v.persist || v.isPlayer || v.mission) continue;
      if (dist2(v.x, v.z, P.x, P.z) > 235) { G.vehicles.removeVehicle(v); this.parked.delete(key); }
    }
  }
  update(dt) {
    this.t += dt;
    const P = G.player;
    const list = this._tmp || (this._tmp = []); list.length = 0; for (let i = 0; i < this.drivers.length; i++) list.push(this.drivers[i]);
    for (let i = 0; i < list.length; i++) {
      const d = list[i], v = d.v;
      if (v.removed || d.released) { const k = this.drivers.indexOf(d); if (k >= 0) this.drivers.splice(k, 1); continue; }
      d.update(dt);
      if (d.mode === 'cruise' && !v.persist && !v.mission) {
        const dd = dist2(v.x, v.z, P.x, P.z);
        if (dd > 250 || (dd > 180 && d.blockedT > 6)) G.vehicles.removeVehicle(v); // releases this driver
      }
    }
    if (!this.enabled || P.interior) return;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 0.16;
      let n = 0; for (const d of this.drivers) if (d.mode === 'cruise') n++;
      const hour = G.sky ? G.sky.hour : 12, dens = (hour > 6.5 && hour < 22 ? 1 : 0.5) * this.density;
      if (n < this.cap * dens) this._spawnAmbient();
    }
    this.parkT -= dt; if (this.parkT <= 0) { this.parkT = 0.6; this._parkSpots(); }
    this.pullT -= dt; if (this.pullT <= 0) { this.pullT = rand(14, 26); this._pullOut(); }
    // abandoned vehicles tidy-up
    for (const v of G.vehicles.list) { if (v.persist || v.mission || v.isPlayer || v.driver || v.owner === 'parked' && !v.stolenOk) continue; if (v.ai && v.ai.out) continue; if (dist2(v.x, v.z, P.x, P.z) > 260) v.remove = true; }
  }
}
void VT; void _l;
