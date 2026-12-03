// Enterable interiors. Every kind of place has a furnished room built far from the city (x >= 5000) and entered through a fade.
// Some places have their own room for their kind (Dot's Coffee is a diner, Calloway Lofts a safehouse...), see VARIANT.
// Story-only rooms (Rosa's apartment, the Elysium VIP room, the Rusty Anchor back room, the precinct bullpen and interrogation
// room, the hospital ward, the Meridian executive floor) are entered with G.interiors.enter(kind, poi).
// Each room is its own group, shown only while occupied; light pools and contact shadows are baked into the vertex colours.
import * as THREE from 'three';
import { G } from '../g.js';
import { Builder, lin } from '../world/geo.js';
import { MATS } from '../world/city.js';
import { TEX, SIGN_UV, makeInteriorTextures } from '../world/textures.js';
import { POI, INTERIOR_X } from '../world/map.js';
import { rand, pick, dist2, RNG } from '../util.js';
import { randomLook } from '../entities/character.js';
import { defineHeistInteriors } from './interiors_heist.js'; // heist & side-story sets (x 13000+)
import { poiEntry, planPoi, poiProvider } from './inpoi.js'; // the places' rooms inside their own buildings

const T = {}; // templates: key -> {kind, x0,z0,w,d,h, spawn, npcs, spots, lights, tint, level, music, noWeapons, ...}
// places with their own room instead of the shared one for their kind: poi id -> template key (template.kind must match)
export const VARIANT = { cafe: 'cafe', lotus: 'lotus', clinic: 'clinic', hospital2: 'brennan', pd1: 'precinct', pd3: 'beachpatrol', pd4: 'eastbrookpd', safe2: 'loft', safe3: 'condo', safe4: 'villa' };
let builder, bakeL, R0, OPEN = false, COLS = null; // OPEN: the exit is a doorway (rooms in place); COLS: colliders made for the template being defined
const C = (hex, m = 1.3) => lin(hex, m);
const EMIT = new Set(['neon', 'winlight', 'winview', 'winsea', 'nightglow', 'signs']);
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mulc = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// ---- surfaces
// tessellated quad (so baked light can vary across it): origin o, axes U and V of lengths lu, lv; U x V points along n
function grid(mat, o, U, V, lu, lv, n, col, tu = 2, tv = 2, cell = 0.7) {
  const nu = Math.max(1, Math.round(lu / cell)), nv = Math.max(1, Math.round(lv / cell));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a0 = i / nu * lu, a1 = (i + 1) / nu * lu, b0 = j / nv * lv, b1 = (j + 1) / nv * lv;
    const P = (a, b) => [o[0] + U[0] * a + V[0] * b, o[1] + U[1] * a + V[1] * b, o[2] + U[2] * a + V[2] * b];
    const p0 = P(a0, b0), p1 = P(a1, b0), p2 = P(a1, b1), p3 = P(a0, b1);
    builder.quad(mat, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], n[0], n[1], n[2], a0 / tu, b0 / tv, a1 / tu, b1 / tv, col[0], col[1], col[2]);
  }
}
// the shell of a room: floor, ceiling, four walls, colliders and the exit door in the middle of the south wall.
// o: {wall, wallS, ceil, ceilS}
function room(x0, z0, w, d, h, floorMat, floorCol, wallCol, ceilCol = 0x24262a, floorS = 4, o = {}) {
  const b = builder, t = 0.4, wc = C(wallCol), X1 = x0 + w, Z1 = z0 + d, wm = o.wall || 'concrete', ws = o.wallS || 4;
  R0 = { x0, z0, x1: X1, z1: Z1, y0: 0, y1: h };
  grid(floorMat, [x0, 0, Z1], [1, 0, 0], [0, 0, -1], w, d, [0, 1, 0], C(floorCol), floorS, floorS);
  grid(o.ceil || 'flat', [x0, h, z0], [1, 0, 0], [0, 0, 1], w, d, [0, -1, 0], C(ceilCol, 1), o.ceilS || 2, o.ceilS || 2, 1.0);
  grid(wm, [x0, 0, z0], [1, 0, 0], [0, 1, 0], w, h, [0, 0, 1], wc, ws, ws);
  const cx0 = x0 + w / 2 - 1.0, cx1 = x0 + w / 2 + 1.0, dh = 2.6;
  if (!OPEN) grid(wm, [X1, 0, Z1], [-1, 0, 0], [0, 1, 0], w, h, [0, 0, -1], wc, ws, ws);
  else { grid(wm, [X1, 0, Z1], [-1, 0, 0], [0, 1, 0], X1 - cx1, h, [0, 0, -1], wc, ws, ws); grid(wm, [cx0, 0, Z1], [-1, 0, 0], [0, 1, 0], cx0 - x0, h, [0, 0, -1], wc, ws, ws); grid(wm, [cx1, dh, Z1], [-1, 0, 0], [0, 1, 0], cx1 - cx0, h - dh, [0, 0, -1], wc, ws, ws); }
  grid(wm, [x0, 0, Z1], [0, 0, -1], [0, 1, 0], d, h, [1, 0, 0], wc, ws, ws);
  grid(wm, [X1, 0, z0], [0, 0, 1], [0, 1, 0], d, h, [-1, 0, 0], wc, ws, ws);
  G.col.addBox(x0 - t, z0 - t, X1 + t, z0, 0, h + 1); G.col.addBox(x0 - t, z0, x0, Z1, 0, h + 1); G.col.addBox(X1, z0, X1 + t, Z1, 0, h + 1);
  if (!OPEN) G.col.addBox(x0 - t, Z1, X1 + t, Z1 + t, 0, h + 1); else { G.col.addBox(x0 - t, Z1, cx0, Z1 + t, 0, h + 1); G.col.addBox(cx1, Z1, X1 + t, Z1 + t, 0, h + 1); G.col.addBox(cx0, Z1, cx1, Z1 + t, dh, h + 1); }
  G.col.addBox(x0, z0, X1, Z1, h, h + 1.5);
  // exit: frame, two leaves with push bars, a lit EXIT sign
  const cx = x0 + w / 2, dk = C(o.doorCol ?? 0x3a3e46, 1.1);
  if (OPEN) { for (const s of [-1, 1]) b.box('flat', cx + s * 1.0 - 0.06, 0, Z1 - 0.07, cx + s * 1.0 + 0.06, dh, Z1 + t, { col: C(0x1c1e22, 1.1), noTop: true }); b.box('flat', cx - 1.06, dh, Z1 - 0.07, cx + 1.06, dh + 0.1, Z1 + t, { col: C(0x1c1e22, 1.1) }); b.flat('shiny', cx - 1.0, Z1 - 0.05, cx + 1.0, Z1 + t + 0.02, 0.012, 1, [0.55, 0.56, 0.58]); }
  else b.box('flat', cx - 1.05, 0, Z1 - 0.07, cx + 1.05, 2.55, Z1, { col: C(0x1c1e22, 1.1), sides: 'new', noTop: true });
  for (const s of OPEN ? [] : [-1, 1]) {
    const a = cx + (s < 0 ? -0.95 : 0.02), c = cx + (s < 0 ? -0.02 : 0.95);
    b.quad('flat', c, 0.04, Z1 - 0.075, a, 0.04, Z1 - 0.075, a, 2.42, Z1 - 0.075, c, 2.42, Z1 - 0.075, 0, 0, -1, 0, 0, 1, 1, ...dk);
    b.quad('flat', c - 0.12, 1.3, Z1 - 0.08, a + 0.12, 1.3, Z1 - 0.08, a + 0.12, 2.25, Z1 - 0.08, c - 0.12, 2.25, Z1 - 0.08, 0, 0, -1, 0, 0, 1, 1, 0.04, 0.05, 0.06);
    b.box('shiny', a + 0.1, 0.98, Z1 - 0.13, c - 0.1, 1.05, Z1 - 0.08, { col: [0.8, 0.8, 0.82] });
  }
  b.box('flat', cx - 0.34, 2.62, Z1 - 0.12, cx + 0.34, 2.86, Z1 - 0.01, { col: C(0x1c1e22, 1) });
  b.quad('neon', cx + 0.3, 2.65, Z1 - 0.125, cx - 0.3, 2.65, Z1 - 0.125, cx - 0.3, 2.83, Z1 - 0.125, cx + 0.3, 2.83, Z1 - 0.125, 0, 0, -1, 0, 0, 1, 1, 0.2, 1.1, 0.35);
}
// a quad flat on a wall, facing into the room. axis 'x': the wall runs along x at z = at; 'z': along z at x = at. inward = +1/-1
function wq(mat, axis, a0, a1, at, y0, y1, inward, col, off = 0.02, uv = null) {
  const p = at + inward * off, u = uv || [0, 0, 1, 1];
  if (axis === 'x') { if (inward > 0) builder.wall(mat, a0, p, a1, p, y0, y1, 1, 1, col, 0, 0, u); else builder.wall(mat, a1, p, a0, p, y0, y1, 1, 1, col, 0, 0, u); }
  else if (inward > 0) builder.wall(mat, p, a1, p, a0, y0, y1, 1, 1, col, 0, 0, u); else builder.wall(mat, p, a0, p, a1, y0, y1, 1, 1, col, 0, 0, u);
}
// a box standing against a wall, depth metres into the room
function wb(mat, axis, a0, a1, at, y0, y1, inward, depth, col, collide = false, off = 0) {
  const p0 = at + inward * off, p1 = at + inward * (off + depth), lo = Math.min(p0, p1), hi = Math.max(p0, p1);
  if (axis === 'x') { builder.box(mat, a0, y0, lo, a1, y1, hi, { col, tileW: 2, tileH: 2 }); if (collide) G.col.addBox(a0, lo, a1, hi, y0, y1, { noCam: y1 < 1.6 }); }
  else { builder.box(mat, lo, y0, a0, hi, y1, a1, { col, tileW: 2, tileH: 2 }); if (collide) G.col.addBox(lo, a0, hi, a1, y0, y1, { noCam: y1 < 1.6 }); }
}
// painted wainscot, rail and baseboard round a room (leaves the exit door clear)
function wainscot(x0, z0, w, d, hex, railHex = 0x2a2420, top = 1.0, mat = 'flat') {
  const b = builder, c = C(hex, 1.15), r = C(railHex, 1.1), X1 = x0 + w, Z1 = z0 + d, cx = x0 + w / 2, t = 0.03;
  const seg = (ax, az, bx, bz) => { const horiz = Math.abs(bx - ax) > Math.abs(bz - az); const x = Math.min(ax, bx), z = Math.min(az, bz), xx = Math.max(ax, bx), zz = Math.max(az, bz); b.box(mat, x - (horiz ? 0 : t), 0.1, z - (horiz ? t : 0), xx + (horiz ? 0 : t), top, zz + (horiz ? t : 0), { col: c, tileW: 1.5, tileH: 1.5 }); b.box('flat', x - (horiz ? 0 : t * 2), top, z - (horiz ? t * 2 : 0), xx + (horiz ? 0 : t * 2), top + 0.07, zz + (horiz ? t * 2 : 0), { col: r }); b.box('flat', x - (horiz ? 0 : t * 1.5), 0, z - (horiz ? t * 1.5 : 0), xx + (horiz ? 0 : t * 1.5), 0.1, zz + (horiz ? t * 1.5 : 0), { col: r }); };
  seg(x0, z0, X1, z0); seg(x0, z0, x0, Z1); seg(X1, z0, X1, Z1); seg(x0, Z1, cx - 1.1, Z1); seg(cx + 1.1, Z1, X1, Z1);
}
// crown moulding under the ceiling
function cornice(x0, z0, w, d, h, hex) { const c = C(hex, 1.2), X1 = x0 + w, Z1 = z0 + d, e = 0.06; builder.box('flat', x0, h - 0.12, z0, X1, h, z0 + e, { col: c, noTop: true, bottom: true }); builder.box('flat', x0, h - 0.12, Z1 - e, X1, h, Z1, { col: c, noTop: true, bottom: true }); builder.box('flat', x0, h - 0.12, z0, x0 + e, h, Z1, { col: c, noTop: true, bottom: true }); builder.box('flat', X1 - e, h - 0.12, z0, X1, h, Z1, { col: c, noTop: true, bottom: true }); }
// a window: a view of the city (or sea) behind glass, frame, mullions, sill and optional blinds
function win(axis, a0, a1, at, y0 = 1.1, y1 = 2.4, inward = 1, bars = 3, o = {}) {
  const f = C(o.frame ?? 0x2a2622, 1.1), fw = 0.07, mat = o.sea ? 'winsea' : 'winview';
  wq(mat, axis, a0, a1, at, y0, y1, inward, [1, 1, 1], 0.012, [a0 / 32 + (o.u || 0), 0.18 + y0 * 0.14, a1 / 32 + (o.u || 0), 0.18 + y1 * 0.14]);
  const q = (u0, v0, u1, v1, d, col) => wb('flat', axis, u0, u1, at, v0, v1, inward, d, col, false, 0.012);
  q(a0 - fw, y0 - fw, a1 + fw, y0, 0.06, f); q(a0 - fw, y1, a1 + fw, y1 + fw, 0.06, f); q(a0 - fw, y0, a0, y1, 0.06, f); q(a1, y0, a1 + fw, y1, 0.06, f);
  for (let i = 1; i < bars; i++) { const u = a0 + (a1 - a0) * i / bars; q(u - 0.025, y0, u + 0.025, y1, 0.05, f); }
  if (o.transom) q(a0, y0 + (y1 - y0) * 0.72, a1, y0 + (y1 - y0) * 0.72 + 0.05, 0.05, f);
  q(a0 - 0.12, y0 - 0.12, a1 + 0.12, y0 - fw, 0.16, C(o.sill ?? 0xd8d0c0, 1.1));
  if (o.blinds) { const yb = y1 - (y1 - y0) * o.blinds, bc = C(o.blindCol ?? 0xe8e4d8, 1.1); for (let y = y1 - 0.03; y > yb; y -= 0.055) q(a0 - 0.02, y - 0.035, a1 + 0.02, y, 0.09, bc); q(a0 - 0.03, yb - 0.05, a1 + 0.03, yb, 0.1, mulc(bc, 0.8)); }
  if (o.curtains) { const cc = C(o.curtains, 1.1); for (const s of [0, 1]) { const ca = s ? a1 - 0.05 : a0 - 0.35, cb = s ? a1 + 0.35 : a0 + 0.05; for (let k = 0; k < 4; k++) { const u0 = ca + (cb - ca) * k / 4, u1 = ca + (cb - ca) * (k + 1) / 4; q(u0, y0 - 0.3, u1, y1 + 0.25, 0.1 + (k % 2) * 0.05, mulc(cc, 0.85 + (k % 2) * 0.2)); } } q(a0 - 0.45, y1 + 0.24, a1 + 0.45, y1 + 0.3, 0.14, C(0x3a2a1c)); }
}
// a framed picture / notice on a wall
function picture(axis, a0, a1, at, y0, y1, hex, inward = 1, frame = 0x1c1814) {
  wb('flat', axis, a0 - 0.05, a1 + 0.05, at, y0 - 0.05, y1 + 0.05, inward, 0.03, C(frame, 1.1));
  wq('flat', axis, a0, a1, at, y0, y1, inward, C(hex, 1.2), 0.035);
}
// art: a framed canvas with a few colour fields
function art(axis, a0, a1, at, y0, y1, inward, r) {
  picture(axis, a0, a1, at, y0, y1, 0xece6d8, inward, 0x2a2418);
  const n = r.int(2, 4); for (let k = 0; k < n; k++) { const u0 = a0 + (a1 - a0) * r.range(0.08, 0.6), u1 = Math.min(a1 - 0.05, u0 + (a1 - a0) * r.range(0.15, 0.45)), v0 = y0 + (y1 - y0) * r.range(0.08, 0.6), v1 = Math.min(y1 - 0.05, v0 + (y1 - y0) * r.range(0.15, 0.4)); wq('flat', axis, u0, u1, at, v0, v1, inward, C(r.pick([0xc8463c, 0x2a5a8a, 0xd8a028, 0x1c1c22, 0x3a7a5a, 0xe8c8a0]), 1.1), 0.04 + k * 0.002); }
}
function sign(name, axis, a0, a1, at, y0, inward, back = 0x0c0c10) {
  const uv = SIGN_UV[name]; if (!uv) return; const h = (a1 - a0) / 4;
  if (back !== null) wb('flat', axis, a0 - 0.08, a1 + 0.08, at, y0 - 0.06, y0 + h + 0.06, inward, 0.05, C(back, 1));
  wq('signs', axis, a0, a1, at, y0, y0 + h, inward, [1, 1, 1], 0.06, [uv.u0, uv.v0, uv.u1, uv.v1]);
}
// a lit glass display case: frame, glowing top and shelf, the glass itself left out so the goods show
function glassCase(x0, y0, z0, x1, y1, z1, rgb = [2.4, 2.0, 1.4]) { const f = C(0x2a2a2e); builder.box('flat', x0, y0, z0, x1, y0 + 0.04, z1, { col: f }); builder.box('flat', x0, y1 - 0.03, z0, x1, y1, z1, { col: f }); for (const [a, b] of [[x0, z0], [x1 - 0.03, z0], [x0, z1 - 0.03], [x1 - 0.03, z1 - 0.03]]) builder.box('flat', a, y0, b, a + 0.03, y1, b + 0.03, { col: f, noTop: true }); builder.quad('neon', x0, y1 - 0.031, z0, x1, y1 - 0.031, z0, x1, y1 - 0.031, z1, x0, y1 - 0.031, z1, 0, -1, 0, 0, 0, 1, 1, rgb[0] * 0.5, rgb[1] * 0.5, rgb[2] * 0.5); bakeL.push([(x0 + x1) / 2, y1 - 0.1, (z0 + z1) / 2, new THREE.Color(rgb[0] / 2.4, rgb[1] / 2.4, rgb[2] / 2.4), 0.3, 1.2]); }
function box(x0, y0, z0, x1, y1, z1, hex, collide = true, mat = 'flat', mul = 1.2) { builder.box(mat, x0, y0, z0, x1, y1, z1, { col: C(hex, mul), tileW: 3, tileH: 3 }); if (collide) G.col.addBox(x0, z0, x1, z1, y0, y1, { noCam: y1 < 1.6 }); }
function glow(x0, y0, z0, x1, y1, z1, rgb) { builder.box('neon', x0, y0, z0, x1, y1, z1, { col: [rgb[0] * 0.55, rgb[1] * 0.55, rgb[2] * 0.55] }); }
function panel(x, z, y, w = 1.2, d = 0.6, rgb = [1.9, 1.8, 1.6], bk = 1) {
  builder.box('flat', x - w / 2 - 0.05, y - 0.03, z - d / 2 - 0.05, x + w / 2 + 0.05, y, z + d / 2 + 0.05, { col: C(0xd8d8d4, 1.1), noTop: true });
  builder.quad('neon', x - w / 2, y - 0.035, z - d / 2, x + w / 2, y - 0.035, z - d / 2, x + w / 2, y - 0.035, z + d / 2, x - w / 2, y - 0.035, z + d / 2, 0, -1, 0, 0, 0, 1, 1, rgb[0] * 0.6, rgb[1] * 0.6, rgb[2] * 0.6);
  if (bk) bakeL.push([x, y - 0.3, z, new THREE.Color(rgb[0] / 2.2, rgb[1] / 2.2, rgb[2] / 2.2), 0.55 * bk, 3.2 + w]);
}
function counter(x0, z0, x1, z1, hex = 0x4a3a2a, top = 0x1c1c20, mat = 'flat') { box(x0, 0, z0, x1, 1.05, z1, hex, true, mat); builder.box('flat', x0 - 0.06, 1.05, z0 - 0.06, x1 + 0.06, 1.12, z1 + 0.06, { col: C(top) }); builder.box('flat', x0 + 0.02, 0, z0 - 0.04, x1 - 0.02, 0.1, z1 + 0.04, { col: C(0x101012), noTop: true }); }
// a box rotated about y with an offset in its own frame (local +z is forward = (sin yaw, cos yaw))
function rb(mat, cx, cz, yaw, lx, lz, hw, hd, y0, y1, col) { const c = Math.cos(yaw), s = Math.sin(yaw); builder.rbox(mat, cx + lx * c + lz * s, cz - lx * s + lz * c, hw, hd, y0, y1, yaw, col, 1); }
function chair(cx, cz, yaw, col = C(0x5a3a22), leg = C(0x2a2a2e), sh = 0.46, mat = 'flat') {
  rb(mat, cx, cz, yaw, 0, 0.02, 0.22, 0.21, sh - 0.05, sh, col); rb(mat, cx, cz, yaw, 0, -0.2, 0.21, 0.025, sh, sh + 0.46, col);
  for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) rb('flat', cx, cz, yaw, lx, lz, 0.018, 0.018, 0, sh - 0.05, leg);
}
function officeChair(cx, cz, yaw, col = C(0x22242a)) {
  rb('flat', cx, cz, yaw, 0, 0.02, 0.25, 0.24, 0.44, 0.52, col); rb('flat', cx, cz, yaw, 0, -0.24, 0.23, 0.04, 0.55, 1.08, col);
  builder.cyl('shiny', cx, cz, 0.03, 0.03, 0.08, 0.44, 6, [0.6, 0.6, 0.62]); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; builder.beam('flat', cx, 0.08, cz, cx + Math.cos(a) * 0.3, 0.04, cz + Math.sin(a) * 0.3, 0.04, C(0x18181a)); }
}
function stool(cx, cz, h = 0.75, seat = C(0xc8322e), pole = [0.8, 0.8, 0.84], wood = false) {
  if (wood) { for (const [ox, oz] of [[-0.14, -0.14], [0.14, -0.14], [0.14, 0.14], [-0.14, 0.14]]) builder.beam('flat', cx + ox, 0, cz + oz, cx + ox * 0.6, h - 0.04, cz + oz * 0.6, 0.04, seat); builder.cyl('flat', cx, cz, 0.19, 0.19, h - 0.05, h, 10, seat); return; }
  builder.cyl('shiny', cx, cz, 0.2, 0.2, 0, 0.03, 10, pole); builder.cyl('shiny', cx, cz, 0.045, 0.045, 0.03, h - 0.08, 6, pole); builder.cyl('shiny', cx, cz, 0.21, 0.2, h - 0.1, h - 0.07, 10, pole); builder.cyl('flat', cx, cz, 0.21, 0.2, h - 0.07, h, 12, seat);
}
function table(x0, z0, x1, z1, h = 0.75, top = C(0x6a4a30), leg = C(0x2a2a2e), mat = 'flat', collide = true) {
  builder.box(mat, x0, h - 0.045, z0, x1, h, z1, { col: top, tileW: 1.5, tileH: 1.5, bottom: true });
  for (const [x, z] of [[x0 + 0.06, z0 + 0.06], [x1 - 0.06, z0 + 0.06], [x1 - 0.06, z1 - 0.06], [x0 + 0.06, z1 - 0.06]]) builder.box('flat', x - 0.03, 0, z - 0.03, x + 0.03, h - 0.045, z + 0.03, { col: leg, noTop: true });
  if (collide) G.col.addBox(x0, z0, x1, z1, 0, h, { noCam: true });
}
function roundTable(cx, cz, r, h = 0.75, top = C(0xe8e4dc), leg = C(0x2a2a2e), mat = 'flat') { builder.cyl(mat, cx, cz, r, r, h - 0.04, h, 16, top); builder.cyl('flat', cx, cz, 0.04, 0.04, 0.03, h - 0.04, 6, leg); builder.cyl('flat', cx, cz, r * 0.55, r * 0.5, 0, 0.03, 10, leg); }
// sofa: centre, facing yaw, width w
function sofa(cx, cz, yaw, w, col, d = 0.9, legs = true) {
  const dk = mulc(col, 0.78);
  rb('flat', cx, cz, yaw, 0, 0, w / 2, d / 2, 0.1, 0.42, dk); rb('flat', cx, cz, yaw, 0, 0.06, w / 2 - 0.14, d / 2 - 0.12, 0.42, 0.52, col);
  rb('flat', cx, cz, yaw, 0, -d / 2 + 0.13, w / 2, 0.13, 0.42, 0.95, col); for (const s of [-1, 1]) rb('flat', cx, cz, yaw, s * (w / 2 - 0.1), 0.02, 0.1, d / 2 - 0.02, 0.42, 0.68, dk);
  if (w > 1.4) for (let k = 1; k < Math.round(w / 0.7); k++) rb('flat', cx, cz, yaw, -w / 2 + 0.14 + (w - 0.28) * k / Math.round(w / 0.7), 0.06, 0.006, d / 2 - 0.12, 0.42, 0.525, mulc(col, 0.6));
  if (legs) for (const [lx, lz] of [[-w / 2 + 0.08, -d / 2 + 0.08], [w / 2 - 0.08, -d / 2 + 0.08], [w / 2 - 0.08, d / 2 - 0.08], [-w / 2 + 0.08, d / 2 - 0.08]]) rb('flat', cx, cz, yaw, lx, lz, 0.03, 0.03, 0, 0.1, C(0x1c1814));
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)), hx = w / 2 * c + d / 2 * s, hz = w / 2 * s + d / 2 * c; G.col.addBox(cx - hx, cz - hz, cx + hx, cz + hz, 0, 0.55, { noCam: true });
}
// bed: rectangle, headboard at side 'n'|'s'|'e'|'w'
function bed(x0, z0, x1, z1, head, frame, sheet, blanket, pillow = C(0xf0ece4)) {
  box(x0, 0, z0, x1, 0.32, z1, 0x2a1c14, true); builder.box('flat', x0 + 0.04, 0.32, z0 + 0.04, x1 - 0.04, 0.55, z1 - 0.04, { col: sheet });
  const hz = head === 'n' || head === 's', hb = head === 'n' ? [x0, z0 - 0.02, x1, z0 + 0.08] : head === 's' ? [x0, z1 - 0.08, x1, z1 + 0.02] : head === 'w' ? [x0 - 0.02, z0, x0 + 0.08, z1] : [x1 - 0.08, z0, x1 + 0.02, z1];
  builder.box('flat', hb[0], 0, hb[1], hb[2], 1.1, hb[3], { col: frame });
  const L = hz ? z1 - z0 : x1 - x0, blk = L * 0.62;
  if (head === 'n') builder.box('flat', x0 + 0.02, 0.32, z1 - blk, x1 - 0.02, 0.6, z1 + 0.02, { col: blanket }); else if (head === 's') builder.box('flat', x0 + 0.02, 0.32, z0 - 0.02, x1 - 0.02, 0.6, z0 + blk, { col: blanket }); else if (head === 'w') builder.box('flat', x1 - blk, 0.32, z0 + 0.02, x1 + 0.02, 0.6, z1 - 0.02, { col: blanket }); else builder.box('flat', x0 - 0.02, 0.32, z0 + 0.02, x0 + blk, 0.6, z1 - 0.02, { col: blanket });
  const W = hz ? x1 - x0 : z1 - z0, np = W > 1.3 ? 2 : 1;
  for (let k = 0; k < np; k++) { const a = (k + 0.5) / np; if (head === 'n') builder.box('flat', x0 + W * a - W / np * 0.4, 0.55, z0 + 0.12, x0 + W * a + W / np * 0.4, 0.68, z0 + 0.5, { col: pillow }); else if (head === 's') builder.box('flat', x0 + W * a - W / np * 0.4, 0.55, z1 - 0.5, x0 + W * a + W / np * 0.4, 0.68, z1 - 0.12, { col: pillow }); else if (head === 'w') builder.box('flat', x0 + 0.12, 0.55, z0 + W * a - W / np * 0.4, x0 + 0.5, 0.68, z0 + W * a + W / np * 0.4, { col: pillow }); else builder.box('flat', x1 - 0.5, 0.55, z0 + W * a - W / np * 0.4, x1 - 0.12, 0.68, z0 + W * a + W / np * 0.4, { col: pillow }); }
}
// rows of small things on a shelf face: books, bottles, boxes, cans. Shelf runs along axis from a0 to a1 at depth range
function goods(axis, a0, a1, at, inward, y, depth, kind, r, h = 0.28) {
  let u = a0 + 0.03;
  while (u < a1 - 0.05) {
    const wv = kind === 'books' ? r.range(0.025, 0.06) : kind === 'bottles' ? 0.085 : kind === 'cans' ? 0.075 : r.range(0.12, 0.3);
    if (u + wv > a1 - 0.03) break;
    if (r.chance(kind === 'books' ? 0.94 : 0.82)) {
      const hh = kind === 'books' ? h * r.range(0.65, 1) : kind === 'bottles' ? r.range(0.22, 0.32) : kind === 'cans' ? 0.12 : h * r.range(0.4, 1);
      const col = kind === 'books' ? C(r.pick([0x7a2a22, 0x2a3a5a, 0x2a4a2a, 0x8a6a2a, 0x3a2a1c, 0xd8d0b8, 0x1c1c22, 0x6a3a5a]), 1.1) : kind === 'bottles' ? C(r.pick([0x6a3a10, 0x1a4a22, 0xc8d0d0, 0x2a3a6a, 0x8a1a1a]), 1.2) : C(r.pick([0xc83a32, 0xf0c828, 0x2a6a8a, 0x2f8a52, 0xd86a28, 0xf0f0f0, 0x7a3a8a]), 1.1);
      const d0 = 0.04, d1 = depth - 0.04;
      if (kind === 'bottles' || kind === 'cans') { const bx = axis === 'x' ? u + wv / 2 : at + inward * (d0 + d1) / 2, bz = axis === 'x' ? at + inward * (d0 + d1) / 2 : u + wv / 2; builder.cyl('flat', bx, bz, wv * 0.4, wv * 0.4, y, y + hh * 0.68, 6, col); if (kind === 'bottles') builder.cyl('flat', bx, bz, wv * 0.4, wv * 0.13, y + hh * 0.68, y + hh, 6, col); }
      else wb('flat', axis, u, u + wv - 0.006, at, y, y + hh, inward, d1 - d0, col, false, d0);
    }
    u += wv + (kind === 'books' ? 0.002 : 0.02);
  }
}
// a shelf unit against a wall with rows of goods
function shelfUnit(axis, a0, a1, at, inward, h, rows, kind, r, col = C(0x5a4030), depth = 0.38) {
  wb('flat', axis, a0, a0 + 0.03, at, 0, h, inward, depth, col); wb('flat', axis, a1 - 0.03, a1, at, 0, h, inward, depth, col);
  wq('flat', axis, a0, a1, at, 0, h, inward, mulc(col, 0.7), 0.01);
  for (let k = 0; k <= rows; k++) { const y = 0.08 + k * (h - 0.1) / rows; wb('flat', axis, a0 + 0.03, a1 - 0.03, at, y - 0.025, y, inward, depth, col); if (k < rows) goods(axis, a0 + 0.03, a1 - 0.03, at, inward, y, depth, typeof kind === 'function' ? kind(k) : kind, r, (h - 0.1) / rows - 0.06); }
  if (axis === 'x') G.col.addBox(a0, Math.min(at, at + inward * depth), a1, Math.max(at, at + inward * depth), 0, h); else G.col.addBox(Math.min(at, at + inward * depth), a0, Math.max(at, at + inward * depth), a1, 0, h);
}
function plant(x, z, s = 1, pot = C(0xb8a890), leaf = C(0x3f7a34)) {
  builder.cyl('flat', x, z, 0.22 * s, 0.17 * s, 0, 0.42 * s, 10, pot); builder.cyl('flat', x, z, 0.2 * s, 0.2 * s, 0.4 * s, 0.42 * s, 10, C(0x2a1e14));
  builder.beam('flat', x, 0.4 * s, z, x + 0.05 * s, 1.0 * s, z - 0.03 * s, 0.04 * s, C(0x4a3a24));
  const L = [[0, 1.25, 0, 0.42], [0.22, 1.0, 0.12, 0.34], [-0.2, 1.05, -0.1, 0.34], [0.05, 0.8, -0.24, 0.3], [-0.1, 0.78, 0.22, 0.28]];
  L.forEach(([ox, oy, oz, rr], k) => { const c = mulc(leaf, 0.8 + (k % 3) * 0.15); builder.cyl('flat', x + ox * s, z + oz * s, rr * s, rr * 0.75 * s, oy * s - 0.2 * s, oy * s, 7, c); builder.cyl('flat', x + ox * s, z + oz * s, rr * 0.75 * s, 0.02, oy * s, oy * s + 0.22 * s, 7, mulc(c, 1.1)); });
}
// ceiling pendant: cord, shade, glowing bulb; adds a baked light pool
function pendant(x, z, h, drop = 0.7, shade = C(0x1c1c20), rgb = [2.4, 1.9, 1.2], r = 0.24, k = 0.8) {
  const y = h - drop;
  builder.beam('flat', x, h, z, x, y + 0.22, z, 0.012, C(0x101010));
  builder.cyl('flat', x, z, r, r * 0.3, y, y + 0.24, 12, shade, 2, 2, true);
  builder.cyl('neon', x, z, r * 0.5, r * 0.5, y - 0.02, y + 0.02, 10, mulc(rgb, 0.5), 2, 2, true);
  bakeL.push([x, y - 0.1, z, new THREE.Color(rgb[0] / 2.4, rgb[1] / 2.4, rgb[2] / 2.4), k, 3.6]);
}
function bulb(x, z, h, drop, rgb = [2.6, 1.7, 0.8], k = 0.45) { const y = h - drop; builder.beam('flat', x, h, z, x, y + 0.1, z, 0.01, C(0x101010)); builder.cyl('neon', x, z, 0.05, 0.065, y - 0.05, y + 0.1, 8, mulc(rgb, 0.5)); bakeL.push([x, y, z, new THREE.Color(rgb[0] / 2.6, rgb[1] / 2.6, rgb[2] / 2.6), k, 3]); }
function lamp(x, z, h = 1.6, shade = C(0xe8dcc0), rgb = [2.2, 1.7, 1.0], k = 0.55) {
  builder.cyl('flat', x, z, 0.16, 0.18, 0, 0.04, 10, C(0x2a2622)); builder.cyl('flat', x, z, 0.02, 0.02, 0.04, h - 0.25, 6, C(0x2a2622));
  builder.cyl('flat', x, z, 0.24, 0.16, h - 0.3, h, 12, shade, 2, 2, false); builder.cyl('neon', x, z, 0.12, 0.12, h - 0.3, h - 0.26, 10, mulc(rgb, 0.45));
  bakeL.push([x, h - 0.2, z, new THREE.Color(rgb[0] / 2.2, rgb[1] / 2.2, rgb[2] / 2.2), k, 3]);
}
function tableLamp(x, y, z, rgb = [2.2, 1.7, 1.0]) { builder.cyl('flat', x, z, 0.08, 0.1, y, y + 0.06, 8, C(0x3a3028)); builder.cyl('flat', x, z, 0.015, 0.015, y + 0.06, y + 0.32, 6, C(0x3a3028)); builder.cyl('flat', x, z, 0.16, 0.1, y + 0.28, y + 0.46, 10, C(0xe8dcc0), 2, 2, false); builder.cyl('neon', x, z, 0.08, 0.08, y + 0.28, y + 0.3, 8, mulc(rgb, 0.45)); bakeL.push([x, y + 0.35, z, new THREE.Color(rgb[0] / 2.2, rgb[1] / 2.2, rgb[2] / 2.2), 0.4, 2.2]); }
// a wall-mounted screen showing something: rgb is the picture's average colour
function screen(axis, a0, a1, at, y0, y1, inward, rgb, r) {
  wb('flat', axis, a0 - 0.04, a1 + 0.04, at, y0 - 0.04, y1 + 0.04, inward, 0.06, C(0x101012));
  wq('neon', axis, a0, a1, at, y0, y1, inward, mulc(rgb, 0.35), 0.065);
  if (r) for (let k = 0; k < 3; k++) { const u0 = a0 + (a1 - a0) * r.range(0, 0.6), v0 = y0 + (y1 - y0) * r.range(0, 0.6); wq('neon', axis, u0, Math.min(a1, u0 + (a1 - a0) * r.range(0.2, 0.4)), at, v0, Math.min(y1, v0 + (y1 - y0) * r.range(0.15, 0.4)), inward, mulc([r.range(0.3, 2.4), r.range(0.3, 2.4), r.range(0.3, 2.4)], 0.35), 0.067 + k * 0.001); }
}
// a computer monitor on a desk, facing yaw
function monitor(x, y, z, yaw, rgb = [0.7, 1.1, 1.6]) { rb('flat', x, z, yaw, 0, 0, 0.27, 0.025, y + 0.12, y + 0.48, C(0x16171a)); rb('neon', x, z, yaw, 0, 0.028, 0.24, 0.002, y + 0.14, y + 0.46, mulc(rgb, 0.45)); rb('flat', x, z, yaw, 0, -0.04, 0.03, 0.03, y, y + 0.14, C(0x16171a)); rb('flat', x, z, yaw, 0, 0.18, 0.22, 0.07, y, y + 0.02, C(0x2a2a2e)); }
// a desk with a monitor, papers and a chair; the user sits at side `face` (yaw the chair looks along)
function desk(x0, z0, x1, z1, face, r, col = C(0x6a5a48), chairCol = C(0x22242a), nMon = 1) {
  table(x0, z0, x1, z1, 0.76, col, C(0x2a2a2e), 'flat', true);
  builder.box('flat', x0 + 0.05, 0.25, face === 0 ? z0 + 0.05 : z1 - 0.07, x1 - 0.05, 0.72, face === 0 ? z0 + 0.07 : z1 - 0.05, { col: mulc(col, 0.7) });
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; // face 0: the user sits on the +z side, looking -z
  const sz = face === 0 ? z1 + 0.45 : z0 - 0.45;
  for (let k = 0; k < nMon; k++) monitor(cx + (k - (nMon - 1) / 2) * 0.6, 0.76, face === 0 ? z0 + 0.2 : z1 - 0.2, face === 0 ? 0 : Math.PI, r.pick([[0.7, 1.1, 1.6], [1.4, 1.4, 1.3], [0.9, 1.3, 1.1]]));
  builder.box('flat', cx - 0.22, 0.76, cz + (face === 0 ? 0.12 : -0.12) - 0.07, cx + 0.22, 0.785, cz + (face === 0 ? 0.12 : -0.12) + 0.07, { col: C(0x2a2a2e) });
  for (let k = 0; k < r.int(1, 3); k++) { const px = r.range(x0 + 0.15, x1 - 0.4), pz = r.range(z0 + 0.1, z1 - 0.35); builder.box('flat', px, 0.76, pz, px + 0.24, 0.76 + r.range(0.01, 0.12), pz + 0.31, { col: C(r.pick([0xf4f0e6, 0xe8e0c8, 0xd8d8d0])) }); }
  if (r.chance(0.6)) builder.cyl('flat', x1 - 0.2, cz, 0.045, 0.04, 0.76, 0.86, 8, C(r.pick([0xf0f0f0, 0xc83a32, 0x2a6a8a])));
  officeChair(cx + r.range(-0.2, 0.2), sz, (face === 0 ? Math.PI : 0) + r.range(-0.4, 0.4), chairCol);
}
function fridge(x0, z0, x1, z1, h = 1.8, hex = 0xe8e8e4) { box(x0, 0, z0, x1, h, z1, hex, true, 'flat', 1.2); builder.box('flat', x0 - 0.005, h * 0.62, z0 - 0.005, x1 + 0.005, h * 0.63, z1 + 0.005, { col: C(0x9a9a98), noTop: true }); }
// kitchen run against a wall: base cabinets, worktop, sink, stove, wall cabinets
function kitchen(axis, a0, a1, at, inward, r, cab = C(0xe8e4dc), top = C(0x3a3a3c), o = {}) {
  wb('flat', axis, a0, a1, at, 0.1, 0.88, inward, 0.6, cab, true); wb('flat', axis, a0, a1, at, 0, 0.1, inward, 0.55, C(0x1c1c1e));
  wb('flat', axis, a0 - 0.02, a1 + 0.02, at, 0.88, 0.92, inward, 0.63, top);
  for (let u = a0 + 0.6; u < a1 - 0.1; u += 0.6) wq('flat', axis, u - 0.006, u + 0.006, at, 0.12, 0.86, inward, mulc(cab, 0.6), 0.602);
  for (let u = a0 + 0.25; u < a1 - 0.1; u += 0.6) wq('flat', axis, u, u + 0.12, at, 0.74, 0.76, inward, C(0x8a8a8a), 0.606);
  if (!o.noUpper) { wb('flat', axis, a0, a1, at, 1.5, 2.2, inward, 0.35, cab); for (let u = a0 + 0.6; u < a1 - 0.1; u += 0.6) wq('flat', axis, u - 0.006, u + 0.006, at, 1.52, 2.18, inward, mulc(cab, 0.6), 0.352); }
  wq('flat', axis, a0, a1, at, 0.92, 1.5, inward, C(o.splash ?? 0xd8d4c8, 1.1), 0.01);
  const sk = a0 + (a1 - a0) * 0.3; wb('shiny', axis, sk - 0.35, sk + 0.35, at, 0.9, 0.93, inward, 0.5, [0.55, 0.56, 0.6], false, 0.06);
  wb('shiny', axis, sk - 0.03, sk + 0.03, at, 0.92, 1.25, inward, 0.06, [0.75, 0.75, 0.78], false, 0.03);
  const st = a0 + (a1 - a0) * 0.72; wb('flat', axis, st - 0.32, st + 0.32, at, 0.92, 0.94, inward, 0.55, C(0x141416), false, 0.04);
  for (const du of [-0.16, 0.16]) for (const dd of [0.18, 0.4]) { const bx = axis === 'x' ? st + du : at + inward * dd, bz = axis === 'x' ? at + inward * dd : st + du; builder.cyl('flat', bx, bz, 0.08, 0.08, 0.94, 0.955, 8, C(0x3a3a3c)); }
  for (let k = 0; k < r.int(2, 5); k++) { const u = r.range(a0 + 0.2, a1 - 0.2); if (Math.abs(u - sk) < 0.45 || Math.abs(u - st) < 0.45) continue; const bx = axis === 'x' ? u : at + inward * 0.35, bz = axis === 'x' ? at + inward * 0.35 : u; builder.cyl('flat', bx, bz, 0.06, 0.06, 0.92, 0.92 + r.range(0.08, 0.3), 8, C(r.pick([0xc8463c, 0xf0f0e8, 0x2a6a8a, 0xd8a028]))); }
}
function rug(x0, z0, x1, z1, col, border = null) { builder.flat('paint', x0, z0, x1, z1, 0.008, 1, col); if (border) { const b = 0.12; builder.flat('paint', x0 + b, z0 + b, x1 - b, z1 - b, 0.01, 1, border); builder.flat('paint', x0 + b * 2, z0 + b * 2, x1 - b * 2, z1 - b * 2, 0.012, 1, col); } }
function clock(axis, a, at, y, inward) { wb('flat', axis, a - 0.18, a + 0.18, at, y - 0.18, y + 0.18, inward, 0.05, C(0x1c1c20)); wq('flat', axis, a - 0.15, a + 0.15, at, y - 0.15, y + 0.15, inward, C(0xf4f2ea, 1.2), 0.055); wq('flat', axis, a - 0.01, a + 0.01, at, y, y + 0.12, inward, C(0x101010), 0.057); wq('flat', axis, a, a + 0.09, at, y - 0.01, y + 0.01, inward, C(0x101010), 0.058); }
function filing(x, z, yaw, col = C(0x6a7078), h = 1.35) { rb('flat', x, z, yaw, 0, 0, 0.24, 0.32, 0, h, col); for (let k = 0; k < 4; k++) rb('flat', x, z, yaw, 0, 0.322, 0.2, 0.004, 0.08 + k * h / 4, 0.08 + k * h / 4 + h / 4 - 0.06, mulc(col, 1.1)); for (let k = 0; k < 4; k++) rb('shiny', x, z, yaw, 0, 0.33, 0.06, 0.01, 0.24 + k * h / 4, 0.27 + k * h / 4, [0.7, 0.7, 0.72]); G.col.addBox(x - 0.32, z - 0.32, x + 0.32, z + 0.32, 0, h); }
function lockers(axis, a0, a1, at, inward, col = C(0x5a6a7a)) { const n = Math.floor((a1 - a0) / 0.42); for (let k = 0; k < n; k++) { const u = a0 + k * 0.42; wb('flat', axis, u + 0.005, u + 0.415, at, 0.12, 1.95, inward, 0.48, mulc(col, 0.92 + (k % 2) * 0.08), false); for (let s = 0; s < 3; s++) wq('flat', axis, u + 0.12, u + 0.3, at, 1.6 + s * 0.05, 1.62 + s * 0.05, inward, mulc(col, 0.5), 0.485); wq('shiny', axis, u + 0.33, u + 0.36, at, 1.0, 1.15, inward, [0.7, 0.7, 0.72], 0.486); } wb('flat', axis, a0, a0 + n * 0.42, at, 0, 0.12, inward, 0.45, C(0x1c1c1e), true); }
function cooler(x, z) { builder.box('flat', x - 0.17, 0, z - 0.17, x + 0.17, 1.0, z + 0.17, { col: C(0xe8e8e4) }); builder.cyl('flat', x, z, 0.14, 0.14, 1.0, 1.42, 10, C(0x9ac8e8, 1.1)); builder.box('flat', x - 0.06, 0.78, z + 0.17, x + 0.06, 0.86, z + 0.2, { col: C(0x2a6ac8) }); }
function rope(x0, z0, x1, z1, y = 0.85, col = C(0x8a1420, 1.3)) { const n = 8; for (let k = 0; k < n; k++) { const a = k / n, b = (k + 1) / n, sa = Math.sin(a * Math.PI) * 0.12, sb = Math.sin(b * Math.PI) * 0.12; builder.beam('flat', x0 + (x1 - x0) * a, y - sa, z0 + (z1 - z0) * a, x0 + (x1 - x0) * b, y - sb, z0 + (z1 - z0) * b, 0.04, col); } }
function post(x, z, h = 1.0, col = [1.2, 1.0, 0.5]) { builder.cyl('shiny', x, z, 0.04, 0.04, 0, h, 6, col); builder.cyl('shiny', x, z, 0.16, 0.14, 0, 0.04, 8, col); builder.cyl('shiny', x, z, 0.06, 0.03, h, h + 0.07, 6, col); }
function fan(x, z, h) { builder.cyl('flat', x, z, 0.02, 0.02, h - 0.4, h, 6, C(0x2a2a2a)); builder.cyl('shiny', x, z, 0.12, 0.1, h - 0.52, h - 0.4, 8, [0.7, 0.6, 0.4]); for (let k = 0; k < 4; k++) rb('flat', x, z, k * Math.PI / 2 + 0.3, 0, 0.42, 0.07, 0.36, h - 0.47, h - 0.45, C(0x5a3a22)); }

