'use strict';
/* Magnus Vane. He sees only what his own follow-spot falls on, hears the rest, and cannot let anyone else's
   song play in his house. Beam colour is his mood: white strolling, amber curious, pink chasing. */
const BEAM = { white: new THREE.Color('#fff4e4'), amber: new THREE.Color('#ffae22'), pink: new THREE.Color('#ff2f6e') };
const HALF = 0.5, RANGE = 13;

class Vane {
  constructor(G) { this.G = G; this.x = 0; this.z = 0; this.yaw = 0; this.head = 0; this.col = BEAM.white.clone(); this.reset(LAIR[0] * C, LAIR[1] * C, 24); }
  reset(x, z, quiet) {
    this.x = x; this.z = z; this.state = 'patrol'; this.path = null; this.goal = null; this.aw = 0; this.lost = 0; this.timer = 0; this.quiet = quiet || 0; this.transit = 0; this.recent = [];
    this.sweepT = 0; this.stride = 0; this.steps = 0; this.snipT = 0; this.stuck = 0; this.lx = x; this.lz = z; this.repath = 0; this.v = 0; this.sawHide = false; this.shaftLen = 6; this.blind = 0; this.far = 0; this.pitch = 0.1; this.jams = 0; this.dist = 99; this.los = this.see = false;
  }
  get D() { return DIFFS[this.G.S.diff]; }
  get y() { return floorAt(this.x, this.z); }
  sees(x, z, low) { return clearSight(this.x, this.z, x, z, low, this.G.W.doors); }
  zoneOf(x, z) { const R = regionAt(x, z); return R && R.id === 'roof'; }
  /* straight-line distance, with the lift ride counted between the roof and the rest */
  reach(x, z) {
    const a = this.zoneOf(this.x, this.z), b = this.zoneOf(x, z); if (a === b) return Math.hypot(x - this.x, z - this.z);
    const l = cellCentre(...LINK.a), o = a ? [x, z] : [this.x, this.z]; return 7 + Math.hypot(l.x - o[0], l.z - o[1]);
  }
  hear(x, z, r) {
    if (this.state === 'chase' || this.state === 'caught') return false;
    const d = this.reach(x, z) * (this.sees(x, z, false) ? 1 : 1.25), R = r * this.D.hear; if (d > R) return false;
    if (this.state === 'trim' && d > R * 0.5) return false; if (this.goal && this.goal.flare && (this.state === 'lure' || this.state === 'trim')) return false;
    const j = (1 - d / R < 0.4 ? 2.4 : 0.8), a = Math.random() * TAU; this.lure({ x: x + Math.cos(a) * j, z: z + Math.sin(a) * j, kind: 'sound' }); return true;
  }
  lure(g) {
    if (this.state !== 'lure') { this.G.cue('notice'); Snd.notice(); }
    this.state = 'lure'; this.goal = g; this.path = null; this.repath = 0;
  }
  chase() { if (this.state === 'chase') return; this.state = 'chase'; this.path = null; this.lost = 0; this.repath = 0; this.sawHide = false; Snd.sting(); this.G.cue('chase'); this.G.shake(0.5); }

