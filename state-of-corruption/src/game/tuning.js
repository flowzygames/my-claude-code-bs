// Car customisation data: the parts catalogue, prices, the paint palette, and the performance tune.
//
// Cosmetic mods are Vehicles v2's plain JSON (v.setMods, MOD_SLOTS). Performance parts are a second plain object,
// v.perf = { engine 0-4, trans 0-3, brakes 0-3, susp 0-4, turbo 0/1, armour 0-5, bpt 0/1 }, which tuneFor() turns into
// v.tune, a set of multipliers that the vehicle physics reads (every field defaults to 1 when v.tune or the field is absent):
//   power      engine drive force                      (engine stages, turbo)
//   topSpeed   speed the drive force fades out at      (engine, turbo, transmission)
//   gearShift  closer ratios: extra pull through the middle of the range, and quicker shifts (transmission)
//   brake      brake force                             (brakes)
//   grip       tyre grip                               (suspension: lower centre of gravity, stiffer)
//   susp       weight transfer and body roll divisor   (suspension)
//   armour     damage taken is divided by this         (armour plating)
//   bulletproofTyres  0 or 1: tyres ignore gunfire and spike strips (explosions still shred them)
//   ride       metres the body sits lower (visual)     (suspension)
import { VT, MOD_SLOTS, RIMS } from '../entities/vehicleTypes.js';
import { specOf } from '../entities/vehphys.js';

// ---- fictional parts makers (shown in the shop)
export const MAKERS = { engine: 'Vantor', trans: 'Gearhaus', brakes: 'Clampco', susp: 'Lowrise', turbo: 'Spoolwright', armour: 'Plateline', bpt: 'Tredda', rim: 'Orbital', paint: 'Lustra', neon: 'Halo-Glo', tint: 'Duskline', light: 'Beamwell', body: 'Kinetik' };

// ---- paint palette: name, sRGB hex
export const PALETTE = [
  ['Gloss Black', 0x0e0f12], ['Graphite', 0x2a2c32], ['Gunmetal', 0x4a4e56], ['Steel Grey', 0x7c8088], ['Silver', 0xb4b8be], ['Frost White', 0xf0f0f2],
  ['Ivory', 0xe8dfc8], ['Champagne', 0xc8b48a], ['Bronze', 0x8a5a2c], ['Copper', 0xb0603a], ['Gold Rush', 0xd8a028], ['Sunburst', 0xe8b818],
  ['Lemon Zest', 0xe8e040], ['Tangerine', 0xe86a14], ['Fire Red', 0xd8241c], ['Candy Red', 0xa01018], ['Wine', 0x5a1420], ['Hot Pink', 0xe83a8a],
  ['Bubblegum', 0xf08ac0], ['Grape', 0x5a2a8a], ['Ultraviolet', 0x7a24c8], ['Midnight Blue', 0x141e3a], ['Navy', 0x1a2848], ['Harbor Blue', 0x2a4a8a],
  ['Racing Blue', 0x1a4fc8], ['Sky', 0x58a8e8], ['Surf Teal', 0x18b8c8], ['Pool', 0x40d8d0], ['Mint', 0x8ae0b0], ['Lime', 0x7ad83a],
  ['Racing Green', 0x1c4636], ['Forest', 0x2a5a2a], ['Olive Drab', 0x5a5a32], ['Sand', 0xc8b088], ['Tan', 0x9a7a5a], ['Chocolate', 0x4a2a1c],
];
export const NEON = [['Ice Blue', 0x20e0ff], ['Hot Pink', 0xff2080], ['Toxic Green', 0x60ff40], ['Purple Haze', 0x9a40ff], ['Sunset Orange', 0xff7a20], ['Blood Red', 0xff2020], ['Pure White', 0xf0f4ff], ['Gold', 0xffc830]];
export const RIM_NAMES = { stock: 'Factory', five: 'Five Star', multi: 'Multi-Spoke', steel: 'Steelie', truck: 'Hauler', mesh: 'Mesh', deep: 'Deep Dish', turbine: 'Turbine', beadlock: 'Beadlock', race: 'Race Ten', split: 'Split Six', aero: 'Aero Disc' };
const RIM_COST = { five: 900, multi: 1100, steel: 400, truck: 1000, mesh: 1500, deep: 1800, turbine: 1400, beadlock: 1300, race: 2200, split: 1700, aero: 2400 };

