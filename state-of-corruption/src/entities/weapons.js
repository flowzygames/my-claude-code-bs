// The arsenal: every weapon's stats, the attachments and finishes that fit it, the weapon-wheel categories, and the
// loadouts police and gangs draw from. Plain data plus a stat resolver; combat.js fires them, weaponmodels.js draws them.
// All makers and model names are fictional.

// ---- the eight wheel sectors (0 = top, clockwise). Each holds every owned weapon of its class.
export const WHEEL = [
  { id: 'melee', name: 'Melee' }, { id: 'pistol', name: 'Pistols' }, { id: 'smg', name: 'SMGs' }, { id: 'shotgun', name: 'Shotguns' },
  { id: 'rifle', name: 'Rifles' }, { id: 'precision', name: 'Precision' }, { id: 'heavy', name: 'Heavy' }, { id: 'thrown', name: 'Throwables' },
];
const SLOT = { melee: 0, pistol: 1, smg: 2, shotgun: 3, rifle: 4, precision: 5, heavy: 6, thrown: 7, special: 1 };

// recoil patterns: per-shot vertical climb (fraction added per round up to 8 rounds), sideways sway amplitude (x kickH),
// sway frequency (radians per round) and random scatter. A spray climbs, then wanders in the weapon's own figure.
const RP = {
  light: { climb: 0.12, sway: 0.5, freq: 0.9, rnd: 0.5 },
  snappy: { climb: 0.05, sway: 0.25, freq: 1.4, rnd: 0.35 },
  buzz: { climb: 0.55, sway: 1.4, freq: 2.1, rnd: 0.9 },
  smg: { climb: 0.32, sway: 0.9, freq: 0.75, rnd: 0.55 },
  pdw: { climb: 0.24, sway: 0.7, freq: 0.6, rnd: 0.4 },
  rifle: { climb: 0.42, sway: 0.85, freq: 0.42, rnd: 0.35 },
  pup: { climb: 0.36, sway: 0.55, freq: 0.55, rnd: 0.3 },
  battle: { climb: 0.6, sway: 1.1, freq: 0.36, rnd: 0.4 },
  lmg: { climb: 0.3, sway: 1.3, freq: 0.28, rnd: 0.65 },
  heave: { climb: 0.1, sway: 0.4, freq: 1.0, rnd: 0.7 },
  bolt: { climb: 0, sway: 0.2, freq: 1, rnd: 0.3 },
};

// ranged fields: dmg (per bullet / pellet) · rate (s between shots) · clip · reload (s) · spread (rad, hip, still) ·
// range (m) · fall [full-damage range, zero-falloff range, damage left at the end] · pen (0..1: what it punches through)
// · ap (0..1: how much body armour it ignores) · kick / kickH (view climb / sideways per shot) · rp (recoil pattern) ·
// sound: [bank class, rate, volume] · shell: casing ejected per shot · hold: the distance an AI fighter likes with it.
// attach: slot -> allowed attachment ids. optic: an integral sight. model: weaponmodels.js builder.
const W = (o) => Object.assign({ slot: SLOT[o.cls], tier: 1, price: 0, icon: '🔫', shape: 'none', model: o.id }, o);
const DEFAULT_ATT = { muzzle: ['supp'], mag: ['ext'], optic: ['dot'], under: [], rail: ['light', 'laser'] };

