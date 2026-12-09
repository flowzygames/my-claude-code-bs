// Who is on the street: pedestrian archetypes (outfit rules, bodies, walk styles, voices, behaviours), the street
// voices they bark with, where and when each one turns up, and the crowd budget per quality preset.
//
// Everything here is expressed through the character look schema (character.js randomLook) plus a few optional
// fields the current renderer does not draw yet. They are set so a later character system can honour them:
//   look.print     { back, front }  printed logo or pattern ids from pedprops.js LOGOS (drawn today as decal quads)
//   look.lanyard   hex              ID badge on a neck cord (office, Meridian, nurses)
//   look.headphones hex             over-ear headphones
//   look.capBack   true             cap worn backwards
//   look.bareChest true             no top (the shirt colour is the skin colour today)
//   look.skates    true             inline skates instead of shoes
//   look.gait      string           walk style id from STYLES (honoured today through Character.styleFn)
//   look.archetype string           the archetype id, for anything that wants to dress or animate by type
import { G } from '../g.js';
import { POSE } from './character.js';
import { clamp, TAU } from '../util.js';

// ---------------------------------------------------------------------------------------------------------------
// street voices. Each id is cast in tools/voices/cast.json (barkVoices); until a voice is recorded its lines fall
// back to the four original street voices, and then to subtitles.
export const STREET_VOICES = {
  m_young: 'Young man, early 20s: quick, casual, a little cocky',
  m_mid: 'Man in his 40s: tired, dry, working dad',
  m_old: 'Man in his 70s: slow, gravelly, opinionated',
  m_rough: 'Hard-edged street voice, 30s: low, clipped, Narrows',
  m_posh: 'Polished Crown District executive: crisp, clipped, smug',
  m_bro: 'Beach and gym bro, late 20s: loud, laid-back drawl',
  m_nerd: 'Student or tech worker: nasal, fast, anxious',
  m_deep: 'Big calm bass voice: bouncers, security, dock foremen',
  m_boom: 'Theatrical booming voice: street preachers, vendors calling out, buskers',
  f_young: 'Young woman, early 20s: bright, fast, sarcastic',
  f_mid: 'Woman in her 40s: warm, no-nonsense',
  f_old: 'Woman in her 70s: slow, sharp, seen it all',
  f_rough: 'Raspy streetwise woman, 30s: Narrows, smoker',
  f_posh: 'Cool executive woman: precise, unimpressed',
  f_bright: 'Bubbly upbeat woman: tourists, influencers, clubbers',
  f_dry: 'Deadpan woman, 30s: night-shift nurse, grad student',
};
export const MALE_V = ['m_young', 'm_mid', 'm_old', 'm_rough', 'm_posh', 'm_bro', 'm_nerd', 'm_deep', 'm_boom'];
export const FEMALE_V = ['f_young', 'f_mid', 'f_old', 'f_rough', 'f_posh', 'f_bright', 'f_dry'];

// ---------------------------------------------------------------------------------------------------------------
// palettes
const OFFICE = [0xe8eef4, 0xd8e4f0, 0xf4f0e8, 0xc8d8e8, 0xe8d8d8, 0xdcdcd4, 0xb8c8d8];
const SUITS = [0x1c2030, 0x2a2a2e, 0x3a3f4a, 0x141418, 0x4a4a52, 0x2a3448, 0x5a5048];
const DENIM = [0x2a3a5a, 0x34486a, 0x1c2638, 0x4a5a78, 0x2a2a30];
const EARTH = [0x5a4a3a, 0x6a5a4a, 0x4a3a2a, 0x7a6a50, 0x3a3428, 0x8a7a5a];
const DULL = [0x5a5a52, 0x6a5a4a, 0x3a4a3a, 0x4a4a5a, 0x7a6a5a, 0x2a2a2a, 0x5a3a3a];
const BRIGHT = [0xffd23d, 0x3df0ff, 0xff7a5a, 0xf8f8f8, 0x7dff6a, 0xff3d9e, 0xffa83d, 0x6ac8ff];
const PASTEL = [0xf4c8d0, 0xc8e4f4, 0xd8f4c8, 0xf4ecc8, 0xe0d0f4, 0xf8e0c8];
const CLUBW = [0xff3d9e, 0x3df0ff, 0x101014, 0xf8f8f8, 0xc98bff, 0xffd23d, 0xd02040, 0x20d0a0];
const SPORT = [0xe83a3a, 0x2a6ae8, 0x1c1c22, 0xf8f8f8, 0x2ac86a, 0xff8a1a, 0x8a2ae8];
const HIVIS = [0xd8f030, 0xff7a1a];
const SCRUB = [0x3a8a9a, 0x3a5aa8, 0x6a4a9a, 0x2a7a6a, 0x8a3a5a];
const HATS = [0x1c1c22, 0x5a1a1a, 0x2a3a5a, 0xe8e8e8, 0xc83a32, 0x2a5a3a];
const SHOE_DARK = [0x18181a, 0x3a2a1a, 0x101010];
const SNEAK = [0xe8e8e8, 0xf4f4f4, 0x18181a, 0xc83a32, 0x2a4a8a];
const GREYS = [0x8a8a8a, 0xb8b8b8, 0xd8d8d8, 0x9a9a9a];

const pk = (r, a) => a[Math.floor(r() * a.length)];
function casual(l, r) { // a plain everyday outfit
  l.shirt = pk(r, [0xc83a32, 0x2a6a8a, 0x2f8a52, 0xd8a028, 0x7a3a8a, 0xe8e8e8, 0x1c1c22, 0xd86a28, 0x4a5a6a, 0x8a2a4a, 0x3a3a8a, 0xb8b0a0, 0x5a8a8a]);
  l.pants = pk(r, DENIM.concat(EARTH)); l.shoes = pk(r, SNEAK.concat(SHOE_DARK));
}
function oldify(l, r) { l.age = 1; l.hair = pk(r, GREYS); if (!l.female && r() < 0.4) l.hairStyle = 'balding'; if (r() < 0.5) l.glasses = 'clear'; l.height -= 0.03; }
function noSkirt(l) { l.dress = false; l.skirt = 0; }

