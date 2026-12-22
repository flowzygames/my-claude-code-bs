// Talking to people in the street: a friendly word or a provoking one, to whoever you are standing in front of. What comes
// back depends on who they are (their job, their temper), what they can see (a mask, blood, a drawn gun, a wanted man) and
// what you have already said to them. Friendly talk runs from a hello to small talk to something useful, then they get
// going; provoking gets an apology, a phone in your face, fists or a phone call, and a cop gets out the cuffs.
//   talk: T, or the d-pad right · provoke: G, or the d-pad left (only while somebody is there: see input.js dpadMap)
import { G } from '../g.js';
import { rand, pick, chance } from '../util.js';
import { BARKS, TOUGH } from '../entities/peds.js';
import { POI, streetAt } from '../world/map.js';

// ---- what Vincent says
const HELLO = ['Hey. How you doing?', 'Morning.', 'Evening.', 'Hey there.', 'How\'s it going?', 'You from around here?', 'Nice day for it.'];
const MORE = ['So what\'s new around here?', 'You live nearby?', 'Busy day?', 'Hear anything interesting?', 'What do people do for fun here?'];
const SORRY = ['Hey. No offence. Bad day.', 'Forget it. My fault.', 'Look, I was out of line.'];
const PROVOKE = ['Take a picture, it lasts longer.', 'You always look like that?', 'Move. You\'re in my light.', 'What are you staring at?', 'Did your mother pick that out?', 'I\'ve met parking meters with more to say.'];
const PROVOKE2 = ['Still here?', 'You going to cry about it?', 'Do something. I\'ll wait.', 'That\'s what I thought.'];

