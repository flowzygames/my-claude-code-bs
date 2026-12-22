// The people Vincent knows, out in the world doing something that fits them: Jax under a car, Petrov feeding gulls,
// Okafor leaning on her unmarked car with a coffee. This file is the machinery; who they are, where they stand and what
// they say lives in story.js (so every line is a literal the voice extractor can find).
//
// A GIVER is a person with work for Vincent: one per mission (several missions can share a person). While the mission
// is available they are there, keeping their hours, with a blip on the map and nothing glowing in the street.
//   - walk up to them (about 8 m, able to see them) or pull up and stop beside them, and the mission begins: the follow
//     camera blends into the first shot, they notice him, turn and say hello
//   - walk past within about 25 m and they call out
//   - turn up wanted or mid-fight and they wave him off
//   - a "Talk to ..." prompt appears only right next to them, as a fallback
//   - some missions ring the player instead, while he is driving: a call, then a destination
// A CAST entry is someone hanging about their place between missions, with a short voiced exchange when he walks up.
import * as THREE from 'three';
import { G } from '../g.js';
import { dist2, clamp, rand } from '../util.js';
import * as M from '../world/map.js';
import { inView } from '../entities/traffic.js';
const { groundHeight } = M;
import { at, look as castLook, opening } from './storykit.js';

export const hourNow = () => (G.sky && G.sky.hour != null ? G.sky.hour : 12);
export const inHours = (h, a, b) => (a <= b ? h >= a && h < b : h >= a || h < b);
// what a greeting can know: the hour, the state Vincent is in, the car he came in, the last thing he did
export function context(S) {
  const P = G.player, h = hourNow(), v = P.vehicle;
  return {
    hour: h, night: h >= 20.5 || h < 5, dawn: h >= 5 && h < 7.5, morning: h >= 5 && h < 11, day: h >= 7.5 && h < 19, evening: h >= 17 && h < 20.5,
    hurt: P.health < P.maxHealth * 0.45, car: !!v, cop: !!(v && (v.type === 'cruiser' || v.owner === 'police')), brigand: !!(v && v.type === 'brigand'), bike: !!(v && v.s && v.s.kind === 'bike'),
    suit: ['suit', 'white', 'kingpin'].includes(P.outfit), rich: P.money > 60000, rain: !!(G.sky && G.sky.w && G.sky.w.rain > 0.5),
    last: S.lastDone || null, flags: S.flags, has: (x) => S.done.has(x), trust: S.trust,
  };
}
// the first scene in the list whose hours include now
export const sceneFor = (scenes, h = hourNow()) => scenes.find((s) => !s.hours || inHours(h, s.hours[0], s.hours[1])) || scenes[scenes.length - 1];
// where a scene puts someone: a point in front of the place, and the way they face (yaw is relative to the street).
// A scene can also give an absolute { x, z } instead.
export function spotOf(poi, sc) { const p = sc.x != null ? { x: sc.x, z: sc.z } : at(poi, sc.fwd ?? 2.4, sc.side ?? 0); return { x: p.x, z: p.z, yaw: (poi.faceYaw || 0) + (sc.yaw ?? 0) }; }
const lookIdOf = (d) => (typeof d.look === 'string' ? d.look : (d.who || 'someone').toLowerCase().replace(/[^a-z]/g, ''));

