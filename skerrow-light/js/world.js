'use strict';
/* Turns the map into meshes: walls, floors, doors, lamps, water, sky, and the view of the rock from the sea. */
const FOG = 0x121c1d, MOON = '#93b0b6';
const TIDE_Y = [-3.3, -2.62, -2.18, -1.7, -1.2];
const WAINSCOT = { bunk: '#5f8272', galley: '#8f4a3e', hall: '#5f8272', wash: '#4f7f7b', radio: '#4d6b60', office: '#7a4a38', store: '#6d675a', engine: '#4a6a5c', pump: '#4a6a5c', tower: '#9a3f35' };
const UVK = { stone: 0.34, rock: 0.4, plank: 0.5, slate: 0.42, tile: 0.55, plate: 0.6 };

class World {
  constructor(quality) {
    this.q = quality; this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(FOG); this.scene.fog = new THREE.FogExp2(FOG, 0.052);
    this.t = 0; this.doors = {}; this.lamps = []; this.items = {}; this.pickups = []; this.fx = [];
    this.setStaticLights();
  }
  setStaticLights() {
    for (const w of WINDOWS) { const p = this.windowPos(w); addStatic(p.x + p.nx * 0.5, p.y + 1.7, p.z + p.nz * 0.5, MOON, 0.42, 6.5); }
    const r = PROPS.find(p => p.type === 'range'); addStatic(r.x - 0.4, 0.55, r.z + 0.7, '#ff7a35', 0.75, 4.6);
    const d = propById.radiodesk; addStatic(d.x - 0.6, 1.1, d.z, '#e8b66a', 0.3, 3.4);
    addStatic(1.75 * C, -2.0, 27.4 * C, MOON, 0.55, 8.5); addStatic(9.5 * C, 1.0, 25.5 * C, MOON, 0.16, 11);
    for (const [x, z] of [[28.5, 3.5], [33.5, 5.5], [30.5, 8]]) addStatic(x * C, 5.5, z * C, '#7fa6a2', 0.4, 11, false);
    for (const a of [0, 1, 2, 3]) addStatic((42.5 + Math.cos(a * 1.57) * 3) * C, 15.6, (17.5 + Math.sin(a * 1.57) * 3) * C, MOON, 0.24, 6, false);
    addStatic(24 * C, 1.4, 15.4 * C, '#ff4d38', 0.12, 2.4);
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
    this.buildYard(); this.buildSeaDoor(); this.buildWater(); yield ++k / n;
    this.buildLights(); this.trimmer = new TrimmerModel(); this.scene.add(this.trimmer.root); yield ++k / n;
    this.buildParts(); yield 1;
  }

