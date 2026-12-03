// Shop interiors, generated when the player walks in and torn down when they leave. One shop exists at a time, far east
// of the city (x 9000+, clear of the shared interiors at 5000-8000). The layout is seeded by the shop id: a sales floor
// with kind-specific fixtures, a counter with registers, a STAFF ONLY door to a stock room, a manager's office with the
// safe, the CCTV monitor and recorder, an alarm keypad by the back door. Geometry is baked into pooled buffers per
// material (no new GPU buffers once the pool has grown), colliders are purged on leave, and every moving or breakable
// thing (doors, cameras, safe door, recorder, drill...) is a pooled object positioned per shop.
import * as THREE from 'three';
import { G } from '../g.js';
import { Builder, lin, WHITE } from './geo.js';
import { MATS } from './city.js';
import { RNG, hash2, clamp } from '../util.js';
import { KINDS } from '../game/shopdata.js';
import { getAtlas, getDyn, UV, STRIPS, DUV } from './shopatlas.js';
import * as VF from './venuefloor.js';
import { xformBuilder, xformData, colBox } from './inworld.js';

export const OX = 9100, OZ = 600;
const C = (hex, m = 1.15) => lin(hex, m);
const P2 = (n) => { let v = 64; while (v < n) v *= 2; return v; };
export function seedOf(id) { let h = 2166136261; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---- builder context (module state while one interior is being built). BL collects light pools for the bake.
let B = null, COLS = null, R = null, BL = null, XF = null, SRC = null; // SRC: this build's colliders in the room's own frame (shopint lanes)
const inOX = (x, z) => x > OX - 60 && x < OX + 160 && z > OZ - 60 && z < OZ + 160; // a point in the source window
function box(mat, x0, y0, z0, x1, y1, z1, col, o = {}) {
  if (x1 < x0) { const t = x0; x0 = x1; x1 = t; } if (z1 < z0) { const t = z0; z0 = z1; z1 = t; }
  B.box(mat, OX + x0, y0, OZ + z0, OX + x1, y1, OZ + z1, { col, tileW: o.tw || 2, tileH: o.th || 2, noTop: o.noTop, sides: o.sides, bottom: o.bottom, top: o.top });
}
function addCol(x0, z0, x1, z1, y0, y1, flags = null) { const a = OX + Math.min(x0, x1), c = OZ + Math.min(z0, z1), b2 = OX + Math.max(x0, x1), d = OZ + Math.max(z0, z1); const b = XF ? colBox(XF, a, c, b2, d, y0, y1, flags || { noCam: y1 < 1.7 }) : G.col.addBox(a, c, b2, d, y0, y1, flags || { noCam: y1 < 1.7 }); COLS.push(b); if (SRC) SRC.push({ x0: a - OX, z0: c - OZ, x1: b2 - OX, z1: d - OZ, y0, y1, b }); return b; }
function solid(x0, y0, z0, x1, y1, z1, hex, mat = 'flat', o = {}) { box(mat, x0, y0, z0, x1, y1, z1, Array.isArray(hex) ? hex : C(hex, o.mul ?? 1.15), o); if (o.collide !== false) addCol(x0, z0, x1, z1, y0, y1, o.flags); }
function deco(x0, y0, z0, x1, y1, z1, hex, mat = 'flat', o = {}) { solid(x0, y0, z0, x1, y1, z1, hex, mat, { ...o, collide: false }); }
function qz(mat, x0, x1, y0, y1, z, n, uv, col = WHITE) { const Z = OZ + z, a = OX + x0, b = OX + x1; if (n > 0) B.quad(mat, a, y0, Z, b, y0, Z, b, y1, Z, a, y1, Z, 0, 0, 1, uv[0], uv[1], uv[2], uv[3], col[0], col[1], col[2]); else B.quad(mat, b, y0, Z, a, y0, Z, a, y1, Z, b, y1, Z, 0, 0, -1, uv[0], uv[1], uv[2], uv[3], col[0], col[1], col[2]); }
function qx(mat, z0, z1, y0, y1, x, n, uv, col = WHITE) { const X = OX + x, a = OZ + z0, b = OZ + z1; if (n > 0) B.quad(mat, X, y0, b, X, y0, a, X, y1, a, X, y1, b, 1, 0, 0, uv[0], uv[1], uv[2], uv[3], col[0], col[1], col[2]); else B.quad(mat, X, y0, a, X, y0, b, X, y1, b, X, y1, a, -1, 0, 0, uv[0], uv[1], uv[2], uv[3], col[0], col[1], col[2]); }
function qy(mat, x0, x1, z0, z1, y, uv, col = WHITE, down = false) { const a = OX + x0, b = OX + x1, c = OZ + z0, d = OZ + z1; if (!down) B.quad(mat, a, y, d, b, y, d, b, y, c, a, y, c, 0, 1, 0, uv[0], uv[1], uv[2], uv[3], col[0], col[1], col[2]); else B.quad(mat, a, y, c, b, y, c, b, y, d, a, y, d, 0, -1, 0, uv[0], uv[1], uv[2], uv[3], col[0], col[1], col[2]); }
// a quad on a vertical plane along `axis` ('x': runs along x at z = at; 'z': runs along z at x = at), facing n
function wq(mat, axis, a0, a1, y0, y1, at, n, uv, col) { if (axis === 'x') qz(mat, a0, a1, y0, y1, at, n, uv, col); else qx(mat, a0, a1, y0, y1, at, n, uv, col); }
// a box against a wall: along axis from a0..a1, sticking out from `at` by depth in direction n
function wbox(axis, a0, a1, y0, y1, at, n, depth, hex, mat = 'flat', o = {}) { const p0 = at, p1 = at + n * depth; if (axis === 'x') solid(a0, y0, Math.min(p0, p1), a1, y1, Math.max(p0, p1), hex, mat, o); else solid(Math.min(p0, p1), y0, a0, Math.max(p0, p1), y1, a1, hex, mat, o); }
function cyl(mat, x, z, r0, r1, y0, y1, n, hex, cap = true) { B.cyl(mat, OX + x, OZ + z, r0, r1, y0, y1, n, Array.isArray(hex) ? hex : C(hex), 6, 6, cap); }
function glow(x0, y0, z0, x1, y1, z1, rgb) { box('neon', x0, y0, z0, x1, y1, z1, [rgb[0] * 0.55, rgb[1] * 0.55, rgb[2] * 0.55]); }
// product facings: fill a0..a1 with chunks of random strips of a family
function products(fam, axis, a0, a1, y0, y1, at, n, mat = 'shopAtlas', tint = WHITE) {
  const list = STRIPS[fam] || STRIPS.grocery, h = y1 - y0, full = h * 256 / 48; let a = a0;
  while (a < a1 - 0.04) { const len = Math.min(a1 - a, full * R.range(0.55, 1)), uv = UV[R.pick(list)], frac = Math.min(1, len / full), u0 = uv[0] + (uv[2] - uv[0]) * R.range(0, 1 - frac); wq(mat, axis, a, a + len, y0, y1, at, n, [u0, uv[1], u0 + (uv[2] - uv[0]) * frac, uv[3]], tint); a += len; }
}

// ---------------------------------------------------------------- fixtures
// double-sided shelving gondola running along `axis` (centre line at c), with product facings on both long faces
function gondola(L, axis, a0, a1, c, hh, fam, levels = 4, col = 0xd8d8d4) {
  const d = 0.42, p = (u0, v0, u1, v1, y0, y1, hex, mat = 'flat', o) => axis === 'x' ? deco(u0, y0, v0, u1, y1, v1, hex, mat, o) : deco(v0, y0, u0, v1, y1, u1, hex, mat, o);
  p(a0, c - d, a1, c + d, 0, 0.13, 0x2a2c30); p(a0, c - 0.03, a1, c + 0.03, 0.13, hh, col); p(a0 - 0.04, c - d, a0, c + d, 0, hh, col); p(a1, c - d, a1 + 0.04, c + d, 0, hh, col);
  const lh = (hh - 0.2) / levels;
  for (let i = 0; i < levels; i++) {
    const y = 0.15 + i * lh; p(a0, c - d, a1, c + d, y, y + 0.03, 0xb8bcc0);
    for (const s of [1, -1]) products(fam, axis, a0 + 0.03, a1 - 0.03, y + 0.03, y + 0.03 + lh * 0.84, c + s * (d - 0.07), s);
  }
  p(a0, c - d, a1, c + d, hh, hh + 0.03, col);
  if (axis === 'x') addCol(a0 - 0.04, c - d, a1 + 0.04, c + d, 0, hh); else addCol(c - d, a0 - 0.04, c + d, a1 + 0.04, 0, hh);
  for (const s of [1, -1]) for (let t = 0.25; t < 1; t += 0.5) { const a = a0 + (a1 - a0) * t, q = c + s * (d + 0.62); L.browse.push(axis === 'x' ? { x: a, z: q, yaw: s > 0 ? Math.PI : 0 } : { x: q, z: a, yaw: s > 0 ? -Math.PI / 2 : Math.PI / 2 }); }
}
// shelving against a wall, facing n into the room
// a run along the sales side of the partition (a back counter's shelves, pegboard, back bar), cut either side of the STAFF
// doorway so it never stands in it: the pieces of [a0, a1] clear of the door by 0.25 m, each at least 0.8 m long
function aroundStaff(c, a0, a1) { if (c.sdx == null) return a1 - a0 > 0.8 ? [[a0, a1]] : []; const g0 = c.sdx - 0.75, g1 = c.sdx + 0.75; return [[a0, Math.min(a1, g0)], [Math.max(a0, g1), a1]].filter(([a, b]) => b - a > 0.8); }
function wallShelf(L, axis, a0, a1, at, n, hh, fam, levels = 4, col = 0x8a8e94, browse = true) {
  const d = 0.44;
  wbox(axis, a0, a1, 0, 0.12, at, n, d, 0x2a2c30, 'flat', { collide: false });
  const lh = (hh - 0.2) / levels;
  for (let i = 0; i <= levels; i++) { const y = 0.13 + i * lh; wbox(axis, a0, a1, y, y + 0.03, at, n, d, col, 'flat', { collide: false }); if (i < levels) products(fam, axis, a0 + 0.02, a1 - 0.02, y + 0.03, y + 0.03 + lh * 0.84, at + n * 0.06, n); }
  for (const a of [a0, a1]) wbox(axis, a - 0.03, a + 0.03, 0, hh, at, n, d, col, 'flat', { collide: false });
  if (axis === 'x') addCol(a0, Math.min(at, at + n * d), a1, Math.max(at, at + n * d), 0, hh); else addCol(Math.min(at, at + n * d), a0, Math.max(at, at + n * d), a1, 0, hh);
  if (browse) for (let a = a0 + 0.8; a < a1 - 0.5; a += 2.2) { const q = at + n * (d + 0.6); L.browse.push(axis === 'x' ? { x: a, z: q, yaw: n > 0 ? Math.PI : 0 } : { x: q, z: a, yaw: n > 0 ? -Math.PI / 2 : Math.PI / 2 }); }
}
// a run of glass-door fridges, lit from inside
function fridges(L, axis, a0, a1, at, n, hh = 2.15) {
  const d = 0.78; wbox(axis, a0, a1, 0, hh + 0.25, at, n, 0.08, 0x2a2c30, 'flat', { collide: false }); wbox(axis, a0, a1, hh, hh + 0.25, at, n, d, 0x2a2c30, 'flat', { collide: false }); wbox(axis, a0, a1, 0, 0.2, at, n, d, 0x2a2c30, 'flat', { collide: false }); for (const a of [a0, a1 - 0.05]) wbox(axis, a, a + 0.05, 0, hh + 0.25, at, n, d, 0x2a2c30, 'flat', { collide: false });
  if (axis === 'x') addCol(a0, Math.min(at, at + n * d), a1, Math.max(at, at + n * d), 0, hh + 0.25); else addCol(Math.min(at, at + n * d), a0, Math.max(at, at + n * d), a1, 0, hh + 0.25);
  const nd = Math.max(1, Math.round((a1 - a0) / 0.82)), w = (a1 - a0) / nd;
  for (let k = 0; k < nd; k++) {
    const u0 = a0 + k * w + 0.05, u1 = a0 + (k + 1) * w - 0.05;
    wq('shopGlow', axis, u0, u1, 0.22, hh - 0.05, at + n * (d - 0.02), n, UV.fridge, [1.05, 1.08, 1.12]);
    wq('shopGlass', axis, u0, u1, 0.2, hh, at + n * (d + 0.015), n, [0, 0, 1, 1], WHITE);
    const hx = n > 0 ? u1 - 0.09 : u0 + 0.06; wbox(axis, hx, hx + 0.03, 0.8, 1.6, at + n * (d + 0.02), n, 0.05, [0.85, 0.86, 0.9], 'shiny', { collide: false });
  }
  wq('neon', axis, a0, a1, hh + 0.04, hh + 0.2, at + n * (d + 0.005), n, [0, 0, 1, 1], [0.4, 1.2, 1.7]);
  for (let a = a0 + 0.6; a < a1 - 0.3; a += 1.6) { const q = at + n * (d + 0.7); L.browse.push(axis === 'x' ? { x: a, z: q, yaw: n > 0 ? Math.PI : 0 } : { x: q, z: a, yaw: n > 0 ? -Math.PI / 2 : Math.PI / 2 }); }
}
// counter body with a top; glass = display counter with lit trays inside (jewellers, gun shops, pawn)
function counter(x0, z0, x1, z1, hex, topHex = 0x1c1c20, glass = false, trayUV = null) {
  if (!glass) { solid(x0, 0, z0, x1, 1.0, z1, hex, 'wood'); deco(x0 - 0.05, 1.0, z0 - 0.05, x1 + 0.05, 1.06, z1 + 0.05, topHex, 'shiny'); return; }
  solid(x0, 0, z0, x1, 0.45, z1, hex, 'wood'); addCol(x0, z0, x1, z1, 0.45, 1.0);
  qy('shopGlow', x0 + 0.04, x1 - 0.04, z0 + 0.04, z1 - 0.04, 0.47, trayUV || UV.tray, [0.9, 0.9, 0.95]);
  box('shopGlass', x0, 0.45, z0, x1, 1.0, z1, WHITE, { noTop: false });
  deco(x0 - 0.02, 0.98, z0 - 0.02, x1 + 0.02, 1.0, z1 + 0.02, 0xb8bcc2, 'shiny');
}
function register(x, z, yaw) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  B.rbox('flat', OX + x, OZ + z, 0.2, 0.17, 1.06, 1.2, yaw, C(0x2a2c30));
  B.rbox('flat', OX + x - s * 0.06, OZ + z - c * 0.06, 0.13, 0.04, 1.2, 1.4, yaw, C(0x1c1c20));
  B.rbox('shopGlow', OX + x - s * 0.04, OZ + z - c * 0.04, 0.1, 0.005, 1.24, 1.37, yaw, [0.3, 0.9, 0.5]);
  B.rbox('flat', OX + x + s * 0.12, OZ + z + c * 0.12, 0.14, 0.05, 1.2, 1.24, yaw, C(0xe8e8e0));
}
function lamp(x, z, y, style, rgb) {
  if (BL) BL.push([OX + x, y - 0.8, OZ + z, [rgb[0], rgb[1], rgb[2]], style === 'warm' ? 0.42 : 0.5, style === 'warm' ? 3.4 : 4.2]);
  if (style === 'warm') { cyl('flat', x, z, 0.01, 0.01, y - 0.55, y, 4, 0x101010, false); cyl('flat', x, z, 0.2, 0.05, y - 0.72, y - 0.55, 12, 0x2a2420, false); cyl('neon', x, z, 0.15, 0.15, y - 0.735, y - 0.72, 10, [rgb[0] * 1.4, rgb[1] * 1.2, rgb[2] * 0.8]); }
  else qy('neon', x - 0.6, x + 0.6, z - 0.16, z + 0.16, y - 0.02, [0, 0, 1, 1], [rgb[0] * 0.75, rgb[1] * 0.75, rgb[2] * 0.75], true);
}
function picture(axis, a0, a1, y0, y1, at, n, uv, glowing = false) { wbox(axis, a0 - 0.04, a1 + 0.04, y0 - 0.04, y1 + 0.04, at, n, 0.025, 0x1c1814, 'flat', { collide: false }); wq(glowing ? 'shopGlow' : 'shopAtlas', axis, a0, a1, y0, y1, at + n * 0.03, n, uv); }
function sign(axis, a0, a1, y0, y1, at, n, name, glowing = true) { wq(glowing ? 'shopGlow' : 'shopAtlas', axis, a0, a1, y0, y1, at + n * 0.02, n, UV['sign_' + name], glowing ? [0.85, 0.85, 0.85] : WHITE); }
function chair(x, z, yaw, hex = 0x3a3a40) { B.rbox('flat', OX + x, OZ + z, 0.22, 0.22, 0.42, 0.47, yaw, C(hex)); const s = Math.sin(yaw), c = Math.cos(yaw); B.rbox('flat', OX + x - s * 0.2, OZ + z - c * 0.2, 0.22, 0.03, 0.47, 0.95, yaw, C(hex)); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.cyl('flat', OX + x + a * 0.17 * c + b * 0.17 * s, OZ + z - a * 0.17 * s + b * 0.17 * c, 0.02, 0.02, 0, 0.42, 4, C(0x1c1c1c), 6, 6, false); }
function stool(x, z, hex = 0xc8322e, h = 0.75) { cyl('shiny', x, z, 0.035, 0.035, 0, h - 0.05, 6, [0.8, 0.8, 0.85]); cyl('flat', x, z, 0.2, 0.2, h - 0.06, h, 10, hex); cyl('shiny', x, z, 0.2, 0.2, 0, 0.03, 10, [0.7, 0.7, 0.75]); }
function crates(x, z, n, w = 0.6) { for (let i = 0; i < n; i++) { const h = R.range(0.35, 0.6), y = i * 0.5, ox = R.range(-0.08, 0.08); deco(x - w / 2 + ox, y, z - w / 2, x + w / 2 + ox, y + h, z + w / 2, R.pick([0xa8845a, 0xb8946a, 0x9a7a52]), 'flat'); qz('shopAtlas', x - w / 2 + ox + 0.02, x + w / 2 + ox - 0.02, y + 0.03, y + h - 0.03, z + w / 2 + 0.005, 1, UV[R.pick(STRIPS.cardboard)]); } addCol(x - w / 2 - 0.1, z - w / 2, x + w / 2 + 0.1, z + w / 2, 0, n * 0.5 + 0.2); }

