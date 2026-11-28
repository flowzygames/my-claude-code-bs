// Painted once at start-up: one 1024x1408 canvas holds every product facing, sign, poster, screen, dial and decal the
// shop interiors use; a small second canvas is repainted per shop (name board, hours plate, sticky note, panel display).
import * as THREE from 'three';
import { mulberry32 } from '../util.js';

const AW = 1024, AH = 1408;
export const UV = {};
export const STRIPS = {}; // family -> [uv names]
let atlas = null, dyn = null;

function regi(name, x, y, w, h, W = AW, H = AH, into = UV) { into[name] = [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H]; }

export function getAtlas() {
  if (atlas) return atlas;
  const c = document.createElement('canvas'); c.width = AW; c.height = AH;
  const g = c.getContext('2d'); const R = mulberry32(90210);
  const r = (a, b) => a + (b - a) * R(), ri = (a, b) => Math.floor(r(a, b + 1)), pk = (a) => a[Math.floor(R() * a.length)];
  const rect = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const txt = (s, x, y, size, col, font = 'bold', align = 'center') => { g.fillStyle = col; g.font = `${font} ${size}px "Arial Narrow",Arial,sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  const BRIGHT = ['#d83a32', '#f0c828', '#2a6ab8', '#2f9a52', '#e86a28', '#f0f0f0', '#7a3a9a', '#1aa8b8', '#e84a8a', '#8ac83a', '#c8a050'];
  const BRANDS = ['KRUNCH', 'VOLT', 'SUNNY', 'RIPTIDE', 'BAYO', 'MAX', 'FIZZ', 'ZEST', 'OLE', 'LUX', 'PURA', 'TACO', 'NOVA', 'CRISP'];
  // ---- shelf strips (256 x 48): a run of products standing on a shelf lip with price tags
  const families = ['grocery', 'grocery', 'grocery', 'snacks', 'snacks', 'cans', 'bottles', 'meds', 'meds', 'liquor', 'liquor', 'liquor', 'tools', 'tools', 'tech', 'tech', 'folded', 'folded', 'mags', 'smokes', 'detergent', 'salon', 'pawn', 'cardboard', 'cardboard', 'books', 'paint', 'ammo'];
  families.forEach((fam, i) => {
    const x = (i % 4) * 256, y = Math.floor(i / 4) * 48, name = fam + i;
    (STRIPS[fam] || (STRIPS[fam] = [])).push(name); regi(name, x, y, 256, 48);
    rect(x, y, 256, 48, fam === 'cardboard' ? '#3a332a' : '#26282c'); const base = y + 43;
    let px = x + 2;
    while (px < x + 250) {
      let w = 16, h = 28, col = pk(BRIGHT);
      if (fam === 'grocery') { w = ri(13, 22); h = ri(20, 38); if (R() < 0.3) { w = 10; h = 16; } }
      else if (fam === 'snacks') { w = ri(18, 24); h = ri(24, 34); }
      else if (fam === 'cans') { w = 9; h = 16; }
      else if (fam === 'bottles') { w = ri(8, 10); h = ri(28, 38); col = pk(['#2a6a3a', '#5a3a1a', '#c8d8e0', '#d83a32', '#f0c828']); }
      else if (fam === 'liquor') { w = ri(9, 13); h = ri(30, 41); col = pk(['#a8641a', '#c88a3a', '#dfe8ea', '#2a5a2a', '#6a1a2a', '#3a2a1a', '#e8c070']); }
      else if (fam === 'meds') { w = ri(10, 14); h = ri(12, 18); col = pk(['#f4f4f0', '#e8f0f4', '#f4ece0', '#d8e8f8']); }
      else if (fam === 'tools') { w = ri(16, 22); h = ri(22, 32); col = pk(['#e8c828', '#d83a32', '#2a5ab8', '#2a2a2e', '#e86a28']); }
      else if (fam === 'tech') { w = ri(24, 34); h = ri(18, 30); col = pk(['#18181c', '#e8e8ec', '#2a2a3a', '#101014']); }
      else if (fam === 'folded') { w = 28; h = ri(16, 30); }
      else if (fam === 'mags') { w = 18; h = 27; }
      else if (fam === 'smokes') { w = 9; h = 12; }
      else if (fam === 'detergent') { w = ri(16, 20); h = ri(22, 30); col = pk(['#f0f0f0', '#2a8ad8', '#e86a28', '#7ac83a']); }
      else if (fam === 'salon') { w = ri(6, 9); h = ri(12, 22); col = pk(['#f0c8d8', '#c8e8f0', '#f0f0e0', '#2a2a2e', '#d8b8f0']); }
      else if (fam === 'pawn') { w = ri(14, 30); h = ri(10, 30); col = pk(['#2a2a2e', '#8a6a3a', '#c8c8c8', '#d8b040', '#5a3a2a']); }
      else if (fam === 'cardboard') { w = ri(28, 44); h = ri(22, 40); col = pk(['#a8845a', '#b8946a', '#9a7a52', '#c8a47a']); }
      else if (fam === 'books') { w = ri(5, 9); h = ri(24, 36); col = pk(['#8a2a2a', '#2a4a7a', '#2a5a3a', '#d8c8a0', '#3a2a1a']); }
      else if (fam === 'paint') { w = ri(14, 18); h = ri(16, 20); col = pk(['#d8d8d0', '#c8c8c0']); }
      else if (fam === 'ammo') { w = ri(14, 20); h = ri(10, 16); col = pk(['#3a5a2a', '#a8841a', '#2a2a2e', '#8a1a1a']); }
      if (px + w > x + 254) break;
      const top = base - h;
      if (fam === 'smokes') { for (let row = 0; row < 3; row++) { const yy = y + 4 + row * 13; rect(px, yy, w, 12, pk(['#f0f0f0', '#d83a32', '#2a2a2e', '#c8a050', '#2a6ab8'])); rect(px, yy + 7, w, 2, '#f0f0f0'); } px += w + 1; continue; }
      if (fam === 'cans') { for (let row = 0; row < 2; row++) { const yy = base - 16 - row * 18; rect(px, yy, w, 16, col); rect(px, yy, w, 2, '#c8ccd0'); rect(px + 2, yy + 5, w - 4, 4, '#f0f0f0'); } px += w + 1; continue; }
      if (fam === 'folded') { for (let yy = base; yy > top; yy -= 6) { rect(px, yy - 6, w, 5, pk(BRIGHT)); rect(px, yy - 1, w, 1, '#101010'); } px += w + 3; continue; }
      if (fam === 'bottles' || fam === 'liquor' || fam === 'salon') {
        const neck = Math.max(3, w * 0.35), sh = h * 0.42;
        rect(px + (w - neck) / 2, top, neck, sh, col); rect(px, top + sh * 0.8, w, h - sh * 0.8, col);
        g.globalAlpha = 0.35; rect(px + 1, top + sh, 2, h - sh - 2, '#ffffff'); g.globalAlpha = 1;
        rect(px + 1, top + h * 0.6, w - 2, h * 0.22, pk(['#f0ece0', '#101010', '#e8d8a0', '#ffffff']));
        rect(px + (w - neck) / 2, top - 2, neck, 3, '#202020');
        px += w + 2; continue;
      }
      rect(px, top, w, h, col);
      if (fam === 'snacks') { g.fillStyle = col; g.beginPath(); g.ellipse(px + w / 2, top, w / 2, 3, 0, 0, Math.PI); g.fill(); rect(px + 2, top + h * 0.35, w - 4, h * 0.3, '#f8f8f0'); txt(pk(BRANDS).slice(0, 4), px + w / 2, top + h * 0.5, 6, '#202020'); }
      else if (fam === 'grocery') { rect(px, top + h * 0.25, w, h * 0.18, '#f8f4e8'); rect(px + 2, top + h * 0.55, w - 4, h * 0.3, pk(BRIGHT)); if (w > 15) txt(pk(BRANDS).slice(0, 5), px + w / 2, top + h * 0.34, 6, '#202020'); }
      else if (fam === 'meds') { rect(px, top + h * 0.3, w, 3, pk(['#d83a32', '#2a6ab8', '#2f9a52', '#7a3a9a'])); rect(px + 2, top + 2, w - 4, 3, '#2a2a2e'); }
      else if (fam === 'tools') { rect(px + 2, top + 2, w - 4, h - 4, '#e8e8ea'); rect(px + w / 2 - 1.5, top + 5, 3, h - 10, col === '#2a2a2e' ? '#888' : '#2a2a2e'); rect(px + 4, top + 5, w - 8, 4, col); }
      else if (fam === 'tech') { rect(px + 3, top + 3, w - 6, h * 0.55, pk(['#3a8ad8', '#e8483a', '#4ad88a', '#f0b83a', '#8a4ad8'])); txt(pk(['PIXL', 'ORB', 'NOVA', 'BYTE']), px + w / 2, top + h * 0.8, 6, '#c8c8cc'); }
      else if (fam === 'mags') { rect(px + 1, top + 1, w - 2, 6, '#f0f0f0'); txt(pk(['VIBE', 'GLAM', 'AUTO', 'GOAL', 'STAR']), px + w / 2, top + 4, 5, col); rect(px + 3, top + 9, w - 6, h - 12, pk(['#e8b890', '#c88a6a', '#8a6a5a', '#f0d0b0'])); }
      else if (fam === 'detergent') { rect(px + 3, top + h * 0.3, w - 6, h * 0.4, '#f8f8f0'); rect(px + w - 6, top - 4, 4, 6, col); }
      else if (fam === 'cardboard') { rect(px, top + h / 2 - 2, w, 4, '#d8c8a0'); g.strokeStyle = '#5a4a30'; g.lineWidth = 1; g.strokeRect(px + 0.5, top + 0.5, w - 1, h - 1); txt('↑↑', px + w / 2, top + h * 0.28, 7, '#3a2a1a'); }
      else if (fam === 'books') { rect(px, top + 4, w, 2, '#d8c890'); }
      else if (fam === 'paint') { rect(px, top, w, 3, '#8a8a8a'); rect(px + 2, top + 5, w - 4, h - 8, pk(BRIGHT)); }
      else if (fam === 'ammo') { rect(px + 2, top + 3, w - 4, 4, '#f0e8c8'); }
      else if (fam === 'pawn') { rect(px + 2, top + 2, Math.max(2, w * 0.4), Math.max(2, h * 0.4), '#101010'); }
      px += w + (fam === 'cardboard' ? 2 : 1);
    }
    if (fam !== 'cardboard') { rect(x, base, 256, 5, '#b8bcc0'); for (let tx = x + 6; tx < x + 250; tx += ri(18, 34)) rect(tx, base + 1, 8, 3, R() < 0.2 ? '#f0c828' : '#f8f8f8'); }
  });
  // ---- signs (256 x 64) at x 0..1024, y 336..592
  const signs = [['staff', 'STAFF ONLY', '#f8f8f8', '#b81c1c'], ['office', 'OFFICE · PRIVATE', '#101010', '#e8e4d8'], ['exit', 'EXIT', '#f8f8f8', '#1a8a3a'], ['nosmoke', 'NO SMOKING', '#d81c1c', '#f8f8f8'],
    ['cctv', 'CCTV IN OPERATION', '#101010', '#f0c828'], ['lotto', 'LUCKY SEVEN LOTTO', '#f8f8f8', '#7a1aa8'], ['open', 'OPEN', '#ff3a3a', '#1a0606'], ['closed', 'CLOSED', '#f8f8f8', '#2a2a2e'],
    ['alarm', 'ARMED RESPONSE', '#f8f8f8', '#c81c1c'], ['gold', 'WE BUY GOLD', '#f0c828', '#101010'], ['rx', 'Rx  PHARMACY', '#f8f8f8', '#1a8a4a'], ['range', 'RANGE · EYES & EARS', '#f8f8f8', '#3a3a30'],
    ['fitting', 'FITTING ROOMS', '#f8f8f8', '#3a2a3a'], ['sale', 'SALE  40% OFF', '#f8f8f8', '#d82a2a'], ['atm', 'ATM  CASH', '#f8f8f8', '#1a4a8a'], ['emergency', 'EMERGENCY EXIT · ALARMED', '#f8f8f8', '#b81c1c']];
  signs.forEach(([id, s, fg, bg], i) => { const x = (i % 4) * 256, y = 336 + Math.floor(i / 4) * 64; regi('sign_' + id, x, y, 256, 64); rect(x, y, 256, 64, bg); g.strokeStyle = fg; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, 246, 54); txt(s, x + 128, y + 33, s.length > 16 ? 22 : 30, fg); });
  // ---- 128 x 96 tiles at y 592..784 (8 per row, 2 rows)
  const T = (name, i, fn) => { const x = (i % 8) * 128, y = 592 + Math.floor(i / 8) * 96; regi(name, x, y, 128, 96); g.save(); g.beginPath(); g.rect(x, y, 128, 96); g.clip(); fn(x, y, 128, 96); g.restore(); };
  T('tv_sport', 0, (x, y, w, h) => { rect(x, y, w, h, '#2a8a3a'); for (let k = 0; k < 6; k++) rect(x + k * 22, y, 11, h, '#2f9a42'); rect(x, y + 46, w, 2, '#f0f0f0'); g.strokeStyle = '#f0f0f0'; g.lineWidth = 2; g.beginPath(); g.arc(x + 64, y + 47, 16, 0, 7); g.stroke(); rect(x + 6, y + 6, 46, 12, '#101418'); txt('PVL 2-1', x + 29, y + 12, 9, '#f0f0f0'); });
  T('tv_news', 1, (x, y, w, h) => { const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, '#1a3a7a'); gr.addColorStop(1, '#0a1a3a'); g.fillStyle = gr; g.fillRect(x, y, w, h); rect(x + 44, y + 18, 40, 52, '#c8946a'); rect(x + 40, y + 50, 48, 30, '#1c2030'); rect(x, y + 72, w, 16, '#c81c1c'); txt('BREAKING · HARBOR PROJECT', x + 64, y + 80, 8, '#f8f8f8'); rect(x, y + 88, w, 8, '#101010'); });
  T('tv_nature', 2, (x, y, w, h) => { const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, '#f0a050'); gr.addColorStop(0.5, '#f8d890'); gr.addColorStop(0.55, '#2a6a8a'); gr.addColorStop(1, '#1a3a5a'); g.fillStyle = gr; g.fillRect(x, y, w, h); g.fillStyle = '#fff4c0'; g.beginPath(); g.arc(x + 86, y + 44, 12, 0, 7); g.fill(); g.fillStyle = '#1a2a1a'; g.beginPath(); g.moveTo(x, y + 54); g.lineTo(x + 30, y + 30); g.lineTo(x + 60, y + 54); g.fill(); });
  T('tv_toon', 3, (x, y, w, h) => { rect(x, y, w, h, '#f8d828'); for (let k = 0; k < 7; k++) { g.fillStyle = pk(BRIGHT); g.beginPath(); g.arc(x + r(10, 118), y + r(10, 86), r(6, 18), 0, 7); g.fill(); } });
  T('static', 4, (x, y, w, h) => { for (let yy = 0; yy < h; yy += 2) for (let xx = 0; xx < w; xx += 2) { const v = ri(30, 200); rect(x + xx, y + yy, 2, 2, `rgb(${v},${v},${v})`); } });
  T('nosignal', 5, (x, y, w, h) => { rect(x, y, w, h, '#1a2ab8'); txt('NO SIGNAL', x + 64, y + 48, 16, '#f0f0f0'); });
  T('cctvgrid', 6, (x, y, w, h) => { const cols = ['#3a4038', '#2a302a', '#343a36', '#2c322e']; for (let k = 0; k < 4; k++) { const xx = x + (k % 2) * 64, yy = y + Math.floor(k / 2) * 48; rect(xx, yy, 63, 47, cols[k]); rect(xx + 8, yy + 20, 18, 26, '#4a504a'); rect(xx + 34, yy + 10, 24, 30, '#3a403a'); txt('CAM ' + (k + 1), xx + 14, yy + 6, 7, '#e8f0e8', 'bold', 'center'); } rect(x + 63, y, 2, h, '#101010'); rect(x, y + 47, w, 2, '#101010'); });
  T('dvr', 7, (x, y, w, h) => { rect(x, y, w, h, '#16181c'); rect(x + 6, y + 10, 70, 10, '#08080a'); for (let k = 0; k < 4; k++) rect(x + 88 + k * 9, y + 12, 5, 5, k === 0 ? '#3aff6a' : '#ff3a2a'); txt('NVR-16 · REC', x + 40, y + 40, 10, '#8a9098'); rect(x, y + 60, w, 36, '#101216'); });
  T('dial', 8, (x, y, w, h) => { rect(x, y, w, h, '#2a2c30'); const cx = x + 64, cy = y + 48; g.fillStyle = '#c8ccd0'; g.beginPath(); g.arc(cx, cy, 44, 0, 7); g.fill(); g.fillStyle = '#16181c'; g.beginPath(); g.arc(cx, cy, 40, 0, 7); g.fill(); for (let k = 0; k < 100; k++) { const a = k / 100 * Math.PI * 2 - Math.PI / 2, l = k % 10 === 0 ? 8 : k % 5 === 0 ? 5 : 3; g.strokeStyle = '#e8e8e8'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx + Math.cos(a) * 39, cy + Math.sin(a) * 39); g.lineTo(cx + Math.cos(a) * (39 - l), cy + Math.sin(a) * (39 - l)); g.stroke(); if (k % 10 === 0) txt(String(k), cx + Math.cos(a) * 26, cy + Math.sin(a) * 26, 8, '#e8e8e8'); } g.fillStyle = '#8a8e94'; g.beginPath(); g.arc(cx, cy, 12, 0, 7); g.fill(); });
  T('keypad', 9, (x, y, w, h) => { rect(x, y, w, h, '#d8d8d0'); rect(x + 10, y + 6, 108, 18, '#203a28'); for (let k = 0; k < 12; k++) { const xx = x + 22 + (k % 3) * 30, yy = y + 30 + Math.floor(k / 3) * 16; rect(xx, yy, 24, 13, '#f4f4f0'); txt(['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'][k], xx + 12, yy + 7, 9, '#202020'); } });
  T('fridge', 10, (x, y, w, h) => { rect(x, y, w, h, '#dfeaf0'); for (let s = 0; s < 4; s++) { const yy = y + 6 + s * 23; rect(x, yy + 20, w, 3, '#9aa8b0'); for (let px = x + 3; px < x + w - 8; px += 10) { const c = pk(['#d83a32', '#2a6ab8', '#f0c828', '#2f9a52', '#e86a28', '#f0f0f0', '#5a3a1a']); if (s < 2) { rect(px, yy + 4, 8, 16, c); rect(px + 1, yy + 2, 6, 2, '#c8ccd0'); } else { rect(px + 2, yy - 2, 4, 6, c); rect(px, yy + 4, 8, 16, c); } } } });
  T('washer', 11, (x, y, w, h) => { rect(x, y, w, h, '#e8ecee'); rect(x, y, w, 16, '#c8ccd0'); rect(x + 8, y + 4, 30, 8, '#203a48'); g.fillStyle = '#7a8a94'; g.beginPath(); g.arc(x + 64, y + 56, 32, 0, 7); g.fill(); g.fillStyle = '#20303a'; g.beginPath(); g.arc(x + 64, y + 56, 25, 0, 7); g.fill(); g.fillStyle = 'rgba(160,200,230,.35)'; g.beginPath(); g.arc(x + 58, y + 50, 12, 0, 7); g.fill(); rect(x + 98, y + 4, 10, 8, '#f0c828'); });
  T('slushie', 12, (x, y, w, h) => { rect(x, y, w, h, '#d8d8d8'); for (let k = 0; k < 2; k++) { const xx = x + 10 + k * 58; rect(xx, y + 10, 50, 56, '#bfe0f0'); rect(xx + 4, y + 30, 42, 36, k ? '#d82a4a' : '#2a6ad8'); } rect(x, y + 70, w, 26, '#2a2a30'); txt('SLUSH-O', x + 64, y + 82, 12, '#f0c828'); });
  T('lotto', 13, (x, y, w, h) => { rect(x, y, w, h, '#5a1a8a'); txt('LUCKY 7', x + 64, y + 14, 16, '#f0c828'); for (let k = 0; k < 8; k++) { const xx = x + 8 + (k % 4) * 29, yy = y + 30 + Math.floor(k / 4) * 32; rect(xx, yy, 25, 28, pk(BRIGHT)); txt('$' + pk(['1', '2', '5', '10', '20']), xx + 12, yy + 14, 9, '#101010'); } });
  T('tray', 14, (x, y, w, h) => { rect(x, y, w, h, '#1a1a3a'); for (let k = 0; k < 14; k++) { const xx = x + 8 + (k % 7) * 17, yy = y + 18 + Math.floor(k / 7) * 40; g.strokeStyle = pk(['#f0d060', '#e8e8f0', '#f0c040']); g.lineWidth = 2; g.beginPath(); g.arc(xx, yy, 5, 0, 7); g.stroke(); g.fillStyle = pk(['#ffffff', '#7ad0ff', '#ff5a7a', '#5aff9a']); g.beginPath(); g.arc(xx, yy - 6, 2.5, 0, 7); g.fill(); } for (let k = 0; k < 30; k++) rect(x + r(0, 128), y + r(0, 96), 1, 1, '#ffffff'); });
  T('cork', 15, (x, y, w, h) => { rect(x, y, w, h, '#b8865a'); for (let k = 0; k < 9; k++) { const xx = x + r(4, 96), yy = y + r(4, 64); rect(xx, yy, ri(20, 30), ri(22, 30), pk(['#f8f8f0', '#f0e8c0', '#e8f0f8', '#f8d8d8'])); for (let l = 0; l < 4; l++) rect(xx + 3, yy + 5 + l * 5, 16, 1, '#7a7a8a'); rect(xx + 8, yy + 1, 3, 3, '#d82a2a'); } });
  // ---- 256 x 120 panels at y 784..904 (4 per row)
  const P = (name, i, fn) => { const x = (i % 4) * 256, y = 784 + Math.floor(i / 4) * 120; regi(name, x, y, 256, 120); g.save(); g.beginPath(); g.rect(x, y, 256, 120); g.clip(); fn(x, y, 256, 120); g.restore(); };
  P('flash', 0, (x, y) => { rect(x, y, 256, 120, '#f0e8d8'); for (let k = 0; k < 8; k++) { const cx = x + 32 + (k % 4) * 64, cy = y + 30 + Math.floor(k / 4) * 60; g.lineWidth = 2.5; g.strokeStyle = '#101010'; g.fillStyle = pk(['#c81c1c', '#1a8a4a', '#1a4ab8', '#e8a020']); g.beginPath();
    if (k % 4 === 0) { g.moveTo(cx, cy + 14); g.bezierCurveTo(cx - 22, cy - 2, cx - 10, cy - 20, cx, cy - 6); g.bezierCurveTo(cx + 10, cy - 20, cx + 22, cy - 2, cx, cy + 14); }
    else if (k % 4 === 1) { g.moveTo(cx, cy - 22); g.lineTo(cx + 5, cy + 8); g.lineTo(cx, cy + 22); g.lineTo(cx - 5, cy + 8); g.closePath(); }
    else if (k % 4 === 2) { g.arc(cx, cy, 12, 0, 7); }
    else { g.moveTo(cx - 18, cy); g.quadraticCurveTo(cx, cy - 18, cx + 18, cy); g.quadraticCurveTo(cx, cy + 6, cx - 18, cy); }
    g.fill(); g.stroke(); rect(cx - 20, cy + 18, 40, 7, '#101010'); } });
  P('menu', 1, (x, y) => { rect(x, y, 256, 120, '#16201a'); txt('MENU', x + 128, y + 14, 16, '#f0c828'); for (let k = 0; k < 7; k++) { rect(x + 14, y + 30 + k * 12, ri(80, 150), 4, '#e8e8e0'); txt('$' + ri(3, 18) + '.' + pk(['00', '50', '95']), x + 228, y + 32 + k * 12, 9, '#e8e8e0'); } });
  P('guns', 2, (x, y) => { rect(x, y, 256, 120, '#6a5a48'); for (let yy = y + 4; yy < y + 120; yy += 8) for (let xx = x + 4; xx < x + 256; xx += 8) rect(xx, yy, 2, 2, '#3a3028'); for (let k = 0; k < 4; k++) { const yy = y + 12 + k * 26; rect(x + 14, yy + 6, 150, 7, '#18181a'); rect(x + 30, yy + 12, 24, 10, '#3a2618'); rect(x + 150, yy + 4, 40, 9, '#3a2618'); rect(x + 90, yy + 12, 6, 8, '#18181a'); } for (let k = 0; k < 6; k++) { const xx = x + 200 + (k % 2) * 26, yy = y + 10 + Math.floor(k / 2) * 36; rect(xx, yy, 22, 7, '#18181a'); rect(xx + 2, yy + 6, 7, 12, '#18181a'); } });
  P('guitars', 3, (x, y) => { rect(x, y, 256, 120, '#5a4a3a'); for (let k = 0; k < 5; k++) { const cx = x + 26 + k * 50, c = pk(['#c83a1a', '#e8b040', '#101010', '#f0f0f0', '#2a6ab8']); rect(cx - 2, y + 8, 4, 60, '#3a2a1a'); g.fillStyle = c; g.beginPath(); g.ellipse(cx, y + 78, 14, 12, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(cx, y + 98, 18, 15, 0, 0, 7); g.fill(); g.fillStyle = '#101010'; g.beginPath(); g.arc(cx, y + 86, 4, 0, 7); g.fill(); rect(cx - 4, y + 4, 8, 6, '#1a1a1a'); } });
  P('backbar', 4, (x, y) => { rect(x, y, 256, 120, '#2a1a10'); for (let s = 0; s < 3; s++) { const yy = y + 36 + s * 40; rect(x, yy, 256, 4, '#c8a060'); for (let px = x + 4; px < x + 250; px += ri(11, 15)) { const h = ri(20, 32), c = pk(['#c88a3a', '#e8d8a0', '#2a6a3a', '#a81c2a', '#f0e8f0', '#5a3a1a']); g.globalAlpha = 0.9; rect(px, yy - h, 9, h, c); rect(px + 3, yy - h - 6, 3, 7, c); g.globalAlpha = 1; rect(px + 1, yy - h * 0.55, 7, 5, '#f0ece0'); } } });
  P('shutter', 5, (x, y) => { for (let yy = y; yy < y + 120; yy += 6) { rect(x, yy, 256, 3, '#8a8e92'); rect(x, yy + 3, 256, 3, '#6a6e72'); } for (let k = 0; k < 6; k++) { g.globalAlpha = 0.25; rect(x + r(0, 230), y + r(0, 100), r(10, 50), r(4, 20), '#3a3020'); g.globalAlpha = 1; } txt('NO PARKING · DELIVERIES', x + 128, y + 104, 11, '#d8d0b0'); });
  P('tape', 6, (x, y) => { rect(x, y, 256, 120, '#f0d020'); for (let k = 0; k < 4; k++) { rect(x, y + k * 30, 256, 2, '#101010'); txt('POLICE LINE  DO NOT CROSS', x + 128, y + 15 + k * 30, 16, '#101010'); } });
  P('poster', 7, (x, y) => { rect(x, y, 256, 120, '#1a1a2a'); for (let k = 0; k < 3; k++) { const xx = x + 6 + k * 84; rect(xx, y + 6, 76, 108, pk(['#c83a32', '#2a4a8a', '#e8a020', '#3a8a5a'])); g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.arc(xx + 38, y + 48, 22, 0, 7); g.fill(); rect(xx + 6, y + 86, 64, 8, '#f0f0f0'); rect(xx + 12, y + 98, 52, 4, '#f0f0f0'); } });
  P('pastry', 8, (x, y) => { rect(x, y, 256, 120, '#f0e0c0'); for (let s = 0; s < 2; s++) { const yy = y + 30 + s * 56; rect(x, yy + 16, 256, 4, '#c8b8a0'); for (let px = x + 12; px < x + 250; px += 26) { g.fillStyle = pk(['#c8822a', '#e8b860', '#8a4a1a', '#f0d0a0', '#d86a8a']); g.beginPath(); g.ellipse(px, yy + 8, 11, 8, 0, 0, 7); g.fill(); if (R() < 0.4) { g.fillStyle = '#f0e8e0'; g.beginPath(); g.arc(px, yy + 8, 3, 0, 7); g.fill(); } } } });
  P('pole', 9, (x, y) => { rect(x, y, 256, 120, '#f0f0f0'); g.save(); g.translate(x, y); for (let k = -6; k < 20; k++) { g.fillStyle = k % 2 ? '#d81c1c' : '#1a3ab8'; g.beginPath(); g.moveTo(k * 24, 0); g.lineTo(k * 24 + 12, 0); g.lineTo(k * 24 + 72, 120); g.lineTo(k * 24 + 60, 120); g.fill(); } g.restore(); });
  P('curtain', 10, (x, y) => { for (let px = 0; px < 256; px += 8) { const v = 60 + Math.sin(px * 0.4) * 30; rect(x + px, y, 8, 120, `rgb(${v + 50},${v * 0.25},${v * 0.35})`); } });
  P('screens', 11, (x, y) => { rect(x, y, 256, 120, '#0a0a0c'); for (let k = 0; k < 8; k++) { const xx = x + 4 + (k % 4) * 63, yy = y + 4 + Math.floor(k / 4) * 58; const gr = g.createLinearGradient(xx, yy, xx + 58, yy + 52); gr.addColorStop(0, pk(['#3a8ad8', '#e8483a', '#4ad88a', '#f0b83a', '#8a4ad8', '#1ac8d8'])); gr.addColorStop(1, pk(['#101a3a', '#3a0a1a', '#0a3a1a', '#3a2a0a'])); g.fillStyle = gr; g.fillRect(xx, yy, 58, 52); } });
  P('neon_open', 12, (x, y) => { rect(x, y, 256, 120, '#000'); g.shadowColor = '#ff2a2a'; g.shadowBlur = 16; g.strokeStyle = '#ff6a5a'; g.lineWidth = 6; g.strokeRect(x + 20, y + 18, 216, 84); txt('OPEN', x + 128, y + 62, 64, '#ffd0c8'); g.shadowBlur = 0; });
  P('neon_beer', 13, (x, y) => { rect(x, y, 256, 120, '#000'); g.shadowColor = '#3ad0ff'; g.shadowBlur = 14; txt('COLD BEER', x + 128, y + 40, 42, '#bff0ff'); g.shadowColor = '#ffc83a'; txt('★ BAY LAGER ★', x + 128, y + 88, 30, '#fff0b0'); g.shadowBlur = 0; });
  P('neon_tattoo', 14, (x, y) => { rect(x, y, 256, 120, '#000'); g.shadowColor = '#ff3ad0'; g.shadowBlur = 16; txt('TATTOO', x + 128, y + 46, 54, '#ffc8f0'); g.shadowColor = '#3affb0'; txt('WALK-INS', x + 128, y + 94, 28, '#c8ffe8'); g.shadowBlur = 0; });
  P('neon_coffee', 15, (x, y) => { rect(x, y, 256, 120, '#000'); g.shadowColor = '#ffb03a'; g.shadowBlur = 14; txt('COFFEE', x + 128, y + 50, 56, '#ffe0b0'); g.shadowColor = '#ff5a3a'; txt('& PIE', x + 128, y + 96, 30, '#ffd0c0'); g.shadowBlur = 0; });
  // ---- odds at y 1264..1384
  const O = (name, x, y, w, h, fn) => { regi(name, x, y, w, h); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); fn(x, y, w, h); g.restore(); };
  O('wood', 0, 1264, 128, 120, (x, y) => { rect(x, y, 128, 120, '#7a5434'); for (let k = 0; k < 40; k++) { g.globalAlpha = 0.25; rect(x, y + r(0, 120), 128, 1, '#3a2414'); } g.globalAlpha = 1; });
  O('tile', 128, 1264, 128, 120, (x, y) => { for (let k = 0; k < 8; k++) for (let l = 0; l < 8; l++) rect(x + k * 16, y + l * 15, 15, 14, (k + l) % 2 ? '#e8e8e4' : '#d8d8d4'); });
  O('clock', 256, 1264, 120, 120, (x, y) => { rect(x, y, 120, 120, '#000'); g.fillStyle = '#f4f4f0'; g.beginPath(); g.arc(x + 60, y + 60, 56, 0, 7); g.fill(); g.strokeStyle = '#101010'; g.lineWidth = 4; g.stroke(); for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; rect(x + 60 + Math.cos(a) * 46 - 2, y + 60 + Math.sin(a) * 46 - 2, 4, 4, '#101010'); } rect(x + 58, y + 22, 4, 40, '#101010'); rect(x + 58, y + 58, 30, 4, '#101010'); });
  O('photo', 376, 1264, 96, 120, (x, y) => { rect(x, y, 96, 120, '#f0ece0'); rect(x + 8, y + 8, 80, 80, '#7a9ab8'); g.fillStyle = '#d8a87a'; g.beginPath(); g.arc(x + 48, y + 44, 18, 0, 7); g.fill(); rect(x + 26, y + 62, 44, 26, '#2a3a5a'); txt('EMPLOYEE', x + 48, y + 98, 11, '#202020'); txt('OF THE MONTH', x + 48, y + 110, 9, '#202020'); });
  O('mirror', 472, 1264, 64, 120, (x, y) => { const gr = g.createLinearGradient(x, y, x + 64, y + 120); gr.addColorStop(0, '#c8d8e0'); gr.addColorStop(0.5, '#8aa0b0'); gr.addColorStop(1, '#d8e4ea'); g.fillStyle = gr; g.fillRect(x, y, 64, 120); g.globalAlpha = 0.4; rect(x + 10, y, 6, 120, '#ffffff'); g.globalAlpha = 1; });
  O('garments', 536, 1264, 128, 120, (x, y) => { for (let px = 0; px < 128; px += 9) { const c = pk(BRIGHT.concat(['#1c1c22', '#3a2a1c', '#e8e4dc'])); rect(x + px, y + 8, 8, ri(70, 110), c); rect(x + px + 3, y, 2, 10, '#8a8e94'); } });
  O('bell', 664, 1264, 96, 96, (x, y) => { rect(x, y, 96, 96, '#c81c1c'); g.fillStyle = '#e8e8e8'; g.beginPath(); g.arc(x + 48, y + 40, 24, Math.PI, 0); g.lineTo(x + 76, y + 52); g.lineTo(x + 20, y + 52); g.fill(); txt('ALARM', x + 48, y + 72, 16, '#f8f8f8'); txt('MONITORED 24H', x + 48, y + 88, 9, '#f8f8f8'); });
  O('noteblank', 760, 1264, 64, 64, (x, y) => { rect(x, y, 64, 64, '#f8e868'); });
  O('cash', 824, 1264, 64, 64, (x, y) => { rect(x, y, 64, 64, '#5a8a4a'); rect(x + 4, y + 4, 56, 56, '#7aa868'); g.fillStyle = '#4a7a3a'; g.beginPath(); g.arc(x + 32, y + 32, 14, 0, 7); g.fill(); rect(x, y + 28, 64, 8, '#e8e0c8'); });
  O('ink', 888, 1264, 136, 120, (x, y) => { rect(x, y, 136, 120, '#2a2a2e'); for (let k = 0; k < 10; k++) { const xx = x + 8 + (k % 5) * 26, yy = y + 20 + Math.floor(k / 5) * 52; rect(xx, yy, 14, 26, pk(['#d81c1c', '#1a1a1a', '#1a8a3a', '#1a4ab8', '#e8c020', '#8a1ab8'])); rect(xx + 4, yy - 6, 6, 6, '#e8e8e8'); } });
  atlas = new THREE.CanvasTexture(c); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4; atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter;
  return atlas;
}

// ---- the per-shop canvas (512 x 256): name board, hours plate, sticky note, panel display
export const DUV = {};
regi('name', 0, 0, 512, 96, 512, 256, DUV); regi('hours', 0, 96, 192, 160, 512, 256, DUV); regi('note', 192, 96, 96, 96, 512, 256, DUV); regi('panel', 288, 96, 224, 64, 512, 256, DUV); regi('noteCode', 192, 192, 96, 64, 512, 256, DUV); regi('safeLcd', 288, 160, 224, 48, 512, 256, DUV); regi('closedSign', 288, 208, 224, 48, 512, 256, DUV);
export function getDyn() {
  if (dyn) return dyn;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  dyn = { canvas: c, g: c.getContext('2d'), tex: new THREE.CanvasTexture(c) }; dyn.tex.colorSpace = THREE.SRGBColorSpace;
  return dyn;
}
const fit = (g, s, max, size) => { g.font = `bold ${size}px "Arial Narrow",Arial,sans-serif`; while (g.measureText(s).width > max && size > 8) { size -= 2; g.font = `bold ${size}px "Arial Narrow",Arial,sans-serif`; } return size; };
// repaint the shop-specific regions
export function paintDyn(shop, fg, bg, hoursText, note) {
  const D = getDyn(), g = D.g;
  g.clearRect(0, 0, 512, 256);
  g.fillStyle = bg; g.fillRect(0, 0, 512, 96); g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(6, 6, 500, 84);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, shop.name.toUpperCase(), 470, 56); g.fillText(shop.name.toUpperCase(), 256, 50);
  g.fillStyle = '#f4f2ea'; g.fillRect(0, 96, 192, 160); g.fillStyle = '#101010'; g.font = 'bold 20px Arial'; g.fillText('HOURS', 96, 118); g.font = 'bold 18px Arial'; hoursText.split('\n').forEach((l, i) => g.fillText(l, 96, 148 + i * 24));
  g.fillStyle = '#f8e868'; g.fillRect(192, 96, 96, 96); g.fillStyle = '#2a2a6a'; g.font = 'italic bold 15px "Comic Sans MS",cursive'; (note || ['', '', '']).forEach((l, i) => g.fillText(l, 240, 118 + i * 22));
  g.fillStyle = '#f8e868'; g.fillRect(192, 192, 96, 64);
  D.tex.needsUpdate = true;
}
// the alarm panel's little LCD and the safe's lock screen
export function paintPanel(line1, line2, col = '#9aff9a') {
  const D = getDyn(), g = D.g; g.fillStyle = '#0c1a10'; g.fillRect(288, 96, 224, 64); g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 22px monospace'; g.fillText(line1, 400, 116); g.font = 'bold 16px monospace'; g.fillText(line2 || '', 400, 144); D.tex.needsUpdate = true;
}
export function paintSafe(line, col = '#ffb03d') { const D = getDyn(), g = D.g; g.fillStyle = '#100c06'; g.fillRect(288, 160, 224, 48); g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 20px monospace'; g.fillText(line, 400, 184); D.tex.needsUpdate = true; }
export function paintClosed(line1, line2) { const D = getDyn(), g = D.g; g.fillStyle = '#f4f2ea'; g.fillRect(288, 208, 224, 48); g.fillStyle = '#b81c1c'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 20px Arial'; g.fillText(line1, 400, 222); g.fillStyle = '#202020'; g.font = 'bold 13px Arial'; g.fillText(line2 || '', 400, 243); D.tex.needsUpdate = true; }
