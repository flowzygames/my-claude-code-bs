// Valencia Cab Co.: yellow cabs you can whistle for in the street or call from the phone, and ride in the back of.
//  · Hail: free cabs cruise every district (one is always sent your way while you are on foot). With one in sight a
//    prompt shows; the hail button (H, d-pad down) makes Vincent whistle and wave and the cab pulls over beside him.
//  · Call: the phone's Taxi tab, or Valencia Cab Co. under Calls. A cab is made out of sight a block or two away on a
//    clear approach and drives to the kerb beside you; one that gets held up is pushed through or replaced out of sight.
//  · Board: hold the enter button by the cab (a tap never takes it by accident; tap twice to carjack). Vincent walks to
//    the back door, opens it, sits in the back seat and shuts it.
//  · Where to: places grouped by kind with the fare on each row, or a point picked on the map.
//  · The ride: a meter that counts up, three cameras (chase, cinematic cuts, back seat), the radio, and on-screen
//    buttons for Hurry, Skip trip, Stop here (hold: jump out without paying) and a new destination.
//  · The driver is a person: he greets you, grumbles, refuses a wanted man, panics at a gun, can be robbed or carjacked,
//    and phones the police about a fare dodger.
// Mission scripts opt out with def.noTaxi (or m.noTaxi = true for a while); set pieces and cutscenes refuse on their own.
import * as THREE from 'three';
import { G } from '../g.js';
import * as M from '../world/map.js';
import { POI } from '../world/map.js';
import { laneRouteBetween, inView } from '../entities/traffic.js';
import { clamp, damp, fmtMoney, rand, pick, chance, wrapAngle } from '../util.js';
import { CO, fmtD, buildPanel, drawPanel, destMenu, renderTaxiTab, renderContacts } from './taxiui.js';

const WAIT = 45, WAIT_HAIL = 30; // seconds a cab waits at the kerb
const SPEED = 15, HURRY = 24; // m/s: the speed limit on avenues, and a cabbie paid to hurry
const HAIL_R = 34, HAIL_FAR = 55; // a cab this close and in sight gets the prompt; a whistle carries a little further
const AP = 5, RUN = [0, 6.5, 12, 15], OUT = 9, DOOR = 0.8; // kerb geometry: approach point past the junction, room to swing in, room before the next junction, back door behind the cab's middle
// fares on the game's scale (a pistol is $650, a burger $16): flag fall plus a rate per metre of road
export const fareFor = (m) => Math.round(8 + m * 0.02);
const legFor = (m) => Math.round(m * 0.02);
export const skipFor = (left) => Math.round(15 + left * 0.012); // the extra for skipping what is left of the trip
const hurryFor = (m) => Math.max(4, Math.round(fareFor(m) * 0.5));
const right = (d) => ({ x: -d.z, z: d.x });
const _v = new THREE.Vector3(), _l = new THREE.Vector3(), _look = { x: 0, y: 0 }, _d = { x: 0, z: 0 }, _e = { x: 0, z: 0 };
const polyLen = (p) => { let L = 0; for (let k = 1; k < p.length; k++) L += Math.hypot(p[k].x - p[k - 1].x, p[k].z - p[k - 1].z); return L; };
const hyp = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
// what the cabbie says: every line is one that is already recorded for the street voices (peds.js BARKS)
const SAY = {
  greet: ['How you doing today?', 'Hey there.'], greetAM: ['Morning.', 'How you doing today?'],
  thanks: ['Have a good one.', 'Take care now.', 'Appreciate it.', 'Thanks. Come again.'],
  hurry: ['Move it!', 'Come on, come on!', 'Today, pal!', 'Green means go!'],
  stuck: ['Drive or park, pick one!', 'Move it!', 'Come on, come on!'],
  refuse: ['Not tonight.', 'Walk away, friend.', 'Nope. Not today.', 'I don\'t want any trouble.'],
  gun: ['Is that a gun?', 'Whoa, whoa. Easy.', 'Put that away, man.', 'Whoa, whoa! Okay! Okay!', 'Please, man, take it easy!'],
  rob: ['It\'s not my money! Take it!', 'Take whatever you want!', 'Here! Take it! Take all of it!'],
  out: ['Get out of the car! Get out!'],
  dodge: ['You\'re paying for that!', 'Hey! That\'s mine!', 'Are you serious?!', 'Come here!', 'That\'s it. That is it.'],
  broke: ['Get a job.', 'Are you serious?!'],
  chat: ['Can\'t park anywhere in this city.', 'Traffic on the Halloran was murder.', 'I\'m telling you, the bridge toll is a scam.', 'Nice day for it.', '...and the rent goes up again.', 'They\'re tearing down the old cannery.', 'You see the game last night?'],
  rain: ['This weather...', 'Every time I wash the car.'],
};

// ================================================================ kerbs
// One kerb: the stopping place against the kerb on one side of a street segment, level with a point (so the back door
// ends up beside it), facing the way traffic runs on that side, with an approach point in the outer lane just past the
// junction before it. s: which side (+1 / -1 across the centre line; 0 = the side the point is on).
function kerbOf(ax, i, j, x, z, s = 0) {
  if (ax === 'v' ? !M.segV(i, j) : !M.segH(i, j)) return null;
  const A = M.getNode(i, j), B = ax === 'v' ? M.getNode(i, j + 1) : M.getNode(i + 1, j); if (!A || !B) return null;
  if (ax === 'v' && i === 13 && j >= 19 && j <= 21) return null; // no stopping on the Halloran
  const cls = ax === 'v' ? M.V_CLASS[i] : M.H_CLASS[j], hw = ax === 'v' ? M.vHalf(i) : M.hHalf(j);
  const ma = ax === 'v' ? A.hwH : A.hwV, mb = ax === 'v' ? B.hwH : B.hwV;
  if (!s) s = (ax === 'v' ? x - A.x : z - A.z) >= 0 ? 1 : -1;
  const d = ax === 'v' ? { x: 0, z: s > 0 ? -1 : 1 } : { x: s > 0 ? 1 : -1, z: 0 }; // travel with the kerb on the right
  const dv = ax === 'v' ? d.z : d.x, U = dv > 0 ? A : B, um = dv > 0 ? ma : mb, dm = dv > 0 ? mb : ma, len = M.PITCH;
  const lo = um + AP + RUN[cls], hi = len - dm - OUT; if (hi - lo < 2) return null;
  const t = clamp(((ax === 'v' ? z - U.z : x - U.x)) * dv + DOOR, lo, hi); // metres past the upstream node
  const r = right(d), off = hw - 1.45, lanes = M.LANE_OFFSETS[cls], lane = lanes[lanes.length - 1];
  const kx = U.x + d.x * t + r.x * off, kz = U.z + d.z * t + r.z * off;
  if (M.groundHeight(kx, kz) < -0.3) return null;
  return { x: kx, z: kz, yaw: Math.atan2(d.x, d.z), dx: d.x, dz: d.z, ax: U.x + d.x * (um + AP) + r.x * lane, az: U.z + d.z * (um + AP) + r.z * lane, dist: hyp(kx, kz, x, z), cls, lane, off, t, lo, hi, U, D: U === A ? B : A, um, dir: d.z < 0 ? 0 : d.x > 0 ? 1 : d.z > 0 ? 2 : 3, street: ax === 'v' ? M.V_NAMES[i] : M.H_NAMES[j] };
}
// the kerb nearest a point. Points in the water or off the grid get the nearest road there is.
export function kerbNear(x, z) {
  const P = M.PITCH; let best = null;
  const i0 = Math.round(x / P), j0 = Math.round(z / P);
  for (let R = 1; R <= 6 && !best; R += 2) for (let i = i0 - R; i <= i0 + R; i++) for (let j = j0 - R; j <= j0 + R; j++) for (const ax of ['v', 'h']) { const k = kerbOf(ax, i, j, x, z); if (k && (!best || k.dist < best.dist)) best = k; }
  return best;
}
// the same kerb `o` metres further along (negative: back), or null past the ends of the block
function kerbAt(k, o) { const t = k.t + o; if (t < k.lo - 0.01 || t > k.hi + 0.01) return null; return o ? { ...k, x: k.x + k.dx * o, z: k.z + k.dz * o, t, slid: (k.slid || 0) + o } : k; }
// a free stretch of kerb beside the point (parked cars line most streets): the kerb itself, a few metres either way, or
// double-parked in the lane right beside it, which is how a cab stops for a fare when the kerb is full
// nothing parked or standing within r of a spot (moving traffic does not count: it will be gone)
function spotClear(x, z, r, ignore) { for (const o of G.vehicles.list) { if (o === ignore || o.removed || (o.speed > 2 && !o.parked)) continue; const rr = r + o.hl; if ((o.x - x) ** 2 + (o.z - z) ** 2 < rr * rr) return false; } return true; }
export function kerbFree(k, ignore = null) {
  if (!k || !G.vehicles) return k;
  const free = (q) => spotClear(q.x + q.dx * 2.6, q.z + q.dz * 2.6, 0.6, ignore) && spotClear(q.x - q.dx * 2, q.z - q.dz * 2, 0.6, ignore) && spotClear(q.x - q.dx * 5, q.z - q.dz * 5, 0, ignore) && M.isRoad(q.x, q.z) !== 0;
  // the player himself, when he is standing in the road where the cab would pull in (just out of another cab, say):
  // the cab stops in the lane beside him, or short of him when he is out in the lane as well
  const P = G.player, r = right({ x: k.dx, z: k.dz }), sh = k.off - k.lane, pa = P && !P.inVehicle ? (P.x - k.x) * k.dx + (P.z - k.z) * k.dz : 99, pl = P ? (P.x - k.x) * r.x + (P.z - k.z) * r.z : 99;
  const inKerb = Math.abs(pa) < 8 && pl > -1.7 && pl < 1.35, inLane = Math.abs(pa) < 8 && Math.abs(pl + sh) < 1.7;
  if (inLane) { const q = kerbAt(k, Math.max(k.lo - k.t, Math.min(0, pa - 5.4))); if (q) return inKerb ? dblOf(q) : (free(q) ? q : dblOf(q)); }
  if (!inKerb) for (const o of [0, 2.5, -2.5]) { const q = kerbAt(k, o); if (q && free(q)) return q; }
  const dbl = dblOf(k);
  if (inKerb || (spotClear(dbl.x + k.dx * 1.5, dbl.z + k.dz * 1.5, 0.2, ignore) && spotClear(dbl.x - k.dx * 1.5, dbl.z - k.dz * 1.5, 0.2, ignore))) return dbl;
  for (const o of [5, -5, 7.5, 10, -7.5, 12.5, 15]) { const q = kerbAt(k, o); if (q && free(q)) return q; }
  return dbl;
}
// double-parked: the outer lane right beside a kerb mark
function dblOf(k) { if (k.dbl) return k; const r = right({ x: k.dx, z: k.dz }), sh = k.off - k.lane; return { ...k, x: k.x - r.x * sh, z: k.z - r.z * sh, dbl: true }; }
// the kerb on a moving cab's own side of the street it is on, level with a point (null in a junction or off the grid)
function kerbAhead(v, x, z) {
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), P = M.PITCH; if (Math.max(Math.abs(fx), Math.abs(fz)) < 0.93) return null; // turning
  const ax = Math.abs(fx) > Math.abs(fz) ? 'h' : 'v';
  const i = ax === 'h' ? Math.floor(v.x / P) : Math.round(v.x / P), j = ax === 'h' ? Math.round(v.z / P) : Math.floor(v.z / P);
  const s = ax === 'h' ? (fx > 0 ? 1 : -1) : (fz < 0 ? 1 : -1), k = kerbOf(ax, i, j, x, z, s); if (!k) return null;
  const lat = ax === 'h' ? Math.abs(v.z - j * P) : Math.abs(v.x - i * P); if (lat > (ax === 'h' ? M.hHalf(j) : M.vHalf(i)) + 1) return null;
  return k;
}

