// World events, part 1: crime in progress. Heists, chases, shoot-outs and hold-ups that play out with or without you.
import { G } from '../g.js';
import * as M from '../world/map.js';
import { Driver } from '../entities/traffic.js';
import { rand, randInt, pick, chance, dist2, clamp } from '../util.js';
import { look, pave, roadSpot, band2, roadAhead, sideOf, lanePoint, laneRoute, farPoint, gawkers, crowdAlong, chatter, pursuer, getaway, depart, board, stoppedNear, nearestPoi, unseen, heading } from './eventkit.js';

export const GUARD = () => look('cop', { shirt: 0x4a4e56, pants: 0x1c1e24, hat: 0x1c1e24, hatStyle: 'cap', vest: 0x2e343e, female: false, badge: true });
export const PRISONER = () => look('poor', { shirt: 0xe0701c, pants: 0xe0701c, jacket: 0, jacketStyle: undefined, top: 'shirt', tucked: true, sleeves: false, hat: 0, hood: false, female: false, pack: 0, beard: pick(['stubble', 0, 'full']) });
const behind = (sp, off, back) => sp.at(off, -back * sp.side);
const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
// guards, prisoners' escorts: armed, on the side of the law, but not police officers
function guard(e, x, z, weapon = 'pistol', o = {}) { const p = G.peds.spawnEnemy(x, z, 'police', weapon, { kind: 'cop', look: GUARD(), hostile: false, guard: false, health: 140, accuracy: 0.42, ...o }); p.blip = false; return e._tag(p); }
// cash on the ground that counts as stealing when you take it
function loot(e, x, z, n, lo, hi, crime = 'robbery', label = null) {
  const out = [];
  for (let k = 0; k < n; k++) out.push(G.pickups.drop('cash', x + rand(-1.4, 1.4), z + rand(-1.4, 1.4), randInt(lo, hi), null, { onTake: () => { e.engaged = true; e.data.took = (e.data.took || 0) + 1; if (!e.data.crimed && crime) { e.data.crimed = true; e.crime(crime); } if (label && !e.data.lootSaid) { e.data.lootSaid = true; e.toast(label, '', '#ffd23d'); } } }));
  return out;
}
const unloot = (list) => { for (const p of list) if (p) G.pickups.remove(p); };
const anyPlayerKill = (list) => list.some((p) => p._killedByPlayer || p._hitByPlayer);

