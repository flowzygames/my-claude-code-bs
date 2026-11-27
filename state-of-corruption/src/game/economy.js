// Money, reputation, property, businesses, garages and every shop counter in Port Valencia.
import { G } from '../g.js';
import { POI } from '../world/map.js';
import { fmtMoney, clamp, pick, rand, randInt, dist2 } from '../util.js';
import { WEAPONS } from '../entities/combat.js';
import { OUTFITS } from '../entities/player.js';
import { VT } from '../entities/vehicleTypes.js';

const RANKS = [[0, 'Nobody'], [60, 'Street Name'], [170, 'Wheelman'], [340, 'Operator'], [580, 'Made Man'], [900, 'Lieutenant'], [1350, 'Underboss'], [1900, 'Kingpin']];
export const PROPS = {
  safe1: { name: "Rosa's Walk-up", type: 'safe', price: 0, poi: 'safe1', desc: 'A bed, a lock and coffee at five. The Narrows.' },
  safe2: { name: 'Calloway Lofts 4C', type: 'safe', price: 45000, poi: 'safe2', desc: 'Exposed brick in Midtown. Garage space included.' },
  safe3: { name: 'Seabreeze Penthouse', type: 'safe', price: 150000, poi: 'safe3', desc: 'Twenty floors above Ocean Drive. The view launders itself.' },
  safe4: { name: 'Ridgeline Villa', type: 'safe', price: 340000, poi: 'safe4', desc: 'Old money neighbors. New money fences.' },
  rosaStake: { name: "Stake in Rosa's Diner", type: 'biz', price: 18000, poi: 'rosa', income: 500, desc: 'Rosa needs a new fryer. You need somewhere honest to put cash.' },
  cabco: { name: 'Valencia Cab Co.', type: 'biz', price: 65000, poi: 'cabco', income: 1900, desc: 'Forty cabs, thirty drivers, one very flexible ledger.' },
  freight: { name: 'Dockside Freight', type: 'biz', price: 110000, poi: 'freight', income: 3300, desc: 'Containers go in. Questions do not.' },
  lotus: { name: 'Neon Lotus', type: 'biz', price: 180000, poi: 'lotus', income: 5600, desc: 'The second-best nightclub on the beach, which means the cash is real.' },
  crossAuto: { name: 'Cross Auto', type: 'biz', price: 90000, poi: 'crossauto', income: 2600, desc: 'Your father\'s garage. Buy the sign back.' },
  elysiumBiz: { name: 'Club Elysium', type: 'biz', price: 0, poi: 'elysium', income: 9500, desc: 'Saint\'s crown jewel. Yours now.', hidden: true },
  halcyonBiz: { name: 'Halcyon Imports', type: 'biz', price: 0, poi: 'halcyon', income: 4200, desc: 'Hale\'s warehouse and everything that passes through it.', hidden: true },
};
const DEALER = ['okami', 'calder', 'wasp', 'packrat', 'bulldog', 'mesa', 'brigand', 'vesta', 'tempest', 'vireo'];
const JAX_LIST = ['tempest', 'vesta', 'vireo', 'brigand', 'mesa', 'wasp'];
const hex6 = (n) => n;

