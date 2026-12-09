// Valencia Cab Co. on screen: the ride panel (a fare meter that counts up, the destination and the ride's buttons),
// the "where to?" menu (places grouped by kind, each with its fare) and the cab firm's rows in the phone.
// The logic lives in taxi.js; nothing here changes the game state except through the Taxi it is given.
import { G } from '../g.js';
import * as GL from '../ui/glyphs.js';
import { el, clamp, fmtMoney } from '../util.js';

export const CO = 'VALENCIA CAB CO.';
export const fmtD = (m) => (m >= 950 ? (m / 1000).toFixed(1) + ' km' : Math.max(10, Math.round(m / 10) * 10) + ' m');
export const CAB_SVG = '<svg viewBox="0 0 24 24" style="width:1em;height:1em"><path fill="currentColor" d="M9.6 3.4H14.4V5.6H9.6ZM6.3 6.6H17.7L20.4 11.2Q22.6 11.6 22.6 13.4V17.2H20.2A2.4 2.4 0 0 0 15.4 17.2H8.6A2.4 2.4 0 0 0 3.8 17.2H1.4V13.4Q1.4 11.6 3.6 11.2Z"/></svg>';

const CSS = `
.taxi-ride{position:absolute;left:50%;bottom:calc(14px + var(--safe-b,0px));transform:translateX(-50%) scale(var(--hs,1));transform-origin:center bottom;width:max-content;max-width:calc(96vw / var(--hs,1));background:linear-gradient(180deg,rgba(16,19,25,.93),rgba(9,11,15,.93));border:1px solid rgba(255,210,61,.45);border-radius:14px;padding:10px 12px 10px;font:600 15px/1.25 var(--body,system-ui);color:#e8ecf2;display:none;z-index:6;box-shadow:0 8px 28px rgba(0,0,0,.55);pointer-events:auto}
.taxi-ride.on{display:flex;gap:12px;align-items:stretch}
.taxi-ride .tm{flex:none;min-width:132px;border-radius:9px;background:#07090c;border:1px solid #2a3038;padding:6px 10px 7px;text-align:right;position:relative}
.taxi-ride .tm:before{content:'FARE';position:absolute;left:9px;top:6px;font:700 10px var(--body,system-ui);letter-spacing:.16em;color:#ffd23d}
.taxi-ride .tm b{display:block;font:700 34px/1 ui-monospace,Menlo,Consolas,monospace;color:#7dff8a;text-shadow:0 0 10px rgba(125,255,138,.5);letter-spacing:.02em;margin-top:12px}
.taxi-ride .tm b.bump{animation:taxiTick .25s}
@keyframes taxiTick{0%{color:#fff;transform:translateY(-1px)}100%{color:#7dff8a;transform:none}}
.taxi-ride .tm small{display:block;font:600 11px var(--body,system-ui);color:#8a94a2;letter-spacing:.04em;margin-top:3px;white-space:nowrap}
.taxi-ride .tm small.x{color:#ffb03d}
.taxi-ride .tb{display:flex;flex-direction:column;justify-content:space-between;gap:7px;min-width:0}
.taxi-ride .tr-h{display:flex;align-items:baseline;gap:10px}
.taxi-ride .tr-h b{color:#ffd23d;font:700 13px var(--head,system-ui);letter-spacing:.1em;white-space:nowrap}
.taxi-ride .tr-h span{flex:1;color:#dfe5ec;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:15px}
.taxi-ride .tr-o{display:flex;flex-wrap:wrap;gap:6px;max-width:660px}
.taxi-ride .tr-o button{all:unset;cursor:pointer;display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:8px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.1);font:700 14px var(--body,system-ui);color:#eef1f5;white-space:nowrap}
.taxi-ride .tr-o button:hover{background:rgba(255,255,255,.16)}
.taxi-ride .tr-o button em{font-style:normal;color:#9fe38a;font-weight:700}
.taxi-ride .tr-o button small{font:600 11px var(--body,system-ui);color:#8a94a2}
.taxi-ride .tr-o button.on{background:rgba(255,210,61,.22);border-color:rgba(255,210,61,.5);color:#ffd23d}
.taxi-ride .tr-o button.free em{color:#7dff8a}
.taxi-ride .tr-o button.minor{background:transparent;border-color:rgba(255,255,255,.07);color:#aab3bf;font-weight:600;font-size:13px;padding:4px 8px}
.taxi-ride .tr-o button .gl{height:1.25em;width:auto}.taxi-ride .tr-o button kbd{font-size:12px}
.taxi-ride .tr-n{color:#ffb03d;font-size:13px;min-height:0}
.taxi-ride .hold{position:absolute;left:0;bottom:0;height:3px;background:#ff5a4a;border-radius:0 0 0 14px;width:0}
.taxi-dest{width:min(680px,94vw)}
.taxi-dest .td-list{display:flex;flex-direction:column;gap:4px;padding:6px 14px 8px;max-height:min(66vh,620px);overflow-y:auto}
.taxi-dest .td-g{font:700 11px var(--body,system-ui);letter-spacing:.16em;color:#ffd23d;padding:5px 2px 0;text-transform:uppercase}
.taxi-dest .td-list button{display:flex;align-items:center;gap:10px;text-align:left;padding:6px 11px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#eef1f5;font:700 16px var(--body,system-ui);cursor:pointer}
.taxi-dest .td-list button .k{flex:none;width:22px;height:22px;border-radius:6px;background:rgba(255,255,255,.1);font:700 12px/22px var(--body,system-ui);text-align:center}
.taxi-dest .td-list button .n{flex:none;white-space:nowrap}
.taxi-dest .td-list button small{flex:1;min-width:0;font:600 12px var(--body,system-ui);color:#8a94a2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.taxi-dest .td-list button em{flex:none;font:700 17px ui-monospace,Menlo,Consolas,monospace;font-style:normal;color:#7dff8a;min-width:54px;text-align:right}
.taxi-dest .td-list button.sel{border-color:var(--gold,#ffd23d);background:rgba(255,210,61,.12)}
.taxi-dest .td-list button.dis{opacity:.42}.taxi-dest .td-list button.dis em{color:#ff8a7a}
.ph-row.cab i{background:linear-gradient(135deg,#ffe27a,#e0a514)}
.ph-row.tx>div{flex:1;min-width:0}.ph-row.tx small{float:none;display:block;margin:1px 0 3px;line-height:1.25}.ph-row.tx p{margin:3px 0 0}
.ph-row .ph-act button{margin:5px 6px 0 0;padding:6px 10px;white-space:nowrap;border-radius:8px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#eef1f5;font:700 13px var(--body,system-ui);cursor:pointer}
.ph-row .ph-act button[disabled]{opacity:.4}
.phone button.kbsel{outline:2px solid var(--amber,#ffb03d);outline-offset:1px;background:rgba(255,176,61,.2)}
.ph-sec{padding:8px 6px 2px;font:700 11px var(--body,system-ui);letter-spacing:.14em;color:#8a94a2;text-transform:uppercase}
`;

