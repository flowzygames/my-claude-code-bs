// Venue floors: what stands behind every shopfront the shop generator did not already furnish (restaurants, bookshops,
// florists, gyms, arcades, nail salons, offices, check cashing, banks, hotels, tower lobbies, cinemas, nightclubs, gas
// stations, car dealers). Each kind gets its own sales floor, its own back room and, where it has one, an annex built
// beside the shop (the bank's vault level, the hotel corridor and room, the office floor upstairs, the auditorium).
// Everything is laid out in shopint.js's local frame (+x across the shop, +z towards the street; the shop door is at z = D)
// and baked into the same pooled buffers. The specs venues.js needs (seats, staff posts, interaction points, areas) are
// collected in L.v in world coordinates. The animated pieces (club lights and dance floor, the vault gate and door,
// turnstile flaps, the cinema screen) are pooled meshes created once and positioned per build.
import * as THREE from 'three';
import { G } from '../g.js';
import { SI, OX, OZ } from './shopint.js';
import { MATS } from './city.js';
import { VUV, getVenueAtlas } from './venueatlas.js';
import { UV } from './shopatlas.js';
import { WHITE } from './geo.js';
import { clamp } from '../util.js';
import { cuisineOf, officeType } from '../game/shopdata.js';

const C = (hex, m = 1.15) => SI.C(hex, m);
const TAU = Math.PI * 2;
const X = (x) => OX + x, Z = (z) => OZ + z;
// walls, floors, accents by kind (wall, floor, floor material, accent)
export const PAL = {
  restaurant: [0xd8c0a0, 0x7a5638, 'iwood', 0x7a2a1a], books: [0xe8dcc8, 0x6a4a30, 'iwood', 0x3a2a1a], florist: [0xeef0e4, 0xd8d4c8, 'itile', 0x3a6a3a],
  gym: [0xd8d8d4, 0x3a3a3e, 'concrete', 0xd84a2a], arcade: [0x1c1430, 0x3a2a5a, 'icarpet', 0x6a2aa8], salon: [0xf4e4ec, 0xf0eaec, 'itile', 0xd87aa8],
  office: [0xe8e8e4, 0x6a7078, 'icarpet', 0x2a4a6a], cashing: [0xd8d8c8, 0x9a9a90, 'concrete', 0x1a7a3a], bank: [0xe8e0d0, 0xe0d8c8, 'imarble', 0x14202a],
  hotel: [0xe8dcc4, 0xd8ccb8, 'imarble', 0x5a3a24], corporate: [0xe0e4e8, 0xd8dce0, 'imarble', 0x1a2a3a], cinema: [0x2a1418, 0x6a1a24, 'icarpet', 0x8a1a1a],
  club: [0x141018, 0x26222c, 'concrete', 0x2a1a3a], gas: [0xe8e8e0, 0xd8d8d0, 'concrete', 0xd8a028], dealer: [0xf0f0f0, 0xf0f0f2, 'imarble', 0x14141a],
};
const OWN_LIGHTS = new Set(['restaurant', 'club', 'cinema', 'arcade', 'hotel']);
export function ownLights(kind) { return OWN_LIGHTS.has(kind); }
export function noWindows(kind) { return kind === 'club' || kind === 'cinema' || kind === 'arcade'; }

let PASS = null; // the restaurant's kitchen hatch, decided with the partition
export function partitionGaps(kind, o) {
  PASS = null;
  if (kind !== 'restaurant' || o.cType !== 'back') return [];
  const CL = clamp(o.W * 0.42, 3.4, 5.4), c = o.left ? 0.95 + CL * 0.62 : o.W - 0.95 - CL * 0.62;
  PASS = { x0: c - 0.9, x1: c + 0.9 }; return [[PASS.x0, PASS.x1, 1.95, 1.05]];
}

// ---------------------------------------------------------------- small furniture
const vq = (glow, axis, a0, a1, y0, y1, at, n, uv, col = WHITE) => SI.wq(glow ? 'venueGlow' : 'venueAtlas', axis, a0, a1, y0, y1, at, n, uv, col);
function plant(x, z, s = 1) { SI.cyl('flat', x, z, 0.2 * s, 0.16 * s, 0, 0.42 * s, 8, 0x8a5a3a); for (let k = 0; k < 5; k++) { const a = k * 1.26 + s, r = 0.12 * s; SI.deco(x + Math.cos(a) * r - 0.1 * s, 0.42 * s, z + Math.sin(a) * r - 0.1 * s, x + Math.cos(a) * r + 0.1 * s, (0.8 + (k % 3) * 0.22) * s, z + Math.sin(a) * r + 0.1 * s, k % 2 ? 0x3a7a3a : 0x2f6a2a); } SI.addCol(x - 0.22 * s, z - 0.22 * s, x + 0.22 * s, z + 0.22 * s, 0, 0.9 * s); }
function pendant(x, z, H, rgb = [1.0, 0.82, 0.6], drop = 0.9, k = 0.42, rad = 2.8) { SI.deco(x - 0.006, H - drop, z - 0.006, x + 0.006, H, z + 0.006, 0x101010); SI.cyl('flat', x, z, 0.22, 0.06, H - drop - 0.2, H - drop, 10, 0x2a2420, false); SI.cyl('neon', x, z, 0.17, 0.17, H - drop - 0.215, H - drop - 0.2, 8, [rgb[0] * 1.6, rgb[1] * 1.4, rgb[2]]); SI.light(x, H - drop - 0.3, z, rgb, k, rad); }
function sofa(x, z, axis, len, n, col) { // a sofa against nothing: seat along axis, back on the -n side
  const d = 0.85, b = (a0, a1, u0, u1, y0, y1) => axis === 'x' ? SI.deco(a0, y0, Math.min(u0, u1), a1, y1, Math.max(u0, u1), col) : SI.deco(Math.min(u0, u1), y0, a0, Math.max(u0, u1), y1, a1, col);
  const c0 = axis === 'x' ? x : z, u = axis === 'x' ? z : x, a0 = c0 - len / 2, a1 = c0 + len / 2;
  b(a0, a1, u - n * d / 2, u + n * d / 2, 0.08, 0.45); b(a0, a1, u - n * d / 2, u - n * (d / 2 - 0.22), 0.45, 0.92); b(a0, a0 + 0.18, u - n * d / 2, u + n * d / 2, 0.45, 0.68); b(a1 - 0.18, a1, u - n * d / 2, u + n * d / 2, 0.45, 0.68);
  if (axis === 'x') SI.addCol(a0, Math.min(u - d / 2, u + d / 2), a1, Math.max(u - d / 2, u + d / 2), 0, 0.9); else SI.addCol(Math.min(u - d / 2, u + d / 2), a0, Math.max(u - d / 2, u + d / 2), a1, 0, 0.9);
  const out = []; const ns = Math.max(1, Math.floor(len / 0.75)); for (let i = 0; i < ns; i++) { const a = a0 + len * (i + 0.5) / ns, uu = u - n * 0.05; out.push(axis === 'x' ? { x: X(a), z: Z(uu), yaw: n > 0 ? 0 : Math.PI } : { x: X(uu), z: Z(a), yaw: n > 0 ? Math.PI / 2 : -Math.PI / 2 }); }
  return out;
}
function rug(x0, z0, x1, z1, col, border) { SI.B.flat('paint', X(x0), Z(z0), X(x1), Z(z1), 0.008, 1, C(col, 1)); if (border) SI.B.flat('paint', X(x0 + 0.15), Z(z0 + 0.15), X(x1 - 0.15), Z(z1 - 0.15), 0.01, 1, C(border, 1)); }
function lampStand(x, z, rgb = [1, 0.8, 0.55]) { SI.cyl('flat', x, z, 0.14, 0.14, 0, 0.03, 8, 0x2a2420); SI.cyl('flat', x, z, 0.015, 0.015, 0, 1.5, 4, 0x2a2420, false); SI.cyl('flat', x, z, 0.2, 0.16, 1.45, 1.75, 10, 0xe8dcc0, false); SI.cyl('neon', x, z, 0.15, 0.15, 1.44, 1.45, 8, [rgb[0] * 1.5, rgb[1] * 1.3, rgb[2]]); SI.light(x, 1.4, z, rgb, 0.32, 2.2); SI.addCol(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 0, 1.7); }
// a chair facing yaw with a seat spec for venues.js
function seatAt(L, x, z, yaw, who, col, y = 0.05, extra = {}) { SI.chair(x - Math.sin(yaw) * 0.04, z - Math.cos(yaw) * 0.04, yaw, col); const s = { x: X(x), z: Z(z), yaw, y, anim: 'sit', who, ...extra }; L.v.seats.push(s); return s; }
function table4(L, x, z, top, cloth, chairCol, who, n = 4) {
  SI.cyl('flat', x, z, 0.05, 0.05, 0, 0.72, 6, 0x2a2a2e); SI.cyl('flat', x, z, 0.26, 0.26, 0, 0.03, 8, 0x2a2a2e); SI.deco(x - 0.45, 0.72, z - 0.45, x + 0.45, 0.76, z + 0.45, top, 'wood');
  if (cloth) SI.deco(x - 0.47, 0.6, z - 0.47, x + 0.47, 0.765, z + 0.47, cloth, 'flat', { noTop: false });
  SI.addCol(x - 0.42, z - 0.42, x + 0.42, z + 0.42, 0, 0.78);
  const T = { x: X(x), z: Z(z) }, sides = n === 2 ? [[0, -0.72, 0], [0, 0.72, Math.PI]] : [[0, -0.72, 0], [0, 0.72, Math.PI], [-0.72, 0, Math.PI / 2], [0.72, 0, -Math.PI / 2]];
  for (const [dx, dz, yaw] of sides) { seatAt(L, x + dx, z + dz, yaw, who, chairCol, 0.05, { table: T }); const px = x + dx * 0.42, pz = z + dz * 0.42; SI.cyl('flat', px, pz, 0.12, 0.12, 0.765, 0.78, 10, 0xf6f6f2, false); if (SI.R.chance(0.6)) SI.qy('venueAtlas', px - 0.08, px + 0.08, pz - 0.07, pz + 0.07, 0.782, VUV.food); SI.deco(px + 0.15, 0.765, pz - 0.08, px + 0.17, 0.77, pz + 0.08, [0.8, 0.8, 0.84], 'shiny'); }
  SI.cyl('shopGlass', x + 0.2, z + 0.15, 0.035, 0.03, 0.765, 0.9, 6, [0.8, 0.9, 1]);
  SI.cyl('neon', x, z, 0.025, 0.025, 0.76, 0.84, 6, [2.6, 1.6, 0.6]); // a candle
}
function booth(L, x, z, axis, n, col, top, who) { // a two-sided booth with its table, seats along the axis
  const p = (a0, a1, u0, u1, y0, y1, hex, mat = 'flat') => axis === 'z' ? SI.deco(Math.min(u0, u1), y0, a0, Math.max(u0, u1), y1, a1, hex, mat) : SI.deco(a0, y0, Math.min(u0, u1), a1, y1, Math.max(u0, u1), hex, mat);
  const a = axis === 'z' ? z : x, u = axis === 'z' ? x : z;
  for (const s of [-1, 1]) { p(a + s * 0.5, a + s * 0.95, u - 0.6, u + 0.6, 0.05, 0.45, col); p(a + s * 0.82, a + s * 0.95, u - 0.6, u + 0.6, 0.45, 1.15, col); }
  p(a - 0.32, a + 0.32, u - 0.55, u + 0.55, 0.72, 0.77, top, 'wood'); p(a - 0.04, a + 0.04, u - 0.04, u + 0.04, 0, 0.72, 0x2a2a2e);
  if (axis === 'z') SI.addCol(u - 0.6, a - 0.95, u + 0.6, a + 0.95, 0, 0.95); else SI.addCol(a - 0.95, u - 0.6, a + 0.95, u + 0.6, 0, 0.95);
  const T = axis === 'z' ? { x: X(u), z: Z(a) } : { x: X(a), z: Z(u) };
  for (const s of [-1, 1]) { const aa = a + s * 0.3; if (axis === 'z') { SI.cyl('flat', u, aa, 0.12, 0.12, 0.77, 0.785, 10, who === 'booth' ? 0x101014 : 0xf6f6f2, false); if (who !== 'booth') SI.qy('venueAtlas', u - 0.08, u + 0.08, aa - 0.07, aa + 0.07, 0.787, VUV.food); else SI.cyl('neon', u + 0.1, aa, 0.03, 0.03, 0.785, 0.9, 6, [0.4, 1.4, 1.6]); } }
  for (const s of [-1, 1]) { const aa = a + s * 0.62; L.v.seats.push(axis === 'z' ? { x: X(u + n * 0.1), z: Z(aa), yaw: s < 0 ? 0 : Math.PI, y: 0.05, anim: 'sit', who, table: T } : { x: X(aa), z: Z(u + n * 0.1), yaw: s < 0 ? Math.PI / 2 : -Math.PI / 2, y: 0.05, anim: 'sit', who, table: T }); }
}
function bucket(x, z, y0, hue, R) { SI.cyl('flat', x, z, 0.13, 0.15, y0, y0 + 0.3, 8, R.pick([0x5a6a72, 0x7a8a92, 0x3a4a52])); SI.deco(x - 0.1, y0 + 0.28, z - 0.1, x + 0.1, y0 + 0.5, z + 0.1, 0x2f6a2a); for (let k = 0; k < 6; k++) { const a = R.range(0, TAU), rr = R.range(0.02, 0.12), bx = x + Math.cos(a) * rr, bz = z + Math.sin(a) * rr, by = y0 + R.range(0.45, 0.62); SI.deco(bx - 0.04, by, bz - 0.04, bx + 0.04, by + 0.07, bz + 0.04, R.pick(hue)); } }
function screenDesk(L, x, z, yaw, who, col = 0x6a5a48) { // a desk facing yaw with a monitor and a chair
  const s = Math.sin(yaw), c = Math.cos(yaw), B = SI.B;
  B.rbox('wood', X(x), Z(z), 0.7, 0.38, 0.72, 0.76, yaw, C(col)); B.rbox('flat', X(x - c * 0.6), Z(z + s * 0.6), 0.05, 0.34, 0, 0.72, yaw, C(0x2a2a2e)); B.rbox('flat', X(x + c * 0.6), Z(z - s * 0.6), 0.05, 0.34, 0, 0.72, yaw, C(0x2a2a2e));
  B.rbox('flat', X(x + s * 0.18), Z(z + c * 0.18), 0.26, 0.02, 0.8, 1.12, yaw, C(0x16171a)); B.rbox('venueGlow', X(x + s * 0.165), Z(z + c * 0.165), 0.24, 0.004, 0.82, 1.1, yaw, [0.35, 0.55, 0.85]); B.rbox('flat', X(x + s * 0.2), Z(z + c * 0.2), 0.04, 0.04, 0.76, 0.8, yaw, C(0x16171a));
  B.rbox('flat', X(x - s * 0.08), Z(z - c * 0.08), 0.22, 0.08, 0.76, 0.78, yaw, C(0x2a2a2e));
  SI.addCol(x - 0.72, z - 0.72, x + 0.72, z + 0.72, 0, 0.78);
  const cx = x - s * 0.75, cz = z - c * 0.75; SI.chair(cx, cz, yaw, 0x22242a); if (who) L.v.seats.push({ x: X(cx + s * 0.05), z: Z(cz + c * 0.05), yaw, y: 0.05, anim: 'sit', who });
}
function cabinet(L, x, z, fx, fz, i) { // an arcade cabinet facing (fx, fz)
  const axis = fz ? 'x' : 'z', n = fz || fx, u = fz ? x : z, w = fz ? z : x, art = [0x8a1a5a, 0x1a4a8a, 0x1a6a3a, 0x6a1a8a][i % 4];
  const p = (u0, u1, w0, w1, y0, y1, hex, mat = 'flat') => axis === 'x' ? SI.deco(u0, y0, Math.min(w0, w1), u1, y1, Math.max(w0, w1), hex, mat) : SI.deco(Math.min(w0, w1), y0, u0, Math.max(w0, w1), y1, u1, hex, mat);
  p(u - 0.34, u + 0.34, w - n * 0.38, w + n * 0.3, 0, 1.85, 0x101014); p(u - 0.36, u - 0.33, w - n * 0.4, w + n * 0.32, 0.05, 1.9, art); p(u + 0.33, u + 0.36, w - n * 0.4, w + n * 0.32, 0.05, 1.9, art);
  p(u - 0.33, u + 0.33, w + n * 0.3, w + n * 0.58, 0.88, 0.98, 0x1c1c22); // control panel
  SI.wq('venueGlow', axis, u - 0.27, u + 0.27, 1.1, 1.55, w + n * 0.305, n, VUV[['ar_run', 'ar_space', 'ar_fight', 'ar_race', 'ar_puzzle', 'ar_title'][i % 6]], [1, 1, 1]);
  SI.wq('venueGlow', axis, u - 0.32, u + 0.32, 1.64, 1.84, w + n * 0.305, n, VUV['mq' + (i % 4)], [1, 1, 1]);
  for (let k = 0; k < 3; k++) { const bu = u - 0.12 + k * 0.1; p(bu - 0.02, bu + 0.02, w + n * 0.4, w + n * 0.44, 0.98, 1.0, 0, 'neon'); }
  if (axis === 'x') SI.addCol(u - 0.36, Math.min(w - n * 0.4, w + n * 0.58), u + 0.36, Math.max(w - n * 0.4, w + n * 0.58), 0, 1.9); else SI.addCol(Math.min(w - n * 0.4, w + n * 0.58), u - 0.36, Math.max(w - n * 0.4, w + n * 0.58), u + 0.36, 0, 1.9);
  const sx = fz ? x : x + fx * 1.05, sz = fz ? z + fz * 1.05 : z; const yaw = Math.atan2(-fx, -fz);
  L.v.marks.push({ type: 'cabinet', game: i % 4, x: X(sx), z: Z(sz), yaw }); if (i % 2 === 0) SI.light(fz ? x : x + fx * 0.6, 1.3, fz ? z + fz * 0.6 : z, [[1, 0.3, 0.9], [0.3, 0.8, 1], [1, 0.8, 0.3], [0.5, 1, 0.4]][i % 4], 0.22, 1.5);
}
function lockerRow(axis, a0, a1, at, n, col = 0x4a6a8a) { const k = Math.floor((a1 - a0) / 0.42); for (let i = 0; i < k; i++) { const u = a0 + i * 0.42; SI.wbox(axis, u + 0.01, u + 0.41, 0.1, 1.9, at, n, 0.45, col, 'metal', { collide: false }); SI.wbox(axis, u + 0.05, u + 0.37, 1.55, 1.62, at + n * 0.45, n, 0.01, 0x1c1c20, 'flat', { collide: false }); SI.wbox(axis, u + 0.3, u + 0.34, 0.9, 1.1, at + n * 0.45, n, 0.02, [0.8, 0.8, 0.85], 'shiny', { collide: false }); } SI.wbox(axis, a0, a0 + k * 0.42, 0, 0.1, at, n, 0.45, 0x1c1c20, 'flat', { collide: false }); if (axis === 'x') SI.addCol(a0, Math.min(at, at + n * 0.46), a0 + k * 0.42, Math.max(at, at + n * 0.46), 0, 1.9); else SI.addCol(Math.min(at, at + n * 0.46), a0, Math.max(at, at + n * 0.46), a0 + k * 0.42, 0, 1.9); }
function stanchions(x0, z0, x1, z1) { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 1.2)); for (let k = 0; k <= n; k++) { const x = x0 + (x1 - x0) * k / n, z = z0 + (z1 - z0) * k / n; SI.cyl('shiny', x, z, 0.03, 0.03, 0, 0.95, 6, [0.9, 0.75, 0.4]); SI.cyl('shiny', x, z, 0.15, 0.15, 0, 0.03, 8, [0.9, 0.75, 0.4]); } const ax = Math.abs(x1 - x0) > Math.abs(z1 - z0); SI.deco(Math.min(x0, x1) - (ax ? 0 : 0.015), 0.82, Math.min(z0, z1) - (ax ? 0.015 : 0), Math.max(x0, x1) + (ax ? 0 : 0.015), 0.86, Math.max(z0, z1) + (ax ? 0.015 : 0), 0x7a1420); SI.addCol(Math.min(x0, x1) - 0.08, Math.min(z0, z1) - 0.08, Math.max(x0, x1) + 0.08, Math.max(z0, z1) + 0.08, 0, 0.95); }
// a door number assembled from the digit strip, centred at a on the wall `at`
function plateNum(axis, a, at, n, y, num) { const s = String(num), w = 0.07; SI.wbox(axis, a - s.length * w / 2 - 0.03, a + s.length * w / 2 + 0.03, y - 0.06, y + 0.06, at, n, 0.012, 0xc8a050, 'shiny', { collide: false }); for (let i = 0; i < s.length; i++) { const u = a - s.length * w / 2 + i * w; SI.wq('venueAtlas', axis, u, u + w, y - 0.045, y + 0.045, at + n * 0.016, n, VUV['d' + s[i]]); } }
function doorLeaf(axis, a0, a1, at, n, col = 0x5a3a24, h = 2.2) { SI.wbox(axis, a0 - 0.07, a1 + 0.07, 0, h + 0.07, at, n, 0.03, 0xe8e0d0, 'flat', { collide: false }); SI.wbox(axis, a0, a1, 0, h, at, n, 0.05, col, 'wood', { collide: false }); SI.wbox(axis, a1 - 0.14, a1 - 0.08, 0.98, 1.06, at + n * 0.05, n, 0.04, [0.85, 0.8, 0.6], 'shiny', { collide: false }); }
function elevatorDoor(axis, a, at, n, H = 3) { SI.wbox(axis, a - 0.75, a + 0.75, 0, 2.5, at, n, 0.06, 0x5a5e64, 'shiny', { collide: false }); SI.wq('venueAtlas', axis, a - 0.62, a + 0.62, 0.02, 2.3, at + n * 0.065, n, VUV.elev); SI.wbox(axis, a + 0.85, a + 0.97, 1.05, 1.3, at, n, 0.03, 0x3a3e44, 'flat', { collide: false }); SI.wq('neon', axis, a + 0.88, a + 0.94, 1.14, 1.2, at + n * 0.035, n, [0, 0, 1, 1], [0.6, 1.2, 1.6]); SI.wq('neon', axis, a - 0.2, a + 0.2, 2.56, 2.7, at + n * 0.01, n, [0, 0, 1, 1], [1.6, 0.6, 0.2]); void H; }
function windowView(axis, a0, a1, y0, y1, at, n) { SI.wq('winview', axis, a0, a1, y0, y1, at + n * 0.01, n, [a0 / 30, 0.25 + y0 * 0.12, a1 / 30, 0.25 + y1 * 0.12]); SI.wbox(axis, a0 - 0.06, a1 + 0.06, y0 - 0.08, y0, at, n, 0.1, 0xd8d0c0, 'flat', { collide: false }); SI.wbox(axis, a0 - 0.06, a1 + 0.06, y1, y1 + 0.06, at, n, 0.06, 0x3a3e44, 'flat', { collide: false }); for (let u = a0 + 1.5; u < a1 - 0.2; u += 1.5) SI.wbox(axis, u - 0.03, u + 0.03, y0, y1, at, n, 0.05, 0x3a3e44, 'flat', { collide: false }); }

