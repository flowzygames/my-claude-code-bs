// The story of STATE OF CORRUPTION: a playable prologue, thirteen missions in three acts, branching trust and three endings.
// This file is the spine: progress, unlock order, the brief, mission givers, phone calls, texts and headlines between missions.
// The missions themselves live in story_act1.js, story_act2.js and story_act3.js.
import { G } from '../g.js';
import { POI } from '../world/map.js';
import { clamp, rand, TAU } from '../util.js';
import { at, look } from './storykit.js';
import { defineAct1 } from './story_act1.js';
import { defineAct2 } from './story_act2.js';
import { defineAct3 } from './story_act3.js';
import { defineHeists } from './story_heists.js'; // the three heists and the two side stories

const ORDER = ['welcome', 'threads', 'oldfriends', 'borrowed', 'casing', 'armour', 'countinghouse', 'papertrail', 'bluewall', 'dockside', 'halloran', 'insideman', 'hotwork', 'deposit', 'glasstower', 'ashes', 'guestlist', 'tidewater', 'probablecause', 'honor', 'keeper', 'letters', 'finale'];
const NEWS = {
  welcome: 'Brawl outside a Narrows garage; one vehicle reported stolen. Police have no leads.',
  threads: 'Gunfire at a Tillman Street storage lot. Witnesses describe "a very calm man".',
  oldfriends: 'Castellan Jewelers robbed for the second time in five years. Owner: "At this point it is a tradition."',
  borrowed: 'Supercar taken from the Seabreeze Towers valet stand. The valet has been "reassigned".',
  papertrail: 'Ledger reporter Elena Reyes missing after a shooting outside the newsroom.',
  bluewall: 'Shots fired at Valencia Power & Light. PVPD calls it "a training exercise".',
  dockside: 'Port Authority denies "any incident" at the container terminal after a night of gunfire.',
  halloran: 'Illegal street race closes the Halloran Bridge for forty minutes.',
  glasstower: 'Armed intruder disrupts the Aldane fundraiser at Meridian Tower. Mayor "shaken but resolute".',
  ashes: 'Beloved Narrows diner shot up overnight. Owner in critical condition. No arrests.',
  honor: 'MAYOR ALDANE ABDUCTED from his motorcade. Chief Brandt promises "the full weight of this department".',
  keeper: 'Gun battle at Port Valencia International. Airport closed. Meridian: "No comment."',
  letters: 'Sources: a "catastrophic" leak is imminent at Meridian Development. Shares halted.',
  // ---- heists and side stories (story_heists.js, story_side.js)
  casing: 'Ironside residents report "a man photographing a fence" near the Corvane Armored depot. Police: "Not a crime."',
  armour: 'Corvane Armored truck stolen from a Foundry Street Quikstop. A guard\'s burger was "also affected".',
  countinghouse: 'Corvane Armored says "nothing of value" was taken in an overnight raid on its Ironside depot. Insurers puzzled.',
  insideman: 'Meridian executive assistant reports a "warm phone". IT department "looking into it".',
  hotwork: 'Thermal drill stolen from the Harbor Renewal site on Harbor Road. Meridian: "Construction will not be delayed."',
  deposit: 'FIRST CALLOWAY TRUST ROBBED. Bank refuses to say which boxes were opened. Several clients "unavailable for comment".',
  guestlist: 'Catering van hijacked on the eve of the Police Benevolent Gala. Canapes "recovered intact".',
  tidewater: 'Gunfire on Azure Pier. Harbor master: "We have no idea why anyone would want our transformer."',
  probablecause: 'Shots fired at Chief Brandt\'s charity gala aboard his yacht. The Chief "was not seasick", his office stresses.',
  sw_retread: 'Ridgeline Road hillclimb record broken overnight by "an old Okami and a man shouting numbers".',
  sw_slips: 'Street race for "pink slips" on the Crosstown. A tyre shop in Eastbrook has changed hands, then changed back.',
  sw_repo: 'A vintage racing car has gone missing from a private collection in Vista Heights. The owner, a Meridian executive, is "devastated".',
  sw_final: 'The Ridgeline Invitational ends in a protest. Lyle Whitcombe\'s lawyers dispute "every single corner".',
  lt_source: 'Shooting behind the Valencia Cab Co. lot. A Port Authority clerk has not been seen since. Her office: "She is on leave."',
  lt_chain: 'PVPD evidence van "misplaced" between the Ninth Precinct and the city incinerator.',
  lt_drop: 'Gunfire at the Harbor Road quay. A courier\'s motorcycle was found in the bay.',
  lt_live: 'Narrows 88.3 back on air after an armed raid on its transmitter. Station host: "We did not stop playing."',
};

