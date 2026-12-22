// Side content: taxi fares, deliveries, street races, payphone contracts, random street encounters, ledger pages and stunt jumps.
import { G } from '../g.js';
import { POI } from '../world/map.js';
import * as M from '../world/map.js';
import { dist2, rand, randInt, pick, chance, clamp, fmtTime, TAU } from '../util.js';
import { Driver } from '../entities/traffic.js';
import { racePace } from './storykit.js';

const at = (p, fwd = 0, side = 0) => ({ x: p.front.x + p.dir.x * fwd + p.dir.z * side, z: p.front.z + p.dir.z * fwd - p.dir.x * side });
// a random sidewalk-ish spot next to a road node
function curbSpot(minD, maxD, from) {
  const i0 = Math.round(from.x / M.PITCH), j0 = Math.round(from.z / M.PITCH), R = Math.ceil(maxD / M.PITCH) + 1;
  for (let t = 0; t < 60; t++) {
    const n = M.getNode(i0 + randInt(-R, R), j0 + randInt(-R, R)); if (!n || (n.j > 19 && n.j < 22)) continue; const d = dist2(n.x, n.z, from.x, from.z); if (d < minD - 30 || d > maxD + 30) continue;
    const dirs = [0, 1, 2, 3].filter((k) => n.links[k]); if (!dirs.length) continue; const dir = pick(dirs), dv = M.DIRS[dir], cls = n.links[dir].cls, hw = M.ROAD_W[cls] / 2;
    const x = n.x + dv.x * 38 + -dv.z * (hw - 1.4), z = n.z + dv.z * 38 + dv.x * (hw - 1.4);
    if (M.groundHeight(x, z) < 0 - 0.01 || G.col.pointBlocked(x, z, 1)) continue;
    return { x, z, walk: { x: n.x + dv.x * 38 + -dv.z * (hw + 2), z: n.z + dv.z * 38 + dv.x * (hw + 2) } };
  }
  return null;
}
const RACES = [
  { id: 'crown', name: 'Crown Circuit', start: { x: 905, z: 760, yaw: 0 }, prize: 3000, fee: 500, cps: [[905, 1196], [505, 1196], [505, 804], [905, 804], [905, 1196], [1296, 1196], [1296, 804], [905, 804]] },
  { id: 'coast', name: 'Ocean Drive Sprint', start: { x: 5, z: 300, yaw: 0 }, prize: 4500, fee: 800, cps: [[5, 1000], [5, 1896], [500, 1896], [505, 1200], [5, 1196], [5, 400]] },
  { id: 'runway', name: 'Calloway Dash', start: { x: 1300, z: 1500, yaw: 0 }, prize: 7000, fee: 1200, cps: [[1300, 1900], [1300, 2196], [1596, 2204], [1600, 2296], [1560, 2400], [1900, 2470], [700, 2470], [1004, 2296], [1010, 2204], [1296, 2190], [1304, 1700]] },
];
const CONTRACTS = [
  { name: 'The Accountant', where: () => at(POI.cityhall, 10, 6), text: 'A Meridian bookkeeper is about to testify — for the wrong side. He takes lunch on the City Hall lawn.', pay: 3500, guards: 2, kind: 'suit' },
  { name: 'The Collector', where: () => at(POI.lotus, 6), text: 'Hale\'s debt collector works the door at the Neon Lotus. Three people in the Narrows chipped in for this.', pay: 4500, guards: 3, kind: 'hale' },
  { name: 'The Foreman', where: () => ({ x: POI.plant.yard.x, z: POI.plant.yard.z }), text: 'A foreman at Valencia Power has been locking fire exits. The union wants him gone.', pay: 5500, guards: 3, kind: 'worker' },
  { name: 'The Fixer', where: () => at(POI.terminal, -8), text: 'A man with a diplomatic passport and a suitcase full of other people\'s secrets. He flies tonight.', pay: 7500, guards: 4, kind: 'suit' },
  { name: 'The Lieutenant', where: () => ({ x: POI.estate.gate.x, z: POI.estate.gate.z + 12 }), text: 'One of Saint\'s captains, visiting the boss. Do it at the gate and let them all watch.', pay: 10000, guards: 5, kind: 'hale' },
];

