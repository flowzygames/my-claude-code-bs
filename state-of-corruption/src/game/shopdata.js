// Shops: kinds, opening hours, staff, security, catalogues, burglary tools and loot. Everything here is plain data.
// All brands and products are fictional.

// light: fluoro | warm | neon. hours: [open, close) in game hours; close > 24 runs past midnight.
// reg / safe: cash ranges before the district multiplier. guard: chance of a security guard. cams: interior camera count range.
export const KINDS = {
  store: { label: '24/7 Store', hours: [0, 24], light: 'fluoro', staff: 'civ', guard: 0, cams: [2, 3], reg: [260, 720], safe: [1600, 4200], cust: [1, 3], cat: 'store', w: [12, 14], sales: [8, 9.5], counter: 'front', glyph: '$', color: '#8fd0ff' },
  bodega: { label: 'Bodega', hours: [6, 24], light: 'fluoro', staff: 'civ', guard: 0, cams: [1, 2], reg: [140, 420], safe: [900, 2600], cust: [0, 2], cat: 'bodega', w: [9, 11], sales: [7, 8.5], counter: 'front', glyph: '$', color: '#8fd0ff' },
  liquor: { label: 'Liquor Store', hours: [10, 26], light: 'fluoro', staff: 'poor', guard: 0.15, cams: [2, 3], reg: [300, 900], safe: [2400, 5200], cust: [0, 2], cat: 'liquor', w: [10, 12], sales: [7.5, 9], counter: 'front', glyph: '$', color: '#c8a0ff' },
  diner: { label: 'Diner', hours: [6, 23], light: 'warm', staff: 'civ', guard: 0, cams: [1, 2], reg: [220, 700], safe: [1200, 3200], cust: [2, 4], cat: 'diner', w: [13, 15], sales: [9, 10.5], counter: 'back', glyph: '♨', color: '#ffd9a0', music: 'diner' },
  cafe: { label: 'Café', hours: [6, 19], light: 'warm', staff: 'club', guard: 0, cams: [1, 2], reg: [160, 520], safe: [900, 2400], cust: [1, 3], cat: 'cafe', w: [10, 12], sales: [7.5, 9], counter: 'back', glyph: '☕', color: '#e8c89a', music: 'diner' },
  jeweller: { label: 'Jeweller', hours: [10, 19], light: 'warm', staff: 'suit', guard: 0.9, cams: [3, 4], reg: [900, 2600], safe: [14000, 30000], cust: [0, 2], cat: 'jeweller', w: [11, 13], sales: [8, 9.5], counter: 'back', glyph: '◆', color: '#f0e08a', fence: 0.56, fenceOnly: ['jewel', 'watch', 'gold'] },
  pawn: { label: 'Pawn Shop', hours: [9, 20], light: 'fluoro', staff: 'poor', guard: 0.35, cams: [2, 4], reg: [500, 1400], safe: [3800, 8800], cust: [0, 2], cat: 'pawn', w: [11, 13], sales: [8, 9.5], counter: 'back', glyph: '₱', color: '#d8b868', fence: 0.42 },
  tattoo: { label: 'Tattoo Parlour', hours: [12, 24], light: 'neon', staff: 'club', guard: 0, cams: [1, 2], reg: [300, 900], safe: [1500, 3600], cust: [0, 2], cat: 'tattoo', w: [9, 11], sales: [7, 8.5], counter: 'front', glyph: '✒', color: '#ff7ab8' },
  laundromat: { label: 'Laundromat', hours: [6, 23], light: 'fluoro', staff: 'poor', guard: 0, cams: [1, 2], reg: [90, 300], safe: [900, 2400], cust: [1, 3], cat: 'laundromat', w: [11, 13], sales: [8.5, 10], counter: 'back', glyph: '◎', color: '#9ad8e8' },
  pharmacy: { label: 'Pharmacy', hours: [8, 22], light: 'fluoro', staff: 'medic', guard: 0.25, cams: [2, 3], reg: [320, 900], safe: [2600, 6200], cust: [1, 3], cat: 'pharmacy', w: [12, 14], sales: [8.5, 10], counter: 'back', glyph: '✚', color: '#7ae0a0' },
  electronics: { label: 'Electronics', hours: [10, 21], light: 'fluoro', staff: 'civ', guard: 0.4, cams: [3, 4], reg: [500, 1500], safe: [3200, 7200], cust: [1, 3], cat: 'electronics', w: [12, 14], sales: [8.5, 10], counter: 'back', glyph: '⌁', color: '#7ab8ff' },
  gunshop: { label: 'Gun Store', hours: [0, 24], light: 'fluoro', staff: 'poor', guard: 0.55, cams: [3, 4], reg: [600, 1800], safe: [5000, 11000], cust: [0, 2], cat: 'gunshop', w: [11, 13], sales: [8, 9], counter: 'back', glyph: '@gun', color: '#ffb03d', armed: true },
  clothes: { label: 'Clothing', hours: [10, 21], light: 'warm', staff: 'club', guard: 0.3, cams: [2, 3], reg: [400, 1200], safe: [2600, 6400], cust: [1, 3], cat: 'clothes', w: [12, 14], sales: [9, 10.5], counter: 'side', glyph: '☗', color: '#ff7ab8' },
  bar: { label: 'Bar', hours: [16, 26], light: 'neon', staff: 'kozak', guard: 0.25, cams: [1, 2], reg: [420, 1300], safe: [2200, 5200], cust: [2, 5], cat: 'bar', w: [12, 14], sales: [9, 10.5], counter: 'back', glyph: '♪', color: '#ffc98a', music: 'diner' },
  barber: { label: 'Barbershop', hours: [9, 19], light: 'warm', staff: 'civ', guard: 0, cams: [1, 2], reg: [200, 600], safe: [800, 2200], cust: [1, 2], cat: 'barber', w: [9, 11], sales: [7, 8.5], counter: 'front', glyph: '✂', color: '#e8e8f0' },
  hardware: { label: 'Hardware', hours: [7, 19], light: 'fluoro', staff: 'worker', guard: 0, cams: [2, 3], reg: [300, 900], safe: [2000, 4600], cust: [0, 2], cat: 'hardware', w: [12, 14], sales: [9, 10.5], counter: 'front', glyph: '⚒', color: '#ffb86a' },
};
export const KIND_IDS = Object.keys(KINDS);
// districts: price multiplier on takings, minutes the PVPD needs to answer an alarm, how pricey the stock is
export const DISTRICT = {
  CROWN: { mul: 1.6, resp: 22, price: 1.25 }, MIDTOWN: { mul: 1.2, resp: 30, price: 1.1 }, AZURE: { mul: 1.2, resp: 36, price: 1.15 }, VISTA: { mul: 1.4, resp: 30, price: 1.2 },
  EASTBROOK: { mul: 1.0, resp: 44, price: 1 }, NARROWS: { mul: 0.7, resp: 58, price: 0.85 }, IRONSIDE: { mul: 0.8, resp: 52, price: 0.9 }, DOCKS: { mul: 0.8, resp: 62, price: 0.9 }, AIRPORT: { mul: 1.1, resp: 38, price: 1.2 },
};
export const districtInfo = (id) => DISTRICT[id] || DISTRICT.MIDTOWN;