export class Story {
  constructor() {
    this.done = new Set(); this.flags = {}; this.trust = { saint: 0, okafor: 0, petrov: 0, rosa: 10 }; this.givers = [];
    this.pending = []; this.reactT = 0; this.castT = 0; this.cast = null; this.extraReq = {};
    this._define(); this._givers();
    G.missions.ambient = (dt) => this._ambient(dt);
  }
  has(id) { return this.done.has(id); }
  get news() { return this.flags.news || []; }
  addTrust(who, n) { this.trust[who] = clamp((this.trust[who] || 0) + n, -100, 100); const names = { saint: 'Saint Hale', okafor: 'Det. Okafor', petrov: 'Petrov', rosa: 'Rosa' }; G.hud.notify('TRUST', `${names[who]} ${n > 0 ? 'trusts you more' : 'trusts you less'} (${n > 0 ? '+' : ''}${n}).`, 'rep', 5); }
  progressPct() { let n = 0; for (const id of ORDER) if (this.done.has(id)) n++; return Math.round(n / ORDER.length * 100); }
  available(id) {
    const h = (x) => this.done.has(x); if (h(id)) return false;
    switch (id) {
      case 'threads': return h('welcome');
      case 'oldfriends': case 'borrowed': return h('threads');
      case 'papertrail': return h('oldfriends');
      case 'bluewall': case 'dockside': return h('papertrail');
      case 'halloran': return h('papertrail') && h('borrowed');
      case 'glasstower': return h('bluewall') && h('dockside') && h('halloran');
      case 'ashes': return h('glasstower');
      case 'honor': return h('ashes');
      case 'keeper': return h('honor');
      case 'letters': return h('keeper');
      case 'reckoning': return h('letters') && this.flags.ending === 'revenge' && !h('finale');
      case 'crown': return h('letters') && this.flags.ending === 'power' && !h('finale');
      case 'daylight': return h('letters') && this.flags.ending === 'redemption' && !h('finale');
      default: return this.extraReq[id] ? !!this.extraReq[id]() : false;
    }
  }
  recap() {
    const r = [], h = (x) => this.done.has(x), f = this.flags;
    if (!h('welcome')) return ['Five years ago the Castellan job went loud, and Vincent Cross drew every badge in Port Valencia off his crew so his kid brother could get away. Saint Hale promised a lawyer. Nobody came. Now the letters from Danny have stopped, and Vincent is stepping off a bus in the Narrows.'];
    r.push('Vincent is home. Danny has been missing for three weeks, and Cross Auto — their father\'s garage — belongs to Saint Hale\'s people now. Rosa gave him the room above the diner, and asked him to let Danny explain "what he tried to fix" himself.');
    if (h('threads')) r.push('Danny left a locked laptop and a letter in a storage unit on Tillman Street. Hale\'s men were waiting for whoever opened it. Jax, Danny\'s friend at Wrench Works, is having the laptop cracked.');
    if (h('oldfriends')) r.push(`Saint Hale runs the city from a white sofa at Club Elysium. He swears he sent a lawyer, swears he is looking for Danny, and had Vincent drive the Castellan job all over again${f.skimmed ? ' — Vincent paid himself a bonus in loose stones' : f.pressed ? ' — Vincent traded half his cut for a lead on the docks' : ''}.`);
    if (h('borrowed')) r.push('Jax is drowning in a loan that was sold to a company called Harborline. Vincent stole a Vireo to cover the month, and left the Brigand at Wrench Works for a tune-up.');
    if (h('papertrail')) r.push('Elena Reyes of the Valencia Ledger says Danny was her source: sixty million dollars of Harbor Renewal money, washed through Meridian into City Hall and police headquarters. She is hiding at Rosa\'s.');
    if (h('bluewall')) r.push(`Vincent photographed Chief Brandt's bagman taking Hale's envelope${f.photos === 'okafor' ? ' and gave the pictures to Detective Okafor' : f.photos === 'saint' ? ' — then sold the originals back to Saint' : ' and kept the pictures for himself'}. Okafor mentioned an anonymous tip the morning of the Castellan job that nobody was ever allowed to trace.`);
    if (h('dockside')) r.push(`He took Hale's truck out of the container terminal with Petrov's dock crew${f.truck === 'petrov' ? ' and delivered it to Petrov, who says Danny got into a white car at the dock gate of his own free will' : f.truck === 'okafor' ? ' and handed it to the Ninth Precinct as evidence' : ' and kept the cash and rifles for himself'}.`);
    if (h('halloran')) r.push(`Saint bet fifty thousand on Vincent in a race over the Halloran${f.raceWon ? ' and won it' : ' and lost it'}. Then he made an offer: help him take Victoria Lang off the board, and Danny walks${f.saintDeal ? '. Vincent said he was listening' : '. Vincent told him where to put it'}. Saint also said he never put Vincent in that cell.`);
    if (h('glasstower')) r.push('Inside Meridian Tower, Lang admitted she is holding Danny until he returns forty million dollars he moved out of her reach — and that Saint delivered him to her door. She told Vincent to ask his brother about a payphone on Tillman Street.');
    if (h('ashes')) r.push(`Hale's crew hit the diner while Vincent was in the tower. Rosa took a bullet shielding Elena. The men found them through a beacon on the Brigand — planted by Jax, whose debt Hale owns. ${f.jax === 'forgiven' ? 'Vincent put him to work making it right.' : 'Vincent told him to leave the city.'}`);
    if (h('honor')) r.push(`Vincent took Mayor Aldane for a drive. The Mayor talked: Danny is at Hangar Seven, and flies out at dawn${f.mayor === 'okafor' ? '. Okafor has the Mayor in protective custody' : f.mayor === 'petrov' ? '. Petrov is keeping the Mayor "for old times"' : '. Vincent left the Mayor at the lighthouse in his loafers'}.`);
    if (h('keeper')) r.push('Danny is free. At the hangar Saint told the truth he has held for five years: the anonymous tip that sent Vincent to prison was made by Danny — nineteen, with a quarter, trying to get the job called off.');
    if (h('letters')) r.push('The brothers talked it out at Cape Light. Danny holds the key to forty million dollars and every wire that proves where it came from. He left the last choice to Vincent.');
    if (h('finale')) r.push({ revenge: `${f.saintDead ? 'Saint Hale is dead' : 'Saint Hale is in a cell'}. The Cross brothers took the Brigand over the Halloran at sunrise. The city did not slow down.`, power: 'Vincent Cross sits where Saint sat. Port Valencia has a new king, and Danny has stopped answering his calls.', redemption: 'The Ledger published everything. Lang, Aldane and Brandt are in custody, and the sign over Cross Auto is lit again.' }[f.ending] || '');
    return r;
  }
  nextLead() {
    const a = (id) => this.available(id);
    if (!this.done.has('welcome')) return 'Find Rosa.';
    if (a('threads')) return 'Jax at Wrench Works (Ironside) was Danny\'s friend. Start there. <b>[J]</b>';
    const l = [];
    if (a('oldfriends')) l.push('Saint Hale wants to see you at Club Elysium on Ocean Drive. <b>[S]</b>');
    if (a('borrowed')) l.push('Jax needs a favour at Wrench Works. <b>[J]</b>');
    if (a('papertrail')) l.push('Elena Reyes at the Valencia Ledger in Midtown knew Danny. <b>[E]</b>');
    if (a('bluewall')) l.push('Detective Okafor takes her coffee at Dot\'s in Midtown. <b>[O]</b>');
    if (a('dockside')) l.push('Viktor Petrov drinks at the Rusty Anchor, across from the container terminal. <b>[P]</b>');
    if (a('halloran')) l.push('Saint has a wager for you at Club Elysium. <b>[S]</b>');
    if (a('glasstower')) l.push('Elena has a way into Meridian Tower. Talk to her at Rosa\'s. <b>[E]</b>');
    if (a('ashes')) l.push('Rosa\'s is under attack. <b>[!]</b>');
    if (a('honor')) l.push('Everyone has gone to ground at the Rusty Anchor. Elena has an idea you will not like. <b>[E]</b>');
    if (a('keeper')) l.push('Hangar Seven, before dawn. Okafor is waiting at the Rusty Anchor. <b>[O]</b>');
    if (a('letters')) l.push('Danny is outside the Rusty Anchor. He is not sleeping either. <b>[D]</b>');
    if (a('reckoning')) l.push('Saint is at his estate in Vista Heights. End it. <b>[!]</b>');
    if (a('crown')) l.push('Petrov\'s men are waiting outside Club Elysium. Take the throne. <b>[!]</b>');
    if (a('daylight')) l.push('Meet Okafor at the Valencia Ledger before sunrise. <b>[!]</b>');
    return l.length ? l.join('<br>') : 'The city is yours to roam. Buy property, run jobs, find the last ledger pages.';
  }
  // ---- more missions from other files (heists, side stories). Call from a defineX(S) function run by _define():
  //   S.addMission({ id, title, sub, act, kind, run(m, opts), restart(), onPass: () => S.after(id) },
  //                { requires: ['papertrail'] or () => boolean, giver: { poi, glyph, color, who, fwd, side } })
  // The mission unlocks when `requires` is met, gets a giver marker with an explicit prompt, and is counted done by S.after(id).
  addMission(def, o = {}) {
    const d = G.missions.define(def), req = o.requires;
    this.extraReq[d.id] = typeof req === 'function' ? req : () => (req || []).every((x) => this.done.has(x));
    if (o.giver) { const g = o.giver; this.giver(d.id, g.poi, g.glyph || '?', g.color ?? 0xffd23d, g.who || 'them', g.fwd, g.side); }
    return d;
  }
  // a mission-giver marker in front of a place: talk to `who` to start mission `id` while it is available
  giver(id, poi, glyph, color, who, fwd = 2.4, side = 0) { const p = at(poi, fwd, side); return G.markers.add({ x: p.x, z: p.z, r: 1.9, color, style: 'pillar', when: () => this.available(id) && !G.missions.busy && G.mode === 'play' && !this.pending.some((q) => q.start === id), prompt: () => `Talk to ${who} — start “${G.missions.defs.get(id).title}”`, onUse: () => { G.missions.start(id); }, blip: { type: 'mission', glyph, color: '#' + color.toString(16).padStart(6, '0'), far: true }, name: who }); }
  _givers() {
    const add = (id, poi, glyph, color, who, fwd, side) => this.giver(id, poi, glyph, color, who, fwd, side);
    add('threads', POI.jax, 'J', 0xff9a3d, 'Jax'); add('borrowed', POI.jax, 'J', 0xff9a3d, 'Jax');
    add('oldfriends', POI.elysium, 'S', 0xff5a8a, 'Saint'); add('halloran', POI.elysium, 'S', 0xff5a8a, 'Saint');
    add('papertrail', POI.ledger, 'E', 0x7ad0ff, 'Elena'); add('glasstower', POI.rosa, 'E', 0x7ad0ff, 'Elena');
    add('bluewall', POI.cafe, 'O', 0x5a9bff, 'Okafor'); add('dockside', POI.anchor, 'P', 0xb8e06a, 'Petrov');
    add('honor', POI.anchor, 'E', 0x7ad0ff, 'Elena'); add('keeper', POI.anchor, 'O', 0x5a9bff, 'Okafor'); add('letters', POI.anchor, 'D', 0x9fe38a, 'Danny', 3.4, 3);
    const fin = (id, pos, glyph, label) => G.markers.add({ x: pos.x, z: pos.z, r: 3.2, color: 0xff4a3a, style: 'pillar', inVehicle: true, when: () => this.available(id) && !G.missions.busy && G.mode === 'play' && !this.pending.some((q) => q.start === id), prompt: () => `${label} — “${G.missions.defs.get(id).title}”`, onUse: () => G.missions.start(id), blip: { type: 'mission', glyph, color: '#ff4a3a', far: true } });
    fin('ashes', at(POI.rosa, 30), '!', 'Get to Rosa\'s');
    fin('reckoning', { x: POI.estate.gate.x, z: POI.estate.gate.z + 16 }, '!', 'Begin the finale'); fin('crown', at(POI.elysium, 14), '!', 'Begin the finale'); fin('daylight', at(POI.ledger, 8), '!', 'Begin the finale');
  }

