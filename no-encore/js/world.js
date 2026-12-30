'use strict';
/* Turns the map into meshes: walls, floors, doors, record players, statues, and the mansion from outside. */
const FOG = 0x0d070d, WARM = '#ffb063', MOONL = '#7f9be8';
const WAINSCOT = { lounge: '#8a4630', studio: '#6a4270', closet: '#a86068', awards: '#7a2430', bedroom: '#357580', dining: '#3c5290', cinema: '#7a2038', gym: '#75609a' };
const UVK = { plaster: 0.42, marble: 0.33, brick: 0.5, concrete: 0.36, mosaic: 0.5, checker: 0.33, parquet: 0.5, carpet: 0.42, rubber: 0.6 };

/* a brass wall lamp with a pleated shade */
function sconce(b, q) { b.at(q.x, 0, q.z, Math.atan2(q.nx, q.nz)); b.box('brass', 0.12, 0.26, 0.03, 0, 1.72, 0.015, GOLD); b.rod('brass', 0.012, [0, 1.8, 0.03], [0, 1.76, 0.13], GOLD, 8); b.rod('brass', 0.012, [0, 1.76, 0.13], [0, 1.88, 0.15], GOLD, 8); b.at(0, 1.98, 0.15).mesh('glow', new THREE.CylinderGeometry(0.065, 0.115, 0.2, 18, 1, true), '#e88a3c', 1, 1, 0).pop(); b.ball('glow', 0.04, 0, 1.94, 0.15, '#ffe9c4', 1, 1.2, 1, 10); b.pop(); }
/* gold copies of him; the pose is the same one he copies back */
function statueMesh(pose, x, y, z, yaw, k, bake) {
  const S = STATUE.get(pose), n = S.k.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), B = new Float32Array(n * 3), c = Math.cos(yaw), s = Math.sin(yaw), o = [0, 0, 0]; for (let i = 0; i < n; i++) { const a = S.P[i * 3], d = S.P[i * 3 + 2], u = S.N[i * 3], w = S.N[i * 3 + 2], X = x + (a * c + d * s) * k, Y = y + S.P[i * 3 + 1] * k, Z = z + (d * c - a * s) * k, NX = u * c + w * s, NY = S.N[i * 3 + 1], NZ = w * c - u * s; P[i * 3] = X; P[i * 3 + 1] = Y; P[i * 3 + 2] = Z; N[i * 3] = NX; N[i * 3 + 1] = NY; N[i * 3 + 2] = NZ; if (i % 3 === 0 || !bake) bake && bake(X, Y, Z, NX, NY, NZ, o); B[i * 3] = o[0]; B[i * 3 + 1] = o[1]; B[i * 3 + 2] = o[2]; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(S.c, 3)); g.setAttribute('kin', new THREE.BufferAttribute(S.k, 1)); g.setAttribute('bake', new THREE.BufferAttribute(B, 3)); g.setIndex(S.idx); const m = new THREE.Mesh(g, MAT.gilt); m.castShadow = m.receiveShadow = true; m.matKey = 'gilt'; return m;
}

class World {
  constructor(quality) {
    this.q = quality; this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(FOG); this.scene.fog = new THREE.FogExp2(FOG, 0.042);
    this.t = 0; this.doors = {}; this.lamps = []; this.items = {}; this.pickups = []; this.fx = []; this.setStaticLights();
  }
  setStaticLights() {
    for (const w of WINDOWS) addStatic(w.x + w.nx * 0.35, 1.9, w.z + w.nz * 0.35, MOONL, 1.0, 6.5);
    for (const q of SCONCES) addStatic(q.x + q.nx * 0.2, 1.98, q.z + q.nz * 0.2, WARM, 0.85, q.room === 'hall' ? 6.5 : 5.2);
    const at = (id, dx, dy, dz, c, k, r) => { const p = propById[id]; addStatic(p.x + dx, dy, p.z + dz, c, k, r); };
    at('fireplace', 0.75, 0.5, 0, '#ff6a24', 1.7, 6.5); at('screen', 0, 1.9, -0.7, '#ff6f8f', 1.3, 8); at('console', 0, 1.5, 0.6, '#ff6a7a', 1.3, 5.5); at('vanity', 0, 1.4, -0.6, '#ffd9a0', 0.8, 4.2); at('nightstand', 0, 1.0, 0.2, WARM, 0.8, 4.2); at('case0', -0.5, 1.7, 0, '#ff9f8a', 0.4, 3); at('case1', 0, 1.9, 0.6, WARM, 0.6, 3.6);
    for (const p of PROPS) {
      if (p.type === 'chandelier') addStatic(p.x, p.low ? 2.15 : 3.9, p.z, '#ffbf7a', p.low ? 0.95 : 1.05, p.low ? 5.5 : 7.5, false);
      if (p.type === 'fridge') addStatic(p.x, 1.5, p.z + 0.7, '#9fd0ff', 0.5, 3.4);
    }
    for (const [x, z] of [[24.2, 16.2], [26.6, 20.4]]) addStatic(x * C, 3.4, z * C, '#8fa4ff', 0.85, 7.5, false);
  }
  /* Generator so the loading bar can move. */
  *build() {
    const n = REGIONS.length + 4; let k = 0;
    for (const R of REGIONS) { this.buildRegion(R); yield ++k / n; }
    this.buildDoors(); this.buildLamps(); yield ++k / n;
    this.buildGarageDoor(); this.buildLights(); yield ++k / n;
    this.vane = new VaneModel(VANE.D, MAT.env); this.scene.add(this.vane.root); yield ++k / n;
    this.buildParts(); yield 1;
  }

