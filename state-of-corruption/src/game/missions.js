// Mission framework: async scripts with objectives, fail conditions, directed cinematics, voiced dialogue and automatic cleanup.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, dist2, lerp, smoothstep, rand, TAU, damp, dampAngle } from '../util.js';
import { groundHeight } from '../world/map.js';
import { Driver, inView } from '../entities/traffic.js';

// speaker id -> subtitle colour. Every spoken line in the game names one of these ids.
export const SPEAKERS = {
  VINCENT: '#e8e8e8', ROSA: '#ffd9a0', DANNY: '#9fe38a', SAINT: '#ff5a8a', JAX: '#ff9a3d', ELENA: '#7ad0ff', OKAFOR: '#5a9bff', PETROV: '#b8e06a', LANG: '#d8b46a', DEKE: '#ff6a5a', IZZY: '#c98bff', ALDANE: '#cfd6e0', BRANDT: '#8a9ab8', PRUITT: '#8a9ab8', KESSLER: '#ffb03d',
  THUG: '#ff6a5a', GUARD: '#ff6a5a', KOZAK: '#b8e06a', COP: '#5a9bff', DISPATCH: '#5a9bff', MEDIC: '#d0d0d0', NEWS: '#d0d0d0', VALET: '#d0d0d0',
  // ---- heist & side-story cast (story_heists.js, story_side.js)
  VALE: '#e8c070', LUCIA: '#8ab8e8', WES: '#f0d860', HOLLIS: '#a8c890', RUDY: '#ff8a7a', NEIL: '#c8c098', FISK: '#b0b8c8', PIP: '#f0a8b8',
  DUTCH: '#ffb870', WHITCOMBE: '#c8a8e8', DEZ: '#78e0c8', BERNIE: '#e0c0a0', DEE: '#ffa0d0',
  // ---- end heist & side-story cast
};
// casting notes for the voice recording
export const VOICE_NOTES = {
  VINCENT: 'male, mid-30s, low and unhurried, tired, dry wit; working-class American; never raises his voice, anger makes him quieter',
  ROSA: 'female, 60s, warm but bossy, Latina with a light Spanish accent; scolds out of love, quick and funny',
  DANNY: 'male, 24, bright and quick, nervous energy, educated; guilt under everything he says',
  SAINT: 'male, late 30s, smooth, rich baritone, a charming preacher\'s cadence; big laugh, menace only when he goes quiet',
  JAX: 'male, early 20s, fast-talking motor-mouth, likeable, jokes when scared; voice cracks when he is ashamed',
  ELENA: 'female, early 30s, sharp, ironic, fast newsroom delivery; fearless, a little hoarse',
  OKAFOR: 'female, 40s, measured and weary, dry cop humour, Nigerian-American; steel underneath',
  PETROV: 'male, late 60s, deep gravel, slow Russian accent, amused by everything; speaks in proverbs',
  LANG: 'female, 50s, cool, precise, expensive; corporate politeness with no warmth at all',
  DEKE: 'male, 30s, heavy, resentful, blunt street accent; insecure, quick to shout',
  IZZY: 'female, 20s, flat deadpan monotone, unimpressed by everything, very fast when technical',
  ALDANE: 'male, 60s, booming politician who goes shrill with fear; a coward performing dignity',
  BRANDT: 'male, 50s, clipped, hard, military bearing; contempt in every word',
  PRUITT: 'male, 40s, heavy smoker, bored and greedy; mutters',
  KESSLER: 'male, 20s, cocky street racer, sneering, a little nasal',
  THUG: 'male, 20s-30s, generic Hale gang soldier; aggressive, shouting',
  GUARD: 'male, 30s, private security; clipped, professional',
  KOZAK: 'male, 40s, Petrov dock crew; laconic, thick Russian accent',
  COP: 'male, 30s, patrol officer on a loudhailer; loud, by the book',
  DISPATCH: 'female, 40s, police radio dispatcher; flat, procedural, fast',
  MEDIC: 'female, 30s, emergency room nurse; brisk, calm',
  NEWS: 'male, 40s, television news anchor; polished, neutral',
  VALET: 'male, early 20s, hotel valet in a waistcoat; outraged, voice cracking into a squeak',
  // ---- heist & side-story cast (story_heists.js, story_side.js)
  VALE: 'female, 63, retired vault engineer turned heist planner; precise, clipped, schoolmistress diction with a dry Mid-Atlantic finish; never hurries, never raises her voice, every joke delivered as a fact',
  LUCIA: 'female, mid-40s, ex-paramedic getaway driver; low, even, unshakeable dispatch-radio calm; Italian-American, Port Valencia born; warmth she only shows in the last word of a sentence',
  WES: 'male, 19, rideshare driver out of his depth; quick, breathy, upspeak, apologises mid-sentence; sweet, eager, panics in a whisper; Californian suburban',
  HOLLIS: 'male, late 50s, ex-army armourer; huge deep bass, slow and gentle, soft Southern Black American cadence; wry, sad-eyed, never excited, sounds like he is reading to a child',
  RUDY: 'male, early 30s, cheap hired gun; loud, fast, Puerto Rican New York-style street patter; braggart with a big heart, cracks into a squeal when hurt or thrilled',
  NEIL: 'male, late 40s, fired City Hall IT contractor; nasal, sweaty, overconfident then instantly defensive; Midwestern, jargon used slightly wrong',
  FISK: 'male, 30s, Victoria Lang\'s executive assistant; clipped private-school English accent, brittle, superior, frightened the moment he is off script',
  PIP: 'female, early 20s, catering server; Irish, chatty, terrified and then indignant; fast',
  DUTCH: 'male, mid-60s, washed-up three-time rally champion who sells tyres; big gravelly showman voice, Dutch accent worn smooth by forty years in America; tells every story too loud and with the wrong numbers; calls Vincent Hotshoe',
  WHITCOMBE: 'male, mid-60s, Dutch\'s old co-driver, now a Meridian vice-president; plummy, soft, country-club American, smiling contempt; never says anything he could be quoted on',
  DEZ: 'male, mid-30s, ex-TV weatherman turned muckraking podcaster; quick, nasal, neurotic, earnest; narrates his own life into a microphone; brave by accident',
  BERNIE: 'female, 50s, Port Authority permit clerk turned source; Nigerian-British accent, tired, precise, darkly funny; a woman who has filled in every form in the building',
  DEE: 'female, 60s, Auntie Dee of Narrows 88.3, the same voice as her radio links; warm, smoky, unhurried Caribbean-American lilt; nobody\'s fool',
  // ---- end heist & side-story cast
};
class Abort extends Error { constructor(reason, fail) { super(reason); this.abort = true; this.fail = fail; this.reason = reason; } }
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _ce = {}, _cl = {}, _ct = {};
const LOW_ANIMS = new Set(['sit', 'sitTalk', 'drive', 'kneel', 'tied', 'crouch']);
const baseY = (e) => e.y ?? groundHeight(e.x, e.z);
const readTime = (text) => clamp(1.1 + text.length * 0.06, 1.7, 9);
// where an actor's eyes are (for framing and eye-lines)
export function eyeOf(e, out = {}) {
  const ch = e.ch, h = ch ? ch.look.height : 1, a = ch ? ch.anim : 'idle';
  const k = a === 'dead' || a === 'ragdoll' ? 0.28 : a === 'cower' ? 1.0 : LOW_ANIMS.has(a) ? 1.24 : 1.7; // measured on the rig: eyes sit at 1.70 x height standing
  out.x = e.x; out.y = baseY(e) + k * h; out.z = e.z; return out;
}
// Does the character rig know this animation? (some arrive with the character upgrade; fall back when they have not)
const _animOk = new Map();
export function hasAnim(name) {
  if (_animOk.has(name)) return _animOk.get(name);
  let ok = false;
  try { const C = G.player.ch.constructor, a = new C(G.player.ch.look), b = new C(G.player.ch.look); a.variant = b.variant = 0; a.phase = b.phase = 0; a.anim = name; b.anim = '__none__'; a.animate(0.016); b.animate(0.016); for (let i = 0; i < a.tgt.length; i++) if (Math.abs(a.tgt[i] - b.tgt[i]) > 1e-4) { ok = true; break; } } catch (e) { ok = false; }
  _animOk.set(name, ok); return ok;
}
export const animOr = (name, fallback) => (hasAnim(name) ? name : fallback);
// one voiced line. Returns the clip length in seconds when a recording exists, else 0.
function speak(who, text, ch, fx) { let d = 0; try { d = (G.voice && G.voice.say(who, text, ch || speakerCh(who, fx), fx ? { fx } : undefined)) || 0; } catch (e) { d = 0; } return d > 0 ? d : 0; }
// whose mouth moves when a line names only its speaker: Vincent is the player; anyone else is the person nearby who goes
// by that name (a scene actor, a giver, someone met in the street), preferring the running mission's own actors.
// Radio, dispatch and the far end of a phone call have no face.
export function speakerCh(who, fx) {
  if (!who || fx === 'radio' || fx === 'phone' || fx === 'mega') return null;
  const P = G.player; if (who === 'VINCENT') return P && P.ch ? P.ch : null;
  const W = String(who).toLowerCase(), m = G.missions && G.missions.ctx, cand = [];
  const named = (p) => p && !p.removed && !p.dead && p.ch && ((p.speaker && String(p.speaker).toLowerCase() === W) || (p.person && String(p.person).toLowerCase() === W) || (p.name && String(p.name).toLowerCase() === W) || (p.ch.look && p.ch.look.castId && String(p.ch.look.castId).toLowerCase().replace(/young$/, '') === W));
  if (m && m.peds) for (const p of m.peds) if (named(p)) cand.push([p, 0]);
  if (!cand.length && G.peds && G.peds.list) for (const p of G.peds.list) if (named(p)) cand.push([p, 1]);
  let best = null, bd = 1e9;
  for (const [p, pen] of cand) { const d = Math.hypot(p.x - P.x, p.z - P.z) + pen * 50; if (d < bd && d < 80) { bd = d; best = p; } }
  return best ? best.ch : null;
}
function hush() { try { if (G.voice && G.voice.stop) G.voice.stop(); } catch (e) { /* optional */ } }
function advancePressed() { const inp = G.input; return inp.hit('action') || inp.hit('skip') || inp.hit('jump') || inp.mouseHit[0] || inp.t.hit.action || inp.pad.hit.jump || inp.pad.hit.confirm; } // pad: A in any context, B (skip)
// short musical punctuation, played through the game's synth
export function sting(kind = 'low') {
  const a = G.audio; if (!a || !a.ready) return;
  try {
    if (a.sting) { a.sting(kind); return; }
    const t = a.ctx.currentTime + 0.03;
    if (kind === 'low') { a.pad(t, [38, 45, 50], 4.5, 0.7, 700); a.bass(t, 26, 3.5, 0.8, 'sawtooth', 220); }
    else if (kind === 'hit') { a.kick(t, 1.2); a.bass(t, 24, 2.4, 1, 'sawtooth', 300); a.pad(t + 0.02, [36, 43], 3.2, 0.6, 520); }
    else if (kind === 'warm') { a.pad(t, [48, 55, 60, 64], 5, 0.55, 1600); a.keys(t + 0.3, [72, 76], 2.5, 0.7); }
    else if (kind === 'sad') { a.pad(t, [45, 52, 57, 60], 6, 0.55, 1100); a.keys(t + 0.5, [69], 3, 0.6); a.keys(t + 1.7, [67], 3, 0.5); a.keys(t + 2.9, [64], 4, 0.5); }
    else if (kind === 'rise') { a.pad(t, [40, 47], 3.5, 0.5, 900); a.pad(t + 1.3, [41, 48, 53], 3.2, 0.7, 1300); a.hat(t + 2.8, 0.8, true); }
    else if (kind === 'title') { a.kick(t, 1.1); a.pad(t, [33, 45, 52, 57], 7, 0.8, 1200); a.bass(t, 21, 5, 0.9, 'sawtooth', 260); a.keys(t + 1.2, [64, 69], 4, 0.6); }
  } catch (e) { /* audio is optional */ }
}