export function carValue(type) { const s = VT[type]; return Math.max(9000, s && s.price ? s.price : 0); }
const r10 = (n) => Math.round(n / 10) * 10;
const cost = (type, base, frac) => r10(base + frac * carValue(type));

// ---- performance parts
export const PERF = {
  engine: { name: 'Engine', maker: 'engine', stages: ['Factory', 'Street Tune', 'Sport Map', 'Race Internals', 'Competition Build'], base: [0, 900, 2000, 3600, 5800], frac: [0, 0.05, 0.08, 0.11, 0.15] },
  trans: { name: 'Transmission', maker: 'trans', stages: ['Factory', 'Street', 'Sport', 'Race'], base: [0, 1200, 2600, 4400], frac: [0, 0.05, 0.08, 0.11] },
  brakes: { name: 'Brakes', maker: 'brakes', stages: ['Factory', 'Street Pads', 'Sport Calipers', 'Race Carbon'], base: [0, 700, 1600, 2900], frac: [0, 0.03, 0.05, 0.08] },
  susp: { name: 'Suspension', maker: 'susp', stages: ['Factory', 'Lowered', 'Street', 'Sport', 'Slammed'], base: [0, 500, 1000, 1700, 2600], frac: [0, 0.02, 0.03, 0.045, 0.06] },
  turbo: { name: 'Turbo', maker: 'turbo', stages: ['None', 'Turbocharger'], base: [0, 4000], frac: [0, 0.1] },
  armour: { name: 'Armour', maker: 'armour', stages: ['None', 'Armour 20%', 'Armour 40%', 'Armour 60%', 'Armour 80%', 'Armour 100%'], base: [0, 1500, 3000, 5000, 8000, 12000], frac: [0, 0.03, 0.05, 0.07, 0.1, 0.14] },
  bpt: { name: 'Bulletproof Tyres', maker: 'bpt', stages: ['Standard', 'Bulletproof'], base: [0, 4500], frac: [0, 0.02] },
};
export const STOCK_PERF = { engine: 0, trans: 0, brakes: 0, susp: 0, turbo: 0, armour: 0, bpt: 0 };
export function perfPrice(type, slot, stage) { const p = PERF[slot]; return stage <= 0 ? 0 : cost(type, p.base[stage], p.frac[stage]); }

const ENG_P = [1, 1.08, 1.16, 1.25, 1.35], ENG_T = [1, 1.02, 1.04, 1.06, 1.08];
const TR_G = [1, 1.1, 1.2, 1.3], TR_T = [1, 1.01, 1.02, 1.03];
const BR = [1, 1.12, 1.24, 1.38];
const SU = [1, 1.04, 1.08, 1.12, 1.16], RIDE = [0, 0.03, 0.055, 0.08, 0.105];
const ARM = [1, 1.25, 1.55, 1.9, 2.3, 2.8];
export function tuneFor(perf) {
  const p = { ...STOCK_PERF, ...(perf || {}) }, e = p.engine | 0, x = p.trans | 0, s = p.susp | 0;
  const tb = p.turbo ? 1 : 0;
  return {
    power: ENG_P[e] * (tb ? 1.12 : 1), topSpeed: ENG_T[e] * TR_T[x] * (tb ? 1.02 : 1), gearShift: TR_G[x], brake: BR[p.brakes | 0],
    grip: 1 + (SU[s] - 1) * 0.6, susp: SU[s], ride: RIDE[s], armour: ARM[p.armour | 0], bulletproofTyres: p.bpt ? 1 : 0, turbo: tb,
  };
}
// fit performance parts to a vehicle (null clears them)
export function applyPerf(v, perf) {
  const p = perf ? { ...STOCK_PERF, ...perf } : null;
  v.perf = p; v.tune = p ? tuneFor(p) : null;
  return v;
}

