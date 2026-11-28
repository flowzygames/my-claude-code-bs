// Chunked geometry builder: accumulates quads per material and bakes them into a handful of static meshes.
import * as THREE from 'three';

class Bucket {
  constructor(aux) { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; this.v = 0; this.a = aux ? [] : null; }
}
const ZERO4 = [0, 0, 0, 0];

export class Builder {
  constructor() { this.buckets = new Map(); this.auxv = ZERO4; }
  bucket(mat) { let b = this.buckets.get(mat); if (!b) { b = new Bucket(Builder.AUX.has(mat)); this.buckets.set(mat, b); } return b; }
  // per-vertex vec4 passed to facade shaders (seed, cell width m, cell height m, variant). Only stored for materials listed in Builder.AUX.
  setAux(a, b, c, d) { this.auxv = [a, b, c, d]; }
  clearAux() { this.auxv = ZERO4; }
  _aux(k, n) { const a = this.auxv, o = k.a; for (let i = 0; i < n; i++) o.push(a[0], a[1], a[2], a[3]); }

  // a,b,c,d counter-clockwise seen from the normal side. uv: a(u0,v0) b(u1,v0) c(u1,v1) d(u0,v1)
  quad(mat, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, u0, v0, u1, v1, r = 1, g = 1, bl = 1) {
    const k = this.bucket(mat), v = k.v;
    k.p.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    k.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    k.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    k.c.push(r, g, bl, r, g, bl, r, g, bl, r, g, bl);
    k.i.push(v, v + 1, v + 2, v, v + 2, v + 3);
    k.v += 4;
    if (k.a) this._aux(k, 4);
  }
  tri(mat, ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, r = 1, g = 1, bl = 1, ua = 0, va = 0, ub = 1, vb = 0, uc = 0.5, vc = 1) {
    const k = this.bucket(mat), v = k.v;
    k.p.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    k.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    k.uv.push(ua, va, ub, vb, uc, vc);
    k.c.push(r, g, bl, r, g, bl, r, g, bl);
    k.i.push(v, v + 1, v + 2);
    k.v += 3;
    if (k.a) this._aux(k, 3);
  }
  // Horizontal quad facing up. UVs in world space divided by `s` (or explicit).
  flat(mat, x0, z0, x1, z1, y, s = 4, col = WHITE, uv = null) {
    const [r, g, b] = col;
    if (uv) this.quad(mat, x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0, 0, 1, 0, uv[0], uv[1], uv[2], uv[3], r, g, b);
    else {
      const k = this.bucket(mat), v = k.v;
      k.p.push(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0);
      k.n.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      k.uv.push(x0 / s, -z1 / s, x1 / s, -z1 / s, x1 / s, -z0 / s, x0 / s, -z0 / s);
      k.c.push(r, g, b, r, g, b, r, g, b, r, g, b);
      k.i.push(v, v + 1, v + 2, v, v + 2, v + 3); k.v += 4;
      if (k.a) this._aux(k, 4);
    }
  }
  // Closed box (all six faces) — for ledges, canopies and anything seen from below.
  slab(mat, x0, y0, z0, x1, y1, z1, col = WHITE, tile = 4) {
    this.box(mat, x0, y0, z0, x1, y1, z1, { col, tileW: tile, tileH: tile, top: { s: tile, col } });
    const [r, g, b] = col;
    this.quad(mat, x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0, x0 / tile, z0 / tile, x1 / tile, z1 / tile, r * 0.55, g * 0.55, b * 0.55);
  }
  // Thin vertical strip hanging below the line a->b (rails, wires, stair stringers). Use with a double-sided material.
  ribbon(mat, ax, ay, az, bx, by, bz, h = 0.06, col = WHITE) {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
    this.quad(mat, ax, ay - h, az, bx, by - h, bz, bx, by, bz, ax, ay, az, -dz / l, 0, dx / l, 0, 0, 1, 1, col[0], col[1], col[2]);
  }
  // Sloped quad between two horizontal edges (a->b low edge, c->d high edge given as b',a' order handled here). Used for awnings and canopies.
  slope(mat, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, col = WHITE, u1 = 1, v1 = 1) {
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = dx - ax, vy = dy - ay, vz = dz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.quad(mat, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, 0, 0, u1, v1, col[0], col[1], col[2]);
  }
  // Vertical wall quad from (x0,z0) to (x1,z1), between y0 and y1; normal is to the right of the direction of travel.
  wall(mat, x0, z0, x1, z1, y0, y1, tileW = 24, tileH = 24, col = WHITE, uOff = 0, vOff = 0, uvExplicit = null) {
    const dx = x1 - x0, dz = z1 - z0, len = Math.sqrt(dx * dx + dz * dz) || 1;
    const nx = -dz / len, nz = dx / len; // right-hand normal
    let u0, v0, u1, v1;
    if (uvExplicit) { [u0, v0, u1, v1] = uvExplicit; }
    else { u0 = uOff; u1 = uOff + len / tileW; v0 = vOff + y0 / tileH; v1 = vOff + y1 / tileH; }
    this.quad(mat, x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y1, z0, nx, 0, nz, u0, v0, u1, v1, col[0], col[1], col[2]);
  }
  // Axis-aligned box. opts: {tileW,tileH,col,top:{mat,col,s}, noTop, noBottom(default true), uOff, vOff, sides:'nsew', sideCol}
  box(mat, x0, y0, z0, x1, y1, z1, o = {}) {
    const tw = o.tileW || 24, th = o.tileH || 24, col = o.col || WHITE, uo = o.uOff || 0, vo = o.vOff || 0;
    const sides = o.sides || 'nsew';
    const w = x1 - x0, d = z1 - z0;
    const va = vo + (o.vFromZero ? 0 : y0 / th), vb = va + (y1 - y0) / th;
    const [r, g, b] = col;
    if (sides.includes('s')) this.quad(mat, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1, uo, va, uo + w / tw, vb, r, g, b);
    if (sides.includes('n')) this.quad(mat, x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1, uo + 0.5, va, uo + 0.5 + w / tw, vb, r, g, b);
    if (sides.includes('e')) this.quad(mat, x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0, uo + 0.25, va, uo + 0.25 + d / tw, vb, r, g, b);
    if (sides.includes('w')) this.quad(mat, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0, uo + 0.75, va, uo + 0.75 + d / tw, vb, r, g, b);
    if (!o.noTop) {
      const t = o.top || {};
      this.flat(t.mat || mat, x0, z0, x1, z1, y1, t.s || 6, t.col || col);
    }
    if (o.bottom) { this.quad(o.top?.mat || mat, x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0, 0, 0, 1, 1, r * 0.6, g * 0.6, b * 0.6); }
  }
  // Box rotated around Y (for non axis-aligned decoration). cx,cz centre; hw,hd half extents; yaw
  rbox(mat, cx, cz, hw, hd, y0, y1, yaw, col = WHITE, tile = 6) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
    const [ax, az] = P(-hw, -hd), [bx, bz] = P(hw, -hd), [ccx, ccz] = P(hw, hd), [dx, dz] = P(-hw, hd);
    this.wall(mat, bx, bz, ax, az, y0, y1, tile, tile, col);
    this.wall(mat, ccx, ccz, bx, bz, y0, y1, tile, tile, col);
    this.wall(mat, dx, dz, ccx, ccz, y0, y1, tile, tile, col);
    this.wall(mat, ax, az, dx, dz, y0, y1, tile, tile, col);
    const [r, g, b] = col;
    this.quad(mat, dx, y1, dz, ccx, y1, ccz, bx, y1, bz, ax, y1, az, 0, 1, 0, 0, 0, hw * 2 / tile, hd * 2 / tile, r, g, b);
  }
  // Vertical cylinder approximated with n sides
  cyl(mat, cx, cz, r0, r1, y0, y1, n = 10, col = WHITE, tileW = 6, tileH = 6, cap = true) {
    const [r, g, b] = col;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const nx = Math.cos((a0 + a1) / 2), nz = Math.sin((a0 + a1) / 2);
      const u0 = (i / n) * (Math.PI * 2 * r0) / tileW, u1 = ((i + 1) / n) * (Math.PI * 2 * r0) / tileW;
      // counter-clockwise from outside
      this.quad(mat, cx + c1 * r0, y0, cz + s1 * r0, cx + c0 * r0, y0, cz + s0 * r0, cx + c0 * r1, y1, cz + s0 * r1, cx + c1 * r1, y1, cz + s1 * r1, nx, 0, nz, u0, y0 / tileH, u1, y1 / tileH, r, g, b);
      if (cap && r1 > 0.01) this.tri(mat, cx, y1, cz, cx + c1 * r1, y1, cz + s1 * r1, cx + c0 * r1, y1, cz + s0 * r1, 0, 1, 0, r, g, b);
    }
  }
  // Gable roof over a rectangle. ridge along 'x' or 'z'.
  gable(mat, x0, z0, x1, z1, y, rise, axis, col = WHITE, wallMat = null, wallCol = WHITE, over = 0.4) {
    const [r, g, b] = col;
    const X0 = x0 - over, X1 = x1 + over, Z0 = z0 - over, Z1 = z1 + over;
    if (axis === 'x') {
      const zm = (z0 + z1) / 2, hl = Math.hypot((Z1 - Z0) / 2, rise), ny = (Z1 - Z0) / 2 / hl, nzz = rise / hl;
      this.quad(mat, X0, y, Z1, X1, y, Z1, X1, y + rise, zm, X0, y + rise, zm, 0, ny, nzz, 0, 0, (X1 - X0) / 4, hl / 4, r, g, b);
      this.quad(mat, X1, y, Z0, X0, y, Z0, X0, y + rise, zm, X1, y + rise, zm, 0, ny, -nzz, 0, 0, (X1 - X0) / 4, hl / 4, r, g, b);
      if (wallMat) {
        this.tri(wallMat, x1, y, z1, x1, y, z0, x1, y + rise, zm, 1, 0, 0, wallCol[0], wallCol[1], wallCol[2], 0.02, 0.02, 0.04, 0.02, 0.03, 0.04);
        this.tri(wallMat, x0, y, z0, x0, y, z1, x0, y + rise, zm, -1, 0, 0, wallCol[0], wallCol[1], wallCol[2], 0.02, 0.02, 0.04, 0.02, 0.03, 0.04);
      }
    } else {
      const xm = (x0 + x1) / 2, hl = Math.hypot((X1 - X0) / 2, rise), ny = (X1 - X0) / 2 / hl, nxx = rise / hl;
      this.quad(mat, X1, y, Z1, X1, y, Z0, xm, y + rise, Z0, xm, y + rise, Z1, nxx, ny, 0, 0, 0, (Z1 - Z0) / 4, hl / 4, r, g, b);
      this.quad(mat, X0, y, Z0, X0, y, Z1, xm, y + rise, Z1, xm, y + rise, Z0, -nxx, ny, 0, 0, 0, (Z1 - Z0) / 4, hl / 4, r, g, b);
      if (wallMat) {
        this.tri(wallMat, x0, y, z1, x1, y, z1, xm, y + rise, z1, 0, 0, 1, wallCol[0], wallCol[1], wallCol[2], 0.02, 0.02, 0.04, 0.02, 0.03, 0.04);
        this.tri(wallMat, x1, y, z0, x0, y, z0, xm, y + rise, z0, 0, 0, -1, wallCol[0], wallCol[1], wallCol[2], 0.02, 0.02, 0.04, 0.02, 0.03, 0.04);
      }
    }
  }
  // Pyramid / hip roof
  hip(mat, x0, z0, x1, z1, y, rise, col = WHITE, over = 0.5) {
    const [r, g, b] = col;
    const X0 = x0 - over, X1 = x1 + over, Z0 = z0 - over, Z1 = z1 + over, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2;
    const w = X1 - X0, d = Z1 - Z0;
    if (w >= d) { // ridge along x
      const rl = (w - d) / 2, xa = xm - rl, xb = xm + rl, hl = Math.hypot(d / 2, rise), ny = d / 2 / hl, nn = rise / hl;
      this.quad(mat, X0, y, Z1, X1, y, Z1, xb, y + rise, zm, xa, y + rise, zm, 0, ny, nn, 0, 0, w / 4, hl / 4, r, g, b);
      this.quad(mat, X1, y, Z0, X0, y, Z0, xa, y + rise, zm, xb, y + rise, zm, 0, ny, -nn, 0, 0, w / 4, hl / 4, r, g, b);
      this.tri(mat, X1, y, Z1, X1, y, Z0, xb, y + rise, zm, nn, ny, 0, r, g, b);
      this.tri(mat, X0, y, Z0, X0, y, Z1, xa, y + rise, zm, -nn, ny, 0, r, g, b);
    } else {
      const rl = (d - w) / 2, za = zm - rl, zb = zm + rl, hl = Math.hypot(w / 2, rise), ny = w / 2 / hl, nn = rise / hl;
      this.quad(mat, X1, y, Z1, X1, y, Z0, xm, y + rise, za, xm, y + rise, zb, nn, ny, 0, 0, 0, d / 4, hl / 4, r, g, b);
      this.quad(mat, X0, y, Z0, X0, y, Z1, xm, y + rise, zb, xm, y + rise, za, -nn, ny, 0, 0, 0, d / 4, hl / 4, r, g, b);
      this.tri(mat, X0, y, Z1, X1, y, Z1, xm, y + rise, zb, 0, ny, nn, r, g, b);
      this.tri(mat, X1, y, Z0, X0, y, Z0, xm, y + rise, za, 0, ny, -nn, r, g, b);
    }
  }
  // Thin beam between two 3D points (for cables, crane arms, rails)
  beam(mat, ax, ay, az, bx, by, bz, t = 0.3, col = WHITE) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz) || 1;
    let ux = 0, uy = 1, uz = 0;
    if (Math.abs(dy / len) > 0.95) { ux = 1; uy = 0; }
    // side = dir x up ; up2 = side x dir
    let sx = (dy * uz - dz * uy), sy = (dz * ux - dx * uz), sz = (dx * uy - dy * ux);
    const sl = Math.hypot(sx, sy, sz) || 1; sx = sx / sl * t / 2; sy = sy / sl * t / 2; sz = sz / sl * t / 2;
    let vx = (sy * dz - sz * dy), vy = (sz * dx - sx * dz), vz = (sx * dy - sy * dx);
    const vl = Math.hypot(vx, vy, vz) || 1; vx = vx / vl * t / 2; vy = vy / vl * t / 2; vz = vz / vl * t / 2;
    const [r, g, b] = col;
    const P = (px, py, pz, s1, s2) => [px + sx * s1 + vx * s2, py + sy * s1 + vy * s2, pz + sz * s1 + vz * s2];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [s1, s2] = corners[i], [t1, t2] = corners[(i + 1) % 4];
      const a = P(ax, ay, az, t1, t2), b2 = P(ax, ay, az, s1, s2), c = P(bx, by, bz, s1, s2), d = P(bx, by, bz, t1, t2);
      const nx = (s1 + t1) / 2 * sx * 2 / t + (s2 + t2) / 2 * vx * 2 / t, ny = (s1 + t1) / 2 * sy * 2 / t + (s2 + t2) / 2 * vy * 2 / t, nz = (s1 + t1) / 2 * sz * 2 / t + (s2 + t2) / 2 * vz * 2 / t;
      this.quad(mat, a[0], a[1], a[2], b2[0], b2[1], b2[2], c[0], c[1], c[2], d[0], d[1], d[2], nx, ny, nz, 0, 0, 0.1, len / 6, r, g, b);
    }
  }

  build(materials, out, opts = {}) {
    for (const [name, k] of this.buckets) {
      if (!k.v) continue;
      const mat = materials[name];
      if (!mat) { console.warn('missing material', name); continue; }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(k.p), 3));
      { const src = k.n, nn = new Int8Array(src.length); for (let i = 0; i < src.length; i++) nn[i] = Math.round(src[i] * 127); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3, true)); }
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(k.uv), 2));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(k.c), 3));
      if (k.a) g.setAttribute('aux', new THREE.BufferAttribute(new Float32Array(k.a), 4));
      g.setIndex(k.v > 65535 ? new THREE.BufferAttribute(new Uint32Array(k.i), 1) : new THREE.BufferAttribute(new Uint16Array(k.i), 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      const m = new THREE.Mesh(g, mat);
      m.matrixAutoUpdate = false;
      m.castShadow = !mat.userData.noShadow && !opts.noShadow;
      m.receiveShadow = !mat.userData.noReceive;
      if (mat.userData.renderOrder) m.renderOrder = mat.userData.renderOrder;
      m.userData.matName = name;
      out.add(m);
    }
  }
}
Builder.AUX = new Set();
export const WHITE = [1, 1, 1];
export function rgb(hex, mul = 1) { return [((hex >> 16) & 255) / 255 * mul, ((hex >> 8) & 255) / 255 * mul, (hex & 255) / 255 * mul]; }
// vertex colours are linear; convert an sRGB hex to linear RGB triple
export function lin(hex, mul = 1) {
  const f = (v) => { v /= 255; return (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)) * mul; };
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
}
