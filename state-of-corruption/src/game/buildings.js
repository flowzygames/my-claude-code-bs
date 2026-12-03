// Every street door that is not a shop: apartment blocks, houses, warehouses, and the church, the fire station and the
// parking garage. The world registers the doors (world.entrances in city.js; the civic buildings are points of interest);
// this file decides what is behind each one, puts a door marker on the nearest, builds the interior on the way in
// (bldgint.js) and runs it: residents at home by day and asleep at night, break-ins with lock picks, loot, house alarms
// and safes, the warehouse guard, the priest and the confessional, the firefighters, and driving into the garage.
// Office-block doors and tower lobbies are shops (corporate lobbies and hotels in shops.js), not handled here.
import { G } from '../g.js';
import * as M from '../world/map.js';
import { POI } from '../world/map.js';
import { world } from '../world/city.js';
import { BuildingInterior } from '../world/bldgint.js';
import { seedOf } from '../world/shopint.js';
import { LOOT } from './shopdata.js';
import { SFX } from './shopsfx.js';
import { planApt, planRoom, ROOMK, bldgProvider, sel, aptOk, aptDoors } from './inbldg.js';
import { randomLook } from '../entities/character.js';
import { BARKS } from '../entities/peds.js';
import { RNG, clamp, rand, randInt, pick, chance, dist2, fmtMoney } from '../util.js';

const help = (t, d = 4) => G.hud && G.hud.help(t, d);
const say = (p, key, force = false) => p && !p.dead && !p.removed && p.say(key, force);
const CELL = 80;
const RESIDENTIAL = new Set(['brick', 'oldbrick', 'apartment', 'loft', 'concrete', 'pastel', 'deco']);
export const OFFICE_STYLES = new Set(['office', 'glass', 'stone']);
// which shop kind an entrance is when the shop system runs it (office blocks and tower lobbies)
export function entranceShopKind(d) {
  if (d.kind === 'lobby') return d.district === 'AZURE' || d.style === 'pastel' ? 'hotel' : 'corporate';
  if (d.kind === 'street' && OFFICE_STYLES.has(d.style)) return 'corporate';
  return null;
}
const NAMES = { apartment: ['Residences', 'Apartments', 'Court', 'House', 'Mansions', 'Building'], street: ['Ashby', 'Monroe', 'Garnet', 'Laurel', 'Bishop', 'Hudson', 'Palmetto', 'Delmar', 'Coral', 'Marina', 'Kessler', 'Tanner', 'Castellan', 'Sterling'] };

export class Buildings {
  constructor() {
    this.list = []; this.byId = new Map(); this.grid = new Map(); this.cur = null; this._int = null; this.near = []; this.scanT = 0; this.walkT = 0;
    this.reset(); this._registry(); this._markers();
  }
  reset() { this.state = {}; this.stats = { burglaries: 0, homes: 0, confessions: 0 }; }
  get int() { return this._int || (this._int = new BuildingInterior(G.scene)); }
  st(id) { return this.state[id] || (this.state[id] = { robbedUntil: 0 }); }
  // apartment blocks, houses, warehouses and the fire station are built in place (inbldg.js); the church and the car park
  // still have their rooms elsewhere
  inWorld(e) { return !!(G.inworld && G.inworld.enabled && e && !e._noInWorld && (e.kind === 'apartment' ? planApt(e) : ROOMK.has(e.kind) && planRoom(e))); }
  get inside() { const I = this.cur, P = G.player; return !!(I && P && P.interior && P.interior.bldgI === I); }

  // ================================================================ registry
  _registry() {
    const add = (e) => { if (this.byId.has(e.id)) return; this.list.push(e); this.byId.set(e.id, e); const k = this._cell(e.x, e.z); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(e); };
    for (const d of world.entrances || []) {
      if (entranceShopKind(d)) continue; // offices and lobbies are run by the shop system
      const kind = d.kind === 'house' ? 'house' : d.kind === 'warehouse' ? 'warehouse' : RESIDENTIAL.has(d.style) || d.kind === 'street' ? 'apartment' : null; if (!kind) continue;
      const r = new RNG(seedOf(d.group || d.id)), street = M.streetAt(d.x + d.dirX * 8, d.z + d.dirZ * 8) || r.pick(NAMES.street);
      const name = kind === 'apartment' ? `${r.int(10, 990)} ${street.replace(/ (St|Ave|Rd|Blvd)$/, '')} ${r.pick(NAMES.apartment)}` : kind === 'house' ? `${r.int(10, 98) * 10 + 1} ${street}` : `${r.pick(['Harbor', 'Bayside', 'Ironside', 'Pacific', 'Valencia', 'Northpoint'])} ${r.pick(['Freight', 'Logistics', 'Storage', 'Supply', 'Imports'])}`;
      add({ ...d, kind, bid: d.group || d.id, name, floors: Math.max(1, Math.min(20, d.floors || Math.round((d.h || 9) / 3.2))) });
    }
    for (const id in POI) { const p = POI[id]; if (!p.civic) continue; add({ id: 'civic_' + id, bid: 'civic_' + id, kind: p.civic, poi: id, x: p.door.x, z: p.door.z, dirX: p.dir.x, dirZ: p.dir.z, w: 2.2, district: p.block && p.block.district.id, buildingRect: { ...p.rect }, name: p.name.replace(/^./, (c) => c) }); }
  }
  _cell(x, z) { return Math.floor(x / CELL) + Math.floor(z / CELL) * 1000; }
  nearby(x, z, r, out = []) { out.length = 0; const c0 = Math.floor((x - r) / CELL), c1 = Math.floor((x + r) / CELL), d0 = Math.floor((z - r) / CELL), d1 = Math.floor((z + r) / CELL); for (let j = d0; j <= d1; j++) for (let i = c0; i <= c1; i++) { const a = this.grid.get(i + j * 1000); if (a) for (const e of a) if (Math.abs(e.x - x) < r && Math.abs(e.z - z) < r) out.push(e); } return out; }
  count() { const by = {}; for (const e of this.list) by[e.kind] = (by[e.kind] || 0) + 1; return by; }
  // how many of the street doors you can see lead somewhere: shop bays, building doors, house doors, warehouse doors,
  // the doorways of the places in map.js, and the garage bays of the workshops (which stay shut)
  coverage() {
    const S = G.shops, I = G.interiors, out = { shopDoors: 0, shopDoorsOk: 0, entrances: 0, entrancesOk: 0, poiDoors: 0, poiDoorsOk: 0, garageBays: 0, byKind: {} };
    for (const d of world.shopDoors) { out.shopDoors++; const id = d.poi || d.id, e = S.byId.get(id); if (e && e.kind) { out.shopDoorsOk++; out.byKind[e.kind] = (out.byKind[e.kind] || 0) + 1; } }
    for (const d of world.entrances) { out.entrances++; const e = S.byId.get(d.id) || this.byId.get(d.group || d.id) || this.list.find((b) => b.id === d.id); if (e) { out.entrancesOk++; out.byKind[e.kind] = (out.byKind[e.kind] || 0) + 1; } }
    for (const id in POI) { const p = POI[id]; if (p.style === 'garage') out.garageBays += 2; const drawn = p.kind || p.civic || p.shopKind || S.handles(id) || ['meridian', 'terminal'].includes(id); if (!drawn || S.byPoi.has(id) && !p.kind && !p.civic) continue; out.poiDoors++; if ((p.kind && I && I.templateFor(p.kind, p)) || S.handles(id) || p.civic || p.shopKind) out.poiDoorsOk++; }
    out.total = out.shopDoors + out.entrances + out.poiDoors + out.garageBays; out.ok = out.shopDoorsOk + out.entrancesOk + out.poiDoorsOk; out.pct = +(100 * out.ok / out.total).toFixed(1);
    return out;
  }

