// Every shop in Port Valencia, from the story's Iron Sights and VOLT Atelier to the bodega under a flickering sign:
// opening hours, a counter to buy from, and everything behind the STAFF ONLY door. Hold-ups (intimidation, the
// register, the clerk's temperament, the panic button), the safe (code, dial, drill, charge), the alarm (code, wires,
// jammer, smashing it; entry delays and motion sensors at night), CCTV that identifies you unless you mask up or take
// the recorder, the PVPD response, loot that has to be laundered or fenced, and shops that close after a robbery and
// come back with more security.
import * as THREE from 'three';
import { G } from '../g.js';
import * as M from '../world/map.js';
import { POI } from '../world/map.js';
import { world, MATS } from '../world/city.js';
import { KINDS, districtInfo, NAMES, TOOLS, LOOT, CAPACITY, CATALOG, CLOTHES_TIER, POI_CLOTHES, TEMPER } from './shopdata.js';
import { ShopInterior, seedOf, OX as SOX, OZ as SOZ } from '../world/shopint.js';
import { paintDyn, paintPanel, paintSafe, paintClosed } from '../world/shopatlas.js';
import { ShopUI } from '../ui/shopui.js';
import * as GL from '../ui/glyphs.js';
import { SFX, LOOPS, falloff } from './shopsfx.js';
import { WEAPONS } from '../entities/combat.js';
import { gunCounter } from '../ui/workshop.js';
import { OUTFITS } from '../entities/player.js';
import { randomLook } from '../entities/character.js';
import { BARKS } from '../entities/peds.js';
import { entranceShopKind } from './buildings.js';
import { TOWER_LOGOS } from '../world/textures.js';
import { planShop, shopProvider } from './inplace.js';
import { RNG, clamp, rand, randInt, pick, chance, dist2, wrapAngle, fmtMoney, fmtTime } from '../util.js';

const POI_SHOPS = { store1: 'store', store2: 'store', store3: 'store', store4: 'store', store5: 'store', gun1: 'gunshop', gun2: 'gunshop', gun3: 'gunshop', gun4: 'gunshop', gun5: 'gunshop', gun6: 'gunshop', gun7: 'gunshop', gun8: 'gunshop', cloth1: 'clothes', cloth2: 'clothes', cloth3: 'clothes', jewel: 'jeweller', cafe: 'cafe', rosa: 'diner' };
const ALIAS = { jewelry: 'jeweller', jeweler: 'jeweller', guns: 'gunshop', gun: 'gunshop', clothing: 'clothes', boutique: 'clothes', deli: 'bodega', minimart: 'bodega', convenience: 'store', coffee: 'cafe', pub: 'bar', nails: 'salon', drugstore: 'pharmacy', lobby: 'hotel', fuel: 'gas', showroom: 'dealer', bookshop: 'books', fitness: 'gym' };
// the world's shopfront kinds (facade.js SHOP_KINDS) and what is really behind each door: the sign decides between a bank,
// a check-cashing window and an office; between a hotel, a cinema and a tower lobby; and some bars in the nightlife
// districts are clubs
const CLUB_SHARE = { AZURE: 0.5, NARROWS: 0.3, MIDTOWN: 0.3, CROWN: 0.35 };
export function resolveKind(e) {
  const k = e.worldKind || e.kind, n = (e.name || '').toUpperCase();
  if (k === 'office') return /BANK/.test(n) ? 'bank' : /CHECK CASH|CASH 4|QUICK CASH/.test(n) ? 'cashing' : 'office';
  if (k === 'lobby') return /CINEMA|RIALTO/.test(n) ? 'cinema' : /TOWER|TRUST|GROUP|CAPITAL/.test(n) ? 'corporate' : 'hotel';
  if (k === 'bar' && !e.poi && (seedOf(e.id + ':club') % 1000) / 1000 < (CLUB_SHARE[e.district] || 0)) return 'club';
  if (KINDS[k]) return k;
  return ALIAS[k] || 'store';
}
const ROSA = { skin: 0xc68a5c, hair: 0x9a9a98, shirt: 0xf0e8d8, jacket: 0xc8463c, pants: 0x4a2a2a, female: true, longHair: false, height: 0.94, hat: 0, hairStyle: 'bun' };
const GUARD_LOOK = { shirt: 0x4a4e56, pants: 0x1c1e24, jacket: 0, hat: 0x1c1e24, hatStyle: 'cap', badge: true, belt: 0x101012, duty: true, top: 'shirt', tucked: true, boots: true, sleeves: true, glasses: 0, dress: false, skirt: 0, pack: 0 };
const WIRE_COLS = ['#d81c1c', '#1c1c1c', '#2a6ad8', '#2fa852', '#f0c828', '#f0f0f0'];
const WIRE_LABELS = ['12V+', 'GND', 'TMP', 'Z1', 'Z2', 'SIR'];
const CELL = 80;
const abs = () => (G.sky ? G.sky.dayCount * 24 + G.sky.hour : 0);
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s'&-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/'S\b/g, "'s").replace(/24\/7/, '24/7');
const help = (t, d = 4) => G.hud && G.hud.help(t, d);
const _v = new THREE.Vector3();

export class Shops {
  constructor(scene) {
    this.scene = scene; this.list = []; this.byId = new Map(); this.byPoi = new Map(); this.grid = new Map(); this.state = {}; this.cur = null; this._int = null;
    this.ui = new ShopUI();
    this.stats = this._zeroStats(); this.stash = []; this.tips = {}; this.ident = null; this.pend = []; this.acc = {}; this.look = null; this.stockMem = {};
    this.backGrid = new Map(); this._bi = 0;
    this.scanT = 0; this.kitT = 0; this.near = []; this.cleanT = 0; this.post = null; this.regen = null; this.scout = false; this.lastCrime = null; this.preJam = null; this.px = 0; this.pz = 0; this.lastDay = -1; this.lastOutfit = null;
    this._buildRegistry(); this._doorMarkers(); this._blips(); try { this._gunSigns(); } catch (err) { console.error(err); }
  }
  _zeroStats() { return { holdups: 0, burglaries: 0, safes: 0, cams: 0, alarms: 0, dvrs: 0, stolen: 0, fenced: 0, ident: 0, bought: 0 }; }
  get int() { return this._int || (this._int = new ShopInterior(this.scene)); }
  // the player is in the active shop (in place: standing inside its room; remote: entered it)
  get inside() { const I = this.cur, P = G.player; return !!(I && P && P.interior && P.interior.shopI === I); }
  // the shop's room is built inside its building (inworld.js); false for doors that have no room in place
  inWorld(e) { return !!(G.inworld && G.inworld.enabled && e && !e._noInWorld && planShop(e)); }

  // ================================================================ registry
  _buildRegistry() {
    const add = (e) => {
      if (e && e.poi) e.id = e.poi; // story shops keep their POI id (saves and scripts refer to them by it)
      if (!e || !e.id || this.byId.has(e.id)) return;
      e.worldKind = e.worldKind || e.kind; e.kind = resolveKind(e);
      if (!e.name) e.name = new RNG(seedOf(e.id)).pick(NAMES[e.kind]);
      if (!e.district) { const d = M.districtAt(e.x, e.z); e.district = d ? d.id : 'MIDTOWN'; }
      const l = Math.hypot(e.dirX, e.dirZ) || 1; e.dirX /= l; e.dirZ /= l; e.yaw = Math.atan2(e.dirX, e.dirZ);
      this.list.push(e); this.byId.set(e.id, e); if (e.poi) this.byPoi.set(e.poi, e); const k = this._cell(e.x, e.z); let a = this.grid.get(k); if (!a) { a = []; this.grid.set(k, a); } a.push(e);
    };
    const ws = world.shopDoors || [], poiSeen = new Set(ws.filter((d) => d.poi).map((d) => d.poi));
    for (const d of ws) add({ ...d });
    // office-block doors and tower lobbies are shops too: a security desk, turnstiles and the floors upstairs, or a hotel
    for (const d of world.entrances || []) { const k = entranceShopKind(d); if (!k) continue; const r = new RNG(seedOf(d.id)); add({ ...d, kind: k, worldKind: k, entrance: true, name: k === 'hotel' ? r.pick(['HOTEL MIRAMAR', 'THE SEAFARER', 'CASA AZUL HOTEL', 'THE PALMS']) : d.kind === 'lobby' ? r.pick(TOWER_LOGOS) + ' TOWER' : r.int(100, 990) + ' ' + (M.streetAt(d.x + d.dirX * 8, d.z + d.dirZ * 8) || 'Exchange St').toUpperCase() }); }
    for (const id in POI_SHOPS) { if (poiSeen.has(id)) continue; const p = POI[id]; if (!p) continue; add({ id, x: p.door.x, z: p.door.z, dirX: p.dir.x, dirZ: p.dir.z, w: 1.9, kind: POI_SHOPS[id], name: titleCase(p.name), district: p.block && p.block.district ? p.block.district.id : null, buildingRect: { x0: p.rect.x0, z0: p.rect.z0, x1: p.rect.x1, z1: p.rect.z1 }, alley: null, poi: id }); }
  }
  _cell(x, z) { return Math.floor(x / CELL) + Math.floor(z / CELL) * 1000; }
  nearby(x, z, r, out = []) { out.length = 0; const c0 = Math.floor((x - r) / CELL), c1 = Math.floor((x + r) / CELL), d0 = Math.floor((z - r) / CELL), d1 = Math.floor((z + r) / CELL); for (let j = d0; j <= d1; j++) for (let i = c0; i <= c1; i++) { const a = this.grid.get(i + j * 1000); if (a) for (const e of a) if (Math.abs(e.x - x) < r && Math.abs(e.z - z) < r) out.push(e); } return out; }
  // back doors are indexed by where they are (a deep building can put the alley far from the front door)
  _indexBacks(n) { for (let k = 0; k < n && this._bi < this.list.length; k++) { const e = this.list[this._bi++], b = this.back(e); if (!b) continue; const c = this._cell(b.ex, b.ez); let a = this.backGrid.get(c); if (!a) { a = []; this.backGrid.set(c, a); } a.push(e); } }
  nearbyBack(x, z, r, out) { const c0 = Math.floor((x - r) / CELL), c1 = Math.floor((x + r) / CELL), d0 = Math.floor((z - r) / CELL), d1 = Math.floor((z + r) / CELL); for (let j = d0; j <= d1; j++) for (let i = c0; i <= c1; i++) { const a = this.backGrid.get(i + j * 1000); if (a) for (const e of a) if (!out.includes(e)) out.push(e); } return out; }
  handles(poiId) { return !!POI_SHOPS[poiId] && this.byPoi.has(poiId); }
  poiShop(poiId) { return this.byPoi.get(poiId) || null; }
  // shops with their own door marker from interiors.js (POI kinds) are not given a pooled one
  _hasPoiMarker(e) { return !!(e.poi && POI[e.poi] && POI[e.poi].kind); }
  // the back door: on a face of the building away from the street, with room to stand outside it
  back(e) {
    if (e._back !== undefined) return e._back;
    if (this.inWorld(e)) { e._back = planShop(e).back; return e._back; }
    let res = null; const r = e.buildingRect;
    if (r) {
      const fx = Math.round(e.dirX), fz = Math.round(e.dirZ);
      const faces = [{ nx: 0, nz: -1, a: [r.x0, r.z0], b: [r.x1, r.z0] }, { nx: 0, nz: 1, a: [r.x0, r.z1], b: [r.x1, r.z1] }, { nx: -1, nz: 0, a: [r.x0, r.z0], b: [r.x0, r.z1] }, { nx: 1, nz: 0, a: [r.x1, r.z0], b: [r.x1, r.z1] }].filter((f) => !(f.nx === fx && f.nz === fz));
      if (e.alley) faces.sort((p, q) => dist2(e.alley.x, e.alley.z, (p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2) - dist2(e.alley.x, e.alley.z, (q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2));
      else faces.sort((p, q) => (p.nx * fx + p.nz * fz) - (q.nx * fx + q.nz * fz));
      for (const f of faces) {
        const len = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]); if (len < 3) continue; const ux = (f.b[0] - f.a[0]) / len, uz = (f.b[1] - f.a[1]) / len;
        const ref = e.alley || e, t0 = clamp((ref.x - f.a[0]) * ux + (ref.z - f.a[1]) * uz, 1.4, len - 1.4);
        for (const off of [0, 2, -2, 4, -4, 7, -7, 11, -11, 16, -16]) {
          const t = t0 + off; if (t < 1.2 || t > len - 1.2) continue;
          const wx = f.a[0] + ux * t, wz = f.a[1] + uz * t, ox = wx + f.nx * 0.9, oz = wz + f.nz * 0.9;
          if (G.col.pointBlocked(ox, oz, 0.4, 0.3, 1.7) || G.col.pointBlocked(wx + f.nx * 1.5, wz + f.nz * 1.5, 0.3, 0.3, 1.7)) continue;
          if (M.groundHeight(ox, oz) < -0.2) continue;
          res = { x: wx, z: wz, nx: f.nx, nz: f.nz, ex: wx + f.nx * 1.1, ez: wz + f.nz * 1.1, yaw: Math.atan2(f.nx, f.nz), tx: ux, tz: uz }; break;
        }
        if (res) break;
      }
    }
    e._back = res; return res;
  }
  front(e) { return { x: e.x + e.dirX * 1.6, z: e.z + e.dirZ * 1.6, yaw: e.yaw }; }
  park(e) { // the kerb in front of the door, for the responding cruiser
    const S = M.SIDEWALK + 1.4; let x = e.x + e.dirX * S, z = e.z + e.dirZ * S; const tx = -e.dirZ, tz = e.dirX;
    for (const o of [0, 7, -7, 13, -13]) { const px = x + tx * o, pz = z + tz * o; if (G.vehicles.isClear(px, pz, 3)) { x = px; z = pz; break; } }
    return { x, z, yaw: Math.atan2(tx, tz) };
  }

  // ================================================================ state, profile, hours
  st(e) { const id = e.id || e; return this.state[id] || (this.state[id] = { sec: 0, closedUntil: 0, sawFace: false, safeEmpty: false, robCount: 0, upgrade: false, regEmpty: 0 }); }
  _reopen(e, st) { if (st.upgrade && st.closedUntil <= abs()) { st.upgrade = false; st.sec = Math.min(3, st.sec + 1); st.safeEmpty = false; } }
  // deterministic per shop and security level: who works here and what they know
  profile(e, st) {
    const K = KINDS[e.kind], r = new RNG(seedOf(e.id) + st.sec * 7919 + 13);
    const tw = e.kind === 'gunshop' ? { coop: 1, nervous: 1, sly: 2, hero: 6 } : e.kind === 'jeweller' ? { coop: 2, nervous: 2, sly: 5, hero: 1 } : { coop: 4, nervous: 2.5, sly: 2 + st.sec, hero: 1.5 + st.sec * 0.8 };
    let tot = 0; for (const k in tw) tot += tw[k]; let x = r.next() * tot, temper = 'coop'; for (const k in tw) { x -= tw[k]; if (x <= 0) { temper = k; break; } }
    const code4 = () => String(r.int(1000, 9999)), combo = []; const nc = st.sec >= 2 ? 4 : 3; for (let i = 0; i < nc; i++) { let v; do { v = r.int(4, 96); } while (combo.some((c) => Math.abs(c - v) < 8)); combo.push(v); }
    const knows = r.pick(['code', 'code', 'manager', 'manager', 'note', st.sec >= 2 ? 'timelock' : 'manager']);
    return { temper, alarm: code4(), combo, knows, knowsAlarm: r.chance(0.6), note: r.chance(0.55 - st.sec * 0.12) ? r.pick(['alarm', 'safe', 'both']) : null, timeLock: st.sec >= 2, guard: r.chance(Math.min(0.95, K.guard + st.sec * 0.3)), camN: clamp(r.int(K.cams[0], K.cams[1]) + st.sec, 2, 5), clerk2: (K.w[1] >= 13 && r.chance(0.4)) || st.sec >= 3, mgr: r.chance(0.45 + st.sec * 0.1), pins: 4 + Math.min(2, st.sec) };
  }
  hours(e) { if (e.poi === 'rosa') return [6, 23]; if (e.poi === 'cafe') return [6, 19]; return KINDS[e.kind].hours; }
  hoursText(e) { const [o, c] = this.hours(e); if (o === 0 && c === 24) return 'Open 24 hours'; const f = (h) => String(h % 24).padStart(2, '0') + ':00'; return `${f(o)} – ${f(c)}`; }
  isOpen(e, hour = G.sky ? G.sky.hour : 12) {
    const st = this.st(e); if (st.closedUntil > abs()) return false;
    if (e.poi && G.missions && G.missions.active) return true; // the story never waits for opening time
    const [o, c] = this.hours(e); if (c > 24) return hour >= o || hour < c - 24; return hour >= o && hour < c;
  }
  frontPrompt(id) { const e = this.byPoi.get(id) || this.byId.get(id) || id; if (!e) return ''; const st = this.st(e); if (st.closedUntil > abs()) return `${e.name} — sealed by police tape`; if (!this.isOpen(e)) return `${e.name} — closed · ${this.hoursText(e)}`; return 'Enter ' + e.name; }

