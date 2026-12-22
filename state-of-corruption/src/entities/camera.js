// Third-person camera. On foot: spring-follow pivot with a shoulder offset, auto-recentre behind movement, a smooth
// over-the-shoulder aim zoom, cover framing and a lens that never ends up inside a wall or a car (a fan of rays against
// the world and vehicles). In vehicles: chase / far / hood views (V cycles), speed-driven distance and FOV, look into
// the slide, drift lean, look-back, and spring impulses for landings and crashes. Cinematic overrides for cutscenes.
// Exposes dofFocus (metres) and speedBlur (0..1) for the post stack.
// Blends: blendIn(dur) eases the picture from wherever the camera is now into the next cinematic shot, blendOut(dur)
// eases a cinematic shot back into the follow camera. Both carry the start pose along with whatever the player is
// standing in or driving, so a blend at speed does not leave the camera behind. No fades, no hard cuts.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, damp, dampAngle, lerp, rand, wrapAngle } from '../util.js';
import { groundHeight, waterAt } from '../world/map.js';

const _look = { x: 0, y: 0 }, _v = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _yq = new THREE.Quaternion(), _Y = new THREE.Vector3(0, 1, 0);
// fan of parallel rays (right, up) so the near plane never pokes through a corner
const FAN = [[0, 0], [0.26, 0.16], [-0.26, 0.16], [0.26, -0.16], [-0.26, -0.16]];
const VIEWS = ['CHASE CAM', 'FAR CAM', 'HOOD CAM'];

// critically damped spring (SmoothDamp). st[k] holds the velocity.
function sd(cur, tgt, st, k, T, dt) {
  if (dt <= 0) return cur;
  const w = 2 / Math.max(1e-4, T), x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const ch = cur - tgt, tmp = (st[k] + w * ch) * dt;
  st[k] = (st[k] - w * tmp) * e;
  let out = tgt + (ch + tmp) * e;
  if ((tgt - cur > 0) === (out > tgt)) { out = tgt; st[k] = 0; }
  return out;
}
// layered sines: cheap smooth noise for shake and handheld drift
const nz = (t, s) => Math.sin(t * 1.0 + s) * 0.55 + Math.sin(t * 2.31 + s * 3.3) * 0.3 + Math.sin(t * 4.73 + s * 1.7) * 0.15;