  // ================================================================ outside: door markers on the nearest doors, walking in
  _markers() {
    this.fm = []; for (let i = 0; i < 3; i++) { const m = { x: 0, z: -9999, r: 1.2, style: 'door', color: 0xc8d8e8, b: null }; m.when = () => !!m.b && !G.player.interior && G.mode === 'play' && (!G.player.inVehicle || m.b.kind === 'garage'); m.inVehicle = undefined; m.prompt = () => this.prompt(m.b); m.onUse = () => this.useFront(m.b); G.markers.add(m); this.fm.push(m); }
  }
  front(e) { const o = e.kind === 'warehouse' ? 1.8 : e.kind === 'garage' ? 4 : 1.4; return { x: e.x + e.dirX * o, z: e.z + e.dirZ * o, yaw: Math.atan2(e.dirX, e.dirZ) }; }
  isOpen(e, h = G.sky.hour) { const k = e.kind; if (k === 'garage' || k === 'firestation') return true; if (k === 'apartment') return h >= 7 && h < 22; if (k === 'warehouse') return h >= 7 && h < 18; if (k === 'church') return h >= 7 && h < 21; return false; }
  prompt(e) {
    if (!e) return ''; const P = G.player;
    if (e.kind === 'garage') return P.inVehicle ? `Drive into ${e.name}` : `${e.name} — walk in`;
    if (e.kind === 'house') return `${e.name} — ${G.sky.hour >= 8 && G.sky.hour < 21 ? 'knock' : 'dark windows'}${P.items && P.items.has('lockpick') ? ' · pick the lock' : ''}`;
    if (!this.isOpen(e)) return `${e.name} — locked${P.items && P.items.has('lockpick') ? ' · pick the lock' : ''}`;
    return 'Enter ' + e.name;
  }
  update(dt) {
    const P = G.player; if (!P) return;
    if (G.inworld) this._inPlaceTick(dt);
    if (this.cur) { this._inside(dt); if (!this.cur.shell || this.inside) return; }
    this.scanT -= dt;
    if (this.scanT <= 0) { this.scanT = 0.25; const L = this.nearby(P.x, P.z, 40, this.near), fr = []; for (const e of L) { const f = this.front(e), d = dist2(f.x, f.z, P.x, P.z); if (d < (e.kind === 'garage' && P.inVehicle ? 64 : 12)) fr.push([d, e, f]); } fr.sort((a, b) => a[0] - b[0]); this.fm.forEach((m, i) => { const q = fr[i]; m.b = q ? q[1] : null; if (q) { m.x = q[2].x; m.z = q[2].z; m.y = M.groundHeight(m.x, m.z); m.r = q[1].kind === 'garage' && P.inVehicle ? 3.5 : 1.2; m.inVehicle = q[1].kind === 'garage' ? true : undefined; } }); }
    this._walkIn(dt);
  }
  _walkIn(dt) {
    const P = G.player; if (P.inVehicle || P.controlLocked || P.aiming || G.mode !== 'play' || P.interior || (G.shops && G.shops.ui.open)) { this.walkT = 0; return; }
    let best = null; for (const e of this.near) { if (!this.isOpen(e) || this.inWorld(e)) continue; const dx = P.x - e.x, dz = P.z - e.z, dep = dx * e.dirX + dz * e.dirZ; if (dep < -0.3 || dep > 1.0) continue; if (Math.abs(dx * e.dirZ - dz * e.dirX) > Math.min(1.4, (e.w || 1.6) / 2)) continue; best = e; break; }
    if (this.walkLock && (!best || best.id !== this.walkLock)) this.walkLock = null;
    if (!best || this.walkLock === best.id) { this.walkT = 0; return; }
    const facing = -(Math.sin(P.yaw) * best.dirX + Math.cos(P.yaw) * best.dirZ), push = (P.stickY || 0) > 0.35 || Math.hypot(P.vx, P.vz) > 0.6;
    if (facing > 0.55 && push) { this.walkT += dt; if (this.walkT > 0.16) { this.walkT = 0; this.walkLock = best.id; this.useFront(best); } } else this.walkT = 0;
  }
  async useFront(e) {
    const P = G.player, S = G.shops; if (!e || P.controlLocked || S.ui.open) return;
    if (G.police.level >= 2 && e.kind !== 'garage') { help('Not with the cops on your tail. <b>Lose the heat</b> first.', 3); return; }
    if (e.kind === 'garage' && P.inVehicle) { this.enter(e, { drive: true }); return; }
    if (P.inVehicle) return;
    if (this.isOpen(e)) { if (this.inWorld(e)) { this._openInPlace(e, {}); return; } this.enter(e, {}); return; }
    // locked: a house you can knock on by day; anything with a lock can be picked or forced
    const it = P.items, q = P.itemQty, day = G.sky.hour >= 8 && G.sky.hour < 21;
    const opts = [{ label: 'Pick the lock', hint: it.has('lockpick') ? (q.pick > 0 ? `${q.pick} picks · ${this._pins(e)} pins` : 'out of picks') : 'needs a lockpick set', disabled: !it.has('lockpick') || q.pick <= 0 }, { label: 'Force it', hint: it.has('crowbar') ? 'crowbar · loud' : 'needs a crowbar', disabled: !it.has('crowbar') }];
    if (e.kind === 'house' && day) opts.unshift({ label: 'Knock', hint: 'somebody might be home' });
    if (e.kind === 'apartment') opts.unshift({ label: 'Press a buzzer at random', hint: 'somebody always buzzes' });
    const i = await S.ui.menu(e.name.toUpperCase(), e.kind === 'house' ? (day ? 'A family home. The car is in the drive.' : 'The lights are off. They\'re asleep.') : 'Locked for the night.', opts);
    const pickI = opts.findIndex((o) => o.label === 'Pick the lock'), forceI = opts.findIndex((o) => o.label === 'Force it');
    if (i < 0) return;
    if (opts[i].label === 'Knock') { this._knock(e); return; }
    if (opts[i].label === 'Press a buzzer at random') { if (chance(0.55)) { help('Somebody buzzes you in without asking. <b>Classic.</b>', 3); if (G.audio) G.audio.play('switch', 0.4); if (this.inWorld(e)) this._openInPlace(e, {}); else this.enter(e, {}); } else { G.hud.subtitle('INTERCOM', '"' + pick(['Who is it? ...Hello?', 'Pizza? I didn\'t order pizza.', 'Go away, Kevin.', 'Not buying anything.']) + '"', '#c8d8e8', 3); } return; }
    const into = (o) => { if (this.inWorld(e)) this._openInPlace(e, o); else this.enter(e, o); }; // in place: the door opens and you walk in
    if (i === pickI) { const ok = await S.ui.lockpick({ pins: this._pins(e), picks: () => q.pick, onBreak: () => { q.pick = Math.max(0, q.pick - 1); } }); if (ok) into({ broke: true }); }
    else if (i === forceI) { SFX.crowbar(); G.peds.alarm(P.x, P.z, 18, 'crash', null); P.controlLocked = true; setTimeout(() => { P.controlLocked = false; into({ broke: true, loud: true }); }, 900); }
  }
  _pins(e) { return ({ house: 5, apartment: 4, warehouse: 5, church: 4 }[e.kind] || 5) - (G.venues && G.venues.perk('lock') ? 1 : 0); }
  _knock(e) { if (G.audio) G.audio.play('door', 0.35); const r = new RNG(seedOf(e.bid) + G.sky.dayCount), home = r.chance(0.7); setTimeout(() => G.hud.subtitle(home ? 'THROUGH THE DOOR' : '', home ? '"' + pick(BARKS.doorAnswer) + '"' : '(Nobody comes to the door.)', '#e8d8b8', 3.5), 700); }

