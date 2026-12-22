// Shared tools for the story scripts: the cast, staging helpers, enemy crews and the race runner.
import * as THREE from 'three';
import { G } from '../g.js';
import * as M from '../world/map.js';
import { dist2, rand, fmtTime, TAU } from '../util.js';
import { Driver, inView } from '../entities/traffic.js';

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
// spawn a named cast member as a scene actor. When the mission was started by walking up to this person (or someone
// standing with them), the living person is handed over instead, left where they stand: no second copy, no pop.
export function cast(m, id, x, z, yaw = 0, o = {}) {
  const g = m.giver, base = id === 'saintYoung' ? 'saint' : id === 'dannyYoung' ? 'danny' : id;
  if (g && !o.fresh) {
    const cand = [g.ped, ...(g.extras || [])].find((p) => p && !p.removed && !p.adopted && !p.dead && p.person === base && id === base);
    if (cand) return adopt(m, cand, o);
  }
  const p = m.ped({ x, z, yaw, look: look(id), name: NAMES[id], invincible: true, ...o, fresh: true }); p.person = base; p.homeYaw = yaw; return p;
}
// after a scene, someone goes back to what they were doing (kneeling at the wheel, on the phone), turning, not snapping
export function backToWork(ped, anim = null) {
  if (!ped || ped.removed || ped.dead) return; const sc = ped.scene || {}, a = anim || sc.anim || 'idle';
  ped.lookTo = null; ped.stand(a); ped.idleAnim = a;
  if (ped.homeYaw != null) ped.faceTarget = { x: ped.x + Math.sin(ped.homeYaw) * 6, z: ped.z + Math.cos(ped.homeYaw) * 6 };
  if (ped.ch) { ped.ch.gest = sc.gest || ''; ped.ch.lookAt = null; ped.ch.weapon = sc.prop || 'none'; }
}
// Whoever is done in a scene does not blink out of the world on the cut back to play: they walk off (or in at a door)
// and are gone once nobody is looking (peds.js sendOff). to: { x, z } of a door close by
export function walkOff(m, p, to = null) { if (!p || p.removed) return; const i = m.peds.indexOf(p); if (i >= 0) m.peds.splice(i, 1); G.peds.sendOff(p, to && to.door ? { x: to.door.x, z: to.door.z, dirX: to.dir.x, dirZ: to.dir.z, open: true } : to); }
// Through the door together: Vincent (and whoever is with him) heads for the entrance with the camera walking beside
// him, and the next scene (inside(), onSet()) fades in from the doorway. lines: banter on the way. o: { hold }
export async function toDoor(m, poi, company = [], lines = null, o = {}) {
  const P = m.P; if (!m.cineOn) m.cine(true);
  if (P.inVehicle) { const v = P.vehicle; P.leaveVehicle(true); v.brakeIn = 0; v.handbrake = true; }
  for (const c of company) if (c && c.vehicle) c.leaveVehicle(-1);
  const d = { x: poi.door.x + poi.dir.x * 0.5, z: poi.door.z + poi.dir.z * 0.5 }, lx = poi.dir.z, lz = -poi.dir.x;
  m.walk(P, d.x, d.z, { timeout: 6 });
  company.forEach((c, i) => { if (c && !c.removed) { c.faceTarget = null; m.walk(c, d.x + lx * (i % 2 ? -0.9 : 0.9), d.z + lz * (i % 2 ? -0.9 : 0.9), { timeout: 6 }); } });
  m.track(P, { side: o.side || 1, dist: 2.6, ahead: 1.2, with: company[0] || null, fov: 36, dur: 8 });
  if (lines && lines.length) { for (const L of lines) await m.say(L[0], L[1], { ch: (L[0] === 'VINCENT' ? P : company[0] || P).ch }); }
  else await m.wait(o.hold ?? 1.6);
}
// take over someone who was already standing in the world (a giver, their company): they keep their place
export function adopt(m, p, o = {}) {
  p.adopted = true; p.persist = true; p.invincible = o.invincible ?? true; p.role = o.role || 'story'; p.noFlee = true; p.faceTarget = null; p._lookP = 0;
  if (p.ch) { p.ch.gest = ''; p.ch.lookAt = null; if (o.weapon) p.ch.weapon = o.weapon; }
  if (o.anim) { p.idleAnim = o.anim; if (p.ch) p.ch.anim = o.anim; }
  for (const k of ['kind', 'health', 'hostile', 'faction', 'accuracy']) if (o[k] !== undefined) p[k] = o[k];
  if (!m.peds.includes(p)) m.peds.push(p);
  return p;
}
// a car a giver was leaning on (or a car their scene had parked at the kerb), taken over by the script; null if none
export function adoptProp(m, name = 'car') {
  const g = m.giver; if (!g || !g.props) return null;
  const v = g.props.find((q) => !q.removed && !q.adopted && (q.propName === name || name === '*')); if (!v) return null;
  v.adopted = true; v.owner = 'mission'; v.mission = true; v.persist = true; v.locked = false; if (!m.vehicles.includes(v)) m.vehicles.push(v); return v;
}
// someone in a giver's company (Kessler beside Saint, Petrov's crew): by cast id or by tag
export function companion(m, key) { const g = m.giver; if (!g) return null; const p = (g.extras || []).find((q) => !q.removed && !q.adopted && (q.person === key || q.tag === key)); return p ? adopt(m, p) : null; }

