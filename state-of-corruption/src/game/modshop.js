// Mod shops: three garages with branded bay doors (Sparkplug Sal's in the Narrows, Torque & Temper in Ironside, Chrome
// Coast Customs on Azure Beach). Drive up to the bay and the door rolls up; drive in and the car rolls onto the lift in
// the workshop (world/modshopint.js) while the crew works around it. The screen (ui/modui.js) previews every part live
// on the car with an orbiting camera that frames the part being browsed; buying applies it, leaving puts back anything
// that wasn't bought. Performance parts set v.perf / v.tune (game/tuning.js). A car you spend money on becomes yours:
// it is registered with the garages (game/garage.js) with its mods and tune, insured, and kept across saves.
// Out on the street, people notice a loud car (BARKS car*), and the crew have opinions (BARKS mod*).
import * as THREE from 'three';
import { G } from '../g.js';
import { POI, groundHeight } from '../world/map.js';
import { Builder, lin } from '../world/geo.js';
import { MATS } from '../world/city.js';
import { VT, MOD_SLOTS, FINISHES } from '../entities/vehicleTypes.js';
import { BARKS } from '../entities/peds.js';
import { randomLook } from '../entities/character.js';
import { WS, buildWorkshop, paintSigns } from '../world/modshopint.js';
import { ModUI } from '../ui/modui.js';
import * as TU from './tuning.js';
import { clamp, damp, dampAngle, pick, rand, chance, dist2, fmtMoney } from '../util.js';

export const BRANDS = {
  mod1: { sign: "SPARKPLUG SAL'S", short: "SAL'S", tag: 'Est. whenever · Cash preferred', accent: 0xff6a1a, accent2: 0xffd23d, boss: 'SAL', greet: 'modGreetSal', overall: 0x2a3a5a, light: 0xffe4c4, bossLook: { skin: 0xc68a5c, hair: 0x9a9a98, bald: true, bulk: 1.18, height: 0.97, female: false, beard: 'full' },
    posters: ['WE FIX WHAT|YOUR COUSIN|DID', "TODAY'S SPECIAL|WHATEVER FELL|OFF A TRUCK", "NO, WE DON'T|DO PAYMENT|PLANS", 'EMPLOYEE OF|THE MONTH|SAL (AGAIN)'], door: ['#3a4048', '#ff6a1a'], night: '#ff8a3d' },
  mod2: { sign: 'TORQUE & TEMPER', short: 'T&T', tag: 'Heavy metal · Heavier invoices', accent: 0xffc414, accent2: 0x1c1c1e, boss: 'DEZ', greet: 'modGreetTorque', overall: 0x3a3c40, light: 0xfff0d8, bossLook: { skin: 0x7a4a2c, hair: 0x101010, bulk: 1.2, height: 1.04, female: false, beard: 'stubble' },
    posters: ["TORQUE IS CHEAP|LABOUR|ISN'T", "IF IT WON'T FIT|GET A|BIGGER HAMMER", 'SAFETY FIRST|SAFETY SECOND|THEN TORQUE', 'DAYS WITHOUT|AN INCIDENT|0'], door: ['#2a2c30', '#ffc414'], night: '#ffd23d' },
  mod3: { sign: 'CHROME COAST CUSTOMS', short: 'CHROME', tag: 'Look rich · Drive richer', accent: 0x18d8d0, accent2: 0xff4aa0, boss: 'MARISOL', greet: 'modGreetChrome', overall: 0xe8e8ec, light: 0xeef8ff, bossLook: { skin: 0xc68a5c, hair: 0x2a1a10, female: true, longHair: true, height: 0.92 },
    posters: ["IF IT DOESN'T|SHINE|IT DOESN'T SHIP", 'MATTE IS|A LIFESTYLE|NOT A PHASE', 'YOUR EX WILL|SEE THIS CAR|WE PROMISE', 'NO TOWELS|NO SAND|NO REFUNDS'], door: ['#e8e8ec', '#18d8d0'], night: '#3df0ff' },
};
const PI = Math.PI;
const hexs = (n) => '#' + (n >>> 0).toString(16).padStart(6, '0');
const say = (key) => { const a = BARKS[key]; return a ? pick(a) : key; };
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