// ------------------------------------------------------------------ camera placement
// Shots are composed, not aimed: a camera position (and an optional move) plus where the subject's eyes should sit in the
// frame (sx, sy as fractions of the picture between the letterbox bars). The look point is re-solved every frame from the
// actor's live eye position, so the framing survives gestures, sitting down and small steps.
const LB = 0.76; // share of the screen height left between the letterbox bars
const aspect = () => (G.camera && G.camera.aspect) || 16 / 9;
const rad = (deg) => deg * Math.PI / 180;
// where the camera must look so that point E lands at (sx, sy) on screen (sx > 0 right of centre, sy > 0 above)
export function compose(C, E, fov, sx, sy, out = {}) {
  const dx = E.x - C.x, dy = E.y - C.y, dz = E.z - C.z, D = Math.hypot(dx, dy, dz) || 1, fh = Math.hypot(dx, dz) || 1;
  const h = 2 * D * Math.tan(rad(fov) / 2), w = h * Math.min(aspect(), 2.1), rx = -dz / fh, rz = dx / fh;
  out.x = E.x - rx * sx * w; out.y = E.y - sy * h * LB; out.z = E.z - rz * sx * w; return out;
}
// which side of the screen (+1 right, -1 left) a world direction (ux, uz) points to, seen from C looking at E
function screenSide(C, E, ux, uz) { const fx = E.x - C.x, fz = E.z - C.z; return (-fz * ux + fx * uz) >= 0 ? 1 : -1; }
// lens and placement per shot type: fov (vertical, degrees), distance (m), angle off the eye-line (deg), eye height (sy), thirds (sx)
const LENS = {
  cu: { fov: 25, D: 2.55, ang: 32, sy: 0.15, sx: 0.17, push: 0.07 },
  ecu: { fov: 19, D: 1.55, ang: 26, sy: 0.1, sx: 0.09, push: 0.05 },
  ots: { fov: 29, sy: 0.15, sx: 0.19 },
  two: { fov: 31, sy: 0.14 },
  wide: { fov: 42, sy: 0.08 },
  low: { fov: 30, D: 2.3, ang: 38, sy: 0.05, sx: 0.12 },
  high: { fov: 33, D: 2.5, ang: 30, sy: 0.18, sx: 0.12 },
  profile: { fov: 26, D: 2.25, ang: 88, sy: 0.14, sx: 0.2 },
  back: { fov: 34, sy: 0.12, sx: 0.15 },
};
const v3 = (x, y, z) => ({ x, y, z });
// A candidate shot of subject S (optionally against O). N is the side of the conversation axis the camera lives on.
// alt picks a variation (angle and distance) when the first choice is blocked. Returns { pos, to, fov, fov1, comp, focus, look }.
function buildShot(type, S, O, N, flip, k, alt = 0, eyeLine = false) {
  const e = eyeOf(S), o = O && O !== S ? eyeOf(O) : null;
  let ux, uz, d;
  if (o) { ux = o.x - e.x; uz = o.z - e.z; d = Math.hypot(ux, uz) || 1; ux /= d; uz /= d; }
  else { const y = S.ch ? S.ch.yaw : (S.yaw || 0); ux = Math.sin(y); uz = Math.cos(y); d = 2.2; }
  // two people side by side looking out at something (a rail, the sea, a windscreen) are not facing each other: a single
  // is shot from where the face actually points, turned a little towards the other person, never from beside the ear
  if (o && !eyeLine && (type === 'cu' || type === 'ecu' || type === 'low' || type === 'high')) {
    const y = S.ch ? S.ch.yaw : (S.yaw || 0), fx = Math.sin(y), fz = Math.cos(y);
    if (fx * ux + fz * uz < 0.35) { const bx = fx + ux * 0.45, bz = fz + uz * 0.45, bl = Math.hypot(bx, bz) || 1; ux = bx / bl; uz = bz / bl; }
  }
  let nx = -uz, nz = ux;
  if (N && nx * N.x + nz * N.z < 0) { nx = -nx; nz = -nz; }
  nx *= flip; nz *= flip;
  const L = LENS[type] || LENS.cu, dAng = [0, -11, 13, -20, 22][alt % 5];
  // camera direction from the subject: the eye-line u turned towards the camera side n by ang degrees
  const around = (ang, D, y) => { const a = rad(ang), cx = ux * Math.cos(a) + nx * Math.sin(a), cz = uz * Math.cos(a) + nz * Math.sin(a); return v3(e.x + cx * D, y, e.z + cz * D); };
  let pos, to = null, fov = L.fov, fov1 = L.fov, comp = { a: S, b: null, sx: 0, sy: L.sy }, sideOf = null;
  const t = o ? type : (type === 'ots' || type === 'two' || type === 'back' || type === 'wide' ? (type === 'wide' ? 'high' : 'cu') : type);
  switch (t) {
    case 'ecu': case 'cu': case 'low': case 'high': case 'profile': {
      const LL = LENS[t], D = LL.D * k, y = t === 'low' ? baseY(S) + 0.72 : t === 'high' ? e.y + 1.25 : e.y + (t === 'ecu' ? 0.0 : 0.03);
      pos = around(LL.ang + dAng, D, y); fov = fov1 = LL.fov; comp.sx = LL.sx; comp.sy = LL.sy; sideOf = [ux, uz];
      if (LL.push) { to = v3(lerp(pos.x, e.x, LL.push), lerp(pos.y, e.y, LL.push * 0.5), lerp(pos.z, e.z, LL.push)); fov1 = fov * 0.97; }
      if (t === 'low') to = v3(pos.x, pos.y + 0.12, pos.z); else if (t === 'high') to = v3(pos.x, pos.y - 0.15, pos.z);
      break;
    }
    case 'ots': { // over the listener's shoulder: their head and shoulder soft in the near third, the speaker sharp in the far one
      // a listener standing over someone seated: wider of the shoulder and lower, or their back fills the frame
      const low = e.y < o.y - 0.3, b = (1.08 + 0.14 * (alt % 2)) * k, sd = 0.5 + 0.08 * ((alt >> 1) % 2) + (low ? 0.32 : 0);
      pos = v3(o.x + ux * b + nx * sd, low ? (e.y + o.y) / 2 + 0.1 : o.y + 0.04, o.z + uz * b + nz * sd);
      to = v3(pos.x + nx * 0.1 - ux * 0.06, pos.y, pos.z + nz * 0.1 - uz * 0.06); comp.sx = L.sx; sideOf = [ux, uz];
      break;
    }
    case 'two': { // a three-quarter two-shot favouring the speaker
      const mid = v3((e.x + o.x) / 2, (e.y + o.y) / 2, (e.z + o.z) / 2), D = Math.max(2.6, d * 1.05 + 1.35) * k, a = rad(22 + dAng * 0.6);
      const cx = nx * Math.cos(a) + ux * Math.sin(a), cz = nz * Math.cos(a) + uz * Math.sin(a);
      pos = v3(mid.x + cx * D, mid.y - 0.05, mid.z + cz * D); comp = { a: S, b: O, sx: 0, sy: L.sy };
      const r = rad(4), c = Math.cos(r), sn = Math.sin(r) * flip, px = pos.x - mid.x, pz = pos.z - mid.z;
      to = v3(mid.x + px * c - pz * sn, pos.y, mid.z + px * sn + pz * c); // a slow arc
      break;
    }
    case 'wide': {
      const mid = v3((e.x + o.x) / 2, (e.y + o.y) / 2, (e.z + o.z) / 2), D = (d * 1.2 + 5.2) * k, a = rad(30 + dAng);
      const cx = nx * Math.cos(a) + ux * Math.sin(a), cz = nz * Math.cos(a) + uz * Math.sin(a);
      pos = v3(mid.x + cx * D, mid.y + 0.9 * k, mid.z + cz * D); comp = { a: S, b: O, sx: 0, sy: L.sy };
      to = v3(lerp(pos.x, mid.x, 0.08), pos.y - 0.25, lerp(pos.z, mid.z, 0.08));
      break;
    }
    case 'back': default: { // behind the speaker, looking past them at the listener
      pos = v3(e.x - ux * 1.05 * k + nx * 0.42, e.y + 0.08, e.z - uz * 1.05 * k + nz * 0.42);
      to = v3(pos.x - ux * 0.12, pos.y, pos.z - uz * 0.12);
      comp = { a: O, b: null, sx: 0.15, sy: L.sy }; sideOf = [-ux, -uz];
    }
  }
  // rule of thirds: the subject goes on the side away from where they are looking
  const tgt = comp.b ? v3((e.x + o.x) / 2, (e.y + o.y) / 2, (e.z + o.z) / 2) : comp.a === S ? e : eyeOf(comp.a);
  if (sideOf && comp.sx) comp.sx = -screenSide(pos, tgt, sideOf[0], sideOf[1]) * Math.abs(comp.sx);
  return { pos, to, fov, fov1, comp, focus: Math.hypot(tgt.x - pos.x, tgt.y - pos.y, tgt.z - pos.z), look: compose(pos, tgt, fov, comp.sx, comp.sy), subj: comp.a };
}
// is this camera position usable: not in a wall, a body or a car, with a clear view of the subject and nobody standing in the way
function clearCam(pos, look, actors, fg, subj, carOk, hardOnly = false) {
  const c = G.col; if (!c) return true;
  if (pos.y < groundHeight(pos.x, pos.z) + 0.22) return false;
  if (c.pointBlocked(pos.x, pos.z, 0.26, pos.y - 0.25, pos.y + 0.25)) return false;
  const tg = subj ? eyeOf(subj) : look;
  if (!c.lineOfSight(pos.x, pos.y, pos.z, tg.x, tg.y, tg.z)) return false;
  if (!c.lineOfSight(pos.x, pos.y, pos.z, look.x, look.y, look.z)) return false;
  const sx = tg.x - pos.x, sz = tg.z - pos.z, sl = sx * sx + sz * sz || 1;
  for (const a of actors) {
    if (!a || a.removed) continue; const dx = a.x - pos.x, dz = a.z - pos.z, m = a === fg ? 0.2 : 0.42;
    if (dx * dx + dz * dz < m && pos.y < baseY(a) + 2.1 && !a.hidden) return false;
    if (a === subj || a === fg || a.hidden || a.vehicle) continue;
    // a third person between the lens and the face
    const tt = (dx * sx + dz * sz) / sl; if (tt <= 0.05 || tt >= 0.97) continue;
    const qx = pos.x + sx * tt - a.x, qz = pos.z + sz * tt - a.z, yy = pos.y + (tg.y - pos.y) * tt, by = baseY(a);
    if (qx * qx + qz * qz < 0.3 * 0.3 && yy > by + 0.3 && yy < by + 1.95) return false;
  }
  if (G.vehicles) for (const v of G.vehicles.list) { if (v === carOk) continue; const dx = pos.x - v.x, dz = pos.z - v.z; if (dx * dx + dz * dz > 64) continue; const s = Math.sin(v.yaw), co = Math.cos(v.yaw), lz = dx * s + dz * co, lx = dx * co - dz * s; if (Math.abs(lz) < v.s.L / 2 + 0.35 && Math.abs(lx) < v.s.W / 2 + 0.35 && pos.y < v.y + v.s.H + 0.3) return false; }
  if (hardOnly) return !roomBlocks(pos, tg, true);
  // street furniture, cars and passers-by between the lens and the face (a bin in front of a close-up, a parked van)
  if (occluded(pos, tg, carOk, actors)) return false;
  // a car bonnet filling the bottom of a close shot: the line to the subject's waist must clear any car near the lens
  if (subj && G.vehicles) { const wy = baseY(subj) + 0.75, L = Math.hypot(tg.x - pos.x, tg.z - pos.z); if (L < 9) { const w = { x: tg.x, y: wy, z: tg.z }; for (const v of G.vehicles.list) { if (v === carOk || v.removed || Math.hypot(v.x - pos.x, v.z - pos.z) > L + 3) continue; if (segHitsCar(pos, w, v)) return false; } } }
  if (roomBlocks(pos, tg)) return false;
  return true;
}
// rough heights of street props, for deciding whether one stands between the lens and a face
const PROP_H = { lamp: 8, lampDeco: 5, tlight1: 6, tlight2: 6, tlight3: 6, pole: 8, sign: 3, streetSign: 3, tree: 7, tree2: 7, oak: 8, cypress: 8, pine: 8, palm: 9, busstop: 2.7, phone: 2.3, dumpster: 1.6, cart: 1.8, scaffold: 6, planter: 1.2 };
// is anything solid but not in the collision boxes (props, cars, people not in the scene) on the segment from the lens to t?
// carOk: a car the shot is meant to be in. Thin poles only count close to the lens (they read as a stripe further out).
export function occluded(pos, t, carOk = null, actors = null) {
  const dx = t.x - pos.x, dy = t.y - pos.y, dz = t.z - pos.z, L2 = dx * dx + dz * dz, L = Math.sqrt(L2) || 1;
  if (L < 0.3) return false;
  const along = (x, z) => ((x - pos.x) * dx + (z - pos.z) * dz) / L2, off = (x, z, u) => Math.hypot(pos.x + dx * u - x, pos.z + dz * u - z);
  if (G.props && G.props.near) {
    const mx = (pos.x + t.x) / 2, mz = (pos.z + t.z) / 2;
    for (const p of G.props.near(mx, mz, L / 2 + 1.2, [])) {
      const r = (p.def.r || 0.3) * (p.scale || 1); if (r <= 0) continue;
      const u = along(p.x, p.z); if (u < 0.02 || u > 0.93) continue;
      if (r < 0.25 && (u * L > 4.5 || L > 12)) continue;
      if (off(p.x, p.z, u) > r + 0.1) continue;
      const yy = pos.y + dy * u, h = (PROP_H[p.type] || 1.15) * (p.scale || 1);
      if (yy > p.y - 0.1 && yy < p.y + h) return true;
    }
  }
  if (G.vehicles) for (const v of G.vehicles.list) {
    if (v === carOk || v.removed) continue; const u = along(v.x, v.z); if (u < 0.02 || u > 0.95) continue;
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw), px = pos.x + dx * u - v.x, pz = pos.z + dz * u - v.z, lz = px * s + pz * c, lx = px * c - pz * s;
    if (Math.abs(lz) < v.s.L / 2 + 0.1 && Math.abs(lx) < v.s.W / 2 + 0.1 && pos.y + dy * u < (v.y || 0) + v.s.H + 0.05) return true;
  }
  if (G.peds) for (const p of G.peds.list) {
    if (p.removed || p.vehicle || (actors && actors.includes(p)) || p === G.player) continue; const u = along(p.x, p.z); if (u < 0.04 || u > 0.92) continue;
    if (off(p.x, p.z, u) > 0.34) continue; const by = baseY(p), yy = pos.y + dy * u; if (yy > by + 0.2 && yy < by + 1.9) return true;
  }
  return false;
}
// Indoors the furniture is drawn but mostly not in the collision boxes (a till on the counter, a pie case, a lamp): cast
// real rays against the room on screen. The line to the face must be clear, and nothing may sit right in front of the
// lens at the edges of the picture (a dark slab across a third of the frame).
const _rc = new THREE.Raycaster(), _ro = new THREE.Vector3(), _rd = new THREE.Vector3(), _rv = new THREE.Vector3();
const FRAME_RAYS = []; for (const h of [-0.34, -0.17, 0.17, 0.34]) for (const v of [-0.22, 0, 0.12]) FRAME_RAYS.push([h, v]); FRAME_RAYS.push([0, -0.24]);
function roomGroups() {
  if (!(G.player && G.player.interior) && !(G.sky && G.sky.interior)) return null;
  const root = G.scene && (G._ivRoot || (G._ivRoot = G.scene.getObjectByName('interiors'))); if (!root) return null;
  const out = []; for (const g of root.children) if (g.visible) out.push(g); return out.length ? out : null;
}
function roomBlocks(pos, tg, centreOnly = false) {
  const gs = roomGroups(); if (!gs) return false;
  _ro.set(pos.x, pos.y, pos.z); _rd.set(tg.x - pos.x, tg.y - pos.y, tg.z - pos.z); const L = _rd.length(); if (L < 0.4) return false; _rd.multiplyScalar(1 / L);
  _rc.set(_ro, _rd); _rc.near = 0.05; _rc.far = L - 0.35; if (_rc.intersectObjects(gs, true).length) return true;
  // and back from the face to the lens: a lens sitting inside a panel only shows from this side (faces are one-sided)
  _rv.set(tg.x, tg.y, tg.z); _rc.set(_rv, _rd.clone().negate()); _rc.near = 0.3; _rc.far = L + 0.12; if (_rc.intersectObjects(gs, true).length) return true;
  if (centreOnly) return false;
  // a close shot also wants the chest: a booth back or a counter edge across the bottom of the face reads as a wall
  if (L < 5) { const d = new THREE.Vector3(tg.x - pos.x, tg.y - 0.42 - pos.y, tg.z - pos.z), l = d.length(); _rc.set(_ro, d.multiplyScalar(1 / l)); _rc.near = 0.05; _rc.far = l - 0.35; if (_rc.intersectObjects(gs, true).length) return true; }
  const rx = -_rd.z, rz = _rd.x, rl = Math.hypot(rx, rz) || 1;
  for (const [h, v] of FRAME_RAYS) { // inside the frame of a 25-35 degree lens
    const d = new THREE.Vector3(_rd.x + rx / rl * h, _rd.y + v, _rd.z + rz / rl * h).normalize();
    _rc.set(_ro, d); _rc.near = 0.05; _rc.far = Math.min(1.7, L * 0.45); if (_rc.intersectObjects(gs, true).length) return true;
  }
  return false;
}
function segHitsCar(pos, t, v) {
  const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
  for (let u = 0.05; u < 0.9; u += 0.07) { const px = pos.x + (t.x - pos.x) * u - v.x, pz = pos.z + (t.z - pos.z) * u - v.z, y = pos.y + (t.y - pos.y) * u, lz = px * s + pz * c, lx = px * c - pz * s; if (Math.abs(lz) < v.s.L / 2 && Math.abs(lx) < v.s.W / 2 && y < (v.y || 0) + v.s.H) return true; }
  return false;
}
// how much room there is behind the subject (seen from pos): metres from their eyes to the first wall, capped at 30
function depthBehind(pos, e) {
  const c = G.col; if (!c) return 30; let dx = e.x - pos.x, dy = e.y - pos.y, dz = e.z - pos.z; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
  const h = c.raycast(e.x + dx * 0.4, e.y + dy * 0.4, e.z + dz * 0.4, dx, dy, dz, 30); return h ? h.t + 0.4 : 30;
}