// ---- baked lighting: ambient + light pools from fixtures + contact shadows where surfaces meet
function bake(bd, R, lights, amb) {
  const L = lights.map(([x, y, z, c, k = 1, rad = 5]) => { const col = c.isColor ? c : new THREE.Color(c); return { x, y, z, r: col.r * k, g: col.g * k, b: col.b * k, R2: rad * rad }; });
  for (const [name, k] of bd.buckets) {
    if (EMIT.has(name)) continue;
    const p = k.p, n = k.n, c = k.c, nv = p.length / 3;
    for (let i = 0; i < nv; i++) {
      const px = p[i * 3], py = p[i * 3 + 1], pz = p[i * 3 + 2], nx = n[i * 3], ny = n[i * 3 + 1], nz = n[i * 3 + 2];
      let lr = amb[0], lg = amb[1], lb = amb[2];
      for (const l of L) {
        const dx = l.x - px, dy = l.y - py, dz = l.z - pz, d2 = dx * dx + dy * dy + dz * dz + 0.02, d = Math.sqrt(d2);
        const lam = Math.max(0, (dx * nx + dy * ny + dz * nz) / d * 0.7 + 0.3), att = 1 / (1 + d2 / l.R2);
        lr += l.r * att * lam; lg += l.g * att * lam; lb += l.b * att * lam;
      }
      const dw = Math.min(px - R.x0, R.x1 - px, pz - R.z0, R.z1 - pz);
      let ao = 1;
      if (ny > 0.7) ao *= 0.6 + 0.4 * ss(0, 1.2, dw) * (py < 0.05 ? 1 : 0.5 + 0.5 * ss(0, 0.5, dw + 0.3));
      else if (ny < -0.7) ao *= 0.68 + 0.32 * ss(0, 1.0, dw);
      else {
        ao *= 0.58 + 0.42 * ss(0, 0.9, py - R.y0);
        ao *= 0.74 + 0.26 * ss(0, 0.7, R.y1 - py);
        const dc = Math.abs(nx) > 0.5 ? Math.min(pz - R.z0, R.z1 - pz) : Math.min(px - R.x0, R.x1 - px);
        ao *= 0.72 + 0.28 * ss(0, 0.8, dc);
      }
      c[i * 3] *= Math.min(1.8, lr) * ao; c[i * 3 + 1] *= Math.min(1.8, lg) * ao; c[i * 3 + 2] *= Math.min(1.8, lb) * ao;
    }
  }
}

// ---- rooms
let slot = 0;
function def(key, kind, fn) {
  const x = INTERIOR_X + (slot % 6) * 140, z = 400 + Math.floor(slot++ / 6) * 140;
  builder = new Builder(); bakeL = []; R0 = null;
  // the room's colliders are kept with it: the copy here stays for a room entered the old way, and a room placed inside
  // its building gets turned copies there (inpoi.js)
  const add = G.col.addBox; COLS = []; G.col.addBox = function (...a) { const bx = add.apply(this, a); COLS.push(bx); return bx; };
  OPEN = POI_ROOM.has(kind);
  let t; try { t = fn(x, z, new RNG(9000 + slot * 37)); } finally { G.col.addBox = add; OPEN = false; }
  t.cols = COLS; t.open = POI_ROOM.has(kind); COLS = null;
  t.key = key; t.kind = kind; t.builder = builder; t.bakeL = bakeL; t.R = R0 || { x0: t.x0, z0: t.z0, x1: t.x0 + t.w, z1: t.z0 + t.d, y0: 0, y1: t.h };
  T[key] = t;
  return t;
}
const S = (x, z, w, d) => ({ x: x + w / 2, z: z + d - 2.4, yaw: Math.PI });
// the kinds whose rooms are placed inside their buildings (inpoi.js): their exit is a real doorway
export const POI_ROOM = new Set(['diner', 'safehouse', 'hospital', 'police', 'club', 'bar', 'office', 'meridian']); // the story's own rooms (Rosa's flat, the VIP room...) sit upstairs in the same building, entered by their scenes

