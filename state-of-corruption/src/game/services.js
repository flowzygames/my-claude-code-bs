// Emergency services as a system. Injuries, bodies, fires and wrecks - from world events or from the player's own
// mayhem - bring the right response: an ambulance whose paramedics kneel and treat, a fire engine whose crew hoses the
// fire down, and a patrol car whose officers tape off the scene and question bystanders. Responders drive in with
// sirens through traffic (route mode + siren threads between cars) and leave as ordinary traffic afterwards.
import { G } from '../g.js';
import * as M from '../world/map.js';
import { VT } from '../entities/vehicleTypes.js';
import { Driver } from '../entities/traffic.js';
import { randomLook } from '../entities/character.js';
import { rand, randInt, pick, chance, dist2, clamp } from '../util.js';
import { L } from './eventdata.js';

// The PVFD engine: a fire-red Atlas body with a light bar, registered into the vehicle table before Vehicles builds
// its geometry (this module is imported by install.js, which main.js imports ahead of boot()).
if (!VT.firetruck) {
  const a = VT.atlas;
  VT.firetruck = { ...a, name: 'PVFD Engine', cls: 'Emergency', price: 0, tier: 9, health: 2600, accel: 4.6, top: 36, lightbar: 'bar', colors: [0xb3161a], st: { ...a.st }, id: 'firetruck' };
  const v = VT.firetruck; v.hw = v.W / 2; v.hl = v.L / 2; v.drag = v.accel * 0.08 / (v.top * v.top);
}

export const FIRE_LOOK = (chief = false) => Object.assign(randomLook('worker'), { female: false, shirt: 0x2a2a2e, jacket: 0xa88a3c, jacketStyle: 'coat', pants: 0xa88a3c, shoes: 0x111111, boots: true, hat: chief ? 0xf0f0f0 : 0x16161a, hatStyle: 'hardhat', vest: 0, gloves: 0x2a2a2a, sleeves: true, top: undefined });
const _d = { x: 0, z: 0 };
const say = (p, cat, force = true) => { if (!p || p.dead || p.removed) return; const a = L[cat]; const t = a ? pick(a.lines) : cat; if (!force && p.barkT > 0) return; p.barkT = rand(4, 7); if (G.hud) G.hud.bark(p, t); if (G.voice) G.voice.bark(p, t); };
// road point near (x,z): walk back along the route until it is on tarmac
function kerb(drv, x, z) {
  const w = drv.wps, last = w[w.length - 1]; if (!last) return;
  if (M.isRoad(last.x, last.z)) return;
  const prev = w.length > 1 ? w[w.length - 2] : drv.v, dx = prev.x - last.x, dz = prev.z - last.z, l = Math.hypot(dx, dz) || 1;
  for (let k = 1; k < 40; k++) { const px = last.x + dx / l * k, pz = last.z + dz / l * k; if (M.isRoad(px, pz)) { last.x = px + dx / l * 2.5; last.z = pz + dz / l * 2.5; return; } }
  void x; void z;
}

export class Services {
  constructor(sys) { this.sys = sys; this.units = []; this.pending = []; this.cool = { fire: 0, medic: 0, police: 0 }; this.scanT = 3; this.stat = { fire: 0, medic: 0, police: 0, treated: 0, doused: 0, questioned: 0 }; }
  get fx() { return this.sys.fx; }
  busy(type, x, z, r = 220) { for (const u of this.units) if (u.type === type && dist2(u.x, u.z, x, z) < r) return u; for (const q of this.pending) if (q.type === type && dist2(q.x, q.z, x, z) < r) return q; return null; }
  count(type) { let n = 0; for (const u of this.units) if (u.type === type) n++; for (const q of this.pending) if (q.type === type) n++; return n; }
  // ask for a response. inc: { fires:[], hurt:[], bodies:[], r } - the unit works on whatever is still there when it arrives
  call(type, x, z, inc = {}, delay = rand(6, 14)) {
    if (dist2(x, z, G.player.x, G.player.z) > 260) return null; // nobody sees it, nobody needs to come
    const cap = type === 'police' ? 2 : type === 'medic' ? 2 : 1;
    const same = this.busy(type, x, z, 60); if (same) { const I = same.inc; for (const k of ['fires', 'hurt', 'bodies']) if (inc[k]) for (const e of inc[k]) if (!I[k].includes(e)) I[k].push(e); return same; }
    if (this.count(type) >= cap) return null;
    const q = { type, x, z, t: delay, inc: { fires: inc.fires || [], hurt: inc.hurt || [], bodies: inc.bodies || [], r: inc.r || 8, owner: inc.owner || null, onDone: inc.onDone || null } };
    this.pending.push(q); return q;
  }
  injured(p, x = p.x, z = p.z) { p.injured = true; p.medicCalled = true; return this.call('medic', x, z, { hurt: [p] }); }
  scene(x, z, r = 9, o = {}) { return this.call('police', x, z, { r, bodies: o.bodies || [], owner: o.owner }); }
  fire(f, delay) { return this.call('fire', f.x, f.z, { fires: [f] }, delay); }

