// Mission framework: async scripts with objectives, fail conditions, cinematic dialogue and automatic cleanup.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, dist2, lerp, smoothstep, rand, TAU } from '../util.js';
import { groundHeight } from '../world/map.js';

export const SPEAKERS = {
  VINCENT: '#e8e8e8', ROSA: '#ffd9a0', DANNY: '#9fe38a', SAINT: '#ff5a8a', JAX: '#ff9a3d', ELENA: '#7ad0ff', OKAFOR: '#5a9bff', PETROV: '#b8e06a', LANG: '#d8b46a', DEKE: '#ff6a5a', IZZY: '#c98bff', ALDANE: '#cfd6e0', BRANDT: '#8a9ab8', THUG: '#ff6a5a', GUARD: '#ff6a5a', COP: '#5a9bff', NEWS: '#d0d0d0', DISPATCH: '#5a9bff', PRUITT: '#8a9ab8', CLERK: '#d0d0d0',
};
class Abort extends Error { constructor(reason, fail) { super(reason); this.abort = true; this.fail = fail; this.reason = reason; } }
const _a = new THREE.Vector3(), _b = new THREE.Vector3();

export class MissionCtx {
  constructor(sys, def) {
    this.sys = sys; this.def = def; this.dead = false; this.watch = []; this.fails = []; this.cleanup = []; this.peds = []; this.vehicles = []; this.blips = []; this.markers = []; this.cineOn = false; this.skipTalk = false; this.data = {};
    this.shotAnim = null; this.skipLine = false; this.started = G.time;
  }
  get P() { return G.player; }
  _check() { if (this.abortErr) throw this.abortErr; if (this.dead) throw new Abort('aborted', false); }
  // ---- timing
  until(pred, timeout = null) { this._check(); return new Promise((res, rej) => { this.watch.push({ pred, res, rej, t: timeout }); }); }
  wait(sec) { let t = sec; return this.until(() => { t -= G.dt * (G.timeScale ?? 1); return t <= 0 || (this.cineOn && this.skipTalk && t < sec - 0.15); }); }
  failIf(pred, reason) { const f = { pred, reason }; this.fails.push(f); return f; }
  clearFail(f) { const i = this.fails.indexOf(f); if (i >= 0) this.fails.splice(i, 1); }
  fail(reason) { throw new Abort(reason, true); }
  // ---- HUD
  objective(t) { G.hud.objective(t); }
  help(t, d = 7) { G.hud.help(t, d); }
  notify(title, text, icon = 'phone') { G.hud.notify(title, text, icon); }
  timer(sec, label = '') { G.hud.setTimer(sec, label); }
  timeLeft() { return G.hud.timeLeft(); }
  // ---- world helpers (everything spawned is cleaned up automatically)
  ped(opts) { const p = G.peds.spawn({ persist: true, state: 'stand', role: 'story', ...opts }); this.peds.push(p); return p; }
  enemy(x, z, faction = 'hale', weapon = 'pistol', opts = {}) { const p = G.peds.spawnEnemy(x, z, faction, weapon, opts); this.peds.push(p); return p; }
  ally(x, z, kind, weapon, opts = {}) { const p = G.peds.spawn({ x, z, kind, role: 'gang', faction: 'ally', weapon, persist: true, state: 'stand', accuracy: 0.5, health: 220, noFlee: true, showWeapon: true, ...opts }); p.blip = false; this.peds.push(p); return p; }
  vehicle(type, x, z, yaw, opts = {}) { const v = G.vehicles.spawn(type, x, z, yaw, { mission: true, persist: true, owner: 'mission', parked: true, ...opts }); this.vehicles.push(v); return v; }
  driven(type, x, z, yaw, pedOpts = {}, vehOpts = {}) { const r = G.traffic.spawnDriven(type, x, z, yaw, { persist: true, ...pedOpts }, { mission: true, persist: true, owner: 'mission', ...vehOpts }); this.vehicles.push(r.v); this.peds.push(r.ped); return r; }
  blip(target, type = 'dest', name = '', route = true) { const b = target.x !== undefined && target.id === undefined && !target.ch && !target.s ? { x: target.x, z: target.z, type, name, route } : { obj: target, type, name, route }; G.markers.addBlip(b); this.blips.push(b); return b; }
  unblip(b) { G.markers.removeBlip(b); const i = this.blips.indexOf(b); if (i >= 0) this.blips.splice(i, 1); }
  marker(m) { const mk = G.markers.add(m); this.markers.push(mk); return mk; }
  unmarker(m) { G.markers.remove(m); }
  onCleanup(fn) { this.cleanup.push(fn); }
  // ---- common objectives
  // go to a position. opts: {r, text, vehicle (must be in this one), anyVehicle, onFoot, type, color, stop}
  async goTo(pos, opts = {}) {
    const r = opts.r || 4, P = this.P;
    if (opts.text) this.objective(opts.text);
    const b = this.blip({ x: pos.x, z: pos.z }, opts.type || 'dest', opts.name || '', true);
    const mk = this.marker({ x: pos.x, z: pos.z, y: pos.y, r, color: opts.color ?? 0xffd23d, style: 'pillar', inVehicle: opts.onFoot ? false : true });
    await this.until(() => {
      if (dist2(P.x, P.z, pos.x, pos.z) > r + (P.inVehicle ? 1.5 : 0)) return false;
      if (pos.y !== undefined && Math.abs(P.y - pos.y) > 4) return false;
      if (opts.vehicle && P.vehicle !== opts.vehicle) return false;
      if (opts.anyVehicle && !P.inVehicle) return false;
      if (opts.onFoot && P.inVehicle) return false;
      if (opts.stop && P.inVehicle && P.vehicle.speed > 3) return false;
      return true;
    });
    this.unblip(b); this.unmarker(mk);
  }
  async enterVehicle(v, text) { if (text) this.objective(text); const b = this.blip(v, 'dest', v.s.name, true); await this.until(() => this.P.vehicle === v); this.unblip(b); }
  async killAll(list, text) {
    if (text) this.objective(text);
    for (const p of list) p.hostile = true;
    await this.until(() => list.every((p) => p.dead || p.removed));
  }
  async loseWanted(text = 'Lose the <b>cops</b>.') { if (G.police.level > 0) { this.objective(text); await this.until(() => G.police.level === 0); } }
  alive(list) { return list.filter((p) => !p.dead && !p.removed).length; }
  // ---- cinematics
  async fade(to, dur = 0.5) { await new Promise((res) => G.hud.fade(to, dur, res)); this._check(); }
  cine(on) {
    const P = this.P; this.cineOn = on;
    G.hud.setCinema(on); P.controlLocked = on; G.police.disabled = on; P.godMode = on; G.mode = on ? 'cutscene' : 'play';
    if (on) { P.vx = P.vz = 0; if (P.vehicle) { P.vehicle.throttle = 0; P.vehicle.brakeIn = 1; } this.skipTalk = false; G.menus.showSkip(true, () => { this.skipTalk = true; this.skipLine = true; }); }
    else { G.cam.endCine(); G.hud.clearSubtitle(); this.shotAnim = null; G.menus.showSkip(false); if (P.vehicle) P.vehicle.brakeIn = 0; }
  }
  // static or moving camera shot
  shot(pos, look, o = {}) {
    const fov = o.fov || 42;
    if (o.to || o.toLook) { this.shotAnim = { p0: new THREE.Vector3(pos.x, pos.y, pos.z), l0: new THREE.Vector3(look.x, look.y, look.z), p1: o.to ? new THREE.Vector3(o.to.x, o.to.y, o.to.z) : null, l1: o.toLook ? new THREE.Vector3(o.toLook.x, o.toLook.y, o.toLook.z) : null, t: 0, dur: o.dur || 4, fov, fov1: o.fov1 || fov, ease: o.ease !== false }; }
    else this.shotAnim = null;
    G.cam.setCine(pos, look, fov);
  }
  // one subtitle line; resolves after its reading time or when skipped
  async line(who, text, o = {}) {
    this._check(); if (this.skipTalk) return;
    const dur = o.dur || clamp(1.5 + text.length * 0.058, 2.2, 8.5);
    G.hud.subtitle(who, text, SPEAKERS[who] || '#ffd23d', dur + 0.4);
    if (G.audio) G.audio.play('tick', 0.12);
    let t = dur; this.skipLine = false; let armed = false;
    await this.until(() => { t -= G.dt; const inp = G.input; if (armed && (inp.hit('action') || inp.hit('skip') || inp.hit('jump') || inp.mouseHit[0] || inp.t.hit.action || inp.pad.hit.jump)) this.skipLine = true; armed = true; return t <= 0 || this.skipLine || this.skipTalk; });
  }
  // conversation with automatic shot / reverse-shot. actors: {NAME: entity}; lines: [[NAME, text], ...]
  async talk(actors, lines, o = {}) {
    const names = Object.keys(actors);
    const ent = (n) => actors[n] || actors[names[0]];
    let prev = names[0] === 'VINCENT' && names[1] ? names[1] : names[0];
    for (const p of Object.values(actors)) if (p.ch && p !== this.P) p.faceTarget = this.P;
    for (const [who, text] of lines) {
      if (this.skipTalk) break;
      const S = ent(who), other = ent(names.find((n) => n !== who && actors[n]) || who);
      if (S && other && S !== other && actors[who]) {
        const sx = S.x, sz = S.z, sy = (S.y ?? groundHeight(sx, sz)), dx = other.x - sx, dz = other.z - sz, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
        const nx = -uz, nz = ux, side = (o.side || 1) * (who === names[0] ? 1 : -1);
        const back = clamp(d * 0.62, 1.25, 2.3), h = (S.ch && (S.ch.anim === 'sit' || S.ch.anim === 'kneel' || S.ch.anim === 'tied') ? 1.0 : 1.58) * (S.ch ? S.ch.look.height : 1);
        let cx = sx + ux * back + nx * 1.05 * side, cz = sz + uz * back + nz * 1.05 * side, cy = sy + h + 0.04;
        if (G.col.pointBlocked(cx, cz, 0.3, cy - 0.2, cy + 0.2)) { cx = sx + ux * back * 0.6 - nx * 0.6 * side; cz = sz + uz * back * 0.6 - nz * 0.6 * side; }
        this.shot({ x: cx, y: cy, z: cz }, { x: sx + nx * 0.12 * side, y: sy + h - 0.04, z: sz + nz * 0.12 * side }, { fov: 40, to: { x: cx - ux * 0.2, y: cy, z: cz - uz * 0.2 }, dur: 5 });
        if (S.ch) { S.ch.yaw = S.yaw = Math.atan2(dx, dz); if (S !== this.P) { S.idleAnim = 'talk'; S.ch.anim = 'talk'; } else S.ch.anim = 'talk'; }
        if (prev !== who && actors[prev] && actors[prev].ch && actors[prev] !== this.P) { actors[prev].idleAnim = o.idle || 'idle'; }
        if (other.ch && other !== S) { const oy = Math.atan2(-dx, -dz); other.yaw = oy; other.ch.yaw = oy; if (other === this.P) other.ch.anim = 'idle'; }
        prev = who;
      }
      await this.line(who, text);
    }
    for (const p of Object.values(actors)) if (p.ch && p !== this.P) { p.idleAnim = o.idle || 'idle'; p.faceTarget = null; }
    this.P.ch.anim = 'idle'; G.hud.clearSubtitle();
  }
  choice(prompt, options) { this._check(); return G.hud.choose(prompt, options); }
  // put the player somewhere for a scene
  place(x, z, yaw) { this.P.teleport(x, z, yaw); }
  reward(cash, rep) { this.rewardCash = (this.rewardCash || 0) + cash; this.rewardRep = (this.rewardRep || 0) + rep; }