  buildRegion(R) {
    const b = new Geo(), [rx, rz, rw, rh] = R.r, wall = R.wall || 'stone', tint = new THREE.Color(...R.tint), W0 = [tint.r, tint.g, tint.b];
    const top = (x, z) => floorIn(R, x, z) + R.h, bake = bakeAt(R, false);
    const wains = WAINSCOT[R.id] && _c(WAINSCOT[R.id]), near = (x, z) => {                     // darkness gathered in corners
      let d = 9; const ci = Math.floor(x / C), cj = Math.floor(z / C);
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) if (!regionAtCell(i, j)) d = Math.min(d, Math.hypot(Math.max(0, Math.abs(x - (i + 0.5) * C) - C / 2), Math.max(0, Math.abs(z - (j + 0.5) * C) - C / 2)));
      return lerp(0.42, 1, clamp(d / 0.7, 0, 1)) * (0.8 + 0.4 * pnoise(x * 0.9 + 3, z * 0.9 + 3, 64));
    };
    const flat = (mat, y, x0, z0, s, up, col) => {
      const u = UVK[mat], v = [[x0, z0 + s], [x0 + s, z0 + s], [x0 + s, z0], [x0, z0]].map(p => [p[0], y(p[0], p[1]), p[1]]);
      if (!up) v.reverse();
      b.quad(mat, v[0], v[1], v[2], v[3], v.map(p => [p[0] * u, p[2] * u]), v.map(p => { const a = near(p[0], p[2]); return [col[0] * a, col[1] * a, col[2] * a]; }));
    };
    const fl = R.floor === 'plank' ? [0.95, 0.95, 0.95] : [0.9, 0.95, 0.92], cl = R.id === 'engine' || R.id === 'store' ? 'plank' : wall;
    for (let j = rz; j < rz + rh; j++) for (let i = rx; i < rx + rw; i++) {
      const x = i * C, z = j * C, H = C / 2;
      for (let q = 0; q < 4; q++) {
        const xx = x + (q & 1) * H, zz = z + (q >> 1) * H;
        if (!R.ramp) flat(R.floor, () => R.y, xx, zz, H, true, fl);
        if (!R.open) flat(cl, top, xx, zz, H, false, [W0[0] * 0.62, W0[1] * 0.62, W0[2] * 0.62]);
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
            const mott = (p, y) => 0.76 + 0.46 * pnoise(along(p) * 0.8 + (dx ? 9 : 31), y * 1.1 + 7, 64), e0 = Math.sign(along(p0) - along(p1)), c0 = s === 0 ? side(p0, e0) : 1, c1 = s === 1 ? side(p1, -e0) : 1;
            for (let l = 0; l < levels.length - 1; l++) {
              const l0 = levels[l], l1 = levels[l + 1], ya = lerp(y0a, y1a, l0), yb = lerp(y0a, y1a, l1), sa = lerp(y0b, y1b, l0), sb = lerp(y0b, y1b, l1);
              const P0y = [lerp(ya, sa, s / 2), lerp(yb, sb, s / 2)], P1y = [lerp(ya, sa, (s + 1) / 2), lerp(yb, sb, (s + 1) / 2)];
              const ao = [0.5, 0.92, 1, 0.98, 0.6], a0 = shade ? ao[l] : 0.85, a1 = shade ? ao[l + 1] : 0.85, paint = wains && shade && l < 2 ? wains : null;
              const cc = (a, c) => paint ? [paint.r * a * c * 1.5, paint.g * a * c * 1.5, paint.b * a * c * 1.5] : [W0[0] * a * c, W0[1] * a * c, W0[2] * a * c];
              b.quad(wall, [p0[0], P0y[0], p0[1]], [p1[0], P1y[0], p1[1]], [p1[0], P1y[1], p1[1]], [p0[0], P0y[1], p0[1]],
                [[along(p0) * u, P0y[0] * u], [along(p1) * u, P1y[0] * u], [along(p1) * u, P1y[1] * u], [along(p0) * u, P0y[1] * u]], [cc(a0, c0 * mott(p0, P0y[0])), cc(a0, c1 * mott(p1, P1y[0])), cc(a1, c1 * mott(p1, P1y[1])), cc(a1, c0 * mott(p0, P0y[1]))]);
            }
          }
        };
        const fa = floorIn(R, A[0], A[1]), fb = floorIn(R, B[0], B[1]);
        if (!N) { const h = R.glass ? 0.85 : R.h; strip(fa, fb, fa + h, fb + h, !R.glass); }
        else {
          const na = floorIn(N, A[0], A[1]), nb = floorIn(N, B[0], B[1]);
          if (na + N.h < fa + R.h - 0.02) strip(na + N.h, nb + N.h, fa + R.h, fb + R.h, false);
          if (na > fa + 0.02) strip(fa, fb, na, nb, false);
        }
      }
    }
    if (R.ramp) this.steps(b, R);
    this.trim(b, R);
    for (const p of PROPS) if (p.region === R && p.type !== 'boat') { b.at(p.x, p.y, p.z, p.rot * Math.PI / 2); PROP_BUILD[p.type](b, p); b.pop(); }
    for (const w of WINDOWS) if (w[0] === R.id) this.windowMesh(b, w);
    const isProp = { wood: 1, metal: 1, brass: 1, cloth: 1 }, pb = bakeAt(R, true), G = new THREE.Group();
    for (const k of Object.keys(b.b)) {
      const m = new THREE.Mesh(b.build(k, isProp[k] ? pb : bake), MAT[k]); m.receiveShadow = k !== 'glow'; m.castShadow = k !== 'glow' && k !== 'glass'; G.add(m);
    }
    this.scene.add(G); R.group = G;
  }
  steps(b, R) {
    const [rx, rz, rw, rh] = R.r, z = R.ramp === 'z', len = (z ? rh : rw) * C, wid = (z ? rw : rh) * C, n = Math.round(Math.abs(R.y1 - R.y0) / 0.187), base = Math.min(R.y0, R.y1) - 0.3;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, y = lerp(R.y0, R.y1, (i + (R.y1 > R.y0 ? 1 : 0)) / n), a = (z ? rz : rx) * C + t * len, c = ((z ? rx : rz) * C) + wid / 2, d = len / n + 0.02;
      z ? b.box('slate', wid, y - base, d, c, base, a, '#dfe6e2', 0.1) : b.box('slate', d, y - base, wid, a, base, c, '#dfe6e2', 0.1);
      z ? b.box('metal', wid, 0.025, 0.05, c, y - 0.015, a + d / 2 - 0.03, '#49534f', 0) : b.box('metal', 0.05, 0.025, wid, a - d / 2 + 0.03, y - 0.015, c, '#49534f', 0);
    }
    const y0 = R.y0 + 0.95, y1 = R.y1 + 0.95;
    if (z) for (const x of [rx * C + 0.07, (rx + rw) * C - 0.07]) b.rod('brass', 0.026, [x, y0, rz * C], [x, y1, (rz + rh) * C], BRASS); else for (const q of [rz * C + 0.07, (rz + rh) * C - 0.07]) b.rod('brass', 0.026, [rx * C, y0, q], [(rx + rw) * C, y1, q], BRASS);
  }
  /* beams, skirting, door frames, glazing bars */
  trim(b, R) {
    const [rx, rz, rw, rh] = R.r, x0 = rx * C, z0 = rz * C, w = rw * C, h = rh * C, top = R.y + R.h;
    if (R.door) {
      const d = R.door, z = d.ax === 'z', fr = '#46584f';
      for (const s of [-1, 1]) z ? b.box('wood', 0.2, 2.3, 0.3, d.x + s * 0.6, d.y, d.z, fr) : b.box('wood', 0.3, 2.3, 0.2, d.x, d.y, d.z + s * 0.6, fr);
      z ? b.box('wood', C, 0.2, 0.3, d.x, d.y + 2.1, d.z, fr) : b.box('wood', 0.3, 0.2, C, d.x, d.y + 2.1, d.z, fr); return;
    }
    if (['bunk', 'galley', 'store', 'hall', 'radio', 'office', 'wash'].includes(R.id)) {
      if (rw > rh) for (let x = x0 + C; x < x0 + w - 0.5; x += C * 2) b.box('wood', 0.16, 0.18, h, x, top - 0.18, z0 + h / 2, WOOD2); else for (let z = z0 + C; z < z0 + h - 0.5; z += C * 2) b.box('wood', w, 0.18, 0.16, x0 + w / 2, top - 0.18, z, WOOD2);
    }
    if (R.id === 'boat' || R.id === 'engine') for (let x = x0 + C * 1.5; x < x0 + w - 0.5; x += C * 3) { b.box('wood', 0.22, 0.26, h, x, top - 0.75, z0 + h / 2, WOOD2); b.box('wood', 0.16, 0.6, 0.16, x, top - 0.6, z0 + h / 2, WOOD2); }
    if (R.id === 'boat') for (const [px, pz] of [[4.2, 25.2], [10.4, 25.2]]) b.box('wood', 0.24, 3.5, 0.24, px * C, R.y, pz * C, WOOD2);
    if (R.glass) {
      const bar = (x, z, a) => { b.box('metal', 0.07, 2.75, 0.07, x, R.y + 0.85, z, '#2c3a35'); };
      for (let i = 0; i <= 7; i++) for (const s of [0, 1]) { bar(x0 + i * w / 7, z0 + s * h); bar(x0 + s * w, z0 + i * h / 7); }
      for (const y of [0.85, 2.2, 3.5]) { for (const s of [0, 1]) { b.box('metal', w, 0.06, 0.09, x0 + w / 2, R.y + y, z0 + s * h, '#2c3a35'); b.box('metal', 0.09, 0.06, h, x0 + s * w, R.y + y, z0 + h / 2, '#2c3a35'); } }
      const c = [0.55, 0.8, 0.75], cs = [c, c, c, c], uv = [[0, 0], [1, 0], [1, 1], [0, 1]], a = R.y + 0.85, e = R.y + 3.6;
      b.quad('glass', [x0, a, z0], [x0 + w, a, z0], [x0 + w, e, z0], [x0, e, z0], uv, cs); b.quad('glass', [x0, a, z0 + h], [x0 + w, a, z0 + h], [x0 + w, e, z0 + h], [x0, e, z0 + h], uv, cs);
      b.quad('glass', [x0, a, z0], [x0, a, z0 + h], [x0, e, z0 + h], [x0, e, z0], uv, cs); b.quad('glass', [x0 + w, a, z0], [x0 + w, a, z0 + h], [x0 + w, e, z0 + h], [x0 + w, e, z0], uv, cs);
      b.box('metal', 1.1, 0.05, 1.1, (LINK.b[0] + 0.5) * C, R.y, (LINK.b[1] + 0.5) * C + 0.55, '#7b2a22'); for (const s of [-0.4, 0.4]) b.rod('brass', 0.025, [(LINK.b[0] + 0.5) * C + s, R.y, (LINK.b[1] + 0.5) * C + 1.0], [(LINK.b[0] + 0.5) * C + s, R.y + 1.0, (LINK.b[1] + 0.5) * C + 1.0], BRASS);
    }
  }
  windowMesh(b, w) {
    const p = this.windowPos(w); b.at(p.x, p.y, p.z, Math.atan2(p.nx, p.nz));
    const y = w[0] === 'engine' || w[0] === 'tower' ? 1.7 : 1.25; b.box('wood', 1.14, 1.04, 0.05, 0, y, 0.01, '#3e5047'); b.box('glow', 0.98, 0.88, 0.01, 0, y + 0.08, 0.04, '#4d6c69', 0);
    b.box('wood', 0.045, 0.9, 0.05, 0, y + 0.07, 0.04, '#3e5047'); b.box('wood', 1.0, 0.045, 0.05, 0, y + 0.5, 0.04, '#3e5047'); b.box('stone', 1.24, 0.07, 0.2, 0, y - 0.06, 0.07, '#d5d6cb'); b.pop();
  }

  buildDoors() {
    for (const d of DOORS) {
      const b = new Geo(), z = d.ax === 'z', big = d.lock === 'flags', col = big ? '#8f2f26' : d.lock ? '#6b4632' : '#5b7568';
      for (let i = 0; i < 5; i++) b.box('wood', 0.192, 2.08, 0.045, 0.1 + i * 0.198, 0.01, 0, col, 0.1);
      for (const y of [0.3, 1.05, 1.75]) for (const s of [-0.032, 0.032]) b.box(big ? 'metal' : 'wood', 0.98, 0.13, 0.02, 0.5, y, s, big ? IRON : col, 0.05);
      for (const s of [-1, 1]) { b.box('brass', 0.08, 0.2, 0.012, 0.9, 0.95, s * 0.045, BRASS); b.at(0.9, 1.07, s * 0.075, 0, Math.PI / 2).mesh('brass', new THREE.CylinderGeometry(0.028, 0.034, 0.06, 12), BRASS).pop(); }
      if (big) for (let i = 0; i < 3; i++) b.at(0.25 + i * 0.25, 1.42, -0.05, 0, Math.PI / 2).mesh('brass', new THREE.CylinderGeometry(0.085, 0.09, 0.035, 18), BRASS).pop();
      const amb = d.region.amb, g = b.group((x, y, zz, nx, ny, nz, o) => { o[0] = amb[0] * 1.4; o[1] = amb[1] * 1.4; o[2] = amb[2] * 1.4; });
      g.position.set(z ? d.x - 0.5 : d.x, d.y, z ? d.z : d.z + 0.5); g.rotation.y = z ? 0 : Math.PI / 2; this.scene.add(g);
      this.doors[d.id] = { d, g, a: 0, open: false, dir: 1, locked: !!d.lock, base: g.rotation.y };
      if (d.sign) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.2), new THREE.MeshStandardMaterial({ map: signTexture(d.sign[2]), roughness: 0.6, emissive: 0xffffff, emissiveMap: signTexture(d.sign[2]), emissiveIntensity: 0.07 }));
        m.position.set(d.x + d.sign[0] * (C / 2 + 0.02), d.y + 2.45, d.z + d.sign[1] * (C / 2 + 0.02)); m.rotation.y = Math.atan2(d.sign[0], d.sign[1]); this.scene.add(m);
      }
    }
  }
  buildLamps() {
    for (const L of LAMPS) {
      const b = new Geo(); b.box('brass', 0.12, 0.2, 0.03, 0, -0.1, -0.11, BRASS); b.rod('brass', 0.012, [0, -0.05, -0.1], [0, -0.09, 0.04], BRASS); b.cyl('brass', 0.05, 0.035, 0.07, 0, -0.12, 0.04, BRASS, 12); b.cyl('glass', 0.036, 0.045, 0.2, 0, -0.04, 0.04, '#e8f4ee', 12, true);
      const g = b.group(null, false); g.position.set(L.x - L.nx * 0.02, L.y, L.z - L.nz * 0.02); g.rotation.y = Math.atan2(L.nx, L.nz); this.scene.add(g);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffd7a0, toneMapped: false })); flame.scale.y = 2; flame.position.set(0, 0.02, 0.04); g.add(flame);
      const halo = glowSprite(1.1, 0xffb066, 0.55); halo.position.set(0, 0.03, 0.08); g.add(halo);
      this.lamps.push({ L, g, flame, halo, on: false, k: 0 });
    }
  }
  buildYard() {
    const S = this.scene, b = new Geo(), Y = roomById.yard, bake = bakeAt(Y, false), X0 = 25 * C, X1 = 37 * C, Z0 = 1 * C, Z1 = 10 * C;
    const cop = (w, d, x, z) => b.box('stone', w, 0.16, d, x, 3.36, z, '#cfd3c8');
    cop(12 * C + 1.2, 0.8, (X0 + X1) / 2, Z0 - 0.3); cop(12 * C + 1.2, 0.8, (X0 + X1) / 2, Z1 + 0.3); cop(0.8, 9 * C, X0 - 0.3, (Z0 + Z1) / 2); cop(0.8, 9 * C, X1 + 0.3, (Z0 + Z1) / 2);
    /* neighbouring roofs, seen only from the yard */
    const c = _c('#5d6a66'), cs = Array(4).fill([c.r, c.g, c.b]), roof = (p, u) => b.quad('slate', p[0], p[1], p[2], p[3], u, cs);
    roof([[X0 - 0.4, 3.4, Z1], [X0 - 0.4, 3.4, Z0 - 0.5], [X0 - 5, 6.0, Z0 - 0.5], [X0 - 5, 6.0, Z1]], [[0, 0], [6, 0], [6, 2.4], [0, 2.4]]);
    b.box('stone', 9.5 * C, 1.0, 0.5, 25 * C, 3.5, Z1 + 0.5, '#aeb4a8'); roof([[31 * C, 4.5, Z1 + 0.3], [20 * C, 4.5, Z1 + 0.3], [20 * C, 7.2, Z1 + 5], [31 * C, 7.2, Z1 + 5]], [[0, 0], [7, 0], [7, 2.6], [0, 2.6]]);
    b.box('stone', 0.8, 1.6, 8 * C, X1 + 0.6, 3.4, 5.5 * C, '#c9ccc1'); b.box('stone', 0.7, 2.6, 0.7, X0 - 3.6, 4.6, 3 * C, '#8c908a');
    const tx = 41.5 * C, tz = 5.5 * C, band = (r0, r1, y0, y1, col) => { b.at(tx, (y0 + y1) / 2, tz).mesh('stone', new THREE.CylinderGeometry(r1, r0, y1 - y0, 30, 3, true), col, 14, (y1 - y0) / 2, 0).pop(); };
    band(5.3, 4.9, 4.68, 7.6, '#d9d6c8'); band(4.9, 4.45, 7.6, 10.6, '#a5342b'); band(4.45, 4.1, 10.6, 13.2, '#d9d6c8'); b.at(tx, 13.3, tz).mesh('metal', new THREE.CylinderGeometry(4.9, 4.5, 0.3, 30), IRON).pop();
    for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; b.rod('metal', 0.03, [tx + Math.cos(a) * 4.7, 13.4, tz + Math.sin(a) * 4.7], [tx + Math.cos(a) * 4.7, 14.4, tz + Math.sin(a) * 4.7], IRON, 4); } b.at(tx, 14.4, tz, 0, Math.PI / 2).mesh('metal', new THREE.TorusGeometry(4.7, 0.04, 5, 40), IRON).pop();
    b.cyl('glass', 2.7, 2.7, 2.6, tx, 13.5, tz, '#bfe0d6', 16, true); b.cyl('metal', 0.3, 3.0, 1.5, tx, 16.1, tz, '#a5342b', 16); b.ball('metal', 0.35, tx, 17.7, tz, IRON);
    const g = b.group(bake, false); S.add(g);
    this.towerGlow = glowSprite(9, 0xffffff, 0); this.towerGlow.position.set(tx, 14.8, tz); S.add(this.towerGlow);
    /* flags on the mast */
    this.flags = [0, 1, 2].map(i => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.64, 10, 1), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 })); m.position.set(propById.mast.x + 0.56, 4.55 - i * 0.78, propById.mast.z); S.add(m); return m; });
    /* sky */
    const cv = document.createElement('canvas'); cv.width = 8; cv.height = 256; const x = cv.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#0a1212'); gr.addColorStop(0.35, '#1d2f2d'); gr.addColorStop(0.5, '#' + new THREE.Color(FOG).getHexString()); gr.addColorStop(1, '#' + new THREE.Color(FOG).getHexString()); x.fillStyle = gr; x.fillRect(0, 0, 8, 256);
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; this.dome = new THREE.Mesh(new THREE.SphereGeometry(70, 20, 14), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, depthWrite: false })); this.dome.renderOrder = -10; S.add(this.dome);
    const moon = glowSprite(46, 0x9fc6bf, 0.32); moon.position.set(-34, 38, -46); this.dome.add(moon); const m2 = glowSprite(9, 0xdff5ee, 0.5); m2.position.copy(moon.position); this.dome.add(m2);
    /* rain */
    const n = this.q.low ? 220 : 420, p = new Float32Array(n * 6); this.rainN = n; this.rainP = []; for (let i = 0; i < n; i++) this.rainP.push([Math.random() * 16 - 8, Math.random() * 9, Math.random() * 16 - 8]);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x9fbdb8, transparent: true, opacity: 0.22, fog: false })); this.rain.frustumCulled = false; S.add(this.rain);
  }
  setFlags(code) { this.flags.forEach((m, i) => { const t = new THREE.CanvasTexture(flagCanvas(code[i])); t.encoding = THREE.sRGBEncoding; if (m.material.map) m.material.map.dispose(); m.material.map = t; m.material.needsUpdate = true; }); }
  buildSeaDoor() {
    const x = 1 * C, z = 27.4 * C, cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#3d5a57'); g.addColorStop(0.5, '#6f938d'); g.addColorStop(0.56, '#1c302e'); g.addColorStop(1, '#0d1a19'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); c.fillStyle = 'rgba(170,205,197,.35)'; for (let i = 0; i < 46; i++) c.fillRect(hash2(i, 1) * 128, 74 + hash2(i, 2) * 54, 4 + hash2(i, 3) * 16, 1);
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; const sea = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 2.9), new THREE.MeshBasicMaterial({ map: t })); sea.rotation.y = Math.PI / 2; sea.position.set(x + 0.03, -2.8 + 1.45, z); this.scene.add(sea);
    const b = new Geo(), bake = bakeAt(roomById.boat, false); b.at(x + 0.1, 0.12, z, Math.PI / 2); for (let i = 0; i < 11; i++) b.box('wood', 0.292, 2.9, 0.06, -1.5 + i * 0.3, -2.9, 0, '#8f3a2f'); for (const y of [-2.5, -1.5, -0.5]) b.box('metal', 3.3, 0.14, 0.03, 0, y, 0.045, IRON); b.pop();
    this.seaDoor = b.group((x, y, zz, nx, ny, nz, o) => bake(x, y, zz, nx, ny, nz, o)); this.scene.add(this.seaDoor);
    for (const m of this.seaDoor.children) { m.geometry.translate(0, -0.12, 0); } this.seaDoor.position.y = 0.12;
    const f = new Geo(); for (const s of [-1.75, 1.75]) f.box('wood', 0.2, 3.1, 0.2, x + 0.1, -2.8, z + s, WOOD2); f.box('wood', 0.24, 0.3, 3.8, x + 0.12, 0.12, z, WOOD2); this.scene.add(f.group(bake));
  }
  buildWater() {
    const n = this.waterN = paintTexture(this.q.low ? 128 : 256, 2.6, (u, v, o) => { o[0] = o[1] = o[2] = 1; o[3] = fbm(u, v, 5, 4) * 1.2; }).normal; n.repeat.set(9, 5);
    const m = new THREE.MeshStandardMaterial({ color: 0x1b3d38, roughness: 0.1, metalness: 0.25, normalMap: n, transparent: true, opacity: 0.84, emissive: 0x0b1a18, emissiveIntensity: 0.6 });
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(26 * C, 13 * C), m); this.water.rotation.x = -Math.PI / 2; this.water.position.set(13.5 * C, TIDE_Y[0], 23.5 * C); this.water.receiveShadow = true; this.scene.add(this.water); this.waterY = TIDE_Y[0];
  }
  buildLights() {
    const S = this.scene, low = this.q.low;
    this.hemi = new THREE.HemisphereLight(0x9fb4b4, 0x3a322a, 0.17); S.add(this.hemi);
    /* the Trimmer's beam: the only light that casts shadows on every setting */
    const s = this.beam = new THREE.SpotLight(0xffffff, 3.2, 17, 0.5, 0.45, 1.2); s.castShadow = true; s.shadow.mapSize.set(low ? 512 : 1024, low ? 512 : 1024); s.shadow.camera.near = 0.45; s.shadow.camera.far = 17; s.shadow.bias = -0.002; s.shadow.normalBias = 0.03; S.add(s); S.add(s.target);
    const t = this.torch = new THREE.SpotLight(0xffe2b8, 0, 15, 0.56, 0.75, 1.2); if (this.q.high) { t.castShadow = true; t.shadow.mapSize.set(1024, 1024); t.shadow.camera.near = 0.3; t.shadow.camera.far = 13; t.shadow.bias = -0.002; t.shadow.normalBias = 0.03; } S.add(t); S.add(t.target);
    this.spill = new THREE.PointLight(0x9fc4bb, 0.12, 3.6, 1.5); S.add(this.spill);
    this.pool = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffa95e, 0, 8, 1.4); S.add(l); return l; });
    /* the visible shaft */
    const g = new THREE.CylinderGeometry(1, 0.02, 1, 40, 10, true); g.translate(0, 0.5, 0); g.rotateX(Math.PI / 2);
    this.shaft = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { col: { value: new THREE.Color(1, 1, 1) }, k: { value: 0.3 }, len: { value: 10 }, t: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float vz; varying vec3 vn, vv, vw; void main(){ vz = position.z; vec4 w = modelMatrix * vec4(position,1.); vw = w.xyz; vec4 p = viewMatrix * w; vn = normalize(normalMatrix * normal); vv = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 col; uniform float k, len, t; varying float vz; varying vec3 vn, vv, vw; void main(){ float e = pow(abs(dot(normalize(vn), normalize(vv))), 1.6); float f = pow(1. - vz, 1.7) * (1. / (1. + vz * len * .22)); float n = .75 + .25 * sin(vw.x * 2.1 + t * .7 + sin(vw.y * 3. + t)) * sin(vw.z * 1.7 - t * .5); gl_FragColor = vec4(col * k * e * f * n, 1.); }'
    })); this.shaft.renderOrder = 5; S.add(this.shaft);
  }
  /* Parts fitted during play: the lens, the boat, the generator, plus broken glass and flares. */
  buildParts() {
    const S = this.scene, L = propById.lens, B = propById.boat; this.parts = {};
    const put = (k, x, y, z, ry = 0, rz = 0) => { const g = itemMesh(k); g.position.set(x, y, z); g.rotation.set(0, ry, rz); g.visible = false; S.add(g); this.parts[k] = g; };
    put('prism', L.x, L.y + 1.85, L.z + 0.86); put('carbon', L.x, L.y + 1.75, L.z, 0, Math.PI / 2); put('bung', B.x + 1.6, B.y + 0.42, B.z); put('oars', B.x - 0.8, B.y + 0.72, B.z - 0.2, Math.PI / 2, 0); this.parts.oars.rotation.set(Math.PI / 2, 0, -Math.PI / 2);
    const bb = new Geo(); PROP_BUILD.boat(bb, B); const ba = bakeAt(roomById.boat, true); this.boat = bb.group((x, y, z, nx, ny, nz, o) => ba(x + B.x, y + B.y, z + B.z, nx, ny, nz, o)); this.boat.position.set(B.x, B.y, B.z); S.add(this.boat); this.afloat = 0;
    this.arc = glowSprite(3, 0xffffff, 0); this.arc.position.set(L.x, L.y + 1.75, L.z); S.add(this.arc);
    this.pilot = glowSprite(0.5, 0xff4d38, 0.7); this.pilot.position.set(propById.generator.x + 0.65, 1.0, propById.generator.z + 0.48); S.add(this.pilot);
    this.casePrism = itemMesh('prism'); this.shards = [];
    this.torchModel = new THREE.Group(); const b = new Geo(); b.rod('metal', 0.02, [0, 0, 0.06], [0, 0, -0.07], '#4c5c55', 14); b.at(0, 0, -0.095, 0, Math.PI / 2).mesh('metal', new THREE.CylinderGeometry(0.022, 0.036, 0.06, 18), '#5c6e66').pop(); b.rod('brass', 0.038, [0, 0, -0.125], [0, 0, -0.14], '#77705a', 18); b.box('metal', 0.014, 0.01, 0.03, 0, 0.018, -0.03, RED); b.ball('cloth', 0.036, 0.006, -0.006, 0.06, '#5d4a34', 1, 0.95, 1.7, 16); b.ball('cloth', 0.016, -0.016, 0.022, 0.03, '#5d4a34', 0.9, 0.9, 2.2, 10); b.rod('cloth', 0.03, [0.012, -0.014, 0.1], [0.07, -0.12, 0.33], '#8f7c33', 14); b.rod('cloth', 0.037, [0.014, -0.018, 0.108], [0.022, -0.034, 0.14], '#76662a', 14); this.torchModel.add(b.group(null, false));
    this.torchModel.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); withBake(o.material); o.material.transparent = true; o.material.fog = false; o.renderOrder = 50; } });
    const first = this.torchModel.children[0].children[0]; first.renderOrder = 49; first.onBeforeRender = r => r.clearDepth();
    this.torchGlow = glowSprite(0.16, 0xffdfae, 0.9); this.torchGlow.position.set(0, 0, -0.14); this.torchGlow.renderOrder = 51; this.torchModel.add(this.torchGlow);
  }
  addShard(x, z) {
    const b = new Geo(); for (let i = 0; i < 12; i++) b.at((hash2(i, x * 9 | 0) - 0.5) * 0.8, 0.008, (hash2(i, z * 9 | 0) - 0.5) * 0.8, i, 0.1).box('brass', 0.05 + hash2(i, 3) * 0.05, 0.006, 0.03, 0, 0, 0, '#5f9a7d').pop();
    const g = b.group(null, false), y = floorAt(x, z); g.position.set(x, y, z); this.scene.add(g); const s = { x, z, g }; this.shards.push(s); return s;
  }
  clearDynamic() { this.shards.forEach(s => this.scene.remove(s.g)); this.shards = []; Object.values(this.items).forEach(g => this.scene.remove(g)); this.items = {}; this.pickups.forEach(p => this.scene.remove(p.g)); this.pickups = []; this.fx.forEach(f => this.scene.remove(f.g)); this.fx = []; }
  addItem(kind, x, y, z, ry = 0) { const g = itemMesh(kind); g.position.set(x, y, z); g.rotation.y = ry; const s = glowSprite(0.5, kind === 'note' ? 0xe4dcc3 : 0xffe2a8, 0.3); s.position.y = 0.06; g.add(s); g.userData.glint = s; this.scene.add(g); return g; }

  update(dt, cam, P_, H, S) {
    this.t += dt; const t = this.t, sc = this.scene;
    for (const k in this.doors) { const o = this.doors[k]; o.a = clamp(o.a + (o.open ? dt : -dt) * 2.6, 0, 1); o.g.rotation.y = o.base + smooth(o.a) * 1.75 * o.dir; }
    for (const l of this.lamps) { l.k = damp(l.k, l.on ? 1 : 0, 8, dt); const f = l.k * (0.9 + 0.1 * Math.sin(t * 11 + l.L.i)); l.flame.visible = l.k > 0.05; l.halo.material.opacity = 0.6 * f; }
    /* nearest lit things get the shared point lights */
    const lit = this.lamps.filter(l => l.k > 0.03).map(l => ({ x: l.L.x + l.L.nx * 0.25, y: l.L.y + 0.05, z: l.L.z + l.L.nz * 0.25, k: 1.5 * l.k * (0.93 + 0.07 * Math.sin(t * 9 + l.L.i * 3)), c: 0xffa95e, r: 9 }));
    for (const f of this.fx) if (f.light) lit.push({ x: f.g.position.x, y: f.g.position.y + 0.25, z: f.g.position.z, k: f.light * (0.8 + 0.3 * Math.random()), c: f.col, r: 11 });
    if (S && S.power) lit.push({ x: propById.generator.x + 0.6, y: 1.7, z: propById.generator.z + 0.7, k: 0.5, c: 0xffc58a, r: 6 });
    lit.sort((a, b) => Math.hypot(a.x - cam.x, a.y - cam.y, a.z - cam.z) - Math.hypot(b.x - cam.x, b.y - cam.y, b.z - cam.z));
    this.pool.forEach((p, i) => { const l = lit[i]; if (!l) { p.intensity = 0; return; } p.position.set(l.x, l.y, l.z); p.color.setHex(l.c); p.distance = l.r; p.intensity = l.k; });
    /* water */
    const ty = TIDE_Y[S ? Math.min(S.tide, 4) : 0]; this.waterY = damp(this.waterY, ty, 0.6, dt); this.water.position.y = this.waterY + Math.sin(t * 0.7) * 0.015; this.water.visible = this.waterY > -2.85; this.waterN.offset.set(t * 0.02, t * 0.013);
    /* she lifts off the slip once the water is deep enough */
    this.afloat = Math.max(0, this.waterY - propById.boat.y - 0.42); const by = propById.boat.y + this.afloat + (this.afloat > 0.02 ? Math.sin(t * 1.1) * 0.025 : 0); this.boat.position.y = by; this.boat.rotation.x = this.afloat > 0.02 ? Math.sin(t * 0.8) * 0.02 : 0; this.parts.bung.position.y = by + 0.42; this.parts.oars.position.y = by + 0.72;
    if (S) this.seaDoor.scale.y = lerp(1, 0.07, S.hoist);
    /* sky, rain, flags */
    const R = regionAt(cam.x, cam.z), out = R && (R.open || R.glass); this.dome.position.set(cam.x, cam.y, cam.z); this.dome.visible = !!out || (R && !!R.door); this.rain.visible = !!(R && R.open);
    if (this.rain.visible) { const a = this.rain.geometry.attributes.position; for (let i = 0; i < this.rainN; i++) { const p = this.rainP[i]; p[1] -= dt * 13; if (p[1] < 0) { p[1] += 9; } const x = cam.x + p[0], z = cam.z + p[2], q = regionAt(x, z), y = q && q.open ? p[1] : -50; a.setXYZ(i * 2, x, y, z); a.setXYZ(i * 2 + 1, x + 0.03, y + 0.32, z + 0.02); } a.needsUpdate = true; }
    this.flags.forEach((m, i) => { const a = m.geometry.attributes.position; for (let k = 0; k < a.count; k++) { const u = a.getX(k) / 0.96 + 0.5; a.setZ(k, Math.sin(u * 5 - t * 4 + i) * 0.07 * u); } a.needsUpdate = true; m.rotation.y = Math.sin(t * 0.6 + i) * 0.12; });
    this.pilot.material.color.setHex(S && S.power ? 0x7dffb0 : 0xff4d38);
    for (const k in this.items) { const g = this.items[k]; if (g.userData.glint) g.userData.glint.material.opacity = 0.16 + 0.14 * Math.sin(t * 2.4 + g.position.x); }
  }
}

