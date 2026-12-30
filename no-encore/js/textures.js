'use strict';
/* Every surface is painted per pixel at load: a colour map and a matching normal map. */
const TEX = {};

function paintTexture(size, bump, fn) {
  const n = size * size, col = new Uint8Array(n * 4), nor = new Uint8Array(n * 4), H = new Float32Array(n);
  const o = [0, 0, 0, 0];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    fn(x / size, y / size, o);
    const i = y * size + x;
    H[i] = o[3];
    col[i * 4] = clamp(o[0], 0, 1) * 255; col[i * 4 + 1] = clamp(o[1], 0, 1) * 255;
    col[i * 4 + 2] = clamp(o[2], 0, 1) * 255; col[i * 4 + 3] = 255;
  }
  const k = bump * size / 256;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    const dx = (H[y * size + (x + 1) % size] - H[y * size + (x + size - 1) % size]) * k;
    const dy = (H[((y + 1) % size) * size + x] - H[((y + size - 1) % size) * size + x]) * k;
    const l = 1 / Math.hypot(dx, dy, 1);
    nor[i * 4] = (-dx * l * 0.5 + 0.5) * 255; nor[i * 4 + 1] = (-dy * l * 0.5 + 0.5) * 255;
    nor[i * 4 + 2] = (l * 0.5 + 0.5) * 255; nor[i * 4 + 3] = 255;
  }
  const mk = (d, srgb) => {
    const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 4;
    if (srgb) t.encoding = THREE.sRGBEncoding;
    t.needsUpdate = true;
    return t;
  };
  return { map: mk(col, true), normal: mk(nor, false) };
}

/* A brick or flag grid: returns distance to the nearest joint and the block's id. */
function blocks(u, v, cols, rows, jitter) {
  const r = Math.floor(v * rows), off = (r % 2) * 0.5 + (hash2(r, 9) - 0.5) * jitter;
  const x = u * cols + off, c = Math.floor(x), fx = x - c, fy = v * rows - r;
  const id = hash2(((c % cols) + cols) % cols, r + 40);
  return { e: Math.min(Math.min(fx, 1 - fx) / cols, Math.min(fy, 1 - fy) / rows), id };
}