  // ================================================================ outside: door markers, blips, exterior kits
  _doorMarkers() {
    this.fm = []; this.bm = [];
    for (let i = 0; i < 3; i++) { const m = { x: 0, z: -9999, r: 1.3, style: 'door', color: 0xffd23d, shop: null }; m.when = () => !!m.shop && !G.player.interior && G.mode === 'play'; m.prompt = () => this.frontPrompt(m.shop); m.onUse = () => this.useFront(m.shop); G.markers.add(m); this.fm.push(m); }
    for (let i = 0; i < 2; i++) { const m = { x: 0, z: -9999, r: 1.1, style: 'door', color: 0x9aa8b8, shop: null }; m.when = () => !!m.shop && !G.player.interior && G.mode === 'play'; m.prompt = () => this._backPrompt(m.shop); m.onUse = () => this.useBack(m.shop); G.markers.add(m); this.bm.push(m); }
  }
  // radar icons for the nearest shops (pooled: the registry has thousands)
  _blips() { this.bl = []; this.blT = 0; for (let i = 0; i < 18; i++) { const m = { x: 0, z: -9999, r: 0.01, style: 'hidden', shop: null, blip: { type: 'store', glyph: '$', color: '#8fd0ff' } }; m.when = () => !!m.shop && !G.player.interior; G.markers.add(m); this.bl.push(m); } }
  _blipTick(dt) {
    this.blT -= dt; if (this.blT > 0) return; this.blT = 1; const P = G.player, L = this.nearby(P.x, P.z, 120, this._bln || (this._bln = [])).filter((e) => !this._hasPoiMarker(e));
    L.sort((a, b) => dist2(a.x, a.z, P.x, P.z) - dist2(b.x, b.z, P.x, P.z));
    this.bl.forEach((m, i) => { const e = L[i]; m.shop = e || null; if (!e) return; const f = this.front(e), K = KINDS[e.kind]; m.x = f.x; m.z = f.z; m.blip.glyph = K.glyph; m.blip.color = this.isOpen(e) ? K.color : '#6a6e74'; });
  }
  _backPrompt(e) { if (!e) return ''; const P = G.player; const has = P.items && (P.items.has('lockpick') && P.itemQty.pick > 0 || P.items.has('crowbar')); return `${e.name} — back door` + (has ? '' : ' · locked'); }
  _outside(dt) {
    const P = G.player; this.scanT -= dt;
    if (this.scanT <= 0) {
      this.scanT = 0.2; const L = this.nearbyBack(P.x, P.z, 40, this.nearby(P.x, P.z, 60, this.near)), fr = [], bk = [];
      if (!P.inVehicle) for (const e of L) {
        if (!this._hasPoiMarker(e)) { const f = this.front(e), d = dist2(f.x, f.z, P.x, P.z); if (d < 14) fr.push([d, e, f]); }
        const b = this.back(e); if (b) { const d = dist2(b.ex, b.ez, P.x, P.z); if (d < 12) bk.push([d, e, b]); }
      }
      fr.sort((a, b) => a[0] - b[0]); bk.sort((a, b) => a[0] - b[0]);
      this.fm.forEach((m, i) => { const q = fr[i]; m.shop = q ? q[1] : null; if (q) { m.x = q[2].x; m.z = q[2].z; m.y = M.groundHeight(m.x, m.z); m.color = this.isOpen(q[1]) ? 0xffd23d : 0x8a8a8a; } });
      this.bm.forEach((m, i) => { const q = bk[i]; m.shop = q ? q[1] : null; if (q) { m.x = q[2].ex; m.z = q[2].ez; m.y = M.groundHeight(m.x, m.z); } });
      this._kits(L);
      if (G.venues) G.venues.outside(0.2, L);
    }
    // the exterior camera over the back door keeps rolling for a few seconds after you come out
    const ps = this.post; if (ps && this.ui.recOn === 'ALLEY CAM') this.ui.recOn = null; if (ps) { ps.t -= dt; if (ps.t <= 0 || P.interior) this.post = null; else if (!ps.dvrGone && ps.camAlive) { const b = ps.b, cx = b.x + b.nx * 0.25 + b.tx * 0.8, cz = b.z + b.nz * 0.25 + b.tz * 0.8, cy = 3.0; const dx = P.x - cx, dz = P.z - cz, d = Math.hypot(dx, dz); if (d < 11 && (dx * b.nx + dz * b.nz) / (d || 1) > 0.3 && G.col.lineOfSight(cx + b.nx * 0.3, cy, cz + b.nz * 0.3, P.x, P.y + 1.5, P.z)) { this.ui.recOn = 'ALLEY CAM'; const facing = (-dx * Math.sin(P.yaw) - dz * Math.cos(P.yaw)) / (d || 1) > -0.2; if (facing && !P.ch.look.mask) { ps.tape += dt; if (ps.tape > 1.3 && !ps.done) { ps.done = true; if (ps.reported) this.identify(ps.shop, 'the alley camera'); else this.pend.push({ id: ps.shop.id, at: this._nextOpen(ps.shop), kind: 'tape' }); } } } } }
  }
  _kits(L) {
    const P = G.player, I = this.int; if (!this._int && !L.length) return;
    const closed = [], backs = [];
    for (const e of L) { const d = dist2(e.x, e.z, P.x, P.z); if (d < 45 && !this.isOpen(e)) closed.push([d, e]); const b = this.back(e); if (b) { const db = dist2(b.x, b.z, P.x, P.z); if (db < 35) backs.push([db, e, b]); } }
    closed.sort((a, b) => a[0] - b[0]); backs.sort((a, b) => a[0] - b[0]);
    if (!closed.length && !backs.length && !this._kitsOn) return; this._kitsOn = closed.length + backs.length > 0;
    I.frontKits.forEach((k, i) => { const q = closed[i]; k.root.visible = !!q && !P.interior; if (!q) return; const e = q[1], st = this.st(e), sealed = st.closedUntil > abs(); const off = e.poi ? 0.48 : 0.06; k.root.position.set(e.x + e.dirX * off, M.groundHeight(e.x + e.dirX * 1.5, e.z + e.dirZ * 1.5), e.z + e.dirZ * off); k.root.rotation.set(0, e.yaw, 0); k.tape.visible = sealed; k.shutter.visible = true; if (i === 0 && this._closedFor !== e.id) { this._closedFor = e.id; paintClosed(sealed ? 'POLICE INVESTIGATION' : 'CLOSED', sealed ? 'Reopening tomorrow' : this.hoursText(e)); } });
    I.backKits.forEach((k, i) => { const q = backs[i]; k.root.visible = !!q && !P.interior; const c = I.extCams[i]; c.root.visible = !!q && !P.interior; if (!q) return; const b = q[2], e = q[1], y = M.groundHeight(b.ex, b.ez), real = !!(G.inworld && G.inworld.shellFor(shopProvider.key(e)) && G.inworld.shellFor(shopProvider.key(e)).ready); k.slab.visible = !real; if (k.handle) k.handle.visible = !real; k.root.position.set(b.x + b.nx * 0.03, y, b.z + b.nz * 0.03); k.root.rotation.set(0, b.yaw, 0); const st = this.st(e); c.root.position.set(b.x + b.nx * 0.25 + b.tx * 0.8, y + 2.95, b.z + b.nz * 0.25 + b.tz * 0.8); c.root.lookAt(b.ex + b.nx * 4, y + 0.8, b.ez + b.nz * 4); c.led.visible = !st.extCamDead && Math.sin(G.time * 4) > -0.6; c.root.rotation.z = st.extCamDead ? 0.6 : 0; c.shop = e; });
  }
  _nextOpen(e) { const [o] = this.hours(e); const a = abs(), day = Math.floor(a / 24); let t = day * 24 + o; if (t <= a) t += 24; return t; }

  // ================================================================ doors from the street
  useFront(e) {
    const P = G.player; if (!e || P.controlLocked || this.ui.open || P.inVehicle) return;
    if (G.police.level >= 2) { help('Not with the cops on your tail. <b>Lose the heat</b> first.', 3); return; }
    if (G.venues && G.venues.frontDoor(e)) return;
    const st = this.st(e); this._reopen(e, st);
    if (!this.isOpen(e)) { const sealed = st.closedUntil > abs(); help(sealed ? `<b>${e.name}</b> is sealed with police tape. It reopens tomorrow — the back door is round the side.` : `<b>${e.name}</b> is closed (${this.hoursText(e)}). The staff entrance is round the back.`, 5); SFX.bad(); return; }
    if (this.inWorld(e)) { const s = G.inworld.shellFor(shopProvider.key(e)); if (s && s.front) { s.front.locked = false; s.front.want = 1; } return; } // walk on in
    this.enterFade(e, 'front');
  }
  async useBack(e) {
    const P = G.player; if (!e || P.controlLocked || this.ui.open || P.inVehicle || !this._ensure()) return;
    const it = P.items, q = P.itemQty, st = this.st(e), pr = this.profile(e, st), open = this.isOpen(e);
    const opts = [
      { label: 'Pick the lock', hint: it.has('lockpick') ? (q.pick > 0 ? `${q.pick} picks left · ${pr.pins} pins` : 'out of picks') : 'needs a lockpick set', disabled: !it.has('lockpick') || q.pick <= 0 },
      { label: 'Pry it open', hint: it.has('crowbar') ? 'crowbar · loud · the alarm gives you less time' : 'needs a crowbar', disabled: !it.has('crowbar') },
    ];
    if (it.has('jammer')) opts.push({ label: 'Jam the alarm line from here', hint: q.jam > 0 ? `${q.jam} charges · 75 s` : 'no charges', disabled: q.jam <= 0 || (this.preJam && this.preJam.id === e.id && this.preJam.until > G.time) });
    const sub = (open ? '<span style="color:#ff8a7a">Open for business — staff are inside.</span> ' : 'Closed. The alarm will be set. ') + (it.has('scanner') ? `PVPD response here: ~${districtInfo(e.district).resp}s` : '');
    const i = await this.ui.menu(e.name.toUpperCase() + ' · BACK DOOR', sub, opts);
    if (i === 0) { const ok = await this.ui.lockpick({ pins: pr.pins - (G.venues && G.venues.perk('lock') ? 1 : 0), picks: () => q.pick, onBreak: () => { q.pick = Math.max(0, q.pick - 1); } }); if (ok) this.enterFade(e, 'back', { picked: true }); }
    else if (i === 1) { SFX.crowbar(); P.controlLocked = true; G.peds.alarm(P.x, P.z, 18, 'crash', null); setTimeout(() => { P.controlLocked = false; this.enterFade(e, 'back', { forced: true }); }, 900); }
    else if (i === 2) { q.jam--; this.preJam = { id: e.id, until: G.time + 75 }; SFX.good(); help('Jammer on. The panel inside can\'t call out for <b>75 seconds</b>.', 4); }
  }
  // walking through a door is a cut, not a fade: the player comes out on the other side of the same doorway at the same
  // offset, still moving the same way, with the camera on the same bearing relative to the door
  enterFade(e, via, opts = {}) {
    const P = G.player; if (P.controlLocked) return;
    if (this.inWorld(e)) { const s = G.inworld.ensure(shopProvider, e); if (s) { this._entry = { id: e.id, via, opts, t: G.time }; const d = via === 'back' ? s.backDoor : s.front; if (d) { d.locked = false; d.unlockT = G.time; } if (G.audio) G.audio.play('door', 0.5); return; } }
    const from = this._doorFrame(e, via, false), pose = this._pose();
    try { this.enter(e, via, opts); } catch (err) { console.error(err); return; }
    const to = this._doorFrame(e, via, true); if (from && to) this._cutTo(from, to, pose, -1, via === 'back' ? 1.0 : 1.25);
    if (G.audio) G.audio.play('door', 0.6);
  }
  leaveFade(via) {
    const P = G.player, I = this.cur; if (P.controlLocked || !I) return;
    if (I.shell) { this._walkOut(I, via); return; }
    const from = this._doorFrame(I.shop, via, true), pose = this._pose(), e = I.shop;
    this.leave(false, false, via);
    const to = via === 'back' && !this.back(e) ? null : this._doorFrame(e, via, false); if (from && to) this._cutTo(from, to, pose, 1, 1.05);
    if (G.audio) G.audio.play('door', 0.6);
  }
  _pose() { const P = G.player, c = G.cam; return { x: P.x, z: P.z, yaw: P.yaw, cy: c ? c.yaw : P.yaw, cp: c ? c.pitch : 0.2 }; }
  // a doorway as an origin and the unit normal pointing out to the street (or the alley)
  _doorFrame(e, via, inside) {
    if (!inside) { if (via === 'back') { const b = this.back(e); return b ? { x: b.x, z: b.z, nx: b.nx, nz: b.nz } : null; } return { x: e.x, z: e.z, nx: e.dirX, nz: e.dirZ }; }
    const L = this.int.L; if (!L) return null;
    if (via === 'back') { const d = L.doors.back, sp = L.spots.backExit; return d.axis === 'x' ? { x: sp.x, z: SOZ + d.at, nx: 0, nz: -d.n } : { x: SOX + d.at, z: sp.z, nx: -d.n, nz: 0 }; }
    return { x: L.spots.frontExit.x, z: SOZ + L.D, nx: 0, nz: 1 };
  }
  // side -1: into the building, +1: out to the street
  _cutTo(from, to, pose, side, depth) {
    const P = G.player, dx = pose.x - from.x, dz = pose.z - from.z, lat = clamp(dx * from.nz - dz * from.nx, -0.45, 0.45);
    const dYaw = Math.atan2(to.nx, to.nz) - Math.atan2(from.nx, from.nz);
    const x = to.x + to.nz * lat + to.nx * depth * side, z = to.z - to.nx * lat + to.nz * depth * side;
    P.teleport(x, z, pose.yaw + dYaw); const c = G.cam; if (c) { c.yaw = pose.cy + dYaw; c.pitch = pose.cp; c.first = true; }
  }
  // walk into a shop door and you go in (pressing the use key still works)
  _walkIn(dt) {
    const P = G.player; if (P.inVehicle || P.controlLocked || P.aiming || G.mode !== 'play' || this.ui.open || P.interior) { this.walkT = 0; return; }
    let best = null; for (const e of this.near) { if (this.inWorld(e)) continue; const dx = P.x - e.x, dz = P.z - e.z, dep = dx * e.dirX + dz * e.dirZ; if (dep < -0.3 || dep > 0.95) continue; if (Math.abs(dx * e.dirZ - dz * e.dirX) > 0.62) continue; best = e; break; }
    if (this.walkLock && (!best || best.id !== this.walkLock)) this.walkLock = null;
    if (!best || this.walkLock === best.id) { this.walkT = 0; return; }
    const facing = -(Math.sin(P.yaw) * best.dirX + Math.cos(P.yaw) * best.dirZ), push = (P.stickY || 0) > 0.35 || Math.hypot(P.vx, P.vz) > 0.6;
    if (facing > 0.55 && push) { this.walkT = (this.walkT || 0) + dt; if (this.walkT > 0.16) { this.walkT = 0; this.walkLock = best.id; if (best.poi && POI[best.poi] && POI[best.poi].kind && !this.handles(best.poi)) return; this.useFront(best); } } else this.walkT = 0;
  }

  // ================================================================ enter / leave
  enter(e, via = 'front', opts = {}) {
    this._ensure();
    if (this.inWorld(e)) { const I = this._enterInPlace(e, via, opts); if (I) return I; }
    const P = G.player; if (G.interiors && G.interiors.cur) G.interiors.leave(true, true); if (G.buildings && G.buildings.cur) G.buildings.leave(true, true); if (this.cur) this.leave(true, true);
    if (P.inVehicle) P.leaveVehicle(true);
    const st = this.st(e); this._reopen(e, st); const pr = this.profile(e, st);
    const L = this.int.build(e, { sec: st.sec, camN: pr.camN });
    const I = this._setup(e, L, null);
    const f = this.front(e);
    P.interior = { id: 'shop', shop: true, shopI: I, name: e.name, x0: L.rect.x0, z0: L.rect.z0, w: L.rect.x1 - L.rect.x0, d: L.rect.z1 - L.rect.z0, exitX: f.x, exitZ: f.z, exitYaw: f.yaw, noWeapons: false };
    const sp = via === 'back' ? L.spots.back : L.spots.front; P.teleport(sp.x, sp.z, sp.yaw, 0);
    // light: business hours bright, after hours a dim security level
    G.sky.setInterior(true, L.tint, L.level * (I.night ? 0.5 : 1));
    this._arrive(I, via, opts);
    return I;
  }
  // the shop's people, cameras, alarm, safe and registers (L: its room, remote or in place)
  _setup(e, L, shell) {
    const st = this.st(e); this._reopen(e, st); const pr = this.profile(e, st), K = KINDS[e.kind], open = this.isOpen(e), night = !open;
    const I = this.cur = { shop: e, st, pr, K, L, open, night, shell, via: null, npcs: [], cust: [], markers: [], t: 0, rob: null, crime: false, tape: 0, rec: false, dvrGone: false, powerOff: false, know: { alarm: false, safe: false }, chan: null, called: false, trespT: 0, spawnT: rand(6, 14), robbed: false, burgled: false, loot: 0, copsIn: false, scoutT: 0 };
    const tip = this.tips[e.id]; if (tip) { I.know.alarm = !!tip.a; I.know.safe = !!tip.s; }
    const lights = G.interiors.lights; L.lights.forEach((l, i) => { const Lt = lights[i]; if (!Lt) return; Lt.position.set(l[0], l[1], l[2]); Lt.color.setHex(l[3]); Lt.intensity = l[4] * 0.4 * (night ? (i === 2 ? 0.6 : 0.35) : 1); Lt.userData.base = Lt.intensity; Lt.distance = 26; });
    const fg = { store: '#ffffff', jeweller: '#e8d090', gunshop: '#ffb03d', bar: '#ffc98a', tattoo: '#ff7ab8', diner: '#ffffff', cafe: '#f0e0c0', bank: '#e8d07a', club: '#ff5af0', arcade: '#7affd8', cinema: '#ffd23d', hotel: '#f0d8a0', restaurant: '#ffd8a0', corporate: '#c8e0ff' }[e.kind] || '#ffffff';
    const bg = { store: '#1a7a44', jeweller: '#14121c', gunshop: '#161412', bar: '#1c1008', tattoo: '#140a14', diner: '#a8221c', cafe: '#22382c', pharmacy: '#1a7a44', liquor: '#3a1a4a', pawn: '#2a2410', electronics: '#10284a', hardware: '#7a3a10', laundromat: '#105a70', clothes: '#1c1c22', barber: '#2a1414', bodega: '#7a5a10', restaurant: '#3a1a10', books: '#2a1a10', florist: '#2a4a2a', gym: '#1c1c20', arcade: '#1a0a2a', salon: '#4a1a3a', office: '#1a2a3a', cashing: '#1a4a2a', bank: '#0a1420', hotel: '#2a1a10', corporate: '#0a1420', cinema: '#2a0a0a', club: '#0a0610', gas: '#7a5a10', dealer: '#14141a' }[e.kind] || '#202020';
    const note = pr.note ? [pr.note !== 'safe' ? 'ALARM ' + pr.alarm : '', pr.note !== 'alarm' ? 'SAFE ' + pr.combo.map((c) => String(c).padStart(2, '0')).join('-') : '', 'do NOT lose'] : null;
    paintDyn(e, fg, bg, this.hoursText(e).replace(' – ', '\nto\n'), note);
    // the alarm: day mode guards the panic button, back door and safe; night mode adds the motion sensors
    const jam = this.preJam && this.preJam.id === e.id && this.preJam.until > G.time ? this.preJam.until - G.time : 0;
    I.al = { mode: night ? 'night' : 'day', st: 'armed', entry: 0, wrong: 0, bell: false, silent: false, jam, eta: 0 };
    this._panel(I);
    // cameras, motion sensors, safe, registers, cases, rack
    I.cams = L.cams.slice(0, L.camsUsed).map((c) => { _v.set(c.look.x - c.x, c.look.y - c.y, c.look.z - c.z).normalize(); return { ...c, fx: _v.x, fy: _v.y, fz: _v.z, alive: true }; });
    I.pirs = L.pirs.map((p) => ({ ...p, alive: true, t: 0 }));
    const dm = districtInfo(e.district).mul, sm = (night ? 1.35 : 1) * (1 + st.sec * 0.15);
    I.safe = { locked: true, open: false, looted: st.safeEmpty, drill: null, charge: null, burnt: false, tl: 0, cash: st.safeEmpty ? 0 : Math.round(rand(K.safe[0], K.safe[1]) * dm * sm / 10) * 10, items: st.safeEmpty ? [] : this._safeItems(e, night) };
    paintSafe(pr.timeLock ? 'TIME LOCK · SET' : 'LOCKED', pr.timeLock ? '#7ab8ff' : '#ffb03d');
    I.regs = L.regs.map((r, k) => ({ ...r, k, cash: st.regEmpty > abs() ? 0 : Math.round(night ? rand(60, 180) : rand(K.reg[0], K.reg[1]) * dm * (k ? 0.6 : 1)), open: false, taken: false, bag: false }));
    const nightEmpty = night && e.kind === 'jeweller'; I.cases = L.cases.map((c) => ({ ...c, broken: false, looted: nightEmpty, n: nightEmpty ? 0 : randInt(2, 4) })); if (nightEmpty) for (const c of I.cases) if (c.obj) c.obj.tray.visible = false;
    I.rack = L.racks[0] ? { ...L.racks[0], looted: false } : null;
    // people
    if (open) this._staffUp(I);
    this._markersIn(I); this.int.note.visible = !!pr.note;
    if (G.venues) G.venues.onEnter(I);
    return I;
  }
  // the player comes in (through the front or the back): the entry delay, the greeting, the story hears about it
  _arrive(I, via, opts = {}) {
    const e = I.shop, P = G.player, night = I.night; I.via = via; I.inT = G.time;
    if (G.audio) G.audio.setMusic(I.open && I.K.music ? I.K.music : 'off');
    if (via === 'back' && night && !I.al.jam && I.al.st === 'armed') { I.al.st = 'entry'; I.al.entry = opts.forced ? 11 : 20; I.al.beepT = 0; help(`<b>Entry delay.</b> The panel is counting down — disarm it before it goes off.`, 5); }
    if (via === 'back') { if (opts.forced) { I.crime = true; } I.burgle = true; }
    if (!I.greeted) {
      I.greeted = true;
      // returning to a shop you robbed unmasked
      if (I.open && I.st.sawFace && !P.ch.look.mask && I.clerk) setTimeout(() => { if (this.cur === I && I.clerk && !I.clerk.dead) this._recognised(I); }, 1600);
      else if (I.open && I.clerk) setTimeout(() => { if (this.cur === I && I.clerk && !I.clerk.dead && !I.rob) I.clerk.say(P.ch.look.mask ? 'clerkMasked' : (G.venues && G.venues.greet(I)) || 'clerkGreet'); }, 900);
    }
    if (G.missions) G.missions.emit('enterInterior', P.interior);
  }