/* ---- the rock seen from the water: title screen and endings -------------- */
class Exterior {
  constructor() {
    const S = this.scene = new THREE.Scene(); S.background = new THREE.Color(0x1c302d); S.fog = new THREE.FogExp2(0x1c302d, 0.0075); this.t = 0;
    const b = new Geo(), wash = '#ddd9ca', red = '#b03a2e';
    const rock = (x, y, z, r, sx, sy, sz, sd) => { const g = new THREE.IcosahedronGeometry(r, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), c = p.getY(i), d = p.getZ(i), n = fbm(a * 0.05 + sd + 2, d * 0.05 + c * 0.04 + 2, 4, 4), k = 0.62 + n * 0.75; p.setXYZ(i, a * k * sx, c * k * sy, d * k * sz); } g.computeVertexNormals(); b.at(x, y, z).mesh('rock', g, '#8f9c96', 6, 4, 0).pop(); };
    rock(0, -4, 0, 17, 1.7, 0.85, 1.2, 0); rock(-20, -5, 6, 9, 1.3, 0.8, 1, 0.3); rock(22, -5, -3, 9, 1.5, 0.75, 1, 0.6); rock(31, -5, 9, 4.5, 1.2, 0.9, 1, 0.8); rock(-33, -4, 1, 4, 1.4, 0.8, 1, 0.1);
    const tw = (y0, y1, r0, r1, c) => b.cyl('stone', r1, r0, y1 - y0, 4, y0, 0, c, 28, true); tw(6, 14, 4.2, 3.7, wash); tw(14, 20, 3.7, 3.35, red); tw(20, 26, 3.35, 3.0, wash); tw(26, 30, 3.0, 2.8, red); b.cyl('metal', 4.0, 3.2, 0.7, 4, 30, 0, '#2b3834', 28);
    for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; b.rod('metal', 0.05, [4 + Math.cos(a) * 3.8, 30.6, Math.sin(a) * 3.8], [4 + Math.cos(a) * 3.8, 32, Math.sin(a) * 3.8], '#2b3834', 4); } b.at(4, 32, 0, 0, Math.PI / 2).mesh('metal', new THREE.TorusGeometry(3.8, 0.06, 5, 36), '#2b3834').pop();
    b.cyl('glow', 1.9, 1.9, 3.6, 4, 30.7, 0, '#dff5ea', 16, true); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; b.rod('metal', 0.09, [4 + Math.cos(a) * 2, 30.6, Math.sin(a) * 2], [4 + Math.cos(a) * 2, 34.4, Math.sin(a) * 2], '#2b3834', 4); } b.lathe('metal', [[2.5, 0], [2.2, 0.5], [0.8, 1.9], [0.4, 2.1], [0.4, 2.7], [0.001, 3.1]], 4, 34.3, 0, red, 20); b.rod('metal', 0.05, [4, 37, 0], [4, 40, 0], '#2b3834', 5);
    const house = (x, y, z, w, h, d, ry, n) => { b.at(x, y, z, ry); b.box('stone', w, h, d, 0, 0, 0, wash); const c = b.tint('#4b5854', 0), q = [c, c, c, c], u = [[0, 0], [w / 2, 0], [w / 2, 2], [0, 2]], r = d * 0.55; b.quad('slate', [-w / 2 - 0.3, h, d / 2 + 0.3], [w / 2 + 0.3, h, d / 2 + 0.3], [w / 2 + 0.3, h + r, 0], [-w / 2 - 0.3, h + r, 0], u, q); b.quad('slate', [w / 2 + 0.3, h, -d / 2 - 0.3], [-w / 2 - 0.3, h, -d / 2 - 0.3], [-w / 2 - 0.3, h + r, 0], [w / 2 + 0.3, h + r, 0], u, q); const cw = b.tint(wash, 0), qw = [cw, cw, cw, cw]; for (const s of [-1, 1]) b.quad('stone', [s * w / 2, h, s * d / 2], [s * w / 2, h, -s * d / 2], [s * w / 2, h + r, 0], [s * w / 2, h + r, 0], u, qw); b.box('stone', 0.9, r + 1.6, 0.9, w * 0.3, h, 0, red); for (let i = 0; i < n; i++) { b.box('wood', 0.8, 1.1, 0.06, -w / 2 + (i + 0.7) * w / n * 0.95, h * 0.42, d / 2 + 0.02, '#1b2623'); if (i === 1) b.box('glow', 0.66, 0.96, 0.02, -w / 2 + (i + 0.7) * w / n * 0.95, h * 0.42 + 0.07, d / 2 + 0.06, '#ffb35e', 0); } b.pop(); };
    house(-10, 7.6, 3, 11, 4, 6, 0.12, 4); house(-3.6, 8.2, 5, 5, 3.4, 5, 0.05, 2); house(13.5, 7, 3, 7, 3.6, 5.5, -0.15, 3); b.box('stone', 24, 1.6, 0.6, 1, 7.6, 9.4, wash); house(-19, 1.2, 9.5, 6, 3.4, 5, 0.3, 1);
    b.at(16, 11.2, 4.5, 0.4, Math.PI / 2).mesh('metal', new THREE.CylinderGeometry(1.3, 0.35, 3, 18, 1, true), red).pop();
    this.grp = b.group((x, y, z, nx, ny, nz, o) => { const m = Math.max(0, nx * -0.5 + ny * 0.55 + nz * 0.62), f = clamp((y + 3) / 9, 0.2, 1), k = (0.035 + m * 0.26) * f; o[0] = k * 0.92; o[1] = k * 1.0; o[2] = k * 0.96; }, false); S.add(this.grp);
    S.add(new THREE.HemisphereLight(0x9cc4bc, 0x1a2421, 0.12)); this.key = new THREE.PointLight(0xffffff, 1.2, 34, 1.3); this.key.position.set(4, 33, 5); S.add(this.key);
    const sm = new THREE.MeshStandardMaterial({ color: 0x1c3a36, roughness: 0.22, metalness: 0.35, normalMap: null, emissive: 0x10201e, emissiveIntensity: 1 }); this.seaN = paintTexture(256, 5, (u, v, o) => { o[0] = o[1] = o[2] = 1; o[3] = fbm(u, v, 6, 5) * 1.4; }).normal; this.seaN.repeat.set(26, 26); sm.normalMap = this.seaN; this.sea = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), sm); this.sea.rotation.x = -Math.PI / 2; S.add(this.sea);
    const moonL = new THREE.DirectionalLight(0xa9d0c8, 0.5); moonL.position.set(-40, 30, -60); S.add(moonL);
    const moon = glowSprite(120, 0x9fc9c0, 0.34); moon.position.set(-60, 66, -190); S.add(moon);
    /* the sweeping beam */
    this.sweep = new THREE.Group(); this.sweep.position.set(4, 32.5, 0); S.add(this.sweep); this.bm = [];
    for (const s of [0, Math.PI]) { const g = new THREE.CylinderGeometry(9, 0.7, 130, 28, 1, true); g.translate(0, 65, 0); g.rotateX(Math.PI / 2); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { col: { value: new THREE.Color(0xe9fff6) }, k: { value: 0.5 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float vz; varying vec3 vn, vv; void main(){ vz = position.z / 130.; vec4 p = modelViewMatrix * vec4(position,1.); vn = normalize(normalMatrix * normal); vv = normalize(-p.xyz); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform vec3 col; uniform float k; varying float vz; varying vec3 vn, vv; void main(){ float e = pow(abs(dot(normalize(vn), normalize(vv))), 2.); gl_FragColor = vec4(col * k * e * pow(1. - vz, 1.6), 1.); }' })); m.rotation.y = s; m.rotation.x = 0.02; this.sweep.add(m); this.bm.push(m); }
    this.halo = glowSprite(26, 0xeafff6, 0.6); this.halo.position.copy(this.sweep.position); S.add(this.halo);
    this.mist = []; for (let i = 0; i < 7; i++) { const s = glowSprite(1, 0x6f958d, 0.13); s.scale.set(90, 16, 1); s.position.set(-70 + i * 23, 1 + (i % 3) * 2, 12 + (i % 2) * 18); S.add(s); this.mist.push(s); }
    this.ship = glowSprite(5, 0xffd9a0, 0); this.ship.position.set(70, 4, 20); S.add(this.ship); this.ship2 = glowSprite(3, 0xff5a44, 0); S.add(this.ship2);
    this.mode = 'title';
  }
  set(mode) { this.mode = mode; this.t = 0; }
  update(dt, cam, aspect) {
    this.t += dt; const t = this.t, m = this.mode, wide = clamp((aspect - 0.6) / 1.2, 0, 1), bob = Math.sin(t * 0.5) * 0.35;
    this.seaN.offset.set(t * 0.012, t * 0.02); this.mist.forEach((s, i) => { s.position.x = -80 + ((i * 25 + t * (0.8 + i * 0.1)) % 170); });
    this.sweep.rotation.y = t * (m === 'over' ? 0.18 : 0.42); const f = Math.pow(Math.abs(Math.cos(this.sweep.rotation.y + 0.15)), 14), lit = m === 'lit' ? 1.25 : m === 'away' ? Math.max(0, 1 - t * 0.12) : 1;
    const col = m === 'over' ? 0xff5140 : 0xe9fff6; this.halo.material.color.setHex(col); this.halo.material.opacity = (0.4 + 0.6 * f) * lit; this.bm.forEach(b => { b.material.uniforms.col.value.setHex(col); b.material.uniforms.k.value = 0.55 * lit; }); this.key.color.setHex(col); this.key.intensity = (0.6 + f) * lit;
    let px = lerp(-2, -16, wide), pz = lerp(118, 74, wide), py = 5.5 + bob, lx = lerp(3, -13, wide), ly = lerp(4, 18.5, wide);
    if (m === 'away') pz += Math.min(t * 2.2, 70); if (m === 'lit') pz += 8; if (m === 'over') { py = Math.max(1.2, 5.5 - t * 0.4) + bob * 0.4; }
    this.ship.material.opacity = m === 'lit' ? clamp((t - 2) * 0.3, 0, 0.9) : 0; this.ship.position.set(58 - Math.min(t * 1.4, 26), 3.4 + bob * 0.4, 26); this.ship2.material.opacity = this.ship.material.opacity; this.ship2.position.set(this.ship.position.x + 3.4, 5.4 + bob * 0.4, 26);
    cam.position.set(px + Math.sin(t * 0.13) * 1.6, py, pz); cam.lookAt(lx, ly, 0); cam.rotation.z += Math.sin(t * 0.41) * 0.012;
  }
}
