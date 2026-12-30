'use strict';
/* Turns the map into meshes: walls, floors, doors, record players, champagne, sky, and the mansion from outside. */
const FOG = 0x22141f, DUSK = '#e59a86';
const TIDE_Y = [-3.3, -2.6, -2.16, -1.7, -1.2];
const WAINSCOT = { lounge: '#a8523f', studio: '#6a4068', closet: '#c9788a', awards: '#8a2f3a', bedroom: '#3f8088', dining: '#3f5590', cinema: '#8a2a48', gym: '#7a6a90' };
const UVK = { plaster: 0.42, marble: 0.33, brick: 0.5, concrete: 0.36, mosaic: 0.5, checker: 0.33, parquet: 0.5, carpet: 0.42, rubber: 0.6 };

class World {
  constructor(quality) {
    this.q = quality; this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(FOG); this.scene.fog = new THREE.FogExp2(FOG, 0.036);
    this.t = 0; this.doors = {}; this.lamps = []; this.items = {}; this.pickups = []; this.fx = []; this.setStaticLights();
  }
  setStaticLights() {
    for (const w of WINDOWS) { const p = this.windowPos(w); addStatic(p.x + p.nx * 0.5, p.y + 1.9, p.z + p.nz * 0.5, DUSK, 0.5, 7); }
    const at = (id, dx, dy, dz, c, k, r) => { const p = propById[id]; addStatic(p.x + dx, p.y + dy, p.z + dz, c, k, r); };
    at('fireplace', 0.7, 0.5, 0, '#ff7a35', 1.0, 5.5); at('screen', 0, 1.9, -0.8, '#ff7f9a', 0.85, 8.5); at('console', 0, 1.4, 0.5, '#ff8f7a', 0.5, 4); at('vanity', -0.6, 1.4, 0, '#ffd9a0', 0.55, 4.5); at('liftCage', 0, 2.4, 0.4, '#ffe3b8', 0.7, 5.5); at('safe', -0.6, 1.5, 0, '#ffe3b8', 0.6, 4.5); at('bar', 0, 0.9, -0.6, '#ff8f7a', 0.35, 3.6);
    for (const p of PROPS) {
      if (p.type === 'chandelier') addStatic(p.x, p.low ? 2.35 : 3.9, p.z, '#ffcf96', p.low ? 0.6 : 0.62, p.low ? 6.5 : 9.5, false);
      if (p.type === 'trophies') addStatic(p.x, 1.6, p.z + 0.6, '#ffd08a', 0.34, 3.8);
      if (p.type === 'shoes') addStatic(p.x, 1.4, p.z + 0.6, '#ffb9a0', 0.36, 3.8);
      if (p.type === 'hottub') addStatic(p.x, 1.1, p.z, '#5fd6d8', 0.75, 5.5, false);
      if (p.type === 'pipes') for (let i = 0; i < 3; i++) addStatic(p.x - 1.6 + i * 2.6, p.y + 2.1, p.z, '#ffd9b8', 0.4, 3.6);
      if (p.type === 'popcorn') addStatic(p.x + 0.5, 1.5, p.z, '#ffe3b8', 0.4, 3.6);
    }
    addStatic(24 * C, 0.4, 37.6 * C, '#a9b8ff', 0.3, 9); addStatic(27 * C, 0.8, 34 * C, '#c9c4e8', 0.3, 11); for (const [x, z] of [[44, 32], [47, 36], [45.5, 34]]) addStatic(x * C, 20, z * C, '#ff9f8a', 0.42, 10, false);
  }
  windowPos([room, side, a]) {
    const R = roomById[room], [rx, rz, rw, rh] = R.r;
    return { x: side === 'w' ? rx * C : side === 'e' ? (rx + rw) * C : a * C, z: side === 'n' ? rz * C : side === 's' ? (rz + rh) * C : a * C, nx: side === 'w' ? 1 : side === 'e' ? -1 : 0, nz: side === 'n' ? 1 : side === 's' ? -1 : 0, y: R.y };
  }
  /* Generator so the loading bar can move. */
  *build() {
    const n = REGIONS.length + 4; let k = 0;
    for (const R of REGIONS) { this.buildRegion(R); yield ++k / n; }
    this.buildDoors(); this.buildLamps(); yield ++k / n;
    this.buildCovers(); this.buildSky(); this.buildGarageDoor(); this.buildBubbly(); yield ++k / n;
    this.buildLights(); this.vane = new VaneModel(); this.scene.add(this.vane.root); yield ++k / n;
    this.buildParts(); yield 1;
  }