// ================================================================ places a cab can take you: { id, group, kind, label, sub, x, z }
function nearestPoi(ids, x, z) { let b = null, bd = Infinity; for (const id of ids) { const p = POI[id]; if (!p || !p.front) continue; const d = hyp(p.front.x, p.front.z, x, z); if (d < bd) { bd = d; b = p; } } return b; }
const GUNS = ['gun1', 'gun2', 'gun3', 'gun4', 'gun5', 'gun6', 'gun7', 'gun8'], CLOTHES = ['cloth1', 'cloth2', 'cloth3'], MODS = ['mod1', 'mod2', 'mod3'], HOSP = ['hospital', 'hospital2', 'clinic'], STORES = ['store1', 'store2', 'store3', 'store4', 'store5'];
const SIGHTS = [['rosa', 'Rosa\'s Diner'], ['elysium', 'Club Elysium'], ['lotus', 'Neon Lotus'], ['anchor', 'The Rusty Anchor'], ['dealer', 'Apex Motors'], ['terminal', 'Airport terminal']];
const tc = (s) => String(s || '').toLowerCase().replace(/(^|[\s'&.-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/'S\b/g, '\'s');
export function places(x = G.player.x, z = G.player.z) {
  const out = [], H = G.hud, dn = (px, pz) => { const d = M.districtAt(px, pz); return d ? d.name : ''; };
  const add = (id, group, label, p, sub = null, kind = '') => { if (!p) return; const px = p.front ? p.front.x : p.x, pz = p.front ? p.front.z : p.z; if (!Number.isFinite(px + pz)) return; out.push({ id, group, kind, label, sub: sub ?? (p.name ? tc(p.name) + ' · ' + dn(px, pz) : dn(px, pz)), x: px, z: pz }); };
  if (H && H.waypoint) add('way', 'Your trip', 'Your waypoint', { x: H.waypoint.x, z: H.waypoint.z }, (M.streetAt(H.waypoint.x, H.waypoint.z) || '') + ' · ' + dn(H.waypoint.x, H.waypoint.z));
  const t = H && H.routeTgt && H.routeTgt !== H.waypoint ? H.routeTgt : null;
  if (t && G.missions && G.missions.active) { const tx = t.obj ? t.obj.x : t.x, tz = t.obj ? t.obj.z : t.z; if (Number.isFinite(tx) && tx < 3000) add('obj', 'Your trip', 'The job: ' + (t.name || 'objective'), { x: tx, z: tz }, dn(tx, tz)); }
  const E = G.economy, safes = ['safe1', 'safe2', 'safe3', 'safe4'].filter((id) => E && E.owns && E.owns(id));
  if (safes.length) add('safe', 'Home', 'Safehouse', nearestPoi(safes, x, z));
  add('gun', 'Shops', 'Nearest gun store', nearestPoi(GUNS, x, z), null, 'gun');
  add('clothes', 'Shops', 'Nearest clothes shop', nearestPoi(CLOTHES, x, z));
  add('mod', 'Shops', 'Nearest mod shop', nearestPoi(MODS, x, z));
  add('store', 'Shops', 'Nearest 24/7 store', nearestPoi(STORES, x, z));
  add('hospital', 'Help', 'Nearest hospital', nearestPoi(HOSP, x, z));
  for (const [id, label] of SIGHTS) { const p = POI[id]; if (p && p.front) add(id, 'Around town', label, p, dn(p.front.x, p.front.z)); }
  return out;
}

export class Taxi {
  constructor() {
    this.call = null; this.ride = null; this.hold = null; this.tap = null; this.seq = null;
    this.stat = { calls: 0, hails: 0, rides: 0, spent: 0, arrivals: [], seeded: 0, dodges: 0 };
    this.view = 0; this.orbit = 0; this.pitchO = 0; this.cam = null; this.shot = null;
    this.seedT = 6; this.hailCab = null; this.hailScanT = 0; this.wave = 0; this.freeT = 0; this.tickT = 0;
    this.ui = buildPanel(this); this.panel = this.ui.el;
    G.taxiDebug = { kerbNear, kerbFree, inView, places, fareFor, skipFor };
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
  // may the hail button whistle right now? (on foot, outdoors, hands free)
  _onFoot() { const P = G.player; return !!P && G.mode === 'play' && !P.dead && !P.inVehicle && P.state === 'foot' && !P.interior && !P.controlLocked && !this.ride && !this.seq && !(G.hud && (G.hud.phoneOpen || G.hud.cinema)) && !(G.menus && G.menus.open) && !(G.shops && (G.shops.inside || (G.shops.ui && G.shops.ui.open))); }
  // a short history of what the cabs did (tests and bug reports read G.taxi.stat.trace)
  _log(...a) { const t = this.stat.trace || (this.stat.trace = []); t.push((G.time || 0).toFixed(1) + ' ' + a.map((x) => (typeof x === 'number' ? +x.toFixed(1) : x)).join(' ')); if (t.length > 80) t.shift(); }
  _why(tag, v, d, k) { const w = d.wps[0], s = (k.x - v.x) * k.dx + (k.z - v.z) * k.dz, lat = (k.x - v.x) * k.dz - (k.z - v.z) * k.dx; this._log(tag, 's', s, 'lat', lat, 'sp', v.speed, 'halt', d.haltT > 0 ? 1 : 0, 'wps', d.wps.length, w ? 'w0 ' + Math.round((w.x - v.x) * k.dx + (w.z - v.z) * k.dz) + '/' + Math.round((w.x - v.x) * k.dz - (w.z - v.z) * k.dx) : '', 'lead', d.lead ? (d.lead.type || 'ped') + ' ' + Math.round(d.leadGap) + (d.lead.parked ? ' parked' : '') : '-', 'rev', d.revT > 0 ? 1 : 0, 'held', d.held ? 1 : 0, 'vDes', d.vDes || 0, 'stuck', d.stuckT || 0, d.stuckN || 0, 'thr', v.throttle || 0, 'brk', v.brakeIn || 0, 'yawErr', wrapAngle(Math.atan2(k.dx, k.dz) - v.yaw), k.dbl ? 'dbl' : 'kerb'); }
  _say(ped, key) { if (ped && ped.say && !ped.dead && !ped.removed) ped.say(pick(SAY[key] || [key]), true); }

  // ================================================================ the phone
  renderPhone(L) { renderTaxiTab(this, L, places()); }
  renderContacts(L) { renderContacts(this, L); }
  // ringing the firm: the exchange goes in the phone's call log, the cab is on its way
  dial() {
    const why = this.why(); if (why) { G.hud.help(why, 4); return false; }
    if (this.call) return true;
    if (!this.callCab()) return false;
    const H = G.hud, c = this.call, st = (c && c.street) || 'where I am';
    if (H && H.callLog) { H.callLog.push({ name: tc(CO), clock: G.sky ? G.sky.clock : '', lines: [['You', `A cab to ${st}.`], ['Dispatch', `Cab's on its way to ${st}. Look for the yellow light.`]] }); if (H.callLog.length > 30) H.callLog.shift(); }
    return true;
  }

  // ================================================================ cabs in the street
  // every free cab near the player (cruising with a driver, not busy, not spooked)
  _freeCabs(r, out = []) {
    out.length = 0; const P = G.player, T = G.traffic; if (!T) return out;
    for (const d of T.drivers) { const v = d.v; if (v.type !== 'cabbie' || v.removed || v.cab || d.mode !== 'cruise' || d.out || d.bailed || d.fare || d.panicT > 0 || d.released) continue; const p = v.driver; if (!p || p === 'player' || p.dead || v.dead || v.owner === 'police' || v.mission || v.passengers.length) continue; if (hyp(v.x, v.z, P.x, P.z) < r) out.push(v); }
    return out;
  }
  // the free cab the hail prompt is about: the nearest one in plain sight
  hailable() { return this._onFoot() && !this.call && this._near(this.hailCab, HAIL_R + 6) ? this.hailCab : null; }
  // the scanned cab is still free and still close (the scan runs 5 times a second: a teleport or a respawn in between
  // must not leave the prompt on a cab across town)
  _near(v, r) { const P = G.player, d = v && v.ai; return !!v && !v.removed && !v.cab && !v.dead && !!d && d.mode === 'cruise' && !(d.panicT > 0) && !d.released && !v.passengers.length && hyp(v.x, v.z, P.x, P.z) < r; }
  _hailScan() {
    const P = G.player; let best = null, bd = HAIL_R;
    for (const v of this._freeCabs(HAIL_R, this._fc || (this._fc = []))) { const d = hyp(v.x, v.z, P.x, P.z); if (d >= bd) continue; if (d > 9 && !G.col.lineOfSight(P.x, P.y + 1.6, P.z, v.x, v.y + 1.1, v.z)) continue; bd = d; best = v; }
    this.hailCab = best; this.hailOk = !!best && !this.why();
  }
  // the context prompt with a free cab in sight (hud.js), and the same on a pad's d-pad legend (padnav.js)
  hailPrompt(K) { return this.hailable() && this.hailOk ? `${K('hail')} Hail the cab` : ''; }
  padHail() { const P = G.player, S = G.shops; if (!P || P.inVehicle || P.interior) return false; if (P.items && P.items.has('jammer') && S && S.near && S.back) { try { if (S.near.some((s) => { const b = S.back(s); return b && hyp(b.ex, b.ez, P.x, P.z) < 14; })) return false; } catch (e) { /* ignore */ } } return true; }
  // the hail button: a whistle and a wave, and the nearest free cab that can see it pulls over
  hail() {
    const P = G.player; if (!this._onFoot() || this.wave > 0) return false;
    this.wave = 1.7; P.ch.gest = 'hail'; if (G.audio) G.audio.play('whistle', 0.7);
    this.stat.hails++;
    if (this.call) { G.hud.help(this.call.state === 'wait' ? 'Your cab is waiting at the kerb.' : 'Your cab is on its way.', 3); return true; }
    const why = this.why(); if (why) { G.hud.help(why, 4); return true; }
    let v = this._near(this.hailCab, HAIL_FAR) ? this.hailCab : null;
    if (!v) { let bd = HAIL_FAR; for (const q of this._freeCabs(HAIL_FAR, this._fc || (this._fc = []))) { const d = hyp(q.x, q.z, P.x, P.z); if (d < bd && G.col.lineOfSight(P.x, P.y + 1.6, P.z, q.x, q.y + 1.1, q.z)) { bd = d; v = q; } } }
    if (!v) { G.hud.help({ kbm: 'No free cab in sight. Call one: [[phone]] opens the phone, then <b>Taxi</b>.', pad: 'No free cab in sight. Call one: [[phone]] opens the phone, then <b>Taxi</b>.', touch: 'No free cab in sight. Call one from the phone\'s <b>Taxi</b> tab.' }, 5); return true; }
    // face it, so the wave goes the right way
    P.yaw = Math.atan2(v.x - P.x, v.z - P.z);
    const k0 = kerbNear(P.x, P.z);
    const c = this._newCall(k0, true); c.v = v; c.drv = v.ai; c.ped = v.driver; this._adopt(c, 'hailed');
    c.state = 'coming'; c.hailAt = { x: P.x, z: P.z }; this._hailRoute(c);
    if (G.economy) G.economy.flags.hailHint = true;
    return true;
  }
  // where a hailed cab stops: at its own kerb level with the player if it can brake in time, a little past him if it
  // cannot, or round to his kerb when it is on another street
  _hailRoute(c) {
    const P = G.player, v = c.v, drv = c.drv; c.pend = false;
    const k = kerbAhead(v, P.x, P.z);
    if (!k) { // in a junction or turning: the player's kerb if that is a short drive, else look again in a moment
      const kp = c.kerbRaw && kerbFree(c.kerbRaw); if (kp && this._route(drv, kp, SPEED, true) && drv._distToEnd() < 230) { c.kerb = kp; return; }
      c.pend = true; c.pendT = 0.25; drv.mode = 'cruise'; drv.haltT = 0; return;
    }
    const s = (k.x - v.x) * k.dx + (k.z - v.z) * k.dz, need = v.speed * v.speed / 7 + 5; // room to brake comfortably
    let kk = k;
    if (s < need) { const q = kerbAt(k, Math.min(need - s, k.hi - k.t)); if (!q || (q.x - v.x) * k.dx + (q.z - v.z) * k.dz < need - 3) { const kp = c.kerbRaw && kerbFree(c.kerbRaw); if (kp && this._route(drv, kp, SPEED, true) && drv._distToEnd() < 260) { c.kerb = kp; return; } if (!q) { c.pend = true; c.pendT = 0.4; return; } } kk = q; }
    const kf = kerbFree(kk, v), sf = (kf.x - v.x) * k.dx + (kf.z - v.z) * k.dz; kk = sf >= need - 3 ? kf : dblOf(kk);
    c.kerb = kk; c.street = kk.street; this._route(drv, kk, SPEED, true);
  }
  // one free cab is always on its way past the player while he is on foot (every district, day and night), taking the
  // place of an ordinary car when the streets are at their cap
  _seed() {
    const P = G.player, T = G.traffic; if (!T || !T.enabled || P.remote) return;
    // (not needed while a free cab is close by or driving straight at him, or when the streets are full of them)
    const near = this._freeCabs(170, this._fc || (this._fc = [])); if (near.length >= 3) return;
    for (const v of near) { const d = hyp(v.x, v.z, P.x, P.z); if (d < 55 || (d < 130 && ((P.x - v.x) * Math.sin(v.yaw) + (P.z - v.z) * Math.cos(v.yaw)) / d > 0.9)) return; }
    const k = kerbNear(P.x, P.z); if (!k || k.dist > 70) return;
    const hour = G.sky ? G.sky.hour : 12, cap = T.cap * (hour > 6.5 && hour < 22 ? 1 : 0.5) * T.density; let n = 0; for (const d of T.drivers) if (d.mode === 'cruise') n++;
    const cands = this._cands(k).filter((q) => hyp(q.x, q.z, P.x, P.z) > 75 && !inView(q.x, M.groundHeight(q.x, q.z), q.z, 420)); if (!cands.length) return;
    cands.sort((a, b) => a.ring - b.ring || hyp(a.x, a.z, P.x, P.z) - hyp(b.x, b.z, P.x, P.z));
    if (n >= cap) { // make room: an ordinary car far off and out of sight goes
      let far = null, fd = 95; for (const d of T.drivers) { const v = d.v; if (d.mode !== 'cruise' || v.type === 'cabbie' || v.persist || v.mission || v.owner === 'police' || d.out) continue; const dd = hyp(v.x, v.z, P.x, P.z); if (dd > fd && !inView(v.x, v.y, v.z, 340)) { fd = dd; far = v; } }
      if (!far) return; G.vehicles.removeVehicle(far);
    }
    for (const q of cands.slice(0, 4)) {
      const v = T.spawnCruiser('cabbie', q.A, q.dir, q.t, q.lane, { owner: 'traffic' }); if (!v) continue;
      if (inView(v.x, v.y, v.z, 420)) { G.vehicles.removeVehicle(v); continue; }
      const dist = M.districtAt(v.x, v.z); T.addDriverPed(v, dist && (dist.id === 'CROWN' || dist.id === 'VISTA') ? 'suit' : 'civ'); v.taxiFree = true;
      // straight on through the junction and down the player's street, kerb side
      const drv = v.ai, B = M.nodes.get(q.A.links[q.dir].to); if (B === k.U && B.links[k.dir]) for (let n2 = 0; n2 < 14 && drv.planDir !== k.dir; n2++) drv.startOn(q.A, q.dir, q.lane);
      this.stat.seeded++; return;
    }
  }
  // roads into the junction a cab comes through just before a kerb: where a cab can come from quickly
  _cands(k) {
    const out = [], U = k.U, seen = new Set();
    const add = (A, dir, t, ring) => {
      const link = A.links[dir]; if (!link) return; const B = M.nodes.get(link.to); if (!B) return; const key = A.key + ':' + dir + ':' + t; if (seen.has(key)) return; seen.add(key);
      if (B.j > 18 && A.j > 18 && Math.abs((A.x + B.x) / 2 - M.BRIDGE_X) < 30) return; // not out on the bridge
      const d = M.DIRS[dir], r = right(d), ls = M.LANE_OFFSETS[link.cls], lane = ls.length - 1;
      out.push({ A, dir, t, lane, ring, x: A.x + (B.x - A.x) * t + r.x * ls[lane], z: A.z + (B.z - A.z) * t + r.z * ls[lane], fx: d.x, fz: d.z });
    };
    for (let q = 0; q < 4; q++) {
      if (q === k.dir) continue; const l = U.links[q]; if (!l) continue; const N = M.nodes.get(l.to); if (!N) continue; const din = (q + 2) % 4;
      add(N, din, 0.3, 1); add(N, din, 0.62, 1);
      for (let q2 = 0; q2 < 4; q2++) { if (q2 === din) continue; const l2 = N.links[q2]; if (!l2) continue; const N2 = M.nodes.get(l2.to); if (N2 && N2 !== U) add(N2, (q2 + 2) % 4, 0.5, 2); }
    }
    return out;
  }
  // cars standing or crawling on a route (a queue at a light, a jam): the cab would sit behind them
  _jam(pts) {
    let n = 0;
    for (const o of G.vehicles.list) { if (o.removed || o.parked || o.speed > 4 || (!o.driver && !o.hazard)) continue; for (let k = 1; k < pts.length; k++) { const a = pts[k - 1], b = pts[k], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = clamp(((o.x - a.x) * dx + (o.z - a.z) * dz) / l2, 0, 1); if (hyp(a.x + dx * t, a.z + dz * t, o.x, o.z) < 3.2) { n++; break; } } }
    return n;
  }

  // ================================================================ calling a cab
  _newCall(k, hailed = false) { const kf = hailed ? k : kerbFree(k); const c = { state: 'spawn', hailed, t: 0, tAll: 0, tries: 0, kerb: kf, kerbRaw: k, street: k ? k.street : '', wait: 0, waitMax: hailed ? WAIT_HAIL : WAIT, v: null, drv: null, ped: null, blip: null, plan: 1, best: Infinity, still: 0, respawns: 0, aimT: 0 }; this.call = c; return c; }
  callCab() {
    const why = this.why(); if (why) { G.hud.help(why, 4); return false; }
    if (this.call) return true;
    const P = G.player, k = kerbNear(P.x, P.z); if (!k) return false;
    this._newCall(k); this.stat.calls++;
    G.hud.notify(CO, `"Cab's on its way to ${k.street || 'you'}. Look for the yellow light."`, 'phone', 6);
    if (G.audio) G.audio.play('phone', 0.35);
    if (G.economy) G.economy.flags.cabMsg = true;
    return true;
  }
  cancel(msg = null, keep = false) {
    const c = this.call; if (!c) return; this.call = null;
    if (c.blip) G.markers.removeBlip(c.blip);
    if (c.v && !c.v.removed) { if (c.drv) { c.drv.onShotCb = null; } if (!keep) this._release(c.v, c.drv, c.ped); else { c.v.cab = null; c.v.hazard = false; if (c.v.driver !== 'player') { c.v.persist = false; if (c.ped && !c.ped.removed && !c.ped.dead) c.ped.persist = false; } } }
    if (msg) G.hud.help(msg, 4);
  }
  // a cab is ours now (made for the call, or hailed out of the traffic): a brisk driver, a blip, a watch for gunfire
  _adopt(c, kind) {
    const v = c.v, drv = c.drv, ped = c.ped; ped.cabbie = true; ped.persist = true;
    v.taxiFree = false; v.cab = kind; v.persist = true; drv.fare = null;
    drv.aMax = Math.max(drv.aMax, 3); drv.T = Math.min(drv.T, 1.15); drv.speedMul = Math.max(drv.speedMul, 1); drv.s0 = Math.min(drv.s0, 0.9);
    drv.onShotCb = () => this._shotAt(v);
    if (c.blip) G.markers.removeBlip(c.blip);
    c.blip = G.markers.addBlip({ obj: v, type: 'taxi', name: 'Your taxi', glyph: '@taxi', color: '#ffd23d', far: true, edgeGlyph: true });
  }
  // a cab out of sight on a quick, clear way in: straight through the last junction when it can, never round the block
  _spawn(c) {
    const P = G.player, k = c.kerb, T = G.traffic; let cands = this._cands(c.kerbRaw || k);
    if (c.tries > 5) { // nothing close would do: anywhere a few blocks out
      const i0 = Math.round(k.x / M.PITCH), j0 = Math.round(k.z / M.PITCH);
      for (let i = i0 - 4; i <= i0 + 4; i++) for (let j = j0 - 4; j <= j0 + 4; j++) { const n = M.getNode(i, j); if (!n) continue; const dd = hyp(n.x, n.z, k.x, k.z); if (dd < 110 || dd > 320) continue; for (let dir = 0; dir < 4; dir++) { const l = n.links[dir]; if (!l) continue; const B = M.nodes.get(l.to); if (!B || (B.j > 18 && n.j > 18 && Math.abs((n.x + B.x) / 2 - M.BRIDGE_X) < 30)) continue; const d = M.DIRS[dir], r = right(d), ls = M.LANE_OFFSETS[l.cls]; cands.push({ A: n, dir, t: 0.5, lane: ls.length - 1, ring: 3, x: (n.x + B.x) / 2 + r.x * ls[ls.length - 1], z: (n.z + B.z) / 2 + r.z * ls[ls.length - 1], fx: d.x, fz: d.z }); } }
    }
    const ok = [];
    for (const q of cands) {
      if (c.avoid && c.avoid.some((a) => a && a.A === q.A && a.dir === q.dir)) continue;
      if (hyp(q.x, q.z, P.x, P.z) < (c.tries > 3 ? 42 : 58)) continue;
      if (inView(q.x, M.groundHeight(q.x, q.z), q.z, 420)) continue;
      const pts = laneRouteBetween(q.x, q.z, k.ax, k.az, { fx: q.fx, fz: q.fz }); if (!pts) continue;
      let turns = 0; for (const p of pts) if (p.turn) turns++;
      q.len = polyLen(pts) + hyp(k.ax, k.az, k.x, k.z); if (q.len > (q.ring === 3 ? 520 : 400)) continue;
      q.score = q.len / 12 + turns / 3 * 3.5 + this._jam(pts) * 3 + (q.len < 75 ? (75 - q.len) * 0.25 : 0); ok.push(q);
    }
    ok.sort((a, b) => a.score - b.score);
    for (const q of ok.slice(0, 6)) {
      const v = T.spawnCruiser('cabbie', q.A, q.dir, q.t, q.lane, { owner: 'traffic', persist: true }); if (!v) continue;
      if (inView(v.x, v.y, v.z, 420)) { G.vehicles.removeVehicle(v); continue; } // (a last look: the lane point, not the midline)
      c.v = v; c.drv = v.ai; c.ped = T.addDriverPed(v, 'civ', { persist: true }); v.lights = true; c.len0 = q.len; c.from = q; c.spawnD = hyp(v.x, v.z, P.x, P.z);
      this._adopt(c, 'called');
      if (!this._route(c.drv, k, SPEED)) { this._release(v, c.drv, c.ped, true); if (c.blip) { G.markers.removeBlip(c.blip); c.blip = null; } c.v = c.drv = c.ped = null; continue; }
      c.state = 'coming'; c.best = Infinity; c.still = 0; this._log('spawn ring', q.ring, 'len', q.len, 'score', q.score, 'try', c.tries, 'd', c.spawnD); return true;
    }
    if (c.tries === 12 || c.tries === 30) this._log('no spawn yet: cands', cands.length, 'ok', ok.length);
    return false;
  }
  // The junctions from `a` (entered heading hx,hz) to the kerb's block: through U, the junction before the kerb, and on
  // toward D, so the cab comes down the block the way the kerb runs. Never straight back at the first junction when there
  // is a way round, never into U from D's end.
  _nodePath(a, hx, hz, k) {
    const U = k.U, D = k.D; if (!a || !U || !D) return null;
    const back = (p) => p.length > 1 && Math.sign(p[1].x - p[0].x) * hx + Math.sign(p[1].z - p[0].z) * hz < -0.7, wrong = (p) => p.length > 1 && p[p.length - 2] === D;
    let best = null; const take = (p) => { if (p && !back(p) && !wrong(p) && (!best || p.length < best.length)) best = p; };
    const p0 = M.findPath(a, U); take(p0);
    if (!best) { // round the block: out of `a` by another road, or into U by another road
      for (const l of a.links) { if (!l) continue; const m = M.nodes.get(l.to); if (!m || m === D) continue; const q = M.findPath(m, U); if (q && q[1] !== a && !q.includes(a)) take([a, ...q]); }
      if (!best) for (const l of U.links) { if (!l) continue; const m = M.nodes.get(l.to); if (!m || m === D) continue; const q = M.findPath(a, m); if (q && !q.includes(U)) take([...q, U]); }
    }
    if (!best) best = p0; if (!best) return null;
    return best[best.length - 1] === U ? [...best, D] : null;
  }
  // By road to a kerb's block: like Driver.driveTo, but along _nodePath, starting at the junction AHEAD of the cab on the
  // street it is on (the nearest junction can be the one it has just come through, and a route from there cuts across
  // the block). The route ends as the cab comes out of U onto the block; _route adds the way in to the kerb.
  _drive(drv, k, speed) {
    const v = drv.v, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), P = M.PITCH; let sx = v.x, sz = v.z, a = null;
    if (Math.max(Math.abs(fx), Math.abs(fz)) > 0.92 && M.isRoad(v.x, v.z) !== 0) {
      const hz = Math.abs(fx) > Math.abs(fz), ux = hz ? Math.sign(fx) : 0, uz = hz ? 0 : Math.sign(fz);
      const i = hz ? (fx > 0 ? Math.ceil((v.x - 3) / P) : Math.floor((v.x + 3) / P)) : Math.round(v.x / P), j = hz ? Math.round(v.z / P) : (fz > 0 ? Math.ceil((v.z - 3) / P) : Math.floor((v.z + 3) / P)), n = M.getNode(i, j);
      if (n && (hz ? M.segH(Math.floor(v.x / P), j) : M.segV(i, Math.floor(v.z / P)))) { const d = (n.x - v.x) * ux + (n.z - v.z) * uz; if (d > 0 && d < P + 4) { a = n; sx = n.x; sz = n.z; } } // (from the node itself, so the route goes through it)
    }
    if (!a) a = M.nearestNode(v.x + fx * 14, v.z + fz * 14);
    const path = this._nodePath(a, Math.abs(fx) > Math.abs(fz) ? Math.sign(fx) : 0, Math.abs(fx) > Math.abs(fz) ? 0 : Math.sign(fz), k); if (!path) return false;
    const D = k.D, pts = laneRouteBetween(sx, sz, D.x + k.dx, D.z + k.dz, { fx, fz, path }); if (!pts || pts.length < 3) return false;
    pts.shift(); pts.length -= 2; // (not the start, and not the run on to D: the block is _route's)
    while (pts.length && (pts[pts.length - 1].x - k.U.x) * k.dx + (pts[pts.length - 1].z - k.U.z) * k.dz > k.t - 4) pts.pop(); // (nor anything at or past the mark)
    drv.mode = 'route'; drv.wps = pts.map((p) => ({ x: p.x, z: p.z, v: p.v || 99 })); drv.maxSpeed = speed; drv.loop = false; drv._loopPts = null;
    drv.wPrev = { x: v.x, z: v.z }; drv.gate = null; drv.onArrive = null; drv.dest = { x: k.ax, z: k.az }; drv.routeSpeed = speed; drv.stuckN = 0; return true;
  }
  // drive to a kerb: along the outer lane until just short of it, then in to the kerb and up to the mark. The last point
  // lies past the mark so the cab runs up to it at a crawl (_atStop holds it there).
  _route(drv, k, speed, direct = false) {
    if (!drv || drv.released || !k) return false;
    const v = drv.v, r = right({ x: k.dx, z: k.dz }), sh = k.dbl ? 0 : k.off - k.lane, lx = k.x - r.x * sh, lz = k.z - r.z * sh; // the outer lane beside the mark
    const s = (k.x - v.x) * k.dx + (k.z - v.z) * k.dz, lat = Math.abs((v.x - lx) * r.x + (v.z - lz) * r.z), same = Math.sin(v.yaw) * k.dx + Math.cos(v.yaw) * k.dz > 0.8;
    drv.haltT = 0; drv.ignoreTraffic = false; drv.onArrive = null;
    if (same && s <= 4 && s > -14 && lat < 7 && v.speed < 9) { drv.mode = 'route'; drv.wps = []; drv.maxSpeed = speed; drv.dest = { x: k.ax, z: k.az }; drv.routeSpeed = speed; drv.halt(1e9); return true; } // at the mark, or just past it: that will do
    const tail = [];
    if (!(same && s > 4 && s < 80 && lat < 7 && (direct || s < k.t - 2))) { // not already on the block: by road to the approach point
      if (!this._drive(drv, k, speed)) return false;
      if (k.t - k.um > 15) tail.push({ x: lx - k.dx * 10, z: lz - k.dz * 10, v: 11 }); // (out of the junction, across to the kerb-side lane)
    } else { drv.mode = 'route'; drv.wps = []; drv.maxSpeed = speed; drv.loop = false; drv._loopPts = null; drv.wPrev = { x: v.x, z: v.z }; drv.gate = null; drv.stuckN = 0; if (s > 13) tail.push({ x: lx - k.dx * 10, z: lz - k.dz * 10, v: 11 }); }
    tail.push({ x: k.x - k.dx * 3, z: k.z - k.dz * 3, v: 5 }, { x: k.x, z: k.z, v: 3 }, { x: k.x + k.dx * 5, z: k.z + k.dz * 5, v: 3 });
    for (const w of tail) drv.wps.push(w);
    drv.dest = { x: k.ax, z: k.az }; drv.routeSpeed = speed; drv.maxSpeed = speed; drv.indT = 3; drv.indDir = -1;
    return true;
  }
  // held up for good a few metres short (something parked or abandoned in the way; a queue at a light gets longer)
  _shortOf(drv, still, dk, near) { if (dk > near || still < 6 || drv.bypass) return false; const o = drv.lead; if (!o) return still > 9; return still > 14 || o.x === undefined || !o.s || o.dead || o.parked || !o.driver || o.hazard || !!(o.ai && (o.ai.out || o.ai.haltT > 3 || o.ai.bailed)); }
  // the driver has just swung out round a stopped car (traffic.js _goRound drops the rest of a short route): put the way
  // in to the kerb back after the two points that take him past it
  _afterBypass(o, drv, k) {
    const b = drv.bypass; if (!b) { o.byp = null; return; } if (o.byp === b) return; o.byp = b;
    const v = drv.v, w = drv.wps, r = right({ x: k.dx, z: k.dz }), sh = k.dbl ? 0 : k.off - k.lane, lx = k.x - r.x * sh, lz = k.z - r.z * sh, al = (q) => (k.x - q.x) * k.dx + (k.z - q.z) * k.dz;
    if (w.length < 2 || Math.sin(v.yaw) * k.dx + Math.cos(v.yaw) * k.dz < 0.7 || al(v) > 70 || al(v) < 2) return; // (only on the last block, short of the mark)
    w.length = 2; const s2 = al(w[1]);
    if (s2 > 13) w.push({ x: lx - k.dx * 10, z: lz - k.dz * 10, v: 11 }); if (s2 > 3.5) w.push({ x: k.x - k.dx * 3, z: k.z - k.dz * 3, v: 5 });
    if (s2 > 0) w.push({ x: k.x, z: k.z, v: 3 }, { x: k.x + k.dx * 5, z: k.z + k.dz * 5, v: 3 }); else w.push({ x: w[1].x + k.dx * 4, z: w[1].z + k.dz * 4, v: 4 });
    this._log('bypass: tail back, s2', s2);
  }
  // at the mark: hold the cab there. Returns true once it has stopped.
  _atStop(v, drv, k) {
    const s = (k.x - v.x) * k.dx + (k.z - v.z) * k.dz, lat = Math.abs((k.x - v.x) * k.dz - (k.z - v.z) * k.dx);
    if (Math.sin(v.yaw) * k.dx + Math.cos(v.yaw) * k.dz < 0.6) return false; // (going the other way down the street: that is the far lane, on its way round)
    if (s < 0.45 + v.speed * 0.2 && s > -14 && lat < 6) { drv.halt(1e9); return v.speed < 0.6; }
    return false;
  }
  _release(v, drv, ped, remove = false) {
    if (!v || v.removed) return;
    v.hazard = false; v.cab = null; v.taxiFree = true; if (drv) drv.onShotCb = null; if (v.setRearDoor) { v.setRearDoor(1, 0); v.setRearDoor(-1, 0); }
    if (remove || hyp(v.x, v.z, G.player.x, G.player.z) > 200) { if (drv) drv.release(); if (ped && !ped.removed) G.peds.remove(ped); G.vehicles.removeVehicle(v); return; }
    v.persist = false; if (ped && !ped.removed) ped.persist = false;
    if (drv && !drv.released && v.driver && v.driver !== 'player') { drv.mode = 'cruise'; drv.haltT = 0; drv.maxSpeed = null; drv.wps.length = 0; drv.onArrive = null; drv.ignoreTraffic = false; drv.planFrom = null; if (!drv.rejoin()) { const n = M.nearestNode(v.x, v.z); let dir = 0; for (let q = 0; q < 4; q++) if (n.links[q]) { dir = q; break; } drv.startOn(n, dir, 0); } drv.indT = 2; drv.indDir = 1; }
  }
  // the cab goes back to the traffic in a moment (unless the player has got straight back into it, or flagged it again)
  _releaseLater(v, drv, ped, ms) { setTimeout(() => { if ((this.ride && this.ride.v === v) || (this.seq && this.seq.v === v) || (this.call && this.call.v === v) || v.driver === 'player') return; this._release(v, drv, ped); }, ms); }
  // this cab is not going to make it in good time: back to the traffic with it, and another one comes
  _respawn(c) {
    const v = c.v; (c.avoid || (c.avoid = [])).push(c.from); this._log('respawn still', c.still, 't', c.t + c.tAll, 'left', c.best); this._release(v, c.drv, c.ped, !inView(v.x, v.y, v.z, 420));
    if (c.blip) { G.markers.removeBlip(c.blip); c.blip = null; }
    c.v = c.drv = c.ped = null; c.state = 'spawn'; c.tries = 0; c.tAll += c.t; c.t = 0; c.best = Infinity; c.still = 0; c.respawns++; c.pushed = false; c.replanned = false; c.pushAt = null; this.stat.respawns = (this.stat.respawns || 0) + 1;
  }
  _callTick(dt) {
    const c = this.call, P = G.player; c.t += dt;
    if (c.state === 'spawn') { if (c.t > 0.2 * c.tries) { c.tries++; if (!this._spawn(c) && c.tries > 36) this.cancel('"Sorry, nobody\'s free near you right now. Try again in a minute." — Valencia Cab Co.'); } return; }
    const v = c.v, drv = c.drv, ped = c.ped;
    // it is all off: the cab is wrecked, the driver is dead or running, you are wanted, a mission says no
    if (!v || v.removed || v.dead || v.exploded || !ped || ped.dead || ped.removed || v.driver !== ped || (drv && (drv.released || drv.bailed || drv.out))) { this.cancel(c.hailed ? null : 'Your cab isn\'t coming. Call another.', true); return; }
    if (G.police && G.police.level > 0) { this._say(ped, 'refuse'); this.cancel(c.hailed ? 'The cabbie wants nothing to do with a wanted man.' : '"Dispatch here. Driver says there are cops all over your street. Call when it\'s quiet." — Valencia Cab Co.'); if (drv && !drv.released) drv.panic(6); return; }
    if (G.missions && G.missions.active && (G.missions.active.noTaxi || (G.missions.ctx && G.missions.ctx.noTaxi))) { this.cancel(null); return; }
    if (P.inVehicle) { this.cancel(c.hailed ? null : 'You took another ride. The cab was cancelled.'); return; }
    if (this._threat(c, dt)) return;
    const tt = c.t + c.tAll;
    if (c.state === 'coming') {
      if (c.pend) { c.pendT -= dt; if (c.pendT <= 0) this._hailRoute(c); if (tt > 14) this.cancel(null); return; }
      let k = c.kerb; const dk = hyp(v.x, v.z, k.x, k.z), pk = hyp(P.x, P.z, k.x, k.z);
      // the stop follows the player: a new kerb when he has walked off, a free one as the parked cars come into view
      c.plan -= dt;
      if (c.plan <= 0 && !c.hailed) {
        c.plan = 1; const k1 = kerbNear(P.x, P.z);
        if (k1 && k1.dist < 60 && (pk > 7 || dk > 30)) { const k2 = kerbFree(k1, v), ahead = (k2.x - v.x) * k2.dx + (k2.z - v.z) * k2.dz; if (hyp(k2.x, k2.z, k.x, k.z) > 2.2 && (dk > 26 || (ahead > 9 && k2.dx === k.dx && k2.dz === k.dz) || pk > 16)) { c.kerbRaw = k1; c.kerb = k = k2; c.street = k2.street; this._route(drv, k2, SPEED); c.best = Infinity; } }
      }
      this._afterBypass(c, drv, k);
      if (drv.wps.length === 0 && dk > 9 && drv.haltT <= 0) { this._route(drv, k, SPEED); c.best = Infinity; } // (an unstick replanned the road part only)
      // held up: push through first, then (out of sight) hand the job to another cab
      const left = drv.wps.length ? drv._distToEnd() : dk;
      if (left < c.best - 1.5) { c.best = left; c.still = 0; } else c.still += dt;
      if (c.still > 3.5 && !c.pushed && left > 34) { c.pushed = true; drv.ignoreTraffic = true; this._log('push left', left, 'lead', drv.lead ? (drv.lead.type || 'ped') : '-', 'gap', drv.leadGap < 1e8 ? drv.leadGap : -1); if (G.audio && inView(v.x, v.y, v.z, 120)) G.audio.horn(v); }
      if (c.pushed && ((c.still < 0.5 && left < c.pushAt - 25) || left < 30)) { c.pushed = false; drv.ignoreTraffic = false; } if (c.pushed && c.pushAt == null) c.pushAt = left; if (!c.pushed) c.pushAt = null;
      if (!c.hailed && c.respawns < 2 && left > 45 && (c.still > 5.5 || (c.t > 22 && left > 70)) && !inView(v.x, v.y, v.z, 420)) { this._respawn(c); return; }
      if (c.still > 9 && !c.replanned) { c.replanned = true; this._route(drv, k, SPEED); drv.ignoreTraffic = true; c.pushed = true; }
      // the street is blocked and there is no way round: he stops as near as he got and waits there
      if ((c.still > (c.respawns ? 11 : 15) || (c.t > 32 && v.speed < 1)) && left > 9) { const pd = hyp(v.x, v.z, P.x, P.z); if (pd < 95) { this._log('settle', pd, 'left', left); c.kerb = k = { ...k, x: v.x, z: v.z, dbl: true }; c.settled = true; drv.wps.length = 0; drv.halt(1e9); } else if (c.respawns < 3 && !inView(v.x, v.y, v.z, 420)) { this._respawn(c); return; } }
      // parked up against something a few metres short: that will do, or a fresh mark beside the player
      c.slow = v.speed < 0.4 && dk < 24 ? (c.slow || 0) + dt : 0;
      if (c.slow > 1.5 && c.slow - dt <= 1.5) this._why('cab standing', v, drv, k);
      if (c.slow > 3 && dk > 7 && !c.refree) { c.refree = true; c.slow = 0; c.kerb = k = dblOf(kerbFree(c.kerbRaw || k, v)); this._route(drv, k, SPEED); c.best = Infinity; }
      if (c.settled ? v.speed < 0.6 : (this._atStop(v, drv, k) || (c.slow > 0.8 && dk <= 3) || (c.slow > 2.5 && dk <= 7) || c.slow > 7 || this._shortOf(drv, c.still, dk, 20))) {
        this._log('arrive t', tt, 'dk', dk, 'slow', c.slow, 'still', c.still, 'dbl', k.dbl ? 1 : 0, 'respawns', c.respawns, 'lead', drv.lead ? (drv.lead.type || 'ped') : '-');
        c.state = 'wait'; c.wait = 0; drv.halt(1e9); drv.ignoreTraffic = false; v.hazard = true; this.stat.arrivals.push(+tt.toFixed(1)); c.arriveT = tt;
        c.stop = { d: +hyp(v.x, v.z, P.x, P.z).toFixed(1), kerb: +dk.toFixed(1) }; this.stat.lastStop = c.stop;
        if (G.audio) G.audio.horn(v); c.honk = 1.2;
        if (c.stop.d > 14) G.hud.help(`The street is blocked: your taxi is waiting <b>${fmtD(c.stop.d)}</b> away. Follow the cab icon on the radar.`, 7);
        else G.hud.help({ kbm: 'Your taxi is here. <b>Hold</b> [[action]] by the cab to get in the back.', pad: 'Your taxi is here. <b>Hold</b> [[action]] by the cab to get in the back.', touch: 'Your taxi is here. Hold the ENTER button by the cab.' }, 6);
      }
      if (tt > 80) { this._log('gave up: left', left, 'still', c.still, 'speed', v.speed, 'wps', drv.wps.length, 'halt', drv.haltT, 'mode', drv.mode, 'lead', drv.lead ? (drv.lead.type || 'ped') : '-'); this.cancel('"Driver can\'t find you, sorry. Call again." — Valencia Cab Co.'); }
      return;
    }
    if (c.state === 'wait') {
      c.wait += dt; drv.halt(1e9);
      if (c.honk > 0) { c.honk -= dt; if (c.honk <= 0 && G.audio && !c.hailed) G.audio.horn(v); }
      if (c.wait > c.waitMax) { this.cancel('The cab gave up waiting and drove off.'); }
    }
  }

  // ================================================================ the driver under threat
  // a gun on the cab: he says so; held on him at the kerb he hands over the takings or runs; from further off he drives away
  _threat(c, dt) {
    const P = G.player, v = c.v, drv = c.drv, ped = c.ped, cb = G.combat; if (!P.aiming || !cb || !cb.current || !cb.current().ranged) { c.aimT = Math.max(0, c.aimT - dt); return false; }
    const dx = v.x - P.x, dz = v.z - P.z, d = Math.hypot(dx, dz) || 1, cy = G.cam ? G.cam.yaw : P.yaw; if (d > 24 || (dx * Math.sin(cy) + dz * Math.cos(cy)) / d < 0.9) { c.aimT = Math.max(0, c.aimT - dt); return false; }
    if (c.aimT === 0) this._say(ped, 'gun'); c.aimT += dt;
    if (c.aimT < 0.9) return false;
    this.stat.threat = (this.stat.threat || 0) + 1;
    if (d < 9 && v.speed < 1.5 && chance(0.6)) { // robbed at the kerb: the day's takings out of the window, then he is gone
      const cash = Math.round(rand(40, 140)); v.local(v.hw + 1.1, 0.4, _d); if (G.pickups) G.pickups.drop('cash', _d.x, _d.z, cash); this._say(ped, 'rob'); this.stat.robbed = (this.stat.robbed || 0) + cash;
      if (G.police) G.police.crime('robbery', v.x, v.z);
      this.cancel(null); if (!drv.released) { drv.haltT = 0.5; drv.panic(14); }
    } else if (v.speed < 2 && chance(0.5)) { this.cancel(null, true); v.hazard = false; v.persist = false; drv._bail(P.x, P.z); if (G.police) G.police.crime('brandish', P.x, P.z); } // out and running, the cab left where it stands
    else { this.cancel(null); if (!drv.released) drv.panic(14); if (G.police) G.police.crime('brandish', P.x, P.z); }
    return true;
  }
  // bullets hit the cab (traffic.js onShot): waiting or on its way, he is gone; with a fare aboard he floors it
  _shotAt(v) {
    const c = this.call, r = this.ride;
    if (c && c.v === v) { const drv = c.drv; this.cancel('The cabbie took off.'); if (drv && !drv.released) { if (v.speed < 2 && chance(0.4)) drv._bail(G.player.x, G.player.z); else drv.panic(14); } }
    else if (r && r.v === v) { r.scare = 9; r.shots = (r.shots || 0) + 1; if (!r.scared) { r.scared = true; this._say(r.ped, 'gun'); } }
  }

  // ================================================================ boarding: hold to ride, tap twice to take the car
  // player.js asks this when the enter button is pressed next to a vehicle: true = the cab's ours, don't carjack it
  claimsEnter(v) {
    if (!this.isCabbie(v)) return false;
    this.hold = { v, t: 0, side: G.player._vside || 1 }; return true; // a hold rides, a quick double tap takes the cab (_holdTick)
  }
  // the context prompt next to a cab (hud.js): hold to ride in the back, tap twice to take it
  prompt(v, K) { if (!this.isCabbie(v)) return null; const g = K('action'); return `<b>Hold</b> ${g} Ride in the back · double-tap ${g} Take the cab`; }
  // any cab with a cabbie at the wheel: a tap never takes it (even when he's spooked); a hold asks for a ride
  isCabbie(v) { const d = v && v.driver; return !!(v && !v.removed && !v.dead && v.type === 'cabbie' && d && d !== 'player' && !d.dead && !d.removed && v.owner !== 'police' && v.owner !== 'mission' && !v.mission && !this.ride && !this.seq); }
  isCab(v) { return this.isCabbie(v) && (!v.ai || (!v.ai.out && !v.ai.bailed && v.ai.panicT <= 0)); }
  _holdTick(dt) {
    const h = this.hold, P = G.player, inp = G.input, v = h.v;
    if (!this.isCabbie(v) || P.inVehicle || P.dead || hyp(v.x, v.z, P.x, P.z) > v.hl + 4) { this.hold = null; return; }
    if (v.ai && v.ai.halt && v.ai.haltT < 2) v.ai.halt(2);
    if (inp.down('action')) {
      h.t += dt; G.hud.help(`Getting in the back… <b>${'▮'.repeat(Math.min(6, Math.ceil(h.t / 0.07)))}</b>`, 0.4);
      if (h.t >= 0.42) { this.hold = null; if (this.isCab(v)) this.board(v); else { G.hud.help(G.police && G.police.level > 0 ? 'No cab will take you with the police after you.' : 'The driver is too spooked to stop for anyone.', 3); this.tap = { v, t: G.time }; } }
      return;
    }
    // a tap: the second of two quick taps takes the cab, the way any car is taken
    this.hold = null;
    if (this.tap && this.tap.v === v && G.time - this.tap.t < 0.75) { this.tap = null; if (this.call && this.call.v === v) this.cancel(null, true); v.cab = null; if (v.ai) v.ai.onShotCb = null; P._vside = h.side; P.leaveCover && P.leaveCover(); P.startEnter(v); return; }
    this.tap = { v, t: G.time };
    G.hud.help({ kbm: '<b>Hold</b> [[action]] to ride in the back · tap it twice to take the cab.', pad: '<b>Hold</b> [[action]] to ride in the back · tap it twice to take the cab.', touch: '<b>Hold</b> ENTER to ride in the back · tap twice to take the cab.' }, 4);
  }
  // the back door on one side (+1 left, -1 right / kerb): where to stand to use it, and the seat behind it
  _rearZ(v) { const g = G.vehicles.geo && G.vehicles.geo[v.type], s = g && g.seats && g.seats[3]; return s ? s[2] : -0.75; }
  _door(v, side, out) { return v.local(side * (v.hw + 0.72), this._rearZ(v) + 0.3, out); }
  _doorFree(v, side) { this._door(v, side, _e); return !G.col.pointBlocked(_e.x, _e.z, 0.32, v.y + 0.4, v.y + 1.6) && G.vehicles.isClear(_e.x, _e.z, -1.35) && M.groundHeight(_e.x, _e.z) > M.WATER_Y - 0.5; }
  board(v) {
    const P = G.player, drv0 = v.ai, ped0 = v.driver;
    const why = this.why(true); if (why) { G.hud.help(why, 4); if (G.police && G.police.level > 0) this._say(ped0, 'refuse'); return false; }
    if (!drv0 || !ped0 || ped0 === 'player') return false;
    const c = this.call, called = !!(c && c.v === v);
    if (c && !called) this.cancel(null); // you took a different cab
    if (c && called) { if (c.blip) G.markers.removeBlip(c.blip); this.call = null; }
    drv0.halt(1e9); drv0.onShotCb = () => this._shotAt(v); drv0.fare = null; drv0.s0 = Math.min(drv0.s0, 0.9); drv0.aMax = Math.max(drv0.aMax, 2.6); v.hazard = true; v.taxiFree = false; v.cab = 'ride'; v.persist = true; ped0.persist = true; ped0.cabbie = true;
    // the door nearest the player, if he can stand at it
    const lat = (P.x - v.x) * Math.cos(v.yaw) - (P.z - v.z) * Math.sin(v.yaw); let side = lat >= 0 ? 1 : -1; if (!this._doorFree(v, side) && this._doorFree(v, -side)) side = -side;
    this.seq = { kind: 'board', v, drv: drv0, ped: ped0, side, ph: 0, t: 0, T: 0 };
    P.controlLocked = true; P.aiming = false; if (P.leaveCover) P.leaveCover();
    this.view = 0; this.orbit = 0; this.pitchO = 0; this.cam = null; this.shot = null; this.stat.rides++;
    return true;
  }
  // walk to the back door, open it, sit down, pull it shut
  _boardTick(dt) {
    const q = this.seq, P = G.player, v = q.v, ch = P.ch; q.t += dt; q.T += dt;
    if (P.dead || v.removed || v.dead || v.exploded || !v.driver || v.driver !== q.ped || q.ped.dead || (G.police && G.police.level > 0) || q.T > 9) { this._abortSeq(); return; }
    q.drv.halt(1e9); P.controlLocked = true;
    this._door(v, q.side, _d); const dx = _d.x - P.x, dz = _d.z - P.z, d = Math.hypot(dx, dz);
    if (q.ph === 0) { // to the door
      if (d < 0.45 || q.t > 3.2) { if (d > 0.45) { P.x = _d.x; P.z = _d.z; P.y = M.groundHeight(P.x, P.z, P.y); } P.autoMove = null; P.vx = P.vz = 0; q.ph = 1; q.t = 0; P.riding = this; P.yaw = v.yaw - q.side * Math.PI / 2; ch.anim = 'enterCar'; ch.actionT = 0; ch.actionLen = 0.75; ch.carSide = q.side; if (v.setRearDoor) v.setRearDoor(q.side, 1); if (G.audio) G.audio._own && G.audio.ready ? G.audio._own('door_open', 0.5, { rev: 0.1 }) : G.audio.play('door', 0.4); }
      else { const k = Math.min(1, d / 1.2) * 0.8 + 0.2; P.autoMove = { x: dx / d * k, z: dz / d * k }; }
    } else if (q.ph === 1) { // the door swings open, a hand on it
      ch.x = P.x; ch.z = P.z; ch.y = P.y; ch.yaw = P.yaw;
      if (q.t > 0.55) { q.ph = 2; q.t = 0; this._seat(q); if (q.ped.dead) return; const h = G.sky ? G.sky.hour : 12; this._say(q.ped, h > 5 && h < 11.5 ? 'greetAM' : 'greet'); }
    } else if (q.ph === 2) { // sliding in (the character seat pass plays the transition)
      this._place();
      if (q.t > 0.75) { q.ph = 3; q.t = 0; if (v.setRearDoor) v.setRearDoor(q.side, 0); if (G.audio && G.audio.ready && G.audio._own) G.audio._own('door_close', 0.9, { rev: 0.15 }); }
    } else { this._place(); if (q.t > 0.5) { this.seq = null; v.hazard = false; this._ask(); } }
    this._seqCam(dt);
  }
  // into the back seat: the body rides as a passenger (character.js seats it), the position follows the cab
  _seat(q) {
    const P = G.player, v = q.v;
    const seat = { ch: P.ch, seat: q.side > 0 ? 2 : 3, isPlayer: true, get dead() { return P.dead; }, get x() { return P.x; }, get z() { return P.z; }, get y() { return P.y; }, damage: (a, b, k) => P.damage(a, b, k) };
    this.ride = { v, drv: q.drv, ped: q.ped, seat, side: q.side, dest: null, t: 0, cov: 0, px: v.x, pz: v.z, hurry: false, hurryPaid: 0, skipFree: false, best: Infinity, still: 0, mission0: !!(G.missions && G.missions.active), state: 'menu', kerb: null, chatT: rand(14, 24), holdT: 0, quote: 0, len0: 0, hp0: v.health };
    P.riding = this; P.controlLocked = true; P.aiming = false; P.autoMove = null; P.vx = P.vz = 0; P.ch.visible = false; P.ch.anim = 'sit'; v.passengers.push(seat);
    if (G.audio) G.audio.setMusic('radio');
    try { if (G.hud && G.audio && G.settings.radio && G.audio.station < 4) G.hud.radioName(this._station(), G.audio.trackName()); } catch (e) { /* ignore */ }
    this._place();
  }
  _station() { const A = G.audio; return A && A.ready && A.station < 4 ? ['VALENCIA FM 98.1', 'NARROWS 88.3', 'ELYSIUM 104.5', 'MIDNIGHT BAY 91.9'][A.station] : 'Radio off'; }
  _abortSeq() {
    const q = this.seq; if (!q) return; this.seq = null; const P = G.player, v = q.v;
    P.autoMove = null; if (this.ride) { this.end('never'); return; }
    P.riding = null; P.controlLocked = false; P.ch.visible = true; if (v && !v.removed) { if (v.setRearDoor) v.setRearDoor(q.side, 0); v.hazard = false; this._release(v, q.drv, q.ped); }
    if (G.cam && G.cam.mode === 'cine' && G.mode !== 'cutscene') { G.cam.endCine(); G.cam.snapBehind(P.yaw); }
  }
  // the camera for getting in: from the pavement behind the open door, so the whole move is in the picture
  _seqCam(dt) {
    const q = this.seq || (this.ride && this.ride.out), cam = G.cam; if (!q || !cam) return; const v = q.v, y = v.y;
    if (!q.cam) {
      const opts = [[q.side * (v.hw + 2.5), this._rearZ(v) - 3.5, 1.8], [q.side * (v.hw + 2.8), this._rearZ(v) + 3.4, 1.75], [-q.side * 1.2, -v.hl - 4.6, 2.3], [0, -v.hl - 5.5, 3.4]];
      for (const o of opts) { v.local(o[0], o[1], _d); if (!G.col.lineOfSight || G.col.lineOfSight(v.x, y + 1.5, v.z, _d.x, y + o[2], _d.z)) { q.cam = { x: _d.x, z: _d.z, y: y + o[2] }; break; } }
      if (!q.cam) { v.local(0, -v.hl - 4, _d); q.cam = { x: _d.x, z: _d.z, y: y + 3 }; }
    }
    v.local(q.side * v.hw * 0.75, this._rearZ(v) + 0.1, _d); _v.set(q.cam.x, q.cam.y, q.cam.z); _l.set(_d.x, y + 1.0, _d.z); cam.setCine(_v, _l, 46, 0, 0.2, 0, 0); void dt;
  }

  // ================================================================ where to?
  async _ask(change = false) {
    const r = this.ride; if (!r || (r.state !== 'menu' && !change) || r.asking) return;
    const P = G.player, v = r.v, list = places(v.x, v.z), rows = [], quotes = [], base = change ? fareFor(r.cov) + (r.hurryPaid || 0) : 0;
    if (!change && P.money < fareFor(0)) { this._say(r.ped, 'broke'); G.hud.help(`The flag fall alone is ${fmtMoney(fareFor(0))}. The driver waves you out.`, 5); this.stat.broke = (this.stat.broke || 0) + 1; this.end('broke'); return; }
    for (const p of list) {
      const k = kerbNear(p.x, p.z), pts = k ? laneRouteBetween(v.x, v.z, k.ax, k.az, { fx: Math.sin(v.yaw), fz: Math.cos(v.yaw) }) : null, len = pts ? polyLen(pts) + hyp(k.ax, k.az, k.x, k.z) : hyp(p.x, p.z, v.x, v.z) * 1.3;
      const fare = change ? base + legFor(len) : fareFor(len), mins = Math.max(1, Math.round(len / 11 / 60)), poor = fare > P.money, near = len < 60;
      quotes.push({ p, k, len, fare });
      rows.push({ group: p.group, label: p.label, sub: `${p.sub} · ${fmtD(len)} · about ${mins} min`, fare, disabled: poor || near || !k, why: near ? 'You\'re already here' : poor ? `You have ${fmtMoney(P.money)}` : !k ? 'No road there' : '' });
    }
    { let at = 0; while (at < rows.length && rows[at].group === 'Your trip') at++; rows.splice(at, 0, { group: 'Your trip', label: 'Pick a place on the map…', sub: 'Put a marker on the map, then close it', map: true }); quotes.splice(at, 0, null); }
    rows.push(change ? { group: 'Anywhere else', label: 'Keep going', sub: r.dest ? 'Carry on to ' + r.dest.label.replace(/^Nearest /, 'the ') : '' } : { group: 'Anywhere else', label: 'Never mind — get out', sub: 'No charge' });
    r.asking = true;
    const i = await destMenu(`${CO} · WHERE TO?`, change ? `On the meter so far: <b>${fmtMoney(base)}</b>. You have <b>${fmtMoney(P.money)}</b>.` : `Flag fall ${fmtMoney(fareFor(0))} plus ${fmtMoney(20)} a kilometre. You have <b>${fmtMoney(P.money)}</b>.`, rows);
    if (this.ride !== r) return; r.asking = false; P.controlLocked = true;
    if (i === -2) { if (r.state !== (change ? 'go' : 'menu')) return; if ((r.reasks = (r.reasks || 0) + 1) < 40) this._ask(change); else if (!change) this.end('never'); return; } // (shut by something else: put it back)
    if (i >= 0 && rows[i].map) { this._mapPick(change); return; }
    if (i >= 0 && i < quotes.length && quotes[i]) { this._go(quotes[i], change); return; }
    if (!change) this.end('never');
  }
  // the pause map: put a waypoint down, close the map, and that is where the cab goes
  _mapPick(change) {
    const r = this.ride, v = r.v, way0 = G.hud.waypoint ? { x: G.hud.waypoint.x, z: G.hud.waypoint.z } : null;
    G.hud.setWaypoint(null); r.mapPick = true; let opened = false, tries = 0;
    const wait = () => {
      if (this.ride !== r) return;
      if (!opened) { if (!G.menus.open) G.menus.pause('map'); if (G.menus.open) { opened = true; G.hud.help('Put a marker on the map for the driver, then close the map.', 6); } else if (++tries > 40) { r.mapPick = false; this._ask(change); return; } setTimeout(wait, 60); return; }
      if (G.menus && G.menus.open) { setTimeout(wait, 150); return; }
      r.mapPick = false; G.player.controlLocked = true; const w = G.hud.waypoint;
      if (!w) { if (way0) G.hud.setWaypoint(way0.x, way0.z); this._ask(change); return; }
      const k = kerbNear(w.x, w.z), pts = k ? laneRouteBetween(v.x, v.z, k.ax, k.az, { fx: Math.sin(v.yaw), fz: Math.cos(v.yaw) }) : null, len = pts ? polyLen(pts) + hyp(k.ax, k.az, k.x, k.z) : hyp(w.x, w.z, v.x, v.z) * 1.3;
      const q = { p: { id: 'map', label: 'Your marker', sub: M.streetAt(w.x, w.z), x: w.x, z: w.z }, k, len, fare: change ? fareFor(r.cov) + (r.hurryPaid || 0) + legFor(len) : fareFor(len) };
      if (!k || q.fare > G.player.money || len < 60) { G.hud.help(!k ? 'The driver can\'t get there.' : len < 60 ? 'That\'s right here.' : `That's ${fmtMoney(q.fare)}. You have ${fmtMoney(G.player.money)}.`, 4); this._ask(change); return; }
      this._go(q, change);
    };
    setTimeout(wait, 30);
  }
  _go(q, change = false) {
    const r = this.ride; if (!r) return;
    r.dest = q.p; r.kerbRaw = q.k; r.kerb = kerbFree(q.k); r.len0 = q.len; r.state = 'go'; r.best = Infinity; r.still = 0; r.rechecked = false; r.skipFree = false; r.pushAt = null;
    if (change) { r.quote = fareFor(r.cov) + legFor(q.len); this.stat.changes = (this.stat.changes || 0) + 1; } else { r.quote = q.fare; r.t = 0; r.cov = 0; r.px = r.v.x; r.pz = r.v.z; }
    if (!this._route(r.drv, r.kerb, r.hurry ? HURRY : SPEED)) { r.skipFree = true; G.hud.help('The driver can\'t find a way there. You can skip the trip for the fare alone.', 5); }
    if (r.hurry) { r.drv.ignoreTraffic = true; r.drv.maxSpeed = HURRY; }
    r.drv.indT = 2; r.drv.indDir = 1; r.v.hazard = false;
    this.ui.key = '';
  }

  // ================================================================ the ride
  _left() { const r = this.ride; if (!r || !r.kerb) return 0; const d = r.drv; try { return d && d.wps && d.wps.length ? Math.max(0, d._distToEnd() - 5) : hyp(r.v.x, r.v.z, r.kerb.x, r.kerb.z); } catch (e) { return 0; } }
  _fareNow() { const r = this.ride; if (!r) return 0; return Math.min(r.quote || 0, fareFor(r.cov)) + (r.hurryPaid || 0); }
  _skipPrice() { const r = this.ride; return r.skipFree ? 0 : skipFor(this._left()); }
  _act(id) {
    const r = this.ride; if (id === 'view') { this._cycle(); return; } if (id === 'radio') { this._radio(1); return; }
    if (!r || r.state !== 'go' || r.skipping) return;
    const P = G.player;
    if (id === 'hurry') {
      if (r.hurry) { r.hurry = false; r.drv.ignoreTraffic = false; r.drv.maxSpeed = SPEED; r.drv.routeSpeed = SPEED; if (G.audio) G.audio.play('click', 0.4); this.ui.key = ''; return; }
      const fee = hurryFor(r.len0); if (!r.hurryPaid && fee > P.money - (r.quote || 0)) { G.hud.help(`Hurrying costs ${fmtMoney(fee)} on top of the fare.`, 3); if (G.audio) G.audio.play('deny', 0.5); return; }
      r.hurry = true; if (!r.hurryPaid) r.hurryPaid = fee; r.drv.ignoreTraffic = true; r.drv.maxSpeed = HURRY; r.drv.routeSpeed = HURRY; r.drv.aMax = Math.max(r.drv.aMax, 3.4);
      this._say(r.ped, 'hurry'); if (G.audio) G.audio.horn(r.v);
      this.ui.key = ''; return;
    }
    if (id === 'skip') {
      const left = this._left(), price = (r.quote || 0) + (r.hurryPaid || 0) + this._skipPrice();
      if (price > P.money) { G.hud.help(`Skipping costs ${fmtMoney(price)} in all. You have ${fmtMoney(P.money)}.`, 3); if (G.audio) G.audio.play('deny', 0.5); return; }
      this._skip(left, price); return;
    }
    if (id === 'stop') { this._stopHere(); return; }
    if (id === 'dest') { this._ask(true); }
  }
  _cycle() { this.view = (this.view + 1) % 3; this.cam = null; this.shot = null; if (G.hud && G.hud.flashLabel) G.hud.flashLabel(VIEWS[this.view].toUpperCase()); if (G.audio) G.audio.play('click', 0.3); this.ui.key = ''; }
  _radio(dir) { const A = G.audio; if (!A || !A.nextStation) return; A.nextStation(dir); try { if (G.hud) G.hud.radioName(this._station(), A.station < 4 ? A.trackName() : ''); } catch (e) { /* ignore */ } this.ui.key = ''; }
  // fade out, the kerb at the far end, the clock moves on by the time the trip would have taken
  _skip(left, price) {
    const r = this.ride, P = G.player; if (!r || r.skipping) return; r.skipping = true; r.skipT = 0; r.skipPrice = price; this.stat.skips = (this.stat.skips || 0) + 1;
    G.hud.fade(1, 0.45, () => {
      if (this.ride !== r) { G.hud.fade(0, 0.5); return; }
      const k = r.kerb, v = r.v;
      if (k && !v.removed) {
        v.x = k.x; v.z = k.z; v.y = M.groundHeight(k.x, k.z); v.yaw = k.yaw; v.vx = v.vz = 0; v.vf = 0; if (v.vy !== undefined) v.vy = 0; v.pitch = 0; v.roll = 0; v.wake && v.wake();
        r.drv.wps.length = 0; r.drv.halt(1e9); r.drv.onArrive = null;
        const secs = left / 10.5 + 20, sky = G.sky; if (sky) { let h = sky.hour + secs * (sky.timeScale || 1 / 60); if (h >= 24) { h -= 24; sky.dayCount++; if (G.economy && G.economy.onNewDay) try { G.economy.onNewDay(); } catch (e) { console.error(e); } } sky.setTime(h); }
        r.cov = r.len0 + r.cov; r.skipped = true; r.skipSecs = secs;
      }
      this._place(); this.cam = null; this.shot = null; this._camera(0.016, true);
      setTimeout(() => { if (this.ride === r) this._arrive(price); G.hud.fade(0, 0.6); }, 650);
    });
    void P;
  }
  _stopHere() {
    const r = this.ride; if (!r || r.state !== 'go') return;
    r.state = 'stopping'; r.stopFare = Math.min(r.quote || 0, fareFor(r.cov)) + (r.hurryPaid || 0); r.drv.halt(1e9); r.drv.wps.length = 0; r.v.hazard = true; G.hud.help('The driver pulls over.', 2); this.ui.key = '';
  }
  // out of a moving or standing cab without paying: the driver is not having it
  _bail() {
    const r = this.ride; if (!r) return; const P = G.player, v = r.v, sp = v.speed, owed = Math.max(fareFor(0), this._fareNow());
    this.stat.dodges++; this.stat.lastDodge = { owed, speed: +sp.toFixed(1) };
    this.end('dodge');
    if (sp > 7 && !P.dead) { P.state = 'ragdoll'; P.ragT = 1.1; P.ch.anim = 'ragdoll'; P.ch.actionT = 0; P.vx = v.vx * 0.6; P.vz = v.vz * 0.6; P.vy = 3; P.onGround = false; P.damage(sp * 0.9, null, 'fall'); }
    G.hud.help(`You ran out on a ${fmtMoney(owed)} fare.`, 4);
    this._dodged(v, r.drv, r.ped);
  }
  // a fare not paid: he stops, leans on the horn and shouts; some get out swinging, most get on the phone to the police
  // (the driver is the witness: point a gun at him or be gone before the call goes through), the rest just drive off
  _dodged(v, drv, ped) {
    const P = G.player; if (!drv || drv.released || !ped || ped.dead || ped.removed || v.removed) { this._release(v, drv, ped); return; }
    drv.wps.length = 0; drv.halt(2.5); v.hazard = true; if (G.audio) G.audio.horn(v);
    if (G.police) G.police.crime('fareDodge', P.x, P.z);
    setTimeout(() => {
      if (v.removed || v.dead || ped.dead || ped.removed || v.driver !== ped || drv.released || this.ride || G.mode !== 'play') { this._release(v, drv, ped); return; }
      this._say(ped, 'dodge'); if (G.audio) G.audio.horn(v);
      const far = hyp(v.x, v.z, P.x, P.z) > 45, r = Math.random();
      this._release(v, drv, ped); // (back to an ordinary cab: he drives off when he is done)
      if (far || v.speed > 3 || drv.released) return;
      if (ped.temper === 'hothead' && r < 0.7) { drv._getOut('rage'); this.stat.dodgeWhat = 'fight'; return; }
      if (r < 0.7 && ped.leaveVehicle && ped.callCops) { // out of the cab and on the phone
        drv.out = { kind: 'fare', t: 0, ped, dur: 6, back: false }; v.hazard = true; v.indicator = 0; ped.leaveVehicle(1); ped.persist = true;
        ped.alarmByP = true; ped._witness && ped._witness(); ped.callCops('fareDodge', P.x, P.z); drv.out.dur = (ped.callDur || 4) + 0.8; this.stat.dodgeWhat = 'call';
      } else this.stat.dodgeWhat = 'shout';
    }, 1100);
  }
  _arrive(fare) {
    const r = this.ride; if (!r) return; const P = G.player, due = Math.max(0, Math.round(fare)), pay = Math.min(P.money, due);
    if (pay > 0) { G.economy.spend(pay); this.stat.spent += pay; }
    this.stat.last = { fare: pay, due, dest: r.dest ? r.dest.id : null, x: r.v.x, z: r.v.z, kx: r.kerb ? r.kerb.x : null, kz: r.kerb ? r.kerb.z : null, tx: r.dest ? r.dest.x : null, tz: r.dest ? r.dest.z : null, hurry: !!r.hurryPaid, skipped: !!r.skipped, t: +r.t.toFixed(1), quote: r.quote, secs: r.skipSecs || 0 };
    G.hud.toast(CO, `Fare ${fmtMoney(pay)}${r.hurryPaid ? ' · hurried' : ''}${r.skipped ? ' · trip skipped' : ''}`, '#ffd23d', 3);
    if (pay < due) { // could not cover it: he takes what there is, and has something to say
      G.hud.help(`You were ${fmtMoney(due - pay)} short. The driver is not happy.`, 4); this.stat.short = (this.stat.short || 0) + 1;
      const v = r.v, drv = r.drv, ped = r.ped; this.end('short'); this._say(ped, 'broke'); if (pay < due * 0.5) this._dodged(v, drv, ped); else this._releaseLater(v, drv, ped, 1600);
      return;
    }
    this._say(r.ped, 'thanks');
    this.end('arrived');
  }
  // out of the back on the pavement side, the door swings shut behind, the cab pulls away
  end(why = 'done') {
    const r = this.ride; if (!r) return; this.ride = null; const P = G.player, v = r.v; this._log('ride end', why, 'state', r.state, 't', r.t, 'cov', r.cov, 'hp', v.health, '/', r.hp0, 'left', r.best);
    if (this.seq) { this.seq = null; P.autoMove = null; }
    const i = v.passengers.indexOf(r.seat); if (i >= 0) v.passengers.splice(i, 1);
    P.riding = null; P.ch.visible = true; P.controlLocked = false;
    if (G.shops && G.shops.ui && G.shops.ui.open && !r.mapPick) G.shops.ui.close();
    let side = 0;
    if (!v.removed && !P.dead) {
      // the kerb side first (the right), then the side he got in on, then behind the cab
      for (const s of [-1, 1]) if (this._doorFree(v, s)) { side = s; break; }
      if (side) { this._door(v, side, _d); P.teleport(_d.x, _d.z, v.yaw + side * 0.6); }
      // held up short of the kerb out in the lanes (a parked ambulance, a jam): he steps across onto the pavement, not into traffic
      const k = r.kerb; if (k && (why === 'arrived' || why === 'short') && M.isRoad(P.x, P.z) !== 0) { const rr = right({ x: k.dx, z: k.dz }), al = (v.x - k.x) * k.dx + (v.z - k.z) * k.dz, lat = (v.x - k.x) * rr.x + (v.z - k.z) * rr.z; if (lat < -2.2) for (const w of [2.6, 3.4, 1.9]) { const px = k.x + k.dx * al + rr.x * w, pz = k.z + k.dz * al + rr.z * w; if (M.isRoad(px, pz) === 0 && !G.col.pointBlocked(px, pz, 0.32, M.groundHeight(px, pz) + 0.3, M.groundHeight(px, pz) + 1.6)) { P.teleport(px, pz, k.yaw); this.stat.toPavement = (this.stat.toPavement || 0) + 1; break; } } }
      else P.teleport(v.x - Math.sin(v.yaw) * (v.hl + 1), v.z - Math.cos(v.yaw) * (v.hl + 1), v.yaw);
      if (side && v.setRearDoor && why !== 'dodge') { v.setRearDoor(side, 1); setTimeout(() => { if (!v.removed) v.setRearDoor(side, 0); }, 650); }
    } else if (!P.dead) { P.teleport(P.x, P.z, P.yaw); }
    if (G.cam && !(G.missions && G.missions.ctx && G.missions.ctx.cineOn) && G.mode !== 'cutscene') { G.cam.endCine(); G.cam.snapBehind(side ? v.yaw + side * 0.3 : P.yaw); } // (a mission's own shot is left alone; otherwise from behind him, the cab alongside)
    if (G.audio && !P.inVehicle && !P.interior) G.audio.setMusic('off');
    if (G.audio && why !== 'never' && why !== 'reset') G.audio.play('door', 0.5);
    drawPanel(this.ui, { on: false });
    this.stat.endWhy = why; this.stat.endSide = side;
    if (v.removed || v.dead) { if (r.ped && !r.ped.removed) r.ped.persist = false; return; }
    if (why === 'dodge' || why === 'short') return; // (_dodged deals with the cab)
    if (why === 'wanted' || why === 'attacked') { r.drv.haltT = 0; this._release(v, r.drv, r.ped); if (r.drv && !r.drv.released) r.drv.panic(10); }
    else { v.hazard = false; this._releaseLater(v, r.drv, r.ped, why === 'never' || why === 'broke' ? 1200 : 1900); }
  }
  _rideTick(dt) {
    const r = this.ride, P = G.player, v = r.v; r.t += dt;
    P.controlLocked = true; P.ch.visible = false;
    // it's over: dead, wrecked, the driver's gone, the police, a mission
    if (P.dead) { this.end('dead'); return; }
    if (v.removed || v.dead || v.exploded || v.health < v.maxHealth * 0.15 || v.burning > 0.3 || v.inWater) { G.hud.help('The cab is wrecked. Get clear!', 4); this.end('wrecked'); return; }
    const ped = r.ped; if (!ped || ped.dead || ped.removed || v.driver !== ped) { this.end('driver'); return; }
    if (G.police && G.police.level > 0) { this._say(ped, 'out'); G.hud.help('The driver throws you out: <b>no cops in his cab</b>.', 4); this.end('wanted'); return; }
    const ms = G.missions; if (ms && ms.active && (!r.mission0 || ms.active.noTaxi || (ms.ctx && (ms.ctx.noTaxi || ms.ctx.cineOn)))) { if (r.state === 'go' && !r.skipping) { const f = Math.min(r.quote || 0, fareFor(r.cov)); this.stat.missionEnd = true; if (f > 0 && P.money >= f) G.economy.spend(f); } this.end('mission'); return; }
    if (((r.shots || 0) >= 4 || v.health < Math.min(r.hp0 - 1, v.maxHealth * 0.3)) && r.state === 'go' && !r.skipping) { this._say(ped, 'out'); G.hud.help('"That\'s it, out!" The cab has taken too much.', 4); this.end('attacked'); return; }
    this._place();
    // the meter
    const dm = hyp(v.x, v.z, r.px, r.pz); if (dm < 30) r.cov += dm; r.px = v.x; r.pz = v.z;
    if (r.state === 'menu') { r.drv.halt(1e9); this._panel(); return; }
    if (r.state === 'stopping') { r.drv.halt(1e9); r.stopT = (r.stopT || 0) + dt; if (v.speed < 0.8 || r.stopT > 6) this._arrive(r.stopFare); this._panel(); return; }
    if (r.skipping) { r.skipT = (r.skipT || 0) + dt; if (r.skipT > 5) { this._log('skip timed out'); this._arrive(r.skipPrice || r.quote + (r.hurryPaid || 0)); if (G.hud) G.hud.fade(0, 0.4); return; } } // (the fade never came back: arrive anyway)
    if (r.state !== 'go' || r.skipping) { this._panel(); return; }
    let k = r.kerb; const dk = hyp(v.x, v.z, k.x, k.z), last = dk < 42; // (the last stretch is driven by the rules: round a stopped car, in to the kerb)
    // progress: a cab that cannot get on offers the skip for the fare alone
    const left = this._left(); if (left < r.best - 2) { r.best = left; r.still = 0; } else r.still += dt;
    if (r.still > 6 && r.still - dt <= 6 && !last) { r.drv.ignoreTraffic = true; r.pushAt = left; this._say(ped, 'stuck'); if (G.audio) G.audio.horn(v); } // go round whatever blocks the way
    if (r.still > 13 && r.still - dt <= 13) { this._route(r.drv, r.kerb, r.hurry ? HURRY : SPEED); r.drv.ignoreTraffic = true; r.pushAt = left; } // plan again
    if (r.pushAt != null && left < r.pushAt - 30) { r.pushAt = null; if (!r.hurry && !(r.scare > 0)) r.drv.ignoreTraffic = false; } // clear of it: back to the rules
    if (r.still > 24 && !r.skipFree) { r.skipFree = true; G.hud.help('The driver is stuck. <b>Skip the trip</b> for the fare alone, no extra.', 5); this.ui.key = ''; }
    if (r.still > 70 && !this.dbgCam) { this._log('gave up: left', left); this._stopHere(); G.hud.help('The driver gives up: you pay for the distance so far.', 5); this._panel(); return; } // (never stuck in a cab that will not move)
    if (r.scare > 0) { r.scare -= dt; r.drv.ignoreTraffic = !last; r.drv.maxSpeed = last ? SPEED : HURRY; if (r.scare <= 0 && !r.hurry) { r.drv.ignoreTraffic = false; r.drv.maxSpeed = SPEED; } }
    else if (r.hurry) { r.drv.ignoreTraffic = !last; r.drv.maxSpeed = last ? SPEED : HURRY; }
    else if (r.pushAt != null && last) { r.pushAt = null; r.drv.ignoreTraffic = false; }
    if (dk < 90 && !r.rechecked && r.kerbRaw) { r.rechecked = true; const k2 = kerbFree(r.kerbRaw, v); if (hyp(k2.x, k2.z, k.x, k.z) > 1) { r.kerb = k = k2; this._route(r.drv, k2, r.hurry ? HURRY : SPEED); if (r.hurry) r.drv.ignoreTraffic = !last; } } // parked cars at the far end come into being as you get near
    r.slow = v.speed < 0.5 && dk < 22 ? (r.slow || 0) + dt : 0;
    if (r.slow > 1.5 && r.slow - dt <= 1.5) this._why('ride standing', v, r.drv, k);
    if (this._atStop(v, r.drv, k) || (r.slow > 0.8 && dk <= 3) || (r.slow > 2.5 && dk < 8) || r.slow > 6 || this._shortOf(r.drv, r.still, dk, 26)) { this._log('ride arrive dk', dk, 'slow', r.slow, 'dbl', k.dbl ? 1 : 0, 'lead', r.drv.lead ? (r.drv.lead.type || 'ped') : '-', 'gap', r.drv.leadGap < 1e8 ? r.drv.leadGap : -1); r.drv.halt(1e9); this._arrive(r.quote + (r.hurryPaid || 0)); return; }
    this._afterBypass(r, r.drv, k);
    if (r.drv.wps.length === 0 && dk >= 9 && r.drv.haltT <= 0) { this._route(r.drv, k, r.hurry && !last ? HURRY : SPEED); if (r.hurry) r.drv.ignoreTraffic = !last; }
    // the odd remark from the front seat
    r.chatT -= dt; if (r.chatT <= 0) { r.chatT = rand(26, 44); if (!r.hurry && !(r.scare > 0)) this._say(ped, G.sky && G.sky.w && G.sky.w.rain > 0.4 && chance(0.6) ? 'rain' : 'chat'); }
    // input: hurry, skip, stop here (hold it to jump out), a new destination, the radio (keys, pad, or the panel's buttons)
    const inp = G.input, free = !(G.hud && G.hud.phoneOpen) && !(G.menus && G.menus.open) && !(G.shops && G.shops.ui && G.shops.ui.open);
    if (free) {
      const k1 = inp.hitKeys, pad = (i) => inp.rawHit && inp.rawHit(i), stopDown = inp.keys.has('KeyF') || inp.keys.has('KeyE') || (inp.raw && inp.raw.down[3]) || !!(inp.t && inp.t.btn && inp.t.btn.action);
      if (k1.has('KeyH') || pad(1)) this._act('hurry');
      else if (k1.has('Space') || k1.has('Enter') || pad(0)) this._act('skip');
      else if (k1.has('KeyG') || pad(13)) this._act('dest');
      else if (k1.has('KeyT') || pad(15)) this._radio(1); else if (pad(14)) this._radio(-1);
      if (this.ride !== r) return;
      // the stop button: let go quickly and the driver pulls over; keep it down and you are out of the door, fare unpaid
      if ((k1.has('KeyF') || k1.has('KeyE') || pad(3) || (inp.t && inp.t.hit && inp.t.hit.action)) && r.holdT === 0) r.holdT = 0.001;
      if (r.holdT > 0) { if (stopDown) { r.holdT += dt; if (r.holdT > 0.95) { this._bail(); return; } } else { const tap = r.holdT < 0.5; r.holdT = 0; if (tap) this._act('stop'); } }
    } else r.holdT = 0;
    this._panel();
  }
  _panel() {
    const r = this.ride, on = !!r && !this.seq && !(G.hud && (G.hud.cinema || !G.hud.visible)) && !(G.menus && G.menus.open) && !(G.shops && G.shops.ui && G.shops.ui.open);
    if (!on) { drawPanel(this.ui, { on: false }); return; }
    const go = r.state === 'go' && !r.skipping, left = go ? this._left() : 0;
    drawPanel(this.ui, { on: true, go, fare: this._fareNow() - (r.hurryPaid || 0), extra: r.hurryPaid || 0, left, eta: left / (r.hurry ? 17 : 10.5) + 6, dest: r.dest ? r.dest.label.replace(/^Nearest /, 'the ') + (r.dest.sub ? ' · ' + String(r.dest.sub).split(' · ')[0] : '') : '', hurry: r.hurry, hurryFee: hurryFor(r.len0 || 0), skip: go ? this._skipPrice() : 0, skipFree: r.skipFree, stopping: r.state === 'stopping', view: VIEWS[this.view], station: this._station(), note: r.state === 'menu' ? 'Pick a destination.' : '', hold: go ? clamp((r.holdT - 0.3) / 0.65, 0, 1) : 0 });
  }
  // the player rides with the cab: the body sits in the back (character seat pass), the position follows the car
  _place() { const r = this.ride, P = G.player, v = r.v; P.x = v.x; P.z = v.z; P.y = v.y; P.yaw = v.yaw; P.vx = P.vz = P.vy = 0; }
  // the passenger camera: behind the cab (orbit with the look stick), cinematic cuts from the roadside and alongside,
  // or Vincent's own eyes in the back seat (look around with the stick or the mouse)
  _camera(dt, snap = false) {
    const r = this.ride, v = r.v, cam = G.cam, inp = G.input; if (!cam) return;
    if (this.dbgCam) { const o = this.dbgCam; v.local(o[0], o[1], _d); _v.set(_d.x, v.y + o[2], _d.z); v.local(o[3], o[4], _d); _l.set(_d.x, v.y + o[5], _d.z); r.seat.ch = G.player.ch; cam.setCine(_v, _l, o[6] || 50, 0, 0, 0, 0); return; } // (test shots: a camera in the cab's own frame)
    const uiOpen = (G.hud && G.hud.phoneOpen) || (G.shops && G.shops.ui && G.shops.ui.open);
    if (!uiOpen && (inp.hitKeys.has('KeyV') || (inp.rawHit && inp.rawHit(2)) || (inp.t && inp.t.hit && inp.t.hit.camera))) this._cycle();
    inp.look(_look, dt); if (!uiOpen) { this.orbit -= _look.x * 0.0024 * (G.settings.sens || 1); this.pitchO = clamp(this.pitchO + _look.y * 0.0018 * (G.settings.sens || 1), -0.3, 0.6); }
    const view = r.state === 'menu' ? 0 : this.view;
    if (view !== 2 && Math.abs(_look.x) < 0.01) this.orbit = damp(this.orbit, 0, 0.6, dt);
    if (view === 2) this.orbit = clamp(this.orbit, -2.3, 2.3);
    r.seat.ch = view === 2 ? null : G.player.ch; // (his own head is not in his own eyes)
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), y = v.y;
    let px, py, pz, lx, ly, lz, fov = 60, hard = snap;
    if (view === 0) { const a = v.yaw + Math.PI + this.orbit, d = 7.6, h = 2.6 + this.pitchO * 5; px = v.x + Math.sin(a) * d; pz = v.z + Math.cos(a) * d; py = y + h; lx = v.x + fx * 2.5; ly = y + 1.1; lz = v.z + fz * 2.5; fov = 58; }
    else if (view === 2) { const g = G.vehicles.geo && G.vehicles.geo[v.type], s = g && g.seats && g.seats[r.seat.seat]; v.local(s ? s[0] : -0.36 * r.side, (s ? s[2] : -0.75) - 0.1, _d); px = _d.x; pz = _d.z; py = y + (s ? s[1] : 0.42) + 0.64; const a = v.yaw + this.orbit; lx = px + Math.sin(a) * 10; lz = pz + Math.cos(a) * 10; ly = py - 0.6 - this.pitchO * 6; fov = 68; hard = true; }
    else { // cinematic: a handful of shots, cut every few seconds (and whenever something gets in the way)
      let s = this.shot; const blocked = (qx, qy, qz) => G.col && G.col.lineOfSight && !G.col.lineOfSight(v.x, y + 1.5, v.z, qx, qy, qz);
      if (s) { s.t += dt; if (s.t > s.dur || (s.kind === 'road' && ((v.x - s.x) * fx + (v.z - s.z) * fz > 20 || hyp(v.x, v.z, s.x, s.z) > 75)) || (s.t > 0.4 && (s.chk = (s.chk || 0) + dt) > 0.3 && !(s.chk = 0) && blocked(s.cx, s.cy, s.cz))) s = null; }
      if (!s) {
        const n = (this.shotN = ((this.shotN || 0) + 1)), order = ['front', 'road', 'wheel', 'high', 'road', 'side', 'top'];
        for (let tries = 0; tries < 7 && !s; tries++) {
          const kind = order[(n + tries) % order.length], sd = (n + tries) % 2 ? 1 : -1; let q = null;
          if (kind === 'road') { const ahead = 20 + v.speed * 2.2; v.local(-sd * (v.hw + 5.5), ahead, _d); q = { kind, x: _d.x, z: _d.z, y: y + 1.5, fov: 40, dur: 9 }; }
          else if (kind === 'front') q = { kind, lx: sd * (v.hw + 2.1), lz: v.hl + 2.8, y: 0.8, tx: 0, tz: -0.4, ty: 1.0, fov: 50, dur: 6.5 };
          else if (kind === 'wheel') q = { kind, lx: sd * (v.hw + 1.5), lz: -v.hl - 0.6, y: 0.5, tx: sd * 0.4, tz: 3, ty: 0.9, fov: 62, dur: 5.5 };
          else if (kind === 'side') q = { kind, lx: sd * (v.hw + 4.6), lz: 0.6, y: 1.25, tx: 0, tz: 0.2, ty: 1.0, fov: 44, dur: 6 };
          else if (kind === 'high') q = { kind, lx: sd * 2.2, lz: -v.hl - 8.5, y: 5.6, tx: 0, tz: 5, ty: 0.8, fov: 52, dur: 7 };
          else q = { kind, lx: 0, lz: -5, y: 17, tx: 0, tz: 2, ty: 0, fov: 46, dur: 6 };
          if (q.lx !== undefined) { v.local(q.lx, q.lz, _d); q.cx = _d.x; q.cz = _d.z; q.cy = y + q.y; } else { q.cx = q.x; q.cz = q.z; q.cy = q.y; }
          if (blocked(q.cx, q.cy, q.cz) || (kind === 'road' && M.isRoad(q.x, q.z) !== 0)) continue;
          q.t = 0; s = q; hard = true;
        }
        if (!s) s = { kind: 'high', lx: 0, lz: -7, y: 3, tx: 0, tz: 3, ty: 1, fov: 56, dur: 3, t: 0 };
        this.shot = s;
      }
      if (s.kind === 'road') { px = s.x; pz = s.z; py = s.y; lx = v.x; lz = v.z; ly = y + 0.9; s.cx = px; s.cz = pz; s.cy = py; fov = clamp(s.fov * (22 / Math.max(10, hyp(v.x, v.z, s.x, s.z))) + 14, 20, 54); }
      else { v.local(s.lx, s.lz, _d); px = _d.x; pz = _d.z; py = y + s.y; s.cx = px; s.cz = pz; s.cy = py; v.local(s.tx, s.tz, _d); lx = _d.x; lz = _d.z; ly = y + s.ty; fov = s.fov; }
    }
    // keep the chase camera out of walls: pull in along the line to the car
    if (view === 0 && G.col && G.col.lineOfSight && !G.col.lineOfSight(v.x, y + 1.6, v.z, px, py, pz)) { for (let t = 0.85; t > 0.25; t -= 0.12) { const qx = v.x + (px - v.x) * t, qz = v.z + (pz - v.z) * t; if (G.col.lineOfSight(v.x, y + 1.6, v.z, qx, py, qz)) { px = qx; pz = qz; break; } } }
    const c = this.cam || (this.cam = { p: new THREE.Vector3(px, py, pz), l: new THREE.Vector3(lx, ly, lz) });
    if (hard || view === 2) { c.p.set(px, py, pz); c.l.set(lx, ly, lz); }
    else { const k = 1 - Math.exp(-dt * (view === 1 ? 14 : 7)), kl = 1 - Math.exp(-dt * 12); c.p.x += (px - c.p.x) * k; c.p.y += (py - c.p.y) * k; c.p.z += (pz - c.p.z) * k; c.l.x += (lx - c.l.x) * kl; c.l.y += (ly - c.l.y) * kl; c.l.z += (lz - c.l.z) * kl; }
    _v.copy(c.p); _l.copy(c.l); cam.setCine(_v, _l, fov, 0, view === 2 ? 0.25 : view === 1 ? 0.12 : 0, 0, 0);
  }

  // ================================================================ finding out that cabs exist
  // once: the firm texts a minute into free roam; once: the first free cab in sight explains the hail button
  _hints(dt) {
    const P = G.player, E = G.economy; if (!E || !E.flags) return;
    const ok = G.mode === 'play' && !P.dead && !P.interior && !P.inVehicle && !(G.missions && G.missions.active) && G.story && G.story.has && G.story.has('welcome') && !(G.hud && G.hud.cinema);
    if (!ok) return; this.freeT += dt;
    if (!E.flags.cabMsg && this.freeT > 55 && !(G.hud.helpT > 0)) {
      E.flags.cabMsg = true;
      G.hud.notify(CO, 'Need a ride? We run day and night, every district. Whistle for any yellow cab, or ring us: phone, Calls, Valencia Cab Co.', 'phone', 10);
      G.hud.help({ kbm: '<b>Taxis:</b> [[hail]] whistles for a yellow cab in the street. Or call one: [[phone]], then <b>Taxi</b>.', pad: '<b>Taxis:</b> [[hail]] whistles for a yellow cab in the street. Or call one: [[phone]], then <b>Taxi</b>.', touch: '<b>Taxis:</b> call one from the phone\'s <b>Taxi</b> tab.' }, 9);
    } else if (!E.flags.hailHint && this.freeT > 12 && this.hailable() && this.hailOk && !(G.hud.helpT > 1)) {
      E.flags.hailHint = true;
      G.hud.help({ kbm: 'A free cab. Press [[hail]] to <b>hail</b> it, then <b>hold</b> [[action]] by it to ride in the back.', pad: 'A free cab. Press [[hail]] to <b>hail</b> it, then <b>hold</b> [[action]] by it to ride in the back.', touch: 'A free cab. Tap HAIL, then hold ENTER by it to ride in the back.' }, 8);
    }
  }

  // ================================================================ per frame (after the vehicles, before the camera)
  update(dt) {
    const P = G.player; if (!P) return;
    try {
      const inp = G.input;
      if (this.wave > 0) { this.wave -= dt; if (this.wave <= 0 || P.inVehicle || P.dead) { this.wave = 0; if (P.ch.gest === 'hail') P.ch.gest = ''; } }
      if (this.hold) this._holdTick(dt);
      if (this.seq) this._boardTick(dt);
      if (this.call) this._callTick(dt);
      if (this.ride && !this.seq) { this._rideTick(dt); if (this.ride) this._camera(dt); }
      else if (!this.ride && this.panel.classList.contains('on')) drawPanel(this.ui, { on: false });
      if (this.ride && P.riding !== this) this.end('lost');
      // the street: who can be hailed, the hail button, and a cab always on its way past
      this.tickT -= dt;
      if (this.tickT <= 0) { this.tickT = 0.2; if (this._onFoot()) this._hailScan(); else this.hailCab = null; }
      if (this._onFoot() && (inp.hit('hail') || (this.hailCab && inp.lastDevice === 'touch' && inp.hit('action') && !P.findVehicle()))) this.hail();
      this.seedT -= dt; if (this.seedT <= 0) { this.seedT = 2.5; if (this._onFoot() && !this.call && !this.why()) { if (G.time - (this.seedAt || -99) > 13) { const n0 = this.stat.seeded; this._seed(); if (this.stat.seeded > n0) this.seedAt = G.time; } } }
      this._hints(dt);
    } catch (e) { console.error(e); if (this.ride) try { this.end('error'); } catch (e2) { /* ignore */ } if (this.seq) try { this._abortSeq(); } catch (e3) { /* ignore */ } this.seq = null; if (!this.ride && P.riding === this) { P.riding = null; P.controlLocked = false; P.autoMove = null; P.ch.visible = true; } }
  }
  // a load, a new game, a respawn: nothing carries over
  reset() {
    const P = G.player;
    if (this.seq && !this.ride) this._abortSeq(); this.seq = null;
    if (this.ride) { const r = this.ride; this.ride = null; const i = r.v.passengers.indexOf(r.seat); if (i >= 0) r.v.passengers.splice(i, 1); P.riding = null; P.ch.visible = true; P.controlLocked = false; P.autoMove = null; if (G.shops && G.shops.ui && G.shops.ui.open && r.asking) G.shops.ui._close(true); if (G.cam && G.cam.mode === 'cine') G.cam.endCine(); if (!r.v.removed) this._release(r.v, r.drv, r.ped, true); if (r.skipping && G.hud) G.hud.fade(0, 0.3); }
    if (this.call) this.cancel(null);
    drawPanel(this.ui, { on: false });
    this.hold = null; this.tap = null; this.hailCab = null; this.wave = 0; this.freeT = 0; this.seedAt = -99; if (P && P.ch && P.ch.gest === 'hail') P.ch.gest = '';
  }
}
const VIEWS = ['Chase cam', 'Cinematic', 'Back seat'];
void wrapAngle;