// Rosa's diner and Dot's Coffee share a floor plan (the story stages scenes at fixed spots in both)
function dinerRoom(x, z, r, cafe) {
  const w = 14, d = 10, h = 3.4;
  room(x, z, w, d, h, cafe ? 'iwood' : 'ichecker', cafe ? 0xc89a70 : 0xffffff, cafe ? 0xb8c4bc : 0xf0e0bc, cafe ? 0x2a2c30 : 0xece6da, 1.2, { wall: 'iplaster', wallS: 3, ceil: cafe ? 'flat' : 'iceil', ceilS: 1.2 });
  if (cafe) { wq('ibrick', 'x', x, x + w, z, 0, h, 1, C(0xc08060, 1.1), 0.01, [0, 0, w / 3, h / 3]); wainscot(x, z, w, d, 0x2a4a48, 0x1c2a28, 1.1); cornice(x, z, w, d, h, 0x1c1e20); }
  else { wainscot(x, z, w, d, 0x9a2420, 0xd8d8dc, 1.05); cornice(x, z, w, d, h, 0xc8322e); builder.box('shiny', x + 0.02, 1.13, z + 0.02, x + w - 0.02, 1.17, z + 0.06, { col: [0.85, 0.85, 0.88] }); }
  // counter and stools (stool 4 is where Vincent sits)
  if (cafe) { box(x + 2, 0, z + 2.2, x + 12, 1.0, z + 3, 0x8a6040, true, 'iwood', 1.1); builder.box('flat', x + 1.94, 1.0, z + 2.14, x + 12.06, 1.06, z + 3.12, { col: C(0x9a9a96) }); }
  else { box(x + 2, 0, z + 2.2, x + 12, 1.0, z + 3, 0xb8322e); for (let u = x + 2.25; u < x + 12; u += 0.5) builder.box('shiny', u, 0.14, z + 3.0, u + 0.04, 0.9, z + 3.02, { col: [0.8, 0.8, 0.84] }); builder.box('shiny', x + 2, 0.9, z + 3.0, x + 12, 0.96, z + 3.03, { col: [0.85, 0.85, 0.88] }); builder.box('flat', x + 1.94, 1.0, z + 2.14, x + 12.06, 1.06, z + 3.14, { col: C(0xece6da) }); builder.box('shiny', x + 1.94, 1.06, z + 3.12, x + 12.06, 1.08, z + 3.15, { col: [0.85, 0.85, 0.88] }); }
  builder.box('flat', x + 2.02, 0, z + 2.25, x + 11.98, 0.12, z + 3.05, { col: C(0x141416), noTop: true });
  for (let i = 0; i < 6; i++) stool(x + 3 + i * 1.6, z + 3.8, 0.75, cafe ? C(0x5a3a22) : C(0xc8322e), [0.8, 0.8, 0.84], cafe);
  // the back bar: cabinets, appliances and the kitchen pass
  wb(cafe ? 'iwood' : 'shiny', 'x', x + 1, x + 13, z, 0, 0.92, 1, 0.75, cafe ? C(0x6a4a30) : [0.62, 0.63, 0.66], true, 0.15);
  wb('flat', 'x', x + 0.98, x + 13.02, z, 0.92, 0.96, 1, 0.8, C(cafe ? 0x9a9a96 : 0xd8d8d4), false, 0.12);
  for (let u = x + 1.6; u < x + 13; u += 0.75) wq('flat', 'x', u, u + 0.012, z, 0.1, 0.88, 1, C(0x2a2a2a), 0.905);
  if (!cafe) {
    for (let i = 0; i < 3; i++) { const bx = x + 1.5 + i * 3.9; wb('flat', 'x', bx, bx + 3.3, z, 1.75, 2.55, 1, 0.04, C(0x14201a, 1.1)); for (let rr2 = 0; rr2 < 4; rr2++) wq('flat', 'x', bx + 0.2, bx + 0.2 + 1.4 + ((rr2 * 7 + i * 3) % 5) * 0.3, z, 1.88 + rr2 * 0.15, 1.94 + rr2 * 0.15, 1, C(rr2 === 3 ? 0xf0c828 : 0xe8e0d0, 1.2), 0.045); }
    wq('flat', 'x', x + 5.6, x + 8.4, z, 1.02, 1.62, 1, C(0x0c0c0e, 1), 0.01); glow(x + 5.7, 1.56, z + 0.02, x + 8.3, 1.6, z + 0.06, [2.4, 1.5, 0.7]); bakeL.push([x + 7, 1.5, z + 0.6, 0xffa050, 0.5, 2.5]);
    wb('shiny', 'x', x + 5.5, x + 8.5, z, 1.62, 1.66, 1, 0.42, [0.7, 0.7, 0.74]); for (let k = 0; k < 6; k++) wq('flat', 'x', x + 5.8 + k * 0.45, x + 6.05 + k * 0.45, z, 1.68, 1.86 - (k % 2) * 0.04, 1, C(0xf4f0e6, 1.2), 0.03);
    for (let i = 0; i < 9; i++) builder.cyl('flat', x + 1.6 + i * 0.42, z + 1.08, 0.07, 0.06, 0.96, 1.07, 8, C(0xf0ece4, 1.2));
    for (const ux of [9.6, 10.3]) { builder.cyl('shiny', x + ux, z + 0.6, 0.16, 0.16, 0.96, 1.44, 10, [0.9, 0.9, 0.95]); builder.cyl('flat', x + ux, z + 0.6, 0.05, 0.05, 1.44, 1.52, 6, C(0x1c1c20)); }
    box(x + 3.8, 0.96, z + 0.35, x + 4.3, 1.4, z + 0.7, 0x5ab88a, false, 'flat', 1.1); box(x + 11.6, 0.96, z + 0.3, x + 12.6, 1.25, z + 0.75, 0xb8bcc2, false, 'shiny');
    // the pie case on the counter, napkins and sauces
    glassCase(x + 10.2, 1.08, z + 2.32, x + 11.3, 1.5, z + 2.86); for (const px of [10.45, 10.75, 11.05]) builder.cyl('flat', x + px, z + 2.59, 0.12, 0.12, 1.14, 1.2, 10, C(r.pick([0xc88a3a, 0xc83a32, 0xe8d8a0]), 1.2));
    for (const nx of [3.4, 6.0, 8.6]) { box(x + nx, 1.08, z + 2.5, x + nx + 0.12, 1.22, z + 2.62, 0xb8bcc2, false, 'shiny'); builder.cyl('flat', x + nx + 0.3, z + 2.56, 0.035, 0.03, 1.08, 1.26, 6, C(0xc83a32, 1.3)); builder.cyl('flat', x + nx + 0.42, z + 2.56, 0.035, 0.03, 1.08, 1.26, 6, C(0xe8c828, 1.3)); }
    box(x + 2.4, 1.06, z + 2.4, x + 2.9, 1.3, z + 2.8, 0x2a2c30, false); glow(x + 2.45, 1.24, z + 2.8, x + 2.85, 1.29, z + 2.82, [0.4, 2.2, 0.8]);
    clock('x', x + 12.3, z, 2.95, 1);
  } else {
    // espresso machine, grinders, the pastry case, chalkboards and shelves on the brick
    box(x + 3.9, 0.96, z + 0.3, x + 5.3, 1.45, z + 0.85, 0xc8ccd0, false, 'shiny'); for (const gx of [4.25, 4.95]) { builder.box('flat', x + gx - 0.06, 1.1, z + 0.85, x + gx + 0.06, 1.18, z + 1.0, { col: C(0x1c1c1e) }); builder.cyl('flat', x + gx, z + 0.95, 0.04, 0.04, 0.96, 1.02, 8, C(0xf0f0f0)); }
    for (const gx of [5.7, 6.1]) { builder.cyl('flat', x + gx, z + 0.5, 0.11, 0.12, 0.96, 1.3, 8, C(0x1c1c1e)); builder.cyl('flat', x + gx, z + 0.5, 0.09, 0.13, 1.3, 1.5, 8, C(0x6a4a2a, 1.1)); }
    glassCase(x + 8.2, 1.06, z + 2.3, x + 10.6, 1.55, z + 2.95); builder.box('flat', x + 8.25, 1.25, z + 2.35, x + 10.55, 1.27, z + 2.9, { col: C(0xd8d8d4) });
    for (let k = 0; k < 10; k++) { const px = x + 8.4 + (k % 5) * 0.45, pz = z + 2.45 + Math.floor(k / 5) * 0.3; builder.cyl('flat', px, pz, 0.09, 0.08, 1.08 + Math.floor(k / 5) * 0.2, 1.14 + Math.floor(k / 5) * 0.2, 8, C(r.pick([0xc8803a, 0xe8c888, 0x7a3a2a, 0xf0e0c0, 0xd85a6a]), 1.2)); }
    for (let i = 0; i < 3; i++) { const bx = x + 2.2 + i * 3.6; wb('flat', 'x', bx - 0.06, bx + 2.66, z, 2.04, 3.06, 1, 0.04, C(0x6a4a30)); wb('flat', 'x', bx, bx + 2.6, z, 2.1, 3.0, 1, 0.05, C(0x1c2420, 1.1)); for (let k = 0; k < 6; k++) wq('flat', 'x', bx + 0.2, bx + 0.25 + 1.0 + ((k * 5 + i) % 4) * 0.35, z, 2.25 + k * 0.12, 2.28 + k * 0.12, 1, C(0xe8e8e0, 1.2), 0.055); }
    for (const sy of [1.45, 1.8]) { wb('iwood', 'x', x + 6.8, x + 12.6, z, sy - 0.03, sy, 1, 0.28, C(0x6a4a30)); goods('x', x + 6.85, x + 12.5, z, 1, sy, 0.26, 'boxes', r, 0.24); }
    for (let k = 0; k < 8; k++) builder.cyl('flat', x + 1.4 + k * 0.28, z + 0.5, 0.05, 0.045, 0.96, 1.06, 8, C(0xf4f0e6, 1.2));
    sign("DOT'S COFFEE", 'z', z + 1.0, z + 4.2, x, 2.2, 1, null);
  }
  // booths: east always; west in the diner (café: small tables)
  const boothSet = cafe ? [11.5] : [0.3, 11.5];
  for (const bx of boothSet) for (let k = 0; k < 2; k++) {
    const bz = z + 5 + k * 2.4, X0 = x + bx, X1 = x + bx + 2.2, seat = cafe ? C(0x2a6a6a) : C(0xc8322e);
    box(X0, 0, bz, X1, 0.5, bz + 0.5, cafe ? 0x5a3a22 : 0x8a1a1a); box(X0, 0, bz + 1.5, X1, 0.5, bz + 2.0, cafe ? 0x5a3a22 : 0x8a1a1a);
    builder.box('flat', X0 + 0.02, 0.44, bz + 0.03, X1 - 0.02, 0.54, bz + 0.47, { col: seat }); builder.box('flat', X0 + 0.02, 0.44, bz + 1.53, X1 - 0.02, 0.54, bz + 1.97, { col: seat });
    builder.box('flat', X0, 0.54, bz - 0.02, X1, 1.18, bz + 0.14, { col: seat }); builder.box('flat', X0, 0.54, bz + 1.86, X1, 1.18, bz + 2.02, { col: seat });
    if (!cafe) { builder.box('shiny', X0, 1.18, bz - 0.03, X1, 1.22, bz + 0.15, { col: [0.85, 0.85, 0.88] }); builder.box('shiny', X0, 1.18, bz + 1.85, X1, 1.22, bz + 2.03, { col: [0.85, 0.85, 0.88] }); }
    builder.box('flat', X0 + 0.3, 0.74, bz + 0.6, X0 + 1.9, 0.78, bz + 1.4, { col: C(cafe ? 0x8a6a48 : 0xe8e0d0, 1.2), bottom: true }); builder.box('shiny', X0 + 0.3, 0.72, bz + 0.6, X0 + 1.9, 0.74, bz + 1.4, { col: [0.8, 0.8, 0.84], noTop: true });
    builder.cyl('flat', X0 + 1.1, bz + 1.0, 0.05, 0.05, 0, 0.72, 6, C(0x2a2a2e)); builder.cyl('flat', X0 + 1.1, bz + 1.0, 0.3, 0.3, 0, 0.02, 10, C(0x2a2a2e));
    const tx = bx < 5 ? X0 + 0.45 : X1 - 0.45; box(tx - 0.07, 0.78, bz + 0.92, tx + 0.07, 0.92, bz + 1.08, 0xb8bcc2, false, 'shiny'); builder.cyl('flat', tx, bz + 0.78, 0.025, 0.02, 0.78, 0.86, 6, C(0xf0f0f0)); builder.cyl('flat', tx, bz + 1.22, 0.025, 0.02, 0.78, 0.86, 6, C(0x2a2a2a));
    if (!cafe) { const jx = bx < 5 ? X0 + 0.05 : X1 - 0.17; box(jx, 0.8, bz + 0.85, jx + 0.12, 1.02, bz + 1.15, 0xb8bcc2, false, 'shiny'); glow(jx + (bx < 5 ? 0.12 : -0.002), 0.9, bz + 0.9, jx + (bx < 5 ? 0.125 : 0.0), 0.98, bz + 1.1, [2.4, 1.2, 0.5]); }
    builder.cyl('flat', X0 + 0.8, bz + 0.85, 0.12, 0.12, 0.78, 0.8, 10, C(0xf0ece4, 1.2)); builder.cyl('flat', X0 + 1.5, bz + 1.15, 0.045, 0.04, 0.78, 0.88, 8, C(0xf0ece4, 1.2));
    pendant(X0 + 1.1, bz + 1.0, h, 1.25, cafe ? C(0x1c1c20) : C(0xc8322e), [2.4, 1.9, 1.2], 0.22, 0.65);
  }
  if (cafe) {
    for (const tz of [5.8, 8.3]) { roundTable(x + 2.1, z + tz, 0.42, 0.75, C(0x8a6a48), C(0x1c1c1e), 'flat'); chair(x + 1.2, z + tz, Math.PI / 2, C(0x3a2a1c)); chair(x + 3.0, z + tz, -Math.PI / 2, C(0x3a2a1c)); builder.cyl('flat', x + 2.0, z + tz - 0.1, 0.05, 0.04, 0.75, 0.85, 8, C(0xf4f0e6)); bulb(x + 2.1, z + tz, h, 1.4); }
    box(x + 1.0, 0, z + 9.55, x + 5.4, 1.05, z + 9.95, 0x6a4a30, false, 'iwood', 1.1); for (let k = 0; k < 3; k++) stool(x + 1.6 + k * 1.4, z + 9.2, 0.75, C(0x3a2a1c), null, true);
    for (const [px, pz, s] of [[13.4, 1.2, 1.1], [0.55, 4.6, 0.9], [13.4, 9.5, 1.0]]) plant(x + px, z + pz, s, C(0x8a5a3a));
    for (let k = 0; k < 5; k++) bulb(x + 3 + k * 2, z + 2.6, h, 0.9 + (k % 2) * 0.25);
    builder.beam('metal', x + 0.5, h - 0.35, z + 5.6, x + w - 0.5, h - 0.35, z + 5.6, 0.45, C(0x8a8e94));
    art('z', z + 1.3, z + 3.6, x + w, 1.4, 2.6, -1, r); art('z', z + 5.2, z + 7.0, x, 1.5, 2.5, 1, r);
  } else {
    for (let k = 0; k < 3; k++) pendant(x + 4 + k * 3, z + 2.6, h, 0.85, C(0xc8322e), [2.4, 1.9, 1.2], 0.2, 0.55);
    fan(x + 7, z + 6.6, h);
    picture('z', z + 1.3, z + 2.3, x + w, 1.5, 2.2, 0x3a6a8a, -1); picture('z', z + 2.7, z + 3.5, x + w, 1.6, 2.1, 0xd8a028, -1); picture('z', z + 1.4, z + 2.6, x, 1.5, 2.3, 0x2a4a3a, 1); picture('z', z + 3.0, z + 3.9, x, 1.55, 2.15, 0xc8463c, 1);
    // jukebox on the east wall, gumball machine and coat stand by the door
    box(x + 13.3, 0, z + 3.35, x + 13.95, 1.45, z + 4.4, 0x6a2a1a, true); glow(x + 13.28, 0.9, z + 3.45, x + 13.3, 1.38, z + 4.3, [2.4, 1.2, 0.4]); glow(x + 13.28, 0.2, z + 3.6, x + 13.3, 0.85, z + 3.66, [0.5, 1.6, 2.6]); glow(x + 13.28, 0.2, z + 4.1, x + 13.3, 0.85, z + 4.16, [0.5, 1.6, 2.6]); bakeL.push([x + 13, 1.0, z + 3.9, 0xff8a40, 0.4, 1.8]);
    builder.cyl('flat', x + 4.7, z + 9.55, 0.14, 0.18, 0, 0.9, 8, C(0xc8322e)); builder.cyl('shiny', x + 4.7, z + 9.55, 0.2, 0.2, 0.9, 1.25, 10, [0.8, 0.85, 0.9]); builder.cyl('flat', x + 4.7, z + 9.55, 0.05, 0.05, 1.25, 1.3, 6, C(0xc8322e));
    builder.cyl('flat', x + 9.4, z + 9.6, 0.02, 0.02, 0, 1.8, 6, C(0x2a1c14)); for (let k = 0; k < 4; k++) builder.beam('flat', x + 9.4, 1.7, z + 9.6, x + 9.4 + Math.cos(k * 1.57) * 0.2, 1.62, z + 9.6 + Math.sin(k * 1.57) * 0.2, 0.025, C(0x2a1c14)); box(x + 9.3, 1.1, z + 9.66, x + 9.55, 1.65, z + 9.8, 0x2a3a5a, false);
    glow(x + 2.2, 2.2, z + 9.9, x + 3.6, 2.24, z + 9.94, [3, 0.5, 0.5]); glow(x + 2.2, 1.85, z + 9.9, x + 2.24, 2.24, z + 9.94, [3, 0.5, 0.5]); glow(x + 3.56, 1.85, z + 9.9, x + 3.6, 2.24, z + 9.94, [3, 0.5, 0.5]);
  }
  for (const wz of [4.7, 7.1]) { win('z', z + wz, z + wz + 2.1, x, 1.2, 2.55, 1, 2, { blinds: cafe ? 0 : 0.18 }); win('z', z + wz, z + wz + 2.1, x + w, 1.2, 2.55, -1, 2, { blinds: cafe ? 0 : 0.18 }); }
  win('x', x + 1.2, x + 5.2, z + d, 1.2, 2.55, -1, 4, { curtains: cafe ? null : 0xc83a32 }); win('x', x + 8.8, x + 12.8, z + d, 1.2, 2.55, -1, 4, { curtains: cafe ? null : 0xc83a32 });
  const t = { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { counter: { x: x + 7, z: z + 4 } },
    npcs: [{ x: x + 7, z: z + 1.5, yaw: 0, kind: 'civ', anim: 'idle', id: 'clerk' }, { x: x + 4.6, z: z + 3.95, yaw: Math.PI, kind: 'worker', anim: 'sit', y: 0.25 }, { x: x + 1.2, z: z + 5.8, yaw: Math.PI / 2, kind: 'civ', anim: 'sit' }, { x: x + 12.6, z: z + 8.2, yaw: -Math.PI / 2, kind: 'poor', anim: 'sit' }],
    lights: [[x + 4, 3, z + 5, cafe ? 0xffc890 : 0xffd9a0, 30], [x + 10, 3, z + 5, cafe ? 0xffc890 : 0xffd9a0, 30], [x + 7, 3.1, z + 2.4, 0xfff0d0, 20]], tint: cafe ? 0xffe0c0 : 0xffe8cc, level: cafe ? 1.0 : 1.1, music: 'diner', amb: cafe ? [0.5, 0.46, 0.42] : [0.56, 0.54, 0.5] };
  if (cafe) t.npcs[3] = { x: x + 12.6, z: z + 8.2, yaw: -Math.PI / 2, kind: 'club', anim: 'sit' };
  return t;
}

