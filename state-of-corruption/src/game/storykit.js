// Shared tools for the story scripts: the cast, staging helpers, enemy crews and the race runner.
import { G } from '../g.js';
import * as M from '../world/map.js';
import { dist2, rand, fmtTime } from '../util.js';
import { Driver } from '../entities/traffic.js';

// Fallback looks for the cast (the character system may supply designed ones through G.castLook)
export const LOOK = {
  rosa: { skin: 0xc68a5c, hair: 0x9a9a98, shirt: 0xf0e8d8, jacket: 0xc8463c, pants: 0x4a2a2a, shoes: 0x2a1c14, sleeves: true, female: true, longHair: false, height: 0.94, bulk: 1.05, hat: 0 },
  jax: { skin: 0x7a4a2c, hair: 0x101010, shirt: 0xd8d0c0, jacket: 0x3a5a78, pants: 0x2a3a5a, shoes: 0x3a2a1a, sleeves: true, female: false, height: 0.98, bulk: 0.95, hat: 0xff8a3d },
  saint: { skin: 0xe0ac80, hair: 0x1a1410, shirt: 0x101014, jacket: 0xf0ece4, pants: 0xf0ece4, shoes: 0xe8e8e8, sleeves: true, female: false, height: 1.05, bulk: 1.14, hat: 0, tie: false },
  saintYoung: { skin: 0xe0ac80, hair: 0x1a1410, shirt: 0x2a2a30, jacket: 0x16161a, pants: 0x16161a, shoes: 0x101010, sleeves: true, female: false, height: 1.05, bulk: 1.1, hat: 0, mask: false },
  deke: { skin: 0xf0c8a0, hair: 0, bald: true, shirt: 0x2a0a0a, jacket: 0x16161a, pants: 0x101014, shoes: 0x101010, sleeves: true, female: false, height: 1.07, bulk: 1.22, hat: 0 },
  elena: { skin: 0xd09a6c, hair: 0x2c1e14, shirt: 0xf0f0f0, jacket: 0x2a6a7a, pants: 0x1c2230, shoes: 0x18181a, sleeves: true, female: true, longHair: true, height: 0.97, bulk: 0.95, hat: 0 },
  okafor: { skin: 0x5a3620, hair: 0x101010, shirt: 0x1c2a4a, jacket: 0xb89a6a, pants: 0x2a2a2e, shoes: 0x18181a, sleeves: true, female: true, longHair: false, height: 1.0, bulk: 1.0, hat: 0 },
  petrov: { skin: 0xf4d4b8, hair: 0xb8b8b8, shirt: 0x4a4030, jacket: 0x2a3a2a, pants: 0x2a2a2e, shoes: 0x2a1c14, sleeves: true, female: false, height: 1.04, bulk: 1.3, hat: 0x3a3a3a },
  danny: { skin: 0xd9a57a, hair: 0x2c1e14, shirt: 0x3a6a4a, jacket: 0, pants: 0x2a3a5a, shoes: 0xe8e8e8, sleeves: true, female: false, height: 0.99, bulk: 0.95, hat: 0 },
  dannyYoung: { skin: 0xd9a57a, hair: 0x2c1e14, shirt: 0x8a2a2a, jacket: 0x2a2a30, pants: 0x2a3a5a, shoes: 0xe8e8e8, sleeves: true, female: false, height: 0.96, bulk: 0.88, hat: 0x2a2a30 },
  lang: { skin: 0xf4d4b8, hair: 0xd0b070, shirt: 0x101014, jacket: 0xd8c8a0, pants: 0x101014, shoes: 0x101010, sleeves: true, female: true, longHair: true, height: 1.02, bulk: 0.95, hat: 0 },
  pruitt: { skin: 0xf0c8a0, hair: 0x6a4a2a, shirt: 0x1c2a4a, jacket: 0, pants: 0x141c2e, shoes: 0x101010, sleeves: true, female: false, height: 1.02, bulk: 1.25, hat: 0x141c2e },
  izzy: { skin: 0xe0ac80, hair: 0x5a2a6a, shirt: 0x1c1c22, jacket: 0x3a3a44, pants: 0x1c1c22, shoes: 0xd8d8d8, sleeves: true, female: true, longHair: false, height: 0.93, bulk: 0.88, hat: 0x3a3a44 },
  aldane: { skin: 0xf0c8a0, hair: 0xc8c8c8, shirt: 0xf0f0f0, jacket: 0x1c2438, pants: 0x1c2438, shoes: 0x101010, sleeves: true, female: false, height: 1.0, bulk: 1.28, hat: 0, tie: true },
  brandt: { skin: 0xe0ac80, hair: 0x8a8a8a, shirt: 0xe8e8e8, jacket: 0x141c2e, pants: 0x141c2e, shoes: 0x101010, sleeves: true, female: false, height: 1.06, bulk: 1.15, hat: 0x141c2e, tie: true },
  kessler: { skin: 0xf4d4b8, hair: 0xd0b070, shirt: 0xf8f8f8, jacket: 0xc83a32, pants: 0x1c1c22, shoes: 0xf0f0f0, sleeves: true, female: false, height: 1.0, bulk: 0.92, hat: 0 },
};
const NAMES = { rosa: 'Rosa', jax: 'Jax', saint: 'Saint', saintYoung: 'Saint', deke: 'Deke', elena: 'Elena', okafor: 'Okafor', petrov: 'Petrov', danny: 'Danny', dannyYoung: 'Danny', lang: 'Lang', pruitt: 'Pruitt', izzy: 'Izzy', aldane: 'Aldane', brandt: 'Brandt', kessler: 'Kessler' };
export const look = (id) => (G.castLook && G.castLook(id)) || LOOK[id];
// spawn a named cast member as a scene actor
export const cast = (m, id, x, z, yaw = 0, o = {}) => m.ped({ x, z, yaw, look: look(id), name: NAMES[id], invincible: true, ...o });

