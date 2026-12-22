// What happens inside the venues: diners and cooks, gym-goers and the fitness they leave you with, arcade players and a
// playable cabinet, nail technicians, office workers, bank tellers and the vault, hotel rooms you can rent and sleep in,
// the office floor upstairs, the film in Screen 1 and the nightclubs (bouncer and queue on the street, the dance floor,
// lights, VIP rope, bathrooms, drinks). The shop system (shops.js) still runs the counter, the staff, the hold-up, the
// alarm, the cameras, the safe and the back door; it calls in here on enter, every frame inside, and on leave.
import * as THREE from 'three';
import { G } from '../g.js';
import * as M from '../world/map.js';
import { KINDS, LOOT, CATALOG, cuisineOf, districtInfo } from './shopdata.js';
import { props as VP } from '../world/venuefloor.js';
import { BARKS } from '../entities/peds.js';
import { randomLook } from '../entities/character.js';
import { inView } from '../entities/traffic.js';
import { RNG, clamp, rand, randInt, pick, chance, dist2, fmtMoney } from '../util.js';
import { seedOf } from '../world/shopint.js';
import { VT } from '../entities/vehicleTypes.js';
import { SFX } from './shopsfx.js';

const help = (t, d = 4) => G.hud && G.hud.help(t, d);
const abs = () => (G.sky ? G.sky.dayCount * 24 + G.sky.hour : 0);
const _c = new THREE.Color(), _m = new THREE.Matrix4();
const DRESS = ['suit', 'white', 'kingpin', 'leather'];
const say = (p, key, force = false) => p && !p.dead && !p.removed && p.say(key, force);
const kb = () => G.input && G.input.lastDevice === 'kbm';
// a point dx, dz away from o along the axes it was laid out on (rooms in place are turned to face their street)
const off = (o, dx, dz) => { const t = o.frot || 0, c = Math.cos(t), s = Math.sin(t); return { x: o.x + c * dx + s * dz, z: o.z - s * dx + c * dz }; };

export class Venues {
  constructor() { this.reset(); this.exts = [0, 1].map(() => ({ club: null, bouncer: null, queue: [], kit: null })); this.ext = this.exts[0]; this.extT = 0; }
  reset() {
    this.tokens = 0; this.tickets = 0; this.fitness = 0; this.perks = {}; this.gymMember = false; this.gymDay = -1; this.drunk = 0; this.rooms = {}; this.pass = null; this.clubOk = {}; this.vipOk = {}; this.best = 0;
  }
  perk(id) { return !!this.perks[id]; }

  // ================================================================ catalogue effects the shop system does not know
  apply(it, I) {
    const P = G.player;
    switch (it.fx) {
      case 'drink': P.heal(it.v || 0); this.drunk = clamp(this.drunk + (it.drunk || 0), 0, 1.4); if (G.audio) G.audio.play('drink', 0.6); G.hud.pickupText(it.drunk < 0 ? 'Hydrated' : this.drunk > 0.9 ? 'Very, very drunk' : this.drunk > 0.45 ? 'Tipsy' : '+' + (it.v || 0) + ' health'); if (I && I.clerk && chance(0.5)) say(I.clerk, 'clubBartender'); return true;
      case 'book': this.perks[it.perk] = true; G.hud.pickupText(it.perk === 'fit' ? 'You feel bendier' : 'You learned something'); if (it.perk === 'fit') this.fitness = Math.min(1, this.fitness + 0.08); return true;
      case 'gift': G.hud.pickupText(pick(['Smells like an apology', 'Somebody\'s getting flowers', 'A bouquet the size of your head'])); if (I && I.clerk) say(I.clerk, 'floristStaff'); return true;
      case 'gympass': this.gymDay = G.sky.dayCount; G.hud.pickupText('Day pass — the floor is yours'); return true;
      case 'gymmember': this.gymMember = true; G.hud.pickupText('Member. Laminated card and everything'); return true;
      case 'stamina': P.stamina = 1; P.exhausted = false; G.hud.pickupText('Stamina full'); return true;
      case 'tokens': this.tokens += it.v; G.hud.pickupText(`+${it.v} tokens (${this.tokens})`); if (G.audio) G.audio.play('cash', 0.4); return true;
      case 'pamper': this._channelSeat(I, 'GETTING YOUR NAILS DONE', 6, () => { P.heal(it.v || 15); G.hud.pickupText('Immaculate'); }, 'salonTech'); return true;
      case 'clearIdent': if (!G.shops.ident) { G.hud.pickupText('Nothing to clear. Money well wasted.'); return true; } G.shops.ident = null; G.hud.notify('FOOTAGE LOST', 'The tape with your face on it has been "misfiled". Nobody is looking for you any more.', 'info', 7); return true;
      case 'launder': { const L = P.loot, cap = it.cap || Infinity, n = Math.min(L.cash, cap); if (n <= 0) { G.hud.pickupText('You have no hot cash on you'); return true; } L.cash -= n; const got = Math.round(n * it.rate); G.economy.earn(got, 'Laundered'); G.shops.stats.stolen += got; G.hud.notify('LAUNDERED', `${fmtMoney(n)} of hot cash went in. ${fmtMoney(got)} came out clean.`, 'money', 6); return true; }
      case 'room': { const e = I.shop; this.rooms[e.id] = G.sky.dayCount; G.hud.pickupText('Room key — take the elevator'); help(`Your room is <b>${I.L.v.hotel ? I.L.v.hotel.mine.num : ''}</b>. The elevators are across the lobby.`, 6); return true; }
      case 'pass': return this._pass(I);
      case 'ticket': this.ticket = { id: I.shop.id, day: G.sky.dayCount }; G.hud.pickupText('Ticket for Screen 1'); return true;
      case 'vip': this.vipOk[I.shop.id] = G.sky.dayCount; this._openVip(I); G.hud.pickupText('Bottle service — the VIP is yours'); return true;
      default: return false;
    }
  }
  greet(I) { return { restaurant: 'restaurantHost', books: 'bookshopStaff', florist: 'floristStaff', gym: 'gymTrainer', arcade: 'arcadeStaff', salon: 'salonTech', office: 'officeReception', cashing: 'cashingTeller', bank: 'bankTeller', hotel: 'hotelDesk', corporate: 'towerSecurity', cinema: 'cinemaStaff', club: 'clubBartender', dealer: 'dealerSales' }[I.L.kind] || null; }
  itemLabel(it) { return it.fx === 'launder' ? 'CASH OUT' : it.fx === 'pass' ? 'SIGN IN' : null; }

  // ================================================================ the front door (clubs have a bouncer)
  frontDoor(e) {
    const K = KINDS[e.kind]; if (K.door !== 'club' || !G.shops.isOpen(e)) return false;
    const P = G.player, ok = this.clubOk[e.id] === G.sky.dayCount, b = (this.exts.find((X) => X.club === e) || this.ext).bouncer;
    if (ok) return false;
    if (G.police.level >= 1) { if (b) say(b, 'bouncerRefuse', true); help('"Not with sirens on you, pal. Walk."', 3); return true; }
    const dressed = DRESS.includes(P.outfit), rep = G.economy && G.economy.level ? G.economy.level() : 0;
    if (dressed || rep >= 4) { this.clubOk[e.id] = G.sky.dayCount; if (b) say(b, 'bouncerOk', true); return false; }
    const cover = Math.round((districtInfo(e.district).price * 60) / 5) * 5, bribe = cover * 4;
    if (b) say(b, 'bouncerCheck', true);
    G.shops.ui.menu(e.name.toUpperCase() + ' · THE DOOR', `<span style="color:#ffb0f0">"${pick(BARKS.bouncerCheck)}"</span> Dress code tonight: suit, white, leather or kingpin.`, [
      { label: 'Pay the cover', hint: fmtMoney(cover), disabled: P.money < cover },
      { label: 'Slip him something and skip the line', hint: fmtMoney(bribe), disabled: P.money < bribe },
      { label: 'Walk away', hint: 'there is a back door' },
    ]).then((i) => {
      if (i === 0 || i === 1) { G.economy.spend(i ? bribe : cover); this.clubOk[e.id] = G.sky.dayCount; if (b) say(b, 'bouncerOk', true); setTimeout(() => G.shops.useFront(e), 250); }
      else { if (b) say(b, 'bouncerRefuse', true); }
    });
    return true;
  }

