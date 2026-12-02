// World events, part 2: the city happening around you. Crashes and fires, a street race, a wedding, a march on City
// Hall, a film shoot, a night market, a fun run, a celebrity on the run, a blackout, a burst main, a block party.
import { G } from '../g.js';
import * as M from '../world/map.js';
import { Driver } from '../entities/traffic.js';
import { rand, randInt, pick, chance, dist2, clamp } from '../util.js';
import { PARTS } from './eventfx.js';
import { look, pave, roadSpot, band2, roadAhead, sideOf, junc, laneRoute, farPoint, gawkers, crowdAlong, chatter, pursuer, getaway, depart, closure, board, alight, stoppedNear, nearestPoi, buildingAt, nearSeg, unseen, heading } from './eventkit.js';

const behind = (sp, off, back) => sp.at(off, -back * sp.side);
const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const has = (id) => G.story && G.story.has(id);
// a vehicle that drives in from out of sight to (x, z)
export function summon(e, type, x, z, po = {}, vo = {}) {
  const n = G.police._pickNode(x, z, 100, 260, 3) || G.police._pickNode(x, z, 80, 320, 4); if (!n) return null;
  const r = e.drive(type, n.x, n.z, Math.atan2(x - n.x, z - n.z), po, vo); if (!r.drv.driveTo(x, z, vo.speed || 15)) { r.drv.setRoute([{ x, z }], 12); }
  const w = r.drv.wps, last = w[w.length - 1]; if (last && !M.isRoad(last.x, last.z)) { const s = nearSeg(x, z); if (s) { const sp = sideOf(s, dist2(sideOf(s, 1).walk.x, sideOf(s, 1).walk.z, x, z) < dist2(sideOf(s, -1).walk.x, sideOf(s, -1).walk.z, x, z) ? 1 : -1); last.x = sp.park.x; last.z = sp.park.z; } }
  r.here = () => r.drv.wps.length === 0 || dist2(r.v.x, r.v.z, x, z) < 14 || (r.v.speed < 0.5 && dist2(r.v.x, r.v.z, x, z) < 40 && e.t > 8); return r;
}
const SIGN_COLS = [0xf4f0e0, 0xf0d838, 0xe84a3a, 0x8ad06a, 0x6ab0e8, 0xf4f0e0];
const RUNNER = () => look('civ', { shorts: true, jacket: 0, sleeves: false, dress: false, skirt: 0, top: 'tank', shirt: pick([0xff5a5a, 0x3df0ff, 0xffd23d, 0x7dff6a, 0xf8f8f8, 0xff8ad8]), vest: 0xf4f4f4, pack: 0, hat: 0 });
const VEST = (o = {}) => look('worker', { vest: 0xd8e020, hatStyle: undefined, hat: 0, ...o });

