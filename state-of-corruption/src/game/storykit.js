// Shared tools for the story scripts: the cast, staging helpers, enemy crews and the race runner.
import * as THREE from 'three';
import { G } from '../g.js';
import * as M from '../world/map.js';
import { dist2, rand, fmtTime, TAU } from '../util.js';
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
// castId tags the look so the close-up head system (entities/hero.js) can recognise the named cast
export const look = (id) => { const l = (G.castLook && G.castLook(id)) || LOOK[id]; return l ? { ...l, castId: id } : l; };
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
  if (o.intro) { try { await o.intro(rivals); } catch (e) { if (e && e.abort) throw e; console.error(e); } P.controlLocked = true; car.handbrake = true; }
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

// ====================================================================== places
// Where scenes are staged. Each set names the interior kind it plays in, and the marks inside it (metres from the room's
// north-west corner). The world stream is building dedicated rooms; when one lands, change `kind` (and the marks) here.
export const SETS = {
  diner: { kind: 'diner', mood: 'warm' },
  // TODO(world): use 'newsroom' interior (the Ledger's city desk) when it exists
  newsroom: { kind: 'office', mood: 'cool', want: 'newsroom', desk: [6.8, 3.4], window: [3.2, 1.6] },
  // TODO(world): use 'anchorBack' interior (the Rusty Anchor back room) when it exists
  anchorBack: { kind: 'bar', mood: 'warm', want: 'anchorBack' },
  // TODO(world): use 'elysiumVip' interior (Saint's VIP room) when it exists
  vip: { kind: 'club', mood: 'neon', want: 'elysiumVip' },
  // TODO(world): use 'meridianExec' interior (Lang's executive floor) when it exists
  exec: { kind: 'meridian', mood: 'cool', want: 'meridianExec' },
  // TODO(world): use 'meridianLobby' interior when it exists
  lobby: { kind: 'meridian', mood: 'warm', want: 'meridianLobby' },
  // TODO(world): use 'bullpen' interior (precinct squad room) when it exists
  bullpen: { kind: 'police', mood: 'cool', want: 'bullpen' },
  // TODO(world): use 'interrogation' interior when it exists
  interrogation: { kind: 'police', mood: 'cool', want: 'interrogation' },
  // TODO(world): use 'ward' interior (Valencia General recovery ward) when it exists
  ward: { kind: 'hospital', mood: 'cool', want: 'ward' },
  // TODO(world): use 'rosaFlat' interior (Rosa's apartment above the diner) when it exists
  rosaFlat: { kind: 'safehouse', mood: 'warm', want: 'rosaFlat' },
  // TODO(world): use 'hangar7' interior when it exists
  hangar: { kind: null, mood: 'cool', want: 'hangar7' },
};
// the interior kind a set plays in: the dedicated room when the world has it, the stand-in otherwise
export function setKind(name) { const s = SETS[name]; if (!s) return name; const T = G.interiors && G.interiors.T; if (s.want && T && T[s.want] && s.ready) return s.want; return s.kind; }
// stage a scene on a set: inside(), with the set's mood on the lights
export function onSet(m, name, poi, fn, o = {}) { const s = SETS[name] || {}; return inside(m, setKind(name), poi, async (I, X, Z) => { m.mood(o.mood || s.mood || null); return fn(I, X, Z, s); }, o); }

