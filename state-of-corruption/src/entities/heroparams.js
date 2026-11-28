// Hero heads, part 0: who looks like what. A neutral adult template, nudged by sex, age and weight, then a
// hand-tuned entry per named cast member so each reads as a distinct person in close-up.

const BASE = {
  male: 1, age: 35, weight: 0.3,
  headW: 1, headL: 1, headH: 1, foreSlope: 0.5, faceLen: 1, brow: 0.5,
  ipd: 0.064, eyeY: 0, eyeDepth: 0.0012, eyeW: 0.0295, eyeOpen: 1, canthal: 0.35, hooded: 0.2,
  noseLen: 1, noseW: 1, noseProj: 0.001, noseBridge: 0.001, noseTipW: 0.4, nostril: 1, noseHook: 0,
  mouthW: 0.048, lipU: 1, lipL: 1, lipProj: 0, mouthCurve: 0,
  chinW: 1, chinH: 1, chinProj: 0, jawW: 1, cheek: 0.5, neckW: 1, adam: 1,
  earSize: 1, earOut: 0.35,
  // shading (sRGB hex colours)
  skin: 0xd09a78, hair: 0x2a1c12, iris: 0x5a3a22, iris2: 0x8a6a3a, melanin: 0.25, red: 0.5, freckle: 0.1, oily: 0.6,
  stubble: 0, beard: 0, moustache: 0, goatee: 0, lipLines: 0.4, lash: 1,
  hlFront: 0.068, hlTemple: 0.056, bald: 0, browThick: 1, browArch: 0.5, browY: 0.0175, browLen: 0.06, seed: 0.37,
};
const hexMix = (a, b, k) => { const ar = a >> 16 & 255, ag = a >> 8 & 255, ab = a & 255, br = b >> 16 & 255, bg = b >> 8 & 255, bb = b & 255; return (Math.round(ar + (br - ar) * k) << 16) | (Math.round(ag + (bg - ag) * k) << 8) | Math.round(ab + (bb - ab) * k); };
const hexMul = (a, r, g, b) => (Math.min(255, Math.round((a >> 16 & 255) * r)) << 16) | (Math.min(255, Math.round((a >> 8 & 255) * g)) << 8) | Math.min(255, Math.round((a & 255) * b));
export { hexMix, hexMul };
// the values the texture bake needs
export function shadeParams(P) {
  return {
    skin: P.skin, hair: P.hair, brow: P.browC ?? hexMix(P.hair, 0x140e0a, 0.25), lip: P.lip ?? hexMix(P.skin, hexMul(P.skin, 0.92, 0.7, 0.7), P.male > 0.5 ? 0.7 : 0.95),
    seed: P.seed, age01: Math.max(0, Math.min(1, (P.age - 25) / 45)), red: P.red, stubble: P.stubble, beard: P.beard, freckle: P.freckle, male: P.male, oily: P.oily, melanin: P.melanin,
    hlFront: P.hairStyle === 'bald' ? 0.3 : P.hlFront, hlTemple: P.hairStyle === 'bald' ? 0.3 : P.hlTemple, bald: P.bald, browThick: P.browThick, browArch: P.browArch, browY: P.browY, browLen: P.browLen,
    moustache: P.moustache, goatee: { full: 0, short: 0, goatee: 1, moustache: 2 }[P.beardStyle] ?? 0, lipLines: P.lipLines, lipU: P.lipU, scars: P.scars2d || [],
  };
}

// derived defaults by sex / age / weight, then the character's own overrides
export function makeParams(over = {}) {
  const P = { ...BASE };
  const m = over.male ?? BASE.male;
  if (m < 0.5) Object.assign(P, { headW: 0.955, headL: 0.97, headH: 0.98, brow: 0.1, ipd: 0.062, eyeW: 0.0292, eyeOpen: 1.1, hooded: 0.1, noseLen: 0.92, noseW: 0.88, noseProj: 0.001, noseTipW: 0.2, mouthW: 0.048, lipU: 1.15, lipL: 1.12, chinW: 0.86, chinH: 0.92, jawW: 0.9, cheek: 0.6, neckW: 0.84, adam: 0, faceLen: 0.95, canthal: 0.5 });
  Object.assign(P, over);
  return P;
}

