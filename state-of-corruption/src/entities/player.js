// Vincent Cross — the player: on-foot locomotion (momentum, turning arcs, stamina, vaults, dodge rolls, cover),
// driving, vehicle entry/exit, health and respawn.
import { G } from '../g.js';
import { clamp, damp, dampAngle, wrapAngle, dist2, rand, closestOnObb } from '../util.js';
import { PROP_COVER_H } from './combat.js';
import { Character } from './character.js';
import { groundHeight, WATER_Y, POI, surfaceAt, BOUNDS, waterAt } from '../world/map.js';

const _mv = { x: 0, y: 0 }, _p = { x: 0, z: 0 }, _d = { x: 0, z: 0 }, _cp = { x: 0, z: 0, inside: false, lf: 0, lr: 0 }, _pl = [];
const _cov = { box: {}, veh: {}, prop: {} };

export const OUTFITS = {
  default: { name: 'Road-worn', shirt: 0x3a3f48, jacket: 0x2a2420, pants: 0x1c2230, shoes: 0x2a1c14, price: 0, style: { jacketStyle: 'jacket' } },
  street: { name: 'Narrows Native', shirt: 0xb8b0a0, jacket: 0x283848, pants: 0x1c1c22, shoes: 0xe8e8e8, price: 180, hat: 0x1c1c22, style: { jacketStyle: 'hoodie', hatStyle: 'beanie', pattern: 0 } },
  leather: { name: 'Wheelman', shirt: 0x101014, jacket: 0x3a1c14, pants: 0x2a3a5a, shoes: 0x18181a, price: 450, style: { jacketStyle: 'leather', gloves: 0x18120c, boots: true } },
  denim: { name: 'Blue Collar', shirt: 0xd8d0c0, jacket: 0x2a4a7a, pants: 0x3a4a6a, shoes: 0x5a3a26, price: 320, style: { jacketStyle: 'jacket', top: 'shirt', boots: true, pattern: 2 } },
  suit: { name: 'Crown District', shirt: 0xe8e8ec, jacket: 0x1c2030, pants: 0x1c2030, shoes: 0x101010, price: 2400, tie: true, style: { jacketStyle: 'suit', top: 'shirt', watch: 0xc8ccd0, tieColor: 0x7a1c22 } },
  white: { name: 'Elysium VIP', shirt: 0x101014, jacket: 0xf0ece4, pants: 0xf0ece4, shoes: 0xe8e8e8, price: 3800, style: { jacketStyle: 'suit', top: 'shirt', tucked: true, chain: 0xd8b040, watch: 0xd8b040 } },
  beach: { name: 'Azure Casual', shirt: 0x3df0d0, jacket: 0, pants: 0xd8c8a8, shoes: 0xe8e8e8, price: 260, sleeves: false, shorts: true, style: { glasses: 'shades', top: 'shirt', pattern: 1 } },
  track: { name: 'Midnight Runner', shirt: 0x101014, jacket: 0x8a1c1c, pants: 0x101014, shoes: 0xd82a2a, price: 600, style: { jacketStyle: 'track', track: true } },
  kingpin: { name: 'Kingpin', shirt: 0x4a0a0a, jacket: 0x101014, pants: 0x101014, shoes: 0x101010, price: 9500, tie: true, style: { jacketStyle: 'coat', top: 'shirt', tieColor: 0x101014, chain: 0xd8b040, watch: 0xd8b040, glasses: 'shades', gloves: 0x101012 } },
  tactical: { name: 'Night Work', shirt: 0x15181c, jacket: 0x15181c, pants: 0x1a1e24, shoes: 0x101010, price: 1800, hat: 0x101214, style: { jacketStyle: 'jacket', hatStyle: 'beanie', vest: 0x2a3038, gloves: 0x101214, boots: true, belt: 0x101012, cargo: true, label: 0x8a8e92 } },
};
// optional look fields an outfit may set; cleared when changing clothes
const OUTFIT_STYLE = { jacketStyle: undefined, hatStyle: undefined, top: undefined, tieColor: undefined, tucked: undefined, glasses: 0, vest: 0, gloves: 0, chain: 0, watch: 0, belt: 0, boots: false, pattern: undefined, track: false, cargo: false, label: 0 };

export class Player {
  constructor() {
    const look = { skin: 0xd9a57a, hair: 0x1e1610, shirt: 0x3a3f48, jacket: 0x2a2420, pants: 0x1c2230, shoes: 0x2a1c14, sleeves: true, shorts: false, hat: 0, bald: false, female: false, height: 1.02, bulk: 1.06 };
    this.ch = new Character(look); this.ch.isPlayer = true; G.chars.add(this.ch);
    this.x = 0; this.y = 0; this.z = 0; this.yaw = 0; this.vx = 0; this.vz = 0; this.vy = 0; this.onGround = true;
    this.health = 100; this.maxHealth = 100; this.armor = 0; this.money = 0;
    this.state = 'foot'; this.vehicle = null; this.enterT = 0; this.enterV = null; this.enterSide = 1;
    this.aiming = false; this.sprinting = false; this.moveMag = 0; this.controlLocked = false; this.interior = null;
    this.outfit = 'default'; this.outfits = ['default'];
    this.deadT = 0; this.ragT = 0; this.lastDamageT = -99; this.lastShotT = -99; this.invulnT = 0; this.stepT = 0;
    this.interact = null; this.swimT = 0; this.fallStart = 0; this.godMode = false; this.lastVehicle = null; this.statDist = 0;
    this.isPlayer = true; this.faction = 'player'; this.radius = 0.34;
    // movement feel
    this.gs = 0; this.skidT = 0; this.stamina = 1; this.exhausted = false; this.sprintIdle = 0; this.landT = 0; this.stickX = 0; this.stickY = 0;
    this.rolling = false; this.rollT = 0; this.rollCd = 0; this.rollDx = 0; this.rollDz = 1; this.vault = null;
    this.cover = null; this.crouched = false; this.peekT = 0; this.exposed = false; this.teleported = false; this.wheelOpen = false; this.lungeT = 0; this.lungeV = 0;
    this.ch.poseHook = (t, p, snap) => this._poseHook(t, p, snap);
  }
  get dead() { return this.state === 'dead' || this.state === 'busted'; }
  get inVehicle() { return this.state === 'vehicle'; }
  get speed() { return this.inVehicle ? this.vehicle.speed : Math.hypot(this.vx, this.vz); }
  headY() { return this.y + (this.crouched ? 1.05 : 1.6); }
  setOutfit(id) { const o = OUTFITS[id]; if (!o) return; this.outfit = id; const l = this.ch.look; l.shirt = o.shirt; l.jacket = o.jacket; l.pants = o.pants; l.shoes = o.shoes; l.hat = o.hat || 0; l.tie = !!o.tie; l.sleeves = o.sleeves !== false; l.shorts = !!o.shorts; Object.assign(l, OUTFIT_STYLE, o.style); }
  teleport(x, z, yaw = this.yaw, y = null) {
    if (this.vehicle) this.leaveVehicle(true);
    this._clearMoves(); this.gs = 0; this.teleported = true;
    this.x = x; this.z = z; this.y = y ?? groundHeight(x, z); this.yaw = yaw; this.vx = this.vz = this.vy = 0; this.state = 'foot'; this.onGround = true;
    this.ch.visible = true; this.ch.stopRagdoll(0); this._sync(); if (G.cam) G.cam.snapBehind(yaw);
  }
  // in a room far from the city (heist sets, the mod shop...), as opposed to a room inside a city building, where the street carries on outside
  get remote() { return !!(this.interior && !this.interior.inworld); }
  _sync() { const c = this.ch; c.x = this.x; c.y = this.y; c.z = this.z; c.yaw = this.yaw; }