// generic shop fronts: the sign over the door decides what is inside
export const SIGN_KIND = {
  'LUCKY 8 LIQUOR': 'liquor', 'PAWN & LOAN': 'pawn', 'EL REY TACOS': 'diner', 'BODEGA': 'bodega', 'LAVANDERIA': 'laundromat', 'BARBER': 'barber', 'FARMACIA': 'pharmacy', 'TATTOO': 'tattoo',
  "BIG TONY'S PIZZA": 'diner', 'CAFE AURA': 'cafe', 'ELECTRONICS': 'electronics', 'HARDWARE': 'hardware', 'DONUTS': 'cafe', 'BAYSIDE BAGELS': 'cafe', 'CASH 4 GOLD': 'pawn', 'MINI MART': 'bodega',
  'CELL REPAIR': 'electronics', 'DELI': 'bodega', 'ESPRESSO': 'cafe', 'COCKTAILS': 'bar', 'GOLDEN WOK': 'diner', 'SUSHI KO': 'diner', 'PHO SAIGON': 'diner', 'NAILS': 'barber', 'VINYL VAULT': 'pawn',
};
// what an unsigned bay tends to be in each district
export const DISTRICT_KINDS = {
  NARROWS: ['bodega', 'liquor', 'pawn', 'laundromat', 'tattoo', 'barber', 'diner', 'bodega'],
  MIDTOWN: ['cafe', 'pharmacy', 'electronics', 'clothes', 'bodega', 'barber', 'diner', 'bar'],
  CROWN: ['jeweller', 'clothes', 'cafe', 'electronics', 'pharmacy', 'jeweller'],
  AZURE: ['cafe', 'bar', 'clothes', 'tattoo', 'liquor', 'diner'],
  IRONSIDE: ['hardware', 'diner', 'bar', 'pawn', 'liquor', 'laundromat'],
  DOCKS: ['hardware', 'diner', 'bar', 'liquor'],
  VISTA: ['pharmacy', 'cafe', 'hardware', 'barber', 'clothes'],
  EASTBROOK: ['pharmacy', 'cafe', 'hardware', 'barber', 'laundromat', 'bodega'],
};
export const NAMES = {
  store: ['QuikStop 24/7'], bodega: ['Corner Mart', 'Mercado Sol', 'Abuela\'s Bodega', 'Dos Hermanos Deli', 'Lucky Corner'], liquor: ['Harbor Liquor', 'Last Drop Liquors', 'Bottle Shop', 'Lucky 8 Liquor'],
  diner: ['Sunrise Diner', 'Blue Plate', 'The Griddle', 'Mama Lu\'s'], cafe: ['Copper Kettle', 'Bean There', 'Morning Ritual', 'Cafe Aura'], jeweller: ['Aurelio & Sons', 'Gold Standard', 'Bellamy Fine Jewels'],
  pawn: ['Second Chance Pawn', 'Gold Standard Pawn', 'Cash 4 Gold', 'Pawn & Loan'], tattoo: ['Ink & Iron', 'Black Lotus Tattoo', 'Needle Point'], laundromat: ['Suds City', 'Spin Cycle', 'Lavanderia'],
  pharmacy: ['Valencia Rx', 'Corner Drug', 'Farmacia Luz'], electronics: ['Circuit Shack', 'Byte Barn', 'Pixel Planet', 'Cell Repair'], gunshop: ['Iron Sights'], clothes: ['Thread Count', 'Off the Rack', 'Second Skin'],
  bar: ['The Tap Room', 'Last Call', 'Low Tide'], barber: ['Castillo\'s Barbers', 'Fade Factory', 'Sharp Edge'], hardware: ['Harbor Hardware', 'Nuts & Bolts', 'True Level'],
};

// ---- burglary tools and gadgets: owned once (P.items) or counted (P.itemQty)
export const TOOLS = {
  lockpick: { name: 'Lockpick set', desc: 'Five tension picks. Opens a back door quietly. Picks snap when you rush.', price: 350, qty: 'pick', give: 5, icon: '⚿' },
  crowbar: { name: 'Crowbar', desc: 'Pries a back door in seconds. Loud, and the alarm gets less time to wait for you.', price: 90, icon: '⟋' },
  cutters: { name: 'Wire cutters', desc: 'Open an alarm panel and cut the right wires to bypass it. Cut the wrong one and it screams.', price: 120, icon: '✂' },
  drill: { name: 'Cordless drill', desc: 'Drills out a safe lock in under a minute. Noisy. Bits bind; free them and keep going.', price: 900, icon: '⚙' },
  charge: { name: 'Thermal charge', desc: 'Burns a safe door off its hinges. Very loud, very fast, and it scorches what is inside.', price: 1200, qty: 'charge', give: 1, icon: '✹' },
  jammer: { name: 'Signal jammer', desc: 'Blinds cameras and cuts the alarm panel\'s line for 75 seconds. Three charges. [J]', price: 2500, qty: 'jam', give: 3, icon: '⌇' },
  battery: { name: 'Jammer battery', desc: 'Three more jammer charges.', price: 400, qty: 'jam', give: 3, needs: 'jammer', icon: '▮' },
  mask: { name: 'Ski mask', desc: 'Cameras and clerks get nothing but eyes. Pull it on and off with [N].', price: 60, icon: '☻' },
  duffel: { name: 'Duffel bag', desc: 'Carry far more loot. A heavy bag still slows you down.', price: 150, icon: '▭' },
  scanner: { name: 'Police scanner', desc: 'Puts patrol cars on your radar, tells you when an alarm goes out and how long the units need.', price: 1100, icon: '◉' },
  burner: { name: 'Burner phone', desc: 'People text you things. A night cleaner here, a disgruntled manager there: alarm codes and combinations.', price: 250, icon: '▯' },
};
export const toolPrice = (id) => TOOLS[id].price;