// ------------------------------------------------------------------ the cutscene light rig
// A soft key light beside the lens and a rim light behind the subject, both riding on whoever the shot is about.
// Warm or cool per scene (the mood); strong at night and in dim rooms, a gentle fill by day. Uses the camera's key light plus one rim light.
export const MOODS = {
  night: { key: 0xffd9b4, rim: 0x86b2ff, k: 1, r: 1 },
  day: { key: 0xfff0de, rim: 0xfff6e8, k: 0.7, r: 0.6 },
  warm: { key: 0xffd6a4, rim: 0xffa860, k: 1, r: 0.9 },
  neon: { key: 0xffe2ee, rim: 0xff48d0, k: 0.95, r: 1.25 },
  cool: { key: 0xeef2ff, rim: 0x9cc0ff, k: 0.9, r: 0.9 },
  dawn: { key: 0xffc9a0, rim: 0xff9a5a, k: 1, r: 1.1 },
  storm: { key: 0xd6defa, rim: 0x6e9cff, k: 1.05, r: 1.2 },
  fire: { key: 0xffc890, rim: 0xff6a2a, k: 1.1, r: 1.3 },
};
const KIND_MOOD = { diner: 'warm', bar: 'warm', club: 'neon', office: 'cool', police: 'cool', hospital: 'cool', meridian: 'warm', safehouse: 'warm', dealer: 'day' };
const _r = {};
export class CineRig {
  constructor() { this.rim = new THREE.PointLight(0x86b2ff, 0, 7, 2); this.rim.name = 'cineRim'; if (G.scene) G.scene.add(this.rim); this.e = new THREE.Vector3(); this.have = false; this.amt = 0; this.mood = null; }
  auto() { const sky = G.sky; if (!sky) return 'night'; if (sky.interior && G.player.interior) return KIND_MOOD[G.player.interior.id] || 'warm'; const h = sky.hour ?? 12, rain = sky.w ? sky.w.rain || 0 : 0; if (rain > 0.5) return 'storm'; if (h > 4.8 && h < 7.4) return 'dawn'; return (sky.lampsOn || 0) > 0.35 ? 'night' : 'day'; }
  snap() { this.have = false; }
  // subj: an entity, a {x,y,z} point or a function returning one. Wide shots get only a breath of light.
  update(dt, cam, subj, on, wide, tight = false) {
    const key = G.cam && G.cam.key; if (!key) return;
    this.amt = damp(this.amt, on && subj ? (wide ? 0.3 : 1) : 0, on ? 4 : 6, dt);
    if (this.amt < 0.01) { if (this.amt > 0 || this.rim.intensity > 0) { key.distance = 11; key.decay = 1.6; } this.amt = 0; this.rim.intensity = 0; if (G.cam.cine && G.cam.cine.key < 0) key.intensity = 0; this.have = false; return; } // hand the key back as the camera made it
    if (subj) {
      const p = typeof subj === 'function' ? subj() : subj.ch || subj.s ? eyeOf(subj, _r) : subj;
      if (!this.have) { this.e.set(p.x, p.y, p.z); this.have = true; } else { const kk = 1 - Math.exp(-dt * 9); this.e.x += (p.x - this.e.x) * kk; this.e.y += (p.y - this.e.y) * kk; this.e.z += (p.z - this.e.z) * kk; }
    } else if (!this.have) { this.rim.intensity = 0; key.intensity = 0; return; }
    const e = this.e, M = MOODS[this.mood || this.auto()] || MOODS.night, sky = G.sky;
    const dark = clamp(Math.max(sky ? sky.lampsOn || 0 : 1, sky && sky.interior ? 0.62 : 0, sky ? 1 - (sky.daylight ?? 1) : 0), 0, 1);
    let dx = cam.x - e.x, dz = cam.z - e.z; const dd = Math.hypot(dx, dz) || 1; dx /= dd; dz /= dd;
    // key: 40 degrees round from the lens, a little above the eyes
    const ka = 0.7, kx = dx * Math.cos(ka) - dz * Math.sin(ka), kz = dx * Math.sin(ka) + dz * Math.cos(ka);
    // in a car the lights sit inside the cabin, close and short-ranged, so they light faces and not the bonnet
    const kr = tight ? 0.5 : 1.35, rr = tight ? 0.55 : 1.15;
    key.position.set(e.x + kx * kr, e.y + (tight ? 0.22 : 0.42), e.z + kz * kr);
    key.color.setHex(M.key); key.distance = tight ? 1.8 : 7; key.decay = tight ? 2 : 1.7;
    key.intensity = this.amt * M.k * ((wide ? 0.55 : 1.5) + 3.6 * dark) * (tight ? 0.32 : 1); // by day a close shot still needs a key to model the face against the sun
    // rim: behind the subject on the other side, higher
    const ra = -0.55, rx = -dx * Math.cos(ra) + dz * Math.sin(ra), rz = -dx * Math.sin(ra) - dz * Math.cos(ra);
    this.rim.position.set(e.x + rx * rr, e.y + (tight ? 0.3 : 0.85), e.z + rz * rr);
    this.rim.distance = tight ? 1.6 : 7;
    this.rim.color.setHex(M.rim); this.rim.intensity = this.amt * M.r * ((wide ? 0.35 : 1.1) + 5.4 * dark) * (tight ? 0.35 : 1);
  }
}

// the mission meter: a labelled bar under the objective (detection, fear, upload). Built on first use.
let _meterEl = null;
function meterUI(label, v = 0, color = '#ffd23d', warn = false) {
  if (typeof document === 'undefined') return;
  if (!label) { if (_meterEl) _meterEl.style.display = 'none'; return; }
  if (!_meterEl) {
    const host = (G.hud && G.hud.e && G.hud.e.timer && G.hud.e.timer.parentNode) || document.body;
    _meterEl = document.createElement('div'); _meterEl.className = 'msn-meter';
    _meterEl.style.cssText = 'margin-top:8px;width:min(250px,38vw);font:700 11px/1.2 var(--body,sans-serif);letter-spacing:2px;text-transform:uppercase;color:#e8e8e8;text-shadow:0 1px 3px #000;pointer-events:none';
    _meterEl.innerHTML = '<div class="ml"></div><div style="height:7px;background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.28);margin-top:3px;border-radius:2px;overflow:hidden"><i style="display:block;height:100%;width:0;transition:width .12s linear,background .3s"></i></div>';
    host.appendChild(_meterEl);
  }
  _meterEl.style.display = 'block';
  const l = _meterEl.querySelector('.ml'); if (l.textContent !== label) l.textContent = label;
  const bar = _meterEl.querySelector('i'); bar.style.width = (clamp(v, 0, 1) * 100).toFixed(1) + '%'; bar.style.background = color; bar.style.boxShadow = warn ? '0 0 10px ' + color : 'none';
  l.style.color = warn ? color : '#e8e8e8';
}

