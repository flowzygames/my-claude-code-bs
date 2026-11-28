// Mission framework: async scripts with objectives, fail conditions, directed cinematics, voiced dialogue and automatic cleanup.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, dist2, lerp, smoothstep, rand, TAU } from '../util.js';
import { groundHeight } from '../world/map.js';

// speaker id -> subtitle colour. Every spoken line in the game names one of these ids.
export const SPEAKERS = {
  VINCENT: '#e8e8e8', ROSA: '#ffd9a0', DANNY: '#9fe38a', SAINT: '#ff5a8a', JAX: '#ff9a3d', ELENA: '#7ad0ff', OKAFOR: '#5a9bff', PETROV: '#b8e06a', LANG: '#d8b46a', DEKE: '#ff6a5a', IZZY: '#c98bff', ALDANE: '#cfd6e0', BRANDT: '#8a9ab8', PRUITT: '#8a9ab8', KESSLER: '#ffb03d',
  THUG: '#ff6a5a', GUARD: '#ff6a5a', KOZAK: '#b8e06a', COP: '#5a9bff', DISPATCH: '#5a9bff', MEDIC: '#d0d0d0', NEWS: '#d0d0d0',
};
// casting notes for the voice recording
export const VOICE_NOTES = {
  VINCENT: 'male, mid-30s, low and unhurried, tired, dry wit; working-class American; never raises his voice, anger makes him quieter',
  ROSA: 'female, 60s, warm but bossy, Latina with a light Spanish accent; scolds out of love, quick and funny',
  DANNY: 'male, 24, bright and quick, nervous energy, educated; guilt under everything he says',
  SAINT: 'male, late 30s, smooth, rich baritone, a charming preacher\'s cadence; big laugh, menace only when he goes quiet',
  JAX: 'male, early 20s, fast-talking motor-mouth, likeable, jokes when scared; voice cracks when he is ashamed',
  ELENA: 'female, early 30s, sharp, ironic, fast newsroom delivery; fearless, a little hoarse',
  OKAFOR: 'female, 40s, measured and weary, dry cop humour, Nigerian-American; steel underneath',
  PETROV: 'male, late 60s, deep gravel, slow Russian accent, amused by everything; speaks in proverbs',
  LANG: 'female, 50s, cool, precise, expensive; corporate politeness with no warmth at all',
  DEKE: 'male, 30s, heavy, resentful, blunt street accent; insecure, quick to shout',
  IZZY: 'female, 20s, flat deadpan monotone, unimpressed by everything, very fast when technical',
  ALDANE: 'male, 60s, booming politician who goes shrill with fear; a coward performing dignity',
  BRANDT: 'male, 50s, clipped, hard, military bearing; contempt in every word',
  PRUITT: 'male, 40s, heavy smoker, bored and greedy; mutters',
  KESSLER: 'male, 20s, cocky street racer, sneering, a little nasal',
  THUG: 'male, 20s-30s, generic Hale gang soldier; aggressive, shouting',
  GUARD: 'male, 30s, private security; clipped, professional',
  KOZAK: 'male, 40s, Petrov dock crew; laconic, thick Russian accent',
  COP: 'male, 30s, patrol officer on a loudhailer; loud, by the book',
  DISPATCH: 'female, 40s, police radio dispatcher; flat, procedural, fast',
  MEDIC: 'female, 30s, emergency room nurse; brisk, calm',
  NEWS: 'male, 40s, television news anchor; polished, neutral',
};
class Abort extends Error { constructor(reason, fail) { super(reason); this.abort = true; this.fail = fail; this.reason = reason; } }
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const LOW_ANIMS = new Set(['sit', 'sitTalk', 'drive', 'kneel', 'tied', 'crouch']);
const baseY = (e) => e.y ?? groundHeight(e.x, e.z);
const readTime = (text) => clamp(1.1 + text.length * 0.06, 1.7, 9);
// where an actor's eyes are (for framing and eye-lines)
export function eyeOf(e, out = {}) {
  const ch = e.ch, h = ch ? ch.look.height : 1, a = ch ? ch.anim : 'idle';
  const k = a === 'dead' || a === 'ragdoll' ? 0.28 : a === 'cower' ? 0.95 : LOW_ANIMS.has(a) ? 1.14 : 1.6;
  out.x = e.x; out.y = baseY(e) + k * h; out.z = e.z; return out;
}
// Does the character rig know this animation? (some arrive with the character upgrade; fall back when they have not)
const _animOk = new Map();
export function hasAnim(name) {
  if (_animOk.has(name)) return _animOk.get(name);
  let ok = false;
  try { const C = G.player.ch.constructor, a = new C(G.player.ch.look), b = new C(G.player.ch.look); a.variant = b.variant = 0; a.phase = b.phase = 0; a.anim = name; b.anim = '__none__'; a.animate(0.016); b.animate(0.016); for (let i = 0; i < a.tgt.length; i++) if (Math.abs(a.tgt[i] - b.tgt[i]) > 1e-4) { ok = true; break; } } catch (e) { ok = false; }
  _animOk.set(name, ok); return ok;
}
export const animOr = (name, fallback) => (hasAnim(name) ? name : fallback);
// one voiced line. Returns the clip length in seconds when a recording exists, else 0.
function speak(who, text, ch, fx) { let d = 0; try { d = (G.voice && G.voice.say(who, text, ch || null, fx ? { fx } : undefined)) || 0; } catch (e) { d = 0; } return d > 0 ? d : 0; }
function hush() { try { if (G.voice && G.voice.stop) G.voice.stop(); } catch (e) { /* optional */ } }
function advancePressed() { const inp = G.input; return inp.hit('action') || inp.hit('skip') || inp.hit('jump') || inp.mouseHit[0] || inp.t.hit.action || inp.pad.hit.jump; }
// short musical punctuation, played through the game's synth
export function sting(kind = 'low') {
  const a = G.audio; if (!a || !a.ready) return;
  try {
    if (a.sting) { a.sting(kind); return; }
    const t = a.ctx.currentTime + 0.03;
    if (kind === 'low') { a.pad(t, [38, 45, 50], 4.5, 0.7, 700); a.bass(t, 26, 3.5, 0.8, 'sawtooth', 220); }
    else if (kind === 'hit') { a.kick(t, 1.2); a.bass(t, 24, 2.4, 1, 'sawtooth', 300); a.pad(t + 0.02, [36, 43], 3.2, 0.6, 520); }
    else if (kind === 'warm') { a.pad(t, [48, 55, 60, 64], 5, 0.55, 1600); a.keys(t + 0.3, [72, 76], 2.5, 0.7); }
    else if (kind === 'sad') { a.pad(t, [45, 52, 57, 60], 6, 0.55, 1100); a.keys(t + 0.5, [69], 3, 0.6); a.keys(t + 1.7, [67], 3, 0.5); a.keys(t + 2.9, [64], 4, 0.5); }
    else if (kind === 'rise') { a.pad(t, [40, 47], 3.5, 0.5, 900); a.pad(t + 1.3, [41, 48, 53], 3.2, 0.7, 1300); a.hat(t + 2.8, 0.8, true); }
    else if (kind === 'title') { a.kick(t, 1.1); a.pad(t, [33, 45, 52, 57], 7, 0.8, 1200); a.bass(t, 21, 5, 0.9, 'sawtooth', 260); a.keys(t + 1.2, [64, 69], 4, 0.6); }
  } catch (e) { /* audio is optional */ }
}

