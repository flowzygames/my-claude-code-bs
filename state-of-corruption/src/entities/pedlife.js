// Street life: small ambient scenarios at places (benches, bus stops, food carts, café tables, doorways, building sites,
// corners, the beach and the pier), little street events (a fist fight, a purse snatch, a police stop, an arguing
// couple), two-person conversations, and how people react to the player.
//
// A scenario is an Act. Its members are ordinary pedestrians in state 'act'; anything that makes a pedestrian flee,
// cower, fight or get into a car calls Ped._leaveAct(), which releases them from the act (and ends it when too few
// are left), so gunfire always wins over a scene. Scenarios stay small (four people at most) and never bring vehicles;
// big world events are someone else's job.
import { G } from '../g.js';
import { rand, randInt, pick, chance, clamp, dampAngle, TAU } from '../util.js';
import * as M from '../world/map.js';
import { inView } from './traffic.js';
import { ARCH, pickArch } from './pedtypes.js';
import { CONVOS } from './pedtalk.js';

const _near = [], _shops = [];
// what each archetype mutters while hanging around
export const ARCH_BARK = { office: 'office', exec: 'execPhone', lawyer: 'execPhone', courier: 'delivery', intern: 'office', techie: 'tech', security: 'guard', laborer: 'smoke', corner: 'corner', vendor: 'vendor', shopper: 'chat', tourist: 'photo', jogger: 'jogger', surfer: 'surfer', skater: 'jogger', lifeguard: 'lifeguard', sunbather: 'chat', gymbro: 'chat', influencer: 'vlog', fisher: 'fisher', docker: 'docker', foreman: 'docker', trucker: 'smoke', sailor: 'docker', mechanic: 'garage', clubber: 'clubq', bouncer: 'bouncer', hitch: 'rideshare', dogwalker: 'dogwalk', gardener: 'garden', retiree: 'chat', yogi: 'chat', homeless: 'homeless', busker: 'busk', preacher: 'preach', cook: 'cookServe', chef: 'smoke', construction: 'crew', paramedic: 'medicBreak', nurse: 'medicBreak', delivery: 'delivery', student: 'chat', hipster: 'chat', punk: 'corner', postal: 'chat', cleaner: 'sweep', shopkeep: 'sweep', drunk: 'drunk', airline: 'travel', traveler: 'travel', fan: 'fan', meter: 'ticket' };
const GENDER = (v) => (v && v[0] === 'f' ? 1 : 0);
const NO_FIGHT = { preacher: 1, busker: 1, vendor: 1, cook: 1, retiree: 1, homeless: 1, nurse: 1, paramedic: 1, security: 1, bouncer: 1, lifeguard: 1, tourist: 1, exec: 1, lawyer: 1, intern: 1, postal: 1, meter: 1 };

// ---------------------------------------------------------------------------------------------------------------
// one member of a scene walks to their mark, then holds a pose there
function memberTick(act, p, s, dt, pdist) {
  p._pinned = false;
  if (!s.at) {
    const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz);
    if (d > (s.tol || 0.5)) {
      p._moveTo(s.x, s.z, s.run ? p.runSpeed : p.walkSpeed * (s.hurry || 1), dt); s.wt = (s.wt || 0) + dt;
      if (s.wt > 25 || (s.wt > 3 && p._stuck(dt))) { s.x = p.x; s.z = p.z; if (s.pin) s.pin = null; }
      return s.run ? 'run' : 'walk';
    }
    s.at = true; p.vx = p.vz = 0; if (s.arrive) s.arrive(p, s);
  }
  if (s.pin) { const q = s.pin; p.x = q.x; p.z = q.z; p.y = q.y; p.yaw = q.yaw; p.vx = p.vz = 0; p._pinned = true; }
  else {
    p._halt(dt, 10);
    const yaw = s.face && !s.face.removed ? Math.atan2(s.face.x - p.x, s.face.z - p.z) : s.yaw;
    if (yaw !== undefined && yaw !== null) p.yaw = dampAngle(p.yaw, yaw, 5, dt);
  }
  if (s.bark && pdist < (s.barkR || 20) && chance(dt * (s.barkP || 0.04))) p.say(s.bark);
  if (s.talk > 0) { s.talk -= dt; return s.pin ? 'sitTalk' : s.argue ? 'argue' : 'talk'; }
  if (s.anims) { s.aT = (s.aT || 0) - dt; if (s.aT <= 0) { s.aT = rand(5, 12); s.anim = pick(s.anims); } }
  return s.anim || (s.pin ? 'sit' : 'idle');
}
// release a pedestrian from a scene and send them on their way
function freePed(p, walk = true) {
  if (!p) return; p.act = null; p.actSpec = null; p._pinned = false; if (p.restoreHold) p.restoreHold();
  if (walk && !p.dead && !p.removed && p.state === 'act') { p.block = null; p.setState('walk'); }
}

export class Act {
  constructor(type, o = {}) { this.type = type; this.m = []; this.t = 0; this.dur = o.dur || rand(45, 110); this.min = o.min || 1; this.done = false; this.anchor = o.anchor && typeof o.anchor === 'object' ? o.anchor : null; this.x = o.x || 0; this.z = o.z || 0; this.talky = !!o.talky; this.argue = !!o.argue; if (this.anchor) this.anchor._act = this; }
  join(p, s) { s.p = p; this.m.push(s); p.joinAct(this, s); return s; }
  tick(p, dt, pdist) { const s = p.actSpec; if (!s || this.done) { freePed(p); return 'idle'; } return this.member(p, s, dt, pdist); }
  member(p, s, dt, pdist) { return memberTick(this, p, s, dt, pdist); }
  release(p) { const i = this.m.findIndex((s) => s.p === p); if (i >= 0) this.m.splice(i, 1); if (!this.done && this.m.length < this.min) this.end(); }
  end() { if (this.done) return; this.done = true; const m = this.m.slice(); this.m.length = 0; for (const s of m) if (s.p.act === this) freePed(s.p); if (this.anchor && this.anchor._act === this) { this.anchor._act = null; this.anchor._lt = G.time + rand(40, 120); } if (this.onEnd) this.onEnd(); }
  update(dt) {
    this.t += dt;
    for (let i = this.m.length - 1; i >= 0; i--) { const p = this.m[i].p; if (p.removed || p.dead || p.act !== this || p.state !== 'act') { this.m.splice(i, 1); if (p.act === this) freePed(p, false); } }
    if (this.m.length < this.min || this.t > this.dur) this.end();
  }
  // two people standing (or sitting) together who could hold a conversation
  pair() { if (!this.talky) return null; const a = this.m.filter((s) => s.at && !s.p.dead && s.talks !== false); return a.length >= 2 ? [a[0], a[1]] : null; }
}

// a food cart or stall: a cook behind it, a short line in front that moves up
class QueueAct extends Act {
  constructor(o) { super('queue', { ...o, min: 1, dur: rand(120, 260), talky: true }); this.slots = o.slots; this.serveT = rand(4, 8); this.cook = null; this.addT = rand(6, 14); }
  member(p, s, dt, pdist) {
    if (s.role === 'cust' && s.slot !== undefined) { const q = this.slots[s.slot]; if (q && (s.x !== q.x || s.z !== q.z)) { s.x = q.x; s.z = q.z; s.yaw = q.yaw; s.at = false; } }
    return memberTick(this, p, s, dt, pdist);
  }
  update(dt) {
    super.update(dt); if (this.done) return;
    const cust = this.m.filter((s) => s.role === 'cust').sort((a, b) => a.slot - b.slot);
    cust.forEach((s, i) => { s.slot = i; });
    const front = cust[0], P = G.player, pd = Math.hypot(P.x - this.x, P.z - this.z);
    if (front && front.at) {
      this.serveT -= dt;
      if (this.serveT < 3 && !front.ordered) { front.ordered = true; if (pd < 18) front.p.say('order'); }
      if (this.serveT <= 0) { // served: walk off eating
        this.serveT = rand(5, 9); if (this.cook && pd < 18) this.cook.say('cookServe');
        const p = front.p; this.m.splice(this.m.indexOf(front), 1); freePed(p); p.ch.hold = chance(0.5) ? 'burrito' : 'coffee'; p.baseHold = p.ch.hold;
      }
    }
    // new customers drift over from the sidewalk
    this.addT -= dt;
    if (this.addT <= 0) { this.addT = rand(8, 18); if (cust.length < this.slots.length && this.m.length < 4) { const q = G.life.recruit(this.x, this.z, 16); if (q) this.join(q, { role: 'cust', slot: cust.length, x: this.slots[cust.length].x, z: this.slots[cust.length].z, yaw: this.slots[cust.length].yaw, anims: ['idle', 'idle', 'phone'], bark: 'queue', barkP: 0.02, hold: null }); } }
    if (this.cook && pd < 24 && chance(dt * 0.05)) this.cook.say(this.cook.arch && this.cook.arch.id === 'vendor' ? 'vendor' : 'vendor');
  }
  pair() { const c = this.m.filter((s) => s.role === 'cust' && s.at && s.slot > 0); return c.length >= 2 ? [c[0], c[1]] : null; }
}