function safehouseRoom(x, z, r) {
  const w = 9, d = 7, h = 3;
  room(x, z, w, d, h, 'iwood', 0xb89a78, 0xd8c8a8, 0xd8d4c8, 1.2, { wall: 'ipaper', wallS: 1.6, ceil: 'iplaster', ceilS: 3 });
  wainscot(x, z, w, d, 0x6a5a48, 0x3a2e24, 0.32); cornice(x, z, w, d, h, 0xe8e0d0);
  bed(x + 0.3, z + 0.3, x + 2.4, z + 3.6, 'n', C(0x3a2a1c), C(0xe8e8e0), C(0x2a3a5a));
  box(x + 6.6, 0, z + 0.2, x + 8.7, 2.1, z + 0.85, 0x5a4030, true, 'iwood', 1.1); wq('flat', 'x', x + 7.64, x + 7.66, z + 0.85, 0.1, 2.0, 1, C(0x2a1c10), 0.002); for (const hx of [7.5, 7.8]) wq('shiny', 'x', hx, hx + 0.03, z + 0.85, 1.0, 1.2, 1, [0.7, 0.6, 0.4], 0.01);
  box(x + 3.6, 0, z + 0.3, x + 5.4, 0.75, z + 0.9, 0x3a2e24, true, 'iwood', 1.1); screen('x', x + 3.9, x + 5.1, z + 0.4, 0.82, 1.5, 1, [0.5, 0.8, 1.2], r);
  // radiator under the window (it doesn't work), table and chairs, a worn couch, a kitchenette
  for (let k = 0; k < 10; k++) builder.box('flat', x + 3.4 + k * 0.22, 0.15, z + 0.08, x + 3.55 + k * 0.22, 0.85, z + 0.22, { col: C(0xd8d4c8) });
  sofa(x + 7.2, z + 4.5, Math.PI, 2.6, C(0x4a5a4a)); rug(x + 2.8, z + 2.6, x + 6.2, z + 5.2, C(0x7a2a2a), C(0xc8a870)); box(x + 3.9, 0, z + 3.4, x + 5.1, 0.42, z + 4.1, 0x5a4030, true, 'iwood', 1.1);
  roundTable(x + 1.5, z + 5.3, 0.45, 0.74, C(0x8a6a4a), C(0x2a2a2e)); chair(x + 0.75, z + 5.3, Math.PI / 2); chair(x + 2.25, z + 5.3, -Math.PI / 2);
  kitchen('z', z + 1.4, z + 3.8, x + w, -1, r, C(0xd8d0b8), C(0x5a4a3a), { noUpper: false });
  fridge(x + 8.3, z + 4.0, x + 8.95, z + 4.6, 1.6);
  bulb(x + 4.5, z + 3.0, h, 0.6, [2.6, 1.8, 1.0], 0.6); tableLamp(x + 2.2, 0.0, z + 0.4); box(x + 2.0, 0, z + 0.25, x + 2.55, 0.6, z + 0.75, 0x3a2a1c, true, 'iwood');
  win('x', x + 3.2, x + 5.8, z, 1.25, 2.4, 1, 3, { blinds: 0.35 }); win('z', z + 3.8, z + 5.6, x + w, 1.2, 2.4, -1, 2, { curtains: 0x6a4a3a });
  picture('z', z + 1.4, z + 2.4, x + w, 1.6, 2.1, 0x2a4a6a, -1); picture('x', x + 0.6, x + 1.8, z, 1.6, 2.4, 0xc87a3a, 1, 0x101010); picture('z', z + 4.3, z + 5.0, x, 1.5, 2.1, 0xd8c8a0, 1);
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { bed: { x: x + 3.3, z: z + 2 }, wardrobe: { x: x + 7.6, z: z + 1.7 } }, npcs: [], lights: [[x + 4.5, 2.7, z + 3.5, 0xffd9a0, 26]], tint: 0xffe2c0, level: 0.95, amb: [0.52, 0.48, 0.44] };
}
// Calloway Lofts: brick, steel and factory windows
function loftRoom(x, z, r) {
  const w = 16, d = 10, h = 4.6;
  room(x, z, w, d, h, 'concrete', 0x9a9690, 0xb87a5a, 0x3a3a3c, 3, { wall: 'ibrick', wallS: 3, ceil: 'concrete', ceilS: 4 });
  for (let k = 1; k < 4; k++) builder.box('flat', x + k * 4 - 0.15, h - 0.45, z, x + k * 4 + 0.15, h, z + d, { col: C(0x2a2c30), bottom: true });
  for (const [cx, cz] of [[8.6, 4.0], [12.6, 3.2]]) { box(x + cx - 0.15, 0, z + cz - 0.15, x + cx + 0.15, h, z + cz + 0.15, 0x3a3e44); builder.box('flat', x + cx - 0.25, 0, z + cz - 0.06, x + cx + 0.25, h, z + cz + 0.06, { col: C(0x2a2c30) }); }
  for (const wx of [1.0, 6.0, 11.0]) win('x', x + wx, x + wx + 4.0, z, 1.0, 3.9, 1, 4, { frame: 0x1c1e20, transom: true, sill: 0x4a4a4c });
  bed(x + 0.4, z + 6.2, x + 2.6, z + 9.6, 'w', C(0x1c1c1e), C(0xd8d8d0), C(0x3a3a40)); rug(x + 0.2, z + 5.8, x + 3.4, z + 9.8, C(0x4a3a2a));
  // clothes rail and a steel locker for a wardrobe, couch, TV on a crate, the kitchen island
  builder.beam('flat', x + 14.2, 1.7, z + 0.6, x + 15.6, 1.7, z + 0.6, 0.03, C(0x1c1c1e)); for (const px of [14.2, 15.6]) builder.beam('flat', x + px, 0, z + 0.6, x + px, 1.7, z + 0.6, 0.03, C(0x1c1c1e)); for (let k = 0; k < 6; k++) builder.box('flat', x + 14.3 + k * 0.22, 0.9, z + 0.4, x + 14.48 + k * 0.22, 1.66, z + 0.8, { col: C(r.pick([0x1c1c22, 0x3a2a1c, 0x2a3a5a, 0x8a1a1a, 0xe8e8e0])) });
  rug(x + 4.2, z + 3.2, x + 7.8, z + 6.4, C(0x8a6a4a), C(0x3a2a1c)); sofa(x + 6.0, z + 5.6, Math.PI, 3.0, C(0x6a3a22)); sofa(x + 3.6, z + 4.2, Math.PI / 2, 1.6, C(0x6a3a22)); box(x + 5.2, 0, z + 3.8, x + 6.8, 0.45, z + 4.6, 0x2a2c30, true);
  for (let k = 0; k < 2; k++) box(x + 5.2 + k * 0.82, 0, z + 2.0, x + 5.98 + k * 0.82, 0.5, z + 2.7, 0x8a6a40, false, 'iwood');
  box(x + 5.4, 0.5, z + 2.2, x + 6.6, 1.2, z + 2.3, 0x101012, false); glow(x + 5.45, 0.55, z + 2.305, x + 6.55, 1.15, z + 2.31, [0.6, 0.9, 1.5]);
  kitchen('z', z + 4.0, z + 9.6, x + w, -1, r, C(0x2a2c30), C(0x9a9a96));
  box(x + 12.0, 0, z + 5.2, x + 13.4, 0.92, z + 8.0, 0x2a2c30, true); builder.box('flat', x + 11.9, 0.92, z + 5.1, x + 13.5, 0.97, z + 8.1, { col: C(0x9a9a96) }); for (let k = 0; k < 3; k++) stool(x + 11.5, z + 5.7 + k * 0.9, 0.75, C(0x1c1c1e), [0.6, 0.6, 0.62]);
  fridge(x + 15.3, z + 2.8, x + 15.95, z + 3.7, 1.9);
  for (let k = 0; k < 4; k++) pendant(x + 3.5 + k * 3, z + 5.0, h, 1.4, C(0x1c1c1e), [2.4, 1.8, 1.1], 0.26, 0.7);
  pendant(x + 12.7, z + 6.6, h, 1.6, C(0x8a8e94), [2.4, 2.0, 1.4], 0.2, 0.6); lamp(x + 3.6, z + 9.4, 1.7);
  shelfUnit('z', z + 1.0, z + 3.0, x, 1, 2.2, 4, 'books', r, C(0x2a2c30));
  box(x + 9.6, 0, z + 0.9, x + 11.8, 0.65, z + 1.7, 0x1c1e20, false); for (const [ox, oz] of [[0.3, 0], [1.9, 0]]) builder.cyl('flat', x + 9.6 + ox, z + 1.3 + oz, 0.3, 0.3, 0, 0.6, 10, C(0x101012)); // a motorbike under a sheet... near enough
  art('x', x + 11, x + 13.5, z + d, 1.6, 2.9, -1, r);
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { bed: { x: x + 3.1, z: z + 7.9 }, wardrobe: { x: x + 14.9, z: z + 1.5 } }, npcs: [], lights: [[x + 6, 3.8, z + 4, 0xffe0b0, 30], [x + 12, 3.6, z + 6.5, 0xfff0d8, 22]], tint: 0xffe8d0, level: 1.0, amb: [0.5, 0.48, 0.46] };
}
// Seabreeze Towers: a white condo with a wall of glass on the ocean
function condoRoom(x, z, r) {
  const w = 14, d = 9, h = 3;
  room(x, z, w, d, h, 'iwood', 0xe8d8c0, 0xf2f0ea, 0xf4f2ee, 1.5, { wall: 'iplaster', wallS: 3, ceil: 'iplaster', ceilS: 3 });
  wq('winsea', 'z', z + 0.3, z + d - 0.3, x, 0.05, h - 0.1, 1, [1, 1, 1], 0.015, [0.1, 0.18, 0.1 + (d - 0.6) / 32, 0.18 + 3 * 0.14]);
  for (let k = 0; k <= 4; k++) { const u = z + 0.3 + (d - 0.6) * k / 4; wb('flat', 'z', u - 0.04, u + 0.04, x, 0.05, h - 0.1, 1, 0.08, C(0xd8d8d8)); }
  wb('flat', 'z', z + 0.3, z + d - 0.3, x, 0.95, 1.0, 1, 0.06, C(0xd8d8d8));
  bakeL.push([x + 1.5, 1.8, z + 4.5, 0xdce8ff, 0.6, 6]);
  sofa(x + 3.6, z + 3.2, Math.PI / 2, 3.0, C(0xe8e0d0)); sofa(x + 5.2, z + 1.4, 0, 2.4, C(0xe8e0d0)); rug(x + 4.0, z + 2.0, x + 7.6, z + 5.4, C(0xb8c8c8));
  box(x + 4.6, 0, z + 2.8, x + 6.2, 0.38, z + 3.8, 0xe8e8e4, true); for (let k = 0; k < 3; k++) builder.box('flat', x + 4.8 + k * 0.4, 0.38, z + 3.0, x + 5.1 + k * 0.4, 0.4 + k * 0.03, z + 3.4, { col: C(r.pick([0x2a6a8a, 0xd8a028, 0xc83a32])) });
  box(x + 8.6, 0, z + 1.6, x + 8.95, 0.5, z + 4.8, 0x8a6a48, true, 'iwood'); box(x + 8.75, 0.9, z + 2.2, x + 8.82, 1.9, z + 4.2, 0x101012, false); glow(x + 8.74, 0.95, z + 2.25, x + 8.745, 1.85, z + 4.15, [0.6, 1.2, 1.8]);
  kitchen('x', x + 9.6, x + 13.8, z, 1, r, C(0xf0f0ec), C(0xd8d8d4), { splash: 0x9ac8d8 });
  box(x + 10.0, 0, z + 2.0, x + 13.0, 0.92, z + 2.8, 0xf0f0ec, true); builder.box('flat', x + 9.9, 0.92, z + 1.9, x + 13.1, 0.96, z + 2.9, { col: C(0xd8d8d4) }); for (let k = 0; k < 3; k++) stool(x + 10.5 + k * 1.0, z + 3.3, 0.75, C(0xe8e0d0), [0.8, 0.8, 0.84]);
  // sleeping corner behind a slatted screen
  for (let k = 0; k < 14; k++) builder.box('iwood', x + 8.5 + k * 0.12, 0, z + 5.6, x + 8.56 + k * 0.12, 2.6, z + 5.66, { col: C(0xc8a878, 1.1) }); G.col.addBox(x + 8.5, z + 5.55, x + 10.2, z + 5.7, 0, 2.6);
  bed(x + 10.8, z + 5.9, x + 13.8, z + 8.6, 'e', C(0xe8e0d0), C(0xf4f4f0), C(0x6a9ab0)); box(x + 13.3, 0, z + 5.95, x + 13.85, 0.5, z + 6.4, 0xc8a878, false, 'iwood');
  box(x + 9.0, 0, z + 8.4, x + 10.6, 2.2, z + 8.95, 0xe8e4dc, true); wq('flat', 'x', x + 9.79, x + 9.81, z + 8.4, 0.1, 2.1, -1, C(0x8a8a8a), 0.002);
  for (const [px, pz] of [[0.7, 0.7], [0.7, 8.3], [7.6, 0.6]]) plant(x + px, z + pz, 1.2, C(0xf0f0ec));
  for (let k = 0; k < 3; k++) panel(x + 3.5 + k * 3.5, z + 4.5, h - 0.01, 0.5, 0.5, [2.2, 2.1, 1.9], 0.8); lamp(x + 2.1, z + 5.2, 1.7, C(0xf4f0e6));
  art('x', x + 2.0, x + 4.6, z, 1.2, 2.4, 1, r); art('z', z + 1.2, z + 3.2, x + w, 1.3, 2.3, -1, r);
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { bed: { x: x + 12.3, z: z + 5.3 }, wardrobe: { x: x + 9.8, z: z + 7.8 } }, npcs: [], lights: [[x + 5, 2.7, z + 4, 0xfff4e4, 30], [x + 11.5, 2.7, z + 3, 0xfff8f0, 24]], tint: 0xfff8f0, level: 1.25, amb: [0.62, 0.62, 0.62], sea: true };
}
// Ridgeline Villa: marble, a fireplace and the whole city in the window
function villaRoom(x, z, r) {
  const w = 18, d = 12, h = 3.8;
  room(x, z, w, d, h, 'imarble', 0xf0ece4, 0xe8dcc8, 0xf4f0e8, 2, { wall: 'iplaster', wallS: 3, ceil: 'iplaster', ceilS: 3 });
  wainscot(x, z, w, d, 0xd8c8a8, 0x8a6a40, 0.18); cornice(x, z, w, d, h, 0xf4f0e6);
  for (const wx of [1.5, 6.5, 11.5]) win('x', x + wx, x + wx + 4.0, z, 0.3, 3.2, 1, 4, { frame: 0x2a2622, curtains: 0xe8d8b0 });
  win('z', z + 2.0, z + 6.0, x + w, 0.3, 3.2, -1, 3, { frame: 0x2a2622 });
  // fireplace on the west wall
  wb('concrete', 'z', z + 3.6, z + 6.4, x, 0, 1.3, 1, 0.55, C(0xe0d8c8), true); wb('concrete', 'z', z + 3.4, z + 6.6, x, 1.3, 1.42, 1, 0.65, C(0xf0e8d8)); wb('concrete', 'z', z + 4.0, z + 6.0, x, 1.42, h, 1, 0.4, C(0xe0d8c8));
  wb('flat', 'z', z + 4.3, z + 5.7, x, 0.12, 0.95, 1, 0.42, C(0x101010), false, 0.14); glow(x + 0.3, 0.14, z + 4.5, x + 0.5, 0.4, z + 5.5, [3, 1.2, 0.3]); bakeL.push([x + 1.0, 0.5, z + 5.0, 0xff7a30, 0.9, 3.5]);
  art('z', z + 4.3, z + 5.7, x + 0.4, 1.9, 2.9, 1, r);
  sofa(x + 4.0, z + 5.0, Math.PI / 2, 3.2, C(0xe8e0d0)); sofa(x + 6.6, z + 2.6, 0, 2.8, C(0xe8e0d0)); sofa(x + 6.6, z + 7.4, Math.PI, 2.8, C(0xe8e0d0));
  rug(x + 4.6, z + 3.2, x + 8.8, z + 6.8, C(0x8a6a4a), C(0xd8c8a8)); box(x + 5.8, 0, z + 4.4, x + 7.4, 0.42, z + 5.6, 0x2a2018, true, 'iwood');
  // grand piano, bar cart, dining table, the bedroom end
  rb('flat', x + 13.2, z + 2.4, 0.5, 0, 0, 0.75, 1.0, 0.65, 1.0, C(0x08080a)); rb('flat', x + 13.2, z + 2.4, 0.5, 0, 0.9, 0.55, 0.3, 0.65, 0.98, C(0x08080a)); for (const [lx, lz] of [[-0.6, -0.8], [0.6, -0.8], [0, 0.9]]) rb('flat', x + 13.2, z + 2.4, 0.5, lx, lz, 0.05, 0.05, 0, 0.65, C(0x08080a)); G.col.addBox(x + 12.2, z + 1.2, x + 14.2, z + 3.6, 0, 1.0);
  table(x + 9.8, z + 8.6, x + 13.6, z + 9.8, 0.76, C(0x3a2418), C(0x2a1c14), 'iwood'); for (let k = 0; k < 4; k++) { chair(x + 10.3 + k * 0.95, z + 8.1, 0, C(0xe8dcc0)); chair(x + 10.3 + k * 0.95, z + 10.3, Math.PI, C(0xe8dcc0)); }
  for (let k = 0; k < 6; k++) builder.cyl('flat', x + 10.4 + k * 0.6, z + 9.2, 0.04, 0.03, 0.76, 0.98, 8, C(0xe8f0f0, 1.2));
  bed(x + 14.6, z + 6.2, x + 17.8, z + 9.4, 'e', C(0x3a2418), C(0xf4f2ea), C(0xc8b088)); box(x + 17.2, 0, z + 9.5, x + 17.9, 0.55, z + 10.1, 0x3a2418, false, 'iwood'); tableLamp(x + 17.55, 0.55, z + 9.8);
  box(x + 15.6, 0, z + 11.3, x + 17.8, 2.3, z + 11.95, 0x3a2418, true, 'iwood', 1.1);
  box(x + 1.0, 0, z + 9.6, x + 1.6, 0.82, z + 10.6, 0xb8a060, false, 'shiny'); for (let k = 0; k < 4; k++) builder.cyl('flat', x + 1.15 + (k % 2) * 0.3, z + 9.8 + Math.floor(k / 2) * 0.5, 0.04, 0.03, 0.82, 1.1, 8, C(r.pick([0x6a3a10, 0x1a4a22, 0xc8d0d0])));
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; builder.beam('flat', x + 6.6 + Math.cos(a) * 0.6, h - 0.8, z + 5 + Math.sin(a) * 0.6, x + 6.6, h - 0.05, z + 5, 0.015, C(0xc8a040)); builder.cyl('neon', x + 6.6 + Math.cos(a) * 0.6, z + 5 + Math.sin(a) * 0.6, 0.05, 0.04, h - 0.86, h - 0.7, 6, [1.4, 1.1, 0.6]); }
  builder.cyl('shiny', x + 6.6, z + 5, 0.62, 0.62, h - 0.84, h - 0.8, 16, [1.1, 0.9, 0.45]); bakeL.push([x + 6.6, h - 1.0, z + 5, 0xffd8a0, 0.9, 5]);
  for (const [px, pz] of [[0.8, 0.8], [17.2, 0.8], [9.2, 11.3]]) plant(x + px, z + pz, 1.4, C(0xd8c8a8));
  lamp(x + 2.6, z + 2.6, 1.7); lamp(x + 2.6, z + 7.6, 1.7); art('x', x + 9.6, x + 12.8, z + d, 1.3, 2.9, -1, r);
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { bed: { x: x + 16.2, z: z + 5.6 }, wardrobe: { x: x + 16.7, z: z + 10.8 } }, npcs: [], lights: [[x + 6.6, 3.2, z + 5, 0xffe2b8, 34], [x + 13, 3.2, z + 7.5, 0xfff0d8, 28], [x + 1.2, 1.0, z + 5, 0xff8a40, 10]], tint: 0xfff0dc, level: 1.15, amb: [0.58, 0.55, 0.5] };
}

function hospitalRoom(x, z, r, worn, signName) {
  const w = 14, d = 10, h = 3.6, wall = worn ? 0xd8d4b0 : 0xe4ece8;
  room(x, z, w, d, h, 'itile', worn ? 0xb8b4a0 : 0xd0dcd8, wall, 0xf0f0f0, 1.6, { wall: 'iplaster', wallS: 3, ceil: 'iceil', ceilS: 1.2 });
  wainscot(x, z, w, d, worn ? 0x7a9a8a : 0x8ac0c0, 0xe8e8e8, 1.0);
  builder.box('flat', x + 0.02, 0.92, z + 0.02, x + w - 0.02, 0.98, z + 0.08, { col: C(0xe8e8e8) });
  // reception: white counter with a blue band, glass screen, files and monitors behind
  counter(x + 4.5, z + 2.6, x + 9.5, z + 3.3, 0xe8e8e8, 0x2a6a8a); builder.box('flat', x + 4.5, 0.5, z + 3.3, x + 9.5, 0.62, z + 3.32, { col: C(0x2a6a9a) });
  for (let k = 0; k < 4; k++) builder.box('shiny', x + 4.6 + k * 1.25, 1.12, z + 2.66, x + 5.75 + k * 1.25, 1.7, z + 2.68, { col: [0.55, 0.62, 0.66] });
  monitor(x + 6.2, 1.12, z + 2.75, Math.PI); monitor(x + 8.0, 1.12, z + 2.75, Math.PI);
  shelfUnit('x', x + 4.0, x + 10.0, z, 1, 2.0, 4, (k) => k % 2 ? 'boxes' : 'books', r, C(0xd8d8d4), 0.36);
  sign(signName || (worn ? 'MERCY CLINIC' : 'VALENCIA GENERAL'), 'x', x + 5.4, x + 8.6, z, 2.45, 1, null);
  glow(x + 6.3 + 3.5, 2.6, z + 0.03, x + 7.7 + 3.5, 3.0, z + 0.07, [3, 0.4, 0.4]); glow(x + 6.8 + 3.5, 2.2, z + 0.03, x + 7.2 + 3.5, 3.4, z + 0.07, [3, 0.4, 0.4]);
  // waiting area: two rows of linked chairs, a TV, a vending machine and a water fountain
  for (const [cx, yaw] of [[0.8, Math.PI / 2], [3.2, -Math.PI / 2]]) { for (let k = 0; k < 5; k++) chair(x + cx, z + 5.2 + k * 0.8, yaw, worn ? C(0xc86a2a) : C(0x2a6a9a), C(0x8a8e94)); builder.beam('flat', x + cx, 0.3, z + 5.0, x + cx, 0.3, z + 8.6, 0.05, C(0x8a8e94)); }
  G.col.addBox(x + 0.5, z + 5.0, x + 1.1, z + 8.6, 0, 0.5, { noCam: true }); G.col.addBox(x + 2.9, z + 5.0, x + 3.5, z + 8.6, 0, 0.5, { noCam: true });
  box(x + 1.7, 0, z + 6.5, x + 2.3, 0.45, z + 7.3, 0x8a6a4a, false, 'iwood'); for (let k = 0; k < 3; k++) builder.box('flat', x + 1.75, 0.45, z + 6.6 + k * 0.2, x + 2.2, 0.47, z + 6.78 + k * 0.2, { col: C(r.pick([0xc83a32, 0x2a6a8a, 0xe8c828])) });
  screen('z', z + 5.6, z + 7.2, x, 2.1, 3.0, 1, [0.6, 1.0, 1.5], r);
  box(x + 12.5, 0, z + 0.2, x + 13.6, 1.85, z + 1.0, 0x2a3a5a, true); glow(x + 12.6, 0.6, z + 1.0, x + 13.5, 1.75, z + 1.02, [1.6, 2.2, 2.6]); bakeL.push([x + 13, 1.2, z + 1.6, 0x9ad0ff, 0.5, 2.4]);
  box(x + 11.6, 0, z + 0.2, x + 12.1, 0.9, z + 0.6, 0xc8ccd0, false, 'shiny');
  // triage bays with curtains on ceiling tracks
  for (const bx of [10.6, 12.4]) {
    box(x + bx, 0.45, z + 5, x + bx + 1.0, 0.65, z + 7.2, 0xf0f0f0, false); builder.box('shiny', x + bx + 0.05, 0.1, z + 5.1, x + bx + 0.95, 0.45, z + 7.1, { col: [0.6, 0.62, 0.66] }); G.col.addBox(x + bx, z + 5, x + bx + 1.0, z + 7.2, 0, 0.7, { noCam: true });
    box(x + bx + 0.05, 0.65, z + 5.05, x + bx + 0.95, 0.78, z + 5.5, 0xe8f0f4, false);
    builder.cyl('shiny', x + bx + 1.25, z + 5.2, 0.02, 0.02, 0, 1.9, 6, [0.9, 0.9, 0.95]); box(x + bx + 1.15, 1.6, z + 5.14, x + bx + 1.35, 1.9, z + 5.26, 0xe8f4f8, false);
    rb('flat', x + bx - 0.25, z + 5.2, 0, 0, 0, 0.18, 0.12, 1.3, 1.62, C(0x1c1c20)); rb('neon', x + bx - 0.25, z + 5.2, 0, 0, 0.122, 0.15, 0.002, 1.33, 1.59, [0.3, 1.2, 0.5]);
    for (let k = 0; k < 6; k++) builder.box('flat2', x + bx - 0.42 + (k % 2) * 0.02, 0.35, z + 4.8 + k * 0.45, x + bx - 0.4 + (k % 2) * 0.02, h - 0.3, z + 5.25 + k * 0.45, { col: C(worn ? 0xa8c0b0 : 0x9ac8d8), noTop: true });
    builder.box('shiny', x + bx - 0.45, h - 0.32, z + 4.8, x + bx - 0.38, h - 0.28, z + 7.6, { col: [0.8, 0.8, 0.84] });
  }
  for (let i = 0; i < 3; i++) panel(x + 3 + i * 4, z + 6, h - 0.02, 1.2, 0.6, [2.4, 2.5, 2.5], 0.9);
  for (let i = 0; i < 2; i++) panel(x + 5 + i * 4, z + 1.6, h - 0.02, 1.2, 0.6, [2.4, 2.5, 2.5], 0.7);
  win('x', x + 10.5, x + 13.6, z + d, 1.15, 2.5, -1, 3, { blinds: 0.4 }); win('z', z + 5.2, z + 7.2, x + w, 1.15, 2.5, -1, 2, { blinds: 0.3 }); win('x', x + 0.8, x + 3.6, z + d, 1.15, 2.5, -1, 3, { blinds: 0.4 });
  plant(x + 4.2, z + 9.4, 1.0, C(0xe8e8e4)); picture('z', z + 1.2, z + 2.2, x, 1.4, 2.2, 0x6ab8c8, 1); picture('x', x + 1.0, x + 2.0, z, 1.5, 2.2, 0xf0c060, 1);
  // a wheelchair by the door
  { const wx = x + 9.4, wz = z + 8.6; for (const s of [-1, 1]) builder.cyl('flat', wx + s * 0.3, wz, 0.3, 0.3, 0.0, 0.04, 12, C(0x2a2a2e)); builder.box('flat', wx - 0.25, 0.45, wz - 0.22, wx + 0.25, 0.5, wz + 0.22, { col: C(0x1c3a5a) }); builder.box('flat', wx - 0.25, 0.5, wz - 0.24, wx + 0.25, 0.95, wz - 0.2, { col: C(0x1c3a5a) }); }
  if (worn) { picture('z', z + 3.0, z + 3.8, x + w, 1.2, 2.0, 0xe8e0c0, -1); builder.flat('paint', x + 5.5, z + 6.5, x + 6.4, z + 7.1, 0.004, 1, C(0x8a8670)); }
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { counter: { x: x + 7, z: z + 4.2 } }, npcs: [{ x: x + 7, z: z + 1.8, yaw: 0, kind: 'medic', anim: 'idle', id: 'clerk' }, { x: x + 0.8, z: z + 5.4, yaw: Math.PI / 2, kind: 'poor', anim: 'sit' }, { x: x + 3.2, z: z + 7.6, yaw: -Math.PI / 2, kind: 'civ', anim: 'sit' }], lights: [[x + 7, 3.3, z + 6, worn ? 0xf0f8e0 : 0xf0ffff, 40]], tint: worn ? 0xf4f4e0 : 0xf0fff8, level: worn ? 1.1 : 1.3, noWeapons: true, amb: worn ? [0.52, 0.54, 0.5] : [0.6, 0.64, 0.64] };
}

function policeRoom(x, z, r, hq, signName) {
  const w = 14, d = 10, h = 3.6;
  room(x, z, w, d, h, 'itile', hq ? 0xb8a890 : 0x9aa0a8, hq ? 0xe0dcd0 : 0xc8ccd4, 0xd0d0d0, 1.6, { wall: 'iplaster', wallS: 3, ceil: 'iceil', ceilS: 1.2 });
  wainscot(x, z, w, d, hq ? 0x5a3a22 : 0x1c2a4a, hq ? 0x2a1c10 : 0x0c1420, 1.25, hq ? 'iwood' : 'flat');
  // front desk behind bullet-resistant glass
  counter(x + 4, z + 3, x + 10, z + 3.8, hq ? 0x5a3a22 : 0x1c2a4a, 0x2a2a2e, hq ? 'iwood' : 'flat');
  for (let k = 0; k < 4; k++) { builder.box('shiny', x + 4.05 + k * 1.5, 1.12, z + 3.05, x + 5.5 + k * 1.5, 2.3, z + 3.08, { col: [0.5, 0.58, 0.62] }); builder.box('flat', x + 4.0 + k * 1.5, 1.12, z + 3.0, x + 4.06 + k * 1.5, 2.36, z + 3.12, { col: C(0x2a2a2e) }); }
  builder.box('flat', x + 4.0, 2.3, z + 3.0, x + 10.0, 2.4, z + 3.14, { col: C(0x2a2a2e) });
  sign(signName || (hq ? 'PVPD HEADQUARTERS' : 'PVPD 9TH PRECINCT'), 'x', x + 4.6, x + 9.4, z, 2.3, 1, 0x14284a);
  glow(x + 6.5, 3.05, z + 0.03, x + 7.5, 3.25, z + 0.07, [0.4, 0.9, 3]);
  for (const dx of [1, 3.2]) { desk(x + dx, z + 0.6, x + dx + 1.6, z + 1.5, 0, r, C(0x5a4a3a), C(0x1c1c22)); }
  filing(x + 0.45, z + 2.6, Math.PI / 2); filing(x + 10.8, z + 3.4, -Math.PI / 2);
  // the wanted board, flags, a holding cell in the north-east corner
  wb('flat', 'z', z + 4.6, z + 7.4, x, 1.0, 2.3, 1, 0.03, C(0x8a6a48)); for (let k = 0; k < 8; k++) { const pz = z + 4.75 + (k % 4) * 0.66, py = 1.1 + Math.floor(k / 4) * 0.6; wq('flat', 'z', pz, pz + 0.42, x, py, py + 0.52, 1, C(0xf0ece0, 1.2), 0.036); wq('flat', 'z', pz + 0.1, pz + 0.32, x, py + 0.22, py + 0.44, 1, C(r.pick([0x8a6a5a, 0x6a5a4a, 0x9a7a6a]), 1.1), 0.04); }
  for (const [fx, fc] of [[11.2, 0x1a3a8a], [12.0, 0xd8d0c0]]) { builder.cyl('shiny', x + fx, z + 9.4, 0.03, 0.03, 0, 2.6, 6, [1.0, 0.85, 0.4]); builder.box('flat2', x + fx, 1.7, z + 9.4, x + fx + 0.02, 2.5, z + 9.9, { col: C(fc) }); }
  for (let k = 0; k < 9; k++) builder.beam('flat', x + 10.6 + k * 0.38, 0, z + 2.6, x + 10.6 + k * 0.38, h, z + 2.6 + 0.001, 0.05, C(0x6a6e74));
  builder.box('flat', x + 10.4, 0, z + 2.56, x + 14, 0.1, z + 2.64, { col: C(0x6a6e74) }); builder.box('flat', x + 10.4, 1.9, z + 2.56, x + 14, 1.96, z + 2.64, { col: C(0x6a6e74) }); builder.box('flat', x + 10.36, 0, z, x + 10.44, h, z + 2.64, { col: C(0x8a8e94) });
  G.col.addBox(x + 10.4, z + 2.5, x + 14, z + 2.7, 0, h); G.col.addBox(x + 10.3, z, x + 10.5, z + 2.6, 0, h);
  box(x + 11.2, 0, z + 0.2, x + 13.8, 0.45, z + 0.7, 0x6a6e74, false); builder.box('flat', x + 13.2, 0, z + 1.6, x + 13.8, 0.45, z + 2.2, { col: C(0xc8ccd0) });
  // waiting bench, water cooler, a plant, posters
  box(x + 0.4, 0, z + 6, x + 1.0, 0.45, z + 9, 0x4a5a6a); builder.box('flat', x + 0.3, 0.45, z + 6, x + 0.45, 0.95, z + 9, { col: C(0x4a5a6a) }); cooler(x + 13.4, z + 9.2); plant(x + 13.3, z + 4.3, 1.1, C(0x6a6e74));
  picture('x', x + 1.6, x + 2.6, z + d, 1.3, 2.1, 0xf0c040, -1); picture('x', x + 9.2, x + 10.1, z + d, 1.3, 2.1, 0x3a6ab8, -1);
  if (hq) { for (let k = 0; k < 5; k++) picture('z', z + 0.8 + k * 0.5, z + 1.2 + k * 0.5, x + w, 1.6, 2.0, 0x8a8070, -1, 0xb89040); box(x + 11.0, 0, z + 9.3, x + 13.0, 1.8, z + 9.9, 0x3a2418, true, 'iwood'); glow(x + 11.1, 1.7, z + 9.28, x + 12.9, 1.74, z + 9.3, [2.2, 1.9, 1.3]); }
  for (let i = 0; i < 3; i++) panel(x + 3 + i * 4, z + 6, h - 0.02, 1.2, 0.6, [2.0, 2.1, 2.3], 0.9);
  panel(x + 7, z + 1.8, h - 0.02, 1.2, 0.6, [2.0, 2.1, 2.3], 0.7);
  win('x', x + 2.4, x + 4.8, z + d, 1.2, 2.5, -1, 2, { blinds: 0.5 }); win('x', x + 9.2 - 0.0, x + 9.2 + 0.0, z + d, 1.2, 1.2, -1, 1);
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { counter: { x: x + 7, z: z + 4.7 } }, npcs: [{ x: x + 7, z: z + 2.2, yaw: 0, kind: 'cop', anim: 'idle', id: 'clerk', role: 'cop', faction: 'police', weapon: 'pistol' }, { x: x + 12.3, z: z + 0.5, yaw: 0, kind: 'poor', anim: 'sit', y: 0.0 }, { x: x + 1.8, z: z + 1.95, yaw: Math.PI, kind: 'cop', anim: 'sit', role: 'cop', faction: 'police', weapon: 'pistol' }], lights: [[x + 7, 3.3, z + 6, hq ? 0xfff0dc : 0xe0ecff, 38]], tint: hq ? 0xfff0e0 : 0xe8f0ff, level: 1.15, noWeapons: true, amb: [0.56, 0.58, 0.62] };
}