export class Economy {
  constructor() {
    this.rep = 0; this.stat = { earned: 0, spent: 0 }; this.owned = new Set(); this.garage = []; this.flags = {}; this.PROPS = PROPS; this.exported = []; this.robCool = {};
    this._worldMarkers();
  }
  // ---- money & rep
  earn(n, reason = null, silent = false) { n = Math.round(n); if (n <= 0) return; const P = G.player; P.money += n; this.stat.earned += n; G.hud.moneyDelta(n); if (reason) G.hud.pickupText(`${reason}  +${fmtMoney(n)}`); if (!silent && G.audio) G.audio.play('cash', 0.5); }
  spend(n) { n = Math.round(n); const P = G.player; P.money = Math.max(0, P.money - n); this.stat.spent += n; G.hud.moneyDelta(-n); }
  level() { let l = 0; for (let i = 0; i < RANKS.length; i++) if (this.rep >= RANKS[i][0]) l = i; return l; }
  title() { return RANKS[this.level()][1]; }
  nextRep() { const l = this.level(); return l + 1 < RANKS.length ? RANKS[l + 1][0] : '—'; }
  addRep(n) { if (n <= 0) return; const before = this.level(); this.rep += Math.round(n); const after = this.level(); if (after > before) { G.hud.toast('REPUTATION: ' + RANKS[after][1].toUpperCase(), 'New gear and vehicles are available.', '#ffd23d', 4.5); if (G.audio) G.audio.play('stunt', 0.5); G.player.maxHealth = 100 + after * 10; } }
  owns(id) { return this.owned.has(id); }
  ownedList() { return [...this.owned].map((id) => PROPS[id]).filter(Boolean); }
  unlockProperty(id, free = true) { if (this.owned.has(id) || !PROPS[id]) return; this.owned.add(id); const p = PROPS[id]; G.hud.notify(p.type === 'safe' ? 'SAFEHOUSE' : 'BUSINESS', `${p.name} is yours.${p.income ? ` Earns ${fmtMoney(p.income)} a day.` : ' Sleep here to save.'}`, 'biz', 8); void free; }
  offerProperty(id) {
    const p = PROPS[id];
    G.menus.openShop({ title: p.type === 'safe' ? 'FOR SALE' : 'BUSINESS OPPORTUNITY', sub: POI[p.poi].name, items: () => [{ name: p.name, desc: p.desc + (p.income ? ` Pays ${fmtMoney(p.income)} every day.` : ' Save point, wardrobe and garage.'), price: p.price, owned: this.owns(id), tag: this.owns(id) ? 'Owned' : null, disabled: this.owns(id), close: true, onBuy: () => { this.unlockProperty(id); this.addRep(p.type === 'biz' ? 40 : 25); if (G.save) setTimeout(() => G.save.save(true), 500); } }] });
  }
  onNewDay() { let total = 0; for (const id of this.owned) total += PROPS[id].income || 0; if (total > 0) { G.player.money += total; this.stat.earned += total; G.hud.moneyDelta(total); G.hud.notify('DAILY TAKE', `Your businesses brought in ${fmtMoney(total)} overnight.`, 'money', 7); if (G.audio) G.audio.play('cash', 0.5); } }
  update() { /* reserved */ }