  buildRegion(R) {
    const b = new Geo(), [rx, rz, rw, rh] = R.r, wall = R.wall || 'plaster', tint = new THREE.Color(...R.tint), W0 = [tint.r, tint.g, tint.b];
    const top = () => R.h, bake = bakeAt(R, false, true), solid = PROPS.filter(p => p.solid && p.region === R);
    const wains = WAINSCOT[R.id] && _c(WAINSCOT[R.id]), near = (x, z) => {                     // darkness gathered in corners
      let d = 9; const ci = Math.floor(x / C), cj = Math.floor(z / C);
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) if (!regionAtCell(i, j)) d = Math.min(d, Math.hypot(Math.max(0, Math.abs(x - (i + 0.5) * C) - C / 2), Math.max(0, Math.abs(z - (j + 0.5) * C) - C / 2)));
      return lerp(0.45, 1, clamp(d / 0.6, 0, 1)) * (0.86 + 0.28 * pnoise(x * 0.9 + 3, z * 0.9 + 3, 64));
    };
    /* furniture sits in its own soft shadow */
    const under = (x, z) => { let k = 1; for (const p of solid) { const d = Math.hypot(Math.max(0, Math.abs(x - p.x) - p.hx), Math.max(0, Math.abs(z - p.z) - p.hz)); k = Math.min(k, lerp(0.25, 1, smooth(clamp(d / 0.55, 0, 1)))); } return k; };
    const flat = (mat, y, x0, z0, s, up, col) => {
      const u = UVK[mat], v = [[x0, z0 + s], [x0 + s, z0 + s], [x0 + s, z0], [x0, z0]].map(p => [p[0], y(p[0], p[1]), p[1]]);
      if (!up) v.reverse();
      b.quad(mat, v[0], v[1], v[2], v[3], v.map(p => [p[0] * u, p[2] * u]), v.map(p => { const a = near(p[0], p[2]) * (up ? under(p[0], p[2]) : 1); return [col[0] * a, col[1] * a, col[2] * a]; }));
    };
    const rough = wall === 'concrete' || wall === 'brick', fl = R.id === 'bedroom' ? [0.9, 2.3, 2.2] : R.id === 'studio' ? [1.5, 1.6, 2.7] : { checker: [0.8, 0.76, 0.74], parquet: [1.35, 1.3, 1.3], rubber: [3.2, 2.9, 2.7], concrete: [1.35, 1.35, 1.35] }[R.floor] || [1.9, 1.7, 1.7], cl = rough ? 'concrete' : 'plaster', ct = rough ? [0.6, 0.6, 0.62] : [0.80, 0.74, 0.70];
    for (let j = rz; j < rz + rh; j++) for (let i = rx; i < rx + rw; i++) {
      const x = i * C, z = j * C, H = C / 4;
      for (let q = 0; q < 16; q++) flat(R.floor, () => 0, x + (q & 3) * H, z + (q >> 2) * H, H, true, fl);
      for (let q = 0; q < 4; q++) flat(cl, top, x + (q & 1) * H * 2, z + (q >> 1) * H * 2, H * 2, false, ct);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const N = regionAtCell(i + dx, j + dz); if (N === R) continue;
        /* edge endpoints, left to right as seen from inside the room */
        const ex = x + (dx > 0 ? C : 0), ez = z + (dz > 0 ? C : 0);
        const A = dx ? [ex, dx > 0 ? z : z + C] : [dz > 0 ? x + C : x, ez], B = dx ? [ex, dx > 0 ? z + C : z] : [dz > 0 ? x : x + C, ez];
        const strip = (y0a, y0b, y1a, y1b, shade) => {
          const u = UVK[wall], along = p => (dx ? p[1] : p[0]);
          const hA = y1a - y0a, levels = shade ? [0, 0.35 / hA, 1.0 / hA, 1.7 / hA, 2.4 / hA, 1 - Math.min(0.3 / hA, 0.1), 1] : [0, 1];
          for (let s = 0; s < 3; s++) {
            const p0 = [lerp(A[0], B[0], s / 3), lerp(A[1], B[1], s / 3)], p1 = [lerp(A[0], B[0], (s + 1) / 3), lerp(A[1], B[1], (s + 1) / 3)];
            const ca = near(p0[0] - dx * 0.02 - 0, p0[1] - dz * 0.02), side = (p, e) => { const sx = p[0] - dx * 0.3 + (dx ? 0 : e * 0.1), sz = p[1] - dz * 0.3 + (dx ? e * 0.1 : 0); return regionAt(sx, sz) ? 1 : 0.55; };
            const mott = (p, y) => 0.86 + 0.28 * pnoise(along(p) * 0.8 + (dx ? 9 : 31), y * 1.1 + 7, 64), e0 = Math.sign(along(p0) - along(p1)), c0 = s === 0 ? side(p0, e0) : 1, c1 = s === 2 ? side(p1, -e0) : 1;
            for (let l = 0; l < levels.length - 1; l++) {
              const l0 = levels[l], l1 = levels[l + 1], ya = lerp(y0a, y1a, l0), yb = lerp(y0a, y1a, l1);
              const P0y = [ya, yb], P1y = [ya, yb];
              const ao = [0.5, 0.95, 1, 1, 0.98, 0.9, 0.55], a0 = shade ? ao[l] : 0.85, a1 = shade ? ao[l + 1] : 0.85, paint = wains && shade && l < 2 ? wains : null;
              const cc = (a, c) => paint ? [paint.r * a * c * 1.25, paint.g * a * c * 1.25, paint.b * a * c * 1.25] : [W0[0] * a * c, W0[1] * a * c, W0[2] * a * c];
              b.quad(wall, [p0[0], P0y[0], p0[1]], [p1[0], P1y[0], p1[1]], [p1[0], P1y[1], p1[1]], [p0[0], P0y[1], p0[1]],
                [[along(p0) * u, P0y[0] * u], [along(p1) * u, P1y[0] * u], [along(p1) * u, P1y[1] * u], [along(p0) * u, P0y[1] * u]], [cc(a0, c0 * mott(p0, P0y[0])), cc(a0, c1 * mott(p1, P1y[0])), cc(a1, c1 * mott(p1, P1y[1])), cc(a1, c0 * mott(p0, P0y[1]))]);
            }
          }
        };
        if (!N) strip(0, 0, R.h, R.h, true); else if (N.h < R.h - 0.02) strip(N.h, N.h, R.h, R.h, false);
        if (!N && !R.door) this.panel(b, R, A, B, dx, dz);
      }
    }
    this.trim(b, R);
    for (const p of PROPS) if (p.region === R && p.type !== 'buggy') { b.at(p.x, p.y, p.z, p.rot * Math.PI / 2); PROP_BUILD[p.type](b, p); b.pop(); }
    for (const q of SCONCES) if (q.room === R.id) sconce(b, q); for (const q of PICTURES) if (q.room === R.id) { b.at(q.x + q.nx * 0.04, 0, q.z + q.nz * 0.04, Math.atan2(q.nx, q.nz)); q.extra ? this.cover(b, q.extra) : portrait(b, 0, 1.5, 0, 0.95); b.pop(); }
    if (FUSE.room === R.id) { b.at(FUSE.x, 0, FUSE.z, Math.atan2(FUSE.nx, FUSE.nz)); b.box('metal', 0.62, 0.86, 0.14, 0, 1.0, 0, '#4a5260'); b.box('metal', 0.5, 0.5, 0.02, 0, 1.28, 0.075, '#20242c', 0); for (let i = 0; i < 8; i++) b.box('metal', 0.035, 0.09, 0.04, -0.17 + (i % 4) * 0.113, i < 4 ? 1.6 : 1.4, 0.09, i % 3 ? STEEL : CORAL); b.box('metal', 0.09, 0.2, 0.05, 0, 1.06, 0.1, CORAL); for (const x of [-0.24, 0.24]) b.rod('metal', 0.02, [x, 1.86, 0], [x, 3.2, 0], '#4a5260', 8); b.pop(); }
    for (const w of WINDOWS) if (w.room === R.id) this.windowMesh(b, w);
    const isProp = { wood: 1, metal: 1, brass: 1, cloth: 1 }, pb = bakeAt(R, true, false), G = new THREE.Group();
    for (const k of Object.keys(b.b)) {
      const m = new THREE.Mesh(b.build(k, isProp[k] ? pb : bake), MAT[k]); const lit = k !== 'glow' && k !== 'moon'; m.receiveShadow = lit; m.castShadow = lit && k !== 'glass'; G.add(m);
    }
    for (const p of PROPS) if (p.region === R && (p.type === 'figure' || p.type === 'statue')) G.add(p.type === 'statue' ? statueMesh('star', p.x, 0.65, p.z, 0, 1.62, pb) : statueMesh(p.pose, p.x, 0.046, p.z, p.rot * Math.PI / 2, 1, pb));
    this.scene.add(G); R.group = G;
  }
  /* skirting, panels and rail along each metre of wall */
  panel(b, R, A, B, dx, dz) {
    const L = C, cx = (A[0] + B[0]) / 2 - dx * 0.012, cz = (A[1] + B[1]) / 2 - dz * 0.012, tall = R.id === 'hall', rough = R.wall === 'concrete' || R.wall === 'mosaic', ry = Math.atan2(-dx, -dz); b.at(cx, 0, cz, ry); const w = _c(WAINSCOT[R.id] || '#6a5a50').getStyle();
    if (rough) { b.box('metal', L, 0.1, 0.02, 0, 0, 0, '#2a2430', 0); b.pop(); return; }
    b.box('wood', L, 0.16, 0.035, 0, 0, 0, w, 0.03); b.box('wood', L, 0.05, 0.05, 0, 0.98, 0, w, 0.03); if (tall) { b.box('marble', L, 0.07, 0.06, 0, 3.0, 0, '#b8a898', 0.03); }
    b.box('wood', L * 0.8, 0.035, 0.022, 0, 0.27, 0.004, w, 0.03); b.box('wood', L * 0.8, 0.035, 0.022, 0, 0.84, 0.004, w, 0.03); for (const s of [-1, 1]) b.box('wood', 0.035, 0.6, 0.022, s * L * 0.4, 0.27, 0.004, w, 0.03); b.pop();
  }
  cover(b, i) { b.box('brass', 0.86, 0.86, 0.04, 0, 1.45, 0, GOLD); b.box('cloth', 0.78, 0.78, 0.02, 0, 1.49, 0.02, COVER_INK[i][0], 0); b.at(0, 1.88, 0.045).mesh('metal', new THREE.CylinderGeometry(0.33, 0.33, 0.01, 34).rotateX(Math.PI / 2), INK).mesh('brass', new THREE.CylinderGeometry(0.12, 0.12, 0.014, 24).rotateX(Math.PI / 2), i % 2 ? CORAL : GOLD).pop(); }
  /* door frames, gilt cornices, garage beams and neon */
  trim(b, R) {
    const [rx, rz, rw, rh] = R.r, x0 = rx * C, z0 = rz * C, w = rw * C, h = rh * C, top = R.h;
    if (R.door) { const d = R.door, z = d.ax === 'z', fr = d.lock ? '#4a5260' : '#4a261c', k = d.lock ? 'metal' : 'wood'; for (const s of [-1, 1]) z ? b.box(k, 0.2, 2.3, 0.3, d.x + s * 0.6, 0, d.z, fr) : b.box(k, 0.3, 2.3, 0.2, d.x, 0, d.z + s * 0.6, fr); z ? b.box(k, C, 0.2, 0.3, d.x, 2.1, d.z, fr) : b.box(k, 0.3, 0.2, C, d.x, 2.1, d.z, fr); return; }
    if (R.id === 'garage') { for (let x = x0 + C * 1.5; x < x0 + w - 1; x += C * 2.5) { b.box('metal', 0.18, 0.28, h, x, top - 0.28, z0 + h / 2, '#3a3f4c'); } for (const [x, z] of [[24.2, 16.2], [26.6, 20.4]]) { b.box('metal', 0.2, 0.06, 1.9, x * C, 3.46, z * C, '#3a3f4c'); b.box('glow', 0.07, 0.03, 1.8, x * C, 3.43, z * C, '#8fa4ff', 0); for (const s of [-0.7, 0.7]) b.rod('metal', 0.008, [x * C, 3.5, z * C + s], [x * C, 3.8, z * C + s], '#3a3f4c', 5); } for (const s of [-1, 1]) b.box('cloth', 0.08, 0.006, 5, propById.buggy.x + s * 1.5, 0.004, 18.9 * C, GOLD, 0); return; }
    for (const s of [0, 1]) { const e = s ? -0.06 : 0.06; b.box('wood', w, 0.14, 0.12, x0 + w / 2, top - 0.14, z0 + s * h + e, '#4a2c22'); b.box('wood', 0.12, 0.14, h, x0 + s * w + e, top - 0.14, z0 + h / 2, '#4a2c22'); b.box('brass', w, 0.03, 0.14, x0 + w / 2, top - 0.17, z0 + s * h + e, GOLD); b.box('brass', 0.14, 0.03, h, x0 + s * w + e, top - 0.17, z0 + h / 2, GOLD); }
    if (R.id === 'hall') {
      for (const x of [8.05, 11.0, 14.5, 18.95, 20.95]) for (const s of [0, 1]) { const z = z0 + s * h + (s ? -0.1 : 0.1); if (DOORS.some(d => Math.abs(d.x - x * C) < 0.95 && Math.abs(d.z - z) < 1)) continue; b.box('marble', 0.4, 0.3, 0.24, x * C, 0, z, '#8a7a70'); b.box('marble', 0.3, top - 0.7, 0.18, x * C, 0.3, z, '#a89888'); b.box('brass', 0.42, 0.1, 0.26, x * C, top - 0.42, z, GOLD); }
      for (let i = 1; i < 5; i++) b.box('wood', 0.16, 0.22, h, x0 + w * i / 5, top - 0.22, z0 + h / 2, '#4a2c22'); b.cyl('marble', 2.1, 2.1, 0.012, 14.5 * C, 0.002, 10 * C, '#5a2a34', 48); b.cyl('brass', 2.16, 2.16, 0.008, 14.5 * C, 0.002, 10 * C, GOLD, 48); b.box('carpet', 11.4 * C, 0.012, 1.2, 14.5 * C, 0.001, 10 * C, '#c0b0b0', 0);
    }
  }
  windowMesh(b, w) {
    b.at(w.x, 0, w.z, Math.atan2(w.nx, w.nz)); const y = 0.75; b.box('wood', 1.3, 2.0, 0.06, 0, y, 0.01, '#4a2c22'); b.box('moon', 1.14, 0.9, 0.01, 0, y + 1.02, 0.045, '#0e1838', 0); b.box('moon', 1.14, 0.95, 0.01, 0, y + 0.08, 0.045, '#1b2a5a', 0); b.ball('moon', 0.13, 0.26, y + 1.5, 0.052, '#dfe6ff', 1, 1, 0.05, 20); for (const x of [-0.19, 0.19]) b.box('wood', 0.035, 1.86, 0.05, x, y + 0.08, 0.05, '#4a2c22'); for (const q of [0.66, 1.3]) b.box('wood', 1.14, 0.035, 0.05, 0, y + q, 0.05, '#4a2c22');
    b.rod('brass', 0.022, [-0.95, y + 2.12, 0.12], [0.95, y + 2.12, 0.12], GOLD); for (const x of [-0.76, 0.76]) b.at(x, y + 0.72, 0.1).mesh('cloth', wavy(0.42, 2.7), '#5a1626', 1, 2).pop(); b.pop();
  }

  buildDoors() {
    for (const d of DOORS) {
      const b = new Geo(), z = d.ax === 'z', low = false, big = d.lock, col = d.lock ? '#7d8794' : '#6b3a2a', m = d.lock ? 'metal' : 'wood';
      b.box(m, 1.0, 2.08, 0.05, 0.5, 0.01, 0, col, 0.02); for (const s of [-1, 1]) { for (const [y, h] of [[0.16, 0.7], [1.0, 0.95]]) { b.box(low || big ? 'metal' : 'brass', 0.76, h, 0.012, 0.5, y, s * 0.03, low || big ? col : GOLD, 0.1); b.box(m, 0.7, h - 0.06, 0.016, 0.5, y + 0.03, s * 0.031, col, 0.04); } b.at(0.91, 1.04, s * 0.07, 0, Math.PI / 2).mesh('brass', new THREE.CylinderGeometry(0.03, 0.036, 0.07, 14), low ? STEEL : GOLD).pop(); if (d.lock === 'key') b.at(0.5, 1.4, s * 0.06).mesh('brass', new THREE.TorusGeometry(0.17, 0.022, 8, 24), GOLD).pop(); else if (!low && !d.lock) star(b, 0.5, 1.5, s * 0.045, 0.11, GOLD); }
      const hx = z ? d.x - 0.5 : d.x, hz = z ? d.z : d.z + 0.5, L = bakeAt(roomById[d.id.split('_')[1] === 'bed' ? 'bedroom' : d.id.split('_')[1]], false), L2 = bakeAt(roomById[d.id.split('_')[2]], false); const g = b.group((x, y, zz, nx, ny, nz, o) => { const X = z ? hx + x : hx + zz, Z = z ? hz + zz : hz - x, NX = z ? nx : nz, NZ = z ? nz : -nx, back = (z ? NZ : NX) < 0; (back ? L : L2)(X + NX * 0.75, y, Z + NZ * 0.75, NX, ny, NZ, o); for (let i = 0; i < 3; i++) o[i] = o[i] * 0.8 + 0.012; });
      g.position.set(z ? d.x - 0.5 : d.x, d.y, z ? d.z : d.z + 0.5); g.rotation.y = z ? 0 : Math.PI / 2; this.scene.add(g);
      this.doors[d.id] = { d, g, a: 0, open: false, dir: 1, locked: !!d.lock, base: g.rotation.y };
      if (d.sign) { const t = signTexture(d.sign[2]), q = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.21), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.22 })); q.position.set(d.x + d.sign[0] * (C / 2 + 0.02), d.y + 2.46, d.z + d.sign[1] * (C / 2 + 0.02)); q.rotation.y = Math.atan2(d.sign[0], d.sign[1]); this.scene.add(q); }
    }
  }
  /* record players on gilt shelves */
  buildLamps() {
    for (const L of LAMPS) {
      const b = new Geo(); b.box('marble', 0.56, 0.04, 0.42, 0, -0.2, 0, '#ffffff'); for (const x of [-0.2, 0.2]) b.rod('brass', 0.016, [x, -0.2, 0.12], [x, -0.42, -0.18], GOLD); b.box('wood', 0.44, 0.09, 0.34, 0, -0.16, 0, '#8f3f52'); b.rod('brass', 0.008, [0.17, -0.04, -0.1], [0.08, -0.035, 0.06], STEEL, 6); b.cyl('brass', 0.02, 0.02, 0.04, 0.17, -0.07, -0.1, STEEL, 8);
      b.lathe('brass', [[0.015, 0], [0.03, 0.09], [0.08, 0.17], [0.19, 0.25]], 0, 0, 0, GOLD, 18); const g = b.group(null, false); g.position.set(L.x, L.y, L.z); g.rotation.y = Math.atan2(L.nx, L.nz); this.scene.add(g); const R = roomById[L.room]; g.traverse(o => { if (o.isMesh && o.geometry.attributes.bake) { const a = o.geometry.attributes.bake; for (let i = 0; i < a.count; i++) a.setXYZ(i, R.amb[0] * 3.4, R.amb[1] * 3.4, R.amb[2] * 3.4); } });
      const horn = g.children.find(o => o.matKey === 'brass'); const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.008, 26), new THREE.MeshStandardMaterial({ color: 0x1d1420, roughness: 0.3 })); disc.position.set(-0.04, -0.06, 0.02); const lab = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.004, 0.03), new THREE.MeshBasicMaterial({ color: 0xff6a55 })); lab.position.y = 0.006; disc.add(lab); g.add(disc);
      const halo = glowSprite(1.3, 0xff6fae, 0.55); halo.position.set(0, 0.15, 0.12); g.add(halo); this.lamps.push({ L, g, flame: disc, halo, on: false, k: 0 });
    }
  }
  buildGarageDoor() {
    const x = propById.buggy.x, z = 22 * C, cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#0f1630'); g.addColorStop(0.5, '#4a4f8a'); g.addColorStop(0.56, '#1a1a30'); g.addColorStop(1, '#141020'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); c.fillStyle = '#5a5a78'; c.beginPath(); c.moveTo(56, 72); c.lineTo(72, 72); c.lineTo(112, 128); c.lineTo(16, 128); c.fill();
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; const out = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.9), new THREE.MeshBasicMaterial({ map: t })); out.rotation.y = Math.PI; out.position.set(x, 1.45, z - 0.03); this.scene.add(out);
    const b = new Geo(), bake = bakeAt(roomById.garage, false); b.at(x, 2.92, z - 0.1, Math.PI); for (let i = 0; i < 12; i++) b.box('metal', 3.6, 0.225, 0.06, 0, -2.98 + i * 0.242, 0, i % 4 === 1 ? CORAL : '#c4cad4', 0.04); b.pop(); this.garageDoor = b.group(bake); this.scene.add(this.garageDoor); for (const m of this.garageDoor.children) m.geometry.translate(0, -2.92, 0); this.garageDoor.position.y = 2.92;
    const f = new Geo(); for (const s of [-1.9, 1.9]) f.box('metal', 0.2, 3.1, 0.2, x + s, 0, z - 0.1, CORAL); f.box('metal', 4.0, 0.34, 0.3, x, 2.92, z - 0.14, CORAL); this.scene.add(f.group(bake));
  }
  buildLights() {
    const S = this.scene, low = this.q.low;
    this.hemi = new THREE.HemisphereLight(0xb8a8d0, 0x3a2430, 0.045); S.add(this.hemi);
    /* his follow-spot: the only light that casts shadows on every setting */
    const s = this.beam = new THREE.SpotLight(0xffffff, 3.2, 19, 0.5, 0.45, 1.1); s.castShadow = true; s.shadow.mapSize.set(low ? 512 : 1024, low ? 512 : 1024); s.shadow.camera.near = 0.45; s.shadow.camera.far = 19; s.shadow.bias = -0.002; s.shadow.normalBias = 0.03; S.add(s); S.add(s.target);
    const t = this.torch = new THREE.SpotLight(0xfff0dc, 0, 15, 0.52, 0.8, 1.15); { t.castShadow = true; t.shadow.mapSize.set(low ? 512 : 1024, low ? 512 : 1024); t.shadow.camera.near = 0.3; t.shadow.camera.far = 13; t.shadow.bias = -0.002; t.shadow.normalBias = 0.03; } S.add(t); S.add(t.target);
    this.spill = new THREE.PointLight(0xb8b0d8, 0.1, 3.4, 1.5); S.add(this.spill);
    this.pool = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xff6fae, 0, 8, 1.4); S.add(l); return l; });
    /* the visible shaft */
    const g = new THREE.CylinderGeometry(1, 0.02, 1, 40, 10, true); g.translate(0, 0.5, 0); g.rotateX(Math.PI / 2);
    this.shaft = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { col: { value: new THREE.Color(1, 1, 1) }, k: { value: 0.3 }, len: { value: 10 }, t: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float vz, vd; varying vec3 vn, vv, vw; void main(){ vz = position.z; vec4 w = modelMatrix * vec4(position,1.); vw = w.xyz; vec4 p = viewMatrix * w; vd = -p.z; vn = normalize(normalMatrix * normal); vv = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 col; uniform float k, len, t; varying float vz, vd; varying vec3 vn, vv, vw; void main(){ float e = pow(abs(dot(normalize(vn), normalize(vv))), 1.6) * smoothstep(.5, 4.5, vd); float f = pow(1. - vz, 1.7) * (1. / (1. + vz * len * .22)); float n = .75 + .25 * sin(vw.x * 2.1 + t * .7 + sin(vw.y * 3. + t)) * sin(vw.z * 1.7 - t * .5); gl_FragColor = vec4(col * k * e * f * n, 1.); }'
    })); this.shaft.renderOrder = 5; S.add(this.shaft);
    /* dust hanging in the air */
    const n = this.dustN = low ? 130 : 260, p = new Float32Array(n * 3), dg = new THREE.BufferGeometry(); this.dustP = Array.from({ length: n }, () => [Math.random() * 9, Math.random() * 3, Math.random() * 9, Math.random() * TAU]); dg.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: glowSprite(1).material.map, color: 0xffd9b0, size: 0.022, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending })); this.dust.frustumCulled = false; S.add(this.dust);
  }
  /* the buggy's battery, and your phone */
  buildParts() {
    const S = this.scene, B = propById.buggy; this.parts = {};
    const put = (k, x, y, z, rx = 0, ry = 0, rz = 0) => { const g = itemMesh(k); g.position.set(x, y, z); g.rotation.set(rx, ry, rz); g.visible = false; S.add(g); this.parts[k] = g; };
    put('battery', B.x, B.y + 0.8, B.z - 0.85);
    const bb = new Geo(); PROP_BUILD.buggy(bb, B); bb.at(-0.3, 1.03, 0.4, Math.PI, 1.0).mesh('cloth', new THREE.TorusGeometry(0.17, 0.02, 10, 30).rotateX(Math.PI / 2), CREAM).pop(); const ba = bakeAt(roomById.garage, true); this.buggy = bb.group((x, y, z, nx, ny, nz, o) => ba(x + B.x, y + B.y, z + B.z, nx, ny, nz, o)); this.buggy.position.set(B.x, B.y, B.z); S.add(this.buggy); 
    /* your phone, held up as a torch */
    this.torchModel = new THREE.Group(); const b = new Geo(); b.at(0, 0, 0, 0.12, 0.1, 0.05).box('metal', 0.074, 0.15, 0.011, 0, -0.03, 0, '#4a3a48', 0).box('metal', 0.066, 0.13, 0.002, 0, -0.02, 0.006, '#2a2028', 0).box('glow', 0.054, 0.05, 0.001, 0, 0.03, 0.0075, '#ff8f7a', 0).box('glow', 0.054, 0.014, 0.001, 0, 0.006, 0.0075, '#ffe3b8', 0).pop();
    b.ball('cloth', 0.036, 0.022, -0.052, -0.014, '#a9745a', 1.05, 1.15, 0.8, 14); for (let i = 0; i < 4; i++) b.rod('cloth', 0.0088, [0.034, -0.045 + i * 0.019, -0.012], [-0.03, -0.04 + i * 0.019, -0.014], '#a9745a', 8); b.rod('cloth', 0.0105, [0.03, -0.05, 0.004], [0.031, 0.012, 0.013], '#a9745a', 8); b.rod('cloth', 0.031, [0.03, -0.07, -0.005], [0.085, -0.24, 0.1], '#3d6f8f', 14); this.torchModel.add(b.group(null, false));
    this.torchModel.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); if (o.matKey !== 'glow') withBake(o.material); o.material.transparent = true; o.material.fog = false; o.renderOrder = 50; const a = o.geometry.attributes.bake; for (let i = 0; i < a.count; i++) a.setXYZ(i, 0.12, 0.1, 0.1); } });
    const first = this.torchModel.children[0].children[0]; first.renderOrder = 49; first.onBeforeRender = q => q.clearDepth(); this.torchGlow = glowSprite(0.2, 0xffffff, 0.8); this.torchGlow.position.set(0, 0.03, -0.03); this.torchGlow.renderOrder = 48; this.torchModel.add(this.torchGlow);
  }
  clearDynamic() { Object.values(this.items).forEach(g => this.scene.remove(g)); this.items = {}; this.pickups.forEach(p => this.scene.remove(p.g)); this.pickups = []; this.fx.forEach(f => this.scene.remove(f.g)); this.fx = []; }
  addItem(kind, x, y, z, ry = 0) { const g = itemMesh(kind); g.position.set(x, y, z); g.rotation.y = ry; const s = glowSprite(0.6, 0xffd98a, 0.3); s.position.y = 0.06; g.add(s); g.userData.glint = s; this.scene.add(g); return g; }

  /* only draw the rooms you could see into through open doors */
  cull(x, z) {
    const R = regionAt(x, z) || roomById.hall, set = new Set([R]), q = [R]; while (q.length) { const r = q.pop(); if (r.door) { for (const n of r.door.rooms) if (!set.has(n)) { set.add(n); q.push(n); } continue; } for (const d of DOORS) if (d.rooms.includes(r) && !set.has(d.region)) { set.add(d.region); if (this.doors[d.id].a > 0.01) q.push(d.region); } } this.shown = set; for (const r of REGIONS) if (r.group) r.group.visible = set.has(r); for (const k in this.doors) this.doors[k].g.visible = set.has(this.doors[k].d.region);
  }
  /* he sits for his own pictures: one oil painting, one very large close-up */
  portraits(r) {
    const m = this.vane, S = new THREE.Scene(), key = new THREE.SpotLight(0xffd9a8, 5, 9, 0.7, 0.8, 1.2), rim = new THREE.SpotLight(0x6fa8ff, 4, 9, 0.8, 0.8, 1.2); key.position.set(-1.3, 2.9, 2.3); key.target.position.set(0, 1.9, 0); rim.position.set(1.6, 2.7, -1.2); rim.target.position.set(0, 1.9, 0); S.add(key, key.target, rim, rim.target); m.root.position.set(0, 0, 0); S.add(m.root); const tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping; uHouse.value = 1; const amb = new THREE.Color(0.05, 0.035, 0.04), W_ = new THREE.Color(0.3, 0.22, 0.2);
    for (const [k, pose, yaw, bg, cx, cy, d, ly, fov, w, h] of [['portrait', 'glam', -0.45, 0x3f7a78, 0.25, 2.0, 1.75, 1.86, 34, 300, 348], ['film', 'walk', 0, 0x5a1030, 0.0, 1.98, 1.0, 2.02, 27, 580, 250]]) { m.root.rotation.y = yaw; for (let i = 0; i < 40; i++) m.update(0.1, 0, { speed: 0, pose, yaw: 0, pitch: 0, still: false, rate: 30, shake: 0 }); m.light(W_, 0.02, amb); const c = new THREE.PerspectiveCamera(fov, w / h, 0.05, 20); c.position.set(cx, cy, d); c.lookAt(0, ly, 0); S.background = new THREE.Color(bg); r.setRenderTarget(MAT.shots[k]); r.clear(); r.render(S, c); } r.setRenderTarget(null); r.toneMapping = tm; this.scene.add(m.root);
  }
  update(dt, cam, P_, H, S) {
    this.t += dt; const t = this.t;
    for (const k in this.doors) { const o = this.doors[k]; o.a = clamp(o.a + (o.open ? dt : -dt) * (o.slam ? 5 : 2.6), 0, 1); o.g.rotation.y = o.base + smooth(o.a) * 1.75 * o.dir; }
    for (const l of this.lamps) { l.k = damp(l.k, l.on ? 1 : 0, 8, dt); l.flame.rotation.y -= dt * 3.5 * l.k; l.halo.material.opacity = 0.55 * l.k * (0.75 + 0.25 * Math.sin(t * 9)); }
    /* the house lights: steady, stuttering, or out */
    const want = S && S.dark ? 0.24 : 1; this.houseK = damp(this.houseK === undefined ? 1 : this.houseK, want, 1.6, dt); this.stutter = Math.max(0, (this.stutter || 0) - dt); const flick = this.stutter > 0 && !UI.calm ? (hash2((t * 17) | 0, 7) > 0.45 ? 1 : 0.08) : 1, near = H ? clamp(1.35 - H.dist / 9, 0, 1) : 0, sh = near > 0 && !UI.calm ? 1 - near * 0.22 * (hash2((t * 13) | 0, 9) > 0.72 ? 1 : 0) : 1; uHouse.value = this.houseK * flick * sh; if (H) uNear.value.set(H.x, H.z, H.hidden ? 0 : 0.82, 0);
    this.fire = 0.75 + 0.25 * Math.sin(t * 11) * Math.sin(t * 7.3);
    if (!this.pilot) { this.pilot = glowSprite(0.34, 0xff3a2a, 0.9); this.pilot.position.set(FUSE.x + FUSE.nx * 0.12, 1.94, FUSE.z + FUSE.nz * 0.12); this.scene.add(this.pilot); } this.pilot.material.color.setHex(S && S.dark ? 0xff3a2a : 0x4dff9a); this.pilot.material.opacity = S && S.dark ? 0.55 + 0.45 * Math.sin(t * 6) : 0.5;
    const lit = this.lamps.filter(l => l.k > 0.03).map(l => ({ x: l.L.x + l.L.nx * 0.3, y: l.L.y + 0.25, z: l.L.z + l.L.nz * 0.3, k: 1.5 * l.k * (0.8 + 0.2 * Math.sin(t * 9 + l.L.i * 3)), c: 0xff6fae, r: 8 }));
    for (const f of this.fx) if (f.light) lit.push({ x: f.g.position.x, y: f.g.position.y + 0.35, z: f.g.position.z, k: f.light, c: f.col, r: 12 }); const F = propById.fireplace; if (Math.hypot(cam.x - F.x, cam.z - F.z) < 9) lit.push({ x: F.x + 0.8, y: 0.55, z: F.z, k: 0.9 * this.fire, c: 0xff6a24, r: 6 });
    lit.sort((a, b) => Math.hypot(a.x - cam.x, a.y - cam.y, a.z - cam.z) - Math.hypot(b.x - cam.x, b.y - cam.y, b.z - cam.z)); this.pool.forEach((p, i) => { const l = lit[i]; if (!l) { p.intensity = 0; return; } p.position.set(l.x, l.y, l.z); p.color.setHex(l.c); p.distance = l.r; p.intensity = l.k; });
    const a = this.dust.geometry.attributes.position; for (let i = 0; i < this.dustN; i++) { const p = this.dustP[i], w = (v, c) => { const q = ((v - c) % 9 + 13.5) % 9 - 4.5; return c + q; }; a.setXYZ(i, w(p[0] + Math.sin(t * 0.13 + p[3]) * 0.7, cam.x), ((p[1] + t * 0.02 + Math.sin(t * 0.2 + p[3]) * 0.12) % 3 + 3) % 3, w(p[2] + Math.cos(t * 0.11 + p[3]) * 0.7, cam.z)); } a.needsUpdate = true;
    if (S) this.garageDoor.scale.y = lerp(1, 0.07, S.hoist);
    for (const k in this.items) { const g = this.items[k]; if (g.userData.glint) g.userData.glint.material.opacity = 0.3 + 0.25 * Math.sin(t * 3 + g.position.x); }
    for (const k in this.parts) if (this.parts[k].userData.k) this.parts[k].visible = true;
  }
}