  /* ---- senses ---- */
  sense(dt) {
    const G = this.G, p = G.pl, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz), same = this.zoneOf(this.x, this.z) === this.zoneOf(p.x, p.z);
    const dir = this.yaw + this.head, off = Math.abs(wrapAngle(Math.atan2(dx, dz) - dir)), out = !p.hide && !p.under;
    const los = same && out && d < 18 && this.sees(p.x, p.z, p.crouch); this.see = false;
    /* a camera has all of his attention until he has posed, unless you walk into him */
    const vain = !!(this.goal && this.goal.flare) && (this.state === 'lure' || this.state === 'trim') && d > 1.3; if (vain) this.aw = Math.min(this.aw, 0.3);
    if (los && this.blind <= 0 && !vain) {
      let g = 0; if (off < HALF && d < RANGE) { g = lerp(4.2, 0.75, clamp(d / RANGE, 0, 1)) * (p.crouch ? 0.7 : 1) * (p.torch ? 1.35 : 1); this.see = true; }
      else if (d < 1.5) { g = p.crouch && p.speed < 0.2 ? 0.5 : 1.8; this.see = d < 1; }
      this.aw = clamp(this.aw + g * this.D.sight * dt - (g ? 0 : 0.22 * dt), 0, 1);
      if (p.torch && !this.see && off < 1.9 && d < 15 && this.state !== 'chase') { this.torchT = (this.torchT || 0) + dt; if (this.torchT > 0.7) { this.torchT = 0; if (this.state !== 'lure') this.lure({ x: p.x, z: p.z, kind: 'light' }); else if (this.goal && this.goal.kind !== 'lamp' && this.goal.kind !== 'flare') { this.goal.x = p.x; this.goal.z = p.z; } } }
    } else this.aw = Math.max(0, this.aw - (this.state === 'chase' ? 0.12 : 0.22) * dt);
    this.los = los; this.dist = same ? d : 99;
    if (this.aw >= 1 && this.state !== 'chase') this.chase();
    else if (this.aw > 0.42 && this.see && (this.state === 'patrol' || this.state === 'look' || this.state === 'search')) this.lure({ x: p.x, z: p.z, kind: 'sight' });
    /* flares outrank everything; lamps wait their turn */
    for (const f of G.W.fx) if (f.flare && f.live && this.reach(f.x, f.z) < 15 && !(this.goal && this.goal.flare === f)) { this.state = 'lure'; this.goal = { x: f.x, z: f.z, kind: 'flare', flare: f }; this.path = null; this.aw = Math.min(this.aw, 0.3); G.cue('flare'); }
    if (this.state === 'patrol' || this.state === 'look') for (const l of G.W.lamps) if (l.on) {
      const q = this.reach(l.L.x, l.L.z); l.seen = (l.seen || 0) + dt * (q < 22 ? 1 : 0.4) * (q < 12 && this.sees(l.L.x + l.L.nx * 0.3, l.L.z + l.L.nz * 0.3) ? 3 : 1);
      if (l.seen > 5) { l.seen = 0; this.lure({ x: l.L.x + l.L.nx * 0.75, z: l.L.z + l.L.nz * 0.75, kind: 'lamp', lamp: l, fx: l.L.x, fz: l.L.z }); break; }
    }
  }

  /* ---- choosing where to go ---- */
  pick() {
    const G = this.G, from = flood(nearestFree(cellIndex(this.x, this.z))), pf = flood(nearestFree(cellIndex(G.pl.x, G.pl.z)));
    const rooms = ROOMS.filter(R => !this.recent.includes(R.id) && !(this.quiet > 0 && ['cinema', 'dining', 'spa', 'atrium'].includes(R.id))); let best = null, bs = -1e9;
    for (const R of rooms) for (let k = 0; k < 2; k++) {
      const i = R.r[0] + Math.floor(Math.random() * R.r[2]), j = R.r[1] + Math.floor(Math.random() * R.r[3]), c = j * GW + i; if (blocked[c] || from.dist[c] > 1e8) continue;
      const s = Math.random() * 16 - from.dist[c] * 0.1 - pf.dist[c] * (0.12 + this.far * 0.012) * this.D.near; if (s > bs) { bs = s; best = { x: (i + 0.5) * C, z: (j + 0.5) * C, R }; }
    }
    if (best) { this.recent.push(best.R.id); if (this.recent.length > 7) this.recent.shift(); this.goal = best; }
  }
  near(r) { for (let k = 0; k < 14; k++) { const a = Math.random() * TAU, d = 1.5 + Math.random() * r, c = cellIndex(this.x + Math.cos(a) * d, this.z + Math.sin(a) * d); if (!blocked[c]) { const x = (c % GW + 0.5) * C, z = (((c / GW) | 0) + 0.5) * C, rt = route(this.x, this.z, x, z); if (rt && rt.len < r * 2.2) return { x, z }; } } return null; }

  walkable(x, z) {
    const dx = x - this.x, dz = z - this.z, L = Math.hypot(dx, dz) || 1, px = -dz / L * 0.32, pz = dx / L * 0.32;
    for (const s of [-1, 1]) if (castGrid(this.x + px * s, this.z + pz * s, x + px * s, z + pz * s, null) < L - 0.05) return false;
    for (const p of PROPS) if (p.solid && segBox(this.x, this.z, x, z, { x: p.x, z: p.z, hx: p.hx + 0.26, hz: p.hz + 0.26 })) return false;
    return true;
  }
  /* Walks towards goal. Returns true on arrival. */
  go(dt, x, z, speed, stop = 0.55) {
    const G = this.G; this.v = 0;
    if (this.transit > 0) { this.transit -= dt; if (this.transit <= 0) { this.x = this.tx; this.z = this.tz; this.path = null; this.repath = 0; } return false; }
    if (this.path && Math.hypot(x - this.gx, z - this.gz) > 0.8 && this.state !== 'chase') this.path = null;      // new destination, new route
    this.repath -= dt; if (!this.path || this.repath <= 0) { const r = route(this.x, this.z, x, z); this.repath = this.state === 'chase' ? 0.35 : 1.5; if (!r) { this.path = null; return true; } this.path = r.pts; this.pi = 0; this.gx = x; this.gz = z; }
    const direct = this.zoneOf(this.x, this.z) === this.zoneOf(x, z) && Math.hypot(x - this.x, z - this.z) < 7 && this.walkable(x, z); let tx = x, tz = z;
    if (!direct) {
      const P_ = this.path; let k = this.pi, sel = null;
      for (let n = 0; n < 7 && k + n < P_.length; n++) { const q = P_[k + n]; if (q.link) { if (n === 0) { const c = this.zoneOf(this.x, this.z) ? LINK.b : LINK.a, e = cellCentre(...c); if (Math.hypot(e.x - this.x, e.z - this.z) < 0.6) { this.transit = 2.2; this.tx = q.x; this.tz = q.z; return false; } sel = e; } break; } if (this.walkable(q.x, q.z)) { sel = q; this.pi = k + n; } else if (n > 0) break; }
      if (!sel) sel = P_[Math.min(k, P_.length - 1)]; if (!sel) return true; tx = sel.x; tz = sel.z;
      if (Math.hypot(tx - this.x, tz - this.z) < 0.35 && this.pi < P_.length - 1) this.pi++;
    }
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz), goalD = Math.hypot(x - this.x, z - this.z);
    if (goalD < stop) return true; if (!direct && this.pi >= this.path.length - 1 && d < 0.3) return true;
    const want = Math.atan2(dx, dz), diff = wrapAngle(want - this.yaw), turn = (this.state === 'chase' ? 7 : 3.4) * dt; this.yaw = wrapAngle(this.yaw + clamp(diff, -turn, turn));
    let s = speed * clamp(Math.cos(diff) * 1.25, 0, 1); const dep = G.W.waterY - this.y; if (dep > 0.1) s *= 1 - 0.38 * clamp(dep, 0, 1);
    for (const o of Object.values(G.W.doors)) { const q = o.d, e = Math.hypot(q.x - this.x, q.z - this.z); if (e < 1.7 && !o.open && Math.cos(Math.atan2(q.x - this.x, q.z - this.z) - want) > 0.55 && Math.abs(q.ax === 'x' ? (tz - q.z) * 0 + this.z - q.z : this.x - q.x) < 1.3 && this.crosses(q, tx, tz)) { G.swing(o, this.x, this.z, true); o.by = 1; } if (e < 1.05 && o.a < 0.5 && this.crosses(q, tx, tz)) s = 0; }
    if (s > 0) { const st = Math.min(d, s * dt); this.x += Math.sin(this.yaw) * st; this.z += Math.cos(this.yaw) * st; collide(this, 0.25, null); this.v = s; }
    this.stuck += dt; if (this.stuck > 1.6) { if (Math.hypot(this.x - this.lx, this.z - this.lz) < 0.12) { const c = nearestFree(cellIndex(this.x, this.z)), e = { x: (c % GW + 0.5) * C, z: (((c / GW) | 0) + 0.5) * C }; this.x = lerp(this.x, e.x, 0.6); this.z = lerp(this.z, e.z, 0.6); this.path = null; if (++this.jams > 3) { this.jams = 0; if (this.state === 'lure' || this.state === 'patrol') this.search(3); } } else this.jams = 0; this.lx = this.x; this.lz = this.z; this.stuck = 0; }
    return false;
  }
  crosses(q, tx, tz) { return q.ax === 'x' ? (this.x - q.x) * (tx - q.x) < 0.02 : (this.z - q.z) * (tz - q.z) < 0.02; }

  update(dt) {
    const G = this.G, D = this.D, p = G.pl, ox = this.x, oz = this.z; this.quiet -= dt; this.blind -= dt;
    if (this.state !== 'caught') this.sense(dt);
    const rush = 1 + G.S.tide * 0.05; this.far = this.dist > 16 ? Math.min(this.far + dt * 0.35, 30) : 0; let sweep = 0.42, mode = 'walk';
    switch (this.state) {
      case 'patrol': if (!this.goal || this.goal.kind) this.pick(); if (!this.goal || this.go(dt, this.goal.x, this.goal.z, D.patrol * rush, 0.7)) { this.state = 'look'; this.timer = 1.6 + Math.random() * 2; this.goal = null; } break;
      case 'look': this.v = 0; sweep = 0.95; this.timer -= dt; if (this.timer <= 0) this.state = 'patrol'; break;
      case 'lure': {
        const g = this.goal; sweep = 0.22; if (!g || (g.lamp && !g.lamp.on) || (g.flare && !g.flare.live)) { this.search(5); break; }
        if (this.go(dt, g.x, g.z, D.lure * rush, g.kind === 'flare' ? 1.0 : 0.6)) { if (g.lamp || g.flare) { this.state = 'trim'; this.timer = g.flare ? 2.8 : 1.5; this.tx2 = g.lamp ? g.fx : g.x; this.tz2 = g.lamp ? g.fz : g.z; } else this.search(g.kind === 'sight' ? 9 : 6); } break;
      }
      case 'trim': { mode = 'trim'; sweep = 0; this.v = 0; const g = this.goal, a = wrapAngle(Math.atan2(this.tx2 - this.x, this.tz2 - this.z) - this.yaw); this.yaw = wrapAngle(this.yaw + clamp(a, -4 * dt, 4 * dt)); this.timer -= dt; if (this.timer < (g && g.flare ? 2.1 : 0.55) && !this.cutDone) { this.cutDone = true; this.snipAt = 0.16; if (g.lamp) Snd.scratch(); else Snd.shutter(); G.cue(g.lamp ? 'song' : 'pose'); if (g.lamp) { g.lamp.on = false; g.lamp.seen = 0; G.S.lamps[g.lamp.L.i] = 0; } if (g.flare) g.flare.live = false; } if (this.timer <= 0) { this.cutDone = false; this.goal = null; this.search(3); } break; }
      case 'search': {
        sweep = 0.85; this.timer -= dt; if (!this.goal) { this.goal = this.near(7) || { x: this.x, z: this.z }; this.pauseT = 0.9; }
        if (this.check) { if (this.go(dt, this.check.x, this.check.z, D.lure, 1.05)) { this.checkT = (this.checkT || 0) + dt; this.v = 0; sweep = 0.1; if (this.checkT > 1.3) { if (p.hide === this.check) G.caught(true); this.check = null; this.checkT = 0; } } break; }
        if (this.go(dt, this.goal.x, this.goal.z, D.patrol * 1.15 * rush, 0.6)) { this.pauseT -= dt; if (this.pauseT <= 0) this.goal = null; }
        if (p.hide && !this.rolled && this.dist < 3.4) { this.rolled = true; if (Math.random() < D.check) this.check = p.hide; }
        if (this.timer <= 0) { this.state = 'patrol'; this.goal = null; this.check = null; } break;
      }
      case 'chase': {
        mode = 'chase'; sweep = 0; if (this.see || (this.los && this.dist < 7)) { this.lost = 0; this.kx = p.x; this.kz = p.z; this.aw = 1; } else this.lost += dt;
        if (p.hide && this.lost < 0.9 && !this.sawHide) { this.sawHide = p.hide; } if (!p.hide) this.sawHide = false;
        if (this.sawHide) { if (this.go(dt, this.sawHide.x, this.sawHide.z, D.chase, 1.15)) G.caught(true); break; }
        const track = this.lost < 1.1 && !p.hide && !p.under; if (track) { this.kx = p.x; this.kz = p.z; }
        const at = this.go(dt, this.kx, this.kz, D.chase * rush, 0.5); if (!p.hide && !p.under && this.dist < 0.98 && this.los) { G.caught(); break; } if (!track && (at || this.lost > 7)) { this.aw = 0.3; this.search(D.search); G.cue('lost'); } break;
      }
      case 'caught': this.v = 0; mode = 'chase'; sweep = 0; break;
    }
    /* he likes his doors shut */
    for (const o of Object.values(G.W.doors)) if (o.by && o.open && this.state !== 'chase' && Math.hypot(o.d.x - this.x, o.d.z - this.z) > 1.9 && Math.hypot(o.d.x - p.x, o.d.z - p.z) > 1.1) { o.open = false; o.by = 0; if (Math.hypot(o.d.x - p.x, o.d.z - p.z) < 14) Snd.door(0.5); }
    /* where the beam points */
    this.sweepT += dt; let want = Math.sin(this.sweepT * (this.state === 'search' || this.state === 'look' ? 1.7 : 0.95)) * sweep;
    if ((this.state === 'chase' || this.see) && !p.hide) want = clamp(wrapAngle(Math.atan2(p.x - this.x, p.z - this.z) - this.yaw), -1.1, 1.1); this.head = damp(this.head, want, this.state === 'chase' ? 9 : 3.2, dt);
    const moved = Math.hypot(this.x - ox, this.z - oz), hid = this.transit > 0; if (moved < 1) this.stride += moved;
    if (this.stride > 0.68) { this.stride = 0; this.steps++; const R = regionAt(this.x, this.z), wet = G.W.waterY > this.y + 0.05; if (!hid) Snd.hstep(wet ? 'water' : R && R.floor); if (this.dist < 5 && !hid) G.shake(0.05); }
    this.snipT -= dt; if (this.snipT <= 0 && this.state !== 'trim') { this.snipNow(this.state === 'chase' ? 1.1 : 0.55); this.snipT = this.state === 'chase' ? 1.3 : this.state === 'patrol' ? 2.8 + Math.random() * 2.2 : 2.2; }
    this.open = this.snipAt > 0 ? 0.02 : 0.34; this.snipAt = (this.snipAt || 0) - dt; this.mode = mode; this.moved = moved; this.show(dt, hid);
  }
  search(t) { this.state = 'search'; this.timer = t; this.goal = null; this.path = null; this.rolled = false; this.check = null; this.checkT = 0; }
  snipNow(k) { this.snipAt = 0.16; if (this.transit > 0) return; Snd.snip(k); if (this.dist < 13) this.G.snipCaption(this); }
  get mood() { return this.state === 'chase' || this.state === 'caught' ? 'pink' : this.state === 'patrol' || this.state === 'look' ? 'white' : 'amber'; }
  show(dt, hid) {
    const G = this.G, W = G.W, m = W.vane, y = this.y, p = G.pl; m.root.visible = !hid; m.root.position.set(this.x, y, this.z); m.root.rotation.y = this.yaw;
    const chase = this.mood === 'pink'; this.pitch = damp(this.pitch, chase ? clamp((y + 2.0 - (p.y + p.eye)) / Math.max(1.2, this.dist), -0.4, 0.9) : 0.13, 6, dt);
    m.pose(dt, this.moved || 0, { speed: this.v, mode: this.mode, head: this.head, pitch: this.pitch, snip: this.open });
    this.col.lerp(BEAM[this.mood], 1 - Math.exp(-7 * dt)); const fl = chase ? 0.88 + 0.12 * Math.sin(this.sweepT * 31) : 1; m.light(this.col, fl);
    const a = this.yaw + this.head, sx = Math.sin(a), cz = Math.cos(a), hy = y + 2.03, cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), off = Math.max(0, Math.min(0.36, castGrid(this.x, this.z, this.x + sx * 0.6, this.z + cz * 0.6, W.doors) - 0.08)), hx = this.x + sx * off, hz = this.z + cz * off;
    W.beam.visible = W.shaft.visible = !hid; W.beam.position.set(hx, hy, hz); W.beam.target.position.set(hx + sx * cp * 5, hy - sp * 5, hz + cz * cp * 5); W.beam.color.copy(this.col); W.beam.intensity = (chase ? 4.4 : 3.3) * fl;
    const L = castGrid(hx, hz, hx + sx * 11, hz + cz * 11, W.doors); this.shaftLen = damp(this.shaftLen, L + 0.2, 14, dt); const s = W.shaft; s.position.set(hx, hy, hz); s.rotation.set(this.pitch, a, 0, 'YXZ'); const rr = Math.tan(HALF) * this.shaftLen * 0.82; s.scale.set(rr, rr, this.shaftLen); s.material.uniforms.col.value.copy(this.col); s.material.uniforms.k.value = (chase ? 0.34 : 0.24) * fl; s.material.uniforms.len.value = this.shaftLen; s.material.uniforms.t.value = this.sweepT;
  }
}