  // ---------------------------------------------------------------- between missions
  // voiced phone call once the player is free (falls back to a text if a mission starts first)
  call(name, lines, delay = 7, text = '') { this.pending.push({ t: delay, call: name, lines, text }); }
  text(from, body, delay = 6) { this.pending.push({ t: delay, from, body }); }
  headline(id, body = NEWS[id], delay = 22) { if (!body) return; this.pending.push({ t: delay, news: body }); }
  // start a mission as soon as the pass screen has cleared
  chain(id, delay = 5) { this.pending.push({ t: delay, start: id }); }
  _ambient(dt) {
    if (G.mode !== 'play' || G.paused) return;
    const P = G.player, busy = G.missions.busy;
    let fired = false;
    for (let i = 0; i < this.pending.length; i++) {
      const q = this.pending[i];
      if (q.start) { if (busy) continue; q.t -= dt; if (q.t <= 0 && !fired) { this.pending.splice(i--, 1); fired = true; if (this.available(q.start) || q.start === 'welcome') G.missions.start(q.start); } continue; }
      if (busy) { if (q.call) { this.pending.splice(i--, 1); if (q.text) G.hud.notify(q.call, q.text, 'phone', 9); } continue; } // a call does not wait for a mission; texts and headlines do
      q.t -= dt; if (q.t > 0 || fired || G.missions.talking) continue;
      this.pending.splice(i--, 1); fired = true;
      if (q.call) G.missions.call(q.call, q.lines);
      else if (q.news) { const n = this.flags.news || (this.flags.news = []); n.push(['VALENCIA LEDGER', q.news]); if (n.length > 8) n.shift(); G.hud.notify('VALENCIA LEDGER', q.news, 'info', 9); }
      else G.hud.notify(q.from, q.body, 'msg', 10);
    }
    // people you know, out in front of their places
    this.castT -= dt; if (this.castT <= 0) { this.castT = 1; try { this._castTick(); } catch (e) { console.error(e); } }
    // the city notices what you do
    this.reactT -= dt; if (this.reactT > 0 || busy) return; this.reactT = 3;
    const f = this.flags, h = (x) => this.done.has(x);
    if (!h('welcome')) return;
    if (G.police.level >= 4 && !f.rxHeat && h('papertrail')) { f.rxHeat = true; this.text('Elena', 'Four stars on the scanner and a description that sounds a lot like you. I\'m not judging. I am taking notes.', 2); }
    if (G.police.level >= 3 && !f.rxRosa && !h('ashes')) { f.rxRosa = true; this.text('Rosa', 'The radio says a man is driving like a lunatic downtown. Tell me that is not my lunatic.', 2); }
    const v = P.vehicle;
    if (v && v.type === 'brigand' && v.health < v.maxHealth * 0.4 && !f.rxBrigand && h('threads') && f.jax !== 'gone') { f.rxBrigand = true; this.text('Jax', 'i can HEAR that engine from ironside. what did you do to her. bring her in. half price. family rate.', 2); }
    if (P.money >= 100000 && !f.rxRich && h('oldfriends') && !h('finale')) { f.rxRich = true; this.text('Unknown number', 'A hundred thousand dollars in three weeks. Prison was wasted on you. Come see me when you get bored of small. — S', 2); }
  }
  // everything that happens after a story mission is passed: calls, texts, headlines
  after(id) {
    const f = this.flags;
    this.done.add(id); this.headline(id);
    switch (id) {
      case 'welcome':
        this.call('JAX', [['JAX', 'Hello? Is this the brother? Don\'t hang up. It\'s Jax. Danny\'s Jax.'], ['JAX', 'Word is a ghost just ate breakfast at Rosa\'s.'], ['VINCENT', 'Word travels.'], ['JAX', 'It\'s the Narrows, man. Word is the only thing that does.'], ['JAX', 'Come by Wrench Works, in Ironside. I\'m holding something of Danny\'s and I am way too nervous to keep holding it.']], 9, 'Come by Wrench Works in Ironside. It\'s about Danny.');
        break;
      case 'threads':
        this.call('ROSA', [['ROSA', 'Jax called me. He says you were in a gunfight. In Ironside. Before lunch.'], ['VINCENT', 'It was after lunch.'], ['ROSA', 'Come and eat dinner, then. Before the next one.']], 6, 'Come and eat dinner. Before the next one.');
        this.text('Unknown number', 'Vin. Five years is too long between brothers. Elysium, tonight. Wear something that isn\'t denim. — S', 30); break;
      case 'oldfriends':
        this.call('IZZY', [['IZZY', 'This is a friend of Jax. No names on this line.'], ['IZZY', 'Your brother\'s laptop is half open. One name is on every page. Elena Reyes. Valencia Ledger.'], ['IZZY', 'She has been calling a dead number for three weeks. Go be the number.'], ['VINCENT', 'Who is this?'], ['IZZY', 'I literally just said no names.']], 9, 'One name all over the laptop: ELENA REYES, Valencia Ledger.');
        if (f.skimmed) this.text('Unknown number', 'Deke counted the stones twice. He is bad at arithmetic, so I counted too. Call it a signing bonus. Don\'t do it again. — S', 40);
        break;
      case 'borrowed': this.text('Jax', 'nine grand. NINE. i can breathe. brigand\'s tuned and out front. you\'re welcome. also sorry. about the smell. new filter.', 8); break;
      case 'papertrail': this.text('Elena', 'Rosa has fed me three times since you left. I think I\'m being adopted. Okafor takes her coffee at Dot\'s on Sixth. Petrov holds court at the Rusty Anchor.', 8); break;
      case 'bluewall':
        if (f.photos === 'okafor') this.call('OKAFOR', [['OKAFOR', 'Cross. The photographs are with a judge I trust. There are two of those left.'], ['OKAFOR', 'I pulled the tip tape from your case. The audio is gone. Wiped. Only the log survived.'], ['OKAFOR', 'Somebody went to a great deal of trouble over one phone call.'], ['VINCENT', 'Saint.'], ['OKAFOR', 'Maybe. But wiping a tape isn\'t like him. Hale keeps things.']], 9, 'The tip tape from your case was wiped. Only the log survived.');
        else if (f.photos === 'saint') this.call('SAINT', [['SAINT', 'Vincent! I am holding some lovely photographs. Pruitt really only has the one side, doesn\'t he?'], ['SAINT', 'That is twice now you have come through for me. I keep count. I always keep count.']], 9, 'Lovely photographs. I keep count, Vin. — S');
        else this.text('Okafor', 'When you decide whose side you are on, you have my number. — N.O.', 9);
        break;
      case 'dockside':
        if (f.truck === 'petrov') this.call('PETROV', [['PETROV', 'Wheelman. My nephew counted the rifles. He says thank you.'], ['PETROV', 'I say the Anchor has a stool with your father\'s name on it. Now it has yours.']], 9, 'The Anchor has a stool with your name on it.');
        else if (f.truck === 'okafor') this.call('PETROV', [['PETROV', 'You gave my truck to the police.'], ['PETROV', 'I knew your father. He would be ashamed. I am only disappointed. It is worse.']], 9, 'You gave my truck to the police. I am disappointed.');
        else this.call('PETROV', [['PETROV', 'So. The mechanic\'s son is a thief.'], ['PETROV', 'Good. Thieves I understand.']], 9, 'So. The mechanic\'s son is a thief. Good.');
        break;
      case 'halloran': if (f.raceWon) this.text('Kessler', 'rematch. any time. you got lucky on the bridge.', 10); else this.text('Kessler', 'told you. you brake early. see you around, grandpa.', 10); break;
      case 'glasstower': this.chain('ashes', 5.5); break;
      case 'ashes':
        if (this.trust.petrov > -30) this.call('PETROV', [['PETROV', 'Wheelman. I heard about the diner. Bring your people to the Anchor.'], ['PETROV', 'Nobody shoots at my bar. They tried once, in ninety-four. We still have the boat.']], 8, 'Bring your people to the Rusty Anchor.');
        else this.call('OKAFOR', [['OKAFOR', 'Cross. I have put the reporter somewhere Brandt will not look. The back room of the Rusty Anchor.'], ['OKAFOR', 'Petrov owes me a favour. Do not ask.']], 8, 'Elena is in the back room of the Rusty Anchor.');
        this.text('Elena', 'She\'s out of surgery. Her first words were "did he eat."', 40);
        if (f.jax === 'gone') this.text('Jax', 'we\'re on the bus. she\'s asleep. tell rosa i\'m sorry. tell her i ate.', 70);
        break;
      case 'honor':
        if (f.mayor === 'okafor') this.call('OKAFOR', [['OKAFOR', 'I have your Mayor. He has asked for a lawyer, a blanket, and a list of countries without extradition. In that order.'], ['VINCENT', 'Is he talking?'], ['OKAFOR', 'Cross, he has not stopped.']], 8, 'I have your Mayor. He has not stopped talking.');
        else if (f.mayor === 'petrov') this.call('PETROV', [['PETROV', 'The Mayor is on my boat. He is seasick, and he is singing. Both are very bad.']], 8, 'The Mayor is on my boat. He is singing.');
        this.text('Elena', 'Aldane\'s abduction is all over the scanner. Brandt is calling you a domestic terrorist. Congratulations?', 30); break;
      case 'keeper': this.text('Rosa', 'The nurse let me have the phone. Is he with you. Is he eating. Bring him here so I can hit him.', 12); break;
      default: break;
    }
  }

