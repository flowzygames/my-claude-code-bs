// Save / load. Six slots in localStorage (with an in-memory fallback when storage is blocked): the AUTOSAVE, which
// lives under the original single save's key so a save from before slots simply is the autosave, and five manual
// slots. A save holds the story, money, weapons, garage and shops as before, and now also where the player stands,
// the car they are in, the weather and the time played. A slot can be turned into a text code (and back) to carry a
// save between browsers: see exportCode / importCode. The screens are in ui/saveui.js.
import { G } from '../g.js';
import { POI, groundHeight, districtAt } from '../world/map.js';
import { VT } from '../entities/vehicleTypes.js';

const KEY = 'soc_save_v1', SKEY = 'soc_settings_v1';
export const SLOTS = ['auto', 1, 2, 3, 4, 5];
export const MANUAL = SLOTS.filter((s) => s !== 'auto');
const AUTO_EVERY = 180; // seconds of free roam between autosaves
const keyOf = (slot) => (slot === 'auto' ? KEY : 'soc_slot_' + slot);
const mem = {};
const store = {
  failed: false, // a write the browser refused (private window, storage blocked or full): the save lives in this tab only
  get(k) { try { const v = localStorage.getItem(k); if (v != null) return v; } catch (e) { /* blocked */ } return mem[k] ?? null; },
  set(k, v) { mem[k] = v; try { localStorage.setItem(k, v); } catch (e) { this.failed = true; } },
  del(k) { delete mem[k]; try { localStorage.removeItem(k); } catch (e) { /* blocked */ } },
};
let persistent = null;
// can this browser keep a save after the tab closes?
export function storagePersistent() {
  if (store.failed) return false;
  if (persistent === null) { try { const k = 'soc_probe'; localStorage.setItem(k, '1'); persistent = localStorage.getItem(k) === '1'; localStorage.removeItem(k); } catch (e) { persistent = false; } }
  return persistent;
}
export function loadSettingsEarly() { try { const s = JSON.parse(store.get(SKEY) || 'null'); if (s) Object.assign(G.settings, s); } catch (e) { /* ignore */ } }
const clone = (o) => (o == null ? null : JSON.parse(JSON.stringify(o)));
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
// a save is usable when it has the parts load() reads without a fallback
function valid(d) { return !!(d && typeof d === 'object' && d.player && typeof d.player === 'object' && d.combat && d.combat.inv && d.eco && Array.isArray(d.eco.owned) && d.story && Array.isArray(d.story.done) && d.act); }

// ---------------------------------------------------------------- save codes
// SOC2<z|j>.<payload>.<check>: the save as JSON, deflated where the browser can (z) or plain (j), in URL-safe base64,
// with a checksum so a code that lost a character is refused instead of half-loaded.
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = (s) => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const check = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
async function pump(stream, u8) { const w = stream.writable.getWriter(); w.write(u8); w.close(); return new Uint8Array(await new Response(stream.readable).arrayBuffer()); }
export async function encodeSave(d) {
  const raw = new TextEncoder().encode(JSON.stringify(d)); let kind = 'j', body = raw;
  try { if (typeof CompressionStream === 'function') { body = await pump(new CompressionStream('deflate-raw'), raw); kind = 'z'; } } catch (e) { kind = 'j'; body = raw; }
  const p = b64(body); return `SOC2${kind}.${p}.${check(p)}`;
}
export async function decodeSave(code) {
  const m = /^SOC2([zj])\.([A-Za-z0-9_-]+)\.([a-z0-9]+)$/.exec(String(code || '').replace(/\s+/g, ''));
  if (!m) throw new Error('That is not a save code. A code starts with SOC2 and is one long line of letters and numbers.');
  if (check(m[2]) !== m[3]) throw new Error('This code is incomplete or was changed on the way. Copy the whole code again from the game it came from.');
  let d = null;
  try {
    let u8 = unb64(m[2]);
    if (m[1] === 'z') { if (typeof DecompressionStream !== 'function') throw new Error('old browser'); u8 = await pump(new DecompressionStream('deflate-raw'), u8); }
    d = JSON.parse(new TextDecoder().decode(u8));
  } catch (e) { throw new Error(e && e.message === 'old browser' ? 'This browser is too old to read this save code.' : 'This code could not be read. Copy it again from the game it came from.'); }
  if (!valid(d)) throw new Error('This code does not hold a State of Corruption save.');
  return d;
}

