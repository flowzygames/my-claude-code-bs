// Interiors in place. Every enterable door in the city has a room behind it, built inside the real building and lined
// up with its real doorway, so you walk in off the street and back out again with nothing in between: no fade, no cut,
// no remote room. The generators (shopint.js, venuefloor.js, bldgint.js) still lay a room out in their own local frame
// ("source" coordinates around OX/OZ or BX/BZ); a Frame is the rigid quarter-turn-plus-translation that puts that frame
// where the building is. Geometry is moved vertex by vertex after the light bake, colliders as they are made, and the
// layout (spots, zones, cameras, lights...) once the room is built.
//
// This file owns what every in-place room shares:
//   * Frame / Regions: source -> world transforms (a room and its annexes can each have their own frame and level)
//   * floor zones: walkable levels inside a building (map.js IFLOORS), so a vault can sit under a bank and a corridor over a lobby
//   * facade holes: where the city's facade shader stops drawing so the real room shows through its window and door
//   * carving: the building's solid collider gives way to the loaded room's own walls, and comes back when it unloads
//   * doors: real hinged leaves that swing open for the player and for people walking through
//   * the streaming manager (InWorld): which rooms are loaded around the player, built in time slices, unloaded when far,
//     never two that overlap; where the player is (inside which room), and the light blend across the threshold.
// The shop, venue and building systems plan their own rooms (where they fit in the building) and run what happens inside.
import * as THREE from 'three';
import { G } from '../g.js';
import * as M from './map.js';
import { FX } from './facade.js';
import { world } from './city.js';
import { clamp } from '../util.js';

const HALF = Math.PI / 2, _who = [];
const COMING = new Set(['goto', 'follow', 'attack', 'arrest', 'flee', 'chase', 'gawk', 'hide']); // people on their way somewhere: doors open for them
// ================================================================ frames
// world = W + R(rot) * (source - A), y + dy. rot is a number of quarter turns; a source yaw a becomes a + rot * 90°.
// R maps the source +z (yaw 0) onto the world direction (sin th, cos th): x' = c x + s z, z' = -s x + c z.
export class Frame {
  constructor(ax, az, wx, wz, rot, dy = 0) { this.set(ax, az, wx, wz, rot, dy); }
  set(ax, az, wx, wz, rot, dy = 0) {
    this.ax = ax; this.az = az; this.wx = wx; this.wz = wz; this.rot = ((Math.round(rot) % 4) + 4) % 4; this.dy = dy;
    this.th = this.rot * HALF; this.c = [1, 0, -1, 0][this.rot]; this.s = [0, 1, 0, -1][this.rot]; return this;
  }
  X(x, z) { return this.wx + this.c * (x - this.ax) + this.s * (z - this.az); }
  Z(x, z) { return this.wz - this.s * (x - this.ax) + this.c * (z - this.az); }
  // a direction (no translation)
  dx(x, z) { return this.c * x + this.s * z; }
  dz(x, z) { return -this.s * x + this.c * z; }
  yaw(a) { return a + this.th; }
  // world -> source
  sx(x, z) { const dx = x - this.wx, dz = z - this.wz; return this.ax + this.c * dx - this.s * dz; }
  sz(x, z) { const dx = x - this.wx, dz = z - this.wz; return this.az + this.s * dx + this.c * dz; }
  rect(x0, z0, x1, z1, out = {}) {
    const ax = this.X(x0, z0), az = this.Z(x0, z0), bx = this.X(x1, z1), bz = this.Z(x1, z1);
    out.x0 = Math.min(ax, bx); out.x1 = Math.max(ax, bx); out.z0 = Math.min(az, bz); out.z1 = Math.max(az, bz); return out;
  }
  // a THREE matrix doing the same (for pooled objects laid out in source coordinates)
  matrix(m = new THREE.Matrix4()) { m.makeRotationY(this.th); m.setPosition(this.wx - (this.c * this.ax + this.s * this.az), this.dy, this.wz - (-this.s * this.ax + this.c * this.az)); return m; }
}
// source-space boxes, each with its own frame: a point uses the first region that contains it, else the last one
export class Regions {
  constructor(list) { this.list = list; }
  pick(x, z) { const L = this.list; for (let i = 0; i < L.length - 1; i++) { const r = L[i]; if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r.f; } return L[L.length - 1].f; }
  get main() { return this.list[this.list.length - 1].f; }
}