// ---------------------------------------------------------------------------------------------------------------
// The cast. Face shape, skin, hair and the resting expression each one wears when not acting.
// hairStyle feeds herohair.js; hats and glasses come from the character's look unless set here.
const CAST = {
  vincent: { male: 1, age: 38, weight: 0.32, skin: 0xcf9c7a, melanin: 0.3, red: 0.45, hair: 0x1e1610, iris: 0x4a5a48, iris2: 0x7a6a40,
    brow: 0.65, hooded: 0.5, eyeOpen: 0.9, canthal: 0.15, jawW: 1.04, chinW: 1.06, chinH: 1.04, noseLen: 1.04, noseW: 1.03, noseBridge: 0.0016, lipU: 0.9, lipL: 0.98, mouthW: 0.049, cheek: 0.42,
    stubble: 0.8, hlFront: 0.066, hlTemple: 0.05, browThick: 1.15, browArch: 0.35, hairStyle: 'short', rest: { frown: 0.1, blinkL: 0.1, blinkR: 0.1, browIn: 0.06 }, scars2d: [[0.041, 0.027, 0.047, 0.016]] },
  saint: { male: 1, age: 38, weight: 0.3, skin: 0xd8a47e, melanin: 0.3, red: 0.32, hair: 0x14100c, iris: 0x4a6a8a, iris2: 0x8a9aa8,
    brow: 0.55, hooded: 0.12, eyeOpen: 1.0, canthal: 0.55, jawW: 1.07, chinW: 1.1, chinProj: 0.0025, noseLen: 0.98, noseBridge: 0.0024, noseW: 0.96, lipU: 1.0, lipL: 1.1, mouthW: 0.051, cheek: 0.8,
    stubble: 0.25, beard: 0.85, beardStyle: 'goatee', browThick: 1.05, browArch: 0.7, oily: 0.8, hairStyle: 'slick', rest: { smile: 0.16, squint: 0.06 } },
  saintYoung: { base: 'saint', age: 33, rest: { smile: 0.1 } },
  petrov: { male: 1, age: 68, weight: 0.85, skin: 0xe8bea4, melanin: 0.05, red: 0.95, hair: 0xb8b4ae, iris: 0x5a7a8a, iris2: 0x9aa8a8,
    headW: 1.05, faceLen: 1.03, brow: 0.85, hooded: 0.8, eyeOpen: 0.82, noseW: 1.2, noseLen: 1.1, noseTipW: 1.4, noseProj: 0.003, jawW: 1.1, cheek: 0.3, lipU: 0.82, lipL: 0.95,
    beard: 1, beardStyle: 'full', moustache: 1, hlFront: 0.07, bald: 1, browThick: 1.35, browArch: 0.2, browC: 0x9a948c, hairStyle: 'balding', lipLines: 1, rest: { smile: 0.08, squint: 0.15 } },
  rosa: { male: 0, age: 63, weight: 0.6, skin: 0xc08a66, melanin: 0.45, red: 0.55, hair: 0xa8a6a2, iris: 0x3a2414, iris2: 0x6a4a2a, lip: 0xa0584e,
    hooded: 0.45, eyeOpen: 1.0, cheek: 0.75, noseW: 1.08, noseTipW: 0.7, lipU: 0.92, lipL: 1.0, browThick: 0.85, browArch: 0.55, browC: 0x6a645c, hairStyle: 'bun', lipLines: 0.8, rest: { smile: 0.24, squint: 0.08 } },
  okafor: { male: 0, age: 46, weight: 0.35, skin: 0x5e3a26, melanin: 0.92, red: 0.15, hair: 0x0e0b0a, iris: 0x2a1a10, iris2: 0x4a2e18, lip: 0x5a3028,
    noseW: 1.16, noseTipW: 0.8, noseBridge: -0.0006, lipU: 1.22, lipL: 1.28, mouthW: 0.05, cheek: 0.8, jawW: 0.95, eyeOpen: 1.0, canthal: 0.45, browThick: 1.0, browArch: 0.6, hlFront: 0.07, hlTemple: 0.062,
    hairStyle: 'natural', rest: { squint: 0.12, browDown: 0.06, press: 0.08 } },
  lang: { male: 0, age: 54, weight: 0.12, skin: 0xeac4ae, melanin: 0.04, red: 0.4, hair: 0xc8aa6c, iris: 0x5a7a9a, iris2: 0xa8b8c0, lip: 0x9a3a40,
    cheek: 0.9, jawW: 0.94, chinW: 0.88, noseLen: 0.97, noseW: 0.84, noseBridge: 0.0022, lipU: 0.88, lipL: 0.95, mouthW: 0.046, eyeOpen: 0.95, hooded: 0.3, canthal: 0.65,
    browThick: 0.7, browArch: 0.85, browC: 0x7a6040, hairStyle: 'bob', part: 0.022, rest: { press: 0.16, squint: 0.1, browDown: 0.04 } },
  danny: { male: 1, age: 24, weight: 0.12, skin: 0xd4a07c, melanin: 0.3, red: 0.6, freckle: 0.25, hair: 0x2c1e14, iris: 0x4a5a48, iris2: 0x7a6a40,
    brow: 0.3, noseLen: 0.96, eyeOpen: 1.08, hooded: 0.1, cheek: 0.42, jawW: 0.95, chinW: 0.96, lipU: 1.0, lipL: 1.05, stubble: 0.12, hairStyle: 'curly', rest: { browIn: 0.14 } },
  dannyYoung: { base: 'danny', age: 19, stubble: 0, weight: 0.08, rest: { browIn: 0.18, browUp: 0.05 } },
  jax: { male: 1, age: 22, weight: 0.2, skin: 0x7a4c30, melanin: 0.78, red: 0.2, hair: 0x0c0a08, iris: 0x2a1a10, iris2: 0x4a2e18, lip: 0x6a3a30,
    noseW: 1.2, noseTipW: 1.0, noseBridge: -0.0004, lipU: 1.12, lipL: 1.2, mouthW: 0.051, cheek: 0.55, eyeOpen: 1.05,
    beard: 0.9, beardStyle: 'short', moustache: 1, stubble: 0.4, hairStyle: 'buzz', hlFront: 0.068, rest: { smile: 0.12, browUp: 0.06 } },
  elena: { male: 0, age: 32, weight: 0.18, skin: 0xcc9670, melanin: 0.35, red: 0.45, hair: 0x2a1c12, iris: 0x3a2414, iris2: 0x6a4a2a, lip: 0xa04a46,
    cheek: 0.65, noseLen: 0.95, eyeOpen: 1.06, canthal: 0.5, lipU: 1.1, lipL: 1.12, browThick: 0.95, browArch: 0.6, hairStyle: 'ponytail', rest: { smile: 0.06, browUp: 0.04 } },
  deke: { male: 1, age: 34, weight: 0.75, skin: 0xe2b494, melanin: 0.12, red: 0.65, hair: 0x2a2018, iris: 0x4a4a3a,
    headW: 1.04, jawW: 1.14, chinW: 1.08, brow: 0.85, hooded: 0.35, noseW: 1.12, noseLen: 1.02, lipU: 0.9, lipL: 1.05, beard: 0.85, beardStyle: 'goatee', stubble: 0.35, bald: 1, hlFront: 0.2,
    hairStyle: 'bald', rest: { browDown: 0.22, frown: 0.18 } },
  izzy: { male: 0, age: 24, weight: 0.08, skin: 0xdcae8c, melanin: 0.25, red: 0.4, hair: 0x6a3ab0, iris: 0x4a6a5a, iris2: 0x8a8a5a, lip: 0x8a4a58,
    eyeOpen: 0.88, hooded: 0.35, noseLen: 0.92, noseW: 0.9, mouthW: 0.045, cheek: 0.55, browThick: 0.8, browC: 0x2a1c18, hairStyle: 'bob', bangs: 1, part: 0.0, rest: { blinkL: 0.16, blinkR: 0.16, press: 0.1 } },
  aldane: { male: 1, age: 63, weight: 0.62, skin: 0xe8b89c, melanin: 0.06, red: 0.75, hair: 0xc4c4c4, iris: 0x4a6a8a, iris2: 0x8a9aa8,
    faceLen: 1.02, jawW: 1.06, hooded: 0.55, noseW: 1.06, noseTipW: 0.9, lipU: 0.85, cheek: 0.45, hlFront: 0.072, hlTemple: 0.05, browC: 0xa0a0a0, hairStyle: 'slick', lipLines: 0.8, rest: { smile: 0.14 } },
  brandt: { male: 1, age: 55, weight: 0.5, skin: 0xd8a888, melanin: 0.2, red: 0.55, hair: 0x8c8c8a, iris: 0x5a6a7a, iris2: 0x8a9aa0,
    brow: 0.95, jawW: 1.12, chinW: 1.12, chinH: 1.06, hooded: 0.3, eyeOpen: 0.92, noseLen: 1.04, noseBridge: 0.002, lipU: 0.8, lipL: 0.88, beard: 0.9, beardStyle: 'moustache', stubble: 0.2, browC: 0x6a6a68,
    hairStyle: 'buzz', hlFront: 0.064, rest: { press: 0.28, browDown: 0.16 } },
  pruitt: { male: 1, age: 46, weight: 0.85, skin: 0xe4b294, melanin: 0.1, red: 0.75, hair: 0x5a3e24, iris: 0x5a4a3a,
    hooded: 0.5, eyeOpen: 0.88, noseW: 1.12, noseTipW: 0.9, lipU: 0.9, beard: 0.9, beardStyle: 'moustache', stubble: 0.35, hairStyle: 'short', rest: { blinkL: 0.16, blinkR: 0.16, frown: 0.12 } },
  kessler: { male: 1, age: 23, weight: 0.05, skin: 0xeac0a4, melanin: 0.06, red: 0.5, hair: 0xc8a868, iris: 0x5a7a6a, iris2: 0x9a9a6a,
    noseLen: 1.05, noseW: 0.9, chinProj: 0.002, cheek: 0.6, jawW: 0.98, eyeOpen: 0.95, canthal: 0.6, browC: 0x8a7048, hairStyle: 'spiky', rest: { smile: 0.18, sneer: 0.14, squint: 0.1 } },
};
export const CAST_IDS = new Set(Object.keys(CAST));
// parameters for a cast member; the look supplies hats and glasses (and colours when the table has none)
export function castParams(id, look = {}) {
  let e = CAST[id] || {}; if (e.base) e = { ...CAST[e.base], ...e, rest: e.rest || CAST[e.base].rest };
  const P = makeParams({ male: e.male ?? (look.female ? 0 : 1), ...e });
  P.id = id; P.seed = ((id.length * 7919 + id.charCodeAt(0) * 104729) % 1000) / 1000;
  P.hat = look.hat ? (look.hatStyle || 'cap') : (e.hat || 0); P.hatColor = look.hat || e.hatColor || 0x2a2a30;
  if (id === 'dannyYoung') { P.hat = 'beanie'; P.hatColor = look.hat || 0x2a2a30; }
  P.glasses = look.glasses ?? e.glasses ?? 0;
  P.hairStyle = e.hairStyle || look.hairStyle || 'short';
  if (P.hat) P.hlFront = Math.max(P.hlFront, 0.06);
  // the game's tone curve adds saturation: take some out of the skin so it reads as skin, not tan paint
  { const c = P.skin, r = c >> 16 & 255, g = c >> 8 & 255, b = c & 255, l = r * 0.3 + g * 0.55 + b * 0.15, k = 0.72; P.skin = (Math.round(l + (r - l) * k) << 16) | (Math.round(l + (g - l) * k) << 8) | Math.round(l + (b - l) * k); }
  // the scatter colour of the skin: redder and wider on fair skin
  const mel = P.melanin; P.scatter = [0.6 - 0.18 * mel, 0.24 - 0.06 * mel, 0.13 - 0.03 * mel];
  P.lashC = P.male > 0.5 ? 0x140e0a : 0x0c0806;
  return P;
}
