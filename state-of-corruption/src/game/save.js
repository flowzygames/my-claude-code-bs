// Save / load (localStorage, with an in-memory fallback when storage is blocked).
import { G } from '../g.js';
import { POI } from '../world/map.js';

const KEY = 'soc_save_v1', SKEY = 'soc_settings_v1';
const mem = {};
const store = {
  get(k) { try { const v = localStorage.getItem(k); if (v != null) return v; } catch (e) { /* blocked */ } return mem[k] ?? null; },
  set(k, v) { mem[k] = v; try { localStorage.setItem(k, v); } catch (e) { /* blocked */ } },
};
export function loadSettingsEarly() { try { const s = JSON.parse(store.get(SKEY) || 'null'); if (s) Object.assign(G.settings, s); } catch (e) { /* ignore */ } }

export class Save {
  constructor() { this.lastSafe = 'safe1'; }
  saveSettings() { store.set(SKEY, JSON.stringify(G.settings)); }
  exists() { const v = store.get(KEY); return !!v && v !== 'null'; }
  summary() { try { const d = JSON.parse(store.get(KEY)); return `${d.title} · ${d.pct}% · $${Math.round(d.player.money).toLocaleString()}`; } catch (e) { return ''; } }
  resetState() {
    const P = G.player, E = G.economy, A = G.activities, C = G.combat;
    P.money = 0; P.health = P.maxHealth = 100; P.armor = 0; P.outfits = ['default']; P.setOutfit('default'); P.statDist = 0;
    C.inv = { fists: { have: true, clip: 0, ammo: 0 } }; C.cur = 'fists'; C.stats = { shots: 0, hits: 0, kills: 0, headshots: 0 };
    E.rep = 0; E.stat = { earned: 0, spent: 0 }; E.owned = new Set(); E.garage = []; E.flags = {}; E.exported = []; if (G.garage) G.garage.deserialize(null);
    A.ledger = new Set(); A.stunts = new Set(); A.contractI = 0; A.raceWon = new Set(); A.stat = { jobs: 0, fares: 0, races: 0, contracts: 0, encounters: 0 };
    G.police.stat = { evaded: 0, busts: 0, maxStars: 0 }; G.sky.dayCount = 1; G.hud.shownMoney = 0; G.hud.setWaypoint(null);
    for (const p of G.pickups.list.slice()) G.pickups.remove(p);
    A.placeLedgers(); this.lastSafe = 'safe1';
    if (G.shops) G.shops.reset();
    if (G.taxi) G.taxi.reset();
    if (G.events) G.events.reset(); // world events stand down, their stats reset (events.js)
  }
  save(auto = false) {
    const P = G.player, E = G.economy, A = G.activities, S = G.story, C = G.combat;
    // remember the nearest owned safehouse
    let best = this.lastSafe, bd = Infinity; const px = P.interior ? P.interior.exitX : P.x, pz = P.interior ? P.interior.exitZ : P.z;
    for (const id of ['safe1', 'safe2', 'safe3', 'safe4']) { if (!E.owns(id)) continue; const p = POI[id], d = (p.front.x - px) ** 2 + (p.front.z - pz) ** 2; if (d < bd) { bd = d; best = id; } }
    this.lastSafe = best;
    const d = {
      v: 1, title: E.title(), pct: S.progressPct(), when: Date.now(), lastSafe: best,
      player: { money: P.money, health: P.health, armor: P.armor, outfit: P.outfit, outfits: P.outfits, dist: P.statDist },
      combat: { inv: C.inv, cur: C.cur, stats: C.stats },
      eco: { rep: E.rep, stat: E.stat, owned: [...E.owned], garage: E.garage.map((g) => ({ id: g.id, type: g.type, color: g.color, name: g.name, cls: g.cls, bought: !!g.bought, mods: g.mods || null, perf: g.perf || null, home: g.home || null, destroyed: !!g.destroyed })), flags: E.flags, exported: E.exported, pv: G.garage ? G.garage.serialize() : null },
      story: { done: [...S.done], flags: S.flags, trust: S.trust },
      act: { ledger: [...A.ledger], stunts: [...A.stunts], contractI: A.contractI, raceWon: [...A.raceWon], stat: A.stat },
      shops: G.shops ? G.shops.serialize() : null,
      events: G.events ? G.events.serialize() : null, // world events (events.js)
      police: G.police.stat, sky: { hour: G.sky.hour, day: G.sky.dayCount }, station: G.audio ? G.audio.station : 0,
    };
    store.set(KEY, JSON.stringify(d));
    if (G.hud) G.hud.notify(auto ? 'AUTOSAVE' : 'GAME SAVED', auto ? 'Progress saved.' : 'Progress saved. You will wake up at your nearest safehouse.', 'save', auto ? 3 : 5);
    if (!auto && G.audio) G.audio.play('save', 0.6);
    return true;
  }
  load() {
    let d = null; try { d = JSON.parse(store.get(KEY)); } catch (e) { d = null; }
    this.resetState(); if (!d) return false;
    const P = G.player, E = G.economy, A = G.activities, S = G.story, C = G.combat;
    P.money = d.player.money; P.armor = d.player.armor || 0; P.outfits = d.player.outfits || ['default']; P.setOutfit(d.player.outfit || 'default'); P.statDist = d.player.dist || 0; G.hud.shownMoney = P.money;
    C.inv = d.combat.inv; C.cur = d.combat.cur && C.inv[d.combat.cur] ? d.combat.cur : 'fists'; C.stats = d.combat.stats || C.stats;
    E.rep = d.eco.rep; E.stat = d.eco.stat; E.owned = new Set(d.eco.owned); E.garage = (d.eco.garage || []).map((g) => ({ ...g })); if (G.garage) G.garage.deserialize(d.eco.pv); E.flags = d.eco.flags || {}; E.exported = d.eco.exported || [];
    P.maxHealth = 100 + E.level() * 10; P.health = P.maxHealth;
    S.done = new Set(d.story.done); S.flags = d.story.flags || {}; S.trust = Object.assign({ saint: 0, okafor: 0, petrov: 0, rosa: 10 }, d.story.trust);
    A.ledger = new Set(d.act.ledger); A.stunts = new Set(d.act.stunts); A.contractI = d.act.contractI || 0; A.raceWon = new Set(d.act.raceWon); A.stat = Object.assign(A.stat, d.act.stat); A.placeLedgers();
    G.police.stat = Object.assign(G.police.stat, d.police); G.sky.setTime(d.sky ? d.sky.hour : 9); G.sky.dayCount = d.sky ? d.sky.day : 1; if (G.audio) G.audio.station = d.station || 0;
    this.lastSafe = d.lastSafe || 'safe1';
    if (G.shops) G.shops.deserialize(d.shops); // older saves have none
    if (G.events) G.events.deserialize(d.events); // world events (events.js); older saves have none
    // wake up outside the safehouse, with a car from the garage waiting
    const sp = POI[E.owns(this.lastSafe) ? this.lastSafe : 'rosa'];
    P.teleport(sp.front.x + sp.dir.x * 2.5, sp.front.z + sp.dir.z * 2.5, sp.faceYaw);
    for (const v of G.vehicles.list.slice()) if (v.recId && !v.isPlayer) G.vehicles.removeVehicle(v); // cars from before the load
    if (G.garage) G.garage.onLoad(E.owns(this.lastSafe) ? this.lastSafe : 'safe1'); // the personal vehicle, with its mods and tune
    else { const g = E.garage[0], gp = (POI[this.lastSafe] && POI[this.lastSafe].garagePos) || sp.park; if (g) { const v = G.vehicles.spawn(g.type, gp.x, gp.z, sp.parkYaw, { color: g.color, owner: 'player', persist: true, parked: true, garage: true, stolenOk: true }); g.ref = v; } }
    return true;
  }
}
