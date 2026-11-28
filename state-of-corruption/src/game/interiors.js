// Enterable interiors. Each kind of place has one shared interior, built far from the city and entered through a fade.
import * as THREE from 'three';
import { G } from '../g.js';
import { Builder, lin } from '../world/geo.js';
import { MATS } from '../world/city.js';
import { POI, INTERIOR_X } from '../world/map.js';
import { rand, pick, dist2 } from '../util.js';
import { randomLook } from '../entities/character.js';

const T = {}; // templates: kind -> {x0,z0,w,d,h, spawn, npcs, spots, lights, tint, level, music, noWeapons}
let builder;
const C = (hex, m = 1.3) => lin(hex, m);
function room(x0, z0, w, d, h, floorMat, floorCol, wallCol, ceilCol = 0x24262a, floorS = 4) {
  const b = builder, t = 0.4, wc = C(wallCol), X1 = x0 + w, Z1 = z0 + d;
  b.flat(floorMat, x0, z0, X1, Z1, 0, floorS, C(floorCol));
  b.quad('flat', x0, h, z0, X1, h, z0, X1, h, Z1, x0, h, Z1, 0, -1, 0, 0, 0, 1, 1, ...C(ceilCol, 1));
  b.box('concrete', x0 - t, 0, z0 - t, X1 + t, h, z0, { col: wc, tileW: 4, tileH: 4, noTop: true });
  b.box('concrete', x0 - t, 0, Z1, X1 + t, h, Z1 + t, { col: wc, tileW: 4, tileH: 4, noTop: true });
  b.box('concrete', x0 - t, 0, z0, x0, h, Z1, { col: wc, tileW: 4, tileH: 4, noTop: true });
  b.box('concrete', X1, 0, z0, X1 + t, h, Z1, { col: wc, tileW: 4, tileH: 4, noTop: true });
  G.col.addBox(x0 - t, z0 - t, X1 + t, z0, 0, h + 1); G.col.addBox(x0 - t, Z1, X1 + t, Z1 + t, 0, h + 1); G.col.addBox(x0 - t, z0, x0, Z1, 0, h + 1); G.col.addBox(X1, z0, X1 + t, Z1, 0, h + 1);
  G.col.addBox(x0, z0, X1, Z1, h, h + 1.5);
  // exit door on the south wall
  const cx = x0 + w / 2; b.quad('flat', cx + 0.9, 0, Z1 - 0.02, cx - 0.9, 0, Z1 - 0.02, cx - 0.9, 2.4, Z1 - 0.02, cx + 0.9, 2.4, Z1 - 0.02, 0, 0, -1, 0, 0, 1, 1, ...C(0x14161a, 1));
  b.quad('neon', cx + 0.5, 2.5, Z1 - 0.03, cx - 0.5, 2.5, Z1 - 0.03, cx - 0.5, 2.75, Z1 - 0.03, cx + 0.5, 2.75, Z1 - 0.03, 0, 0, -1, 0, 0, 1, 1, 0.2, 1.1, 0.35);
}
function box(x0, y0, z0, x1, y1, z1, hex, collide = true, mat = 'flat', mul = 1.2) { builder.box(mat, x0, y0, z0, x1, y1, z1, { col: C(hex, mul), tileW: 3, tileH: 3 }); if (collide) G.col.addBox(x0, z0, x1, z1, y0, y1, { noCam: y1 < 1.6 }); }
function glow(x0, y0, z0, x1, y1, z1, rgb) { builder.box('neon', x0, y0, z0, x1, y1, z1, { col: [rgb[0] * 0.55, rgb[1] * 0.55, rgb[2] * 0.55] }); }
function panel(x, z, y, w = 1.2, d = 0.6, rgb = [1.9, 1.8, 1.6]) { builder.quad('neon', x - w / 2, y, z - d / 2, x + w / 2, y, z - d / 2, x + w / 2, y, z + d / 2, x - w / 2, y, z + d / 2, 0, -1, 0, 0, 0, 1, 1, rgb[0] * 0.6, rgb[1] * 0.6, rgb[2] * 0.6); }
function counter(x0, z0, x1, z1, hex = 0x4a3a2a) { box(x0, 0, z0, x1, 1.05, z1, hex); builder.box('flat', x0 - 0.06, 1.05, z0 - 0.06, x1 + 0.06, 1.12, z1 + 0.06, { col: C(0x1c1c20) }); }

