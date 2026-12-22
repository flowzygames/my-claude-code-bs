// Button glyphs and key hints: the one helper every on-screen prompt, hint, tutorial and help text goes through.
// Controller type comes from gamepad.id (Xbox / XInput, which includes the Legion Go and Steam Deck; PlayStation;
// Switch Pro; anything else is drawn as a neutral generic pad). Glyphs are small inline SVGs. Prompts follow the
// device used last: keyboard and mouse get <kbd> keys, a controller gets its own buttons, touch gets the on-screen
// button names. Text rendered through live() re-renders by itself the moment the device changes.
//
//   fmt(t)   t is a string or { kbm, pad, touch } (missing variants fall back to kbm). Tokens inside it:
//            [[jump]] / [[car:handbrake]]  an input action, drawn for the current device and its current binding
//            [[A]] [[RB]] [[LS]] [[UP]] ...  a controller button (always drawn as a pad glyph)
//            [[key:KeyF]] [[key:LMB]]        a keyboard key or mouse button (always drawn as a key)
//   live(t)  fmt(t) wrapped in a span that updates itself when the device or the binding changes
import { G } from '../g.js';

export const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'BACK', 'START', 'L3', 'R3', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'HOME'];
export const PADI = Object.fromEntries(PAD_NAMES.map((n, i) => [n, i]));
const EXTRA = new Set(['LS', 'RS', 'DPAD']); // sticks (moved, not clicked) and the whole d-pad

