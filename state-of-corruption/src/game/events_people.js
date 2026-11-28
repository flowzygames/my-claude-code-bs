// World events, part 3: people. A hitchhiker, a breakdown, a lost dog, a tow-truck scam, a fender-bender, road rage,
// a runaway car, a patrolman shaking down a vendor, and Meridian putting a tenant's life on the pavement.
import { G } from '../g.js';
import * as M from '../world/map.js';
import { rand, randInt, pick, chance, dist2, clamp } from '../util.js';
import { look, pave, pavementAhead, roadSpot, band2, sideOf, farPoint, crowdAlong, chatter, getaway, depart, board, alight, stoppedNear, nearestPoi } from './eventkit.js';
import { summon } from './events_city.js';
import { GUARD } from './events_crime.js';
import { PARTS } from './eventfx.js';

const behind = (sp, off, back) => sp.at(off, -back * sp.side);
const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const has = (id) => G.story && G.story.has(id);
// a car hooked behind a tow truck, carried kinematically
function hook(e, truck, car) {
  const k = { on: true }; car.parked = true; car.awake = false;
  e.every(0, () => { if (!k.on || truck.removed || car.removed) return; const d = truck.hl + car.hl + 0.7, s = Math.sin(truck.yaw), c = Math.cos(truck.yaw); car.x = truck.x - s * d; car.z = truck.z - c * d; car.yaw = truck.yaw; car.y = M.groundHeight(car.x, car.z) + 0.25; car.pitch = -0.1; car.vx = car.vz = 0; });
  k.off = () => { k.on = false; car.pitch = 0; car.y = M.groundHeight(car.x, car.z); car.awake = true; car.parked = true; }; return k;
}
const HITCH = [
  { id: 'nurse', lk: { female: true, shirt: 0x6ab0c8, pants: 0x6ab0c8, jacket: 0, top: 'shirt', sleeves: false, pack: 0x2a2a30 }, dest: ['hospital', 'clinic', 'hospital2'], chat: 'hitchNurse', vin: 'vinHitchNurse', pay: [70, 130] },
  { id: 'sailor', lk: { female: false, hair: 0xc8c8c8, age: 1, beard: 'full', jacket: 0x1a2848, jacketStyle: 'coat', hat: 0x1a2848, hatStyle: 'beanie' }, dest: ['anchor', 'freight', 'halcyon'], chat: 'hitchSailor', vin: 'vinHitchSailor', pay: [60, 110] },
  { id: 'musician', lk: { shirt: 0x101014, jacket: 0x2a2a2e, jacketStyle: 'bomber', glasses: 'shades', pack: 0x3a2a1a }, dest: ['elysium', 'lotus', 'cafe'], chat: 'hitchMusician', vin: 'vinHitchMusician', pay: [40, 90] },
  { id: 'student', lk: { pack: 0x1c2a4a, glasses: 'clear' }, dest: ['ledger', 'cityhall', 'cafe', 'hospital'], chat: 'hitchStudent', vin: 'vinHitchStudent', pay: [30, 70] },
  { id: 'drifter', lk: { female: false, beard: 'full', jacket: 0x3a3428, jacketStyle: 'coat', hat: 0x2a2a2a, hatStyle: 'beanie' }, dest: ['storage', 'busdepot', 'anchor'], chat: 'hitchDrifter', vin: 'vinHitchDrifter', pay: [0, 0] },
];