export class MissionCtx {
  constructor(sys, def) {
    this.sys = sys; this.def = def; this.dead = false; this.watch = []; this.fails = []; this.cleanup = []; this.peds = []; this.vehicles = []; this.blips = []; this.markers = []; this.cineOn = false; this.skipTalk = false; this.data = {};
    this.shotAnim = null; this.skipLine = false; this.started = G.time;
    this.st = null; this.pins = new Map(); this.walks = []; this.voiceCh = null; this.noPolice = false; this.god = false;
    this.cp = 0; this.lates = []; this.perches = new Map(); this.timers = []; this.walkRecs = [];
  }
  get P() { return G.player; }
  _check() { if (this.abortErr) throw this.abortErr; if (this.dead) throw new Abort('aborted', false); }
  // ---- timing
  until(pred, timeout = null) { this._check(); return new Promise((res, rej) => { this.watch.push({ pred, res, rej, t: timeout }); }); }
  wait(sec) { let t = sec; return this.until(() => { t -= G.dt * (G.timeScale ?? 1); return t <= 0 || (this.cineOn && this.skipTalk && t < sec - 0.15); }); }
  failIf(pred, reason) { const f = { pred, reason }; this.fails.push(f); return f; }
  // Walking away from somebody (or something) that needs the player: told to go back first, and it only counts as leaving
  // after `grace` seconds out there, or at three times the distance. d(): metres away, 0 when he is where he ought to be
  leash(d, r, reason, back = 'You are leaving. <b>Go back.</b>', grace = 8) {
    let t = 0, said = -99;
    return this.failIf(() => {
      const q = d(); if (q <= r) { t = Math.max(0, t - G.dt * 2); return false; }
      t += G.dt; if (G.time - said > 4) { said = G.time; this.help(back, 4); }
      return t > grace || q > r * 3 + 30;
    }, reason);
  }
  clearFail(f) { const i = this.fails.indexOf(f); if (i >= 0) this.fails.splice(i, 1); }
  fail(reason) { throw new Abort(reason, true); }
  // ---- HUD
  objective(t) { G.hud.objective(t); }
  help(t, d = 7) { G.hud.help(t, d); }
  notify(title, text, icon = 'phone') { G.hud.notify(title, text, icon); }
  timer(sec, label = '') { G.hud.setTimer(sec, label); }
  timeLeft() { return G.hud.timeLeft(); }
  // ---- world helpers (everything spawned is cleaned up automatically)
  ped(opts) {
    if (opts.y == null && opts.x != null && this.P.interior && this.P.interior.y0 > 1) opts = { ...opts, y: this.floor(opts.x, opts.z) };
    // the person this mission was started by walking up to, asked for by name: hand them over rather than spawn a twin
    const g = this.giver, gp = g && g.ped;
    if (gp && !opts.fresh && opts.name && opts.name === g.who && !gp.removed && !gp.adopted && !gp.dead) {
      gp.adopted = true; gp.persist = true; gp.role = opts.role || 'story'; gp.faceTarget = null;
      if (opts.anim) { gp.idleAnim = opts.anim; if (gp.ch) gp.ch.anim = opts.anim; }
      for (const k of ['invincible', 'kind', 'health', 'hostile', 'faction', 'weapon', 'accuracy']) if (opts[k] !== undefined) gp[k] = opts[k];
      // the script wants them somewhere (usually a room it has just faded into): put them there
      if (opts.x != null && opts.z != null && Math.hypot(gp.x - opts.x, gp.z - opts.z) > 0.3) this.put(gp, opts.x, opts.z, opts.yaw ?? null, opts.y ?? null);
      this.peds.push(gp); return gp;
    }
    const o = { persist: true, state: 'stand', role: 'story', ...opts }; delete o.fresh;
    const p = G.peds.spawn(o); this.peds.push(p); return p;
  }
  enemy(x, z, faction = 'hale', weapon = 'pistol', opts = {}) {
    const p = G.peds.spawnEnemy(x, z, faction, weapon, opts); this.peds.push(p);
    // called up in the middle of play, in plain sight: he comes in from behind the nearest wall instead of appearing
    if (G.mode === 'play' && !this.cineOn && !(G.hud && G.hud.fadeV > 0.6) && opts.y === undefined && inView(x, p.y, z, 90)) { const n = G.time - (this._inT || -9) < 0.5 ? ++this._inN : (this._inN = 0); this._inT = G.time; p.comeIn(x, z, n * 0.35); }
    return p;
  }
  ally(x, z, kind, weapon, opts = {}) { const p = G.peds.spawn({ x, z, kind, role: 'gang', faction: 'ally', weapon, persist: true, state: 'stand', accuracy: 0.5, health: 220, noFlee: true, showWeapon: true, ...opts }); p.blip = false; this.peds.push(p); return p; }
  vehicle(type, x, z, yaw, opts = {}) { const v = G.vehicles.spawn(type, x, z, yaw, { mission: true, persist: true, owner: 'mission', parked: true, ...opts }); this.vehicles.push(v); return v; }
  driven(type, x, z, yaw, pedOpts = {}, vehOpts = {}) { const r = G.traffic.spawnDriven(type, x, z, yaw, { persist: true, ...pedOpts }, { mission: true, persist: true, owner: 'mission', ...vehOpts }); this.vehicles.push(r.v); this.peds.push(r.ped); return r; }
  blip(target, type = 'dest', name = '', route = true) { const b = target.x !== undefined && target.id === undefined && !target.ch && !target.s ? { x: target.x, z: target.z, type, name, route } : { obj: target, type, name, route }; G.markers.addBlip(b); this.blips.push(b); return b; }
  unblip(b) { G.markers.removeBlip(b); const i = this.blips.indexOf(b); if (i >= 0) this.blips.splice(i, 1); }
  marker(m) { const mk = G.markers.add(m); this.markers.push(mk); return mk; }
  unmarker(m) { G.markers.remove(m); }
  onCleanup(fn) { this.cleanup.push(fn); }
  // the wanted system is off for this mission (cutscenes will not switch it back on)
  policeOff(on = true) { this.noPolice = on; G.police.disabled = on || this.cineOn; }
  // ---- common objectives. Nothing in this game asks you to stand in a glowing circle: places are invisible trigger
  // volumes with a GPS route and a blip, people are found by walking up to them, doors are doors, and cars and items
  // show themselves (a faint tag at a distance, a glint up close).
  // go to a position. Kept for older scripts: arrive() under another name.
  goTo(pos, opts = {}) { return this.arrive(pos, opts); }
  // Arrive somewhere. o: { r, text, vehicle (must be in this one), anyVehicle, onFoot, stop, park (a faint parking-bay
  // outline at the spot, lined up with o.yaw), cue: 'bay' | 'chevron' | 'glint' | 'none', pull (on by default with stop
  // or park: the car slows and pulls up by itself for the scene that follows), also: () => bool (an extra condition) }
  // Out of the car the job is about: say so and point at it, until he is back in it. Called every frame; text: what to put back.
  backIn(v, text) {
    const P = this.P, out = P.vehicle !== v && !this.cineOn && !v.removed && !v.dead, B = this._bk;
    if (out && (!B || B.v !== v)) { if (P.inVehicle || dist2(P.x, P.z, v.x, v.z) > 7 || (this._bkT = (this._bkT || 0) + G.dt) > 4) { if (B) this.backOff(); this._bkT = 0; this._bk = { v, text: text || this._objText || null, b: this.blip(v, 'dest', v.s.name, true), tag: this.marker({ x: v.x, z: v.z, r: 0.01, style: 'tag', obj: v, h: v.s.H + 0.6, color: 0xffd23d, inVehicle: true }) }; this.objective(`Get back in the <b>${v.s.name}</b>.`); } } else if (!out && B) this.backOff();
    if (!out) this._bkT = 0;
  }
  backOff() { const B = this._bk; if (!B) return; this._bk = null; this.unblip(B.b); this.unmarker(B.tag); if (B.text && !this.dead) this.objective(B.text); }
  async arrive(pos, opts = {}) { await this.arriveAny([{ ...pos, yaw: opts.yaw, name: opts.name, type: opts.type, color: opts.color }], opts); }
  // Arrive at whichever of several places the player picks (a delivery with a choice). spots: [{ x, z, y?, yaw, name,
  // type, color, route }], opts as arrive(). Resolves with the index of the one he went to.
  async arriveAny(spots, opts = {}) {
    const r = opts.r || 4, P = this.P;
    if (opts.text) this.objective(opts.text);
    const cue = opts.cue || (opts.park ? 'bay' : 'none');
    const bs = spots.map((s, i) => this.blip({ x: s.x, z: s.z }, s.type || opts.type || 'dest', s.name || opts.name || '', s.route ?? i === 0));
    const trs = spots.map((s) => this.marker({ x: s.x, z: s.z, y: s.y, r, style: s.cue || cue, yaw: s.yaw ?? opts.yaw, h: opts.h, color: s.color ?? opts.color ?? 0xffd23d, inVehicle: opts.onFoot ? false : (opts.vehicle || opts.anyVehicle) ? 'only' : true, trigger: true }));
    const want = (opts.pull ?? !!(opts.stop || opts.park)) && !opts.onFoot;
    let pu = null, puI = -1, hit = -1;
    const ok = (s) => {
      if (opts.vehicle && P.vehicle !== opts.vehicle) return false;
      if (opts.anyVehicle && !P.inVehicle) return false;
      if (opts.onFoot && P.inVehicle) return false;
      if (s.y !== undefined && Math.abs(P.y - s.y) > 4) return false;
      return !opts.also || !!opts.also();
    };
    try {
      await this.until(() => {
        if (opts.vehicle) { this._gone(opts.vehicle); if (opts.text) this.backIn(opts.vehicle, opts.text); }
        if (pu) { if (!pu.live) { pu = null; return false; } if (pu.update()) { pu.stop(); pu = null; if (ok(spots[puI])) { hit = puI; return true; } } return false; }
        for (let i = 0; i < spots.length; i++) {
          const s = spots[i], d = dist2(P.x, P.z, s.x, s.z);
          // rolling in by car: past the edge of the volume the car takes over, slows and pulls up at the spot
          if (want && P.inVehicle && !P.vehicle.dead && d < r + 16 && d > 2.2 && !this.cineOn && ok(s)) {
            const v = P.vehicle, ux = (s.x - v.x) / (d || 1), uz = (s.z - v.z) / (d || 1);
            if (v.speed < 24 && (v.speed < 1.5 || (v.vx * ux + v.vz * uz) / Math.max(v.speed, 0.1) > 0.35)) { pu = this._pullUp(v, s); puI = i; return false; }
          }
          if (d > r + (P.inVehicle ? 1.5 : 0)) continue;
          if (opts.stop && P.inVehicle && P.vehicle.speed > 3) continue;
          if (ok(s)) { hit = i; return true; }
        }
        return false;
      });
    } finally { if (pu && pu.live) pu.stop(); for (const b of bs) this.unblip(b); for (const t of trs) this.unmarker(t); }
    return hit;
  }
  // The car finishes the approach by itself: it eases down to walking pace and stops at the spot, the player's hands
  // off the wheel for a second or two. Returns { update() (true once stopped), stop(), live }.
  _pullUp(v, pos) {
    const P = this.P, stand = { ch: P.ch, dead: false, look: P.ch.look, autopilot: true }, prev = v.driver;
    v.driver = stand; const drv = new Driver(v, 'route'); G.traffic.drivers.push(drv); v.awake = true; v.parked = false; drv.ignoreTraffic = false;
    const d0 = dist2(v.x, v.z, pos.x, pos.z), ux = (pos.x - v.x) / (d0 || 1), uz = (pos.z - v.z) / (d0 || 1);
    drv.setRoute([{ x: pos.x + ux * 3.5, z: pos.z + uz * 3.5 }], Math.max(6, Math.min(16, v.speed)));
    const lock = !P.controlLocked; if (lock) P.controlLocked = true;
    this._auto = true; let t = 0;
    const o = { live: true,
      update: () => {
        if (v.dead || P.vehicle !== v) { o.stop(); return false; }
        t += G.dt; const d = dist2(v.x, v.z, pos.x, pos.z);
        drv.maxSpeed = clamp(Math.sqrt(2 * 2.8 * Math.max(0, d - 1.2)), 0, 16); if (drv.wps[0]) drv.wps[0].v = drv.maxSpeed;
        if (d < 2.4 || drv.wps.length === 0 || t > 7 || (d < 7 && v.speed < 0.5 && t > 1)) { drv.haltT = 99; v.throttle = 0; v.brakeIn = 1; return v.speed < 1.2 || t > 8; }
        return false;
      },
      stop: () => { if (!o.live) return; o.live = false; this._auto = false; drv.release(); if (v.ai === drv) v.ai = null; if (v.driver === stand) v.driver = P.vehicle === v ? 'player' : prev === 'player' ? null : prev; v.throttle = 0; v.brakeIn = 1; if (lock && !this.cineOn) P.controlLocked = false; } };
    this.onCleanup(() => o.stop());
    return o;
  }
  // within reach of someone: on foot, close enough to talk and able to see them; in a car, pulled up beside them
  near(ent, o = {}) {
    const P = this.P; if (!ent || ent.removed) return false;
    const d = dist2(P.x, P.z, ent.x, ent.z);
    if (P.inVehicle) { if (d > (o.car ?? 15) || P.vehicle.speed > 2.5) return false; }
    else if (d > (o.r ?? 8)) return false;
    if (d < 3 || o.los === false || !G.col) return true;
    const k = o._los || (o._los = { t: 0, ok: false }); k.t -= G.dt;
    if (k.t <= 0) { k.t = 0.2; const ey = (P.y || 0) + (P.inVehicle ? 1.2 : 1.6), ty = (ent.y ?? groundHeight(ent.x, ent.z)) + 1.5; k.ok = G.col.lineOfSight(P.x, ey, P.z, ent.x, ty, ent.z); }
    return k.ok;
  }
  // Meet someone: they are out there doing something, blipped, with a faint tag over them that fades as you get close.
  // Walking up to them (or pulling up beside them) is the trigger. o: { text, r, car, name, color, los }
  async meet(ent, o = {}) {
    if (o.text) this.objective(o.text);
    const b = this.blip(ent, o.type || 'dest', o.name || ent.name || '', true), foot = (o.car ?? 15) < 0, P = this.P;
    const tag = this.marker({ x: ent.x, z: ent.z, r: o.r ?? 8, style: 'tag', obj: ent, color: o.color ?? 0xffd23d, inVehicle: !foot, trigger: true });
    try {
      await this.until(() => {
        if (ent && !ent.s && (ent.dead || (ent.removed && !ent.adopted))) this.fail(`${ent.name || 'Your contact'} is dead.`); // nobody left to meet
        // someone you have to walk up to: pull up close and Vincent gets out of the car
        if (foot && P.inVehicle && !this.cineOn && P.vehicle.speed < 1.2 && dist2(P.x, P.z, ent.x, ent.z) < 16) P.leaveVehicle(true);
        return this.near(ent, o);
      });
    } finally { this.unblip(b); this.unmarker(tag); }
  }
  // Go through a door: the doorway is the trigger, on foot. Pull up outside in a car and Vincent gets out and walks in.
  // p: a place (its door is used) or a point. o: { text, r }
  async door(p, o = {}) {
    const P = this.P, d = p.door ? { x: p.door.x + p.dir.x * 0.6, z: p.door.z + p.dir.z * 0.6 } : p, r = o.r || 1.8;
    if (o.text) this.objective(o.text);
    const b = this.blip({ x: d.x, z: d.z }, o.type || 'dest', o.name || '', true);
    const tr = this.marker({ x: d.x, z: d.z, r, style: 'none', inVehicle: false, trigger: true });
    try {
      await this.until(() => {
        const dd = dist2(P.x, P.z, d.x, d.z);
        if (P.inVehicle) { if (dd < 16 && P.vehicle.speed < 1.2 && !this.cineOn) { P.leaveVehicle(true); this.walk(P, d.x, d.z, { tol: 0.6 }); } return false; }
        return dd < r;
      });
    } finally { this.unblip(b); this.unmarker(tr); this.stopWalks(P); }
  }
  // Pick something up: the item glints where it lies; walk over it. o: { text, r, h (height of the glint), name }
  async pickup(pos, o = {}) {
    const P = this.P; if (o.text) this.objective(o.text);
    const b = this.blip({ x: pos.x, z: pos.z }, o.type || 'dest', o.name || '', true);
    const g = this.marker({ x: pos.x, z: pos.z, y: pos.y, r: o.r || 1.3, style: 'glint', h: o.h ?? 0.4, inVehicle: false, trigger: true });
    try { await this.until(() => !P.inVehicle && dist2(P.x, P.z, pos.x, pos.z) < (o.r || 1.3)); } finally { this.unblip(b); this.unmarker(g); }
  }
  // get in a car: it is blipped and wears a faint tag on its roof until you are close
  // While he is on his way to it nothing can wreck it (a stray grenade used to leave the job asking for a burnt-out truck
  // for ever); if it is already gone, so is the job.
  async enterVehicle(v, text) {
    if (text) this.objective(text);
    this._gone(v); const wasInv = v.invincible; v.invincible = true;
    const b = this.blip(v, 'dest', v.s.name, true), tag = this.marker({ x: v.x, z: v.z, r: 0.01, style: 'tag', obj: v, h: v.s.H + 0.6, color: 0xffd23d, inVehicle: true });
    try { await this.until(() => { this._gone(v); return this.P.vehicle === v; }); } finally { v.invincible = wasInv; this.unblip(b); this.unmarker(tag); }
  }
  // a car the script cannot do without: fail the job, with a reason, the moment it is wrecked, sunk or lost
  _gone(v) { if (v && (v.removed || v.dead || v.exploded || v.inWater)) this.fail(v.inWater ? `The ${v.s.name} is at the bottom of the bay.` : `The ${v.s.name} was wrecked.`); }
  async killAll(list, text) {
    if (text) this.objective(text);
    for (const p of list) p.hostile = true;
    // the way to whoever is left, whenever none of them is close enough to show on the radar; and nobody who has got
    // himself somewhere no bullet can follow (under the pier, off the map) holds the job up
    let b = null, on = null, t = 0;
    try {
      await this.until(() => {
        t -= G.dt; if (t <= 0) {
          t = 0.5; const P = this.P; let best = null, bd = 1e9;
          for (const p of list) { if (p.dead || p.removed) continue; if (!p.vehicle && p.y < groundHeight(p.x, p.z) - 4 && !p.perch) { p.damage(9999, null, 'hit'); continue; } const d = dist2(p.x, p.z, P.x, P.z); if (d < bd) { bd = d; best = p; } }
          const want = best && bd > (b ? 30 : 42) ? best : null;
          if (want !== on && !(b && want && on && !on.dead && !on.removed)) { if (b) this.unblip(b); b = want ? this.blip(want, 'target', '', true) : null; on = want; }
        }
        return list.every((p) => p.dead || p.removed);
      });
    } finally { if (b) this.unblip(b); }
  }
  async loseWanted(text = 'Lose the <b>cops</b>.') { if (G.police.level > 0) { this.objective(text); await this.until(() => G.police.level === 0); } }
  alive(list) { return list.filter((p) => !p.dead && !p.removed).length; }