// a straight wall along axis ('x': runs along x at z = at) from a0 to a1 with doorways [g0, g1, head]
function wallGaps(axis, a0, a1, at, t, H, gaps, hex, mat = 'flat') {
  const seg = (u0, u1, y0, y1) => { if (u1 - u0 < 0.01) return; if (axis === 'x') SI.solid(u0, y0, at - t / 2, u1, y1, at + t / 2, hex, mat, { noTop: y1 >= H }); else SI.solid(at - t / 2, y0, u0, at + t / 2, y1, u1, hex, mat, { noTop: y1 >= H }); };
  let a = a0; for (const [g0, g1, gh] of gaps.slice().sort((p, q) => p[0] - q[0])) { seg(a, g0, 0, H); seg(g0, g1, gh, H); a = g1; } seg(a, a1, 0, H);
}
// ---------------------------------------------------------------- sales floors
// L: layout, A: free floor, wN: the partition (sales side), wO: the long wall away from the counter, wC: the counter-side
// wall in front of the counter, c: counter geometry and shell, h: shared helpers from shopint (aisles, wallRun, behind)
export function floor(kind, L, A, wN, wO, wC, c, h) {
  const ok = floorKind(kind, L, A, wN, wO, wC, c, h); if (ok) clutter(kind, L, A, wN, wO, wC, c); return ok;
}
// the small things every room has: an exit sign over the door, smoke detectors and vents, switches and sockets, an
// extinguisher by the staff door, a bin, a clock, a wet-floor sign now and then
function clutter(kind, L, A, wN, wO, wC, c) {
  const R = SI.R, { fdx, S0, D, W, H, sideX, inward } = c, dark = kind === 'club' || kind === 'arcade' || kind === 'cinema';
  SI.deco(fdx - 0.32, 2.58, D - 0.14, fdx + 0.32, 2.8, D - 0.04, 0x1c1e22); SI.qz('shopGlow', fdx - 0.28, fdx + 0.28, 2.61, 2.77, D - 0.145, -1, UV.sign_exit, [1, 1, 1]);
  for (let x = 2.5; x < W - 1; x += 5) for (let z = S0 + 2.5; z < D - 1; z += 5) { SI.cyl('flat', x, z, 0.07, 0.07, H - 0.04, H - 0.005, 8, 0xf0f0ec, false); SI.cyl('neon', x + 0.03, z, 0.008, 0.008, H - 0.045, H - 0.04, 4, [2.4, 0.2, 0.2], false); }
  for (let k = 0; k < 3; k++) { const x = 1.5 + R.next() * (W - 3), z = S0 + 1.5 + R.next() * (D - S0 - 3); SI.deco(x - 0.3, H - 0.02, z - 0.3, x + 0.3, H - 0.005, z + 0.3, dark ? 0x2a2a30 : 0xd8d8d4); for (let j = 0; j < 5; j++) SI.deco(x - 0.25, H - 0.025, z - 0.25 + j * 0.11, x + 0.25, H - 0.02, z - 0.2 + j * 0.11, 0x5a5e64); }
  const swx = clamp(fdx + (fdx > W / 2 ? 1.25 : -1.25), 0.15, W - 0.15); SI.deco(swx - 0.05, 1.25, D - 0.04, swx + 0.05, 1.4, D - 0.02, 0xf0f0ec); SI.deco(swx - 0.05, 0.3, D - 0.04, swx + 0.05, 0.4, D - 0.02, 0xf0f0ec);
  if (wN.a1 - wN.a0 > 1.4) { const ex = wN.a1 - 0.5; SI.deco(ex - 0.06, 0.95, S0 + 0.02, ex + 0.06, 1.0, S0 + 0.12, 0x2a2a2e); SI.cyl('flat', ex, S0 + 0.12, 0.075, 0.075, 0.5, 1.05, 8, 0xc81c1c); SI.cyl('flat', ex, S0 + 0.12, 0.03, 0.03, 1.05, 1.15, 6, 0x1c1c1c); }
  { const bx = fdx + (fdx > W / 2 ? -1.15 : 1.15), bz = D - 0.45; if (bx > 0.5 && bx < W - 0.5) { SI.cyl('flat', bx, bz, 0.2, 0.17, 0, 0.62, 10, dark ? 0x2a2a2e : 0x5a5e64); SI.addCol(bx - 0.2, bz - 0.2, bx + 0.2, bz + 0.2, 0, 0.62); } }
  if (wC.a1 - wC.a0 > 1.5 && kind !== 'restaurant' && kind !== 'cinema') SI.wq('shopAtlas', wC.axis, wC.a1 - 0.6, wC.a1 - 0.25, 2.2, 2.55, wC.at + wC.n * 0.03, wC.n, UV.clock);
  if (!dark && R.chance(0.3)) { const x = A.x0 + R.next() * (A.x1 - A.x0), z = A.z0 + R.next() * (A.z1 - A.z0); SI.B.rbox('flat', OX + x, OZ + z, 0.18, 0.02, 0, 0.62, R.range(0, 6), C(0xf0c828)); }
  void sideX; void inward; void wO;
}
function floorKind(kind, L, A, wN, wO, wC, c, h) {
  const R = SI.R, { cx0, cx1, cz0, cz1, sideX, inward, left, accent, H, fdx, cType, S0, D, W } = c;
  const aw = A.x1 - A.x0, ad = A.z1 - A.z0, cxm = (A.x0 + A.x1) / 2, czm = (A.z0 + A.z1) / 2, V = L.v;
  const doorClear = (x) => Math.abs(x - fdx) > 1.25;
  switch (kind) {
    case 'restaurant': {
      const cu = cuisineOf(L.shop.name), cloth = { tacos: 0xe8a040, wok: 0xa81c1c, pizza: 0xc83a32, sushi: 0x1c1c20, pho: 0xe8e0d0, burger: 0x2a5a8a, noodle: 0x1c1c20, curry: 0xd8902a, bistro: 0xf0ece0 }[cu], wood = cu === 'sushi' || cu === 'noodle' ? 0x3a2414 : 0x6a4a30;
      L.v.cuisine = cu;
      // the pass: a steel shelf in the kitchen hatch with heat lamps, plates waiting under them
      if (PASS) { const p0 = PASS.x0, p1 = PASS.x1, pm = (p0 + p1) / 2; SI.deco(p0, 1.05, S0 - 0.35, p1, 1.1, S0 + 0.22, [0.8, 0.82, 0.86], 'shiny'); SI.glow(p0 + 0.15, 1.84, S0 - 0.12, p1 - 0.15, 1.88, S0 + 0.1, [3, 1.2, 0.35]); SI.light(pm, 1.6, S0 + 0.4, [1.0, 0.55, 0.25], 0.35, 1.5); for (let k = 0; k < 3; k++) { const x = p0 + 0.35 + k * 0.55; SI.cyl('flat', x, S0 - 0.05, 0.13, 0.13, 1.1, 1.12, 10, 0xf4f4f0); SI.qy('venueAtlas', x - 0.09, x + 0.09, S0 - 0.14, S0 + 0.04, 1.125, VUV.food); } V.spots.pass = { x: X(pm), z: Z(S0 + 0.7), yaw: Math.PI }; }
      // bar stools along the counter, a host stand by the door
      for (let x = cx0 + 0.5; x < cx1 - 0.2; x += 0.85) { SI.stool(x, cz1 + 0.5, accent, 0.75); V.seats.push({ x: X(x), z: Z(cz1 + 0.55), yaw: Math.PI, y: 0.25, anim: 'sit', who: 'bar' }); }
      const hx = fdx + (fdx > W / 2 ? -1.5 : 1.5); SI.solid(hx - 0.3, 0, D - 2.3, hx + 0.3, 1.15, D - 1.9, wood, 'wood'); SI.deco(hx - 0.34, 1.15, D - 2.34, hx + 0.34, 1.2, D - 1.86, 0x1c1c1c); SI.light(hx, 1.6, D - 2.1, [1, 0.8, 0.5], 0.2, 1.4); V.spots.host = { x: X(hx), z: Z(D - 2.65), yaw: Math.PI };
      // booths along the far wall, tables in the room (leaving an aisle from the door to the bar), pendants over each
      if (wO.axis === 'z') for (let z = wO.a0 + 1.0; z < wO.a1 - 0.8; z += 2.0) { if (Math.abs(wO.at + wO.n * 0.62 - fdx) < 1.7 && z > D - 3.8) continue; booth(L, wO.at + wO.n * 0.62, z, 'z', wO.n, accent, wood, 'diner'); pendant(wO.at + wO.n * 0.62, z, H, [1, 0.8, 0.55], 1.1); }
      const tx0 = wO.n > 0 ? Math.max(A.x0, 1.6) + 0.5 : A.x0 + 0.6, tx1 = wO.n > 0 ? A.x1 - 0.6 : Math.min(A.x1, W - 1.6) - 0.5;
      let ti = 0; for (let z = A.z0 + 0.8; z < A.z1 - 0.2; z += 2.3) for (let x = tx0 + 0.75; x < tx1 - 0.6; x += 2.45) { if (!doorClear(x)) continue; const two = (ti++ % 3) === 2; table4(L, x, z, wood, cloth, wood, 'diner', two ? 2 : 4); pendant(x, z, H, [1, 0.82, 0.58], 1.0); }
      // art, a wine wall, plants and the menu by the pass
      for (let a = wC.a0 + 0.3; a < wC.a1 - 1.0; a += 1.8) SI.picture(wC.axis, a, a + 1.0, 1.5, 2.3, wC.at, wC.n, UV.photo);
      if (wN.a1 - wN.a0 > 1.6) SI.wallShelf(L, wN.axis, wN.a0, Math.min(wN.a1, wN.a0 + 2.4), wN.at, wN.n, 2.2, 'bottles', 6, 0x3a2414, false);
      for (const [px, pz] of [[0.5, D - 0.6], [W - 0.5, D - 0.6]]) if (doorClear(px)) plant(px, pz, 1.1);
      SI.picture('x', cx1 - 1.2, cx1 - 0.2, 2.0, 2.6, S0, 1, UV.menu, true);
      for (let x = 2; x < W - 1; x += 4) SI.light(x, H - 0.4, D - 2, [1, 0.85, 0.65], 0.3, 4);
      L.amb = [0.5, 0.46, 0.42];
      return true;
    }
    case 'books': {
      for (const w of [wO, wN]) if (w.a1 - w.a0 > 1) SI.wallShelf(L, w.axis, w.a0, w.a1, w.at, w.n, 2.75, 'books', 7, 0x4a3020);
      if (wC.a1 - wC.a0 > 1.4) SI.wallShelf(L, wC.axis, wC.a0, wC.a1 - 2.6, wC.at, wC.n, 2.2, 'books', 6, 0x4a3020);
      // stacks down the room, then the reading nook by the window and a staff-picks table near the door
      const n = Math.max(1, Math.floor(aw / 2.5)), z1 = A.z1 - 2.6;
      if (z1 - A.z0 > 1.6) for (let i = 0; i < n; i++) { const x = A.x0 + aw * (i + 0.5) / n; SI.gondola(L, 'z', A.z0 + 0.3, z1, x, 1.75, 'books', 5, 0x5a3a24); }
      const na = wO.at + wO.n * 0.5, nb = wO.at + wO.n * 3.3, nz0 = D - 3.1, nz1 = D - 0.5;
      rug(Math.min(na, nb), nz0, Math.max(na, nb), nz1, 0x7a2a2a, 0x9a5a3a);
      for (const [dz, yaw] of [[nz0 + 0.6, 0], [nz1 - 0.6, Math.PI]]) { const x = wO.at + wO.n * 1.9; SI.B.rbox('flat', X(x), Z(dz), 0.38, 0.36, 0.05, 0.46, yaw, C(0x5a2a1a)); SI.B.rbox('flat', X(x), Z(dz - Math.cos(yaw) * 0.32), 0.38, 0.06, 0.46, 1.05, yaw, C(0x5a2a1a)); SI.addCol(x - 0.4, dz - 0.4, x + 0.4, dz + 0.4, 0, 0.9); V.seats.push({ x: X(x), z: Z(dz + Math.cos(yaw) * 0.05), yaw, y: 0.1, anim: 'sit', who: 'reader' }); }
      const tx = wO.at + wO.n * 1.9; SI.cyl('wood', tx, (nz0 + nz1) / 2, 0.3, 0.3, 0.5, 0.54, 10, 0x4a3020); SI.cyl('flat', tx, (nz0 + nz1) / 2, 0.04, 0.04, 0, 0.5, 6, 0x2a2a2e); for (let k = 0; k < 3; k++) SI.deco(tx - 0.12, 0.54 + k * 0.04, (nz0 + nz1) / 2 - 0.08, tx + 0.1, 0.575 + k * 0.04, (nz0 + nz1) / 2 + 0.1, R.pick([0xc83a32, 0x2a4a7a, 0x3a6a3a, 0xe8c060]));
      lampStand(wO.at + wO.n * 3.0, nz0 + 0.4); V.marks.push({ type: 'read', x: X(tx + wO.n * 0.0), z: Z(nz0 + 1.25), r: 1.2 });
      const sx = fdx + (fdx > W / 2 ? -2.4 : 2.4); if (sx > 1 && sx < W - 1 && Math.abs(sx - (wO.at + wO.n * 1.9)) > 2.4) { SI.solid(sx - 0.7, 0, D - 3.0, sx + 0.7, 0.75, D - 2.3, 0x5a3a24, 'wood'); for (let k = 0; k < 6; k++) { const bx = sx - 0.6 + (k % 3) * 0.42, bz = D - 2.95 + Math.floor(k / 3) * 0.32; for (let j = 0; j < 3; j++) SI.deco(bx, 0.75 + j * 0.05, bz, bx + 0.3, 0.795 + j * 0.05, bz + 0.22, R.pick([0xc83a32, 0x2a4a7a, 0xf0e8d0, 0x1c1c22, 0xe8a040])); } }
      // a rolling ladder against the long wall
      const lx = wO.at + wO.n * 0.6, lz = (wO.a0 + wO.a1) / 2; for (const e of [-0.22, 0.22]) SI.deco(lx - 0.025, 0, lz + e - 0.025, lx + 0.025, 2.9, lz + e + 0.025, 0x6a4a2a); for (let y = 0.3; y < 2.8; y += 0.32) SI.deco(lx - 0.02, y, lz - 0.22, lx + 0.02, y + 0.03, lz + 0.22, 0x6a4a2a);
      h.behind('books', 2.2);
      return true;
    }
    case 'florist': {
      const hues = [[0xe8344a, 0xf06a8a, 0xffd23d], [0xf0f0e8, 0xf8c8d8, 0xb880e0], [0xffd23d, 0xff8a2a, 0xe84a2a], [0x8a4ad8, 0x5a6ad8, 0xf0f0f0]];
      // tiered stands of buckets on the long wall
      if (wO.a1 - wO.a0 > 1.4) for (let a = wO.a0 + 0.4; a < wO.a1 - 0.8; a += 1.3) { for (let t = 0; t < 3; t++) { const d0 = 0.15 + t * 0.32; SI.wbox(wO.axis, a, a + 1.1, 0, 0.3 + t * 0.3, wO.at + wO.n * d0, wO.n, 0.32, 0x6a5a48, 'wood', { collide: t === 0 }); for (let k = 0; k < 2; k++) { const u = a + 0.3 + k * 0.5, w = wO.at + wO.n * (d0 + 0.16); bucket(wO.axis === 'z' ? w : u, wO.axis === 'z' ? u : w, 0.3 + t * 0.3, R.pick(hues), R); } } if (wO.axis === 'z') SI.addCol(Math.min(wO.at, wO.at + wO.n * 1.1), a, Math.max(wO.at, wO.at + wO.n * 1.1), a + 1.1, 0, 0.9); }
      // the glass flower cooler on the partition side
      if (wN.a1 - wN.a0 > 1.6) { const a0 = wN.a0, a1 = Math.min(wN.a1, wN.a0 + 3.4), at = wN.at; SI.wbox('x', a0, a1, 0, 2.3, at, 1, 0.75, 0x2a2c30, 'flat', { collide: true }); SI.wq('shopGlow', 'x', a0 + 0.05, a1 - 0.05, 0.1, 2.15, at + 0.6, 1, UV.fridge, [0.75, 0.95, 1.05]); for (let a = a0 + 0.3; a < a1 - 0.2; a += 0.45) for (const y of [0.15, 0.95]) bucket(a, at + 0.4, y, R.pick(hues), R); SI.box('shopGlass', a0, 0.05, at + 0.76, a1, 2.2, at + 0.78, WHITE); SI.light((a0 + a1) / 2, 1.4, at + 1.0, [0.7, 0.9, 1.1], 0.3, 2); }
      // buckets on the floor by the window, a work table, plants hanging from the ceiling
      for (let x = 0.6; x < W - 0.5; x += 0.55) if (doorClear(x)) bucket(x, D - 0.9, 0, R.pick(hues), R);
      SI.addCol(0.4, D - 1.1, fdx - 1.25, D - 0.7, 0, 0.6); SI.addCol(fdx + 1.25, D - 1.1, W - 0.4, D - 0.7, 0, 0.6);
      if (aw > 2 && ad > 1.6) { SI.solid(cxm - 0.8, 0, czm - 0.4, cxm + 0.8, 0.88, czm + 0.4, 0x8a6a48, 'wood'); SI.deco(cxm - 0.7, 0.88, czm - 0.1, cxm - 0.1, 0.9, czm + 0.3, 0xe8d8c0); bucket(cxm + 0.4, czm, 0.88, R.pick(hues), R); SI.deco(cxm - 0.6, 0.88, czm - 0.3, cxm - 0.45, 0.93, czm - 0.2, 0xc8c8cc, 'shiny'); L.browse.push({ x: X(cxm), z: Z(czm + 0.9), yaw: Math.PI }); }
      for (let k = 0; k < 3; k++) { const x = 1.5 + k * (W - 3) / 2, z = S0 + 2.5 + (k % 2) * 2.2; SI.deco(x - 0.005, H - 0.9, z - 0.005, x + 0.005, H, z + 0.005, 0xd8d0c0); SI.cyl('flat', x, z, 0.16, 0.12, H - 1.15, H - 0.9, 8, 0xc87a4a); for (let j = 0; j < 4; j++) { const a = j * 1.57; SI.deco(x + Math.cos(a) * 0.12 - 0.04, H - 1.6 - (j % 2) * 0.2, z + Math.sin(a) * 0.12 - 0.04, x + Math.cos(a) * 0.12 + 0.04, H - 1.0, z + Math.sin(a) * 0.12 + 0.04, 0x3a7a3a); } }
      SI.deco(cx0 + 0.3, 1.06, cz0 + 0.1, cx0 + 0.9, 1.26, cz0 + 0.3, 0xe8d8c0); // the paper roll
      return true;
    }
    case 'gym': {
      SI.B.flat('paint', X(A.x0 - 0.3), Z(S0 + 0.2), X(A.x1 + 0.3), Z(D - 1.9), 0.005, 1, C(0x1c1c20, 1));
      // the mirror wall with a dumbbell rack under it
      if (wN.a1 - wN.a0 > 2) { for (let a = wN.a0; a < wN.a1 - 0.9; a += 1.0) SI.picture('x', a + 0.05, a + 0.95, 0.4, 2.6, S0, 1, UV.mirror); const r0 = wN.a0 + 0.3, r1 = Math.min(wN.a1 - 0.3, r0 + 3.6); SI.deco(r0, 0, S0 + 0.3, r1, 0.85, S0 + 0.75, 0x2a2a2e, 'metal'); SI.addCol(r0, S0 + 0.3, r1, S0 + 0.75, 0, 0.9); for (let a = r0 + 0.15; a < r1 - 0.1; a += 0.26) for (const [y, zz] of [[0.6, 0.42], [0.92, 0.62]]) { SI.cyl('flat', a, S0 + zz, 0.06, 0.06, y, y + 0.12, 8, 0x1c1c20); } V.spots.gym = V.spots.gym || []; V.spots.gym.push({ x: X((r0 + r1) / 2), z: Z(S0 + 1.4), yaw: 0, anim: 'carry', mark: 'weights' }); }
      V.spots.gym = V.spots.gym || [];
      // treadmills facing the front window, away from the door
      const tm = []; for (let k = 0; k < 4; k++) { const x = wO.at + wO.n * (1.0 + k * 1.15); if (!doorClear(x) || Math.abs(x - wO.at) > W - 1) continue; tm.push(x); }
      for (const x of tm) { const z = D - 2.6; SI.solid(x - 0.38, 0, z - 0.9, x + 0.38, 0.18, z + 0.9, 0x2a2a2e); SI.deco(x - 0.3, 0.18, z - 0.85, x + 0.3, 0.19, z + 0.7, 0x101012); for (const e of [-0.36, 0.36]) SI.deco(x + e - 0.03, 0.18, z + 0.6, x + e + 0.03, 1.3, z + 0.66, 0x8a8e94, 'metal'); SI.deco(x - 0.36, 1.25, z + 0.55, x + 0.36, 1.45, z + 0.78, 0x1c1c20); SI.qz('venueGlow', x - 0.2, x + 0.2, 1.28, 1.42, z + 0.52, -1, VUV.ar_race, [0.5, 0.9, 0.6]); V.spots.gym.push({ x: X(x), z: Z(z - 0.1), y: 0.18, yaw: 0, anim: 'run', mark: 'treadmill' }); }
      // two benches with barbells, a squat cage and kettlebells in the middle of the floor
      const bz = czm - (ad > 5 ? 0.9 : 0);
      for (let k = 0; k < 2; k++) { const x = A.x0 + aw * (0.25 + k * 0.45); if (!doorClear(x) && bz > D - 4) continue; SI.solid(x - 0.16, 0, bz - 0.6, x + 0.16, 0.45, bz + 0.6, 0x1c1c20); for (const e of [-0.55, 0.55]) SI.deco(x + e - 0.03, 0, bz - 0.65, x + e + 0.03, 1.2, bz - 0.55, 0x8a8e94, 'metal'); SI.deco(x - 0.9, 1.08, bz - 0.62, x + 0.9, 1.12, bz - 0.58, [0.8, 0.82, 0.86], 'shiny'); for (const e of [-0.78, 0.78]) SI.deco(x + e - 0.03, 0.88, bz - 0.8, x + e + 0.03, 1.32, bz - 0.4, 0x1c1c20); SI.addCol(x - 0.62, bz - 0.7, x + 0.62, bz + 0.6, 0, 0.9); V.spots.gym.push({ x: X(x), z: Z(bz + 0.15), yaw: Math.PI, y: 0.25, anim: 'sit', mark: 'bench' }); }
      const qx = A.x0 + aw * 0.5, qz = bz + (ad > 5 ? 2.4 : 1.6); if (qz < D - 3.6) { for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) SI.deco(qx + dx - 0.04, 0, qz + dz - 0.04, qx + dx + 0.04, 2.3, qz + dz + 0.04, 0xc83a2a, 'metal'); for (const dz of [-0.6, 0.6]) SI.deco(qx - 0.64, 2.25, qz + dz - 0.04, qx + 0.64, 2.31, qz + dz + 0.04, 0xc83a2a, 'metal'); SI.deco(qx - 1.0, 1.45, qz - 0.02, qx + 1.0, 1.49, qz + 0.02, [0.8, 0.82, 0.86], 'shiny'); for (const e of [-0.85, 0.85]) SI.deco(qx + e - 0.04, 1.23, qz - 0.24, qx + e + 0.04, 1.71, qz + 0.24, 0x1c1c20); for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) SI.addCol(qx + dx - 0.06, qz + dz - 0.06, qx + dx + 0.06, qz + dz + 0.06, 0, 2.3); V.spots.gym.push({ x: X(qx), z: Z(qz), yaw: Math.PI, anim: 'crouch', mark: 'squat' }); }
      // heavy bags hanging by the counter-side wall
      if (wC.a1 - wC.a0 > 1.6) for (let k = 0; k < 2; k++) { const z = wC.a0 + 0.8 + k * 1.6; if (z > wC.a1 - 0.3) break; const x = wC.at + wC.n * 1.0; SI.cyl('flat', x, z, 0.19, 0.19, 0.55, 1.65, 10, 0xa81c1c); SI.deco(x - 0.01, 1.65, z - 0.01, x + 0.01, H, z + 0.01, 0x5a5a5a, 'metal'); SI.addCol(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0.5, 1.7); V.spots.gym.push({ x: X(x + wC.n * 0.7), z: Z(z), yaw: wC.n > 0 ? -Math.PI / 2 : Math.PI / 2, anim: 'guard', mark: 'bag' }); }
      for (let k = 0; k < 5; k++) { const a = wO.a0 + 0.3 + k * 0.32; if (a > wO.a1) break; SI.cyl('flat', wO.at + wO.n * 0.3, a, 0.09, 0.11, 0, 0.2, 8, 0x1c1c20); }
      SI.picture(wO.axis, wO.a0 + 2.0, wO.a0 + 2.8, 1.4, 2.6, wO.at, wO.n, VUV.gp0); SI.picture(wN.axis, Math.max(wN.a0, wN.a1 - 1.1), wN.a1 - 0.2, 2.7, 3.7, wN.at, wN.n, VUV.gp1);
      return true;
    }
    case 'arcade': {
      SI.B.flat('paint', X(A.x0 - 0.3), Z(S0 + 0.2), X(A.x1 + 0.3), Z(D - 0.4), 0.004, 1, C(0x1a1030, 1));
      for (let k = 0; k < 40; k++) { const x = R.range(A.x0, A.x1), z = R.range(S0 + 0.4, D - 0.6), s = R.range(0.03, 0.07); SI.B.flat('neon', X(x - s), Z(z - s), X(x + s), Z(z + s), 0.007, 1, R.pick([[1.2, 0.3, 1], [0.3, 1, 1.2], [1.2, 1, 0.2]])); }
      // the prize wall behind the counter
      { const a0 = cz0 + 0.1, a1 = cz1 - 0.1; SI.wbox('z', a0, a1, 1.2, 2.9, sideX, inward, 0.06, 0x2a0a3a, 'flat', { collide: false }); SI.wq('venueGlow', 'z', a0 + 0.05, a1 - 0.05, 1.25, 2.85, sideX + inward * 0.07, inward, VUV.prizes, [0.9, 0.9, 0.9]); SI.wq('venueGlow', 'z', (a0 + a1) / 2 - 1.0, (a0 + a1) / 2 + 1.0, 2.95, 3.35, sideX + inward * 0.02, inward, VUV.vs_prizes, [1, 1, 1]); }
      // rows of cabinets back to back, cabinets along the long wall, a dance machine, air hockey, a claw machine
      let ci = 0; const rows = ad > 6 ? [A.z0 + 1.4, A.z0 + 4.9] : [czm];
      for (const rz of rows) { if (rz > A.z1 - 0.8) continue; for (let x = A.x0 + 0.6; x < A.x1 - 0.5; x += 0.82) { if (!doorClear(x) && rz > D - 4.4) continue; cabinet(L, x, rz - 0.45, 0, -1, ci++); cabinet(L, x, rz + 0.45, 0, 1, ci++); } }
      if (wO.axis === 'z') for (let z = wO.a0 + 0.4; z < wO.a1 - 2.0; z += 0.82) cabinet(L, wO.at + wO.n * 0.42, z, wO.n, 0, ci++);
      { const dz = wO.a1 - 0.7, dx = wO.at + wO.n * 1.0; SI.solid(dx - 0.65, 0, dz - 0.65, dx + 0.65, 0.12, dz + 0.65, 0x1c1c22); for (const [ox, oz, col] of [[-0.35, 0, [2.6, 0.3, 1.2]], [0.35, 0, [0.3, 2.2, 2.6]], [0, -0.35, [2.6, 2.2, 0.3]], [0, 0.35, [0.4, 2.6, 0.6]]]) SI.B.flat('neon', X(dx + ox - 0.17), Z(dz + oz - 0.17), X(dx + ox + 0.17), Z(dz + oz + 0.17), 0.125, 1, col); SI.deco(dx + wO.n * 0.6 - 0.05, 0, dz - 0.65, dx + wO.n * 0.6 + 0.05, 2.2, dz + 0.65, 0x101014); SI.wq('venueGlow', 'z', dz - 0.55, dz + 0.55, 1.3, 2.1, dx + wO.n * 0.55, -wO.n, VUV.ar_title, [1, 1, 1]); SI.light(dx, 0.6, dz, [1, 0.4, 1], 0.3, 1.8); V.spots.dancer = { x: X(dx), z: Z(dz), y: 0.12, yaw: wO.n > 0 ? -Math.PI / 2 : Math.PI / 2 }; }
      if (aw > 4 && D - 2.6 > A.z0) { const hx = A.x0 + aw * 0.5, hz = D - 2.8; if (doorClear(hx) || Math.abs(hx - fdx) > 1.0) { SI.solid(hx - 0.55, 0, hz - 1.0, hx + 0.55, 0.8, hz + 1.0, 0x1a1a2a); SI.B.flat('neon', X(hx - 0.5), Z(hz - 0.95), X(hx + 0.5), Z(hz + 0.95), 0.81, 1, [0.35, 0.45, 0.6]); for (const e of [-1, 1]) SI.glow(hx - 0.55, 0.8, hz + e * 1.0 - 0.02, hx + 0.55, 0.86, hz + e * 1.0 + 0.02, [0.3, 2.6, 2.6]); } }
      { const kx = A.x1 - 0.6, kz = D - 1.4; SI.solid(kx - 0.45, 0, kz - 0.45, kx + 0.45, 0.9, kz + 0.45, 0xd82a6a); SI.box('shopGlass', kx - 0.45, 0.9, kz - 0.45, kx + 0.45, 1.9, kz + 0.45, WHITE); for (let k = 0; k < 9; k++) SI.deco(kx - 0.35 + (k % 3) * 0.25, 0.9, kz - 0.35 + Math.floor(k / 3) * 0.25, kx - 0.22 + (k % 3) * 0.25, 1.05, kz - 0.22 + Math.floor(k / 3) * 0.25, R.pick([0xff6a9a, 0x6ad8ff, 0xffe06a, 0x9aff6a])); SI.glow(kx - 0.45, 1.9, kz - 0.45, kx + 0.45, 2.0, kz + 0.45, [2.6, 0.6, 1.6]); }
      // neon tubes along the walls, a dark ceiling, a few downlights
      for (const z of [S0 + 0.1, D - 0.1]) SI.glow(0.3, H - 0.3, z - 0.02, W - 0.3, H - 0.26, z + 0.02, z < D / 2 ? [2.6, 0.3, 2.2] : [0.3, 2.2, 2.6]);
      for (let x = 2; x < W - 1; x += 4) for (let z = S0 + 2; z < D - 1; z += 4) SI.light(x, H - 0.4, z, [0.7, 0.5, 1.0], 0.28, 3.2);
      L.amb = [0.42, 0.36, 0.52];
      return true;
    }
    case 'salon': {
      // manicure stations along the long wall, a polish wall on the partition, pedicure thrones by the counter, a waiting sofa
      const n = Math.max(1, Math.min(4, Math.floor((wO.a1 - wO.a0) / 1.7)));
      for (let k = 0; k < n; k++) { const a = wO.a0 + 0.9 + k * 1.7, u = wO.at + wO.n * 1.3; const tx = wO.axis === 'z' ? u : a, tz = wO.axis === 'z' ? a : u; SI.solid(tx - 0.3, 0.7, tz - 0.42, tx + 0.3, 0.74, tz + 0.42, 0xf4f0f0); SI.deco(tx - 0.26, 0, tz - 0.38, tx + 0.26, 0.7, tz + 0.38, 0xe8d8e0); SI.deco(tx - 0.06, 0.74, tz - 0.3, tx + 0.06, 1.15, tz - 0.26, 0xd8d8dc, 'metal'); SI.glow(tx - 0.12, 1.12, tz - 0.3, tx + 0.12, 1.15, tz - 0.12, [2.4, 2.4, 2.6]); for (let j = 0; j < 4; j++) SI.cyl('flat', tx + 0.15, tz + 0.1 + j * 0.06, 0.015, 0.015, 0.74, 0.8, 6, R.pick([0xd81c4a, 0x8a1ad8, 0xf06aa8, 0x1c1c1c])); seatAt(L, wO.at + wO.n * 0.55, a, wO.n > 0 ? Math.PI / 2 : -Math.PI / 2, 'tech', 0xe8e8ec); const cs = seatAt(L, wO.at + wO.n * 2.05, a, wO.n > 0 ? -Math.PI / 2 : Math.PI / 2, 'nailcust', 0xd87aa8); V.marks.push({ type: 'nails', x: cs.x + wO.n * 0.55, z: cs.z, seat: cs }); }
      if (wN.a1 - wN.a0 > 1.2) for (let a = wN.a0; a < wN.a1 - 1.0; a += 1.3) { SI.wbox('x', a, a + 1.2, 0.9, 2.2, wN.at, 1, 0.08, 0xf8f0f4, 'flat', { collide: false }); SI.wq('venueAtlas', 'x', a + 0.05, a + 1.15, 0.95, 2.15, wN.at + 0.085, 1, VUV.polish); }
      if (wC.a1 - wC.a0 > 2) for (let k = 0; k < 2; k++) { const a = wC.a0 + 0.8 + k * 1.3; if (a > wC.a1 - 0.6) break; const x = wC.at + wC.n * 0.75; SI.solid(x - 0.45, 0, a - 0.45, x + 0.45, 0.5, a + 0.45, 0x5a3a4a); SI.deco(x - 0.4, 0.5, a - 0.4, x + 0.4, 0.75, a + 0.4, 0xf4e8ec); SI.deco(x - wC.n * 0.4 - 0.06, 0.75, a - 0.4, x - wC.n * 0.4 + 0.06, 1.5, a + 0.4, 0xf4e8ec); SI.cyl('shiny', x + wC.n * 0.8, a, 0.25, 0.22, 0, 0.25, 12, [0.8, 0.82, 0.86]); SI.cyl('neon', x + wC.n * 0.8, a, 0.2, 0.2, 0.24, 0.245, 10, [0.4, 0.8, 1.1]); V.seats.push({ x: X(x), z: Z(a), yaw: wC.n > 0 ? Math.PI / 2 : -Math.PI / 2, y: 0.55, anim: 'sit', who: 'nailcust' }); }
      { const sx = fdx + (fdx > W / 2 ? -2.6 : 2.6); if (sx > 1.2 && sx < W - 1.2) for (const s of sofa(sx, D - 1.0, 'x', 1.8, -1, 0xd8a0b8)) V.seats.push({ ...s, y: 0.1, anim: 'sit', who: 'wait' }); }
      for (const [px, pz] of [[0.5, S0 + 0.5], [W - 0.5, S0 + 0.5]]) plant(px, pz, 0.9);
      return true;
    }
    case 'office': {
      const ty = officeType(L.shop.name);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x = A.x0 + aw * (0.28 + i * 0.44), z = A.z0 + ad * (0.3 + j * 0.42); if (!doorClear(x) && z > D - 4) continue; screenDesk(L, x, z, j ? 0 : Math.PI, 'worker'); }
      if (wO.axis === 'z') for (let z = wO.a0 + 0.3; z < wO.a1 - 0.6; z += 0.6) { SI.solid(wO.at + wO.n * 0.02, 0, z, wO.at + wO.n * 0.55, 1.35, z + 0.5, 0x6a7078, 'metal'); for (let k = 0; k < 3; k++) SI.deco(wO.at + wO.n * 0.55, 0.2 + k * 0.42, z + 0.15, wO.at + wO.n * 0.57, 0.28 + k * 0.42, z + 0.35, [0.8, 0.8, 0.85], 'shiny'); }
      const post = ty === 'bail' ? VUV.bp0 : ty === 'travel' ? VUV.tp0 : null;
      for (let a = wN.a0 + 0.3; a < wN.a1 - 0.8; a += 1.6) { if (post) SI.picture('x', a, a + 0.7, 1.3, 2.35, S0, 1, post); else SI.picture('x', a, a + 1.3, 1.3, 2.0, S0, 1, ty === 'realty' ? VUV.listing : VUV.screen); }
      { const sx = fdx + (fdx > W / 2 ? -2.2 : 2.2); if (sx > 1 && sx < W - 1) for (let k = 0; k < 3; k++) seatAt(L, sx - 0.6 + k * 0.6, D - 0.75, Math.PI, 'wait', 0x2a4a6a); }
      { const wx = wC.a1 - 0.4, w = wC.at + wC.n * 0.35; if (wC.a1 - wC.a0 > 1) { SI.solid(w - 0.17, 0, wx - 0.17, w + 0.17, 1.0, wx + 0.17, 0xe8e8e4); SI.cyl('flat', w, wx, 0.14, 0.14, 1.0, 1.45, 10, [0.55, 0.75, 0.95]); } }
      plant(0.5, D - 0.6); plant(W - 0.5, S0 + 0.5);
      return true;
    }
    case 'cashing': {
      SI.box('shopGlass', cx0, 1.06, cz0 + 0.02, cx1, 2.55, cz0 + 0.06, WHITE); SI.deco(cx0, 2.55, cz0 - 0.05, cx1, 2.75, cz1, 0x3a3e44); for (let x = cx0; x <= cx1 + 0.01; x += (cx1 - cx0) / 2) SI.deco(x - 0.04, 1.06, cz0, x + 0.04, 2.55, cz0 + 0.1, 0x3a3e44);
      for (let x = cx0 + 0.6; x < cx1 - 0.3; x += (cx1 - cx0) / 2) SI.deco(x - 0.2, 1.06, cz0 + 0.1, x + 0.2, 1.1, cz1 - 0.05, 0x8a8e94, 'metal');
      vq(true, 'x', cx0 + 0.2, cx0 + 2.0, 2.58, 2.95, cz1 + 0.01, 1, VUV.vs_cashall); if (wN.a1 - wN.a0 > 2) vq(true, 'x', wN.a0 + 0.2, wN.a0 + 2.0, 2.3, 2.75, S0 + 0.02, 1, VUV.vs_payday);
      stanchions(cx0 + 0.6, cz1 + 1.0, cx0 + 0.6, Math.min(D - 2.4, cz1 + 3.6)); stanchions(cx0 + 1.8, cz1 + 1.0, cx0 + 1.8, Math.min(D - 2.4, cz1 + 3.0));
      if (wO.axis === 'z') for (let k = 0; k < 3; k++) seatAt(L, wO.at + wO.n * 0.4, wO.a0 + 0.8 + k * 0.6, wO.n > 0 ? Math.PI / 2 : -Math.PI / 2, 'wait', 0x8a8a8a);
      { const ax = fdx + (fdx > W / 2 ? -1.5 : 1.5); SI.solid(ax - 0.35, 0, D - 0.65, ax + 0.35, 1.7, D - 0.05, 0x2a3a4a); SI.qz('venueGlow', ax - 0.2, ax + 0.2, 1.15, 1.45, D - 0.66, -1, VUV.ar_title, [0.4, 0.7, 1]); SI.qz('shopGlow', ax - 0.3, ax + 0.3, 1.5, 1.65, D - 0.66, -1, UV.sign_atm, [1, 1, 1]); }
      return true;
    }
    case 'bank': return bankFloor(L, A, wN, wO, wC, c, h);
    case 'hotel': return hotelFloor(L, A, wN, wO, wC, c);
    case 'corporate': return towerLobby(L, A, wN, wO, wC, c);
    case 'cinema': return cinemaLobby(L, A, wN, wO, wC, c);
    case 'club': return clubFloor(L, A, wN, wO, wC, c);
    case 'gas': {
      h.aisles('snacks', 1.5, Math.max(2, Math.floor(ad / 2.3)), 'grocery'); if (wN.a1 - wN.a0 > 1.2) SI.fridges(L, wN.axis, wN.a0, wN.a1, wN.at, wN.n); h.wallRun(wO, 'cans', 1.9, 5); h.behind('smokes', 1.8);
      if (wC.a1 - wC.a0 > 1.8) { const a0 = wC.a0 + 0.2, a1 = Math.min(wC.a1, a0 + 1.8); SI.wbox(wC.axis, a0, a1, 0, 0.95, wC.at, wC.n, 0.6, 0x5a3a24, 'wood'); for (let k = 0; k < 3; k++) { const a = a0 + 0.3 + k * 0.55, u = wC.at + wC.n * 0.3; SI.deco(wC.axis === 'z' ? u - 0.12 : a - 0.12, 0.95, wC.axis === 'z' ? a - 0.12 : u - 0.12, wC.axis === 'z' ? u + 0.12 : a + 0.12, 1.4, wC.axis === 'z' ? a + 0.12 : u + 0.12, 0x1c1c20); } }
      SI.sign(wO.axis, (wO.a0 + wO.a1) / 2 - 0.9, (wO.a0 + wO.a1) / 2 + 0.9, 2.4, 2.85, wO.at, wO.n, 'sale');
      return true;
    }
    case 'dealer': {
      // three cars on turntables, sales desks along the long wall, a coffee bar by the counter
      V.spots.cars = [];
      const spots = [[A.x0 + aw * 0.27, czm - ad * 0.22, 0.7], [A.x0 + aw * 0.73, czm - ad * 0.22, -0.7], [A.x0 + aw * 0.5, czm + ad * 0.26, 1.57]];
      for (const [x, z, yaw] of spots) { SI.cyl('flat', x, z, 2.7, 2.7, 0, 0.06, 24, 0x2a2c30); SI.cyl('neon', x, z, 2.72, 2.72, 0.055, 0.065, 24, [0.4, 0.8, 1.2]); SI.light(x, H - 0.6, z, [1, 1, 1], 0.45, 4.5); V.spots.cars.push({ x: X(x), z: Z(z), yaw }); }
      if (wO.axis === 'z') for (let k = 0; k < 2; k++) { const z = wO.a0 + 1.2 + k * 3.2; if (z > wO.a1 - 0.8) break; screenDesk(L, wO.at + wO.n * 1.2, z, wO.n > 0 ? -Math.PI / 2 : Math.PI / 2, 'worker', 0xe8e8ec); seatAt(L, wO.at + wO.n * 2.3, z, wO.n > 0 ? -Math.PI / 2 : Math.PI / 2, 'wait', 0x1c1c20); }
      SI.sign(wN.axis, (wN.a0 + wN.a1) / 2 - 1.0, (wN.a0 + wN.a1) / 2 + 1.0, 3.2, 3.7, wN.at, wN.n, 'sale');
      for (let a = wN.a0 + 0.4; a < wN.a1 - 1.4; a += 3.5) SI.picture(wN.axis, a, a + 1.2, 1.4, 2.6, wN.at, wN.n, UV.poster);
      plant(0.6, D - 0.7, 1.2); plant(W - 0.6, D - 0.7, 1.2);
      return true;
    }
    default: return false;
  }
}