export const PEOPLE = [
  // ------------------------------------------------------------------ a hitchhiker at the kerb, thumb out
  { id: 'hitch', name: 'Hitchhiker', w: (c) => (c.car ? 1.5 : 0.5), cd: 300, hours: [6, 23], dry: true,
    stage: (o) => pave(o, {}),
    async run(e) {
      const sp = e.sp, P = e.P, V = pick(HITCH), w = sp.walk;
      const h = e.civ(w.x - sp.n.x * 1.2, w.z - sp.n.z * 1.2, { kind: V.id === 'drifter' ? 'poor' : 'civ', look: look(V.id === 'drifter' ? 'poor' : 'civ', V.lk), anim: 'wave' }); h.yaw = Math.atan2(sp.n.x, sp.n.z);
      if (!(await e.arrive(80))) return e.end('missed');
      e.started = true;
      e.every(5, () => { if (!e.data.in && e.near < 30) e.say(h, 'hitchAsk'); });
      e.prompt({ obj: h, r: 8, car: 'only', text: 'Give them a lift', when: () => !e.data.in && P.vehicle && P.vehicle.speed < 2.5 && P.vehicle.s.kind !== 'bike', use: () => { e.data.in = true; board(h); e.track = h; e.say(h, 'hitchIn', true); } });
      await e.until(() => e.data.in || (e.near > 75 && e.t > 15), 120);
      if (!e.data.in) { e.say(h, 'hitchDenied', true); return e.end('passed'); }
      let dst = nearestPoi(V.dest.filter((id) => M.POI[id] && dist2(M.POI[id].park.x, M.POI[id].park.z, P.x, P.z) > 320)); dst = dst ? { x: dst.park.x, z: dst.park.z, name: dst.name, door: dst.door } : (() => { const n = farPoint(P.x, P.z, 520); return { x: n.x, z: n.z, name: 'their stop' }; })();
      const g = e.goal(dst.x, dst.z, { name: dst.name }), car = P.vehicle, hp0 = car.health;
      e.help(`Drop them at <b>${String(dst.name).toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase())}</b>.`, 4);
      (async () => { await e.wait(3); await e.talk([[h, V.chat], ['VINCENT', V.vin]], { name: 'HITCHHIKER' }); await e.wait(9); await e.talk([[h, V.chat]], { name: 'HITCHHIKER' }); await e.wait(10); await e.talk([[h, V.chat], ['VINCENT', V.vin]], { name: 'HITCHHIKER' }); })().catch(() => {});
      const ok = await e.until(() => stoppedNear(dst.x, dst.z, 10) || !h.vehicle || h.dead || car.health < hp0 * 0.6 || car.dead, 260);
      e.ungoal(g);
      if (h.vehicle && (car.health < hp0 * 0.6 || car.dead)) { alight(h); h.flee(P.x, P.z, 10); e.say(h, 'hitchScared', true); return e.end('scared'); }
      if (ok !== true || !h.vehicle) return e.end('lost');
      alight(h); e.say(h, 'hitchThanks', true);
      if (V.id === 'drifter') { G.combat.give('pistol', 24); e.toast('LEFT UNDER THE SEAT', 'A P9 and a box of rounds. "For the road," he said.', '#ffd23d'); e.reward(0, 6); }
      else e.reward(randInt(V.pay[0], V.pay[1]), 8, 'Gas money');
      if (dst.door) h.goTo(dst.door.x, dst.door.z, false, (p) => { if (!p.removed) G.peds.remove(p); }, 1.4); else h.setState('walk');
      e.end('dropped');
    },
    auto(e) { const m = e.markers.find((q) => /lift/.test(q.prompt) && !e.data.in); if (m && e.started) { G.events.goto(m.x + 3, m.z + 3, true); G.player.vehicle.vx = G.player.vehicle.vz = 0; m.onUse(m); return true; } const g = e.markers.find((q) => q.style === 'pillar'); if (g) { G.events.goto(g.x, g.z, true); G.player.vehicle.vx = G.player.vehicle.vz = 0; } else if (!e.started && e.t > 1) G.events.goto(e.x + 6, e.z + 6, true); return true; } },

  // ------------------------------------------------------------------ a breakdown: hazards on, bonnet up, steam
  { id: 'stranded', name: 'Broken down', w: (c) => (c.rain > 0.3 ? 1.6 : 1), cd: 360,
    stage: (o) => pave(o, { parkClear: 14 }),
    async run(e) {
      const sp = e.sp, P = e.P, po = M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, cp = behind(sp, po, 0);
      const car = e.car(pick(['okami', 'calder', 'bulldog', 'packrat', 'mesa']), cp.x, cp.z, sp.yaw, { hazard: true });
      const hood = { x: car.x + Math.sin(car.yaw) * car.hl * 0.75, z: car.z + Math.cos(car.yaw) * car.hl * 0.75 };
      const op = { x: hood.x + sp.n.x * 2.6, z: hood.z + sp.n.z * 2.6 }, own = e.civ(op.x, op.z, { kind: pick(['civ', 'suit', 'worker']), anim: 'think' }); own.yaw = yawTo(own, hood);
      let fixed = false;
      e.every(0.16, () => { if (!fixed && G.particles && e.near < 90) G.particles.spawn('smoke', hood.x + rand(-0.3, 0.3), car.y + 1.1, hood.z + rand(-0.3, 0.3), rand(-0.2, 0.2), rand(0.8, 1.5), rand(-0.2, 0.2), 0.6); });
      chatter(e, [own], 'stranded', 7, 30);
      if (!(await e.arrive(80))) return e.end('missed');
      e.started = true;
      const spot = { x: hood.x + sp.n.x * 1.6, z: hood.z + sp.n.z * 1.6 };
      e.prompt({ x: spot.x, z: spot.z, r: 2.2, text: 'Take a look under the hood', when: () => !fixed, use: async () => { if (await e.act(4, 'kneel', hood.x, hood.z, 'repair')) { fixed = true; e.say(own, 'strandedThanks', true); e.reward(randInt(70, 140), 8, 'Roadside repair'); if (G.audio) G.audio.playAt('starter', car.x, 1, car.z, 0.7); await e.wait(3); depart(e, car, [own]); car.hazard = false; e.data.done = 'fixed'; } } });
      await e.until(() => fixed, 55);
      if (!fixed) { // the tow
        const u = summon(e, 'bulldog', car.x + Math.sin(car.yaw) * 9, car.z + Math.cos(car.yaw) * 9, { kind: 'worker', look: look('worker', { vest: 0xd8e020, hat: 0x1a1a1a, hatStyle: 'cap' }) }, { color: 0xd8a020, speed: 13, lights: true });
        if (u) { await e.until(() => u.here() || fixed, 50); if (!fixed) { u.drv.halt(9999); const t = u.ped; t.leaveVehicle(1); t.goTo(hood.x - Math.sin(car.yaw) * car.hl * 1.6, hood.z - Math.cos(car.yaw) * car.hl * 1.6, false, (p) => p.stand('kneel', yawTo(p, car)), 1); e.say(t, 'towHelp', true); await e.wait(7); const hk = hook(e, u.v, car); void hk; e.say(own, 'strandedTow', true); t.enterVehicle(u.v, 0); own.enterVehicle(u.v, 1); getaway(u.v, u.drv, 500, 12, false); e.data.done = 'towed'; await e.until(() => dist2(u.v.x, u.v.z, P.x, P.z) > 200, 60); } }
      }
      e.end(e.data.done || (fixed ? 'fixed' : 'left'));
    } },

  // ------------------------------------------------------------------ a lost dog and an owner calling for him
  { id: 'dog', name: 'Lost dog', w: 0.9, cd: 600, hours: [7, 22],
    stage: (o) => pave(o, {}),
    async run(e) {
      const sp = e.sp, P = e.P, w = sp.walk, name = pick(['Biscuit', 'Pretzel', 'Waffles', 'Captain', 'Noodle', 'Chorizo']);
      const own = e.civ(w.x, w.z, { kind: pick(['civ', 'suit', 'poor']), anim: 'phone' }); own.yaw = rand(0, 6.28); own.name = name + '\'s owner';
      const far = pavementAhead({ from: w, min: 55, max: 110, dot: -2, gap: 10 }) || sideOf({ ...sp, x: sp.x + sp.d.x * 60, z: sp.z + sp.d.z * 60 }, sp.side);
      const home = far.walk, d = e.fx.dog(home.x, home.z, pick([0x8a5a2a, 0xc8a070, 0x2a2420, 0xe8e0d0])); e.dogs.push(d);
      let mode = 'wander', tgt = { x: home.x, z: home.z }, tT = 0, asked = false;
      e.every(0, () => {
        const dt = e.dt; d.barkT -= dt;
        if (mode === 'wander') { tT -= dt; if (tT <= 0) { tT = rand(2, 5); tgt = { x: home.x + rand(-4, 4), z: home.z + rand(-4, 4) }; } e.fx.dogMove(d, tgt.x, tgt.z, 1.1, dt); if (dist2(P.x, P.z, d.x, d.z) < 3.5 && !P.inVehicle) { mode = 'follow'; e.engaged = true; e.help(`<b>${name}</b> is following you.`, 3); } }
        else if (mode === 'follow') { const l = dist2(P.x, P.z, d.x, d.z); if (l > 1.8) e.fx.dogMove(d, P.x, P.z, l > 8 ? 7 : 4.2, dt); else e.fx.dogMove(d, d.x, d.z, 0, dt); if (l > 60) { mode = 'wander'; home.x = d.x; home.z = d.z; } if (dist2(d.x, d.z, own.x, own.z) < 4) { mode = 'home'; } }
        else { const l = dist2(own.x, own.z, d.x, d.z); if (l > 1.4) e.fx.dogMove(d, own.x, own.z, l > 6 ? 4 : 1.6, dt); else e.fx.dogMove(d, d.x, d.z, 0, dt); }
        if (d.barkT <= 0) { d.barkT = rand(4, 9); if (G.audio && G.audio._spot && dist2(d.x, d.z, P.x, P.z) < 60) { try { G.audio._spot('ev_dog', d.x, 0.6, d.z, 0.7, { ref: 6 }); } catch (err) { /* optional */ } } }
      });
      chatter(e, [own], 'dogOwner', 6, 30);
      if (!(await e.arrive(70))) return e.end('missed');
      e.started = true;
      await e.until(() => mode !== 'wander' || dist2(P.x, P.z, own.x, own.z) < 18, 90);
      if (!asked) { asked = true; e.talk([[own, 'dogAsk']], { name: 'OWNER' }).catch(() => {}); e.addBlip({ obj: d, type: 'side', glyph: '?', name, color: '#ff9a3d', size: 6 }); }
      await e.until(() => mode === 'home', 160);
      if (mode !== 'home') return e.end('lost');
      own.stand('kneel', yawTo(own, d)); e.say(own, 'dogReunion', true); e.reward(150, 12, `${name} is home`); e.end('returned');
      await e.wait(5); own.stand('idle'); const away = { x: own.x + sp.d.x * 40, z: own.z + sp.d.z * 40 }; own.goTo(away.x, away.z, false, null, 2);
      await e.until(() => e.near > 50, 40);
    },
    auto(e) { const P = G.player, d = e.dogs[0]; if (!d) return true; if (dist2(P.x, P.z, d.x, d.z) > 3) { G.events.goto(d.x + 1.5, d.z + 1.5); return true; } const own = e.peds[0]; if (own && dist2(P.x, P.z, own.x, own.z) > 6) { G.events.goto(own.x + 2, own.z + 2); d.x = own.x + 2.6; d.z = own.z + 2.6; } return true; } },

  // ------------------------------------------------------------------ a tow truck hooking a car that isn't parked illegally
  { id: 'tow', name: 'Tow scam', w: 0.9, cd: 480,
    stage: (o) => pave(o, { parkClear: 15 }),
    async run(e) {
      const sp = e.sp, P = e.P, po = M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, cp = behind(sp, po, 4), tp = behind(sp, po, -5.5);
      const car = e.car(pick(['vesta', 'tempest', 'mesa', 'brigand']), cp.x, cp.z, sp.yaw, { color: pick([0x1a2644, 0x36568a, 0x2a62b8]) });
      const t = e.drive('bulldog', tp.x, tp.z, sp.yaw, { kind: 'worker', look: look('worker', { vest: 0xd8e020, hat: 0x1a1a1a, hatStyle: 'cap' }) }, { parked: true, color: 0xd8a020 }); t.drv.halt(9999);
      const guy = t.ped; guy.leaveVehicle(1); const fr = { x: car.x + Math.sin(car.yaw) * (car.hl + 0.6), z: car.z + Math.cos(car.yaw) * (car.hl + 0.6) }; guy.x = fr.x; guy.z = fr.z; guy.stand('kneel', yawTo(fr, car));
      if (!(await e.arrive(75))) return e.end('missed');
      e.started = true; e.say(guy, 'towGuy', true);
      let busted = false, hk = null;
      e.on(() => !busted && (e.aimedAt(guy, 16) || guy._hitByPlayer), () => { busted = true; e.engaged = true; if (hk) hk.off(); e.say(guy, 'towBusted', true); if (guy.vehicle) { t.drv.halt(9999); guy.leaveVehicle(); } guy.flee(P.x, P.z, 15); });
      e.mark(guy);
      e.after(4, () => { const dp = { x: sp.face.x + sp.n.x * 0.8, z: sp.face.z + sp.n.z * 0.8 }, own = e.civ(dp.x, dp.z, { kind: 'suit', anim: 'idle' }); e.data.own = own; own.goTo(sp.walk.x + sp.along.x * -4, sp.walk.z + sp.along.z * -4, true, (p) => p.stand('point', yawTo(p, car)), 1.2); e.say(own, 'towOwner', true); chatter(e, [own], 'towOwner', 5, 30); });
      await e.wait(8);
      if (!busted) { hk = hook(e, t.v, car); guy.stand('idle'); guy.enterVehicle(t.v, 0); t.drv.haltT = 0; t.v.parked = false; getaway(t.v, t.drv, 550, 13, false); e.track = t.v; }
      await e.until(() => busted || t.v.dead || (t.v.lastHitBy === 'player' && t.v.health < t.v.maxHealth * 0.75) || dist2(t.v.x, t.v.z, P.x, P.z) > 220, 70);
      e.track = null;
      if (!busted && !t.v.removed && dist2(t.v.x, t.v.z, P.x, P.z) <= 220) { busted = true; if (hk) hk.off(); t.drv.halt(9999); if (guy.vehicle) guy.leaveVehicle(); guy.flee(P.x, P.z, 15); e.say(guy, 'towBusted', true); }
      const own = e.data.own;
      if (busted) { if (own) { own.stand('idle'); e.say(own, 'towThanks', true); } e.reward(200, 15, 'Saved a car from a "tow"'); e.news('tow_busted'); e.end('busted'); }
      else { if (own) e.say(own, 'towLost', true); e.end('towed'); }
    },
    auto(e) { const g = e.peds[0]; if (g && !g.dead && e.t > 2 && !g._hitByPlayer) { G.events.goto(g.x + 2, g.z + 2); g.damage(10, G.player, 'melee'); } return true; } },

  // ------------------------------------------------------------------ a fender-bender: two drivers, one bumper, two versions of events
  { id: 'fender', name: 'Fender-bender', w: 1, cd: 360,
    stage: (o) => pave(o, { parkClear: 14 }),
    async run(e) {
      const sp = e.sp, P = e.P, po = M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, ap = behind(sp, po, -3), bp = behind(sp, po, 2.6);
      const ta = pick(['calder', 'okami', 'vesta']), tb = pick(['mesa', 'bulldog', 'packrat']);
      const A = e.car(ta, ap.x, ap.z, sp.yaw, { hazard: true }), B = e.car(tb, bp.x, bp.z, sp.yaw + rand(-0.12, 0.12), { hazard: true }); A.crushR = 0.45; B.crushF = 0.35; A.health = A.maxHealth * 0.8; B.health = B.maxHealth * 0.85;
      const pa = sp.at(sp.hw + 1.4, -1.1 * sp.side), pb = sp.at(sp.hw + 1.4, 1.1 * sp.side);
      const da = e.civ(pa.x, pa.z, { kind: 'civ', look: look('civ', { female: false, shirt: 0x2a6a3a, jacket: 0x1c4636, jacketStyle: 'hoodie', pants: 0x1c4636 }), anim: 'argue' }), db = e.civ(pb.x, pb.z, { kind: 'suit', look: look('suit', { female: true }), anim: 'argue' }); da.yaw = yawTo(da, db); db.yaw = yawTo(db, da);
      const nameA = `the guy from the ${A.s.name.replace(/^.* /, '')}`, nameB = `the woman from the ${B.s.name.replace(/^.* /, '')}`;
      if (!(await e.arrive(70))) return e.end('missed');
      e.started = true;
      let k = 0; e.every(3.6, () => { if (e.data.side || e.near > 35) return; e.say(k++ % 2 ? db : da, k % 2 ? 'fenderA' : 'fenderB', true); });
      await e.until(() => e.near < 9 && !P.inVehicle, 50);
      if (e.near < 9) {
        e.say(pick([da, db]), 'fenderWitness', true);
        const pickSide = (s) => { e.data.side = s; for (const m of e.markers.slice()) e.unprompt(m); };
        e.prompt({ obj: da, r: 1.8, text: `Back ${nameA}`, when: () => !e.data.side, use: () => pickSide('a') });
        e.prompt({ obj: db, r: 1.8, text: `Back ${nameB}`, when: () => !e.data.side, use: () => pickSide('b') });
        const mid = sp.at(sp.hw + 2.6, 0); e.prompt({ x: mid.x, z: mid.z, r: 1.5, text: 'Say you didn\'t see a thing', when: () => !e.data.side, use: () => pickSide('n') });
        await e.until(() => e.data.side, 30);
      }
      const s = e.data.side;
      if (s === 'a' || s === 'b') { const win = s === 'a' ? da : db, lose = s === 'a' ? db : da; e.say(win, 'fenderWin', true); await e.wait(2.5); e.say(lose, 'fenderLose', true); e.reward(40, 4, 'A grateful driver'); }
      else if (s === 'n') { e.say(da, 'fenderNeutral', true); await e.wait(2.5); e.say(db, 'fenderNeutral', true); }
      else { const u = summon(e, 'cruiser', A.x, A.z, { kind: 'cop', role: 'cop', faction: 'police', weapon: 'pistol' }, { owner: 'police', lights: true, speed: 13 }); if (u) { await e.until(() => u.here(), 40); u.drv.halt(9999); const c = u.ped; c.leaveVehicle(1); c.goTo(sp.walk.x, sp.walk.z, false, (p) => p.stand('talk', yawTo(p, da)), 1.4); await e.until(() => c.state === 'stand' || c.dead, 14); e.say(c, 'copFender', true); await e.wait(4); depart(e, u.v, [c]); } }
      da.stand('talk', yawTo(da, db)); db.stand('phone', yawTo(db, da)); await e.wait(5);
      depart(e, A, [da]); depart(e, B, [db]); e.end(s ? 'sided ' + s : 'cop');
    },
    auto(e) { const P = G.player; if (!e.started) return true; if (!e.data.side) { const m = e.markers.find((q) => q.onUse && q.when()); if (m) { G.events.goto(m.x, m.z); m.onUse(m); return true; } if (dist2(P.x, P.z, e.x, e.z) > 6) G.events.goto(e.x, e.z); } return true; } },

  // ------------------------------------------------------------------ road rage in the middle of the street, and a bookie on the pavement
  { id: 'roadrage', name: 'Road rage', w: 0.9, cd: 420,
    stage: (o) => roadSpot(o, { roadClear: 12, cls: [1, 2] }),
    async run(e) {
      const sp = e.sp, P = e.P, ln = M.LANE_OFFSETS[sp.cls], ap = sp.at(ln[ln.length - 1], -2), bp = sp.at(ln[ln.length - 1], 5.5);
      const A = e.car(pick(['brigand', 'calder', 'okami']), ap.x, ap.z, sp.yaw + 0.35, { hazard: true }), B = e.car(pick(['mesa', 'bulldog', 'vesta']), bp.x, bp.z, sp.yaw - 0.4, { hazard: true });
      const mid = sp.at(ln[ln.length - 1] + 1.2, 1.8);
      const fa = e.civ(mid.x - sp.d.x * 0.9, mid.z - sp.d.z * 0.9, { kind: 'civ', look: look('civ', { female: false, shirt: 0x3a1a6a, jacket: 0x3a1a6a, jacketStyle: 'hoodie', pants: 0x3a1a6a }), health: 220 });
      const fb = e.civ(mid.x + sp.d.x * 0.9, mid.z + sp.d.z * 0.9, { kind: 'suit', look: look('suit', { female: false }), health: 220 });
      for (const f of [fa, fb]) { f.temper = 'hothead'; f.courage = 1; f.aggression = 1; f.noFlee = false; } fa.yaw = yawTo(fa, fb); fb.yaw = yawTo(fb, fa);
      const bkp = sp.at(sp.hw + 1.6, 1.8), bookie = e.civ(bkp.x, bkp.z, { kind: 'poor', anim: 'hips' }); bookie.yaw = yawTo(bookie, mid);
      const crowd = crowdAlong(e, sp, e.n(3, 1), { along: [-4, 7], face: mid }); chatter(e, crowd, 'roadRageCrowd', 5, 30);
      if (!(await e.arrive(75))) return e.end('missed');
      e.started = true; fa.attack(fb); fb.attack(fa); e.say(fa, 'rage', true); chatter(e, [fa, fb], 'roadRage', 3.2, 35); e.say(bookie, 'bookie', true);
      let bet = null;
      e.prompt({ x: bookie.x + sp.d.x * 1.0, z: bookie.z + sp.d.z * 1.0, r: 1.2, text: 'Bet $50 on the guy in the tracksuit', when: () => !bet && P.money >= 50, use: () => { bet = fa; G.economy.spend(50); e.say(bookie, 'bookieTake', true); } });
      e.prompt({ x: bookie.x - sp.d.x * 1.0, z: bookie.z - sp.d.z * 1.0, r: 1.2, text: 'Bet $50 on the guy in the tie', when: () => !bet && P.money >= 50, use: () => { bet = fb; G.economy.spend(50); e.say(bookie, 'bookieTake', true); } });
      let scared = false;
      e.on(() => e.aimedAt(fa, 16) || e.aimedAt(fb, 16), () => { scared = true; for (const f of [fa, fb]) if (!f.dead) { f.target = null; f.flee(P.x, P.z, 8); } e.say(fa, 'roadRageScared', true); });
      e.every(1, () => { for (const [f, o] of [[fa, fb], [fb, fa]]) if (!scared && !f.dead && !o.dead && f.state !== 'attack' && f.health > 90 && o.health > 90 && !e.data.over) f.attack(o); });
      await e.until(() => scared || fa.health < 90 || fb.health < 90 || fa.dead || fb.dead || fa.target === P || fb.target === P, 60);
      e.data.over = true;
      const lose = fa.health < fb.health ? fa : fb, win = lose === fa ? fb : fa;
      if (!scared && !lose.dead) { for (const f of [fa, fb]) { f.target = null; f._dropCover(); f.showWeapon(false); f.setState('stand'); } e.hurt(lose, false); lose.injured = false; e.say(win, 'roadRageWin', true); await e.wait(2); e.say(lose, 'roadRageLose', true); }
      if (bet) { if (bet === win && !scared) { e.reward(100, 3, 'Winnings'); e.say(bookie, 'bookiePay', true); } else e.say(bookie, 'bookieWin', true); }
      await e.wait(5); depart(e, win === fa ? A : B, [win]); await e.wait(4); lose.setState('stand'); depart(e, lose === fa ? A : B, [lose]);
      e.end(scared ? 'broken up' : bet ? (bet === win ? 'won bet' : 'lost bet') : 'fought');
    },
    auto(e) { const m = e.markers.find((q) => q.onUse && q.when()); if (m) { G.events.goto(m.x, m.z); m.onUse(m); } return true; } },

  // ------------------------------------------------------------------ a car rolling away with nobody in it
  { id: 'runaway', name: 'Runaway car', w: 0.8, cd: 600,
    stage: (o) => pave(o, { parkClear: 10, cls: [1, 2] }),
    async run(e) {
      const sp = e.sp, P = e.P, po = M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, cp = behind(sp, po, 0);
      const car = e.car(pick(['calder', 'okami', 'mesa', 'packrat']), cp.x, cp.z, sp.yaw, {}); car.stolenOk = true;
      const op = sp.at(sp.hw + 2, -12 * sp.side), own = e.civ(op.x, op.z, { kind: pick(['civ', 'suit']), anim: 'phone' }); own.yaw = yawTo(own, car);
      if (!(await e.arrive(85))) return e.end('missed');
      e.started = true; await e.wait(1.5);
      car.parked = false; car.awake = true; e.track = car; let stop = false;
      e.every(0, () => { if (stop || car.removed || P.vehicle === car) return; const dt = e.dt, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw); if (car.speed < 9.5) { car.vx += fx * 2.4 * dt; car.vz += fz * 2.4 * dt; } car.steerIn = Math.sin(e.t * 0.6) * 0.22; car.awake = true; });
      e.say(own, 'runawayOwner', true); chatter(e, [own], 'runawayOwner', 4, 50);
      e.every(0.7, () => { if (!stop && !own.dead && own.state !== 'flee') own.goTo(car.x, car.z, true, null, 3); });
      await e.until(() => P.vehicle === car || (e.t > 8 && car.speed < 1) || car.dead || dist2(car.x, car.z, P.x, P.z) > 250, 70);
      stop = true; e.track = null;
      if (P.vehicle === car) { await e.until(() => dist2(own.x, own.z, car.x, car.z) < 6 || own.dead, 25); own.stand('idle', yawTo(own, car)); e.say(own, 'runawayThanks', true); e.reward(200, 15, 'Caught a runaway car'); e.end('stopped'); }
      else { own.stand('hips', yawTo(own, car)); e.say(own, 'runawayCrash', true); e.end('crashed'); }
      await e.wait(6);
    },
    auto(e) { const P = G.player, c = e.track; if (c && !c.removed && P.vehicle !== c && e.t > 3) { if (P.inVehicle) P.leaveVehicle(true); P.teleport(c.x + 2, c.z + 2); P.enterVehicle(c, true); } return true; } },

  // ------------------------------------------------------------------ a patrolman collecting a "fee" from a street vendor
  { id: 'shakedown', name: 'Shakedown', w: (c) => (c.has('bluewall') ? 1.4 : 0.9), cd: 600, when: (c) => c.has('threads'), dist: ['NARROWS', 'MIDTOWN', 'AZURE', 'IRONSIDE', 'EASTBROOK'], hours: [8, 22],
    stage: (o) => pave(o, { parkClear: 7, noSpecial: true }),
    async run(e) {
      const sp = e.sp, P = e.P, cart = sp.at(sp.hw + 2.6, 0);
      e.prop(PARTS_CART(), cart.x, cart.z, sp.faceYaw);
      const ven = e.civ(cart.x + sp.n.x * -0.9, cart.z + sp.n.z * -0.9, { kind: pick(['poor', 'civ']), anim: 'idle', look: look('civ', { apron: 0xf0ece0 }) }); ven.yaw = sp.faceYaw;
      const cop = e.cop(cart.x + sp.n.x * 1.5, cart.z + sp.n.z * 1.5, { anim: 'talk' }); cop.yaw = yawTo(cop, ven); cop.name = 'Officer Kowal';
      const cvp = behind(sp, M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, 9), cv = e.car('cruiser', cvp.x, cvp.z, sp.yaw, { owner: 'police', lights: true });
      if (!(await e.arrive(70))) return e.end('missed');
      e.started = true;
      let k = 0; const talk = e.every(3.4, () => { if (e.data.over) return; e.say(k++ % 2 ? ven : cop, k % 2 ? 'shakedownCop' : 'shakedownVendor', true); });
      e.prompt({ obj: cop, r: 14, text: 'Film it on your phone', when: () => !e.data.filming && !e.data.filmed && !e.data.over && dist2(P.x, P.z, cop.x, cop.z) > 3.2, use: async () => {
        e.data.filming = true; const ok = await e.act(5, 'phone', cop.x, cop.z, 'camera'); e.data.filming = false; if (!ok) return;
        const facing = Math.abs(((Math.atan2(P.x - cop.x, P.z - cop.z) - cop.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 1.2;
        if (dist2(P.x, P.z, cop.x, cop.z) < 9 && (facing || chance(0.35))) { e.say(cop, 'shakedownNoticed', true); G.police.setLevel(Math.max(G.police.level, 1)); cop.attack(P); e.data.noticed = true; }
        e.data.filmed = true; e.sys.flags.copVideos = (e.sys.flags.copVideos || 0) + 1; e.reward(0, 20);
        if (has('papertrail')) G.story.text('Elena', 'You just sent me a PVPD officer pocketing a vendor\'s week. With a badge number. I could kiss you. I won\'t. But I could.', 4);
        else G.hud.notify('UPLOADED', 'Forty thousand views by dinner. The comments have already found his badge number.', 'info', 7);
        e.news('shakedown_video'); } });
      e.prompt({ obj: ven, r: 2.2, text: 'Cover the vendor\'s "fee" — $100', when: () => !e.data.paid && !e.data.over && P.money >= 100, use: () => { e.data.paid = true; G.economy.spend(100); e.say(cop, 'shakedownPaid', true); e.after(2.5, () => e.say(ven, 'vendorGrateful', true)); e.reward(0, 10); P.heal(30); } });
      await e.wait(24); e.data.over = true; void talk;
      if (!e.data.noticed && !cop.dead) { e.say(cop, 'shakedownLeave', true); ven.stand('shrug', ven.yaw); await e.wait(2); cop.goTo(cv.x, cv.z, false, null, 2.5); await e.until(() => dist2(cop.x, cop.z, cv.x, cv.z) < 3.5 || cop.dead || cop.state === 'attack', 15); if (!cop.dead && cop.state !== 'attack') depart(e, cv, [cop]); e.say(ven, 'vendorAfter', true); }
      e.end(e.data.filmed ? 'filmed' : e.data.paid ? 'paid' : 'shook down');
      await e.wait(6);
    },
    auto(e) { const m = e.markers.find((q) => q.when() && /Film/.test(q.prompt)); if (m && !e.data.filmed) { const c = m.obj; G.events.goto(c.x + 6, c.z + 6); m.onUse(m); } return true; } },

  // ------------------------------------------------------------------ Meridian clearing a tenant out, her life stacked on the pavement
  { id: 'eviction', name: 'Eviction', w: (c) => (c.has('papertrail') ? 1.3 : 0.8), cd: 900, dist: ['NARROWS', 'EASTBROOK', 'MIDTOWN', 'IRONSIDE'], hours: [8, 18],
    stage: (o) => pave(o, { building: true, minH: 8, noSpecial: true, parkClear: 8 }),
    async run(e) {
      const sp = e.sp, P = e.P, n = sp.n, door = { x: sp.face.x + n.x * 0.7, z: sp.face.z + n.z * 0.7 }, pile = sp.at(sp.hw + 1.4, 5);
      const sofa = e.prop('sofa', pile.x, pile.z, sp.faceYaw + 0.3); e.prop('lamp', pile.x + sp.d.x * 1.6, pile.z + sp.d.z * 1.6); const crates = []; for (let k = 0; k < 3; k++) crates.push(e.prop('crate', pile.x + sp.d.x * (-1.6 - k * 0.7) + rand(-0.2, 0.2), pile.z + sp.d.z * (-1.6 - k * 0.7) + rand(-0.2, 0.2), rand(0, 1)));
      const vp = behind(sp, M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, 10), van = e.car('packrat', vp.x, vp.z, sp.yaw, { color: 0xe8e8ea });
      const rep = e.civ(door.x + n.x * 2.2 + sp.d.x * -1.4, door.z + n.z * 2.2 + sp.d.z * -1.4, { kind: 'suit', anim: 'talk', look: look('suit', { glasses: 'clear' }) }); rep.name = 'Meridian rep';
      const ten = e.civ(door.x + n.x * 2.2 + sp.d.x * 1.0, door.z + n.z * 2.2 + sp.d.z * 1.0, { kind: 'civ', look: look('civ', { female: true, hair: 0xa8a6a2, age: 1, jacket: 0x6a3a2a, jacketStyle: 'cardigan' }), anim: 'argue' }); rep.yaw = yawTo(rep, ten); ten.yaw = yawTo(ten, rep);
      const guards = [-1, 1].map((s) => { const p = { x: door.x + n.x * 1.0 + sp.d.x * s * 2.6, z: door.z + n.z * 1.0 + sp.d.z * s * 2.6 }; return e.civ(p.x, p.z, { kind: 'cop', look: GUARD(), anim: 'arms' }); }); for (const g of guards) g.yaw = sp.faceYaw;
      const movers = [0, 1].map((k) => e.civ(door.x + n.x * (1 + k), door.z + n.z * (1 + k), { kind: 'worker', look: look('worker', { hat: 0, hatStyle: undefined, vest: 0 }) }));
      const hecklers = crowdAlong(e, sp, e.n(3, 2), { along: [9, 14], face: rep });
      let ended = false;
      e.every(0.6, () => { if (ended) return; for (const m of movers) { if (m.dead || m.state === 'goto' || m.state === 'flee') continue; if (m._box) { m._box = null; m.idleAnim = null; e.unprop(m._bp); crates.push(e.prop('crate', pile.x + sp.d.x * (-1.6 - crates.length * 0.6) + rand(-0.3, 0.3), pile.z + sp.d.z * (-1.6 - crates.length * 0.6) + rand(-0.3, 0.3), rand(0, 1))); m.goTo(door.x, door.z, false, null, 0.9); } else { m._box = true; m._bp = e.prop('crate', m.x, m.z, 0, { follow: m, fo: { lz: 0.35, ly: 0.75 } }); m.idleAnim = 'carry'; m.goTo(pile.x + rand(-1, 1), pile.z + rand(-1, 1), false, null, 1.4); } } });
      chatter(e, [rep], 'evictRep', 6, 30); chatter(e, [ten], 'evictTenant', 5, 30); chatter(e, hecklers, 'evictNeighbor', 6, 30); chatter(e, guards, 'evictGuard', 9, 25); chatter(e, movers, 'evictMover', 11, 25);
      if (!(await e.arrive(80))) return e.end('missed');
      e.started = true;
      e.prompt({ obj: rep, r: 2.6, text: 'Run the Meridian men off', when: () => !ended, use: async () => {
        ended = true; e.data.stopped = true; await e.talk([['VINCENT', 'vinEvict'], [rep, 'evictRepFold']], { name: 'MERIDIAN REP' });
        for (const p of [rep, ...guards, ...movers]) { if (p.dead) continue; if (p._bp) e.unprop(p._bp); p.idleAnim = null; p.goTo(van.x, van.z, true, null, 3); }
        await e.until(() => [rep, ...guards].every((p) => p.dead || dist2(p.x, p.z, van.x, van.z) < 4), 12); depart(e, van, [rep, ...guards, ...movers].filter((p) => !p.dead).slice(0, 4));
        e.say(ten, 'evictSaved', true); e.reward(0, 25); e.sys.flags.evictionsStopped = (e.sys.flags.evictionsStopped || 0) + 1; e.news('evict_stopped'); } });
      e.prompt({ x: pile.x, z: pile.z, r: 2.4, text: 'Help carry her things back in', when: () => !e.data.carried, use: async () => { e.data.carried = true; if (await e.act(6, 'carry')) { for (const c of crates.splice(0, 3)) e.unprop(c); e.say(ten, 'evictThanks', true); e.reward(0, 12); } } });
      await e.until(() => ended, 140);
      if (!ended) { ended = true; for (const m of movers) if (m._bp) e.unprop(m._bp); ten.x = pile.x - n.x * 0.1; ten.z = pile.z - n.z * 0.1; ten.setState('scripted'); ten.idleAnim = 'sit'; ten.yaw = sp.faceYaw + 0.3; e.say(ten, 'evictLost', true); depart(e, van, [rep, ...guards].filter((p) => !p.dead)); e.news('evicted'); }
      await e.wait(14); void sofa;
      e.end(e.data.stopped ? 'stopped' : 'evicted');
    },
    auto(e) { const m = e.markers.find((q) => q.when() && /Meridian/.test(q.prompt)); if (m) { G.events.goto(m.x + 1, m.z + 1); m.onUse(m); } return true; } },
];
const PARTS_CART = () => [...PARTS.table(0xe8e0c8), ['cyl', 0, 0.75, 0, 0.04, 1.6, 0.04, 0xd8d8d8], ['cone', 0, 2.2, 0, 2.0, 0.5, 2.0, pick([0xd03a2a, 0x2a7ad0, 0xe8b818])]];
void clamp; void band2; void chance;