export const WEAPONS = {
  fists: W({ id: 'fists', name: 'Fists', cls: 'melee', melee: true, dmg: 13, range: 1.55, rate: 0.36, shape: 'none', icon: '✊', model: null, desc: 'Two of them. Always loaded.' }),
  knuckles: W({ id: 'knuckles', name: 'Brass Knuckles', maker: 'Pawnshop special', cls: 'melee', melee: true, dmg: 22, range: 1.6, rate: 0.3, shape: 'none', fist: true, price: 120, tier: 1, icon: '✊', desc: 'Every punch lands like a heavy one. Not technically a weapon. Technically.' }),
  bat: W({ id: 'bat', name: 'Baseball Bat', maker: 'Slugger Co.', cls: 'melee', melee: true, dmg: 34, range: 2.0, rate: 0.55, shape: 'bat', price: 150, tier: 1, icon: '⚾', heavyLaunch: 6.5, snd: 'bat', desc: 'Ash, taped grip. Finishers knock people off their feet.' }),
  golf: W({ id: 'golf', name: 'Golf Club', maker: 'Fairway Pro', cls: 'melee', melee: true, dmg: 30, range: 2.15, rate: 0.6, shape: 'bat', price: 220, tier: 1, icon: '⛳', heavyLaunch: 9, snd: 'bat', desc: 'A long iron with a long reach. Heavy swings send people flying.' }),
  crowbar: W({ id: 'crowbar', name: 'Crowbar', maker: 'True Level', cls: 'melee', melee: true, dmg: 40, range: 1.9, rate: 0.6, shape: 'bat', price: 90, tier: 1, icon: '⟋', heavyLaunch: 5, snd: 'bat', metal: true, desc: 'Forged steel. Dents cars, cracks ribs, opens doors.' }),
  knife: W({ id: 'knife', name: 'Switchblade', maker: 'Stiletto & Daughters', cls: 'melee', melee: true, dmg: 46, range: 1.6, rate: 0.4, shape: 'knife', price: 260, tier: 1, icon: '🔪', blade: true, desc: 'Quick and quiet. Hits from behind are lethal.' }),
  machete: W({ id: 'machete', name: 'Machete', maker: 'Canefield', cls: 'melee', melee: true, dmg: 58, range: 2.0, rate: 0.62, shape: 'knife', price: 480, tier: 2, icon: '🗡', blade: true, heavyLaunch: 3, desc: 'Twenty inches of carbon steel. Slow, savage.' }),

  pistol: W({ id: 'pistol', name: 'Kestrel P9', maker: 'Halvard Arms', cls: 'pistol', ranged: true, dmg: 24, rate: 0.2, clip: 15, reload: 1.25, spread: 0.012, range: 90, fall: [22, 60, 0.6], pen: 0.15, ap: 0.1, auto: false, kick: 0.016, kickH: 0.006, rp: RP.light, sound: ['pistol', 1.05, 1], shell: 'p', shape: 'pistol', price: 650, ammoPrice: 70, ammoPack: 60, tier: 1, driveby: true, hold: 14, attach: { muzzle: ['supp'], mag: ['ext'], optic: ['dot'], rail: ['light', 'laser'] }, desc: 'Compact 9 mm service pistol. Accurate, quick, forgiving.' }),
  pistol45: W({ id: 'pistol45', name: 'Bracken .45 Heavy', maker: 'Bracken Firearms', cls: 'pistol', ranged: true, dmg: 37, rate: 0.3, clip: 8, reload: 1.4, spread: 0.014, range: 95, fall: [20, 58, 0.55], pen: 0.25, ap: 0.2, kick: 0.03, kickH: 0.01, rp: RP.light, sound: ['pistol', 0.84, 1.1], shell: 'p', shape: 'pistol', price: 1350, ammoPrice: 90, ammoPack: 40, tier: 1, driveby: true, hold: 13, attach: { muzzle: ['supp'], mag: ['ext'], optic: ['dot'], rail: ['light', 'laser'] }, desc: 'Steel-frame .45. Eight rounds that each mean it.' }),
  revolver: W({ id: 'revolver', name: 'Marshal .357', maker: 'Coldwater Arms', cls: 'pistol', ranged: true, dmg: 64, rate: 0.62, clip: 6, reload: 2.4, spread: 0.009, range: 115, fall: [32, 85, 0.6], pen: 0.45, ap: 0.35, kick: 0.06, kickH: 0.014, rp: RP.heave, sound: ['pistol', 0.7, 1.25], shell: null, dumpShells: 'p', shape: 'pistol', price: 2400, ammoPrice: 110, ammoPack: 30, tier: 2, driveby: true, hold: 16, attach: { optic: ['dot', 'x2'], rail: ['laser'] }, desc: 'Six-shot magnum. Drops anyone it hits square.' }),
  mpistol: W({ id: 'mpistol', name: 'Wasp MP-9', maker: 'Halvard Arms', cls: 'pistol', ranged: true, dmg: 13, rate: 0.055, clip: 24, reload: 1.4, spread: 0.036, range: 55, fall: [10, 36, 0.45], pen: 0.1, ap: 0.05, auto: true, kick: 0.009, kickH: 0.009, rp: RP.buzz, sound: ['smg', 1.2, 0.85], shell: 'p', shape: 'pistol', price: 1800, ammoPrice: 90, ammoPack: 96, tier: 2, driveby: true, hold: 10, attach: { muzzle: ['supp'], mag: ['ext'], rail: ['laser'] }, desc: 'Fully automatic in one hand. Empties a magazine in a breath.' }),

  smg: W({ id: 'smg', name: 'Viper SMG-45', maker: 'Strand Defence', cls: 'smg', ranged: true, dmg: 17, rate: 0.08, clip: 30, reload: 1.7, spread: 0.026, range: 72, fall: [15, 46, 0.5], pen: 0.15, ap: 0.1, auto: true, kick: 0.009, kickH: 0.006, rp: RP.smg, sound: ['smg', 1, 1], shell: 'p', shape: 'smg', price: 2400, ammoPrice: 120, ammoPack: 96, tier: 2, driveby: true, hold: 12, attach: { muzzle: ['supp'], mag: ['ext'], optic: ['dot', 'x2'], under: ['grip'], rail: ['light', 'laser'] }, desc: 'Compact, controllable, at home in a car window.' }),
  smg2: W({ id: 'smg2', name: 'Hornet PDW', maker: 'Strand Defence', cls: 'smg', ranged: true, dmg: 20, rate: 0.068, clip: 40, reload: 2.0, spread: 0.021, range: 88, fall: [20, 62, 0.55], pen: 0.3, ap: 0.45, auto: true, kick: 0.008, kickH: 0.005, rp: RP.pdw, sound: ['smg', 0.93, 1.05], shell: 'p', shape: 'smg', price: 3600, ammoPrice: 150, ammoPack: 120, tier: 3, driveby: true, hold: 14, attach: { muzzle: ['supp'], mag: ['ext'], optic: ['dot', 'x2'], under: ['grip'], rail: ['light', 'laser'] }, desc: 'Top-feed personal defence weapon. Armour-piercing rounds, forty to a magazine.' }),

  shotgun: W({ id: 'shotgun', name: 'M12 Pump', maker: 'Cutter Arms', cls: 'shotgun', ranged: true, dmg: 13, pellets: 8, rate: 0.85, clip: 6, reload: 2.3, spread: 0.075, range: 40, fall: [6, 30, 0.25], pen: 0.12, ap: 0, kick: 0.05, kickH: 0.012, rp: RP.heave, sound: ['shotgun', 1, 1], shell: 's', pump: true, shape: 'shotgun', price: 1900, ammoPrice: 90, ammoPack: 24, tier: 2, hold: 8, attach: { mag: ['ext'], optic: ['dot'], under: ['grip'], rail: ['light', 'laser'] }, desc: 'Twelve-gauge pump. Settles arguments at room distance.' }),
  sawnoff: W({ id: 'sawnoff', name: 'Bitter Twin', maker: 'Cutter Arms', cls: 'shotgun', ranged: true, dmg: 14, pellets: 10, rate: 0.24, clip: 2, reload: 1.9, spread: 0.12, range: 24, fall: [4, 17, 0.2], pen: 0.05, ap: 0, kick: 0.08, kickH: 0.02, rp: RP.heave, sound: ['shotgun', 0.9, 1.2], shell: null, dumpShells: 's', shape: 'pistol', price: 1200, ammoPrice: 80, ammoPack: 20, tier: 2, driveby: true, hold: 6, attach: {}, desc: 'Double barrel, cut down to fit under a coat. Two shots, then pray.' }),
  autoshotgun: W({ id: 'autoshotgun', name: 'Tempest AS-12', maker: 'Volkov Industrial', cls: 'shotgun', ranged: true, dmg: 11, pellets: 7, rate: 0.2, clip: 10, reload: 2.8, spread: 0.085, range: 36, fall: [6, 27, 0.25], pen: 0.12, ap: 0, auto: true, kick: 0.035, kickH: 0.014, rp: RP.heave, sound: ['shotgun', 1.08, 0.95], shell: 's', shape: 'shotgun', price: 6200, ammoPrice: 140, ammoPack: 40, tier: 4, hold: 9, attach: { mag: ['ext'], optic: ['dot'], under: ['grip'], rail: ['light', 'laser'] }, desc: 'Drum-fed automatic shotgun. Clears a room in two seconds.' }),

  rifle: W({ id: 'rifle', name: 'KR-7 Carbine', maker: 'Kastor Works', cls: 'rifle', ranged: true, dmg: 30, rate: 0.1, clip: 30, reload: 2.0, spread: 0.014, range: 160, fall: [45, 120, 0.65], pen: 0.5, ap: 0.5, auto: true, kick: 0.012, kickH: 0.007, rp: RP.rifle, sound: ['rifle', 1, 1], shell: 'r', shape: 'rifle', price: 5600, ammoPrice: 180, ammoPack: 90, tier: 4, hold: 22, attach: { muzzle: ['supp'], mag: ['ext'], optic: ['dot', 'x2', 'x4'], under: ['grip'], rail: ['light', 'laser'] }, desc: 'The carbine every tactical unit carries. Rails for everything.' }),
  bullpup: W({ id: 'bullpup', name: 'Sable B-90', maker: 'Arceau Défense', cls: 'rifle', ranged: true, dmg: 28, rate: 0.085, clip: 30, reload: 2.2, spread: 0.012, range: 150, fall: [42, 115, 0.65], pen: 0.5, ap: 0.5, auto: true, kick: 0.01, kickH: 0.005, rp: RP.pup, sound: ['rifle', 1.08, 0.95], shell: 'r', shape: 'rifle', price: 6800, ammoPrice: 180, ammoPack: 90, tier: 4, hold: 20, attach: { muzzle: ['supp'], mag: ['ext'], optic: ['dot', 'x2', 'x4'], under: ['grip'], rail: ['laser'] }, desc: 'Bullpup: a full-length barrel in a short gun. Fast and flat-shooting.' }),
  battlerifle: W({ id: 'battlerifle', name: 'Ostrava BR-308', maker: 'Ostrava Zbrojovka', cls: 'rifle', ranged: true, dmg: 52, rate: 0.16, clip: 20, reload: 2.4, spread: 0.012, range: 190, fall: [60, 150, 0.7], pen: 0.75, ap: 0.7, auto: true, kick: 0.027, kickH: 0.012, rp: RP.battle, sound: ['rifle', 0.84, 1.15], shell: 'r', shape: 'rifle', price: 8900, ammoPrice: 220, ammoPack: 60, tier: 5, hold: 24, attach: { muzzle: ['supp'], mag: ['ext'], optic: ['dot', 'x2', 'x4'], under: ['grip'], rail: ['light', 'laser'] }, desc: 'Full-power 7.62. Goes through car doors and the men behind them.' }),

  marksman: W({ id: 'marksman', name: 'Heron DMR', maker: 'Kastor Works', cls: 'precision', ranged: true, dmg: 72, rate: 0.34, clip: 10, reload: 2.4, spread: 0.005, hipSpread: 0.03, range: 260, fall: [120, 240, 0.75], pen: 0.8, ap: 0.75, kick: 0.04, kickH: 0.01, rp: RP.snappy, sound: ['rifle', 0.9, 1.15], shell: 'r', shape: 'rifle', price: 9800, ammoPrice: 240, ammoPack: 40, tier: 5, hold: 34, optic: 'x4', attach: { muzzle: ['supp'], mag: ['ext'], optic: ['dot', 'x2', 'x4', 'x8'], under: ['grip'], rail: ['laser'] }, desc: 'Semi-automatic marksman rifle with a 4× scope. Ten fast, precise shots.' }),
  sniper: W({ id: 'sniper', name: 'Longreach .338', maker: 'Ridgeback Precision', cls: 'precision', ranged: true, dmg: 190, rate: 1.25, clip: 5, reload: 3.0, spread: 0.0015, hipSpread: 0.06, range: 420, fall: [400, 420, 1], pen: 1, ap: 0.95, kick: 0.085, kickH: 0.012, rp: RP.bolt, sound: ['rifle', 0.66, 1.45], shell: 'r', bolt: true, shape: 'rifle', price: 14500, ammoPrice: 300, ammoPack: 20, tier: 6, hold: 60, optic: 'x8', attach: { muzzle: ['supp'], mag: ['ext'], optic: ['x4', 'x8'], rail: [] }, desc: 'Bolt-action .338 with an 8× scope. One shot, from further than they can see you.' }),

  lmg: W({ id: 'lmg', name: 'Bulwark L-60', maker: 'Volkov Industrial', cls: 'heavy', ranged: true, dmg: 34, rate: 0.085, clip: 100, reload: 4.2, spread: 0.028, range: 175, fall: [50, 140, 0.65], pen: 0.65, ap: 0.55, auto: true, kick: 0.013, kickH: 0.009, rp: RP.lmg, sound: ['rifle', 0.9, 1.1], shell: 'r', shape: 'rifle', price: 12500, ammoPrice: 400, ammoPack: 200, tier: 6, hold: 26, attach: { mag: ['ext'], optic: ['dot', 'x2'], under: ['grip'], rail: ['light'] }, desc: 'Belt-fed light machine gun. A hundred rounds before you have to think.' }),
  gl: W({ id: 'gl', name: 'Thumper GL-6', maker: 'Volkov Industrial', cls: 'heavy', ranged: true, proj: 'gren40', dmg: 180, radius: 6.5, speed: 36, rate: 0.6, clip: 6, reload: 3.4, spread: 0.01, range: 120, pen: 0, kick: 0.05, kickH: 0.01, rp: RP.heave, sound: ['shotgun', 1.7, 0.6], shell: null, shape: 'rifle', price: 15000, ammoPrice: 600, ammoPack: 6, tier: 7, hold: 26, attach: { optic: ['dot'] }, desc: 'Six-shot revolving 40 mm launcher. Lob high-explosive round the corner.' }),
  rpg: W({ id: 'rpg', name: 'Vesper RL-7', maker: 'Arceau Défense', cls: 'heavy', ranged: true, proj: 'rocket', dmg: 320, radius: 9, speed: 58, rate: 1.4, clip: 1, reload: 2.8, spread: 0.004, range: 350, pen: 0, kick: 0.06, kickH: 0.01, rp: RP.bolt, sound: ['shotgun', 0.55, 0.9], shell: null, shape: 'rifle', price: 22000, ammoPrice: 900, ammoPack: 2, tier: 8, hold: 30, attach: {}, desc: 'Shoulder-fired rocket. Ends pursuits, helicopters and conversations.' }),

  stungun: W({ id: 'stungun', name: 'Arc-2 Stun Gun', maker: 'Civic Safety', cls: 'special', ranged: true, stun: 4.5, dmg: 4, rate: 1.1, clip: 1, reload: 1.6, spread: 0.008, range: 11, pen: 0, kick: 0.01, kickH: 0, rp: RP.light, sound: null, shell: null, shape: 'pistol', price: 700, ammoPrice: 120, ammoPack: 6, tier: 1, hold: 7, attach: { rail: ['laser'] }, quiet: true, desc: 'Fires barbed darts on wires. Puts anyone down for a few seconds, alive.' }),

  grenade: W({ id: 'grenade', name: 'Frag Grenade', maker: 'M-26 pattern', cls: 'thrown', thrown: 'frag', dmg: 220, radius: 8.5, fuse: 2.3, rate: 1.0, shape: 'grenade', price: 380, ammoPack: 1, icon: '💣', tier: 3, desc: 'Pull the pin, count to two.' }),
  sticky: W({ id: 'sticky', name: 'Sticky Bomb', maker: 'Improvised', cls: 'thrown', thrown: 'sticky', dmg: 250, radius: 8, rate: 0.7, shape: 'grenade', price: 520, ammoPack: 1, icon: '◉', tier: 4, desc: 'Sticks to walls, cars and people. Press reload to detonate every one you have placed.' }),
  molotov: W({ id: 'molotov', name: 'Molotov', maker: 'Bay Lager bottle', cls: 'thrown', thrown: 'molotov', dmg: 30, radius: 3.6, burn: 9, rate: 0.9, shape: 'grenade', price: 120, ammoPack: 1, icon: '🔥', tier: 2, desc: 'A bottle of fuel and a rag. Sets people, cars and spilled petrol alight.' }),
  smoke: W({ id: 'smoke', name: 'Smoke Grenade', maker: 'M-18 pattern', cls: 'thrown', thrown: 'smoke', dmg: 0, radius: 6, fuse: 1.6, burn: 18, rate: 0.9, shape: 'grenade', price: 160, ammoPack: 1, icon: '☁', tier: 2, desc: 'A thick wall of smoke. Nobody shoots what they cannot see.' }),
  mine: W({ id: 'mine', name: 'Proximity Mine', maker: 'Volkov Industrial', cls: 'thrown', thrown: 'mine', dmg: 260, radius: 7, rate: 0.9, shape: 'grenade', price: 800, ammoPack: 1, icon: '⊕', tier: 5, desc: 'Arms on the ground after two seconds. Anyone or anything that rolls over it goes up.' }),
};
// every id, in wheel order (category, then price)
export const WEAPON_ORDER = Object.keys(WEAPONS).sort((a, b) => (WEAPONS[a].slot - WEAPONS[b].slot) || ((WEAPONS[a].price || 0) - (WEAPONS[b].price || 0)));
export const RANGED_IDS = WEAPON_ORDER.filter((id) => WEAPONS[id].ranged);

