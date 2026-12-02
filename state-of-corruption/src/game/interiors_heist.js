// Interiors for the heists and the side stories: the crew hideout, the Corvane counting house, the First Calloway Trust,
// Chief Brandt's yacht, the Narrows 88.3 rooftop and Lyle Whitcombe's car collection. They live at x 13000-16000, east
// of the shared interiors, and are entered only by the missions in story_heists.js and story_side.js.
// Everything that moves (vault doors, the yacht's safe, alarm beacons, the planning board) is exported through HX.
import * as THREE from 'three';
import { G } from '../g.js';

const X0 = 13000;
export const HX = { slots: {}, doors: {}, board: null, alarm: null, yachtOut: null };
let A; // the shared builder helpers handed over by interiors.js

// ------------------------------------------------------------------ small helpers on top of interiors.js
const C = (hex, m = 1.3) => A.C(hex, m);
const box = (...a) => A.box(...a);
const glow = (...a) => A.glow(...a);
const flat = (mat, x0, z0, x1, z1, y, hex, s = 4, m = 1.2) => A.builder.flat(mat, x0, z0, x1, z1, y, s, C(hex, m));
const cyl = (mat, x, z, r0, r1, y0, y1, n, hex, m = 1.2) => A.builder.cyl(mat, x, z, r0, r1, y0, y1, n, C(hex, m));
const beam = (mat, ax, ay, az, bx, by, bz, t, hex) => A.builder.beam(mat, ax, ay, az, bx, by, bz, t, C(hex));
const col = (x0, z0, x1, z1, y0 = 0, y1 = 4, o) => G.col.addBox(x0, z0, x1, z1, y0, y1, o);
// a wall along x at z (thickness t), with gaps [[a,b],...] for doorways; doorways get a lintel
function wallX(x0, x1, z, h, hex, gaps = [], t = 0.3, lintel = 2.5, mt = 'concrete') {
  let a = x0; const segs = [];
  for (const [g0, g1] of gaps.slice().sort((p, q) => p[0] - q[0])) { if (g0 > a) segs.push([a, g0]); a = g1; }
  if (a < x1) segs.push([a, x1]);
  for (const [s0, s1] of segs) { A.builder.box(mt, s0, 0, z - t / 2, s1, h, z + t / 2, { col: C(hex), tileW: 4, tileH: 4 }); col(s0, z - t / 2, s1, z + t / 2, 0, h + 0.5); }
  for (const [g0, g1] of gaps) { if (lintel < h) A.builder.box(mt, g0, lintel, z - t / 2, g1, h, z + t / 2, { col: C(hex), tileW: 4, tileH: 4 }); }
}
function wallZ(z0, z1, x, h, hex, gaps = [], t = 0.3, lintel = 2.5, mt = 'concrete') {
  let a = z0; const segs = [];
  for (const [g0, g1] of gaps.slice().sort((p, q) => p[0] - q[0])) { if (g0 > a) segs.push([a, g0]); a = g1; }
  if (a < z1) segs.push([a, z1]);
  for (const [s0, s1] of segs) { A.builder.box(mt, x - t / 2, 0, s0, x + t / 2, h, s1, { col: C(hex), tileW: 4, tileH: 4 }); col(x - t / 2, s0, x + t / 2, s1, 0, h + 0.5); }
  for (const [g0, g1] of gaps) { if (lintel < h) A.builder.box(mt, x - t / 2, lintel, g0, x + t / 2, h, g1, { col: C(hex), tileW: 4, tileH: 4 }); }
}
// a door frame (visual) around a gap in a wall
function frameX(x0, x1, z, hex = 0x2a2c30, top = 2.5) { box(x0 - 0.12, 0, z - 0.2, x0, top + 0.1, z + 0.2, hex, false); box(x1, 0, z - 0.2, x1 + 0.12, top + 0.1, z + 0.2, hex, false); box(x0 - 0.12, top, z - 0.2, x1 + 0.12, top + 0.12, z + 0.2, hex, false); }
function frameZ(z0, z1, x, hex = 0x2a2c30, top = 2.5) { box(x - 0.2, 0, z0 - 0.12, x + 0.2, top + 0.1, z0, hex, false); box(x - 0.2, 0, z1, x + 0.2, top + 0.1, z1 + 0.12, hex, false); box(x - 0.2, top, z0 - 0.12, x + 0.2, top + 0.12, z1 + 0.12, hex, false); }
// a crate / pallet stack that men can crouch behind
function crate(x, z, w = 1.2, d = 1.2, h = 1.1, hex = 0x6a5032) { box(x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2, hex, true, 'wood'); A.builder.box('flat', x - w / 2 - 0.02, h - 0.12, z - d / 2 - 0.02, x + w / 2 + 0.02, h - 0.04, z + d / 2 + 0.02, { col: C(0x3a2a1a) }); }
function chair(x, z, hex = 0x2a2c30) { box(x - 0.24, 0.42, z - 0.24, x + 0.24, 0.48, z + 0.24, hex, false); box(x - 0.24, 0.48, z + 0.18, x + 0.24, 0.95, z + 0.24, hex, false); for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) box(x + a - 0.02, 0, z + b - 0.02, x + a + 0.02, 0.42, z + b + 0.02, 0x101012, false); }
function lampShade(x, z, y, hex = 0xffd9a0) { cyl('flat', x, z, 0.28, 0.12, y, y + 0.3, 10, 0x1c1c20); glow(x - 0.12, y - 0.04, z - 0.12, x + 0.12, y, z + 0.12, [3, 2.4, 1.4]); A.builder.beam('flat', x, y + 0.3, z, x, y + 1.6, z, 0.02, C(0x101012)); void hex; }
// a far-off skyline for the open-air sets: dark slabs with lit windows, out past the railings
function skyline(cx, cz, r0, r1, n, seed = 1, tint = [2.4, 1.9, 1.1]) {
  let s = seed; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, r = r0 + rnd() * (r1 - r0), w = 8 + rnd() * 22, h = 14 + rnd() * 70, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    A.builder.box('flat', x - w / 2, -1, z - w / 2, x + w / 2, h, z + w / 2, { col: C(0x0c1018, 1) });
    for (let k = 0; k < 6; k++) { const yy = 3 + rnd() * (h - 6), xx = (rnd() - 0.5) * w * 0.8; const f = 0.4 + rnd() * 0.6; glow(x + xx - 0.6, yy, z - w / 2 - 0.05, x + xx + 0.6, yy + 0.9, z - w / 2, [tint[0] * f, tint[1] * f, tint[2] * f]); glow(x + xx - 0.6, yy, z + w / 2, x + xx + 0.6, yy + 0.9, z + w / 2 + 0.05, [tint[0] * f, tint[1] * f, tint[2] * f]); }
    if (rnd() < 0.3) glow(x - 0.3, h, z - 0.3, x + 0.3, h + 0.6, z + 0.3, [3, 0.3, 0.2]);
  }
}
const mat = (hex, o = {}) => new THREE.MeshLambertMaterial({ color: hex, ...o });