// ---- the bank: marble, a teller line behind glass, queue ropes, glass-walled managers' offices, an ATM by the door
function bankFloor(L, A, wN, wO, wC, c) {
  const R = SI.R, { cx0, cx1, cz0, cz1, fdx, S0, D, W, H } = c, V = L.v;
  SI.box('shopGlass', cx0, 1.06, cz0 + 0.02, cx1, 2.6, cz0 + 0.06, WHITE);
  SI.deco(cx0 - 0.05, 2.6, cz0 - 0.05, cx1 + 0.05, 2.95, cz1 + 0.05, 0x3a2414, 'wood');
  const nWin = Math.max(2, Math.floor((cx1 - cx0) / 2.2)), ww = (cx1 - cx0) / nWin; V.spots.tellers = [];
  for (let i = 0; i <= nWin; i++) { const x = cx0 + i * ww; SI.deco(x - 0.04, 1.06, cz0 - 0.3, x + 0.04, 2.6, cz1 - 0.05, 0x2a1a10, 'wood'); }
  for (let i = 0; i < nWin; i++) { const x = cx0 + (i + 0.5) * ww; vq(true, 'x', x - 0.55, x + 0.55, 2.65, 2.9, cz1 + 0.06, 1, VUV.vs_teller); SI.deco(x - 0.25, 1.06, cz0 + 0.12, x + 0.25, 1.1, cz1 - 0.1, 0x8a8e94, 'metal'); SI.light(x, 2.2, cz1 + 0.4, [1, 0.92, 0.75], 0.18, 1.6); V.spots.tellers.push({ x: X(x), z: Z(S0 + 0.75), yaw: 0 }); }
  // queue ropes snaking in front of the windows, two writing desks
  const qz = cz1 + 1.3; stanchions(cx0 + 0.6, qz, cx1 - 0.6, qz); stanchions(cx0 + 1.2, qz + 1.2, cx1 - 0.6, qz + 1.2);
  for (let k = 0; k < 2; k++) { const x = A.x0 + aw3(A) * (0.3 + k * 0.4), z = Math.min(A.z1 - 0.6, qz + 3.4); if (Math.abs(x - fdx) < 1.6) continue; SI.solid(x - 0.6, 0, z - 0.25, x + 0.6, 1.1, z + 0.25, 0x3a2414, 'wood'); SI.deco(x - 0.62, 1.1, z - 0.27, x + 0.62, 1.14, z + 0.27, 0x1c1c20); }
  // pillars
  for (const [px, pz] of [[1.2, D - 2.0], [W - 1.2, D - 2.0]]) { SI.cyl('imarble', px, pz, 0.36, 0.36, 0, H, 14, 0xe8e0d0); SI.cyl('flat', px, pz, 0.46, 0.46, 0, 0.18, 14, 0x3a2414); SI.addCol(px - 0.36, pz - 0.36, px + 0.36, pz + 0.36, 0, H); }
  // the managers' offices along the far wall: glass fronts with a door gap, a desk and chairs each
  if (wO.axis === 'z') { const n = wO.n, at = wO.at, d = 3.3, x1 = at + n * d; V.spots.bankers = [];
    for (let k = 0; k < 2; k++) { const z0 = S0 + 0.4 + k * 3.7, z1 = z0 + 3.4; if (z1 > D - 3.4) break; const xs = Math.min(at, x1), xe = Math.max(at, x1);
      SI.box('shopGlass', x1 - 0.03, 0, z0, x1 + 0.03, 2.6, z0 + 1.3, WHITE); SI.box('shopGlass', x1 - 0.03, 0, z0 + 2.3, x1 + 0.03, 2.6, z1, WHITE); SI.addCol(x1 - 0.05, z0, x1 + 0.05, z0 + 1.3, 0, 2.6); SI.addCol(x1 - 0.05, z0 + 2.3, x1 + 0.05, z1, 0, 2.6);
      SI.deco(x1 - 0.05, 2.6, z0, x1 + 0.05, 2.75, z1, 0x2a2a2e); SI.solid(xs, 0, z1 - 0.06, xe, 2.75, z1 + 0.06, 0xd8d4cc); for (const zz of [z0, z0 + 1.3, z0 + 2.3, z1]) SI.deco(x1 - 0.04, 0, zz - 0.03, x1 + 0.04, 2.6, zz + 0.03, 0x2a2a2e);
      const dx = at + n * 1.5, dz = z0 + 1.6; screenDesk(L, dx, dz, n > 0 ? Math.PI / 2 : -Math.PI / 2, null, 0x3a2414); SI.chair(at + n * 0.55, dz, n > 0 ? Math.PI / 2 : -Math.PI / 2, 0x1c1c22); V.spots.bankers.push({ x: X(at + n * 0.6), z: Z(dz), yaw: n > 0 ? Math.PI / 2 : -Math.PI / 2, y: 0.05, anim: 'sit' });
      seatAt(L, at + n * 2.45, dz - 0.35, n > 0 ? -Math.PI / 2 : Math.PI / 2, 'client', 0x5a1a1a); plant(at + n * 0.35, z1 - 0.4, 0.8); SI.light(at + n * 1.6, H - 0.6, (z0 + z1) / 2, [1, 0.95, 0.85], 0.35, 2.6); } }
  // ATM, benches, the clock, flags of nothing in particular
  { const ax = fdx + (fdx > W / 2 ? -2.0 : 2.0); SI.solid(ax - 0.4, 0, D - 0.7, ax + 0.4, 1.75, D - 0.05, 0x1a3a5a); SI.qz('venueGlow', ax - 0.22, ax + 0.22, 1.15, 1.45, D - 0.71, -1, VUV.ar_title, [0.4, 0.8, 1.1]); SI.qz('shopGlow', ax - 0.3, ax + 0.3, 1.5, 1.65, D - 0.71, -1, UV.sign_atm, [1, 1, 1]); }
  if (wC.a1 - wC.a0 > 2) { const s = sofa(wC.at + wC.n * 0.55, (wC.a0 + wC.a1) / 2, 'z', 2.2, wC.n, 0x3a2414); for (const q of s) V.seats.push({ ...q, y: 0.1, anim: 'sit', who: 'wait' }); }
  for (let x = 2; x < W - 1; x += 3.4) for (let z = S0 + 2.4; z < D - 1; z += 3.2) { SI.lamp(x, z, H, 'panel', [0.95, 0.96, 1.0]); }
  void R; void wN;
  return true;
}
const aw3 = (A) => A.x1 - A.x0;

