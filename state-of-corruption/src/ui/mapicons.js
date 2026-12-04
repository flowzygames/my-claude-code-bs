// Map icons shared by the minimap and the pause map: blip categories, the icon badge painter (outlined, with a drop
// shadow, cached as small canvases) and one collector that turns every blip source into a flat list.
//
// Blip API (backward compatible, generic):
//   G.markers.add({ x, z, ..., blip: { type, glyph?, color?, far?, label?, sub?, cat?, size? } })   world points
//   G.markers.addBlip({ x, z | obj, type, glyph?, color?, name?, label?, sub?, cat?, route?, size?, interior? })
//   registerBlipType('heist', { g: '◆', c: '#ff8a3d', n: 'Heist', cat: 'events' })   new kinds from other systems
// type picks the defaults (glyph g, colour c, name n) from BLIP in hud.js; glyph / color / label override them.
// cat is one of missions · shops · services · activities · events (the pause map's filters); unknown types fall
// under events. label is the card title, sub the line under it. Blips with route:true are the live objective and
// are never filtered out.
import { G } from '../g.js';
import { BLIP } from './hud.js';
import { POI } from '../world/map.js';
import { KINDS } from '../game/shopdata.js';

// glyphs that start with '@' are drawn as vector silhouettes (a 24x24 path), not as a font character
export const ICON_PATHS = {
  gun: 'M2.2 6.6H21.6V10.9H13.6Q13.5 14 10.5 13.8L9.1 19.4H4.3L6.1 10.9H2.2ZM19.4 5.2H21V6.6H19.4ZM10.4 10.9Q10.6 12.6 12.1 12.4L12.2 10.9Z',
  taxi: 'M9.6 3.4H14.4V5.6H9.6ZM6.3 6.6H17.7L20.4 11.2Q22.6 11.6 22.6 13.4V17.2H20.2A2.4 2.4 0 0 0 15.4 17.2H8.6A2.4 2.4 0 0 0 3.8 17.2H1.4V13.4Q1.4 11.6 3.6 11.2ZM7.4 8.2 5.8 11.1H11.2V8.2ZM12.8 8.2V11.1H18.2L16.6 8.2ZM6.2 15.6A1.7 1.7 0 1 1 6.19 15.6ZM17.8 15.6A1.7 1.7 0 1 1 17.79 15.6Z',
};
const _paths = {};
const path2d = (k) => _paths[k] || (_paths[k] = typeof Path2D !== 'undefined' ? new Path2D(ICON_PATHS[k]) : null);
// a glyph for HTML (cards, legend, filter buttons): text, or an inline SVG for the vector ones
export function glyphHTML(g) { if (typeof g === 'string' && g[0] === '@' && ICON_PATHS[g.slice(1)]) return `<svg viewBox="0 0 24 24" style="width:1.05em;height:1.05em;vertical-align:-0.16em;display:inline-block"><path fill="currentColor" d="${ICON_PATHS[g.slice(1)]}"/></svg>`; return g || ''; }
export const CATS = [
  { id: 'missions', n: 'Missions', c: '#ffd23d', g: '!' },
  { id: 'guns', n: 'Gun stores', c: '#ffb03d', g: '@gun' },
  { id: 'shops', n: 'Shops', c: '#8fd0ff', g: '$' },
  { id: 'services', n: 'Services', c: '#6fd08c', g: '+' },
  { id: 'activities', n: 'Activities', c: '#7ad0ff', g: '◆' },
  { id: 'events', n: 'Events', c: '#ff8a3d', g: '⚡' },
];
const CAT_OF = {
  mission: 'missions', dest: 'missions', target: 'missions', way: 'missions', enemy: 'missions', ally: 'missions',
  gun: 'guns', taxi: 'services', clothes: 'shops', store: 'shops', food: 'shops', car: 'shops', spray: 'shops', club: 'shops', mod: 'shops',
  safe: 'services', hospital: 'services', police: 'services', garage: 'services', air: 'services', biz: 'services', pv: 'services',
  side: 'activities', race: 'activities', phone: 'activities', pickup: 'activities',
  cop: 'events', event: 'events', heist: 'events',
};
// how much an icon matters when icons crowd together (higher wins the cluster)
const PRIO = { taxi: 80, way: 100, dest: 95, target: 95, mission: 90, enemy: 60, ally: 55, event: 70, heist: 75, side: 50, race: 50, phone: 40, safe: 45, hospital: 30, police: 30, gun: 28, car: 26, spray: 26, garage: 24, clothes: 22, club: 22, food: 20, biz: 20, store: 15, air: 35, cop: 65, pickup: 10 };