  // ---------------------------------------------------------------- the cast, out in the world between missions
  // People you know hang around their places when they have nothing for you. Walk up and they talk: a short voiced
  // exchange that changes with the story. Each set plays once, then the last one repeats.
  _castDefs() {
    const h = (x) => this.done.has(x), f = this.flags, T = this.trust;
    return [
      { id: 'jax', poi: POI.jax, fwd: 1.4, side: 3.2, look: 'jax', name: 'Jax', anim: 'kneel', color: 0xff9a3d,
        when: () => h('threads') && f.jax !== 'gone' && !this.available('borrowed') && !this.available('threads'),
        sets: () => h('finale') ? [[['JAX', 'You know what this garage needs? A sign. A real one. With your dad\'s name on it.'], ['VINCENT', 'Paint it the right blue this time.']]]
          : h('ashes') ? [[['JAX', 'I\'m working on the thing. The heavy thing. Don\'t ask what it weighs. I don\'t know what it weighs.'], ['VINCENT', 'Is Rosa talking to you?'], ['JAX', 'She sent soup. With a note. The note said, this is not forgiveness. It is soup.']]]
          : h('borrowed') ? [[['JAX', 'The Brigand is purring. I mean actually purring. I put my ear on the hood and cried a little.'], ['VINCENT', 'Don\'t put your face on my car.']], [['JAX', 'Tony with the hammer came by. I paid him. He looked so disappointed.']]]
          : [[['JAX', 'Izzy says the laptop is eating her alive. She loves it. She hasn\'t blinked since Tuesday.'], ['VINCENT', 'Tell her to blink.']]] },
      { id: 'petrov', poi: POI.anchor, fwd: 2.6, side: -3.4, look: 'petrov', name: 'Petrov', anim: 'smoke', color: 0xb8e06a,
        when: () => h('dockside') && T.petrov > -30 && !this.available('honor') && !this.available('keeper') && !this.available('letters'),
        sets: () => h('keeper') ? [[['PETROV', 'Your brother is a good boy. Too good. It is a family weakness. You have it also, only smaller.']]]
          : h('halloran') ? [[['PETROV', 'I hear you raced on my bridge. It is not my bridge. But I hear it.']], [['PETROV', 'Wheelman. Sit. Drink. A man who does not drink with Petrov is either a policeman or a fish.'], ['VINCENT', 'I\'m driving.'], ['PETROV', 'Fish, then.']]]
          : [[['PETROV', 'Wheelman. Sit. Drink. A man who does not drink with Petrov is either a policeman or a fish.'], ['VINCENT', 'I\'m driving.'], ['PETROV', 'Fish, then.']]] },
      { id: 'rosa', poi: POI.rosa, fwd: 1.8, side: -4.2, look: 'rosa', name: 'Rosa', anim: 'idle', color: 0xffd9a0,
        when: () => (h('welcome') && !h('glasstower')) || h('finale'),
        sets: () => h('finale') ? [[['ROSA', 'The floor is new. The bullet holes I kept. A diner needs a story.']]]
          : h('papertrail') ? [[['ROSA', 'The reporter girl eats like a bird and talks like a parrot. I like her. Don\'t tell her.']], [['ROSA', 'You eat today? Don\'t lie to me. I can see your belt.'], ['VINCENT', 'I ate.'], ['ROSA', 'A cigarette is not food, mijo.']]]
          : [[['ROSA', 'You eat today? Don\'t lie to me. I can see your belt.'], ['VINCENT', 'I ate.'], ['ROSA', 'A cigarette is not food, mijo.']]] },
      { id: 'okafor', poi: POI.cafe, fwd: 1.8, side: 3.4, look: 'okafor', name: 'Okafor', anim: 'phone', color: 0x5a9bff,
        when: () => h('bluewall') && T.okafor >= 0 && !h('keeper') && !this.available('keeper'),
        sets: () => h('honor') && f.mayor === 'okafor' ? [[['OKAFOR', 'The Mayor called me four times last night. He wanted to know if custody has a gym.']]]
          : [[['OKAFOR', 'Cross. I am off duty, which means I am only half a cop. Do not test which half.'], ['VINCENT', 'Coffee any good?'], ['OKAFOR', 'It is terrible. That is why nobody from headquarters comes here.']]] },
    ];
  }
  _castTick() {
    const P = G.player, free = G.mode === 'play' && !G.missions.busy && !P.interior && this.done.has('welcome');
    if (!this.cast) this.cast = this._castDefs().map((d) => ({ ...d, ped: null, mk: null, said: 0, key: '' }));
    for (const d of this.cast) {
      const p = at(d.poi, d.fwd, d.side), near = free && Math.hypot(P.x - p.x, P.z - p.z) < 70 && d.when();
      if (near && !d.ped) {
        d.ped = G.peds.spawn({ x: p.x, z: p.z, yaw: d.poi.faceYaw, look: look(d.look), name: d.name, persist: true, invincible: true, state: 'stand', role: 'story', anim: d.anim, noFlee: true });
        d.ped.idleAnim = d.anim;
        d.mk = G.markers.add({ x: p.x + d.poi.dir.x * 1.2, z: p.z + d.poi.dir.z * 1.2, r: 1.5, color: d.color, style: 'door', when: () => !G.missions.busy && G.mode === 'play' && !!d.ped, prompt: () => `Talk to ${d.name}`, onUse: () => this._castTalk(d) });
      } else if (!near && d.ped && !d.talking) { G.peds.remove(d.ped); G.markers.remove(d.mk); d.ped = null; d.mk = null; }
    }
  }
  _castTalk(d) {
    if (d.talking || G.missions.talking || !d.ped) return;
    const sets = d.sets(), key = sets.map((s) => s[0][1]).join('|'); if (key !== d.key) { d.key = key; d.said = 0; }
    const lines = sets[Math.min(d.said, sets.length - 1)]; d.said++;
    const ped = d.ped, P = G.player; d.talking = true;
    ped.faceTarget = P; ped.stand('talk'); ped.faceTarget = P; if (ped.ch) { ped.ch.lookAt = { x: P.x, y: P.y + 1.7, z: P.z }; ped.ch.gest = 'talk'; }
    G.missions.chat(lines).then(() => { d.talking = false; if (!ped.removed) { ped.stand(d.anim); ped.faceTarget = null; if (ped.ch) { ped.ch.gest = ''; ped.ch.lookAt = null; } } });
  }