// ---------------------------------------------------------------------------------------------------------------
// archetypes.
//  base   randomLook kind the outfit starts from          f     chance of a woman (0 = men only)
//  d      weight by district                              t     weight by time band (see band())
//  pl     weight by place: street / beach / board (boardwalk) / pier / park
//  walk   walk speed range (m/s)                          style walk style id (STYLES)
//  vm/vf  voices for men / women                          tmp   temperament weights [timid, normal, nosy, hothead]
//  hold   held props [id, chance] while walking           acts  ambient scenarios they like (pedlife.js)
//  umb    chance of an umbrella in the rain               look  outfit rules
export const ARCH = {
  // ---- Crown District
  office: { base: 'civ', f: 0.5, d: { CROWN: 7, MIDTOWN: 3, AIRPORT: 1, AZURE: 0.5 }, t: [1.6, 1, 2.4, 1, 0.9, 0.15, 0], pl: { street: 1 }, walk: [1.35, 1.7], style: 'brisk', vm: ['m_mid', 'm_young', 'm_nerd'], vf: ['f_mid', 'f_young', 'f_dry'], tmp: [3, 5, 2, 1], hold: [['coffee', 0.3], ['phone', 0.15], ['laptop', 0.15]], acts: ['smoke', 'phone', 'bench', 'chat', 'busstop', 'queue'], umb: 0.75,
    look(l, r) { l.shirt = pk(r, OFFICE); l.pants = pk(r, SUITS); l.shoes = pk(r, SHOE_DARK); l.sleeves = r() < 0.8; l.top = 'shirt'; l.tucked = true; l.jacket = r() < 0.25 ? pk(r, SUITS) : 0; if (l.jacket) l.jacketStyle = 'jacket'; if (!l.female && r() < 0.5) { l.tie = true; } if (l.female && r() < 0.5) { l.skirt = l.pants; } l.lanyard = pk(r, [0x2a4a9a, 0xc83a32, 0x1c1c22]); if (r() < 0.3) l.glasses = 'clear'; l.pack = 0; l.hat = 0; } },
  exec: { base: 'suit', f: 0.4, d: { CROWN: 5, MIDTOWN: 1, AIRPORT: 1.5, VISTA: 0.6 }, t: [1.2, 1, 1.8, 1, 1, 0.3, 0], pl: { street: 1 }, walk: [1.5, 1.85], style: 'power', vm: ['m_posh'], vf: ['f_posh'], tmp: [1, 4, 0, 3], hold: [['briefcase', 0.45], ['phone', 0.3]], acts: ['phone', 'smoke', 'chat'], umb: 0.9,
    look(l, r) { l.shirt = pk(r, SUITS); l.jacket = l.pants = l.shirt; l.tie = !l.female; l.tieColor = pk(r, [0x7a1c1c, 0x1c2a4a, 0x5a4a2a, 0x3a1c3a, 0x101014]); l.watch = 0xc8a850; if (r() < 0.4) l.glasses = 'shades'; if (l.female) { l.skirt = r() < 0.6 ? l.pants : 0; l.hairStyle = pk(r, ['bob', 'bun', 'slick']); } if (r() < 0.3) l.belly = 0.5; l.height += 0.02; } },
  lawyer: { base: 'suit', f: 0.55, d: { CROWN: 3, MIDTOWN: 1.5 }, t: [1.4, 1.2, 1.6, 1, 0.5, 0.1, 0], pl: { street: 1 }, walk: [1.45, 1.8], style: 'brisk', vm: ['m_posh', 'm_mid'], vf: ['f_posh', 'f_mid'], tmp: [1, 5, 1, 2], hold: [['briefcase', 0.7], ['phone', 0.2]], acts: ['phone', 'chat', 'smoke'], umb: 0.9,
    look(l, r) { l.shirt = pk(r, [0x2a2a2e, 0x3a3f4a, 0x4a4038, 0x1c2030]); l.jacket = l.pants = l.shirt; l.tie = !l.female; if (l.female) l.skirt = l.pants; l.glasses = r() < 0.4 ? 'clear' : 0; l.watch = 0xb8b8c0; } },
  courier: { base: 'civ', f: 0.35, d: { CROWN: 3, MIDTOWN: 2.5, NARROWS: 0.6 }, t: [1.2, 1.3, 1.4, 1.2, 0.6, 0.1, 0], pl: { street: 1 }, walk: [1.9, 2.3], style: 'brisk', vm: ['m_young', 'm_rough'], vf: ['f_young', 'f_rough'], tmp: [1, 4, 1, 3], hold: [['phone', 0.3]], acts: ['phone', 'smoke'], umb: 0,
    look(l, r) { l.jacket = pk(r, [0xff7a1a, 0x2ac86a, 0xffd23d, 0x1c1c22]); l.jacketStyle = 'bomber'; l.shirt = 0x1c1c22; l.pants = pk(r, [0x1c1c22, 0x2a2a30]); l.shorts = r() < 0.3; l.shoes = pk(r, SNEAK); l.pack = pk(r, [0x1c1c22, 0xc83a32, 0x2a4a8a]); l.hat = pk(r, HATS); l.hatStyle = 'cap'; l.capBack = r() < 0.5; l.print = { back: 'swift' }; noSkirt(l); } },
  intern: { base: 'civ', f: 0.55, d: { CROWN: 2.5, MIDTOWN: 1.5 }, t: [2, 1.2, 1.6, 1, 0.5, 0, 0], pl: { street: 1 }, walk: [1.6, 2.0], style: 'brisk', vm: ['m_nerd', 'm_young'], vf: ['f_young', 'f_dry'], tmp: [5, 4, 1, 0], hold: [['tray', 0.45], ['coffee', 0.3]], acts: ['phone', 'queue'], umb: 0.5,
    look(l, r) { l.shirt = pk(r, OFFICE.concat(PASTEL)); l.pants = pk(r, [0x3a3a3a, 0x5a4a3a, 0x2a3a5a, 0x8a7a5a]); l.top = 'shirt'; l.sleeves = true; l.lanyard = 0xc83a32; l.pack = r() < 0.4 ? pk(r, [0x2a2a30, 0x1c2a4a]) : 0; l.glasses = r() < 0.35 ? 'clear' : 0; l.height -= 0.01; } },
  techie: { base: 'civ', f: 0.35, d: { CROWN: 2, MIDTOWN: 2, AZURE: 0.4 }, t: [1, 1.2, 1.6, 1.2, 1, 0.4, 0.1], pl: { street: 1 }, walk: [1.2, 1.55], style: 'slouch', vm: ['m_nerd', 'm_young'], vf: ['f_dry', 'f_young'], tmp: [4, 4, 2, 0], hold: [['phone', 0.45], ['coffee', 0.25]], acts: ['phone', 'bench', 'queue'], umb: 0.4,
    look(l, r) { l.jacket = pk(r, [0x2a2a30, 0x4a4e58, 0x1c2a3a, 0x5a5a5a]); l.jacketStyle = 'hoodie'; l.shirt = pk(r, [0x1c1c22, 0x4a4a52]); l.pants = pk(r, DENIM); l.shoes = pk(r, SNEAK); l.lanyard = 0x2a8ad8; l.print = r() < 0.3 ? { front: 'meridian' } : null; l.headphones = r() < 0.4 ? pk(r, [0x1c1c22, 0xe8e8e8]) : 0; l.glasses = r() < 0.4 ? 'clear' : 0; l.pack = r() < 0.5 ? 0x2a2a30 : 0; noSkirt(l); } },
  security: { base: 'civ', f: 0.2, d: { CROWN: 2, MIDTOWN: 1.2, AIRPORT: 1.5, DOCKS: 0.6, IRONSIDE: 0.4, AZURE: 0.6 }, t: [1, 1, 1, 1, 1, 1, 0.8], pl: { street: 1 }, walk: [1.05, 1.3], style: 'swagger', vm: ['m_deep', 'm_rough'], vf: ['f_rough', 'f_mid'], tmp: [0, 4, 1, 3], hold: [], acts: ['guard'], umb: 0.2,
    look(l, r) { l.shirt = pk(r, [0x1c1c22, 0x1c2438]); l.pants = l.shirt; l.top = 'shirt'; l.tucked = true; l.belt = 0x101012; l.sleeves = true; l.shoes = 0x101010; l.boots = true; l.jacket = 0; l.badge = true; l.print = { back: 'security' }; l.bulk = Math.max(l.bulk, 1.08) + 0.05; l.hat = r() < 0.3 ? 0x1c1c22 : 0; l.hatStyle = 'cap'; noSkirt(l); l.hairStyle = l.female ? 'bun' : pk(r, ['buzz', 'short', 'bald']); } },
  // ---- the Narrows
  laborer: { base: 'poor', f: 0.3, d: { NARROWS: 5, IRONSIDE: 2.5, EASTBROOK: 1.5, MIDTOWN: 1, DOCKS: 1 }, t: [2, 1, 1, 1.2, 1.2, 0.5, 0.2], pl: { street: 1 }, walk: [1.2, 1.5], style: 'slouch', vm: ['m_rough', 'm_mid', 'm_young'], vf: ['f_rough', 'f_mid'], tmp: [2, 5, 1, 3], hold: [['grocery', 0.2], ['can', 0.1]], acts: ['smoke', 'chat', 'busstop', 'phone', 'queue', 'stoop'], umb: 0.3,
    look(l, r) { l.shirt = pk(r, DULL); l.pants = pk(r, DENIM.concat(EARTH)); l.shoes = pk(r, SHOE_DARK); l.jacket = r() < 0.55 ? pk(r, [0x3a2a1c, 0x2a3440, 0x5a5a5a, 0x4a3a2a, 0x2a2a2e]) : 0; if (l.jacket) l.jacketStyle = pk(r, ['jacket', 'hoodie', 'coat', 'bomber']); if (r() < 0.4) { l.hat = pk(r, HATS); l.hatStyle = pk(r, ['beanie', 'cap']); } } },
  corner: { base: 'poor', f: 0.15, d: { NARROWS: 2.4, MIDTOWN: 0.5, IRONSIDE: 0.7, EASTBROOK: 0.3 }, t: [0.2, 0.4, 0.6, 1.1, 1.4, 1.6, 1], pl: { street: 1 }, walk: [1.0, 1.3], style: 'swagger', vm: ['m_rough', 'm_young'], vf: ['f_rough'], tmp: [0, 3, 1, 6], hold: [['phone', 0.3], ['can', 0.15]], acts: ['corner', 'smoke', 'chat'], umb: 0,
    look(l, r) { l.jacket = pk(r, [0x1c1c22, 0x2a2a30, 0x5a1a1a, 0x1c2a4a, 0xe8e8e8, 0x2a5a3a]); l.jacketStyle = pk(r, ['hoodie', 'hoodie', 'bomber']); l.shirt = pk(r, [0xe8e8e8, 0x1c1c22, 0xc83a32]); l.pants = pk(r, [0x1c1c22, 0x2a3a5a, 0x4a4a52, 0x5a5a3a]); l.shoes = pk(r, SNEAK); if (r() < 0.6) { l.hat = pk(r, HATS); l.hatStyle = 'cap'; l.capBack = r() < 0.4; } if (r() < 0.4) l.chain = 0xd8b040; if (l.jacketStyle === 'hoodie' && r() < 0.3) { l.hood = true; l.hat = 0; } l.bulk += 0.04; noSkirt(l); } },
  vendor: { base: 'civ', f: 0.4, d: { NARROWS: 2, MIDTOWN: 2, CROWN: 1.5, AZURE: 1.5 }, t: [1, 1.2, 2, 1.4, 1, 0.3, 0], pl: { street: 1, board: 1, pier: 1, park: 1 }, walk: [1.1, 1.35], style: 'normal', vm: ['m_boom', 'm_mid'], vf: ['f_mid', 'f_rough'], tmp: [1, 6, 2, 1], hold: [], acts: ['vend'], umb: 0.2,
    look(l, r) { l.shirt = pk(r, [0xe8e8e8, 0xc83a32, 0xd8a028, 0x2a6a8a]); l.pants = pk(r, DENIM); l.apron = pk(r, [0xf4f0e6, 0xc83a32, 0x2a4a6a]); l.hat = pk(r, [0xe8e8e8, 0xc83a32, 0x1c1c22]); l.hatStyle = 'cap'; l.sleeves = r() < 0.4; if (!l.female && r() < 0.4) l.belly = 0.6; noSkirt(l); } },
  shopper: { base: 'civ', f: 0.65, d: { NARROWS: 2, MIDTOWN: 3, AZURE: 1.5, EASTBROOK: 2, VISTA: 1.5, CROWN: 1 }, t: [0.8, 1.6, 1.6, 1.8, 1, 0.2, 0], pl: { street: 1, board: 0.3 }, walk: [1.1, 1.4], style: 'normal', vm: ['m_mid', 'm_old', 'm_young'], vf: ['f_mid', 'f_old', 'f_young', 'f_bright'], tmp: [3, 4, 3, 1], hold: [['shopbag', 0.6], ['grocery', 0.3]], acts: ['bench', 'chat', 'busstop', 'window', 'phone', 'queue'], umb: 0.8,
    look(l, r) { casual(l, r); if (l.female && r() < 0.35) { l.skirt = pk(r, [0x1c1c22, 0x2a3a5a, 0x5a1a2a, 0x8a7a5a]); } if (r() < 0.35) { l.jacket = pk(r, [0x8a2a4a, 0x2a3440, 0xd8c8a8, 0x5a5a5a]); l.jacketStyle = pk(r, ['coat', 'jacket', 'cardigan']); } if (r() < 0.25) oldify(l, r); } },
  // ---- Azure Beach and the boardwalk
  tourist: { base: 'beach', f: 0.5, d: { AZURE: 5, MIDTOWN: 1.5, CROWN: 1.2, AIRPORT: 2 }, t: [0.6, 1.5, 1.6, 1.8, 1.2, 0.3, 0], pl: { street: 1, board: 2.5, pier: 3, beach: 0.6, park: 1 }, walk: [0.95, 1.25], style: 'stroll', vm: ['m_mid', 'm_bro', 'm_old'], vf: ['f_bright', 'f_mid', 'f_old'], tmp: [3, 3, 4, 0], hold: [['camera', 0.3], ['icecream', 0.15], ['map', 0.12]], acts: ['photo', 'queue', 'bench', 'chat'], umb: 0.6,
    look(l, r) { l.shirt = pk(r, BRIGHT.concat(PASTEL)); l.pants = pk(r, [0xd8c8a0, 0x8a7a5a, 0x2a3a5a, 0xe8e8e8]); l.shorts = r() < 0.75; l.shoes = pk(r, [0xe8e8e8, 0x8a6a4a, 0x2a2a30]); l.sleeves = false; l.hat = r() < 0.6 ? pk(r, [0xf4f0e0, 0xe8e8e8, 0xc83a32, 0x2a6a8a]) : 0; l.hatStyle = 'cap'; l.glasses = r() < 0.6 ? 'shades' : 0; l.pack = r() < 0.35 ? pk(r, [0x2a2a30, 0x8a6a4a, 0xc83a32]) : 0; l.print = r() < 0.4 ? { front: 'iheart' } : null; if (!l.female && r() < 0.35) l.belly = 0.5 + r() * 0.4; if (r() < 0.25) oldify(l, r); noSkirt(l); } },
  jogger: { base: 'civ', f: 0.55, d: { AZURE: 3, VISTA: 3, EASTBROOK: 2, CROWN: 1, MIDTOWN: 1 }, t: [3, 1.2, 0.8, 1, 1.6, 0.2, 0], pl: { street: 1, board: 3, park: 2.5, beach: 0.5 }, walk: [3.0, 3.6], style: 'jog', vm: ['m_young', 'm_bro', 'm_mid'], vf: ['f_young', 'f_bright', 'f_mid'], tmp: [2, 5, 1, 2], hold: [], acts: [], umb: 0, jog: true,
    look(l, r) { l.shirt = pk(r, SPORT); l.pants = pk(r, [0x1c1c22, 0x2a2a30, 0x2a3a5a]); l.shorts = true; l.sleeves = false; l.top = r() < 0.5 ? 'tank' : 0; l.jacket = 0; l.shoes = pk(r, SNEAK); l.headphones = r() < 0.5 ? pk(r, [0x1c1c22, 0xe8e8e8]) : 0; if (r() < 0.3) { l.hat = pk(r, HATS); l.hatStyle = 'cap'; } l.bulk = clamp(l.bulk - 0.05, 0.85, 1.05); l.belly = 0; l.pack = 0; if (l.female) l.hairStyle = 'ponytail'; noSkirt(l); } },
  surfer: { base: 'beach', f: 0.3, d: { AZURE: 4 }, t: [2.5, 1.5, 1, 1.2, 0.8, 0.1, 0], pl: { beach: 3, board: 1.5, street: 0.3 }, walk: [1.1, 1.4], style: 'swagger', vm: ['m_bro', 'm_young'], vf: ['f_young', 'f_bright'], tmp: [1, 6, 1, 2], hold: [['surfboard', 0.85]], acts: ['chat', 'beachsit'], umb: 0,
    look(l, r) { l.bareChest = !l.female && r() < 0.7; l.shirt = l.bareChest ? l.skin : pk(r, [0x1c1c22, 0x2a6a8a, 0x3df0ff, 0xff7a5a]); l.top = l.bareChest ? 'tank' : 'tank'; l.sleeves = false; l.pants = pk(r, [0x2a6a8a, 0xc83a32, 0x1c1c22, 0xffd23d, 0x2ac86a]); l.shorts = true; l.shoes = l.skin; l.jacket = 0; l.hat = 0; l.hair = r() < 0.5 ? pk(r, [0xd0b070, 0xa07a40, 0xe0c890]) : l.hair; l.hairStyle = l.female ? pk(r, ['long', 'ponytail']) : pk(r, ['curly', 'short', 'long']); l.bulk = clamp(l.bulk, 0.95, 1.12); l.belly = 0; l.pack = 0; noSkirt(l); } },
  skater: { base: 'beach', f: 0.55, d: { AZURE: 3 }, t: [1, 1.5, 1.4, 1.8, 1.2, 0.2, 0], pl: { board: 4, pier: 1 }, walk: [3.4, 4.4], style: 'skate', vm: ['m_young', 'm_bro'], vf: ['f_young', 'f_bright'], tmp: [1, 6, 1, 2], hold: [], acts: [], umb: 0, jog: true,
    look(l, r) { l.shirt = pk(r, BRIGHT); l.sleeves = false; l.top = r() < 0.4 ? 'tank' : 0; l.pants = pk(r, [0x1c1c22, 0xe8e8e8, 0x2a6a8a, 0xff3d9e]); l.shorts = true; l.skates = true; l.boots = true; l.shoes = pk(r, [0xe8e8e8, 0xff3d9e, 0x3df0ff, 0x1c1c22]); l.headphones = r() < 0.4 ? 0xe8e8e8 : 0; l.glasses = r() < 0.4 ? 'shades' : 0; l.jacket = 0; l.pack = 0; noSkirt(l); } },
  lifeguard: { base: 'beach', f: 0.4, d: { AZURE: 1.6 }, t: [1, 1.5, 1.5, 1.5, 0.4, 0, 0], pl: { beach: 2 }, walk: [1.2, 1.5], style: 'swagger', vm: ['m_bro', 'm_young'], vf: ['f_young', 'f_dry'], tmp: [0, 6, 0, 3], hold: [['buoy', 0.3]], acts: ['lifeguard'], umb: 0,
    look(l, r) { l.shirt = 0xd83a32; l.top = 'tank'; l.sleeves = false; l.pants = 0xd83a32; l.shorts = true; l.shoes = l.skin; l.jacket = 0; l.glasses = 'shades'; l.hat = r() < 0.4 ? 0xd83a32 : 0; l.hatStyle = 'cap'; l.print = { back: 'lifeguard' }; l.bulk = clamp(l.bulk, 0.98, 1.12); l.belly = 0; l.pack = 0; noSkirt(l); } },
  sunbather: { base: 'beach', f: 0.6, d: { AZURE: 2 }, t: [0.4, 1.5, 2, 1.8, 0.4, 0, 0], pl: { beach: 4 }, walk: [0.9, 1.15], style: 'stroll', vm: ['m_bro', 'm_mid'], vf: ['f_bright', 'f_young', 'f_mid'], tmp: [2, 5, 3, 0], hold: [['drink', 0.3]], acts: ['beachsit'], umb: 0,
    look(l, r) { l.shirt = l.female ? pk(r, BRIGHT) : l.skin; l.bareChest = !l.female; l.top = 'tank'; l.sleeves = false; l.pants = pk(r, BRIGHT); l.shorts = true; l.shoes = l.skin; l.jacket = 0; l.glasses = r() < 0.7 ? 'shades' : 0; l.hat = r() < 0.3 ? 0xf4f0e0 : 0; l.hatStyle = 'cap'; l.pack = 0; noSkirt(l); } },
  gymbro: { base: 'civ', f: 0.2, d: { AZURE: 2, MIDTOWN: 1, VISTA: 0.5 }, t: [1.5, 1, 1, 1.4, 1, 0.3, 0], pl: { street: 1, board: 1.5, beach: 0.6 }, walk: [1.2, 1.45], style: 'swagger', vm: ['m_bro'], vf: ['f_bright', 'f_young'], tmp: [0, 4, 1, 5], hold: [['shaker', 0.4], ['phone', 0.2]], acts: ['chat', 'phone'], umb: 0,
    look(l, r) { l.shirt = pk(r, [0x1c1c22, 0xe8e8e8, 0xc83a32, 0x2a4a8a]); l.top = 'tank'; l.sleeves = false; l.pants = pk(r, [0x1c1c22, 0x4a4a52, 0x2a3a5a]); l.shorts = r() < 0.6; l.shoes = pk(r, SNEAK); l.jacket = 0; l.bulk = l.female ? 1.0 : 1.2 + r() * 0.1; l.belly = 0; l.hat = r() < 0.4 ? pk(r, HATS) : 0; l.hatStyle = 'cap'; l.capBack = true; l.print = r() < 0.3 ? { front: 'redline' } : null; l.pack = 0; noSkirt(l); } },
  influencer: { base: 'club', f: 0.65, d: { AZURE: 2.5, CROWN: 1.2, MIDTOWN: 1.5 }, t: [0.4, 1.2, 1.4, 1.6, 1.6, 0.6, 0], pl: { street: 1, board: 1.5, pier: 2 }, walk: [0.9, 1.2], style: 'stroll', vm: ['m_young', 'm_bro'], vf: ['f_bright', 'f_young'], tmp: [0, 4, 6, 1], hold: [['selfie', 0.85]], acts: ['vlog', 'photo'], umb: 0.6,
    look(l, r) { l.shirt = pk(r, CLUBW.concat(PASTEL)); l.pants = pk(r, [0xe8e8e8, 0x1c1c22, 0xf4c8d0, 0xd8c8a0]); l.glasses = r() < 0.7 ? 'shades' : 0; l.shoes = pk(r, SNEAK); l.jacket = r() < 0.3 ? pk(r, [0xf4f0e0, 0xd8c8a8, 0x1c1c22]) : 0; if (l.jacket) l.jacketStyle = 'jacket'; if (r() < 0.35) { l.hat = pk(r, [0xf4f0e0, 0x1c1c22]); l.hatStyle = 'cap'; } } },
  fisher: { base: 'poor', f: 0.15, d: { AZURE: 1, DOCKS: 1 }, t: [3, 1.5, 1, 1, 1, 0.4, 0.4], pl: { pier: 4 }, walk: [0.9, 1.15], style: 'shuffle', vm: ['m_old', 'm_rough'], vf: ['f_old'], tmp: [2, 6, 1, 1], hold: [['rod', 0.9]], acts: ['fish'], umb: 0.3,
    look(l, r) { oldify(l, r); l.shirt = pk(r, [0x8a7a5a, 0x5a6a4a, 0x3a4a5a]); l.vest = pk(r, [0x5a6a4a, 0x8a7a5a]); l.pants = pk(r, EARTH); l.hat = pk(r, [0x5a6a4a, 0xd8c8a0, 0x2a3a5a]); l.hatStyle = r() < 0.5 ? 'cap' : 'flat'; l.boots = true; noSkirt(l); } },
  // ---- Docks and Ironside
  docker: { base: 'worker', f: 0.12, d: { DOCKS: 6, IRONSIDE: 3 }, t: [3, 1.5, 1.4, 1.2, 0.8, 0.5, 0.4], pl: { street: 1 }, walk: [1.2, 1.5], style: 'heavy', vm: ['m_rough', 'm_deep', 'm_mid'], vf: ['f_rough'], tmp: [0, 5, 1, 4], hold: [['coffee', 0.2], ['lunchbox', 0.2]], acts: ['smoke', 'chat', 'crew'], umb: 0.1,
    look(l, r) { l.shirt = pk(r, [0x4a5a6a, 0x3a3a3a, 0x5a4a3a, 0x8a3a2a]); l.vest = pk(r, HIVIS); l.label = 0xe0e0d8; l.pants = pk(r, [0x2a3a5a, 0x3a3428, 0x4a4a3a]); l.hat = pk(r, [0xf0d028, 0xe8e8e8, 0xff7a1a, 0x2a6ad8]); l.hatStyle = 'hardhat'; l.boots = true; l.gloves = r() < 0.6 ? pk(r, [0x8a7a4a, 0x5a5a5a]) : 0; l.print = { back: 'port' }; l.bulk += 0.06; if (r() < 0.3) l.belly = 0.6; noSkirt(l); } },
  foreman: { base: 'worker', f: 0.2, d: { DOCKS: 2, IRONSIDE: 1.5 }, t: [2.5, 1.5, 1.2, 1, 0.5, 0.2, 0.1], pl: { street: 1 }, walk: [1.2, 1.45], style: 'heavy', vm: ['m_deep', 'm_mid'], vf: ['f_mid', 'f_rough'], tmp: [0, 6, 1, 3], hold: [['clipboard', 0.7], ['radio', 0.2]], acts: ['crew', 'phone'], umb: 0.3,
    look(l, r) { l.shirt = pk(r, [0xe8e8e8, 0x8ab0d8, 0x4a5a6a]); l.top = 'shirt'; l.vest = HIVIS[0]; l.label = 0xe0e0d8; l.pants = pk(r, [0x2a3a5a, 0x4a4a3a, 0x5a4a3a]); l.hat = 0xf4f4f4; l.hatStyle = 'hardhat'; l.boots = true; l.belly = r() < 0.5 ? 0.7 : 0; if (r() < 0.4) l.glasses = 'clear'; l.print = { back: 'port' }; noSkirt(l); } },
  trucker: { base: 'worker', f: 0.1, d: { DOCKS: 1.5, IRONSIDE: 2, EASTBROOK: 0.5 }, t: [2, 1.2, 1.4, 1, 1, 0.8, 0.6], pl: { street: 1 }, walk: [1.0, 1.3], style: 'heavy', vm: ['m_mid', 'm_old', 'm_rough'], vf: ['f_rough'], tmp: [0, 6, 1, 3], hold: [['coffee', 0.4], ['can', 0.15]], acts: ['smoke', 'chat', 'phone'], umb: 0.1,
    look(l, r) { l.shirt = pk(r, [0x8a2a2a, 0x2a4a6a, 0x3a5a3a, 0x5a4a3a]); l.top = 'shirt'; l.jacket = r() < 0.4 ? pk(r, [0x3a2a1c, 0x2a3440]) : 0; l.jacketStyle = 'jacket'; l.pants = pk(r, DENIM); l.hat = pk(r, [0xc83a32, 0x2a3a5a, 0xe8e8e8, 0x2a5a3a]); l.hatStyle = 'cap'; l.belly = 0.6 + r() * 0.4; l.bulk += 0.08; l.boots = true; l.beard = pk(r, ['full', 'stubble', 'moustache']); noSkirt(l); l.hairStyle = pk(r, ['short', 'balding', 'buzz']); } },
  sailor: { base: 'worker', f: 0.1, d: { DOCKS: 2, AZURE: 0.3 }, t: [1.5, 1, 1, 1.4, 1.6, 1, 0.5], pl: { street: 1, pier: 1 }, walk: [1.15, 1.4], style: 'heavy', vm: ['m_rough', 'm_deep'], vf: ['f_rough'], tmp: [0, 5, 1, 4], hold: [['can', 0.2]], acts: ['smoke', 'chat'], umb: 0,
    look(l, r) { l.shirt = pk(r, [0xe8e8e8, 0x1c2438, 0x2a2a30]); l.jacket = pk(r, [0x1c2438, 0x2a2a30]); l.jacketStyle = 'coat'; l.pants = pk(r, [0x1c2438, 0x2a2a30]); l.hat = pk(r, [0x1c2438, 0x2a2a30, 0x5a1a1a]); l.hatStyle = 'beanie'; l.boots = true; l.beard = pk(r, ['full', 'stubble', 'full']); noSkirt(l); } },
  mechanic: { base: 'worker', f: 0.15, d: { IRONSIDE: 2.5, NARROWS: 1.5, EASTBROOK: 1, MIDTOWN: 0.5 }, t: [1.5, 1.4, 1.4, 1.4, 0.8, 0.2, 0], pl: { street: 1 }, walk: [1.15, 1.4], style: 'slouch', vm: ['m_rough', 'm_mid', 'm_young'], vf: ['f_rough'], tmp: [1, 5, 1, 3], hold: [['wrench', 0.4], ['rag', 0.2]], acts: ['smoke', 'lean', 'chat'], umb: 0,
    look(l, r) { const c = pk(r, [0x2a3a5a, 0x4a5a4a, 0x5a4a3a, 0x8a5a2a, 0x3a3a3a]); l.shirt = c; l.pants = c; l.top = 'shirt'; l.tucked = true; l.belt = 0x1c1c1c; l.sleeves = r() < 0.6; l.jacket = 0; l.gloves = r() < 0.3 ? 0x2a2a2a : 0; l.boots = true; l.hat = r() < 0.5 ? pk(r, HATS) : 0; l.hatStyle = 'cap'; l.capBack = r() < 0.4; l.print = { back: 'wrench' }; noSkirt(l); } },
  // ---- the club district at night
  clubber: { base: 'club', f: 0.55, d: { AZURE: 4, MIDTOWN: 1, CROWN: 0.6 }, t: [0, 0, 0.1, 0.3, 1.5, 4, 2.5], pl: { street: 1, board: 0.6 }, walk: [1.0, 1.35], style: 'swagger', vm: ['m_young', 'm_bro'], vf: ['f_bright', 'f_young'], tmp: [1, 4, 3, 3], hold: [['phone', 0.3], ['drink', 0.2]], acts: ['clubq', 'smoke', 'chat', 'phone'], umb: 0.3,
    look(l, r) { l.shirt = pk(r, CLUBW); l.pants = pk(r, [0x101014, 0x2a2a3a, 0xe8e8e8, 0x3a1a3a]); l.shoes = pk(r, [0x101014, 0xe8e8e8, 0xd02040]); if (l.female && r() < 0.6) { l.dress = true; l.sleeves = false; l.skirtLen = 0.75; } else if (r() < 0.4) { l.jacket = pk(r, [0x101014, 0x3a1a3a, 0xf8f8f8]); l.jacketStyle = 'jacket'; } if (r() < 0.3) l.chain = 0xd8b040; if (r() < 0.3) l.glasses = 'shades'; l.lips = l.female ? pk(r, [0xd02040, 0xa83a3a, 0x8a2a5a]) : 0; l.pack = 0; } },
  bouncer: { base: 'civ', f: 0.05, d: { AZURE: 1.2 }, t: [0, 0, 0, 0.2, 1, 2, 1.5], pl: { street: 1 }, walk: [1.0, 1.2], style: 'swagger', vm: ['m_deep'], vf: ['f_rough'], tmp: [0, 3, 0, 7], hold: [], acts: ['bouncer'], umb: 0,
    look(l, r) { l.shirt = 0x101014; l.jacket = 0x101014; l.jacketStyle = 'jacket'; l.pants = 0x101014; l.shoes = 0x101010; l.bulk = 1.28 + r() * 0.1; l.height += 0.04; l.hairStyle = pk(r, ['bald', 'buzz']); l.bald = l.hairStyle === 'bald'; l.glasses = r() < 0.4 ? 'shades' : 0; l.beard = pk(r, [0, 'goatee', 'full']); l.print = { back: 'staff' }; noSkirt(l); } },
  hitch: { base: 'civ', f: 0.35, d: { AZURE: 2, CROWN: 1.2, MIDTOWN: 1.2, AIRPORT: 2 }, t: [0.6, 0.6, 0.8, 1, 1.8, 2.5, 1.5], pl: { street: 1 }, walk: [1.1, 1.35], style: 'slouch', vm: ['m_mid', 'm_rough', 'm_young'], vf: ['f_mid', 'f_rough'], tmp: [2, 6, 1, 1], hold: [['phone', 0.6]], acts: ['rideshare'], umb: 0.4,
    look(l, r) { casual(l, r); l.shirt = pk(r, [0x8a2ad8, 0x1c1c22, 0x4a4a52]); l.print = { front: 'hitch', back: 'hitch' }; l.hat = r() < 0.4 ? 0x8a2ad8 : 0; l.hatStyle = 'cap'; noSkirt(l); } },
  // ---- Vista Heights and Eastbrook
  dogwalker: { base: 'civ', f: 0.6, d: { VISTA: 4, EASTBROOK: 4, AZURE: 1, MIDTOWN: 0.8, CROWN: 0.4 }, t: [3, 1.4, 1, 1.6, 2, 0.5, 0.1], pl: { street: 1, park: 3, board: 1 }, walk: [1.0, 1.3], style: 'normal', vm: ['m_mid', 'm_old', 'm_young'], vf: ['f_mid', 'f_old', 'f_young', 'f_posh'], tmp: [3, 5, 2, 0], hold: [], acts: ['dogwalk'], umb: 0.8, dog: 1,
    look(l, r) { casual(l, r); if (r() < 0.4) { l.jacket = pk(r, [0x2a5a3a, 0x8a2a2a, 0x2a3440, 0xd8c8a8]); l.jacketStyle = pk(r, ['jacket', 'hoodie', 'coat']); } if (r() < 0.3) oldify(l, r); if (r() < 0.3) { l.hat = pk(r, HATS); l.hatStyle = pk(r, ['cap', 'beanie']); } noSkirt(l); } },
  gardener: { base: 'worker', f: 0.25, d: { VISTA: 3, EASTBROOK: 2, CROWN: 0.3 }, t: [2.5, 2, 1, 1.5, 0.2, 0, 0], pl: { street: 1, park: 2 }, walk: [1.0, 1.25], style: 'heavy', vm: ['m_mid', 'm_old'], vf: ['f_mid'], tmp: [2, 6, 1, 1], hold: [['rake', 0.5]], acts: ['garden'], umb: 0,
    look(l, r) { const c = pk(r, [0x3a5a3a, 0x4a6a3a, 0x5a5a3a]); l.shirt = c; l.pants = c; l.top = 'shirt'; l.tucked = true; l.gloves = 0x8a7a4a; l.boots = true; l.hat = pk(r, [0xd8c8a0, 0x3a5a3a, 0xe8e8e8]); l.hatStyle = 'cap'; l.print = { back: 'greenway' }; noSkirt(l); } },
  retiree: { base: 'civ', f: 0.55, d: { VISTA: 3, EASTBROOK: 3, MIDTOWN: 1.5, NARROWS: 1.5, AZURE: 1.2 }, t: [2, 2, 1.6, 1.4, 0.4, 0, 0], pl: { street: 1, park: 2, board: 1.5, pier: 1 }, walk: [0.7, 0.95], style: 'shuffle', vm: ['m_old'], vf: ['f_old'], tmp: [4, 3, 4, 1], hold: [['cane', 0.25], ['grocery', 0.2], ['newspaper', 0.15]], acts: ['bench', 'chat', 'pigeons', 'busstop'], umb: 0.9,
    look(l, r) { casual(l, r); oldify(l, r); l.age = 1; l.hair = pk(r, GREYS); l.jacket = r() < 0.6 ? pk(r, [0xd8c8a8, 0x8a7a5a, 0x5a6a7a, 0x8a2a4a, 0x2a3a2a]) : 0; l.jacketStyle = pk(r, ['cardigan', 'coat', 'jacket']); l.pants = pk(r, [0x8a7a5a, 0x5a5a5a, 0x2a2a30, 0xd8c8a0]); l.shoes = pk(r, [0x3a2a1a, 0xe8e8e8, 0x18181a]); if (!l.female && r() < 0.5) { l.hat = pk(r, [0xd8c8a0, 0x3a3a3a, 0x5a4a3a]); l.hatStyle = 'flat'; } if (r() < 0.4) l.belly = 0.5; l.glasses = r() < 0.7 ? 'clear' : 0; l.height -= 0.02; if (l.female && r() < 0.5) l.skirt = pk(r, [0x5a4a3a, 0x2a3a5a, 0x5a1a2a]); } },
  yogi: { base: 'civ', f: 0.85, d: { VISTA: 1.5, AZURE: 1.5, EASTBROOK: 1, MIDTOWN: 0.8 }, t: [2.5, 1.5, 1, 1.4, 1, 0.1, 0], pl: { street: 1, park: 1.5, board: 1 }, walk: [1.1, 1.4], style: 'normal', vm: ['m_young'], vf: ['f_young', 'f_bright', 'f_posh'], tmp: [2, 5, 2, 1], hold: [['mat', 0.75], ['coffee', 0.2]], acts: ['bench', 'chat', 'phone'], umb: 0.6,
    look(l, r) { l.shirt = pk(r, PASTEL.concat([0x1c1c22])); l.top = 'tank'; l.sleeves = false; l.pants = pk(r, [0x1c1c22, 0x3a3a5a, 0x5a3a5a]); l.shoes = pk(r, SNEAK); l.jacket = 0; l.hairStyle = l.female ? pk(r, ['bun', 'ponytail']) : 'bun'; l.bulk = clamp(l.bulk - 0.06, 0.85, 1.0); l.belly = 0; l.pack = 0; noSkirt(l); } },
  // ---- everywhere
  homeless: { base: 'poor', f: 0.25, d: { NARROWS: 3, MIDTOWN: 1.5, IRONSIDE: 1.5, CROWN: 0.6, AZURE: 0.6, DOCKS: 0.5 }, t: [1, 1, 1, 1, 1, 1, 1], pl: { street: 1, park: 1.5, board: 0.4 }, walk: [0.6, 0.85], style: 'shuffle', vm: ['m_old', 'm_rough'], vf: ['f_rough', 'f_old'], tmp: [3, 3, 1, 3], hold: [['cart', 0.5], ['bottle', 0.2]], acts: ['homeless', 'bench'], umb: 0, limp: 0.35,
    look(l, r) { l.shirt = pk(r, DULL); l.pants = pk(r, [0x3a3428, 0x2a2a2e, 0x4a4a3a]); l.jacket = pk(r, [0x4a3a2a, 0x3a3a32, 0x2a2a2e, 0x5a4a3a]); l.jacketStyle = 'coat'; l.hat = r() < 0.7 ? pk(r, [0x3a2a2a, 0x2a3a2a, 0x4a4a4a, 0x5a1a1a]) : 0; l.hatStyle = 'beanie'; if (!l.female) l.beard = pk(r, ['full', 'full', 'stubble']); l.shoes = pk(r, [0x3a2a1a, 0x2a2a2a]); if (r() < 0.4) oldify(l, r); l.gloves = r() < 0.4 ? 0x3a3a32 : 0; noSkirt(l); l.lips = 0; } },
  busker: { base: 'civ', f: 0.35, d: { MIDTOWN: 2, CROWN: 1.2, AZURE: 1.2, NARROWS: 1 }, t: [0.3, 1.2, 2, 2, 1.6, 0.4, 0], pl: { street: 1, board: 1.5, pier: 1.5, park: 1 }, walk: [1.0, 1.25], style: 'stroll', vm: ['m_young', 'm_boom', 'm_old'], vf: ['f_young', 'f_rough'], tmp: [1, 6, 1, 1], hold: [['guitar', 0.9]], acts: ['busk'], umb: 0.3,
    look(l, r) { casual(l, r); l.jacket = r() < 0.5 ? pk(r, [0x3a2a1c, 0x2a2a30, 0x5a1a1a, 0x2a3a5a]) : 0; l.jacketStyle = pk(r, ['jacket', 'bomber', 'vest']); if (r() < 0.5) { l.hat = pk(r, [0x3a2a1c, 0x1c1c22, 0x5a1a1a]); l.hatStyle = pk(r, ['beanie', 'flat']); } if (!l.female && r() < 0.6) l.beard = pk(r, ['full', 'stubble', 'goatee']); noSkirt(l); } },
  preacher: { base: 'suit', f: 0.25, d: { MIDTOWN: 1.5, NARROWS: 1.2, CROWN: 1, AZURE: 0.4 }, t: [0.5, 1.5, 2, 1.6, 0.8, 0.2, 0], pl: { street: 1, park: 1, board: 0.5 }, walk: [1.0, 1.2], style: 'power', vm: ['m_boom', 'm_old'], vf: ['f_mid', 'f_old'], tmp: [0, 6, 1, 3], hold: [['sign', 0.8]], acts: ['preach'], umb: 0.5,
    look(l, r) { l.shirt = pk(r, [0xe8e8e8, 0x1c1c22]); l.jacket = pk(r, [0x2a2a30, 0x4a3a2a, 0x5a1a1a, 0x1c2438]); l.jacketStyle = 'suit'; l.pants = l.jacket; l.tie = r() < 0.5; if (r() < 0.5) oldify(l, r); l.glasses = r() < 0.4 ? 'clear' : 0; noSkirt(l); } },
  cook: { base: 'civ', f: 0.35, d: { MIDTOWN: 1.6, CROWN: 1.4, NARROWS: 1.2, AZURE: 1.2, IRONSIDE: 0.6, DOCKS: 0.5 }, t: [0.4, 1.2, 2.5, 1.2, 1.2, 0.4, 0], pl: { street: 1, pier: 1, board: 1 }, walk: [1.0, 1.3], style: 'heavy', vm: ['m_mid', 'm_rough', 'm_boom'], vf: ['f_mid', 'f_rough'], tmp: [1, 6, 1, 2], hold: [], acts: ['vend', 'smoke'], umb: 0,
    look(l, r) { l.shirt = 0xf0f0ec; l.sleeves = r() < 0.5; l.pants = pk(r, [0x1c1c22, 0x3a3a3a, 0x5a5a5a]); l.apron = pk(r, [0xf4f0e6, 0x1c1c22, 0xc83a32]); l.hat = pk(r, [0xf4f4f0, 0x1c1c22, 0xc83a32]); l.hatStyle = r() < 0.5 ? 'beanie' : 'cap'; l.belly = r() < 0.5 ? 0.7 : 0; l.print = { back: 'eatwell' }; noSkirt(l); } },
  chef: { base: 'civ', f: 0.3, d: { MIDTOWN: 1.4, CROWN: 1.4, AZURE: 1.2, NARROWS: 1 }, t: [0.3, 1, 1.4, 1.6, 2, 1, 0.2], pl: { street: 1 }, walk: [1.1, 1.35], style: 'slouch', vm: ['m_rough', 'm_mid'], vf: ['f_rough', 'f_dry'], tmp: [0, 4, 1, 4], hold: [], acts: ['smoke'], umb: 0,
    look(l, r) { l.shirt = 0xf4f4f0; l.top = 'shirt'; l.sleeves = true; l.pants = pk(r, [0x2a2a2e, 0x4a4a4a]); l.apron = pk(r, [0xf4f0e6, 0x2a2a30]); l.hat = r() < 0.6 ? 0xf4f4f0 : 0; l.hatStyle = 'beanie'; l.shoes = 0x18181a; if (!l.female && r() < 0.5) l.beard = pk(r, ['stubble', 'full']); noSkirt(l); } },
  construction: { base: 'worker', f: 0.1, d: { MIDTOWN: 1.6, CROWN: 1.6, NARROWS: 1.2, IRONSIDE: 1.2, EASTBROOK: 0.5 }, t: [2.5, 1.6, 1.6, 1.4, 0.3, 0, 0], pl: { street: 1 }, walk: [1.15, 1.45], style: 'heavy', vm: ['m_rough', 'm_young', 'm_deep'], vf: ['f_rough'], tmp: [0, 5, 1, 4], hold: [['lunchbox', 0.2], ['coffee', 0.2]], acts: ['crew', 'smoke'], umb: 0,
    look(l, r) { l.shirt = pk(r, [0x4a5a6a, 0x8a3a2a, 0xe8e8e8, 0x5a5a3a]); l.vest = pk(r, HIVIS); l.label = 0xe0e0d8; l.pants = pk(r, [0x2a3a5a, 0x5a4a3a, 0x3a3a32]); l.hat = pk(r, [0xf0d028, 0xff7a1a, 0xe8e8e8]); l.hatStyle = 'hardhat'; l.boots = true; l.gloves = r() < 0.5 ? 0x8a7a4a : 0; l.print = { back: 'meridianbuild' }; if (r() < 0.3) l.belly = 0.6; noSkirt(l); } },
  paramedic: { base: 'medic', f: 0.45, d: { MIDTOWN: 1, CROWN: 0.6, NARROWS: 0.8, EASTBROOK: 0.6, AZURE: 0.4 }, t: [1, 1, 1, 1, 1, 1, 1], pl: { street: 1 }, walk: [1.3, 1.6], style: 'brisk', vm: ['m_mid', 'm_deep'], vf: ['f_dry', 'f_mid'], tmp: [0, 6, 1, 2], hold: [['coffee', 0.5]], acts: ['smoke', 'chat', 'queue'], umb: 0.3,
    look(l, r) { l.shirt = 0x2a3a5a; l.pants = 0x1c2438; l.top = 'shirt'; l.tucked = true; l.belt = 0x101012; l.sleeves = r() < 0.5; l.boots = true; l.jacket = 0; l.gloves = 0; l.print = { back: 'ems', front: 'emsc' }; l.badge = true; noSkirt(l); l.hairStyle = l.female ? pk(r, ['bun', 'ponytail']) : pk(r, ['buzz', 'short']); } },
  nurse: { base: 'medic', f: 0.7, d: { MIDTOWN: 1.4, NARROWS: 1, EASTBROOK: 1, CROWN: 0.4 }, t: [1.6, 1, 1.2, 1, 1.5, 1, 0.6], pl: { street: 1 }, walk: [1.2, 1.5], style: 'brisk', vm: ['m_mid', 'm_young'], vf: ['f_dry', 'f_mid', 'f_young'], tmp: [1, 6, 2, 1], hold: [['coffee', 0.4], ['phone', 0.2]], acts: ['smoke', 'chat', 'busstop', 'queue'], umb: 0.6,
    look(l, r) { const c = pk(r, SCRUB); l.shirt = c; l.pants = c; l.sleeves = false; l.top = 0; l.tucked = false; l.jacket = r() < 0.25 ? 0xe8e8e8 : 0; l.jacketStyle = 'cardigan'; l.shoes = pk(r, [0xe8e8e8, 0x2a2a30, 0x3a8a9a]); l.lanyard = 0x2a8ad8; l.scrubs = true; l.gloves = 0; noSkirt(l); l.hairStyle = l.female ? pk(r, ['bun', 'ponytail', 'bob']) : pk(r, ['short', 'buzz']); } },
  delivery: { base: 'civ', f: 0.3, d: { MIDTOWN: 2, CROWN: 1.5, NARROWS: 1.5, AZURE: 1.2, EASTBROOK: 1, VISTA: 0.8 }, t: [0.5, 1, 2, 1.2, 2.2, 1.4, 0.4], pl: { street: 1 }, walk: [1.7, 2.1], style: 'brisk', vm: ['m_young', 'm_rough', 'm_nerd'], vf: ['f_young', 'f_rough'], tmp: [1, 5, 1, 3], hold: [['phone', 0.5]], acts: ['phone', 'smoke'], umb: 0, foodbag: 1,
    look(l, r) { l.jacket = pk(r, [0xff7a1a, 0x2ac86a, 0x1c1c22]); l.jacketStyle = 'bomber'; l.shirt = 0x1c1c22; l.pants = pk(r, [0x1c1c22, 0x2a3a5a]); l.shoes = pk(r, SNEAK); l.hat = r() < 0.5 ? 0x1c1c22 : 0; l.hatStyle = 'beanie'; l.print = { back: 'dashr' }; noSkirt(l); } },
  student: { base: 'civ', f: 0.5, d: { MIDTOWN: 2, EASTBROOK: 1.5, NARROWS: 1.2, AZURE: 1, CROWN: 0.8, VISTA: 0.8 }, t: [2, 1.4, 1.4, 2, 1.4, 0.8, 0.2], pl: { street: 1, park: 1.5, board: 1 }, walk: [1.2, 1.55], style: 'slouch', vm: ['m_nerd', 'm_young'], vf: ['f_young', 'f_dry', 'f_bright'], tmp: [3, 4, 3, 1], hold: [['phone', 0.45], ['coffee', 0.15], ['book', 0.15]], acts: ['bench', 'chat', 'busstop', 'phone', 'queue'], umb: 0.4,
    look(l, r) { casual(l, r); l.pack = pk(r, [0x2a2a30, 0x4a1a1a, 0x1c2a4a, 0x3a4a2a, 0xc83a32, 0x8a2ad8]); if (r() < 0.5) { l.jacket = pk(r, [0x2a2a30, 0x4a4e58, 0x5a1a1a, 0x2a3a5a]); l.jacketStyle = pk(r, ['hoodie', 'bomber', 'jacket']); } l.headphones = r() < 0.35 ? pk(r, [0x1c1c22, 0xe8e8e8, 0xff3d9e]) : 0; if (r() < 0.3) l.glasses = 'clear'; if (r() < 0.25) { l.hat = pk(r, HATS); l.hatStyle = 'beanie'; } l.print = r() < 0.25 ? { front: 'tides' } : null; l.height -= 0.01; } },
  hipster: { base: 'civ', f: 0.45, d: { NARROWS: 1.5, MIDTOWN: 2, AZURE: 1 }, t: [0.6, 1.4, 1.4, 1.6, 2, 1.2, 0.3], pl: { street: 1, park: 1 }, walk: [1.05, 1.3], style: 'stroll', vm: ['m_young', 'm_nerd'], vf: ['f_dry', 'f_young'], tmp: [2, 4, 3, 1], hold: [['coffee', 0.35], ['tote', 0.35], ['book', 0.1]], acts: ['bench', 'chat', 'queue', 'smoke'], umb: 0.5,
    look(l, r) { l.shirt = pk(r, [0x8a2a2a, 0x2a5a3a, 0xd8c8a0, 0x5a4a6a, 0x1c1c22]); l.top = r() < 0.5 ? 'shirt' : 0; l.pants = pk(r, [0x1c1c22, 0x5a4a3a, 0x8a7a5a, 0x2a3a5a]); l.shoes = pk(r, [0x3a2a1a, 0xe8e8e8, 0x8a2a2a]); if (r() < 0.6) { l.hat = pk(r, [0x5a1a1a, 0x2a3a2a, 0xd8a028, 0x1c1c22]); l.hatStyle = 'beanie'; } l.glasses = r() < 0.6 ? 'clear' : 0; if (!l.female) l.beard = pk(r, ['full', 'full', 'moustache', 'stubble']); if (r() < 0.4) { l.jacket = pk(r, [0x5a4a3a, 0x2a3440, 0x8a7a5a]); l.jacketStyle = pk(r, ['cardigan', 'jacket', 'coat']); } } },
  punk: { base: 'club', f: 0.45, d: { NARROWS: 1.5, MIDTOWN: 0.8, AZURE: 0.6 }, t: [0.2, 0.4, 0.6, 1, 2, 2.4, 1.4], pl: { street: 1 }, walk: [1.1, 1.4], style: 'swagger', vm: ['m_young', 'm_rough'], vf: ['f_rough', 'f_young'], tmp: [0, 3, 2, 5], hold: [['can', 0.3]], acts: ['smoke', 'chat', 'corner'], umb: 0,
    look(l, r) { l.shirt = pk(r, [0x1c1c22, 0x8a1a1a, 0xe8e8e8]); l.jacket = 0x141416; l.jacketStyle = 'bomber'; l.pants = pk(r, [0x1c1c22, 0x2a2a30, 0x5a1a1a]); l.boots = true; l.shoes = 0x101010; l.hair = pk(r, [0xd02040, 0x20d0a0, 0x8a5ad0, 0xffd23d, 0x101010]); l.hairStyle = r() < 0.5 ? 'mohawk' : l.female ? 'bob' : 'buzz'; l.chain = r() < 0.5 ? 0xb8b8c0 : 0; l.lips = l.female ? 0x2a1a2a : 0; noSkirt(l); } },
  postal: { base: 'civ', f: 0.4, d: { MIDTOWN: 1.4, VISTA: 1.4, EASTBROOK: 1.4, NARROWS: 1, CROWN: 1 }, t: [2, 2, 1.4, 1.2, 0.2, 0, 0], pl: { street: 1 }, walk: [1.3, 1.6], style: 'brisk', vm: ['m_mid', 'm_old'], vf: ['f_mid'], tmp: [2, 6, 1, 1], hold: [['parcel', 0.4]], acts: ['phone'], umb: 0.6,
    look(l, r) { l.shirt = 0x8ab0d8; l.top = 'shirt'; l.pants = pk(r, [0x1c2438, 0x2a3448]); l.shorts = r() < 0.4; l.sleeves = r() < 0.5; l.pack = 0x2a3448; l.hat = r() < 0.5 ? 0x1c2438 : 0; l.hatStyle = 'cap'; l.print = { back: 'post' }; noSkirt(l); } },
  cleaner: { base: 'worker', f: 0.35, d: { CROWN: 1.4, MIDTOWN: 1.4, NARROWS: 1, AZURE: 1 }, t: [2.5, 1.2, 1, 1, 0.6, 0.6, 0.6], pl: { street: 1, board: 1, park: 1 }, walk: [0.9, 1.15], style: 'heavy', vm: ['m_old', 'm_mid'], vf: ['f_rough', 'f_mid'], tmp: [2, 6, 1, 1], hold: [['broom', 0.9]], acts: ['sweep'], umb: 0,
    look(l, r) { l.shirt = 0x2a4a6a; l.vest = HIVIS[1]; l.label = 0xe0e0d8; l.pants = 0x2a3a4a; l.boots = true; l.gloves = 0x3a8a3a; l.hat = 0x2a4a6a; l.hatStyle = 'cap'; l.print = { back: 'citywork' }; noSkirt(l); } },
  shopkeep: { base: 'civ', f: 0.45, d: { NARROWS: 2, MIDTOWN: 1.5, EASTBROOK: 1.2, AZURE: 1 }, t: [2.5, 1.5, 1, 1, 1, 0.2, 0], pl: { street: 1 }, walk: [1.0, 1.25], style: 'normal', vm: ['m_mid', 'm_old', 'm_rough'], vf: ['f_mid', 'f_old'], tmp: [1, 5, 3, 2], hold: [['broom', 0.6]], acts: ['sweep', 'smoke', 'lean'], umb: 0,
    look(l, r) { casual(l, r); l.apron = pk(r, [0x2a4a6a, 0xc83a32, 0x2a5a3a, 0x5a4a3a]); if (!l.female && r() < 0.5) l.belly = 0.6; if (r() < 0.3) oldify(l, r); l.glasses = r() < 0.4 ? 'clear' : 0; noSkirt(l); } },
  drunk: { base: 'poor', f: 0.25, d: { NARROWS: 2, AZURE: 1.6, MIDTOWN: 1.2, IRONSIDE: 1, DOCKS: 0.8 }, t: [0, 0, 0, 0.1, 0.6, 2, 2.5], pl: { street: 1, board: 0.6, pier: 0.5 }, walk: [0.8, 1.1], style: 'stumble', vm: ['m_rough', 'm_mid', 'm_old'], vf: ['f_rough'], tmp: [1, 3, 1, 5], hold: [['bottle', 0.6]], acts: ['drunk'], umb: 0,
    look(l, r) { casual(l, r); if (r() < 0.4) { l.jacket = pk(r, [0x2a2a30, 0x3a2a1c, 0x5a5a5a]); l.jacketStyle = 'jacket'; } if (r() < 0.3) { l.tie = true; l.shirt = pk(r, OFFICE); l.pants = pk(r, SUITS); } if (!l.female) l.beard = pk(r, ['stubble', 'stubble', 0]); noSkirt(l); } },
  airline: { base: 'suit', f: 0.6, d: { AIRPORT: 3 }, t: [1.5, 1.2, 1.2, 1.2, 1.2, 0.6, 0.4], pl: { street: 1 }, walk: [1.4, 1.7], style: 'brisk', vm: ['m_posh', 'm_mid'], vf: ['f_posh', 'f_bright'], tmp: [1, 6, 1, 1], hold: [['suitcase', 0.9]], acts: ['phone'], umb: 0.6,
    look(l, r) { l.shirt = 0x1c2438; l.jacket = 0x1c2438; l.jacketStyle = 'suit'; l.pants = 0x1c2438; l.tie = !l.female; l.tieColor = 0xc8a850; if (l.female) l.skirt = 0x1c2438; l.hat = r() < 0.4 ? 0x1c2438 : 0; l.hatStyle = 'flat'; l.hairStyle = l.female ? 'bun' : 'short'; } },
  traveler: { base: 'civ', f: 0.5, d: { AIRPORT: 5, MIDTOWN: 0.4, AZURE: 0.6 }, t: [1.4, 1.2, 1.2, 1.2, 1.2, 0.8, 0.5], pl: { street: 1 }, walk: [1.1, 1.45], style: 'normal', vm: ['m_mid', 'm_young', 'm_posh', 'm_old'], vf: ['f_mid', 'f_young', 'f_posh', 'f_old'], tmp: [3, 5, 2, 1], hold: [['suitcase', 0.85]], acts: ['phone', 'busstop'], umb: 0.6,
    look(l, r) { casual(l, r); if (r() < 0.5) { l.jacket = pk(r, [0x2a3440, 0xd8c8a8, 0x5a5a5a, 0x2a2a30]); l.jacketStyle = pk(r, ['jacket', 'coat', 'hoodie']); } l.pack = r() < 0.3 ? pk(r, [0x2a2a30, 0x8a6a4a]) : 0; l.headphones = r() < 0.3 ? 0x1c1c22 : 0; if (r() < 0.2) oldify(l, r); } },
  fan: { base: 'civ', f: 0.4, d: { EASTBROOK: 1.5, MIDTOWN: 1, NARROWS: 0.8 }, t: [0.2, 0.4, 0.8, 1.4, 2.4, 1.2, 0.2], pl: { street: 1 }, walk: [1.2, 1.5], style: 'swagger', vm: ['m_bro', 'm_young', 'm_mid'], vf: ['f_young', 'f_bright'], tmp: [0, 4, 2, 4], hold: [['can', 0.35], ['foam', 0.2]], acts: ['chat'], umb: 0.2,
    look(l, r) { l.shirt = 0x1c6a8a; l.print = { back: 'tides', front: 'tidesf' }; l.sleeves = r() < 0.4; l.pants = pk(r, DENIM); l.hat = r() < 0.6 ? 0x1c6a8a : 0; l.hatStyle = 'cap'; if (!l.female && r() < 0.4) l.belly = 0.6; noSkirt(l); } },
  meter: { base: 'civ', f: 0.5, d: { CROWN: 1.2, MIDTOWN: 1.4, AZURE: 1 }, t: [1.5, 1.5, 1.5, 1.2, 0.4, 0, 0], pl: { street: 1 }, walk: [1.0, 1.25], style: 'normal', vm: ['m_mid', 'm_nerd'], vf: ['f_dry', 'f_mid'], tmp: [2, 5, 2, 1], hold: [['ticketer', 0.9]], acts: ['ticket'], umb: 0.7,
    look(l, r) { l.shirt = 0xe8e8e8; l.top = 'shirt'; l.vest = 0xd8f030; l.label = 0xe0e0d8; l.pants = 0x2a2a30; l.hat = 0x2a2a30; l.hatStyle = 'cap'; l.print = { back: 'parking' }; noSkirt(l); } },
};
export const ARCH_IDS = Object.keys(ARCH);
for (const id of ARCH_IDS) ARCH[id].id = id;