function clubRoom(x, z, r, lotus) {
  const w = 22, d = 18, h = 6, A = lotus ? [0.4, 2.6, 3] : [3, 0.4, 2.2], B = lotus ? [3, 0.4, 2.2] : [0.4, 2.2, 3], Gd = [3, 2.2, 0.6];
  room(x, z, w, d, h, 'itile', 0x2a2a30, lotus ? 0x101820 : 0x16121c, 0x0c0c10, 1.2, { wall: 'concrete', wallS: 3 });
  const tc = lotus ? [[0.4, 2.8, 3], [0.3, 1.6, 2.2], [3, 0.5, 2.4], [0.6, 3, 1.6], [0.4, 2.2, 3]] : [[3, 0.4, 2.2], [0.4, 2.2, 3], [3, 2.4, 0.4], [0.6, 3, 1.0], [2.2, 0.5, 3]];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const c = tc[(i * 3 + j * 2) % 5]; builder.flat('neon', x + 6 + i * 2 + 0.06, z + 6 + j * 2 + 0.06, x + 8 + i * 2 - 0.06, z + 8 + j * 2 - 0.06, 0.02, 1, [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5]); }
  builder.box('shiny', x + 5.9, 0, z + 5.9, x + 16.1, 0.02, z + 14.1, { col: [0.3, 0.3, 0.32], noTop: true });
  // acoustic panels and LED strips on the walls
  for (let k = 0; k < 10; k++) { const zz = z + 1 + k * 1.6; if (zz > z + d - 1) break; wb('flat', 'z', zz, zz + 1.4, x, 1.6, 4.6, 1, 0.08, C(lotus ? 0x18242c : 0x241a2c)); }
  for (let k = 0; k < 6; k++) glow(x + 0.02, 0.4, z + 2 + k * 2.6, x + 0.06, 5.4, z + 2.08 + k * 2.6, k % 2 ? A : B);
  // the bar along the west wall, backlit bottles, stools
  counter(x + 1, z + 2, x + 1.9, z + 12, lotus ? 0x0c1c24 : 0x2a1830, 0x101014); glow(x + 1.92, 0.1, z + 2.05, x + 1.94, 0.16, z + 11.95, A); glow(x + 1.92, 0.95, z + 2.05, x + 1.94, 1.0, z + 11.95, A);
  glow(x + 0.05, 1.4, z + 2, x + 0.1, 2.6, z + 12, lotus ? [0.6, 2.2, 2.6] : [2.6, 0.5, 2.2]);
  for (let k = 0; k < 3; k++) { wb('flat', 'z', z + 2.2, z + 11.8, x, 1.45 + k * 0.42, 1.48 + k * 0.42, 1, 0.3, C(0x1c1c20), false, 0.1); goods('z', z + 2.3, z + 11.7, x + 0.1, 1, 1.48 + k * 0.42, 0.3, 'bottles', r); }
  for (let k = 0; k < 6; k++) stool(x + 2.6, z + 3 + k * 1.6, 0.78, C(0x1c1c22), [0.7, 0.7, 0.75]);
  bakeL.push([x + 1.4, 2.4, z + 7, new THREE.Color(A[0] / 3, A[1] / 3, A[2] / 3), 0.6, 4]);
  // DJ booth with an LED wall, speaker stacks
  box(x + 8, 0, z + 0.4, x + 14, 1.1, z + 2.2, 0x101014); glow(x + 8.1, 1.12, z + 0.5, x + 13.9, 1.2, z + 2.1, [0.5, 2.4, 3]); glow(x + 8, 0.2, z + 2.2, x + 14, 0.26, z + 2.24, A);
  for (const dx of [9.6, 12.4]) { builder.cyl('flat', x + dx, z + 1.2, 0.32, 0.32, 1.2, 1.24, 14, C(0x1c1c20)); builder.cyl('neon', x + dx, z + 1.2, 0.05, 0.05, 1.24, 1.26, 8, [1.5, 1.5, 1.5]); }
  for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) { const c = [A, B, Gd][(i + j * 2 + (i * j) % 3) % 3]; const k = 0.25 + 0.75 * ((i * 7 + j * 13) % 5) / 4; glow(x + 5.5 + i * 0.92, 1.6 + j * 0.78, z + 0.03, x + 6.36 + i * 0.92, 2.3 + j * 0.78, z + 0.05, [c[0] * k, c[1] * k, c[2] * k]); }
  for (const sx of [6.2, 14.6]) { box(x + sx, 0, z + 0.3, x + sx + 1.2, 2.6, z + 1.4, 0x0c0c10); for (const sy of [0.6, 1.5, 2.2]) builder.cyl('flat', x + sx + 0.6, z + 1.41, 0.3, 0.3, sy - 0.02, sy + 0.02, 12, C(0x202024)); }
  // lighting truss over the floor with moving heads and a mirror ball
  for (const tz of [5.5, 14.5]) builder.beam('shiny', x + 5, h - 0.6, z + tz, x + 17, h - 0.6, z + tz, 0.25, [0.5, 0.5, 0.52]);
  for (const tx of [5, 17]) builder.beam('shiny', x + tx, h - 0.6, z + 5.5, x + tx, h - 0.6, z + 14.5, 0.25, [0.5, 0.5, 0.52]);
  for (let k = 0; k < 6; k++) for (const tz of [5.5, 14.5]) { const hx = x + 6 + k * 2; builder.box('flat', hx - 0.15, h - 1.0, z + tz - 0.15, hx + 0.15, h - 0.72, z + tz + 0.15, { col: C(0x18181a) }); builder.cyl('neon', hx, z + tz, 0.09, 0.09, h - 1.04, h - 1.0, 8, k % 2 ? A : B); }
  builder.cyl('shiny', x + 11, z + 10, 0.02, 0.02, h - 1.2, h, 4, [0.6, 0.6, 0.6]); builder.cyl('shiny', x + 11, z + 10, 0.2, 0.42, h - 1.8, h - 1.4, 10, [1.6, 1.6, 1.7]); builder.cyl('shiny', x + 11, z + 10, 0.42, 0.2, h - 1.4, h - 1.2, 10, [1.6, 1.6, 1.7]);
  // VIP platform: steps, brass posts and ropes, deep sofas, low tables with bottles on ice
  box(x + 16, 0, z + 3, x + 21.6, 0.5, z + 12, 0x1c1420, true); builder.box('iwood', x + 15.4, 0, z + 6.8, x + 16, 0.25, z + 8.2, { col: C(0x2a1a2a) });
  G.map.platforms.push({ x0: x + 16, x1: x + 21.6, z0: z + 3, z1: z + 12, h: 0.5 });
  for (const pz of [3.2, 5.0, 6.6]) post(x + 16.1, z + pz, 1.0); for (const pz of [8.4, 10.2, 11.8]) post(x + 16.1, z + pz, 1.0);
  rope(x + 16.1, z + 3.2, x + 16.1, z + 5.0, 0.95); rope(x + 16.1, z + 5.0, x + 16.1, z + 6.6, 0.95); rope(x + 16.1, z + 8.4, x + 16.1, z + 10.2, 0.95); rope(x + 16.1, z + 10.2, x + 16.1, z + 11.8, 0.95);
  for (let k = 0; k < 3; k++) {
    const sz = z + 3.6 + k * 2.8, vc = C(lotus ? 0x1a4a5a : 0x6a1430);
    box(x + 19.8, 0.5, sz, x + 21.4, 0.95, sz + 2.0, lotus ? 0x0c2a34 : 0x3a0a1a); builder.box('flat', x + 19.85, 0.95, sz + 0.05, x + 20.9, 1.05, sz + 1.95, { col: vc }); builder.box('flat', x + 20.9, 0.95, sz, x + 21.4, 1.8, sz + 2.0, { col: vc });
    for (let q = 0; q < 3; q++) builder.box('flat', x + 20.88, 1.1 + q * 0.22, sz + 0.1, x + 20.92, 1.12 + q * 0.22, sz + 1.9, { col: mulc(vc, 0.6) });
    box(x + 17.6, 0.5, sz + 0.6, x + 18.6, 1.15, sz + 1.4, 0x101014, false); glow(x + 17.62, 0.52, sz + 0.62, x + 18.58, 0.56, sz + 1.38, Gd);
    builder.cyl('shiny', x + 18.1, sz + 1.0, 0.05, 0.05, 1.15, 1.42, 6, [1.2, 1.0, 0.5]); builder.cyl('flat', x + 17.9, sz + 0.85, 0.04, 0.035, 1.15, 1.27, 6, C(0xe8e8f0, 1.2)); builder.cyl('shiny', x + 18.35, sz + 1.15, 0.11, 0.09, 1.15, 1.35, 8, [0.8, 0.8, 0.85]);
    builder.cyl('neon', x + 19.0, sz + 1.0, 0.05, 0.05, 1.15, 1.22, 6, [2.4, 1.4, 0.5]);
    bakeL.push([x + 19.6, 2.6, sz + 1.0, 0xffc080, 0.75, 2.8]);
  }
  sign(lotus ? 'NEON LOTUS' : 'CLUB ELYSIUM', 'z', z + 4.6, z + 10.6, x + w, 3.1, -1, null);
  for (let k = 0; k < 4; k++) { const gz = z + 3.2 + k * 2.9; glow(x + 21.9, 0.7, gz, x + 21.96, 2.9, gz + 0.12, k % 2 ? A : Gd); }
  glow(x + 21.9, 4.6, z + 3.2, x + 21.96, 4.72, z + 12, Gd); glow(x + 16, 0.5, z + 2.94, x + 21.6, 0.56, z + 3.0, A); glow(x + 16, 0.5, z + 12, x + 21.6, 0.56, z + 12.06, A);
  for (let k = 0; k < 3; k++) panel(x + 18.8, z + 4.6 + k * 2.8, h - 0.02, 0.4, 0.4, [2.6, 2.0, 1.4], 0.7);
  // lounges in the south corners
  for (const [sx, sz, yaw] of [[2.6, 16.6, Math.PI], [19.4, 16.6, Math.PI], [0.8, 15.0, Math.PI / 2], [21.2, 15.0, -Math.PI / 2]]) sofa(x + sx, z + sz, yaw, 2.6, C(lotus ? 0x1a3a4a : 0x4a1428), 0.9, false);
  for (const tx of [2.6, 19.4]) { roundTable(x + tx, z + 15.2, 0.45, 0.45, C(0x101014), C(0x1c1c20)); builder.cyl('neon', x + tx, z + 15.2, 0.05, 0.05, 0.45, 0.52, 6, [2.4, 1.4, 0.5]); bakeL.push([x + tx, 1.6, z + 15.6, 0xff9a60, 0.5, 2.6]); }
  for (const [gx, gz, c] of [[5, 5, A], [17, 5, B], [5, 15, B], [15, 14, A]]) panel(x + gx, z + gz, h - 0.02, 0.6, 0.6, c, 0.4);
  const dancers = []; for (let i = 0; i < 12; i++) dancers.push({ x: x + 6.5 + rand(0, 9), z: z + 6.5 + rand(0, 7), yaw: rand(0, 6.28), kind: 'club', anim: 'dance' });
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { counter: { x: x + 3.4, z: z + 7 }, vip: { x: x + 18.8, z: z + 7.5 } }, npcs: [{ x: x + 0.6, z: z + 7, yaw: Math.PI / 2, kind: 'club', anim: 'idle', id: 'clerk' }, { x: x + 11, z: z + 1.3, yaw: 0, kind: 'club', anim: 'dance', id: 'dj' }, { x: x + 20.6, z: z + 4.6, yaw: -Math.PI / 2, kind: 'suit', anim: 'sit', y: 0.75 }, { x: x + 20.6, z: z + 7.4, yaw: -Math.PI / 2, kind: 'club', anim: 'sit', y: 0.75 }, ...dancers], lights: [[x + 11, 4.5, z + 10, lotus ? 0x3df0ff : 0xff3df0, 90], [x + 6, 4.5, z + 6, lotus ? 0xff3df0 : 0x3df0ff, 70], [x + 18.8, 3.2, z + 7.5, 0xffc890, 40]], tint: lotus ? 0x6ab0d0 : 0x9a6ad0, level: 0.5, music: 'club', disco: true, amb: [0.34, 0.3, 0.38] };
}

function barRoom(x, z, r) {
  const w = 12, d = 9, h = 3.2;
  room(x, z, w, d, h, 'iwood', 0x6a4a30, 0x3a4a44, 0x1c1410, 1.2, { wall: 'iplaster', wallS: 3, ceil: 'iwood', ceilS: 1.5 });
  wainscot(x, z, w, d, 0x3a2418, 0x5a4030, 1.25, 'iwood'); cornice(x, z, w, d, h, 0x2a1c10);
  for (let k = 0; k < 5; k++) builder.box('iwood', x, h - 0.28, z + 0.9 + k * 1.8, x + w, h, z + 1.12 + k * 1.8, { col: C(0x2a1c10, 1.1), bottom: true });
  // the bar: dark wood, brass foot rail, back bar with lit shelves and a mirror
  counter(x + 1, z + 2, x + 8, z + 2.8, 0x3a2418, 0x1c120c, 'iwood'); builder.beam('shiny', x + 1, 0.22, z + 2.95, x + 8, 0.22, z + 2.95, 0.05, [1.1, 0.85, 0.4]);
  wb('iwood', 'x', x + 1, x + 8, z, 0, 0.95, 1, 0.55, C(0x2a1c14), true, 0.15); wb('flat', 'x', x + 0.98, x + 8.02, z, 0.95, 1.0, 1, 0.6, C(0x1c120c), false, 0.12);
  wq('shiny', 'x', x + 1.2, x + 7.8, z, 1.05, 2.35, 1, [0.25, 0.24, 0.22], 0.012);
  for (let k = 0; k < 3; k++) { const sy = 1.15 + k * 0.42; wb('iwood', 'x', x + 1.1, x + 7.9, z, sy - 0.03, sy, 1, 0.3, C(0x3a2418), false, 0.02); goods('x', x + 1.15, x + 7.85, z + 0.02, 1, sy, 0.28, 'bottles', r); glow(x + 1.15, sy - 0.035, z + 0.3, x + 7.85, sy - 0.03, z + 0.32, [2.2, 1.4, 0.6]); }
  bakeL.push([x + 4.5, 1.6, z + 0.7, 0xffa050, 0.55, 2.5]);
  for (const gx of [2.4, 3.9, 5.3, 6.6]) builder.cyl('flat', x + gx, z + 2.4, 0.045, 0.04, 1.12, 1.26, 8, C(0xd8c890, 1.3));
  builder.cyl('flat', x + 4.3, z + 2.45, 0.05, 0.035, 1.12, 1.42, 8, C(0x2a4a2a, 1.3)); for (let k = 0; k < 3; k++) builder.cyl('shiny', x + 6.9 + k * 0.12, z + 2.3, 0.025, 0.02, 1.12, 1.3, 6, [0.8, 0.8, 0.8]);
  for (let k = 0; k < 5; k++) stool(x + 1.8 + k * 1.4, z + 3.5, 0.76, C(0x6a1a14), [0.3, 0.25, 0.2]);
  // ship's wheel and life ring, portholes, nets, a dartboard and a TV for the game
  { const cx = x + 4.5, cy = 2.75; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; builder.beam('iwood', cx, cy, z + 0.08, cx + Math.cos(a) * 0.38, cy + Math.sin(a) * 0.38, z + 0.08, 0.04, C(0x6a4a2a)); } for (let k = 0; k < 12; k++) { const a0 = k / 12 * Math.PI * 2, a1 = (k + 1) / 12 * Math.PI * 2; builder.beam('iwood', cx + Math.cos(a0) * 0.3, cy + Math.sin(a0) * 0.3, z + 0.08, cx + Math.cos(a1) * 0.3, cy + Math.sin(a1) * 0.3, z + 0.08, 0.05, C(0x5a3a1c)); } }
  for (let k = 0; k < 12; k++) { const a0 = k / 12 * Math.PI * 2, a1 = (k + 1) / 12 * Math.PI * 2, cz = z + 5.2, cy = 2.0; builder.beam('flat', x + 0.06, cy + Math.sin(a0) * 0.28, cz + Math.cos(a0) * 0.28, x + 0.06, cy + Math.sin(a1) * 0.28, cz + Math.cos(a1) * 0.28, 0.1, k % 3 === 0 ? C(0xf0f0f0) : C(0xc83a32)); }
  for (const pz of [3.3, 5.0, 6.7]) { for (let k = 0; k < 12; k++) { const a0 = k / 12 * Math.PI * 2, a1 = (k + 1) / 12 * Math.PI * 2, cy = 1.9; builder.beam('shiny', x + w - 0.05, cy + Math.sin(a0) * 0.3, z + pz + Math.cos(a0) * 0.3, x + w - 0.05, cy + Math.sin(a1) * 0.3, z + pz + Math.cos(a1) * 0.3, 0.07, [0.9, 0.7, 0.35]); } wq('winsea', 'z', z + pz - 0.22, z + pz + 0.22, x + w, 1.68, 2.12, -1, [1, 1, 1], 0.03, [pz / 10, 0.3, pz / 10 + 0.02, 0.45]); }
  { const dz = z + 2.0; builder.box('flat', x + w - 0.06, 1.55, dz - 0.25, x + w - 0.01, 2.05, dz + 0.25, { col: C(0x1c1c1c) }); for (let k = 0; k < 3; k++) builder.box('flat', x + w - 0.07 - k * 0.002, 1.6 + k * 0.1, dz - 0.2 + k * 0.1, x + w - 0.06, 2.0 - k * 0.1, dz + 0.2 - k * 0.1, { col: C(k % 2 ? 0xd8c8a0 : 0x2a6a2a) }); wb('flat', 'z', dz + 0.4, dz + 1.0, x + w, 1.4, 2.1, -1, 0.02, C(0x1c241c)); }
  screen('x', x + 0.4, x + 1.6, z, 2.3, 2.95, 1, [0.6, 1.4, 0.6], r);
  // pool table with its lamp, booths on the west wall, a jukebox, neon beer signs
  box(x + 8.6, 0.6, z + 5, x + 11.2, 0.82, z + 6.5, 0x2a6a3a); builder.box('flat', x + 8.75, 0.82, z + 5.15, x + 11.05, 0.84, z + 6.35, { col: C(0x2a7a40) }); for (const [lx, lz] of [[8.75, 5.15], [11.05, 5.15], [8.75, 6.35], [11.05, 6.35]]) builder.box('iwood', x + lx - 0.1, 0, z + lz - 0.1, x + lx + 0.1, 0.62, z + lz + 0.1, { col: C(0x3a2418) });
  builder.box('iwood', x + 8.55, 0.8, z + 4.95, x + 11.25, 0.9, z + 5.12, { col: C(0x3a2418) }); builder.box('iwood', x + 8.55, 0.8, z + 6.38, x + 11.25, 0.9, z + 6.55, { col: C(0x3a2418) }); G.col.addBox(x + 8.6, z + 5, x + 11.2, z + 6.5, 0, 0.9, { noCam: true });
  for (let k = 0; k < 8; k++) builder.cyl('flat', x + 9.6 + (k % 4) * 0.08, z + 5.6 + Math.floor(k / 4) * 0.4, 0.03, 0.03, 0.84, 0.9, 6, C(r.pick([0xf0f0e8, 0xc83a32, 0xe8c828, 0x2a4a9a, 0x101010]), 1.2));
  builder.beam('flat', x + 8.9, 0.86, z + 6.1, x + 10.3, 0.86, z + 6.3, 0.025, C(0xc8a060));
  builder.box('flat', x + 9.0, 2.1, z + 5.5, x + 10.8, 2.28, z + 6.0, { col: C(0x2a5a2a) }); glow(x + 9.05, 2.08, z + 5.55, x + 10.75, 2.1, z + 5.95, [2.4, 2.0, 1.2]); for (const ox of [9.2, 10.6]) builder.beam('flat', x + ox, 2.28, z + 5.75, x + ox, h, z + 5.75, 0.01, C(0x101010));
  for (let k = 0; k < 2; k++) { const bz = z + 4.4 + k * 2.2; box(x + 0.1, 0, bz, x + 1.5, 0.48, bz + 0.5, 0x3a2418, true, 'iwood'); box(x + 0.1, 0, bz + 1.4, x + 1.5, 0.48, bz + 1.9, 0x3a2418, true, 'iwood'); builder.box('flat', x + 0.12, 0.48, bz + 0.02, x + 1.48, 1.15, bz + 0.12, { col: C(0x6a1a14) }); builder.box('flat', x + 0.12, 0.48, bz + 1.78, x + 1.48, 1.15, bz + 1.88, { col: C(0x6a1a14) }); table(x + 0.2, bz + 0.6, x + 1.3, bz + 1.3, 0.76, C(0x2a1c14), C(0x1c1c1c), 'iwood', false); builder.cyl('neon', x + 0.9, bz + 0.95, 0.04, 0.04, 0.76, 0.84, 6, [2.4, 1.3, 0.4]); bakeL.push([x + 0.9, 1.0, bz + 0.95, 0xff9040, 0.35, 1.6]); }
  box(x + 10.6, 0, z + 8.2, x + 11.6, 1.45, z + 8.85, 0x5a2a1a, true); glow(x + 10.7, 0.9, z + 8.18, x + 11.5, 1.38, z + 8.2, [2.4, 1.3, 0.4]);
  box(x + 11.1, 0, z + 7.2, x + 11.7, 0.95, z + 7.8, 0x5a3a22, true, 'iwood');
  const ns = [[2.8, [3, 0.5, 0.3]], [8.0, [0.5, 1.6, 3]], [9.6, [3, 2.2, 0.5]]]; for (const [nx, nc] of ns) { glow(x + nx, 2.0, z + d - 0.05, x + nx + 0.9, 2.06, z + d - 0.03, nc); glow(x + nx, 2.5, z + d - 0.05, x + nx + 0.9, 2.56, z + d - 0.03, nc); glow(x + nx, 2.0, z + d - 0.05, x + nx + 0.05, 2.56, z + d - 0.03, nc); glow(x + nx + 0.85, 2.0, z + d - 0.05, x + nx + 0.9, 2.56, z + d - 0.03, nc); }
  builder.box('flat', x + 10.0, 0, z + 0.02, x + 11.1, 2.2, z + 0.08, { col: C(0x2a1c14) }); wq('flat', 'x', x + 10.2, x + 10.9, z, 1.6, 1.85, 1, C(0xc83a32), 0.085); wq('shiny', 'x', x + 10.85, x + 10.92, z, 1.0, 1.12, 1, [0.8, 0.7, 0.4], 0.09);
  win('z', z + 3.4, z + 4.8, x + w, 1.3, 2.3, -1, 2, { blinds: 0.6, blindCol: 0x8a7a5a }); win('x', x + 1.2, x + 4.4, z + d, 1.3, 2.3, -1, 3, { blinds: 0.5, blindCol: 0x8a7a5a });
  picture('z', z + 1.2, z + 2.2, x, 1.5, 2.2, 0x2a4a6a, 1); picture('x', x + 6.0, x + 7.2, z + d, 1.5, 2.2, 0x4a2a2a, -1);
  for (let k = 0; k < 3; k++) pendant(x + 2.2 + k * 2.4, z + 2.4, h, 0.7, C(0x2a4a2a), [2.4, 1.6, 0.8], 0.2, 0.5);
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { counter: { x: x + 4.5, z: z + 4.2 } }, npcs: [{ x: x + 4.5, z: z + 1.4, yaw: 0, kind: 'kozak', anim: 'idle', id: 'clerk' }, { x: x + 1.8, z: z + 3.6, yaw: Math.PI, kind: 'worker', anim: 'sit', y: 0.25 }, { x: x + 6, z: z + 3.6, yaw: Math.PI, kind: 'kozak', anim: 'sit', y: 0.25 }, { x: x + 9.9, z: z + 7.2, yaw: Math.PI, kind: 'worker', anim: 'smoke' }], lights: [[x + 4.5, 2.8, z + 4, 0xffb060, 26], [x + 9.9, 2.4, z + 5.8, 0xffe0a0, 18]], tint: 0xffc890, level: 0.62, music: 'diner', amb: [0.42, 0.36, 0.3] };
}