  // ---------------------------------------------------------------- game flow
  startMenuScene() {
    const P = G.player; G.mode = 'menu'; G.hud.setVisible(false); G.hud.setCinema(false);
    P.teleport(905, 1010, 0); P.ch.visible = false; P.controlLocked = true; P.godMode = true; G.police.disabled = true;
    G.sky.setTime(20.6); G.sky.setWeather('clear', true, true); G.sky.timeScale = 0;
    let a = rand(0, TAU);
    G.preUpdate = (dt) => { if (G.mode !== 'menu') return; a += dt * 0.022; const r = 560; G.cam.setCine({ x: 880 + Math.cos(a) * r, y: 150 + Math.sin(a * 2.3) * 30, z: 880 + Math.sin(a) * r }, { x: 870, y: 95, z: 860 }, 46); };
    G.menus.showMain();
  }
  _resetWorld() {
    G.preUpdate = null; G.sky.timeScale = 1 / 60; G.sky.locked = false; G.police.disabled = false; G.police.clear();
    const P = G.player; P.controlLocked = false; P.godMode = false; P.ch.visible = true; P.autoMove = null; P.idleAnim = null; G.cam.endCine(); G.hud.setCinema(false);
    this.pending.length = 0; G.missions.flushChat(); G.missions.cps = {};
    if (this.cast) for (const d of this.cast) { if (d.ped && !d.ped.removed) G.peds.remove(d.ped); if (d.mk) G.markers.remove(d.mk); } this.cast = null;
    for (const v of G.vehicles.list.slice()) { if (!v.garage) G.vehicles.removeVehicle(v); } G.peds.clearAmbient(); G.traffic.parked.clear();
  }
  async newGame() {
    this.done.clear(); this.flags = { v: 2 }; this.trust = { saint: 0, okafor: 0, petrov: 0, rosa: 10 };
    G.save.resetState();
    this._resetWorld(); G.hud.fadeNow(1); G.mode = 'play';
    if (G.audio) G.audio.setMusic('off');
    try { if (G.voice && G.voice.preload) G.voice.preload('calls'); } catch (e) { /* optional */ }
    G.missions.start('intro', { quiet: true }); // its onPass (or walking away from a failure) leads into "Welcome Home"
  }
  continueGame() {
    this._resetWorld(); G.hud.fadeNow(1); G.mode = 'play';
    if (G.audio) G.audio.setMusic('off');
    G.save.load(); this._migrate(); G.hud.setVisible(true);
    try { if (G.voice && G.voice.preload) G.voice.preload('calls'); } catch (e) { /* optional */ }
    setTimeout(() => G.hud.fade(0, 1.2), 300);
    G.hud.toast('PORT VALENCIA', G.economy.title() + ' · ' + this.progressPct() + '% complete', '#ffd23d', 4);
    if (!this.done.has('welcome')) G.missions.start('welcome');
  }
  // saves from the nine-mission version of the story: slot the new chapters in behind what was already played
  _migrate() {
    const d = this.done, f = this.flags; if (f.v >= 2) return; f.v = 2;
    if (d.has('papertrail')) d.add('borrowed');
    if (d.has('glasstower')) { d.add('borrowed'); d.add('halloran'); }
    if (d.has('keeper')) { d.add('ashes'); d.add('honor'); d.add('letters'); f.jax = f.jax || 'forgiven'; f.mayor = f.mayor || 'left'; if (!f.ending) d.delete('letters'); }
  }
  quitToMenu() { G.missions.abort(); this.pending.length = 0; if (G.interiors) G.interiors.leave(true); setTimeout(() => { for (const v of G.vehicles.list.slice()) G.vehicles.removeVehicle(v); G.peds.clearAmbient(); this.startMenuScene(); G.hud.fadeNow(0); }, 50); }

  _define() { defineAct1(this); defineAct2(this); defineAct3(this); defineHeists(this); }
}