// legacy kinds (other systems spawn civilians as 'civ', 'suit', 'worker' ...): the closest archetypes for each
const LEGACY = { civ: ['shopper', 'laborer', 'student', 'office', 'hipster', 'tourist', 'retiree'], suit: ['office', 'exec', 'lawyer'], poor: ['laborer', 'corner', 'homeless'], worker: ['docker', 'construction', 'mechanic'], beach: ['tourist', 'surfer', 'sunbather'], club: ['clubber', 'clubber', 'hitch'] };
export function legacyArch(kind, district, hour) { const L = LEGACY[kind]; if (!L) return null; const d = district || 'MIDTOWN'; let best = null, bw = 0; for (const id of L) { const a = ARCH[id], w = ((a.d[d] || 0.15) * (a.t[band(hour)] || 0.05)) * (0.5 + Math.random()); if (w > bw) { bw = w; best = a; } } return best; }

// time bands: 0 early (5-9), 1 morning (9-11:30), 2 lunch (11:30-14), 3 afternoon (14-17:30), 4 evening (17:30-21), 5 night (21-1), 6 small hours (1-5)
export function band(h) { return h >= 5 && h < 9 ? 0 : h >= 9 && h < 11.5 ? 1 : h >= 11.5 && h < 14 ? 2 : h >= 14 && h < 17.5 ? 3 : h >= 17.5 && h < 21 ? 4 : (h >= 21 || h < 1) ? 5 : 6; }

