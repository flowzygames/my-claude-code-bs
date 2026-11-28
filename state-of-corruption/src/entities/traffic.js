// Traffic: AI drivers that follow lanes, obey signals and react to trouble; ambient spawning and parked cars.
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
const _l = { x: 0, z: 0 };

export class Driver {
  constructor(v, mode = 'cruise') {
    this.v = v; v.ai = this; this.mode = mode; this.wps = []; this.haltT = 0; this.honkT = rand(1, 4); this.blockedT = 0; this.stuckT = 0; this.revT = 0;
    this.speedMul = rand(0.82, 1.08); this.panicT = 0; this.swerveT = 0; this.target = null; this.replanT = 0; this.route = null; this.routeI = 0; this.maxSpeed = null; this.onArrive = null;
    this.planFrom = null; this.planTo = null; this.planDir = 0; this.planLane = 0; this.aggr = 0; this.isDriverAI = true; this.ramT = 0; this.loop = false; this.lastBlock = null;
  }
  halt(t) { this.haltT = t; }
  release() { const i = G.traffic.drivers.indexOf(this); if (i >= 0) G.traffic.drivers.splice(i, 1); this.released = true; }
  onRemoved() { this.release(); }
  onDestroyed() { this.release(); }
  onWater() { const d = this.v.driver; if (d && d !== 'player' && d.leaveVehicle) { d.leaveVehicle(); if (!d.persist) d.remove = true; } this.release(); this.v.ai = null; }
  onHit(imp, other) {
    if (this.mode === 'cruise') { if (imp > 4 && other && (other.isPlayer)) { this.panic(rand(8, 14)); const d = this.v.driver; if (d && d.say && chance(0.6)) d.say('nearmiss', true); } else if (imp > 2 && G.audio && this.honkT <= 0) { G.audio.horn(this.v); this.honkT = 3; } }
    if (this.onHitCb) this.onHitCb(imp, other);
  }
  onShot() { if (this.mode === 'cruise') this.panic(14); if (this.onShotCb) this.onShotCb(); }
  panic(t) { if (this.mode !== 'cruise') return; this.panicT = Math.max(this.panicT, t); }