  // ---------------------------------------------------------------- damage
  damage(amount, from = null, kind = 'hit') {
    if (this.dead || this.godMode || this.invulnT > 0 || amount <= 0) return;
    if (this.inVehicle && kind === 'bullet') amount *= 0.45;
    if (this.armor > 0 && kind !== 'fall' && kind !== 'drown') { const a = Math.min(this.armor, amount * 0.75); this.armor -= a; amount -= a; }
    this.health -= amount; this.lastDamageT = G.time; this.ch.hitT = 0.25;
    if (G.hud) G.hud.damageFlash(clamp(amount / 30, 0.25, 1), from);
    if (G.audio && amount > 3) G.audio.play('hurt', clamp(amount / 40, 0.3, 1));
    if (G.cam) G.cam.shake(clamp(amount / 60, 0.08, 0.5));
    if (G.rumble) G.rumble.hurt(amount); // controller rumble
    if (this.health <= 0) this.die(kind);
  }
  heal(a) { this.health = Math.min(this.maxHealth, this.health + a); }
  die(kind = 'hit') {
    if (this.dead) return;
    this.health = 0;
    if (this.vehicle) this.leaveVehicle(true);
    this.state = 'dead'; this.deadT = 0; this.ch.anim = 'dead'; this.ch.deathDir = Math.random() < 0.5 ? 1 : -1; this.ch.weapon = 'none'; this.aiming = false;
    if (kind !== 'drown') this.ch.startRagdoll({ ix: rand(-1.5, 1.5), iy: 0.3, iz: rand(-1.5, 1.5), px: this.x, py: this.y + 1.3, pz: this.z, kind: kind === 'explosion' || kind === 'car' || kind === 'fall' ? kind : 'bullet' });
    if (G.missions) G.missions.onPlayerDown('dead');
    if (G.hud) G.hud.bigMessage('FLATLINED', kind === 'drown' ? 'The bay keeps what it takes.' : 'Port Valencia chews up another one.', '#c8322e', 4.2);
    if (G.audio) G.audio.play('death');
  }
  bust() {
    if (this.dead) return;
    if (this.vehicle) this.leaveVehicle(true);
    this.state = 'busted'; this.deadT = 0; this.ch.anim = 'handsup'; this.ch.weapon = 'none'; this.aiming = false; this.vx = this.vz = 0;
    if (G.missions) G.missions.onPlayerDown('busted');
    if (G.hud) G.hud.bigMessage('IN CUSTODY', 'You have the right to remain broke.', '#3a7bd5', 4.2);
    if (G.audio) G.audio.play('busted');
  }
  respawn(kind) {
    const spots = kind === 'busted' ? ['pd1', 'pd2', 'pd3', 'pd4'] : ['hospital', 'clinic', 'hospital2'];
    let best = POI[spots[0]], bd = Infinity;
    const ox = this.interior ? this.interior.exitX : this.x, oz = this.interior ? this.interior.exitZ : this.z;
    for (const id of spots) { const p = POI[id]; const d = dist2(ox, oz, p.front.x, p.front.z); if (d < bd) { bd = d; best = p; } }
    if (G.interiors) G.interiors.leave(true);
    const fee = Math.min(kind === 'busted' ? 2500 : 1800, Math.floor(this.money * (kind === 'busted' ? 0.12 : 0.08)));
    this.money -= fee;
    this.health = this.maxHealth; this.armor = kind === 'busted' ? 0 : this.armor;
    if (kind === 'busted' && G.combat) G.combat.confiscate();
    this.teleport(best.front.x + best.dir.x * 2.5, best.front.z + best.dir.z * 2.5, best.faceYaw);
    this.ch.anim = 'idle'; this.invulnT = 3;
    if (G.police) G.police.clear();
    if (G.sky) G.sky.setTime(G.sky.hour + 5);
    if (G.hud) G.hud.notify(kind === 'busted' ? 'PVPD' : best.name, kind === 'busted' ? `Processed and released. Bail and "fees": $${fee}.` : `Patched up. Medical bill: $${fee}.`, kind === 'busted' ? 'police' : 'hospital');
    if (G.peds) G.peds.clearAround(this.x, this.z, 40);
    if (G.onRespawn) G.onRespawn(kind);
  }