// ------------------------------------------------------------------ camera placement
// A candidate shot of subject S (optionally against O). N is the side of the conversation axis the camera lives on.
function buildShot(type, S, O, N, flip, k) {
  const e = eyeOf(S), o = O && O !== S ? eyeOf(O) : null;
  let ux, uz, d;
  if (o) { ux = o.x - e.x; uz = o.z - e.z; d = Math.hypot(ux, uz) || 1; ux /= d; uz /= d; }
  else { const y = S.ch ? S.ch.yaw : (S.yaw || 0); ux = Math.sin(y); uz = Math.cos(y); d = 2.6; }
  let nx = -uz, nz = ux;
  if (N && nx * N.x + nz * N.z < 0) { nx = -nx; nz = -nz; }
  nx *= flip; nz *= flip;
  const mid = o ? { x: (e.x + o.x) / 2, y: (e.y + o.y) / 2, z: (e.z + o.z) / 2 } : { x: e.x + ux * 1.2, y: e.y, z: e.z + uz * 1.2 };
  let pos, look, fov = 38, to = null, toLook = null;
  switch (o ? type : (type === 'ots' ? 'cu' : type === 'two' ? 'cu' : type)) {
    case 'ecu': { const r = 1.05 * k; pos = { x: e.x + ux * r * 0.86 + nx * r * 0.5, y: e.y - 0.02, z: e.z + uz * r * 0.86 + nz * r * 0.5 }; look = { x: e.x + nx * 0.05, y: e.y - 0.02, z: e.z + nz * 0.05 }; fov = 28; to = { x: pos.x - ux * 0.08, y: pos.y, z: pos.z - uz * 0.08 }; break; }
    case 'ots': { pos = { x: o.x + ux * 1.18 * k + nx * 0.66, y: o.y + 0.2, z: o.z + uz * 1.18 * k + nz * 0.66 }; look = { x: e.x - nx * 0.3, y: e.y - 0.1, z: e.z - nz * 0.3 }; fov = 34; to = { x: pos.x + nx * 0.14, y: pos.y, z: pos.z + nz * 0.14 }; break; }
    case 'two': { const D = Math.max(2.5, d * 1.15 + 1.3) * k; pos = { x: mid.x + nx * D - ux * 0.35, y: mid.y - 0.14, z: mid.z + nz * D - uz * 0.35 }; look = { x: mid.x, y: mid.y - 0.14, z: mid.z }; fov = 40; to = { x: pos.x + ux * 0.4, y: pos.y, z: pos.z + uz * 0.4 }; break; }
    case 'wide': { const D = (d * 1.2 + 4.6) * k; pos = { x: mid.x + nx * D * 0.85 - ux * D * 0.42, y: mid.y + 0.75 * k, z: mid.z + nz * D * 0.85 - uz * D * 0.42 }; look = { x: mid.x, y: mid.y - 0.35, z: mid.z }; fov = 46; to = { x: lerp(pos.x, mid.x, 0.07), y: pos.y - 0.1, z: lerp(pos.z, mid.z, 0.07) }; break; }
    case 'low': { pos = { x: e.x + ux * 1.75 * k + nx * 0.75, y: baseY(S) + 0.6, z: e.z + uz * 1.75 * k + nz * 0.75 }; look = { x: e.x, y: e.y + 0.04, z: e.z }; fov = 36; to = { x: pos.x - nx * 0.2, y: pos.y, z: pos.z - nz * 0.2 }; break; }
    case 'high': { pos = { x: e.x + ux * 2.3 * k + nx * 1.3, y: e.y + 1.7, z: e.z + uz * 2.3 * k + nz * 1.3 }; look = { x: e.x, y: e.y - 0.35, z: e.z }; fov = 40; to = { x: pos.x, y: pos.y + 0.25, z: pos.z }; break; }
    case 'profile': { pos = { x: e.x + nx * 1.75 * k + ux * 0.15, y: e.y - 0.02, z: e.z + nz * 1.75 * k + uz * 0.15 }; look = { x: e.x + ux * 0.2, y: e.y - 0.02, z: e.z + uz * 0.2 }; fov = 34; to = { x: pos.x + ux * 0.2, y: pos.y, z: pos.z + uz * 0.2 }; break; }
    case 'back': { pos = { x: e.x - ux * 1.7 * k + nx * 0.5, y: e.y + 0.28, z: e.z - uz * 1.7 * k + nz * 0.5 }; look = o ? { x: o.x, y: o.y - 0.1, z: o.z } : { x: e.x + ux * 8, y: e.y - 0.2, z: e.z + uz * 8 }; fov = 42; to = { x: pos.x - ux * 0.25, y: pos.y + 0.05, z: pos.z - uz * 0.25 }; break; }
    default: { /* 'cu': three-quarter close-up */ const r = 1.62 * k; pos = { x: e.x + ux * r * 0.86 + nx * r * 0.5, y: e.y - 0.05, z: e.z + uz * r * 0.86 + nz * r * 0.5 }; look = { x: e.x + nx * 0.1, y: e.y - 0.04, z: e.z + nz * 0.1 }; fov = 32; to = { x: pos.x - ux * 0.14, y: pos.y, z: pos.z - uz * 0.14 }; }
  }
  return { pos, look, fov, to, toLook };
}
// is this camera position usable: not in a wall, a body or a car, with a clear view of what it is looking at
function clearCam(pos, look, actors, fg) {
  const c = G.col; if (!c) return true;
  if (pos.y < groundHeight(pos.x, pos.z) + 0.22) return false;
  if (c.pointBlocked(pos.x, pos.z, 0.24, pos.y - 0.2, pos.y + 0.2)) return false;
  if (!c.lineOfSight(pos.x, pos.y, pos.z, look.x, look.y, look.z)) return false;
  for (const a of actors) { if (!a) continue; const dx = a.x - pos.x, dz = a.z - pos.z, m = a === fg ? 0.2 : 0.42; if (dx * dx + dz * dz < m && pos.y < baseY(a) + 2.1) return false; }
  if (G.vehicles) for (const v of G.vehicles.list) { const dx = pos.x - v.x, dz = pos.z - v.z; if (dx * dx + dz * dz > 64) continue; const s = Math.sin(v.yaw), co = Math.cos(v.yaw), lz = dx * s + dz * co, lx = dx * co - dz * s; if (Math.abs(lz) < v.s.L / 2 + 0.35 && Math.abs(lx) < v.s.W / 2 + 0.35 && pos.y < v.y + v.s.H + 0.3) return false; }
  return true;
}