// ---- loot: value ranges, weight in kg, who buys it
export const LOOT = {
  cash: { name: 'Cash', w: 0.0001 }, // per dollar
  jewel: { name: 'Jewellery', w: 0.25, names: ['Diamond tennis bracelet', 'Sapphire ring', 'Pearl necklace', 'Emerald earrings', 'Gold engagement ring', 'Ruby pendant'] },
  watch: { name: 'Watch', w: 0.18, names: ['Aurelio chronograph', 'Bellamy dress watch', 'Steel diver\'s watch', 'Gold pocket watch'] },
  gold: { name: 'Gold', w: 0.5, names: ['Gold chain lot', 'Krugmark coins', 'Scrap gold bag'] },
  docs: { name: 'Documents', w: 0.9, names: ['The real books', 'Payroll ledger', 'Supplier contracts', 'Insurance file'] },
  tech: { name: 'Electronics', w: 2.6, names: ['Boxed games console', 'Flagship phone (sealed)', 'Laptop', 'Camera kit'] },
  meds: { name: 'Prescription drugs', w: 0.6, names: ['Pill bottles', 'Controlled stock'] },
};
export const CAPACITY = { pockets: 6, duffel: 26 };

// ---- catalogues. effect ids are handled in shops.js. cat = tab.
const FOOD = [
  { id: 'cola', name: 'Volt Cola', desc: 'Sugar and something blue. A little health.', price: 6, cat: 'Food & drink', fx: 'heal', v: 15, stock: 24 },
  { id: 'chips', name: 'Krunchies', desc: 'Chili-lime corn chips. A little health.', price: 5, cat: 'Food & drink', fx: 'heal', v: 12, stock: 20 },
  { id: 'burrito', name: 'Heat-lamp burrito', desc: 'A lot of health. No refunds.', price: 14, cat: 'Food & drink', fx: 'heal', v: 45, stock: 8 },
  { id: 'hotdog', name: 'Roller dog', desc: 'It has been turning since dawn.', price: 8, cat: 'Food & drink', fx: 'heal', v: 25, stock: 12 },
  { id: 'energy', name: 'Riptide energy drink', desc: 'Heals a little and keeps you upright.', price: 7, cat: 'Food & drink', fx: 'heal', v: 20, stock: 16 },
];
const MEDS = [
  { id: 'bandage', name: 'Bandages', desc: '+25 health.', price: 40, cat: 'Health', fx: 'heal', v: 25, stock: 10 },
  { id: 'painkillers', name: 'Painkillers', desc: 'Heals 60 over twenty seconds.', price: 70, cat: 'Health', fx: 'regen', v: 60, stock: 8 },
  { id: 'medkit', name: 'First-aid kit', desc: 'Full health.', price: 120, cat: 'Health', fx: 'full', stock: 5 },
];
const MISC = [
  { id: 'scratch', name: 'Lucky Seven scratch card', desc: 'Somebody has to win.', price: 20, cat: 'Lottery', fx: 'lotto', stock: 30 },
  { id: 'smokes', name: 'Harbor Lights (pack)', desc: 'Does nothing for you. Literally nothing.', price: 12, cat: 'Lottery', fx: 'none', stock: 20 },
];
const DRINKS = [
  { id: 'beer', name: 'Bay Lager', desc: 'Cold. +20 health.', price: 9, cat: 'Drinks', fx: 'heal', v: 20, stock: 30 },
  { id: 'whiskey', name: 'Old Pier whiskey', desc: 'Liquid courage. +35 health.', price: 18, cat: 'Drinks', fx: 'heal', v: 35, stock: 18 },
  { id: 'wine', name: 'Valencia red', desc: 'Pairs well with bad decisions. +25 health.', price: 22, cat: 'Drinks', fx: 'heal', v: 25, stock: 14 },
];
const MEALS = [
  { id: 'coffee', name: 'Bottomless coffee', desc: '+15 health.', price: 4, cat: 'Menu', fx: 'heal', v: 15, stock: 99 },
  { id: 'eggs', name: 'Two eggs, any style', desc: '+45 health.', price: 11, cat: 'Menu', fx: 'heal', v: 45, stock: 30 },
  { id: 'burger', name: 'Double cheeseburger', desc: '+70 health.', price: 16, cat: 'Menu', fx: 'heal', v: 70, stock: 30 },
  { id: 'plate', name: 'Blue plate special', desc: 'Full health. Gravy optional.', price: 24, cat: 'Menu', fx: 'full', stock: 20 },
  { id: 'pie', name: 'Slice of pie', desc: '+30 health.', price: 7, cat: 'Menu', fx: 'heal', v: 30, stock: 16 },
];
const CAFE = [
  { id: 'espresso', name: 'Double espresso', desc: '+15 health.', price: 4, cat: 'Menu', fx: 'heal', v: 15, stock: 99 },
  { id: 'latte', name: 'Oat latte', desc: '+20 health.', price: 6, cat: 'Menu', fx: 'heal', v: 20, stock: 99 },
  { id: 'croissant', name: 'Almond croissant', desc: '+30 health.', price: 5, cat: 'Menu', fx: 'heal', v: 30, stock: 14 },
  { id: 'sandwich', name: 'Pressed sandwich', desc: '+55 health.', price: 12, cat: 'Menu', fx: 'heal', v: 55, stock: 10 },
];
const BAR = [
  { id: 'beer', name: 'Draft Bay Lager', desc: '+20 health.', price: 7, cat: 'Bar', fx: 'heal', v: 20, stock: 99 },
  { id: 'shot', name: 'Shot of Old Pier', desc: '+30 health.', price: 9, cat: 'Bar', fx: 'heal', v: 30, stock: 99 },
  { id: 'round', name: 'A round for the house', desc: 'Everybody remembers your name. +5 reputation.', price: 180, cat: 'Bar', fx: 'rep', v: 5, stock: 3 },
  { id: 'wings', name: 'Basket of wings', desc: '+50 health.', price: 14, cat: 'Bar', fx: 'heal', v: 50, stock: 20 },
];
const T = (id, extra = {}) => ({ id, name: TOOLS[id].name, desc: TOOLS[id].desc, price: TOOLS[id].price, cat: 'Tools', fx: 'tool', tool: id, stock: 4, ...extra });
const HAIR = [['short', 'Classic short'], ['buzz', 'Buzz cut'], ['slick', 'Slicked back'], ['curly', 'Curls'], ['afro', 'Afro'], ['mohawk', 'Mohawk'], ['bald', 'Clean shave']];
const BEARD = [['stubble', 'Stubble'], ['full', 'Full beard'], ['goatee', 'Goatee'], ['moustache', 'Moustache'], [0, 'Clean-shaven']];
const DYE = [[0x1e1610, 'Natural black'], [0x5a3a22, 'Chestnut'], [0xb8a070, 'Bleached'], [0x8a8a8a, 'Silver'], [0x8a1c1c, 'Cherry red'], [0x2a4a8a, 'Electric blue']];
const INK = [['sleeve', 'Koi sleeve', 450], ['neck', 'Neck script', 300], ['knuckles', 'Knuckle letters', 180], ['back', 'Back piece', 900], ['tear', 'Teardrop', 220]];