function define() {
  let slot = 0; const next = () => ({ x: INTERIOR_X + (slot % 6) * 140, z: 400 + Math.floor(slot++ / 6) * 140 });
  // ---- diner
  { const { x, z } = next(), w = 14, d = 10, h = 3.4; room(x, z, w, d, h, 'tarmac', 0xc8c0b0, 0xd8c8a8);
    for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) if ((i + j) % 2) builder.flat('paint', x + i * 2, z + j * 2, x + i * 2 + 2, z + j * 2 + 2, 0.01, 1, C(0x7a2a22));
    counter(x + 2, z + 2.2, x + 12, z + 3); for (let i = 0; i < 6; i++) builder.cyl('flat', x + 3 + i * 1.6, z + 3.8, 0.22, 0.22, 0, 0.75, 8, C(0xc8322e));
    box(x + 1, 0, z + 0.2, x + 13, 2.2, z + 0.9, 0x8a8e94); glow(x + 5, 2.5, z + 0.05, x + 9, 3.0, z + 0.1, [3, 0.6, 0.4]);
    for (const bx of [0.3, 11.5]) for (let k = 0; k < 2; k++) { const bz = z + 5 + k * 2.4; box(x + bx, 0, bz, x + bx + 2.2, 0.5, bz + 0.5, 0xb8322e); box(x + bx, 0, bz + 1.5, x + bx + 2.2, 0.5, bz + 2.0, 0xb8322e); box(x + bx + 0.3, 0.7, bz + 0.6, x + bx + 1.9, 0.78, bz + 1.4, 0xe8e0d0, false); }
    glow(x + 13.2, 0.2, z + 8, x + 13.9, 1.6, z + 9, [0.6, 1.6, 3]); for (let i = 0; i < 3; i++) panel(x + 3 + i * 4, z + 5.5, h - 0.02, 1.4, 0.5, [2.0, 1.8, 1.4]);
    T.diner = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { counter: { x: x + 7, z: z + 4 } }, npcs: [{ x: x + 7, z: z + 1.5, yaw: 0, kind: 'civ', anim: 'idle', id: 'clerk' }, { x: x + 4.6, z: z + 3.95, yaw: Math.PI, kind: 'worker', anim: 'sit', y: 0.25 }, { x: x + 1.2, z: z + 5.8, yaw: Math.PI / 2, kind: 'civ', anim: 'sit' }, { x: x + 12.6, z: z + 8.2, yaw: -Math.PI / 2, kind: 'poor', anim: 'sit' }], lights: [[x + 4, 3, z + 5, 0xffd9a0, 30], [x + 10, 3, z + 5, 0xffd9a0, 30]], tint: 0xffe8cc, level: 1.1, music: 'diner' }; }
  // ---- safehouse
  { const { x, z } = next(), w = 9, d = 7, h = 3; room(x, z, w, d, h, 'wood', 0xb89a78, 0xb8b0a0);
    box(x + 0.3, 0, z + 0.3, x + 2.6, 0.55, z + 3.6, 0x2a3a5a); box(x + 0.3, 0.55, z + 0.3, x + 2.6, 0.75, z + 1.1, 0xe8e8e8, false); box(x + 6.6, 0, z + 0.2, x + 8.7, 2.2, z + 0.9, 0x5a4030); box(x + 3.6, 0, z + 0.3, x + 5.4, 0.8, z + 1.0, 0x3a2e24); glow(x + 3.8, 0.9, z + 0.32, x + 5.2, 1.7, z + 0.36, [0.5, 0.9, 1.6]);
    box(x + 5.8, 0, z + 4, x + 8.6, 0.5, z + 5, 0x4a5a4a); builder.flat('paint', x + 3, z + 2.6, x + 6, z + 5, 0.01, 1, C(0x7a2a2a)); panel(x + 4.5, z + 3.5, h - 0.02, 1, 0.5, [1.9, 1.6, 1.2]);
    T.safehouse = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { bed: { x: x + 3.3, z: z + 2 }, wardrobe: { x: x + 7.6, z: z + 1.7 } }, npcs: [], lights: [[x + 4.5, 2.7, z + 3.5, 0xffd9a0, 26]], tint: 0xffe2c0, level: 0.95 }; }
  // ---- gun shop
  { const { x, z } = next(), w = 10, d = 8, h = 3.2; room(x, z, w, d, h, 'concrete', 0x8a8a84, 0x55504a);
    counter(x + 1, z + 2.4, x + 9, z + 3.1, 0x2a2c30); for (let i = 0; i < 7; i++) box(x + 1.2 + i * 1.15, 1.2 + (i % 2) * 0.5, z + 0.05, x + 2.1 + i * 1.15, 1.34 + (i % 2) * 0.5, z + 0.14, 0x101012, false);
    for (let i = 0; i < 5; i++) box(x + 1.4 + i * 1.6, 2.3, z + 0.05, x + 2.5 + i * 1.6, 2.42, z + 0.14, 0x3a2a1c, false);
    box(x + 0.3, 0, z + 5, x + 1.3, 1, z + 6, 0x4a5a3a); box(x + 8.6, 0, z + 5.5, x + 9.6, 0.9, z + 6.5, 0x4a5a3a); glow(x + 3.5, 2.6, z + 3.2, x + 6.5, 2.9, z + 3.25, [3, 1.6, 0.3]); panel(x + 5, z + 5, h - 0.02, 2, 0.4);
    T.gunshop = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { counter: { x: x + 5, z: z + 4.1 } }, npcs: [{ x: x + 5, z: z + 1.5, yaw: 0, kind: 'poor', anim: 'idle', id: 'clerk', look: { hat: 0x3a4a2a } }], lights: [[x + 5, 2.9, z + 5, 0xfff0d0, 30]], tint: 0xf0e8d8, level: 0.9, noWeapons: true }; }
  // ---- clothing
  { const { x, z } = next(), w = 12, d = 9, h = 3.4; room(x, z, w, d, h, 'wood', 0xc8b8a0, 0xe8e4dc, 0xe8e8e8);
    const cols = [0xc83a32, 0x2a6a8a, 0x1c1c22, 0xd8a028, 0xf0f0f0, 0x7a3a8a, 0x2f8a52, 0x3a2a1c];
    for (const rx of [1, 4.2, 7.4]) { box(x + rx, 1.5, z + 1, x + rx + 0.08, 1.58, z + 5, 0xb8bcc2, false); for (let k = 0; k < 9; k++) box(x + rx - 0.25, 0.7, z + 1.1 + k * 0.42, x + rx + 0.3, 1.5, z + 1.36 + k * 0.42, pick(cols), false); box(x + rx - 0.05, 0, z + 0.95, x + rx + 0.13, 1.5, z + 1.05, 0xb8bcc2); box(x + rx - 0.05, 0, z + 4.95, x + rx + 0.13, 1.5, z + 5.05, 0xb8bcc2); }
    counter(x + 9.4, z + 1.5, x + 10.2, z + 4.5, 0xe8e4dc); box(x + 0.2, 0, z + 6.5, x + 1.2, 2.1, z + 8.6, 0x2a2c30); glow(x + 0.25, 0.3, z + 6.7, x + 0.3, 2.0, z + 8.4, [1.4, 1.5, 1.7]); for (let i = 0; i < 3; i++) panel(x + 2 + i * 4, z + 4.5, h - 0.02, 1.6, 0.6, [2.1, 2.0, 1.9]);
    T.clothes = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { counter: { x: x + 8.6, z: z + 3 } }, npcs: [{ x: x + 10.8, z: z + 3, yaw: -Math.PI / 2, kind: 'club', anim: 'idle', id: 'clerk' }], lights: [[x + 6, 3.1, z + 4.5, 0xffffff, 34]], tint: 0xffffff, level: 1.2, noWeapons: false }; }
  // ---- 24/7 store
  { const { x, z } = next(), w = 12, d = 9, h = 3.2; room(x, z, w, d, h, 'concrete', 0xd8d8d0, 0xe8e8e0, 0xe0e0e0);
    const cols = [0xc83a32, 0xf0c828, 0x2a6a8a, 0x2f8a52, 0xd86a28, 0xf0f0f0];
    for (const sx of [1.5, 4.5, 7.5]) { box(x + sx, 0, z + 1.5, x + sx + 0.9, 1.6, z + 6, 0xd0d0cc); for (let k = 0; k < 8; k++) for (const yy of [0.5, 1.0, 1.45]) builder.box('flat', x + sx - 0.02, yy, z + 1.6 + k * 0.54, x + sx + 0.92, yy + 0.28, z + 2.0 + k * 0.54, { col: C(pick(cols)), noTop: false }); }
    glow(x + 0.05, 0.3, z + 0.5, x + 0.12, 2.2, z + 6.5, [0.5, 1.7, 2.2]); box(x + 0.12, 0, z + 0.4, x + 0.5, 2.3, z + 6.6, 0xc8ccd0);
    counter(x + 9.6, z + 5.2, x + 11.6, z + 6, 0x2f8f5a); box(x + 10.2, 1.12, z + 5.3, x + 10.7, 1.45, z + 5.8, 0x2a2c30, false); glow(x + 9.6, 2.5, z + 6.02, x + 11.6, 2.9, z + 6.06, [0.4, 2.4, 0.8]); for (let i = 0; i < 3; i++) panel(x + 2 + i * 4, z + 4, h - 0.02, 2.4, 0.4, [2.2, 2.3, 2.4]);
    T.store = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { counter: { x: x + 10.6, z: z + 6.9 } }, npcs: [{ x: x + 10.6, z: z + 4.4, yaw: 0, kind: 'civ', anim: 'idle', id: 'clerk' }], lights: [[x + 6, 3, z + 4, 0xf0f6ff, 36]], tint: 0xf4f8ff, level: 1.25 }; }
  // ---- hospital
  { const { x, z } = next(), w = 14, d = 10, h = 3.6; room(x, z, w, d, h, 'concrete', 0xd0dcd8, 0xe4ece8, 0xf0f0f0);
    counter(x + 4.5, z + 2.6, x + 9.5, z + 3.3, 0xe8e8e8); glow(x + 6.3, 2.6, z + 0.03, x + 7.7, 3.0, z + 0.07, [3, 0.4, 0.4]); glow(x + 6.8, 2.2, z + 0.03, x + 7.2, 3.4, z + 0.07, [3, 0.4, 0.4]);
    for (let k = 0; k < 4; k++) box(x + 0.4, 0, z + 5 + k * 1.1, x + 1.2, 0.5, z + 5.8 + k * 1.1, 0x4a8a9a);
    for (const bx of [10.6, 12.4]) { box(x + bx, 0, z + 5, x + bx + 1.1, 0.7, z + 7.4, 0xf0f0f0); box(x + bx - 0.4, 0, z + 4.9, x + bx - 0.34, 2.2, z + 7.5, 0x8ac0c0, false); }
    for (let i = 0; i < 3; i++) panel(x + 3 + i * 4, z + 6, h - 0.02, 2.4, 0.5, [2.4, 2.5, 2.5]);
    T.hospital = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { counter: { x: x + 7, z: z + 4.2 } }, npcs: [{ x: x + 7, z: z + 1.8, yaw: 0, kind: 'medic', anim: 'idle', id: 'clerk' }, { x: x + 0.8, z: z + 5.4, yaw: Math.PI / 2, kind: 'poor', anim: 'sit' }], lights: [[x + 7, 3.3, z + 6, 0xf0ffff, 40]], tint: 0xf0fff8, level: 1.3, noWeapons: true }; }
  // ---- police station
  { const { x, z } = next(), w = 14, d = 10, h = 3.6; room(x, z, w, d, h, 'concrete', 0x9aa0a8, 0x8a94a4, 0xd0d0d0);
    counter(x + 4, z + 3, x + 10, z + 3.8, 0x1c2a4a); glow(x + 5.5, 2.6, z + 0.03, x + 8.5, 3.1, z + 0.07, [0.4, 0.9, 3]);
    for (let k = 0; k < 9; k++) builder.beam('flat', x + 10.5 + k * 0.38, 0, z + 0.4, x + 10.5 + k * 0.38, 2.6, z + 0.4 + 0.001, 0.06, C(0x6a6e74)); box(x + 10.4, 0, z + 0.36, x + 13.8, 0.1, z + 0.44, 0x6a6e74); box(x + 10.4, 0, z + 0.4, x + 10.48, 2.6, z + 2.6, 0x6a6e74); G.col.addBox(x + 10.4, z + 0.3, x + 13.8, z + 0.5, 0, 2.6);
    for (const dx of [1, 3.2]) { box(x + dx, 0, z + 0.6, x + dx + 1.6, 0.78, z + 1.5, 0x5a4a3a); glow(x + dx + 0.4, 0.8, z + 0.7, x + dx + 1.2, 1.3, z + 0.74, [0.6, 1.0, 1.6]); }
    box(x + 0.4, 0, z + 6, x + 1.0, 0.5, z + 9, 0x4a5a6a); for (let i = 0; i < 3; i++) panel(x + 3 + i * 4, z + 6, h - 0.02, 2.4, 0.5, [2.0, 2.1, 2.3]);
    T.police = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { counter: { x: x + 7, z: z + 4.7 } }, npcs: [{ x: x + 7, z: z + 2.2, yaw: 0, kind: 'cop', anim: 'idle', id: 'clerk', role: 'cop', faction: 'police', weapon: 'pistol' }, { x: x + 12, z: z + 1.4, yaw: 0, kind: 'poor', anim: 'sit' }], lights: [[x + 7, 3.3, z + 6, 0xe0ecff, 38]], tint: 0xe8f0ff, level: 1.15, noWeapons: true }; }
  // ---- nightclub
  { const { x, z } = next(), w = 22, d = 18, h = 6; room(x, z, w, d, h, 'concrete', 0x1c1c22, 0x16121c, 0x0c0c10);
    const tc = [[3, 0.4, 2.2], [0.4, 2.2, 3], [3, 2.4, 0.4], [0.6, 3, 1.0], [2.2, 0.5, 3]];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const c = tc[(i * 3 + j * 2) % 5]; builder.flat('neon', x + 6 + i * 2 + 0.06, z + 6 + j * 2 + 0.06, x + 8 + i * 2 - 0.06, z + 8 + j * 2 - 0.06, 0.02, 1, [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5]); }
    counter(x + 1, z + 2, x + 1.9, z + 12, 0x2a1830); glow(x + 0.05, 1.4, z + 2, x + 0.1, 2.6, z + 12, [2.6, 0.5, 2.2]); for (let k = 0; k < 6; k++) builder.cyl('flat', x + 2.6, z + 3 + k * 1.6, 0.2, 0.2, 0, 0.78, 8, C(0x1c1c22));
    box(x + 8, 0, z + 0.4, x + 14, 1.1, z + 2.2, 0x101014); glow(x + 8.1, 1.12, z + 0.5, x + 13.9, 1.2, z + 2.1, [0.5, 2.4, 3]); for (const sx of [6.2, 14.6]) box(x + sx, 0, z + 0.3, x + sx + 1.2, 2.6, z + 1.4, 0x0c0c10);
    box(x + 16, 0, z + 3, x + 21.6, 0.5, z + 12, 0x1c1420, true); for (let k = 0; k < 3; k++) { box(x + 19.8, 0.5, z + 3.6 + k * 2.8, x + 21.4, 1.0, z + 5.6 + k * 2.8, 0x5a1a3a); box(x + 17.6, 0.5, z + 4.2 + k * 2.8, x + 18.6, 1.15, z + 5.0 + k * 2.8, 0x101014, false); }
    G.map.platforms.push({ x0: x + 16, x1: x + 21.6, z0: z + 3, z1: z + 12, h: 0.5 });
    for (const [gx, gz, c] of [[5, 5, [3, 0.4, 2.2]], [17, 5, [0.4, 2.2, 3]], [5, 15, [0.4, 2.2, 3]], [15, 14, [3, 0.4, 2.2]]]) panel(x + gx, z + gz, h - 0.02, 0.6, 0.6, c);
    const dancers = []; for (let i = 0; i < 12; i++) dancers.push({ x: x + 6.5 + rand(0, 9), z: z + 6.5 + rand(0, 7), yaw: rand(0, 6.28), kind: 'club', anim: 'dance' });
    T.club = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { counter: { x: x + 3.4, z: z + 7 }, vip: { x: x + 18.8, z: z + 7.5 } }, npcs: [{ x: x + 0.6, z: z + 7, yaw: Math.PI / 2, kind: 'club', anim: 'idle', id: 'clerk' }, { x: x + 11, z: z + 1.3, yaw: 0, kind: 'club', anim: 'dance', id: 'dj' }, { x: x + 20.6, z: z + 4.6, yaw: -Math.PI / 2, kind: 'suit', anim: 'sit', y: 0.75 }, { x: x + 20.6, z: z + 7.4, yaw: -Math.PI / 2, kind: 'club', anim: 'sit', y: 0.75 }, ...dancers], lights: [[x + 11, 4.5, z + 10, 0xff3df0, 90], [x + 6, 4.5, z + 6, 0x3df0ff, 70], [x + 16, 4.5, z + 13, 0xffd23d, 50]], tint: 0x9a6ad0, level: 0.42, music: 'club', disco: true }; }
  // ---- dive bar
  { const { x, z } = next(), w = 12, d = 9, h = 3.2; room(x, z, w, d, h, 'wood', 0x7a5a40, 0x4a3426, 0x1c1410);
    counter(x + 1, z + 2, x + 8, z + 2.8, 0x3a2418); for (let k = 0; k < 5; k++) builder.cyl('flat', x + 1.8 + k * 1.4, z + 3.5, 0.2, 0.2, 0, 0.76, 8, C(0x3a2a1c)); box(x + 1, 0, z + 0.15, x + 8, 2.3, z + 0.7, 0x2a1c14); for (let k = 0; k < 12; k++) glow(x + 1.3 + k * 0.55, 1.3 + (k % 3) * 0.3, z + 0.72, x + 1.45 + k * 0.55, 1.6 + (k % 3) * 0.3, z + 0.76, pick([[1.6, 1.0, 0.3], [0.4, 1.4, 0.5], [1.5, 0.4, 0.3]]));
    box(x + 8.6, 0, z + 5, x + 11.2, 0.82, z + 6.5, 0x2a6a3a); glow(x + 9, 2.2, z + 5.2, x + 10.8, 2.3, z + 6.3, [1.8, 1.5, 0.8]); glow(x + 10.2, 1.5, z + 0.03, x + 11.6, 2.2, z + 0.07, [3, 0.5, 0.3]);
    T.bar = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { counter: { x: x + 4.5, z: z + 4.2 } }, npcs: [{ x: x + 4.5, z: z + 1.4, yaw: 0, kind: 'kozak', anim: 'idle', id: 'clerk' }, { x: x + 1.8, z: z + 3.6, yaw: Math.PI, kind: 'worker', anim: 'sit', y: 0.25 }, { x: x + 6, z: z + 3.6, yaw: Math.PI, kind: 'kozak', anim: 'sit', y: 0.25 }, { x: x + 9.9, z: z + 7.2, yaw: Math.PI, kind: 'worker', anim: 'smoke' }], lights: [[x + 4.5, 2.8, z + 4, 0xffb060, 26], [x + 9.9, 2.4, z + 5.8, 0xffe0a0, 18]], tint: 0xffc890, level: 0.6, music: 'diner' }; }
  // ---- newsroom
  { const { x, z } = next(), w = 14, d = 10, h = 3.4; room(x, z, w, d, h, 'concrete', 0x8a8478, 0xd8d0c0, 0xd8d8d8);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const dx = x + 1.5 + i * 4, dz = z + 1.5 + j * 3.4; box(dx, 0, dz, dx + 2.6, 0.76, dz + 1.2, 0x7a6a58); glow(dx + 0.3, 0.8, dz + 0.2, dx + 1.1, 1.3, dz + 0.24, [0.7, 1.1, 1.6]); glow(dx + 1.5, 0.8, dz + 0.2, dx + 2.3, 1.3, dz + 0.24, [1.3, 1.3, 1.2]); }
    box(x + 12.4, 0, z + 0.3, x + 13.7, 1.3, z + 1.6, 0xb8bcc2); for (let i = 0; i < 3; i++) panel(x + 3 + i * 4, z + 5, h - 0.02, 2.4, 0.5, [2.1, 2.1, 2.0]);
    T.office = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: {}, npcs: [{ x: x + 2.8, z: z + 3.1, yaw: Math.PI, kind: 'suit', anim: 'sit', y: 0.25 }, { x: x + 10.8, z: z + 6.5, yaw: Math.PI, kind: 'civ', anim: 'phone' }], lights: [[x + 7, 3.1, z + 5, 0xfff4e0, 36]], tint: 0xfff4e4, level: 1.1 }; }
  // ---- Meridian atrium
  { const { x, z } = next(), w = 30, d = 36, h = 9; room(x, z, w, d, h, 'concrete', 0xd8d4cc, 0x2a3442, 0x1c2028, 3);
    for (const cx of [6, 24]) for (const cz of [10, 20, 30]) { builder.cyl('concrete', x + cx, z + cz, 0.7, 0.7, 0, h, 12, C(0xc8c4bc)); G.col.addBox(x + cx - 0.6, z + cz - 0.6, x + cx + 0.6, z + cz + 0.6, 0, h); }
    counter(x + 11, z + 9, x + 14, z + 9.8, 0x1c2028); counter(x + 16, z + 9, x + 19, z + 9.8, 0x1c2028); for (const sx of [3, 5, 7, 9, 21, 23, 25, 27]) builder.cyl('shiny', x + sx, z + 9.4, 0.06, 0.06, 0, 1, 6, [1.2, 1.0, 0.5]);
    G.col.addBox(x, z + 9.2, x + 10, z + 9.6, 0, 1.0, { noCam: true }); G.col.addBox(x + 20, z + 9.2, x + 30, z + 9.6, 0, 1.0, { noCam: true });
    box(x + 13.6, 0, z + 0.2, x + 16.4, 1.3, z + 1.2, 0x101418); glow(x + 13.8, 1.35, z + 0.25, x + 16.2, 2.5, z + 0.3, [0.5, 1.6, 2.6]);
    glow(x + 9, 5.2, z + 0.04, x + 21, 6.4, z + 0.09, [2.6, 2.0, 1.0]);
    for (const [tx, tz] of [[8, 18], [22, 18], [15, 24], [9, 28], [21, 28]]) { builder.cyl('flat', x + tx, z + tz, 0.6, 0.6, 1.0, 1.06, 12, C(0xf0f0f0)); builder.cyl('flat', x + tx, z + tz, 0.07, 0.07, 0, 1.0, 6, C(0xb8bcc2)); G.col.addBox(x + tx - 0.5, z + tz - 0.5, x + tx + 0.5, z + tz + 0.5, 0, 1.1, { noCam: true }); }
    for (const [px, pz] of [[8, 12], [22, 12], [15, 22], [8, 30], [22, 30]]) panel(x + px, z + pz, h - 0.02, 2.2, 2.2, [2.2, 1.9, 1.4]);
    T.meridian = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { terminal: { x: x + 15, z: z + 3.2 } }, npcs: [], lights: [[x + 15, 7, z + 20, 0xffe6b8, 160], [x + 15, 6, z + 6, 0xbfe0ff, 90]], tint: 0xffe8c8, level: 0.85, restricted: true }; }
  // ---- car showroom
  { const { x, z } = next(), w = 24, d = 16, h = 5; room(x, z, w, d, h, 'concrete', 0xe8e8ec, 0xf0f0f0, 0xe8e8e8, 3);
    counter(x + 19.5, z + 2, x + 22.5, z + 2.8, 0x101014); glow(x + 8, 3.6, z + 0.04, x + 16, 4.4, z + 0.09, [3, 0.5, 0.4]);
    for (const [px, pz] of [[5, 5], [12, 5], [5, 11], [12, 11], [19, 9]]) panel(x + px, z + pz, h - 0.02, 3, 1.2, [2.4, 2.4, 2.5]);
    for (const [px, pz] of [[5, 5], [12, 5], [8.5, 11]]) builder.cyl('flat', x + px, z + pz, 3.4, 3.4, 0, 0.06, 20, C(0x2a2c30));
    T.dealer = { x0: x, z0: z, w, d, h, spawn: { x: x + w / 2, z: z + d - 2.4, yaw: Math.PI }, spots: { counter: { x: x + 21, z: z + 3.9 }, cars: [{ x: x + 5, z: z + 5, yaw: 0.6 }, { x: x + 12, z: z + 5, yaw: -0.6 }, { x: x + 8.5, z: z + 11, yaw: 1.2 }] }, npcs: [{ x: x + 21, z: z + 1.4, yaw: 0, kind: 'suit', anim: 'idle', id: 'clerk' }], lights: [[x + 9, 4.6, z + 8, 0xffffff, 120], [x + 20, 4.4, z + 6, 0xffffff, 60]], tint: 0xffffff, level: 1.3, noWeapons: true }; }
}