  // ================================================================ in place: the shop's room inside its building
  // The shop near the player gets its staff, customers, cameras and alarm before you reach the door, and keeps them while
  // you come and go. Walking in and out is just walking (inworld.js tells us when the player crosses the threshold); the
  // visit settles (closed after a robbery, the call to the PVPD, the tape) when you walk out after a crime, or when you
  // walk away from the shop.
  _activate(s) {
    if (this.cur && this.cur.shell === s) return this.cur;
    if (this.cur) this.leave(true, true);
    this._ensure();
    const e = s.e, st = this.st(e); this._reopen(e, st); const pr = this.profile(e, st);
    this.int.placeActive(s.L, { sec: st.sec, camN: pr.camN }, e);
    const I = this._setup(e, s.L, s);
    for (const m of s.meshes) if (m.name === 'shopDyn') m.visible = true;
    this._doorLocks(s);
    return I;
  }
  _enterInPlace(e, via, opts) {
    const s = G.inworld.ensure(shopProvider, e); if (!s || !s.L) return null;
    const P = G.player; if (G.interiors && G.interiors.cur) G.interiors.leave(true, true); if (G.buildings && G.buildings.cur) G.buildings.leave(true, true);
    if (P.inVehicle) P.leaveVehicle(true);
    if (this.cur && this.cur.shell !== s) this.leave(true, true);
    const I = this._activate(s);
    const sp = via === 'back' ? I.L.spots.back : I.L.spots.front; P.teleport(sp.x, sp.z, sp.yaw, 0);
    G.inworld.setInside(s, { via, opts });
    return I;
  }
  _leaveInPlace(I, keepPos, via) {
    const P = G.player, s = I.shell, e = I.shop, was = this.inside;
    if (this.ui.open) this.ui.close();
    if (was) { if (P.interior && P.interior.shopI === I) P.interior = null; if (G.inworld && G.inworld.inside === s) G.inworld.inside = null; if (G.audio) G.audio.setMusic(P.inVehicle ? 'radio' : 'off'); }
    if (this._walk && this._walk.I === I) { this._walk = null; P.controlLocked = false; P.autoMove = null; }
    if (!I.settled) try { this._settle(I, via); } catch (err) { console.error(err); }
    try { if (G.venues) G.venues.onLeave(I, via); } catch (err) { console.error(err); }
    for (const p of I.npcs) if (!p.removed) G.peds.remove(p); I.npcs.length = 0; I.cust.length = 0;
    for (const m of I.markers) G.markers.remove(m); I.markers.length = 0;
    this.int.hideActive(); LOOPS.drill.set(false); if (!(I.al.bell && via === 'back')) LOOPS.bell.set(false);
    this.cur = null; for (const l of G.interiors.lights) l.intensity = 0;
    for (const m of s.meshes) if (m.name === 'shopDyn') m.visible = false;
    this.scout = false; this.ui.recOn = null;
    if (!s.dead) this._doorLocks(s);
    if (was && !keepPos) { const b = via === 'back' ? this.back(e) : null; if (b) P.teleport(b.ex, b.ez, b.yaw); else { const f = this.front(e); P.teleport(f.x, f.z, f.yaw); } }
  }
  // the streaming manager: a room is ready / unloading / the player crossed its threshold
  inplaceReady(s) { this._doorLocks(s); }
  inplaceUnload(s) { if (this.cur && this.cur.shell === s) this.leave(true, true); }
  inplaceInside(s, on, how = null) {
    const P = G.player;
    if (on) {
      const I = this.cur && this.cur.shell === s ? this.cur : this._activate(s);
      let via = how && how.via, opts = how && how.opts;
      if (!via) { via = this._nearDoor(s); const en = this._entry; if (en && en.id === s.e.id && G.time - en.t < 120) { opts = en.opts; if (en.via === via) this._entry = null; } }
      const f = this.front(I.shop), r = s.plan.inner;
      P.interior = { id: 'shop', shop: true, shopI: I, inworld: true, shell: s, name: I.shop.name, x0: r.x0, z0: r.z0, w: r.x1 - r.x0, d: r.z1 - r.z0, exitX: f.x, exitZ: f.z, exitYaw: f.yaw, noWeapons: false };
      this._arrive(I, via, opts || {});
      return;
    }
    const I = this.cur; if (P.interior && P.interior.shell === s) P.interior = null;
    if (!I || I.shell !== s) return;
    const via = this._nearDoor(s); I.lastVia = via;
    if (this.ui.open) this.ui.close();
    const a = I.al, armed = (a.st === 'armed' || a.st === 'entry') && a.jam <= 0;
    if (via === 'back' && armed) this._trigger(I, 'door');
    if (via === 'front' && I.night && armed) this._trigger(I, 'door');
    if (G.audio) G.audio.setMusic(P.inVehicle ? 'radio' : 'off');
    this.scout = false; this.ui.recOn = null;
    // walking out after a crime is the end of the visit: the shop closes, somebody calls it in, the tape is what it is
    if ((I.crime || I.robbed || I.burgled) && !I.settled) { I.settled = true; try { this._settle(I, via); } catch (err) { console.error(err); } }
  }
  _nearDoor(s) { const P = G.player, f = s.plan.front, b = s.plan.back; if (!b) return 'front'; return dist2(P.x, P.z, b.x, b.z) < dist2(P.x, P.z, f.x, f.z) ? 'back' : 'front'; }
  // who may open which door: the shop door when it is open for business (a club's only for the people the bouncer let
  // in), the back door from inside or once you have picked or forced it
  _doorLocks(s) {
    const e = s.e, open = this.isOpen(e), K = KINDS[e.kind], P = G.player, I = this.cur && this.cur.shell === s ? this.cur : null, inside = !!(I && this.inside);
    const club = K.door === 'club' && open && !(G.venues && G.venues.clubOk[e.id] === G.sky.dayCount) && !(G.missions && G.missions.active);
    if (s.front) { const unl = s.front.unlockT && G.time - s.front.unlockT < 60; s.front.locked = !inside && !unl && (!open || club); if (inside && I.night && !I.frontOpened && !unl) s.front.locked = true; }
    if (s.backDoor) { const unl = s.backDoor.unlockT && G.time - s.backDoor.unlockT < 120; s.backDoor.locked = !(inside || unl); }
    void P;
  }
  // every so often: lock states, which shop is active (the one you are in, or the nearest door you are walking up to)
  _inPlaceTick(dt) {
    this._lockT = (this._lockT || 0) - dt; if (this._lockT > 0) return; this._lockT = 0.25;
    const IW = G.inworld; if (!IW) return;
    for (const s of IW.shells.values()) if (s.ready && s.prov === shopProvider) this._doorLocks(s);
    const P = G.player, I = this.cur;
    if (I && I.shell) {
      const s = I.shell; if (s.dead) { this.leave(true, true); return; }
      if (!this.inside && !(this._walk && this._walk.I === I)) { const f = s.plan.front, b = s.plan.back; const d = Math.min(Math.hypot(P.x - f.x, P.z - f.z), b ? Math.hypot(P.x - b.ex, P.z - b.ez) : 1e9); if (d > 24 || P.dead) { this.leave(true, true, I.lastVia || 'front'); } }
    }
  }
  _pickActive() {
    const IW = G.inworld, P = G.player; if (!IW || this.inside || P.inVehicle || P.dead) return;
    // the first shop door you walk up to gets its people; another takes over only once you are at its door (walking past a
    // row of shops does not hand the staff from one to the next)
    let best = null, bd = this.cur && this.cur.shell ? 3.5 * 3.5 : 9 * 9;
    for (const s of IW.shells.values()) { if (!s.ready || s.prov !== shopProvider || !s.L) continue; const f = s.plan.front, b = s.plan.back; let d = dist2(P.x, P.z, f.x, f.z); if (b) d = Math.min(d, dist2(P.x, P.z, b.ex, b.ez)); if (d < bd) { bd = d; best = s; } }
    const I = this.cur;
    if (best && (!I || I.shell !== best)) { if (I && I.shell && !I.rob && !I.crime && !I.al.bell) { const f = I.shell.plan.front; if (dist2(P.x, P.z, f.x, f.z) < bd - 4) return; } if (I && (I.rob || I.crime || I.al.bell)) return; this._activate(best); }
  }
  // out through a door on foot (the back-door prompt, unlocking the front at night): a few steps, no cut
  _walkOut(I, via) {
    const s = I.shell, P = G.player, e = I.shop; if (!s) return;
    const b = via === 'back' ? this.back(e) : null, door = via === 'back' ? s.backDoor : s.front; if (via === 'back' && !b) return;
    const inner = via === 'back' ? I.L.spots.backExit : I.L.spots.frontExit, out = via === 'back' ? { x: b.ex, z: b.ez } : this.front(e);
    if (door) { door.locked = false; door.unlockT = G.time; }
    if (G.audio) G.audio.play('door', 0.5);
    if (dist2(P.x, P.z, inner.x, inner.z) > 2.5 * 2.5) { help(via === 'back' ? 'The back door is open.' : 'The front door is unlocked.', 2.5); return; } // the door opens; you walk
    this._walk = { I, via, pts: [inner, out], i: 0, t: 0 }; P.controlLocked = true;
  }
  _walkTick(dt) {
    const w = this._walk, P = G.player; if (!w) return;
    w.t += dt; const q = w.pts[w.i], dx = q.x - P.x, dz = q.z - P.z, d = Math.hypot(dx, dz);
    if (d < 0.35 || w.t > 6) { w.i++; w.t = 0; if (w.i >= w.pts.length) { this._walk = null; P.autoMove = null; P.controlLocked = false; return; } return; }
    P.autoMove = { x: dx / d * 0.55, z: dz / d * 0.55 };
  }
  leave(force = false, keepPos = false, via = 'front') {
    const I = this.cur, P = G.player; if (!I) return;
    if (I.shell) { this._leaveInPlace(I, keepPos, via); return; }
    if (this.ui.open) this.ui.close();
    try { this._settle(I, via); } catch (err) { console.error(err); }
    try { if (G.venues) G.venues.onLeave(I, via); } catch (err) { console.error(err); }
    for (const p of I.npcs) if (!p.removed) G.peds.remove(p); I.npcs.length = 0; I.cust.length = 0;
    for (const p of G.peds.list.slice()) if (p.x > 8000 && !p.vehicle && !p.followPlayer) G.peds.remove(p);
    for (const m of I.markers) G.markers.remove(m); I.markers.length = 0;
    this.int.clear(); LOOPS.drill.set(false); if (!(I.al.bell && via === 'back')) LOOPS.bell.set(false);
    this.cur = null; P.interior = null; G.sky.setInterior(false); for (const l of G.interiors.lights) l.intensity = 0;
    if (G.audio) G.audio.setMusic(P.inVehicle ? 'radio' : 'off');
    this.scout = false; this.ui.recOn = null;
    if (!keepPos) { const e = I.shop; if (via === 'back' && this.back(e)) { const b = this.back(e); P.teleport(b.ex, b.ez, b.yaw); } else { const f = this.front(e); P.teleport(f.x, f.z, f.yaw); } }
    void force;
  }
  // what the visit leaves behind: a closed shop, a clerk who saw you, a tape with your face, a phone call
  _settle(I, via) {
    const e = I.shop, st = I.st, P = G.player;
    if (I.robbed || I.burgled) { st.closedUntil = abs() + 24; st.upgrade = true; st.robCount++; if (I.robbed) this.stats.holdups++; else this.stats.burglaries++; if (G.activities) G.activities.stat.robberies = (G.activities.stat.robberies || 0) + 1; G.economy.addRep(I.robbed ? 8 : 6); }
    if (I.regs.some((r) => r.taken)) st.regEmpty = abs() + 8;
    if (I.safe.looted) st.safeEmpty = true;
    if (I.sawFace) st.sawFace = true;
    if (I.crime) {
      this.lastCrime = { x: e.x, z: e.z, t: G.time };
      const witness = (I.clerk && !I.clerk.dead) || (I.mgr && !I.mgr.dead) || I.called;
      if (!I.al.silent && witness) this._dispatch(I, 0.45, 'call', 2); // somebody picks up the phone the moment you are gone
      const reported = I.al.silent || witness;
      const phone = (I.phoneTape || 0) > 2.5, taped = (!I.dvrGone && I.tape > 1.2) || phone;
      if (taped) { if (reported) this.identify(e, phone && (I.dvrGone || I.tape <= 1.2) ? 'a customer\'s phone video' : 'the shop cameras'); else this.pend.push({ id: e.id, at: this._nextOpen(e), kind: 'tape' }); }
      else if (I.tape > 1.2 || I.dvrGone) G.hud.notify('FOOTAGE', I.dvrGone ? 'You took the recorder. There\'s nothing on tape.' : 'The cameras got nothing they can use.', 'info', 5);
      else if (I.recMasked) G.hud.notify('FOOTAGE', 'The cameras got a man in a ski mask. Good luck to them.', 'info', 5);
      if (!reported) this.pend.push({ id: e.id, at: this._nextOpen(e), kind: 'discover' });
    }
    if (via === 'back') { const b = this.back(e); if (b) this.post = { shop: e, b, t: 10, tape: 0, dvrGone: I.dvrGone, camAlive: !st.extCamDead, reported: I.al.silent || I.called || (I.clerk && !I.clerk.dead) }; }
    if (I.al.bell && via !== 'back') LOOPS.bell.set(false);
    this.bellAt = I.al.bell ? { x: e.x, z: e.z, until: G.time + 60 } : this.bellAt;
    void P;
  }
  identify(e, how = 'the cameras') {
    const P = G.player, l = P.ch.look;
    this.ident = { id: e.id, name: e.name, outfit: P.outfit, hair: l.hairStyle, beard: l.beard, col: l.hair, until: abs() + 24, low: 0 };
    this.stats.ident++;
    G.hud.notify('IDENTIFIED', `The PVPD pulled your face off ${how} at ${e.name}. Change your clothes or a new haircut — or lie low until it blows over.`, 'police', 9);
    if (G.police.level < 2) { G.police.setLevel(2); G.police.lastSeen.x = e.x; G.police.lastSeen.z = e.z; G.police.seen = false; G.police.reportT = 0; }
  }