// ---------------------------------------------------------------- the ride panel
export function buildPanel(taxi) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const ui = document.getElementById('ui');
  const p = el('div', 'taxi-ride', '<div class="tm"><b>$0</b><small class="x"></small><small class="d"></small></div><div class="tb"><div class="tr-h"><b>VALENCIA CAB CO.</b><span></span></div><div class="tr-o"></div><div class="tr-n"></div></div><div class="hold"></div>', ui);
  p.addEventListener('pointerdown', (e) => e.stopPropagation());
  const btn = {};
  for (const id of ['hurry', 'skip', 'stop', 'dest', 'view', 'radio']) { const b = el('button', id === 'view' || id === 'radio' ? 'minor' : '', '', p.querySelector('.tr-o')); b.type = 'button'; b.dataset.k = id; b.onclick = (e) => { e.stopPropagation(); taxi._act(id); }; btn[id] = b; }
  return { el: p, btn, fare: p.querySelector('.tm b'), extra: p.querySelector('.tm .x'), dist: p.querySelector('.tm .d'), head: p.querySelector('.tr-h span'), note: p.querySelector('.tr-n'), hold: p.querySelector('.hold'), key: '', shown: -1 };
}
// state: { on, go, fare, extra, left, eta, dest, hurry, hurryFee, skip, skipFree, stopping, view, note, hold }
export function drawPanel(U, s) {
  U.el.classList.toggle('on', !!s.on); if (!s.on) { U.key = ''; return; }
  if (s.fare !== U.shown) { U.shown = s.fare; U.fare.textContent = fmtMoney(s.fare); U.fare.classList.remove('bump'); void U.fare.offsetWidth; U.fare.classList.add('bump'); }
  U.hold.style.width = (clamp(s.hold || 0, 0, 1) * 100).toFixed(0) + '%';
  const key = [s.go, s.dest, Math.round(s.left / 20), Math.round(s.eta / 10), s.extra, s.hurry, s.hurryFee, s.skip, s.skipFree, s.stopping, s.view, s.note, s.station, G.input.lastDevice].join('|'); if (key === U.key) return; U.key = key;
  U.extra.textContent = s.extra ? `+ ${fmtMoney(s.extra)} hurry` : ''; U.extra.style.display = s.extra ? '' : 'none';
  U.dist.textContent = s.go ? `${fmtD(s.left)} · ${s.eta < 55 ? 'under a minute' : Math.round(s.eta / 60) + ' min'}` : '';
  U.head.textContent = s.stopping ? 'Pulling over…' : s.dest ? 'to ' + s.dest : 'Where to?';
  const B = U.btn, g = (t) => GL.fmt(t);
  B.hurry.innerHTML = g({ kbm: '[[key:KeyH]]', pad: '[[B]]', touch: '' }) + (s.hurry ? ' Hurrying <small>tap to ease off</small>' : ` Hurry <em>+${fmtMoney(s.hurryFee)}</em>`); B.hurry.classList.toggle('on', !!s.hurry);
  B.skip.innerHTML = g({ kbm: '[[key:Space]]', pad: '[[A]]', touch: '' }) + ` Skip trip <em>${s.skipFree ? 'no extra' : '+' + fmtMoney(s.skip)}</em>`; B.skip.classList.toggle('free', !!s.skipFree);
  B.stop.innerHTML = g({ kbm: '[[key:KeyF]]', pad: '[[Y]]', touch: '' }) + ' Stop here <small>hold: jump out, no fare</small>';
  B.dest.innerHTML = g({ kbm: '[[key:KeyG]]', pad: '[[DOWN]]', touch: '' }) + ' New destination';
  B.view.innerHTML = g({ kbm: '[[key:KeyV]]', pad: '[[X]]', touch: '' }) + ' ' + (s.view || 'Camera');
  B.radio.innerHTML = g({ kbm: '[[key:KeyT]]', pad: '[[LEFT]][[RIGHT]]', touch: '' }) + ' ' + (s.station || 'Radio');
  for (const k of ['hurry', 'skip', 'stop', 'dest']) B[k].style.display = s.go ? '' : 'none';
  U.note.textContent = s.note || ''; U.note.style.display = s.note ? '' : 'none';
}