// ---------------------------------------------------------------- gulls (Petrov's audience)
let _gullGeo = null;
function gullParts() {
  if (_gullGeo) return _gullGeo;
  const body = new THREE.SphereGeometry(0.1, 6, 4); body.scale(0.85, 0.8, 1.7);
  const head = new THREE.SphereGeometry(0.055, 6, 4);
  const wing = new THREE.PlaneGeometry(0.34, 0.12); wing.translate(0.17, 0, 0);
  const white = new THREE.MeshLambertMaterial({ color: 0xf2f2ee }), grey = new THREE.MeshLambertMaterial({ color: 0x9aa0a6, side: THREE.DoubleSide }), beak = new THREE.MeshLambertMaterial({ color: 0xe8b030 });
  const bk = new THREE.ConeGeometry(0.018, 0.07, 4); bk.rotateX(Math.PI / 2);
  _gullGeo = { body, head, wing, white, grey, beak, bk }; return _gullGeo;
}
export function gullFlock(x, z, n = 5, r = 2.4) {
  const P = gullParts(), birds = [];
  for (let i = 0; i < n; i++) {
    const g = new THREE.Group(), b = new THREE.Mesh(P.body, P.white), h = new THREE.Mesh(P.head, P.white), k = new THREE.Mesh(P.bk, P.beak), wl = new THREE.Mesh(P.wing, P.grey), wr = new THREE.Mesh(P.wing, P.grey);
    b.position.y = 0.16; h.position.set(0, 0.27, 0.15); k.position.set(0, 0.26, 0.21); wl.position.set(0.05, 0.2, 0); wr.position.set(-0.05, 0.2, 0); wr.rotation.y = Math.PI;
    g.add(b, h, k, wl, wr); const a = rand(0, Math.PI * 2), rr = rand(0.7, r), px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
    g.position.set(px, groundHeight(px, pz), pz); g.rotation.y = rand(0, Math.PI * 2); if (G.scene) G.scene.add(g);
    birds.push({ g, h, wl, wr, x: px, z: pz, y: g.position.y, vy: 0, vx: 0, vz: 0, t: rand(0, 5), fly: false, hop: 0 });
  }
  const flock = { birds, cx: x, cz: z, gone: false,
    update(dt, scare) {
      for (const q of birds) {
        q.t += dt;
        if (!q.fly && scare && (scare(q) || false)) { q.fly = true; const a = Math.atan2(q.x - G.player.x, q.z - G.player.z) + rand(-0.7, 0.7); q.vx = Math.sin(a) * rand(3, 5); q.vz = Math.cos(a) * rand(3, 5); q.vy = rand(2.4, 3.6); q.g.rotation.y = a; }
        if (q.fly) { q.vy = Math.min(q.vy + dt * 1.2, 4.5); q.x += q.vx * dt; q.z += q.vz * dt; q.y += q.vy * dt; const f = Math.sin(q.t * 22) * 0.9; q.wl.rotation.z = f; q.wr.rotation.z = -f; q.g.position.set(q.x, q.y, q.z); if (q.y > 40) q.g.visible = false; continue; }
        // on the ground: peck, waddle, the odd hop for a crumb
        q.h.position.y = 0.27 - Math.max(0, Math.sin(q.t * 3.1 + q.x)) * 0.09; q.h.position.z = 0.15 + Math.max(0, Math.sin(q.t * 3.1 + q.x)) * 0.04;
        if (q.hop > 0) { q.hop -= dt; const k = 1 - Math.abs(q.hop - 0.25) * 4; q.g.position.y = q.y + Math.max(0, k) * 0.12; q.x += Math.sin(q.g.rotation.y) * dt * 0.9; q.z += Math.cos(q.g.rotation.y) * dt * 0.9; q.g.position.x = q.x; q.g.position.z = q.z; }
        else if (Math.random() < dt * 0.35) { q.hop = 0.5; q.g.rotation.y += rand(-1.2, 1.2); if (dist2(q.x, q.z, flock.cx, flock.cz) > r + 0.5) q.g.rotation.y = Math.atan2(flock.cx - q.x, flock.cz - q.z); }
        const fl = Math.sin(q.t * 0.7) > 0.96 ? Math.sin(q.t * 18) * 0.5 : 0; q.wl.rotation.z = 0.15 + fl; q.wr.rotation.z = -0.15 - fl;
      }
    },
    dispose() { flock.gone = true; for (const q of birds) if (q.g.parent) q.g.parent.remove(q.g); },
  };
  return flock;
}