// ====================================================================== set pieces and play helpers
// the roof of whatever building stands at (x, z): { y, box } or null
export function roofAt(x, z) {
  const bs = G.col.query(x - 0.5, z - 0.5, x + 0.5, z + 0.5); let best = null;
  for (const b of bs) { if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1 || b.y0 > 0.5 || b.y1 > 40 || b.y1 < 2.5) continue; if (!best || b.y1 > best.y1) best = b; }
  return best ? { y: best.y1, box: best } : null;
}
// a gunman on a rooftop (or any ledge): held at that height while he fights. Returns the ped, or null if there is no roof.
export function rooftopGunman(m, x, z, weapon = 'rifle', o = {}) {
  const r = roofAt(x, z); if (!r) return null;
  const b = r.box, px = Math.max(b.x0 + 0.8, Math.min(b.x1 - 0.8, x)), pz = Math.max(b.z0 + 0.8, Math.min(b.z1 - 0.8, z));
  const e = m.enemy(px, pz, o.faction || 'hale', weapon, { y: r.y, accuracy: 0.34, health: 90, guard: false, ...o });
  m.perches.set(e, { x: px, z: pz, y: r.y }); e.y = r.y; if (e.ch) e.ch.y = r.y;
  return e;
}
// the police helicopter, flown by the script: arrives from a bearing, hangs over a target with its searchlight down.
// Returns { stop() }. Only for set pieces with the wanted system off (the police code flies it the rest of the time).
export function scriptedHeli(m, target, o = {}) {
  const H = G.police && G.police.heli; if (!H) return { stop() {} };
  const a = o.from ?? rand(0, TAU); let t = 0, on = true;
  const t0 = typeof target === 'function' ? target() : target;
  H.active = true; H.down = false; H.health = 700; H.g.visible = true; H.x = t0.x + Math.sin(a) * 260; H.z = t0.z + Math.cos(a) * 260; H.y = 90; H.sx = t0.x; H.sz = t0.z;
  const hook = m.onLate((dt) => {
    if (!on) return; t += dt; H.active = true; H.g.visible = true; const tg = typeof target === 'function' ? target() : target;
    const ang = t * 0.25 + a, r = o.r ?? 30, tx = tg.x + Math.sin(ang) * r, tz = tg.z + Math.cos(ang) * r, ty = Math.max(groundOf(tg), 0) + (o.h ?? 38);
    const k = 1 - Math.exp(-dt * (t < 6 ? 0.55 : 1.1)); H.x += (tx - H.x) * k; H.z += (tz - H.z) * k; H.y += (ty - H.y) * k;
    H.sx += ((tg.x ?? 0) - H.sx) * 0.1; H.sz += ((tg.z ?? 0) - H.sz) * 0.1; H.yaw = Math.atan2(tg.x - H.x, tg.z - H.z);
    H.g.position.set(H.x, H.y, H.z); H.g.rotation.set(0.12, H.yaw, 0); H.rotor.rotation.y += dt * 38;
    const night = G.sky ? G.sky.lampsOn : 0; H.cone.visible = night > 0.2; H.cone.lookAt(H.sx, 0, H.sz); H.cone.rotateX(-Math.PI / 2);
    H.spot.position.set(H.x, H.y - 1, H.z); H.spot.target.position.set(H.sx, 0, H.sz); H.spot.target.updateMatrixWorld(); H.spot.intensity = 5000 * night;
    if (G.audio && G.audio.heli) G.audio.heli(H.x, H.y, H.z, true);
  });
  const stop = () => { if (!on) return; on = false; const i = m.lates.indexOf(hook); if (i >= 0) m.lates.splice(i, 1); H.active = false; H.g.visible = false; H.spot.intensity = 0; H.cone.visible = false; };
  m.onCleanup(stop);
  return { stop, get pos() { return H; } };
}
const groundOf = (p) => (p.y != null ? p.y : M.groundHeight(p.x, p.z));
// a car goes over: thrown up and sideways, rolls once in the air, lands hard (and burns if told to)
export function flipCar(m, v, o = {}) {
  if (!v || v.removed || v.flipping) return; v.flipping = true;
  const side = o.side ?? (Math.random() < 0.5 ? 1 : -1), lx = Math.cos(v.yaw) * side, lz = -Math.sin(v.yaw) * side;
  const real = !!G.phys; // a rigid body: thrown with a roll, the physics lands it
  if (real) G.phys.flip(v, { side, up: o.up, push: o.push, turns: o.turns });
  else { v.vy = o.up ?? 8.5; v.onGround = false; v.vx = v.vx * 0.6 + lx * (o.push ?? 5); v.vz = v.vz * 0.6 + lz * (o.push ?? 5); v.angVel += side * 1.2; }
  if (G.audio) G.audio.playAt ? G.audio.playAt('crash', v.x, 1, v.z, 1.2) : G.audio.play('crash', 0.9);
  if (G.cam && dist2(v.x, v.z, G.player.x, G.player.z) < 40) G.cam.shake(0.5);
  let t = 0; const T = o.time ?? 1.15;
  const hook = m.onLate((dt) => {
    if (v.removed) { done(); return; } t += dt; const k = Math.min(1, t / T);
    if (!real) v.roll = side * k * Math.PI * 2 * (o.turns ?? 1); if (k >= 1 || (v.onGround && t > 0.35)) { if (!real) v.roll = 0; done(); if (o.burn) { v.health = 0; v.burning = Math.max(v.burning || 0, 0.6); } else v.damage(o.dmg ?? 400); }
  });
  function done() { const i = m.lates.indexOf(hook); if (i >= 0) m.lates.splice(i, 1); v.flipping = false; }
}
// The car drives itself (for scenes in a moving car). The player stays at the wheel; a Driver steers.
// o: { to: {x,z}, route: [{x,z}], speed, traffic (respect traffic) }. Returns { drv, stop() }.
export function autopilot(m, v, o = {}) {
  const P = G.player, prevDriver = v.driver;
  const stand = { ch: P.ch, dead: false, look: P.ch.look, autopilot: true };
  v.driver = stand;
  const drv = new Driver(v, 'route'); G.traffic.drivers.push(drv); v.awake = true; v.parked = false; drv.ignoreTraffic = !o.traffic;
  const up = drv.update.bind(drv); drv.update = (dt) => { up(dt); v.handbrake = false; };
  if (o.route) drv.setRoute(o.route, o.speed || 16); else if (o.to) { if (!drv.driveTo(o.to.x, o.to.z, o.speed || 16)) drv.setRoute([o.to], o.speed || 16); }
  m._auto = true;
  let live = true;
  const stop = () => { if (!live) return; live = false; m._auto = false; drv.release(); if (v.ai === drv) v.ai = null; if (v.driver === stand) v.driver = P.vehicle === v ? 'player' : prevDriver === 'player' ? null : prevDriver; };
  m.onCleanup(stop);
  return { drv, stop };
}

