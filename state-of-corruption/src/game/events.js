// Random world events: the director that makes Port Valencia feel lived in. Every 45-90 s of walking or driving in a
// busy district (less in quiet ones, at night and when standing still) something is staged 80-220 m ahead, just out
// of sight: a heist, a fire, a wedding convoy, a hitchhiker. Each runs its own timeline whether or not you get
// involved; at most two big ones at a time; nothing during missions or cutscenes. Emergency services (services.js)
// answer whatever it leaves behind. Event scripts live in eventdefs.js, their lines in eventdata.js.
import { G } from '../g.js';
import * as M from '../world/map.js';
import { NEWS } from './radio.js';
import { EvFx } from './eventfx.js';
import { Services } from './services.js';
import { Ev, isAbort, unseen } from './eventkit.js';
import { DEFS } from './eventdefs.js';
import { EV_NEWS, EV_TICKER } from './eventdata.js';
import { rand, pick, dist2, clamp } from '../util.js';

// a car standing on the road anywhere but a kerbside parking spot: in a lane or a junction, in the traffic's way
function inLane(v) {
  if (!M.isRoad(v.x, v.z)) return false; const i = Math.round(v.x / M.PITCH), j = Math.round(v.z / M.PITCH), dv = Math.abs(v.x - i * M.PITCH), dh = Math.abs(v.z - j * M.PITCH);
  const park = M.PARK_OFFSET[dv < dh ? M.V_CLASS[i] : M.H_CLASS[j]]; return !park || Math.abs(Math.min(dv, dh) - park) > 0.9;
}
const BUSY = { CROWN: 1, MIDTOWN: 1, NARROWS: 1, AZURE: 1, EASTBROOK: 0.75, IRONSIDE: 0.75, DOCKS: 0.7, VISTA: 0.6, AIRPORT: 0.5 };
const NIGHT_LIVE = { AZURE: 1, NARROWS: 1, MIDTOWN: 0.9 };

