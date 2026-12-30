'use strict';
/* Magnus Vane. He sees only what his own follow-spot falls on, hears the rest, and cannot let anyone else's
   song play in his house. Beam colour is his mood: white strolling, amber curious, pink chasing.
   With his light out he is a statue, and you had better count the statues. */
const BEAM = { white: new THREE.Color('#fff0d8'), amber: new THREE.Color('#ffa21a'), pink: new THREE.Color('#ff1f5a') };
const HALF = 0.5, RANGE = 12;

class Vane {
  constructor(G) { this.G = G; this.x = 0; this.z = 0; this.yaw = 0; this.head = 0; this.col = BEAM.white.clone(); this.amb = new THREE.Color(); this.reset(LAIR[0] * C, LAIR[1] * C, 0); }
  reset(x, z, quiet) {
    this.x = x; this.z = z; this.state = 'patrol'; this.path = null; this.goal = null; this.aw = 0; this.lost = 0; this.timer = 0; this.quiet = quiet || 0; this.recent = [];
    this.sweepT = 0; this.stride = 0; this.stuck = 0; this.lx = x; this.lz = z; this.repath = 0; this.v = 0; this.sawHide = false; this.shaftLen = 6; this.pitch = 0.1; this.jams = 0; this.dist = 99; this.los = this.see = false; this.disc = null; this.lampK = 1; this.humT = 3; this.away = 0; this.ambT = 0; this.still = 14; this.poseName = 'walk'; this.hidden = false; this.nap = 0;
  }
  get D() { return DIFFS[this.G.S.diff]; }
  /* he gets quicker with every goal you finish */
  get rush() { return 1 + this.G.S.step * 0.018; }
  sees(x, z, low) { return clearSight(this.x, this.z, x, z, low, this.G.W.doors); }
  reach(x, z) { return Math.hypot(x - this.x, z - this.z); }
  hear(x, z, r) {
    if (['chase', 'caught', 'intro', 'burst'].includes(this.state)) return false;
    const d = this.reach(x, z) * (this.sees(x, z, false) ? 1 : 1.25), R = r * this.D.hear; if (d > R) return false;
    if (this.state === 'statue') { if (d < 3.4) this.burst(); return false; }
    if (this.state === 'trim' && d > R * 0.5) return false; if (this.goal && this.goal.flare && (this.state === 'lure' || this.state === 'trim')) return false;
    const j = (1 - d / R < 0.4 ? 2.0 : 0.6), a = Math.random() * TAU; this.lure({ x: x + Math.cos(a) * j, z: z + Math.sin(a) * j, kind: 'sound' }); return true;
  }
  lure(g) { if (this.state !== 'lure') { this.G.cue('notice'); Snd.notice(); } this.disc = null; this.state = 'lure'; this.goal = g; this.path = null; this.repath = 0; }
  /* he always announces himself before he runs */
  chase(hot) { if (this.state === 'chase') return; this.disc = null; this.state = 'chase'; this.path = null; this.lost = 0; this.repath = 0; this.sawHide = false; this.wind = hot ? 0 : this.D.wind; Snd.sting(); if (!hot) Snd.laugh(1.2); this.G.cue('chase'); this.G.shake(0.6); this.G.W.stutter = 0.7; }
  /* the statue comes off its plinth */
  burst() { if (this.state !== 'statue') return; this.state = 'burst'; this.timer = this.D.wind * 0.85; Snd.shriek(0.8); this.G.shake(0.9); this.G.W.stutter = 0.9; this.G.cue('statue'); this.G.S.scares++; }