// ====================================================================== openings: walking up to someone
// The first beat of a mission given by someone in the world. With m.giver (the player walked or drove up to them) nobody is
// teleported: the follow camera blends into a shot over Vincent's shoulder, he walks the last few metres, they notice him,
// turn, and say their greeting (m.giver.greet). Without one (a retry, a direct start) the scene is staged the old way:
// Vincent a few steps off, an establishing shot of the place, and the same walk.
// who: the person (from cast()). o: { name (their speaker id), dist (talking distance, 1.9), notice (turn to face him, true),
//   rise (stand up from a kneel or a seat when they notice), est: [poi, establish opts] (the staged version), noGreet,
//   first: 'back' | 'ots' | 'two' | fn (the first shot), mark: {x,z} (where Vincent stops), wait (do not wait for the walk) }
// Returns { mark, how } once Vincent is in place (or still walking, with o.wait === false).
// a spot about k metres from `who` where Vincent can stand and talk: clear of walls and parked cars, in sight of them,
// and as close as possible to the way he came in
export function markNear(who, from, k = 1.9) {
  const a0 = Math.atan2(from.x - who.x, from.z - who.z), ey = (who.y ?? M.groundHeight(who.x, who.z)) + 1.5;
  let best = null, bs = Infinity;
  for (let i = 0; i < 12; i++) {
    const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 6), x = who.x + Math.sin(a) * k, z = who.z + Math.cos(a) * k;
    if (G.col && G.col.pointBlocked(x, z, 0.4, M.groundHeight(x, z) + 0.3, M.groundHeight(x, z) + 1.6)) continue;
    let inCar = false; if (G.vehicles) for (const v of G.vehicles.list) { if (v === G.player.vehicle) continue; const dx = x - v.x, dz = z - v.z; if (dx * dx + dz * dz > 25) continue; const s = Math.sin(v.yaw), c = Math.cos(v.yaw); if (Math.abs(dx * s + dz * c) < v.s.L / 2 + 0.55 && Math.abs(dx * c - dz * s) < v.s.W / 2 + 0.55) { inCar = true; break; } }
    if (inCar) continue;
    if (G.col && !G.col.lineOfSight(x, ey, z, who.x, ey, who.z)) continue;
    const sc = Math.abs(i) + dist2(x, z, from.x, from.z) * 0.05; if (sc < bs) { bs = sc; best = { x, z }; }
  }
  return best || { x: who.x + Math.sin(a0) * k, z: who.z + Math.cos(a0) * k };
}
// the greeting a giver had ready when Vincent walked up (m.giver.greet), played once. name: their speaker id
export async function greet(m, who, name) {
  const g = m.giver, lines = g && g.greet; if (!lines || !lines.length) return; g.greet = null;
  const P = m.P, actors = { VINCENT: P }; if (name) actors[name] = who;
  for (const L of lines) if (!actors[L[0]] && L[0] !== 'VINCENT') actors[L[0]] = who;
  const st = m.st; m.stage(actors, { face: false, noMaster: true });
  for (const L of lines) await m.d(L[0], L[1], { shot: L[0] === 'VINCENT' ? 'ots' : 'cu', ...(L[2] || {}) });
  if (st) m.st = st;
}
export async function opening(m, who, o = {}) {
  const P = m.P, g = m.giver, name = o.name || (who && who.person ? who.person.toUpperCase() : null);
  // walked up to them (or found them for this objective, so he is already close): nothing is teleported
  const close = !o.staged && dist2(P.x, P.z, who.x, who.z) < 16;
  if ((g && !g.place) || close) {
    m.cine(true, { blend: o.blend ?? 1.0 });
    if (P.inVehicle) P.leaveVehicle(true);
    if (o.mood) m.mood(o.mood);
    const mark = o.mark || markNear(who, P, o.dist ?? 1.9);
    const first = o.first || (dist2(P.x, P.z, who.x, who.z) > 5 ? 'back' : 'ots');
    if (typeof first === 'function') first(); else m.frame(first, first === 'back' ? P : who, first === 'back' ? who : P, { dur: 7, still: first === 'back' });
    const walk = m.walk(P, mark.x, mark.z, { timeout: 7 });
    if (o.notice !== false) {
      await m.wait(0.45);
      who.faceTarget = P; if (who.ch) who.ch.lookAt = null; who.lookTo = P;
      if (o.rise && who.ch && (who.idleAnim === 'kneel' || who.idleAnim === 'sit')) m.pose(who, 'idle');
    }
    if (!o.noGreet) await greet(m, who, name);
    if (o.wait !== false) await walk;
    if (o.notice !== false) face(P, who);
    return { mark, how: g ? g.how : 'foot' };
  }
  if (P.inVehicle) P.leaveVehicle(true);
  // staged: no one walked up (a retry, a phone start, a place)
  const mark = o.mark || (() => { const y = who.yaw ?? 0, k = o.dist ?? 1.9; return { x: who.x + Math.sin(y) * k, z: who.z + Math.cos(y) * k }; })();
  m.cine(true, { blend: 0 }); // Vincent is about to be moved into place: a clean cut, not a swoop across the city
  if (o.mood) m.mood(o.mood);
  const yy = Math.atan2(mark.x - who.x, mark.z - who.z), back = o.back ?? 5;
  m.put(P, mark.x + Math.sin(yy) * back, mark.z + Math.cos(yy) * back, yy + Math.PI);
  if (o.est) m.establish(o.est[0], o.est[1] || {}); else m.frame('two', who, P, { dur: 7 });
  const walk = m.walk(P, mark.x, mark.z, { timeout: 7 });
  if (o.est) await m.wait(o.estHold ?? 2.6);
  if (o.est && o.est[1] && o.est[1].credit) G.menus.credit('', '');
  if (o.notice !== false) { who.faceTarget = P; who.lookTo = P; if (o.rise && (who.idleAnim === 'kneel' || who.idleAnim === 'sit')) m.pose(who, 'idle'); }
  if (o.wait !== false) await walk;
  if (o.notice !== false) face(P, who);
  return { mark, how: 'staged' };
}
// a genuine time skip: fade out, move the clock, fade back in (on an establishing shot when given one). Skipped when the
// hour is already close enough. o: { credit: [title, sub], est: [poi, opts], within (hours, 1.2), hold }
export async function skipTo(m, hour, o = {}) {
  const h = G.sky ? G.sky.hour : hour, gap = Math.abs(((hour - h + 36) % 24) - 12);
  if (12 - gap <= (o.within ?? 1.2)) { G.sky.setTime(hour); G.sky.locked = true; return false; }
  const wasCine = m.cineOn;
  await m.fade(1, 0.7);
  G.sky.setTime(hour); G.sky.locked = true; if (o.weather) G.sky.setWeather(o.weather, true, true);
  if (o.then) o.then();
  if (o.est) { if (!m.cineOn) m.cine(true); m.establish(o.est[0], { ...(o.est[1] || {}), credit: o.credit || null }); }
  else if (o.credit) G.menus.credit(o.credit[0], o.credit[1] || '');
  await m.fade(0, 0.9);
  if (o.est || o.credit) { await m.wait(o.hold ?? 2.8); G.menus.credit('', ''); }
  if (o.est && !wasCine) m.cine(false);
  return true;
}
// "meet someone": put a person at their place doing their thing (the scene their giver keeps), blip them, and wait for
// Vincent to walk up. Afterwards the mission carries on as if he had walked up to a giver (m.giver is set), so opening()
// gives the same blend and walk-up. o: { text, scene (a scene to use instead), anim, name }
export async function findPerson(m, S, giverId, id, o = {}) {
  const slot = S.people.slotOf(giverId), d = slot && slot.d;
  const sc = o.scene || (d ? (d.scenes.find((s) => !s.hours || (G.sky && ((s.hours[0] <= s.hours[1]) ? G.sky.hour >= s.hours[0] && G.sky.hour < s.hours[1] : G.sky.hour >= s.hours[0] || G.sky.hour < s.hours[1]))) || d.scenes[d.scenes.length - 1]) : { anim: 'idle' });
  const poi = o.poi || (d && d.poi), sp = o.spot || (poi ? { ...at(poi, sc.fwd ?? 2.4, sc.side ?? 0), yaw: poi.faceYaw + (sc.yaw ?? 0) } : { x: m.P.x, z: m.P.z, yaw: 0 });
  // somebody already standing there (a cast member, a giver): use them
  let p = G.peds.list.find((q) => q.person === id && !q.removed && !q.dead && !q.vehicle && dist2(q.x, q.z, sp.x, sp.z) < 30);
  if (p) { for (const s of S.people.slots) if (s.ped === p) s.ped = null; for (const c of S.people.cast) if (c.ped === p) { c.ped = null; if (c.rec) { G.markers.remove(c.rec); c.rec = null; } } adopt(m, p); }
  else {
    p = cast(m, id, sp.x, sp.z, sp.yaw, { anim: o.anim || sc.anim || 'idle', fresh: true }); p.scene = sc; if (sc.prop && p.ch) p.ch.weapon = sc.prop; if (sc.gest && p.ch) p.ch.gest = sc.gest;
    // the car their scene leans on, if it is not already at the kerb
    const c = sc.car; if (c && poi) { const q = at(poi, c.fwd ?? 3.7, c.side ?? 0); if (!G.vehicles.list.some((v) => dist2(v.x, v.z, q.x, q.z) < 2.5)) m.vehicle(c.type || 'calder', q.x, q.z, poi.faceYaw + (c.yaw ?? 0), { color: c.color, locked: true }); }
  }
  p.idleAnim = o.anim || sc.anim || 'idle'; if (p.ch) p.ch.anim = p.idleAnim;
  await m.meet(p, { text: o.text, name: o.name || NAMES[id], color: o.color });
  m.giver = { ped: p, who: NAMES[id], look: id, how: m.P.inVehicle ? 'car' : 'foot', greet: o.greet || null, props: [], extras: [] };
  return p;
}
// walk-and-talk: someone falls in beside Vincent and talks on the way to the car; the banter carries on once they are
// in it and he is driving. Returns the escort (clearFail it to stop following).
export function walkTalk(m, ped, lines, dist = 2.2) {
  const esc = escort(m, ped, dist); ped.runSpeed = Math.max(ped.runSpeed || 0, 5.8);
  if (lines && lines.length) m.banter(lines);
  return esc;
}