// ---- attachments: slot, price, what they do (applied in statsFor)
export const ATTACH = {
  supp: { slot: 'muzzle', name: 'Suppressor', price: 1400, desc: 'Muffles the report and hides the flash. Police and gangs hear it from a fraction of the distance. A little less range.' },
  ext: { slot: 'mag', name: 'Extended Magazine', price: 900, desc: 'More rounds before a reload. Slightly slower to swap.' },
  dot: { slot: 'optic', name: 'Red-Dot Sight', price: 700, desc: 'A clean aiming point. Tighter shots when aimed, a little more zoom.' },
  x2: { slot: 'optic', name: '2× Scope', price: 1200, desc: 'Low-power magnified optic for mid-range work.' },
  x4: { slot: 'optic', name: '4× Scope', price: 2200, desc: 'Combat scope: pin targets across a street.' },
  x8: { slot: 'optic', name: '8× Scope', price: 3800, desc: 'Long-range glass. Hold your breath (sprint key) to steady it.' },
  grip: { slot: 'under', name: 'Vertical Grip', price: 650, desc: 'Cuts recoil and sway by about a third.' },
  light: { slot: 'rail', name: 'Tactical Light', price: 500, desc: 'A real beam. Comes on by itself in the dark while you aim.' },
  laser: { slot: 'rail', name: 'Laser Sight', price: 850, desc: 'Visible red beam. Much tighter hip fire.' },
};
export const SLOT_NAMES = { muzzle: 'Muzzle', mag: 'Magazine', optic: 'Optic', under: 'Underbarrel', rail: 'Rail' };
// optics: field of view when aimed, and whether the full-screen scope overlay is used
export const OPTICS = { none: { fov: 0 }, dot: { fov: 0, dot: true, spread: 0.85 }, x2: { fov: 26, scope: true, spread: 0.7 }, x4: { fov: 13, scope: true, spread: 0.55 }, x8: { fov: 6.5, scope: true, spread: 0.4, sway: true } };

