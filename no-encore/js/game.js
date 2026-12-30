'use strict';
/* Rules: the player, what can be used, the champagne, the drop, and the two ways out of the house. */
const DIFFS = {
  easy:   { name: 'Acoustic', chase: 2.85, patrol: 1.25, lure: 1.85, sight: 0.6, hear: 0.78, check: 0,    search: 7,  near: 0.4 },
  normal: { name: 'Arena',    chase: 3.3,  patrol: 1.55, lure: 2.25, sight: 1.0, hear: 1.0,  check: 0.2,  search: 11, near: 0.8 },
  hard:   { name: 'Stadium',  chase: 3.68, patrol: 1.8,  lure: 2.6,  sight: 1.4, hear: 1.2,  check: 0.42, search: 15, near: 1.15 }
};
const HORN = { every: 48, len: 8 }, TIDES = 4;
const SPOTS = {
  key: [['vanity', 0.3, 0.855, 0.06], ['piano', 0.1, 0.93, 0.35], ['nightstand', 0, 0.615, 0], ['closetIsland', -0.4, 0.94, 0.1]],
  pry: [['garageBench', 0, 0.885, 0.05], ['kisland', -0.45, 0.985, -0.1], ['weights', 0, 1.02, 0.05]],
  fuse: [['console', 0.7, 0.98, -0.12], ['counter', 0.1, 0.935, 0.08], ['cellarTable', 0, 0.805, 0.04], ['bar', 0.5, 1.11, 0.1]],
  tape: [['safe', 0, 0.915, 0.02]],
  aerial: [['plinthA', 0, 1.205, 0], ['plinthB', 0, 1.205, 0]]
};
const BOTTLES = [['bar', -0.2, 1.105, 0.12], ['sideboard', 0.4, 0.955, 0.05], ['counter', 0.45, 0.935, 0.1], ['coffee', 0.4, 0.425, -0.1], ['cellarTable', 0.42, 0.805, 0.05], ['basins', 0, 0.885, 0.1], ['kisland', 0.95, 0.955, 0.2], ['garageBench', -0.55, 0.885, 0.1], ['closetIsland', 0, 0.94, -0.2], ['dtable', 0.4, 0.815, 0.12]];
const FLARES = [['sidetable', 0.4, 0.805, 0.03], ['sideboard', -0.5, 0.955, 0.06], ['vanity', 0.6, 0.855, 0.08], ['press', 0, 0.525, 0.3]];
const NOTES = [
  { at: ['sidetable', -0.2, 0.805, 0.05], title: 'Welcome card', body: ['Dear guest. You are here for the first full play of my new album. It has four sides and there are no breaks.', 'If you slip out, I will come and find you. I bring my own follow-spot, because I am always lit. White means I am strolling. Amber means I am curious. Pink means I have seen you, and I am thrilled.', 'With love, Magnus Vane.'] },
  { at: ['coffee', -0.1, 0.425, 0.15], title: 'Note from the last assistant', body: ['He cannot stand hearing anyone else in this house. Put on one of the record players and he will cross the whole building to take it off.', 'Cameras are quicker. Throw one and he has to stop and pose. Even if he is running.'] },
  { at: ['console', -0.5, 0.98, -0.1], title: 'Studio schedule', body: ['The house system tests the drop for eight seconds in every forty-eight.', 'You cannot hear a car crash over it. Do anything loud then.'] },
  { at: ['garageBench', 0.5, 0.885, 0.1], title: 'Garage clipboard', body: ['The gold buggy still runs. He took the battery and the steering wheel out so that nobody could leave early.', 'Haul the garage door up before you load her. The chain is horribly loud, so wait for the drop.'] },
  { at: ['nightstand', 0.0, 0.615, 0.12], title: 'Resignation letter', body: ['If anyone finds the master tape, please play it to the city. The desk is on the roof stage. It needs power from the plant room, the tape from the vault, and an aerial.', 'The lift code is the three record covers over the atrium, left to right. He changes them every party.', 'Once they have heard it, he will never be able to throw one of these again.'] }
];
const GOALS = {
  roof: { title: 'Leak the album', rows: [
    ['Fit a fuse and start the generator', S => S.power], ['Set the lift to the three record covers', S => S.tower], ['Load the master tape', S => S.items.tape.at === 'used'], ['Fit the aerial', S => S.items.aerial.at === 'used'], ['Go live', S => S.won === 'lit']] },
  buggy: { title: 'Take the gold buggy', rows: [
    ['Haul up the garage door', S => S.hoist >= 1], ['Fit the battery', S => S.items.battery.at === 'used'], ['Fit the steering wheel', S => S.items.wheel.at === 'used'], ['Drive', S => S.won === 'away']] }
};
const TIDE_TEXT = ['', 'Side one was a warm-up. He opened a very large bottle to celebrate, and the cellar floor is wet.', 'Side two was mostly his laugh. The basement is knee deep in champagne.', 'Side three was one note. The basement is chest deep. Crouch and you go under, where he cannot see you.'];
/* what he shouts */
const LINES = {
  notice: ['Hello? Is that a fan?', 'I heard you NOT clapping!', 'Is somebody leaving?', 'Who is there? Is it me?'],
  chase: ['THERE is my audience!', 'Come back! There are nineteen more tracks!', 'You will miss the KEY CHANGE!', 'Nobody leaves before the encore!'],
  lost: ['Playing hard to get. I respect that.', 'Fine! I will sing to the furniture!', 'They always come back.'],
  flare: ['Is that a CAMERA?', 'Wait! This is my good side!'], pose: ['Perfect. Every single one.', 'Again, but richer!'], song: ['NOT in MY house!', 'Who let a melody in here?']
};