export const CATALOG = {
  store: [...FOOD, ...MEDS.slice(0, 2), { ...MEDS[2], price: 140 }, ...MISC, { id: 'beer', name: 'Bay Lager six-pack', desc: '+20 health.', price: 14, cat: 'Food & drink', fx: 'heal', v: 20, stock: 10 }],
  bodega: [...FOOD.slice(0, 4), { id: 'cafecito', name: 'Cafecito', desc: '+20 health. Rocket fuel.', price: 3, cat: 'Food & drink', fx: 'heal', v: 20, stock: 40 }, { id: 'sub', name: 'Chopped cheese', desc: '+60 health.', price: 9, cat: 'Food & drink', fx: 'heal', v: 60, stock: 10 }, ...MISC],
  liquor: [...DRINKS, ...MISC, FOOD[1]],
  diner: MEALS, cafe: CAFE, bar: BAR,
  pharmacy: [...MEDS.map((m) => ({ ...m, stock: m.stock * 2 })), { id: 'vitamins', name: 'Multivitamins', desc: '+10 health. Probably.', price: 15, cat: 'Health', fx: 'heal', v: 10, stock: 12 }, FOOD[0], FOOD[4]],
  hardware: [T('crowbar'), T('cutters'), T('drill', { stock: 2 }), T('mask'), T('duffel'), { id: 'tape', name: 'Duct tape', desc: 'Fixes everything except your life.', price: 6, cat: 'Supplies', fx: 'none', stock: 20 }],
  pawn: [T('lockpick'), T('jammer', { stock: 1 }), T('battery', { stock: 3 }), T('charge', { stock: 3 }), T('mask'), T('duffel'), { id: 'brass', name: 'Brass knuckles', desc: 'Not technically a weapon. Technically.', price: 0, cat: 'Odds & ends', fx: 'none', stock: 0 }],
  electronics: [T('scanner', { cat: 'Gadgets', stock: 2 }), T('burner', { cat: 'Gadgets', stock: 6 }), T('battery', { cat: 'Gadgets', stock: 4 }), { id: 'earbuds', name: 'Wireless earbuds', desc: 'Radio sounds the same. Feels better.', price: 120, cat: 'Gadgets', fx: 'none', stock: 6 }],
  laundromat: [FOOD[0], FOOD[1], { id: 'wash', name: 'Wash a load', desc: 'Gets the smoke and the blood out. Witnesses stop matching your clothes to a description.', price: 8, cat: 'Services', fx: 'wash', stock: 99 }],
  jeweller: [{ id: 'chain', name: 'Gold rope chain', desc: 'Worn over the shirt. Subtle as a siren.', price: 2400, cat: 'Jewellery', fx: 'look', look: { chain: 0xd8b040 }, stock: 2 }, { id: 'watchg', name: 'Aurelio gold watch', desc: 'Tells the time. Mostly tells people things.', price: 5200, cat: 'Jewellery', fx: 'look', look: { watch: 0xd8b040 }, stock: 2 }, { id: 'watchs', name: 'Steel diver\'s watch', desc: 'Two hundred metres. You will never test it.', price: 1600, cat: 'Jewellery', fx: 'look', look: { watch: 0xc8ccd0 }, stock: 3 }, { id: 'shades', name: 'Gold-rim aviators', desc: 'For looking at the sun and the PVPD.', price: 900, cat: 'Jewellery', fx: 'look', look: { glasses: 'shades' }, stock: 3 }],
  barber: [...HAIR.map(([v, n]) => ({ id: 'hair_' + v, name: n, desc: 'New haircut. A different man walks out.', price: v === 'bald' ? 25 : 40, cat: 'Haircuts', fx: 'look', look: v === 'bald' ? { hairStyle: 'bald', bald: true } : { hairStyle: v, bald: false }, stock: 99 })), ...BEARD.map(([v, n]) => ({ id: 'beard_' + (v || 'none'), name: n, desc: v ? 'Shaped and lined up.' : 'Hot towel and a straight razor.', price: 25, cat: 'Beard', fx: 'look', look: { beard: v }, stock: 99 })), ...DYE.map(([c, n]) => ({ id: 'dye_' + c.toString(16), name: n, desc: 'Colour job.', price: 60, cat: 'Colour', fx: 'look', look: { hair: c }, stock: 99 }))],
  tattoo: INK.map(([v, n, p]) => ({ id: 'ink_' + v, name: n, desc: 'Permanent. Like most of your decisions.', price: p, cat: 'Flash', fx: 'ink', ink: v, stock: 99 })).concat([{ id: 'ink_none', name: 'Laser removal', desc: 'It hurts more than getting it.', price: 600, cat: 'Flash', fx: 'ink', ink: 0, stock: 99 }]),
  gunshop: 'guns', clothes: 'clothes',
};
// clothing tiers for generic boutiques, by district
export const CLOTHES_TIER = { CROWN: ['suit', 'white', 'kingpin', 'leather'], AZURE: ['beach', 'white', 'track', 'leather'], VISTA: ['suit', 'white', 'denim'], NARROWS: ['street', 'denim', 'track', 'tactical'], IRONSIDE: ['denim', 'tactical', 'street'], DOCKS: ['denim', 'tactical'], MIDTOWN: ['street', 'leather', 'denim', 'track', 'suit'], EASTBROOK: ['denim', 'street', 'beach'] };
export const POI_CLOTHES = { cloth3: ['street', 'denim', 'track', 'beach', 'leather'], cloth2: ['beach', 'white', 'leather', 'track', 'tactical'], cloth1: ['suit', 'white', 'kingpin', 'leather', 'tactical'] };