export const kb = () => G.input.lastDevice !== 'touch';
// a spot in front of a building: fwd metres out from the door, side metres along the wall
export const at = (p, fwd = 0, side = 0) => ({ x: p.front.x + p.dir.x * fwd + p.dir.z * side, z: p.front.z + p.dir.z * fwd - p.dir.x * side });
export const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
// a spot in the traffic lane nearest a building's entrance (clear of parked cars)
export const lane = (p, along = 0) => ({ x: p.street.x - p.dir.x * 1.75 + p.dir.z * along, z: p.street.z - p.dir.z * 1.75 - p.dir.x * along });
export const face = (a, b) => { a.yaw = yawTo(a, b); if (a.ch) a.ch.yaw = a.yaw; };
// a road node near a point (for dropping pursuit cars onto tarmac)
export const roadNear = (x, z) => { const n = M.nearestNode(x, z); return n ? { x: n.x, z: n.z } : { x, z }; };

// The car waits out of sight while he is inside, and stands exactly where he left it when he comes out. (It used to keep
// whatever speed it had: jumped out of at the pier, it rolled down the beach and was cleared away as sunk.)
export function stash(m, v, spot) {
  const type = v.type, color = v.color, yaw = v.yaw, gone = () => v.removed || v.dead || v.exploded || v.inWater, inv = v.invincible;
  if (!gone()) { v.vx = v.vz = v.vy = 0; v.hidden = true; v.engineOn = false; v.parked = true; v.locked = true; v.invincible = true; }
  // (driven off the pier on the way in: another one is waiting. Nobody plays the whole yacht to be told the car sank)
  return () => {
    if (gone()) { if (!v.removed) v.hidden = true; const n = m.vehicle(type, spot.x, spot.z, yaw, { color, parked: false }); n.locked = false; return n; }
    v.hidden = false; v.locked = false; v.invincible = inv; v.parked = false; v.vx = v.vz = v.vy = 0; v.x = spot.x; v.z = spot.z; v.y = M.groundHeight(spot.x, spot.z); v.yaw = yaw; if (v.wake) v.wake(); return v;
  };
}