// ---------------------------------------------------------------- where to? a list in groups, a fare on every row
// rows: [{ group, label, sub, fare, disabled, why }]; resolves to the row index, -1 for back, or -2 when something else
// shut the panel (the shops close their counter UI as their rooms stream in and out, and a cab drives past a lot of shops)
export function destMenu(title, sub, rows) {
  const ui = G.shops.ui;
  return new Promise((res) => {
    let sel = Math.max(0, rows.findIndex((o) => !o.disabled));
    const ctl = { pause: false, result: -1, user: false, done: (r) => res(ctl.user ? (r ?? -1) : -2), onBack: () => { ctl.user = true; ctl.result = -1; ui._close(); } };
    const root = ui._show('shp-menuw taxi-dest', `<div class="shp-h"><h2></h2><div class="sub"></div></div><div class="td-list"></div><div class="shp-f"><span class="sp">${GL.live({ kbm: '[[key:ArrowUp]][[key:ArrowDown]] choose · [[key:Enter]] go · [[key:Digit1]]–[[key:Digit9]] · [[key:Escape]] back', pad: '[[UP]][[DOWN]] choose · [[A]] go · [[B]] back', touch: 'Tap a place' })}</span><button>Back</button></div>`, ctl);
    root.querySelector('h2').textContent = title; root.querySelector('.sub').innerHTML = sub || ''; root.querySelector('.shp-f button').onclick = () => ctl.onBack();
    const m = root.querySelector('.td-list');
    const pickIt = (i) => { const o = rows[i]; if (!o || o.disabled) { if (G.audio) G.audio.play('deny', 0.5); return; } ctl.user = true; ctl.result = i; if (G.audio) G.audio.play('select', 0.5); ui._close(); };
    const render = () => {
      m.innerHTML = ''; let g = null, selEl = null;
      rows.forEach((o, i) => {
        if (o.group && o.group !== g) { g = o.group; el('div', 'td-g', '', m).textContent = g; }
        const b = el('button', (i === sel ? 'sel' : '') + (o.disabled ? ' dis' : ''), `<span class="k">${i < 9 ? i + 1 : '·'}</span><span class="n"></span><small></small><em></em>`, m);
        b.type = 'button'; b.children[1].textContent = o.label; b.children[2].textContent = (o.disabled && o.why) || o.sub || ''; b.children[3].textContent = o.fare != null ? fmtMoney(o.fare) : ''; b.onclick = () => pickIt(i); if (i === sel) selEl = b;
      });
      if (selEl && selEl.scrollIntoView) selEl.scrollIntoView({ block: 'nearest' });
    };
    const step = (d) => { for (let n = 0; n < rows.length; n++) { sel = (sel + d + rows.length) % rows.length; if (!rows[sel].disabled) break; } render(); };
    ctl.tick = (dt, keys, pad) => {
      for (const k of keys) { if (k.code === 'Escape' || k.code === 'Backspace') return ctl.onBack(); if (k.code === 'ArrowDown' || k.code === 'KeyS') step(1); else if (k.code === 'ArrowUp' || k.code === 'KeyW') step(-1); else if (!k.repeat && (k.code === 'Enter' || k.code === 'Space' || k.code === 'KeyF' || k.code === 'KeyE')) return pickIt(sel); else if (/^Digit[1-9]$/.test(k.code)) return pickIt(+k.code.slice(5) - 1); }
      if (pad.hit('b')) return ctl.onBack(); if (pad.hit('a')) return pickIt(sel); if (pad.hit('down')) step(1); if (pad.hit('up')) step(-1);
    };
    render();
  });
}

