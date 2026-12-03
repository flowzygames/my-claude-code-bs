// Static world collision: axis-aligned boxes in a uniform grid. Used by characters, vehicles, bullets and the camera.
import { clamp } from '../util.js';

const CELL = 40;
const key = (cx, cz) => (cx + 512) + (cz + 512) * 1024;

export class Collision {
  constructor() {
    this.grid = new Map();
    this.stamp = 0;
    this.count = 0;
    this._out = [];
    this.hit = { t: 0, nx: 0, ny: 0, nz: 0, box: null };
  }
  // flags: noCam (camera ignores), low (waist-high cover), tag
  addBox(x0, z0, x1, z1, y0 = 0, y1 = 100, flags = null) {
    if (x1 < x0) { const t = x0; x0 = x1; x1 = t; }
    if (z1 < z0) { const t = z0; z0 = z1; z1 = t; }
    const b = { x0, z0, x1, z1, y0, y1, q: 0, noCam: false, tag: null, dead: false };
    if (flags) Object.assign(b, flags);
    const cx0 = Math.floor(x0 / CELL), cx1 = Math.floor(x1 / CELL), cz0 = Math.floor(z0 / CELL), cz1 = Math.floor(z1 / CELL);
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      const k = key(cx, cz); let a = this.grid.get(k); if (!a) { a = []; this.grid.set(k, a); } a.push(b);
    }
    this.count++;
    return b;
  }
  removeBox(b) { b.dead = true; }
  // put a live box somewhere else (same object, so whoever holds it keeps it): out of its old cells, into the new ones
  move(b, x0, z0, x1, z1, y0 = b.y0, y1 = b.y1) {
    if (b.purged) return b;
    const cells = (q) => { const o = []; for (let cz = Math.floor(q.z0 / CELL); cz <= Math.floor(q.z1 / CELL); cz++) for (let cx = Math.floor(q.x0 / CELL); cx <= Math.floor(q.x1 / CELL); cx++) o.push(key(cx, cz)); return o; };
    for (const k of cells(b)) { const a = this.grid.get(k); if (!a) continue; const i = a.indexOf(b); if (i >= 0) a.splice(i, 1); if (!a.length) this.grid.delete(k); }
    b.x0 = Math.min(x0, x1); b.x1 = Math.max(x0, x1); b.z0 = Math.min(z0, z1); b.z1 = Math.max(z0, z1); b.y0 = y0; b.y1 = y1;
    for (const k of cells(b)) { let a = this.grid.get(k); if (!a) { a = []; this.grid.set(k, a); } a.push(b); }
    return b;
  }
  // take boxes out of the grid for good (rooms that are built and torn down, like shop interiors)
  purge(list) { for (const b of list) { if (b.purged) continue; b.purged = b.dead = true; const cx0 = Math.floor(b.x0 / CELL), cx1 = Math.floor(b.x1 / CELL), cz0 = Math.floor(b.z0 / CELL), cz1 = Math.floor(b.z1 / CELL); for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) { const k = key(cx, cz), a = this.grid.get(k); if (!a) continue; const i = a.indexOf(b); if (i >= 0) a.splice(i, 1); if (!a.length) this.grid.delete(k); } this.count--; } }
  // gather unique boxes overlapping an AABB region
  query(minX, minZ, maxX, maxZ, out = this._out) {
    out.length = 0;
    const s = ++this.stamp;
    const cx0 = Math.floor(minX / CELL), cx1 = Math.floor(maxX / CELL), cz0 = Math.floor(minZ / CELL), cz1 = Math.floor(maxZ / CELL);
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      const a = this.grid.get(key(cx, cz)); if (!a) continue;
      for (let i = 0; i < a.length; i++) {
        const b = a[i];
        if (b.q === s || b.dead) continue; b.q = s;
        if (b.x1 < minX || b.x0 > maxX || b.z1 < minZ || b.z0 > maxZ) continue;
        out.push(b);
      }
    }
    return out;
  }
  // Push a circle (character) out of boxes. p = {x,z}. Returns true when touching something.
  resolveCircle(p, r, y0, y1) {
    const list = this.query(p.x - r, p.z - r, p.x + r, p.z + r);
    let hit = false;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (y1 < b.y0 || y0 > b.y1) continue;
      const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1);
      let dx = p.x - cx, dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      hit = true;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), push = r - d; p.x += dx / d * push; p.z += dz / d * push; }
      else { // centre is inside the box: exit through the nearest face
        const l = p.x - b.x0, rr = b.x1 - p.x, t = p.z - b.z0, bb = b.z1 - p.z, m = Math.min(l, rr, t, bb);
        if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r; else if (m === t) p.z = b.z0 - r; else p.z = b.z1 + r;
      }
    }
    return hit;
  }
  pointBlocked(x, z, r = 0.3, y0 = 0.3, y1 = 1.7) {
    const list = this.query(x - r, z - r, x + r, z + r);
    for (let i = 0; i < list.length; i++) { const b = list[i]; if (y1 < b.y0 || y0 > b.y1) continue; return true; }
    return false;
  }
  // 3D ray vs boxes. Returns this.hit or null
  raycast(ox, oy, oz, dx, dy, dz, maxDist, forCamera = false) {
    const ex = ox + dx * maxDist, ez = oz + dz * maxDist;
    const list = this.query(Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez));
    let best = maxDist, bb = null, bnx = 0, bny = 0, bnz = 0;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (forCamera && b.noCam) continue;
      let tmin = 0, tmax = best, nx = 0, ny = 0, nz = 0;
      // x slab
      if (Math.abs(dx) < 1e-9) { if (ox < b.x0 || ox > b.x1) continue; }
      else { let t1 = (b.x0 - ox) / dx, t2 = (b.x1 - ox) / dx, s = -1; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; } if (t1 > tmin) { tmin = t1; nx = s; ny = 0; nz = 0; } if (t2 < tmax) tmax = t2; if (tmin > tmax) continue; }
      if (Math.abs(dz) < 1e-9) { if (oz < b.z0 || oz > b.z1) continue; }
      else { let t1 = (b.z0 - oz) / dz, t2 = (b.z1 - oz) / dz, s = -1; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; } if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = s; } if (t2 < tmax) tmax = t2; if (tmin > tmax) continue; }
      if (Math.abs(dy) < 1e-9) { if (oy < b.y0 || oy > b.y1) continue; }
      else { let t1 = (b.y0 - oy) / dy, t2 = (b.y1 - oy) / dy, s = -1; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; } if (t1 > tmin) { tmin = t1; nx = 0; ny = s; nz = 0; } if (t2 < tmax) tmax = t2; if (tmin > tmax) continue; }
      if (tmin < best) { best = tmin; bb = b; bnx = nx; bny = ny; bnz = nz; }
    }
    if (!bb) return null;
    const h = this.hit; h.t = best; h.box = bb; h.nx = bnx; h.ny = bny; h.nz = bnz;
    return h;
  }
  lineOfSight(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 0.01) return true;
    return !this.raycast(ax, ay, az, dx / d, dy / d, dz / d, d - 0.05);
  }
}