  // ================================================================ the street outside the clubs: a bouncer, a queue, the bass through the wall
  outside(dt, near) {
    const P = G.player; this.extT -= dt; if (this.extT > 0 && !P.interior) { this._muffle(); return; } this.extT = 0.5; void near;
    // The people at the door are there before you can make them out: set up from 110 m away, or while you are looking
    // elsewhere, and gone only well behind you. Two doors at a time: with one, the second club of a street got its queue
    // when the first was out of sight, by which time you were right in front of it
    const S = G.shops, dist = (e) => Math.hypot(e.x - P.x, e.z - P.z), has = (e) => this.exts.some((X) => X.club === e);
    // (looked at: the door, or any of the pavement where they stand in line)
    const seen = (e) => !(G.hud && G.hud.fadeV > 0.6) && [0, -4.5, -9, 2.5].some((k) => inView(e.x + e.dirX * 1.4 - e.dirZ * k, M.groundHeight(e.x, e.z), e.z + e.dirZ * 1.4 + e.dirX * k));
    const want = [];
    if (!P.interior) {
      const L = S.nearby(P.x, P.z, 134, this._clubs || (this._clubs = [])).filter((e) => e.kind === 'club' && S.isOpen(e) && (dist(e) < 118 || has(e)));
      for (const e of L) e._doorS = dist(e) - (has(e) ? 25 : 0) + (dist(e) < 25 || seen(e) ? 0 : 60); // the ones ahead come before the ones just passed
      L.sort((a, b) => a._doorS - b._doorS); for (const e of L) if (want.length < (G.quality.lite ? 1 : 2) && !want.some((o) => Math.hypot(o.x - e.x, o.z - e.z) < 18)) want.push(e);
    }
    for (const X of this.exts) if (X.club && !want.includes(X.club) && (dist(X.club) > 95 || (dist(X.club) > 22 && !seen(X.club)) || P.interior)) this._clearExt(X);
    for (const e of want) if (!has(e) && (dist(e) > 78 || !seen(e)) && !this.exts.some((q) => q.club && Math.hypot(q.club.x - e.x, q.club.z - e.z) < 18)) { const X = this.exts.find((q) => !q.club); if (X) { X.club = e; this._spawnExt(e, X); } }
    this.ext = this.exts.reduce((a, b) => (b.club && (!a.club || dist(b.club) < dist(a.club)) ? b : a));
    this._muffle();
  }
  _muffle() { const X = this.exts[0], N = this.ext, P = G.player, A = G.audio; if (!A || P.interior) { X.music = false; return; } const e = N.club, d = e ? Math.hypot(e.x - P.x, e.z - P.z) : 99, want = d < 22 && !P.inVehicle; if (want && A.musicMode === 'off') { A.setMusic('clubOut'); X.music = true; } else if (!want && X.music) { if (A.musicMode === 'clubOut') A.setMusic(P.inVehicle ? 'radio' : 'off'); X.music = false; } }
  _spawnExt(e, X) {
    const tx = -e.dirZ, tz = e.dirX, r = new RNG(seedOf(e.id) + G.sky.dayCount), out = 1.1, hr = G.sky.hour, peak = hr >= 23 || hr < 2;
    const look = { shirt: 0x101012, jacket: 0x101012, pants: 0x101012, hat: 0, glasses: 'shades', height: 1.06 };
    X.bouncer = G.peds.spawn({ x: e.x + e.dirX * out + tx * 1.3, z: e.z + e.dirZ * out + tz * 1.3, yaw: Math.atan2(e.dirX, e.dirZ), kind: 'kozak', look: Object.assign(randomLook('kozak'), look), role: 'civ', faction: 'civ', state: 'stand', anim: 'idle', persist: true, health: 160, noFlee: true, courage: 1 });
    X.bouncer.idleAnim = 'arms'; X.bouncer.clubDoor = true;
    const n = peak ? r.int(4, 7) : r.int(1, 4);
    for (let k = 0; k < n; k++) { const d = 2.4 + k * 0.85, x = e.x + e.dirX * (out + 0.2) - tx * d, z = e.z + e.dirZ * (out + 0.2) - tz * d; if (G.col.pointBlocked(x, z, 0.3)) break; const p = G.peds.spawn({ x, z, yaw: Math.atan2(tx, tz), kind: r.pick(['club', 'club', 'beach', 'civ']), role: 'civ', faction: 'civ', state: 'stand', anim: r.pick(['idle', 'phone', 'smoke', 'talk']), persist: true }); p.idleAnim = p.ch.anim; p.queueClub = e.id; X.queue.push(p); }
    X.barkT = rand(3, 8);
    // a red carpet, brass posts and a rope between the door and the queue
    const K = X.kit || (X.kit = (() => { const g = new THREE.Group(); g.name = 'club door kit'; const brass = new THREE.MeshStandardMaterial({ color: 0xd8b040, roughness: 0.3, metalness: 1 }), rope = new THREE.MeshLambertMaterial({ color: 0x8a1420 }); const carpet = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.6), new THREE.MeshLambertMaterial({ color: 0x7a0a14 })); carpet.rotation.x = -Math.PI / 2; carpet.position.set(0, 0.03, 1.8); g.add(carpet); const postG = new THREE.CylinderGeometry(0.04, 0.05, 1.0, 8); postG.translate(0, 0.5, 0); const baseG = new THREE.CylinderGeometry(0.16, 0.16, 0.04, 12); for (let k = 0; k < 3; k++) { const p = new THREE.Mesh(postG, brass); p.position.set(1.0, 0, 0.6 + k * 1.4); g.add(p); const bb = new THREE.Mesh(baseG, brass); bb.position.set(1.0, 0.02, 0.6 + k * 1.4); g.add(bb); if (k < 2) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.4, 6), rope); r.rotation.x = Math.PI / 2; r.position.set(1.0, 0.86, 1.3 + k * 1.4); g.add(r); } } G.scene.add(g); return g; })());
    K.position.set(e.x, M.groundHeight(e.x + e.dirX, e.z + e.dirZ), e.z); K.rotation.set(0, Math.atan2(e.dirX, e.dirZ), 0); K.visible = true;
  }
  _clearExt(X) { X.club = null; if (X.kit) X.kit.visible = false; if (X.bouncer && !X.bouncer.removed) G.peds.remove(X.bouncer); X.bouncer = null; for (const p of X.queue) if (!p.removed) G.peds.remove(p); X.queue.length = 0; }
  outsideTick(dt) {
    const P = G.player; if (P.interior) return; for (const X of this.exts) this._doorTick(X, dt, P);
  }
  _doorTick(X, dt, P) {
    if (!X.club) return;
    X.barkT = (X.barkT || 0) - dt; if (X.barkT <= 0) { X.barkT = rand(6, 12); const q = X.queue.find((p) => !p.dead && dist2(p.x, p.z, P.x, P.z) < 100); if (q && chance(0.6)) say(q, 'clubQueue'); else if (X.bouncer && dist2(X.bouncer.x, X.bouncer.z, P.x, P.z) < 64) say(X.bouncer, 'bouncerIdle'); }
    if (X.bouncer && !X.bouncer.dead && X.bouncer.state === 'stand') X.bouncer.faceTarget = dist2(X.bouncer.x, X.bouncer.z, P.x, P.z) < 30 ? P : null;
  }

  // ================================================================ inside: people and interaction points per kind
  onEnter(I) {
    const S = G.shops, L = I.L, V = L.v, K = I.K, hr = G.sky.hour; I.v = { marks: [], extras: [], staff: [], t: 0, area: 'main', cars: [], r: new RNG(seedOf(I.shop.id) + G.sky.dayCount * 31 + Math.floor(hr)) };
    if (!K.venue) return;
    const r = I.v.r, open = I.open, busy = open ? (hr >= 11 && hr < 14) || (hr >= 18 && hr < 22) ? 1 : 0.6 : 0;
    const kinds = this._kinds(I);
    const seat = (who, frac, anim = null, k = null) => { for (const s of V.seats) if (who.includes(s.who) && !s.taken && r.chance(frac)) { s.taken = true; this._seated(I, s, k || r.pick(kinds), anim); } };
    const staff = (spot, kind, anim = 'idle', role = 'staff') => { if (!spot) return null; const p = S._ped(spot, kind, { shop: role, anim }); p.homeY = spot.y || 0; p.y = p.homeY; I.v.staff.push(p); return p; };
    switch (L.kind) {
      case 'restaurant': {
        if (open) { seat(['diner'], 0.45 * busy + 0.15, 'sitTalk'); seat(['bar'], 0.3 * busy); staff(V.spots.host, 'civ', 'idle'); for (const c of V.spots.cooks || []) staff(c, 'worker', r.pick(['idle', 'idle', 'talk']), 'cook'); const w = staff(V.spots.pass || V.spots.host, 'civ', 'idle', 'waiter'); if (w) { w.sm = { s: 'v_wait', t: rand(2, 5) }; I.v.waiter = w; } }
        break;
      }
      case 'books': if (open) seat(['reader'], 0.7, 'sit'); break;
      case 'gym': if (open) for (const g of V.spots.gym || []) if (r.chance(0.35 + busy * 0.4)) { g.taken = true; const p = this._extra(I, g, r.pick(['worker', 'beach', 'civ']), g.anim); if (p) p.gym = g; else g.taken = false; } break;
      case 'arcade': if (open) { for (const m of V.marks) if (m.type === 'cabinet' && r.chance(0.3 + busy * 0.2)) { m.taken = true; this._extra(I, { x: m.x, z: m.z, yaw: m.yaw }, r.pick(['club', 'civ', 'poor']), 'idle'); } if (V.spots.dancer && r.chance(0.6)) this._extra(I, V.spots.dancer, 'club', 'dance'); } break;
      case 'salon': if (open) { seat(['tech'], 0.9, 'sit', 'civ'); seat(['nailcust'], 0.4 + busy * 0.3, 'sitTalk'); seat(['wait'], 0.3, 'phone'); } break;
      case 'office': if (open) { seat(['worker'], 0.85, 'sit', 'suit'); seat(['wait'], 0.3, 'sit'); } break;
      case 'cashing': if (open) seat(['wait'], 0.5, 'phone'); break;
      case 'bank': if (open) { (V.spots.tellers || []).slice(1).forEach((t, k) => { if (k < 3) staff(t, 'suit', 'idle', 'teller'); }); for (const b of V.spots.bankers || []) staff(b, 'suit', 'sit', 'banker'); seat(['client'], 0.5, 'sitTalk'); seat(['wait'], 0.3, 'sit'); I.v.banker = I.v.staff.find((p) => p.shopRole === 'banker'); } break;
      case 'hotel': if (open) seat(['guest'], 0.35, 'sitTalk'); break;
      case 'corporate': if (open && hr >= 8 && hr < 19) { seat(['worker'], 0.7, 'sit', 'suit'); if (V.spots.exec) I.v.exec = staff(V.spots.exec, 'suit', 'sit', 'exec'); } break;
      case 'cinema': if (open) for (const s of V.seatsFilm || []) if (r.chance(0.28)) { s.taken = true; this._seated(I, s, r.pick(kinds), 'sit'); } break;
      case 'club': if (open) this._clubPeople(I, r); break;
      case 'dealer': this._showroom(I); break;
      default: break;
    }
    this._marks(I);
    if (L.kind === 'club' && I.guard) { const v = V.spots.vipBouncer; if (v) { I.guard.x = v.x; I.guard.z = v.z; I.guard.post = v; } }
    if (L.kind === 'club' && open && I.clerk) setTimeout(() => { if (G.shops.cur === I) say(I.clerk, 'clubBartender'); }, 2500);
  }
  _kinds(I) { const d = I.shop.district; return { CROWN: ['suit', 'civ'], AZURE: ['beach', 'club', 'civ'], NARROWS: ['poor', 'civ'], IRONSIDE: ['worker', 'poor'], DOCKS: ['worker'] }[d] || ['civ', 'civ', 'suit', 'poor']; }
  // a cap on the people a venue puts in the room (the character pool is shared with the street)
  _full(I) { const cap = { restaurant: 16, club: 24, arcade: 12, cinema: 12, gym: 9, salon: 8, bank: 10 }[I.L.kind] || 10; return I.v.extras.length >= cap; }
  _seated(I, s, kind, anim) { if (this._full(I)) { s.taken = false; return null; } const c = G.shops._ped(s, kind, { shop: 'cust', anim: anim || s.anim }); c.homeY = s.y || 0; c.y = c.homeY; c.extra = true; c.temper = pick(['timid', 'normal', 'nosy']); c.sm = { s: 'v_seat', t: rand(8, 30), seat: s }; I.cust.push(c); I.v.extras.push(c); return c; }
  _extra(I, spot, kind, anim) { if (this._full(I)) return null; const c = G.shops._ped(spot, kind, { shop: 'cust', anim }); c.homeY = spot.y || 0; c.y = c.homeY; c.extra = true; c.temper = pick(['timid', 'normal', 'normal', 'nosy']); c.sm = { s: 'v_do', t: rand(6, 16), spot }; I.cust.push(c); I.v.extras.push(c); return c; }

  // ---- the interaction points
  _marks(I) {
    const S = G.shops, L = I.L, V = L.v, P = G.player, add = (m) => { m.style = m.style || 'hidden'; m.r = m.r || 1.0; G.markers.add(m); I.v.marks.push(m); return m; };
    const ok = () => S.cur === I && !S.ui.open && !P.controlLocked;
    const inA = (a) => () => S.cur === I && (I.v.area === a);
    const main = inA('main');
    switch (L.kind) {
      case 'restaurant': for (const s of V.seats) if (!s.taken && (s.who === 'diner')) add({ x: s.x, z: s.z, r: 0.7, when: () => main() && !s.taken && I.open && !I.rob, prompt: () => 'Sit down and order', onUse: () => ok() && this._dine(I, s) }); break;
      case 'books': for (const m of V.marks) if (m.type === 'read') add({ x: m.x, z: m.z, r: 1.1, when: () => main() && I.open && !I.rob, prompt: () => 'Read for a while', onUse: () => ok() && this._read(I) }); break;
      case 'gym': for (const g of V.spots.gym || []) if (!g.taken) add({ x: g.x, z: g.z, r: 0.85, when: () => main() && I.open && !I.rob, prompt: () => this._gymOk() ? `Work out — ${{ treadmill: 'treadmill', bench: 'bench press', bag: 'heavy bag', weights: 'dumbbells', squat: 'squat rack' }[g.mark]}` : 'Work out — get a day pass at the desk', onUse: () => ok() && this._workout(I, g) }); break;
      case 'arcade': for (const m of V.marks) if (m.type === 'cabinet' && !m.taken) add({ x: m.x, z: m.z, r: 0.6, when: () => main() && I.open && !I.rob, prompt: () => `Play ${['NEON RUN', 'STAR BRAWL', 'TURBO BAY', 'BLOCK PARTY'][m.game]} — 1 token (${this.tokens})`, onUse: () => ok() && this._arcade(I, m) }); break;
      case 'salon': for (const m of V.marks) if (m.type === 'nails' && !m.seat.taken) add({ x: m.x, z: m.z, r: 0.8, when: () => main() && I.open && !I.rob, prompt: () => 'Get your nails done', onUse: () => ok() && this._nails(I, m) }); break;
      case 'bank': this._vaultMarks(I, add, ok); break;
      case 'hotel': {
        const H = V.hotel; for (const m of V.marks) {
          if (m.type === 'elevator' && !m.area) add({ x: m.x, z: m.z, r: 1.3, when: main, prompt: () => this._hasRoom(I) ? `Elevator — floor ${H.floor}` : 'Elevator — key card only', onUse: () => ok() && (this._hasRoom(I) || I.night ? this._goto(I, 'corridor') : (say(I.clerk, 'hotelDesk', true), help('The elevators need a room key. <b>The front desk</b> sells rooms.', 4))) });
          if (m.type === 'elevator' && m.area === 'corridor') add({ x: m.x, z: m.z, r: 1.2, when: inA('corridor'), prompt: () => 'Elevator — lobby', onUse: () => ok() && this._goto(I, 'main') });
          if (m.type === 'roomdoor' && !I.L.inworld) add({ x: m.x, z: m.z, r: 0.9, when: inA('room'), prompt: () => 'Back to the corridor', onUse: () => ok() && this._goto(I, 'corridor', H.mine) });
        }
        for (const d of H.doors) add({ x: d.x, z: d.z, r: 0.8, when: inA('corridor'), prompt: () => d === H.mine ? `Room ${d.num} — your room` : `Room ${d.num}`, onUse: () => ok() && (d === H.mine && (this._hasRoom(I) || P.items.has('lockpick')) ? (I.shell && I.shell.roomDoor ? (I.shell.roomDoor.locked = false, I.shell.roomDoor.unlockT = G.time) : this._goto(I, 'room')) : this._knock(d)) });
        if (V.spots.bed) add({ x: V.spots.bed.x, z: V.spots.bed.z, r: 1.0, style: 'ring', color: 0x6fd08c, when: inA('room'), prompt: () => 'Sleep & save', onUse: () => ok() && G.economy.sleep() });
        break;
      }
      case 'corporate': {
        for (const m of V.marks) { if (m.type === 'elevator' && !m.area) add({ x: m.x, z: m.z, r: 1.4, when: main, prompt: () => 'Elevator — office floor', onUse: () => ok() && this._goto(I, 'floor') }); if (m.type === 'elevator' && m.area === 'floor') add({ x: m.x, z: m.z, r: 1.4, when: inA('floor'), prompt: () => 'Elevator — lobby', onUse: () => ok() && this._goto(I, 'main') }); }
        const T = V.spots.turnstile; if (T) add({ x: T.x, z: T.z, r: 1.6, when: () => main() && !this._passOk(I) && (I.L.frame ? I.L.frame.sz(G.player.x, G.player.z) > T.z0 : G.player.z > T.z0), prompt: () => 'Hop the turnstiles', onUse: () => ok() && this._hop(I) });
        break;
      }
      case 'cinema': {
        for (const m of V.marks) { if (m.type === 'screen') add({ x: m.x, z: m.z, r: 1.1, when: main, prompt: () => this._ticketOk(I) ? 'Screen 1 — NEON RAIN 2' : 'Screen 1 — tickets at the counter', onUse: () => ok() && (this._ticketOk(I) || !I.open ? this._goto(I, 'screen') : (say(I.clerk, 'cinemaStaff', true), help('You need a <b>ticket</b> from the concession counter.', 3))) }); if (m.type === 'exitscreen') add({ x: m.x, z: m.z, r: 1.0, when: inA('screen'), prompt: () => 'Back to the lobby', onUse: () => ok() && this._goto(I, 'main') }); }
        for (const s of V.seatsFilm || []) if (!s.taken && (L.inworld || (s.z - L.v.areas.screen.z0) > 9)) add({ x: s.x, z: s.z, r: 0.45, when: () => inA('screen')() && !s.taken, prompt: () => 'Watch the film', onUse: () => ok() && this._film(I, s) });
        break;
      }
      case 'club': {
        const D = V.dance; if (D) add({ x: (D.x0 + D.x1) / 2, z: (D.z0 + D.z1) / 2, r: 2.4, when: () => main() && I.open && !I.rob, prompt: () => 'Dance', onUse: () => ok() && this._dance(I) });
        const vr = V.vipRope; if (vr) add({ ...off(vr, 0, 0.7), r: 1.2, when: () => main() && I.open && !this._vipOpen(I), prompt: () => 'VIP — bottle service or a famous face', onUse: () => ok() && this._vip(I) });
        break;
      }
      case 'dealer': (I.v.cars || []).forEach((v) => add({ x: v.x + Math.sin(v.yaw + Math.PI / 2) * 1.6, z: v.z + Math.cos(v.yaw + Math.PI / 2) * 1.6, r: 1.3, when: () => S.cur === I && !v.removed && !v.sold, prompt: () => `Buy the ${VT[v.type] ? VT[v.type].name : v.type} — ${fmtMoney(v.price)}`, onUse: () => ok() && this._buyCar(I, v) })); break;
      default: break;
    }
  }

  // ---- areas: stairs, elevators and doors between the parts of one venue (a short fade covers the move)
  _goto(I, area, at = null) {
    const P = G.player, L = I.L, A = area === 'main' ? null : L.v.areas[area]; if (area !== 'main' && !A) return;
    if (L.inworld) { this._ride(I, area); return; }
    P.controlLocked = true; if (G.audio) G.audio.play(area === 'main' || A.lift ? 'door' : 'door', 0.5);
    G.hud.fade(1, 0.22, () => {
      if (G.shops.cur !== I) { P.controlLocked = false; G.hud.fade(0, 0.3); return; }
      I.v.area = area; const sp = at ? { x: at.x, z: at.z, yaw: at.yaw } : area === 'main' ? this._mainSpot(I) : A.spawn;
      P.teleport(sp.x, sp.z, sp.yaw, 0); this._lights(I, area);
      P.controlLocked = false; G.hud.fade(0, 0.32);
      if (area === 'room' && I.L.kind === 'hotel') help('<b>The bed</b> saves the game and passes the night.', 4);
    });
  }
  _mainSpot(I) { const V = I.L.v, k = I.L.kind; if (k === 'bank' && V.spots.stairsTop) return V.spots.stairsTop; const m = V.marks.find((q) => (q.type === 'elevator' || q.type === 'screen') && !q.area); if (m) return { x: m.x, z: m.z + 0.6, yaw: Math.PI }; return I.L.spots.front; }
  _lights(I, area) {
    const lights = G.interiors.lights, L = I.L;
    if (area === 'main') { L.lights.forEach((l, i) => { const Lt = lights[i]; if (!Lt) return; Lt.position.set(l[0], l[1], l[2]); Lt.color.setHex(l[3]); Lt.intensity = Lt.userData.base = l[4] * 0.4 * (I.night ? 0.4 : 1); }); if (L.inworld) { if (I.shell) I.shell.look = { tint: L.tint, level: L.level * (I.night ? 0.5 : 1) }; } else G.sky.setInterior(true, L.tint, L.level * (I.night ? 0.5 : 1)); }
    else { const A = L.v.areas[area]; A.lights.forEach((l, i) => { const Lt = lights[i]; if (!Lt) return; Lt.position.set(l[0], l[1], l[2]); Lt.color.setHex(l[3]); Lt.intensity = Lt.userData.base = l[4] * 0.4 * (I.night && area !== 'vault' ? 0.5 : 1); }); if (L.inworld) { if (I.shell) I.shell.look = { tint: A.tint, level: A.level * (I.night ? 0.6 : 1) }; } else G.sky.setInterior(true, A.tint, A.level * (I.night ? 0.6 : 1)); }
    if (G.audio && I.K.music && I.open) G.audio.setMusic(area === 'main' ? I.K.music : I.K.music === 'club' ? 'clubOut' : 'off');
  }
  inArea(I) { return I.v ? I.v.area : 'main'; }
  // in place: which level the player is on, from where they stand (the vault, the stair down, a floor upstairs)
  _areaAt(I) { const P = G.player, s = I.shell; if (!s) return 'main'; for (const v of s.ins) if (v.area && P.x > v.x0 && P.x < v.x1 && P.z > v.z0 && P.z < v.z1 && P.y > v.y0 && P.y < v.y1) return v.area === 'stair' ? (P.y < -1.8 ? 'vault' : 'main') : v.area; return 'main'; }
  // the lift between the lobby and the floor upstairs (the hotel corridor, the office floor, the cinema's screen)
  _ride(I, area) {
    const p = I.shell && I.shell.plan, a = p && p.annex; if (a && a.failed && area !== 'main') { help(I.L.kind === 'cinema' ? 'Screen 1 is closed for refurbishment.' : 'The elevator is out of order.', 3); return; } // no room for the floor upstairs in this building
    if (!a || !a.lob || a.failed) return;
    const lift = G.inworld.lift, down = area === 'main', lob = { x: a.lob.x, z: a.lob.z, y: 0, yaw: a.lob.yaw }, up = { x: a.up.x, z: a.up.z, y: a.DY, yaw: a.up.yaw };
    lift.go(down ? up : lob, down ? lob : up, () => { if (G.shops.cur === I) { I.v.area = down ? 'main' : area; this._lights(I, I.v.area); if (area === 'room' && I.L.kind === 'hotel') help('<b>The bed</b> saves the game and passes the night.', 4); } });
  }

  // ================================================================ per frame
  onUpdate(I, dt) {
    if (!I.v) return; const v = I.v, L = I.L, P = G.player; v.t += dt;
    if (L.inworld && !(G.inworld && G.inworld.lift.busy)) { const a = this._areaAt(I); if (a !== v.area) { v.area = a; this._lights(I, a); } }
    // extras: sit, eat, read, train, play; panicked ones belong to the shop system now
    for (const c of v.extras) { if (c.dead || c.removed || !c.sm || !c.sm.s.startsWith('v_')) continue; c.sm.t -= dt; if (c.sm.t <= 0) { c.sm.t = rand(6, 16); if (c.gym) this._gymBeat(c); else if (c.idleAnim === 'sitTalk' || c.idleAnim === 'sit') { c.idleAnim = chance(0.5) ? 'sitTalk' : 'sit'; if (chance(0.12)) say(c, this._patronBark(L.kind)); } else if (c.idleAnim === 'dance' && v.dance) this._drift(c, v); } }
    for (const s of v.staff) if (!s.dead && !s.removed && s.state === 'scripted') { if (I.rob || (I.crime && I.al.st === 'alarm')) { if (s.idleAnim !== 'cower' && s.idleAnim !== 'handsup') s.idleAnim = s.shopRole === 'teller' ? 'handsup' : 'cower'; } else if (s.shopRole === 'cook' && chance(dt * 0.05)) { s.idleAnim = s.idleAnim === 'talk' ? 'idle' : 'talk'; if (chance(0.3) && dist2(s.x, s.z, P.x, P.z) < 30) say(s, 'kitchenCook'); } }
    if (v.waiter) this._waiter(I, v.waiter, dt);
    if (L.kind === 'club') this._clubTick(I, dt);
    if (L.kind === 'bank') this._vaultTick(I, dt);
    if (L.kind === 'corporate') this._turnTick(I, dt);
    if (L.kind === 'cinema') this._filmTick(I, dt);
    if (v.chan) { const c = v.chan; c.t += dt; P.vx = P.vz = 0; if (c.anim) { P.idleAnim = c.anim; if (c.anim === 'run') P.ch.speed = 3.2; } G.shops.ui.meter('vchan', c.label, c.t / c.T, '', '#9fe38a'); if (c.t >= c.T || (I.rob && !c.robOk)) { v.chan = null; P.controlLocked = false; P.idleAnim = null; if (c.t >= c.T) try { c.fn(); } catch (e) { console.error(e); } } }
    // staff notice you where you should not be (the vault level, the office floor at night is the burglar's business)
    if (I.open && !I.rob && !I.crime && v.area === 'vault') { I.trespT += dt * 1.5; if (I.trespT > 4) { I.crime = true; G.shops._trigger(I, 'panic'); help('Somebody saw you on the vault level. <b>The alarm is out.</b>', 4); } }
    // bathrooms and the back rooms of a club are quieter
    if (L.kind === 'club' && G.audio && I.open) { const z = L.zones, inZ = (q) => q && P.x > q.x0 && P.x < q.x1 && P.z > q.z0 && P.z < q.z1, bath = (L.v.bath || []).some((b) => P.x > b.x0 && P.x < b.x1 && P.z > b.z0 + 0.2 && P.z < b.z1); const want = v.area === 'main' && !inZ(z.stock) && !inZ(z.office) && !bath ? 'club' : 'clubOut'; if (G.audio.musicMode !== want) G.audio.setMusic(want); }
  }
  // the drunk walk and the gym's lasting effect run everywhere
  update(dt) {
    const P = G.player; if (!P) return;
    if (this.drunk > 0) { this.drunk = Math.max(0, this.drunk - dt * 0.006); if (this.drunk > 0.35 && G.cam && !P.inVehicle) { const k = (this.drunk - 0.35) * 0.06, t = G.time; G.cam.roll += Math.sin(t * 0.9) * k * dt * 6; if (Math.hypot(P.vx, P.vz) > 0.5) P.yaw += Math.sin(t * 1.7) * k * dt * 1.4; } }
    if (this.fitness > 0 && !P.inVehicle && P.sprinting && !P.exhausted && P.stamina < 1) P.stamina = Math.min(1, P.stamina + dt * (P.interior ? 0.04 : 0.095) * 0.55 * this.fitness);
    if (!P.interior) this.outsideTick(dt);
  }
  onLeave(I, via) {
    const P = G.player; if (I.v && I.v.chan) { I.v.chan = null; P.controlLocked = false; P.idleAnim = null; }
    if (I.v) { for (const m of I.v.marks) G.markers.remove(m); I.v.marks.length = 0; for (const v of I.v.cars) if (!v.removed && !v.sold) G.vehicles.removeVehicle(v); I.v.cars.length = 0; }
    for (const s of I.L.v.seats) s.taken = false; for (const s of I.L.v.seatsFilm || []) s.taken = false; for (const m of I.L.v.marks) m.taken = false; for (const g of I.L.v.spots.gym || []) g.taken = false;
    if (I.L.kind === 'club' && via === 'front') this.clubOk[I.shop.id] = G.sky.dayCount; // you can walk back in tonight
    void via;
  }
  _patronBark(kind) { return { restaurant: 'restaurantDiner', books: 'bookshopPatron', gym: 'gymGoer', arcade: 'arcadePlayer', salon: 'salonClient', office: 'officeWorker', bank: 'bankCustomer', hotel: 'hotelGuest', corporate: 'officeWorker', cinema: 'cinemaPatron', club: 'clubPatron' }[kind] || 'chat'; }

  // ================================================================ kind gameplay
  _channel(I, label, secs, fn, anim = null, robOk = false) { if (I.v.chan) return; I.v.chan = { label, t: 0, T: secs, fn, anim, robOk }; const P = G.player; P.controlLocked = true; P.vx = P.vz = 0; }
  _channelSeat(I, label, secs, fn, bark) { const P = G.player; if (!I) { fn(); return; } this._channel(I, label, secs, fn, 'sit'); if (bark) { const t = I.v.staff.find((s) => !s.dead) || I.clerk; setTimeout(() => say(t, bark), 800); } void P; }
  _sitAt(s) { const P = G.player; P.teleport(s.x, s.z, s.yaw, 0); }
  async _dine(I, s) {
    const S = G.shops, items = CATALOG.restaurant(I.shop), P = G.player, pm = districtInfo(I.shop.district).price;
    const i = await S.ui.menu(I.shop.name.toUpperCase(), `${{ tacos: 'Taquería', wok: 'Wok kitchen', pizza: 'Pizzeria', sushi: 'Sushi bar', pho: 'Noodle house', burger: 'Burger joint', noodle: 'Ramen bar', curry: 'Curry house', bistro: 'Bistro' }[cuisineOf(I.shop.name)]} · Sit-down meals heal over time and fill you up.`, items.map((it) => ({ label: it.name, hint: fmtMoney(Math.round(it.price * pm)) + ' · +' + it.v, disabled: P.money < Math.round(it.price * pm) })).concat([{ label: 'The chef\'s feast — everything', hint: fmtMoney(Math.round(items.reduce((a, it) => a + it.price, 0) * pm * 0.9)) + ' · full health', disabled: P.money < Math.round(items.reduce((a, it) => a + it.price, 0) * pm * 0.9) }]));
    if (i < 0 || S.cur !== I) return;
    const price = i < items.length ? Math.round(items[i].price * pm) : Math.round(items.reduce((a, it) => a + it.price, 0) * pm * 0.9), heal = i < items.length ? items[i].v : P.maxHealth;
    G.economy.spend(price); s.taken = true; this._sitAt(s); if (I.v.waiter) { I.v.waiter.sm = { s: 'v_serve', t: 0, to: s }; }
    say(I.v.waiter || I.clerk, 'restaurantWaiter', true);
    this._channel(I, 'EATING', 7, () => { s.taken = false; G.player.heal(heal); this.drunk = Math.max(0, this.drunk - 0.3); G.hud.pickupText(heal >= P.maxHealth ? 'Stuffed. Full health.' : `+${heal} health`); if (G.audio) G.audio.play('drink', 0.5); }, 'sit');
  }
  _read(I) { this._channel(I, 'READING', 6, () => { G.player.heal(20); G.sky.setTime((G.sky.hour + 1) % 24); G.hud.pickupText('An hour vanishes. +20 health'); }, 'sit'); }
  _gymOk() { return this.gymMember || this.gymDay === G.sky.dayCount; }
  _workout(I, g) {
    if (!this._gymOk()) { say(I.clerk, 'gymTrainer', true); help('The machines are for members. A <b>day pass</b> at the front desk is $15.', 4); return; }
    const P = G.player; P.teleport(g.x, g.z, g.yaw, 0); const anim = { treadmill: 'run', bench: 'sit', bag: 'punch', weights: 'carry', squat: 'crouch' }[g.mark] || 'idle';
    if (chance(0.5)) { const t = I.v.extras.find((c) => c.gym && !c.dead && dist2(c.x, c.z, P.x, P.z) < 40); setTimeout(() => say(t || I.clerk, chance(0.5) ? 'gymGoer' : 'gymTrainer'), 1200); }
    this._channel(I, { treadmill: 'RUNNING', bench: 'PRESSING', bag: 'HITTING THE BAG', weights: 'CURLING', squat: 'SQUATTING' }[g.mark] || 'TRAINING', 7, () => { const before = this.fitness; this.fitness = Math.min(1, this.fitness + 0.05); P.stamina = Math.min(1, P.stamina); P.heal(5); G.hud.pickupText(this.fitness > before ? `Fitness ${Math.round(this.fitness * 100)}% — you can sprint longer` : 'Peak condition'); }, anim);
  }
  _gymBeat(c) { const g = c.gym; if (g.mark === 'squat') c.idleAnim = c.idleAnim === 'crouch' ? 'idle' : 'crouch'; else if (g.mark === 'bag') c.idleAnim = chance(0.5) ? 'punch' : 'guard'; if (chance(0.08)) say(c, 'gymGoer'); }
  async _nails(I, m) { const S = G.shops, P = G.player, items = CATALOG.salon, pm = districtInfo(I.shop.district).price; const i = await S.ui.menu(I.shop.name.toUpperCase(), 'Sit down. Hands on the towel.', items.map((it) => ({ label: it.name, hint: fmtMoney(Math.round(it.price * pm)), disabled: P.money < Math.round(it.price * pm) }))); if (i < 0 || S.cur !== I) return; G.economy.spend(Math.round(items[i].price * pm)); m.seat.taken = true; this._sitAt(m.seat); const tech = I.v.extras.find((c) => !c.dead && c.sm && c.sm.seat && c.sm.seat.who === 'tech'); setTimeout(() => say(tech || I.clerk, 'salonTech', true), 600); this._channel(I, items[i].name.toUpperCase(), 8, () => { m.seat.taken = false; P.heal(items[i].v); G.hud.pickupText('Nails done. +' + items[i].v + ' health'); }, 'sit'); }
  _film(I, s) { const P = G.player; s.taken = true; this._sitAt(s); this._channel(I, 'NEON RAIN 2', 5, () => { s.taken = false; P.controlLocked = true; G.hud.fade(1, 0.6, () => { G.sky.setTime((G.sky.hour + 2) % 24); P.heal(30); P.controlLocked = false; G.hud.fade(0, 0.8); G.hud.pickupText('Two hours later. He never dried off.'); }); }, 'sit'); }
  _ticketOk(I) { return this.ticket && this.ticket.id === I.shop.id && this.ticket.day === G.sky.dayCount; }
  _hasRoom(I) { return this.rooms[I.shop.id] === G.sky.dayCount || this.rooms[I.shop.id] === G.sky.dayCount - (G.sky.hour < 12 ? 1 : 0); }
  _knock(d) { const p = { x: d.x, z: d.z, dead: false }; void p; G.hud.subtitle('ROOM ' + d.num, '"' + pick(BARKS.hotelKnock) + '"', '#e8d0a0', 3); if (G.audio) G.audio.play('door', 0.25); }
  // ---- the office tower: sign in, or hop the barrier
  _pass(I) { const P = G.player; if (!I.open) return true; if (DRESS.includes(P.outfit) || (G.economy.level && G.economy.level() >= 5)) { this.pass = { id: I.shop.id, day: G.sky.dayCount }; G.hud.pickupText('Visitor pass — the turnstiles will let you through'); say(I.clerk, 'towerSecurity', true); return true; } say(I.clerk, 'towerSecurity', true); help('"Who are you here to see?" Security doesn\'t buy it. A <b>suit</b> would help, or a bribe.', 5); this._bribePass(I); return true; }
  async _bribePass(I) { const S = G.shops, P = G.player; const i = await S.ui.menu('SECURITY DESK', '"Name of the person you\'re seeing?"', [{ label: 'Slide $250 across the desk', hint: 'he looks at the cameras, then at the money', disabled: P.money < 250 }, { label: 'Never mind', hint: '' }]); if (i === 0 && S.cur === I) { G.economy.spend(250); this.pass = { id: I.shop.id, day: G.sky.dayCount }; G.hud.pickupText('Visitor pass'); } }
  _passOk(I) { return (this.pass && this.pass.id === I.shop.id && this.pass.day === G.sky.dayCount) || !I.open; }
  _hop(I) { const P = G.player, T = I.L.v.spots.turnstile, F = I.L.frame; if (F) { const sx = F.sx(P.x, P.z), z = T.z0 - 0.9; P.teleport(F.X(sx, z), F.Z(sx, z), F.yaw(Math.PI), 0); } else P.teleport(P.x, T.z0 - 0.9, Math.PI, 0); if (G.audio) G.audio.play('grunt', 0.4); if (I.open) { I.crime = true; I.trespT = 6; const g = I.guard || I.clerk; say(g, 'towerSecurity', true); help('You hopped the turnstiles. <b>Security saw it.</b>', 3); setTimeout(() => { if (G.shops.cur === I && !I.rob) G.shops._trigger(I, 'panic'); }, 6000); } }
  _turnTick(I) { const P = G.player, ok = this._passOk(I), F = I.L.frame; for (const t of I.L.v.turn || []) { const near = ok && (F ? Math.abs(F.sx(P.x, P.z) - F.sx(t.x, t.z)) < t.w / 2 + 0.6 && Math.abs(F.sz(P.x, P.z) - F.sz(t.x, t.z)) < 1.6 : Math.abs(P.x - t.x) < t.w / 2 + 0.6 && Math.abs(P.z - t.z) < 1.6); t.col.dead = near || (ok && I.night); if (t.flap) t.flap.rotation.y += ((t.frot || 0) + (near ? Math.PI / 2 : 0) - t.flap.rotation.y) * 0.2; } }
  // ---- the car dealer
  _showroom(I) { const V = I.L.v, r = I.v.r, tiers = { CROWN: ['tempest', 'vesta', 'vireo'], VISTA: ['tempest', 'vesta', 'vireo'] }[I.shop.district] || ['mesa', 'calder', 'brigand']; (V.spots.cars || []).forEach((s, i) => { const type = VT[tiers[i]] ? tiers[i] : Object.keys(VT)[i]; const v = G.vehicles.spawn(type, s.x, s.z, s.yaw, { parked: true, owner: 'parked', locked: true, color: r.pick(VT[type].colors || [0xc8c8c8]) }); v.y = 0.06; v.type = type; v.price = Math.round((VT[type].price || 18000) * (0.85 + r.next() * 0.2) / 100) * 100; I.v.cars.push(v); }); }
  async _buyCar(I, v) {
    const S = G.shops, E = G.economy, P = G.player, s = VT[v.type];
    const i = await S.ui.menu(I.shop.name.toUpperCase(), `${s.name} · ${s.cls || ''} · they\'ll have it out front in a minute`, [{ label: `Buy it — ${fmtMoney(v.price)}`, hint: P.money < v.price ? 'not enough cash' : 'it goes in your garage', disabled: P.money < v.price || (E.garage && E.garage.length >= 8) }, { label: 'Just looking', hint: '' }]);
    if (i !== 0 || S.cur !== I) return; E.spend(v.price); v.sold = true; say(I.clerk, 'dealerSales', true);
    const e = I.shop, pk = S.park(e); const car = G.vehicles.spawn(v.type, pk.x, pk.z, pk.yaw, { color: v.color, owner: 'player', persist: true, parked: true, garage: true, stolenOk: true }); if (car && E.garage) E.garage.push({ type: v.type, color: v.color, name: s.name, cls: s.cls, ref: car, bought: true }); E.addRep(8);
    G.hud.notify('NEW CAR', `The ${s.name} is parked outside ${e.name}. Yours.`, 'money', 6);
  }
  // ---- the arcade: one token, one game of NEON RUN; tickets buy prizes at the counter
  counter(I) {
    if (I.L.kind === 'arcade') { this._prizes(I); return true; }
    return false;
  }
  _prizes(I) {
    const S = G.shops, P = G.player, cat = CATALOG.arcade, pm = districtInfo(I.shop.district).price;
    const PR = [{ name: 'Rubber chicken', t: 30, fx: () => G.hud.pickupText('It squeaks. You feel seen.') }, { name: 'Glow yo-yo', t: 60, fx: () => G.hud.pickupText('Walk the dog. Literally nobody is impressed.') }, { name: 'Plush octopus', t: 150, fx: () => G.hud.pickupText('Eight arms. Zero judgement.') }, { name: 'Fake moustache', t: 250, fx: () => { P.ch.look.beard = 'moustache'; G.shops.look = Object.assign(G.shops.look || {}, { beard: 'moustache' }); G.hud.pickupText('A master of disguise'); } }, { name: 'Novelty star sunglasses', t: 400, fx: () => { P.ch.look.glasses = 'shades'; G.shops.acc.glasses = 'shades'; G.hud.pickupText('Star power'); } }, { name: 'Golden token (+40 tokens)', t: 600, fx: () => { this.tokens += 40; } }];
    I.shopping = true;
    S.ui.store({ title: I.shop.name.toUpperCase(), sub: `PRIZE COUNTER · ${this.tickets} tickets · ${this.tokens} tokens`, tabs: [{ id: 't', label: 'Tokens & snacks' }, { id: 'p', label: 'Prizes' }],
      items: (t) => t === 't' ? cat.map((it) => ({ name: it.name, desc: it.desc, price: Math.round(it.price * pm), onBuy: () => { if (it.fx === 'tokens') this.tokens += it.v; else P.heal(it.v); G.hud.pickupText(it.fx === 'tokens' ? `${this.tokens} tokens` : '+' + it.v + ' health'); } }))
        : PR.map((p) => ({ name: p.name, desc: `${p.t} tickets`, price: 0, label: this.tickets >= p.t ? p.t + ' TICKETS' : 'NEED ' + p.t, disabled: this.tickets < p.t, onBuy: () => { this.tickets -= p.t; p.fx(); say(I.clerk, 'arcadeStaff'); } })),
      onClose: () => { I.shopping = false; } });
  }
  _arcade(I, m) {
    if (this.tokens <= 0) { say(I.clerk, 'arcadeStaff', true); help('Out of tokens. <b>The prize counter</b> sells them.', 3); return; }
    this.tokens--; const P = G.player; P.teleport(m.x, m.z, m.yaw, 0);
    const names = ['NEON RUN', 'STAR BRAWL', 'TURBO BAY', 'BLOCK PARTY'], hues = [['#3af0ff', '#ff3af0'], ['#ffd23d', '#ff4a2a'], ['#ff3a6a', '#3a8aff'], ['#7aff5a', '#b85aff']][m.game];
    runCabinet(G.shops.ui, names[m.game], hues, (score) => { const t = Math.floor(score / 40); this.tickets += t; if (score > this.best) this.best = score; G.hud.pickupText(`${score} points · +${t} tickets (${this.tickets})`); if (score > 600) say(I.v.extras.find((c) => !c.dead) || I.clerk, 'arcadePlayer'); });
  }
  // ---- the nightclub
  _clubPeople(I, r) {
    const V = I.L.v, hr = G.sky.hour, peak = hr >= 23 || hr < 2, kinds = ['club', 'club', 'beach', 'civ', 'suit'];
    const dj = G.shops._ped(V.spots.dj, 'club', { shop: 'dj', anim: 'dance' }); dj.homeY = 0.9; dj.y = 0.9; I.v.staff.push(dj); I.v.dj = dj;
    const n = peak ? r.int(12, 16) : r.int(5, 9), D = V.dance;
    for (let k = 0; k < n && D; k++) { const sp = { x: D.x0 + 0.7 + r.next() * (D.x1 - D.x0 - 1.4), z: D.z0 + 0.7 + r.next() * (D.z1 - D.z0 - 1.4), yaw: r.range(0, 6.28) }; const c = this._extra(I, sp, r.pick(kinds), 'dance'); if (c) c.sm.s = 'v_dance'; }
    I.v.dance = D;
    for (const s of V.seats) { const f = s.who === 'bar' ? (peak ? 0.6 : 0.35) : s.who === 'booth' ? (peak ? 0.7 : 0.4) : s.who === 'vip' ? 0.5 : 0; if (f && r.chance(f)) { s.taken = true; this._seated(I, s, r.pick(kinds), s.who === 'bar' ? 'sit' : 'sitTalk'); } }
    if (I.clerk) I.clerk.idleAnim = 'talk';
  }
  _drift(c, v) { const D = v.dance; const x = clamp(c.x + rand(-1.2, 1.2), D.x0 + 0.6, D.x1 - 0.6), z = clamp(c.z + rand(-1.2, 1.2), D.z0 + 0.6, D.z1 - 0.6); c.yaw += rand(-1, 1); c.x = x; c.z = z; if (chance(0.07)) say(c, 'clubDancer'); }
  _vipOpen(I) { return this.vipOk[I.shop.id] === G.sky.dayCount || I.vipOpen; }
  _openVip(I) { I.vipOpen = true; const vr = I.L.v.vipRope; if (vr && vr.col) vr.col.dead = true; if (I.guard && !I.guard.dead) say(I.guard, 'vipBouncer', true); }
  async _vip(I) {
    const S = G.shops, P = G.player, rep = G.economy.level ? G.economy.level() : 0;
    if (rep >= 6 || P.outfit === 'kingpin') { this._openVip(I); help('The VIP bouncer unhooks the rope. <b>They know who you are.</b>', 4); return; }
    if (I.guard && !I.guard.dead) say(I.guard, 'vipBouncer', true);
    const i = await S.ui.menu('VIP', '"Bottle service only, my friend."', [{ label: 'Bottle service', hint: fmtMoney(600), disabled: P.money < 600 }, { label: 'Never mind', hint: '' }]);
    if (i === 0 && S.cur === I) { G.economy.spend(600); this.vipOk[I.shop.id] = G.sky.dayCount; this._openVip(I); this.drunk = Math.min(1.4, this.drunk + 0.3); G.hud.pickupText('A sparkler, a bottle, a table'); }
  }
  _dance(I) { const c = I.v.extras.find((q) => q.idleAnim === 'dance' && !q.dead && dist2(q.x, q.z, G.player.x, G.player.z) < 16); if (c) say(c, 'clubDancer', true); this._channel(I, 'DANCING', 8, () => { G.player.heal(10); G.economy.addRep(chance(0.3) ? 1 : 0); G.hud.pickupText(this.drunk > 0.5 ? 'Your moves are... bold' : 'Not bad at all'); }, 'dance'); }
  _clubTick(I, dt) {
    const v = I.v, P = VP(), t = v.t, open = I.open && !I.powerOff, beat = (t * 2.07) % 1, kick = beat < 0.12 ? 1 : 0, T = P.tiles, grid = P.tileGrid;
    if (T && T.visible && grid) { const n = T.count, ph = Math.floor(t * 2.07); for (let i = 0; i < n; i++) { const x = i % grid.nx, z = Math.floor(i / grid.nx); let h = 0, l = 0.04; if (open) { const mode = Math.floor(t / 8) % 3; if (mode === 0) { h = ((x + z) * 0.08 + t * 0.15) % 1; l = (x + z + ph) % 3 === 0 ? 0.55 : 0.18; } else if (mode === 1) { const d = Math.hypot(x - grid.nx / 2, z - grid.nz / 2); h = (0.75 + d * 0.03) % 1; l = Math.abs(((d - t * 4) % 3 + 3) % 3 - 1.5) < 0.5 ? 0.6 : 0.1; } else { h = (z * 0.12 + 0.55) % 1; l = (x + ph) % 4 === 0 ? 0.6 : 0.12; } } T.setColorAt(i, _c.setHSL(h, 1, l)); } if (T.instanceColor) T.instanceColor.needsUpdate = true; }
    P.beams.forEach((b, k) => { if (!b.visible) return; b.material.opacity = open ? 0.09 + kick * 0.06 : 0; b.rotation.set(Math.sin(t * 0.7 + k) * 0.55, 0, Math.cos(t * 0.53 + k * 1.3) * 0.55); b.material.color.setHSL((t * 0.05 + k / 6) % 1, 1, 0.55); });
    P.lasers.forEach((l, k) => { if (!l.visible) return; l.material.opacity = open && Math.floor(t / 4) % 2 === 0 ? 0.8 : 0; l.rotation.order = 'YXZ'; l.rotation.set(-0.12 + Math.sin(t * 1.3 + k) * 0.08, (k - 3.5) * 0.12 + Math.sin(t * 0.8) * 0.3 + (I.L.frot || 0), 0); l.material.color.setHSL(0.33 + Math.sin(t * 0.2) * 0.1, 1, 0.5); });
    if (P.ball.visible) P.ball.rotation.y += dt * 0.6;
    P.fog.forEach((f, k) => { if (!f.visible) return; f.material.opacity = open ? 0.12 + Math.sin(t * 0.3 + k) * 0.05 : 0.03; f.position.y = 0.6 + Math.sin(t * 0.2 + k) * 0.2; f.material.color.setHSL((t * 0.03 + k * 0.1) % 1, 0.6, 0.55); });
    if (P.led.visible) P.led.material.color.setHSL((t * 0.08) % 1, 0.8, open ? 0.5 + kick * 0.2 : 0.05);
    if (open && v.area === 'main' && !I.powerOff) { const L = G.interiors.lights; for (let i = 0; i < 2; i++) { const Lt = L[i]; if (!Lt) continue; Lt.color.setHSL((t * (0.06 + i * 0.05) + i * 0.5) % 1, 1, 0.55); Lt.intensity = (Lt.userData.base || 8) * (0.6 + kick * 0.9); } }
    if (v.dj && !v.dj.dead && v.dj.state === 'scripted') { v.dj.homeY = 0.9; v.dj.y = 0.9; if (chance(dt * 0.03)) say(v.dj, 'clubDJ'); }
  }
  _waiter(I, w, dt) {
    if (w.dead || w.removed || I.rob) return; const s = w.sm; s.t -= dt; const L = I.L, V = L.v;
    if (s.s === 'v_serve' && s.to) { if (w.state !== 'goto') w.goTo(s.to.x + 0.6, s.to.z + 0.6, false, (p) => { p.stand('talk', Math.atan2(s.to.x - p.x, s.to.z - p.z)); p.sm = { s: 'v_wait', t: 4 }; }, 0.5); s.s = 'v_going'; return; }
    if (s.s === 'v_wait' && s.t <= 0) { const tables = V.seats.filter((q) => q.taken && q.who === 'diner'); const q = tables.length && chance(0.7) ? pick(tables) : null; const to = q ? { x: q.x + 0.5, z: q.z + 0.5 } : V.spots.pass || V.spots.host; if (!to) return; s.s = 'v_going'; w.goTo(to.x, to.z, false, (p) => { p.stand(q ? 'talk' : 'idle', q ? Math.atan2(q.x - p.x, q.z - p.z) : Math.PI); p.sm = { s: 'v_wait', t: rand(3, 7) }; if (q && chance(0.3)) say(p, 'restaurantWaiter'); }, 0.5); }
  }
  // ---- the cinema screen: a film drawn into a canvas
  _filmTick(I, dt) {
    const P = VP(); if (!P.film || !P.film.visible || I.v.area !== 'screen') return; I.v.filmT = (I.v.filmT || 0) - dt; if (I.v.filmT > 0) return; I.v.filmT = 0.1;
    const g = P.filmCtx, t = I.v.t, w = 256, h = 112; const scene = Math.floor(t / 9) % 3;
    if (scene === 0) { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0a1424'); gr.addColorStop(1, '#2a3a5a'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#0c1018'; for (let k = 0; k < 10; k++) g.fillRect(k * 26 + 4, 30 + (k % 3) * 10, 18, 82); g.fillStyle = '#141414'; const mx = (t * 8) % (w + 40) - 20; g.fillRect(mx, 60, 10, 40); g.fillRect(mx - 2, 52, 14, 10); g.fillStyle = 'rgba(190,210,255,0.5)'; for (let k = 0; k < 90; k++) g.fillRect(Math.random() * w, Math.random() * h, 1, 6); }
    else if (scene === 1) { g.fillStyle = '#1a0808'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8a888'; g.beginPath(); g.ellipse(128, 60, 30, 38, 0, 0, 7); g.fill(); g.fillStyle = '#101010'; g.fillRect(108, 48, 12, 5); g.fillRect(136, 48, 12, 5); g.fillStyle = 'rgba(255,255,255,0.8)'; g.font = 'bold 10px Arial'; g.textAlign = 'center'; g.fillText(['"The rain doesn\'t stop. Neither do I."', '"Every city has a price."', '"I used to be a cop."'][Math.floor(t / 27) % 3], 128, 104); }
    else { g.fillStyle = '#ff8a3a'; g.fillRect(0, 0, w, h); g.fillStyle = '#2a5a7a'; g.fillRect(0, 70, w, 42); g.fillStyle = '#fff4c0'; g.beginPath(); g.arc(128 + Math.sin(t) * 4, 70, 22, Math.PI, 0); g.fill(); g.fillStyle = '#101010'; const cx = (t * 30) % (w + 60) - 30; g.fillRect(cx, 60, 40, 10); g.fillRect(cx + 8, 52, 22, 8); }
    P.filmTex.needsUpdate = true;
  }
  // ================================================================ the bank vault
  _vaultMarks(I, add, ok) {
    const V = I.L.v, S = G.shops, vt = V.vault; if (!vt) return; const P = G.player;
    const st = I.v.vault = { gate: 'locked', door: 'locked', tl: 0, drill: null, cash: vt.carts.map(() => Math.round(rand(14000, 32000) * districtInfo(I.shop.district).mul * (I.night ? 1.2 : 1) / 100) * 100), gold: true, boxes: vt.boxes.map(() => true), keycard: false, code: String(randInt(100000, 999999)), knowCode: false, dispatched: false };
    const inMain = () => S.cur === I && I.v.area === 'main', inV = () => S.cur === I && I.v.area === 'vault';
    if (V.spots.stairsTop && !I.L.inworld) add({ x: V.spots.stairsTop.x, z: V.spots.stairsTop.z, r: 0.9, when: inMain, prompt: () => 'Stairs — vault level', onUse: () => ok() && this._goto(I, 'vault') });
    if (!I.L.inworld) add({ x: vt.up.x, z: vt.up.z, r: 0.9, when: inV, prompt: () => 'Stairs — up', onUse: () => ok() && this._goto(I, 'main') });
    if (I.v.banker) { const b = I.v.banker; add({ x: b.x, z: b.z, r: 1.6, when: () => inMain() && !b.dead && !st.keycard && (I.rob || S._aimAt(b, 6)), prompt: () => 'Banker — the vault keycard and time-lock code', onUse: () => ok() && this._banker(I, b) }); }
    add({ ...off(vt.gate, 0, 0.7), r: 1.0, when: () => inV() && st.gate !== 'open', prompt: () => 'Vault gate' + (st.keycard ? ' — swipe the keycard' : ''), onUse: () => ok() && this._gate(I) });
    add({ ...off(vt.door, -0.9, 0), r: 1.1, when: () => inV() && st.gate === 'open' && st.door !== 'open', prompt: () => st.tl > 0 ? `Time lock — ${Math.ceil(st.tl)} s` : st.drill ? (st.drill.jam ? 'Free the drill bit' : `Drilling… ${Math.round(st.drill.p * 100)}%`) : 'The vault door', onUse: () => ok() && this._vdoor(I) });
    vt.carts.forEach((c, k) => add({ ...off(c, -0.9, 0), r: 0.9, when: () => inV() && st.door === 'open' && st.cash[k] > 0, prompt: () => `Cash cart — ${fmtMoney(st.cash[k])}`, onUse: () => ok() && this._channel(I, 'BAGGING CASH', 3.2, () => this._takeCash(I, k), null, true) }));
    add({ ...off(vt.gold, -0.9, 0), r: 0.9, when: () => inV() && st.door === 'open' && st.gold, prompt: () => 'Gold bars', onUse: () => ok() && this._channel(I, 'LOADING GOLD', 2.6, () => this._takeGold(I), null, true) });
    vt.boxes.forEach((b, k) => add({ x: b.x, z: b.z, r: 0.8, when: () => inV() && st.gate === 'open' && st.boxes[k], prompt: () => P.items.has('drill') ? 'Drill a deposit box' : P.items.has('crowbar') ? 'Pry open a deposit box' : 'Deposit box — needs a drill or a crowbar', onUse: () => ok() && (P.items.has('drill') || P.items.has('crowbar')) && this._channel(I, 'OPENING A BOX', P.items.has('drill') ? 3 : 4.5, () => this._box(I, k), null, true) }));
  }
  _banker(I, b) { const st = I.v.vault; I.crime = true; if (!G.player.ch.look.mask) I.sawFace = true; b.idleAnim = 'handsup'; say(b, 'bankManager', true); st.keycard = true; st.knowCode = true; help(`The banker hands over the <b>vault keycard</b> and the time-lock code <b>${st.code}</b>.`, 7); if (!I.rob) G.shops._trigger(I, 'panic'); }
  async _gate(I) {
    const S = G.shops, st = I.v.vault, P = G.player, it = P.items, q = P.itemQty;
    if (st.keycard) { this._gateOpen(I, 'card'); return; }
    const i = await S.ui.menu('VAULT GATE', 'Steel bars, a card reader and a padlock the size of a fist.', [
      { label: 'Pick the padlock', hint: it.has('lockpick') ? (q.pick > 0 ? `${q.pick} picks · 7 pins` : 'out of picks') : 'needs a lockpick set', disabled: !it.has('lockpick') || q.pick <= 0 },
      { label: 'Cut through the bars', hint: it.has('cutters') ? 'wire cutters · 9 s · loud' : 'needs wire cutters', disabled: !it.has('cutters') },
      { label: 'Thermal charge', hint: q.charge > 0 ? `${q.charge} left · very loud` : 'needs a thermal charge', disabled: !(q.charge > 0) },
    ]);
    if (S.cur !== I) return;
    if (i === 0) { const ok = await S.ui.lockpick({ pins: 7 - (this.perk('lock') ? 1 : 0), picks: () => q.pick, onBreak: () => { q.pick = Math.max(0, q.pick - 1); } }); if (ok) this._gateOpen(I, 'pick'); }
    else if (i === 1) this._channel(I, 'CUTTING THE BARS', 9, () => this._gateOpen(I, 'cut'), null, true);
    else if (i === 2) { q.charge--; this._boom(I, I.L.v.vault.gate); this._gateOpen(I, 'charge'); }
  }
  _gateOpen(I, how) { const st = I.v.vault, vt = I.L.v.vault; st.gate = 'open'; vt.gate.col.dead = true; const g = VP().gate; g.visible = how !== 'charge'; { const q = off(vt.gate, -1.5, 0); g.position.x = q.x; g.position.z = q.z; } I.crime = true; if (G.audio) G.audio.play(how === 'cut' ? 'crowbar' : 'switch', 0.6); help(how === 'card' ? 'The gate buzzes open.' : 'The gate is open. <b>The vault door</b> is on the far wall.', 4); this._bigAlarm(I, how === 'card' ? 0.8 : 0.6); }
  async _vdoor(I) {
    const S = G.shops, st = I.v.vault, P = G.player, it = P.items, q = P.itemQty;
    if (st.drill && st.drill.jam) { this._channel(I, 'FREEING THE BIT', 1.2, () => { st.drill.jam = false; st.drill.next = rand(8, 14); }, null, true); return; }
    if (st.tl > 0 || st.drill) return;
    const i = await S.ui.menu('VAULT DOOR', 'Twelve tons of steel on a hinge you could park a car on. Time-locked.', [
      { label: 'Key in the time-lock code', hint: st.knowCode ? st.code + ' · 60 s' : 'the banker knows it', disabled: !st.knowCode || I.night },
      { label: 'Drill the lock', hint: it.has('drill') ? '~70 s · the bit binds' : 'needs a cordless drill', disabled: !it.has('drill') },
      { label: 'Two thermal charges on the hinges', hint: q.charge >= 2 ? `${q.charge} left · burns some of it` : 'needs two thermal charges', disabled: q.charge < 2 },
    ]);
    if (S.cur !== I) return;
    if (i === 0) { st.tl = 60; I.crime = true; help('<b>Time lock running.</b> Sixty seconds. The PVPD will not wait that long for nothing.', 5); this._bigAlarm(I, 0.9); }
    else if (i === 1) { st.drill = { p: 0, jam: false, next: rand(8, 14) }; I.crime = true; this._bigAlarm(I, 0.8); help('The drill is biting into the time lock. <b>Free the bit</b> when it binds.', 4); }
    else if (i === 2) { q.charge -= 2; this._boom(I, I.L.v.vault.door); for (let k = 0; k < st.cash.length; k++) st.cash[k] = Math.round(st.cash[k] * 0.7 / 100) * 100; this._vaultOpen(I); }
  }
  _vaultTick(I, dt) {
    const st = I.v.vault; if (!st) return;
    if (st.tl > 0) { st.tl -= dt; if (VP().vlcd) VP().vlcd.material.color.setHex(Math.sin(G.time * 6) > 0 ? 0x30ff40 : 0x104010); if (st.tl <= 0) { st.tl = 0; this._vaultOpen(I); } G.shops.ui.meter('vtl', 'TIME LOCK', 1 - st.tl / 60, Math.ceil(st.tl) + ' s', '#7ab8ff'); }
    if (st.drill) { const d = st.drill; if (!d.jam) { d.p += dt / 70; d.next -= dt; if (d.next <= 0 && d.p < 0.95) { d.jam = true; help('<b>The bit is binding.</b> Free it at the door.', 3); } } G.shops.ui.meter('vdr', d.jam ? 'BIT JAMMED' : 'VAULT DRILL', d.p, d.jam ? 'FREE IT' : Math.round(d.p * 100) + '%', d.jam ? '#ff5a48' : '#ffd23d', d.jam); if (d.p >= 1) { st.drill = null; this._vaultOpen(I); } }
    if (st.door === 'open') { const vd = VP().vdoor, r0 = I.L.v.vault.door.frot || 0; vd.rotation.y += (r0 - 1.7 - vd.rotation.y) * Math.min(1, dt * 1.2); }
  }
  _vaultOpen(I) { const st = I.v.vault; st.door = 'open'; I.L.v.vault.door.col.dead = true; if (VP().vlcd) VP().vlcd.material.color.setHex(0x30ff40); if (G.audio) G.audio.play('switch', 0.8); G.shops.stats.safes++; G.economy.addRep(10); help('<b>The vault is open.</b> Fill the bag and get out before the PVPD seal the block.', 6); this._bigAlarm(I, 0.5, true); }
  _bigAlarm(I, mul, bell = false) {
    const st = I.v.vault, S = G.shops; I.crime = true;
    if (!st.dispatched || bell) { st.dispatched = true; const f = S.front(I.shop), delay = Math.max(8, districtInfo(I.shop.district).resp * mul); G.police.respondTo(f.x, f.z, delay, bell ? 4 : 3, { park: S.park(I.shop), label: I.shop.name, onArrive: () => { if (S.cur === I) setTimeout(() => S._copsIn(I), 3000); } }); I.al.eta = Math.min(I.al.eta || Infinity, G.time + delay); I.al.etaStars = Math.max(I.al.etaStars || 0, bell ? 4 : 3); }
    if (bell) S._trigger(I, 'safe', true); else S._trigger(I, 'safe');
    if (G.player.items.has('scanner')) G.hud.notify('SCANNER', `"All units, 2-11 in progress at ${I.shop.name}. Vault breach. Shots possible. Respond code three."`, 'police', 6);
  }
  _boom(I, at) { const x = at.x, z = at.z, P = G.player; if (G.particles) { G.particles.explosion(x, 1, z, 0.5); G.particles.burst('spark', x, 1, z, 30, 6); } if (G.audio) G.audio.explosion(x, 1, z); if (G.cam) G.cam.shake(0.8); if (dist2(P.x, P.z, x, z) < 6) P.damage((2.5 - Math.sqrt(dist2(P.x, P.z, x, z))) * 30, null, 'explosion'); this._bigAlarm(I, 0.5, true); }
  _takeCash(I, k) { const st = I.v.vault, S = G.shops, P = G.player; let n = st.cash[k]; const room = Math.max(0, (S.cap() - S.weight()) / LOOT.cash.w); if (room < 100) { S._fits(n * LOOT.cash.w); return; } n = Math.min(n, Math.floor(room / 100) * 100); st.cash[k] -= n; P.loot.cash += n; I.loot += n; if (I.rob) I.robbed = true; else I.burgled = true; const grp = VP().cash[k]; if (grp) grp.children.forEach((m, j) => { m.visible = j < Math.ceil(5 * st.cash[k] / Math.max(1, st.cash[k] + n)); }); G.hud.pickupText(`+${fmtMoney(n)} (hot)`); if (G.audio) G.audio.play('cash', 0.7); if (st.cash[k] > 0) help('The bag is full. A <b>duffel bag</b> carries more — or come back for the rest.', 3); }
  _takeGold(I) { const st = I.v.vault, S = G.shops, P = G.player, items = []; for (let k = 0; k < 4; k++) items.push({ type: 'gold', name: pick(LOOT.gold.names), value: Math.round(rand(4000, 9000) / 10) * 10, w: LOOT.gold.w * 3 }); const w = items.reduce((a, x) => a + x.w, 0); if (!S._fits(w)) return; st.gold = false; VP().gold.visible = false; for (const x of items) P.loot.items.push(x); if (I.rob) I.robbed = true; else I.burgled = true; G.hud.pickupText('+4 gold bars'); if (G.audio) G.audio.play('pickup', 0.7); }
  _box(I, k) { const st = I.v.vault, S = G.shops, P = G.player, out = []; const n = randInt(1, 3); for (let j = 0; j < n; j++) { const type = pick(['jewel', 'watch', 'docs', 'gold', 'jewel']); out.push({ type, name: pick(LOOT[type].names), value: Math.round(rand(900, 5200) / 10) * 10, w: LOOT[type].w }); } if (!S._fits(out.reduce((a, x) => a + x.w, 0))) return; st.boxes[k] = false; for (const x of out) P.loot.items.push(x); I.crime = true; if (I.rob) I.robbed = true; else I.burgled = true; G.hud.pickupText(`Deposit box: ${out.map((x) => x.name.toLowerCase()).join(', ')}`); if (G.audio) G.audio.play('pickup', 0.6); }

  // ================================================================ saves
  serialize() { return { tokens: this.tokens, tickets: this.tickets, fitness: +this.fitness.toFixed(3), perks: this.perks, gymMember: this.gymMember, best: this.best }; }
  deserialize(d) { this.reset(); if (!d) return; Object.assign(this, { tokens: d.tokens || 0, tickets: d.tickets || 0, fitness: d.fitness || 0, perks: d.perks || {}, gymMember: !!d.gymMember, best: d.best || 0 }); }
}

// ---------------------------------------------------------------- NEON RUN: a three-lane dodge-'em-up on a cabinet screen
function runCabinet(ui, name, hues, done) {
  const W = 360, H = 270;
  const ctl = { pause: true, result: 0, done: () => done(ctl.result), onBack: () => ui._close() };
  const root = ui._show('shp-menuw', `<div class="shp-h"><h2></h2><div class="sub">Dodge the blocks, grab the coins. <span class="vk"></span></div></div><canvas width="${W}" height="${H}" style="display:block;margin:8px auto;background:#05030c;border:2px solid ${hues[0]};image-rendering:pixelated;max-width:100%;touch-action:none"></canvas><div class="shp-f"><span class="sp"></span><button>Quit</button></div>`, ctl);
  root.querySelector('h2').textContent = name; root.querySelector('.vk').textContent = G.input.lastDevice === 'pad' ? 'Left / right on the stick.' : G.input.lastDevice === 'touch' ? 'Tap left or right.' : 'A / D or the arrow keys.';
  root.querySelector('.shp-f button').onclick = () => ui._close();
  const cv = root.querySelector('canvas'), g = cv.getContext('2d');
  const S = { lane: 1, x: 1, t: 0, speed: 160, obs: [], spawn: 0.6, score: 0, lives: 3, hurt: 0, over: false, overT: 0 };
  const move = (d) => { if (S.over) return; S.lane = clamp(S.lane + d, 0, 2); };
  cv.addEventListener('pointerdown', (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(); move(e.clientX - r.left < r.width / 2 ? -1 : 1); });
  const laneX = (l) => W / 2 + (l - 1) * 90;
  ctl.tick = (dt, keys, pad) => {
    for (const k of keys) { if (k.code === 'Escape' || k.code === 'Backspace') return ui._close(); if (k.code === 'ArrowLeft' || k.code === 'KeyA') move(-1); if (k.code === 'ArrowRight' || k.code === 'KeyD') move(1); }
    if (pad.hit('left')) move(-1); if (pad.hit('right')) move(1); if (pad.hit('b')) return ui._close();
    dt = Math.min(dt, 0.05);
    if (!S.over) {
      S.t += dt; S.speed = 160 + S.t * 9; S.x += (S.lane - S.x) * Math.min(1, dt * 14); S.score += dt * S.speed * 0.1; S.hurt -= dt;
      S.spawn -= dt; if (S.spawn <= 0) { S.spawn = Math.max(0.28, 0.75 - S.t * 0.012); const coin = Math.random() < 0.3; S.obs.push({ l: Math.floor(Math.random() * 3), y: -20, coin }); if (!coin && Math.random() < 0.25) S.obs.push({ l: Math.floor(Math.random() * 3), y: -60, coin: false }); }
      for (const o of S.obs) { o.y += S.speed * dt; if (!o.hit && o.y > H - 60 && o.y < H - 20 && o.l === S.lane) { o.hit = true; if (o.coin) S.score += 50; else if (S.hurt <= 0) { S.lives--; S.hurt = 0.8; SFX.bad(); } } }
      S.obs = S.obs.filter((o) => o.y < H + 30 && !(o.hit && o.coin));
      if (S.lives <= 0 || S.t > 45) { S.over = true; ctl.result = Math.round(S.score); }
    } else { S.overT += dt; if (S.overT > 2.2) return ui._close(); }
    // draw
    g.fillStyle = '#05030c'; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 14; k++) { const yy = ((k * 30 + S.t * S.speed) % (H + 30)) - 30; g.fillStyle = hues[1] + '30'; g.fillRect(0, yy, W, 2); }
    g.strokeStyle = hues[0]; g.lineWidth = 2; for (const l of [0.5, 1.5]) { g.beginPath(); g.moveTo(W / 2 + (l - 1) * 90, 0); g.lineTo(W / 2 + (l - 1) * 90, H); g.stroke(); }
    for (const o of S.obs) { const x = laneX(o.l); if (o.coin) { g.fillStyle = '#ffd23d'; g.beginPath(); g.arc(x, o.y, 9, 0, 7); g.fill(); } else { g.fillStyle = hues[1]; g.fillRect(x - 28, o.y - 12, 56, 24); g.fillStyle = '#ffffff'; g.fillRect(x - 28, o.y - 12, 56, 3); } }
    const px = W / 2 + (S.x - 1) * 90; if (S.hurt <= 0 || Math.floor(S.hurt * 12) % 2) { g.fillStyle = hues[0]; g.beginPath(); g.moveTo(px, H - 58); g.lineTo(px + 16, H - 22); g.lineTo(px - 16, H - 22); g.closePath(); g.fill(); }
    g.fillStyle = '#ffffff'; g.font = 'bold 16px monospace'; g.textAlign = 'left'; g.fillText('SCORE ' + String(Math.round(S.score)).padStart(5, '0'), 10, 22); g.textAlign = 'right'; g.fillText('♥'.repeat(Math.max(0, S.lives)), W - 10, 22); g.textAlign = 'center'; g.fillText(Math.max(0, Math.ceil(45 - S.t)) + '', W / 2, 22);
    if (S.over) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, H / 2 - 30, W, 60); g.fillStyle = hues[0]; g.font = 'bold 26px monospace'; g.fillText('GAME OVER', W / 2, H / 2 + 2); g.font = 'bold 13px monospace'; g.fillStyle = '#ffffff'; g.fillText(`${Math.floor(ctl.result / 40)} TICKETS`, W / 2, H / 2 + 22); }
  };
  if (G.audio) G.audio.play('select', 0.5);
}
void THREE; void _m;