function newsroom(x, z, r) {
  const w = 14, d = 10, h = 3.4;
  room(x, z, w, d, h, 'icarpet', 0x6a7484, 0xe4e0d6, 0xe8e6e0, 2, { wall: 'iplaster', wallS: 3, ceil: 'iceil', ceilS: 1.2 });
  wainscot(x, z, w, d, 0x5a5448, 0x3a342a, 0.12);
  // desks: the west cluster, Elena's desk, the east cluster; the aisle from the door to her desk stays clear
  for (const [dx, dz, f] of [[1.5, 1.5, 0], [1.5, 4.9, 0], [5.5, 1.5, 1], [9.5, 1.5, 0], [9.5, 4.9, 0]]) desk(x + dx, z + dz, x + dx + 2.6, z + dz + 1.2, f, r, C(0x7a6a58), C(0x22242a), dx === 5.5 ? 2 : 1);
  // papers piled everywhere, the copier, filing cabinets, a water cooler
  box(x + 12.4, 0, z + 0.3, x + 13.7, 1.0, z + 1.6, 0xc8ccd0); builder.box('flat', x + 12.5, 1.0, z + 0.4, x + 13.6, 1.15, z + 1.5, { col: C(0x9a9ea4) }); glow(x + 12.6, 1.0, z + 1.6, x + 13.0, 1.08, z + 1.62, [0.4, 2.0, 0.6]);
  filing(x + 0.4, z + 0.4, Math.PI / 2); filing(x + 0.4, z + 1.05, Math.PI / 2); filing(x + 13.6, z + 2.4, -Math.PI / 2); cooler(x + 13.5, z + 8.9);
  for (let k = 0; k < 4; k++) { const px = x + 5.2 + k * 0.4, pz = z + 0.25; for (let s = 0; s < r.int(2, 6); s++) builder.box('flat', px, s * 0.08, pz, px + 0.35, s * 0.08 + 0.07, pz + 0.28, { col: C(s % 2 ? 0xe8e4d8 : 0xd8d4c8) }); }
  // the wall of screens, the investigation board with red string, the masthead, whiteboard
  for (let k = 0; k < 3; k++) screen('z', z + 6.2 + k * 1.1, z + 7.1 + k * 1.1, x + w, 1.6, 2.2, -1, [[1.4, 0.5, 0.4], [0.6, 1.0, 1.6], [1.2, 1.2, 1.2]][k], r);
  wb('flat', 'z', z + 2.2, z + 5.6, x + w, 1.1, 2.4, -1, 0.03, C(0x8a6a48, 1.1));
  const pins = []; for (let i = 0; i < 11; i++) { const pz = z + 2.35 + (i % 5) * 0.62 + r.range(-0.1, 0.1), py = 1.22 + Math.floor(i / 5) * 0.4 + r.range(-0.05, 0.05); wq('flat', 'z', pz, pz + 0.3, x + w, py, py + 0.34, -1, C([0xf0ece0, 0xe8e0c8, 0xf4f0e8, 0xb8a890][i % 4], 1.2), 0.035); pins.push([pz + 0.15, py + 0.3]); }
  for (let k = 0; k < pins.length - 1; k += 1 + (k % 2)) { const a = pins[k], b2 = pins[(k * 3 + 4) % pins.length]; builder.beam('flat', x + w - 0.045, a[1], a[0], x + w - 0.045, b2[1], b2[0], 0.008, C(0xd81c1c, 1.3)); }
  sign('VALENCIA LEDGER', 'z', z + 0.6, z + 4.0, x, 2.35, 1, 0xefe9da);
  wb('flat', 'z', z + 0.6, z + 3.6, x, 1.0, 1.95, 1, 0.03, C(0xf4f4f0, 1.2)); for (let k = 0; k < 5; k++) wq('flat', 'z', z + 0.8, z + 0.9 + r.range(0.8, 2.4), x, 1.15 + k * 0.15, 1.17 + k * 0.15, 1, C(k % 2 ? 0x2a4a9a : 0xc83a32), 0.035);
  for (let i = 0; i < 3; i++) win('x', x + 1.2 + i * 3.8, x + 4.2 + i * 3.8, z, 1.05, 2.6, 1, 3, { blinds: 0.25 + 0.2 * (i % 2), frame: 0x3a3e44 });
  win('z', z + 4.4, z + 6.4, x, 1.05, 2.5, 1, 2, { blinds: 0.3, frame: 0x3a3e44 }); win('z', z + 6.9, z + 8.9, x, 1.05, 2.5, 1, 2, { blinds: 0.3, frame: 0x3a3e44 });
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) panel(x + 2.6 + i * 4.4, z + 2.6 + j * 4, h - 0.02, 1.2, 0.6, [2.1, 2.1, 2.0], 0.65);
  plant(x + 4.6, z + 9.3, 1.1, C(0xb8b4ac)); plant(x + 9.4, z + 9.3, 0.9, C(0xb8b4ac)); clock('x', x + 7.0, z, 2.85, 1);
  for (let k = 0; k < 6; k++) { const bx = x + 0.6 + (k % 3) * 0.5, bz = z + 9.2 + Math.floor(k / 3) * 0.35; builder.box('flat', bx, 0, bz, bx + 0.42, 0.3, bz + 0.3, { col: C(0xd8d0b8) }); builder.box('flat', bx - 0.01, 0.14, bz - 0.01, bx + 0.43, 0.16, bz + 0.31, { col: C(0x6a5a3a) }); }
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: {}, npcs: [{ x: x + 2.8, z: z + 3.1, yaw: Math.PI, kind: 'suit', anim: 'sit', y: 0.25 }, { x: x + 12.6, z: z + 6.9, yaw: Math.PI, kind: 'civ', anim: 'phone' }, { x: x + 10.8, z: z + 3.1, yaw: Math.PI, kind: 'civ', anim: 'sit', y: 0.25 }], lights: [[x + 7, 3.1, z + 5, 0xfff4e0, 36]], tint: 0xfff4e4, level: 1.1, amb: [0.56, 0.56, 0.55] };
}

function meridianAtrium(x, z, r) {
  const w = 30, d = 36, h = 9;
  room(x, z, w, d, h, 'imarble', 0xc8c4bc, 0x3a3428, 0x1c2028, 3, { wall: 'iwood', wallS: 2.5 });
  // glass wall to the city behind the terminal, gold logo, elevator banks east and west
  wq('winview', 'x', x + 2, x + 28, z, 3.0, h - 0.5, 1, [1, 1, 1], 0.015, [0.0, 0.25, 26 / 32, 0.25 + (h - 3.5) * 0.12]);
  for (let k = 0; k <= 13; k++) wb('flat', 'x', x + 2 + k * 2 - 0.05, x + 2 + k * 2 + 0.05, z, 3.0, h - 0.5, 1, 0.12, C(0x1c1e22));
  for (let y = 3.0; y < h; y += 1.5) wb('flat', 'x', x + 2, x + 28, z, y - 0.04, y + 0.04, 1, 0.12, C(0x1c1e22));
  wb('concrete', 'x', x, x + w, z, 0, 3.0, 1, 0.1, C(0x2a2a2e));
  sign('MERIDIAN', 'x', x + 10, x + 20, z, 5.15, 1, 0x0a0c10); bakeL.push([x + 15, 5.8, z + 1.0, 0xd8b46a, 0.5, 6]);
  for (const ex of [0, w]) { const inward = ex === 0 ? 1 : -1; for (let k = 0; k < 3; k++) { const ez = z + 2.5 + k * 2.4; wb('flat', 'z', ez, ez + 1.8, x + ex, 0, 3.0, inward, 0.08, C(0xb89a5a), false); wq('shiny', 'z', ez + 0.15, ez + 0.88, x + ex, 0.02, 2.7, inward, [0.55, 0.52, 0.48], 0.085); wq('shiny', 'z', ez + 0.92, ez + 1.65, x + ex, 0.02, 2.7, inward, [0.55, 0.52, 0.48], 0.085); wq('neon', 'z', ez + 0.8, ez + 1.0, x + ex, 2.85, 2.95, inward, [1.4, 1.1, 0.5], 0.086); } }
  // columns with gold collars
  for (const cx of [6, 24]) for (const cz of [10, 20, 30]) { builder.cyl('imarble', x + cx, z + cz, 0.7, 0.7, 0, h, 16, C(0xd8d4cc), 2, 3); builder.cyl('shiny', x + cx, z + cz, 0.78, 0.78, 0, 0.25, 16, [1.1, 0.88, 0.45]); builder.cyl('shiny', x + cx, z + cz, 0.78, 0.78, h - 0.4, h, 16, [1.1, 0.88, 0.45]); G.col.addBox(x + cx - 0.6, z + cz - 0.6, x + cx + 0.6, z + cz + 0.6, 0, h); }
  // the security line: desks, brass posts and ropes
  counter(x + 11, z + 9, x + 14, z + 9.8, 0x1c2028, 0x0c0c10); counter(x + 16, z + 9, x + 19, z + 9.8, 0x1c2028, 0x0c0c10); glow(x + 11, 0.1, z + 9.82, x + 14, 0.14, z + 9.84, [2.4, 1.8, 0.8]); glow(x + 16, 0.1, z + 9.82, x + 19, 0.14, z + 9.84, [2.4, 1.8, 0.8]);
  monitor(x + 12.5, 1.12, z + 9.2, 0); monitor(x + 17.5, 1.12, z + 9.2, 0);
  const posts = [3, 5, 7, 9, 21, 23, 25, 27]; for (const sx of posts) post(x + sx, z + 9.4, 1.0);
  for (let k = 0; k < posts.length - 1; k++) if (posts[k + 1] - posts[k] === 2) rope(x + posts[k], z + 9.4, x + posts[k + 1], z + 9.4, 0.95);
  G.col.addBox(x, z + 9.2, x + 10, z + 9.6, 0, 1.0, { noCam: true }); G.col.addBox(x + 20, z + 9.2, x + 30, z + 9.6, 0, 1.0, { noCam: true });
  // the terminal
  box(x + 13.6, 0, z + 0.2, x + 16.4, 1.3, z + 1.2, 0x101418); glow(x + 13.8, 1.35, z + 0.25, x + 16.2, 2.5, z + 0.3, [0.5, 1.6, 2.6]); bakeL.push([x + 15, 1.8, z + 1.5, 0x60a0ff, 0.5, 3]);
  // cocktail tables in white cloth with glasses and flowers
  for (const [tx, tz] of [[8, 18], [22, 18], [15, 24], [9, 28], [21, 28]]) {
    builder.cyl('flat', x + tx, z + tz, 0.6, 0.6, 1.0, 1.06, 14, C(0xf4f4f0)); builder.cyl('flat2', x + tx, z + tz, 0.62, 0.66, 0.15, 1.0, 14, C(0xece8e0), 2, 2, false); builder.cyl('flat', x + tx, z + tz, 0.07, 0.07, 0, 0.15, 6, C(0xb8bcc2));
    G.col.addBox(x + tx - 0.5, z + tz - 0.5, x + tx + 0.5, z + tz + 0.5, 0, 1.1, { noCam: true });
    for (let k = 0; k < 4; k++) { const a = k * 1.6 + tx; builder.cyl('flat', x + tx + Math.cos(a) * 0.35, z + tz + Math.sin(a) * 0.35, 0.03, 0.01, 1.06, 1.2, 6, C(0xe8f0f0, 1.2)); builder.cyl('flat', x + tx + Math.cos(a) * 0.35, z + tz + Math.sin(a) * 0.35, 0.035, 0.035, 1.2, 1.26, 6, C(0xe8d890, 1.2)); }
    builder.cyl('flat', x + tx, z + tz, 0.06, 0.08, 1.06, 1.3, 8, C(0xe8f0f0)); for (let k = 0; k < 5; k++) builder.cyl('flat', x + tx + Math.cos(k * 1.26) * 0.08, z + tz + Math.sin(k * 1.26) * 0.08, 0.06, 0.03, 1.3, 1.42, 6, C(r.pick([0xe8e0f0, 0xc83a5a, 0xf0e0a0])));
  }
  // catering along the east wall, the string quartet on a riser in the west, the Harbor Renewal model
  table(x + 28.2, z + 14, x + 29.4, z + 24, 0.9, C(0xf4f4f0), C(0xd8d8d4), 'flat', true); builder.box('flat2', x + 28.15, 0.1, z + 13.95, x + 28.2, 0.9, z + 24.05, { col: C(0xece8e0) });
  for (let k = 0; k < 4; k++) builder.cyl('flat', x + 28.8, z + 18.5, 0.42 - k * 0.1, 0.42 - k * 0.1, 0.9 + k * 0.14, 0.92 + k * 0.14, 12, C(0xe8f0f0, 1.2)); for (let k = 0; k < 8; k++) builder.box('flat', x + 28.4, 0.9, z + 14.6 + k * 0.4, x + 29.2, 0.94, z + 14.9 + k * 0.4, { col: C(r.pick([0xd8a060, 0xc84a3a, 0xe8d8a0, 0x6a8a3a])) });
  box(x + 1.0, 0, z + 26, x + 5.5, 0.3, z + 32, 0x2a2420, true, 'iwood'); G.map.platforms.push({ x0: x + 1.0, x1: x + 5.5, z0: z + 26, z1: z + 32, h: 0.3 });
  for (let k = 0; k < 4; k++) { const cz = z + 27 + k * 1.3; chair(x + 2.6, cz, Math.PI / 2, C(0x1c1c1e), C(0x1c1c1e), 0.76); builder.beam('flat', x + 3.4, 0.3, cz, x + 3.4, 1.4, cz, 0.02, C(0x1c1c1e)); builder.box('flat', x + 3.36, 1.3, cz - 0.2, x + 3.44, 1.55, cz + 0.2, { col: C(0x1c1c1e) }); }
  rb('flat', x + 2.9, z + 31.0, 0.2, 0, 0, 0.22, 0.14, 0.3, 1.55, C(0x6a3a1c));
  box(x + 22.5, 0, z + 22.5, x + 26.0, 0.9, z + 25.0, 0xe8e4dc, true, 'imarble'); builder.box('flat', x + 22.7, 0.9, z + 22.7, x + 25.8, 0.94, z + 24.8, { col: C(0x5a8aa8) });
  for (let k = 0; k < 14; k++) { const bx = x + 22.9 + (k % 5) * 0.55, bz = z + 22.9 + Math.floor(k / 5) * 0.6, bh = 0.1 + ((k * 7) % 5) * 0.12; builder.box('flat', bx, 0.94, bz, bx + 0.3, 0.94 + bh, bz + 0.35, { col: C(0xf0f0ec) }); }
  builder.box('shiny', x + 22.5, 0.94, z + 22.5, x + 26.0, 1.5, z + 22.52, { col: [0.7, 0.8, 0.85] });
  // tall planters, linear chandeliers
  for (const [px, pz] of [[2, 12], [28, 12], [2, 34], [28, 34], [10, 34], [20, 34]]) { builder.cyl('flat', x + px, z + pz, 0.6, 0.5, 0, 0.9, 12, C(0x2a2420)); for (let k = 0; k < 4; k++) builder.cyl('flat', x + px + (k % 2 - 0.5) * 0.4, z + pz + (Math.floor(k / 2) - 0.5) * 0.4, 0.7 - k * 0.1, 0.05, 1.2 + k * 0.6, 3.2 + k * 0.6, 7, C(0x2f6a34 + k * 0x020400)); builder.cyl('flat', x + px, z + pz, 0.08, 0.08, 0.9, 2.4, 6, C(0x4a3a24)); G.col.addBox(x + px - 0.6, z + pz - 0.6, x + px + 0.6, z + pz + 0.6, 0, 2); }
  for (const [px, pz] of [[8, 12], [22, 12], [15, 22], [8, 30], [22, 30]]) { panel(x + px, z + pz, h - 0.02, 2.2, 2.2, [2.2, 1.9, 1.4], 1.2); for (let k = 0; k < 7; k++) { builder.beam('flat', x + px - 1.6 + k * 0.53, h, z + pz, x + px - 1.6 + k * 0.53, h - 1.8, z + pz, 0.01, C(0x8a7a5a)); builder.box('neon', x + px - 1.65 + k * 0.53, h - 1.85, z + pz - 0.6, x + px - 1.55 + k * 0.53, h - 1.8, z + pz + 0.6, { col: [1.4, 1.1, 0.7] }); } }
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { terminal: { x: x + 15, z: z + 3.2 } }, npcs: [], lights: [[x + 15, 7, z + 20, 0xffe6b8, 160], [x + 15, 6, z + 6, 0xbfe0ff, 90]], tint: 0xffe8c8, level: 0.9, restricted: true, amb: [0.5, 0.48, 0.45] };
}