// pick someone for a place. place: street | beach | board | pier | park
// walker: someone just passing by (people who belong to a scene - vendors, buskers, bouncers - rarely just walk past)
export function pickArch(district, hour, rain, place = 'street', filter = null, walker = false) {
  const b = band(hour); let tot = 0; const W = _w; W.length = 0;
  for (const id of ARCH_IDS) {
    const a = ARCH[id]; if (filter && !filter(a)) continue;
    let w = (a.d[district] || 0) * (a.t[b] || 0) * (a.pl[place] || 0);
    if (place !== 'street' && w === 0 && a.pl[place]) w = (a.t[b] || 0) * a.pl[place] * 0.4; // the beach draws from everywhere
    if (rain > 0.4) { if (a.pl.beach || a.style === 'skate' || a.jog) w *= 0.15; else if (a.umb === 0 && id !== 'homeless' && id !== 'security' && id !== 'delivery') w *= 0.5; }
    if (walker) w *= WALKER[id] ?? 1;
    if (w <= 0) continue; tot += w; W.push(w, a);
  }
  if (!tot) return ARCH.shopper;
  let r = Math.random() * tot; for (let i = 0; i < W.length; i += 2) { r -= W[i]; if (r <= 0) return W[i + 1]; }
  return W[W.length - 1];
}
const _w = [];
const WALKER = { vendor: 0.08, cook: 0.12, busker: 0.15, preacher: 0.1, bouncer: 0, lifeguard: 0.1, security: 0.3, meter: 0.3, cleaner: 0.4, fisher: 0.3, gardener: 0.3, shopkeep: 0.25, hitch: 0.4, sunbather: 0.4, chef: 0.3, foreman: 0.5 };

