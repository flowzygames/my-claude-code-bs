// World markers (interaction points and mission triggers), map blips and collectible pickups.
// Nothing here is a glowing pillar. A mission place is an invisible trigger volume; what the world shows is small and
// quiet, and only where it helps:
//   none / hidden   an invisible volume (prompt and onUse still work)
//   bay             a faint parking-bay outline on the kerb, for when precise parking matters (only seen from a car)
//   chevron         a small chevron over an exact spot on foot
//   tag             a small chevron over a person or a car you are looking for (m.obj); fades out as you get close
//   glint           an item that catches the light
//   gate            a race checkpoint: two flare posts and a dashed line between them
//   ring / door     shops, phones, property, garages, doorways, room exits: no ring on the ground, just a small round
//                   icon on the door (or at chest height on the spot), within about 15 m outside and 7 m indoors
//   pillar          old name: reads as a gate when wide (races), a bay otherwise
// Every mark fades out as the camera comes within about 3 m of it, so none of them can sit in front of the lens.
import * as THREE from 'three';
import { G } from '../g.js';
import { dist2, rand, clamp, fmtMoney } from '../util.js';
import { groundHeight } from '../world/map.js';
import { WEAPONS } from '../entities/combat.js';

const POOL = 22;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _up = new THREE.Vector3(0, 1, 0);
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
// ---- procedural textures
// a thin ring with a whisper of fill
const ringTexture = () => canvas(256, 256, (x, w) => { const h = w / 2, g = x.createRadialGradient(h, h, 0, h, h, h); g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(0.8, 'rgba(255,255,255,0.08)'); g.addColorStop(0.88, 'rgba(255,255,255,0.8)'); g.addColorStop(0.92, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
// a soft pool of light on a doorstep
const glowTexture = () => canvas(128, 128, (x, w) => { const h = w / 2, g = x.createRadialGradient(h, h, 0, h, h, h); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
// a parking bay: painted kerb lines, open at the road end, with corner ticks
const bayTexture = () => canvas(128, 256, (x, w, h) => {
  x.strokeStyle = 'rgba(255,255,255,0.95)'; x.lineWidth = 7; x.lineCap = 'square';
  x.beginPath(); x.moveTo(8, 14); x.lineTo(8, h - 8); x.lineTo(w - 8, h - 8); x.lineTo(w - 8, 14); x.stroke();
  x.lineWidth = 4; for (const yy of [h * 0.36, h * 0.64]) { x.beginPath(); x.moveTo(w / 2 - 10, yy); x.lineTo(w / 2 + 10, yy); x.stroke(); }
});
// the dashed line across a race gate
const dashTexture = () => canvas(256, 16, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = 'rgba(255,255,255,0.9)'; x.fillRect(i * 32 + 4, 3, 22, h - 6); } });
// a four-point star for things that catch the light
const glintTexture = () => canvas(64, 64, (x, w) => {
  const h = w / 2, g = x.createRadialGradient(h, h, 0, h, h, h * 0.5); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w);
  x.fillStyle = 'rgba(255,255,255,0.9)'; x.beginPath(); x.moveTo(h, 2); x.lineTo(h + 3, h - 3); x.lineTo(w - 2, h); x.lineTo(h + 3, h + 3); x.lineTo(h, w - 2); x.lineTo(h - 3, h + 3); x.lineTo(2, h); x.lineTo(h - 3, h - 3); x.closePath(); x.fill();
});
// the service icon: a small disc with a crisp outline and a bright centre, tinted per marker
const iconTexture = () => canvas(64, 64, (x, w) => {
  const h = w / 2; x.fillStyle = 'rgba(255,255,255,0.28)'; x.beginPath(); x.arc(h, h, 25, 0, Math.PI * 2); x.fill();
  x.strokeStyle = 'rgba(255,255,255,0.95)'; x.lineWidth = 4.5; x.beginPath(); x.arc(h, h, 26, 0, Math.PI * 2); x.stroke();
  x.fillStyle = 'rgba(255,255,255,0.95)'; x.beginPath(); x.arc(h, h, 8, 0, Math.PI * 2); x.fill();
});
function chevronGeometry() { // a downward chevron, double sided
  const s = new THREE.Shape(); s.moveTo(-0.42, 0.34); s.lineTo(0, -0.06); s.lineTo(0.42, 0.34); s.lineTo(0.42, 0.06); s.lineTo(0, -0.34); s.lineTo(-0.42, 0.06); s.closePath();
  return new THREE.ShapeGeometry(s);
}
// which look a marker gets
function lookOf(m) {
  const s = m.style;
  if (s === 'pillar') return m.r >= 8 ? 'gate' : 'bay';
  return s;
}
const SILENT = new Set(['none', 'hidden']);

export class Markers {
  constructor(scene) {
    this.list = []; this.blips = []; this.inside = new Set();
    const flat = new THREE.PlaneGeometry(1, 1); flat.rotateX(-Math.PI / 2);
    const chevG = chevronGeometry(), postG = new THREE.CylinderGeometry(0.05, 0.07, 1.25, 8); postG.translate(0, 0.62, 0);
    const T = { ring: ringTexture(), glow: glowTexture(), bay: bayTexture(), dash: dashTexture(), glint: glintTexture(), icon: iconTexture() };
    this.T = T; this.pool = [];
    // fog:false keeps the few marks there are readable at night and in rain; they are unlit, so they glow softly
    const basic = (o) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, ...o });
    for (let i = 0; i < POOL; i++) {
      const floor = new THREE.Mesh(flat, basic({ map: T.ring, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      const line = new THREE.Mesh(flat, basic({ map: T.dash, opacity: 0.4, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      const chev = new THREE.Mesh(chevG, basic({ opacity: 0.8 }));
      const glint = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic({ map: T.glint, opacity: 1, blending: THREE.AdditiveBlending, depthTest: true }));
      const posts = [0, 1].map(() => { const p = new THREE.Mesh(postG, basic({ opacity: 0.85 })), fl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic({ map: T.glow, opacity: 0.9, blending: THREE.AdditiveBlending })); p.add(fl); fl.position.y = 1.3; fl.scale.setScalar(0.9); return p; });
      const icon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic({ map: T.icon, opacity: 0.8 }));
      for (const o of [floor, line, chev, glint, icon, ...posts]) { o.visible = false; o.renderOrder = 4; scene.add(o); }
      chev.renderOrder = 10; glint.renderOrder = 10; icon.renderOrder = 10;
      this.pool.push({ floor, line, chev, glint, icon, posts });
    }
    // GPS arrows painted faintly on the road ahead while driving
    const ag = new THREE.ShapeGeometry((() => { const sh = new THREE.Shape(); sh.moveTo(-0.9, -0.5); sh.lineTo(0, 0.45); sh.lineTo(0.9, -0.5); sh.lineTo(0.9, -0.05); sh.lineTo(0, 0.9); sh.lineTo(-0.9, -0.05); sh.closePath(); return sh; })());
    ag.rotateX(-Math.PI / 2);
    this.arrowMat = new THREE.MeshBasicMaterial({ color: 0xffd23d, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.arrows = new THREE.InstancedMesh(ag, this.arrowMat, 12); this.arrows.count = 0; this.arrows.frustumCulled = false; this.arrows.renderOrder = 4; this.arrows.setColorAt(0, _c.set(0xffffff)); scene.add(this.arrows);
  }
  _routeArrows() {
    const P = G.player, H = G.hud, R = H && H.route, A = this.arrows;
    if (!R || !P.inVehicle || P.interior || R.length < 2 || (G.hud && G.hud.cinema)) { A.count = 0; return; } // never in a garage or a mod-shop bay
    // nearest segment to the car
    let bi = 0, bd = Infinity, bt = 0;
    for (let i = 0; i < R.length - 1; i++) { const a = R[i], b = R[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = clamp(((P.x - a.x) * dx + (P.z - a.z) * dz) / l2, 0, 1), ex = a.x + dx * t - P.x, ez = a.z + dz * t - P.z, d = ex * ex + ez * ez; if (d < bd) { bd = d; bi = i; bt = t; } }
    if (bd > 30 * 30) { A.count = 0; return; }
    let n = 0, seg = bi, segT = bt, walked = 0, next = 9 + (G.time * 6) % 7; const spacing = 7, maxD = 72;
    this.arrowMat.color.set(H.routeCol || '#ffd23d').multiplyScalar(1.1);
    while (seg < R.length - 1 && n < 12) {
      const a = R[seg], b = R[seg + 1], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, left = L * (1 - segT);
      if (walked + left < next) { walked += left; seg++; segT = 0; continue; }
      const t = segT + (next - walked) / L; walked = next; segT = t; next += spacing; if (walked > maxD) break;
      const ux = dx / L, uz = dz / L, x = a.x + dx * t - uz * 2.1, z = a.z + dz * t + ux * 2.1; // keep right of the centre line
      _q.setFromAxisAngle(_up, Math.atan2(ux, uz)); _p.set(x, groundHeight(x, z) + 0.06, z); const k = 1 - clamp((walked - 50) / 22, 0, 1); _s.set(1.7, 1, 2.1);
      A.setMatrixAt(n, _m.compose(_p, _q, _s)); A.setColorAt(n, _c.setRGB(k, k, k)); n++;
    }
    A.count = n; if (n) { A.instanceMatrix.needsUpdate = true; if (A.instanceColor) A.instanceColor.needsUpdate = true; }
  }
  // m: {x,z,y?,r,color,style,prompt,onUse,onEnter,auto,inVehicle:bool|'only',blip:{type,glyph,color,far},when:fn,
  //     obj (follow an entity), yaw (bay / gate orientation), h (height of a tag or glint)}
  add(m) { m.r = m.r || 1.6; m.y = m.y ?? groundHeight(m.x, m.z); m.color = m.color ?? 0xffd23d; m.style = m.style || 'ring'; m.active = true; this.list.push(m); return m; }
  remove(m) { if (!m) return; const i = this.list.indexOf(m); if (i >= 0) this.list.splice(i, 1); this.inside.delete(m); m.active = false; if (G.player && G.player.interact === m) G.player.interact = null; }
  addBlip(b) { this.blips.push(b); return b; } // {x,z | obj, color, icon, name, route}
  removeBlip(b) { if (!b) return; const i = this.blips.indexOf(b); if (i >= 0) this.blips.splice(i, 1); }

  update(dt) {
    const P = G.player, t = G.time;
    let best = null, bd = Infinity;
    const vis = this._vis || (this._vis = []); vis.length = 0;
    const inVeh = P.inVehicle, cine = G.hud && G.hud.cinema;
    for (let i = 0; i < this.list.length; i++) {
      const m = this.list[i];
      if (m.obj) { const o = m.obj; if (o.removed || o.dead) { this.inside.delete(m); continue; } m.x = o.x; m.z = o.z; m.y = o.y ?? groundHeight(o.x, o.z); }
      if (m.when && !m.when()) { this.inside.delete(m); continue; }
      const d = dist2(P.x, P.z, m.x, m.z);
      if (!SILENT.has(m.style) && !cine && d < 150 && Math.abs(m.y - P.y) < 30) { m._d = d; vis.push(m); }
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
    let n = 0;
    for (let i = 0; i < POOL; i++) { const o = this.pool[i]; o.floor.visible = o.line.visible = o.chev.visible = o.glint.visible = o.icon.visible = o.posts[0].visible = o.posts[1].visible = false; }
    // nothing may sit in front of the lens: every mark fades out inside about 3 m of the camera
    const near = (x, y, z) => { const dx = x - cam.position.x, dy = y - cam.position.y, dz = z - cam.position.z; return clamp((Math.sqrt(dx * dx + dy * dy + dz * dz) - 1.6) / 1.4, 0, 1); };
    for (const m of vis) {
      if (n >= POOL) break;
      const look = lookOf(m), d = m._d, hot = m._in || m === best;
      const o = this.pool[n];
      let used = false;
      const fade = (near0, far, edge = 8) => clamp((far - d) / edge, 0, 1) * clamp((d - near0) / Math.max(0.01, edge * 0.5), 0, 1);
      const faceCam = (obj, x, y, z) => { obj.position.set(x, y, z); obj.rotation.set(0, Math.atan2(cam.position.x - x, cam.position.z - z), 0); };
      if (look === 'ring' || look === 'door') {
        // a small round icon on the door (a building's entrance, a room's exit) or at chest height on the spot (a phone,
        // a counter, a property sign); only close up, and never on the ground
        const maxD = P.interior ? (look === 'door' ? 6 : 4.5) : 15, a = clamp((maxD - d) / 2.5, 0, 1) * (hot ? 0.95 : 0.7);
        if (a > 0.01) {
          const dp = m.poi && m.poi.door, x = dp ? dp.x + m.poi.dir.x * 0.12 : m.x, z = dp ? dp.z + m.poi.dir.z * 0.12 : m.z, y = (dp ? groundHeight(x, z) : m.y) + (m.h ?? (look === 'door' ? 2.3 : 1.45));
          const k = a * near(x, y, z);
          if (k > 0.01) {
            used = true; o.icon.visible = true; o.icon.position.set(x, y, z); o.icon.quaternion.copy(cam.quaternion);
            o.icon.scale.setScalar((0.17 + d * 0.006) * (hot ? 1 + Math.sin(t * 6) * 0.08 : 1)); o.icon.material.color.setHex(m.color); o.icon.material.opacity = k;
          }
        }
      } else if (look === 'bay') {
        // only from a car, and only when the spot is coming up
        const a = (inVeh ? 1 : 0.0) * clamp((60 - d) / 20, 0, 1) * 0.55 * (0.8 + night * 0.4);
        if (a > 0.01) {
          used = true; o.floor.visible = true; o.floor.material.map = this.T.bay; o.floor.material.blending = THREE.AdditiveBlending; o.floor.material.opacity = a * near(m.x, m.y, m.z); o.floor.material.color.setHex(m.color);
          const yaw = m.yaw ?? (m._yaw ?? (m._yaw = Math.atan2(m.x - P.x, m.z - P.z)));
          o.floor.position.set(m.x, m.y + 0.04, m.z); o.floor.rotation.set(0, yaw, 0); o.floor.scale.set(m.w || 2.9, 1, m.l || 5.6);
        }
      } else if (look === 'gate') {
        const a = clamp((140 - d) / 40, 0, 1);
        if (a > 0.01) {
          used = true;
          const yaw = m.yaw ?? (m._yaw ?? (m._yaw = Math.atan2(m.x - P.x, m.z - P.z))), w = Math.min(m.r * 0.75, 7), lx = Math.cos(yaw), lz = -Math.sin(yaw);
          for (let k = 0; k < 2; k++) { const s = k ? 1 : -1, p = o.posts[k], px = m.x + lx * w * s, pz = m.z + lz * w * s; p.visible = true; p.position.set(px, groundHeight(px, pz), pz); const nk = a * near(px, p.position.y + 0.8, pz); p.material.color.setHex(m.color); p.material.opacity = 0.85 * nk; const fl = p.children[0]; fl.material.color.setHex(m.color); fl.material.opacity = (0.55 + 0.35 * Math.sin(t * 9 + k * 2.1 + n)) * nk * (0.6 + night * 0.6); fl.rotation.set(0, Math.atan2(cam.position.x - px, cam.position.z - pz) - 0, 0); }
          o.line.visible = true; o.line.position.set(m.x, m.y + 0.05, m.z); o.line.rotation.set(0, yaw, 0); o.line.scale.set(w * 2, 1, 0.45); o.line.material.color.setHex(m.color); o.line.material.opacity = 0.32 * a;
        }
      } else if (look === 'chevron') {
        const a = P.interior ? 0 : fade(3.5, 40) * 0.75; // never indoors
        if (a > 0.01) { used = true; o.chev.visible = true; faceCam(o.chev, m.x, m.y + (m.h ?? 1.25) + Math.sin(t * 2.2 + n) * 0.06, m.z); o.chev.scale.setScalar(0.34 * (1 + d / 40)); o.chev.material.color.setHex(m.color); o.chev.material.opacity = a * near(o.chev.position.x, o.chev.position.y, o.chev.position.z); }
      } else if (look === 'tag') {
        // a small mark over whoever (or whatever) you are looking for: there at a distance, gone by the time you can talk
        const ob = m.obj, inCar = ob && ob.vehicle && !ob.s;
        const a = inCar || P.interior ? 0 : clamp((d - 9) / 8, 0, 1) * clamp((160 - d) / 40, 0, 1) * 0.8;
        if (a > 0.01) {
          used = true; o.chev.visible = true;
          const h = m.h ?? ((ob && ob.ch && ob.ch.look ? ob.ch.look.height || 1 : 1) * 1.95 + 0.35);
          faceCam(o.chev, m.x, m.y + h + Math.sin(t * 2.4 + n) * 0.05, m.z); o.chev.scale.setScalar(0.11 + d * 0.0105); o.chev.material.color.setHex(m.color); o.chev.material.opacity = a * near(o.chev.position.x, o.chev.position.y, o.chev.position.z);
        }
      } else if (look === 'glint') {
        const a = clamp((26 - d) / 8, 0, 1);
        if (a > 0.01) {
          used = true; o.glint.visible = true; const tw = Math.max(0, Math.sin(t * 2.7 + n * 1.7)), k = 0.2 + 0.8 * tw * tw * tw;
          faceCam(o.glint, m.x, m.y + (m.h ?? 0.4), m.z); o.glint.rotation.z = t * 0.8; o.glint.scale.setScalar((0.28 + 0.32 * k) * (1 + d / 30)); o.glint.material.opacity = a * (0.35 + 0.65 * k) * near(o.glint.position.x, o.glint.position.y, o.glint.position.z); o.glint.material.color.setHex(0xfff4d8);
        }
      }
      if (used) n++;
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