// Guards who walk a beat and see in a cone. The cones are drawn on the ground; a detection meter fills while you are in one.
// guards: [{ ped, route: [{x,z},...] (optional) }]. o: { range, half (half-angle, rad), onSpotted(guard), label }
// Returns { spotted, level, stop() }. Shooting, or being seen for long enough, sets spotted (the guards then fight).
export function stealth(m, guards, o = {}) {
  const P = G.player, range = o.range || 12, half = o.half || 0.62, st = { spotted: false, level: 0, stop: null, who: null };
  const geo = new THREE.CircleGeometry(range, 20, -Math.PI / 2 - half, half * 2); geo.rotateX(-Math.PI / 2);
  const cones = guards.map((g) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd23d, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 2; mesh.frustumCulled = false; G.scene.add(mesh);
    const p = g.ped; p.hostile = false; p.guard = false; p.alertRange = 0; p.noFlee = true;
    return { g, p, mesh, mat, i: 0, wait: rand(0.5, 2), los: false, losT: 0, look: 0 };
  });
  st.t0 = G.time;
  const off = () => { for (const c of cones) { G.scene.remove(c.mesh); c.mat.dispose(); } geo.dispose(); m.meter(null); };
  const alert = (by) => {
    if (st.spotted) return; st.spotted = true; st.who = by; m.meter('SPOTTED', 1, '#ff4a3a', true);
    for (const c of cones) { c.mesh.visible = false; if (!c.p.dead) { c.p.hostile = true; c.p.alertRange = 40; c.p.attack(P); } }
    if (o.onSpotted) o.onSpotted(by);
  };
  const f = m.failIf(() => {
    if (st.spotted) return false;
    const dt = G.dt; let seen = 0, near = null;
    for (const c of cones) {
      const p = c.p; if (p.dead || p.removed) { c.mesh.visible = false; continue; }
      if (p.state === 'attack' || p.hurt) { alert(p); return false; }
      // walk the beat
      const R = c.g.route;
      if (R && R.length) {
        if (p.state === 'stand' || p.state === 'idle') { c.wait -= dt; if (c.look === 0) c.look = rand(-0.9, 0.9); p.yaw += c.look * dt * 0.6; if (c.wait <= 0) { c.i = (c.i + 1) % R.length; c.wait = rand(1.6, 3.2); c.look = 0; p.goTo(R[c.i].x, R[c.i].z, false, null, 0.5); p.walkSpeed = 1.25; } }
      } else if (p.state === 'stand') { c.look += dt; p.yaw = (c.g.yaw ?? p.yaw) + Math.sin(c.look * 0.5) * 0.7; c.g.yaw = c.g.yaw ?? p.yaw; }
      if (p.health < p.maxHealth) { alert(p); return false; }
      c.mesh.visible = true; c.mesh.position.set(p.x, (p.y || 0) + 0.06, p.z); c.mesh.rotation.y = p.yaw;
      const d = dist2(P.x, P.z, p.x, p.z), ang = Math.abs(wrapA(Math.atan2(P.x - p.x, P.z - p.z) - p.yaw));
      let inCone = d < range && (ang < half || d < 2.2);
      if (inCone) { c.losT -= dt; if (c.losT <= 0) { c.losT = 0.2; c.los = G.col.lineOfSight(p.x, p.y + 1.6, p.z, P.x, P.y + 1.4, P.z); } inCone = c.los; }
      if (inCone) { const s = (1.35 - d / range) * (P.sprinting ? 1.6 : 1) * (P.inVehicle ? 2 : 1); if (s > seen) { seen = s; near = p; } }
      c.mat.color.setHex(inCone ? 0xff5a3a : 0xffd23d); c.mat.opacity = inCone ? 0.26 : 0.13;
    }
    if (seen > 0) st.level = Math.min(1, st.level + seen * dt * (o.rate || 0.85)); else st.level = Math.max(0, st.level - dt * 0.22);
    if (near && near.ch && st.level > 0.15) near.lookTo = P;
    m.meter(o.label || 'DETECTION', st.level, st.level > 0.6 ? '#ff5a3a' : '#ffd23d', st.level > 0.6);
    if (st.level >= 1) alert(near);
    // a gunshot anywhere near wakes them all
    if (P.lastShotT != null && G.time - P.lastShotT < 0.3 && P.lastShotT > st.t0) alert(null);
    return false;
  }, '');
  st.stop = () => { m.clearFail(f); off(); for (const c of cones) c.p.guard = true; };
  m.onCleanup(off);
  return st;
}
const wrapA = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };

// Hold a position against waves that come from different directions, each one called out and marked on the radar.
// waves: [{ from: {x,z,yaw} | fn, car: 'mesa' | null (on foot), crew: ['smg',...], call: [[NAME,'line']], faction }]
// o: { at: {x,z} (where they attack), every: seconds between waves, onWave(i) }. Returns { units, done() } and resolves nothing:
// the caller waits on its own condition (a timer, usually).
export function waves(m, list, o = {}) {
  const units = [], blips = []; let i = 0, t = o.first ?? 2;
  const at = o.at;
  const f = m.failIf(() => {
    t -= G.dt; if (i >= list.length || t > 0) return false;
    const w = list[i++]; t = w.gap ?? o.every ?? 24;
    const fr = typeof w.from === 'function' ? w.from() : w.from;
    if (w.car) {
      const u = gangCar(m, w.car, fr.x, fr.z, fr.yaw ?? yawTo(fr, at), w.faction || 'hale', w.crew || ['smg', 'pistol'], w.color ?? 0x101014);
      if (w.cop) { u.v.siren = true; u.v.lights = true; }
      arriveAndDeploy(u, at.x + rand(-o.spread || -10, o.spread || 10), at.z + rand(-6, 6), w.speed || 24); units.push(u);
      const b = m.blip(u.v, 'target', '', false); blips.push([b, u]);
    } else {
      const crew = []; for (const wp of w.crew || ['pistol']) { const e = m.enemy(fr.x + rand(-2.5, 2.5), fr.z + rand(-2.5, 2.5), w.faction || 'hale', wp, { guard: false }); e.attack(o.target || G.player); crew.push(e); }
      units.push({ crew, v: null, deployed: true });
    }
    if (w.call) m.banter(w.call);
    if (o.cutaway !== false && w.car && units.length) { const u = units[units.length - 1]; m.later(2.2, () => { if (!u.v.removed && !u.deployed) m.cutaway(u.v, { dur: 2.4 }); }); } // a look at them coming
    if (w.help) m.help(w.help, 4);
    if (o.onWave) o.onWave(i - 1, w);
    for (let k = blips.length - 1; k >= 0; k--) { const [b, u] = blips[k]; if (u.deployed || u.v.dead) { m.unblip(b); blips.splice(k, 1); } }
    return false;
  }, '');
  return { units, get count() { return i; }, stop() { m.clearFail(f); for (const [b] of blips) m.unblip(b); blips.length = 0; }, alive() { let n = 0; for (const u of units) for (const c of u.crew) if (!c.dead && !c.removed) n++; return n; } };
}