  buildRegion(R) {
    const b = new Geo(), [rx, rz, rw, rh] = R.r, wall = R.wall || 'plaster', tint = new THREE.Color(...R.tint), W0 = [tint.r, tint.g, tint.b];
    const top = (x, z) => floorIn(R, x, z) + R.h, bake = bakeAt(R, false);
    const wains = WAINSCOT[R.id] && _c(WAINSCOT[R.id]), near = (x, z) => {                     // darkness gathered in corners
      let d = 9; const ci = Math.floor(x / C), cj = Math.floor(z / C);
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) if (!regionAtCell(i, j)) d = Math.min(d, Math.hypot(Math.max(0, Math.abs(x - (i + 0.5) * C) - C / 2), Math.max(0, Math.abs(z - (j + 0.5) * C) - C / 2)));
      return lerp(0.5, 1, clamp(d / 0.7, 0, 1)) * (0.88 + 0.24 * pnoise(x * 0.9 + 3, z * 0.9 + 3, 64));
    };
    const flat = (mat, y, x0, z0, s, up, col) => {
      const u = UVK[mat], v = [[x0, z0 + s], [x0 + s, z0 + s], [x0 + s, z0], [x0, z0]].map(p => [p[0], y(p[0], p[1]), p[1]]);
      if (!up) v.reverse();
      b.quad(mat, v[0], v[1], v[2], v[3], v.map(p => [p[0] * u, p[2] * u]), v.map(p => { const a = near(p[0], p[2]); return [col[0] * a, col[1] * a, col[2] * a]; }));
    };
    const rough = wall === 'concrete' || wall === 'brick', ft = R.id === 'bedroom' ? [0.55, 1.5, 1.35] : R.id === 'studio' ? [0.8, 0.9, 1.5] : [1, 1, 1], fl = ft, cl = rough ? 'concrete' : 'plaster', ct = rough ? [0.6, 0.6, 0.62] : [0.80, 0.74, 0.70];
    for (let j = rz; j < rz + rh; j++) for (let i = rx; i < rx + rw; i++) {
      const x = i * C, z = j * C, H = C / 2;
      for (let q = 0; q < 4; q++) {
        const xx = x + (q & 1) * H, zz = z + (q >> 1) * H;
        if (!R.ramp) flat(R.floor, () => R.y, xx, zz, H, true, fl);
        if (!R.open) flat(cl, top, xx, zz, H, false, ct);
      }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const N = regionAtCell(i + dx, j + dz); if (N === R) continue;
        /* edge endpoints, left to right as seen from inside the room */
        const ex = x + (dx > 0 ? C : 0), ez = z + (dz > 0 ? C : 0);
        const A = dx ? [ex, dx > 0 ? z : z + C] : [dz > 0 ? x + C : x, ez], B = dx ? [ex, dx > 0 ? z + C : z] : [dz > 0 ? x : x + C, ez];
        const strip = (y0a, y0b, y1a, y1b, shade) => {
          const u = UVK[wall], along = p => (dx ? p[1] : p[0]);
          const ys = shade ? [0, 0.12, 0.42, 0.8, 1].map(v => v) : [0, 1], hA = y1a - y0a;
          let levels = shade ? [0, Math.min(0.35 / hA, 0.2), Math.min(1.12 / hA, 0.55), 1 - Math.min(0.6 / hA, 0.25), 1] : [0, 1];
          for (let s = 0; s < 2; s++) {
            const p0 = [lerp(A[0], B[0], s / 2), lerp(A[1], B[1], s / 2)], p1 = [lerp(A[0], B[0], (s + 1) / 2), lerp(A[1], B[1], (s + 1) / 2)];
            const ca = near(p0[0] - dx * 0.02 - 0, p0[1] - dz * 0.02), side = (p, e) => { const sx = p[0] - dx * 0.3 + (dx ? 0 : e * 0.1), sz = p[1] - dz * 0.3 + (dx ? e * 0.1 : 0); return regionAt(sx, sz) ? 1 : 0.55; };
            const mott = (p, y) => 0.86 + 0.28 * pnoise(along(p) * 0.8 + (dx ? 9 : 31), y * 1.1 + 7, 64), e0 = Math.sign(along(p0) - along(p1)), c0 = s === 0 ? side(p0, e0) : 1, c1 = s === 1 ? side(p1, -e0) : 1;
            for (let l = 0; l < levels.length - 1; l++) {
              const l0 = levels[l], l1 = levels[l + 1], ya = lerp(y0a, y1a, l0), yb = lerp(y0a, y1a, l1), sa = lerp(y0b, y1b, l0), sb = lerp(y0b, y1b, l1);
              const P0y = [lerp(ya, sa, s / 2), lerp(yb, sb, s / 2)], P1y = [lerp(ya, sa, (s + 1) / 2), lerp(yb, sb, (s + 1) / 2)];
              const ao = [0.5, 0.92, 1, 0.98, 0.6], a0 = shade ? ao[l] : 0.85, a1 = shade ? ao[l + 1] : 0.85, paint = wains && shade && l < 2 ? wains : null;
              const cc = (a, c) => paint ? [paint.r * a * c * 1.25, paint.g * a * c * 1.25, paint.b * a * c * 1.25] : [W0[0] * a * c, W0[1] * a * c, W0[2] * a * c];
              b.quad(wall, [p0[0], P0y[0], p0[1]], [p1[0], P1y[0], p1[1]], [p1[0], P1y[1], p1[1]], [p0[0], P0y[1], p0[1]],
                [[along(p0) * u, P0y[0] * u], [along(p1) * u, P1y[0] * u], [along(p1) * u, P1y[1] * u], [along(p0) * u, P0y[1] * u]], [cc(a0, c0 * mott(p0, P0y[0])), cc(a0, c1 * mott(p1, P1y[0])), cc(a1, c1 * mott(p1, P1y[1])), cc(a1, c0 * mott(p0, P0y[1]))]);
            }
          }
        };
        const fa = floorIn(R, A[0], A[1]), fb = floorIn(R, B[0], B[1]);
        if (!N) { const h = R.low || R.h; strip(fa, fb, fa + h, fb + h, !R.low); }
        else {
          const na = floorIn(N, A[0], A[1]), nb = floorIn(N, B[0], B[1]);
          if (na + N.h < fa + R.h - 0.02) strip(na + N.h, nb + N.h, fa + R.h, fb + R.h, false);
          if (na > fa + 0.02) strip(fa, fb, na, nb, false);
        }
      }
    }
    if (R.ramp) this.steps(b, R);
    this.trim(b, R);
    for (const p of PROPS) if (p.region === R && p.type !== 'buggy') { b.at(p.x, p.y, p.z, p.rot * Math.PI / 2); PROP_BUILD[p.type](b, p); b.pop(); }
    for (const w of WINDOWS) if (w[0] === R.id) this.windowMesh(b, w);
    const isProp = { wood: 1, metal: 1, brass: 1, cloth: 1 }, pb = bakeAt(R, true), G = new THREE.Group();
    for (const k of Object.keys(b.b)) {
      const m = new THREE.Mesh(b.build(k, isProp[k] ? pb : bake), MAT[k]); m.receiveShadow = k !== 'glow'; m.castShadow = k !== 'glow' && k !== 'glass'; G.add(m);
    }
    this.scene.add(G); R.group = G;
  }
  steps(b, R) {
    const [rx, rz, rw, rh] = R.r, z = R.ramp === 'z', len = (z ? rh : rw) * C, wid = (z ? rw : rh) * C, n = Math.round(Math.abs(R.y1 - R.y0) / 0.187), base = Math.min(R.y0, R.y1) - 0.3, posh = R.floor === 'marble';
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, y = lerp(R.y0, R.y1, (i + (R.y1 > R.y0 ? 1 : 0)) / n), a = (z ? rz : rx) * C + t * len, c = ((z ? rx : rz) * C) + wid / 2, d = len / n + 0.02, up = R.y1 > R.y0 ? -1 : 1, edge = a + up * (d / 2 - 0.03);
      z ? b.box(R.floor, wid, y - base, d, c, base, a, '#ffffff', 0.06) : b.box(R.floor, d, y - base, wid, a, base, c, '#ffffff', 0.06);
      const nose = posh ? GOLD : STEEL; z ? b.box('brass', wid, 0.025, 0.05, c, y - 0.015, edge, nose, 0) : b.box('brass', 0.05, 0.025, wid, edge, y - 0.015, c, nose, 0);
      if (posh) z ? b.box('carpet', wid * 0.55, 0.02, d, c, y, a, '#ffffff', 0) : b.box('carpet', d, 0.02, wid * 0.55, a, y, c, '#ffffff', 0);
    }
    const y0 = R.y0 + 0.95, y1 = R.y1 + 0.95;
    if (z) for (const x of [rx * C + 0.07, (rx + rw) * C - 0.07]) b.rod('brass', 0.028, [x, y0, rz * C], [x, y1, (rz + rh) * C], GOLD); else for (const q of [rz * C + 0.07, (rz + rh) * C - 0.07]) b.rod('brass', 0.028, [rx * C, y0, q], [(rx + rw) * C, y1, q], GOLD);
  }
  /* door frames, gilt cornices, the roof edge, neon in the garage */
  trim(b, R) {
    const [rx, rz, rw, rh] = R.r, x0 = rx * C, z0 = rz * C, w = rw * C, h = rh * C, top = R.y + R.h;
    if (R.door) {
      const d = R.door, z = d.ax === 'z', fr = R.y < -1 ? '#6d7682' : CREAM, k = R.y < -1 ? 'metal' : 'wood';
      for (const s of [-1, 1]) z ? b.box(k, 0.2, 2.3, 0.3, d.x + s * 0.6, d.y, d.z, fr) : b.box(k, 0.3, 2.3, 0.2, d.x, d.y, d.z + s * 0.6, fr);
      z ? b.box(k, C, 0.2, 0.3, d.x, d.y + 2.1, d.z, fr) : b.box(k, 0.3, 0.2, C, d.x, d.y + 2.1, d.z, fr); return;
    }
    if (R.ramp || R.id === 'tunnel') return;
    if (R.low) {
      for (const s of [0, 1]) { b.box('marble', w + 0.3, 0.1, 0.34, x0 + w / 2, R.y + R.low, z0 + s * h, '#ffffff'); b.box('marble', 0.34, 0.1, h + 0.3, x0 + s * w, R.y + R.low, z0 + h / 2, '#ffffff'); b.box('glow', w, 0.03, 0.03, x0 + w / 2, R.y + 0.05, z0 + s * h + (s ? -0.03 : 0.03), '#ff8f7a', 0); b.box('glow', 0.03, 0.03, h, x0 + s * w + (s ? -0.03 : 0.03), R.y + 0.05, z0 + h / 2, '#ff8f7a', 0); }
      const lx = (LINK.b[0] + 0.5) * C, lz = (LINK.b[1] + 0.5) * C + 0.6; b.box('marble', 1.6, 2.6, 0.24, lx, R.y, lz + 0.25, '#ffffff'); b.box('brass', 1.1, 2.1, 0.06, lx, R.y, lz + 0.1, GOLD); b.box('brass', 0.03, 2.0, 0.07, lx, R.y + 0.03, lz + 0.1, INK, 0); star(b, lx, R.y + 2.36, lz + 0.1, 0.16, GOLD);
      const arch = i => { const a = Math.PI * i / 12; return [45.5 * C + Math.cos(a) * 3.6, R.y + 0.2 + Math.sin(a) * 4.2, 30.5 * C]; }; for (let i = 0; i < 12; i++) { b.rod('metal', 0.06, arch(i), arch(i + 1), STEEL, 6); b.ball('glow', 0.09, ...arch(i + 0.5), i % 2 ? '#ffe3b8' : '#ff8f7a', 1, 1, 1, 8); } return;
    }
    if (R.y < -1) {
      for (let x = x0 + C * 2; x < x0 + w - 1; x += C * 4) { b.box('metal', 0.2, 0.3, h, x, top - 0.3, z0 + h / 2, '#6d7682'); if (R.id === 'garage') b.box('glow', 0.06, 0.03, h * 0.7, x + 0.5, top - 0.05, z0 + h / 2, '#8a8fd6', 0); }
      if (R.id === 'garage') for (const [i, x] of [[0, 23], [1, 26.5], [2, 29.8]]) for (const s of [-1, 1]) b.box('cloth', 0.08, 0.006, 5, (x + s * 1.0) * C, R.y + 0.004, 36.6 * C, i ? CREAM : GOLD, 0); return;
    }
    for (const s of [0, 1]) { const e = s ? -0.05 : 0.05; b.box('brass', w, 0.12, 0.1, x0 + w / 2, top - 0.12, z0 + s * h + e, GOLD); b.box('brass', 0.1, 0.12, h, x0 + s * w + e, top - 0.12, z0 + h / 2, GOLD); }
    if (R.id === 'atrium') { for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const x = x0 + w * (0.22 + i * 0.28), z = z0 + h * (0.3 + j * 0.4); b.box('glow', 3.0, 0.02, 3.2, x, top - 0.03, z, '#5a3448', 0); for (const q of [-0.75, 0, 0.75]) b.box('brass', 0.06, 0.06, 3.2, x + q, top - 0.08, z, GOLD); } b.cyl('brass', 2.35, 2.35, 0.012, 22 * C, 0.002, 13.4 * C, GOLD, 44); b.cyl('marble', 2.2, 2.2, 0.016, 22 * C, 0.002, 13.4 * C, '#e8b8a8', 44); }
  }
  windowMesh(b, w) {
    const p = this.windowPos(w); b.at(p.x, p.y, p.z, Math.atan2(p.nx, p.nz)); const y = 0.7; b.box('wood', 1.5, 1.86, 0.06, 0, y, 0.01, CREAM); b.box('glow', 1.32, 0.6, 0.01, 0, y + 1.14, 0.045, '#8a4a5e', 0); b.box('glow', 1.32, 0.56, 0.01, 0, y + 0.6, 0.045, '#c9705f', 0); b.box('glow', 1.32, 0.52, 0.01, 0, y + 0.09, 0.045, '#3a2440', 0); for (const x of [-0.33, 0.33]) b.box('wood', 0.04, 1.7, 0.05, x, y + 0.08, 0.05, CREAM); b.rod('brass', 0.022, [-1.0, y + 2.0, 0.12], [1.0, y + 2.0, 0.12], GOLD); for (const x of [-0.86, 0.86]) b.at(x, y + 0.98, 0.1).mesh('cloth', wavy(0.42, 2.0), ROSE, 1, 2).pop(); b.pop();
  }

  buildDoors() {
    for (const d of DOORS) {
      const b = new Geo(), z = d.ax === 'z', low = d.y < -1, big = d.lock, col = d.lock === 'key' ? '#7d8794' : low ? '#c9604f' : d.lock ? GOLD : CREAM, m = low || d.lock ? 'metal' : 'wood';
      b.box(m, 1.0, 2.08, 0.05, 0.5, 0.01, 0, col, 0.02); for (const s of [-1, 1]) { for (const [y, h] of [[0.16, 0.7], [1.0, 0.95]]) { b.box(low || big ? 'metal' : 'brass', 0.76, h, 0.012, 0.5, y, s * 0.03, low || big ? col : GOLD, 0.1); b.box(m, 0.7, h - 0.06, 0.016, 0.5, y + 0.03, s * 0.031, col, 0.04); } b.at(0.91, 1.04, s * 0.07, 0, Math.PI / 2).mesh('brass', new THREE.CylinderGeometry(0.03, 0.036, 0.07, 14), low ? STEEL : GOLD).pop(); if (d.lock === 'key') b.at(0.5, 1.4, s * 0.06).mesh('brass', new THREE.TorusGeometry(0.17, 0.022, 8, 24), GOLD).pop(); else if (!low && !d.lock) star(b, 0.5, 1.5, s * 0.045, 0.11, GOLD); }
      if (d.lock === 'code') for (let i = 0; i < 3; i++) b.box('metal', 0.2, 0.2, 0.02, 0.25 + i * 0.25, 1.36, -0.05, INK, 0);
      const amb = d.region.amb, g = b.group((x, y, zz, nx, ny, nz, o) => { o[0] = amb[0] * 1.5; o[1] = amb[1] * 1.5; o[2] = amb[2] * 1.5; });
      g.position.set(z ? d.x - 0.5 : d.x, d.y, z ? d.z : d.z + 0.5); g.rotation.y = z ? 0 : Math.PI / 2; this.scene.add(g);
      this.doors[d.id] = { d, g, a: 0, open: false, dir: 1, locked: !!d.lock, base: g.rotation.y };
      if (d.sign) { const t = signTexture(d.sign[2]), q = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.21), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.22 })); q.position.set(d.x + d.sign[0] * (C / 2 + 0.02), d.y + 2.46, d.z + d.sign[1] * (C / 2 + 0.02)); q.rotation.y = Math.atan2(d.sign[0], d.sign[1]); this.scene.add(q); }
    }
  }
  /* record players on gilt shelves */
  buildLamps() {
    for (const L of LAMPS) {
      const b = new Geo(); b.box('marble', 0.56, 0.04, 0.42, 0, -0.2, 0, '#ffffff'); for (const x of [-0.2, 0.2]) b.rod('brass', 0.016, [x, -0.2, 0.12], [x, -0.42, -0.18], GOLD); b.box('wood', 0.44, 0.09, 0.34, 0, -0.16, 0, '#8f3f52'); b.rod('brass', 0.008, [0.17, -0.04, -0.1], [0.08, -0.035, 0.06], STEEL, 6); b.cyl('brass', 0.02, 0.02, 0.04, 0.17, -0.07, -0.1, STEEL, 8);
      b.lathe('brass', [[0.015, 0], [0.03, 0.09], [0.08, 0.17], [0.19, 0.25]], 0, 0, 0, GOLD, 18); const g = b.group(null, false); g.position.set(L.x, L.y, L.z); g.rotation.y = Math.atan2(L.nx, L.nz); this.scene.add(g); const R = roomById[L.room]; g.traverse(o => { if (o.isMesh && o.geometry.attributes.bake) { const a = o.geometry.attributes.bake; for (let i = 0; i < a.count; i++) a.setXYZ(i, R.amb[0] * 1.6, R.amb[1] * 1.6, R.amb[2] * 1.6); } });
      const horn = g.children.find(o => o.matKey === 'brass'); const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.008, 26), new THREE.MeshStandardMaterial({ color: 0x1d1420, roughness: 0.3 })); disc.position.set(-0.04, -0.06, 0.02); const lab = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.004, 0.03), new THREE.MeshBasicMaterial({ color: 0xff6a55 })); lab.position.y = 0.006; disc.add(lab); g.add(disc);
      const halo = glowSprite(1.3, 0xff6fae, 0.55); halo.position.set(0, 0.15, 0.12); g.add(halo); this.lamps.push({ L, g, flame: disc, halo, on: false, k: 0 });
    }
  }
  /* three record covers over the atrium: the lift code, left to right */
  buildCovers() {
    const S = this.scene, z = 8 * C + 0.12, b = new Geo(); this.covers = [0, 1, 2].map(i => { const x = (18.4 + i * 3.6) * C; b.box('brass', 2.36, 2.36, 0.08, x, 3.2, z - 0.05, GOLD); b.box('brass', 0.5, 0.05, 0.3, x, 5.72, z + 0.12, GOLD); b.box('glow', 0.44, 0.02, 0.24, x, 5.7, z + 0.12, '#ffe3b8', 0); const m = new THREE.Mesh(new THREE.PlaneGeometry(2.14, 2.14), new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.16 })); m.position.set(x, 4.38, z); S.add(m); return m; }); S.add(b.group(bakeAt(roomById.atrium, false), false));
  }
  setCode(code) { this.covers.forEach((m, i) => { const t = new THREE.CanvasTexture(coverCanvas(code[i])); t.encoding = THREE.sRGBEncoding; if (m.material.map) m.material.map.dispose(); m.material.map = m.material.emissiveMap = t; m.material.needsUpdate = true; }); }
  buildSky() {
    const S = this.scene, cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024; const x = cv.getContext('2d'); x.scale(4, 4); const gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#2a1838'); gr.addColorStop(0.3, '#6a3352'); gr.addColorStop(0.44, '#d4705c'); gr.addColorStop(0.5, '#ffb27a'); gr.addColorStop(0.505, '#2a1a30'); gr.addColorStop(1, '#1a1020'); x.fillStyle = gr; x.fillRect(0, 0, 512, 256); for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(255,240,220,${0.2 + hash2(i, 3) * 0.6})`; x.fillRect(hash2(i, 1) * 512, hash2(i, 2) * 80, 0.4, 0.4); } for (let i = 0; i < 1500; i++) { x.fillStyle = ['#ffcf8a', '#ff9a6a', '#ffe9c4', '#ff7f8f'][i % 4]; x.globalAlpha = 0.35 + hash2(i, 6) * 0.6; x.fillRect(hash2(i, 4) * 512, 130 + Math.pow(hash2(i, 5), 2.2) * 34, 0.55, 0.4); } x.globalAlpha = 1;
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; this.dome = new THREE.Mesh(new THREE.SphereGeometry(70, 28, 18), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, depthWrite: false })); this.dome.renderOrder = -10; S.add(this.dome);
  }
  buildGarageDoor() {
    const x = 24 * C, z = 40 * C, cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#6a3352'); g.addColorStop(0.5, '#ff9f74'); g.addColorStop(0.56, '#3a2440'); g.addColorStop(1, '#2a1a30'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); c.fillStyle = '#c9a08a'; c.beginPath(); c.moveTo(56, 72); c.lineTo(72, 72); c.lineTo(112, 128); c.lineTo(16, 128); c.fill();
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; const out = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.9), new THREE.MeshBasicMaterial({ map: t })); out.rotation.y = Math.PI; out.position.set(x, -2.8 + 1.45, z - 0.03); this.scene.add(out);
    const b = new Geo(), bake = bakeAt(roomById.garage, false); b.at(x, 0.12, z - 0.1, Math.PI); for (let i = 0; i < 12; i++) b.box('metal', 3.6, 0.225, 0.06, 0, -2.9 + i * 0.242, 0, i % 4 === 1 ? CORAL : '#c4cad4', 0.04); b.pop(); this.garageDoor = b.group(bake); this.scene.add(this.garageDoor); for (const m of this.garageDoor.children) m.geometry.translate(0, -0.12, 0); this.garageDoor.position.y = 0.12;
    const f = new Geo(); for (const s of [-1.9, 1.9]) f.box('metal', 0.2, 3.1, 0.2, x + s, -2.8, z - 0.1, CORAL); f.box('metal', 4.0, 0.34, 0.3, x, 0.12, z - 0.14, CORAL); this.scene.add(f.group(bake));
  }
  buildBubbly() {
    const n = this.waterN = paintTexture(this.q.low ? 128 : 256, 1.8, (u, v, o) => { o[0] = o[1] = o[2] = 1; o[3] = fbm(u, v, 6, 4); }).normal; n.repeat.set(12, 5); const w = 40 * C, d = 14 * C;
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: 0xf0b45e, roughness: 0.08, metalness: 0.15, normalMap: n, transparent: true, opacity: 0.66, emissive: 0x7a4a1c, emissiveIntensity: 0.32 })); this.water.rotation.x = -Math.PI / 2; this.water.position.set(21 * C, TIDE_Y[0], 34.5 * C); this.water.receiveShadow = true; this.scene.add(this.water); this.waterY = TIDE_Y[0];
    const m = this.bubN = this.q.low ? 200 : 420, p = new Float32Array(m * 3); this.bub = []; for (let i = 0; i < m; i++) this.bub.push([Math.random() * 12 - 6, Math.random(), Math.random() * 12 - 6]); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.fizz = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffe3c4, size: 0.035, transparent: true, opacity: 0.75, depthWrite: false })); this.fizz.frustumCulled = false; this.scene.add(this.fizz);
  }
  buildLights() {
    const S = this.scene, low = this.q.low;
    this.hemi = new THREE.HemisphereLight(0xd9b4c0, 0x4a3038, 0.24); S.add(this.hemi);
    /* his follow-spot: the only light that casts shadows on every setting */
    const s = this.beam = new THREE.SpotLight(0xffffff, 3.2, 19, 0.5, 0.45, 1.1); s.castShadow = true; s.shadow.mapSize.set(low ? 512 : 1024, low ? 512 : 1024); s.shadow.camera.near = 0.45; s.shadow.camera.far = 19; s.shadow.bias = -0.002; s.shadow.normalBias = 0.03; S.add(s); S.add(s.target);
    const t = this.torch = new THREE.SpotLight(0xf2ecff, 0, 15, 0.56, 0.75, 1.2); if (this.q.high) { t.castShadow = true; t.shadow.mapSize.set(1024, 1024); t.shadow.camera.near = 0.3; t.shadow.camera.far = 13; t.shadow.bias = -0.002; t.shadow.normalBias = 0.03; } S.add(t); S.add(t.target);
    this.spill = new THREE.PointLight(0xe8c4c0, 0.12, 3.6, 1.5); S.add(this.spill);
    this.pool = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xff6fae, 0, 8, 1.4); S.add(l); return l; });
    /* the visible shaft */
    const g = new THREE.CylinderGeometry(1, 0.02, 1, 40, 10, true); g.translate(0, 0.5, 0); g.rotateX(Math.PI / 2);
    this.shaft = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { col: { value: new THREE.Color(1, 1, 1) }, k: { value: 0.3 }, len: { value: 10 }, t: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float vz; varying vec3 vn, vv, vw; void main(){ vz = position.z; vec4 w = modelMatrix * vec4(position,1.); vw = w.xyz; vec4 p = viewMatrix * w; vn = normalize(normalMatrix * normal); vv = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 col; uniform float k, len, t; varying float vz; varying vec3 vn, vv, vw; void main(){ float e = pow(abs(dot(normalize(vn), normalize(vv))), 1.6); float f = pow(1. - vz, 1.7) * (1. / (1. + vz * len * .22)); float n = .75 + .25 * sin(vw.x * 2.1 + t * .7 + sin(vw.y * 3. + t)) * sin(vw.z * 1.7 - t * .5); gl_FragColor = vec4(col * k * e * f * n, 1.); }'
    })); this.shaft.renderOrder = 5; S.add(this.shaft);
  }
  /* Parts fitted during play: the broadcast desk, the buggy, plus broken glass and thrown cameras. */
  buildParts() {
    const S = this.scene, L = propById.desk, B = propById.buggy; this.parts = {};
    const put = (k, x, y, z, rx = 0, ry = 0, rz = 0) => { const g = itemMesh(k); g.position.set(x, y, z); g.rotation.set(rx, ry, rz); g.visible = false; S.add(g); this.parts[k] = g; };
    put('tape', L.x + 0.5, L.y + 1.07, L.z + 0.2, 0.35, Math.PI, 0); put('aerial', L.x - 0.75, L.y + 2.25, L.z + 0.4, 0, 0.6, 0); put('battery', B.x, B.y + 0.8, B.z - 0.85); put('wheel', B.x - 0.3, B.y + 1.05, B.z + 0.4, 1.0, Math.PI, 0);
    const bb = new Geo(); PROP_BUILD.buggy(bb, B); const ba = bakeAt(roomById.garage, true); this.buggy = bb.group((x, y, z, nx, ny, nz, o) => ba(x + B.x, y + B.y, z + B.z, nx, ny, nz, o)); this.buggy.position.set(B.x, B.y, B.z); S.add(this.buggy); this.afloat = 0;
    this.pilot = glowSprite(0.6, 0xff4d38, 0.7); const g = propById.generator; this.pilot.position.set(g.x - 0.68, g.y + 1.1, g.z - 0.5); S.add(this.pilot); this.shards = [];
    /* your phone, held up as a torch */
    this.torchModel = new THREE.Group(); const b = new Geo(); b.at(0, 0, 0, 0.12, 0.1, 0.05).box('metal', 0.074, 0.15, 0.011, 0, -0.03, 0, '#e8dccb', 0).box('metal', 0.066, 0.13, 0.002, 0, -0.02, 0.006, '#2a2028', 0).box('glow', 0.054, 0.05, 0.001, 0, 0.03, 0.0075, '#ff8f7a', 0).box('glow', 0.054, 0.014, 0.001, 0, 0.006, 0.0075, '#ffe3b8', 0).pop();
    b.ball('cloth', 0.036, 0.022, -0.052, -0.014, '#a9745a', 1.05, 1.15, 0.8, 14); for (let i = 0; i < 4; i++) b.rod('cloth', 0.0088, [0.034, -0.045 + i * 0.019, -0.012], [-0.03, -0.04 + i * 0.019, -0.014], '#a9745a', 8); b.rod('cloth', 0.0105, [0.03, -0.05, 0.004], [0.031, 0.012, 0.013], '#a9745a', 8); b.rod('cloth', 0.031, [0.03, -0.07, -0.005], [0.085, -0.24, 0.1], '#3d6f8f', 14); this.torchModel.add(b.group(null, false));
    this.torchModel.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); if (o.matKey !== 'glow') withBake(o.material); o.material.transparent = true; o.material.fog = false; o.renderOrder = 50; const a = o.geometry.attributes.bake; for (let i = 0; i < a.count; i++) a.setXYZ(i, 0.12, 0.1, 0.1); } });
    const first = this.torchModel.children[0].children[0]; first.renderOrder = 49; first.onBeforeRender = q => q.clearDepth(); this.torchGlow = glowSprite(0.2, 0xffffff, 0.8); this.torchGlow.position.set(0, 0.03, -0.03); this.torchGlow.renderOrder = 48; this.torchModel.add(this.torchGlow);
  }
  addShard(x, z) {
    const b = new Geo(); for (let i = 0; i < 12; i++) b.at((hash2(i, x * 9 | 0) - 0.5) * 0.8, 0.008, (hash2(i, z * 9 | 0) - 0.5) * 0.8, i, 0.1).box('brass', 0.05 + hash2(i, 3) * 0.05, 0.006, 0.03, 0, 0, 0, '#ff9f8f').pop();
    const g = b.group(null, false), y = floorAt(x, z); g.position.set(x, y, z); this.scene.add(g); const s = { x, z, g }; this.shards.push(s); return s;
  }
  clearDynamic() { this.shards.forEach(s => this.scene.remove(s.g)); this.shards = []; Object.values(this.items).forEach(g => this.scene.remove(g)); this.items = {}; this.pickups.forEach(p => this.scene.remove(p.g)); this.pickups = []; this.fx.forEach(f => this.scene.remove(f.g)); this.fx = []; }
  addItem(kind, x, y, z, ry = 0) { const g = itemMesh(kind); g.position.set(x, y, z); g.rotation.y = ry; const s = glowSprite(0.5, kind === 'note' ? 0xfff3df : 0xffd98a, 0.3); s.position.y = 0.06; g.add(s); g.userData.glint = s; this.scene.add(g); return g; }

  update(dt, cam, P_, H, S) {
    this.t += dt; const t = this.t, drop = S && S.horn > HORN.every - HORN.len, beat = Math.pow(1 - ((S ? S.horn : 0) * 2.0833 % 1), 2.2);
    for (const k in this.doors) { const o = this.doors[k]; o.a = clamp(o.a + (o.open ? dt : -dt) * 2.6, 0, 1); o.g.rotation.y = o.base + smooth(o.a) * 1.75 * o.dir; }
    for (const l of this.lamps) { l.k = damp(l.k, l.on ? 1 : 0, 8, dt); l.flame.rotation.y -= dt * 3.5 * l.k; l.halo.material.opacity = 0.55 * l.k * (0.75 + 0.25 * Math.sin(t * 9)); }
    /* the drop: the whole house pulses */
    this.hemi.intensity = 0.24 + (drop && !UI.calm ? beat * 0.5 : 0); this.hemi.color.setHex(drop && !UI.calm ? (Math.floor(S.horn * 2.0833) % 2 ? 0xff8f9f : 0xffc98a) : 0xd9b4c0);
    const lit = this.lamps.filter(l => l.k > 0.03).map(l => ({ x: l.L.x + l.L.nx * 0.3, y: l.L.y + 0.25, z: l.L.z + l.L.nz * 0.3, k: 1.3 * l.k * (0.8 + 0.2 * Math.sin(t * 9 + l.L.i * 3)), c: 0xff6fae, r: 8 }));
    for (const f of this.fx) if (f.light) lit.push({ x: f.g.position.x, y: f.g.position.y + 0.35, z: f.g.position.z, k: f.light, c: f.col, r: 12 });
    if (S && S.power) { const g = propById.generator, d = propById.desk; lit.push({ x: g.x - 0.6, y: g.y + 1.6, z: g.z - 0.8, k: 0.5, c: 0xffc58a, r: 6 }, { x: d.x, y: d.y + 2, z: d.z + 0.8, k: 0.8, c: 0xffc58a, r: 8 }); }
    lit.sort((a, b) => Math.hypot(a.x - cam.x, a.y - cam.y, a.z - cam.z) - Math.hypot(b.x - cam.x, b.y - cam.y, b.z - cam.z)); this.pool.forEach((p, i) => { const l = lit[i]; if (!l) { p.intensity = 0; return; } p.position.set(l.x, l.y, l.z); p.color.setHex(l.c); p.distance = l.r; p.intensity = l.k; });
    /* champagne */
    this.waterY = damp(this.waterY, TIDE_Y[S ? Math.min(S.tide, 4) : 0], 0.6, dt); this.water.position.y = this.waterY + Math.sin(t * 0.9) * 0.012; this.water.visible = this.waterY > -2.85; this.waterN.offset.set(t * 0.02, t * 0.013); this.fizz.visible = this.water.visible && cam.y < 0.6;
    if (this.fizz.visible) { const a = this.fizz.geometry.attributes.position, dep = this.waterY + 2.8; for (let i = 0; i < this.bubN; i++) { const p = this.bub[i]; p[1] += dt * (0.3 + (i % 5) * 0.06) / Math.max(0.3, dep); if (p[1] > 1.12) p[1] -= 1.12; const x = cam.x + p[0], z = cam.z + p[2], R = regionAt(x, z), ok = R && R.y < -1; a.setXYZ(i, x + Math.sin(t * 3 + i) * 0.015, ok ? -2.8 + p[1] * dep : -90, z); } a.needsUpdate = true; }
    const B = propById.buggy; this.afloat = Math.max(0, this.waterY - B.y - 0.62); const by = B.y + this.afloat + (this.afloat > 0.02 ? Math.sin(t * 1.1) * 0.025 : 0); this.buggy.position.y = by; this.buggy.rotation.z = this.afloat > 0.02 ? Math.sin(t * 0.8) * 0.02 : 0; this.parts.battery.position.y = by + 0.8; this.parts.wheel.position.y = by + 1.05;
    if (S) this.garageDoor.scale.y = lerp(1, 0.07, S.hoist);
    const R = regionAt(cam.x, cam.z); this.dome.position.set(cam.x, cam.y, cam.z); this.dome.visible = !!(R && R.open); this.pilot.material.color.setHex(S && S.power ? 0x7dffb0 : 0xff4d38);
    for (const k in this.items) { const g = this.items[k]; if (g.userData.glint) g.userData.glint.material.opacity = 0.16 + 0.14 * Math.sin(t * 2.4 + g.position.x); }
  }
}