export class Interiors {
  constructor(scene) {
    builder = new Builder(); define();
    const g = new THREE.Group(); g.name = 'interiors'; builder.build(MATS, g, { noShadow: true }); scene.add(g);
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
        prompt: () => safe && !G.economy.owns(id) ? `Buy ${G.economy.PROPS[id].name} — $${G.economy.PROPS[id].price.toLocaleString()}` : 'Enter ' + titleCase(p.name),
        onUse: () => { if (safe && !G.economy.owns(id)) { G.economy.offerProperty(id); return; } if (G.police.level >= 2 && !safe) { G.hud.help('Not with the cops on your tail. <b>Lose the heat</b> first.', 3); return; } if (kind === 'gunshop' && !G.economy.flags.gunshop) { G.hud.help('"Members only, pal." Jax in Ironside might vouch for you.', 4); return; } this.enterFade(kind, p); },
        blip: TYPE[kind] ? { type: TYPE[kind], color: safe ? undefined : undefined } : null, safeId: safe ? id : null });
    }
  }
  enterFade(kind, poi) { const P = G.player; if (P.controlLocked) return; P.controlLocked = true; G.hud.fade(1, 0.3, () => { this.enter(kind, poi); P.controlLocked = false; G.hud.fade(0, 0.45); }); if (G.audio) G.audio.play('door', 0.6); }
  enter(kind, poi, silent = false) {
    const t = T[kind], P = G.player; if (!t) return null;
    if (this.cur) this.leave(true, true);
    if (P.inVehicle) P.leaveVehicle(true);
    const I = this.cur = { id: kind, poi, name: titleCase(poi.name), x0: t.x0, z0: t.z0, w: t.w, d: t.d, exitX: poi.front.x + poi.dir.x * 1.2, exitZ: poi.front.z + poi.dir.z * 1.2, exitYaw: poi.faceYaw, noWeapons: !!t.noWeapons, t, discoT: 0 };
    P.interior = I; P.teleport(t.spawn.x, t.spawn.z, t.spawn.yaw, 0);
    G.sky.setInterior(true, t.tint, t.level);
    t.lights.forEach((l, i) => { const L = this.lights[i]; if (L) { L.position.set(l[0], l[1], l[2]); L.color.setHex(l[3]); L.intensity = l[4] * 0.4; L.userData.base = l[4] * 0.4; L.userData.hex = l[3]; } });
    for (let i = t.lights.length; i < 3; i++) this.lights[i].intensity = 0;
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
  leaveFade() { const P = G.player; if (P.controlLocked) return; P.controlLocked = true; G.hud.fade(1, 0.3, () => { this.leave(); P.controlLocked = false; G.hud.fade(0, 0.45); }); if (G.audio) G.audio.play('door', 0.6); }
  leave(force = false, keepPos = false) {
    const I = this.cur, P = G.player; if (!I) return;
    for (const p of this.npcs) if (!p.removed) G.peds.remove(p); this.npcs.length = 0;
    for (const v of this.vehicles) if (!v.removed) G.vehicles.removeVehicle(v); this.vehicles.length = 0;
    G.markers.remove(I.exitM); for (const m of I.markers) G.markers.remove(m);
    for (const p of G.peds.list.slice()) if (p.x > 3000 && !p.vehicle) { if (p.followPlayer) continue; G.peds.remove(p); }
    this.cur = null; P.interior = null; G.sky.setInterior(false);
    for (const l of this.lights) l.intensity = 0;
    if (G.audio) G.audio.setMusic(P.inVehicle ? 'radio' : 'off');
    if (!keepPos) P.teleport(I.exitX, I.exitZ, I.exitYaw);
    void force;
  }
  update(dt) {
    const I = this.cur; if (!I) return;
    // keep seated people at seat height, disco lights
    for (const p of this.npcs) { if (p.state === 'scripted' && !p.dead) { p.y = p.homeY; p.ch.y = p.homeY; } }
    if (I.t.disco) { I.discoT += dt; const b = (Math.sin(I.discoT * 13.0) > 0.3 ? 1.4 : 0.5); this.lights[0].intensity = this.lights[0].userData.base * b; this.lights[0].color.setHSL((I.discoT * 0.21) % 1, 1, 0.55); this.lights[1].color.setHSL((I.discoT * 0.13 + 0.5) % 1, 1, 0.55); }
    // alarmed staff
    if (I.clerk && !I.clerk.dead && I.clerk.state === 'scripted' && I.robbed) I.clerk.ch.anim = 'handsup';
  }
}
function titleCase(s) { return s.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/Pvpd/g, 'PVPD').replace(/'S/g, "'s").replace(/24\/7/, '24/7'); }
void dist2;