// ---------------------------------------------------------------- the people
export class People {
  constructor(S) { this.S = S; this.slots = []; this.cast = []; this.phones = []; this.nudges = []; this.orphans = []; this.linger = []; this._tT = 0; this._trouble = null; this.awayT = {}; }
  // a mission giver. d: { who, look, kind, speaker, poi, glyph, color, scenes, place: { r }, greet(c), callout(c), refuse(c, why), prompt, r, carR }
  addGiver(id, d) {
    const slot = { id, d, lookId: lookIdOf(d), ped: null, props: [], extras: [], gulls: null, scene: null, spot: null, armed: true, callT: 0, refuseT: 0, handed: false, losT: 0, los: false, faceT: 0, nearT: 0 };
    if (!d.scenes || !d.scenes.length) d.scenes = [{ fwd: d.fwd ?? 2.4, side: d.side ?? 0, anim: d.anim || 'idle' }];
    const sp0 = spotOf(d.poi, sceneFor(d.scenes));
    const live = () => this.S.available(id) && !this.S.pending.some((q) => q.start === id) && !G.missions.busy && G.mode === 'play';
    slot.live = live;
    slot.rec = G.markers.add({ x: sp0.x, z: sp0.z, r: d.place ? (d.place.r || 30) : 2.4, style: 'none', name: d.who,
      when: live, prompt: d.place ? null : () => d.prompt || `Talk to ${d.who}`, onUse: d.place ? null : () => this.begin(slot),
      blip: { type: 'mission', glyph: d.glyph || '?', color: '#' + (d.color ?? 0xffd23d).toString(16).padStart(6, '0'), far: true } });
    if (d.place) slot.rec.inVehicle = true;
    this.slots.push(slot);
    return slot;
  }
  // someone hanging about between missions. d: { id (who they are), poi, scenes, name, look, color, when(), sets() }
  addCast(d) { const c = { ...d, ped: null, props: [], extras: [], gulls: null, said: 0, key: '', talking: false, visit: false, rec: null }; if (!c.scenes) c.scenes = [{ fwd: d.fwd, side: d.side, anim: d.anim, yaw: d.yaw }]; this.cast.push(c); return c; }
  // ring the player about mission id while he is driving; the mission starts when the call ends
  addPhone(id, caller, lines, o = {}) { this.phones.push({ id, caller, lines, text: o.text || '', wait: o.wait ?? 35, t: 0, rang: false }); }
  // a text from the giver when a mission has been waiting a while
  addNudge(id, from, body, after = 240) { this.nudges.push({ id, from, body, after, t: 0, sent: false }); }
  slotOf(id) { return this.slots.find((s) => s.id === id) || null; }
  // what the giver of mission id would say on seeing him now (for scripts that find the person some other way)
  greetFor(id) { const s = this.slotOf(id); return s && s.d.greet ? s.d.greet(context(this.S)) : null; }
  // is this person already standing somewhere (or busy in a mission)?
  _taken(lookId, except) {
    for (const s of this.slots) if (s !== except && s.lookId === lookId && (s.ped || s.handed)) return true;
    for (const c of this.cast) if (c !== except && c.id === lookId && c.ped) return true;
    return false;
  }
  _look(d) { return typeof d.look === 'object' && d.look ? d.look : castLook(lookIdOf(d)) || undefined; }