// ---- the hotel: front desk with key cubbies, the elevator bank, a sitting area on a big rug, a luggage cart, a chandelier
function hotelFloor(L, A, wN, wO, wC, c) {
  const { cx0, cx1, cz0, cz1, fdx, S0, D, W, H } = c, V = L.v;
  vq(false, 'x', cx0 + 0.3, cx1 - 0.3, 1.25, 2.45, S0 + 0.03, 1, VUV.keys);
  SI.cyl('shiny', (cx0 + cx1) / 2 + 0.6, cz1 - 0.15, 0.05, 0.06, 1.06, 1.12, 8, [1.2, 1.0, 0.5]);
  SI.wq('venueGlow', 'x', (cx0 + cx1) / 2 - 1.0, (cx0 + cx1) / 2 + 1.0, 1.15, 1.55, cz1 + 0.07, 1, VUV.vs_reception, [1, 1, 1]);
  // the elevators on the far wall
  if (wO.axis === 'z') { const n = wO.n, at = wO.at, zm = (wO.a0 + wO.a1) / 2; for (const e of [-1, 1]) elevatorDoor('z', zm + e * 1.2, at, n); vq(true, 'z', zm - 1.0, zm + 1.0, 2.85, 3.25, at + n * 0.02, n, VUV.vs_lift); V.marks.push({ type: 'elevator', x: X(at + n * 1.2), z: Z(zm), r: 1.4, yaw: n > 0 ? Math.PI / 2 : -Math.PI / 2 }); SI.light(at + n * 0.8, 2.6, zm, [1, 0.85, 0.65], 0.3, 2.2); }
  // a sitting area: two sofas facing over a coffee table on a big rug, floor lamps, plants
  const sx = clamp((A.x0 + A.x1) / 2 + (wO.n > 0 ? 1.2 : -1.2), Math.min(2.4, W / 2), Math.max(W - 2.4, W / 2)), sz = (A.z0 + A.z1) / 2; // the rug and its lamps inside a narrow lobby too
  rug(sx - 2.2, sz - 1.8, sx + 2.2, sz + 1.8, 0x7a2a2a, 0xb8905a);
  for (const [dz, n] of [[-1.15, 1], [1.15, -1]]) for (const s of sofa(sx, sz + dz, 'x', 2.2, n, 0x3a2a4a)) V.seats.push({ ...s, y: 0.1, anim: 'sit', who: 'guest' });
  SI.solid(sx - 0.6, 0, sz - 0.35, sx + 0.6, 0.42, sz + 0.35, 0x3a2414, 'wood'); SI.cyl('flat', sx, sz, 0.08, 0.06, 0.42, 0.62, 8, 0xe8e8e8); for (let k = 0; k < 4; k++) SI.deco(sx - 0.05 + Math.cos(k) * 0.05, 0.62, sz - 0.05 + Math.sin(k) * 0.05, sx + 0.05 + Math.cos(k) * 0.05, 0.75, sz + 0.05 + Math.sin(k) * 0.05, 0xe85a7a);
  lampStand(clamp(sx - 2.0, 0.35, W - 0.35), sz - 1.4); lampStand(clamp(sx + 2.0, 0.35, W - 0.35), sz + 1.4);
  for (const [px, pz] of [[0.6, D - 0.7], [W - 0.6, D - 0.7], [0.6, S0 + 0.6], [W - 0.6, S0 + 0.6]]) if (Math.abs(px - fdx) > 1.4) plant(px, pz, 1.2);
  { const lx = cx1 + 0.9, lz = cz1 + 0.7; if (lx < W - 1) { SI.deco(lx - 0.5, 0.15, lz - 0.3, lx + 0.5, 0.2, lz + 0.3, 0xd8b040, 'shiny'); for (const e of [-0.48, 0.48]) SI.deco(lx + e - 0.02, 0.2, lz - 0.02, lx + e + 0.02, 1.9, lz + 0.02, 0xd8b040, 'shiny'); SI.deco(lx - 0.5, 1.88, lz - 0.02, lx + 0.5, 1.92, lz + 0.02, 0xd8b040, 'shiny'); SI.deco(lx - 0.4, 0.2, lz - 0.25, lx - 0.0, 0.85, lz + 0.2, 0x3a2a1a); SI.deco(lx + 0.05, 0.2, lz - 0.2, lx + 0.38, 0.6, lz + 0.18, 0x7a1a1a); } }
  // the chandelier and warm wall washers
  const chx = W / 2, chz = (S0 + D) / 2; SI.deco(chx - 0.01, H - 0.8, chz - 0.01, chx + 0.01, H, chz + 0.01, 0xd8b040); for (let k = 0; k < 8; k++) { const a = k * TAU / 8; SI.cyl('neon', chx + Math.cos(a) * 0.55, chz + Math.sin(a) * 0.55, 0.05, 0.04, H - 1.15, H - 1.0, 6, [2.6, 2.1, 1.4]); SI.deco(chx + Math.cos(a) * 0.55 - 0.01, H - 1.0, chz + Math.sin(a) * 0.55 - 0.01, chx + Math.cos(a) * 0.55 + 0.01, H - 0.8, chz + Math.sin(a) * 0.55 + 0.01, 0xd8b040); }
  SI.light(chx, H - 1.3, chz, [1, 0.85, 0.6], 0.6, 5.5);
  for (let x = 1.8; x < W - 1; x += 3.6) SI.light(x, H - 0.4, D - 1.2, [1, 0.85, 0.6], 0.3, 3.4); SI.light(W / 2, H - 0.5, S0 + 1.6, [1, 0.9, 0.7], 0.4, 4);
  for (let a = wC.a0 + 0.4; a < wC.a1 - 1.2; a += 2.4) SI.picture(wC.axis, a, a + 1.2, 1.5, 2.5, wC.at, wC.n, UV.photo);
  void wN; void cx0;
  return true;
}