  // ---------------------------------------------------------------- vehicles
  findVehicle() {
    // (the car a job is asking for wins over whatever is parked beside it)
    const m = G.missions && G.missions.ctx, want = m ? m.blips : null;
    let best = null, bd = 4.2 * 4.2, side = 1;
    for (const v of G.vehicles.list) {
      if (v.exploded || v.inWater || v.locked) continue; const job = want && want.some((b) => b.obj === v && b.type === 'dest') ? 0.12 : 1;
      const dx = v.x - this.x, dz = v.z - this.z; if (dx * dx + dz * dz > (v.hl + 4.5) ** 2) continue;
      if (Math.abs(v.y - this.y) > 2) continue;
      for (const s of [1, -1]) { v.doorPos(s, _d); const d0 = (_d.x - this.x) ** 2 + (_d.z - this.z) ** 2, d = d0 > (job < 1 ? 5.2 * 5.2 : 4.2 * 4.2) ? 1e9 : d0 * job; if (d < bd) { bd = d; best = v; side = s; } }
    }
    this._vside = side; return best;
  }
  startEnter(v) {
    if (v.speed > 9 && v.driver) return false;
    this.state = 'entering'; this.enterV = v; this.enterSide = this._vside || 1; this.enterT = 0; this.aiming = false;
    if (v.ai && v.ai.halt) v.ai.halt(2.5);
    return true;
  }
  enterVehicle(v, silent = false) {
    if (!v || v.exploded) { this.state = 'foot'; return; }
    if (v.driver && v.driver !== 'player') { if (G.peds) G.peds.ejectDriver(v, true); }
    if (v.ai) { if (v.ai.release) v.ai.release(); v.ai = null; }
    const wasOwner = v.owner;
    this.vehicle = v; this.state = 'vehicle'; v.isPlayer = true; v.ridden = true; v.driver = 'player'; v.wake(); v.engineOn = !v.dead; v.handbrake = false; v.parked = false;
    v.throttle = 0; v.steerIn = 0; v.brakeIn = 0;
    this.ch.visible = v.s.kind === 'bike'; this.ch.anim = 'ride'; this.ch.weapon = 'none'; this.lastVehicle = v;
    if (!silent) {
      if (G.audio) G.audio.play('door');
      if (G.hud) G.hud.vehicleName(v.s.name, v.s.cls);
      if (G.police) { if (wasOwner === 'police') G.police.crime('stealCop', v.x, v.z); else if (wasOwner !== 'player' && !v.stolenOk) G.police.crime(wasOwner === 'traffic' && v.hadDriver ? 'carjack' : 'theft', v.x, v.z); }
    }
    v.stolenOk = true; if (v.owner !== 'mission') v.owner = 'player'; v.persist = true;
    if (G.vehicles.playerCar && G.vehicles.playerCar !== v && !G.vehicles.playerCar.garage && !G.vehicles.playerCar.mission) G.vehicles.playerCar.persist = false;
    G.vehicles.playerCar = v;
    if (G.activities) G.activities.onEnterVehicle(v);
    if (G.missions) G.missions.emit('enterVehicle', v);
    if (G.cam) { G.cam.idleT = 9; }
  }
  leaveVehicle(force = false) {
    const v = this.vehicle; if (!v) return;
    const bail = v.speed > 7 && !force;
    v.isPlayer = false; v.driver = null; v.throttle = 0; v.steerIn = 0; v.brakeIn = 0; v.handbrake = !bail; v.siren = false;
    this.vehicle = null; this.ch.visible = true; this.state = 'foot';
    // pick a free door
    let placed = false;
    for (const s of [1, -1]) { v.doorPos(s, _d); if (!G.col.pointBlocked(_d.x, _d.z, 0.35, v.y + 0.4, v.y + 1.6) && groundHeight(_d.x, _d.z) > WATER_Y - 1.2) { this.x = _d.x; this.z = _d.z; placed = true; break; } }
    if (!placed) { this.x = v.x - Math.sin(v.yaw) * (v.hl + 0.8); this.z = v.z - Math.cos(v.yaw) * (v.hl + 0.8); }
    this.y = Math.max(groundHeight(this.x, this.z), v.inWater ? WATER_Y - 1.3 : -99); this.yaw = v.yaw; this.vy = 0;
    this.vx = bail ? v.vx * 0.7 : 0; this.vz = bail ? v.vz * 0.7 : 0;
    if (bail) { this.state = 'ragdoll'; this.ragT = 1.1; this.ch.anim = 'ragdoll'; this.ch.actionT = 0; this.vy = 3; this.onGround = false; this.damage(v.speed * 0.9, null, 'fall'); }
    if (!force && G.audio) G.audio.play('door');
    if (G.activities) G.activities.onExitVehicle(v);
    if (G.missions) G.missions.emit('exitVehicle', v);
    this._sync();
  }
  knockDown(vx, vz, dmg, from, kind = 'car') {
    if (this.dead || this.inVehicle || this.invulnT > 0) return;
    this._clearMoves();
    this.state = 'ragdoll'; this.ragT = 1.0; this.ch.anim = 'ragdoll'; this.ch.actionT = 0; this.vx = vx; this.vz = vz; this.vy = 4; this.onGround = false; this.aiming = false;
    if (this.ch.startRagdoll({ ix: vx, iy: kind === 'explosion' ? 5 : 4, iz: vz, px: this.x, py: this.y + 0.9, pz: this.z, kind, dead: false })) this.ragT = 0.4; // thrown; the physics gets back up
    this.damage(dmg, from, 'car');
  }

  // ---------------------------------------------------------------- update
  update(dt) {
    const inp = G.input, ch = this.ch;
    // the way he has come, newest first, a point every metre and a half: companions who fall behind come back along it
    { const T = this.trail || (this.trail = []), q = T[0]; if (!q || (this.x - q.x) ** 2 + (this.z - q.z) ** 2 > 2.25) { if (q && (this.x - q.x) ** 2 + (this.z - q.z) ** 2 > 900) T.length = 0; const o = T.length > 60 ? T.pop() : { x: 0, y: 0, z: 0 }; o.x = this.x; o.y = this.y; o.z = this.z; T.unshift(o); } }
    if (this.invulnT > 0) this.invulnT -= dt;
    if (this.dead) {
      this.deadT += dt; this.vx = this.vz = 0; this._clearMoves();
      if (this.y > groundHeight(this.x, this.z, this.y)) this.y = Math.max(groundHeight(this.x, this.z, this.y), this.y - 6 * dt);
      this._sync();
      if (this.deadT > 4.4) { const k = this.state; if (G.hud) G.hud.fade(1, 0.5, () => { this.respawn(k === 'busted' ? 'busted' : 'dead'); G.hud.fade(0, 0.9); }); this.deadT = -99; }
      return;
    }
    // passive regeneration to a floor, out of combat
    if (this.health < 40 && G.time - this.lastDamageT > 7) this.health = Math.min(40, this.health + dt * 2.5);

    if (this.riding) { this._clearMoves(); return; } // in the back of a cab (game/taxi.js places the player and the camera)
    if (this.state === 'vehicle') { this._clearMoves(); this.stamina = Math.min(1, this.stamina + dt * 0.3); this._updateVehicle(dt); return; }
    if (this.state === 'foot' && ch.physBusy) this.state = 'ragdoll'; // knocked off balance (charphys.js)
    if (this.state === 'ragdoll' && ch._rag && (ch.physBusy || ch.ragdoll)) { // the character physics carries the body until it is back up
      this._clearMoves(); this.ragT -= dt;
      const r = ch.ragdollPos(); this.x = r.x; this.z = r.z; this.y = r.y; if (ch.gettingUp || r.mode === 'stagger') this.yaw = r.yaw;
      if (r.landV > 6 && !this._fellHurt && this.fallStart - r.y > 3.5) { this._fellHurt = true; const v = Math.sqrt(2 * 17 * (this.fallStart - r.y)); if (v > 11) this.damage((v - 10) * 6, null, 'fall'); }
      this.vx = this.vz = this.vy = 0; this.gs = 0; this.onGround = true; this.aiming = false;
      return;
    }
    if (this.state === 'ragdoll' && ch._rag && ch._rag.mode === 'out') { this.state = 'foot'; this.invulnT = 0.5; this.gs = 0; this._fellHurt = false; this.fallStart = this.y; this.yaw = ch.yaw; }
    if (this.state === 'ragdoll') {
      this._clearMoves();
      this.ragT -= dt; this.vy -= 18 * dt; this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt;
      const gh = Math.max(groundHeight(this.x, this.z, this.y), waterAt(this.x, this.z) - 1.3);
      if (this.y <= gh) { if (this.vy < -4 && G.cam) G.cam.punch(0, -0.12, 0); this.y = gh; this.vy = 0; this.vx *= Math.exp(-6 * dt); this.vz *= Math.exp(-6 * dt); if (ch.anim === 'ragdoll') { ch.anim = 'dead'; ch.deathDir = 1; } }
      _p.x = this.x; _p.z = this.z; G.col.resolveCircle(_p, this.radius, this.y + 0.3, this.y + 1.2); this.x = _p.x; this.z = _p.z;
      if (ch.ragdoll) { const r = ch.ragdollPos(); this.x = r.x; this.z = r.z; this.y = gh; }
      if (this.ragT <= 0 && this.y <= gh + 0.01) { this.state = 'foot'; ch.anim = 'stagger'; ch.actionT = 0; this.invulnT = 0.6; this.gs = 0; if (ch.ragdoll) ch.stopRagdoll(0.45); }
      this._sync(); return;
    }
    if (this.state === 'entering') {
      this._clearMoves();
      const v = this.enterV; this.enterT += dt;
      if (!v || v.removed || v.exploded) { this.state = 'foot'; return; }
      v.doorPos(this.enterSide, _d);
      const dx = _d.x - this.x, dz = _d.z - this.z, d = Math.hypot(dx, dz);
      if (d < 0.55 || this.enterT > 1.5) { if (d < 3.5) this.enterVehicle(v); else this.state = 'foot'; return; }
      const sp = 5.2; this.x += dx / d * sp * dt; this.z += dz / d * sp * dt; this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 14, dt);
      this.y = groundHeight(this.x, this.z, this.y); ch.anim = 'run'; ch.speed = sp;
      if (inp.move(_mv) && (Math.abs(_mv.x) + Math.abs(_mv.y) > 0.5) && this.enterT > 0.3) this.state = 'foot';
      this._sync(); return;
    }