// move baked builder buckets from source to world (after the light bake, which works in source space)
export function xformBuilder(B, regs) {
  for (const k of B.buckets.values()) {
    const P = k.p, N = k.n, n = k.v;
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], z = P[i * 3 + 2], f = regs.pick(x, z);
      P[i * 3] = f.X(x, z); P[i * 3 + 2] = f.Z(x, z); P[i * 3 + 1] += f.dy;
      const nx = N[i * 3], nz = N[i * 3 + 2]; N[i * 3] = f.dx(nx, nz); N[i * 3 + 2] = f.dz(nx, nz);
    }
  }
}
// move a collider box made in source space (boxes are made through this while a room is built)
export function colBox(regs, x0, z0, x1, z1, y0, y1, flags) {
  const f = regs.pick((x0 + x1) / 2, (z0 + z1) / 2), r = f.rect(x0, z0, x1, z1, _r);
  return G.col.addBox(r.x0, r.z0, r.x1, r.z1, y0 + f.dy, y1 + f.dy, flags);
}
const _r = {};
// move the layout a generator produced. Only values inside the source window are touched, so local helpers (offsets in
// metres from the room corner) and things already in world space pass through untouched. Points get their level's y.
export function xformData(obj, regs, inSrc, seen = new Set()) {
  if (!obj || typeof obj !== 'object' || seen.has(obj)) return;
  if ((typeof Node !== 'undefined' && obj instanceof Node) || obj === window) return; // (a page element reached through some live object: never walk into the DOM)
  if (obj.isObject3D || obj.isMaterial || obj.isBufferGeometry || obj.purged !== undefined || ('q' in obj && 'dead' in obj && 'y1' in obj)) return; // three.js objects, collider boxes
  seen.add(obj);
  if (Array.isArray(obj)) {
    // [x, y, z, ...] light rigs
    if (obj.length >= 3 && typeof obj[0] === 'number' && typeof obj[2] === 'number' && inSrc(obj[0], obj[2])) { const f = regs.pick(obj[0], obj[2]), x = obj[0], z = obj[2]; obj[0] = f.X(x, z); obj[2] = f.Z(x, z); if (typeof obj[1] === 'number') obj[1] += f.dy; return; }
    for (const v of obj) xformData(v, regs, inSrc, seen); return;
  }
  let f = null;
  if (typeof obj.x0 === 'number' && typeof obj.z0 === 'number' && typeof obj.x1 === 'number' && typeof obj.z1 === 'number' && inSrc(obj.x0, obj.z0)) {
    f = regs.pick((obj.x0 + obj.x1) / 2, (obj.z0 + obj.z1) / 2); const r = f.rect(obj.x0, obj.z0, obj.x1, obj.z1, {}); obj.x0 = r.x0; obj.z0 = r.z0; obj.x1 = r.x1; obj.z1 = r.z1;
    if (typeof obj.y1 === 'number' && f.dy) obj.y1 += f.dy; if (typeof obj.y0 === 'number' && f.dy) obj.y0 += f.dy; obj.dy = f.dy;
  }
  if (typeof obj.x === 'number' && typeof obj.z === 'number' && inSrc(obj.x, obj.z)) {
    const g = regs.pick(obj.x, obj.z), x = obj.x, z = obj.z; obj.x = g.X(x, z); obj.z = g.Z(x, z);
    if (typeof obj.yaw === 'number') obj.yaw = g.yaw(obj.yaw);
    if (g.dy) obj.y = (typeof obj.y === 'number' ? obj.y : 0) + g.dy;
    f = f || g;
  }
  if (typeof obj.hx === 'number' && typeof obj.hz === 'number' && inSrc(obj.hx, obj.hz)) { const g = regs.pick(obj.hx, obj.hz), x = obj.hx, z = obj.hz; obj.hx = g.X(x, z); obj.hz = g.Z(x, z); }
  if (f && obj.frot === undefined) obj.frot = f.th; // the frame turn, for pooled props laid out along source axes
  for (const k in obj) { const v = obj[k]; if (v && typeof v === 'object') xformData(v, regs, inSrc, seen); }
}

// ================================================================ floor zones, facade holes, building carving
export function addFloor(z) { M.IFLOORS.push(z); M.floorsChanged(); cutsDirty = true; return z; }
export function removeFloors(list) { for (const z of list) { const i = M.IFLOORS.indexOf(z); if (i >= 0) M.IFLOORS.splice(i, 1); } M.floorsChanged(); cutsDirty = true; }
// the street-level floors of the loaded rooms (the room and its doorways) cut the block's ground slab, which lies at kerb
// height over every block, so the room's own floor shows (facade.js uCutA); the nearest 24 get the slots
let cutsDirty = false;
export function setCuts() {
  cutsDirty = false; const P = G.player, cx = P ? P.x : 0, cz = P ? P.z : 0, L = [];
  for (const f of M.IFLOORS) if (f.hole && !f.ramp && Math.abs(f.h) < 0.05) L.push(f);
  if (L.length > 24) L.sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - cx, (a.z0 + a.z1) / 2 - cz) - Math.hypot((b.x0 + b.x1) / 2 - cx, (b.z0 + b.z1) / 2 - cz));
  const n = Math.min(24, L.length); FX.uCutN.value = n;
  for (let i = 0; i < n; i++) { const f = L[i]; FX.uCutA.value[i].set(f.x0, f.z0, f.x1, f.z1); }
}

const HOLES = [];
export function setHoles() {
  // the nearest openings get the shader's 16 slots
  const P = G.player, cx = P ? P.x : 0, cz = P ? P.z : 0;
  HOLES.sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - cx, (a.z0 + a.z1) / 2 - cz) - Math.hypot((b.x0 + b.x1) / 2 - cx, (b.z0 + b.z1) / 2 - cz));
  const n = Math.min(16, HOLES.length); FX.uHoleN.value = n;
  for (let i = 0; i < n; i++) { const h = HOLES[i]; FX.uHoleA.value[i].set(h.x0, h.z0, h.x1, h.z1); FX.uHoleB.value[i].set(h.y0, h.y1, 0, 0); }
}
export function addHoles(list) { for (const h of list) HOLES.push(h); setHoles(); }
export function removeHoles(list) { for (const h of list) { const i = HOLES.indexOf(h); if (i >= 0) HOLES.splice(i, 1); } setHoles(); }