// a look for this archetype. rng: optional seeded random
export function archLook(a, base, rng = Math.random) {
  const l = base; // randomLook(a.base) from the caller
  if (a.f === 0) l.female = false; else if (rng() < a.f !== l.female) { l.female = !l.female; if (l.female) { l.height -= 0.06; l.bulk *= 0.9; l.longHair = rng() < 0.7; l.hairStyle = l.longHair ? pk(rng, ['long', 'ponytail', 'bob', 'curly']) : pk(rng, ['bob', 'short', 'bun', 'afro', 'ponytail']); l.beard = 0; l.belly = 0; if (rng() < 0.5) l.lips = pk(rng, [0xa83a3a, 0x8a2a3a, 0xc85a5a, 0x7a2a2a]); } else { l.hairStyle = pk(rng, ['short', 'short', 'buzz', 'slick', 'curly', 'afro']); l.dress = false; l.skirt = 0; l.lips = 0; l.height += 0.05; } }
  // bodies vary a lot more than randomLook allows
  l.height = clamp(l.height + (rng() - 0.5) * 0.06, 0.84, 1.12); l.bulk = clamp(l.bulk + (rng() - 0.5) * 0.12, 0.82, 1.4);
  try { a.look(l, rng); } catch (e) { /* keep the base look */ }
  if (l.female) { l.beard = 0; if (l.bareChest) { l.bareChest = false; l.shirt = 0x1c1c22; } }
  l.archetype = a.id; l.gait = a.style;
  return l;
}