// a camera viewfinder over the picture (corner marks, a focus box, REC): for surveillance shots
let _vf = null;
export function viewfinder(on, label = 'REC') {
  if (typeof document === 'undefined') return;
  if (!on) { if (_vf) _vf.style.display = 'none'; return; }
  if (!_vf) {
    _vf = document.createElement('div');
    _vf.style.cssText = 'position:absolute;inset:14vh 10vw;pointer-events:none;z-index:2;font:700 13px/1 var(--body,monospace);letter-spacing:3px;color:rgba(255,255,255,.85);text-shadow:0 1px 3px #000';
    const c = 'position:absolute;width:42px;height:42px;border:2px solid rgba(255,255,255,.8)';
    _vf.innerHTML = '<i style="' + c + ';left:0;top:0;border-right:0;border-bottom:0"></i><i style="' + c + ';right:0;top:0;border-left:0;border-bottom:0"></i><i style="' + c + ';left:0;bottom:0;border-right:0;border-top:0"></i><i style="' + c + ';right:0;bottom:0;border-left:0;border-top:0"></i>' +
      '<i style="position:absolute;left:50%;top:50%;width:90px;height:60px;margin:-30px 0 0 -45px;border:1px solid rgba(255,255,255,.55)"></i>' +
      '<b class="vfl" style="position:absolute;left:58px;top:14px"></b><b style="position:absolute;right:58px;top:14px">f/5.6 &nbsp;1/250</b><b class="vfc" style="position:absolute;right:58px;bottom:14px">36</b>';
    (document.getElementById('ui') || document.body).appendChild(_vf);
  }
  _vf.querySelector('.vfl').innerHTML = '<span style="color:#ff4a3a">&#9679;</span> ' + label;
  _vf.style.display = 'block';
}
export function viewfinderCount(n) { if (_vf) _vf.querySelector('.vfc').textContent = String(n); }

// an establishing crane on the outside of a place before a scene inside it (the caller fades into the room next)
export async function exterior(m, poi, credit = null, o = {}) {
  const P = G.player; if (P.inVehicle) P.leaveVehicle(true);
  const fromBlack = G.hud.fadeV > 0.5;
  m.cine(true); if (o.mood) m.mood(o.mood);
  m.establish(poi, { r: 30, h: 13, r1: 14, h1: 2.4, dur: 6, lookY: 2.4, ...o, credit });
  if (fromBlack) await m.fade(0, 0.6);
  await m.wait(o.hold ?? 3.4);
  if (credit) G.menus.credit('', '');
}

// ====================================================================== in-mission cutscenes
// A beat: a short cutscene at a turning point of a mission (4-15 s). Letterbox, coverage and voiced lines, but the
// world keeps running: traffic, fights, fire and pursuers carry on, and a car the player is driving keeps driving
// (it steers itself down the road) so control comes back at speed. The player cannot be hurt while it plays; SKIP
// works as in any cutscene. Ends on the follow camera behind the player, with no fade.  fn(m) plays the shots and lines.
// o: { stop: true (brake the car instead of driving on), mood }
export async function beat(m, fn, o = {}) {
  if (m.cineOn || m.dead) return; // never inside another cutscene
  const P = G.player, v = P.vehicle;
  let ap = null;
  if (v && !v.dead && v.speed > 4 && !o.stop) { const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rd = roadNear(v.x + fx * 170, v.z + fz * 170); ap = autopilot(m, v, { to: rd, speed: Math.max(10, Math.min(o.fast ? 42 : 26, v.speed)) }); }
  m.cine(true); if (o.mood) m.mood(o.mood);
  try { await fn(m); }
  finally { if (ap) ap.stop(); if (!m.dead) { m.cine(false); m.mood(null); } }
}
// a gameplay cutaway (no letterbox, the player keeps control): m.cutaway(entity | point, { dur, lookH, fov })
export const cutaway = (m, what, o) => m.cutaway(what, o);
