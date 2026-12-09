// The story of STATE OF CORRUPTION: a playable prologue, thirteen missions in three acts, branching trust and three endings.
// This file is the spine: progress, unlock order, the brief, mission givers, phone calls, texts and headlines between missions.
// The missions themselves live in story_act1.js, story_act2.js and story_act3.js.
import { G } from '../g.js';
import { POI } from '../world/map.js';
import { clamp, rand, TAU } from '../util.js';
import { People } from './people.js';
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
    this.pending = []; this.reactT = 0; this.extraReq = {}; this.lastDone = null;
    this.people = new People(this);
    this._define(); this._givers(); this._castDefs();
    G.missions.ambient = (dt) => this._ambient(dt);
    G.missions.reclaim = (p) => this.people.reclaim(p); // people you know go back to their places after a mission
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
    if (a('threads')) return 'Jax at Wrench Works (Ironside) was Danny\'s friend. He is usually under somebody\'s car. <b>[J]</b>';
    const l = [];
    if (a('oldfriends')) l.push('Saint Hale wants to see you. His doorman at Club Elysium, on Ocean Drive, is expecting you. <b>[S]</b>');
    if (a('borrowed')) l.push('Jax needs a favour at Wrench Works. He has been on the phone all day. <b>[J]</b>');
    if (a('papertrail')) l.push('Elena Reyes of the Valencia Ledger knew Danny. She smokes on the Ledger steps, in Midtown. <b>[E]</b>');
    if (a('bluewall')) l.push('Detective Okafor takes her coffee outside Dot\'s on Sixth, leaning on a grey unmarked car. <b>[O]</b>');
    if (a('dockside')) l.push('Viktor Petrov holds court at the Rusty Anchor. By day he feeds the gulls out front. <b>[P]</b>');
    if (a('halloran')) l.push('Saint has a wager for you. He is out on the pavement at Club Elysium. <b>[S]</b>');
    if (a('glasstower')) l.push('Elena has a way into Meridian Tower. She is outside Rosa\'s. <b>[E]</b>');
    if (a('ashes')) l.push('Rosa\'s is under attack. <b>[!]</b>');
    if (a('honor')) l.push('Everyone has gone to ground at the Rusty Anchor. Elena is outside, with an idea you will not like. <b>[E]</b>');
    if (a('keeper')) l.push('Hangar Seven, before dawn. Okafor will call; she is outside the Rusty Anchor. <b>[O]</b>');
    if (a('letters')) l.push('Danny is outside the Rusty Anchor, leaning on the Brigand. He is not sleeping either. <b>[D]</b>');
    if (a('reckoning')) l.push('Saint is at his estate in Vista Heights. Drive up to the gate and end it. <b>[!]</b>');
    if (a('crown')) l.push('Petrov\'s crew is waiting down the block from Club Elysium. Take the throne. <b>[!]</b>');
    if (a('daylight')) l.push('Okafor will call. Meet her at the Valencia Ledger before sunrise. <b>[!]</b>');
    return l.length ? l.join('<br>') : 'The city is yours to roam. Buy property, run jobs, find the last ledger pages.';
  }
  // ---- more missions from other files (heists, side stories). Call from a defineX(S) function run by _define():
  //   S.addMission({ id, title, sub, act, kind, run(m, opts), restart(), onPass: () => S.after(id) },
  //                { requires: ['papertrail'] or () => boolean, giver: { poi, glyph, color, who, fwd, side, ...optional } })
  // The mission unlocks when `requires` is met and is counted done by S.after(id). While it is available, the giver is
  // a living person standing in front of `poi` (fwd metres out from the door, side metres along the wall), blipped on
  // the map. Walking up to them or pulling up beside them starts it; nothing glows in the street.
  // Optional giver fields (all of them can be left out):
  //   look      a cast id ('saint', 'izzy', 'kessler', ...) or a look object; by default the cast member called `who`, else a stranger
  //   kind      ped kind for a stranger ('suit', 'hale', 'kozak', 'club', 'worker', ...)
  //   speaker   their subtitle id (JAX, SAINT, ...), used by the stock call-outs and refusals
  //   anim      what they are doing, in one word: 'smoke'|'phone'|'lean'|'kneel'|'sit'|'talk'|'idle' (also prop, gest)
  //   scene     a description in words ('smoking under the dead sign'), kept as a note; or the full scene as an object:
  //             { anim: 'smoke'|'phone'|'lean'|'kneel'|'sit'|'talk'|'idle', gest: 'arms', prop: 'phone'|'cup'|'bag',
  //             yaw (relative to the street, 0 = facing it), car: { type, fwd, side, yaw, color, name } (a parked car they lean on;
  //             the script can take it over with adoptProp), extras: [{ look | kind, fwd, side, yaw, anim, name }] (company),
  //             gulls: { fwd, side, n } }
  //   schedule  their hours: [{ hours: [from, to], ...scene fields, fwd, side }, ...]; the first match wins, the last is the default.
  //             A single word ('night', 'evenings') is kept as a note: givers are always findable, so missions never wait on the clock
  //   greet     [[SPEAKER, 'line'], ...], or (ctx) => lines | null: what they say as they notice Vincent. ctx has hour, night, dawn, morning,
  //             day, evening, hurt, car, cop, brigand, bike, suit, rich, rain, last (the mission he finished last), flags, has(id), trust
  //   callout   (ctx) => lines: shouted when he walks past within about 25 m
  //   refuse    (ctx, 'wanted' | 'fight') => lines: how they wave him off when he turns up hot
  //   prompt    the fallback hint shown right next to them ('Talk to Izzy')
  //   phone     { caller: 'IZZY', lines: [[...]], text } rings him while he drives; the mission starts when the call ends (opts.via = 'phone')
  //   place     { r } no person: arriving within r metres starts it (a hideout, an ambush site)
  //   r, carR   how close is close enough, on foot (8.5) and in a car (15)
  // In run(m), m.giver is set when the mission was started by walking up: { ped, who, look, how: 'foot'|'car', ctx, greet, props, extras }.
  // A script that does nothing special still gets the walk-up: before run() starts, the follow camera blends into a shot of
  // the giver, Vincent walks the last metres, they turn and say their greeting; the letterbox then stays up if run() goes
  // straight into a scene, and eases away if it goes straight into play. Asking for the giver by name (m.ped({ name }),
  // cast(m, id), xcast) hands over the living person, moved to where the script wants them. A script that stages its own
  // walk-up calls storykit's opening(m, person, o) and sets def.ownOpening = true; without m.giver (a retry, a direct
  // start) opening() stages the scene the old way.
  addMission(def, o = {}) {
    const d = G.missions.define(def), req = o.requires;
    this.extraReq[d.id] = typeof req === 'function' ? req : () => (req || []).every((x) => this.done.has(x));
    if (o.giver) { const g = o.giver; this.giver(d.id, g.poi, g.glyph || '?', g.color ?? 0xffd23d, g.who || 'them', g.fwd, g.side, g); }
    return d;
  }
  // a mission giver: `who`, living their life in front of `poi`, with work for Vincent while mission `id` is available
  giver(id, poi, glyph, color, who, fwd = 2.4, side = 0, o = {}) {
    const key = (who || '').toLowerCase(), known = ['rosa', 'jax', 'saint', 'elena', 'okafor', 'petrov', 'danny', 'izzy', 'lang', 'kessler', 'aldane', 'deke'].includes(key);
    const lookId = typeof o.look === 'string' ? o.look : null;
    const speaker = o.speaker || (known ? key.toUpperCase() : lookId ? lookId.toUpperCase() : null);
    const base = { fwd: o.fwd ?? fwd, side: o.side ?? side };
    // the scene can be an object ({ anim, prop, car, ... }) or just a description in words ('smoking under the sign'),
    // with the animation alongside it in o.anim; a schedule is a list of timed scenes, or a word ('night') kept as a note
    const sc0 = { ...base, anim: o.anim || 'idle', ...(o.prop ? { prop: o.prop } : {}), ...(o.gest ? { gest: o.gest } : {}), ...(o.scene && typeof o.scene === 'object' ? o.scene : {}) };
    const scenes = Array.isArray(o.schedule) ? o.schedule.map((s) => ({ ...sc0, ...s })) : o.scenes ? o.scenes : [sc0];
    // a greeting can be lines, or a function of the moment (ctx) returning lines
    const greet = typeof o.greet === 'function' ? o.greet : Array.isArray(o.greet) && o.greet.length ? () => o.greet : null;
    const g = this.people.addGiver(id, { ...o, scene: undefined, schedule: undefined, who, poi, glyph, color, look: o.look || (known ? key : null), speaker, scenes, greet,
      callout: o.callout || ((c) => this._callout(speaker, c)), refuse: o.refuse || ((c, why) => this._refusal(speaker, c, why)) });
    if (o.phone) this.people.addPhone(id, o.phone.caller, o.phone.lines, o.phone);
    return g;
  }
  // ---- who gives what, where, and when they are there
  _givers() {
    const KERB = -Math.PI / 2; // a car parked along the kerb, nose with the traffic (its front is at side -2.2)
    const S = this;
    // Jax, Wrench Works: kneeling at the front wheel of a customer's car by day, on the phone in the shop doorway at night
    const JAX = [
      { hours: [7, 20.5], fwd: 2.35, side: -1.35, yaw: 0, anim: 'kneel', car: { type: 'calder', fwd: 3.7, side: 0, yaw: KERB, color: 0x7a4a2a } },
      { fwd: 0.25, side: 2.2, yaw: 0.35, anim: 'phone', prop: 'phone' },
    ];
    this.giver('threads', POI.jax, 'J', 0xff9a3d, 'Jax', 0, 0, { schedule: JAX });
    this.giver('borrowed', POI.jax, 'J', 0xff9a3d, 'Jax', 0, 0, { scene: { fwd: 0.4, side: 1.5, yaw: 1.2, anim: 'phone', prop: 'phone' },
      greet: (c) => c.last === 'oldfriends' ? [['JAX', 'You drove the Castellan job again? For Saint? I listened on the scanner. I ate a whole sleeve of crackers.']]
        : c.hurt ? [['JAX', 'Whoa. You\'re bleeding, man. I have a first aid kit. It is mostly tape.']]
          : c.night ? [['JAX', 'Nobody calls a mechanic this late with good news. Nobody.']] : null });
    // Saint's doorman at Club Elysium (Saint himself is upstairs, holding court on a white sofa)
    this.giver('oldfriends', POI.elysium, 'S', 0xff5a8a, 'the doorman', 0, 0, { kind: 'hale', speaker: 'GUARD', prompt: 'Talk to the doorman',
      schedule: [
        { hours: [19, 5], fwd: 0.5, side: 1.3, yaw: 0, anim: 'idle', gest: 'arms',
          extras: [0, 1, 2, 3].map((i) => ({ kind: 'club', fwd: 1.4 + i * 0.1, side: -2.2 - i * 0.9, yaw: Math.PI / 2, anim: i % 2 ? 'phone' : 'talk', prop: i % 2 ? 'phone' : null })) },
        { fwd: 0.5, side: 1.3, yaw: 0.2, anim: 'smoke' },
      ],
      callout: () => [['GUARD', 'Hey. Cross. Mister Hale is asking for you. Don\'t make me come over there.']],
      refuse: (c, why) => why === 'wanted' ? [['GUARD', 'Keep walking, pal. Mister Hale doesn\'t see people with sirens attached.']] : [['GUARD', 'Not here. Take it down the block.']] });
    // Saint at the kerb outside the club, three cars idling, Kessler leaning on his
    this.giver('halloran', POI.elysium, 'S', 0xff5a8a, 'Saint', 0, 0, {
      schedule: [
        { hours: [19, 5], fwd: 1.6, side: 2.2, yaw: 0, anim: 'talk', extras: [{ look: 'kessler', name: 'Kessler', fwd: 2.4, side: -2.4, yaw: 0.2, anim: 'lean' }],
          cars: [{ name: 'car', type: 'tempest', fwd: 3.7, side: 8, yaw: KERB, color: 0x2a4a9a }, { name: 'svc', type: 'vireo', fwd: 3.7, side: -9, yaw: KERB, color: 0xf0f0f0 }] },
        { fwd: 0.8, side: 2.6, yaw: 0.4, anim: 'phone', prop: 'phone', extras: [{ look: 'kessler', name: 'Kessler', fwd: 2.4, side: -2.4, yaw: 0.2, anim: 'lean' }],
          cars: [{ name: 'car', type: 'tempest', fwd: 3.7, side: 8, yaw: KERB, color: 0x2a4a9a }, { name: 'svc', type: 'vireo', fwd: 3.7, side: -9, yaw: KERB, color: 0xf0f0f0 }] },
      ],
      greet: (c) => c.hurt ? [['SAINT', 'You are bleeding on my pavement, Vin. Somebody find this man a napkin. A clean one.']]
        : c.flags.truck === 'okafor' ? [['SAINT', 'There he is. The man who gives trucks to policemen. Relax. I am only a little hurt.']]
          : c.day ? [['SAINT', 'Broad daylight, and you walk straight up to me. Prison made you brave or stupid. Both sell.']] : null });
    // Elena Reyes on the Ledger steps: on the phone by day, smoking at night, watching the black car across the street
    const ELENA = (fwd, side, yaw) => [{ hours: [7, 20], fwd, side, yaw, anim: 'phone', prop: 'phone' }, { fwd, side, yaw, anim: 'smoke' }];
    this.giver('papertrail', POI.ledger, 'E', 0x7ad0ff, 'Elena', 0, 0, { schedule: ELENA(1.2, 2.4, 0.5) });
    this.giver('glasstower', POI.rosa, 'E', 0x7ad0ff, 'Elena', 0, 0, { schedule: ELENA(1.0, 3.2, -0.4),
      greet: (c) => c.night ? [['ELENA', 'Nobody in there has slept. Rosa is on her fourth pot. Come and see what Izzy found.']]
        : [['ELENA', 'Izzy cracked it. She has been explaining it to Rosa for an hour. Rosa has been feeding her for an hour.']] });
    this.giver('honor', POI.anchor, 'E', 0x7ad0ff, 'Elena', 0, 0, { schedule: ELENA(1.4, 3.0, 0.5),
      greet: (c) => c.hurt ? [['ELENA', 'You look like the diner. Get inside before Okafor sees you and opens a file.']]
        : [['ELENA', 'Everyone is in the back. Petrov is being charming. It is terrifying.']] });
    // Detective Okafor, leaning on her unmarked car with a coffee
    const OKAFOR = (side) => [{ fwd: 2.45, side: side + 0.7, yaw: Math.PI, anim: 'lean', prop: 'cup', car: { type: 'calder', fwd: 3.7, side, yaw: KERB, color: 0x4a4f58, name: 'unmarked' } }];
    this.giver('bluewall', POI.cafe, 'O', 0x5a9bff, 'Okafor', 0, 0, { scenes: OKAFOR(0),
      greet: (c) => c.hurt ? [['OKAFOR', 'You are bleeding, Cross. I am going to decide that is ketchup. Inside.']]
        : c.cop ? [['OKAFOR', 'You came to meet Internal Affairs in a stolen police car. I am almost impressed. Inside.']]
          : c.night ? [['OKAFOR', 'Cross. Night-shift coffee. It tastes like the inside of a radiator. Inside, the booth at the back.']]
            : [['OKAFOR', 'Cross. I have been on this coffee since six, and you are not improving it. Inside, the booth at the back.']] });
    this.giver('keeper', POI.anchor, 'O', 0x5a9bff, 'Okafor', 0, 0, { scenes: OKAFOR(-6.5),
      greet: (c) => [['OKAFOR', 'Inside. Petrov has drawn the airport on a napkin. It is a very good napkin.']],
      phone: { caller: 'OKAFOR', wait: 40, text: 'Hangar Seven is real. Outside the Rusty Anchor.', lines: [
        ['OKAFOR', 'Cross. The Mayor\'s hangar is real. One jet, fuelled, a flight plan for six in the morning.'],
        ['VINCENT', 'Where are you?'],
        ['OKAFOR', 'Outside the Rusty Anchor, drinking something Petrov swears is coffee. Get here.']] } });
    this.giver('daylight', POI.ledger, '!', 0xff4a3a, 'Okafor', 0, 0, { scenes: [{ fwd: 2.45, side: 3.7, yaw: Math.PI, anim: 'lean', prop: 'cup', car: { type: 'calder', fwd: 3.7, side: 3, yaw: KERB, color: 0x4a4f58, name: 'unmarked' } }],
      phone: { caller: 'OKAFOR', wait: 25, text: 'The Ledger. Before sunrise.', lines: [
        ['OKAFOR', 'Cross. Elena has the presses warm and Danny has the key. I have a building to hold, and four bullets.'],
        ['OKAFOR', 'The Valencia Ledger. Before sunrise. Bring everything you have left.']] } });
    // Viktor Petrov: feeding the gulls on the pavement by day, smoking in the doorway of the Rusty Anchor at night
    const PETROV = [{ hours: [8, 19], fwd: 2.0, side: -5, yaw: 0.3, anim: 'idle', fidget: 'wave', gulls: { fwd: 2.6, side: -4.6, n: 6, r: 2.2 } }, { fwd: 1.0, side: -3.4, yaw: 0.3, anim: 'smoke' }];
    this.giver('dockside', POI.anchor, 'P', 0xb8e06a, 'Petrov', 0, 0, { schedule: PETROV,
      greet: (c) => c.day ? [['PETROV', 'Look at them. Fat, loud, and they take everything that is not nailed down. They remind me of the port authority.']]
        : [['PETROV', 'A man comes to the docks at night, he is a thief or a sailor. You do not walk like a sailor.']] });
    // Danny, outside the Rusty Anchor, leaning on the Brigand
    this.giver('letters', POI.anchor, 'D', 0x9fe38a, 'Danny', 0, 0, { scenes: [{ fwd: 3.4, side: 3.0, yaw: -Math.PI / 2, anim: 'lean', car: { name: 'car', type: 'brigand', fwd: 3.7, side: 0, yaw: KERB, color: 0x1a1a1e } }],
      greet: (c) => c.night || c.dawn ? null : [['DANNY', 'I tried to sleep. I counted your letters instead. I got to three and started again.']] });
    // Petrov's crew, down the block from Club Elysium, waiting for the word
    this.giver('crown', POI.elysium, '!', 0xff4a3a, 'Petrov\'s crew', 0, 0, { kind: 'kozak', speaker: 'KOZAK', prompt: 'Talk to Petrov\'s crew',
      scenes: [{ fwd: 2.3, side: 15, yaw: -0.5, anim: 'smoke', extras: [{ kind: 'kozak', name: 'Kozak', fwd: 1.6, side: 16.4, yaw: -1.2, anim: 'idle', tag: 'crew' }, { kind: 'kozak', name: 'Kozak', fwd: 2.9, side: 16.8, yaw: -2.2, anim: 'phone', prop: 'phone', tag: 'crew' }],
        car: { type: 'mesa', fwd: 3.7, side: 18, yaw: KERB, color: 0x1c2220 } }],
      greet: () => [['KOZAK', 'Wheelman. The old man is on the phone. He wants to hear you say yes.']],
      callout: () => [['KOZAK', 'Wheelman! Here. The old man sent us.']],
      refuse: () => [['KOZAK', 'Police. No. Lose them, wheelman, then we talk.']] });
    // places, not people: the Hale estate gate, and Rosa's when it is burning
    this.giver('reckoning', { front: { x: POI.estate.gate.x, z: POI.estate.gate.z + 16 }, dir: { x: 0, z: 1 }, faceYaw: 0 }, '!', 0xff4a3a, 'the estate', 0, 0, { place: { r: 34 } });
    this.giver('ashes', POI.rosa, '!', 0xff4a3a, 'Rosa\'s', 30, 0, { place: { r: 58 } });
    void S;
    // the same people keep the same hours between missions
    this.SCENES = { jax: JAX, petrov: PETROV, okafor: OKAFOR(0), elenaRosa: ELENA(1.0, 3.2, -0.4) };
    // a text when a mission has been waiting a while
    const N = (id, from, body, t) => this.people.addNudge(id, from, body, t);
    N('threads', 'Jax', 'still holding the thing for you. it is very heavy for something so small. wrench works, ironside.', 200);
    N('oldfriends', 'Unknown number', 'The champagne is getting warm, Vin. So is my patience. Elysium. — S', 260);
    N('borrowed', 'Jax', 'tony with the hammer measured my door today. why would he measure my door. please come by', 300);
    N('papertrail', 'Unknown number', 'Elena Reyes smokes on the Ledger steps most nights. She thinks nobody notices. — a friend of Jax', 240);
    N('bluewall', 'Okafor', 'Dot\'s Coffee, Sixth Street. I am the one by the grey car, pretending not to be a cop. — N.O.', 280);
    N('dockside', 'Petrov', 'Wheelman. The Rusty Anchor. By day I feed the birds, by night the thieves. Come either way.', 280);
    N('halloran', 'Unknown number', 'Ocean Drive, outside the club. Bring your nerve. Leave your brakes. — S', 300);
    N('glasstower', 'Elena', 'Izzy found something. Rosa\'s. She won\'t say it twice, and Rosa won\'t let her leave.', 200);
    N('honor', 'Elena', 'We are all at the Anchor. I have an idea. You will hate it.', 200);
    N('letters', 'Danny', 'can\'t sleep. outside the anchor. if you\'re up.', 160);
    N('crown', 'Petrov', 'My boys are on Ocean Drive. Bored men break things, wheelman.', 160);
    N('reckoning', 'Elena', 'Saint is at the estate in Vista Heights. Whatever you do up there, come back down.', 160);
  }
  // shouted when Vincent walks past someone who has work for him
  _callout(who, c) {
    switch (who) {
      case 'JAX': return [['JAX', 'Vin! Yo! Over here, man!']];
      case 'SAINT': return c.night ? [['SAINT', 'Vincent! You don\'t walk past family. Come here.']] : [['SAINT', 'Vin! Over here. The sun is out, and so am I.']];
      case 'ELENA': return [['ELENA', 'Vincent! Over here. I\'m the one pretending not to be followed.']];
      case 'OKAFOR': return [['OKAFOR', 'Cross. Over here. I am not going to shout twice.']];
      case 'PETROV': return [['PETROV', 'Wheelman! Come. An old man should not have to raise his voice.']];
      case 'DANNY': return [['DANNY', 'Vin. Hey. Over here.']];
      case 'ROSA': return [['ROSA', 'Vincent! Come here and let me look at you.']];
      default: return null;
    }
  }
  // how they wave him off when he turns up wanted, or in the middle of a fight
  _refusal(who, c, why) {
    const w = why === 'wanted';
    switch (who) {
      case 'JAX': return w ? [['JAX', 'Nope. Not with the cops on you, man. Lose them, then come back.']] : [['JAX', 'Is that gunfire? Go and be shot at somewhere else!']];
      case 'SAINT': return w ? [['SAINT', 'Not with half the PVPD on your tail, Vin. Lose them first. I will keep the champagne cold.']] : [['SAINT', 'Finish your argument, Vin. I will wait. I am a very patient man.']];
      case 'ELENA': return w ? [['ELENA', 'Are those sirens yours? Go away. Come back without them.']] : [['ELENA', 'Not now! Get your head down and get out of here!']];
      case 'OKAFOR': return w ? [['OKAFOR', 'Cross. I am a police officer. Do not bring me a pursuit. Lose them.']] : [['OKAFOR', 'Shots fired, and you walk up to a cop. Go. Now.']];
      case 'PETROV': return w ? [['PETROV', 'You bring police to my door? Go. Come back when you are alone.']] : [['PETROV', 'Wheelman, the bullets are following you. Take them for a walk.']];
      case 'DANNY': return [['DANNY', 'Vin, they\'re right behind you. Lose them. I\'ll be here.']];
      case 'ROSA': return [['ROSA', 'Not here! Not in front of my diner! Go, and come back when it\'s quiet.']];
      default: return null;
    }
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
    // people you know, out in front of their places: givers with work, friends between missions
    try { this.people.update(dt); } catch (e) { console.error(e); }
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
    this.done.add(id); this.headline(id); this.lastDone = id;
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
  // People you know hang around their places when they have nothing for you, keeping the same hours as when they do.
  // Walk up and they talk: a short voiced exchange that changes with the story. Each set plays once, then the last repeats.
  _castDefs() {
    const h = (x) => this.done.has(x), f = this.flags, T = this.trust, SC = this.SCENES;
    const add = (d) => this.people.addCast(d);
    const list = [
      { id: 'jax', poi: POI.jax, scenes: SC.jax, look: 'jax', name: 'Jax', color: 0xff9a3d,
        when: () => h('threads') && f.jax !== 'gone' && !this.available('borrowed') && !this.available('threads'),
        sets: () => h('finale') ? [[['JAX', 'You know what this garage needs? A sign. A real one. With your dad\'s name on it.'], ['VINCENT', 'Paint it the right blue this time.']]]
          : h('ashes') ? [[['JAX', 'I\'m working on the thing. The heavy thing. Don\'t ask what it weighs. I don\'t know what it weighs.'], ['VINCENT', 'Is Rosa talking to you?'], ['JAX', 'She sent soup. With a note. The note said, this is not forgiveness. It is soup.']]]
          : h('borrowed') ? [[['JAX', 'The Brigand is purring. I mean actually purring. I put my ear on the hood and cried a little.'], ['VINCENT', 'Don\'t put your face on my car.']], [['JAX', 'Tony with the hammer came by. I paid him. He looked so disappointed.']]]
          : [[['JAX', 'Izzy says the laptop is eating her alive. She loves it. She hasn\'t blinked since Tuesday.'], ['VINCENT', 'Tell her to blink.']]] },
      { id: 'petrov', poi: POI.anchor, scenes: SC.petrov, look: 'petrov', name: 'Petrov', color: 0xb8e06a,
        when: () => h('dockside') && T.petrov > -30 && !this.available('honor') && !this.available('keeper') && !this.available('letters'),
        sets: () => h('keeper') ? [[['PETROV', 'Your brother is a good boy. Too good. It is a family weakness. You have it also, only smaller.']]]
          : h('halloran') ? [[['PETROV', 'I hear you raced on my bridge. It is not my bridge. But I hear it.']], [['PETROV', 'Wheelman. Sit. Drink. A man who does not drink with Petrov is either a policeman or a fish.'], ['VINCENT', 'I\'m driving.'], ['PETROV', 'Fish, then.']]]
          : [[['PETROV', 'Wheelman. Sit. Drink. A man who does not drink with Petrov is either a policeman or a fish.'], ['VINCENT', 'I\'m driving.'], ['PETROV', 'Fish, then.']]] },
      // Rosa: in the doorway with her arms folded while the diner is open, smoking out by the side wall after dark
      { id: 'rosa', poi: POI.rosa, scenes: [{ hours: [6, 21], fwd: 0.4, side: 1.4, yaw: 0, anim: 'idle', gest: 'arms' }, { fwd: 0.6, side: -9.5, yaw: 0.6, anim: 'smoke' }], look: 'rosa', name: 'Rosa', color: 0xffd9a0,
        when: () => (h('welcome') && !h('glasstower')) || h('finale'),
        sets: () => h('finale') ? [[['ROSA', 'The floor is new. The bullet holes I kept. A diner needs a story.']]]
          : h('papertrail') ? [[['ROSA', 'The reporter girl eats like a bird and talks like a parrot. I like her. Don\'t tell her.']], [['ROSA', 'You eat today? Don\'t lie to me. I can see your belt.'], ['VINCENT', 'I ate.'], ['ROSA', 'A cigarette is not food, mijo.']]]
          : [[['ROSA', 'You eat today? Don\'t lie to me. I can see your belt.'], ['VINCENT', 'I ate.'], ['ROSA', 'A cigarette is not food, mijo.']]] },
      { id: 'okafor', poi: POI.cafe, scenes: SC.okafor, look: 'okafor', name: 'Okafor', color: 0x5a9bff,
        when: () => h('bluewall') && T.okafor >= 0 && !h('keeper') && !this.available('keeper'),
        sets: () => h('honor') && f.mayor === 'okafor' ? [[['OKAFOR', 'The Mayor called me four times last night. He wanted to know if custody has a gym.']]]
          : [[['OKAFOR', 'Cross. I am off duty, which means I am only half a cop. Do not test which half.'], ['VINCENT', 'Coffee any good?'], ['OKAFOR', 'It is terrible. That is why nobody from headquarters comes here.']]] },
      // Saint outside his club, between the race and the night his crew hit the diner
      { id: 'saint', poi: POI.elysium, scenes: [{ hours: [19, 5], fwd: 1.6, side: 2.2, yaw: 0, anim: 'talk', extras: [{ kind: 'club', fwd: 2.2, side: 3.4, yaw: -2.2, anim: 'phone', prop: 'phone' }] }, { fwd: 0.8, side: 2.6, yaw: 0.4, anim: 'phone', prop: 'phone' }], look: 'saint', name: 'Saint', color: 0xff5a8a,
        when: () => h('halloran') && !h('ashes') && !this.available('halloran'),
        sets: () => h('glasstower') ? [[['SAINT', 'Whatever Lang told you up in that tower, she rehearsed it. Come and ask me something real.'], ['VINCENT', 'Where were you the night of the Castellan job, Marcus?'], ['SAINT', 'Not that real.']]]
          : [[['SAINT', 'Vin! Twice in one week. People will say we are friends again.'], ['VINCENT', 'Are we?'], ['SAINT', 'People will say all kinds of things.']], [['SAINT', 'Kessler has been practising braking late. He has hit two lampposts. I sent flowers to both.']]] },
      // Elena hiding at Rosa's, the week after the Ledger
      { id: 'elena', poi: POI.rosa, scenes: SC.elenaRosa, look: 'elena', name: 'Elena', color: 0x7ad0ff,
        when: () => h('papertrail') && !h('glasstower') && !this.available('glasstower'),
        sets: () => [[['ELENA', 'Rosa says I can stay as long as I eat. I have gained four pounds and a mother.']], [['ELENA', 'I have filed nothing in a week. My editor thinks I am dead. It is the most relaxed he has been in years.'], ['VINCENT', 'Stay dead a while.']]] },
      // Danny, once he is home: outside the Anchor until it is over, at Rosa's after
      { id: 'danny', poi: POI.anchor, scenes: [{ fwd: 1.4, side: 2.6, yaw: 0.4, anim: 'idle', gest: 'arms' }], look: 'danny', name: 'Danny', color: 0x9fe38a,
        when: () => h('letters') && !h('finale'),
        sets: () => [[['DANNY', 'Petrov taught me a card game. I think I owe him a boat.'], ['VINCENT', 'Don\'t sign anything.']]] },
      { id: 'danny', poi: POI.rosa, scenes: [{ fwd: 1.2, side: 2.8, yaw: -0.3, anim: 'idle' }], look: 'danny', name: 'Danny', color: 0x9fe38a,
        when: () => h('finale') && !this.flags.dannyGone && this.flags.ending !== 'power',
        sets: () => [[['DANNY', 'Rosa made me eat two slices of the pie. One for each year I didn\'t call.'], ['VINCENT', 'It was five years.'], ['DANNY', 'She is pacing herself.']]] },
    ];
    for (const d of list) add(d);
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
    this.people.clear();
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
  // slot: a save slot (save.js); none = the newest save
  continueGame(slot = null) {
    this._resetWorld(); G.hud.fadeNow(1); G.mode = 'play';
    if (G.audio) G.audio.setMusic('off');
    G.save.load(slot); this._migrate(); G.hud.setVisible(true);
    try { if (G.voice && G.voice.preload) G.voice.preload('calls'); } catch (e) { /* optional */ }
    setTimeout(() => G.hud.fade(0, 1.2), 300);
    G.hud.toast('PORT VALENCIA', G.economy.title() + ' · ' + this.progressPct() + '% complete', '#ffd23d', 4);
    if (!this.done.has('welcome')) G.missions.start('welcome');
  }
  // Load Game from the pause menu: stand the running game down, then carry on as Continue does
  loadGame(slot) {
    const P = G.player; G.missions.abort(); this.pending.length = 0; if (G.taxi) G.taxi.reset(); if (G.interiors) G.interiors.leave(true); G.hud.fadeNow(1);
    setTimeout(() => { if (P.vehicle) P.leaveVehicle(true); for (const v of G.vehicles.list.slice()) G.vehicles.removeVehicle(v); G.peds.clearAmbient(); this.continueGame(slot); }, 60);
  }
  // saves from the nine-mission version of the story: slot the new chapters in behind what was already played
  _migrate() {
    const d = this.done, f = this.flags; if (f.v >= 2) return; f.v = 2;
    if (d.has('papertrail')) d.add('borrowed');
    if (d.has('glasstower')) { d.add('borrowed'); d.add('halloran'); }
    if (d.has('keeper')) { d.add('ashes'); d.add('honor'); d.add('letters'); f.jax = f.jax || 'forgiven'; f.mayor = f.mayor || 'left'; if (!f.ending) d.delete('letters'); }
  }
  quitToMenu() { G.missions.abort(); this.pending.length = 0; if (G.interiors) G.interiors.leave(true); setTimeout(() => { for (const v of G.vehicles.list.slice()) G.vehicles.removeVehicle(v); G.peds.clearAmbient(); this.startMenuScene(); G.hud.fadeNow(0); }, 50); }

  _define() {
    defineAct1(this); defineAct2(this); defineAct3(this); defineHeists(this);
    // these scripts stage their own walk-up (storykit opening()); any other mission started by walking up to its giver
    // gets one played for it first: the blend, Vincent's last few steps, the giver noticing him and saying hello
    for (const id of ['threads', 'oldfriends', 'borrowed', 'papertrail', 'bluewall', 'dockside', 'halloran', 'glasstower', 'ashes', 'honor', 'keeper', 'letters', 'reckoning', 'crown', 'daylight']) { const d = G.missions.defs.get(id); if (d) d.ownOpening = true; }
  }
}
