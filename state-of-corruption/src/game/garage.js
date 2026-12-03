// Personal vehicles and safehouse garages.
// Every car you own is a record in G.economy.garage: { id, type, color, mods, perf, name, cls, home, destroyed, bought, ref }.
// A car becomes yours when you buy it (Apex Motors), store it in a garage, or spend money on it at a mod shop. Each owned
// safehouse has a four-bay garage behind a roll-up door beside the front door: drive in to park (the bay is yours), walk
// in through the side door to look over the collection and drive any of them out. The last car you took out is your
// personal vehicle: it carries its mods and tune, it is on the radar when you're not in it, it waits outside the
// safehouse you wake up at, the phone (Car tab) can have a mechanic drop it near you or mark it on the map, and if it is
// destroyed Harbor Mutual will put it back in its garage for a claim fee.
import * as THREE from 'three';
import { G } from '../g.js';
import { POI, groundHeight, isRoad, SIDEWALK } from '../world/map.js';
import { Builder, lin } from '../world/geo.js';
import { MATS } from '../world/city.js';
import { VT } from '../entities/vehicleTypes.js';
import { GR, buildGarage, paintSigns } from '../world/modshopint.js';
import * as TU from './tuning.js';
import { clamp, dist2, fmtMoney, el } from '../util.js';

export const SLOTS = 4;
const SAFES = ['safe1', 'safe2', 'safe3', 'safe4'];
const DELIVER = 200;
const clone = (o) => (o ? JSON.parse(JSON.stringify(o)) : null);
const CSS = `.ph-act{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}.ph-act button{all:unset;cursor:pointer;padding:4px 9px;border-radius:7px;background:rgba(255,255,255,.1);font:700 11.5px var(--body);letter-spacing:.6px;text-transform:uppercase;color:#eef1f5}.ph-act button:hover,.ph-act button:focus-visible{background:var(--amber,#ffb03d);color:#141414;outline:none}.ph-act button[disabled]{opacity:.35;pointer-events:none}.ph-row.pv b::after{content:" ★";color:var(--amber,#ffb03d)}`;

export class Garages {
  constructor() {
    this.E = G.economy; this.room = null; this.cur = null; this.pvId = 0; this.next = 1; this.blip = null; this.delivery = null; this.normT = 0; this.helpT = 0;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.frames = {}; for (const id of SAFES) if (POI[id]) this.frames[id] = this._frame(id);
    const prev = G.vehicles.onDestroyed; G.vehicles.onDestroyed = (v) => { if (prev) prev(v); this._destroyed(v); };
  }
  get recs() { return this.E.garage; }
  get pv() { return this.recs.find((r) => r.id === this.pvId) || null; }
  set pv(r) { this.pvId = r ? r.id : 0; }
  capacity() { return SLOTS * Math.max(1, SAFES.filter((id) => this.E.owns(id)).length); }
  full() { return this.recs.length >= this.capacity(); }
  countAt(home) { return this.recs.filter((r) => r.home === home).length; }
  live(r) { const v = r && r.ref; return v && !v.removed && !v.exploded ? v : null; }
  recFor(v) { if (!v) return null; return this.recs.find((r) => r.ref === v) || (v.recId ? this.recs.find((r) => r.id === v.recId) : null) || null; }
  // an owned safehouse garage with a free bay, nearest the player first
  freeHome(prefer = null) {
    const P = G.player, own = SAFES.filter((id) => this.E.owns(id) && POI[id] && this.countAt(id) < SLOTS);
    if (prefer && own.includes(prefer)) return prefer;
    own.sort((a, b) => dist2(POI[a].front.x, POI[a].front.z, P.x, P.z) - dist2(POI[b].front.x, POI[b].front.z, P.x, P.z));
    return own[0] || null;
  }
  register(v, home = null) {
    const had = this.recFor(v); if (had) return had;
    const h = home && this.countAt(home) < SLOTS ? home : this.freeHome(); if (!h) return null;
    const r = { id: this.next++, type: v.type, color: v.color, mods: clone(v.mods), perf: v.perf ? { ...v.perf } : null, name: v.s.name, cls: v.s.cls, home: h, destroyed: false, ref: v };
    this.recs.push(r); this._own(v, r); this.pv = r; return r;
  }
  _own(v, r) { v.garage = true; v.persist = true; v.owner = 'player'; v.stolenOk = true; v.recId = r.id; r.ref = v; }
  sync(v) { const r = this.recFor(v); if (!r) return null; r.color = v.color; r.mods = clone(v.mods); r.perf = v.perf ? { ...v.perf } : null; return r; }
  spawn(r, x, z, yaw, opts = {}) {
    const v = G.vehicles.spawn(r.type, x, z, yaw, { color: r.color, owner: 'player', persist: true, garage: true, stolenOk: true, ...opts });
    v.setMods(r.mods || null); TU.applyPerf(v, r.perf); this._own(v, r); return v;
  }
  // records that other code pushed (the dealer, story rewards, older saves) get an id, a home and their car's mods
  _norm() {
    for (const r of this.recs) {
      if (!r.id) r.id = this.next++; else this.next = Math.max(this.next, r.id + 1);
      if (!r.home || !this.E.owns(r.home)) { const h = this.freeHome() || SAFES.find((id) => this.E.owns(id)) || 'safe1'; r.home = h; }
      if (r.mods === undefined) r.mods = r.ref && r.ref.mods ? clone(r.ref.mods) : null;
      if (r.ref && !r.ref.removed) { if (!r.ref.recId) this._own(r.ref, r); }
      if (!r.name && VT[r.type]) { r.name = VT[r.type].name; r.cls = VT[r.type].cls; }
    }
  }
  serialize() { return { pv: this.pvId, next: this.next }; }
  deserialize(d) { this.pvId = d && d.pv || 0; this.next = Math.max(this.next, d && d.next || 1); }
  // after a load: the personal vehicle (or the first car kept at this safehouse) is parked at the kerb outside
  onLoad(safeId) {
    for (const r of this.recs) r.ref = null;
    this._norm();
    const r = this.recs.find((q) => q.id === this.pvId && !q.destroyed) || this.recs.find((q) => q.home === safeId && !q.destroyed) || this.recs.find((q) => !q.destroyed);
    const f = this.frames[safeId] || this.frames.safe1; if (!r || !f) return null;
    const v = this.spawn(r, f.kerb.x, f.kerb.z, f.parkYaw, { parked: true }); this.pv = r; return v;
  }