export class Cam {
  constructor(camera) {
    this.cam = camera; this.yaw = Math.PI; this.pitch = 0.22; this.dist = 4.4; this.curDist = 4.4;
    this.target = new THREE.Vector3(); this.shakeAmt = 0; this.idleT = 9; this.fov = 62; this.mode = 'follow';
    this.cine = null; this.cineBlend = 0; this.aiming = false; this.zoom = 1; this._view = 0; this.first = true;
    this.fwd = new THREE.Vector3(0, 0, 1); this.kick = 0; this.orbitT = 0;
    this.key = new THREE.PointLight(0xffe8d0, 0, 11, 1.6); this.keyWant = 0; if (G.scene) G.scene.add(this.key);
    // feel state
    this.pv = { x: 0, y: 0, z: 0 }; this.pvV = { x: 0, y: 0, z: 0 };      // smoothed pivot and its spring velocity
    this.imp = { x: 0, y: 0, z: 0 }; this.impV = { x: 0, y: 0, z: 0 };   // impulse spring (landings, crashes, hits)
    this.aimK = 0; this.aimV = { k: 0 }; this.side = 0.42; this.sideV = { k: 0 }; this.shoulder = 1; this.shK = 1;
    this.distV = { k: 0 }; this.fovV = { k: 0 }; this.roll = 0; this.lookBackT = 0; this.lift = 0.35; this.liftV = { k: 0 };
    this.vYaw = Math.PI; this.vPitch = 0.22;                                // the view actually rendered (for aiming)
    this.recoilP = 0; this.recoilY = 0; this.shakeT = rand(0, 100);
    this.dofFocus = 10; this.speedBlur = 0; this.view = 'foot';           // read by the renderer
    this._lastLand = -1; this._pvx = 0; this._pvz = 0; this._pvy = 0; this._hidP = false; this._dofT = 0; this.hoodK = 0;
  }
  // V cycles chase / far / hood in vehicles. Older code toggles this field directly: writes are ignored, Cam handles the key.
  get vehView() { return this._view; }
  set vehView(v) { void v; }
  cycleView() { this._view = (this._view + 1) % 3; this.first = true; if (G.hud && G.hud.flashLabel) G.hud.flashLabel(VIEWS[this._view]); }
  shake(a) { if (G.settings.shake) this.shakeAmt = Math.min(1.2, Math.max(this.shakeAmt, a)); }
  // positional kick in world metres (e.g. landing compression: punch(0,-0.4,0))
  punch(x, y, z) { if (!G.settings.shake) { x *= 0.35; y *= 0.35; z *= 0.35; } this.impV.x += x * 9; this.impV.y += y * 9; this.impV.z += z * 9; }
  // weapon recoil: the view climbs and wanders, and most of it settles back
  recoil(p, y = 0) { this.recoilP += p; this.recoilY += y; this.kick += p * 0.6; }
  // unit forward of the view (for aiming)
  dir(out) { const cp = Math.cos(this.vPitch); return out.set(Math.sin(this.vYaw) * cp, -Math.sin(this.vPitch), Math.cos(this.vYaw) * cp); }
  // (put down with a wall at his back, he would be seen from inside his own head: swing round to where there is room)
  snapBehind(yaw) {
    const P = G.player; if (P && G.col && !P.inVehicle) {
      const free = (a) => { let r = 0.6; for (; r < 3.4; r += 0.4) if (G.col.pointBlocked(P.x - Math.sin(a) * r, P.z - Math.cos(a) * r, 0.2, P.y + 1.2, P.y + 2)) break; return r; };
      if (free(yaw) < 1.8) { let b = yaw, br = 1.8; for (const o of [0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI]) { const r = free(yaw + o); if (r > br + 0.3) { br = r; b = yaw + o; if (r > 3) break; } } yaw = b; }
    }
    this.yaw = yaw; this.pitch = 0.14; this.first = true; this.lookBackT = 0; }
  // cinematic override. sway = handheld amount (0 locks the camera off; 1 is a nervous operator).
  // key < 0 hands the key light to the cutscene light rig (missions.js); focus = metres to the subject for depth of field.
  setCine(pos, look, fov = 50, roll = 0, sway = 0, key = 0, focus = 0) { this.cine = this.cine || { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50, roll: 0, sway: 0, key: 0, focus: 0 }; this.cine.pos.copy(pos); this.cine.look.copy(look); this.cine.fov = fov; this.cine.roll = roll; this.cine.sway = sway; this.cine.key = key; this.cine.focus = focus; this.mode = 'cine'; }
  endCine() { this.mode = 'follow'; this.first = true; this.dofFocus = 0; if (this.cine) { this.cine.key = 0; this.cine.focus = 0; } }
  // ---- blends between the follow camera and cinematic shots
  // Start from the picture on screen now and ease into whatever the camera does next, over dur seconds.
  // The start pose rides with the player (or the car they are in), so it keeps up with a moving scene.
  _blend(dur, kind) {
    const cam = this.cam, P = G.player; if (!cam || !(dur > 0)) { this.bl = null; return; }
    const ref = P ? (P.vehicle && P.state === 'vehicle' ? P.vehicle : P) : null, ry = ref ? (ref.yaw || 0) : 0;
    _yq.setFromAxisAngle(_Y, -ry);
    const rel = ref ? new THREE.Vector3(cam.position.x - ref.x, cam.position.y - (ref.y || 0), cam.position.z - ref.z).applyQuaternion(_yq) : cam.position.clone();
    this.bl = { t: 0, dur, kind, ref, rel, q: _yq.clone().multiply(cam.quaternion), fov: cam.fov, focus: this.dofFocus || 8, abs: !ref };
  }
  blendIn(dur = 1) { this._blend(dur, 'in'); }
  blendOut(dur = 0.9) { this._blend(dur, 'out'); }
  get blending() { return !!this.bl; }
  _applyBlend(dt) {
    const b = this.bl; if (!b) return;
    const cam = this.cam; b.t += dt;
    const k0 = clamp(b.t / b.dur, 0, 1), k = k0 * k0 * k0 * (k0 * (k0 * 6 - 15) + 10); // smootherstep
    if (k0 >= 1 || (b.ref && b.ref.removed)) { this.bl = null; return; }
    // where the blend started, carried along with the player
    const r = b.ref;
    if (r) { _yq.setFromAxisAngle(_Y, r.yaw || 0); _t.copy(b.rel).applyQuaternion(_yq); _t.x += r.x; _t.y += r.y || 0; _t.z += r.z; _q.copy(_yq).multiply(b.q); }
    else { _t.copy(b.rel); _q.copy(b.q); }
    // a target that jumped across the city (a teleport under the blend) is not worth easing towards
    if (_t.distanceToSquared(cam.position) > 70 * 70) { this.bl = null; return; }
    _v.copy(cam.position); cam.position.lerpVectors(_t, _v, k);
    // a gentle lift through the middle of a long move keeps the lens off heads and car roofs
    const lift = Math.min(0.35, _t.distanceTo(_v) * 0.04); cam.position.y += Math.sin(k * Math.PI) * lift;
    _q2.copy(cam.quaternion); cam.quaternion.slerpQuaternions(_q, _q2, k);
    const fov = lerp(b.fov, cam.fov, k); if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    this.dofFocus = lerp(b.focus, this.dofFocus || b.focus, k);
  }

