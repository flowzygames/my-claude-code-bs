// Valencia Cab Co.: call a cab from the phone, or flag one down, and ride in the back. A cab is made out of sight on the
// road graph a couple of hundred metres away and drives to the kerb nearest you (radar blip, a honk, it waits about 45 s).
// Hold the enter button by the cab to get in the back (a tap never takes the car by accident: tap twice to do that),
// pick where to go with the fare shown up front, and ride: the driver keeps to the traffic rules unless you pay him to
// hurry, you can pay extra to skip the trip (fade out, the kerb at the far end, the clock moves on by the travel time),
// or get out early and pay for the distance covered. A passenger camera with three views; the radio plays.
// Mission scripts opt out with def.noTaxi (or m.noTaxi = true for a while); set pieces and cutscenes refuse on their own.
import * as THREE from 'three';
import { G } from '../g.js';
import * as M from '../world/map.js';
import { POI } from '../world/map.js';
import { laneRouteBetween, inView } from '../entities/traffic.js';
import * as GL from '../ui/glyphs.js';
import { el, clamp, dist2, damp, fmtMoney, rand } from '../util.js';

const CO = 'VALENCIA CAB CO.';
const WAIT = 45; // seconds a cab waits at the kerb
const SPEED = 15, HURRY = 24; // m/s: the speed limit on avenues, and a cabbie paid to hurry
// fares on the game's scale (a pistol is $650, a burger $16): flag fall plus a rate per metre of road
export const fareFor = (m) => Math.round(8 + m * 0.02);
export const skipFor = (m) => fareFor(m) + Math.round(20 + m * 0.012);
const hurryFor = (m) => Math.round(fareFor(m) * 0.5);
const fmtD = (m) => (m >= 950 ? (m / 1000).toFixed(1) + ' km' : Math.round(m / 10) * 10 + ' m');
const right = (d) => ({ x: -d.z, z: d.x });
const _v = new THREE.Vector3(), _l = new THREE.Vector3(), _look = { x: 0, y: 0 }, _d = { x: 0, z: 0 };
const polyLen = (p) => { let L = 0; for (let k = 1; k < p.length; k++) L += Math.hypot(p[k].x - p[k - 1].x, p[k].z - p[k - 1].z); return L; };

// The kerb nearest a point: a stopping place against the kerb on the near side of the nearest street, away from the
// junction boxes, facing the way traffic runs on that side, with an approach point in the outer lane 20-odd metres
// before it. Points in the water or off the grid get the nearest road there is.
export function kerbNear(x, z) {
  const P = M.PITCH; let best = null;
  const i0 = Math.round(x / P), j0 = Math.round(z / P);
  for (let R = 1; R <= 6 && !best; R += 2) {
    for (let i = i0 - R; i <= i0 + R; i++) for (let j = j0 - R; j <= j0 + R; j++) {
      for (const ax of ['v', 'h']) {
        if (ax === 'v' ? !M.segV(i, j) : !M.segH(i, j)) continue;
        const A = M.getNode(i, j), B = ax === 'v' ? M.getNode(i, j + 1) : M.getNode(i + 1, j); if (!A || !B) continue;
        const cls = ax === 'v' ? M.V_CLASS[i] : M.H_CLASS[j], hw = ax === 'v' ? M.vHalf(i) : M.hHalf(j);
        if (ax === 'v' && i === 13 && j >= 19 && j <= 21) continue; // no stopping on the Halloran
        const ma = (ax === 'v' ? A.hwH : A.hwV), mb = (ax === 'v' ? B.hwH : B.hwV);
        const lo = (ax === 'v' ? A.z : A.x) + ma + 20, hi = (ax === 'v' ? B.z : B.x) - mb - 16; if (hi - lo < 6) continue;
        const along = clamp(ax === 'v' ? z : x, lo, hi), across = ax === 'v' ? x - A.x : z - A.z, s = across >= 0 ? 1 : -1;
        const off = hw - 1.45, kx = ax === 'v' ? A.x + s * off : along, kz = ax === 'v' ? along : A.z + s * off;
        const dd = Math.hypot(kx - x, kz - z); if (best && dd >= best.dist) continue;
        if (M.groundHeight(kx, kz) < -0.3) continue;
        // travel with the kerb on the right
        const d = ax === 'v' ? { x: 0, z: s > 0 ? -1 : 1 } : { x: s > 0 ? 1 : -1, z: 0 }, U = (ax === 'v' ? d.z < 0 : d.x < 0) ? B : A, um = U === A ? ma : mb, r = right(d);
        const lane = M.LANE_OFFSETS[cls][M.LANE_OFFSETS[cls].length - 1];
        const apx = U.x + d.x * (um + 12) + r.x * lane, apz = U.z + d.z * (um + 12) + r.z * lane;
        // the stop at least 9 m past the approach point
        const t = ax === 'v' ? (kz - apz) * d.z : (kx - apx) * d.x; let sx = kx, sz = kz; if (t < 9) { sx = ax === 'v' ? kx : apx + d.x * 9; sz = ax === 'v' ? apz + d.z * 9 : kz; }
        const at = ax === 'v' ? sz : sx, dv = ax === 'v' ? d.z : d.x, ahead = dv > 0 ? hi - at : at - lo; // room past the stop before the far junction
        best = { x: sx, z: sz, yaw: Math.atan2(d.x, d.z), dx: d.x, dz: d.z, ax: apx, az: apz, dist: Math.hypot(sx - x, sz - z), cls, lane, off, ahead, street: ax === 'v' ? M.V_NAMES[i] : M.H_NAMES[j] };
      }
    }
  }
  return best;
}