  // ---------------------------------------------------------------- the garage door on each safehouse
  _frame(id) {
    const p = POI[id], d = p.dir, T = { x: d.z, z: -d.x }, half = (p.w || 12) / 2, u = Math.min(half - 2.3, 7), D = p.door;
    const at = (uu, n) => ({ x: D.x + T.x * uu + d.x * n, z: D.z + T.z * uu + d.z * n }), y0 = groundHeight(at(u, 0.6).x, at(u, 0.6).z);
    const f = { id, p, d, T, u, at, y0, door: at(u, 0.15), zone: at(u, 2.6), out: at(u, 2.2), walk: at(u + 2.2, 1.0), kerb: at(u, SIDEWALK + 1.3), faceYaw: p.faceYaw, parkYaw: p.parkYaw, open: 0, want: 0 };
    p.garagePos = f.kerb; // the economy and saves park cars here
    this._exterior(f);
    const own = () => this.E.owns(id) && G.mode === 'play' && !G.player.interior;
    G.markers.add({ x: f.walk.x, z: f.walk.z, r: 1.2, style: 'hidden', inVehicle: false, when: own, prompt: () => `Garage · ${this.countAt(id)}/${SLOTS} cars`, onUse: () => this.enter(id, null), blip: { type: 'garage' } });
    return f;
  }
  _exterior(f) {
    const b = new Builder(), yaw = Math.atan2(f.d.x, f.d.z), W = 1.7, H = 2.7;
    const ob = (mat, u0, u1, n0, n1, ya, yb, hex) => { const a = f.at(f.u + (u0 + u1) / 2, (n0 + n1) / 2); b.rbox(mat, a.x, a.z, Math.abs(u1 - u0) / 2, Math.abs(n1 - n0) / 2, ya, yb, yaw, Array.isArray(hex) ? hex : lin(hex, 1.2), 3); };
    const y0 = f.y0;
    for (const s of [-1, 1]) ob('concrete', s * W, s * (W + 0.3), 0, 0.22, y0, y0 + H + 0.25, 0x8a8c8e);
    ob('concrete', -W - 0.3, W + 0.3, 0, 0.26, y0 + H, y0 + H + 0.35, 0x7a7c80);
    ob('nightglow', -0.25, 0.25, 0.26, 0.3, y0 + H + 0.12, y0 + H + 0.3, lin(0xfff0d0, 2.2)); G.props.addGlow(f.at(f.u, 0.5).x, y0 + H + 0.2, f.at(f.u, 0.5).z, 0xffe8c8, 3);
    const g0 = groundHeight(f.at(f.u, 2).x, f.at(f.u, 2).z); ob('concrete', -W, W, 0.05, SIDEWALK - 0.1, g0 - 0.02, g0 + 0.016, 0x6a6c70);
    const grp = new THREE.Group(); grp.name = 'garage door ' + f.id; b.build(MATS, grp, {});
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const x = cv.getContext('2d');
    x.fillStyle = '#4a4e56'; x.fillRect(0, 0, 256, 256); for (let y = 0; y < 256; y += 14) { const gr = x.createLinearGradient(0, y, 0, y + 14); gr.addColorStop(0, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(0,0,0,.3)'); x.fillStyle = gr; x.fillRect(0, y, 256, 14); }
    x.fillStyle = '#e8c020'; x.fillRect(0, 176, 256, 18); x.font = 'bold 15px "Rajdhani",sans-serif'; x.textAlign = 'center'; x.fillStyle = '#141414'; x.fillText('PRIVATE · KEEP CLEAR', 128, 190); x.fillStyle = '#16171a'; x.fillRect(100, 238, 56, 8);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const door = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, H), new THREE.MeshLambertMaterial({ map: tex })); const a = f.at(f.u, 0.12); door.position.set(a.x, y0 + H / 2, a.z); door.rotation.y = yaw; grp.add(door);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, H), new THREE.MeshBasicMaterial({ color: 0x1a1c20 })); const a2 = f.at(f.u, 0.08); back.position.set(a2.x, y0 + H / 2, a2.z); back.rotation.y = yaw; grp.add(back);
    G.scene.add(grp); f.doorMesh = door; f.H = H;
  }
  _doorAnim(f, dt) {
    const o = f.open; f.open = clamp(f.open + (f.want > f.open ? dt * 1.1 : -dt * 0.7), 0, 1); if (o === f.open && f._done) return; f._done = true;
    const k = 1 - f.open * 0.9, g = f.doorMesh.geometry, pos = g.attributes.position, uv = g.attributes.uv, H = f.H;
    pos.setY(2, H / 2 - H * k); pos.setY(3, H / 2 - H * k); uv.setY(0, k); uv.setY(1, k); pos.needsUpdate = uv.needsUpdate = true; g.computeBoundingSphere();
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const P = G.player;
    this.normT -= dt; if (this.normT <= 0) { this.normT = 1; this._norm(); this._blip(); }
    if (this.helpT > 0) this.helpT -= dt;
    for (const id in this.frames) {
      const f = this.frames[id]; f.want = 0;
      if (!this.cur && this.E.owns(id) && P.inVehicle && !P.interior && G.mode === 'play') {
        const d = dist2(P.x, P.z, f.zone.x, f.zone.z), v = P.vehicle;
        if (d < 18) f.want = 1;
        if (d < 3 && v.speed < 7 && !P.controlLocked) { const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); if (-(fx * f.d.x + fz * f.d.z) > 0.35) { if (f.open > 0.5) this.enter(id, v); } }
        else if (d < 10 && this.helpT <= 0) { this.helpT = 10; G.hud.help(`<b>Garage</b> · ${this.countAt(id)}/${SLOTS} bays used. Drive in to park.`, 3.5); }
      }
      this._doorAnim(f, dt);
    }
    if (this.delivery) { this.delivery.t -= dt; if (this.delivery.t <= 0) { const r = this.delivery.r; this.delivery = null; this._drop(r); } }
    if (this.cur) this._inside(dt);
    // the car you're driving becomes the personal vehicle once it's yours
    if (P.inVehicle) { const r = this.recFor(P.vehicle); if (r && r.id !== this.pvId) this.pv = r; }
  }
  _blip() {
    const P = G.player, r = this.pv, v = this.live(r), want = v && P.vehicle !== v && !this.cur;
    if (want && (!this.blip || this.blip.obj !== v)) { if (this.blip) G.markers.removeBlip(this.blip); this.blip = G.markers.addBlip({ obj: v, type: 'pv', name: 'Your ' + r.name }); }
    else if (!want && this.blip) { G.markers.removeBlip(this.blip); this.blip = null; }
  }
  _destroyed(v) {
    const r = this.recFor(v); if (!r) return;
    r.destroyed = true; r.ref = null; v.recId = 0;
    if (G.hud) G.hud.notify('HARBOR MUTUAL', `Your ${r.name} was written off. Claim on the phone (Car tab, ${fmtMoney(this.fee(r))}) and it's back in your garage, mods and all.`, 'warn', 9);
  }
  fee(r) { return Math.round((250 + TU.carValue(r.type) * 0.04) / 10) * 10; }
  claim(r) {
    if (!r || !r.destroyed) return false; const fee = this.fee(r), P = G.player;
    if (P.money < fee) { G.hud.help(`Harbor Mutual wants ${fmtMoney(fee)}. You don't have it.`, 3); return false; }
    this.E.spend(fee); r.destroyed = false; r.ref = null; if (!this.E.owns(r.home)) r.home = this.freeHome() || 'safe1';
    G.hud.notify('HARBOR MUTUAL', `Claim approved. Your ${r.name} is waiting at ${this.E.PROPS[r.home].name}. Please stop crashing it.`, 'info', 7);
    if (G.audio) G.audio.play('cash', 0.5); return true;
  }
  // a mechanic drives it over and leaves it round the corner
  deliver(r) {
    const P = G.player; if (!r || r.destroyed) return false;
    if (P.interior) { G.hud.help('Step outside first. The mechanic won\'t drive into a building.', 3); return false; }
    if (P.vehicle && P.vehicle === this.live(r)) { G.hud.help('You\'re sitting in it.', 2); return false; }
    if (P.money < DELIVER) { G.hud.help(`Delivery is ${fmtMoney(DELIVER)}.`, 2); return false; }
    this.E.spend(DELIVER); this.delivery = { r, t: 5 };
    G.hud.notify('MECHANIC', `Bringing the ${r.name} over. Five minutes. Okay, five seconds.`, 'phone', 5); return true;
  }
  _drop(r) {
    const P = G.player; let spot = null;
    for (let ring = 14; ring <= 44 && !spot; ring += 6) for (let k = 0; k < 16 && !spot; k++) {
      const a = k / 16 * Math.PI * 2 + ring, x = P.x + Math.cos(a) * ring, z = P.z + Math.sin(a) * ring;
      if (!isRoad(x, z) || G.col.pointBlocked(x, z, 1.6, 0.4, 1.6) || !G.vehicles.isClear(x, z, 4)) continue;
      const ex = Math.abs(x - Math.round(x / 100) * 100), ez = Math.abs(z - Math.round(z / 100) * 100);
      spot = { x, z, yaw: ex < ez ? (P.z > z ? 0 : Math.PI) : (P.x > x ? Math.PI / 2 : -Math.PI / 2) };
    }
    if (!spot) { const yaw = P.vehicle ? P.vehicle.yaw : P.yaw; spot = { x: P.x - Math.sin(yaw) * 8, z: P.z - Math.cos(yaw) * 8, yaw }; }
    const old = this.live(r); if (old && old !== P.vehicle) G.vehicles.removeVehicle(old);
    const v = this.spawn(r, spot.x, spot.z, spot.yaw, { parked: true }); this.pv = r; this._blip();
    G.hud.notify('MECHANIC', `Your ${r.name} is ${Math.round(dist2(v.x, v.z, P.x, P.z))} m away. Keys are in it. Obviously.`, 'phone', 5);
    return v;
  }
  locate(r) {
    const v = this.live(r), P = G.player; let x, z;
    if (v) { x = v.x; z = v.z; } else { const f = this.frames[r.home]; if (!f) return false; x = f.walk.x; z = f.walk.z; }
    G.hud.setWaypoint(x, z); G.hud.notify('GPS', v ? `Your ${r.name} is marked on the map.` : `Your ${r.name} is in the ${this.E.PROPS[r.home].name} garage.`, 'info', 4);
    void P; return true;
  }
  // the Car tab on the phone (hud.js asks for it)
  renderPhone(L) {
    if (!this.recs.length) { el('div', 'ph-empty', 'No cars yet. Spend money on one at a mod shop, buy one at Apex Motors, or park one in a safehouse garage.', L); return; }
    for (const r of this.recs) {
      const v = this.live(r), where = r.destroyed ? `Written off · claim ${fmtMoney(this.fee(r))}` : v ? (v === G.player.vehicle ? 'You\'re driving it' : `Out · ${Math.round(dist2(v.x, v.z, G.player.x, G.player.z))} m away`) : `In the garage · ${this.E.PROPS[r.home] ? this.E.PROPS[r.home].name : ''}`;
      const mods = TU.flashScore({ mods: r.mods, perf: r.perf }), p = r.perf || {}, tune = [p.engine ? 'E' + p.engine : '', p.trans ? 'T' + p.trans : '', p.brakes ? 'B' + p.brakes : '', p.susp ? 'S' + p.susp : '', p.turbo ? 'Turbo' : '', p.armour ? 'Armour ' + p.armour * 20 + '%' : '', p.bpt ? 'BP tyres' : ''].filter(Boolean).join(' · ');
      const row = el('div', 'ph-row' + (r.id === this.pvId ? ' pv' : ''), `<i>❖</i><div><b></b><small>${r.cls || ''}</small><p>${where}</p><p style="color:#8a94a2">${tune || 'Stock performance'}${mods >= 2.5 ? ' · flashy' : ''}</p><div class="ph-act"></div></div>`, L);
      row.querySelector('b').textContent = r.name;
      const act = row.querySelector('.ph-act'), btn = (label, fn, dis = false) => { const b = el('button', '', label, act); b.type = 'button'; b.disabled = dis; b.onclick = (e) => { e.stopPropagation(); if (fn()) { if (G.hud) G.hud._renderPhone(); } }; };
      if (r.destroyed) btn(`Claim ${fmtMoney(this.fee(r))}`, () => this.claim(r));
      else { btn(`Deliver ${fmtMoney(DELIVER)}`, () => this.deliver(r), v === G.player.vehicle || !!this.delivery); btn('Locate', () => this.locate(r)); }
    }
  }

  // ---------------------------------------------------------------- inside the garage
  enter(id, v) {
    const P = G.player; if (this.cur || P.controlLocked) return false;
    if (G.police && G.police.level > 0 && G.police.seen) { G.hud.help('Not with the cops watching. They\'d love to know where you keep things.', 3); return false; }
    let r = null;
    if (v) {
      if (v.mission) { G.hud.help('That one belongs to the job. Finish it first.', 3); return false; }
      if (v.s.L > 6.5) { G.hud.help('Too big for a garage bay.', 3); return false; }
      r = this.recFor(v);
      if (r && r.home !== id) { if (this.countAt(id) >= SLOTS) { G.hud.help('Every bay here is taken. Park it at its own garage, or sell something.', 4); return false; } r.home = id; }
      if (!r) { if (this.countAt(id) >= SLOTS) { G.hud.help('Every bay here is taken.', 3); return false; } r = this.register(v, id); if (!r) return false; G.hud.notify('GARAGE', `The ${v.s.name} is yours now. Insured, registered, and only slightly stolen.`, 'info', 5); }
      this.sync(v);
    }
    P.controlLocked = true;
    G.hud.fade(1, 0.4, () => { try { this._open(id, r); } catch (e) { console.error(e); P.controlLocked = false; G.hud.fade(0, 0.3); } });
    if (G.audio) G.audio.play('door', 0.5);
    return true;
  }
  _open(id, arrived) {
    const P = G.player, f = this.frames[id];
    if (!this.room) this.room = buildGarage();
    const R = this.room; paintSigns(R.signCanvas, { sign: '', tag: '', accent: 0xffd23d, accent2: 0xffd23d, posters: ['KEYS ON|THE HOOK|NOT IN THE CAR'], garage: (this.E.PROPS[id] ? this.E.PROPS[id].name.toUpperCase() : 'PRIVATE') + ' GARAGE' }); R.signTex.needsUpdate = true; R.group.visible = true;
    const L = G.interiors.lights; R.lights.forEach((l, i) => { const Lt = L[i]; if (!Lt) return; Lt.position.set(l[0], l[1], l[2]); Lt.color.setHex(l[3]); Lt.intensity = l[4] * 0.4; Lt.distance = 22; });
    G.sky.setInterior(true, 0xfff2e4, 1.05);
    P.interior = { id: 'garage', garage: true, name: (this.E.PROPS[id] ? this.E.PROPS[id].name : '') + ' Garage', x0: R.rect.x0, z0: R.rect.z0, w: R.rect.w, d: R.rect.d, exitX: f.walk.x, exitZ: f.walk.z, exitYaw: f.faceYaw, noWeapons: true };
    const here = this.recs.filter((r) => r.home === id && !r.destroyed), cur = this.cur = { id, cars: [], markers: [] };
    here.slice(0, SLOTS).forEach((r, i) => {
      const bay = R.bays[i]; let v = this.live(r);
      if (v && v === (arrived && arrived.ref)) { if (P.vehicle === v) P.leaveVehicle(true); Object.assign(v, { x: bay.x, z: bay.z, y: 0, yaw: bay.yaw, vx: 0, vz: 0, vf: 0, angVel: 0, pitch: 0, roll: 0, bodyPitch: 0, bodyRoll: 0, awake: false, parked: true, q: null }); }
      else if (v) return; // out on the street somewhere: its bay stays empty
      else v = this.spawn(r, bay.x, bay.z, bay.yaw, { parked: true });
      v.locked = false; v.lights = false; cur.cars.push({ r, v, bay: i });
      const dp = v.doorPos(1, { x: 0, z: 0 });
      cur.markers.push(G.markers.add({ x: dp.x, z: dp.z, y: 0, r: 1.3, style: 'hidden', prompt: `Drive out in the ${r.name}`, onUse: () => this.driveOut(r) }));
    });
    cur.markers.push(G.markers.add({ x: R.sideDoor.x, z: R.sideDoor.z, y: 0, r: 0.9, style: 'hidden', auto: true, onEnter: () => this.leave() }));
    P.teleport(R.spawn.x, R.spawn.z, R.spawn.yaw, 0);
    if (G.cam) G.cam.snapBehind(R.spawn.yaw);
    P.controlLocked = false; G.hud.fade(0, 0.5);
    G.hud.help(cur.cars.length ? 'Walk up to a car and press <b>F</b> to drive it out. The side door leads back outside.' : 'Empty. Drive a car in through the roll-up door to keep it here.', 5);
    if (G.audio) G.audio.setMusic('off');
  }
  _inside(dt) { void dt; const P = G.player; if (!P.interior || !P.interior.garage) { this._teardown(); } }
  _teardown(keep = null) {
    const cur = this.cur; if (!cur) return; this.cur = null;
    for (const m of cur.markers) G.markers.remove(m);
    for (const c of cur.cars) if (c.v !== keep && !c.v.removed) { G.vehicles.removeVehicle(c.v); c.r.ref = null; }
    if (this.room) this.room.group.visible = false; for (const l of G.interiors.lights) l.intensity = 0;
  }
  // something else is clearing the interior (a mission starting, a respawn): let go at once
  forceLeave(keepPos = false) { const P = G.player, cur = this.cur; if (!cur) return; const f = this.frames[cur.id]; this._teardown(); G.sky.setInterior(false); P.interior = null; P.controlLocked = false; if (!keepPos && f) P.teleport(f.walk.x, f.walk.z, f.faceYaw); }
  leave() {
    const P = G.player, cur = this.cur; if (!cur || P.controlLocked) return;
    P.controlLocked = true; if (G.audio) G.audio.play('door', 0.5);
    G.hud.fade(1, 0.35, () => { const f = this.frames[cur.id]; this._teardown(); G.sky.setInterior(false); P.interior = null; P.teleport(f.walk.x, f.walk.z, f.faceYaw); if (G.cam) G.cam.snapBehind(f.faceYaw); P.controlLocked = false; G.hud.fade(0, 0.45); });
  }
  driveOut(r) {
    const P = G.player, cur = this.cur; if (!cur || P.controlLocked) return;
    const c = cur.cars.find((q) => q.r === r); if (!c) return;
    P.controlLocked = true; if (G.audio) G.audio.play('door', 0.5);
    G.hud.fade(1, 0.4, () => {
      const f = this.frames[cur.id], v = c.v; this._teardown(v); G.sky.setInterior(false); P.interior = null;
      for (const o of G.vehicles.list.slice()) if (o !== v && !o.persist && dist2(o.x, o.z, f.out.x, f.out.z) < 6) G.vehicles.removeVehicle(o);
      Object.assign(v, { x: f.out.x, z: f.out.z, y: groundHeight(f.out.x, f.out.z), yaw: f.faceYaw, vx: 0, vz: 0, angVel: 0, awake: true, parked: false, onGround: true });
      P.teleport(f.walk.x, f.walk.z, f.faceYaw); P.enterVehicle(v, true); v.vx = Math.sin(v.yaw) * 2.5; v.vz = Math.cos(v.yaw) * 2.5; v.vf = 2.5;
      this.pv = r; f.open = 1; f.want = 1; if (G.cam) G.cam.snapBehind(v.yaw); if (G.hud) G.hud.vehicleName(v.s.name, v.s.cls); if (G.audio) G.audio.setMusic('radio');
      P.controlLocked = false; G.hud.fade(0, 0.5); this.helpT = 12;
    });
  }
}