  // ---- spawning a scene: the person, what they are leaning on, who is with them
  // people turn up where nobody is looking: far off, out of view, behind a black screen (or, when he stands there staring
  // at the very spot, after a while anyway)
  _unseen(o, sp, dd) {
    if (dd > 72 || (G.hud && G.hud.fadeV > 0.6) || !inView(sp.x, M.groundHeight(sp.x, sp.z), sp.z, 120)) { o._stare = 0; return true; }
    o._stare = (o._stare || 0) + (G.dt || 0.016); if (o._stare > 7) { o._stare = 0; return true; } return false;
  }
  _spawnScene(owner, d, poi, scenes, lookId) {
    const sc = sceneFor(scenes), sp = spotOf(poi, sc);
    owner.scene = sc; owner.spot = sp; owner.hourKey = scenes.indexOf(sc);
    for (const c of [...(sc.car ? [sc.car] : []), ...(sc.cars || [])]) {
      const q = spotOf(poi, c), v = G.vehicles.spawn(c.type || 'calder', q.x, q.z, q.yaw, { parked: true, persist: true, owner: 'story', locked: true, color: c.color ?? 0x3a3f46 });
      v.storyProp = true; v.propName = c.name || 'car'; owner.props.push(v);
    }
    const ped = G.peds.spawn({ x: sp.x, z: sp.z, yaw: sp.yaw, look: this._look(d), kind: d.kind || 'civ', name: d.who || d.name, persist: true, invincible: true, state: 'stand', role: 'story', anim: sc.anim || 'idle', noFlee: true });
    ped.idleAnim = sc.anim || 'idle'; ped.person = lookId; ped.homeYaw = sp.yaw; ped.scene = sc;
    if (sc.prop && ped.ch) ped.ch.weapon = sc.prop;
    if (sc.gest && ped.ch) ped.ch.gest = sc.gest;
    owner.ped = ped;
    for (const e of sc.extras || []) {
      const q = spotOf(poi, e), xp = G.peds.spawn({ x: q.x, z: q.z, yaw: q.yaw, look: e.look ? castLook(e.look) : undefined, kind: e.kind || 'civ', name: e.name, persist: true, invincible: true, state: 'stand', role: 'story', anim: e.anim || 'idle', noFlee: true });
      xp.idleAnim = e.anim || 'idle'; if (e.look) xp.person = e.look; if (e.prop && xp.ch) xp.ch.weapon = e.prop; xp.extraOf = lookId; xp.tag = e.tag || null; owner.extras.push(xp);
    }
    if (sc.gulls) { const g = spotOf(poi, sc.gulls); owner.gulls = gullFlock(g.x, g.z, sc.gulls.n || 5, sc.gulls.r || 2.2); }
    return ped;
  }
  // take a scene down. Anything the player could be looking at (a parked car, the man's company, the gulls) is left
  // where it is until he has gone, so nothing blinks out of existence in front of him. force: clear it all now.
  _clearScene(owner, force = false) {
    const P = G.player, seen = (o) => !force && !P.interior && dist2(o.x, o.z, P.x, P.z) < 75;
    const lose = (kind, o) => { if (seen(o)) this.linger.push({ kind, o }); else if (kind === 'ped') G.peds.remove(o); else if (kind === 'veh') G.vehicles.removeVehicle(o); else o.dispose(); };
    if (owner.ped && !owner.ped.removed) lose('ped', owner.ped); owner.ped = null;
    for (const x of owner.extras || []) if (!x.removed && !x.adopted) lose('ped', x); if (owner.extras) owner.extras.length = 0;
    for (const v of owner.props) if (!v.removed && !v.adopted && v !== P.vehicle) lose('veh', v); owner.props.length = 0;
    if (owner.gulls) { lose('gulls', { x: owner.gulls.cx, z: owner.gulls.cz, dispose: owner.gulls.dispose, gulls: owner.gulls }); owner.gulls = null; }
  }
  _lingerTick(dt) {
    const P = G.player;
    for (let i = this.linger.length - 1; i >= 0; i--) {
      const L = this.linger[i], o = L.o;
      if (L.kind === 'gulls') o.gulls.update(dt, (q) => dist2(q.x, q.z, P.x, P.z) < (P.inVehicle ? 9 : 3.6));
      if ((o.removed) || P.remote || dist2(o.x, o.z, P.x, P.z) > 95) { this.linger.splice(i, 1); if (!o.removed) { if (L.kind === 'ped') G.peds.remove(o); else if (L.kind === 'veh') G.vehicles.removeVehicle(o); else o.dispose(); } }
    }
  }
  clear() { for (const s of this.slots) { this._clearScene(s, true); s.handed = false; } for (const c of this.cast) { this._clearScene(c, true); c.talking = false; if (c.rec) { G.markers.remove(c.rec); c.rec = null; } } for (const o of this.orphans) if (!o.ped.removed) G.peds.remove(o.ped); this.orphans.length = 0; for (const L of this.linger) { const o = L.o; if (o.removed) continue; if (L.kind === 'ped') G.peds.remove(o); else if (L.kind === 'veh') G.vehicles.removeVehicle(o); else o.dispose(); } this.linger.length = 0; }

