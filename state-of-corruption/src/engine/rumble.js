// Controller rumble: short envelopes for gunfire (by weapon class), explosions, crashes, kerb strikes and damage taken,
// plus a faint engine idle while you drive and a buzz that grows with a tyre slide (vehphys.js feeds it every frame). Everything is mixed into one strong/weak pair per frame and sent with
// vibrationActuator.playEffect('dual-rumble'), only when the mix changes or the last effect is about to run out.
// Guarded throughout: pads without an actuator, browsers without the API and blocked frames simply stay still.
// Setting: G.settings.rumble (0 off, 0.5 low, 1 full).
import { G } from '../g.js';
import { clamp } from '../util.js';

// [strong, weak, ms] per weapon class
const GUN = { pistol: [0.22, 0.5, 70], smg: [0.12, 0.38, 55], rifle: [0.3, 0.55, 65], shotgun: [0.8, 0.95, 150], grenade: [0.1, 0.25, 60], melee: [0.25, 0.3, 60] };

export class Rumble {
  constructor() { this.ev = []; this.cur = [0, 0]; this.sentT = 0; this.log = null; this.slideA = 0; this.slideT = 0; }
  get enabled() { return (G.settings.rumble ?? 1) > 0 && !!(G.input && G.input.gp) && G.input.lastDevice === 'pad'; }
  pulse(strong, weak, ms) {
    if (!this.enabled || G.paused) return; const e = { s: clamp(strong, 0, 1), w: clamp(weak, 0, 1), t: ms / 1000, d: ms / 1000 };
    this.ev.push(e); if (this.ev.length > 12) this.ev.shift();
    // start it now, whatever the frame rate: the pad runs the effect for its full length on its own
    const k = G.settings.rumble ?? 1, s = Math.max(this.cur[0], e.s * k), w = Math.max(this.cur[1], e.w * k); if (s > this.cur[0] + 0.02 || w > this.cur[1] + 0.02) { this._send(s, w, Math.max(ms, 100)); this.holdUntil = performance.now() + Math.max(ms, 100) * 0.8; }
  }
  fire(w) { if (!w) return; const g = GUN[w.melee ? 'melee' : w.thrown ? 'grenade' : w.id] || GUN.pistol; this.pulse(g[0], g[1], g[2]); }
  explosion(x, z) { const P = G.player; if (!P) return; const d = Math.hypot(P.x - x, P.z - z), k = clamp(1 - d / 48, 0, 1); if (k > 0.02) this.pulse(0.35 + k * 0.65, 0.3 + k * 0.6, 260 + k * 480); }
  crash(imp) { const k = clamp((imp - 2) / 16, 0.08, 1); this.pulse(k, k * 0.7, 110 + k * 230); }
  kerb(m) { this.pulse(clamp(m * 0.5, 0.04, 0.25), clamp(m * 1.6, 0.14, 0.5), 80); }
  // continuous: how hard the player's tyres are sliding (0..1), sent every frame while driving
  slide(a) { this.slideA = clamp(a, 0, 1); this.slideT = performance.now(); }
  hurt(amount) { const k = clamp(amount / 40, 0.15, 0.9); this.pulse(k * 0.65, k, 90 + k * 120); }
  stop() { this.ev.length = 0; this._send(0, 0, 0); }
  update(dt) {
    const gp = G.input && G.input.gp;
    if (!gp) { this.ev.length = 0; this.cur[0] = this.cur[1] = 0; return; }
    let s = 0, w = 0;
    for (let i = this.ev.length - 1; i >= 0; i--) {
      const e = this.ev[i]; e.t -= dt; if (e.t <= 0) { this.ev.splice(i, 1); continue; }
      const k = e.t / e.d, env = k > 0.7 ? 1 : k / 0.7; // hold, then fall away
      s = Math.max(s, e.s * env); w = Math.max(w, e.w * env);
    }
    // engine idle: a low purr that rises a little with the revs
    const P = G.player, v = P && P.vehicle;
    if (v && P.state === 'vehicle' && v.engineOn && !v.dead && G.mode === 'play') { const rpm = clamp(v.rpm || 0, 0, 1); w = Math.max(w, 0.035 + rpm * 0.06); s = Math.max(s, rpm > 0.9 ? 0.04 : 0); }
    // tyre slide: a weak-motor buzz with a little of the strong one as it grows
    if (v && P.state === 'vehicle' && performance.now() - this.slideT < 250 && this.slideA > 0.02) { const a = this.slideA; w = Math.max(w, 0.08 + a * 0.32); s = Math.max(s, a * a * 0.18); }
    const on = this.enabled && !G.paused && !(G.menus && G.menus.open && G.menus.open !== 'result');
    const amt = on ? G.settings.rumble ?? 1 : 0; s *= amt; w *= amt;
    if (s < 0.01 && w < 0.01) { if ((this.cur[0] || this.cur[1]) && performance.now() >= (this.holdUntil || 0)) this._send(0, 0, 0); return; }
    const now = performance.now();
    if (now < (this.holdUntil || 0) && s <= this.cur[0] && w <= this.cur[1]) return; // a pulse is still playing on the pad
    if (Math.abs(s - this.cur[0]) > 0.04 || Math.abs(w - this.cur[1]) > 0.04 || now - this.sentT > 110) this._send(s, w, 160);
  }
  _send(s, w, ms) {
    this.cur[0] = s; this.cur[1] = w; this.sentT = performance.now();
    const gp = G.input && G.input.gp, act = gp && gp.vibrationActuator; if (!act) return;
    try {
      if (this.log) this.log.push([+s.toFixed(2), +w.toFixed(2), ms]);
      if (!ms) { if (act.reset) { const r = act.reset(); if (r && r.catch) r.catch(() => {}); } return; }
      const r = act.playEffect && act.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: s, weakMagnitude: w });
      if (r && r.catch) r.catch(() => {});
    } catch (e) { /* unsupported: stay still */ }
  }
}