// ---- what comes back. by: archetype groups first, then temper
const REPLY = {
  office: ['Can\'t talk. I had a meeting four minutes ago.', 'If this is about the merger, no comment.', 'I\'ve had three coffees and no lunch. Hi.'],
  exec: ['Do you have an appointment?', 'Talk to my assistant. Then don\'t.'],
  lawyer: ['Anything you say to me is billable.', 'Off the clock, I\'m a delight. I\'m not off the clock.'],
  courier: ['Can\'t stop, somebody\'s lunch is getting cold.', 'You order a parcel? No? Then I\'ve gotta run.'],
  techie: ['Hey. Is your phone listening to us? Mine is.', 'I moved here for the weather. I work indoors.'],
  security: ['Sir. Keep it moving, please.', 'Quiet shift. Let\'s keep it that way.'],
  laborer: ['Twelve hours on my feet and you want to chat. Fine. Hi.', 'They\'re tearing down my building. I\'m the one tearing it down.'],
  corner: ['You buying or you talking?', 'Depends who\'s asking.'],
  vendor: ['Hot dog, cold drink, bad advice. Two of those cost money.', 'Hungry? You look hungry.'],
  tourist: ['Oh, hello! Is it always this loud?', 'We came for the beach. We have seen two car chases.', 'Excuse me, which way is the pier?'],
  jogger: ['Can\'t stop! Heart rate!', 'Mile four! Hi! Bye!'],
  surfer: ['Water\'s warm, man. Bit of oil in it. Warm, though.', 'Flat all week. Like my bank account.'],
  gymbro: ['What do you bench?', 'You lift? You could lift.'],
  influencer: ['Are you somebody? Should I know you?', 'Say hi to eleven thousand people. Well. Nine.'],
  docker: ['Tide\'s in, ship\'s late, coffee\'s cold.', 'You\'re not from the union.'],
  sailor: ['Three days ashore and I miss the boat already.', 'Somebody told me this was a friendly port.'],
  mechanic: ['That knocking noise? Turn the radio up. No? Then bring it to a shop.', 'If it rolls, I can fix it. If it burns, I can\'t.'],
  clubber: ['You going in? I heard you need to know somebody.', 'My ears are still ringing. In a good way.'],
  bouncer: ['You\'re not on the list. What list? Exactly.', 'I\'m working. Step to the side.'],
  dogwalker: ['He\'s friendly! Mostly! Don\'t touch his ears!', 'It\'s not even my dog.'],
  retiree: ['Forty years in this city. I remember when that was a bakery.', 'You\'re very tall. My grandson is tall.', 'Speak up, dear.'],
  homeless: ['You\'re the first person to say hello today.', 'Spare a dollar? No? Then spare a minute.'],
  preacher: ['Brother, the city is on fire and nobody smells the smoke.', 'You look like a man with something to confess.'],
  chef: ['I have ninety seconds and a cigarette. Talk.', 'Never trust the soup.'],
  nurse: ['Double shift. If you\'re bleeding, go round the front.', 'You wouldn\'t believe what people put in the scanner.'],
  student: ['I have a paper due in an hour. It\'s about time management.', 'Is this about the loan? I moved.'],
  punk: ['What do you want, dad?', 'Nice jacket. Whose was it?'],
  drunk: ['Heyyy. It\'s you! Who are you?', 'I\'m not drunk. The street is drunk.'],
  traveler: ['My bag is in Denver. I am not.', 'Is there a cab? Is there ever a cab?'],
  fan: ['Tides by two tonight. Put money on it. I did.', 'You see that ref last night? I\'m still angry.'],
  meter: ['Two minutes over is two minutes over.', 'Nobody has ever been happy to see me.'],
  normal: ['Hey. Doing alright. You?', 'Can\'t complain. Nobody listens.', 'Oh. Hi. Do we know each other?', 'Living the dream. Somebody\'s dream.'],
  timid: ['Oh! Um. Hello.', 'Hi. Sorry. You startled me.', 'I don\'t have any cash on me. Hi.'],
  nosy: ['Well, hello. I haven\'t seen you around before.', 'Hey! You see what happened down the block?'],
  hothead: ['What? What do you want?', 'Do I look like I want to talk?'],
};
const GROUP = { intern: 'office', shopper: 'normal', skater: 'surfer', lifeguard: 'surfer', sunbather: 'tourist', fisher: 'docker', foreman: 'docker', trucker: 'mechanic', hitch: 'clubber', gardener: 'laborer', yogi: 'nosy', busker: 'vendor', cook: 'chef', construction: 'laborer', paramedic: 'nurse', delivery: 'courier', hipster: 'student', postal: 'courier', cleaner: 'laborer', shopkeep: 'vendor', airline: 'traveler' };
const SMALL = ['Rent went up again. My building has one working lift and it\'s scared.', 'They say the harbour project makes jobs. I haven\'t met anybody with one.', 'My cousin saw a guy drive off the marina last week. On purpose.', 'You hear sirens so much here you miss them when they stop.', 'Mayor was on TV again. I turned it off again.', 'Somebody stole my bike. They left the lock. That\'s just rude.', 'I moved here for a year. That was nine years ago.', 'Best thing about this place is the sunsets. Second best is leaving.'];
const BYE = ['Anyway. I should get going.', 'Well, this was nice. Bye now.', 'Okay, I\'m late. Take care of yourself.', 'Alright. Stay out of trouble.'];
const DONE = ['We talked already. It was fine.', 'I really have to go.', 'Okay. This is getting strange.'];
const LEFT = ['Okay then. Bye?', 'Rude.', 'Good talk.', 'Nobody finishes a conversation any more.'];
const STARED = ['Can I help you?', 'What?', 'Do I know you?', 'You lost, or just standing there?', 'Something on my face?', 'You\'re kind of close, man.'];
const COLD = ['You were rude to me. No.', 'Now you want to be nice? Walk away.', 'We\'re not friends.'];
const FORGIVEN = ['Fine. Forget it.', 'Alright. We all have those days.', 'Yeah, yeah. Go get some sleep.'];
const PHONE = ['I\'m on the phone.', 'Hold on. No, not you. Some guy.'];
const COP = ['Evening. Everything alright?', 'Something I can help you with?', 'Keep your nose clean and we\'ll get along.', 'If you didn\'t call it in, I\'m on my break.', 'Move along, sir. Nothing to see. For once.'];
const COP_WARN = ['Careful how you talk to a badge.', 'Say that again. Slowly.'];
const COP_LAST = ['Last warning. Turn around and walk.', 'One more word and you ride in the back.'];
const COP_CUFF = ['That\'s it. Hands where I can see them!', 'Disorderly conduct. Turn around!'];
const TAKEN = { timid: ['Oh. Okay. Sorry.', 'I didn\'t do anything!', 'Please, I\'m just walking.'], normal: ['Wow. Okay.', 'What is your problem?', 'Does that ever work for you?', 'Says the guy talking to strangers.'], nosy: ['Oh, this is going online.', 'Say that again for the camera.'], drunk: ['Ha! You\'re funny. He\'s funny!'] };
const LEAVE = ['I don\'t need this today.', 'You need help, man.', 'Yeah. I\'m done here.', 'Whatever. Freak.'];
const NAMED = { gunshop: 'a gun shop', clothes: 'a clothes shop', hospital: 'a hospital', store: 'a corner store', modshop: 'a body shop', diner: 'a diner' };
// only what fits the hour and the sky
const day = () => { const h = G.sky ? G.sky.hour : 12; return h > 6 && h < 19; }, wet = () => !!(G.sky && G.sky.wet > 0.3) || !!(G.sky && G.sky.weather === 'rain');
const WHEN = [[/^Morning/, () => { const h = G.sky.hour; return h > 5 && h < 11.5; }], [/^Evening/, () => { const h = G.sky.hour; return h > 17 && h < 23; }], [/^Nice day|for the beach|Flat all week/, () => day() && !wet()], [/meeting four minutes|no lunch|which way is the pier|^Busy day/, day], [/^You going in\?/, () => !day()], [/Water's warm/, () => !wet()]];
const fits = (q) => { for (const [re, ok] of WHEN) if (re.test(q)) return ok(); return true; };
const FREE = { walk: 1, idle: 1, group: 1, wait: 1, sit: 1, act: 1, gawk: 1, stand: 1 };

// Vincent's own words over his own head (hud.bark wants somebody with a place in the world)
const ME = { get x() { return G.player.x; }, get y() { return G.player.y; }, get z() { return G.player.z; }, get ch() { return G.player.ch; }, get removed() { return false; }, get dead() { return G.player.dead; }, headY() { return G.player.y + 1.72; } };

export class Social {
  constructor() { this.target = null; this.scanT = 0; this.held = null; this.queue = []; this.dwell = 0; this.cd = 0; this.stat = { talks: 0, provokes: 0 }; }
  _free() { const P = G.player; return G.mode === 'play' && P && !P.dead && P.state === 'foot' && !P.controlLocked && !P.aiming && !P.cover && !P.wheelOpen && !P.interior && !(G.shops && G.shops.inside) && !(G.taxi && G.taxi.ride) && !(G.hud && (G.hud.cinema || G.hud.phoneOpen)); }
  _ok(p) {
    if (p.dead || p.removed || p.leaving || p.hidden || p.vehicle || p.air || p.downT > 0 || p.crossing || p.calling || p.hostile || !(p.state in FREE)) return false;
    if (p.role === 'cop') return !p.persist && G.police && !(G.police.level > 0);
    if (p.role === 'gang') return !p.persist && !p.squad;
    return p.role === 'civ' && !p.persist && !p.afterIdle && !p.beat && !p._in;
  }
  // whoever he is standing in front of: near, in front of him, in plain sight
  _scan() {
    const P = G.player, fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), CR = G.peds.crowd, L = CR && CR.near ? CR.near(P.x, P.z, 3.8, this._buf || (this._buf = [])) : G.peds.list; let best = null, bs = 1e9;
    for (let i = 0; i < L.length; i++) { const p = L[i]; if (!p || p === P || Math.abs(p.y - P.y) > 1.2) continue; const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz); if (d > 3.6 || d < 0.2) continue; const dot = (dx * fx + dz * fz) / d; if (dot < 0.55 || !this._ok(p)) continue; const s = d + (1 - dot) * 3 - (p === this.target ? 0.7 : 0) - (p === this.held ? 1.5 : 0); if (s < bs) { bs = s; best = p; } }
    if (best && !G.col.lineOfSight(P.x, P.y + 1.4, P.z, best.x, best.y + 1.4, best.z)) best = null;
    if (best !== this.target) { this.target = best; this.dwell = 0; }
  }
  prompt(K) { const p = this.target; if (!p || this.dwell < 0.25 || G.player.speed > 3.4) return ''; const a = K('talk'), b = K('provoke'); return a ? `${a} Talk · ${b} Provoke` : ''; }
  // the d-pad's sides change hands only while there is somebody to talk to
  get padOn() { return !!this.target && this.dwell > 0.25; }
  update(dt) {
    const Q = this.queue; for (let i = 0; i < Q.length; i++) { const q = Q[i]; if ((q.t -= dt) <= 0) { Q.splice(i--, 1); if (!q.p.dead && !q.p.removed && !q.p.hidden) q.fn(q.p); } }
    if (this.cd > 0) this.cd -= dt;
    if (this._pg !== undefined && G.time > this._pgT) { const c = G.player && G.player.ch; if (c && c.gest === this._pg) c.gest = ''; this._pg = undefined; }
    if (!this._free()) { this.target = null; this.dwell = 0; if (this.held) this._drop(false); return; }
    if ((this.scanT -= dt) <= 0) { this.scanT = 0.12; this._scan(); }
    const p = this.target, P = G.player, inp = G.input; this._hold(dt);
    if (!p) return; this.dwell += dt;
    // stood staring at somebody without a word
    if (this.dwell > 3.4 && P.speed < 0.25 && !this.held && p.role === 'civ' && (!p.soc || G.time - p.soc.t > 30) && !p.onPhone && !p.jog) { const s = this._soc(p); s.t = G.time; this._face(p, 3.5); this._say(p, p.temper === 'hothead' && chance(0.5) ? BARKS.insult : STARED); }
    if (this.cd > 0) return;
    if (inp.hitKeys.has('KeyT') || inp.pad.hit.talk) this.talk(p); else if (inp.hitKeys.has('KeyG') || inp.pad.hit.provoke) this.provoke(p);
  }
  _soc(p) { return p.soc || (p.soc = { n: 0, prov: 0, t: -99, said: new Set() }); }
  // a line they have not said to him yet
  _say(p, arr) { const s = this._soc(p); arr = arr.filter(fits); let a = arr.filter((q) => !s.said.has(q)); if (!a.length) a = arr; if (!a.length) a = REPLY.normal; const q = pick(a); s.said.add(q); p.say(q, true); for (const b of G.hud.barkEls) if (b.ped === ME && b.t > 0.3) b.t = 0.3; return q; } // (his own words make way for the answer)
  _me(arr, gest) { arr = arr.filter(fits); const P = G.player, q = pick(arr.length > 1 ? arr.filter((x) => x !== this._last) : arr); this._last = q; G.hud.bark(ME, q); if (G.voice && G.voice.lip && !G.voice.lip.speaking(P.ch)) G.voice.bark(ME, q); if (gest !== undefined && P.ch) { P.ch.gest = gest; this._pg = gest; this._pgT = G.time + 1.7; } return q; }
  // a new exchange: whatever was still to come of the last one is dropped
  _fresh(p) { this.queue = this.queue.filter((q) => q.p !== p); if (p.ch) p.ch.gest = ''; }
  _later(p, t, fn) { this.queue.push({ p, t, fn }); }
  // they stop for him and turn round: a walker stands, somebody sitting or busy only looks up
  _face(p, time) {
    const P = G.player; this.held = p; this.heldT = time; p._socLook = true;
    if ((p.state === 'walk' || p.state === 'idle' || p.state === 'gawk' || p.state === 'wait') && !p.jog) { if (p.state !== 'idle') p._leaveAct(); p._idleAt('idle', time + 1, Math.atan2(P.x - p.x, P.z - p.z)); }
    if (p.followers) for (const q of G.peds.list) if (q.leader === p && !q.dead) q.actT = Math.max(q.actT, time);
  }
  _hold(dt) {
    const p = this.held, P = G.player; if (!p) return; this.heldT -= dt;
    const d = Math.hypot(p.x - P.x, p.z - P.z), over = p.dead || p.removed || !(p.state in FREE);
    if (over || this.heldT <= 0) { this._drop(!over); return; }
    if (d > 6) { const s = p.soc; if (s && s.n > 0 && s.n < 4 && !s.prov && chance(0.6)) this._say(p, LEFT); this._drop(true); return; }
    p.ch.lookAt = this._lk || (this._lk = { x: 0, y: 0, z: 0 }); this._lk.x = P.x; this._lk.y = P.y + 1.62; this._lk.z = P.z;
    if (p.state === 'idle' && !p.sqUntil) p.faceYaw = Math.atan2(P.x - p.x, P.z - p.z);
    if (P.ch && P.speed < 0.5 && !P.ch.lookAt) { this._pl = this._pl || { x: 0, y: 0, z: 0 }; P.ch.lookAt = this._pl; } if (P.ch && P.ch.lookAt === this._pl && this._pl) { this._pl.x = p.x; this._pl.y = p.headY(); this._pl.z = p.z; }
  }
  _drop(go) {
    const p = this.held, P = G.player; this.held = null; if (P && P.ch && P.ch.lookAt === this._pl) P.ch.lookAt = null; if (!p) return;
    if (p.ch && p.ch.lookAt === this._lk) p.ch.lookAt = null;
    if (go && p.state === 'idle') { p.idleTime = 0; p.faceYaw = null; }
  }
  // friendly
  talk(p) {
    const s = this._soc(p), P = G.player, A = p.arch, id = A ? A.id : ''; this.cd = 1.1; this.stat.talks++; this._fresh(p);
    const w = G.combat && G.combat.current ? G.combat.current() : null, gun = !!(w && w.ranged), gone = G.time - s.t > 90; if (gone && s.n > 2) s.n = 1; const n = s.n++; s.t = G.time;
    this._me(s.prov ? SORRY : n === 0 ? HELLO : MORE, n === 0 && !s.prov && chance(0.5) ? 'wave' : '');
    if (p.role === 'cop') { this._face(p, 4); this._later(p, 1.0, (q) => this._say(q, s.prov ? COP_WARN : COP)); return; }
    if (p.role === 'gang') { this._face(p, 3); this._later(p, 0.9, (q) => this._say(q, n === 0 ? ['You lost, tourist?', 'Keep walking.', 'This corner\'s taken.'] : ['I said walk.', 'You deaf?'])); if (n >= 2) this._later(p, 1.6, (q) => q._squareUp(P)); return; }
    if (p.jog) { this._later(p, 0.7, (q) => this._say(q, REPLY.jogger)); return; }
    if (p.onPhone && n < 2) { this._later(p, 0.8, (q) => this._say(q, PHONE)); return; }
    // squared up, or insulted before: an apology may or may not do
    if (s.prov) { const ok = chance(p.temper === 'hothead' ? 0.4 : p.temper === 'timid' ? 0.9 : 0.65) && s.prov < 3; this._face(p, 3.4); this._later(p, 1.1, (q) => { this._say(q, ok ? FORGIVEN : COLD); if (ok) { s.prov = 0; if (q.sqUntil) { q.sqUntil = 0; q.faceTarget = null; q._idleAt('idle', 1.5); } } q.ch.gest = ok ? 'dismiss' : ''; }); this._later(p, 2.6, (q) => { q.ch.gest = ''; this._off(q); }); return; }
    // what they can see comes before manners
    const see = P.ch && P.ch.look && P.ch.look.mask ? BARKS.masked : G.police.level > 0 ? BARKS.wanted : P.health < P.maxHealth * 0.35 ? BARKS.bloody : gun ? BARKS.stare : null;
    if (see) { this._face(p, 2.6); this._later(p, 0.9, (q) => { this._say(q, see); if (q.temper === 'timid' || see === BARKS.masked) this._later(q, 1.2, (r) => { this._drop(false); r.flee(P.x, P.z, rand(4, 7), !gun); }); else this._later(q, 2.2, (r) => this._off(r)); }); return; }
    this._face(p, n >= 3 ? 2.4 : 7.5);
    const set = REPLY[id] || REPLY[GROUP[id]] || null;
    this._later(p, rand(0.9, 1.3), (q) => {
      q.ch.gest = q.state === 'sit' || q.act ? '' : n === 0 && chance(0.35) ? 'wave' : chance(0.5) ? 'talk' : 'explain';
      if (n === 0) this._say(q, set && chance(0.75) ? set : p.temper === 'normal' ? REPLY.normal : REPLY[p.temper] || REPLY.normal);
      else if (n === 1) { if (q.temper === 'hothead') { this._say(q, BARKS.insult); this._later(q, 1.6, (r) => this._off(r)); } else this._say(q, chance(0.5) ? SMALL : BARKS.chat); }
      else if (n === 2) { const t = this._tip(q); if (t) q.say(t, true); else this._say(q, SMALL); }
      else { this._say(q, n === 3 ? BYE : DONE); q.ch.gest = n === 3 ? 'wave' : 'dismiss'; this._later(q, 1.4, (r) => this._off(r)); }
      this._later(q, 2.6, (r) => { if (r.ch.gest) r.ch.gest = ''; });
    });
  }
  // on their way again
  _off(p) { if (this.held === p) this._drop(true); p.ch.gest = ''; if (p.state === 'idle') { p.idleTime = 0; p.idleAnim = 'idle'; } }
  // Something useful, and true: a place near here, what the police are doing, the weather coming in
  _tip(p) {
    const P = G.player, L = []; for (const id in POI) { const q = POI[id], k = NAMED[q.kind]; if (!k || !q.front) continue; const d = Math.hypot(q.front.x - P.x, q.front.z - P.z); if (d > 40 && d < 650) L.push({ q, k, d }); }
    const opts = []; L.sort((a, b) => a.d - b.d); const seen = new Set();
    for (const e of L) { if (seen.has(e.q.kind) || seen.size >= 3) continue; seen.add(e.q.kind); const st = streetAt(e.q.front.x, e.q.front.z), bl = Math.max(1, Math.round(e.d / 105)), nm = String(e.q.name || '').toLowerCase().replace(/(^|\s|-)\S/g, (c) => c.toUpperCase()), where = `${bl === 1 ? 'a block' : bl + ' blocks'} from here${st ? ', on ' + st : ''}`; opts.push(e.q.kind === 'gunshop' ? `If you're the type, there's a gun shop ${where}. You look like the type.` : e.q.kind === 'hospital' ? `${nm} is ${where}. Don't ask how I know.` : `You want ${e.k}? ${nm}. It's ${where}.`); }
    if (G.sky && G.sky.weather === 'rain') opts.push('Take the corners slow in this rain. I saw two cars go into the same shop.');
    const h = G.sky ? G.sky.hour : 12; if (h > 21 || h < 4) opts.push('Late to be out. The cops get bored after midnight, and then they get creative.');
    return opts.length ? pick(opts) : null;
  }
  // provoking
  provoke(p) {
    const s = this._soc(p), P = G.player, A = p.arch, id = A ? A.id : ''; this.cd = 1.2; this.stat.provokes++; this._fresh(p); if (G.time - s.t > 120) s.prov = 0; const n = s.prov++; s.t = G.time;
    this._me(n ? PROVOKE2 : PROVOKE, n ? 'point' : 'dismiss'); this._onlookers(p, n);
    if (p.sqUntil) { this._later(p, 0.5, (q) => { q.sqUntil = 0; q.faceTarget = null; this._drop(false); q.attack(P); q.say('fight', true); }); return; } // he was already waiting for an excuse
    if (p.role === 'cop') { this._face(p, 4.5); this._later(p, 0.9, (q) => { this._say(q, n === 0 ? COP_WARN : n === 1 ? COP_LAST : COP_CUFF); q.ch.gest = 'point'; if (n >= 2) this._later(q, 0.8, () => { this._drop(false); G.police.setLevel(Math.max(1, G.police.level)); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z; }); }); this._later(p, 2.8, (q) => { q.ch.gest = ''; }); return; }
    if (p.role === 'gang') { this._later(p, 0.7, (q) => { if (n === 0 && chance(0.6)) q._squareUp(P); else { this._drop(false); q.attack(P); q._bark('thug', 'thug'); for (const b of G.peds.list) if (b !== q && b.role === 'gang' && !b.persist && !b.dead && b.faction === q.faction && Math.hypot(b.x - q.x, b.z - q.z) < 14 && b.state !== 'attack') this._later(b, rand(0.4, 1.4), (r) => r.attack(P)); } }); return; }
    if (p.jog && n === 0) { this._later(p, 0.6, (q) => this._say(q, TAKEN.normal)); return; }
    if (id === 'drunk' && n < 2) { this._face(p, 4); this._later(p, 0.9, (q) => this._say(q, TAKEN.drunk)); return; }
    const frail = p.temper === 'timid' || id === 'retiree', tough = !frail && (p.temper === 'hothead' || TOUGH[id]);
    this._later(p, rand(0.6, 1.0), (q) => {
      if (tough) { if (n === 0) { this._drop(false); q._squareUp(P); } else { this._drop(false); q.attack(P); q.say('fight', true); } return; }
      if (frail) { if (n === 0) { this._face(q, 2.2); this._say(q, TAKEN.timid); this._later(q, 1.3, (r) => this._off(r)); } else { this._drop(false); if (n >= 2 && chance(0.6)) { q.wantCall = null; q.flee(P.x, P.z, rand(6, 10)); q.say('Somebody help me!', true); } else { q.flee(P.x, P.z, rand(4, 7), true); q.say('sorry', true); } } return; }
      if (q.temper === 'nosy' && n < 2 && G.life && G.life._film) { this._drop(false); this._say(q, TAKEN.nosy); G.life._film(q, P.x, P.z, rand(5, 9)); return; }
      if (n === 0) { this._face(q, 3); this._say(q, chance(0.35) ? BARKS.insult : TAKEN.normal); q.ch.gest = chance(0.5) ? 'shrug' : 'palmsUp'; this._later(q, 2.2, (r) => { r.ch.gest = ''; this._off(r); }); }
      else if (n === 1 || !chance(0.45)) { this._drop(false); this._say(q, LEAVE); q.flee(P.x, P.z, rand(3, 6), true); }
      else { this._drop(false); q.attack(P); q.say('fight', true); }
    });
  }
  // a row in the street turns heads
  _onlookers(p, n) {
    let k = 0; for (const q of G.peds.list) { if (k >= 2 || q === p || q.role !== 'civ' || q.persist || q.state !== 'walk' || q.jog || q.leader || q.dead) continue; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d > 11 || d < 1.5 || !chance(n ? 0.6 : 0.3)) continue; k++; q.gawk(p.x, p.z, rand(2.5, 5), 'idle', Math.max(3.5, d * 0.9)); }
  }
}
