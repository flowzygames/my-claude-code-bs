// Clip data for the character animation system (charanim.js): pose channels, keyframed clips, gesture and fidget
// libraries, weapon classes and style presets. Everything is plain data; charanim.js compiles and samples it.
//
// Pose channels (radians unless noted; local +x is the character's left, +z forward). Arms and legs use the same
// meaning on both sides (the rig mirrors them):
//   hip   pelvis height (pelvis joint, units of body height)   rpit/rrol  whole-body pitch (+ forward) / roll (+ right)
//   spit/syaw/srol  spine bend (+ forward), twist (+ left), side bend (+ right)
//   hyaw/hpit/hrol  head turn (+ left), nod (+ down), tilt (+ right ear down)
//   ?sp ?sr ?st ?el ?wr  shoulder pitch (+ forward/up), roll (+ out), twist (+ inward), elbow (+ bend), wrist (+ flex)
//   ?sh ?sf  shoulder raise (0..1, shrug) and protraction (0..1, forward)
//   ?hp ?hr ?kn ?an ?tw  hip pitch (+ forward), hip roll (+ out), knee (+ bend), ankle (+ toe down), leg twist (+ toe out)
//   ?fc  finger curl (0 open .. 1.55 fist)
//   yoff root height offset (m) · pyaw/prol pelvis twist (+ left) / tilt (+ left hip up) · px/pz pelvis offset (+ left / + forward)
export const CHN = ['hip', 'rpit', 'rrol', 'spit', 'syaw', 'hyaw', 'hpit', 'lsp', 'lsr', 'lel', 'rsp', 'rsr', 'rel', 'lhp', 'lhr', 'lkn', 'rhp', 'rhr', 'rkn', 'yoff', 'pyaw', 'prol', 'srol', 'hrol', 'lst', 'rst', 'lan', 'ran', 'lwr', 'rwr', 'px', 'pz', 'ltw', 'rtw', 'lsh', 'rsh', 'lsf', 'rsf', 'lfc', 'rfc'];
export const NPOSE = CHN.length; // 40
// clip-only tracks after the pose channels: support-hand IK weight and grip point (right-hand frame)
export const XCH = ['ik', 'gx', 'gy', 'gz'];
export const CI = {}; CHN.forEach((n, i) => { CI[n] = i; }); XCH.forEach((n, i) => { CI[n] = NPOSE + i; });
// mirror: swap sides, negate lateral channels
export const MIRROR = new Int8Array(NPOSE + XCH.length), MSIGN = new Float32Array(NPOSE + XCH.length);
for (let i = 0; i < MIRROR.length; i++) { MIRROR[i] = i; MSIGN[i] = 1; }
for (const n of CHN) if (n[0] === 'l' && CI['r' + n.slice(1)] !== undefined) { MIRROR[CI[n]] = CI['r' + n.slice(1)]; MIRROR[CI['r' + n.slice(1)]] = CI[n]; }
for (const n of ['syaw', 'hyaw', 'pyaw', 'srol', 'hrol', 'prol', 'rrol', 'px']) MSIGN[CI[n]] = -1;

// ---- poses (sparse channel sets)
export const POSE = {
  relaxed: { lsp: 0.03, lsr: 0.085, lel: 0.22, lst: 0.3, rsp: 0.03, rsr: 0.085, rel: 0.22, rst: 0.3, lfc: 0.32, rfc: 0.32 },
  guard: { lsp: 0.95, lsr: -0.02, lel: 2.05, lst: 0.62, rsp: 0.78, rsr: -0.02, rel: 2.2, rst: 0.62, syaw: -0.32, spit: 0.14, hpit: 0.1, hyaw: 0.26, lfc: 1.5, rfc: 1.5, lsh: 0.35, rsh: 0.35, lsf: 0.3, rsf: 0.2 },
  pockets: { lsp: -0.12, lsr: 0.16, lel: 0.6, lst: 0.55, rsp: -0.12, rsr: 0.16, rel: 0.6, rst: 0.55, lfc: 1.0, rfc: 1.0 },
  crossed: { lsp: 0.5, lsr: -0.08, lst: 1.25, lel: 1.78, rsp: 0.42, rsr: -0.1, rst: 1.18, rel: 1.68, lfc: 0.5, rfc: 0.6, lsh: 0.15, rsh: 0.15, lsf: 0.3, rsf: 0.3 },
  hips: { lsp: -0.22, lsr: 0.52, lst: 1.25, lel: 1.6, rsp: -0.22, rsr: 0.52, rst: 1.25, rel: 1.6, lfc: 0.7, rfc: 0.7 },
  hipL: { lsp: -0.2, lsr: 0.5, lst: 1.25, lel: 1.58, lfc: 0.7 },
  behind: { lsp: -0.42, lsr: 0.08, lst: -0.35, lel: 1.15, rsp: -0.42, rsr: 0.08, rst: -0.35, rel: 1.2, lfc: 0.6, rfc: 0.7, lsh: 0.0, rsh: 0.0 },
  handsup: { lsp: 0.15, rsp: 0.15, lsr: 1.4, rsr: 1.4, lel: 1.55, rel: 1.55, lst: -1.5, rst: -1.5, lfc: 0.1, rfc: 0.1, lsh: 0.6, rsh: 0.6 },
  carry: { lsp: 0.85, rsp: 0.85, lel: 1.15, rel: 1.15, lsr: -0.08, rsr: -0.08, lst: 0.25, rst: 0.25, lfc: 1.1, rfc: 1.1 },
  phoneEar: { rsp: 0.55, rel: 2.55, rsr: 0.3, rst: 0.2, rwr: 0.2, hyaw: -0.12, hrol: -0.12, rfc: 1.1, rsh: 0.2 },
  phoneLook: { rsp: 0.5, rel: 1.95, rsr: -0.1, rst: 0.75, lsp: 0.45, lel: 1.9, lsr: -0.15, lst: 0.8, hpit: 0.42, spit: 0.08, rfc: 1.0, lfc: 0.7 },
  // two-handed weapon carried at low ready (support hand on the foregrip by IK)
  lowReady: { rsp: 0.16, rel: 1.2, rsr: 0.06, rst: 0.55, lsp: 0.62, lel: 1.0, lsr: -0.42, lst: 0.0, rfc: 1.2 },
  pistolDown: { rsp: 0.05, rsr: 0.1, rel: 0.32, rst: 0.15, rwr: 0.15, rfc: 1.2 },
  pistolReady: { rsp: 0.55, rsr: -0.1, rel: 1.0, rst: 0.35, lsp: 0.62, lsr: -0.35, lel: 1.25, lst: 0.6, rfc: 1.2, lfc: 0.9 },
};

