'use strict';
/* Furniture. Each builder works in local space: origin on the floor, front facing +z. */
const WOOD = '#86603f', WOOD2 = '#644a34', PALE = '#a78d69', IRON = '#59645f', GREEN = '#5b7c69', RED = '#b23c30', BONE = '#ddd6c2', BRASS = '#b9924c', RUST = '#6e412b', CANVAS = '#7d7a66', ROPE = '#8b7650';

const PROP_BUILD = {
  bunkbed(b, o) {
    for (const x of [-0.97, 0.97]) for (const z of [-0.44, 0.44]) b.box('wood', 0.07, 1.85, 0.07, x, 0, z, WOOD);
    for (const y of [0.48, 1.32]) {
      b.box('wood', 1.95, 0.1, 0.05, 0, y - 0.04, 0.44, WOOD); b.box('wood', 1.95, 0.1, 0.05, 0, y - 0.04, -0.44, WOOD);
      b.box('cloth', 1.86, 0.13, 0.84, 0, y, 0, '#a39b83'); b.box('cloth', 0.4, 0.09, 0.6, -0.7, y + 0.12, 0, BONE);
      b.at(0.25, y + 0.09, 0.02, 0, 0, 0).box('cloth', 1.3, 0.09, 0.9, 0, 0, 0, y > 1 ? '#5b2f2a' : '#4a5a4f').pop();
      b.box('cloth', 1.2, 0.26, 0.02, 0.28, y - 0.16, 0.465, y > 1 ? '#54302b' : '#46564b');
    }
    for (let i = 0; i < 4; i++) b.box('wood', 0.3, 0.035, 0.04, 0.78, 0.35 + i * 0.3, 0.48, WOOD2);
  },
  trunk(b) {
    b.box('wood', 0.92, 0.36, 0.47, 0, 0, 0, '#5b3c28'); b.box('wood', 0.95, 0.12, 0.5, 0, 0.37, 0, '#6b4830');
    for (const x of [-0.34, 0.34]) b.box('brass', 0.05, 0.5, 0.515, x, 0, 0, IRON); b.box('brass', 0.1, 0.12, 0.03, 0, 0.3, 0.25, BRASS);
  },
  locker(b) {
    b.box('metal', 0.8, 2.0, 0.58, 0, 0.04, -0.02, GREEN); b.box('metal', 0.72, 1.86, 0.03, 0, 0.1, 0.285, '#6a8f7b');
    for (let i = 0; i < 5; i++) { b.box('metal', 0.5, 0.022, 0.012, 0, 1.55 + i * 0.055, 0.305, '#16201b', 0); b.box('metal', 0.5, 0.022, 0.012, 0, 0.3 + i * 0.055, 0.305, '#16201b', 0); }
    b.box('brass', 0.035, 0.2, 0.05, 0.27, 0.95, 0.32, BRASS);
  },
  table(b) { b.box('wood', 1.1, 0.05, 0.7, 0, 0.71, 0, PALE); legs(b, 1.0, 0.6, 0.71, WOOD); b.box('cloth', 0.36, 0.008, 0.26, 0.2, 0.76, 0.05, BONE); mug(b, -0.3, 0.76, 0.1); },
  longtable(b) {
    b.box('wood', 2.4, 0.06, 0.9, 0, 0.72, 0, PALE); legs(b, 2.2, 0.75, 0.72, WOOD);
    for (const z of [-0.72, 0.72]) { b.box('wood', 1.9, 0.045, 0.26, 0, 0.42, z, WOOD); b.box('wood', 0.05, 0.42, 0.22, -0.8, 0, z, WOOD2); b.box('wood', 0.05, 0.42, 0.22, 0.8, 0, z, WOOD2); }
    for (let i = 0; i < 3; i++) { b.cyl('metal', 0.13, 0.09, 0.025, -0.8 + i * 0.75, 0.78, 0.12 - (i % 2) * 0.3, BONE, 14); mug(b, -0.55 + i * 0.7, 0.78, -0.15); }
  },
  sealed(b) { crate(b, 0.88, 0.66, 0.66, PALE); for (const z of [0.345, -0.345]) b.box('metal', 0.9, 0.05, 0.02, 0, 0.3, z, IRON); },
  range(b) {
    b.box('metal', 1.5, 0.86, 0.72, 0, 0.06, 0, '#252b29'); b.box('metal', 1.54, 0.05, 0.76, 0, 0.9, 0, '#33403b');
    for (const x of [-0.42, 0.42]) { b.box('metal', 0.56, 0.42, 0.03, x, 0.3, 0.37, '#343c39'); b.box('brass', 0.3, 0.03, 0.04, x, 0.66, 0.4, BRASS); }
    b.box('glow', 0.4, 0.05, 0.012, -0.42, 0.38, 0.39, '#ff6a2a', 0); b.box('glow', 0.4, 0.03, 0.012, -0.42, 0.48, 0.39, '#c9431a', 0);
    b.cyl('metal', 0.1, 0.1, 2.0, 0.5, 0.9, -0.2, '#222826', 12); b.cyl('metal', 0.14, 0.17, 0.2, -0.35, 0.95, 0, '#4b5653', 14); b.rod('metal', 0.012, [-0.2, 1.1, 0], [-0.05, 1.16, 0], '#4b5653');
    b.ring('brass', 0.012 + 0.74, 0.012, 0, 0.8, 0.4, BRASS, 0, 0, 3);
  },
  counter(b, o) {
    b.box('wood', 1.78, 0.84, 0.56, 0, 0, -0.02, '#4c5d52'); b.box('wood', 1.82, 0.06, 0.64, 0, 0.86, 0, PALE);
    for (const x of [-0.58, 0, 0.58]) { b.box('wood', 0.5, 0.62, 0.025, x, 0.1, 0.27, '#56695d'); b.box('brass', 0.03, 0.08, 0.03, x + 0.18, 0.45, 0.295, BRASS); }
    if (o.sink) { b.box('metal', 0.6, 0.03, 0.42, 0.1, 0.92, 0, '#1a211f', 0); b.rod('brass', 0.018, [0.1, 0.92, -0.24], [0.1, 1.25, -0.24], BRASS); b.rod('brass', 0.018, [0.1, 1.25, -0.24], [0.1, 1.2, -0.05], BRASS); }
    else { b.box('wood', 0.42, 0.03, 0.28, -0.45, 0.92, 0.02, WOOD); b.cyl('metal', 0.07, 0.07, 0.17, 0.62, 0.92, -0.1, RED, 12); b.cyl('metal', 0.06, 0.06, 0.13, 0.42, 0.92, -0.14, GREEN, 12); }
  },
  dresser(b) {
    b.box('wood', 1.2, 0.9, 0.48, 0, 0, 0, '#5a4430'); b.box('wood', 1.2, 0.04, 0.5, 0, 0.9, 0, PALE); b.box('wood', 1.2, 0.98, 0.04, 0, 0.92, -0.2, WOOD2);
    for (const x of [-0.58, 0.58]) b.box('wood', 0.04, 0.98, 0.26, x, 0.92, -0.1, WOOD);
    for (const y of [1.28, 1.6]) { b.box('wood', 1.16, 0.03, 0.24, 0, y, -0.1, WOOD); for (let i = 0; i < 5; i++) b.at(-0.44 + i * 0.22, y + 0.12, -0.12, 0, Math.PI / 2 - 0.25).mesh('metal', new THREE.CylinderGeometry(0.09, 0.09, 0.014, 14), i % 3 ? BONE : '#7a9488').pop(); }
    for (const x of [-0.3, 0.3]) { b.box('wood', 0.54, 0.56, 0.02, x, 0.12, 0.24, '#664d37'); b.ball('brass', 0.022, x + (x < 0 ? 0.2 : -0.2), 0.42, 0.265, BRASS); }
  },
  barrel(b) { barrel(b, 0, 0, 0); },
  drums(b) { for (const x of [-0.36, 0.36]) { b.cyl('metal', 0.31, 0.31, 0.92, x, 0, 0, x < 0 ? RED : '#4d5f56', 18); for (const y of [0.28, 0.6, 0.9]) b.ring('metal', 0.31, 0.014, x, y, 0, IRON); b.cyl('brass', 0.03, 0.03, 0.04, x + 0.14, 0.92, 0.08, BRASS, 8); } },
  rack(b) {
    for (const x of [-1.12, 0, 1.12]) for (const z of [-0.24, 0.24]) b.box('metal', 0.045, 2.08, 0.045, x, 0, z, IRON);
    for (const y of [0.15, 0.78, 1.4, 2.02]) b.box('wood', 2.28, 0.035, 0.52, 0, y, 0, PALE);
    b.box('wood', 2.24, 1.8, 0.02, 0, 0.2, 0, WOOD2);
    for (let s = 0; s < 3; s++) for (let i = 0; i < 7; i++) for (const z of [-0.14, 0.14]) {
      const k = hash2(i + s * 9, z > 0 ? 3 : 7), x = -0.98 + i * 0.31, y = [0.185, 0.815, 1.435][s];
      if (k < 0.3) b.cyl('metal', 0.07, 0.07, 0.22 + k * 0.4, x, y, z, k < 0.15 ? RED : '#7e8a80', 10); else if (k < 0.55) b.box('wood', 0.22, 0.2 + k * 0.2, 0.18, x, y, z, WOOD); else if (k < 0.8) { b.cyl('metal', 0.075, 0.085, 0.2, x, y, z, GREEN, 10); b.cyl('metal', 0.02, 0.05, 0.09, x, y + 0.2, z, GREEN, 8); }
    }
  },
  tidy(b) {
    b.box('wood', 1.7, 1.66, 0.03, 0, 0.04, -0.17, '#3d5147'); for (const x of [-0.84, 0.84]) b.box('wood', 0.04, 1.7, 0.38, x, 0, 0, '#486052');
    for (const y of [0.3, 0.86, 1.42]) b.box('wood', 1.68, 0.035, 0.38, 0, y, 0, '#587262'); b.box('metal', 0.9, 0.16, 0.02, 0, 1.52, -0.14, BONE);
  },
  hooks(b) {
    b.box('wood', 1.4, 0.1, 0.03, 0, 1.7, -0.1, WOOD2);
    for (let i = 0; i < 3; i++) { const x = -0.45 + i * 0.45; b.rod('brass', 0.012, [x, 1.74, -0.09], [x, 1.7, 0.02], BRASS); if (i !== 1) { b.at(x, 0.62, -0.02, 0, 0, 0.02).mesh('cloth', new THREE.CylinderGeometry(0.1, 0.24, 1.06, 9, 1, true), i ? '#39453b' : '#7c6a2f', 2, 1).pop(); } }
  },
  crates(b) { b.at(-0.24, 0, 0, 0.08); crate(b, 0.68, 0.62, 0.68, WOOD); b.pop(); b.at(0.4, 0, 0.04, -0.12); crate(b, 0.52, 0.5, 0.6, PALE); b.pop(); b.at(-0.2, 0.63, 0, -0.2); crate(b, 0.6, 0.56, 0.58, PALE); b.pop(); },
  bench(b) {
    b.box('wood', 1.7, 0.08, 0.6, 0, 0.78, 0, WOOD); legs(b, 1.55, 0.48, 0.78, WOOD2, 0.09); b.box('wood', 1.5, 0.03, 0.44, 0, 0.22, 0, WOOD2);
    b.box('metal', 0.18, 0.12, 0.26, -0.62, 0.86, 0.14, '#41524b'); b.rod('metal', 0.012, [-0.76, 0.93, 0.28], [-0.48, 0.93, 0.28], IRON); b.box('metal', 0.36, 0.18, 0.2, 0.55, 0.25, 0, RED);
    b.box('wood', 1.6, 0.6, 0.02, 0, 1.1, -0.28, '#54422f'); for (let i = 0; i < 6; i++) b.box('metal', 0.03, 0.2 + hash2(i, 4) * 0.2, 0.02, -0.65 + i * 0.26, 1.2, -0.26, '#76807c');
  },
  pew(b) { b.box('wood', 1.5, 0.05, 0.36, 0, 0.4, 0, PALE); for (const x of [-0.62, 0.62]) b.box('wood', 0.05, 0.4, 0.32, x, 0, 0, WOOD); pair(b, 0.2, 0, 0.02); },
  tub(b) {
    b.lathe('metal', [[0.001, 0.1], [0.3, 0.1], [0.38, 0.2], [0.42, 0.6], [0.45, 0.62], [0.45, 0.58], [0.4, 0.58], [0.36, 0.22], [0.001, 0.16]], -0.42, 0, 0, BONE, 18); b.lathe('metal', [[0.001, 0.1], [0.3, 0.1], [0.38, 0.2], [0.42, 0.6], [0.45, 0.62], [0.45, 0.58], [0.4, 0.58], [0.36, 0.22], [0.001, 0.16]], 0.42, 0, 0, BONE, 18);
    b.box('metal', 0.86, 0.04, 0.8, 0, 0.13, 0, BONE); for (const z of [-0.41, 0.41]) b.box('metal', 0.86, 0.46, 0.04, 0, 0.15, z, BONE); b.box('metal', 1.5, 0.01, 0.7, 0, 0.42, 0, '#16211e', 0);
    b.rod('brass', 0.02, [0.9, 0.62, 0], [0.9, 0.95, 0], BRASS); b.rod('brass', 0.02, [0.9, 0.95, 0], [0.7, 0.9, 0], BRASS);
  },
  basins(b) {
    b.box('metal', 1.6, 0.05, 0.5, 0, 0.82, 0, BONE); b.box('metal', 1.6, 0.5, 0.03, 0, 0.87, -0.23, BONE);
    for (const x of [-0.4, 0.4]) { b.lathe('metal', [[0.001, 0.68], [0.16, 0.7], [0.22, 0.86], [0.24, 0.875], [0.24, 0.85]], x, 0, 0.02, BONE, 16); b.rod('metal', 0.03, [x, 0, 0], [x, 0.7, 0], IRON); b.rod('brass', 0.014, [x, 0.87, -0.2], [x, 1.02, -0.2], BRASS); b.rod('brass', 0.014, [x, 1.02, -0.2], [x, 1.0, -0.06], BRASS); b.box('metal', 0.42, 0.5, 0.015, x, 1.35, -0.235, '#5c6e69'); }
  },
  sheet(b) {
    b.rod('wood', 0.012, [-1.2, 2.05, 0], [1.2, 2.05, 0], ROPE);
    const g = new THREE.PlaneGeometry(2.0, 1.6, 24, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 9) * 0.04 * (1 - p.getY(i) * 0.4)); g.computeVertexNormals();
    b.at(0, 1.25, 0).mesh('cloth', g, '#b9b5a2', 3, 2).pop();
  },
  radiodesk(b) {
    b.box('wood', 1.8, 0.06, 0.7, 0, 0.72, 0, WOOD); b.box('wood', 0.45, 0.72, 0.62, -0.65, 0, 0, WOOD2); b.box('wood', 0.45, 0.72, 0.62, 0.65, 0, 0, WOOD2);
    b.box('metal', 1.0, 0.62, 0.4, -0.2, 0.78, -0.12, '#37443f'); b.box('metal', 0.5, 0.5, 0.36, 0.6, 0.78, -0.14, '#37443f');
    b.cyl('metal', 0.001, 0.001, 0.001, 0, 0, 0, IRON, 3);
    for (let i = 0; i < 3; i++) b.at(-0.5 + i * 0.3, 1.2, 0.09, 0, Math.PI / 2).mesh('brass', new THREE.CylinderGeometry(0.075, 0.08, 0.03, 16), BONE).pop();
    for (let i = 0; i < 6; i++) b.at(-0.6 + i * 0.16, 0.93, 0.095, 0, Math.PI / 2).mesh('metal', new THREE.CylinderGeometry(0.03, 0.035, 0.04, 10), '#161c1a').pop();
    b.box('glow', 0.32, 0.08, 0.01, 0.58, 1.08, 0.045, '#e8b66a', 0); b.box('glow', 0.02, 0.02, 0.01, 0.42, 0.95, 0.045, '#ff4d38', 0);
    b.box('metal', 0.1, 0.05, 0.16, 0.1, 0.78, 0.24, BRASS); mug(b, 0.75, 0.78, 0.2);
  },
  chart(b) { b.box('wood', 1.5, 0.05, 0.8, 0, 0.85, 0, WOOD); b.box('wood', 1.4, 0.4, 0.7, 0, 0.45, 0, WOOD2); legs(b, 1.35, 0.66, 0.46, WOOD); b.box('cloth', 1.1, 0.008, 0.6, 0, 0.9, 0, '#b6b093'); b.rod('brass', 0.015, [-0.4, 0.92, 0.2], [0.2, 0.92, -0.1], BRASS); for (const y of [0.5, 0.62, 0.74]) b.box('brass', 0.16, 0.02, 0.02, 0, y, 0.36, BRASS); },
  cabinet(b) { b.box('wood', 0.9, 1.3, 0.42, 0, 0.03, 0, '#506459'); b.box('wood', 0.94, 0.04, 0.46, 0, 1.31, 0, PALE); for (const x of [-0.21, 0.21]) { b.box('wood', 0.38, 1.14, 0.02, x, 0.1, 0.215, '#5d7467'); b.ball('brass', 0.02, x * 0.25, 0.7, 0.24, BRASS); } },
  desk(b) {
    b.box('wood', 1.6, 0.06, 0.8, 0, 0.74, 0, '#6d4630'); for (const x of [-0.58, 0.58]) { b.box('wood', 0.4, 0.74, 0.7, x, 0, 0, '#593a28'); for (let i = 0; i < 3; i++) { b.box('wood', 0.34, 0.2, 0.015, x, 0.06 + i * 0.225, 0.355, '#6d4a34'); b.box('brass', 0.1, 0.02, 0.02, x, 0.16 + i * 0.225, 0.37, BRASS); } }
    b.box('cloth', 0.56, 0.02, 0.4, 0, 0.8, 0.08, '#29453a'); b.cyl('brass', 0.03, 0.09, 0.03, 0.55, 0.8, -0.15, BRASS, 12); b.rod('brass', 0.012, [0.55, 0.82, -0.15], [0.55, 1.12, -0.15], BRASS); b.lathe('metal', [[0.03, 0.12], [0.12, 0.02], [0.14, 0]], 0.55, 1.06, -0.15, GREEN, 14);
  },
  bookcase(b) {
    b.box('wood', 1.4, 2.1, 0.03, 0, 0, -0.19, WOOD2); for (const x of [-0.68, 0.68]) b.box('wood', 0.05, 2.1, 0.4, x, 0, 0, WOOD); for (const y of [0.04, 0.44, 0.84, 1.24, 1.64, 2.06]) b.box('wood', 1.34, 0.035, 0.38, 0, y, 0, WOOD);
    for (let s = 0; s < 5; s++) { let x = -0.62; while (x < 0.55) { const k = hash2(x * 100 | 0, s + 11), w = 0.035 + k * 0.04, h = 0.24 + k * 0.08; if (k > 0.1) b.box('cloth', w, h, 0.22, x, 0.075 + s * 0.4, 0, ['#5e2a24', '#2f4a3f', '#7a6a47', '#40403a', '#6b5136'][(k * 50 | 0) % 5]); x += w + 0.006; } }
  },
  lenscase(b) {
    b.box('wood', 0.9, 0.7, 0.5, 0, 0, 0, '#5e3f2b'); b.box('cloth', 0.8, 0.03, 0.4, 0, 0.7, 0, '#6f1f1c');
    for (const x of [-0.42, 0.42]) for (const z of [-0.22, 0.22]) b.box('brass', 0.03, 0.78, 0.03, x, 0.7, z, BRASS); b.box('wood', 0.9, 0.05, 0.5, 0, 1.45, 0, '#5e3f2b');
    b.box('glass', 0.82, 0.72, 0.01, 0, 0.72, -0.22, '#9fc4b8');
  },
  compressor(b) {
    b.box('metal', 3.0, 0.16, 1.5, 0, 0, 0, '#2d3532'); b.at(0, 1.05, -0.15, 0, 0, Math.PI / 2).mesh('metal', new THREE.CylinderGeometry(0.62, 0.62, 2.2, 22), '#7b2a22', 4, 2).pop();
    for (const x of [-1.1, 1.1]) { b.ball('metal', 0.62, x, 1.05, -0.15, '#7b2a22', 0.45, 1, 1, 18); b.at(x * 0.88, 1.05, -0.15, 0, 0, Math.PI / 2).mesh('metal', new THREE.TorusGeometry(0.63, 0.03, 6, 24), IRON).pop(); b.box('metal', 0.14, 0.5, 0.9, x * 0.7, 0.16, -0.15, IRON); }
    b.cyl('brass', 0.14, 0.14, 0.02, 0.3, 1.0, 0.5, BONE, 16); b.at(0.3, 1.2, 0.5, 0, Math.PI / 2).mesh('brass', new THREE.CylinderGeometry(0.15, 0.15, 0.06, 18), BRASS).pop(); b.at(0.3, 1.2, 0.535, 0, Math.PI / 2).mesh('metal', new THREE.CylinderGeometry(0.125, 0.125, 0.01, 18), BONE).pop();
    b.cyl('metal', 0.12, 0.12, 2.4, -0.5, 1.6, -0.15, '#4a5652', 14); for (const y of [2.0, 2.8, 3.5]) b.ring('metal', 0.13, 0.025, -0.5, y, -0.15, IRON);
    b.at(-1.0, 0.55, 0.58, 0, Math.PI / 2).mesh('metal', new THREE.TorusGeometry(0.38, 0.045, 8, 24), IRON).pop(); b.box('metal', 0.5, 0.5, 0.34, -0.3, 0.16, 0.5, '#40504a'); b.rod('brass', 0.03, [-0.1, 0.5, 0.5], [0.9, 0.5, 0.5], BRASS);
  },
  generator(b) {
    b.box('metal', 2.3, 0.14, 1.05, 0, 0, 0, '#2d3532'); b.at(-0.35, 0.68, 0, 0, 0, Math.PI / 2).mesh('metal', new THREE.CylinderGeometry(0.44, 0.44, 1.1, 20), '#41594d', 3, 1).pop(); for (let i = 0; i < 6; i++) b.at(-0.8 + i * 0.18, 0.68, 0, Math.PI / 2).mesh('metal', new THREE.TorusGeometry(0.45, 0.018, 5, 22), IRON).pop();
    b.box('metal', 0.7, 0.95, 0.8, 0.65, 0.14, 0, '#37493f'); for (let i = 0; i < 4; i++) b.cyl('metal', 0.05, 0.05, 0.18, 0.42 + i * 0.15, 1.09, 0, RUST, 8);
    b.box('metal', 0.42, 0.4, 0.05, 0.65, 0.5, 0.42, '#1f2825'); b.at(-0.98, 0.68, 0, Math.PI / 2).mesh('metal', new THREE.TorusGeometry(0.34, 0.05, 8, 24), RED).pop(); b.rod('brass', 0.02, [-1.0, 0.68, 0], [-1.12, 0.68, 0], BRASS); b.rod('metal', 0.018, [-1.12, 0.68, 0], [-1.12, 0.98, 0], IRON);
  },
  mast(b) {
    b.cyl('metal', 0.9, 1.0, 0.16, 0, 0, 0, '#8d9088', 8); b.cyl('wood', 0.06, 0.09, 7.6, 0, 0.1, 0, BONE, 12); b.rod('wood', 0.035, [-1.3, 6.2, 0], [1.3, 6.2, 0], BONE); b.rod('wood', 0.008, [0.62, 6.2, 0], [0.12, 0.9, 0], ROPE); b.rod('wood', 0.008, [-1.2, 6.2, 0], [-0.1, 1.0, 0], ROPE); b.ball('brass', 0.1, 0, 7.75, 0, BRASS);
  },
  cistern(b) { b.lathe('stone', [[0.85, 0], [0.85, 0.96], [0.82, 1.0], [0.68, 1.0], [0.66, 0.9], [0.66, 0.3]], 0, 0, 0, '#b9bcb2', 22); b.cyl('metal', 0.66, 0.66, 0.02, 0, 0.74, 0, '#0e1715', 22); b.box('wood', 1.7, 0.05, 0.6, 0, 1.0, -0.3, WOOD); },
  lowwall(b) { b.box('stone', 2.6, 0.94, 0.36, 0, 0, 0, '#b4b8ae'); b.box('stone', 2.66, 0.1, 0.44, 0, 0.94, 0, '#d4d5ca'); },
  coal(b) { b.box('wood', 1.9, 1.0, 0.05, 0, 0, 0.5, WOOD2); for (const x of [-0.92, 0.92]) b.box('wood', 0.05, 1.1, 1.05, x, 0, 0, WOOD2); for (let i = 0; i < 34; i++) b.ball('metal', 0.09 + hash2(i, 1) * 0.1, (hash2(i, 2) - 0.5) * 1.6, 0.72 + hash2(i, 3) * 0.2, (hash2(i, 4) - 0.5) * 0.8, '#161a19', 1, 0.8, 1, 5); },
  shed(b) { b.box('wood', 1.56, 1.96, 0.94, 0, 0, -0.02, '#4c5d54'); b.at(0, 2.02, 0, 0, 0.1).box('metal', 1.76, 0.05, 1.16, 0, 0, 0, RUST).pop(); b.box('wood', 0.84, 1.75, 0.03, 0, 0.06, 0.47, '#62756a'); for (const y of [0.4, 1.4]) b.box('wood', 0.8, 0.1, 0.02, 0, y, 0.49, WOOD); b.box('brass', 0.12, 0.03, 0.05, 0.32, 0.95, 0.5, BRASS); },
  oarrack(b) { for (const y of [0.9, 1.7]) { b.box('wood', 1.2, 0.09, 0.05, 0, y, -0.12, WOOD2); for (const x of [-0.45, 0, 0.45]) b.rod('metal', 0.014, [x, y + 0.04, -0.1], [x, y + 0.09, 0.08], IRON); } },
  cart(b) { b.box('wood', 1.3, 0.3, 0.75, 0.1, 0.55, 0, WOOD); b.box('wood', 1.2, 0.04, 0.66, 0.1, 0.8, 0, CANVAS); for (const z of [-0.43, 0.43]) { b.at(0.15, 0.42, z).mesh('wood', new THREE.TorusGeometry(0.38, 0.035, 6, 20), WOOD2).pop(); for (let i = 0; i < 4; i++) b.at(0.15, 0.42, z, 0, 0, i * Math.PI / 4).box('wood', 0.74, 0.03, 0.03, 0, -0.015, 0, WOOD2).pop(); b.rod('wood', 0.025, [-0.5, 0.62, z * 0.8], [-0.95, 0.85, z * 0.8], WOOD); } },
  spiral(b) {
    b.cyl('metal', 0.13, 0.13, 4.6, 0, 0, 0, IRON, 14);
    for (let i = 0; i < 24; i++) { const a = Math.PI * 0.5 - i * 0.3, y = 0.16 + i * 0.19; b.at(0, y, 0, a).box('metal', 1.0, 0.035, 0.3, 0.6, 0, 0, '#53635c').pop(); b.rod('metal', 0.012, [Math.cos(a) * 1.08, y, -Math.sin(a) * 1.08], [Math.cos(a) * 1.08, y + 0.9, -Math.sin(a) * 1.08], IRON, 5); const a2 = a - 0.3; b.rod('brass', 0.022, [Math.cos(a) * 1.08, y + 0.9, -Math.sin(a) * 1.08], [Math.cos(a2) * 1.08, y + 1.09, -Math.sin(a2) * 1.08], BRASS, 6); }
  },
  shears(b) { b.box('wood', 1.6, 0.9, 0.03, 0, 1.0, -0.06, WOOD2); for (let i = 0; i < 4; i++) { const x = -0.58 + i * 0.38; b.at(x, 1.2, -0.02, 0, 0, 0.08).box('brass', 0.035, 0.5, 0.02, 0, 0, 0, '#8d9793').pop(); b.at(x, 1.2, -0.01, 0, 0, -0.1).box('brass', 0.035, 0.5, 0.02, 0, 0, 0, '#8d9793').pop(); for (const s of [-1, 1]) b.ring('brass', 0.05, 0.012, x + s * 0.06, 1.15, -0.015, BRASS, 0); } },
  lens(b) {
    b.cyl('metal', 0.72, 0.86, 0.75, 0, 0, 0, '#3b4a44', 20); b.cyl('brass', 0.95, 0.95, 0.08, 0, 0.75, 0, BRASS, 24); b.cyl('brass', 0.9, 0.7, 0.14, 0, 2.7, 0, BRASS, 24); b.lathe('brass', [[0.7, 0], [0.4, 0.2], [0.12, 0.28], [0.12, 0.4], [0.001, 0.42]], 0, 2.84, 0, BRASS, 20);
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + 0.2; b.rod('brass', 0.022, [Math.cos(a) * 0.9, 0.8, Math.sin(a) * 0.9], [Math.cos(a) * 0.9, 2.72, Math.sin(a) * 0.9], BRASS, 6); }
    for (let i = 0; i < 9; i++) { const y = 0.95 + i * 0.2, k = Math.abs(i - 4) / 4; b.at(0, y, 0).mesh('glass', new THREE.TorusGeometry(0.86 - k * 0.12, 0.055, 6, 30), '#cfeee2').pop(); b.at(0, y, 0, 0, Math.PI / 2).mesh('glass', new THREE.TorusGeometry(0.86 - k * 0.12, 0.06, 6, 30), '#cfeee2').pop(); }
    b.cyl('brass', 0.05, 0.08, 0.7, 0, 0.8, 0, BRASS, 10); b.box('metal', 0.3, 0.4, 0.06, 0, 0.25, 0.84, '#1e2623');
  },
  pump(b) { b.box('metal', 1.4, 0.12, 0.66, 0, 0, 0, IRON); b.cyl('metal', 0.24, 0.28, 0.9, -0.35, 0.12, 0, GREEN, 16); b.ball('metal', 0.24, -0.35, 1.02, 0, GREEN, 1, 0.6, 1); b.at(0.36, 0.75, 0.1).mesh('metal', new THREE.TorusGeometry(0.42, 0.045, 8, 26), RED).pop(); for (let i = 0; i < 3; i++) b.at(0.36, 0.75, 0.1, 0, 0, i * Math.PI / 3).box('metal', 0.82, 0.04, 0.03, 0, -0.02, 0, RED).pop(); b.rod('metal', 0.07, [-0.35, 0.6, 0], [0.7, 0.6, -0.1], '#4a5652'); b.rod('metal', 0.07, [0.62, 0.6, -0.12], [0.62, 2.6, -0.12], '#4a5652'); },
  boat(b) {
    const N = 14, L = 4.4, prof = [[0, 0.16], [0.42, 0.22], [0.68, 0.46], [0.78, 0.86]], sec = i => { const t = i / N, s = Math.pow(Math.sin(Math.PI * clamp(t * 0.86 + 0.1, 0, 1)), 0.55), up = Math.pow(Math.abs(t - 0.55) * 1.7, 3) * 0.42; return prof.map(p => [-L / 2 + t * L, p[1] + up + (1 - s) * 0.1, p[0] * s * (i === 0 ? 0.06 : 1)]); };
    for (let i = 0; i < N; i++) { const A = sec(i), B = sec(i + 1); for (let k = 0; k < 3; k++) for (const m of [1, -1]) { const f = p => [p[0], p[1], p[2] * m], c = b.tint(k === 2 ? '#a83a2e' : k === 1 ? '#cfc8b3' : '#c4bda8', 0.05), cs = [c, c, c, c], uv = [[A[k][0], k], [B[k][0], k], [B[k][0], k + 1], [A[k][0], k + 1]]; const q = [f(A[k]), f(B[k]), f(B[k + 1]), f(A[k + 1])]; m > 0 ? b.quad('wood', q[0], q[1], q[2], q[3], uv, cs) : b.quad('wood', q[1], q[0], q[3], q[2], uv, cs); const inn = q.map(p => [p[0], p[1] + 0.02, p[2] * 0.95]), d = b.tint('#7a6146', 0.05), ds = [d, d, d, d]; m > 0 ? b.quad('wood', inn[1], inn[0], inn[3], inn[2], uv, ds) : b.quad('wood', inn[0], inn[1], inn[2], inn[3], uv, ds); } for (const m of [1, -1]) b.rod('wood', 0.03, [A[3][0], A[3][1], A[3][2] * m], [B[3][0], B[3][1], B[3][2] * m], WOOD2, 5); }
    for (const x of [-0.7, 0.35, 1.35]) b.box('wood', 0.26, 0.04, 1.36, x, 0.66, 0, PALE); b.box('wood', 0.06, 0.6, 1.36, 2.16, 0.36, 0, WOOD);
    for (const x of [-1.2, 1.2]) for (const z of [-0.55, 0.55]) b.box('wood', 0.16, 0.24, 0.3, x, 0, z, WOOD2);
    for (const z of [-0.36, 0.36]) b.box('metal', 5.4, 0.08, 0.09, -0.4, 0.0, z, RUST);
  },
  hoist(b) { b.box('metal', 0.8, 0.12, 0.44, 0, 0, 0, IRON); for (const x of [-0.32, 0.32]) b.box('metal', 0.07, 1.1, 0.3, x, 0.1, 0, GREEN); b.at(0, 0.78, 0, 0, 0, Math.PI / 2).mesh('metal', new THREE.CylinderGeometry(0.16, 0.16, 0.56, 16), RUST).pop(); for (let i = 0; i < 7; i++) b.at(-0.24 + i * 0.08, 0.78, 0, Math.PI / 2).mesh('metal', new THREE.TorusGeometry(0.175, 0.025, 5, 16), '#79827e').pop(); b.rod('metal', 0.02, [0, 0.95, 0], [0, 3.7, -0.12], '#79827e', 6); },
  nets(b) { for (const x of [-0.9, 0.9]) b.box('wood', 0.08, 1.9, 0.08, x, 0, 0, WOOD2); for (const y of [0.9, 1.8]) b.rod('wood', 0.03, [-0.9, y, 0], [0.9, y, 0], WOOD); const g = new THREE.PlaneGeometry(1.7, 1.5, 10, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 5 + p.getY(i)) * 0.1); g.computeVertexNormals(); b.at(0, 1.05, 0.05).mesh('cloth', g, '#4d5a47', 4, 4).pop(); for (let i = 0; i < 6; i++) b.ball('wood', 0.08, -0.7 + i * 0.28, 0.35 + hash2(i, 2) * 0.3, 0.16, i % 2 ? RED : BONE, 1, 1, 1, 8); },
  pipes(b) { for (const [y, z, r, c] of [[2.05, -1.05, 0.1, '#4a5652'], [1.75, -1.18, 0.06, RUST], [2.1, 1.05, 0.08, GREEN]]) { b.rod('metal', r, [-2.8, y, z], [5.0, y, z], c, 10); for (let x = -2; x < 5; x += 1.7) b.at(x, y, z, Math.PI / 2).mesh('metal', new THREE.TorusGeometry(r + 0.01, 0.025, 6, 12), IRON).pop(); } }
};
function legs(b, w, d, h, c, t = 0.07) { for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) b.box('wood', t, h, t, x, 0, z, c); }
function mug(b, x, y, z) { b.cyl('metal', 0.04, 0.036, 0.09, x, y, z, '#7f9489', 10); b.ring('metal', 0.026, 0.007, x + 0.05, y + 0.045, z, '#7f9489', 0, 0, 8); }
function pair(b, x, y, z) { for (const s of [-0.08, 0.08]) { b.box('cloth', 0.1, 0.24, 0.12, x + s, y, z - 0.04, '#20261f'); b.box('cloth', 0.1, 0.09, 0.26, x + s, y, z + 0.03, '#20261f'); } }
function crate(b, w, h, d, c) {
  b.box('wood', w - 0.04, h - 0.04, d - 0.04, 0, 0.02, 0, WOOD2);
  for (const z of [-d / 2, d / 2]) { for (let i = 0; i < 4; i++) b.box('wood', w, h / 4 - 0.015, 0.025, 0, i * h / 4, z, c); for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) b.box('wood', 0.09, h, 0.03, x, 0, z * 1.05, WOOD); }
  for (const x of [-w / 2, w / 2]) for (let i = 0; i < 4; i++) b.box('wood', 0.025, h / 4 - 0.015, d, x, i * h / 4, 0, c);
  for (let i = 0; i < 4; i++) b.box('wood', w, 0.03, d / 4 - 0.015, 0, h - 0.02, -d / 2 + (i + 0.5) * d / 4, c);
}
function barrel(b, x, y, z) { b.lathe('wood', [[0.001, 0.02], [0.24, 0.02], [0.3, 0.25], [0.325, 0.46], [0.3, 0.68], [0.24, 0.9], [0.22, 0.9], [0.21, 0.86], [0.001, 0.86]], x, y, z, '#6d5137', 16); for (const [h, r] of [[0.12, 0.272], [0.33, 0.315], [0.6, 0.315], [0.8, 0.272]]) b.ring('metal', r, 0.014, x, y + h, z, IRON); }