// a free stretch of kerb near k (parked cars line most streets): slide along the kerb, or double-park in the outer lane
export function kerbFree(k) {
  if (!k || !G.vehicles) return k;
  const clear = (x, z) => { for (let t = 0; t <= 10; t += 5) if (!G.vehicles.isClear(x - k.dx * t, z - k.dz * t, 0.7)) return false; return true; };
  const ok = (x, z) => (x - k.ax) * k.dx + (z - k.az) * k.dz > 9;
  for (const o of [0, 7, 14, 21, 28, -7]) { if (o > (k.ahead ?? 99) - 2) continue; const x = k.x + k.dx * o, z = k.z + k.dz * o; if (!ok(x, z) || M.isRoad(x, z) === 0) continue; if (clear(x, z)) return o ? { ...k, x, z, slid: o } : k; }
  const r = right({ x: k.dx, z: k.dz }), sh = k.off - k.lane; return { ...k, x: k.x - r.x * sh, z: k.z - r.z * sh, dbl: true };
}
// places a cab can take you: { id, label, x, z }
function nearestPoi(ids, x, z) { let b = null, bd = Infinity; for (const id of ids) { const p = POI[id]; if (!p || !p.front) continue; const d = dist2(p.front.x, p.front.z, x, z); if (d < bd) { bd = d; b = p; } } return b; }
const GUNS = ['gun1', 'gun2', 'gun3', 'gun4', 'gun5', 'gun6', 'gun7', 'gun8'], CLOTHES = ['cloth1', 'cloth2', 'cloth3'], MODS = ['mod1', 'mod2', 'mod3'], HOSP = ['hospital', 'hospital2', 'clinic'];
const tc = (s) => String(s || '').toLowerCase().replace(/(^|[\s'&.-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/'S\b/g, "'s");
export function places(x = G.player.x, z = G.player.z) {
  const out = [], H = G.hud, dn = (px, pz) => { const d = M.districtAt(px, pz); return d ? d.name : ''; };
  const add = (id, label, p, sub = null) => { if (!p) return; const px = p.front ? p.front.x : p.x, pz = p.front ? p.front.z : p.z; out.push({ id, label, sub: sub ?? (p.name ? tc(p.name) + ' · ' + dn(px, pz) : dn(px, pz)), x: px, z: pz }); };
  if (H && H.waypoint) add('way', 'Your waypoint', { x: H.waypoint.x, z: H.waypoint.z }, (M.streetAt(H.waypoint.x, H.waypoint.z) || '') + ' · ' + dn(H.waypoint.x, H.waypoint.z));
  const t = H && H.routeTgt && H.routeTgt !== H.waypoint ? H.routeTgt : null;
  if (t && G.missions && G.missions.active) { const tx = t.obj ? t.obj.x : t.x, tz = t.obj ? t.obj.z : t.z; if (Number.isFinite(tx) && tx < 3000) add('obj', 'The job: ' + (t.name || 'objective'), { x: tx, z: tz }, dn(tx, tz)); }
  const E = G.economy, safes = ['safe1', 'safe2', 'safe3', 'safe4'].filter((id) => E && E.owns && E.owns(id));
  if (safes.length) add('safe', 'Safehouse', nearestPoi(safes, x, z));
  add('gun', 'Nearest gun store', nearestPoi(GUNS, x, z));
  add('clothes', 'Nearest clothes shop', nearestPoi(CLOTHES, x, z));
  add('mod', 'Nearest mod shop', nearestPoi(MODS, x, z));
  add('hospital', 'Nearest hospital', nearestPoi(HOSP, x, z));
  return out;
}

const CSS = `
.taxi-ride{position:absolute;left:50%;bottom:calc(16px + var(--safe-b,0px));transform:translateX(-50%);min-width:min(560px,92vw);max-width:94vw;background:rgba(11,13,17,.86);border:1px solid rgba(255,210,61,.35);border-radius:12px;padding:10px 14px 11px;font:600 14px/1.25 var(--body,system-ui);color:#e8ecf2;display:none;z-index:6;box-shadow:0 6px 24px rgba(0,0,0,.45)}
.taxi-ride.on{display:block}
.taxi-ride .tr-h{display:flex;align-items:baseline;gap:10px;margin-bottom:6px}
.taxi-ride .tr-h b{color:#ffd23d;font:700 13px var(--head,system-ui);letter-spacing:.08em}
.taxi-ride .tr-h span{flex:1;color:#cfd6df;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.taxi-ride .tr-h em{font-style:normal;color:#9fe38a;font:700 18px var(--head,system-ui)}
.taxi-ride .tr-o{display:flex;flex-wrap:wrap;gap:8px}
.taxi-ride .tr-o button{all:unset;cursor:pointer;display:flex;align-items:center;gap:6px;padding:5px 10px;border-radius:8px;background:rgba(255,255,255,.07);font:600 13px var(--body,system-ui);color:#e8ecf2}
.taxi-ride .tr-o button.on{background:rgba(255,210,61,.22);color:#ffd23d}
.taxi-ride .tr-o button.free{background:rgba(111,208,140,.2);color:#9fe38a}
.taxi-ride .tr-o button .gl{height:1.25em;width:auto}
.taxi-ride .tr-n{margin-top:6px;color:#ffb03d;font-size:13px;min-height:0}
.hud.handheld .taxi-ride,.handheld .taxi-ride{font-size:17px}
`;

export class Taxi {
  constructor() {
    this.call = null; this.ride = null; this.hold = null; this.tap = null; this.stat = { calls: 0, rides: 0, spent: 0, arrivals: [] };
    this.view = 0; this.orbit = 0; this.pitchO = 0; this.cam = null;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const ui = document.getElementById('ui');
    this.panel = el('div', 'taxi-ride', '<div class="tr-h"><b>VALENCIA CAB CO.</b><span></span><em></em></div><div class="tr-o"></div><div class="tr-n"></div>', ui);
    this.panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.btn = {};
    for (const [id, label] of [['hurry', 'Hurry'], ['skip', 'Skip trip'], ['stop', 'Stop here'], ['view', 'Camera']]) { const b = el('button', '', '', this.panel.querySelector('.tr-o')); b.type = 'button'; b.dataset.k = id; b.onclick = (e) => { e.stopPropagation(); this._act(id); }; this.btn[id] = b; void label; }
    window.addEventListener('soc-device', () => { this._panelKey = ''; });
    G.taxiDebug = { kerbNear, inView, places, fareFor, skipFor };
  }

  // ================================================================ can a cab come?
  why(boarding = false) {
    const P = G.player, ms = G.missions, ctx = ms && ms.ctx;
    if (!P || P.dead) return 'Not now.';
    if (G.mode !== 'play') return 'Not now.';
    if (G.police && G.police.level > 0) return 'No cab will stop for you with the police after you. Lose them first.';
    if (ms && ms.active && (ms.active.noTaxi || (ctx && (ctx.noTaxi || ctx.cineOn)) || ms.active.id === 'taxi')) return 'Not during this job.';
    if (!boarding && P.inVehicle) return 'You\'re already in a vehicle. Get out first, then call.';
    if (!boarding && P.interior && !P.interior.inworld) return 'Step outside to call a cab.';
    if (!boarding) { const k = kerbNear(P.x, P.z); if (!k || k.dist > (P.interior ? 30 : 60)) return 'No road near you for a cab to pull up. Get closer to a street.'; }
    return null;
  }

  // ================================================================ the phone: Taxi tab
  renderPhone(L) {
    const P = G.player, c = this.call, r = this.ride;
    const row = (icon, title, sub, lines = []) => { const d = el('div', 'ph-row', `<i>${icon}</i><div><b></b><small></small>${lines.map(() => '<p></p>').join('')}<div class="ph-act"></div></div>`, L); d.querySelector('b').textContent = title; d.querySelector('small').textContent = sub; lines.forEach((t, k) => { d.querySelectorAll('p')[k].textContent = t; }); return d.querySelector('.ph-act'); };
    const btn = (act, label, fn, dis = false) => { const b = el('button', '', '', act); b.type = 'button'; b.textContent = label; b.disabled = dis; b.onclick = (e) => { e.stopPropagation(); fn(); if (G.hud) G.hud._renderPhone(); }; return b; };
    const svg = '<svg viewBox="0 0 24 24" style="width:1em;height:1em"><path fill="currentColor" d="M9.6 3.4H14.4V5.6H9.6ZM6.3 6.6H17.7L20.4 11.2Q22.6 11.6 22.6 13.4V17.2H20.2A2.4 2.4 0 0 0 15.4 17.2H8.6A2.4 2.4 0 0 0 3.8 17.2H1.4V13.4Q1.4 11.6 3.6 11.2Z"/></svg>';
    if (r) { const a = row(svg, CO, 'You\'re riding · ' + (r.dest ? r.dest.label : 'choosing'), [r.dest ? `${fmtD(this._left())} to go · ${fmtMoney(this._fareNow())} on the meter` : '']); void a; }
    else if (c) {
      const v = c.v, d = v && !v.removed ? dist2(v.x, v.z, P.x, P.z) : 0;
      const a = row(svg, CO, c.state === 'wait' ? 'Your cab is at the kerb' : 'A cab is on its way', [c.state === 'wait' ? `Waiting ${Math.max(0, Math.ceil(WAIT - c.wait))} s · hold ${GL.fmt('[[action]]').replace(/<[^>]+>/g, '') || 'the enter button'} by the back door` : `${fmtD(d)} away · ${c.street || ''}`]);
      btn(a, 'Cancel the cab', () => this.cancel('You cancelled the cab.'));
    } else {
      const why = this.why();
      const a = row(svg, CO, 'Cabs across Port Valencia, day and night', [why || 'A cab pulls up at the nearest kerb. Pay the fare when you get there.']);
      btn(a, 'Call a cab', () => this.callCab(), !!why);
    }
    // places: set the GPS (pad and touch friendly)
    el('div', 'ph-empty', 'PLACES · set your GPS, or tell the driver once you\'re in', L).style.cssText = 'padding:8px 10px 2px;text-align:left;font-size:.8em;letter-spacing:.06em';
    for (const p of places()) {
      if (p.id === 'way' || p.id === 'obj') continue; const d = dist2(p.x, p.z, P.x, P.z);
      const a = row(p.id === 'gun' ? '<svg viewBox="0 0 24 24" style="width:1em;height:1em"><path fill="#ffb03d" d="M2.2 6.6H21.6V10.9H13.6Q13.5 14 10.5 13.8L9.1 19.4H4.3L6.1 10.9H2.2Z"/></svg>' : '◎', p.label, `${p.sub} · ${fmtD(d)}`);
      btn(a, 'Set GPS', () => { G.hud.setWaypoint(p.x, p.z); G.hud.pickupText('GPS: ' + p.label.toLowerCase()); if (G.audio) G.audio.play('select', 0.4); });
    }
  }

  // ================================================================ calling a cab
  callCab() {
    const why = this.why(); if (why) { G.hud.help(why, 4); return false; }
    if (this.call) return true;
    const P = G.player, k = kerbFree(kerbNear(P.x, P.z)); if (!k) return false;
    const c = { state: 'spawn', t: 0, tries: 0, kerb: k, kerbRaw: kerbNear(P.x, P.z), street: k.street, wait: 0, from: { x: P.x, z: P.z }, v: null, drv: null, ped: null, blip: null, plan: 0, best: Infinity, still: 0 };
    this.call = c; this.stat.calls++;
    G.hud.notify(CO, `"Cab's on its way to ${k.street || 'you'}. Look for the yellow light."`, 'phone', 6);
    if (G.audio) G.audio.play('phone', 0.35);
    return true;
  }
  cancel(msg = null, keep = false) {
    const c = this.call; if (!c) return; this.call = null;
    if (c.blip) G.markers.removeBlip(c.blip);
    if (c.v && !c.v.removed && !keep) this._release(c.v, c.drv, c.ped);
    if (msg) G.hud.help(msg, 4);
  }
  // a cab out of sight, a couple of hundred metres of road away, in a lane heading somewhere useful
  _spawn(c) {
    const P = G.player, k = c.kerb, i0 = Math.round(k.x / M.PITCH), j0 = Math.round(k.z / M.PITCH), cands = [];
    for (let i = i0 - 4; i <= i0 + 4; i++) for (let j = j0 - 4; j <= j0 + 4; j++) {
      const n = M.getNode(i, j); if (!n) continue; const dd = Math.hypot(n.x - k.x, n.z - k.z); if (dd < 120 || dd > 300) continue;
      for (let dir = 0; dir < 4; dir++) { const l = n.links[dir]; if (!l) continue; const B = M.nodes.get(l.to); if (!B) continue; const mx = (n.x + B.x) / 2, mz = (n.z + B.z) / 2; if (B.j > 18 && n.j > 18 && Math.abs(mx - M.BRIDGE_X) < 30) continue; cands.push({ n, dir, mx, mz, d: dd, toward: Math.hypot(B.x - k.x, B.z - k.z) < dd }); }
    }
    cands.sort((a, b) => (a.toward ? 0 : 60) + Math.abs(a.d - 190) - ((b.toward ? 0 : 60) + Math.abs(b.d - 190)));
    for (const q of cands.slice(0, 14)) {
      if (dist2(q.mx, q.mz, P.x, P.z) < 110) continue;
      if (inView(q.mx, M.groundHeight(q.mx, q.mz), q.mz, 420)) continue;
      const d = M.DIRS[q.dir], fx = d.x, fz = d.z, pts = laneRouteBetween(q.mx, q.mz, k.ax, k.az, { fx, fz }); if (!pts) continue;
      const len = polyLen(pts); if (len > 520) continue;
      const v = G.traffic.spawnCruiser('cabbie', q.n, q.dir, 0.5, 0, { owner: 'traffic', persist: true }); if (!v) continue;
      if (inView(v.x, v.y, v.z, 420)) { G.vehicles.removeVehicle(v); continue; } // (a last look: the lane point, not the midline)
      const drv = v.ai, ped = G.traffic.addDriverPed(v, 'civ', { persist: true }); ped.cabbie = true;
      v.taxiFree = false; v.cab = 'called'; v.persist = true; v.lights = true;
      c.v = v; c.drv = drv; c.ped = ped; c.len0 = len; c.spawnD = dist2(v.x, v.z, P.x, P.z);
      if (!this._route(drv, k, SPEED)) { this._release(v, drv, ped, true); c.v = null; continue; }
      c.blip = G.markers.addBlip({ obj: v, type: 'taxi', name: 'Your taxi', glyph: '@taxi', color: '#ffd23d' });
      c.state = 'coming'; c.t = 0; return true;
    }
    return false;
  }
  // drive to a kerb: the approach point in the outer lane, then in to the kerb
  _route(drv, k, speed) {
    if (!drv || drv.released || !k) return false;
    drv.haltT = 0; drv.ignoreTraffic = false;
    if (!drv.driveTo(k.ax, k.az, speed)) return false;
    drv.wps.push({ x: k.ax + k.dx * 4, z: k.az + k.dz * 4, v: 9 }, { x: k.x - k.dx * 2.5, z: k.z - k.dz * 2.5, v: 5 }, { x: k.x, z: k.z, v: 3 });
    drv.dest = { x: k.ax, z: k.az }; drv.routeSpeed = speed; drv.onArrive = null;
    return true;
  }
  _release(v, drv, ped, remove = false) {
    if (!v || v.removed) return;
    v.hazard = false; v.cab = null; v.taxiFree = true;
    if (remove || dist2(v.x, v.z, G.player.x, G.player.z) > 200) { if (drv) drv.release(); if (ped && !ped.removed) G.peds.remove(ped); G.vehicles.removeVehicle(v); return; }
    v.persist = false; if (ped && !ped.removed) ped.persist = false;
    if (drv && !drv.released && v.driver && v.driver !== 'player') { drv.mode = 'cruise'; drv.haltT = 0; drv.maxSpeed = null; drv.wps.length = 0; drv.onArrive = null; drv.ignoreTraffic = false; drv.planFrom = null; if (!drv.rejoin()) { const n = M.nearestNode(v.x, v.z); let dir = 0; for (let q = 0; q < 4; q++) if (n.links[q]) { dir = q; break; } drv.startOn(n, dir, 0); } drv.indT = 2; drv.indDir = -1; }
  }
  _callTick(dt) {
    const c = this.call, P = G.player; c.t += dt;
    if (c.state === 'spawn') { if (c.t > 0.25 * c.tries) { c.tries++; if (!this._spawn(c) && c.tries > 30) this.cancel('"Sorry, nobody\'s free near you right now. Try again in a minute." — Valencia Cab Co.'); } return; }
    const v = c.v, drv = c.drv, ped = c.ped;
    // it is all off: the cab is wrecked, the driver is dead or running, or you are wanted
    if (!v || v.removed || v.dead || v.exploded || !ped || ped.dead || ped.removed || v.driver !== ped || (drv && (drv.released || drv.bailed || drv.out))) { this.cancel('Your cab isn\'t coming. Call another.', true); if (v && !v.removed) v.cab = null; return; }
    if (G.police && G.police.level > 0) { this.cancel('"Dispatch here. Driver says there are cops all over your street. Call when it\'s quiet." — Valencia Cab Co.'); return; }
    if (G.missions && G.missions.active && (G.missions.active.noTaxi || (G.missions.ctx && G.missions.ctx.noTaxi))) { this.cancel(null); return; }
    if (P.inVehicle) { this.cancel('You took another ride. The cab was cancelled.'); return; }
    let k = c.kerb, dk = Math.hypot(v.x - k.x, v.z - k.z);
    if (c.state === 'coming' && dk < 90 && !c.rechecked && c.kerbRaw) { c.rechecked = true; const k2 = kerbFree(c.kerbRaw); if (k2.x !== k.x || k2.z !== k.z) { c.kerb = k = k2; this._route(drv, k2, SPEED); dk = Math.hypot(v.x - k.x, v.z - k.z); } }
    if (c.state === 'coming') {
      // you walked off: the driver follows you to a new kerb
      c.plan -= dt; if (c.plan <= 0) { c.plan = 3; const dp = Math.hypot(P.x - k.x, P.z - k.z); if (dp > 45) { const k1 = kerbNear(P.x, P.z), k2 = kerbFree(k1); if (k2 && k2.dist < 60) { c.kerbRaw = k1; c.rechecked = false; c.kerb = k2; c.street = k2.street; this._route(drv, k2, SPEED); } } }
      if (dk < c.best - 1) { c.best = dk; c.still = 0; } else c.still += dt;
      if (c.still > 18) { c.still = 0; c.best = Infinity; c.replans = (c.replans || 0) + 1; this._route(drv, c.kerb, SPEED); drv.ignoreTraffic = true; c.pushAt = dk; } // lost or blocked: plan again, and go round whatever is in the way
      // still nowhere after that, and nobody is looking at it: this cab goes back to the traffic, another one comes
      if (c.replans >= 2 && !inView(v.x, v.y, v.z, 420) && (c.respawns || 0) < 3) { const keep = { ...c }; this._release(v, drv, ped); c.v = null; c.drv = null; c.ped = null; if (c.blip) { G.markers.removeBlip(c.blip); c.blip = null; } c.state = 'spawn'; c.tries = 0; c.tAll = (keep.tAll || 0) + keep.t; c.t = 0; c.replans = 0; c.best = Infinity; c.still = 0; c.respawns = (keep.respawns || 0) + 1; this.stat.respawns = (this.stat.respawns || 0) + 1; return; }
      if (c.pushAt != null && dk < c.pushAt - 30) { c.pushAt = null; drv.ignoreTraffic = false; }
      c.slow = v.speed < 0.5 && dk < 22 ? (c.slow || 0) + dt : 0;
      if (c.slow > 4 && dk > 4.5 && !c.refree) { c.refree = true; c.slow = 0; const k3 = kerbFree({ ...c.kerb }); if (k3.x !== c.kerb.x || k3.z !== c.kerb.z) { c.kerb = k3; this._route(drv, k3, SPEED); } }
      if ((dk < 8 && v.speed < 1.2) || (drv.wps.length === 0 && dk < 14 && v.speed < 2.5) || c.slow > 6) {
        c.state = 'wait'; c.wait = 0; drv.halt(1e9); v.hazard = true; const tt = c.t + (c.tAll || 0); this.stat.arrivals.push(+tt.toFixed(1)); c.arriveT = tt;
        if (G.audio) G.audio.horn(v); c.honk = 1.2;
        G.hud.help({ kbm: 'Your taxi is here. Hold [[action]] by the back door to get in.', pad: 'Your taxi is here. Hold [[action]] by the back door to get in.', touch: 'Your taxi is here. Hold the ENTER button by the back door.' }, 6);
      }
      if (c.t + (c.tAll || 0) > 180) this.cancel('"Driver can\'t find you, sorry. Call again." — Valencia Cab Co.');
      return;
    }
    if (c.state === 'wait') {
      c.wait += dt; drv.halt(1e9);
      if (c.honk > 0) { c.honk -= dt; if (c.honk <= 0 && G.audio) G.audio.horn(v); }
      if (c.wait > WAIT) { this.cancel('The cab gave up waiting and drove off.'); }
    }
  }

  // ================================================================ boarding: hold to ride, tap twice to take the car
  // player.js asks this when the enter button is pressed next to a vehicle: true = the cab's ours, don't carjack it
  claimsEnter(v) {
    if (!this.isCabbie(v)) return false;
    this.hold = { v, t: 0, side: G.player._vside || 1 }; return true; // a hold rides, a quick double tap takes the cab (_holdTick)
  }
  // the context prompt next to a cab (hud.js): hold to ride in the back, tap twice to take it
  prompt(v, K) { if (!this.isCabbie(v)) return null; const g = K('action'); return `Hold ${g} Ride in the back · double-tap ${g} Take the cab`; }
  // any cab with a cabbie at the wheel: a tap never takes it (even when he's spooked); a hold asks for a ride
  isCabbie(v) { const d = v && v.driver; return !!(v && !v.removed && !v.dead && v.type === 'cabbie' && d && d !== 'player' && !d.dead && !d.removed && v.owner !== 'police' && v.owner !== 'mission' && !v.mission && !this.ride); }
  isCab(v) { const d = v && v.driver; return !!(v && !v.removed && !v.dead && v.type === 'cabbie' && d && d !== 'player' && !d.dead && !d.removed && v.owner !== 'police' && v.owner !== 'mission' && !v.mission && (!v.ai || (!v.ai.out && !v.ai.bailed && v.ai.panicT <= 0)) && !this.ride); }
  _holdTick(dt) {
    const h = this.hold, P = G.player, inp = G.input, v = h.v;
    if (!this.isCabbie(v) || P.inVehicle || P.dead || Math.hypot(v.x - P.x, v.z - P.z) > v.hl + 4) { this.hold = null; return; }
    if (v.ai && v.ai.halt && v.ai.haltT < 2) v.ai.halt(2);
    if (inp.down('action')) {
      h.t += dt; G.hud.help(`Getting in the back… <b>${'▮'.repeat(Math.min(6, Math.ceil(h.t / 0.07)))}</b>`, 0.4);
      if (h.t >= 0.42) { this.hold = null; if (this.isCab(v)) this.board(v); else { G.hud.help(G.police && G.police.level > 0 ? 'No cab will take you with the police after you.' : 'The driver is too spooked to stop for anyone.', 3); this.tap = { v, t: G.time }; } }
      return;
    }
    // a tap: the second of two quick taps takes the cab, the way any car is taken
    this.hold = null;
    if (this.tap && this.tap.v === v && G.time - this.tap.t < 0.75) { this.tap = null; if (v.cab === 'called' && this.call && this.call.v === v) this.cancel(null, true); P._vside = h.side; P.leaveCover && P.leaveCover(); P.startEnter(v); return; }
    this.tap = { v, t: G.time };
    G.hud.help({ kbm: '<b>Hold</b> [[action]] to ride in the back · tap it twice to take the cab.', pad: '<b>Hold</b> [[action]] to ride in the back · tap it twice to take the cab.', touch: '<b>Hold</b> ENTER to ride in the back · tap twice to take the cab.' }, 4);
  }
  board(v) {
    const why = this.why(true); if (why) { G.hud.help(why, 4); if (v.driver && v.driver.say && G.police && G.police.level > 0) v.driver.say('rage', true); return false; }
    const P = G.player, c = this.call, called = !!(c && c.v === v);
    const drv = v.ai, ped = v.driver; if (!drv || !ped || ped === 'player') return false;
    if (c && !called) this.cancel(null); // you took a different cab
    if (c && called) { if (c.blip) G.markers.removeBlip(c.blip); this.call = null; }
    drv.halt(1e9); v.hazard = false; v.taxiFree = false; v.cab = 'ride'; v.persist = true; ped.persist = true; drv.fare = null;
    const seat = { ch: P.ch, seat: 2, isPlayer: true, get dead() { return P.dead; }, get x() { return P.x; }, get z() { return P.z; }, get y() { return P.y; }, damage: (a, b, k) => P.damage(a, b, k) };
    this.ride = { v, drv, ped, seat, dest: null, t: 0, cov: 0, px: v.x, pz: v.z, hurry: false, hurryPaid: 0, skipFree: false, best: Infinity, still: 0, mission0: !!(G.missions && G.missions.active), state: 'menu', kerb: null };
    P.riding = this; P.controlLocked = true; P.aiming = false; P.vx = P.vz = 0; P.ch.visible = false; v.passengers.push(seat);
    if (G.audio) { G.audio.play('door', 0.55); G.audio.setMusic('radio'); }
    this.view = 0; this.orbit = 0; this.pitchO = 0; this.cam = null; this.stat.rides++;
    this._place(); this._camera(0, true);
    if (G.activities && G.activities.onEnterVehicle) { /* the radio name card */ try { if (G.hud && G.audio && G.settings.radio && G.audio.station < 4) G.hud.radioName(G.audio.ready ? ['VALENCIA FM 98.1', 'NARROWS 88.3', 'ELYSIUM 104.5', 'MIDNIGHT BAY 91.9'][G.audio.station] : '', G.audio.trackName()); } catch (e) { /* ignore */ } }
    setTimeout(() => this._ask(), 350);
    return true;
  }

  // ================================================================ where to?
  async _ask() {
    const r = this.ride; if (!r || r.state !== 'menu') return;
    const P = G.player, v = r.v, list = places(v.x, v.z), opts = [], quotes = [];
    for (const p of list) {
      const k = kerbNear(p.x, p.z), pts = k ? laneRouteBetween(v.x, v.z, k.ax, k.az, { fx: Math.sin(v.yaw), fz: Math.cos(v.yaw) }) : null, len = pts ? polyLen(pts) + 12 : Math.hypot(p.x - v.x, p.z - v.z) * 1.3, fare = fareFor(len), mins = Math.max(1, Math.round(len / 11 / 60));
      quotes.push({ p, k, len, fare });
      const poor = fare > P.money, near = len < 60;
      opts.push({ label: `${p.label} — ${fmtMoney(fare)}`, hint: near ? 'You\'re already here' : poor ? `Fare ${fmtMoney(fare)} · you have ${fmtMoney(P.money)}` : `${p.sub} · ${fmtD(len)} · about ${mins} min`, disabled: poor || near || !k });
    }
    opts.push({ label: 'Choose a place on the map…', hint: 'Set a waypoint on the map, then close it' });
    opts.push({ label: 'Never mind — get out', hint: 'No charge' });
    const sub = `Flag fall ${fmtMoney(fareFor(0))} plus the distance. You have <b>${fmtMoney(P.money)}</b>.`;
    const i = await G.shops.ui.menu(`${CO} · WHERE TO?`, sub, opts);
    if (this.ride !== r) return;
    P.controlLocked = true;
    if (i >= 0 && i < quotes.length) { this._go(quotes[i]); return; }
    if (i === quotes.length) { // the map: pick a waypoint and close it
      G.hud.setWaypoint(null); r.mapPick = true; G.menus.pause('map'); G.hud.help('Pick a place on the map for the driver, then close the map.', 5);
      const t0 = G.time; const wait = () => { if (this.ride !== r) return; if (G.menus && G.menus.open) { setTimeout(wait, 200); return; } r.mapPick = false; if (G.hud.waypoint) { const w = G.hud.waypoint, k = kerbNear(w.x, w.z), pts = k ? laneRouteBetween(v.x, v.z, k.ax, k.az, { fx: Math.sin(v.yaw), fz: Math.cos(v.yaw) }) : null, len = pts ? polyLen(pts) + 12 : Math.hypot(w.x - v.x, w.z - v.z) * 1.3; const q = { p: { id: 'map', label: 'Your waypoint', sub: M.streetAt(w.x, w.z), x: w.x, z: w.z }, k, len, fare: fareFor(len) }; if (!k || q.fare > G.player.money) { G.hud.help(!k ? 'The driver can\'t get there.' : `That's ${fmtMoney(q.fare)}. You have ${fmtMoney(G.player.money)}.`, 4); this._ask(); return; } this._go(q); } else this._ask(); void t0; };
      setTimeout(wait, 400); return;
    }
    this.end('never');
  }
  _go(q) {
    const r = this.ride; if (!r) return;
    r.dest = q.p; r.kerbRaw = q.k; r.kerb = kerbFree(q.k); r.len0 = q.len; r.quote = q.fare; r.state = 'go'; r.t = 0; r.cov = 0; r.px = r.v.x; r.pz = r.v.z; r.best = Infinity; r.still = 0;
    if (!this._route(r.drv, r.kerb, SPEED)) { r.skipFree = true; G.hud.help('The driver can\'t find a way there. You can skip the trip for the fare alone.', 5); }
    r.drv.indT = 2; r.drv.indDir = 1;
    if (r.ped && r.ped.say) r.ped.say('clerkGreet', true); // "Be right with you." / "How you doing today?"
    this._panelKey = '';
  }

  // ================================================================ the ride
  _left() { const r = this.ride; if (!r || !r.kerb) return 0; const d = r.drv; try { return d && d.wps && d.wps.length ? d._distToEnd() : Math.hypot(r.v.x - r.kerb.x, r.v.z - r.kerb.z); } catch (e) { return 0; } }
  _fareNow() { const r = this.ride; if (!r) return 0; return Math.min(r.quote || 0, fareFor(r.cov)) + (r.hurryPaid || 0); }
  _act(id) {
    const r = this.ride; if (!r || r.state !== 'go') { if (id === 'view') this._cycle(); return; }
    const P = G.player;
    if (id === 'view') { this._cycle(); return; }
    if (id === 'hurry') {
      if (r.hurry) { r.hurry = false; r.drv.ignoreTraffic = false; r.drv.maxSpeed = SPEED; r.drv.routeSpeed = SPEED; if (G.audio) G.audio.play('click', 0.4); this._panelKey = ''; return; }
      const fee = hurryFor(r.len0); if (!r.hurryPaid && fee > P.money - (r.quote || 0)) { G.hud.help(`Hurrying costs ${fmtMoney(fee)} on top of the fare.`, 3); return; }
      r.hurry = true; if (!r.hurryPaid) r.hurryPaid = fee; r.drv.ignoreTraffic = true; r.drv.maxSpeed = HURRY; r.drv.routeSpeed = HURRY; r.drv.aMax = Math.max(r.drv.aMax, 3.2);
      if (r.ped && r.ped.say) r.ped.say('honk', true); if (G.audio) G.audio.horn(r.v);
      this._panelKey = ''; return;
    }
    if (id === 'skip') {
      const left = this._left(), price = r.skipFree ? (r.quote || 0) + (r.hurryPaid || 0) : skipFor(r.len0) + (r.hurryPaid || 0);
      if (price > P.money) { G.hud.help(`Skipping costs ${fmtMoney(price)}. You have ${fmtMoney(P.money)}.`, 3); return; }
      this._skip(left, price); return;
    }
    if (id === 'stop') { this._stopHere(); }
  }
  _cycle() { this.view = (this.view + 1) % 3; this.cam = null; if (G.hud && G.hud.flashLabel) G.hud.flashLabel(['CHASE', 'BACK SEAT', 'LOW ANGLE'][this.view]); if (G.audio) G.audio.play('click', 0.3); }
  // fade out, the kerb at the far end, the clock moves on by the time the trip would have taken
  _skip(left, price) {
    const r = this.ride, P = G.player; if (!r || r.skipping) return; r.skipping = true; this.stat.skips = (this.stat.skips || 0) + 1;
    G.hud.fade(1, 0.45, () => {
      if (this.ride !== r) { G.hud.fade(0, 0.5); return; }
      const k = r.kerb, v = r.v;
      if (k && !v.removed) {
        v.x = k.x; v.z = k.z; v.y = M.groundHeight(k.x, k.z); v.yaw = k.yaw; v.vx = v.vz = 0; v.vf = 0; if (v.vy !== undefined) v.vy = 0; v.pitch = 0; v.roll = 0; v.wake && v.wake();
        r.drv.wps.length = 0; r.drv.halt(1e9); r.drv.onArrive = null;
        const secs = left / 10.5 + 20, sky = G.sky; if (sky) { let h = sky.hour + secs * (sky.timeScale || 1 / 60); if (h >= 24) { h -= 24; sky.dayCount++; if (G.economy && G.economy.onNewDay) try { G.economy.onNewDay(); } catch (e) { console.error(e); } } sky.setTime(h); }
        r.cov = r.len0; r.skipped = true;
        if (G.peds && G.peds.clearAround) { /* a fresh street */ }
      }
      this._place(); this.cam = null; this._camera(0.016, true);
      setTimeout(() => { if (this.ride === r) this._arrive(price); G.hud.fade(0, 0.6); }, 650);
    });
  }
  _stopHere() {
    const r = this.ride; if (!r) return;
    const fare = Math.min(r.quote || 0, fareFor(r.cov)) + (r.hurryPaid || 0);
    r.state = 'stopping'; r.stopFare = fare; r.drv.halt(1e9); r.drv.wps.length = 0; G.hud.help('The driver pulls over.', 2);
  }
  _arrive(fare) {
    const r = this.ride; if (!r) return; const P = G.player, pay = Math.max(0, Math.min(P.money, Math.round(fare)));
    if (pay > 0) { G.economy.spend(pay); this.stat.spent += pay; }
    this.stat.last = { fare: pay, dest: r.dest ? r.dest.id : null, x: r.v.x, z: r.v.z, kx: r.kerb ? r.kerb.x : null, kz: r.kerb ? r.kerb.z : null, tx: r.dest ? r.dest.x : null, tz: r.dest ? r.dest.z : null, hurry: !!r.hurryPaid, skipped: !!r.skipped, t: +r.t.toFixed(1), quote: r.quote };
    G.hud.toast(CO, `Fare ${fmtMoney(pay)}${r.hurryPaid ? ' · hurried' : ''}${r.skipped ? ' · trip skipped' : ''}`, '#ffd23d', 3);
    if (r.ped && r.ped.say && !r.ped.dead) r.ped.say('clerkThanks', true); // "Have a good one."
    this.end('arrived');
  }
  // out of the back (kerb side), the cab pulls away
  end(why = 'done') {
    const r = this.ride; if (!r) return; this.ride = null; const P = G.player, v = r.v;
    const i = v.passengers.indexOf(r.seat); if (i >= 0) v.passengers.splice(i, 1);
    P.riding = null; P.ch.visible = true; P.controlLocked = false;
    if (G.shops && G.shops.ui && G.shops.ui.open && !r.mapPick) G.shops.ui.close();
    if (!v.removed && !P.dead) {
      let x = 0, z = 0, ok = false;
      for (const s of [-1, 1]) { v.local(s * (v.hw + 0.8), -0.75, _d); if (!G.col.pointBlocked(_d.x, _d.z, 0.35, v.y + 0.4, v.y + 1.6) && M.groundHeight(_d.x, _d.z) > M.WATER_Y - 0.5) { x = _d.x; z = _d.z; ok = true; break; } }
      if (!ok) { x = v.x - Math.sin(v.yaw) * (v.hl + 1); z = v.z - Math.cos(v.yaw) * (v.hl + 1); }
      P.teleport(x, z, v.yaw);
    } else if (!P.dead) { P.teleport(P.x, P.z, P.yaw); }
    if (G.cam && !(G.missions && G.missions.ctx && G.missions.ctx.cineOn) && G.mode !== 'cutscene') { G.cam.endCine(); G.cam.snapBehind(P.yaw); } // (a mission's own shot is left alone)
    if (G.audio && !P.inVehicle && !P.interior) G.audio.setMusic('off');
    if (G.audio && why !== 'never') G.audio.play('door', 0.5);
    this.panel.classList.remove('on');
    this.stat.endWhy = why;
    const thrown = why === 'wanted' || why === 'attacked';
    if (!v.removed && !v.dead) { if (thrown) { r.drv.haltT = 0; this._release(v, r.drv, r.ped); if (r.drv && !r.drv.released) r.drv.panic(10); } else setTimeout(() => this._release(v, r.drv, r.ped), why === 'never' ? 1200 : 1800); }
    else if (r.ped && !r.ped.removed) r.ped.persist = false;
  }
  _rideTick(dt) {
    const r = this.ride, P = G.player, v = r.v; r.t += dt;
    P.controlLocked = true; P.ch.visible = false;
    // it's over: dead, wrecked, the driver's gone, the police, a mission
    if (P.dead) { this.end('dead'); return; }
    if (v.removed || v.dead || v.exploded || v.health < v.maxHealth * 0.15 || v.burning > 0.3 || v.inWater) { G.hud.help('The cab is wrecked. Get clear!', 4); this.end('wrecked'); return; }
    const ped = r.ped; if (!ped || ped.dead || ped.removed || v.driver !== ped) { this.end('driver'); return; }
    if (G.police && G.police.level > 0) { if (ped.say) ped.say('rage', true); G.hud.help('The driver throws you out: <b>no cops in his cab</b>.', 4); this.end('wanted'); return; }
    const ms = G.missions; if (ms && ms.active && (!r.mission0 || ms.active.noTaxi || (ms.ctx && (ms.ctx.noTaxi || ms.ctx.cineOn)))) { if (r.state === 'go' && !r.skipping) { const f = Math.min(r.quote || 0, fareFor(r.cov)); this.stat.missionEnd = true; if (f > 0 && P.money >= f) G.economy.spend(f); } this.end('mission'); return; }
    this._place();
    // the meter
    const dm = Math.hypot(v.x - r.px, v.z - r.pz); if (dm < 30) r.cov += dm; r.px = v.x; r.pz = v.z;
    if (r.state === 'menu') { r.drv.halt(1e9); this._panel(); return; }
    if (r.state === 'stopping') { r.drv.halt(1e9); if (v.speed < 0.8) this._arrive(r.stopFare); this._panel(); return; }
    if (r.state !== 'go' || r.skipping) { this._panel(); return; }
    // progress: a cab that cannot get on offers the skip for the fare alone
    const left = this._left(); if (left < r.best - 2) { r.best = left; r.still = 0; } else r.still += dt;
    if (r.still > 14 && r.still - dt <= 14) { this._route(r.drv, r.kerb, r.hurry ? HURRY : SPEED); r.drv.ignoreTraffic = true; r.pushAt = left; } // plan again first, going round whatever blocks the way
    if (r.pushAt != null && left < r.pushAt - 30) { r.pushAt = null; if (!r.hurry) r.drv.ignoreTraffic = false; } // clear of it: back to the rules
    if (r.still > 26 && !r.skipFree) { r.skipFree = true; G.hud.help('The driver is stuck. <b>Skip the trip</b> for the fare alone, no extra.', 5); this._panelKey = ''; if (ped.say) ped.say('honk', true); }
    if (r.hurry) { r.drv.ignoreTraffic = true; r.drv.maxSpeed = HURRY; }
    let k = r.kerb, dk = Math.hypot(v.x - k.x, v.z - k.z);
    if (dk < 90 && !r.rechecked && r.kerbRaw) { r.rechecked = true; const k2 = kerbFree(r.kerbRaw); if (k2.x !== k.x || k2.z !== k.z) { r.kerb = k = k2; this._route(r.drv, k2, r.hurry ? HURRY : SPEED); dk = Math.hypot(v.x - k.x, v.z - k.z); } } // parked cars at the far end come into being as you get near
    r.slow = v.speed < 0.5 && dk < 22 ? (r.slow || 0) + dt : 0;
    if ((dk < 7 && v.speed < 1.2) || (r.drv.wps.length === 0 && dk < 15 && v.speed < 1.5) || r.slow > 6) { r.drv.halt(1e9); this._arrive(r.quote + (r.hurryPaid || 0)); return; }
    if (r.drv.wps.length === 0 && dk >= 15) this._route(r.drv, k, r.hurry ? HURRY : SPEED);
    // input: hurry, skip, stop here, the camera (keys, pad, or the panel's buttons)
    const inp = G.input, free = !(G.hud && G.hud.phoneOpen) && !(G.menus && G.menus.open) && !(G.shops && G.shops.ui && G.shops.ui.open);
    if (free) {
      const k1 = inp.hitKeys, pad = (i) => inp.rawHit && inp.rawHit(i);
      if (k1.has('KeyH') || pad(2)) this._act('hurry');
      else if (k1.has('Space') || k1.has('Enter') || pad(0)) this._act('skip');
      else if (inp.hit('action')) this._act('stop');
    }
    this._panel();
  }
  _panel() {
    const r = this.ride, on = !!r && !(G.hud && (G.hud.cinema || !G.hud.visible)) && !(G.menus && G.menus.open);
    this.panel.classList.toggle('on', on && !(G.shops && G.shops.ui && G.shops.ui.open)); if (!on) return;
    const go = r.state === 'go' && !r.skipping, left = go ? this._left() : 0, skip = r.skipFree ? (r.quote || 0) + (r.hurryPaid || 0) : skipFor(r.len0 || 0) + (r.hurryPaid || 0);
    const key = [r.state, r.dest ? r.dest.label : '', Math.round(left / 50), this._fareNow(), r.hurry, r.skipFree, G.input.lastDevice, this.view].join('|'); if (key === this._panelKey) return; this._panelKey = key;
    const h = this.panel.querySelector('.tr-h span'); h.textContent = r.dest ? `to ${r.dest.label.replace(/^Nearest /, 'the ')} · ${fmtD(left)}` : r.state === 'stopping' ? 'Pulling over…' : 'Where to?';
    this.panel.querySelector('.tr-h em').textContent = fmtMoney(this._fareNow());
    const B = this.btn, G1 = (t) => GL.fmt(t);
    B.hurry.innerHTML = G1({ kbm: '[[key:KeyH]]', pad: '[[X]]', touch: '' }) + (r.hurry ? ' Hurrying' : ` Hurry +${fmtMoney(hurryFor(r.len0 || 0))}`); B.hurry.classList.toggle('on', r.hurry);
    B.skip.innerHTML = G1({ kbm: '[[key:Space]]', pad: '[[A]]', touch: '' }) + ` Skip trip ${r.skipFree ? '(no extra) ' : ''}${fmtMoney(skip)}`; B.skip.classList.toggle('free', r.skipFree);
    B.stop.innerHTML = G1({ kbm: '[[action]]', pad: '[[action]]', touch: '' }) + ' Stop here';
    B.view.innerHTML = G1({ kbm: '[[camera]]', pad: '[[camera]]', touch: '' }) + ' Camera';
    for (const k of ['hurry', 'skip', 'stop']) B[k].style.display = go ? '' : 'none';
    this.panel.querySelector('.tr-n').textContent = r.state === 'menu' ? 'Pick a destination.' : '';
  }
  // the player rides with the cab: the body sits in the back (character seat pass), the position follows the car
  _place() { const r = this.ride, P = G.player, v = r.v; P.x = v.x; P.z = v.z; P.y = v.y; P.yaw = v.yaw; P.vx = P.vz = P.vy = 0; }
  // the passenger camera: behind the cab (orbit with the look stick), the back seat, or a low front angle from the road side
  _camera(dt, snap = false) {
    const r = this.ride, v = r.v, cam = G.cam, inp = G.input; if (!cam) return;
    if (inp.hit('camera') && !(G.hud && G.hud.phoneOpen) && !(G.shops && G.shops.ui && G.shops.ui.open)) this._cycle();
    inp.look(_look, dt); if (!(G.shops && G.shops.ui && G.shops.ui.open)) { this.orbit -= _look.x * 0.0024 * (G.settings.sens || 1); this.pitchO = clamp(this.pitchO + _look.y * 0.0018 * (G.settings.sens || 1), -0.25, 0.6); }
    if (Math.abs(_look.x) < 0.01) this.orbit = damp(this.orbit, 0, 0.6, dt);
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), y = v.y;
    let px, py, pz, lx, ly, lz, fov = 60;
    if (this.view === 0) { const a = v.yaw + Math.PI + this.orbit, d = 7.6, h = 2.6 + this.pitchO * 5; px = v.x + Math.sin(a) * d; pz = v.z + Math.cos(a) * d; py = y + h; lx = v.x + fx * 2.5; ly = y + 1.1; lz = v.z + fz * 2.5; fov = 58; }
    else if (this.view === 1) { v.local(-0.4, -1.05, _d); px = _d.x; pz = _d.z; py = y + 1.12; const a = v.yaw + this.orbit * 0.6; lx = px + Math.sin(a) * 10; lz = pz + Math.cos(a) * 10; ly = py - 0.35 + this.pitchO * 4; fov = 66; }
    else { v.local(v.hw + 2.1, v.hl + 2.6, _d); px = _d.x; pz = _d.z; py = y + 0.8; lx = v.x - fx * 0.5; ly = y + 1.0; lz = v.z - fz * 0.5; fov = 50; }
    // keep the chase camera out of walls: pull in along the line to the car
    if (this.view !== 1 && G.col && G.col.lineOfSight && !G.col.lineOfSight(v.x, y + 1.6, v.z, px, py, pz)) { for (let t = 0.85; t > 0.25; t -= 0.12) { const qx = v.x + (px - v.x) * t, qz = v.z + (pz - v.z) * t; if (G.col.lineOfSight(v.x, y + 1.6, v.z, qx, py, qz)) { px = qx; pz = qz; break; } } }
    const c = this.cam || (this.cam = { p: new THREE.Vector3(px, py, pz), l: new THREE.Vector3(lx, ly, lz) });
    if (snap || this.view === 1) { c.p.set(px, py, pz); c.l.set(lx, ly, lz); }
    else { const k = 1 - Math.exp(-dt * 7), kl = 1 - Math.exp(-dt * 12); c.p.x += (px - c.p.x) * k; c.p.y += (py - c.p.y) * k; c.p.z += (pz - c.p.z) * k; c.l.x += (lx - c.l.x) * kl; c.l.y += (ly - c.l.y) * kl; c.l.z += (lz - c.l.z) * kl; }
    _v.copy(c.p); _l.copy(c.l); cam.setCine(_v, _l, fov, 0, this.view === 1 ? 0.25 : 0, 0, 0);
  }

  // ================================================================ per frame (after the vehicles, before the camera)
  update(dt) {
    const P = G.player; if (!P) return;
    try {
      if (this.hold) this._holdTick(dt);
      if (this.call) this._callTick(dt);
      if (this.ride) { this._rideTick(dt); if (this.ride) this._camera(dt); }
      else if (this.panel.classList.contains('on')) this.panel.classList.remove('on');
      if (this.ride && P.riding !== this) this.end('lost');
    } catch (e) { console.error(e); if (this.ride) try { this.end('error'); } catch (e2) { /* ignore */ } }
  }
  // a load, a new game, a respawn: nothing carries over
  reset() {
    if (this.ride) { const r = this.ride; this.ride = null; const i = r.v.passengers.indexOf(r.seat); if (i >= 0) r.v.passengers.splice(i, 1); const P = G.player; P.riding = null; P.ch.visible = true; P.controlLocked = false; if (G.cam && G.cam.mode === 'cine') G.cam.endCine(); this.panel.classList.remove('on'); if (!r.v.removed) this._release(r.v, r.drv, r.ped, true); }
    if (this.call) this.cancel(null);
    this.hold = null; this.tap = null;
  }
}
void rand;