  /* ---- senses ---- */
  sense(dt) {
    const G = this.G, p = G.pl, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz), dir = this.yaw + this.head, off = Math.abs(wrapAngle(Math.atan2(dx, dz) - dir)), los = !p.hide && d < 18 && this.sees(p.x, p.z, p.crouch); this.see = false; this.los = los; this.dist = d;
    if (this.state === 'statue') { this.away = d > 11 ? this.away + dt : 0; if (this.settled && los && d < (p.crouch ? 1.7 : 2.5)) this.burst(); return; }
    if (this.state === 'burst') return;
    /* a camera has all of his attention until he has posed, unless you walk into him */
    const vain = !!(this.goal && this.goal.flare) && (this.state === 'lure' || this.state === 'trim') && d > 1.3; if (vain) this.aw = Math.min(this.aw, 0.3);
    if (los && !vain) {
      let g = 0; if (off < HALF && d < RANGE) { g = lerp(4.2, 0.8, clamp(d / RANGE, 0, 1)) * (p.crouch ? 0.7 : 1) * (p.torch ? 1.35 : 1); this.see = true; } else if (d < 1.5) { g = p.crouch && p.speed < 0.2 ? 0.5 : 1.8; this.see = d < 1; }
      this.aw = clamp(this.aw + g * this.D.sight * dt - (g ? 0 : 0.22 * dt), 0, 1);
      if (p.torch && !this.see && off < 1.7 && d < 13 && this.state !== 'chase') { this.torchT = (this.torchT || 0) + dt; if (this.torchT > 0.9) { this.torchT = 0; if (this.state !== 'lure') this.lure({ x: p.x, z: p.z, kind: 'light' }); else if (this.goal && !this.goal.lamp && !this.goal.flare) { this.goal.x = p.x; this.goal.z = p.z; } } }
    } else this.aw = Math.max(0, this.aw - (this.state === 'chase' ? 0.12 : 0.22) * dt);
    if (this.aw >= 1 && this.state !== 'chase') this.chase(); else if (this.aw > 0.42 && this.see && ['patrol', 'look', 'search', 'plinth'].includes(this.state)) this.lure({ x: p.x, z: p.z, kind: 'sight' });
    /* cameras outrank everything; records wait their turn */
    for (const f of G.W.fx) if (f.flare && f.live && this.reach(f.x, f.z) < 14 && !(this.goal && this.goal.flare === f)) { this.disc = null; this.state = 'lure'; this.goal = { x: f.x, z: f.z, kind: 'flare', flare: f }; this.path = null; this.aw = Math.min(this.aw, 0.3); G.cue('flare'); }
    if (['patrol', 'look', 'plinth'].includes(this.state)) for (const l of G.W.lamps) if (l.on) { const q = this.reach(l.L.x, l.L.z); l.seen = (l.seen || 0) + dt * (q < 12 ? 2 : 1); if (l.seen > 3.5) { l.seen = 0; this.lure({ x: l.L.x + l.L.nx * 0.75, z: l.L.z + l.L.nz * 0.75, kind: 'lamp', lamp: l, fx: l.L.x, fz: l.L.z }); break; } }
  }

  /* ---- choosing where to go: never far from you, never quite on top of you ---- */
  pick() {
    const G = this.G, from = flood(nearestFree(cellIndex(this.x, this.z))), pf = flood(nearestFree(cellIndex(G.pl.x, G.pl.z))); let best = null, bs = -1e9; const want = this.quiet > 0 ? 17 : lerp(11, 4, clamp((this.sinceSeen || 0) / 30, 0, 1)) / this.D.near;
    for (const R of ROOMS) { if (this.recent.includes(R.id)) continue; if (R.id === 'garage' && !G.S.garage) continue; for (let k = 0; k < 2; k++) { const i = R.r[0] + Math.floor(Math.random() * R.r[2]), j = R.r[1] + Math.floor(Math.random() * R.r[3]), c = j * GW + i; if (blocked[c] || from.dist[c] > 1e8) continue; const s = Math.random() * 7 - from.dist[c] * 0.12 - Math.abs(pf.dist[c] - want) * 0.7; if (s > bs) { bs = s; best = { x: (i + 0.5) * C, z: (j + 0.5) * C, R }; } } }
    if (best) { this.recent.push(best.R.id); if (this.recent.length > 3) this.recent.shift(); this.goal = best; }
  }
  /* an empty disc ahead of you, out of your sight, that he can reach before you do */
  plinth() {
    const G = this.G, p = G.pl, T = G.goalAt(); if (!T || p.hide) return false; const me = flood(nearestFree(cellIndex(this.x, this.z))), you = flood(nearestFree(cellIndex(p.x, p.z))); let best = null, bs = 1e9;
    for (const d of DISCS) { const c = cellIndex(d.x, d.z), y = you.dist[c] * C, m = me.dist[c] * C; if (y < 7 || y > 26 || m > 22 || clearSight(p.x, p.z, d.x, d.z, false, G.W.doors)) continue; const s = Math.hypot(d.x - T.x, d.z - T.z) + m * 0.4 + Math.random() * 5; if (s < bs) { bs = s; best = d; } }
    if (!best) return false; this.state = 'plinth'; this.goal = null; this.path = null; this.disc = best; return true;
  }
  near(r) { for (let k = 0; k < 14; k++) { const a = Math.random() * TAU, d = 1.5 + Math.random() * r, c = cellIndex(this.x + Math.cos(a) * d, this.z + Math.sin(a) * d); if (!blocked[c]) { const x = (c % GW + 0.5) * C, z = (((c / GW) | 0) + 0.5) * C, rt = route(this.x, this.z, x, z); if (rt && rt.len < r * 2.2) return { x, z }; } } return null; }
  walkable(x, z) {
    const dx = x - this.x, dz = z - this.z, L = Math.hypot(dx, dz) || 1, px = -dz / L * 0.32, pz = dx / L * 0.32;
    for (const s of [-1, 1]) if (castGrid(this.x + px * s, this.z + pz * s, x + px * s, z + pz * s, null) < L - 0.05) return false;
    for (const p of PROPS) if (p.solid && segBox(this.x, this.z, x, z, { x: p.x, z: p.z, hx: p.hx + 0.26, hz: p.hz + 0.26 })) return false;
    return true;
  }
  /* Walks towards a point. Returns true on arrival. */
  go(dt, x, z, speed, stop = 0.55) {
    const G = this.G; this.v = 0; if (this.path && Math.hypot(x - this.gx, z - this.gz) > 0.8 && this.state !== 'chase') this.path = null;      // new destination, new route
    this.repath -= dt; if (!this.path || this.repath <= 0) { const r = route(this.x, this.z, x, z); this.repath = this.state === 'chase' ? 0.35 : 1.5; if (!r) { this.path = null; return true; } this.path = r.pts; this.pi = 0; this.gx = x; this.gz = z; }
    const direct = Math.hypot(x - this.x, z - this.z) < 7 && this.walkable(x, z); let tx = x, tz = z;
    if (!direct) { const P_ = this.path; let k = this.pi, sel = null; for (let n = 0; n < 7 && k + n < P_.length; n++) { const q = P_[k + n]; if (this.walkable(q.x, q.z)) { sel = q; this.pi = k + n; } else if (n > 0) break; } if (!sel) sel = P_[Math.min(k, P_.length - 1)]; if (!sel) return true; tx = sel.x; tz = sel.z; if (Math.hypot(tx - this.x, tz - this.z) < 0.35 && this.pi < P_.length - 1) this.pi++; }
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz), goalD = Math.hypot(x - this.x, z - this.z); if (goalD < stop) return true; if (!direct && this.pi >= this.path.length - 1 && d < 0.3) return true;
    const want = Math.atan2(dx, dz), diff = wrapAngle(want - this.yaw), turn = (this.state === 'chase' ? 7 : 3.4) * dt; this.yaw = wrapAngle(this.yaw + clamp(diff, -turn, turn)); let s = speed * clamp(Math.cos(diff) * 1.25, 0, 1);
    for (const o of Object.values(G.W.doors)) { const q = o.d, e = Math.hypot(q.x - this.x, q.z - this.z); if (o.locked && this.crosses(q, tx, tz) && e < 1.1) { this.goal = null; this.path = null; return true; } if (e < 1.7 && !o.open && Math.cos(Math.atan2(q.x - this.x, q.z - this.z) - want) > 0.55 && Math.abs(q.ax === 'x' ? this.z - q.z : this.x - q.x) < 1.3 && this.crosses(q, tx, tz)) { if (this.state === 'chase' && (o.bang = (o.bang || 0) + dt) < this.D.door) { if (e < 1.15) s = 0; if (e < 1.4 && (o.bt = (o.bt || 0) - dt) <= 0) { o.bt = 0.34; Snd.crate(); G.shake(0.3); } } else { o.bang = 0; G.swing(o, this.x, this.z, true, this.state === 'chase'); o.by = 1; } } if (e < 1.05 && o.a < 0.5 && this.crosses(q, tx, tz)) s = 0; }
    if (s > 0) { const st = Math.min(d, s * dt); this.x += Math.sin(this.yaw) * st; this.z += Math.cos(this.yaw) * st; collide(this, 0.25, null); this.v = s; }
    this.stuck += dt; if (this.stuck > 1.6) { if (Math.hypot(this.x - this.lx, this.z - this.lz) < 0.12) { const c = nearestFree(cellIndex(this.x, this.z)), e = { x: (c % GW + 0.5) * C, z: (((c / GW) | 0) + 0.5) * C }; this.x = lerp(this.x, e.x, 0.6); this.z = lerp(this.z, e.z, 0.6); this.path = null; if (++this.jams > 3) { this.jams = 0; if (this.state !== 'chase') this.search(3); } } else this.jams = 0; this.lx = this.x; this.lz = this.z; this.stuck = 0; }
    return false;
  }
  crosses(q, tx, tz) { return q.ax === 'x' ? (this.x - q.x) * (tx - q.x) < 0.02 : (this.z - q.z) * (tz - q.z) < 0.02; }

  update(dt) {
    const G = this.G, D = this.D, p = G.pl, ox = this.x, oz = this.z, rush = this.rush; this.quiet -= dt; if (this.state !== 'caught' && this.state !== 'intro') this.sense(dt); else this.dist = Math.hypot(p.x - this.x, p.z - this.z);
    this.sinceSeen = this.los && this.dist < 14 || this.dist < 5 ? 0 : (this.sinceSeen || 0) + dt; let sweep = 0.42, pose = 'walk', lamp = 1, still = false;
    switch (this.state) {
      case 'intro': pose = this.introPose || 'walk'; sweep = 0.12; break;
      case 'patrol':
        this.still -= dt; if (this.still <= 0 && G.S.step > 0 && this.quiet <= 0) { this.still = 9; if (this.plinth()) { this.still = 26 + Math.random() * 18; break; } }
        if (!this.goal || this.goal.kind) this.pick(); if (!this.goal || this.go(dt, this.goal.x, this.goal.z, D.patrol * rush, 0.7)) { this.state = 'look'; this.timer = 1.4 + Math.random() * 1.8; this.goal = null; } break;
      case 'look': this.v = 0; sweep = 0.95; pose = 'listen'; this.timer -= dt; if (this.timer <= 0) this.state = 'patrol'; break;
      case 'plinth': if (this.go(dt, this.disc.x, this.disc.z, D.lure * rush, 0.22)) { this.state = 'statue'; this.timer = 34; this.settled = 0; this.away = 0; } break;
      case 'statue': {
        const d = this.disc; this.v = 0; still = true; lamp = 0; sweep = 0; pose = d.pose; this.x = damp(this.x, d.x, 6, dt); this.z = damp(this.z, d.z, 6, dt); this.yaw = wrapAngle(this.yaw + wrapAngle(d.yaw - this.yaw) * (1 - Math.exp(-5 * dt))); this.settled = this.settled || (Math.abs(wrapAngle(d.yaw - this.yaw)) < 0.05 && this.lampK < 0.03); this.timer -= dt;
        if (this.timer <= 0 || this.away > 5) { this.disc = null; this.state = 'patrol'; this.goal = null; this.aw = 0; } break; }
      case 'burst': { this.v = 0; pose = 'grab'; const w = Math.atan2(p.x - this.x, p.z - this.z); this.yaw = wrapAngle(this.yaw + wrapAngle(w - this.yaw) * (1 - Math.exp(-14 * dt))); this.timer -= dt; if (this.timer <= 0) { this.aw = 1; this.kx = p.x; this.kz = p.z; this.chase(true); } break; }
      case 'lure': {
        const g = this.goal; sweep = 0.22; if (!g || (g.lamp && !g.lamp.on) || (g.flare && !g.flare.live)) { this.search(5); break; }
        if (this.go(dt, g.x, g.z, D.lure * rush, g.kind === 'flare' ? 1.0 : 0.6)) { if (g.lamp || g.flare) { this.state = 'trim'; this.timer = g.flare ? 2.8 : 1.5; this.tx2 = g.lamp ? g.fx : g.x; this.tz2 = g.lamp ? g.fz : g.z; } else this.search(g.kind === 'sight' ? 9 : 6); } break; }
      case 'trim': { const g = this.goal, w = Math.atan2(this.tx2 - this.x, this.tz2 - this.z); pose = g && g.flare ? 'glam' : 'reach'; sweep = 0; this.v = 0; this.yaw = wrapAngle(this.yaw + clamp(wrapAngle(w - this.yaw), -4 * dt, 4 * dt)); this.timer -= dt; if (this.timer < (g && g.flare ? 2.1 : 0.55) && !this.cutDone) { this.cutDone = true; if (g.lamp) Snd.scratch(); else Snd.shutter(); G.cue(g.lamp ? 'song' : 'pose'); if (g.lamp) { g.lamp.on = false; g.lamp.seen = 0; G.S.lamps[g.lamp.L.i] = 0; } if (g.flare) g.flare.live = false; } if (this.timer <= 0) { this.cutDone = false; this.goal = null; this.search(3); } break; }
      case 'search': {
        sweep = 0.85; pose = 'search'; this.timer -= dt; if (!this.goal) { this.goal = this.near(6) || { x: this.x, z: this.z }; this.pauseT = 0.9; }
        if (this.check) { const h = this.check, a = h.rot * Math.PI / 2; if (this.go(dt, h.x + Math.sin(a) * (h.d / 2 + 0.6), h.z + Math.cos(a) * (h.d / 2 + 0.6), D.lure, 0.4)) { this.checkT = (this.checkT || 0) + dt; this.v = 0; sweep = 0; pose = 'peer'; this.yaw = wrapAngle(this.yaw + wrapAngle(a + Math.PI - this.yaw) * (1 - Math.exp(-6 * dt))); if (this.checkT > 1.9) { const open = Math.random() < D.check; if (open && p.hide === h) G.caught(true); else if (!open) G.cue('miss'); this.check = null; this.checkT = 0; } } break; }
        if (this.go(dt, this.goal.x, this.goal.z, D.patrol * 1.15 * rush, 0.6)) { this.pauseT -= dt; if (this.pauseT <= 0) this.goal = null; }
        if (p.hide && !this.rolled && this.dist < 4.5) { this.rolled = true; if (Math.random() < 0.55) this.check = p.hide; }
        if (this.timer <= 0) { this.state = 'patrol'; this.goal = null; this.check = null; } break; }
      case 'chase': {
        pose = 'chase'; sweep = 0; if (this.wind > 0) { this.wind -= dt; this.v = 0; pose = 'grab'; this.kx = p.x; this.kz = p.z; const w = Math.atan2(p.x - this.x, p.z - this.z); this.yaw = wrapAngle(this.yaw + wrapAngle(w - this.yaw) * (1 - Math.exp(-9 * dt))); break; }
        if (this.see || (this.los && this.dist < 7)) { this.lost = 0; this.kx = p.x; this.kz = p.z; this.aw = 1; } else this.lost += dt;
        if (!p.hide) this.sawHide = false;
        if (this.sawHide) { if (this.go(dt, this.sawHide.x, this.sawHide.z, D.chase, 1.15)) G.caught(true); break; }
        const track = this.lost < 1.1 && !p.hide; if (track) { this.kx = p.x; this.kz = p.z; } const at = this.go(dt, this.kx, this.kz, D.chase * rush, 0.5); if (!p.hide && this.dist < 0.98 && this.los) { G.caught(); break; } if (!track && (at || this.lost > 7)) { this.aw = 0.3; this.search(D.search); G.cue('lost'); } break; }
      case 'caught': this.v = 0; pose = 'grab'; sweep = 0; break;
    }
    /* he likes his doors shut */
    for (const o of Object.values(G.W.doors)) if (o.by && o.open && this.state !== 'chase' && Math.hypot(o.d.x - this.x, o.d.z - this.z) > 1.9 && Math.hypot(o.d.x - p.x, o.d.z - p.z) > 1.1) { o.open = false; o.by = 0; o.slam = false; if (Math.hypot(o.d.x - p.x, o.d.z - p.z) < 14) Snd.door(0.5); }
    /* where the beam points */
    this.sweepT += dt; let want = Math.sin(this.sweepT * (this.state === 'search' || this.state === 'look' ? 1.7 : 0.95)) * sweep; if ((this.state === 'chase' || this.see || this.state === 'burst') && !p.hide) want = clamp(wrapAngle(Math.atan2(p.x - this.x, p.z - this.z) - this.yaw), -1.1, 1.1); this.head = still ? damp(this.head, 0, 6, dt) : damp(this.head, want, this.state === 'chase' ? 9 : 3.2, dt);
    const moved = Math.hypot(this.x - ox, this.z - oz); if (moved < 1 && this.v > 0) this.stride += moved; if (this.stride > (this.state === 'chase' ? 1.0 : 0.62)) { this.stride = 0; const R = regionAt(this.x, this.z); Snd.hstep(R && R.floor); if (this.dist < 5) G.shake(this.state === 'chase' ? 0.12 : 0.05); }
    this.humT -= dt; if (this.humT <= 0 && !still && this.state !== 'trim' && this.state !== 'intro') { if (this.state === 'chase') Snd.laugh(0.9); else Snd.hum(this.state === 'patrol' ? 0.6 : 0.8); if (this.dist < 13) G.humCaption(this); this.humT = this.state === 'chase' ? 2.6 + Math.random() * 1.6 : this.state === 'patrol' ? 3 + Math.random() * 2.4 : 2.4; }
    this.lampK = damp(this.lampK, lamp, lamp ? 9 : 4, dt); this.poseName = pose; this.isStill = still; this.moved = moved; this.show(dt);
  }
  search(t) { this.state = 'search'; this.timer = t; this.goal = null; this.path = null; this.rolled = false; this.check = null; this.checkT = 0; }
  get mood() { return ['chase', 'caught', 'burst'].includes(this.state) ? 'pink' : ['patrol', 'look', 'plinth', 'statue', 'intro'].includes(this.state) ? 'white' : 'amber'; }
  show(dt) {
    const G = this.G, W = G.W, m = W.vane, p = G.pl, vis = !this.hidden, hot = this.mood === 'pink'; m.root.visible = vis; m.root.position.set(this.x, this.isStill ? 0.046 : 0, this.z); m.root.rotation.y = this.yaw;
    const low = p.y + p.eye, look = this.state === 'statue' ? 0 : (hot || this.state === 'intro') ? clamp((2.0 - low) / Math.max(0.8, this.dist), -0.4, 0.75) : 0.1; this.pitch = damp(this.pitch, look, 6, dt);
    m.update(dt, this.moved || 0, { speed: this.v, pose: this.poseName, yaw: this.head, pitch: this.pitch * 0.6, still: this.isStill, rate: this.state === 'burst' || this.state === 'caught' ? 22 : 6, shake: this.state === 'caught' ? 0.16 : this.state === 'burst' ? 0.12 : 0 });
    this.ambT -= dt; if (this.ambT <= 0) { this.ambT = 0.12; const R = regionAt(this.x, this.z), o = [0, 0, 0]; if (R) { if (!R.sample) R.sample = bakeAt(R, false, false); R.sample(this.x, 1.5, this.z, 0, 0.6, 0.3, o); } this.ambW = o; } const u = uHouse.value * (this.isStill ? 1 : 0.5); this.amb.lerp(new THREE.Color(0.012 + this.ambW[0] * u, 0.010 + this.ambW[1] * u, 0.014 + this.ambW[2] * u), 1 - Math.exp(-6 * dt));
    this.col.lerp(BEAM[this.mood], 1 - Math.exp(-7 * dt)); const fl = (hot ? 0.88 + 0.12 * Math.sin(this.sweepT * 31) : 1) * this.lampK; m.light(this.col, fl, this.amb); for (const e of m.eyes) e.material.opacity = this.isStill ? 0 : 0.5 * clamp((this.dist - 0.9) / 2, 0, 1);
    const a = this.yaw + this.head, sx = Math.sin(a), cz = Math.cos(a), hy = 2.3, cp = Math.cos(this.pitch + 0.1), sp = Math.sin(this.pitch + 0.1), off = Math.max(0, Math.min(0.42, castGrid(this.x, this.z, this.x + sx * 0.6, this.z + cz * 0.6, W.doors) - 0.08)), hx = this.x + sx * off, hz = this.z + cz * off;
    const shown = vis && (!W.shown || W.shown.has(regionAt(this.x, this.z))); m.root.visible = shown; W.shaft.visible = shown && this.lampK > 0.02; W.beam.shadow.autoUpdate = W.shaft.visible; W.beam.position.set(hx, hy, hz); W.beam.target.position.set(hx + sx * cp * 5, hy - sp * 5, hz + cz * cp * 5); W.beam.color.copy(this.col); W.beam.intensity = shown ? (hot ? 2.6 : 1.8) * fl : 0;
    const L = castGrid(hx, hz, hx + sx * 11, hz + cz * 11, W.doors); this.shaftLen = damp(this.shaftLen, L + 0.2, 14, dt); const s = W.shaft; s.position.set(hx, hy, hz); s.rotation.set(this.pitch + 0.1, a, 0, 'YXZ'); const rr = Math.tan(HALF) * this.shaftLen * 0.82; s.scale.set(rr, rr, this.shaftLen); s.material.uniforms.col.value.copy(this.col); s.material.uniforms.k.value = this.state === 'caught' ? 0 : (hot ? 0.26 : 0.2) * fl; s.material.uniforms.len.value = this.shaftLen; s.material.uniforms.t.value = this.sweepT;
  }
}