  // ================================================================ people
  _ped(spot, kind, o = {}, look = null) {
    const lk = randomLook(kind); if (look) Object.assign(lk, look);
    const p = G.peds.spawn({ x: spot.x, z: spot.z, y: spot.y || 0, yaw: spot.yaw ?? 0, kind, look: lk, role: o.role || 'civ', faction: o.faction || 'civ', weapon: o.weapon || 'fists', state: o.state || 'scripted', anim: o.anim || 'idle', persist: true, health: o.health || 70, noFlee: true, accuracy: o.accuracy ?? 0.4, courage: 0.5, aggression: 0.2 });
    p.ch.anim = o.anim || 'idle'; p.idleAnim = o.anim || 'idle'; p.shopRole = o.shop; p.homeY = spot.y || 0; p.y = p.homeY; p.post = spot; p.sm = { s: 'post', t: 0 };
    this.cur.npcs.push(p); return p;
  }
  _staffUp(I) {
    const e = I.shop, L = I.L, K = I.K, pr = I.pr;
    I.clerk = this._ped(L.spots.clerk, K.staff, { shop: 'clerk' }, e.poi === 'rosa' ? ROSA : null);
    if (pr.clerk2) I.clerk2 = this._ped(L.spots.clerk2, K.staff, { shop: 'clerk2' });
    if (pr.guard) { const g = I.guard = this._ped(L.spots.guard, 'cop', { shop: 'guard', role: 'gang', faction: 'security', weapon: e.kind === 'gunshop' ? 'shotgun' : 'pistol', state: 'stand', health: 110, accuracy: 0.42 }, GUARD_LOOK); g.idleAnim = 'idle'; g.hostile = false; g.dropWeapon = true; }
    if (pr.mgr) I.mgr = this._ped(L.spots.mgr, 'suit', { shop: 'mgr', anim: 'sit' });
    // staff at the chairs (barber, tattoo artist), customers seated and browsing
    for (const s of L.seats) if (s.who === 'barber' || s.who === 'artist') { if (chance(0.85)) this._ped(s, s.who === 'artist' ? 'club' : 'civ', { shop: 'staff', anim: s.anim }); }
    const hour = G.sky.hour, busy = hour > 7 && hour < 21 ? 1 : 0.5, n = Math.round(rand(K.cust[0], K.cust[1] + 0.99) * busy);
    const seats = L.seats.filter((s) => s.who !== 'barber' && s.who !== 'artist');
    for (let i = 0; i < n; i++) this._customer(I, true, seats);
    if (I.L.kind === 'bar' || I.L.kind === 'diner' || I.L.kind === 'cafe') for (let i = 0; i < 2; i++) this._customer(I, true, seats, true);
  }
  _customer(I, initial, seats = I.L.seats.filter((s) => s.who !== 'barber' && s.who !== 'artist'), seatedOnly = false) {
    const L = I.L; if (I.cust.filter((c) => !c.extra).length >= 6) return null;
    const d = M.districtAt(I.shop.x, I.shop.z), kinds = { CROWN: ['suit', 'civ'], AZURE: ['beach', 'club', 'civ'], NARROWS: ['poor', 'civ'], IRONSIDE: ['worker', 'poor'], DOCKS: ['worker'] }[d ? d.id : ''] || ['civ', 'civ', 'suit', 'poor'];
    const free = seats.filter((s) => !s.taken);
    if (free.length && (seatedOnly || !L.browse.length || chance(0.45))) { const s = pick(free); s.taken = true; const c = this._ped(s, pick(kinds), { shop: 'cust', anim: s.anim }); c.sm = { s: 'seated', t: rand(25, 80), seat: s }; I.cust.push(c); return c; }
    if (seatedOnly || !L.browse.length) return null;
    const spot = pick(L.browse), from = initial ? spot : I.shell ? this.front(I.shop) : L.spots.front;
    const c = this._ped({ x: from.x + rand(-0.2, 0.2), z: from.z + rand(-0.2, 0.2), yaw: spot.yaw }, pick(kinds), { shop: 'cust', state: 'stand' });
    c.temper = pick(['timid', 'normal', 'normal', 'nosy', 'nosy', 'hothead']); I.cust.push(c);
    if (initial) { c.sm = { s: 'browse', t: rand(3, 12) }; c.stand(chance(0.3) ? 'phone' : 'idle', spot.yaw); }
    else { c.sm = { s: 'walk', t: 0 }; const go = (p) => p.goTo(spot.x, spot.z, false, (q) => { q.sm = { s: 'browse', t: rand(4, 10) }; q.stand(chance(0.25) ? 'phone' : 'idle', spot.yaw); }, 0.5); if (I.shell) c.goTo(L.spots.front.x, L.spots.front.z, false, go, 0.6); else go(c); }
    return c;
  }
  _people(I, dt) {
    const P = G.player, L = I.L;
    for (const p of I.npcs) { if (p.state === 'scripted' && !p.dead) { p.y = p.homeY; p.ch.y = p.homeY; } }
    // new customers drift in during business hours
    if (I.open && !I.rob && !I.crime) { I.spawnT -= dt; if (I.spawnT <= 0) { I.spawnT = rand(10, 22); if (I.cust.length < 4) { const c = this._customer(I, false); if (c && I.clerk && chance(0.4)) setTimeout(() => I.clerk && !I.clerk.dead && I.clerk.say('clerkGreet'), 1500); } } }
    for (let i = I.cust.length - 1; i >= 0; i--) {
      const c = I.cust[i]; if (c.dead || c.removed) { I.cust.splice(i, 1); continue; }
      const s = c.sm; s.t -= dt;
      if (s.s === 'browse' && s.t <= 0 && c.state === 'stand') { const r = Math.random(); if (r < 0.45 && L.browse.length) { const sp = pick(L.browse); s.s = 'walk'; c.goTo(sp.x, sp.z, false, (p) => { p.sm = { s: 'browse', t: rand(4, 10) }; p.stand(chance(0.3) ? 'phone' : 'idle', sp.yaw); }, 0.5); if (chance(0.15)) c.say('custBrowse'); } else if (r < 0.8) { const q = L.queue[Math.min(L.queue.length - 1, I.cust.filter((o) => o.sm.s === 'queue' || o.sm.s === 'pay').length)]; s.s = 'queue'; c.goTo(q.x, q.z, false, (p) => { p.sm = { s: 'pay', t: rand(3, 6) }; p.stand('idle', q.yaw); if (I.clerk && !I.clerk.dead && !I.rob) I.clerk.idleAnim = 'talk'; }, 0.4); } else this._custLeave(c); }
      else if (s.s === 'pay' && s.t <= 0) { if (I.clerk && !I.clerk.dead && !I.rob) { I.clerk.idleAnim = 'idle'; if (chance(0.5)) I.clerk.say('clerkThanks'); } this._custLeave(c); }
      else if (s.s === 'seated' && s.t <= 0 && !I.rob) { if (s.seat) s.seat.taken = false; c.y = c.homeY = 0; this._custLeave(c); }
      else if (s.s === 'leave' && (I.shell ? (dist2(c.x, c.z, this.front(I.shop).x, this.front(I.shop).z) < 0.9 || s.t < -30) : (dist2(c.x, c.z, L.spots.frontExit.x, L.spots.frontExit.z) < 0.9 || s.t < -25))) { G.peds.remove(c); I.cust.splice(i, 1); if (s.calls) this._customerCalls(I); continue; }
      else if (s.s === 'film') { c.yaw = Math.atan2(P.x - c.x, P.z - c.z); if (!P.ch.look.mask && s.t > -30) I.phoneTape = (I.phoneTape || 0) + dt; if (s.t <= 0 && !s.said) { s.said = true; c.say('custFilm'); } }
    }
    // staff face whoever is at the counter
    if (I.clerk && !I.clerk.dead && I.clerk.state === 'scripted' && !I.rob) { const d = dist2(P.x, P.z, L.spots.counter.x, L.spots.counter.z); I.clerk.yaw = d < 3 ? Math.atan2(P.x - I.clerk.x, P.z - I.clerk.z) : L.spots.clerk.yaw; }
    if (I.guard && !I.guard.dead && I.guard.state === 'stand' && !I.guardDown) { I.guard.faceTarget = dist2(P.x, P.z, I.guard.x, I.guard.z) < 7 ? P : null; if (!I.guardSaid && dist2(P.x, P.z, I.guard.x, I.guard.z) < 4 && G.combat.current().ranged) { I.guardSaid = true; I.guard.say('guardWatch'); } }
  }
  _custLeave(c) { c.sm = { s: 'leave', t: 0, calls: c.sm && c.sm.calls }; const I = this.cur, ex = I.L.spots.frontExit; c.idleAnim = 'idle'; if (I.shell) { const f = this.front(I.shop); c.goTo(ex.x, ex.z, !!(c.sm.calls), (p) => { p.goTo(f.x, f.z, !!(p.sm && p.sm.calls), null, 0.6); }, 0.5); return; } c.goTo(ex.x, ex.z, !!(c.sm.calls), null, 0.6); }
  _customerCalls(I) { if (I.called) return; I.called = true; G.hud.help('A customer ran out — <b>the police have been called</b>.', 4); this._dispatch(I, 0.9, 'customer', 2); }
  // the hold-up starts: everyone in the shop reacts in their own way
  _panic(I, cause = 'gun') {
    const P = G.player;
    for (const c of I.cust) {
      if (c.dead || c.sm.s === 'cower' || c.sm.s === 'flee' || c.sm.s === 'film') continue;
      if (c.sm.seat) c.sm.seat.taken = false;
      const d = dist2(c.x, c.z, P.x, P.z), ex = I.L.spots.frontExit, dEx = dist2(c.x, c.z, ex.x, ex.z), toDoor = dEx < d + 1.5;
      if (c.temper === 'nosy' && cause !== 'shot' && chance(0.6)) { c.setState('scripted'); c.idleAnim = 'phone'; c.y = c.homeY = 0; c.sm = { s: 'film', t: rand(0.5, 2) }; }
      else if ((c.temper === 'normal' || c.temper === 'hothead') && toDoor && d > 2.5 && chance(0.7)) { c.y = c.homeY = 0; c.setState('stand'); c.sm = { s: 'flee', t: 0, calls: chance(0.8) }; c.say('custScream'); c.sm.s = 'leave'; c.goTo(ex.x, ex.z, true, null, 0.6); }
      else { c.setState('scripted'); c.idleAnim = 'cower'; c.y = c.homeY = 0; c.sm = { s: 'cower', t: 0 }; if (chance(0.5)) c.say(chance(0.5) ? 'custScream' : 'cower'); }
    }
    if (I.mgr && !I.mgr.dead && !I.mgrUp) { I.mgrUp = true; setTimeout(() => { if (this.cur !== I || I.mgr.dead) return; I.mgr.idleAnim = 'phone'; I.mgr.homeY = 0; I.mgr.y = 0; I.mgrCalling = G.time + 6; }, 1500); }
    if (I.guard && !I.guard.dead && !I.guardDown && I.guard.state !== 'attack') { I.guard.attack(P); I.guard.say('guardAlert', true); setTimeout(() => { if (this.cur === I && I.guard && !I.guard.dead && !I.guardDown) this._trigger(I, 'guard'); }, 3500); }
  }
  _recognised(I) {
    const c = I.clerk; c.say('clerkRecognise', true); c.idleAnim = 'cower'; I.crime = true; this._trigger(I, 'panic'); this._panic(I, 'recognise');
    help('The clerk <b>recognised you</b> from the last time. The panic button is already pressed.', 5);
  }

  // ================================================================ interaction points inside
  _markersIn(I) {
    const L = I.L, add = (m) => { m.style = m.style || 'hidden'; m.r = m.r || 1.0; G.markers.add(m); I.markers.push(m); return m; }, P = G.player;
    const ok = () => this.cur === I && !this.ui.open && !P.controlLocked;
    // the counter: shop, or the hold-up's next step
    add({ x: L.spots.counter.x, z: L.spots.counter.z, r: 1.25, style: 'ring', color: 0xffd23d, when: () => this.cur === I && this._counterPrompt(I) !== '', prompt: () => this._counterPrompt(I), onUse: () => ok() && this._counterUse(I) });
    // registers from the staff side
    I.regs.forEach((r) => { const s = I.L.regs.length > 1 && r.k ? L.spots.clerk2 : L.spots.clerk; add({ x: s.x, z: s.z, r: 0.9, when: () => this.cur === I && !r.taken && (!I.clerk || I.clerk.dead || r.k > 0 || I.night || (I.rob && I.rob.phase === 'done')) && r.cash > 0, prompt: () => r.open ? 'Take the cash' : `Empty the register${r.k ? ' (2)' : ''}`, onUse: () => ok() && this._emptyReg(I, r) }); });
    add({ ...L.spots.keypad.stand, r: 0.95, when: () => this.cur === I, prompt: () => this._panelPrompt(I), onUse: () => ok() && this._panelUse(I) });
    add({ ...L.spots.safe.stand, r: 1.1, when: () => this.cur === I, prompt: () => this._safePrompt(I), onUse: () => ok() && this._safeUse(I) });
    add({ x: L.spots.desk.x, z: L.spots.desk.z, r: 0.85, when: () => this.cur === I && !I.dvrGone, prompt: () => 'CCTV recorder — pull the hard drive', onUse: () => ok() && this._channel(I, 'PULLING THE DRIVE', 2.2, () => this._dvrGone(I, 'pulled')) });
    if (I.pr.note) add({ ...L.spots.note.stand, r: 0.8, when: () => this.cur === I && !I.noteRead, prompt: () => 'Read the sticky note', onUse: () => ok() && this._readNote(I) });
    add({ ...L.spots.breaker.stand, r: 0.85, when: () => this.cur === I, prompt: () => I.powerOff ? 'Breaker box — power back on' : 'Breaker box — kill the power', onUse: () => ok() && this._power(I, !I.powerOff) });
    const inS = () => this.cur === I && (!I.shell || this.inside);
    add({ x: L.spots.backExit.x, z: L.spots.backExit.z, r: 0.9, when: () => inS() && (!I.shell || !!this.back(I.shop)), prompt: () => 'Back door — out to the alley' + ((I.al.st === 'armed' || I.al.st === 'entry') && I.al.jam <= 0 ? ' (alarmed)' : ''), onUse: () => ok() && this._exitBack(I) });
    if (I.shell && !this.back(I.shop)) add({ x: L.spots.backExit.x, z: L.spots.backExit.z, r: 0.9, when: inS, prompt: () => 'Fire door — chained shut', onUse: () => { SFX.bad(); } });
    if (!I.shell) add({ x: L.spots.frontExit.x, z: L.spots.frontExit.z, r: 0.7, style: 'door', color: 0x6fd08c, auto: !I.night, when: () => this.cur === I, prompt: I.night ? () => 'Unlock the front door' + (I.al.st === 'armed' || I.al.st === 'entry' ? ' (alarmed)' : '') : null, onUse: I.night ? () => ok() && this._exitFront(I) : null, onEnter: I.night ? null : () => this._exitFront(I) });
    else if (I.night) add({ x: L.spots.frontExit.x, z: L.spots.frontExit.z, r: 0.8, style: 'door', color: 0x6fd08c, when: () => inS() && I.shell.front && I.shell.front.locked, prompt: () => 'Unlock the front door' + (I.al.st === 'armed' || I.al.st === 'entry' ? ' (alarmed)' : ''), onUse: () => ok() && this._exitFront(I) });
    const off = (p, d) => (I.shell ? { x: p.x - Math.sin(L.frot) * d, z: p.z - Math.cos(L.frot) * d } : { x: p.x, z: p.z + d }); // towards the back wall in source terms is -z; this is the street side
    I.cases.forEach((c) => add({ ...(I.shell ? { x: c.x + Math.sin(L.frot) * (Math.abs(Math.cos(L.frot)) > 0.5 ? (c.z1 - c.z0) / 2 + 0.6 : (c.x1 - c.x0) / 2 + 0.6), z: c.z + Math.cos(L.frot) * (Math.abs(Math.cos(L.frot)) > 0.5 ? (c.z1 - c.z0) / 2 + 0.6 : (c.x1 - c.x0) / 2 + 0.6) } : { x: c.x, z: c.z1 + 0.6 }), r: 0.85, when: () => this.cur === I && !c.looted, prompt: () => c.broken ? 'Grab the jewellery' : 'Smash the display case', onUse: () => ok() && this._case(I, c) }));
    if (I.rack) add({ x: I.rack.x, z: I.rack.z, r: 1.0, when: () => this.cur === I && !I.rack.looted && (I.night || !I.clerk || I.clerk.dead || (I.rob && I.rob.phase === 'done')), prompt: () => 'Clear out the gun rack', onUse: () => ok() && this._channel(I, 'GRABBING GUNS', 2.4, () => this._rackLoot(I)) });
    if (I.mgr) add({ ...(I.shell ? { x: L.spots.mgr.x + Math.sin(L.frot) * 0.9, z: L.spots.mgr.z + Math.cos(L.frot) * 0.9 } : { x: L.spots.mgr.x, z: L.spots.mgr.z + 0.9 }), r: 1.1, when: () => this.cur === I && I.mgr && !I.mgr.dead && !I.know.safe, prompt: () => 'Manager — demand the combination', onUse: () => ok() && this._askMgr(I) });
  }
  _counterPrompt(I) {
    const R = I.rob, P = G.player;
    if (R) { if (R.phase === 'done' && I.regs[0].bag && !I.regs[0].taken) return 'Grab the cash'; if (R.phase === 'done' && I.clerk && !I.clerk.dead && !R.asked) return 'Demand the safe code'; if (R.phase === 'done' && I.clerk && !I.clerk.dead && !R.askedA && I.al.st !== 'off') return 'Demand the alarm code'; return ''; }
    if (!I.open || !I.clerk || I.clerk.dead) return '';
    const verb = { diner: 'Order', cafe: 'Order', bar: 'Order', restaurant: 'Takeaway', club: 'Bar', arcade: 'Prize counter', hotel: 'Front desk', gym: 'Front desk', corporate: 'Security desk', bank: 'Teller', cashing: 'Window', cinema: 'Tickets & snacks', office: 'Reception', salon: 'Reception', dealer: 'Sales desk' }[I.K.cat];
    return P.aiming && G.combat.current().ranged ? 'Keep the gun on the clerk…' : (verb ? verb + ' — ' : 'Shop — ') + I.shop.name;
  }
  _counterUse(I) {
    const R = I.rob;
    if (R) {
      if (I.regs[0].bag && !I.regs[0].taken) return this._takeReg(I, I.regs[0]);
      if (!R.asked) { R.asked = true; return this._askCode(I, I.clerk, false); }
      if (!R.askedA) { R.askedA = true; return this._askAlarm(I); }
      return;
    }
    if (!I.open || !I.clerk || I.clerk.dead) return;
    if (G.player.aiming) return;
    if (G.venues && G.venues.counter(I)) return;
    this.openCounter(I);
  }

