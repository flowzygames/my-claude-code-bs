// Toolkit for random world events: finding a place to stage something just out of the player's sight, the event
// context every script runs in (spawning that cleans up after itself, timelines, prompts, speech, rewards).
import { G } from '../g.js';
import * as M from '../world/map.js';
import { world } from '../world/city.js';
import { randomLook } from '../entities/character.js';
import { Driver } from '../entities/traffic.js';
import { clamp, rand, randInt, pick, chance, dist2, wrapAngle } from '../util.js';
import { L } from './eventdata.js';
import { SPEAKERS } from './missions.js';
import { BARKS } from '../entities/peds.js';

class Abort extends Error { constructor(r) { super(r); this.abort = true; } }
export const isAbort = (e) => !!(e && e.abort);
export const right = (d) => ({ x: -d.z, z: d.x });
export const look = (kind, o = {}) => Object.assign(randomLook(kind), o);
export const readTime = (t) => clamp(1.2 + t.length * 0.055, 1.7, 6.5);

// ---------------------------------------------------------------- where to stage
// which way the player is going: the car's travel, else the camera
export function heading() {
  const P = G.player;
  if (P.inVehicle) { const v = P.vehicle; return v.speed > 3 ? Math.atan2(v.vx, v.vz) : v.yaw; }
  if (Math.hypot(P.vx, P.vz) > 1) return Math.atan2(P.vx, P.vz); // walking: where the feet are going
  return G.cam ? G.cam.yaw : P.yaw;
}
// staging distance band: far enough to arrive at, close enough to matter
export function band(scale = 1) { const P = G.player; if (P.inVehicle) { const s = P.vehicle.speed; return [clamp(95 + s * 1.6, 110, 160) * scale, clamp(190 + s * 2, 200, 240) * scale]; } return [70 * scale, 165 * scale]; }
// is a point out of the player's view? (behind, past 170 m, or behind a building)
export function unseen(x, z, y = 1.6) {
  const c = G.camera.position, d = Math.hypot(x - c.x, z - c.z); if (d > 170) return true;
  const fx = Math.sin(G.cam.yaw), fz = Math.cos(G.cam.yaw); if (((x - c.x) * fx + (z - c.z) * fz) / (d || 1) < 0.2) return true;
  return !G.col.lineOfSight(c.x, c.y, c.z, x, y, z);
}
// a stretch of road ahead. o: { min, max, dot, cls:[..], noHighway, ts, side }
export function roadAhead(o = {}) {
  const P = G.player, h = o.heading ?? heading(), hx = Math.sin(h), hz = Math.cos(h);
  const [b0, b1] = band(o.scale || 1), min = o.min ?? b0, max = o.max ?? b1;
  const ox = o.from ? o.from.x : P.x, oz = o.from ? o.from.z : P.z;
  const i0 = Math.round(ox / M.PITCH), j0 = Math.round(oz / M.PITCH), R = Math.ceil(max / M.PITCH) + 1, out = [];
  for (let j = j0 - R; j <= j0 + R; j++) for (let i = i0 - R; i <= i0 + R; i++) {
    const A = M.getNode(i, j); if (!A) continue;
    for (const dir of [1, 2]) {
      const Lk = A.links[dir]; if (!Lk) continue; const B = M.nodes.get(Lk.to);
      if (A.j >= 19 || B.j >= 19) continue; // bridge and island roads
      if ((o.noHighway ?? true) && Lk.cls >= 3) continue; if (o.cls && !o.cls.includes(Lk.cls)) continue;
      for (const t of o.ts || [0.32, 0.5, 0.68]) {
        const x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t, dx = x - ox, dz = z - oz, d = Math.hypot(dx, dz);
        if (d < min || d > max) continue; const dot = (dx * hx + dz * hz) / (d || 1); if (dot < (o.dot ?? 0.45)) continue;
        if (G.events && G.events.crowded(x, z, o.gap ?? 75)) continue;
        out.push({ A, B, dir, cls: Lk.cls, t, x, z, d, dot, hw: M.ROAD_W[Lk.cls] / 2, seen: !unseen(x, z) });
      }
    }
  }
  // out of sight first, then the middle of the band
  const mid = (min + max) / 2; out.sort((a, b) => (a.seen - b.seen) * 2 + (Math.abs(a.d - mid) - Math.abs(b.d - mid)) / 120 + rand(-0.3, 0.3));
  return out;
}
// one side of a road stretch, with handy points: road, lane, park (kerb lane), walk (pavement), face (building line)
export function sideOf(s, side) {
  const d = M.DIRS[s.dir], r = right(d), sg = side;
  const at = (off, along = 0) => ({ x: s.x + r.x * sg * off + d.x * along, z: s.z + r.z * sg * off + d.z * along });
  const lanes = M.LANE_OFFSETS[s.cls], parkOff = M.PARK_OFFSET[s.cls] || s.hw - 1.4;
  const sp = { ...s, side: sg, d, r, at, n: { x: -r.x * sg, z: -r.z * sg }, yaw: M.roadYawForDir(s.dir) + (sg > 0 ? 0 : Math.PI), road: at(0), lane: at(lanes[lanes.length - 1]), park: at(parkOff), walk: at(s.hw + 2), face: at(s.hw + 4) };
  sp.along = { x: d.x * sg, z: d.z * sg }; // the way traffic on this side drives
  sp.faceYaw = Math.atan2(sp.n.x, sp.n.z); // facing the road from the buildings
  return sp;
}
export function spotOk(sp, o = {}) {
  const w = sp.walk; if (M.groundHeight(w.x, w.z) < M.WATER_Y + 0.2) return false;
  if (G.col.pointBlocked(w.x, w.z, o.clear ?? 1.2)) return false;
  if (o.building && !buildingAt(sp, o.minH || 7)) return false;
  if (o.parkClear && !G.vehicles.isClear(sp.park.x, sp.park.z, o.parkClear)) return false;
  if (o.roadClear && !G.vehicles.isClear(sp.road.x, sp.road.z, o.roadClear)) return false;
  const b = M.blockAtPos(w.x + sp.n.x * -3, w.z + sp.n.z * -3); if (o.noSpecial && b && b.special) return false;
  return true;
}
// the building behind a pavement spot (null for parks and empty lots)
export function buildingAt(sp, minH = 6) {
  const px = sp.face.x - sp.n.x * 1.5, pz = sp.face.z - sp.n.z * 1.5;
  for (const r of world.buildingRects) if (px > r.x0 && px < r.x1 && pz > r.z0 && pz < r.z1 && r.h >= minH) return r;
  return null;
}
// best pavement spot ahead, either side
export function pavementAhead(o = {}) {
  for (const s of roadAhead(o).slice(0, 24)) for (const side of chance(0.5) ? [1, -1] : [-1, 1]) { if (o.side && side !== o.side) continue; const sp = sideOf(s, side); if (spotOk(sp, o)) return sp; }
  return null;
}
export function junctionAhead(o = {}) {
  const P = G.player, h = heading(), hx = Math.sin(h), hz = Math.cos(h), [b0, b1] = band(o.scale || 1), min = o.min ?? b0, max = o.max ?? b1, out = [];
  for (const n of M.nodeList) { if (!n.isX || n.j >= 19) continue; const dx = n.x - P.x, dz = n.z - P.z, d = Math.hypot(dx, dz); if (d < min || d > max) continue; if ((dx * hx + dz * hz) / d < (o.dot ?? 0.5)) continue; if (o.light && !n.hasLight) continue; if (G.events && G.events.crowded(n.x, n.z, 80)) continue; out.push([d + (unseen(n.x, n.z) ? 0 : 60) + rand(0, 30), n]); }
  out.sort((a, b) => a[0] - b[0]); return out.length ? out[0][1] : null;
}
// a lane point on the road: {x, z, yaw, node, dir, lane} driving in direction dir from node A
export function lanePoint(A, dir, t = 0.5, lane = 0) {
  const Lk = A.links[dir]; if (!Lk) return null; const B = M.nodes.get(Lk.to), d = M.DIRS[dir], r = right(d), offs = M.LANE_OFFSETS[Lk.cls], off = offs[Math.min(lane, offs.length - 1)];
  return { x: A.x + (B.x - A.x) * t + r.x * off, z: A.z + (B.z - A.z) * t + r.z * off, yaw: M.roadYawForDir(dir), A, B, dir, cls: Lk.cls };
}
// a route through the road graph, shifted into the right-hand lane
export function laneRoute(ax, az, bx, bz, off = 2.2) {
  const p = M.routeBetween(ax, az, bx, bz); if (!p) return null;
  const out = [];
  for (let k = 0; k < p.length; k++) {
    const a = p[Math.max(0, k - 1)], b = p[Math.min(p.length - 1, k + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    out.push({ x: p[k].x - dz / l * off, z: p[k].z + dx / l * off });
  }
  return out;
}
// somewhere on the road graph roughly dist metres away from (x, z), heading away from the player
export function farPoint(x, z, dist, awayFrom = G.player) {
  let best = null, bd = Infinity;
  for (let k = 0; k < 14; k++) {
    const a = rand(0, Math.PI * 2), n = M.nearestNode(x + Math.cos(a) * dist, z + Math.sin(a) * dist); if (!n || n.j >= 19) continue;
    const s = Math.abs(dist2(n.x, n.z, x, z) - dist) - dist2(n.x, n.z, awayFrom.x, awayFrom.z) * 0.3; if (s < bd) { bd = s; best = n; }
  }
  return best;
}

// ---------------------------------------------------------------- the event context
export class Ev {
  constructor(sys, def, sp, opts = {}) {
    this.sys = sys; this.def = def; this.id = def.id; this.sp = sp; this.opts = opts;
    this.x = sp ? (sp.walk || sp).x : G.player.x; this.z = sp ? (sp.walk || sp).z : G.player.z;
    this.t = 0; this.peds = []; this.vehs = []; this.props = []; this.glows = []; this.fires = []; this.markers = []; this.watch = []; this.ons = []; this.timers = [];
    this.dead = false; this.outcome = null; this.engaged = false; this.started = false; this.seen = false; this.blip = null; this.track = null; this.data = {};
    this.farT = 0; this.sayT = 0; this.villains = []; this.lines = 0; this.big = !!def.big; this.blips = []; this.dogs = [];
  }
  get P() { return G.player; }
  get near() { const P = this.P, a = this.track && !this.track.removed ? this.track : this; return dist2(P.x, P.z, a.x, a.z); }
  get fx() { return this.sys.fx; }
  get svc() { return this.sys.svc; }
  get lq() { return G.quality.level; }
  n(hi, lo = Math.max(1, Math.round(hi * 0.5))) { const q = G.quality.level; return q >= 2 ? hi : q === 1 ? Math.max(lo, Math.round(hi * 0.8)) : lo; }
  _check() { if (this.dead) throw new Abort('ended'); }
  // ---- timing (resolved in update)
  until(pred, timeout = null) { this._check(); return new Promise((res, rej) => { this.watch.push({ pred, res, rej, t: timeout }); }); }
  wait(s) { let t = s; return this.until(() => (t -= this.dt) <= 0); }
  on(pred, fn) { const w = { pred, fn, once: true }; this.ons.push(w); return w; }
  every(sec, fn) { const w = { pred: null, fn, every: sec, acc: rand(0, sec) }; this.ons.push(w); return w; }
  after(sec, fn) { const w = { pred: null, fn, at: this.t + sec }; this.ons.push(w); return w; }
  // the player is within r metres (or the timeout runs out: false)
  async arrive(r = 80, timeout = 140) { const ok = await this.until(() => this.near < r, timeout); return ok !== 'timeout'; }

  // ---- people and cars (all tagged, all cleaned up)
  _tag(p) { p._ev = this.id; p.persist = true; this.peds.push(p); return p; }
  civ(x, z, o = {}) { const p = G.peds.spawn({ x, z, kind: o.kind || 'civ', role: 'civ', state: 'stand', ...o, look: o.look }); if (o.anim) p.stand(o.anim, o.yaw ?? null); if (o.yaw !== undefined) p.yaw = o.yaw; return this._tag(p); }
  crook(x, z, faction = 'crew', weapon = 'pistol', o = {}) {
    const p = G.peds.spawnEnemy(x, z, faction, weapon, { kind: o.kind || 'poor', hostile: false, guard: false, ...o }); p.blip = false; p.criminal = true; p.cash = o.cash ?? randInt(40, 160);
    if (o.mask) { p.ch.look.mask = true; p.ch.look.hat = 0x141416; p.ch.look.hatStyle = 'beanie'; }
    if (o.yaw !== undefined) p.yaw = o.yaw; if (o.anim) p.idleAnim = o.anim; this.villains.push(p); return this._tag(p);
  }
  cop(x, z, o = {}) { const p = G.peds.spawn({ x, z, kind: o.kind || 'cop', role: 'cop', faction: 'police', weapon: o.weapon || 'pistol', health: o.health || 110, accuracy: 0.45, state: 'stand', noFlee: true, ...o }); if (o.yaw !== undefined) p.yaw = o.yaw; if (o.anim) p.stand(o.anim, o.yaw ?? null); if (o.armed) p.showWeapon(true); return this._tag(p); }
  car(type, x, z, yaw, o = {}) { const v = G.vehicles.spawn(type, x, z, yaw, { persist: true, owner: o.owner || 'parked', parked: o.parked ?? true, ...o }); v._ev = this.id; this.vehs.push(v); return v; }
  // a car with an AI driver; mode 'route' unless o.cruise
  drive(type, x, z, yaw, po = {}, vo = {}) {
    const v = G.vehicles.spawn(type, x, z, yaw, { persist: true, owner: vo.owner || 'traffic', ...vo }); v._ev = this.id; this.vehs.push(v);
    const ped = this._tag(G.traffic.addDriverPed(v, po.kind || 'civ', { persist: true, ...po }));
    const drv = new Driver(v, 'route'); G.traffic.drivers.push(drv); return { v, drv, ped };
  }
  ride(v, o = {}, seat = 1) { const p = G.peds.spawn({ x: v.x, z: v.z, kind: o.kind || 'civ', role: o.role || 'civ', state: 'stand', ...o }); p.enterVehicle(v, seat); return this._tag(p); }
  // ---- set dressing
  prop(parts, x, z, yaw = 0, o = {}) { const p = this.fx.add(parts, x, z, yaw, o); this.props.push(p); return p; }
  unprop(p) { this.fx.remove(p); const i = this.props.indexOf(p); if (i >= 0) this.props.splice(i, 1); }
  glow(x, y, z, hex, size) { const g = this.fx.glow(x, y, z, hex, size); if (g) this.glows.push(g); return g; }
  string(a, b, n, h, cols) { const g = this.fx.string(a, b, n, h, cols); this.glows.push(...g); return g; }
  fire(x, y, z, size = 1, o = {}) { const f = this.fx.fire(x, y, z, size, { owner: this, ...o }); this.fires.push(f); return f; }
  // ---- prompts: o { x, z | obj, r, text|fn, use, car: 'only' | true | false, when }
  prompt(o) {
    const m = { x: o.obj ? o.obj.x : o.x, z: o.obj ? o.obj.z : o.z, r: o.r || 2.2, style: 'hidden', prompt: o.text, inVehicle: o.car ?? false, obj: o.obj || null, ev: this,
      when: () => !this.dead && G.mode === 'play' && !G.player.interior && (!o.obj || (!o.obj.removed && !o.obj.dead)) && (!o.when || o.when()),
      onUse: () => { this.engaged = true; try { const r = o.use(m); if (r && r.catch) r.catch((e) => { if (!isAbort(e)) console.error(e); }); } catch (e) { if (!isAbort(e)) console.error(e); } } };
    G.markers.add(m); this.markers.push(m); return m;
  }
  // a destination: a pillar you can see, a route on the radar
  goal(x, z, o = {}) { const m = G.markers.add({ x, z, r: o.r || 6, style: 'pillar', color: o.color ?? 0x7ad0ff, inVehicle: o.car ?? true, when: () => !this.dead }); this.markers.push(m); const b = G.markers.addBlip({ x, z, type: 'dest', name: o.name || 'Drop-off', route: true }); this.blips.push(b); m.blip2 = b; return m; }
  ungoal(m) { if (!m) return; this.unprompt(m); if (m.blip2) { G.markers.removeBlip(m.blip2); const i = this.blips.indexOf(m.blip2); if (i >= 0) this.blips.splice(i, 1); } }
  addBlip(b) { G.markers.addBlip(b); this.blips.push(b); return b; }
  unblip(b) { if (!b) return; G.markers.removeBlip(b); const i = this.blips.indexOf(b); if (i >= 0) this.blips.splice(i, 1); }
  unprompt(m) { if (!m) return; G.markers.remove(m); const i = this.markers.indexOf(m); if (i >= 0) this.markers.splice(i, 1); }
  // ---- speech: a line from a category in eventdata (or literal text); voiced positionally, shown over the speaker
  say(p, cat, force = false) {
    if (!p || p.dead || p.removed || !G.hud) return '';
    if (!force && (this.sayT > 0 || p.barkT > 0)) return '';
    const a = L[cat] || (BARKS[cat] ? { lines: BARKS[cat] } : null), t = a ? this._pick(cat, a.lines) : cat;
    this.sayT = 0.9; p.barkT = rand(3, 6); G.hud.bark(p, t); if (G.voice) G.voice.bark(p, t); this.lines++; return t;
  }
  _pick(cat, lines) { const u = this.sys.used[cat] || (this.sys.used[cat] = []); let pool = lines.filter((l) => !u.includes(l)); if (!pool.length) { u.length = 0; pool = lines; } const t = pick(pool); u.push(t); if (u.length > Math.max(2, lines.length - 2)) u.shift(); return t; }
  // a conversation shown as subtitles: [[who, text], ...] who = a ped (with o.name), 'VINCENT', or [ped, 'NAME']
  async talk(lines, o = {}) {
    for (const ln of lines) {
      this._check(); if (G.missions && G.missions.talking) await this.until(() => !G.missions.talking, 20); // never over a phone call
      const [w, cat] = ln; let text = L[cat] ? this._pick(cat, L[cat].lines) : cat, d = 0;
      if (typeof w === 'string' && SPEAKERS[w]) { try { d = G.voice ? G.voice.say(w, text, w === 'VINCENT' ? this.P.ch : null, w === 'DISPATCH' ? { fx: 'radio' } : undefined) : 0; } catch (e) { d = 0; } G.hud.subtitle(w, text, SPEAKERS[w], (d || readTime(text)) + 0.3); }
      else { const p = Array.isArray(w) ? w[0] : w, name = Array.isArray(w) ? w[1] : o.name || 'STRANGER'; if (!p || p.dead || p.removed) continue; if (G.voice) G.voice.bark(p, text); if (!p.hidden) G.hud.bark(p, text); G.hud.subtitle(name, text, o.color || '#ffd9a0', readTime(text) + 0.3); this.lines++; }
      await this.wait((d || readTime(text)) + 0.25);
    }
  }
  // the player does something with their hands for a few seconds (kneel at a hood, dance, film). Resolves true when done.
  async act(sec, anim = 'kneel', tx = null, tz = null, sound = null) {
    const P = this.P; if (P.inVehicle || P.dead || this.locked) return false;
    P.controlLocked = true; this.locked = true; P.vx = P.vz = 0; if (tx !== null) P.yaw = Math.atan2(tx - P.x, tz - P.z); P.idleAnim = anim; P.ch.anim = anim;
    let ok = true; try { for (let t = 0; t < sec; t += 0.8) { await this.wait(Math.min(0.8, sec - t)); if (sound && G.audio) G.audio.play(sound, 0.4); } } catch (e) { ok = false; }
    if (this.locked) { P.controlLocked = false; P.idleAnim = null; this.locked = false; }
    return ok && !this.dead;
  }
  // ---- outcomes
  reward(cash, rep = 0, label = null) { if (cash > 0) G.economy.earn(cash, label); if (rep > 0) G.economy.addRep(rep); this.sys.stat.cash += cash; }
  toast(title, sub = '', col = '#9fe38a') { G.hud.toast(title, sub, col, 3.5); }
  help(t, d = 4) { G.hud.help(t, d); }
  news(key) { this.sys.news(key, this); }
  crime(type, x = this.P.x, z = this.P.z) { if (G.police) G.police.crime(type, x, z); }
  // queries
  aimedAt(p, maxD = 20) { const P = this.P; if (!P.aiming || P.inVehicle || !p || p.dead) return false; const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz); if (d > maxD || d < 0.3) return false; return Math.abs(wrapAngle(Math.atan2(dx, dz) - G.cam.yaw)) < Math.max(0.12, 0.9 / d); }
  alive(list = this.villains) { return list.filter((p) => !p.dead && !p.removed); }
  // the player hurt or killed this ped (sets p._hitByPlayer)
  mark(p, fn) { p.onAlert = () => { p._hitByPlayer = true; this.engaged = true; if (fn) fn(p); }; const od = p.onDeath; p.onDeath = (q, from) => { if (from === G.player || from === 'player') { q._hitByPlayer = true; q._killedByPlayer = true; this.engaged = true; } if (od) od(q, from); }; return p; }
  // a villain the player puts down does not count against them (one-star "gang violence" from it is dropped)
  justified(p) { this.mark(p); const od = p.onDeath; p.onDeath = (q, from) => { if (od) od(q, from); if (q._killedByPlayer) setTimeout(() => { const po = G.police; if (po.level === 1 && po.heat < 1.3 && /Gang violence|Homicide/.test(po.lastCrime || '')) po.clear(false); }, 50); }; return p; }
  hurt(p, lying = true) { p.setState('scripted'); p.idleAnim = lying ? 'dead' : 'sit'; p.ch.anim = p.idleAnim; p.ch.deathDir = chance(0.5) ? 1 : -1; p.injured = true; p.vx = p.vz = 0; p.noFlee = true; return p; }
  end(outcome = 'done') { if (!this.outcome) this.outcome = outcome; this.dead = true; }

  // ---- per frame (called by the director)
  update(dt) {
    this.dt = dt; this.t += dt; if (this.sayT > 0) this.sayT -= dt;
    for (let i = this.watch.length - 1; i >= 0; i--) { const w = this.watch[i]; let ok = false; try { ok = w.pred(); } catch (e) { console.error(e); ok = true; } if (ok) { this.watch.splice(i, 1); w.res(true); } else if (w.t != null) { w.t -= dt; if (w.t <= 0) { this.watch.splice(i, 1); w.res('timeout'); } } }
    for (let i = this.ons.length - 1; i >= 0; i--) {
      const w = this.ons[i]; let fire = false;
      if (w.every !== undefined) { w.acc += dt; if (w.acc >= w.every) { w.acc -= w.every; fire = true; } } else if (w.at !== undefined) fire = this.t >= w.at; else { try { fire = w.pred(); } catch (e) { console.error(e); fire = false; this.ons.splice(i, 1); continue; } }
      if (fire) { if (w.every === undefined) this.ons.splice(i, 1); try { w.fn(); } catch (e) { if (!isAbort(e)) console.error(e); } if (this.dead) return; }
    }
    for (const m of this.markers) if (m.obj && !m.obj.removed) { m.x = m.obj.x; m.z = m.obj.z; m.y = m.obj.y ?? M.groundHeight(m.x, m.z); }
  }
  // release everything: people walk off, cars rejoin traffic, set dressing goes
  cleanup() {
    this.dead = true; const P = this.P;
    for (const w of this.watch) w.rej(new Abort('ended')); this.watch.length = 0; this.ons.length = 0;
    for (const m of this.markers) G.markers.remove(m); this.markers.length = 0;
    if (this.blip) { G.markers.removeBlip(this.blip); this.blip = null; }
    for (const b of this.blips) G.markers.removeBlip(b); this.blips.length = 0;
    for (const d of this.dogs) this.fx.undog(d); this.dogs.length = 0;
    if (this.locked) { this.P.controlLocked = false; this.P.idleAnim = null; this.locked = false; }
    for (const p of this.props) this.fx.remove(p); this.props.length = 0;
    for (const g of this.glows) this.fx.unglow(g); this.glows.length = 0;
    for (const f of this.fires) { if (!f.out && !f.keep) { const i = this.fx.fires.indexOf(f); if (i >= 0) this.fx.fires.splice(i, 1); } } this.fires.length = 0;
    if (this.onCleanup) { try { this.onCleanup(); } catch (e) { console.error(e); } }
    for (const p of this.peds) {
      if (p.removed) continue; p.persist = false; p.onAlert = null; p.faceTarget = null;
      const far = dist2(p.x, p.z, P.x, P.z) > 70;
      if (p.dead) { if (far && !p._svcScene) G.peds.remove(p); continue; }
      if (p.vehicle && p.vehicle === P.vehicle) { p.leaveVehicle(-1); p.block = null; p.setState('walk'); continue; } // a passenger of ours gets out
      if (p.vehicle) continue; // leaves with its car
      if (far && !p.followPlayer) { G.peds.remove(p); continue; }
      p.hostile = false; p.injured = false; p.noFlee = false;
      if (p.state === 'scripted' || p.state === 'stand' || p.state === 'gawk' || p.state === 'goto' || p.state === 'idle' || p.state === 'follow') { p.target = null; p.block = null; p.followPlayer = false; p.idleAnim = null; p.showWeapon(false); p.setState('walk'); }
    }
    for (const v of this.vehs) {
      if (v.removed) continue; v.persist = false; v.siren = false; v.hazard = false; v.mission = false; v.locked = false;
      const far = dist2(v.x, v.z, P.x, P.z) > 70;
      if (v === P.vehicle) { v.owner = 'player'; continue; }
      const d = v.driver;
      if (d && d !== 'player' && !d.dead && v.ai && !v.ai.released) { d.persist = false; const a = v.ai; a.mode = 'cruise'; a.haltT = 0; a.maxSpeed = null; a.ignoreTraffic = false; a.onArrive = null; a.wps.length = 0; a.target = null; const n = M.nearestNode(v.x, v.z); let dir = 0; for (let k = 0; k < 4; k++) if (n.links[k]) { dir = k; break; } a.startOn(n, dir, 0); if (far) G.vehicles.removeVehicle(v); continue; }
      if (far && !v.dead) { if (v.ai) v.ai.release(); G.vehicles.removeVehicle(v); }
      else if (!v.dead) { v.owner = v.owner === 'traffic' ? 'parked' : v.owner; v.stolenOk = true; }
    }
  }
}
void randInt;

// ---------------------------------------------------------------- staging shortcuts used by the event scripts
// forced events (G.test.event) are staged close by, in any direction
export const band2 = (o, x = {}) => (o && o.near ? { ...x, dot: -2, gap: 30, scale: 1, min: x.min ? Math.min(x.min, 60) : 30, max: x.max ? Math.min(x.max, 140) : 85 } : x);
export function pave(o, x = {}) { if (o && o.at) { const s = nearSeg(o.at.x, o.at.z); return s ? sideOf(s, 1) : null; } return pavementAhead(band2(o, x)); }
export function roadSpot(o, x = {}) {
  if (o && o.at) { const s = nearSeg(o.at.x, o.at.z); return s ? sideOf(s, 1) : null; }
  for (const s of roadAhead(band2(o, x)).slice(0, 14)) { const sp = sideOf(s, x.side || (chance(0.5) ? 1 : -1)); if (!x.roadClear || G.vehicles.isClear(sp.lane.x, sp.lane.z, x.roadClear)) return sp; }
  return null;
}
export function junc(o, x = {}) { return junctionAhead(band2(o, x)); }
// nearest road stretch to a point
export function nearSeg(x, z) {
  const n = M.nearestNode(x, z); if (!n) return null; let best = null, bd = Infinity;
  for (let k = 0; k < 4; k++) {
    const Lk = n.links[k]; if (!Lk) continue; const B = M.nodes.get(Lk.to), fwd = k === 1 || k === 2, A = fwd ? n : B, Bn = fwd ? B : n, dir = fwd ? k : (k + 2) % 4;
    const t = clamp(((x - A.x) * (Bn.x - A.x) + (z - A.z) * (Bn.z - A.z)) / ((Bn.x - A.x) ** 2 + (Bn.z - A.z) ** 2 || 1), 0.3, 0.7), px = A.x + (Bn.x - A.x) * t, pz = A.z + (Bn.z - A.z) * t, d = dist2(px, pz, x, z);
    if (d < bd) { bd = d; best = { A, B: Bn, dir, cls: Lk.cls, t, x: px, z: pz, d: dist2(px, pz, G.player.x, G.player.z), hw: M.ROAD_W[Lk.cls] / 2 }; }
  }
  return best;
}
// onlookers in a loose arc around (x, z), facing it
export function gawkers(e, x, z, n, o = {}) {
  const out = [], r0 = o.r || 7, a0 = o.a ?? rand(0, Math.PI * 2), spread = o.spread ?? Math.PI * 1.2, anims = o.anims || ['idle', 'phone', 'arms', 'idle', 'phone', 'hips'];
  for (let k = 0; k < n; k++) {
    const a = a0 + (k / Math.max(1, n - 1) - 0.5) * spread + rand(-0.15, 0.15), r = r0 + rand(-1.2, 2.2), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    if (G.col.pointBlocked(px, pz, 0.4) || (o.offRoad && M.isRoad(px, pz))) continue;
    const p = e.civ(px, pz, { kind: o.kind || pick(['civ', 'civ', 'poor', 'suit', 'club']), anim: pick(anims) }); p.yaw = Math.atan2(x - px, z - pz); if (p.temper === 'hothead') p.temper = 'normal'; out.push(p);
  }
  return out;
}
// people along a pavement: offsets (from the road centre, toward sp's side) in o.off, positions along it in o.along, facing o.face
export function crowdAlong(e, sp, n, o = {}) {
  const [a0, a1] = o.off || [sp.hw + 0.7, sp.hw + 3.3], [b0, b1] = o.along || [-8, 8], out = [], anims = o.anims || ['idle', 'phone', 'arms', 'idle', 'phone', 'hips'];
  for (let k = 0; k < n * 2 && out.length < n; k++) {
    const p = sp.at(rand(a0, a1), rand(b0, b1)); if (G.col.pointBlocked(p.x, p.z, 0.4)) continue;
    const c = e.civ(p.x, p.z, { kind: o.kind || pick(['civ', 'civ', 'poor', 'suit', 'club']), anim: pick(anims) }); if (c.temper === 'hothead') c.temper = 'normal';
    c.yaw = o.face ? Math.atan2(o.face.x - c.x, o.face.z - c.z) : o.yaw ?? rand(0, Math.PI * 2); out.push(c);
  }
  return out;
}
// someone in the group says something from cat every so often
export function chatter(e, list, cat, every = 5, r = 40) { return e.every(every, () => { if (e.near > r) return; const a = list.filter((p) => !p.dead && !p.removed && p.state !== 'flee' && p.state !== 'cower'); if (a.length) e.say(pick(a), cat); }); }
// a patrol car that chases target (a vehicle or a person), spawned out of sight
export function pursuer(e, target, o = {}) {
  const n = G.police._pickNode(target.x, target.z, o.min || 70, o.max || 220, 3); if (!n) return null;
  const v = e.car('cruiser', n.x, n.z, Math.atan2(target.x - n.x, target.z - n.z), { owner: 'police', siren: true, lights: true, parked: false });
  const cop = e.cop(v.x, v.z); cop.enterVehicle(v, 0); if (o.crew) { const c2 = e.cop(v.x, v.z); c2.enterVehicle(v, 1); }
  const drv = new Driver(v, 'pursuit'); G.traffic.drivers.push(drv); drv.pursue(target); return { v, drv, cop };
}
// drive off somewhere far away from the player, ignoring the traffic rules
export function getaway(v, drv, dist = 550, speed = 30, careless = true) {
  const n = farPoint(v.x, v.z, dist); if (!n) return false; const pts = laneRoute(v.x, v.z, n.x, n.z, 2.2); if (!pts) return false; pts.shift();
  drv.setRoute(pts, speed); drv.ignoreTraffic = careless; drv.haltT = 0; v.parked = false; v.awake = true; return true;
}
// a car takes its people and rejoins traffic
export function depart(e, v, peds = []) {
  if (!v || v.removed || v.dead || v === G.player.vehicle) return null;
  const live = peds.filter((p) => p && !p.dead && !p.removed && !p.vehicle);
  if (!v.driver) { const d = live.shift(); if (!d) return null; d.enterVehicle(v, 0); }
  live.forEach((p, k) => p.enterVehicle(v, k + 1));
  let drv = v.ai; if (!drv || drv.released) { drv = new Driver(v, 'route'); G.traffic.drivers.push(drv); }
  v.parked = false; v.awake = true; v.siren = false; drv.haltT = 0;
  const n = M.nearestNode(v.x, v.z); let dir = 0; for (let k = 0; k < 4; k++) if (n.links[k]) { dir = k; break; } drv.mode = 'cruise'; drv.wps.length = 0; drv.startOn(n, dir, 0); return drv;
}
// cars stop short of a closed stretch of road (between a and b, half-width w) and wait, honking
export function closure(e, a, b, w = 8) {
  const ux = b.x - a.x, uz = b.z - a.z, Ln = Math.hypot(ux, uz) || 1, dx = ux / Ln, dz = uz / Ln;
  return e.every(0.35, () => {
    for (const d of G.traffic.drivers.slice()) {
      const v = d.v; if (v._ev || d.mode !== 'cruise' || v.isPlayer || v.removed) continue;
      const rx = v.x - a.x, rz = v.z - a.z, along = rx * dx + rz * dz, lat = Math.abs(rx * -dz + rz * dx); if (lat > w + 3) continue;
      const vf = v.vx * dx + v.vz * dz;
      if ((along > -16 && along < 4 && vf > 0.5) || (along > Ln - 4 && along < Ln + 16 && vf < -0.5)) { d.halt(1.0); if (chance(0.04) && G.audio) G.audio.horn(v); if (chance(0.02) && v.driver && v.driver.say) e.say(v.driver, 'roadClosedDriver'); d._closedT = (d._closedT || 0) + 0.35; if (d._closedT > 30 && unseen(v.x, v.z)) G.vehicles.removeVehicle(v); }
      else if (along >= 4 && along <= Ln - 4 && unseen(v.x, v.z)) G.vehicles.removeVehicle(v);
    }
  });
}
// someone gets into the player's car
export function board(p) { const v = G.player.vehicle; if (!v || p.dead) return false; p.target = null; if (p.vehicle) p.leaveVehicle(); p.enterVehicle(v, v.passengers.length + 1); return true; }
export function alight(p) { if (p.vehicle) p.leaveVehicle(-1); p.setState('stand'); return p; }
// the player's car stopped within r of (x, z)
export const stoppedNear = (x, z, r = 8) => { const P = G.player; return P.inVehicle && P.vehicle.speed < 2.2 && dist2(P.x, P.z, x, z) < r; };
// the nearest of a list of places (hospitals, precincts)
export function nearestPoi(ids, x = G.player.x, z = G.player.z) { let best = null, bd = Infinity; for (const id of ids) { const p = M.POI[id]; if (!p) continue; const d = dist2(p.park.x, p.park.z, x, z); if (d < bd) { bd = d; best = p; } } return best; }