export class Events {
  constructor() {
    this.fx = new EvFx(G.scene); this.svc = new Services(this);
    this.defs = DEFS; this.byId = new Map(DEFS.map((d) => [d.id, d]));
    this.list = []; this.nextT = rand(30, 50); this.lastAt = {}; this.recent = []; this.used = {}; this.aired = new Set(); this.newsT = 0; this.interiorT = 0;
    this.stat = { spawned: 0, cash: 0, by: {}, outcomes: {} }; this.flags = {}; this.enabled = true; this.log = []; this.autoT = 0;
    // event bulletins slot in ahead of the story ones, so a fresh story bulletin always airs first (radio.js pops the last)
    for (const n of EV_NEWS) NEWS.unshift({ id: 'ev_' + n.id, when: () => this.aired.has(n.id), lines: n.lines });
    try { if (G.voice && G.voice.preload) G.voice.preload('events'); } catch (e) { /* optional */ }
    if (G.test) { G.test.event = (id, o) => this.force(id, o); G.test.eventIds = () => DEFS.map((d) => d.id); }
  }
  // ---------------------------------------------------------------- queries used by staging
  crowded(x, z, r = 75) { for (const e of this.list) if (dist2(e.x, e.z, x, z) < r) return true; return false; }
  bigCount() { let n = 0; for (const e of this.list) if (e.big) n++; if (G.activities && G.activities.enc) n++; return n; }
  ctx() {
    const P = G.player, d = M.districtAt(P.x, P.z), h = G.sky ? G.sky.hour : 12, S = G.story;
    return { P, district: d ? d.id : '', hour: h, night: h >= 20 || h < 5.5, day: h >= 7 && h < 19, rain: G.sky ? G.sky.w.rain : 0, weather: G.sky ? G.sky.weather : 'clear', car: P.inVehicle, S, has: (id) => S.has(id), flags: S.flags, ev: this.flags };
  }
  _eligible(def, c, force) {
    if (force) return true;
    if (def.dist && !def.dist.includes(c.district)) return false;
    if (def.hours) { const [a, b] = def.hours, h = c.hour; if (a < b ? h < a || h >= b : h < a && h >= b) return false; }
    if (def.dry && c.rain > 0.3) return false;
    if (def.car === true && !c.car) return false; if (def.car === false && c.car) return false;
    if (def.when && !def.when(c)) return false;
    const last = this.lastAt[def.id]; if (last !== undefined && G.time - last < (def.cd || 300)) return false;
    if (this.recent.includes(def.id)) return false;
    return true;
  }
  // ---------------------------------------------------------------- spawning
  _spawn() {
    const c = this.ctx(); if (!c.district || c.district === 'BRIDGE' || c.district === 'BAY' || c.district === 'OCEAN' || c.district === 'HILLS') return false;
    const big = this.bigCount() >= 2, full = this.list.length >= 3;
    if (full) return false;
    const pool = this.defs.filter((d) => (!big || !d.big) && this._eligible(d, c, false));
    for (let tries = 0; tries < 4 && pool.length; tries++) {
      const W = (d) => (typeof d.w === 'function' ? d.w(c) : d.w ?? 1); // weights can depend on weather, hour, district
      let tot = 0; for (const d of pool) tot += W(d); let r = Math.random() * tot, def = pool[0]; for (const d of pool) { r -= W(d); if (r <= 0) { def = d; break; } }
      pool.splice(pool.indexOf(def), 1);
      if (this.start(def, {})) return true;
    }
    return false;
  }
  start(def, opts = {}) {
    let sp = null; try { sp = def.stage ? def.stage(opts) : { x: G.player.x, z: G.player.z }; } catch (e) { console.error(e); sp = null; }
    if (!sp) return null;
    const e = new Ev(this, def, sp, opts); this.list.push(e);
    this.lastAt[def.id] = G.time; this.recent.push(def.id); if (this.recent.length > 5) this.recent.shift();
    this.stat.spawned++; this.stat.by[def.id] = (this.stat.by[def.id] || 0) + 1; this.log.push({ id: def.id, t: +G.time.toFixed(1), x: Math.round(e.x), z: Math.round(e.z), d: Math.round(e.near) });
    if (G.activities) G.activities.encT = Math.max(G.activities.encT, rand(50, 100)); // the old street encounters share the same pacing
    e.promise = Promise.resolve().then(() => def.run(e)).then(() => e.end(e.outcome || 'done'), (err) => { if (!isAbort(err)) { console.error('event ' + def.id, err); e.end('error'); } });
    return e;
  }
  // G.test.event(id, { near, engage, at:{x,z} }): stage any event close to the player, now
  force(id, o = {}) { const def = this.byId.get(id); if (!def) return null; if (o.engage) this.autoplay = true; return this.start(def, { near: o.near ?? true, ...o }); }
  // ---------------------------------------------------------------- news: a Ledger line on the phone, a bulletin on the radio
  news(key, e) {
    this.aired.add(key);
    const t = EV_TICKER[key]; if (!t || this.newsT > 0) return; this.newsT = 140;
    const S = G.story, n = S.flags.news || (S.flags.news = []); n.push(['VALENCIA LEDGER', t]); if (n.length > 8) n.shift();
    setTimeout(() => { if (G.hud && G.mode === 'play' && !(G.missions && G.missions.active)) G.hud.notify('VALENCIA LEDGER', t, 'info', 8); }, 9000);
    void e;
  }
  // ---------------------------------------------------------------- per frame
  update(dt) {
    const P = G.player;
    if (G.mode === 'menu' || G.mode === 'boot') { if (this.list.length || this.svc.units.length) this.abortAll(true); this.fx.update(dt); return; }
    // missions own the streets: everything stands down, cleanly
    if (G.missions && G.missions.active) { if (this.list.length || this.svc.units.length || this.svc.pending.length) this.abortAll(false); this.fx.update(dt); return; }
    if (G.mode !== 'play' || G.paused || P.dead) { this.fx.update(0); return; }
    if (P.remote) { this.interiorT += dt; if (this.interiorT > 90 && this.list.length) this.abortAll(false); this.fx.update(0); return; }
    this.interiorT = 0;
    if (this.newsT > 0) this.newsT -= dt;
    // passengers of a car that has been removed are not released by the vehicle system: let ours go
    this.sweepT = (this.sweepT || 0) - dt; if (this.sweepT <= 0) { this.sweepT = 2; for (const p of G.peds.list.slice()) if (p._ev && p.vehicle && p.vehicle.removed) G.peds.remove(p); for (const v of G.vehicles.list.slice()) if (v._ev && !v.persist && !v.isPlayer && v !== P.vehicle && (!v.driver || v.dead || v.driver.dead || v.driver._ev)) { const d = dist2(v.x, v.z, P.x, P.z); if (d > 200 || (d > 40 && (!v.driver || v.driver.dead) && inLane(v) && unseen(v.x, v.z))) G.vehicles.removeVehicle(v); } } // and wrecks we left behind; a car left standing in a lane (nobody came for the road rage) is towed once nobody is looking
    this.svc.update(dt);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (!e.dead) {
        try { e.update(dt); } catch (err) { console.error(err); e.end('error'); }
        const near = e.near; if (near < 120) e.seen = true;
        if (near > (e.def.far || 330)) { e.farT += dt; if (e.farT > 4) e.end(e.started ? 'left' : 'missed'); } else e.farT = 0;
        if (e.t > (e.def.life || 300)) e.end('timeout');
        // a small "?" on the radar once you are close
        const show = !e.dead && near < 165 && !e.noBlip;
        if (show && !e.blip) { const tr = e.track && !e.track.removed ? e.track : null; e.blip = G.markers.addBlip(tr ? { obj: tr, type: 'side', glyph: '?', name: e.def.name || 'Something going on', color: '#ffd23d', size: 6.5 } : { x: e.x, z: e.z, type: 'side', glyph: '?', name: e.def.name || 'Something going on', color: '#ffd23d', size: 6.5 }); }
        else if (!show && e.blip) { G.markers.removeBlip(e.blip); e.blip = null; }
        if (this.autoplay && e.opts.engage && !e.dead) { e.autoT = (e.autoT || 0) - dt; if (e.autoT <= 0) { e.autoT = 0.5; this._auto(e); } }
      }
      if (e.dead) { this.list.splice(i, 1); try { e.cleanup(); } catch (err) { console.error(err); } const o = e.outcome || 'done'; this.stat.outcomes[e.id + ':' + o] = (this.stat.outcomes[e.id + ':' + o] || 0) + 1; this.log.push({ id: e.id, end: o, t: +G.time.toFixed(1), lines: e.lines }); }
    }
    this.fx.update(dt);
    // the director
    if (!this.enabled || !G.story.has('welcome')) return;
    const d = M.districtAt(P.x, P.z), h = G.sky ? G.sky.hour : 12, night = h >= 22 || h < 5.5;
    const moving = P.inVehicle ? P.vehicle.speed > 2.5 : P.speed > 0.9, busy = (d && BUSY[d.id]) || 0.4;
    const nk = night ? (d && NIGHT_LIVE[d.id]) || 0.7 : 1;
    this.nextT -= dt * (moving ? 1 : 0.35) * busy * nk;
    if (this.nextT <= 0) this.nextT = this._spawn() ? rand(45, 90) : rand(5, 9);
  }
  abortAll(hard) {
    for (const e of this.list) { e.end('abort'); try { e.cleanup(); } catch (err) { console.error(err); } }
    this.list.length = 0; this.svc.clear(hard); this.fx.lightsOn(); this.fx.heliOff(); if (hard && this.fx.heli) { this.fx.heli.on = false; this.fx.heli.g.visible = false; }
    for (const f of this.fx.fires.slice()) if (f.owner) this.fx.fires.splice(this.fx.fires.indexOf(f), 1);
    for (const d of this.fx.dogs.slice()) this.fx.undog(d);
  }
  // ---------------------------------------------------------------- automated play (tests): do what an engaged player would
  _auto(e) {
    const P = G.player;
    if (!e.started && e.near > 62 && !e.track && !(e.def.car === true)) { this.goto(e.x + 10, e.z + 10, P.inVehicle); return; } // walk up to it first
    try { if (e.def.auto && e.def.auto(e) !== false) return; } catch (err) { if (!isAbort(err)) console.error(err); return; }
    if (!e.started) { if (e.near > 60) this.goto(e.x + 12, e.z + 12, false); return; }
    const m = e.markers.find((q) => q.onUse && q.when());
    if (m) { this.goto(m.x, m.z, m.inVehicle === 'only'); try { m.onUse(m); } catch (err) { console.error(err); } return; }
    const v = e.alive().find((p) => !p.vehicle && (p.state === 'attack' || p.hostile || p.criminal)); if (v) { if (dist2(P.x, P.z, v.x, v.z) > 30) this.goto(v.x + 8, v.z + 8, false); v.damage(500, P, 'bullet'); }
  }
  goto(x, z, car = false) {
    const P = G.player;
    if (car) { if (!P.inVehicle) G.test.car('calder'); const v = P.vehicle; v.x = x; v.z = z; v.y = M.groundHeight(x, z); v.vx = v.vz = 0; v.awake = true; }
    else { if (P.inVehicle) P.leaveVehicle(true); P.teleport(x, z, P.yaw); }
  }
  // ---------------------------------------------------------------- saves
  serialize() { return { stat: { spawned: this.stat.spawned, cash: this.stat.cash }, flags: this.flags }; }
  deserialize(d) { if (!d) return; this.flags = d.flags || {}; Object.assign(this.stat, d.stat || {}); }
  reset() { this.abortAll(true); this.flags = {}; this.stat = { spawned: 0, cash: 0, by: {}, outcomes: {} }; this.lastAt = {}; this.recent = []; this.aired.clear(); this.nextT = rand(30, 50); this.log = []; }
  // what the events own right now (leak checks)
  owned() { let peds = 0, vehs = 0; for (const p of G.peds.list) if (p._ev) peds++; for (const v of G.vehicles.list) if (v._ev) vehs++; return { events: this.list.length, units: this.svc.units.length, peds, vehs, persistPeds: G.peds.list.filter((p) => p.persist).length, persistVehs: G.vehicles.list.filter((v) => v.persist).length, ...this.fx.counts() }; }
}
void pick; void clamp;