// two hotheads square off, swing at each other, a crowd gathers
class FightAct extends Act {
  constructor(o) { super('fight', { ...o, min: 1, dur: 45 }); this.phase = 'jaw'; this.jawT = rand(3, 5); this.crowd = []; }
  member(p, s, dt, pdist) { if (this.phase === 'jaw') { s.talk = 1; s.argue = true; if (chance(dt * 0.4)) p.say('fightTaunt'); } return memberTick(this, p, s, dt, pdist); }
  update(dt) {
    this.t += dt; const P = G.player;
    if (this.phase === 'jaw') {
      const a = this.m[0], b = this.m[1];
      if (!a || !b) { this.end(); return; }
      if (a.p.state !== 'act' || b.p.state !== 'act') { this.end(); return; }
      if (a.at && b.at) this.jawT -= dt;
      if (this.jawT <= 0) { // swing
        this.phase = 'fight'; const pa = a.p, pb = b.p; this.fighters = [pa, pb]; this.m.length = 0; freePed(pa, false); freePed(pb, false);
        pa.attack(pb); pb.attack(pa); pa.say('fight', true);
        for (const q of G.life.recruitMany(this.x, this.z, 22, 4)) { q.gawk(this.x, this.z, rand(10, 20), 'argue', rand(3.5, 5.5)); if (chance(0.5)) q.say('fightCrowd'); this.crowd.push(q); }
      }
      return;
    }
    const [pa, pb] = this.fighters;
    // the shared melee code only lands blows on the player; between two pedestrians the swing is resolved here
    for (const [x, y] of [[pa, pb], [pb, pa]]) {
      const n = x.strikeN || 0;
      if (n !== (x._psn || 0) && !x.dead && !y.dead && x.state === 'attack' && x.target === y) { const dx = y.x - x.x, dz = y.z - x.z, d = Math.hypot(dx, dz) || 1; if (d < 1.7) { if (y.ch && y.ch.physHit) y.ch.physHit({ kind: 'melee', strike: ['jab', 'cross', 'hook', 'body'][n % 4], from: x, dx: dx / d, dy: 0, dz: dz / d, dmg: 9 }); y.damage(rand(6, 11), x, 'melee', dx / d, dz / d); if (G.audio) G.audio.playAt('punch', y.x, y.y + 1.4, y.z, 0.7); if (G.particles) G.particles.burst('puff', y.x, y.y + 1.3, y.z, 3, 1.2); } }
      x._psn = n;
    }
    for (const q of this.crowd) if (q.state === 'gawk' && chance(dt * 0.12) && Math.hypot(P.x - q.x, P.z - q.z) < 25) q.say('fightCrowd');
    // the player cut in: whoever he hit turns on him or runs, the other one runs
    for (const [x, y] of [[pa, pb], [pb, pa]]) {
      if (x.dead || !x.lastHitByPlayer) continue;
      x.lastHitByPlayer = false;
      if (x.temper === 'hothead' && x.health > 25) { x.attack(P); x.say('fight', true); } else { x.flee(P.x, P.z); x.say('flee'); }
      if (!y.dead && y.target === x) { y._endAttack(); y.flee(x.x, x.z, rand(6, 10)); }
    }
    let over = this.t > this.dur;
    for (const [x, y] of [[pa, pb], [pb, pa]]) { if (!x.dead && x.health < x.maxHealth * 0.4 && x.target === y && x.state === 'attack') { x._endAttack(); x.flee(y.x, y.z, rand(6, 10)); x.say('flee'); over = true; if (!y.dead && y.state === 'attack' && y.target === x) { y._endAttack(); y.say('fightTaunt', true); } } }
    if ((pa.dead || pa.removed || pa.target !== pb) && (pb.dead || pb.removed || pb.target !== pa)) over = true;
    if (over) { for (const x of [pa, pb]) if (!x.dead && !x.removed && x.state === 'attack' && (x.target === pa || x.target === pb)) x._endAttack(); for (const q of this.crowd) if (q.state === 'gawk' && chance(0.5)) { q.gawkT = Math.min(q.gawkT, q.stateT + rand(1, 3)); if (chance(0.4)) q.say('disperse'); } this.done = true; if (this.onEnd) this.onEnd(); }
  }
  release(p) { super.release(p); }
}

// a thief walks up behind someone, grabs the bag and runs; the victim yells. Chase him down for a reward.
class SnatchAct extends Act {
  constructor(o) { super('snatch', { ...o, min: 1, dur: 70 }); this.phase = 'stalk'; }
  update(dt) {
    this.t += dt; const P = G.player, th = this.thief, v = this.victim;
    if (!th || th.removed || (this.phase !== 'run' && (!v || v.removed || v.dead))) { this.finish(); return; }
    if (this.phase === 'stalk') {
      if (th.state !== 'act' || th.act !== this) { this.finish(); return; }
      const d = Math.hypot(v.x - th.x, v.z - th.z), s = th.actSpec;
      s.x = v.x - Math.sin(v.yaw) * 0.7; s.z = v.z - Math.cos(v.yaw) * 0.7; s.at = false; s.hurry = d > 6 ? 1.6 : 1.25;
      if (d < 1.3 || this.t > 30) { // grab
        this.phase = 'run'; this.m.length = 0; freePed(th, false); th.criminal = true; th.cash += randInt(60, 240);
        this.bag = v.ch.hold || 'shopbag'; th.ch.hold = th.baseHold = this.bag === 'umbrella' ? 'shopbag' : this.bag; th.ch._tint = v.ch._tint; if (v.ch.hold && v.ch.hold !== 'umbrella') { v.ch.hold = null; v.baseHold = null; }
        th.flee(v.x, v.z, 30); th.runSpeed = 6.1; th.noTire = true; th.say('thief', true);
        if (v.state !== 'flee') { v.gawk(th.x, th.z, rand(6, 9), 'argue', 99); v.say('snatch', true); }
        this.blip = G.markers && G.markers.addBlip ? G.markers.addBlip({ obj: th, type: 'side', glyph: '!', name: 'Thief' }) : null;
        if (Math.hypot(P.x - th.x, P.z - th.z) < 60 && G.hud && G.hud.help) G.hud.help('A <b>bag snatcher</b> is getting away. Stop him, or don\'t.', 4);
      }
      return;
    }
    // running: brought down by the player, or gone
    if (th.dead || th.downT > 0 || (th.lastHitByPlayer && th.health < th.maxHealth)) {
      if (!this.caught) {
        this.caught = true; this.t = Math.min(this.t, this.dur - 20);
        if (!th.dead) { th.flee(P.x, P.z, 10); th.ch.hold = th.baseHold = null; }
        if (G.pickups) G.pickups.drop('cash', th.x + rand(-0.4, 0.4), th.z + rand(-0.4, 0.4), randInt(40, 120));
      }
    }
    if (this.caught && v && !v.dead && !v.removed && !this.thanked && Math.hypot(P.x - v.x, P.z - v.z) < 9) {
      this.thanked = true; v.setState('walk'); v.say('thanksBag', true); v.yaw = Math.atan2(P.x - v.x, P.z - v.z); v.ch.hold = v.baseHold = this.bag === 'umbrella' ? null : this.bag;
      const pay = randInt(60, 180); if (G.player) G.player.money += pay; if (G.hud && G.hud.notify) G.hud.notify('GOOD DEED', `The owner of the bag gave you $${pay}.`, 'money');
    }
    if (th.state !== 'flee' && !this.caught && !th.dead) th.flee(v ? v.x : th.x - 1, v ? v.z : th.z, 20);
    if (this.t > this.dur || (!this.caught && Math.hypot(P.x - th.x, P.z - th.z) > 140)) this.finish();
  }
  finish() { if (this.done) return; this.done = true; if (this.blip && G.markers) G.markers.removeBlip(this.blip); const th = this.thief; if (th && !th.removed) { th.persist = false; th.noTire = false; if (th.act === this) freePed(th); } if (this.victim && this.victim.act === this) freePed(this.victim); this.m.length = 0; }
  end() { this.finish(); }
}

// a patrol officer stops someone against a wall: questions, a pat-down, then both move on
class StopAct extends Act {
  constructor(o) { super('stop', { ...o, min: 2, dur: rand(35, 55) }); }
  member(p, s, dt, pdist) {
    if (s.role === 'cop' && s.at && pdist < 22 && chance(dt * 0.12)) p.say('stopCop');
    if (s.role === 'civ' && s.at && pdist < 22 && chance(dt * 0.07)) { p.say('stopCiv'); s.talk = 2; }
    return memberTick(this, p, s, dt, pdist);
  }
  end() { if (this.done) return; const cop = this.m.find((s) => s.role === 'cop'); super.end(); if (cop && !cop.p.dead && !cop.p.removed && Math.hypot(G.player.x - cop.p.x, G.player.z - cop.p.z) < 22) cop.p.say('stopCop'); }
}

// ---------------------------------------------------------------------------------------------------------------
const LANDMARKS = () => [
  { x: -30, z: 950, y: 6, r: 45, name: 'pier' }, { x: -213, z: 950, y: 22, r: 60, name: 'ferris' }, { x: -56, z: 1893, y: 14, r: 60, name: 'lighthouse' },
  M.POI.cityhall && { x: M.POI.cityhall.door.x, z: M.POI.cityhall.door.z, y: 14, r: 50, name: 'cityhall' }, M.POI.meridian && { x: M.POI.meridian.door.x, z: M.POI.meridian.door.z, y: 60, r: 70, name: 'meridian' },
  M.POI.arena && { x: M.POI.arena.door.x, z: M.POI.arena.door.z, y: 10, r: 50, name: 'arena' }, M.POI.park && { x: M.POI.park.door.x, z: M.POI.park.door.z, y: 3, r: 40, name: 'park' }, { x: 1300, z: 1905, y: 30, r: 70, name: 'bridge' },
].filter(Boolean);
const PIER = { x0: -186, x1: -40, z0: 943, z1: 957 }, BOARD = { x0: -21, x1: -12, z0: 8, z1: 1900 }, BEACH = { x0: -58, x1: -30, z0: 10, z1: 1880 };

