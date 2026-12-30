'use strict';
/* Rules: the player, what can be used, the tide, the fog horn, and the two ways off the rock. */
const DIFFS = {
  slack:  { name: 'Slack water',  chase: 2.85, patrol: 1.15, lure: 1.75, sight: 0.6, hear: 0.78, check: 0,    search: 7,  near: 0.4 },
  spring: { name: 'Spring tide',  chase: 3.3,  patrol: 1.4,  lure: 2.1,  sight: 1.0, hear: 1.0,  check: 0.2,  search: 11, near: 0.8 },
  storm:  { name: 'Storm surge',  chase: 3.68, patrol: 1.65, lure: 2.5,  sight: 1.4, hear: 1.2,  check: 0.42, search: 15, near: 1.15 }
};
const HORN = { every: 48, len: 8 }, TIDES = 4;
const SPOTS = {
  key: [['dresser', 0, 0.94, 0.1], ['pumpTrunk', 0, 0.5, 0], ['washCabinet', -0.1, 1.355, 0.05], ['radioCabinet', 0, 1.355, 0.05]],
  pry: [['boatBench', -0.05, 0.86, -0.08], ['engineBench', 0.1, 0.86, 0.05], ['counter', 0.05, 0.925, 0.12]],
  fuse: [['chart', 0.42, 0.91, 0.12], ['longtable', -0.36, 0.785, 0.24], ['basins', 0, 0.875, 0.08], ['bunkTable', -0.05, 0.77, 0.2]],
  prism: [['lenscase', 0, 0.84, 0]],
  oars: [['rackA', 0, 0, 0.12], ['rackB', 0, 0, 0.12], ['rackC', 0, 0, 0.12]]
};
const BOTTLES = [['longtable', 0.5, 0.785, 0.1], ['counter', 0.28, 0.925, -0.1], ['boatBench', -0.32, 0.86, 0.1], ['engineBench', -0.3, 0.86, 0.1], ['desk', 0.32, 0.81, 0.2], ['washCabinet', 0.26, 1.355, 0.05], ['dresser', 0.42, 0.94, 0.1], ['rackC', 0.45, 0, 0.2], ['bunkTable', 0.42, 0.765, -0.2]];
const FLARES = [['boatBench', 0.72, 0.86, 0.16], ['radiodesk', 0.35, 0.785, 0.24], ['cistern', 0.4, 1.05, -0.3]];
const NOTES = [
  { at: ['boatBench', 0.32, 0.862, 0.12], title: 'Relief crew card', body: ['Skerrow has had no keeper for eleven years. The lamp is still being trimmed.', 'It has a lantern where its head should be, and it sees only what that lantern falls on. White means it is wandering. Green means it is curious. Red means it is coming for you.', 'It hears far better than it sees. Go on your toes.'] },
  { at: ['longtable', 0.95, 0.785, 0.12], title: 'Galley slate', body: ['The boat is sound. The bung is out of her and the oars have walked off, as oars do.', 'Haul the sea door up before you push her out. The chain hoist screams the whole way, so wait for the fog horn and haul then.'] },
  { at: ['radiodesk', 0.05, 0.785, 0.2], title: 'Signal log', body: ['Fog signal: eight seconds in every forty-eight.', 'Nothing on this rock can hear a thing while it sounds. Any job that makes a noise, do it under the horn.'] },
  { at: ['bunkTable', 0.2, 0.772, 0.05], title: 'Folded letter', body: ['It cannot bear a light that is not its own. Leave a lamp burning and it will walk the length of the station to snip the wick.', 'We used to light the one in the wash house and then go round by the yard. The blue lights work faster, but there are only a few left.'] },
  { at: ['desk', -0.15, 0.822, 0.1], title: "Keeper's logbook", body: ['To raise the great lamp: current from the generator, a carbon in the holder, and the spare prism from my case.', 'The tower latch is set to whatever flags hang on the yard mast. Read them from the top down.', 'If the lamp burns at full strength, I do not believe it could stand in the same room.'] }
];
const GOALS = {
  lamp: { title: 'Light the great lamp', rows: [
    ['Fit a fuse and crank the generator', S => S.power], ['Set the tower latch to the mast flags', S => S.tower], ['Fit the lens prism', S => S.items.prism.at === 'used'], ['Fit a carbon rod', S => S.items.carbon.at === 'used'], ['Strike the arc', S => S.won === 'lit']] },
  boat: { title: 'Take the boat', rows: [
    ['Haul up the sea door', S => S.hoist >= 1], ['Plug the hull with the bung', S => S.items.bung.at === 'used'], ['Put the oars aboard', S => S.items.oars.at === 'used'], ['Push off', S => S.won === 'away']] }
};
const TIDE_TEXT = ['', 'The tide is over the slipway. The boathouse floor is wet, and wading is loud.', 'Knee deep in the boathouse now. Next tide it will be at your chest.', 'Chest deep below. Crouch and you go under, where it cannot see you.'];

