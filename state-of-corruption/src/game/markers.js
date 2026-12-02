// World markers (interaction points, mission rings), map blips and collectible pickups.
import * as THREE from 'three';
import { G } from '../g.js';
import { dist2, rand, clamp, fmtMoney } from '../util.js';
import { groundHeight } from '../world/map.js';
import { WEAPONS } from '../entities/combat.js';

const POOL = 22;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _up = new THREE.Vector3(0, 1, 0);
// ---- procedural textures: a ground ring with a soft fill, and a beam that fades upward
function ringTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), h = 128;
  let g = x.createRadialGradient(h, h, 0, h, h, h); g.addColorStop(0, 'rgba(255,255,255,0.22)'); g.addColorStop(0.62, 'rgba(255,255,255,0.10)'); g.addColorStop(0.8, 'rgba(255,255,255,0.32)'); g.addColorStop(0.86, 'rgba(255,255,255,1)'); g.addColorStop(0.93, 'rgba(255,255,255,1)'); g.addColorStop(0.97, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  // inner dashed ring
  x.strokeStyle = 'rgba(255,255,255,0.75)'; x.lineWidth = 5; x.setLineDash([14, 12]); x.beginPath(); x.arc(h, h, h * 0.66, 0, Math.PI * 2); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function beamTexture() {
  const c = document.createElement('canvas'); c.width = 8; c.height = 128; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 128, 0, 0); g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.08, 'rgba(255,255,255,0.55)'); g.addColorStop(0.45, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 8, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function chevronGeometry() { // a downward chevron, double sided
  const s = new THREE.Shape(); s.moveTo(-0.42, 0.34); s.lineTo(0, -0.06); s.lineTo(0.42, 0.34); s.lineTo(0.42, 0.06); s.lineTo(0, -0.34); s.lineTo(-0.42, 0.06); s.closePath();
  return new THREE.ShapeGeometry(s);
}
export class Markers {
  constructor(scene) {
    this.list = []; this.blips = []; this.inside = new Set();
    const ringG = new THREE.PlaneGeometry(2.1, 2.1); ringG.rotateX(-Math.PI / 2);
    const beamG = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true); beamG.translate(0, 0.5, 0);
    const chevG = chevronGeometry();
    const ringT = ringTexture(), beamT = beamTexture();
    this.pool = [];
    for (let i = 0; i < POOL; i++) {
      // fog:false keeps markers readable at night and through rain and fog; they are unlit, so they glow
      const rm = new THREE.MeshBasicMaterial({ map: ringT, color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      const bm = new THREE.MeshBasicMaterial({ map: beamT, color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
      const cm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const ring = new THREE.Mesh(ringG, rm), beam = new THREE.Mesh(beamG, bm), chev = new THREE.Mesh(chevG, cm);
      ring.visible = beam.visible = chev.visible = false; ring.renderOrder = 4; beam.renderOrder = 9; chev.renderOrder = 10; scene.add(ring); scene.add(beam); scene.add(chev);
      this.pool.push({ ring, beam, chev });
    }
    // GPS arrows painted on the road ahead while driving
    const ag = new THREE.ShapeGeometry((() => { const sh = new THREE.Shape(); sh.moveTo(-0.9, -0.5); sh.lineTo(0, 0.45); sh.lineTo(0.9, -0.5); sh.lineTo(0.9, -0.05); sh.lineTo(0, 0.9); sh.lineTo(-0.9, -0.05); sh.closePath(); return sh; })());
    ag.rotateX(-Math.PI / 2);
    this.arrowMat = new THREE.MeshBasicMaterial({ color: 0xffd23d, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.arrows = new THREE.InstancedMesh(ag, this.arrowMat, 12); this.arrows.count = 0; this.arrows.frustumCulled = false; this.arrows.renderOrder = 4; this.arrows.setColorAt(0, _c.set(0xffffff)); scene.add(this.arrows);
  }
  _routeArrows() {
    const P = G.player, H = G.hud, R = H && H.route, A = this.arrows;
    if (!R || !P.inVehicle || R.length < 2 || (G.hud && G.hud.cinema)) { A.count = 0; return; }
    // nearest segment to the car
    let bi = 0, bd = Infinity, bt = 0;
    for (let i = 0; i < R.length - 1; i++) { const a = R[i], b = R[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = clamp(((P.x - a.x) * dx + (P.z - a.z) * dz) / l2, 0, 1), ex = a.x + dx * t - P.x, ez = a.z + dz * t - P.z, d = ex * ex + ez * ez; if (d < bd) { bd = d; bi = i; bt = t; } }
    if (bd > 30 * 30) { A.count = 0; return; }
    let n = 0, seg = bi, segT = bt, walked = 0, next = 9 + (G.time * 6) % 7; const spacing = 7, maxD = 72;
    this.arrowMat.color.set(H.routeCol || '#ffd23d').multiplyScalar(1.7);
    while (seg < R.length - 1 && n < 12) {
      const a = R[seg], b = R[seg + 1], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, left = L * (1 - segT);
      if (walked + left < next) { walked += left; seg++; segT = 0; continue; }
      const t = segT + (next - walked) / L; walked = next; segT = t; next += spacing; if (walked > maxD) break;
      const ux = dx / L, uz = dz / L, x = a.x + dx * t - uz * 2.1, z = a.z + dz * t + ux * 2.1; // keep right of the centre line
      _q.setFromAxisAngle(_up, Math.atan2(ux, uz)); _p.set(x, groundHeight(x, z) + 0.06, z); const k = 1 - clamp((walked - 50) / 22, 0, 1); _s.set(2.1, 1, 2.6);
      A.setMatrixAt(n, _m.compose(_p, _q, _s)); A.setColorAt(n, _c.setRGB(k, k, k)); n++;
    }
    A.count = n; if (n) { A.instanceMatrix.needsUpdate = true; if (A.instanceColor) A.instanceColor.needsUpdate = true; }
  }
  // m: {x,z,y?,r,color,style:'ring'|'pillar'|'door'|'hidden',prompt,onUse,onEnter,auto,inVehicle:bool|'only',blip:{icon,color,name},when:fn}
  add(m) { m.r = m.r || 1.6; m.y = m.y ?? groundHeight(m.x, m.z); m.color = m.color ?? 0xffd23d; m.style = m.style || 'ring'; m.active = true; this.list.push(m); return m; }
  remove(m) { if (!m) return; const i = this.list.indexOf(m); if (i >= 0) this.list.splice(i, 1); this.inside.delete(m); m.active = false; if (G.player && G.player.interact === m) G.player.interact = null; }
  addBlip(b) { this.blips.push(b); return b; } // {x,z | obj, color, icon, name, route}
  removeBlip(b) { if (!b) return; const i = this.blips.indexOf(b); if (i >= 0) this.blips.splice(i, 1); }

  update(dt) {
    const P = G.player, t = G.time;
    let best = null, bd = Infinity;
    const vis = this._vis || (this._vis = []); vis.length = 0;
    const inVeh = P.inVehicle;
    for (let i = 0; i < this.list.length; i++) {
      const m = this.list[i];
      if (m.when && !m.when()) { this.inside.delete(m); continue; }
      const d = dist2(P.x, P.z, m.x, m.z);
      if ((d < 130 || (m.style === 'pillar' && d < 600)) && m.style !== 'hidden' && Math.abs(m.y - P.y) < 30) { m._d = d; vis.push(m); }
      const ok = m.inVehicle === 'only' ? inVeh : m.inVehicle ? true : !inVeh;
      const within = d < m.r + (inVeh ? 1.2 : 0) && Math.abs(P.y - m.y) < 3.5 && ok && !P.dead;
      if (within) {
        if (m.auto || m.onEnter) { if (!this.inside.has(m)) { this.inside.add(m); if (m.onEnter && !P.controlLocked) { try { m.onEnter(m); } catch (e) { console.error(e); } } } }
        if (m.onUse && d < bd) { bd = d; best = m; }
      } else this.inside.delete(m);
      m._in = within;
    }
    P.interact = best;
    if (best && !P.controlLocked && G.input.hit('action')) { try { best.onUse(best); } catch (e) { console.error(e); } }
    this._routeArrows();
    // visuals
    vis.sort(byD);
    const cam = G.camera, night = G.sky ? G.sky.lampsOn || 0 : 0;
    for (let i = 0; i < POOL; i++) {
      const o = this.pool[i], m = vis[i];
      if (!m) { o.ring.visible = o.beam.visible = o.chev.visible = false; continue; }
      const door = m.style === 'door', pil = m.style === 'pillar', hot = m._in || m === best;
      const pulse = 1 + Math.sin(t * (hot ? 7 : 3) + i) * (hot ? 0.07 : 0.04);
      o.ring.visible = true; o.ring.position.set(m.x, m.y + 0.05, m.z); o.ring.scale.setScalar(m.r * pulse); o.ring.rotation.y = t * 0.6 + i; o.ring.material.color.setHex(m.color);
      o.ring.material.opacity = door ? 0.7 : hot ? 1 : 0.9;
      o.beam.visible = !door; o.beam.position.set(m.x, m.y, m.z);
      const br = pil ? Math.min(1.2, m.r * 0.55) : m.r * 0.8, far = clamp((m._d - 25) / 150, 0, 1);
      o.beam.scale.set(br * (1 + far * 1.2), pil ? 46 + far * 30 : 3.4 + far * 6, br * (1 + far * 1.2)); o.beam.material.color.setHex(m.color);
      o.beam.material.opacity = (pil ? 0.5 : 0.24) * (0.75 + night * 0.35) * (hot ? 1.3 : 1);
      // a chevron bobbing over the spot, turned to face the camera
      o.chev.visible = m._d < 70 || pil; o.chev.position.set(m.x, m.y + (door ? 1.9 : 2.5) + Math.sin(t * 2.6 + i) * 0.16 + (pil ? 1 : 0), m.z);
      o.chev.rotation.set(0, Math.atan2(cam.position.x - m.x, cam.position.z - m.z), 0); const cs = (door ? 0.7 : 1) * (1 + clamp((m._d - 20) / 40, 0, 1.5)); o.chev.scale.setScalar(cs); o.chev.material.color.setHex(m.color);
    }
  }
}
const byD = (a, b) => a._d - b._d;

const PK = {
  cash: { color: [0.25, 2.0, 0.5], size: [0.34, 0.08, 0.2], r: 1.3 },
  health: { color: [2.2, 0.3, 0.3], size: [0.3, 0.3, 0.1], r: 1.2 },
  armor: { color: [0.3, 0.9, 2.4], size: [0.32, 0.36, 0.12], r: 1.2 },
  ammo: { color: [2.2, 1.3, 0.2], size: [0.26, 0.16, 0.16], r: 1.2 },
  weapon: { color: [2.4, 1.5, 0.3], size: [0.5, 0.12, 0.08], r: 1.3 },
  ledger: { color: [2.6, 2.2, 0.8], size: [0.26, 0.34, 0.05], r: 1.4 },
  brief: { color: [2.4, 2.4, 2.4], size: [0.46, 0.32, 0.12], r: 1.5 },
};
export class Pickups {
  constructor(scene) {
    this.list = []; this.cap = 96;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({}), this.cap);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.setColorAt(0, _c.set(0xffffff)); scene.add(this.mesh);
    // a soft halo on the ground under each pickup, so they read from a distance and at night
    const hg = new THREE.PlaneGeometry(1, 1); hg.rotateX(-Math.PI / 2);
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.35, 'rgba(255,255,255,0.35)'); g.addColorStop(0.7, 'rgba(255,255,255,0.5)'); g.addColorStop(0.78, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const ht = new THREE.CanvasTexture(c); ht.colorSpace = THREE.SRGBColorSpace;
    this.halo = new THREE.InstancedMesh(hg, new THREE.MeshBasicMaterial({ map: ht, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), this.cap);
    this.halo.count = 0; this.halo.frustumCulled = false; this.halo.renderOrder = 3; this.halo.setColorAt(0, _c.set(0xffffff)); scene.add(this.halo);
  }
  drop(type, x, z, amount = 0, weapon = null, opts = {}) {
    if (this.list.length >= this.cap) { const i = this.list.findIndex((p) => !p.persist); if (i >= 0) this.list.splice(i, 1); else return null; }
    const p = { type, x, z, y: opts.y ?? groundHeight(x, z), amount, weapon, t: rand(0, 6), life: opts.persist ? Infinity : 90, persist: !!opts.persist, onTake: opts.onTake || null, id: opts.id };
    this.list.push(p); return p;
  }
  remove(p) { const i = this.list.indexOf(p); if (i >= 0) this.list.splice(i, 1); }
  take(p) {
    const P = G.player; let msg = null;
    if (p.type === 'cash') { G.economy.earn(p.amount, null, true); }
    else if (p.type === 'health') { if (P.health >= P.maxHealth) return false; P.heal(p.amount || 50); msg = 'Health restored'; }
    else if (p.type === 'armor') { if (P.armor >= 100) return false; P.armor = Math.min(100, P.armor + (p.amount || 50)); msg = 'Body armor'; }
    else if (p.type === 'ammo') { const w = WEAPONS[p.weapon]; if (!G.combat.has(p.weapon)) { G.combat.give(p.weapon, p.amount); msg = w.name + ' acquired'; } else { G.combat.addAmmo(p.weapon, p.amount); msg = `+${p.amount} ${w.name} rounds`; } }
    else if (p.type === 'weapon') { G.combat.give(p.weapon, p.amount); msg = WEAPONS[p.weapon].name + ' acquired'; }
    if (p.onTake) p.onTake(p);
    if (msg && G.hud) G.hud.pickupText(msg);
    if (G.audio) G.audio.play(p.type === 'cash' ? 'cash' : 'pickup', 0.5);
    return true;
  }
  update(dt) {
    const P = G.player; let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i]; p.t += dt; p.life -= dt;
      if (p.life <= 0) { this.list.splice(i, 1); continue; }
      const d = dist2(p.x, p.z, P.x, P.z), def = PK[p.type] || PK.cash;
      if (d < def.r + (P.inVehicle ? 1.6 : 0) && Math.abs(P.y - p.y) < 2.5 && !P.dead && (!P.inVehicle || p.type === 'cash' || p.type === 'ledger' || p.type === 'brief')) { if (this.take(p)) { this.list.splice(i, 1); continue; } }
      if (d > 110 || n >= this.cap) continue;
      const fade = p.life < 8 ? (Math.sin(p.t * 12) > 0 ? 1 : 0.2) : 1;
      _e.set(0.25, p.t * 2.2, 0); _q.setFromEuler(_e); _p.set(p.x, p.y + 0.55 + Math.sin(p.t * 2.5) * 0.1, p.z); _s.set(def.size[0], def.size[1], def.size[2]);
      this.mesh.setMatrixAt(n, _m.compose(_p, _q, _s)); this.mesh.setColorAt(n, _c.setRGB(def.color[0] * fade, def.color[1] * fade, def.color[2] * fade));
      const hs = 1.3 + Math.sin(p.t * 3) * 0.12; _q.identity(); _p.set(p.x, p.y + 0.04, p.z); _s.set(hs, 1, hs); this.halo.setMatrixAt(n, _m.compose(_p, _q, _s)); this.halo.setColorAt(n, _c.setRGB(def.color[0] * 0.3 * fade, def.color[1] * 0.3 * fade, def.color[2] * 0.3 * fade)); n++;
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.halo.count = n; this.halo.instanceMatrix.needsUpdate = true; if (this.halo.instanceColor) this.halo.instanceColor.needsUpdate = true;
  }
}
void clamp; void fmtMoney;