  // ================================================================ enter / leave
  enter(e, o = {}) {
    if (this.inWorld(e) && !o.drive) { const I = this._enterInPlace(e, o); if (I) return I; }
    const P = G.player, S = G.shops; if (S.cur) S.leave(true, true); if (G.interiors && G.interiors.cur) G.interiors.leave(true, true); if (this.cur) this.leave(true, true);
    const pose = S._pose(), from = { x: e.x, z: e.z, nx: e.dirX, nz: e.dirZ }, veh = o.drive ? P.vehicle : null;
    const st = this.st(e.bid), night = G.sky.hour < 7 || G.sky.hour >= 22, seed = seedOf(e.bid);
    const spec = { kind: e.kind, id: e.bid, seed, floors: e.floors || 1, floor: 1, unit: null, big: !!e.big, district: e.district, night };
    const L = this.int.build(spec);
    const I = this.cur = { e, L, st, spec, area: 'main', npcs: [], marks: [], night, t: 0, broke: !!o.broke, crime: !!o.broke, seen: false, alarm: null, safe: null, cars: [], veh, r: new RNG(seed + G.sky.dayCount * 7) };
    P.interior = { id: 'bldg', shop: true, bldg: true, name: e.name, x0: L.bounds.x0, z0: L.bounds.z0, w: L.bounds.x1 - L.bounds.x0, d: L.bounds.z1 - L.bounds.z0, exitX: this.front(e).x, exitZ: this.front(e).z, exitYaw: Math.atan2(e.dirX, e.dirZ), noWeapons: false };
    const first = e.kind === 'apartment' ? 'lobby' : e.kind === 'house' ? 'house' : e.kind === 'garage' ? 'deck0' : 'main';
    if (veh) I.spawned = true; this._area(I, first, true);
    const door = this._doorIn(I); if (veh) { this._driveIn(I, veh); } else if (door) S._cutTo(from, door, pose, -1, e.kind === 'garage' ? 3.0 : 1.45);
    if (G.audio) { G.audio.play('door', 0.55); G.audio.setMusic('off'); }
    this._populate(I); this._marks(I);
    if (o.loud) this._noise(I, 6);
    if (G.missions) G.missions.emit('enterInterior', P.interior);
    return I;
  }
  // the street door seen from inside: an origin and the normal pointing out to the street
  _doorIn(I) { const L = I.L, s = L.spots.street || L.spots.front; if (!s) return null; return { x: s.x, z: s.z + ({ apartment: 1.4, house: 1.0, warehouse: 1.0, church: 1.2, firestation: 1.0, garage: 2.5 }[I.e.kind] || 1.0), nx: 0, nz: 1 }; }
  leave(force = false, keepPos = false) {
    const I = this.cur, P = G.player; if (!I) return;
    if (I.shell) { this._leaveInPlace(I, keepPos); return; }
    if (G.shops.ui.open) G.shops.ui.close(); if (I.chan) { I.chan = null; P.controlLocked = false; P.idleAnim = null; }
    this._settle(I);
    for (const p of I.npcs) if (!p.removed) G.peds.remove(p); I.npcs.length = 0; for (const m of I.marks) G.markers.remove(m); I.marks.length = 0;
    for (const v of I.cars) if (!v.removed && v !== P.vehicle) G.vehicles.removeVehicle(v); I.cars.length = 0;
    for (const p of G.peds.list.slice()) if (p.x > 16300 && !p.vehicle && !p.followPlayer) G.peds.remove(p);
    this.int.clear(); this.cur = null; P.interior = null; G.sky.setInterior(false); for (const l of G.interiors.lights) l.intensity = 0;
    if (G.audio) G.audio.setMusic(P.inVehicle ? 'radio' : 'off');
    if (!keepPos) { const f = this.front(I.e); P.teleport(f.x, f.z, f.yaw); }
    void force;
  }
  leaveDoor(I) { const S = G.shops, P = G.player, pose = S._pose(), from = this._doorIn(I), e = I.e; this.leave(false, false); const to = { x: e.x, z: e.z, nx: e.dirX, nz: e.dirZ }; if (from) S._cutTo(from, to, pose, 1, e.kind === 'warehouse' ? 1.5 : 1.1); if (G.audio) G.audio.play('door', 0.5); void P; }
  _settle(I) {
    const e = I.e, st = I.st;
    if (I.looted) { st.robbedUntil = (G.sky.dayCount + 2) * 24; this.stats.burglaries++; G.economy.addRep(3); if (G.activities) G.activities.stat.robberies = (G.activities.stat.robberies || 0) + 1; }
    if (I.crime && I.reported && !I.dispatched) this._police(I, 1);
  }
  // ================================================================ in place (apartment blocks, inbldg.js)
  // The block near you is active (residents, marks) before you reach its door; walking in and out is walking. Changing floor
  // or opening another flat swaps the block's room for the one with that floor or flat while you ride the lift or stand in
  // the corridor (the corridor and the lobby come back the same), so nothing moves under you.
  _activate(s) {
    if (this.cur && this.cur.shell === s) return this.cur;
    if (this.cur) this.leave(true, true);
    const e = s.e, st = this.st(e.bid), night = G.sky.hour < 7 || G.sky.hour >= 22, seed = seedOf(e.bid);
    const a0 = s.ins[0].area || 'lobby';
    const I = this.cur = { e, L: s.L, st, spec: s.spec, area: a0, npcs: [], marks: [], night, t: 0, broke: false, crime: false, seen: false, alarm: null, safe: null, cars: [], veh: null, r: new RNG(seed + G.sky.dayCount * 7), shell: s, spawned: true };
    I.spec.night = night; this._populate(I); this._marks(I); this._area(I, a0); this._locks(s);
    return I;
  }
  _enterInPlace(e, o) {
    const P = G.player, S = G.shops; if (S.cur) S.leave(true, true); if (G.interiors && G.interiors.cur) G.interiors.leave(true, true);
    const s = G.inworld.ensure(bldgProvider, e); if (!s || !s.L) return null;
    if (this.cur && this.cur.shell !== s) this.leave(true, true);
    const I = this._activate(s); if (o.broke) { I.broke = true; I.crime = true; } if (o.loud) this._noise(I, 6);
    const sp = I.L.spots.street || I.L.spots.front; P.teleport(sp.x, sp.z, sp.yaw, 0);
    G.inworld.setInside(s); return I;
  }
  // the door of a building in place opens for you (it is open, you picked it, forced it or got buzzed in): you walk in
  _openInPlace(e, o) {
    const s = G.inworld.ensure(bldgProvider, e); if (!s || !s.front) { this.enter(e, o); return; }
    s.front.locked = false; s.front.unlockT = G.time; this._entry = { id: e.id, o, t: G.time };
    if (o.loud) { const I = this.cur && this.cur.shell === s ? this.cur : null; if (I) this._noise(I, 6); }
    if (G.audio) G.audio.play('door', 0.4);
  }
  _leaveInPlace(I, keepPos) {
    const P = G.player, s = I.shell, was = this.inside;
    if (G.shops.ui.open) G.shops.ui.close(); if (I.chan) { I.chan = null; P.controlLocked = false; P.idleAnim = null; }
    if (!I.settled) this._settle(I);
    for (const p of I.npcs) if (!p.removed) G.peds.remove(p); I.npcs.length = 0; for (const m of I.marks) G.markers.remove(m); I.marks.length = 0;
    this.cur = null; for (const l of G.interiors.lights) l.intensity = 0;
    if (was) { if (P.interior && P.interior.bldgI === I) P.interior = null; if (G.inworld.inside === s) G.inworld.inside = null; if (G.audio) G.audio.setMusic(P.inVehicle ? 'radio' : 'off'); if (!keepPos) { const f = this.front(I.e); P.teleport(f.x, f.z, f.yaw); } }
    if (!s.dead) this._locks(s);
  }
  inplaceReady(s) { this._locks(s); }
  inplaceUnload(s) { const I = this.cur; if (I && I.shell === s && !I.switching) this.leave(true, true); }
  inplaceInside(s, on) {
    const P = G.player;
    if (on) {
      const I = this.cur && this.cur.shell === s ? this.cur : this._activate(s), en = this._entry;
      if (en && en.id === s.e.id && G.time - en.t < 120) { if (en.o.broke) { I.broke = true; I.crime = true; if (I.alarm && I.alarm.st === 'off' && !I.alarm.armedIn) { I.alarm.st = 'entry'; I.alarm.t = 20; } } if (en.o.loud) this._noise(I, 6); this._entry = null; }
      if (I.alarm) I.alarm.armedIn = true;
      const f = this.front(I.e), r = s.plan.inner;
      P.interior = { id: 'bldg', shop: true, bldg: true, bldgI: I, inworld: true, shell: s, name: I.e.name, x0: r.x0, z0: r.z0, w: r.x1 - r.x0, d: r.z1 - r.z0, exitX: f.x, exitZ: f.z, exitYaw: Math.atan2(I.e.dirX, I.e.dirZ), noWeapons: false };
      if (G.audio) G.audio.setMusic('off');
      if (G.missions) G.missions.emit('enterInterior', P.interior);
      return;
    }
    const I = this.cur; if (P.interior && P.interior.shell === s && !(I && I.switching)) P.interior = null;
    if (I && I.shell === s && !I.switching && (I.crime || I.looted) && !I.settled) { I.settled = true; this._settle(I); }
    if (G.audio && !(I && I.switching)) G.audio.setMusic(P.inVehicle ? 'radio' : 'off');
  }
  // the street door opens for residents' hours (or once buzzed, picked or forced); a flat's door once opened
  _locks(s) {
    const e = s.e, inside = !!(this.cur && this.cur.shell === s && this.inside), unl = s.front && s.front.unlockT && G.time - s.front.unlockT < 90;
    if (s.front) s.front.locked = !inside && !unl && !this.isOpen(e);
    if (s.backDoor) { const ub = s.backDoor.unlockT && G.time - s.backDoor.unlockT < 60; s.backDoor.locked = !inside && !ub; }
  }
  _inPlaceTick(dt) {
    this._lockT = (this._lockT || 0) - dt; if (this._lockT > 0) return; this._lockT = 0.25;
    const IW = G.inworld, P = G.player; for (const s of IW.shells.values()) if (s.ready && s.prov === bldgProvider) this._locks(s);
    const I = this.cur;
    if (I && I.shell) {
      if (I.shell.dead && !I.switching) { this.leave(true, true); return; }
      // the level you are on
      if (!IW.lift.busy) { let a = I.shell.ins[0].area || 'lobby'; for (const v of I.shell.ins) if (P.x > v.x0 && P.x < v.x1 && P.z > v.z0 && P.z < v.z1 && P.y > v.y0 && P.y < v.y1) { a = v.area; break; } if (a !== I.area) this._area(I, a); }
      if (!this.inside && !IW.lift.busy) { const f = I.shell.plan.front; if (Math.hypot(P.x - f.x, P.z - f.z) > 24 || P.dead) this.leave(true, true); }
      return;
    }
    if (P.inVehicle || P.dead || (G.shops && G.shops.inside)) return;
    let best = null, bd = 9 * 9; for (const s of IW.shells.values()) { if (!s.ready || s.prov !== bldgProvider || !s.L) continue; const f = s.plan.front, d = (P.x - f.x) ** 2 + (P.z - f.z) ** 2; if (d < bd) { bd = d; best = s; } }
    if (best) this._activate(best);
  }
  // another floor or another flat: the room with it replaces this one round you, then the lift rides (or the door opens)
  _gotoInPlace(I, area, rebuild) {
    const e = I.e, P = G.player, old = I.shell, oldP = old.plan, lift = G.inworld.lift; if (lift.busy) return;
    const ride = (from, to) => lift.go(from, to, () => { if (this.cur === I) this._area(I, to.y > 1 ? 'hall' : 'lobby'); });
    if (!rebuild) { // down to the lobby
      if (area === 'lobby' && oldP.up) ride({ x: oldP.up.x, z: oldP.up.z, y: oldP.yF, yaw: oldP.up.yaw }, { x: oldP.lob.x, z: oldP.lob.z, y: 0, yaw: oldP.lob.yaw });
      return;
    }
    const s0 = sel(e), was = { floor: s0.floor, unit: s0.unit }; Object.assign(s0, rebuild);
    if (planApt(e) === null) { Object.assign(s0, was); return; }
    I.switching = true; for (const p of I.npcs) if (!p.removed) G.peds.remove(p); I.npcs.length = 0; for (const m of I.marks) G.markers.remove(m); I.marks.length = 0;
    const s = G.inworld.ensure(bldgProvider, e);
    I.switching = false; if (!s || !s.L) { Object.assign(s0, was); this.leave(true, true); return; }
    I.shell = s; I.L = s.L; I.spec = s.spec; I.spec.night = I.night; this._populate(I); this._marks(I);
    G.inworld.inside = this.inside || P.interior ? s : G.inworld.inside; if (P.interior && P.interior.bldgI === I) P.interior.shell = s;
    const p = s.plan;
    if (rebuild.floor != null && p.up) { const from = I.area === 'hall' && oldP.up ? { x: oldP.up.x, z: oldP.up.z, y: oldP.yF, yaw: oldP.up.yaw } : { x: p.lob.x, z: p.lob.z, y: 0, yaw: p.lob.yaw }; ride(from, { x: p.up.x, z: p.up.z, y: p.yF, yaw: p.up.yaw }); }
    if (rebuild.unit != null && s.unitDoor) { s.unitDoor.locked = false; s.unitDoor.unlockT = G.time; if (G.audio) G.audio.play('door', 0.4); }
  }
  // move between the parts of a building (stairs, elevators, doors inside); a short fade covers the move
  _goto(I, area, at = null, rebuild = null) {
    const P = G.player; if (I.shell) { this._gotoInPlace(I, area, rebuild); return; } P.controlLocked = true; if (G.audio) G.audio.play('door', 0.4);
    G.hud.fade(1, 0.2, () => {
      if (this.cur !== I) { P.controlLocked = false; G.hud.fade(0, 0.3); return; }
      if (rebuild) { for (const p of I.npcs) if (!p.removed) G.peds.remove(p); I.npcs.length = 0; for (const m of I.marks) G.markers.remove(m); I.marks.length = 0; Object.assign(I.spec, rebuild); I.L = this.int.build(I.spec); this._populate(I); this._marks(I); }
      this._area(I, area); const sp = at || I.L.areas[area].spawn; P.teleport(sp.x, sp.z, sp.yaw ?? 0, 0);
      P.controlLocked = false; G.hud.fade(0, 0.3);
    });
  }
  _area(I, area) {
    const A = I.L.areas[area] || I.L.areas.main; if (!A) return; I.area = area; const lights = G.interiors.lights, dark = I.night && I.e.kind !== 'garage' && I.e.kind !== 'firestation' ? (area === 'hall' || area === 'lobby' ? 0.7 : area === 'flat' || area === 'house' ? 0.22 : 0.35) : 1;
    A.lights.forEach((l, i) => { const Lt = lights[i]; if (!Lt) return; Lt.position.set(l[0], l[1], l[2]); Lt.color.setHex(l[3]); Lt.intensity = Lt.userData.base = l[4] * 0.4 * dark; Lt.distance = 26; });
    if (I.shell) I.shell.look = { tint: dark < 0.3 ? 0x8a9ab8 : A.tint, level: A.level * (dark < 0.3 ? 0.32 : dark < 1 ? 0.55 : 1) }; else G.sky.setInterior(true, dark < 0.3 ? 0x8a9ab8 : A.tint, A.level * (dark < 0.3 ? 0.32 : dark < 1 ? 0.55 : 1));
    if (I.shell) return;
    if (!I.spawned) { I.spawned = true; const sp = A.spawn; G.player.teleport(sp.x, sp.z, sp.yaw ?? 0, 0); }
  }