  update(dt) {
    if (!(dt >= 0 && dt < 1)) dt = 1 / 60;
    this._update(dt);
    // springs run on real time, so the blend keeps its pace in slow motion
    if (this.bl) this._applyBlend(clamp(dt / Math.max(0.05, G.timeScale ?? 1), 0, 0.1) * (this.blendRate ?? 1)); // blendRate: tests slow it down to film it
    this._heal();
  }
  // a non-finite number anywhere in the rig is carried from frame to frame by its filters, and a camera at NaN draws
  // nothing (the screen is just the grade's colour, black by day and blue at night): start the rig over behind the player
  _heal() {
    const c = this.cam, p = c.position, q = c.quaternion, fin = Number.isFinite;
    const rigOk = fin(this.yaw + this.pitch + this.dist + this.curDist + this.fov + this.vYaw + this.vPitch + this.side + this.lift + this.roll + this.pv.x + this.pv.y + this.pv.z + this.pvV.x + this.pvV.y + this.pvV.z + this.imp.x + this.imp.y + this.imp.z + this.impV.x + this.impV.y + this.impV.z + this._pvx + this._pvy + this._pvz);
    if (rigOk && fin(p.x + p.y + p.z + q.x + q.y + q.z + q.w + c.fov)) return;
    const P = G.player, px = P && fin(P.x) ? P.x : 0, py = P && fin(P.y) ? P.y : 0, pz = P && fin(P.z) ? P.z : 0, yaw = P && fin(P.yaw) ? P.yaw : 0;
    this.yaw = yaw + Math.PI; this.pitch = 0.22; this.dist = this.curDist = 4.4; this.fov = 62; this.vYaw = this.yaw; this.vPitch = 0.22; this.side = 0.42; this.lift = 0.35; this.roll = 0;
    for (const o of [this.pv, this.pvV, this.imp, this.impV]) { o.x = 0; o.y = 0; o.z = 0; }
    this.pv.x = px; this.pv.y = py + 1.6; this.pv.z = pz; this._pvx = this._pvy = this._pvz = 0; this.recoilP = this.recoilY = this.kick = 0; this.shakeAmt = 0;
    for (const o of [this.aimV, this.sideV, this.distV, this.fovV, this.liftV]) if (o) o.k = 0;
    this.bl = null; this.first = true;
    if (this.cine && !fin(this.cine.pos.x + this.cine.pos.y + this.cine.pos.z + this.cine.look.x + this.cine.look.y + this.cine.look.z)) { this.cine.pos.set(px - Math.sin(yaw) * 4, py + 2, pz - Math.cos(yaw) * 4); this.cine.look.set(px, py + 1.4, pz); }
    p.set(px - Math.sin(yaw) * 4.4, py + 2.2, pz - Math.cos(yaw) * 4.4); c.up.set(0, 1, 0); c.lookAt(px, py + 1.4, pz);
    if (!fin(c.fov)) c.fov = 62; c.updateProjectionMatrix(); c.updateMatrixWorld();
    G.camHeals = (G.camHeals || 0) + 1; if (G.camHeals < 4) console.warn('camera went non-finite: put back behind the player');
  }
  _update(dt) {
    const cam = this.cam, P = G.player, inp = G.input;
    // key light: eases in for close character shots, out again for everything else
    const rig = this.mode === 'cine' && this.cine && this.cine.key < 0; // the cutscene rig drives the key light itself
    if (!rig) { const want = this.mode === 'cine' && this.cine ? (this.cine.key || 0) : 0; this.key.intensity = damp(this.key.intensity, want, 6, dt); if (this.key.intensity < 0.01) this.key.intensity = 0; }
    if (this._hidP && (this.mode === 'cine' || !P || P.state !== 'foot')) { this._hidP = false; if (P && P.state !== 'vehicle') P.ch.visible = true; }
    if (this.mode === 'cine' && cam.near !== 0.35) { cam.near = 0.35; cam.updateProjectionMatrix(); } // follow cam may have pulled it in
    if (this.mode === 'cine' && this.cine) {
      cam.position.copy(this.cine.pos); cam.lookAt(this.cine.look); if (this.cine.roll) cam.rotateZ(this.cine.roll);
      this.dofFocus = this.cine.focus > 0 ? this.cine.focus : cam.position.distanceTo(this.cine.look); // read by the renderer's depth of field
      const sw = this.cine.sway;
      if (sw > 0) { // breathing, hand-held drift: slow sines that never repeat exactly
        this.swayT = (this.swayT || 0) + dt; const t = this.swayT, k = sw * (this.cine.fov / 40);
        cam.rotateY((Math.sin(t * 0.83 + 1.0) + Math.sin(t * 1.91) * 0.5) * 0.0042 * k);
        cam.rotateX((Math.sin(t * 1.13) + Math.sin(t * 2.37 + 2.0) * 0.5) * 0.0034 * k);
        cam.rotateZ(Math.sin(t * 0.61 + 0.4) * 0.0028 * k);
        cam.position.y += Math.sin(t * 1.4) * 0.006 * sw;
      }
      if (Math.abs(cam.fov - this.cine.fov) > 0.01) { cam.fov = this.cine.fov; cam.updateProjectionMatrix(); }
      this._shake(dt, cam);
      if (this.key.intensity > 0 && !rig) { _v.set(0.9, 0.7, 0.2).applyQuaternion(cam.quaternion); this.key.position.copy(cam.position).add(_v); }
      this.speedBlur = 0; this.view = 'cine';
      return;
    }
    if (!P) return;
    // springs run on real time, so slow motion (weapon wheel) keeps the camera crisp
    const rdt = clamp(dt / Math.max(0.05, G.timeScale ?? 1), 0, 0.1);
    const veh = P.vehicle && P.state === 'vehicle' ? P.vehicle : null;
    inp.arrowsSteer = !!veh;
    inp.look(_look, dt);
    if (P.wheelOpen) { _look.x = 0; _look.y = 0; }
    // aiming slows the view in proportion to the zoom, scaled by the aim-sensitivity setting
    const sens = 0.0024 * G.settings.sens * lerp(1, (G.settings.aimSens ?? 0.8) * clamp(this.fov / 60, 0.45, 1), this.aimK);
    if (!P.controlLocked) {
      if (_look.x !== 0 || _look.y !== 0) this.idleT = 0; else this.idleT += rdt;
      this.yaw -= _look.x * sens; this.pitch += _look.y * sens * (G.settings.invertY ? -1 : 1);
      if (inp.hit('camera')) { if (veh) this.cycleView(); else this.shoulder = -this.shoulder; }
    } else this.idleT += rdt;
    // recoil: applied to the controlled view, then mostly recovered
    if (this.recoilP !== 0 || this.recoilY !== 0) {
      const k = 1 - Math.exp(-18 * rdt), dp = this.recoilP * k, dy = this.recoilY * k;
      this.pitch -= dp; this.yaw += dy; this.recoilP -= dp; this.recoilY -= dy;
      this._recover = (this._recover || 0) + dp * 0.62;
      if (Math.abs(this.recoilP) < 1e-4) this.recoilP = 0; if (Math.abs(this.recoilY) < 1e-4) this.recoilY = 0;
    }
    if (this._recover > 0) { const r = this._recover * (1 - Math.exp(-5 * rdt)); this.pitch += r; this._recover -= r; if (this._recover < 1e-4) this._recover = 0; }
    this.pitch = clamp(this.pitch, veh ? -0.35 : -0.95, 1.2);
    if (veh) this._vehicle(veh, rdt, cam, inp); else this._foot(P, rdt, cam, inp);
    this.first = false;
  }