// the builder toolkit, for the venue floors (venuefloor.js) that share this module's build context
export const SI = { box, addCol, solid, deco, qz, qx, qy, wq, wbox, cyl, glow, products, gondola, wallShelf, fridges, counter, register, lamp, picture, sign, chair, stool, crates, C,
  get B() { return B; }, get R() { return R; }, get BL() { return BL; }, light(x, y, z, rgb, k = 0.5, rad = 4) { if (BL) BL.push([OX + x, y, OZ + z, rgb, k, rad]); } };

// ---------------------------------------------------------------- baked light
const EMIT = new Set(['neon', 'shopGlow', 'shopDyn', 'shopGlass', 'winlight', 'winview', 'winsea', 'nightglow', 'signs', 'venueGlow', 'venueAdd']);
// split big quads into a grid so light pools and contact shadows can vary across floors, walls and ceilings
export function tessellate(bd, maxE) { const it = tessellateGen(bd, maxE); while (!it.next().done); }
// the same, a bucket at a time (rooms built in place are tessellated over several frames)
export function* tessellateGen(bd, maxE) {
  for (const [name, k] of bd.buckets) {
    if (EMIT.has(name) || !k.v) continue;
    yield;
    const I = k.i, P = k.p, N = k.n, U = k.uv, Cc = k.c, out = [];
    const len = (a, b) => Math.hypot(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]);
    for (let j = 0; j < I.length;) {
      const a = I[j];
      if (j + 5 < I.length && I[j + 1] === a + 1 && I[j + 2] === a + 2 && I[j + 3] === a && I[j + 4] === a + 2 && I[j + 5] === a + 3) {
        const b = a + 1, c = a + 2, d = a + 3, nu = Math.min(20, Math.ceil(len(a, b) / maxE)), nv = Math.min(20, Math.ceil(len(a, d) / maxE));
        if (nu * nv <= 1) { out.push(a, b, c, a, c, d); j += 6; continue; }
        const v0 = k.v, w = (q, u, v) => (1 - u) * (1 - v) * q[0] + u * (1 - v) * q[1] + u * v * q[2] + (1 - u) * v * q[3];
        for (let jv = 0; jv <= nv; jv++) for (let iu = 0; iu <= nu; iu++) {
          const u = iu / nu, v = jv / nv;
          for (let e = 0; e < 3; e++) { P.push(w([P[a * 3 + e], P[b * 3 + e], P[c * 3 + e], P[d * 3 + e]], u, v)); Cc.push(w([Cc[a * 3 + e], Cc[b * 3 + e], Cc[c * 3 + e], Cc[d * 3 + e]], u, v)); N.push(N[a * 3 + e]); }
          for (let e = 0; e < 2; e++) U.push(w([U[a * 2 + e], U[b * 2 + e], U[c * 2 + e], U[d * 2 + e]], u, v));
          if (k.a) k.a.push(0, 0, 0, 0);
          k.v++;
        }
        for (let jv = 0; jv < nv; jv++) for (let iu = 0; iu < nu; iu++) { const q = v0 + jv * (nu + 1) + iu; out.push(q, q + 1, q + nu + 2, q, q + nu + 2, q + nu + 1); }
        j += 6; continue;
      }
      out.push(I[j], I[j + 1], I[j + 2]); j += 3;
    }
    k.i = out;
  }
}
const sst = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// ambient + light pools from the fixtures (each light only reaches the room it hangs in) + contact shadows where surfaces meet
export function bakeLight(bd, rooms, lights, amb = [0.6, 0.6, 0.58], only = null, v0 = 0, v1 = -1) {
  const roomOf = (x, y, z) => { for (let i = 0; i < rooms.length; i++) { const r = rooms[i]; if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && y <= (r.y1 || 9) + 0.05) return i; } return -1; };
  const Ls = lights.map(([x, y, z, c, k = 0.5, rad = 4]) => ({ x, y, z, r: c[0] * k, g: c[1] * k, b: c[2] * k, R2: rad * rad, room: roomOf(x, y - 0.05, z) }));
  for (const [name, k] of bd.buckets) {
    if (EMIT.has(name) || (only && name !== only)) continue;
    const p = k.p, n = k.n, c = k.c, nv = only ? v1 : k.v;
    for (let i = only ? v0 : 0; i < nv; i++) {
      const px = p[i * 3], py = p[i * 3 + 1], pz = p[i * 3 + 2], nx = n[i * 3], ny = n[i * 3 + 1], nz = n[i * 3 + 2];
      const ri = roomOf(px + nx * 0.06, py + ny * 0.06, pz + nz * 0.06), R0 = rooms[ri];
      let lr = amb[0], lg = amb[1], lb = amb[2];
      for (const l of Ls) {
        if (ri >= 0 && l.room >= 0 && l.room !== ri) continue;
        const dx = l.x - px, dy = l.y - py, dz = l.z - pz, d2 = dx * dx + dy * dy + dz * dz + 0.02; if (d2 > l.R2 * 9) continue;
        const d = Math.sqrt(d2), lam = Math.max(0, (dx * nx + dy * ny + dz * nz) / d * 0.7 + 0.3), att = 1 / (1 + d2 / l.R2);
        lr += l.r * att * lam; lg += l.g * att * lam; lb += l.b * att * lam;
      }
      let ao = 1;
      if (R0) {
        const dw = Math.min(px - R0.x0, R0.x1 - px, pz - R0.z0, R0.z1 - pz), y1 = R0.y1 || 3.4;
        if (ny > 0.7) ao *= py < 0.05 ? 0.62 + 0.38 * sst(0, 1.1, dw) : 0.85 + 0.15 * sst(0, 0.4, dw);
        else if (ny < -0.7) ao *= 0.7 + 0.3 * sst(0, 0.9, dw);
        else { ao *= 0.6 + 0.4 * sst(0, 0.85, py); ao *= 0.78 + 0.22 * sst(0, 0.6, y1 - py); const dc = Math.abs(nx) > 0.5 ? Math.min(pz - R0.z0, R0.z1 - pz) : Math.min(px - R0.x0, R0.x1 - px); ao *= 0.74 + 0.26 * sst(0, 0.7, dc); }
      }
      c[i * 3] *= Math.min(1.7, lr) * ao; c[i * 3 + 1] *= Math.min(1.7, lg) * ao; c[i * 3 + 2] *= Math.min(1.7, lb) * ao;
    }
  }
}

// the same, in slices of a few thousand vertices (rooms built in place are baked over several frames)
export function* bakeLightGen(bd, rooms, lights, amb = [0.6, 0.6, 0.58], chunk = 2500) {
  for (const [name, k] of bd.buckets) {
    if (EMIT.has(name) || !k.v) continue;
    for (let i0 = 0; i0 < k.v; i0 += chunk) { bakeLight(bd, rooms, lights, amb, name, i0, Math.min(k.v, i0 + chunk)); yield; }
  }
}
// ---------------------------------------------------------------- pooled dynamic props
const UNIT = new THREE.BoxGeometry(1, 1, 1); UNIT.translate(0, 0.5, 0);
const UNITC = new THREE.BoxGeometry(1, 1, 1);
function lam(hex, o = {}) { return new THREE.MeshLambertMaterial({ color: hex, ...o }); }
function bas(hex, o = {}) { return new THREE.MeshBasicMaterial({ color: hex, ...o }); }
function plane(uv, mat) { const g = new THREE.PlaneGeometry(1, 1); setUV(g, uv); return new THREE.Mesh(g, mat); }
export function setUV(g, uv) { const a = g.attributes.uv; a.setXY(0, uv[0], uv[3]); a.setXY(1, uv[2], uv[3]); a.setXY(2, uv[0], uv[1]); a.setXY(3, uv[2], uv[1]); a.needsUpdate = true; }
function mk(parent, geo, mat, sx, sy, sz, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = false; parent.add(m); return m; }