export class Save {
  constructor() {
    this.lastSafe = 'safe1'; this.playT = 0; this.autoT = AUTO_EVERY; this.soon = 0; this.out = null; this._outT = 0; this.onAuto = null;
    // closing the lid or the tab: keep what was done since the last autosave, when it is safe to
    try { document.addEventListener('visibilitychange', () => { if (document.hidden && this.canAuto()) this.save(true); }); } catch (e) { /* no document */ }
    // closing the tab in the middle of a job loses the job's progress: the browser asks first (not under the test harness)
    try { window.addEventListener('beforeunload', (e) => { if (!window.__TESTMODE && G.missions && G.missions.active && (G.mode === 'play' || G.mode === 'cutscene')) { e.preventDefault(); e.returnValue = ''; } }); } catch (e) { /* no window */ }
  }
  saveSettings() { store.set(SKEY, JSON.stringify(G.settings)); }

  // ---------------------------------------------------------------- slots
  // the stored save in a slot: null when empty, { bad: true } when it cannot be read
  read(slot) {
    const raw = store.get(keyOf(slot)); if (!raw || raw === 'null') return null;
    let d = null; try { d = JSON.parse(raw); } catch (e) { d = null; }
    return valid(d) ? d : { bad: true };
  }
  // what a slot holds, for the menus: null when empty
  info(slot) {
    const d = this.read(slot); if (!d) return null;
    if (d.bad) return { slot, bad: true, when: 0 };
    return { slot, title: String(d.title || 'Nobody'), pct: num(d.pct), money: num(d.player.money), when: num(d.when), playT: num(d.playT, -1), day: d.sky ? num(d.sky.day, 1) : 1, clock: d.clock || '', district: (d.pos && d.pos.d) || '', car: (d.veh && VT[d.veh.type] && VT[d.veh.type].name) || '' };
  }
  list() { return SLOTS.map((s) => ({ slot: s, info: this.info(s) })); }
  newest() { let best = null, bw = -1; for (const s of SLOTS) { const i = this.info(s); if (i && !i.bad && i.when > bw) { bw = i.when; best = s; } } return best; }
  firstFree() { return MANUAL.find((s) => !this.read(s)) ?? null; }
  exists() { return this.newest() != null; }
  summary(slot = this.newest()) { const i = slot == null ? null : this.info(slot); return i && !i.bad ? `${i.title} · ${i.pct}% · $${Math.round(i.money).toLocaleString('en-US')}` : ''; }
  remove(slot) { store.del(keyOf(slot)); }
  persistent() { return storagePersistent(); }

  resetState() {
    const P = G.player, E = G.economy, A = G.activities, C = G.combat;
    P.money = 0; P.health = P.maxHealth = 100; P.armor = 0; P.outfits = ['default']; P.setOutfit('default'); P.statDist = 0;
    C.inv = { fists: { have: true, clip: 0, ammo: 0 } }; C.cur = 'fists'; C.stats = { shots: 0, hits: 0, kills: 0, headshots: 0 };
    E.rep = 0; E.stat = { earned: 0, spent: 0 }; E.owned = new Set(); E.garage = []; E.flags = {}; E.exported = []; if (G.garage) G.garage.deserialize(null);
    A.ledger = new Set(); A.stunts = new Set(); A.contractI = 0; A.raceWon = new Set(); A.stat = { jobs: 0, fares: 0, races: 0, contracts: 0, encounters: 0 };
    G.police.stat = { evaded: 0, busts: 0, maxStars: 0 }; G.sky.dayCount = 1; G.hud.shownMoney = 0; G.hud.setWaypoint(null);
    for (const p of G.pickups.list.slice()) G.pickups.remove(p);
    A.placeLedgers(); this.lastSafe = 'safe1'; this.playT = 0; this.out = null; this.autoT = AUTO_EVERY; this.soon = 0;
    if (G.shops) G.shops.reset();
    if (G.taxi) G.taxi.reset();
    if (G.events) G.events.reset(); // world events stand down, their stats reset (events.js)
  }