  // ---------------------------------------------------------------- on foot
  _foot(P, dt, cam, inp) {
    const h = P.ch.look.height || 1, sw = P.state === 'swim', cov = P.cover, low = P.crouched || (cov && cov.low && !P.peekT);
    this.view = 'foot';
    this.aiming = P.aiming;
    this.aimK = sd(this.aimK, this.aiming ? 1 : 0, this.aimV, 'k', this.aiming ? 0.09 : 0.16, dt);
    const ak = this.aimK, zk = this.zoomK();
    // pivot: between the shoulders, lower when crouched or in the water
    // a light footfall bob when running flat out
    const bob = P.sprinting && P.onGround ? Math.abs(Math.sin(G.time * 5.6)) * 0.035 - 0.017 : 0;
    const ty = P.y + (sw ? 0.55 : P.ch.anim === 'cower' ? 1.0 : P.rolling ? 1.05 : low ? 1.12 : 1.5) * h + bob;
    this._follow(P.x, ty, P.z, P.vx, P.vy || 0, P.vz, P.rolling ? 0.13 : 0.07, P.onGround ? 0.11 : 0.2, dt, P.teleported);
    P.teleported = false;
    // look-back (hold C on foot too)
    if (inp.down('lookBack') && !P.controlLocked && !this.aiming) { /* pads: R3, no longer shared with cover */ if (this.lookBackT <= 0) { this._lbYaw = this.yaw; this.yaw = P.yaw + Math.PI; this.first = true; } this.lookBackT = 1; }
    else if (this.lookBackT > 0) { this.lookBackT = 0; if (this._lbYaw !== undefined) { this.yaw = this._lbYaw; this._lbYaw = undefined; this.first = true; } }
    this.roll = damp(this.roll, 0, 8, dt);
    // auto-recentre behind deliberate forward movement once the player stops steering the camera
    const sp = Math.hypot(P.vx, P.vz);
    // (a captured mouse means the player is steering the view: wait longer before helping)
    const recT = G.isTouch ? 0.9 : inp.lastDevice === 'kbm' && inp.locked ? 2.8 : 1.6;
    if (!this.aiming && !cov && !P.interior && sp > 1.2 && this.idleT > recT && (P.stickY || 0) > 0.55 && Math.abs(P.stickX || 0) < 0.6) {
      const d = wrapAngle(P.yaw - this.yaw);
      if (Math.abs(d) < 1.9) this.yaw += d * (1 - Math.exp(-dt * (0.5 + clamp(sp / 7, 0, 1) * 1.3)));
    }
    if (this.idleT > 2.6 && !this.aiming) this.pitch = damp(this.pitch, 0.13, 0.9, dt);
    // framing targets
    const bf = G.settings.fov || 60;
    let wantDist = (P.interior ? 3.0 : sw ? 4.4 : P.sprinting ? 4.15 : 3.7), wantSide = 0.44, wantFov = P.sprinting ? bf + 6 : bf, lift = 0.18;
    if (cov) { wantDist = 3.1; wantSide = 0.55; lift = 0.22; }
    wantDist = lerp(wantDist, 2.05 - zk * 0.3, ak); wantSide = lerp(wantSide, 0.6, ak); wantFov = lerp(wantFov, 52 - zk * 10, ak); lift = lerp(lift, 0.16, ak);
    // shoulder: cover decides which side you peek from
    const shTarget = cov ? (cov.side || 1) : this.shoulder;
    this.shK = damp(this.shK, shTarget, 9, dt);
    this.side = sd(this.side, wantSide, this.sideV, 'k', 0.12, dt);
    this.lift = sd(this.lift, lift, this.liftV, 'k', 0.15, dt);
    this.fov = sd(this.fov, wantFov, this.fovV, 'k', 0.14, dt);
    this._place(cam, dt, wantDist, this.side * this.shK, this.lift, 0.55, null, P);
    // hide the body when the lens is pressed up against it (back to a wall)
    const close = this.curDist < 0.62 && !this.aiming;
    if (close && !this._hidP && P.ch.visible) { this._hidP = true; P.ch.visible = false; } else if (!close && this._hidP) { this._hidP = false; P.ch.visible = true; }
    // depth of field: what the crosshair rests on while aiming, otherwise the player
    if (this.aiming) {
      this._dofT -= dt; if (this._dofT <= 0) { this._dofT = 0.1; const c = cam.position; this.dir(_v); const hh = G.col.raycast(c.x, c.y, c.z, _v.x, _v.y, _v.z, 120); let d = hh ? hh.t : 120; const vv = G.vehicles.raycast(c.x, c.y, c.z, _v.x, _v.y, _v.z, d); if (vv) d = G.vehicles.rayT; this._dofAim = d; }
      this.dofFocus = damp(this.dofFocus, this._dofAim || 20, 10, dt);
    } else this.dofFocus = damp(this.dofFocus, this.curDist + 0.2, 8, dt);
    this.speedBlur = damp(this.speedBlur, P.sprinting ? 0.06 : P.rolling ? 0.12 : 0, 6, dt);
  }
  // 0..1: how far the current weapon zooms when aimed (rifles further than pistols)
  zoomK() { const c = G.combat; return c && c.aimZoom ? c.aimZoom() : 0; } // combat.js: by weapon class and optic