// ---- story rooms
function rosaApartment(x, z, r) {
  const w = 10, d = 8, h = 2.9;
  room(x, z, w, d, h, 'iwood', 0xa8805a, 0xe8c8b8, 0xf0ece4, 1.2, { wall: 'ipaper', wallS: 1.4, ceil: 'iplaster', ceilS: 3 });
  wainscot(x, z, w, d, 0x8a6a4a, 0x5a3a22, 0.14); cornice(x, z, w, d, h, 0xf4f0e8);
  rug(x + 1.0, z + 3.2, x + 5.0, z + 6.4, C(0x8a2a2a), C(0xd8b878));
  sofa(x + 2.7, z + 6.9, Math.PI, 2.4, C(0x6a8a6a)); for (let k = 0; k < 6; k++) builder.box('flat', x + 1.7 + k * 0.33, 0.95, z + 7.18, x + 2.3 + k * 0.33, 1.05, z + 7.4, { col: C(r.pick([0xc83a32, 0xe8c828, 0x2a6a8a, 0xf0f0e8, 0x7a3a8a])) });
  chair(x + 0.9, z + 4.6, Math.PI / 2, C(0x8a5a3a)); builder.box('flat', x + 0.65, 0.45, z + 4.35, x + 1.15, 0.6, z + 4.85, { col: C(0xb87a5a) });
  box(x + 2.4, 0, z + 4.4, x + 3.6, 0.42, z + 5.2, 0x5a3a22, true, 'iwood'); builder.cyl('flat', x + 3.0, z + 4.8, 0.12, 0.1, 0.42, 0.5, 8, C(0xf0f0f0));
  box(x + 2.3, 0, z + 0.25, x + 3.9, 0.7, z + 0.75, 0x5a3a22, true, 'iwood'); box(x + 2.55, 0.7, z + 0.3, x + 3.65, 1.4, z + 0.85, 0x2a2622, false); glow(x + 2.65, 0.8, z + 0.855, x + 3.55, 1.3, z + 0.86, [0.6, 0.9, 1.3]);
  table(x + 6.2, z + 4.2, x + 7.8, z + 5.4, 0.75, C(0xf0e8d8), C(0x5a3a22)); builder.box('flat2', x + 6.15, 0.55, z + 4.15, x + 7.85, 0.75, z + 4.17, { col: C(0xf0e8d8) }); builder.box('flat2', x + 6.15, 0.55, z + 5.43, x + 7.85, 0.75, z + 5.45, { col: C(0xf0e8d8) });
  for (const [cx, cz, yaw] of [[6.6, 3.7, 0], [7.4, 3.7, 0], [6.6, 5.9, Math.PI], [7.4, 5.9, Math.PI]]) chair(x + cx, z + cz, yaw, C(0x5a3a22));
  builder.cyl('flat', x + 7.0, z + 4.8, 0.1, 0.08, 0.75, 0.88, 8, C(0xc8a060)); for (let k = 0; k < 3; k++) builder.cyl('flat', x + 6.95 + k * 0.05, z + 4.8, 0.02, 0.02, 0.88, 1.05, 4, C(0xc83a32));
  kitchen('x', x + 6.0, x + 9.8, z, 1, r, C(0xe8dcc0), C(0x8a7a6a), { splash: 0xd8e8e0 }); fridge(x + 9.2, z + 1.2, x + 9.85, z + 1.9, 1.7);
  // the little shelf of saints and candles, photographs of everybody, plants on the sill
  wb('iwood', 'z', z + 1.6, z + 2.6, x, 1.3, 1.34, 1, 0.22, C(0x5a3a22)); for (let k = 0; k < 4; k++) { builder.cyl('flat', x + 0.12, z + 1.75 + k * 0.25, 0.03, 0.03, 1.34, 1.44, 6, C(0xf0e8d0)); builder.cyl('neon', x + 0.12, z + 1.75 + k * 0.25, 0.01, 0.006, 1.44, 1.48, 4, [2.6, 1.6, 0.6]); } bakeL.push([x + 0.4, 1.5, z + 2.1, 0xffa050, 0.35, 1.4]);
  picture('z', z + 1.8, z + 2.4, x, 1.55, 2.2, 0x3a5a8a, 1, 0xb89040);
  for (let k = 0; k < 7; k++) { const pz = z + 3.4 + k * 0.5, py = 1.5 + (k % 2) * 0.35; picture('z', pz, pz + 0.3, x, py, py + 0.38, r.pick([0x8a7a6a, 0x6a5a4a, 0x9a8a7a, 0x4a4a5a]), 1, k % 3 ? 0x2a1c10 : 0xc8a060); }
  win('x', x + 0.8, x + 2.0, z, 1.0, 2.3, 1, 2, { curtains: 0xf4f0e6 }); win('x', x + 4.2, x + 5.4, z, 1.0, 2.3, 1, 2, { curtains: 0xf4f0e6 });
  for (const px of [4.4, 4.8, 5.2]) { builder.cyl('flat', x + px, z + 0.12, 0.07, 0.06, 0.94, 1.06, 8, C(0xb86a3a)); builder.cyl('flat', x + px, z + 0.12, 0.1, 0.03, 1.06, 1.25, 6, C(0x3a7a34)); }
  bed(x + 7.6, z + 6.2, x + 9.8, z + 7.9, 'e', C(0x5a3a22), C(0xf0ece4), C(0xc87a8a)); builder.box('flat', x + 7.3, 0, z + 5.95, x + 7.36, 2.2, z + 7.95, { col: C(0xd8b8a8) });
  plant(x + 9.4, z + 3.0, 0.9, C(0xb86a3a)); lamp(x + 1.2, z + 6.9, 1.55, C(0xf0dcc0)); pendant(x + 7.0, z + 4.8, h, 0.75, C(0xe8c8a0), [2.4, 1.8, 1.0], 0.28, 0.6); bulb(x + 3.0, z + 4.0, h, 0.35, [2.4, 1.8, 1.1], 0.5);
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { sofa: { x: x + 2.7, z: z + 6.6 }, table: { x: x + 7.0, z: z + 3.7 }, window: { x: x + 1.4, z: z + 0.8 }, bed: { x: x + 8.7, z: z + 5.7 } }, npcs: [], lights: [[x + 4, 2.6, z + 4, 0xffd8a8, 24], [x + 7, 2.4, z + 4.8, 0xffe0b8, 18]], tint: 0xffe4cc, level: 0.95, amb: [0.52, 0.46, 0.42] };
}
function vipRoom(x, z, r) {
  const w = 10, d = 8, h = 3.2;
  room(x, z, w, d, h, 'icarpet', 0x2a1a28, 0x241820, 0x0c0a0e, 2, { wall: 'concrete', wallS: 2, doorCol: 0x2a1a20 });
  for (let k = 0; k < 6; k++) { wb('flat', 'z', z + 0.4 + k * 1.2, z + 1.5 + k * 1.2, x, 0.3, 2.8, 1, 0.06, C(0x3a1424)); wb('flat', 'z', z + 0.4 + k * 1.2, z + 1.5 + k * 1.2, x + w, 0.3, 2.8, -1, 0.06, C(0x3a1424)); }
  glow(x + 0.1, h - 0.12, z + 0.1, x + w - 0.1, h - 0.08, z + 0.14, [3, 1.6, 0.6]); glow(x + 0.1, h - 0.12, z + d - 0.14, x + w - 0.1, h - 0.08, z + d - 0.1, [3, 1.6, 0.6]);
  // one-way glass on the dance floor below: a smear of coloured light
  wq('flat', 'x', x + 1.5, x + 8.5, z, 0.9, 2.7, 1, C(0x08060a), 0.01); for (let k = 0; k < 14; k++) { const u = x + 1.6 + r.range(0, 6.6), v = 0.95 + r.range(0, 1.4), c = r.pick([[2.6, 0.4, 2.0], [0.4, 2.2, 2.8], [2.8, 2.0, 0.5]]); wq('neon', 'x', u, Math.min(x + 8.4, u + r.range(0.2, 0.8)), z, v, Math.min(2.65, v + r.range(0.1, 0.4)), 1, mulc(c, 0.25), 0.015 + k * 0.0005); }
  wb('shiny', 'x', x + 1.4, x + 8.6, z, 0.86, 0.94, 1, 0.12, [1.1, 0.88, 0.45]); bakeL.push([x + 5, 1.8, z + 1.2, 0xc860c0, 0.6, 4]);
  // the U-shaped sofa round a low table: champagne on ice, glasses, a bowl of something expensive
  const vc = C(0x6a1430);
  sofa(x + 2.9, z + 6.6, Math.PI, 1.8, vc, 1.0, false); sofa(x + 7.2, z + 6.6, Math.PI, 1.4, vc, 1.0, false); sofa(x + 2.4, z + 4.6, Math.PI / 2, 2.6, vc, 1.0, false); sofa(x + 7.6, z + 4.6, -Math.PI / 2, 2.6, vc, 1.0, false);
  box(x + 3.8, 0, z + 4.0, x + 6.2, 0.4, z + 5.4, 0x101012, true); builder.box('shiny', x + 3.78, 0.38, z + 3.98, x + 6.22, 0.42, z + 5.42, { col: [1.1, 0.88, 0.45], noTop: true }); glow(x + 3.85, 0.42, z + 4.05, x + 6.15, 0.43, z + 5.35, [0.6, 0.3, 0.5]);
  builder.cyl('shiny', x + 5.0, z + 4.7, 0.16, 0.12, 0.42, 0.68, 10, [0.85, 0.85, 0.9]); for (let k = 0; k < 2; k++) builder.cyl('flat', x + 4.95 + k * 0.1, z + 4.7, 0.04, 0.02, 0.6, 0.9, 6, C(0x1a3a1a, 1.2));
  for (let k = 0; k < 6; k++) { const a = k * 1.05; builder.cyl('flat', x + 5.0 + Math.cos(a) * 0.75, z + 4.7 + Math.sin(a) * 0.45, 0.03, 0.01, 0.42, 0.56, 6, C(0xe8f0f0, 1.2)); }
  // the private bar and the wall safe
  counter(x + 7.6, z + 0.8, x + 9.6, z + 1.6, 0x101012, 0x2a2024); glow(x + 7.6, 0.1, z + 1.62, x + 9.6, 0.14, z + 1.64, [3, 1.6, 0.6]);
  for (let k = 0; k < 2; k++) { wb('flat', 'z', z + 0.4, z + 2.8, x + w, 1.3 + k * 0.42, 1.33 + k * 0.42, -1, 0.26, C(0x1c1416), false, 0.08); goods('z', z + 0.5, z + 2.7, x + w - 0.08, -1, 1.33 + k * 0.42, 0.26, 'bottles', r); }
  glow(x + w - 0.08, 1.28, z + 0.5, x + w - 0.07, 1.3, z + 2.7, [3, 1.6, 0.6]);
  wb('shiny', 'z', z + 6.2, z + 6.8, x, 1.1, 1.7, 1, 0.05, [0.4, 0.4, 0.42]); wq('flat', 'z', z + 6.45, z + 6.55, x, 1.35, 1.45, 1, C(0x101010), 0.055);
  art('z', z + 2.6, z + 4.6, x, 1.4, 2.5, 1, r);
  for (let k = 0; k < 3; k++) panel(x + 2.5 + k * 2.5, z + 4.6, h - 0.01, 0.3, 0.3, [2.6, 2.0, 1.4], 0.8);
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { seat: { x: x + 2.9, z: z + 6.4 }, window: { x: x + 5.0, z: z + 1.4 }, bar: { x: x + 8.6, z: z + 2.2 }, safe: { x: x + 0.8, z: z + 6.5 } }, npcs: [{ x: x + 8.6, z: z + 0.5, yaw: 0, kind: 'club', anim: 'idle', id: 'clerk' }], lights: [[x + 5, 2.8, z + 4.6, 0xffb890, 26], [x + 5, 2.0, z + 1.2, 0xd060c0, 14]], tint: 0xd8a0c0, level: 0.7, music: 'club', amb: [0.42, 0.34, 0.38] };
}
function backRoom(x, z, r) {
  const w = 8, d = 7, h = 2.8;
  room(x, z, w, d, h, 'iwood', 0x5a4030, 0x5a5a48, 0x2a2418, 1.2, { wall: 'ibrick', wallS: 3, ceil: 'iwood', ceilS: 1.5 });
  roundTable(x + 4.0, z + 3.4, 0.75, 0.76, C(0x2a5a2a), C(0x2a1c14)); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; chair(x + 4.0 + Math.sin(a) * 1.05, z + 3.4 + Math.cos(a) * 1.05, a + Math.PI, C(0x3a2418)); }
  for (let k = 0; k < 12; k++) builder.cyl('flat', x + 3.6 + (k % 4) * 0.25, z + 3.2 + Math.floor(k / 4) * 0.18, 0.03, 0.03, 0.76, 0.76 + 0.012 * (1 + k % 3), 8, C(r.pick([0xc83a32, 0xf0f0e8, 0x2a4a9a, 0x101010]), 1.2));
  for (let k = 0; k < 5; k++) builder.box('flat', x + 4.2 + k * 0.06, 0.76, z + 3.55 + k * 0.03, x + 4.28 + k * 0.06, 0.765, z + 3.67 + k * 0.03, { col: C(0xf0f0e8) });
  box(x + 4.4, 0.76, z + 3.0, x + 4.75, 0.88, z + 3.25, 0x4a5a3a, false);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2 + (i % 2); j++) { box(x + 0.2 + i * 0.85, j * 0.6, z + 5.8, x + 0.98 + i * 0.85, j * 0.6 + 0.58, z + 6.75, 0x8a6a40, j === 0, 'iwood', 1.1); wq('flat', 'x', x + 0.35 + i * 0.85, x + 0.85 + i * 0.85, z + 5.8, j * 0.6 + 0.2, j * 0.6 + 0.38, -1, C(0x1c1c1c), 0.005); }
  shelfUnit('z', z + 0.4, z + 3.2, x + w, -1, 2.0, 4, 'bottles', r, C(0x3a2a1c), 0.32);
  box(x + 0.2, 0, z + 0.3, x + 0.95, 0.95, z + 1.0, 0x2a2c30, true); wq('shiny', 'z', z + 0.55, z + 0.75, x + 0.95, 0.4, 0.6, 1, [0.7, 0.7, 0.7], 0.01); builder.cyl('shiny', x + 0.97, z + 0.65, 0.07, 0.07, 0.6, 0.66, 8, [0.8, 0.8, 0.8]);
  table(x + 2.0, z + 0.25, x + 3.6, z + 0.95, 0.76, C(0x4a3020), C(0x2a1c14), 'iwood'); box(x + 2.2, 0.76, z + 0.35, x + 2.7, 1.0, z + 0.65, 0x3a2a1c, false); builder.cyl('flat', x + 2.6, z + 0.5, 0.03, 0.03, 0.76, 1.0, 6, C(0x5a3a22)); builder.box('flat', x + 2.9, 0.76, z + 0.4, x + 3.3, 0.8, z + 0.75, { col: C(0x5a1c14) });
  chair(x + 2.8, z + 1.4, Math.PI, C(0x3a2418));
  wq('flat', 'x', x + 4.2, x + 6.8, z, 1.0, 2.2, 1, C(0xd8ccb0, 1.1), 0.02); for (let k = 0; k < 6; k++) wq('flat', 'x', x + 4.4 + r.range(0, 2), x + 4.5 + r.range(0, 2.2), z, 1.1 + r.range(0, 1), 1.12 + r.range(0, 1), 1, C(0x2a4a8a), 0.025);
  builder.cyl('flat', x + 6.8, z + 5.6, 0.32, 0.32, 0, 0.9, 10, C(0x5a3a22));
  bulb(x + 4.0, z + 3.4, h, 0.75, [2.8, 1.8, 0.9], 0.85);
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { table: { x: x + 4.0, z: z + 3.4 }, safe: { x: x + 1.4, z: z + 0.7 }, desk: { x: x + 2.8, z: z + 1.4 } }, npcs: [], lights: [[x + 4, 2.0, z + 3.4, 0xffb060, 18]], tint: 0xffc890, level: 0.55, amb: [0.36, 0.32, 0.27] };
}
function interrogationRoom(x, z, r) {
  const w = 6, d = 5.5, h = 3;
  room(x, z, w, d, h, 'itile', 0x8a8a84, 0x9a9e98, 0x8a8a88, 1.6, { wall: 'concrete', wallS: 2, ceil: 'iceil', ceilS: 1.2 });
  wq('shiny', 'x', x + 1.0, x + 5.0, z, 1.0, 2.3, 1, [0.12, 0.13, 0.15], 0.01); wb('flat', 'x', x + 0.9, x + 5.1, z, 0.92, 1.0, 1, 0.08, C(0x5a5e64));
  table(x + 2.2, z + 2.1, x + 3.8, z + 2.9, 0.76, C(0x8a8e94), C(0x5a5e64)); builder.beam('shiny', x + 2.9, 0.77, z + 2.4, x + 3.1, 0.77, z + 2.4, 0.04, [0.7, 0.7, 0.72]);
  chair(x + 3.0, z + 1.6, 0, C(0x4a4e54), C(0x3a3e44)); chair(x + 3.0, z + 3.4, Math.PI, C(0x4a4e54), C(0x3a3e44));
  builder.box('flat', x + 2.4, 0.76, z + 2.6, x + 2.7, 0.78, z + 2.85, { col: C(0xe8e4d8) });
  builder.box('flat', x + w - 0.3, h - 0.35, z + 0.1, x + w - 0.1, h - 0.2, z + 0.35, { col: C(0x1c1c1e) }); builder.cyl('neon', x + w - 0.25, z + 0.38, 0.015, 0.015, h - 0.3, h - 0.28, 4, [3, 0.2, 0.2]);
  pendant(x + 3.0, z + 2.5, h, 0.8, C(0x3a3e44), [2.6, 2.5, 2.2], 0.3, 1.0);
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { suspect: { x: x + 3.0, z: z + 3.4 }, cop: { x: x + 3.0, z: z + 1.6 }, mirror: { x: x + 3.0, z: z + 0.6 } }, npcs: [], lights: [[x + 3, 2.2, z + 2.5, 0xf0f4ff, 16]], tint: 0xe8ecf0, level: 0.75, noWeapons: true, amb: [0.34, 0.36, 0.38] };
}
function bullpen(x, z, r) {
  const w = 16, d = 12, h = 3.4;
  room(x, z, w, d, h, 'itile', 0x9aa0a8, 0xd0d4d8, 0xd8d8d4, 1.6, { wall: 'iplaster', wallS: 3, ceil: 'iceil', ceilS: 1.2 });
  wainscot(x, z, w, d, 0x2a3a5a, 0x1c2434, 1.1);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const dx = x + 1.2 + i * 3.6, dz = z + 3.4 + j * 3.4; desk(dx, dz, dx + 1.6, dz + 0.8, 1, r, C(0x6a5a48)); desk(dx, dz + 0.8, dx + 1.6, dz + 1.6, 0, r, C(0x6a5a48)); }
  // the captain's glass office
  for (let k = 0; k < 5; k++) builder.box('shiny', x + 11.5 + k * 0.9, 0.9, z + 4.0, x + 12.38 + k * 0.9, 2.6, z + 4.03, { col: [0.5, 0.58, 0.62] }); builder.box('flat', x + 11.5, 0, z + 3.98, x + 16, 0.9, z + 4.05, { col: C(0x5a4a3a) }); builder.box('flat', x + 11.47, 0, z, x + 11.53, 2.6, z + 4.05, { col: C(0x3a3e44) }); builder.box('flat', x + 11.5, 2.6, z + 3.96, x + 16, 2.66, z + 4.07, { col: C(0x3a3e44) });
  G.col.addBox(x + 11.45, z, x + 11.55, z + 4.05, 0, 2.6); G.col.addBox(x + 12.4, z + 3.95, x + 16, z + 4.1, 0, 2.6);
  desk(x + 12.8, z + 1.0, x + 15.2, z + 2.0, 1, r, C(0x3a2418)); box(x + 15.2, 0, z + 0.2, x + 15.9, 1.9, z + 1.6, 0x3a2418, true, 'iwood'); builder.box('flat2', x + 15.0, 1.6, z + 3.0, x + 15.02, 2.4, z + 3.8, { col: C(0x1a3a8a) });
  // the evidence board, lockers, coffee station
  wb('flat', 'x', x + 1.0, x + 6.0, z, 1.0, 2.4, 1, 0.03, C(0xf4f4f0, 1.2)); for (let k = 0; k < 10; k++) { const px = x + 1.2 + (k % 5) * 0.95, py = 1.15 + Math.floor(k / 5) * 0.62; wq('flat', 'x', px, px + 0.5, z, py, py + 0.45, 1, C(r.pick([0xe8e4d8, 0x8a7a6a, 0xd8c8a8])), 0.035); }
  for (let k = 0; k < 6; k++) builder.beam('flat', x + 1.4 + r.range(0, 4), r.range(1.3, 2.2), z + 0.04, x + 1.4 + r.range(0, 4), r.range(1.3, 2.2), z + 0.04, 0.006, C(0xd81c1c, 1.3));
  lockers('z', z + 0.5, z + 3.4, x, 1); table(x + 6.6, z + 0.25, x + 8.6, z + 0.85, 0.92, C(0x5a5a5e), C(0x3a3a3e)); box(x + 6.8, 0.92, z + 0.35, x + 7.2, 1.3, z + 0.7, 0x1c1c1e, false); for (let k = 0; k < 4; k++) builder.cyl('flat', x + 7.5 + k * 0.2, z + 0.5, 0.045, 0.04, 0.92, 1.02, 8, C(0xf0f0f0)); cooler(x + 9.0, z + 0.4);
  box(x + 0.3, 0, z + 9.0, x + 0.9, 0.45, z + 11.6, 0x4a5a6a); for (let k = 0; k < 3; k++) filing(x + 15.6, z + 6 + k * 0.7, -Math.PI / 2);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) panel(x + 2.8 + i * 4.2, z + 4 + j * 4, h - 0.02, 1.2, 0.6, [2.0, 2.1, 2.3], 0.7);
  win('x', x + 2, x + 5, z + d, 1.1, 2.4, -1, 3, { blinds: 0.5 }); win('x', x + 11, x + 14, z + d, 1.1, 2.4, -1, 3, { blinds: 0.5 }); win('z', z + 6, z + 9, x + w, 1.1, 2.4, -1, 3, { blinds: 0.4 });
  clock('x', x + 9.6, z, 2.7, 1); plant(x + 10.2, z + 11.3, 1.0, C(0x6a6e74));
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { desk: { x: x + 2.0, z: z + 5.6 }, board: { x: x + 3.5, z: z + 1.2 }, captain: { x: x + 14.0, z: z + 2.8 }, coffee: { x: x + 7.6, z: z + 1.4 } }, npcs: [{ x: x + 2.0, z: z + 2.95, yaw: 0, kind: 'cop', anim: 'sit', role: 'cop', faction: 'police', weapon: 'pistol' }, { x: x + 9.2, z: z + 6.35, yaw: 0, kind: 'cop', anim: 'sit', role: 'cop', faction: 'police', weapon: 'pistol' }, { x: x + 7.6, z: z + 1.4, yaw: 0, kind: 'cop', anim: 'phone', role: 'cop', faction: 'police', weapon: 'pistol' }], lights: [[x + 8, 3.1, z + 6, 0xe8f0ff, 40]], tint: 0xe8f0ff, level: 1.1, noWeapons: true, amb: [0.56, 0.58, 0.62] };
}
function wardRoom(x, z, r) {
  const w = 14, d = 9, h = 3.2;
  room(x, z, w, d, h, 'itile', 0xc8d4d0, 0xe0ece8, 0xf0f0f0, 1.6, { wall: 'iplaster', wallS: 3, ceil: 'iceil', ceilS: 1.2 });
  wainscot(x, z, w, d, 0x9ac8c0, 0xe8e8e8, 0.9);
  const beds = [];
  for (const [bx, bz, head] of [[0.3, 1.2, 'w'], [0.3, 5.0, 'w'], [11.4, 1.2, 'e'], [11.4, 5.0, 'e']]) {
    const X0 = x + bx, Z0 = z + bz; bed(X0, Z0, X0 + 2.3, Z0 + 1.0, head, C(0xb8bcc2), C(0xf4f8f8), C(0x8ab8c8)); beds.push({ x: X0 + 1.15, z: Z0 + 0.5 });
    const mx = head === 'w' ? X0 - 0.0 + 0.15 : X0 + 2.15; rb('flat', mx, Z0 - 0.2, 0, 0, 0, 0.2, 0.08, 1.3, 1.62, C(0x1c1c20)); rb('neon', mx, Z0 - 0.2, 0, 0, 0.082, 0.17, 0.002, 1.33, 1.59, [0.3, 1.4, 0.6]);
    builder.cyl('shiny', X0 + (head === 'w' ? 2.6 : -0.3), Z0 + 0.1, 0.02, 0.02, 0, 1.95, 6, [0.9, 0.9, 0.95]); box(X0 + (head === 'w' ? 2.5 : -0.4), 1.6, Z0 + 0.04, X0 + (head === 'w' ? 2.7 : -0.2), 1.9, Z0 + 0.16, 0xe8f4f8, false);
    const cxl = head === 'w' ? X0 + 2.7 : X0 - 0.4; for (let k = 0; k < 6; k++) builder.box('flat2', cxl + (k % 2) * 0.02, 0.35, Z0 - 0.5 + k * 0.33, cxl + 0.02 + (k % 2) * 0.02, h - 0.3, Z0 - 0.15 + k * 0.33, { col: C(0x9ac8d8), noTop: true });
    chair(X0 + 1.2, Z0 + 1.55, head === 'w' ? Math.PI : Math.PI, C(0x2a6a9a));
  }
  win('x', x + 2.0, x + 6.0, z, 1.0, 2.4, 1, 3, { blinds: 0.35 }); win('x', x + 8.0, x + 12.0, z, 1.0, 2.4, 1, 3, { blinds: 0.35 });
  box(x + 8.6, 0, z + 7.8, x + 10.8, 1.05, z + 8.5, 0xe8e8e8); monitor(x + 9.3, 1.05, z + 8.3, Math.PI); box(x + 10.0, 1.05, z + 7.9, x + 10.6, 1.25, z + 8.4, 0x2a6a9a, false);
  rb('flat', x + 4.6, z + 7.9, 0.3, 0, 0, 0.35, 0.25, 0.1, 0.95, C(0xc8ccd0)); for (let k = 0; k < 3; k++) rb('flat', x + 4.6, z + 7.9, 0.3, 0, 0.252, 0.32, 0.002, 0.2 + k * 0.25, 0.4 + k * 0.25, C(0xe8e8e8));
  for (let i = 0; i < 3; i++) panel(x + 3 + i * 4, z + 4.5, h - 0.02, 1.2, 0.6, [2.3, 2.4, 2.4], 0.8);
  screen('x', x + 6.4, x + 7.6, z, 2.2, 2.85, 1, [0.6, 1.0, 1.4], r); clock('x', x + 13.0, z, 2.6, 1); plant(x + 13.4, z + 8.4, 0.9, C(0xe8e8e4));
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { bed1: beds[0], bed2: beds[1], bed3: beds[2], bed4: beds[3], station: { x: x + 9.7, z: z + 7.3 } }, npcs: [{ x: x + 9.7, z: z + 8.75, yaw: Math.PI, kind: 'medic', anim: 'idle', id: 'clerk' }, { x: x + 12.55, z: z + 1.7, yaw: -Math.PI / 2, kind: 'poor', anim: 'sit', y: 0.3 }], lights: [[x + 7, 2.9, z + 4.5, 0xf0fff8, 34]], tint: 0xf0fff8, level: 1.2, noWeapons: true, amb: [0.58, 0.62, 0.62] };
}
function penthouse(x, z, r) {
  const w = 20, d = 14, h = 3.8;
  room(x, z, w, d, h, 'imarble', 0x4a4a50, 0x2a2e36, 0x14161a, 3, { wall: 'iwood', wallS: 2.5, ceil: 'flat' });
  // glass on two sides with the city at their feet
  wq('winview', 'x', x + 0.5, x + w - 0.5, z, 0.05, h - 0.1, 1, [1, 1, 1], 0.015, [0.3, 0.18, 0.3 + (w - 1) / 32, 0.18 + h * 0.14]);
  wq('winview', 'z', z + 0.5, z + d - 3, x + w, 0.05, h - 0.1, -1, [1, 1, 1], 0.015, [0.0, 0.18, (d - 3.5) / 32, 0.18 + h * 0.14]);
  for (let k = 0; k <= 10; k++) wb('flat', 'x', x + 0.5 + k * (w - 1) / 10 - 0.04, x + 0.5 + k * (w - 1) / 10 + 0.04, z, 0, h, 1, 0.1, C(0x1c1e22));
  for (let k = 0; k <= 5; k++) wb('flat', 'z', z + 0.5 + k * (d - 3.5) / 5 - 0.04, z + 0.5 + k * (d - 3.5) / 5 + 0.04, x + w, 0, h, -1, 0.1, C(0x1c1e22));
  bakeL.push([x + 10, 2.0, z + 1.0, 0x9ab0d0, 0.5, 7]);
  // Lang's desk on a rug, the conference table, the lounge, the bar, the harbour model under glass
  rug(x + 11, z + 2.6, x + 18, z + 7.6, C(0x3a3a40), C(0x8a7a5a));
  box(x + 13, 0, z + 4.2, x + 17, 0.76, z + 5.4, 0x14100c, true, 'iwood'); builder.box('shiny', x + 12.95, 0.76, z + 4.15, x + 17.05, 0.79, z + 5.45, { col: [0.2, 0.18, 0.16] });
  monitor(x + 14.2, 0.79, z + 4.5, Math.PI, [1.3, 1.3, 1.2]); monitor(x + 15.8, 0.79, z + 4.5, Math.PI, [0.7, 1.1, 1.6]); tableLamp(x + 16.7, 0.79, z + 5.1, [2.2, 1.8, 1.2]);
  officeChair(x + 15, z + 3.6, 0, C(0x1c1c1e)); chair(x + 14.2, z + 6.2, Math.PI, C(0x8a7a6a)); chair(x + 15.8, z + 6.2, Math.PI, C(0x8a7a6a));
  table(x + 2.5, z + 3.0, x + 7.5, z + 5.0, 0.76, C(0x14100c), C(0x2a2a2e), 'iwood'); for (let k = 0; k < 5; k++) { officeChair(x + 3 + k * 1.05, z + 2.5, Math.PI, C(0x2a2a2e)); officeChair(x + 3 + k * 1.05, z + 5.5, 0, C(0x2a2a2e)); }
  screen('z', z + 2.6, z + 5.4, x, 1.1, 2.6, 1, [0.6, 1.0, 1.4], r);
  sofa(x + 4.5, z + 10.4, Math.PI, 3.0, C(0xd8d0c0)); sofa(x + 2.2, z + 8.6, Math.PI / 2, 2.2, C(0xd8d0c0)); box(x + 3.6, 0, z + 8.2, x + 5.4, 0.4, z + 9.4, 0x1c1c1e, true); rug(x + 1.6, z + 7.4, x + 6.6, z + 11.4, C(0xc8c0b0));
  counter(x + 13.5, z + 12.2, x + 17.0, z + 13.0, 0x14100c, 0x2a2a2e, 'iwood'); for (let k = 0; k < 2; k++) { wb('flat', 'x', x + 13.5, x + 17, z + d, 1.3 + k * 0.42, 1.33 + k * 0.42, -1, 0.26, C(0x1c1c1e), false, 0.08); goods('x', x + 13.6, x + 16.9, z + d - 0.08, -1, 1.33 + k * 0.42, 0.26, 'bottles', r); } glow(x + 13.6, 1.28, z + d - 0.3, x + 16.9, 1.3, z + d - 0.28, [2.6, 1.8, 1.0]);
  box(x + 8.6, 0, z + 7.6, x + 11.4, 0.9, z + 9.6, 0x1c1c1e, true); builder.box('flat', x + 8.7, 0.9, z + 7.7, x + 11.3, 0.93, z + 9.5, { col: C(0x5a8aa8) }); for (let k = 0; k < 12; k++) { const bx = x + 8.9 + (k % 4) * 0.6, bz = z + 7.9 + Math.floor(k / 4) * 0.55, bh = 0.08 + ((k * 7) % 5) * 0.08; builder.box('flat', bx, 0.93, bz, bx + 0.3, 0.93 + bh, bz + 0.3, { col: C(0xf0f0ec) }); }
  builder.box('shiny', x + 8.6, 0.93, z + 7.6, x + 11.4, 1.4, z + 7.62, { col: [0.6, 0.7, 0.75] });
  wb('flat', 'z', z + d - 2.8, z + d - 0.4, x + w, 1.6, 2.6, -1, 0.05, C(0x0a0c10)); sign('MERIDIAN', 'z', z + d - 2.7, z + d - 0.5, x + w, 1.85, -1, null);
  for (const [px, pz] of [[0.8, 13.2], [19.2, 13.2], [8.0, 0.9]]) plant(x + px, z + pz, 1.3, C(0x1c1c1e));
  rb('shiny', x + 18.4, z + 10.6, 0.6, 0, 0, 0.25, 0.25, 0, 1.6, [0.6, 0.55, 0.45]); builder.cyl('shiny', x + 18.4, z + 10.6, 0.45, 0.1, 1.6, 2.3, 8, [1.1, 0.88, 0.45]);
  for (const [px, pz] of [[5, 4], [15, 5], [4.5, 9.5], [15.2, 12.6], [10, 8.6]]) panel(x + px, z + pz, h - 0.02, 0.4, 0.4, [2.4, 2.1, 1.7], 0.8);
  for (let k = 0; k < 4; k++) builder.box('neon', x + 1 + k * 4.6, h - 0.06, z + 0.6, x + 4.6 + k * 4.6, h - 0.02, z + 0.66, { col: [1.2, 1.0, 0.8] });
  return { x0: x, z0: z, w, d, h, spawn: S(x, z, w, d), spots: { desk: { x: x + 15, z: z + 3.6 }, visitor: { x: x + 15, z: z + 6.8 }, window: { x: x + 10, z: z + 1.2 }, sofa: { x: x + 4.5, z: z + 10.1 }, model: { x: x + 10, z: z + 10.2 } }, npcs: [], lights: [[x + 15, 3.4, z + 5, 0xfff0dc, 30], [x + 5, 3.4, z + 4, 0xfff4e8, 26], [x + 10, 3.4, z + 10, 0xffe8cc, 24]], tint: 0xfff0e0, level: 0.9, amb: [0.44, 0.44, 0.46] };
}