// ---------------------------------------------------------------- controller type
export function detectPadType(id = '') {
  const s = String(id).toLowerCase();
  if (/054c|sony|playstation|dualsense|dualshock|ps[345]\b|^wireless controller|\bwireless controller \(standard/.test(s) && !/xbox/.test(s)) return 'ps';
  if (/057e|nintendo|pro controller|joy-?con|switch/.test(s)) return 'switch';
  if (/xbox|xinput|045e|microsoft|17ef|legion|28de|valve|steam|0b05|rog ally|8bitdo|046d|logitech|gamesir|2dc8/.test(s)) return 'xbox';
  return 'generic';
}
const TYPE_NAMES = { xbox: 'Xbox', ps: 'PlayStation', switch: 'Switch Pro', generic: 'Generic' };
export function padType() {
  const o = G.settings && G.settings.padGlyphs;
  if (o && o !== 'auto' && TYPE_NAMES[o]) return o;
  const inp = G.input; return inp && inp.padId ? detectPadType(inp.padId) : 'xbox';
}
export const padTypeName = (t = padType()) => TYPE_NAMES[t] || 'Generic';

// ---------------------------------------------------------------- SVG glyphs
const FONT = 'font-family="Arial,Helvetica,sans-serif" font-weight="700"';
const DARK = '#1b1f26', RIM = '#d6dbe2';
const svg = (w, h, body, cls = '') => `<svg class="gl ${cls}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${body}</svg>`;
const txt = (x, y, s, size, fill = RIM) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" ${FONT} fill="${fill}">${s}</text>`;
const XBOX_FACE = { A: ['A', '#6cc24a'], B: ['B', '#ee4b3f'], X: ['X', '#3d8ee8'], Y: ['Y', '#f5c518'] };
const SWITCH_FACE = { A: 'B', B: 'A', X: 'Y', Y: 'X' }; // standard mapping is positional: bottom, right, left, top
const PS_FACE = {
  A: '<path d="M7.6 7.6l8.8 8.8M16.4 7.6l-8.8 8.8" stroke="#8fb6ff" stroke-width="2.3" stroke-linecap="round"/>',
  B: '<circle cx="12" cy="12" r="5" fill="none" stroke="#ff7b7b" stroke-width="2.2"/>',
  X: '<rect x="7.3" y="7.3" width="9.4" height="9.4" rx=".6" fill="none" stroke="#f193e2" stroke-width="2.2"/>',
  Y: '<path d="M12 6.4l5.7 9.8H6.3z" fill="none" stroke="#4fe0b4" stroke-width="2.1" stroke-linejoin="round"/>',
};
const POS = { A: [12, 18.6], B: [18.6, 12], X: [5.4, 12], Y: [12, 5.4] };
function face(b, t) {
  const ring = (col) => `<circle cx="12" cy="12" r="10.8" fill="${DARK}" stroke="${col}" stroke-width="1.5"/>`;
  if (t === 'ps') return svg(24, 24, ring('#9aa3b0') + PS_FACE[b], 'gl-face');
  if (t === 'switch') return svg(24, 24, ring(RIM) + txt(12, 16.5, SWITCH_FACE[b], 13), 'gl-face');
  if (t === 'generic') return svg(24, 24, ring('#9aa3b0') + Object.entries(POS).map(([k, [x, y]]) => k === b ? `<circle cx="${x}" cy="${y}" r="3.3" fill="#fff"/>` : `<circle cx="${x}" cy="${y}" r="2.4" fill="none" stroke="#8a929e" stroke-width="1.2"/>`).join(''), 'gl-face');
  const [l, c] = XBOX_FACE[b]; return svg(24, 24, ring(c) + txt(12, 16.6, l, 13.5, c), 'gl-face');
}
function shoulder(b, t) {
  const L = b === 'LB', s = t === 'ps' ? (L ? 'L1' : 'R1') : t === 'switch' ? (L ? 'L' : 'R') : (L ? 'LB' : 'RB');
  return svg(34, 22, `<rect x="1.2" y="3.5" width="31.6" height="15" rx="7.5" fill="${DARK}" stroke="${RIM}" stroke-width="1.4"/>` + txt(17, 15.3, s, 10.5), 'gl-wide');
}
function trigger(b, t) {
  const L = b === 'LT', s = t === 'ps' ? (L ? 'L2' : 'R2') : t === 'switch' ? (L ? 'ZL' : 'ZR') : (L ? 'LT' : 'RT');
  return svg(28, 26, `<path d="M3.5 24.5V11.5C3.5 5.5 8 1.5 14 1.5s10.5 4 10.5 10v13z" fill="${DARK}" stroke="${RIM}" stroke-width="1.4"/>` + txt(14, 18, s, 10), 'gl-trig');
}
function stick(b, t) {
  const L = b[0] === 'L', click = b[1] === '3', s = click ? (t === 'ps' ? (L ? 'L3' : 'R3') : (L ? 'LS' : 'RS')) : (L ? 'L' : 'R');
  const arrows = click ? '<path d="M12 20.8l-2.2-2.4h4.4z" fill="#ffd23d"/>' : '<path d="M12 .9l2 2.2h-4zM12 23.1l2-2.2h-4zM.9 12l2.2-2v4zM23.1 12l-2.2-2v4z" fill="#ffd23d"/>';
  return svg(24, 24, `<circle cx="12" cy="12" r="9.4" fill="${DARK}" stroke="${RIM}" stroke-width="1.4"/><circle cx="12" cy="12" r="5.6" fill="#2c323c"/>` + txt(12, 15.2, s, click ? 7.6 : 9) + arrows, 'gl-face');
}
function dpad(b) {
  const hl = { UP: '<rect x="9.2" y="2.2" width="5.6" height="6.6" fill="#ffd23d"/>', DOWN: '<rect x="9.2" y="15.2" width="5.6" height="6.6" fill="#ffd23d"/>', LEFT: '<rect x="2.2" y="9.2" width="6.6" height="5.6" fill="#ffd23d"/>', RIGHT: '<rect x="15.2" y="9.2" width="6.6" height="5.6" fill="#ffd23d"/>' }[b] || '';
  return svg(24, 24, `<path d="M8.6 1.5h6.8v7.1h7.1v6.8h-7.1v7.1H8.6v-7.1H1.5V8.6h7.1z" fill="${DARK}" stroke="${RIM}" stroke-width="1.3" stroke-linejoin="round"/>${hl}`, 'gl-face');
}
function menuBtn(b, t) {
  const start = b === 'START';
  if (t === 'switch') return svg(24, 24, `<circle cx="12" cy="12" r="9.5" fill="${DARK}" stroke="${RIM}" stroke-width="1.4"/>` + `<path d="${start ? 'M12 7.5v9M7.5 12h9' : 'M7.5 12h9'}" stroke="${RIM}" stroke-width="2.2" stroke-linecap="round"/>`, 'gl-face');
  if (t === 'ps' || t === 'generic') { const s = t === 'ps' ? (start ? 'OPTIONS' : 'CREATE') : (start ? 'START' : 'SELECT'); return svg(44, 18, `<rect x="1" y="2" width="42" height="14" rx="7" fill="${DARK}" stroke="${RIM}" stroke-width="1.2"/>` + txt(22, 12.4, s, 7.6), 'gl-pill'); }
  const icon = start ? '<path d="M7.8 8.6h8.4M7.8 12h8.4M7.8 15.4h8.4" stroke="#d6dbe2" stroke-width="1.7" stroke-linecap="round"/>' : '<rect x="6.6" y="7" width="7" height="6" rx="1" fill="none" stroke="#d6dbe2" stroke-width="1.4"/><rect x="10.4" y="11" width="7" height="6" rx="1" fill="#2c323c" stroke="#d6dbe2" stroke-width="1.4"/>';
  return svg(24, 24, `<circle cx="12" cy="12" r="10" fill="${DARK}" stroke="${RIM}" stroke-width="1.4"/>${icon}`, 'gl-face');
}
// a controller button as an inline SVG glyph
export function padGlyph(name, t = padType()) {
  if (name in XBOX_FACE) return face(name, t);
  if (name === 'LB' || name === 'RB') return shoulder(name, t);
  if (name === 'LT' || name === 'RT') return trigger(name, t);
  if (name === 'L3' || name === 'R3' || name === 'LS' || name === 'RS') return stick(name, t);
  if (name === 'UP' || name === 'DOWN' || name === 'LEFT' || name === 'RIGHT' || name === 'DPAD') return dpad(name);
  if (name === 'START' || name === 'BACK') return menuBtn(name, t);
  if (name === 'HOME') return svg(24, 24, `<circle cx="12" cy="12" r="10" fill="${DARK}" stroke="${RIM}" stroke-width="1.4"/>` + txt(12, 15.5, '⌂', 11), 'gl-face');
  return `<kbd class="pad">${name}</kbd>`;
}

// ---------------------------------------------------------------- keys and mouse buttons
const KEYNAMES = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', Escape: 'Esc', Enter: 'Enter', Backspace: 'Backspace', Tab: 'Tab', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Equal: '+', Minus: '−' };
export function keyName(code) { if (KEYNAMES[code]) return KEYNAMES[code]; if (/^Key[A-Z]$/.test(code)) return code.slice(3); if (/^Digit\d$/.test(code)) return code.slice(5); return code; }
function mouse(which) {
  const L = which === 'LMB', R = which === 'RMB', W = which === 'MMB' || which === 'WHEEL';
  return svg(18, 24, `<rect x="1.5" y="1.5" width="15" height="21" rx="7.5" fill="${DARK}" stroke="${RIM}" stroke-width="1.3"/><path d="M9 1.8v8.4M1.6 10.2h14.8" stroke="${RIM}" stroke-width="1"/>` + (L ? '<path d="M8.4 2.3v7.3H2.2V9C2.2 5 4.8 2.5 8.4 2.3z" fill="#ffd23d"/>' : R ? '<path d="M9.6 2.3v7.3h6.2V9c0-4-2.6-6.5-6.2-6.7z" fill="#ffd23d"/>' : '') + (W ? '<rect x="7.6" y="4" width="2.8" height="5" rx="1.4" fill="#ffd23d"/>' : ''), 'gl-mouse');
}
export function keyGlyph(code) {
  if (code === 'LMB' || code === 'RMB' || code === 'MMB' || code === 'WHEEL') return mouse(code);
  return `<kbd>${keyName(code)}</kbd>`;
}

// ---------------------------------------------------------------- actions
// what each input action is called on the touch overlay (empty: no button for it, the text says it instead)
const TOUCH = { action: 'ENTER', jump: 'JUMP', fire: 'FIRE', aim: 'AIM', sprint: 'RUN', cover: 'COVER', wheel: 'WPN', next: 'WPN', handbrake: 'DRIFT', gas: 'GAS', brake: 'BRAKE', horn: 'HORN', radio: 'RADIO', camera: 'CAM', pause: 'II', map: 'MAP', phone: '☎', sub: 'JOB', lookBack: 'REAR', dodge: 'JUMP', mask: 'MASK', jam: 'JAM', scout: 'SCOUT', shout: 'SHOUT' };
// keyboard and mouse for actions that are not a single KEYMAP key
const KBM = { fire: ['LMB'], aim: ['RMB'], move: ['KeyW', 'KeyA', 'KeyS', 'KeyD'], look: ['MOUSE'], gas: ['KeyW'], brake: ['KeyS'], steer: ['KeyA', 'KeyD'], next: ['WHEEL'], shout: ['KeyH'], talk: ['KeyT'], provoke: ['KeyG'], mask: ['KeyB'], jam: ['KeyJ'], scout: ['KeyI'], confirm: ['Enter'], back: ['Escape'] };
export function actKeys(action) {
  if (KBM[action]) return KBM[action];
  const km = G.input && G.input.keymap ? G.input.keymap[action] : null;
  return km && km.length ? [km[0]] : [];
}
export function actGlyph(action, ctx, dev = G.input ? G.input.lastDevice : 'kbm') {
  if (dev === 'touch') { const t = TOUCH[action]; return t ? `<b class="gl-touch">${t}</b>` : ''; }
  if (dev === 'pad') {
    if (action === 'move' || action === 'steer') return padGlyph('LS'); if (action === 'look') return padGlyph('RS');
    const b = G.input && G.input.padButtonFor ? G.input.padButtonFor(action, ctx) : null;
    return b ? padGlyph(b) : '';
  }
  return actKeys(action).map((k) => (k === 'MOUSE' ? '<kbd>Mouse</kbd>' : keyGlyph(k))).join('');
}

// ---------------------------------------------------------------- text
function token(tok, dev) {
  const i = tok.indexOf(':');
  if (i > 0) {
    const a = tok.slice(0, i), b = tok.slice(i + 1);
    if (a === 'key') return keyGlyph(b);
    if (a === 'pad') return padGlyph(b);
    return actGlyph(b, a, dev); // context:action
  }
  if (tok in PADI || EXTRA.has(tok)) return padGlyph(tok);
  return actGlyph(tok, null, dev);
}
export function pick(t, dev = G.input ? G.input.lastDevice : 'kbm') {
  if (t == null) return '';
  if (typeof t !== 'object') return String(t);
  return t[dev] ?? (dev === 'touch' ? t.touch : null) ?? t.kbm ?? t.pad ?? '';
}
export function fmt(t, dev = G.input ? G.input.lastDevice : 'kbm') {
  return pick(t, dev).replace(/\[\[([\w:.-]+)\]\]/g, (_, tok) => token(tok, dev));
}
// a hint row: [['A', 'Select'], ['B', 'Back'], ...] with pad buttons or [[tokens]] as the first entry
export function hintRow(pairs) { return pairs.filter(Boolean).map(([g, label]) => `<span class="gl-pair">${g.startsWith('[[') ? fmt(g) : padGlyph(g)}<span>${label}</span></span>`).join(''); }

// live text: re-rendered when the device used last changes, or when a button is remapped
const live = new Map(); let liveN = 0;
export function liveHTML(t) { if (live.size > 300) refresh(); const id = ++liveN; live.set(id, t); return `<span class="glv" data-glv="${id}">${fmt(t)}</span>`; }
export { liveHTML as live };
// put live text into an element (replacing what it had)
export function bind(el, t) { if (!el) return; el.innerHTML = liveHTML(t); }
export function refresh() {
  const seen = new Set();
  for (const e of document.querySelectorAll('[data-glv]')) { const id = +e.dataset.glv, t = live.get(id); if (t === undefined) continue; seen.add(id); const h = fmt(t); if (e.innerHTML !== h) e.innerHTML = h; }
  for (const id of live.keys()) if (!seen.has(id) && id < liveN - 20) live.delete(id); // (the newest may not be in the page yet)
}
if (typeof window !== 'undefined') window.addEventListener('soc-device', () => { try { refresh(); } catch (e) { /* ignore */ } });

// ---------------------------------------------------------------- the controls screen: the current pad layout
export function controlsHTML() {
  const inp = G.input; if (!inp || !inp.padButtonFor) return '';
  const row = (g, l) => `<div><span>${l}</span><b>${g}</b></div>`;
  const b = (a, c) => { const x = inp.padButtonFor(a, c); return x ? padGlyph(x) : '—'; };
  const foot = [['Move', padGlyph('LS')], ['Look', padGlyph('RS')], ['Aim', b('aim', 'foot')], ['Fire · punch', b('fire', 'foot')], ['Take / leave cover', b('cover', 'foot')], ['Weapon wheel (hold) · next weapon (tap)', b('wheel', 'foot')], ['Reload', b('reload', 'foot')], ['Enter a vehicle · interact', b('action', 'foot')], ['Jump · vault (roll while aiming)', b('jump', 'foot')], ['Dodge roll', b('dodge', 'foot')], ['Sprint (click to toggle)', b('sprint', 'foot')], ['Look behind', b('lookBack', 'foot')]];
  const car = [['Steer', padGlyph('LS')], ['Look', padGlyph('RS')], ['Gas', b('gas', 'car')], ['Brake · reverse', b('brake', 'car')], ['Handbrake', b('handbrake', 'car')], ['Horn · siren', b('horn', 'car')], ['Camera view', b('camera', 'car')], ['Drive-by', b('fire', 'car')], ['Exit', b('action', 'car')], ['Wheelie (bike)', b('sprint', 'car')], ['Look behind', b('lookBack', 'car')]];
  const dp = [['Phone', padGlyph('UP')], ['Radio station (in a vehicle)', padGlyph('LEFT') + padGlyph('RIGHT')], ['Side job · or camera view (in a vehicle)', padGlyph('DOWN')], ['Talk · provoke (facing somebody in the street)', padGlyph('RIGHT') + padGlyph('LEFT')], ['Shoulder swap (on foot)', padGlyph('LEFT')], ['Ski mask (once you own one)', padGlyph('RIGHT')], ['In a shop: scout · mask · jam', padGlyph('LEFT') + padGlyph('RIGHT') + padGlyph('DOWN')], ['Shout (in a shop)', padGlyph('R3')], ['Map', padGlyph('BACK')], ['Pause', padGlyph('START')]];
  const ui = [['Move the highlight', padGlyph('DPAD') + padGlyph('LS')], ['Select', padGlyph('A')], ['Back', padGlyph('B')], ['Tabs', padGlyph('LB') + padGlyph('RB')], ['Adjust a slider', padGlyph('LEFT') + padGlyph('RIGHT')], ['Scroll', padGlyph('RS')], ['Next line in a cutscene', padGlyph('A')], ['Skip a cutscene (hold)', padGlyph('B')]];
  const sec = (h, rows) => `<h3 class="sec">${h}</h3><div class="keys padkeys">${rows.map((r) => row(r[1], r[0])).join('')}</div>`;
  // taxis (game/taxi.js): keys and buttons side by side, since this is the one place both are listed
  const kp = (codes, btns) => codes.map((c) => keyGlyph(c)).join('') + ' · ' + btns.map((x) => padGlyph(x)).join('');
  const taxi = [['Hail a free cab in the street', kp(['KeyH'], ['DOWN'])], ['Call a cab: phone, then Taxi (or Calls, Valencia Cab Co.)', kp(['KeyN'], ['UP'])], ['Ride in the back: hold by a cab · tap twice to take the cab', kp(['KeyF'], [inp.padButtonFor('action', 'foot') || 'Y'])],
    ['In the cab: hurry', kp(['KeyH'], ['B'])], ['In the cab: skip the trip', kp(['Space'], ['A'])], ['In the cab: stop here · hold it to jump out without paying', kp(['KeyF'], ['Y'])], ['In the cab: new destination', kp(['KeyG'], ['DOWN'])], ['In the cab: camera · radio', kp(['KeyV', 'KeyT'], ['X', 'LEFT', 'RIGHT'])]];
  return sec(`Controller · ${padTypeName()}`, foot) + sec('Driving', car) + sec('D-pad, View and Menu', dp) + sec('Menus and cutscenes', ui) + sec('Taxis · keys and controller', taxi);
}