  clear(hard = false) {
    this.pending.length = 0;
    for (const u of this.units.slice()) this._dispose(u, hard || dist2(u.v.x, u.v.z, G.player.x, G.player.z) > 70);
    this.units.length = 0;
  }
  _dispose(u, remove) {
    if (u.asked) for (const w of u.asked) if (!w.removed && !w._ev) w.persist = false;
    for (const c of u.crew) { if (c.removed) continue; if (remove || c.dead) { if (!c.dead) G.peds.remove(c); else c.persist = false; } else { c.persist = false; c.target = null; c.block = null; c.setState('walk'); } }
    if (u.tape) this.fx.remove(u.tape); for (const c of u.cones || []) this.fx.remove(c);
    const v = u.v; if (!v.removed) { v.siren = false; if (remove) { if (u.drv) u.drv.release(); G.vehicles.removeVehicle(v); } else this._drive(u); }
    if (u.driver && !u.driver.removed) u.driver.persist = false;
  }
  // back into ordinary traffic
  _drive(u) {
    const v = u.v; v.siren = false; v.persist = false; if (u.driver && !u.driver.removed) u.driver.persist = false;
    const d = u.drv; if (!d || d.released || !v.driver || v.driver === 'player') return;
    d.mode = 'cruise'; d.haltT = 0; d.maxSpeed = null; d.wps.length = 0; d.onArrive = null;
    if (!d.rejoin()) { const n = M.nearestNode(v.x, v.z); let dir = 0; for (let k = 0; k < 4; k++) if (n.links[k]) { dir = k; break; } d.startOn(n, dir, 0); } // pull away the way it is facing
  }
  _spawn(q) {
    const P = G.player, n = G.police._pickNode(q.x, q.z, 110, 290, 3) || G.police._pickNode(q.x, q.z, 90, 320, 4); if (!n) return null;
    const vt = q.type === 'fire' ? 'firetruck' : q.type === 'medic' ? 'medic' : 'cruiser';
    const v = G.vehicles.spawn(vt, n.x, n.z, Math.atan2(q.x - n.x, q.z - n.z), { owner: q.type === 'police' ? 'police' : 'service', persist: true, siren: true, lights: true }); v._ev = 'svc';
    const po = q.type === 'police' ? { role: 'cop', faction: 'police', weapon: 'pistol', health: 110, accuracy: 0.45, persist: true, noFlee: true } : q.type === 'medic' ? { role: 'medic', persist: true, noFlee: true } : { role: 'medic', persist: true, noFlee: true, look: FIRE_LOOK() };
    const driver = G.traffic.addDriverPed(v, q.type === 'police' ? 'cop' : q.type === 'medic' ? 'medic' : 'worker', po); driver._ev = 'svc';
    const drv = new Driver(v, 'route'); G.traffic.drivers.push(drv);
    if (!drv.driveTo(q.x, q.z, q.type === 'fire' ? 17 : 21)) { drv.release(); G.vehicles.removeVehicle(v); G.peds.remove(driver); return null; }
    kerb(drv, q.x, q.z);
    const u = { type: q.type, v, drv, driver, crew: [], state: 'enroute', t: 0, x: q.x, z: q.z, inc: q.inc, stillT: 0, work: 0 };
    this.units.push(u); this.stat[q.type]++; void P; return u;
  }
  // crew out of the doors
  _crew(u) {
    const v = u.v, n = u.type === 'fire' ? (G.quality.level === 0 ? 2 : 3) : 2;
    for (let k = 0; k < n; k++) {
      const s = k % 2 === 0 ? 1 : -1; v.doorPos(s, _d); _d.x -= Math.sin(v.yaw) * (k >> 1) * 1.6; _d.z -= Math.cos(v.yaw) * (k >> 1) * 1.6;
      const o = u.type === 'police' ? { kind: 'cop', role: 'cop', faction: 'police', weapon: 'pistol', health: 110, accuracy: 0.45 } : u.type === 'medic' ? { kind: 'medic', role: 'medic' } : { kind: 'worker', role: 'medic', look: FIRE_LOOK(k === 0) };
      const c = G.peds.spawn({ x: _d.x, z: _d.z, persist: true, noFlee: true, state: 'stand', ...o }); c._ev = 'svc'; c.walkSpeed = 1.6; u.crew.push(c);
    }
  }
  _arrived(u, dt) {
    const v = u.v, w = u.drv.wps, lw = w[w.length - 1];
    u.stillT = v.speed < 0.6 ? u.stillT + dt : 0;
    return !lw || w.length === 0 || dist2(v.x, v.z, lw.x, lw.z) < 7 || dist2(v.x, v.z, u.x, u.z) < (u.type === 'fire' ? 16 : 10) || (u.stillT > 6 && dist2(v.x, v.z, u.x, u.z) < 75);
  }