  // ---- lane geometry
  static laneEnd(B, dir, lane, cls, out) { const d = M.DIRS[dir], r = right(d), off = M.LANE_OFFSETS[cls][Math.min(lane, M.LANE_OFFSETS[cls].length - 1)]; const hw = dir % 2 === 0 ? B.hwH : B.hwV, m = B.isX ? hw + 5.4 : 0; out.x = B.x - d.x * m + r.x * off; out.z = B.z - d.z * m + r.z * off; return out; }
  static laneStart(B, dir, lane, cls, out) { const d = M.DIRS[dir], r = right(d), off = M.LANE_OFFSETS[cls][Math.min(lane, M.LANE_OFFSETS[cls].length - 1)]; const hw = dir % 2 === 0 ? B.hwH : B.hwV, m = B.isX ? hw + 1.2 : 0; out.x = B.x + d.x * m + r.x * off; out.z = B.z + d.z * m + r.z * off; return out; }
  startOn(A, dir, lane) {
    const link = A.links[dir]; this.planFrom = A; this.planTo = M.nodes.get(link.to); this.planDir = dir; this.planLane = lane; this.cls = link.cls; this.wps.length = 0;
    this._extend(true);
  }
  _extend(first = false) {
    const B = this.planTo, dir = this.planDir, cls = this.planFrom.links[dir].cls, lane = this.planLane;
    const lim = M.SPEED_LIMIT[cls];
    const E = Driver.laneEnd(B, dir, lane, cls, {});
    this.wps.push({ x: E.x, z: E.z, v: lim, stop: B.isX ? B : null, axis: dir % 2, cls });
    // choose where to go next
    const opts = [];
    for (let d2 = 0; d2 < 4; d2++) { if (!B.links[d2] || d2 === (dir + 2) % 4) continue; let w = d2 === dir ? 3.2 : 1; if (B.links[d2].cls === 3) w *= 1.6; if (B.j >= 20 && d2 === 2) w *= 0.5; opts.push([d2, w]); }
    let nd = (dir + 2) % 4;
    if (opts.length) { let tot = 0; for (const o of opts) tot += o[1]; let r = Math.random() * tot; for (const o of opts) { r -= o[1]; if (r <= 0) { nd = o[0]; break; } } }
    const link = B.links[nd], C = M.nodes.get(link.to), cls2 = link.cls, nl = M.LANE_OFFSETS[cls2].length;
    let lane2 = Math.min(lane, nl - 1);
    if (nd === dir && nl > 1 && chance(0.2)) lane2 = randInt(0, nl - 1);
    if (nd !== dir) { const leftTurn = nd === (dir + 3) % 4; lane2 = leftTurn ? 0 : nl - 1; }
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
  // follow an explicit list of points (missions, races, getaways)
  setRoute(points, speed = null, loop = false) { this.mode = 'route'; this.wps = points.map((p) => ({ x: p.x, z: p.z, v: speed || 30 })); this.maxSpeed = speed; this.loop = loop; this._loopPts = loop ? points : null; }
  driveTo(x, z, speed = 22, onArrive = null) { const pts = M.routeBetween(this.v.x, this.v.z, x, z); if (!pts) return false; pts.shift(); this.setRoute(pts, speed); this.onArrive = onArrive; return true; }
  pursue(target) { this.mode = 'pursuit'; this.target = target; this.replanT = 0; this.wps.length = 0; }

  update(dt) {
    const v = this.v;
    if (v.dead || !v.driver || v.driver === 'player' || v.driver.dead) { v.throttle = 0; v.brakeIn = 0.5; return; }
    this.honkT -= dt;
    if (this.haltT > 0) { this.haltT -= dt; v.throttle = 0; v.brakeIn = 1; v.steerIn = 0; return; }
    if (this.panicT > 0) this.panicT -= dt;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), lx = fz, lz = -fx;
    const speed = v.speed, panic = this.panicT > 0;
    let vmax = 30;
    // ---- unstuck manoeuvre
    if (this.revT > 0) { this.revT -= dt; v.throttle = -0.8; v.steerIn = this.revSteer; v.brakeIn = 0; v.handbrake = false; return; }
    // ---- path upkeep
    if (this.mode === 'pursuit') this._pursuitPlan(dt);
    else if (this.mode === 'cruise') { while (this.wps.length < 7) this._extend(); }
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
    if (this.swerveT > 0) { this.swerveT -= dt; tx += lx * 3.1; tz += lz * 3.1; }
    const err = wrapAngle(Math.atan2(tx - v.x, tz - v.z) - v.yaw);
    v.steerIn = clamp(err * 2.4, -1, 1);
    // ---- speed limits
    const w0 = wps[0], d0 = Math.hypot(w0.x - v.x, w0.z - v.z);
    if (this.mode === 'cruise') {
      vmax = (w0.v || 12) * this.speedMul * (panic ? 1.75 : 1);
      if (wps[1] && wps[1].v < vmax && d0 < 14) vmax = Math.max(wps[1].v, vmax * (d0 / 14));
      if (w0.stop && !panic) {
        const n = w0.stop;
        if (n.hasLight) { const st = M.lightState(n, w0.axis, G.traffic.t); if (st === 2 || (st === 1 && d0 > 9)) vmax = Math.min(vmax, d0 < 1.6 ? 0 : Math.sqrt(2 * 3.0 * Math.max(0, d0 - 1.2))); }
        else if (d0 < 13) vmax = Math.min(vmax, 5.5);
      }
      if (G.sky && G.sky.w.rain > 0.5) vmax *= 0.88;
    } else {
      vmax = this.maxSpeed || v.s.top * 0.9;
      const ae = Math.abs(err);
      vmax = Math.min(vmax, Math.max(7, v.s.top * (1 - clamp(ae / 1.1, 0, 0.82))));
      // brake for sharp corners ahead
      if (wps[1]) { const a1 = Math.atan2(wps[0].x - v.x, wps[0].z - v.z), a2 = Math.atan2(wps[1].x - wps[0].x, wps[1].z - wps[0].z), turn = Math.abs(wrapAngle(a2 - a1)); if (turn > 0.5) vmax = Math.min(vmax, Math.max(8, Math.sqrt(2 * 7 * Math.max(0, d0 - 4)) + 9 - turn * 2)); }
    }
    // ---- obstacles ahead
    let blocked = false, blocker = null;
    const range = v.hl + 5 + speed * (this.mode === 'cruise' ? 1.15 : 0.5), cw = v.hw + 0.55;
    if (this.mode === 'cruise' || this.mode === 'route' && !this.ignoreTraffic) {
      const L = G.vehicles.list;
      for (let i = 0; i < L.length; i++) {
        const o = L[i]; if (o === v) continue;
        const dx = o.x - v.x, dz = o.z - v.z; if (Math.abs(dx) > 45 || Math.abs(dz) > 45) continue;
        const lf = dx * fx + dz * fz, ll = dx * lx + dz * lz;
        if (lf < 0 || lf > range + o.hl) continue;
        const ohw = Math.abs(Math.sin(o.yaw - v.yaw)) * o.hl + Math.abs(Math.cos(o.yaw - v.yaw)) * o.hw;
        if (Math.abs(ll) > cw + ohw * 0.9) continue;
        const gap = lf - v.hl - o.hl;
        const ov = o.vx * fx + o.vz * fz;
        const allow = Math.max(0, ov + (gap - 2.6) * 0.95);
        if (allow < vmax) { vmax = panic && gap > 1 ? Math.max(allow, vmax * 0.5) : allow; if (gap < 5 && ov < 1) { blocked = true; blocker = o; } }
      }
      // people in the road
      const P = G.player;
      const test = (px, pz) => { const dx = px - v.x, dz = pz - v.z, lf = dx * fx + dz * fz, ll = dx * lx + dz * lz; if (lf > 0 && lf < range * 0.8 && Math.abs(ll) < cw + 0.5) { const gap = lf - v.hl; const a = Math.max(0, (gap - 2.2) * 1.2); if (a < vmax) { vmax = panic ? Math.max(a, 6) : a; if (gap < 4) blocked = true; } } };
      if (!P.inVehicle && !P.dead) test(P.x, P.z);
      const PL = G.peds.list; for (let i = 0; i < PL.length; i++) { const p = PL[i]; if (p.vehicle || p.dead) continue; if (Math.abs(p.x - v.x) < 30 && Math.abs(p.z - v.z) < 30) test(p.x, p.z); }
    }
    if (blocked && (this.mode === 'cruise' || this.mode === 'route')) {
      this.blockedT += dt;
      if (this.blockedT > 3.5 && this.honkT <= 0) { if (G.audio) G.audio.horn(v); this.honkT = rand(2.5, 6); }
      if (this.blockedT > 7 && this.swerveT <= 0 && blocker && (blocker.dead || !blocker.driver || blocker.speed < 0.3)) { this.swerveT = 4.5; this.blockedT = 3; }
    } else this.blockedT = Math.max(0, this.blockedT - dt * 2);
    // ---- throttle / brake
    const vf = v.vf, dv = vmax - vf;
    if (vmax < 0.3) { v.throttle = 0; v.brakeIn = vf > 0.2 ? clamp(vf / 4 + 0.3, 0.3, 1) : 0.4; }
    else if (dv > 0) { v.throttle = clamp(dv * (this.mode === 'cruise' && !panic ? 0.35 : 0.8), 0.12, 1); v.brakeIn = 0; }
    else { v.throttle = 0; v.brakeIn = clamp(-dv * 0.28, 0, 1); }
    v.handbrake = false;
    v.lights = G.sky ? G.sky.lampsOn > 0.3 : false;
    // ---- stuck detection for chasers / racers
    if (this.mode !== 'cruise' && v.throttle > 0.3 && speed < 1.0) { this.stuckT += dt; if (this.stuckT > 1.3) { this.stuckT = 0; this.revT = rand(1.0, 1.6); this.revSteer = err > 0 ? -1 : 1; } } else this.stuckT = Math.max(0, this.stuckT - dt);
  }
  _pursuitPlan(dt) {
    const v = this.v, t = this.target; if (!t) return;
    this.replanT -= dt;
    const tx = t.x, tz = t.z, d = Math.hypot(tx - v.x, tz - v.z);
    const direct = d < 55 && G.col.lineOfSight(v.x, v.y + 1.2, v.z, tx, t.y + 1.2, tz);
    if (direct) {
      const lead = clamp(d / 30, 0, 0.9), tvx = t.inVehicle ? t.vehicle.vx : (t.vx || 0), tvz = t.inVehicle ? t.vehicle.vz : (t.vz || 0);
      this.wps.length = 0; this.wps.push({ x: tx + tvx * lead, z: tz + tvz * lead, v: 40 });
      this.maxSpeed = v.s.top;
      if (d < 9 && (t.speed || 0) < 4) this.maxSpeed = Math.max(2, d - 5);
      this.replanT = 0.4;
    } else if (this.replanT <= 0 || this.wps.length === 0) {
      this.replanT = 1.4;
      const pts = M.routeBetween(v.x, v.z, tx, tz);
      if (pts) { pts.shift(); this.wps = pts.map((p) => ({ x: p.x, z: p.z, v: 40 })); }
      else { this.wps.length = 0; this.wps.push({ x: tx, z: tz, v: 40 }); }
      this.maxSpeed = v.s.top * 0.92;
    }
  }
}

export class Traffic {
  constructor() {
    this.drivers = []; this.t = rand(0, 20); this.spawnT = 0; this.parkT = 0; this.cap = G.quality.traffic; this.parkCap = G.quality.parked;
    this.parked = new Map(); this.fixedDone = new Map(); this.enabled = true; this.density = 1;
  }
  alarm(x, z, r, kind) { for (const d of this.drivers) { const v = d.v; if (dist2(v.x, v.z, x, z) < r && d.mode === 'cruise') d.panic(kind === 'explosion' ? 16 : 10); } }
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
    // abandoned vehicles tidy-up
    for (const v of G.vehicles.list) { if (v.persist || v.mission || v.isPlayer || v.driver || v.owner === 'parked' && !v.stolenOk) continue; if (dist2(v.x, v.z, P.x, P.z) > 260) v.remove = true; }
  }
}
void VT; void _l;