// voice for a ped of this archetype
export function archVoice(a, female) { const pool = female ? a.vf : a.vm; return pool && pool.length ? pool[Math.floor(Math.random() * pool.length)] : (female ? 'f_mid' : 'm_mid'); }
export function archTemper(a) { const w = a.tmp || [1, 4, 1, 1], s = w[0] + w[1] + w[2] + w[3]; let r = Math.random() * s; const names = ['timid', 'normal', 'nosy', 'hothead']; for (let i = 0; i < 4; i++) { r -= w[i]; if (r <= 0) return names[i]; } return 'normal'; }
export function archHold(a) { for (const [id, p] of a.hold || []) if (Math.random() < p) return id; return null; }

// ---------------------------------------------------------------------------------------------------------------
// crowd budget per quality preset: phones and Low keep their numbers; Medium, High and Ultra spend more.
//   peds      ambient pedestrians the spawner keeps around the player at the busiest time of day
//   maxChars  characters the batch will draw in one frame
//   animals   street animals (pigeons, gulls, dogs, cats)
export function applyCrowdBudget(q) {
  if (!q || q._crowd) return q; q._crowd = true;
  if (q.phone || q.level === 0) { q.maxChars = 110; q.animals = q.lite ? q.animals || 4 : 10; q.crowd = 'phone'; return q; }
  if (q.level === 1) { q.peds = 44; q.maxChars = 140; q.animals = 30; q.crowd = 'medium'; return q; }
  if (q.level >= 3) { q.peds = 190; q.maxChars = 280; q.animals = 90; q.crowd = 'ultra'; return q; }
  q.peds = 150; q.maxChars = 240; q.animals = 70; q.crowd = 'high'; return q;
}