// ---- finishes: colour applied to the tintable parts, plus how shiny the metal gets. weaponmodels.js reads these.
export const FINISHES = {
  factory: { name: 'Factory', price: 0, c: null },
  black: { name: 'Night Black', price: 300, c: 0x16171a, m: 0.4, r: 0.5 },
  olive: { name: 'Olive Drab', price: 400, c: 0x4a5236, m: 0.05, r: 0.75 },
  tan: { name: 'Desert Tan', price: 400, c: 0xa28b63, m: 0.05, r: 0.75 },
  urban: { name: 'Urban Grey', price: 450, c: 0x6a6e74, m: 0.25, r: 0.6, camo: 1 },
  crimson: { name: 'Crimson', price: 900, c: 0x7a1414, m: 0.35, r: 0.35 },
  arctic: { name: 'Arctic', price: 900, c: 0xd8dde2, m: 0.1, r: 0.55, camo: 2 },
  cobalt: { name: 'Cobalt Anodised', price: 1400, c: 0x1e3c7a, m: 0.75, r: 0.25 },
  chrome: { name: 'Mirror Chrome', price: 3200, c: 0xd8dce0, m: 1.0, r: 0.06 },
  gold: { name: 'Gold Plate', price: 6500, c: 0xd8a83a, m: 1.0, r: 0.16 },
};
export const FINISH_ORDER = Object.keys(FINISHES);