export class Activities {
  constructor() {
    this.stat = { jobs: 0, fares: 0, races: 0, contracts: 0, encounters: 0 }; this.ledger = new Set(); this.stunts = new Set(); this.contractI = 0; this.raceWon = new Set();
    this.encT = rand(60, 110); this.enc = null; this.taxi = null; this.airV = null;
    this._ledgerSpots(); this._markers(); this._define();
  }
  ledgersFound() { return this.ledger.size; } ledgerTotal() { return this.spots.length; } stuntsDone() { return this.stunts.size; }
  subAvailable() { const P = G.player; return P.inVehicle && (P.vehicle.type === 'cabbie') && (!G.missions.active || G.missions.active.id === 'taxi'); }
  onEnterVehicle(v) { if (G.audio) G.audio.setMusic('radio'); if (v.type === 'cabbie' && !G.missions.active && G.story.has('welcome')) G.hud.help({ kbm: 'Press [[key:KeyG]] to start picking up fares.', pad: 'Press [[car:sub]] to start picking up fares.', touch: 'Tap JOB to start picking up fares.' }, 6); if (G.hud && G.audio && G.settings.radio && G.audio.station < 4) G.hud.radioName(G.audio.ready ? ['VALENCIA FM 98.1', 'NARROWS 88.3', 'ELYSIUM 104.5', 'MIDNIGHT BAY 91.9'][G.audio.station] : '', G.audio.trackName()); }
  onExitVehicle() { if (G.audio && !G.player.interior) G.audio.setMusic('off'); }
  _ledgerSpots() {
    const P = POI;
    this.spots = [[-213, 962], [-56, 1883], [1300, 2050], [1640, 2270], [P.hangar.inside.x + 20, P.hangar.inside.z - 14], [P.estate.court.x, P.estate.court.z - 70], [P.park.door.x + 52, P.park.door.z], [P.arena.door.x, P.arena.door.z + 8], [P.yard.clear.x + 30, P.yard.clear.z - 20], [P.plant.yard.x + 40, P.plant.yard.z], [P.cityhall.door.x, P.cityhall.door.z + 11], [-46, 184], [1120, -30], [2050, 1700], [2040, 620], [700, 2300], [P.meridian.door.x + 30, P.meridian.door.z + 8], [P.busdepot.front.x - 30, P.busdepot.front.z + 10], [1950, 2500], [P.crossauto.rect.x0 - 3, P.crossauto.rect.z0 + 4], [-30, 1400], [P.storage.rect.x1 + 3, P.storage.rect.z0 + 3], [P.halcyon.rect.x0 - 3, P.halcyon.rect.z1 - 4], [300, 100]].map((a, i) => ({ x: a[0], z: a[1], id: i }));
  }
  placeLedgers() {
    for (const p of G.pickups.list.slice()) if (p.type === 'ledger') G.pickups.remove(p);
    for (const s of this.spots) { if (this.ledger.has(s.id)) continue; G.pickups.drop('ledger', s.x, s.z, 0, null, { persist: true, id: s.id, onTake: () => { this.ledger.add(s.id); const n = this.ledger.size, tot = this.spots.length; G.economy.earn(500, null, true); G.economy.addRep(10); G.hud.toast('LEDGER PAGE', `${n} of ${tot} — another line of the city's real budget.`, '#ffd23d', 4); if (n === tot) { G.economy.earn(30000, 'Every page recovered'); G.economy.addRep(150); if (!G.player.outfits.includes('kingpin')) G.player.outfits.push('kingpin'); } } }); }
  }
  _markers() {
    const ok = () => G.mode === 'play' && !G.missions.active && G.story.has('welcome');
    // Rosa's deliveries
    const r = POI.rosa, rp = at(r, 1.5, -7);
    G.markers.add({ x: rp.x, z: rp.z, r: 1.4, color: 0x7ad0ff, style: 'ring', when: ok, prompt: 'Rosa\'s deliveries — run orders across town', onUse: () => G.missions.start('delivery'), blip: { type: 'side', glyph: 'R' } });
    // street races
    for (const rc of RACES) G.markers.add({ x: rc.start.x, z: rc.start.z, r: 4.5, color: 0xff9a3d, style: 'pillar', inVehicle: 'only', when: ok, prompt: () => `${rc.name} — entry ${'$' + rc.fee} · prize ${'$' + rc.prize.toLocaleString()}${this.raceWon.has(rc.id) ? ' ✓' : ''}`, onUse: () => { if (G.player.money < rc.fee) { G.hud.help('You can\'t cover the entry fee.', 3); return; } if (G.police.level > 0) { G.hud.help('Lose the cops first.', 3); return; } G.missions.start('race', { race: rc }); }, blip: { type: 'race' } });
    // payphone contracts
    for (const p of [at(POI.gun1, 2, 9), at(POI.store2, 2, -10), at(POI.anchor, 2, 11)]) G.markers.add({ x: p.x, z: p.z, r: 1.3, color: 0xd0d0d0, style: 'ring', when: () => ok() && G.story.has('threads') && this.contractI < CONTRACTS.length, prompt: 'Answer the ringing payphone', onUse: () => G.missions.start('contract'), blip: { type: 'phone' } });
  }