  _update(dt) {
    if (this.shotAnim) { const s = this.shotAnim; s.t = Math.min(1, s.t + dt / s.dur); const k = s.ease ? smoothstep(0, 1, s.t) : s.t; _a.copy(s.p0); if (s.p1) _a.lerp(s.p1, k); _b.copy(s.l0); if (s.l1) _b.lerp(s.l1, k); G.cam.setCine(_a, _b, lerp(s.fov, s.fov1, k)); }
    for (const f of this.fails) { if (f.pred()) { this.sys._abort(new Abort(f.reason, true)); return; } }
    for (let i = this.watch.length - 1; i >= 0; i--) { const w = this.watch[i]; let ok = false; try { ok = w.pred(); } catch (e) { console.error(e); ok = true; } if (ok) { this.watch.splice(i, 1); w.res(); } else if (w.t != null) { w.t -= dt; if (w.t <= 0) { this.watch.splice(i, 1); w.res('timeout'); } } }
  }
  _dispose(keepVehicles = false) {
    this.dead = true;
    for (const w of this.watch) w.rej(new Abort('aborted', false)); this.watch.length = 0; this.fails.length = 0;
    if (this.cineOn) this.cine(false);
    for (const b of this.blips) G.markers.removeBlip(b); for (const m of this.markers) G.markers.remove(m);
    for (const p of this.peds) { if (p.removed) continue; p.persist = false; p.hostile = false; p.followPlayer = false; if (p.dead) continue; if (p.vehicle) { if (p.vehicle === G.player.vehicle) p.leaveVehicle(); else continue; } if (p.state === 'follow' || p.state === 'stand' || p.state === 'scripted' || p.state === 'attack') { if (dist2(p.x, p.z, G.player.x, G.player.z) > 60 || p.role === 'story' || p.keep === false) G.peds.remove(p); else { p.target = null; p.block = null; p.role = p.role === 'story' ? 'civ' : p.role; p.setState('walk'); p.showWeapon(false); } } }
    for (const v of this.vehicles) { if (v.removed) continue; v.mission = false; v.locked = false; if (v === G.player.vehicle || v === G.vehicles.playerCar) { v.owner = 'player'; continue; } v.persist = false; if (v.ai) { v.ai.mode = 'cruise'; v.ai.maxSpeed = null; v.ai.wps.length = 0; try { const n = G.map.nearestNode(v.x, v.z); let d0 = 0; for (let d = 0; d < 4; d++) if (n.links[d]) { d0 = d; break; } v.ai.startOn(n, d0, 0); } catch (e) { /* ignore */ } } if (!keepVehicles && !v.driver && dist2(v.x, v.z, G.player.x, G.player.z) > 70) G.vehicles.removeVehicle(v); }
    for (const f of this.cleanup) { try { f(); } catch (e) { console.error(e); } }
    G.hud.objective(''); G.hud.missionTitle(''); G.hud.setTimer(null); G.hud.clearSubtitle(); if (G.hud.helpT > 0) G.hud.helpT = 0.01;
    G.player.godMode = false; G.player.controlLocked = false; G.police.disabled = false; G.police.lockLevel = null; if (G.mode === 'cutscene') G.mode = 'play';
    if (G.sky) G.sky.locked = false;
  }
}