  // ================================================================ people
  _ped(I, s, kind, anim, o = {}) {
    const p = G.peds.spawn({ x: s.x, z: s.z, y: s.y || 0, yaw: s.yaw ?? 0, kind, look: Object.assign(randomLook(kind), o.look || {}), role: o.role || 'civ', faction: o.faction || 'civ', weapon: o.weapon || 'fists', state: o.state || 'scripted', anim, persist: true, health: o.health || 70, noFlee: true, accuracy: o.accuracy ?? 0.4, courage: 0.5 });
    p.ch.anim = anim; p.idleAnim = anim; p.homeY = s.y || 0; p.y = p.homeY; p.bRole = o.bRole || 'res'; if (anim === 'dead') p.ch.deathDir = 1; I.npcs.push(p); return p;
  }
  _populate(I) {
    const L = I.L, e = I.e, r = I.r, night = I.night, k = e.kind, hr = G.sky.hour, sp = L.spots;
    I.res = [];
    if (k === 'apartment') {
      { if (!night && r.chance(0.5)) this._ped(I, { x: L.areas.lobby.x0 + 2, z: L.areas.lobby.z0 + 6, yaw: 1.2 }, r.pick(['civ', 'poor']), r.pick(['phone', 'idle']), { bRole: 'passer' }); if (r.chance(0.35) && L.areas.hall) this._ped(I, { x: L.areas.hall.x0 + 1.5, z: L.areas.hall.z0 + r.range(5, 18), yaw: r.range(0, 6) }, r.pick(['civ', 'poor', 'club']), r.pick(['phone', 'smoke', 'idle']), { bRole: 'passer' }); }
      if (I.spec.unit != null) { const home = night ? r.chance(0.85) : r.chance(0.55); if (home) { if (night) I.res.push(this._ped(I, { ...sp.bed, y: 0.62 }, r.pick(['civ', 'poor', 'suit']), 'dead', { bRole: 'sleeper' })); else I.res.push(this._ped(I, { ...sp.sofa, y: 0.1 }, r.pick(['civ', 'poor', 'beach']), 'sit', { bRole: 'res' })); if (!night && r.chance(0.4)) I.res.push(this._ped(I, sp.kitchen, r.pick(['civ', 'poor']), 'idle', { bRole: 'res' })); } }
    } else if (k === 'house') {
      const fam = r.int(1, 3);
      if (night) { I.res.push(this._ped(I, { ...sp.bed, y: 0.62 }, 'civ', 'dead', { bRole: 'sleeper' })); if (fam > 1) I.res.push(this._ped(I, { ...sp.bed2, y: 0.62 }, 'suit', 'dead', { bRole: 'sleeper' })); if (fam > 2) I.res.push(this._ped(I, { ...sp.kidBed, y: 0.62 }, 'civ', 'dead', { bRole: 'sleeper', look: { height: 0.78 } })); }
      else if (r.chance(0.75)) { I.res.push(this._ped(I, { ...sp.sofa, y: 0.1 }, r.pick(['civ', 'suit']), 'sit', { bRole: 'res' })); if (fam > 1) I.res.push(this._ped(I, sp.kitchen, 'civ', 'idle', { bRole: 'res' })); }
      if (L.safe) I.safe = { combo: [r.int(4, 30), r.int(36, 62), r.int(68, 94)], open: false, looted: !!(I.st.robbedUntil > G.sky.dayCount * 24), cash: Math.round(r.range(2000, 7500) * (e.district === 'VISTA' ? 1.6 : 1) / 10) * 10 };
      if (L.alarm && night) I.alarm = { code: String(r.int(1000, 9999)), st: I.broke ? 'entry' : 'off', t: 20, note: r.chance(0.45) };
    } else if (k === 'warehouse') {
      if (!night && hr < 18) { for (const w of sp.workers) if (r.chance(0.7)) this._ped(I, w, 'worker', r.pick(['carry', 'idle', 'talk']), { bRole: 'worker' }); }
      else { const g = this._ped(I, sp.guard, 'cop', 'idle', { role: 'gang', faction: 'security', weapon: 'pistol', state: 'stand', health: 110, bRole: 'guard', look: { shirt: 0x4a4e56, pants: 0x1c1e24, jacket: 0, hat: 0x1c1e24, hatStyle: 'cap', badge: true } }); g.hostile = false; g.patrol = 0; I.guard = g; }
      if (L.safe) I.safe = { combo: [r.int(4, 30), r.int(36, 62), r.int(68, 94)], open: false, looted: false, cash: Math.round(r.range(1500, 6000) / 10) * 10 };
    } else if (k === 'church') {
      if (!night) { this._ped(I, sp.priest, 'suit', 'idle', { bRole: 'priest', look: { shirt: 0x101012, jacket: 0x101012, pants: 0x101012, hat: 0, collar: true } }); for (const s of L.seats) if (r.chance(0.12)) this._ped(I, s, r.pick(['civ', 'poor', 'suit']), 'sit', { bRole: 'worshipper' }); }
    } else if (k === 'firestation') {
      const fl = { shirt: 0x1c2a4a, pants: 0x1c2a4a, jacket: 0, hat: 0, top: 'shirt' }; for (const s of sp.mess) if (r.chance(0.75)) this._ped(I, s, 'worker', 'sitTalk', { bRole: 'firefighter', look: fl }); this._ped(I, sp.gear, 'worker', 'idle', { bRole: 'firefighter', look: fl }); if (night) this._ped(I, sp.bunk, 'worker', 'dead', { bRole: 'firefighter', look: fl });
    } else if (k === 'garage') {
      const bays = (L.bays || []).filter((b) => b.lv === 0); for (const b of bays) if (r.chance(0.3) && I.cars.length < 7) { const types = ['mesa', 'calder', 'vesta', 'brigand', 'vireo']; const v = G.vehicles.spawn(r.pick(types), b.x, b.z, b.yaw, { parked: true, owner: 'parked', locked: r.chance(0.6) }); if (v) { v.y = 0.06; I.cars.push(v); } }
    }
    // the loot that is still here
    I.loot = (L.loot || []).map((l) => ({ ...l, taken: I.st.robbedUntil > G.sky.dayCount * 24 && chance(0.7) }));
  }