  // ---------------------------------------------------------------- vehicles
  _vehicle(v, dt, cam, inp) {
    const s = v.s, sp = v.speed, spK = clamp(sp / 55, 0, 1), bike = s.kind === 'bike';
    this.aiming = false; this.aimK = 0;
    const view = this._view;
    this.view = view === 2 ? 'hood' : 'vehicle';
    // impulses: sudden loss of speed (crash) and landings compress the camera
    if (!this.first) {
      const ax = (v.vx - this._pvx) / Math.max(dt, 1e-3), az = (v.vz - this._pvz) / Math.max(dt, 1e-3), a = Math.hypot(ax, az);
      if (a > 38 && !v.inWater) { const k = clamp((a - 38) / 260, 0, 0.55); this.punch(ax / a * k, -k * 0.25, az / a * k); this.shake(clamp(k * 1.4, 0, 0.8)); }
    }
    this._pvx = v.vx; this._pvz = v.vz;
    if (v.landedT !== undefined && v.landedT !== this._lastLand) {
      if (this._lastLand !== -1 && G.time - v.landedT < 0.2 && (v.lastAir || 0) > 0.25) { const k = clamp(v.lastAir * 0.45, 0.12, 0.8); this.punch(0, -k, 0); this.shake(clamp(k * 0.7, 0.1, 0.6)); }
      this._lastLand = v.landedT;
    }
    // look back: an instant cut, like a mirror glance
    const back = inp.down('lookBack') && !G.player.controlLocked;
    if (back && this.lookBackT <= 0) { this._lbYaw = this.yaw; this._lbPitch = this.pitch; this.first = true; }
    if (!back && this.lookBackT > 0) { this.yaw = this._lbYaw ?? v.yaw; this.pitch = this._lbPitch ?? 0.16; this.first = true; }
    this.lookBackT = back ? 1 : 0;
    const ty = v.y + (bike ? 1.25 : s.H * 0.78 + 0.5) + (view === 1 ? 0.9 : 0);
    if (view === 2 && !back) { this._hood(v, dt, cam); return; }
    this._follow(v.x, ty, v.z, v.vx, v.vy || 0, v.vz, 0.085 + spK * 0.03, 0.16, dt, false);
    if (back) { this.yaw = v.yaw + Math.PI; this.pitch = 0.14; }
    else if ((this.idleT > 1.0 || G.isTouch && this.idleT > 0.5) && (sp > 1.2 || this.idleT > 3)) {
      // follow the direction of travel: in a slide the camera swings toward the velocity, so you see the car sideways;
      // into a turn it looks a little ahead (by the yaw rate), so you see where you are going
      const velYaw = sp > 2 ? Math.atan2(v.vx, v.vz) : v.yaw, fwd = v.vf >= -1;
      const slideW = clamp((sp - 4) / 14, 0, 0.6) * (fwd ? 1 : 0), slip = Math.abs(wrapAngle(velYaw - v.yaw));
      // (a hint of look into the turn; much more and the view leads the car and swings against the player's steering)
      // (eased, so the view leans into a turn smoothly rather than with the steering's first jolt)
      this.lookA = damp(this.lookA || 0, clamp(v.angVel * 0.1, -0.15, 0.15) * clamp(sp / 10, 0, 1), 6, dt);
      let want = v.yaw + wrapAngle(velYaw - v.yaw) * slideW + this.lookA;
      this.hbK = damp(this.hbK || 0, v.handbrake && Math.abs(v.vl || 0) > 1.5 ? 1 : 0, 6, dt);
      // a big slide swings the view more gently (it should not whip round with the car); every factor blends, so the
      // follow rate never jumps
      const rate = (4 - 1.6 * this.hbK + Math.min(2.6, sp * 0.06)) * (1 - 0.3 * clamp((slip - 0.3) / 0.3, 0, 1));
      this.yaw = dampAngle(this.yaw, want, rate, dt);
      this.pitch = damp(this.pitch, (view === 1 ? 0.22 : 0.15) + (v.onGround ? 0 : 0.08) - spK * 0.03, 2, dt);
    }
    // distance and lens breathe with speed (a progressive widening, most of it by motorway speeds); hard acceleration
    // lets the car pull away a little and hard braking lets the camera close in
    const base = view === 1 ? s.L * 1.5 + 6.5 : s.L * 0.9 + (bike ? 2.5 : 2.9);
    // (the acceleration is filtered slowly, so gear changes don't pump the distance; the lens follows speed alone)
    this.axS = damp(this.axS || 0, clamp(v.ax || 0, -12, 10), 1.2, dt);
    const wantDist = base + spK * (view === 1 ? 2.2 : 1.1) + (v.handbrake && sp > 6 ? 0.4 : 0) + clamp(this.axS * 0.03, -0.3, 0.25);
    const wantFov = (G.settings.fov || 60) + 14 * (1 - Math.exp(-sp / 40));
    this.fov = sd(this.fov, wantFov, this.fovV, 'k', 0.6, dt);
    // drift lean: the horizon banks into the turn (more on a bike, which leans for real)
    const lat = clamp(v.vf * v.angVel, -40, 40);
    this.roll = damp(this.roll, bike ? -v.bodyRoll * 0.45 : clamp(lat * 0.0011, -0.035, 0.035), 4, dt);
    this.side = sd(this.side, 0, this.sideV, 'k', 0.2, dt);
    this._place(cam, dt, wantDist, 0, 0.42, 1.2, v, null);
    this.dofFocus = damp(this.dofFocus, this.curDist + s.L * 0.2, 6, dt);
    this.speedBlur = damp(this.speedBlur, clamp((sp - 16) / 40, 0, 1) * 0.9 + (v.boost || 0), 4, dt);
  }
  _hood(v, dt, cam) {
    if (cam.near !== 0.35) { cam.near = 0.35; cam.updateProjectionMatrix(); }
    const s = v.s, bike = s.kind === 'bike', fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    const f = bike ? 0.5 : s.kind === 'box' ? s.L * 0.36 : s.L * 0.16, hgt = bike ? 1.22 : s.kind === 'box' ? s.H * 0.8 : s.H * 0.86 + 0.03;
    const pitch = v.pitch + (v.bodyPitch || 0), roll = v.roll + (v.bodyRoll || 0);
    // a little head inertia: the view lags body motion slightly
    if (this.idleT > 0.8) { this.yaw = dampAngle(this.yaw, v.yaw, 8, dt); this.pitch = damp(this.pitch, 0.05, 6, dt); }
    const cy = Math.cos(pitch);
    cam.position.set(v.x + fx * f * cy, v.y + hgt - Math.sin(pitch) * f, v.z + fz * f * cy);
    this.fov = sd(this.fov, 66 + clamp(v.speed / 55, 0, 1) * 16, this.fovV, 'k', 0.3, dt);
    this.roll = damp(this.roll, -roll * 0.8, 10, dt);
    this.vYaw = this.yaw; this.vPitch = this.pitch + pitch * 0.9; // nose down (positive pitch) looks down
    this._imp(dt);
    cam.position.x += this.imp.x * 0.3; cam.position.y += this.imp.y * 0.5; cam.position.z += this.imp.z * 0.3;
    cam.rotation.set(-this.vPitch, this.vYaw + Math.PI, this.roll, 'YXZ');
    this.fwd.set(Math.sin(this.vYaw), 0, Math.cos(this.vYaw));
    this.curDist = 0; this.target.set(v.x, v.y + hgt, v.z); this.pv.x = v.x; this.pv.y = v.y + 1; this.pv.z = v.z;
    this._fov(cam); this._shake(dt, cam);
    this.dofFocus = 30; this.speedBlur = damp(this.speedBlur, clamp((v.speed - 14) / 36, 0, 1), 4, dt);
  }