  // ================================================================ buying and selling
  _stock(I) {
    const e = I.shop, day = G.sky.dayCount, m = this.stockMem[e.id];
    if (m && m.day === day) return m.c; const c = {}; this.stockMem[e.id] = { day, c }; return c;
  }
  openCounter(I) {
    const e = I.shop, K = I.K, P = G.player, pm = (e.poi ? 1 : districtInfo(e.district).price) * (e.kind === 'gunshop' && G.economy.flags.gunshop ? 0.9 : 1), stock = this._stock(I);
    let cat = CATALOG[K.cat]; if (typeof cat === 'function') cat = cat(e);
    const tabs = [], byTab = {};
    const left = (it) => (stock[it.id] ?? (stock[it.id] = it.stock >= 99 ? 99 : Math.max(0, Math.round(it.stock * rand(0.5, 1)))));
    const price = (p) => Math.max(1, Math.round(p * pm));
    if (cat === 'guns') {
      gunCounter(this, I, tabs, byTab, price); // ui/workshop.js: the arsenal, ammo, armour and the workshop
    } else if (cat === 'clothes') {
      tabs.push({ id: 'c', label: 'Outfits' });
      const tier = POI_CLOTHES[e.poi] || CLOTHES_TIER[e.district] || ['street', 'denim', 'leather'];
      byTab.c = () => tier.map((id) => { const o = OUTFITS[id], own = P.outfits.includes(id); return { name: o.name, desc: own ? (P.outfit === id ? 'You\'re wearing it.' : 'In your wardrobe. Change here.') : 'A new look — cameras and witnesses lose the description.', price: own ? 0 : price(o.price), label: own ? (P.outfit === id ? 'WEARING' : 'WEAR') : null, onBuy: () => { if (!own) P.outfits.push(id); P.setOutfit(id); this._bought(I); } }; });
    } else {
      for (const it of cat) { if (!byTab[it.cat]) { tabs.push({ id: it.cat, label: it.cat }); byTab[it.cat] = []; } byTab[it.cat].push(it); }
      for (const t of tabs) { const list = byTab[t.id]; byTab[t.id] = () => list.filter((it) => it.price > 0).map((it) => this._catItem(I, it, left, price)); }
    }
    if (K.fence) { tabs.push({ id: 'sell', label: 'Sell' }); byTab.sell = () => { const L = P.loot.items.filter((x) => !K.fenceOnly || K.fenceOnly.includes(x.type)); if (!L.length) return [{ name: 'Nothing to sell', desc: K.fenceOnly ? 'They buy jewellery, watches and gold. No questions — at a price.' : 'They buy anything that fell off a truck. Jewellery, watches, electronics, paperwork.', price: 0, label: '—', disabled: true }]; return L.map((x) => { const offer = Math.round(x.value * K.fence * (I.st.sawFace ? 0.8 : 1) / 10) * 10; return { name: x.name, desc: `${LOOT[x.type].name} · worth ~${fmtMoney(x.value)} on the street`, price: offer, sell: true, onBuy: () => { const i = P.loot.items.indexOf(x); if (i >= 0) P.loot.items.splice(i, 1); G.economy.earn(offer, 'Fenced'); this.stats.fenced += offer; this.stats.stolen += offer; if (I.clerk && !I.clerk.dead) I.clerk.say('clerkThanks'); } }; }); }; }
    if (!tabs.length) return;
    I.shopping = true;
    this.ui.store({ title: e.name.toUpperCase(), sub: I.K.label + ' · ' + this.hoursText(e), tabs, items: (t) => byTab[t](), onClose: () => { I.shopping = false; } });
  }
  _catItem(I, it, left, price) {
    const P = G.player, n = left(it), tool = it.tool ? TOOLS[it.tool] : null;
    const owned = tool && !tool.qty && P.items.has(it.tool), needs = tool && tool.needs && !P.items.has(tool.needs);
    let tag = null; if (tool && tool.qty) tag = `Have ${P.itemQty[tool.qty] || 0}`; else if (owned) tag = 'Owned';
    return { name: it.name, desc: it.desc, price: price(it.price), stock: owned ? undefined : n, disabled: owned || needs || (it.fx === 'look' && this._wearing(it)), label: owned ? 'OWNED' : needs ? 'NEEDS JAMMER' : (it.fx === 'look' && this._wearing(it)) ? 'CURRENT' : (G.venues && G.venues.itemLabel(it)), tag, onBuy: () => { if (n !== 99) this._stock(I)[it.id] = n - 1; this._apply(it); this._bought(I); } };
  }
  _wearing(it) { const l = G.player.ch.look; for (const k in it.look) if (l[k] !== it.look[k]) return false; return true; }
  _bought(I) { this.stats.bought++; if (I.clerk && !I.clerk.dead && chance(0.5)) setTimeout(() => I.clerk && !I.clerk.dead && I.clerk.say('clerkThanks'), 300); }
  _apply(it) {
    const P = G.player, l = P.ch.look;
    switch (it.fx) {
      case 'heal': P.heal(it.v); if (G.audio) G.audio.play('drink', 0.6); G.hud.pickupText(`+${it.v} health`); break;
      case 'full': P.health = P.maxHealth; G.hud.pickupText('Full health'); break;
      case 'regen': this.regen = { left: it.v, t: 20 }; G.hud.pickupText('Painkillers kicking in'); break;
      case 'lotto': { const r = Math.random(), win = r < 0.02 ? 5000 : r < 0.1 ? 200 : r < 0.3 ? 40 : 0; if (win) setTimeout(() => G.economy.earn(win, 'Winner!'), 400); else G.hud.pickupText('Not a winner.'); break; }
      case 'tool': { const t = TOOLS[it.tool]; if (!t.qty) P.items.add(it.tool); else { if (it.tool !== 'battery') P.items.add(it.tool); P.itemQty[t.qty] = (P.itemQty[t.qty] || 0) + t.give; } G.hud.pickupText(t.name + (t.qty ? ` (+${t.give})` : '')); if (it.tool === 'burner') setTimeout(() => this._tip(), 6000); if (it.tool === 'mask') help({ kbm: 'Ski mask: [[key:KeyB]] pulls it on and off.', pad: 'Ski mask: [[RIGHT]] pulls it on and off.', touch: 'Ski mask: <b>MASK</b> pulls it on and off.' }, 5); break; }
      case 'look': { const hairy = 'hairStyle' in it.look || 'beard' in it.look || 'hair' in it.look; Object.assign(l, it.look); if (hairy) { this.look = Object.assign(this.look || {}, { hairStyle: l.hairStyle, beard: l.beard, hair: l.hair, bald: l.bald }); } else Object.assign(this.acc, it.look); G.hud.pickupText(hairy ? 'Fresh look' : it.name); break; }
      case 'ink': l.tattoo = it.ink || 0; this.look = Object.assign(this.look || {}, { tattoo: l.tattoo }); G.hud.pickupText(it.ink ? 'Fresh ink' : 'Ink removed'); break;
      case 'wash': this.desc = null; G.hud.pickupText('Clothes clean. Smells like lavender and alibis.'); break;
      case 'rep': G.economy.addRep(it.v); G.hud.pickupText('The house salutes you'); break;
      default: if (G.venues) G.venues.apply(it, this.cur); break;
    }
  }
  _tip() {
    const P = G.player, cand = this.list.filter((e) => !this.tips[e.id] && dist2(e.x, e.z, P.x, P.z) < 700 && !(e.kind === 'gunshop' && e.poi)); if (!cand.length) return;
    const e = pick(cand), st = this.st(e), pr = this.profile(e, st), a = chance(0.6), s = !a || chance(0.3);
    this.tips[e.id] = { a, s }; const what = [a ? `alarm ${pr.alarm}` : '', s ? `safe ${pr.combo.map((c) => String(c).padStart(2, '0')).join('-')}` : ''].filter(Boolean).join(', ');
    G.hud.notify('BURNER · UNKNOWN NUMBER', `"${pick(['Night cleaner at', 'Ex-manager of', 'My cousin works at', 'Fired last week from'])} ${e.name} (${KINDS[e.kind].label.toLowerCase()}, ${(M.districtAt(e.x, e.z) || { name: '' }).name}). ${what}. You didn't hear it from me."`, 'phone', 12);
    if (G.audio) G.audio.play('phone', 0.4);
  }