// ---- the office tower: security desk, turnstiles across the lobby, elevators behind them, marble and a sculpture
function towerLobby(L, A, wN, wO, wC, c) {
  const { cx0, cx1, cz0, cz1, sideX, inward, fdx, S0, D, W, H } = c, V = L.v;
  // turnstiles: pedestals with glass flaps (pooled) and gate colliders venues.js opens for pass holders
  const tz = S0 + (D - S0) * 0.45, tx0 = Math.max(cx0, cx1) + (inward > 0 ? 0.6 : 0), tx1 = inward > 0 ? W - 0.2 : Math.min(cx0, cx1) - 0.6, ta = inward > 0 ? tx0 : 0.2, tb = inward > 0 ? tx1 : tx1;
  const lanes = Math.max(2, Math.floor((tb - ta) / 1.15)), lw = (tb - ta) / lanes; V.turn = [];
  for (let k = 0; k <= lanes; k++) { const x = ta + k * lw; SI.solid(x - 0.14, 0, tz - 0.5, x + 0.14, 1.0, tz + 0.5, 0x3a3e44, 'metal'); SI.glow(x - 0.15, 1.0, tz - 0.45, x + 0.15, 1.02, tz + 0.45, k % 2 ? [0.3, 2.4, 0.6] : [0.3, 2.4, 0.6]); }
  for (let k = 0; k < lanes; k++) { const x0 = ta + k * lw + 0.14, x1 = ta + (k + 1) * lw - 0.14; const col = SI.addCol(x0, tz - 0.05, x1, tz + 0.05, 0, 1.6, { noCam: true }); V.turn.push({ x: X((x0 + x1) / 2), z: Z(tz), w: x1 - x0, col }); }
  V.spots.turnstile = { x: X((ta + tb) / 2), z: Z(tz + 1.2), z0: Z(tz) };
  // glass barriers close the gaps between the turnstiles and the walls
  for (const [a, b] of inward > 0 ? [[0, ta], [tb, W]] : [[0, ta], [tb, W]]) if (b - a > 0.05) { SI.box('shopGlass', a, 0, tz - 0.03, b, 1.3, tz + 0.03, WHITE); SI.deco(a, 1.3, tz - 0.04, b, 1.34, tz + 0.04, 0x3a3e44, 'metal'); SI.addCol(a, tz - 0.05, b, tz + 0.05, 0, 1.6); }
  // elevators on the partition, behind the barrier
  const em = (wN.a0 + wN.a1) / 2; for (const e of [-1.6, 0, 1.6]) if (em + e > wN.a0 + 0.8 && em + e < wN.a1 - 0.8) elevatorDoor('x', em + e, S0, 1);
  vq(true, 'x', em - 1.0, em + 1.0, 2.9, 3.3, S0 + 0.02, 1, VUV.vs_lift); V.marks.push({ type: 'elevator', x: X(em), z: Z(S0 + 1.3), r: 1.6, yaw: 0 });
  // the desk: screens and a sign-in book
  for (let k = 0; k < 2; k++) { const z = (cz0 + cz1) / 2 - 0.5 + k; SI.B.rbox('flat', X(sideX + inward * 1.55), Z(z), 0.22, 0.02, 1.1, 1.42, Math.PI / 2, C(0x16171a)); SI.B.rbox('venueGlow', X(sideX + inward * 1.53), Z(z), 0.2, 0.004, 1.12, 1.4, Math.PI / 2, [0.3, 0.6, 0.4]); }
  SI.wq('venueGlow', 'z', (cz0 + cz1) / 2 - 1.0, (cz0 + cz1) / 2 + 1.0, 1.15, 1.5, Math.max(cx0, cx1) * (inward > 0 ? 1 : 0) + Math.min(cx0, cx1) * (inward > 0 ? 0 : 1) + inward * 0.01, inward, VUV.vs_security, [1, 1, 1]);
  // a sculpture and planters on the public side, benches by the window
  const sx = (A.x0 + A.x1) / 2 + (fdx > W / 2 ? -2.2 : 2.2), sz = D - 3.2; SI.solid(sx - 0.6, 0, sz - 0.6, sx + 0.6, 0.45, sz + 0.6, 0x1c1c20); for (let k = 0; k < 4; k++) SI.B.rbox('shiny', X(sx), Z(sz), 0.32 - k * 0.05, 0.08, 0.45 + k * 0.55, 0.95 + k * 0.55, k * 0.7, [0.8, 0.6, 0.3]);
  for (const [px, pz] of [[0.7, D - 0.8], [W - 0.7, D - 0.8], [0.7, tz + 1.4], [W - 0.7, tz + 1.4]]) if (Math.abs(px - fdx) > 1.4) plant(px, pz, 1.3);
  for (let x = 1.8; x < W - 1; x += 3.4) for (let z = S0 + 1.8; z < D - 1; z += 3.2) SI.lamp(x, z, H, 'panel', [0.95, 0.97, 1.0]);
  void wO; void wC;
  return true;
}

// ---- the cinema lobby: concessions with a popcorn machine, lightbox posters, ropes, the doors to Screen 1
function cinemaLobby(L, A, wN, wO, wC, c) {
  const R = SI.R, { cx0, cx1, cz0, cz1, fdx, S0, D, W, H } = c, V = L.v;
  { const px = cx0 + 0.5; SI.deco(px - 0.35, 1.06, cz0 + 0.1, px + 0.35, 1.06 + 0.85, cz1 - 0.05, 0xc81c1c); SI.box('shopGlass', px - 0.3, 1.25, cz0 + 0.12, px + 0.3, 1.85, cz1 - 0.07, WHITE); SI.glow(px - 0.28, 1.26, cz0 + 0.14, px + 0.28, 1.5, cz1 - 0.1, [2.6, 2.2, 0.8]); SI.light(px, 1.5, cz1 + 0.3, [1, 0.85, 0.4], 0.25, 1.5); }
  { const sx = cx1 - 0.8; SI.deco(sx - 0.4, 1.06, cz0 + 0.1, sx + 0.4, 1.6, cz0 + 0.45, 0x1c1c22); for (let k = 0; k < 4; k++) SI.deco(sx - 0.3 + k * 0.2, 1.3, cz0 + 0.45, sx - 0.25 + k * 0.2, 1.4, cz0 + 0.55, 0x8a8e94, 'metal'); }
  for (let k = 0; k < 3; k++) { const a = cx0 + 0.4 + k * (cx1 - cx0 - 0.8) / 3; SI.picture('x', a, a + (cx1 - cx0 - 1.2) / 3, 2.1, 2.9, S0, 1, UV.menu, true); }
  vq(true, 'x', (cx0 + cx1) / 2 - 1.1, (cx0 + cx1) / 2 + 1.1, 3.0, 3.45, S0 + 0.02, 1, VUV.vs_concess);
  // lightbox posters along both long walls
  for (const w of [wO, wC]) for (let a = w.a0 + 0.3, k = 0; a < w.a1 - 1.0; a += 1.6, k++) { SI.wbox(w.axis, a - 0.05, a + 0.95, 1.05, 2.65, w.at, w.n, 0.08, 0x1c1c1c, 'flat', { collide: false }); SI.wq('venueGlow', w.axis, a, a + 0.9, 1.1, 2.6, w.at + w.n * 0.085, w.n, VUV['mv' + (k % 4)], [0.95, 0.95, 0.95]); }
  // the doors to the auditorium on the partition, ropes leading there
  if (wN.a1 - wN.a0 > 2.4) { const dx = wN.a1 - 1.3; doorLeaf('x', dx - 0.95, dx - 0.02, S0, 1, 0x5a1a1a, 2.3); doorLeaf('x', dx + 0.02, dx + 0.95, S0, 1, 0x5a1a1a, 2.3); vq(true, 'x', dx - 0.8, dx + 0.8, 2.5, 2.85, S0 + 0.05, 1, VUV.vs_screen); V.marks.push({ type: 'screen', x: X(dx), z: Z(S0 + 0.9), r: 1.2, yaw: 0 }); stanchions(dx - 1.2, S0 + 1.2, dx - 1.2, S0 + 3.8); }
  // a cardboard standee and a bench
  { const x = fdx + (fdx > W / 2 ? -2.4 : 2.4), z = D - 2.4; if (x > 1 && x < W - 1) { SI.deco(x - 0.5, 0, z - 0.05, x + 0.5, 1.9, z + 0.05, 0x1c1c1c); SI.qz('venueAtlas', x - 0.48, x + 0.48, 0.05, 1.85, z + 0.055, 1, VUV['mv' + R.int(0, 3)]); SI.addCol(x - 0.5, z - 0.1, x + 0.5, z + 0.1, 0, 1.9); } }
  for (let x = 1.8; x < W - 1; x += 3.2) for (let z = S0 + 2.0; z < D - 1; z += 3.0) SI.light(x, H - 0.4, z, [1, 0.5, 0.45], 0.3, 3.4);
  for (const z of [S0 + 0.1, D - 0.1]) SI.glow(0.3, H - 0.3, z - 0.02, W - 0.3, H - 0.26, z + 0.02, [2.6, 0.4, 0.4]);
  L.amb = [0.46, 0.38, 0.4];
  return true;
}

// ---- the nightclub
function clubFloor(L, A, wN, wO, wC, c) {
  const R = SI.R, { cx0, cx1, cz0, cz1, sideX, inward, fdx, S0, D, W, H } = c, V = L.v;
  // the bar: a lit backbar on the side wall, stools in front, an LED strip under the bar top
  SI.wbox('z', cz0 + 0.1, cz1 - 0.1, 1.15, 3.0, sideX, inward, 0.32, 0x1a1010, 'flat', { collide: false });
  for (let z = cz0 + 0.2; z < cz1 - 0.3; z += 2.4) SI.wq('shopGlow', 'z', z, Math.min(cz1 - 0.15, z + 2.3), 1.2, 2.95, sideX + inward * 0.33, inward, UV.backbar, [0.8, 0.6, 0.9]);
  const bx = Math.max(cx0, cx1) * (inward > 0 ? 1 : 0) + Math.min(cx0, cx1) * (inward > 0 ? 0 : 1);
  SI.glow(bx + inward * 0.0, 0.18, cz0, bx + inward * 0.02, 0.22, cz1, [2.6, 0.3, 2.2]);
  for (let z = cz0 + 0.5; z < cz1 - 0.3; z += 0.85) { const x = bx + inward * 0.55; SI.stool(x, z, 0x1c1c22, 0.78); V.seats.push({ x: X(x + inward * 0.05), z: Z(z), yaw: inward > 0 ? -Math.PI / 2 : Math.PI / 2, y: 0.28, anim: 'sit', who: 'bar' }); }
  V.spots.bars = [{ x: X(bx + inward * 1.2), z: Z((cz0 + cz1) / 2), yaw: inward > 0 ? -Math.PI / 2 : Math.PI / 2 }];
  SI.light(sideX + inward * 1.0, 2.6, (cz0 + cz1) / 2, [1, 0.4, 0.9], 0.5, 3.4);
  // the DJ booth on a riser against the partition, speaker stacks, the LED wall behind (pooled, animated)
  // (sized for a 20 m room; in place a club can have a narrow bay, so every piece keeps inside the walls it has)
  const dm = W / 2, dz1 = S0 + 2.3, bw = Math.min(2.4, W / 2 - 0.2), cw = Math.min(1.3, bw - 0.1), spk = Math.min(3.3, W / 2 - 0.75);
  SI.solid(dm - bw, 0, S0, dm + bw, 0.9, dz1, 0x101014); SI.glow(dm - bw, 0.86, dz1, dm + bw, 0.9, dz1 + 0.02, [0.3, 2.4, 2.8]);
  SI.solid(dm - cw, 0.9, dz1 - 0.7, dm + cw, 1.95, dz1 - 0.1, 0x16161c); SI.qz('venueGlow', dm - cw + 0.05, dm + cw - 0.05, 1.0, 1.85, dz1 - 0.095, 1, VUV.led, [0.9, 0.9, 0.9]); SI.qy('venueAtlas', dm - cw + 0.1, dm + cw - 0.1, dz1 - 0.68, dz1 - 0.12, 1.955, VUV.decks);
  for (const e of [-1, 1]) { const sx = dm + e * spk; SI.solid(sx - 0.55, 0, S0 + 0.1, sx + 0.55, 2.6, S0 + 1.0, 0x0c0c10); for (let k = 0; k < 3; k++) { SI.cyl('flat', sx, S0 + 1.0, 0.3 - k * 0.06, 0.3 - k * 0.06, 0.4 + k * 0.85, 0.42 + k * 0.85, 10, 0x2a2a30); } }
  V.spots.dj = { x: X(dm), z: Z(S0 + 0.9), y: 0.9, yaw: 0 };
  V.led = { x: X(dm), z: Z(S0 + 0.06), y: 2.0, w: Math.min(6.4, W - 0.4), h: 2.8 };
  vq(true, 'x', dm - 1.2, dm + 1.2, 4.0, 4.5, S0 + 0.05, 1, VUV.vs_dj);
  // the dance floor (pooled LED tiles) under a truss with moving heads
  const hx = Math.min(4.5, W / 2 - 0.3), fx0 = dm - hx, fx1 = dm + hx, fz0 = dz1 + 0.8, fz1 = Math.min(D - 3.4, fz0 + 7.2);
  V.dance = { x0: X(fx0), z0: Z(fz0), x1: X(fx1), z1: Z(fz1) };
  SI.deco(fx0 - 0.1, 0, fz0 - 0.1, fx1 + 0.1, 0.012, fz1 + 0.1, 0x0c0c10);
  const ty = H - 0.7; for (const z of [fz0, fz1]) SI.deco(fx0, ty, z - 0.08, fx1, ty + 0.16, z + 0.08, 0x3a3a40, 'metal'); for (const x of [fx0, fx1]) SI.deco(x - 0.08, ty, fz0, x + 0.08, ty + 0.16, fz1, 0x3a3a40, 'metal'); for (const x of [fx0, fx1]) for (const z of [fz0, fz1]) SI.deco(x - 0.04, ty + 0.16, z - 0.04, x + 0.04, H, z + 0.04, 0x3a3a40, 'metal');
  V.heads = []; for (let k = 0; k < 6; k++) V.heads.push({ x: X(fx0 + (fx1 - fx0) * ((k % 3) + 0.5) / 3), y: ty - 0.05, z: Z(k < 3 ? fz0 : fz1) });
  // the VIP corner behind a rope, a sofa round a low table with an ice bucket
  const vw = Math.min(6.2, W - 0.4), vx0 = wO.n > 0 ? 0.2 : W - 0.2 - vw, vx1 = vx0 + vw, vz0 = S0 + 0.2, vz1 = S0 + 4.8, vin = wO.n;
  SI.B.flat('paint', X(vx0), Z(vz0), X(vx1), Z(vz1), 0.006, 1, C(0x3a1a2a, 1)); SI.glow(vx0, 0.02, vz1 - 0.02, vx1, 0.04, vz1 + 0.02, [2.6, 2.0, 0.5]);
  const edgeX = vin > 0 ? vx1 : vx0; SI.solid(edgeX - 0.08, 0, vz0 + 2.0, edgeX + 0.08, 1.0, vz1, 0x2a1a20); SI.solid(Math.min(vx0, vx1) + (vin > 0 ? 0 : 1.6), 0, vz1 - 0.08, Math.max(vx0, vx1) - (vin > 0 ? 1.6 : 0), 1.0, vz1 + 0.08, 0x2a1a20);
  const ropeX0 = vin > 0 ? vx1 - 1.6 : vx0, ropeX1 = vin > 0 ? vx1 : vx0 + 1.6; for (const x of [ropeX0, ropeX1]) { SI.cyl('shiny', x, vz1, 0.04, 0.04, 0, 1.0, 6, [1.2, 1.0, 0.5]); SI.cyl('shiny', x, vz1, 0.15, 0.15, 0, 0.03, 8, [1.2, 1.0, 0.5]); }
  V.vipRope = { x: X((ropeX0 + ropeX1) / 2), z: Z(vz1), x0: X(ropeX0), x1: X(ropeX1), col: SI.addCol(ropeX0, vz1 - 0.06, ropeX1, vz1 + 0.06, 0, 1.4, { noCam: true }) };
  SI.deco(Math.min(ropeX0, ropeX1), 0.82, vz1 - 0.02, Math.max(ropeX0, ropeX1), 0.86, vz1 + 0.02, 0x8a1420);
  V.vipSeats = []; for (const s of sofa((vx0 + vx1) / 2, vz0 + 0.55, 'x', Math.min(4.4, vw - 0.6), 1, 0x5a1a3a)) { const q = { ...s, y: 0.1, anim: 'sitTalk', who: 'vip' }; V.seats.push(q); V.vipSeats.push(q); }
  const sideV = vin > 0 ? vx0 + 0.5 : vx1 - 0.5; for (const s of sofa(sideV, (vz0 + vz1) / 2 + 0.6, 'z', 2.0, vin, 0x5a1a3a)) { const q = { ...s, y: 0.1, anim: 'sitTalk', who: 'vip' }; V.seats.push(q); V.vipSeats.push(q); }
  const tvx = (vx0 + vx1) / 2, tvz = vz0 + 1.8; SI.solid(tvx - 0.8, 0, tvz - 0.35, tvx + 0.8, 0.42, tvz + 0.35, 0x0c0c10); SI.glow(tvx - 0.8, 0.42, tvz - 0.35, tvx + 0.8, 0.44, tvz + 0.35, [1.4, 1.0, 0.4]); SI.cyl('shiny', tvx, tvz, 0.15, 0.12, 0.44, 0.7, 10, [0.85, 0.85, 0.9]); for (let k = 0; k < 3; k++) SI.cyl('flat', tvx - 0.5 + k * 0.5, tvz + (k % 2) * 0.15, 0.04, 0.04, 0.44, 0.78, 6, 0x1a3a1a);
  SI.light(tvx, 2.2, tvz, [1, 0.7, 0.35], 0.4, 3); V.spots.vipBouncer = { x: X((ropeX0 + ropeX1) / 2 + vin * 0.0), z: Z(vz1 + 0.9), yaw: 0 };
  vq(true, 'z', (vz0 + vz1) / 2 - 0.9, (vz0 + vz1) / 2 + 0.9, 2.6, 3.0, wO.at + wO.n * 0.02, wO.n, VUV.vs_vip);
  // booths along the far wall between the VIP and the bathrooms
  for (let z = vz1 + 1.2; z < D - 5.0; z += 2.1) { booth(L, wO.at + wO.n * 0.62, z, 'z', wO.n, 0x3a1a3a, 0x0c0c10, 'booth'); SI.light(wO.at + wO.n * 0.8, 1.8, z, [0.8, 0.3, 1.0], 0.25, 1.8); }
  // the bathrooms in the front corner: two rooms with stalls, sinks and a mirror
  const bA = wO.at, bn = wO.n, bz0 = D - 3.6; V.bath = [];
  const bw2 = Math.min(2.8, (W - 0.4) / 2); // each room's width: the pair fits the room
  for (let k = 0; k < 2; k++) { const u0 = bA + bn * (k * bw2), u1 = bA + bn * ((k + 1) * bw2), xs = Math.min(u0, u1), xe = Math.max(u0, u1);
    const dmx = (xs + xe) / 2; wallGaps('x', xs, xe, bz0, 0.2, H, [[dmx - 0.45, dmx + 0.45, 2.15]], 0x1c1820);
    SI.solid(xe - 0.08, 0, bz0, xe + 0.08, H, D, 0x1c1820);
    SI.B.flat('paint', X(xs + 0.1), Z(bz0 + 0.12), X(xe - 0.1), Z(D - 0.05), 0.006, 1, C(0x3a3a44, 1));
    for (let s = 0; s < (bw2 >= 2.4 ? 2 : 1); s++) { const sx = xs + 0.35 + s * 1.0; SI.deco(sx - 0.02, 0, D - 1.5, sx + 0.02, 2.0, D - 0.05, 0x5a5a64); SI.deco(sx + 0.98 - 0.02, 0, D - 1.5, sx + 0.98 + 0.02, 2.0, D - 0.05, 0x5a5a64); SI.deco(sx, 0, D - 1.52, sx + 0.7, 2.0, D - 1.48, 0x4a4a54); SI.cyl('flat', sx + 0.5, D - 0.5, 0.18, 0.2, 0, 0.42, 10, 0xe8e8e8); }
    SI.deco(xe - 0.6, 0.85, bz0 + 0.3, xe - 0.1, 0.9, bz0 + 1.6, 0x1c1c20); SI.picture('z', bz0 + 0.4, bz0 + 1.5, 1.2, 2.0, xe - 0.09, -1, UV.mirror); SI.light((xs + xe) / 2, 2.6, bz0 + 1.6, [0.9, 0.95, 1.0], 0.4, 2.2);
    V.bath.push({ x: X((xs + xe) / 2), z: Z(bz0 + 1.3), x0: X(xs), x1: X(xe), z0: Z(bz0), z1: Z(D) }); L.rooms.push({ x0: X(xs), z0: Z(bz0 + 0.1), x1: X(xe), z1: Z(D), y1: H });
    vq(true, 'x', (xs + xe) / 2 - 0.5, (xs + xe) / 2 + 0.5, 2.3, 2.55, bz0 - 0.11, -1, k ? VUV.vs_women : VUV.vs_men); }
  // dark ceiling, a few coloured downlights over the bar and booths
  SI.light(dm, H - 1.0, (fz0 + fz1) / 2, [0.9, 0.4, 1.0], 0.5, 5); SI.light(W / 2, H - 1, D - 2.2, [0.5, 0.4, 1.0], 0.35, 4);
  L.amb = [0.32, 0.28, 0.4];
  void A; void wC; void R; void fdx;
  return true;
}