  // ---------------------------------------------------------------- when a save can be made
  _inside() { const P = G.player; return !!(P.interior || (G.inworld && G.inworld.inside)); }
  _street(P) { return P.state === 'foot' && P.onGround !== false && Math.abs(P.y - groundHeight(P.x, P.z)) < 0.7; }
  // why the player cannot save by hand right now ('' when they can)
  blocked() {
    const P = G.player;
    if (G.mode !== 'play') return 'You can only save while playing.';
    if (G.missions && G.missions.active) return 'Not during a job. Your autosave from before this job is safe; finish or walk away from the job to save.';
    if (G.police && G.police.level > 0) return 'Lose the police first.';
    if (P.riding) return 'Finish your cab ride first.';
    if (P.dead || P.state === 'busted' || P.state === 'dead') return 'Not right now.';
    return '';
  }
  // free roam, nothing at stake: the moments an autosave may be written
  canAuto() {
    const P = G.player; if (!P || this.blocked() || G.paused || P.controlLocked) return false;
    if (G.menus && G.menus.open) return false;
    if (G.hud && G.hud.fadeV > 0.3) return false;
    return P.state === 'foot' || P.state === 'vehicle';
  }
  // where a load should put the player: here if this is a street, else the last place they stood on one
  _where() {
    const P = G.player, v = P.vehicle, inside = this._inside();
    if (v && !inside && !P.riding) return { x: v.x, z: v.z, yaw: v.yaw };
    if (!inside && this._street(P)) return { x: P.x, z: P.z, yaw: P.yaw };
    return this.out ? { ...this.out } : null;
  }
  // every frame (from the menus' update): play time, the last street position, and the autosave clock
  tick(dt) {
    const P = G.player; if (G.mode !== 'play' || G.paused || !P || P.dead) return;
    this.playT += dt;
    this._outT -= dt;
    if (this._outT <= 0) { this._outT = 0.5; if (!this._inside()) { const v = P.vehicle; if (v && !P.riding) this.out = { x: v.x, z: v.z, yaw: v.yaw }; else if (!v && this._street(P)) this.out = { x: P.x, z: P.z, yaw: P.yaw }; } }
    if (this.soon > 0) { this.soon -= dt; if (this.soon <= 0) this.autoT = 0; }
    this.autoT -= dt;
    if (this.autoT <= 0) { if (this.canAuto()) this.save(true); else this.autoT = 4; }
  }
  // the pause menu's Main menu button: the game is paused and its menu is open, which canAuto() refuses by design
  canAutoQuit() { const P = G.player; return !!P && !this.blocked() && !P.controlLocked && (P.state === 'foot' || P.state === 'vehicle'); }
  // ask for an autosave in a few seconds (after buying something)
  touch(inSeconds = 6) { this.soon = this.soon > 0 ? Math.min(this.soon, inSeconds) : inSeconds; }