  update(dt) {
    for (const k in this.cool) if (this.cool[k] > 0) this.cool[k] -= dt;
    for (let i = this.pending.length - 1; i >= 0; i--) { const q = this.pending[i]; q.t -= dt; if (q.t <= 0) { this.pending.splice(i, 1); if (!G.player.interior && dist2(q.x, q.z, G.player.x, G.player.z) < 300 && !this._spawn(q) && (q.tries = (q.tries || 0) + 1) < 6) { q.t = 2.5; this.pending.push(q); } } } // no road out of sight yet: try again shortly
    this.scanT -= dt; if (this.scanT <= 0) { this.scanT = 2.5; this._scan(); }
    const P = G.player;
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i], v = u.v; u.t += dt;
      if (v.removed || v.dead || v.driver === 'player' || dist2(v.x, v.z, P.x, P.z) > 450 || u.t > 260) { this._dispose(u, v.removed || v.dead || dist2(v.x, v.z, P.x, P.z) > 200); this.units.splice(i, 1); continue; }
      try { this._tick(u, dt); } catch (e) { console.error(e); u.state = 'leave'; }
      if (u.state === 'gone') { this.units.splice(i, 1); }
    }
  }
  _tick(u, dt) {
    const v = u.v, I = u.inc;
    if (u.state === 'enroute') {
      v.siren = true;
      if (u.t > 80) { u.state = 'leave'; u.t = 0; return; }
      if (this._arrived(u, dt)) { u.state = 'scene'; u.t = 0; u.drv.halt(99999); this._crew(u); this._begin(u); }
      return;
    }
    if (u.state === 'scene') {
      if (u.t > 3 && v.siren) v.siren = false;
      // anyone pulled into a fight (the player opened fire, say) is no longer working the scene
      if (u.crew.some((c) => !c.dead && c.state === 'attack')) { if (u.t > 90) { u.state = 'leave'; u.t = 0; } return; }
      const done = u.type === 'fire' ? this._fireWork(u, dt) : u.type === 'medic' ? this._medicWork(u, dt) : this._policeWork(u, dt);
      if (done || u.t > 120) { u.state = 'leave'; u.t = 0; if (I.onDone) { try { I.onDone(u); } catch (e) { console.error(e); } } }
      return;
    }
    if (u.state === 'leave') {
      if (u.t > 1) { if (u.tape) { this.fx.remove(u.tape); u.tape = null; } for (const c of u.cones || []) this.fx.remove(c); u.cones = []; }
      let back = 0;
      for (const c of u.crew) {
        if (c.removed) { back++; continue; } if (c.dead) { back++; continue; }
        v.doorPos(1, _d);
        if (dist2(c.x, c.z, v.x, v.z) < 3.2) { G.peds.remove(c); back++; }
        else if (c.state !== 'goto') { c.target = null; c._dropCover(); c.showWeapon(false); c.goTo(_d.x, _d.z, false, (p) => { if (!p.removed) G.peds.remove(p); }, 1.2); }
      }
      if (back >= u.crew.length || u.t > 16) { for (const c of u.crew) if (!c.removed && !c.dead) G.peds.remove(c); u.crew.length = 0; if (u.asked) for (const w of u.asked) if (!w.removed && !w._ev) { w.persist = false; if (w.state === 'stand') { w.block = null; w.setState('walk'); } } this._drive(u); u.state = 'gone'; }
    }
  }
  _begin(u) {
    const [a, b] = u.crew;
    if (u.type === 'medic') { say(a, 'medicArrive'); u.assign = new Map(); }
    else if (u.type === 'fire') { say(a, 'fireChief'); }
    else { say(a, 'copScene'); u.corners = null; u.asked = new Set(); u.cones = []; void b; }
  }
  // ---- paramedics: kneel by each casualty, patch them up, walk them to the van (or cover the dead)
  _medicWork(u, dt) {
    const I = u.inc, list = [...I.hurt.filter((p) => !p.removed && (p.injured || p.dead)), ...I.bodies.filter((p) => !p.removed && p.dead)];
    if (!list.length) return u.t > 4;
    for (let k = 0; k < u.crew.length; k++) {
      const m = u.crew[k]; if (m.dead || m.removed) continue;
      const tgt = list[k % list.length]; let w = u.assign.get(m);
      if (!w || w.p !== tgt) { w = { p: tgt, t: 0, at: false }; u.assign.set(m, w); const s = k % 2 ? -1 : 1; m.goTo(tgt.x + s * 0.8, tgt.z + 0.3, true, (q) => { w.at = true; q.stand('kneel', Math.atan2(tgt.x - q.x, tgt.z - q.z)); }, 0.9); }
      if (w.at) {
        w.t += dt;
        if (w.t > 1 && w.t - dt <= 1) say(m, tgt.dead ? 'medicBody' : 'medicTreat', false);
        if (w.t > (tgt.dead ? 9 : rand(9, 11)) && !tgt._treated) {
          tgt._treated = true; this.stat.treated++;
          if (tgt.dead) { setTimeout(() => { if (!tgt.removed) G.peds.remove(tgt); }, 1500); }
          else { tgt.injured = false; tgt.ch.anim = 'stagger'; tgt.ch.actionT = 0; tgt.stagT = 0.6; tgt.setState('stand'); tgt.idleAnim = 'idle'; say(tgt, 'patient'); v_door(u, tgt); }
          if (tgt.onTreated) { try { tgt.onTreated(tgt); } catch (e) { console.error(e); } }
        }
      }
    }
    return list.every((p) => p._treated) && u.crew.every((m) => !u.assign.get(m) || u.assign.get(m).t > 12 || m.dead);
  }
  // ---- fire crew: each picks a burning fire, takes a spot on the safe side and hoses it until it is out
  _fireWork(u, dt) {
    const I = u.inc, burning = I.fires.filter((f) => !f.out && this.fx.fires.includes(f));
    // fires near the scene that nobody listed (a wreck from the shoot-out, a second window) get hosed too
    for (const f of this.fx.fires) if (!f.out && !I.fires.includes(f) && dist2(f.x, f.z, u.x, u.z) < 30) I.fires.push(f);
    if (!burning.length) { u.work += dt; if (u.work > 1 && u.work - dt <= 1) { say(u.crew[0], 'fireOut'); this.stat.doused++; for (const c of u.crew) if (!c.dead) c.stand('idle'); } return u.work > 6; }
    u.work = 0;
    u.crew.forEach((c, k) => {
      if (c.dead || c.removed || c.state === 'attack') return;
      let f = c._hoseF; if (!f || f.out) { f = c._hoseF = burning[k % burning.length]; c._hoseAt = false;
        let ux = f.nx, uz = f.nz; if (!ux && !uz) { ux = u.v.x - f.x; uz = u.v.z - f.z; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l; }
        const side = (k - 1) * 2.6, sx = f.x + ux * (f.window ? 7 : 5.5) - uz * side, sz = f.z + uz * (f.window ? 7 : 5.5) + ux * side;
        c.goTo(sx, sz, true, (p) => { p._hoseAt = true; p.stand('aim', Math.atan2(f.x - p.x, f.z - p.z)); }, 0.9); }
      if (c._hoseAt) { c.yaw = Math.atan2(f.x - c.x, f.z - c.z); c.idleAnim = 'aim'; this.fx.spray(c, f, dt); if (chance(dt * 0.06)) say(c, 'fireCrew', false); }
    });
    return false;
  }
  // ---- patrol: one officer tapes off the scene, the other asks around
  _policeWork(u, dt) {
    const [a, b] = u.crew, I = u.inc, r = I.r || 8;
    if (!u.corners) { const s = r; u.corners = [{ x: u.x - s, z: u.z - s }, { x: u.x + s, z: u.z - s }, { x: u.x + s, z: u.z + s }, { x: u.x - s, z: u.z + s }].map((p) => { const q = { x: p.x, z: p.z }; if (G.col.pointBlocked(q.x, q.z, 0.3)) { q.x = u.x + (p.x - u.x) * 0.6; q.z = u.z + (p.z - u.z) * 0.6; } return q; }); u.ci = 0; }
    if (a && !a.dead && !a.removed && a.state !== 'attack') {
      if (u.ci < 4 && a.state !== 'goto') { const c = u.corners[u.ci]; a.goTo(c.x, c.z, false, (p) => { u.cones.push(this.fx.add('cone', p.x + 0.5, p.z + 0.5)); u.ci++; if (u.ci === 4 && !u.tape) { u.tape = this.fx.tape(u.corners, true); say(p, 'copTape', false); p.stand('idle', Math.atan2(u.x - p.x, u.z - p.z)); } }, 1.0); }
    } else if (u.ci < 4 && !u.tape && u.t > 20) { u.tape = this.fx.tape(u.corners, true); u.ci = 4; }
    if (b && !b.dead && !b.removed && b.state !== 'attack') {
      if (!u.wit && b.state !== 'goto' && u.asked.size < 3) {
        const w = G.peds.nearest(u.x, u.z, 34, (p) => !p.dead && !p.vehicle && p.role === 'civ' && !u.asked.has(p) && !p._ev && (p.state === 'walk' || p.state === 'idle' || p.state === 'gawk' || p.state === 'group'));
        if (w) { u.asked.add(w); u.wit = { p: w, t: 0 }; w.stand('idle', Math.atan2(b.x - w.x, b.z - w.z)); w.persist = true; b.goTo(w.x + Math.sin(w.yaw) * 1.3, w.z + Math.cos(w.yaw) * 1.3, false, (p) => { p.stand('talk', Math.atan2(w.x - p.x, w.z - p.z)); }, 0.6); }
      }
      const W = u.wit;
      if (W) {
        const w = W.p; if (w.dead || w.removed || w.state === 'flee' || w.state === 'cower') { u.wit = null; } else {
          if (b.state === 'stand') { W.t += dt; w.idleAnim = W.t % 4 < 2 ? 'talk' : 'shrug'; w.yaw = Math.atan2(b.x - w.x, b.z - w.z);
            if (W.t > 0.3 && W.t - dt <= 0.3) say(b, 'copAsk'); if (W.t > 2.6 && W.t - dt <= 2.6) say(w, 'witness'); if (W.t > 5.4 && W.t - dt <= 5.4) say(b, 'copThanks', false);
            if (W.t > 7) { this.stat.questioned++; w.persist = false; w.block = null; w.setState('walk'); u.wit = null; b.stand('idle'); } }
        }
      }
    }
    return u.t > 34 && !u.wit && (u.tape || u.t > 50);
  }

  // ---- the player's own mayhem: wrecks burn until a crew arrives, piles of bodies get a cordon
  _scan() {
    const P = G.player; if (P.interior || G.police.level >= 2 || (G.missions && G.missions.active)) return;
    for (const v of G.vehicles.list) {
      if (v._svcFire || dist2(v.x, v.z, P.x, P.z) > 170) continue;
      if (v.burning > 0 && !v.exploded && !v.inWater && !v._ev) { // still burning (a car that stopped dead keeps smouldering): the crew can save it
        const f = this.fx.fire(v.x, v.y + 0.9, v.z, 1.0, { heat: 0.7, grow: 0.02, follow: v, oy: 0.9, wreck: v, life: 160 }); v._svcFire = f;
        if (this.cool.fire <= 0 || this.busy('fire', v.x, v.z, 120)) { this.cool.fire = 40; this.fire(f, rand(6, 11)); }
      } else if (v.exploded && v.removeT > 30 && !v.inWater) {
        const f = this.fx.fire(v.x, v.y + 0.7, v.z, 1.2, { heat: 0.9, grow: 0.02, follow: v, oy: 0.7, wreck: v, life: 160 }); v._svcFire = f;
        if (this.cool.fire <= 0 || this.busy('fire', v.x, v.z, 120)) { this.cool.fire = 40; this.fire(f, rand(7, 13)); }
      }
    }
    if (this.cool.police > 0 || G.police.level > 0) return;
    const bodies = G.peds.list.filter((p) => p.dead && !p.persist && !p._svcScene && !p.vehicle && p.deadT > 4 && p.deadT < 60 && dist2(p.x, p.z, P.x, P.z) < 130);
    for (const b of bodies) {
      const near = bodies.filter((q) => dist2(q.x, q.z, b.x, b.z) < 26); if (near.length < 2) continue;
      let cx = 0, cz = 0; for (const q of near) { cx += q.x; cz += q.z; q._svcScene = true; q.medicCalled = true; } cx /= near.length; cz /= near.length;
      this.cool.police = 75; this.scene(cx, cz, 10, { bodies: near }); this.call('medic', cx, cz, { bodies: near }, rand(10, 18)); break;
    }
  }
}
// a patched-up casualty walks to the ambulance and is driven away
function v_door(u, p) { const v = u.v; v.doorPos(-1, _d); p.goTo(_d.x, _d.z, false, (q) => { if (!q.removed) G.peds.remove(q); }, 1.3); }
void clamp; void randInt;