// ---- keyframed clips: { d: duration (s), k: [[time, {channels}, zeroTangent?]...], loop: [t0, t1], full: writes legs }
// Channels missing from the first key keep the layer underneath ("base"); later keys inherit the previous key's value.
const G = POSE.guard;
export const CLIPS = {
  // fists: jab (lead hand), cross, hook, uppercut, front kick. Impact near 0.45 of the swing (combat.js).
  jab: { d: 0.34, k: [[0, G], [0.06, { lsp: 0.88, lel: 2.15, syaw: -0.4, lsf: 0.2 }], [0.14, { lsp: 1.56, lel: 0.12, lsr: -0.12, lst: 0.15, syaw: -0.04, lsf: 1, hyaw: 0.06, pz: 0.035, spit: 0.2 }, 1], [0.19, { lsp: 1.52, lel: 0.2 }], [0.34, G]] },
  cross: { d: 0.38, k: [[0, G], [0.07, { rsp: 0.72, rel: 2.25, syaw: -0.5, pyaw: -0.12, rsf: 0.1 }], [0.16, { rsp: 1.55, rel: 0.1, rsr: -0.22, rst: 0.1, syaw: 0.42, pyaw: 0.2, rsf: 1, lsp: 0.8, lel: 2.2, spit: 0.22, hyaw: -0.1, pz: 0.05, ran: 0.3, rtw: -0.25 }, 1], [0.22, { rsp: 1.5, rel: 0.2 }], [0.38, G]] },
  hook: { d: 0.4, k: [[0, G], [0.08, { syaw: 0.1, lsp: 1.1, lsr: 0.3, lel: 1.6, lst: 0.9, pyaw: 0.1 }], [0.18, { syaw: -0.62, pyaw: -0.22, lsp: 1.42, lsr: 0.42, lel: 1.55, lst: 1.6, lsf: 0.6, spit: 0.16, hyaw: 0.4, lan: 0.3, ltw: -0.3 }, 1], [0.24, { syaw: -0.7, lst: 1.7 }], [0.4, G]] },
  uppercut: { d: 0.42, k: [[0, G], [0.1, { hip: -0.05, spit: 0.32, rsp: 0.35, rel: 1.95, rst: 0.25, syaw: -0.45, pyaw: -0.15 }], [0.2, { hip: 0.02, spit: -0.02, rsp: 1.9, rel: 1.65, rst: 0.5, syaw: 0.35, pyaw: 0.2, rsf: 0.6, hpit: -0.05, ran: 0.3 }, 1], [0.26, { rsp: 1.95 }], [0.42, G]] },
  kick: { d: 0.56, full: 'r', k: [[0, G], [0.12, { rhp: 1.35, rkn: 2.0, ran: 0.6, spit: -0.1, hip: -0.02 }], [0.24, { rhp: 1.45, rkn: 0.15, ran: 0.5, spit: -0.3, hpit: 0.25, lsp: 0.7, rsp: 0.45, rel: 1.9 }, 1], [0.32, { rhp: 1.35, rkn: 0.3 }], [0.44, { rhp: 0.9, rkn: 1.6, spit: 0.05 }], [0.56, { rhp: 0.15, rkn: 0.25, ran: 0.1, spit: 0.12 }]] },
  // bat: forehand sweep, backhand, overhead chop (two hands on the handle)
  batFore: { d: 0.56, k: [[0, { ik: 1, gx: 0, gy: -0.1, gz: 0 }], [0.18, { syaw: -0.95, pyaw: -0.35, rsp: 1.35, rsr: 0.75, rel: 2.0, rst: -0.4, rwr: 0.5, spit: 0.05, lsp: 1.2, lel: 1.5, lsr: -0.2, hyaw: 0.6 }, 1], [0.27, { syaw: 0.55, pyaw: 0.3, rsp: 1.35, rsr: 0.15, rel: 0.35, rst: 1.0, rwr: 0.1, spit: 0.15, hyaw: -0.1, ran: 0.3, rtw: -0.3 }], [0.38, { syaw: 1.0, pyaw: 0.4, rsp: 1.1, rsr: -0.35, rel: 1.1, rst: 1.3, rwr: -0.2 }, 1], [0.56, { syaw: 0.2, pyaw: 0.1, rsp: 0.8, rsr: 0.0, rel: 1.4, rst: 0.6, rwr: 0.2, hyaw: 0.1, ran: 0, rtw: 0 }]] },
  batBack: { d: 0.56, k: [[0, { ik: 1, gx: 0, gy: -0.1, gz: 0 }], [0.18, { syaw: 0.85, pyaw: 0.3, rsp: 1.25, rsr: -0.45, rel: 1.4, rst: 1.35, rwr: -0.1, lsp: 1.2, lel: 1.2, hyaw: -0.4 }, 1], [0.28, { syaw: -0.55, pyaw: -0.25, rsp: 1.45, rsr: 0.45, rel: 0.4, rst: 0.2, rwr: 0.3, hyaw: 0.1, lan: 0.3, ltw: -0.3 }], [0.4, { syaw: -0.95, rsp: 1.3, rsr: 0.8, rel: 1.0, rst: -0.2 }, 1], [0.56, { syaw: -0.2, pyaw: 0, rsp: 0.85, rsr: 0.1, rel: 1.4, rst: 0.5, hyaw: 0, lan: 0, ltw: 0 }]] },
  batChop: { d: 0.6, k: [[0, { ik: 1, gx: 0, gy: -0.1, gz: 0 }], [0.2, { rsp: 2.6, rsr: 0.15, rel: 1.9, rst: 0.2, spit: -0.2, syaw: -0.2, hpit: -0.15, lsp: 2.3, lel: 1.6 }, 1], [0.3, { rsp: 1.1, rel: 0.3, spit: 0.45, syaw: 0.05, hpit: 0.1, hip: -0.05, pz: 0.06 }], [0.4, { rsp: 0.7, rel: 0.45, spit: 0.5 }, 1], [0.6, { rsp: 0.8, rel: 1.3, spit: 0.15, hip: 0, pz: 0 }]] },
  // knife: forehand slash, backslash, stab
  slash: { d: 0.42, k: [[0, {}], [0.1, { syaw: -0.55, rsp: 1.5, rsr: 0.8, rel: 1.4, rst: -0.3, lsp: 0.8, lel: 1.6, rfc: 1.5 }, 1], [0.19, { syaw: 0.45, rsp: 1.2, rsr: -0.35, rel: 0.35, rst: 0.9, spit: 0.2, pz: 0.04 }], [0.27, { syaw: 0.55, rsr: -0.5, rel: 0.7 }, 1], [0.42, { syaw: 0, rsp: 0.75, rsr: 0.05, rel: 1.5, rst: 0.4, spit: 0.1, pz: 0 }]] },
  backslash: { d: 0.42, k: [[0, {}], [0.1, { syaw: 0.45, rsp: 1.3, rsr: -0.45, rel: 1.6, rst: 1.2 }, 1], [0.19, { syaw: -0.4, rsp: 1.45, rsr: 0.55, rel: 0.4, rst: -0.1, spit: 0.18 }], [0.27, { syaw: -0.5, rsr: 0.7 }, 1], [0.42, { syaw: 0, rsp: 0.75, rsr: 0.05, rel: 1.5, rst: 0.4, spit: 0.1 }]] },
  stab: { d: 0.4, k: [[0, {}], [0.1, { rsp: 0.35, rel: 2.1, rsr: 0.1, rst: 0.2, syaw: -0.35, spit: 0.05 }, 1], [0.17, { rsp: 1.45, rel: 0.12, rsr: -0.1, rst: 0.1, syaw: 0.3, spit: 0.28, pz: 0.07, rsf: 1, ran: 0.25 }, 1], [0.24, { rsp: 1.4, rel: 0.25 }], [0.4, { rsp: 0.75, rel: 1.5, rst: 0.4, syaw: 0, spit: 0.1, pz: 0, rsf: 0, ran: 0 }]] },
  // grenade: overhand throw
  throw: { d: 0.62, k: [[0, {}], [0.16, { rsp: 1.3, rsr: 1.1, rel: 1.9, rst: -1.1, rwr: 0.3, syaw: -0.75, pyaw: -0.25, spit: -0.18, lsp: 1.35, lsr: 0.1, lel: 0.3, hyaw: 0.6, hpit: -0.1, pz: -0.04, rfc: 1.3 }, 1], [0.27, { rsp: 2.5, rsr: 0.35, rel: 0.6, rst: -0.4, rwr: -0.2, syaw: 0.35, pyaw: 0.2, spit: 0.25, lsp: 0.5, lel: 1.4, hyaw: -0.2, pz: 0.05, rfc: 0.3 }], [0.38, { rsp: 0.9, rsr: -0.2, rel: 0.5, rst: 0.4, syaw: 0.5, spit: 0.35, hpit: 0.1, ran: 0.35 }, 1], [0.62, { rsp: 0.2, rsr: 0.08, rel: 0.4, rst: 0.3, syaw: 0.1, pyaw: 0, spit: 0.08, lsp: 0.1, lel: 0.3, hyaw: 0, hpit: 0, pz: 0, ran: 0 }]] },
  // reloads, normalised to the weapon's reload time (d = 1). ik / g* steer the support hand onto the gun.
  reloadPistol: { d: 1, k: [[0, { ik: 1, gx: 0.012, gy: -0.03, gz: -0.022 }], [0.1, { rsp: 0.75, rel: 1.75, rsr: -0.05, rst: 0.75, rwr: -0.2, hpit: 0.3, syaw: -0.05, ik: 0.6, gy: 0.02, gz: -0.07 }], [0.18, { ik: 0, lsp: 0.1, lsr: 0.25, lel: 0.8, lst: 0.6, lfc: 1.0 }], [0.34, { lsp: -0.12, lsr: 0.3, lel: 1.0, lst: 0.9 }, 1], [0.5, { ik: 1, gx: 0, gy: 0.05, gz: -0.08, lsp: 0.5, lel: 1.6 }], [0.58, { gy: 0.0, gz: -0.05 }, 1], [0.68, { gx: 0, gy: -0.1, gz: 0.075 }], [0.77, { gy: -0.03, gz: 0.075, rwr: -0.1 }, 1], [0.84, { gy: -0.1 }], [1, { gx: 0.012, gy: -0.03, gz: -0.022, rsp: 'B', rel: 'B', rsr: 'B', rst: 'B', rwr: 'B', hpit: 'B', syaw: 'B', lsp: 'B', lsr: 'B', lel: 'B', lst: 'B', lfc: 'B' }]] },
  reloadRifle: { d: 1, k: [[0, { ik: 1 }], [0.08, { rsp: 0.45, rel: 1.75, rwr: 0.1, rsr: 0.2, rst: 0.4, syaw: -0.15, hpit: 0.32, spit: 0.1 }], [0.14, { gx: 0, gy: -0.2, gz: -0.1 }], [0.22, { gy: -0.21, gz: -0.24 }, 1], [0.3, { ik: 0, lsp: 0.35, lsr: -0.05, lel: 1.7, lst: 1.0, lfc: 1.1 }], [0.44, { lsp: 0.1, lsr: 0.1, lel: 1.9, lst: 1.2 }, 1], [0.56, { ik: 1, gy: -0.21, gz: -0.26 }], [0.66, { gy: -0.2, gz: -0.1 }, 1], [0.72, { gz: -0.08 }], [0.82, { gx: 0, gy: -0.02, gz: 0.09 }], [0.88, { gy: 0.06, gz: 0.09 }, 1], [1, { gx: 'B', gy: 'B', gz: 'B', rsp: 'B', rel: 'B', rwr: 'B', rsr: 'B', rst: 'B', syaw: 'B', hpit: 'B', spit: 'B', lsp: 'B', lsr: 'B', lel: 'B', lst: 'B', lfc: 'B' }]] },
  reloadShotgun: { d: 1, k: [[0, { ik: 1 }], [0.07, { rsp: 0.4, rel: 1.6, rwr: 0.15, rsr: 0.25, rst: 0.5, syaw: -0.2, hpit: 0.3, spit: 0.08 }], [0.13, { ik: 0, lsp: 0.2, lsr: 0.2, lel: 1.2, lst: 0.7, lfc: 1.2 }], [0.22, { ik: 1, gx: 0, gy: -0.12, gz: -0.05 }], [0.28, { gy: -0.07 }, 1], [0.35, { ik: 0 }], [0.44, { ik: 1, gy: -0.12 }], [0.5, { gy: -0.07 }, 1], [0.57, { ik: 0 }], [0.66, { ik: 1, gy: -0.12 }], [0.72, { gy: -0.07 }, 1], [0.8, { gx: 0, gy: -0.34, gz: 0.012 }], [0.86, { gy: -0.24 }], [0.92, { gy: -0.34 }, 1], [1, { gx: 'B', gy: 'B', gz: 'B', rsp: 'B', rel: 'B', rwr: 'B', rsr: 'B', rst: 'B', syaw: 'B', hpit: 'B', spit: 'B', lsp: 'B', lsr: 'B', lel: 'B', lst: 'B', lfc: 'B' }]] },
  // draw / holster (pistol at the right hip; long guns slung on the back)
  drawPistol: { d: 0.5, k: [[0, { rsp: -0.18, rsr: 0.3, rel: 0.9, rst: -0.4, rwr: 0.1, hyaw: -0.15, hpit: 0.15, rsh: 0.2 }], [0.12, { rsp: -0.2, rel: 1.0 }, 1], [0.3, { rsp: 0.6, rsr: 0.05, rel: 1.3, rst: 0.3, hyaw: 0, hpit: 0, rsh: 0 }], [0.5, {}]] },
  drawLong: { d: 0.6, k: [[0, { rsp: 2.5, rsr: 0.25, rel: 2.4, rst: 0.2, hyaw: -0.25, rsh: 0.5, ik: 0 }], [0.14, { rsp: 2.6, rel: 2.5 }, 1], [0.34, { rsp: 1.2, rsr: 0.2, rel: 1.6, rst: 0.6, rsh: 0.1, hyaw: 0, ik: 0.3 }], [0.6, { ik: 1 }]] },
  holster: { d: 0.4, k: [[0, {}], [0.2, { rsp: -0.18, rsr: 0.3, rel: 0.9, rst: -0.4, hpit: 0.12, rfc: 1.1 }, 1], [0.4, { rfc: 0.4 }]] },
  // traversal
  vault: { d: 1, full: 1, k: [[0, { hip: 0.9, spit: 0.25, lsp: 0.9, rsp: 0.9, lel: 0.4, rel: 0.4, lsr: 0.1, rsr: 0.1, lhp: 0.3, lkn: 0.5, rhp: 0.1, rkn: 0.3 }], [0.3, { hip: 1.05, spit: 0.55, lsp: 1.3, rsp: 1.3, lel: 0.15, rel: 0.15, lsr: 0.2, rsr: 0.2, lhp: 1.5, lkn: 2.0, rhp: 1.2, rkn: 2.1, lhr: 0.3, rhr: 0.1, rrol: 0.25, yoff: 0.0, lan: 0.6, ran: 0.6 }, 1], [0.55, { hip: 1.0, spit: 0.3, lsp: 0.6, rsp: 0.9, lhp: 1.2, lkn: 1.0, rhp: 1.4, rkn: 1.4, rrol: 0.1, lsr: 0.6, rsr: 0.3 }], [0.8, { hip: 0.86, spit: 0.25, lsp: 0.4, rsp: 0.5, lel: 0.7, rel: 0.7, lhp: 0.6, lkn: 1.1, rhp: 0.2, rkn: 0.6, lhr: 0.05, rhr: 0.05, rrol: 0, lsr: 0.3, rsr: 0.3, lan: 0.1, ran: 0.2 }], [1, { hip: 0.9, spit: 0.15, lsp: 0.2, rsp: 0.2, lhp: 0.3, lkn: 0.5, rhp: 0.1, rkn: 0.3 }]] },
  climb: { d: 1, full: 1, k: [[0, { hip: 0.95, spit: 0.05, lsp: 2.7, rsp: 2.7, lel: 0.4, rel: 0.4, lsr: 0.15, rsr: 0.15, lst: 0, rst: 0, lhp: 0.6, lkn: 1.0, rhp: 0.0, rkn: 0.2, hpit: -0.4, lfc: 1.1, rfc: 1.1 }], [0.3, { hip: 0.95, spit: 0.2, lsp: 2.2, rsp: 2.2, lel: 1.6, rel: 1.6, lhp: 1.4, lkn: 1.9, rhp: 0.4, rkn: 0.9, hpit: -0.2 }], [0.6, { hip: 0.9, spit: 0.7, lsp: 0.6, rsp: 0.6, lel: 0.6, rel: 0.6, lsr: 0.6, rsr: 0.6, lhp: 1.7, lkn: 2.3, rhp: 1.2, rkn: 2.2, hpit: 0.2 }, 1], [1, { hip: 0.9, spit: 0.15, lsp: 0.1, rsp: 0.1, lel: 0.3, rel: 0.3, lsr: 0.1, rsr: 0.1, lhp: 0.3, lkn: 0.5, rhp: 0.1, rkn: 0.3, hpit: 0, lfc: 0.4, rfc: 0.4 }]] },
  // vehicles: stepping out of a car door (car on the character's right), sliding in
  getOut: { d: 0.7, full: 1, k: [[0, { hip: 0.6, spit: 0.55, hpit: 0.1, lhp: 1.3, lkn: 1.7, rhp: 1.1, rkn: 1.6, lan: 0.2, ran: 0.4, rsp: 1.6, rsr: 0.7, rel: 0.6, rst: 0.4, lsp: 0.5, lel: 0.6, srol: 0.15, syaw: -0.2, rfc: 1.1 }], [0.3, { hip: 0.78, spit: 0.32, lhp: 0.7, lkn: 1.0, rhp: 0.6, rkn: 0.9, rsp: 1.5, rsr: 0.8, rel: 0.4, srol: 0.08 }, 1], [0.7, { hip: 0.95, spit: 0.04, hpit: 0, lhp: 0, lkn: 0.05, rhp: 0, rkn: 0.05, lan: 0, ran: 0, rsp: 0.03, rsr: 0.085, rel: 0.22, rst: 0.3, lsp: 0.03, lel: 0.22, srol: 0, syaw: 0, rfc: 0.32 }]] },
  getIn: { d: 0.6, k: [[0, { spit: 0.55, srol: -0.35, syaw: 0.35, hpit: 0.3, hyaw: 0.3, lsp: 1.3, lsr: 0.6, lel: 0.4, rsp: 0.7, rel: 0.8, lhp: 0.6, lkn: 0.4, lhr: 0.45, hip: 0.52 }], [0.25, { spit: 0.3, srol: -0.15, syaw: 0.15, hpit: 0.15, lhp: 1.2, lkn: 0.8, lhr: 0.2, hip: 0.46 }, 1], [0.6, {}]] },
  // the door: reaching for the handle (side +1 = left hand), then the pull
  doorReach: { d: 0.5, k: [[0, {}], [0.3, { lsp: 1.05, lsr: 0.35, lel: 0.45, lst: 0.4, spit: 0.12, hyaw: 0.2, lfc: 1.2, syaw: 0.15 }, 1], [0.5, { lsp: 0.9, lel: 0.8, syaw: 0.25 }]] },
  // carjacking: reach in, grab, haul the driver out and throw them down (the door is on the character's left)
  carjack: { d: 1.2, k: [[0, {}], [0.25, { lsp: 1.25, lsr: 0.25, lel: 0.5, lst: 0.6, rsp: 1.1, rsr: 0.1, rel: 0.7, rst: 0.6, syaw: 0.45, spit: 0.35, hyaw: 0.3, lfc: 0.2, rfc: 0.2, pz: 0.06 }], [0.45, { lsp: 1.3, rsp: 1.25, lel: 0.35, rel: 0.4, lfc: 1.5, rfc: 1.5, spit: 0.42 }, 1], [0.75, { lsp: 0.55, rsp: 0.5, lel: 1.9, rel: 1.9, syaw: -0.2, spit: -0.15, pz: -0.08, hyaw: -0.1 }, 1], [0.95, { lsp: 0.8, rsp: 0.9, lel: 0.9, rel: 0.7, syaw: -0.65, spit: 0.25, pz: 0.02, lfc: 0.4, rfc: 0.4 }], [1.2, {}]] },
  // getting up from the ground (face up)
  getupBack: { d: 1.1, full: 1, k: [[0, { rpit: -1.45, yoff: 0.13, hip: 0.1, lhp: 0.3, rhp: 0.2, lkn: 0.4, rkn: 0.2, spit: 0, lsp: 0.4, rsp: 0.4, lsr: 0.9, rsr: 0.9, lel: 0.6, rel: 0.6 }], [0.3, { rpit: -0.7, yoff: 0.0, hip: 0.18, spit: 0.5, lhp: 1.4, rhp: 0.3, lkn: 2.2, rkn: 0.5, lsp: -0.6, rsp: 0.3, lsr: 0.6, rsr: 0.3, lel: 0.2, rel: 1.0, hpit: 0.3 }], [0.6, { rpit: 0, hip: 0.42, spit: 0.85, lhp: 1.9, rhp: 1.6, lkn: 2.4, rkn: 2.0, lsp: 0.5, rsp: 0.5, lel: 0.5, rel: 0.5, lsr: 0.3, rsr: 0.3, lan: 0.3, ran: 0.6, hpit: 0.2 }, 1], [1.1, { hip: 0.95, spit: 0.05, lhp: 0, rhp: 0, lkn: 0.05, rkn: 0.05, lsp: 0.03, rsp: 0.03, lel: 0.22, rel: 0.22, lsr: 0.085, rsr: 0.085, lan: 0, ran: 0, hpit: 0 }]] },
  getupFront: { d: 1.1, full: 1, k: [[0, { rpit: 1.5, yoff: 0.12, hip: 0.05, lhp: -0.1, rhp: -0.05, lkn: 0.2, rkn: 0.4, spit: 0, lsp: 2.6, rsp: 2.4, lsr: 0.6, rsr: 0.5, lel: 1.4, rel: 1.2 }], [0.35, { rpit: 0.9, yoff: 0.0, hip: 0.35, spit: 0.2, lhp: 0.8, rhp: 0.3, lkn: 1.7, rkn: 1.5, lsp: 1.5, rsp: 1.5, lel: 0.2, rel: 0.2, lsr: 0.2, rsr: 0.2, hpit: -0.4, lan: 0.6, ran: 0.6 }, 1], [0.65, { rpit: 0, hip: 0.5, spit: 0.75, lhp: 1.8, rhp: 1.5, lkn: 2.2, rkn: 2.0, lsp: 0.8, rsp: 0.8, lel: 0.4, rel: 0.4, hpit: 0.1, lan: 0.3, ran: 0.5 }, 1], [1.1, { hip: 0.95, spit: 0.05, lhp: 0, rhp: 0, lkn: 0.05, rkn: 0.05, lsp: 0.03, rsp: 0.03, lel: 0.22, rel: 0.22, lsr: 0.085, rsr: 0.085, lan: 0, ran: 0, hpit: 0 }]] },
  // a heavy blow or a hit while standing: snapped back, a stumble step, recover (direction mirrored / scaled)
  stagger: { d: 0.7, k: [[0, {}], [0.08, { spit: -0.42, hpit: -0.35, srol: 0.12, syaw: 0.25, lsp: -0.35, rsp: 0.6, lsr: 0.75, rsr: 0.9, lel: 0.6, rel: 1.3, lsh: 0.6, rsh: 0.5, pz: -0.06 }, 1], [0.25, { spit: -0.2, hpit: -0.15, srol: 0.18, syaw: 0.1, lsp: 0.3, rsp: 0.8, lsr: 0.55, rsr: 0.45, lel: 1.0, rel: 1.4, pz: -0.03 }], [0.45, { spit: 0.22, hpit: 0.15, srol: 0.05, syaw: 0, lsp: 0.25, rsp: 0.3, lsr: 0.2, rsr: 0.2, lel: 0.6, rel: 0.7, lsh: 0, rsh: 0, pz: 0.02 }, 1], [0.7, {}]] },
};
// death falls (full body), indexed by direction: back (deathDir > 0) and front
export const DEATH = {
  back: { d: 1.05, full: 1, k: [[0, {}], [0.12, { spit: -0.35, hpit: -0.4, lsp: 0.6, rsp: 0.9, lsr: 0.7, rsr: 0.9, lel: 0.5, rel: 0.6, hip: 0.9, lkn: 0.3, rkn: 0.4, lfc: 0.2, rfc: 0.2 }], [0.38, { hip: 0.42, spit: 0.25, hpit: 0.35, lhp: 1.5, rhp: 1.3, lkn: 1.5, rkn: 1.9, lan: -0.3, ran: 0.1, lsp: 0.4, rsp: 0.3, lsr: 0.5, rsr: 0.6, lel: 0.7, rel: 0.9 }], [0.6, { hip: 0.16, rpit: -0.35, spit: 0.1, lhp: 1.5, rhp: 1.2, lkn: 0.7, rkn: 1.1, lan: 0.2, ran: 0.4 }], [0.82, { hip: 0.02, rpit: -1.58, yoff: 0.12, spit: -0.05, hpit: -0.25, lhp: 0.22, rhp: 0.5, lkn: 0.25, rkn: 0.7, lsp: 0.2, rsp: -0.15, lsr: 1.0, rsr: 0.85, lel: 0.4, rel: 0.3, lst: 0.2, rst: 0.6, lan: 0.6, ran: 0.6 }], [0.93, { rpit: -1.5, hpit: -0.35, lsr: 1.08, rsr: 0.95 }], [1.05, { rpit: -1.57, hpit: -0.3 }]] },
  front: { d: 1.0, full: 1, k: [[0, {}], [0.12, { spit: 0.4, hpit: 0.3, hip: 0.88, lkn: 0.5, rkn: 0.4, lsp: 0.3, rsp: 0.2, lsr: 0.3, rsr: 0.3, lel: 0.4, rel: 0.5 }], [0.36, { hip: 0.5, spit: 0.55, lhp: 1.2, rhp: 1.5, lkn: 2.0, rkn: 1.9, lan: 0.6, ran: 0.6, lsp: 0.9, rsp: 1.0, lel: 0.3, rel: 0.4 }], [0.62, { hip: 0.18, rpit: 0.6, spit: 0.35, lhp: 0.8, rhp: 1.0, lkn: 1.7, rkn: 1.6, lsp: 1.6, rsp: 1.6, lsr: 0.4, rsr: 0.4 }], [0.8, { hip: 0.02, rpit: 1.57, yoff: 0.12, spit: 0, hpit: -0.6, hyaw: 1.1, lhp: -0.05, rhp: 0.15, lkn: 0.15, rkn: 0.6, lan: 0.9, ran: 0.8, lsp: 2.5, rsp: 0.3, lsr: 0.7, rsr: 0.4, lel: 1.4, rel: 0.3, lst: 0.3, rst: -0.5 }], [0.9, { rpit: 1.5, hpit: -0.55 }], [1.0, { rpit: 1.57, hpit: -0.6 }]] },
};