  // ================================================================ hold-up
  _aimAt(p, maxD = 9) {
    const P = G.player; if (!p || p.dead || !P.aiming || !G.combat.current().ranged) return false;
    const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz); if (d > maxD || d < 0.3) return false;
    return Math.abs(wrapAngle(Math.atan2(dx, dz) - P.yaw)) < Math.max(0.14, 0.55 / d);
  }
  _robTick(I, dt) {
    const P = G.player, c = I.clerk;
    if (!I.rob) {
      if (!I.open || !c || c.dead || I.shopping) return;
      if (this._aimAt(I.guard, 10) && !I.guardDown && I.guard.state !== 'attack') { I.guardAimT = (I.guardAimT || 0) + dt; if (I.guardAimT > 0.7) this._guardGivesUp(I); }
      if (this._aimAt(c)) { I.aimT = (I.aimT || 0) + dt; if (I.aimT > 0.25) this._startRob(I); } else I.aimT = 0;
      return;
    }
    const R = I.rob, T = TEMPER[I.pr.temper]; R.t += dt; R.shoutCd -= dt;
    if (!c || c.dead) { if (R.phase !== 'done') { R.phase = 'done'; help('The clerk is down. <b>Empty the register yourself</b> from behind the counter.', 5); } return; }
    if (e_rosa(I)) return;
    const aiming = this._aimAt(c, 10), d = dist2(P.x, P.z, c.x, c.z); if (aiming) R.lastAim = R.t;
    const shout = this._shout();
    if (shout) { R.meter += 0.16 * T.rate; if (R.stall > 0) { R.stall = 0; c.say('clerkComply'); } for (const q of I.cust) if (q.sm.s === 'film') { q.idleAnim = 'cower'; q.sm.s = 'cower'; } }
    if (R.phase === 'intimidate') {
      const df = d < 2 ? 1.6 : d < 4 ? 1.15 : d < 7 ? 0.8 : 0.45;
      R.meter = clamp(R.meter + (aiming ? 0.2 * T.rate * df * (P.ch.look.mask ? 1.15 : 1) : -0.07) * dt, 0, 1);
      if (I.pr.temper === 'sly' && !R.panic && R.meter > 0.2 && R.meter < 0.85 && R.t > R.slyAt && (d > 2.4 || !aiming)) { R.panic = true; this._trigger(I, 'panic'); c.idleAnim = 'idle'; setTimeout(() => { if (c && !c.dead && this.cur === I) c.idleAnim = 'handsup'; }, 600); if (d < 6) help('His hand dropped under the counter for a second…', 3); }
      if (I.pr.temper === 'hero' && !R.hero && R.meter < 0.6 && (R.t - R.lastAim > 0.9 || d > 5.5)) { R.heroT -= dt; if (R.heroT <= 0) { R.heroT = 0.6; if (chance(0.4)) return this._clerkFights(I); } }
      if (R.meter >= 1) { R.phase = 'empty'; c.idleAnim = 'idle'; c.yaw = I.L.regs[0].yaw + Math.PI; c.say('clerkComply', true); this._drawer(I, 0, true); if (G.audio) G.audio.playAt('register', c.x, 1.2, c.z, 0.7); }
    } else if (R.phase === 'empty') {
      if (R.stall > 0) { R.stall -= dt; if (R.stall <= 0) c.say('clerkComply'); }
      else { R.prog += dt * 0.22 * T.empty * (aiming || R.t - R.lastAim < 1.5 ? 1 : 0.35); if (I.pr.temper === 'nervous' && !R.stalled && R.prog > 0.4) { R.stalled = true; R.stall = 4; c.say('clerkStall', true); } }
      if (I.pr.temper === 'hero' && !R.hero && R.t - R.lastAim > 2.5 && chance(dt * 0.6)) return this._clerkFights(I);
      if (R.prog >= 1) { R.phase = 'done'; c.idleAnim = 'handsup'; c.yaw = I.L.spots.clerk.yaw; c.say('clerkComply', true); this._bag(I, I.regs[0]); help('The cash is on the counter. <b>Grab it</b>, then ask about the safe.', 5); }
    } else if (R.phase === 'done') { if (R.t - R.lastAim > 12 && chance(dt * 0.04) && !R.panic) { R.panic = true; this._trigger(I, 'panic'); } }
    if (R.panic && !R.panicSaid && R.t > 8 && chance(dt * 0.2)) { R.panicSaid = true; c.say('clerkPanic'); }
  }
  _startRob(I) {
    const P = G.player, c = I.clerk;
    if (I.shop.poi === 'rosa') { I.rob = { phase: 'rosa' }; G.hud.subtitle('ROSA', '"Vincent Cross. Put that away before I tell your mother. Sit down, I\'ll get you coffee."', '#ff8a6a', 5); return; }
    I.rob = { phase: 'intimidate', t: 0, meter: P.ch.look.mask ? 0.25 : 0.05, prog: 0, lastAim: 0, shoutCd: 0, stall: 0, heroT: 0.6, slyAt: rand(1.5, 3.5) };
    I.crime = true; I.robbed = true; c.idleAnim = 'handsup'; c.say('clerkHoldup', true); if (!P.ch.look.mask) I.sawFace = true;
    if (I.clerk2 && !I.clerk2.dead) { I.clerk2.idleAnim = 'cower'; }
    this._panic(I);
    help({ kbm: '<b>Keep the gun on the clerk.</b> Get close, [[key:KeyH]] to shout, a shot in the ceiling works too.', pad: '<b>Keep the gun on the clerk.</b> Get close, [[shout]] to shout, a shot in the ceiling works too.', touch: '<b>Keep the gun on the clerk.</b> Get close; SHOUT helps.' }, 6);
  }
  _clerkFights(I) {
    const c = I.clerk, R = I.rob; R.hero = true; R.phase = 'fight'; c.weapon = I.shop.kind === 'gunshop' ? 'pistol' : 'shotgun'; c.setState('stand'); c.attack(G.player); c.say('clerkHero', true); c.health = Math.max(c.health, 90); this._trigger(I, 'panic');
  }
  _guardGivesUp(I) { const g = I.guard; I.guardDown = true; g.setState('scripted'); g.idleAnim = 'handsup'; g.showWeapon(false); g.weapon = 'fists'; g.say('guardGiveUp', true); G.pickups.drop('ammo', g.x + 0.5, g.z + 0.3, 24, 'pistol', { y: 0 }); }
  _shout() {
    const P = G.player, kb = G.input.hitKeys.has('KeyH') || G.input.pad.hit.shout, t = this.ui.takeTouch('shout'); // pad: R3 in a shop
    if (!(kb || t) || !this.cur || P.inVehicle) return false; const R = this.cur.rob; if (R && R.shoutCd > 0) return false; if (R) R.shoutCd = 1.0;
    const line = pick(BARKS.robShout);
    if (G.hud) G.hud.bark(P, line); if (G.voice && G.voice.bark) G.voice.bark(P, line);
    for (const q of this.cur.cust) if (q.sm.s === 'film' || q.sm.s === 'browse') { q.setState('scripted'); q.idleAnim = 'cower'; q.sm = { s: 'cower', t: 0 }; }
    return true;
  }
  _drawer(I, k, open) { const d = this.int.drawers[k], r = I.regs[k]; if (!d || !r) return; r.open = open; const yaw = r.yaw, o = open ? 0.28 : 0; d.position.set(r.x - Math.sin(yaw) * o, 1.1, r.z - Math.cos(yaw) * o); }
  _bag(I, r) { const b = this.int.bags[r.k]; r.bag = true; const cu = I.L.spots.counter; b.visible = true; b.position.set(r.x + (cu.x - r.x) * 0.35, 1.06, r.z + (cu.z - r.z) * 0.35); }
  _takeReg(I, r) {
    if (r.taken) return; if (!this._fits(r.cash * LOOT.cash.w)) return; r.taken = true; this.int.bags[r.k].visible = false; this._drawer(I, r.k, false);
    G.player.loot.cash += r.cash; G.hud.pickupText(`+${fmtMoney(r.cash)} (hot)`); if (G.audio) G.audio.play('cash', 0.6); I.loot += r.cash; I.crime = true; I.robbed = I.robbed || !!I.rob; I.burgled = I.burgled || !I.rob;
  }
  _emptyReg(I, r) { this._channel(I, 'EMPTYING THE REGISTER', r.open ? 0.6 : 3.0, () => { this._drawer(I, r.k, true); if (G.audio) G.audio.playAt('register', r.x, 1.2, r.z, 0.7); this._takeReg(I, r); }); }
  _askCode(I, who, mgr) {
    const pr = I.pr, show = () => { I.know.safe = true; help(`${mgr ? 'The manager' : 'The clerk'} gives up the combination: <b>${pr.combo.map((c) => String(c).padStart(2, '0')).join(' · ')}</b>${pr.timeLock ? ' (it\'s on a <b>time lock</b>)' : ''}`, 8); };
    if (mgr) { if (I.mgrRefused || chance(0.7)) { who.say('mgrCode', true); show(); } else { I.mgrRefused = true; who.say('mgrRefuse', true); help('He won\'t talk. Keep the gun on him and ask again.', 4); } return; }
    if (pr.knows === 'code') { who.say('clerkCodeKnow', true); show(); }
    else if (pr.knows === 'manager') { who.say('clerkCodeManager', true); help(I.mgr && !I.mgr.dead ? 'The <b>manager</b> is in the back office.' : 'The manager isn\'t in. Find another way into the safe.', 5); }
    else if (pr.knows === 'note') { who.say('clerkCodeNote', true); help('There\'s a <b>sticky note</b> somewhere in the office.', 5); }
    else { who.say('clerkCodeNone', true); help('Time-locked. Drill it or blow it.', 4); }
  }
  _askAlarm(I) { const c = I.clerk; if (I.pr.knowsAlarm) { c.say('clerkCodeKnow', true); I.know.alarm = true; help(`Alarm code: <b>${I.pr.alarm}</b>. The panel is by the back door.`, 7); } else { c.say('clerkCodeManager', true); help('The clerk doesn\'t know the alarm code.', 4); } }
  _askMgr(I) { const m = I.mgr; if (!this._aimAt(m, 6) && !I.mgrRefused && chance(0.5)) { m.say('mgrRefuse', true); I.mgrRefused = true; help('Point a gun at him and ask again.', 4); return; } m.idleAnim = 'handsup'; I.crime = true; if (!G.player.ch.look.mask) I.sawFace = true; this._askCode(I, m, true); }
  _readNote(I) { I.noteRead = true; const pr = I.pr; if (pr.note !== 'safe') I.know.alarm = true; if (pr.note !== 'alarm') I.know.safe = true; help(`The note says: ${pr.note !== 'safe' ? `alarm <b>${pr.alarm}</b>` : ''}${pr.note === 'both' ? ', ' : ''}${pr.note !== 'alarm' ? `safe <b>${pr.combo.map((c) => String(c).padStart(2, '0')).join('-')}</b>` : ''}. Somebody's getting fired.`, 8); SFX.good(); }

  // ================================================================ alarm
  _panel(I) {
    const a = I.al, map = { armed: [a.mode === 'night' ? 'ARMED · AWAY' : 'ARMED · DAY', 'ZONES 1-6', '#9aff9a'], entry: ['ENTRY ' + Math.ceil(a.entry), 'DISARM NOW', '#ffd23d'], off: ['DISARMED', 'READY', '#9aff9a'], alarm: ['ALARM', a.bell ? 'BELL · DISPATCH' : 'ZONE ' + (a.zone || 3), '#ff5a48'], dead: ['- - - -', '', '#3a2a2a'] };
    const v = a.jam > 0 && a.st !== 'dead' ? ['COMM FAULT', 'LINE ' + Math.ceil(a.jam), '#c89aff'] : map[a.st]; const k = v.join('|'); if (k === a._k) return; a._k = k; paintPanel(v[0], v[1], v[2]);
    const led = this.int.kLed; if (led) led.material.color.setHex(a.st === 'alarm' ? 0xff2020 : a.st === 'entry' ? 0xffd020 : a.st === 'off' ? 0x20ff40 : a.st === 'dead' ? 0x101010 : 0xff4020);
  }
  // something tripped the system. Returns true if it went out.
  _trigger(I, why, bell = false) {
    const a = I.al;
    if (a.st === 'off' || a.jam > 0) return false;
    if (a.st === 'dead' && !bell) return false;
    a.zone = { panic: 1, door: 2, pir: 3, safe: 4, glass: 5, guard: 1, entry: 2, wires: 6, bang: 4, keypad: 6, smash: 6 }[why] || 3;
    if (bell) a.bell = true;
    if (a.st !== 'dead') a.st = 'alarm';
    I.crime = true; this._panel(I);
    const first = !a.silent; a.silent = true;
    if (first) this._dispatch(I, bell ? 0.6 : 1, why, bell ? 3 : 2);
    else if (bell && !a.bellSent) this._dispatch(I, 0.6, why, 3);
    if (bell) { a.bellSent = true; this._bellOn(I); }
    if (G.player.items.has('scanner') && (first || (bell && !a.bellNote))) { a.bellNote = a.bellNote || bell; G.hud.notify('SCANNER', `"All units, ${bell ? 'audible' : 'silent'} alarm at ${I.shop.name}, ${(M.districtAt(I.shop.x, I.shop.z) || { name: '' }).name}. Respond code three."`, 'police', 5); }
    return true;
  }
  _bellOn(I) { I.al.bell = true; LOOPS.bell.set(true, 1); this.bellAt = { x: I.shop.x, z: I.shop.z, until: G.time + 90 }; const f = this.front(I.shop); G.peds.alarm(f.x, f.z, 30, 'gunfire', null); }
  _dispatch(I, mul, why, stars) {
    const e = I.shop, delay = Math.max(6, districtInfo(e.district).resp * mul * (I.night ? 1.15 : 1));
    const at = G.time + delay; if (I.al.eta && I.al.eta < at && stars <= (I.al.etaStars || 0)) return;
    I.al.eta = Math.min(I.al.eta || Infinity, at); I.al.etaStars = Math.max(I.al.etaStars || 0, stars);
    const f = this.front(e);
    G.police.respondTo(f.x, f.z, delay, stars, { park: this.park(e), label: e.name, onArrive: () => { if (this.cur === I) setTimeout(() => this._copsIn(I), 4000); } });
    this.lastCrime = { x: e.x, z: e.z, t: G.time };
  }
  _copsIn(I) {
    if (this.cur !== I || I.copsIn) return; I.copsIn = true; const s = I.shell ? (() => { const f = this.front(I.shop); return { x: f.x - I.shop.dirX * 0.3, z: f.z - I.shop.dirZ * 0.3 - 0.3 }; })() : I.L.spots.front;
    for (let k = 0; k < 2; k++) { const c = G.peds.spawn({ x: s.x + (k - 0.5) * 0.9, z: s.z + 0.3, kind: 'cop', role: 'cop', faction: 'police', weapon: k ? 'shotgun' : 'pistol', health: 110, accuracy: 0.42, persist: true, noFlee: true, state: 'stand', aggression: 1, courage: 1 }); I.npcs.push(c); c.showWeapon(true); if (G.police.level < 2) G.police.setLevel(2); c.attack(G.player); if (!k) c.say('copShop', true); }
    help('<b>PVPD at the front door.</b> Out the back — now.', 4);
  }
  _panelPrompt(I) { const a = I.al; return a.st === 'off' ? 'Alarm panel — disarmed' : a.st === 'dead' ? 'Alarm panel — wrecked' : a.st === 'entry' ? `Alarm panel — ${Math.ceil(a.entry)} s to disarm` : a.st === 'alarm' ? 'Alarm panel — it\'s going off' : 'Alarm panel'; }
  async _panelUse(I) {
    const a = I.al, P = G.player, it = P.items, q = P.itemQty, pr = I.pr;
    if (a.st === 'off') { help('The panel is disarmed.', 2); return; } if (a.st === 'dead') { help('What\'s left of the panel is hanging off the wall.', 2); return; }
    const opts = [
      { label: 'Enter a code', hint: I.know.alarm ? 'you know it: ' + pr.alarm : `${3 - a.wrong} tries` },
      { label: 'Open it up and cut the wires', hint: it.has('cutters') ? 'wire cutters' : 'needs wire cutters', disabled: !it.has('cutters') },
      { label: 'Jam its line', hint: it.has('jammer') ? (q.jam > 0 ? `${q.jam} charges · 75 s` : 'no charges') : 'needs a signal jammer', disabled: !it.has('jammer') || q.jam <= 0 || a.jam > 0 },
      { label: 'Smash it', hint: 'the bell goes off' },
    ];
    const i = await this.ui.menu('ALARM PANEL', a.st === 'entry' ? `<span style="color:#ffd23d">Entry delay: ${Math.ceil(a.entry)} s</span>` : a.st === 'alarm' ? '<span style="color:#ff8a7a">It has already gone off.</span>' : (a.mode === 'night' ? 'Armed for the night.' : 'Day mode: panic buttons, back door and safe.'), opts);
    if (this.cur !== I) return;
    if (i === 0) { const code = await this.ui.keypad({ known: I.know.alarm ? pr.alarm : null, len: 4, sub: a.st === 'entry' ? 'Entry delay running' : '' }); if (code == null || this.cur !== I) return; if (code === pr.alarm) this._disarm(I, 'code'); else { a.wrong++; SFX.bad(); if (a.wrong >= 3) { help('Wrong code — <b>three strikes</b>.', 3); this._trigger(I, 'keypad', true); } else help(`Wrong code. ${3 - a.wrong} tries left.`, 3); } }
    else if (i === 1) {
      const perm = [0, 1, 2, 3, 4, 5].sort(() => Math.random() - 0.5), cols = WIRE_COLS.slice().sort(() => Math.random() - 0.5);
      this.int.kCover.visible = true; this.int.kWires.visible = true;
      const r = await this.ui.wires({ wires: cols.map((c) => ({ col: c })), perm, labels: WIRE_LABELS, cut: ['Z1', 'SIR'], bad: ['TMP', '12V+'], timer: () => (I.al.st === 'entry' ? `Entry delay: ${Math.ceil(I.al.entry)} s` : '') });
      this.int.kCover.visible = false; if (this.cur !== I) return;
      if (r === 'ok') this._disarm(I, 'wires'); else if (r === 'bad') { help('You broke the <b>tamper loop</b>.', 3); this._trigger(I, 'wires', true); }
    } else if (i === 2) this._jam(I);
    else if (i === 3) { SFX.smash(L_(I).keypad.x, 1.4, L_(I).keypad.z); a.st = 'dead'; this.int.kLed.material.color.setHex(0x101010); this._trigger(I, 'smash', true); this._panel(I); help('The panel is dead — and the bell outside is screaming.', 4); }
  }
  _disarm(I, how) { const a = I.al; a.st = 'off'; a.entry = 0; SFX.good(); this._panel(I); this.stats.alarms++; help(how === 'wires' ? '<b>Bypassed.</b> The panel thinks everything is fine.' : '<b>Disarmed.</b>', 3); }
  _jam(I) { const q = G.player.itemQty; if (!G.player.items.has('jammer') || q.jam <= 0 || I.al.jam > 0) { SFX.bad(); return; } q.jam--; I.al.jam = 75; SFX.good(); this._panel(I); help('<b>Jammer on.</b> Cameras blind, the panel can\'t call out — 75 seconds.', 4); }
  _alarmTick(I, dt) {
    const a = I.al, P = G.player;
    if (a.jam > 0) { a.jam -= dt; if (a.jam <= 0) { a.jam = 0; if (a.st === 'entry' || a.st === 'armed') help('The jammer\'s dead. The panel is back online.', 3); } }
    if (a.st === 'entry' && a.jam <= 0) { a.entry -= dt; a.beepT -= dt; if (a.beepT <= 0) { a.beepT = a.entry < 6 ? 0.25 : 0.9; SFX.beep(a.entry < 6 ? 3200 : 2600, 0.7); } if (a.entry <= 0) { help('Too slow — the alarm is going off.', 3); this._trigger(I, 'entry', true); } }
    // motion sensors (night): the office and the shop floor are instant zones
    if (a.mode === 'night' && (a.st === 'armed' || a.st === 'entry') && a.jam <= 0) {
      const sp = Math.hypot(P.vx, P.vz), inZ = (z) => P.x > z.x0 && P.x < z.x1 && P.z > z.z0 && P.z < z.z1;
      for (const p of I.pirs) { if (!p.alive || p.zone === 'stock') continue; const z = I.L.zones[p.zone]; if (!z || !inZ(z)) { p.t = 0; continue; } if (sp > 0.4) p.t += dt; if (p.obj) p.obj.led.material.color.setHex(p.t > 0 ? 0xff2020 : 0x401010); if (p.t > 0.35) { help('A motion sensor caught you.', 3); this._trigger(I, 'pir'); break; } }
      if (inZ(I.L.zones.sales) && sp > 0.4) { I.salesT = (I.salesT || 0) + dt; if (I.salesT > 0.6) { help('Motion on the shop floor.', 3); this._trigger(I, 'pir'); } }
    }
    this._panel(I);
    if (a.st === 'alarm' || a.st === 'entry') { const led = this.int.kLed; if (led) led.visible = Math.sin(G.time * 10) > 0; } else if (this.int.kLed) this.int.kLed.visible = true;
  }

  // ================================================================ safe
  _safeItems(e, night) {
    const K = e.kind, out = [], mk = (type, lo, hi) => out.push({ type, name: pick(LOOT[type].names), value: Math.round(rand(lo, hi) / 10) * 10, w: LOOT[type].w });
    if (K === 'jeweller') { for (let i = 0; i < (night ? 5 : 3); i++) mk(chance(0.6) ? 'jewel' : 'watch', 1800, 6500); mk('gold', 2000, 5000); }
    else if (K === 'pawn') { mk('watch', 600, 2400); mk('gold', 800, 2600); if (chance(0.5)) mk('jewel', 500, 2000); }
    else if (K === 'electronics' && chance(0.6)) mk('tech', 500, 1400);
    else if (K === 'pharmacy') mk('meds', 800, 2600);
    if (chance(0.4)) mk('docs', 400, 2400);
    return out;
  }
  _safePrompt(I) {
    const s = I.safe;
    if (s.looted && s.open) return 'Safe — empty'; if (s.open) return 'Empty the safe';
    if (s.tl > 0) return `Time lock — ${Math.ceil(s.tl)} s`; if (s.drill) return s.drill.jam ? 'Free the drill bit' : `Drilling… ${Math.round(s.drill.p * 100)}%`;
    if (s.charge) return 'Charge planted — get clear!'; if (!s.locked) return 'Open the safe';
    return 'Safe — crack it';
  }
  async _safeUse(I) {
    const s = I.safe, P = G.player, it = P.items, q = P.itemQty, pr = I.pr, sp = I.L.spots.safe;
    if (s.open) { if (!s.looted) this._lootSafe(I); return; }
    if (s.drill && s.drill.jam) { return this._channel(I, 'FREEING THE BIT', 1.2, () => { s.drill.jam = false; s.drill.nextJam = rand(7, 13); }); }
    if (s.drill || s.charge || s.tl > 0) return;
    if (!s.locked) return this._openSafe(I);
    const opts = [
      { label: 'Dial the combination', hint: I.know.safe ? pr.combo.map((c) => String(c).padStart(2, '0')).join('-') : 'you don\'t know it', disabled: !I.know.safe },
      { label: 'Crack the dial', hint: `listen for the wheels · ${pr.combo.length} numbers` },
      { label: 'Drill the lock', hint: it.has('drill') ? 'cordless drill · ~' + Math.round(this._drillTime(I)) + ' s · noisy' : 'needs a cordless drill', disabled: !it.has('drill') },
      { label: 'Thermal charge', hint: it.has('charge') && q.charge > 0 ? `${q.charge} left · loud · burns some of it` : 'needs a thermal charge', disabled: !(q.charge > 0) },
    ];
    const i = await this.ui.menu('SAFE', `${I.st.sec >= 2 ? 'A heavier model, with a time lock.' : 'Floor safe, dial lock.'}${I.al.st === 'armed' && I.al.jam <= 0 ? ' <span style="color:#ff8a7a">Alarmed.</span>' : ''}`, opts);
    if (this.cur !== I) return;
    if (i === 0 || i === 1) {
      const ok = await this.ui.dial({ combo: pr.combo, tol: (I.st.sec === 0 ? 1 : 0) + (G.venues && G.venues.perk('dial') ? 1 : 0), auto: i === 0, sub: i === 0 ? 'Spinning in the combination' : 'Turn slowly. Feel for the clunk.', onTick: () => { this.int.safeDial.rotation.z += 0.0628; } });
      if (!ok || this.cur !== I) return;
      if (i === 1) { this.stats.safes++; G.economy.addRep(4); } I.crime = true;
      if (pr.timeLock) { s.tl = 45; paintSafe('TIME LOCK ' + 45, '#7ab8ff'); help('<b>Time lock.</b> The door opens in 45 seconds. Hold your nerve.', 5); }
      else { s.locked = false; this._openSafe(I); }
    } else if (i === 2) {
      if (!this._safeAlarm(I)) { /* quiet */ }
      s.drill = { p: 0, jam: false, nextJam: rand(6, 11), T: this._drillTime(I) }; I.crime = true; const D = this.int.drill; D.visible = true; this._placeOnSafe(D, 0.62, 0.17); help('The drill is biting. It runs on its own — <b>free the bit</b> when it binds.', 5);
    } else if (i === 3) {
      q.charge--; s.charge = { t: 6 }; I.crime = true; const C = this.int.charge; C.visible = true; this._placeOnSafe(C, 0.55, 0.12); help('<b>Charge planted. Six seconds.</b> Get clear of the safe!', 4);
    }
  }
  _drillTime(I) { return 32 + I.st.sec * 12; }
  _placeOnSafe(o, y, out) { const sp = this.cur.L.spots.safe, yaw = sp.yaw; o.position.set(sp.x + Math.sin(yaw) * (0.45 + out) + Math.cos(yaw) * 0.0, y, sp.z + Math.cos(yaw) * (0.45 + out)); o.rotation.set(0, yaw + Math.PI, 0); }
  _safeAlarm(I) { if (I.al.st === 'armed' && I.al.jam <= 0) { this._trigger(I, 'safe'); return true; } return false; }
  _safeTick(I, dt) {
    const s = I.safe, P = G.player, sp = I.L.spots.safe;
    if (s.tl > 0) { s.tl -= dt; if (Math.floor(s.tl) !== Math.floor(s.tl + dt)) paintSafe('TIME LOCK ' + Math.max(0, Math.ceil(s.tl)), '#7ab8ff'); if (s.tl <= 0) { s.tl = 0; s.locked = false; paintSafe('OPEN', '#9aff9a'); SFX.good(); this._openSafe(I); } }
    if (s.drill) {
      const d = s.drill; LOOPS.drill.set(true, falloff(sp.x, 0.6, sp.z, 6) * 1.6, d.jam ? 0.55 : 1);
      if (!d.jam) { d.p += dt / d.T; d.nextJam -= dt; this.int.drillBit.rotation.y += dt * 40; if (d.nextJam <= 0 && d.p < 0.92) { d.jam = true; SFX.slip(); help('<b>The bit is binding.</b> Free it at the safe.', 3); } }
      if (d.p >= 1) { s.drill = null; this.int.drill.visible = false; LOOPS.drill.set(false); s.locked = false; this.stats.safes++; G.economy.addRep(4); SFX.gate(); help('The lock gives. <b>Open the safe.</b>', 4); this._safeAlarm(I); }
      if (I.open) for (const c of I.npcs) if (c.shopRole && !c.dead && !I.drillHeard && c.shopRole !== 'cust') { I.drillHeard = true; if (!I.rob) { this._trigger(I, 'safe'); } }
    } else LOOPS.drill.set(false);
    if (s.charge) {
      const c = s.charge, before = c.t; c.t -= dt; if (Math.floor(before * 2) !== Math.floor(c.t * 2)) SFX.fuse(); this.int.chargeLed.visible = Math.sin(G.time * (c.t < 2 ? 30 : 12)) > 0;
      if (c.t <= 0) {
        s.charge = null; this.int.charge.visible = false; s.locked = false; s.burnt = true; s.cash = Math.round(s.cash * 0.6 / 10) * 10; for (const x of s.items) x.value = Math.round(x.value * 0.5 / 10) * 10; this.stats.safes++; G.economy.addRep(5);
        const x = sp.x + Math.sin(sp.yaw) * 0.6, z = sp.z + Math.cos(sp.yaw) * 0.6;
        if (G.particles) { G.particles.explosion(x, 0.8, z, 0.45); G.particles.burst('spark', x, 0.8, z, 30, 6); G.particles.burst('smokeDark', x, 1.0, z, 10, 1.5); }
        if (G.audio) G.audio.explosion(x, 0.8, z); if (G.cam) G.cam.shake(0.7);
        const d = dist2(P.x, P.z, x, z); if (d < 2.6) P.damage((2.6 - d) * 30, null, 'explosion');
        for (const p of I.npcs) if (!p.dead && dist2(p.x, p.z, x, z) < 2.2) p.damage(60, P, 'explosion');
        this.int.scorch.visible = true; const sd = this.int.safeDoor; sd.rotation.y = -1.9; sd.position.y = 0; SFX.safeOpen(); s.open = true;
        if (!this._trigger(I, 'bang', true)) this._dispatch(I, 0.7, 'bang', 3);
        G.peds.alarm(this.front(I.shop).x, this.front(I.shop).z, 40, 'explosion', null);
        for (const q of I.cust) { q.setState('scripted'); q.idleAnim = 'cower'; }
        help('<b>The door is off.</b> Some of it burned. Grab what\'s left.', 4);
      }
    }
    // open door swing
    if (s.open && !s.burnt) { const sd = this.int.safeDoor; sd.rotation.y += (-1.6 - sd.rotation.y) * Math.min(1, dt * 3); }
    this.int.safeContents.visible = s.open;
    if (s.open) { const n = s.looted ? 0 : Math.min(8, Math.ceil(s.cash / 1500)); this.int.cashStacks.forEach((m, k) => { m.visible = k < n; }); this.int.safeJewels.visible = !s.looted && s.items.some((x) => x.type === 'jewel' || x.type === 'watch' || x.type === 'gold'); this.int.safeDocs.visible = !s.looted && s.items.some((x) => x.type === 'docs'); }
  }
  _openSafe(I) { const s = I.safe; s.open = true; SFX.safeOpen(); paintSafe('OPEN', '#9aff9a'); this._safeAlarm(I); I.crime = true; if (I.rob || I.open) I.robbed = I.robbed || !!I.rob; }
  _lootSafe(I) {
    const s = I.safe, P = G.player; if (s.looted) return;
    const w = s.cash * LOOT.cash.w + s.items.reduce((a, x) => a + x.w, 0); if (!this._fits(w)) return;
    s.looted = true; P.loot.cash += s.cash; for (const x of s.items) P.loot.items.push(x); I.loot += s.cash; if (!I.rob) I.burgled = true; else I.robbed = true;
    G.hud.pickupText(`+${fmtMoney(s.cash)}${s.items.length ? ` · ${s.items.length} valuables` : ''} (hot)`); if (G.audio) G.audio.play('cash', 0.7);
    help(`Safe emptied: <b>${fmtMoney(s.cash)}</b>${s.items.length ? ' and ' + s.items.map((x) => x.name.toLowerCase()).join(', ') : ''}.`, 6);
  }

  // ================================================================ other loot, the recorder, the power
  _case(I, c) {
    if (!c.broken) { c.broken = true; I.crime = true; if (c.obj) c.obj.glass.visible = false; SFX.smash(c.x, 1, c.z); if (G.particles) G.particles.burst('glass', c.x, 1.0, c.z, 18, 2.5); if (!this._trigger(I, 'glass')) { /* quiet */ } if (I.open && !I.rob) { this._startRobQuiet(I); } return; }
    if (c.n <= 0) { c.looted = true; help('Empty. They clear the cases at night.', 3); return; }
    const items = []; for (let k = 0; k < c.n; k++) items.push({ type: chance(0.65) ? 'jewel' : 'watch', name: '', value: Math.round(rand(500, 2600) * (I.shop.kind === 'jeweller' ? 1.6 : 0.7) / 10) * 10, w: 0.2 });
    for (const x of items) x.name = pick(LOOT[x.type].names);
    if (!this._fits(items.reduce((a, x) => a + x.w, 0))) return;
    c.looted = true; if (c.obj) c.obj.tray.visible = false; for (const x of items) G.player.loot.items.push(x); I.burgled = I.burgled || !I.rob; I.robbed = I.robbed || !!I.rob;
    G.hud.pickupText(`+${items.length} pieces of jewellery`); if (G.audio) G.audio.play('pickup', 0.6);
  }
  _startRobQuiet(I) { if (I.rob || !I.clerk || I.clerk.dead) { this._panic(I, 'shot'); return; } this._startRob(I); }
  _rackLoot(I) {
    const cb = G.combat, got = []; for (const id of ['pistol', 'smg', 'shotgun', 'rifle'].sort(() => Math.random() - 0.5).slice(0, 2)) { cb.give(id, WEAPONS[id].ammoPack); got.push(WEAPONS[id].name); }
    I.rack.looted = true; if (I.rack.obj) I.rack.obj.visible = false; I.crime = true; I.burgled = I.burgled || !I.rob; I.robbed = I.robbed || !!I.rob; G.hud.pickupText(got.join(' + ')); if (G.audio) G.audio.play('pickup', 0.6);
  }
  _dvrGone(I, how) {
    if (I.dvrGone) return; I.dvrGone = true; this.stats.dvrs++; I.crime = true;
    const d = this.int.dvr; if (how === 'shot') { d.rotation.set(0.2, 0.4, 0.15); if (G.particles) G.particles.burst('spark', d.position.x, d.position.y + 0.05, d.position.z, 16, 3); SFX.spark(d.position.x, d.position.y, d.position.z); } else d.visible = false;
    help(how === 'shot' ? 'The recorder is scrap. <b>No footage.</b>' : 'You pocket the hard drive. <b>No footage.</b>', 4);
  }
  _power(I, off) {
    I.powerOff = off; SFX.gate(); const lights = G.interiors.lights;
    lights.forEach((l, i) => { l.intensity = off ? (i === 2 ? 0.8 : 0.4) : l.userData.base; if (off) l.color.setHex(0xff3020); else l.color.setHex(I.L.lights[i][3]); });
    if (I.shell) I.shell.look = { tint: off ? 0x401818 : I.L.tint, level: off ? 0.18 : I.L.level * (I.night ? 0.5 : 1) }; else G.sky.setInterior(true, off ? 0x401818 : I.L.tint, off ? 0.18 : I.L.level * (I.night ? 0.5 : 1));
    for (const c of I.cams) if (c.obj) c.obj.ledMat.color.setHex(off || !c.alive ? 0x200808 : 0xff2020);
    help(off ? 'Lights out. <b>The cameras are dead</b>; the alarm runs on its battery.' : 'Power back on.', 4);
    if (off && I.open) { I.crime = true; for (const c of I.cust) { c.setState('scripted'); c.idleAnim = 'cower'; } if (I.clerk && !I.clerk.dead && !I.rob) { I.clerk.say('clerkTrespass'); I.trespT = Math.max(I.trespT, 6); } }
  }
  _exitBack(I) {
    const a = I.al; if ((a.st === 'armed' || a.st === 'entry') && a.jam <= 0) this._trigger(I, 'door');
    this.leaveFade('back');
  }
  _exitFront(I) { if (I.night) { const a = I.al; if ((a.st === 'armed' || a.st === 'entry') && a.jam <= 0) this._trigger(I, 'door'); } if (I.shell && I.shell.front) { I.shell.front.locked = false; I.frontOpened = true; } this.leaveFade('front'); }
  _channel(I, label, secs, fn) { if (I.chan) return; I.chan = { label, t: 0, T: secs, fn }; G.player.controlLocked = true; G.player.vx = G.player.vz = 0; }

  // ================================================================ cameras and shots
  _camTick(I, dt) {
    I.camT = (I.camT || 0) - dt; if (I.camT > 0) return; I.camT = 0.1;
    const P = G.player, hx = P.x, hy = P.y + 1.55, hz = P.z, masked = !!P.ch.look.mask, on = !I.powerOff && I.al.jam <= 0 && !I.dvrGone;
    let seeing = false, face = false;
    for (const c of I.cams) {
      if (c.obj) { c.obj.cone.visible = this.scout && c.alive; c.obj.led.visible = c.alive && !I.powerOff && (I.al.jam > 0 ? Math.sin(G.time * 20) > 0 : true); }
      if (!c.alive || !on) continue;
      const dx = hx - c.x, dy = hy - c.y, dz = hz - c.z, d = Math.hypot(dx, dy, dz); if (d > c.range) continue;
      if ((dx * c.fx + dy * c.fy + dz * c.fz) / d < Math.cos(c.fov)) continue;
      if (!G.col.lineOfSight(c.x + c.fx * 0.3, c.y + c.fy * 0.3, c.z + c.fz * 0.3, hx, hy, hz)) continue;
      seeing = true; const hd = Math.hypot(dx, dz) || 1; if ((-dx * Math.sin(P.yaw) - dz * Math.cos(P.yaw)) / hd > -0.15) face = true;
    }
    I.rec = seeing; I.recFace = seeing && face && !masked; if (seeing && masked) I.recMasked = true;
    if (I.recFace) I.tape += 0.1;
    this.ui.recOn = seeing ? (masked ? 'MASKED' : !face ? 'RECORDING' : I.crime ? 'FACE ON TAPE' : 'ON CAMERA') : null;
    for (const p of I.pirs) if (p.obj) p.obj.root.visible = true;
  }
  // combat.js calls this for every player bullet; true = it hit something of ours first
  bullet(ox, oy, oz, dx, dy, dz, r) {
    const I = this.cur; let best = r.t, hit = null;
    const test = (x, y, z, rad, obj) => { const ex = x - ox, ey = y - oy, ez = z - oz, t = ex * dx + ey * dy + ez * dz; if (t < 0 || t > best) return; const qx = ox + dx * t - x, qy = oy + dy * t - y, qz = oz + dz * t - z; if (qx * qx + qy * qy + qz * qz < rad * rad) { best = t; hit = obj; } };
    if (I) {
      for (const c of I.cams) if (c.alive) test(c.x, c.y - 0.06, c.z, 0.17, { k: 'cam', c });
      if (!I.dvrGone) { const d = this.int.dvr.position; test(d.x, d.y + 0.04, d.z, 0.22, { k: 'dvr' }); }
      if (I.al.st !== 'dead') { const kp = I.L.spots.keypad; test(kp.x, kp.y, kp.z, 0.17, { k: 'panel' }); }
      for (const c of I.cases) if (!c.broken) test(c.x, 0.85, c.z, 0.42, { k: 'case', c });
    }
    if ((!I || !this.inside) && this.near.length && this._int) {
      for (const c of this.int.extCams) if (c.root.visible && c.shop && !this.st(c.shop).extCamDead) test(c.root.position.x, c.root.position.y, c.root.position.z, 0.18, { k: 'ext', c });
    }
    if (I && this.inside) this._gunshot(I, r, hit);
    if (!hit) return false;
    r.kind = 'shop'; r.t = best; r.x = ox + dx * best; r.y = oy + dy * best; r.z = oz + dz * best; r.obj = null;
    if (hit.k === 'cam') { const c = hit.c; c.alive = false; this.stats.cams++; if (c.obj) { c.obj.ledMat.color.setHex(0x200808); c.obj.root.rotation.z += 0.7; c.obj.root.rotation.x += 0.3; c.obj.cone.visible = false; } SFX.spark(r.x, r.y, r.z); if (G.particles) G.particles.burst('spark', r.x, r.y, r.z, 14, 3); if (I) I.crime = true; }
    else if (hit.k === 'dvr') this._dvrGone(I, 'shot');
    else if (hit.k === 'panel') { I.al.st = 'dead'; SFX.spark(r.x, r.y, r.z); if (G.particles) G.particles.burst('spark', r.x, r.y, r.z, 12, 3); this._trigger(I, 'smash', true); this._panel(I); }
    else if (hit.k === 'case') this._case(I, hit.c);
    else if (hit.k === 'ext') { const st = this.st(hit.c.shop); st.extCamDead = true; this.stats.cams++; SFX.spark(r.x, r.y, r.z); if (G.particles) G.particles.burst('spark', r.x, r.y, r.z, 14, 3); }
    return true;
  }
  _gunshot(I, r, hit) {
    if (I.gunT && G.time - I.gunT < 0.6) return; I.gunT = G.time; I.crime = true;
    const R = I.rob;
    if (R && R.phase === 'intimidate' && !(r.kind === 'char' && !hit)) { R.meter = clamp(R.meter + 0.3, 0, 1); if (I.clerk && !I.clerk.dead) I.clerk.say('clerkHoldup'); }
    if (!R && I.open && I.clerk && !I.clerk.dead && !hit) { this._startRob(I); if (I.rob && I.rob.meter !== undefined) I.rob.meter = 0.35; }
    else this._panic(I, 'shot');
  }

  // ================================================================ per frame
  update(dt) {
    const P = G.player; if (!P || !this._ensure()) return;
    this.px = P.interior && P.interior.exitX !== undefined ? P.interior.exitX : P.x; this.pz = P.interior && P.interior.exitZ !== undefined ? P.interior.exitZ : P.z;
    this._keys(dt); this._regen(dt); this._looks(); this._policeTick(dt); this._lootTick(dt); if (G.venues) G.venues.update(dt);
    if (this._bi < this.list.length) this._indexBacks(60);
    if (G.inworld) { this._inPlaceTick(dt); this._pickT = (this._pickT || 0) - dt; if (this._pickT <= 0) { this._pickT = 0.3; this._pickActive(); } }
    if (this.cur) this._inside(dt);
    if (!this.inside) { this._outside(dt); this._walkIn(dt); this._blipTick(dt); this._hudOut(); }
    if (this._walk) this._walkTick(dt);
    if (G.buildings) G.buildings.update(dt);
    this._gunTick(dt);
    if (this.bellAt) { if (G.time > this.bellAt.until) { this.bellAt = null; LOOPS.bell.set(false); } else if (!this.inside) LOOPS.bell.set(true, falloff(this.bellAt.x, 3, this.bellAt.z, 22) * 1.4); }
    const day = G.sky.dayCount; if (day !== this.lastDay) { if (this.lastDay >= 0 && P.items.has('burner')) setTimeout(() => this._tip(), 4000); this.lastDay = day; }
    for (let i = this.pend.length - 1; i >= 0; i--) { const q = this.pend[i]; if (abs() >= q.at) { this.pend.splice(i, 1); const e = this.byId.get(q.id); if (!e) continue; if (q.kind === 'tape') this.identify(e, 'the tape, found when they opened up'); else G.hud.notify('NEWS', `${e.name} was found cleaned out this morning. The PVPD has no suspects.`, 'info', 6); } }
  }
  // ---- Iron Sights storefronts: a lit blade sign with a pistol on it sticking out over the sidewalk (seen from down the
  // street) and a GUNS · AMMO · ARMOR banner over the windows, so nobody mistakes the place for a bar
  _gunSigns() {
    const mk = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const pistol = new Path2D('M2.2 6.6H21.6V10.9H13.6Q13.5 14 10.5 13.8L9.1 19.4H4.3L6.1 10.9H2.2ZM19.4 5.2H21V6.6H19.4ZM10.4 10.9Q10.6 12.6 12.1 12.4L12.2 10.9Z');
    const blade = mk(256, 512, (x, w, h) => {
      x.fillStyle = '#121010'; x.fillRect(0, 0, w, h); x.strokeStyle = '#ffb03d'; x.lineWidth = 14; x.strokeRect(10, 10, w - 20, h - 20);
      x.save(); x.translate(w / 2 - 92, 48); x.scale(7.6, 7.6); x.fillStyle = '#ffb03d'; x.fill(pistol); x.restore();
      x.fillStyle = '#ffe6b0'; x.textAlign = 'center'; x.font = '800 92px Rajdhani, Arial Narrow, Arial, sans-serif'; x.fillText('GUNS', w / 2, 318); x.font = '800 64px Rajdhani, Arial Narrow, Arial, sans-serif'; x.fillStyle = '#ffb03d'; x.fillText('AMMO', w / 2, 392); x.font = '700 40px Rajdhani, Arial, sans-serif'; x.fillStyle = '#9fe38a'; x.fillText('OPEN 24 H', w / 2, 462);
    });
    const banner = mk(1024, 128, (x, w, h) => {
      x.fillStyle = '#161210'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffb03d'; x.fillRect(0, 0, w, 8); x.fillRect(0, h - 8, w, 8);
      for (const sx of [70, w - 70]) { x.save(); x.translate(sx - 44, 22); x.scale(3.7, 3.7); x.fillStyle = '#ffb03d'; x.fill(pistol); x.restore(); }
      x.fillStyle = '#fff1d6'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 76px Rajdhani, Arial Narrow, Arial, sans-serif'; x.fillText('GUNS · AMMO · ARMOR', w / 2, h / 2 + 3);
    });
    const mB = new THREE.MeshBasicMaterial({ map: blade, toneMapped: false, color: 0xd8d8d8 }), mN = new THREE.MeshBasicMaterial({ map: banner, toneMapped: false, color: 0xd0d0d0 }), mF = new THREE.MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.6, metalness: 0.5 });
    const gBlade = new THREE.PlaneGeometry(1.45, 2.9), gBan = new THREE.PlaneGeometry(6.6, 0.82), gArm = new THREE.BoxGeometry(0.08, 0.08, 2.1), gFrame = new THREE.BoxGeometry(1.57, 3.02, 0.1), gBanBack = new THREE.BoxGeometry(6.8, 0.96, 0.12);
    this.gunSignRoot = new THREE.Group(); this.gunSignRoot.name = 'gun store signs'; this.scene.add(this.gunSignRoot);
    for (const e of this.list) {
      if (e.kind !== 'gunshop' || !e.poi || !POI[e.poi]) continue;
      const p = POI[e.poi], dx = p.dir.x, dz = p.dir.z, tx = dz, tz = -dx, w = p.w || 16, y0 = M.groundHeight(p.front.x, p.front.z);
      const g = new THREE.Group(); g.position.set(p.door.x, y0, p.door.z); g.rotation.y = Math.atan2(dx, dz); this.gunSignRoot.add(g);
      // the blade: perpendicular to the wall at one end of the frontage, both faces printed
      const bx = w / 2 - 1.3, bl = new THREE.Group(); bl.position.set(bx, 3.25, 1.25); bl.rotation.y = Math.PI / 2; g.add(bl);
      const fr = new THREE.Mesh(gFrame, mF); bl.add(fr); const f1 = new THREE.Mesh(gBlade, mB); f1.position.z = 0.056; bl.add(f1); const f2 = new THREE.Mesh(gBlade, mB); f2.position.z = -0.056; f2.rotation.y = Math.PI; bl.add(f2);
      for (const yy of [1.3, -1.3]) { const a = new THREE.Mesh(gArm, mF); a.position.set(bx, 3.25 + yy, 1.05); g.add(a); }
      // the banner over the windows, below the name sign
      const bb = new THREE.Mesh(gBanBack, mF); bb.position.set(0, 4.22, 0.42); g.add(bb); const bn = new THREE.Mesh(gBan, mN); bn.position.set(0, 4.22, 0.49); g.add(bn);
      void tx; void tz;
    }
    this.gunSignRoot.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); }); this.gunSignRoot.updateMatrixWorld(true);
  }
  // ---- Iron Sights: every gun store is on the radar and the map (interiors.js door markers, blip 'gun'); the nearest one
  // also sits on the radar's edge wherever you are, and after the prologue a one-time hint points at the icon
  gunStores() { return this.list.filter((e) => e.kind === 'gunshop'); }
  nearestOf(kind, x = G.player.x, z = G.player.z) { let best = null, bd = Infinity; for (const e of this.list) { if (e.kind !== kind || !e.poi) continue; const d = dist2(e.x, e.z, x, z); if (d < bd) { bd = d; best = e; } } return best; }
  _gunTick(dt) {
    this._gunT = (this._gunT || 0) - dt; if (this._gunT > 0) return; this._gunT = 1;
    const P = G.player; if (!this._gunMk) this._gunMk = G.markers.list.filter((m) => m.poi && m.poi.kind === 'gunshop' && m.blip);
    const near = this.nearestOf('gunshop', this.px, this.pz); for (const m of this._gunMk) m.blip.far = !!near && m.poi.id === near.poi && dist2(m.x, m.z, P.x, P.z) > 140;
    const E = G.economy, ok = G.mode === 'play' && !P.interior && !P.dead && !(G.missions && G.missions.active) && G.story && G.story.has && G.story.has('welcome') && !(G.hud && G.hud.cinema);
    if (!ok || E.flags.gunHint) { this._gunHintT = 0; return; }
    this._gunHintT = (this._gunHintT || 0) + 1; if (this._gunHintT < 25 || !near) return;
    E.flags.gunHint = true; const d = dist2(near.x, near.z, P.x, P.z), dn = M.districtAt(near.x, near.z);
    G.hud.notify('IRON SIGHTS', `Gun stores are open 24 hours. Nearest: ${dn ? dn.name : 'nearby'}, ${d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m'} away.`, 'info', 9);
    help({ kbm: 'Gun stores are the <b style="color:#ffb03d">orange pistol</b> on the radar and the map ([[key:KeyM]]). Pistols, ammo and armour from the first visit.', pad: 'Gun stores are the <b style="color:#ffb03d">orange pistol</b> on the radar and the map ([[BACK]]). Pistols, ammo and armour from the first visit.', touch: 'Gun stores are the <b style="color:#ffb03d">orange pistol</b> on the radar and the map. Pistols, ammo and armour from the first visit.' }, 8);
  }
  _ensure() { const P = G.player; if (!P) return false; if (!P.items) P.items = new Set(); if (!P.itemQty) P.itemQty = { pick: 0, charge: 0, jam: 0 }; if (!P.loot) P.loot = { cash: 0, items: [] }; return true; }
  _keys() {
    // pad: the d-pad is context-sensitive (input.js dpadMap): inside a shop left / right / down are scout, mask, jam
    const P = G.player, inp = G.input, pad = inp.pad.hit, ui = this.ui; if (ui.open || P.controlLocked || P.dead || G.mode !== 'play') { ui.takeTouch('mask'); ui.takeTouch('jam'); ui.takeTouch('scout'); return; }
    if ((inp.hitKeys.has('KeyB') || pad.mask || ui.takeTouch('mask')) && P.items.has('mask') && !P.inVehicle) { const l = P.ch.look; l.mask = !l.mask; if (G.audio) G.audio.play('switch', 0.5); G.hud.pickupText(l.mask ? 'Mask on' : 'Mask off'); if (this.cur && l.mask && this.cur.clerk && !this.cur.clerk.dead && !this.cur.rob && this.cur.open) this.cur.clerk.say('clerkMasked'); }
    if (P.inVehicle) return;
    if ((inp.hitKeys.has('KeyJ') || pad.jam || ui.takeTouch('jam')) && P.items.has('jammer')) { if (this.inside) this._jam(this.cur); else { const e = this.near.find((s) => { const b = this.back(s); return b && dist2(b.ex, b.ez, P.x, P.z) < 14; }); if (e && P.itemQty.jam > 0) { P.itemQty.jam--; this.preJam = { id: e.id, until: G.time + 75 }; SFX.good(); help(`Jamming <b>${e.name}</b>'s alarm line — 75 seconds.`, 4); } } }
    if ((inp.hitKeys.has('KeyI') || pad.scout || ui.takeTouch('scout')) && this.inside) { this.scout = !this.scout; if (G.audio) G.audio.play('select', 0.4); }
  }
  _regen(dt) { const r = this.regen; if (!r) return; const k = Math.min(r.left, r.left / Math.max(0.1, r.t) * dt); G.player.heal(k); r.left -= k; r.t -= dt; if (r.t <= 0 || r.left <= 0) this.regen = null; }
  // keep bought accessories through outfit changes; drop the description when the look changes
  _looks() {
    const P = G.player, l = P.ch.look;
    if (P.outfit !== this.lastOutfit) { this.lastOutfit = P.outfit; const o = OUTFITS[P.outfit]; for (const k in this.acc) if (!(o && o.style && o.style[k])) l[k] = this.acc[k]; if (this.look) Object.assign(l, this.look); }
    const id = this.ident; if (id && (P.outfit !== id.outfit || l.hairStyle !== id.hair || l.beard !== id.beard || l.hair !== id.col)) { this.ident = null; G.hud.notify('NEW LOOK', 'You don\'t match the description from the tape any more.', 'info', 6); }
  }
  _policeTick(dt) {
    const pol = G.police, P = G.player; if (!pol) return;
    if (this.cur && this.inside && pol.level > 0) { const f = this.front(this.cur.shop); pol.lastSeen.x = f.x; pol.lastSeen.z = f.z; pol.unseenT = Math.min(pol.unseenT, 3); }
    const id = this.ident; if (!id) return;
    if (abs() > id.until) { this.ident = null; return; }
    if (pol.level > 0) { id.low = pol.seen ? 0 : id.low + dt; if (id.low < 90) pol.unseenT = Math.min(pol.unseenT, 18 + pol.level * 8 - 3); else if (!id.laid) { id.laid = true; G.hud.notify('LYING LOW', 'Nobody has seen you for a while. The heat can cool off now.', 'info', 5); } }
    else if (!P.ch.look.mask && !P.interior && !P.dead) { id.scanT = (id.scanT || 0) - dt; if (id.scanT <= 0) { id.scanT = 0.6; for (const c of G.peds.list) { if (c.role !== 'cop' || c.dead || c.vehicle) continue; const d = dist2(c.x, c.z, P.x, P.z); if (d < 18 && G.col.lineOfSight(c.x, c.y + 1.6, c.z, P.x, P.y + 1.4, P.z)) { pol.setLevel(2); c.say('copRecognise', true); G.hud.help('That cop <b>recognised you</b> from the tape.', 3); break; } } } }
  }
  weight() { const L = G.player.loot; return L.cash * LOOT.cash.w + L.items.reduce((a, x) => a + x.w, 0); }
  cap() { return G.player.items.has('duffel') ? CAPACITY.duffel : CAPACITY.pockets; }
  _fits(w) { if (this.weight() + w <= this.cap() + 0.01) return true; help(G.player.items.has('duffel') ? 'Your bag is full. <b>Stash or fence</b> what you\'re carrying.' : 'Your pockets are full. A <b>duffel bag</b> (hardware or pawn shops) carries far more.', 4); SFX.bad(); return false; }
  _lootTick(dt) {
    const P = G.player, L = P.loot, w = this.weight(), cap = this.cap();
    P.loadMul = w <= cap * 0.35 ? 1 : 1 - 0.35 * clamp((w - cap * 0.35) / (cap * 0.65), 0, 1);
    if (L.cash > 0) {
      const lc = this.lastCrime, far = !lc || dist2(P.x, P.z, lc.x, lc.z) > 90 || G.time - lc.t > 240;
      if (G.police.level === 0 && !this.inside && far && !P.dead && !P.interior) { this.cleanT += dt; if (this.cleanT > 5) { const n = L.cash; L.cash = 0; this.cleanT = 0; G.economy.earn(n, 'Clean getaway'); this.stats.stolen += n; G.hud.notify('CLEAN GETAWAY', `${fmtMoney(n)} in stolen cash is yours to spend.${L.items.length ? ' Sell the valuables to a pawn shop or a jeweller, or stash them at a safehouse.' : ''}`, 'money', 7); } }
      else this.cleanT = 0;
    }
    // stash point in a safehouse
    const ic = G.interiors && G.interiors.cur; if (ic && ic.id === 'safehouse') { if (!this.stashM) { const t = ic.t, s = t.spots.wardrobe, q = ic.toWorld ? ic.toWorld(s.x - 1.2 - t.x0, s.z + 0.6 - t.z0) : { x: s.x - 1.2, z: s.z + 0.6 }; this.stashM = G.markers.add({ x: q.x, z: q.z, r: 0.9, style: 'ring', color: 0x9fe38a, prompt: () => (P.loot.cash || P.loot.items.length ? 'Stash the loot' : this.stash.length ? `Stash — ${this.stash.length} valuables` : 'Stash (empty)'), onUse: () => this._stashUse() }); } }
    else if (this.stashM) { G.markers.remove(this.stashM); this.stashM = null; }
    const parts = []; if (L.cash) parts.push(`${fmtMoney(L.cash)} hot`); if (L.items.length) parts.push(`${L.items.length} valuable${L.items.length > 1 ? 's' : ''}`);
    this.ui.lootTxt = parts.length ? `LOOT  ${parts.join(' · ')}  ·  ${w.toFixed(1)} / ${cap} kg${G.police.level > 0 ? '  ·  lose the cops to keep it' : ''}` : null;
  }
  async _stashUse() {
    const P = G.player, L = P.loot;
    if (L.cash || L.items.length) { if (L.cash) { G.economy.earn(L.cash, 'Stashed'); this.stats.stolen += L.cash; L.cash = 0; } for (const x of L.items) this.stash.push(x); const n = L.items.length; L.items.length = 0; G.hud.notify('STASHED', `The cash is clean${n ? ` and ${n} valuables are under the floorboards` : ''}.`, 'money', 5); return; }
    if (!this.stash.length) return;
    const i = await this.ui.menu('STASH', `${this.stash.length} valuables`, [{ label: 'Take everything with you', hint: 'to sell at a fence' }, { label: 'Leave it', hint: '' }]);
    if (i === 0) { for (const x of this.stash.splice(0)) P.loot.items.push(x); }
  }
  onRespawn(kind) {
    const L = G.player && G.player.loot; if (L && (L.cash || L.items.length)) { G.hud.notify('LOOT LOST', kind === 'busted' ? 'The PVPD logged everything you were carrying as evidence.' : 'Whatever you were carrying is gone.', 'warn', 6); L.cash = 0; L.items.length = 0; }
    if (kind === 'busted') this.ident = null;
  }

  // ================================================================ inside, per frame
  _inside(dt) {
    const I = this.cur, P = G.player; I.t += dt;
    if (MATS.winlight && G.sky && !I.shell) { const dl = clamp(G.sky.daylight ?? 1, 0, 1); MATS.winlight.color.setRGB(0.035 + dl * 1.25, 0.045 + dl * 1.35, 0.08 + dl * 1.5); }
    this._people(I, dt); this._robTick(I, dt); this._alarmTick(I, dt); this._safeTick(I, dt); this._camTick(I, dt); this._doorsTick(I, dt);
    if (G.venues) G.venues.onUpdate(I, dt);
    // channels (short "hold still" actions)
    if (I.chan) { const c = I.chan; c.t += dt; P.vx = P.vz = 0; if (c.t >= c.T) { I.chan = null; P.controlLocked = false; try { c.fn(); } catch (err) { console.error(err); } } }
    // staff notice you in the back during business hours
    if (I.open && !I.rob && !I.crime && (!I.shell || this.inside)) { const z = I.L.zones, inB = (q) => q && P.x > q.x0 && P.x < q.x1 && P.z > q.z0 && P.z < q.z1; if (inB(z.stock) || inB(z.office) || inB(z.clerk)) { I.trespT += dt; if (I.trespT > 1.2 && !I.trespSaid && I.clerk && !I.clerk.dead) { I.trespSaid = true; I.clerk.say('clerkTrespass', true); } if (I.trespT > 9) { I.crime = true; this._trigger(I, 'panic'); help('The clerk <b>called it in</b>.', 3); } } else I.trespT = Math.max(0, I.trespT - dt * 0.5); }
    if (I.mgrCalling && G.time > I.mgrCalling && I.mgr && !I.mgr.dead && I.mgr.idleAnim === 'phone') { I.mgrCalling = 0; I.called = true; this._dispatch(I, 0.8, 'manager', 2); }
    // the office monitor shows live feeds while you are near it
    const mo = I.L.spots.monitor; if (!G.noRender && G.quality && G.quality.level >= 1 && dist2(P.x, P.z, mo.x, mo.z) < 4.5) this.int.feeds(I, dt, !I.powerOff && I.al.jam <= 0 && !I.dvrGone);
    if (!I.shell || this.inside) this._hudIn(I);
  }
  _doorsTick(I, dt) {
    const P = G.player; if (I.shell) return;
    for (const D of this.int.doors) {
      if (!D.pivot.visible || !D.def) continue; const d = D.def;
      const cx = D.pivot.position.x + (d.axis === 'x' ? (d.a1 - d.a0) / 2 : 0), cz = D.pivot.position.z + (d.axis === 'x' ? 0 : (d.a1 - d.a0) / 2);
      let near = dist2(P.x, P.z, cx, cz) < 1.6; if (!near) for (const p of I.npcs) if (!p.dead && (p.state === 'goto' || p.state === 'attack') && dist2(p.x, p.z, cx, cz) < 1.4) { near = true; break; }
      const isBack = D === this.int.doors[2]; D.want = near && !isBack ? 1 : 0;
      D.open += (D.want - D.open) * Math.min(1, dt * 6); D.pivot.rotation.y = D.base + D.open * 1.45 * (d.n || 1);
      if (D.col) D.col.dead = D.open > 0.5;
    }
  }
  _hudIn(I) {
    const ui = this.ui, R = I.rob, a = I.al, s = I.safe;
    if (R && R.phase === 'intimidate') ui.meter('int', 'INTIMIDATE', R.meter, Math.round(R.meter * 100) + '%', R.meter > 0.7 ? '#6aff7a' : '#ffb03d');
    if (R && R.phase === 'empty') ui.meter('reg', R.stall > 0 ? 'STALLING' : 'REGISTER', R.prog, R.stall > 0 ? 'SHOUT!' : Math.round(R.prog * 100) + '%', R.stall > 0 ? '#ff5a48' : '#6aff7a', R.stall > 0);
    if (a.st === 'entry') ui.meter('entry', 'ENTRY DELAY', a.entry / 20, fmtTime(a.entry), '#ff5a48', a.entry < 6);
    if (a.jam > 0) ui.meter('jam', 'JAMMER', a.jam / 75, fmtTime(a.jam), '#c89aff');
    if (s.drill) ui.meter('drill', s.drill.jam ? 'BIT JAMMED' : 'DRILL', s.drill.p, s.drill.jam ? 'FREE IT' : Math.round(s.drill.p * 100) + '%', s.drill.jam ? '#ff5a48' : '#ffd23d', s.drill.jam);
    if (s.charge) ui.meter('charge', 'CHARGE', s.charge.t / 6, fmtTime(s.charge.t), '#ff5a48', true);
    if (s.tl > 0) ui.meter('tl', 'TIME LOCK', 1 - s.tl / 45, fmtTime(s.tl), '#7ab8ff');
    if (I.chan) ui.meter('chan', I.chan.label, I.chan.t / I.chan.T, '', '#9fe38a');
    if (a.eta && G.player.items.has('scanner')) { const t = a.eta - G.time; if (t > -20) ui.meter('eta', 'PVPD ETA', clamp(t / 60, 0, 1), t > 0 ? fmtTime(t) : 'ON SCENE', '#5a9bff', t < 10); }
    if (this.scout) ui.meter('scout', 'SCOUT', 1, `${I.cams.filter((c) => c.alive).length} CAM · ${I.al.mode === 'night' ? I.pirs.length + ' PIR' : 'PIR OFF'}`, '#ff3a2a');
    const dev = G.input.lastDevice, kb = dev === 'kbm' || dev === 'pad', it = G.player.items, K = (a) => GL.actGlyph(a); // keys or pad glyphs (glyphs.js)
    const bits = []; if (R && R.phase !== 'done' && R.phase !== 'rosa') bits.push(K('shout') + ' shout'); if (it.has('mask')) bits.push(K('mask') + ' mask'); bits.push(K('scout') + ' scout'); if (it.has('jammer')) bits.push(K('jam') + ' jam');
    ui.hint = kb && (R || I.crime || I.burgle) ? bits.join(' · ') : '';
    ui.touchSet = ['scout', it.has('mask') ? 'mask' : '', it.has('jammer') ? 'jam' : '', R && R.phase !== 'done' ? 'shout' : ''].join(' ');
  }
  _hudOut() { const ui = this.ui; ui.hint = ''; ui.touchSet = G.player.items.has('mask') ? 'mask' : ''; if (!this.post) ui.recOn = null; if (this.preJam && this.preJam.until > G.time) ui.meter('jam', 'JAMMER', (this.preJam.until - G.time) / 75, fmtTime(this.preJam.until - G.time), '#c89aff'); }

  // ================================================================ menus, saves
  statRows() { const s = this.stats; return [[s.holdups, 'Shops held up'], [s.burglaries, 'Shops burgled'], [s.safes, 'Safes cracked'], [s.cams, 'Cameras destroyed'], [s.alarms, 'Alarms beaten'], [fmtMoney(s.stolen), 'Taken from shops']]; }
  serialize() {
    const P = G.player, out = {}; const now = abs();
    for (const id in this.state) { const s = this.state[id]; if (s.sec || s.closedUntil > now || s.sawFace || s.safeEmpty || s.robCount || s.extCamDead) out[id] = { sec: s.sec, closedUntil: s.closedUntil, sawFace: s.sawFace, safeEmpty: s.safeEmpty, robCount: s.robCount, upgrade: s.upgrade, extCamDead: !!s.extCamDead }; }
    return { v: 1, st: out, items: P.items ? [...P.items] : [], qty: P.itemQty || {}, loot: P.loot || { cash: 0, items: [] }, stash: this.stash, stats: this.stats, tips: this.tips, look: this.look, acc: this.acc, vn: G.venues ? G.venues.serialize() : null, bl: G.buildings ? G.buildings.serialize() : null };
  }
  deserialize(d) {
    this.reset(); if (!d || d.v !== 1) return; const P = G.player;
    for (const id in d.st || {}) this.state[id] = Object.assign(this.st(id), d.st[id]);
    P.items = new Set(d.items || []); P.itemQty = Object.assign({ pick: 0, charge: 0, jam: 0 }, d.qty); P.loot = { cash: (d.loot && d.loot.cash) || 0, items: (d.loot && d.loot.items) || [] };
    this.stash = d.stash || []; this.stats = Object.assign(this._zeroStats(), d.stats); this.tips = d.tips || {}; this.look = d.look || null; this.acc = d.acc || {};
    const l = P.ch.look; if (this.look) Object.assign(l, this.look); Object.assign(l, this.acc); this.lastOutfit = P.outfit;
    if (G.venues) G.venues.deserialize(d.vn); if (G.buildings) G.buildings.deserialize(d.bl);
  }
  reset() {
    if (this.cur) this.leave(true, true);
    if (G.venues) G.venues.reset(); if (G.buildings) G.buildings.reset();
    this.state = {}; this.stats = this._zeroStats(); this.stash = []; this.tips = {}; this.ident = null; this.pend = []; this.acc = {}; this.look = null; this.stockMem = {}; this.post = null; this.regen = null; this.lastCrime = null; this.preJam = null; this.bellAt = null; LOOPS.bell.set(false); LOOPS.drill.set(false);
    const P = G.player; if (!P) return; P.items = new Set(); P.itemQty = { pick: 0, charge: 0, jam: 0 }; P.loot = { cash: 0, items: [] }; P.loadMul = 1; P.ch.look.mask = false; P.ch.look.tattoo = 0; this.lastOutfit = null;
    if (G.police && G.police.pending) G.police.pending.length = 0;
  }
}
function e_rosa(I) { return I.rob && I.rob.phase === 'rosa'; }
function L_(I) { return I.L.spots; }