  // ---------------------------------------------------------------- write
  snapshot() {
    const P = G.player, E = G.economy, A = G.activities, S = G.story, C = G.combat;
    // remember the nearest owned safehouse
    let best = this.lastSafe, bd = Infinity; const px = P.interior ? P.interior.exitX : P.x, pz = P.interior ? P.interior.exitZ : P.z;
    for (const id of ['safe1', 'safe2', 'safe3', 'safe4']) { if (!E.owns(id)) continue; const p = POI[id], d = (p.front.x - px) ** 2 + (p.front.z - pz) ** 2; if (d < bd) { bd = d; best = id; } }
    this.lastSafe = best;
    const pos = this._where(), v = P.vehicle && !P.riding && !this._inside() ? P.vehicle : null;
    if (pos) { const di = districtAt(pos.x, pos.z); pos.d = di ? di.name : ''; }
    const rec = v && G.garage ? G.garage.recFor(v) : null;
    return {
      v: 2, title: E.title(), pct: S.progressPct(), when: Date.now(), lastSafe: best, playT: Math.round(this.playT), clock: G.sky.clock || '',
      pos: pos && Number.isFinite(pos.x) && Number.isFinite(pos.z) ? { x: +pos.x.toFixed(2), z: +pos.z.toFixed(2), yaw: +num(pos.yaw).toFixed(3), d: pos.d } : null,
      veh: v && VT[v.type] ? { type: v.type, color: v.color, mods: clone(v.mods), perf: v.perf ? { ...v.perf } : null, rec: rec ? rec.id : 0 } : null,
      player: { money: P.money, health: P.health, armor: P.armor, outfit: P.outfit, outfits: P.outfits, dist: P.statDist },
      combat: { inv: C.inv, cur: C.cur, stats: C.stats },
      eco: { rep: E.rep, stat: E.stat, owned: [...E.owned], garage: E.garage.map((g) => ({ id: g.id, type: g.type, color: g.color, name: g.name, cls: g.cls, bought: !!g.bought, mods: g.mods || null, perf: g.perf || null, home: g.home || null, destroyed: !!g.destroyed })), flags: E.flags, exported: E.exported, pv: G.garage ? G.garage.serialize() : null },
      story: { done: [...S.done], flags: S.flags, trust: S.trust },
      act: { ledger: [...A.ledger], stunts: [...A.stunts], contractI: A.contractI, raceWon: [...A.raceWon], stat: A.stat },
      shops: G.shops ? G.shops.serialize() : null,
      events: G.events ? G.events.serialize() : null, // world events (events.js)
      police: G.police.stat, sky: { hour: G.sky.hour, day: G.sky.dayCount, weather: G.sky.weather || 'clear' }, station: G.audio ? G.audio.station : 0,
    };
  }
  // save(true) is the autosave; save(false, n) writes manual slot n (the autosave slot when none is named)
  save(auto = false, slot = 'auto') {
    if (auto) slot = 'auto';
    store.set(keyOf(slot), JSON.stringify(this.snapshot()));
    this.autoT = AUTO_EVERY; this.soon = 0;
    if (auto) {
      // once per browser: tell the player the game looks after itself, and where the save screens are
      if (G.settings && !G.settings.saveTip && G.hud && G.mode === 'play') { G.settings.saveTip = 1; this.saveSettings(); G.hud.notify('AUTOSAVE', 'The game saves by itself as you play. Pause for Save Game and Load Game.', 'save', 8); }
      else if (this.onAuto) this.onAuto(); else if (G.hud) G.hud.notify('AUTOSAVE', 'Progress saved.', 'save', 3);
    } else {
      if (G.hud) G.hud.notify('GAME SAVED', slot === 'auto' ? 'Progress saved.' : `Saved to slot ${slot}.` + (storagePersistent() ? '' : ' This browser will not keep it after the tab closes.'), 'save', 5);
      if (G.audio) G.audio.play('save', 0.6);
    }
    return true;
  }