export const CITY = [
  // ------------------------------------------------------------------ a crash: two cars, two hurt, an ambulance on the way
  { id: 'crash', name: 'Car crash', w: (c) => (c.rain > 0.3 ? 2.6 : 1.2), cd: 360,
    stage: (o) => pave(o, { roadClear: 12 }),
    async run(e) {
      const sp = e.sp, ln = M.LANE_OFFSETS[sp.cls], ap = sp.at(ln[ln.length - 1], 0), P = e.P;
      const A = e.car(pick(['calder', 'okami', 'vesta', 'mesa']), ap.x, ap.z, sp.yaw + rand(0.25, 0.5) * (chance(0.5) ? 1 : -1), { hazard: true });
      const bp = { x: ap.x - sp.n.x * 3.6 + sp.along.x * 0.6, z: ap.z - sp.n.z * 3.6 + sp.along.z * 0.6 };
      const B = e.car(pick(['packrat', 'bulldog', 'calder', 'brigand']), bp.x, bp.z, Math.atan2(sp.n.x, sp.n.z) + rand(-0.35, 0.35), { hazard: true });
      A.health = A.maxHealth * 0.3; A.crushR = 0.4; A.crushF = 0.3; B.health = B.maxHealth * 0.42; B.crushF = 0.85;
      for (let k = 0; k < 6; k++) e.prop([['box', 0, 0, 0, rand(0.15, 0.4), 0.05, rand(0.1, 0.3), pick([0x1a1a1a, 0x8a8a8a, 0xd8d8d8])]], (ap.x + bp.x) / 2 + rand(-2.5, 2.5), (ap.z + bp.z) / 2 + rand(-2.5, 2.5), rand(0, 6));
      const va = e.hurt(e.civ(ap.x + sp.n.x * 2.2, ap.z + sp.n.z * 2.2, { kind: pick(['civ', 'suit']) }), true);
      const vb = e.hurt(e.civ(sp.walk.x - sp.n.x * 1.6 + sp.along.x * 3, sp.walk.z - sp.n.z * 1.6 + sp.along.z * 3, { kind: 'civ', look: look('civ', { female: true }) }), false); vb.yaw = Math.atan2(-sp.n.x, -sp.n.z);
      const helper = e.civ(va.x + sp.n.x * 0.9, va.z + sp.n.z * 0.9, { kind: 'civ', anim: 'kneel' }); helper.yaw = yawTo(helper, va);
      const crowd = crowdAlong(e, sp, e.n(4, 2), { along: [-9, 9], face: ap });
      chatter(e, crowd, 'crashGawk', 6, 30); chatter(e, [helper], 'crashHelper', 5, 25); chatter(e, [vb], 'injuredSit', 7, 20);
      if (!(await e.arrive(90))) return e.end('missed');
      e.started = true; e.svc.injured(va); e.svc.injured(vb); e.svc.scene(ap.x, ap.z, 9);
      e.prompt({ obj: va, r: 2, text: 'Check on the driver', when: () => va.injured && !e.data.checked, use: async () => { e.data.checked = true; if (await e.act(3, 'kneel', va.x, va.z)) { e.say(va, 'crashVictim', true); e.reward(0, 10); } } });
      e.prompt({ obj: vb, r: 8, car: 'only', text: 'Drive her to the hospital', when: () => vb.injured && P.vehicle && P.vehicle.speed < 2.5, use: () => { vb.injured = false; vb._treated = true; vb.noFlee = true; vb.setState('stand'); board(vb); e.data.ride = true; e.track = vb; } });
      e.prompt({ x: A.x + Math.cos(A.yaw) * 1.9, z: A.z - Math.sin(A.yaw) * 1.9, r: 1.6, text: 'Search the glovebox', when: () => !e.data.searched, use: async () => { e.data.searched = true; if (await e.act(2.5, 'kneel', A.x, A.z)) { if (chance(0.25)) { G.combat.give('pistol', 18); G.hud.pickupText('P9 Pistol — under the seat'); } else G.economy.earn(randInt(40, 260), 'Glovebox'); if (G.police.copSees(P.x, P.z) || crowd.some((c) => !c.dead && dist2(c.x, c.z, P.x, P.z) < 14)) e.crime('theft'); } } });
      await e.until(() => e.data.ride || ((va._treated || va.removed) && (vb._treated || vb.removed)), 140);
      if (e.data.ride) {
        const h = nearestPoi(['hospital', 'clinic', 'hospital2']); const g = e.goal(h.park.x, h.park.z, { name: h.name }); e.help(`Get her to <b>${h.name.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase())}</b>.`, 5);
        e.talk([[vb, 'ridePatient'], ['VINCENT', 'vinPatient'], [vb, 'ridePatient']], { name: 'PASSENGER' }).catch(() => {});
        const ok = await e.until(() => stoppedNear(h.park.x, h.park.z, 10) || vb.dead || !vb.vehicle, 200);
        e.ungoal(g);
        if (ok === true && vb.vehicle) { alight(vb); vb.goTo(h.door.x, h.door.z, false, (p) => { if (!p.removed) G.peds.remove(p); }, 1.4); e.say(vb, 'patientThanks', true); e.reward(300, 20, 'Hospital run'); e.end('drove'); }
        else e.end('ride failed');
      } else e.end(e.data.checked ? 'helped' : 'treated');
      e.news('crash');
    },
    auto(e) { const m = e.markers.find((q) => q.when() && /hospital/.test(q.prompt)); if (m) { G.events.goto(m.x + 3, m.z + 3, true); m.onUse(m); return true; } const g = e.markers.find((q) => q.style === 'pillar'); if (g) { G.events.goto(g.x, g.z, true); return true; } return false; } },

  // ------------------------------------------------------------------ a building on fire: flames in the windows, a crowd, a fire engine
  { id: 'fire', name: 'Building fire', big: true, w: 1, cd: 900, dist: ['NARROWS', 'MIDTOWN', 'IRONSIDE', 'EASTBROOK', 'CROWN', 'AZURE', 'DOCKS'],
    stage: (o) => pave(o, { building: true, minH: 9, noSpecial: true }),
    async run(e) {
      const sp = e.sp, n = sp.n, R = buildingAt(sp, 7) || { h: 12 }, gy = M.groundHeight(sp.face.x, sp.face.z), P = e.P;
      for (const [b, y] of [[-4.5, 4.8], [3.2, 8.3], [-1, 11.8], [5.5, 4.8]]) { if (y > R.h - 1.4) continue; const p = sp.at(sp.hw + 4 - 0.15, b); e.fire(p.x, gy + y, p.z, 1.35, { window: true, nx: n.x, nz: n.z, heat: 0.5, grow: 0.016, life: 260 }); }
      const top = { x: sp.face.x - n.x * 3, z: sp.face.z - n.z * 3, y: gy + R.h + 1 };
      e.every(0.2, () => { if (G.particles && e.near < 280 && e.fires.some((f) => !f.out)) G.particles.spawn('smokeDark', top.x + rand(-3, 3), top.y, top.z + rand(-3, 3), rand(-0.5, 0.5) + (G.sky ? G.sky.wind.x : 0), rand(2, 3.5), rand(-0.5, 0.5) + (G.sky ? G.sky.wind.y : 0), 2.6); });
      const rp = sp.at(sp.hw + 1.4, 7), res = e.hurt(e.civ(rp.x, rp.z, { kind: 'civ', look: look('civ', { shirt: 0xe8e4dc, jacket: 0x8a6a9a, jacketStyle: 'coat', pants: 0x6a6a8a, shoes: 0xe8e8e8 }) }), false); res.yaw = Math.atan2(-n.x, -n.z);
      const crowd = crowdAlong(e, sp, e.n(8, 4), { off: [-(sp.hw + 3.4), -(sp.hw + 0.6)], along: [-10, 10], anims: ['phone', 'phone', 'idle', 'arms', 'hips'], yaw: Math.atan2(-n.x, -n.z) });
      chatter(e, crowd, 'fireCrowd', 5, 60); chatter(e, [res], 'fireResident', 6, 30);
      if (!(await e.arrive(130))) return e.end('missed');
      e.started = true; e.svc.call('fire', sp.walk.x, sp.walk.z, { fires: [...e.fires] }, rand(9, 15)); e.svc.injured(res); e.svc.scene(sp.walk.x, sp.walk.z, 11);
      for (const f of e.fires) f.keep = true;
      const door = { x: sp.face.x + n.x * 0.6, z: sp.face.z + n.z * 0.6 };
      e.prompt({ x: door.x, z: door.z, r: 2.2, text: 'Go in after Mrs. Albescu', when: () => !e.data.rescued && e.fires.some((f) => !f.out), use: () => {
        e.data.rescued = true; P.controlLocked = true; e.locked = true;
        G.hud.fade(1, 0.5, () => { P.damage(Math.max(0, Math.min(35, P.health - 12)), null, 'fire'); setTimeout(() => {
          const old = e.civ(P.x + n.x * 1.5, P.z + n.z * 1.5, { kind: 'civ', look: look('civ', { female: true, hair: 0xc8c8c8, age: 1, longHair: false, hairStyle: 'bun', shirt: 0x7a5a8a, jacket: 0x4a3a5a, jacketStyle: 'cardigan' }), anim: 'idle' }); old.yaw = Math.atan2(n.x, n.z);
          if (e.locked) { P.controlLocked = false; e.locked = false; } G.hud.fade(0, 0.6); e.say(old, 'rescued', true); e.reward(500, 40, 'Pulled a neighbour out'); e.news('fire_rescue');
          e.svc.injured(old); e.talk([[res, 'residentThanks']], { name: 'NEIGHBOUR' }).catch(() => {}); }, 1600); });
      } });
      await e.until(() => e.fires.every((f) => f.out), 220);
      chatter(e, crowd, 'fireOutCrowd', 4, 60); await e.wait(10);
      e.news('fire_out'); e.end(e.data.rescued ? 'rescued' : 'out');
    },
    auto(e) { const m = e.markers.find((q) => q.onUse && q.when()); if (m && e.t > 4) { G.events.goto(m.x, m.z); m.onUse(m); return true; } return true; } },

  // ------------------------------------------------------------------ a car that starts smoking, then burning, then goes up
  { id: 'carfire', name: 'Car on fire', w: 1, cd: 420, dry: true,
    stage: (o) => pave(o, { parkClear: 7 }),
    async run(e) {
      const sp = e.sp, po = M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, cp = behind(sp, po, 0), P = e.P;
      const car = e.car(pick(['calder', 'okami', 'mesa', 'vesta', 'cabbie']), cp.x, cp.z, sp.yaw, { hazard: true }); car.health = car.maxHealth * 0.24;
      const op = sp.at(sp.hw + 1.6, 3.5), owner = e.civ(op.x, op.z, { kind: pick(['civ', 'suit']), anim: 'phone' }); owner.yaw = yawTo(owner, car);
      const crowd = crowdAlong(e, sp, e.n(4, 2), { along: [-9, 9], face: car });
      chatter(e, [owner], 'carFireOwner', 6, 30); chatter(e, crowd, 'carFireCrowd', 6, 30);
      if (!(await e.arrive(80))) return e.end('missed');
      e.started = true; await e.wait(rand(4, 7));
      const f = e.fire(car.x, car.y + 0.9, car.z, 1.0, { follow: car, oy: 0.9, heat: 0.3, grow: 0.03, life: 160 }); f.keep = true; const t0 = e.t;
      owner.goTo(owner.x + sp.n.x * 3, owner.z + sp.n.z * 3, true, (p) => p.stand('phone', yawTo(p, car)), 1); e.say(owner, 'carFirePanic', true);
      e.svc.fire(f, rand(5, 9));
      e.prompt({ x: car.x + sp.n.x * 5, z: car.z + sp.n.z * 5, r: 5, text: 'Get everyone back!', when: () => !e.data.cleared && !f.out, use: () => { e.data.cleared = true; for (const p of [owner, ...crowd]) if (!p.dead) p.flee(car.x, car.z, 6); e.say(owner, 'carFireClear', true); e.reward(0, 10); } });
      await e.until(() => f.out || car.dead || (f.heat >= 0.98 && e.t - t0 > 36 && f.hosed <= 0), 90);
      if (!f.out && !car.exploded) { f.out = true; f.steam = 0.5; car.explode(); e.say(owner, 'carFireBoom', true); e.news('carfire_boom'); e.end('exploded'); for (const p of [owner, ...crowd]) if (!p.dead && dist2(p.x, p.z, car.x, car.z) > 9) p.stand('phone', yawTo(p, car)); }
      else { e.say(owner, 'carFireSaved', true); e.end('saved'); }
      await e.wait(12);
    },
    auto(e) { const m = e.markers.find((q) => q.onUse && q.when()); if (m) { G.events.goto(m.x, m.z); m.onUse(m); } return true; } },

  // ------------------------------------------------------------------ a drunk driver weaving down the road
  { id: 'drunk', name: 'Drunk driver', w: (c) => (c.hour >= 23 || c.hour < 4 ? 1.6 : 0.8), cd: 480, hours: [18, 5],
    stage: (o) => { const s = roadAhead(band2(o, { cls: [1, 2], min: 110, max: 210 }))[0]; return s ? sideOf(s, chance(0.6) ? -1 : 1) : null; },
    async run(e) {
      const sp = e.sp, P = e.P, lp = sp.lane;
      const c = e.drive(pick(['calder', 'mesa', 'okami', 'bulldog', 'vesta']), lp.x, lp.z, sp.yaw, { kind: 'club' });
      const A = sp.side > 0 ? sp.A : sp.B, dir = sp.side > 0 ? sp.dir : (sp.dir + 2) % 4; c.drv.mode = 'cruise'; c.drv.wps.length = 0; c.drv.startOn(A, dir, M.LANE_OFFSETS[sp.cls].length - 1); c.drv.speedMul = 1.12;
      const V = c.v, orig = c.drv.update.bind(c.drv); let stopped = false;
      c.drv.update = (dt) => { orig(dt); if (stopped || V.dead) return; V.steerIn = clamp(V.steerIn + Math.sin(e.t * 1.25) * 0.55 + Math.sin(e.t * 3.9) * 0.22, -1, 1); if (chance(dt * 0.3) && G.audio) G.audio.horn(V); };
      e.track = V; e.started = true; const hp0 = V.health;
      e.every(5, () => { if (dist2(V.x, V.z, P.x, P.z) < 28 && !stopped) e.say(c.ped, 'drunkDriver', true); });
      await e.until(() => V.dead || V.health < hp0 * 0.62 || (e.t > 10 && V.speed < 0.8) || dist2(V.x, V.z, P.x, P.z) > 280, 80);
      stopped = true; e.track = null;
      if (V.removed || dist2(V.x, V.z, P.x, P.z) > 280) return e.end('drove off');
      c.drv.halt(9999); V.hazard = true; const d = c.ped; await e.wait(1.5);
      if (!d.dead && d.vehicle) { d.leaveVehicle(1); d.stand('stagger'); e.after(1.2, () => { if (!d.dead) { d.setState('scripted'); d.idleAnim = 'sit'; } }); }
      e.say(d, 'drunkOut', true); chatter(e, [d], 'drunkOut', 6, 25);
      const rammed = V.lastHitBy === 'player';
      const u = summon(e, 'cruiser', V.x, V.z, { kind: 'cop', role: 'cop', faction: 'police', weapon: 'pistol' }, { owner: 'police', siren: true, lights: true, speed: 18 });
      if (u) { await e.until(() => u.here(), 50); u.drv.halt(9999); u.v.siren = false; const cop = u.ped; cop.leaveVehicle(1); cop.goTo(d.x + 1, d.z + 1, false, (p) => p.stand('talk', yawTo(p, d)), 1.2); await e.until(() => cop.state === 'stand' || cop.dead, 15); e.say(cop, 'copDrunk', true); await e.wait(4); e.say(d, 'drunkArrest', true); await e.wait(3); d.setState('stand'); depart(e, u.v, [cop, d]); }
      if (rammed) e.reward(250, 15, 'PVPD: dangerous driver stopped');
      e.news('drunk'); e.end(rammed ? 'stopped' : 'crashed');
    },
    auto(e) { const T = e.track; if (T && !T.removed && e.t > 2) { G.events.goto(T.x + 7, T.z + 7, true); T.damage(T.maxHealth * 0.45, 'player'); T.lastHitBy = 'player'; } return true; } },

  // ------------------------------------------------------------------ a street race blasting through the junction
  { id: 'race', name: 'Street race', big: true, w: 0.9, cd: 600, dist: ['AZURE', 'MIDTOWN', 'CROWN', 'EASTBROOK', 'IRONSIDE', 'DOCKS', 'NARROWS'], hours: [19, 5],
    stage(o) {
      const n = junc(o, { light: !o.near }); if (!n) return null;
      const opts = []; for (let D = 0; D < 4; D++) { const back = n.links[(D + 2) % 4], fwd = n.links[D]; if (!back || !fwd) continue; const n2 = M.nodes.get(fwd.to); if (!n2 || !n2.links[D] || n2.j >= 19) continue; opts.push(D); }
      if (!opts.length) return null; const D = pick(opts), d = M.DIRS[D];
      return { x: n.x, z: n.z, node: n, D, d, walk: { x: n.x, z: n.z } };
    },
    async run(e) {
      const { node: n, d } = e.sp, P = e.P, cls = Math.max(n.links[e.sp.D].cls, 1), offs = M.LANE_OFFSETS[cls], r = { x: -d.z, z: d.x };
      let en = n; for (let k = 0; k < 3 && en.links[e.sp.D]; k++) { const nx = M.nodes.get(en.links[e.sp.D].to); if (!nx || nx.j >= 19) break; en = nx; }
      const start = { x: n.x - d.x * 86, z: n.z - d.z * 86 }, end = { x: en.x - d.x * 14, z: en.z - d.z * 14 };
      const corner = { x: n.x - d.x * (n.hwH + n.hwV + 6) + r.x * (offs[offs.length - 1] + 5.5), z: n.z - d.z * (n.hwH + n.hwV + 6) + r.z * (offs[offs.length - 1] + 5.5) };
      const fans = gawkers(e, corner.x, corner.z, e.n(6, 3), { r: 2.2, kind: 'club', anims: ['wave', 'dance', 'phone', 'wave'] }); for (const f of fans) f.yaw = Math.atan2(-r.x, -r.z);
      chatter(e, fans, 'raceFans', 4, 40);
      const types = ['tempest', 'vireo', 'brigand', 'wasp'], racers = [];
      for (let k = 0; k < (e.lq ? 3 : 2); k++) { const lo = offs[k % offs.length] * (k < offs.length ? 1 : 1), p = { x: start.x + r.x * lo - d.x * k * 5, z: start.z + r.z * lo - d.z * k * 5 }; const q = e.drive(types[k], p.x, p.z, Math.atan2(d.x, d.z), { kind: 'club' }, { color: pick([0xe8b818, 0xd8241c, 0x18b8c8, 0x7a24c8, 0x101114]) }); q.drv.halt(9999); racers.push(q); }
      if (!(await e.arrive(140))) return e.end('missed');
      e.started = true; e.say(fans[0], 'raceStart', true); await e.wait(2.5);
      racers.forEach((q, k) => { const lo = offs[k % offs.length], pts = [{ x: n.x + r.x * lo, z: n.z + r.z * lo }, { x: end.x + r.x * lo, z: end.z + r.z * lo }]; q.drv.haltT = 0; q.drv.setRoute(pts, [40, 43, 38, 41][k]); q.drv.ignoreTraffic = true; });
      e.track = racers[0].v;
      let goal = null, won = false;
      e.on(() => racers.every((q) => q.v.removed || (q.v.x - n.x) * d.x + (q.v.z - n.z) * d.z > -20), () => {
        if (P.inVehicle && dist2(P.x, P.z, n.x, n.z) < 70) { goal = e.goal(end.x, end.z, { name: 'Finish', color: 0xff9a3d, r: 9 }); e.help('Floor it — <b>beat them to the flare</b>.', 4); e.engaged = true; }
        const last = racers[racers.length - 1]; if (!last.v.removed) pursuer(e, last.v, {});
      });
      e.on(() => goal && dist2(P.x, P.z, end.x, end.z) < 12, () => { const ahead = racers.filter((q) => !q.v.removed && (q.v.x - end.x) * d.x + (q.v.z - end.z) * d.z > -6).length; if (!ahead) { won = true; e.reward(1200, 25, 'Street race won'); e.toast('RACE WON', 'Nobody saw it. Everybody saw it.', '#ff9a3d'); } else e.toast('SECOND BEST', 'They were already there.', '#ff9a3d'); e.ungoal(goal); goal = null; e.data.done = true; });
      await e.until(() => e.data.done || racers.every((q) => q.v.removed || q.drv.wps.length === 0 || dist2(q.v.x, q.v.z, P.x, P.z) > 260), 60);
      e.track = null; e.news('race'); e.end(won ? 'won' : e.engaged ? 'lost' : 'passed');
      for (const q of racers) if (!q.v.removed && q.drv.wps.length === 0) getaway(q.v, q.drv, 500, 30);
    },
    auto(e) { if (e.markers.some((m) => m.style === 'pillar')) { const g = e.markers.find((m) => m.style === 'pillar'); G.events.goto(g.x, g.z, true); return true; } if (e.started && e.t > 4 && !e.data.placed) { e.data.placed = true; const n = e.sp.node; G.events.goto(n.x - e.sp.d.z * 6, n.z + e.sp.d.x * 6, true); } return true; } },

  // ------------------------------------------------------------------ a wedding convoy, horns going
  { id: 'wedding', name: 'Wedding convoy', w: 0.8, cd: 600, hours: [11, 22], dry: true,
    stage: (o) => { const s = roadAhead(band2(o, { cls: [1, 2], min: 120, max: 210, dot: 0.6 }))[0]; return s ? sideOf(s, -1) : null; },
    async run(e) {
      const sp = e.sp, P = e.P, h = heading(), far = farPoint(P.x - Math.sin(h) * 300, P.z - Math.cos(h) * 300, 60) || farPoint(sp.x, sp.z, 450);
      const cars = [];
      for (let k = 0; k < (e.lq ? 4 : 3); k++) {
        const p = behind(sp, M.LANE_OFFSETS[sp.cls][M.LANE_OFFSETS[sp.cls].length - 1], k * 10), q = e.drive(k === 0 ? 'vesta' : pick(['mesa', 'calder', 'vesta', 'okami']), p.x, p.z, sp.yaw, { kind: 'suit' }, { color: k === 0 ? 0xf4f4f0 : k === 1 ? 0xe8e8ec : pick([0x101114, 0x1a2848, 0xdcdde0]), lights: true, hazard: k === 0 });
        if (k === 0) { const bride = e.ride(q.v, { kind: 'civ', look: look('civ', { female: true, dress: true, shirt: 0xfafaf6, skirt: 0, longHair: true }) }); e.data.bride = bride; }
        else e.ride(q.v, { kind: chance(0.5) ? 'club' : 'civ' });
        const pts = laneRoute(q.v.x, q.v.z, far.x, far.z, 2.4); if (pts) { pts.shift(); q.drv.setRoute(pts, 9.5 - k * 0.1); }
        cars.push(q);
      }
      e.track = cars[0].v; e.started = true;
      e.every(0.55, () => { const q = pick(cars); if (!q.v.removed && dist2(q.v.x, q.v.z, P.x, P.z) < 150 && G.audio) G.audio.horn(q.v); });
      e.every(3.5, () => { const q = pick(cars); if (!q.v.removed && dist2(q.v.x, q.v.z, P.x, P.z) < 30) e.say(q.v.passengers[0] || q.ped, 'weddingCheer'); });
      e.on(() => P.inVehicle && P.vehicle.hornT > 0.12 && cars.some((q) => dist2(q.v.x, q.v.z, P.x, P.z) < 30), () => { e.engaged = true; e.say(cars[0].v.passengers[0] || cars[0].ped, 'weddingHonk', true); e.reward(50, 6, 'The father of the bride waves an envelope'); });
      e.on(() => cars.some((q) => q.v.lastHitBy === 'player' && q.v.health < q.v.maxHealth * 0.85), () => { const q = cars.find((c) => c.v.lastHitBy === 'player'); q.drv.halt(9999); const d = q.ped; if (d && !d.dead && d.vehicle) { d.leaveVehicle(1); d.attack(P); e.say(d, 'weddingRage', true); } e.data.rammed = true; });
      await e.until(() => cars.every((q) => q.v.removed || dist2(q.v.x, q.v.z, P.x, P.z) > 230 || q.drv.wps.length === 0), 120);
      e.track = null; e.end(e.data.rammed ? 'rammed' : e.engaged ? 'honked' : 'passed');
    },
    auto(e) { const q = e.track; if (q && !q.removed) { G.events.goto(q.x + 10, q.z + 10, true); G.player.vehicle.hornT = 0.25; } return true; } },

  // ------------------------------------------------------------------ a march against Meridian: signs, a megaphone, a line of officers
  { id: 'protest', name: 'Protest march', big: true, w: (c) => (c.has('glasstower') ? 1.5 : 1), cd: 900, when: (c) => c.has('threads'), dist: ['CROWN', 'MIDTOWN', 'NARROWS', 'EASTBROOK'], hours: [9, 19], dry: true,
    stage(o) {
      if (!o.near) for (const id of ['cityhall', 'meridian']) { const p = M.POI[id], P = G.player, d = dist2(p.front.x, p.front.z, P.x, P.z); if (d > 70 && d < 260 && !G.events.crowded(p.front.x, p.front.z, 80)) { const s = nearSeg(p.front.x + p.dir.x * 8, p.front.z + p.dir.z * 8); if (s) { const a = sideOf(s, 1), b = sideOf(s, -1); return dist2(a.walk.x, a.walk.z, p.front.x, p.front.z) < dist2(b.walk.x, b.walk.z, p.front.x, p.front.z) ? a : b; } } }
      return pave(o, { noSpecial: false });
    },
    async run(e) {
      const sp = e.sp, P = e.P, loopPts = [sp.at(sp.hw + 1.2, -15), sp.at(sp.hw + 1.2, 15), sp.at(sp.hw + 3, 15), sp.at(sp.hw + 3, -15)];
      const marchers = [];
      for (let k = 0; k < e.n(12, 6); k++) {
        const i = k % 4, t = (k / 4) % 1, a = loopPts[i], b = loopPts[(i + 1) % 4], x = a.x + (b.x - a.x) * rand(0, 1), z = a.z + (b.z - a.z) * rand(0, 1); void t;
        const p = e.civ(x, z, { kind: pick(['civ', 'poor', 'worker', 'civ', 'club']), anim: 'idle' }); p.walkSpeed = rand(1.0, 1.3); p._leg = (i + 1) % 4; marchers.push(p);
        if (k > 0) e.prop(PARTS_PLACARD(pick(SIGN_COLS)), p.x, p.z, 0, { follow: p, fo: { lx: -0.18, lz: 0.28 } });
      }
      const lead = marchers[0]; e.prop([['cone', 0, 1.35, 0.3, 0.18, 0.3, 0.18, 0xf0f0f0, 0, -Math.PI / 2]], lead.x, lead.z, 0, { follow: lead, fo: { lx: 0, lz: 0 } });
      const bk = sp.at(sp.hw + 3.6, 0), bucket = e.civ(bk.x, bk.z, { kind: 'civ', anim: 'hips' }); bucket.yaw = sp.faceYaw + Math.PI;
      e.prop([['cyl', 0, 0, 0, 0.32, 0.36, 0.32, 0xd8c028]], bk.x + sp.n.x * 0.5, bk.z + sp.n.z * 0.5);
      const cops = [-6, -2, 2, 6].slice(0, e.n(4, 2)).map((b) => { const p = sp.at(sp.hw - 0.6, b), c = e.cop(p.x, p.z, { kind: e.lq >= 1 ? 'swat' : 'cop', weapon: 'pistol', anim: 'arms' }); c.yaw = sp.faceYaw + Math.PI; return c; });
      const hk = sp.at(-(sp.hw + 2), 4), heck = e.civ(hk.x, hk.z, { kind: 'suit', anim: 'arms' }); heck.yaw = Math.atan2(sp.n.x, sp.n.z) + Math.PI;
      const S = G.story, cats = ['chant']; if (has('bluewall')) cats.push('chantBrandt'); if (has('glasstower') || has('honor')) cats.push('chantAldane'); if (has('finale') && S.flags.ending === 'redemption') cats.splice(0, cats.length, 'chantWin');
      e.every(0.5, () => { for (const p of marchers) { if (p.dead || p.state === 'flee' || p.state === 'cower') continue; if (p.state !== 'goto') { const q = loopPts[p._leg]; p.goTo(q.x + rand(-0.6, 0.6), q.z + rand(-0.6, 0.6), false, (m) => { m._leg = (m._leg + 1) % 4; m.setState('idle'); }, 0.9); } } });
      e.every(4.2, () => { if (e.near < 70 && !lead.dead) e.say(lead, pick(cats), true); });
      chatter(e, marchers.slice(1), 'marcher', 6, 40); chatter(e, cops, 'protestCop', 9, 30); chatter(e, [heck], 'protestHeckler', 8, 30);
      if (!(await e.arrive(110))) return e.end('missed');
      e.started = true;
      e.prompt({ obj: lead, r: 3, text: 'Chant along', when: () => !e.data.chanted, use: async () => { e.data.chanted = true; if (await e.act(6, 'wave', lead.x, lead.z)) { e.say(lead, 'protestThanks', true); e.reward(0, 10); } } });
      e.prompt({ obj: bucket, r: 2.2, text: 'Drop $50 in the tenants\' fund', when: () => !e.data.gave && P.money >= 50, use: () => { e.data.gave = true; G.economy.spend(50); e.say(bucket, 'protestDonate', true); e.reward(0, 15); } });
      await e.wait(rand(130, 160));
      e.say(lead, 'protestEnd', true); e.news(cats[cats.length - 1] === 'chantWin' ? 'protest_win' : 'protest'); e.end(e.data.chanted || e.data.gave ? 'joined' : 'marched');
    } },

  // ------------------------------------------------------------------ a film crew has closed half the street
  { id: 'film', name: 'Film shoot', big: true, w: 0.9, cd: 900, dist: ['AZURE', 'CROWN', 'MIDTOWN', 'VISTA', 'NARROWS', 'EASTBROOK'], dry: true,
    stage: (o) => pave(o, { parkClear: 10, noSpecial: true }),
    async run(e) {
      const sp = e.sp, P = e.P, po = M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, set = sp.at(po, 0);
      const car = e.car(pick(['vireo', 'tempest', 'brigand']), behind(sp, po, 4).x, behind(sp, po, 4).z, sp.yaw, { locked: true, color: pick([0xd8241c, 0x101114, 0xe8b818]) });
      for (const b of [-13, 13]) e.prop('closed', sp.at(po, b).x, sp.at(po, b).z, sp.yaw + Math.PI / 2);
      for (let b = -10; b <= 10; b += 4) e.prop('cone', sp.at(po - 1.9, b).x, sp.at(po - 1.9, b).z);
      for (const b of [-6.5, 6.5]) { const lp = sp.at(sp.hw + 1.6, b), y = M.groundHeight(lp.x, lp.z); e.prop('light', lp.x, lp.z, yawTo(lp, set)); const fx = lp.x + Math.sin(yawTo(lp, set)) * 0.35, fz = lp.z + Math.cos(yawTo(lp, set)) * 0.35; e.glow(fx, y + 2.85, fz, 0xfff4dc, 1.4); e.glow(fx, y + 2.8, fz, 0xffe8c0, 4.5); }
      const cam = sp.at(sp.hw + 0.9, -3.2); e.prop('camera', cam.x, cam.z, yawTo(cam, set));
      const crew = { dir: e.civ(sp.at(sp.hw + 2.6, -4.6).x, sp.at(sp.hw + 2.6, -4.6).z, { kind: 'civ', look: look('civ', { female: chance(0.4), glasses: 'shades', hat: 0x1a1a1a, hatStyle: 'beanie', jacket: 0x3a2a1c, jacketStyle: 'jacket' }), anim: 'point' }),
        op: e.civ(cam.x - Math.sin(yawTo(cam, set)) * 0.9, cam.z - Math.cos(yawTo(cam, set)) * 0.9, { kind: 'worker', look: VEST({ vest: 0x1a1a1a }), anim: 'idle' }),
        pa: e.civ(sp.at(sp.hw + 1.4, 11.5).x, sp.at(sp.hw + 1.4, 11.5).z, { kind: 'civ', look: VEST(), anim: 'wave' }) };
      crew.dir.yaw = yawTo(crew.dir, set); crew.op.yaw = yawTo(cam, set);
      const hero = e.civ(set.x + sp.along.x * 1.4, set.z + sp.along.z * 1.4, { kind: 'civ', look: look('civ', { female: false, jacket: 0x2a1a14, jacketStyle: 'jacket', shirt: 0xe8e8e8, beard: 'stubble', bulk: 1.08 }), anim: 'idle' });
      const vil = e.civ(set.x - sp.along.x * 1.4, set.z - sp.along.z * 1.4, { kind: 'suit', anim: 'idle' }); hero.yaw = yawTo(hero, vil); vil.yaw = yawTo(vil, hero);
      crowdAlong(e, sp, e.n(4, 2), { along: [14, 19], face: set });
      if (!(await e.arrive(100))) return e.end('missed');
      e.started = true; let ruined = 0, extra = false, acting = false;
      e.on(() => P.inVehicle && P.vehicle.speed > 5 && dist2(P.x, P.z, set.x, set.z) < 9, () => { e.say(crew.dir, 'directorRage', true); ruined++; for (const p of [hero, vil, crew.op]) if (!p.dead) p.flee(P.x, P.z, 4); });
      e.prompt({ obj: crew.pa, r: 2.4, text: 'Ask about being an extra', when: () => !extra && !acting, use: () => { extra = true; e.say(crew.pa, 'paExtra', true); const m = sp.at(sp.hw + 1.2, 2.5); G.events.goto(m.x, m.z); G.player.yaw = yawTo(m, set); } });
      e.every(1, () => { if (!acting && !extra && !P.inVehicle && dist2(P.x, P.z, crew.pa.x, crew.pa.z) < 6) e.say(crew.pa, 'paBlock'); });
      for (let take = 1; take <= 4 && ruined < 3; take++) {
        e.say(crew.dir, 'directorPlaces', true); hero.stand('idle', yawTo(hero, vil)); vil.stand('idle', yawTo(vil, hero)); await e.wait(3.2);
        e.say(crew.dir, 'directorAction', true); acting = true; hero.idleAnim = 'argue'; vil.idleAnim = 'point';
        let spoil = false; for (let k = 0; k < 3; k++) { e.say(k % 2 ? vil : hero, k % 2 ? 'actorVillain' : 'actorHero', true); await e.wait(2.6); if (!extra && !P.inVehicle && dist2(P.x, P.z, set.x, set.z) < 6.5) spoil = true; }
        acting = false; hero.idleAnim = 'idle'; vil.idleAnim = 'idle';
        if (spoil) { ruined++; e.say(crew.dir, 'directorRuined', true); } else e.say(crew.dir, extra ? 'directorExtra' : 'directorCut', true);
        if (extra && !e.data.paid) { e.data.paid = true; await e.wait(2); e.reward(150, 5, 'Day rate: background artist'); e.sys.flags.filmExtra = true; }
        await e.wait(4);
      }
      e.say(crew.dir, ruined >= 3 ? 'directorQuit' : 'directorWrap', true); await e.wait(4);
      e.news('film'); e.end(e.data.paid ? 'extra' : ruined ? 'ruined' : 'wrapped');
    },
    auto(e) { const m = e.markers.find((q) => q.onUse && q.when()); if (m) { G.events.goto(m.x + 1, m.z + 1); m.onUse(m); } return true; } },

  // ------------------------------------------------------------------ a night market under strings of bulbs
  { id: 'market', name: 'Night market', w: 0.9, cd: 900, dist: ['NARROWS', 'AZURE', 'MIDTOWN', 'EASTBROOK', 'CROWN'], hours: [19, 2], dry: true,
    stage: (o) => pave(o, { noSpecial: true, clear: 1.6 }),
    async run(e) {
      const sp = e.sp, P = e.P, foods = [['pupusas', 8, 'Pupusas'], ['dumplings', 7, 'Dumplings'], ['tacos al pastor', 6, 'Tacos'], ['grilled corn', 5, 'Elote'], ['churros', 4, 'Churros']].sort(() => Math.random() - 0.5).slice(0, 3);
      const stalls = [];
      foods.forEach((f, k) => { const b = (k - 1) * 4.2, s = sp.at(sp.hw + 3.0, b); e.prop(PARTS_STALL(pick([0xd03a2a, 0x2a7ad0, 0xe8b818, 0x3aa86a])), s.x, s.z, sp.faceYaw); const vp = sp.at(sp.hw + 3.7, b), v = e.civ(vp.x, vp.z, { kind: pick(['civ', 'poor']), anim: 'talk' }); v.yaw = sp.faceYaw; stalls.push({ f, v, at: sp.at(sp.hw + 1.4, b) }); });
      e.string(sp.at(sp.hw + 2.2, -8), sp.at(sp.hw + 2.2, 8)) ; e.string(sp.at(sp.hw + 3.8, -8), sp.at(sp.hw + 3.8, 8));
      const shop = []; for (let k = 0; k < e.n(9, 4); k++) { const b = rand(-7, 7), p = sp.at(rand(sp.hw + 0.4, sp.hw + 1.6), b), c = e.civ(p.x, p.z, { kind: pick(['civ', 'club', 'poor', 'civ']), anim: pick(['idle', 'talk', 'phone', 'idle']) }); c.yaw = chance(0.6) ? sp.faceYaw + Math.PI : rand(0, 6.28); shop.push(c); }
      const gp = sp.at(sp.hw + 3.2, 4.2); e.every(0.3, () => { if (G.particles && e.near < 80) G.particles.spawn('smoke', gp.x + rand(-0.4, 0.4), M.groundHeight(gp.x, gp.z) + 2.4, gp.z + rand(-0.4, 0.4), rand(-0.2, 0.2), rand(0.8, 1.4), rand(-0.2, 0.2), 0.8); });
      chatter(e, stalls.map((s) => s.v), 'vendor', 4.5, 42); chatter(e, shop, 'marketChat', 6, 36);
      if (!(await e.arrive(90))) return e.end('missed');
      e.started = true;
      for (const s of stalls) e.prompt({ x: s.at.x, z: s.at.z, r: 1.7, text: `Buy ${s.f[0]} — $${s.f[1]}`, when: () => P.money >= s.f[1], use: () => { if (P.health >= P.maxHealth) { G.hud.help('You\'re not hungry. Your eyes are, but you\'re not.', 3); return; } G.economy.spend(s.f[1]); P.heal(30); e.say(s.v, 'vendorThanks', true); if (G.audio) G.audio.play('drink', 0.5); e.data.ate = (e.data.ate || 0) + 1; } });
      await e.until(() => e.near > 150, 260);
      e.end(e.data.ate ? 'ate' : 'browsed');
    },
    auto(e) { const P = G.player; P.health = 40; const m = e.markers.find((q) => q.onUse && q.when()); if (m && !e.data.ate) { G.events.goto(m.x, m.z); m.onUse(m); } else if (e.data.ate) G.events.goto(e.x + 200, e.z + 200); return true; } },

  // ------------------------------------------------------------------ a fun run has the road closed
  { id: 'funrun', name: 'Fun run', big: true, w: 0.8, cd: 1200, dist: ['CROWN', 'AZURE', 'VISTA', 'MIDTOWN', 'EASTBROOK'], hours: [7, 12], dry: true,
    stage: (o) => { const s = roadAhead(band2(o, { cls: [1, 2], ts: [0.5] }))[0]; return s ? sideOf(s, 1) : null; },
    async run(e) {
      const sp = e.sp, P = e.P, A = sp.A, B = sp.B, d = sp.d, hw = sp.hw, mA = (A.isX ? (sp.dir % 2 === 0 ? A.hwH : A.hwV) : 0) + 10, mB = (B.isX ? (sp.dir % 2 === 0 ? B.hwH : B.hwV) : 0) + 10;
      const a = { x: A.x + d.x * mA, z: A.z + d.z * mA }, b = { x: B.x - d.x * mB, z: B.z - d.z * mB }, r = { x: -d.z, z: d.x };
      for (const [p, s] of [[a, 1], [b, -1]]) for (let k = -1; k <= 1; k++) { const o = k * (hw * 0.62); e.prop('closed', p.x + r.x * o - d.x * s * 0.6, p.z + r.z * o - d.z * s * 0.6, Math.atan2(r.x, r.z)); }
      closure(e, a, b, hw);
      const marsh = [a, b].map((p, k) => { const c = e.civ(p.x + r.x * (hw + 1.5), p.z + r.z * (hw + 1.5), { kind: 'worker', look: VEST(), anim: 'wave' }); c.yaw = Math.atan2(d.x * (k ? 1 : -1), d.z * (k ? 1 : -1)); return c; });
      const mid = sp.at(hw + 1.6, 0); e.prop('table', mid.x, mid.z, sp.yaw); for (const s of [-0.8, 0.8]) { const v = e.civ(mid.x + sp.n.x * -0.9 + d.x * s, mid.z + sp.n.z * -0.9 + d.z * s, { kind: 'civ', look: VEST({ female: chance(0.5) }), anim: 'idle' }); v.yaw = Math.atan2(-sp.n.x, -sp.n.z); }
      const fans = [...crowdAlong(e, sp, e.n(3, 2), { along: [-18, -10], anims: ['wave', 'wave', 'phone'], yaw: Math.atan2(-sp.n.x, -sp.n.z) }), ...crowdAlong(e, sp, e.n(3, 1), { off: [-(hw + 3), -(hw + 0.8)], along: [8, 16], anims: ['wave', 'phone'], yaw: Math.atan2(sp.n.x, sp.n.z) })];
      chatter(e, fans, 'runCheer', 4, 50); chatter(e, marsh, 'marshal', 7, 25);
      const runners = []; let made = 0;
      e.every(1.6, () => {
        for (let i = runners.length - 1; i >= 0; i--) { const q = runners[i]; if (q.removed || q.dead || q.state === 'flee') { runners.splice(i, 1); continue; } if (q.state === 'stand' || q.state === 'walk') { runners.splice(i, 1); G.peds.remove(q); } }
        if (runners.length >= e.n(12, 5) || e.data.over) return;
        const o = rand(-hw + 1.2, hw - 1.2), p = { x: a.x + r.x * o + d.x * 2, z: a.z + r.z * o + d.z * 2 }, q = e.civ(p.x, p.z, { kind: 'civ', look: RUNNER() }); q.runSpeed = rand(3.0, 4.2); q.jog = true; q.temper = 'normal';
        q.goTo(b.x + r.x * o, b.z + r.z * o, true, (m) => m.setState('stand'), 1.2); runners.push(q); made++; if (chance(0.12)) e.say(q, 'runner');
      });
      if (!(await e.arrive(120))) return e.end('missed');
      e.started = true;
      let joined = false;
      e.prompt({ x: a.x + r.x * (hw + 1), z: a.z + r.z * (hw + 1), r: 3, text: 'Join the Meridian 5K (last mile)', when: () => !joined, use: () => { joined = true; e.data.goal = e.goal(b.x, b.z, { car: false, r: 4, name: 'Finish line', color: 0x9fe38a }); e.data.t0 = e.t; e.help('Run to the <b>finish line</b>. No cars. No shortcuts. Probably.', 4); } });
      e.on(() => joined && dist2(P.x, P.z, b.x, b.z) < 5 && !P.inVehicle, () => { e.ungoal(e.data.goal); const t = e.t - e.data.t0; e.say(marsh[1], 'marshalFinish', true); e.reward(100, 10, `Finisher's medal · ${t.toFixed(0)} s`); e.data.finished = true; });
      await e.wait(rand(120, 150)); e.data.over = true; await e.until(() => runners.every((q) => q.removed || q.dead), 30);
      e.end(e.data.finished ? 'finished' : 'watched');
    },
    auto(e) { const m = e.markers.find((q) => q.onUse && q.when()); if (m && !e.data.goal) { G.events.goto(m.x, m.z); m.onUse(m); return true; } const g = e.data.goal; if (g && !e.data.finished) G.events.goto(g.x, g.z); return true; } },

  // ------------------------------------------------------------------ a celebrity, a paparazzi swarm, and a way out
  { id: 'celeb', name: 'Paparazzi', w: 0.8, cd: 900, dist: ['AZURE', 'CROWN', 'VISTA', 'MIDTOWN'], hours: [10, 3],
    stage: (o) => pave(o, { parkClear: 8 }),
    async run(e) {
      const sp = e.sp, P = e.P, po = M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, lp = sp.at(sp.hw + 2.6, 0);
      const lux = e.civ(lp.x, lp.z, { kind: 'club', look: look('club', { female: true, glasses: 'shades', shirt: 0xf8f8f8, dress: true, longHair: true, hairStyle: 'long', hair: 0xe8d070, lips: 0xc81c3a, height: 1.0 }), anim: 'idle' }); lux.yaw = Math.atan2(-sp.n.x, -sp.n.z); lux.name = 'Lux Marlowe';
      const bg = e.civ(lp.x + sp.d.x * 1.1, lp.z + sp.d.z * 1.1, { kind: 'suit', look: look('suit', { female: false, bulk: 1.3, glasses: 'shades' }), anim: 'arms' }); bg.yaw = lux.yaw;
      const cp = behind(sp, po, -2), car = e.drive('vesta', cp.x, cp.z, sp.yaw, { kind: 'suit' }, { parked: true, color: 0x0e0f12 }); car.drv.halt(9999);
      const paps = []; for (let k = 0; k < e.n(5, 3); k++) { const a = -0.9 + k * (1.8 / 4), x = lp.x - sp.n.x * 2.6 * Math.cos(a) + sp.d.x * 2.6 * Math.sin(a), z = lp.z - sp.n.z * 2.6 * Math.cos(a) + sp.d.z * 2.6 * Math.sin(a); const p = e.civ(x, z, { kind: 'civ', anim: 'phone', look: look('civ', { female: chance(0.3), pack: 0x2a2a30 }) }); p.yaw = yawTo(p, lux); paps.push(p); }
      e.every(0.3, () => { if (!G.particles || e.near > 70) return; const p = pick(paps); if (p.dead || p.removed || p.vehicle) return; G.particles.spawn('flash', p.x + Math.sin(p.yaw) * 0.4, p.y + 1.6, p.z + Math.cos(p.yaw) * 0.4, 0, 0, 0, 1.4); if (chance(0.15)) G.particles.flash(p.x, p.y + 1.8, p.z, 40, 0.06, 0xffffff, 14); });
      e.every(0.6, () => { for (const p of paps) if (!p.dead && !p.vehicle && p.state !== 'flee' && p.state !== 'goto' && !lux.vehicle) { if (dist2(p.x, p.z, lux.x, lux.z) > 3.5) p.goTo(lux.x + rand(-2.4, 2.4), lux.z + rand(-2.4, 2.4), false, (q) => q.stand('phone', yawTo(q, lux)), 1.4); else p.yaw = yawTo(p, lux); } });
      chatter(e, paps, 'paps', 2.6, 40); chatter(e, [bg], 'bodyguard', 7, 25);
      if (!(await e.arrive(75))) return e.end('missed');
      e.started = true; await e.wait(3); e.say(lux, 'luxHelp', true);
      let ride = false;
      e.prompt({ obj: lux, r: 9, car: 'only', text: 'Get Lux Marlowe out of here', when: () => !ride, use: () => { ride = true; board(lux); e.track = lux; e.say(lux, 'luxIn', true); } });
      await e.until(() => ride, 14);
      // the bikes
      const bikes = [];
      for (let k = 0; k < (e.lq ? 2 : 1); k++) { const bp2 = behind(sp, po, 8 + k * 3), q = e.drive('wasp', bp2.x, bp2.z, sp.yaw, { kind: 'civ', look: look('civ', { female: false }) }, { color: pick([0x101114, 0xe8e8ea]) }); q.drv.halt(1 + k); bikes.push(q); }
      for (const p of paps.slice(0, 2)) G.peds.remove(p);
      if (ride) {
        const dst = [M.POI.elysium, M.POI.safe3, M.POI.cloth2, M.POI.lotus, M.POI.safe4, M.POI.cloth1].sort((x, y) => Math.abs(dist2(x.park.x, x.park.z, P.x, P.z) - 650) - Math.abs(dist2(y.park.x, y.park.z, P.x, P.z) - 650))[0];
        const g = e.goal(dst.park.x, dst.park.z, { name: 'Somewhere they can\'t follow' }); for (const q of bikes) { q.drv.mode = 'pursuit'; q.drv.pursue(P.vehicle); }
        e.talk([[lux, 'luxRide'], ['VINCENT', 'vinLux'], [lux, 'luxRide'], ['VINCENT', 'vinLux'], [lux, 'luxRide']], { name: 'LUX MARLOWE', color: '#ff8ad8' }).catch(() => {});
        await e.until(() => stoppedNear(dst.park.x, dst.park.z, 10) || lux.dead || !lux.vehicle, 300);
        e.ungoal(g);
        if (lux.vehicle && !lux.dead) { alight(lux); e.say(lux, 'luxThanks', true); e.reward(2500, 20, 'Lux Marlowe tips like a star'); lux.goTo(dst.door.x, dst.door.z, false, (p) => { if (!p.removed) G.peds.remove(p); }, 1.4); e.news('celeb_ride'); e.end('rescued'); }
        else e.end('lost');
      } else {
        lux.goTo(car.v.x, car.v.z, false, (p) => p.enterVehicle(car.v, 1), 2.4); bg.goTo(car.v.x, car.v.z, false, (p) => p.enterVehicle(car.v, 2), 2.6);
        await e.until(() => lux.vehicle || lux.dead, 12); car.drv.haltT = 0; car.v.parked = false; getaway(car.v, car.drv, 500, 22, false); e.track = car.v;
        for (const q of bikes) { q.drv.mode = 'pursuit'; q.drv.pursue(car.v); }
        await e.until(() => dist2(car.v.x, car.v.z, P.x, P.z) > 220, 70); e.track = null; e.news('celeb'); e.end('drove off');
      }
    },
    auto(e) { const m = e.markers.find((q) => q.when() && /Lux/.test(q.prompt)); if (m) { G.events.goto(m.x + 3, m.z + 3, true); m.onUse(m); return true; } const g = e.markers.find((q) => q.style === 'pillar'); if (g) { G.events.goto(g.x, g.z, true); return true; } return true; } },

  // ------------------------------------------------------------------ a transformer blows and the district goes dark
  { id: 'outage', name: 'Blackout', big: true, w: 0.8, cd: 1200, hours: [19, 5],
    stage: (o) => pave(o, { noSpecial: true }),
    async run(e) {
      const sp = e.sp, P = e.P, pole = sp.at(sp.hw + 0.5, 2), gy = M.groundHeight(pole.x, pole.z);
      e.prop([['cyl', 0, 0, 0, 0.28, 8, 0.28, 0x5a4a3a], ['box', 0, 6.6, 0.3, 0.9, 1.1, 0.7, 0x6a7068], ['box', 0, 7.6, 0, 2.2, 0.12, 0.12, 0x4a3a2a]], pole.x, pole.z, sp.yaw);
      const box = sp.at(sp.hw + 1.6, 3.4); e.prop('junction', box.x, box.z, sp.faceYaw);
      const res = []; for (let k = 0; k < e.n(5, 3); k++) { const p = sp.at(rand(sp.hw + 0.6, sp.hw + 3.4), rand(-12, 12)); const c = e.civ(p.x, p.z, { kind: pick(['civ', 'poor']), anim: 'idle' }); c.yaw = rand(0, 6.28); res.push(c); }
      if (!(await e.arrive(110))) return e.end('missed');
      e.started = true;
      if (G.particles) { G.particles.burst('spark', pole.x, gy + 6.8, pole.z, 50, 8); G.particles.flash(pole.x, gy + 6.8, pole.z, 900, 0.3, 0x9ad0ff, 60); G.particles.burst('smoke', pole.x, gy + 6.8, pole.z, 6, 2); }
      if (G.audio) { G.audio.playAt('metalCrash', pole.x, gy + 6, pole.z, 1); G.audio.playAt('glass', pole.x, gy + 6, pole.z, 0.6); }
      const R = 190; e.fx.blackout(pole.x - R, pole.z - R, pole.x + R, pole.z + R); e.onCleanup = () => e.fx.lightsOn(); let on = false;
      const torches = res.map((c) => ({ c, g: e.glow(c.x, c.y + 1.3, c.z, 0xf4f8ff, 0.9) }));
      for (const t of torches) t.c.stand('phone', t.c.yaw);
      e.every(0.05, () => { for (const t of torches) { if (!t.g || t.c.removed) continue; const c = t.c; e.fx.glowMove(t.g, c.x + Math.sin(c.yaw) * 0.45, c.y + 1.35, c.z + Math.cos(c.yaw) * 0.45); e.fx.glowScale(t.g, on ? 0 : 1); } });
      e.every(2.6, () => { if (on) return; const d = G.traffic.drivers.find((q) => !q.v._ev && dist2(q.v.x, q.v.z, P.x, P.z) < 90); if (d && G.audio) G.audio.horn(d.v); });
      chatter(e, res, 'outage', 5, 50);
      const fix = () => { if (on) return; on = true; e.fx.lightsOn(); e.say(pick(res), 'outageFixed', true); if (G.audio) G.audio.playAt('metalHit', box.x, gy + 1, box.z, 0.6); };
      e.prompt({ x: box.x, z: box.z, r: 1.8, text: 'Reset the breaker', when: () => !on, use: async () => { if (await e.act(5, 'kneel', box.x, box.z, 'repair')) { fix(); e.reward(0, 15); e.data.fixed = true; e.talk([['VINCENT', 'vinOutage']]).catch(() => {}); } } });
      await e.wait(40);
      if (!on) { const u = summon(e, 'packrat', box.x, box.z, { kind: 'worker', look: VEST({ vest: 0xe07a20 }) }, { color: 0xe07a20, speed: 14, lights: true });
        if (u) { await e.until(() => u.here() || on, 50); u.drv.halt(9999); const w = u.ped; if (w.vehicle) w.leaveVehicle(1); if (!on) { w.goTo(box.x + sp.n.x * 0.9, box.z + sp.n.z * 0.9, false, (p) => p.stand('kneel', yawTo(p, box)), 0.8); e.say(w, 'utilityGuy', true); await e.until(() => on, 22); fix(); } e.after(8, () => depart(e, u.v, [w])); } else { await e.wait(20); fix(); } }
      await e.wait(12); e.news('outage'); e.end(e.data.fixed ? 'fixed' : 'restored');
    },
    auto(e) { const m = e.markers.find((q) => q.onUse && q.when()); if (m && e.t > 3) { G.events.goto(m.x, m.z); m.onUse(m); } return true; } },

  // ------------------------------------------------------------------ a burst water main turns the street into a river
  { id: 'watermain', name: 'Burst main', w: (c) => (c.hour > 10 && c.hour < 18 ? 1.1 : 0.6), cd: 900,
    stage: (o) => pave(o, { roadClear: 8 }),
    async run(e) {
      const sp = e.sp, P = e.P, gz = sp.at(sp.hw - 1.0, 0), gy = M.groundHeight(gz.x, gz.z);
      e.prop('hydrant', gz.x, gz.z); for (const [o, b] of [[-1.8, -2], [-1.8, 2], [1.5, -2.6], [1.5, 2.6]]) e.prop('cone', gz.x + sp.n.x * o + sp.d.x * b, gz.z + sp.n.z * o + sp.d.z * b);
      const pud = e.fx.puddle((sp.road.x + gz.x) / 2, (sp.road.z + gz.z) / 2, sp.hw * 2.2, 30, sp.yaw); e.onCleanup = () => e.fx.unpuddle(pud);
      let flowing = true;
      e.every(1 / (e.lq === 0 ? 14 : e.lq === 1 ? 32 : 48), () => { if (!flowing || !G.particles || e.near > 140) return; G.particles.spawn('water', gz.x + rand(-0.15, 0.15), gy + 0.5, gz.z + rand(-0.15, 0.15), rand(-1.4, 1.4), rand(9, 13.5), rand(-1.4, 1.4)); if (chance(0.25)) G.particles.spawn('mist', gz.x + rand(-1.5, 1.5), gy + rand(1, 6), gz.z + rand(-1.5, 1.5), rand(-1, 1), 0.8, rand(-1, 1)); });
      e.every(0.2, () => { for (const v of G.vehicles.list) { if (v.speed < 5 || Math.abs((v.x - pud.x) * sp.d.x + (v.z - pud.z) * sp.d.z) > 15 || Math.abs((v.x - pud.x) * sp.n.x + (v.z - pud.z) * sp.n.z) > sp.hw * 1.1) continue; v.vx *= 0.95; v.vz *= 0.95; if (G.particles) G.particles.burst('splash', v.x + rand(-1, 1), M.WATER_Y + 0.7, v.z + rand(-1, 1), 4, 4); } });
      const kids = []; for (let k = 0; k < e.n(5, 3); k++) { const p = sp.at(sp.hw + rand(0.5, 2.2), rand(-5, 5)), c = e.civ(p.x, p.z, { kind: pick(['civ', 'poor', 'beach', 'club']), anim: pick(['dance', 'idle', 'phone', 'dance']) }); c.yaw = yawTo(c, gz); kids.push(c); }
      chatter(e, kids, 'waterFun', 5, 35);
      const valve = sp.at(sp.hw + 2.4, -5); e.prop('junction', valve.x, valve.z, sp.faceYaw);
      if (!(await e.arrive(90))) return e.end('missed');
      e.started = true;
      const stop = () => { if (!flowing) return; flowing = false; e.fx.unpuddle(pud); e.say(pick(kids), 'waterStop', true); };
      e.prompt({ x: valve.x, z: valve.z, r: 1.8, text: 'Shut the valve', when: () => flowing, use: async () => { if (await e.act(4, 'kneel', valve.x, valve.z, 'repair')) { stop(); e.reward(0, 10); e.data.shut = true; } } });
      await e.until(() => !flowing, 30);
      if (flowing) { const u = summon(e, 'packrat', valve.x, valve.z, { kind: 'worker', look: VEST({ vest: 0x2a6ad8 }) }, { color: 0x26467a, speed: 14 });
        if (u) { await e.until(() => u.here() || !flowing, 45); u.drv.halt(9999); const w = u.ped; if (w.vehicle) w.leaveVehicle(1); if (flowing) { w.goTo(valve.x + sp.n.x * 0.9, valve.z + sp.n.z * 0.9, false, (p) => p.stand('kneel', yawTo(p, valve)), 0.8); e.say(w, 'waterCrew', true); await e.until(() => !flowing, 20); stop(); } e.after(8, () => depart(e, u.v, [w])); } else { await e.wait(15); stop(); } }
      await e.wait(14); e.end(e.data.shut ? 'shut' : 'fixed');
    },
    auto(e) { const m = e.markers.find((q) => q.onUse && q.when()); if (m) { G.events.goto(m.x, m.z); m.onUse(m); } return true; } },

  // ------------------------------------------------------------------ a block party: speakers, a grill, the whole street dancing
  { id: 'party', name: 'Block party', w: 0.9, cd: 900, dist: ['NARROWS', 'EASTBROOK', 'MIDTOWN', 'IRONSIDE', 'AZURE'], hours: [13, 24], dry: true,
    stage: (o) => pave(o, { noSpecial: true }),
    async run(e) {
      const sp = e.sp, P = e.P, sk = sp.at(sp.hw + 3.4, -6), dj = sp.at(sp.hw + 3.2, -3.4), gr = sp.at(sp.hw + 3.2, 5.5);
      e.prop('speakers', sk.x, sk.z, Math.atan2(sp.d.x, sp.d.z)); e.prop('booth', dj.x, dj.z, sp.faceYaw); e.prop('grill', gr.x, gr.z, sp.faceYaw); e.prop('table', sp.at(sp.hw + 3.3, 2).x, sp.at(sp.hw + 3.3, 2).z, sp.yaw); e.prop('crate', sp.at(sp.hw + 3.5, 8).x, sp.at(sp.hw + 3.5, 8).z, 0.3);
      e.string(sp.at(sp.hw + 1.5, -9), sp.at(sp.hw + 1.5, 9), 12, 4.0); e.string(sp.at(-sp.hw + 0.5, -6), sp.at(sp.hw + 3.8, 6), 12, 4.6);
      const djp = e.civ(dj.x + sp.n.x * -0.7, dj.z + sp.n.z * -0.7, { kind: 'club', anim: 'dance' }); djp.yaw = sp.faceYaw;
      const cook = e.civ(gr.x + sp.n.x * -0.8, gr.z + sp.n.z * -0.8, { kind: 'civ', anim: 'idle', look: look('civ', { apron: 0xf0f0f0 }) }); cook.yaw = sp.faceYaw;
      const crowd = []; for (let k = 0; k < e.n(11, 5); k++) { const p = sp.at(rand(sp.hw - 1, sp.hw + 2.6), rand(-5, 5)), c = e.civ(p.x, p.z, { kind: pick(['civ', 'poor', 'club', 'civ']), anim: chance(0.7) ? 'dance' : pick(['talk', 'idle', 'phone']) }); c.yaw = rand(0, 6.28); crowd.push(c); }
      e.every(0.3, () => { if (G.particles && e.near < 80) G.particles.spawn('smoke', gr.x + rand(-0.3, 0.3), M.groundHeight(gr.x, gr.z) + 1.2, gr.z + rand(-0.3, 0.3), rand(-0.2, 0.2), rand(0.8, 1.4), rand(-0.2, 0.2), 0.9); });
      let vol = 1; const A = G.audio, beat = 60 / 98 / 2; let bn = 0;
      e.every(beat, () => { if (!A || !A.ready || !A.kick || e.near > 75 || G.paused) return; const v = clamp(1 - e.near / 75, 0, 1) * 0.55 * vol, t = A.ctx.currentTime + 0.02; if (bn % 2 === 0) A.kick(t, v); else if (A.hat) A.hat(t, v * 0.5, false); if (bn % 8 === 4 && A.clap) A.clap(t, v * 0.6); bn++; });
      chatter(e, crowd, 'party', 5, 35); chatter(e, [djp], 'djLine', 9, 40);
      if (!(await e.arrive(90))) return e.end('missed');
      e.started = true;
      const mid = sp.at(sp.hw + 1, 0);
      e.prompt({ x: mid.x, z: mid.z, r: 3.2, text: 'Dance', when: () => !e.data.danced, use: async () => { e.data.danced = true; if (await e.act(8, 'dance')) { e.say(pick(crowd), 'partyCheer', true); P.heal(40); e.reward(0, 8); e.talk([[cook, 'partyPlate']], { name: 'UNCLE RAY' }).catch(() => {}); } } });
      await e.wait(rand(60, 80));
      if (G.sky.hour >= 21 || G.sky.hour < 4 || chance(0.4)) {
        const u = summon(e, 'cruiser', mid.x, mid.z, { kind: 'cop', role: 'cop', faction: 'police', weapon: 'pistol' }, { owner: 'police', siren: false, lights: true, speed: 13 });
        if (u) { await e.until(() => u.here(), 45); u.drv.halt(9999); const c = u.ped; if (c.vehicle) c.leaveVehicle(1); c.goTo(mid.x - sp.n.x * 1.2, mid.z - sp.n.z * 1.2, false, (p) => p.stand('talk', yawTo(p, djp)), 1.2); await e.until(() => c.state === 'stand' || c.dead, 15); e.say(c, 'copNoise', true); await e.wait(3); e.say(pick(crowd), 'partyGroan', true); vol = 0.4; await e.wait(8); depart(e, u.v, [c]); }
      }
      await e.wait(rand(40, 60)); e.end(e.data.danced ? 'danced' : 'partied');
    },
    auto(e) { const m = e.markers.find((q) => q.onUse && q.when()); if (m) { G.events.goto(m.x, m.z); m.onUse(m); } return true; } },

  // ------------------------------------------------------------------ an ice-cream van by day, a taco truck by night, with a queue
  { id: 'foodtruck', name: 'Food truck', w: 1, cd: 420,
    stage: (o) => pave(o, { parkClear: 8 }),
    async run(e) {
      const sp = e.sp, P = e.P, h = G.sky.hour, taco = h >= 18 || h < 9, po = M.PARK_OFFSET[sp.cls] || sp.hw - 1.4, tp = behind(sp, po, 0);
      const truck = e.car('packrat', tp.x, tp.z, sp.yaw, { color: taco ? 0xe8a020 : 0xf2c4d4 });
      const win = { x: truck.x + sp.n.x * (truck.hw + 0.05), z: truck.z + sp.n.z * (truck.hw + 0.05) };
      e.prop('awning', win.x, win.z, sp.faceYaw, {}); e.glow(win.x + sp.n.x * 0.2, M.groundHeight(win.x, win.z) + 1.9, win.z + sp.n.z * 0.2, taco ? 0xffd27a : 0xffe6f0, 1.6);
      const vendor = e.civ(win.x + sp.n.x * 0.6, win.z + sp.n.z * 0.6, { kind: 'civ', anim: 'talk', look: look('civ', { apron: 0xf4f4f4 }) }); vendor.yaw = Math.atan2(-sp.n.x, -sp.n.z) + Math.PI;
      const slot = (k) => ({ x: win.x + sp.n.x * 1.6 + sp.along.x * (1.4 + k * 1.05), z: win.z + sp.n.z * 1.6 + sp.along.z * (1.4 + k * 1.05) });
      const q = []; for (let k = 0; k < e.n(5, 3); k++) { const s = slot(k), c = e.civ(s.x, s.z, { kind: pick(['civ', 'poor', 'club', 'worker', 'suit']), anim: pick(['idle', 'phone', 'idle']) }); c.yaw = Math.atan2(-sp.along.x, -sp.along.z); q.push(c); }
      chatter(e, q, 'queue', 6, 25); chatter(e, [vendor], taco ? 'vendorTaco' : 'vendorIce', 7, 30);
      const A = G.audio;
      if (!taco) e.every(14, () => { if (!A || !A.ready || !A.keys || e.near > 70) return; const v = clamp(1 - e.near / 70, 0, 1) * 0.5, t = A.ctx.currentTime + 0.05; [76, 79, 84, 79, 76, 72, 74, 76].forEach((n, i) => A.keys(t + i * 0.19, [n], 0.28, v)); });
      e.every(rand(6, 8), () => { const f = q[0]; if (!f || f.dead || f.removed) { q.shift(); return; } q.shift(); f.persist = false; f.block = null; f.setState('walk'); q.forEach((c, k) => { if (!c.dead) { const s = slot(k); c.goTo(s.x, s.z, false, (p) => p.stand(p.idleAnim || 'idle', Math.atan2(-sp.along.x, -sp.along.z)), 0.4); } }); if (chance(0.6) && q.length < e.n(5, 3)) { const s = slot(q.length + 6), c = e.civ(s.x, s.z, { kind: pick(['civ', 'poor', 'club']) }); const s2 = slot(q.length); c.goTo(s2.x, s2.z, false, (p) => p.stand('idle', Math.atan2(-sp.along.x, -sp.along.z)), 0.4); q.push(c); } });
      if (!(await e.arrive(80))) return e.end('missed');
      e.started = true;
      const price = taco ? 6 : 4;
      e.prompt({ x: win.x + sp.n.x * 1.2, z: win.z + sp.n.z * 1.2, r: 1.8, text: taco ? `Buy tacos — $${price}` : `Buy a choc ice — $${price}`, when: () => P.money >= price, use: () => { if (P.health >= P.maxHealth && e.data.ate) { G.hud.help('One\'s enough. Probably.', 3); return; } G.economy.spend(price); P.heal(25); e.data.ate = true; e.say(vendor, 'vendorTruckThanks', true); if (q.length > 1 && chance(0.6)) e.say(q[0], 'cutLine', true); } });
      await e.until(() => e.near > 140, 170);
      e.end(e.data.ate ? 'ate' : 'queued');
    },
    auto(e) { G.player.health = 50; const m = e.markers.find((q) => q.onUse && q.when()); if (m && !e.data.ate) { G.events.goto(m.x, m.z); m.onUse(m); } else if (e.data.ate) G.events.goto(e.x + 200, e.z + 200); return true; } },

  // ------------------------------------------------------------------ fireworks over Azure Beach
  { id: 'fireworks', name: 'Fireworks', w: 0.7, cd: 1200, dist: ['AZURE'], hours: [20, 1], dry: true,
    stage(o) { const sp = pave(o, { noSpecial: true }); if (!sp) return null; if (!o.near && sp.walk.x > 420) return null; return sp; },
    async run(e) {
      const sp = e.sp, P = e.P, lx = Math.min(-80, sp.walk.x - 140), lz = sp.walk.z;
      const crowd = crowdAlong(e, sp, e.n(8, 4), { along: [-10, 10], anims: ['wave', 'phone', 'idle', 'arms', 'phone'], face: { x: lx, z: lz } });
      const py = sp.at(sp.hw + 2.6, 5), pyro = e.civ(py.x, py.z, { kind: 'worker', look: VEST({ vest: 0x1a1a1a }), anim: 'arms' }); pyro.yaw = Math.atan2(lx - pyro.x, lz - pyro.z); e.prop('crate', py.x + 0.8, py.z + 0.6, 0.2);
      chatter(e, crowd, 'fireworksCrowd', 5, 60);
      const rockets = []; let finale = 0;
      const launch = () => { rockets.push({ x: lx + rand(-30, 30), y: 2, z: lz + rand(-60, 60), vx: rand(-2, 2), vy: rand(26, 32), vz: rand(-2, 2), t: 0 }); };
      e.every(0.03, () => {
        for (let i = rockets.length - 1; i >= 0; i--) { const r = rockets[i], dt = 0.03; r.t += dt; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt; r.vy -= 9.5 * dt; if (G.particles) G.particles.spawn('ember', r.x, r.y, r.z, rand(-0.3, 0.3), -1, rand(-0.3, 0.3));
          if (r.vy < 5) { rockets.splice(i, 1); const PS = G.particles; if (!PS) continue; const n = e.lq === 0 ? 16 : e.lq === 1 ? 30 : 44; for (let k = 0; k < n; k++) { const a = rand(0, 6.28), u = rand(-1, 1), s = rand(9, 13), hh = Math.sqrt(1 - u * u); PS.spawn('ember', r.x, r.y, r.z, Math.cos(a) * hh * s, u * s, Math.sin(a) * hh * s); } PS.spawn('boom', r.x, r.y, r.z, 0, 0, 0, 0.7); PS.spawn('flash', r.x, r.y, r.z, 0, 0, 0, 6); if (G.audio && G.audio.explosion && e.near < 400) G.audio.explosion(r.x, r.y, r.z); } }
      });
      if (!(await e.arrive(140))) return e.end('missed');
      e.started = true;
      e.every(1.8, () => { if (e.t < e.data.stop || !e.data.stop) { launch(); if (chance(0.4)) launch(); } });
      e.prompt({ obj: pyro, r: 2.4, text: 'Tip the pyro crew $50 for the finale', when: () => !finale && P.money >= 50, use: () => { finale = 1; G.economy.spend(50); e.say(pyro, 'pyroTip', true); e.reward(0, 6); for (let k = 0; k < 14; k++) e.after(k * 0.22, launch); e.after(1.5, () => e.say(pick(crowd), 'fireworksFinale', true)); } });
      e.data.stop = e.t + 100; await e.wait(105); e.end(finale ? 'finale' : 'watched');
    },
    auto(e) { const m = e.markers.find((q) => q.onUse && q.when()); if (m && e.t > 3) { G.events.goto(m.x, m.z); m.onUse(m); } return true; } },
];
// placards and stalls come from the shared parts table
const PARTS_PLACARD = (c) => PARTS.placard(c), PARTS_STALL = (c) => PARTS.stall(c);
void Driver; void roadSpot; void pursuer; void unseen; void band2;