/* ---- things you carry ---------------------------------------------------- */
const ITEM_INFO = {
  key:    { name: 'Brass key',      hint: "Opens the keeper's office" },
  pry:    { name: 'Pry bar',        hint: 'Opens sealed crates. Loud.' },
  fuse:   { name: 'Ceramic fuse',   hint: 'For the generator in the engine house' },
  prism:  { name: 'Lens prism',     hint: 'Completes the great lens' },
  carbon: { name: 'Carbon rod',     hint: 'Strikes the arc in the lamp room' },
  bung:   { name: 'Boat bung',      hint: 'Plugs the boat' },
  oars:   { name: 'Pair of oars',   hint: 'For the boat' }
};
const ITEM_BUILD = {
  key(b) { b.ring('brass', 0.045, 0.012, -0.09, 0.02, 0, '#d8ae55'); b.rod('brass', 0.012, [-0.05, 0.02, 0], [0.11, 0.02, 0], '#d8ae55'); b.box('brass', 0.03, 0.016, 0.05, 0.09, 0.012, 0.03, '#d8ae55'); b.box('brass', 0.02, 0.016, 0.035, 0.05, 0.012, 0.022, '#d8ae55'); },
  pry(b) { b.rod('metal', 0.017, [-0.28, 0.02, 0], [0.24, 0.02, 0], '#b8433a'); b.rod('metal', 0.017, [0.24, 0.02, 0], [0.31, 0.08, 0], '#b8433a'); b.box('metal', 0.09, 0.012, 0.045, -0.31, 0.014, 0, '#9aa5a0'); },
  fuse(b) { b.at(0, 0.05, 0, 0, 0, Math.PI / 2).mesh('metal', new THREE.CylinderGeometry(0.045, 0.045, 0.18, 14), '#e8e1cd').pop(); for (const x of [-0.11, 0.11]) b.at(x, 0.05, 0, 0, 0, Math.PI / 2).mesh('brass', new THREE.CylinderGeometry(0.048, 0.048, 0.05, 14), '#d8ae55').pop(); },
  prism(b) { b.at(0, 0.1, 0, 0.4).mesh('glass', new THREE.CylinderGeometry(0.13, 0.13, 0.36, 3), '#d8fff2').pop(); b.at(0, 0.1, 0, 0.4).mesh('glow', new THREE.CylinderGeometry(0.02, 0.02, 0.3, 3), '#9fe0cc').pop(); b.box('brass', 0.22, 0.02, 0.2, 0, -0.09, 0, BRASS); },
  carbon(b) { b.rod('metal', 0.022, [-0.16, 0.03, 0], [0.12, 0.03, 0], '#1b1f1e', 10); b.rod('brass', 0.026, [0.1, 0.03, 0], [0.18, 0.03, 0], '#d08a4a', 10); },
  bung(b) { b.cyl('wood', 0.055, 0.04, 0.1, 0, 0, 0, '#a57c4e', 14); b.ring('wood', 0.035, 0.009, 0, 0.13, 0, ROPE, 0, 0, 12); },
  oars(b) { for (const s of [-0.09, 0.09]) { b.rod('wood', 0.022, [s, 0.1, 0], [s * 1.6, 1.75, 0], '#b08d5e'); b.box('wood', 0.13, 0.5, 0.025, s * 1.05, 0, 0, '#c8bfa6'); b.box('wood', 0.135, 0.09, 0.028, s * 1.05, 0.04, 0, '#a83a2e'); } },
  bottle(b) { b.cyl('metal', 0.036, 0.036, 0.15, 0, 0, 0, '#3c6b52', 12); b.cyl('metal', 0.013, 0.034, 0.05, 0, 0.15, 0, '#3c6b52', 12); b.cyl('metal', 0.013, 0.013, 0.05, 0, 0.2, 0, '#3c6b52', 8); b.cyl('cloth', 0.037, 0.037, 0.06, 0, 0.045, 0, BONE, 12); },
  flare(b) { b.cyl('cloth', 0.026, 0.026, 0.2, 0, 0, 0, '#3a63a8', 12); b.cyl('metal', 0.028, 0.028, 0.03, 0, 0.19, 0, BONE, 12); b.cyl('cloth', 0.0265, 0.0265, 0.03, 0, 0.08, 0, BONE, 12); },
  note(b) { b.box('cloth', 0.2, 0.004, 0.27, 0, 0, 0, '#e4dcc3'); for (let i = 0; i < 7; i++) b.box('cloth', 0.14 - (i % 3) * 0.02, 0.001, 0.008, -0.005, 0.0045, -0.09 + i * 0.028, '#3a3f38'); }
};
function itemMesh(k) { const b = new Geo(); ITEM_BUILD[k](b); return b.group(null, false); }