  // ---- trouble: wanted, or a fight going on around him
  trouble() {
    const P = G.player;
    if (G.police && G.police.level > 0) return 'wanted';
    if (P.lastShotT != null && G.time - P.lastShotT < 6) return 'fight';
    this._tT -= G.dt; if (this._tT <= 0) { this._tT = 0.5; this._trouble = null; for (const p of G.peds.list) if (p.hostile && !p.dead && p.state === 'attack' && dist2(p.x, p.z, P.x, P.z) < 45) { this._trouble = 'fight'; break; } }
    return this._trouble;
  }
  _los(o, ped) {
    o.losT -= G.dt; if (o.losT > 0) return o.los; o.losT = 0.25;
    const P = G.player; o.los = !G.col || G.col.lineOfSight(P.x, (P.y || 0) + (P.inVehicle ? 1.2 : 1.6), P.z, ped.x, (ped.y || 0) + 1.5, ped.z);
    return o.los;
  }
  // a line from someone in the street (voiced, subtitled, nobody stops what they are doing)
  _say(ped, lines, gest = 'wave') {
    if (!lines || !lines.length || G.missions.talking) return;
    G.missions.chat(lines);
    if (ped && ped.ch) { ped.faceTarget = G.player; ped.ch.gest = gest; ped.ch.lookAt = null; ped._lookP = 5; }
  }

  // ---- a mission begins: hand the living person to the script
  begin(slot) {
    const S = this.S, P = G.player; if (G.missions.busy || G.mode !== 'play' || !S.available(slot.id)) return;
    const why = this.trouble(); if (why) { this._refuse(slot, why, true); return; }
    G.missions.flushChat();
    const c = context(S), d = slot.d;
    slot.handed = true;
    const giver = { ped: slot.ped, who: d.who, look: slot.lookId, speaker: d.speaker, how: P.inVehicle ? 'car' : 'foot', ctx: c, greet: d.greet ? d.greet(c) : null,
      props: slot.props.slice(), extras: slot.extras.slice(), scene: slot.scene, spot: slot.spot, place: !!d.place, gulls: slot.gulls };
    if (slot.ped) { slot.ped.faceTarget = null; if (slot.ped.ch) slot.ped.ch.gest = ''; }
    // a script that does not stage its own walk-up (storykit opening()) gets one first: the camera eases in, Vincent
    // walks the last few metres, the giver turns and says their greeting; then the script takes over (keeping the
    // letterbox if it goes straight into a scene, handing the camera back if it goes straight into play)
    const def = G.missions.defs.get(slot.id), ped = slot.ped;
    const prelude = def && !def.ownOpening && ped && !d.place ? async (m) => {
      await opening(m, ped, { name: d.speaker || (slot.lookId || '').toUpperCase(), dist: 1.9 });
      m.holdCine();
    } : null;
    const started = G.missions.start(slot.id, { giver, prelude });
    Promise.resolve(started).then(() => this._back(slot), () => this._back(slot));
  }
  // after the mission: whatever the script did not keep goes back to the slot
  _back(slot) {
    slot.handed = false; slot.armed = false;
    if (slot.ped && (slot.ped.removed || slot.ped.adopted)) slot.ped = null;
    slot.extras = slot.extras.filter((x) => !x.removed && !x.adopted);
    slot.props = slot.props.filter((v) => !v.removed && !v.adopted);
    if (!slot.ped) this._clearScene(slot);
  }
  _refuse(o, why, force = false) {
    if (!force && G.time < o.refuseT) return; o.refuseT = G.time + 20;
    const d = o.d || o, c = context(this.S), lines = d.refuse ? d.refuse(c, why) : null;
    this._say(o.ped, lines, 'shake');
  }
  // a person comes back from a mission (the script is done with them): if they have somewhere to be, they go there
  reclaim(ped) {
    if (!ped.person || !(this.slots.some((s) => s.lookId === ped.person) || this.cast.some((c) => c.id === ped.person))) return false;
    if (G.player.interior || dist2(ped.x, ped.z, G.player.x, G.player.z) > 80) return false;
    ped.persist = true; ped.hostile = false; ped.followPlayer = false; if (ped.vehicle) return false; this.orphans.push({ ped, t: 0 }); return true; }
  _home(ped, owner) {
    owner.ped = ped; ped.role = 'story'; ped.persist = true; ped.invincible = true; ped.adopted = false; ped.faceTarget = null; ped.lookTo = null;
    if (ped.ch) { ped.ch.gest = ''; ped.ch.lookAt = null; ped.ch.weapon = owner.scene && owner.scene.prop || 'none'; }
    const sp = owner.spot, sc = owner.scene;
    const settle = (p) => { p.stand(sc.anim || 'idle', sp.yaw); p.idleAnim = sc.anim || 'idle'; p.homeYaw = sp.yaw; };
    if (dist2(ped.x, ped.z, sp.x, sp.z) < 0.6) settle(ped); else { ped.idleAnim = 'idle'; ped.goTo(sp.x, sp.z, false, settle, 0.4); }
  }
  _adoptOrphan(ped) {
    const P = G.player, near = (sp) => dist2(ped.x, ped.z, sp.x, sp.z) < 70;
    for (const s of this.slots) {
      if (s.lookId !== ped.person || s.handed || (s.ped && !s.ped.removed) || !s.live() || s.d.place) continue;
      const sc = sceneFor(s.d.scenes), sp = spotOf(s.d.poi, sc); if (!near(sp)) continue;
      s.scene = sc; s.spot = sp; s.armed = false; this._home(ped, s); return true;
    }
    for (const c of this.cast) {
      if (c.id !== ped.person || c.ped || !c.when()) continue;
      const sc = sceneFor(c.scenes), sp = spotOf(c.poi, sc); if (!near(sp)) continue;
      c.scene = sc; c.spot = sp; c.visit = dist2(P.x, P.z, sp.x, sp.z) < 25; this._home(ped, c); return true;
    }
    return false;
  }