export class PedLife {
  constructor() {
    this.acts = []; this.scanT = 2; this.evT = rand(18, 35); this.convo = null; this.convoT = 3; this.recent = []; this.reactT = 0; this.rainT = 0; this.filmers = 0;
    this.mem = { heatT: -1e9, killT: -1e9, kills: 0, kills0: null };
    this.wall = new Map(); this.landmarks = null; this.wreckT = 0; this.lastTalk = -99; this.plucks = null; this.stat = { acts: 0, convos: 0, events: 0 };
    G.life = this;
  }
  get count() { let n = 0; for (const a of this.acts) n += a.m.length; return n; }
  clear() { for (const a of this.acts.slice()) a.end(); this.acts.length = 0; this.convo = null; }
  // an ambient walker near (x,z) who could join a scene
  recruit(x, z, r, filter = null) {
    let best = null, bd = r;
    for (const p of G.peds.list) { if (!this._free(p) || (filter && !filter(p))) continue; const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  recruitMany(x, z, r, n) { const out = []; for (const p of G.peds.list) { if (out.length >= n) break; if (!this._free(p) || p.temper === 'timid') continue; if (Math.hypot(p.x - x, p.z - z) < r) out.push(p); } return out; }
  _free(p) { return p && !p.dead && !p.removed && !p.vehicle && !p.persist && p.role === 'civ' && !p.act && !p.leader && !p.followers && !p.dog && (p.state === 'walk' || (p.state === 'idle' && !p.afterIdle)) && !p.jog && p.weapon === 'fists' && !(p.scareT > 0); } // (not someone still shaken)
  // spawn a scene member (an ordinary ambient pedestrian)
  _spawn(x, z, arch, o = {}) {
    const a = typeof arch === 'string' ? ARCH[arch] : arch;
    if (G.col.pointBlocked(x, z, 0.35)) for (let k = 0; k < 8; k++) { const nx = x + rand(-1.8, 1.8), nz = z + rand(-1.8, 1.8); if (!G.col.pointBlocked(nx, nz, 0.35)) { x = nx; z = nz; break; } } // never inside a wall
    const p = G.peds.spawn({ x, z, arch: a, role: 'civ', state: 'idle', ...o }); p.idleTime = 999; return p;
  }
  _hidden(x, z, fill) { // spawn only where the player will not see people pop in
    const P = G.player, cam = G.cam, d = Math.hypot(x - P.x, z - P.z); if (d < (fill ? 22 : 30) || d > 105) return false;
    if (fill || d > 98) return true; if (d > 62) return !inView(x, M.groundHeight(x, z), z); const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw); return ((x - P.x) * fx + (z - P.z) * fz) / d < 0.3;
  }
  _budget(n) { const pe = G.peds; return pe.ambientNow + n <= pe.target + 2 && this.count + n <= Math.max(4, pe.target * 0.45) && this.acts.length < Math.max(3, Math.round(pe.target / 6)); }
  _add(act) { this.acts.push(act); this.stat.acts++; return act; }

  // ------------------------------------------------------------------ scene builders
  bench(q, d, hour, fill) {
    const did = d.id, yaw = q.yaw, c = Math.cos(yaw), s = Math.sin(yaw), n = chance(0.4) ? 2 : 1; if (!this._budget(n)) return;
    const lunch = did === 'CROWN' && hour > 11.5 && hour < 14, park = q.y > 0.1 && q.x < -12; void park;
    const filter = (a) => a.id !== 'jogger' && a.id !== 'skater' && a.id !== 'surfer' && a.id !== 'lifeguard' && !a.acts.includes('vend') && a.id !== 'bouncer' && a.id !== 'cook' && !a.hold.some((h) => h[0] === 'cart' || h[0] === 'sign' || h[0] === 'guitar' || h[0] === 'rod');
    const a0 = lunch ? ARCH.office : pickArch(did, hour, 0, q.x < -9 ? 'board' : 'street', filter);
    const act = this._add(new Act('bench', { anchor: q, x: q.x, z: q.z, dur: rand(60, 200), talky: n === 2 }));
    q.sitter = null;
    for (let i = 0; i < n; i++) {
      const sx = n === 1 ? rand(-0.3, 0.3) : i ? 0.42 : -0.42, x = q.x + c * sx + s * 0.12, z = q.z - s * sx + c * 0.12;
      const ax = x + s * 0.9, az = z + c * 0.9, a = i === 0 ? a0 : chance(0.6) ? a0 : pickArch(did, hour, 0, 'street', filter);
      const p = this._spawn(ax + rand(-0.2, 0.2), az + rand(-0.2, 0.2), a);
      const hold = pick([null, null, 'phone', 'coffee', 'newspaper', 'book', p.baseHold === 'umbrella' ? null : p.baseHold]);
      act.join(p, { x: ax, z: az, tol: 0.45, pin: { x, z, y: q.y, yaw }, hold, bark: ARCH_BARK[a.id], barkP: 0.02 });
      if (i === 0) q.sitter = p;
    }
    // a retiree alone on a bench feeds the pigeons
    if (n === 1 && a0.id === 'retiree' && G.animals && hour > 7 && hour < 19) { const m = act.m[0]; m.bark = 'pigeons'; m.barkP = 0.05; G.animals._spawnFlock('pigeon', q.x + s * 2.4, q.z + c * 2.4, randInt(6, 12)); }
    void fill;
  }
  busstop(q, d, hour) {
    const n = randInt(1, hour > 7 && hour < 19 ? 4 : 2); if (!this._budget(n)) return;
    const yaw = q.yaw, c = Math.cos(yaw), s = Math.sin(yaw);
    const act = this._add(new Act('busstop', { anchor: q, x: q.x, z: q.z, dur: rand(50, 120), talky: n >= 2 }));
    for (let i = 0; i < n; i++) {
      const lx = -1.3 + i * 0.85 + rand(-0.2, 0.2), lz = rand(0.7, 1.3), x = q.x + c * lx + s * lz, z = q.z - s * lx + c * lz;
      if (G.col.pointBlocked(x, z, 0.3)) continue;
      const a = pickArch(d.id, hour, G.sky ? G.sky.w.rain : 0, 'street', (A) => A.acts.includes('busstop') || A.acts.includes('phone'));
      const p = this._spawn(x + rand(-1, 1), z + rand(-1, 1), a);
      act.join(p, { x, z, yaw: yaw + rand(-0.6, 0.6), anims: ['idle', 'idle', 'phone', 'arms'], bark: 'busstop', barkP: 0.015 });
    }
    if (!act.m.length) act.end();
  }
  cart(q, d, hour, stall = null) {
    const nq = randInt(0, 3); if (!this._budget(1 + nq)) return;
    const yaw = stall ? stall.yaw : q.yaw, c = Math.cos(yaw), s = Math.sin(yaw), cx = stall ? stall.x : q.x, cz = stall ? stall.z : q.z;
    const L = (lx, lz, y) => ({ x: cx + c * lx + s * lz, z: cz - s * lx + c * lz, yaw: y });
    const slots = stall ? [L(0, 1.4, yaw + Math.PI), L(0.9, 2.3, yaw + Math.PI - 0.3), L(1.7, 3.1, yaw + Math.PI - 0.4)] : [L(0.2, 1.1, yaw + Math.PI), L(1.2, 1.35, yaw + Math.PI - 0.35), L(2.1, 1.5, yaw + Math.PI - 0.5)];
    const act = this._add(new QueueAct({ anchor: q || stall, x: cx, z: cz, slots }));
    if (!stall) { const v = L(0, -0.85, yaw), cook = this._spawn(v.x + rand(-0.5, 0.5), v.z + rand(-0.5, 0.5), chance(0.5) ? 'vendor' : 'cook'); act.join(cook, { role: 'cook', x: v.x, z: v.z, yaw, anims: ['idle', 'idle', 'arms'], talks: false }); act.cook = cook; }
    for (let i = 0; i < nq; i++) { const sl = slots[i]; if (G.col.pointBlocked(sl.x, sl.z, 0.3)) break; const a = pickArch(d.id, hour, 0, stall ? 'pier' : 'street', (A) => A.acts.includes('queue') || A.acts.includes('chat')); const p = this._spawn(sl.x + rand(-1.5, 1.5), sl.z + rand(-1.5, 1.5), a); act.join(p, { role: 'cust', slot: i, x: sl.x, z: sl.z, yaw: sl.yaw, anims: ['idle', 'idle', 'phone'], bark: 'queue', barkP: 0.015, hold: null }); }
    if (!act.m.length) act.end();
  }
  cafe(q, d, hour) {
    const n = chance(0.55) ? 2 : 1; if (!this._budget(n)) return;
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw), act = this._add(new Act('cafe', { anchor: q, x: q.x, z: q.z, dur: rand(70, 180), talky: n === 2 }));
    const a0 = pickArch(d.id, hour, 0, 'street', (A) => A.acts.includes('chat') || A.acts.includes('bench') || A.acts.includes('phone'));
    const order = chance(0.5) ? [1, -1] : [-1, 1];
    for (let i = 0; i < n; i++) {
      const sx = order[i] * 0.78, x = q.x + c * sx, z = q.z - s * sx, yaw = Math.atan2(q.x - x, q.z - z);
      const p = this._spawn(x + rand(-1.2, 1.2), z + rand(-1.2, 1.2), i ? (chance(0.6) ? a0 : pickArch(d.id, hour, 0)) : a0);
      act.join(p, { x: x - Math.sin(yaw) * 0.45, z: z - Math.cos(yaw) * 0.45, tol: 0.5, pin: { x, z, y: q.y, yaw }, hold: pick(['coffee', 'coffee', 'phone', 'newspaper', null]), bark: ARCH_BARK[p.arch ? p.arch.id : ''] || 'chat', barkP: 0.015 });
    }
  }
  crew(q, d, hour) {
    const n = randInt(2, 3); if (!this._budget(n)) return;
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw), act = this._add(new Act('crew', { anchor: q, x: q.x, z: q.z, dur: rand(80, 200), talky: true }));
    for (let i = 0; i < n; i++) {
      const lx = -1.4 + i * 1.4, lz = rand(1.0, 1.6), x = q.x + c * lx + s * lz, z = q.z - s * lx + c * lz; if (G.col.pointBlocked(x, z, 0.3)) continue;
      const p = this._spawn(x + rand(-1, 1), z + rand(-1, 1), i === 0 && chance(0.6) ? 'foreman' : 'construction');
      act.join(p, { x, z, yaw: q.yaw + Math.PI + rand(-0.8, 0.8), anims: i === 0 ? ['idle', 'arms', 'idle'] : ['idle', 'kneel', 'carry', 'arms', 'idle'], hold: i === 0 ? 'clipboard' : pick([null, null, 'coffee', 'lunchbox']), bark: 'crew', barkP: 0.03 });
    }
    if (act.m.length < 1) act.end();
  }
  door(e, kind, d, hour, rain) { // a shop or building door: smokers, a sweeper, a guard
    const anchor = e.poi && typeof e.poi === 'object' ? e.poi : e, ox = -e.dirZ, oz = e.dirX, yaw = Math.atan2(e.dirX, e.dirZ), did = d.id;
    const at = (lat, out) => ({ x: e.x + e.dirX * out + ox * lat, z: e.z + e.dirZ * out + oz * lat });
    const officeish = kind === 'office' || kind === 'meridian' || kind === 'cityhall' || did === 'CROWN' && kind !== 'bar' && kind !== 'diner' && kind !== 'cafe';
    let type = null;
    if (kind === 'club') return;
    if ((kind === 'jeweller' || kind === 'meridian' || kind === 'cityhall' || kind === 'office' || (did === 'AIRPORT')) && chance(0.6)) type = 'guard';
    else if (hour > 6 && hour < 11 && !officeish && (kind === 'bodega' || kind === 'store' || kind === 'hardware' || kind === 'laundromat' || kind === 'barber' || kind === 'pawn' || kind === 'clothes' || kind === 'pharmacy') && chance(0.45)) type = 'sweep';
    else if (chance(rain > 0.4 ? 0.35 : 0.55)) type = 'smoke';
    if (!type) return;
    if (type === 'guard') {
      if (!this._budget(1)) return; const m = at(chance(0.5) ? 1.6 : -1.6, 0.7); if (G.col.pointBlocked(m.x, m.z, 0.3)) return;
      const act = this._add(new Act('guard', { anchor, x: m.x, z: m.z, dur: rand(150, 300) })); const p = this._spawn(m.x + rand(-1, 1), m.z + rand(-1, 1), 'security');
      act.join(p, { x: m.x, z: m.z, yaw, anims: ['arms', 'arms', 'idle'], bark: 'guard', barkP: 0.03, barkR: 9 }); return;
    }
    if (type === 'sweep') {
      if (!this._budget(1)) return; const m = at(rand(-1.2, 1.2), 1.3); if (G.col.pointBlocked(m.x, m.z, 0.3)) return;
      const act = this._add(new Act('sweep', { anchor, x: m.x, z: m.z, dur: rand(50, 110) })); const p = this._spawn(m.x + rand(-1, 1), m.z + rand(-1, 1), chance(0.75) ? 'shopkeep' : 'cleaner');
      const s = act.join(p, { x: m.x, z: m.z, yaw: yaw + rand(-1, 1), hold: 'broom', bark: 'sweep', barkP: 0.04 });
      s.arrive = () => { s.moveT = rand(4, 8); }; act.member = (pp, ss, dt, pd) => { if (ss.at && (ss.moveT -= dt) <= 0) { const m2 = at(rand(-2, 2), rand(0.9, 1.8)); ss.x = m2.x; ss.z = m2.z; ss.yaw = yaw + rand(-1.5, 1.5); ss.at = false; ss.moveT = rand(5, 9); } return memberTick(act, pp, ss, dt, pd); };
      return;
    }
    // smokers: whoever works or drinks here
    const n = chance(0.4) ? 2 : 1; if (!this._budget(n)) return;
    const who = kind === 'hospital' ? ['nurse', 'paramedic', 'nurse'] : kind === 'bar' || kind === 'liquor' ? ['laborer', 'docker', 'trucker', 'chef', 'punk'] : kind === 'diner' || kind === 'cafe' ? ['chef', 'chef', 'cook', 'office'] : kind === 'police' ? ['lawyer', 'laborer'] : officeish ? ['office', 'office', 'exec', 'techie', 'lawyer', 'intern'] : did === 'DOCKS' || did === 'IRONSIDE' ? ['docker', 'trucker', 'mechanic'] : ['shopkeep', 'laborer', 'student', 'hipster', 'office'];
    const side = chance(0.5) ? 1 : -1, act = this._add(new Act('smoke', { anchor, x: e.x, z: e.z, dur: rand(40, 100), talky: n === 2 }));
    const a0 = ARCH[pick(who)];
    for (let i = 0; i < n; i++) {
      const m = at(side * (1.9 + i * 0.95), 0.55 + i * 0.35); if (G.col.pointBlocked(m.x, m.z, 0.3)) continue;
      const p = this._spawn(m.x + rand(-1.5, 1.5), m.z + rand(-1, 1), i ? ARCH[pick(who)] : a0);
      const smokes = chance(0.7);
      act.join(p, { x: m.x, z: m.z, yaw: yaw + side * (n === 2 ? (i ? -1.1 : 1.1) : rand(-0.4, 0.4)), anim: smokes ? 'smoke' : 'phone', anims: smokes ? ['smoke', 'smoke', 'idle'] : ['phone', 'idle', 'arms'], hold: smokes ? 'cig' : 'phone', bark: chance(0.5) ? 'smoke' : ARCH_BARK[p.arch ? p.arch.id : ''] || 'smoke', barkP: 0.025 });
    }
    if (!act.m.length) act.end();
  }
  club(poi, d, hour) { // a bouncer and a short line outside the club at night
    const n = randInt(2, 3); if (!this._budget(n + 1)) return;
    const e = { x: poi.door.x, z: poi.door.z, dirX: poi.dir.x, dirZ: poi.dir.z }, ox = -e.dirZ, oz = e.dirX, yaw = Math.atan2(e.dirX, e.dirZ);
    const at = (lat, out) => ({ x: e.x + e.dirX * out + ox * lat, z: e.z + e.dirZ * out + oz * lat });
    const act = this._add(new Act('club', { anchor: poi, x: e.x, z: e.z, dur: rand(120, 260), talky: true }));
    const b = at(1.3, 0.8), bp = this._spawn(b.x, b.z + 0.5, 'bouncer'); act.join(bp, { x: b.x, z: b.z, yaw: yaw - 0.8, anims: ['arms'], bark: 'bouncer', barkP: 0.05, barkR: 14, talks: false });
    for (let i = 0; i < n; i++) { const m = at(2.6 + i * 0.85, 0.7 + (i & 1) * 0.25); if (G.col.pointBlocked(m.x, m.z, 0.3)) continue; const p = this._spawn(m.x + rand(-2, 2), m.z + rand(-1, 1), chance(0.8) ? 'clubber' : 'influencer'); act.join(p, { x: m.x, z: m.z, yaw: Math.atan2(-ox, -oz) + rand(-0.6, 0.6), anims: ['idle', 'dance', 'phone', 'idle'], bark: 'clubq', barkP: 0.02, hold: chance(0.3) ? 'phone' : null }); }
    void d; void hour;
  }
  wallSpot(b, side, t) { // a spot against the buildings on one side of a block
    const ins = 3.15; let x, z, yaw;
    if (side === 0) { x = b.x0 + t * (b.x1 - b.x0); z = b.z0 + ins; yaw = Math.PI; } else if (side === 1) { x = b.x1 - ins; z = b.z0 + t * (b.z1 - b.z0); yaw = Math.PI / 2; } else if (side === 2) { x = b.x0 + t * (b.x1 - b.x0); z = b.z1 - ins; yaw = 0; } else { x = b.x0 + ins; z = b.z0 + t * (b.z1 - b.z0); yaw = -Math.PI / 2; }
    if (G.col.pointBlocked(x, z, 0.5)) return null;
    return { x, z, yaw };
  }
  street(b, d, hour, rain, fill) { // performers, talkers and corner crews on the block sidewalks
    const did = d.id, key = b.bi + ',' + b.bj; let w = this.wall.get(key); if (!w) { w = { lt: 0 }; this.wall.set(key, w); }
    if (w.lt > G.time || w.act && !w.act.done) return; w.lt = G.time + rand(25, 60);
    const night = hour > 20 || hour < 5, side = randInt(0, 3), sp = this.wallSpot(b, side, rand(0.25, 0.75)); if (!sp || !this._hidden(sp.x, sp.z, fill)) return;
    const r = Math.random();
    const urban = did === 'CROWN' || did === 'MIDTOWN' || did === 'NARROWS' || did === 'AZURE';
    if (urban && !night && rain < 0.4 && r < 0.16) { // a busker, maybe a couple of people listening
      if (!this._budget(2)) return; const act = this._add(new Act('busk', { x: sp.x, z: sp.z, dur: rand(100, 220) })); w.act = act;
      const p = this._spawn(sp.x + rand(-1, 1), sp.z + rand(-1, 1), 'busker'); const s = act.join(p, { x: sp.x, z: sp.z, yaw: sp.yaw, hold: 'guitar', bark: 'busk', barkP: 0.02, talks: false }); s.arrive = (pp) => { pp.ch.extra = ['case']; };
      act.busker = p; this._listeners(act, sp, randInt(0, 2)); return;
    }
    if (urban && !night && r < 0.24) { // a street preacher with a sign
      if (!this._budget(1)) return; const act = this._add(new Act('preach', { x: sp.x, z: sp.z, dur: rand(90, 180) })); w.act = act;
      const p = this._spawn(sp.x + rand(-1, 1), sp.z + rand(-1, 1), 'preacher'); p.ch._sign = randInt(0, 3);
      act.join(p, { x: sp.x + Math.sin(sp.yaw) * 0.6, z: sp.z + Math.cos(sp.yaw) * 0.6, yaw: sp.yaw, hold: 'sign', bark: 'preach', barkP: 0.12, barkR: 30, talks: false }); return;
    }
    if ((did === 'NARROWS' || did === 'IRONSIDE') && (hour > 16 || hour < 3) && r < 0.5) { // corner crew
      const n = randInt(2, 3); if (!this._budget(n)) return;
      const k = randInt(0, 3), cxs = k === 0 || k === 3 ? b.x0 + 2.9 : b.x1 - 2.9, czs = k < 2 ? b.z0 + 2.9 : b.z1 - 2.9; if (!this._hidden(cxs, czs, fill)) return;
      const act = this._add(new Act('corner', { x: cxs, z: czs, dur: rand(120, 260), talky: true })); w.act = act;
      for (let i = 0; i < n; i++) { const a = i / n * TAU + rand(-0.3, 0.3), x = cxs + Math.cos(a) * 0.95, z = czs + Math.sin(a) * 0.95; if (G.col.pointBlocked(x, z, 0.3)) continue; const p = this._spawn(x + rand(-1, 1), z + rand(-1, 1), chance(0.75) ? 'corner' : 'punk'); act.join(p, { x, z, face: { x: cxs, z: czs }, anims: ['idle', 'arms', 'talk', 'idle'], bark: 'corner', barkP: 0.05, barkR: 10, hold: chance(0.3) ? 'can' : null }); }
      if (!act.m.length) act.end(); return;
    }
    if (r < 0.62 && rain < 0.5) { // two or three people stopped to talk
      const n = chance(0.65) ? 2 : 3; if (!this._budget(n)) return;
      const x0 = sp.x + Math.sin(sp.yaw) * 1.3, z0 = sp.z + Math.cos(sp.yaw) * 1.3, act = this._add(new Act('chat', { x: x0, z: z0, dur: rand(50, 120), talky: true })); w.act = act;
      const a0 = pickArch(did, hour, rain, 'street', (A) => A.acts.includes('chat'));
      for (let i = 0; i < n; i++) { const a = i / n * TAU + rand(-0.3, 0.3), x = x0 + Math.cos(a) * 0.7, z = z0 + Math.sin(a) * 0.7; const p = this._spawn(x + rand(-2, 2), z + rand(-2, 2), chance(0.55) ? a0 : pickArch(did, hour, rain, 'street', (A) => A.acts.includes('chat'))); act.join(p, { x, z, face: { x: x0, z: z0 }, anims: ['idle', 'talk', 'idle'], bark: 'chat', barkP: 0.01 }); }
      return;
    }
    if (r < 0.74 && rain < 0.5 && !night) { // an arguing couple
      if (!this._budget(2)) return; const x0 = sp.x + Math.sin(sp.yaw) * 1.2, z0 = sp.z + Math.cos(sp.yaw) * 1.2, act = this._add(new Act('argue', { x: x0, z: z0, dur: rand(35, 70), talky: true, argue: true, min: 2 })); w.act = act;
      const a0 = pickArch(did, hour, rain, 'street', (A) => A.f > 0.2 && A.f < 0.8);
      const pa = this._spawn(x0 + rand(-2, 2), z0 + rand(-2, 2), a0), pb = this._spawn(x0 + rand(-2, 2), z0 + rand(-2, 2), a0);
      if (pa.ch.look.female === pb.ch.look.female && chance(0.7)) { /* same-sex couples are couples too */ }
      act.join(pa, { x: x0 - 0.55, z: z0, face: pb, anim: 'argue', argue: true, bark: 'argue', barkP: 0.06 }); act.join(pb, { x: x0 + 0.55, z: z0, face: pa, anim: 'argue', argue: true, bark: 'argue', barkP: 0.06 });
      act.onEnd = () => { if (!pa.dead && !pa.removed && pa.state === 'walk') { pa.walkSpeed *= 1.3; } }; return;
    }
  }
  _listeners(act, sp, n) { for (let i = 0; i < n; i++) { const a = sp.yaw + rand(-0.7, 0.7), r = rand(2.4, 3.4), x = sp.x + Math.sin(a) * r, z = sp.z + Math.cos(a) * r; if (G.col.pointBlocked(x, z, 0.3)) continue; const q = this.recruit(sp.x, sp.z, 25) || (this._budget(1) ? this._spawn(x + rand(-2, 2), z + rand(-2, 2), pickArch(M.districtAt(x, z)?.id || 'MIDTOWN', G.sky.hour, 0, 'street', (A) => A.acts.includes('chat'))) : null); if (q) act.join(q, { x, z, face: { x: sp.x, z: sp.z }, anims: ['idle', 'idle', 'arms'], talks: false }); } }
  beach(hour, rain, fill) { // sunbathers by the umbrellas, lifeguards on the towers, fishermen on the pier
    const P = G.player; if (rain > 0.4 || hour < 7 || hour > 19.5) return;
    const PL = G.props.near(P.x, P.z, 90, _near);
    for (const q of PL) {
      if (q.type !== 'umbrella' || q._act || (q._lt || 0) > G.time) continue; q._lt = G.time + rand(60, 140);
      if (!this._hidden(q.x, q.z, fill) || !chance(0.5)) continue; const n = chance(0.45) ? 2 : 1; if (!this._budget(n)) return;
      const c = Math.cos(q.yaw), s = Math.sin(q.yaw), act = this._add(new Act('sunbathe', { anchor: q, x: q.x, z: q.z, dur: rand(120, 300), talky: n === 2 }));
      for (let i = 0; i < n; i++) {
        const lx = i ? -0.9 : 1.0, lz = i ? 0.4 : -0.2, x = q.x + c * lx + s * lz, z = q.z - s * lx + c * lz, y = M.groundHeight(x, z), yaw = q.yaw + (i ? rand(-1, 1) : 0);
        const p = this._spawn(x + rand(-2, 2), z + rand(-2, 2), chance(0.7) ? 'sunbather' : 'tourist', { }); p.ch.groundSit = i ? 0.43 : 0.18; p.ch.hold = null;
        act.join(p, { x: x - Math.sin(yaw) * 0.6, z: z - Math.cos(yaw) * 0.6, tol: 0.6, pin: { x, z, y, yaw }, anim: 'sit', hold: pick([null, null, 'drink', 'book', 'phone']), bark: 'chat', barkP: 0.01 });
      }
      return;
    }
    // lifeguards
    for (let z = 180; z < 1900; z += 360) {
      const key = 'lg' + z; let w = this.wall.get(key); if (!w) { w = { lt: 0 }; this.wall.set(key, w); } if (w.lt > G.time || (w.act && !w.act.done)) continue; w.lt = G.time + 90;
      const x = -43.6, zz = z + 0.6; if (Math.hypot(x - P.x, zz - P.z) > 100 || !this._hidden(x, zz, fill) || !this._budget(1)) continue;
      const act = this._add(new Act('lifeguard', { x, z: zz, dur: rand(200, 400) })); w.act = act;
      act.join(this._spawn(x + 2, zz + rand(-2, 2), 'lifeguard'), { x, z: zz, yaw: -Math.PI / 2 + rand(-0.4, 0.4), anims: ['arms', 'idle', 'arms'], hold: chance(0.5) ? 'buoy' : null, bark: 'lifeguard', barkP: 0.03 });
      return;
    }
    // fishermen along the pier rails
    if (P.x < -20 && Math.abs(P.z - 950) < 120) {
      let w = this.wall.get('pier'); if (!w) { w = { lt: 0, n: 0 }; this.wall.set('pier', w); } if (w.lt > G.time) return; w.lt = G.time + rand(20, 40);
      const north = chance(0.5), x = rand(-185, -60); if (north && (Math.abs(x + 150) < 5 || Math.abs(x + 110) < 5 || Math.abs(x + 78) < 5)) return;
      const z = north ? 941.9 : 958.1, yaw = north ? Math.PI : 0; if (!this._hidden(x, z, fill) || !this._budget(1)) return;
      const act = this._add(new Act('fish', { x, z, dur: rand(150, 320) }));
      act.join(this._spawn(x + rand(-3, 3), 950, 'fisher'), { x, z, yaw, anim: 'idle', anims: ['idle', 'idle', 'arms'], hold: 'rod', bark: 'fisher', barkP: 0.02 });
    }
  }
  parked(d, hour, fill) { // a tyre change, a Hitch driver waiting, a parking ticket
    const P = G.player; if (!G.traffic || !G.traffic.parked) return;
    for (const [, v] of G.traffic.parked) {
      if (v.removed || v.driver || v.persist || v.isPlayer || v._act || (v._lt || 0) > G.time) continue;
      const dd = Math.hypot(v.x - P.x, v.z - P.z); if (dd < 25 || dd > 95) continue; v._lt = G.time + rand(80, 200);
      // the side of the car on the sidewalk
      const _o = { x: 0, z: 0 }; let sg = 1; v.local(v.hw + 0.7, 0, _o); if (M.isRoad(_o.x, _o.z)) sg = -1;
      const r = Math.random(), night = hour > 19 || hour < 5, did = d.id;
      let type = null;
      if (!night && r < 0.18) type = 'tyre'; else if (night && (did === 'AZURE' || did === 'CROWN' || did === 'MIDTOWN' || did === 'AIRPORT') && r < 0.4) type = 'hitch'; else if (!night && (did === 'CROWN' || did === 'MIDTOWN' || did === 'AZURE') && r < 0.32) type = 'ticket';
      if (!type || !this._budget(1)) continue;
      const lz = type === 'tyre' ? -(v.s.wb || 2.7) * 0.5 : type === 'hitch' ? 0.3 : 0.9, pos = v.local(sg * (v.hw + (type === 'tyre' ? 0.55 : 0.6)), lz, { x: 0, z: 0 }); if (!this._hidden(pos.x, pos.z, fill) || G.col.pointBlocked(pos.x, pos.z, 0.3)) continue;
      const yaw = v.yaw + (sg > 0 ? -Math.PI / 2 : Math.PI / 2), act = this._add(new Act(type, { anchor: v, x: pos.x, z: pos.z, dur: type === 'tyre' ? rand(80, 160) : rand(40, 120) }));
      if (type === 'tyre') { const p = this._spawn(pos.x + rand(-2, 2), pos.z + rand(-2, 2), pickArch(did, hour, 0, 'street', (A) => A.f < 0.7 && A.acts.includes('phone') || A.id === 'laborer' || A.id === 'mechanic')); const s = act.join(p, { x: pos.x, z: pos.z, yaw, anim: 'kneel', anims: ['kneel', 'kneel', 'idle'], hold: 'wrench', bark: 'tyre', barkP: 0.04 }); s.arrive = (pp) => { pp.ch.extra = ['tyre']; }; }
      else if (type === 'hitch') { const p = this._spawn(pos.x + rand(-2, 2), pos.z + rand(-2, 2), 'hitch'); act.join(p, { x: pos.x, z: pos.z, yaw: yaw + Math.PI + rand(-0.4, 0.4), anim: 'lean', anims: ['lean', 'phone', 'lean'], hold: 'phone', bark: 'rideshare', barkP: 0.03 }); }
      else { const p = this._spawn(pos.x + rand(-3, 3), pos.z + rand(-3, 3), 'meter'); act.join(p, { x: pos.x, z: pos.z, yaw: yaw + Math.PI, anim: 'idle', hold: 'ticketer', bark: 'ticket', barkP: 0.05 }); act.dur = rand(12, 20); }
      return;
    }
  }
  photo(hour, fill) { // tourists posing at a landmark
    const P = G.player; if (hour < 8 || hour > 19.5) return; if (!this.landmarks) this.landmarks = LANDMARKS();
    for (const L of this.landmarks) {
      const d = Math.hypot(L.x - P.x, L.z - P.z); if (d > L.r + 80 || (L._lt || 0) > G.time) continue; L._lt = G.time + rand(40, 90); if (!chance(0.6) || !this._budget(2)) continue;
      const a = rand(0, TAU), r = rand(10, Math.min(L.r, 28)); let x = L.x + Math.cos(a) * r, z = L.z + Math.sin(a) * r;
      if (L.name === 'pier' || L.name === 'ferris') { x = rand(-150, -40); z = rand(944, 956); } if (L.name === 'lighthouse') { x = rand(-40, -20); z = rand(1850, 1880); }
      if (G.col.pointBlocked(x, z, 0.5) || M.isRoad(x, z) || M.groundHeight(x, z) < M.WATER_Y || !this._hidden(x, z, fill) || (G.inworld && G.inworld.at(x, z))) continue;
      const toL = Math.atan2(L.x - x, L.z - z), cx = x - Math.sin(toL) * 2.6, cz = z - Math.cos(toL) * 2.6; if (G.col.pointBlocked(cx, cz, 0.4)) continue;
      const act = this._add(new Act('photo', { x, z, dur: rand(18, 35), talky: true }));
      const tour = this._spawn(cx + rand(-2, 2), cz + rand(-2, 2), chance(0.8) ? 'tourist' : 'influencer'), pose = this._spawn(x + rand(-2, 2), z + rand(-2, 2), 'tourist');
      act.join(tour, { x: cx, z: cz, face: pose, anim: 'idle', hold: 'camera', bark: 'photo', barkP: 0.06 });
      act.join(pose, { x, z, face: tour, anims: ['wave', 'idle', 'wave'], hold: null, bark: 'photo', barkP: 0.02 });
      return;
    }
  }
  // ------------------------------------------------------------------ street events (one at a time)
  _event(d, hour, rain) {
    const P = G.player; if (P.inVehicle && P.vehicle.speed > 12) return;
    if (G.police && G.police.level > 0) return;
    if (this.acts.some((a) => a.type === 'fight' || a.type === 'snatch' || a.type === 'stop')) return;
    const r = Math.random(), did = d.id, night = hour > 20 || hour < 5;
    if (r < 0.34 && hour > 8 && hour < 22) { // purse snatch
      const vic = this.recruit(P.x, P.z, 60, (p) => Math.hypot(p.x - P.x, p.z - P.z) > 18 && p.ch.look && !p.zone && (p.ch.hold === 'shopbag' || p.ch.hold === 'phone' || p.ch.hold === 'tote' || p.ch.hold === 'briefcase' || p.temper !== 'hothead'));
      if (!vic || !this._budget(1)) return;
      const bx = vic.x - Math.sin(vic.yaw) * 14, bz = vic.z - Math.cos(vic.yaw) * 14; if (G.col.pointBlocked(bx, bz, 0.4) || M.isRoad(bx, bz)) return;
      const act = this._add(new SnatchAct({ x: vic.x, z: vic.z })); const th = this._spawn(bx, bz, chance(0.7) ? 'corner' : 'laborer', { temper: 'normal' }); th.persist = true; th.cash = 0;
      act.thief = th; act.victim = vic; act.join(th, { x: vic.x, z: vic.z, hold: null, talks: false, hurry: 1.3 }); if (!vic.ch.hold) { vic.ch.hold = vic.baseHold = 'shopbag'; vic.ch._tint = 0xc83a32; }
      this.stat.events++; return;
    }
    if (r < 0.62) { // fist fight
      const brawler = (p) => !p.zone && !(p.arch && NO_FIGHT[p.arch.id]) && !p.ch.hold;
      const a = this.recruit(P.x, P.z, 55, (p) => brawler(p) && Math.hypot(p.x - P.x, p.z - P.z) > 16 && (p.temper === 'hothead' || p.temper === 'normal') && !p.ch.look.female === chance(0.85));
      if (!a) return; let b = this.recruit(a.x, a.z, 14, (p) => p !== a && brawler(p) && p.temper !== 'timid');
      if (!b) { if (!this._budget(1)) return; b = this._spawn(a.x + rand(-6, 6), a.z + rand(-6, 6), pickArch(did, hour, rain, 'street', (A) => A.f < 0.5), { temper: 'hothead' }); }
      a.temper = 'hothead'; const x0 = (a.x + b.x) / 2, z0 = (a.z + b.z) / 2; if (G.col.pointBlocked(x0, z0, 0.6) || M.isRoad(x0, z0)) return;
      const act = this._add(new FightAct({ x: x0, z: z0 }));
      act.join(a, { x: x0 - 0.6, z: z0, face: b, anim: 'argue', hold: null, talks: false }); act.join(b, { x: x0 + 0.6, z: z0, face: a, anim: 'argue', hold: null, talks: false });
      this.stat.events++; return;
    }
    if (r < 0.85 && (did === 'NARROWS' || did === 'MIDTOWN' || did === 'IRONSIDE' || did === 'AZURE' && night)) { // a police stop
      if (!this._budget(2)) return;
      const blk = M.blockAtPos(P.x + rand(-60, 60), P.z + rand(-60, 60)); if (!blk || blk.special) return;
      const sp = this.wallSpot(blk, randInt(0, 3), rand(0.2, 0.8)); if (!sp || !this._hidden(sp.x, sp.z, false)) return;
      const act = this._add(new StopAct({ x: sp.x, z: sp.z }));
      const civ = this._spawn(sp.x + rand(-2, 2), sp.z + rand(-2, 2), pick(['corner', 'student', 'laborer', 'punk', 'hipster'])), cx = sp.x + Math.sin(sp.yaw) * 1.3, cz = sp.z + Math.cos(sp.yaw) * 1.3;
      const cop = G.peds.spawn({ x: cx + rand(-2, 2), z: cz + rand(-2, 2), kind: 'cop', role: 'cop', faction: 'police', weapon: 'pistol', health: 110, accuracy: 0.45, state: 'idle' }); cop.beat = true; cop.walkSpeed = 1.3;
      act.join(cop, { role: 'cop', x: cx, z: cz, face: civ, anims: ['idle', 'talk', 'arms'] });
      act.join(civ, { role: 'civ', x: sp.x, z: sp.z, face: cop, anims: ['handsup', 'idle', 'argue', 'handsup'], hold: null });
      this.stat.events++; return;
    }
    if (night && rain < 0.5) { // a drunk weaving home
      if (!this._budget(1)) return; const blk = M.blockAtPos(P.x + rand(-60, 60), P.z + rand(-60, 60)); if (!blk || blk.special) return;
      const sp = this.wallSpot(blk, randInt(0, 3), rand(0.2, 0.8)); if (!sp || !this._hidden(sp.x, sp.z, false)) return;
      const p = G.peds.spawn({ x: sp.x + Math.sin(sp.yaw) * 1.5, z: sp.z + Math.cos(sp.yaw) * 1.5, arch: ARCH.drunk, role: 'civ', state: 'walk' }); p.say('drunk'); this.stat.events++;
    }
  }
  // ------------------------------------------------------------------ conversations
  _convoFor(pa, pb, place) {
    const ga = pa.ch.look.female ? 1 : 0, gb = pb.ch.look.female ? 1 : 0, S = G.story, F = S ? S.flags : {}, hour = G.sky ? G.sky.hour : 12, rain = G.sky ? G.sky.w.rain : 0, act = pa.act;
    const ok = (need) => {
      if (!need) return true;
      if (need === 'heat') return G.time - this.mem.heatT < 360; if (need === 'mayhem') return G.time - this.mem.killT < 360;
      if (need === 'night') return hour > 20 || hour < 5; if (need === 'day') return hour > 7 && hour < 19; if (need === 'rain') return rain > 0.3;
      if (need === 'argue') return !!(act && act.argue);
      if (need.startsWith('end_')) return S && S.has('finale') && F.ending === need.slice(4);
      return S ? S.has(need) : false;
    };
    const cand = [];
    for (const c of CONVOS) {
      if (this.recent.includes(c.id)) continue;
      if (act && act.argue && c.need !== 'argue') continue; if (c.need === 'argue' && !(act && act.argue)) continue;
      if (c.where !== 'any' && c.where !== place) continue;
      if (!ok(c.need)) continue;
      const fa = GENDER(c.a), fb = GENDER(c.b); let swap = null;
      if (fa === ga && fb === gb) swap = false; else if (fa === gb && fb === ga) swap = true; else continue;
      const [A, B] = swap ? [pb, pa] : [pa, pb];
      let w = c.need ? 3 : 1; if (c.where !== 'any') w *= 1.6;
      if (A.voicePool && A.voicePool.includes(c.a)) w *= 1.5; if (B.voicePool && B.voicePool.includes(c.b)) w *= 1.5;
      cand.push([w, c, A, B]);
    }
    if (!cand.length) return null;
    let t = 0; for (const x of cand) t += x[0]; let r = Math.random() * t; for (const x of cand) { r -= x[0]; if (r <= 0) return x; } return cand[0];
  }
  _place(x, z) {
    const d = M.districtAt(x, z), id = d ? d.id : '', hour = G.sky ? G.sky.hour : 12;
    if (x < -24 && Math.abs(z - 950) < 30) return 'pier'; if (x < -9) return 'beach';
    if (id === 'AZURE' && (hour > 20 || hour < 4) && Math.hypot(x - M.POI.elysium.door.x, z - M.POI.elysium.door.z) < 60 || M.POI.lotus && Math.hypot(x - M.POI.lotus.door.x, z - M.POI.lotus.door.z) < 50 && (hour > 20 || hour < 4)) return 'club';
    return { CROWN: 'crown', MIDTOWN: 'midtown', NARROWS: 'narrows', AZURE: 'beach', DOCKS: 'docks', IRONSIDE: 'docks', VISTA: 'suburb', EASTBROOK: 'suburb' }[id] || 'any';
  }
  _startConvo() {
    const P = G.player; let best = null, bd = 24;
    for (const a of this.acts) { if (a.done) continue; const pr = a.pair(); if (!pr) continue; const d = Math.hypot(pr[0].p.x - P.x, pr[0].p.z - P.z); if (d < bd) { bd = d; best = { pa: pr[0].p, pb: pr[1].p, sa: pr[0], sb: pr[1] }; } }
    if (!best) for (const p of G.peds.list) { // friends walking together
      if (!p.leader || p.dead || p.state !== 'group' || p.leader.dead) continue; const L = p.leader; if (L.followers !== 1) continue;
      const d = Math.hypot(p.x - P.x, p.z - P.z); if (d < bd - 4) { bd = d + 4; best = { pa: L, pb: p }; }
    }
    if (!best) return;
    const pick2 = this._convoFor(best.pa, best.pb, this._place(best.pa.x, best.pa.z)); if (!pick2) return;
    const [, c, A, B] = pick2; this.recent.push(c.id); if (this.recent.length > 18) this.recent.shift();
    const specOf = (p) => (p === best.pa ? best.sa : p === best.pb ? best.sb : null);
    this.convo = { c, A, B, sA: specOf(A), sB: specOf(B), i: 0, t: 0.4, act: A.act }; this.stat.convos++;
  }
  _convoTick(dt) {
    const v = this.convo, P = G.player; v.t -= dt;
    const alive = (p) => p && !p.dead && !p.removed && (p.state === 'act' || p.state === 'group' || p.state === 'walk' || p.state === 'idle') && Math.hypot(p.x - P.x, p.z - P.z) < 32;
    if (!alive(v.A) || !alive(v.B) || (v.act && v.act.done)) { this._endConvo(); return; }
    if (v.t > 0) return;
    if (v.i >= v.c.lines.length) { this._endConvo(); return; }
    const [who, text] = v.c.lines[v.i++], p = who === 'a' ? v.A : v.B, o = who === 'a' ? v.B : v.A, voice = who === 'a' ? v.c.a : v.c.b, s = who === 'a' ? v.sA : v.sB;
    const rec = G.voice && G.voice.clipLen ? G.voice.clipLen(voice, text) : 0, dur = rec || 0.9 + text.split(' ').length * 0.3;
    if (G.hud) G.hud.bark(p, text); if (G.voice) G.voice.bark(p, text, [voice]);
    p.barkT = Math.max(p.barkT, dur + 2); o.barkT = Math.max(o.barkT, dur + 2); this.lastTalk = G.time;
    if (s) s.talk = dur; else if (p.ch) { p.ch.gest = 'talk'; p._gestT = dur; }
    if (!s && o.ch && chance(0.4)) { o.ch.gest = 'nod'; o._gestT = 1.2; }
    v.t = dur + rand(0.25, 0.55);
  }
  _endConvo() { const v = this.convo; this.convo = null; this.convoT = rand(4, 9); if (v) for (const p of [v.A, v.B]) if (p && p.ch && (p.ch.gest === 'talk' || p.ch.gest === 'nod')) p.ch.gest = ''; }
  // ------------------------------------------------------------------ reactions to the player
  _react() {
    const P = G.player; if (P.dead || P.remote) return;
    const v = P.inVehicle ? P.vehicle : null, now = G.time, police = G.police;
    const nice = v && (v.s.cls === 'Super' || v.s.cls === 'Sports' || v.s.cls === 'Luxury') && v.health > v.maxHealth * 0.6 && !v.dead;
    const wreck = v && (v.health < v.maxHealth * 0.4 || v.burning > 0) && !v.exploded;
    const sidewalk = v && v.speed > 4 && !M.isRoad(v.x, v.z) && M.groundHeight(v.x, v.z) > 0.1 && v.x > -9;
    const masked = !v && P.ch && P.ch.look && P.ch.look.mask, bloody = !v && P.health < 45, wanted = !v && police && police.level > 0 && police.level < 3;
    if (police && police.level >= 2) this.mem.heatT = now;
    const kills = G.combat && G.combat.stats ? G.combat.stats.kills : 0; if (this.mem.kills0 === null) this.mem.kills0 = kills; if (kills > this.mem.kills) { this.mem.kills = kills; if (kills - this.mem.kills0 >= 3) this.mem.killT = now; }
    if (!nice && !wreck && !sidewalk && !masked && !bloody && !wanted) return;
    if (now - (this.reactAt || -99) < (sidewalk ? 1.2 : 6)) return;
    let best = null, bd = sidewalk ? 13 : v ? 9 : 8;
    for (const p of G.peds.list) {
      if (p.dead || p.vehicle || p.role !== 'civ' || p.hostile || p.barkT > 0 || !(p.state === 'walk' || p.state === 'idle' || p.state === 'act' || p.state === 'group')) continue;
      const d = Math.hypot(p.x - P.x, p.z - P.z); if (d > bd) continue;
      if (!sidewalk && Math.abs(((Math.atan2(P.x - p.x, P.z - p.z) - p.yaw + Math.PI * 3) % TAU) - Math.PI) > 1.6) continue; // has to be looking
      bd = d; best = p;
    }
    if (!best) return; this.reactAt = now;
    if (sidewalk) { best.say('sidewalk', true); if (best.state !== 'act' && best.temper !== 'hothead') best.flee(P.x, P.z, rand(2, 4)); return; }
    if (v) { best.say(wreck ? 'wreckCar' : 'niceCar'); return; }
    if (masked) { best.say('masked'); if (best.temper === 'timid') best.flee(P.x, P.z, rand(3, 5), true); else if (best.temper === 'nosy' && best.state !== 'act') this._film(best, P.x, P.z, rand(4, 7)); return; }
    if (bloody) { best.say('bloody'); return; }
    if (wanted) { best.say('wanted'); if (best.temper === 'nosy' && best.state !== 'act') this._film(best, P.x, P.z, rand(3, 6)); }
  }
  // hold a phone up and record
  _film(p, x, z, t) { p.gawk(x, z, t, 'idle', Math.max(6, Math.hypot(p.x - x, p.z - z))); p.ch.hold = 'film'; p._filmT = t; if (chance(0.5)) p.say('record'); }
  // nosy people film trouble from a safe distance; crowds gather round burning wrecks, then drift off
  _crowds(dt) {
    const P = G.player; if (P.remote) return;
    if ((G.police && G.police.level >= 2) || this.acts.some((a) => a.type === 'fight' && !a.done) || (G.police && G.police.level >= 1 && G.time - (G.combat && G.combat.lastShotT || -99) < 8)) {
      let n = 0; for (const p of G.peds.list) if (p._filmT > 0) n++;
      if (n < 3) { const q = this.recruit(P.x, P.z, 38, (p) => p.temper === 'nosy' && Math.hypot(p.x - P.x, p.z - P.z) > 14); if (q) this._film(q, P.x, P.z, rand(5, 9)); }
    }
    this.wreckT -= dt; if (this.wreckT > 0) return; this.wreckT = 2.5;
    for (const v of G.vehicles.list) {
      if (!(v.burning > 0 || v.exploded) || v.removed || v._gawked > 5) continue; const d = Math.hypot(v.x - P.x, v.z - P.z); if (d > 70) continue;
      const qs = []; for (const p of G.peds.list) { if (qs.length >= 3) break; if (!this._free(p) || p.temper === 'timid') continue; const dd = Math.hypot(p.x - v.x, p.z - v.z); if (dd < 40 && dd > 6) qs.push(p); }
      for (const q of qs) { v._gawked = (v._gawked || 0) + 1; q.gawk(v.x, v.z, rand(10, 22), chance(0.3) ? 'phone' : 'idle', rand(8, 12)); if (chance(0.45)) q.say('wreckGawk'); q._disperse = true; }
    }
  }
  // umbrellas up when it rains, down when it stops; people without one hurry
  _rain() {
    const rain = G.sky ? G.sky.w.rain : 0;
    for (const p of G.peds.list) {
      if (!p.arch || p.dead || p.vehicle) continue; const ch = p.ch;
      if (rain > 0.3) {
        if (p._umb === undefined) p._umb = Math.random() < (p.arch.umb || 0);
        if (p._umb && ch.hold !== 'umbrella' && !p.act && p.state !== 'attack') { if (p.homeHold === undefined) p.homeHold = p.baseHold; p.baseHold = ch.hold = 'umbrella'; ch._tint = pick([0x1c1c22, 0xc83a32, 0x2a4a8a, 0x2a6a3a, 0xd8a028, 0x8a2ad8, 0xe8e8e8]); }
        ch.hurry = !p._umb && !p.arch.jog;
      } else if (rain < 0.1) { if (ch.hold === 'umbrella' && chance(0.3)) { ch.hold = p.baseHold = p.homeHold || null; } ch.hurry = false; if (rain < 0.02) p._umb = undefined; }
    }
  }
  // the busker's guitar: a cheap synthesized pluck, only when you are close
  _busk(dt) {
    const A = G.audio; if (!A || !A.ready || !A.ctx || G.paused) return; const P = G.player;
    let b = null, bd = 26; for (const a of this.acts) if (a.type === 'busk' && a.busker && !a.done && a.m[0] && a.m[0].at) { const d = Math.hypot(a.busker.x - P.x, a.busker.z - P.z); if (d < bd) { bd = d; b = a.busker; } }
    if (!b) return; this.pluckT = (this.pluckT || 0) - dt; if (this.pluckT > 0) return;
    const prog = [[57, 60, 64, 69], [53, 57, 60, 65], [48, 52, 55, 60], [55, 59, 62, 67]], k = this.pk = (this.pk || 0) + 1, ch = prog[Math.floor(k / 8) % 4], note = ch[[0, 2, 1, 3, 2, 1, 3, 2][k % 8]];
    this.pluckT = k % 8 === 7 ? 0.5 : 0.27;
    try {
      const c = A.ctx, d = A._dest ? A._dest(b.x, b.y + 1.1, b.z, 0.55, 6) : null; if (!d) return;
      const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(), t = c.currentTime; o.type = 'triangle'; o.frequency.value = 440 * Math.pow(2, (note - 69) / 12);
      f.type = 'lowpass'; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.5);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      o.connect(f); f.connect(g); g.connect(d); o.start(t); o.stop(t + 1.15);
    } catch (e) { /* no audio */ }
  }
  // ------------------------------------------------------------------ main loop
  update(dt) {
    const P = G.player; if (!P || !G.peds) return;
    for (let i = this.acts.length - 1; i >= 0; i--) { const a = this.acts[i]; if (!a.done) a.update(dt); if (a.done) this.acts.splice(i, 1); }
    if (P.remote || !G.peds.enabled) { if (this.convo) this._endConvo(); return; }
    // gestures that were started for a line of dialogue
    for (const p of G.peds.list) { if (p._gestT > 0) { p._gestT -= dt; if (p._gestT <= 0 && p.ch && (p.ch.gest === 'talk' || p.ch.gest === 'nod')) p.ch.gest = ''; } if (p._filmT > 0) { p._filmT -= dt; if (p._filmT <= 0 || p.state !== 'gawk') { p._filmT = 0; if (p.ch.hold === 'film') p.ch.hold = p.baseHold; } } }
    this.reactT -= dt; if (this.reactT <= 0) { this.reactT = 0.35; this._react(); this._crowds(0.35); }
    this.rainT -= dt; if (this.rainT <= 0) { this.rainT = 2; this._rain(); }
    this._busk(dt);
    if (this.convo) this._convoTick(dt); else { this.convoT -= dt; if (this.convoT <= 0) { this.convoT = 1.5; if (G.time - this.lastTalk > 2) this._startConvo(); } }
    const d = M.districtAt(P.x, P.z); if (!d || d.id === 'BAY' || d.id === 'OCEAN' || d.id === 'HILLS' || d.id === 'BRIDGE') return;
    const hour = G.sky ? G.sky.hour : 12, rain = G.sky ? G.sky.w.rain : 0;
    this.evT -= dt; if (this.evT <= 0) { this.evT = rand(30, 70); const am = G.missions && G.missions.active; if (G.mode === 'play' && (!am || am.id === 'taxi')) this._event(d, hour, rain); } // no street events in the middle of a story mission
    this.scanT -= dt; if (this.scanT > 0) return;
    const fill = G.peds.ambientNow < G.peds.target * 0.35 && G.time < G.peds._jumpT; this.scanT = fill ? 0.5 : 1.4;
    if (!G.peds.target) return;
    this._scan(d, hour, rain, fill);
  }
  _scan(d, hour, rain, fill) {
    const P = G.player, did = d.id, night = hour > 20.5 || hour < 5.5, late = hour > 0.5 && hour < 5.5;
    // the beach and the pier
    if (P.x < 60 && P.z > 0 && P.z < 1910) this.beach(hour, rain, fill);
    // landmark doors first: club lines at night, the hospital, offices, bars
    for (const id in M.POI) {
      const p = M.POI[id]; if (!p.door || p._act || (p._lt || 0) > G.time) continue; const dd = Math.hypot(p.door.x - P.x, p.door.z - P.z); if (dd > 100 || !this._hidden(p.door.x, p.door.z, fill)) continue; p._lt = G.time + rand(60, 140);
      if (p.kind === 'club') { if ((hour > 20 || hour < 4) && rain < 0.6) { this.club(p, d, hour); if (!p._act) p._lt = G.time + 4; } continue; } // the clubs come first at night
      if (p.kind === 'hospital' || p.kind === 'office' || p.kind === 'meridian' || id === 'cityhall' || p.kind === 'bar' || p.kind === 'diner' || p.kind === 'police') { if (!late && chance(0.6)) this.door({ x: p.door.x, z: p.door.z, dirX: p.dir.x, dirZ: p.dir.z, poi: p }, id === 'cityhall' ? 'cityhall' : p.kind, M.districtAt(p.door.x, p.door.z) || d, hour, rain); }
    }
    // props: benches, bus stops, carts, café tables, scaffolds
    const PL = G.props.near(P.x, P.z, 100, _near);
    for (let i = 0; i < PL.length; i++) {
      const q = PL[i], t = q.type;
      if (t !== 'bench' && t !== 'busstop' && t !== 'cart' && t !== 'cafeTable' && t !== 'scaffold') continue;
      if (q._act || (q._lt || 0) > G.time) continue;
      if (t === 'bench' && q.sitter && !q.sitter.dead && !q.sitter.removed && q.sitter.sitProp === q) continue;
      if (!this._hidden(q.x, q.z, fill)) continue;
      q._lt = G.time + rand(50, 130);
      const qd = M.districtAt(q.x, q.z) || d;
      let p = 0;
      if (t === 'bench') p = late ? 0.08 : night ? 0.25 : rain > 0.4 ? 0.06 : 0.55;
      else if (t === 'busstop') p = late ? 0.15 : 0.6;
      else if (t === 'cart') p = night || rain > 0.5 ? 0 : hour > 11 && hour < 14.5 ? 0.9 : 0.55;
      else if (t === 'cafeTable') p = late || rain > 0.4 ? 0 : night ? 0.3 : 0.5;
      else if (t === 'scaffold') p = hour > 6.5 && hour < 17.5 && rain < 0.5 ? 0.55 : 0;
      if (!chance(p)) continue;
      if (t === 'bench') this.bench(q, qd, hour, fill); else if (t === 'busstop') this.busstop(q, qd, hour); else if (t === 'cart') this.cart(q, qd, hour); else if (t === 'cafeTable') this.cafe(q, qd, hour); else this.crew(q, qd, hour);
      if (!this._budget(1)) return;
    }
    // pier food stalls
    if (P.x < -20 && Math.abs(P.z - 950) < 110 && !night && rain < 0.5) for (const sx of [-150, -110, -78]) { const k = 'stall' + sx; let w = this.wall.get(k); if (!w) { w = { lt: 0, yaw: 0, x: sx, z: 945.4 }; this.wall.set(k, w); } if (w._act || w.lt > G.time || !this._hidden(sx, 946, fill)) continue; w.lt = G.time + rand(60, 120); if (chance(0.7)) this.cart(null, d, hour, w); }
    // doors: shops, offices, clubs, the hospital
    if (G.shops && G.shops.nearby) {
      const L = G.shops.nearby(P.x, P.z, 95, _shops);
      for (const e of L) { if (e._act || (e._lt || 0) > G.time || !this._hidden(e.x, e.z, fill)) continue; e._lt = G.time + rand(60, 150); if (late && e.kind !== 'bar' && e.kind !== 'store' && e.kind !== 'liquor') continue; if (!this.wantDoor(e, hour)) continue; this.door(e, e.kind, M.districtAt(e.x, e.z) || d, hour, rain); if (!this._budget(1)) return; }
    }
    // block sidewalks: buskers, preachers, talkers, corner crews
    const bi0 = Math.floor(P.x / M.PITCH), bj0 = Math.floor(P.z / M.PITCH);
    for (let k = 0; k < 3; k++) { const b = M.blockAt(bi0 + randInt(-1, 1), bj0 + randInt(-1, 1)); if (!b || b.special === 'estate' || b.special === 'yard' || b.special === 'plant' || b.special === 'terminal') continue; this.street(b, b.district, hour, rain, fill); }
    // parked cars and landmarks
    this.parked(d, hour, fill); this.photo(hour, fill);
  }
  wantDoor(e, hour) { const k = e.kind; if (k === 'bar') return hour > 15 || hour < 2; if (k === 'diner' || k === 'cafe') return hour > 6 && hour < 22; return hour > 6.5 && hour < 21; }
}
void clamp;