// ---------------------------------------------------------------- back rooms
export function back(kind, L, o) {
  const { BD, H, left, backNorth, bdx, bdz, s0, s1, outerX, outN, sdx } = o, R = SI.R, V = L.v;
  const inner = left ? s1 : s0;
  const northFree = () => { // free stretches of the north wall, clear of the back door and its keypad
    const lo = Math.min(s0, s1) + 0.3, hi = Math.max(s0, s1) - 0.3; if (!backNorth) return [[lo, hi]];
    return [[lo, bdx - 1.5], [bdx + 1.5, hi]].filter(([a, b]) => b - a > 0.9);
  };
  switch (kind) {
    case 'restaurant': {
      // walk-in cooler in the north-outer corner, the stove line on the longest free north stretch, a prep table, the dish pit
      const wx1 = outerX + outN * 2.3, wz1 = backNorth ? 2.4 : Math.min(2.4, bdz - 0.8), wa = Math.min(outerX, wx1), wb = Math.max(outerX, wx1);
      if (!backNorth || Math.abs(bdx - outerX) > 3.9) {
        const dg = outN > 0 ? [wb - 1.1, wb - 0.2, 2.1] : [wa + 0.2, wa + 1.1, 2.1]; wallGaps('x', wa, wb, wz1, 0.16, H, [dg], 0xd8dce0, 'metal'); SI.solid(wx1 - 0.08, 0, 0, wx1 + 0.08, H, wz1, 0xd8dce0, 'metal');
        L.walkin = { x0: OX + wa, x1: OX + wb, z0: OZ, z1: OZ + wz1 };
        SI.wallShelf(L, 'x', wa + 0.15, wb - 0.15, 0, 1, 2.0, 'cardboard', 4, 0x9aa0a8, false); SI.light((wa + wb) / 2, 2.2, wz1 / 2, [0.6, 0.8, 1.0], 0.4, 2);
        L.rooms.push({ x0: OX + wa, z0: OZ, x1: OX + wb, z1: OZ + wz1, y1: H });
        V.spots.walkin = { x: X((wa + wb) / 2), z: Z(wz1 + 0.6) };
      }
      const cut = (list, c0, c1) => { const out = []; for (const [a, b] of list) { if (b <= c0 || a >= c1) { out.push([a, b]); continue; } if (c0 - a > 0) out.push([a, c0]); if (b - c1 > 0) out.push([c1, b]); } return out; };
      const segs = (L.walkin ? cut(northFree(), wa - 0.3, wb + 0.3) : northFree()).filter(([a, b]) => b - a > 1.2).sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]));
      V.spots.cooks = [];
      if (segs[0]) { const [a, b] = segs[0];
        SI.wbox('x', a, b, 0, 0.9, 0, 1, 0.75, [0.75, 0.77, 0.8], 'metal'); SI.wbox('x', a, b, 0.9, 0.94, 0, 1, 0.78, [0.85, 0.86, 0.9], 'shiny', { collide: false });
        SI.wbox('x', a, b, 0.94, 1.8, 0, 1, 0.02, [0.8, 0.82, 0.86], 'shiny', { collide: false }); SI.wbox('x', a - 0.1, b + 0.1, 1.95, 2.45, 0, 1, 0.95, [0.72, 0.74, 0.78], 'metal', { collide: false });
        for (let x = a + 0.35; x < b - 0.3; x += 0.55) { SI.cyl('flat', x, 0.38, 0.15, 0.15, 0.94, 0.96, 10, 0x1c1c1c); SI.qy('venueGlow', x - 0.12, x + 0.12, 0.26, 0.5, 0.965, VUV.flame, [1, 1, 1]); if (R.chance(0.6)) SI.cyl('shiny', x, 0.38, 0.14, 0.14, 0.97, 1.12 + R.range(0, 0.12), 10, [0.6, 0.6, 0.62]); }
        SI.light((a + b) / 2, 1.5, 0.6, [1.0, 0.6, 0.3], 0.35, 1.8); SI.light((a + b) / 2, 1.85, 0.5, [0.9, 0.95, 1.0], 0.35, 2.2);
        for (let k = 0; k < 2; k++) V.spots.cooks.push({ x: X(a + (b - a) * (0.3 + k * 0.4)), z: Z(1.25), yaw: Math.PI, anim: 'idle' }); }
      if (segs[1]) { const [a, b] = segs[1]; SI.wallShelf(L, 'x', a, b, 0, 1, 2.0, 'cans', 4, 0x9aa0a8, false); }
      // the prep table in the middle, the dish pit along the inner partition
      const pm = (s0 + s1) / 2, pz = BD * 0.55; SI.deco(pm - 1.0, 0.86, pz - 0.4, pm + 1.0, 0.9, pz + 0.4, [0.85, 0.86, 0.9], 'shiny'); SI.deco(pm - 0.95, 0.25, pz - 0.35, pm + 0.95, 0.28, pz + 0.35, [0.7, 0.72, 0.76], 'metal'); for (const [ex, ez] of [[-0.95, -0.35], [0.95, -0.35], [-0.95, 0.35], [0.95, 0.35]]) SI.deco(pm + ex - 0.02, 0, pz + ez - 0.02, pm + ex + 0.02, 0.86, pz + ez + 0.02, [0.7, 0.72, 0.76], 'metal'); SI.addCol(pm - 1.0, pz - 0.4, pm + 1.0, pz + 0.4, 0, 0.9);
      for (let k = 0; k < 4; k++) SI.deco(pm - 0.8 + k * 0.4, 0.9, pz - 0.2, pm - 0.55 + k * 0.4, 0.93, pz + 0.15, R.pick([0xe8e8e0, 0xd84a2a, 0x4a9a3a, 0xe8c060]));
      V.spots.cooks.push({ x: X(pm), z: Z(pz + 0.75), yaw: Math.PI, anim: 'idle' });
      const dz0 = 1.9, dz1 = Math.max(dz0 + 1, BD - 1.9); SI.wbox('z', dz0, dz1, 0, 0.92, inner, -outN, 0.7, [0.75, 0.77, 0.8], 'metal'); SI.wbox('z', dz0 + 0.2, dz0 + 0.9, 0.85, 0.93, inner + -outN * 0.05, -outN, 0.55, 0x3a4a5a, 'flat', { collide: false }); for (let k = 0; k < 6; k++) SI.cyl('flat', inner - outN * 0.35, dz1 - 0.4, 0.12, 0.12, 0.92 + k * 0.025, 0.94 + k * 0.025, 10, 0xf4f4f0);
      if (PASS) SI.deco(PASS.x0, 1.0, BD - 0.35, PASS.x1, 1.05, BD + 0.05, [0.85, 0.86, 0.9], 'shiny');
      SI.B.flat('paint', X(Math.min(s0, s1) + 0.05), Z(0.05), X(Math.max(s0, s1) - 0.05), Z(BD - 0.05), 0.004, 1, C(0x8a3a2a, 1));
      SI.lamp(pm, BD * 0.35, H, 'panel', [0.95, 0.97, 1.0]);
      return true;
    }
    case 'florist': {
      // the walk-in cooler: racks of buckets under a cold light
      const hues = [[0xe8344a, 0xf06a8a], [0xf0f0e8, 0xb880e0], [0xffd23d, 0xff8a2a]];
      for (const [a, b] of northFree()) { SI.wallShelf(L, 'x', a, b, 0, 1, 2.0, 'cardboard', 3, 0x9aa0a8, false); for (let x = a + 0.3; x < b - 0.2; x += 0.45) bucket(x, 0.35, 0.83, R.pick(hues), R); }
      for (let x = Math.min(s0, s1) + 1.0; x < Math.max(s0, s1) - 1.0; x += 0.5) if (Math.abs(x - sdx) > 0.8) bucket(x, BD - 0.5, 0, R.pick(hues), R);
      SI.light((s0 + s1) / 2, 2.4, BD / 2, [0.6, 0.85, 1.1], 0.5, 3); SI.B.flat('paint', X(Math.min(s0, s1) + 0.05), Z(0.05), X(Math.max(s0, s1) - 0.05), Z(BD - 0.05), 0.004, 1, C(0x5a6a72, 1));
      return true;
    }
    case 'gym': {
      // the locker room: lockers along the walls, benches, two shower stalls
      for (const [a, b] of northFree()) lockerRow('x', a, b, 0, 1);
      const lz0 = backNorth ? 1.2 : 0.3, lz1 = BD - 1.0; if (!backNorth || Math.abs(bdz - lz0) > 99) lockerRow('z', lz0, Math.min(lz1, backNorth ? lz1 : bdz - 1.4), outerX, outN, 0x6a4a3a);
      const bm = (s0 + s1) / 2; for (const dz of [BD * 0.45]) { SI.solid(bm - 1.4, 0, dz - 0.18, bm + 1.4, 0.45, dz + 0.18, 0x6a4a30, 'wood'); }
      const sx = inner - outN * 0.2; for (let k = 0; k < 2; k++) { const z0 = 1.9 + k * 1.1; SI.deco(sx - outN * 1.0 - 0.02, 0, z0, sx + 0.02, 2.1, z0 + 0.04, 0xe8eef0, 'shiny'); SI.cyl('shiny', sx - outN * 0.5, z0 + 0.5, 0.06, 0.06, 2.0, 2.05, 8, [0.8, 0.82, 0.86]); }
      SI.B.flat('paint', X(Math.min(s0, s1) + 0.05), Z(0.05), X(Math.max(s0, s1) - 0.05), Z(BD - 0.05), 0.004, 1, C(0x8ab0c0, 1));
      SI.wq('venueGlow', 'x', sdx - 0.6, sdx + 0.6, 2.3, 2.55, BD - 0.02, -1, VUV.vs_lockers, [1, 1, 1]);
      return true;
    }
    case 'club': {
      // storage: kegs, cases of bottles, crates, a FIRE EXIT sign by the back door
      for (const [a, b] of northFree()) { for (let x = a + 0.35; x < b - 0.3; x += 0.6) { SI.cyl('shiny', x, 0.4, 0.24, 0.24, 0, 0.62, 10, [0.7, 0.72, 0.76]); SI.cyl('shiny', x, 0.4, 0.24, 0.24, 0.62, 1.24, 10, [0.7, 0.72, 0.76]); } SI.addCol(a, 0.1, b, 0.7, 0, 1.3); }
      SI.crates((s0 + s1) / 2, BD * 0.5, 3); SI.crates((s0 + s1) / 2 + outN * 1.2, BD * 0.55, 2, 0.5);
      if (backNorth) SI.wq('venueGlow', 'x', bdx - 0.9, bdx + 0.9, 2.45, 2.75, 0.02, 1, VUV.vs_fire, [1, 1, 1]);
      return true;
    }
    case 'bank': {
      // the staff side: lockers, a break table, the stairwell down to the vault level
      const segs = northFree(); if (segs[0]) lockerRow('x', segs[0][0], segs[0][1], 0, 1, 0x3a4a5a);
      const tm = (s0 + s1) / 2; if (!(o.plan && o.plan.stair)) { SI.cyl('flat', tm, BD * 0.5, 0.45, 0.45, 0.72, 0.75, 12, 0xd8d8d0); SI.cyl('flat', tm, BD * 0.5, 0.05, 0.05, 0, 0.72, 6, 0x2a2a2e); SI.addCol(tm - 0.4, BD * 0.5 - 0.4, tm + 0.4, BD * 0.5 + 0.4, 0, 0.75); for (let k = 0; k < 3; k++) { const a = k * 2.1; SI.chair(tm + Math.sin(a) * 0.75, BD * 0.5 + Math.cos(a) * 0.75, a + Math.PI, 0x3a3a40); } } // in place the stair to the vault takes this room
      // the stair door on the outer wall, clear of a side back door
      let sz = BD - 1.6; if (!backNorth && Math.abs(sz - bdz) < 2.2) sz = bdz > BD / 2 ? bdz - 2.4 : bdz + 2.4; sz = clamp(sz, 1.0, BD - 1.2);
      if (o.plan && o.plan.stair) { const st = o.plan.stair; SI.wq('venueGlow', 'x', st.x0 + 0.1, st.x1 - 0.1, 2.35, 2.6, BD - 0.02, -1, VUV.vs_stairs, [1, 1, 1]); V.spots.stairsTop = { x: X((st.x0 + st.x1) / 2), z: Z(st.zt + 0.5), yaw: Math.PI }; return true; }
      doorLeaf('z', sz - 0.55, sz + 0.55, outerX, outN, 0x5a5e64); SI.wq('venueGlow', 'z', sz - 0.6, sz + 0.6, 2.35, 2.6, outerX + outN * 0.06, outN, VUV.vs_stairs, [1, 1, 1]);
      V.spots.stairsTop = { x: X(outerX + outN * 0.8), z: Z(sz), yaw: outN > 0 ? -Math.PI / 2 : Math.PI / 2 };
      return true;
    }
    case 'hotel': {
      for (const [a, b] of northFree()) { SI.wallShelf(L, 'x', a, b, 0, 1, 2.2, 'detergent', 4, 0x8a8e94, false); for (let x = a + 0.2; x < b - 0.4; x += 0.5) SI.qz('venueAtlas', x, x + 0.4, 0.25, 0.65, 0.47, 1, VUV.towels); }
      SI.crates((s0 + s1) / 2, BD * 0.55, 2);
      return true;
    }
    default: return false;
  }
}