function define() {
  def('diner', 'diner', (x, z, r) => dinerRoom(x, z, r, false));
  def('safehouse', 'safehouse', safehouseRoom);
  // ---- retail rooms (the shop worker owns these; kept as they were)
  slot = retail(slot);
  def('hospital', 'hospital', (x, z, r) => hospitalRoom(x, z, r, false));
  def('police', 'police', (x, z, r) => policeRoom(x, z, r, false));
  def('club', 'club', (x, z, r) => clubRoom(x, z, r, false));
  def('bar', 'bar', barRoom);
  def('office', 'office', newsroom);
  def('meridian', 'meridian', meridianAtrium);
  slot = retail2(slot);
  // variants of the shared kinds
  def('cafe', 'diner', (x, z, r) => dinerRoom(x, z, r, true));
  def('lotus', 'club', (x, z, r) => clubRoom(x, z, r, true));
  def('clinic', 'hospital', (x, z, r) => hospitalRoom(x, z, r, true));
  def('precinct', 'police', (x, z, r) => policeRoom(x, z, r, true));
  def('beachpatrol', 'police', (x, z, r) => policeRoom(x, z, r, false, 'PVPD BEACH PATROL'));
  def('eastbrookpd', 'police', (x, z, r) => policeRoom(x, z, r, false, 'PVPD EASTBROOK'));
  def('brennan', 'hospital', (x, z, r) => hospitalRoom(x, z, r, false, 'ST. BRENNAN MEDICAL'));
  def('loft', 'safehouse', loftRoom);
  def('condo', 'safehouse', condoRoom);
  def('villa', 'safehouse', villaRoom);
  // story rooms
  def('apartment', 'apartment', rosaApartment);
  def('vip', 'vip', vipRoom);
  def('backroom', 'backroom', backRoom);
  def('interrogation', 'interrogation', interrogationRoom);
  def('bullpen', 'bullpen', bullpen);
  def('ward', 'ward', wardRoom);
  def('penthouse', 'penthouse', penthouse);
}
// the gun shop, clothing store and 24/7 (unchanged layouts)
function retail(s) {
  const next = () => ({ x: INTERIOR_X + (s % 6) * 140, z: 400 + Math.floor(s++ / 6) * 140 });
  const reg = (key) => { const t = T[key]; t.key = key; t.kind = key; t.builder = builder; t.bakeL = bakeL; t.R = R0; t.amb = [0.62, 0.62, 0.6]; };
  builder = new Builder(); bakeL = []; R0 = null;
  // ---- gun shop
  { const { x, z } = next(), w = 10, d = 8, h = 3.2; room(x, z, w, d, h, 'concrete', 0x8a8a84, 0x55504a);
    counter(x + 1, z + 2.4, x + 9, z + 3.1, 0x2a2c30); for (let i = 0; i < 7; i++) box(x + 1.2 + i * 1.15, 1.2 + (i % 2) * 0.5, z + 0.05, x + 2.1 + i * 1.15, 1.34 + (i % 2) * 0.5, z + 0.14, 0x101012, false);
    for (let i = 0; i < 5; i++) box(x + 1.4 + i * 1.6, 2.3, z + 0.05, x + 2.5 + i * 1.6, 2.42, z + 0.14, 0x3a2a1c, false);
    box(x + 0.3, 0, z + 5, x + 1.3, 1, z + 6, 0x4a5a3a); box(x + 8.6, 0, z + 5.5, x + 9.6, 0.9, z + 6.5, 0x4a5a3a); glow(x + 3.5, 2.6, z + 3.2, x + 6.5, 2.9, z + 3.25, [3, 1.6, 0.3]); panel(x + 5, z + 5, h - 0.02, 2, 0.4);
    T.gunshop = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { counter: { x: x + 5, z: z + 4.1 } }, npcs: [{ x: x + 5, z: z + 1.5, yaw: 0, kind: 'poor', anim: 'idle', id: 'clerk', look: { hat: 0x3a4a2a } }], lights: [[x + 5, 2.9, z + 5, 0xfff0d0, 30]], tint: 0xf0e8d8, level: 0.9, noWeapons: true }; }
  reg('gunshop');
  builder = new Builder(); bakeL = []; R0 = null;
  // ---- clothing
  { const { x, z } = next(), w = 12, d = 9, h = 3.4; room(x, z, w, d, h, 'wood', 0xc8b8a0, 0xe8e4dc, 0xe8e8e8);
    const cols = [0xc83a32, 0x2a6a8a, 0x1c1c22, 0xd8a028, 0xf0f0f0, 0x7a3a8a, 0x2f8a52, 0x3a2a1c];
    for (const rx of [1, 4.2, 7.4]) { box(x + rx, 1.5, z + 1, x + rx + 0.08, 1.58, z + 5, 0xb8bcc2, false); for (let k = 0; k < 9; k++) box(x + rx - 0.25, 0.7, z + 1.1 + k * 0.42, x + rx + 0.3, 1.5, z + 1.36 + k * 0.42, pick(cols), false); box(x + rx - 0.05, 0, z + 0.95, x + rx + 0.13, 1.5, z + 1.05, 0xb8bcc2); box(x + rx - 0.05, 0, z + 4.95, x + rx + 0.13, 1.5, z + 5.05, 0xb8bcc2); }
    counter(x + 9.4, z + 1.5, x + 10.2, z + 4.5, 0xe8e4dc); box(x + 0.2, 0, z + 6.5, x + 1.2, 2.1, z + 8.6, 0x2a2c30); glow(x + 0.25, 0.3, z + 6.7, x + 0.3, 2.0, z + 8.4, [1.4, 1.5, 1.7]); for (let i = 0; i < 3; i++) panel(x + 2 + i * 4, z + 4.5, h - 0.02, 1.6, 0.6, [2.1, 2.0, 1.9]);
    T.clothes = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { counter: { x: x + 8.6, z: z + 3 } }, npcs: [{ x: x + 10.8, z: z + 3, yaw: -Math.PI / 2, kind: 'club', anim: 'idle', id: 'clerk' }], lights: [[x + 6, 3.1, z + 4.5, 0xffffff, 34]], tint: 0xffffff, level: 1.2, noWeapons: false }; }
  reg('clothes');
  builder = new Builder(); bakeL = []; R0 = null;
  // ---- 24/7 store
  { const { x, z } = next(), w = 12, d = 9, h = 3.2; room(x, z, w, d, h, 'concrete', 0xd8d8d0, 0xe8e8e0, 0xe0e0e0);
    const cols = [0xc83a32, 0xf0c828, 0x2a6a8a, 0x2f8a52, 0xd86a28, 0xf0f0f0];
    for (const sx of [1.5, 4.5, 7.5]) { box(x + sx, 0, z + 1.5, x + sx + 0.9, 1.6, z + 6, 0xd0d0cc); for (let k = 0; k < 8; k++) for (const yy of [0.5, 1.0, 1.45]) builder.box('flat', x + sx - 0.02, yy, z + 1.6 + k * 0.54, x + sx + 0.92, yy + 0.28, z + 2.0 + k * 0.54, { col: C(pick(cols)), noTop: false }); }
    glow(x + 0.05, 0.3, z + 0.5, x + 0.12, 2.2, z + 6.5, [0.5, 1.7, 2.2]); box(x + 0.12, 0, z + 0.4, x + 0.5, 2.3, z + 6.6, 0xc8ccd0);
    counter(x + 9.6, z + 5.2, x + 11.6, z + 6, 0x2f8f5a); box(x + 10.2, 1.12, z + 5.3, x + 10.7, 1.45, z + 5.8, 0x2a2c30, false); glow(x + 9.6, 2.5, z + 6.02, x + 11.6, 2.9, z + 6.06, [0.4, 2.4, 0.8]); for (let i = 0; i < 3; i++) panel(x + 2 + i * 4, z + 4, h - 0.02, 2.4, 0.4, [2.2, 2.3, 2.4]);
    T.store = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { counter: { x: x + 10.6, z: z + 6.9 } }, npcs: [{ x: x + 10.6, z: z + 4.4, yaw: 0, kind: 'civ', anim: 'idle', id: 'clerk' }], lights: [[x + 6, 3, z + 4, 0xf0f6ff, 36]], tint: 0xf4f8ff, level: 1.25 }; }
  reg('store');
  return s;
}
// the car showroom (unchanged layout)
function retail2(s) {
  const next = () => ({ x: INTERIOR_X + (s % 6) * 140, z: 400 + Math.floor(s++ / 6) * 140 });
  const reg = (key) => { const t = T[key]; t.key = key; t.kind = key; t.builder = builder; t.bakeL = bakeL; t.R = R0; t.amb = [0.62, 0.62, 0.6]; };
  builder = new Builder(); bakeL = []; R0 = null;
  // ---- car showroom
  { const { x, z } = next(), w = 24, d = 16, h = 5; room(x, z, w, d, h, 'concrete', 0xe8e8ec, 0xf0f0f0, 0xe8e8e8, 3);
    counter(x + 19.5, z + 2, x + 22.5, z + 2.8, 0x101014); glow(x + 8, 3.6, z + 0.04, x + 16, 4.4, z + 0.09, [3, 0.5, 0.4]);
    for (const [px, pz] of [[5, 5], [12, 5], [5, 11], [12, 11], [19, 9]]) panel(x + px, z + pz, h - 0.02, 3, 1.2, [2.4, 2.4, 2.5]);
    for (const [px, pz] of [[5, 5], [12, 5], [8.5, 11]]) builder.cyl('flat', x + px, z + pz, 3.4, 3.4, 0, 0.06, 20, C(0x2a2c30));
    T.dealer = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { counter: { x: x + 21, z: z + 3.9 }, cars: [{ x: x + 5, z: z + 5, yaw: 0.6 }, { x: x + 12, z: z + 5, yaw: -0.6 }, { x: x + 8.5, z: z + 11, yaw: 1.2 }] }, npcs: [{ x: x + 21, z: z + 1.4, yaw: 0, kind: 'suit', anim: 'idle', id: 'clerk' }], lights: [[x + 9, 4.6, z + 8, 0xffffff, 120], [x + 20, 4.4, z + 6, 0xffffff, 60]], tint: 0xffffff, level: 1.3, noWeapons: true }; }
  reg('dealer');
  return s;
}

export class Interiors {
  constructor(scene) {
    const X = makeInteriorTextures(), q = G.quality, hq = q.level >= 1;
    const mk = (map, nrm, rough = 0.8, k = 1) => { const m = hq ? new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: rough, metalness: 0, ...(nrm ? { normalMap: nrm, normalScale: new THREE.Vector2(k, k) } : {}) }) : new THREE.MeshLambertMaterial({ vertexColors: true, map }); m.userData.noShadow = true; return m; };
    MATS.itile = mk(X.tile, X.tile.userData.normal, 0.3, 0.6); MATS.ichecker = mk(X.checker, X.checker.userData.normal, 0.28, 0.6); MATS.icarpet = mk(X.carpet, X.carpet.userData.normal, 0.95, 0.8);
    MATS.iplaster = mk(X.plaster, X.plaster.userData.normal, 0.9, 0.4); MATS.ipaper = mk(X.wallpaper, null, 0.85); MATS.iceil = mk(X.ceiling, X.ceiling.userData.normal, 0.95, 0.7);
    MATS.imarble = mk(X.marble, X.marble.userData.normal, 0.12, 0.3); MATS.iwood = mk(X.wood, X.wood.userData.normal, 0.5, 0.7); MATS.ibrick = mk(TEX.wall.brick.map, TEX.wall.brick.normal, 0.92, 1.0);
    MATS.winview = new THREE.MeshBasicMaterial({ map: X.viewDay }); MATS.winsea = new THREE.MeshBasicMaterial({ map: X.seaDay });
    for (const k of ['winview', 'winsea']) { MATS[k].userData.noShadow = true; MATS[k].userData.noReceive = true; }
    MATS.winlight = MATS.winlight || new THREE.MeshBasicMaterial({ color: 0xcfe0f4 }); MATS.winlight.userData.noShadow = true; MATS.winlight.userData.noReceive = true;
    this.X = X;
    define();
    const t0 = performance.now(); let tris = 0;
    this.groups = {};
    const root = new THREE.Group(); root.name = 'interiors'; scene.add(root);
    for (const key in T) {
      const t = T[key];
      if (t.builder && !t.built) {
        const same = Object.values(T).filter((o) => o.builder === t.builder);
        bake(t.builder, t.R || { x0: t.x0, z0: t.z0, x1: t.x0 + t.w, z1: t.z0 + t.d, y0: 0, y1: t.h }, [...(t.bakeL || []), ...t.lights.map((l) => [l[0], l[1], l[2], l[3], 0.45, 6])], t.amb || [0.55, 0.55, 0.55]);
        const g = new THREE.Group(); g.name = 'room ' + key; t.builder.build(MATS, g, { noShadow: true }); g.visible = false; root.add(g);
        for (const m of g.children) tris += m.geometry.index.count / 3;
        for (const o of same) { o.group = g; o.built = true; }
      }
      this.groups[key] = t.group;
    }
    // heist & side-story sets (interiors_heist.js): one shared builder, always drawn; the missions move the player there directly
    builder = new Builder(); bakeL = []; R0 = null;
    defineHeistInteriors({ builder, T, C, room, box, glow, panel, counter, wainscot, win, picture, scene });
    { const hg = new THREE.Group(); hg.name = 'heist sets'; builder.build(MATS, hg, { noShadow: true }); root.add(hg); for (const m of hg.children) tris += m.geometry.index.count / 3; }
    if (typeof window !== 'undefined' && window.__TEST) console.log('[t] interiors ' + (performance.now() - t0).toFixed(0) + ' ms, ' + Object.keys(T).length + ' rooms, ' + tris + ' tris');
    this.T = T; this.cur = null; this.npcs = []; this.vehicles = []; this.doors = [];
    this.lights = []; for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffffff, 0, 34, 1.6); scene.add(l); this.lights.push(l); }
    this._doors();
  }
  _doors() {
    const TYPE = { diner: 'food', safehouse: 'safe', gunshop: 'gun', clothes: 'clothes', store: 'store', hospital: 'hospital', police: 'police', club: 'club', bar: 'food', office: null, dealer: 'car', meridian: null };
    const COL = { diner: 0xffd9a0, safehouse: 0x6fd08c, gunshop: 0xffb03d, clothes: 0xff7ab8, store: 0x8fd0ff, hospital: 0xff5a5a, police: 0x5a9bff, club: 0xff5af0, bar: 0xffc98a, office: 0xd0d0d0, dealer: 0xff5a4a };
    for (const id in POI) {
      const p = POI[id]; if (!p.kind || p.kind === 'meridian') continue;
      const kind = p.kind, safe = kind === 'safehouse';
      G.markers.add({ x: p.front.x, z: p.front.z, r: 1.5, color: COL[kind] || 0xffffff, style: 'door', poi: p,
        when: () => !G.player.interior && G.mode === 'play',
        prompt: () => safe && !G.economy.owns(id) ? `Buy ${G.economy.PROPS[id].name} — $${G.economy.PROPS[id].price.toLocaleString()}` : G.shops && G.shops.handles(id) ? G.shops.frontPrompt(id) : 'Enter ' + titleCase(p.name),
        onUse: () => { if (G.shops && G.shops.handles(id)) { G.shops.useFront(G.shops.poiShop(id)); return; } if (safe && !G.economy.owns(id)) { G.economy.offerProperty(id); return; } if (G.police.level >= 2 && !safe) { G.hud.help('Not with the cops on your tail. <b>Lose the heat</b> first.', 3); return; } if (kind === 'gunshop' && !G.economy.flags.gunshop) { G.hud.help('"Members only, pal." Jax in Ironside might vouch for you.', 4); return; } this.enterFade(kind, p); },
        blip: TYPE[kind] ? { type: TYPE[kind], color: safe ? undefined : undefined } : null, safeId: safe ? id : null });
    }
  }
  // which room a place uses: its own variant when it has one, else the shared room for the kind
  templateFor(kind, poi) { const v = poi && VARIANT[poi.id]; return v && T[v] && T[v].kind === kind ? T[v] : T[kind]; }
  enterFade(kind, poi) { const P = G.player; if (P.controlLocked) return;
    { const e = G.inworld && poiEntry(kind, poi); if (e && planPoi(e) && !e.story) { const s = G.inworld.ensure(poiProvider, e); if (s) { for (const d of s.doors) { d.locked = false; d.unlockT = G.time; } if (G.audio) G.audio.play('door', 0.5); return; } } } P.controlLocked = true; G.hud.fade(1, 0.3, () => { this.enter(kind, poi); P.controlLocked = false; G.hud.fade(0, 0.45); }); if (G.audio) G.audio.play('door', 0.6); }
  enter(kind, poi, silent = false) {
    const t = this.templateFor(kind, poi), P = G.player; if (!t) return null;
    if (G.inworld && t.group) { const e = poiEntry(kind, poi); if (e && planPoi(e)) { const I = this._enterInPlace(e, kind, poi, silent); if (I) return I; } }
    if (G.shops && G.shops.cur) G.shops.leave(true, true);
    if (G.buildings && G.buildings.cur) G.buildings.leave(true, true);
    if (this.cur) this.leave(true, true);
    if (P.inVehicle) P.leaveVehicle(true);
    const I = this.cur = { id: kind, variant: t.key, poi, name: titleCase(poi.name || ''), x0: t.x0, z0: t.z0, w: t.w, d: t.d, exitX: poi.front.x + poi.dir.x * 1.2, exitZ: poi.front.z + poi.dir.z * 1.2, exitYaw: poi.faceYaw, noWeapons: !!t.noWeapons, t, discoT: 0 };
    I.toWorld = (lx, lz) => ({ x: t.x0 + lx, z: t.z0 + lz }); I.at = (lx, lz) => [t.x0 + lx, t.z0 + lz]; I.p = I.toWorld; I.p3 = (lx, y, lz) => ({ x: t.x0 + lx, y, z: t.z0 + lz }); I.yaw = (a) => a; I.y0 = 0; I.spots = t.spots; // the room far away: its own offsets are world offsets
    if (t.group) t.group.visible = true;
    P.interior = I; P.teleport(t.spawn.x, t.spawn.z, t.spawn.yaw, 0);
    G.sky.setInterior(true, t.tint, t.level);
    t.lights.forEach((l, i) => { const L = this.lights[i]; if (L) { L.position.set(l[0], l[1], l[2]); L.color.setHex(l[3]); L.intensity = l[4] * 0.4; L.userData.base = l[4] * 0.4; L.userData.hex = l[3]; } });
    for (let i = t.lights.length; i < 3; i++) this.lights[i].intensity = 0;
    this._views(true);
    // staff and patrons
    const isRosa = poi.id === 'rosa';
    for (const n of t.npcs) {
      const look = randomLook(n.kind); if (n.look) Object.assign(look, n.look);
      if (n.id === 'clerk' && isRosa) Object.assign(look, { skin: 0xc68a5c, hair: 0x9a9a98, shirt: 0xf0e8d8, jacket: 0xc8463c, pants: 0x4a2a2a, female: true, longHair: false, height: 0.94, hat: 0 });
      const p = G.peds.spawn({ x: n.x, z: n.z, y: n.y || 0, yaw: n.yaw, kind: n.kind, look, role: n.role || 'civ', faction: n.faction || 'civ', weapon: n.weapon || 'fists', state: 'scripted', anim: n.anim, persist: true, health: 80 });
      p.ch.anim = n.anim; p.idleAnim = n.anim; p.interiorId = n.id; p.homeY = n.y || 0; p.y = p.homeY; this.npcs.push(p);
      if (n.id === 'clerk') I.clerk = p;
    }
    if (kind === 'dealer') G.economy.stockShowroom(t.spots.cars, this.vehicles);
    if (G.audio) G.audio.setMusic(t.music || 'off');
    G.markers.add(I.exitM = { x: t.x0 + t.w / 2, z: t.z0 + t.d - 0.45, y: 0, r: 0.8, style: 'door', color: 0x6fd08c, auto: true, onEnter: () => { if (!G.missions.active || !t.restricted) this.leaveFade(); } });
    I.markers = G.economy.interiorMarkers(kind, I, t) || [];
    if (!silent && G.missions) G.missions.emit('enterInterior', I);
    return I;
  }
  leaveFade() { const P = G.player; if (P.controlLocked) return; if (this.cur && this.cur.shell) { this.leave(); return; } P.controlLocked = true; G.hud.fade(1, 0.3, () => { this.leave(); P.controlLocked = false; G.hud.fade(0, 0.45); }); if (G.audio) G.audio.play('door', 0.6); }
  leave(force = false, keepPos = false) {
    const I = this.cur, P = G.player; if (I && I.shell) { this._leaveInPlace(I, keepPos); return; }
    if (!I) { if (G.shops && G.shops.cur) G.shops.leave(force, keepPos); else if (G.buildings && G.buildings.cur) G.buildings.leave(force, keepPos); else if (G.garage && G.garage.cur) G.garage.forceLeave(keepPos); else if (G.modshops && G.modshops.S) G.modshops.forceLeave(keepPos); return; }
    for (const p of this.npcs) if (!p.removed) G.peds.remove(p); this.npcs.length = 0;
    for (const v of this.vehicles) if (!v.removed) G.vehicles.removeVehicle(v); this.vehicles.length = 0;
    G.markers.remove(I.exitM); for (const m of I.markers) G.markers.remove(m);
    for (const p of G.peds.list.slice()) if (p.x > 3000 && !p.vehicle) { if (p.followPlayer) continue; G.peds.remove(p); }
    if (I.t.group) I.t.group.visible = false;
    this.cur = null; P.interior = null; G.sky.setInterior(false);
    for (const l of this.lights) l.intensity = 0;
    if (G.audio) G.audio.setMusic(P.inVehicle ? 'radio' : 'off');
    if (!keepPos) P.teleport(I.exitX, I.exitZ, I.exitYaw);
    void force;
  }
  // ---- the room in its own building (inpoi.js): the same room, turned to face the street, entered by walking in
  _enterInPlace(e, kind, poi, silent) {
    const s = G.inworld.ensure(poiProvider, e); if (!s) return null;
    const P = G.player, t = e.t, F = s.plan.F;
    if (G.shops && G.shops.cur) G.shops.leave(true, true); if (G.buildings && G.buildings.cur) G.buildings.leave(true, true);
    if (this.cur && this.cur.shell === s) return this.cur;
    if (this.cur) this.leave(true, true);
    if (P.inVehicle) P.leaveVehicle(true);
    const W = (x, z) => ({ x: F.X(x, z), z: F.Z(x, z) });
    const I = this.cur = { id: kind, variant: t.key, poi, name: titleCase(poi.name || ''), x0: t.x0, z0: t.z0, w: t.w, d: t.d, exitX: poi.front.x + poi.dir.x * 1.2, exitZ: poi.front.z + poi.dir.z * 1.2, exitYaw: poi.faceYaw, noWeapons: !!t.noWeapons, t, discoT: 0, inworld: true, shell: s, frame: F };
    // the room's own offsets (from its corner) in the world: positions, [x, z] for argument lists, 3D points, headings
    I.toWorld = (lx, lz) => W(t.x0 + lx, t.z0 + lz); I.at = (lx, lz) => { const q = I.toWorld(lx, lz); return [q.x, q.z]; }; I.p = (lx, lz) => I.toWorld(lx, lz);
    I.p3 = (lx, y, lz) => { const q = I.toWorld(lx, lz); return { x: q.x, y: y + F.dy, z: q.z }; }; I.yaw = (a) => a + F.th; I.y0 = F.dy;
    const sp = (o) => (o && typeof o.x === 'number' && typeof o.z === 'number' ? { ...o, ...W(o.x, o.z), ...(typeof o.yaw === 'number' ? { yaw: o.yaw + F.th } : {}), y: (o.y || 0) + F.dy } : o);
    I.spots = {}; for (const k in t.spots || {}) { const v = t.spots[k]; I.spots[k] = Array.isArray(v) ? v.map(sp) : sp(v); }
    P.interior = I; G.inworld.inside = s;
    if (silent) { const q = W(t.spawn.x, t.spawn.z); P.teleport(q.x, q.z, t.spawn.yaw + F.th, F.dy); }
    t.lights.forEach((l, i) => { const L = this.lights[i]; if (L) { const q = W(l[0], l[2]); L.position.set(q.x, l[1] + F.dy, q.z); L.color.setHex(l[3]); L.intensity = l[4] * 0.4; L.userData.base = l[4] * 0.4; L.userData.hex = l[3]; } });
    for (let i = t.lights.length; i < 3; i++) this.lights[i].intensity = 0;
    this._views(true);
    const isRosa = poi.id === 'rosa';
    for (const n of t.npcs) {
      const look = randomLook(n.kind); if (n.look) Object.assign(look, n.look);
      if (n.id === 'clerk' && isRosa) Object.assign(look, { skin: 0xc68a5c, hair: 0x9a9a98, shirt: 0xf0e8d8, jacket: 0xc8463c, pants: 0x4a2a2a, female: true, longHair: false, height: 0.94, hat: 0 });
      const q = W(n.x, n.z), p = G.peds.spawn({ x: q.x, z: q.z, y: (n.y || 0) + F.dy, yaw: n.yaw + F.th, kind: n.kind, look, role: n.role || 'civ', faction: n.faction || 'civ', weapon: n.weapon || 'fists', state: 'scripted', anim: n.anim, persist: true, health: 80 });
      p.ch.anim = n.anim; p.idleAnim = n.anim; p.interiorId = n.id; p.homeY = (n.y || 0) + F.dy; p.y = p.homeY; this.npcs.push(p);
      if (n.id === 'clerk') I.clerk = p;
    }
    if (G.audio) G.audio.setMusic(t.music || 'off');
    I.markers = G.economy.interiorMarkers(kind, I, { ...t, spots: I.spots }) || [];
    if (!silent && G.missions) G.missions.emit('enterInterior', I);
    return I;
  }
  _leaveInPlace(I, keepPos) {
    const P = G.player, s = I.shell, was = P.interior === I;
    for (const p of this.npcs) if (!p.removed) G.peds.remove(p); this.npcs.length = 0;
    for (const v of this.vehicles) if (!v.removed) G.vehicles.removeVehicle(v); this.vehicles.length = 0;
    for (const m of I.markers || []) G.markers.remove(m);
    this.cur = null; if (was) P.interior = null; for (const l of this.lights) l.intensity = 0;
    if (G.inworld.inside === s) G.inworld.inside = null;
    if (G.audio && was) G.audio.setMusic(P.inVehicle ? 'radio' : 'off');
    if (was && !keepPos) P.teleport(I.exitX, I.exitZ, I.exitYaw);
    if (s.e.story && !s.dead) G.inworld.unload(s, true); // the story's room upstairs goes once its scene is over
  }
  // walking in and out of a place's room
  inplaceInside(s, on) {
    if (on) { if (!(this.cur && this.cur.shell === s)) this._enterInPlace(s.e, s.e.kind, s.e.poi, false); return; }
    if (this.cur && this.cur.shell === s && !(G.missions && G.missions.active && this.cur.t.restricted)) this.leave(true, true);
  }
  // window views follow the clock outside: a day picture, a night picture, dimmed through dusk and cloud
  _views(force) {
    if (!G.sky) return;
    const dl = Math.max(0, Math.min(1, G.sky.daylight ?? 1)), cl = G.sky.w ? (G.sky.w.cloud || 0) : 0, night = dl < 0.3;
    if (force || night !== this._night) { this._night = night; MATS.winview.map = night ? this.X.viewNight : this.X.viewDay; MATS.winsea.map = night ? this.X.seaNight : this.X.seaDay; }
    const k = night ? 0.55 + 0.45 * (1 - dl / 0.3) : 0.55 + 0.6 * dl * (1 - cl * 0.35);
    MATS.winview.color.setScalar(k); MATS.winsea.color.setScalar(k);
    if (MATS.winlight) MATS.winlight.color.setRGB(0.035 + dl * (1.25 - cl * 0.35), 0.045 + dl * (1.35 - cl * 0.3), 0.08 + dl * (1.5 - cl * 0.2));
  }
  update(dt) {
    const mc = G.missions && G.missions.ctx; if (mc && mc._late) mc._late(dt); // cutscene staging runs after everyone has moved
    if (G.inworld) { this._lockT = (this._lockT || 0) - dt; if (this._lockT <= 0) { this._lockT = 0.5; for (const s of G.inworld.shells.values()) if (s.prov === poiProvider && s.ready && s.e.kind === 'safehouse') { const own = G.economy && G.economy.owns(s.e.poi.id); for (const d of s.doors) d.locked = !own && !(this.cur && this.cur.shell === s); } } }
    const I = this.cur; if (!I) return;
    this._views(false);
    // keep seated people at seat height, disco lights
    for (const p of this.npcs) { if (p.state === 'scripted' && !p.dead) { p.y = p.homeY; p.ch.y = p.homeY; } }
    if (I.t.disco) { I.discoT += dt; const b = (Math.sin(I.discoT * 13.0) > 0.3 ? 1.4 : 0.5); this.lights[0].intensity = this.lights[0].userData.base * b; this.lights[0].color.setHSL((I.discoT * 0.21) % 1, 1, 0.55); this.lights[1].color.setHSL((I.discoT * 0.13 + 0.5) % 1, 1, 0.55); }
    // alarmed staff
    if (I.clerk && !I.clerk.dead && I.clerk.state === 'scripted' && I.robbed) I.clerk.ch.anim = 'handsup';
  }
}
function titleCase(s) { return s.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/Pvpd/g, 'PVPD').replace(/'S/g, "'s").replace(/24\/7/, '24/7'); }
void dist2; void pick;