// ---- effective stats for a weapon with attachments fitted. mods = { muzzle, mag, optic, under, rail } (attachment ids)
const _cache = new Map();
export function statsFor(id, mods) {
  const b = WEAPONS[id] || WEAPONS.fists; if (!b.ranged || !mods) return b;
  const key = id + '|' + (mods.muzzle || '') + (mods.mag || '') + (mods.optic || '') + (mods.under || '') + (mods.rail || '');
  let s = _cache.get(key); if (s) return s;
  s = Object.assign({}, b); s.base = b; s.mods = mods;
  const optic = mods.optic || b.optic || 'none'; s.opticId = optic; s.opticDef = OPTICS[optic] || OPTICS.none;
  if (mods.muzzle === 'supp') { s.supp = true; s.range = b.range * 0.9; s.fall = b.fall && [b.fall[0] * 0.85, b.fall[1] * 0.9, b.fall[2]]; s.kick = b.kick * 0.9; }
  if (mods.mag === 'ext') { s.clip = Math.round(b.clip * (b.cls === 'shotgun' ? 1.5 : b.cls === 'heavy' ? 1.5 : b.cls === 'precision' ? 1.6 : 1.6)); s.reload = b.reload * 1.12; }
  if (mods.under === 'grip') { s.kick = s.kick * 0.68; s.kickH = s.kickH * 0.62; s.gripped = true; }
  if (mods.rail === 'laser') { s.laser = true; s.hipMul = 0.6; }
  if (mods.rail === 'light') s.light = true;
  s.aimSpread = (s.opticDef.spread || 1);
  _cache.set(key, s); return s;
}
// the normalised numbers the shop and the workshop draw as bars
export function statBars(s) {
  if (!s.ranged) return [['Damage', (s.dmg || 0) / 60], ['Speed', Math.min(1, 0.36 / (s.rate || 0.5))], ['Reach', (s.range || 1.5) / 2.2]];
  const per = (s.dmg || 0) * (s.pellets || 1);
  return [['Damage', Math.min(1, per / 190)], ['Fire rate', Math.min(1, 0.07 / s.rate)], ['Accuracy', Math.max(0.05, 1 - (s.spread * (s.aimSpread || 1)) / 0.09)], ['Range', Math.min(1, s.range / 300)], ['Control', Math.max(0.05, 1 - (s.kick || 0) / 0.09)], ['Capacity', Math.min(1, (s.clip || 1) / 100)]];
}