    // ---- on foot
    const locked = this.controlLocked;
    inp.move(_mv); if (locked) { _mv.x = 0; _mv.y = 0; }
    this.stickX = _mv.x; this.stickY = _mv.y;
    const cyaw = G.cam ? G.cam.yaw : this.yaw;
    const fx = Math.sin(cyaw), fz = Math.cos(cyaw), rx = -fz, rz = fx;
    let wx = fx * _mv.y + rx * _mv.x, wz = fz * _mv.y + rz * _mv.x;
    if (locked && this.autoMove) { wx = this.autoMove.x; wz = this.autoMove.z; } // cutscene blocking: walk to a mark
    const mag = Math.min(1, Math.hypot(wx, wz)); this.moveMag = mag;
    const gh0 = groundHeight(this.x, this.z, this.y);
    const wy0 = waterAt(this.x, this.z), deep = gh0 < wy0 - 1.05, wade = gh0 < wy0 - 0.15;
    const combat = G.combat, wdef = combat ? combat.current() : null;
    const ranged = wdef && wdef.ranged, meleeBusy = combat && combat.meleeT > 0;
    // ---- vaulting: a scripted hop over a low obstacle
    if (this.vault) { this._updateVault(dt); return; }
    // ---- cover
    if (!locked && !deep && !this.interior && inp.hit('cover')) { if (this.cover) this.leaveCover(); else this._tryCover(wx, wz, mag); }
    if (this.cover && (locked || deep || this.interior)) this.leaveCover();
    const inCover = !!this.cover;
    const aimHeld = inp.down('aim') || (G.isTouch && inp.aimToggle);
    this.aiming = !locked && !deep && ranged && !this.rolling && (aimHeld || (!inCover && G.time - this.lastShotT < 0.9)) && !this.interiorNoWeapons;
    // ---- stamina
    const wantSprint = !this.aiming && !inCover && !this.rolling && mag > 0.5 && !deep && (inp.down('sprint') || (G.isTouch && mag > 0.93 && inp.lastDevice === 'touch'));
    if (wantSprint && !this.exhausted && this.onGround) { this.stamina -= dt * (this.interior ? 0.04 : 0.095); this.sprintIdle = 0; if (this.stamina <= 0) { this.stamina = 0; this.exhausted = true; if (G.audio) G.audio.play('grunt', 0.25, 1.2); } }
    else { this.sprintIdle += dt; if (this.sprintIdle > 0.6) this.stamina = Math.min(1, this.stamina + dt * (this.exhausted ? 0.16 : 0.24)); }
    if (this.exhausted && this.stamina > 0.35) this.exhausted = false;
    this.sprinting = wantSprint && !this.exhausted;
    // ---- dodge roll: jump while aiming, or the roll key
    if (!locked && this.onGround && !deep && !this.rolling && !inCover && this.rollCd <= 0 && (inp.hit('dodge') || (this.aiming && inp.hit('jump') && mag > 0.2))) {
      const l = mag > 0.2 ? mag : 1; this.rollDx = mag > 0.2 ? wx / l : Math.sin(this.yaw); this.rollDz = mag > 0.2 ? wz / l : Math.cos(this.yaw);
      this.rolling = true; this.rollT = 0; this.rollCd = 0.75; this.yaw = Math.atan2(this.rollDx, this.rollDz); this.aiming = false;
      if (G.audio) { G.audio.play('whoosh', 0.3); G.audio.play('thud', 0.18); }
    }
    if (this.rollCd > 0) this.rollCd -= dt;
    if (inCover) { this._updateCover(dt, wx, wz, mag, cyaw, aimHeld); return; }