// ---- gestures for ch.gest. Each: keyframes, a loop region held while the gesture stays set, and an optional head layer.
// u: upper body only (legs keep standing). mir: may play mirrored for variety. head: additive head motion while held.
export const GESTURES = {
  talk: { d: 2.4, loop: [0.4, 2.4], mir: 1, k: [[0, {}], [0.4, { rsp: 0.45, rsr: 0.12, rst: 0.6, rel: 1.35, lsp: 0.24, lel: 1.0, lst: 0.55, rfc: 0.5, lfc: 0.4 }], [1.0, { rsp: 0.55, rst: 0.35, rel: 1.2, rsr: 0.2 }], [1.6, { rsp: 0.38, rst: 0.7, rel: 1.45, lsp: 0.3, lel: 1.15 }], [2.4, { rsp: 0.45, rsr: 0.12, rst: 0.6, rel: 1.35, lsp: 0.24, lel: 1.0 }]] },
  explain: { d: 2.6, loop: [0.5, 2.6], mir: 1, k: [[0, {}], [0.5, { lsp: 0.55, lsr: 0.12, lel: 1.45, lst: -0.25, rsp: 0.55, rsr: 0.12, rel: 1.45, rst: -0.25, lfc: 0.15, rfc: 0.15, spit: 0.06 }], [1.2, { lsr: 0.32, rsr: 0.32, lst: -0.5, rst: -0.5, lel: 1.3, rel: 1.3 }], [1.9, { lsr: 0.1, rsr: 0.15, lst: -0.15, rst: -0.2, lsp: 0.62, rsp: 0.6 }], [2.6, { lsp: 0.55, lsr: 0.12, lel: 1.45, lst: -0.25, rsp: 0.55, rsr: 0.12, rel: 1.45, rst: -0.25 }]], head: [0.04, 0.03] },
  point: { d: 1.5, loop: [0.5, 1.5], mir: 0, k: [[0, {}], [0.3, { rsp: 1.5, rsr: 0.05, rst: 0.1, rel: 0.12, rwr: -0.05, syaw: -0.15, spit: 0.05, rfc: 0.9, rsf: 0.5 }, 1], [0.5, { rsp: 1.42 }], [1.5, { rsp: 1.44 }]] },
  shrug: { d: 2.2, loop: [1.0, 2.2], mir: 0, k: [[0, {}], [0.3, { lsh: 1, rsh: 1, lsp: 0.25, lsr: 0.38, lst: -0.85, lel: 1.4, rsp: 0.25, rsr: 0.38, rst: -0.85, rel: 1.4, hrol: 0.16, hpit: 0.05, lfc: 0.1, rfc: 0.1, spit: -0.04 }, 1], [0.55, { lsh: 0.85, rsh: 0.85 }], [1.0, { lsh: 0.1, rsh: 0.1, lsr: 0.2, rsr: 0.2, lst: -0.4, rst: -0.4, lel: 1.0, rel: 1.0, hrol: 0.08, lsp: 0.15, rsp: 0.15 }], [2.2, { lsh: 0.05, rsh: 0.05 }]] },
  dismiss: { d: 1.4, loop: [1.0, 1.4], mir: 1, k: [[0, {}], [0.22, { rsp: 0.75, rsr: 0.05, rel: 1.75, rst: 0.9, rfc: 0.3, hyaw: 0.1 }, 1], [0.42, { rsp: 0.55, rsr: 0.75, rel: 0.55, rst: -0.3, hyaw: -0.3, hrol: -0.1, hpit: -0.08 }], [1.0, { rsp: 0.1, rsr: 0.15, rel: 0.4, rst: 0.3, hyaw: -0.15, hrol: 0 }], [1.4, {}]] },
  chop: { d: 1.6, loop: [0.25, 1.05], mir: 1, k: [[0, {}], [0.25, { rsp: 1.05, rsr: 0.1, rel: 1.5, rst: 0.95, rfc: 0.15, spit: 0.04 }, 1], [0.38, { rsp: 0.62, rel: 1.15, spit: 0.12, hpit: 0.1 }, 1], [0.65, { rsp: 1.0, rel: 1.45, spit: 0.05, hpit: 0 }, 1], [0.78, { rsp: 0.6, rel: 1.15, spit: 0.12, hpit: 0.1 }, 1], [1.05, { rsp: 1.05, rel: 1.5, spit: 0.04, hpit: 0 }], [1.6, {}]] },
  palmsUp: { d: 2.0, loop: [0.4, 2.0], mir: 0, k: [[0, {}], [0.4, { lsp: 0.38, lsr: 0.3, lel: 1.45, lst: -0.75, rsp: 0.38, rsr: 0.3, rel: 1.45, rst: -0.75, lfc: 0.1, rfc: 0.1, lsh: 0.3, rsh: 0.3, hpit: -0.05 }, 1], [1.2, { lsp: 0.45, rsp: 0.45, lsr: 0.38, rsr: 0.38, lsh: 0.4, rsh: 0.4 }], [2.0, { lsp: 0.38, rsp: 0.38, lsr: 0.3, rsr: 0.3, lsh: 0.3, rsh: 0.3 }]] },
  nod: { d: 1.2, loop: [0, 1.2], add: 1, k: [[0, { hpit: 0 }], [0.18, { hpit: 0.2 }, 1], [0.38, { hpit: -0.03 }, 1], [0.56, { hpit: 0.16 }, 1], [0.78, { hpit: 0.0 }, 1], [1.2, { hpit: 0 }]] },
  shake: { d: 1.3, loop: [0, 1.3], add: 1, k: [[0, { hyaw: 0 }], [0.18, { hyaw: 0.28, hpit: 0.04 }, 1], [0.44, { hyaw: -0.3 }, 1], [0.7, { hyaw: 0.24 }, 1], [0.94, { hyaw: -0.15 }, 1], [1.3, { hyaw: 0, hpit: 0 }]] },
  arms: { d: 1.6, loop: [0.6, 1.6], mir: 0, k: [[0, {}], [0.6, POSE.crossed], [1.6, POSE.crossed]] },
  hips: { d: 1.4, loop: [0.5, 1.4], mir: 0, k: [[0, {}], [0.5, POSE.hips], [1.4, POSE.hips]] },
  think: { d: 2.0, loop: [0.6, 2.0], mir: 0, k: [[0, {}], [0.6, { rsp: 0.82, rsr: -0.1, rst: 0.8, rel: 2.3, rwr: 0.3, lsp: 0.42, lsr: -0.1, lst: 1.28, lel: 1.6, hrol: -0.1, hpit: 0.1, rfc: 0.9, lfc: 0.6 }], [1.3, { rwr: 0.35, hrol: -0.12 }], [2.0, { rwr: 0.3, hrol: -0.1 }]] },
  wave: { d: 1.6, loop: [0.3, 1.1], mir: 1, k: [[0, {}], [0.3, { rsp: 2.45, rsr: 0.45, rst: -0.2, rel: 0.6, rfc: 0.05, hrol: 0.05 }], [0.5, { rel: 0.95, rsr: 0.35 }], [0.7, { rel: 0.5, rsr: 0.5 }], [0.9, { rel: 0.95, rsr: 0.35 }], [1.1, { rel: 0.6, rsr: 0.45 }], [1.6, {}]] },
  hail: { d: 2.1, loop: [0.85, 1.65], mir: 0, k: [[0, {}], [0.2, { rsp: 0.95, rsr: -0.12, rst: 0.6, rel: 2.42, rwr: 0.25, rfc: 0.9, hpit: -0.06, spit: -0.03 }, 1], [0.5, { rsp: 0.97, hpit: -0.1 }], [0.85, { rsp: 2.5, rsr: 0.42, rst: -0.2, rel: 0.5, rwr: 0, rfc: 0.05, hpit: -0.05, hrol: 0.05, spit: -0.04 }, 1], [1.05, { rel: 0.9, rsr: 0.3 }], [1.25, { rel: 0.45, rsr: 0.5 }], [1.45, { rel: 0.9, rsr: 0.3 }], [1.65, { rel: 0.5, rsr: 0.42 }], [2.1, {}]] }, // whistling for a cab (game/taxi.js)
  beckon: { d: 1.4, loop: [0.3, 1.1], mir: 1, k: [[0, {}], [0.3, { rsp: 0.6, rsr: 0.15, rel: 1.4, rst: -0.6, rfc: 0.1 }], [0.5, { rel: 1.75, rfc: 1.2 }], [0.7, { rel: 1.4, rfc: 0.1 }], [0.9, { rel: 1.75, rfc: 1.2 }], [1.1, { rel: 1.4, rfc: 0.1 }], [1.4, {}]], head: [0.06, 0] },
  facepalm: { d: 2.2, loop: [0.8, 2.2], mir: 1, k: [[0, {}], [0.45, { rsp: 0.95, rsr: -0.15, rst: 0.55, rel: 2.45, rwr: 0.2, hpit: 0.35, spit: 0.08, rfc: 0.3 }, 1], [0.8, { hpit: 0.42, hyaw: 0.1 }], [1.5, { hyaw: -0.1 }], [2.2, { hyaw: 0.05 }]] },
  clap: { d: 1.4, loop: [0.3, 1.1], mir: 0, k: [[0, {}], [0.3, { lsp: 0.75, lsr: 0.15, lel: 1.4, lst: 0.9, rsp: 0.75, rsr: 0.15, rel: 1.4, rst: 0.9, lfc: 0.1, rfc: 0.1 }], [0.4, { lsr: -0.08, rsr: -0.08 }, 1], [0.55, { lsr: 0.2, rsr: 0.2 }], [0.7, { lsr: -0.08, rsr: -0.08 }, 1], [0.85, { lsr: 0.2, rsr: 0.2 }], [1.0, { lsr: -0.08, rsr: -0.08 }, 1], [1.1, { lsr: 0.15, rsr: 0.15 }], [1.4, {}]] },
  salute: { d: 1.6, loop: [0.5, 1.6], mir: 0, k: [[0, {}], [0.35, { rsp: 1.35, rsr: 1.0, rst: 0.9, rel: 2.35, rwr: -0.2, rfc: 0.05, hpit: -0.05 }, 1], [1.6, {}]] },
  threaten: { d: 1.4, loop: [0.3, 1.1], mir: 1, k: [[0, {}], [0.3, { rsp: 1.2, rsr: 0.2, rel: 1.6, rst: 0.4, rfc: 1.55, spit: 0.12, syaw: -0.15 }], [0.45, { rel: 1.3, rsp: 1.3 }], [0.6, { rel: 1.6, rsp: 1.2 }], [0.75, { rel: 1.3, rsp: 1.3 }], [0.9, { rel: 1.6, rsp: 1.2 }], [1.1, { rel: 1.45 }], [1.4, {}]] },
  headScratch: { d: 2.0, loop: [0.5, 1.5], mir: 1, k: [[0, {}], [0.5, { rsp: 2.0, rsr: 0.75, rst: 0.6, rel: 2.4, rwr: 0.3, hpit: 0.12, hrol: -0.1, rfc: 0.7 }], [0.75, { rwr: 0.0, rfc: 1.0 }], [1.0, { rwr: 0.3, rfc: 0.7 }], [1.25, { rwr: 0.0, rfc: 1.0 }], [1.5, { rwr: 0.3 }], [2.0, {}]] },
  checkWatch: { d: 2.0, loop: [0.5, 1.6], mir: 0, k: [[0, {}], [0.5, { lsp: 0.95, lsr: -0.15, lel: 1.75, lst: 1.15, lwr: -0.1, hpit: 0.35, hyaw: 0.15, lfc: 0.6 }, 1], [1.6, { hpit: 0.33 }], [2.0, {}]] },
  rubHands: { d: 1.6, loop: [0.4, 1.2], mir: 0, k: [[0, {}], [0.4, { lsp: 0.5, lsr: -0.05, lel: 1.5, lst: 0.95, rsp: 0.5, rsr: -0.05, rel: 1.5, rst: 0.95, lfc: 0.4, rfc: 0.4 }], [0.6, { lsp: 0.56, rsp: 0.45 }], [0.8, { lsp: 0.45, rsp: 0.56 }], [1.0, { lsp: 0.56, rsp: 0.45 }], [1.2, { lsp: 0.5, rsp: 0.5 }], [1.6, {}]] },
  handshake: { d: 1.8, loop: [0.5, 1.3], mir: 0, k: [[0, {}], [0.4, { rsp: 0.8, rsr: 0.0, rel: 0.75, rst: 0.65, rwr: 0, rfc: 0.9, spit: 0.08, pz: 0.03 }], [0.6, { rsp: 0.9 }], [0.8, { rsp: 0.72 }], [1.0, { rsp: 0.88 }], [1.2, { rsp: 0.76 }], [1.3, { rsp: 0.8 }], [1.8, {}]], head: [0.05, 0] },
  hug: { d: 1.6, loop: [0.6, 1.6], mir: 0, k: [[0, {}], [0.6, { lsp: 1.2, lsr: 0.45, lel: 1.6, lst: 1.1, rsp: 1.35, rsr: 0.35, rel: 1.4, rst: 1.0, spit: 0.15, pz: 0.08, hyaw: 0.35, hrol: 0.12, lfc: 0.5, rfc: 0.5 }], [1.6, { lsp: 1.25, rsp: 1.3 }]] },
  push: { d: 0.9, loop: [0.5, 0.9], mir: 0, k: [[0, {}], [0.12, { lsp: 0.75, lel: 1.9, rsp: 0.75, rel: 1.9, lst: 0.3, rst: 0.3, spit: 0.05, pz: -0.03 }, 1], [0.24, { lsp: 1.45, lel: 0.25, rsp: 1.45, rel: 0.25, lst: 0.1, rst: 0.1, lwr: -0.6, rwr: -0.6, spit: 0.3, pz: 0.1, lfc: 0.1, rfc: 0.1 }, 1], [0.5, { lsp: 1.25, lel: 0.5, rsp: 1.25, rel: 0.5, spit: 0.15, pz: 0.04 }], [0.9, { lsp: 0.4, lel: 0.6, rsp: 0.4, rel: 0.6, lwr: 0, rwr: 0, spit: 0.05, pz: 0 }]] },
  handsUp: { d: 1.0, loop: [0.4, 1.0], mir: 0, k: [[0, {}], [0.4, POSE.handsup, 1], [0.7, { lsr: 1.45, rsr: 1.35 }], [1.0, { lsr: 1.4, rsr: 1.4 }]] },
  phone: { d: 1.6, loop: [0.5, 1.6], mir: 0, prop: 'phone', k: [[0, {}], [0.5, POSE.phoneEar], [1.0, { hpit: 0.1 }], [1.6, { hpit: 0.02 }]] },
  text: { d: 2.4, loop: [0.5, 2.4], mir: 0, prop: 'phone', k: [[0, {}], [0.5, POSE.phoneLook], [1.4, { lfc: 0.9, hpit: 0.45 }], [2.4, { lfc: 0.7, hpit: 0.42 }]] },
  smoke: { d: 5.0, loop: [0, 5.0], mir: 0, k: [[0, { rsp: 0.3, rsr: 0.1, rel: 1.05, rst: 0.4, rfc: 0.5 }], [1.6, { rsp: 0.3, rel: 1.05 }], [2.1, { rsp: 0.75, rsr: 0.05, rel: 2.45, rst: 0.75, rwr: 0.2, hpit: -0.05 }, 1], [2.9, { rsp: 0.78, rel: 2.4, hpit: -0.08 }], [3.4, { rsp: 0.32, rel: 1.15, rst: 0.4, rwr: 0, hpit: -0.12 }], [5.0, { rsp: 0.3, rel: 1.05, hpit: 0 }]] },
  drink: { d: 4.0, loop: [0, 4.0], mir: 0, k: [[0, { rsp: 0.35, rel: 1.45, rst: 0.5, rsr: 0.05, rfc: 1.1 }], [1.2, { rsp: 0.35 }], [1.7, { rsp: 0.85, rel: 2.35, rst: 0.65, rwr: -0.4, hpit: -0.32, spit: -0.06 }, 1], [2.4, { rsp: 0.95, hpit: -0.38 }], [2.9, { rsp: 0.36, rel: 1.45, rwr: 0, hpit: 0, spit: 0 }], [4.0, { rsp: 0.35 }]] },
  cower: { d: 1.0, loop: [0.4, 1.0], mir: 0, k: [[0, {}], [0.3, { lsp: 2.3, rsp: 2.4, lsr: 0.3, rsr: 0.3, lel: 2.3, rel: 2.25, lst: 0, rst: 0, hpit: 0.45, spit: 0.35, lsh: 1, rsh: 1, lfc: 1.0, rfc: 1.0 }, 1], [1.0, { lsp: 2.32, rsp: 2.38 }]] },
  pocket: { d: 1.2, loop: [0.5, 1.2], mir: 0, k: [[0, {}], [0.5, POSE.pockets], [1.2, POSE.pockets]] },
  panic: { d: 1.2, loop: [0, 1.2], mir: 0, k: [[0, { lsp: 2.3, lsr: 0.55, lel: 0.9, lst: 0.1, rsp: -0.35, rsr: 0.45, rel: 0.7, lfc: 0.1, rfc: 0.2, lsh: 0.7, rsh: 0.4 }], [0.3, { lsp: 1.1, lsr: 0.9, lel: 0.5, rsp: 0.9, rsr: 0.7, rel: 1.2 }], [0.6, { lsp: -0.3, lsr: 0.5, lel: 0.8, rsp: 2.4, rsr: 0.5, rel: 0.8, lsh: 0.4, rsh: 0.7 }], [0.9, { lsp: 0.8, lsr: 0.75, lel: 1.3, rsp: 1.2, rsr: 0.9, rel: 0.5 }], [1.2, { lsp: 2.3, lsr: 0.55, lel: 0.9, rsp: -0.35, rsr: 0.45, rel: 0.7, lsh: 0.7, rsh: 0.4 }]] },
  bow: { d: 1.4, loop: [1.0, 1.4], mir: 0, k: [[0, {}], [0.35, { spit: 0.45, hpit: 0.3 }, 1], [0.7, { spit: 0.4 }], [1.0, { spit: 0.0, hpit: 0.0 }], [1.4, {}]] },
  lookAround: { d: 3.0, loop: [0, 3.0], add: 1, k: [[0, { hyaw: 0 }], [0.6, { hyaw: 0.7, syaw: 0.15 }, 1], [1.4, { hyaw: 0.65 }], [1.9, { hyaw: -0.7, syaw: -0.15 }, 1], [2.6, { hyaw: -0.6 }], [3.0, { hyaw: 0, syaw: 0 }]] },
};
// aliases accepted for ch.gest
export const GEST_ALIAS = { crossArms: 'arms', armsCrossed: 'arms', handsOnHips: 'hips', palms: 'palmsUp', phoneCall: 'phone', call: 'phone', handsup: 'handsUp', surrender: 'handsUp', headShake: 'shake', no: 'shake', yes: 'nod', scratch: 'headScratch', watch: 'checkWatch', pockets: 'pocket', texting: 'text', cigarette: 'smoke' };
// gestures picked automatically while a character speaks (weights; by expression)
export const TALK_SET = {
  neutral: [['explain', 3], ['talk', 4], ['palmsUp', 2], ['chop', 1], ['shrug', 1], ['dismiss', 1], ['point', 1], ['beat', 5], ['rest', 3], ['nod', 1]],
  angry: [['chop', 4], ['point', 3], ['threaten', 1], ['explain', 1], ['beat', 3], ['dismiss', 2], ['shake', 1], ['rest', 1]],
  smile: [['explain', 3], ['palmsUp', 2], ['talk', 3], ['beat', 4], ['nod', 2], ['rest', 3], ['shrug', 1]],
  sad: [['palmsUp', 1], ['shrug', 2], ['beat', 3], ['rest', 6], ['shake', 1], ['facepalm', 1]],
  fear: [['palmsUp', 3], ['handsUp', 1], ['beat', 4], ['rest', 2], ['shake', 2]],
};
// idle fidgets (one-shots layered over the idle stance)
export const FIDGETS = {
  scratchHead: { d: 2.2, mir: 1, k: [[0, {}], [0.5, { rsp: 2.0, rsr: 0.75, rst: 0.6, rel: 2.4, rwr: 0.3, hpit: 0.12, hrol: -0.1, rfc: 0.7 }], [0.75, { rwr: 0.0, rfc: 1.0 }], [1.0, { rwr: 0.3, rfc: 0.7 }], [1.25, { rwr: 0.0 }], [1.5, { rwr: 0.3 }], [2.2, {}]] },
  rubNeck: { d: 2.4, mir: 1, k: [[0, {}], [0.55, { rsp: 1.4, rsr: 0.35, rst: 1.3, rel: 2.5, rwr: 0.2, hpit: 0.2, hrol: 0.1, rfc: 0.5 }], [0.9, { hrol: 0.18, hyaw: 0.1 }], [1.3, { hrol: 0.05, hyaw: -0.1 }], [1.7, { hrol: 0.15 }], [2.4, {}]] },
  checkWatch: { d: 2.0, mir: 0, k: [[0, {}], [0.45, { lsp: 0.95, lsr: -0.15, lel: 1.75, lst: 1.15, lwr: -0.1, hpit: 0.35, hyaw: 0.15, lfc: 0.6 }, 1], [1.4, { hpit: 0.33 }], [2.0, {}]] },
  adjustJacket: { d: 1.6, mir: 0, k: [[0, {}], [0.4, { lsp: 0.75, lsr: -0.05, lel: 1.9, lst: 0.9, rsp: 0.75, rsr: -0.05, rel: 1.9, rst: 0.9, lfc: 1.3, rfc: 1.3, hpit: 0.1 }], [0.7, { lsp: 0.62, rsp: 0.62, lsh: 0.5, rsh: 0.5, spit: -0.05 }, 1], [0.9, { lsh: 0, rsh: 0, spit: 0 }], [1.6, {}]] },
  lookHands: { d: 2.2, mir: 1, k: [[0, {}], [0.5, { rsp: 0.5, rel: 1.6, rst: -0.4, rsr: 0.05, hpit: 0.4, rfc: 0.6 }], [1.2, { rst: 0.1, rfc: 0.9 }], [1.7, { rst: -0.3 }], [2.2, {}]] },
  stretchNeck: { d: 2.0, add: 1, k: [[0, { hrol: 0, hpit: 0 }], [0.5, { hrol: 0.3, hpit: 0.1 }, 1], [1.0, { hrol: -0.28, hpit: 0.12 }, 1], [1.5, { hrol: 0, hpit: -0.15 }, 1], [2.0, { hrol: 0, hpit: 0 }]] },
  shrugShoulders: { d: 1.3, add: 1, k: [[0, { lsh: 0, rsh: 0 }], [0.35, { lsh: 0.9, rsh: 0.9, spit: -0.04 }, 1], [0.7, { lsh: 0, rsh: 0, spit: 0 }], [1.3, { lsh: 0, rsh: 0 }]] },
  wipeNose: { d: 1.3, mir: 1, k: [[0, {}], [0.35, { rsp: 0.9, rsr: -0.2, rst: 0.9, rel: 2.5, rwr: 0.4, hpit: 0.15, rfc: 0.9 }, 1], [0.6, { rst: 0.7, hyaw: 0.08 }], [1.3, {}]] },
  lookBehind: { d: 2.4, add: 1, k: [[0, { hyaw: 0, syaw: 0 }], [0.6, { hyaw: 1.0, syaw: 0.35 }, 1], [1.5, { hyaw: 0.95, syaw: 0.3 }], [2.4, { hyaw: 0, syaw: 0 }]] },
  brushShoulder: { d: 1.4, mir: 1, k: [[0, {}], [0.4, { rsp: 1.0, rsr: -0.45, rst: 1.4, rel: 2.0, hyaw: 0.35, hpit: 0.15 }], [0.6, { rsr: -0.3, rel: 1.6 }], [0.75, { rsr: -0.45, rel: 2.0 }], [1.4, {}]] },
};