export class Missions {
  constructor() { this.defs = new Map(); this.active = null; this.ctx = null; this.listeners = []; this.queue = null; this.side = null; }
  define(def) { this.defs.set(def.id, def); return def; }
  on(ev, fn) { const l = { ev, fn }; this.listeners.push(l); return l; }
  off(l) { const i = this.listeners.indexOf(l); if (i >= 0) this.listeners.splice(i, 1); }
  emit(ev, data) { for (const l of this.listeners.slice()) if (l.ev === ev) { try { l.fn(data); } catch (e) { console.error(e); } } }
  get busy() { return !!this.active; }
  async start(id, opts = {}) {
    const def = typeof id === 'string' ? this.defs.get(id) : id; if (!def || this.active) return false;
    this.active = def; const m = this.ctx = new MissionCtx(this, def);
    G.hud.missionTitle(def.kind === 'side' ? def.title : 'MISSION · ' + def.title.toUpperCase());
    if (def.kind !== 'side' && !opts.quiet) G.hud.toast(def.title.toUpperCase(), def.sub || '', '#ffd23d', 3.2);
    if (G.audio && !opts.quiet) G.audio.play('objective', 0.5);
    let result = 'pass', reason = '';
    try { await def.run(m, opts); }
    catch (e) { if (e && e.abort) { result = e.fail ? 'fail' : 'abort'; reason = e.reason; } else { console.error('mission error', e); result = 'abort'; reason = 'error'; } }
    if (this.ctx !== m) return false; // superseded
    const cash = m.rewardCash || 0, rep = m.rewardRep || 0;
    m._dispose(result === 'pass');
    this.active = null; this.ctx = null;
    if (result === 'pass') {
      if (cash) G.economy.earn(cash, null, true); if (rep) G.economy.addRep(rep);
      G.hud.helpT = 0.01; G.hud.toastT = 0.01;
      if (def.kind !== 'side') { G.menus.passed(def.title, { cash, rep, extra: m.extraReward }, m.passNote || def.passNote || ''); }
      else if (!m.quietPass) G.hud.toast(m.passTitle || 'JOB DONE', (cash ? '+$' + cash.toLocaleString() : '') + (rep ? `   +${rep} REP` : ''), '#9fe38a', 4);
      if (def.onPass) def.onPass(m);
      this.emit('passed', def);
      if (def.kind !== 'side' && G.save) setTimeout(() => G.save.save(true), 1500);
    } else if (result === 'fail') {
      this.emit('failed', def);
      if (def.kind === 'side') { G.hud.toast(m.failTitle || 'JOB FAILED', reason, '#ff5a4a', 4); if (G.audio) G.audio.play('fail', 0.4); if (def.onFail) def.onFail(m); }
      else if (!G.player.dead) G.menus.failed(def.title, reason, () => this._retry(def), () => { if (def.onFail) def.onFail(m); });
      else { this.pendingRetry = def; this.failReason = reason; }
    } else if (def.onFail) def.onFail(m);
    return result === 'pass';
  }
  _retry(def) {
    const P = G.player; G.police.clear(); P.health = P.maxHealth;
    G.hud.fade(1, 0.4, () => { if (def.restart) def.restart(); G.hud.fade(0, 0.6); this.start(def.id, { retry: true }); });
  }
  _abort(err) { const m = this.ctx; if (!m || m.dead || m.abortErr) return; m.abortErr = err; const ws = m.watch.slice(); m.watch.length = 0; for (const w of ws) w.rej(err); }
  abort() { if (this.ctx) this._abort(new Abort('abandoned', false)); }
  onPlayerDown(kind) { if (this.ctx) this._abort(new Abort(kind === 'busted' ? 'You were arrested.' : 'You died.', true)); }
  update(dt) { if (this.ctx && !G.paused) this.ctx._update(dt); }
}
void rand; void TAU;