// clerk temperaments: how a hold-up goes
export const TEMPER = {
  coop: { rate: 1.4, empty: 1.1, label: 'cooperates' },
  nervous: { rate: 1.0, empty: 0.6, label: 'stalls' },
  sly: { rate: 0.9, empty: 0.9, label: 'presses the panic button' },
  hero: { rate: 0.75, empty: 0.9, label: 'goes for the shotgun' },
};

// ================================================================ venues: every other kind of shopfront, plus the clubs
// Extra fields read by the interior generator: H ceiling height, bd [min,max] back-room depth, CL counter length.
// venue: true hands the kind's people and gameplay to venues.js. door: 'club' puts a bouncer on the front door.
Object.assign(KINDS, {
  restaurant: { label: 'Restaurant', hours: [11, 24], light: 'warm', staff: 'civ', guard: 0, cams: [1, 2], reg: [380, 1100], safe: [1800, 4600], cust: [0, 1], cat: 'restaurant', w: [14, 16], sales: [10, 11.5], counter: 'back', glyph: '♨', color: '#ffb07a', music: 'diner', H: 3.6, bd: [6, 6.5], venue: true },
  books: { label: 'Bookshop', hours: [9, 21], light: 'warm', staff: 'civ', guard: 0, cams: [1, 2], reg: [140, 460], safe: [700, 2000], cust: [1, 3], cat: 'books', w: [11, 13], sales: [9, 10.5], counter: 'side', glyph: '▤', color: '#d8c090', H: 3.8, venue: true },
  florist: { label: 'Florist', hours: [8, 19], light: 'warm', staff: 'civ', guard: 0, cams: [1, 2], reg: [160, 520], safe: [700, 1900], cust: [0, 2], cat: 'florist', w: [9, 11], sales: [7, 8.5], counter: 'back', glyph: '❀', color: '#ff9ac8', venue: true },
  gym: { label: 'Gym', hours: [5, 23], light: 'fluoro', staff: 'worker', guard: 0, cams: [2, 3], reg: [220, 700], safe: [1200, 3200], cust: [0, 0], cat: 'gym', w: [14, 16], sales: [11, 13], counter: 'front', glyph: '⚑', color: '#ff7a5a', H: 4.0, bd: [5.5, 6], venue: true },
  arcade: { label: 'Arcade', hours: [11, 26], light: 'neon', staff: 'club', guard: 0, cams: [2, 3], reg: [300, 900], safe: [1600, 3800], cust: [0, 1], cat: 'arcade', w: [13, 15], sales: [10, 12], counter: 'side', glyph: '◈', color: '#7affd8', H: 3.6, venue: true },
  salon: { label: 'Nail Salon', hours: [9, 20], light: 'fluoro', staff: 'civ', guard: 0, cams: [1, 2], reg: [200, 620], safe: [800, 2200], cust: [0, 1], cat: 'salon', w: [10, 12], sales: [8, 9.5], counter: 'front', glyph: '✿', color: '#ffa8e0', venue: true },
  office: { label: 'Office', hours: [9, 18], light: 'fluoro', staff: 'suit', guard: 0, cams: [1, 2], reg: [120, 400], safe: [2200, 6400], cust: [0, 2], cat: 'office', w: [11, 13], sales: [8, 9.5], counter: 'front', glyph: '▣', color: '#c8d0d8', venue: true },
  cashing: { label: 'Check Cashing', hours: [8, 21], light: 'fluoro', staff: 'poor', guard: 0.5, cams: [2, 3], reg: [1200, 3400], safe: [4200, 9800], cust: [1, 3], cat: 'cashing', w: [9, 11], sales: [7, 8.5], counter: 'back', glyph: '$', color: '#9ae07a', venue: true },
  bank: { label: 'Bank', hours: [9, 17], light: 'fluoro', staff: 'suit', guard: 1, cams: [4, 5], reg: [2400, 6200], safe: [8000, 15000], cust: [2, 4], cat: 'bank', w: [17, 19], sales: [12, 13.5], counter: 'back', glyph: '⛃', color: '#e8d07a', H: 4.6, bd: [7.5, 8], CL: 9, venue: true },
  hotel: { label: 'Hotel', hours: [0, 24], light: 'warm', staff: 'suit', guard: 0.4, cams: [2, 3], reg: [700, 1900], safe: [3200, 7400], cust: [1, 2], cat: 'hotel', w: [15, 17], sales: [10.5, 12], counter: 'back', glyph: '⌂', color: '#f0d8a0', H: 4.4, venue: true },
  corporate: { label: 'Office Tower', hours: [7, 20], light: 'fluoro', staff: 'suit', guard: 0.8, cams: [3, 4], reg: [60, 200], safe: [6000, 14000], cust: [1, 3], cat: 'corporate', w: [16, 18], sales: [11, 13], counter: 'side', CL: 4, glyph: '▥', color: '#a8c8e8', H: 4.8, venue: true },
  cinema: { label: 'Cinema', hours: [12, 26], light: 'neon', staff: 'club', guard: 0, cams: [2, 3], reg: [500, 1400], safe: [2000, 5200], cust: [1, 3], cat: 'cinema', w: [14, 16], sales: [9, 10.5], counter: 'back', glyph: '▶', color: '#ff6a6a', H: 4.0, venue: true },
  club: { label: 'Nightclub', hours: [21, 28], light: 'neon', staff: 'club', guard: 1, cams: [2, 3], reg: [1500, 4200], safe: [8000, 19000], cust: [0, 0], cat: 'club', w: [20, 22], sales: [16, 17.5], counter: 'side', glyph: '♫', color: '#ff5af0', music: 'club', H: 5.2, bd: [5.5, 6], CL: 7.2, venue: true, door: 'club' },
  gas: { label: 'Gas Station', hours: [0, 24], light: 'fluoro', staff: 'civ', guard: 0, cams: [2, 3], reg: [260, 760], safe: [1600, 4200], cust: [1, 3], cat: 'gas', w: [12, 14], sales: [8, 9.5], counter: 'front', glyph: '⛽', color: '#ffd23d', venue: true },
  dealer: { label: 'Car Dealer', hours: [9, 20], light: 'fluoro', staff: 'suit', guard: 0.2, cams: [2, 3], reg: [300, 900], safe: [5000, 12000], cust: [0, 1], cat: 'dealer', w: [20, 22], sales: [14, 15], counter: 'side', glyph: '⛟', color: '#ff5a4a', H: 5.0, venue: true },
});
for (const k in KINDS) if (!KIND_IDS.includes(k)) KIND_IDS.push(k);
Object.assign(NAMES, {
  restaurant: ['Casa Lupita', 'Golden Wok', 'Trattoria Nonna', 'The Copper Pan'], books: ['Page Turner', 'Dog-Eared Books', 'The Last Chapter'], florist: ['Petal & Stem', 'Bloom Room', 'Fernando\'s Flowers'],
  gym: ['Iron Temple Gym', 'Pulse Fitness', 'Knockout Boxing'], arcade: ['Orbit Arcade', 'Pixel Palace', 'Quarter Moon'], salon: ['Lacquer Lounge', 'Nail Envy', 'Salon Bella'],
  office: ['Bayview Realty', 'Tax & Notary', 'Bail Bonds'], cashing: ['Check Cashing', 'Quick Cash'], bank: ['Bank of Valencia'], hotel: ['Hotel Miramar', 'The Seafarer Motel'],
  corporate: ['Castellan Trust', 'Halcyon Tower', 'Oriel Group'], cinema: ['Cinema', 'The Rialto'], club: ['Velvet Static', 'Neon Tide', 'Low Frequency', 'The Pressure Room'],
  gas: ['Bayside Fuel', 'Volta Gas & Go'], dealer: ['Bargain Motors', 'Second Wind Auto'],
});
// restaurants cook what the sign promises: [name, description, price, health]
export const CUISINE = {
  tacos: [['Carne asada tacos', 'Three of them. The salsa verde fights back.', 11, 50], ['Al pastor burrito', 'The size of a newborn.', 13, 65], ['Horchata', 'Cinnamon rice milk. Liquid calm.', 4, 15], ['Churros', 'Sugar, fried, dipped in more sugar.', 6, 25]],
  wok: [['Kung pao chicken', 'Peanuts and a dare.', 13, 55], ['Pork fried rice', 'Wok hei, no mercy.', 10, 50], ['Egg rolls', 'Two. Crispy enough to hear across the room.', 6, 25], ['Jasmine tea', 'The pot is bottomless.', 3, 12]],
  pizza: [['Slice, plain', 'Fold it like a local.', 4, 25], ['Whole pie, the works', 'Feeds four. Or you.', 22, 100], ['Garlic knots', 'Breath of a dragon.', 6, 25], ['Cannoli', 'Leave the gun.', 5, 20]],
  sushi: [['Salmon nigiri', 'Six pieces of quiet.', 14, 45], ['Dragon roll', 'Eel, avocado, theatre.', 18, 60], ['Miso soup', 'Warm hands, warm heart.', 4, 15], ['Green tea', 'Refills come without asking.', 3, 10]],
  pho: [['Pho tai', 'A bowl you could swim in.', 13, 70], ['Banh mi', 'Pickled carrot, pâté, bliss.', 9, 45], ['Spring rolls', 'Fresh, with peanut sauce.', 7, 25], ['Iced coffee', 'Condensed milk and rocket fuel.', 5, 20]],
  burger: [['Barn burger', 'Double patty. Napkins are a suggestion.', 14, 70], ['Chili fries', 'Eat them with a fork, coward.', 7, 30], ['Milkshake', 'Thick enough to stand a straw up.', 6, 20], ['Onion rings', 'Ten golden halos.', 6, 25]],
  noodle: [['Tonkotsu ramen', 'Pork broth simmered since Tuesday.', 15, 70], ['Dan dan noodles', 'Numbing, in a good way.', 12, 55], ['Gyoza', 'Pan-fried. Six.', 7, 25], ['Plum soda', 'Fizzy and sour.', 4, 12]],
  curry: [['Lamb vindaloo', 'Bring a fire extinguisher.', 16, 70], ['Butter chicken', 'The whole city\'s favourite.', 15, 65], ['Garlic naan', 'Tear and share. Or don\'t.', 4, 20], ['Mango lassi', 'Puts out the fire.', 5, 15]],
  bistro: [['Steak frites', 'Medium rare. Don\'t argue with the chef.', 28, 90], ['Mussels in white wine', 'A bucket of them.', 22, 70], ['Soup of the day', 'Ask. They won\'t tell you.', 8, 30], ['Crème brûlée', 'Crack the top. Feel powerful.', 9, 25]],
};
export function cuisineOf(name = '') {
  const n = name.toUpperCase();
  for (const [re, c] of [[/TACO|LUPITA|REY/, 'tacos'], [/WOK|DRAGON|JADE/, 'wok'], [/PIZZA|TONY|NONNA|TRATTORIA/, 'pizza'], [/SUSHI/, 'sushi'], [/PHO|SAIGON/, 'pho'], [/BURGER|BARN/, 'burger'], [/NOODLE|RAMEN/, 'noodle'], [/CURRY/, 'curry']]) if (re.test(n)) return c;
  return 'bistro';
}
const menuOf = (c) => CUISINE[c].map(([name, desc, price, v], i) => ({ id: c + i, name, desc: desc + ` +${v} health.`, price, cat: 'Menu', fx: 'heal', v, stock: 99 }));
const OFFICE_MENU = {
  bail: [{ id: 'clear', name: 'Make the tape go away', desc: 'Our investigator loses the footage. You were never identified.', price: 2200, cat: 'Services', fx: 'clearIdent', stock: 99 }, { id: 'bond', name: 'Bond paperwork', desc: 'Forty pages that say you were somewhere else.', price: 60, cat: 'Services', fx: 'none', stock: 99 }],
  tax: [{ id: 'launder', name: 'Run hot cash through a shell company', desc: 'Every hot dollar you carry comes out clean. We keep twenty cents of each.', price: 1, cat: 'Services', fx: 'launder', rate: 0.8, stock: 99 }, { id: 'notary', name: 'Notarise a document', desc: 'Stamped. Nobody reads it.', price: 15, cat: 'Services', fx: 'none', stock: 99 }],
  travel: [{ id: 'tourist', name: 'Tourist kit', desc: 'Bucket hat and sunglasses. Nobody looks twice at a tourist.', price: 85, cat: 'Packages', fx: 'look', look: { hat: 0xe8d8a8, glasses: 'shades' }, stock: 5 }, { id: 'brochure', name: 'Calloway Island brochure', desc: 'Sun. Sand. No extradition jokes, please.', price: 1, cat: 'Packages', fx: 'none', stock: 99 }],
  realty: [{ id: 'listing', name: 'Listing sheet', desc: 'Three-bed in Vista Heights. Asking price: your soul.', price: 1, cat: 'Listings', fx: 'none', stock: 99 }, { id: 'coffee2', name: 'Open-house coffee', desc: 'Free with a smile. +10 health.', price: 1, cat: 'Listings', fx: 'heal', v: 10, stock: 9 }],
};
export function officeType(name = '') { const n = name.toUpperCase(); return /BAIL/.test(n) ? 'bail' : /TAX|NOTARY/.test(n) ? 'tax' : /TRAVEL/.test(n) ? 'travel' : 'realty'; }
const DRINK = (id, name, desc, price, v, d) => ({ id, name, desc, price, cat: 'Bar', fx: 'drink', v, drunk: d, stock: 99 });
Object.assign(CATALOG, {
  restaurant: (e) => menuOf(cuisineOf(e.name)),
  books: [
    { id: 'bk_lock', name: 'Picking Locks for Fun and Probation', desc: 'Chapter 4 changes everything. Lock picks need one fewer pin.', price: 45, cat: 'Books', fx: 'book', perk: 'lock', stock: 3 },
    { id: 'bk_safe', name: 'Safecracking: A Love Story', desc: 'A romance novel with suspiciously accurate dial diagrams. Safe dials get more forgiving.', price: 38, cat: 'Books', fx: 'book', perk: 'dial', stock: 2 },
    { id: 'bk_fit', name: 'Breathe: Yoga for High-Stress Careers', desc: 'You will sprint further. Chapter 9 is just a photo of a sunset.', price: 25, cat: 'Books', fx: 'book', perk: 'fit', stock: 4 },
    { id: 'bk_hist', name: 'Port Valencia: A Crooked History', desc: 'Every mayor since 1911 was on somebody\'s payroll. +2 reputation for knowing it.', price: 30, cat: 'Books', fx: 'rep', v: 2, stock: 3 },
    { id: 'bk_comic', name: 'Captain Nebula #44', desc: 'The one where he punches the moon.', price: 6, cat: 'Comics', fx: 'none', stock: 8 },
    { id: 'bk_map', name: 'Port Valencia street atlas', desc: 'Outdated the day it was printed. Comforting anyway.', price: 12, cat: 'Comics', fx: 'none', stock: 6 },
  ],
  florist: [
    { id: 'fl_rose', name: 'A dozen red roses', desc: 'Says sorry better than you do.', price: 60, cat: 'Flowers', fx: 'gift', stock: 6 },
    { id: 'fl_sun', name: 'Sunflowers', desc: 'Loud, cheerful, impossible to hide behind.', price: 35, cat: 'Flowers', fx: 'gift', stock: 8 },
    { id: 'fl_lily', name: 'Sympathy lilies', desc: 'For funerals. Possibly ones you caused.', price: 80, cat: 'Flowers', fx: 'gift', stock: 4 },
    { id: 'fl_orchid', name: 'Orchid in a pot', desc: 'Water it once a week. It will outlive your career.', price: 45, cat: 'Flowers', fx: 'gift', stock: 3 },
    { id: 'fl_carn', name: 'Single carnation', desc: 'For the lapel. Very best man at a mob wedding.', price: 4, cat: 'Flowers', fx: 'gift', stock: 20 },
  ],
  gym: [
    { id: 'gy_pass', name: 'Day pass', desc: 'Use every machine on the floor today.', price: 15, cat: 'Membership', fx: 'gympass', stock: 99 },
    { id: 'gy_member', name: 'Year membership', desc: 'Every gym in the city, every day. You will go twice.', price: 240, cat: 'Membership', fx: 'gymmember', stock: 99 },
    { id: 'gy_shake', name: 'Protein shake', desc: 'Tastes like vanilla chalk. +25 health.', price: 8, cat: 'Fuel', fx: 'heal', v: 25, stock: 20 },
    { id: 'gy_pre', name: 'Pre-workout', desc: 'Your heart sees colours. Stamina fully restored.', price: 12, cat: 'Fuel', fx: 'stamina', stock: 12 },
  ],
  arcade: [
    { id: 'ar_t10', name: '10 tokens', desc: 'One token, one game.', price: 5, cat: 'Tokens', fx: 'tokens', v: 10, stock: 99 },
    { id: 'ar_t60', name: '60 tokens', desc: 'The serious player\'s bag.', price: 25, cat: 'Tokens', fx: 'tokens', v: 60, stock: 99 },
    { id: 'ar_slush', name: 'Blue slushie', desc: 'Brain freeze included. +10 health.', price: 4, cat: 'Snacks', fx: 'heal', v: 10, stock: 30 },
  ],
  salon: [
    { id: 'sa_mani', name: 'Classic manicure', desc: 'Cuticles you could take to court. +15 health.', price: 25, cat: 'Nails', fx: 'pamper', v: 15, stock: 99 },
    { id: 'sa_gel', name: 'Gel nails', desc: 'Lasts three weeks. Longer than your alibis. +25 health.', price: 45, cat: 'Nails', fx: 'pamper', v: 25, stock: 99 },
    { id: 'sa_pedi', name: 'Pedicure', desc: 'Your feet have walked through a lot. +30 health.', price: 40, cat: 'Nails', fx: 'pamper', v: 30, stock: 99 },
    { id: 'sa_skull', name: 'Nail art: tiny skulls', desc: 'Ten little reminders. +20 health.', price: 60, cat: 'Nails', fx: 'pamper', v: 20, stock: 99 },
  ],
  office: (e) => OFFICE_MENU[officeType(e.name)],
  cashing: [
    { id: 'cs_launder', name: 'Cash out hot money', desc: 'They don\'t ask where it came from. They take thirty percent for not asking.', price: 1, cat: 'Counter', fx: 'launder', rate: 0.7, stock: 99 },
    { id: 'cs_order', name: 'Money order', desc: 'Pay the rent like it\'s 1985.', price: 5, cat: 'Counter', fx: 'none', stock: 99 },
    { id: 'cs_lotto', name: 'Lucky Seven scratch card', desc: 'Somebody has to win.', price: 20, cat: 'Counter', fx: 'lotto', stock: 30 },
  ],
  bank: [
    { id: 'bn_dep', name: 'Deposit hot cash', desc: 'Clean money in, clean money out. Anything over $10,000 gets reported, so the teller stops there.', price: 1, cat: 'Teller', fx: 'launder', rate: 0.95, cap: 10000, stock: 99 },
    { id: 'bn_roll', name: 'Roll of quarters', desc: 'For the laundromat. Or a very bad fight.', price: 10, cat: 'Teller', fx: 'none', stock: 20 },
  ],
  hotel: (e) => [ // (no rooms to let where the building had no room for the floor upstairs: inplace.js annexFix)
    ...(e._plan && e._plan.annex && e._plan.annex.failed ? [] : [{ id: 'ht_room', name: 'A room for the night', desc: 'A bed, a shower, a lock on the door. Sleep and save upstairs.', price: { CROWN: 420, AZURE: 260, VISTA: 300, MIDTOWN: 180 }[e.district] || 110, cat: 'Rooms', fx: 'room', stock: 99 }]),
    { id: 'ht_club', name: 'Room service: club sandwich', desc: 'Toothpicks and all. +45 health.', price: 18, cat: 'Room service', fx: 'heal', v: 45, stock: 20 },
    { id: 'ht_mint', name: 'Pillow mint', desc: 'Officially complimentary. +2 health.', price: 1, cat: 'Room service', fx: 'heal', v: 2, stock: 9 },
  ],
  corporate: [{ id: 'co_pass', name: 'Visitor pass', desc: 'Sign in, clip it on, take the elevator. Security wants to know who you\'re seeing.', price: 1, cat: 'Front desk', fx: 'pass', stock: 99 }],
  cinema: [
    { id: 'ci_ticket', name: 'Ticket: NEON RAIN 2 (R)', desc: 'Two hours of a man in a coat being sad in the rain. Screen 1, through the doors.', price: 12, cat: 'Box office', fx: 'ticket', stock: 99 },
    { id: 'ci_pop', name: 'Large popcorn', desc: 'Butter-flavoured topping, legally distinct from butter. +30 health.', price: 9, cat: 'Concessions', fx: 'heal', v: 30, stock: 40 },
    { id: 'ci_soda', name: 'Bucket of Volt Cola', desc: 'It has a handle. +15 health.', price: 6, cat: 'Concessions', fx: 'heal', v: 15, stock: 40 },
  ],
  club: [
    DRINK('cl_vodka', 'Vodka soda', 'Clear, cold, regrettable. +20 health.', 14, 20, 0.16), DRINK('cl_shot', 'Shot of Old Pier', 'Down in one. +25 health.', 10, 25, 0.22),
    DRINK('cl_house', 'Neon Tide (house cocktail)', 'Glows under the lights. So will you. +30 health.', 22, 30, 0.3), DRINK('cl_water', 'Bottle of water', 'Eight dollars. The house always wins. Sobers you up.', 8, 10, -0.4),
    { id: 'cl_bottle', name: 'Bottle service', desc: 'A bottle with a sparkler in it and a seat in the VIP. Everybody watches you sit down.', price: 600, cat: 'VIP', fx: 'vip', stock: 3 },
  ],
  gas: [...FOOD, MEDS[0], ...MISC, { id: 'gascan', name: 'Gas can', desc: 'Two gallons of unleaded and a bad idea.', price: 18, cat: 'Car', fx: 'none', stock: 6 }, { id: 'fresh', name: 'Pine tree air freshener', desc: 'Hides the smell. Not the stains.', price: 3, cat: 'Car', fx: 'none', stock: 20 }],
  dealer: [{ id: 'dl_cars', name: 'Talk to a salesman', desc: 'Walk the floor and look at the cars. Each one has a price on the windscreen.', price: 1, cat: 'Showroom', fx: 'none', stock: 99 }],
});
// ---- the gun store's stock, by counter tab (ids from entities/weapons.js). Ranks gate the heavier tiers.
export const GUN_STOCK = {
  side: ['knuckles', 'bat', 'golf', 'crowbar', 'knife', 'machete', 'stungun', 'pistol', 'pistol45', 'revolver', 'mpistol', 'sawnoff'],
  long: ['smg', 'smg2', 'shotgun', 'autoshotgun', 'rifle', 'bullpup', 'battlerifle', 'marksman', 'sniper'],
  heavy: ['lmg', 'gl', 'rpg', 'grenade', 'sticky', 'molotov', 'smoke', 'mine'],
};
export const GUN_ARMOR = { price: 450 };