// is a point inside a building's footprint? (the static city, whatever rooms are loaded and carved out of it right now: a
// plan must not depend on which neighbours happen to be loaded when it is made)
let BGRID = null;
export function inBuilding(x, z, pad = 0.3) {
  if (!BGRID) { BGRID = new Map(); for (const b of world.buildingRects || []) for (let i = Math.floor((b.x0 - 1) / 50); i <= Math.floor((b.x1 + 1) / 50); i++) for (let j = Math.floor((b.z0 - 1) / 50); j <= Math.floor((b.z1 + 1) / 50); j++) { const k = i + ',' + j; let a = BGRID.get(k); if (!a) BGRID.set(k, a = []); a.push(b); } }
  const a = BGRID.get(Math.floor(x / 50) + ',' + Math.floor(z / 50)); if (!a) return false;
  for (const b of a) if (x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad) return true;
  return false;
}
// building rect -> its record in world.buildingRects (the solid collider and how tall it is)
let RECTS = null;
export function buildingFor(r) {
  if (!r) return null;
  if (!RECTS) { RECTS = new Map(); for (const b of world.buildingRects || []) RECTS.set(b.x0.toFixed(2) + ',' + b.z0.toFixed(2) + ',' + b.x1.toFixed(2) + ',' + b.z1.toFixed(2), b); }
  return RECTS.get(r.x0.toFixed(2) + ',' + r.z0.toFixed(2) + ',' + r.x1.toFixed(2) + ',' + r.z1.toFixed(2)) || null;
}
// the building's collider minus the loaded rooms: an xz grid on the cut lines; in each cell the solid height intervals left
// once the cuts over it are taken out (a ground-floor room, a corridor upstairs, a lift shaft), merged along x
const CARVED = new Map(); // building record -> { cuts: [{x0,z0,x1,z1,y0?,y1}], boxes: [] }
export function carve(b, cut, on) {
  if (!b || !b.col) return;
  let c = CARVED.get(b); if (!c) { c = { cuts: [], boxes: [] }; CARVED.set(b, c); }
  if (on) c.cuts.push(cut); else { const i = c.cuts.indexOf(cut); if (i >= 0) c.cuts.splice(i, 1); }
  if (c.boxes.length) { G.col.purge(c.boxes); c.boxes.length = 0; }
  if (!c.cuts.length) { b.col.dead = false; CARVED.delete(b); return; }
  b.col.dead = true;
  const B = b.col, xs = new Set([B.x0, B.x1]), zs = new Set([B.z0, B.z1]);
  const cuts = c.cuts.map((q) => ({ x0: clamp(q.x0, B.x0, B.x1), z0: clamp(q.z0, B.z0, B.z1), x1: clamp(q.x1, B.x0, B.x1), z1: clamp(q.z1, B.z0, B.z1), y0: Math.max(B.y0, q.y0 ?? B.y0), y1: Math.min(B.y1, q.y1) }));
  for (const q of cuts) { xs.add(q.x0); xs.add(q.x1); zs.add(q.z0); zs.add(q.z1); }
  const X = [...xs].sort((a, b2) => a - b2), Z = [...zs].sort((a, b2) => a - b2);
  const solid = (mx, mz) => {
    let iv = [[B.y0, B.y1]];
    for (const q of cuts) {
      if (!(mx > q.x0 && mx < q.x1 && mz > q.z0 && mz < q.z1) || q.y1 <= q.y0) continue;
      const out = [];
      for (const [a, b2] of iv) { if (q.y1 <= a || q.y0 >= b2) { out.push([a, b2]); continue; } if (q.y0 > a) out.push([a, q.y0]); if (q.y1 < b2) out.push([q.y1, b2]); }
      iv = out;
    }
    return iv;
  };
  for (let j = 0; j < Z.length - 1; j++) {
    if (Z[j + 1] - Z[j] < 1e-4) continue;
    const mz = (Z[j] + Z[j + 1]) / 2; let run = null;
    const flush = () => { if (!run) return; for (const [a, b2] of run.iv) if (b2 - a > 0.01) c.boxes.push(G.col.addBox(run.x0, Z[j], run.x1, Z[j + 1], a, b2, a > B.y0 + 0.01 ? { noCam: false } : null)); run = null; };
    for (let i = 0; i < X.length - 1; i++) {
      if (X[i + 1] - X[i] < 1e-4) continue;
      const iv = solid((X[i] + X[i + 1]) / 2, mz), key = iv.map((q) => q[0].toFixed(3) + '-' + q[1].toFixed(3)).join(',');
      if (run !== null && run.key === key) run.x1 = X[i + 1];
      else { flush(); run = { x0: X[i], x1: X[i + 1], iv, key }; }
    }
    flush();
  }
}