  // ---------------------------------------------------------------- read
  // load(slot): a named slot, or the newest save when none is named. False (after a clean reset) when there is nothing to load.
  load(slot = null) {
    if (slot == null) slot = this.newest();
    const d0 = slot == null ? null : this.read(slot);
    return this.apply(d0 && !d0.bad ? d0 : null);
  }
  apply(d) {
    this.resetState(); if (!d) return false;
    const P = G.player, E = G.economy, A = G.activities, S = G.story, C = G.combat;
    P.money = num(d.player.money); P.armor = num(d.player.armor); P.outfits = Array.isArray(d.player.outfits) && d.player.outfits.length ? d.player.outfits : ['default']; P.setOutfit(d.player.outfit || 'default'); P.statDist = num(d.player.dist); G.hud.shownMoney = P.money;
    C.inv = d.combat.inv; if (!C.inv.fists) C.inv.fists = { have: true, clip: 0, ammo: 0 }; C.cur = d.combat.cur && C.inv[d.combat.cur] ? d.combat.cur : 'fists'; C.stats = Object.assign(C.stats, d.combat.stats);
    E.rep = num(d.eco.rep); E.stat = Object.assign(E.stat, d.eco.stat); E.owned = new Set(d.eco.owned); E.garage = (d.eco.garage || []).map((g) => ({ ...g })); if (G.garage) G.garage.deserialize(d.eco.pv); E.flags = d.eco.flags || {}; E.exported = d.eco.exported || [];
    P.maxHealth = 100 + E.level() * 10; P.health = d.v >= 2 ? Math.min(P.maxHealth, Math.max(30, num(d.player.health, P.maxHealth))) : P.maxHealth;
    S.done = new Set(d.story.done); S.flags = d.story.flags || {}; S.trust = Object.assign({ saint: 0, okafor: 0, petrov: 0, rosa: 10 }, d.story.trust);
    A.ledger = new Set(d.act.ledger); A.stunts = new Set(d.act.stunts); A.contractI = d.act.contractI || 0; A.raceWon = new Set(d.act.raceWon); A.stat = Object.assign(A.stat, d.act.stat); A.placeLedgers();
    G.police.stat = Object.assign(G.police.stat, d.police); G.sky.setTime(d.sky ? num(d.sky.hour, 9) : 9); G.sky.dayCount = d.sky ? num(d.sky.day, 1) : 1; if (G.audio) G.audio.station = d.station || 0;
    if (d.sky && d.sky.weather && !G.sky.locked) { try { G.sky.setWeather(d.sky.weather, true); } catch (e) { /* a weather this build does not have */ } }
    this.lastSafe = d.lastSafe || 'safe1'; this.playT = num(d.playT);
    if (G.shops) G.shops.deserialize(d.shops); // older saves have none
    if (G.events) G.events.deserialize(d.events); // world events (events.js); older saves have none
    // the safehouse, with a car from the garage waiting: where older saves wake up, and the fallback for the rest
    const home = E.owns(this.lastSafe) ? this.lastSafe : 'safe1', sp = POI[E.owns(this.lastSafe) ? this.lastSafe : 'rosa'];
    P.teleport(sp.front.x + sp.dir.x * 2.5, sp.front.z + sp.dir.z * 2.5, sp.faceYaw);
    for (const v of G.vehicles.list.slice()) if (v.recId && !v.isPlayer) G.vehicles.removeVehicle(v); // cars from before the load
    if (G.garage) G.garage.onLoad(home); // the personal vehicle, with its mods and tune
    else { const g = E.garage[0], gp = (POI[this.lastSafe] && POI[this.lastSafe].garagePos) || sp.park; if (g) { const v = G.vehicles.spawn(g.type, gp.x, gp.z, sp.parkYaw, { color: g.color, owner: 'player', persist: true, parked: true, garage: true, stolenOk: true }); g.ref = v; } }
    // where the save was made: on that street, in that car
    const pos = d.pos;
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.z)) {
      try {
        const yaw = num(pos.yaw); let car = null;
        if (d.veh && VT[d.veh.type]) {
          const g = G.garage, r = g && d.veh.rec ? g.recs.find((q) => q.id === d.veh.rec && !q.destroyed) : null;
          if (r) { const live = g.live(r); if (live) G.vehicles.removeVehicle(live); r.ref = null; car = g.spawn(r, pos.x, pos.z, yaw); g.pv = r; }
          else { car = G.vehicles.spawn(d.veh.type, pos.x, pos.z, yaw, { color: d.veh.color, owner: 'player', persist: true, stolenOk: true }); if (d.veh.mods && car.setMods) car.setMods(d.veh.mods); }
        }
        P.teleport(pos.x, pos.z, yaw);
        if (car) P.enterVehicle(car, true);
        this.out = { x: pos.x, z: pos.z, yaw };
      } catch (e) { console.error(e); P.teleport(sp.front.x + sp.dir.x * 2.5, sp.front.z + sp.dir.z * 2.5, sp.faceYaw); }
    }
    return true;
  }

  // ---------------------------------------------------------------- save codes
  async exportCode(slot) { const d = this.read(slot); if (!d || d.bad) throw new Error('There is no save in that slot.'); return encodeSave(d); }
  // a pasted code goes into the first empty manual slot; it never replaces a save
  async importCode(code) {
    const d = await decodeSave(code), slot = this.firstFree();
    if (slot == null) throw new Error('All five slots are full. Delete a save you no longer need, then enter the code again.');
    store.set(keyOf(slot), JSON.stringify(d));
    return slot;
  }
}