  // ================================================================ interaction points
  _marks(I) {
    const L = I.L, e = I.e, P = G.player, S = G.shops, add = (m) => { m.style = m.style || 'hidden'; m.r = m.r || 0.9; G.markers.add(m); I.marks.push(m); return m; };
    const ok = () => this.cur === I && !S.ui.open && !P.controlLocked, inA = (a) => () => this.cur === I && I.area === a;
    const sp = L.spots, k = e.kind;
    // the way out
    const dIn = this._doorIn(I); if (dIn && !I.shell) add({ x: dIn.x, z: dIn.z - 0.4, r: k === 'garage' ? 0.9 : 0.6, style: 'door', color: 0x6fd08c, auto: true, when: () => inA(k === 'apartment' ? 'lobby' : k === 'garage' ? 'deck0' : k === 'house' ? 'house' : 'main')() && !P.inVehicle, onEnter: () => this.cur === I && !P.controlLocked && this.leaveDoor(I) });
    if (k === 'apartment') {
      const fl = (sp.lift ? 'Elevator' : 'Stairs');
      for (const s of [sp.stairs, sp.lift]) if (s) add({ x: s.x, z: s.z, r: 1.0, when: inA('lobby'), prompt: () => `${s === sp.lift ? 'Elevator' : 'Stairs'} — up`, onUse: () => ok() && this._floorMenu(I) });
      if (sp.hallStairs) add({ x: sp.hallStairs.x, z: sp.hallStairs.z, r: 1.0, when: inA('hall'), prompt: () => `${fl} — floor ${I.spec.floor} · other floors`, onUse: () => ok() && this._floorMenu(I, true) });
      for (const d of L.doors) add({ x: d.x, z: d.z, r: 0.75, when: inA('hall'), prompt: () => `Apartment ${d.num}${this._unitOpen(I, d) ? '' : P.items.has('lockpick') ? ' · pick the lock' : ' · knock'}`, onUse: () => ok() && this._unitDoor(I, d) });
      if (sp.flatDoor && !I.shell) add({ x: sp.flatDoor.x, z: sp.flatDoor.z + 0.5, r: 0.75, style: 'door', color: 0x6fd08c, when: inA('flat'), prompt: () => 'Back to the corridor', onUse: () => ok() && this._goto(I, 'hall', L.doors.find((d) => d.k === I.spec.unit)) });
    }
    if (k === 'house' && !I.shell) { // in place the back door is a real door and the car is in the carport
      add({ x: sp.back.x, z: sp.back.z - 0.2, r: 0.75, style: 'door', color: 0x9aa8b8, when: inA('house'), prompt: () => 'Back door — out to the yard', onUse: () => ok() && this._backOut(I) });
      add({ x: sp.garageDoor.x, z: sp.garageDoor.z, r: 0.8, when: inA('house'), prompt: () => 'Door to the garage', onUse: () => ok() && this._goto(I, 'garage') });
      add({ x: sp.garageIn.x, z: sp.garageIn.z, r: 0.8, when: inA('garage'), prompt: () => 'Back into the house', onUse: () => ok() && this._goto(I, 'house', sp.garageDoor) });
      add({ x: sp.rollup.x, z: sp.rollup.z, r: 1.6, inVehicle: true, when: () => inA('garage')() && P.inVehicle, prompt: () => 'Open the garage door and drive out', onUse: () => this._driveOut(I) });
    }
    if (k === 'house') {
      if (I.alarm) add({ x: L.alarm.stand.x, z: L.alarm.stand.z, r: 0.8, when: () => inA('house')() && I.alarm.st !== 'off' && I.alarm.st !== 'done', prompt: () => I.alarm.st === 'entry' ? `Alarm keypad — ${Math.ceil(I.alarm.t)} s` : 'Alarm keypad', onUse: () => ok() && this._keypad(I) });
      if (I.alarm && I.alarm.note) add({ x: sp.kitchen.x, z: sp.kitchen.z, r: 0.8, when: () => inA('house')() && !I.noteRead, prompt: () => 'A note on the fridge', onUse: () => { I.noteRead = true; help(`"Alarm: <b>${I.alarm.code}</b> — DON'T forget again, Gary."`, 6); } });
      if (I.safe) add({ ...L.safe.stand, r: 0.85, when: () => inA('house')() && !I.safe.looted, prompt: () => I.safe.open ? 'Empty the safe' : 'Wall safe in the closet', onUse: () => ok() && this._safe(I) });
      if (!I.shell) this._garageCar(I);
    }
    if (k === 'warehouse') { if (I.safe) add({ ...L.safe.stand, r: 0.9, when: () => this.cur === I && !I.safe.looted, prompt: () => I.safe.open ? 'Empty the safe' : 'Office safe', onUse: () => ok() && this._safe(I) }); }
    if (k === 'church') {
      add({ ...sp.candles, r: 0.9, when: inA('main'), prompt: () => 'Light a candle — $1', onUse: () => ok() && this._candle(I) });
      add({ ...sp.confess, r: 0.9, when: inA('main'), prompt: () => 'Confession', onUse: () => ok() && this._confess(I) });
      add({ ...sp.poorbox, r: 0.8, when: () => inA('main')() && !I.box, prompt: () => 'The poor box', onUse: () => ok() && this._poorbox(I) });
    }
    if (k === 'firestation') { add({ ...sp.axe, r: 0.9, when: () => inA('main')() && !I.axe, prompt: () => 'Fire axe (in case of emergency)', onUse: () => ok() && this._axe(I) }); }
    if (k === 'garage') add({ x: sp.front.x, z: sp.front.z + 1.0, r: 3.0, inVehicle: 'only', when: () => inA('deck0')() && P.inVehicle, prompt: () => 'Drive out to the street', onUse: () => this._driveOutGarage(I) });
    if (k === 'garage') for (let lv = 0; lv < 3; lv++) { const R2 = sp['ramp' + lv]; if (lv < 2) add({ x: R2.up.x, z: R2.up.z, r: 2.0, inVehicle: true, when: () => inA('deck' + lv)(), prompt: () => `Ramp up to level ${lv + 2}`, onUse: () => this._deck(I, lv + 1) }); if (lv > 0) add({ x: R2.down.x, z: R2.down.z, r: 2.0, inVehicle: true, when: () => inA('deck' + lv)(), prompt: () => `Ramp down to level ${lv}`, onUse: () => this._deck(I, lv - 1) }); }
    // loot
    for (const l of I.loot || []) add({ x: l.x, z: l.z, r: 0.8, when: () => this.cur === I && !l.taken && this._inArea(I, l), prompt: () => ({ tv: 'Unplug the TV', laptop: 'Take the laptop', jewelbox: 'Go through the jewellery box', stash: `Check ${l.label}`, tech: 'Load ' + l.label, meds: 'Load ' + l.label }[l.type] || 'Take it'), onUse: () => ok() && this._channel(I, l.type === 'tv' ? 'UNPLUGGING' : 'SEARCHING', l.type === 'tv' || l.type === 'tech' ? 2.6 : 1.6, () => this._take(I, l)) });
  }
  _inArea(I, p) { const A = I.L.areas[I.area]; return A && p.x > A.x0 - 0.5 && p.x < A.x1 + 0.5 && p.z > A.z0 - 0.5 && p.z < A.z1 + 0.5; }
  async _floorMenu(I, fromHall = false) {
    const S = G.shops, n = Math.min(12, I.spec.floors); const opts = [];
    // in place the floors upstairs are only there where the building has room for their corridor
    if (I.shell && !fromHall && !aptOk(I.e, 2)) { help(I.L.spots.lift ? 'The elevator is out of order.' : 'The stairwell door is chained shut.', 3); return; }
    if (fromHall) opts.push({ label: 'Ground floor — the lobby', hint: '' }); for (let f = 2; f <= Math.max(2, n); f++) opts.push({ label: `Floor ${f}`, hint: f === I.spec.floor && I.area === 'hall' ? 'you are here' : `apartments ${f}01–${f}0${I.shell ? aptDoors(I.e) : 8}`, f });
    const i = await S.ui.menu(I.e.name.toUpperCase(), I.L.spots.lift ? 'The elevator smells of somebody\'s dinner.' : 'Six flights of stairs and a broken light on four.', opts);
    if (i < 0 || this.cur !== I) return; const o = opts[i];
    if (!o.f) { this._goto(I, 'lobby', I.L.spots.lift || I.L.spots.stairs); return; }
    this._goto(I, 'hall', null, { floor: o.f, unit: null });
  }
  _unitOpen(I, d) { if (!this._unitRoom(I, d)) return false; const r = new RNG(seedOf(I.e.bid) + I.spec.floor * 131 + d.k * 17); return r.chance(0.3); } // a door somebody forgot to lock
  _unitRoom(I, d) { return !I.shell || aptOk(I.e, I.spec.floor, d.k); } // in place: a flat the building has room for (the rest stay shut)
  async _unitDoor(I, d) {
    const S = G.shops, P = G.player, r = new RNG(seedOf(I.e.bid) + I.spec.floor * 131 + d.k * 17); r.chance(0.3);
    const pickable = (r.chance(0.6) || this._unitOpen(I, d)) && this._unitRoom(I, d);
    if (this._unitOpen(I, d)) { this._goto(I, 'flat', null, { unit: d.k }); I.crime = I.night; return; }
    if (I.shell && I.spec.unit === d.k && I.shell.unitDoor && !I.shell.unitDoor.locked) return;
    const opts = [{ label: 'Knock', hint: '' }, { label: 'Pick the lock', hint: !pickable ? 'deadbolted — not this one' : P.items.has('lockpick') ? `${P.itemQty.pick} picks · ${this._pins(I.e)} pins` : 'needs a lockpick set', disabled: !pickable || !P.items.has('lockpick') || P.itemQty.pick <= 0 }];
    const i = await S.ui.menu('APARTMENT ' + d.num, pickable ? 'A cheap lock and a peephole.' : 'Two deadbolts and a chain. Somebody has been burgled before.', opts);
    if (i === 0) { G.hud.subtitle('APARTMENT ' + d.num, '"' + pick(BARKS.doorAnswer) + '"', '#e8d8b8', 3); if (G.audio) G.audio.play('door', 0.3); }
    if (i === 1 && this.cur === I) { const q = P.itemQty; const ok = await S.ui.lockpick({ pins: this._pins(I.e), picks: () => q.pick, onBreak: () => { q.pick = Math.max(0, q.pick - 1); } }); if (ok && this.cur === I) { I.crime = true; I.broke = true; this._goto(I, 'flat', null, { unit: d.k }); } }
  }
  _backOut(I) { const e = I.e, P = G.player, r = e.buildingRect; this.leave(true, true); const bz = e.dirZ > 0 ? r.z0 - 1.2 : r.z1 + 1.2; P.teleport((r.x0 + r.x1) / 2 - (r.x1 - r.x0) * 0.25, bz, e.dirZ > 0 ? Math.PI : 0); if (G.audio) G.audio.play('door', 0.4); }
  _garageCar(I) { const L = I.L, r = I.r; if (I.night ? r.chance(0.85) : r.chance(0.5)) for (const s of [L.spots.car, L.spots.car2]) { if (!s) continue; const v = G.vehicles.spawn(r.pick(I.e.big ? ['tempest', 'vesta', 'vireo'] : ['mesa', 'calder', 'brigand']), s.x, s.z, Math.PI, { parked: true, owner: 'parked', locked: false }); if (v) { v.y = 0.06; I.cars.push(v); } } }
  _driveOut(I) { const P = G.player, v = P.vehicle, e = I.e, r = e.buildingRect; if (!v) return; const gx = r.x1 + 2.3, gz = e.dirZ > 0 ? r.z1 + 3.5 : r.z0 - 3.5, yaw = e.dirZ > 0 ? 0 : Math.PI; I.cars = I.cars.filter((c) => c !== v); if (I.night || I.broke) { I.crime = true; I.looted = true; } this.leave(true, true); v.x = gx; v.z = gz; v.y = M.groundHeight(gx, gz); v.yaw = yaw; v.vx = v.vz = 0; if (G.cam) { G.cam.yaw = yaw; G.cam.first = true; } help('You rolled the car out of the garage.', 3); }
  _driveOutGarage(I) { const P = G.player, v = P.vehicle, e = I.e; if (!v) return; I.cars = I.cars.filter((c) => c !== v); this.leave(true, true); const x = e.x + e.dirX * 6, z = e.z + e.dirZ * 6; v.x = x; v.z = z; v.y = M.groundHeight(x, z); v.yaw = Math.atan2(e.dirX, e.dirZ); v.vx = v.vz = 0; if (G.cam) { G.cam.yaw = v.yaw; G.cam.first = true; } }
  _driveIn(I, v) { const L = I.L, s = L.spots.exitDrive || L.spots.front; v.x = s.x; v.z = s.z; v.y = 0.06; v.yaw = Math.PI; v.vx = v.vz = 0; this._area(I, 'deck0'); if (G.cam) { G.cam.yaw = Math.PI; G.cam.first = true; } help('Three levels. The ramps are at the far end.', 3); }
  _deck(I, lv) { const P = G.player, v = P.vehicle, sp = I.L.spots['ramp' + lv], at = lv > (+I.area.slice(4)) ? sp.down : sp.up; P.controlLocked = !v; G.hud.fade(1, 0.2, () => { this._area(I, 'deck' + lv); if (v) { v.x = at.x; v.z = at.z + 2; v.yaw = Math.PI; v.vx = v.vz = 0; if (G.cam) { G.cam.yaw = Math.PI; G.cam.first = true; } } else P.teleport(at.x, at.z + 2, Math.PI, 0); P.controlLocked = false; G.hud.fade(0, 0.3); help(`Level ${lv + 1}`, 1.5); }); }