// ---- weapon classes (from Character.weapon shapes)
// hold: 'pistol' one hand (+ support), 'long' shouldered long gun; sup: support-hand IK while aiming; rec: recoil
// [shoulder pitch kick, elbow, wrist, spine back, twist, recovery half-life s]; rl: reload clip; dr: draw clip
export const WCLASS = {
  none: null,
  pistol: { hold: 'pistol', rec: [0.3, -0.3, 0.55, 0.04, 0.03, 0.09], rl: 'reloadPistol', dr: 'drawPistol' },
  smg: { hold: 'long', rec: [0.07, 0.05, 0.12, 0.025, 0.03, 0.05], rl: 'reloadRifle', dr: 'drawLong', auto: 1 },
  rifle: { hold: 'long', rec: [0.09, 0.06, 0.08, 0.04, 0.03, 0.06], rl: 'reloadRifle', dr: 'drawLong', auto: 1 },
  shotgun: { hold: 'long', rec: [0.38, 0.15, 0.32, 0.15, 0.1, 0.13], rl: 'reloadShotgun', dr: 'drawLong', pump: 1 },
  bat: { hold: 'melee', melee: ['batFore', 'batBack', 'batFore', 'batChop'] },
  knife: { hold: 'melee', melee: ['slash', 'backslash', 'stab'] },
  grenade: { hold: 'throw' },
  phone: { hold: 'prop' }, bag: { hold: 'prop' },
};
export const RELOAD_TIME = { pistol: 1.25, smg: 1.7, shotgun: 2.3, rifle: 2.0 };
export const MELEE_TIME = { fists: 0.36, bat: 0.55, knife: 0.4 };

