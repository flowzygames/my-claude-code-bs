// Painted once on first use: one 1024x1184 canvas with everything the venue and building interiors show that the shop atlas
// does not: arcade screens and marquees, film and gym posters, bank and club signage, deposit boxes, mailboxes, key cubbies,
// prize shelves, polish racks, LED walls, elevator doors, stained glass and a strip of door-number digits. All names are
// fictional.
import * as THREE from 'three';
import { mulberry32 } from '../util.js';

const AW = 1024, AH = 1184;
export const VUV = {};
let atlas = null;
function regi(name, x, y, w, h) { VUV[name] = [x / AW, 1 - (y + h) / AH, (x + w) / AW, 1 - y / AH]; }

export function getVenueAtlas() {
  if (atlas) return atlas;
  const c = document.createElement('canvas'); c.width = AW; c.height = AH;
  const g = c.getContext('2d'), R = mulberry32(4242);
  const r = (a, b) => a + (b - a) * R(), pk = (a) => a[Math.floor(R() * a.length)];
  const rect = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const txt = (s, x, y, size, col, font = 'bold', align = 'center', face = '"Arial Narrow",Arial,sans-serif') => { g.fillStyle = col; g.font = `${font} ${size}px ${face}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  const clip = (x, y, w, h, fn) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); fn(); g.restore(); };
  const BR = ['#ff3a6a', '#3af0ff', '#ffd23d', '#7aff5a', '#b85aff', '#ff8a2a'];
  rect(0, 0, AW, AH, '#202024');

  // ---- arcade screens 128x96 (row y 0)
  const SCR = (name, i, fn) => { const x = i * 128, y = 0; regi(name, x, y, 128, 96); clip(x, y, 128, 96, () => fn(x, y)); };
  SCR('ar_run', 0, (x, y) => { rect(x, y, 128, 96, '#0a0420'); for (let k = 0; k < 12; k++) { g.strokeStyle = k % 2 ? '#ff3af0' : '#3af0ff'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 64, y + 40); g.lineTo(x + k * 12 - 4, y + 96); g.stroke(); } rect(x, y + 40, 128, 2, '#ff3af0'); rect(x + 54, y + 62, 14, 20, '#ffd23d'); txt('NEON RUN', x + 64, y + 16, 15, '#3af0ff'); txt('SCORE 004120', x + 64, y + 30, 9, '#f0f0f0'); });
  SCR('ar_space', 1, (x, y) => { rect(x, y, 128, 96, '#02020a'); for (let k = 0; k < 40; k++) rect(x + r(0, 128), y + r(0, 96), 1.5, 1.5, '#ffffff'); for (let k = 0; k < 10; k++) { const ix = x + 14 + (k % 5) * 22, iy = y + 16 + Math.floor(k / 5) * 16; rect(ix, iy, 12, 8, pk(BR)); rect(ix + 2, iy + 8, 2, 3, '#f0f0f0'); rect(ix + 8, iy + 8, 2, 3, '#f0f0f0'); } rect(x + 58, y + 80, 14, 8, '#7aff5a'); rect(x + 64, y + 60, 2, 12, '#ffd23d'); });
  SCR('ar_fight', 2, (x, y) => { const gr = g.createLinearGradient(x, y, x, y + 96); gr.addColorStop(0, '#ff8a2a'); gr.addColorStop(1, '#5a1a3a'); g.fillStyle = gr; g.fillRect(x, y, 128, 96); rect(x, y + 76, 128, 20, '#2a1a1a'); rect(x + 30, y + 40, 14, 36, '#2a6ab8'); rect(x + 84, y + 40, 14, 36, '#d82a2a'); rect(x + 44, y + 48, 16, 5, '#f0c090'); rect(x + 8, y + 6, 50, 6, '#ffd23d'); rect(x + 70, y + 6, 50, 6, '#ffd23d'); txt('K.O.', x + 64, y + 28, 18, '#ffffff'); });
  SCR('ar_race', 3, (x, y) => { rect(x, y, 128, 50, '#4a8ad8'); rect(x, y + 50, 128, 46, '#2a7a2a'); g.fillStyle = '#3a3a40'; g.beginPath(); g.moveTo(x + 58, y + 50); g.lineTo(x + 70, y + 50); g.lineTo(x + 128, y + 96); g.lineTo(x, y + 96); g.fill(); for (let k = 0; k < 4; k++) rect(x + 62, y + 56 + k * 10, 4, 5, '#f0f0f0'); rect(x + 50, y + 74, 28, 14, '#d82a2a'); txt('LAP 2/3', x + 30, y + 10, 10, '#ffffff'); });
  SCR('ar_puzzle', 4, (x, y) => { rect(x, y, 128, 96, '#14102a'); for (let j = 0; j < 9; j++) for (let i = 0; i < 6; i++) if (j > 3 || R() < 0.2) rect(x + 34 + i * 10, y + 6 + j * 10, 9, 9, pk(BR)); g.strokeStyle = '#f0f0f0'; g.strokeRect(x + 33, y + 5, 61, 91); txt('LINES 23', x + 112, y + 20, 8, '#f0f0f0'); });
  SCR('ar_title', 5, (x, y) => { rect(x, y, 128, 96, '#1a0a2a'); txt('INSERT', x + 64, y + 34, 18, '#ffd23d'); txt('COIN', x + 64, y + 56, 22, '#ff3af0'); txt('© 1989 BAYSIDE AMUSE', x + 64, y + 84, 8, '#8a8aa8'); });
  SCR('film0', 6, (x, y) => { const gr = g.createLinearGradient(x, y, x, y + 96); gr.addColorStop(0, '#0a1424'); gr.addColorStop(1, '#2a3a5a'); g.fillStyle = gr; g.fillRect(x, y, 128, 96); for (let k = 0; k < 8; k++) rect(x + k * 16 + 2, y + 30 + (k % 3) * 8, 10, 66, '#101820'); rect(x + 60, y + 50, 10, 34, '#1a1a1a'); g.fillStyle = '#c8d8f0'; for (let k = 0; k < 70; k++) rect(x + r(0, 128), y + r(0, 96), 0.8, 5, 'rgba(200,220,255,0.6)'); });
  SCR('film1', 7, (x, y) => { rect(x, y, 128, 96, '#f0a050'); rect(x, y + 60, 128, 36, '#2a5a7a'); g.fillStyle = '#fff4c0'; g.beginPath(); g.arc(x + 64, y + 60, 18, Math.PI, 0); g.fill(); rect(x + 20, y + 52, 6, 26, '#101010'); rect(x + 98, y + 50, 8, 28, '#101010'); });

  // ---- marquees 256x48 (row y 96)
  const MQ = [['NEON RUN', '#3af0ff', '#2a0a3a'], ['STAR BRAWL', '#ffd23d', '#3a0a0a'], ['TURBO BAY', '#ff3a6a', '#0a1a3a'], ['BLOCK PARTY', '#7aff5a', '#1a0a2a']];
  MQ.forEach(([s, fg, bg], i) => { const x = i * 256, y = 96; regi('mq' + i, x, y, 256, 48); rect(x, y, 256, 48, bg); for (let k = 0; k < 16; k++) rect(x + k * 16 + 4, y + 2, 8, 4, k % 2 ? fg : '#f0f0f0'); txt(s, x + 128, y + 28, 26, fg, 'bold', 'center', 'Impact,"Arial Black",sans-serif'); });

  // ---- posters 128x192 (row y 144): films, gym, travel, bail, club
  const POST = (name, i, fn) => { const x = i * 128, y = 144; regi(name, x, y, 128, 192); clip(x, y, 128, 192, () => fn(x, y)); };
  POST('mv0', 0, (x, y) => { rect(x, y, 128, 192, '#0a1020'); for (let k = 0; k < 80; k++) rect(x + r(0, 128), y + r(0, 150), 1, 7, 'rgba(150,190,255,0.5)'); rect(x + 50, y + 70, 28, 80, '#14141a'); rect(x + 54, y + 56, 20, 18, '#d8a888'); txt('NEON', x + 64, y + 22, 26, '#3af0ff'); txt('RAIN 2', x + 64, y + 46, 22, '#ff3af0'); txt('HE NEVER DRIES OFF', x + 64, y + 172, 9, '#c8c8d8'); });
  POST('mv1', 1, (x, y) => { rect(x, y, 128, 192, '#3a2010'); rect(x, y + 110, 128, 82, '#14202a'); for (let k = 0; k < 4; k++) rect(x + 10 + k * 30, y + 70 + k * 6, 20, 44 - k * 6, '#5a3a20'); txt('THE LAST', x + 64, y + 24, 20, '#f0d08a'); txt('DOCK', x + 64, y + 48, 30, '#f0d08a'); txt('EVERYTHING HAS A PRICE', x + 64, y + 176, 8, '#e8c8a0'); });
  POST('mv2', 2, (x, y) => { rect(x, y, 128, 192, '#f0e8d8'); g.fillStyle = '#a8a098'; g.beginPath(); g.arc(x + 64, y + 96, 34, 0, 7); g.fill(); rect(x + 48, y + 120, 32, 50, '#7a3a8a'); rect(x + 84, y + 110, 26, 6, '#2a2a2a'); txt('GRANDMA\'S', x + 64, y + 24, 18, '#c81c1c'); txt('REVENGE', x + 64, y + 46, 22, '#c81c1c'); txt('SHE KNITS. SHE HUNTS.', x + 64, y + 180, 9, '#3a3a3a'); });
  POST('mv3', 3, (x, y) => { rect(x, y, 128, 192, '#06142a'); for (let k = 0; k < 60; k++) rect(x + r(0, 128), y + r(0, 192), 1.5, 1.5, '#ffffff'); g.fillStyle = '#4a7ab8'; g.beginPath(); g.ellipse(x + 64, y + 100, 46, 20, -0.3, 0, 7); g.fill(); txt('SPACE', x + 64, y + 26, 24, '#ffd23d'); txt('WHALES', x + 64, y + 50, 24, '#ffd23d'); txt('IN 3D', x + 64, y + 172, 14, '#f0f0f0'); });
  POST('gp0', 4, (x, y) => { rect(x, y, 128, 192, '#101012'); rect(x + 8, y + 8, 112, 176, '#d82a1a'); txt('NO', x + 64, y + 60, 40, '#ffffff', 'bold', 'center', 'Impact,"Arial Black",sans-serif'); txt('EXCUSES', x + 64, y + 104, 30, '#ffffff', 'bold', 'center', 'Impact,"Arial Black",sans-serif'); txt('IRON TEMPLE', x + 64, y + 164, 12, '#101012'); });
  POST('gp1', 5, (x, y) => { rect(x, y, 128, 192, '#1a1a1e'); rect(x + 30, y + 40, 68, 14, '#d8d8d8'); for (const s of [-1, 1]) { rect(x + 64 + s * 44 - 8, y + 30, 16, 34, '#3a3a40'); } txt('PAIN IS', x + 64, y + 100, 22, '#ffd23d'); txt('TEMPORARY', x + 64, y + 126, 20, '#ffd23d'); txt('QUITTING IS FOREVER', x + 64, y + 160, 10, '#c8c8c8'); });
  POST('tp0', 6, (x, y) => { const gr = g.createLinearGradient(x, y, x, y + 192); gr.addColorStop(0, '#3ab8e8'); gr.addColorStop(0.6, '#f0e0a0'); gr.addColorStop(1, '#e8c878'); g.fillStyle = gr; g.fillRect(x, y, 128, 192); rect(x + 80, y + 70, 4, 70, '#6a4a2a'); g.fillStyle = '#2a8a3a'; g.beginPath(); g.ellipse(x + 82, y + 70, 26, 8, 0.2, 0, 7); g.fill(); txt('CALLOWAY', x + 64, y + 24, 20, '#ffffff'); txt('ISLAND', x + 64, y + 46, 20, '#ffffff'); txt('SUN · SAND · NO QUESTIONS', x + 64, y + 176, 8, '#5a3a1a'); });
  POST('bp0', 7, (x, y) => { rect(x, y, 128, 192, '#f0d020'); rect(x + 6, y + 6, 116, 180, '#101010'); txt('WE GET', x + 64, y + 46, 26, '#f0d020'); txt('YOU OUT', x + 64, y + 76, 26, '#f0d020'); txt('24/7', x + 64, y + 116, 34, '#ffffff'); txt('NO JUDGEMENT', x + 64, y + 160, 12, '#f0d020'); });

  // ---- signs 256x56 (rows y 336 + 392 + 448)
  const SIGNS = [['teller', 'TELLER', '#f0e0a0', '#14202a'], ['vault', 'VAULT · AUTHORISED STAFF', '#f8f8f8', '#8a1c1c'], ['vip', 'V I P', '#ffd23d', '#1a0a1a'], ['men', 'GENTS', '#f8f8f8', '#1a3a6a'],
    ['women', 'LADIES', '#f8f8f8', '#7a1a4a'], ['screen', 'SCREEN 1', '#ffd23d', '#1a0a0a'], ['lift', 'ELEVATORS', '#f8f8f8', '#2a2a30'], ['payday', 'PAYDAY ADVANCES', '#101010', '#f0d020'],
    ['cashall', 'WE CASH ALL CHECKS', '#f8f8f8', '#1a7a3a'], ['kitchen', 'KITCHEN', '#f8f8f8', '#3a3a3a'], ['stairs', 'STAIRS · VAULT LEVEL', '#f8f8f8', '#3a3a40'], ['lockers', 'LOCKER ROOM', '#f8f8f8', '#2a4a6a'],
    ['prizes', 'PRIZE COUNTER', '#ffd23d', '#3a0a5a'], ['tickets', 'TICKETS', '#f8f8f8', '#8a1a1a'], ['security', 'SECURITY · SIGN IN', '#f8f8f8', '#14284a'], ['reception', 'RECEPTION', '#2a2a2a', '#e8e4dc'],
    ['mail', 'MAIL', '#2a2a2a', '#d8d0b8'], ['fire', 'FIRE EXIT · KEEP CLEAR', '#f8f8f8', '#1a8a3a'], ['dj', 'LOW FREQUENCY', '#3af0ff', '#0a0a14'], ['staffonly', 'STAFF ONLY', '#f8f8f8', '#b81c1c'],
    ['concess', 'CONCESSIONS', '#ffd23d', '#2a0a0a'], ['station', 'PVFD · ENGINE 12', '#f8f8f8', '#8a1414'], ['peace', 'PEACE BE WITH YOU', '#3a2a1a', '#e8dcc0'], ['parking', 'P  ·  LEVEL 1', '#f8f8f8', '#1a4a9a']];
  SIGNS.forEach(([id, s, fg, bg], i) => { const x = (i % 4) * 256, y = 336 + Math.floor(i / 4) * 56; regi('vs_' + id, x, y, 256, 56); rect(x, y, 256, 56, bg); g.strokeStyle = fg; g.lineWidth = 2; g.strokeRect(x + 4, y + 4, 248, 48); txt(s, x + 128, y + 29, s.length > 16 ? 22 : 30, fg); });

  // ---- 256x128 panels (rows y 672, 800)
  const PAN = (name, i, fn) => { const x = (i % 4) * 256, y = 672 + Math.floor(i / 4) * 128; regi(name, x, y, 256, 128); clip(x, y, 256, 128, () => fn(x, y)); };
  PAN('boxes', 0, (x, y) => { rect(x, y, 256, 128, '#8a7a5a'); for (let j = 0; j < 6; j++) for (let i = 0; i < 8; i++) { const bx = x + 2 + i * 32, by = y + 2 + j * 21; rect(bx, by, 30, 19, '#b8a478'); rect(bx + 1, by + 1, 28, 2, '#d8c8a0'); rect(bx + 12, by + 7, 6, 6, '#4a3a2a'); rect(bx + 2, by + 14, 8, 3, '#e8dcb8'); } });
  PAN('mailboxes', 1, (x, y) => { rect(x, y, 256, 128, '#5a5448'); for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) { const bx = x + 4 + i * 42, by = y + 4 + j * 24; rect(bx, by, 40, 22, '#b8b0a0'); rect(bx + 2, by + 2, 36, 4, '#8a8478'); rect(bx + 30, by + 10, 5, 5, '#3a3a3a'); txt(String(100 + j * 6 + i + 1), bx + 14, by + 14, 9, '#2a2a2a'); if (R() < 0.3) rect(bx + 4, by + 6, 18, 3, '#f0f0e8'); } });
  PAN('keys', 2, (x, y) => { rect(x, y, 256, 128, '#3a2414'); for (let j = 0; j < 4; j++) for (let i = 0; i < 10; i++) { const bx = x + 3 + i * 25, by = y + 3 + j * 31; rect(bx, by, 23, 29, '#1a1008'); if (R() < 0.7) { rect(bx + 10, by + 8, 3, 14, '#d8b040'); rect(bx + 8, by + 20, 7, 5, '#c8a030'); } if (R() < 0.3) rect(bx + 4, by + 4, 15, 8, '#f0f0e8'); } });
  PAN('prizes', 3, (x, y) => { rect(x, y, 256, 128, '#2a0a3a'); for (let s = 0; s < 3; s++) { const yy = y + 40 + s * 42; rect(x, yy, 256, 4, '#c8a0ff'); for (let px = x + 6; px < x + 250; px += r(18, 30)) { const col = pk(BR), w = r(12, 22), h = r(14, 30); g.fillStyle = col; g.beginPath(); g.ellipse(px + w / 2, yy - h / 2, w / 2, h / 2, 0, 0, 7); g.fill(); rect(px + w / 2 - 3, yy - h * 0.7, 2, 2, '#101010'); rect(px + w / 2 + 2, yy - h * 0.7, 2, 2, '#101010'); } } txt('500', x + 30, y + 12, 12, '#ffd23d'); txt('1000', x + 128, y + 12, 12, '#ffd23d'); txt('2500', x + 220, y + 12, 12, '#ffd23d'); });
  PAN('polish', 4, (x, y) => { rect(x, y, 256, 128, '#f4e8ec'); for (let s = 0; s < 4; s++) { const yy = y + 28 + s * 30; rect(x, yy, 256, 3, '#d8c0c8'); for (let px = x + 4; px < x + 252; px += 9) { const col = `hsl(${Math.floor(r(0, 360))},${Math.floor(r(50, 90))}%,${Math.floor(r(30, 65))}%)`; rect(px, yy - 16, 7, 14, col); rect(px + 2, yy - 22, 3, 6, '#2a2a2a'); } } });
  PAN('led', 5, (x, y) => { rect(x, y, 256, 128, '#050510'); for (let j = 0; j < 16; j++) for (let i = 0; i < 32; i++) { const v = 0.5 + 0.5 * Math.sin(i * 0.5 + j * 0.3) * Math.cos(j * 0.4 - i * 0.2); if (v > 0.35) rect(x + i * 8 + 1, y + j * 8 + 1, 6, 6, v > 0.8 ? '#ff3af0' : v > 0.6 ? '#7a3aff' : '#2a3aff'); } });
  PAN('decks', 6, (x, y) => { rect(x, y, 256, 128, '#101014'); for (const cx of [60, 196]) { g.fillStyle = '#1c1c22'; g.beginPath(); g.arc(x + cx, y + 64, 50, 0, 7); g.fill(); g.strokeStyle = '#3a3a44'; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(x + cx, y + 64, 12 + k * 7, 0, 7); g.stroke(); } rect(x + cx - 3, y + 61, 6, 6, '#ff3a6a'); } rect(x + 116, y + 20, 24, 88, '#2a2a30'); for (let k = 0; k < 6; k++) rect(x + 120 + (k % 2) * 10, y + 26 + Math.floor(k / 2) * 26, 6, 14, '#3af0ff'); });
  PAN('elev', 7, (x, y) => { rect(x, y, 256, 128, '#8a8e94'); for (let k = 0; k < 256; k += 3) rect(x + k, y, 1, 128, 'rgba(255,255,255,0.08)'); rect(x + 127, y, 2, 128, '#3a3e44'); rect(x, y, 256, 6, '#5a5e64'); });
  PAN('stained', 8, (x, y) => { rect(x, y, 256, 128, '#101010'); const cols = ['#c81c2a', '#1a3ac8', '#e8b020', '#1a8a4a', '#8a2ac8', '#e86a1a']; for (let j = 0; j < 8; j++) for (let i = 0; i < 16; i++) { g.fillStyle = cols[(i * 3 + j * 5 + (i * j) % 4) % cols.length]; g.beginPath(); g.moveTo(x + i * 16 + 1, y + j * 16 + 1); g.lineTo(x + i * 16 + 15, y + j * 16 + 1 + (i % 3)); g.lineTo(x + i * 16 + 15 - (j % 2), y + j * 16 + 15); g.lineTo(x + i * 16 + 1, y + j * 16 + 14); g.fill(); } g.strokeStyle = '#f0e0a0'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 128, y + 10); g.lineTo(x + 128, y + 118); g.moveTo(x + 96, y + 44); g.lineTo(x + 160, y + 44); g.stroke(); });
  PAN('listing', 9, (x, y) => { rect(x, y, 256, 128, '#e8e4dc'); for (let k = 0; k < 6; k++) { const bx = x + 6 + (k % 3) * 84, by = y + 6 + Math.floor(k / 3) * 60; rect(bx, by, 78, 54, '#ffffff'); rect(bx + 4, by + 4, 70, 30, pk(['#8ab8d8', '#c8a878', '#9ac88a'])); rect(bx + 20, by + 14, 36, 20, '#f0ece4'); g.fillStyle = '#7a3a2a'; g.beginPath(); g.moveTo(bx + 16, by + 15); g.lineTo(bx + 38, by + 5); g.lineTo(bx + 60, by + 15); g.fill(); txt('$' + Math.floor(r(2, 19)) + '50,000', bx + 39, by + 44, 10, '#1a3a5a'); } });
  PAN('screen', 10, (x, y) => { rect(x, y, 256, 128, '#0a1a3a'); txt('Q3 TARGETS', x + 70, y + 18, 14, '#f0f0f0'); for (let k = 0; k < 6; k++) rect(x + 20 + k * 36, y + 110 - (20 + k * 12 + r(0, 14)), 24, 20 + k * 12, '#3a9ae8'); rect(x + 14, y + 110, 228, 2, '#f0f0f0'); });
  PAN('hymns', 11, (x, y) => { rect(x, y, 256, 128, '#3a2414'); rect(x + 8, y + 8, 240, 112, '#2a1a0e'); for (let k = 0; k < 4; k++) txt(String(100 + Math.floor(r(0, 600))), x + 128, y + 24 + k * 26, 20, '#f0e8d0'); });

  // ---- door-number digits 0-9 (32x40 each) at y 1056
  for (let d = 0; d < 10; d++) { const x = d * 32, y = 1056; regi('d' + d, x, y, 32, 40); rect(x, y, 32, 40, '#c8a050'); txt(String(d), x + 16, y + 21, 32, '#1a1408'); }
  regi('plate', 320, 1056, 32, 40); rect(320, 1056, 32, 40, '#c8a050');
  // ---- small tiles 64x56 at y 1104: towels, ice, food, flame, plush, cash cart
  const TL = (name, i, fn) => { const x = i * 64, y = 1104; regi(name, x, y, 64, 56); clip(x, y, 64, 56, () => fn(x, y)); };
  TL('flame', 0, (x, y) => { rect(x, y, 64, 56, '#100804'); for (let k = 0; k < 8; k++) { g.fillStyle = pk(['#ff8a1a', '#ffd23d', '#3a6aff']); g.beginPath(); g.ellipse(x + 8 + k * 7, y + 40, 3, 10, 0, 0, 7); g.fill(); } });
  TL('food', 1, (x, y) => { rect(x, y, 64, 56, '#f8f4ec'); g.fillStyle = '#c86a2a'; g.beginPath(); g.ellipse(x + 30, y + 28, 18, 12, 0, 0, 7); g.fill(); rect(x + 20, y + 20, 10, 6, '#4a8a2a'); rect(x + 36, y + 30, 8, 5, '#d8b040'); });
  TL('cashcart', 2, (x, y) => { rect(x, y, 64, 56, '#3a5a2a'); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { rect(x + 2 + i * 15, y + 2 + j * 13, 14, 12, '#8ab878'); rect(x + 2 + i * 15, y + 6 + j * 13, 14, 3, '#e8e0c0'); } });
  TL('gold', 3, (x, y) => { rect(x, y, 64, 56, '#2a2010'); for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) { rect(x + 3 + i * 20 + (j % 2) * 6, y + 4 + j * 13, 17, 10, '#e8c030'); rect(x + 4 + i * 20 + (j % 2) * 6, y + 5 + j * 13, 15, 3, '#fff0a0'); } });
  TL('towels', 4, (x, y) => { rect(x, y, 64, 56, '#d8d4cc'); for (let k = 0; k < 6; k++) rect(x + 2, y + 2 + k * 9, 60, 8, k % 2 ? '#f4f4f0' : '#e8e8e4'); });
  TL('vinyl', 5, (x, y) => { rect(x, y, 64, 56, '#1a1a1a'); for (let k = 0; k < 8; k++) rect(x + k * 8, y, 7, 56, pk(['#d82a2a', '#2a6ab8', '#f0c828', '#f0f0f0', '#3a3a3a', '#7a3a9a'])); });
  TL('blood', 6, (x, y) => { rect(x, y, 64, 56, '#f0f0f0'); rect(x + 28, y + 4, 8, 48, '#c81c1c'); rect(x + 8, y + 24, 48, 8, '#c81c1c'); });
  TL('checker', 7, (x, y) => { for (let j = 0; j < 7; j++) for (let i = 0; i < 8; i++) rect(x + i * 8, y + j * 8, 8, 8, (i + j) % 2 ? '#101010' : '#f0f0f0'); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true;
  atlas = t; return t;
}