// ================================================================ doors
// A hinged leaf at a doorway: hinge at (hx, hz), the closed leaf running along the unit vector (ux, uz) for w metres, swinging
// towards (nx, nz) (into the room). Opens for the player and for anyone walking through, unless locked.
const DOOR_GEO = new THREE.BoxGeometry(1, 1, 1); DOOR_GEO.translate(0.5, 0.5, 0); DOOR_GEO.userData.shared = true;
const MATS_D = {};
function doorMat(hex, glass) { const k = hex + (glass ? 'g' : ''); return MATS_D[k] || (MATS_D[k] = glass ? new THREE.MeshStandardMaterial({ color: hex, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.3, depthWrite: false }) : new THREE.MeshLambertMaterial({ color: hex })); }
export class Door {
  constructor(o) {
    Object.assign(this, { h: 2.15, t: 0.05, y: 0, hex: 0x6a6e74, glass: false, locked: false, auto: true, open: 0, want: 0, swing: 1.5, kind: 'door' }, o);
    const g = this.root = new THREE.Group(); g.position.set(this.hx, this.y, this.hz); g.rotation.y = this.base = Math.atan2(-this.uz, this.ux);
    // the hinge turns the leaf towards n: sign of the cross product of u and n
    this.dir = this.dirIn = (this.ux * this.nz - this.uz * this.nx) > 0 ? -1 : 1;
    const frameM = doorMat(0x1c1e22, false);
    if (this.glass) {
      const fr = 0.07;
      for (const [x, y, w, h] of [[0, 0, fr, this.h], [this.w - fr, 0, fr, this.h], [0, 0, this.w, 0.1], [0, this.h - fr, this.w, fr], [0, 0.98, this.w, 0.05]]) { const m = new THREE.Mesh(DOOR_GEO, frameM); m.scale.set(w, h, this.t + 0.01); m.position.set(x, y, 0); g.add(m); }
      const pane = new THREE.Mesh(DOOR_GEO, doorMat(0xd8eef8, true)); pane.scale.set(this.w - fr * 2, this.h - 0.1 - fr, 0.02); pane.position.set(fr, 0.1, 0); pane.renderOrder = 3; g.add(pane);
      const bar = new THREE.Mesh(DOOR_GEO, doorMat(0xc8ccd0, false)); bar.scale.set(this.w * 0.55, 0.04, 0.05); bar.position.set(this.w * 0.35, 1.0, 0.05); g.add(bar);
    } else {
      const m = new THREE.Mesh(DOOR_GEO, doorMat(this.hex, false)); m.scale.set(this.w, this.h, this.t); m.position.z = -this.t / 2; g.add(m);
      const k = new THREE.Mesh(DOOR_GEO, doorMat(0xc8ccd0, false)); k.scale.set(0.12, 0.04, this.t + 0.1); k.position.set(this.w - 0.2, 1.0, -this.t / 2 - 0.05); g.add(k);
    }
    for (const c of g.children) { c.castShadow = false; c.receiveShadow = false; }
    sill(this, this.w);
    this.cx = this.hx + this.ux * this.w / 2; this.cz = this.hz + this.uz * this.w / 2;
    const ex = this.hx + this.ux * this.w, ez = this.hz + this.uz * this.w, t = 0.08;
    this.col = G.col.addBox(Math.min(this.hx, ex) - (this.uz ? t : 0), Math.min(this.hz, ez) - (this.ux ? t : 0), Math.max(this.hx, ex) + (this.uz ? t : 0), Math.max(this.hz, ez) + (this.ux ? t : 0), this.y, this.y + this.h + 0.1, { noCam: false, door: true });
  }
  near(x, z, r) { return (x - this.cx) * (x - this.cx) + (z - this.cz) * (z - this.cz) < r * r; }
  tick(dt, who) {
    if (!this.locked && this.auto) {
      let w = 0, by = null; const P = G.player, r = this.kind === 'front' ? 2.2 : 1.7;
      if (P && Math.abs(P.y - this.y) < 1.6 && this.near(P.x, P.z, r) && !P.inVehicle) { w = 1; by = P; }
      else if (who) for (const p of who) { if (!p.dead && !p.removed && Math.abs(p.y - this.y) < 1.6 && (COMING.has(p.state) || p.moving) && this.near(p.x, p.z, 1.6)) { w = 1; by = p; break; } }
      // a closed door swings away from whoever opens it (out to the street when you leave, in when you come in), so the
      // leaf is never between the walker and the camera following behind
      if (w && this.open < 0.05 && by && this.both !== false) this.dir = this.dirIn * (((by.x - this.cx) * this.nx + (by.z - this.cz) * this.nz) > 0 ? -1 : 1);
      this.want = w;
    } else if (this.locked) this.want = 0;
    const o = this.open; this.open += (this.want - this.open) * Math.min(1, dt * (this.want > this.open ? 7 : 4));
    if (Math.abs(this.open - o) > 1e-4 || this._f) { this._f = false; this.root.rotation.y = this.base + this.open * this.swing * this.dir; }
    this.col.dead = this.open > 0.35; this.col.locked = !!this.locked || !this.auto;
  }
  dispose() { G.col.purge([this.col]); if (this.root.parent) this.root.parent.remove(this.root); }
}

// a street door's sill: the room's floor is at 0, the pavement at kerb height; a step on the outside of the door plane
// closes the gap between them (doors at street level that open on the street or the alley)
const SILL_M = new THREE.MeshLambertMaterial({ color: 0x8a8a86 });
function sill(d, w) {
  if (!(d.kind === 'front' || d.kind === 'back') || Math.abs(d.y) > 0.05 || d.sill === false) return;
  const m = new THREE.Mesh(DOOR_GEO, SILL_M), out = (d.ux * (d.nz || 0) - d.uz * (d.nx || 0)) > 0 ? -1 : 1; // local -z or +z points out of the room
  m.scale.set(w, 0.15, 0.1); m.position.set(0, -0.001, out * 0.05); m.castShadow = m.receiveShadow = false; d.root.add(m);
}
// A roll-up door across an opening from (hx, hz) along (ux, uz) for w metres, h tall: it rolls up into its box for the player
// (and people) when it is unlocked. Same interface as Door.
export class RollDoor {
  constructor(o) {
    Object.assign(this, { h: 4.4, y: 0, locked: false, auto: true, open: 0, want: 0, kind: 'roll', r: 4.2 }, o);
    const g = this.root = new THREE.Group(); g.position.set(this.hx, this.y, this.hz); g.rotation.y = Math.atan2(-this.uz, this.ux);
    const slat = doorMat(0x3a3e44, false), dark = doorMat(0x2a2e34, false);
    this.panel = new THREE.Mesh(DOOR_GEO, slat); this.panel.scale.set(this.w, this.h, 0.06); this.panel.position.z = -0.03; g.add(this.panel);
    this.lines = []; for (let y = 0.25; y < this.h; y += 0.35) { const m = new THREE.Mesh(DOOR_GEO, dark); m.scale.set(this.w, 0.03, 0.08); m.position.set(0, y, -0.04); m.userData.y = y; g.add(m); this.lines.push(m); }
    const box = new THREE.Mesh(DOOR_GEO, dark), sd = (-this.uz * (this.nx || 0) + this.ux * (this.nz || 0)) >= 0 ? 1 : -1; box.scale.set(this.w + 0.2, 0.42, 0.5); box.position.set(-0.1, this.h, 0.28 * sd); g.add(box); // the coil box, on the inside
    for (const c of g.children) { c.castShadow = false; c.receiveShadow = false; }
    sill(this, this.w);
    this.cx = this.hx + this.ux * this.w / 2; this.cz = this.hz + this.uz * this.w / 2;
    const ex = this.hx + this.ux * this.w, ez = this.hz + this.uz * this.w, t = 0.08;
    this.col = G.col.addBox(Math.min(this.hx, ex) - (this.uz ? t : 0), Math.min(this.hz, ez) - (this.ux ? t : 0), Math.max(this.hx, ex) + (this.uz ? t : 0), Math.max(this.hz, ez) + (this.ux ? t : 0), this.y, this.y + this.h, { noCam: false, door: true });
    this._f = true;
  }
  near(x, z, r) { return (x - this.cx) * (x - this.cx) + (z - this.cz) * (z - this.cz) < r * r; }
  tick(dt, who) {
    if (!this.locked && this.auto) {
      let w = 0; const P = G.player;
      if (P && Math.abs(P.y - this.y) < 1.6 && this.near(P.x, P.z, this.r) && !P.inVehicle) w = 1;
      else if (P && P.inVehicle && P.vehicle && this.near(P.vehicle.x, P.vehicle.z, this.r + 3)) w = 1;
      else if (who) for (const p of who) { if (!p.dead && !p.removed && this.near(p.x, p.z, 2.2) && (COMING.has(p.state) || p.moving)) { w = 1; break; } }
      this.want = w;
    } else if (this.locked) this.want = 0;
    const o = this.open; this.open += (this.want - this.open) * Math.min(1, dt * (this.want > this.open ? 1.6 : 1.2));
    if (Math.abs(this.want - this.open) < 0.002) this.open = this.want;
    if (Math.abs(this.open - o) > 1e-5 || this._f) {
      this._f = false; const k = 1 - this.open * 0.93, hh = this.h * k;
      this.panel.scale.y = Math.max(0.02, hh); this.panel.position.y = this.h - hh;
      for (const m of this.lines) { const y = this.h - hh + m.userData.y * k; m.visible = y < this.h - 0.05 && hh > 0.2; m.position.y = y; }
    }
    this.col.dead = this.open > 0.55; this.col.locked = !!this.locked || !this.auto;
  }
  dispose() { G.col.purge([this.col]); if (this.root.parent) this.root.parent.remove(this.root); }
}

