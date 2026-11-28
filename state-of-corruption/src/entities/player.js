// Vincent Cross — the player: on-foot locomotion, driving, vehicle entry/exit, health and respawn.
import { G } from '../g.js';
import { clamp, damp, dampAngle, wrapAngle, dist2, rand } from '../util.js';
import { Character } from './character.js';
import { groundHeight, WATER_Y, POI, surfaceAt, BOUNDS } from '../world/map.js';

const _mv = { x: 0, y: 0 }, _p = { x: 0, z: 0 }, _d = { x: 0, z: 0 };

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
  }
  get dead() { return this.state === 'dead' || this.state === 'busted'; }
  get inVehicle() { return this.state === 'vehicle'; }
  get speed() { return this.inVehicle ? this.vehicle.speed : Math.hypot(this.vx, this.vz); }
  headY() { return this.y + 1.6; }
  setOutfit(id) { const o = OUTFITS[id]; if (!o) return; this.outfit = id; const l = this.ch.look; l.shirt = o.shirt; l.jacket = o.jacket; l.pants = o.pants; l.shoes = o.shoes; l.hat = o.hat || 0; l.tie = !!o.tie; l.sleeves = o.sleeves !== false; l.shorts = !!o.shorts; Object.assign(l, OUTFIT_STYLE, o.style); }
  teleport(x, z, yaw = this.yaw, y = null) {
    if (this.vehicle) this.leaveVehicle(true);
    this.x = x; this.z = z; this.y = y ?? groundHeight(x, z); this.yaw = yaw; this.vx = this.vz = this.vy = 0; this.state = 'foot'; this.onGround = true;
    this.ch.visible = true; this.ch.stopRagdoll(0); this._sync(); if (G.cam) G.cam.snapBehind(yaw);
  }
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
    let best = null, bd = 4.2 * 4.2, side = 1;
    for (const v of G.vehicles.list) {
      if (v.exploded || v.inWater || v.locked) continue;
      const dx = v.x - this.x, dz = v.z - this.z; if (dx * dx + dz * dz > (v.hl + 4.5) ** 2) continue;
      if (Math.abs(v.y - this.y) > 2) continue;
      for (const s of [1, -1]) { v.doorPos(s, _d); const d = (_d.x - this.x) ** 2 + (_d.z - this.z) ** 2; if (d < bd) { bd = d; best = v; side = s; } }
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
    this.vehicle = v; this.state = 'vehicle'; v.isPlayer = true; v.driver = 'player'; v.wake(); v.engineOn = !v.dead; v.handbrake = false; v.parked = false;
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
  knockDown(vx, vz, dmg, from) {
    if (this.dead || this.inVehicle || this.invulnT > 0) return;
    this.state = 'ragdoll'; this.ragT = 1.0; this.ch.anim = 'ragdoll'; this.ch.actionT = 0; this.vx = vx; this.vz = vz; this.vy = 4; this.onGround = false; this.aiming = false;
    if (this.ch.startRagdoll({ ix: vx, iy: 4, iz: vz, px: this.x, py: this.y + 0.9, pz: this.z, kind: 'car' })) this.ragT = 2.2; // thrown, then back up
    this.damage(dmg, from, 'car');
  }

  // ---------------------------------------------------------------- update
  update(dt) {
    const inp = G.input, ch = this.ch;
    if (this.invulnT > 0) this.invulnT -= dt;
    if (this.dead) {
      this.deadT += dt; this.vx = this.vz = 0;
      if (this.y > groundHeight(this.x, this.z)) this.y = Math.max(groundHeight(this.x, this.z), this.y - 6 * dt);
      this._sync();
      if (this.deadT > 4.4) { const k = this.state; if (G.hud) G.hud.fade(1, 0.5, () => { this.respawn(k === 'busted' ? 'busted' : 'dead'); G.hud.fade(0, 0.9); }); this.deadT = -99; }
      return;
    }
    // passive regeneration to a floor, out of combat
    if (this.health < 40 && G.time - this.lastDamageT > 7) this.health = Math.min(40, this.health + dt * 2.5);

    if (this.state === 'vehicle') { this._updateVehicle(dt); return; }
    if (this.state === 'ragdoll') {
      this.ragT -= dt; this.vy -= 18 * dt; this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt;
      const gh = Math.max(groundHeight(this.x, this.z), WATER_Y - 1.3);
      if (this.y <= gh) { this.y = gh; this.vy = 0; this.vx *= Math.exp(-6 * dt); this.vz *= Math.exp(-6 * dt); if (ch.anim === 'ragdoll') { ch.anim = 'dead'; ch.deathDir = 1; } }
      _p.x = this.x; _p.z = this.z; G.col.resolveCircle(_p, this.radius, this.y + 0.3, this.y + 1.2); this.x = _p.x; this.z = _p.z;
      if (ch.ragdoll) { const r = ch.ragdollPos(); this.x = r.x; this.z = r.z; this.y = gh; }
      if (this.ragT <= 0 && this.y <= gh + 0.01) { this.state = 'foot'; ch.anim = 'stagger'; ch.actionT = 0; this.invulnT = 0.6; if (ch.ragdoll) ch.stopRagdoll(0.45); }
      this._sync(); return;
    }
    if (this.state === 'entering') {
      const v = this.enterV; this.enterT += dt;
      if (!v || v.removed || v.exploded) { this.state = 'foot'; return; }
      v.doorPos(this.enterSide, _d);
      const dx = _d.x - this.x, dz = _d.z - this.z, d = Math.hypot(dx, dz);
      if (d < 0.55 || this.enterT > 1.5) { if (d < 3.5) this.enterVehicle(v); else this.state = 'foot'; return; }
      const sp = 5.2; this.x += dx / d * sp * dt; this.z += dz / d * sp * dt; this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 14, dt);
      this.y = groundHeight(this.x, this.z); ch.anim = 'run'; ch.speed = sp;
      if (inp.move(_mv) && (Math.abs(_mv.x) + Math.abs(_mv.y) > 0.5) && this.enterT > 0.3) this.state = 'foot';
      this._sync(); return;
    }

    // ---- on foot
    const locked = this.controlLocked;
    inp.move(_mv); if (locked) { _mv.x = 0; _mv.y = 0; }
    const cyaw = G.cam ? G.cam.yaw : this.yaw;
    const fx = Math.sin(cyaw), fz = Math.cos(cyaw), rx = -fz, rz = fx;
    let wx = fx * _mv.y + rx * _mv.x, wz = fz * _mv.y + rz * _mv.x;
    if (locked && this.autoMove) { wx = this.autoMove.x; wz = this.autoMove.z; } // cutscene blocking: walk to a mark
    const mag = Math.min(1, Math.hypot(wx, wz)); this.moveMag = mag;
    const gh0 = groundHeight(this.x, this.z);
    const deep = gh0 < WATER_Y - 1.05, wade = gh0 < WATER_Y - 0.15;
    const combat = G.combat, wdef = combat ? combat.current() : null;
    const ranged = wdef && wdef.ranged;
    this.aiming = !locked && !deep && ranged && (inp.down('aim') || G.time - this.lastShotT < 0.9) && !this.interiorNoWeapons;
    this.sprinting = !this.aiming && inp.down('sprint') && mag > 0.5 && !deep;
    if (G.isTouch && mag > 0.93 && inp.lastDevice === 'touch') this.sprinting = !this.aiming && !deep;
    let speed = this.aiming ? 2.7 : this.sprinting ? 7.0 : mag > 0.55 ? 4.4 : 1.9;
    if (this.interior) speed = Math.min(speed, 4.4);
    if (this.loadMul) speed *= this.loadMul; // carried loot (shops.js)
    if (deep) speed = 2.3; else if (wade) speed *= 0.6;
    const tvx = mag > 0.05 ? wx / mag * speed * Math.min(1, mag * 1.4) : 0, tvz = mag > 0.05 ? wz / mag * speed * Math.min(1, mag * 1.4) : 0;
    const accel = this.onGround ? 11 : 2.5;
    this.vx = damp(this.vx, tvx, accel, dt); this.vz = damp(this.vz, tvz, accel, dt);
    // facing
    if (this.aiming) this.yaw = dampAngle(this.yaw, cyaw, 18, dt);
    else if (mag > 0.1 && !(combat && combat.meleeT > 0)) { const before = this.yaw; this.yaw = dampAngle(this.yaw, Math.atan2(wx, wz), 11, dt); ch.lean = clamp(wrapAngle(this.yaw - before) / Math.max(dt, 0.001) * 0.12, -1, 1); }
    else ch.lean = 0;
    // jump
    if (!locked && this.onGround && !deep && inp.hit('jump') && !this.interior) { this.vy = 5.6; this.onGround = false; if (G.audio) G.audio.play('jump', 0.3); }
    // integrate with step-up check
    const nx = this.x + this.vx * dt, nz = this.z + this.vz * dt;
    const ghn = groundHeight(nx, nz);
    if (ghn - this.y > 0.62 && this.onGround) { // too tall to step up: slide along axes
      if (groundHeight(nx, this.z) - this.y <= 0.62) this.x = nx; else if (groundHeight(this.x, nz) - this.y <= 0.62) this.z = nz; else { this.vx = 0; this.vz = 0; }
    } else { this.x = nx; this.z = nz; }
    _p.x = this.x; _p.z = this.z;
    G.col.resolveCircle(_p, this.radius, this.y + 0.4, this.y + 1.7);
    G.props.resolveCircle(_p, this.radius * 0.8);
    const hv = G.vehicles.collideCircle(_p, this.radius, this.y);
    if (hv && G.vehicles.hitSpeed > 4.2 && this.invulnT <= 0) { const s = G.vehicles.hitSpeed; this.x = _p.x; this.z = _p.z; this.knockDown(hv.vx * 0.8 + G.vehicles.hitNx * 2, hv.vz * 0.8 + G.vehicles.hitNz * 2, (s - 3) * 4.2, hv.driver); return; }
    if (G.peds) G.peds.pushApart(_p, this.radius, this);
    if (this.interior || _p.x > 3000) { this.x = _p.x; this.z = _p.z; } else { this.x = clamp(_p.x, BOUNDS.x0 + 2, BOUNDS.x1 - 2); this.z = clamp(_p.z, -44, BOUNDS.z1 - 2); }
    // vertical
    const gh = groundHeight(this.x, this.z);
    const isDeep = gh < WATER_Y - 1.05;
    if (isDeep) {
      const surf = WATER_Y - 0.2;
      if (this.y > surf + 0.05 && !this.onGround) { this.vy -= 17 * dt; this.y += this.vy * dt; if (this.y <= surf) { this.y = surf; if (this.vy < -3 && G.particles) { G.particles.burst('splash', this.x, WATER_Y, this.z, 14, 5); if (G.audio) G.audio.playAt('splash', this.x, 0, this.z, 0.7); } this.vy = 0; } }
      else { this.y = damp(this.y, surf, 6, dt); this.vy = 0; }
      this.onGround = false; this.swimT += dt; this.state = 'swim';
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
        if (this.y <= gh) { const fall = (this.fallStart || this.y) - gh; this.y = gh; this.onGround = true; if (this.vy < -11) this.damage((-this.vy - 10) * 6, null, 'fall'); this.vy = 0; void fall; if (G.audio) G.audio.play('land', 0.4); }
      }
    }
    if (this.onGround) this.fallStart = this.y;
    // animation state
    const sp = Math.hypot(this.vx, this.vz);
    if (!(combat && combat.meleeT > 0) && ch.anim !== 'stagger' || (ch.anim === 'stagger' && ch.actionT > 0.45)) {
      if (this.state === 'swim') ch.anim = sp > 0.5 ? 'swim' : 'tread';
      else if (!this.onGround && Math.abs(this.vy) > 1.5) ch.anim = 'jump';
      else if (this.aiming) ch.anim = sp > 0.6 ? 'strafe' : 'aim';
      else if (sp > 5.6) ch.anim = 'sprint'; else if (sp > 2.6) ch.anim = 'run'; else if (sp > 0.35) ch.anim = 'walk';
      else ch.anim = this.idleAnim || 'idle';
    }
    ch.speed = sp; ch.aimPitch = this.aiming && G.cam ? clamp(-G.cam.pitch + 0.08, -0.9, 0.9) : 0;
    // footsteps
    if (this.onGround && sp > 1 && G.audio) { this.stepT -= dt * (sp > 5.6 ? 1.5 : sp > 2.6 ? 1.2 : 0.75); if (this.stepT <= 0) { this.stepT = 0.36; G.audio.step(surfaceAt(this.x, this.z), sp > 5 ? 0.5 : 0.3, wade); } }
    this.statDist += sp * dt;
    this._sync();
    // vehicle entry
    if (!locked && inp.hit('action') && !this.interact && !this.interior) { const v = this.findVehicle(); if (v) this.startEnter(v); }
  }

  _updateVehicle(dt) {
    const v = this.vehicle, inp = G.input;
    if (!v || v.removed) { this.vehicle = null; this.state = 'foot'; this.ch.visible = true; return; }
    this.x = v.x; this.z = v.z; this.y = v.y; this.yaw = v.yaw;
    const locked = this.controlLocked;
    v.throttle = locked ? 0 : inp.throttleAxis(); v.steerIn = locked ? 0 : -inp.steerAxis(); v.handbrake = locked ? true : inp.down('handbrake');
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