// Run a cutscene inside a building. fn(I, x0, z0) stages the actors, fades in and plays; the room is left afterwards.
export async function inside(m, kind, poi, fn, o = {}) {
  const P = m.P;
  await m.fade(1, 0.35);
  m.cine(true);
  m.stopWalks(); // whoever was walking up to the door is through it now
  const I = G.interiors.enter(kind, poi, true);
  if (!o.keepStaff && I.clerk) { G.peds.remove(I.clerk); I.clerk = null; }
  if (o.music !== undefined && G.audio) G.audio.setMusic(o.music);
  const out = () => { if (P.interior && P.interior === I) G.interiors.leave(true); };
  m.onCleanup(out);
  let r;
  try { r = await fn(I, I.x0, I.z0); }
  finally {
    if (!m.dead) { try { await m.fade(1, 0.35); } catch (e) { /* aborted */ } }
    // the scene is over: its cast goes with it. (The room is a real one on the street: left where they sat, they would be
    // seen through its window, and the next scene set here would put a second Elena in the lap of the first.)
    if (I.shell && G.inworld) for (const p of m.peds.slice()) { if (p.removed || p.vehicle || p.followPlayer || G.inworld.at(p.x, p.z, p.y) !== I.shell) continue; m.unpin(p); G.peds.remove(p); }
    out();
  }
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

// Rivals race the player, not the clock: somebody well ahead eases off until he is caught up with, somebody behind finds
// a little more, and nobody runs away while a scene has the player's hands off the wheel. rivals: [{ v, drv, cp, done, speed }]
export function racePace(m, rivals, cps, at) {
  const P = m.P, X = (c) => c[0], Z = (c) => c[1], n = cps.length, legs = [0]; for (let i = n - 1; i > 0; i--) legs.unshift(legs[0] + dist2(X(cps[i]), Z(cps[i]), X(cps[i - 1]), Z(cps[i - 1])));
  const left = (x, z, i) => (i >= n ? 0 : dist2(x, z, X(cps[i]), Z(cps[i])) + legs[i]);
  return m.failIf(() => {
    const mine = left(P.x, P.z, at());
    for (const r of rivals) if (!r.done) { const up = mine - left(r.v.x, r.v.z, r.cp); r.up = up; r.drv.maxSpeed = r.speed * (up > 30 ? 1 - 0.42 * Math.min(1, (up - 30) / 170) : up < -60 ? 1.06 : 1) * (m.cineOn ? 0.7 : 1); }
    return false;
  });
}

// Point-to-point race through checkpoints against AI drivers. Returns the player's finishing place (1 = won).
export async function race(m, car, o) {
  const P = m.P, cps = o.cps, st = o.start, fx = Math.sin(st.yaw), fz = Math.cos(st.yaw), lx = fz, lz = -fx;
  if (G.hud.fadeV < 0.9) await m.fade(1, 0.35); // the grid forms up behind a short black, not in front of him
  car.x = st.x + lx * 2; car.z = st.z + lz * 2; car.yaw = st.yaw; car.vx = car.vz = 0; car.angVel = 0; G.cam.snapBehind(st.yaw);
  const pts = []; let px = st.x, pz = st.z;
  for (const c of cps) { const seg = M.routeBetween(px, pz, c[0], c[1]) || [{ x: c[0], z: c[1] }]; seg.shift(); for (const q of seg) pts.push(q); px = c[0]; pz = c[1]; }
  const rivals = [];
  o.rivals.forEach((rv, i) => { const r = m.driven(rv.type, st.x + lx * (i % 2 ? 2 : -2.2) - fx * (i === 0 ? 0 : 6 + i * 6.5), st.z + lz * (i % 2 ? 2 : -2.2) - fz * (i === 0 ? 0 : 6 + i * 6.5), st.yaw, { kind: 'club', ...(rv.ped || {}) }, { color: rv.color }); r.drv.halt(99999); r.drv.ignoreTraffic = true; r.cp = 0; r.done = false; r.speed = rv.speed; rivals.push(r); });
  P.controlLocked = true; car.handbrake = true; G.hud.fade(0, 0.5);
  if (o.intro) { try { await o.intro(rivals); } catch (e) { if (e && e.abort) throw e; console.error(e); } P.controlLocked = true; car.handbrake = true; }
  for (const n of ['3', '2', '1']) { G.hud.bigMessage(n, '', '#ffd23d', 0.9); if (G.audio) G.audio.play('tick', 0.8); await m.wait(0.9); }
  G.hud.bigMessage('GO!', o.name || '', '#9fe38a', 1.6); if (G.audio) G.audio.play('checkpoint', 0.8); P.controlLocked = false; car.handbrake = false;
  for (const r of rivals) { r.drv.haltT = 0; r.drv.setRoute(pts.map((q) => ({ x: q.x, z: q.z })), r.speed); r.drv.ignoreTraffic = true; }
  const f1 = m.leash(() => (P.vehicle === car ? 0 : dist2(P.x, P.z, car.x, car.z)), 12, 'You left your car.', 'Get back in your <b>car</b>.', 6), f2 = m.failIf(() => car.dead || car.exploded, 'Your car is wrecked.');
  let place = 1, at = 0; const t0 = G.time;
  const f3 = racePace(m, rivals, cps, () => at);
  for (let i = 0; i < cps.length; i++) {
    const c = cps[i], last = i === cps.length - 1; at = i;
    // a race gate across the road: two flare posts and a dashed line, square to the way the race comes in
    const pv = i > 0 ? cps[i - 1] : [st.x, st.z], gy = Math.atan2(c[0] - pv[0], c[1] - pv[1]);
    const b = m.blip({ x: c[0], z: c[1] }, 'race', '', true), mk = m.marker({ x: c[0], z: c[1], r: 10, color: last ? 0x9fe38a : 0xff9a3d, style: 'gate', yaw: gy, inVehicle: 'only' });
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
  m.clearFail(f1); m.clearFail(f2); m.clearFail(f3);
  return { place, rivals };
}

// a companion on foot and in cars: follows the player, rides along, and climbs out when the player does
export function escort(m, ped, dist = 2.6) {
  const P = G.player; ped.follow(dist); ped.runSpeed = Math.max(ped.runSpeed, 6.2);
  return m.failIf(() => { if (ped.dead || ped.removed) return false; if (ped.vehicle && ped.vehicle !== P.vehicle && ped.vehicle.driver !== ped) { ped.leaveVehicle(-1); ped.follow(dist); } else if (!ped.vehicle && ped.state !== 'follow' && ped.followPlayer) ped.follow(dist); return false; }, '');
}

// somebody getting away in a car, who ought not to be home and dry while the player is still finding his keys: he drives flat
// out (`top`, m/s) with the player behind him, and eases off the further back the player is. `cars`: his first, then his escort
export function pace(m, cars, top, { near = 85, far = 260, slow = 0.42 } = {}) {
  const P = G.player, L = [].concat(cars);
  return m.failIf(() => {
    const v = L[0].v, k = Math.min(1, Math.max(0, (dist2(P.x, P.z, v.x, v.z) - near) / (far - near)));
    for (const c of L) if (c.drv && c.drv.mode === 'route' && !c.chasing && !c.deployed) c.drv.maxSpeed = (top + (c === L[0] ? 0 : 0.5)) * (1 - (1 - slow) * k);
    return false;
  }, '');
}
// "get somebody into a vehicle": waits until `done()`, and sees to it that there is one to get into. When everything nearby
// has been shot up, sunk or left behind, a car stands ready where he is not looking (`spot`, or somewhere round about), marked
export async function intoVehicle(m, done, spot = null, type = 'calder') {
  const P = G.player; let t = 0, car = null, tag = null;
  const good = (v) => !v.removed && !v.dead && !v.exploded && !v.inWater && !v.locked && v.s.kind !== 'bike' && v.health > 150 && !(v.tumble && v.tumble.flipped) && v.owner !== 'police' && (!v.driver || (v.ai && v.ai.mode === 'cruise')) && dist2(v.x, v.z, P.x, P.z) < 80;
  const free = (x, z) => dist2(x, z, P.x, P.z) > 14 && !M.isWater(x, z) && !G.col.pointBlocked(x, z, 2.6, M.groundHeight(x, z) + 0.3, M.groundHeight(x, z) + 1.6) && !G.vehicles.list.some((v) => !v.removed && dist2(v.x, v.z, x, z) < 5.5) && !inView(x, M.groundHeight(x, z), z, 200);
  const place = () => {
    if (spot && dist2(spot.x, spot.z, P.x, P.z) < 80 && free(spot.x, spot.z)) return { yaw: 0, ...spot };
    for (let r = 20; r <= 62; r += 7) { let any = null; for (let k = 0; k < 14; k++) { const a = P.yaw + Math.PI + (k & 1 ? -1 : 1) * Math.ceil(k / 2) * (TAU / 14), x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r; if (!free(x, z)) continue; const q = { x, z, yaw: M.isRoad(x, z + 22) && M.isRoad(x, z - 22) ? 0 : Math.PI / 2 }; if (M.isRoad(x, z)) return q; any = any || q; } if (any && r > 40) return any; }
    return null;
  };
  await m.until(() => {
    if (done()) return true;
    if (P.inVehicle || P.interior || (t -= G.dt) > 0) return false; t = 1.5;
    if (G.vehicles.list.some(good)) return false;
    const q = place(); if (!q) return false;
    if (tag) m.unblip(tag); car = m.vehicle(type, q.x, q.z, q.yaw, {}); tag = m.blip(car, 'dest', car.s.name, true); return false;
  });
  if (tag) m.unblip(tag);
}

// ====================================================================== places
// Where scenes are staged. Each set names the interior kind it plays in, and the marks inside it (metres from the room's
// north-west corner). The world stream is building dedicated rooms; when one lands, change `kind` (and the marks) here.
// The world builds these as dedicated story rooms (interiors.js); `stand` is what plays if a room is missing.
export const SETS = {
  diner: { kind: 'diner', mood: 'warm' },                                   // Rosa's; Dot's Coffee is the diner's cafe variant
  newsroom: { kind: 'office', mood: 'cool' },                               // the Ledger's city desk: Elena's desk, the copier, the board
  anchorBack: { kind: 'backroom', stand: 'bar', mood: 'warm' },            // the Rusty Anchor back room: card table, safe, desk
  vip: { kind: 'vip', stand: 'club', mood: 'neon' },                       // Saint's room over the dance floor: U-sofa, bar, safe
  exec: { kind: 'penthouse', stand: 'meridian', mood: 'cool' },            // Lang's floor of Meridian Tower: desk, visitor chairs, the model
  lobby: { kind: 'meridian', mood: 'warm' },                                // the atrium, for the fundraiser
  bullpen: { kind: 'bullpen', stand: 'police', mood: 'cool' },             // a precinct squad room: desks, board, the captain's office
  interrogation: { kind: 'interrogation', stand: 'police', mood: 'cool' }, // suspect, cop, mirror
  ward: { kind: 'ward', stand: 'hospital', mood: 'cool' },                 // a recovery ward: four beds and the nurses' station
  rosaFlat: { kind: 'apartment', stand: 'safehouse', mood: 'warm' },       // Rosa's flat: sofa, table, window, bed
  hangar: { kind: null, mood: 'cool' },                                     // no room: the hangar scenes play on the apron
};
// the interior kind a set plays in: the dedicated room when the world has it, the stand-in otherwise
export function setKind(name) { const s = SETS[name]; if (!s) return name; const T = G.interiors && G.interiors.T; if (s.kind && T && !T[s.kind] && s.stand) return s.stand; return s.kind; }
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
  m.perches.set(e, { x: px, z: pz, y: r.y }); e.perch = { x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, y: r.y }; e.y = r.y; if (e.ch) e.ch.y = r.y;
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
      const crew = []; for (const wp of w.crew || ['pistol']) { const ex = fr.x + rand(-1.2, 1.2), ez = fr.z + rand(-1.2, 1.2), e = m.enemy(ex, ez, w.faction || 'hale', wp, { guard: false }); e.showWeapon(true); e.comeIn(ex, ez, crew.length * 0.55, (q) => q.attack(o.target || G.player)); crew.push(e); } // through the door, one after another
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

// An epilogue told over the city: voice-over lines spread across a few shots instead of one long hold (a new shot every
// line or two). shots: functions that frame a shot; lines: [[NAME, 'text', { fx }], ...] (nulls are skipped).
export async function reel(m, shots, lines) {
  const L = lines.filter(Boolean), n = L.length, k = shots.length; let cur = -1;
  for (let i = 0; i < n; i++) {
    const j = Math.min(k - 1, Math.floor((i * k) / Math.max(1, n)));
    if (j !== cur && !m.skipTalk) { cur = j; shots[j](); }
    await m.say(L[i][0], L[i][1], L[i][2] || {});
  }
}

// Burn the getaway car where it stands. It catches at once and goes up only when the player is well clear of it: set off
// beside him, the blast took the clean car with it (chain reaction) and failed the job on the spot.
// Call it after the mission has cleared its fail rules: it watches the distance through one.
export function torch(m, v) {
  const P = G.player; if (!v || v.removed || v.exploded) return;
  v.locked = true; v.ignite();
  m.failIf(() => { if (v.burning > 0 && !v.exploded && dist2(P.x, P.z, v.x, v.z) < 26) v.burning = Math.min(v.burning, 2); return false; });
}