  // ---- markers that live in the open world
  _worldMarkers() {
    // businesses for sale
    for (const id in PROPS) {
      const p = PROPS[id]; if (p.type !== 'biz' || p.hidden) continue; const poi = POI[p.poi]; const sidep = { x: poi.front.x + poi.dir.z * 4.2, z: poi.front.z - poi.dir.x * 4.2 };
      G.markers.add({ x: sidep.x, z: sidep.z, r: 1.4, color: 0xb8e06a, style: 'ring', when: () => !this.owns(id) && G.mode === 'play' && (id !== 'crossAuto' || G.story.has('welcome')) && (id !== 'rosaStake' || G.story.has('welcome')), prompt: `Buy ${p.name} — ${fmtMoney(p.price)}`, onUse: () => this.offerProperty(id), blip: { type: 'biz' } });
    }
    // Wrench Works: repair, respray, sell
    const j = POI.jax, jp = { x: j.park.x - j.dir.z * 9, z: j.park.z + j.dir.x * 9 };
    G.markers.add({ x: jp.x, z: jp.z, r: 3.4, color: 0xff8a3d, style: 'ring', inVehicle: 'only', when: () => G.mode === 'play' && !G.missions.active, prompt: 'Wrench Works — repair, respray, sell', onUse: () => this.openGarageShop(), blip: { type: 'spray' } });
    // safehouse garages
    for (const id of ['safe1', 'safe2', 'safe3', 'safe4']) { const s = POI[id], gp = { x: s.park.x + s.dir.z * 8, z: s.park.z - s.dir.x * 8 }; s.garagePos = gp;
      G.markers.add({ x: gp.x, z: gp.z, r: 3, color: 0x6fd08c, style: 'ring', inVehicle: true, when: () => this.owns(id) && G.mode === 'play', prompt: () => G.player.inVehicle ? 'Store this vehicle' : 'Garage', onUse: () => this.openGarage(id) }); }
  }
  // ---- counters inside interiors
  interiorMarkers(kind, I, t) {
    const out = [], add = (spot, prompt, onUse, color = 0xffd23d) => { if (!spot) return; out.push(G.markers.add({ x: spot.x, z: spot.z, y: spot.y || 0, r: 1.3, color, style: 'ring', prompt, onUse })); };
    const s = t.spots;
    if (kind === 'gunshop') add(s.counter, 'Browse weapons', () => this.openGunShop());
    else if (kind === 'clothes') add(s.counter, 'Browse outfits', () => this.openClothes(I.poi.id));
    else if (kind === 'store') add(s.counter, () => G.player.aiming ? 'Rob the register' : 'Shop  ·  aim a gun to rob', () => this.openStore(I));
    else if (kind === 'diner' || kind === 'bar') add(s.counter, kind === 'bar' ? 'Order a drink — $15' : 'Order a meal — $20', () => this.eat(kind === 'bar' ? 15 : 20, kind === 'bar' ? 35 : 100, kind));
    else if (kind === 'hospital') add(s.counter, 'Get patched up — $250', () => { const P = G.player; if (P.health >= P.maxHealth) { G.hud.help('"You look fine to me, hon."', 3); return; } if (P.money < 250) { G.hud.help('Not enough cash.', 2); return; } this.spend(250); P.health = P.maxHealth; G.hud.pickupText('Full health'); if (G.audio) G.audio.play('pickup', 0.6); });
    else if (kind === 'police') add(s.counter, 'Talk to the desk sergeant', () => { G.hud.subtitle('COP', pick(['"Lost property is down the hall. So is your dignity."', '"You again. Sit down or get out."', '"Chief Brandt isn\'t taking visitors. Ever."', '"File a report. We\'ll get to it next decade."']), '#5a9bff', 4); });
    else if (kind === 'club') { add(s.counter, 'Order a drink — $40', () => this.eat(40, 30, 'bar')); }
    else if (kind === 'dealer') add(s.counter, 'Talk to the dealer', () => this.openDealer());
    else if (kind === 'safehouse') { add(s.bed, 'Sleep & save', () => this.sleep(), 0x6fd08c); add(s.wardrobe, 'Wardrobe', () => this.openWardrobe(), 0xff7ab8); }
    else if (kind === 'office') { /* flavour */ }
    return out;
  }
  eat(price, heal, kind) { const P = G.player; if (P.money < price) { G.hud.help('Not enough cash.', 2); return; } if (P.health >= P.maxHealth && kind !== 'bar') { G.hud.help('You\'re not hungry.', 2); return; } this.spend(price); P.heal(heal); if (G.audio) G.audio.play('drink', 0.6); G.hud.pickupText(kind === 'bar' ? 'Liquid courage' : 'Health restored'); }
  sleep() {
    const P = G.player; if (G.missions.active) { G.hud.help('No time to sleep. Finish the job.', 3); return; } if (G.police.level > 0) { G.hud.help('You can\'t sleep with sirens outside.', 3); return; }
    P.controlLocked = true; G.hud.fade(1, 0.7, () => { G.sky.setTime(G.sky.hour < 6 || G.sky.hour > 18 ? 7.5 : G.sky.hour + 8); if (G.sky.hour < 8 && G.sky.hour >= 7) { G.sky.dayCount++; this.onNewDay(); } P.health = P.maxHealth; G.save.save(); P.controlLocked = false; G.hud.fade(0, 1.0); });
  }
  openWardrobe() { const P = G.player; G.menus.openShop({ title: 'WARDROBE', sub: 'What you own', items: () => P.outfits.map((id) => { const o = OUTFITS[id]; return { name: o.name, desc: '', price: 0, label: P.outfit === id ? 'WEARING' : 'WEAR', owned: P.outfit === id, swatch: [o.jacket || o.shirt, o.shirt, o.pants, o.shoes], onBuy: () => { P.setOutfit(id); } }; }) }); }
  openClothes(shopId) {
    const P = G.player, tier = { cloth3: ['street', 'denim', 'track', 'beach', 'leather'], cloth2: ['beach', 'white', 'leather', 'track', 'tactical'], cloth1: ['suit', 'white', 'kingpin', 'leather', 'tactical'] }[shopId] || Object.keys(OUTFITS);
    G.menus.openShop({ title: POI[shopId] ? POI[shopId].name : 'CLOTHING', sub: 'Dress for the job you want', items: () => tier.map((id) => { const o = OUTFITS[id], own = P.outfits.includes(id); return { name: o.name, desc: own ? 'In your wardrobe.' : '', price: own ? 0 : o.price, label: own ? (P.outfit === id ? 'WEARING' : 'WEAR') : null, owned: own, swatch: [o.jacket || o.shirt, o.shirt, o.pants, o.shoes], onBuy: () => { if (!own) P.outfits.push(id); P.setOutfit(id); } }; }) });
  }
  openGunShop() {
    const cb = G.combat, lvl = this.level();
    G.menus.openShop({ title: 'IRON SIGHTS ARMORY', sub: 'No questions, no receipts', tabs: [{ id: 'w', label: 'WEAPONS' }, { id: 'a', label: 'AMMO & ARMOR' }], items: (tab) => {
      if (tab === 'w') return ['bat', 'knife', 'pistol', 'smg', 'shotgun', 'rifle', 'grenade'].map((id) => { const w = WEAPONS[id], own = cb.has(id), lock = lvl < (w.tier - 1); return { name: w.name, desc: w.melee ? 'Close and personal.' : w.thrown ? 'Pull pin. Throw. Leave.' : `${w.clip}-round ${w.auto ? 'automatic' : w.pellets ? 'pump action' : 'semi-auto'}.`, price: own && !w.thrown ? 0 : w.price, label: own && !w.thrown ? 'OWNED' : null, owned: own, disabled: own && !w.thrown, locked: lock ? `Rank: ${RANKS[w.tier - 1][1]}` : null, stats: w.ranged ? [['Damage', (w.dmg * (w.pellets || 1)) / 110], ['Rate', clamp(0.12 / w.rate, 0, 1)], ['Range', w.range / 150]] : null, onBuy: () => { cb.give(id, w.thrown ? 1 : w.ammoPack * 2); } }; });
      const items = [{ name: 'Body Armor', desc: 'Kevlar vest. Absorbs most of what hits you.', price: 450, disabled: G.player.armor >= 100, tag: G.player.armor >= 100 ? 'Full' : null, onBuy: () => { G.player.armor = 100; } }];
      for (const id of ['pistol', 'smg', 'shotgun', 'rifle']) { if (!cb.has(id)) continue; const w = WEAPONS[id]; items.push({ name: `${w.name} rounds ×${w.ammoPack}`, desc: `You have ${cb.inv[id].ammo + cb.inv[id].clip}.`, price: w.ammoPrice, onBuy: () => cb.addAmmo(id, w.ammoPack) }); }
      return items;
    } });
  }
  openStore(I) {
    const P = G.player, cb = G.combat;
    if (P.aiming && cb.current().ranged && !I.robbed) { // stick-up
      I.robbed = true; const key = I.poi.id; if (this.robCool[key] && G.time - this.robCool[key] < 600) { G.hud.subtitle('CLERK', '"You cleaned us out an hour ago, man! There\'s nothing left!"', '#d0d0d0', 4); return; }
      this.robCool[key] = G.time; const take = randInt(350, 1100); if (I.clerk) { I.clerk.ch.anim = 'handsup'; I.clerk.idleAnim = 'handsup'; I.clerk.say('cower', true); }
      G.hud.subtitle('CLERK', '"Okay, okay! Take it! It\'s not my money!"', '#d0d0d0', 4); if (G.audio) G.audio.play('register', 0.7);
      for (let k = 0; k < 3; k++) G.pickups.drop('cash', I.t.spots.counter.x + rand(-0.8, 0.8), I.t.spots.counter.z + rand(0.2, 1.2), Math.round(take / 3), null, { y: 0 });
      G.police.setLevel(Math.max(G.police.level, 2)); G.police.lastSeen.x = I.exitX; G.police.lastSeen.z = I.exitZ; this.addRep(8); G.activities.stat.robberies = (G.activities.stat.robberies || 0) + 1; return;
    }
    if (I.robbed) { G.hud.subtitle('CLERK', '"Just go, man."', '#d0d0d0', 3); return; }
    G.menus.openShop({ title: 'QUIKSTOP 24/7', sub: 'Open always. Fresh sometimes.', items: () => [
      { name: 'Volt Cola', desc: 'Restores a little health.', price: 6, onBuy: () => { P.heal(15); } },
      { name: 'Gas-station burrito', desc: 'Restores a lot of health. No refunds.', price: 14, onBuy: () => { P.heal(45); } },
      { name: 'First-aid kit', desc: 'Full health.', price: 120, onBuy: () => { P.health = P.maxHealth; } },
      { name: 'Scratch ticket', desc: 'Somebody has to win.', price: 20, onBuy: () => { const r = Math.random(); const win = r < 0.02 ? 5000 : r < 0.1 ? 200 : r < 0.3 ? 40 : 0; if (win) setTimeout(() => this.earn(win, 'Winner!'), 400); else G.hud.pickupText('Not a winner.'); } },
    ] });
  }
  vehicleValue(v) { return Math.round((v.s.price || 12000) * 0.11 * clamp(v.health / v.maxHealth, 0.3, 1)); }
  openGarageShop() {
    const P = G.player, v = P.vehicle; if (!v) return;
    G.menus.openShop({ title: 'WRENCH WORKS', sub: 'Jax fixes it or flips it', items: () => {
      const stars = G.police.level, wantedIdx = JAX_LIST.indexOf(v.type), wantsIt = wantedIdx >= 0 && !this.exported.includes(v.type), val = this.vehicleValue(v) * (wantsIt ? 2.5 : 1);
      return [
        { name: 'Full repair', desc: 'Bodywork, engine, tires.', price: v.health >= v.maxHealth ? 0 : 300, disabled: v.health >= v.maxHealth, tag: v.health >= v.maxHealth ? 'Mint' : null, onBuy: () => { v.health = v.maxHealth; v.crushF = v.crushR = 0; v.burning = 0; if (G.audio) G.audio.play('repair', 0.7); } },
        { name: 'Respray', desc: stars > 0 ? (stars <= 3 ? `New paint, new plates. Clears your ${stars}-star wanted level.` : 'Too hot. Jax won\'t touch it at four stars.') : 'A fresh coat in a random factory color.', price: 500 + stars * 400, disabled: stars > 3, onBuy: () => { v.color = pick(v.s.colors.concat([0x8a1c1c, 0x1c3a6a, 0x101014, 0xe8e8ec, 0x2a6a4a, 0xd8a028]).filter((c) => c !== v.color)); if (G.audio) G.audio.play('spray', 0.7); if (stars > 0) G.police.clear(true); } },
        { name: `Sell ${v.s.name}`, desc: wantsIt ? 'On Jax\'s wanted list — he\'ll pay well over book.' : v.mission ? 'Not this one.' : 'Stolen is fine. Jax doesn\'t ask.', price: 0, label: '+' + fmtMoney(val), disabled: !!v.mission, tag: wantsIt ? 'Wanted' : null, close: true, onBuy: () => { P.leaveVehicle(true); G.vehicles.removeVehicle(v); const i = this.garage.findIndex((g) => g.ref === v); if (i >= 0) this.garage.splice(i, 1); this.earn(val, 'Vehicle sold'); this.addRep(wantsIt ? 20 : 3); if (wantsIt) { this.exported.push(v.type); if (this.exported.length === JAX_LIST.length) { this.earn(15000, 'Jax\'s list complete'); this.addRep(60); } } } },
        { name: 'Jax\'s wanted list', desc: JAX_LIST.map((t) => (this.exported.includes(t) ? '✓ ' : '• ') + VT[t].name).join('   '), price: 0, label: `${this.exported.length} / ${JAX_LIST.length}`, disabled: true },
      ];
    } });
  }
  openGarage(safeId) {
    const P = G.player, s = POI[safeId];
    G.menus.openShop({ title: 'GARAGE', sub: PROPS[safeId].name, items: () => {
      const items = [];
      if (P.inVehicle && !P.vehicle.mission) { const v = P.vehicle, already = this.garage.some((g) => g.ref === v); items.push({ name: `Store ${v.s.name}`, desc: already ? 'Already registered to you.' : this.garage.length >= 8 ? 'Garage is full.' : 'Keeps this vehicle. It will be waiting at your safehouses.', price: 0, label: already ? 'STORED' : 'STORE', disabled: already || this.garage.length >= 8, onBuy: () => { this.garage.push({ type: v.type, color: v.color, name: v.s.name, cls: v.s.cls, ref: v }); v.garage = true; v.persist = true; v.owner = 'player'; } }); }
      for (const g of this.garage) items.push({ name: g.name, desc: g.cls + (g.ref && !g.ref.removed && !g.ref.exploded ? ' · currently out' : ''), price: 0, label: 'DELIVER', close: true, onBuy: () => { if (g.ref && !g.ref.removed) { if (g.ref === P.vehicle) return false; G.vehicles.removeVehicle(g.ref); } const gp = s.garagePos; if (P.inVehicle) return false; const v = G.vehicles.spawn(g.type, gp.x, gp.z, s.parkYaw, { color: g.color, owner: 'player', persist: true, parked: true, garage: true, stolenOk: true }); g.ref = v; } });
      if (!items.length) items.push({ name: 'Empty', desc: 'Drive a vehicle onto this spot to store it, or buy one at Apex Motors.', price: 0, disabled: true, label: '—' });
      return items;
    } });
  }
  stockShowroom(spots, list) { const types = ['tempest', 'vesta', 'vireo']; spots.forEach((s, i) => { const v = G.vehicles.spawn(types[i], s.x, s.z, s.yaw, { parked: true, owner: 'parked', locked: true, color: pick(VT[types[i]].colors) }); v.y = 0.06; list.push(v); }); }
  openDealer() {
    const lvl = this.level(), d = POI.dealer;
    G.menus.openShop({ title: 'APEX MOTORS', sub: 'Zero to legend', items: () => DEALER.map((id) => { const s = VT[id], own = this.garage.some((g) => g.type === id && g.bought), lock = lvl < s.tier - 1; return { name: s.name, desc: s.cls, price: s.price, owned: own, tag: own ? 'Owned' : null, locked: lock ? `Rank: ${RANKS[s.tier - 1][1]}` : null, stats: [['Speed', s.top / 85], ['Accel', s.accel / 15], ['Grip', s.gripG / 22], ['Armor', s.health / 1900]], close: true, onBuy: () => { if (this.garage.length >= 8) { G.hud.help('Your garage is full. Sell something at Wrench Works.', 4); return false; } const col = pick(s.colors); const v = G.vehicles.spawn(id, d.park.x - d.dir.z * 4, d.park.z + d.dir.x * 4, d.parkYaw, { color: col, owner: 'player', persist: true, parked: true, garage: true, stolenOk: true }); this.garage.push({ type: id, color: col, name: s.name, cls: s.cls, ref: v, bought: true }); G.hud.notify('APEX MOTORS', `Your ${s.name} is parked out front. It will also be delivered to any safehouse garage.`, 'biz', 8); this.addRep(15); } }; }) });
  }
}
void hex6; void dist2;
