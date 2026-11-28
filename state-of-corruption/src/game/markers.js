// World markers (interaction points, mission rings), map blips and collectible pickups.
import * as THREE from 'three';
import { G } from '../g.js';
import { dist2, rand, clamp, fmtMoney } from '../util.js';
import { groundHeight } from '../world/map.js';
import { WEAPONS } from '../entities/combat.js';

const POOL = 22;
export class Markers {
  constructor(scene) {
    this.list = []; this.blips = []; this.inside = new Set();
    const ringG = new THREE.RingGeometry(0.82, 1, 28); ringG.rotateX(-Math.PI / 2);
    const beamG = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true); beamG.translate(0, 0.5, 0);
    this.pool = [];
    for (let i = 0; i < POOL; i++) {
      const rm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      const bm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending, fog: false });
      const ring = new THREE.Mesh(ringG, rm), beam = new THREE.Mesh(beamG, bm);
      ring.visible = beam.visible = false; ring.renderOrder = 4; beam.renderOrder = 9; scene.add(ring); scene.add(beam);
      this.pool.push({ ring, beam });
    }
  }
  // m: {x,z,y?,r,color,style:'ring'|'pillar'|'door'|'hidden',prompt,onUse,onEnter,auto,inVehicle:bool|'only',blip:{icon,color,name},when:fn}
  add(m) { m.r = m.r || 1.6; m.y = m.y ?? groundHeight(m.x, m.z); m.color = m.color ?? 0xffd23d; m.style = m.style || 'ring'; m.active = true; this.list.push(m); return m; }
  remove(m) { if (!m) return; const i = this.list.indexOf(m); if (i >= 0) this.list.splice(i, 1); this.inside.delete(m); m.active = false; if (G.player && G.player.interact === m) G.player.interact = null; }
  addBlip(b) { this.blips.push(b); return b; } // {x,z | obj, color, icon, name, route}
  removeBlip(b) { if (!b) return; const i = this.blips.indexOf(b); if (i >= 0) this.blips.splice(i, 1); }

  update(dt) {
    const P = G.player, t = G.time;
    let best = null, bd = Infinity;
    const vis = [];
    const inVeh = P.inVehicle;
    for (let i = 0; i < this.list.length; i++) {
      const m = this.list[i];
      if (m.when && !m.when()) { this.inside.delete(m); continue; }
      const d = dist2(P.x, P.z, m.x, m.z);
      if (d < 130 && m.style !== 'hidden' && Math.abs(m.y - P.y) < 30) vis.push([d, m]);
      const ok = m.inVehicle === 'only' ? inVeh : m.inVehicle ? true : !inVeh;
      const within = d < m.r + (inVeh ? 1.2 : 0) && Math.abs(P.y - m.y) < 3.5 && ok && !P.dead;
      if (within) {
        if (m.auto || m.onEnter) { if (!this.inside.has(m)) { this.inside.add(m); if (m.onEnter && !P.controlLocked) { try { m.onEnter(m); } catch (e) { console.error(e); } } } }
        if (m.onUse && d < bd) { bd = d; best = m; }
      } else this.inside.delete(m);
    }
    P.interact = best;
    if (best && !P.controlLocked && G.input.hit('action')) { try { best.onUse(best); } catch (e) { console.error(e); } }
    // visuals
    vis.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < POOL; i++) {
      const o = this.pool[i], e = vis[i];
      if (!e) { o.ring.visible = o.beam.visible = false; continue; }
      const m = e[1], pulse = 1 + Math.sin(t * 3 + i) * 0.05;
      o.ring.visible = true; o.ring.position.set(m.x, m.y + 0.05, m.z); o.ring.scale.setScalar(m.r * pulse); o.ring.material.color.setHex(m.color);
      o.ring.material.opacity = m.style === 'door' ? 0.55 : 0.85;
      const pil = m.style === 'pillar';
      o.beam.visible = m.style !== 'door'; o.beam.position.set(m.x, m.y, m.z); const br = pil ? Math.min(1.1, m.r * 0.5) : m.r * 0.9; o.beam.scale.set(br, pil ? 34 : 1.6, br); o.beam.material.color.setHex(m.color); o.beam.material.opacity = pil ? 0.22 : 0.06;
    }
  }
}

const PK = {
  cash: { color: [0.25, 2.0, 0.5], size: [0.34, 0.08, 0.2], r: 1.3 },
  health: { color: [2.2, 0.3, 0.3], size: [0.3, 0.3, 0.1], r: 1.2 },
  armor: { color: [0.3, 0.9, 2.4], size: [0.32, 0.36, 0.12], r: 1.2 },
  ammo: { color: [2.2, 1.3, 0.2], size: [0.26, 0.16, 0.16], r: 1.2 },
  weapon: { color: [2.4, 1.5, 0.3], size: [0.5, 0.12, 0.08], r: 1.3 },
  ledger: { color: [2.6, 2.2, 0.8], size: [0.26, 0.34, 0.05], r: 1.4 },
  brief: { color: [2.4, 2.4, 2.4], size: [0.46, 0.32, 0.12], r: 1.5 },
};
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
export class Pickups {
  constructor(scene) {
    this.list = []; this.cap = 96;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({}), this.cap);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.setColorAt(0, _c.set(0xffffff)); scene.add(this.mesh);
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
      this.mesh.setMatrixAt(n, _m.compose(_p, _q, _s)); this.mesh.setColorAt(n, _c.setRGB(def.color[0] * fade, def.color[1] * fade, def.color[2] * fade)); n++;
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
void clamp; void fmtMoney;