const TEXTURE_RECIPES = {
  /* painted wall with a pressed damask pattern, tinted per room */
  plaster: [1.6, (u, v, o) => {
    const k = 4, a = u * k, b = v * k, r = Math.floor(b), x = (a + (r % 2) * 0.5) % 1 - 0.5, y = b - r - 0.5, d = Math.abs(x) * 1.5 + Math.abs(y), pet = Math.abs(Math.sin(Math.atan2(y, x) * 3)) * 0.3;
    const m = smooth(clamp((0.40 - Math.abs(d - 0.3 - pet * 0.4) * 3.2) * 4, 0, 1)), n = fbm(u, v, 6, 4), g = 0.74 + (n - 0.5) * 0.10 + m * 0.09;
    o[0] = g; o[1] = g; o[2] = g; o[3] = m * 0.35 + n * 0.12;
  }],
  marble: [0.7, (u, v, o) => {
    const w = fbm(u, v, 3, 4), q = fbm(u + 0.37, v + 0.21, 4, 4), a = Math.abs(w - 0.5) * 2, c = Math.abs(q - 0.5) * 2;
    const vein = Math.pow(1 - clamp(a * 7, 0, 1), 2) * 0.55 + Math.pow(1 - clamp(c * 11, 0, 1), 2) * 0.3, g = 0.86 - vein * 0.42 + (fbm(u, v, 8, 3) - 0.5) * 0.06, j = Math.min(u % 0.5, 0.5 - u % 0.5, v % 0.5, 0.5 - v % 0.5) < 0.003 ? 0.6 : 1;
    o[0] = g * j; o[1] = (g - vein * 0.02) * j; o[2] = (g - vein * 0.07) * j; o[3] = j * 0.4;
  }],
  brick: [3.0, (u, v, o) => {
    const b = blocks(u, v, 5, 12, 0.1), j = clamp(b.e / 0.008, 0, 1), n = fbm(u, v, 10, 4), g = 0.34 + b.id * 0.16 + (n - 0.5) * 0.22;
    o[0] = lerp(0.36, g * 1.3, j); o[1] = lerp(0.33, g * 0.68, j); o[2] = lerp(0.31, g * 0.55, j); o[3] = j * 0.6 + n * 0.3;
  }],
  concrete: [1.5, (u, v, o) => {
    const n = fbm(u, v, 5, 5), f = fbm(u + 0.2, v, 32, 2), j = Math.min(u % 0.5, 0.5 - u % 0.5, v % 0.5, 0.5 - v % 0.5), hole = Math.hypot(u % 0.5 - 0.08, v % 0.5 - 0.08) < 0.012 ? 1 : 0;
    const g = (0.50 + (n - 0.5) * 0.24 + (f - 0.5) * 0.09) * (j < 0.004 ? 0.7 : 1) * (hole ? 0.45 : 1); o[0] = g; o[1] = g; o[2] = g * 1.01; o[3] = n * 0.4 + f * 0.1 - hole * 0.6 - (j < 0.004 ? 0.4 : 0);
  }],
  mosaic: [1.8, (u, v, o) => {
    const k = 16, c = Math.floor(u * k), r = Math.floor(v * k), fx = u * k - c, fy = v * k - r, id = hash2(c, r + 13), e = clamp(Math.min(fx, 1 - fx, fy, 1 - fy) / 0.09, 0, 1);
    const g = (0.58 + id * 0.30) * lerp(0.55, 1, e); o[0] = g * (0.9 + id * 0.1); o[1] = g; o[2] = g; o[3] = e * 0.45 + id * 0.12;
  }],
  checker: [0.6, (u, v, o) => {
    const c = Math.floor(u * 4), r = Math.floor(v * 4), dk = (c + r) % 2, w = fbm(u + dk * 0.31, v, 4, 5), vein = Math.pow(1 - clamp(Math.abs(w - 0.5) * 16, 0, 1), 2), fx = u * 4 - c, fy = v * 4 - r, e = Math.min(fx, 1 - fx, fy, 1 - fy) < 0.012 ? 0.6 : 1;
    if (dk) { const g = 0.17 + vein * 0.28; o[0] = g * 1.1 * e; o[1] = g * 0.82 * e; o[2] = g * 0.98 * e; } else { const g = 0.84 - vein * 0.25; o[0] = g * e; o[1] = g * 0.97 * e; o[2] = g * 0.92 * e; } o[3] = e * 0.4;
  }],
  parquet: [1.6, (u, v, o) => {
    const k = 8, a = u * k, b = v * k, c = Math.floor(a), r = Math.floor(b), up = (c + r) % 2, s = (up ? a - c : b - r) * 4, id = hash2(c * 9 + Math.floor(s), r * 7 + up), f = s - Math.floor(s), e = clamp(Math.min(f, 1 - f) / 0.07, 0, 1);
    const g0 = up ? pnoise(u * 160, v * 12, 160) : pnoise(u * 12, v * 160, 160), g = (0.40 + id * 0.15 + (g0 - 0.5) * 0.12) * lerp(0.55, 1, e); o[0] = g * 1.26; o[1] = g * 0.86; o[2] = g * 0.56; o[3] = e * 0.4 + g0 * 0.12;
  }],
  carpet: [2.4, (u, v, o) => {
    const k = 6, a = u * k, b = v * k, r = Math.floor(b), x = (a + (r % 2) * 0.5) % 1 - 0.5, y = b - r - 0.5, d = Math.hypot(x, y), ring = Math.abs(d - 0.3) < 0.035 || d < 0.1 ? 1 : 0, n = hash2((u * 512) | 0, (v * 512) | 0), w = fbm(u, v, 5, 3);
    const g = 0.86 + (n - 0.5) * 0.22 + (w - 0.5) * 0.14; if (ring) { o[0] = 0.72 * g; o[1] = 0.52 * g; o[2] = 0.25 * g; } else { o[0] = 0.42 * g; o[1] = 0.13 * g; o[2] = 0.21 * g; } o[3] = n * 0.35 + ring * 0.2;
  }],
  rubber: [2.0, (u, v, o) => {
    const k = 16, x = (u * k) % 1 - 0.5, y = (v * k) % 1 - 0.5, d = Math.hypot(x, y), s = d < 0.3 ? 1 : 0, n = fbm(u, v, 6, 4), g = 0.22 + s * 0.05 + (n - 0.5) * 0.10; o[0] = g; o[1] = g * 0.97; o[2] = g * 1.06; o[3] = s * 0.5 + n * 0.1;
  }],
  /* neutral grain; props tint these with vertex colour */
  wood: [1.0, (u, v, o) => { const g = pnoise(u * 6, v * 64, 64) * 0.55 + pnoise(u * 3 + 5, v * 20, 20) * 0.45, s = 0.80 + (g - 0.5) * 0.30; o[0] = s; o[1] = s * 0.97; o[2] = s * 0.93; o[3] = g * 0.25; }],
  metal: [0.5, (u, v, o) => { const f = fbm(u, v, 40, 2), n = fbm(u, v, 5, 4), s = 0.90 + (f - 0.5) * 0.10 + (n - 0.5) * 0.08; o[0] = o[1] = o[2] = s; o[3] = f * 0.10; }],
  cloth: [1.6, (u, v, o) => { const w = (Math.sin(u * TAU * 64) * Math.sin(v * TAU * 64)) * 0.05, n = fbm(u, v, 5, 4), s = 0.84 + w + (n - 0.5) * 0.26; o[0] = o[1] = o[2] = s; o[3] = w * 2 + n * 0.5; }]
};