export const kb = () => G.input.lastDevice !== 'touch';
// a spot in front of a building: fwd metres out from the door, side metres along the wall
export const at = (p, fwd = 0, side = 0) => ({ x: p.front.x + p.dir.x * fwd + p.dir.z * side, z: p.front.z + p.dir.z * fwd - p.dir.x * side });
export const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
// a spot in the traffic lane nearest a building's entrance (clear of parked cars)
export const lane = (p, along = 0) => ({ x: p.street.x - p.dir.x * 1.75 + p.dir.z * along, z: p.street.z - p.dir.z * 1.75 - p.dir.x * along });
export const face = (a, b) => { a.yaw = yawTo(a, b); if (a.ch) a.ch.yaw = a.yaw; };
// a road node near a point (for dropping pursuit cars onto tarmac)
export const roadNear = (x, z) => { const n = M.nearestNode(x, z); return n ? { x: n.x, z: n.z } : { x, z }; };

// Run a cutscene inside a building. fn(I, x0, z0) stages the actors, fades in and plays; the room is left afterwards.
export async function inside(m, kind, poi, fn, o = {}) {
  const P = m.P;
  await m.fade(1, 0.35);
  m.cine(true);
  const I = G.interiors.enter(kind, poi, true);
  if (!o.keepStaff && I.clerk) { G.peds.remove(I.clerk); I.clerk = null; }
  if (o.music !== undefined && G.audio) G.audio.setMusic(o.music);
  const out = () => { if (P.interior && P.interior === I) G.interiors.leave(true); };
  m.onCleanup(out);
  let r;
  try { r = await fn(I, I.x0, I.z0); }
  finally { if (!m.dead) { try { await m.fade(1, 0.35); } catch (e) { /* aborted */ } } out(); }
  if (o.stay) return r; // the caller keeps the letterbox up and fades in itself
  m.cine(false);
  await m.fade(0, 0.5);
  return r;
}