  // ================================================================ cinematics
  async fade(to, dur = 0.5) { this._check(); if (G.hud.fadeV === to && G.hud.fadeTarget === to) return; await new Promise((res) => G.hud.fade(to, dur, res)); this._check(); }
  // enter / leave cutscene mode: letterbox, HUD away, controls locked, player safe.
  // The camera blends: from the gameplay view into the first shot, and from the last shot back behind the player
  // (o.blend = seconds, or 0 for a hard cut). Under a black screen there is nothing to blend, so it cuts.
  cine(on, o = {}) {
    const P = this.P; this._held = null; if (this.cineOn === on) return; this.cineOn = on; this._cutT = 0;
    const dark = G.hud.fadeV > 0.3 || G.hud.fadeTarget > 0.3, bl = o.blend ?? (on ? 1.0 : 0.9);
    G.hud.setCinema(on); P.controlLocked = on;
    G.police.disabled = on || this.noPolice; P.godMode = on || this.god; G.mode = on ? 'cutscene' : 'play';
    if (G.cam) G.cam.dofPull = on ? 0.06 : undefined; // focus lands on each new shot at the cut (the shots themselves glide and rack)
    if (on) {
      P.vx = P.vz = 0; if (P.vehicle && !this._auto) { P.vehicle.throttle = 0; P.vehicle.brakeIn = 1; }
      this.skipTalk = false; this._chat = null; this.sys.flushChat(); this._clearSet();
      G.menus.showSkip(true, () => { this.skipTalk = true; this.skipLine = true; hush(); });
      if (bl > 0 && !dark && G.cam.blendIn && (G.cam.mode !== 'cine' || G.cam.blending)) G.cam.blendIn(bl); else if (G.cam.bl) G.cam.bl = null;
    } else {
      this.unstage(); this._clearActing(); this.mood(null);
      const wasCine = G.cam.mode === 'cine';
      G.cam.endCine(); if (G.cam.snapBehind) G.cam.snapBehind(P.vehicle ? P.vehicle.yaw : P.yaw);
      if (bl > 0 && !dark && wasCine && G.cam.blendOut) G.cam.blendOut(bl); else if (G.cam.bl) G.cam.bl = null;
      G.hud.clearSubtitle(); this.shotAnim = null; G.menus.showSkip(false); if (P.vehicle) P.vehicle.brakeIn = 0; hush();
    }
  }
  // a place / time credit in the corner of the picture, cleared by itself after `hold` seconds (a later credit wins)
  credit(small, big = '', hold = 4) {
    const tok = this._creditTok = {}; G.menus.credit(small, big);
    if (big && hold > 0) this.later(hold, () => { const c = G.menus.credits; if (this._creditTok === tok && (!c || (c.textContent || '').includes(big))) G.menus.credit('', ''); });
  }
  // Clear the set: passers-by close to the scene stroll on, away from it, instead of wandering through the shots
  // (anyone the scene uses, a person the story knows, or someone in a car is left alone).
  _clearSet() {
    const P = this.P; if (!G.peds || !P) return;
    for (const p of G.peds.list) {
      if (p.removed || p.dead || p.persist || p.person || p.vehicle || p.leader || p.role !== 'civ' || p.hostile || this.peds.includes(p)) continue;
      const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz); if (d > 11 || d < 0.01) continue;
      const a0 = Math.atan2(dx, dz);
      for (const da of [0, 0.6, -0.6, 1.2, -1.2]) {
        const x = P.x + Math.sin(a0 + da) * 24, z = P.z + Math.cos(a0 + da) * 24;
        if (G.col && (G.col.pointBlocked(x, z, 0.4) || !G.col.lineOfSight(p.x, baseY(p) + 1, p.z, x, baseY(p) + 1, z))) continue;
        p.goTo(x, z, false, (q) => { if (!q.removed && q.state === 'goto') q.setState('walk'); }, 1.5); break;
      }
    }
  }
  // the colour of the cutscene light: night | day | warm | neon | cool | dawn | storm | fire (null = pick from the place and the hour)
  mood(name) { this.sys.rig.mood = name || null; }
  // Camera shot. Static, or moving to `to` / `toLook` over `dur`. `ent` makes pos/look offsets in that entity's frame
  // (x = its left, y = up, z = its forward) so the shot rides along with it. `sway` is handheld drift.
  // o.comp = { a, b, sx, sy } composes on an actor's eyes instead of a fixed look point; o.focus = metres for depth of field;
  // o.light = who the key and rim lights ride on (an entity, a point or a function); o.wide dims the rig for wide shots.
  shot(pos, look, o = {}) {
    const fov = o.fov || 42;
    // a hand-placed camera that lands inside a wall, a car or behind cover is lifted and pulled in until it can see
    if (!o.ent && !o.follow && !o.comp && G.col && !clearCam(pos, look, [], null, null, null)) {
      // (in a room it stays in the room: nearer, or round to one side. Lifted, it would be up through the ceiling looking at the street)
      const I = this.P.interior; let put = false;
      if (I) {
        const dx = pos.x - look.x, dz = pos.z - look.z, sh = I.shell && G.inworld ? I.shell : null, y0 = I.y0 || 0, top = Math.max(pos.y, y0 + 2.1);
        find: for (const k of [1, 0.85, 0.7, 0.55, 0.42]) for (const a of [0, 0.25, -0.25, 0.5, -0.5, 0.85, -0.85, 1.3, -1.3]) {
          const c = Math.cos(a) * k, sn = Math.sin(a) * k, q = { x: look.x + dx * c + dz * sn, y: Math.min(pos.y, top), z: look.z + dz * c - dx * sn };
          if (sh && G.inworld.at(q.x, q.z, q.y) !== sh || !clearCam(q, look, [], null, null, null)) continue;
          if (o.to) { const mx = o.to.x - pos.x, mz = o.to.z - pos.z, to = { x: q.x + mx * k, y: o.to.y, z: q.z + mz * k }; o.to = (!sh || G.inworld.at(to.x, to.z, to.y) === sh) && clearCam(to, look, [], null, null, null) ? to : null; }
          pos = q; put = true; break find;
        }
      }
      if (!put) for (const [up, k] of [[1.5, 0], [0, 0.3], [3, 0.2], [5, 0.35], [8, 0.5]]) { const q = { x: lerp(pos.x, look.x, k), y: pos.y + up, z: lerp(pos.z, look.z, k) }; if (clearCam(q, look, [], null, null, null)) { if (o.to) o.to = { x: o.to.x + q.x - pos.x, y: o.to.y + q.y - pos.y, z: o.to.z + q.z - pos.z }; pos = q; break; } }
    }
    const prev = this.shotAnim;
    this.shotAnim = { p0: new THREE.Vector3(pos.x, pos.y, pos.z), l0: new THREE.Vector3(look.x, look.y, look.z), p1: o.to ? new THREE.Vector3(o.to.x, o.to.y, o.to.z) : null, l1: o.toLook ? new THREE.Vector3(o.toLook.x, o.toLook.y, o.toLook.z) : null, t: 0, dur: o.dur || 4, fov, fov1: o.fov1 || fov, ease: o.ease !== false, sway: o.sway ?? 0.35, roll: o.roll || 0, ent: o.ent || null, lookEnt: o.lookEnt || null, lookH: o.lookH ?? 1.0,
      comp: o.comp || null, ce: null, focus: o.focus || 0, focusEnt: null, fcur: 0, kind: o.kind || null, t0: G.time, tight: !!o.tight, light: o.light !== undefined ? o.light : (o.comp ? o.comp.a : o.lookEnt || null), wide: o.wide ?? (!o.comp && !o.lookEnt && !o.light), follow: o.follow || null, n: (prev ? prev.n : 0) + 1 };
    if (!prev || (prev.light !== this.shotAnim.light)) this.sys.rig.snap();
    this._applyShot(0);
    return this.shotAnim;
  }
  // the point a composed shot frames: one actor's eyes, the middle of two, or a function
  _compTarget(c, out) {
    const pt = (a, o2) => (typeof a === 'function' ? Object.assign(o2, a()) : a.ch || a.s ? eyeOf(a, o2) : Object.assign(o2, a));
    pt(c.a, out); if (c.b) { const q = pt(c.b, _ct); out.x = (out.x + q.x) / 2; out.y = (out.y + q.y) / 2; out.z = (out.z + q.z) / 2; }
    return out;
  }
  _applyShot(dt) {
    const s = this.shotAnim;
    if (!s) { if (this.sys.rig) this.sys.rig.update(dt, G.camera.position, null, false, false); return; }
    s.t = Math.min(1, s.t + dt / s.dur); const k = s.ease ? smoothstep(0, 1, s.t) : s.t;
    _a.copy(s.p0); if (s.p1) _a.lerp(s.p1, k); _b.copy(s.l0); if (s.l1) _b.lerp(s.l1, k);
    if (s.ent) { const e = s.ent, sn = Math.sin(e.yaw), cs = Math.cos(e.yaw), ey = baseY(e); const px = e.x + sn * _a.z + cs * _a.x, pz = e.z + cs * _a.z - sn * _a.x; _a.set(px, ey + _a.y, pz); const lx = e.x + sn * _b.z + cs * _b.x, lz = e.z + cs * _b.z - sn * _b.x; _b.set(lx, ey + _b.y, lz); }
    if (s.follow) this._follow(s, dt);
    if (s.lookEnt) { const e = s.lookEnt; _b.set(e.x, baseY(e) + s.lookH, e.z); }
    const gh = groundHeight(_a.x, _a.z) + 0.2; if (_a.y < gh && !s.ent) _a.y = gh;
    // a scripted move that drifts into a wall slides forward along the lens axis until it is clear
    if (!s.ent && G.col) { for (let i = 0; i < 6 && G.col.pointBlocked(_a.x, _a.z, 0.18, _a.y - 0.15, _a.y + 0.15); i++) { const dx = _b.x - _a.x, dy = _b.y - _a.y, dz = _b.z - _a.z, l = Math.hypot(dx, dy, dz) || 1; _a.x += dx / l * 0.3; _a.y += dy / l * 0.3; _a.z += dz / l * 0.3; } }
    const fov = lerp(s.fov, s.fov1, k);
    let focus = s.focus;
    if (s.comp) {
      const live = this._compTarget(s.comp, _ce);
      if (!s.ce) s.ce = { x: live.x, y: live.y, z: live.z }; else { const kk = 1 - Math.exp(-dt * 5); s.ce.x += (live.x - s.ce.x) * kk; s.ce.y += (live.y - s.ce.y) * kk; s.ce.z += (live.z - s.ce.z) * kk; }
      const L = compose(_a, s.ce, fov, s.comp.sx || 0, s.comp.sy ?? 0.14, _cl); _b.set(L.x, L.y, L.z);
      if (!focus) focus = Math.hypot(s.ce.x - _a.x, s.ce.y - _a.y, s.ce.z - _a.z);
    }
    // rack focus: a held two-shot pulls focus to whoever is talking
    if (s.focusEnt && !s.focusEnt.removed) { const f = eyeOf(s.focusEnt, _cl), fd = Math.hypot(f.x - _a.x, f.y - _a.y, f.z - _a.z); s.fcur = s.fcur ? damp(s.fcur, fd, 2.6, dt) : (focus || fd); focus = s.fcur; }
    G.cam.setCine(_a, _b, fov, s.roll, s.sway, -1, focus || _a.distanceTo(_b));
    this.sys.rig.update(dt, _a, s.light, this.cineOn, s.wide, s.tight);
  }
  // a camera that travels with an actor (walk-and-talk dolly) or a vehicle (tracking car)
  _follow(s, dt) {
    const f = s.follow, e = f.ent;
    if (f.yaw == null) f.yaw = e.yaw; else f.yaw = dampAngle(f.yaw, e.yaw, f.yawK || 1.6, dt);
    const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw), lx = fz, lz = -fx; // forward, and left
    const ey = baseY(e);
    let d = f.side * f.dist;
    const tx = e.x + fx * f.ahead + lx * d, tz = e.z + fz * f.ahead + lz * d, ty = ey + f.h;
    // keep the line from the actor to the lens clear of walls: slide in closer when something is in the way
    if (G.col && !G.col.lineOfSight(e.x, ey + 1.4, e.z, tx, ty, tz)) { f.pull = Math.min(0.75, (f.pull || 0) + dt * 2.5); } else f.pull = Math.max(0, (f.pull || 0) - dt * 0.8);
    d *= 1 - (f.pull || 0);
    const wx = e.x + fx * f.ahead + lx * d, wz = e.z + fz * f.ahead + lz * d;
    if (!f.p) f.p = new THREE.Vector3(wx, ty, wz); else { const kk = 1 - Math.exp(-dt * (f.k || 3.5)); f.p.x += (wx - f.p.x) * kk; f.p.y += (ty - f.p.y) * kk; f.p.z += (wz - f.p.z) * kk; }
    _a.copy(f.p);
  }
  // framed shot of an actor: type = cu | ecu | ots | two | wide | low | high | profile | back.
  // o: { dur, push (0-0.4 extra dolly in), still, hand (handheld), fov, dist, side, sway, light }
  // Coverage is chosen, not just found: every candidate position that can see the subject is scored for depth behind
  // them (no faces flat against a wall), for staying on our side of the line, for not repeating the last angle on the
  // same person (no jump cuts) and for staying near the lens' natural distance; the best one is used.
  frame(type, S, O = null, o = {}) {
    const st = this.st, list = st ? st.list : [S, O].filter(Boolean);
    const N = st ? st.N : null, fg = type === 'ots' ? O : type === 'back' ? S : null;
    let best = null, bs = -1e9, nOk = 0, first = null;
    const tries = [];
    for (const flip of [1, -1]) for (const k of [1, 0.84, 1.18, 0.7]) for (let alt = 0; alt < 5; alt++) tries.push([flip, k, alt]);
    for (const [flip, k, alt] of tries) {
      if (nOk >= 7 || (nOk >= 3 && flip < 0 && best && best.flip > 0)) break;
      const sh = buildShot(type, S, O, N, flip * (o.side || 1), k * (o.dist || 1), alt, !!(st && st.o.eyeLine));
      first = first || sh;
      if (!clearCam(sh.pos, sh.look, list, fg, sh.subj, o.car)) continue;
      nOk++; sh.flip = flip;
      const tg = sh.subj ? eyeOf(sh.subj) : sh.look;
      let sc = -Math.abs(k - 1) * 2.2 - alt * 0.25 - (flip < 0 ? 2.5 : 0);
      if (type !== 'wide' && type !== 'high') { const db = depthBehind(sh.pos, tg); sc += Math.min(db, 12) * 0.32 - (db < 1.6 ? 2.5 : 0); }
      for (const prev of (this._framed && this._framed.get(sh.subj)) || []) { if (G.time - prev.t > 40) continue; // the same person again: a new angle or a clearly different size
        const a0 = Math.atan2(prev.pos.x - tg.x, prev.pos.z - tg.z), a1 = Math.atan2(sh.pos.x - tg.x, sh.pos.z - tg.z), da = Math.abs(Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)));
        const sizeK = Math.abs(Math.log((prev.fov * prev.d) / (sh.fov * Math.hypot(sh.pos.x - tg.x, sh.pos.z - tg.z) || 1)));
        if (da < 0.3 && sizeK < 0.35) sc -= prev === this._lastFrame ? 3.5 : 2.5; else if (da < 0.3) sc -= 1;
      }
      if (sc > bs) { bs = sc; best = sh; }
    }
    // nothing clean: the best position that at least sees the face (a prop or a car edge in frame beats a crane shot of the pavement)
    if (!best) { for (const [flip, k, alt] of tries) { const sh = buildShot(type, S, O, N, flip * (o.side || 1), k * (o.dist || 1), alt, !!(st && st.o.eyeLine)); if (!clearCam(sh.pos, sh.look, list, fg, sh.subj, o.car, true)) continue; const sc = -Math.abs(k - 1) * 2.2 - alt * 0.25 - (flip < 0 ? 2.5 : 0); if (sc > bs) { bs = sc; best = sh; } } }
    if (!best && type !== 'high') { for (const alt of [0, 1, 2]) { const sh = buildShot('high', S, O, N, 1, 0.8, alt); if (clearCam(sh.pos, sh.look, list, null, sh.subj, o.car)) { best = sh; break; } } }
    best = best || first;
    if (best.to && !clearCam(best.to, best.look, list, fg, best.subj, o.car)) best.to = null;
    let to = o.still ? null : best.to, fov1 = o.fov1 || (o.fov ? o.fov : best.fov1);
    if (o.push) { const e = this._compTarget(best.comp, {}); to = { x: lerp(best.pos.x, e.x, o.push), y: lerp(best.pos.y, e.y, o.push * 0.6), z: lerp(best.pos.z, e.z, o.push) }; fov1 = (o.fov || best.fov) * (1 - o.push * 0.35); if (!clearCam(to, best.look, list, fg, best.subj, o.car)) to = best.to; }
    this.shot(best.pos, best.look, { fov: o.fov || best.fov, fov1, to, dur: o.dur || 8, sway: o.hand ? 1.15 : o.sway ?? 0.45, comp: best.comp, light: o.light !== undefined ? o.light : best.comp.b ? best.comp.a : best.comp.a, wide: type === 'wide', kind: type });
    const tg = best.subj ? eyeOf(best.subj) : best.look;
    this._lastFrame = { subj: best.subj, pos: best.pos, fov: o.fov || best.fov, d: Math.hypot(best.pos.x - tg.x, best.pos.z - tg.z), t: G.time };
    const fm = this._framed || (this._framed = new Map()), hist = fm.get(best.subj) || []; hist.unshift(this._lastFrame); if (hist.length > 2) hist.length = 2; fm.set(best.subj, hist);
    return best;
  }
  // circle a point: crane / orbit / establishing moves
  orbit(c, o = {}) {
    const r = o.r || 8, a0 = o.a0 ?? 0, a1 = o.a1 ?? a0 + 0.5, h0 = o.h ?? 2.5, h1 = o.h1 ?? h0, ly = o.lookY ?? 1.4, r1 = o.r1 ?? r, cy = c.y ?? groundHeight(c.x, c.z);
    const p = (a, rr, h) => ({ x: c.x + Math.sin(a) * rr, y: cy + h, z: c.z + Math.cos(a) * rr });
    this.shot(p(a0, r, h0), { x: c.x, y: cy + ly, z: c.z }, { to: p(a1, r1, h1), toLook: o.lookY1 != null ? { x: c.x, y: cy + o.lookY1, z: c.z } : null, dur: o.dur || 6, fov: o.fov || 40, fov1: o.fov1, ease: o.ease ?? false, sway: o.sway ?? 0.25, light: o.light || null, kind: 'orbit' });
  }
  // An establishing crane on a place: starts high and wide, booms down towards `c` (a point or a POI). Searches the compass
  // for a line of sight that clears the buildings. o: { r, h, r1, h1, a (preferred bearing), dur, fov, lookY, credit: [title, sub] }
  establish(c, o = {}) {
    const pt = c.front ? { x: c.front.x + c.dir.x * 2, z: c.front.z + c.dir.z * 2 } : c, cy = c.y ?? groundHeight(pt.x, pt.z);
    const r = o.r || 34, h = o.h || 16, r1 = o.r1 || 13, h1 = o.h1 ?? 3.2, ly = o.lookY ?? 2.2;
    const base = o.a ?? (c.dir ? Math.atan2(c.dir.x, c.dir.z) : 0);
    let best = null;
    for (let i = 0; i < 24 && !best; i++) {
      const n = i % 12, a = base + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.42, b = a + (i < 12 ? 1 : -1) * (o.sweep ?? 0.32);
      const p0 = { x: pt.x + Math.sin(a) * r, y: cy + h, z: pt.z + Math.cos(a) * r }, p1 = { x: pt.x + Math.sin(b) * r1, y: cy + h1, z: pt.z + Math.cos(b) * r1 };
      const okp = (p) => G.col.lineOfSight(p.x, p.y, p.z, pt.x, cy + ly, pt.z) && !G.col.pointBlocked(p.x, p.z, 0.4, p.y - 0.4, p.y + 0.4) && p.y > groundHeight(p.x, p.z) + 0.5;
      // (the whole way along, not only both ends: it used to sail through the corner of a building in between)
      const mid = (k) => okp({ x: lerp(p0.x, p1.x, k), y: lerp(p0.y, p1.y, k), z: lerp(p0.z, p1.z, k) });
      if (okp(p0) && okp(p1) && mid(0.2) && mid(0.4) && mid(0.6) && mid(0.8)) best = [p0, p1];
    }
    if (!best) best = [{ x: pt.x + Math.sin(base) * r, y: cy + h + 12, z: pt.z + Math.cos(base) * r }, { x: pt.x + Math.sin(base) * r1, y: cy + h1 + 6, z: pt.z + Math.cos(base) * r1 }];
    const look = { x: pt.x, y: cy + ly + (o.lookUp || 0), z: pt.z };
    this.shot(best[0], { x: pt.x, y: cy + (o.lookY0 ?? ly + 3), z: pt.z }, { to: best[1], toLook: look, dur: o.dur || 7, fov: o.fov || 44, fov1: o.fov1 || (o.fov || 44) * 0.9, sway: 0.18, light: null, wide: true, kind: 'establish' });
    if (o.credit) this.credit(o.credit[0], o.credit[1] || '', o.creditHold ?? 4);
  }
  // a dolly that travels beside an actor: the walk-and-talk. o: { side (1 left of them, -1 right), dist, ahead, h, fov, with (a second actor), dur, sx, sy }
  track(ent, o = {}) {
    // o.at: frame someone else (a following shot over the walker's shoulder, towards where they are going)
    const e = eyeOf(ent), side = o.side || 1, comp = { a: o.at || ent, b: o.with || null, sx: o.sx ?? -0.12 * side, sy: o.sy ?? 0.14 };
    return this.shot(e, e, { follow: { ent, side, dist: o.dist ?? 2.7, ahead: o.ahead ?? 1.7, h: o.h ?? (e.y - baseY(ent) - 0.12), k: o.k }, comp, fov: o.fov || 34, dur: o.dur || 12, sway: o.sway ?? 0.55, light: o.at || ent, kind: 'track' });
  }
  // Shots in and around a vehicle, framed on the people in its seats (the shot rides with the car).
  // kind: windscreen (both front seats through the glass) | driver (from the passenger seat) | passenger (from the driver's seat)
  //       dash (dashboard level, both front seats) | side (outside the driver's window) | sidep (passenger window) | rear (from the back seat)
  //       chase (rear three-quarter outside) | front (front three-quarter outside) | wheel (low by the front wheel)
  carShot(v, kind = 'windscreen', o = {}) {
    const g = G.vehicles.geo && G.vehicles.geo[v.type], sts = g && g.seats && g.seats.length ? g.seats : [[0.4, 0.45, 0.2, 1]], s = v.s;
    const s0 = sts[0], s1 = sts[1] || [-s0[0], s0[1], s0[2], s0[3]];
    const hd = (q) => ({ x: q[0], y: q[1] + 0.64 * (q[3] || 1), z: q[2] + 0.02 }), h0 = hd(s0), h1 = hd(s1), mid = { x: (h0.x + h1.x) / 2, y: (h0.y + h1.y) / 2, z: (h0.z + h1.z) / 2 };
    const back = sts[2] ? hd(sts[2]) : { x: h0.x, y: h0.y, z: h0.z - 0.9 };
    const W = s.W / 2, Lf = s.L / 2;
    let pos, look, fov = 34, to = null, light = null, subj = mid;
    switch (kind) {
      case 'driver': pos = { x: h1.x * 0.8, y: h0.y + 0.03, z: h0.z + 0.62 }; look = { x: h0.x, y: h0.y - 0.02, z: h0.z - 0.05 }; fov = 50; subj = h0; to = { x: pos.x + 0.04, y: pos.y, z: pos.z - 0.06 }; break;
      case 'passenger': pos = { x: h0.x * 0.8, y: h1.y + 0.03, z: h1.z + 0.62 }; look = { x: h1.x, y: h1.y - 0.02, z: h1.z - 0.05 }; fov = 50; subj = h1; to = { x: pos.x - 0.04, y: pos.y, z: pos.z - 0.06 }; break;
      case 'dash': pos = { x: 0, y: mid.y - 0.1, z: mid.z + 0.92 }; look = { x: 0, y: mid.y - 0.04, z: mid.z - 0.5 }; fov = 54; to = { x: 0, y: pos.y, z: pos.z - 0.05 }; break;
      case 'side': pos = { x: W + 1.2, y: h0.y + 0.2, z: h0.z + 0.6 }; look = { x: h0.x, y: h0.y - 0.1, z: h0.z }; fov = 30; subj = h0; to = { x: pos.x - 0.1, y: pos.y, z: pos.z }; break;
      case 'sidep': pos = { x: -W - 1.2, y: h1.y + 0.2, z: h1.z + 0.6 }; look = { x: h1.x, y: h1.y - 0.1, z: h1.z }; fov = 30; subj = h1; to = { x: pos.x + 0.1, y: pos.y, z: pos.z }; break;
      case 'rear': pos = { x: back.x * 0.25, y: back.y + 0.12, z: back.z - 0.2 }; look = { x: 0, y: mid.y - 0.1, z: mid.z + 3 }; fov = 52; break;
      case 'chase': pos = { x: 2.3, y: 1.15, z: -Lf - 4.2 }; look = { x: 0, y: 0.9, z: 1.5 }; fov = 40; subj = null; break;
      case 'front': pos = { x: 3.4, y: 1.25, z: Lf + 3.8 }; look = { x: 0, y: 0.95, z: 0 }; fov = 38; subj = null; break;
      case 'wheel': pos = { x: W + 0.7, y: 0.45, z: Lf + 0.9 }; look = { x: 0, y: 0.6, z: -Lf }; fov = 50; subj = null; break;
      case 'windscreen': default: pos = { x: mid.x + 0.2, y: mid.y + 0.28, z: Lf + 0.85 }; look = { x: mid.x, y: mid.y - 0.04, z: mid.z }; fov = 26; to = { x: pos.x, y: pos.y - 0.04, z: pos.z - 0.25 };
    }
    if (o.flip) { pos.x = -pos.x; look.x = -look.x; if (to) to.x = -to.x; }
    if (subj) { const sj = subj; light = () => { const sn = Math.sin(v.yaw), cs = Math.cos(v.yaw); return { x: v.x + sn * sj.z + cs * sj.x, y: v.y + sj.y, z: v.z + cs * sj.z - sn * sj.x }; }; }
    const focus = subj ? Math.hypot(pos.x - subj.x, pos.y - subj.y, pos.z - subj.z) : Math.hypot(pos.x, pos.z);
    const inside = kind === 'driver' || kind === 'passenger' || kind === 'dash' || kind === 'rear' || kind === 'windscreen';
    return this.shot(pos, look, { ent: v, to: o.still ? null : (o.to || to), fov: o.fov || fov, fov1: o.fov1, dur: o.dur || 8, sway: o.sway ?? (v.speed > 2 ? 0.9 : 0.35), light, focus, wide: !subj, tight: inside || kind === 'side' || kind === 'sidep', kind: 'car:' + kind });
  }
  // ---- checkpoints: on a retry the mission resumes from the last one it passed
  // m.before(n) is true while checkpoint n has not been reached (wrap the section that leads up to it).
  before(n) { return this.cp < n; }
  // record checkpoint n. Saves where the player stands (and in what), plus anything the script needs back in m.data.
  checkpoint(n, label = '') {
    const P = this.P; this.cp = Math.max(this.cp, n);
    const v = P.vehicle && !P.vehicle.dead ? P.vehicle : null;
    this.sys.cps[this.def.id] = { n, label, x: P.x, z: P.z, yaw: P.yaw, veh: v ? { type: v.type, color: v.color } : null, data: { ...this.data }, hour: G.sky ? G.sky.hour : null };
    if (n > 0 && !this.quietCp) { G.hud.toast('CHECKPOINT', label, '#9fe38a', 2.2); if (G.audio) G.audio.play('checkpoint', 0.35); }
  }
  // a progress bar under the objective: detection, fear, signal, upload. m.meter(null) hides it.
  meter(label, v = 0, color = '#ffd23d', warn = false) { meterUI(label, v, color, warn); if (!this._meterOn) { this._meterOn = true; this.onCleanup(() => meterUI(null)); } }
  // code that must run after everyone has moved this frame (perches, scripted aircraft, held props)
  onLate(fn) { this.lates.push(fn); return fn; }

  // ---- staging
  // register the actors of a scene: fixes the camera side (180-degree rule) and their eye-lines
  stage(actors, o = {}) {
    const names = Object.keys(actors), list = names.map((n) => actors[n]).filter(Boolean);
    const A = list[0], B = list[1] || list[0];
    let ux = B.x - A.x, uz = B.z - A.z; const d = Math.hypot(ux, uz) || 1; ux /= d; uz /= d; const s = o.side || 1;
    this.unstage();
    this.st = { actors, names, list, N: { x: -uz * s, z: ux * s }, last: null, prev: null, n: 0, same: 0, shotI: 0, o };
    if (o.face !== false) for (const a of list) { if (this.pins.has(a)) continue; const t = list.find((b) => b !== a); if (!t) continue; if (a === this.P) { a.yaw = Math.atan2(t.x - a.x, t.z - a.z); if (a.ch) a.ch.yaw = a.yaw; } else if (a.ch) { a.yaw = Math.atan2(t.x - a.x, t.z - a.z); a.ch.yaw = a.yaw; a.faceTarget = t; } }
    return this.st;
  }
  unstage() {
    const st = this.st; if (!st) return;
    for (const a of st.list) { if (!a || !a.ch) continue; a.ch.gest = ''; a.ch.lookAt = null; a.lookTo = null; if (a !== this.P) a.faceTarget = null; if (a._talkBase) { a._talkBase = false; this.pose(a, 'idle'); } }
    this.st = null;
  }
  _clearActing() {
    const P = this.P; this.stopWalks(); P.autoMove = null; P.idleAnim = null; this.walks.length = 0;
    for (const e of this.pins.keys()) { if (e.ch) { e.ch.gest = ''; e.ch.lookAt = null; } }
    this.pins.clear(); if (P.ch) { P.ch.gest = ''; P.ch.lookAt = null; P.ch.expr = 'neutral'; }
    for (const p of this.peds) if (p.ch && !p.removed) { p.ch.gest = ''; p.ch.lookAt = null; }
  }
  // base animation of an actor (player or ped)
  pose(ent, anim) {
    if (ent === this.P) { ent.idleAnim = anim === 'idle' ? null : anim; if (ent.ch) ent.ch.anim = anim; return; }
    ent.idleAnim = anim; if (ent.state !== 'stand' && ent.state !== 'scripted') ent.setState('stand'); if (ent.ch) ent.ch.anim = anim;
    const pin = this.pins.get(ent); if (pin) pin.anim = anim;
  }
  act(ent, o = {}) { const c = ent.ch; if (!c) return; if (o.gest !== undefined) c.gest = o.gest; if (o.expr !== undefined) c.expr = o.expr; if (o.look !== undefined) ent.lookTo = o.look; if (o.anim) this.pose(ent, o.anim); }
  // put an actor exactly here (snap)
  // The floor a scene is on. The story's own rooms are upstairs, over the bar or the lobby their building has at street
  // level: asked for the ground there, the map gives the street, and the cast played the scene in the room below while
  // the camera looked down into an empty one.
  floor(x, z) { const I = this.P.interior; return I && I.shell && I.y0 > 1 && G.inworld && G.inworld.at(x, z, I.y0 + 0.5) === I.shell ? groundHeight(x, z, I.y0 + 0.3) : groundHeight(x, z); }
  put(ent, x, z, yaw = null, y = null) {
    ent.x = x; ent.z = z; ent.y = y ?? this.floor(x, z); ent.vx = ent.vz = 0; if (yaw != null) ent.yaw = yaw;
    if (ent === this.P) { if (ent._sync) ent._sync(); } else { if (ent.state === 'goto' || ent.state === 'follow' || ent.state === 'walk') ent.setState('stand'); if (ent._syncCh) ent._syncCh(); }
  }
  // hold an actor on a mark in a pose (seats, beds, car bonnets): immune to collision shoving until unpinned
  seat(ent, x, z, yaw, o = {}) {
    const anim = o.anim || 'sit', f = this.floor(x, z), y = o.y === undefined ? f : f > 2 && o.y < f - 1 ? o.y + f : o.y; // (heights in a script are from the room's own floor)
    this.pins.set(ent, { x, z, y, yaw, anim }); this.put(ent, x, z, yaw, y);
    if (ent === this.P) ent.idleAnim = anim; else { ent.setState('scripted'); ent.idleAnim = anim; ent.faceTarget = null; }
    if (ent.ch) ent.ch.anim = anim;
  }
  unpin(ent, anim = 'idle') { if (!this.pins.delete(ent)) return; if (ent === this.P) ent.idleAnim = anim === 'idle' ? null : anim; else { ent.setState('stand'); ent.idleAnim = anim; } }
  // walk (or run) an actor to a mark. Resolves on arrival; snaps there if the scene is skipped or the path is blocked.
  // A new walk replaces any walk the same actor was on, and stopWalks() (entering a room, the end of a scene) cancels
  // them outright: a cancelled walk just ends where it is, it never snaps anybody anywhere afterwards.
  walk(ent, x, z, o = {}) {
    const tol = o.tol ?? 0.3, run = !!o.run, P = this.P;
    for (const r of this.walkRecs) if (r.ent === ent) r.dead = true;
    const rec = { ent, dead: false }; this.walkRecs.push(rec);
    const finish = (snap) => {
      const k = this.walkRecs.indexOf(rec); if (k >= 0) this.walkRecs.splice(k, 1);
      if (rec.dead) return; rec.dead = true;
      const i = this.walks.findIndex((w) => w.ent === ent); if (i >= 0) this.walks.splice(i, 1);
      if (ent === P) P.autoMove = null;
      if (snap) this.put(ent, x, z); else if (ent !== P && ent.state === 'goto') ent.setState('stand');
      if (o.yaw != null) { ent.yaw = o.yaw; if (ent.ch) ent.ch.yaw = o.yaw; }
      if (o.anim) this.pose(ent, o.anim);
      if (o.then) o.then();
    };
    this.unpin(ent);
    if (this.skipTalk) { finish(true); return Promise.resolve(); }
    if (ent === P) { P.idleAnim = null; for (let i = this.walks.length - 1; i >= 0; i--) if (this.walks[i].ent === P) this.walks.splice(i, 1); this.walks.push({ ent, x, z, mag: run ? 1 : 0.5 }); }
    else { ent.faceTarget = null; ent.idleAnim = 'idle'; ent.goTo(x, z, run, null, tol); }
    let t = o.timeout ?? (Math.hypot(ent.x - x, ent.z - z) / (run ? 3.6 : 1.15) + 1.5);
    const p = this.until(() => { t -= G.dt; return rec.dead || Math.hypot(ent.x - x, ent.z - z) < tol + 0.12 || t <= 0 || this.skipTalk || (ent !== P && ent.state !== 'goto'); })
      .then(() => finish(this.skipTalk || Math.hypot(ent.x - x, ent.z - z) > tol + 0.5));
    return p.catch(() => {}); // await it to block on the move, or let it run
  }
  // cancel walks in progress (everyone's, or one actor's): they stop where they are
  stopWalks(only = null) {
    const P = this.P;
    for (const r of this.walkRecs) { if (only && r.ent !== only) continue; r.dead = true; const e = r.ent; if (e !== P && !e.removed && e.state === 'goto') e.setState('stand'); }
    this.walkRecs = this.walkRecs.filter((r) => !r.dead);
    if (!only || only === P) { for (let i = this.walks.length - 1; i >= 0; i--) if (!only || this.walks[i].ent === only) this.walks.splice(i, 1); P.autoMove = null; }
  }

  // ---- speech
  // One blocking line of dialogue with subtitle and voice. Resolves when the line ends or is skipped.
  async say(who, text, o = {}) {
    this._check(); if (this.skipTalk) return;
    this.sys.flushChat();
    const d = speak(who, text, o.ch, o.fx);
    const dur = d > 0 ? d + 0.25 : (o.dur || readTime(text));
    G.hud.subtitle(who, text, SPEAKERS[who] || '#ffd23d', dur + 0.4);
    if (!(d > 0) && G.audio) G.audio.play('tick', 0.07);
    this.voiceCh = o.ch || null;
    this._sayLook = null;
    if (!this.st && o.ch && !o.fx) { // who is talking, and who sits beside them
      const P = this.P, a = o.ch === P.ch ? P : this.peds.find((q) => q.ch === o.ch), v = a && (a === P ? P.vehicle : a.vehicle);
      if (v) { const occ = [v.driver === 'player' ? P : v.driver, ...(v.passengers || [])].filter((q) => q && q !== a && q.ch && typeof q === 'object' && q.x !== undefined); const b = occ[0];
        if (b) this._sayLook = { a, b, parked: v.speed < 2, until: G.time + 1.3 }; }
    }
    let t = dur, armed = 0; const cues = [o.cut, ...(o.cues || [])].filter(Boolean); this.skipLine = false; this.tap = false;
    await this.until(() => { t -= G.dt; armed += G.dt; for (let i = cues.length - 1; i >= 0; i--) if (armed > dur * cues[i].at) { const f = cues[i].fn; cues.splice(i, 1); try { f(); } catch (e) { console.error(e); } } if (armed > 0.3 && (advancePressed() || this.tap)) this.skipLine = true; this.tap = false; return t <= 0 || this.skipLine || this.skipTalk; });
    if (this.skipLine || this.skipTalk) hush();
    if (this.voiceCh && !G.voice) this.voiceCh.talk = 0;
    this.voiceCh = null; if (this._sayLook) { const c = this._sayLook.a.ch; if (c && c.lookAt === c._lk) c.lookAt = null; this._sayLook = null; }
  }
  line(who, text, o = {}) { return this.say(who, text, o); }
  // A directed line inside a staged scene. dir: { shot, to, gest, expr, anim, fx, fov, side, dist, do, after, pause }
  //   shot: cu | ecu | ots | two | wide | low | high | profile | back | react (the listener) | hold | function
  async d(who, text, dir = {}) {
    this._check();
    if (dir.do) dir.do();
    if (this.skipTalk) { if (dir.after) dir.after(); return; }
    const st = this.st, S = st ? st.actors[who] : null;
    let O = null;
    if (st && S) O = (dir.to && st.actors[dir.to]) || (st.last && st.last !== S ? st.last : null) || (st.prev && st.prev !== S ? st.prev : null) || st.list.find((a) => a !== S) || null;
    if (S && S.ch) {
      S.ch.gest = dir.gest ?? ''; if (dir.expr) S.ch.expr = dir.expr; // no gesture named: the rig picks its own as the line goes (explain, beats on the stresses, a shrug, rests)
      if (dir.anim) this.pose(S, dir.anim);
      else if (S !== this.P && !this.pins.has(S) && (!S.idleAnim || S.idleAnim === 'idle')) { S._talkBase = true; S.idleAnim = 'talk'; }
    }
    // a staged scene that keeps its blocking (face: false) still has nobody talk to the back of someone's head: an actor
    // turned more than ~110 degrees away from the person they are listening or talking to squares up to them
    const turnTo = (a, t) => { if (t && a === this.P && !this.pins.has(a) && !dir.noTurn && !a.inVehicle && !this.walks.length) { const want = Math.atan2(t.x - a.x, t.z - a.z); if (Math.abs(Math.atan2(Math.sin(want - a.yaw), Math.cos(want - a.yaw))) > 1.5) this._pTurn = t; return; } if (!t || a === this.P || this.pins.has(a) || dir.noTurn || st.o.face !== false || !a.ch || a.vehicle) return; const want = Math.atan2(t.x - a.x, t.z - a.z), y = a.ch.yaw ?? a.yaw; if (Math.abs(Math.atan2(Math.sin(want - y), Math.cos(want - y))) > 1.5) a.faceTarget = t; };
    if (st) for (const a of st.list) { if (a && a !== S) turnTo(a, S); else if (a) turnTo(a, O); }
    if (st) for (const a of st.list) { if (!a.ch) continue; if (a !== S) { if (a.ch.gest === 'talk') a.ch.gest = ''; if (a._talkBase) { a._talkBase = false; a.idleAnim = 'idle'; } if (S) { a.lookTo = S; if (a !== this.P && !this.pins.has(a) && st.o.face !== false && !dir.noTurn) a.faceTarget = S; } } else if (O) { a.lookTo = O; if (a !== this.P && !this.pins.has(a) && st.o.face !== false && !dir.noTurn) a.faceTarget = O; } }
    const type = dir.shot || this._autoShot(S, text, dir);
    const tense = dir.push ?? ((dir.expr === 'angry' || dir.expr === 'fear') && (type === 'cu' || type === 'ecu' || type === 'low') ? 0.12 : 0);
    if (typeof type === 'function') type();
    else if (type !== 'hold' && S) { if (type === 'react' && O) this.frame('cu', O, S, dir); else this.frame(type === 'react' ? 'cu' : type, S, O, { ...dir, push: tense || dir.push }); }
    else if (type === 'hold' && S && this.shotAnim && this.shotAnim.comp && !this.shotAnim.follow && G.time - this.shotAnim.t0 > 9 && !dir.keepHold) this.frame(this.shotAnim.comp.b ? 'cu' : O ? 'two' : 'cu', S, O, { dur: 8 }); // a framed shot held too long: a fresh angle
    else if (type === 'hold' && S && this.shotAnim && this.shotAnim.comp && this.shotAnim.comp.b) { this.shotAnim.light = S; this.shotAnim.focusEnt = S; } // a held two-shot: the light and the focus find whoever is talking
    // long lines on automatic coverage cut away to the listener for the second half
    let cut = null;
    if ((((!dir.shot || dir.react) && text.length > 92) || (typeof dir.shot === 'string' && dir.shot !== 'hold' && text.length > 125)) && !dir.noCut && S && O && st && O.ch && !O.hidden) cut = { at: text.length > 125 ? 0.6 : 0.56, fn: () => { if (!this.skipTalk && this.cineOn) this.frame('cu', O, S, { dur: 7, still: true }); } };
    // the listener takes it in: a nod on every other longer line that is not a threat or a fright
    const cues = [];
    if (S && O && O.ch && O !== S && st && text.length >= 48 && dir.expr !== 'angry' && dir.expr !== 'fear' && st.n % 2 === 1) cues.push({ at: 0.6, fn: () => { if (O.ch && !O.ch.gest && !this.skipTalk) { O.ch.gest = 'nod'; this.later(1.2, () => { if (O.ch && O.ch.gest === 'nod') O.ch.gest = ''; }); } } });
    if (dir.pause) await this.wait(dir.pause);
    await this.say(who, text, { ch: S && S.ch, fx: dir.fx, dur: dir.dur, cut, cues });
    if (S && S.ch) S.ch.gest = '';
    if (st && S) { if (st.last !== S) st.prev = st.last; st.last = S; } if (st) st.n++;
    if (dir.after) dir.after();
  }
  // automatic coverage: a master to open, singles over the shoulder, then closer as the scene goes on; a two-shot now and then
  _autoShot(S, text = '', dir = {}) {
    const st = this.st; if (!st || !S) return 'hold';
    if (st.n === 0 && !st.o.noMaster) return st.list.length > 2 ? 'wide' : 'two';
    if (st.last === S) { st.same++; return st.same % 2 ? (text.length < 46 ? 'ecu' : 'cu') : 'hold'; }
    st.same = 0;
    const seen = st.seen || (st.seen = new Map()), k = seen.get(S) || 0; seen.set(S, k + 1);
    if (st.shotI++ % 7 === 6) return st.list.length > 2 && st.shotI % 2 ? 'wide' : 'two';
    if (k === 0) return 'ots';
    const emo = dir.expr === 'angry' || dir.expr === 'fear' || dir.expr === 'sad';
    if (emo && text.length < 64) return 'ecu';
    return k % 3 === 2 ? 'ots' : 'cu';
  }
  // A whole conversation. actors: {NAME: entity}; lines: [[NAME, 'text', dir?], ...]
  async talk(actors, lines, o = {}) {
    this.stage(actors, o);
    for (const L of lines) { if (this.skipTalk) { if (L[2] && L[2].do) L[2].do(); if (L[2] && L[2].after) L[2].after(); continue; } await this.d(L[0], L[1], L[2] || {}); }
    if (!o.keep) this.unstage();
    G.hud.clearSubtitle();
  }
  // Non-blocking subtitles during play: in-car banter, radio chatter, shouted lines. lines: [[NAME, 'text', {fx}], ...]
  banter(lines, o = {}) { return this.sys.chat(lines, o); }
  radio(who, text, fx = 'radio') { return this.sys.chat([[who, text, { fx }]]); }
  // Background direction during play. steps: seconds to wait, [[NAME,'text'],...] banter, 'help text', or a function.
  // Stops by itself when a cutscene starts or the mission ends.
  chatter(steps) {
    const tok = this._chat = {};
    (async () => { for (const s of steps) { if (this._chat !== tok || this.dead) return; if (typeof s === 'number') await this.wait(s); else if (typeof s === 'string' || (s && !Array.isArray(s) && typeof s === 'object')) this.help(s, 9); /* {kbm, pad, touch} help variants (glyphs.js) */ else if (typeof s === 'function') s(); else await this.banter(s); } })().catch(() => {});
  }
  stopChatter() { this._chat = null; this.sys.flushChat(); }
  // a phone call during play: ring, caller chip, the other end filtered
  phone(name, lines) { return this.sys.call(name, lines); }
  choice(prompt, options) { this._check(); hush(); return G.hud.choose(prompt, options); }
  // put the player somewhere for a scene
  place(x, z, yaw) { this.P.teleport(x, z, yaw); }
  reward(cash, rep) { this.rewardCash = (this.rewardCash || 0) + cash; this.rewardRep = (this.rewardRep || 0) + rep; }

  // A gameplay cutaway: the camera shows something for a moment (an SUV arriving, a car going over) while the player keeps
  // control; no letterbox. Then the follow camera takes over again. show: an entity, a point, or a function that frames a shot.
  cutaway(show, o = {}) {
    if (this.cineOn) return;
    if (G.cam.blendIn && G.cam.mode !== 'cine') G.cam.blendIn(o.blend ?? 0.45); // a quick swing round to look, and back
    if (typeof show === 'function') show();
    else {
      const P = this.P, t = show, ty = (t.y ?? groundHeight(t.x, t.z)) + (o.lookH ?? 1.1), dx = t.x - P.x, dz = t.z - P.z, d = Math.hypot(dx, dz) || 1;
      // from just behind and above the player, looking past them at the subject (keeps the player oriented)
      const back = P.inVehicle ? 7 : 3.2, up = P.inVehicle ? 3.2 : 2.0;
      const pos = { x: P.x - dx / d * back - dz / d * 1.6, y: P.y + up, z: P.z - dz / d * back + dx / d * 1.6 };
      this.shot(pos, { x: t.x, y: ty, z: t.z }, { lookEnt: t.s || t.ch ? t : null, lookH: o.lookH ?? 1.1, fov: o.fov || Math.max(24, Math.min(50, 1800 / Math.max(20, d))), dur: o.dur || 2.6, sway: 0.6, light: null, focus: d, ent: null });
      if (o.follow !== false) this.shotAnim.follow = { ent: P, side: 1, dist: 1.6, ahead: -back, h: up, yaw: Math.atan2(dx, dz), yawK: 0.01 };
    }
    this._cutT = o.dur || 2.6;
  }
  // run fn after sec seconds of mission time (dropped if the mission ends first)
  later(sec, fn) { this.timers.push({ t: sec, fn }); }
  // Keep the letterbox up for whatever comes next: if the script frames a shot, fades or calls cine() itself it carries
  // straight on in the scene; if it goes straight into play, the camera eases back behind the player instead.
  holdCine() { if (this.cineOn) this._held = { t: G.time, shot: this.shotAnim }; }
  _update(dt) {
    const H = this._held;
    if (H) { if (!this.cineOn || this.shotAnim !== H.shot || G.hud.fadeTarget > 0.3) this._held = null; else if (G.time - H.t > 0.3) { this._held = null; this.cine(false); } }
    // a place credit or caption never outstays its welcome: off after 4.5 s on screen, whoever put it up
    const cr = G.menus && G.menus.credits; if (cr && cr.classList.contains('on')) { this._crT = (this._crT || 0) + dt; if (this._crT > 4.5) { G.menus.credit('', ''); this._crT = 0; } } else this._crT = 0;
    for (let i = this.timers.length - 1; i >= 0; i--) { const k = this.timers[i]; k.t -= dt; if (k.t <= 0) { this.timers.splice(i, 1); try { k.fn(); } catch (e) { console.error(e); } } }
    if (this._cutT > 0 && !this.cineOn) { this._cutT -= dt; if (this._cutT <= 0) { this._cutT = 0; this.shotAnim = null; G.cam.endCine(); if (G.cam.blendOut) G.cam.blendOut(0.55); } }
    this._applyShot(dt);
    // scripted player movement
    if (this.walks.length) { const P = this.P; let mv = null; for (const w of this.walks) if (w.ent === P) { const dx = w.x - P.x, dz = w.z - P.z, d = Math.hypot(dx, dz) || 1; mv = { x: dx / d * w.mag, z: dz / d * w.mag }; } P.autoMove = mv; }
    for (const f of this.fails.slice()) { let bad = false; try { bad = f.pred(); } catch (e) { if (e && e.abort) { this.sys._abort(e); return; } if (!f.err) { f.err = true; console.error(e); } } if (bad) { this.sys._abort(new Abort(f.reason, true)); return; } }
    for (let i = this.watch.length - 1; i >= 0; i--) { const w = this.watch[i]; let ok = false; try { ok = w.pred(); } catch (e) { if (e && e.abort) { this.sys._abort(e); return; } console.error(e); ok = true; } if (ok) { this.watch.splice(i, 1); w.res(); } else if (w.t != null) { w.t -= dt; if (w.t <= 0) { this.watch.splice(i, 1); w.res('timeout'); } } }
  }
  // after characters have moved this frame: hold seated actors on their marks, keep eye-lines on target
  _late() {
    for (const [e, p] of this.pins) { if (e.removed) continue; e.x = p.x; e.z = p.z; e.y = p.y; e.yaw = p.yaw; e.vx = e.vz = 0; const c = e.ch; if (c) { c.x = p.x; c.y = p.y; c.z = p.z; c.yaw = p.yaw; if (p.anim) c.anim = p.anim; } }
    const st = this.st;
    // Vincent squares up to whoever he is talking to (a turn, not a snap)
    const pt = this._pTurn, P = this.P;
    if (pt) { if (!this.cineOn || P.inVehicle || this.walks.length || this.pins.has(P) || pt.removed) this._pTurn = null; else { const want = Math.atan2(pt.x - P.x, pt.z - P.z); P.yaw = dampAngle(P.yaw, want, 4.5, G.dt); if (P.ch) P.ch.yaw = P.yaw; if (Math.abs(Math.atan2(Math.sin(want - P.yaw), Math.cos(want - P.yaw))) < 0.08) this._pTurn = null; } }
    // a line spoken in a car outside a staged scene: the speaker looks across at the other front seat (the driver only
    // glances when the car is moving)
    const sl = this._sayLook; if (sl) { const c = sl.a.ch; if (c && !sl.b.removed && sl.a.vehicle && (sl.parked || G.time < sl.until)) { // the head turn is taken in the car's frame (a seated body's own yaw can be stale)
        const v = sl.a.vehicle, o = sl.b === P ? P.ch : sl.b.ch, ox = o ? o.x : sl.b.x, oz = o ? o.z : sl.b.z, rel = Math.atan2(ox - c.x, oz - c.z) - v.yaw, a = (c.yaw || 0) + rel, L = c._lk || (c._lk = {});
        L.x = c.x + Math.sin(a) * 1.2; L.z = c.z + Math.cos(a) * 1.2; L.y = (c.y || 0) + 1.1; c.lookAt = L; } else if (c && c.lookAt === c._lk) c.lookAt = null; }
    if (st) for (const a of st.list) { const c = a && a.ch; if (!c) continue; const t = a.lookTo; c.lookAt = t ? eyeOf(t, c._lk || (c._lk = {})) : null; }
    if (this.voiceCh && !G.voice) this.voiceCh.talk = 0.4 + 0.4 * Math.sin(G.time * 19) * Math.sin(G.time * 5.3);
    if (this.cineOn && !this.armed && this.P.ch && !this.P.inVehicle) this.P.ch.weapon = 'none'; // hands empty in scenes unless the script says otherwise
    for (const [e, p] of this.perches) { if (e.removed || e.dead) { this.perches.delete(e); continue; } if (e.perch) continue; e.x = p.x; e.z = p.z; e.y = p.y; e.vx = e.vz = 0; const c = e.ch; if (c) { c.x = p.x; c.y = p.y; c.z = p.z; } }
    for (const f of this.lates) { try { f(G.dt); } catch (e) { console.error(e); } }
  }
  _dispose(keepVehicles = false) {
    this.dead = true;
    for (const w of this.watch) w.rej(new Abort('aborted', false)); this.watch.length = 0; this.fails.length = 0;
    if (this.cineOn) this.cine(false); else { this.unstage(); this._clearActing(); if (this._cutT > 0 || (G.cam && G.cam.mode === 'cine')) { this._cutT = 0; this.shotAnim = null; G.cam.endCine(); } }
    this.sys.flushChat();
    for (const b of this.blips) G.markers.removeBlip(b); for (const m of this.markers) G.markers.remove(m);
    // people you know go back to what they were doing (story.js decides where); everyone else is let go
    for (const p of this.peds) { if (p.removed) continue; if (p.person && this.sys.reclaim && !p.dead && this.sys.reclaim(p)) continue; p.persist = false; p.hostile = false; p.followPlayer = false; if (p.dead) continue; if (p.vehicle) { if (p.vehicle === G.player.vehicle) p.leaveVehicle(); else continue; } if (p.state === 'follow' || p.state === 'stand' || p.state === 'scripted' || p.state === 'attack' || p.state === 'goto') { if (dist2(p.x, p.z, G.player.x, G.player.z) > 60 || p.keep === false) G.peds.remove(p); else if (p.role === 'story') G.peds.sendOff(p); else { p.target = null; p.block = null; p.role = p.role === 'story' ? 'civ' : p.role; p.setState('walk'); p.showWeapon(false); } } }
    for (const v of this.vehicles) { if (v.removed) continue; v.mission = false; v.locked = false; v.invincible = false; if (v === G.player.vehicle || v === G.vehicles.playerCar) { v.owner = 'player'; continue; } v.persist = false; if (v.ai) { v.ai.mode = 'cruise'; v.ai.maxSpeed = null; v.ai.wps.length = 0; try { const n = G.map.nearestNode(v.x, v.z); let d0 = 0; for (let d = 0; d < 4; d++) if (n.links[d]) { d0 = d; break; } v.ai.startOn(n, d0, 0); } catch (e) { /* ignore */ } } if (!keepVehicles && !v.driver && dist2(v.x, v.z, G.player.x, G.player.z) > 70) G.vehicles.removeVehicle(v); }
    for (const f of this.cleanup) { try { f(); } catch (e) { console.error(e); } }
    G.hud.objective(''); G.hud.missionTitle(''); G.hud.setTimer(null); G.hud.clearSubtitle(); if (G.hud.helpT > 0) G.hud.helpT = 0.01;
    G.player.godMode = false; G.player.controlLocked = false; G.police.disabled = false; G.police.lockLevel = null; if (G.mode === 'cutscene') G.mode = 'play';
    if (G.sky) G.sky.locked = false;
  }
}