// ---------------------------------------------------------------- annexes (built beside the shop, reached by stairs, elevator or doors)
// roof: how thick the ceiling's collider is (a vault 3.6 m down keeps its own under the street: 1 m would reach 0.4 m above it)
function annexRoom(L, x0, z0, x1, z1, H, floorMat, floorHex, wallHex, ceilHex = 0xe8e8e4, wallMat = 'flat', gaps = {}, roof = 1) {
  const B = SI.B; B.flat(floorMat, X(x0), Z(z0), X(x1), Z(z1), 0, floorMat.startsWith('i') ? 3 : 4, C(floorHex, 1.2));
  B.quad('flat', X(x0), H, Z(z0), X(x1), H, Z(z0), X(x1), H, Z(z1), X(x0), H, Z(z1), 0, -1, 0, 0, 0, 1, 1, ...C(ceilHex, 0.9));
  const t = 0.25, hd = 2.25;
  const wx = (a0, a1, b0, b1, g) => { if (!g) { SI.solid(a0, 0, b0, a1, H, b1, wallHex, wallMat, { noTop: true }); return; } SI.solid(a0, 0, b0, g[0], H, b1, wallHex, wallMat, { noTop: true }); SI.solid(g[1], 0, b0, a1, H, b1, wallHex, wallMat, { noTop: true }); if ((g[2] || hd) < H) SI.solid(g[0], g[2] || hd, b0, g[1], H, b1, wallHex, wallMat, { noTop: true }); };
  const wz = (a0, a1, b0, b1, g) => { if (!g) { SI.solid(a0, 0, b0, a1, H, b1, wallHex, wallMat, { noTop: true }); return; } SI.solid(a0, 0, b0, a1, H, g[0], wallHex, wallMat, { noTop: true }); SI.solid(a0, 0, g[1], a1, H, b1, wallHex, wallMat, { noTop: true }); if ((g[2] || hd) < H) SI.solid(a0, g[2] || hd, g[0], a1, H, g[1], wallHex, wallMat, { noTop: true }); };
  wx(x0 - t, x1 + t, z0 - t, z0, gaps.n); wx(x0 - t, x1 + t, z1, z1 + t, gaps.s); wz(x0 - t, x0, z0, z1, gaps.w); wz(x1, x1 + t, z0, z1, gaps.e);
  SI.addCol(x0, z0, x1, z1, H, H + roof);
  L.rooms.push({ x0: X(x0), z0: Z(z0), x1: X(x1), z1: Z(z1), y1: H });
  const b = L.bounds; b.x0 = Math.min(b.x0, X(x0) - 1); b.z0 = Math.min(b.z0, Z(z0) - 1); b.x1 = Math.max(b.x1, X(x1) + 1); b.z1 = Math.max(b.z1, Z(z1) + 1); b.y1 = Math.max(b.y1, H);
}
const area = (x0, z0, x1, z1, o) => ({ x0: X(x0), z0: Z(z0), x1: X(x1), z1: Z(z1), ...o });

export function annex(kind, L, o) {
  if (o.plan && !o.plan.annex) return; // in place without room for this venue's annex
  const R = SI.R, V = L.v, AX = o.W + 14;
  if (kind === 'bank') {
    // the vault level: a stair landing, a barred gate, the deposit-box room, the round vault door and the vault itself
    const H = 3.0, ax = AX;
    annexRoom(L, ax, 0, ax + 13, 10, H, 'concrete', 0x8a8a84, 0xc8c4b8, 0xd8d8d4, 'concrete', o.plan ? { n: [ax + 0.3, ax + 1.5, H] } : {}, o.plan ? 0.45 : 1); // in place the stair comes down through this gap: no lintel to hit your head on
    SI.solid(ax, 0, 3.9, ax + 1.2, H, 4.1, 0xc8c4b8, 'concrete'); SI.solid(ax + 2.8, 0, 3.9, ax + 8, H, 4.1, 0xc8c4b8, 'concrete'); // landing | boxes
    SI.solid(ax + 4, 0, 0, ax + 13, H, 4.1, 0x9a968c, 'concrete'); // solid rock beside the landing
    SI.solid(ax + 7.9, 0, 4.1, ax + 8.5, H, 6.0, 0x6a6e74, 'metal'); SI.solid(ax + 7.9, 0, 8.0, ax + 8.5, H, 10, 0x6a6e74, 'metal'); SI.solid(ax + 7.9, 2.4, 6.0, ax + 8.5, H, 8.0, 0x6a6e74, 'metal'); // the vault wall with its doorway
    if (!o.plan) for (let k = 0; k < 6; k++) SI.deco(ax + 0.3, k * 0.42, 0.2 + k * 0.5, ax + 1.6, k * 0.42 + 0.06, 0.7 + k * 0.5, 0x8a8a84, 'concrete');
    // deposit boxes on three walls of the box room and the back of the vault
    for (const [axis, a0, a1, at, n] of [['x', ax + 0.2, ax + 7.8, 9.98, -1], ['z', 4.3, 9.8, ax + 0.02, 1], ['x', ax + 3.0, ax + 7.8, 4.12, 1], ['z', 4.8, 9.6, ax + 12.98, -1]]) { SI.wbox(axis, a0, a1, 0.3, 2.5, at, n, 0.06, 0x6a5a3a, 'metal', { collide: false }); for (let a = a0; a < a1 - 0.2; a += 1.4) SI.wq('venueAtlas', axis, a, Math.min(a1, a + 1.4), 0.32, 2.48, at + n * 0.065, n, VUV.boxes); }
    SI.solid(ax + 3.2, 0, 6.4, ax + 5.6, 0.92, 7.4, [0.7, 0.72, 0.76], 'metal'); SI.lamp(ax + 4, 7, H, 'panel', [0.95, 0.97, 1.0]); SI.lamp(ax + 2, 2, H, 'panel', [0.95, 0.97, 1.0]); SI.lamp(ax + 10.5, 7, H, 'panel', [1, 0.95, 0.85]);
    SI.wq('venueGlow', 'x', ax + 1.2, ax + 2.8, 2.45, 2.75, 3.88, -1, VUV.vs_vault, [1, 1, 1]);
    V.vault = { gate: { x: X(ax + 2.0), z: Z(4.0), x0: X(ax + 1.2), x1: X(ax + 2.8), col: SI.addCol(ax + 1.2, 3.95, ax + 2.8, 4.05, 0, H) },
      door: { x: X(ax + 8.2), z: Z(7.0), hx: X(ax + 8.5), hz: Z(6.0), col: SI.addCol(ax + 7.95, 6.0, ax + 8.45, 8.0, 0, 2.4) },
      carts: [{ x: X(ax + 10.0), z: Z(5.4) }, { x: X(ax + 11.6), z: Z(5.4) }, { x: X(ax + 10.0), z: Z(8.8) }, { x: X(ax + 11.6), z: Z(8.8) }], gold: { x: X(ax + 12.4), z: Z(7.0) },
      boxes: [{ x: X(ax + 2.0), z: Z(9.3) }, { x: X(ax + 5.5), z: Z(9.3) }, { x: X(ax + 0.7), z: Z(6.5) }, { x: X(ax + 12.3), z: Z(5.2) }],
      landing: { x: X(ax + 2.0), z: Z(1.4), yaw: 0 }, up: { x: X(ax + 1.0), z: Z(0.9) } };
    for (const cpos of V.vault.carts) { const cx = cpos.x - OX, cz = cpos.z - OZ; SI.deco(cx - 0.5, 0.15, cz - 0.35, cx + 0.5, 0.2, cz + 0.35, [0.7, 0.72, 0.76], 'metal'); for (const [ex, ez] of [[-0.45, -0.3], [0.45, -0.3], [-0.45, 0.3], [0.45, 0.3]]) SI.cyl('flat', cx + ex, cz + ez, 0.05, 0.05, 0, 0.12, 6, 0x1c1c1c); SI.addCol(cx - 0.5, cz - 0.35, cx + 0.5, cz + 0.35, 0, 0.9); }
    SI.wbox('z', 6.0, 8.0, 0, 1.6, ax + 12.98, -1, 0.5, [0.7, 0.72, 0.76], 'metal');
    V.areas.vault = area(ax, 0, ax + 13, 10, { spawn: V.vault.landing, tint: 0xe8eeff, level: 0.8, lights: [[X(ax + 4), H - 0.3, Z(7), 0xf0f4ff, 16], [X(ax + 10.5), H - 0.3, Z(7), 0xfff0d8, 14], [X(ax + 2), H - 0.3, Z(2), 0xf0f4ff, 10]] });
    return;
  }
  if (kind === 'hotel') {
    // the corridor upstairs and the room you rent
    const H = 2.8, cx = AX, cz1 = 22; const fl = 2 + R.int(1, 6);
    const mineK = o.plan ? 2 * (R.int(0, Math.floor((cz1 - 1.5 - 3.2) / 3.2))) + 1 : -1, mineZ = 3.2 + Math.floor(mineK / 2) * 3.2; // in place: an east-side door, so the room can open off it
    annexRoom(L, cx, 0, cx + 3, cz1, H, 'icarpet', 0x6a2a3a, 0xe8dcc4, 0xf0ece4, 'ipaper', o.plan ? { e: [mineZ - 0.48, mineZ + 0.48] } : {});
    SI.B.flat('paint', X(cx + 0.7), Z(0.2), X(cx + 2.3), Z(cz1 - 0.2), 0.006, 1, C(0x9a3a2a, 1));
    elevatorDoor('x', cx + 1.5, 0, 1); V.marks.push({ type: 'elevator', x: X(cx + 1.5), z: Z(1.3), r: 1.3, area: 'corridor', yaw: 0 });
    const doors = []; let k = 0; for (let z = 3.2; z < cz1 - 1.5; z += 3.2) for (const [at, n] of [[cx, 1], [cx + 3, -1]]) { k++; const num = fl * 100 + k; if (!(o.plan && k - 1 === mineK)) doorLeaf('z', z - 0.48, z + 0.48, at, n, 0x5a3a24); plateNum('z', z, at + n * 0.03, n, 1.65, num); doors.push({ x: X(at + n * 0.7), z: Z(z), num, yaw: n > 0 ? -Math.PI / 2 : Math.PI / 2 }); SI.cyl('neon', at + n * 0.06, z + 0.85, 0.05, 0.04, 2.0, 2.2, 6, [2.4, 1.9, 1.2]); SI.light(at + n * 0.3, 2.1, z + 0.85, [1, 0.8, 0.55], 0.28, 1.8); }
    windowView('x', cx + 0.5, cx + 2.5, 0.9, 2.4, cz1, -1);
    SI.solid(cx + 2.3, 0, cz1 - 3.0, cx + 3, 1.2, cz1 - 2.2, 0xd8d8dc, 'metal'); SI.wq('neon', 'z', cz1 - 2.9, cz1 - 2.3, 0.9, 1.1, cx + 2.29, -1, [0, 0, 1, 1], [0.4, 0.8, 1.2]);
    const mine = o.plan ? doors[mineK] : doors[R.int(0, doors.length - 1)]; V.hotel = { floor: fl, doors, mine };
    V.areas.corridor = area(cx, 0, cx + 3, cz1, { spawn: { x: X(cx + 1.5), z: Z(1.8), yaw: 0 }, tint: 0xffe8cc, level: 0.9, lights: [[X(cx + 1.5), H - 0.3, Z(5), 0xffd8a8, 9], [X(cx + 1.5), H - 0.3, Z(13), 0xffd8a8, 9], [X(cx + 1.5), H - 0.3, Z(20), 0xffd8a8, 8]] });
    // the room
    const rx = AX + 8, rw = 6, rd = 7;
    annexRoom(L, rx, 0, rx + rw, rd, H, 'icarpet', 0xb8a890, 0xece4d4, 0xf4f0e8, 'ipaper', o.plan ? { n: [rx + 0.57, rx + 1.53] } : {});
    if (o.plan) V.hotel.roomDoor = { x: X(rx + 0.6), z: Z(-0.12), corr: { x: X(cx + 3), z: Z(mineZ) } }; else doorLeaf('x', rx + 0.6, rx + 1.5, 0, 1, 0x5a3a24); V.marks.push({ type: 'roomdoor', x: X(rx + 1.05), z: Z(0.9), r: 1.0, area: 'room' });
    const bx0 = rx + rw - 2.3; SI.solid(bx0 - 0.08, 0, 0, bx0 + 0.08, H, 1.6, 0xe8e8e4); SI.solid(bx0 - 0.08, 0, 2.5, bx0 + 0.08, H, 2.6, 0xe8e8e4); SI.solid(bx0, 0, 2.5, rx + rw, H, 2.6, 0xe8e8e4); // bathroom walls, doorway at z 1.6-2.5
    SI.B.flat('paint', X(bx0 + 0.1), Z(0.05), X(rx + rw - 0.05), Z(2.45), 0.006, 1, C(0xe8eef0, 1)); SI.solid(rx + rw - 1.0, 0, 0.1, rx + rw - 0.1, 0.55, 1.6, 0xf4f4f4); SI.cyl('flat', bx0 + 0.55, 0.45, 0.2, 0.22, 0, 0.42, 10, 0xf4f4f4); SI.deco(bx0 + 0.15, 0.85, 1.9, bx0 + 0.7, 0.92, 2.42, 0xf4f4f4); SI.picture('z', 1.95, 2.4, 1.2, 1.9, bx0 + 0.09, 1, UV.mirror); SI.light(bx0 + 1.1, 2.4, 1.2, [0.95, 0.97, 1], 0.35, 1.8);
    L.rooms.push({ x0: X(bx0), z0: Z(0), x1: X(rx + rw), z1: Z(2.5), y1: H });
    // bed against the far wall with nightstands and lamps, a desk, an armchair, the TV, the window
    const bdx = rx + 2.2, bz1 = rd - 0.1; SI.solid(bdx - 1.0, 0, bz1 - 2.1, bdx + 1.0, 0.5, bz1, 0x3a2a1a, 'wood'); SI.deco(bdx - 0.95, 0.5, bz1 - 2.05, bdx + 0.95, 0.62, bz1 - 0.1, 0xf4f0e8); SI.deco(bdx - 0.96, 0.52, bz1 - 1.6, bdx + 0.96, 0.66, bz1 - 0.6, 0x7a2a2a); for (const e of [-0.45, 0.45]) SI.deco(bdx + e - 0.3, 0.62, bz1 - 0.55, bdx + e + 0.3, 0.75, bz1 - 0.15, 0xf8f8f4); SI.deco(bdx - 1.05, 0, bz1 - 0.12, bdx + 1.05, 1.4, bz1, 0x3a2a1a, 'wood');
    for (const e of [-1.45, 1.45]) { SI.solid(bdx + e - 0.25, 0, bz1 - 0.5, bdx + e + 0.25, 0.55, bz1, 0x3a2a1a, 'wood'); SI.cyl('flat', bdx + e, bz1 - 0.25, 0.1, 0.12, 0.55, 0.85, 8, 0xe8dcc0); SI.light(bdx + e, 0.9, bz1 - 0.3, [1, 0.8, 0.55], 0.3, 1.6); }
    V.spots.bed = { x: X(bdx + 1.3), z: Z(bz1 - 1.6) };
    SI.solid(rx + 0.1, 0, 2.2, rx + 0.6, 0.75, 3.6, 0x3a2a1a, 'wood'); SI.deco(rx + 0.1, 0.75, 2.4, rx + 0.14, 1.45, 3.4, 0x101014); SI.wq('venueGlow', 'z', 2.45, 3.35, 0.8, 1.4, rx + 0.145, 1, VUV.film1, [0.7, 0.7, 0.7]);
    windowView('x', rx + 0.8, bx0 - 0.4, 0.8, 2.4, rd, -1);
    SI.solid(rx + 0.3, 0, rd - 1.6, rx + 0.9, 0.45, rd - 0.9, 0x5a3a4a); SI.lamp(rx + rw / 2 - 0.5, rd / 2, H, 'warm', [1, 0.85, 0.65]);
    V.areas.room = area(rx, 0, rx + rw, rd, { spawn: { x: X(rx + 1.05), z: Z(1.4), yaw: 0 }, tint: 0xffe8cc, level: 0.95, lights: [[X(rx + 2.4), H - 0.3, Z(3.5), 0xffd8b0, 10], [X(bx0 + 1.1), H - 0.3, Z(1.2), 0xf0f4ff, 6], [X(rx + 2.2), 1.0, Z(rd - 0.5), 0xffc080, 5]] });
    return;
  }
  if (kind === 'corporate') {
    // the office floor: elevator lobby, reception, open-plan pods, two meeting rooms, a kitchenette, the corner office with the safe
    const H = 3.2, ox = AX, w = 26, d = 20;
    annexRoom(L, ox, 0, ox + w, d, H, 'icarpet', 0x5a6068, 0xe8e8e4, 0xf0f0ee);
    for (let x = ox + 0.6; x < ox + w - 0.6; x += 4) windowView('x', x, Math.min(ox + w - 0.6, x + 3.6), 0.9, 2.8, d, -1);
    for (let z = 0.8; z < d - 0.6; z += 4) windowView('z', z, Math.min(d - 0.6, z + 3.6), 0.9, 2.8, ox + w, -1);
    elevatorDoor('x', ox + 1.6, 0, 1); elevatorDoor('x', ox + 3.4, 0, 1); V.marks.push({ type: 'elevator', x: X(ox + 2.5), z: Z(1.4), r: 1.5, area: 'floor', yaw: 0 });
    SI.solid(ox + 0.6, 0, 4.0, ox + 3.6, 1.05, 4.6, 0xe8e8ec); SI.wq('venueGlow', 'x', ox + 0.8, ox + 3.4, 1.4, 2.3, 0.02, 1, VUV.screen, [0.8, 0.8, 0.8]);
    // pods of four desks with low partitions
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const px = ox + 7 + i * 4.2, pz = 4.5 + j * 6.0; SI.solid(px - 1.5, 0, pz - 0.03, px + 1.5, 1.25, pz + 0.03, 0x8a96a0); SI.solid(px - 0.03, 0, pz - 1.5, px + 0.03, 1.25, pz + 1.5, 0x8a96a0); for (const [dx, dz, yaw] of [[-0.75, -0.75, 0], [0.75, -0.75, 0], [-0.75, 0.75, Math.PI], [0.75, 0.75, Math.PI]]) screenDesk(L, px + dx, pz + dz * 0.75, yaw === 0 ? Math.PI : 0, 'worker', 0xd8d8d4); SI.lamp(px, pz, H, 'panel', [0.95, 0.97, 1.0]); }
    // meeting rooms on the east wall
    for (let k = 0; k < 2; k++) { const z0 = 0.2 + k * 6.6, z1 = z0 + 6.0, mx0 = ox + w - 6; SI.box('shopGlass', mx0 - 0.03, 0, z0, mx0 + 0.03, H, z0 + 4.2, WHITE); SI.addCol(mx0 - 0.04, z0, mx0 + 0.04, z0 + 4.2, 0, H); SI.solid(mx0, 0, z1 - 0.06, ox + w, H, z1 + 0.06, 0xe8e8e4); for (const zz of [z0, z0 + 4.2]) SI.deco(mx0 - 0.04, 0, zz - 0.03, mx0 + 0.04, H, zz + 0.03, 0x2a2a2e);
      const tx = mx0 + 3, tz = (z0 + z1) / 2; SI.solid(tx - 0.6, 0, tz - 1.8, tx + 0.6, 0.76, tz + 1.8, 0x3a2a1a, 'wood'); for (let s = 0; s < 3; s++) { SI.chair(tx - 0.95, tz - 1.2 + s * 1.2, Math.PI / 2, 0x1c1c22); SI.chair(tx + 0.95, tz - 1.2 + s * 1.2, -Math.PI / 2, 0x1c1c22); } SI.wq('venueGlow', 'x', tx - 1.2, tx + 1.2, 1.2, 2.4, z0 + 0.02, 1, VUV.screen, [0.9, 0.9, 0.9]); SI.lamp(tx, tz, H, 'panel', [0.95, 0.97, 1]); L.rooms.push({ x0: X(mx0), z0: Z(z0), x1: X(ox + w), z1: Z(z1), y1: H }); }
    // the kitchenette by the south windows, a printer and plants
    SI.solid(ox + 0.2, 0, d - 0.8, ox + 4.6, 0.92, d - 0.2, 0xe8e4dc); SI.solid(ox + 4.7, 0, d - 0.85, ox + 5.5, 1.9, d - 0.2, 0xe8e8e4); SI.deco(ox + 1.0, 0.92, d - 0.7, ox + 1.4, 1.3, d - 0.4, 0x1c1c20); SI.cyl('flat', ox + 6.2, d - 0.5, 0.15, 0.15, 1.0, 1.45, 10, [0.55, 0.75, 0.95]); SI.solid(ox + 6.0, 0, d - 0.7, ox + 6.4, 1.0, d - 0.3, 0xe8e8e4);
    SI.solid(ox + 0.3, 0, 8.0, ox + 1.2, 1.05, 9.0, 0xd8d8d4); for (const [px, pz] of [[ox + 0.6, 6], [ox + 5.6, 2.0], [ox + 18.5, 18.6], [ox + 0.6, 16]]) plant(px - OX * 0 - 0, pz, 1.2);
    // the corner office: glass front, a big desk, a couch, a bookcase and the safe
    const cx0 = ox + w - 6.5, cz0 = 13.6; SI.box('shopGlass', cx0 - 0.03, 0, cz0, cx0 + 0.03, H, d - 1.4, WHITE); SI.addCol(cx0 - 0.04, cz0, cx0 + 0.04, d - 1.4, 0, H); SI.solid(cx0, 0, cz0 - 0.06, ox + w, H, cz0 + 0.06, 0xe8e8e4); SI.deco(cx0 - 0.05, 0, d - 1.4, cx0 + 0.05, 2.2, d - 1.35, 0x2a2a2e);
    SI.solid(cx0 + 2.2, 0.72, cz0 + 2.0, cx0 + 4.6, 0.78, cz0 + 3.0, 0x2a1a10, 'wood'); SI.deco(cx0 + 2.3, 0, cz0 + 2.1, cx0 + 4.5, 0.72, cz0 + 2.2, 0x2a1a10, 'wood'); SI.addCol(cx0 + 2.2, cz0 + 2.0, cx0 + 4.6, cz0 + 3.0, 0, 0.8); SI.chair(cx0 + 3.4, cz0 + 3.6, Math.PI, 0x1c1410); V.spots.exec = { x: X(cx0 + 3.4), z: Z(cz0 + 3.65), yaw: Math.PI, y: 0.05, anim: 'sit' };
    SI.B.rbox('flat', X(cx0 + 3.0), Z(cz0 + 2.3), 0.26, 0.02, 0.8, 1.12, Math.PI, C(0x16171a)); SI.B.rbox('venueGlow', X(cx0 + 3.0), Z(cz0 + 2.32), 0.24, 0.004, 0.82, 1.1, Math.PI, [0.35, 0.55, 0.85]);
    for (const s of sofa(cx0 + 1.0, cz0 + 2.9, 'z', 2.0, 1, 0x1c1410)) void s; SI.wallShelf(L, 'x', cx0 + 0.6, cx0 + 3.4, cz0 + 0.06, 1, 2.2, 'books', 5, 0x2a1a10, false);
    rug(cx0 + 1.6, cz0 + 1.4, cx0 + 5.4, d - 1.8, 0x4a3a2a, 0x6a5a40); SI.lamp(cx0 + 3.2, cz0 + 3.2, H, 'warm', [1, 0.88, 0.7]);
    L.rooms.push({ x0: X(cx0), z0: Z(cz0), x1: X(ox + w), z1: Z(d), y1: H });
    // the safe moves up here (the shop safe, cameras and alarm still work as everywhere else)
    if (L._safeCol) L._safeCol.dead = true;
    const sfx = ox + w - 0.6, sfz = d - 0.8; L.spots.safe = { x: X(sfx), z: Z(sfz), yaw: -Math.PI / 2, stand: { x: X(sfx - 1.05), z: Z(sfz) } }; SI.addCol(sfx - 0.42, sfz - 0.4, sfx + 0.42, sfz + 0.4, 0, 1.1);
    if (L.cams[3]) L.cams[3] = { x: X(cx0 + 0.3), y: H - 0.25, z: Z(cz0 + 0.3), look: { x: X(sfx), y: 0.8, z: Z(sfz) }, type: 'box', zone: 'office' };
    V.areas.floor = area(ox, 0, ox + w, d, { spawn: { x: X(ox + 2.5), z: Z(2.0), yaw: 0 }, tint: 0xf4f8ff, level: 1.1, lights: [[X(ox + 9), H - 0.3, Z(7), 0xf4f8ff, 24], [X(ox + 18), H - 0.3, Z(10), 0xf4f8ff, 22], [X(cx0 + 3), H - 0.3, Z(cz0 + 3), 0xffe8c8, 12]] });
    return;
  }
  if (kind === 'cinema') {
    // Screen 1: rows of seats facing the big screen (a pooled plane that shows the film)
    const H = 6.0, ax = AX, w = 14, d = 18;
    annexRoom(L, ax, 0, ax + w, d, H, 'icarpet', 0x3a1018, 0x2a1418, 0x141010);
    V.screen = { x: X(ax + w / 2), z: Z(0.15), y: 3.6, w: 11, h: 4.6 }; SI.deco(ax + w / 2 - 5.8, 1.15, 0.05, ax + w / 2 + 5.8, 6.0, 0.12, 0x050505);
    V.seatsFilm = [];
    for (let r = 0; r < 8; r++) { const z = 6.0 + r * 1.3; for (let s = 0; s < 10; s++) { const x = ax + 1.6 + s * 0.6 + (s >= 5 ? 1.6 : 0); SI.deco(x - 0.25, 0.4, z - 0.25, x + 0.25, 0.48, z + 0.25, 0x8a1a24); SI.deco(x - 0.25, 0.48, z + 0.2, x + 0.25, 1.05, z + 0.3, 0x8a1a24); SI.deco(x - 0.3, 0, z - 0.2, x - 0.26, 0.7, z + 0.25, 0x1c1c1c); V.seatsFilm.push({ x: X(x), z: Z(z - 0.02), yaw: Math.PI, y: 0.15, anim: 'sit', who: 'film' }); } SI.addCol(ax + 1.3, z - 0.3, ax + 4.3, z + 0.32, 0, 1.0); SI.addCol(ax + 5.9, z - 0.3, ax + 8.9 + 1.6, z + 0.32, 0, 1.0); SI.glow(ax + 4.5, 0.01, z + 0.4, ax + 5.7, 0.02, z + 0.45, [0.6, 0.4, 0.2]); }
    for (const x of [ax + 0.08, ax + w - 0.08]) for (let z = 4; z < d - 1; z += 4) { SI.cyl('neon', x, z, 0.08, 0.06, 2.6, 2.8, 6, [1.4, 0.8, 0.5]); SI.light(x + (x < ax + 1 ? 0.3 : -0.3), 2.7, z, [1, 0.6, 0.4], 0.22, 1.8); }
    SI.wq('neon', 'x', ax + w / 2 - 0.4, ax + w / 2 + 0.4, 2.3, 2.5, d - 0.02, -1, [0, 0, 1, 1], [0.3, 1.4, 0.5]);
    V.marks.push({ type: 'exitscreen', x: X(ax + w / 2), z: Z(d - 0.9), r: 1.0, area: 'screen', yaw: Math.PI });
    V.areas.screen = area(ax, 0, ax + w, d, { spawn: { x: X(ax + w / 2), z: Z(d - 1.6), yaw: Math.PI }, tint: 0x8a90a8, level: 0.3, lights: [[X(ax + w / 2), 4, Z(3), 0x8aa0ff, 14], [X(ax + w / 2), 3, Z(10), 0x604040, 6], [X(ax + w / 2), 2.5, Z(d - 2), 0x604030, 5]] });
    return;
  }
}