export const CRIME = [
  // ------------------------------------------------------------------ an armoured truck hit in broad daylight
  { id: 'heist', name: 'Armoured truck hit', big: true, w: 1, cd: 720, dist: ['CROWN', 'MIDTOWN', 'EASTBROOK', 'IRONSIDE', 'NARROWS'], hours: [8, 19],
    stage: (o) => pave(o, { parkClear: 14, noSpecial: true }),
    async run(e) {
      const sp = e.sp, po = M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, at = (off, b) => behind(sp, off, b);
      const tp = at(po, 0), T = e.car('atlas', tp.x, tp.z, sp.yaw, { color: 0x2c3a30, health: 2600, maxHealth: 2600, hazard: true });
      const vp = at(po, 12.5), V = e.car('packrat', vp.x, vp.z, sp.yaw, { color: 0x1a1b1e });
      const g1p = at(sp.hw + 1.3, -2.6), g2p = at(po - 2.3, -3.6);
      const guards = [guard(e, g1p.x, g1p.z, 'shotgun'), guard(e, g2p.x, g2p.z, 'pistol')];
      const crew = [[po - 2.4, 9.5, 'rifle'], [sp.hw + 1.4, 9, 'smg'], [po + 0.2, 7.6, 'smg']].map(([o, b, w]) => { const p = at(o, b); return e.justified(e.crook(p.x, p.z, 'crew', w, { kind: 'poor', mask: true, health: 110, accuracy: 0.36 })); });
      for (const g of guards) g.yaw = yawTo(g, crew[0]); for (const r of crew) r.yaw = yawTo(r, T);
      if (!(await e.arrive(95))) return e.end('missed');
      e.started = true; e.help('An <b>armoured truck</b> is being hit. Help the guards — or help yourself.', 5);
      crew.forEach((r, k) => r.attack(guards[k % 2])); guards.forEach((g, k) => g.attack(crew[k]));
      e.say(crew[0], 'heistShout', true); chatter(e, crew, 'heistShout', 4.5); chatter(e, guards, 'heistGuard', 6);
      await e.until(() => guards.every((g) => g.dead) || e.alive(crew).length === 0, 26);
      const rear = at(po, 4.6); let cash = [];
      if (e.alive(crew).length) {
        // doors open, bags out, into the van
        cash = loot(e, rear.x, rear.z, 4, 500, 1200, 'robbery', 'ARMOURED CAR CASH');
        if (G.particles) G.particles.burst('cash', rear.x, 1.4, rear.z, 12, 3);
        const live = e.alive(crew); for (const r of live) { r.target = null; r._dropCover(); r.goTo(rear.x + rand(-1, 1), rear.z + rand(-1, 1), true, (p) => { p.idleAnim = 'carry'; p.stand('carry'); }, 1.2); }
        e.say(live[0], 'heistLoot', true);
        await e.until(() => e.alive(crew).every((r) => r.state !== 'goto') || e.alive(crew).length === 0, 10);
        await e.wait(2.5);
        if (e.alive(crew).length) {
          unloot(cash.filter((c) => G.pickups.list.includes(c)).slice(0, e.data.took ? 1 : 3));
          const live2 = e.alive(crew); for (const r of live2) { r.target = null; r._dropCover(); r.showWeapon(false); r.goTo(V.x, V.z, true, null, 3); }
          await e.until(() => e.alive(crew).every((r) => dist2(r.x, r.z, V.x, V.z) < 4 || r.state === 'attack') || e.alive(crew).length === 0, 9);
          const runners = e.alive(crew).filter((r) => r.state !== 'attack');
          if (runners.length && !V.dead) {
            const drv = depart(e, V, runners); if (drv) { getaway(V, drv, 700, 32); e.track = V; e.say(runners[0], 'heistGo', true); pursuer(e, V, { crew: true }); }
            await e.until(() => V.dead || V.removed || dist2(V.x, V.z, e.P.x, e.P.z) > 260 || (V.health < V.maxHealth * 0.35), 70);
            if (V.health < V.maxHealth * 0.35 && !V.dead) { for (const r of e.alive(crew)) { if (r.vehicle) r.leaveVehicle(); r.attack(e.P); } }
          }
        }
      }
      e.track = null;
      const stopped = e.alive(crew).length === 0;
      if (stopped && anyPlayerKill(crew)) { e.say(guards.find((g) => !g.dead) || crew[0], 'heistThanks', true); e.reward(1500, 25, 'Valcor Secure reward'); e.news('heist_stopped'); e.end('stopped'); }
      else if (e.data.took) { e.news('heist_robbed'); e.end('robbed'); }
      else { e.news(stopped ? 'heist_stopped' : 'heist_escaped'); e.end(stopped ? 'stopped' : 'escaped'); }
      const bodies = [...guards, ...crew].filter((p) => p.dead && dist2(p.x, p.z, e.x, e.z) < 40);
      e.svc.scene(e.x, e.z, 11, { bodies }); if (bodies.length) e.svc.call('medic', e.x, e.z, { bodies });
      for (const b of bodies) b._svcScene = true;
      const gl = guards.filter((g) => !g.dead); if (gl.length && !T.dead) setTimeout(() => { if (!T.removed && !T.dead) depart(e, T, gl); }, 9000);
    } },

  // ------------------------------------------------------------------ a police chase tears past; the suspect throws a bag out of the window
  { id: 'chase', name: 'Police chase', big: true, w: (c) => (c.car ? 1.4 : 0.8), cd: 420,
    stage: (o) => { const s = roadAhead(band2(o, { min: 120, max: 200, dot: 0.55 }))[0]; return s ? sideOf(s, -1) : null; },
    async run(e) {
      const sp = e.sp, P = e.P, h = heading(), lp = sp.lane;
      const s = e.drive(pick(['tempest', 'brigand', 'calder', 'okami', 'mesa']), lp.x, lp.z, sp.yaw, { kind: 'poor', role: 'civ' }, { health: 1100 });
      const S = s.v; S.maxHealth = S.health; e.track = S;
      const far = farPoint(P.x - Math.sin(h) * 320, P.z - Math.cos(h) * 320, 80) || farPoint(S.x, S.z, 500);
      const pts = laneRoute(S.x, S.z, far.x, far.z, 2.4); if (!pts) return e.end('noroute'); pts.shift(); s.drv.setRoute(pts, 30); s.drv.ignoreTraffic = true;
      const cops = [];
      for (let k = 0; k < (e.lq ? 2 : 1); k++) {
        const b2 = behind(sp, M.LANE_OFFSETS[sp.cls][0], 24 + k * 14), cv = e.car('cruiser', b2.x, b2.z, sp.yaw, { owner: 'police', siren: true, lights: true, parked: false });
        const c = e.cop(cv.x, cv.z); c.enterVehicle(cv, 0); const d = new Driver(cv, 'pursuit'); G.traffic.drivers.push(d); d.pursue(S); cops.push({ v: cv, c, d });
      }
      e.started = true;
      let followT = 0, dropped = null, bag = null;
      e.every(0.5, () => { if (P.inVehicle && dist2(P.x, P.z, S.x, S.z) < 40 && P.vehicle.speed > 10) { followT += 0.5; if (followT >= 12 && !e.data.joined) { e.data.joined = true; e.engaged = true; e.talk([['DISPATCH', 'dispatchCivilian']]).catch(() => {}); } } });
      e.every(7, () => { const c = cops[0]; if (c && !c.c.dead && dist2(c.v.x, c.v.z, P.x, P.z) < 60) e.say(c.c, 'chaseMega', true); });
      // the bag: tossed out as the car passes you
      e.on(() => !dropped && !S.dead && (dist2(S.x, S.z, P.x, P.z) < 45 || e.t > 22), () => {
        dropped = { x: S.x + Math.cos(S.yaw) * 2.4, z: S.z - Math.sin(S.yaw) * 2.4 };
        bag = e.prop('bag', dropped.x, dropped.z, rand(0, 6));
        e.data.bagMk = e.prompt({ x: dropped.x, z: dropped.z, r: 2.2, text: 'Pick up the duffel bag', car: true, use: () => { e.unprop(bag); e.unprompt(e.data.bagMk); const cash = randInt(2200, 4500); G.economy.earn(cash, 'Dumped evidence'); e.data.bag = true; if (cops.some((q) => !q.c.dead && dist2(q.v.x, q.v.z, P.x, P.z) < 70)) { G.police.setLevel(Math.max(1, G.police.level)); e.help('The cops saw you take the bag.', 3); } } });
        e.help('The suspect <b>threw a bag</b> out of the window.', 4);
      });
      // rammed, wrecked or boxed in: out and running
      await e.until(() => S.dead || S.removed || S.health < S.maxHealth * 0.45 || (e.t > 12 && S.speed < 1.5 && cops.some((q) => dist2(q.v.x, q.v.z, S.x, S.z) < 14)) || (dist2(S.x, S.z, P.x, P.z) > 300 && e.t > 15), 110);
      e.track = null;
      if (!S.removed && dist2(S.x, S.z, P.x, P.z) < 300) {
        const rammed = S.lastHitBy === 'player' || e.data.joined, d = s.ped;
        s.drv.halt(9999);
        if (d && !d.dead && d.vehicle) { d.leaveVehicle(1); if (chance(0.5)) { d.setState('stand'); d.idleAnim = 'handsup'; e.say(d, 'suspectGiveUp', true); } else { d.flee(P.x, P.z, 20); e.say(d, 'suspectRun', true); } }
        for (const q of cops) { if (q.c.dead) continue; q.d.halt(9999); if (q.c.vehicle) q.c.leaveVehicle(1); if (d && !d.dead) q.c.goTo(d.x + rand(-1, 1), d.z + rand(-1, 1), true, (p) => p.stand('aim', yawTo(p, d)), 1.5); }
        await e.wait(6);
        if (rammed && d && !d.dead) { const c = cops.find((q) => !q.c.dead); if (c) e.say(c.c, 'chaseThanks', true); e.reward(400, 15, 'PVPD: civilian assist'); e.end(e.data.bag ? 'bag' : 'caught'); }
        else e.end(e.data.bag ? 'bag' : d && !d.dead && d.idleAnim === 'handsup' ? 'caught' : 'crashed');
        e.news('chase_caught');
        await e.wait(8);
        for (const q of cops) depart(e, q.v, [q.c]);
      } else e.end(e.data.bag ? 'bag' : 'escaped');
    },
    auto(e) { const P = G.player, S = e.track; if (e.data.bagMk && e.data.bagMk.when()) return false; if (S && !S.removed && e.t > 3) { G.events.goto(S.x + 9, S.z + 9, true); S.damage(S.maxHealth * 0.3, 'player'); S.lastHitBy = 'player'; } void P; } },

  // ------------------------------------------------------------------ a drive-by on a corner, then the police and the corner boys shoot it out
  { id: 'driveby', name: 'Drive-by', big: true, w: 1, cd: 600, dist: ['NARROWS', 'IRONSIDE', 'MIDTOWN', 'DOCKS', 'EASTBROOK'],
    stage: (o) => pave(o, { noSpecial: true }),
    async run(e) {
      const sp = e.sp, w = sp.walk, boys = [];
      for (let k = 0; k < 3; k++) { const p = sp.at(sp.hw + 1.8 + rand(-0.6, 0.8), (k - 1) * 1.8); const b = e.crook(p.x, p.z, 'corner', pick(['pistol', 'pistol', 'smg']), { kind: 'poor', anim: pick(['lean', 'smoke', 'talk', 'arms']), health: 90, accuracy: 0.32 }); b.yaw = rand(0, 6.28); b.showWeapon(false); boys.push(b); }
      const by = sp.at(sp.hw + 2.6, 7); const civ = e.civ(by.x, by.z, { anim: 'phone', yaw: yawTo(by, w) });
      chatter(e, boys, 'cornerTalk', 6, 30);
      if (!(await e.arrive(85))) return e.end('missed');
      e.started = true; await e.wait(rand(2, 5));
      // the car comes up the kerb lane behind them
      const ln = M.LANE_OFFSETS[sp.cls], lp = sp.at(ln[ln.length - 1], -70 * sp.side), c = e.drive(pick(['okami', 'calder', 'brigand', 'mesa']), lp.x, lp.z, sp.yaw, { kind: 'hale', role: 'gang', faction: 'hale' }, { color: 0x101014 });
      const shooters = [c.ped, e.ride(c.v, { kind: 'hale', role: 'gang', faction: 'hale', weapon: 'smg' }, 1)]; for (const g of shooters) g.criminal = true;
      const past = sp.at(ln[ln.length - 1], 140 * sp.side), pts = laneRoute(c.v.x, c.v.z, past.x, past.z, 0) || [past]; c.drv.setRoute([{ x: w.x - sp.n.x * 3.4, z: w.z - sp.n.z * 3.4 }, past], 13); c.drv.ignoreTraffic = true; void pts;
      await e.until(() => dist2(c.v.x, c.v.z, w.x, w.z) < 16 || c.v.dead, 16);
      e.say(boys[0], 'cornerSpot', true);
      c.drv.maxSpeed = 4; let shots = 0; const targets = [...boys, civ];
      e.say(shooters[1], 'drivebyShout', true);
      await e.until(() => { if (c.v.dead) return true; if (chance(0.55)) { const tgt = pick(targets.filter((p) => !p.dead)) || boys[0]; for (const g of shooters) if (!g.dead) { g.x = c.v.x; g.z = c.v.z; g.y = c.v.y + 0.5; G.combat.npcShoot(g, tgt, 'smg', 0.22); } shots++; } return shots > 24; }, 6);
      if (!civ.dead) { e.hurt(civ); e.svc.injured(civ); }
      if (!boys.some((b) => b.dead)) boys[0].damage(200, shooters[0], 'bullet');
      c.drv.maxSpeed = 34; getaway(c.v, c.drv, 600, 34); e.track = null;
      for (const b of e.alive(boys)) { b.showWeapon(true); b.attack(shooters[1]); }
      e.say(e.alive(boys)[0], 'cornerReturn', true);
      await e.wait(6);
      // the police roll up; the corner does not go quietly
      const pol = [];
      for (let k = 0; k < 2; k++) { const u = pursuer(e, { x: w.x, z: w.z, y: 0, vx: 0, vz: 0, speed: 0 }, { crew: true, min: 90, max: 200 }); if (u) pol.push(u); }
      await e.until(() => pol.every((u) => u.v.dead || dist2(u.v.x, u.v.z, w.x, w.z) < 22 || u.v.speed < 0.5 && e.t > 30) || e.alive(boys).length === 0, 30);
      const cops = [];
      for (const u of pol) { u.drv.halt(9999); for (const p of [u.v.driver, ...u.v.passengers]) if (p && p !== 'player' && !p.dead) { p.leaveVehicle(); cops.push(p); } }
      if (cops.length) e.say(cops[0], 'copGangArrive', true);
      const live = e.alive(boys); for (const b of live) { e.justified(b); b.hostile = false; b.attack(pick(cops) || e.P); } for (const c2 of cops) if (live.length) c2.attack(pick(live));
      chatter(e, cops, 'copGangFight', 5); chatter(e, live, 'cornerVsCops', 5);
      await e.until(() => e.alive(boys).length === 0 || cops.every((c2) => c2.dead), 70);
      const helped = anyPlayerKill(boys); if (helped && cops.some((c2) => !c2.dead)) { e.say(cops.find((c2) => !c2.dead), 'copGangThanks', true); e.reward(0, 18); }
      const bodies = [...boys, ...cops].filter((p) => p.dead); for (const b of bodies) b._svcScene = true;
      e.svc.scene(w.x, w.z, 12, { bodies }); e.svc.call('medic', w.x, w.z, { bodies, hurt: civ.dead ? [] : [civ] }, 4);
      e.news('driveby'); e.end(helped ? 'helped' : e.alive(boys).length ? 'gangwon' : 'copswon');
      await e.wait(10); for (const u of pol) depart(e, u.v, cops.filter((c2) => !c2.dead && dist2(c2.x, c2.z, u.v.x, u.v.z) < 40).slice(0, 2));
    } },

  // ------------------------------------------------------------------ a bank job gone sideways: a hostage on the steps, a tactical team on the way
  { id: 'bank', name: 'Hostage standoff', big: true, w: 0.9, cd: 900, when: (c) => c.has('oldfriends'), dist: ['CROWN', 'MIDTOWN', 'EASTBROOK', 'AZURE'], hours: [9, 18],
    stage: (o) => pave(o, { building: true, minH: 10, noSpecial: true, parkClear: 9 }),
    async run(e) {
      const sp = e.sp, n = sp.n, door = { x: sp.face.x + n.x * 0.8, z: sp.face.z + n.z * 0.8 };
      const host = e.civ(door.x + n.x * 1.4, door.z + n.z * 1.4, { kind: 'civ', look: look('civ', { female: true }), anim: 'handsup', yaw: sp.faceYaw });
      const rob = e.justified(e.crook(door.x + n.x * 0.5, door.z + n.z * 0.5, 'crew', 'smg', { kind: 'poor', mask: true, health: 120, yaw: sp.faceYaw, anim: 'aim', cash: 0 }));
      rob.stand('aim', sp.faceYaw); rob.showWeapon(true); rob.faceTarget = null; rob.noFlee = true;
      const inside = [0, 1].map((k) => { const p = { x: sp.face.x - n.x * 1.5 + sp.d.x * (k ? 2 : -2), z: sp.face.z - n.z * 1.5 + sp.d.z * (k ? 2 : -2) }; const r = e.justified(e.crook(p.x, p.z, 'crew', pick(['rifle', 'smg']), { kind: 'poor', mask: true, health: 110, cash: 0 })); r.hidden = true; r.ch.visible = false; r.invincible = true; return r; });
      const cars = [], cops = [];
      for (const s of [-1, 1]) {
        const cp = sp.at(sp.hw * 0.35, s * 7), cv = e.car('cruiser', cp.x, cp.z, sp.yaw + Math.PI / 2 * s + rand(-0.3, 0.3), { owner: 'police', siren: false, lights: true }); cars.push(cv);
        const cop = e.cop(cp.x - n.x * 2.2, cp.z - n.z * 2.2, { weapon: s > 0 ? 'shotgun' : 'pistol' }); cop.stand('aim', yawTo(cop, rob)); cop.showWeapon(true); cops.push(cop);
      }
      const neg = e.cop(sp.road.x + sp.d.x * 2, sp.road.z + sp.d.z * 2, { anim: 'phone' }); neg.yaw = yawTo(neg, rob); cops.push(neg);
      // tape across the pavement both sides, the curious behind it
      const t1 = [sp.at(sp.hw - 0.5, -11), sp.at(sp.hw + 4.2, -11)], t2 = [sp.at(sp.hw - 0.5, 11), sp.at(sp.hw + 4.2, 11)];
      e.props.push(e.fx.tape(t1), e.fx.tape(t2));
      const crowd = [...crowdAlong(e, sp, e.n(4, 2), { along: [-17, -12.5], face: door }), ...crowdAlong(e, sp, e.n(4, 2), { along: [12.5, 17], face: door })];
      chatter(e, crowd, 'standoffCrowd', 6, 35);
      if (!(await e.arrive(100))) return e.end('missed');
      e.started = true; for (const cv of cars) cv.siren = true; e.after(9, () => { for (const cv of cars) cv.siren = false; });
      let resolved = false; const loose = () => { if (rob.dead) return; };
      e.on(() => rob.dead, () => { resolved = true; host.idleAnim = null; host.flee(rob.x, rob.z, 8); e.say(host, 'hostageFree', true); if (rob._killedByPlayer) { e.data.sniped = true; e.say(neg, 'negotiatorShot', true); } });
      e.on(() => host.dead, () => { resolved = true; });
      // talk it down
      const script = [[neg, 'negotiate'], [rob, 'standoffRobber'], [host, 'hostage'], [neg, 'negotiate'], [rob, 'standoffRobber'], [neg, 'negotiate'], [host, 'hostage'], [rob, 'standoffRobber']];
      for (const [p, cat] of script) { if (resolved) break; e.say(p, cat, true); await e.wait(rand(4, 5.5)); }
      // the tactical team
      let swat = [];
      if (!resolved) {
        const bp = sp.at(sp.hw * 0.4, -22 * sp.side), van = e.car('bastion', bp.x, bp.z, sp.yaw, { owner: 'police', siren: true, lights: true, parked: true }); cars.push(van);
        swat = [0, 1, 2, 3].map((k) => { const p = sp.at(sp.hw + 1 + (k % 2), -14 * sp.side + k * 0.9); const s = e.cop(p.x, p.z, { kind: 'swat', weapon: 'rifle', health: 170, armor: 60 }); s.showWeapon(true); return s; });
        e.say(neg, 'swatArrive', true);
        const stack = [sp.at(sp.hw + 3.2, -3.2), sp.at(sp.hw + 3.6, -4.2), sp.at(sp.hw + 3.2, 3.2), sp.at(sp.hw + 3.6, 4.2)];
        swat.forEach((s, k) => s.goTo(stack[k].x, stack[k].z, true, (p) => p.stand('aim', yawTo(p, rob)), 0.8));
        await e.wait(9);
      }
      if (!resolved) {
        if (chance(0.4)) { // he gives up
          e.say(rob, 'robberSurrender', true); rob.weapon = 'fists'; rob.showWeapon(false); rob.idleAnim = 'handsup'; host.idleAnim = null; host.flee(rob.x, rob.z, 7); e.say(host, 'hostageFree', true);
          for (const s of swat) s.goTo(rob.x + rand(-1.4, 1.4), rob.z + n.z * 1.2 + rand(-1, 1), false, (p) => p.stand('aim', yawTo(p, rob)), 1.2);
          e.data.surrender = true;
        } else { // breach
          if (G.particles) { G.particles.flash(door.x, 2, door.z, 900, 0.25, 0xffffff, 40); G.particles.burst('puff', door.x, 1.2, door.z, 14, 4); }
          if (G.audio) G.audio.playAt('glass', door.x, 1.5, door.z, 1);
          host.idleAnim = null; host.flee(rob.x, rob.z, 9); e.say(host, 'hostageFree', true);
          for (const r of inside) { r.hidden = false; r.ch.visible = true; r.invincible = false; r.x = door.x + n.x * 0.6 + rand(-2, 2); r.z = door.z + n.z * 0.6 + rand(-2, 2); r.attack(pick(swat) || cops[0]); }
          rob.attack(pick(swat) || cops[0]); for (const s of [...swat, ...cops]) s.attack(rob);
          e.say(rob, 'standoffBreach', true);
          await e.until(() => e.alive([rob, ...inside]).length === 0, 40);
        }
      }
      for (const r of inside) if (r.hidden) { r.invincible = false; G.peds.remove(r); }
      // the bag of the bank's money, if it is lying in the street
      const dead = [rob, ...inside].filter((r) => r.dead && !r.removed);
      if (dead.length) { const r = dead[0]; const cash = loot(e, r.x + n.x, r.z + n.z, 3, 700, 1400, 'robbery', 'THE BANK\'S MONEY'); void cash; }
      await e.wait(6);
      if (e.data.sniped) { e.reward(2000, 30, 'First Calloway Trust reward'); e.news('bank_sniped'); e.end('sniped'); }
      else { e.news(e.data.surrender ? 'bank_surrender' : 'bank_breach'); e.end(e.data.took ? 'looted' : e.data.surrender ? 'surrender' : 'breach'); }
      const bodies = dead; for (const b of bodies) b._svcScene = true; if (bodies.length) e.svc.call('medic', door.x, door.z, { bodies }, 6);
      await e.wait(12);
      const lc = cops.filter((c) => !c.dead); depart(e, cars[0], lc.slice(0, 2)); depart(e, cars[1], lc.slice(2, 3));
      void loose;
    },
    auto(e) { const r = e.villains.find((p) => !p.dead && !p.hidden); if (r && e.t > 6) { if (dist2(G.player.x, G.player.z, r.x, r.z) > 40) G.events.goto(r.x + e.sp.n.x * 25, r.z + e.sp.n.z * 25); r.damage(500, G.player, 'bullet'); } return true; } },

  // ------------------------------------------------------------------ a shop being robbed as you walk up
  { id: 'shoprob', name: 'Shop robbery', big: false, w: 1.2, cd: 300, hours: [7, 24],
    stage(o) {
      if (!G.shops) return null; const P = G.player, h = heading(), cx = o.near ? P.x : P.x + Math.sin(h) * 120, cz = o.near ? P.z : P.z + Math.cos(h) * 120;
      const L = G.shops.nearby(cx, cz, o.near ? 90 : 120).filter((s) => s.kind !== 'gunshop' && !s.poi && G.shops.isOpen(s)).map((s) => ({ s, d: dist2(s.x, s.z, P.x, P.z) })).filter((q) => q.d > (o.near ? 25 : 60) && q.d < (o.near ? 95 : 210) && !G.events.crowded(q.s.x, q.s.z, 60) && (o.near || unseen(q.s.x, q.s.z)));
      if (!L.length) return null; const q = pick(L), f = G.shops.front(q.s); return { x: f.x, z: f.z, shop: q.s, front: f, walk: f };
    },
    async run(e) {
      const sh = e.sp.shop, f = e.sp.front, dx = sh.dirX, dz = sh.dirZ, P = e.P;
      const clerk = e.civ(sh.x + dx * 0.4, sh.z + dz * 0.4, { kind: 'civ', anim: 'handsup', yaw: Math.atan2(dx, dz) });
      const rob = e.crook(f.x + dx * 2.2, f.z + dz * 2.2, 'crew', 'pistol', { kind: 'poor', mask: true, health: 80, cash: 0 }); rob.stand('aim', Math.atan2(-dx, -dz)); rob.showWeapon(true); e.justified(rob);
      const pk = G.shops.park(sh), gv = e.drive('calder', pk.x, pk.z, pk.yaw, { kind: 'poor', role: 'gang', faction: 'crew' }, { parked: true }); gv.v.hazard = true; gv.drv.halt(9999);
      if (!(await e.arrive(70))) return e.end('missed');
      e.started = true; e.say(rob, 'robShop', true); await e.wait(2); e.say(clerk, 'clerkBeg', true);
      let bag = null, carried = false, kept = false, returned = false, stopped = false;
      const dropBag = (x, z) => {
        if (bag) return; bag = e.prop('bag', x, z, rand(0, 6));
        e.data.take = e.prompt({ x, z, r: 2, text: 'Pick up the money bag', use: () => { e.unprop(bag); e.unprompt(e.data.take); carried = true; e.data.carry = e.prop('bag', P.x, P.z, 0, { follow: P, fo: { lx: -0.32, ly: 0.45, lz: 0.1 } });
          e.data.give = e.prompt({ obj: clerk, r: 2.4, text: 'Give the money back', use: () => { returned = true; e.unprop(e.data.carry); e.unprompt(e.data.give); } }); } });
      };
      // aim at him and he drops it
      e.on(() => e.aimedAt(rob, 14) && !rob.dead && !stopped, () => { stopped = true; e.say(rob, 'robbedRobber', true); rob.weapon = 'fists'; rob.showWeapon(false); dropBag(rob.x, rob.z); rob.flee(P.x, P.z, 14); e.data.robbedRobber = true; });
      e.on(() => rob.dead && !stopped, () => { stopped = true; dropBag(rob.x, rob.z); });
      await e.wait(6);
      if (!stopped) { // out with the bag
        rob.idleAnim = 'carry'; const b2 = e.prop('bag', rob.x, rob.z, 0, { follow: rob, fo: { lx: -0.3, ly: 0.45, lz: 0.15 } }); e.data.robBag = b2;
        rob.goTo(gv.v.x, gv.v.z, true, null, 2.4); e.say(clerk, 'clerkYell', true); clerk.idleAnim = 'point';
        await e.until(() => rob.dead || stopped || dist2(rob.x, rob.z, gv.v.x, gv.v.z) < 3, 10);
        if (rob.dead || stopped) { e.unprop(b2); if (!bag) dropBag(rob.x, rob.z); }
        else { e.unprop(b2); rob.enterVehicle(gv.v, 1); gv.drv.haltT = 0; getaway(gv.v, gv.drv, 500, 26); e.track = gv.v;
          await e.until(() => gv.v.dead || gv.v.health < gv.v.maxHealth * 0.4 || dist2(gv.v.x, gv.v.z, P.x, P.z) > 220, 40);
          if (!gv.v.removed && dist2(gv.v.x, gv.v.z, P.x, P.z) < 220) { stopped = true; gv.drv.halt(9999); for (const p of [gv.ped, rob]) if (!p.dead && p.vehicle) { p.leaveVehicle(); p.flee(P.x, P.z, 14); } dropBag(gv.v.x + 2, gv.v.z + 2); }
          e.track = null; }
      }
      if (bag) { await e.until(() => returned || (carried && dist2(P.x, P.z, sh.x, sh.z) > 55), 70); kept = carried && !returned; }
      if (returned) { e.say(clerk, 'clerkThanksHero', true); e.reward(250, 18, 'Store reward'); e.end('returned'); }
      else if (kept) { e.unprop(e.data.carry); const c = randInt(500, 1400); G.economy.earn(c, 'Kept the take'); if (dist2(clerk.x, clerk.z, P.x, P.z) < 35 || chance(0.5)) e.crime('theft'); e.end('kept'); }
      else e.end(stopped ? 'stopped' : 'escaped');
      // the shop shuts for the investigation unless the money came back; a patrol pulls up either way
      if (!returned) { const st = G.shops.st(sh), now = G.sky.dayCount * 24 + G.sky.hour; st.closedUntil = Math.max(st.closedUntil, now + 12); st.regEmpty = now + 8; }
      G.police.respondTo(f.x, f.z, 9, 0, { park: G.shops.park(sh) });
      clerk.idleAnim = 'phone';
      e.news(returned ? 'shop_returned' : 'shop_robbed');
    },
    auto(e) { const r = e.villains[0]; if (e.data.give && e.data.give.when()) return false; if (e.data.take && e.data.take.when()) return false; if (r && !r.dead && e.t > 3) { G.events.goto(r.x + 5, r.z + 5); r.damage(300, G.player, 'bullet'); } return true; } },

  // ------------------------------------------------------------------ a traffic stop on a car full of gang members goes bad
  { id: 'gangstop', name: 'Traffic stop', big: true, w: 0.9, cd: 600, dist: ['NARROWS', 'IRONSIDE', 'MIDTOWN', 'DOCKS', 'EASTBROOK', 'AZURE'],
    stage: (o) => pave(o, { parkClear: 13, noSpecial: true }),
    async run(e) {
      const sp = e.sp, po = M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, gp = behind(sp, po, 0), cp = behind(sp, po, 7.5);
      const car = e.car('okami', gp.x, gp.z, sp.yaw, { color: pick([0x101014, 0x5a1a1a, 0x1a2848]) });
      const fac = chance(0.5) ? 'hale' : 'kozak', gang = [0, 1, 2].map((k) => { const p = e.justified(e.crook(car.x, car.z, fac, pick(['pistol', 'smg', 'shotgun']), { kind: fac, health: 100, accuracy: 0.34 })); p.enterVehicle(car, k); return p; });
      const cv = e.car('cruiser', cp.x, cp.z, sp.yaw, { owner: 'police', siren: true, lights: true });
      const win = behind(sp, po + 1.8, 0.6), cop = e.cop(win.x, win.z, { anim: 'talk' }); cop.yaw = yawTo(cop, car);
      const p2 = behind(sp, po - 1.3, 6.2), cop2 = e.cop(p2.x, p2.z, { anim: 'idle' }); cop2.yaw = yawTo(cop2, car);
      if (!(await e.arrive(85))) return e.end('missed');
      e.started = true; e.after(6, () => { cv.siren = false; });
      e.say(cop, 'copStopGang', true); await e.wait(4); e.say(gang[0], 'gangStopBack', true); await e.wait(rand(3, 5));
      // doors open, guns out
      for (const g of gang) { if (g.vehicle) g.leaveVehicle(chance(0.5) ? 1 : -1); g.attack(chance(0.6) ? cop : cop2); }
      cop.attack(gang[0]); cop2.attack(gang[1]); e.say(cop2, 'copShotsStop', true);
      chatter(e, gang, 'gangVsCops', 4.5); chatter(e, [cop, cop2], 'copGangFight', 5);
      e.after(16, () => { const u = pursuer(e, { x: car.x, z: car.z, y: 0, vx: 0, vz: 0, speed: 0 }, { crew: true, min: 80, max: 200 }); if (u) e.data.backup = u; });
      e.on(() => e.data.backup && (dist2(e.data.backup.v.x, e.data.backup.v.z, car.x, car.z) < 24 || e.data.backup.v.speed < 0.4 && e.t > 30), () => { const u = e.data.backup; u.drv.halt(9999); for (const p of [u.v.driver, ...u.v.passengers]) if (p && p !== 'player' && !p.dead) { p.leaveVehicle(); const tg = e.alive(gang)[0]; if (tg) p.attack(tg); } });
      await e.until(() => e.alive(gang).length === 0 || (cop.dead && cop2.dead), 80);
      const helped = anyPlayerKill(gang), cops = [cop, cop2].filter((c) => !c.dead);
      if (helped && cops.length) { e.say(cops[0], 'copGangThanks', true); e.reward(300, 20, 'PVPD commendation'); }
      const bodies = [...gang, cop, cop2].filter((p) => p.dead); for (const b of bodies) b._svcScene = true;
      e.svc.scene(car.x, car.z, 10, { bodies }); e.svc.call('medic', car.x, car.z, { bodies }, 5);
      e.news('gangstop'); e.end(helped ? 'helped' : cops.length ? 'copswon' : 'gangwon');
      await e.wait(10); if (cops.length) depart(e, cv, cops);
    } },

  // ------------------------------------------------------------------ a deal in the shadows goes wrong
  { id: 'deal', name: 'Deal gone wrong', big: true, w: (c) => (c.has('dockside') ? 1.2 : 0.8), cd: 600, dist: ['NARROWS', 'DOCKS', 'IRONSIDE', 'AZURE'], hours: [19, 5],
    stage: (o) => pave(o, { parkClear: 14, noSpecial: true }),
    async run(e) {
      const sp = e.sp, po = M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, ap = behind(sp, po, -4.2), bp = behind(sp, po, 4.2);
      const ca = e.car('mesa', ap.x, ap.z, sp.yaw + Math.PI, { color: 0x101014 }), cb = e.car('calder', bp.x, bp.z, sp.yaw, { color: 0x3a3a3a });
      const A = [0, 1, 2].slice(0, e.n(3, 2)).map((k) => { const p = behind(sp, sp.hw + 1.4 + k * 0.6, -2.4 - k * 0.8); return e.justified(e.crook(p.x, p.z, 'hale', pick(['pistol', 'smg']), { kind: 'hale', health: 100 })); });
      const B = [0, 1, 2].slice(0, e.n(3, 2)).map((k) => { const p = behind(sp, sp.hw + 1.4 + k * 0.6, 2.4 + k * 0.8); return e.justified(e.crook(p.x, p.z, 'kozak', pick(['pistol', 'shotgun']), { kind: 'kozak', health: 100 })); });
      for (const p of A) { p.stand(pick(['arms', 'idle', 'talk']), yawTo(p, B[0])); } for (const p of B) { p.stand(pick(['arms', 'idle', 'hips']), yawTo(p, A[0])); }
      const caseP = e.prop('case', A[0].x, A[0].z, 0, { follow: A[0], fo: { lx: -0.3, ly: 0.55, lz: 0.12 } }), duf = e.prop('bag', B[0].x, B[0].z, 0, { follow: B[0], fo: { lx: -0.3, ly: 0.45, lz: 0.12 } });
      A[0].idleAnim = 'carry'; B[0].idleAnim = 'carry';
      if (!(await e.arrive(75))) return e.end('missed');
      e.started = true;
      let fight = false; const go = () => { if (fight) return; fight = true; for (const p of e.alive(A)) p.attack(pick(e.alive(B)) || e.P); for (const p of e.alive(B)) p.attack(pick(e.alive(A)) || e.P); };
      e.on(() => [...A, ...B].some((p) => p._hitByPlayer) || e.aimedAt(A[0], 25) || e.aimedAt(B[0], 25), () => { e.engaged = true; fight = true; for (const p of [...e.alive(A), ...e.alive(B)]) { p.hostile = true; p.attack(e.P); } e.say(A[0], 'dealCrashed', true); });
      for (const [p, cat] of [[A[0], 'dealTalkA'], [B[0], 'dealTalkB'], [A[1] || A[0], 'dealTalkA'], [B[0], 'dealArgue'], [A[0], 'dealArgue']]) { if (fight) break; e.say(p, cat, true); await e.wait(rand(3.2, 4.4)); }
      go(); e.say(B[0], 'dealGuns', true);
      await e.until(() => e.alive(A).length === 0 || e.alive(B).length === 0, 22);
      // whoever is left grabs what they can and runs
      for (const [grp, car] of [[A, ca], [B, cb]]) { const live = e.alive(grp).filter((p) => p.target !== e.P); if (live.length && !car.dead) { const d = depart(e, car, live); if (d) getaway(car, d, 500, 30); } }
      const dropAt = (p, prop, cash, label) => { e.unprop(prop); if (!p.dead && p.vehicle) return; const x = p.x + rand(-0.8, 0.8), z = p.z + rand(-0.8, 0.8), q = e.prop(prop === caseP ? 'case' : 'bag', x, z, rand(0, 6));
        e.prompt({ x, z, r: 2, text: label, use: (m) => { e.unprop(q); e.unprompt(m); G.economy.earn(cash, 'Deal money'); e.data.took = true; for (const g of [...e.alive(A), ...e.alive(B)]) if (!g.vehicle) { g.hostile = true; g.attack(e.P); } } }); };
      await e.wait(1.5);
      dropAt(A[0], caseP, randInt(1800, 3400), 'Take the briefcase'); dropAt(B[0], duf, randInt(900, 1600), 'Take the duffel bag');
      await e.until(() => e.markers.length === 0, 45);
      const bodies = [...A, ...B].filter((p) => p.dead); for (const b of bodies) b._svcScene = true;
      if (bodies.length) { e.svc.scene(e.x, e.z, 10, { bodies }); e.svc.call('medic', e.x, e.z, { bodies }, 8); }
      e.news('deal'); e.end(e.data.took ? 'took' : 'shootout');
    } },

  // ------------------------------------------------------------------ a tactical raid at night, the helicopter's light on the door
  { id: 'raid', name: 'Police raid', big: true, w: 0.9, cd: 800, when: (c) => c.has('threads'), dist: ['NARROWS', 'IRONSIDE', 'DOCKS', 'MIDTOWN', 'EASTBROOK'], hours: [20, 5],
    stage: (o) => pave(o, { building: true, minH: 7, noSpecial: true, parkClear: 8 }),
    async run(e) {
      const sp = e.sp, n = sp.n, door = { x: sp.face.x + n.x * 0.6, z: sp.face.z + n.z * 0.6 }, cars = [];
      for (const [o, b, yo] of [[sp.hw * 0.4, -8, 0.7], [sp.hw * 0.4, 8, -0.6]]) { const p = sp.at(o, b), v = e.car('cruiser', p.x, p.z, sp.yaw + yo, { owner: 'police', siren: true, lights: true }); cars.push(v); }
      const bp = behind(sp, M.PARK_OFFSET[sp.cls] || sp.hw - 1.6, 15), van = e.car('bastion', bp.x, bp.z, sp.yaw, { owner: 'police', siren: false, lights: true }); cars.push(van);
      const stack = [[2.4, -1.4], [3.2, -2.2], [2.4, 1.4], [3.2, 2.2]].map(([a, b]) => ({ x: door.x + n.x * a + sp.d.x * b, z: door.z + n.z * a + sp.d.z * b }));
      const swat = stack.map((p) => { const s = e.cop(p.x, p.z, { kind: 'swat', weapon: pick(['rifle', 'smg', 'shotgun']), health: 170, armor: 60 }); s.stand('aim', yawTo(s, door)); s.showWeapon(true); return s; });
      const cops = cars.slice(0, 2).map((v) => { const p = { x: v.x - n.x * 2, z: v.z - n.z * 2 }, c = e.cop(p.x, p.z); c.stand('aim', yawTo(c, door)); c.showWeapon(true); return c; });
      e.fx.heliOn(door.x, door.z); e.fx.heli.spot = door; e.onCleanup = () => e.fx.heliOff();
      crowdAlong(e, sp, e.n(4, 2), { along: [16, 22], face: door });
      if (!(await e.arrive(120))) return e.end('missed');
      e.started = true; e.after(8, () => { for (const v of cars) v.siren = false; });
      for (let k = 0; k < 3; k++) { e.say(cops[0], 'raidMega', true); await e.wait(5); }
      // breach
      if (G.particles) { G.particles.flash(door.x, 2, door.z, 1000, 0.25, 0xffffff, 40); G.particles.burst('puff', door.x, 1.4, door.z, 16, 4); }
      if (G.audio) G.audio.playAt('glass', door.x, 1.4, door.z, 1);
      e.say(swat[0], 'raidBreach', true);
      for (const s of swat.slice(0, 3)) s.goTo(door.x - n.x * 0.5, door.z - n.z * 0.5, true, (p) => { p.hidden = true; p.ch.visible = false; }, 1.0);
      await e.wait(5); e.say(swat[3], 'raidInside', true); await e.wait(4);
      // a runner out of the side, another with his hands up
      const sx = sp.face.x + n.x * 1.2 + sp.d.x * 9, sz = sp.face.z + n.z * 1.2 + sp.d.z * 9;
      const run = e.crook(sx, sz, 'crew', 'fists', { kind: 'poor', health: 70, cash: randInt(200, 500) }); e.justified(run); const flee = sp.at(sp.hw + 2, 90 * sp.side);
      run.goTo(flee.x, flee.z, true, null, 3); run.speedMul = 1.1; e.track = run; e.say(run, 'raidRunner', true);
      const sur = e.crook(door.x + n.x * 1.4, door.z + n.z * 1.4, 'crew', 'fists', { kind: 'poor', health: 70 }); sur.stand('handsup', sp.faceYaw);
      swat[3].goTo(run.x, run.z, true, null, 2); e.say(swat[3], 'copChaseRunner', true);
      e.every(0.5, () => { if (!run.dead && run.idleAnim !== 'handsup' && dist2(run.x, run.z, swat[3].x, swat[3].z) > 2) swat[3].goTo(run.x, run.z, true, (p) => { if (dist2(p.x, p.z, run.x, run.z) < 2.4 && !run.dead) { run.setState('stand'); run.idleAnim = 'handsup'; } }, 1.5); });
      await e.until(() => run.dead || run._hitByPlayer || run.idleAnim === 'handsup' || dist2(run.x, run.z, flee.x, flee.z) < 4, 30);
      e.track = null;
      if (run._hitByPlayer && !run.dead) { run.setState('stand'); run.idleAnim = 'handsup'; e.say(swat[3], 'raidThanks', true); e.reward(300, 15, 'PVPD: civilian assist'); e.end('tackled'); }
      else e.end(dist2(run.x, run.z, flee.x, flee.z) < 5 ? 'escaped' : 'arrested');
      if (e.fx.heli) e.fx.heli.spot = null;
      e.sys.flags.raids = (e.sys.flags.raids || 0) + 1; e.news('raid');
      await e.wait(14);
      for (const s of swat.slice(0, 3)) { s.hidden = false; s.ch.visible = true; s.x = door.x + n.x * 1.5; s.z = door.z + n.z * 1.5; }
      e.fx.heliOff(); depart(e, cars[0], [cops[0], sur]); depart(e, cars[1], [cops[1]]); depart(e, van, swat.filter((s) => !s.dead));
    },
    auto(e) { const r = e.track; if (r && !r.dead && r.speed !== undefined && e.t > 1) { G.events.goto(r.x + 3, r.z + 3); r.damage(15, G.player, 'melee'); } return true; } },

  // ------------------------------------------------------------------ a prison transfer bus ambushed in the road
  { id: 'prisonbus', name: 'Prison bus ambush', big: true, w: 0.8, cd: 900, when: (c) => c.has('oldfriends'), dist: ['IRONSIDE', 'DOCKS', 'EASTBROOK', 'MIDTOWN', 'NARROWS'], hours: [7, 20],
    stage: (o) => roadSpot(o, { roadClear: 16, cls: [1, 2] }),
    async run(e) {
      const sp = e.sp, lane = sp.lane, bus = e.car('metro', lane.x, lane.z, sp.yaw, { color: 0xb8bcc2, hazard: true, health: 3000, maxHealth: 3000 });
      const fp = sp.at(M.LANE_OFFSETS[sp.cls][0], -11 * sp.side), truck = e.car('bulldog', fp.x, fp.z, sp.yaw + Math.PI / 2 + rand(-0.2, 0.2), { color: 0x2a2c32 });
      const door = { x: bus.x + Math.sin(bus.yaw) * 4 + sp.n.x * 2.2, z: bus.z + Math.cos(bus.yaw) * 4 + sp.n.z * 2.2 };
      const guards = [guard(e, door.x, door.z, 'shotgun'), guard(e, door.x - Math.sin(bus.yaw) * 4, door.z - Math.cos(bus.yaw) * 4, 'pistol')];
      const amb = [0, 1, 2].slice(0, e.n(3, 2)).map((k) => { const p = { x: truck.x - Math.sin(bus.yaw) * 2.4 + rand(-1.5, 1.5), z: truck.z - Math.cos(bus.yaw) * 2.4 + rand(-1.5, 1.5) }; return e.justified(e.crook(p.x, p.z, 'kozak', pick(['rifle', 'shotgun', 'smg']), { kind: 'kozak', mask: chance(0.5), health: 110 })); });
      const cons = [0, 1, 2, 3].slice(0, e.n(4, 2)).map((k) => { const p = { x: door.x + sp.n.x * (0.6 + k * 0.4) - Math.sin(bus.yaw) * k * 1.2, z: door.z + sp.n.z * (0.6 + k * 0.4) - Math.cos(bus.yaw) * k * 1.2 }; const c = e.civ(p.x, p.z, { kind: 'poor', look: PRISONER(), anim: 'cower' }); c.role = 'civ'; c.cash = 0; return c; });
      const lou = cons[0]; lou.name = 'Big Lou'; lou.ch.look.bulk = 1.3; lou.ch.look.belly = 0.9;
      if (!(await e.arrive(100))) return e.end('missed');
      e.started = true;
      amb.forEach((a, k) => a.attack(guards[k % 2])); guards.forEach((g, k) => g.attack(amb[k % amb.length]));
      e.say(amb[0], 'busAmbush', true); chatter(e, amb, 'busAmbush', 5); chatter(e, guards, 'heistGuard', 6);
      await e.wait(3);
      // the cons scatter; Lou heads for the truck
      cons.slice(1).forEach((c, k) => { const a = rand(0, 6.28); c.flee(bus.x + Math.cos(a) * 3, bus.z + Math.sin(a) * 3, 30); if (k === 0) e.say(c, 'conFree', true); });
      lou.idleAnim = null; lou.goTo(truck.x, truck.z, true, null, 2.8); e.say(lou, 'louLine', true);
      // a con you knock down stays down
      for (const c of cons) e.mark(c, (p) => { if (p.dead || p.caught) return; p.caught = true; e.after(0.05, () => { if (p.dead) return; p.setState('stand'); p.idleAnim = 'handsup'; p.noFlee = true; }); e.data.caught = (e.data.caught || 0) + 1; e.reward(150, 4, 'Recaptured'); e.say(p, 'conCaught', true); });
      await e.until(() => (dist2(lou.x, lou.z, truck.x, truck.z) < 3.5 && e.alive(amb).length > 0) || lou.dead || lou.caught || e.alive(amb).length === 0, 30);
      if (!lou.dead && !lou.caught && e.alive(amb).length && !truck.dead) { const d = depart(e, truck, [e.alive(amb)[0], lou, ...e.alive(amb).slice(1)]); if (d) { getaway(truck, d, 700, 28); e.track = truck; pursuer(e, truck, { crew: true }); } }
      await e.until(() => e.alive(amb).filter((a) => !a.vehicle).length === 0, 40);
      await e.wait(5); e.track = null;
      const helped = anyPlayerKill(amb) || e.data.caught;
      if (helped) { e.say(guards.find((g) => !g.dead) || lou, 'busThanks', true); e.reward(anyPlayerKill(amb) ? 1200 : 0, 25, 'Corrections reward'); }
      const bodies = [...guards, ...amb, ...cons].filter((p) => p.dead); for (const b of bodies) b._svcScene = true;
      e.svc.scene(bus.x, bus.z, 12, { bodies }); e.svc.call('medic', bus.x, bus.z, { bodies }, 5);
      e.news(lou.vehicle || dist2(truck.x, truck.z, e.P.x, e.P.z) > 200 ? 'bus_escaped' : 'bus_stopped'); e.end(helped ? 'helped' : 'ambushed');
    } },

  // ------------------------------------------------------------------ a pickup with a chain rips a cash machine out of a wall
  { id: 'atm', name: 'ATM ripped out', big: false, w: 0.9, cd: 600, dist: ['NARROWS', 'MIDTOWN', 'EASTBROOK', 'IRONSIDE', 'CROWN'], hours: [21, 5],
    stage: (o) => pave(o, { building: true, minH: 5, noSpecial: true, parkClear: 8 }),
    async run(e) {
      const sp = e.sp, n = sp.n, P = e.P, ax = sp.face.x + n.x * 0.32, az = sp.face.z + n.z * 0.32;
      const atm = e.prop('atm', ax, az, sp.faceYaw); const scr = e.glow(ax + n.x * 0.35, M.groundHeight(ax, az) + 1.15, az + n.z * 0.35, 0x4a8aff, 0.8);
      const tp = { x: sp.face.x + n.x * 6.2, z: sp.face.z + n.z * 6.2 }, truck = e.drive('bulldog', tp.x, tp.z, sp.faceYaw, { kind: 'poor', role: 'gang', faction: 'crew' }, { parked: true, color: 0x3a3a3a });
      truck.drv.halt(9999); e.justified(truck.ped);
      const chain = e.prop([['box', 0, 0.8, 0, 0.05, 0.05, 1, 0x8a8a8a]], ax, az, 0);
      const A = e.justified(e.crook(ax + n.x * 0.9, az + n.z * 0.9, 'crew', 'fists', { kind: 'poor', mask: true, health: 80 })); A.stand('kneel', sp.faceYaw + Math.PI);
      const L2 = e.justified(e.crook(ax + n.x * 2 + sp.d.x * 4, az + n.z * 2 + sp.d.z * 4, 'crew', 'bat', { kind: 'poor', health: 80, anim: 'arms' })); L2.showWeapon(true);
      let ripped = false, loose = null, crack = null;
      const chainUpd = () => { if (!chain.alive) return; const tx = truck.v.x - Math.sin(truck.v.yaw) * 2.6, tz = truck.v.z - Math.cos(truck.v.yaw) * 2.6, ex = ripped ? atm.x : ax, ez = ripped ? atm.z : az, dx = tx - ex, dz = tz - ez, l = Math.hypot(dx, dz) || 0.1; chain.parts[0].q[6] = l; e.fx.move(chain, (tx + ex) / 2, (tz + ez) / 2, Math.atan2(dx, dz)); };
      e.every(0.05, chainUpd);
      if (!(await e.arrive(80))) return e.end('missed');
      e.started = true; e.say(L2, 'atmLookout', true);
      e.on(() => e.aimedAt(A, 18) || e.aimedAt(L2, 18) || A._hitByPlayer || L2._hitByPlayer, () => { for (const p of [A, L2]) if (!p.dead) { p.hostile = true; p.attack(P); } e.say(L2, 'atmCaught', true); });
      await e.wait(6);
      if (!A.dead && A.state !== 'attack') { A.goTo(truck.v.x + Math.cos(truck.v.yaw) * 1.6, truck.v.z - Math.sin(truck.v.yaw) * 1.6, true, (p) => p.enterVehicle(truck.v, 1), 1.5); }
      await e.until(() => A.vehicle || A.dead || A.state === 'attack', 8);
      if (!truck.ped.dead && !truck.v.dead) {
        e.say(truck.ped, 'atmGo', true); truck.drv.haltT = 0; truck.v.parked = false; truck.v.awake = true; const out = { x: tp.x + n.x * 14, z: tp.z + n.z * 14 }; truck.drv.setRoute([out], 8); truck.drv.ignoreTraffic = true;
        await e.until(() => dist2(truck.v.x, truck.v.z, ax, az) > 9 || truck.v.dead, 6);
        // the machine comes out of the wall
        ripped = true; e.fx.unglow(scr);
        if (G.particles) { G.particles.burst('spark', ax, 1, az, 30, 7); G.particles.burst('debris', ax, 1, az, 14, 5); G.particles.burst('puff', ax, 1, az, 8, 3); }
        if (G.audio) { G.audio.playAt('metalCrash', ax, 1, az, 1); G.audio.playAt('glass', ax, 1, az, 0.7); }
        G.peds.alarm(ax, az, 30, 'crash', null);
        e.every(0.03, () => { if (loose) return; const v = truck.v, d = 2.6 + 3.4, tx = v.x - Math.sin(v.yaw) * d, tz = v.z - Math.cos(v.yaw) * d; atm.pitch = -1.2; e.fx.move(atm, tx, tz, v.yaw + Math.PI); if (v.speed > 2 && G.particles && chance(0.4)) G.particles.burst('spark', tx, 0.2, tz, 3, 4); });
        getaway(truck.v, truck.drv, 600, 18); e.track = truck.v;
        await e.until(() => truck.v.dead || truck.v.health < truck.v.maxHealth * 0.5 || truck.ped.dead || dist2(truck.v.x, truck.v.z, P.x, P.z) > 230, 60);
        e.track = null;
        if (dist2(truck.v.x, truck.v.z, P.x, P.z) <= 230 && !truck.v.removed) { loose = { x: atm.x, z: atm.z }; truck.drv.halt(9999); for (const p of [truck.ped, A]) if (!p.dead && p.vehicle) { p.leaveVehicle(); p.flee(P.x, P.z, 20); } e.say(truck.ped, 'atmBail', true); }
      } else loose = { x: ax, z: az };
      if (loose) {
        e.unprop(chain);
        crack = e.prompt({ x: atm.x, z: atm.z, r: 2.4, text: 'Crack the cash machine open', use: async (m) => { e.unprompt(m); e.unprompt(e.data.leave); if (await e.act(5, 'kneel', atm.x, atm.z, 'repair')) { if (G.particles) G.particles.burst('cash', atm.x, 0.8, atm.z, 20, 3); G.economy.earn(randInt(900, 2100), 'Cash machine'); e.crime('robbery', atm.x, atm.z); e.data.cracked = true; } } });
        e.data.leave = e.prompt({ x: atm.x, z: atm.z, r: 3.2, text: 'Call the bank and stay with it', use: (m) => { e.unprompt(m); e.unprompt(crack); e.reward(500, 18, 'Bank of Valencia reward'); e.data.returned = true; } });
        await e.until(() => e.data.cracked || e.data.returned, 60);
      }
      e.news(e.data.returned ? 'atm_saved' : loose ? 'atm_dropped' : 'atm_gone'); e.end(e.data.cracked ? 'cracked' : e.data.returned ? 'returned' : loose ? 'stopped' : 'gone');
      e.svc.scene(ax, az, 7);
    },
    auto(e) { if (e.markers.some((m) => m.when())) { const m = e.markers.find((q) => q.when() && /Call the bank/.test(q.prompt)) || e.markers.find((q) => q.onUse && q.when()); G.events.goto(m.x, m.z); m.onUse(m); return true; } const T = e.track; if (T && !T.removed && e.t > 2) { G.events.goto(T.x + 8, T.z + 8, true); T.damage(T.maxHealth * 0.6, 'player'); } return true; } },

  // ------------------------------------------------------------------ a carjacking at the kerb
  { id: 'carjack', name: 'Carjacking', big: false, w: 1, cd: 360,
    stage: (o) => pave(o, { parkClear: 7 }),
    async run(e) {
      const sp = e.sp, P = e.P, po = M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, cp = behind(sp, po, 0);
      const c = e.drive(pick(['vesta', 'mesa', 'tempest', 'calder']), cp.x, cp.z, sp.yaw, { kind: pick(['suit', 'civ']) }, { parked: true }); c.drv.halt(9999); const owner = c.ped; owner.persist = true;
      const dp = { x: c.v.x + Math.cos(c.v.yaw) * 2, z: c.v.z - Math.sin(c.v.yaw) * 2 };
      const th = e.justified(e.crook(dp.x + sp.n.x * 0.6, dp.z + sp.n.z * 0.6, 'crew', 'pistol', { kind: 'poor', health: 80 })); th.stand('aim', yawTo(th, c.v)); th.showWeapon(true);
      if (!(await e.arrive(70))) return e.end('missed');
      e.started = true; e.say(th, 'jackerShout', true); await e.wait(2.2);
      if (!th.dead && th.state !== 'attack') {
        owner.leaveVehicle(1); owner.launch(sp.n.x * 2.5, 2.5, sp.n.z * 2.5); e.say(owner, 'jackVictim', true);
        await e.wait(0.6); th.showWeapon(false); th.enterVehicle(c.v, 0); c.drv.haltT = 0; c.v.parked = false; getaway(c.v, c.drv, 600, 28); e.track = c.v;
      }
      e.on(() => !owner.air && !owner.dead && owner.state !== 'flee' && owner.state !== 'stand' && owner.downT <= 0, () => { owner.stand('idle', yawTo(owner, c.v)); });
      await e.until(() => th.dead || !th.vehicle || c.v.dead || c.v.health < c.v.maxHealth * 0.45 || dist2(c.v.x, c.v.z, P.x, P.z) > 230, 70);
      e.track = null;
      const got = th.dead || (dist2(c.v.x, c.v.z, P.x, P.z) <= 230 && !c.v.removed);
      if (got) { if (th.vehicle) { c.drv.halt(9999); th.leaveVehicle(); th.flee(P.x, P.z, 20); e.say(th, 'jackerBail', true); } owner.goTo(c.v.x, c.v.z, false, null, 3); e.say(owner, 'jackThanks', true); if (th._hitByPlayer || c.v.lastHitBy === 'player') e.reward(200, 15, 'Car recovered'); e.end('recovered'); }
      else { e.say(owner, 'jackLost', true); owner.idleAnim = 'phone'; e.end('stolen'); }
      e.news(got ? 'carjack_stopped' : 'carjack');
    },
    auto(e) { const T = e.track; if (T && !T.removed && e.t > 1) { G.events.goto(T.x + 8, T.z + 8, true); T.damage(T.maxHealth * 0.6, 'player'); T.lastHitBy = 'player'; return true; } return false; } },

  // ------------------------------------------------------------------ a Meridian courier gets his briefcase snatched by a crew on a bike
  { id: 'courier', name: 'Courier snatch', big: false, w: (c) => (c.has('papertrail') ? 1.3 : 0.6), cd: 480, dist: ['CROWN', 'MIDTOWN', 'EASTBROOK', 'AZURE', 'VISTA'], hours: [8, 20],
    stage: (o) => pave(o, {}),
    async run(e) {
      const sp = e.sp, P = e.P, w = sp.walk;
      const cour = e.civ(w.x, w.z, { kind: 'suit', anim: 'phone', yaw: Math.atan2(sp.along.x, sp.along.z) }); cour.name = 'Courier';
      const cs = e.prop('case', cour.x, cour.z, 0, { follow: cour, fo: { lx: -0.3, ly: 0.5, lz: 0.1 } });
      const bp = behind(sp, M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, -9), bike = e.drive('wasp', bp.x, bp.z, sp.yaw, { kind: 'poor', role: 'gang', faction: 'crew' }, { parked: true, color: 0x101014 }); bike.drv.halt(9999); e.justified(bike.ped);
      const sn = behind(sp, sp.hw + 1.2, 8), snatch = e.justified(e.crook(sn.x, sn.z, 'crew', 'fists', { kind: 'poor', anim: 'lean', health: 70 })); snatch.ch.look.hood = true;
      if (!(await e.arrive(70))) return e.end('missed');
      e.started = true; await e.wait(1.5);
      snatch.goTo(cour.x, cour.z, true, null, 1.0); await e.until(() => dist2(snatch.x, snatch.z, cour.x, cour.z) < 1.4 || snatch.dead || snatch._hitByPlayer, 8);
      let caseOn = snatch;
      if (!snatch.dead && !snatch._hitByPlayer) {
        cs.follow = snatch; cour.launch(-sp.n.x * 1.4, 1.5, -sp.n.z * 1.4); e.say(cour, 'courierYell', true);
        snatch.goTo(bike.v.x, bike.v.z, true, (p) => p.enterVehicle(bike.v, 1), 1.8);
        await e.until(() => snatch.vehicle || snatch.dead || snatch._hitByPlayer, 8);
        if (snatch.vehicle) { bike.drv.haltT = 0; bike.v.parked = false; getaway(bike.v, bike.drv, 600, 30); e.track = bike.v; e.say(bike.ped, 'snatchGo', true); caseOn = bike.v; }
      } else caseOn = cour;
      e.on(() => !cour.air && !cour.dead && cour.state !== 'stand' && cour.state !== 'flee', () => cour.stand('phone'));
      await e.until(() => caseOn === cour || snatch.dead || bike.ped.dead || bike.v.dead || bike.v.health < bike.v.maxHealth * 0.5 || dist2(bike.v.x, bike.v.z, P.x, P.z) > 240, 70);
      e.track = null;
      if (caseOn === cour) { cs.follow = cour; e.end('foiled'); return; }
      if (dist2(bike.v.x, bike.v.z, P.x, P.z) > 240 && !snatch.dead) { e.unprop(cs); e.say(cour, 'courierLost', true); e.news('courier_gone'); return e.end('gone'); }
      // the case is on the ground
      bike.drv.halt(9999); for (const p of [bike.ped, snatch]) if (!p.dead && p.vehicle) { p.leaveVehicle(); p.flee(P.x, P.z, 20); }
      const gx = (snatch.vehicle ? bike.v : snatch).x + 1.5, gz = (snatch.vehicle ? bike.v : snatch).z + 1.5; cs.follow = null; e.fx.move(cs, gx, gz, rand(0, 6));
      let carrying = false;
      e.prompt({ x: gx, z: gz, r: 2.2, text: 'Pick up the briefcase', use: (m) => { e.unprompt(m); carrying = true; cs.follow = P; cs.fo = { lx: -0.3, ly: 0.5, lz: 0.1 };
        e.data.ret = e.prompt({ obj: cour, r: 2.6, text: 'Return the briefcase', use: (q) => { e.unprompt(q); e.unprompt(e.data.open); cs.follow = cour; e.data.done = 'returned'; } });
        e.data.open = e.prompt({ x: P.x, z: P.z, obj: P, r: 9, text: 'Open the briefcase', when: () => dist2(P.x, P.z, cour.x, cour.z) > 7, use: (q) => { e.unprompt(q); e.unprompt(e.data.ret); e.unprop(cs); e.data.done = 'opened'; } }); } });
      await e.until(() => e.data.done || (carrying && dist2(P.x, P.z, cour.x, cour.z) > 120), 90);
      if (e.data.done === 'returned') { e.say(cour, 'courierThanks', true); e.reward(500, 15, 'Meridian courier reward'); e.end('returned'); }
      else if (e.data.done === 'opened' || carrying) { G.economy.earn(randInt(1500, 2400), 'Courier cash'); e.sys.flags.meridianDocs = (e.sys.flags.meridianDocs || 0) + 1; G.hud.notify('BRIEFCASE', 'Cash, and a site plan for Mercy Avenue with half the buildings crossed out in red. The sticky note says "PHASE 2 — VACATE BY SPRING".', 'info', 9); e.news('courier_open'); e.end('opened'); }
      else e.end('dropped');
    },
    auto(e) { if (e.data.ret && e.data.ret.when()) { const m = e.data.ret; G.events.goto(m.x + 1, m.z + 1); m.onUse(m); return true; } if (e.markers.some((m) => m.onUse && m.when())) return false; const T = e.track; if (T && !T.removed) { G.events.goto(T.x + 6, T.z + 6, true); T.damage(T.maxHealth * 0.6, 'player'); } return true; } },

  // ------------------------------------------------------------------ hit and run: a pedestrian struck, the driver keeps going
  { id: 'hitrun', name: 'Hit and run', big: false, w: 0.9, cd: 480,
    stage: (o) => pave(o, { roadClear: 10, cls: [1, 2] }),
    async run(e) {
      const sp = e.sp, P = e.P, ln = M.LANE_OFFSETS[sp.cls], cross = sp.at(ln[ln.length - 1] - 0.4, 0);
      const ped = e.civ(sp.walk.x, sp.walk.z, { kind: 'civ', anim: 'idle', yaw: yawTo(sp.walk, cross) });
      const wit = crowdAlong(e, sp, e.n(3, 2), { along: [6, 12], anims: ['idle', 'phone'], face: cross });
      if (!(await e.arrive(85))) return e.end('missed');
      e.started = true; ped.goTo(cross.x, cross.z, false, (p) => p.stand('idle', Math.atan2(-sp.n.x, -sp.n.z)), 0.4);
      const lp = sp.at(ln[ln.length - 1], -110 * sp.side), c = e.drive(pick(['calder', 'vesta', 'mesa', 'tempest']), lp.x, lp.z, sp.yaw, { kind: pick(['suit', 'civ']) }, { color: 0xb4b8be });
      const past = sp.at(ln[ln.length - 1], 120 * sp.side); c.drv.setRoute([cross, past], 20); c.drv.ignoreTraffic = true; ped.invincible = true;
      await e.until(() => dist2(c.v.x, c.v.z, ped.x, ped.z) < 3.2 || c.v.dead, 14);
      ped.launch(c.v.vx * 0.55 + sp.n.x * 2, 4.5, c.v.vz * 0.55 + sp.n.z * 2); if (G.audio) G.audio.playAt('bodyHit', ped.x, 1, ped.z, 1); if (G.particles) G.particles.burst('puff', ped.x, 1, ped.z, 5, 2);
      await e.until(() => !ped.air, 4); ped.invincible = false; e.hurt(ped); e.svc.injured(ped); e.svc.scene(ped.x, ped.z, 8);
      for (const wq of wit) { wq.idleAnim = chance(0.5) ? 'point' : 'phone'; } e.say(wit[0], 'hitRunWitness', true); chatter(e, wit, 'hitRunWitness', 5);
      getaway(c.v, c.drv, 650, 26); e.track = c.v;
      await e.until(() => c.v.dead || c.v.health < c.v.maxHealth * 0.45 || dist2(c.v.x, c.v.z, P.x, P.z) > 240 || ped._treated, 80);
      e.track = null;
      if (!c.v.removed && (c.v.dead || c.v.health < c.v.maxHealth * 0.45) && dist2(c.v.x, c.v.z, P.x, P.z) < 240) {
        c.drv.halt(9999); const d = c.ped; if (!d.dead && d.vehicle) { d.leaveVehicle(); d.stand('handsup'); e.say(d, 'hitRunDriver', true); }
        e.svc.scene(c.v.x, c.v.z, 7); e.reward(400, 20, 'Hit-and-run driver stopped'); e.news('hitrun_caught'); e.end('caught');
      } else { e.news('hitrun'); e.end('fled'); }
      await e.until(() => ped._treated || ped.removed, 60);
    },
    auto(e) { const T = e.track; if (T && !T.removed && e.t > 1) { G.events.goto(T.x + 8, T.z + 8, true); T.damage(T.maxHealth * 0.6, 'player'); return true; } return true; } },

  // ------------------------------------------------------------------ an escaped prisoner in orange, two officers on foot behind him
  { id: 'escapee', name: 'Escaped prisoner', big: false, w: 0.9, cd: 600,
    stage: (o) => pave(o, {}),
    async run(e) {
      const sp = e.sp, P = e.P, w = sp.walk, sg = Math.sign((P.x - w.x) * sp.d.x + (P.z - w.z) * sp.d.z) || 1;
      const run = e.civ(w.x, w.z, { kind: 'poor', look: PRISONER() }); run.cash = 0; run.runSpeed = 5.4; e.track = run;
      const back = sp.at(sp.hw + 2, -sg * 14), cops = [0, 1].map((k) => e.cop(back.x + sp.d.x * -sg * k * 2, back.z + sp.d.z * -sg * k * 2, {}));
      const target = sp.at(sp.hw + 2, sg * 160);
      if (!(await e.arrive(90))) return e.end('missed');
      e.started = true; run.goTo(target.x, target.z, true, null, 3); e.say(run, 'escapeeRun', true);
      for (const c of cops) c.goTo(run.x, run.z, true, null, 1.5);
      e.every(0.6, () => { for (const c of cops) if (!c.dead && c.state !== 'attack' && !run.dead && !e.data.done) c.goTo(run.x, run.z, true, (p) => { if (dist2(p.x, p.z, run.x, run.z) < 2.2) { run.stand('handsup'); e.data.done = e.data.done || 'arrested'; } }, 1.4); });
      chatter(e, cops, 'copChaseRunner', 4.5, 60);
      e.mark(run, (p) => { if (p.dead) return; e.data.tackled = true; });
      e.on(() => run.downT > 0 || (e.data.tackled && run.state !== 'goto'), () => { e.data.done = 'tackled'; run.setState('stand'); run.idleAnim = 'handsup'; });
      // give him a lift instead
      e.prompt({ obj: run, r: 6, car: 'only', text: 'Shout "Get in!"', when: () => !e.data.done, use: (m) => { e.unprompt(m); board(run); e.data.done = 'lift'; e.track = run; e.say(run, 'escapeeThanks', true); } });
      await e.until(() => e.data.done || run.dead || dist2(run.x, run.z, target.x, target.z) < 4, 70);
      if (e.data.done !== 'lift') e.track = null;
      if (e.data.done === 'lift') {
        const dst = farPoint(P.x, P.z, 480); const g = e.goal(dst.x, dst.z, { name: 'Somewhere quiet' }); e.help('Drive him somewhere quiet, away from the police.', 5);
        e.every(1, () => { if (cops.some((c) => !c.dead && dist2(c.x, c.z, P.x, P.z) < 45)) G.police.setLevel(Math.max(G.police.level, 2)); });
        await e.until(() => stoppedNear(dst.x, dst.z, 9) && G.police.level === 0, 180);
        e.ungoal(g); alight(run); run.goTo(dst.x + 30, dst.z + 30, true, null, 2);
        const st = farPoint(dst.x, dst.z, 260), cash = G.pickups.drop('cash', st.x + 6, st.z + 6, randInt(1200, 2200), null, { persist: false });
        void cash; e.track = { x: st.x + 6, z: st.z + 6 }; e.addBlip({ x: st.x + 6, z: st.z + 6, type: 'side', glyph: '$', name: 'Stash', route: true });
        e.say(run, 'escapeeTip', true); G.hud.help('He told you where he buried a bag before they picked him up. <b>Marked on your map.</b>', 6);
        await e.until(() => dist2(P.x, P.z, st.x + 6, st.z + 6) < 3, 120); e.end('freed');
      } else if (e.data.done === 'tackled') { const c = cops.find((q) => !q.dead); if (c) e.say(c, 'copThanksCatch', true); e.reward(400, 15, 'Corrections bounty'); e.end('tackled'); await e.wait(6); }
      else e.end(e.data.done || 'escaped');
      e.news(e.outcome === 'freed' ? 'escapee_gone' : 'escapee_caught');
    },
    auto(e) { const r = e.track; if (r && !r.dead && !e.data.done && e.t > 1) { G.events.goto(r.x + 1, r.z + 1); r.damage(20, G.player, 'melee'); r.downT = 1; } return true; } },

  // ------------------------------------------------------------------ a stranger with a bag needs a driver, right now
  { id: 'getaway', name: 'Needs a driver', big: false, w: 0.9, cd: 600, car: true,
    stage: (o) => pave(o, {}),
    async run(e) {
      const sp = e.sp, P = e.P, w = sp.walk;
      const guy = e.civ(w.x, w.z, { kind: 'poor', anim: 'phone' }); guy.cash = 0; const bag = e.prop('bag', guy.x, guy.z, 0, { follow: guy, fo: { lx: -0.32, ly: 0.45, lz: 0.1 } }); void bag;
      if (!(await e.arrive(70))) return e.end('missed');
      e.started = true; await e.until(() => e.near < 24, 60);
      guy.stand('wave', yawTo(guy, P)); e.say(guy, 'getawayAsk', true);
      let took = false;
      e.prompt({ obj: guy, r: 7, car: 'only', text: 'Be his getaway driver', use: (m) => { e.unprompt(m); took = true; board(guy); } });
      await e.until(() => took || e.near > 60, 40);
      if (!took) { guy.flee(P.x, P.z, 20); e.say(guy, 'getawayRefused', true); return e.end('refused'); }
      e.track = guy; e.say(guy, 'getawayGo', true); G.police.setLevel(Math.max(G.police.level, 2)); e.help('The alarm went off. <b>Lose the cops</b>, then drop him off.', 5);
      const dst = farPoint(P.x, P.z, 700), g = e.goal(dst.x, dst.z, { name: 'Drop-off' });
      e.talk([[guy, 'getawayChat'], ['VINCENT', 'vinGetaway'], [guy, 'getawayChat']], { name: 'PASSENGER' }).catch(() => {});
      const pd = ['pd1', 'pd2', 'pd3', 'pd4'];
      await e.until(() => (stoppedNear(dst.x, dst.z, 10) && G.police.level === 0) || pd.some((id) => stoppedNear(M.POI[id].park.x, M.POI[id].park.z, 14)) || guy.dead || !guy.vehicle, 300);
      e.ungoal(g);
      if (guy.dead || !guy.vehicle) return e.end('lost');
      if (stoppedNear(dst.x, dst.z, 10)) { alight(guy); e.say(guy, 'getawayPay', true); e.reward(randInt(1500, 2600), 20, 'Your cut'); guy.goTo(dst.x + 25, dst.z + 25, false, null, 2); e.news('getaway'); e.end('paid'); }
      else { alight(guy); guy.flee(P.x, P.z, 15); e.say(guy, 'getawayBetrayed', true); G.police.clear(false); e.reward(500, 15, 'PVPD tip line reward'); e.end('turnedin'); }
    },
    auto(e) { const P = G.player; if (e.markers.some((m) => m.onUse && m.when())) return false; const g = e.markers.find((m) => m.style === 'pillar'); if (g) { G.police.clear(false); G.events.goto(g.x, g.z, true); P.vehicle.vx = P.vehicle.vz = 0; } return true; } },
];
void clamp; void lanePoint; void board;