// ---- who carries what. Police by wanted level and unit, gangs by faction. Generic ids from missions are kept as the
// weapon class and upgraded to a faction's taste, so every crew sounds and fights a little differently.
export function copLoadout(level, unit = 'patrol') {
  const r = Math.random();
  if (unit === 'swat') return level >= 5 ? (r < 0.35 ? 'battlerifle' : r < 0.7 ? 'rifle' : r < 0.85 ? 'autoshotgun' : 'smg2') : (r < 0.5 ? 'rifle' : r < 0.7 ? 'smg2' : r < 0.85 ? 'bullpup' : 'autoshotgun');
  if (unit === 'fed') return r < 0.4 ? 'bullpup' : r < 0.7 ? 'smg2' : r < 0.85 ? 'marksman' : 'rifle';
  if (unit === 'heli') return level >= 5 ? 'marksman' : 'rifle';
  if (unit === 'block') return level >= 4 ? (r < 0.45 ? 'rifle' : r < 0.75 ? 'shotgun' : 'pistol45') : (r < 0.5 ? 'shotgun' : 'pistol');
  // patrol officers
  if (level <= 1) return r < 0.8 ? 'pistol' : 'pistol45';
  if (level === 2) return r < 0.55 ? 'pistol' : r < 0.8 ? 'shotgun' : 'pistol45';
  if (level === 3) return r < 0.35 ? 'pistol' : r < 0.7 ? 'shotgun' : r < 0.85 ? 'smg' : 'pistol45';
  return r < 0.3 ? 'smg' : r < 0.6 ? 'shotgun' : r < 0.8 ? 'rifle' : 'pistol45';
}
const GANG = {
  hale: { pistol: ['pistol45', 'pistol', 'pistol45'], smg: ['smg2', 'smg'], rifle: ['bullpup', 'rifle'], shotgun: ['autoshotgun', 'shotgun'] },
  kozak: { pistol: ['revolver', 'pistol45', 'pistol'], smg: ['smg', 'mpistol'], rifle: ['battlerifle', 'rifle', 'rifle'], shotgun: ['shotgun', 'sawnoff'] },
  street: { pistol: ['pistol', 'mpistol', 'revolver', 'pistol'], smg: ['mpistol', 'smg'], rifle: ['rifle'], shotgun: ['sawnoff', 'shotgun'], knife: ['knife', 'machete'], bat: ['bat', 'crowbar', 'golf'] },
};
export function gangWeapon(faction, weapon) {
  if (!weapon || weapon === 'fists' || !WEAPONS[weapon] || faction === 'police' || faction === 'ally' || faction === 'security') return weapon;
  const T = GANG[faction] || GANG.street, opts = T[weapon];
  if (!opts || Math.random() < 0.35) return weapon;
  return opts[Math.floor(Math.random() * opts.length)];
}
// the fixed kit an NPC's gun is drawn with (SWAT carbines carry lights and dots)
export function npcMods(id, faction) {
  const w = WEAPONS[id]; if (!w || !w.ranged) return null;
  if (faction === 'police' && (w.cls === 'rifle' || id === 'smg2' || id === 'autoshotgun')) return { optic: w.attach && w.attach.optic && w.attach.optic.includes('dot') ? 'dot' : undefined, rail: w.attach && w.attach.rail && w.attach.rail.includes('light') ? 'light' : undefined, under: w.attach && w.attach.under && w.attach.under.length ? 'grip' : undefined };
  return null;
}