// ------------------------------------------------------------------ moving parts
// a round vault door hinged on its west edge, facing +z. open(k) swings it 0..1
function vaultDoor(scene, id, cx, cz, r, thick, o = {}) {
  const g = new THREE.Group(), steel = mat(o.hex || 0x9a9ea6), dark = mat(0x3a3e44), brass = mat(0xc8a04a);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r, thick, 32), steel); disc.rotation.x = Math.PI / 2; disc.position.set(r, r + 0.05, 0); g.add(disc);
  const face = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.78, r * 0.78, 0.06, 32), dark); face.rotation.x = Math.PI / 2; face.position.set(r, r + 0.05, thick / 2 + 0.02); g.add(face);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 16), brass); hub.rotation.x = Math.PI / 2; hub.position.set(r, r + 0.05, thick / 2 + 0.12); g.add(hub);
  const wheel = new THREE.Group(); wheel.position.set(r, r + 0.05, thick / 2 + 0.2); g.add(wheel);
  for (let i = 0; i < 4; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(r * 1.1, 0.07, 0.07), brass); sp.rotation.z = i * Math.PI / 4; wheel.add(sp); }
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.52, 0.045, 6, 24), brass); wheel.add(rim);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, b = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, thick + 0.08, 8), dark); b.rotation.x = Math.PI / 2; b.position.set(r + Math.cos(a) * r * 0.9, r + 0.05 + Math.sin(a) * r * 0.9, 0); g.add(b); }
  const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.3, r * 1.6, thick + 0.3), dark); hinge.position.set(0.05, r + 0.05, 0); g.add(hinge);
  g.position.set(cx - r, 0, cz); g.visible = false; scene.add(g);
  const D = { g, wheel, k: 0, closed: null, x0: cx - r - 0.1, x1: cx + r + 0.1, z: cz, thick,
    clear() { if (this.closed) { G.col.removeBox(this.closed); this.closed = null; } this.k = 0; g.rotation.set(0, 0, 0); g.position.y = 0; g.visible = false; },
    reset() { this.k = 0; g.rotation.set(0, 0, 0); g.position.y = 0; wheel.rotation.z = 0; if (!this.closed) this.closed = G.col.addBox(this.x0, this.z - thick / 2 - 0.1, this.x1, this.z + thick / 2 + 0.1, 0, 3.4); },
    set(k) { this.k = Math.max(0, Math.min(1, k)); g.rotation.y = -1.72 * this.k * this.k * (3 - 2 * this.k); if (this.k > 0.05 && this.closed) { G.col.removeBox(this.closed); this.closed = null; } },
    spin(a) { wheel.rotation.z = a; },
    // blown off its hinges: knocked flat and skewed in the doorway
    blow() { if (this.closed) { G.col.removeBox(this.closed); this.closed = null; } g.rotation.y = -0.55; g.rotation.z = 0.08; g.position.y = -0.1; this.k = 1; },
    show(on) { g.visible = on; if (on) { g.position.y = 0; g.rotation.z = 0; } } };
  HX.doors[id] = D; return D;
}
// alarm beacons: red lamps that strobe while a heist has gone loud, plus a red point light
function beacons(scene, id, pts, lightAt) {
  const m = new THREE.MeshBasicMaterial({ color: 0x400808 }), list = [];
  for (const [x, y, z] of pts) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.24, 10), m); b.position.set(x, y, z); b.visible = false; scene.add(b); list.push(b); }
  const L = new THREE.PointLight(0xff2a1a, 0, 30, 1.4); L.position.set(lightAt[0], lightAt[1], lightAt[2]); scene.add(L);
  HX[id + 'Alarm'] = { list, L, m, on: false, t: 0 };
}
// strobe an alarm set; call every frame while it runs. Returns false once switched off
HX.alarmTick = (id, on, dt) => {
  const a = HX[id + 'Alarm']; if (!a) return;
  a.on = on; a.t += dt; const k = on ? (Math.sin(a.t * 9) > 0 ? 1 : 0.15) : 0;
  a.m.color.setRGB(0.25 + 2.6 * k, 0.03 + 0.1 * k, 0.03); a.L.intensity = on ? 26 * k : 0;
  for (const b of a.list) b.visible = on || false;
};
HX.alarmOff = (id) => { const a = HX[id + 'Alarm']; if (!a) return; a.on = false; a.L.intensity = 0; for (const b of a.list) b.visible = false; };

// the planning board: a cork board drawn on a canvas, redrawn for each job and each choice
function makeBoard(scene, x, y, z, w, h) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex, emissive: 0x2a2a2a, emissiveMap: tex })); m.position.set(x, y, z); scene.add(m);
  const B = { cv, tex, m,
    // spec: { title, sub, notes: [..], cards: [{ title, lines:[..], tag, pick, x, y, photo }], strings: [[i,j],..] }
    draw(spec) {
      const c = cv.getContext('2d'); c.save();
      c.fillStyle = '#8a6a44'; c.fillRect(0, 0, 1024, 512);
      for (let i = 0; i < 2600; i++) { const v = 90 + ((i * 7919) % 60); c.fillStyle = `rgba(${v + 40},${v + 10},${v - 30},0.35)`; c.fillRect((i * 389) % 1024, (i * 211) % 512, 2, 2); }
      c.strokeStyle = '#3a2a18'; c.lineWidth = 18; c.strokeRect(0, 0, 1024, 512);
      c.fillStyle = '#f4f0e6'; c.fillRect(28, 22, 470, 70); c.fillStyle = '#16161a'; c.font = 'bold 44px "Bebas Neue", Impact, sans-serif'; c.fillText(spec.title || '', 40, 72);
      c.fillStyle = '#b02a22'; c.font = 'bold 24px "Rajdhani", Arial, sans-serif'; c.fillText(spec.sub || '', 40, 112);
      const cards = spec.cards || [];
      const pos = (k) => ({ x: k.x, y: k.y });
      c.strokeStyle = '#c8202a'; c.lineWidth = 3;
      for (const [i, j] of spec.strings || []) { const a = cards[i], b = cards[j]; if (!a || !b) continue; c.beginPath(); c.moveTo(a.x + 70, a.y + 10); c.lineTo(b.x + 70, b.y + 10); c.stroke(); }
      for (const k of cards) {
        const p = pos(k), wd = k.w || 150, ht = k.h || 128;
        c.save(); c.translate(p.x + wd / 2, p.y + ht / 2); c.rotate(((k.title || '').length % 5 - 2) * 0.012); c.translate(-wd / 2, -ht / 2);
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(5, 6, wd, ht);
        c.fillStyle = k.dim ? '#c8c2b4' : '#f8f4ea'; c.fillRect(0, 0, wd, ht);
        if (k.photo) { c.fillStyle = k.photo; c.fillRect(8, 8, wd - 16, ht * 0.5); c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.arc(wd / 2, ht * 0.27, ht * 0.12, 0, 7); c.fill(); c.fillRect(wd / 2 - ht * 0.2, ht * 0.38, ht * 0.4, ht * 0.2); }
        c.fillStyle = '#16161a'; c.font = 'bold 20px "Rajdhani", Arial, sans-serif'; c.fillText(k.title || '', 10, k.photo ? ht * 0.5 + 30 : 28);
        c.font = '16px "Rajdhani", Arial, sans-serif'; c.fillStyle = '#3a3a40'; (k.lines || []).forEach((l, i) => c.fillText(l, 10, (k.photo ? ht * 0.5 + 50 : 50) + i * 18));
        if (k.tag) { c.fillStyle = '#b02a22'; c.font = 'bold 18px "Rajdhani", Arial, sans-serif'; c.fillText(k.tag, wd - 10 - c.measureText(k.tag).width, 22); }
        if (k.pick) { c.strokeStyle = '#d81e1e'; c.lineWidth = 5; c.beginPath(); c.ellipse(wd / 2, ht / 2, wd * 0.58, ht * 0.6, -0.08, 0, 7); c.stroke(); }
        if (k.cross) { c.strokeStyle = '#d81e1e'; c.lineWidth = 6; c.beginPath(); c.moveTo(6, 6); c.lineTo(wd - 6, ht - 6); c.moveTo(wd - 6, 6); c.lineTo(6, ht - 6); c.stroke(); }
        c.fillStyle = '#c8202a'; c.beginPath(); c.arc(wd / 2, 4, 7, 0, 7); c.fill();
        c.restore();
      }
      c.fillStyle = '#16161a'; c.font = 'italic 20px "Rajdhani", Arial, sans-serif';
      (spec.notes || []).forEach((n, i) => { c.save(); c.translate(560, 50 + i * 26); c.rotate(-0.01); c.fillStyle = '#f0e070'; c.fillRect(-8, -20, c.measureText(n).width + 16, 26); c.fillStyle = '#16161a'; c.fillText(n, 0, 0); c.restore(); });
      c.restore(); tex.needsUpdate = true;
    } };
  B.draw({ title: 'STARLITE LANES', sub: 'Closed until further notice', notes: [] });
  HX.board = B; return B;
}