// ================================================================ the lift
// One cab for every building: it closes round the player at a lift door, rides up or down the shaft to the other level and
// opens there, with the camera riding inside it. No fade: the doors shut, the floor moves, the doors open. The other end
// can stand elsewhere in the building and face another way (a floor upstairs goes where the building has room for it):
// the cab, and the camera inside it, are moved there and turned while its doors are shut.
const BOX = new THREE.BoxGeometry(1, 1, 1); BOX.userData.shared = true;
export class Lift {
  constructor(scene) {
    const g = this.g = new THREE.Group(); g.name = 'lift cab'; g.visible = false; scene.add(g);
    const wall = doorMat(0x9a9ea4, false), dark = doorMat(0x4a4e54, false), floor = doorMat(0x5a5048, false), light = new THREE.MeshBasicMaterial({ color: 0xfff0d8 });
    const W = this.W = 1.7, H = 2.45;
    const box = (m, x, y, z, sx, sy, sz) => { const o = new THREE.Mesh(BOX, m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); o.castShadow = o.receiveShadow = false; g.add(o); return o; };
    box(floor, 0, -0.03, 0, W, 0.06, W); box(wall, 0, H + 0.03, 0, W, 0.06, W); box(light, 0, H - 0.01, 0, 0.8, 0.02, 0.5);
    box(wall, -W / 2, H / 2, 0, 0.05, H, W); box(wall, W / 2, H / 2, 0, 0.05, H, W);
    box(doorMat(0xc8ccd0, false), -W / 2 + 0.06, 0.95, 0, 0.04, 0.04, W - 0.3);
    this.doors = []; for (const z of [W / 2, -W / 2]) for (const sx of [-1, 1]) { const d = box(dark, sx * W / 4, H / 2, z, W / 2, H, 0.04); d.userData.sx = sx; d.userData.z = z; this.doors.push(d); }
    this.lamp = new THREE.PointLight(0xfff0d8, 0, 4.5, 1.6); this.lamp.position.set(0, H - 0.25, 0); g.add(this.lamp);
    this.ride = null; this._c = new THREE.Vector3(); this._l = new THREE.Vector3();
  }
  get busy() { return !!this.ride; }
  // from / to: {x, z, y, yaw} (yaw: the way out of the cab at that end); done() when the doors are open at the other end
  go(from, to, done = null) {
    const P = G.player; if (this.ride || !P) return false;
    P.controlLocked = true; P.vx = P.vz = 0; P.x = from.x; P.z = from.z; P.yaw = from.yaw + Math.PI;
    this.ride = { from, to, done, t: 0, ph: 'close', y: from.y, T: Math.max(2.4, Math.abs(to.y - from.y) / 1.7) };
    const r = 0.9; this.zone = addFloor({ x0: from.x - r, x1: from.x + r, z0: from.z - r, z1: from.z + r, h: from.y, ramp: { axis: 'x', a0: from.x - r, a1: from.x + r, h0: from.y, h1: from.y } });
    this.g.visible = true; this.g.position.set(from.x, from.y, from.z); this.g.rotation.y = from.yaw; this.lamp.intensity = 2.2; this._doors(1, from.yaw, from.yaw);
    if (G.audio) G.audio.play('door', 0.35);
    return true;
  }
  // doors: k 0 open .. 1 shut, on the side facing yaw (relative to the cab's own turn)
  _doors(k, yaw, cabYaw) {
    const front = Math.cos(yaw - cabYaw) > 0; // +z side of the cab
    for (const d of this.doors) { const mine = (d.userData.z > 0) === front, kk = mine ? k : 1; d.position.x = d.userData.sx * (this.W / 4 + (1 - kk) * this.W / 2 * 0.9); d.visible = kk > 0.02; }
  }
  tick(dt) {
    const R = this.ride, P = G.player; if (!R) return;
    R.t += dt; const f = R.from, t = R.to;
    if (R.ph === 'close') { this._doors(Math.min(1, R.t / 0.6), f.yaw, f.yaw); if (R.t > 0.7) { R.ph = 'move'; R.t = 0; } }
    else if (R.ph === 'move') { const k = Math.min(1, R.t / R.T), e = k * k * (3 - 2 * k); R.y = f.y + (t.y - f.y) * e; if (k >= 1) { R.ph = 'open'; R.t = 0; this._arrive(); if (G.audio) G.audio.play('select', 0.3); } }
    else if (R.ph === 'open') { this._doors(1 - Math.min(1, R.t / 0.6), t.yaw, this.g.rotation.y); if (R.t > 0.65) { this._end(); return; } }
    const at = R.at || f; this.g.position.set(at.x, R.y, at.z); this.zone.h = this.zone.ramp.h0 = this.zone.ramp.h1 = R.y;
    P.x = at.x; P.z = at.z; P.y = R.y; P.vx = P.vz = 0; P.vy = 0; P.onGround = true; P.controlLocked = true;
    // the camera rides in the back corner of the cab
    const cam = G.cam; if (cam) { const y = this.g.rotation.y, c = Math.cos(y), s = Math.sin(y), bx = -0.55, bz = -0.6; this._c.set(at.x + c * bx + s * bz, R.y + 2.05, at.z - s * bx + c * bz); this._l.set(at.x + Math.sin(y) * 0.9, R.y + 1.35, at.z + Math.cos(y) * 0.9); cam.setCine(this._c, this._l, 70); }
  }
  // at the other end, doors still shut: the cab (the camera rides in it) where that end's lift is, turned so its front
  // doors open on the way out (the same as before when the ends line up; front or back doors face either way)
  _arrive() {
    const R = this.ride, t = R.to, f = R.from; R.at = t;
    if (Math.hypot(t.x - f.x, t.z - f.z) > 0.05 || Math.abs(Math.cos(t.yaw - f.yaw)) < 0.7) this.g.rotation.y = t.yaw;
    const r = 0.9, z = this.zone; z.x0 = z.ramp.a0 = t.x - r; z.x1 = z.ramp.a1 = t.x + r; z.z0 = t.z - r; z.z1 = t.z + r; M.floorsChanged();
  }
  _end() {
    const R = this.ride, P = G.player; this.ride = null;
    removeFloors([this.zone]); this.zone = null; this.g.visible = false; this.lamp.intensity = 0;
    P.x = R.to.x; P.z = R.to.z; P.y = R.to.y; P.yaw = R.to.yaw; P.controlLocked = false; P.onGround = true;
    if (G.cam) { G.cam.endCine(); G.cam.yaw = R.to.yaw; }
    if (R.done) try { R.done(); } catch (e) { console.error(e); }
  }
  cancel() { if (this.ride) this._end(); }
}