// ---- what a tune does on the road, worked out from the same car the physics drives (vehphys.js specOf): engine power
// through the gearbox (with its shift pauses), limited by what the driven tyres can put down, against drag and rolling
// resistance; brakes and cornering limited by the tyres' grip
export function perfStats(type, tune) {
  const s = VT[type], S = specOf(s), T = tune || {}, P = T.power || 1, Tt = T.topSpeed || 1, Gs = T.gearShift || 1, Br = T.brake || 1, Gr = T.grip || 1;
  const top = s.top * Tt, pw = S.P * P * Tt, G0 = S.gears, m = S.m, g = 9.81, mu = S.muLong * Gr;
  const share = S.bike ? 0.5 : S.drive === 'a' ? 1 : S.drive === 'f' ? S.wf : 1 - S.wf, tr = S.drive === 'r' ? 1 : S.drive === 'f' ? -1 : 0;
  const torque = (x) => (x < 0.15 ? 0.55 : x < 0.55 ? 0.55 + 0.45 * (x - 0.15) / 0.4 : x < 0.86 ? 1 : 1 - (x - 0.86) * 1.3);
  let v = 0, t = 0, t100 = 0, gear = 1, shiftT = 0, a = 0, best = 0, bestT = 0;
  const h = 0.01;
  while (t < 60) {
    const x = v / (G0[gear - 1] * top);
    if (gear < G0.length && x > 0.96 && shiftT <= 0) { gear++; shiftT = S.shiftT / Gs; }
    let F = 0;
    if (shiftT > 0) shiftT -= h;
    else if (x < 1) {
      const r = Math.min(1, v / top); F = pw / (0.85 * G0[gear - 1] * top) * torque(Math.max(x, gear === 1 ? 0.6 : 0.15)) * (1 + (Gs - 1) * 4 * r * (1 - r));
      // (the traction help holds the tyre a little past its peak, and a loaded tyre grips a little less; a bike is held
      // back by its wheelie control)
      const load = Math.min(1, Math.max(0.2, share + tr * a / g * S.cgH / S.wb)), grip = S.bike ? 0.85 * m * g : mu * m * g * load * (S.drive === 'r' ? 0.97 : S.drive === 'a' ? 0.9 : 0.86);
      if (F > grip) F = grip;
    }
    F -= S.cd * v * v + S.rr * m * g * Math.min(1, v);
    a = F / (m * 1.08); v = Math.max(0, v + a * h); t += h; // (the wheels and drivetrain spin up too)
    if (!t100 && v >= 27.78) t100 = t;
    if (v > best + 0.05) { best = v; bestT = t; } else if (t - bestT > 4) break;
  }
  const dec = Math.min(S.brakeF * Br / m, mu * g * 0.95) * (S.bike ? 0.82 : 1), stop = 27.78 * 27.78 / (2 * dec);
  return { top: best * 3.6, t100: t100 || 99, stop, grip: S.muLat * Gr * 0.9, armour: T.armour || 1 };
}
// 0..1 bars for the shop's stat block
export function statBars(type, tune) {
  const st = perfStats(type, tune);
  return { speed: Math.min(1, st.top / 340), accel: Math.min(1, Math.max(0.03, (14 - st.t100) / 11.5)), brake: Math.min(1, Math.max(0.05, (70 - st.stop) / 52)), grip: Math.min(1, st.grip / 2.6), armour: Math.min(1, (1 - 1 / (st.armour || 1)) / 0.65), raw: st };
}