// ---------------------------------------------------------------- pooled animated props (created once)
const VP = { made: false };
export function initProps(si, scene) {
  if (VP.made) return; VP.made = true;
  const atlas = getVenueAtlas();
  si.mats.venueAtlas = new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true });
  si.mats.venueGlow = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true });
  for (const k of ['venueGlow']) { si.mats[k].userData.noShadow = true; si.mats[k].userData.noReceive = true; }
  const g = VP.group = new THREE.Group(); g.name = 'venue props'; scene.add(g);
  const add = (m) => { m.visible = false; g.add(m); return m; };
  // the dance floor: instanced LED tiles, colours set per frame
  const tg = new THREE.BoxGeometry(0.86, 0.02, 0.86); tg.translate(0, 0.012, 0);
  VP.tiles = add(new THREE.InstancedMesh(tg, new THREE.MeshBasicMaterial({ color: 0xffffff }), 120)); VP.tiles.count = 0; VP.tiles.frustumCulled = false; VP.tiles.setColorAt(0, new THREE.Color(1, 1, 1));
  // moving heads: additive cones hung from the truss; lasers: thin additive bars fanning from the DJ booth
  const cone = new THREE.ConeGeometry(1, 1, 20, 4, true); cone.translate(0, -0.5, 0);
  { const p = cone.attributes.position, col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const k = Math.pow(1 + p.getY(i), 1.6) * 0.95 + 0.03; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k; } cone.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
  VP.beams = []; for (let k = 0; k < 6; k++) { const m = add(new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xff40ff, vertexColors: true, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }))); m.renderOrder = 7; VP.beams.push(m); }
  const bar = new THREE.BoxGeometry(0.018, 0.018, 1); bar.translate(0, 0, 0.5);
  VP.lasers = []; for (let k = 0; k < 8; k++) { const m = add(new THREE.Mesh(bar, new THREE.MeshBasicMaterial({ color: 0x40ff60, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))); m.renderOrder = 7; VP.lasers.push(m); }
  // the mirror ball and the fog
  VP.ball = add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), new THREE.MeshStandardMaterial({ color: 0xd8d8e0, roughness: 0.05, metalness: 1, flatShading: true })));
  const ft = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t; })();
  VP.fog = []; for (let k = 0; k < 6; k++) { const m = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: ft, color: 0x8a70c0, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))); m.renderOrder = 6; VP.fog.push(m); }
  VP.led = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: atlas, color: 0xffffff })));
  { const uv = VUV.led, a = VP.led.geometry.attributes.uv; a.setXY(0, uv[0], uv[3]); a.setXY(1, uv[2], uv[3]); a.setXY(2, uv[0], uv[1]); a.setXY(3, uv[2], uv[1]); }
  // the bank: a barred gate and the round vault door on its hinge, cash on the carts, gold
  VP.gate = new THREE.Group(); add(VP.gate); { const m = new THREE.MeshStandardMaterial({ color: 0x5a5e64, roughness: 0.4, metalness: 0.8 }); for (let k = 0; k <= 10; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.6, 0.035), m); b.position.set(-0.8 + k * 0.16, 1.3, 0); VP.gate.add(b); } for (const y of [0.15, 1.3, 2.5]) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.06, 0.05), m); b.position.set(0, y, 0); VP.gate.add(b); } }
  VP.vdoor = new THREE.Group(); add(VP.vdoor); { const m = new THREE.MeshStandardMaterial({ color: 0x8a8e94, roughness: 0.3, metalness: 0.9 }); const d = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.45, 28), m); d.rotation.z = Math.PI / 2; d.position.set(0, 1.15, 1.0); VP.vdoor.add(d); const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.2, 16), new THREE.MeshStandardMaterial({ color: 0xc8a050, roughness: 0.3, metalness: 1 })); hub.rotation.z = Math.PI / 2; hub.position.set(-0.3, 1.15, 1.0); VP.vdoor.add(hub); for (let k = 0; k < 3; k++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.9), hub.material); s.position.set(-0.42, 1.15, 1.0); s.rotation.x = k * Math.PI / 3; VP.vdoor.add(s); } VP.vlcd = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.12), new THREE.MeshBasicMaterial({ color: 0xff3020 })); VP.vlcd.rotation.y = -Math.PI / 2; VP.vlcd.position.set(-0.24, 1.85, 1.0); VP.vdoor.add(VP.vlcd); }
  const cashG = new THREE.BoxGeometry(0.9, 0.12, 0.6); { const uv = VUV.cashcart, a = cashG.attributes.uv; for (let k = 0; k < a.count; k++) a.setXY(k, uv[0] + (uv[2] - uv[0]) * a.getX(k), uv[1] + (uv[3] - uv[1]) * a.getY(k)); }
  const cashM = new THREE.MeshLambertMaterial({ map: atlas }); VP.cash = []; for (let k = 0; k < 4; k++) { const grp = new THREE.Group(); add(grp); for (let j = 0; j < 5; j++) { const m = new THREE.Mesh(cashG, cashM); m.position.y = 0.26 + j * 0.13; grp.add(m); } VP.cash.push(grp); }
  const goldG = new THREE.BoxGeometry(0.4, 0.5, 1.6); { const uv = VUV.gold, a = goldG.attributes.uv; for (let k = 0; k < a.count; k++) a.setXY(k, uv[0] + (uv[2] - uv[0]) * a.getX(k), uv[1] + (uv[3] - uv[1]) * a.getY(k)); } VP.gold = add(new THREE.Mesh(goldG, cashM));
  // turnstile flaps
  VP.flaps = []; for (let k = 0; k < 8; k++) VP.flaps.push(add(new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, 0.02), si.mats.shopGlass)));
  // the cinema screen: a canvas the film is drawn into
  const fc = document.createElement('canvas'); fc.width = 256; fc.height = 112; VP.filmCtx = fc.getContext('2d'); VP.filmTex = new THREE.CanvasTexture(fc); VP.filmTex.colorSpace = THREE.SRGBColorSpace;
  VP.film = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: VP.filmTex })));
  void MATS;
}
export function hideProps() { if (!VP.made) return; for (const c of VP.group.children) c.visible = false; VP.tiles.count = 0; VP.on = null; }
export function placeProps(si, L) {
  if (!VP.made) return; hideProps(); const V = L.v; VP.on = { kind: L.kind, L };
  if (V.dance) { const d = V.dance, nx = Math.floor((d.x1 - d.x0) / 0.9), nz = Math.floor((d.z1 - d.z0) / 0.9), m = new THREE.Matrix4(); let n = 0; VP.tileGrid = { nx, nz }; for (let j = 0; j < nz; j++) for (let i = 0; i < nx && n < 120; i++) { m.makeTranslation(d.x0 + 0.45 + i * 0.9 + ((d.x1 - d.x0) - nx * 0.9) / 2, 0, d.z0 + 0.45 + j * 0.9 + ((d.z1 - d.z0) - nz * 0.9) / 2); VP.tiles.setMatrixAt(n++, m); } VP.tiles.count = n; VP.tiles.instanceMatrix.needsUpdate = true; VP.tiles.visible = true;
    V.heads.forEach((h, k) => { const b = VP.beams[k]; if (!b) return; b.position.set(h.x, h.y, h.z); b.scale.set(0.9, 4.2, 0.9); b.visible = true; });
    const rt = L.frot || 0; for (const l of VP.lasers) { l.position.set(V.spots.dj.x + Math.sin(rt) * 1.2, 2.3, V.spots.dj.z + Math.cos(rt) * 1.2); l.visible = true; l.scale.z = 9; }
    VP.ball.position.set((d.x0 + d.x1) / 2, L.H - 1.1, (d.z0 + d.z1) / 2); VP.ball.visible = true;
    VP.fog.forEach((f, k) => { f.position.set(d.x0 + (d.x1 - d.x0) * ((k % 3) + 0.5) / 3, 0.6, d.z0 + (d.z1 - d.z0) * (k < 3 ? 0.3 : 0.75)); f.scale.set(5, 2.2, 1); f.visible = true; });
    VP.led.position.set(V.led.x, V.led.y + 0.4, V.led.z); VP.led.rotation.set(0, L.frot || 0, 0); VP.led.scale.set(V.led.w, V.led.h, 1); VP.led.visible = true; }
  if (V.vault) { const g = V.vault.gate; VP.gate.position.set(g.x, g.y || 0, g.z); VP.gate.rotation.set(0, g.frot || 0, 0); VP.gate.visible = true; const d = V.vault.door; VP.vdoor.position.set(d.hx, d.y || 0, d.hz); VP.vdoor.rotation.set(0, d.frot || 0, 0); VP.vdoor.visible = true; V.vault.carts.forEach((c, k) => { const grp = VP.cash[k]; grp.position.set(c.x, c.y || 0, c.z); grp.rotation.set(0, c.frot || 0, 0); grp.visible = true; for (const m of grp.children) m.visible = true; }); const gd = V.vault.gold; VP.gold.position.set(gd.x, (gd.y || 0) + 1.6, gd.z); VP.gold.rotation.set(0, gd.frot || 0, 0); VP.gold.visible = true; }
  if (V.turn) V.turn.forEach((t, k) => { const f = VP.flaps[k]; if (!f) return; f.position.set(t.x, 0.75, t.z); f.scale.set(t.w, 1, 1); f.rotation.set(0, t.frot || 0, 0); f.visible = true; t.flap = f; });
  if (V.screen) { const s = V.screen, rt = s.frot || 0; VP.film.position.set(s.x + Math.sin(rt) * 0.02, s.y, s.z + Math.cos(rt) * 0.02); VP.film.rotation.set(0, rt, 0); VP.film.scale.set(s.w, s.h, 1); VP.film.visible = true; }
  void si;
}
export function props() { return VP; }