// ================================================================ streaming
const Q = { lite: { r: 16, n: 2, ms: 2 }, low: { r: 30, n: 6, ms: 3 }, phone: { r: 30, n: 6, ms: 3 }, medium: { r: 40, n: 10, ms: 4 }, high: { r: 48, n: 14, ms: 5 }, ultra: { r: 52, n: 16, ms: 6 } };
export function budget() { const q = G.quality || {}; return q.phone ? Q.phone : Q[q.id] || Q.medium; }
const overlap = (a, b) => a.x0 < b.x1 - 0.01 && a.x1 > b.x0 + 0.01 && a.z0 < b.z1 - 0.01 && a.z1 > b.z0 + 0.01 && a.y0 < b.y1 - 0.01 && a.y1 > b.y0 + 0.01;
export function conflicts(a, b) { for (const p of a) for (const q of b) if (overlap(p, q)) return true; return false; }

// A provider runs one kind of door (shops, buildings, story rooms). It answers:
//   candidates(x, z, r, out)  entries near a point;  plan(e)  where its room goes ({vol:[boxes], front:{x,z}, ...} or null)
//   gen(shell)  a generator that builds the room into shell.group / shell.cols and yields between small steps
//   onUnload(shell), onInside(shell, on, via), activate(shell) / deactivate(shell), sync(shell) (build now, for direct entry)
export class InWorld {
  constructor(scene) {
    this.scene = scene; this.root = new THREE.Group(); this.root.name = 'interiors in place'; scene.add(this.root);
    this.providers = []; this.shells = new Map(); this.queue = []; this.cur = null; this.t = 0; this.scanT = 0; this.inside = null; this.k = 0; this.kT = 0;
    this.stats = { built: 0, unloaded: 0, maxSlice: 0, maxBuild: 0, slices: 0, aborted: 0 };
    this.enabled = true; this._cand = []; this.lift = new Lift(scene);
  }
  provide(p) { this.providers.push(p); }
  shellFor(id) { return this.shells.get(id) || null; }
  // all loaded rooms' volumes (for ped spawns, the map, the camera)
  at(x, z, y = null) {
    for (const s of this.shells.values()) { if (!s.ready) continue; for (const v of s.ins || s.vol) if (x > v.x0 && x < v.x1 && z > v.z0 && z < v.z1 && (y === null || (y > v.y0 - 0.6 && y < v.y1))) return s; }
    return null;
  }
  // the player is in this room now (a direct entry: a test, a mission, the API)
  setInside(s, how = null) {
    const was = this.inside; if (was && was !== s && was.prov.onInside) try { was.prov.onInside(was, false); } catch (e) { console.error(e); }
    this.inside = s; if (s && s.prov.onInside) s.prov.onInside(s, true, how);
  }
  // finish the room in flight now (the remote builders share the generators' module state)
  finish() { const c = this.cur; if (!c) return; this.cur = null; try { for (let r = c.gen.next(); !r.done; r = c.gen.next()); this._ready(c); } catch (e) { console.error(e); this._fail(c); } }
  update(dt) {
    if (!this.enabled || !G.player) return;
    const P = G.player; this.t += dt;
    // ---- what should be loaded
    this.scanT -= dt;
    if (this.scanT <= 0) { this.scanT = 0.4; this._scan(P); if (HOLES.length) setHoles(); if (FX.uCutN.value >= 24) cutsDirty = true; }
    if (cutsDirty) setCuts();
    // ---- build in a slice of this frame
    this._work();
    this.lift.tick(dt);
    // ---- doors
    // (whoever walks up to a door opens it: the room's own people, a companion, a cop on the player's heels, the crew he
    // is fighting. The crowd grid only holds people on foot near the player, which is where the doors are.)
    const CR = G.peds && G.peds.crowd;
    for (const s of this.shells.values()) if (s.ready && s.doors.length) { const own = s.people ? s.people() : null; for (const d of s.doors) d.tick(dt, CR && d.near(P.x, P.z, 40) ? CR.near(d.cx, d.cz, 2.4, _who) : own); }
    // ---- where the player is
    const inS = P.inVehicle ? null : this.lift.busy && this.inside ? this.inside : this.at(P.x, P.z, P.y); // riding the lift between floors is still inside
    if (inS !== this.inside) {
      const was = this.inside; this.inside = inS;
      if (was && was.prov.onInside) try { was.prov.onInside(was, false); } catch (e) { console.error(e); }
      if (inS && inS.prov.onInside) try { inS.prov.onInside(inS, true); } catch (e) { console.error(e); }
    }
    if (G.quality && G.quality.lite) this._liteShow(P);
    this._light(dt);
  }
  // Lite: a room is drawn, and the facade opened over its window and door, only from inside or from its doorstep. Seen from
  // across the street a shop interior is dozens of draw calls for a handful of pixels, and on a slow two-core machine
  // the draw calls are what a frame costs. Nothing else changes: the room stays loaded, its walls and doors stay solid
  // and its people carry on; the painted facade stands in until you walk up. (Cutscenes and pinned rooms always show.)
  _liteShow(P) {
    const cam = G.camera ? G.camera.position : P, all = G.mode === 'cutscene' || !!G.noLiteHide;
    for (const s of this.shells.values()) {
      if (!s.ready) continue;
      let show = all || s === this.inside || !!s.pin;
      if (!show) {
        const f = s.plan.front || s.e, b = s.plan.back, R = s.liteShown ? 9 : 6.5;
        let d = Math.min(Math.hypot(f.x - P.x, f.z - P.z), Math.hypot(f.x - cam.x, f.z - cam.z));
        if (b) d = Math.min(d, Math.hypot((b.ex ?? b.x) - P.x, (b.ez ?? b.z) - P.z));
        show = d < R;
      }
      if (show === s.liteShown) continue;
      s.liteShown = show; s.group.visible = show;
      if (s.holes.length) { if (show) addHoles(s.holes); else removeHoles(s.holes); }
    }
    // the active shop's pooled fittings (cameras, safe, keypad...) follow their room
    const SH = G.shops, pool = SH && SH.int && SH.int.pg;
    // (33 draw calls of small parts that are all indoors: drawn from the doorway in, not from the pavement)
    if (pool) { const cs = SH.cur && SH.cur.shell; let on = all || !cs || cs === this.inside; if (!on && cs.liteShown) { const f = cs.plan.front || cs.e, b = cs.plan.back; on = Math.hypot(f.x - P.x, f.z - P.z) < 4.5 || (!!b && Math.hypot((b.ex ?? b.x) - P.x, (b.ez ?? b.z) - P.z) < 4.5); } pool.visible = on; }
  }
  _scan(P) {
    const B = budget(), cx = P.x, cz = P.z, want = [];
    // Lite: nothing is built for the doors a car drives past (rooms in use stay; the ones near where it stops follow)
    const R = G.quality && G.quality.lite && P.inVehicle && P.vehicle && Math.abs(P.vehicle.speed || 0) > 5 ? 0.01 : B.r;
    for (const pr of this.providers) { const c = pr.candidates(cx, cz, R, this._cand); for (const e of c) { const pl = pr.plan(e); if (!pl) continue; const fx = pl.front ? pl.front.x : e.x, fz = pl.front ? pl.front.z : e.z; let d = Math.hypot(fx - cx, fz - cz); if (pl.back) d = Math.min(d, Math.hypot(pl.back.x - cx, pl.back.z - cz) + 2); want.push({ e, pl, pr, d, id: pr.key(e) }); } }
    // what the player is in or using always stays; then nearest first, skipping anything that overlaps a room already taken
    for (const w of want) { const s = this.shells.get(w.id); if (s && (s === this.inside || s.active || s.pin)) w.d = -1; }
    want.sort((a, b) => a.d - b.d);
    const take = [];
    for (const w of want) { if (take.length >= B.n && w.d >= 0) break; if (take.some((t) => conflicts(t.pl.vol, w.pl.vol))) continue; take.push(w); }
    const keep = new Set(take.map((t) => t.id));
    for (const [id, s] of this.shells) if (!keep.has(id) && s !== this.inside && !s.active && !s.pin) this.unload(s);
    for (const t of take) if (!this.shells.has(t.id)) this._queue(t);
    this.queue.sort((a, b) => a.d - b.d);
    this.near = take;
  }
  _queue(t) {
    const s = { id: t.id, e: t.e, plan: t.pl, prov: t.pr, d: t.d, ready: false, group: new THREE.Group(), cols: [], doors: [], holes: [], floors: [], vol: t.pl.vol, cuts: [], meshes: [] };
    s.group.name = 'in place ' + t.id; this.shells.set(t.id, s); this.queue.push(s);
  }
  _work() {
    const B = budget(), t0 = performance.now(); let n = 0;
    while (this.queue.length || this.cur) {
      if (!this.cur) { const s = this.queue.shift(); if (!this.shells.has(s.id) || s.ready) continue; this.cur = s; s.gen = s.prov.gen(s); s.t0 = t0; s.ms = 0; }
      const s = this.cur, a = performance.now();
      let r; try { r = s.gen.next(); } catch (e) { console.error('[inworld] build failed', s.id, e); this._fail(s); this.cur = null; continue; }
      const dtm = performance.now() - a; s.ms += dtm; s.step = (s.step || 0) + 1; if (dtm > this.stats.maxSlice) { this.stats.maxSlice = dtm; this.stats.maxAt = s.id + '#' + s.step; } if (dtm > 8) (this.stats.slow || (this.stats.slow = [])).push(s.id.slice(0, 14) + '#' + s.step + ':' + dtm.toFixed(0)); this.stats.slices++; n++;
      if (r.done) { this.cur = null; this._ready(s); }
      if (performance.now() - t0 > B.ms) break;
    }
    void n;
  }
  // build one now (somebody walked straight in, a test, a mission): finishes whatever is in flight first
  sync(s) {
    if (s.ready) return s;
    if (this.cur && this.cur !== s) { const c = this.cur; try { for (let r = c.gen.next(); !r.done; r = c.gen.next()); this._ready(c); } catch (e) { console.error(e); this._fail(c); } this.cur = null; }
    if (this.cur === s) { try { for (let r = s.gen.next(); !r.done; r = s.gen.next()); } catch (e) { console.error(e); this._fail(s); this.cur = null; return null; } this.cur = null; this._ready(s); return s; }
    const i = this.queue.indexOf(s); if (i >= 0) this.queue.splice(i, 1);
    s.gen = s.prov.gen(s); try { for (let r = s.gen.next(); !r.done; r = s.gen.next()); } catch (e) { console.error(e); this._fail(s); return null; }
    this._ready(s); return s;
  }
  // load the room for an entry right now if it is not loaded (overlapping rooms make way)
  ensure(pr, e) {
    const id = pr.key(e); let s = this.shells.get(id); if (s && s.ready) return s;
    const pl = pr.plan(e); if (!pl) return null;
    for (const o of [...this.shells.values()]) if (o !== s && conflicts(o.vol, pl.vol)) { if (o === this.inside || o.active) { if (o.prov.deactivate) o.prov.deactivate(o, true); } this.unload(o, true); }
    if (!s) { this._queue({ id, e, pl, pr, d: 0 }); s = this.shells.get(id); }
    return this.sync(s);
  }
  _ready(s) {
    s.ready = true; this.stats.built++; s.group.traverse((o) => { if (o.isMesh && o.geometry && !o.geometry.userData.shared) this.stats.geoMade = (this.stats.geoMade || 0) + 1; }); if (s.ms > this.stats.maxBuild) this.stats.maxBuild = s.ms;
    this.root.add(s.group);
    if (s.holes.length) addHoles(s.holes);
    s.liteShown = true;
    for (const c of s.cuts) carve(c.b, c, true);
    if (s.prov.onReady) s.prov.onReady(s);
  }
  _fail(s) { this.stats.aborted++; s.failed = true; this.unload(s, true); if (s.e) s.e._noInWorld = true; }
  unload(s, force = false) {
    if (!this.shells.has(s.id)) return;
    if (!force && (s === this.inside || s.active || s.pin)) return;
    if (this.cur === s) { this.cur = null; }
    const i = this.queue.indexOf(s); if (i >= 0) this.queue.splice(i, 1);
    this.shells.delete(s.id); this.stats.unloaded++;
    if (s === this.inside) { this.inside = null; if (s.prov.onInside) try { s.prov.onInside(s, false); } catch (e) { console.error(e); } }
    if (s.prov.onUnload) try { s.prov.onUnload(s); } catch (e) { console.error(e); }
    if (s.cols.length) G.col.purge(s.cols); s.cols.length = 0;
    for (const d of s.doors) d.dispose(); s.doors.length = 0;
    if (s.ready) { if (s.holes.length) removeHoles(s.holes); for (const c of s.cuts) carve(c.b, c, false); }
    if (s.floors.length) removeFloors(s.floors); s.floors.length = 0;
    s.group.traverse((o) => { if (o.isMesh && o.geometry && !o.geometry.userData.shared && !o.geometry.userData.freed) { o.geometry.dispose(); o.geometry.userData.freed = true; this.stats.geoFreed = (this.stats.geoFreed || 0) + 1; } });
    if (s.group.parent) s.group.parent.remove(s.group);
    s.ready = false; s.dead = true;
  }
  clear() { for (const s of [...this.shells.values()]) { if (s.active && s.prov.deactivate) s.prov.deactivate(s, true); this.unload(s, true); } this.inside = null; }
  // ---- light: the sky's interior mode follows the camera across the threshold
  _light(dt) {
    const cam = G.camera, P = G.player; if (!G.sky || !cam) return;
    // the player's own depth into the room leads; the camera inside a room (looking in from the doorway) adds to it
    let tgt = 0, s = P.inVehicle ? null : this.inside;
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    if (s && s.prov.depth) tgt = clamp(s.prov.depth(s, P.x, P.z) / 1.6, 0, 1) * 0.85;
    const sc = P.inVehicle ? null : this.at(cx, cz, cy);
    if (sc && sc.prov.depth) { tgt = Math.max(tgt, clamp(sc.prov.depth(sc, cx, cz) / 1.6, 0, 1)); s = s || sc; }
    // (a depth that comes back non-finite, from a room plan missing a size, must not get into k: k is smoothed frame to
    // frame, so it would stay non-finite and take the sky's grade and exposure with it: a black or blue screen)
    if (!Number.isFinite(tgt)) { tgt = 0; this.stats.badDepth = (this.stats.badDepth || 0) + 1; }
    if (!Number.isFinite(this.k)) this.k = 0;
    this.k += (tgt - this.k) * Math.min(1, dt * 3.2);
    if (Math.abs(this.k - tgt) < 0.002) this.k = tgt;
    const look = s && s.look ? s.look : this._look;
    if (s && s.look) this._look = s.look;
    if (!G.sky.remoteInterior) G.sky.setBlend(this.k, look ? look.tint : 0xfff0dc, look ? look.level : 1);
  }
}