// ---- cosmetic prices for one slot value ('stock' / default values are cheap to go back to)
export function modPrice(type, slot, val) {
  const V = carValue(type), c = (b, f = 0.008) => r10(b + f * V);
  switch (slot) {
    case 'finish': return c({ gloss: 300, metallic: 600, pearl: 1800, matte: 1200, chrome: 6500, satin: 900 }[val] || 300, 0.005);
    case 'color': return c(400, 0.01);
    case 'color2': return c(300, 0.006);
    case 'livery': return val === 'none' ? 100 : c({ stripes: 1200, race: 2200, flames: 2800, shards: 3200 }[val] || 1500, 0.01);
    case 'spoiler': return val === 'stock' ? 100 : c({ none: 150, lip: 700, duck: 1300, wing: 2400, swan: 3600 }[val] || 800, 0.012);
    case 'bumperF': case 'bumperR': return val === 'stock' ? 100 : c({ sport: 900, rugged: 1100 }[val] || 900);
    case 'skirts': return val === 'stock' ? 100 : c({ sport: 800, wide: 1500 }[val] || 800);
    case 'bonnet': return val === 'stock' ? 100 : c({ vented: 1100, scooped: 1600, carbon: 2600 }[val] || 1000);
    case 'cage': return val === 'none' ? 100 : c(2400, 0.01);
    case 'rim': return val === 'stock' ? 150 : c(RIM_COST[val] || 1000, 0.006);
    case 'rimColor': return val == null ? 100 : c(350, 0.002);
    case 'tyre': return val === 'stock' ? 100 : c(val === 'low' ? 600 : 800, 0.003);
    case 'tyreLetters': return 150;
    case 'tint': return { none: 80, light: 250, dark: 450, limo: 800 }[val] || 250;
    case 'neon': return val == null ? 80 : c(1200, 0.004);
    case 'headlight': return { white: 80, xenon: 700, yellow: 400 }[val] || 300;
    case 'plate': return { valencia: 60, classic: 150, vanity: 450 }[val] || 100;
    default: return 500;
  }
}
export function repairPrice(v) { const hp = v.health / v.maxHealth, dmg = 1 - hp + (v.crushF + v.crushR) * 0.2 + (v.tireBurst ? 0.15 : 0); return dmg <= 0.005 ? 0 : r10(80 + dmg * (300 + 0.02 * carValue(v.type))); }
export const WASH_PRICE = 40;

// default value of a cosmetic slot when the car has no mod in it
export function modDefault(slot) { return { finish: null, color: null, color2: null, livery: 'none', spoiler: 'stock', bumperF: 'stock', bumperR: 'stock', skirts: 'stock', bonnet: 'stock', cage: 'none', rim: 'stock', rimColor: null, tyre: 'stock', tyreLetters: 'on', tint: 'none', neon: null, headlight: 'white', plate: 'valencia' }[slot] ?? null; }
export function hasSlot(type, slot) { const m = MOD_SLOTS[type]; return !!(m && m[slot]); }
export function slotValues(type, slot) { const m = MOD_SLOTS[type]; const a = m && m[slot]; return Array.isArray(a) ? a : null; }
export function rimList() { return ['stock', ...Object.keys(RIMS)]; }

// how much a car shows off (for street reactions): neon, chrome, liveries, wings, rims, lowering
export function flashScore(v) {
  const m = v.mods || {}, p = v.perf || {}; let k = 0;
  if (m.neon != null && m.neon !== false) k += 3; if (m.finish === 'chrome') k += 3; else if (m.finish === 'pearl') k += 1.5;
  if (m.livery && m.livery !== 'none') k += 2; if (m.spoiler === 'wing' || m.spoiler === 'swan') k += 1.5; if (m.rim && m.rim !== 'stock') k += 1;
  if (m.skirts === 'wide') k += 1; if (m.tint === 'limo') k += 0.5; if ((p.susp | 0) >= 3) k += 1;
  return k;
}