// what a place is, for the card's second line
const KIND = { taxi: 'Your taxi', gun: 'Gun store · open 24 hours', clothes: 'Clothing store', store: 'Convenience store', food: 'Diner', hospital: 'Hospital', police: 'Police station', safe: 'Safehouse', car: 'Car dealership', spray: 'Repairs and respray', club: 'Nightclub', biz: 'Business', garage: 'Garage', air: 'Airport', side: 'Side job', race: 'Street race', phone: 'Payphone contract', event: 'Event', heist: 'Heist' };
export function registerBlipType(type, def) { BLIP[type] = { g: def.g ?? def.glyph ?? '', c: def.c ?? def.color ?? '#ffffff', n: def.n ?? def.name ?? type }; if (def.cat) CAT_OF[type] = def.cat; if (def.prio != null) PRIO[type] = def.prio; if (def.kind) KIND[type] = def.kind; }
// (registered on first use: hud.js and this module import each other)
let _types = false;
export function ensureTypes() { if (_types) return; _types = true; registerBlipType('gun', { g: '@gun', c: '#ffb03d', n: 'Iron Sights gun store', cat: 'guns' }); registerBlipType('taxi', { g: '@taxi', c: '#ffd23d', n: 'Taxi', cat: 'services', prio: 80, kind: 'Your taxi' }); }
export const kindOf = (type) => { ensureTypes(); return KIND[type] || (BLIP[type] ? BLIP[type].n : type); };
export const catOf = (type, b) => (b && b.cat) || CAT_OF[type] || 'events';
export const prioOf = (type) => PRIO[type] ?? 20;