export class ShopInterior {
  constructor(scene) {
    MATS.winlight = MATS.winlight || new THREE.MeshBasicMaterial({ color: 0xcfe0f4 });
    const atlas = getAtlas(), dyn = getDyn();
    this.mats = Object.assign(Object.create(MATS), {
      shopAtlas: new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true }),
      shopGlow: new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true }),
      shopDyn: new THREE.MeshBasicMaterial({ map: dyn.tex, vertexColors: true }),
      shopGlass: new THREE.MeshStandardMaterial({ color: 0xd8eef8, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3, depthWrite: false }),
    });
    // the pooled props carry no vertex colours
    this.pm = { atlas: new THREE.MeshLambertMaterial({ map: atlas }), glow: new THREE.MeshBasicMaterial({ map: atlas }), dyn: new THREE.MeshBasicMaterial({ map: dyn.tex }), dynL: new THREE.MeshLambertMaterial({ map: dyn.tex }) };
    for (const k of ['shopGlow', 'shopDyn', 'shopGlass']) { this.mats[k].userData.noShadow = true; this.mats[k].userData.noReceive = true; }
    this.mats.shopGlass.userData.renderOrder = 3;
    this.group = new THREE.Group(); this.group.name = 'shop interior'; scene.add(this.group);
    this.slots = new Map(); this.cols = []; this.L = null; this.geoCount = 0;
    this._props(scene); VF.initProps(this, scene);
  }
  // ---- geometry pool: one mesh per material, buffers reused while they are big enough
  _bake(builder) {
    for (const s of this.slots.values()) s.mesh.visible = false;
    this.tris = 0; for (const k of builder.buckets.values()) this.tris += k.i.length / 3;
    for (const [name, k] of builder.buckets) {
      if (!k.v) continue;
      const mat = this.mats[name]; if (!mat) continue;
      let s = this.slots.get(name); const nv = k.v, ni = k.i.length;
      if (!s || s.capV < nv || s.capI < ni) {
        const capV = P2(nv), capI = P2(ni), g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(capV * 3), 3));
        g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(capV * 3), 3, true));
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(capV * 2), 2));
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(capV * 3), 3));
        g.setIndex(new THREE.BufferAttribute(capV > 65535 ? new Uint32Array(capI) : new Uint16Array(capI), 1));
        for (const a of Object.values(g.attributes)) a.setUsage(THREE.DynamicDrawUsage); g.index.setUsage(THREE.DynamicDrawUsage);
        if (s) { s.mesh.geometry.dispose(); s.mesh.geometry = g; } else { const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.castShadow = false; m.receiveShadow = !mat.userData.noReceive; if (mat.userData.renderOrder) m.renderOrder = mat.userData.renderOrder; this.group.add(m); s = { mesh: m }; this.slots.set(name, s); }
        s.capV = capV; s.capI = capI; this.geoCount++;
      }
      const g = s.mesh.geometry, A = g.attributes;
      A.position.array.set(k.p); A.uv.array.set(k.uv); A.color.array.set(k.c); g.index.array.set(k.i);
      const nn = A.normal.array, src = k.n; for (let i = 0; i < src.length; i++) nn[i] = Math.round(src[i] * 127);
      for (const a of [A.position, A.normal, A.uv, A.color]) { a.clearUpdateRanges(); a.addUpdateRange(0, nv * a.itemSize); a.needsUpdate = true; }
      g.index.clearUpdateRanges(); g.index.addUpdateRange(0, ni); g.index.needsUpdate = true;
      g.setDrawRange(0, ni); g.boundingSphere = this._sphere; g.boundingBox = null;
      s.mesh.visible = true;
    }
  }
  // the pooled props (cameras, safe, keypad, registers...) for a room in place, and putting them away again
  placeActive(L, st, shop) { this._hideProps(); VF.hideProps(); this._placeProps(L, st, shop); }
  hideActive() { this._hideProps(); VF.hideProps(); }
  clear() {
    if (this.cols.length) { G.col.purge(this.cols); this.cols.length = 0; }
    for (const s of this.slots.values()) s.mesh.visible = false;
    this._hideProps(); VF.hideProps(); this.L = null;
  }

  // ================================================================ build
  // the room on its own (remote, pooled buffers and props): the old way in, still used when a door has no room in place
  build(shop, st) {
    if (G.inworld) G.inworld.finish();
    const it = this.gen(shop, st, null, null); let r = it.next(); while (!r.done) r = it.next(); return r.value;
  }
  // Lay the room out, bake its light and either keep it here (remote) or, with a plan, move it into its building and bake it
  // into the shell's own meshes. A generator: it yields between steps so a room can be built over a few frames.
  *gen(shop, st, plan, shell) {
    if (!shell) this.clear();
    const kind = KINDS[shop.kind] ? shop.kind : 'bodega', K = KINDS[kind];
    R = new RNG(seedOf(shop.id) ^ 0x5bd1e995); B = new Builder(); COLS = shell ? shell.cols : this.cols; BL = []; XF = plan ? plan.regs : null; SRC = plan ? [] : null;
    const bdr = K.bd || [4.6, 5.4];
    let W = Math.round(R.range(K.w[0], K.w[1]) * 2) / 2, SD = Math.round(R.range(K.sales[0], K.sales[1]) * 2) / 2, BD = Math.round(R.range(bdr[0], bdr[1]) * 2) / 2; const PT = 0.2;
    if (plan) { W = plan.W; SD = plan.SD; BD = plan.BD; }
    const S0 = BD + PT, D = S0 + SD; let H = K.H || (kind === 'bar' || kind === 'jeweller' ? 3.6 : 3.35); if (plan) H = plan.H;
    let left = R.chance(0.5); // stock room (and counter side) on the west
    if (plan) left = plan.left;
    const Ws = plan ? plan.Ws : Math.round(W * R.range(0.54, 0.62) * 2) / 2;
    const stock = left ? { x0: 0, x1: Ws } : { x0: W - Ws, x1: W }, office = left ? { x0: Ws + PT, x1: W } : { x0: 0, x1: W - Ws - PT }, px = left ? Ws : W - Ws - PT;
    const sideX = left ? 0 : W, inward = left ? 1 : -1; // the counter-side wall and the direction into the room from it
    const cType = plan && plan.cType ? plan.cType : K.counter; const L = this.L = shell ? { shell } : {}; Object.assign(L, { kind, shop, W, D, BD, S0, H, left, browse: [], seats: [], queue: [], cams: [], pirs: [], cases: [], racks: [], spots: {}, zones: {}, lights: [], fixtures: [], rooms: [], v: { seats: [], spots: {}, marks: [], areas: {} }, inworld: !!plan, noHeater: !!(plan && plan.stair) });
    L.stock = stock; L.office = office;
    L.world = plan ? (x, z) => { const f = plan.regs.main; return { x: f.X(OX + x, OZ + z), z: f.Z(OX + x, OZ + z) }; } : (x, z) => ({ x: OX + x, z: OZ + z });
    // ---- palette by kind
    const PAL = {
      store: [0xe8e8e0, 0xd8d8d0, 'concrete', 0x2f8f5a], bodega: [0xe8dcc0, 0xc8c0b0, 'concrete', 0xd8a028], liquor: [0xd8d4c8, 0xa8a49c, 'concrete', 0x5a2a6a], diner: [0xe8d8b0, 0xe8e0d0, 'tile', 0xb8322e],
      cafe: [0xd8c8a8, 0x7a5a40, 'wood', 0x2a4a3a], jeweller: [0xe8e0d0, 0x2a2a3a, 'carpet', 0x1c1c2a], pawn: [0xc8c0a8, 0x8a8478, 'concrete', 0x8a6a2a], tattoo: [0x2a2a30, 0x4a3a3a, 'wood', 0x101014],
      laundromat: [0xd8e8e8, 0xc8d0d0, 'tile', 0x2a8aa8], pharmacy: [0xf0f4f0, 0xe0e4e0, 'concrete', 0x1a8a4a], electronics: [0xe0e4e8, 0x3a3e44, 'concrete', 0x1a4a8a], gunshop: [0x8a8274, 0x6a6a60, 'concrete', 0x3a3a30],
      clothes: [0xf0ece4, 0xb8a888, 'wood', 0x1c1c22], bar: [0x3a2418, 0x5a3a24, 'wood', 0x2a1810], barber: [0xe8e4dc, 0x5a3a2a, 'tile', 0x8a1c1c], hardware: [0xd8d0b8, 0x9a9488, 'concrete', 0xd86a28],
      ...VF.PAL,
    }[kind];
    const wallC = PAL[0], floorC = PAL[1], floorM = PAL[2], accent = PAL[3];
    const lightStyle = K.light, LC = lightStyle === 'warm' ? [1.0, 0.86, 0.66] : lightStyle === 'neon' ? [1.0, 0.5, 0.9] : [0.92, 0.97, 1.0];
    // ---- shell: floor, ceiling, outer walls with the front and back doors
    const fdx = plan ? plan.fdx : cType === 'front' || cType === 'side' ? W / 2 + inward * 0.9 : W / 2;
    let backNorth = R.chance(0.72), bdx = backNorth ? clamp((stock.x0 + stock.x1) / 2 + (left ? -0.8 : 0.8), stock.x0 + 1.2, stock.x1 - 1.4) : 0, bdz = backNorth ? 0 : BD * 0.42;
    if (plan) { backNorth = plan.backNorth; bdx = plan.bdx; bdz = plan.bdz; }
    const t = 0.3, hd = 2.25;
    const fl = (x0, z0, x1, z1, hex, mat) => {
      if (mat === 'tile') { B.flat('concrete', OX + x0, OZ + z0, OX + x1, OZ + z1, 0, 4, C(hex)); for (let i = Math.floor(x0); i < x1; i++) for (let j = Math.floor(z0); j < z1; j++) if ((i + j) % 2) B.flat('paint', OX + Math.max(x0, i), OZ + Math.max(z0, j), OX + Math.min(x1, i + 1), OZ + Math.min(z1, j + 1), 0.006, 1, C(kind === 'diner' ? 0x1c1c22 : kind === 'barber' ? 0x2a2a2e : 0x7ab0c0)); }
      else if (mat === 'carpet') { B.flat('flat', OX + x0, OZ + z0, OX + x1, OZ + z1, 0, 4, C(0x2a1a3a, 1)); B.flat('paint', OX + x0 + 0.4, OZ + z0 + 0.4, OX + x1 - 0.4, OZ + z1 - 0.4, 0.006, 1, C(0x5a1a2a, 1)); }
      else B.flat(mat, OX + x0, OZ + z0, OX + x1, OZ + z1, 0, mat === 'wood' ? 3 : 4, C(hex, 1.2));
    };
    const hole = plan && plan.floorHole; // a stairwell through the back-room floor (venues in place: the bank's stair to the vault)
    const flc = (x0, z0, x1, z1, hex, mat) => { if (!hole || hole.x1 <= x0 || hole.x0 >= x1 || hole.z1 <= z0 || hole.z0 >= z1) return fl(x0, z0, x1, z1, hex, mat); if (hole.z0 > z0) fl(x0, z0, x1, hole.z0, hex, mat); if (hole.z1 < z1) fl(x0, hole.z1, x1, z1, hex, mat); if (hole.x0 > x0) fl(x0, Math.max(z0, hole.z0), hole.x0, Math.min(z1, hole.z1), hex, mat); if (hole.x1 < x1) fl(hole.x1, Math.max(z0, hole.z0), x1, Math.min(z1, hole.z1), hex, mat); };
    flc(0, S0, W, D, floorC, floorM); flc(stock.x0, 0, stock.x1, BD, 0x8a8a84, 'concrete'); flc(office.x0, 0, office.x1, BD, 0x6a5a48, 'wood');
    const ceil = lightStyle === 'neon' ? 0x1c1c20 : kind === 'bar' ? 0x2a1c14 : 0xe4e2dc; B.quad('flat', OX, H, OZ, OX + W, H, OZ, OX + W, H, OZ + D, OX, H, OZ + D, 0, -1, 0, 0, 0, 1, 1, ...C(ceil, 0.9));
    if (lightStyle === 'fluoro') { const gc = C(0xa8a8a4, 0.9); for (let x = 0.6; x < W; x += 0.6) qy('flat', x - 0.015, x + 0.015, S0, D, H - 0.004, [0, 0, 1, 1], gc, true); for (let z = S0 + 0.6; z < D; z += 1.2) qy('flat', 0, W, z - 0.015, z + 0.015, H - 0.004, [0, 0, 1, 1], gc, true); }
    // outer walls (colliders run the full height; the doorways are filled by door colliders)
    let wmat = 'flat'; const wallBox = (x0, z0, x1, z1, hex, y0 = 0, y1 = H, col = true) => solid(x0, y0, z0, x1, y1, z1, hex, wmat, { collide: col, tw: 3, th: 3, noTop: y1 >= H, flags: { noCam: false }, mul: 1.05 });
    const zWall = (x0, x1, z0, z1, gaps, hex) => { let a = x0; for (const [g0, g1, gh, sill, glass] of gaps.sort((p, q) => p[0] - q[0])) { if (g0 > a) wallBox(a, z0, g0, z1, hex); if (gh < H) { wallBox(g0, z0, g1, z1, hex, gh, H, false); addCol(g0, z0, g1, z1, gh, H, { noCam: false }); } if (sill) wallBox(g0, z0, g1, z1, hex, 0, sill); if (glass) addCol(g0, z0, g1, z1, sill || 0, gh, { noCam: false }); a = g1; } if (a < x1) wallBox(a, z0, x1, z1, hex); };
    const xWall = (z0, z1, x0, x1, gaps, hex) => { let a = z0; for (const [g0, g1, gh] of gaps.sort((p, q) => p[0] - q[0])) { if (g0 > a) wallBox(x0, a, x1, g0, hex); wallBox(x0, g0, x1, g1, hex, gh, H, false); addCol(x0, g0, x1, g1, gh, H, { noCam: false }); a = g1; } if (a < z1) wallBox(x0, a, x1, z1, hex); };
    wmat = 'concrete'; zWall(-t, W + t, -t, 0, backNorth ? [[bdx - 0.55, bdx + 0.55, hd]] : [], 0xb8b4a8); wmat = 'flat'; // north: the back rooms' block wall
    if (!plan) zWall(-t, W + t, D, D + t, [[fdx - 0.95, fdx + 0.95, 2.45]], wallC); // front
    else { // the shop front itself: the door and the window, open to the street (glass in the window, a real door in the doorway)
      const gaps = [[fdx - 0.55, fdx + 0.55, 2.55, 0, false]]; for (const [a0, a1] of plan.win) gaps.push([a0, a1, plan.head, plan.sill, true]);
      zWall(-t, W + t, D, D + t, gaps, wallC);
      for (const [a0, a1] of plan.win) {
        box('shopGlass', a0, plan.sill, D + t - 0.07, a1, plan.head, D + t - 0.05, WHITE);
        deco(a0 - 0.04, plan.sill - 0.06, D + 0.02, a1 + 0.04, plan.sill, D + t, 0x2a2c30); deco(a0 - 0.04, plan.head, D + 0.02, a1 + 0.04, plan.head + 0.06, D + t, 0x2a2c30);
        for (const u of [a0, a1 - 0.05]) deco(u, plan.sill, D + t - 0.1, u + 0.05, plan.head, D + t - 0.02, 0x1c1e22);
        if (a1 - a0 > 2.6) { const n = Math.round((a1 - a0) / 1.8); for (let k = 1; k < n; k++) { const u = a0 + (a1 - a0) * k / n; deco(u - 0.025, plan.sill, D + t - 0.1, u + 0.025, plan.head, D + t - 0.02, 0x1c1e22); } }
      }
      // door frame and a worn threshold strip
      deco(fdx - 0.62, 0, D - 0.02, fdx - 0.55, 2.6, D + t, 0x1c1e22); deco(fdx + 0.55, 0, D - 0.02, fdx + 0.62, 2.6, D + t, 0x1c1e22); deco(fdx - 0.62, 2.55, D - 0.02, fdx + 0.62, 2.62, D + t, 0x1c1e22);
      B.flat('shiny', OX + fdx - 0.55, OZ + D - 0.02, OX + fdx + 0.55, OZ + D + t + 0.02, 0.012, 1, [0.55, 0.56, 0.58]);
    }
    xWall(0, D, -t, 0, !backNorth && left ? [[bdz - 0.55, bdz + 0.55, hd]] : [], left ? 0xb8b4a8 : wallC); // west
    xWall(0, D, W, W + t, !backNorth && !left ? [[bdz - 0.55, bdz + 0.55, hd]] : [], !left ? 0xb8b4a8 : wallC); // east
    // partitions: sales | back, stock | office. Staff door behind the counter, office door near the sales side
    const sdx = cType === 'back' ? (left ? 1.75 : W - 1.75) : sideX + inward * 0.72;
    zWall(0, W, BD, S0, [[sdx - 0.5, sdx + 0.5, hd], ...VF.partitionGaps(kind, { W, left, sdx, stock, cType, BD, S0, H })], wallC);
    const odz = BD - 1.1; xWall(0, BD, px, px + PT, [[odz - 0.5, odz + 0.5, hd]], 0xc8c0b0);
    // wainscot, baseboard and crown on the sales floor
    const wc = C(kind === 'bar' || kind === 'tattoo' ? 0x1c120c : kind === 'diner' ? 0xa8322a : 0x5a5448, 1.1);
    for (const [ax, a0, a1, at, n] of [['x', 0, W, S0, 1], ['z', S0, D, 0, 1], ['z', S0, D, W, -1]]) { wbox(ax, a0, a1, 0, 0.1, at, n, 0.03, wc, 'flat', { collide: false }); if (kind === 'diner' || kind === 'bar' || kind === 'barber' || kind === 'cafe' || kind === 'restaurant' || kind === 'hotel' || kind === 'books' || kind === 'bank') wbox(ax, a0, a1, 0.1, 1.0, at, n, 0.02, kind === 'bank' || kind === 'hotel' ? C(0x3a2414, 1.1) : wc, 'flat', { collide: false }); wbox(ax, a0, a1, H - 0.12, H, at, n, 0.04, C(0xe8e4dc, 1), 'flat', { collide: false }); }
    // front windows either side of the door, with the street glow behind them, a door, and an OPEN sign
    if (!plan) {
      for (const [a0, a1] of VF.noWindows(kind) ? [] : [[0.5, fdx - 1.3], [fdx + 1.3, W - 0.5]]) { if (a1 - a0 < 0.8) continue; qz('winlight', a0, a1, 0.75, 2.75, D - 0.01, -1, [0, 0, 1, 1], WHITE); deco(a0 - 0.06, 0.7, D - 0.08, a1 + 0.06, 0.78, D, 0x2a2c30); deco(a0 - 0.06, 2.75, D - 0.08, a1 + 0.06, 2.82, D, 0x2a2c30); for (let u = a0 + 1.6; u < a1 - 0.3; u += 1.6) deco(u - 0.03, 0.75, D - 0.07, u + 0.03, 2.75, D, 0x2a2c30); }
      qz('winlight', fdx - 0.9, fdx + 0.9, 0.08, 2.35, D - 0.01, -1, [0, 0, 1, 1], [0.7, 0.72, 0.76]); for (const u of [fdx - 0.9, fdx - 0.03, fdx + 0.86]) deco(u, 0, D - 0.09, u + 0.06, 2.38, D, 0x1c1e22); deco(fdx - 0.92, 2.35, D - 0.09, fdx + 0.92, 2.45, D, 0x1c1e22);
      for (const u of [fdx - 0.35, fdx + 0.29]) deco(u, 0.95, D - 0.14, u + 0.06, 1.05, D - 0.08, [0.85, 0.85, 0.9], 'shiny');
      const owx = fdx + (fdx > W / 2 ? -2.6 : 2.6); if (owx > 0.6 && owx < W - 0.6) qz('shopGlow', owx - 0.45, owx + 0.45, 1.9, 2.32, D - 0.03, -1, UV.neon_open, [1, 1, 1]);
      qz('shopDyn', fdx + 0.15, fdx + 0.75, 1.1, 1.6, D - 0.1, -1, DUV.hours, [0.9, 0.9, 0.9]);
    } else if (plan.win.length && !VF.noWindows(kind)) { // the OPEN sign hangs in the window, readable from the street
      const w0 = plan.win[0], owx = (w0[0] + w0[1]) / 2; if (w0[1] - w0[0] > 1.1) { qz('shopGlow', owx - 0.45, owx + 0.45, 1.9, 2.32, D + t - 0.12, 1, UV.neon_open, [1, 1, 1]); deco(owx - 0.005, 2.32, D + t - 0.13, owx + 0.005, plan.head, D + t - 0.11, 0x101010); }
    }
    L.spots.front = { x: OX + fdx, z: OZ + D - 2.1, yaw: Math.PI }; L.spots.frontExit = { x: OX + fdx, z: OZ + D - 0.35 };
    yield;
    // ---- the counter, clerk posts and registers
    let cx0, cz0, cx1, cz1, clerk, clerk2, regs = [], cust, faceYaw;
    const CL = K.CL ? Math.min(K.CL, cType === 'back' ? W - 2.4 : SD - 3) : cType === 'back' ? clamp(W * 0.42, 3.4, 5.4) : cType === 'front' ? clamp(SD * 0.45, 3.2, 4.4) : 3.4;
    if (cType === 'back') {
      cx0 = left ? 0.95 : W - 0.95 - CL; cx1 = cx0 + CL; cz0 = S0 + 1.35; cz1 = S0 + 2.0; faceYaw = 0;
      clerk = { x: OX + (cx0 + cx1) / 2 + inward * 0.4, z: OZ + S0 + 0.7, yaw: 0 }; clerk2 = { x: OX + cx0 + (left ? CL - 0.6 : 0.6), z: OZ + S0 + 0.7, yaw: 0 };
      regs.push({ x: (cx0 + cx1) / 2 + inward * 0.4, z: cz0 + 0.3, yaw: Math.PI }); if (CL > 4) regs.push({ x: left ? cx1 - 0.55 : cx0 + 0.55, z: cz0 + 0.3, yaw: Math.PI });
      cust = { x: OX + regs[0].x, z: OZ + cz1 + 0.75 };
      L.zones.clerk = { x0: OX + cx0 - 1, z0: OZ + S0, x1: OX + cx1 + 0.1, z1: OZ + cz0 }; if (!left) L.zones.clerk = { x0: OX + cx0 - 0.1, z0: OZ + S0, x1: OX + cx1 + 1, z1: OZ + cz0 };
      for (let k = 0; k < 3; k++) L.queue.push({ x: OX + regs[0].x + inward * 0.2, z: OZ + cz1 + 1.0 + k * 0.8, yaw: Math.PI });
    } else {
      const zc1 = cType === 'front' ? D - 1.8 : S0 + 1.2 + CL, zc0 = zc1 - CL;
      cx0 = sideX + inward * 1.35; cx1 = sideX + inward * 2.0; cz0 = zc0; cz1 = zc1; faceYaw = left ? Math.PI / 2 : -Math.PI / 2;
      clerk = { x: OX + sideX + inward * 0.7, z: OZ + (zc0 + zc1) / 2 + 0.5, yaw: faceYaw }; clerk2 = { x: OX + sideX + inward * 0.7, z: OZ + zc0 + 0.6, yaw: faceYaw };
      regs.push({ x: (cx0 + cx1) / 2 - inward * 0.05, z: (zc0 + zc1) / 2 + 0.5, yaw: left ? -Math.PI / 2 : Math.PI / 2 }); if (CL > 3.6) regs.push({ x: (cx0 + cx1) / 2 - inward * 0.05, z: zc0 + 0.6, yaw: left ? -Math.PI / 2 : Math.PI / 2 });
      cust = { x: OX + cx1 + inward * 0.75, z: OZ + regs[0].z };
      L.zones.clerk = { x0: OX + Math.min(sideX, cx0), z0: OZ + S0, x1: OX + Math.max(sideX, cx0), z1: OZ + zc1 }; L.zones.clerk2 = { x0: OX + Math.min(sideX, cx1), z0: OZ + S0, x1: OX + Math.max(sideX, cx1), z1: OZ + zc0 };
      for (let k = 0; k < 3; k++) L.queue.push({ x: OX + cx1 + inward * (1.0 + k * 0.8), z: OZ + regs[0].z - 0.2, yaw: faceYaw + Math.PI });
      if (cType === 'front') { const e = left ? Math.max(cx0, cx1) - 0.16 : Math.min(cx0, cx1) + 0.02; for (let z = zc0 + 0.25; z < zc1 - 1.2; z += 0.3) deco(e, 1.06, z, e + 0.14, 1.12 + R.range(0.04, 0.12), z + 0.22, R.pick([0xd83a32, 0xf0c828, 0x2a6ab8, 0xe86a28, 0x2f9a52]), 'flat'); }
    }
    const minX = Math.min(cx0, cx1), maxX = Math.max(cx0, cx1);
    const glassCounter = kind === 'jeweller' || kind === 'gunshop' || kind === 'pawn';
    counter(minX, cz0, maxX, cz1, kind === 'bar' ? 0x3a2418 : kind === 'diner' ? 0xc8c8c8 : accent, kind === 'diner' ? 0xd8d8dc : 0x1c1c20, glassCounter, kind === 'gunshop' ? UV.guns : UV.tray);
    for (const r of regs) register(r.x, r.z, r.yaw);
    L.spots.counter = cust; L.spots.clerk = clerk; L.spots.clerk2 = clerk2; L.regs = regs.map((r) => ({ x: OX + r.x, z: OZ + r.z, y: 1.06, yaw: r.yaw })); L.counterRect = { x0: OX + minX, z0: OZ + cz0, x1: OX + maxX, z1: OZ + cz1 };
    // the shop's name over the counter, CCTV warning by the door
    if (cType === 'back') qz('shopDyn', (cx0 + cx1) / 2 - 1.5, (cx0 + cx1) / 2 + 1.5, H - 0.75, H - 0.2, S0 + 0.02, 1, DUV.name, [0.9, 0.9, 0.9]);
    else qx('shopDyn', (cz0 + cz1) / 2 - 1.4, (cz0 + cz1) / 2 + 1.4, H - 0.75, H - 0.2, sideX + inward * 0.02, inward, DUV.name, [0.9, 0.9, 0.9]);
    if (!plan) qz('shopAtlas', fdx + (fdx > W / 2 ? -2.0 : 1.1), fdx + (fdx > W / 2 ? -1.1 : 2.0), 2.55, 2.78, D - 0.04, -1, UV.sign_cctv);
    else { const u = fdx + (fdx > W / 2 ? -1.35 : 0.65); if (u > 0.2 && u + 0.7 < W - 0.2) qz('shopAtlas', u, u + 0.7, 2.62, 2.84, D - 0.01, -1, UV.sign_cctv); }
    // ---- free floor for fixtures (rectangle in front of / beside the counter, clear of the entrance)
    const A = cType === 'back' ? { x0: 0.5, x1: W - 0.5, z0: cz1 + 1.7, z1: D - 2.3 } : { x0: left ? maxX + 1.5 : 0.5, x1: left ? W - 0.5 : minX - 1.5, z0: S0 + 0.6, z1: D - 2.3 };
    L.A = A;
    const wallN = { axis: 'x', at: S0, n: 1, a0: cType === 'back' ? (left ? maxX + 1.3 : 0.4) : (left ? 2.6 : 0.4), a1: cType === 'back' ? (left ? W - 0.4 : minX - 1.3) : (left ? W - 0.4 : W - 2.6) }; // partition, sales side
    const wallO = { axis: 'z', at: left ? W : 0, n: left ? -1 : 1, a0: S0 + 0.95, a1: D - 1.6 }; // the long wall away from the counter
    const wallS = { axis: 'z', at: sideX, n: inward, a0: cz1 + 0.6, a1: D - 1.6 }; // the counter-side wall, in front of the counter
    yield;
    const nStruct = SRC ? SRC.length : 0;
    this._salesFloor(L, kind, A, wallN, wallO, wallS, { cx0: minX, cx1: maxX, cz0, cz1, sideX, inward, left, accent, H, fdx, cType, S0, D, W, sdx });
    if (plan) yield;
    if (plan) this._lanes(L, nStruct, { x0: 0, z0: S0, x1: W, z1: D, start: { x: fdx, z: D - 0.5 }, goals: [{ x: L.spots.counter.x - OX, z: L.spots.counter.z - OZ }, { x: sdx, z: S0 + 0.45 }] });
    yield;
    // ---- ceiling lights
    if (!VF.ownLights(kind)) for (let x = 1.6; x < W - 1; x += 3.2) for (let z = S0 + 1.6; z < D - 0.8; z += 2.8) lamp(x, z, H, lightStyle === 'warm' ? 'warm' : 'panel', LC);
    lamp((stock.x0 + stock.x1) / 2, BD / 2, H, 'panel', [0.92, 0.95, 1]); lamp((office.x0 + office.x1) / 2, BD / 2, H, 'warm', [1, 0.88, 0.7]);
    if (lightStyle === 'neon') { const nc = R.pick([[3, 0.4, 2.4], [0.4, 2.4, 3], [3, 1.2, 0.3]]); glow(0.02, H - 0.25, S0 + 0.4, 0.06, H - 0.2, D - 0.4, nc); glow(W - 0.06, H - 0.25, S0 + 0.4, W - 0.02, H - 0.2, D - 0.4, nc); if (!plan) glow(0.4, H - 0.25, D - 0.06, W - 0.4, H - 0.2, D - 0.02, nc); }
    // ---- back room and office
    if (plan) yield;
    this._backRoom(L, { stock, office, BD, H, left, backNorth, bdx, bdz, sdx, px, PT, odz, S0, W, plan });
    yield;
    // ---- extra floors and rooms some venues have (hotel corridor and room, office floor, auditorium...)
    L.bounds = { x0: OX - 1, z0: OZ - 1, x1: OX + W + 1, z1: OZ + D + 1, y1: H };
    const nA = SRC ? SRC.length : 0;
    VF.annex(kind, L, { W, D, H, S0, BD, left, fdx, stock, office, cType, plan });
    if (plan && plan.annexFix) {
      // a floor upstairs is placed only once the lobby is laid out (where its lift is): the annex's colliders, made on the
      // way, move to where it went now (or away with it, when it did not fit in the building)
      plan.annexFix(L);
      for (let k = nA; k < SRC.length; k++) { const q = SRC[k], a = OX + q.x0, c = OZ + q.z0, b2 = OX + q.x1, d = OZ + q.z1, f = XF.pick((a + b2) / 2, (c + d) / 2), r = f.rect(a, c, b2, d); G.col.move(q.b, r.x0, r.z0, r.x1, r.z1, q.y0 + f.dy, q.y1 + f.dy); }
    }
    yield;
    // ---- people
    L.spots.guard = { x: OX + fdx + (fdx > W / 2 ? -1.6 : 1.6), z: OZ + D - 1.4, yaw: Math.PI };
    L.zones.sales = { x0: OX, z0: OZ + S0, x1: OX + W, z1: OZ + D }; L.zones.stock = { x0: OX + stock.x0, z0: OZ, x1: OX + stock.x1, z1: OZ + BD }; L.zones.office = { x0: OX + office.x0, z0: OZ, x1: OX + office.x1, z1: OZ + BD };
    L.rect = { x0: OX, z0: OZ, x1: OX + W, z1: OZ + D };
    // ---- light rig: sales floor, counter, back
    const hexOf = (c) => ((Math.min(255, c[0] * 255) << 16) | (Math.min(255, c[1] * 255) << 8) | Math.min(255, c[2] * 255));
    L.lights = [[OX + W / 2, H - 0.3, OZ + (S0 + D) / 2 + 0.6, hexOf(LC), lightStyle === 'neon' ? 22 : 32], [OX + (minX + maxX) / 2, H - 0.3, OZ + (cz0 + cz1) / 2, lightStyle === 'neon' ? 0xff6ad8 : hexOf(LC), 18], [OX + W / 2, H - 0.3, OZ + BD / 2, 0xffe8c8, 20]];
    L.tint = lightStyle === 'warm' ? 0xffe2c0 : lightStyle === 'neon' ? 0xc8a0ff : 0xf4f8ff; L.level = lightStyle === 'neon' ? 0.55 : lightStyle === 'warm' ? 1.0 : 1.2;
    // ---- bake
    L.rooms.unshift({ x0: OX, z0: OZ + S0, x1: OX + W, z1: OZ + D, y1: H }, { x0: OX + stock.x0, z0: OZ, x1: OX + stock.x1, z1: OZ + BD, y1: H }, { x0: OX + office.x0, z0: OZ, x1: OX + office.x1, z1: OZ + BD, y1: H });
    if (plan && plan.extra) { yield; plan.extra(L, SI, { OX, OZ }); }
    yield* tessellateGen(B, G.quality && G.quality.level < 1 ? 1.4 : 0.9); yield;
    yield* bakeLightGen(B, L.rooms, BL, L.amb || [0.6, 0.6, 0.58]);
    this.tess = 0; for (const k of B.buckets.values()) this.tess += k.i.length / 3;
    if (!plan) {
      const bb = L.bounds; this._sphere = new THREE.Sphere(new THREE.Vector3((bb.x0 + bb.x1) / 2, bb.y1 / 2, (bb.z0 + bb.z1) / 2), Math.hypot(bb.x1 - bb.x0, bb.z1 - bb.z0, bb.y1) / 2 + 1);
      this._bake(B); B = null; BL = null; XF = null;
      this._placeProps(L, st, shop);
      return L;
    }
    // ---- into the building: move the geometry and the layout, then bake into the shell's own meshes
    xformBuilder(B, plan.regs); yield;
    xformData(L, plan.regs, inOX);
    L.frot = plan.regs.main.th; L.frame = plan.regs.main;
    const bk = B; B = null; BL = null; XF = null;
    yield* this._bakeShell(bk, shell);
    return L;
  }
  // the shell's own meshes (one per material, sized to fit, disposed when the room unloads)
  *_bakeShell(builder, shell) {
    for (const [name, k] of builder.buckets) {
      if (!k.v) continue; const mat = this.mats[name]; if (!mat) continue;
      const g = new THREE.BufferGeometry(), nv = k.v;
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(k.p), 3));
      const nn = new Int8Array(nv * 3); for (let i = 0; i < nn.length; i++) nn[i] = Math.round(k.n[i] * 127); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3, true));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(k.uv), 2)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(k.c), 3));
      g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(k.i) : new Uint16Array(k.i), 1));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.castShadow = false; m.receiveShadow = !mat.userData.noReceive; if (mat.userData.renderOrder) m.renderOrder = mat.userData.renderOrder; m.name = name;
      if (name === 'shopDyn') m.visible = false; // the dynamic sign shows the active shop's name only
      shell.group.add(m); shell.meshes.push(m);
      yield;
    }
  }

  // ================================================================ sales floor by kind
  _salesFloor(L, kind, A, wN, wO, wC, c) {
    const aw = A.x1 - A.x0, ad = A.z1 - A.z0, cxm = (A.x0 + A.x1) / 2, czm = (A.z0 + A.z1) / 2;
    const aisles = (fam, hh, n, famB = fam) => { n = Math.max(1, Math.min(n, Math.floor(ad / 2.3))); const step = ad / n; for (let i = 0; i < n; i++) gondola(L, 'x', A.x0 + 1.0, A.x1 - 1.0, A.z0 + step * (i + 0.5), hh, i % 2 ? famB : fam, hh > 1.7 ? 5 : 4); };
    const wallRun = (w, fam, hh = 2.0, levels = 5) => { if (w.a1 - w.a0 > 1) wallShelf(L, w.axis, w.a0, w.a1, w.at, w.n, hh, fam, levels); };
    const behind = (fam, hh = 2.1) => { // shelving on the wall behind the clerk
      // a back counter's shelf runs along the partition, where the STAFF door is: it stops either side of the doorway
      if (c.cType === 'back') { for (const [a, b] of aroundStaff(c, c.cx0 + 0.1, c.cx1 - 0.1)) wallShelf(L, 'x', a, b, c.S0, 1, hh, fam, 5, 0x5a5048, false); }
      else wallShelf(L, 'z', c.cz0 + 0.1, c.cz1 - 0.1, c.sideX, c.inward, hh, fam, 5, 0x5a5048, false);
    };
    const W = c.W;
    switch (kind) {
      case 'store': case 'bodega': {
        aisles('grocery', 1.55, Math.max(2, Math.floor(ad / 2.2)), 'snacks');
        fridges(L, wN.axis, wN.a0, wN.a1, wN.at, wN.n);
        wallRun(wO, kind === 'bodega' ? 'grocery' : 'snacks', 1.9, 5);
        behind('smokes', 1.8);
        // slushie machine, lottery stand and the magazine rack by the counter
        const sx = c.left ? c.cx1 + 0.9 : c.cx0 - 0.9, sz = c.cz0 - 0.5;
        if (sz > c.S0 + 0.9) { solid(sx - 0.35, 0, sz - 0.3, sx + 0.35, 1.05, sz + 0.3, 0xd8d8d8); qz('shopGlow', sx - 0.32, sx + 0.32, 1.05, 1.62, sz + 0.27, 1, UV.slushie); deco(sx - 0.35, 1.05, sz - 0.3, sx + 0.35, 1.65, sz + 0.25, 0xc8c8c8); }
        const lx = c.left ? c.cx1 + 0.55 : c.cx0 - 0.55, lz = c.cz1 + 0.9; if (lz < c.D - 1.8) { solid(lx - 0.3, 0, lz - 0.2, lx + 0.3, 1.25, lz + 0.2, 0x5a1a8a); wq('shopAtlas', 'z', lz - 0.2, lz + 0.2, 0.8, 1.25, lx + (c.left ? 0.3 : -0.3) * 1.01, c.inward, UV.lotto); }
        const mx = c.fdx + (c.fdx > W / 2 ? 1.6 : -1.6); if (mx > 0.6 && mx < W - 0.6) { solid(mx - 0.5, 0, c.D - 0.65, mx + 0.5, 1.2, c.D - 0.35, 0x3a3a40); for (let k = 0; k < 3; k++) qz('shopAtlas', mx - 0.48, mx + 0.48, 0.25 + k * 0.32, 0.53 + k * 0.32, c.D - 0.66, -1, UV[R.pick(STRIPS.mags)]); }
        if (kind === 'store') { const hx = (c.cx0 + c.cx1) / 2, hz = c.cz0 + 0.15; deco(hx - 0.25, 1.06, hz, hx + 0.25, 1.22, hz + 0.3, [0.8, 0.8, 0.85], 'shiny'); for (let k = 0; k < 5; k++) cyl('flat', hx - 0.2 + k * 0.1, hz + 0.15, 0.02, 0.02, 1.22, 1.25, 6, 0xc86a3a); }
        sign(wO.axis, (wO.a0 + wO.a1) / 2 - 0.9, (wO.a0 + wO.a1) / 2 + 0.9, 2.4, 2.85, wO.at, wO.n, 'sale');
        break;
      }
      case 'liquor': {
        aisles('liquor', 1.6, Math.max(2, Math.floor(ad / 2.1)), 'bottles');
        fridges(L, wN.axis, wN.a0, wN.a1, wN.at, wN.n);
        wallRun(wO, 'liquor', 2.2, 6); behind('liquor', 2.2);
        qz('shopGlow', c.fdx - 0.8, c.fdx + 0.8, 2.5, 2.9, c.S0 + 0.03, 1, UV.neon_beer);
        break;
      }
      case 'pharmacy': {
        aisles('meds', 1.5, Math.max(2, Math.floor(ad / 2.1)), 'salon');
        wallRun(wO, 'meds', 1.9, 6); wallRun(wC, 'salon', 1.6, 4);
        // the pharmacist's window: a raised glass screen over the back counter, with the Rx sign
        if (c.cType === 'back') { box('shopGlass', c.cx0, 1.06, c.cz0 + 0.25, c.cx1, 2.3, c.cz0 + 0.3, WHITE); deco(c.cx0, 2.3, c.cz0, c.cx1, 2.5, c.cz1, 0x1a8a4a); qz('shopGlow', (c.cx0 + c.cx1) / 2 - 0.8, (c.cx0 + c.cx1) / 2 + 0.8, 2.3, 2.5, c.cz1 + 0.02, 1, UV.sign_rx); }
        behind('meds', 2.1);
        if (wN.a1 - wN.a0 > 2) fridges(L, wN.axis, wN.a0, Math.min(wN.a1, wN.a0 + 2.4), wN.at, wN.n);
        break;
      }
      case 'hardware': {
        aisles('tools', 2.1, Math.max(2, Math.floor(ad / 2.4)), 'paint');
        wallRun(wO, 'tools', 2.4, 6); wallRun(wN, 'cardboard', 2.3, 4); behind('tools', 2.0);
        // ladders and a lumber rack in a corner
        const lx = wO.at + wO.n * 0.5; for (let k = 0; k < 3; k++) { const z = wO.a1 - 0.4 - k * 0.25; deco(lx - 0.04, 0, z, lx + 0.04, 2.4, z + 0.05, 0xd8b028); }
        break;
      }
      case 'electronics': {
        // walls of screens, display tables with devices
        const screenWall = (w) => { if (w.a1 - w.a0 < 1.2) return; wbox(w.axis, w.a0, w.a1, 0.9, 2.7, w.at, w.n, 0.06, 0x0c0c0e, 'flat', { collide: false }); for (let a = w.a0 + 0.1; a < w.a1 - 0.6; a += 1.0) for (const y of [1.0, 1.9]) wq('shopGlow', w.axis, a, a + 0.9, y, y + 0.75, w.at + w.n * 0.07, w.n, UV[R.pick(['tv_sport', 'tv_news', 'tv_nature', 'tv_toon', 'screens'])], [0.95, 0.95, 0.95]); wallShelf(L, w.axis, w.a0, w.a1, w.at, w.n, 0.85, 'tech', 2, 0x3a3e44); };
        screenWall(wO); screenWall(wN);
        const nt = Math.max(1, Math.floor(aw / 2.6));
        for (let i = 0; i < nt; i++) { const tx = A.x0 + aw * (i + 0.5) / nt; for (const tz of ad > 3.6 ? [czm - ad * 0.22, czm + ad * 0.22] : [czm]) { solid(tx - 0.7, 0, tz - 0.4, tx + 0.7, 0.9, tz + 0.4, 0xe8e8ec); for (let k = 0; k < 4; k++) { const dx = tx - 0.5 + k * 0.33; deco(dx - 0.09, 0.9, tz - 0.12, dx + 0.09, 0.92, tz + 0.12, 0x101014); qy('shopGlow', dx - 0.08, dx + 0.08, tz - 0.11, tz + 0.11, 0.925, UV[R.pick(['tv_news', 'tv_toon', 'screens'])]); } L.browse.push({ x: OX + tx, z: OZ + tz + 0.9, yaw: Math.PI }); } }
        behind('tech', 2.0);
        break;
      }
      case 'gunshop': {
        // pegboard of long guns behind the counter (a pooled panel that empties when looted), ammo shelves, targets, the range door
        const gx = c.cType === 'back' ? (c.cx0 + c.cx1) / 2 : c.sideX;
        if (c.cType === 'back') for (const [a, b] of aroundStaff(c, c.cx0 + 0.1, c.cx1 - 0.1)) { wbox('x', a, b, 1.15, 2.85, c.S0, 1, 0.02, 0x6a5a48, 'flat', { collide: false }); L.racks.push({ axis: 'x', a0: a + 0.1, a1: b - 0.1, y0: 1.25, y1: 2.75, at: c.S0 + 0.05, n: 1, x: OX + gx, z: OZ + c.S0 + 0.6, c: { x: OX + (c.cx0 + c.cx1) / 2, z: OZ + c.S0 + 0.05, yaw: 0 } }); }
        else { wbox('z', c.cz0, c.cz1, 1.15, 2.85, c.sideX, c.inward, 0.02, 0x6a5a48, 'flat', { collide: false }); L.racks.push({ axis: 'z', a0: c.cz0 + 0.1, a1: c.cz1 - 0.1, y0: 1.25, y1: 2.75, at: c.sideX + c.inward * 0.05, n: c.inward, x: OX + c.sideX + c.inward * 0.6, z: OZ + (c.cz0 + c.cz1) / 2, c: { x: OX + c.sideX + c.inward * 0.05, z: OZ + (c.cz0 + c.cz1) / 2, yaw: c.inward > 0 ? Math.PI / 2 : -Math.PI / 2 } }); }
        aisles('ammo', 1.4, Math.max(1, Math.floor(ad / 2.6)), 'tools');
        wallRun(wO, 'ammo', 1.8, 5);
        if (wN.a1 - wN.a0 > 2.2) { const a = (wN.a0 + wN.a1) / 2; deco(a - 0.5, 0, wN.at, a + 0.5, 2.2, wN.at + 0.06, 0x3a4030); sign('x', a - 0.6, a + 0.6, 2.25, 2.55, wN.at + 0.07, 1, 'range'); deco(a + 0.32, 1.0, wN.at + 0.06, a + 0.42, 1.08, wN.at + 0.12, [0.85, 0.85, 0.9], 'shiny'); picture('x', wN.a0 + 0.2, wN.a0 + 0.9, 1.3, 2.3, wN.at, 1, UV.poster); }
        for (let a = wO.a0 + 0.5; a < wO.a1 - 0.5; a += 2.5) picture(wO.axis, a, a + 0.6, 2.05, 2.75, wO.at + wO.n * 0.45, wO.n, UV.cork);
        break;
      }
      case 'jeweller': {
        // display cases in a U, each a pooled glass top over a lit tray; mirrors and armchairs
        const cases = [];
        const n = Math.max(2, Math.min(4, Math.floor(aw / 2.2)));
        for (let i = 0; i < n; i++) { const x = A.x0 + aw * (i + 0.5) / n; cases.push([x - 0.75, czm - 0.35, x + 0.75, czm + 0.35]); }
        if (wO.a1 - wO.a0 > 2.4) cases.push(wO.axis === 'z' ? [wO.at + wO.n * 0.15, wO.a0 + 0.6, wO.at + wO.n * 0.85, wO.a0 + 2.2] : null);
        for (const cs of cases) { if (!cs) continue; const [x0, z0, x1, z1] = cs, ax0 = Math.min(x0, x1), ax1 = Math.max(x0, x1); solid(ax0, 0, z0, ax1, 0.5, z1, 0x2a2a3a, 'wood'); addCol(ax0, z0, ax1, z1, 0.5, 1.05); qy('shopGlow', ax0 + 0.05, ax1 - 0.05, z0 + 0.05, z1 - 0.05, 0.52, UV.tray, [0.25, 0.25, 0.3]); deco(ax0 - 0.02, 0.5, z0 - 0.02, ax1 + 0.02, 0.53, z1 + 0.02, 0xb8a060, 'shiny'); L.cases.push({ x0: OX + ax0, z0: OZ + z0, x1: OX + ax1, z1: OZ + z1, x: OX + (ax0 + ax1) / 2, z: OZ + (z0 + z1) / 2 }); L.browse.push({ x: OX + (ax0 + ax1) / 2, z: OZ + z1 + 0.6, yaw: Math.PI }); }
        if (wN.a1 - wN.a0 > 1.4) { picture('x', wN.a0 + 0.3, wN.a0 + 0.9, 0.9, 2.4, wN.at, 1, UV.mirror); wbox('x', wN.a0 + 1.2, wN.a1 - 0.2, 1.0, 1.9, wN.at, 1, 0.35, 0x2a2a3a, 'wood'); qz('shopGlow', wN.a0 + 1.25, wN.a1 - 0.25, 1.05, 1.85, wN.at + 0.36, 1, UV.tray, [0.9, 0.9, 0.95]); box('shopGlass', wN.a0 + 1.2, 1.0, wN.at + 0.36, wN.a1 - 0.2, 1.9, wN.at + 0.38, WHITE); }
        chair(cxm - 0.8, A.z1 + 0.6, Math.PI, 0x5a1a2a); chair(cxm + 0.8, A.z1 + 0.6, Math.PI, 0x5a1a2a);
        for (let a = wO.a0 + 2.6; a < wO.a1 - 0.6; a += 2.4) picture(wO.axis, a, a + 0.8, 1.4, 2.4, wO.at, wO.n, UV.photo);
        break;
      }
      case 'pawn': {
        // the cage over the counter, guitars, a stack of TVs, display cases, a wall of odds and ends
        const bars = (a0, a1, at, axis) => { for (let a = a0; a <= a1; a += 0.16) { if (axis === 'x') deco(a - 0.012, 1.06, at - 0.012, a + 0.012, 2.6, at + 0.012, [0.5, 0.52, 0.56], 'shiny'); else deco(at - 0.012, 1.06, a - 0.012, at + 0.012, 2.6, a + 0.012, [0.5, 0.52, 0.56], 'shiny'); } };
        if (c.cType === 'back') { bars(c.cx0, c.cx1, c.cz1 - 0.05, 'x'); deco(c.cx0, 2.6, c.cz0, c.cx1, 2.65, c.cz1, 0x4a4e54); } else { bars(c.cz0, c.cz1, c.cx1 - c.inward * 0.05, 'z'); }
        if (wO.a1 - wO.a0 > 2.6) picture(wO.axis, wO.a0 + 0.2, wO.a0 + 2.4, 1.0, 2.6, wO.at, wO.n, UV.guitars);
        if (wO.a1 - wO.a0 > 4.6) { const a = wO.a0 + 3.2; for (let r2 = 0; r2 < 3; r2++) for (let k = 0; k < 2; k++) { const y = 0.05 + r2 * 0.5; wbox(wO.axis, a + k * 0.7, a + k * 0.7 + 0.65, y, y + 0.46, wO.at, wO.n, 0.45, 0x1c1c20); wq('shopGlow', wO.axis, a + k * 0.7 + 0.05, a + k * 0.7 + 0.6, y + 0.05, y + 0.42, wO.at + wO.n * 0.46, wO.n, UV[R.pick(['tv_sport', 'tv_news', 'tv_toon', 'static'])]); } }
        const n = Math.max(1, Math.floor(aw / 2.6));
        for (let i = 0; i < n; i++) { const x = A.x0 + aw * (i + 0.5) / n; counter(x - 0.7, czm - 0.3, x + 0.7, czm + 0.3, 0x3a3028, 0, true, UV.tray); L.cases.push({ x0: OX + x - 0.7, z0: OZ + czm - 0.3, x1: OX + x + 0.7, z1: OZ + czm + 0.3, x: OX + x, z: OZ + czm, glassTop: 1.0 }); L.browse.push({ x: OX + x, z: OZ + czm + 0.9, yaw: Math.PI }); }
        wallRun(wN, 'pawn', 2.2, 5); wallRun(wC, 'books', 1.8, 5); behind('pawn', 2.0);
        sign(wO.axis, wO.a1 - 1.8, wO.a1 - 0.2, 2.6, 3.0, wO.at, wO.n, 'gold');
        break;
      }
      case 'tattoo': {
        // two reclined chairs with lamps, flash sheets on every wall, a waiting couch, ink shelf
        const n = Math.min(2, Math.max(1, Math.floor(aw / 2.8)));
        for (let i = 0; i < n; i++) { const x = A.x0 + aw * (i + 0.5) / n, z = czm; solid(x - 0.35, 0, z - 0.9, x + 0.35, 0.55, z + 0.9, 0x1c1c20); B.slope('flat', OX + x - 0.35, 0.55, OZ + z - 0.9, OX + x + 0.35, 0.55, OZ + z - 0.9, OX + x + 0.35, 1.05, OZ + z - 1.25, OX + x - 0.35, 1.05, OZ + z - 1.25, C(0x101014)); cyl('shiny', x + 0.6, z - 0.5, 0.02, 0.02, 0, 1.7, 6, [0.7, 0.7, 0.75]); box('neon', x + 0.42, 1.62, z - 0.62, x + 0.62, 1.68, z - 0.42, [1.6, 1.5, 1.3]); stool(x - 0.7, z, 0x2a2a2e, 0.6); L.seats.push({ x: OX + x, z: OZ + z + 0.1, yaw: Math.PI, y: 0.55, anim: 'sit', who: 'client' }, { x: OX + x - 0.7, z: OZ + z, yaw: Math.PI / 2, y: 0.25, anim: 'sit', who: 'artist' }); }
        for (const w of [wO, wN, wC]) for (let a = w.a0 + 0.2; a < w.a1 - 1.3; a += 1.6) picture(w.axis, a, a + 1.3, 1.3, 1.92, w.at, w.n, UV.flash);
        if (wO.a1 - wO.a0 > 2.2) { wbox(wO.axis, wO.a1 - 2.0, wO.a1 - 0.2, 0, 0.45, wO.at, wO.n, 0.7, 0x5a1a2a); wbox(wO.axis, wO.a1 - 2.0, wO.a1 - 0.2, 0.45, 0.9, wO.at, wO.n, 0.18, 0x5a1a2a, 'flat', { collide: false }); L.seats.push({ x: OX + wO.at + wO.n * 0.45, z: OZ + wO.a1 - 1.1, yaw: wO.n > 0 ? Math.PI / 2 : -Math.PI / 2, y: 0.1, anim: 'sit', who: 'wait' }); }
        behind('salon', 1.8); qz('shopGlow', c.fdx - 0.9, c.fdx + 0.9, 2.4, 2.85, c.S0 + 0.03, 1, UV.neon_tattoo);
        break;
      }
      case 'laundromat': {
        // washers along one wall, stacked dryers along the other, a folding table and plastic chairs, a change machine
        const row = (w, stack) => { if (w.a1 - w.a0 < 1) return; const n = Math.floor((w.a1 - w.a0) / 0.78); for (let k = 0; k < n; k++) { const a = w.a0 + k * 0.78; for (let s = 0; s < (stack ? 2 : 1); s++) { const y = s * 0.95; wbox(w.axis, a + 0.02, a + 0.76, y, y + 0.92, w.at, w.n, 0.72, 0xe8ecee, 'flat', { collide: false }); wq('shopAtlas', w.axis, a + 0.05, a + 0.73, y + 0.04, y + 0.88, w.at + w.n * 0.725, w.n, UV.washer); } } if (w.axis === 'x') addCol(w.a0, Math.min(w.at, w.at + w.n * 0.72), w.a1, Math.max(w.at, w.at + w.n * 0.72), 0, stack ? 1.9 : 0.95); else addCol(Math.min(w.at, w.at + w.n * 0.72), w.a0, Math.max(w.at, w.at + w.n * 0.72), w.a1, 0, stack ? 1.9 : 0.95); };
        row(wO, false); row(wN, true); if (wC.a1 - wC.a0 > 1) row(wC, true);
        solid(cxm - 1.2, 0, czm - 0.4, cxm + 1.2, 0.88, czm + 0.4, 0xd8d8d0); for (let k = 0; k < 3; k++) deco(cxm - 0.9 + k * 0.7, 0.88, czm - 0.2, cxm - 0.5 + k * 0.7, 0.98 + k * 0.03, czm + 0.2, R.pick([0xd83a32, 0x2a6ab8, 0xf0f0f0]));
        for (let k = 0; k < 4; k++) { chair(A.x0 + 0.6 + k * 0.6, A.z1 + 0.5, Math.PI, R.pick([0xf0c828, 0x2a8aa8, 0xd8d8d8])); }
        L.seats.push({ x: OX + A.x0 + 0.6, z: OZ + A.z1 + 0.45, yaw: Math.PI, y: 0.05, anim: 'sit', who: 'wait' });
        L.browse.push({ x: OX + cxm, z: OZ + czm + 0.9, yaw: Math.PI }, { x: OX + cxm - 0.6, z: OZ + czm - 0.9, yaw: 0 });
        break;
      }
      case 'clothes': {
        // rails of garments, mannequins, fitting rooms with curtains, mirrors, folded tables
        const n = Math.max(2, Math.floor(ad / 1.9));
        for (let i = 0; i < n; i++) { const z = A.z0 + ad * (i + 0.5) / n; for (const [a, b] of [[A.x0 + 0.3, cxm - 0.4], [cxm + 0.4, A.x1 - 0.3]]) { if (b - a < 1) continue; deco(a, 1.45, z - 0.02, b, 1.5, z + 0.02, [0.75, 0.76, 0.8], 'shiny'); for (const e of [a, b]) deco(e - 0.02, 0, z - 0.02, e + 0.02, 1.5, z + 0.02, [0.75, 0.76, 0.8], 'shiny'); for (const s of [1, -1]) qz('shopAtlas', a + 0.05, b - 0.05, 0.55, 1.45, z + s * 0.13, s, UV.garments); deco(a + 0.05, 0.55, z - 0.12, b - 0.05, 1.42, z + 0.12, R.pick([0x3a3040, 0x2a3a4a, 0x4a2a2a]), 'flat', { noTop: true }); addCol(a, z - 0.25, b, z + 0.25, 0, 1.5); L.browse.push({ x: OX + (a + b) / 2, z: OZ + z + 0.7, yaw: Math.PI }); } }
        if (wO.a1 - wO.a0 > 3) { const a = wO.a1 - 3.0; for (let k = 0; k < 2; k++) { const u0 = a + k * 1.4, u1 = u0 + 1.3; wbox(wO.axis, u0, u0 + 0.06, 0, 2.3, wO.at, wO.n, 1.2, 0xe8e4dc); wq('shopAtlas', wO.axis, u0 + 0.06, u1, 0.1, 2.2, wO.at + wO.n * 1.19, wO.n, UV.curtain); } wbox(wO.axis, a + 2.74, a + 2.8, 0, 2.3, wO.at, wO.n, 1.2, 0xe8e4dc); sign(wO.axis, a + 0.4, a + 2.4, 2.35, 2.7, wO.at + wO.n * 1.2, wO.n, 'fitting'); }
        for (let a = wO.a0 + 0.3; a < wO.a1 - 3.6; a += 1.8) picture(wO.axis, a, a + 0.6, 0.7, 2.3, wO.at, wO.n, UV.mirror);
        wallRun(wN, 'folded', 2.0, 5);
        for (const [mx, mz] of [[c.fdx - 1.8, c.D - 1.2], [c.fdx + 1.8, c.D - 1.2]]) { if (mx < 0.6 || mx > W - 0.6) continue; cyl('flat', mx, mz, 0.18, 0.18, 0, 0.05, 10, 0x2a2a2e); cyl('flat', mx, mz, 0.03, 0.03, 0.05, 0.9, 6, 0x2a2a2e); B.rbox('flat', OX + mx, OZ + mz, 0.2, 0.12, 0.9, 1.55, 0, C(R.pick([0xd83a32, 0x1c1c22, 0xf0f0f0, 0x2a4a7a]))); cyl('flat', mx, mz, 0.1, 0.1, 1.58, 1.8, 10, 0xe8e4dc); addCol(mx - 0.25, mz - 0.25, mx + 0.25, mz + 0.25, 0, 1.8); }
        break;
      }
      case 'bar': {
        // the counter is the bar: stools in front, bottles behind, booths and a pool table, neon beer signs, a dartboard
        const bx0 = c.cx0, bx1 = c.cx1, bz = c.cz1 + 0.5;
        if (c.cType === 'back') { for (let x = bx0 + 0.5; x < bx1 - 0.2; x += 0.8) { stool(x, bz, 0x3a2418); L.seats.push({ x: OX + x, z: OZ + bz + 0.05, yaw: Math.PI, y: 0.25, anim: 'sit', who: 'bar' }); } for (const [a, b] of aroundStaff(c, bx0 + 0.1, bx1 - 0.1)) { wbox('x', a, b, 1.2, 2.6, c.S0, 1, 0.3, 0x2a1810, 'flat', { collide: false }); wq('shopGlow', 'x', a + 0.05, b - 0.05, 1.25, 2.55, c.S0 + 0.31, 1, UV.backbar, [0.8, 0.7, 0.55]); } }
        const booth = (x, z, n) => { deco(x - 0.7, 0, z - 0.6, x + 0.7, 0.45, z - 0.15, 0x5a1a2a); deco(x - 0.7, 0.45, z - 0.6, x + 0.7, 1.05, z - 0.45, 0x5a1a2a); deco(x - 0.7, 0, z + 0.15, x + 0.7, 0.45, z + 0.6, 0x5a1a2a); deco(x - 0.7, 0.45, z + 0.45, x + 0.7, 1.05, z + 0.6, 0x5a1a2a); solid(x - 0.55, 0.72, z - 0.15, x + 0.55, 0.77, z + 0.15, 0x3a2418, 'wood'); addCol(x - 0.7, z - 0.6, x + 0.7, z + 0.6, 0, 0.95); if (n) L.seats.push({ x: OX + x, z: OZ + z - 0.38, yaw: 0, y: 0.05, anim: 'sit', who: 'booth' }, { x: OX + x, z: OZ + z + 0.38, yaw: Math.PI, y: 0.05, anim: 'sit', who: 'booth' }); };
        if (wO.axis === 'z') for (let z = wO.a0 + 1.0; z < wO.a1 - 0.6; z += 1.7) booth(wO.at + wO.n * 0.8, z, true);
        if (aw > 3.4 && ad > 2.2) { const px2 = cxm - (wO.n || 1) * 0.3; solid(px2 - 1.1, 0, czm - 0.6, px2 + 1.1, 0.82, czm + 0.6, 0x3a2418, 'wood'); qy('flat', px2 - 0.98, px2 + 0.98, czm - 0.5, czm + 0.5, 0.83, [0, 0, 1, 1], C(0x1a6a3a, 1)); box('neon', px2 - 0.3, 1.8, czm - 0.12, px2 + 0.3, 1.85, czm + 0.12, [2, 1.8, 1.2]); L.browse.push({ x: OX + px2 + 1.5, z: OZ + czm, yaw: -Math.PI / 2 }); }
        qz('shopGlow', c.fdx - 0.9, c.fdx + 0.9, 2.5, 2.95, c.S0 + 0.03, 1, UV.neon_beer); if (wC.a1 - wC.a0 > 1) { const a = (wC.a0 + wC.a1) / 2; wq('shopAtlas', wC.axis, a - 0.25, a + 0.25, 1.5, 2.0, wC.at + wC.n * 0.03, wC.n, UV.dial); }
        break;
      }
      case 'barber': {
        // chairs facing a mirror wall, sinks, a waiting bench, a striped pole by the door
        const w = wO, n = Math.max(1, Math.min(3, Math.floor((w.a1 - w.a0) / 1.6)));
        for (let k = 0; k < n; k++) { const a = w.a0 + 0.8 + k * 1.6; picture(w.axis, a - 0.5, a + 0.5, 1.0, 2.2, w.at, w.n, UV.mirror); wbox(w.axis, a - 0.55, a + 0.55, 0.85, 0.92, w.at, w.n, 0.35, 0xe8e8e8, 'flat', { collide: false }); const sx = w.at + w.n * 1.05; const X = w.axis === 'z' ? sx : a, Z = w.axis === 'z' ? a : sx; cyl('shiny', X, Z, 0.25, 0.25, 0, 0.08, 10, [0.7, 0.7, 0.75]); cyl('shiny', X, Z, 0.06, 0.06, 0.08, 0.42, 6, [0.7, 0.7, 0.75]); deco(X - 0.28, 0.42, Z - 0.28, X + 0.28, 0.58, Z + 0.28, 0x8a1c1c); addCol(X - 0.3, Z - 0.3, X + 0.3, Z + 0.3, 0, 1.0); const yaw = w.axis === 'z' ? (w.n > 0 ? Math.PI / 2 : -Math.PI / 2) : (w.n > 0 ? 0 : Math.PI); L.seats.push({ x: OX + X, z: OZ + Z, yaw: yaw + Math.PI, y: 0.25, anim: 'sit', who: 'client' }); L.seats.push({ x: OX + X + Math.sin(yaw) * 0.7, z: OZ + Z + Math.cos(yaw) * 0.7, yaw: yaw + Math.PI, y: 0, anim: 'idle', who: 'barber' }); }
        if (wN.a1 - wN.a0 > 2) { wbox(wN.axis, wN.a0 + 0.2, wN.a0 + 2.2, 0, 0.45, wN.at, wN.n, 0.5, 0x3a2a1a, 'wood'); L.seats.push({ x: OX + wN.a0 + 1.0, z: OZ + wN.at + 0.35, yaw: 0, y: 0.05, anim: 'sit', who: 'wait' }); wallShelf(L, wN.axis, wN.a0 + 2.6, wN.a1, wN.at, wN.n, 1.6, 'salon', 4, 0x5a3a2a, false); }
        for (const pz of [c.D - 0.4]) { const pxx = c.fdx + (c.fdx > W / 2 ? -1.4 : 1.4); cyl('shopGlow', pxx, pz - 0.15, 0.09, 0.09, 1.2, 2.2, 10, [0.9, 0.9, 0.9]); }
        behind('salon', 1.6);
        break;
      }
      case 'diner': case 'cafe': {
        // booths along the far wall, stools at the counter, a kitchen pass through the partition, pie case, menu boards
        const bz = c.cz1 + 0.5;
        if (c.cType === 'back') { for (let x = c.cx0 + 0.5; x < c.cx1 - 0.2; x += 0.8) { stool(x, bz, kind === 'cafe' ? 0x2a4a3a : 0xc8322e); L.seats.push({ x: OX + x, z: OZ + bz + 0.05, yaw: Math.PI, y: 0.25, anim: 'sit', who: 'bar' }); } }
        for (let a = c.cx0 + 0.2; a < c.cx1 - 1.0; a += 1.3) picture('x', a, a + 1.1, 2.1, 2.7, c.S0, 1, UV.menu, true);
        const kp = c.left ? c.cx1 + 1.5 : c.cx0 - 1.5; if (kp > 1 && kp < W - 1) { glow(kp - 0.9, 1.25, c.S0 - 0.02, kp + 0.9, 1.3, c.S0 + 0.02, [2.4, 1.5, 0.7]); deco(kp - 1.0, 1.0, c.S0, kp + 1.0, 1.06, c.S0 + 0.35, [0.8, 0.8, 0.85], 'shiny'); }
        deco(c.cx0 + 0.2, 1.06, c.cz0 + 0.1, c.cx0 + 1.2, 1.5, c.cz0 + 0.6, 0xcfe0e8, 'shiny'); qz('shopGlow', c.cx0 + 0.22, c.cx0 + 1.18, 1.08, 1.48, c.cz0 + 0.605, 1, UV.pastry, [0.9, 0.85, 0.75]);
        const booth = (x, z) => { const d2 = 0.55; deco(x - d2, 0, z - 0.7, x + d2, 0.45, z - 0.25, 0xb8322e); deco(x - d2, 0.45, z - 0.7, x + d2, 1.1, z - 0.55, 0xb8322e); deco(x - d2, 0, z + 0.25, x + d2, 0.45, z + 0.7, 0xb8322e); deco(x - d2, 0.45, z + 0.55, x + d2, 1.1, z + 0.7, 0xb8322e); solid(x - 0.45, 0.72, z - 0.22, x + 0.45, 0.77, z + 0.22, 0xe8e0d0); addCol(x - d2, z - 0.7, x + d2, z + 0.7, 0, 0.95); L.seats.push({ x: OX + x, z: OZ + z - 0.45, yaw: 0, y: 0.05, anim: 'sit', who: 'booth' }, { x: OX + x, z: OZ + z + 0.45, yaw: Math.PI, y: 0.05, anim: 'sit', who: 'booth' }); };
        if (wO.axis === 'z') for (let z = wO.a0 + 1.0; z < wO.a1 - 0.6; z += 1.75) booth(wO.at + wO.n * 0.65, z);
        if (kind === 'diner' && aw > 3) for (let z = A.z0 + 0.8; z < A.z1; z += 1.8) for (let x = A.x0 + 1.4; x < A.x1 - 1.6; x += 2.4) { solid(x - 0.45, 0.7, z - 0.45, x + 0.45, 0.75, z + 0.45, 0xe8e0d0, 'flat', { collide: false }); cyl('flat', x, z, 0.05, 0.05, 0, 0.7, 6, 0x2a2a2e); addCol(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 0, 0.75); chair(x, z - 0.75, 0, 0xb8322e); chair(x, z + 0.75, Math.PI, 0xb8322e); }
        if (kind === 'cafe') { for (let z = A.z0 + 0.7; z < A.z1; z += 1.6) for (let x = A.x0 + 0.9; x < A.x1 - 0.9; x += 1.9) { cyl('flat', x, z, 0.35, 0.35, 0.72, 0.75, 12, 0x3a2a1c); cyl('flat', x, z, 0.04, 0.04, 0, 0.72, 6, 0x1c1c1c); addCol(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 0, 0.75); chair(x - 0.6, z, Math.PI / 2, 0x2a4a3a); chair(x + 0.6, z, -Math.PI / 2, 0x2a4a3a); L.seats.push({ x: OX + x - 0.6, z: OZ + z, yaw: Math.PI / 2, y: 0.05, anim: 'sit', who: 'table' }); } qz('shopGlow', c.fdx - 0.9, c.fdx + 0.9, 2.45, 2.9, c.S0 + 0.03, 1, UV.neon_coffee); const ex = (c.cx0 + c.cx1) / 2 - 0.9; deco(ex - 0.3, 1.06, c.cz0 + 0.1, ex + 0.3, 1.5, c.cz0 + 0.5, [0.85, 0.85, 0.9], 'shiny'); }
        wq('shopAtlas', wC.axis, wC.a0 + 0.4, wC.a0 + 1.0, 1.9, 2.5, wC.at + wC.n * 0.03, wC.n, UV.clock);
        break;
      }
      default: if (!VF.floor(kind, L, A, wN, wO, wC, c, { aisles, wallRun, behind })) aisles('grocery', 1.5, 2);
    }
  }

  // ================================================================ the ways through a fitted room
  // A room built in place is fitted to its bay, often a third of the width the layouts were drawn for, and the furniture can
  // close the way from the door to the counter or round it to the staff door. If it does, the fewest pieces in the way of
  // the shortest way the walls and the counter leave are taken out (their colliders, geometry and seats).
  // o: the area (x0, z0, x1, z1 in the room's frame), where you come in (start) and where you must be able to get to (goals)
  _lanes(L, n0, o) {
    const { start, goals } = o, C = 0.2, gx0 = o.x0, gz0 = o.z0, nx = Math.ceil((o.x1 - o.x0) / C), nz = Math.ceil((o.z1 - o.z0) / C), r = 0.36;
    const raster = (from, to) => { const g = new Uint8Array(nx * nz); for (let k = from; k < to; k++) { const q = SRC[k]; if (q.dead || q.y1 < 0.4 || q.y0 > 1.7) continue; const i0 = Math.max(0, Math.floor((q.x0 - r - gx0) / C)), i1 = Math.min(nx - 1, Math.floor((q.x1 + r - gx0) / C)), j0 = Math.max(0, Math.floor((q.z0 - r - gz0) / C)), j1 = Math.min(nz - 1, Math.floor((q.z1 + r - gz0) / C)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) g[j * nx + i] = 1; } return g; };
    const cell = (p) => [clamp(Math.floor((p.x - gx0) / C), 0, nx - 1), clamp(Math.floor((p.z - gz0) / C), 0, nz - 1)];
    const path = (g, a, b) => { const s = cell(a), t = cell(b), prev = new Int32Array(nx * nz).fill(-2), q = [s[1] * nx + s[0]]; prev[q[0]] = -1; g[q[0]] = 0; g[t[1] * nx + t[0]] = 0;
      for (let h = 0; h < q.length; h++) { const k = q[h], i = k % nx, j = (k - i) / nx; if (i === t[0] && j === t[1]) { const out = []; for (let m = k; m !== -1; m = prev[m]) out.push(m); return out; } for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue; const kk = jj * nx + ii; if (g[kk] || prev[kk] !== -2) continue; prev[kk] = k; q.push(kk); } } return null; };
    // the cheapest way when furniture can be moved at a price: through the fewest blocked cells, never through a wall
    const cheapest = (gs, gf, a, b) => { const s = cell(a), t = cell(b), N = nx * nz, dist = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N), heap = [];
      const push = (k, d) => { heap.push([d, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, rr = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (rr < heap.length && heap[rr][0] < heap[m][0]) m = rr; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
      const k0 = s[1] * nx + s[0], kt = t[1] * nx + t[0]; dist[k0] = 0; push(k0, 0);
      while (heap.length) { const [d, k] = pop(); if (done[k]) continue; done[k] = 1; if (k === kt) { const out = []; for (let m = k; m !== -1; m = prev[m]) out.push(m); return out; } const i = k % nx, j = (k - i) / nx;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue; const kk = jj * nx + ii; if (gs[kk] && kk !== kt) continue; const nd = d + (gf[kk] && kk !== kt ? 30 : 1); if (nd < dist[kk]) { dist[kk] = nd; prev[kk] = k; push(kk, nd); } } }
      return null; };
    const gone = [];
    for (const goal of goals) {
      const full = raster(0, SRC.length);
      if (path(full, start, goal)) continue; // already walkable
      const way = cheapest(raster(0, n0), raster(0, SRC.length), start, goal); if (!way) continue; // the walls and the counter close it: nothing to do here
      const on = new Uint8Array(nx * nz); for (const k of way) on[k] = 1;
      for (let k = n0; k < SRC.length; k++) { const q = SRC[k]; if (q.dead || q.y1 < 0.4 || q.y0 > 1.7) continue; const i0 = Math.max(0, Math.floor((q.x0 - r - gx0) / C)), i1 = Math.min(nx - 1, Math.floor((q.x1 + r - gx0) / C)), j0 = Math.max(0, Math.floor((q.z0 - r - gz0) / C)), j1 = Math.min(nz - 1, Math.floor((q.z1 + r - gz0) / C)); let hit = false; for (let j = j0; j <= j1 && !hit; j++) for (let i = i0; i <= i1; i++) if (on[j * nx + i]) { hit = true; break; } if (hit) { q.dead = true; gone.push(q); } }
    }
    if (!gone.length) return;
    G.col.purge(gone.map((q) => q.b)); for (const q of gone) { const i = COLS.indexOf(q.b); if (i >= 0) COLS.splice(i, 1); }
    const inside = (x, y, z) => gone.some((q) => x > q.x0 - 0.06 && x < q.x1 + 0.06 && z > q.z0 - 0.06 && z < q.z1 + 0.06 && y > q.y0 - 0.06 && y < q.y1 + 0.5);
    for (const k of B.buckets.values()) { const P = k.p, I = k.i, out = []; for (let t = 0; t < I.length; t += 3) { let all = true; for (let e = 0; e < 3 && all; e++) { const v = I[t + e]; if (!inside(P[v * 3] - OX, P[v * 3 + 1], P[v * 3 + 2] - OZ)) all = false; } if (!all) out.push(I[t], I[t + 1], I[t + 2]); } k.i = out; }
    const near = (p) => gone.some((q) => p.x - OX > q.x0 - 0.8 && p.x - OX < q.x1 + 0.8 && p.z - OZ > q.z0 - 0.8 && p.z - OZ < q.z1 + 0.8);
    for (const a of [L.seats, L.browse, L.v && L.v.seats]) if (a) for (let i = a.length - 1; i >= 0; i--) if (near(a[i])) a.splice(i, 1);
    if (L.cases) for (let i = L.cases.length - 1; i >= 0; i--) { const c = L.cases[i]; if (gone.some((q) => c.x - OX > q.x0 - 0.05 && c.x - OX < q.x1 + 0.05 && c.z - OZ > q.z0 - 0.05 && c.z - OZ < q.z1 + 0.05)) L.cases.splice(i, 1); } // a display case taken out goes from the hold-up too
    L.cleared = (L.cleared || 0) + gone.length;
  }
  // ================================================================ stock room and office
  _backRoom(L, o) {
    const { stock, office, BD, H, left, backNorth, bdx, bdz, sdx, px, PT, odz, W } = o;
    const s0 = stock.x0, s1 = stock.x1, f0 = office.x0, f1 = office.x1;
    // back door, its keypad, exit sign and the crash bar
    if (backNorth) { L.spots.back = { x: OX + bdx, z: OZ + 1.0, yaw: 0 }; L.spots.backExit = { x: OX + bdx, z: OZ + 0.5 }; L.doors = { back: { axis: 'x', a0: bdx - 0.55, a1: bdx + 0.55, at: 0, n: 1 } }; sign('x', bdx - 0.4, bdx + 0.4, 2.3, 2.5, 0, 1, 'exit'); const kx = bdx + (bdx - s0 > s1 - bdx ? -1.0 : 1.0); L.spots.keypad = { x: OX + kx, y: 1.45, z: OZ + 0.04, yaw: 0, stand: { x: OX + kx, z: OZ + 0.75 } }; }
    else { const sx = left ? 0 : W, n = left ? 1 : -1; L.spots.back = { x: OX + sx + n * 1.0, z: OZ + bdz, yaw: left ? Math.PI / 2 : -Math.PI / 2 }; L.spots.backExit = { x: OX + sx + n * 0.5, z: OZ + bdz }; L.doors = { back: { axis: 'z', a0: bdz - 0.55, a1: bdz + 0.55, at: sx, n } }; sign('z', bdz - 0.4, bdz + 0.4, 2.3, 2.5, sx, n, 'exit'); L.spots.keypad = { x: OX + sx + n * 0.04, y: 1.45, z: OZ + bdz + 1.0, yaw: left ? Math.PI / 2 : -Math.PI / 2, stand: { x: OX + sx + n * 0.75, z: OZ + bdz + 1.0 } }; }
    L.doors.staff = { axis: 'x', a0: sdx - 0.5, a1: sdx + 0.5, at: BD + PT, n: -1, sign: 'staff' }; L.doors.office = { axis: 'z', a0: odz - 0.5, a1: odz + 0.5, at: left ? px : px + PT, n: left ? 1 : -1, sign: 'office' };
    sign('x', sdx - 0.45, sdx + 0.45, 2.3, 2.5, BD + PT, 1, 'staff', false);
    // stock room: shelving, boxes, mop bucket, breaker box, water heater, lockers
    const sm = (s0 + s1) / 2, nBack = SRC ? SRC.length : 0;
    const kLeft = bdx - s0 > s1 - bdx, outerX = left ? 0 : W, outN = left ? 1 : -1;
    // the way through the stock room, from the staff door to the back door, stays clear of crates and the water heater (a
    // narrow room fitted to a real bay has little floor to spare)
    const mid = backNorth ? BD / 2 : bdz, tx = backNorth ? bdx : outerX, lane = [[sdx, sdx, mid, BD], [Math.min(sdx, tx), Math.max(sdx, tx), mid, mid], backNorth ? [bdx, bdx, 0, mid] : [Math.min(sdx, tx), Math.max(sdx, tx), bdz, bdz]];
    const inLane = (x0, z0, x1, z1) => lane.some(([a0, a1, b0, b1]) => x1 > a0 - 0.5 && x0 < a1 + 0.5 && z1 > b0 - 0.5 && z0 < b1 + 0.5);
    const spot = (x, z, hw, hd) => { for (const [cx, cz] of [[x, z], [s0 + hw + 0.3, BD / 2], [s1 - hw - 0.3, BD / 2], [s0 + hw + 0.3, 0.3 + hd], [s1 - hw - 0.3, 0.3 + hd], [s0 + hw + 0.3, BD - 0.3 - hd], [s1 - hw - 0.3, BD - 0.3 - hd]]) if (cx - hw > s0 && cx + hw < s1 && !inLane(cx - hw, cz - hd, cx + hw, cz + hd)) return [cx, cz]; return null; };
    if (!VF.back(L.kind, L, { ...o, s0, s1, kLeft, outerX, outN })) {
    const freeNorth = backNorth ? (kLeft ? [[s0 + 0.3, bdx - 1.6], [bdx + 0.7, s1 - 0.3]] : [[s0 + 0.3, bdx - 0.9], [bdx + 1.6, s1 - 0.3]]) : [[s0 + 0.3, s1 - 0.3]];
    for (const [a, b] of freeNorth) if (b - a > 1) wallShelf(L, 'x', a, b, 0, 1, 2.2, 'cardboard', 4, 0x6a6e74, false);
    if (backNorth) wallShelf(L, 'z', 1.6, BD - 0.4, outerX, outN, 2.2, R.chance(0.5) ? 'cardboard' : 'detergent', 4, 0x6a6e74, false);
    const c1 = spot(sm + (left ? 0.6 : -0.6), BD / 2 + 0.2, 0.4, 0.3), n1 = R.int(2, 4); if (c1) crates(c1[0], c1[1], n1);
    const c2 = spot(sm + (left ? -0.4 : 0.4), BD / 2 + 0.6, 0.35, 0.25), n2 = R.int(1, 3); if (c2 && !(c1 && Math.abs(c2[0] - c1[0]) < 0.8 && Math.abs(c2[1] - c1[1]) < 0.6)) crates(c2[0], c2[1], n2, 0.5);
    const mopx = clamp(sdx + (left ? 0.8 : -0.8), 0.3, W - 0.3); /* in a narrow bay the mop stays inside the side wall */ cyl('flat', mopx, BD - 0.45, 0.2, 0.2, 0, 0.32, 10, 0xd8b028); deco(mopx - 0.02, 0.3, BD - 0.47, mopx + 0.02, 1.4, BD - 0.43, 0x8a6a4a);
    }
    if (L.inworld) this._lanes(L, nBack, { x0: Math.min(s0, s1), z0: 0, x1: Math.max(s0, s1), z1: BD, start: { x: sdx, z: BD - 0.45 }, goals: [backNorth ? { x: bdx, z: 0.5 } : { x: outerX + outN * 0.5, z: bdz }] });
    const brx = left ? s1 - 0.02 : s0 + 0.02, brn = left ? -1 : 1; wbox('z', 1.0, 1.5, 1.3, 1.9, brx, brn, 0.12, 0x8a8e94, 'metal', { collide: false }); L.spots.breaker = { x: OX + brx + brn * 0.13, y: 1.6, z: OZ + 1.25, stand: { x: OX + brx + brn * 0.75, z: OZ + 1.25 } };
    // the water heater: in a corner or against a wall of the stock room, never in front of a door (the STAFF door in from
    // the shop, the back door out, the office door), the breaker panel or the keypad, nor on the way between the doors,
    // nor inside the shelving and crates already standing there. No such spot: no water heater.
    {
      const k = 0.36, oz0 = odz - 0.85, oz1 = odz + 0.85, inX = left ? s1 : s0, inN = left ? -1 : 1;
      const keep = [[sdx - 0.85, BD - 1.35, sdx + 0.85, BD + 0.3], [Math.min(inX, inX + inN * 1.35), oz0, Math.max(inX, inX + inN * 1.35), oz1], [Math.min(inX, inX + inN * 1.0), 0.6, Math.max(inX, inX + inN * 1.0), 1.9]];
      if (backNorth) { keep.push([bdx - 0.95, -0.3, bdx + 0.95, 1.4]); const kx = bdx + (kLeft ? -1.0 : 1.0); keep.push([kx - 0.5, -0.3, kx + 0.5, 1.2]); }
      else keep.push([Math.min(outerX, outerX + outN * 1.4), bdz - 0.95, Math.max(outerX, outerX + outN * 1.4), bdz + 1.6]);
      const placed = SRC ? SRC : COLS.map((b) => ({ x0: b.x0 - OX, z0: b.z0 - OZ, x1: b.x1 - OX, z1: b.z1 - OZ, y0: b.y0, y1: b.y1 }));
      const hit = (x0, z0, x1, z1, r) => r.some((q) => x1 > q[0] && x0 < q[2] && z1 > q[1] && z0 < q[3]);
      const clear = ([x, z]) => x - k > s0 + 0.1 && x + k < s1 - 0.1 && z - k > 0.1 && z + k < BD - 0.1 && !inLane(x - k, z - k, x + k, z + k) && !hit(x - k, z - k, x + k, z + k, keep) && !placed.some((q) => q.y1 > 0.2 && x + k > q.x0 && x - k < q.x1 && z + k > q.z0 && z - k < q.z1);
      const ox = left ? s0 + 0.5 : s1 - 0.5, ix = left ? s1 - 0.5 : s0 + 0.5;
      const at = [[ox, BD - 0.5], [ox, 0.5], [ix, BD - 0.5], [ix, 0.5], [ox, BD / 2], [ix, BD / 2], [(s0 + s1) / 2, 0.5]].find(clear);
      if (!L.noHeater && at) { const [whx, whz] = at; cyl('flat', whx, whz, 0.32, 0.32, 0, 1.55, 12, 0xd8d8d0); cyl('shiny', whx, whz, 0.04, 0.04, 1.55, H, 6, [0.7, 0.6, 0.4]); addCol(whx - 0.33, whz - 0.33, whx + 0.33, whz + 0.33, 0, 1.6); }
    }
    // the motion sensor watching the back door
    L.pirs.push({ x: OX + (left ? s1 - 0.15 : s0 + 0.15), y: H - 0.2, z: OZ + BD - 0.15, zone: 'stock', yaw: Math.atan2((backNorth ? bdx : outerX) - (left ? s1 : s0), (backNorth ? 0 : bdz) - BD) });
    // office: desk with CCTV monitor and recorder, chair, safe in the far corner, filing cabinet, cork board, calendar
    const om = (f0 + f1) / 2;
    for (const [ax, a0, a1, at, n] of [['x', f0, f1, 0, 1], ['z', 0.05, BD - 0.05, left ? f1 : f0, left ? -1 : 1], ['z', 0.05, odz - 0.52, left ? px + PT : px, left ? 1 : -1], ['z', odz + 0.52, BD - 0.05, left ? px + PT : px, left ? 1 : -1]]) { wbox(ax, a0, a1, 0, 1.15, at, n, 0.025, 0x5a3a24, 'wood', { collide: false }); wbox(ax, a0, a1, 1.15, H, at, n, 0.012, 0x6a7468, 'flat', { collide: false }); wbox(ax, a0, a1, 1.12, 1.2, at, n, 0.04, 0x3a2414, 'wood', { collide: false }); }
    const dx0 = om - 0.8, dx1 = om + 0.8, dz0 = 0.25, dz1 = 0.95;
    solid(dx0, 0.72, dz0, dx1, 0.77, dz1, 0x5a4030, 'wood'); deco(dx0 + 0.05, 0, dz0 + 0.05, dx0 + 0.45, 0.72, dz1 - 0.05, 0x4a3426); deco(dx1 - 0.45, 0, dz0 + 0.05, dx1 - 0.05, 0.72, dz1 - 0.05, 0x4a3426); addCol(dx0, dz0, dx1, dz1, 0, 0.8);
    for (let k = 0; k < 3; k++) deco(om + 0.1 + k * 0.05, 0.77, 0.55 + k * 0.02, om + 0.42 + k * 0.05, 0.775 + k * 0.004, 0.8 + k * 0.02, 0xf0ece0);
    chair(om, 1.45, Math.PI, 0x2a2a2e); L.spots.mgr = { x: OX + om, z: OZ + 1.4, yaw: Math.PI, y: 0.05, anim: 'sit' };
    L.spots.monitor = { x: OX + om - 0.35, y: 0.77, z: OZ + 0.45, yaw: 0 }; L.spots.dvr = { x: OX + om + 0.45, y: 0.77, z: OZ + 0.5 }; L.spots.desk = { x: OX + om, z: OZ + 1.55 };
    const sfx = left ? f1 - 0.55 : f0 + 0.55, sfz = BD - 0.6; L.spots.safe = { x: OX + sfx, z: OZ + sfz, yaw: left ? -Math.PI / 2 : Math.PI / 2, stand: { x: OX + sfx + (left ? -1.05 : 1.05), z: OZ + sfz } };
    L._safeCol = addCol(sfx - 0.42, sfz - 0.4, sfx + 0.42, sfz + 0.4, 0, 1.1);
    const fcx = left ? f1 - 0.35 : f0 + 0.35; solid(fcx - 0.25, 0, 0.3, fcx + 0.25, 1.3, 0.9, 0x6a7078, 'metal'); for (let k = 0; k < 3; k++) deco(fcx - 0.2, 0.2 + k * 0.4, 0.9, fcx + 0.2, 0.3 + k * 0.4, 0.92, [0.8, 0.8, 0.85], 'shiny');
    picture('x', om - 0.65, om + 0.65, 1.45, 2.25, 0, 1, UV.cork); picture('x', om + 0.9, om + 1.25, 1.6, 2.05, 0, 1, UV.photo);
    L.spots.note = R.chance(0.5) ? { x: OX + om - 0.1, y: 1.75, z: OZ + 0.035, yaw: 0, where: 'the cork board', stand: { x: OX + om - 0.1, z: OZ + 0.95 } } : { x: OX + om - 0.18, y: 1.08, z: OZ + 0.41, yaw: 0, where: 'the monitor', stand: { x: OX + om - 0.2, z: OZ + 1.3 } };
    wq('shopAtlas', 'z', 0.4, 0.9, 1.6, 2.0, left ? px + PT : px, left ? 1 : -1, UV.clock);
    L.pirs.push({ x: OX + (left ? f1 - 0.15 : f0 + 0.15), y: H - 0.2, z: OZ + 0.15, zone: 'office', yaw: Math.atan2(om - (left ? f1 : f0), BD - 0.2) });
    // cameras: register, sales floor corner, back door, office; extras by security level are added in shops.js
    const ck = L.spots.clerk, cu = L.spots.counter;
    L.cams.push({ x: ck.x + (ck.x - cu.x) * 0.25, y: H - 0.05, z: ck.z + (ck.z - cu.z) * 0.25, look: { x: cu.x + (cu.x - ck.x) * 0.4, y: 1.3, z: cu.z + (cu.z - ck.z) * 0.4 }, type: 'dome', zone: 'register' });
    L.cams.push({ x: OX + (left ? W - 0.25 : 0.25), y: H - 0.25, z: OZ + L.D - 0.25, look: { x: OX + W / 2, y: 1.0, z: OZ + BD + 2.5 }, type: 'box', zone: 'floor' });
    L.cams.push({ x: OX + (left ? s1 - 0.25 : s0 + 0.25), y: H - 0.25, z: OZ + 0.25, look: { x: L.spots.back.x, y: 1.0, z: L.spots.back.z + 0.5 }, type: 'box', zone: 'back' });
    L.cams.push({ x: OX + (left ? f0 + 0.25 : f1 - 0.25), y: H - 0.25, z: OZ + BD - 0.25, look: { x: OX + sfx, y: 0.8, z: OZ + sfz - 0.6 }, type: 'box', zone: 'office' });
    L.cams.push({ x: OX + (left ? 0.3 : W - 0.3), y: H - 0.25, z: OZ + L.D - 0.3, look: { x: OX + W / 2, y: 1.0, z: OZ + BD + 1.5 }, type: 'box', zone: 'floor2' });
    L.cams.push({ x: OX + W / 2, y: H - 0.05, z: OZ + L.D - 2.5, look: { x: OX + W / 2, y: 0.5, z: OZ + L.D - 0.5 }, type: 'dome', zone: 'door' });
  }

  // ================================================================ pooled props
  _props(scene) {
    const g = this.pg = new THREE.Group(); g.name = 'shop props'; scene.add(g);
    const atlasMat = this.pm.atlas, glowMat = this.pm.glow, dynMat = this.pm.dyn;
    // doors: pivot at the hinge, slab along local +x
    this.doors = [];
    for (let i = 0; i < 3; i++) {
      const pivot = new THREE.Group(), mat = lam(0x8a8e94); pivot.visible = false; g.add(pivot);
      const slab = mk(pivot, UNIT, mat, 1, 2.15, 0.05, 0.5, 0, 0); const bar = mk(pivot, UNIT, lam(0xb8bcc2), 0.7, 0.06, 0.07, 0.5, 1.0, 0.05); const sign = plane(UV.sign_staff, atlasMat); sign.scale.set(0.7, 0.18, 1); sign.position.set(0.5, 1.75, 0.03); pivot.add(sign);
      const sign2 = sign.clone(); sign2.geometry = sign.geometry; sign2.position.z = -0.03; sign2.rotation.y = Math.PI; pivot.add(sign2);
      this.doors.push({ pivot, slab, mat, bar, sign, sign2, open: 0, want: 0 });
    }
    // cameras: dome or box body, red recording LED, view cone for the scout view
    this.cams = [];
    const coneG = new THREE.ConeGeometry(1, 1, 18, 1, true); coneG.translate(0, -0.5, 0); coneG.rotateX(-Math.PI / 2); // apex at origin, opening along +z
    for (let i = 0; i < 8; i++) {
      const root = new THREE.Group(); root.visible = false; g.add(root);
      const dome = new THREE.Group(); root.add(dome); mk(dome, new THREE.CylinderGeometry(0.11, 0.11, 0.03, 14), lam(0xe8e8e4), 1, 1, 1, 0, -0.015, 0); const sph = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x101014, roughness: 0.15, metalness: 0.6 })); sph.position.y = -0.03; dome.add(sph);
      const boxc = new THREE.Group(); root.add(boxc); mk(boxc, UNITC, lam(0xe8e8e4), 0.11, 0.1, 0.24, 0, -0.06, 0.05); mk(boxc, UNITC, lam(0x14161a), 0.07, 0.07, 0.02, 0, -0.06, 0.175); mk(boxc, UNITC, lam(0xd8d8d4), 0.13, 0.02, 0.28, 0, -0.005, 0.06); mk(boxc, UNITC, lam(0x8a8e94), 0.03, 0.08, 0.03, 0, 0.03, -0.04);
      const led = mk(root, new THREE.SphereGeometry(0.014, 6, 4), bas(0xff2020), 1, 1, 1, 0.04, -0.07, 0.1);
      const cone = new THREE.Mesh(coneG, new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); cone.visible = false; cone.renderOrder = 8; root.add(cone);
      this.cams.push({ root, dome, boxc, led, cone, ledMat: led.material });
    }
    this.pirs = []; for (let i = 0; i < 3; i++) { const root = new THREE.Group(); root.visible = false; g.add(root); mk(root, UNITC, lam(0xf0f0ec), 0.09, 0.11, 0.07); const led = mk(root, new THREE.SphereGeometry(0.01, 6, 4), bas(0x401010), 1, 1, 1, 0, -0.03, 0.04); this.pirs.push({ root, led }); }
    // alarm keypad with its LCD (dynamic canvas) and LED
    { const root = this.keypad = new THREE.Group(); root.visible = false; g.add(root); mk(root, UNITC, lam(0xd8d8d0), 0.22, 0.3, 0.04, 0, 0, 0.02); const face = plane(UV.keypad, glowMat); face.scale.set(0.2, 0.2, 1); face.position.set(0, -0.04, 0.045); root.add(face); const lcd = plane(DUV.panel, dynMat); lcd.scale.set(0.18, 0.05, 1); lcd.position.set(0, 0.105, 0.046); root.add(lcd); this.kLed = mk(root, new THREE.SphereGeometry(0.012, 6, 4), bas(0x20ff40), 1, 1, 1, 0.085, 0.13, 0.045); this.kCover = mk(root, UNITC, lam(0xc8c8c0), 0.23, 0.31, 0.012, 0, 0, 0.055); this.kCover.visible = false; this.kWires = new THREE.Group(); root.add(this.kWires); for (let k = 0; k < 6; k++) mk(this.kWires, UNITC, bas([0xd81c1c, 0x1c1c1c, 0x2a6ad8, 0x2fa852, 0xf0c828, 0xf0f0f0][k]), 0.008, 0.2, 0.008, -0.07 + k * 0.028, -0.02, 0.06); this.kWires.visible = false; }
    // safe: body, hinged door with dial and handle, lock LCD, contents, scorch
    { const root = this.safe = new THREE.Group(); root.visible = false; g.add(root); const sm = new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.55, metalness: 0.5 }); this.safeMat = sm;
      mk(root, UNIT, sm, 0.84, 1.1, 0.06, 0, 0, -0.36); mk(root, UNIT, sm, 0.06, 1.1, 0.78, -0.39, 0, 0); mk(root, UNIT, sm, 0.06, 1.1, 0.78, 0.39, 0, 0); mk(root, UNIT, sm, 0.84, 0.06, 0.78, 0, 1.04, 0); mk(root, UNIT, sm, 0.84, 0.08, 0.78, 0, 0, 0); mk(root, UNIT, lam(0x2a2a2a), 0.72, 0.03, 0.66, 0, 0.5, -0.02);
      const contents = this.safeContents = new THREE.Group(); root.add(contents); const cashM = new THREE.MeshLambertMaterial({ map: getAtlas() }); const cashG = new THREE.BoxGeometry(1, 1, 1); { const uv = UV.cash, a = cashG.attributes.uv; for (let k = 0; k < a.count; k++) a.setXY(k, uv[0] + (uv[2] - uv[0]) * a.getX(k), uv[1] + (uv[3] - uv[1]) * a.getY(k)); }
      this.cashStacks = []; for (let k = 0; k < 8; k++) { const m = mk(contents, cashG, cashM, 0.16, 0.09, 0.07, -0.25 + (k % 4) * 0.17, 0.13 + Math.floor(k / 4) * 0.11 + 0.045, 0.05); this.cashStacks.push(m); }
      this.safeJewels = mk(contents, UNITC, bas(0xd8b040), 0.3, 0.05, 0.18, 0.12, 0.6, 0.0); this.safeDocs = mk(contents, UNITC, lam(0xe8e0c8), 0.28, 0.06, 0.22, -0.16, 0.6, 0.0);
      const door = this.safeDoor = new THREE.Group(); door.position.set(-0.42, 0, 0.39); root.add(door); mk(door, UNIT, sm, 0.84, 1.1, 0.09, 0.42, 0, 0.03); const dial = this.safeDial = new THREE.Group(); dial.position.set(0.42, 0.62, 0.09); door.add(dial); const df = plane(UV.dial, atlasMat); df.scale.set(0.2, 0.2, 1); df.position.z = 0.025; dial.add(df); const dc = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 20), lam(0x8a8e94)); dc.rotation.x = Math.PI / 2; dial.add(dc);
      mk(door, UNITC, lam(0xb8bcc2), 0.24, 0.035, 0.035, 0.42, 0.38, 0.12); const lcd = plane(DUV.safeLcd, dynMat); lcd.scale.set(0.2, 0.045, 1); lcd.position.set(0.42, 0.86, 0.081); door.add(lcd); this.safeLcd = lcd;
      this.scorch = plane([0, 0, 0.01, 0.01], bas(0x101010, { transparent: true, opacity: 0.7, depthWrite: false })); this.scorch.scale.set(0.95, 1.2, 1); this.scorch.position.set(0, 0.55, 0.45); this.scorch.visible = false; root.add(this.scorch); }
    // CCTV recorder and the monitor (two live feeds or static)
    { const root = this.dvr = new THREE.Group(); root.visible = false; g.add(root); mk(root, UNIT, lam(0x16181c), 0.36, 0.07, 0.28); const face = plane(UV.dvr, glowMat); face.scale.set(0.34, 0.06, 1); face.position.set(0, 0.035, 0.142); root.add(face); this.dvrFace = face; }
    { const root = this.monitor = new THREE.Group(); root.visible = false; g.add(root); mk(root, UNIT, lam(0x1c1c20), 0.56, 0.36, 0.05, 0, 0.12, 0); mk(root, UNIT, lam(0x1c1c20), 0.08, 0.12, 0.08); this.screens = []; for (let k = 0; k < 2; k++) { const m = new THREE.MeshBasicMaterial({ map: getAtlas() }); const s = plane(UV.cctvgrid, m); s.scale.set(0.25, 0.32, 1); s.position.set(-0.13 + k * 0.26, 0.3, 0.027); root.add(s); this.screens.push(s); } }
    // registers: a drawer that slides out, a bag of cash on the counter
    this.drawers = []; this.bags = []; for (let k = 0; k < 2; k++) { const d = mk(g, UNITC, lam(0x2a2c30), 0.34, 0.07, 0.3); d.visible = false; this.drawers.push(d); const b = mk(g, UNIT, lam(0x2a4a2a), 0.3, 0.24, 0.22); b.visible = false; this.bags.push(b); }
    // drill and thermal charge on the safe door
    { const root = this.drill = new THREE.Group(); root.visible = false; g.add(root); mk(root, UNITC, lam(0xe8b020), 0.09, 0.1, 0.24, 0, 0, -0.04); mk(root, UNITC, lam(0x1c1c1c), 0.06, 0.16, 0.07, 0, -0.1, -0.08); const bit = this.drillBit = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6), lam(0xc8ccd0)); bit.rotation.x = Math.PI / 2; bit.position.z = 0.14; root.add(bit); }
    { const root = this.charge = new THREE.Group(); root.visible = false; g.add(root); mk(root, UNITC, lam(0x4a4a3a), 0.22, 0.14, 0.05); this.chargeLed = mk(root, new THREE.SphereGeometry(0.012, 6, 4), bas(0xff2020), 1, 1, 1, 0.06, 0.04, 0.03); }
    // display cases: glass tops that break, trays that empty
    this.cases = []; for (let k = 0; k < 6; k++) { const glass = new THREE.Mesh(UNIT, this.mats.shopGlass); glass.visible = false; glass.renderOrder = 3; g.add(glass); const tray = plane(UV.tray, glowMat); tray.rotation.x = -Math.PI / 2; tray.visible = false; g.add(tray); this.cases.push({ glass, tray }); }
    this.rack = plane(UV.guns, atlasMat); this.rack.visible = false; g.add(this.rack);
    this.note = plane(DUV.note, this.pm.dynL); this.note.scale.set(0.09, 0.09, 1); this.note.visible = false; g.add(this.note);
    // exterior kits: back door with bell box and camera; roll-down shutter, police tape and a closed sign for the front
    this.backKits = []; for (let k = 0; k < 2; k++) { const root = new THREE.Group(); root.visible = false; scene.add(root); const slab = mk(root, UNIT, lam(0x2a3a2e), 1.1, 2.2, 0.06, 0, 0, 0.03); mk(root, UNIT, lam(0x1c1c1e), 1.3, 0.12, 0.1, 0, 2.2, 0.05); for (const s of [-1, 1]) mk(root, UNIT, lam(0x1c1c1e), 0.1, 2.3, 0.1, s * 0.6, 0, 0.05); const sg = plane(UV.sign_emergency, atlasMat); sg.scale.set(0.8, 0.2, 1); sg.position.set(0, 1.62, 0.07); root.add(sg); mk(root, UNITC, lam(0xb8bcc2), 0.08, 0.04, 0.06, 0.4, 1.0, 0.09); const bell = plane(UV.bell, atlasMat); bell.scale.set(0.36, 0.36, 1); bell.position.set(-1.1, 2.6, 0.08); root.add(bell); mk(root, UNITC, lam(0xb81c1c), 0.38, 0.38, 0.12, -1.1, 2.6, 0.02); const lampM = mk(root, UNITC, bas(0xffe8b0), 0.3, 0.08, 0.12, 0, 2.5, 0.08); this.backKits.push({ root, lamp: lampM, bell, slab, handle: root.children[5] }); }
    this.frontKits = []; for (let k = 0; k < 3; k++) { const root = new THREE.Group(); root.visible = false; scene.add(root); const sh = plane(UV.shutter, atlasMat); sh.position.set(0, 1.5, 0.22); sh.scale.set(3.4, 3.0, 1); root.add(sh); mk(root, UNITC, lam(0x6a6e72), 3.6, 0.3, 0.3, 0, 3.05, 0.2); const sign = plane(DUV.closedSign, dynMat); sign.scale.set(1.5, 0.33, 1); sign.position.set(0, 1.65, 0.25); root.add(sign); const tape = new THREE.Group(); root.add(tape); for (const s of [-1, 1]) { const t = plane(UV.tape, atlasMat); t.scale.set(4.2, 0.12, 1); t.position.set(0, 1.2, 0.5); t.rotation.z = s * 0.32; tape.add(t); } this.frontKits.push({ root, shutter: sh, sign, tape }); }
    this.extCams = []; for (let k = 0; k < 2; k++) { const root = new THREE.Group(); root.visible = false; scene.add(root); mk(root, UNITC, lam(0xe8e8e4), 0.12, 0.11, 0.26, 0, 0, 0.1); mk(root, UNITC, lam(0x14161a), 0.08, 0.08, 0.02, 0, 0, 0.235); mk(root, UNITC, lam(0x8a8e94), 0.04, 0.04, 0.12, 0, 0.06, -0.04); const led = mk(root, new THREE.SphereGeometry(0.015, 6, 4), bas(0xff2020), 1, 1, 1, 0.05, -0.04, 0.2); this.extCams.push({ root, led }); }
  }
  // ---- the office monitor: two low-res live feeds from the shop's own cameras (static when a camera is dead or jammed)
  feeds(I, dt, on) {
    const r = G.renderer; if (!this.rts) { this.rts = [0, 1].map(() => new THREE.WebGLRenderTarget(160, 120, { depthBuffer: true })); this.fcam = new THREE.PerspectiveCamera(72, 4 / 3, 0.08, 30); this.feedT = 0; this.feedK = 0; }
    this.feedT -= dt; if (this.feedT > 0) return; this.feedT = 0.12; const k = this.feedK = 1 - this.feedK, scr = this.screens[k];
    const cams = I.cams, n = cams.length, pick = cams[(k + Math.floor(G.time / 4) * 2) % Math.max(1, n)];
    const live = on && pick && pick.alive;
    if (!live) { if (scr.userData.mode !== 'static') { scr.userData.mode = 'static'; scr.material.map = this.pm.glow.map; setUV(scr.geometry, on ? UV.static : UV.nosignal); scr.material.needsUpdate = true; } else if (on) { const a = scr.geometry.attributes.uv, o = (G.frame % 7) * 0.0004; a.setXY(0, UV.static[0] + o, UV.static[3]); a.needsUpdate = true; } return; }
    if (scr.userData.mode !== 'live') { scr.userData.mode = 'live'; scr.material.map = this.rts[k].texture; setUV(scr.geometry, [0, 0, 1, 1]); scr.material.needsUpdate = true; }
    this.fcam.position.set(pick.x + pick.fx * 0.2, pick.y - 0.12, pick.z + pick.fz * 0.2); this.fcam.lookAt(pick.look.x, pick.look.y, pick.look.z); this.fcam.updateMatrixWorld();
    const vis = this.monitor.visible; this.monitor.visible = false; r.setRenderTarget(this.rts[k]); r.render(G.scene, this.fcam); r.setRenderTarget(null); this.monitor.visible = vis;
  }
  _hideProps() {
    for (const d of this.doors) d.pivot.visible = false; for (const c of this.cams) { c.root.visible = false; c.cone.visible = false; } for (const p of this.pirs) p.root.visible = false;
    this.keypad.visible = this.safe.visible = this.dvr.visible = this.monitor.visible = this.drill.visible = this.charge.visible = this.rack.visible = this.note.visible = false;
    for (const d of this.drawers) d.visible = false; for (const b of this.bags) b.visible = false; for (const c of this.cases) { c.glass.visible = false; c.tray.visible = false; }
  }
  // set a pooled door into a doorway: d = {axis,a0,a1,at,n,sign}
  _door(i, d, hex, signName) {
    const D = this.doors[i]; D.def = d; D.pivot.visible = true; D.mat.color.setHex(hex); D.open = D.want = 0;
    if (d.axis === 'x') { D.pivot.position.set(OX + d.a0, 0, OZ + d.at); D.base = 0; } else { D.pivot.position.set(OX + d.at, 0, OZ + d.a0); D.base = -Math.PI / 2; }
    D.pivot.rotation.y = D.base; const w = d.a1 - d.a0; D.slab.scale.x = w; D.slab.position.x = w / 2; D.bar.position.x = w * 0.55; D.bar.scale.x = w * 0.6; D.sign.position.x = D.sign2.position.x = w / 2;
    D.sign.visible = D.sign2.visible = !!signName; if (signName) setUV(D.sign.geometry, UV['sign_' + signName]);
    // closed collider across the doorway (toggled, purged with the rest)
    const t = 0.08; D.col = d.axis === 'x' ? addColW(OX + d.a0, OZ + d.at - t, OX + d.a1, OZ + d.at + t) : addColW(OX + d.at - t, OZ + d.a0, OX + d.at + t, OZ + d.a1); this.cols.push(D.col);
    return D;
  }
  // ---- per-shop placement of every pooled prop
  _placeProps(L, st, shop) {
    const back = L.doors.back, staff = L.doors.staff, off = L.doors.office;
    if (!L.inworld) L.doorObjs = { staff: this._door(0, staff, 0x8a8e94, 'staff'), office: this._door(1, off, 0x7a5a3a, 'office'), back: this._door(2, back, 0x4a5a4a, 'exit') };
    else { for (const d of this.doors) d.pivot.visible = false; L.doorObjs = L.shell ? L.shell.doorObjs : {}; }
    const nc = L.camsUsed = Math.min(L.cams.length, clamp(st.camN, 1, 6));
    for (let i = 0; i < 6; i++) { const c = this.cams[i]; if (i >= nc) { c.root.visible = false; continue; } const d = L.cams[i]; c.root.visible = true; c.root.position.set(d.x, d.y, d.z); c.root.lookAt(d.look.x, d.look.y, d.look.z); if (d.type === 'dome') { c.dome.visible = true; c.boxc.visible = false; c.dome.quaternion.copy(c.root.quaternion).invert(); } else { c.dome.visible = false; c.boxc.visible = true; c.dome.quaternion.identity(); } c.root.rotation.z = 0; c.ledMat.color.setHex(0xff2020); const range = 9, fov = d.type === 'dome' ? 0.85 : 0.62; c.cone.scale.set(Math.tan(fov) * range, Math.tan(fov) * range, range); d.fov = fov; d.range = range; d.obj = c; }
    for (let i = 0; i < 3; i++) { const p = this.pirs[i], d = L.pirs[i]; if (!d) { p.root.visible = false; continue; } p.root.visible = true; p.root.position.set(d.x, d.y, d.z); p.root.rotation.set(0.5, d.yaw, 0, 'YXZ'); d.obj = p; }
    const kp = L.spots.keypad; this.keypad.visible = true; this.keypad.position.set(kp.x, kp.y, kp.z); this.keypad.rotation.set(0, kp.yaw, 0); this.kCover.visible = false; this.kWires.visible = false;
    const sf = L.spots.safe; this.safe.visible = true; this.safe.position.set(sf.x, 0, sf.z); this.safe.rotation.set(0, sf.yaw, 0); this.safeDoor.rotation.set(0, 0, 0); this.safeDoor.position.set(-0.42, 0, 0.39); this.scorch.visible = false; this.safeMat.color.setHex(st.sec >= 2 ? 0x2a2e34 : 0x3a3e44);
    const dv = L.spots.dvr; this.dvr.visible = true; this.dvr.position.set(dv.x, dv.y, dv.z); this.dvr.rotation.set(0, dv.frot || 0, 0); this.dvr.scale.set(1, 1, 1);
    for (const sc of this.screens) { sc.userData.mode = 'grid'; sc.material.map = this.pm.glow.map; setUV(sc.geometry, UV.cctvgrid); sc.material.needsUpdate = true; }
    const mo = L.spots.monitor; this.monitor.visible = true; this.monitor.position.set(mo.x, mo.y, mo.z); this.monitor.rotation.set(0, mo.yaw, 0);
    L.regs.forEach((r, k) => { const d = this.drawers[k]; d.visible = true; d.position.set(r.x, 1.1, r.z); d.rotation.y = r.yaw; d.userData.yaw = r.yaw; this.bags[k].visible = false; });
    L.cases.forEach((c, k) => { const o = this.cases[k]; if (!o) return; const top = c.glassTop || 1.05, y0 = c.glassTop ? 0.45 : 0.53; o.glass.visible = true; o.glass.position.set(c.x, y0, c.z); o.glass.scale.set(c.x1 - c.x0, top - y0, c.z1 - c.z0); o.tray.visible = true; o.tray.position.set(c.x, y0 + 0.03, c.z); o.tray.scale.set(c.x1 - c.x0 - 0.1, c.z1 - c.z0 - 0.1, 1); c.obj = o; });
    const rk = L.racks[0]; if (rk) { const r = this.rack; r.visible = true; const w = rk.a1 - rk.a0, h = rk.y1 - rk.y0; r.scale.set(w, h, 1); r.position.set(rk.c.x, (rk.y0 + rk.y1) / 2, rk.c.z); r.rotation.set(0, rk.c.yaw, 0); rk.obj = r; }
    const nt = L.spots.note; this.note.position.set(nt.x, nt.y, nt.z); this.note.rotation.set(0, nt.yaw, 0.08); this.note.visible = false;
    VF.placeProps(this, L);
    void shop;
  }
}
function addColW(x0, z0, x1, z1) { return G.col.addBox(x0, z0, x1, z1, 0, 2.3, { noCam: false }); }
