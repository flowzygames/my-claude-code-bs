// Third-person follow camera with collision, vehicle chase behaviour, aiming, shake and cinematic overrides.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, damp, dampAngle, lerp, rand, wrapAngle } from '../util.js';
import { groundHeight, WATER_Y } from '../world/map.js';

const _look = { x: 0, y: 0 }, _v = new THREE.Vector3(), _t = new THREE.Vector3();

export class Cam {
  constructor(camera) {
    this.cam = camera; this.yaw = Math.PI; this.pitch = 0.22; this.dist = 4.4; this.curDist = 4.4;
    this.target = new THREE.Vector3(); this.shakeAmt = 0; this.idleT = 9; this.fov = 62; this.mode = 'follow';
    this.cine = null; this.cineBlend = 0; this.aiming = false; this.zoom = 1; this.vehView = 0; this.first = true;
    this.fwd = new THREE.Vector3(0, 0, 1); this.kick = 0; this.orbitT = 0;
    this.key = new THREE.PointLight(0xffe8d0, 0, 11, 1.6); this.keyWant = 0; if (G.scene) G.scene.add(this.key);
  }
  shake(a) { if (G.settings.shake) this.shakeAmt = Math.min(1.2, Math.max(this.shakeAmt, a)); }
  // unit forward of the view (for aiming)
  dir(out) { const cp = Math.cos(this.pitch); return out.set(Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp); }
  snapBehind(yaw) { this.yaw = yaw; this.pitch = 0.2; this.first = true; }
  // cinematic override. sway = handheld amount (0 locks the camera off; 1 is a nervous operator).
  // key < 0 hands the key light to the cutscene light rig (missions.js); focus = metres to the subject for depth of field.
  setCine(pos, look, fov = 50, roll = 0, sway = 0, key = 0, focus = 0) { this.cine = this.cine || { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50, roll: 0, sway: 0, key: 0, focus: 0 }; this.cine.pos.copy(pos); this.cine.look.copy(look); this.cine.fov = fov; this.cine.roll = roll; this.cine.sway = sway; this.cine.key = key; this.cine.focus = focus; this.mode = 'cine'; }
  endCine() { this.mode = 'follow'; this.first = true; this.dofFocus = 0; if (this.cine) { this.cine.key = 0; this.cine.focus = 0; } }