  // ================================================================ per frame inside
  _inside(dt) {
    const I = this.cur, P = G.player; I.t += dt;
    const pol = G.police; if (pol && pol.level > 0) { const f = this.front(I.e); pol.lastSeen.x = f.x; pol.lastSeen.z = f.z; pol.unseenT = Math.min(pol.unseenT, 3); }
    for (const p of I.npcs) if (p.state === 'scripted' && !p.dead) { p.y = p.homeY; p.ch.y = p.homeY; }
    if (I.chan) { const c = I.chan; c.t += dt; P.vx = P.vz = 0; G.shops.ui.meter('bchan', c.label, c.t / c.T, '', '#9fe38a'); if (c.t >= c.T) { I.chan = null; P.controlLocked = false; try { c.fn(); } catch (err) { console.error(err); } } }
    // residents: the sleepers wake to noise, the ones awake see you and reach for the phone
    if (I.crime || I.broke) for (const p of I.res || []) this._resident(I, p, dt);
    if (I.guard) this._guard(I, dt);
    if (I.alarm && I.alarm.st === 'entry') { I.alarm.t -= dt; G.shops.ui.meter('balarm', 'ENTRY DELAY', I.alarm.t / 20, Math.ceil(I.alarm.t) + ' s', '#ff5a48', I.alarm.t < 6); if (I.alarm.t <= 0) { I.alarm.st = 'bell'; help('<b>The alarm is going off.</b> The whole street is awake.', 4); this._police(I, 0.7, 2); for (const p of I.res) this._wake(I, p); } }
    if (P.sprinting && P.onGround) this._noise(I, 3.5 * dt * 2);
    if (I.e.kind === 'church' && I.e && !I.night && I.t > 1 && !I.greeted) { I.greeted = true; const pr = I.npcs.find((p) => p.bRole === 'priest'); if (pr) say(pr, 'churchPriest'); }
    if (I.e.kind === 'firestation' && !I.greeted && I.t > 1.2) { I.greeted = true; const f = I.npcs.find((p) => p.bRole === 'firefighter' && p.idleAnim !== 'dead'); if (f) say(f, 'firefighter'); }
  }
  _noise(I, amt) { for (const p of I.res || []) if (p.bRole === 'sleeper' && !p.dead && dist2(p.x, p.z, G.player.x, G.player.z) < 49) { p.wakeM = (p.wakeM || 0) + amt; if (p.wakeM > 1) this._wake(I, p); } }
  _wake(I, p) { if (p.dead || p.bRole !== 'sleeper') return; p.bRole = 'res'; p.idleAnim = 'idle'; p.ch.anim = 'idle'; p.homeY = 0; p.y = 0; say(p, 'residentWake', true); p.sawT = 0.8; }
  _resident(I, p, dt) {
    const P = G.player; if (p.dead || p.removed || p.bRole === 'sleeper' || p.bRole === 'cowed') return;
    const d2 = dist2(p.x, p.z, P.x, P.z); if (d2 > 110) return;
    if (!G.col.lineOfSight(p.x, (p.homeY || 0) + 1.5, p.z, P.x, P.y + 1.5, P.z)) return;
    if (P.aiming && G.combat.current().ranged && d2 < 64) { p.bRole = 'cowed'; p.idleAnim = 'cower'; p.homeY = 0; p.y = 0; say(p, 'residentCower', true); return; }
    p.sawT = (p.sawT || 0) + dt; if (p.sawT > 0.6 && !p.called) { p.called = true; p.idleAnim = 'phone'; p.homeY = 0; p.y = 0; say(p, 'residentConfront', true); if (!P.ch.look.mask) I.sawFace = true; setTimeout(() => { if (this.cur === I && !p.dead && p.bRole !== 'cowed') { I.reported = true; this._police(I, 0.9); help('They <b>called the police</b>.', 3); } }, 5000); }
  }
  _guard(I, dt) {
    const g = I.guard, P = G.player; if (g.dead || g.removed) return;
    if (I.guardDown) return;
    if (g.state === 'stand' && !g.alert) { g.patrolT = (g.patrolT || 0) - dt; if (g.patrolT <= 0) { g.patrolT = rand(6, 12); const pt = I.L.spots.patrol[g.patrol++ % I.L.spots.patrol.length]; g.goTo(pt.x, pt.z, false, (q) => q.stand('idle', q.yaw), 0.8); } }
    const d2 = dist2(g.x, g.z, P.x, P.z); if (d2 > 200) return; const fwd = (P.x - g.x) * Math.sin(g.yaw) + (P.z - g.z) * Math.cos(g.yaw);
    if (!g.alert && (fwd > 0 || d2 < 9) && G.col.lineOfSight(g.x, g.y + 1.6, g.z, P.x, P.y + 1.5, P.z)) {
      if (P.aiming && G.combat.current().ranged && d2 < 81) { I.guardDown = true; g.setState('scripted'); g.idleAnim = 'handsup'; g.weapon = 'fists'; g.showWeapon(false); say(g, 'guardGiveUp', true); return; }
      g.alert = true; say(g, 'warehouseGuard', true); I.crime = true; I.reported = true; g.hostile = true; g.attack(P); this._police(I, 1);
    }
  }
  _police(I, mul = 1, stars = 2) { if (I.dispatched && stars <= I.dispatched) return; I.dispatched = stars; const e = I.e, f = this.front(e), resp = { CROWN: 22, VISTA: 30, MIDTOWN: 30, AZURE: 36, EASTBROOK: 44, NARROWS: 58, IRONSIDE: 52, DOCKS: 62 }[e.district] || 40; G.police.respondTo(f.x, f.z, Math.max(8, resp * mul), stars, { label: e.name }); }
  _channel(I, label, secs, fn) { if (I.chan) return; I.chan = { label, t: 0, T: secs, fn }; G.player.controlLocked = true; this._noise(I, 0.25); }
  _take(I, l) {
    const S = G.shops, P = G.player, items = [], R = I.r; let cash = 0;
    if (l.type === 'tv') items.push({ type: 'tech', name: pick(['55" television', 'Curved TV', 'Smart TV (still in the wall bracket)']), value: Math.round(rand(300, 900) / 10) * 10, w: 3.5 });
    else if (l.type === 'laptop') items.push({ type: 'tech', name: pick(LOOT.tech.names), value: Math.round(rand(500, 1400) / 10) * 10, w: LOOT.tech.w });
    else if (l.type === 'jewelbox') { for (let k = 0; k < randInt(1, 3); k++) { const t = chance(0.7) ? 'jewel' : 'watch'; items.push({ type: t, name: pick(LOOT[t].names), value: Math.round(rand(200, 1800) * (I.e.big || I.e.district === 'VISTA' || I.e.district === 'CROWN' ? 2 : 1) / 10) * 10, w: LOOT[t].w }); } }
    else if (l.type === 'stash') cash = Math.round(rand(60, 900) * (I.e.big ? 2 : 1) / 10) * 10;
    else if (l.type === 'tech' || l.type === 'meds') for (let k = 0; k < 2; k++) items.push({ type: l.type, name: pick(LOOT[l.type].names), value: Math.round(rand(l.type === 'tech' ? 600 : 900, l.type === 'tech' ? 1600 : 2600) / 10) * 10, w: LOOT[l.type].w });
    const w = items.reduce((a, x) => a + x.w, 0) + cash * LOOT.cash.w; if (!S._fits(w)) return;
    l.taken = true; I.looted = true; I.crime = true; P.loot.cash += cash; for (const x of items) P.loot.items.push(x);
    G.hud.pickupText(cash ? `+${fmtMoney(cash)} (hot)` : items.map((x) => x.name).join(', ')); if (G.audio) G.audio.play(cash ? 'cash' : 'pickup', 0.6); void R;
  }
  async _safe(I) {
    const S = G.shops, s = I.safe, P = G.player; if (s.open) { if (s.looted) return; const items = I.e.kind === 'house' ? [{ type: 'jewel', name: pick(LOOT.jewel.names), value: Math.round(rand(1200, 4800) / 10) * 10, w: LOOT.jewel.w }, { type: 'docs', name: pick(LOOT.docs.names), value: Math.round(rand(400, 1800) / 10) * 10, w: LOOT.docs.w }] : [{ type: 'docs', name: pick(LOOT.docs.names), value: Math.round(rand(600, 2400) / 10) * 10, w: LOOT.docs.w }]; if (!S._fits(s.cash * LOOT.cash.w + items.reduce((a, x) => a + x.w, 0))) return; s.looted = true; I.looted = true; P.loot.cash += s.cash; for (const x of items) P.loot.items.push(x); G.hud.pickupText(`+${fmtMoney(s.cash)} · ${items.length} valuables (hot)`); if (G.audio) G.audio.play('cash', 0.7); return; }
    const it = P.items; const i = await S.ui.menu('SAFE', 'A small fire safe with a dial.', [{ label: 'Crack the dial', hint: `${s.combo.length} numbers · listen for the wheels` }, { label: 'Drill it', hint: it.has('drill') ? '~25 s · noisy' : 'needs a cordless drill', disabled: !it.has('drill') }]);
    if (this.cur !== I) return;
    if (i === 0) { const ok = await S.ui.dial({ combo: s.combo, tol: 1 + (G.venues && G.venues.perk('dial') ? 1 : 0), sub: 'Turn slowly. Feel for the clunk.', onTick: () => {} }); if (ok && this.cur === I) { s.open = true; I.crime = true; SFX.safeOpen(); G.economy.addRep(3); help('<b>The safe is open.</b>', 3); } }
    else if (i === 1) { this._noise(I, 2); this._channel(I, 'DRILLING', 25, () => { s.open = true; I.crime = true; SFX.gate(); this._noise(I, 2); }); }
  }
  async _keypad(I) {
    const S = G.shops, a = I.alarm, P = G.player; const opts = [{ label: 'Enter a code', hint: I.noteRead ? 'you know it: ' + a.code : 'three tries' }, { label: 'Cut the wires', hint: P.items.has('cutters') ? 'wire cutters' : 'needs wire cutters', disabled: !P.items.has('cutters') }];
    const i = await S.ui.menu('ALARM KEYPAD', a.st === 'entry' ? `<span style="color:#ffd23d">Entry delay: ${Math.ceil(a.t)} s</span>` : 'It\'s screaming.', opts);
    if (this.cur !== I) return;
    if (i === 0) { const code = await S.ui.keypad({ known: I.noteRead ? a.code : null, len: 4, sub: '' }); if (code === a.code) { a.st = 'off'; SFX.good(); help('<b>Disarmed.</b>', 3); } else if (code != null) { a.wrong = (a.wrong || 0) + 1; SFX.bad(); if (a.wrong >= 3) a.t = 0.01; } }
    else if (i === 1) { const r = await S.ui.wires({ wires: ['#d81c1c', '#1c1c1c', '#2a6ad8', '#2fa852', '#f0c828', '#f0f0f0'].map((c) => ({ col: c })), perm: [0, 1, 2, 3, 4, 5].sort(() => Math.random() - 0.5), labels: ['12V+', 'GND', 'TMP', 'Z1', 'Z2', 'SIR'], cut: ['Z1', 'SIR'], bad: ['TMP', '12V+'], timer: () => `Entry delay: ${Math.ceil(a.t)} s` }); if (r === 'ok') { a.st = 'off'; SFX.good(); help('<b>Bypassed.</b>', 3); } else if (r === 'bad') a.t = 0.01; }
  }
  _candle(I) { const P = G.player; if (P.money < 1) return; G.economy.spend(1); P.heal(15); G.hud.pickupText('A small flame. +15 health'); const pr = I.npcs.find((p) => p.bRole === 'priest'); if (pr && chance(0.5)) say(pr, 'churchPriest'); }
  _confess(I) { this._channel(I, 'CONFESSING', 6, () => { const S = G.shops; this.stats.confessions++; const pr = I.npcs.find((p) => p.bRole === 'priest'); G.hud.subtitle('THROUGH THE SCREEN', '"' + pick(BARKS.confessor) + '"', '#e8d8b8', 5); if (G.police.level > 0 && G.police.level <= 2) G.police.clear(); if (S.ident && chance(0.5)) { S.ident = null; G.hud.notify('ABSOLVED', 'Somebody at the precinct lost the file. Divine intervention, or a clerical error.', 'info', 6); } void pr; }); }
  _poorbox(I) { I.box = true; const n = randInt(12, 80); G.economy.earn(n, 'The poor box'); const pr = I.npcs.find((p) => p.bRole === 'priest'); if (pr) say(pr, 'churchTheft', true); }
  _axe(I) { I.axe = true; G.combat.give('bat', 1); G.hud.pickupText('Fire axe (it swings like a bat)'); const f = I.npcs.find((p) => p.bRole === 'firefighter' && p.idleAnim !== 'dead'); if (f) say(f, 'firefighter', true); }

  // ================================================================ saves
  serialize() { const out = {}; const now = G.sky.dayCount * 24; for (const id in this.state) if (this.state[id].robbedUntil > now) out[id] = this.state[id]; return { v: 1, st: out, stats: this.stats }; }
  deserialize(d) { this.reset(); if (!d || d.v !== 1) return; this.state = d.st || {}; Object.assign(this.stats, d.stats || {}); }
}
void clamp; void rand;
