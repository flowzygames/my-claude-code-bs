// Minimap. The map model is painted once into tiles (two levels of detail, painted lazily, at most one per frame and
// kept in a small cache), so a frame only copies a few images: cheap at any zoom. On top: the GPS route with a dark
// casing, police search area, outlined blips with edge arrows for what is off the radar, the player arrow and view
// cone. Rotating (default) or north-up, an optional 3D tilt, zoom that opens up with speed, a darker night palette.
// Inside a building it shows the building on the city map and its exits.
import { G } from '../g.js';
import { clamp, damp, dist2 } from '../util.js';
import * as M from '../world/map.js';
import { paintMap, mapData } from './mapmodel.js';
import { collectBlips, drawBadge } from './mapicons.js';
import { drawRoute } from './hud.js';

const LV = [{ ppm: 2, tile: 256, cap: 10 }, { ppm: 0.5, tile: 1024, cap: 6 }];
const PAD = 2; // px of overlap so tiles meet without seams
const S = 240; // the radar's drawing space (CSS px before the HUD scale)

export class Radar {
  constructor(hud) {
    this.hud = hud; this.cv = hud.e.cv; this.ctx = hud.ctx;
    this.tiles = new Map(); this.lru = [[], []]; this.blips = []; this.zoom = 1.05; this.k = 1; this.painted = 0; this.t = 0;
    const n = hud.e.radar.querySelector('.radar-n'); if (n) n.style.display = 'none';
    this._fit(); window.addEventListener('resize', () => this._fit());
  }
  // backing store at the size the radar is actually shown (HUD scale x device pixels)
  _fit() {
    const r = this.cv.getBoundingClientRect(), css = r.width || S * (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hs')) || 1);
    const k = clamp(css / S * Math.min(2, window.devicePixelRatio || 1), 0.5, 2.6);
    this.k = k; const px = Math.round(S * k); if (this.cv.width !== px) { this.cv.width = px; this.cv.height = px; }
  }
  _tile(l, i, j, paint) {
    const key = l * 1e6 + (i + 500) * 1000 + (j + 500), L = LV[l]; let c = this.tiles.get(key);
    if (c) { const q = this.lru[l], a = q.indexOf(key); if (a > 0) { q.splice(a, 1); q.unshift(key); } return c; }
    if (!paint) return null;
    const size = Math.round(L.tile * L.ppm) + PAD * 2;
    c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d'), m = PAD / L.ppm, x0 = i * L.tile - m, z0 = j * L.tile - m;
    x.setTransform(L.ppm, 0, 0, L.ppm, -x0 * L.ppm, -z0 * L.ppm);
    paintMap(x, x0, z0, x0 + L.tile + 2 * m, z0 + L.tile + 2 * m, L.ppm);
    this.tiles.set(key, c); this.lru[l].unshift(key); this.painted++;
    while (this.lru[l].length > L.cap) { const old = this.lru[l].pop(), oc = this.tiles.get(old); this.tiles.delete(old); if (oc) { oc.width = oc.height = 0; } }
    return c;
  }
  // paint the tiles under [x0..x1]x[z0..z1] at level l; returns false if something was missing
  _drawTiles(ctx, l, x0, z0, x1, z1, budget) {
    const L = LV[l], i0 = Math.floor(x0 / L.tile), i1 = Math.floor(x1 / L.tile), j0 = Math.floor(z0 / L.tile), j1 = Math.floor(z1 / L.tile), m = PAD / L.ppm;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      let c = this._tile(l, i, j, false); if (!c && budget.n > 0) { budget.n--; c = this._tile(l, i, j, true); }
      if (c) { ctx.drawImage(c, i * L.tile - m, j * L.tile - m, L.tile + 2 * m, L.tile + 2 * m); continue; }
      // not painted yet: borrow the coarse level
      if (l === 0) { const C = LV[1], ii = Math.floor(i * L.tile / C.tile), jj = Math.floor(j * L.tile / C.tile), cc = this._tile(1, ii, jj, false); if (cc) { const sx = (i * L.tile - ii * C.tile) * C.ppm + PAD, sy = (j * L.tile - jj * C.tile) * C.ppm + PAD, sw = L.tile * C.ppm; ctx.drawImage(cc, sx, sy, sw, sw, i * L.tile, j * L.tile, L.tile, L.tile); } }
    }
  }