// ---- the menu tree: categories, and in each the part lists (leaves)
const FIN_LABEL = { gloss: 'Gloss', metallic: 'Metallic', pearl: 'Pearlescent', matte: 'Matte', chrome: 'Chrome', satin: 'Satin' };
const FIN_DESC = { gloss: 'Wet look, factory spec.', metallic: 'Fine flake that catches the streetlights.', pearl: 'Two colours in one coat. Set the flip colour under Pearl Colour.', matte: 'No shine, all menace. Do not machine-wash.', chrome: 'Visible from orbit. The police will love it.', satin: 'Somewhere between gloss and good taste.' };
const LEAF = {
  finish: { label: 'Paint Finish', cat: 'respray', view: 'paint', kind: 'mod', vals: FINISHES, name: (v) => FIN_LABEL[v], desc: (v) => FIN_DESC[v] },
  color: { label: 'Primary Colour', cat: 'respray', view: 'paint', kind: 'mod', grid: 'paint' },
  color2: { label: 'Secondary / Pearl', cat: 'respray', view: 'paint', kind: 'mod', grid: 'paint' },
  rim: { label: 'Rims', cat: 'wheels', view: 'wheel', kind: 'mod', name: (v) => TU.RIM_NAMES[v] || v, desc: (v) => v === 'stock' ? 'The wheels it left the factory on.' : `${TU.MAKERS.rim} ${TU.RIM_NAMES[v]}. Forged, balanced and very easy to steal.` },
  rimColor: { label: 'Rim Colour', cat: 'wheels', view: 'wheel', kind: 'mod', grid: 'rim' },
  tyre: { label: 'Tyre Profile', cat: 'wheels', view: 'wheel', kind: 'mod', name: (v) => ({ stock: 'Factory', low: 'Low Profile', offroad: 'Off-Road' })[v], desc: (v) => ({ stock: 'Sensible rubber for sensible people.', low: 'Thin sidewalls. Looks fast, feels every pothole.', offroad: 'Chunky tread for kerbs, dirt and other bad decisions.' })[v] },
  tyreLetters: { label: 'Tyre Lettering', cat: 'wheels', view: 'wheel', kind: 'mod', name: (v) => (v === 'on' ? 'Lettered Sidewalls' : 'Plain Sidewalls'), desc: (v) => (v === 'on' ? `Raised ${TU.MAKERS.bpt} lettering. Strangers will read your tyres.` : 'Blacked out. Mysterious.') },
  bpt: { label: 'Bulletproof Tyres', cat: 'armour', view: 'wheel', kind: 'perf' },
  spoiler: { label: 'Spoiler', cat: 'body', view: 'rear', kind: 'mod', name: (v) => ({ stock: 'Factory', none: 'Remove', lip: 'Lip Spoiler', duck: 'Ducktail', wing: 'GT Wing', swan: 'Swan-Neck Wing' })[v], desc: (v) => ({ stock: 'As designed.', none: 'Clean boot lid. The minimalist flex.', lip: 'A subtle lip. Says "I know things".', duck: 'Kicked-up tail. Classic, a little smug.', wing: 'Proper downforce, in theory.', swan: 'Hangs from the top like a race car. Blocks the rear view entirely.' })[v] },
  bumperF: { label: 'Front Bumper', cat: 'body', view: 'front', kind: 'mod', name: (v) => ({ stock: 'Factory', sport: 'Sport Splitter', rugged: 'Rugged Bar' })[v], desc: (v) => ({ stock: 'Crumple zone included.', sport: 'Low splitter. Eats speed bumps for breakfast.', rugged: 'Steel bar. Pushes things out of the way, people included.' })[v] },
  bumperR: { label: 'Rear Bumper', cat: 'body', view: 'rear', kind: 'mod', name: (v) => ({ stock: 'Factory', sport: 'Sport Diffuser', rugged: 'Rugged Step' })[v], desc: (v) => ({ stock: 'Keeps the number plate on.', sport: 'Diffuser fins. Does something aerodynamic, allegedly.', rugged: 'A step and a tow point. For towing, or being towed.' })[v] },
  skirts: { label: 'Side Skirts', cat: 'body', view: 'side', kind: 'mod', name: (v) => ({ stock: 'Factory', sport: 'Sport Skirts', wide: 'Widebody Skirts' })[v], desc: (v) => ({ stock: 'Stock sills.', sport: 'Lower sills. The car looks like it is crouching.', wide: 'Flared and wide. Parking is now a team sport.' })[v] },
  bonnet: { label: 'Bonnet', cat: 'body', view: 'bonnet', kind: 'mod', name: (v) => ({ stock: 'Factory', vented: 'Vented', scooped: 'Scooped', carbon: 'Carbon Fibre' })[v], desc: (v) => ({ stock: 'Metal. Flat. Fine.', vented: 'Heat extractor vents. Steam comes out in a good way.', scooped: 'A scoop for the intake, or the look of one.', carbon: 'Woven carbon, clear-coated. Weighs nothing, costs plenty.' })[v] },
  cage: { label: 'Roll Cage', cat: 'body', view: 'interior', kind: 'mod', name: (v) => (v === 'cage' ? 'Roll Cage' : 'None'), desc: (v) => (v === 'cage' ? 'Six-point cage. Passengers climb in like it is a jungle gym.' : 'Room for passengers and their opinions.') },
  livery: { label: 'Livery', cat: 'livery', view: 'side', kind: 'mod', name: (v) => ({ none: 'None', stripes: 'Racing Stripes', race: 'Race Numbers', flames: 'Flames', shards: 'Shards' })[v], desc: (v) => ({ none: 'Paint only.', stripes: 'Twin stripes in the secondary colour. Goes faster. Visually.', race: 'Numbers and roundels, like a track car on day release.', flames: 'Hand-laid flames. The car is now officially on fire, aesthetically.', shards: 'Broken-glass geometry. Art school dropout energy.' })[v] },
  tint: { label: 'Window Tint', cat: 'tint', view: 'side', kind: 'mod', name: (v) => ({ none: 'None', light: 'Light Smoke', dark: 'Dark Smoke', limo: 'Limo' })[v], desc: (v) => ({ none: 'Everybody can see in. Everybody.', light: `${TU.MAKERS.tint} light smoke. Hides the sandwich wrappers.`, dark: 'Dark smoke. Cops squint, then pull you over anyway.', limo: 'Near black. Nobody knows who is inside. Neither do you at night.' })[v] },
  neon: { label: 'Neon Underglow', cat: 'neon', view: 'under', kind: 'mod', grid: 'neon' },
  headlight: { label: 'Headlights', cat: 'headlight', view: 'lights', kind: 'mod', name: (v) => ({ white: 'Halogen White', xenon: 'Xenon Blue', yellow: 'Amber Yellow' })[v], desc: (v) => ({ white: 'Warm and honest.', xenon: `${TU.MAKERS.light} xenons. Oncoming drivers will hate you specifically.`, yellow: 'Selective yellow. Cuts through fog and through conversations.' })[v] },
  plate: { label: 'Number Plate', cat: 'plate', view: 'plate', kind: 'mod', name: (v) => ({ valencia: 'Port Valencia', classic: 'Classic Black', vanity: 'Vanity' })[v], desc: (v) => ({ valencia: 'State issue. Forgettable, which is the point.', classic: 'Black and silver. Old money pretending to be old.', vanity: 'Custom lettering. A confession on the back of your car.' })[v] },
  engine: { label: 'Engine', cat: 'perf', view: 'bonnet', kind: 'perf' }, trans: { label: 'Transmission', cat: 'perf', view: 'side', kind: 'perf' }, brakes: { label: 'Brakes', cat: 'perf', view: 'wheel', kind: 'perf' },
  susp: { label: 'Suspension', cat: 'perf', view: 'stance', kind: 'perf' }, turbo: { label: 'Turbo', cat: 'perf', view: 'bonnet', kind: 'perf' }, armour: { label: 'Armour', cat: 'armour', view: 'home', kind: 'perf' },
  repair: { label: 'Repair', cat: 'service', view: 'home', kind: 'service' }, wash: { label: 'Wash', cat: 'service', view: 'paint', kind: 'service' },
};
const PERF_DESC = {
  engine: ['Factory engine, factory manners.', 'A Vantor remap and an air filter that isn\'t full of leaves. +8% power.', 'Hotter cams, freer intake. The neighbours notice before you do. +16% power.', 'Forged internals. The warranty office has been told and is laughing. +25% power.', 'Built for a racetrack you will never visit. Drive accordingly. +35% power.'],
  trans: ['Factory gearbox. Shifts when it feels like it.', 'Shorter throws and crisper shifts. Stronger pull through the gears.', 'Close-ratio box. Second gear finally earns its keep.', 'Straight-cut race gears. It whines like it knows things.'],
  brakes: ['Factory brakes. Stops eventually.', 'Street pads that actually bite. +12% stopping power.', 'Six-piston calipers. Stops like it remembered something. +24%.', 'Carbon-ceramic race brakes. Cost more than your first car. +38%.'],
  susp: ['Factory ride height.', 'Drops it 3 cm. Speed bumps become personal.', 'Stiffer springs, less roll. 5.5 cm lower.', 'Coilovers, corner-weighted. 8 cm lower, flat through bends.', 'Slammed: 10.5 cm lower. The kerb is now your enemy.'],
  turbo: ['Naturally aspirated. Breathes like a person.', 'Spoolwright turbocharger. +12% power. The whistle is free.'],
  armour: ['No armour. Doors made of hope.', 'Plateline composite panels. Takes 20% off every hit.', 'Thicker plate, 35% less damage.', 'Ballistic liner in the doors. 47% less damage.', 'Steel-and-ceramic plate. 57% less damage. Corners like a sofa.', 'Full Plateline. 64% less damage. A bank vault with opinions.'],
  bpt: ['Standard rubber. Pops like a balloon.', 'Tredda run-flats. Shoot them, spike them, they keep rolling. Explosions still win.'],
};
const CATS = [
  { id: 'respray', label: 'Respray', icon: '◐', kids: ['finish', 'color', 'color2'], view: 'paint' },
  { id: 'wheels', label: 'Wheels', icon: '◎', kids: ['rim', 'rimColor', 'tyre', 'tyreLetters'], view: 'wheel' },
  { id: 'body', label: 'Body Kit', icon: '▲', kids: ['spoiler', 'bumperF', 'bumperR', 'skirts', 'bonnet', 'cage'], view: 'home' },
  { id: 'livery', label: 'Livery', icon: '≋', leaf: 'livery', view: 'side' },
  { id: 'tint', label: 'Window Tint', icon: '▥', leaf: 'tint', view: 'side' },
  { id: 'neon', label: 'Neon', icon: '✺', leaf: 'neon', view: 'under' },
  { id: 'headlight', label: 'Headlights', icon: '☀', leaf: 'headlight', view: 'lights' },
  { id: 'plate', label: 'Plates', icon: '▭', leaf: 'plate', view: 'plate' },
  { id: 'perf', label: 'Performance', icon: '⚡', kids: ['engine', 'trans', 'brakes', 'susp', 'turbo'], view: 'home' },
  { id: 'armour', label: 'Armour', icon: '⬢', kids: ['armour', 'bpt'], view: 'home' },
  { id: 'service', label: 'Repair & Wash', icon: '✚', kids: ['repair', 'wash'], view: 'home' },
];
const BUY_BARK = { finish: 'modBuyPaint', color: 'modBuyPaint', color2: 'modBuyPaint', livery: 'modBuyPaint', rim: 'modBuyWheels', rimColor: 'modBuyWheels', tyre: 'modBuyWheels', tyreLetters: 'modBuyWheels', spoiler: 'modBuyBody', bumperF: 'modBuyBody', bumperR: 'modBuyBody', skirts: 'modBuyBody', bonnet: 'modBuyBody', cage: 'modBuyBody', neon: 'modBuyNeon', engine: 'modBuyPerf', trans: 'modBuyPerf', brakes: 'modBuyPerf', susp: 'modBuyPerf', turbo: 'modBuyPerf', armour: 'modBuyArmour', bpt: 'modBuyArmour' };
// camera presets around the car: yaw from the nose (+ = towards the left side), height above the car, distance, look-at (local lx, ly, lz)
const VIEWS = {
  home: (s) => ({ yaw: 0.74, h: 1.75, dist: 6.6, look: [0, 0.55, 0] }),
  paint: (s) => ({ yaw: 0.95, h: 2.1, dist: 6.4, look: [0, 0.6, -0.1 * s.L] }),
  front: (s) => ({ yaw: 0.3, h: 1.0, dist: 4.9, look: [0, 0.45, s.L * 0.3] }),
  rear: (s) => ({ yaw: PI - 0.42, h: 1.65, dist: 5.2, look: [0, s.H * 0.62, -s.L * 0.3] }),
  side: (s) => ({ yaw: PI / 2 - 0.1, h: 1.1, dist: 5.9, look: [0, 0.6, 0] }),
  stance: (s) => ({ yaw: PI / 2 - 0.3, h: 0.55, dist: 6.0, look: [0, 0.35, 0] }),
  wheel: (s) => ({ yaw: 1.05, h: 0.65, dist: 3.0, look: [s.W * 0.46, s.wr, s.wb * 0.5] }),
  bonnet: (s) => ({ yaw: 0.45, h: 2.7, dist: 4.8, look: [0, s.H * 0.62, s.L * 0.22] }),
  under: (s) => ({ yaw: 0.95, h: 0.34, dist: 6.2, look: [0, 0.22, 0] }),
  interior: (s) => ({ yaw: 1.35, h: 1.5, dist: 3.9, look: [0, s.H * 0.72, -0.1] }),
  lights: (s) => ({ yaw: 0.24, h: 0.85, dist: 4.3, look: [0, 0.62, s.L * 0.45] }),
  plate: (s) => ({ yaw: PI - 0.14, h: 0.85, dist: 4.1, look: [0, 0.55, -s.L * 0.47] }),
};