// ---- styles. ch.style = { ...fields } (all optional, 0..1 unless noted); characters fill unset fields from the look.
//   swagger   loose, rolling walk: wide shoulder swing, bounce, slow cadence, arms out
//   elderly   stooped shuffle: short low steps, small arm swing, slow, slight tremor, hands behind the back at rest
//   tired     slumped shoulders and head, heavy dragging steps, arms hang
//   cocky     chest out, chin up, wide stance and strut, one-handed pistol
//   nervous   hunched, quick glances, fidgety hands, faster cadence, shallow breathing
//   fem       -1..1 gait tendency (+ narrow base, hip sway, arms closer; - wider base, shoulder swing). Default from look.
//   heavy     heavy-set: wide base, lateral sway, slower, arms held out from the body
//   athletic  upright, springy, efficient arm drive, longer stride
//   injured   limp (favouring the right leg; set injuredSide: -1 for the left), hand on the wound. Auto for the player at low health
//   rain      hunched against the rain (auto outdoors from the weather)
//   panic     flailing panic run (auto while running with expr 'fear')
//   drunk     sway and stagger
//   oneHand   1: always one-handed pistol; 0: always two-handed
//   energy    0..2 overall tempo of idle behaviour (default 1)
//   idle      preferred resting pose: 'relaxed' | 'pockets' | 'arms' | 'hips' | 'behind' | 'phone' (else picked over time)
export const STYLE_FIELDS = ['swagger', 'elderly', 'tired', 'cocky', 'nervous', 'fem', 'heavy', 'athletic', 'injured', 'injuredSide', 'rain', 'panic', 'drunk', 'oneHand', 'energy', 'idle'];
// presets for archetypes (pedestrian roles can use these directly: ch.style = { ...STYLE_PRESETS.thug })
export const STYLE_PRESETS = {
  thug: { swagger: 0.7, cocky: 0.5, oneHand: 1 },
  gangster: { swagger: 0.9, cocky: 0.8, oneHand: 1 },
  cop: { athletic: 0.4, cocky: 0.2, oneHand: 0, idle: 'hips' },
  swat: { athletic: 0.8, oneHand: 0 },
  businessman: { athletic: 0.2, idle: 'relaxed' },
  elderly: { elderly: 0.9, idle: 'behind' },
  tired: { tired: 0.8 },
  drunk: { drunk: 0.8, tired: 0.3 },
  junkie: { nervous: 0.8, tired: 0.4 },
  nervous: { nervous: 0.8 },
  jogger: { athletic: 0.9 },
  heavy: { heavy: 0.9 },
  teen: { swagger: 0.4, nervous: 0.2, idle: 'pockets' },
  model: { fem: 1, cocky: 0.4 },
  worker: { heavy: 0.3, tired: 0.3, idle: 'arms' },
};
// resting idle poses picked over time (weights per style)
export const IDLE_MODES = ['relaxed', 'pockets', 'arms', 'hips', 'behind', 'phone'];