    // ---- speed and heading: momentum, turning arcs, a skid when you reverse at a run
    let top = this.aiming ? 2.6 : this.sprinting ? 7.3 : mag > 0.55 ? 4.6 : 1.9;
    if (this.interior) top = Math.min(top, 4.4);
    if (this.loadMul) top *= this.loadMul; // carried loot (shops.js)
    if (deep) top = 2.3; else if (wade) top *= 0.6;
    if (meleeBusy) top *= 0.25;
    if (this.landT > 0) { this.landT -= dt; top *= 0.45; }
    const want = mag > 0.05 ? top * Math.min(1, mag * 1.4) : 0;
    const curSp = this.gs;
    if (this.rolling) {
      this.rollT += dt; const k = this.rollT / 0.6;
      const rs = 7.2 * (1 - k * 0.55);
      this.vx = this.rollDx * rs; this.vz = this.rollDz * rs; this.gs = rs * 0.7;
      if (k >= 1) { this.rolling = false; this.gs = Math.min(this.gs, want); }
    } else if (!this.onGround) {
      // air: keep momentum, a little steering
      if (mag > 0.05) { this.vx += (wx / mag * want - this.vx) * Math.min(1, dt * 1.6); this.vz += (wz / mag * want - this.vz) * Math.min(1, dt * 1.6); }
    } else if (this.aiming) {
      // strafing: the body faces the crosshair, feet go where the stick says
      const tvx = mag > 0.05 ? wx / mag * want : 0, tvz = mag > 0.05 ? wz / mag * want : 0;
      this.vx = damp(this.vx, tvx, 12, dt); this.vz = damp(this.vz, tvz, 12, dt); this.gs = Math.hypot(this.vx, this.vz);
    } else if (this.lungeT > 0) { // melee lunge: close the gap to the target
      this.lungeT -= dt; this.gs = this.lungeV; this.vx = Math.sin(this.yaw) * this.gs; this.vz = Math.cos(this.yaw) * this.gs;
    } else {
      let gsT = want;
      if (mag > 0.05 && !meleeBusy) {
        const wantYaw = Math.atan2(wx, wz), diff = wrapAngle(wantYaw - this.yaw), ad = Math.abs(diff);
        if (ad > 2.4 && curSp > 4.2 && this.skidT <= 0) { this.skidT = 0.26; if (G.audio && curSp > 6) G.audio.step(surfaceAt(this.x, this.z), 0.45, wade); }
        let rate = curSp < 1.2 ? 16 : curSp < 3 ? 12 : curSp < 5 ? 8.5 : 5.6;
        if (this.skidT > 0) { this.skidT -= dt; rate = this.skidT < 0.12 ? 18 : 2; gsT = 0.6; }
        const before = this.yaw, step = clamp(diff, -rate * dt, rate * dt);
        this.yaw = wrapAngle(this.yaw + step);
        const yr = (this.yaw - before) / Math.max(dt, 1e-3);
        ch.lean = damp(ch.lean, clamp(yr * curSp * 0.035, -1, 1), 10, dt);
        gsT *= 0.3 + 0.7 * Math.max(0, Math.cos(Math.min(ad, Math.PI)));
      } else ch.lean = damp(ch.lean, 0, 8, dt);
      const acc = gsT > curSp ? (this.sprinting && curSp > 4 ? 6.5 : 13) : this.skidT > 0 ? 26 : (gsT < 0.1 ? 15 : 10);
      this.gs = curSp + clamp(gsT - curSp, -acc * dt, acc * dt);
      this.vx = Math.sin(this.yaw) * this.gs; this.vz = Math.cos(this.yaw) * this.gs;
    }
    // facing
    if (this.aiming) { this.yaw = dampAngle(this.yaw, cyaw, 20, dt); ch.lean = damp(ch.lean, 0, 10, dt); }
    // ---- jump, or vault when something low is in the way
    if (!locked && this.onGround && !deep && inp.hit('jump') && !this.interior && !this.rolling && !this.aiming) {
      if (!this._tryVault(mag > 0.2 ? wx / mag : Math.sin(this.yaw), mag > 0.2 ? wz / mag : Math.cos(this.yaw))) { this.vy = 5.4; this.onGround = false; if (G.audio) G.audio.play('jump', 0.3); }
      else { this._sync(); return; }
    }
    // ---- integrate with step-up check
    const ox = this.x, oz = this.z;
    const nx = this.x + this.vx * dt, nz = this.z + this.vz * dt;
    const ghn = groundHeight(nx, nz, this.y);
    if (ghn - this.y > 0.62 && this.onGround) { // too tall to step up: slide along axes
      if (groundHeight(nx, this.z, this.y) - this.y <= 0.62) this.x = nx; else if (groundHeight(this.x, nz, this.y) - this.y <= 0.62) this.z = nz; else { this.vx = 0; this.vz = 0; this.gs = 0; }
    } else { this.x = nx; this.z = nz; }
    _p.x = this.x; _p.z = this.z;
    G.col.resolveCircle(_p, this.radius, this.y + 0.4, this.y + 1.7);
    G.props.resolveCircle(_p, this.radius * 0.8);
    const hv = G.vehicles.collideCircle(_p, this.radius, this.y);
    if (hv && G.vehicles.hitSpeed > 3.2 && this.invulnT <= 0 && ch.carHit) { // charphys.js: a stumble at a bump, legs swept onto the bonnet above that
      const s = G.vehicles.hitSpeed; this.x = _p.x; this.z = _p.z; if (G.phys && s > 4.2) G.phys.pedHit(this, hv, s, G.vehicles.hitNx, G.vehicles.hitNz); const res = ch.carHit(hv, s, G.vehicles.hitNx, G.vehicles.hitNz);
      if (res) { this._clearMoves(); this.state = 'ragdoll'; this.ragT = 0.4; this.aiming = false; this.invulnT = 0.3; if (s > 4.2) this.damage((s - 3) * 4.2, hv.driver, 'car'); this._sync(); return; }
    }
    if (hv && G.vehicles.hitSpeed > 4.2 && this.invulnT <= 0) {
      const s = G.vehicles.hitSpeed; this.x = _p.x; this.z = _p.z;
      const hit = G.phys ? G.phys.pedHit(this, hv, s, G.vehicles.hitNx, G.vehicles.hitNz) : null; // the car feels it; the ragdoll gets the impulse
      this.knockDown(hit ? hit.vx : hv.vx * 0.8 + G.vehicles.hitNx * 2, hit ? hit.vz : hv.vz * 0.8 + G.vehicles.hitNz * 2, (s - 3) * 4.2, hv.driver);
      if (hit) { this.vy = hit.vy; if (this.ch && this.ch.startRagdoll) this.ch.startRagdoll(hit.opts); }
      return;
    }
    if (G.peds) G.peds.pushApart(_p, this.radius, this);
    if (this.interior || _p.x > 3000) { this.x = _p.x; this.z = _p.z; } else { this.x = clamp(_p.x, BOUNDS.x0 + 2, BOUNDS.x1 - 2); this.z = clamp(_p.z, -44, BOUNDS.z1 - 2); }
    // blocked by a wall: lose the momentum we couldn't use
    if (dt > 0 && this.onGround && !this.aiming && !this.rolling) { const real = Math.hypot(this.x - ox, this.z - oz) / dt; if (real < this.gs * 0.5) this.gs = Math.max(real, this.gs * 0.85); }
    // vertical
    const gh = groundHeight(this.x, this.z, this.y);
    const isDeep = gh < waterAt(this.x, this.z) - 1.05;
    if (isDeep) {
      const surf = WATER_Y - 0.2;
      if (this.y > surf + 0.05 && !this.onGround) { this.vy -= 17 * dt; this.y += this.vy * dt; if (this.y <= surf) { this.y = surf; if (this.vy < -3 && G.particles) { G.particles.burst('splash', this.x, WATER_Y, this.z, 14, 5); if (G.audio) G.audio.playAt('splash', this.x, 0, this.z, 0.7); } this.vy = 0; } }
      else { this.y = damp(this.y, surf, 6, dt); this.vy = 0; }
      this.onGround = false; this.swimT += dt; this.state = 'swim'; this.rolling = false;
      if (this.swimT > 45) this.damage(dt * 12, null, 'drown');
      if (this.x < BOUNDS.x0 + 30 || this.z > BOUNDS.z1 - 30 || this.x > BOUNDS.x1 - 30) this.damage(dt * 25, null, 'drown');
    } else {
      if (this.state === 'swim') { this.state = 'foot'; this.swimT = 0; }
      if (this.onGround) {
        if (gh < this.y - 0.5) { this.onGround = false; this.fallStart = this.y; }
        else this.y = gh > this.y ? damp(this.y, gh, 22, dt) : Math.max(gh, this.y - 6 * dt);
        if (Math.abs(this.y - gh) < 0.01) this.y = gh;
      } else {
        this.vy -= 17 * dt; this.y += this.vy * dt;
        if (this.vy < -10 && this.fallStart - this.y > 3 && this.y - gh > 1.2 && !this.interior && !this.dead && ch.startRagdoll({ kind: 'fall', ix: this.vx, iy: this.vy * 0.8, iz: this.vz, dead: false })) { this._clearMoves(); this.state = 'ragdoll'; this.ragT = 0.4; ch.anim = 'ragdoll'; this._fellHurt = false; this._sync(); return; }
        if (this.y <= gh) { this._land(gh); }
      }
    }
    if (this.onGround) this.fallStart = this.y;
    // ---- animation state
    const sp = Math.hypot(this.vx, this.vz);
    if (this.rolling) { ch.anim = 'crouch'; ch.actionT = this.rollT; }
    else if (!meleeBusy && ch.anim !== 'stagger' || (ch.anim === 'stagger' && ch.actionT > 0.45)) {
      if (this.state === 'swim') ch.anim = sp > 0.5 ? 'swim' : 'tread';
      else if (!this.onGround && Math.abs(this.vy) > 1.5) ch.anim = 'jump';
      else if (this.aiming) ch.anim = sp > 0.6 ? 'strafe' : 'aim';
      else if (sp > 5.6) ch.anim = 'sprint'; else if (sp > 2.6) ch.anim = 'run'; else if (sp > 0.35) ch.anim = 'walk';
      else ch.anim = this.idleAnim || 'idle';
    }
    ch.speed = sp; ch.aimPitch = this.aiming && G.cam ? clamp(-G.cam.pitch + 0.08, -0.9, 0.9) : 0;
    // footsteps
    if (this.onGround && sp > 1 && G.audio && !this.rolling) { this.stepT -= dt * (sp > 5.6 ? 1.5 : sp > 2.6 ? 1.2 : 0.75); if (this.stepT <= 0) { this.stepT = 0.36; G.audio.step(surfaceAt(this.x, this.z), sp > 5 ? 0.5 : 0.3, wade); } }
    this.statDist += sp * dt;
    this._sync();
    // vehicle entry
    if (!locked && inp.hit('action') && !this.interact && !this.interior) { const v = this.findVehicle(); if (v && !(G.taxi && G.taxi.claimsEnter(v))) this.startEnter(v); } // a cab with a cabbie: hold to ride (game/taxi.js)
  }
  _land(gh) {
    const vy = this.vy;
    this.y = gh; this.onGround = true; this.vy = 0;
    if (vy < -11) this.damage((-vy - 10) * 6, null, 'fall');
    if (vy < -6.5) { this.landT = clamp((-vy - 6) * 0.06, 0.08, 0.4); this.gs *= 0.5; if (vy < -9.5 && !this.dead) { this.ch.anim = 'stagger'; this.ch.actionT = 0.1; } }
    if (G.cam && vy < -4) G.cam.punch(0, clamp(vy * 0.022, -0.32, -0.05), 0);
    if (G.audio) G.audio.play('land', clamp(-vy / 14, 0.25, 0.8));
  }
  _clearMoves() { if (this.cover) this.leaveCover(true); this.rolling = false; this.vault = null; this.skidT = 0; }

  // ---------------------------------------------------------------- vault
  // height of whatever solid stands at (x,z) around waist level (0 = nothing). Boxes, car bodies and cover props.
  _solidH(x, z) {
    let h = 0; const y = this.y;
    const L = G.col.query(x - 0.06, z - 0.06, x + 0.06, z + 0.06);
    for (let i = 0; i < L.length; i++) { const b = L[i]; if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue; if (b.y1 < y + 0.25 || b.y0 > y + 0.9) continue; h = Math.max(h, b.y1); }
    const VL = G.vehicles.list;
    for (let i = 0; i < VL.length; i++) { const v = VL[i]; if (Math.abs(v.x - x) > v.hl + 0.5 || Math.abs(v.z - z) > v.hl + 0.5 || Math.abs(v.y - y) > 1.4) continue; closestOnObb(x, z, v.x, v.z, v.hw, v.hl, v.yaw, _cp); if (_cp.inside) h = Math.max(h, v.y + Math.min(v.s.H, 1.6) * (v.s.kind === 'box' ? 1 : 0.86)); }
    const PL = G.props.near(x, z, 1.5, _pl);
    for (let i = 0; i < PL.length; i++) { const q = PL[i], ch = PROP_COVER_H[q.type]; if (!ch) continue; const r = q.def.r * q.scale; if ((q.x - x) ** 2 + (q.z - z) ** 2 < r * r) h = Math.max(h, q.y + ch); }
    return h > y + 0.25 ? h : 0;
  }
  _tryVault(dx, dz) {
    let top = 0, enter = -1;
    for (let d = 0.3; d <= 1.25; d += 0.15) { const h = this._solidH(this.x + dx * d, this.z + dz * d); if (h > 0) { top = h; enter = d; break; } }
    if (enter < 0) return false;
    const rise = top - this.y; if (rise < 0.35 || rise > 1.55) return false;
    for (let d = enter + 0.15; d <= enter + 3.0; d += 0.15) {
      const h = this._solidH(this.x + dx * d, this.z + dz * d); if (h > 0) { if (h - this.y > 1.6) return false; top = Math.max(top, h); continue; }
      const ex = this.x + dx * (d + 0.4), ez = this.z + dz * (d + 0.4);
      if (this._solidH(ex, ez) > 0) continue;
      const gh = groundHeight(ex, ez);
      if (gh > top - 0.2 || this.y - gh > 3.2 || gh < WATER_Y - 1.0) return false;
      if (G.col.pointBlocked(ex, ez, 0.3, gh + 0.3, gh + 1.7)) return false;
      const len = Math.hypot(ex - this.x, ez - this.z);
      this.vault = { x0: this.x, z0: this.z, y0: this.y, x1: ex, z1: ez, y1: gh, top: top + 0.12, t: 0, T: clamp(0.34 + len * 0.07, 0.4, 0.62), sp: Math.max(this.gs, 3.6) };
      this.yaw = Math.atan2(dx, dz); this.aiming = false;
      if (G.audio) { G.audio.play('jump', 0.35); G.audio.play('whoosh', 0.25); }
      return true;
    }
    return false;
  }
  _updateVault(dt) {
    const V = this.vault, ch = this.ch; V.t += dt; const k = clamp(V.t / V.T, 0, 1), e = k * k * (3 - 2 * k);
    const nx = V.x0 + (V.x1 - V.x0) * e, nz = V.z0 + (V.z1 - V.z0) * e;
    this.vx = (nx - this.x) / Math.max(dt, 1e-3); this.vz = (nz - this.z) / Math.max(dt, 1e-3);
    this.x = nx; this.z = nz;
    // a hop: up to the top in the first 40%, then down to the far side
    const up = V.top - 0.35;
    this.y = k < 0.4 ? V.y0 + (up - V.y0) * Math.sin(k / 0.4 * Math.PI / 2) : up + (V.y1 - up) * ((k - 0.4) / 0.6) ** 1.6;
    ch.anim = 'jump'; ch.speed = 4; this.onGround = false;
    if (k >= 1) {
      this.vault = null; this.y = V.y1; this.onGround = true; this.vy = 0; this.gs = V.sp * 0.85;
      this.vx = Math.sin(this.yaw) * this.gs; this.vz = Math.cos(this.yaw) * this.gs;
      if (G.cam) G.cam.punch(0, -0.08, 0); if (G.audio) G.audio.play('land', 0.4);
    }
    this._sync();
  }

  // ---------------------------------------------------------------- cover
  // the best surface to put your back to near (x,z): walls, car bodies and solid street furniture.
  _scanCover(x, z, px, pz, maxD, ref, minAl = -0.2) {
    let best = null, bs = Infinity; const y = this.y, C = _cov;
    const L = G.col.query(x - maxD, z - maxD, x + maxD, z + maxD);
    for (let i = 0; i < L.length; i++) {
      const b = L[i]; if (b.y1 < y + 0.85 || b.y0 > y + 0.5) continue;
      const cx = clamp(x, b.x0, b.x1), cz = clamp(z, b.z0, b.z1), dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
      if (d > maxD || d < 0.02) continue;
      const nx = dx / d, nz = dz / d, al = -(nx * px + nz * pz), s = d + (1 - al) * 1.4 + (ref && b !== ref ? 0.15 : 0);
      if (al < minAl || s >= bs) continue;
      bs = s; best = C.box; C.box.ref = b; C.box.nx = nx; C.box.nz = nz; C.box.cx = cx; C.box.cz = cz; C.box.h = Math.min(b.y1 - y, 3); C.box.kind = 'box';
    }
    const VL = G.vehicles.list;
    for (let i = 0; i < VL.length; i++) {
      const v = VL[i]; if (v.isPlayer || Math.abs(v.y - y) > 1.2) continue;
      if (Math.abs(v.x - x) > v.hl + maxD || Math.abs(v.z - z) > v.hl + maxD) continue;
      const d2 = closestOnObb(x, z, v.x, v.z, v.hw, v.hl, v.yaw, _cp); if (_cp.inside) continue;
      const d = Math.sqrt(d2); if (d > maxD || d < 0.02) continue;
      const nx = (x - _cp.x) / d, nz = (z - _cp.z) / d, al = -(nx * px + nz * pz), s = d + (1 - al) * 1.4 + (ref && v !== ref ? 0.15 : 0) - 0.1;
      if (al < minAl || s >= bs) continue;
      bs = s; best = C.veh; C.veh.ref = v; C.veh.nx = nx; C.veh.nz = nz; C.veh.cx = _cp.x; C.veh.cz = _cp.z; C.veh.h = v.s.H; C.veh.kind = 'veh';
    }
    const PL = G.props.near(x, z, maxD + 1, _pl);
    for (let i = 0; i < PL.length; i++) {
      const q = PL[i], ph = PROP_COVER_H[q.type]; if (!ph || !q.alive) continue; const r = q.def.r * q.scale; if (r < 0.3) continue;
      const dx = x - q.x, dz = z - q.z, dd = Math.hypot(dx, dz), d = dd - r; if (d > maxD || dd < 0.01) continue;
      const nx = dx / dd, nz = dz / dd, al = -(nx * px + nz * pz), s = d + (1 - al) * 1.4 + (ref && q !== ref ? 0.15 : 0);
      if (al < minAl || s >= bs) continue;
      bs = s; best = C.prop; C.prop.ref = q; C.prop.nx = nx; C.prop.nz = nz; C.prop.cx = q.x + nx * r; C.prop.cz = q.z + nz * r; C.prop.h = ph; C.prop.kind = 'prop';
    }
    return best;
  }
  _tryCover(wx, wz, mag) {
    let px, pz; if (mag > 0.2) { px = wx / mag; pz = wz / mag; } else { const cy = G.cam ? G.cam.yaw : this.yaw; px = Math.sin(cy); pz = Math.cos(cy); }
    const c = this._scanCover(this.x, this.z, px, pz, 2.2, null, -1.01);
    if (!c || c.h < 0.8) return false;
    const cyaw = G.cam ? G.cam.yaw : this.yaw, crx = -Math.cos(cyaw), crz = Math.sin(cyaw);
    const tx = -c.nz, tz = c.nx; // tangent along the surface
    this.cover = { kind: c.kind, ref: c.ref, nx: c.nx, nz: c.nz, h: c.h, low: c.h < 1.55, side: (tx * crx + tz * crz) * (G.cam ? G.cam.shoulder : 1) >= 0 ? 1 : -1, edge: 0, snapT: 0, sx: c.cx + c.nx * (this.radius + 0.1), sz: c.cz + c.nz * (this.radius + 0.1), pushT: 0, out: 0, blindT: 0 };
    this.cover.side = G.cam ? G.cam.shoulder : 1; this.cover.px = this.x; this.cover.pz = this.z;
    this.rolling = false; this.gs = 0; this.crouched = true;
    if (G.audio) { G.audio.play('thud', 0.22); G.audio.step(surfaceAt(this.x, this.z), 0.4, false); }
    if (G.hud && G.hud.coverHint) G.hud.coverHint(true);
    return true;
  }
  leaveCover(silent = false) { if (!this.cover) return; this.cover = null; this.crouched = false; this.peekT = 0; if (G.hud && G.hud.coverHint) G.hud.coverHint(false); void silent; }
  // cover: slide along the surface, stop at the edges, pop up over low cover or step out at an edge to aim, blind-fire otherwise
  _updateCover(dt, wx, wz, mag, cyaw, aimHeld) {
    const C = this.cover, ch = this.ch, inp = G.input;
    const crx = -Math.cos(cyaw), crz = Math.sin(cyaw);
    // re-find the surface (cars move; walls are made of several boxes)
    if (C.px === undefined) { C.px = this.x; C.pz = this.z; }
    const c = this._scanCover(C.px, C.pz, -C.nx, -C.nz, C.snapT < 0.6 ? 2.4 : 1.1, C.ref);
    if (!c) { this.leaveCover(); return; }
    C.kind = c.kind; C.ref = c.ref; C.h = c.h; C.low = c.h < 1.55;
    C.nx = damp(C.nx, c.nx, 14, dt); C.nz = damp(C.nz, c.nz, 14, dt); { const l = Math.hypot(C.nx, C.nz) || 1; C.nx /= l; C.nz /= l; }
    const tx = -C.nz, tz = C.nx;
    // moving along the wall
    const along = mag > 0.15 ? (wx * tx + wz * tz) : 0, away = mag > 0.15 ? (wx * C.nx + wz * C.nz) : 0;
    if (away > 0.75 && Math.abs(along) < 0.45) { C.pushT += dt; if (C.pushT > 0.22) { this.leaveCover(); return; } } else C.pushT = 0;
    if (inp.down('sprint') && mag > 0.6 && away > 0.2) { this.leaveCover(); return; }
    let vAlong = 0; C.edge = 0;
    const dir = along > 0.2 ? 1 : along < -0.2 ? -1 : 0;
    if (dir) {
      // the camera-relative side follows the way we move: peek that way
      C.side = (tx * crx + tz * crz) * dir >= 0 ? 1 : -1;
      const ax = C.px + tx * dir * 0.42 - C.nx * (this.radius + 0.25), az = C.pz + tz * dir * 0.42 - C.nz * (this.radius + 0.25);
      if (this._solidH(ax, az) > 0 || c.kind === 'veh' && this._onVeh(ax, az, c.ref)) vAlong = dir * 2.1 * Math.min(1, Math.abs(along) * 1.3);
      else C.edge = dir;
    } else {
      // standing still: are we at an edge on the peek side?
      const sd = (tx * crx + tz * crz) >= 0 ? C.side : -C.side;
      const ax = C.px + tx * sd * 0.42 - C.nx * (this.radius + 0.25), az = C.pz + tz * sd * 0.42 - C.nz * (this.radius + 0.25);
      if (!(this._solidH(ax, az) > 0 || c.kind === 'veh' && this._onVeh(ax, az, c.ref))) C.edge = sd;
    }
    // target spot: hugging the surface
    const gap = this.radius + 0.1, hx = c.cx + C.nx * gap, hz = c.cz + C.nz * gap;
    C.snapT += dt;
    const pull = C.snapT < 0.3 ? 9 : 16;
    C.px = damp(C.px, hx, pull, dt) + tx * vAlong * dt; C.pz = damp(C.pz, hz, pull, dt) + tz * vAlong * dt;
    // aiming: pop up over low cover, or lean out past the edge of high cover
    const ranged = G.combat && G.combat.current().ranged && !this.interiorNoWeapons;
    const aim = aimHeld && ranged;
    const firingBlind = !aim && ranged && G.input.down('fire');
    C.blindT = firingBlind ? 0.5 : Math.max(0, C.blindT - dt);
    let exposed = false;
    if (aim) {
      if (C.low) exposed = true;
      else if (C.edge || C.out > 0.2) { exposed = true; if (C.edge) C.outDir = C.edge; C.out = damp(C.out, 0.62, 12, dt); }
    }
    if (!(aim && !C.low && (C.edge || C.out > 0.2))) C.out = damp(C.out, 0, 10, dt);
    const ex = tx * (C.outDir || 0) * C.out, ez = tz * (C.outDir || 0) * C.out;
    this.x = C.px + ex; this.z = C.pz + ez;
    _p.x = this.x; _p.z = this.z; G.col.resolveCircle(_p, this.radius, this.y + 0.4, this.y + 1.7); G.props.resolveCircle(_p, this.radius * 0.8); G.vehicles.collideCircle(_p, this.radius, this.y); this.x = _p.x; this.z = _p.z;
    C.px = this.x - ex; C.pz = this.z - ez;
    this.y = groundHeight(this.x, this.z, this.y); this.vx = tx * vAlong; this.vz = tz * vAlong; this.gs = 0;
    this.aiming = aim; this.exposed = exposed || C.blindT > 0.3 && C.low; this.crouched = !exposed; this.peekT = exposed ? 1 : 0;
    // facing: into the cover while hidden, at the crosshair while exposed
    const into = Math.atan2(-C.nx, -C.nz);
    this.yaw = dampAngle(this.yaw, exposed || firingBlind ? cyaw : into, 14, dt);
    ch.lean = 0;
    ch.anim = exposed ? 'aim' : firingBlind || C.blindT > 0 ? 'crouchAim' : 'crouch';
    ch.speed = Math.abs(vAlong); ch.aimPitch = (exposed || C.blindT > 0) && G.cam ? clamp(-G.cam.pitch + 0.08, -0.9, 0.9) : 0;
    if (vAlong && G.audio) { this.stepT -= dt * 0.8; if (this.stepT <= 0) { this.stepT = 0.36; G.audio.step(surfaceAt(this.x, this.z), 0.2, false); } }
    this.sprinting = false; this.onGround = true; this.vy = 0;
    this._sync();
    // a vehicle while in cover behind it: F still gets in
    if (!this.controlLocked && inp.hit('action') && !this.interact && !this.interior) { const v = this.findVehicle(); if (v && !(G.taxi && G.taxi.claimsEnter(v))) { this.leaveCover(); this.startEnter(v); } } // a cab with a driver: hold to ride (game/taxi.js)
  }
  _onVeh(x, z, v) { if (!v || v.removed) return false; closestOnObb(x, z, v.x, v.z, v.hw, v.hl, v.yaw, _cp); return _cp.inside; }
  // is the cover between us and a shooter at (sx,sz)?
  coverShields(sx, sz) {
    const C = this.cover; if (!C || this.exposed) return false;
    const dx = sx - this.x, dz = sz - this.z, d = Math.hypot(dx, dz) || 1;
    return -(dx * C.nx + dz * C.nz) / d > 0.25;
  }

  // ---------------------------------------------------------------- pose overlays (roll, vault, cover lean)
  _poseHook(t, p, snap) {
    if (this.rolling) {
      const k = clamp(this.rollT / 0.6, 0, 1), a = k * Math.PI * 2, hc = 0.5 * (this.ch.look.height || 1);
      t[0] = 0.42; t[3] = 1.05; t[6] = 0.5; t[13] = 1.95; t[16] = 1.95; t[15] = 2.3; t[18] = 2.3; t[7] = 1.4; t[10] = 1.4; t[9] = 1.9; t[12] = 1.9; t[8] = 0.25; t[11] = 0.25;
      t[1] = a; p[1] = a; t[19] = hc * (1 - Math.cos(a)) * 0.9; p[19] = t[19];
      this.ch.x -= Math.sin(this.yaw) * hc * Math.sin(a); this.ch.z -= Math.cos(this.yaw) * hc * Math.sin(a);
      return 34;
    }
    if (p[1] > 3 || p[1] < -3) { p[1] = 0; t[1] = 0; } // unwound a full turn: snap back to upright without spinning
    if (this.vault) { const k = clamp(this.vault.t / this.vault.T, 0, 1), s = Math.sin(k * Math.PI); t[3] = 0.35 + 0.4 * s; t[13] = 1.3 * s + 0.2; t[16] = 0.6 * s; t[15] = 1.6 * s; t[18] = 0.9 * s; t[7] = 0.6 + 0.5 * s; t[8] = 0.6; t[21] = 0.35 * s; return 26; }
    // heavy punch: more wind-up through the hips and shoulders
    if (this.ch.anim === 'punch' && G.combat && G.combat.meleeHeavy) { t[4] *= 1.7; t[20] *= 1.9; t[3] += 0.12; return 26; }
    return snap;
  }

  _updateVehicle(dt) {
    const v = this.vehicle, inp = G.input;
    if (!v || v.removed) { this.vehicle = null; this.state = 'foot'; this.ch.visible = true; return; }
    this.x = v.x; this.z = v.z; this.y = v.y; this.yaw = v.yaw;
    const locked = this.controlLocked;
    v.throttle = locked ? 0 : inp.throttleAxis(); v.steerIn = locked ? 0 : -inp.steerAxis(); v.handbrake = locked ? true : inp.down('handbrake');
    v.airPitch = locked ? 0 : inp.pad.my || 0; // in the air the left stick's forward / back pitches the car
    v.steerDigital = inp.steerIsDigital ? inp.steerIsDigital() : true; v.throttleDigital = inp.throttleIsDigital ? inp.throttleIsDigital() : true; // keys ramp, sticks don't (vehphys.js)
    v.wheelieIn = !locked && v.s.kind === 'bike' && inp.down('sprint'); // Shift: lean back for a wheelie
    v.lights = G.sky ? G.sky.lampsOn > 0.3 || G.sky.w.rain > 0.4 : false;
    if (!locked && inp.down('horn')) { if (v.hornT <= 0) { if (v.owner0 === 'police' || v.s.police || v.s.lightbar) { if (inp.hit('horn')) { v.siren = !v.siren; } } else if (G.audio) G.audio.horn(v); v.hornT = 0.25; if (G.peds) G.peds.onHorn(v); } }
    const c = this.ch;
    if (c.visible) { c.x = v.x - Math.sin(v.yaw) * 0.32; c.z = v.z - Math.cos(v.yaw) * 0.32; c.y = v.y + 0.28; c.yaw = v.yaw; c.anim = 'ride'; c.pose[2] = v.bodyRoll; }
    else { c.x = v.x; c.y = v.y; c.z = v.z; c.yaw = v.yaw; }
    this.statDist += v.speed * dt;
    if (v.exploded) { this.leaveVehicle(true); this.damage(999, v.lastHitBy, 'explosion'); return; }
    if (v.inWater && v.waterT > 1.2) { this.leaveVehicle(true); if (G.hud) G.hud.help('Vehicle lost to the bay.'); return; }
    if (v.burning > 0.5 && G.hud) G.hud.help('Engine fire — get out!', 1.2);
    if (!locked && inp.hit('action') && !this.interact) this.leaveVehicle();
  }
}
void rand;