const titleCase = (s) => String(s || '').toLowerCase().replace(/(^|[\s'\-/.])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/Pvpd/g, 'PVPD').replace(/'S\b/g, "'s").replace(/Pvx/g, 'PVX');
const strip = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
let _poiList = null;
function nearPOI(x, z, r = 28) {
  if (!_poiList) _poiList = Object.values(POI).filter((p) => p && p.door && p.name);
  let best = null, bd = r * r;
  for (const p of _poiList) { const dx = p.door.x - x, dz = p.door.z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = p; } }
  return best;
}

// ---------------------------------------------------------------- collection
// out: [{x, z, y, type, glyph, color, cat, prio, label, sub, route, far, key, src}]
const _pool = [];
let _n = 0;
function item() { let o = _pool[_n]; if (!o) { o = _pool[_n] = {}; } _n++; return o; }
export function collectBlips(opts = {}) {
  ensureTypes(); _n = 0; const out = opts.out || []; out.length = 0;
  const P = G.player, inside = P && P.interior && !P.interior.inworld, mk = G.markers; if (!mk) return out; // inside a city building you are on the city map
  const shopSeen = opts.shopSeen;
  for (const m of mk.list) {
    const b = m.blip; if (!b) continue;
    let ok = true; try { if (m.when && !m.when()) ok = false; } catch (e) { ok = false; }
    // shop and door blips hide themselves indoors; the pause map still wants to see the city
    if (!ok && !(opts.ignoreInterior && inside && m.x < 3000 && (m.shop || m.poi))) continue;
    if (m.x > 3000 || m.z < -9000) continue;
    const type = b.type || 'dest', B = BLIP[type] || BLIP.dest, o = item();
    o.x = m.x; o.z = m.z; o.y = null; o.type = type; o.glyph = b.glyph ?? B.g; o.color = b.color || B.c; o.cat = catOf(type, b); o.prio = prioOf(type) + (b.far ? 20 : 0);
    o.far = !!b.far; o.route = false; o.src = m; o.key = m;
    o.label = null; o.sub = null; o.shop = m.shop || null;
    if (m.shop && shopSeen) shopSeen.add(m.shop);
    out.push(o);
  }
  for (const b of mk.blips) {
    const ob = b.obj; if (ob && (ob.removed || ob.dead && b.type !== 'dest')) continue;
    if (inside && !b.interior && !opts.ignoreInterior) continue;
    const x = ob ? ob.x : b.x, z = ob ? ob.z : b.z; if (x == null || (x > 3000 && !b.interior)) continue;
    const type = b.type || 'dest', B = BLIP[type] || BLIP.dest, o = item();
    o.x = x; o.z = z; o.y = ob ? ob.y : (b.y ?? null); o.type = type; o.glyph = b.glyph ?? B.g; o.color = b.color || B.c; o.cat = catOf(type, b); o.prio = prioOf(type) + (b.route ? 30 : 0);
    o.far = true; o.route = !!b.route; o.src = b; o.key = b; o.label = null; o.sub = null; o.shop = null; o.size = b.size;
    out.push(o);
  }
  return out;
}
// card text for a blip: {title, sub, note}
export function blipCard(o) {
  ensureTypes();
  const src = o.src || {}, b = src.blip || src, B = BLIP[o.type] || BLIP.dest;
  let title = b.label || null, sub = b.sub || null, note = null;
  if (o.shop) {
    const e = o.shop, S = G.shops; title = title || e.name;
    let open = true; try { open = S ? S.isOpen(e) : true; } catch (err) { /* ignore */ }
    const K = KINDS[e.kind] || null;
    sub = sub || ((K && K.label) || titleCase(e.kind)) + (open ? '' : ' · Closed');
    try { if (S && S.hoursText) note = S.hoursText(e); } catch (err) { /* ignore */ }
    return { title, sub, note };
  }
  const pr = typeof src.prompt === 'function' ? (() => { try { return strip(src.prompt()); } catch (e) { return ''; } })() : strip(src.prompt);
  const q = /[“"]([^”"]+)[”"]/.exec(pr || '');
  const place = src.poi ? titleCase(src.poi.name) : (o.type === 'mission' || o.type === 'side' || o.type === 'phone') ? (() => { const p = nearPOI(o.x, o.z); return p ? titleCase(p.name) : null; })() : null;
  if (o.type === 'mission') {
    title = title || place || src.name || B.n;
    sub = sub || (q ? 'Mission: ' + q[1] : 'Mission');
    if (src.name && place) note = 'Talk to ' + src.name;
  } else if (src.blip) {
    const kind = KIND[o.type] || B.n, parts = pr ? pr.split(/\s+[—–-]\s+/) : [];
    if (/^Buy\s/.test(pr)) { title = title || place || src.name || parts[0].replace(/^Buy\s+/, ''); sub = sub || kind + (parts[1] ? ' · for sale ' + parts[1] : ''); }
    else if (!pr || /^Enter\s/.test(pr)) { title = title || place || src.name || (pr || '').replace(/^Enter\s+/, '') || B.n; sub = sub || kind; }
    else if (parts.length > 1) { title = title || parts[0]; sub = sub || parts.slice(1).join(' · '); }
    else { title = title || src.name || place || B.n; sub = sub || pr; }
    if (sub === title) sub = kind;
  } else {
    title = title || b.name || B.n; sub = sub || (o.route ? 'Current objective' : B.n);
  }
  return { title: title || B.n, sub, note };
}

// ---------------------------------------------------------------- icon badges
// A round badge: dark outline, coloured face, glyph, soft drop shadow. Cached per look and pixel size.
const _cache = new Map();
export function badge(color, glyph, px, opts = {}) {
  const key = color + '|' + glyph + '|' + px + '|' + (opts.ring ? 1 : 0) + (opts.dim ? 1 : 0) + (opts.square ? 1 : 0);
  let c = _cache.get(key); if (c) return c;
  if (_cache.size > 400) _cache.clear();
  const pad = Math.ceil(px * 0.45), S = px * 2 + pad * 2;
  c = document.createElement('canvas'); c.width = c.height = S; c.r = px; c.pad = pad;
  const x = c.getContext('2d'), m = S / 2;
  x.shadowColor = 'rgba(0,0,0,0.55)'; x.shadowBlur = px * 0.45; x.shadowOffsetY = px * 0.16;
  x.fillStyle = '#0b0d11'; x.beginPath(); shape(x, m, m, px, opts.square); x.fill();
  x.shadowColor = 'transparent';
  const g = x.createLinearGradient(0, m - px, 0, m + px); g.addColorStop(0, lighten(color, 0.22)); g.addColorStop(1, color);
  x.fillStyle = opts.dim ? '#5a5e66' : g; x.beginPath(); shape(x, m, m, px * 0.8, opts.square); x.fill();
  if (opts.ring) { x.strokeStyle = 'rgba(255,255,255,0.95)'; x.lineWidth = Math.max(1.2, px * 0.12); x.beginPath(); shape(x, m, m, px * 0.96, opts.square); x.stroke(); }
  if (glyph && glyph[0] === '@' && ICON_PATHS[glyph.slice(1)]) { const p = path2d(glyph.slice(1)); if (p) { const k = px * 1.3 / 24; x.save(); x.translate(m - 12 * k, m - 12 * k + px * 0.02); x.scale(k, k); x.fillStyle = '#0c0e12'; x.fill(p); x.restore(); } }
  else if (glyph) { x.fillStyle = '#0c0e12'; x.font = `700 ${Math.round(px * 1.12)}px Rajdhani, "Segoe UI Symbol", system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(glyph, m, m + px * 0.06); }
  _cache.set(key, c); return c;
}
function shape(x, cx, cy, r, sq) { if (sq) { const k = r * 0.86; x.moveTo(cx, cy - r * 1.08); x.lineTo(cx + k, cy); x.lineTo(cx, cy + r * 1.08); x.lineTo(cx - k, cy); x.closePath(); } else x.arc(cx, cy, r, 0, Math.PI * 2); }
export function lighten(hex, k) {
  const n = parseInt(String(hex).replace('#', '').slice(0, 6), 16); if (isNaN(n)) return hex;
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255, f = (v) => Math.round(v + (255 - v) * k);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
// draw a cached badge centred at (x, y)
// res: device pixels per drawing unit (the radar draws in a scaled space), so the badge stays sharp
export function drawBadge(ctx, color, glyph, x, y, px, opts, res = 1) { const c = badge(color, glyph, Math.max(4, Math.round(px * res)), opts || {}); const S = c.width, k = px / c.r; ctx.drawImage(c, x - S * k / 2, y - S * k / 2, S * k, S * k); }