export class Missions {
  constructor() { this.defs = new Map(); this.active = null; this.ctx = null; this.listeners = []; this.queue = null; this.side = null; this.chatQ = []; this.chatCur = null; this.chatGap = 0; this.ambient = null; this.cps = {}; this.rig = new CineRig(); }
  define(def) { this.defs.set(def.id, def); return def; }
  on(ev, fn) { const l = { ev, fn }; this.listeners.push(l); return l; }
  off(l) { const i = this.listeners.indexOf(l); if (i >= 0) this.listeners.splice(i, 1); }
  emit(ev, data) { for (const l of this.listeners.slice()) if (l.ev === ev) { try { l.fn(data); } catch (e) { console.error(e); } } }
  get busy() { return !!this.active; }
  async start(id, opts = {}) {
    const def = typeof id === 'string' ? this.defs.get(id) : id; if (!def || this.active) return false;
    this.active = def; const m = this.ctx = new MissionCtx(this, def);
    // started by walking up to someone: the living person (and how Vincent arrived) is handed to the script
    m.giver = opts.giver || null; m.via = opts.via || (opts.giver ? 'giver' : opts.retry ? 'retry' : 'direct');
    const cp = this.cps[def.id]; if (opts.retry && cp) { m.cp = cp.n; Object.assign(m.data, cp.data || {}); } else delete this.cps[def.id];
    this.flushChat();
    try { if (G.voice && G.voice.preload) G.voice.preload(def.id); } catch (e) { /* optional */ }
    G.hud.missionTitle(def.kind === 'side' ? def.title : 'MISSION · ' + def.title.toUpperCase());
    if (def.kind !== 'side' && !opts.quiet) { if (G.menus.missionCard) G.menus.missionCard(def.title, def.sub || '', def.act || ''); else G.hud.toast(def.title.toUpperCase(), def.sub || '', '#ffd23d', 3.2); }
    if (G.audio && !opts.quiet) G.audio.play('objective', 0.5);
    let result = 'pass', reason = '';
    try { if (opts.prelude) await opts.prelude(m); await def.run(m, opts); } // prelude: the walk-up to a giver, for scripts that do not stage their own
    catch (e) { if (e && e.abort) { result = e.fail ? 'fail' : 'abort'; reason = e.reason; } else { console.error('mission error', e); result = 'abort'; reason = 'error'; } }
    if (this.ctx !== m) return false; // superseded
    const cash = m.rewardCash || 0, rep = m.rewardRep || 0;
    m._dispose(result === 'pass');
    this.active = null; this.ctx = null;
    if (result === 'pass' || result === 'abort') delete this.cps[def.id];
    if (result === 'pass') {
      if (cash) G.economy.earn(cash, null, true); if (rep) G.economy.addRep(rep);
      G.hud.helpT = 0.01; G.hud.toastT = 0.01;
      if (def.kind !== 'side') { G.menus.passed(def.title, { cash, rep, extra: m.extraReward }, m.passNote || def.passNote || ''); }
      else if (!m.quietPass) G.hud.toast(m.passTitle || 'JOB DONE', (cash ? '+$' + cash.toLocaleString() : '') + (rep ? `   +${rep} REP` : ''), '#9fe38a', 4);
      if (def.onPass) def.onPass(m);
      this.emit('passed', def);
      if (def.kind !== 'side' && G.save) setTimeout(() => G.save.save(true), 1500);
    } else if (result === 'fail') {
      this.emit('failed', def);
      if (def.kind === 'side' && !def.story) { G.hud.toast(m.failTitle || 'JOB FAILED', reason, '#ff5a4a', 4); if (G.audio) G.audio.play('fail', 0.4); if (def.onFail) def.onFail(m); }
      else if (!G.player.dead) G.menus.failed(def.title || 'Prologue', reason, () => this._retry(def), () => { if (def.onFail) def.onFail(m); });
      else { this.pendingRetry = def; this.failReason = reason; }
    } else if (def.onFail) def.onFail(m);
    return result === 'pass';
  }
  _retry(def) {
    const P = G.player; G.police.clear(); P.health = P.maxHealth;
    const cp = this.cps[def.id];
    G.hud.fade(1, 0.4, () => { if (cp && cp.n > 0) this._restoreCp(cp); else if (def.restart) def.restart(); G.hud.fade(0, 0.6); this.start(def.id, { retry: true }); });
  }
  // put the player back where the last checkpoint was taken, in the same kind of car
  _restoreCp(cp) {
    const P = G.player; if (P.interior) G.interiors.leave(true, true); if (P.inVehicle) P.leaveVehicle(true);
    P.teleport(cp.x, cp.z, cp.yaw);
    if (cp.veh) { const v = G.vehicles.spawn(cp.veh.type, cp.x, cp.z, cp.yaw, { owner: 'player', persist: true, color: cp.veh.color }); P.enterVehicle(v, true); }
    if (cp.hour != null && G.sky) G.sky.setTime(cp.hour);
  }
  _abort(err) { const m = this.ctx; if (!m || m.dead || m.abortErr) return; m.abortErr = err; const ws = m.watch.slice(); m.watch.length = 0; for (const w of ws) w.rej(err); }
  abort() { if (this.ctx) this._abort(new Abort('abandoned', false)); }
  onPlayerDown(kind) { if (this.ctx) this._abort(new Abort(kind === 'busted' ? 'You were arrested.' : 'You died.', true)); }

