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
  /* whitewashed rubble, peeling to grey stone, damp near the joints */
  stone: [3.2, (u, v, o) => {
    const w = (fbm(u, v, 6, 3) - 0.5) * 0.035;
    const b = blocks((u + w + 1) % 1, (v + w * 0.7 + 1) % 1, 6, 11, 0.3);
    const joint = clamp(b.e / 0.011, 0, 1), n = fbm(u, v, 8, 4), f = fbm(u + 0.3, v, 32, 2);
    const peel = smooth(clamp((fbm(u, v + 0.4, 5, 5) - 0.55) * 6, 0, 1)) * 0.75;
    const damp_ = smooth(clamp((fbm(u, v * 0.5, 5, 3) - 0.42) * 3, 0, 1));
    const wash = 0.70 + b.id * 0.07 + (n - 0.5) * 0.25, raw = 0.44 + b.id * 0.14 + (f - 0.5) * 0.25;
    let g = lerp(wash, raw, peel) * lerp(0.62, 1, joint) * lerp(1, 0.74, damp_);
    o[0] = g * 0.97; o[1] = g * lerp(1, 1.03, damp_); o[2] = g * lerp(0.91, 0.93, peel);
    o[3] = joint * 0.55 + n * 0.3 + f * 0.12 - peel * 0.18;
  }],
  plank: [2.4, (u, v, o) => {
    const p = Math.floor(u * 8), fx = u * 8 - p, id = hash2(p, 3);
    const e = clamp(Math.min(fx, 1 - fx) / 0.05, 0, 1);
    const cut = Math.abs(((v + id) % 1) - 0.5) < 0.004 ? 0.3 : 1;
    const g = pnoise(u * 96, v * 4 + id * 8, 96) * 0.5 + pnoise(u * 32 + 9, v * 2 + id * 8, 32) * 0.5;
    const wear = fbm(u, v, 5, 3), s = (0.24 + id * 0.09 + (g - 0.5) * 0.16 + (wear - 0.5) * 0.16) * lerp(0.35, 1, e) * cut;
    o[0] = s * 1.28; o[1] = s * 1.0; o[2] = s * 0.74; o[3] = e * 0.6 * cut + g * 0.25;
  }],
  slate: [2.2, (u, v, o) => {
    const b = blocks(u, v, 3, 4, 0.4), j = clamp(b.e / 0.012, 0, 1), n = fbm(u, v, 8, 4), wet = smooth(clamp((fbm(u, v + 0.2, 3, 3) - 0.45) * 4, 0, 1));
    const g = (0.25 + b.id * 0.08 + (n - 0.5) * 0.18) * lerp(0.4, 1, j) * lerp(1, 0.7, wet);
    o[0] = g * 0.94; o[1] = g * 1.02; o[2] = g * 1.0; o[3] = j * 0.5 + n * 0.35 * (1 - wet * 0.6);
  }],
  tile: [1.6, (u, v, o) => {
    const c = Math.floor(u * 8), r = Math.floor(v * 8), fx = u * 8 - c, fy = v * 8 - r, id = hash2(c, r + 70);
    const e = clamp(Math.min(fx, 1 - fx, fy, 1 - fy) / 0.05, 0, 1), n = fbm(u, v, 6, 4);
    const dark = (c + r) % 2, dirt = smooth(clamp((n - 0.5) * 4, 0, 1));
    const g = (dark ? 0.20 : 0.62) * (0.9 + id * 0.16) * lerp(1, 0.55, dirt) * lerp(0.45, 1, e);
    o[0] = g * (dark ? 0.72 : 0.98); o[1] = g * (dark ? 1.06 : 1); o[2] = g * (dark ? 0.88 : 0.9);
    o[3] = e * 0.5 + (id > 0.93 ? n * 0.6 : 0.2);
  }],
  plate: [2.6, (u, v, o) => {
    const k = 10, a = u * k, b = v * k, c = Math.floor(a), r = Math.floor(b), fx = a - c - 0.5, fy = b - r - 0.5;
    const s = (c + r) % 2 ? 1 : -1, p = (fx + s * fy) * 0.707, q = (fx - s * fy) * 0.707;
    const bar = clamp(1 - Math.max(Math.abs(p) / 0.34, Math.abs(q) / 0.09), 0, 1) > 0 ? 1 : 0;
    const n = fbm(u, v, 6, 4), rust = smooth(clamp((n - 0.52) * 6, 0, 1)), g = 0.25 + bar * 0.09 + (fbm(u, v, 24, 2) - 0.5) * 0.1;
    o[0] = lerp(g, 0.33, rust); o[1] = lerp(g * 1.02, 0.17, rust); o[2] = lerp(g, 0.09, rust); o[3] = bar * 0.5 + n * 0.2;
  }],
  rock: [4.5, (u, v, o) => {
    const n = fbm(u, v, 4, 6), m = Math.abs(fbm(u + 0.5, v, 5, 4) - 0.5) * 2;
    const g = 0.12 + n * 0.3 - (m < 0.08 ? 0.07 : 0);
    o[0] = g; o[1] = g * 1.06; o[2] = g * 1.0; o[3] = n * 1.2 + m * 0.5;
  }],
  /* neutral grain; props tint it with vertex colour */
  wood: [1.6, (u, v, o) => {
    const g = pnoise(u * 6, v * 64, 64) * 0.55 + pnoise(u * 3 + 5, v * 20, 20) * 0.45, n = fbm(u, v, 5, 3);
    const s = 0.72 + (g - 0.5) * 0.45 + (n - 0.5) * 0.3; o[0] = s; o[1] = s * 0.98; o[2] = s * 0.94; o[3] = g * 0.5;
  }],
  metal: [1.2, (u, v, o) => {
    const n = fbm(u, v, 5, 5), chip = smooth(clamp((n - 0.60) * 14, 0, 1)), f = fbm(u, v, 40, 2);
    const s = 0.86 + (f - 0.5) * 0.18 + (n - 0.5) * 0.2;
    o[0] = lerp(s, 0.52, chip); o[1] = lerp(s, 0.34, chip); o[2] = lerp(s, 0.24, chip); o[3] = f * 0.15 - chip * 0.4;
  }],
  cloth: [1.8, (u, v, o) => {
    const w = (Math.sin(u * TAU * 64) * Math.sin(v * TAU * 64)) * 0.06, n = fbm(u, v, 5, 4);
    const s = 0.78 + w + (n - 0.5) * 0.4; o[0] = o[1] = o[2] = s; o[3] = w * 2 + n * 0.8;
  }]
};