/* ---- the drive at night, seen from the back of the buggy --------------------- */
class Exterior {
  constructor() {
    const S = this.scene = new THREE.Scene(); S.background = new THREE.Color(0x10142c); S.fog = new THREE.FogExp2(0x161a38, 0.006); this.t = 0;
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const x = cv.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 512); [[0, '#04050f'], [0.28, '#0c1230'], [0.42, '#262a5a'], [0.49, '#5a4670'], [0.502, '#1a1c38'], [1, '#0a0c1c']].forEach(c => gr.addColorStop(c[0], c[1])); x.fillStyle = gr; x.fillRect(0, 0, 1024, 512); for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(150,150,215,${0.02 + hash2(i, 2) * 0.05})`; x.beginPath(); x.ellipse(hash2(i, 3) * 1024, 165 + hash2(i, 4) * 75, 60 + hash2(i, 5) * 150, 3 + hash2(i, 6) * 6, 0, 0, TAU); x.fill(); } for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(235,240,255,${0.2 + hash2(i, 9) * 0.8})`; const r = 0.5 + hash2(i, 11); x.fillRect(hash2(i, 7) * 1024, hash2(i, 8) * 215, r, r); }
    const st = new THREE.CanvasTexture(cv); st.encoding = THREE.sRGBEncoding; S.add(new THREE.Mesh(new THREE.SphereGeometry(330, 36, 20), new THREE.MeshBasicMaterial({ map: st, side: THREE.BackSide, fog: false, depthWrite: false })));
    const b = new Geo(), WH = '#f6e6d6', win = (w, h, X, y, z) => { b.box('glow', w, h, 0.06, X, y, z, '#7a4420', 0.3); const n = Math.max(1, Math.round(w / 1.6)); for (let i = 0; i <= n; i++) b.box('metal', 0.1, h, 0.14, X - w / 2 + i * w / n, y, z, INK, 0); };
    /* hill and lawn */ const hill = new THREE.PlaneGeometry(320, 200, 60, 40), hp = hill.attributes.position; for (let i = 0; i < hp.count; i++) { const X = hp.getX(i), Y = hp.getY(i), d = Math.hypot(X * 0.8, Y); hp.setZ(i, 7 * Math.exp(-((Math.max(0, d - 34) / 26) ** 2)) - 7 + (fbm(X * 0.01 + 3, Y * 0.01 + 3, 8, 3) - 0.5) * clamp((d - 40) / 30, 0, 1) * 9); } hill.rotateX(-Math.PI / 2); hill.computeVertexNormals(); b.mesh('cloth', hill, '#31463a', 60, 40, 0);
    /* house: stacked white slabs */ b.box('cloth', 46, 0.8, 26, 0, 0, 0, WH); b.box('cloth', 40, 5.4, 17, 0, 0.8, -3, WH); b.box('cloth', 44, 0.8, 21, 0, 6.2, -2, WH); b.box('cloth', 24, 5, 14, -7, 7, -4, WH); b.box('cloth', 28, 0.7, 18, -7, 12, -3, WH); b.box('cloth', 11, 4.4, 11, 14, 7, -4, '#e9b9a4'); b.box('cloth', 13, 0.6, 14, 14, 11.4, -3, WH);
    win(15, 4.2, -9.5, 1.2, 5.55); win(9, 4.2, 12, 1.2, 5.55); win(20, 3.6, -7, 7.7, 3.05); win(7.6, 3, 14, 7.6, 1.55); b.box('wood', 3.4, 4.5, 0.2, 2.4, 0.8, 5.6, CORAL); star(b, 2.4, 3.6, 5.8, 0.7, GOLD); for (const X of [-20, -13.3, -6.6, 6.8, 13.4, 20]) b.cyl('marble', 0.35, 0.42, 5.4, X, 0.8, 7.6, '#ffffff', 16); for (const y of [6.62, 12.36]) b.box('glow', y > 7 ? 27.6 : 43.6, 0.12, 0.1, y > 7 ? -7 : 0, y, y > 7 ? 6.05 : 8.55, '#ff8f7a', 0);
    /* roof stage */ for (let i = 0; i < 16; i++) { const p = k => { const a = Math.PI * k / 16; return [14 + Math.cos(a) * 5, 12 + Math.sin(a) * 5, -2]; }; b.rod('metal', 0.12, p(i), p(i + 1), INK, 6); b.ball('glow', 0.24, ...p(i + 0.5), i % 2 ? '#ffe3b8' : '#ff8f7a', 1, 1, 1, 8); }
    /* pool */ b.box('marble', 21, 0.3, 11, -11, 0.7, 18, '#ffffff'); b.box('glow', 19, 0.05, 9, -11, 0.99, 18, '#4fc4c9', 0); for (let i = 0; i < 4; i++) { b.at(-18 + i * 4.6, 1, 11.7, 0, -0.1).box('cloth', 1.3, 0.25, 2.6, 0, 0.2, 0, i % 2 ? CORAL : CREAM).pop(); }
    /* drive */ b.at(9, 0.86, 26).box('concrete', 7, 0.04, 38, 0, 0, 0, '#8a7a88').pop(); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { b.cyl('metal', 0.07, 0.09, 1.1, 9 + s * 4.1, 0.6, 13 + i * 5.5, INK, 8); b.ball('glow', 0.24, 9 + s * 4.1, 1.85, 13 + i * 5.5, '#ffe3b8', 1, 1, 1, 10); }
    const palm = (X, z, h, q) => { let p0 = [X, -0.5, z]; for (let i = 1; i <= 7; i++) { const t = i / 7, p1 = [X + Math.sin(t * 1.3) * q, h * t, z]; b.rod('wood', 0.32 - t * 0.13, p0, p1, WOOD, 8); p0 = p1; } for (let i = 0; i < 13; i++) { const a = i * 2.4, L = 4.2, g = new THREE.PlaneGeometry(0.95, L, 2, 8), gp = g.attributes.position; for (let k = 0; k < gp.count; k++) { const t = gp.getY(k) / L + 0.5, w = Math.sin(Math.PI * clamp(t * 0.9 + 0.08, 0, 1)), e = gp.getX(k); gp.setXYZ(k, e * w, (0.9 + (i % 3) * 0.5) * t - 3.6 * t * t - Math.abs(e) * 0.5, t * L); } g.computeVertexNormals(); b.at(p0[0], p0[1], p0[2], a).mesh('cloth', g, '#3b6246', 1, 3, 0.2).pop(); } };
    palm(-27, 10, 14, 1.4); palm(26, 9, 16, -1.6); palm(20.5, 17, 11, 1.2); palm(-31, -4, 17, -1); palm(31, -6, 13, 1.4); palm(-24, 23, 9, 0.8);
    /* cold moon from above, warm lamps along the drive and up the front of the house */
    const light = (X, y, z, nx, ny, nz, o) => { const m = Math.max(0, ny * 0.55 + nx * 0.3 + 0.18), up = z < 9.5 ? Math.max(0, nz * 0.8 + 0.12) * (Math.exp(-Math.max(0, y - 0.8) / 2.6) * 0.55 + Math.exp(-Math.abs(y - 7.4) / 1.8) * 0.3) : 0; let w = 0; for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const dx = 9 + s * 4.1 - X, dy = 1.85 - y, dz = 13 + i * 5.5 - z, d = Math.hypot(dx, dy, dz); if (d < 9) w += (1 - d / 9) ** 2 * (0.25 + 0.75 * Math.max(0, (dx * nx + dy * ny + dz * nz) / (d + 0.01))) / (0.6 + d * 0.5); } o[0] = m * 0.075 + (up + w * 1.1); o[1] = m * 0.10 + (up + w * 1.1) * 0.58; o[2] = m * 0.20 + (up + w * 1.1) * 0.26; };
    b.at(17.5, 0.3, 15, -0.35); b.m.scale(new THREE.Vector3(2.3, 2.3, 2.3)); PROP_BUILD.statue(b); b.pop(); S.add(statueMesh('star', 17.5, 0.3 + 0.65 * 2.3, 15, -0.35, 3.4, light));
    this.grp = b.group(light, false); S.add(this.grp); S.add(new THREE.HemisphereLight(0x8fa4e0, 0x1a1428, 0.12)); const moon = new THREE.DirectionalLight(0x9fb4ff, 0.3); moon.position.set(60, 70, 30); S.add(moon); const mg = glowSprite(26, 0xcfdcff, 0.9), mo = glowSprite(90, 0x7f9be8, 0.35); mg.position.set(-60, 74, -200); mo.position.copy(mg.position); mg.material.fog = mo.material.fog = false; S.add(mo, mg);
    this.beam = new THREE.SpotLight(0xff1f5a, 6, 22, 0.6, 0.8, 1); S.add(this.beam, this.beam.target);
    const g = new Geo(); PROP_BUILD.buggy(g, propById.buggy); this.car = g.group((X, y, z, nx, ny, nz, o) => { const k = 0.10 + 0.12 * Math.max(0, ny) + 0.3 * Math.max(0, -nz); o[0] = k * 1.1; o[1] = k * 0.8; o[2] = k * 0.8; }, false); S.add(this.car);
    /* searchlights */ this.spots = [[14, 13, -2, 0], [-16, 12.5, -4, 2.1], [2, 12.5, -8, 4.2]].map(([X, y, z, ph]) => { const g = new THREE.CylinderGeometry(5.5, 0.5, 110, 26, 1, true); g.translate(0, 55, 0); g.rotateX(Math.PI / 2); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { col: { value: new THREE.Color(0xffe9d0) }, k: { value: 0.4 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float vz; varying vec3 vn, vv; void main(){ vz = position.z / 110.; vec4 p = modelViewMatrix * vec4(position,1.); vn = normalize(normalMatrix * normal); vv = normalize(-p.xyz); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform vec3 col; uniform float k; varying float vz; varying vec3 vn, vv; void main(){ float e = pow(abs(dot(normalize(vn), normalize(vv))), 2.); gl_FragColor = vec4(col * k * e * pow(1. - vz, 1.5), 1.); }' })); m.position.set(X, y, z); m.userData.ph = ph; S.add(m); return m; });
  }
  set(mode) { this.mode = mode; this.t = 0; this.scene.add(G.W.vane.root); this.zv = 11; }
  /* he runs after you until his shoes give out, and then of course he bows */
  update(dt, cam, aspect) {
    this.t += dt; const t = this.t, m = G.W.vane, wide = aspect > 1, z = 14 + 31 * (1 - Math.exp(-t * 0.2)), gap = 2.1 + 11 * smooth(clamp((t - 1.5) / 8, 0, 1)), run = t < 9.5, was = this.zv; this.zv = run ? z - gap : this.zv; const mv = Math.max(0, this.zv - was), y = 0.9, ju = Math.sin(t * 23) * 0.012 * Math.exp(-t * 0.12);
    this.spots.forEach((s, i) => { const q = s.userData.ph; s.rotation.set(-0.95 + Math.sin(t * 0.37 + q) * 0.28, t * 0.22 * (i % 2 ? -1 : 1) + q, 0, 'YXZ'); s.material.uniforms.k.value = 0.13; });
    this.car.position.set(9, y + ju, z); m.root.visible = true; m.root.position.set(9.0 + Math.sin(t * 0.8) * 0.25, y, this.zv); m.root.rotation.y = 0; m.update(dt, mv, { speed: mv / dt, pose: run ? 'chase' : t < 11 ? 'listen' : 'bow', yaw: 0, pitch: run ? 0.1 : 0, still: false, rate: run ? 8 : 4, shake: 0 });
    this.col = this.col || new THREE.Color(); this.col.copy(run ? BEAM.pink : BEAM.white); m.light(this.col, 0.9, this.am || (this.am = new THREE.Color(0.05, 0.045, 0.07))); this.beam.color.copy(this.col); this.beam.position.set(m.root.position.x, y + 2.45, this.zv + 0.4); this.beam.target.position.set(9, y + 0.6, this.zv + 6); this.beam.intensity = run ? 5 : 2; uHouse.value = 1; uNear.value.z = 0;
    cam.position.set(9.12, y + 1.36 + ju, z - 0.42); cam.lookAt(9.0, y + 1.5, z - 8); cam.setViewOffset(innerWidth, innerHeight, wide ? -innerWidth * 0.2 : 0, wide ? 0 : innerHeight * 0.18, innerWidth, innerHeight);
  }
}