/* ---- the Trimmer --------------------------------------------------------- */
/* A keeper with a lantern where the head should be: oilskin coat, brass lens housing, long wick shears. */
class TrimmerModel {
  constructor() {
    const R = this.root = new THREE.Group(), OIL = '#27322b', OIL2 = '#33413a';
    const mk = (fn, parent, x = 0, y = 0, z = 0) => { const b = new Geo(); fn(b); const g = b.group(null); g.position.set(x, y, z); parent.add(g); return g; };
    this.body = new THREE.Group(); R.add(this.body);
    mk(b => {
      const pts = [[0.44, 0.14], [0.45, 0.17], [0.37, 0.6], [0.29, 0.98], [0.255, 1.12], [0.3, 1.36], [0.33, 1.54], [0.26, 1.68], [0.13, 1.76], [0.12, 1.8]], g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 34), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + Math.sin(a * 9 + y * 2) * 0.07 * clamp((1.1 - y) / 0.9, 0, 1) + Math.sin(a * 4) * 0.02; p.setX(i, x * k); p.setZ(i, z * k * 0.78); }
      g.computeVertexNormals(); b.mesh('cloth', g, OIL, 3, 2, 0);
      b.box('cloth', 0.05, 1.0, 0.012, 0.02, 0.6, 0.235, OIL2); for (let i = 0; i < 5; i++) b.ball('brass', 0.018, 0.02, 0.72 + i * 0.18, i < 3 ? 0.25 : 0.262, BRASS, 1, 1, 0.5, 8);
      b.lathe('cloth', [[0.3, 1.52], [0.36, 1.5], [0.24, 1.74], [0.13, 1.8]], 0, 0, 0, OIL2, 20); b.ring('cloth', 0.28, 0.024, 0, 1.12, 0, '#14100c', Math.PI / 2, 0, 24); b.ring('brass', 0.07, 0.012, 0.17, 0.98, 0.2, BRASS, 0, 0, 14); for (let i = 0; i < 4; i++) b.rod('brass', 0.008, [0.13 + i * 0.025, 0.92, 0.21], [0.12 + i * 0.03, 0.78, 0.22], BRASS, 5);
    }, this.body);
    this.legs = [-0.13, 0.13].map(x => mk(b => { b.rod('cloth', 0.085, [0, 0, 0], [0, -0.52, 0], '#1c231f', 9); b.box('cloth', 0.15, 0.13, 0.33, 0, -0.62, 0.06, '#15100d'); }, R, x, 0.62, 0));
    /* head: +z is where it looks */
    this.neck = new THREE.Group(); this.neck.position.set(0, 1.78, 0.02); this.body.add(this.neck);
    this.head = mk(b => {
      b.cyl('brass', 0.15, 0.1, 0.06, 0, 0, 0, BRASS, 20); b.cyl('brass', 0.175, 0.175, 0.03, 0, 0.06, 0, BRASS, 22); b.cyl('brass', 0.18, 0.18, 0.035, 0, 0.37, 0, BRASS, 22);
      b.lathe('brass', [[0.2, 0], [0.17, 0.05], [0.09, 0.1], [0.055, 0.12], [0.055, 0.16], [0.07, 0.17], [0.05, 0.2], [0.001, 0.21]], 0, 0.4, 0, BRASS, 20);
      for (const a of [0.9, 2.24, 3.6, 5.8]) b.rod('brass', 0.011, [Math.cos(a) * 0.168, 0.08, Math.sin(a) * 0.168], [Math.cos(a) * 0.168, 0.38, Math.sin(a) * 0.168], BRASS, 6);
      const back = new THREE.CylinderGeometry(0.155, 0.155, 0.29, 18, 1, true, Math.PI * 0.62, Math.PI * 0.76); b.at(0, 0.23, 0).mesh('metal', back, '#1a211e').pop();
      b.at(0, 0.23, 0.15).mesh('brass', new THREE.TorusGeometry(0.128, 0.017, 8, 26), BRASS).pop();
    }, this.neck);
    this.glassMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }); this.rimMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.05, 20), this.glassMat); disc.position.set(0, 0.23, 0.172); this.head.add(disc);
    for (const r of [0.066, 0.086, 0.106]) { const m = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.014, 28), this.rimMat); m.position.set(0, 0.23, 0.166); this.head.add(m); }
    this.glow = glowSprite(1.5); this.glow.position.set(0, 0.23, 0.2); this.head.add(this.glow);
    /* arms */
    const arm = (s) => { const g = new THREE.Group(); g.position.set(0.31 * s, 1.56, 0); this.body.add(g); mk(b => { b.rod('cloth', 0.075, [0, 0, 0], [0.03 * s, -0.4, 0.02], OIL2, 10); b.ball('cloth', 0.09, 0, 0, 0, OIL2); }, g); const f = new THREE.Group(); f.position.set(0.03 * s, -0.4, 0.02); g.add(f); mk(b => { b.rod('cloth', 0.06, [0, 0, 0], [0, -0.36, 0.05], OIL2, 10); b.ball('cloth', 0.055, 0, -0.42, 0.06, '#8c8672', 0.8, 1.2, 0.7); for (let i = 0; i < 4; i++) b.rod('cloth', 0.011, [-0.035 + i * 0.023, -0.45, 0.07], [-0.04 + i * 0.026, -0.57, 0.085], '#8c8672', 5); }, f); return { g, f }; };
    this.armL = arm(-1); this.armR = arm(1);
    this.shears = new THREE.Group(); this.shears.position.set(0, -0.5, 0.1); this.armL.f.add(this.shears);
    const blade = s => mk(b => { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0.045 * s, 0.05); sh.lineTo(0.004 * s, 0.62); sh.lineTo(-0.004 * s, 0.6); sh.closePath(); const g = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: false }); b.mesh('brass', g, '#b9c4bf', 1, 1); b.rod('brass', 0.011, [0, 0, 0], [-0.05 * s, -0.16, 0], BRASS, 6); b.ring('brass', 0.045, 0.01, -0.06 * s, -0.2, 0, BRASS, 0, 0, 14); }, this.shears);
    this.bladeA = blade(1); this.bladeB = blade(-1); this.shears.rotation.set(1.9, 0, 0);
    mk(b => { b.cyl('brass', 0.07, 0.085, 0.13, 0, -0.68, 0.08, BRASS, 14); b.cyl('brass', 0.02, 0.07, 0.04, 0, -0.55, 0.08, BRASS, 14); b.rod('brass', 0.009, [0.05, -0.6, 0.12], [0.02, -0.5, 0.36], BRASS, 6); }, this.armR.f);
    R.scale.setScalar(0.94); this.ph = 0; this.open = 0.3; this.col = new THREE.Color(0xffffff);
  }
  pose(dt, moved, o) {
    this.ph += moved * 2.35; const s = Math.sin(this.ph), c = Math.cos(this.ph), k = clamp(o.speed / 1.5, 0, 1.6);
    this.legs[0].rotation.x = s * 0.55 * Math.min(1, k); this.legs[1].rotation.x = -s * 0.55 * Math.min(1, k);
    this.body.position.y = -Math.abs(c) * 0.03 * k; this.body.rotation.z = s * 0.035 * k;
    const lean = o.mode === 'chase' ? 0.26 : o.mode === 'trim' ? 0.18 : 0.08; this.body.rotation.x = damp(this.body.rotation.x, lean, 5, dt);
    this.neck.rotation.set(-this.body.rotation.x + o.pitch, o.head, -this.body.rotation.z * 0.6);
    const reach = o.mode === 'chase' ? -1.35 : o.mode === 'trim' ? -1.7 : -0.2; this.armL.g.rotation.x = damp(this.armL.g.rotation.x, reach + s * 0.12 * k, 6, dt); this.armL.f.rotation.x = damp(this.armL.f.rotation.x, o.mode === 'chase' ? -0.35 : -0.5, 6, dt);
    this.armR.g.rotation.x = damp(this.armR.g.rotation.x, o.mode === 'chase' ? -0.9 : s * 0.35 * k, 6, dt); this.armR.f.rotation.x = -0.25;
    this.open = damp(this.open, o.snip, 18, dt); this.bladeA.rotation.z = -this.open; this.bladeB.rotation.z = this.open;
  }
  light(col, k) { this.col.copy(col); this.glassMat.color.copy(col).multiplyScalar(0.6 + k); this.rimMat.color.copy(col).multiplyScalar(0.45 + 0.4 * k); this.glow.material.color.copy(col); this.glow.material.opacity = 0.75 * k; }
}
let _glowTex;
function glowSprite(size, col = 0xffffff, op = 0.8) {
  if (!_glowTex) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.12, 'rgba(255,255,255,.55)'); g.addColorStop(0.4, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); _glowTex = new THREE.CanvasTexture(c); }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: _glowTex, color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); s.scale.setScalar(size); return s;
}