// ---------------------------------------------------------------------------------------------------------------
// walk styles and held-prop arm poses, applied on top of the character's own animation (Character.styleFn)
const P = POSE;
export const STYLES = {
  normal: {}, brisk: { lean: 0.05, arms: 1.2 }, power: { lean: -0.02, arms: 0.8, sway: 0.6, chin: -0.06 }, stroll: { arms: 0.7, look: 1 },
  swagger: { sway: 1.9, arms: 1.25, wide: 0.12, chin: -0.04, bob: 1 }, slouch: { lean: 0.16, arms: 0.6, chin: 0.1, round: 0.12 },
  shuffle: { lean: 0.22, arms: 0.3, chin: 0.06, round: 0.16, bend: 1 }, heavy: { sway: 1.3, arms: 0.9, wide: 0.08, lean: 0.04 },
  jog: { lean: 0.06 }, skate: { skate: 1 }, stumble: { drunk: 1, lean: 0.12, arms: 0.5 },
};
const WALKING = { walk: 1, run: 1 }, HOLDOK = { walk: 1, run: 1, idle: 1, talk: 1, phone: 0, lean: 0, smoke: 0, sit: 1, sitTalk: 1, argue: 0, wave: 0 };
// arm poses for held props: [side 'r' | 'l' | 'b', shoulder pitch, shoulder roll, elbow, shoulder twist] (b = both arms)
const HOLDS = {
  umbrella: ['r', 0.7, 0.08, 1.55, 0.35], coffee: ['r', 0.28, 0.08, 1.35, 0.3], tray: ['b', 0.4, 0.02, 1.3, 0.2], phone: ['r', 0.4, 0.06, 1.75, 0.45], film: ['r', 1.15, 0.0, 0.55, 0.2],
  selfie: ['r', 1.75, 0.3, 0.6, 0.2], camera: ['b', 1.05, -0.15, 2.05, 0.55], briefcase: ['r', 0.0, 0.12, 0.08, 0.1], suitcase: ['r', -0.25, 0.1, 0.05, 0.1], laptop: ['r', 0.02, 0.12, 0.1, 0.1],
  shopbag: ['l', 0.02, 0.14, 0.08, 0.1], grocery: ['l', 0.35, 0.05, 1.45, 0.6], parcel: ['b', 0.5, 0.0, 1.25, 0.35], guitar: ['b', 0.55, 0.05, 1.6, 0.6], sign: ['b', 2.55, -0.1, 0.45, 0.2],
  cart: ['b', 0.95, -0.05, 0.55, 0.15], broom: ['b', 0.6, -0.05, 0.75, 0.35], rake: ['b', 0.6, -0.05, 0.75, 0.35], surfboard: ['r', 0.05, 0.38, 0.35, 0.0], mat: ['l', 0.1, 0.32, 0.4, 0.1],
  clipboard: ['l', 0.42, 0.04, 1.45, 0.5], rod: ['b', 0.75, -0.05, 0.85, 0.3], can: ['r', 0.3, 0.08, 1.45, 0.35], bottle: ['r', 0.15, 0.1, 1.1, 0.3], drink: ['r', 0.3, 0.08, 1.4, 0.35],
  icecream: ['r', 0.35, 0.06, 1.6, 0.4], map: ['b', 0.65, -0.1, 1.55, 0.45], book: ['l', 0.35, 0.05, 1.45, 0.55], newspaper: ['b', 0.6, -0.1, 1.5, 0.45], tote: ['l', 0.02, 0.1, 0.1, 0.1],
  cane: ['r', 0.2, 0.15, 0.3, 0.1], lunchbox: ['r', 0.0, 0.1, 0.08, 0.1], radio: ['r', 0.35, 0.06, 1.6, 0.45], wrench: ['r', 0.05, 0.1, 0.25, 0.1], rag: ['l', 0.05, 0.1, 0.3, 0.1],
  shaker: ['r', 0.3, 0.08, 1.45, 0.35], foam: ['r', 2.4, 0.2, 0.5, 0.0], buoy: ['r', 0.05, 0.25, 0.2, 0.0], ticketer: ['l', 0.4, 0.04, 1.5, 0.5], leash: ['r', 0.45, 0.06, 0.4, 0.1], cig: ['r', 0.3, 0.1, 1.0, 0.4],
};
const SIDE = { r: [P.RSP, P.RSR, P.REL, P.RST], l: [P.LSP, P.LSR, P.LEL, P.LST] };
function arm(t, s, sp, sr, el, st, w) { const k = SIDE[s]; t[k[0]] += (sp - t[k[0]]) * w; t[k[1]] += (sr - t[k[1]]) * w; t[k[2]] += (el - t[k[2]]) * w; t[k[3]] += (st - t[k[3]]) * w; }