  // ---- every frame
  update(dt) {
    const S = this.S, P = G.player, busy = G.missions.busy;
    const free = G.mode === 'play' && !busy && !P.interior && !P.dead && S.done.has('welcome');
    if (this.linger.length) this._lingerTick(dt);
    // people just back from a mission
    for (let i = this.orphans.length - 1; i >= 0; i--) {
      const o = this.orphans[i]; o.t += dt;
      if (o.ped.removed || o.ped.dead) { this.orphans.splice(i, 1); continue; }
      if (busy) { if (o.t > 2) { G.peds.remove(o.ped); this.orphans.splice(i, 1); } continue; }
      if (this._adoptOrphan(o.ped)) { this.orphans.splice(i, 1); continue; }
      if (o.t > 2.5) { this.orphans.splice(i, 1); const p = o.ped; if (dist2(p.x, p.z, P.x, P.z) > 40 || P.remote) G.peds.remove(p); else { p.persist = false; p.role = 'civ'; p.invincible = false; p.block = null; p.setState('walk'); } } // nowhere to be: they head off down the street
    }
    const h = hourNow();
    for (const s of this.slots) {
      if (s.gulls) s.gulls.update(dt, (q) => dist2(q.x, q.z, P.x, P.z) < (P.inVehicle ? 9 : 3.6));
      if (s.handed) continue;
      const live = s.live(), d = s.d;
      const sc = s.ped ? s.scene : sceneFor(d.scenes, h), sp = s.ped ? s.spot : spotOf(d.poi, sc);
      const dd = dist2(P.x, P.z, sp.x, sp.z);
      if (d.place) { // a place, not a person: arriving starts it
        s.rec.x = sp.x; s.rec.z = sp.z;
        if (live && free && dd < (d.place.r || 30) && !this.trouble()) this.begin(s);
        continue;
      }
      if (live && free && dd < 115 && !s.ped && !this._taken(s.lookId, s) && this._unseen(s, sp, dd)) { this._spawnScene(s, d, d.poi, d.scenes, s.lookId); s.armed = dd > (d.r || 8.5) + 3; }
      else if (s.ped && (!live || dd > 150 || P.remote) && !busy) this._clearScene(s);
      else if (s.ped && dd > 90 && sceneFor(d.scenes, h) !== s.scene) this._clearScene(s); // their hours changed while nobody was looking
      if (s.ped) { s.rec.x = s.ped.x; s.rec.z = s.ped.z; } else { s.rec.x = sp.x; s.rec.z = sp.z; }
      if (s.ped && live && free) this._react(s, dt, dist2(P.x, P.z, s.ped.x, s.ped.z));
    }
    // between missions
    for (const c of this.cast) {
      if (c.talking) continue;
      const want = free && c.when(), sc = c.ped ? c.scene : sceneFor(c.scenes, h), sp = c.ped ? c.spot : spotOf(c.poi, sc), dd = dist2(P.x, P.z, sp.x, sp.z);
      if (want && dd < 90 && !c.ped && !this._taken(c.id, c) && this._unseen(c, sp, dd)) { this._spawnScene(c, c, c.poi, c.scenes, c.id); c.visit = false; }
      else if (c.ped && (!want || dd > 120) && !busy) { this._clearScene(c); if (c.rec) { G.markers.remove(c.rec); c.rec = null; } }
      if (c.gulls) c.gulls.update(dt, (q) => dist2(q.x, q.z, P.x, P.z) < (P.inVehicle ? 9 : 3.6));
      if (!c.ped || !free) continue;
      if (!c.rec) c.rec = G.markers.add({ x: c.ped.x, z: c.ped.z, obj: c.ped, r: 2.2, style: 'none', when: () => !G.missions.busy && G.mode === 'play' && !!c.ped && !c.talking, prompt: () => `Talk to ${c.name}`, onUse: () => this._castTalk(c) });
      const pd = dist2(P.x, P.z, c.ped.x, c.ped.z);
      // walk up and they talk; leave and come back for the next one
      if (pd > 18) c.visit = false;
      else if (!c.visit && !P.inVehicle && pd < 3.4 && !this.trouble() && this._los(c, c.ped)) { c.visit = true; this._castTalk(c); }
      this._eyes(c, pd, dt);
    }
    // calls that start missions, texts that nudge
    if (free) {
      for (const ph of this.phones) {
        if (!S.available(ph.id) || S.pending.some((q) => q.start === ph.id)) { ph.t = 0; ph.rang = false; continue; }
        ph.t += dt; const drive = P.inVehicle && P.vehicle.speed > 4;
        if (ph.rang || G.missions.talking || ph.t < ph.wait || !(drive || ph.t > ph.wait + 150)) continue;
        const sl = this.slotOf(ph.id); if (sl && sl.ped && dist2(P.x, P.z, sl.ped.x, sl.ped.z) < 80) continue; // already on his way
        ph.rang = true;
        G.missions.call(ph.caller, ph.lines, { onEnd: (cut) => { if (cut) { ph.rang = false; return; } if (!G.missions.busy && S.available(ph.id)) G.missions.start(ph.id, { via: 'phone' }); } });
      }
      for (const n of this.nudges) { if (n.sent || !S.available(n.id)) { if (!S.available(n.id)) n.t = 0; continue; } n.t += dt; if (n.t > n.after && !G.missions.talking) { n.sent = true; S.text(n.from, n.body, 1); } }
    }
  }
  // the approach: call-outs, refusals, and the walk-up that starts the mission
  _react(s, dt, d) {
    const P = G.player, ped = s.ped, D = s.d, r = D.r || 8.5;
    if (!s.armed && d > r + 4) s.armed = true;
    const los = d < 30 ? this._los(s, ped) : false, why = d < 18 ? this.trouble() : null;
    if (why) { if (los && d < 16) this._refuse(s, why); }
    else if (los) {
      const walkUp = !P.inVehicle && d < r && !P.aiming && (Math.hypot(P.vx || 0, P.vz || 0) < 1 || ((P.vx || 0) * (ped.x - P.x) + (P.vz || 0) * (ped.z - P.z)) > -0.2 * d);
      const pullUp = P.inVehicle && d < (D.carR || 15) && P.vehicle.speed < 2;
      if (s.armed && (walkUp || pullUp)) { this.begin(s); return; }
      // (just back from a mission beside them, the walk-up waits until he has stepped away; the prompt works at once)
      if (!P.inVehicle && d > r + 1.5 && d < 25 && G.time > s.callT && s.armed) { s.callT = G.time + 80; this._say(ped, D.callout ? D.callout(context(this.S)) : null, 'wave'); }
    }
    this._eyes(s, d, dt);
  }
  // heads turn: someone who has called out keeps an eye on him, then goes back to what they were doing
  _eyes(o, d, dt) {
    const ped = o.ped; if (!ped || !ped.ch) return;
    const sc = o.scene || {};
    // the small business of their scene: Petrov tossing crumbs, and so on
    if (sc.fidget && !(ped._lookP > 0)) { ped._fidT = (ped._fidT ?? rand(2, 5)) - dt; if (ped._fidT <= 0) { ped._fidT = rand(4, 7); ped.ch.gest = sc.fidget; ped._fidOff = 1.4; } if (ped._fidOff > 0) { ped._fidOff -= dt; if (ped._fidOff <= 0) ped.ch.gest = sc.gest || ''; } }
    if (ped._lookP > 0) { ped._lookP -= dt; ped.ch.lookAt = { x: G.player.x, y: (G.player.y || 0) + 1.6, z: G.player.z }; if (ped._lookP <= 0 || d > 40) { ped._lookP = 0; ped.faceTarget = null; ped.ch.gest = sc.gest || ''; ped.ch.lookAt = null; if (ped.homeYaw != null) ped.faceTarget = { x: ped.x + Math.sin(ped.homeYaw) * 6, z: ped.z + Math.cos(ped.homeYaw) * 6 }; } } // turn back, not snap back
    else if (d < 7 && ped.ch && !ped.ch.lookAt) ped.ch.lookAt = { x: G.player.x, y: (G.player.y || 0) + 1.6, z: G.player.z };
    else if (d >= 7 && ped.ch.lookAt && !(ped._lookP > 0)) ped.ch.lookAt = null;
    if (ped.ch.lookAt && d < 7) { const L = ped.ch.lookAt; L.x = G.player.x; L.z = G.player.z; L.y = (G.player.y || 0) + 1.6; }
  }
  _castTalk(c) {
    if (c.talking || G.missions.talking || !c.ped) return;
    const sets = c.sets(), key = sets.map((s) => s[0][1]).join('|'); if (key !== c.key) { c.key = key; c.said = 0; }
    const lines = sets[Math.min(c.said, sets.length - 1)]; c.said++;
    const ped = c.ped, P = G.player; c.talking = true;
    const anim = ped.idleAnim, low = anim === 'kneel' || anim === 'sit';
    ped.faceTarget = P; if (low) ped.stand('idle'); else ped.stand(anim === 'smoke' || anim === 'phone' ? anim : 'talk'); ped.faceTarget = P;
    if (ped.ch) { ped.ch.lookAt = { x: P.x, y: P.y + 1.7, z: P.z }; ped.ch.gest = 'talk'; }
    G.missions.chat(lines).then(() => { c.talking = false; if (!ped.removed && c.scene) { ped.stand(c.scene.anim || 'idle', c.spot ? c.spot.yaw : null); ped.faceTarget = null; if (ped.ch) { ped.ch.gest = ''; ped.ch.lookAt = null; } } });
  }
}
void clamp;