// ---- enemy vehicle crews
export function gangCar(m, type, x, z, yaw, faction, weapons, color = 0x101014) {
  const r = m.driven(type, x, z, yaw, { kind: faction, role: 'gang', faction, weapon: weapons[0], hostile: true, noFlee: true, aggression: 1, courage: 1, accuracy: 0.4, health: 100, guard: false }, { color });
  const crew = [r.ped];
  for (let i = 1; i < weapons.length; i++) { const p = m.enemy(x, z, faction, weapons[i], { guard: false }); p.enterVehicle(r.v, i); crew.push(p); }
  const u = { v: r.v, drv: r.drv, crew, deployed: false, fireT: 1 };
  r.v.siren = false; return u;
}
export function deploy(u, target = G.player) { if (u.deployed) return; u.deployed = true; u.drv.halt(99999); for (const c of u.crew) { if (c.dead || c.removed) continue; if (c.vehicle) c.leaveVehicle(c.seat % 2 === 0 ? 1 : -1); c.attack(target); } }
// a crew that hunts the player by car, shoots from the windows and piles out when the chase stops
export function chase(m, u) {
  u.drv.pursue(G.player);
  m.failIf(() => {
    if (u.deployed || u.v.removed) return false; const P = G.player, v = u.v;
    if (v.dead || v.inWater || u.crew.every((c) => c.dead)) { deploy(u); return false; }
    const d = dist2(v.x, v.z, P.x, P.z);
    if (d < 15 && P.speed < 4 && v.speed < 7) { deploy(u); return false; }
    if (d < 48) { u.fireT -= G.dt; if (u.fireT <= 0) { u.fireT = rand(0.5, 1.3); const c = u.crew.find((q, i) => i > 0 && !q.dead) || u.crew[0]; if (c && !c.dead && G.col.lineOfSight(v.x, v.y + 1.3, v.z, P.x, P.y + 1.2, P.z)) { c.x = v.x; c.y = v.y; c.z = v.z; c.ch.x = v.x; c.ch.y = v.y; c.ch.z = v.z; G.combat.npcShoot(c, P, c.weapon === 'fists' ? 'pistol' : c.weapon, 0.22); } } }
    return false;
  }, '');
}
export function arriveAndDeploy(u, x, z, speed = 22) { u.drv.ignoreTraffic = true; if (!u.drv.driveTo(x, z, speed, () => deploy(u))) deploy(u); }
// put a driver in a parked mission car and hand back its AI
export function crewDriver(m, v, pedOpts = {}) {
  const ped = G.traffic.addDriverPed(v, pedOpts.kind || 'hale', { role: 'story', persist: true, ...pedOpts }); m.peds.push(ped);
  const drv = new Driver(v, 'route'); G.traffic.drivers.push(drv); v.awake = true; v.parked = false; drv.ignoreTraffic = true;
  return { ped, drv };
}
// scripted police cars that chase without the wanted system (prologue, set pieces)
export function scriptedCops(m, n, behind = 60) {
  const P = G.player, list = [];
  for (let i = 0; i < n; i++) {
    const yaw = P.vehicle ? P.vehicle.yaw : P.yaw, s = roadNear(P.x - Math.sin(yaw) * (behind + i * 26), P.z - Math.cos(yaw) * (behind + i * 26));
    const c = m.driven('cruiser', s.x + (i % 2 ? 3 : -3), s.z, yaw, { kind: 'cop', role: 'cop', faction: 'police' }, { siren: true, lights: true, owner: 'police' });
    c.drv.ignoreTraffic = true; c.drv.pursue(P); list.push(c);
  }
  // keep them in the mirror: a cruiser that falls far behind rejoins from a side street
  const keep = m.failIf(() => { for (const c of list) { if (c.v.removed || c.v.dead) continue; if (dist2(c.v.x, c.v.z, P.x, P.z) > 190) { const yaw = P.vehicle ? P.vehicle.yaw : P.yaw, s = roadNear(P.x - Math.sin(yaw) * 85, P.z - Math.cos(yaw) * 85); if (dist2(s.x, s.z, P.x, P.z) > 45) { c.v.x = s.x; c.v.z = s.z; c.v.y = M.groundHeight(s.x, s.z); c.v.yaw = yaw; c.v.vx = Math.sin(yaw) * 18; c.v.vz = Math.cos(yaw) * 18; c.drv.pursue(P); } } } return false; }, '');
  return { list, stop() { m.clearFail(keep); for (const c of list) { c.drv.halt(99999); c.v.siren = false; } }, remove() { m.clearFail(keep); for (const c of list) { if (!c.v.removed) G.vehicles.removeVehicle(c.v); if (!c.ped.removed) G.peds.remove(c.ped); } } };
}