/* Builds one texture per call so the loader can paint progress between them. */
function* buildTextures(size) {
  for (const k of Object.keys(TEXTURE_RECIPES)) {
    const small = k === 'mosaic' ? false : k === 'wood' || k === 'metal' || k === 'cloth';
    TEX[k] = paintTexture(small ? size / 2 : size, TEXTURE_RECIPES[k][0], TEXTURE_RECIPES[k][1]);
    yield k;
  }
}

/* Six invented record covers. Shapes differ as well as colours, so they read in the dark and for colour-blind players. */
const COVER_NAMES = ['Star', 'Crown', 'Moon', 'Bolt', 'Heart', 'Eye'];
const COVER_INK = [['#ff6a55', '#fff3df'], ['#23101f', '#ffc94d'], ['#2f6f8f', '#fff3df'], ['#ffc94d', '#23101f'], ['#fff3df', '#d63a55'], ['#5b8f6a', '#23101f']];
function coverCanvas(i, w = 256) {
  const c = document.createElement('canvas'); c.width = c.height = w; const x = c.getContext('2d'), [bg, ink] = COVER_INK[i]; x.scale(w / 100, w / 100); x.fillStyle = bg; x.fillRect(0, 0, 100, 100); x.fillStyle = x.strokeStyle = ink; x.lineJoin = 'round';
  const poly = p => { x.beginPath(); p.forEach((q, k) => (k ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); x.fill(); };
  if (i === 0) poly(Array.from({ length: 10 }, (_, k) => { const a = k * Math.PI / 5 - Math.PI / 2, r = k % 2 ? 16 : 38; return [50 + Math.cos(a) * r, 53 + Math.sin(a) * r]; }));
  if (i === 1) { poly([[16, 32], [34, 52], [50, 22], [66, 52], [84, 32], [77, 76], [23, 76]]); x.fillStyle = bg; x.fillRect(23, 65, 54, 4); }
  if (i === 2) { x.beginPath(); x.arc(48, 50, 34, 0, TAU); x.fill(); x.fillStyle = bg; x.beginPath(); x.arc(63, 42, 29, 0, TAU); x.fill(); }
  if (i === 3) poly([[58, 10], [24, 56], [46, 56], [38, 90], [76, 42], [53, 42]]);
  if (i === 4) { x.beginPath(); x.moveTo(50, 84); x.bezierCurveTo(0, 48, 18, 12, 50, 34); x.bezierCurveTo(82, 12, 100, 48, 50, 84); x.fill(); }
  if (i === 5) { x.beginPath(); x.moveTo(8, 50); x.quadraticCurveTo(50, 8, 92, 50); x.quadraticCurveTo(50, 92, 8, 50); x.fill(); x.fillStyle = bg; x.beginPath(); x.arc(50, 50, 17, 0, TAU); x.fill(); x.fillStyle = ink; x.beginPath(); x.arc(50, 50, 8, 0, TAU); x.fill(); }
  return c;
}
/* Name plates over the doors, in the owner's taste. */
function signTexture(text) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96; const x = c.getContext('2d'); x.fillStyle = '#23101f'; x.fillRect(0, 0, 512, 96); x.strokeStyle = '#e0b04c'; x.lineWidth = 6; x.strokeRect(8, 8, 496, 80); x.fillStyle = '#ffd98a'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '48px "Limelight","Broadway",Georgia,serif'; x.fillText(text, 256, 51, 450);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}