export class ModShops {
  constructor(scene) {
    this._TU = TU; this.scene = scene; this.ui = new ModUI(); this.ws = null; this.S = null; this.commentT = 8; this.helpT = 0;
    this.shops = Object.keys(BRANDS).filter((id) => POI[id]).map((id) => this._shopFrame(id));
    for (const sh of this.shops) this._exterior(sh);
    for (const sh of this.shops) G.markers.add({ x: sh.zone.x, z: sh.zone.z, r: 0.01, style: 'hidden', blip: { type: 'mod' }, when: () => !G.player.interior });
  }
  // the frontage: door point, outward normal, along-facade tangent (a viewer's right), the drive-in zone and the way out
  _shopFrame(id) {
    const p = POI[id], d = p.dir, T = { x: d.z, z: -d.x }, D = p.door, y0 = groundHeight(D.x + d.x * 0.5, D.z + d.z * 0.5);
    const at = (u, n) => ({ x: D.x + T.x * u + d.x * n, z: D.z + T.z * u + d.z * n });
    return { id, brand: BRANDS[id], poi: p, D, d, T, y0, at, zone: at(0, 3.0), exit: at(0, 3.6), exitYaw: p.faceYaw, open: 0, want: 0, ext: null };
  }

  // ---------------------------------------------------------------- outside: portal, roll-up door, signs, lamps, driveway
  _exterior(sh) {
    const b = new Builder(), { d, T, y0, brand } = sh, P = (u, n) => sh.at(u, n);
    // an oriented box in facade coords: u along the facade, n out of it, y up
    const ob = (mat, u0, u1, n0, n1, ya, yb, hex, m = 1.2) => {
      const c = Array.isArray(hex) ? hex : lin(hex, m), a = P((u0 + u1) / 2, (n0 + n1) / 2), hw = Math.abs(u1 - u0) / 2, hd = Math.abs(n1 - n0) / 2, yaw = Math.atan2(d.x, d.z);
      b.rbox(mat, a.x, a.z, hw, hd, ya, yb, yaw, c, 3);
    };
    const W = 3.3, H = 4.5;
    // portal: pillars, header, fascia band in the brand colour, kick plates
    for (const s of [-1, 1]) { ob('concrete', s * (W + 0.05), s * (W + 0.7), 0, 0.35, y0, y0 + H + 0.4, 0x7a7c80); ob('nightglow', s * (W + 0.06), s * (W + 0.12), 0.36, 0.38, y0 + 0.4, y0 + H, lin(brand.accent, 2.2)); for (let k = 0; k < 4; k++) ob('flat', s * (W + 0.05), s * (W + 0.7), 0.36, 0.38, y0 + k * 0.25, y0 + k * 0.25 + 0.125, k % 2 ? 0x141416 : 0xe8c020); }
    ob('concrete', -W - 0.7, W + 0.7, 0, 0.4, y0 + H, y0 + H + 0.45, 0x6a6c70);
    ob('flat', -W - 0.9, W + 0.9, 0, 0.3, y0 + H + 0.45, y0 + H + 2.7, brand.accent2 === 0x1c1c1e ? 0x1c1c1e : 0x16171a);
    ob('nightglow', -W - 0.9, W + 0.9, 0.3, 0.34, y0 + H + 0.45, y0 + H + 0.52, lin(brand.accent, 2.4)); ob('nightglow', -W - 0.9, W + 0.9, 0.3, 0.34, y0 + H + 2.63, y0 + H + 2.7, lin(brand.accent, 2.4));
    // gooseneck lamps over the sign
    for (const s of [-1, 0, 1]) { const a = P(s * 3.2, 0.3), c = P(s * 3.2, 0.95); b.beam('flat', a.x, y0 + H + 2.75, a.z, c.x, y0 + H + 3.05, c.z, 0.07, lin(0x2a2c30)); b.cyl('nightglow', c.x, c.z, 0.16, 0.05, y0 + H + 2.82, y0 + H + 3.02, 8, lin(0xfff0d0, 2.5)); G.props.addGlow(c.x, y0 + H + 2.85, c.z, 0xffe8c8, 4); }
    // driveway apron across the sidewalk with chevrons pointing in
    const g0 = groundHeight(P(0, 2).x, P(0, 2).z);
    ob('concrete', -W, W, 0.05, 3.9, g0 - 0.02, g0 + 0.018, 0x5a5c60);
    for (const n of [1.0, 2.0, 3.0]) for (const s of [-1, 1]) { const a = P(s * 0.9, n), c = P(0, n - 0.55); b.beam('flat', a.x, g0 + 0.03, a.z, c.x, g0 + 0.03, c.z, 0.16, lin(brand.accent === 0x18d8d0 ? 0xf0f0f0 : 0xe8c020, 1.2)); }
    // a tyre stack and an oil drum beside the bay
    { const a = P(W + 1.6, 0.9); for (let k = 0; k < 4; k++) b.cyl('flat', a.x, a.z, 0.36, 0.36, y0 + k * 0.24, y0 + k * 0.24 + 0.22, 12, lin(0x141416)); const c = P(-W - 1.5, 0.8); b.cyl('metal', c.x, c.z, 0.3, 0.3, y0, y0 + 0.9, 12, lin(brand.accent, 1.1)); }
    const grp = new THREE.Group(); grp.name = 'modshop ' + sh.id; b.build(MATS, grp, {});
    // painted atlas: the big sign, the blade sign, the door, the lit garage seen through the open door
    const cv = document.createElement('canvas'); cv.width = cv.height = 1024; this._paintExterior(cv, sh);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const signMat = new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.3 });
    const doorMat = new THREE.MeshLambertMaterial({ map: tex });
    const backMat = new THREE.MeshBasicMaterial({ map: tex });
    const yaw = Math.atan2(d.x, d.z);
    const plane = (mat, cell, u, n, y, w, h, rotY = 0) => {
      const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, [cx, cy, cw, ch] = cell; for (let i = 0; i < uv.count; i++) uv.setXY(i, (cx + uv.getX(i) * cw) / 1024, 1 - (cy + (1 - uv.getY(i)) * ch) / 1024);
      const m = new THREE.Mesh(g, mat), a = P(u, n); m.position.set(a.x, y, a.z); m.rotation.y = yaw + rotY; grp.add(m); return m;
    };
    plane(signMat, [0, 0, 1024, 256], 0, 0.36, y0 + H + 1.58, 7.6, 1.9);
    // the blade sign stands out from the wall, readable from both directions along the street
    for (const sg of [1, -1]) { const bl = plane(signMat, [0, 256, 1024, 160], W + 2.4, 1.0, y0 + H - 0.2, 3.8, 0.62); bl.rotation.set(0, yaw + sg * PI / 2, sg * PI / 2); const o = sh.at(W + 2.4 + sg * 0.012, 1.0); bl.position.x = o.x; bl.position.z = o.z; }
    { const box = new THREE.Mesh(new THREE.BoxGeometry(0.04, 4.0, 0.7), new THREE.MeshLambertMaterial({ color: 0x16171a })); const o = sh.at(W + 2.4, 1.0); box.position.set(o.x, y0 + H - 0.2, o.z); box.rotation.y = yaw; grp.add(box);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.4), box.material); const o2 = sh.at(W + 2.4, 0.6); arm.position.set(o2.x, y0 + H + 1.85, o2.z); arm.rotation.y = yaw; grp.add(arm); }
    plane(backMat, [512, 416, 512, 512], 0, 0.06, y0 + H / 2, W * 2, H);
    const door = plane(doorMat, [0, 416, 512, 512], 0, 0.1, y0 + H / 2, W * 2, H);
    G.scene.add(grp);
    sh.ext = { grp, door, signMat, H, y0, uv: door.geometry.attributes.uv.array.slice() };
    // the door doubles as a collider while it is shut (the building behind it is solid anyway)
  }
  _paintExterior(cv, sh) {
    const x = cv.getContext('2d'), B = sh.brand, a = hexs(B.accent), a2 = hexs(B.accent2), HF = '"Bebas Neue","Arial Narrow",Impact,sans-serif', BF = '"Rajdhani","Trebuchet MS",sans-serif';
    const fit = (t, max, size, font = HF) => { x.font = `bold ${size}px ${font}`; while (x.measureText(t).width > max && size > 10) { size -= 2; x.font = `bold ${size}px ${font}`; } return size; };
    const txt = (t, px, py, size, col, font = HF, glow = 0) => { x.font = `bold ${size}px ${font}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = col; x.shadowBlur = glow; x.fillStyle = col; x.fillText(t, px, py); x.shadowBlur = 0; };
    // big sign 1024x256
    x.fillStyle = '#0b0c0f'; x.fillRect(0, 0, 1024, 256); x.strokeStyle = a; x.lineWidth = 8; x.shadowColor = a; x.shadowBlur = 14; x.strokeRect(14, 14, 996, 228); x.shadowBlur = 0;
    txt(B.sign, 512, 108, fit(B.sign, 940, 150), a, HF, 22); txt(B.tag.toUpperCase(), 512, 200, fit(B.tag.toUpperCase(), 860, 40, BF), '#f0f2f6', BF);
    // blade 1024x160 (drawn horizontally, the plane is turned upright)
    x.fillStyle = a2 === '#1c1c1e' ? '#16171a' : '#101114'; x.fillRect(0, 256, 1024, 160); x.strokeStyle = a; x.lineWidth = 6; x.strokeRect(10, 266, 1004, 140);
    txt(B.short + '  ·  MODS  ·  PAINT  ·  ARMOUR', 512, 338, fit(B.short + '  ·  MODS  ·  PAINT  ·  ARMOUR', 960, 84), a, HF, 12);
    // roll-up door 512x512: slats, a brand stripe, a stencilled name, a handle
    const [dc, ds] = B.door; x.fillStyle = dc; x.fillRect(0, 416, 512, 512);
    for (let y = 416; y < 928; y += 24) { const gr = x.createLinearGradient(0, y, 0, y + 24); gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(0.5, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.28)'); x.fillStyle = gr; x.fillRect(0, y, 512, 24); }
    x.fillStyle = ds; x.fillRect(0, 416 + 120, 512, 44); txt(B.short, 256, 416 + 143, fit(B.short, 440, 40), dc === '#e8e8ec' ? '#ffffff' : '#101114');
    x.globalAlpha = 0.35; txt('NO PARKING · BAY IN USE', 256, 416 + 300, 30, dc === '#e8e8ec' ? '#2a2c30' : '#e8e8e8', BF); x.globalAlpha = 1;
    x.fillStyle = '#16171a'; x.fillRect(200, 416 + 470, 112, 14); for (let k = 0; k < 6; k++) { x.fillStyle = `rgba(0,0,0,${0.08 + (k % 3) * 0.04})`; x.fillRect(20 + k * 83, 416 + 380 + (k % 2) * 30, 40, 18); }
    // the lit workshop through the open door 512x512: floor, back wall, the lift, strip lights
    const o = 416, X = 512;
    x.fillStyle = '#2a2c30'; x.fillRect(X, o, 512, 512);
    let gr = x.createLinearGradient(0, o, 0, o + 300); gr.addColorStop(0, '#d8dade'); gr.addColorStop(1, '#a8aab0'); x.fillStyle = gr; x.fillRect(X + 40, o + 40, 432, 270);
    gr = x.createLinearGradient(0, o + 300, 0, o + 512); gr.addColorStop(0, '#7a7c80'); gr.addColorStop(1, '#4a4c50'); x.fillStyle = gr; x.beginPath(); x.moveTo(X + 40, o + 310); x.lineTo(X + 472, o + 310); x.lineTo(X + 512, o + 512); x.lineTo(X, o + 512); x.fill();
    x.strokeStyle = '#e8c020'; x.lineWidth = 5; x.beginPath(); x.moveTo(X + 256, o + 316); x.lineTo(X + 256, o + 512); x.stroke();
    x.fillStyle = a; x.fillRect(X + 40, o + 150, 432, 10);
    for (const lx of [110, 256, 402]) { x.fillStyle = '#ffffff'; x.shadowColor = '#ffffff'; x.shadowBlur = 20; x.fillRect(X + lx - 50, o + 52, 100, 10); x.shadowBlur = 0; }
    x.fillStyle = '#2a5aa8'; for (const px of [150, 362]) x.fillRect(X + px, o + 200, 14, 120); x.fillRect(X + 150, o + 196, 226, 12);
    x.fillStyle = '#3a3e46'; x.fillRect(X + 160, o + 300, 206, 16);
    x.fillStyle = '#5a5e66'; for (let k = 0; k < 6; k++) x.fillRect(X + 60 + k * 26, o + 220, 20, 90 - (k % 3) * 18); // shelves
    for (let k = 0; k < 5; k++) { x.fillStyle = '#16171a'; x.beginPath(); x.arc(X + 430, o + 270 - k * 30, 16, 0, 7); x.fill(); }
    txt(B.short, X + 256, o + 112, 64, a, HF, 14);
  }
  _doorUV(sh, f) { // the door rolls into its drum: only the lower (1-f) of it shows, sitting at the top of the opening
    const m = sh.ext.door, g = m.geometry, uv = g.attributes.uv, pos = g.attributes.position, H = sh.ext.H, k = 1 - f;
    // PlaneGeometry vertices: 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right
    const v0 = 1 - (416 + 512) / 1024, vH = 512 / 1024;
    uv.setY(0, v0 + vH * k); uv.setY(1, v0 + vH * k); uv.setY(2, v0); uv.setY(3, v0); uv.needsUpdate = true;
    pos.setY(0, H / 2); pos.setY(1, H / 2); pos.setY(2, H / 2 - H * k); pos.setY(3, H / 2 - H * k); pos.needsUpdate = true; g.computeBoundingSphere();
    m.visible = k > 0.02;
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const night = G.sky ? G.sky.lampsOn || 0 : 0;
    for (const sh of this.shops) {
      sh.ext.signMat.emissiveIntensity = 0.3 + night * 0.9;
      const tgt = this.S && this.S.sh === sh && this.S.phase === 'in' ? 1 : sh.want;
      const o = sh.open; sh.open = clamp(sh.open + (tgt > sh.open ? dt * 0.9 : -dt * 0.6), 0, 1); if (o !== sh.open || sh._uv === undefined) { sh._uv = 1; this._doorUV(sh, sh.open * 0.92); if ((o === 0 && sh.open > 0) || (o === 1 && sh.open < 1)) if (G.audio) G.audio.playAt('bump', sh.D.x, sh.y0 + 2, sh.D.z, 0.35); }
    }
    if (this.S) this._session(dt); else this._approach(dt);
    this._street(dt);
  }
  // can this vehicle come in? null if yes, else what the crew shouts
  refusal(v) {
    if (!v) return 'Bring a car. We don\'t do shoes.';
    if (G.missions && G.missions.active) return 'Closed for a private job. Come back when you\'re off the clock.';
    if (v.s.police || v.s.lightbar || v.owner0 === 'police' || v.s.armored) return say('modNoCop');
    if (v.mission) return 'That one\'s spoken for. Bring it back when the job\'s done.';
    if (v.exploded || v.dead) return 'That\'s not a car any more. That\'s a scrap ticket.';
    if (v.s.L > 6.5) return 'Too big for the bay. Try a truck stop.';
    if (G.police && G.police.level > 0 && G.police.seen) return 'Lose the cops first. We don\'t repaint in front of an audience.';
    return null;
  }
  _approach(dt) {
    const P = G.player; if (this.helpT > 0) this.helpT -= dt;
    for (const sh of this.shops) sh.want = 0;
    if (G.mode !== 'play' || P.interior || P.dead) return;
    for (const sh of this.shops) {
      const d = dist2(P.x, P.z, sh.zone.x, sh.zone.z); if (d > 24) continue;
      const v = P.inVehicle ? P.vehicle : null, why = this.refusal(v);
      if (v && !why) sh.want = 1;
      if (d < 13 && this.helpT <= 0) { this.helpT = 9; G.hud.help(why ? `<b>${sh.brand.sign}</b> — ${why}` : `<b>${sh.brand.sign}</b> — drive into the bay to customise your ride.`, 4); }
      if (v && !why && d < 3.4 && v.speed < 9 && !P.controlLocked) { const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); if (-(fx * sh.d.x + fz * sh.d.z) > 0.35 && sh.open > 0.6) { this.enter(sh, v); return; } }
    }
  }

  // ---------------------------------------------------------------- the visit
  enter(sh, v) {
    const P = G.player; if (this.S) return;
    P.controlLocked = true; v.awake = false; v.throttle = 0;
    this.S = { sh, v, phase: 'in', t: 0, spent: 0, bought: 0, stack: [], menu: null, leaf: null, cam: null, staff: [], deco: [], idleT: rand(22, 30) };
    if (G.audio) G.audio.play('select', 0.4);
    G.hud.fade(1, 0.55, () => { try { this._inside(); } catch (e) { console.error(e); this._abort(); } });
  }
  _inside() {
    const S = this.S, { sh, v } = S, P = G.player, B = sh.brand;
    if (!this.ws) this.ws = buildWorkshop();
    const ws = this.ws; paintSigns(ws.signCanvas, B); ws.signTex.needsUpdate = true; ws.accentMat.color.setHex(B.accent).multiplyScalar(1.8); ws.group.visible = true;
    P.interior = { id: 'modshop', modshop: true, name: B.sign, x0: WS.x, z0: WS.z, w: WS.w, d: WS.d, exitX: sh.exit.x, exitZ: sh.exit.z, exitYaw: sh.exitYaw, noWeapons: true };
    G.sky.setInterior(true, B.light, 1.12);
    const L = G.interiors.lights; ws.lights.forEach((l, i) => { const Lt = L[i]; if (!Lt) return; Lt.position.set(l[0], l[1], l[2]); Lt.color.setHex(i === 0 ? B.light : l[3]); Lt.intensity = l[4] * 0.4; Lt.distance = 30; });
    // the car on the threshold, settled
    Object.assign(v, { x: ws.door.x, z: ws.door.z, y: 0, yaw: PI, vx: 0, vz: 0, vy: 0, vf: 0, vl: 0, angVel: 0, pitch: 0, roll: 0, bodyPitch: 0, bodyRoll: 0, pitchV: 0, rollV: 0, steer: 0, speed: 0, onGround: true, awake: false, q: null });
    S.mods = { ...(v.mods || {}), color: v.color }; S.perf = { ...TU.STOCK_PERF, ...(v.perf || {}) }; S.mods0 = JSON.parse(JSON.stringify(S.mods)); S.perf0 = { ...S.perf };
    S.liftY = 0; S.liftT = 0.14; S.track = this._track(v);
    this._lift(0);
    this._staff(); this._deco();
    G.hud.setVisible(false);
    G.cam.setCine(_v.set(ws.center.x - 4.4, 1.7, ws.center.z - 4.2), _w.set(v.x, 0.8, v.z - 3), 50);
    S.phase = 'roll'; S.t = 0;
    G.hud.fade(0, 0.6);
  }
  _abort() { const S = this.S; if (!S) return; this.S = null; G.player.controlLocked = false; G.hud.fade(0, 0.3); G.hud.setVisible(true); if (S.v) { S.v.awake = true; } }
  _track(v) { const g = G.vehicles.geo[v.type]; let t = v.s.W * 0.42; if (g && g.wheels && g.wheels.length) t = Math.abs(g.wheels[0][0]); return v.s.kind === 'bike' ? 0.12 : t; }
  _lift(dt) {
    const S = this.S, ws = this.ws; S.liftY = dt ? damp(S.liftY, S.liftT, 2.2, dt) : S.liftT;
    const len = Math.max(4, S.v.s.wb + 1.6);
    ws.runs.forEach((r, i) => { r.position.y = S.liftY; r.position.x = (i ? 1 : -1) * S.track; r.scale.z = len; });
    ws.beams.forEach((b, i) => { b.position.y = S.liftY; b.position.z = (i ? 1 : -1) * Math.min(2.95, len / 2 + 0.2); });
  }
  _staff() {
    const S = this.S, B = S.sh.brand, sp = this.ws.spots;
    const crew = [{ at: sp.greet, anim: 'talk', boss: true }, { at: sp.tyre, anim: 'kneel' }, { at: sp.under, anim: 'idle' }, { at: sp.bench, anim: 'kneel' }, { at: sp.booth, anim: 'carry' }, { at: sp.office, anim: 'phone' }];
    for (const c of crew) {
      const look = randomLook('worker'); Object.assign(look, { shirt: B.overall, pants: B.overall, jacket: 0, sleeves: true, shorts: false, tie: false, hat: c.boss ? 0 : chance(0.5) ? B.accent : 0, shoes: 0x1c1c1e });
      if (c.boss) Object.assign(look, B.bossLook); if (c.anim === 'phone') Object.assign(look, { shirt: 0xe8e4dc, pants: 0x2a2c32, hat: 0 });
      const p = G.peds.spawn({ x: c.at.x, z: c.at.z, y: 0, yaw: c.at.yaw, kind: 'worker', look, role: 'civ', faction: 'civ', weapon: 'fists', state: 'scripted', anim: c.anim, persist: true, health: 80, name: c.boss ? B.boss : 'MECHANIC' });
      p.ch.anim = c.anim; p.idleAnim = c.anim; p.homeY = 0; p.invincible = true; p.interiorId = 'modshop';
      S.staff.push(p); if (c.boss) S.boss = p;
    }
  }
  _deco() {
    const S = this.S, sp = this.ws.spots, types = ['calder', 'okami', 'brigand', 'vesta', 'mesa', 'tempest'];
    const up = G.vehicles.spawn(pick(types.filter((t) => t !== S.v.type)), sp.lift2.x, sp.lift2.z, sp.lift2.yaw, { parked: true, owner: 'parked', locked: true, persist: true });
    up.y = sp.lift2.y; up.awake = false; up.setMods({ ...(TU.flashScore(S.v) > 3 ? { rim: pick(['mesh', 'race', 'split']) } : {}), tint: 'light' }); up.lights = false; S.deco.push(up);
    const bc = G.vehicles.spawn(pick(['okami', 'tempest', 'calder']), sp.boothCar.x, sp.boothCar.z, sp.boothCar.yaw, { parked: true, owner: 'parked', locked: true, persist: true, color: 0x8a8e94 });
    bc.setMods({ finish: 'matte', color: 0x8a8e94, rim: 'steel', tint: 'none' }); bc.awake = false; S.deco.push(bc);
  }
  _session(dt) {
    const S = this.S, v = S.v; S.t += dt;
    if (v.removed) { this._abort(); return; }
    if (S.phase === 'in') { const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), k = Math.max(0, 2.2 - S.t * 2); v.x += fx * k * dt; v.z += fz * k * dt; v.wheelSpin += k * dt / v.s.wr; return; }
    if (S.phase === 'roll') {
      const ws = this.ws, T = 3.0, u = clamp(S.t / T, 0, 1), e = 1 - (1 - u) * (1 - u) * (1 - u), z0 = ws.door.z, z1 = ws.center.z, zp = v.z;
      v.z = z0 + (z1 - z0) * e; v.x = ws.center.x; const ramp = ws.center.z + Math.max(2.4, v.s.wb / 2 + 0.6) + 0.8; v.y = v.z < ramp ? 0.14 * clamp((ramp - v.z) / 0.8, 0, 1) : 0;
      v.wheelSpin += Math.abs(v.z - zp) / v.s.wr; v.bodyPitch = -0.01 * (1 - u);
      G.cam.setCine(_v.set(ws.center.x - 4.6 + u * 0.4, 1.6 + u * 0.3, ws.center.z - 4.8), _w.set(v.x, 0.7, v.z - 0.5), 48);
      if (S.t > 0.4 && !S.greeted) { S.greeted = true; this._say(v.health < v.maxHealth * 0.5 ? 'modGreetWreck' : S.sh.brand.greet); if (S.boss) S.boss.ch.anim = 'talk'; }
      if (u >= 1) { S.phase = 'ui'; v.y = 0.14; if (G.audio) G.audio.playAt('bump', v.x, 0.3, v.z, 0.5); this._openUI(); }
      return;
    }
    if (S.phase === 'ui') {
      this._lift(dt); v.y = S.liftY; v.wheelSpin += 0; v.lights = S.leaf === 'headlight' || (G.sky && G.sky.lampsOn > 0.3);
      this._camera(dt);
      S.idleT -= dt; if (S.idleT <= 0) { S.idleT = rand(26, 40); if (!this.ui.sayT || this.ui.sayT <= 0) this._say('modIdle'); }
      // staff: the boss turns to face the car, the others keep working
      if (S.boss) { S.boss.yaw = Math.atan2(v.x - S.boss.x, v.z - S.boss.z); if (S.boss.talkT > 0) { S.boss.talkT -= dt; if (S.boss.talkT <= 0) S.boss.ch.anim = 'idle'; } }
      this.ui.car(v.s.name, this._carSub(), G.player.money);
    }
  }
  _say(key) { const S = this.S; if (!S) return; const who = S.boss ? S.sh.brand.boss : 'MECHANIC', text = say(key); if (this.ui.open) this.ui.say(who, text); else if (S.phase === 'out') G.hud.subtitle(who, text, hexs(S.sh.brand.accent), 4); else S.pendingSay = [who, text]; if (S.boss) { S.boss.ch.anim = 'talk'; S.boss.talkT = 3; } return text; }
  _carSub() { const v = this.S.v, rec = G.garage ? G.garage.recFor(v) : null; return v.s.cls + (rec ? ' · yours' + (rec.home && POI[rec.home] ? ' · ' + G.economy.PROPS[rec.home].name : '') : ' · not registered'); }

  // ---------------------------------------------------------------- orbit camera
  _view(name) { const S = this.S, c = S.cam, p = (VIEWS[name] || VIEWS.home)(S.v.s); S.viewName = name; c.tYaw = p.yaw; c.tH = p.h; c.tDist = p.dist; c.tLook = p.look; c.manualT = 0; c.auto = name === 'home' && S.stack.length <= 1; }
  _camera(dt) {
    const S = this.S, c = S.cam, v = S.v;
    if (c.manualT > 0) c.manualT -= dt; else if (c.auto) c.tYaw += dt * 0.16;
    else if (S.viewName) { const p = (VIEWS[S.viewName] || VIEWS.home)(v.s); c.tYaw = dampAngle(c.tYaw, p.yaw + Math.sin(S.t * 0.35) * 0.12, 1.2, dt); }
    c.yaw = dampAngle(c.yaw, c.tYaw, 3.2, dt); c.h = damp(c.h, c.tH, 3.2, dt); c.dist = damp(c.dist, c.tDist, 3.2, dt);
    for (let i = 0; i < 3; i++) c.look[i] = damp(c.look[i], c.tLook[i], 3.2, dt);
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), lx = fz, lz = -fx; // left
    const ox = Math.sin(c.yaw) * c.dist, oz = Math.cos(c.yaw) * c.dist;
    let px = v.x + lx * ox + fx * oz, pz = v.z + lz * ox + fz * oz, py = v.y + c.h;
    px = clamp(px, WS.x + 0.7, WS.x + WS.w - 0.7); pz = clamp(pz, WS.z + 0.7, WS.z + WS.d - 0.9); py = clamp(py, 0.25, WS.h - 0.8);
    const tx = v.x + lx * c.look[0] + fx * c.look[2], tz = v.z + lz * c.look[0] + fz * c.look[2], ty = v.y + c.look[1];
    G.cam.setCine(_v.set(px, py, pz), _w.set(tx, ty, tz), 46);
  }
  orbit(dy, dh) { const c = this.S && this.S.cam; if (!c) return; c.tYaw += dy; c.tH = clamp(c.tH + dh, 0.25, 4.2); c.manualT = 6; c.auto = false; }
  zoom(d) { const c = this.S && this.S.cam; if (!c) return; c.tDist = clamp(c.tDist + d, 2.4, 7.4); c.manualT = 6; }

  // ---------------------------------------------------------------- the screen
  _openUI() {
    const S = this.S, v = S.v;
    S.cam = { yaw: 0.9, h: 1.9, dist: 6.4, tYaw: 0.9, tH: 1.9, tDist: 6.4, look: [0, 0.6, 0], tLook: [0, 0.6, 0], manualT: 0, auto: true };
    const self = this;
    this.ui.show({ brand: S.sh.brand, move: (i) => self._move(i), pick: (i) => self._pick(i), back: () => self._back(), orbit: (a, b) => self.orbit(a, b), zoom: (d) => self.zoom(d), touchCam: () => { if (S.cam) S.cam.manualT = 6; }, cycle: (d) => self._cycle(d), stats: (i) => self._stats(i) });
    if (S.pendingSay) { this.ui.say(S.pendingSay[0], S.pendingSay[1]); S.pendingSay = null; }
    S.stack = [{ id: 'root', sel: 0 }]; this._show(0);
    const rec = G.garage ? G.garage.recFor(v) : null;
    this.ui.note(rec ? null : G.garage && G.garage.full() ? 'Your garages are full. Anything you buy stays on this car, but it won\'t be kept.' : 'Buy anything and this car is registered to you, insured, and kept at your safehouse garage.', !rec && G.garage && G.garage.full());
  }
  _show(sel) { const m = this._build(); this.S.menu = m; this.ui.setMenu(m, sel); this._move(this.ui.sel, true); }
  _refresh() { const S = this.S; S.menu = this._build(); this.ui.setMenu(S.menu, this.ui.sel); }
  // current menu from the top of the stack
  _build() {
    const S = this.S, top = S.stack[S.stack.length - 1], v = S.v;
    if (top.id === 'root') return { crumb: 'Customise', items: CATS.filter((c) => this._catOk(c)).map((c) => ({ label: c.label, sub: this._catSummary(c), icon: c.icon, arrow: true, cat: c, view: c.view })), stats: true };
    if (top.id.startsWith('cat:')) { const c = CATS.find((k) => k.id === top.id.slice(4)); return { crumb: c.label, items: c.kids.filter((l) => this._leafOk(l)).map((l) => ({ label: LEAF[l].label, sub: this._leafSummary(l), arrow: true, leaf: l, view: LEAF[l].view })), stats: c.id === 'perf' || c.id === 'armour' }; }
    const leaf = top.id.slice(5), L = LEAF[leaf], c = CATS.find((k) => k.id === L.cat);
    return { crumb: (c && c.kids ? c.label + '  ›  ' : '') + this._leafLabel(leaf), grid: !!L.grid, items: this._leafItems(leaf), leaf, view: L.view, stats: L.kind === 'perf' };
  }
  _catOk(c) { return c.leaf ? this._leafOk(c.leaf) : c.kids.some((l) => this._leafOk(l)); }
  _leafOk(l) { const L = LEAF[l], v = this.S.v; if (L.kind === 'perf' || L.kind === 'service') return !(l === 'bpt' && v.s.kind === 'bike'); return TU.hasSlot(v.type, l); }
  _leafLabel(l) { return l === 'color2' ? (this._cur('finish') === 'pearl' ? 'Pearl Colour' : 'Secondary Colour') : LEAF[l].label; }
  _cur(slot) {
    const S = this.S, v = S.v;
    if (LEAF[slot] && LEAF[slot].kind === 'perf') return S.perf[slot] | 0;
    let val = S.mods[slot];
    if (slot === 'finish' && val == null) { const st = v.s; val = st.taxi || st.police || st.armored || st.bus || v.type === 'medic' || v.type === 'atlas' ? 'gloss' : (Math.imul(v.color | 0, 2246822519) >>> 0) % 10 < 6 ? 'metallic' : 'gloss'; }
    return val === undefined ? TU.modDefault(slot) : val;
  }
  _catSummary(c) {
    const S = this.S;
    if (c.id === 'respray') { const col = TU.PALETTE.find((p) => p[1] === S.mods.color); return `${FIN_LABEL[this._cur('finish')]} · ${col ? col[0] : 'Factory colour'}`; }
    if (c.id === 'perf') { const p = S.perf; return `Engine ${p.engine} · Gearbox ${p.trans} · Brakes ${p.brakes} · Susp ${p.susp}${p.turbo ? ' · Turbo' : ''}`; }
    if (c.id === 'armour') return `${TU.PERF.armour.stages[S.perf.armour]}${S.perf.bpt ? ' · Bulletproof tyres' : ''}`;
    if (c.id === 'service') { const r = TU.repairPrice(S.v); return r ? `Damaged · repair ${fmtMoney(r)}` : 'Mint condition'; }
    if (c.leaf) return this._leafSummary(c.leaf);
    return c.kids.filter((l) => this._leafOk(l)).map((l) => LEAF[l].label).join(' · ');
  }
  _leafSummary(l) {
    const L = LEAF[l], cur = this._cur(l);
    if (L.kind === 'perf') return TU.PERF[l].stages[cur];
    if (L.kind === 'service') return l === 'repair' ? (TU.repairPrice(this.S.v) ? 'Bodywork, engine, glass, tyres' : 'Nothing to fix') : 'Hand wash and wax';
    if (L.grid === 'paint') { const p = TU.PALETTE.find((q) => q[1] === cur); return p ? p[0] : cur == null ? 'Factory' : 'Custom'; }
    if (L.grid === 'rim') { const p = this._rimCols().find((q) => q[1] === cur); return p ? p[0] : 'Factory'; }
    if (L.grid === 'neon') { const p = TU.NEON.find((q) => q[1] === cur); return p ? p[0] : 'Off'; }
    return L.name ? L.name(cur) : String(cur);
  }
  _rimCols() { return [['Factory', null], ['Chrome', 0xe8e8ea], ['Gloss Black', 0x16171a], ['Gunmetal', 0x3a3c40], ['Gold', 0xc8a040], ['Bronze', 0x8a5a2c], ['White', 0xf0f0f2], ...TU.PALETTE.filter((p) => [0xd8241c, 0x1a4fc8, 0xe8b818, 0x7ad83a, 0xe83a8a, 0x18b8c8, 0x7a24c8, 0xe86a14].includes(p[1]))]; }
  _leafItems(leaf) {
    const S = this.S, v = S.v, L = LEAF[leaf], cur = this._cur(leaf), money = G.player.money;
    if (L.kind === 'perf') {
      const P = TU.PERF[leaf]; return P.stages.map((name, i) => { const pr = TU.perfPrice(v.type, leaf, i); return { label: i ? `${TU.MAKERS[P.maker]} ${name}` : name, sub: i && leaf !== 'turbo' && leaf !== 'bpt' ? `Stage ${i}` : '', price: i === cur ? null : i < cur ? Math.round(pr * 0.25) : pr, cur: i === cur, val: i, desc: PERF_DESC[leaf][i] + (i < cur ? ' (Downgrade: fitting charge only.)' : '') }; });
    }
    if (L.kind === 'service') {
      if (leaf === 'repair') { const p = TU.repairPrice(v); return [{ label: p ? 'Full Repair' : 'Nothing to Repair', sub: p ? `${Math.round(v.health / v.maxHealth * 100)}% health` : 'Mint', price: p || null, dis: !p, val: 'repair', desc: p ? 'Panels, glass, engine and tyres. Bent things straightened, missing things found.' : 'It\'s in better shape than you are.' }]; }
      return [{ label: 'Hand Wash & Wax', sub: 'Inside and out', price: TU.WASH_PRICE, val: 'wash', desc: 'Two buckets, one sponge, no questions about the stains.' }];
    }
    if (L.grid) {
      const list = L.grid === 'paint' ? TU.PALETTE.map((p) => [p[0], p[1]]) : L.grid === 'rim' ? this._rimCols() : [['Off', null], ...TU.NEON];
      return list.map(([name, hex]) => { const pr = TU.modPrice(v.type, leaf, hex); return { label: name, swatch: hex == null ? null : hexs(hex), off: hex == null, val: hex, cur: hex === cur, price: hex === cur ? null : pr, desc: this._swatchDesc(leaf, name, hex) }; });
    }
    const vals = TU.slotValues(v.type, leaf) || L.vals || [];
    return vals.map((val) => { const pr = TU.modPrice(v.type, leaf, val); return { label: L.name ? L.name(val) : val, val, cur: val === cur, price: val === cur ? null : pr, desc: L.desc ? L.desc(val) : '', afford: pr <= money }; });
  }
  _swatchDesc(leaf, name, hex) {
    if (leaf === 'neon') return hex == null ? 'Lights off. Stealthy, if that\'s still a thing for you.' : `${TU.MAKERS.neon} ${name} underglow. Best viewed at night, by everyone.`;
    if (leaf === 'rimColor') return hex == null ? 'The colour the rims came in.' : `${name} rims, powder-coated.`;
    if (leaf === 'color2') return this._cur('finish') === 'pearl' ? `${name} pearl flip: the colour that shows where the light catches.` : `${name} secondary: liveries, stripes and trim.`;
    return `${TU.MAKERS.paint} ${name}, ${FIN_LABEL[this._cur('finish')].toLowerCase()} finish.`;
  }
  _stats(i) {
    const S = this.S, m = S.menu; if (!m || !m.stats) return null;
    const v = S.v, it = m.items[i], perf0 = S.perf, next = m.leaf && it && it.val != null ? { ...perf0, [m.leaf]: it.val } : perf0;
    const a = TU.statBars(v.type, TU.tuneFor(perf0)), b = TU.statBars(v.type, TU.tuneFor(next)), ra = a.raw, rb = b.raw;
    const dlt = (x, y, dec, inv) => { const d = y - x; if (Math.abs(d) < (dec ? 0.05 : 0.5)) return ''; const s = (d > 0 ? '+' : '') + (dec ? d.toFixed(1) : Math.round(d)); return s; };
    const better = (x, y, inv) => (inv ? y < x : y > x);
    return [
      { label: 'Top speed', cur: a.speed, next: b.speed, text: `${Math.round(rb.top)} km/h`, delta: dlt(ra.top, rb.top), better: better(ra.top, rb.top) },
      { label: '0–100', cur: a.accel, next: b.accel, text: `${rb.t100.toFixed(1)} s`, delta: dlt(ra.t100, rb.t100, true), better: better(ra.t100, rb.t100, true) },
      { label: 'Braking', cur: a.brake, next: b.brake, text: `${Math.round(rb.stop)} m`, delta: dlt(ra.stop, rb.stop), better: better(ra.stop, rb.stop, true) },
      { label: 'Grip', cur: a.grip, next: b.grip, text: `${rb.grip.toFixed(2)} g`, delta: Math.abs(rb.grip - ra.grip) > 0.005 ? '+' + (rb.grip - ra.grip).toFixed(2) : '', better: true },
      { label: 'Armour', cur: a.armour, next: b.armour, text: `${Math.round(100 / rb.armour)}% dmg`, delta: dlt(100 / ra.armour, 100 / rb.armour), better: better(100 / ra.armour, 100 / rb.armour, true) },
    ];
  }
  _hudStats() { const S = this.S, st = TU.perfStats(S.v.type, S.v.tune); this.ui.hud(`${Math.round(st.top)} KM/H`, `0–100 in ${st.t100.toFixed(1)} s · ${S.v.s.name}`); }
  // highlighting an entry: frame it and try it on the car
  _move(i, first = false) {
    const S = this.S, m = S.menu, it = m && m.items[i]; if (!it) return;
    S.stack[S.stack.length - 1].sel = i;
    const view = it.view || m.view || 'home'; if (view !== S.viewName || first) this._view(view);
    if (m.leaf) this._preview(m.leaf, it.val);
    S.liftT = (m.leaf ? LEAF[m.leaf].cat === 'wheels' : it.cat && it.cat.id === 'wheels') || (it.leaf && LEAF[it.leaf].cat === 'wheels') ? 0.95 : 0.14;
    this._hudStats();
  }
  _preview(leaf, val) {
    const S = this.S, v = S.v, L = LEAF[leaf];
    if (L.kind === 'mod') { const m = { ...S.mods, [leaf]: val }; if (val == null && leaf !== 'color') delete m[leaf]; if (leaf === 'color' && val == null) m.color = S.mods.color; v.setMods(m); }
    else if (L.kind === 'perf') TU.applyPerf(v, { ...S.perf, [leaf]: val });
  }
  _restore() { const S = this.S; S.v.setMods(S.mods); TU.applyPerf(S.v, S.perf); }
  _pick(i) {
    const S = this.S, m = S.menu, it = m && m.items[i]; if (!it || S.phase !== 'ui') return;
    if (it.cat) { S.stack.push({ id: it.cat.leaf ? 'leaf:' + it.cat.leaf : 'cat:' + it.cat.id, sel: 0 }); this._enterList(); return; }
    if (it.leaf) { S.stack.push({ id: 'leaf:' + it.leaf, sel: 0 }); this._enterList(); return; }
    if (!m.leaf) return;
    if (it.cur) { this.ui.flash('INSTALLED'); if (G.audio) G.audio.play('deny', 0.3); return; }
    if (it.dis) { if (G.audio) G.audio.play('deny', 0.4); return; }
    const price = it.price || 0;
    if (price > G.player.money) { this.ui.flash('NOT ENOUGH CASH', true); this._say('modBroke'); if (G.audio) G.audio.play('deny', 0.5); return; }
    this._buy(m.leaf, it.val, price);
  }
  _enterList() { const S = this.S, top = S.stack[S.stack.length - 1]; if (top.id.startsWith('leaf:')) { const leaf = top.id.slice(5); S.leaf = leaf; const items = this._leafItems(leaf); top.sel = Math.max(0, items.findIndex((x) => x.cur)); } this._show(top.sel); if (G.audio) G.audio.play('select', 0.35); }
  _buy(leaf, val, price) {
    const S = this.S, v = S.v, L = LEAF[leaf], P = G.player;
    if (price) G.economy.spend(price);
    S.spent += price; S.bought++;
    if (L.kind === 'mod') { if (val == null && leaf !== 'color') delete S.mods[leaf]; else S.mods[leaf] = val; v.setMods(S.mods); if (G.audio) G.audio.play(leaf === 'color' || leaf === 'color2' || leaf === 'finish' || leaf === 'livery' ? 'spray' : 'buy', 0.6); }
    else if (L.kind === 'perf') { S.perf[leaf] = val; TU.applyPerf(v, S.perf); if (G.audio) G.audio.play('repair', 0.6); }
    else if (leaf === 'repair') { v.health = v.maxHealth; v.crushF = v.crushR = 0; v.burning = 0; v.tireBurst = 0; v.engineOn = true; if (v.vis) v.vis.det = 0; if (G.audio) G.audio.play('repair', 0.8); }
    else if (leaf === 'wash') { v.dist = 0; if (v.vis) v.vis.dirt0 = 0; if (G.audio) G.audio.play('spray', 0.5); }
    // paint over the wanted level
    let hot = false; if ((leaf === 'color' || leaf === 'finish') && G.police && G.police.level > 0 && G.police.level <= 3) { G.police.clear(true); hot = true; }
    if ((leaf === 'color' || leaf === 'finish') && v.hot) { v.hot = null; hot = true; } // a car reported stolen no longer matches the description
    // the car is yours now
    let reg = null; if (G.garage) { reg = G.garage.recFor(v); if (!reg && !v.mission) { reg = G.garage.register(v); if (reg) this.ui.note(`Registered to you and insured with Harbor Mutual. Kept at ${G.economy.PROPS[reg.home] ? G.economy.PROPS[reg.home].name : 'your safehouse'}.`); } if (reg) G.garage.sync(v); }
    this.ui.flash(L.kind === 'service' ? (leaf === 'repair' ? 'REPAIRED' : 'WASHED') : 'PURCHASED');
    this._say(hot ? 'modHot' : leaf === 'repair' ? 'modRepair' : leaf === 'wash' ? 'modWash' : chance(0.75) ? BUY_BARK[leaf] || 'modBuy' : 'modBuy');
    this._refresh(); this._hudStats(); void P;
  }
  _back() {
    const S = this.S; if (S.phase !== 'ui') return;
    if (S.stack.length > 1) { const was = S.stack.pop(); if (was.id.startsWith('leaf:')) { this._restore(); S.leaf = null; } this._show(S.stack[S.stack.length - 1].sel); if (G.audio) G.audio.play('click', 0.35); return; }
    this.leave();
  }
  // Q/E: the previous or next part list in the same category
  _cycle(d) {
    const S = this.S, top = S.stack[S.stack.length - 1]; if (!top.id.startsWith('leaf:')) return;
    const leaf = top.id.slice(5), c = CATS.find((k) => k.id === LEAF[leaf].cat); if (!c || !c.kids) return;
    const kids = c.kids.filter((l) => this._leafOk(l)), i = kids.indexOf(leaf), nx = kids[(i + d + kids.length) % kids.length];
    if (nx === leaf) return; this._restore(); S.stack.pop(); const parent = S.stack[S.stack.length - 1]; parent.sel = kids.indexOf(nx); S.stack.push({ id: 'leaf:' + nx, sel: 0 }); this._enterList();
  }
  leave() {
    const S = this.S; if (!S || S.phase !== 'ui') return;
    this._restore(); S.phase = 'out'; this.ui.hide();
    this._say(S.bought ? 'modLeaveSpent' : 'modLeave');
    G.hud.fade(1, 0.45, () => { try { this._outside(); } catch (e) { console.error(e); this._abort(); } });
  }
  // something else is clearing the interior (a mission starting, a respawn): put everything back at once
  forceLeave(keepPos = false) {
    const S = this.S; if (!S) return;
    if (S.phase === 'ui') { this._restore(); this.ui.hide(); }
    if (S.phase === 'in') { this._abort(); return; }
    if (keepPos) { this._teardown(); G.cam.endCine(); G.hud.setVisible(true); G.player.controlLocked = false; if (!S.v.removed) { const ex = S.sh.at(0, 1.2); Object.assign(S.v, { x: ex.x, z: ex.z, y: groundHeight(ex.x, ex.z), yaw: S.sh.exitYaw, awake: true }); } this.S = null; return; }
    this._outside();
  }
  _teardown() {
    const S = this.S, P = G.player;
    for (const p of S.staff) if (!p.removed) G.peds.remove(p); for (const c of S.deco) if (!c.removed) G.vehicles.removeVehicle(c);
    if (this.ws) this.ws.group.visible = false; for (const l of G.interiors.lights) l.intensity = 0; G.sky.setInterior(false); P.interior = null;
  }
  _outside() {
    const S = this.S, { sh, v } = S, P = G.player;
    this._teardown();
    // clear the kerb and put the car on the driveway, nosing out
    for (const o of G.vehicles.list.slice()) if (o !== v && !o.persist && !o.mission && dist2(o.x, o.z, sh.exit.x, sh.exit.z) < 7) G.vehicles.removeVehicle(o);
    const ex = sh.at(0, v.hl + 0.8);
    Object.assign(v, { x: ex.x, z: ex.z, y: groundHeight(ex.x, ex.z), yaw: sh.exitYaw, vy: 0, angVel: 0, pitch: 0, roll: 0, bodyPitch: 0, bodyRoll: 0, pitchV: 0, rollV: 0, awake: true, parked: false, onGround: true });
    v.vx = Math.sin(v.yaw) * 3; v.vz = Math.cos(v.yaw) * 3; v.vf = 3;
    G.cam.endCine(); G.cam.snapBehind(v.yaw); G.hud.setVisible(true);
    P.controlLocked = false; sh.open = 1;
    if (G.audio) G.audio.setMusic('radio');
    const spent = S.spent; this.S = null; this.helpT = 12;
    G.hud.fade(0, 0.6);
    if (spent > 0) { G.hud.notify(sh.brand.sign, `Spent ${fmtMoney(spent)} on the ${v.s.name}.`, 'money', 4); if (G.save) setTimeout(() => { if (!G.missions.active) G.save.save(true); }, 900); }
  }
  // ---------------------------------------------------------------- street reactions to a loud car
  _street(dt) {
    this.commentT -= dt; if (this.commentT > 0) return; this.commentT = 1.1;
    const P = G.player, v = P.vehicle; if (!v || P.interior || G.mode !== 'play' || v.speed > 13) return;
    const sc = TU.flashScore(v); if (sc < 2.5) return;
    const night = G.sky && G.sky.lampsOn > 0.5, m = v.mods || {}, neon = m.neon != null && m.neon !== false;
    let best = null, bd = 13;
    for (const p of G.peds.list) { if (p.dead || p.hostile || p.vehicle || p.role !== 'civ' || p.state !== 'walk' && p.state !== 'idle' && p.state !== 'wait' && p.state !== 'sit' && p.state !== 'group') continue; const d = dist2(p.x, p.z, v.x, v.z); if (d < bd && d > 2.5) { bd = d; best = p; } }
    if (!best || !chance(0.45 + sc * 0.04)) return;
    const cheap = TU.carValue(v.type) < 16000 && sc >= 5.5, low = (v.perf && v.perf.susp >= 3);
    const key = cheap && chance(0.6) ? 'carRice' : neon && night ? 'carNeon' : m.finish === 'chrome' ? 'carChrome' : low && chance(0.5) ? 'carLow' : 'carFlashy';
    if (best.say(key, true)) { this.commentT = rand(15, 26); best.yaw = Math.atan2(v.x - best.x, v.z - best.z); }
  }
  // ---------------------------------------------------------------- test hooks (window.__G.modshops.test)
  get test() {
    const self = this;
    return {
      // put the player's car on a shop's driveway, facing the door (enter by driving forward, or call enter())
      drive(id = 'mod1') { const sh = self.shops.find((s) => s.id === id) || self.shops[0], v = G.player.vehicle; if (!v) return null; const a = sh.at(0, 6.5); Object.assign(v, { x: a.x, z: a.z, y: groundHeight(a.x, a.z), yaw: sh.exitYaw + PI, vx: 0, vz: 0, angVel: 0, awake: true }); sh.open = 1; return sh; },
      enter(id = 'mod1') { const sh = self.shops.find((s) => s.id === id) || self.shops[0], v = G.player.vehicle; if (!v) return false; self.enter(sh, v); return true; },
      state() { const S = self.S; return S ? { phase: S.phase, crumb: S.menu && S.menu.crumb, sel: self.ui.sel, items: S.menu ? S.menu.items.map((x) => x.label + (x.cur ? '*' : '')) : [], spent: S.spent, liftY: S.liftY, view: S.viewName } : null; },
      shops: () => self.shops.map((s) => ({ id: s.id, name: s.brand.sign, x: s.zone.x, z: s.zone.z, district: s.poi.block && s.poi.block.district ? s.poi.block.district.name : '' })),
      key(code) { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true })); },
    };
  }
}