function spotPos(s) { const p = propById[s[0]], a = p.rot * Math.PI / 2, c = Math.cos(a), n = Math.sin(a); return { x: p.x + s[1] * c + s[3] * n, y: p.y + s[2], z: p.z - s[1] * n + s[3] * c, ry: a }; }

const G = {
  S: null, W: null, pl: null, H: null, mode: 'load', cut: null, time: 0, shakeV: 0, using: false, prog: 0, target: null,

  newState(diff, seed) {
    const r = makeRng(seed), items = {}; for (const k of Object.keys(SPOTS)) items[k] = { at: 'spot', s: r.pick(SPOTS[k]) };
    const cr = r.shuffle(['battery', 'wheel', 'flares']); items.battery = { at: 'crate' }; items.wheel = { at: 'crate' };
    return { v: 1, seed, diff, tide: 0, time: 0, items, crates: cr.map(k => ({ has: k, open: 0 })), code: r.shuffle([0, 1, 2, 3, 4, 5]).slice(0, 3), dial: [0, 0, 0], doors: {}, lamps: LAMPS.map(() => 0), power: 0, fuse: 0, tower: 0, hoist: 0, bottles: 1, flares: 0, taken: {}, read: {}, horn: 14, shards: [[20.4, 17.2], [9.6, 16.4]].map(c => [c[0] * C, c[1] * C]), won: null };
  },
  /* puts world objects in step with a state, whether new or loaded */
  apply(S, at) {
    const W = this.W; this.S = S; W.clearDynamic(); W.setCode(S.code);
    for (const [k, i] of Object.entries(S.items)) if (i.at === 'spot') this.place(k);
    for (const k in W.parts) W.parts[k].visible = !!S.items[k] && S.items[k].at === 'used';
    for (const d of DOORS) { const o = W.doors[d.id], s = S.doors[d.id]; o.locked = s ? !!s[1] : !!d.lock; o.open = s ? !!s[0] : false; o.a = o.open ? 1 : 0; o.dir = s ? s[2] : 1; o.by = 0; }
    W.lamps.forEach((l, i) => { l.on = !!S.lamps[i]; l.seen = 0; });
    BOTTLES.forEach((s, i) => { if (!S.taken['b' + i]) this.pickup('b' + i, 'bottle', s); }); FLARES.forEach((s, i) => { if (!S.taken['f' + i]) this.pickup('f' + i, 'flare', s); });
    NOTES.forEach((n, i) => { const p = spotPos(n.at), g = W.addItem('note', p.x, p.y, p.z, p.ry + 0.3); W.pickups.push({ id: 'n' + i, kind: 'note', n: i, g, x: p.x, y: p.y, z: p.z }); });
    S.crates.forEach((c, i) => { if (c.open) this.lid(i); }); S.shards.forEach(s => W.addShard(s[0], s[1])); W.waterY = TIDE_Y[S.tide];
    this.pl = { x: START[0] * C, z: START[1] * C, y: 0, yaw: START[2], pitch: 0, eye: 1.62, crouch: false, torch: false, hide: null, under: false, speed: 0, vx: 0, vz: 0, stam: 1, tired: false, breath: 1, stride: 0, bob: 0, foot: 0 }; if (at) Object.assign(this.pl, at); this.pl.y = floorAt(this.pl.x, this.pl.z);
    this.H = new Vane(this); if (at && at.h) this.H.reset(at.h[0], at.h[1], 8); this.cut = null; this.prog = 0; this.target = null; this.using = false; UI.sync(this);
  },
  place(k) { const i = this.S.items[k], p = i.p || spotPos(i.s); i.x = p.x; i.y = p.y; i.z = p.z; if (this.W.items[k]) this.W.scene.remove(this.W.items[k]); this.W.items[k] = this.W.addItem(k, p.x, p.y, p.z, p.ry || 0); },
  pickup(id, kind, s) { const p = spotPos(s), g = this.W.addItem(kind, p.x, p.y, p.z, p.ry); this.W.pickups.push({ id, kind, g, x: p.x, y: p.y, z: p.z }); },
  lid(i) { const p = propById['crate' + i], b = new Geo(); for (let k = 0; k < 3; k++) if (!k) b.at(0, 0.02, 0, 0.25, 0, 0.03).box('metal', 0.9, 0.05, 0.66, 0, 0, 0, '#3a2c3a').box('brass', 0.95, 0.03, 0.03, 0, 0.03, 0.33, STEEL).box('brass', 0.95, 0.03, 0.03, 0, 0.03, -0.33, STEEL).pop(); const g = b.group(null, false), a = p.rot * Math.PI / 2; g.position.set(p.x + Math.cos(a) * 0.1 + Math.sin(a) * 0.62, p.y, p.z - Math.sin(a) * 0.1 + Math.cos(a) * 0.62); this.W.scene.add(g); this.W.fx.push({ g }); },
  start(diff) { this.apply(this.newState(diff, (Math.random() * 2 ** 31) | 0)); this.mode = 'play'; this.save(); },
  save() {
    const S = this.S, p = this.pl; if (!S || S.won || this.cut || this.mode === 'end') return; S.doors = {}; for (const k in this.W.doors) { const o = this.W.doors[k]; S.doors[k] = [o.open ? 1 : 0, o.locked ? 1 : 0, o.dir]; }
    const snap = { S, at: { x: p.hide ? p.ox : p.x, z: p.hide ? p.oz : p.z, yaw: p.yaw, pitch: p.pitch, torch: p.torch, h: [this.H.x, this.H.z] } }; store.set('run', snap); return snap;
  },
  load(d) { if (!d || !d.S || d.S.v !== 1) return false; this.apply(d.S, d.at); this.mode = 'play'; return true; },

  /* ---- sound that carries ---- */
  get horn() { return this.S.horn > HORN.every - HORN.len; },
  noise(x, z, r) { const loud = r; if (this.horn) { UI.noise(loud, true); return; } if (this.S.power) { const g = propById.generator; if (Math.hypot(x - g.x, z - g.z) < 7) r *= 0.55; } UI.noise(loud, false); this.H.hear(x, z, r); },
  cue(k) { const L = LINES[k]; this.li = this.li || {}; let i = Math.floor(Math.random() * L.length); if (i === this.li[k]) i = (i + 1) % L.length; this.li[k] = i; UI.cue(k, L[i]); if (navigator.vibrate && k === 'chase') try { navigator.vibrate(120); } catch (e) { /* unsupported */ } },
  shake(k) { if (!UI.calm) this.shakeV = Math.max(this.shakeV, k); },
  snipCaption(h) { const p = this.pl, a = wrapAngle(Math.atan2(h.x - p.x, h.z - p.z) - p.yaw), side = Math.abs(a) < 0.7 ? 'ahead' : Math.abs(a) > 2.4 ? 'behind you' : a > 0 ? 'to your left' : 'to your right'; UI.caption('Humming, ' + (h.dist < 5 ? 'close, ' : '') + side); },
  swing(o, x, z, loud) { if (o.open) return; const d = o.d; o.dir = d.ax === 'z' ? (z < d.z ? -1 : 1) : (x < d.x ? -1 : 1); o.open = true; if (Math.hypot(d.x - this.pl.x, d.z - this.pl.z) < 14) Snd.door(loud ? 1 : 0.6); },

  /* ---- everything you can use, nearest to the middle of the view wins ---- */
  *usables() {
    const S = this.S, W = this.W, p = this.pl, I = S.items, held = k => I[k].at === 'held';
    if (p.hide) { yield { x: 0, y: 0, z: 0, force: 1, label: p.hide.hide === 'bed' ? 'Crawl out' : 'Step out', act: () => this.unhide() }; return; }
    for (const k in W.items) { const i = I[k]; if (i.at !== 'spot') continue; yield { x: i.x, y: i.y + 0.05, z: i.z, label: 'Take the ' + ITEM_INFO[k].name.toLowerCase(), act: () => this.take(k) }; }
    for (const q of W.pickups) { const n = q.kind === 'note'; yield { x: q.x, y: q.y + 0.05, z: q.z, w: n ? 0.1 : 0, label: n ? 'Read: ' + NOTES[q.n].title : q.kind === 'bottle' ? 'Take the bottle' : 'Take the camera', act: () => n ? this.read(q.n) : this.grab(q) }; }
    for (const k in W.doors) {
      const o = W.doors[k], d = o.d, z = d.ax === 'z', a = o.a > 0.5, side = z ? (p.z < d.z ? -1 : 1) : (p.x < d.x ? -1 : 1), hx = z ? d.x - 0.5 : d.x, hz = z ? d.z : d.z + 0.5, ang = o.g.rotation.y, u = { x: a ? hx + Math.cos(ang) * 0.7 : d.x, y: d.y + 1.1, z: a ? hz - Math.sin(ang) * 0.7 : d.z, w: a ? 0.35 : 0 };
      if (!o.locked) { u.label = o.open ? 'Close the door' : 'Open the door'; u.act = () => { if (o.open) { if (Math.hypot(d.x - this.H.x, d.z - this.H.z) < 0.9) return; o.open = false; Snd.door(p.crouch ? 0.4 : 0.8, p.crouch); } else this.swing(o, p.x, p.z); o.by = 0; this.noise(d.x, d.z, p.crouch ? 2 : 5); }; }
      else if (d.lock === 'key') held('key') ? (u.label = 'Open the vault with the card', u.act = () => { o.locked = false; I.key.at = 'used'; Snd.unlock(); this.noise(d.x, d.z, 3); UI.sync(this); this.save(); }) : (u.label = 'Tape vault. Needs a vault card', u.no = 1);
      else if (d.lock === 'bolt') side < 0 ? (u.label = 'Draw the bolt', u.act = () => { o.locked = false; Snd.unlock(); this.noise(d.x, d.z, 4); }) : (u.label = 'Bolted from the other side', u.no = 1);
      else { u.label = 'Set the lift code'; u.act = () => UI.latch(this, o); }
      yield u;
    }
    for (const h of PROPS) if (h.hide) { const a = h.rot * Math.PI / 2; yield { x: h.x + Math.sin(a) * h.d * 0.5, y: h.y + (h.hide === 'bed' ? 0.3 : 1.2), z: h.z + Math.cos(a) * h.d * 0.5, label: h.hide === 'bed' ? 'Hide under the bed' : 'Hide in the wardrobe', act: () => this.hideIn(h) }; }
    for (const l of W.lamps) yield { x: l.L.x, y: l.L.y, z: l.L.z, w: 0.1, label: l.on ? 'Stop the record' : 'Play someone else’s record', act: () => { l.on = !l.on; l.seen = 0; S.lamps[l.L.i] = l.on ? 1 : 0; Snd.needle(); } };
    for (let i = 0; i < 3; i++) if (!S.crates[i].open) { const c = propById['crate' + i]; yield held('pry') ? { x: c.x, y: c.y + 0.6, z: c.z, label: 'Pry the flight case open', hold: 2.4, loud: 12, tick: 0.75, snd: () => Snd.crate(), act: () => this.openCrate(i) } : { x: c.x, y: c.y + 0.6, z: c.z, label: 'Flight case. Needs a crowbar', no: 1 }; }
    const g = propById.generator, gp = { x: g.x - 0.68, y: g.y + 0.9, z: g.z - 0.5 };
    if (!S.power) yield S.fuse ? { ...gp, label: 'Crank the generator', hold: 4, loud: 13, tick: 0.5, keep: 'crank', snd: () => Snd.crank(), act: () => { S.power = 1; Snd.fit(); UI.toast('The generator is running. The roof stage has power.'); this.save(); } } : held('fuse') ? { ...gp, label: 'Fit the stage fuse', act: () => { S.fuse = 1; I.fuse.at = 'used'; Snd.fit(); UI.sync(this); } } : { ...gp, label: 'Generator. Needs a stage fuse', no: 1 };
    const la = cellCentre(...LINK.a), lb = cellCentre(...LINK.b), ly = roomById.roof.y, ay = roomById.lift.y;
    yield { x: propById.liftCage.x, y: ay + 1.2, z: propById.liftCage.z + 0.7, label: 'Ride up to the roof stage', act: () => this.climb(lb.x, lb.z - 0.3, Math.PI) }; yield { x: lb.x, y: ly + 1.1, z: lb.z + 0.7, label: 'Ride back down', act: () => this.climb(la.x, la.z + 0.4, 0) };
    const L = propById.desk, lp = { x: L.x, y: ly + 1.0, z: L.z, big: 0.8 };
    if (I.tape.at !== 'used' && held('tape')) yield { ...lp, label: 'Load the master tape', act: () => this.fit('tape') }; else if (I.aerial.at !== 'used' && held('aerial')) yield { ...lp, label: 'Fit the aerial', act: () => this.fit('aerial') };
    else { const need = [I.tape.at !== 'used' && 'the master tape', I.aerial.at !== 'used' && 'an aerial', !S.power && 'power'].filter(Boolean); yield need.length ? { ...lp, label: 'Broadcast desk. Needs ' + need.join(' and ').replace(/ and (?=.* and )/, ', '), no: 1 } : { ...lp, label: 'Go live to the whole city', hold: 3, loud: 14, tick: 0.6, snd: () => Snd.crank(), act: () => this.win('lit') }; }
    const B = propById.buggy, bp = { x: B.x, y: B.y + 0.8 + W.afloat, z: B.z, big: 1.0 };
    if (I.battery.at !== 'used' && held('battery')) yield { ...bp, label: 'Fit the battery', act: () => this.fit('battery') }; else if (I.wheel.at !== 'used' && held('wheel')) yield { ...bp, label: 'Fit the steering wheel', act: () => this.fit('wheel') };
    else { const need = [I.battery.at !== 'used' && 'a battery', I.wheel.at !== 'used' && 'a steering wheel', S.hoist < 1 && 'the garage door raised'].filter(Boolean); yield need.length ? { ...bp, label: 'Gold buggy. Needs ' + (need.length > 2 ? need.slice(0, 2).join(', ') + ' and ' + need[2] : need.join(' and ')), no: 1 } : { ...bp, label: 'Drive', hold: 2.5, loud: 12, tick: 0.5, snd: () => Snd.crank(), act: () => this.win('away') }; }
    const h = propById.hoist; if (S.hoist < 1) yield { x: h.x, y: h.y + 0.9, z: h.z - 0.1, label: 'Haul up the garage door', hold: 8, keep: 'hoist', loud: 12, tick: 0.45, snd: () => Snd.chain(), act: () => { S.hoist = 1; Snd.fit(); UI.toast('The garage door is up.'); UI.sync(this); this.save(); } };
  },
  findTarget() {
    const p = this.pl, ey = p.y + p.eye, fx = Math.sin(p.yaw) * Math.cos(p.pitch), fy = Math.sin(p.pitch), fz = Math.cos(p.yaw) * Math.cos(p.pitch); let best = null, bs = 1e9;
    for (const u of this.usables()) {
      if (u.force) return u; let dx = u.x - p.x, dy = u.y - ey, dz = u.z - p.z; if (Math.abs(dy) > 3) continue; const d = Math.hypot(dx, dy, dz), fl = Math.hypot(dx, dz), lim = 2.05 + (u.big || 0); if (d > lim + 0.35 || fl > lim) continue;
      const ang = Math.acos(clamp((dx * fx + dy * fy + dz * fz) / (d || 1), -1, 1)), okA = u.big ? 0.75 : fl < 0.9 ? 0.85 : 0.5; if (ang > okA) continue; if (fl > 0.3 && castGrid(p.x, p.z, u.x, u.z, null) < fl - 0.35) continue;
      const s = ang * 1.7 + d * 0.22 + (u.w || 0) + (u.no ? 0.18 : 0) + (u.big ? 0.12 : 0); if (s < bs) { bs = s; best = u; }
    }
    return best;
  },
  take(k) { const i = this.S.items[k]; i.at = 'held'; this.W.scene.remove(this.W.items[k]); delete this.W.items[k]; Snd.take(); UI.toast(ITEM_INFO[k].name + '. ' + ITEM_INFO[k].hint + '.'); UI.sync(this); this.save(); },
  grab(q) { const S = this.S; S.taken[q.id] = 1; this.W.scene.remove(q.g); this.W.pickups.splice(this.W.pickups.indexOf(q), 1); q.kind === 'bottle' ? S.bottles++ : S.flares++; Snd.take(); UI.toast(q.kind === 'bottle' ? 'Bottle. Throw it to make a noise somewhere else.' : 'Camera. Throw it and he has to stop and pose.'); UI.sync(this); },
  read(n) { this.S.read[n] = 1; Snd.paper(); UI.note(NOTES[n]); },
  fit(k) { this.S.items[k].at = 'used'; this.W.parts[k].visible = true; Snd.fit(); UI.toast({ tape: 'The tape is loaded.', aerial: 'The aerial is up.', battery: 'The battery is in.', wheel: 'It steers.' }[k]); UI.sync(this); this.save(); },
  openCrate(i) { const c = this.S.crates[i], p = propById['crate' + i]; c.open = 1; this.lid(i); Snd.crate(); if (c.has === 'flares') { this.S.flares += 2; UI.toast('Two cameras. Throw one and he has to stop and pose.'); } else { this.S.items[c.has] = { at: 'spot', p: { x: p.x, y: p.y + 0.72, z: p.z, ry: 0.5 } }; this.place(c.has); } UI.sync(this); this.save(); },
  hideIn(h) { const p = this.pl, a = h.rot * Math.PI / 2; if (this.H.state === 'chase' && this.H.los) this.H.sawHide = h; p.ox = p.x; p.oz = p.z; p.hide = h; p.torch = false; p.crouch = false; p.vx = p.vz = 0; p.hyaw = a; p.yaw = a; p.pitch = 0; p.x = h.x; p.z = h.z; Snd.door(0.35, true); this.noise(h.x, h.z, 2); UI.sync(this); },
  unhide() { const p = this.pl, h = p.hide, a = h.rot * Math.PI / 2; p.hide = null; p.x = h.x + Math.sin(a) * (h.d / 2 + 0.42); p.z = h.z + Math.cos(a) * (h.d / 2 + 0.42); collide(p, 0.27, this.W.doors); Snd.door(0.3, true); this.noise(p.x, p.z, 2); UI.sync(this); },
  climb(x, z, yaw) { const p = this.pl; UI.fade(() => { p.x = x; p.z = z; p.y = floorAt(x, z); p.yaw = yaw; p.pitch = 0; }); for (let i = 0; i < 4; i++) setTimeout(() => Snd.click(), i * 130); this.noise(p.x, p.z, 4); },
  throwIt(kind) {
    const S = this.S, p = this.pl, key = kind === 'bottle' ? 'bottles' : 'flares'; if (p.hide || this.cut || this.mode !== 'play') return; if (!S[key]) { UI.toast(kind === 'bottle' ? 'No bottles left.' : 'No cameras left.'); return; } S[key]--;
    const g = itemMesh(kind), c = Math.cos(p.pitch + 0.16), v = 8.6; g.position.set(p.x + Math.sin(p.yaw) * 0.3, p.y + p.eye - 0.1, p.z + Math.cos(p.yaw) * 0.3); this.W.scene.add(g); if (kind === 'flare') { Snd.flare(); const s = glowSprite(2.2, 0xffffff, 0); s.position.y = 0.2; g.add(s); g.userData.halo = s; }
    this.W.fx.push({ g, fly: true, kind, vx: Math.sin(p.yaw) * c * v, vy: Math.sin(p.pitch + 0.16) * v, vz: Math.cos(p.yaw) * c * v, light: 0, col: 0xf4f0ff, x: g.position.x, z: g.position.z }); UI.sync(this);
  },
  updateFx(dt) {
    const W = this.W; for (const f of W.fx.slice()) {
      const q = f.g.position; if (f.fly) {
        f.vy -= 12 * dt; const nx = q.x + f.vx * dt, nz = q.z + f.vz * dt, L = Math.hypot(nx - q.x, nz - q.z), hit = castGrid(q.x, q.z, nx, nz, W.doors) < L - 1e-3 || PROPS.some(p => p.solid && q.y < p.y + p.h && Math.abs(nx - p.x) < p.hx && Math.abs(nz - p.z) < p.hz); if (hit) { f.vx *= -0.25; f.vz *= -0.25; } else { q.x = nx; q.z = nz; } q.y += f.vy * dt; f.g.rotation.x += dt * 9; const fy = floorAt(q.x, q.z);
        if (hit && f.kind === 'bottle') this.smash(f); else if (q.y <= fy + 0.03) { q.y = fy + 0.03; if (f.kind === 'bottle') this.smash(f); else { f.fly = false; f.flare = true; f.live = true; f.life = 15; f.g.rotation.set(0, Math.random() * TAU, 0); this.noise(q.x, q.z, 5); } } f.x = q.x; f.z = q.z;
      } else if (f.flare) { f.life -= dt; if (f.life <= 0) f.live = false; const ph = f.life * 1.6 % 1, fl = f.live && ph > 0.86 ? 1 : 0; if (fl && !f.was && Math.hypot(q.x - this.pl.x, q.z - this.pl.z) < 15) Snd.shutter(); f.was = fl; f.light = f.live ? (UI.calm ? 1.2 : fl * 4.5) : 0; if (f.g.userData.halo) f.g.userData.halo.material.opacity = UI.calm ? 0.4 : fl * 0.95; if (!f.live) { W.scene.remove(f.g); W.fx.splice(W.fx.indexOf(f), 1); } }
    }
  },
  smash(f) { const q = f.g.position, W = this.W; W.scene.remove(f.g); W.fx.splice(W.fx.indexOf(f), 1); Snd.smash(); this.S.shards.push([q.x, q.z]); W.addShard(q.x, q.z); this.noise(q.x, q.z, 15); },

  /* ---- the player ---- */
  updatePlayer(dt, inp) {
    const p = this.pl, W = this.W, R = regionAt(p.x, p.z), h = p.hide;
    if (h) { p.yaw = p.hyaw + clamp(wrapAngle(p.yaw - p.hyaw), -0.75, 0.75); p.pitch = clamp(p.pitch, -0.35, 0.35); p.speed = 0; p.eye = damp(p.eye, h.hide === 'bed' ? 0.2 : 1.55, 12, dt); p.stam = Math.min(1, p.stam + dt * 0.2); return; }
    const dep = W.waterY - p.y, wet = dep > 0.08; let mx = inp.mx, my = inp.my, m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; m = 1; }
    const run = inp.run && my > 0.1 && !p.crouch && !p.tired && p.stam > 0; p.running = run && m > 0.5; let sp = p.crouch ? 1.2 : p.running ? 3.95 : 2.3; if (wet) sp *= 1 - 0.42 * clamp(dep, 0, 1);
    p.stam = clamp(p.stam + (p.running ? -dt / 5.5 : dt / (m > 0.1 ? 9 : 6)), 0, 1); if (p.stam <= 0) { p.tired = true; } if (p.stam > 0.35) p.tired = false;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), tx = (s * my - c * mx) * sp, tz = (c * my + s * mx) * sp; p.vx = damp(p.vx, tx, 12, dt); p.vz = damp(p.vz, tz, 12, dt); const ox = p.x, oz = p.z; p.x += p.vx * dt; p.z += p.vz * dt; collide(p, 0.27, W.doors);
    if (this.H.transit <= 0 && this.H.state !== 'chase') { const dx = p.x - this.H.x, dz = p.z - this.H.z, d = Math.hypot(dx, dz); if (d < 0.5 && d > 0.01 && this.H.dist < 5) { p.x += dx / d * (0.5 - d); p.z += dz / d * (0.5 - d); } }
    const mv = Math.hypot(p.x - ox, p.z - oz); p.speed = mv / dt; p.y = damp(p.y, floorAt(p.x, p.z), 16, dt);
    p.under = p.crouch && dep > 0.98; if (p.under) { p.breath -= dt / 10; if (p.breath <= 0) { p.crouch = false; p.breath = 0.2; Snd.splash(1); this.noise(p.x, p.z, 8); UI.sync(this); } } else p.breath = Math.min(1, p.breath + dt * 0.4);
    p.eye = damp(p.eye, p.crouch ? (dep > 0.98 ? 0.8 : 0.95) : 1.62, 10, dt); p.stride += mv; p.bob += mv; const len = p.crouch ? 1.0 : p.running ? 1.75 : 1.35;
    if (p.stride > len) {
      p.stride = 0; p.foot ^= 1; const fl = R ? R.floor : 'marble', k = { carpet: 0.7, rubber: 0.8, parquet: 1.1, concrete: 1, checker: 1.1, marble: 1.1, mosaic: 1.05 }[fl] || 1; let r = (p.crouch ? 0.9 : p.running ? 9.5 : 4.2) * k; if (wet) r += p.under ? 0 : p.crouch ? 1.5 : 3;
      Snd.step(wet ? 'water' : fl, p.crouch ? 0.25 : p.running ? 1 : 0.6); const g = !wet && W.shards.find(q => Math.hypot(q.x - p.x, q.z - p.z) < 0.62); if (g) { r = Math.max(r, p.crouch ? 3 : 9.5); Snd.tone({ noise: 1, d: 0.12, g: p.crouch ? 0.15 : 0.4, filter: 'highpass', ff: 3000 }); } this.noise(p.x, p.z, r);
    }
  },
  crouch() { const p = this.pl; if (p.hide || this.cut) return; p.crouch = !p.crouch; UI.sync(this); },
  torch() { const p = this.pl; if (p.hide || this.cut) return; p.torch = !p.torch; Snd.click(); UI.sync(this); },
  press() { const u = this.target; if (this.cut || this.mode !== 'play' || !u) return; if (u.no) { Snd.locked(); return; } if (!u.hold) { u.act(); this.target = null; } else this.using = true; },
  release() { this.using = false; },

  /* ---- being caught, and getting away ---- */
  caught(pulled) {
    if (this.cut) return; const p = this.pl, H = this.H; if (p.hide) this.unhide(); p.crouch = false; H.state = 'caught'; H.aw = 1; UI.closeAll(); let dx = H.x - p.x, dz = H.z - p.z, d = Math.hypot(dx, dz) || 1; const r = Math.min(0.95, d); H.x = p.x + dx / d * r; H.z = p.z + dz / d * r; H.yaw = Math.atan2(-dx, -dz); H.head = 0;
    Snd.caught(); Snd.stopHorn(); this.shake(0.7); this.cut = { t: 0, yaw: Math.atan2(dx, dz), stage: 0 }; this.using = false; if (navigator.vibrate) try { navigator.vibrate([60, 40, 200]); } catch (e) { /* unsupported */ }
  },
  updateCut(dt) {
    const c = this.cut, p = this.pl; c.t += dt; p.yaw = wrapAngle(p.yaw + wrapAngle(c.yaw - p.yaw) * (1 - Math.exp(-11 * dt))); p.pitch = damp(p.pitch, 0.18, 9, dt); p.eye = damp(p.eye, 1.62, 8, dt); this.H.update(dt); UI.flash(clamp((c.t - 0.75) * 2.4, 0, 1));
    if (c.t > 1.5 && c.stage === 0) { c.stage = 1; const S = this.S; S.tide++; if (S.tide >= TIDES) { this.finish('over'); return; } this.tidy(); UI.veil('Side ' + ['', 'one', 'two', 'three'][S.tide], TIDE_TEXT[S.tide], S.tide, () => { this.cut = null; UI.flash(0); this.save(); }); this.respawn(); }
  },
  /* he donates whatever you were carrying to the shoe closet */
  tidy() { const S = this.S; let n = 0; S.tidied = false; for (const k in S.items) if (S.items[k].at === 'held') { const q = ['closetIsland', -0.75 + (n % 4) * 0.5, 0.94, n < 4 ? 0.3 : -0.3]; n++; S.items[k] = { at: 'spot', s: q }; this.place(k); S.tidied = true; } if (S.tidied) TIDIED.v = true; },
  respawn() { const p = this.pl; Object.assign(p, { x: START[0] * C, z: START[1] * C, y: 0, yaw: START[2], pitch: 0, crouch: false, torch: false, hide: null, under: false, stam: 1, breath: 1, vx: 0, vz: 0 }); for (const k in this.W.doors) { const o = this.W.doors[k]; if (o.by) { o.open = false; o.by = 0; } } this.H.reset(LAIR[0] * C, LAIR[1] * C, 22); this.W.lamps.forEach((l, i) => { l.on = false; this.S.lamps[i] = 0; }); UI.sync(this); },
  win(how) { this.S.won = how; this.finish(how); },
  finish(how) { this.mode = 'end'; this.cut = null; UI.flash(0); Snd.stopHorn(); store.del('run'); const S = this.S; let best = store.get('best', {}); if (how !== 'over') { Snd.win(); const k = S.diff + '.' + how; if (!best[k] || S.time < best[k]) { best[k] = Math.round(S.time); store.set('best', best); } } else Snd.lose(); UI.end(this, how); },

  step(dt, inp) {
    if (this.mode !== 'play') return; const S = this.S, p = this.pl; this.time += dt;
    if (this.cut) { this.updateCut(dt); this.W.update(dt, this.eye(), p, this.H, S); return; }
    S.time += dt; const was = S.horn; S.horn += dt; const on = HORN.every - HORN.len; if (was < on - 3 && S.horn >= on - 3) { Snd.hiss(); UI.caption('Rising synth. The drop is coming'); } if (was < on && S.horn >= on) { Snd.horn(HORN.len, regionAt(p.x, p.z) && ['studio', 'roof', 'atrium'].includes(regionAt(p.x, p.z).id)); UI.caption('The drop'); } if (S.horn >= HORN.every) S.horn -= HORN.every;
    p.yaw = wrapAngle(p.yaw - inp.lx); p.pitch = clamp(p.pitch - inp.ly, -1.35, 1.35); this.updatePlayer(dt, inp);
    this.updateFx(dt); this.H.update(dt); if (this.cut) return;
    /* using */
    const u = this.findTarget(), same = this.target && u && this.target.label === u.label; this.target = u; if (!same && !(u && u.keep)) this.prog = 0;
    if (u && u.keep) this.prog = u.keep === 'hoist' ? S.hoist : (S.crank || 0);
    if (this.using && u && u.hold && !u.no) { this.prog += dt / u.hold; this.tickT = (this.tickT || 0) - dt; if (this.tickT <= 0) { this.tickT = u.tick; u.snd(); this.noise(u.x, u.z, u.loud); } if (u.keep === 'hoist') S.hoist = Math.min(1, this.prog); if (u.keep === 'crank') S.crank = this.prog; if (this.prog >= 1) { this.prog = 0; this.using = false; u.act(); this.target = null; if (this.mode !== 'play') return; } } else if (!(u && u.keep)) this.prog = Math.max(0, this.prog - dt * 1.5);
    /* heartbeat rises as it nears */
    const H = this.H, near = H.state === 'chase' ? 1 : clamp(1 - H.dist / 11, 0, 1) * (H.mood === 'amber' ? 0.8 : 0.55); this.fear = damp(this.fear || 0, near, 1.6, dt); this.heartT = (this.heartT || 0) - dt; if (this.fear > 0.18 && this.heartT <= 0) { Snd.heart(this.fear); this.heartT = lerp(1.25, 0.46, this.fear); }
    this.songT = (this.songT || 0) - dt; if (this.songT <= 0) { this.songT = 0.22; this.songN = (this.songN || 0) + 1; let v = 0; for (const l of this.W.lamps) if (l.on) v = Math.max(v, 1 - Math.hypot(l.L.x - p.x, l.L.z - p.z) / 24); if (v > 0.03) Snd.tune(this.songN, v); }
    this.saveT = (this.saveT || 0) + dt; if (this.saveT > 8 && H.state !== 'chase') { this.saveT = 0; this.save(); }
    this.W.update(dt, this.eye(), p, H, S);
  },
  eye() { const p = this.pl; let x = p.x, z = p.z; if (p.hide) { const h = p.hide, o = h.d / 2 + (h.hide === 'bed' ? 0.03 : 0.06); x = h.x + Math.sin(p.hyaw) * o; z = h.z + Math.cos(p.hyaw) * o; } return { x, y: p.y + p.eye, z }; }
};
const TIDIED = { v: false };
