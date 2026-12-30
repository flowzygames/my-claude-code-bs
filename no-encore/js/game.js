'use strict';
/* Rules: one goal at a time, the player, what can be used, being caught, and getting out. */
const DIFFS = {
  easy:   { name: 'Acoustic', chase: 2.95, patrol: 1.3,  lure: 1.95, sight: 0.55, hear: 0.75, check: 0,    search: 5,  near: 0.75, wind: 1.3, door: 1.3, spot: 2.6 },
  normal: { name: 'Arena',    chase: 3.4,  patrol: 1.6,  lure: 2.35, sight: 0.85, hear: 0.95, check: 0.35, search: 8,  near: 1, wind: 0.95, door: 0.9, spot: 4.5 },
  hard:   { name: 'Stadium',  chase: 3.65, patrol: 1.85, lure: 2.7,  sight: 1.3, hear: 1.2, check: 0.6,  search: 13, near: 1.25, wind: 0.6, door: 0.5, spot: 5.6 }
};
const STRIKES = 3;
const SPOTS = { pry: [['kisland', -0.45, 0.965, 0.1], ['weights', 0, 1.02, 0.05], ['bar', 0.4, 1.11, 0.1]], key: [['nightstand', 0, 0.615, 0.05]] };
const CAMERAS = [['sidetable', 0, 0.805, 0.03], ['sideboard', -0.5, 0.955, 0.06], ['vanity', 0.5, 0.855, 0.08], ['coffee', 0.3, 0.425, 0], ['closetIsland', 0.4, 0.94, 0.1]];
/* the whole run, in order */
const STEPS = [
  { id: 'pry',     text: 'Grab the crowbar', at: G => G.itemAt('pry') },
  { id: 'case',    text: 'Pry open the flight case', at: G => { const c = propById['case' + G.S.caseN]; return { x: c.x, y: 0.7, z: c.z }; } },
  { id: 'key',     text: 'Steal his garage key', at: G => G.itemAt('key') },
  { id: 'power',   text: 'Turn the lights back on', at: () => ({ x: FUSE.x + FUSE.nx * 0.1, y: 1.3, z: FUSE.z + FUSE.nz * 0.1 }) },
  { id: 'garage',  text: 'Unlock the garage', at: G => { const p = G.pl, d = DOORS.filter(q => q.lock).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; return { x: d.x, y: 1.2, z: d.z }; } },
  { id: 'fit',     text: 'Put the battery in the buggy', at: () => ({ x: propById.buggy.x, y: 1, z: propById.buggy.z }) },
  { id: 'shutter', text: 'Haul up the shutter', at: () => ({ x: propById.hoist.x, y: 1, z: propById.hoist.z }) },
  { id: 'drive',   text: 'Drive!', at: () => ({ x: propById.buggy.x, y: 1, z: propById.buggy.z }) }
];
/* what he shouts */
const LINES = {
  notice: ['Hello? Is that a fan?', 'I heard you NOT clapping!', 'Is somebody leaving?', 'Who is there? Is it me?'],
  chase: ['THERE is my audience!', 'Come back! There are nineteen more tracks!', 'You will miss the KEY CHANGE!', 'Nobody leaves before the encore!'],
  lost: ['Playing hard to get. I respect that.', 'Fine! I will sing to the furniture!', 'They always come back.'],
  flare: ['Is that a CAMERA?', 'Wait! This is my good side!'], pose: ['Perfect. Every single one.', 'Again, but richer!'], song: ['NOT in MY house!', 'Who let a melody in here?'],
  statue: ['I am my own best statue!', 'You looked at ALL of me!', 'SURPRISE!'], miss: ['Empty. Like my calendar.', 'Hm. Just jackets.'],
  in1: ['Where did everybody GO?'], in2: ['I can smell an audience.'], in3: ['No? Just me, then. As usual.'], theft: ['Who is TOUCHING my THINGS?'], dark: ['Lights OUT! Mood lighting!'], light: ['Who touched my DIMMER?'], end: ['That is MY buggy!']
};

function spotPos(s) { const p = propById[s[0]], a = p.rot * Math.PI / 2, c = Math.cos(a), n = Math.sin(a); return { x: p.x + s[1] * c + s[3] * n, y: s[2], z: p.z - s[1] * n + s[3] * c, ry: a }; }