  draw(dt) {
    const ctx = this.ctx, P = G.player, c = S / 2, k = this.k, H = this.hud, set = G.settings;
    this.t += dt || 0.033;
    if (!this._fitT || (this._fitT -= dt || 0.033) <= 0) { this._fitT = 2; this._fit(); }
    const I = P.interior, inside = !!(I && I.exitX !== undefined);
    const IR = inside ? rectOf(I) : null, px = inside && !I.inworld ? (IR ? (IR.x0 + IR.x1) / 2 : I.exitX) : P.x, pz = inside && !I.inworld ? (IR ? (IR.z0 + IR.z1) / 2 : I.exitZ) : P.z;
    const north = !!set.radarNorth || inside, tilt = !!set.radarTilt && !inside;
    if (tilt !== this._tilt) { this._tilt = tilt; this.cv.classList.toggle('tilt', tilt); }
    const yaw = G.cam ? G.cam.yaw : 0, sp = P.inVehicle && P.vehicle ? P.vehicle.speed : 0;
    this.zoom = damp(this.zoom, inside ? 2.1 : P.inVehicle ? clamp(0.86 - sp * 0.0085, 0.4, 0.86) : 1.05, 3.5, dt || 0.033);
    const z = this.zoom, rot = north ? 0 : yaw - Math.PI, oy = north ? 0 : tilt ? 44 : 30;
    const night = G.sky ? clamp(Math.max(G.sky.night || 0, (G.sky.lampsOn || 0) * 0.5), 0, 1) : 0;
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.clearRect(0, 0, S, S);
    ctx.save(); ctx.beginPath(); roundRect(ctx, 3, 3, S - 6, S - 6, 24); ctx.clip();
    ctx.fillStyle = '#23272e'; ctx.fillRect(0, 0, S, S);
    ctx.save(); ctx.translate(c, c + oy); ctx.rotate(rot); ctx.scale(z, z); ctx.translate(-px, -pz);
    // tiles: fine level when the radar is close in, coarse when it opens up
    const R = (S * 0.75 + oy) / z, budget = { n: 1 };
    let lvl = z * k > 0.85 ? 0 : 1;
    // the coarse tile first: one paint covers the whole radar while the fine ones follow, a tile a frame
    if (lvl === 0 && !this._tile(1, Math.floor(px / LV[1].tile), Math.floor(pz / LV[1].tile), false)) { budget.n = 0; this._tile(1, Math.floor(px / LV[1].tile), Math.floor(pz / LV[1].tile), true); lvl = 1; }
    try { mapData(); this._drawTiles(ctx, lvl, px - R, pz - R, px + R, pz + R, budget); } catch (e) { if (!this._warned) { this._warned = true; console.warn('radar tiles', e); } }
    ctx.restore();
    // night: the same map, dimmed blue (the route and markers stay bright on top)
    if (night > 0.05) { ctx.globalCompositeOperation = 'multiply'; const a = night * 0.55; ctx.fillStyle = `rgb(${Math.round(255 - 150 * a)},${Math.round(255 - 125 * a)},${Math.round(255 - 60 * a)})`; ctx.fillRect(0, 0, S, S); ctx.globalCompositeOperation = 'source-over'; }
    ctx.save(); ctx.translate(c, c + oy); ctx.rotate(rot); ctx.scale(z, z); ctx.translate(-px, -pz);
    // the building you are in, and the route
    if (inside) { const Rr = rectOf(I); if (Rr) { const a = 0.55 + Math.sin(this.t * 5) * 0.35; ctx.fillStyle = `rgba(255,210,61,${(a * 0.45).toFixed(2)})`; ctx.fillRect(Rr.x0, Rr.z0, Rr.x1 - Rr.x0, Rr.z1 - Rr.z0); ctx.strokeStyle = '#ffd23d'; ctx.lineWidth = 2.2 / z; ctx.strokeRect(Rr.x0, Rr.z0, Rr.x1 - Rr.x0, Rr.z1 - Rr.z0); } }
    if (H.route && !inside) drawRoute(ctx, H.route, H.routeCol || '#ffd23d', 1.12 / z, this.t);
    const pol = G.police;
    if (pol && pol.level > 0 && !pol.seen && !inside && pol.lastSeen) { ctx.strokeStyle = 'rgba(90,155,255,0.6)'; ctx.fillStyle = 'rgba(90,155,255,0.12)'; ctx.lineWidth = 2 / z; ctx.beginPath(); ctx.arc(pol.lastSeen.x, pol.lastSeen.z, Math.max(20, pol.searchR || 60), 0, 7); ctx.fill(); ctx.stroke(); }
    // while they search: each officer's sight cone (one per car), so you can see where not to be
    if (pol && pol.level > 0 && !pol.seen && !inside && pol.coneOf) {
      const cn = this._cone || (this._cone = {}); ctx.fillStyle = 'rgba(150,195,255,0.34)'; ctx.strokeStyle = 'rgba(190,220,255,0.9)'; ctx.lineWidth = 1.5 / z;
      for (const p of G.peds.list) {
        if (p.role !== 'cop' || p.dead || (p.vehicle && p.vehicle.driver !== p) || Math.abs(p.x - px) > 260 || Math.abs(p.z - pz) > 260) continue;
        pol.coneOf(p, cn); const a0 = Math.atan2(Math.cos(cn.yaw), Math.sin(cn.yaw));
        ctx.beginPath(); ctx.moveTo(cn.x, cn.z); ctx.arc(cn.x, cn.z, cn.range, a0 - cn.half, a0 + cn.half); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
    // ---- blips in screen space
    const ang = rot, ca = Math.cos(ang), sa = Math.sin(ang);
    const toS = (x, zz, o) => { const dx = (x - px) * z, dz = (zz - pz) * z; o.x = c + dx * ca - dz * sa; o.y = c + oy + dx * sa + dz * ca; return o; };
    const lim = S / 2 - 15, edge = (o) => { const dx = o.x - c, dy = o.y - c, kx = dx !== 0 ? lim / Math.abs(dx) : 99, ky = dy !== 0 ? lim / Math.abs(dy) : 99, kk = Math.min(kx, ky); o.out = kk < 1; if (o.out) { o.x = c + dx * kk; o.y = c + dy * kk; o.a = Math.atan2(dy, dx); } return o; };
    const F = set.mapFilters || {}, drawn = [], q = {};
    const B = collectBlips({ out: this.blips });
    B.sort((a, b) => b.prio - a.prio);
    for (const o of B) {
      if (!o.route && o.type !== 'way' && F[o.cat] === false) continue;
      if (o.x > 3000 && !inside) continue;
      if (inside && o.x > 3000) continue;
      const d = dist2(o.x, o.z, px, pz); if (d * z > S * 1.1 && !o.far && !o.route) continue;
      toS(o.x, o.z, q); edge(q);
      const big = o.route || o.type === 'way', must = big || o.far;
      if (q.out && !must) continue;
      const size = (q.out ? 6.6 : big ? 8.6 : o.far ? 8 : 7.3);
      // keep the radar readable: a minor icon on top of another is dropped
      if (!must) { let hit = false; for (const r of drawn) if (Math.abs(r.x - q.x) < (r.s + size) * 0.7 && Math.abs(r.y - q.y) < (r.s + size) * 0.7) { hit = true; break; } if (hit) continue; }
      drawn.push({ x: q.x, y: q.y, s: size });
      if (q.out) { ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.a); ctx.fillStyle = '#0b0d11'; ctx.beginPath(); ctx.moveTo(size + 7.5, 0); ctx.lineTo(size - 1, -6.2); ctx.lineTo(size - 1, 6.2); ctx.closePath(); ctx.fill(); ctx.fillStyle = o.color; ctx.beginPath(); ctx.moveTo(size + 5.5, 0); ctx.lineTo(size + 0.6, -4); ctx.lineTo(size + 0.6, 4); ctx.closePath(); ctx.fill(); ctx.restore(); }
      drawBadge(ctx, o.color, q.out && o.type !== 'taxi' ? '' : o.glyph, q.x, q.y, q.out && o.type === 'taxi' ? 8.2 : size, { ring: big, square: o.type === 'mission' && o.far }, k); // (your taxi keeps its icon on the edge)
      if (q.out && o.route) { const dd = Math.max(H.routeLen || 0, Math.sqrt(d)); const t = dd >= 1000 ? (dd / 1000).toFixed(1) + 'km' : Math.round(dd / 10) * 10 + 'm'; ctx.font = '700 10px Rajdhani,system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const ty = q.y + (q.y > c ? -size - 8 : size + 8); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.strokeText(t, q.x, ty); ctx.fillStyle = '#fff'; ctx.fillText(t, q.x, ty); }
      // above / below you (rooftops, the bridge)
      const oyv = o.y; if (oyv != null && !q.out && Math.abs(oyv - P.y) > 4 && !inside) { ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1; const up = oyv > P.y ? -1 : 1, x0 = q.x + size + 2; ctx.beginPath(); ctx.moveTo(x0, q.y + up * 3); ctx.lineTo(x0 + 6, q.y + up * 3); ctx.lineTo(x0 + 3, q.y - up * 2.5); ctx.closePath(); ctx.stroke(); ctx.fill(); }
    }
    // indoors: the exits
    if (inside) {
      const ex = [{ x: I.exitX, z: I.exitZ, c: '#6fd08c' }];
      const sh = I.shop && G.shops && G.shops.cur ? G.shops.cur.shop : null; if (sh && G.shops.back) { try { const b = G.shops.back(sh); if (b) ex.push({ x: b.ex, z: b.ez, c: '#9ab0c8' }); } catch (e) { /* ignore */ } }
      for (const e of ex) { toS(e.x, e.z, q); drawBadge(ctx, e.c, '⇥', q.x, q.y, 7.4, { ring: true }, k); }
    } else {
      // police and hostiles
      for (const p of G.peds.list) {
        if (p.dead || p.hidden && !p.vehicle) continue;
        // a witness phoning the police: a pulsing red phone
        if (p.calling && p.state === 'call' && p.alarmByP !== false) { toS(p.x, p.z, q); edge(q); if (!q.out) { const r = 5.2 + Math.sin(G.time * 7) * 1.2; ctx.fillStyle = 'rgba(255,74,58,0.35)'; ctx.beginPath(); ctx.arc(q.x, q.y, r + 3, 0, 7); ctx.fill(); drawBadge(ctx, '#ff4a3a', '☎', q.x, q.y, 6.2, null, k); } continue; }
        if (p.role === 'cop' && pol && (pol.level > 0 || (p.unit && p.unit.kind === 'invest') || (P.items && P.items.has('scanner')))) { toS(p.x, p.z, q); edge(q); if (!q.out) { ctx.fillStyle = '#0b0d11'; ctx.beginPath(); ctx.arc(q.x, q.y, 4.6, 0, 7); ctx.fill(); ctx.fillStyle = Math.sin(G.time * 10) > 0 ? '#5a9bff' : '#ff4a4a'; ctx.beginPath(); ctx.arc(q.x, q.y, 3.3, 0, 7); ctx.fill(); } }
        else if (p.hostile && p.blip !== false) { toS(p.x, p.z, q); edge(q); if (!q.out) { ctx.fillStyle = '#0b0d11'; ctx.beginPath(); ctx.arc(q.x, q.y, 4.8, 0, 7); ctx.fill(); ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(q.x, q.y, 3.5, 0, 7); ctx.fill(); } }
      }
      if (pol && pol.heli && pol.heli.active) { toS(pol.heli.x, pol.heli.z, q); edge(q); drawBadge(ctx, '#5a9bff', q.out ? '' : '✈', q.x, q.y, 6.5, null, k); }
    }
    // player: view cone and arrow
    ctx.save(); ctx.translate(c, c + oy);
    if (!inside) { const ca2 = north ? -yaw + Math.PI : 0; ctx.save(); ctx.rotate(ca2); const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 50); g.addColorStop(0, 'rgba(255,255,255,0.2)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 50, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); ctx.closePath(); ctx.fill(); ctx.restore(); }
    if (inside) { const a = 0.6 + Math.sin(this.t * 5) * 0.4; ctx.fillStyle = `rgba(255,210,61,${(a * 0.35).toFixed(2)})`; ctx.beginPath(); ctx.arc(0, 0, 13, 0, 7); ctx.fill(); ctx.fillStyle = '#0b0d11'; ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, 7); ctx.fill(); ctx.fillStyle = '#ffd23d'; ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, 7); ctx.fill(); }
    else {
      const head = P.inVehicle && P.vehicle ? P.vehicle.yaw : P.yaw, pa = north ? Math.PI - head : wrap(head - yaw);
      ctx.rotate(north ? pa : -pa);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0b0d11'; ctx.lineWidth = 2.4; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(0, -10.5); ctx.lineTo(7.5, 8); ctx.lineTo(0, 4); ctx.lineTo(-7.5, 8); ctx.closePath(); ctx.stroke(); ctx.fill();
    }
    ctx.restore();
    // north on the rim, and a tag indoors
    { const nr = S / 2 - 13, nx = c + Math.sin(rot) * nr, ny = c - Math.cos(rot) * nr; ctx.fillStyle = '#0b0d11'; ctx.beginPath(); ctx.arc(nx, ny, 8.5, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = '700 12px Rajdhani,system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', nx, ny + 0.5); }
    if (inside) { const t = 'INSIDE · ' + (I.name || '').toUpperCase(); ctx.font = '700 12px Rajdhani,system-ui,sans-serif'; const w = Math.min(S - 40, ctx.measureText(t).width + 16); ctx.fillStyle = 'rgba(11,13,17,0.82)'; roundRect(ctx, c - w / 2, S - 34, w, 20, 10); ctx.fill(); ctx.fillStyle = '#ffd23d'; ctx.textAlign = 'center'; ctx.fillText(t, c, S - 23.5, S - 48); }
    ctx.restore();
    void M;
  }
  // tiles are kept between frames; this drops them all (memory checks, quality changes)
  clear() { for (const c of this.tiles.values()) c.width = c.height = 0; this.tiles.clear(); this.lru = [[], []]; }
}
function rectOf(I) {
  if (I.poi && I.poi.rect) return I.poi.rect;
  if (I.shop && G.shops && G.shops.cur && G.shops.cur.shop) return G.shops.cur.shop.buildingRect || null;
  return null;
}
function wrap(a) { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; }
export function roundRect(ctx, x, y, w, h, r) { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