/* Builds one texture per call so the loader can paint progress between them. */
function* buildTextures(size) {
  for (const k of Object.keys(TEXTURE_RECIPES)) {
    const small = k === 'wood' || k === 'metal' || k === 'cloth';
    TEX[k] = paintTexture(small ? size / 2 : size, TEXTURE_RECIPES[k][0], TEXTURE_RECIPES[k][1]);
    yield k;
  }
}

/* Six invented signal flags. Shapes differ as well as colours, so they read in the dark and for colour-blind players. */
const FLAG_NAMES = ['Cross', 'Halves', 'Border', 'Disc', 'Slash', 'Checks'];
function drawFlag(ctx, i, x, y, w, h) {
  const R = '#c8322b', W = '#efe9d8', K = '#17211d';
  ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  const r = (c, a, b, d, e) => { ctx.fillStyle = c; ctx.fillRect(a * w, b * h, d * w, e * h); };
  if (i === 0) { r(R, 0, 0, 1, 1); r(W, 0.38, 0, 0.24, 1); r(W, 0, 0.34, 1, 0.32); }
  if (i === 1) { r(W, 0, 0, 0.5, 1); r(R, 0.5, 0, 0.5, 1); }
  if (i === 2) { r(K, 0, 0, 1, 1); r(W, 0.2, 0.26, 0.6, 0.48); }
  if (i === 3) { r(W, 0, 0, 1, 1); ctx.fillStyle = K; ctx.beginPath(); ctx.arc(w / 2, h / 2, h * 0.3, 0, TAU); ctx.fill(); }
  if (i === 4) { r(W, 0, 0, 1, 1); ctx.strokeStyle = R; ctx.lineWidth = h * 0.34; ctx.beginPath(); ctx.moveTo(-w * 0.1, h * 1.1); ctx.lineTo(w * 1.1, -h * 0.1); ctx.stroke(); }
  if (i === 5) { r(W, 0, 0, 1, 1); for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) if ((a + b) % 2) r(K, a / 4, b / 3, 0.25, 1 / 3); }
  ctx.restore();
}
function flagCanvas(i, w = 192, h = 128) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  drawFlag(c.getContext('2d'), i, 0, 0, w, h); return c;
}
/* Painted sign boards over the doors. */
function signTexture(text) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const x = c.getContext('2d');
  x.fillStyle = '#e6dfcb'; x.fillRect(0, 0, 512, 96);
  x.strokeStyle = '#a62a22'; x.lineWidth = 7; x.strokeRect(9, 9, 494, 78);
  x.fillStyle = '#1b2521'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '46px "Stardos Stencil","Stencil","Impact",serif';
  x.fillText(text, 256, 51, 460);
  x.globalAlpha = 0.3; x.fillStyle = '#5a3a22';
  for (let i = 0; i < 40; i++) x.fillRect(hash2(i, 1) * 512, hash2(i, 2) * 96, hash2(i, 3) * 26, 1 + hash2(i, 4) * 3);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}