  update(dt) {
    const cam = this.cam, P = G.player, inp = G.input;
    // key light: eases in for close character shots, out again for everything else
    const rig = this.mode === 'cine' && this.cine && this.cine.key < 0; // the cutscene rig drives the key light itself
    if (!rig) { const want = this.mode === 'cine' && this.cine ? (this.cine.key || 0) : 0; this.key.intensity = damp(this.key.intensity, want, 6, dt); if (this.key.intensity < 0.01) this.key.intensity = 0; }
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
      return;
    }
    if (!P) return;
    const veh = P.vehicle && P.state === 'vehicle' ? P.vehicle : null;
    inp.arrowsSteer = !!veh;
    inp.look(_look, dt);
    const sens = 0.0024 * G.settings.sens * (this.aiming ? 0.6 : 1);
    if (!P.controlLocked) {
      if (_look.x !== 0 || _look.y !== 0) this.idleT = 0; else this.idleT += dt;
      this.yaw -= _look.x * sens; this.pitch += _look.y * sens * (G.settings.invertY ? -1 : 1);
    } else this.idleT += dt;
    this.pitch = clamp(this.pitch, veh ? -0.25 : -0.9, 1.25);
    // desired framing
    let wantDist, ty, side = 0, wantFov = 62;
    if (veh) {
      const s = veh.s;
      wantDist = (s.L * 1.05 + 3.4) * (this.vehView === 1 ? 1.6 : 1); ty = veh.y + s.H * 0.72 + 0.7;
      this.target.x = veh.x; this.target.z = veh.z; this.target.y = damp(this.first ? ty : this.target.y, ty, 12, dt);
      const sp = clamp(veh.speed / 60, 0, 1); wantFov = 62 + sp * 16; wantDist += sp * 1.6;
      const back = inp.down('lookBack');
      if (back) { this.yaw = veh.yaw + Math.PI; this.pitch = 0.16; this.idleT = 0.6; }
      else if ((this.idleT > 0.9 || G.isTouch && this.idleT > 0.5) && veh.speed > 1.5) {
        const rev = veh.vf < -2;
        const want = veh.yaw + (rev ? Math.PI : 0) + veh.angVel * 0.12;
        this.yaw = dampAngle(this.yaw, want, 2.2 + Math.min(3, veh.speed * 0.08), dt);
        this.pitch = damp(this.pitch, 0.17 + (veh.onGround ? 0 : 0.1), 2, dt);
      }
    } else {
      const sw = P.state === 'swim';
      ty = P.y + (sw ? 0.5 : P.ch.anim === 'cower' ? 1.0 : 1.55) * P.ch.look.height;
      this.target.x = P.x; this.target.z = P.z; this.target.y = damp(this.first ? ty : this.target.y, ty, 14, dt);
      this.aiming = P.aiming;
      wantDist = this.aiming ? 2.3 : P.interior ? 3.1 : 4.3; side = this.aiming ? 0.55 : 0.28;
      wantFov = this.aiming ? 50 : P.sprinting ? 67 : 62;
      // gentle auto-follow while running with no camera input (helps touch & keyboard-only play)
      if (!this.aiming && this.idleT > 2.2 && P.moveMag > 0.3 && !P.interior) { const d = wrapAngle(P.yaw - this.yaw); if (Math.abs(d) < 2.4) this.yaw += d * Math.min(1, dt * 0.9); }
    }
    this.dist = wantDist;
    // camera boom
    const cp = Math.cos(this.pitch), sp2 = Math.sin(this.pitch);
    const fx = Math.sin(this.yaw) * cp, fy = -sp2, fz = Math.cos(this.yaw) * cp;
    this.fwd.set(fx, fy, fz);
    const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw); // right of view
    const tx = this.target.x + rx * side, tz = this.target.z + rz * side, tyy = this.target.y;
    let d = wantDist;
    const hit = G.col.raycast(tx, tyy, tz, -fx, -fy, -fz, wantDist + 0.4, true);
    if (hit) d = Math.max(0.5, hit.t - 0.35);
    // keep above ground
    const gx = tx - fx * d, gz = tz - fz * d, gh = Math.max(groundHeight(gx, gz), WATER_Y) + 0.35, gy = tyy - fy * d;
    if (gy < gh) { const need = (tyy - gh) / Math.max(0.05, fy); if (fy > 0.02 && need < d) d = Math.max(0.6, need); }
    this.curDist = this.first ? d : (d < this.curDist ? damp(this.curDist, d, 30, dt) : damp(this.curDist, d, 5, dt));
    cam.position.set(tx - fx * this.curDist, Math.max(tyy - fy * this.curDist, gh), tz - fz * this.curDist);
    _t.set(tx + fx * 10, tyy + fy * 10 + (veh ? 0.4 : 0.15), tz + fz * 10);
    cam.lookAt(_t);
    this.kick = damp(this.kick, 0, 14, dt); if (this.kick > 0.0005) cam.rotateX(this.kick);
    this.fov = damp(this.fov, wantFov, 5, dt);
    if (Math.abs(cam.fov - this.fov) > 0.05) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    this._shake(dt, cam);
    this.first = false;
  }
  _shake(dt, cam) {
    if (this.shakeAmt > 0.002) {
      const a = this.shakeAmt * this.shakeAmt;
      cam.position.x += rand(-1, 1) * a * 0.35; cam.position.y += rand(-1, 1) * a * 0.35; cam.position.z += rand(-1, 1) * a * 0.35;
      cam.rotateZ(rand(-1, 1) * a * 0.03);
      this.shakeAmt = damp(this.shakeAmt, 0, 5, dt);
    }
  }
}
void lerp; void _v;