// Character.styleFn: posture by walk style, then the held prop's arm pose
export function applyStyle(ch, t, a, tm, dt) {
  const st = STYLES[ch.style] || null, moving = WALKING[a];
  if (st && moving) {
    if (st.skate) { // long gliding strides: push out to the side, lean in, swing the arms wide
      const ph = (ch._sk = (ch._sk || 0) + dt * (1.2 + ch.speed * 0.35)), s = Math.sin(ph), c = Math.cos(ph);
      t[P.HIP] = 0.86; t[P.SPITCH] = 0.32; t[P.HPITCH] = -0.22;
      t[P.LHP] = 0.38 + 0.12 * Math.max(0, s); t[P.RHP] = 0.38 + 0.12 * Math.max(0, -s); t[P.LKN] = 0.62 - 0.4 * Math.max(0, -s); t[P.RKN] = 0.62 - 0.4 * Math.max(0, s);
      t[P.LHR] = 0.05 + 0.3 * Math.max(0, -s); t[P.RHR] = 0.05 + 0.3 * Math.max(0, s); t[P.LAN] = 0.15; t[P.RAN] = 0.15;
      t[P.LSP] = 0.6 * s; t[P.RSP] = -0.6 * s; t[P.LSR] = 0.25; t[P.RSR] = 0.25; t[P.LEL] = 0.35; t[P.REL] = 0.35; t[P.PYAW] = 0.18 * s; t[P.SYAW] = -0.25 * s; t[P.PROLL] = 0.06 * c;
    } else {
      if (st.lean) { t[P.SPITCH] += st.lean; t[P.HPITCH] -= st.lean * 0.6; }
      if (st.chin) t[P.HPITCH] += st.chin;
      if (st.round) { t[P.LSR] += st.round * 0.3; t[P.RSR] += st.round * 0.3; t[P.LST] += st.round; t[P.RST] += st.round; }
      if (st.arms !== undefined) { const k = st.arms; t[P.LSP] *= k; t[P.RSP] *= k; }
      if (st.sway) { t[P.SYAW] *= st.sway; t[P.PROLL] *= st.sway; t[P.SROLL] *= st.sway; if (st.bob) t[P.HROLL] += 0.05 * Math.sin(ch.phase); }
      if (st.wide) { t[P.LSR] += st.wide; t[P.RSR] += st.wide; }
      if (st.bend) { t[P.HIP] -= 0.012; }
      if (st.drunk) { const w = Math.sin(tm * 1.3 + ch.variant * 7); t[P.RROLL] += 0.1 * w; t[P.HROLL] += 0.12 * Math.sin(tm * 0.9); t[P.SROLL] += 0.08 * w; t[P.HPITCH] += 0.1; }
    }
    if (ch.limp) { const u = Math.sin(ch.phase); t[P.HIP] -= 0.03 * Math.max(0, u); t[P.RROLL] += 0.05 * u; t[P.SROLL] -= 0.04 * u; }
    if (ch.hurry) { t[P.SPITCH] += 0.12; t[P.HPITCH] -= 0.05; } // ducking the rain
  } else if (st && st.drunk && (a === 'idle' || a === 'talk')) { const w = Math.sin(tm * 0.8 + ch.variant * 5); t[P.RROLL] += 0.07 * w; t[P.HROLL] += 0.1 * w; t[P.SPITCH] += 0.08; }
  else if (st && st.lean && a === 'idle' && ch.style === 'shuffle') { t[P.SPITCH] += 0.12; t[P.HPITCH] -= 0.06; }
  // sitting on the sand or a sun lounger: legs out, leaning back on the hands
  if (ch.groundSit && (a === 'sit' || a === 'sitTalk')) { t[P.YOFF] = -ch.groundSit; t[P.LHP] = t[P.RHP] = 1.42; t[P.LKN] = 0.25 + 0.3 * ch.variant; t[P.RKN] = 0.15; t[P.SPITCH] = -0.22; t[P.LSP] = t[P.RSP] = -0.55; t[P.LSR] = t[P.RSR] = 0.22; t[P.LEL] = t[P.REL] = 0.1; t[P.LST] = t[P.RST] = 0; t[P.HPITCH] = 0.1; }
  // held prop
  let hk = ch.hold; if (hk === 'camera' && moving) hk = 'coffee'; // the camera comes up to the face only when they stop
  const h = hk && HOLDOK[a] ? HOLDS[hk] : null;
  if (h) {
    const w = moving ? 0.85 : 1, run = a === 'run';
    let sp = h[1], el = h[3];
    if (hk === 'guitar' && !moving) { sp += 0.04 * Math.sin(tm * 9); el += 0.08 * Math.sin(tm * 9); } // strumming
    if ((ch.hold === 'broom' || ch.hold === 'rake') && !moving) { sp += 0.18 * Math.sin(tm * 3.2); t[P.SYAW] += 0.25 * Math.sin(tm * 3.2); t[P.SPITCH] += 0.15; }
    if (ch.hold === 'film' || ch.hold === 'camera') { t[P.HPITCH] -= 0.05; }
    if (h[0] === 'b') { arm(t, 'r', sp, h[2], el, h[4], w); arm(t, 'l', sp, h[2], el, h[4], w); }
    else arm(t, h[0], sp + (run ? 0.2 : 0), h[2], el, h[4], w);
  }
  if (ch.hold2 && HOLDOK[a] && HOLDS[ch.hold2]) { const h2 = HOLDS[ch.hold2]; arm(t, h2[0] === 'r' ? 'l' : h2[0], h2[1], h2[2], h2[3], h2[4], 0.8); }
}
void TAU;