  _define() {
    const A = this, def = (d) => G.missions.define({ kind: 'side', ...d });
    // ---- taxi
    def({ id: 'taxi', title: 'TAXI DUTY', async run(m) {
      const P = m.P, cab = P.vehicle; let streak = 0, total = 0; m.passTitle = 'OFF DUTY'; m.quietPass = true;
      const stop = () => { if (P.vehicle !== cab) m.fail('You left the cab.'); if (cab.dead) m.fail('The cab is wrecked.'); if (G.input.hit('sub') && G.time - m.started > 1) { m.data.quit = true; return true; } return false; };
      for (;;) {
        const s = curbSpot(110, 380, P); if (!s) { await m.wait(1); continue; }
        const fare = m.ped({ x: s.walk.x, z: s.walk.z, kind: pick(['civ', 'suit', 'club', 'beach']), role: 'civ', anim: 'wave', state: 'stand' }); fare.idleAnim = 'wave';
        const b = m.blip(fare, 'side', 'Fare', true); m.objective('Pick up the <i>fare</i>.'); m.timer(null);
        await m.until(() => stop() || (dist2(P.x, P.z, fare.x, fare.z) < 9 && cab.speed < 1.5) || fare.dead);
        if (m.data.quit) break; if (fare.dead) { m.unblip(b); G.peds.remove(fare); G.hud.help('That fare is not getting in.', 3); continue; }
        fare.idleAnim = 'idle'; fare.enterVehicle(cab, 1); m.unblip(b); if (G.audio) G.audio.play('door', 0.5);
        const d = curbSpot(350, 1100, P) || s, dist = dist2(P.x, P.z, d.x, d.z), limit = dist / 9 + 22;
        const dn = M.districtAt(d.x, d.z); G.hud.subtitle('FARE', pick(['"%D, and step on it."', '"%D. I\'m already late."', '"Take me to %D. Avoid the Halloran if you can."', '"%D, please. And could you not hit anything?"']).replace('%D', dn ? dn.name : 'downtown'), '#7ad0ff', 4);
        const b2 = m.blip({ x: d.x, z: d.z }, 'dest', 'Drop-off', true), mk = m.marker({ x: d.x, z: d.z, r: 5, style: 'pillar', inVehicle: 'only' });
        m.objective(`Drive the fare to <b>${dn ? dn.name : 'the drop-off'}</b>.`); m.timer(limit, 'FARE'); const hp0 = cab.health;
        await m.until(() => stop() || m.timeLeft() <= 0 || (dist2(P.x, P.z, d.x, d.z) < 7 && cab.speed < 1.5) || hp0 - cab.health > 380);
        m.unblip(b2); m.unmarker(mk); const left = m.timeLeft(); m.timer(null);
        fare.leaveVehicle(-1); fare.persist = false; fare.setState('walk'); fare.block = null;
        if (m.data.quit) break;
        if (left <= 0) { G.hud.help('"Forget it, I\'ll walk!" — the fare bailed.', 4); streak = 0; continue; }
        if (hp0 - cab.health > 380) { G.hud.help('"You\'re insane!" — the fare jumped out.', 4); fare.flee(P.x, P.z); streak = 0; continue; }
        streak++; const pay = Math.round(40 + dist * 0.2 + left * 3.5 + streak * 15); total += pay; A.stat.fares++; A.stat.jobs++;
        G.economy.earn(pay, `Fare ${streak}`); G.economy.addRep(4 + Math.min(6, streak)); fare.say('thanks', true);
        if (streak % 5 === 0) { G.economy.earn(streak * 100, `${streak} in a row bonus`); }
      }
      G.hud.toast('OFF DUTY', total ? `Shift total: $${total.toLocaleString()}` : '', '#9fe38a', 3.5);
    } });
    // ---- deliveries
    def({ id: 'delivery', title: 'ROSA\'S DELIVERIES', async run(m) {
      const P = m.P, r = POI.rosa; const van = m.vehicle('packrat', r.park.x + 9, r.park.z, r.parkYaw, { color: 0xc8463c });
      G.hud.subtitle('ROSA', '"Four orders, still hot. If the eggs are cold, don\'t come back."', '#ffd9a0', 4.5);
      await m.enterVehicle(van, 'Take <b>Rosa\'s van</b>.');
      const pool = ['clinic', 'pd2', 'gun1', 'jax', 'cabco', 'ledger', 'hospital', 'safe2', 'store3', 'anchor', 'storage', 'store4', 'cloth2', 'dealer'].map((k) => POI[k]).sort(() => Math.random() - 0.5).slice(0, 4);
      let total = 0; m.failIf(() => van.dead || van.exploded, 'The van is wrecked. Rosa is going to kill you.'); m.failIf(() => P.vehicle !== van && dist2(P.x, P.z, van.x, van.z) > 60, 'You abandoned the van.');
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i], d = dist2(P.x, P.z, p.park.x, p.park.z); m.timer(d / 8.5 + 26, `ORDER ${i + 1}/4`);
        const f = m.failIf(() => m.timeLeft() <= 0, 'The food went cold.');
        await m.goTo(p.park, { r: 6, text: `Deliver to <b>${p.name.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase())}</b>.`, vehicle: van, stop: true });
        m.clearFail(f); const tip = Math.round(60 + m.timeLeft() * 4); total += tip; G.economy.earn(tip, 'Delivered'); if (G.audio) G.audio.play('checkpoint', 0.5);
      }
      m.timer(null); await m.goTo(r.park, { r: 7, text: 'Bring the van back to <b>Rosa\'s</b>.', vehicle: van, stop: true });
      P.leaveVehicle(true); m.reward(350, 22); A.stat.jobs++; G.story.trust.rosa = clamp(G.story.trust.rosa + 4, -100, 100);
    } });
    // ---- street race
    def({ id: 'race', title: 'STREET RACE', async run(m, opts) {
      const rc = opts.race, P = m.P, car = P.vehicle; G.economy.spend(rc.fee);
      m.missionName = rc.name; G.hud.missionTitle('RACE · ' + rc.name.toUpperCase());
      const st = rc.start, fx = Math.sin(st.yaw), fz = Math.cos(st.yaw), lx = fz, lz = -fx;
      car.x = st.x + lx * 2; car.z = st.z + lz * 2; car.yaw = st.yaw; car.vx = car.vz = 0; car.angVel = 0; G.cam.snapBehind(st.yaw);
      // route for the AI through the checkpoints along roads
      const pts = []; let px = st.x, pz = st.z; for (const c of rc.cps) { const seg = M.routeBetween(px, pz, c[0], c[1]) || [{ x: c[0], z: c[1] }]; seg.shift(); for (const q of seg) pts.push(q); px = c[0]; pz = c[1]; }
      const rivals = [];
      const types = ['tempest', 'brigand', 'vireo', 'vesta'];
      for (let i = 0; i < 3; i++) { const r = m.driven(types[i], st.x + lx * (i % 2 ? -2.2 : 2) - fx * (6 + i * 6.5), st.z + lz * (i % 2 ? -2.2 : 2) - fz * (6 + i * 6.5), st.yaw, { kind: 'club' }, {}); r.drv.halt(99999); r.drv.ignoreTraffic = true; r.cp = 0; r.done = false; rivals.push(r); }
      P.controlLocked = true; car.handbrake = true;
      for (const n of ['3', '2', '1']) { G.hud.bigMessage(n, '', '#ffd23d', 0.9); if (G.audio) G.audio.play('tick', 0.8); await m.wait(0.9); }
      G.hud.bigMessage('GO!', rc.name, '#9fe38a', 1.6); if (G.audio) G.audio.play('checkpoint', 0.8); P.controlLocked = false;
      rivals.forEach((r, i) => { r.speed = [30, 33, 35][i] * (0.92 + Math.min(0.14, G.economy.level() * 0.02)); r.drv.haltT = 0; r.drv.setRoute(pts.map((q) => ({ x: q.x, z: q.z })), r.speed); r.drv.ignoreTraffic = true; });
      m.leash(() => (P.vehicle === car ? 0 : 12 + Math.hypot(P.x - car.x, P.z - car.z)), 11, 'You left your car.', 'Get back in your <b>car</b>.', 6); m.failIf(() => car.dead, 'Your car is wrecked.');
      let place = 1, at = 0; const t0 = G.time; racePace(m, rivals, rc.cps, () => at);
      for (let i = 0; i < rc.cps.length; i++) {
        at = i;
        const c = rc.cps[i], last = i === rc.cps.length - 1;
        const b = m.blip({ x: c[0], z: c[1] }, 'race', '', true), mk = m.marker({ x: c[0], z: c[1], r: 9, color: last ? 0x9fe38a : 0xff9a3d, style: 'pillar', inVehicle: 'only' });
        await m.until(() => {
          for (const r of rivals) { if (!r.done && r.cp < rc.cps.length) { const q = rc.cps[r.cp]; if (dist2(r.v.x, r.v.z, q[0], q[1]) < 16) { r.cp++; if (r.cp >= rc.cps.length) r.done = true; } } }
          place = 1 + rivals.filter((r) => r.cp > i || (r.cp === i && dist2(r.v.x, r.v.z, c[0], c[1]) < dist2(P.x, P.z, c[0], c[1]))).length;
          m.objective(`Checkpoint <b>${i + 1}/${rc.cps.length}</b> · Position <b>${place}/4</b> · ${fmtTime(G.time - t0)}`.replace('<b>' + place, place === 1 ? '<i>1' : '<b>' + place));
          return dist2(P.x, P.z, c[0], c[1]) < 11;
        });
        m.unblip(b); m.unmarker(mk); if (G.audio) G.audio.play('checkpoint', 0.6);
      }
      const finished = rivals.filter((r) => r.done).length; place = finished + 1;
      for (const r of rivals) r.drv.halt(99999);
      A.stat.races++; A.stat.jobs++;
      if (place === 1) { m.passTitle = 'RACE WON'; m.reward(rc.prize, 45); A.raceWon.add(rc.id); }
      else { m.passTitle = ['', '', '2ND PLACE', '3RD PLACE', 'LAST PLACE'][place]; m.reward(place === 2 ? Math.round(rc.fee * 1.2) : 0, place === 2 ? 15 : 4); }
    } });
    // ---- contract hits
    def({ id: 'contract', title: 'CONTRACT', async run(m) {
      const c = CONTRACTS[A.contractI % CONTRACTS.length], P = m.P, w = c.where();
      if (G.audio) G.audio.play('phone', 0.7); P.ch.anim = 'phone';
      m.cine(true); const cy = G.cam.yaw; m.shot({ x: P.x + Math.sin(cy + 0.7) * 2.6, y: P.y + 1.7, z: P.z + Math.cos(cy + 0.7) * 2.6 }, { x: P.x, y: P.y + 1.5, z: P.z }, { fov: 40 }); P.idleAnim = 'phone';
      await m.line('IZZY', `"${c.name}. ${c.text}"`); await m.line('IZZY', `"$${c.pay.toLocaleString()} on completion. Don't call this number back."`);
      m.cine(false); P.idleAnim = null;
      const tgt = m.enemy(w.x, w.z, 'hale', 'pistol', { kind: c.kind, health: 140, name: c.name, hostile: true, accuracy: 0.45 }); tgt.alertRange = 20;
      const gs = []; for (let i = 0; i < c.guards; i++) { const a = i / c.guards * TAU; const g = m.enemy(w.x + Math.cos(a) * 3.5, w.z + Math.sin(a) * 3.5, 'hale', pick(['pistol', 'smg', 'pistol', 'shotgun']), { kind: c.kind === 'worker' ? 'hale' : c.kind }); g.alertRange = 22; gs.push(g); }
      const b = m.blip(tgt, 'target', c.name, true);
      m.objective(`Eliminate <u>${c.name}</u>.`);
      await m.until(() => tgt.dead);
      m.unblip(b); await m.loseWanted('Job done. <b>Lose the heat</b>.');
      await m.until(() => gs.every((g) => g.dead || dist2(g.x, g.z, P.x, P.z) > 90));
      A.contractI++; A.stat.contracts++; A.stat.jobs++; m.passTitle = 'CONTRACT COMPLETE'; m.reward(c.pay, 50);
    } });
  }

  // ---------------------------------------------------------------- random street encounters
  _spawnEncounter() {
    const P = G.player, d = M.districtAt(P.x, P.z); if (!d || P.remote) return;
    const roll = Math.random(), s = curbSpot(55, 120, P); if (!s) return;
    const e = { t: 0, peds: [], vehicles: [], done: false };
    if (roll < 0.34) { // mugging
      const vic = G.peds.spawn({ x: s.walk.x, z: s.walk.z, kind: 'civ', role: 'civ', state: 'scripted', anim: 'handsup', persist: true }); vic.idleAnim = 'handsup';
      const mug = G.peds.spawnEnemy(s.walk.x + 1.3, s.walk.z + 0.4, 'thug', 'knife', { kind: 'poor', hostile: false, guard: false, health: 70 }); mug.faceTarget = vic; mug.idleAnim = 'aim'; mug.ch.anim = 'aim'; mug.showWeapon(true); mug.blip = false; mug.criminal = true;
      e.peds.push(vic, mug); e.type = 'mugging'; e.blip = G.markers.addBlip({ obj: vic, type: 'side', glyph: '?', name: 'Trouble' });
      e.tick = () => { if (dist2(P.x, P.z, vic.x, vic.z) < 22 && !e.said) { e.said = true; vic.say('"Help! He\'s got a knife!"', true); } if (!mug.dead && mug.state === 'stand' && dist2(P.x, P.z, mug.x, mug.z) < 6) { mug.attack(P); mug.say('thug', true); } if (mug.dead && !e.done) { e.done = true; vic.idleAnim = 'idle'; vic.setState('stand'); vic.say('thanks', true); const pay = randInt(150, 450); G.economy.earn(pay, 'Good Samaritan'); G.economy.addRep(12); this.stat.encounters++; setTimeout(() => { if (!vic.removed) { vic.persist = false; vic.block = null; vic.setState('walk'); } }, 2500); } return e.t > 70 || e.done; };
    } else if (roll < 0.6 && (d.id === 'NARROWS' || d.id === 'IRONSIDE' || d.id === 'DOCKS' || d.id === 'MIDTOWN')) { // gang shootout
      const A2 = [], B2 = [];
      for (let i = 0; i < 3; i++) { const a = G.peds.spawnEnemy(s.walk.x + rand(-4, 4), s.walk.z + rand(-4, 4), 'hale', pick(['pistol', 'smg']), { hostile: false, guard: false }); const b = G.peds.spawnEnemy(s.walk.x + 22 + rand(-4, 4), s.walk.z + rand(-6, 6), 'kozak', pick(['pistol', 'shotgun']), { hostile: false, guard: false }); a.blip = b.blip = false; A2.push(a); B2.push(b); }
      A2.forEach((a, i) => a.attack(B2[i])); B2.forEach((b, i) => b.attack(A2[i])); for (const p of [...A2, ...B2]) { p.hostile = false; p.criminal = true; p.cash = randInt(120, 400); }
      e.peds.push(...A2, ...B2); e.type = 'shootout'; G.peds.alarm(s.walk.x, s.walk.z, 50, 'gunfire', null);
      e.tick = () => { for (const p of e.peds) if (!p.dead && p.state !== 'attack') { const foes = (A2.includes(p) ? B2 : A2).filter((q) => !q.dead); if (foes.length) p.attack(pick(foes)); } return e.t > 80 || A2.every((p) => p.dead) || B2.every((p) => p.dead); };
    } else if (roll < 0.8) { // armored cash truck
      const n = M.nearestNode(s.x, s.z); let dir = 0; for (let k = 0; k < 4; k++) if (n.links[k]) { dir = k; break; }
      const v = G.traffic.spawnCruiser('atlas', n, dir, 0.5, 0, { color: 0x2a3a2a, persist: true, health: 2600, maxHealth: 2600 }); if (!v) return;
      const g = G.traffic.addDriverPed(v, 'cop', { role: 'gang', faction: 'guard', weapon: 'shotgun', health: 160, persist: true, hostile: false }); e.vehicles.push(v); e.peds.push(g); e.type = 'cashvan';
      e.blip = G.markers.addBlip({ obj: v, type: 'side', glyph: '$', name: 'Cash truck' }); let paid = false;
      G.hud.help('An <b>armored cash truck</b> is on the move nearby. Just saying.', 6);
      e.tick = () => { if ((v.dead || v.exploded || v.health < v.maxHealth * 0.35 || g.dead) && !paid) { paid = true; for (let i = 0; i < 6; i++) G.pickups.drop('cash', v.x - Math.sin(v.yaw) * (v.hl + 1.5) + rand(-2, 2), v.z - Math.cos(v.yaw) * (v.hl + 1.5) + rand(-2, 2), randInt(500, 1100)); G.police.crime('robbery', v.x, v.z); this.stat.encounters++; if (!g.dead && g.vehicle) { g.leaveVehicle(1); g.hostile = true; g.attack(P); } } return e.t > 150 || paid && e.t > 20 || v.removed; };
    } else { // police pursuit blasting through
      const n = M.nearestNode(s.x, s.z); let dir = 0; for (let k = 0; k < 4; k++) if (n.links[k]) { dir = k; break; }
      const v = G.traffic.spawnCruiser(pick(['tempest', 'brigand', 'calder', 'wasp']), n, dir, 0.4, 0, { persist: true }); if (!v) return;
      const crook = G.traffic.addDriverPed(v, 'poor', { persist: true }); v.ai.panic(999);
      const cv = G.vehicles.spawn('cruiser', v.x - Math.sin(v.yaw) * 24, v.z - Math.cos(v.yaw) * 24, v.yaw, { owner: 'police', persist: true, siren: true, lights: true });
      const cop = G.peds.spawn({ x: cv.x, z: cv.z, kind: 'cop', role: 'cop', faction: 'police', weapon: 'pistol', persist: true, state: 'stand', health: 110 }); cop.enterVehicle(cv, 0);
      const drv = new Driver(cv, 'pursuit'); G.traffic.drivers.push(drv); drv.pursue({ get x() { return v.x; }, get z() { return v.z; }, get y() { return v.y; }, get vx() { return v.vx; }, get vz() { return v.vz; }, get speed() { return v.speed; } });
      e.vehicles.push(v, cv); e.peds.push(crook, cop); e.type = 'pursuit';
      e.tick = () => e.t > 60 || (dist2(v.x, v.z, P.x, P.z) > 260 && e.t > 8);
    }
    this.enc = e;
  }
  _endEncounter() {
    const e = this.enc; if (!e) return; this.enc = null; if (e.blip) G.markers.removeBlip(e.blip);
    for (const p of e.peds) { if (p.removed) continue; p.persist = false; if (!p.dead && !p.vehicle && p.state === 'scripted') { p.block = null; p.setState('walk'); } }
    for (const v of e.vehicles) { if (v.removed) continue; v.persist = false; v.siren = false; if (v.ai && v.ai.mode === 'pursuit') { v.ai.mode = 'cruise'; v.ai.wps.length = 0; const n = M.nearestNode(v.x, v.z); let d0 = 0; for (let d = 0; d < 4; d++) if (n.links[d]) { d0 = d; break; } v.ai.startOn(n, d0, 0); v.ai.maxSpeed = null; } }
  }

  update(dt) {
    const P = G.player, inp = G.input;
    // taxi toggle
    if (!G.missions.active && this.subAvailable() && inp.hit('sub') && G.story.has('welcome')) G.missions.start('taxi');
    // radio
    if (P.inVehicle && inp.hit('radio') && G.audio) G.audio.nextStation(1);
    if (P.inVehicle && inp.hit('radioPrev') && G.audio) G.audio.nextStation(-1); // pad: d-pad left
    if (P.inVehicle && inp.hit('camera')) G.cam.vehView = (G.cam.vehView + 1) % 2;
    // encounters
    if (this.enc) { this.enc.t += dt; let end = false; try { end = this.enc.tick(); } catch (err) { console.error(err); end = true; } if (end) this._endEncounter(); }
    else if (!G.missions.active && G.mode === 'play' && G.story.has('welcome') && !P.interior) { this.encT -= dt; if (this.encT <= 0) { this.encT = rand(75, 160); this._spawnEncounter(); } }
    // stunt jumps
    const v = P.vehicle;
    if (v) {
      if (!v.onGround && !this.airV && v.jumpFrom) { const r = G.world.stuntRamps.find((q) => dist2(q.x, q.z, v.jumpFrom.x, v.jumpFrom.z) < 14); if (r) this.airV = { r, x: v.jumpFrom.x, z: v.jumpFrom.z, t: 0 }; }
      if (this.airV) { this.airV.t += dt; if (v.onGround) { const a = this.airV; this.airV = null; const d = dist2(v.x, v.z, a.x, a.z); if (a.t > 0.8 && d > 14 && !v.dead) { const first = !this.stunts.has(a.r.id); this.stunts.add(a.r.id); const pay = first ? 600 : 60; G.hud.toast(first ? 'STUNT JUMP' : 'NICE AIR', `${d.toFixed(0)} m · ${a.t.toFixed(1)} s${first ? '' : ''}`, '#7ad0ff', 3.5); G.economy.earn(pay, null, true); if (first) G.economy.addRep(15); if (G.audio) G.audio.play('stunt', 0.6); } } else if (this.airV.t > 8) this.airV = null; }
    } else this.airV = null;
  }
}
void chance;