/* ---- the mansion from the drive: title screen and endings ---------------- */
class Exterior {
  constructor() {
    const S = this.scene = new THREE.Scene(); S.background = new THREE.Color(0x6a3352); S.fog = new THREE.FogExp2(0xb8604f, 0.0032); this.t = 0;
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const x = cv.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 512); [[0, '#2a1840'], [0.24, '#5a2c54'], [0.38, '#b5535a'], [0.46, '#f08a62'], [0.5, '#ffc68a'], [0.502, '#c9705f'], [1, '#3a2038']].forEach(c => gr.addColorStop(c[0], c[1])); x.fillStyle = gr; x.fillRect(0, 0, 1024, 512); for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(255,${150 + hash2(i, 1) * 60},130,${0.06 + hash2(i, 2) * 0.12})`; x.beginPath(); x.ellipse(hash2(i, 3) * 1024, 165 + hash2(i, 4) * 75, 60 + hash2(i, 5) * 150, 3 + hash2(i, 6) * 6, 0, 0, TAU); x.fill(); } for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(255,245,225,${0.2 + hash2(i, 9) * 0.7})`; x.fillRect(hash2(i, 7) * 1024, hash2(i, 8) * 130, 1.5, 1.5); }
    const st = new THREE.CanvasTexture(cv); st.encoding = THREE.sRGBEncoding; S.add(new THREE.Mesh(new THREE.SphereGeometry(330, 36, 20), new THREE.MeshBasicMaterial({ map: st, side: THREE.BackSide, fog: false, depthWrite: false })));
    const b = new Geo(), WH = '#f6e6d6', win = (w, h, X, y, z) => { b.box('glow', w, h, 0.06, X, y, z, '#ffcf8a', 0.18); const n = Math.max(1, Math.round(w / 1.6)); for (let i = 0; i <= n; i++) b.box('metal', 0.1, h, 0.14, X - w / 2 + i * w / n, y, z, INK, 0); };
    /* hill and lawn */ const hill = new THREE.PlaneGeometry(320, 200, 60, 40), hp = hill.attributes.position; for (let i = 0; i < hp.count; i++) { const X = hp.getX(i), Y = hp.getY(i), d = Math.hypot(X * 0.8, Y); hp.setZ(i, 7 * Math.exp(-((Math.max(0, d - 34) / 26) ** 2)) - 7 + (fbm(X * 0.01 + 3, Y * 0.01 + 3, 8, 3) - 0.5) * clamp((d - 40) / 30, 0, 1) * 9); } hill.rotateX(-Math.PI / 2); hill.computeVertexNormals(); b.mesh('cloth', hill, '#465f3a', 60, 40, 0);
    /* house: stacked white slabs */ b.box('cloth', 46, 0.8, 26, 0, 0, 0, WH); b.box('cloth', 40, 5.4, 17, 0, 0.8, -3, WH); b.box('cloth', 44, 0.8, 21, 0, 6.2, -2, WH); b.box('cloth', 24, 5, 14, -7, 7, -4, WH); b.box('cloth', 28, 0.7, 18, -7, 12, -3, WH); b.box('cloth', 11, 4.4, 11, 14, 7, -4, '#e9b9a4'); b.box('cloth', 13, 0.6, 14, 14, 11.4, -3, WH);
    win(15, 4.2, -9.5, 1.2, 5.55); win(9, 4.2, 12, 1.2, 5.55); win(20, 3.6, -7, 7.7, 3.05); win(7.6, 3, 14, 7.6, 1.55); b.box('wood', 3.4, 4.5, 0.2, 2.4, 0.8, 5.6, CORAL); star(b, 2.4, 3.6, 5.8, 0.7, GOLD); for (const X of [-20, -13.3, -6.6, 6.8, 13.4, 20]) b.cyl('marble', 0.35, 0.42, 5.4, X, 0.8, 7.6, '#ffffff', 16); for (const y of [6.62, 12.36]) b.box('glow', y > 7 ? 27.6 : 43.6, 0.12, 0.1, y > 7 ? -7 : 0, y, y > 7 ? 6.05 : 8.55, '#ff8f7a', 0);
    /* roof stage */ for (let i = 0; i < 16; i++) { const p = k => { const a = Math.PI * k / 16; return [14 + Math.cos(a) * 5, 12 + Math.sin(a) * 5, -2]; }; b.rod('metal', 0.12, p(i), p(i + 1), INK, 6); b.ball('glow', 0.24, ...p(i + 0.5), i % 2 ? '#ffe3b8' : '#ff8f7a', 1, 1, 1, 8); }
    /* pool */ b.box('marble', 21, 0.3, 11, -11, 0.7, 18, '#ffffff'); b.box('glow', 19, 0.05, 9, -11, 0.99, 18, '#4fc4c9', 0); for (let i = 0; i < 4; i++) { b.at(-18 + i * 4.6, 1, 11.7, 0, -0.1).box('cloth', 1.3, 0.25, 2.6, 0, 0.2, 0, i % 2 ? CORAL : CREAM).pop(); }
    /* drive */ b.at(9, 0.86, 26).box('concrete', 7, 0.04, 38, 0, 0, 0, '#d9a894').pop(); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { b.cyl('metal', 0.07, 0.09, 1.1, 9 + s * 4.1, 0.6, 13 + i * 5.5, INK, 8); b.ball('glow', 0.24, 9 + s * 4.1, 1.85, 13 + i * 5.5, '#ffe3b8', 1, 1, 1, 10); }
    const palm = (X, z, h, q) => { let p0 = [X, -0.5, z]; for (let i = 1; i <= 7; i++) { const t = i / 7, p1 = [X + Math.sin(t * 1.3) * q, h * t, z]; b.rod('wood', 0.32 - t * 0.13, p0, p1, WOOD, 8); p0 = p1; } for (let i = 0; i < 13; i++) { const a = i * 2.4, L = 4.2, g = new THREE.PlaneGeometry(0.95, L, 2, 8), gp = g.attributes.position; for (let k = 0; k < gp.count; k++) { const t = gp.getY(k) / L + 0.5, w = Math.sin(Math.PI * clamp(t * 0.9 + 0.08, 0, 1)), e = gp.getX(k); gp.setXYZ(k, e * w, (0.9 + (i % 3) * 0.5) * t - 3.6 * t * t - Math.abs(e) * 0.5, t * L); } g.computeVertexNormals(); b.at(p0[0], p0[1], p0[2], a).mesh('cloth', g, '#3b6246', 1, 3, 0.2).pop(); } };
    palm(-27, 10, 14, 1.4); palm(26, 9, 16, -1.6); palm(20.5, 17, 11, 1.2); palm(-31, -4, 17, -1); palm(31, -6, 13, 1.4); palm(-24, 23, 9, 0.8);
    /* himself, in gold, twelve metres tall */ b.at(17.5, 0.3, 15, -0.35); b.m.scale(new THREE.Vector3(2.3, 2.3, 2.3)); PROP_BUILD.statue(b); b.pop();
    this.grp = b.group((X, y, z, nx, ny, nz, o) => { const m = Math.max(0, nx * -0.35 + ny * 0.3 + nz * 0.15 + 0.2), sun = Math.max(0, nx * -0.75 + ny * 0.25 - nz * 0.5), k = 0.2 + m * 0.52; o[0] = k * 0.98 + sun * 0.75; o[1] = k * 0.62 + sun * 0.32; o[2] = k * 0.76 + sun * 0.2; }, false); S.add(this.grp); S.add(new THREE.HemisphereLight(0xffb8a0, 0x4a2a40, 0.35)); const sun = new THREE.DirectionalLight(0xffa070, 0.7); sun.position.set(-90, 22, -60); S.add(sun); for (const [X, y, z, c, k] of [[-9, 3, 9, 0xffc98a, 1.2], [20, 3, 34, 0xffd9a0, 2.2], [-11, 2, 18, 0x5fd6d8, 0.9]]) { const l = new THREE.PointLight(c, k, 26, 1.4); l.position.set(X, y, z); S.add(l); }
    const sg = glowSprite(150, 0xffb27a, 0.55); sg.position.set(-190, 14, -210); S.add(sg);
    /* searchlights */ this.spots = [[14, 13, -2, 0], [-16, 12.5, -4, 2.1], [2, 12.5, -8, 4.2]].map(([X, y, z, ph]) => { const g = new THREE.CylinderGeometry(5.5, 0.5, 110, 26, 1, true); g.translate(0, 55, 0); g.rotateX(Math.PI / 2); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { col: { value: new THREE.Color(0xffe9d0) }, k: { value: 0.4 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float vz; varying vec3 vn, vv; void main(){ vz = position.z / 110.; vec4 p = modelViewMatrix * vec4(position,1.); vn = normalize(normalMatrix * normal); vv = normalize(-p.xyz); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform vec3 col; uniform float k; varying float vz; varying vec3 vn, vv; void main(){ float e = pow(abs(dot(normalize(vn), normalize(vv))), 2.); gl_FragColor = vec4(col * k * e * pow(1. - vz, 1.5), 1.); }' })); m.position.set(X, y, z); m.userData.ph = ph; S.add(m); return m; });
    /* fireworks */ const n = 360, fp = new Float32Array(n * 3), fc = new Float32Array(n * 3); this.fw = { n, v: [], g: new THREE.BufferGeometry() }; for (let i = 0; i < n; i++) { const a = Math.random() * TAU, e = Math.acos(Math.random() * 2 - 1), c = _c(['#ffd45e', '#ff3f7a', '#5fd6d8', '#fff3df'][(i / 90) | 0]); this.fw.v.push([Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a), 0.7 + Math.random() * 0.3]); fc.set([c.r, c.g, c.b], i * 3); } this.fw.g.setAttribute('position', new THREE.BufferAttribute(fp, 3)); this.fw.g.setAttribute('color', new THREE.BufferAttribute(fc, 3)); this.fire = new THREE.Points(this.fw.g, new THREE.PointsMaterial({ size: 0.9, vertexColors: true, transparent: true, depthWrite: false, fog: false })); this.fire.frustumCulled = false; S.add(this.fire); this.mode = 'title';
  }
  set(mode) { this.mode = mode; this.t = 0; }
  update(dt, cam, aspect) {
    this.t += dt; const t = this.t, m = this.mode, wide = clamp((aspect - 0.6) / 1.2, 0, 1);
    this.spots.forEach((s, i) => { const q = s.userData.ph; if (m === 'over') s.rotation.set(-1.2 + Math.sin(t * 0.3 + q) * 0.05, q, 0, 'YXZ'); else s.rotation.set(-0.95 + Math.sin(t * 0.37 + q) * 0.28, t * 0.22 * (i % 2 ? -1 : 1) + q, 0, 'YXZ'); s.material.uniforms.col.value.setHex(m === 'over' ? 0xff4d74 : 0xffe9d0); s.material.uniforms.k.value = m === 'away' ? 0.22 : 0.36; });
    this.fire.visible = m === 'lit'; if (m === 'lit') { const a = this.fw.g.attributes.position; for (let i = 0; i < this.fw.n; i++) { const q = (i / 90) | 0, u = (t * 0.45 + q * 0.27) % 1, sd = Math.floor(t * 0.45 + q * 0.27) + q * 7, v = this.fw.v[i], r = 13 * (1 - Math.pow(1 - u, 3)) * v[3]; a.setXYZ(i, -14 + hash2(sd, 1) * 46 + v[0] * r, 27 + hash2(sd, 2) * 12 + v[1] * r - u * u * 7, -22 + v[2] * r); } a.needsUpdate = true; this.fire.material.opacity = 0.9; this.fire.material.size = 1.05; }
    let px = lerp(14, -10, wide), pz = lerp(104, 72, wide), py = lerp(9, 6.4, wide), lx = lerp(12, -15, wide), ly = lerp(-7, 10.5, wide); if (m === 'away') pz += Math.min(t * 3, 60); if (m === 'over') pz -= Math.min(t * 0.9, 9); cam.position.set(px + Math.sin(t * 0.11) * 2, py + Math.sin(t * 0.17) * 0.3, pz); cam.lookAt(lx, ly, 0);
  }
}