// ------------------------------------------------------------------ the sets
export function defineHeistInteriors(api) {
  A = api; const T = api.T, scene = api.scene;
  const slot = (i) => ({ x: X0 + i * 260, z: 400 });

  // ==== 1 · STARLITE LANES — the crew hideout in a shut bowling alley
  { const { x, z } = slot(0), w = 26, d = 18, h = 4.4; A.room(x, z, w, d, h, 'wood', 0x8a6a48, 0x2a2440, 0x14121c);
    // four lanes, gutters, pin decks and a masking wall
    for (let i = 0; i < 4; i++) {
      const lx = x + 1 + i * 2.5;
      flat('wood', lx, z + 1.2, lx + 1.9, z + 14, 0.012, 0xd8b480, 2, 1.25);
      flat('flat', lx - 0.25, z + 1.2, lx, z + 14, 0.01, 0x1c1c22); flat('flat', lx + 1.9, z + 1.2, lx + 2.15, z + 14, 0.01, 0x1c1c22);
      for (let k = 0; k < 7; k++) flat('flat', lx + 0.3 + k * 0.22, z + 10.6, lx + 0.36 + k * 0.22, z + 10.9, 0.016, 0x1c1c22);
      glow(lx - 0.1, 0.02, z + 13.96, lx + 2.0, 0.04, z + 14.04, [0.6, 1.4, 2.6]);
      // pins: two lanes racked, one scattered, one empty
      const rack = [[0, 0], [-0.15, -0.26], [0.15, -0.26], [-0.3, -0.52], [0, -0.52], [0.3, -0.52], [-0.45, -0.78], [-0.15, -0.78], [0.15, -0.78], [0.45, -0.78]];
      if (i < 2) for (const [px, pz] of rack) cyl('flat', lx + 0.95 + px, z + 2.4 + pz, 0.06, 0.04, 0, 0.38, 8, 0xf4f0e8, 1.3);
      else if (i === 2) for (let k = 0; k < 6; k++) A.builder.rbox('flat', lx + 0.4 + (k * 37 % 11) / 10, z + 1.6 + (k * 53 % 9) / 10, 0.05, 0.19, 0, 0.1, k * 1.3, C(0xf4f0e8, 1.3));
    }
    box(x, 0, z, x + 11, 2.2, z + 1.2, 0x16141c); box(x, 2.2, z, x + 11, h, z + 1.4, 0x1c1830, false);
    for (let k = 0; k < 9; k++) glow(x + 0.6 + k * 1.2, 3.2 + (k % 2) * 0.35, z + 1.41, x + 0.9 + k * 1.2, 3.5 + (k % 2) * 0.35, z + 1.45, [3, 2.6, 0.6]);
    glow(x + 3.2, 2.5, z + 1.41, x + 7.8, 2.95, z + 1.45, [3, 0.5, 2.2]);
    // ball returns, settees, dead score monitors
    for (let i = 0; i < 2; i++) { const bx = x + 3.15 + i * 5; box(bx - 0.35, 0, z + 14.4, bx + 0.35, 0.75, z + 15.6, 0x3a2a4a); for (let k = 0; k < 3; k++) cyl('shiny', bx - 0.2 + k * 0.2, z + 15.0, 0.11, 0.11, 0.75, 0.97, 10, [0xc8202a, 0x2a4ac8, 0x2ac85a][k]); }
    for (let i = 0; i < 2; i++) { const bx = x + 1.2 + i * 5; box(bx, 0, z + 16.2, bx + 3.6, 0.45, z + 17.0, 0x6a1a3a); box(bx, 0.45, z + 16.85, bx + 3.6, 0.95, z + 17.0, 0x6a1a3a, false); box(bx + 0.4, 2.1, z + 14.1, bx + 2.6, 2.9, z + 14.2, 0x101014, false); glow(bx + 0.5, 2.2, z + 14.05, bx + 2.5, 2.8, z + 14.1, [0.25, 0.35, 0.6]); }
    // the planning corner: board on the north wall, a work table, a desk lamp, chairs
    box(x + 14.5, 0.3, z + 0.12, x + 21.5, 3.7, z + 0.32, 0x3a2a18, false);
    makeBoard(scene, x + 18, 2.0, z + 0.34, 6.4, 3.2);
    box(x + 15.4, 0, z + 4.6, x + 20.6, 0.82, z + 6.6, 0x4a3a2a); flat('flat', x + 15.6, z + 4.8, x + 18.4, z + 6.3, 0.83, 0x2a4a8a, 1, 1.1); flat('flat', x + 18.6, z + 5.0, x + 20.2, z + 6.4, 0.83, 0xe8e0c8, 1);
    for (let k = 0; k < 4; k++) A.builder.beam('flat', x + 15.8 + k * 0.6, 0.835, z + 4.9, x + 16.2 + k * 0.6, 0.835, z + 6.1, 0.02, C(0xe8f0ff, 1.4));
    cyl('flat', x + 19.4, z + 5.4, 0.14, 0.12, 0.82, 0.86, 10, 0x16161a); lampShade(x + 18, z + 5.6, 2.2);
    for (const [cx, cz] of [[16.2, 7.4], [17.8, 7.4], [19.4, 7.4], [21.2, 5.6]]) chair(x + cx, z + cz);
    // the bar, bottles and a sign that has not been switched off since 2019
    box(x + 24.2, 0, z + 6, x + 25.0, 1.1, z + 15, 0x2a1830); A.builder.box('flat', x + 24.1, 1.1, z + 5.9, x + 25.1, 1.16, z + 15.1, { col: C(0x101012) });
    box(x + 25.6, 0, z + 5.6, x + 26, 2.6, z + 15.4, 0x1c1418, false);
    for (let k = 0; k < 16; k++) cyl('flat', x + 25.75, z + 6 + k * 0.58, 0.05, 0.04, 1.3 + (k % 2) * 0.7, 1.62 + (k % 2) * 0.7, 6, [0x2a6a2a, 0x8a5a1a, 0xd8d0b0, 0x5a1a1a][k % 4], 1.4);
    glow(x + 25.55, 2.8, z + 8, x + 25.6, 3.3, z + 13, [3, 0.4, 2.0]);
    for (let k = 0; k < 4; k++) cyl('flat', x + 23.6, z + 7 + k * 2, 0.2, 0.2, 0, 0.75, 8, 0x1c1c22);
    // shoe cubbies, a pinball machine, a payphone nobody pays
    for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) box(x + 12.2 + k * 0.5, 0.2 + r * 0.45, z + 17.55, x + 12.62 + k * 0.5, 0.58 + r * 0.45, z + 17.9, (r + k) % 3 ? 0x3a3a44 : 0x8a2a2a, false);
    box(x + 22.4, 0, z + 16.6, x + 23.4, 1.0, z + 17.8, 0x2a1a4a); glow(x + 22.5, 1.0, z + 16.7, x + 23.3, 1.5, z + 16.75, [2.6, 0.6, 2.6]);
    box(x + 12.2, 0, z + 3, x + 13.2, 0.9, z + 4, 0x4a4a50); crate(x + 13.4, z + 11.8, 1.4, 1.0, 0.9, 0x4a3a2a);
    for (let i = 0; i < 3; i++) A.panel(x + 4 + i * 8, z + 8, h - 0.02, 2.4, 0.5, [1.5, 1.3, 1.1]);
    T.hideout = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { board: { x: x + 18, z: z + 3.2 }, table: { x: x + 18, z: z + 5.6 } }, npcs: [], lights: [[x + 18, 3.6, z + 5, 0xffd9a0, 46], [x + 5, 3.8, z + 7, 0xc8a0ff, 34], [x + 24, 3.2, z + 11, 0xff6ad0, 22]], tint: 0xd8c0e8, level: 0.75, music: 'off', restricted: true };
    HX.slots.hideout = { x, z }; }

  // ==== 2 · CORVANE ARMORED — the counting house in Ironside
  { const { x, z } = slot(1), w = 34, d = 30, h = 6; A.room(x, z, w, d, h, 'concrete', 0x8a8a86, 0x6a7078, 0x2a2c30, 4);
    // loading bay: stripes, dock edge, roll-up door, pallets
    for (let k = 0; k < 6; k++) flat('paint', x + 2 + k * 5.4, z + 20, x + 2.2 + k * 5.4, z + 29, 0.012, 0xd8b028, 1, 1.3);
    flat('paint', x + 1, z + 19.2, x + 33, z + 19.5, 0.012, 0xd8b028, 1, 1.3);
    box(x + 9, 0, z + 29.6, x + 25, 4.6, z + 29.95, 0x8a8e94, false, 'metal'); for (let k = 0; k < 14; k++) A.builder.box('flat', x + 9, 0.3 + k * 0.32, z + 29.55, x + 25, 0.34 + k * 0.32, z + 29.6, { col: C(0x5a5e64) });
    glow(x + 15.5, 4.8, z + 29.5, x + 18.5, 5.0, z + 29.55, [3, 2.2, 0.4]);
    crate(x + 3, z + 22, 1.3, 1.3, 1.2); crate(x + 3, z + 23.5, 1.3, 1.3, 1.2); crate(x + 4.5, z + 22.6, 1.2, 1.2, 0.9);
    crate(x + 29.5, z + 23, 1.6, 1.2, 1.2, 0x4a5a3a); crate(x + 31, z + 25, 1.2, 1.2, 1.2, 0x4a5a3a); crate(x + 28, z + 26.5, 2.2, 1.0, 1.0, 0x5a4a32);
    box(x + 6, 0, z + 25.5, x + 8.4, 1.9, z + 27, 0xd8a028); box(x + 6.3, 1.9, z + 25.8, x + 7.8, 2.6, z + 26.6, 0x1c1c20, false); box(x + 8.4, 0, z + 25.8, x + 9.6, 0.12, z + 26.7, 0x5a5e64, false);
    // the cage the drivers wait in
    box(x + 24, 0, z + 19.6, x + 24.1, 2.6, z + 22.8, 0x8a8e94, false); box(x + 24, 0, z + 22.8, x + 28, 2.6, z + 22.9, 0x8a8e94, false); for (let k = 0; k < 9; k++) beam('flat', x + 24 + k * 0.45, 0, z + 22.85, x + 24 + k * 0.45, 2.6, z + 22.86, 0.025, 0x5a5e64);
    G.col.addBox(x + 24, z + 22.75, x + 28, z + 22.95, 0, 2.6);
    // the security wall between the bay and the house, with a guard booth window
    wallX(x, x + w, z + 18, h, 0x7a8088, [[x + 15.5, x + 18.5]]); frameX(x + 15.5, x + 18.5, z + 18, 0x2a2c30, 2.6);
    glow(x + 15.5, 2.7, z + 17.82, x + 18.5, 2.9, z + 17.86, [3, 0.5, 0.3]);
    box(x + 4, 1.1, z + 17.8, x + 9, 2.3, z + 18.2, 0x9ab8c8, false, 'shiny', 0.6);
    // the bay face of that wall: company sign, hazard stripes, a clock, safety posters
    box(x + 20, 3.0, z + 18.15, x + 31, 4.3, z + 18.2, 0x1c2a3a, false); glow(x + 20.4, 3.45, z + 18.2, x + 30.6, 3.85, z + 18.24, [2.4, 2.6, 2.8]);
    for (let k = 0; k < 34; k++) A.builder.box('flat', x + k, 0, z + 18.15, x + k + 0.5, 0.45, z + 18.19, { col: C(k % 2 ? 0x16161a : 0xd8b028, 1.3) });
    A.picture('x', x + 11.2, x + 12.2, z + 18.15, 3.1, 4.1, 0xf0f0f0, 1); A.picture('x', x + 1.5, x + 3.1, z + 18.15, 1.3, 2.5, 0xc8202a, 1); A.picture('x', x + 21, x + 22.4, z + 18.15, 1.2, 2.4, 0x2a6a8a, 1);
    box(x + 31.6, 0, z + 18.15, x + 33.4, 2.4, z + 18.4, 0x8a8e94, false, 'metal'); glow(x + 31.8, 2.45, z + 18.3, x + 33.2, 2.6, z + 18.42, [3, 0.4, 0.3]);
    // guard office (NW): monitors, desk, lockers
    wallZ(z, z + 18, x + 12, h, 0x7a8088, [[z + 8, z + 10]]); frameZ(z + 8, z + 10, x + 12);
    box(x + 0.4, 0, z + 0.4, x + 6.4, 0.85, z + 1.4, 0x3a3e44); for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) { box(x + 0.6 + k * 1.45, 1.2 + r * 0.9, z + 0.25, x + 1.9 + k * 1.45, 2.0 + r * 0.9, z + 0.4, 0x101012, false); glow(x + 0.7 + k * 1.45, 1.28 + r * 0.9, z + 0.4, x + 1.8 + k * 1.45, 1.92 + r * 0.9, z + 0.44, [0.5 + (k % 2) * 0.4, 1.2, 1.0 + r * 0.6]); }
    box(x + 2, 0, z + 4, x + 6, 0.78, z + 5.4, 0x4a4a50); chair(x + 3, z + 3.2); chair(x + 5, z + 3.2);
    for (let k = 0; k < 6; k++) box(x + 0.3, 0, z + 7 + k * 0.85, x + 0.9, 2.0, z + 7.8 + k * 0.85, 0x5a6a5a, true, 'metal');
    box(x + 8, 0, z + 12, x + 11.6, 0.9, z + 13.2, 0x4a4a50); cyl('flat', x + 9, z + 12.6, 0.12, 0.1, 0.9, 1.06, 8, 0xf0f0f0);
    // counting room (centre): long tables, cash stacks, counting machines, carts
    wallZ(z, z + 18, x + 26, h, 0x7a8088, [[z + 10, z + 12]]); frameZ(z + 10, z + 12, x + 26);
    for (const tz of [9, 13]) { box(x + 14, 0, z + tz, x + 24, 0.86, z + tz + 1.2, 0xb8bcc2, true, 'shiny', 0.8); for (let k = 0; k < 6; k++) { box(x + 14.4 + k * 1.6, 0.86, z + tz + 0.2, x + 14.9 + k * 1.6, 0.86 + 0.08 + (k % 3) * 0.06, z + tz + 0.5, 0x5a8a4a, false); box(x + 15.0 + k * 1.6, 0.86, z + tz + 0.55, x + 15.4 + k * 1.6, 1.12, z + tz + 0.95, 0x2a2c30, false); glow(x + 15.05 + k * 1.6, 1.08, z + tz + 0.54, x + 15.35 + k * 1.6, 1.12, z + tz + 0.56, [0.4, 2.4, 0.6]); } }
    for (const cx of [15, 22.6]) { box(x + cx, 0, z + 15.6, x + cx + 1.4, 1.0, z + 16.6, 0x8a8e94, true, 'metal'); for (let k = 0; k < 3; k++) box(x + cx + 0.1, 1.0, z + 15.7 + k * 0.3, x + cx + 1.3, 1.2, z + 15.95 + k * 0.3, 0x3a4a6a, false); }
    for (let k = 0; k < 3; k++) A.panel(x + 15 + k * 4, z + 11, h - 0.02, 2.6, 0.5, [2.4, 2.4, 2.3]);
    // the vault wall and its door frame
    wallX(x + 12, x + 26, z + 6, h, 0x5a5e64, [[x + 17.2, x + 20.8]], 0.8, 3.6);
    cyl('flat', x + 19, z + 6.42, 1.95, 1.95, 0, 0.02, 24, 0x2a2c30); box(x + 16.9, 0, z + 5.6, x + 17.2, 3.7, z + 6.45, 0x3a3e44, false); box(x + 20.8, 0, z + 5.6, x + 21.1, 3.7, z + 6.45, 0x3a3e44, false);
    glow(x + 18.4, 3.75, z + 6.42, x + 19.6, 3.95, z + 6.46, [0.4, 2.6, 0.6]);
    vaultDoor(scene, 'depot', x + 19, z + 6.7, 1.75, 0.5);
    // inside the vault: wire cages and shelves of bags
    for (const vx of [12.6, 23.4]) { box(x + vx - 0.2, 0, z + 0.4, x + vx + 2.2, 2.4, z + 5.4, 0x8a8e94, false); for (let k = 0; k < 5; k++) beam('flat', x + vx - 0.2 + k * 0.6, 0, z + 5.42, x + vx - 0.2 + k * 0.6, 2.4, z + 5.43, 0.02, 0x3a3e44); }
    for (let k = 0; k < 5; k++) { box(x + 14 + k * 2, 0, z + 0.4, x + 15.4 + k * 2, 0.05 + 0.9, z + 1.4, 0x5a5e64, true, 'metal'); for (let b2 = 0; b2 < 3; b2++) cyl('flat', x + 14.3 + k * 2 + b2 * 0.42, z + 0.9, 0.2, 0.16, 0.95, 1.45, 8, 0x4a5a7a); }
    glow(x + 13, h - 0.3, z + 2.5, x + 25, h - 0.25, z + 2.7, [2.4, 2.4, 2.2]);
    // manager's office / server room (NE)
    for (let k = 0; k < 4; k++) { box(x + 27 + k * 1.6, 0, z + 0.4, x + 28.2 + k * 1.6, 2.4, z + 1.4, 0x16161a, true, 'metal'); for (let r = 0; r < 8; r++) glow(x + 27.1 + k * 1.6, 0.3 + r * 0.26, z + 1.41, x + 27.2 + k * 1.6 + (r % 3) * 0.1, 0.34 + r * 0.26, z + 1.44, r % 3 ? [0.4, 2.4, 0.6] : [2.6, 1.6, 0.3]); }
    box(x + 28, 0, z + 6, x + 32.5, 0.8, z + 7.6, 0x5a4030); chair(x + 30, z + 8.4); box(x + 33.4, 0, z + 3, x + 34, 2.2, z + 9, 0x4a4a50, false);
    A.picture('z', z + 12.6, z + 15, x + w, 1.4, 2.6, 0x2a4a6a, -1);
    beacons(scene, 'depot', [[x + 17, 4.8, z + 17.7], [x + 3, 4.6, z + 29.6], [x + 31, 4.6, z + 29.6], [x + 19, 5.6, z + 7.2], [x + 6, 4.8, z + 0.3]], [x + 17, 4.8, z + 14]);
    T.depot = { x0: x, z0: z, w, d, h, spawn: { x: x + 17, z: z + 26, yaw: Math.PI }, spots: { bay: { x: x + 17, z: z + 24 }, vault: { x: x + 19, z: z + 3 }, door: { x: x + 19, z: z + 7.8 }, count: { x: x + 19, z: z + 11.5 }, office: { x: x + 6, z: z + 9 }, servers: { x: x + 30, z: z + 3 } }, npcs: [], lights: [[x + 17, 5.4, z + 24, 0xf0f4ff, 70], [x + 19, 5.4, z + 11, 0xf8fff0, 60], [x + 19, 5.0, z + 3, 0xd8f0ff, 30]], tint: 0xe8eef4, level: 0.7, restricted: true };
    HX.slots.depot = { x, z }; }

  // ==== 3 · FIRST CALLOWAY TRUST — lobby, back office, vault and box room
  { const { x, z } = slot(2), w = 30, d = 34, h = 6.5; A.room(x, z, w, d, h, 'concrete', 0xe8e0d0, 0xc8bca0, 0xe8e4dc, 3);
    // the lobby: chequered marble, columns, benches, a counter with glass
    for (let i = 0; i < 15; i++) for (let j = 0; j < 9; j++) if ((i + j) % 2) flat('flat', x + i * 2, z + 16 + j * 2, x + i * 2 + 2, z + 18 + j * 2, 0.01, 0x2a2a30, 1, 1.2);
    for (const cx of [4, 11, 19, 26]) for (const cz of [24, 30]) { cyl('concrete', x + cx, z + cz, 0.55, 0.55, 0, h, 14, 0xe8e0d0); cyl('flat', x + cx, z + cz, 0.75, 0.75, 0, 0.3, 14, 0xb8a888); col(x + cx - 0.5, z + cz - 0.5, x + cx + 0.5, z + cz + 0.5, 0, h); }
    box(x + 3, 0, z + 19.6, x + 27, 1.15, z + 20.6, 0x5a3a2a); A.builder.box('flat', x + 2.9, 1.15, z + 19.5, x + 27.1, 1.22, z + 20.7, { col: C(0x2a2018) });
    for (let k = 0; k < 6; k++) { box(x + 3.2 + k * 4, 1.22, z + 19.95, x + 6.8 + k * 4, 2.6, z + 20.0, 0xc8e0f0, false, 'shiny', 0.6); glow(x + 4.6 + k * 4, 1.25, z + 19.6, x + 5.4 + k * 4, 1.6, z + 19.62, [0.5, 1.4, 2.4]); }
    for (const bx of [6, 20]) { box(x + bx, 0, z + 27, x + bx + 4, 0.48, z + 27.7, 0x3a2418); box(x + bx, 0.48, z + 27.55, x + bx + 4, 1.0, z + 27.7, 0x3a2418, false); }
    box(x + 13.2, 0, z + 24, x + 16.8, 1.1, z + 25, 0x5a3a2a); cyl('flat', x + 15, z + 24.5, 0.3, 0.3, 1.1, 1.14, 12, 0xd8c890);
    glow(x + 10, 4.2, z + 16.1, x + 20, 5.3, z + 16.18, [2.8, 2.2, 1.2]);
    for (let k = 0; k < 4; k++) A.panel(x + 5 + k * 6.6, z + 26, h - 0.02, 3, 1.2, [2.4, 2.2, 1.9]);
    for (const wz of [22, 28]) { A.win('z', z + wz, z + wz + 3.4, x, 1.2, 4.6, 1, 3); A.win('z', z + wz, z + wz + 3.4, x + w, 1.2, 4.6, -1, 3); }
    // the wall behind the tellers, the back office corridor
    wallX(x, x + w, z + 16, h, 0xc8bca0, [[x + 13.4, x + 16.6]], 0.3, 2.8); frameX(x + 13.4, x + 16.6, z + 16, 0x5a3a2a, 2.8);
    for (let k = 0; k < 5; k++) { box(x + 1 + k * 2.4, 0, z + 13.2, x + 2.8 + k * 2.4, 0.76, z + 14.6, 0x5a3a2a); glow(x + 1.4 + k * 2.4, 0.8, z + 13.4, x + 2.2 + k * 2.4, 1.3, z + 13.44, [0.6, 1.0, 1.6]); }
    for (let k = 0; k < 4; k++) box(x + 22 + k * 1.9, 0, z + 12.4, x + 23.4 + k * 1.9, 1.4, z + 13.4, 0x6a6a70, true, 'metal');
    // security room (NW) and the gate into the vault antechamber
    wallZ(z, z + 12, x + 9, h, 0xb8ac90, [[z + 9, z + 11]]); frameZ(z + 9, z + 11, x + 9);
    wallX(x, x + 21, z + 12, h, 0xb8ac90, [[x + 13.4, x + 16.6]]); frameX(x + 13.4, x + 16.6, z + 12, 0x3a3e44, 2.8);
    for (let k = 0; k < 8; k++) beam('shiny', x + 13.5 + k * 0.4, 0, z + 12, x + 13.5 + k * 0.4, 2.7, z + 12.01, 0.03, 0x9a9ea6);
    for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) { box(x + 0.6 + k * 2.6, 1.3 + r * 1.0, z + 0.25, x + 2.8 + k * 2.6, 2.2 + r * 1.0, z + 0.4, 0x101012, false); glow(x + 0.7 + k * 2.6, 1.36 + r * 1.0, z + 0.4, x + 2.7 + k * 2.6, 2.14 + r * 1.0, z + 0.44, [0.5, 1.3, 1.6]); }
    box(x + 1, 0, z + 2.6, x + 8, 0.8, z + 3.6, 0x3a3e44); chair(x + 3, z + 4.4); chair(x + 6, z + 4.4);
    // antechamber: the round door in the north wall, a guard desk, velvet rope posts
    wallX(x + 9, x + 21, z + 6, h, 0x8a8e94, [[x + 13.2, x + 16.8]], 0.9, 3.7);
    cyl('flat', x + 15, z + 6.48, 2.0, 2.0, 0, 0.02, 24, 0x3a3e44); box(x + 12.9, 0, z + 5.5, x + 13.2, 3.8, z + 6.5, 0xb8a060, false, 'shiny'); box(x + 16.8, 0, z + 5.5, x + 17.1, 3.8, z + 6.5, 0xb8a060, false, 'shiny');
    vaultDoor(scene, 'bank', x + 15, z + 6.8, 1.8, 0.6, { hex: 0xb8bcc4 });
    box(x + 10, 0, z + 9, x + 12, 0.9, z + 10, 0x5a3a2a); for (const px of [12.4, 17.6]) { cyl('shiny', x + px, z + 8.2, 0.06, 0.06, 0, 1.0, 8, 0xc8a04a); cyl('shiny', x + px, z + 8.2, 0.18, 0.18, 0, 0.05, 10, 0xc8a04a); }
    // the box room: walls of brass doors, a viewing table
    for (const [ax, az, bx2, bz] of [[x + 9.2, z + 0.3, x + 20.8, z + 0.6], [x + 9.2, z + 0.6, x + 9.5, z + 5.4], [x + 20.5, z + 0.6, x + 20.8, z + 5.4]]) { box(ax, 0, az, bx2, 3.2, bz, 0x4a3a20, false); }
    for (let r = 0; r < 7; r++) for (let k = 0; k < 20; k++) A.builder.box('flat', x + 9.4 + k * 0.56, 0.2 + r * 0.42, z + 0.6, x + 9.86 + k * 0.56, 0.54 + r * 0.42, z + 0.62, { col: C(r === 3 && k === 10 ? 0xf0d070 : 0xb89a50, 1.25) });
    for (const sx of [9.5, 20.5]) for (let r = 0; r < 7; r++) for (let k = 0; k < 8; k++) A.builder.box('flat', sx === 9.5 ? x + 9.5 : x + 20.48, 0.2 + r * 0.42, z + 0.8 + k * 0.56, sx === 9.5 ? x + 9.52 : x + 20.5, 0.54 + r * 0.42, z + 1.26 + k * 0.56, { col: C(0xb89a50, 1.25) });
    col(x + 9.2, z + 0.3, x + 20.8, z + 0.6, 0, 3.2); col(x + 9.2, z + 0.6, x + 9.5, z + 5.4, 0, 3.2); col(x + 20.5, z + 0.6, x + 20.8, z + 5.4, 0, 3.2);
    box(x + 13, 0, z + 2.4, x + 17, 0.9, z + 3.4, 0x2a2420); glow(x + 11, h - 0.3, z + 2.8, x + 19, h - 0.25, z + 3.0, [2.4, 2.2, 1.8]);
    // the plant room (NE) where the steam tunnel comes up
    wallZ(z, z + 12, x + 21, h, 0x8a8e94, [[z + 8, z + 10]]); frameZ(z + 8, z + 10, x + 21);
    for (let k = 0; k < 4; k++) { beam('metal', x + 21.5, 0.6 + k * 0.5, z + 1 + k * 0.3, x + 29.5, 0.6 + k * 0.5, z + 1 + k * 0.3, 0.16, 0x6a5a4a); }
    for (let k = 0; k < 3; k++) cyl('metal', x + 24 + k * 2, z + 6, 0.5, 0.5, 0, 2.6, 12, 0x5a6a6a);
    box(x + 29.6, 0, z + 3, x + 30, 1.6, z + 5, 0x101012, false); for (let k = 0; k < 8; k++) A.builder.rbox('flat', x + 29.4 - (k % 3) * 0.3, z + 2.8 + k * 0.32, 0.18, 0.1, 0, 0.12 + (k % 2) * 0.1, k, C(0x8a7a6a));
    glow(x + 23, 4.0, z + 0.32, x + 26, 4.1, z + 0.36, [2.6, 2.0, 0.8]);
    beacons(scene, 'bank', [[x + 15, 5.8, z + 16.3], [x + 2, 5.6, z + 33.6], [x + 28, 5.6, z + 33.6], [x + 15, 5.6, z + 7.2], [x + 25, 5.6, z + 0.4]], [x + 15, 5.4, z + 20]);
    T.bank = { x0: x, z0: z, w, d, h, spawn: { x: x + 15, z: z + 31, yaw: Math.PI }, spots: { lobby: { x: x + 15, z: z + 25 }, counter: { x: x + 15, z: z + 18 }, gate: { x: x + 15, z: z + 13 }, ante: { x: x + 15, z: z + 9 }, vault: { x: x + 15, z: z + 3.8 }, tunnel: { x: x + 28.6, z: z + 4 }, plant: { x: x + 25, z: z + 9 }, security: { x: x + 4.5, z: z + 6 } }, npcs: [], lights: [[x + 15, 5.6, z + 25, 0xffe8c8, 110], [x + 15, 5.2, z + 9, 0xf0f0ff, 46], [x + 15, 4.8, z + 3, 0xffe0a8, 30]], tint: 0xfff0dc, level: 0.95, restricted: true };
    HX.slots.bank = { x, z }; }

  // ==== 4 · "PROBABLE CAUSE" — the Chief's yacht, moored at the end of Azure Pier
  { const { x, z } = slot(3), w = 16, d = 50, h = 3.2, b = A.builder;
    // the bay at night all around: dark water, a pier to the south, the city across the water
    flat('flat', x - 220, z - 220, x + 236, z + 270, -1.0, 0x0a1622, 40, 1);
    for (let k = 0; k < 30; k++) glow(x - 200 + k * 14, -0.98, z + 120 + (k % 3) * 20, x - 196 + k * 14, -0.97, z + 140 + (k % 3) * 20, [0.5, 0.45, 0.25]);
    skyline(x + 8, z + 25, 150, 230, 60, 7);
    b.box('wood', x + 4, -1, z + 50, x + 12, 0.0, z + 110, { col: C(0x5a4a3a) }); for (let k = 0; k < 12; k++) { cyl('wood', x + 3.6, z + 52 + k * 5, 0.2, 0.2, -1.2, 0.9, 6, 0x3a2a1a); cyl('wood', x + 12.4, z + 52 + k * 5, 0.2, 0.2, -1.2, 0.9, 6, 0x3a2a1a); }
    for (let k = 0; k < 8; k++) { cyl('flat', x + 3.8, z + 54 + k * 7, 0.05, 0.05, 0, 2.6, 6, 0x1c1c20); glow(x + 3.6, 2.6, z + 53.8 + k * 7, x + 4.0, 2.9, z + 54.2 + k * 7, [3, 2.4, 1.3]); }
    // the hull: white topsides, a teak deck, rails all round
    b.box('flat', x - 0.4, -2.2, z + 3, x + w + 0.4, 0.0, z + d, { col: C(0xf0f0f0, 1.25), noTop: true });
    for (let k = 0; k < 6; k++) { const t = k / 6, hw = (w / 2 + 0.4) * Math.sqrt(1 - (1 - t) * 0.0) * (0.3 + 0.7 * t); b.box('flat', x + w / 2 - hw, -2.2 + t * 0.6, z + 3 - (6 - k) * 0.6, x + w / 2 + hw, 0.0, z + 3 - (5 - k) * 0.6, { col: C(0xf0f0f0, 1.25) }); }
    b.box('flat', x - 0.42, -1.3, z + 3, x + w + 0.42, -1.15, z + d, { col: C(0x1c2a4a, 1.2), noTop: true });
    flat('wood', x, z - 0.5, x + w, z + d, 0.012, 0xb08a5a, 3, 1.2);
    for (let k = 0; k < 24; k++) flat('flat', x + 0.3, z + k * 2.08, x + w - 0.3, z + k * 2.08 + 0.03, 0.016, 0x6a4a2a);
    for (const sx of [0.1, w - 0.1]) { b.box('shiny', x + sx - 0.04, 1.0, z - 0.4, x + sx + 0.04, 1.06, z + d - 1, { col: C(0xd8dce0, 1.2) }); for (let k = 0; k < 17; k++) cyl('shiny', x + sx, z + k * 2.9, 0.025, 0.025, 0, 1.0, 6, 0xd8dce0); col(x + sx - 0.12, z - 1, x + sx + 0.12, z + d, 0, 1.1); }
    b.box('shiny', x + 0.1, 1.0, z + d - 0.06, x + 6.2, 1.06, z + d + 0.02, { col: C(0xd8dce0) }); b.box('shiny', x + 9.8, 1.0, z + d - 0.06, x + w - 0.1, 1.06, z + d + 0.02, { col: C(0xd8dce0) }); col(x, z + d - 0.1, x + 6.2, z + d + 0.1, 0, 1.1); col(x + 9.8, z + d - 0.1, x + w, z + d + 0.1, 0, 1.1);
    col(x - 0.5, z - 1.4, x + w + 0.5, z - 0.6, 0, 1.4);
    // the gangway down to the pier
    b.box('flat', x + 6.4, -0.4, z + d, x + 9.6, 0.02, z + d + 2, { col: C(0x8a8e94) }); col(x + 6.2, z + d, x + 6.4, z + d + 2, 0, 1.2); col(x + 9.6, z + d, x + 9.8, z + d + 2, 0, 1.2);
    // aft deck: the gala. round tables, a bar, a little stage, a string of lights
    for (const [tx, tz] of [[3, 37], [8, 35.5], [13, 37], [3, 43], [8, 44.5], [13, 43]]) { cyl('flat', x + tx, z + tz, 0.85, 0.85, 0.74, 0.78, 14, 0xf4f0e8, 1.3); cyl('flat', x + tx, z + tz, 0.08, 0.08, 0, 0.74, 6, 0xd8dce0); col(x + tx - 0.6, z + tz - 0.6, x + tx + 0.6, z + tz + 0.6, 0, 0.78, { noCam: true }); glow(x + tx - 0.06, 0.78, z + tz - 0.06, x + tx + 0.06, 0.9, z + tz + 0.06, [3, 2.2, 1]); }
    box(x + 12.6, 0, z + 31.4, x + 15.4, 1.1, z + 32.4, 0x1c2a4a); for (let k = 0; k < 6; k++) cyl('flat', x + 12.9 + k * 0.45, z + 31.9, 0.04, 0.035, 1.1, 1.38, 6, [0x2a6a2a, 0xd8c890, 0xf0f0f0][k % 3], 1.4);
    box(x + 0.6, 0, z + 31.2, x + 4.4, 0.35, z + 33.6, 0x2a2430); cyl('flat', x + 2.5, z + 32.4, 0.03, 0.03, 0.35, 1.6, 6, 0x101012); glow(x + 1, 0.36, z + 33.5, x + 4, 0.4, z + 33.56, [2.6, 2.0, 0.8]);
    for (let k = 0; k < 24; k++) { const t = k / 23, sx = x + 0.4 + t * (w - 0.8), sy = 3.4 - Math.sin(t * Math.PI) * 0.5; glow(sx - 0.06, sy, z + 38 - 0.06, sx + 0.06, sy + 0.12, z + 38 + 0.06, [3, 2.4, 1.2]); glow(sx - 0.06, sy, z + 45 - 0.06, sx + 0.06, sy + 0.12, z + 45 + 0.06, [3, 2.4, 1.2]); }
    for (const sx of [0.3, w - 0.3]) for (const sz of [31, 38, 45]) cyl('shiny', x + sx, z + sz, 0.03, 0.03, 1.0, 3.6, 6, 0xd8dce0);
    // the salon: glass all round, sofas, a white piano, a bar
    const s0 = z + 14, s1 = z + 30;
    b.box('flat', x + 1.2, 3.2, s0, x + w - 1.2, 3.5, s1, { col: C(0xf0f0f0, 1.25) }); b.box('flat', x + 1.8, 3.5, s0 + 1, x + w - 1.8, 5.6, s1 - 2, { col: C(0xf0f0f0, 1.25) }); glow(x + 1.8, 4.2, s1 - 2.05, x + w - 1.8, 5.0, s1 - 2.0, [1.6, 1.8, 2.0]);
    b.box('flat', x + 1.2, 0, s0, x + w - 1.2, 3.5, s0 + 0.2, { col: C(0xe8e8e8, 1.2) });
    for (const sx of [1.2, w - 1.4]) { b.box('flat', x + sx, 0, s0, x + sx + 0.2, 0.9, s1, { col: C(0xe8e8e8, 1.2) }); b.box('shiny', x + sx + 0.05, 0.9, s0, x + sx + 0.15, 3.2, s1, { col: C(0x3a5a7a, 0.7) }); col(x + sx, s0, x + sx + 0.2, s1, 0, 3.4); }
    wallX(x + 1.2, x + w - 1.2, s1, 3.2, 0xe8e8e8, [[x + 6.4, x + 9.6]], 0.2, 2.4, 'flat'); b.box('shiny', x + 1.4, 0.9, s1 - 0.02, x + 6.4, 2.4, s1 + 0.02, { col: C(0x3a5a7a, 0.7) }); b.box('shiny', x + 9.6, 0.9, s1 - 0.02, x + w - 1.4, 2.4, s1 + 0.02, { col: C(0x3a5a7a, 0.7) });
    flat('flat', x + 1.4, s0 + 0.2, x + w - 1.4, s1, 0.02, 0xd8ccb0, 2, 1.2);
    for (const [sx, sz, sw, sd] of [[2, 18, 0.9, 4], [11.4, 18, 0.9, 4], [5.5, 25, 4.5, 0.9]]) { box(x + sx, 0, z + sz, x + sx + sw, 0.45, z + sz + sd, 0xf0ece0); box(x + sx, 0.45, z + sz, x + sx + (sw < 1 ? 0.25 : sw), 0.95, z + sz + (sw < 1 ? sd : 0.25), 0xf0ece0, false); }
    box(x + 6.2, 0, z + 19, x + 9.8, 0.42, z + 21, 0x2a2018); box(x + 3.2, 0, z + 15, x + 5.2, 1.0, z + 16.4, 0xf4f4f4); box(x + 3.2, 1.0, z + 15.0, x + 5.2, 1.3, z + 15.3, 0xf4f4f4, false);
    box(x + 11, 0, z + 14.4, x + 14.6, 1.1, z + 15.4, 0x101014); glow(x + 11.1, 1.1, z + 14.5, x + 14.5, 1.14, z + 15.3, [0.6, 1.6, 2.6]);
    A.panel(x + 8, z + 18, 3.18, 3, 1.2, [2.2, 2.0, 1.7]); A.panel(x + 8, z + 25, 3.18, 3, 1.2, [2.2, 2.0, 1.7]);
    // forward: a passage and the owner's stateroom with the safe behind a painting
    wallX(x + 1.2, x + w - 1.2, s0, 3.2, 0xe8e8e8, [[x + 7, x + 9]], 0.2, 2.4, 'flat');
    for (const sx of [3.2, w - 3.2]) { wallZ(z + 6, s0, x + sx, 3.2, 0xd8d0c0, [], 0.2, 2.5, 'flat'); }
    b.box('flat', x + 3, 3.2, z + 1, x + w - 3, 3.4, s0, { col: C(0xf0f0f0, 1.25) });
    wallX(x + 3.2, x + w - 3.2, z + 6, 3.2, 0xd8d0c0, [[x + 7, x + 9]], 0.2, 2.4, 'flat'); wallX(x + 3, x + w - 3, z + 1, 3.2, 0xd8d0c0, [], 0.2, 2.5, 'flat');
    wallZ(z + 1, z + 6, x + 3.1, 3.2, 0xd8d0c0, [], 0.2, 2.5, 'flat'); wallZ(z + 1, z + 6, x + w - 3.1, 3.2, 0xd8d0c0, [], 0.2, 2.5, 'flat');
    flat('flat', x + 3.2, z + 1.1, x + w - 3.2, z + 6, 0.02, 0x2a3a5a, 2, 1.1);
    box(x + 9.2, 0, z + 1.2, x + 12.6, 0.55, z + 4, 0xf0ece0); box(x + 9.2, 0.55, z + 1.2, x + 12.6, 1.2, z + 1.5, 0x3a2a20, false);
    box(x + 3.4, 0, z + 1.2, x + 5.4, 0.8, z + 2.2, 0x3a2a20); chair(x + 4.4, z + 2.9, 0x5a1a2a);
    A.picture('x', x + 9.6, x + 12.2, z + 1.1, 1.5, 2.6, 0x5a6a8a, 1);
    for (let k = 0; k < 5; k++) A.picture('z', z + 7 + k * 1.4, z + 8 + k * 1.4, x + 3.3, 1.4, 2.2, [0x1c2a4a, 0x8a7a5a, 0x2a4a3a, 0x5a2a2a, 0x3a3a5a][k], 1);
    glow(x + 7.6, 3.0, z + 3.4, x + 8.4, 3.16, z + 4.2, [2.6, 2.2, 1.6]);
    // the safe door, set into the forward bulkhead
    { const g = new THREE.Group(), steel = mat(0x5a5e66), dial = mat(0xc8c8c8); const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.12), steel); door.position.set(0.45, 0, 0.06); g.add(door); const dm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 16), dial); dm.rotation.x = Math.PI / 2; dm.position.set(0.55, 0.1, 0.14); g.add(dm); const hd = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.08), dial); hd.position.set(0.75, -0.12, 0.14); g.add(hd);
      g.position.set(x + 6.95, 1.85, z + 1.12); g.visible = false; scene.add(g);
      box(x + 6.9, 1.35, z + 1.1, x + 7.9, 2.35, z + 1.14, 0x101012, false);
      HX.doors.yacht = { g, k: 0, reset() { this.k = 0; g.rotation.y = 0; }, set(k) { this.k = Math.max(0, Math.min(1, k)); g.rotation.y = -1.9 * this.k; }, spin(a) { dm.rotation.y = a; }, show(on) { g.visible = on; }, blow() { g.rotation.y = -2.4; g.rotation.x = 0.2; this.k = 1; } }; }
    beacons(scene, 'yacht', [[x + 8, 3.4, z + 30.4], [x + 8, 5.8, z + 15], [x + 8, 3.3, z + 6.3]], [x + 8, 3.2, z + 36]);
    T.yacht = { x0: x, z0: z, w, d, h, spawn: { x: x + 8, z: z + d - 1.6, yaw: Math.PI }, spots: { gangway: { x: x + 8, z: z + d - 1 }, stage: { x: x + 2.5, z: z + 32.6 }, bar: { x: x + 14, z: z + 33 }, salon: { x: x + 8, z: z + 22 }, passage: { x: x + 8, z: z + 10 }, safe: { x: x + 7.4, z: z + 2.2 } }, npcs: [], lights: [[x + 8, 3.6, z + 40, 0xffd8a0, 70], [x + 8, 3.0, z + 22, 0xfff0e0, 40], [x + 8, 2.9, z + 4, 0xffe0b0, 22]], tint: 0x8aa0d8, level: 0.55, music: 'off', restricted: true };
    HX.slots.yacht = { x, z }; }

  // ==== 5 · NARROWS 88.3 — the roof over the laundromat, with the transmitter
  { const { x, z } = slot(4), w = 24, d = 22, b = A.builder;
    flat('roof', x - 1, z - 1, x + w + 1, z + d + 1, 0.0, 0x3a3a3e, 4, 1.1);
    b.box('flat', x - 1, -30, z - 1, x + w + 1, 0.0, z + d + 1, { col: C(0x5a3a30, 1.1), noTop: true });
    for (const [ax, az, bx2, bz] of [[x - 1, z - 1, x + w + 1, z - 0.6], [x - 1, z + d + 0.6, x + w + 1, z + d + 1], [x - 1, z - 0.6, x - 0.6, z + d + 0.6], [x + w + 0.6, z - 0.6, x + w + 1, z + d + 0.6]]) { box(ax, 0, az, bx2, 1.05, bz, 0x6a4a3a); }
    // the street below and the Narrows around it
    flat('asphalt', x - 140, z - 140, x + 160, z + 160, -30, 0x2a2a2e, 10, 1);
    for (let k = 0; k < 20; k++) glow(x - 120 + k * 14, -29.9, z + d + 9, x - 117 + k * 14, -29.85, z + d + 9.3, [1.6, 1.6, 1.4]);
    let s = 5; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, r = 34 + rnd() * 30, cx = x + w / 2 + Math.cos(a) * r, cz = z + d / 2 + Math.sin(a) * r, bw = 10 + rnd() * 10, bh = -12 + rnd() * 26; b.box('flat', cx - bw / 2, -30, cz - bw / 2, cx + bw / 2, bh, cz + bw / 2, { col: C([0x4a2a24, 0x3a2e2a, 0x5a3a2a][i % 3], 1) }); for (let k = 0; k < 5; k++) { const yy = -27 + rnd() * (bh + 25), f = 0.4 + rnd() * 0.6; glow(cx - bw / 2 + 1 + rnd() * (bw - 3), yy, cz - bw / 2 - 0.05, cx - bw / 2 + 2.2 + rnd() * (bw - 3), yy + 1, cz - bw / 2, [2.4 * f, 1.8 * f, 0.9 * f]); } }
    skyline(x + w / 2, z + d / 2, 180, 260, 40, 11);
    // the studio shack, its ON AIR light, a skylight and the stair hut
    box(x + 1, 0, z + 1, x + 9, 3, z + 7, 0x8a6a5a); b.box('shiny', x + 2, 1.1, z + 7.0, x + 7.4, 2.2, z + 7.05, { col: C(0x6a8aaa, 0.6) }); glow(x + 2.1, 1.15, z + 7.06, x + 7.3, 2.15, z + 7.08, [1.4, 1.1, 0.6]);
    glow(x + 3.6, 2.4, z + 7.06, x + 5.8, 2.8, z + 7.1, [3, 0.3, 0.2]);
    b.box('flat', x + 0.8, 3, z + 0.8, x + 9.2, 3.2, z + 7.2, { col: C(0x3a3a3e) });
    box(x + 18, 0, z + 17, x + 22, 2.9, z + 21, 0x7a5a4a); b.box('flat', x + 19.2, 0, z + 16.98, x + 20.8, 2.2, z + 17.0, { col: C(0x1c1c20) });
    for (const [sx, sz] of [[12, 4], [12, 12]]) { box(x + sx, 0, z + sz, x + sx + 2.4, 0.6, z + sz + 2.4, 0x6a6e74); b.box('shiny', x + sx + 0.1, 0.6, z + sz + 0.1, x + sx + 2.3, 0.9, z + sz + 2.3, { col: C(0x5a7a8a, 0.7) }); }
    for (const [ax, az] of [[3, 12], [6.5, 15.5], [16, 2], [21, 8.6]]) { box(x + ax, 0, z + az, x + ax + 2.2, 1.3, z + az + 1.6, 0x9a9ea4, true, 'metal'); glow(x + ax + 0.3, 1.3, z + az + 0.3, x + ax + 1.9, 1.32, z + az + 1.3, [0.3, 0.3, 0.32]); }
    // the water tower and the transmitter mast
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) beam('metal', x + 4 + lx * 1.4, 0, z + 18 + lz * 1.4, x + 4 + lx * 1.1, 4, z + 18 + lz * 1.1, 0.14, 0x3a2a1a);
    cyl('wood', x + 4, z + 18, 1.9, 1.9, 4, 7.4, 14, 0x6a4a30); A.builder.cyl('shingle', x + 4, z + 18, 2.1, 0.1, 7.4, 8.6, 14, C(0x3a2a20)); col(x + 2.6, z + 16.6, x + 5.4, z + 19.4, 0, 3);
    const mx = x + 15, mz = z + 9.6;
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; beam('metal', mx + Math.cos(a) * 1.2, 0, mz + Math.sin(a) * 1.2, mx + Math.cos(a) * 0.25, 18, mz + Math.sin(a) * 0.25, 0.08, 0xb8bcc2); }
    for (let k = 0; k < 9; k++) { const y0 = k * 2, r0 = 1.2 - k * 0.1, r1 = 1.2 - (k + 1) * 0.1; beam('metal', mx - r0, y0, mz - r0, mx + r1, y0 + 2, mz + r1, 0.04, 0xb8bcc2); beam('metal', mx + r0, y0, mz - r0, mx - r1, y0 + 2, mz + r1, 0.04, 0xb8bcc2); }
    glow(mx - 0.2, 18, mz - 0.2, mx + 0.2, 18.5, mz + 0.2, [3, 0.3, 0.2]); box(mx - 1.4, 0, mz - 1.4, mx + 1.4, 0.4, mz + 1.4, 0x5a5e64); col(mx - 1.3, mz - 1.3, mx + 1.3, mz + 1.3, 0, 4);
    box(mx + 1.6, 0, mz - 0.6, mx + 2.6, 1.6, mz + 0.6, 0x3a4a3a, true, 'metal'); glow(mx + 2.6, 1.0, mz - 0.3, mx + 2.62, 1.4, mz + 0.3, [0.4, 2.6, 0.6]);
    for (let k = 0; k < 6; k++) b.beam('flat', x + 9, 2.8, z + 4, mx, 0.4 + k * 0.02, mz, 0.03, C(0x101012));
    // a clothesline and laundry, because it is the Narrows
    beam('flat', x + 10, 1.9, z + 19.5, x + 17, 1.9, z + 20.5, 0.02, 0xe8e8e8); for (let k = 0; k < 6; k++) { const t = k / 6, lx = x + 10.6 + t * 6, lz = z + 19.6 + t * 0.9; A.builder.box('flat', lx - 0.3, 1.1, lz - 0.02, lx + 0.3, 1.88, lz + 0.02, { col: C([0xe8e0d0, 0xc83a32, 0x2a6a8a, 0xf0c828][k % 4], 1.2) }); }
    beacons(scene, 'roof', [[mx, 18.3, mz]], [mx, 6, mz]);
    T.roof = { x0: x, z0: z, w, d, h: 0, spawn: { x: x + 20, z: z + 15.4, yaw: Math.PI }, spots: { door: { x: x + 20, z: z + 15.6 }, booth: { x: x + 5, z: z + 8.2 }, mast: { x: mx + 3.4, z: mz }, edge: { x: x + 12, z: z + 1 } }, npcs: [], lights: [[x + 5, 2.6, z + 9, 0xffc890, 34], [mx, 6, mz, 0xff5a40, 0], [x + 12, 6, z + 12, 0x8aa0d8, 40]], tint: 0x7a88b8, level: 0.5, music: 'off', restricted: true };
    HX.slots.roof = { x, z }; }

  // ==== 6 · THE WHITCOMBE COLLECTION — a private car museum under a Vista Heights villa
  { const { x, z } = slot(5), w = 30, d = 18, h = 5.2; A.room(x, z, w, d, h, 'concrete', 0xe8e8ec, 0x2a2a30, 0x1c1c22, 3);
    flat('shiny', x + 0.2, z + 0.2, x + w - 0.2, z + d - 0.2, 0.01, 0x3a3a40, 3, 0.9);
    for (let k = 0; k < 5; k++) { const px = x + 3.5 + k * 5.8; A.builder.cyl('shiny', px, z + 7, 2.6, 2.6, 0, 0.12, 24, C(0x1c1c20)); glow(px - 2.4, 0.13, z + 9.5, px + 2.4, 0.16, z + 9.6, [2.4, 2.2, 1.8]); cyl('flat', px, z + 0.6, 0.05, 0.05, 0, 1.0, 6, 0xc8a04a); box(px - 0.4, 1.0, z + 0.5, px + 0.4, 1.4, z + 0.7, 0xf0ece0, false); A.panel(px, z + 7, h - 0.02, 2.2, 2.2, [2.6, 2.5, 2.3]); }
    // the trophy wall: shelves of silver, photographs of two young men in fireproof suits
    box(x + 4, 1.4, z + 0.2, x + 26, 1.5, z + 0.6, 0x2a2420, false); box(x + 4, 2.4, z + 0.2, x + 26, 2.5, z + 0.6, 0x2a2420, false);
    for (let k = 0; k < 14; k++) { cyl('shiny', x + 4.8 + k * 1.55, z + 0.4, 0.12, 0.18, 1.5, 1.9 + (k % 3) * 0.12, 10, 0xd8dce0, 1.3); cyl('shiny', x + 5.2 + k * 1.55, z + 0.4, 0.1, 0.06, 2.5, 2.8, 8, 0xd8b040, 1.3); }
    for (let k = 0; k < 4; k++) A.picture('x', x + 6 + k * 5, x + 8.6 + k * 5, z + 0.1, 3.0, 4.4, [0x3a3a3a, 0x6a5a4a, 0x2a2a2a, 0x8a7a6a][k], 1);
    glow(x + 10, 4.6, z + 0.12, x + 20, 4.9, z + 0.16, [3, 2.6, 1.6]);
    // workbench, tool chest, a tyre rack
    box(x + 0.4, 0, z + 12, x + 1.4, 0.9, z + 17, 0x5a5e64, true, 'metal'); box(x + 0.4, 0, z + 2, x + 1.3, 1.2, z + 4, 0xc8202a, true, 'metal');
    for (let k = 0; k < 6; k++) cyl('flat', x + w - 0.9, z + 3 + k * 0.6, 0.34, 0.34, 0.2, 0.55, 12, 0x16161a);
    box(x + 9, 0, z + 17.6, x + 21, 4.4, z + 17.95, 0x8a8e94, false, 'metal'); for (let k = 0; k < 13; k++) A.builder.box('flat', x + 9, 0.3 + k * 0.32, z + 17.55, x + 21, 0.34 + k * 0.32, z + 17.6, { col: C(0x5a5e64) });
    beacons(scene, 'garage', [[x + 2, 4.6, z + 17.6], [x + 28, 4.6, z + 17.6]], [x + 15, 4.6, z + 9]);
    T.collection = { x0: x, z0: z, w, d, h, spawn: { x: x + 15, z: z + 15.4, yaw: Math.PI }, spots: { cars: [0, 1, 2, 3, 4].map((k) => ({ x: x + 3.5 + k * 5.8, z: z + 7, yaw: 0.35 - k * 0.17 })), door: { x: x + 15, z: z + 16.4 } }, npcs: [], lights: [[x + 15, 4.8, z + 7, 0xffffff, 90], [x + 4, 4.6, z + 7, 0xffe8c8, 40], [x + 26, 4.6, z + 7, 0xffe8c8, 40]], tint: 0xf4f0ec, level: 0.9, restricted: true, noWeapons: false };
    HX.slots.collection = { x, z }; }

  // the yacht as seen from the shore: a mesh off the end of Azure Pier, shown only while a mission wants it
  { const g = new THREE.Group(), white = mat(0xf2f2f4), navy = mat(0x1c2a4a), glass = new THREE.MeshBasicMaterial({ color: 0x9ab8d8 }), warm = new THREE.MeshBasicMaterial({ color: 0xffd890 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(9, 3.2, 46), white); hull.position.set(0, 0.4, 0); g.add(hull);
    const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 4.5, 9, 4, 1), white); bow.rotation.x = -Math.PI / 2; bow.rotation.y = Math.PI / 4; bow.scale.set(1, 1, 0.55); bow.position.set(0, 0.4, -27); g.add(bow);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(9.1, 0.3, 46.1), navy); stripe.position.set(0, -0.4, 0); g.add(stripe);
    for (const [wy, hy, wz, lz] of [[3.2, 2.6, 18, 2], [5.6, 2.2, 12, 0], [7.5, 1.4, 6, -1]]) { const s = new THREE.Mesh(new THREE.BoxGeometry(7.4 - wy * 0.4, hy, wz), white); s.position.set(0, wy, lz); g.add(s); const gl = new THREE.Mesh(new THREE.BoxGeometry(7.5 - wy * 0.4, hy * 0.45, wz * 0.92), wy < 4 ? warm : glass); gl.position.set(0, wy + 0.1, lz); g.add(gl); }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6, 6), white); mast.position.set(0, 10.5, -1); g.add(mast);
    for (let k = 0; k < 18; k++) { const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), warm); b2.position.set(-4.4 + (k % 9) * 1.1, 4 - Math.sin((k % 9) / 8 * Math.PI) * 0.5, 12 + (k > 8 ? 6 : 0)); g.add(b2); }
    g.visible = false; scene.add(g); HX.yachtOut = g; }
}