// Point-to-point race through checkpoints against AI drivers. Returns the player's finishing place (1 = won).
export async function race(m, car, o) {
  const P = m.P, cps = o.cps, st = o.start, fx = Math.sin(st.yaw), fz = Math.cos(st.yaw), lx = fz, lz = -fx;
  car.x = st.x + lx * 2; car.z = st.z + lz * 2; car.yaw = st.yaw; car.vx = car.vz = 0; car.angVel = 0; G.cam.snapBehind(st.yaw);
  const pts = []; let px = st.x, pz = st.z;
  for (const c of cps) { const seg = M.routeBetween(px, pz, c[0], c[1]) || [{ x: c[0], z: c[1] }]; seg.shift(); for (const q of seg) pts.push(q); px = c[0]; pz = c[1]; }
  const rivals = [];
  o.rivals.forEach((rv, i) => { const r = m.driven(rv.type, st.x + lx * (i % 2 ? 2 : -2.2) - fx * (i === 0 ? 0 : 6 + i * 6.5), st.z + lz * (i % 2 ? 2 : -2.2) - fz * (i === 0 ? 0 : 6 + i * 6.5), st.yaw, { kind: 'club', ...(rv.ped || {}) }, { color: rv.color }); r.drv.halt(99999); r.drv.ignoreTraffic = true; r.cp = 0; r.done = false; r.speed = rv.speed; rivals.push(r); });
  P.controlLocked = true; car.handbrake = true;
  for (const n of ['3', '2', '1']) { G.hud.bigMessage(n, '', '#ffd23d', 0.9); if (G.audio) G.audio.play('tick', 0.8); await m.wait(0.9); }
  G.hud.bigMessage('GO!', o.name || '', '#9fe38a', 1.6); if (G.audio) G.audio.play('checkpoint', 0.8); P.controlLocked = false; car.handbrake = false;
  for (const r of rivals) { r.drv.haltT = 0; r.drv.setRoute(pts.map((q) => ({ x: q.x, z: q.z })), r.speed); r.drv.ignoreTraffic = true; }
  const f1 = m.failIf(() => P.vehicle !== car && dist2(P.x, P.z, car.x, car.z) > 12, 'You left your car.'), f2 = m.failIf(() => car.dead || car.exploded, 'Your car is wrecked.');
  let place = 1; const t0 = G.time;
  for (let i = 0; i < cps.length; i++) {
    const c = cps[i], last = i === cps.length - 1;
    const b = m.blip({ x: c[0], z: c[1] }, 'race', '', true), mk = m.marker({ x: c[0], z: c[1], r: 10, color: last ? 0x9fe38a : 0xff9a3d, style: 'pillar', inVehicle: 'only' });
    await m.until(() => {
      for (const r of rivals) { if (!r.done && r.cp < cps.length) { const q = cps[r.cp]; if (dist2(r.v.x, r.v.z, q[0], q[1]) < 18) { r.cp++; if (r.cp >= cps.length) r.done = true; } } }
      place = 1 + rivals.filter((r) => r.cp > i || (r.cp === i && dist2(r.v.x, r.v.z, c[0], c[1]) < dist2(P.x, P.z, c[0], c[1]))).length;
      m.objective(`Checkpoint <b>${i + 1}/${cps.length}</b> · Position <b>${place}/${rivals.length + 1}</b> · ${fmtTime(G.time - t0)}`);
      return dist2(P.x, P.z, c[0], c[1]) < 12 && P.vehicle === car;
    });
    m.unblip(b); m.unmarker(mk); if (G.audio) G.audio.play('checkpoint', 0.6);
    if (o.onCp) o.onCp(i, place);
  }
  place = 1 + rivals.filter((r) => r.done).length;
  for (const r of rivals) r.drv.halt(99999);
  m.clearFail(f1); m.clearFail(f2);
  return { place, rivals };
}

// a companion on foot and in cars: follows the player, rides along, and climbs out when the player does
export function escort(m, ped, dist = 2.6) {
  const P = G.player; ped.follow(dist); ped.runSpeed = Math.max(ped.runSpeed, 6.2);
  return m.failIf(() => { if (ped.dead || ped.removed) return false; if (ped.vehicle && ped.vehicle !== P.vehicle && ped.vehicle.driver !== ped) { ped.leaveVehicle(-1); ped.follow(dist); } else if (!ped.vehicle && ped.state !== 'follow' && ped.followPlayer) ped.follow(dist); return false; }, '');
}