export class MissionCtx {
  constructor(sys, def) {
    this.sys = sys; this.def = def; this.dead = false; this.watch = []; this.fails = []; this.cleanup = []; this.peds = []; this.vehicles = []; this.blips = []; this.markers = []; this.cineOn = false; this.skipTalk = false; this.data = {};
    this.shotAnim = null; this.skipLine = false; this.started = G.time;
    this.st = null; this.pins = new Map(); this.walks = []; this.voiceCh = null; this.noPolice = false; this.god = false;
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
  // the wanted system is off for this mission (cutscenes will not switch it back on)
  policeOff(on = true) { this.noPolice = on; G.police.disabled = on || this.cineOn; }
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

  // ================================================================ cinematics
  async fade(to, dur = 0.5) { this._check(); if (G.hud.fadeV === to && G.hud.fadeTarget === to) return; await new Promise((res) => G.hud.fade(to, dur, res)); this._check(); }
  // enter / leave cutscene mode: letterbox, HUD away, controls locked, player safe
  cine(on) {
    const P = this.P; if (this.cineOn === on) return; this.cineOn = on;
    G.hud.setCinema(on); P.controlLocked = on; G.police.disabled = on || this.noPolice; P.godMode = on || this.god; G.mode = on ? 'cutscene' : 'play';
    if (on) {
      P.vx = P.vz = 0; if (P.vehicle) { P.vehicle.throttle = 0; P.vehicle.brakeIn = 1; }
      this.skipTalk = false; this._chat = null; this.sys.flushChat();
      G.menus.showSkip(true, () => { this.skipTalk = true; this.skipLine = true; hush(); });
    } else {
      this.unstage(); this._clearActing();
      G.cam.endCine(); if (G.cam.snapBehind) G.cam.snapBehind(P.vehicle ? P.vehicle.yaw : P.yaw);
      G.hud.clearSubtitle(); this.shotAnim = null; G.menus.showSkip(false); if (P.vehicle) P.vehicle.brakeIn = 0; hush();
    }
  }
  // Camera shot. Static, or moving to `to` / `toLook` over `dur`. `ent` makes pos/look offsets in that entity's frame
  // (x = its left, y = up, z = its forward) so the shot rides along with it. `sway` is handheld drift.
  shot(pos, look, o = {}) {
    const fov = o.fov || 42;
    this.shotAnim = { p0: new THREE.Vector3(pos.x, pos.y, pos.z), l0: new THREE.Vector3(look.x, look.y, look.z), p1: o.to ? new THREE.Vector3(o.to.x, o.to.y, o.to.z) : null, l1: o.toLook ? new THREE.Vector3(o.toLook.x, o.toLook.y, o.toLook.z) : null, t: 0, dur: o.dur || 4, fov, fov1: o.fov1 || fov, ease: o.ease !== false, sway: o.sway ?? 0.35, roll: o.roll || 0, ent: o.ent || null, lookEnt: o.lookEnt || null, lookH: o.lookH ?? 1.0, key: o.key || 0 };
    this._applyShot(0);
  }
  _applyShot(dt) {
    const s = this.shotAnim; if (!s) return;
    s.t = Math.min(1, s.t + dt / s.dur); const k = s.ease ? smoothstep(0, 1, s.t) : s.t;
    _a.copy(s.p0); if (s.p1) _a.lerp(s.p1, k); _b.copy(s.l0); if (s.l1) _b.lerp(s.l1, k);
    if (s.ent) { const e = s.ent, sn = Math.sin(e.yaw), cs = Math.cos(e.yaw), ey = baseY(e); const px = e.x + sn * _a.z + cs * _a.x, pz = e.z + cs * _a.z - sn * _a.x; _a.set(px, ey + _a.y, pz); const lx = e.x + sn * _b.z + cs * _b.x, lz = e.z + cs * _b.z - sn * _b.x; _b.set(lx, ey + _b.y, lz); }
    if (s.lookEnt) { const e = s.lookEnt; _b.set(e.x, baseY(e) + s.lookH, e.z); }
    const gh = groundHeight(_a.x, _a.z) + 0.2; if (_a.y < gh) _a.y = gh;
    G.cam.setCine(_a, _b, lerp(s.fov, s.fov1, k), s.roll, s.sway, s.key);
  }
  // framed shot of an actor: type = cu | ecu | ots | two | wide | low | high | profile | back
  frame(type, S, O = null, o = {}) {
    const st = this.st, list = st ? st.list : [S, O];
    let best = null, ok = false;
    for (const k of [1, 0.8, 1.3, 0.62]) { for (const flip of [1, -1]) { const sh = buildShot(type, S, O, st ? st.N : null, flip * (o.side || 1), k * (o.dist || 1)); if (clearCam(sh.pos, sh.look, list, type === 'ots' ? O : null)) { best = sh; ok = true; break; } best = best || sh; } if (ok) break; }
    if (!ok && type !== 'high') { const sh = buildShot('high', S, O, st ? st.N : null, 1, 0.8); if (clearCam(sh.pos, sh.look, list, null)) best = sh; }
    const e = eyeOf(S);
    this.shot(best.pos, best.look, { fov: o.fov || best.fov, fov1: o.fov1, to: o.still || o.track ? null : best.to, dur: o.dur || 8, sway: o.sway ?? 0.5, lookEnt: o.track ? S : null, lookH: e.y - baseY(S) - 0.05, key: o.key ?? this._keyLight(type) });
    return best;
  }
  // how much key light a framed shot wants: more at night and in dim rooms, a touch by day to lift faces
  _keyLight(type) { if (type === 'wide' || type === 'high') return 0; const sky = G.sky, dark = sky ? Math.max(sky.lampsOn || 0, sky.interior ? 0.55 : 0) : 0; return (type === 'two' ? 5 : 3.2) * (0.18 + 0.82 * dark); }
  // circle a point: crane / orbit / establishing moves
  orbit(c, o = {}) {
    const r = o.r || 8, a0 = o.a0 ?? 0, a1 = o.a1 ?? a0 + 0.5, h0 = o.h ?? 2.5, h1 = o.h1 ?? h0, ly = o.lookY ?? 1.4, r1 = o.r1 ?? r, cy = c.y ?? groundHeight(c.x, c.z);
    const p = (a, rr, h) => ({ x: c.x + Math.sin(a) * rr, y: cy + h, z: c.z + Math.cos(a) * rr });
    this.shot(p(a0, r, h0), { x: c.x, y: cy + ly, z: c.z }, { to: p(a1, r1, h1), toLook: o.lookY1 != null ? { x: c.x, y: cy + o.lookY1, z: c.z } : null, dur: o.dur || 6, fov: o.fov || 40, fov1: o.fov1, ease: o.ease ?? false, sway: o.sway ?? 0.25 });
  }

  // ---- staging
  // register the actors of a scene: fixes the camera side (180-degree rule) and their eye-lines
  stage(actors, o = {}) {
    const names = Object.keys(actors), list = names.map((n) => actors[n]).filter(Boolean);
    const A = list[0], B = list[1] || list[0];
    let ux = B.x - A.x, uz = B.z - A.z; const d = Math.hypot(ux, uz) || 1; ux /= d; uz /= d; const s = o.side || 1;
    this.unstage();
    this.st = { actors, names, list, N: { x: -uz * s, z: ux * s }, last: null, prev: null, n: 0, same: 0, shotI: 0, o };
    if (o.face !== false) for (const a of list) { if (this.pins.has(a)) continue; const t = list.find((b) => b !== a); if (!t) continue; if (a === this.P) { a.yaw = Math.atan2(t.x - a.x, t.z - a.z); if (a.ch) a.ch.yaw = a.yaw; } else if (a.ch) { a.yaw = Math.atan2(t.x - a.x, t.z - a.z); a.ch.yaw = a.yaw; a.faceTarget = t; } }
    return this.st;
  }
  unstage() {
    const st = this.st; if (!st) return;
    for (const a of st.list) { if (!a || !a.ch) continue; a.ch.gest = ''; a.ch.lookAt = null; a.lookTo = null; if (a !== this.P) a.faceTarget = null; if (a._talkBase) { a._talkBase = false; this.pose(a, 'idle'); } }
    this.st = null;
  }
  _clearActing() {
    const P = this.P; P.autoMove = null; P.idleAnim = null; this.walks.length = 0;
    for (const e of this.pins.keys()) { if (e.ch) { e.ch.gest = ''; e.ch.lookAt = null; } }
    this.pins.clear(); if (P.ch) { P.ch.gest = ''; P.ch.lookAt = null; P.ch.expr = 'neutral'; }
    for (const p of this.peds) if (p.ch && !p.removed) { p.ch.gest = ''; p.ch.lookAt = null; }
  }
  // base animation of an actor (player or ped)
  pose(ent, anim) {
    if (ent === this.P) { ent.idleAnim = anim === 'idle' ? null : anim; if (ent.ch) ent.ch.anim = anim; return; }
    ent.idleAnim = anim; if (ent.state !== 'stand' && ent.state !== 'scripted') ent.setState('stand'); if (ent.ch) ent.ch.anim = anim;
    const pin = this.pins.get(ent); if (pin) pin.anim = anim;
  }
  act(ent, o = {}) { const c = ent.ch; if (!c) return; if (o.gest !== undefined) c.gest = o.gest; if (o.expr !== undefined) c.expr = o.expr; if (o.look !== undefined) ent.lookTo = o.look; if (o.anim) this.pose(ent, o.anim); }
  // put an actor exactly here (snap)
  put(ent, x, z, yaw = null, y = null) {
    ent.x = x; ent.z = z; ent.y = y ?? groundHeight(x, z); ent.vx = ent.vz = 0; if (yaw != null) ent.yaw = yaw;
    if (ent === this.P) { if (ent._sync) ent._sync(); } else { if (ent.state === 'goto' || ent.state === 'follow' || ent.state === 'walk') ent.setState('stand'); if (ent._syncCh) ent._syncCh(); }
  }
  // hold an actor on a mark in a pose (seats, beds, car bonnets): immune to collision shoving until unpinned
  seat(ent, x, z, yaw, o = {}) {
    const anim = o.anim || 'sit', y = o.y ?? groundHeight(x, z);
    this.pins.set(ent, { x, z, y, yaw, anim }); this.put(ent, x, z, yaw, y);
    if (ent === this.P) ent.idleAnim = anim; else { ent.setState('scripted'); ent.idleAnim = anim; ent.faceTarget = null; }
    if (ent.ch) ent.ch.anim = anim;
  }
  unpin(ent, anim = 'idle') { if (!this.pins.delete(ent)) return; if (ent === this.P) ent.idleAnim = anim === 'idle' ? null : anim; else { ent.setState('stand'); ent.idleAnim = anim; } }
  // walk (or run) an actor to a mark. Resolves on arrival; snaps there if the scene is skipped or the path is blocked.
  walk(ent, x, z, o = {}) {
    const tol = o.tol ?? 0.3, run = !!o.run, P = this.P;
    const finish = (snap) => {
      const i = this.walks.findIndex((w) => w.ent === ent); if (i >= 0) this.walks.splice(i, 1);
      if (ent === P) P.autoMove = null;
      if (snap) this.put(ent, x, z); else if (ent !== P && ent.state === 'goto') ent.setState('stand');
      if (o.yaw != null) { ent.yaw = o.yaw; if (ent.ch) ent.ch.yaw = o.yaw; }
      if (o.anim) this.pose(ent, o.anim);
      if (o.then) o.then();
    };
    this.unpin(ent);
    if (this.skipTalk) { finish(true); return Promise.resolve(); }
    if (ent === P) { P.idleAnim = null; this.walks.push({ ent, x, z, mag: run ? 1 : 0.5 }); }
    else { ent.faceTarget = null; ent.idleAnim = 'idle'; ent.goTo(x, z, run, null, tol); }
    let t = o.timeout ?? (Math.hypot(ent.x - x, ent.z - z) / (run ? 3.6 : 1.15) + 1.5);
    const p = this.until(() => { t -= G.dt; return Math.hypot(ent.x - x, ent.z - z) < tol + 0.12 || t <= 0 || this.skipTalk || (ent !== P && ent.state !== 'goto'); })
      .then(() => finish(this.skipTalk || Math.hypot(ent.x - x, ent.z - z) > tol + 0.5));
    return p.catch(() => {}); // await it to block on the move, or let it run
  }

  // ---- speech
  // One blocking line of dialogue with subtitle and voice. Resolves when the line ends or is skipped.
  async say(who, text, o = {}) {
    this._check(); if (this.skipTalk) return;
    this.sys.flushChat();
    const d = speak(who, text, o.ch, o.fx);
    const dur = d > 0 ? d + 0.25 : (o.dur || readTime(text));
    G.hud.subtitle(who, text, SPEAKERS[who] || '#ffd23d', dur + 0.4);
    if (!(d > 0) && G.audio) G.audio.play('tick', 0.07);
    this.voiceCh = o.ch || null;
    let t = dur, armed = 0; this.skipLine = false; this.tap = false;
    await this.until(() => { t -= G.dt; armed += G.dt; if (armed > 0.3 && (advancePressed() || this.tap)) this.skipLine = true; this.tap = false; return t <= 0 || this.skipLine || this.skipTalk; });
    if (this.skipLine || this.skipTalk) hush();
    if (this.voiceCh && !G.voice) this.voiceCh.talk = 0;
    this.voiceCh = null;
  }
  line(who, text, o = {}) { return this.say(who, text, o); }
  // A directed line inside a staged scene. dir: { shot, to, gest, expr, anim, fx, fov, side, dist, do, after, pause }
  //   shot: cu | ecu | ots | two | wide | low | high | profile | back | react (the listener) | hold | function
  async d(who, text, dir = {}) {
    this._check();
    if (dir.do) dir.do();
    if (this.skipTalk) { if (dir.after) dir.after(); return; }
    const st = this.st, S = st ? st.actors[who] : null;
    let O = null;
    if (st && S) O = (dir.to && st.actors[dir.to]) || (st.last && st.last !== S ? st.last : null) || (st.prev && st.prev !== S ? st.prev : null) || st.list.find((a) => a !== S) || null;
    if (S && S.ch) {
      S.ch.gest = dir.gest ?? 'talk'; if (dir.expr) S.ch.expr = dir.expr;
      if (dir.anim) this.pose(S, dir.anim);
      else if (S !== this.P && !this.pins.has(S) && (!S.idleAnim || S.idleAnim === 'idle')) { S._talkBase = true; S.idleAnim = 'talk'; }
    }
    if (st) for (const a of st.list) { if (!a.ch) continue; if (a !== S) { if (a.ch.gest === 'talk') a.ch.gest = ''; if (a._talkBase) { a._talkBase = false; a.idleAnim = 'idle'; } if (S) { a.lookTo = S; if (a !== this.P && !this.pins.has(a) && st.o.face !== false && !dir.noTurn) a.faceTarget = S; } } else if (O) { a.lookTo = O; if (a !== this.P && !this.pins.has(a) && st.o.face !== false && !dir.noTurn) a.faceTarget = O; } }
    const type = dir.shot || this._autoShot(S);
    if (typeof type === 'function') type();
    else if (type !== 'hold' && S) { if (type === 'react' && O) this.frame('cu', O, S, dir); else this.frame(type === 'react' ? 'cu' : type, S, O, dir); }
    if (dir.pause) await this.wait(dir.pause);
    await this.say(who, text, { ch: S && S.ch, fx: dir.fx, dur: dir.dur });
    if (S && S.ch) S.ch.gest = '';
    if (st && S) { if (st.last !== S) st.prev = st.last; st.last = S; } if (st) st.n++;
    if (dir.after) dir.after();
  }
  _autoShot(S) {
    const st = this.st; if (!st || !S) return 'hold';
    if (st.n === 0 && !st.o.noMaster) return st.list.length > 2 ? 'wide' : 'two';
    if (st.last === S) { st.same++; return st.same % 2 ? 'cu' : 'hold'; }
    st.same = 0; return ['ots', 'cu', 'ots', 'cu', 'two', 'cu', 'ots', 'profile'][st.shotI++ % 8];
  }
  // A whole conversation. actors: {NAME: entity}; lines: [[NAME, 'text', dir?], ...]
  async talk(actors, lines, o = {}) {
    this.stage(actors, o);
    for (const L of lines) { if (this.skipTalk) { if (L[2] && L[2].do) L[2].do(); if (L[2] && L[2].after) L[2].after(); continue; } await this.d(L[0], L[1], L[2] || {}); }
    if (!o.keep) this.unstage();
    G.hud.clearSubtitle();
  }
  // Non-blocking subtitles during play: in-car banter, radio chatter, shouted lines. lines: [[NAME, 'text', {fx}], ...]
  banter(lines, o = {}) { return this.sys.chat(lines, o); }
  radio(who, text, fx = 'radio') { return this.sys.chat([[who, text, { fx }]]); }
  // Background direction during play. steps: seconds to wait, [[NAME,'text'],...] banter, 'help text', or a function.
  // Stops by itself when a cutscene starts or the mission ends.
  chatter(steps) {
    const tok = this._chat = {};
    (async () => { for (const s of steps) { if (this._chat !== tok || this.dead) return; if (typeof s === 'number') await this.wait(s); else if (typeof s === 'string') this.help(s, 9); else if (typeof s === 'function') s(); else await this.banter(s); } })().catch(() => {});
  }
  stopChatter() { this._chat = null; this.sys.flushChat(); }
  // a phone call during play: ring, caller chip, the other end filtered
  phone(name, lines) { return this.sys.call(name, lines); }
  choice(prompt, options) { this._check(); hush(); return G.hud.choose(prompt, options); }
  // put the player somewhere for a scene
  place(x, z, yaw) { this.P.teleport(x, z, yaw); }
  reward(cash, rep) { this.rewardCash = (this.rewardCash || 0) + cash; this.rewardRep = (this.rewardRep || 0) + rep; }

  _update(dt) {
    this._applyShot(dt);
    // scripted player movement
    if (this.walks.length) { const P = this.P; let mv = null; for (const w of this.walks) if (w.ent === P) { const dx = w.x - P.x, dz = w.z - P.z, d = Math.hypot(dx, dz) || 1; mv = { x: dx / d * w.mag, z: dz / d * w.mag }; } P.autoMove = mv; }
    for (const f of this.fails) { if (f.pred()) { this.sys._abort(new Abort(f.reason, true)); return; } }
    for (let i = this.watch.length - 1; i >= 0; i--) { const w = this.watch[i]; let ok = false; try { ok = w.pred(); } catch (e) { console.error(e); ok = true; } if (ok) { this.watch.splice(i, 1); w.res(); } else if (w.t != null) { w.t -= dt; if (w.t <= 0) { this.watch.splice(i, 1); w.res('timeout'); } } }
  }
  // after characters have moved this frame: hold seated actors on their marks, keep eye-lines on target
  _late() {
    for (const [e, p] of this.pins) { if (e.removed) continue; e.x = p.x; e.z = p.z; e.y = p.y; e.yaw = p.yaw; e.vx = e.vz = 0; const c = e.ch; if (c) { c.x = p.x; c.y = p.y; c.z = p.z; c.yaw = p.yaw; if (p.anim) c.anim = p.anim; } }
    const st = this.st;
    if (st) for (const a of st.list) { const c = a && a.ch; if (!c) continue; const t = a.lookTo; c.lookAt = t ? eyeOf(t, c._lk || (c._lk = {})) : null; }
    if (this.voiceCh && !G.voice) this.voiceCh.talk = 0.4 + 0.4 * Math.sin(G.time * 19) * Math.sin(G.time * 5.3);
    if (this.cineOn && !this.armed && this.P.ch && !this.P.inVehicle) this.P.ch.weapon = 'none'; // hands empty in scenes unless the script says otherwise
  }
  _dispose(keepVehicles = false) {
    this.dead = true;
    for (const w of this.watch) w.rej(new Abort('aborted', false)); this.watch.length = 0; this.fails.length = 0;
    if (this.cineOn) this.cine(false); else { this.unstage(); this._clearActing(); }
    this.sys.flushChat();
    for (const b of this.blips) G.markers.removeBlip(b); for (const m of this.markers) G.markers.remove(m);
    for (const p of this.peds) { if (p.removed) continue; p.persist = false; p.hostile = false; p.followPlayer = false; if (p.dead) continue; if (p.vehicle) { if (p.vehicle === G.player.vehicle) p.leaveVehicle(); else continue; } if (p.state === 'follow' || p.state === 'stand' || p.state === 'scripted' || p.state === 'attack' || p.state === 'goto') { if (dist2(p.x, p.z, G.player.x, G.player.z) > 60 || p.role === 'story' || p.keep === false) G.peds.remove(p); else { p.target = null; p.block = null; p.role = p.role === 'story' ? 'civ' : p.role; p.setState('walk'); p.showWeapon(false); } } }
    for (const v of this.vehicles) { if (v.removed) continue; v.mission = false; v.locked = false; v.invincible = false; if (v === G.player.vehicle || v === G.vehicles.playerCar) { v.owner = 'player'; continue; } v.persist = false; if (v.ai) { v.ai.mode = 'cruise'; v.ai.maxSpeed = null; v.ai.wps.length = 0; try { const n = G.map.nearestNode(v.x, v.z); let d0 = 0; for (let d = 0; d < 4; d++) if (n.links[d]) { d0 = d; break; } v.ai.startOn(n, d0, 0); } catch (e) { /* ignore */ } } if (!keepVehicles && !v.driver && dist2(v.x, v.z, G.player.x, G.player.z) > 70) G.vehicles.removeVehicle(v); }
    for (const f of this.cleanup) { try { f(); } catch (e) { console.error(e); } }
    G.hud.objective(''); G.hud.missionTitle(''); G.hud.setTimer(null); G.hud.clearSubtitle(); if (G.hud.helpT > 0) G.hud.helpT = 0.01;
    G.player.godMode = false; G.player.controlLocked = false; G.police.disabled = false; G.police.lockLevel = null; if (G.mode === 'cutscene') G.mode = 'play';
    if (G.sky) G.sky.locked = false;
  }
}

export class Missions {
  constructor() { this.defs = new Map(); this.active = null; this.ctx = null; this.listeners = []; this.queue = null; this.side = null; this.chatQ = []; this.chatCur = null; this.chatGap = 0; this.ambient = null; }
  define(def) { this.defs.set(def.id, def); return def; }
  on(ev, fn) { const l = { ev, fn }; this.listeners.push(l); return l; }
  off(l) { const i = this.listeners.indexOf(l); if (i >= 0) this.listeners.splice(i, 1); }
  emit(ev, data) { for (const l of this.listeners.slice()) if (l.ev === ev) { try { l.fn(data); } catch (e) { console.error(e); } } }
  get busy() { return !!this.active; }
  async start(id, opts = {}) {
    const def = typeof id === 'string' ? this.defs.get(id) : id; if (!def || this.active) return false;
    this.active = def; const m = this.ctx = new MissionCtx(this, def);
    this.flushChat();
    try { if (G.voice && G.voice.preload) G.voice.preload(def.id); } catch (e) { /* optional */ }
    G.hud.missionTitle(def.kind === 'side' ? def.title : 'MISSION · ' + def.title.toUpperCase());
    if (def.kind !== 'side' && !opts.quiet) { if (G.menus.missionCard) G.menus.missionCard(def.title, def.sub || '', def.act || ''); else G.hud.toast(def.title.toUpperCase(), def.sub || '', '#ffd23d', 3.2); }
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
      if (def.kind === 'side' && !def.story) { G.hud.toast(m.failTitle || 'JOB FAILED', reason, '#ff5a4a', 4); if (G.audio) G.audio.play('fail', 0.4); if (def.onFail) def.onFail(m); }
      else if (!G.player.dead) G.menus.failed(def.title || 'Prologue', reason, () => this._retry(def), () => { if (def.onFail) def.onFail(m); });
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

  // ---- non-blocking speech: banter, radio and phone calls share one queue so lines never talk over each other
  chat(lines, o = {}) {
    return new Promise((res) => {
      const n = lines.length; if (!n) { res(); return; }
      lines.forEach((L, i) => this.chatQ.push(typeof L === 'number' ? { gap: L, call: o.call || null, res: i === n - 1 ? res : null, end: i === n - 1 ? o.onEnd : null } : { who: L[0], text: L[1], fx: (L[2] && L[2].fx) || o.fx || null, call: o.call || null, res: i === n - 1 ? res : null, end: i === n - 1 ? o.onEnd : null })); // a number in the list is a silence, in seconds
    });
  }
  // a phone call: two rings, a caller chip, then the lines (the far end is filtered)
  call(name, lines, o = {}) {
    const L = lines.map((l) => [l[0], l[1], { fx: l[0] === 'VINCENT' ? null : 'phone' }]);
    this.chatQ.push({ ring: name });
    return this.chat(L, { call: name, onEnd: o.onEnd });
  }
  get talking() { return !!this.chatCur || this.chatQ.length > 0; }
  flushChat() {
    const had = !!this.chatCur;
    for (const c of this.chatQ) { if (c.res) c.res(); if (c.end) c.end(true); } this.chatQ.length = 0;
    if (this.chatCur) { if (this.chatCur.res) this.chatCur.res(); if (this.chatCur.end) this.chatCur.end(true); this.chatCur = null; }
    if (had) { hush(); if (G.hud) G.hud.clearSubtitle(); }
    if (G.hud && G.hud.setCall) G.hud.setCall(null);
  }
  _chatUpdate(dt) {
    if (G.paused) return;
    const c = this.chatCur;
    if (c) { c.t -= dt; if (c.t <= 0) { this.chatCur = null; this.chatGap = c.ring ? 0 : 0.28; if (c.res) c.res(); if (c.end) c.end(false); if (!this.chatQ.length || !this.chatQ[0].call) { if (G.hud.setCall) G.hud.setCall(null); } } return; }
    if (this.chatGap > 0) { this.chatGap -= dt; return; }
    if (!this.chatQ.length || (G.mode !== 'play' && G.mode !== 'cutscene')) return;
    if (this.ctx && this.ctx.cineOn) return;
    const n = this.chatCur = this.chatQ.shift();
    if (n.gap) { n.t = n.gap; return; }
    if (n.ring) { n.t = 1.9; if (G.audio) { G.audio.play('phone', 0.7); setTimeout(() => { if (this.chatCur === n && G.audio) G.audio.play('phone', 0.7); }, 900); } if (G.hud.setCall) G.hud.setCall(n.ring, true); return; }
    if (n.call && G.hud.setCall) G.hud.setCall(n.call, false);
    const d = speak(n.who, n.text, null, n.fx);
    n.t = d > 0 ? d + 0.2 : readTime(n.text);
    G.hud.subtitle(n.who, n.text, SPEAKERS[n.who] || '#ffd23d', n.t + 0.35);
  }
  update(dt) {
    if (this.ctx && !G.paused) this.ctx._update(dt);
    this._chatUpdate(G.dt);
    if (this.ambient && !G.paused) this.ambient(dt);
  }
}
void rand; void TAU;