const G = {
  S: null, W: null, pl: null, H: null, mode: 'load', cut: null, intro: null, time: 0, shakeV: 0, using: false, prog: 0, target: null, once: {},

  newState(diff, seed) {
    const r = makeRng(seed), items = { pry: { at: 'spot', s: r.pick(SPOTS.pry) }, key: { at: 'spot', s: SPOTS.key[0] }, battery: { at: 'case' } };
    return { v: 2, seed, diff, step: 0, strikes: 0, time: 0, scares: 0, items, caseN: r.int(2), opened: [0, 0], garage: 0, hoist: 0, dark: 0, doors: {}, lamps: LAMPS.map(() => 0), flares: 1, taken: {}, won: null };
  },
  /* puts world objects in step with a state, whether new or loaded */
  apply(S, at) {
    const W = this.W; this.S = S; W.clearDynamic(); for (const [k, i] of Object.entries(S.items)) if (i.at === 'spot') this.place(k); W.parts.battery.visible = S.items.battery.at === 'used';
    for (const d of DOORS) { const o = W.doors[d.id], s = S.doors[d.id]; o.locked = !!d.lock && !S.garage; o.open = s ? !!s[0] : false; o.a = o.open ? 1 : 0; o.dir = s ? s[1] : 1; o.by = 0; o.slam = false; }
    W.lamps.forEach((l, i) => { l.on = !!S.lamps[i]; l.seen = 0; }); CAMERAS.forEach((s, i) => { if (!S.taken[i]) { const p = spotPos(s); W.pickups.push({ id: i, g: W.addItem('flare', p.x, p.y, p.z, p.ry), x: p.x, y: p.y, z: p.z }); } }); S.opened.forEach((o, i) => { if (o) this.lid(i); });
    const st = propById.start; this.pl = { x: st.x, z: st.z + 1, y: 0, yaw: 0, pitch: 0, eye: 1.62, crouch: false, torch: false, hide: null, speed: 0, vx: 0, vz: 0, stam: 1, tired: false, stride: 0, bob: 0, foot: 0 }; if (at) Object.assign(this.pl, at); W.houseK = S.dark ? 0.24 : 1; W.stutter = 0;
    this.H = new Vane(this); if (at && at.h) this.H.reset(at.h[0], at.h[1], 8); this.cut = this.intro = null; this.once = {}; this.prog = 0; this.target = null; this.using = false; this.guideT = 0; UI.sync(this);
  },
  itemAt(k) { const i = this.S.items[k]; return { x: i.x, y: i.y + 0.1, z: i.z }; },
  goalAt() { const s = STEPS[this.S.step]; return s ? s.at(this) : null; },
  place(k) { const i = this.S.items[k], p = spotPos(i.s); i.x = p.x; i.y = p.y; i.z = p.z; if (this.W.items[k]) this.W.scene.remove(this.W.items[k]); this.W.items[k] = this.W.addItem(k, p.x, p.y, p.z, p.ry || 0); },
  lid(i) { const p = propById['case' + i], b = new Geo(); b.at(0, 0.02, 0, 0.25, 0, 0.03).box('metal', 0.9, 0.05, 0.66, 0, 0, 0, '#3a2c3a').box('brass', 0.95, 0.03, 0.03, 0, 0.03, 0.33, STEEL).box('brass', 0.95, 0.03, 0.03, 0, 0.03, -0.33, STEEL).pop(); const g = b.group((x, y, z, nx, ny, nz, o) => { o[0] = 0.05; o[1] = 0.04; o[2] = 0.045; }, false), a = p.rot * Math.PI / 2; g.position.set(p.x + Math.cos(a) * 0.1 + Math.sin(a) * 0.62, 0, p.z - Math.sin(a) * 0.1 + Math.cos(a) * 0.62); this.W.scene.add(g); this.W.fx.push({ g }); },
  start(diff) { this.apply(this.newState(diff, (Math.random() * 2 ** 31) | 0)); this.mode = 'play'; this.beginIntro(); this.save(); },
  save() {
    const S = this.S, p = this.pl; if (!S || S.won || this.cut || this.mode === 'end') return; S.doors = {}; for (const k in this.W.doors) { const o = this.W.doors[k]; S.doors[k] = [o.open ? 1 : 0, o.dir]; }
    const snap = { S, at: { x: p.hide ? p.ox : p.x, z: p.hide ? p.oz : p.z, yaw: p.yaw, pitch: p.pitch, torch: p.torch, h: this.intro ? [LAIR[0] * C, LAIR[1] * C] : [this.H.x, this.H.z] } }; store.set('run', snap); return snap;
  },
  load(d) { if (!d || !d.S || d.S.v !== 2) return false; this.apply(d.S, d.at); this.mode = 'play'; return true; },

  /* ---- the opening: you are in the wardrobe, and he comes to look ---- */
  beginIntro() {
    const p = this.pl, H = this.H, h = propById.start; p.ox = h.x; p.oz = h.z + 1; p.hide = h; p.hyaw = p.yaw = 0; p.x = h.x; p.z = h.z; p.eye = 1.55; H.reset(17.4 * C, 3.2 * C, 0); H.state = 'intro'; H.yaw = -Math.PI / 2; this.intro = { t: 0, n: 0 }; UI.sync(this);
  },
  updateIntro(dt) {
    const I = this.intro, H = this.H, h = propById.start, x0 = h.x; I.t += dt; const next = () => { I.n++; I.t = 0; H.path = null; }; H.v = 0; H.introPose = 'walk';
    if (I.n === 0) { if (!I.said && I.t > 0.8) { I.said = 1; UI.hint('Stay still. He is coming.', 5200); Snd.hum(0.9); } if (I.t > 1.0 && H.go(dt, 12.9 * C, 2.9 * C, 1.75, 0.5)) { next(); this.cue('in1'); Snd.hum(0.8); } }
    else if (I.n === 1) { H.introPose = 'listen'; if (I.t > 2.1) next(); }
    else if (I.n === 2) { if (H.go(dt, x0 + 0.1, h.z + 1.95, 1.15, 0.22) || I.t > 6) { next(); this.cue('in2'); } }
    else if (I.n === 3) { H.introPose = 'peer'; H.yaw = wrapAngle(H.yaw + wrapAngle(Math.PI - H.yaw) * (1 - Math.exp(-4 * dt))); this.face(dt, clamp(1.5 - I.t * 0.42, 0.40, 1.5), Math.min(9, 2 + I.t * 8)); if (I.t > 1.4 && !I.b) { I.b = 1; Snd.hum(0.5); } if (I.t > 3.3 && !I.c) { I.c = 1; this.W.stutter = 0.5; } if (I.t > 4.3) { next(); this.cue('in3'); } }
    else if (I.n === 4) { H.introPose = 'walk'; if (I.t > 0.5 && (H.go(dt, 10.5 * C, 8.2 * C, 1.8, 0.4) || I.t > 9)) this.endIntro(); if (I.t > 3 && !I.free) { I.free = 1; UI.hint('He is gone. Step out and follow the gold marker.', 6500); } }
  },
  endIntro() { if (!this.intro) return; const early = this.intro.n < 4; this.intro = null; const H = this.H; if (early) { H.reset(19 * C, 10.4 * C, 9); } H.state = 'patrol'; H.goal = null; H.path = null; H.quiet = 9; store.set('seen', 1); },
  /* slides him so that his face sits d metres in front of your eyes */
  face(dt, d, rate) { const H = this.H, e = this.eye(), V = this.W.vane; V.root.updateMatrixWorld(true); const h = V.bones[BI.head].getWorldPosition(new THREE.Vector3()), a = this.pl.hide ? this.pl.hyaw : this.cut ? this.cut.yaw : this.pl.yaw, k = 1 - Math.exp(-rate * dt), tx = e.x + Math.sin(a) * (d + 0.08), tz = e.z + Math.cos(a) * (d + 0.08); H.x += (tx - h.x) * k; H.z += (tz - h.z) * k; return h; },

  /* ---- progress ---- */
  advance() {
    const S = this.S, H = this.H; S.step++; Snd.goal(); UI.goal(true); this.guideT = 0; const id = STEPS[S.step] && STEPS[S.step].id; H.sinceSeen = 30;
    if (id === 'case') setTimeout(() => { if (this.mode !== 'play' || this.cut) return; this.W.stutter = 1.3; Snd.zap(); Snd.laugh(1.2); this.cue('theft'); }, 1500);
    if (id === 'key') { H.still = Math.min(H.still, 6); UI.hint('You have the battery. Now you need his garage key.', 4200); }
    if (id === 'power') { S.dark = 1; Snd.zap(); this.cue('dark'); H.still = 3; UI.hint(coarse ? 'He cut the lights, and the garage lock is electric. Tap Torch.' : 'He cut the lights, and the garage lock is electric. Press F for your torch.', 6500); }
    if (id === 'garage') { S.dark = 0; Snd.zap(); Snd.fit(); this.cue('light'); if (H.state === 'statue' || H.state === 'plinth') { H.state = 'patrol'; H.goal = null; H.disc = null; } H.lure({ x: FUSE.x - 2, z: FUSE.z + 2, kind: 'sound' }); UI.hint('That woke the house up. The garage is through the gym door.', 5000); }
    if (id === 'shutter') UI.hint('The chain is loud. He WILL come. Hide, then come back and finish.', 6000);
    if (id === 'drive') { S.dark = 1; Snd.zap(); this.cue('end'); Snd.laugh(1.3); if (H.state !== 'chase') { H.lure({ x: propById.buggy.x + 1.4, z: propById.buggy.z, kind: 'sound' }); H.sinceSeen = 0; } }
    UI.sync(this); this.save();
  },
  /* where the marker sits: the thing itself, or the next doorway on the way to it */
  guide(dt) {
    this.guideT -= dt; if (this.guideT > 0 && this.mk) return this.mk; this.guideT = 0.3; const p = this.pl, T = this.goalAt(); if (!T) return this.mk = null; const here = regionAt(p.x, p.z), rt = route(p.x, p.z, T.x, T.z); let m = { x: T.x, y: T.y + 0.35, z: T.z, last: true };
    if (rt && here) { const there = regionAt(T.x, T.z); if (there !== here) for (const q of rt.pts) { const R = REGIONS[grid[q.c]]; if (R && R.door && R !== here) { m = { x: R.door.x, y: 1.5, z: R.door.z, last: R === there }; break; } } m.len = rt.len; } const R = regionAt(T.x, T.z); m.room = R && R.name || 'Garage door'; return this.mk = m;
  },

  /* ---- sound that carries ---- */
  noise(x, z, r) { if (!this.intro) this.H.hear(x, z, r); },
  cue(k) { const L = LINES[k]; this.li = this.li || {}; let i = Math.floor(Math.random() * L.length); if (i === this.li[k] && L.length > 1) i = (i + 1) % L.length; this.li[k] = i; UI.cue(k, L[i]); if (k === 'chase' && !this.once.run) { this.once.run = 1; UI.hint('RUN! Get out of his sight, then hide.', 3600); } if (navigator.vibrate && (k === 'chase' || k === 'statue')) try { navigator.vibrate(120); } catch (e) { /* unsupported */ } },
  shake(k) { if (!UI.calm) this.shakeV = Math.max(this.shakeV, k); },
  humCaption(h) { const p = this.pl, a = wrapAngle(Math.atan2(h.x - p.x, h.z - p.z) - p.yaw), side = Math.abs(a) < 0.7 ? 'ahead' : Math.abs(a) > 2.4 ? 'behind you' : a > 0 ? 'to your left' : 'to your right'; UI.caption((h.state === 'chase' ? 'Laughing, ' : 'Humming, ') + (h.dist < 5 ? 'close, ' : '') + side); },
  swing(o, x, z, loud, slam) { if (o.open) return; const d = o.d; o.dir = d.ax === 'z' ? (z < d.z ? -1 : 1) : (x < d.x ? -1 : 1); o.open = true; o.slam = !!slam; if (Math.hypot(d.x - this.pl.x, d.z - this.pl.z) < 14) { Snd.door(loud ? 1 : 0.6); if (slam) { Snd.crate(); this.shake(0.4); } } },

  /* ---- everything you can use, nearest to the middle of the view wins ---- */
  *usables() {
    const S = this.S, W = this.W, p = this.pl, I = S.items, id = (STEPS[S.step] || {}).id;
    if (p.hide) { if (this.intro && this.intro.n < 4) { if (store.get('seen', 0) && (this.intro.n > 0 || this.intro.t > 1)) yield { x: 0, y: 0, z: 0, force: 1, label: 'Skip the opening', act: () => { this.endIntro(); this.unhide(); UI.hint('Follow the gold marker.', 4000); } }; return; } yield { x: 0, y: 0, z: 0, force: 1, label: p.hide.hide === 'bed' ? 'Crawl out' : 'Step out', act: () => this.unhide() }; return; }
    for (const k in W.items) { const i = I[k]; if (i.at === 'spot') yield { x: i.x, y: i.y + 0.05, z: i.z, label: 'Take the ' + ITEM_INFO[k].name.toLowerCase(), act: () => this.take(k) }; }
    for (const q of W.pickups) yield { x: q.x, y: q.y + 0.05, z: q.z, label: 'Take the camera', act: () => this.grab(q) };
    for (const k in W.doors) {
      const o = W.doors[k], d = o.d, z = d.ax === 'z', a = o.a > 0.5, hx = z ? d.x - 0.5 : d.x, hz = z ? d.z : d.z + 0.5, ang = o.g.rotation.y, u = { x: a ? hx + Math.cos(ang) * 0.7 : d.x, y: 1.1, z: a ? hz - Math.sin(ang) * 0.7 : d.z, w: a ? 0.35 : 0 };
      if (!o.locked) { u.label = o.open ? 'Close the door' : 'Open the door'; u.act = () => { if (o.open) { if (Math.hypot(d.x - this.H.x, d.z - this.H.z) < 0.9) return; o.open = false; o.slam = false; Snd.door(p.crouch ? 0.4 : 0.8, p.crouch); } else this.swing(o, p.x, p.z); o.by = 0; this.noise(d.x, d.z, p.crouch ? 2 : 4.5); }; }
      else if (id === 'garage') { u.label = 'Unlock the garage'; u.act = () => { S.garage = 1; for (const q in W.doors) W.doors[q].locked = false; I.key.at = 'used'; Snd.unlock(); this.swing(o, p.x, p.z); this.noise(d.x, d.z, 4); this.advance(); }; } else { u.label = I.key.at === 'held' ? 'Electric lock. The power is off' : 'Garage. Needs his key'; u.no = 1; }
      yield u;
    }
    for (const h of PROPS) if (h.hide) { const a = h.rot * Math.PI / 2; yield { x: h.x + Math.sin(a) * h.d * 0.5, y: h.hide === 'bed' ? 0.3 : 1.2, z: h.z + Math.cos(a) * h.d * 0.5, label: h.hide === 'bed' ? 'Hide under the bed' : 'Hide in the wardrobe', act: () => this.hideIn(h) }; }
    for (const l of W.lamps) yield { x: l.L.x, y: l.L.y, z: l.L.z, w: 0.1, label: l.on ? 'Stop the record' : 'Play a record to lure him', act: () => { l.on = !l.on; l.seen = 0; S.lamps[l.L.i] = l.on ? 1 : 0; Snd.needle(); if (l.on) UI.hint('He hates other people’s music. He will come here to stop it.', 3600); } };
    for (let i = 0; i < 2; i++) if (!S.opened[i]) { const c = propById['case' + i], q = { x: c.x, y: 0.6, z: c.z }; yield I.pry.at === 'held' ? { ...q, label: 'Pry it open', hold: 2.4, loud: 12, tick: 0.75, snd: () => Snd.crate(), act: () => this.openCase(i) } : { ...q, label: 'Flight case. Needs a crowbar', no: 1 }; }
    if (id === 'power') yield { x: FUSE.x + FUSE.nx * 0.1, y: 1.3, z: FUSE.z + FUSE.nz * 0.1, label: 'Throw the breakers', hold: 1.6, loud: 5, tick: 0.5, snd: () => Snd.locked(), act: () => this.advance() };
    const B = propById.buggy, bp = { x: B.x, y: 0.8, z: B.z, big: 1.0 }; if (id === 'fit') yield { ...bp, label: 'Fit the battery', act: () => { I.battery.at = 'used'; W.parts.battery.visible = true; Snd.fit(); this.advance(); } }; else if (id === 'drive') yield { ...bp, label: 'Drive', hold: 1.5, loud: 14, tick: 0.4, snd: () => Snd.crank(), act: () => this.win() }; else yield { ...bp, label: id === 'shutter' ? 'Get the shutter up first' : 'Gold buggy. Needs a battery', no: 1 };
    const h = propById.hoist; if (S.hoist < 1) yield id === 'shutter' ? { x: h.x, y: 0.9, z: h.z - 0.1, label: 'Haul up the shutter', hold: 9, keep: 1, loud: 30, tick: 0.45, snd: () => Snd.chain(), act: () => { S.hoist = 1; Snd.fit(); this.advance(); } } : { x: h.x, y: 0.9, z: h.z - 0.1, label: 'Shutter chain. Fit the battery first', no: 1 };
  },
  findTarget() {
    const p = this.pl, ey = p.eye, fx = Math.sin(p.yaw) * Math.cos(p.pitch), fy = Math.sin(p.pitch), fz = Math.cos(p.yaw) * Math.cos(p.pitch); let best = null, bs = 1e9;
    for (const u of this.usables()) {
      if (u.force) return u; let dx = u.x - p.x, dy = u.y - ey, dz = u.z - p.z; if (Math.abs(dy) > 3) continue; const d = Math.hypot(dx, dy, dz), fl = Math.hypot(dx, dz), lim = 2.05 + (u.big || 0); if (d > lim + 0.35 || fl > lim) continue;
      const ang = Math.acos(clamp((dx * fx + dy * fy + dz * fz) / (d || 1), -1, 1)), okA = u.big ? 0.75 : fl < 0.9 ? 0.85 : 0.5; if (ang > okA) continue; if (fl > 0.3 && castGrid(p.x, p.z, u.x, u.z, null) < fl - 0.35) continue;
      const s = ang * 1.7 + d * 0.22 + (u.w || 0) + (u.no ? 0.18 : 0) + (u.big ? 0.12 : 0); if (s < bs) { bs = s; best = u; }
    }
    return best;
  },
  take(k) { const i = this.S.items[k]; i.at = 'held'; this.W.scene.remove(this.W.items[k]); delete this.W.items[k]; Snd.take(); const id = STEPS[this.S.step].id; if (id === k) { this.advance(); } UI.sync(this); this.save(); },
  grab(q) { const S = this.S; S.taken[q.id] = 1; S.flares++; this.W.scene.remove(q.g); this.W.pickups.splice(this.W.pickups.indexOf(q), 1); Snd.take(); UI.hint('Camera. Throw it and he has to stop and pose.', 3600); UI.sync(this); },
  openCase(i) { const S = this.S; S.opened[i] = 1; this.lid(i); Snd.crate(); if (i === S.caseN) { S.items.battery.at = 'held'; Snd.take(); if (STEPS[S.step].id === 'case') { this.advance(); if (S.items.key.at === 'held') this.advance(); } } else { S.flares += 2; UI.hint('Two cameras. The battery must be in the other case.', 3600); } UI.sync(this); this.save(); },
  hideIn(h) { const p = this.pl, a = h.rot * Math.PI / 2; if (this.H.state === 'chase' && this.H.los && this.H.dist < this.H.D.spot) this.H.sawHide = h; p.ox = p.x; p.oz = p.z; p.hide = h; p.torch = false; p.crouch = false; p.vx = p.vz = 0; p.hyaw = a; p.yaw = a; p.pitch = 0; p.x = h.x; p.z = h.z; Snd.door(0.35, true); this.noise(h.x, h.z, 2); UI.sync(this); },
  unhide() { const p = this.pl, h = p.hide, a = h.rot * Math.PI / 2; p.hide = null; p.x = h.x + Math.sin(a) * (h.d / 2 + 0.42); p.z = h.z + Math.cos(a) * (h.d / 2 + 0.42); collide(p, 0.27, this.W.doors); Snd.door(0.3, true); this.noise(p.x, p.z, 2); if (!this.once.move && !this.cut && this.S.step === 0 && this.S.time < 120) { this.once.move = 1; UI.hint(coarse ? 'Left thumb moves, right thumb looks. Crouch to stay quiet.' : 'W A S D to move, mouse to look, C to crouch, E to use.', 6000); } UI.sync(this); },
  throwIt() {
    const S = this.S, p = this.pl; if (p.hide || this.cut || this.mode !== 'play') return; if (!S.flares) { UI.hint('No cameras left.', 1800); return; } S.flares--;
    const g = itemMesh('flare'), c = Math.cos(p.pitch + 0.16), v = 8.6; g.position.set(p.x + Math.sin(p.yaw) * 0.3, p.eye - 0.1, p.z + Math.cos(p.yaw) * 0.3); this.W.scene.add(g); Snd.flare(); const s = glowSprite(2.2, 0xffffff, 0); s.position.y = 0.2; g.add(s); g.userData.halo = s;
    this.W.fx.push({ g, fly: true, kind: 'flare', vx: Math.sin(p.yaw) * c * v, vy: Math.sin(p.pitch + 0.16) * v, vz: Math.cos(p.yaw) * c * v, light: 0, col: 0xf4f0ff, x: g.position.x, z: g.position.z }); UI.sync(this);
  },
  updateFx(dt) {
    const W = this.W; for (const f of W.fx.slice()) {
      const q = f.g.position; if (f.fly) {
        f.vy -= 12 * dt; const nx = q.x + f.vx * dt, nz = q.z + f.vz * dt, L = Math.hypot(nx - q.x, nz - q.z), hit = castGrid(q.x, q.z, nx, nz, W.doors) < L - 1e-3 || PROPS.some(p => p.solid && q.y < p.h && Math.abs(nx - p.x) < p.hx && Math.abs(nz - p.z) < p.hz); if (hit) { f.vx *= -0.25; f.vz *= -0.25; } else { q.x = nx; q.z = nz; } q.y += f.vy * dt; f.g.rotation.x += dt * 9;
        if (q.y <= 0.03) { q.y = 0.03; f.fly = false; f.flare = true; f.live = true; f.life = 12; f.g.rotation.set(0, Math.random() * TAU, 0); this.noise(q.x, q.z, 5); } f.x = q.x; f.z = q.z;
      } else if (f.flare) { f.life -= dt; if (f.life <= 0) f.live = false; const ph = f.life * 1.6 % 1, fl = f.live && ph > 0.86 ? 1 : 0; if (fl && !f.was && Math.hypot(q.x - this.pl.x, q.z - this.pl.z) < 15) Snd.shutter(); f.was = fl; f.light = f.live ? (UI.calm ? 1.2 : fl * 4.5) : 0; if (f.g.userData.halo) f.g.userData.halo.material.opacity = UI.calm ? 0.4 : fl * 0.95; if (!f.live) { W.scene.remove(f.g); W.fx.splice(W.fx.indexOf(f), 1); } }
    }
  },

  /* ---- the player ---- */
  updatePlayer(dt, inp) {
    const p = this.pl, W = this.W, R = regionAt(p.x, p.z), h = p.hide; if (h) { p.yaw = p.hyaw + clamp(wrapAngle(p.yaw - p.hyaw), -0.75, 0.75); p.pitch = clamp(p.pitch, -0.35, 0.35); p.speed = 0; p.eye = damp(p.eye, h.hide === 'bed' ? 0.2 : 1.55, 12, dt); p.stam = Math.min(1, p.stam + dt * 0.2); return; }
    let mx = inp.mx, my = inp.my, m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; m = 1; } const run = inp.run && my > 0.1 && !p.crouch && !p.tired && p.stam > 0; p.running = run && m > 0.5; const sp = p.crouch ? 1.25 : p.running ? 4.05 : 2.35;
    p.stam = clamp(p.stam + (p.running ? -dt / 6 : dt / (m > 0.1 ? 8 : 5)), 0, 1); if (p.stam <= 0) p.tired = true; if (p.stam > 0.35) p.tired = false;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), tx = (s * my - c * mx) * sp, tz = (c * my + s * mx) * sp; p.vx = damp(p.vx, tx, 12, dt); p.vz = damp(p.vz, tz, 12, dt); const ox = p.x, oz = p.z; p.x += p.vx * dt; p.z += p.vz * dt; collide(p, 0.27, W.doors);
    if (this.H.state !== 'chase' && !this.H.hidden) { const dx = p.x - this.H.x, dz = p.z - this.H.z, d = Math.hypot(dx, dz); if (d < 0.5 && d > 0.01) { p.x += dx / d * (0.5 - d); p.z += dz / d * (0.5 - d); } }
    const mv = Math.hypot(p.x - ox, p.z - oz); p.speed = mv / dt; p.eye = damp(p.eye, p.crouch ? 0.95 : 1.62, 10, dt); p.stride += mv; p.bob += mv; const len = p.crouch ? 1.0 : p.running ? 1.75 : 1.35;
    if (p.stride > len) { p.stride = 0; p.foot ^= 1; const fl = R ? R.floor : 'marble', k = { carpet: 0.7, rubber: 0.8, parquet: 1.1, concrete: 1, checker: 1.1, marble: 1.1, mosaic: 1.05 }[fl] || 1; Snd.step(fl, p.crouch ? 0.25 : p.running ? 1 : 0.6); this.noise(p.x, p.z, (p.crouch ? 0.9 : p.running ? 9 : 3.8) * k); }
  },
  crouch() { const p = this.pl; if (p.hide || this.cut) return; p.crouch = !p.crouch; UI.sync(this); },
  torch() { const p = this.pl; if (p.hide || this.cut) return; p.torch = !p.torch; Snd.click(); UI.sync(this); },
  press() { const u = this.target; if (this.cut || this.mode !== 'play' || !u) return; if (u.no) { Snd.locked(); return; } if (!u.hold) { u.act(); this.target = null; } else this.using = true; },
  release() { this.using = false; },

  /* ---- being caught, and getting away ---- */
  caught() {
    if (this.cut) return; const p = this.pl, H = this.H; if (p.hide) this.unhide(); p.crouch = false; H.state = 'caught'; H.aw = 1; UI.closeAll(); const dx = H.x - p.x, dz = H.z - p.z; H.yaw = Math.atan2(-dx, -dz); H.head = 0;
    Snd.caught(); this.shake(1); this.W.stutter = 0; this.cut = { t: 0, yaw: Math.atan2(dx, dz), stage: 0 }; this.using = false; UI.sync(this); if (navigator.vibrate) try { navigator.vibrate([60, 40, 260]); } catch (e) { /* unsupported */ }
  },
  updateCut(dt) {
    const c = this.cut, p = this.pl; c.t += dt; p.yaw = wrapAngle(p.yaw + wrapAngle(c.yaw - p.yaw) * (1 - Math.exp(-20 * dt))); p.eye = damp(p.eye, 1.62, 8, dt); this.H.update(dt); const h = this.face(dt, clamp(0.95 - c.t * 1.5, 0.30, 0.95), 26); p.pitch = damp(p.pitch, Math.atan2(h.y + 0.07 - p.eye, Math.hypot(h.x - p.x, h.z - p.z)), 22, dt); if (c.t < 1) this.shake(0.5 + 0.5 * c.t);
    UI.black(c.t > 1.25 ? 1 : 0); if (c.t > 1.7 && c.stage === 0) { c.stage = 1; const S = this.S; S.strikes++; if (S.strikes >= STRIKES) { this.finish('over'); return; } UI.veil(S.strikes, () => { this.cut = null; UI.black(0); this.save(); }); this.respawn(); }
  },
  respawn() { const p = this.pl, st = propById.start; Object.assign(p, { x: st.x, z: st.z + 1, yaw: 0, pitch: 0, crouch: false, hide: null, stam: 1, vx: 0, vz: 0 }); for (const k in this.W.doors) { const o = this.W.doors[k]; if (o.by) { o.open = false; o.by = 0; } } this.H.reset(LAIR[0] * C, LAIR[1] * C, 12); this.W.lamps.forEach((l, i) => { l.on = false; this.S.lamps[i] = 0; }); UI.sync(this); },
  win() { this.S.won = 'away'; Snd.engine(); this.finish('away'); },
  finish(how) { this.mode = 'end'; this.cut = null; store.del('run'); const S = this.S; if (how !== 'over') { Snd.win(); const best = store.get('best2', {}); if (!best[S.diff] || S.time < best[S.diff]) { best[S.diff] = Math.round(S.time); store.set('best2', best); } } else Snd.lose(); UI.end(this, how); },

  step(dt, inp) {
    if (this.mode !== 'play') return; const S = this.S, p = this.pl, H = this.H; this.time += dt;
    if (this.cut) { this.updateCut(dt); this.W.update(dt, this.eye(), p, H, S); return; }
    S.time += dt; p.yaw = wrapAngle(p.yaw - inp.lx); p.pitch = clamp(p.pitch - inp.ly, -1.35, 1.35); this.updatePlayer(dt, inp); this.updateFx(dt); if (this.intro) this.updateIntro(dt); H.update(dt); if (this.cut) return;
    /* using */
    const u = this.findTarget(), same = this.target && u && this.target.label === u.label; this.target = u; if (!same && !(u && u.keep)) this.prog = 0; if (u && u.keep) this.prog = S.hoist;
    if (this.using && u && u.hold && !u.no) { this.prog += dt / u.hold; this.tickT = (this.tickT || 0) - dt; if (this.tickT <= 0) { this.tickT = u.tick; u.snd(); this.noise(u.x, u.z, u.loud); } if (u.keep) S.hoist = Math.min(1, this.prog); if (this.prog >= 1) { this.prog = 0; this.using = false; u.act(); this.target = null; if (this.mode !== 'play') return; } } else if (!(u && u.keep)) this.prog = Math.max(0, this.prog - dt * 1.5);
    /* heartbeat, and the chase drum */
    const chase = H.state === 'chase' || H.state === 'burst', near = chase ? 1 : H.state === 'statue' ? 0 : clamp(1 - H.dist / 10, 0, 1) * (H.mood === 'amber' ? 0.9 : 0.65); this.fear = damp(this.fear || 0, near, 1.6, dt); this.heartT = (this.heartT || 0) - dt; if (this.fear > 0.18 && !chase && this.heartT <= 0) { Snd.heart(this.fear); this.heartT = lerp(1.25, 0.46, this.fear); }
    this.beatK = damp(this.beatK || 0, chase ? 1 : 0, chase ? 6 : 1.2, dt); this.beatT = (this.beatT || 0) - dt; if (this.beatK > 0.08 && this.beatT <= 0) { const c = clamp(1 - H.dist / 9, 0, 1); this.beatN = (this.beatN || 0) + 1; Snd.beat(this.beatN, this.beatK, c); this.beatT = lerp(0.235, 0.17, c); }
    this.songT = (this.songT || 0) - dt; if (this.songT <= 0) { this.songT = 0.22; this.songN = (this.songN || 0) + 1; let v = 0; for (const l of this.W.lamps) if (l.on) v = Math.max(v, 1 - Math.hypot(l.L.x - p.x, l.L.z - p.z) / 24); if (v > 0.03) Snd.tune(this.songN, v); }
    this.saveT = (this.saveT || 0) + dt; if (this.saveT > 8 && !chase) { this.saveT = 0; this.save(); } this.guide(dt); this.W.update(dt, this.eye(), p, H, S);
  },
  eye() { const p = this.pl; let x = p.x, z = p.z; if (p.hide) { const h = p.hide, o = h.d / 2 + (h.hide === 'bed' ? 0.03 : 0.06); x = h.x + Math.sin(p.hyaw) * o; z = h.z + Math.cos(p.hyaw) * o; } return { x, y: p.eye, z }; }
};