  // ---- non-blocking speech: banter, radio and phone calls share one queue so lines never talk over each other
  chat(lines, o = {}) {
    return new Promise((res) => {
      const n = lines.length; if (!n) { res(); return; }
      lines.forEach((L, i) => this.chatQ.push(typeof L === 'number' ? { gap: L, call: o.call || null, res: i === n - 1 ? res : null, end: i === n - 1 ? o.onEnd : null } : { who: L[0], text: L[1], fx: (L[2] && L[2].fx) || o.fx || null, call: o.call || null, res: i === n - 1 ? res : null, end: i === n - 1 ? o.onEnd : null })); // a number in the list is a silence, in seconds
    });
  }
  // a phone call: two rings, a caller chip, then the lines (the far end is filtered)
  call(name, lines, o = {}) {
    const L = lines.map((l) => [l[0], l[1], { fx: l[0] === 'VINCENT' ? null : 'phone' }]);
    this.chatQ.push({ ring: name });
    return this.chat(L, { call: name, onEnd: o.onEnd });
  }
  get talking() { return !!this.chatCur || this.chatQ.length > 0; }
  flushChat() {
    const had = !!this.chatCur;
    for (const c of this.chatQ) { if (c.res) c.res(); if (c.end) c.end(true); } this.chatQ.length = 0;
    if (this.chatCur) { if (this.chatCur.res) this.chatCur.res(); if (this.chatCur.end) this.chatCur.end(true); this.chatCur = null; }
    if (had) { hush(); if (G.hud) G.hud.clearSubtitle(); }
    if (G.hud && G.hud.setCall) G.hud.setCall(null);
  }
  _chatUpdate(dt) {
    if (G.paused) return;
    const c = this.chatCur;
    if (c) { c.t -= dt; if (c.t <= 0) { this.chatCur = null; this.chatGap = c.ring ? 0 : 0.28; if (c.res) c.res(); if (c.end) c.end(false); if (!this.chatQ.length || !this.chatQ[0].call) { if (G.hud.setCall) G.hud.setCall(null); } } return; }
    if (this.chatGap > 0) { this.chatGap -= dt; return; }
    if (!this.chatQ.length || (G.mode !== 'play' && G.mode !== 'cutscene')) return;
    if (this.ctx && this.ctx.cineOn) return;
    const n = this.chatCur = this.chatQ.shift();
    if (n.gap) { n.t = n.gap; return; }
    if (n.ring) { n.t = 1.9; if (G.audio) { G.audio.play('phone', 0.7); setTimeout(() => { if (this.chatCur === n && G.audio) G.audio.play('phone', 0.7); }, 900); } if (G.hud.setCall) G.hud.setCall(n.ring, true); return; }
    if (n.call && G.hud.setCall) G.hud.setCall(n.call, false);
    const d = speak(n.who, n.text, null, n.fx);
    n.t = d > 0 ? d + 0.2 : readTime(n.text);
    G.hud.subtitle(n.who, n.text, SPEAKERS[n.who] || '#ffd23d', n.t + 0.35);
  }
  update(dt) {
    if (this.ctx && !G.paused) this.ctx._update(dt);
    this._chatUpdate(G.dt);
    if (this.ambient && !G.paused) this.ambient(dt);
  }
}
void rand; void TAU;