  // ---------------------------------------------------------------- shared
  // pivot follow: feed the target's velocity forward (no lag at a steady speed), damp what's left (acceleration, bumps)
  _follow(x, y, z, vx, vy, vz, Th, Tv, dt, snap) {
    const pv = this.pv, st = this.pvV;
    if (this.first || snap || Math.abs(pv.x - x) + Math.abs(pv.z - z) > 12 || Math.abs(pv.y - y) > 8) { pv.x = x; pv.y = y; pv.z = z; st.x = st.y = st.z = 0; }
    else {
      pv.x += vx * dt; pv.z += vz * dt; pv.y += clamp(vy, -30, 30) * dt * 0.5;
      pv.x = sd(pv.x, x, st, 'x', Th, dt); pv.z = sd(pv.z, z, st, 'z', Th, dt); pv.y = sd(pv.y, y, st, 'y', Tv, dt);
    }
    this.target.set(pv.x, pv.y, pv.z);
  }
  _imp(dt) { // underdamped spring for impulses
    const I = this.imp, V = this.impV, k = 150, c = 13;
    for (const a of ['x', 'y', 'z']) { V[a] += (-k * I[a] - c * V[a]) * dt; I[a] += V[a] * dt; if (Math.abs(I[a]) < 1e-4 && Math.abs(V[a]) < 1e-3) { I[a] = 0; V[a] = 0; } }
    I.y = clamp(I.y, -0.9, 0.6);
  }
  // boom: shoulder offset, then back along the view; every leg is ray-tested against the world and vehicles
  _place(cam, dt, wantDist, side, lift, minD, skipVeh, P) {
    const cp = Math.cos(this.pitch), sp2 = Math.sin(this.pitch);
    const fx = Math.sin(this.yaw) * cp, fy = -sp2, fz = Math.cos(this.yaw) * cp;
    this.fwd.set(fx, fy, fz);
    const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw); // right of view
    const upx = Math.sin(this.yaw) * sp2, upy = cp, upz = Math.cos(this.yaw) * sp2; // up of view
    const px = this.pv.x, py = this.pv.y, pz = this.pv.z;
    // near-plane half extents (+ a little skin): the lens is a small box, not a point
    // tight spots (backed into a corner, a narrow alley): bring the near plane in so its corners stay out of the walls
    const wantNear = clamp(0.35 * (this.curDist + 0.1) / 1.4, 0.07, 0.35);
    if (Math.abs(cam.near - wantNear) > 0.008) { cam.near = wantNear; cam.updateProjectionMatrix(); }
    const nr = cam.near, hh = Math.tan(this.fov * Math.PI / 360) * nr + 0.03, hw = hh * cam.aspect + 0.03;
    this._nr = nr; this._hh = hh; this._hw = hw; this._skip = skipVeh;
    // 1) pivot -> shoulder (clamp the side offset against a wall or car beside the player)
    let sx = px, sy = py + lift, sz = pz, sk = 1;
    { const l = Math.hypot(side, lift); if (l > 0.01) { const dx = rx * side / l, dy = lift / l, dz = rz * side / l; const h = G.col.raycast(px, py, pz, dx, dy, dz, l + hw + 0.1, true); let t = h ? Math.max(0, h.t - hw - 0.08) : l; const hv = G.vehicles.raycast(px, py, pz, dx, dy, dz, l + hw + 0.1, skipVeh); if (hv) t = Math.min(t, Math.max(0, G.vehicles.rayT - hw - 0.08)); sk = Math.min(1, t / l); sx = px + rx * side * sk; sy = py + lift * sk; sz = pz + rz * side * sk; } }
    // 2) shoulder -> back along the view: a fan of rays covering the near plane's corners
    let d = wantDist;
    for (let i = 0; i < FAN.length; i++) {
      const a = FAN[i][0] * hw / 0.26, b = FAN[i][1] * hh / 0.16, ox = sx + rx * a + upx * b, oy = sy + upy * b, oz = sz + rz * a + upz * b;
      const hit = G.col.raycast(ox, oy, oz, -fx, -fy, -fz, d + 0.4, true);
      if (hit && hit.t > 0.001) d = Math.min(d, hit.t - 0.12 - nr * 0.2);
      const hv = G.vehicles.raycast(ox, oy, oz, -fx, -fy, -fz, d + 0.4, skipVeh);
      if (hv) d = Math.min(d, G.vehicles.rayT - 0.12 - nr * 0.2);
    }
    d = Math.max(0, d); void minD;
    // keep above ground and water
    const gx = sx - fx * d, gz = sz - fz * d, gh = Math.max(groundHeight(gx, gz, sy - 1.2), waterAt(gx, gz)) + 0.32, gy = sy - fy * d;
    if (gy < gh && fy > 0.02) { const need = (sy - gh) / fy; if (need < d) d = Math.max(0.2, need); }
    // pull in at once, ease back out
    if (this.first) { this.curDist = d; this.distV.k = 0; }
    else if (d < this.curDist) this.curDist = Math.max(d, damp(this.curDist, d, 40, dt));
    else this.curDist = sd(this.curDist, d, this.distV, 'k', 0.35, dt);
    this.dist = wantDist;
    this._imp(dt);
    const I = this.imp;
    let cx = sx - fx * this.curDist + I.x, cy = Math.max(sy - fy * this.curDist, gh - 0.1) + I.y, cz = sz - fz * this.curDist + I.z;
    // 3) final check of the actual lens: step in until no corner of the near plane is inside a wall or a car
    for (let it = 0; it < 10 && this._clips(cx, cy, cz, fx, fy, fz, rx, rz, upx, upy, upz); it++) {
      if (it === 0 && (I.x || I.y || I.z)) { cx -= I.x; cy -= I.y; cz -= I.z; continue; }
      if (this.curDist > 0.02) { const st = Math.min(this.curDist, 0.25); this.curDist -= st; cx += fx * st; cy += fy * st; cz += fz * st; }
      else { const k = 0.5; cx += (px - cx) * k; cy += (py - cy) * k; cz += (pz - cz) * k; }
    }
    cam.position.set(cx, cy, cz);
    this.vYaw = this.yaw; this.vPitch = this.pitch;
    cam.rotation.set(-this.pitch, this.yaw + Math.PI, this.roll, 'YXZ');
    this.kick = damp(this.kick, 0, 16, dt); if (this.kick > 0.0005) cam.rotateX(this.kick);
    this._fov(cam);
    this._shake(dt, cam);
    void P; void sk;
  }
  // is any corner of the near plane (or the lens itself) inside a solid box or a car body?
  _clips(cx, cy, cz, fx, fy, fz, rx, rz, ux, uy, uz) {
    const nr = this._nr, hh = this._hh, hw = this._hw, VL = G.vehicles.list;
    for (let i = 0; i < 5; i++) {
      const a = i === 0 ? 0 : (i & 1 ? hw : -hw), b = i === 0 ? 0 : (i & 2 ? hh : -hh), n = i === 0 ? 0 : nr;
      const x = cx + fx * n + rx * a + ux * b, y = cy + fy * n + uy * b, z = cz + fz * n + rz * a + uz * b;
      const L = G.col.query(x - 0.01, z - 0.01, x + 0.01, z + 0.01);
      for (let j = 0; j < L.length; j++) { const q = L[j]; if (!q.noCam && x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && y > q.y0 && y < q.y1) return true; }
      for (let j = 0; j < VL.length; j++) {
        const v = VL[j]; if (v === this._skip) continue; const dx = x - v.x, dz = z - v.z; if (Math.abs(dx) > v.hl + 0.6 || Math.abs(dz) > v.hl + 0.6) continue;
        const s = Math.sin(v.yaw), c = Math.cos(v.yaw), lf = dx * s + dz * c, ll = dx * c - dz * s;
        if (Math.abs(lf) < v.hl && Math.abs(ll) < v.hw && y > v.y + 0.12 && y < v.y + v.s.H) return true;
      }
    }
    return false;
  }
  _fov(cam) { if (Math.abs(cam.fov - this.fov) > 0.05) { cam.fov = this.fov; cam.updateProjectionMatrix(); } }
  _shake(dt, cam) {
    if (this.shakeAmt > 0.002) {
      const a = this.shakeAmt * this.shakeAmt; this.shakeT += dt * 26;
      const t = this.shakeT;
      cam.position.x += nz(t, 1.3) * a * 0.22; cam.position.y += nz(t, 5.1) * a * 0.22; cam.position.z += nz(t, 9.7) * a * 0.22;
      cam.rotateX(nz(t * 0.9, 2.2) * a * 0.02); cam.rotateY(nz(t * 0.9, 7.4) * a * 0.02); cam.rotateZ(nz(t * 0.7, 4.4) * a * 0.03);
      this.shakeAmt = damp(this.shakeAmt, 0, 4.2, dt);
    }
  }
}
void lerp; void _t; void rand;