// ---------------------------------------------------------------- the phone
const row = (L, cls, icon, title, sub, lines = []) => { const d = el('div', 'ph-row tx ' + cls, `<i>${icon}</i><div><b></b><small></small>${lines.map(() => '<p></p>').join('')}<div class="ph-act"></div></div>`, L); d.querySelector('b').textContent = title; d.querySelector('small').textContent = sub; lines.forEach((t, k) => { d.querySelectorAll('p')[k].textContent = t; }); return d.querySelector('.ph-act'); };
const btn = (act, label, fn, dis = false) => { const b = el('button', '', '', act); b.type = 'button'; b.textContent = label; b.disabled = dis; b.onclick = (e) => { e.stopPropagation(); fn(); if (G.hud && G.hud.phoneOpen) G.hud._renderPhone(); }; return b; };
// the firm's own row: what the cab is doing, and the one button that fits (call, cancel)
function firmRow(taxi, L, contact) {
  const P = G.player, c = taxi.call, r = taxi.ride, key = GL.fmt('[[action]]').replace(/<[^>]+>/g, '') || 'the enter button';
  if (r) { row(L, 'cab', CAB_SVG, CO, 'In the cab', [r.dest ? `To ${r.dest.label.replace(/^Nearest /, 'the ')} · ${fmtD(taxi._left())} to go · ${fmtMoney(taxi._fareNow())} on the meter` : 'Tell the driver where to.']); return; }
  if (c) {
    const v = c.v, d = v && !v.removed ? Math.hypot(v.x - P.x, v.z - P.z) : 0;
    const a = row(L, 'cab', CAB_SVG, CO, c.state === 'wait' ? 'Your cab is at the kerb' : 'A cab is on its way', [c.state === 'wait' ? `Waiting ${Math.max(0, Math.ceil(c.waitMax - c.wait))} s · hold ${key} by the back door` : v ? `${fmtD(d)} away · ${c.street || ''}` : `Finding a driver near ${c.street || 'you'}…`]);
    btn(a, 'Cancel the cab', () => taxi.cancel('You cancelled the cab.'));
    return;
  }
  const why = taxi.why();
  const a = row(L, 'cab', CAB_SVG, CO, contact ? '555-0142 · day and night' : 'Cabs across Port Valencia, day and night', [why || (contact ? 'Call for a cab to the kerb nearest you.' : 'A cab pulls up at the nearest kerb, usually in under half a minute. Pay when you get there.')]);
  btn(a, contact ? 'Call' : 'Call a cab', () => taxi.dial(), !!why);
}
export function renderTaxiTab(taxi, L, places) {
  const P = G.player;
  firmRow(taxi, L, false);
  { const d = el('div', 'ph-empty', '', L); d.style.cssText = 'padding:8px 8px 2px;text-align:left;font-size:.82em;line-height:1.35'; d.innerHTML = GL.fmt({ kbm: 'On the street: <b>[[hail]]</b> whistles for any yellow cab you can see.', pad: 'On the street: [[hail]] whistles for any yellow cab you can see.', touch: 'On the street: HAIL whistles for any yellow cab you can see.' }); }
  el('div', 'ph-sec', 'Places · set your GPS, or tell the driver', L);
  for (const p of places) {
    if (p.id === 'way' || p.id === 'obj') continue; const d = Math.hypot(p.x - P.x, p.z - P.z);
    const a = row(L, '', p.kind === 'gun' ? '<svg viewBox="0 0 24 24" style="width:1em;height:1em"><path fill="#ffb03d" d="M2.2 6.6H21.6V10.9H13.6Q13.5 14 10.5 13.8L9.1 19.4H4.3L6.1 10.9H2.2Z"/></svg>' : '◎', p.label, `${p.sub} · ${fmtD(d)}`);
    btn(a, 'Set GPS', () => { G.hud.setWaypoint(p.x, p.z); G.hud.pickupText('GPS: ' + p.label.replace(/^Nearest /, 'nearest ')); if (G.audio) G.audio.play('select', 0.4); });
  }
}
// the Calls tab: people you can ring (the cab firm), above the log of calls you have had
export function renderContacts(taxi, L) {
  el('div', 'ph-sec', 'Contacts', L);
  firmRow(taxi, L, true);
  el('div', 'ph-sec', 'Recent calls', L);
}