function spotPos(s) { const p = propById[s[0]], a = p.rot * Math.PI / 2, c = Math.cos(a), n = Math.sin(a); return { x: p.x + s[1] * c + s[3] * n, y: p.y + s[2], z: p.z - s[1] * n + s[3] * c, ry: a }; }

const G = {
  S: null, W: null, pl: null, H: null, mode: 'load', cut: null, time: 0, shakeV: 0, using: false, prog: 0, target: null,

  newState(diff, seed) {
    const r = makeRng(seed), items = {}; for (const k of Object.keys(SPOTS)) items[k] = { at: 'spot', s: r.pick(SPOTS[k]) };
    const cr = r.shuffle(['carbon', 'bung', 'flares']); items.carbon = { at: 'crate' }; items.bung = { at: 'crate' };
    return { v: 1, seed, diff, tide: 0, time: 0, items, crates: cr.map(k => ({ has: k, open: 0 })), code: r.shuffle([0, 1, 2, 3, 4, 5]).slice(0, 3), dial: [0, 0, 0], doors: {}, lamps: LAMPS.map(() => 0), power: 0, fuse: 0, tower: 0, hoist: 0, bottles: 1, flares: 0, taken: {}, read: {}, horn: 14, shards: [[8.6, 8.8], [22.2, 7.9]].map(c => [c[0] * C, (c[1]) * C]), won: null };
  },
  /* puts world objects in step with a state, whether new or loaded */
  apply(S, at) {
    const W = this.W; this.S = S; W.clearDynamic(); W.setFlags(S.code);
    for (const [k, i] of Object.entries(S.items)) if (i.at === 'spot') this.place(k);
    for (const k in W.parts) W.parts[k].visible = !!S.items[k] && S.items[k].at === 'used';
    for (const d of DOORS) { const o = W.doors[d.id], s = S.doors[d.id]; o.locked = s ? !!s[1] : !!d.lock; o.open = s ? !!s[0] : false; o.a = o.open ? 1 : 0; o.dir = s ? s[2] : 1; o.by = 0; }
    W.lamps.forEach((l, i) => { l.on = !!S.lamps[i]; l.seen = 0; });
    BOTTLES.forEach((s, i) => { if (!S.taken['b' + i]) this.pickup('b' + i, 'bottle', s); }); FLARES.forEach((s, i) => { if (!S.taken['f' + i]) this.pickup('f' + i, 'flare', s); });
    NOTES.forEach((n, i) => { const p = spotPos(n.at), g = W.addItem('note', p.x, p.y, p.z, p.ry + 0.3); W.pickups.push({ id: 'n' + i, kind: 'note', n: i, g, x: p.x, y: p.y, z: p.z }); });
    S.crates.forEach((c, i) => { if (c.open) this.lid(i); }); S.shards.forEach(s => W.addShard(s[0], s[1])); W.waterY = TIDE_Y[S.tide];
    this.pl = { x: 9.6 * C, z: 25.0 * C, y: -2.8, yaw: Math.PI, pitch: 0, eye: 1.62, crouch: false, torch: false, hide: null, under: false, speed: 0, vx: 0, vz: 0, stam: 1, tired: false, breath: 1, stride: 0, bob: 0, foot: 0 }; if (at) Object.assign(this.pl, at); this.pl.y = floorAt(this.pl.x, this.pl.z);
    this.H = new Trimmer(this); if (at && at.h) this.H.reset(at.h[0], at.h[1], 8); this.cut = null; this.prog = 0; this.target = null; this.using = false; UI.sync(this);
  },
  place(k) { const i = this.S.items[k], p = i.p || spotPos(i.s); i.x = p.x; i.y = p.y; i.z = p.z; if (this.W.items[k]) this.W.scene.remove(this.W.items[k]); const lift = k === 'prism' ? 0.1 : 0, g = this.W.addItem(k, p.x, p.y + lift, p.z, p.ry || 0); if (k === 'oars') { g.rotation.set(-0.12, p.ry || 0, 0, 'YXZ'); } this.W.items[k] = g; },
  pickup(id, kind, s) { const p = spotPos(s), g = this.W.addItem(kind, p.x, p.y, p.z, p.ry); if (kind === 'flare') { g.rotation.z = Math.PI / 2; g.position.y += 0.026; } this.W.pickups.push({ id, kind, g, x: p.x, y: p.y, z: p.z }); },
  lid(i) { const p = propById['crate' + i], b = new Geo(); for (let k = 0; k < 3; k++) b.at((k - 1) * 0.12, 0.02 + k * 0.03, 0, k * 0.5 - 0.3).box('wood', 0.85, 0.025, 0.15, 0, 0, 0, PALE).pop(); const g = b.group(null, false), a = p.rot * Math.PI / 2; g.position.set(p.x + Math.cos(a) * 0.1 + Math.sin(a) * 0.62, p.y, p.z - Math.sin(a) * 0.1 + Math.cos(a) * 0.62); this.W.scene.add(g); this.W.fx.push({ g }); },
  start(diff) { this.apply(this.newState(diff, (Math.random() * 2 ** 31) | 0)); this.mode = 'play'; this.save(); },
  save() {
    const S = this.S, p = this.pl; if (!S || S.won || this.cut || this.mode === 'end') return; S.doors = {}; for (const k in this.W.doors) { const o = this.W.doors[k]; S.doors[k] = [o.open ? 1 : 0, o.locked ? 1 : 0, o.dir]; }
    const snap = { S, at: { x: p.hide ? p.ox : p.x, z: p.hide ? p.oz : p.z, yaw: p.yaw, pitch: p.pitch, torch: p.torch, h: [this.H.x, this.H.z] } }; store.set('run', snap); return snap;
  },
  load(d) { if (!d || !d.S || d.S.v !== 1) return false; this.apply(d.S, d.at); this.mode = 'play'; return true; },

  /* ---- sound that carries ---- */
  get horn() { return this.S.horn > HORN.every - HORN.len; },
  noise(x, z, r) { const loud = r; if (this.horn) { UI.noise(loud, true); return; } if (this.S.power) { const g = propById.generator; if (Math.hypot(x - g.x, z - g.z) < 7) r *= 0.55; } UI.noise(loud, false); this.H.hear(x, z, r); },
  cue(k) { const T = { notice: 'It heard something', chase: 'Run', lost: 'It has lost you', flare: 'It has gone for the blue light' }; UI.cue(k, T[k]); if (navigator.vibrate && k === 'chase') try { navigator.vibrate(120); } catch (e) { /* unsupported */ } },
  shake(k) { if (!UI.calm) this.shakeV = Math.max(this.shakeV, k); },
  snipCaption(h) { const p = this.pl, a = wrapAngle(Math.atan2(h.x - p.x, h.z - p.z) - p.yaw), side = Math.abs(a) < 0.7 ? 'ahead' : Math.abs(a) > 2.4 ? 'behind you' : a > 0 ? 'to your left' : 'to your right'; UI.caption('Shears, ' + (h.dist < 5 ? 'close, ' : '') + side); },
  swing(o, x, z, loud) { if (o.open) return; const d = o.d; o.dir = d.ax === 'z' ? (z < d.z ? -1 : 1) : (x < d.x ? -1 : 1); o.open = true; if (Math.hypot(d.x - this.pl.x, d.z - this.pl.z) < 14) Snd.door(loud ? 1 : 0.6); },

  /* ---- everything you can use, nearest to the middle of the view wins ---- */
  *usables() {
    const S = this.S, W = this.W, p = this.pl, I = S.items, held = k => I[k].at === 'held';
    if (p.hide) { yield { x: 0, y: 0, z: 0, force: 1, label: p.hide.hide === 'bunk' ? 'Crawl out' : 'Step out', act: () => this.unhide() }; return; }
    for (const k in W.items) { const i = I[k]; if (i.at !== 'spot') continue; yield { x: i.x, y: i.y + (k === 'oars' ? 1 : 0.05), z: i.z, label: 'Take the ' + ITEM_INFO[k].name.toLowerCase(), act: () => this.take(k) }; }
    for (const q of W.pickups) { const n = q.kind === 'note'; yield { x: q.x, y: q.y + 0.05, z: q.z, w: n ? 0.1 : 0, label: n ? 'Read: ' + NOTES[q.n].title : q.kind === 'bottle' ? 'Take the bottle' : 'Take the blue light', act: () => n ? this.read(q.n) : this.grab(q) }; }
    for (const k in W.doors) {
      const o = W.doors[k], d = o.d, z = d.ax === 'z', a = o.a > 0.5, side = z ? (p.z < d.z ? -1 : 1) : (p.x < d.x ? -1 : 1), hx = z ? d.x - 0.5 : d.x, hz = z ? d.z : d.z + 0.5, ang = o.g.rotation.y, u = { x: a ? hx + Math.cos(ang) * 0.7 : d.x, y: d.y + 1.1, z: a ? hz - Math.sin(ang) * 0.7 : d.z, w: a ? 0.35 : 0 };
      if (!o.locked) { u.label = o.open ? 'Close the door' : 'Open the door'; u.act = () => { if (o.open) { if (Math.hypot(d.x - this.H.x, d.z - this.H.z) < 0.9) return; o.open = false; Snd.door(p.crouch ? 0.4 : 0.8, p.crouch); } else this.swing(o, p.x, p.z); o.by = 0; this.noise(d.x, d.z, p.crouch ? 2 : 5); }; }
      else if (d.lock === 'key') held('key') ? (u.label = 'Unlock with the brass key', u.act = () => { o.locked = false; I.key.at = 'used'; Snd.unlock(); this.noise(d.x, d.z, 3); UI.sync(this); }) : (u.label = 'Locked. Needs a brass key', u.no = 1);
      else if (d.lock === 'bolt') side < 0 ? (u.label = 'Draw the bolt', u.act = () => { o.locked = false; Snd.unlock(); this.noise(d.x, d.z, 4); }) : (u.label = 'Bolted from the other side', u.no = 1);
      else { u.label = 'Set the flag latch'; u.act = () => UI.latch(this, o); }
      yield u;
    }
    for (const h of PROPS) if (h.hide) { const a = h.rot * Math.PI / 2; yield { x: h.x + Math.sin(a) * h.d * 0.5, y: h.y + (h.hide === 'bunk' ? 0.35 : 1.2), z: h.z + Math.cos(a) * h.d * 0.5, label: h.hide === 'bunk' ? 'Hide under the bunk' : 'Hide in the ' + (h.label || 'locker'), act: () => this.hideIn(h) }; }
    for (const l of W.lamps) yield { x: l.L.x, y: l.L.y, z: l.L.z, w: 0.1, label: l.on ? 'Put out the lamp' : 'Light the lamp to lure it', act: () => { l.on = !l.on; l.seen = 0; S.lamps[l.L.i] = l.on ? 1 : 0; Snd.light(); } };
    for (let i = 0; i < 3; i++) if (!S.crates[i].open) { const c = propById['crate' + i]; yield held('pry') ? { x: c.x, y: c.y + 0.6, z: c.z, label: 'Pry the crate open', hold: 2.4, loud: 12, tick: 0.75, snd: () => Snd.crate(), act: () => this.openCrate(i) } : { x: c.x, y: c.y + 0.6, z: c.z, label: 'Sealed crate. Needs a pry bar', no: 1 }; }
    const g = propById.generator, gp = { x: g.x + 0.65, y: 0.8, z: g.z + 0.5 };
    if (!S.power) yield S.fuse ? { ...gp, label: 'Crank the generator', hold: 4, loud: 13, tick: 0.5, keep: 'crank', snd: () => Snd.crank(), act: () => { S.power = 1; Snd.fit(); UI.toast('The generator is running. The tower has current.'); this.save(); } } : held('fuse') ? { ...gp, label: 'Fit the ceramic fuse', act: () => { S.fuse = 1; I.fuse.at = 'used'; Snd.fit(); UI.sync(this); } } : { ...gp, label: 'Generator. Needs a ceramic fuse', no: 1 };
    const la = cellCentre(...LINK.a), lb = cellCentre(...LINK.b), ly = roomById.lamp.y;
    yield { x: 41.5 * C, y: 1.3, z: 6.0 * C, label: 'Climb to the lamp room', act: () => this.climb(lb.x - 0.6, lb.z - 1.2, -2.3) }; yield { x: lb.x, y: ly + 0.4, z: lb.z + 0.6, label: 'Climb down', act: () => this.climb(la.x, la.z + 0.4, 0) };
    const L = propById.lens, lp = { x: L.x, y: ly + 1.3, z: L.z, big: 1 };
    if (I.prism.at !== 'used' && held('prism')) yield { ...lp, label: 'Fit the lens prism', act: () => this.fit('prism') }; else if (I.carbon.at !== 'used' && held('carbon')) yield { ...lp, label: 'Fit the carbon rod', act: () => this.fit('carbon') };
    else { const need = [I.prism.at !== 'used' && 'a lens prism', I.carbon.at !== 'used' && 'a carbon rod', !S.power && 'current'].filter(Boolean); yield need.length ? { ...lp, label: 'Great lamp. Needs ' + need.join(' and ').replace(/ and (?=.* and )/, ', '), no: 1 } : { ...lp, label: 'Strike the arc', hold: 3, loud: 14, tick: 0.6, snd: () => Snd.crank(), act: () => this.win('lit') }; }
    const B = propById.boat, bp = { x: B.x, y: B.y + 0.8 + W.afloat, z: B.z, big: 1.4 };
    if (I.bung.at !== 'used' && held('bung')) yield { ...bp, label: 'Plug the hull', act: () => this.fit('bung') }; else if (I.oars.at !== 'used' && held('oars')) yield { ...bp, label: 'Put the oars aboard', act: () => this.fit('oars') };
    else { const need = [I.bung.at !== 'used' && 'a bung', I.oars.at !== 'used' && 'oars', S.hoist < 1 && 'the sea door raised'].filter(Boolean); yield need.length ? { ...bp, label: 'Boat. Needs ' + (need.length > 2 ? need.slice(0, 2).join(', ') + ' and ' + need[2] : need.join(' and ')), no: 1 } : { ...bp, label: 'Push off', hold: 2.5, loud: 10, tick: 0.7, snd: () => Snd.splash(), act: () => this.win('away') }; }
    const h = propById.hoist; if (S.hoist < 1) yield { x: h.x + 0.1, y: h.y + 0.9, z: h.z, label: 'Haul up the sea door', hold: 8, keep: 'hoist', loud: 12, tick: 0.45, snd: () => Snd.chain(), act: () => { S.hoist = 1; Snd.fit(); UI.toast('The sea door is up.'); UI.sync(this); this.save(); } };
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
  grab(q) { const S = this.S; S.taken[q.id] = 1; this.W.scene.remove(q.g); this.W.pickups.splice(this.W.pickups.indexOf(q), 1); q.kind === 'bottle' ? S.bottles++ : S.flares++; Snd.take(); UI.toast(q.kind === 'bottle' ? 'Bottle. Throw it to make a noise somewhere else.' : 'Blue light. Throw it and the Trimmer has to go and put it out.'); UI.sync(this); },
  read(n) { this.S.read[n] = 1; Snd.paper(); UI.note(NOTES[n]); },
  fit(k) { this.S.items[k].at = 'used'; this.W.parts[k].visible = true; Snd.fit(); UI.toast({ prism: 'The lens is whole.', carbon: 'The carbon is in the holder.', bung: 'She will float now.', oars: 'Oars aboard.' }[k]); UI.sync(this); this.save(); },
  openCrate(i) { const c = this.S.crates[i], p = propById['crate' + i]; c.open = 1; this.lid(i); Snd.crate(); if (c.has === 'flares') { this.S.flares += 2; UI.toast('Two blue lights. Throw one and the Trimmer has to put it out.'); } else { this.S.items[c.has] = { at: 'spot', p: { x: p.x, y: p.y + 0.72, z: p.z, ry: 0.5 } }; this.place(c.has); } UI.sync(this); this.save(); },
  hideIn(h) { const p = this.pl, a = h.rot * Math.PI / 2; if (this.H.state === 'chase' && this.H.los) this.H.sawHide = h; p.ox = p.x; p.oz = p.z; p.hide = h; p.torch = false; p.crouch = false; p.vx = p.vz = 0; p.hyaw = a; p.yaw = a; p.pitch = 0; p.x = h.x; p.z = h.z; Snd.door(0.35, true); this.noise(h.x, h.z, 2); UI.sync(this); },
  unhide() { const p = this.pl, h = p.hide, a = h.rot * Math.PI / 2; p.hide = null; p.x = h.x + Math.sin(a) * (h.d / 2 + 0.42); p.z = h.z + Math.cos(a) * (h.d / 2 + 0.42); collide(p, 0.27, this.W.doors); Snd.door(0.3, true); this.noise(p.x, p.z, 2); UI.sync(this); },
  climb(x, z, yaw) { const p = this.pl; UI.fade(() => { p.x = x; p.z = z; p.y = floorAt(x, z); p.yaw = yaw; p.pitch = 0; }); for (let i = 0; i < 4; i++) setTimeout(() => Snd.step('plate', 0.5), i * 130); this.noise(p.x, p.z, 4); },
  throwIt(kind) {
    const S = this.S, p = this.pl, key = kind === 'bottle' ? 'bottles' : 'flares'; if (p.hide || this.cut || this.mode !== 'play') return; if (!S[key]) { UI.toast(kind === 'bottle' ? 'No bottles left.' : 'No blue lights left.'); return; } S[key]--;
    const g = itemMesh(kind), c = Math.cos(p.pitch + 0.16), v = 8.6; g.position.set(p.x + Math.sin(p.yaw) * 0.3, p.y + p.eye - 0.1, p.z + Math.cos(p.yaw) * 0.3); this.W.scene.add(g); if (kind === 'flare') { Snd.flare(); const s = glowSprite(1.8, 0x7fb4ff, 0.9); s.position.y = 0.2; g.add(s); g.userData.halo = s; }
    this.W.fx.push({ g, fly: true, kind, vx: Math.sin(p.yaw) * c * v, vy: Math.sin(p.pitch + 0.16) * v, vz: Math.cos(p.yaw) * c * v, light: kind === 'flare' ? 2.4 : 0, col: 0x5f9dff, x: g.position.x, z: g.position.z }); UI.sync(this);
  },
  updateFx(dt) {
    const W = this.W; for (const f of W.fx.slice()) {
      const q = f.g.position; if (f.fly) {
        f.vy -= 12 * dt; const nx = q.x + f.vx * dt, nz = q.z + f.vz * dt, L = Math.hypot(nx - q.x, nz - q.z), hit = castGrid(q.x, q.z, nx, nz, W.doors) < L - 1e-3 || PROPS.some(p => p.solid && q.y < p.y + p.h && Math.abs(nx - p.x) < p.hx && Math.abs(nz - p.z) < p.hz); if (hit) { f.vx *= -0.25; f.vz *= -0.25; } else { q.x = nx; q.z = nz; } q.y += f.vy * dt; f.g.rotation.x += dt * 9; const fy = floorAt(q.x, q.z);
        if (hit && f.kind === 'bottle') this.smash(f); else if (q.y <= fy + 0.03) { q.y = fy + 0.03; if (f.kind === 'bottle') this.smash(f); else { f.fly = false; f.flare = true; f.live = true; f.life = 15; f.g.rotation.set(0, 0, Math.PI / 2); this.noise(q.x, q.z, 5); } } f.x = q.x; f.z = q.z;
      } else if (f.flare) { f.life -= dt; if (f.life <= 0) f.live = false; f.light = f.live ? 2.4 * clamp(f.life, 0, 1) : 0; if (f.g.userData.halo) f.g.userData.halo.material.opacity = f.live ? 0.7 + Math.random() * 0.3 : 0; if (!f.live) { W.scene.remove(f.g); W.fx.splice(W.fx.indexOf(f), 1); } }
    }
  },
  smash(f) { const q = f.g.position, W = this.W; W.scene.remove(f.g); W.fx.splice(W.fx.indexOf(f), 1); Snd.smash(); this.S.shards.push([q.x, q.z]); W.addShard(q.x, q.z); this.noise(q.x, q.z, 15); },

  /* ---- the player ---- */
  updatePlayer(dt, inp) {
    const p = this.pl, W = this.W, R = regionAt(p.x, p.z), h = p.hide;
    if (h) { p.yaw = p.hyaw + clamp(wrapAngle(p.yaw - p.hyaw), -0.75, 0.75); p.pitch = clamp(p.pitch, -0.35, 0.35); p.speed = 0; p.eye = damp(p.eye, h.hide === 'bunk' ? 0.27 : 1.52, 12, dt); p.stam = Math.min(1, p.stam + dt * 0.2); return; }
    const dep = W.waterY - p.y, wet = dep > 0.08; let mx = inp.mx, my = inp.my, m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; m = 1; }
    const run = inp.run && my > 0.1 && !p.crouch && !p.tired && p.stam > 0; p.running = run && m > 0.5; let sp = p.crouch ? 1.2 : p.running ? 3.95 : 2.3; if (wet) sp *= 1 - 0.42 * clamp(dep, 0, 1);
    p.stam = clamp(p.stam + (p.running ? -dt / 5.5 : dt / (m > 0.1 ? 9 : 6)), 0, 1); if (p.stam <= 0) { p.tired = true; } if (p.stam > 0.35) p.tired = false;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), tx = (s * my - c * mx) * sp, tz = (c * my + s * mx) * sp; p.vx = damp(p.vx, tx, 12, dt); p.vz = damp(p.vz, tz, 12, dt); const ox = p.x, oz = p.z; p.x += p.vx * dt; p.z += p.vz * dt; collide(p, 0.27, W.doors);
    if (this.H.transit <= 0 && this.H.state !== 'chase') { const dx = p.x - this.H.x, dz = p.z - this.H.z, d = Math.hypot(dx, dz); if (d < 0.5 && d > 0.01 && this.H.dist < 5) { p.x += dx / d * (0.5 - d); p.z += dz / d * (0.5 - d); } }
    const mv = Math.hypot(p.x - ox, p.z - oz); p.speed = mv / dt; p.y = damp(p.y, floorAt(p.x, p.z), 16, dt);
    p.under = p.crouch && dep > 0.98; if (p.under) { p.breath -= dt / 10; if (p.breath <= 0) { p.crouch = false; p.breath = 0.2; Snd.splash(1); this.noise(p.x, p.z, 8); UI.sync(this); } } else p.breath = Math.min(1, p.breath + dt * 0.4);
    p.eye = damp(p.eye, p.crouch ? (dep > 0.98 ? 0.8 : 0.95) : 1.62, 10, dt); p.stride += mv; p.bob += mv; const len = p.crouch ? 1.0 : p.running ? 1.75 : 1.35;
    if (p.stride > len) {
      p.stride = 0; p.foot ^= 1; const fl = R ? R.floor : 'slate', k = { plate: 1.25, plank: 1.1, tile: 1, slate: 0.95, rock: 0.9 }[fl] || 1; let r = (p.crouch ? 0.9 : p.running ? 9.5 : 4.2) * k; if (wet) r += p.under ? 0 : p.crouch ? 1.5 : 3;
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
    Snd.caught(); Snd.stopHorn(); this.shake(1); this.cut = { t: 0, yaw: Math.atan2(dx, dz), stage: 0 }; this.using = false; if (navigator.vibrate) try { navigator.vibrate([60, 40, 200]); } catch (e) { /* unsupported */ }
  },
  updateCut(dt) {
    const c = this.cut, p = this.pl; c.t += dt; p.yaw = wrapAngle(p.yaw + wrapAngle(c.yaw - p.yaw) * (1 - Math.exp(-11 * dt))); p.pitch = damp(p.pitch, 0.18, 9, dt); p.eye = damp(p.eye, 1.62, 8, dt); this.H.update(dt); UI.flash(clamp((c.t - 0.75) * 2.4, 0, 1));
    if (c.t > 1.5 && c.stage === 0) { c.stage = 1; const S = this.S; S.tide++; if (S.tide >= TIDES) { this.finish('over'); return; } this.tidy(); UI.veil('The tide is in', TIDE_TEXT[S.tide], S.tide, () => { this.cut = null; UI.flash(0); this.save(); }); this.respawn(); }
  },
  /* it puts away whatever you were carrying */
  tidy() { const t = propById.tidy, S = this.S; let n = 0; S.tidied = false; for (const k in S.items) if (S.items[k].at === 'held') { const q = k === 'oars' ? ['tidy', -1.1, 0, 0.1] : ['tidy', -0.55 + (n % 3) * 0.55, n < 3 ? 0.9 : 0.34, 0.08]; if (k !== 'oars') n++; S.items[k] = { at: 'spot', s: q }; this.place(k); S.tidied = true; } if (S.tidied) TIDIED.v = true; },
  respawn() { const p = this.pl; Object.assign(p, { x: 9.6 * C, z: 25 * C, y: -2.8, yaw: Math.PI, pitch: 0, crouch: false, torch: false, hide: null, under: false, stam: 1, breath: 1, vx: 0, vz: 0 }); for (const k in this.W.doors) { const o = this.W.doors[k]; if (o.by) { o.open = false; o.by = 0; } } this.H.reset(33.5 * C, 5.5 * C, 22); this.W.lamps.forEach((l, i) => { l.on = false; this.S.lamps[i] = 0; }); UI.sync(this); },
  win(how) { this.S.won = how; this.finish(how); },
  finish(how) { this.mode = 'end'; this.cut = null; UI.flash(0); Snd.stopHorn(); store.del('run'); const S = this.S; let best = store.get('best', {}); if (how !== 'over') { Snd.win(); const k = S.diff + '.' + how; if (!best[k] || S.time < best[k]) { best[k] = Math.round(S.time); store.set('best', best); } } else Snd.lose(); UI.end(this, how); },

  step(dt, inp) {
    if (this.mode !== 'play') return; const S = this.S, p = this.pl; this.time += dt;
    if (this.cut) { this.updateCut(dt); this.W.update(dt, this.eye(), p, this.H, S); return; }
    S.time += dt; const was = S.horn; S.horn += dt; const on = HORN.every - HORN.len; if (was < on - 3 && S.horn >= on - 3) { Snd.hiss(); UI.caption('Air hissing. The horn is about to sound'); } if (was < on && S.horn >= on) { Snd.horn(HORN.len, regionAt(p.x, p.z) && regionAt(p.x, p.z).id === 'engine'); UI.caption('Fog horn'); } if (S.horn >= HORN.every) S.horn -= HORN.every;
    p.yaw = wrapAngle(p.yaw - inp.lx); p.pitch = clamp(p.pitch - inp.ly, -1.35, 1.35); this.updatePlayer(dt, inp);
    this.updateFx(dt); this.H.update(dt); if (this.cut) return;
    /* using */
    const u = this.findTarget(), same = this.target && u && this.target.label === u.label; this.target = u; if (!same && !(u && u.keep)) this.prog = 0;
    if (u && u.keep) this.prog = u.keep === 'hoist' ? S.hoist : (S.crank || 0);
    if (this.using && u && u.hold && !u.no) { this.prog += dt / u.hold; this.tickT = (this.tickT || 0) - dt; if (this.tickT <= 0) { this.tickT = u.tick; u.snd(); this.noise(u.x, u.z, u.loud); } if (u.keep === 'hoist') S.hoist = Math.min(1, this.prog); if (u.keep === 'crank') S.crank = this.prog; if (this.prog >= 1) { this.prog = 0; this.using = false; u.act(); this.target = null; if (this.mode !== 'play') return; } } else if (!(u && u.keep)) this.prog = Math.max(0, this.prog - dt * 1.5);
    /* heartbeat rises as it nears */
    const H = this.H, near = H.state === 'chase' ? 1 : clamp(1 - H.dist / 11, 0, 1) * (H.mood === 'green' ? 0.8 : 0.55); this.fear = damp(this.fear || 0, near, 1.6, dt); this.heartT = (this.heartT || 0) - dt; if (this.fear > 0.18 && this.heartT <= 0) { Snd.heart(this.fear); this.heartT = lerp(1.25, 0.46, this.fear); }
    this.saveT = (this.saveT || 0) + dt; if (this.saveT > 8 && H.state !== 'chase') { this.saveT = 0; this.save(); }
    this.W.update(dt, this.eye(), p, H, S);
  },
  eye() { const p = this.pl; let x = p.x, z = p.z; if (p.hide) { const h = p.hide, o = h.hide === 'bunk' ? 0.52 : h.d / 2 + 0.06; x = h.x + Math.sin(p.hyaw) * o; z = h.z + Math.cos(p.hyaw) * o; } return { x, y: p.y + p.eye, z }; }
};
const TIDIED = { v: false };
