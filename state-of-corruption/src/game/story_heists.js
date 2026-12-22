// THE HEISTS. Three jobs planned on a cork board in a shut bowling alley, one per act, each two setups and a score.
//   Act One  · The Counting House — Corvane Armored, the cash courier Meridian bought to carry money it never declares.
//   Act Two  · Safe Deposit      — First Calloway Trust, where Victoria Lang keeps her insurance in box 4410.
//   Act Three· Probable Cause    — Chief Brandt's yacht, his gala, and the ledger of every cop who was paid to stand down.
// The planner is Miriam Vale, who built two of the three doors. The crew is picked on the board: skill costs a cut.
// Every spoken line is written as an upper-case speaker id followed by the text, both plain string literals.
import { G } from '../g.js';
import * as M from '../world/map.js';
import { POI } from '../world/map.js';
import { dist2, rand, clamp } from '../util.js';
import { sting, animOr } from './missions.js';
import { LOOK, cast as castStory, look as lookStory, at, face, inside, gangCar, pace, deploy, chase, arriveAndDeploy, scriptedCops, escort, roadNear, beat, stealth, waves, scriptedHeli, flipCar, exterior, viewfinder, viewfinderCount, autopilot, stash, walkOff, torch } from './storykit.js';
import { HX } from './interiors_heist.js';
import { defineSide } from './story_side.js';

// ====================================================================== the new faces
// same shape as LOOK in storykit.js, with the optional detail fields the character rig understands
export const XLOOK = {
  vale: { skin: 0xf0d0b4, hair: 0xd8d4cc, shirt: 0x2a3440, jacket: 0x5a4a3a, pants: 0x2a2a30, shoes: 0x1c1410, sleeves: true, female: true, longHair: false, height: 0.95, bulk: 0.96, hat: 0, hairStyle: 'bun', glasses: 'clear', jacketStyle: 'cardigan', age: 1, lips: 0x8a4a4a, eyes: 0x5a6a7a, top: 'shirt', watch: 0xc8c8c8 },
  lucia: { skin: 0xc68a5c, hair: 0x1c1410, shirt: 0xe8e8e8, jacket: 0x1c2a4a, pants: 0x1c1c22, shoes: 0x101010, sleeves: true, female: true, longHair: true, height: 0.98, bulk: 0.97, hat: 0, hairStyle: 'ponytail', jacketStyle: 'bomber', eyes: 0x3a2414, lips: 0x8a3a3a, gloves: 0x101012 },
  wes: { skin: 0xf0c8a0, hair: 0xc8a060, shirt: 0xf0c828, jacket: 0, pants: 0x4a5a7a, shoes: 0xe8e8e8, sleeves: false, female: false, height: 0.97, bulk: 0.86, hat: 0xc83a32, hatStyle: 'cap', hairStyle: 'curly', eyes: 0x4a6a8a, pack: 0x2a2a30 },
  hollis: { skin: 0x5a3620, hair: 0x2a2a2a, shirt: 0x3a4a3a, jacket: 0x4a4a3a, pants: 0x2a2e2a, shoes: 0x1c1410, sleeves: true, female: false, height: 1.08, bulk: 1.34, hat: 0, hairStyle: 'buzz', beard: 'full', jacketStyle: 'jacket', boots: true, eyes: 0x2a1a10, age: 1, glasses: 'clear' },
  rudy: { skin: 0xd09a6c, hair: 0x101010, shirt: 0xf0f0f0, jacket: 0x8a1c2a, pants: 0x1c1c22, shoes: 0xf0f0f0, sleeves: true, female: false, height: 1.0, bulk: 1.08, hat: 0, hairStyle: 'slick', beard: 'goatee', jacketStyle: 'bomber', chain: 0xd8b040, watch: 0xd8b040, glasses: 'shades', eyes: 0x3a2414 },
  neil: { skin: 0xf4d4b8, hair: 0x8a6a4a, shirt: 0xd8d0c0, jacket: 0x6a6a5a, pants: 0x5a5040, shoes: 0x3a2a1a, sleeves: true, female: false, height: 1.0, bulk: 1.12, hat: 0, hairStyle: 'balding', beard: 'stubble', jacketStyle: 'jacket', glasses: 'clear', belly: 0.7, tie: true, tieColor: 0x5a2a2a, eyes: 0x5a6a4a },
  fisk: { skin: 0xf4d4b8, hair: 0x2a2018, shirt: 0xf0f0f0, jacket: 0x16161a, pants: 0x16161a, shoes: 0x101010, sleeves: true, female: false, height: 1.03, bulk: 0.88, hat: 0, hairStyle: 'slick', jacketStyle: 'suit', tie: true, tieColor: 0x101014, watch: 0xd8d8d8, glasses: 'clear', eyes: 0x5a7a9a },
  pip: { skin: 0xe0ac80, hair: 0xc83a32, shirt: 0xf0f0f0, jacket: 0x101014, pants: 0x101014, shoes: 0x101010, sleeves: true, female: true, longHair: true, height: 0.93, bulk: 0.88, hat: 0, hairStyle: 'bun', jacketStyle: 'suit', tie: true, tieColor: 0x101014, eyes: 0x4a6a5a, lips: 0x9a3a3a },
  corvane: { skin: 0xe0ac80, hair: 0x2a2018, shirt: 0x5a6470, jacket: 0, pants: 0x1c2230, shoes: 0x101010, sleeves: true, female: false, height: 1.02, bulk: 1.14, hat: 0x2a3440, hatStyle: 'police', hairStyle: 'buzz', badge: true, belt: 0x101012, duty: true, tucked: true, top: 'shirt', boots: true },
};
const XNAMES = { vale: 'Vale', lucia: 'Lucia', wes: 'Wes', hollis: 'Hollis', rudy: 'Rudy', neil: 'Neil', fisk: 'Fisk', pip: 'Pip', corvane: 'Guard' };
// spawn one of ours, or one of the established cast
export const xlook = (id) => (XLOOK[id] ? { ...XLOOK[id] } : lookStory(id));
export const xcast = (m, id, x, z, yaw = 0, o = {}) => XLOOK[id] ? m.ped({ x, z, yaw, look: xlook(id), name: XNAMES[id], invincible: true, ...o }) : castStory(m, id, x, z, yaw, o);
// a Corvane guard's uniform on a random face
const guardLook = () => { const l = { ...XLOOK.corvane }; l.skin = [0xe0ac80, 0x7a4a2c, 0xc68a5c, 0xf0c8a0, 0x5a3620][Math.floor(Math.random() * 5)]; l.beard = Math.random() < 0.4 ? 'stubble' : 0; return l; };

// ====================================================================== places
// a door on a city block, in the same shape as a POI (door, front, park, street, dir, faceYaw)
export function place(id, name, bi, bj, side, off = 0) {
  const b = M.blockAt(bi, bj), S = M.SIDEWALK, cx = (b.x0 + b.x1) / 2 + off, cz = (b.z0 + b.z1) / 2 + off;
  const dir = { S: { x: 0, z: 1 }, N: { x: 0, z: -1 }, E: { x: 1, z: 0 }, W: { x: -1, z: 0 } }[side];
  const door = side === 'S' ? { x: cx, z: b.z1 - S } : side === 'N' ? { x: cx, z: b.z0 + S } : side === 'E' ? { x: b.x1 - S, z: cz } : { x: b.x0 + S, z: cz };
  const half = side === 'S' ? M.hHalf(bj + 1) : side === 'N' ? M.hHalf(bj) : side === 'E' ? M.vHalf(bi + 1) : M.vHalf(bi);
  return { id, name, door, dir, kind: null, block: b,
    front: { x: door.x + dir.x * 1.6, z: door.z + dir.z * 1.6 }, park: { x: door.x + dir.x * (S + 1.3), z: door.z + dir.z * (S + 1.3) },
    parkYaw: side === 'S' ? -Math.PI / 2 : side === 'N' ? Math.PI / 2 : side === 'E' ? 0 : Math.PI,
    street: { x: door.x + dir.x * (S + half), z: door.z + dir.z * (S + half) }, faceYaw: Math.atan2(dir.x, dir.z) };
}
export const HIDEOUT = place('starlite', 'STARLITE LANES', 5, 11, 'N');
export const DEPOT = place('corvane', 'CORVANE ARMORED', 15, 12, 'E');
export const BANK = place('calloway', 'FIRST CALLOWAY TRUST', 7, 7, 'S');
export const PIER_END = { id: 'pierEnd', name: 'AZURE PIER', door: { x: -213, z: 922 }, dir: { x: 0, z: 1 }, front: { x: -213, z: 923.6 }, park: { x: 20, z: 954 }, parkYaw: 0, street: { x: 20, z: 950 }, faceYaw: 0, kind: null };

// ====================================================================== shared tools for the jobs (story_side.js uses them too)
const ui = () => (typeof document !== 'undefined' && (document.getElementById('ui') || document.body)) || null;
// the take, split on screen: rows of [name, share, dollars]; the last row is yours
export function payoutCard(m, title, take, rows) {
  const host = ui(); if (!host) return { remove() {} };
  const el = document.createElement('div');
  el.style.cssText = 'position:absolute;right:5vw;top:16vh;min-width:310px;max-width:42vw;padding:16px 22px 14px;background:rgba(8,10,14,.84);border-left:3px solid #ffd23d;font-family:var(--body,Rajdhani,Arial,sans-serif);color:#e8e8e8;z-index:6;pointer-events:none;opacity:0;transform:translateX(12px);transition:opacity .45s,transform .45s';
  const money = (n) => '$' + Math.round(n).toLocaleString();
  let h = `<div style="font-weight:700;font-size:12px;letter-spacing:4px;color:#ffd23d">${title}</div><div style="font-size:30px;font-weight:700;margin:2px 0 10px">${money(take)}</div>`;
  rows.forEach((r, i) => { const last = i === rows.length - 1; h += `<div style="display:flex;justify-content:space-between;gap:18px;font-size:${last ? 19 : 15}px;padding:${last ? '8px 0 0' : '2px 0'};${last ? 'border-top:1px solid rgba(255,255,255,.2);margin-top:6px;color:#9fe38a;font-weight:700' : ''};opacity:0;transition:opacity .3s ${0.5 + i * 0.35}s" class="pr"><span>${r[0]}${r[1] != null ? ` <i style="opacity:.6;font-style:normal">${r[1]}%</i>` : ''}</span><b>${money(r[2])}</b></div>`; });
  el.innerHTML = h; host.appendChild(el);
  requestAnimationFrame(() => { el.style.opacity = 1; el.style.transform = 'none'; for (const p of el.querySelectorAll('.pr')) p.style.opacity = 1; });
  if (G.audio) { let k = 0; const tick = () => { if (k++ < rows.length && el.isConnected) { G.audio.play('register', 0.25); setTimeout(tick, 350); } }; setTimeout(tick, 500); }
  const card = { remove() { el.style.opacity = 0; setTimeout(() => el.remove(), 500); } };
  m.onCleanup(() => el.remove());
  return card;
}
// Reach a place: a blip and the GPS route, no glowing circle. The arrival is caught by an invisible trigger, and the
// caller follows it with a scene or the next beat of play. o: { r, text, vehicle, anyVehicle, onFoot, stop, name, type, as }
// (`as` says what kind of arrival it is — 'arrive' | 'door' | 'item' | 'meet' | 'spot' — for the objective system)
export async function reach(m, pos, o = {}) {
  const P = m.P, r = o.r || 4;
  if (o.text) m.objective(o.text);
  const b = m.blip({ x: pos.x, z: pos.z }, o.type || 'dest', o.name || '', true);
  const mk = m.marker({ x: pos.x, z: pos.z, y: pos.y, r, style: 'hidden', as: o.as || 'arrive', inVehicle: o.onFoot ? false : true });
  await m.until(() => {
    if (o.vehicle && o.text) m.backIn(o.vehicle, o.text);
    if (dist2(P.x, P.z, pos.x, pos.z) > r + (P.inVehicle ? 1.5 : 0)) return false;
    if (o.vehicle && P.vehicle !== o.vehicle) return false;
    if (o.anyVehicle && !P.inVehicle) return false;
    if (o.onFoot && P.inVehicle) return false;
    if (o.stop && P.inVehicle && P.vehicle.speed > 3) return false;
    return true;
  });
  m.backOff(); m.unblip(b); m.unmarker(mk);
}
// a one-off line of in-world text under the objective (signs, readouts)
export const flash = (title, text, color = '#ffd23d', dur = 3) => G.hud.toast(title, text, color, dur);
// a brief look at something through a long lens, with the shutter: for casing jobs
export async function snap(m, at0, target, o = {}) {
  m.cine(true); m.mood(o.mood || null);
  const lens = { x: at0.x, y: (at0.y ?? M.groundHeight(at0.x, at0.z)) + 1.55, z: at0.z };
  viewfinder(true, o.label || 'REC'); viewfinderCount(o.count ?? 24);
  m.shot(lens, target, { fov: o.fov || 16, fov1: (o.fov || 16) * 0.82, toLook: o.toLook || null, dur: o.dur || 5, sway: 1.0, light: null, focus: Math.hypot(target.x - lens.x, target.z - lens.z) });
  await m.wait(o.pre ?? 0.8);
  if (o.fn) await o.fn();
  for (let i = 0; i < (o.n || 2); i++) { if (G.audio) G.audio.play('camera', 0.8); G.hud.fadeNow(0.55); G.hud.fade(0, 0.25); viewfinderCount((o.count ?? 24) - i - 1); await m.wait(0.5); }
  viewfinder(false); m.cine(false); m.mood(null); m.skipTalk = false;
}
// play an in-mission cutscene (beat) and reset the skip flag afterwards, so lines spoken later are not swallowed
export async function scene(m, fn, o) { await beat(m, fn, o); m.skipTalk = false; }
// a little per-frame driver for the moving parts of a set (doors, alarm beacons)
function ticker(m, fn) { m.onLate((dt) => { try { fn(dt); } catch (e) { console.error(e); } }); }
// animate a vault door open over `dur` seconds (resolves when done)
async function swing(m, D, dur = 4, sound = true) {
  if (!D) return; D.show(true); let t = 0;
  if (sound && G.audio) { G.audio.play('door', 1); G.audio.play('thud', 0.8); }
  await m.until(() => { t += G.dt * (G.timeScale ?? 1); D.spin(t * 2.4); D.set(t / dur); return t >= dur || m.skipTalk; });
  D.set(1);
}
// the crew card data
export const CREW = {
  lucia: { id: 'lucia', role: 'driver', name: 'Lucia Ferro', cut: 12, pro: true, card: ['Paramedic, 11 years', 'Fired for her times'], photo: '#3a5a7a', hint: 'Never late, never early. Knows the scanner codes.' },
  wes: { id: 'wes', role: 'driver', name: 'Wes Pike', cut: 4, pro: false, card: ['Drives for Hitch', '4.9 stars'], photo: '#8a7a3a', hint: 'Has a car. Has a rating. Has never been shot at.' },
  dutch: { id: 'dutch', role: 'driver', name: 'Dutch Rennick', cut: 6, pro: true, card: ['Ridgeline champion', 'Owes you one'], photo: '#8a4a2a', hint: 'Three-time rally champion. Cheap, because he owes you.' },
  hollis: { id: 'hollis', role: 'gunman', name: 'Hollis Grant', cut: 14, pro: true, card: ['Army armourer, 20 yrs', 'Reads poetry'], photo: '#3a4a3a', hint: 'Steady, armoured, never fires first.' },
  rudy: { id: 'rudy', role: 'gunman', name: 'Rudy Calvo', cut: 5, pro: false, card: ['Cousin of Benny', 'Owns a gun'], photo: '#8a2a3a', hint: 'Enthusiastic. Has seen a lot of films.' },
  izzy: { id: 'izzy', role: 'hacker', name: '"No Names"', cut: 13, pro: true, card: ['Friend of Jax', 'Works remote'], photo: '#4a3a6a', hint: 'Long camera loops, clean doors. Never shows her face.' },
  neil: { id: 'neil', role: 'hacker', name: 'Neil Fairbanks', cut: 4, pro: false, card: ['City Hall IT, 9 yrs', 'Very confident'], photo: '#6a6a4a', hint: 'Short windows. Has seen this firmware before. Twice.' },
};
const VALE_CUT = 15;
// pick one of each role on the board. Each role gets the planner's question and the picked member's answer.
// reacts: { lucia: [[NAME, text], ...], ... } — literal lines written by the caller, so the voice script finds them
async function pickCrew(m, S, job, reacts) {
  const roles = [['driver', 'THE DRIVER'], ['gunman', 'THE GUNMAN'], ['hacker', 'THE HACKER']], pick = {};
  for (const [role, title] of roles) {
    const ids = Object.keys(CREW).filter((k) => CREW[k].role === role && (k !== 'dutch' || S.flags.dutchCrew));
    const c = await m.choice(title, ids.map((k) => ({ label: `${CREW[k].name} — ${CREW[k].cut}% of the take`, hint: CREW[k].hint })));
    pick[role] = ids[c] || ids[0];
    redraw(job, S, pick);
    const lines = reacts[pick[role]] || []; for (const L of lines) await m.d(L[0], L[1], L[2] || {});
  }
  return pick;
}
// the cork board for a job, with the picks circled and the others crossed out
function redraw(job, S, pick = {}, extra = {}) {
  const B = HX.board; if (!B) return;
  const J = JOBS[job], cards = [{ title: J.target, lines: J.lines, x: 40, y: 140, w: 210, h: 160, photo: J.photo, tag: J.tag }];
  const col = { driver: 300, gunman: 480, hacker: 660 }, n = { driver: 0, gunman: 0, hacker: 0 };
  for (const k of Object.keys(CREW)) {
    const c = CREW[k]; if (k === 'dutch' && !S.flags.dutchCrew) continue;
    const i = n[c.role]++;
    cards.push({ title: c.name, lines: c.card.concat([`${c.cut}% of the take`]), x: i === 2 ? 840 : col[c.role], y: i === 2 ? 130 : 130 + i * 122, w: 160, h: 112, photo: c.photo, role: c.role, tag: c.role.toUpperCase(), pick: pick[c.role] === k, cross: !!pick[c.role] && pick[c.role] !== k });
  }
  if (extra.photos) extra.photos.forEach((ph, i) => cards.push({ title: ph, lines: [], x: 40 + i * 74, y: 330, w: 70, h: 56, photo: '#2a2c30' }));
  const strings = []; cards.forEach((q, i) => { if (q.pick) strings.push([0, i]); });
  B.draw({ title: J.title, sub: extra.sub || J.sub, notes: extra.notes || J.notes, cards, strings });
}
// what each job looks like on the board
const JOBS = {
  h1: { title: 'THE COUNTING HOUSE', sub: 'Corvane Armored · Depot 4 · Ironside', target: 'CORVANE DEPOT 4', lines: ['Count: Thursdays 2:10 AM', 'Door: Halberd 14-inch', '(mine)'], photo: '#5a6470', tag: 'TARGET', notes: ['11 minutes', 'NO HEROES', 'Danny asked about the manifests'] },
  h2: { title: 'SAFE DEPOSIT', sub: 'First Calloway Trust · Crown District', target: 'BOX 4410', lines: ['Holder: Lang (via Fenwick Ltd.)', 'Door: Halberd Royal', '(also mine)'], photo: '#8a7a4a', tag: 'TARGET', notes: ['Fisk visits Fridays', 'Steam tunnel from Crown Ave', 'Time lock: 9 PM to 7 AM'] },
  h3: { title: 'PROBABLE CAUSE', sub: 'The Chief\'s yacht · Azure Pier', target: 'THE STATEROOM SAFE', lines: ['Benevolent gala, 9 PM', 'Brandt gets seasick', 'She never leaves the pier'], photo: '#1c2a4a', tag: 'TARGET', notes: ['The stand-down list', 'Pier lights: OURS', '200 guests, 40 badges'] },
};
// the take: what is left for Vincent after Vale and the crew
function split(take, pick) {
  const rows = [['Miriam Vale', VALE_CUT, take * VALE_CUT / 100]]; let mine = take * (1 - VALE_CUT / 100);
  for (const role of ['driver', 'gunman', 'hacker']) { const c = CREW[pick[role]]; if (!c) continue; if (pick.lost && pick.lost[role]) continue; rows.push([c.name, c.cut, take * c.cut / 100]); mine -= take * c.cut / 100; }
  rows.push(['Vincent Cross', null, mine]);
  return { rows, mine: Math.round(mine) };
}
// a looping strobe for a set's alarm while `on()` is true
function alarmLoop(m, set, on) { ticker(m, (dt) => HX.alarmTick(set, !!on(), dt)); m.onCleanup(() => HX.alarmOff(set)); }
// the crew, rendered as allies that follow and fight
function crewAlly(m, id, x, z, weapon, pro) { const a = m.ally(x, z, 'civ', weapon, { look: xlook(id), name: XNAMES[id], health: pro ? 650 : 220, accuracy: pro ? 0.6 : 0.3 }); a.invincible = false; return a; }
// allies pick fights with whoever is closest and hostile, then come back to heel
function allyBrain(m, allies, range = 40) {
  return m.failIf(() => { for (const a of allies) { if (!a || a.dead || a.removed || a.vehicle) continue; if (a.state !== 'attack') { let t = null, bd = range; for (const p of G.peds.list) { if (!p.hostile || p.dead || p.faction === 'ally' || p.removed) continue; const d = dist2(p.x, p.z, a.x, a.z); if (d < bd) { bd = d; t = p; } } if (t) a.attack(t); else if (a.state !== 'follow') a.follow(3.4); } } return false; }, '');
}
const yaw = (dx, dz) => Math.atan2(dx, dz);
void rand; void clamp; void animOr; void deploy; void escort; void flipCar; void autopilot; void roadNear; void exterior; void sting; void face; void stealth; void waves; void scriptedHeli; void chase; void gangCar; void arriveAndDeploy; void scriptedCops; void inside; void yaw; void POI;

// ====================================================================== the spine: where the jobs sit in the story
// Each score has to be done before the story moves on past it; the setups before the score.
const GATE = { papertrail: 'countinghouse', glasstower: 'deposit', honor: 'probablecause' };
const LEADS = [
  ['casing', 'A woman called Miriam Vale says Danny came to see her. Starlite Lanes, Midtown. <b>[V]</b>'],
  ['armour', 'Vale wants a Corvane truck. Theirs, not a copy. <b>[V]</b>'],
  ['countinghouse', 'The crew is on the board at Starlite Lanes. Thursday, two a.m. <b>[V]</b>'],
  ['insideman', 'Vale has a box she wants opened. Starlite Lanes. <b>[V]</b>'],
  ['hotwork', 'Vale needs a drill the size of a truck. <b>[V]</b>'],
  ['deposit', 'First Calloway Trust. Box 4410. The crew is waiting. <b>[V]</b>'],
  ['guestlist', 'Vale is still at the bowling alley. She has heard about Rosa. <b>[V]</b>'],
  ['tidewater', 'The pier lights at Azure Beach need to go out on cue. <b>[V]</b>'],
  ['probablecause', 'The Chief\'s gala, aboard Probable Cause. Black tie. <b>[V]</b>'],
  // side stories (story_side.js)
  ['sw_retread', 'Side story: a rally champion called Dutch Rennick needs a driver. Rennick Tire & Lube, Eastbrook. <b>[D]</b>'],
  ['sw_slips', 'Side story: Dutch has bet his shop on you. Again. <b>[D]</b>'],
  ['sw_repo', 'Side story: Dutch wants his old car back from Lyle Whitcombe\'s garage. <b>[D]</b>'],
  ['sw_final', 'Side story: the last Ridgeline Invitational, at dawn. <b>[D]</b>'],
  ['lt_source', 'Side story: a podcaster called Dez Moreau has a source and no nerve. Narrows 88.3. <b>[Z]</b>'],
  ['lt_chain', 'Side story: the police took the source\'s boxes. Dez is panicking. <b>[Z]</b>'],
  ['lt_drop', 'Side story: Dez wants a photograph of a bag changing hands. <b>[Z]</b>'],
  ['lt_live', 'Side story: Dez is going live from the roof of Narrows 88.3. <b>[Z]</b>'],
];
function installHooks(S) {
  const base = { available: S.available.bind(S), nextLead: S.nextLead.bind(S), recap: S.recap.bind(S), after: S.after.bind(S) };
  S.available = (id) => { if (GATE[id] && !S.done.has(GATE[id])) return false; return base.available(id); };
  S.nextLead = () => {
    const b = base.nextLead(), mine = LEADS.filter(([id]) => S.available(id)).map(([, t]) => t);
    if (!mine.length) return b;
    return /city is yours/.test(b) ? mine.join('<br>') : b + '<br>' + mine.join('<br>');
  };
  S.recap = () => {
    const r = base.recap(), h = (x) => S.done.has(x), f = S.flags, put = (after, text) => { const i = r.findIndex((q) => typeof q === 'string' && q.includes(after)); if (i >= 0) r.splice(i + 1, 0, text); else r.push(text); };
    if (h('countinghouse')) put('Harborline', `Danny had asked Miriam Vale, who built the vault at Corvane Armored, how to open it. Vincent and her crew ${f.h1 && f.h1.approach === 'loud' ? 'blew the door' : 'walked in as the two a.m. pickup'} and came out with the cash and the manifests: Meridian money, delivered every Thursday to Club Elysium, countersigned D. Cross.`);
    if (h('deposit')) put('Halloran', `From box 4410 at the First Calloway Trust, Vincent took Victoria Lang's insurance: files on half the city, and the original note on Cross Auto. ${f.h2 && f.h2.betrayed ? 'Deke was waiting at the switch. Saint wanted the box too.' : 'Saint\'s men were waiting at the switch, and waited in vain.'}`);
    if (h('probablecause')) put('diner', 'At Chief Brandt\'s gala aboard Probable Cause, Vincent opened the stateroom safe. Brandt\'s ledger names every officer paid to stand down the night Rosa\'s was shot up.');
    return r;
  };
  S.after = (id) => { base.after(id); afterHeist(S, id); };
  // some jobs start with a phone call while you drive: wrap the story's ambient tick once the Story has set it up
  Promise.resolve().then(() => {
    const amb = G.missions.ambient; let t = 6, lastEnd = -1e9, wasBusy = false;
    G.missions.ambient = (dt) => {
      if (amb) amb(dt);
      if (G.missions.busy) { wasBusy = true; return; } if (wasBusy) { wasBusy = false; lastEnd = G.time; }
      t -= dt; if (t > 0) return; t = 2;
      if (G.mode !== 'play' || G.paused || G.missions.talking || S.pending.length || G.time - lastEnd < 40) return;
      const P = G.player; if (!P.inVehicle || P.vehicle.speed < 7) return;
      for (const id of PHONE_STARTS) if (S.available(id) && !(S.flags.rang || {})[id]) { (S.flags.rang || (S.flags.rang = {}))[id] = true; G.missions.start(id, { byPhone: true }); break; }
    };
  });
}
// jobs that ring you instead of waiting for you to walk up (each once; afterwards the giver is there as usual)
export const PHONE_STARTS = ['armour', 'tidewater', 'sw_slips', 'lt_chain'];
function afterHeist(S, id) {
  switch (id) {
    case 'borrowed':
      S.call('VALE', [['VALE', 'Mister Cross. My name is Miriam Vale. Your brother came to see me in February, about a door I built.'], ['VINCENT', 'Which door?'], ['VALE', 'One he couldn\'t open. I told him so, rather rudely. I would like to apologise to someone in your family.'], ['VALE', 'Starlite Lanes, in Midtown. It looks closed. It is. Knock twice.']], 48, 'Your brother came to see me about a door I built. Starlite Lanes, Midtown. — M. Vale');
      break;
    case 'casing': S.text('Vale', 'Your photographs are adequate. That is a compliment. I have only ever said it to one surveyor, and I married him. — M.V.', 9); break;
    case 'armour': S.text('Jax', 'that tracker is on the 41 bus. it is going to calloway island and back ALL NIGHT. those cops are going to see so much of the airport', 10); break;
    case 'countinghouse': S.text('Vale', 'I have bought orthopaedic shoes. They are hideous and I love them. Do not call for a while. — M.V.', 30); break;
    case 'halloran': S.call('VALE', [['VALE', 'Mister Cross. I hear you raced a child over the Halloran.'], ['VINCENT', 'He raced me.'], ['VALE', 'There is a box at the First Calloway Trust that belongs to Victoria Lang. I built the door it sits behind. I have been thinking about that door for twenty-eight years.'], ['VINCENT', 'What\'s in the box?'], ['VALE', 'Everything she uses to keep this city polite. Come to the lanes.']], 40, 'There is a box at the First Calloway Trust. Come to the lanes. — M.V.'); break;
    case 'insideman': S.text('Vale', 'The clone works. Mister Fisk will spend his weekend wondering why his phone is warm. — M.V.', 9); break;
    case 'deposit': S.text('Vale', 'I opened my own door tonight. I cried in the van. If anyone mentions it, I will open them too. — M.V.', 30); break;
    case 'ashes': S.call('VALE', [['VALE', 'I heard about the diner. I\'m sorry. I don\'t say that to people. I\'m saying it.'], ['VALE', 'The night it happened, every patrol car in the Narrows was told to stand down. Somebody wrote those orders down. Chief Brandt writes everything down.'], ['VINCENT', 'Where?'], ['VALE', 'In a safe I did not build, on a boat that never leaves the pier. Come and see me when you can stand to.']], 60, 'Brandt writes everything down. Come and see me. — M.V.'); break;
    case 'probablecause': S.text('Elena', 'Brandt\'s ledger is on my desk. Forty-one names. I recognise nine of them from the Christmas toy drive. I may never sleep again.', 30); break;
    default: break;
  }
}

export function defineHeists(S) {
  for (const k of Object.keys(XLOOK)) if (!LOOK[k] && k !== 'corvane') LOOK[k] = XLOOK[k]; // so look('vale') works for the giver system too
  installHooks(S);
  defineCountingHouse(S);
  defineSafeDeposit(S);
  defineProbableCause(S);
  defineSide(S);
}
const VALE_GIVER = { poi: HIDEOUT, glyph: 'V', color: 0xe8c070, who: 'Vale', fwd: 2.6, side: -1.5, look: 'vale' };
// the giver as a person: what she is doing when you walk up, and what she says first (read by the giver system)
const valeAt = (scene, greet, o = {}) => ({ ...VALE_GIVER, scene, greet, ...o });
const backToLanes = () => { const p = at(HIDEOUT, 4); G.player.teleport(p.x, p.z, HIDEOUT.faceYaw + Math.PI); };
// an insert on the cork board itself while Vale talks through the plan: a slow push across the cards and the string
const boardShot = (m) => () => { const B = HX.board; if (!B || !B.m) return; const p = B.m.position; m.shot({ x: p.x - 1.3, y: 1.7, z: p.z + 2.7 }, { x: p.x - 0.5, y: 1.95, z: p.z }, { to: { x: p.x - 0.95, y: 1.82, z: p.z + 1.95 }, toLook: { x: p.x + 0.3, y: 1.95, z: p.z }, dur: 9, fov: 38, sway: 0.25, light: null, focus: 2.4, kind: 'insert' }); };
// stage Vale at her board, and put Vincent in front of it
function atBoard(m, X, Z, o = {}) {
  const vale = xcast(m, 'vale', X + 18.8, Z + 2.5, 0, { anim: animOr('arms', 'idle') });
  if (!o.noPlayer) m.put(m.P, X + 17.4, Z + 7.9, Math.PI);
  return vale;
}
// the switch: drive the hot vehicle to the clean car; the driver you picked decides how that goes. Returns the clean car.
async function theSwitch(m, pick, hot, near, o = {}) {
  const P = m.P, proD = CREW[pick.driver].pro, sw = roadNear(near.x + (o.ax || -420), near.z + (o.az || 60)), sw2 = roadNear(near.x + (o.bx || -760), near.z + (o.bz || 340));
  const at0 = proD ? sw : sw2;
  m.objective(proD ? `Get to the <b>switch car</b>. ${CREW[pick.driver].name.split(' ')[0]} is waiting.` : 'Get to the <b>switch car</b>. Wes is waiting. Probably.');
  if (!proD && o.wesLine) m.later(12, () => m.banter(o.wesLine));
  const b = m.blip(at0, 'dest', 'Switch car', true), mk = m.marker({ x: at0.x, z: at0.z, r: 8, style: 'hidden', as: 'meet', inVehicle: 'only' });
  await m.until(() => dist2(P.x, P.z, at0.x, at0.z) < 10 && P.inVehicle && P.vehicle.speed < 5);
  m.unblip(b); m.unmarker(mk);
  const cur = P.vehicle, clean = m.vehicle(o.cleanType || 'calder', at0.x + 4, at0.z + 4, cur.yaw, { color: 0x2a4a7a, parked: false });
  const dr = xcast(m, pick.driver, clean.x - 2, clean.z, 0);
  await scene(m, async () => {
    P.leaveVehicle(true); m.put(P, clean.x - 1.4, clean.z - 1.8); face(P, dr); face(dr, P);
    for (const a of o.crew || []) if (a && !a.dead && a.vehicle) a.leaveVehicle(1);
    m.frame('two', dr, P, { dur: 8 });
    await o.lines(dr);
  }, { stop: true });
  // a good driver takes the hot car away with its lights on and the heat follows her; a cheap one, you burn it where it stands
  if (proD) { dr.enterVehicle(cur, 0); autopilot(m, cur, { to: roadNear(cur.x + 600, cur.z + 600), speed: 24 }); G.police.setLevel(Math.min(G.police.level, 1)); m.later(30, () => { if (!cur.removed) G.vehicles.removeVehicle(cur); if (!dr.removed) G.peds.remove(dr); }); }
  else dr.enterVehicle(clean, 2);
  P.enterVehicle(clean, true); let seat = 1; for (const a of o.crew || []) if (a && !a.dead && !a.removed) a.enterVehicle(clean, seat++ === 2 && !proD ? 3 : seat - 1);
  m.fails.length = 0; m.failIf(() => clean.dead || clean.exploded, 'The switch car was wrecked.');
  if (!proD) torch(m, cur);
  return clean;
}

// ====================================================================== ACT ONE · THE COUNTING HOUSE
function defineCountingHouse(S) {
  const add = (def, o) => S.addMission(def, o);

  // ---------------------------------------------------------------- setup 1 · MEASURE TWICE
  add({ id: 'casing', title: 'Measure Twice', sub: 'Ironside', act: 'Act One', passNote: 'Vale has her photographs. Now she wants a truck.',
    onPass: () => S.after('casing'), restart: backToLanes,
    async run(m) {
      const P = m.P, dp = DEPOT;
      m.onCleanup(() => viewfinder(false));
      if (m.before(1)) {
        G.sky.setTime(22.6);
        await exterior(m, HIDEOUT, ['Midtown', 'Starlite Lanes · closed since 2019'], { r: 24, h: 9, mood: 'night' });
        await inside(m, 'hideout', HIDEOUT, async (I, X, Z) => {
          redraw('h1', S, {}, { sub: 'Corvane Armored · Depot 4', notes: ['Ask about the manifests', 'Who signs?'] });
          const vale = atBoard(m, X, Z, { noPlayer: true });
          m.put(P, X + 12.8, Z + 15.6, Math.PI * 0.85);
          m.shot({ x: X + 23.4, y: 2.6, z: Z + 15.2 }, { x: X + 16, y: 1.4, z: Z + 6 }, { to: { x: X + 21.6, y: 2.0, z: Z + 12.6 }, dur: 9, fov: 44, sway: 0.3, light: vale });
          await m.fade(0, 0.6);
          const w = m.walk(P, X + 17.2, Z + 7.6, { timeout: 9 });
          m.stage({ VINCENT: P, VALE: vale }, { face: false, noMaster: true });
          await m.d('VALE', 'Not on the lanes. They were refinished in nineteen eighty-eight, and they are the last thing in this city anybody did properly.', { shot: 'hold', gest: '' });
          await w; face(P, vale); face(vale, P);
          await m.d('VALE', 'Your brother said you would be shorter.', { shot: 'cu' });
          await m.d('VINCENT', 'That\'s a new one.', { shot: 'cu' });
          await m.d('VALE', 'He sat at that table in February with a folder and a very bad cold, and asked me how to get into the Corvane Armored depot in Ironside.', { shot: 'ots', gest: 'point' });
          await m.d('VINCENT', 'What did you tell him?', { shot: 'cu' });
          await m.d('VALE', 'That he couldn\'t. I built that vault in two thousand and nine. Fourteen-inch door, a relocker I am still vain about, and a time lock that opens for the Thursday count and nothing else.', { shot: 'cu' });
          await m.d('VINCENT', 'And now you\'ve changed your mind.', { shot: 'ots' });
          await m.d('VALE', 'Now Meridian owns Corvane, your brother is missing, and I have had six weeks to regret my tone.', { shot: 'cu', expr: 'sad' });
          await m.d('VINCENT', 'What was in the folder?', { shot: 'cu' });
          await m.d('VALE', 'Manifests. Every Thursday a pallet of cash goes through that door and nobody declares it. He wanted to know who signs for it.', { shot: 'two' });
          await m.d('VINCENT', 'And what do you want?', { shot: 'cu' });
          await m.d('VALE', 'They bought my pension fund with that money and lost it in a weekend. I\'m sixty-three, I have a hip, and I would like it back with interest.', { shot: 'cu', gest: 'shrug' });
          await m.d('VALE', 'Before anyone steals anything, I need eyes on the place. The gate camera, the guard rota, the bay at the shift change. Photographs. Nothing clever.', { shot: 'ots', do: () => { vale.ch.weapon = 'phone'; } });
          await m.d('VINCENT', 'You don\'t go yourself?', { shot: 'cu' });
          await m.d('VALE', 'I don\'t climb fences, Mister Cross. I draw them.', { shot: 'ecu', gest: '', expr: 'smile', push: 0.1, do: () => { vale.ch.weapon = 'none'; } });
        });
        m.checkpoint(1, 'Starlite Lanes');
      }
      // ---- out to Ironside, with the planner in your ear
      const gate = at(dp, 1.4, 0), g0 = m.enemy(gate.x, gate.z, 'hale', 'pistol', { look: guardLook(), name: 'Guard', hostile: false, guard: false });
      g0.yaw = dp.faceYaw;
      const r0 = at(dp, 2.6, -14), r1 = at(dp, 2.6, -4), g1 = m.enemy(r0.x, r0.z, 'hale', 'smg', { look: guardLook(), name: 'Guard', hostile: false, guard: false });
      if (m.before(2)) {
        m.chatter([4, [['VALE', 'While you drive. Corvane runs twelve guards on nights. Nine are asleep by three. The other three are why I\'m sending you.', { fx: 'phone' }], ['VINCENT', 'You\'ve done this before.'], ['VALE', 'I have watched forty-one break-ins on my doors, on tape. Thirty-nine failed. I took notes on the two that didn\'t.', { fx: 'phone' }], ['VINCENT', 'What happened to the two?'], ['VALE', 'One retired to Portugal. The other went to prison for leaving a thumbprint in a sandwich.', { fx: 'phone' }], ['VINCENT', 'I\'ll skip lunch.']],
          12, [['VALE', 'Your father fixed my van once. Nineteen ninety-six. He found a second fuel tank I had not told him about, and he never mentioned it.', { fx: 'phone' }], ['VINCENT', 'He never mentioned anything.'], ['VALE', 'That is a rare quality. I hope it skipped a generation.', { fx: 'phone' }]]]);
        await reach(m, at(dp, 30, -18), { r: 9, text: 'Drive to the <b>Corvane Armored</b> depot in Ironside.' });
        m.stopChatter();
        m.checkpoint(2, 'Ironside');
      }
      if (P.inVehicle) P.leaveVehicle(true);
      // ---- three photographs, without being seen
      G.sky.setTime(Math.max(G.sky.hour < 12 ? G.sky.hour + 24 : G.sky.hour, 23.2) % 24); G.sky.locked = true;
      const sneak = stealth(m, [{ ped: g0, yaw: dp.faceYaw }, { ped: g1, route: [r0, r1] }], { range: 13, half: 0.58, onSpotted: () => m.radio('GUARD', 'Hey! You! Private property! Don\'t you move!', null) });
      const made = m.failIf(() => sneak.spotted, 'Corvane made you. They\'ll change the rota.');
      m.help('Two guards: one on the gate, one walking the fence. Stay out of their <b>sight cones</b>; the meter fills while they can see you.', 9);
      const lk = at(dp, 0.4, 3);
      const spots = [
        { at: at(dp, 19, -8), look: { x: dp.door.x, y: 4.4, z: dp.door.z }, text: 'Sneak across the street and photograph the <b>gate camera</b>.' },
        { at: at(dp, 4.0, 13), look: { x: lk.x, y: 1.7, z: lk.z }, text: 'Sneak along the wall and photograph the <b>guard rota</b> in the booth window.' },
        { at: at(dp, 19, 17), look: { x: dp.door.x, y: 1.6, z: dp.door.z }, text: 'Sneak up the street and watch the <b>bay at the shift change</b>.' },
      ];
      await reach(m, spots[0].at, { r: 3, text: spots[0].text, onFoot: true, color: 0x7ad0ff });
      await snap(m, spots[0].at, spots[0].look, { count: 24 });
      await reach(m, spots[1].at, { r: 3, text: spots[1].text, onFoot: true, color: 0x7ad0ff });
      await snap(m, spots[1].at, spots[1].look, { count: 21, fn: async () => { await m.say('VINCENT', 'He\'s doing the crossword. In pen.'); } });
      await reach(m, spots[2].at, { r: 3, text: spots[2].text, onFoot: true, color: 0x7ad0ff });
      sneak.stop(); m.clearFail(made);
      // ---- the shift change: a Corvane truck backs in, and a black Warden pulls up behind it
      const tk = m.driven('bastion', dp.street.x + dp.dir.z * 70, dp.street.z - dp.dir.x * 70, dp.parkYaw + Math.PI, { look: guardLook(), kind: 'cop', role: 'story', faction: 'civ', name: 'Corvane', invincible: true }, { color: 0x4a5a6a, lights: true, invincible: true });
      tk.drv.ignoreTraffic = true; tk.drv.setRoute([{ x: dp.park.x, z: dp.park.z }], 8);
      const wd = m.driven('warden', dp.street.x + dp.dir.z * 110, dp.street.z - dp.dir.x * 110, dp.parkYaw + Math.PI, { kind: 'hale', role: 'story', faction: 'civ', name: 'Driver', invincible: true }, { color: 0x101014, invincible: true });
      const wpark = at(dp, 5.6, -9); wd.drv.ignoreTraffic = true; wd.drv.setRoute([{ x: wpark.x, z: wpark.z }], 9);
      const deke = castStory(m, 'deke', wpark.x + 2, wpark.z, dp.faceYaw + Math.PI); deke.enterVehicle(wd.v, 1);
      await scene(m, async () => {
        const lens = { x: spots[2].at.x, y: M.groundHeight(spots[2].at.x, spots[2].at.z) + 1.55, z: spots[2].at.z };
        viewfinder(true, 'REC'); viewfinderCount(18);
        m.shot(lens, { x: tk.v.x, y: 1.4, z: tk.v.z }, { lookEnt: tk.v, lookH: 1.4, fov: 20, dur: 6, sway: 1.0, light: null, focus: 30 });
        await m.until(() => dist2(tk.v.x, tk.v.z, dp.park.x, dp.park.z) < 6 || m.skipTalk, 9);
        tk.drv.halt(99999);
        await m.say('VALE', 'Two-ten on the dot. Corvane are many things. They are not late.', { fx: 'phone' });
        if (G.audio) G.audio.play('camera', 0.8); G.hud.fadeNow(0.5); G.hud.fade(0, 0.25); viewfinderCount(17);
        await m.until(() => dist2(wd.v.x, wd.v.z, wpark.x, wpark.z) < 5 || m.skipTalk, 9);
        wd.drv.halt(99999); deke.leaveVehicle(1); deke.ch.weapon = 'none';
        m.shot(lens, { x: wpark.x, y: 1.5, z: wpark.z }, { lookEnt: deke, lookH: 1.55, fov: 13, fov1: 11, dur: 6, sway: 1.1, light: null, focus: 28 });
        m.walk(deke, gate.x + dp.dir.z * 1.2, gate.z - dp.dir.x * 1.2, { wait: false });
        await m.say('VINCENT', 'Deke.', { dur: 1.6 });
        await m.say('VALE', 'Friend of yours?', { fx: 'phone' });
        if (G.audio) G.audio.play('camera', 0.8); G.hud.fadeNow(0.5); G.hud.fade(0, 0.25); viewfinderCount(16);
        deke.ch.weapon = 'bag';
        await m.say('VINCENT', 'He runs errands for Saint Hale. He\'s not dropping off. He\'s collecting.');
        await m.say('VALE', 'Then we\'re not robbing a counting house, Mister Cross. We\'re robbing a church.', { fx: 'phone' });
        viewfinder(false);
        m.frame('cu', P, null, { dur: 4 });
        await m.say('VINCENT', 'And the deacon just looked this way.');
      }, { mood: 'night' });
      viewfinder(false);
      // ---- made: Hale's men come up the street
      m.walk(deke, wpark.x + 2, wpark.z, { wait: false, then: () => { if (!deke.removed) deke.enterVehicle(wd.v, 1); } });
      m.later(2.5, () => { wd.drv.haltT = 0; wd.drv.driveTo(dp.street.x - dp.dir.z * 400, dp.street.z + dp.dir.x * 400, 18); });
      const u = gangCar(m, 'mesa', dp.street.x - dp.dir.z * 120, dp.street.z + dp.dir.x * 120, dp.parkYaw, 'hale', ['pistol', 'smg', 'pistol']);
      arriveAndDeploy(u, spots[2].at.x - dp.dir.x * 6, spots[2].at.z - dp.dir.z * 6, 22);
      m.later(1.6, () => m.cutaway(u.v, { dur: 2.6 }));
      m.radio('THUG', 'That\'s the wheelman from the garage! Deke wants him!', null);
      m.objective('Hale\'s men saw you. <b>Get out of Ironside</b>, or put them down.');
      await m.until(() => u.crew.every((c) => c.dead || c.removed) || dist2(P.x, P.z, dp.door.x, dp.door.z) > 240);
      await m.loseWanted();
      m.chatter([3, [['VALE', 'You got the bay?', { fx: 'phone' }], ['VINCENT', 'I got the bay. I got a man from Saint Hale\'s club signing for two bags of it.'], ['VALE', 'Bring it to the lanes. I want to see his handwriting.', { fx: 'phone' }]]]);
      await reach(m, at(HIDEOUT, 3), { r: 4, text: 'Take the photographs to <b>Starlite Lanes</b>.' });
      m.stopChatter(); if (P.inVehicle) P.leaveVehicle(true);
      await inside(m, 'hideout', HIDEOUT, async (I, X, Z) => {
        redraw('h1', S, {}, { photos: ['GATE', 'ROTA', 'BAY', 'DEKE'], notes: ['2:10 · door opens for the count', '11 minutes', 'Hale collects?'] });
        const vale = atBoard(m, X, Z);
        m.shot({ x: X + 15.2, y: 1.9, z: Z + 5.8 }, { x: X + 18, y: 1.9, z: Z + 0.6 }, { to: { x: X + 16, y: 1.8, z: Z + 4.6 }, dur: 8, fov: 38, sway: 0.3, light: vale });
        await m.fade(0, 0.6);
        await m.talk({ VINCENT: P, VALE: vale }, [
          ['VALE', 'Two-ten, the truck backs in. The door opens for the count and stays open eleven minutes.', { shot: 'hold', gest: 'point' }],
          ['VINCENT', 'Eleven minutes is a long time.', { shot: 'cu' }],
          ['VALE', 'Eleven minutes is a lifetime, if nobody is shooting. And your Mister Deke signs for two bags on his way past, like a man collecting his dry cleaning.', { shot: 'cu' }],
          ['VALE', 'I built that door for people who were afraid of thieves. It never occurred to me the thieves would have a key.', { shot: 'ecu', gest: '', expr: 'sad' }],
          ['VINCENT', 'What do you need?', { shot: 'cu' }],
          ['VALE', 'A Corvane truck. Theirs. Not a copy. They notice copies.', { shot: 'two' }],
          ['VINCENT', 'You want me to steal an armoured car.', { shot: 'cu' }],
          ['VALE', 'I want you to borrow one convincingly.', { shot: 'cu', expr: 'smile' }],
        ], { face: false });
      });
      m.reward(1200, 40);
    } }, { requires: ['borrowed'], giver: valeAt('smoking under the dead Starlite Lanes sign', [['VALE', 'You found it. Most people walk straight past. That is rather the point.']], { anim: 'smoke', schedule: 'evenings' }) });

  // ---------------------------------------------------------------- setup 2 · IRONCLAD
  add({ id: 'armour', title: 'Ironclad', sub: 'Ironside', act: 'Act One', passNote: 'A Corvane truck with no trackers left in it, behind the bowling alley.',
    onPass: () => S.after('armour'), restart: backToLanes,
    async run(m, opts) {
      const P = m.P, qs = POI.store5, yd = POI.yard, jp = POI.jax;
      if (m.before(1) && opts.byPhone) {
        // she rings while you are driving
        await m.phone('VALE', [['VALE', 'Corvane crews take their dinner at the Quikstop on Foundry at nine. Two go in. One stays with the truck and sings.'], ['VINCENT', 'Sings what?'], ['VALE', 'Whatever the radio tells him. He has no loyalty to a genre.'], ['VALE', 'There are three trackers in a Corvane truck. Your friend at Wrench Works can find two of them.'], ['VINCENT', 'And the third?'], ['VALE', 'I\'ll tell you about the third once you\'re moving. You\'ll listen better.']]);
      } else if (m.before(1)) {
        if (P.inVehicle) P.leaveVehicle(true);
        G.sky.setTime(20.7);
        // Vale round the side of the lanes, by a van with a second fuel tank
        m.cine(true); m.mood('night');
        const v0 = at(HIDEOUT, 1.6, -3.4), vale = xcast(m, 'vale', v0.x, v0.z, HIDEOUT.faceYaw, { anim: 'smoke' });
        const van = m.vehicle('packrat', HIDEOUT.park.x - HIDEOUT.dir.z * 7, HIDEOUT.park.z + HIDEOUT.dir.x * 7, HIDEOUT.parkYaw, { color: 0x6a5a48 }); van.locked = true;
        const sp = at(HIDEOUT, 3.6, -1.2); m.put(P, sp.x, sp.z); face(P, vale); face(vale, P);
        await m.talk({ VINCENT: P, VALE: vale }, [
          ['VALE', 'Corvane crews take their dinner at the Quikstop on Foundry at nine. Two go in. One stays with the truck and sings.', { shot: 'two', anim: 'smoke' }],
          ['VINCENT', 'Sings what?', { shot: 'cu' }],
          ['VALE', 'Whatever the radio tells him. He has no loyalty to a genre.', { shot: 'cu' }],
          ['VALE', 'There are three trackers in a Corvane truck. Your friend at Wrench Works can find two of them.', { shot: 'ots' }],
          ['VINCENT', 'And the third?', { shot: 'cu' }],
          ['VALE', 'I\'ll tell you about the third once you\'re moving. You\'ll listen better.', { shot: 'cu', expr: 'smile', gest: '' }],
        ]);
        m.cine(false); m.mood(null);
      }
      if (m.before(1)) {
        m.chatter([5, [['VINCENT', 'Three trackers.'], ['VINCENT', 'Dad used to say any car can be stolen. The trick is making the owner feel like he lent it to you.']]]);
        await reach(m, at(qs, 24, -10), { r: 10, text: 'Get to the <b>Quikstop on Foundry</b> before nine.', as: 'arrive' });
        m.stopChatter();
        m.checkpoint(1, 'Foundry Street');
      }
      // ---- the truck at the curb, and a man in the cab with opinions about pickles
      let truck = null;
      if (m.before(2)) {
        const tp = qs.park;
        truck = m.vehicle('bastion', tp.x - qs.dir.z * 3, tp.z + qs.dir.x * 3, qs.parkYaw, { color: 0x4a5a6a, lights: true }); truck.locked = true;
        const cab = m.ped({ x: truck.x + 2, z: truck.z, look: guardLook(), kind: 'cop', role: 'story', name: 'Guard', invincible: true }); cab.enterVehicle(truck, 0);
        m.objective('Find the <b>Corvane truck</b> outside the Quikstop.');
        const tb = m.blip(truck, 'dest', 'Corvane truck', true);
        await m.until(() => dist2(P.x, P.z, truck.x, truck.z) < 34);
        m.unblip(tb);
        await scene(m, async () => {
          m.carShot(truck, 'side', { dur: 7, fov: 32 });
          await m.say('GUARD', 'Triple Harbor Stack. No pickles. Dale. Dale, if one pickle touches that bun I am sending it back. I\'m not kidding this time.', { ch: cab.ch, fx: 'phone' });
          cab.leaveVehicle(1); cab.ch.weapon = 'none';
          m.shot({ x: tp.x + qs.dir.x * 12 + qs.dir.z * 6, y: 1.5, z: tp.z + qs.dir.z * 12 - qs.dir.x * 6 }, { x: qs.door.x, y: 1.6, z: qs.door.z }, { lookEnt: cab, lookH: 1.5, dur: 5, fov: 34, sway: 0.6, light: null });
          m.walk(cab, qs.door.x, qs.door.z, { wait: false, then: () => { cab.hidden = true; cab.ch.visible = false; } });
          await m.say('GUARD', 'Dale! I can see the pickles from here, Dale!', { ch: cab.ch });
          m.frame('cu', P, null, { dur: 3 });
          await m.say('VINCENT', 'Thanks, Dale.');
        }, { stop: true });
        truck.locked = false;
        await m.enterVehicle(truck, 'Take the <b>Corvane truck</b>.');
        m.checkpoint(2, 'In the truck');
      }
      truck = truck || (P.vehicle && P.vehicle.type === 'bastion' ? P.vehicle : null);
      if (!truck) { truck = m.vehicle('bastion', P.x + 3, P.z, P.yaw, { color: 0x4a5a6a, parked: false }); P.enterVehicle(truck, true); }
      m.failIf(() => truck.dead || truck.exploded || truck.inWater, 'The Corvane truck was destroyed.');
      m.leash(() => (P.vehicle === truck ? 0 : dist2(P.x, P.z, truck.x, truck.z)), 110, 'You left the truck.', 'You are leaving the <b>truck</b>. <b>Go back.</b>');
      // ---- the alarm, the cops, and the third tracker
      if (m.before(3)) {
        G.police.setLevel(2); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
        const gs = [m.enemy(qs.door.x, qs.door.z, 'hale', 'pistol', { look: guardLook(), name: 'Guard', guard: false, health: 80 }), m.enemy(qs.door.x - qs.dir.z, qs.door.z + qs.dir.x, 'hale', 'pistol', { look: guardLook(), name: 'Guard', guard: false, health: 80 })];
        for (const g of gs) g.attack(P);
        m.radio('GUARD', 'That\'s our truck! Dale! Dale, drop the burger, that\'s our truck!', null);
        await m.wait(4);
        await scene(m, async () => {
          m.carShot(truck, 'driver', { dur: 9 });
          await m.say('VALE', 'The third tracker is in the spare wheel well. No battery, no wires. It doesn\'t need them. It needs the sky.', { fx: 'phone' });
          await m.say('VINCENT', 'So I take the sky away.');
          m.carShot(truck, 'chase', { dur: 6 });
          await m.say('VALE', 'The container terminal on Harbor Road stacks them six high. Nothing gets a signal out of a steel canyon. Park in the middle of it and let them chase a ghost.', { fx: 'phone' });
        }, { fast: true });
        const yard = { x: yd.clear.x - 2, z: yd.clear.z + 24 };
        m.objective('The truck is broadcasting. Lose the signal in the <b>container stacks</b> at the terminal.');
        const b = m.blip(yard, 'dest', 'Container stacks', true), mk = m.marker({ x: yard.x, z: yard.z, r: 7, style: 'hidden', as: 'arrive', inVehicle: 'only' });
        await m.until(() => { m.backIn(truck, 'The truck is broadcasting. Lose the signal in the <b>container stacks</b> at the terminal.'); return dist2(P.x, P.z, yard.x, yard.z) < 9 && P.vehicle === truck && truck.speed < 4; });
        m.backOff(); m.unblip(b); m.unmarker(mk);
        // the signal dies; the cruisers chase the last place it was
        await scene(m, async () => {
          const cz = { x: yd.gate.x - 30, z: yd.gate.z - 8 };
          const c1 = m.driven('cruiser', cz.x, cz.z + 120, Math.PI, { kind: 'cop', role: 'cop', faction: 'police' }, { siren: true, lights: true, owner: 'police' });
          c1.drv.ignoreTraffic = true; c1.drv.setRoute([{ x: cz.x, z: cz.z - 200 }], 26); c1.v.siren = true;
          m.shot({ x: P.x + 4, y: 3.5, z: P.z + 6 }, { x: P.x, y: 1.4, z: P.z }, { to: { x: P.x + 3, y: 6.5, z: P.z + 4 }, dur: 6, fov: 42, sway: 0.3, light: null });
          G.police.clear();
          await m.say('VINCENT', 'Quiet in here.');
          m.shot({ x: yd.gate.x + 6, y: 2.0, z: yd.gate.z + 4 }, { x: cz.x, y: 1.0, z: cz.z }, { lookEnt: c1.v, lookH: 1, dur: 4, fov: 30, sway: 0.6, light: null });
          await m.say('DISPATCH', 'All units, Corvane signal lost on Harbor Road. Last heading south. Continue south.', { fx: 'radio' });
          await m.wait(1.2);
        }, { stop: true });
        G.police.clear();
        m.checkpoint(3, 'The container stacks');
      }
      m.chatter([3, [['VALE', 'They\'ve lost you. I can hear it on their scanner. A grown man just said the word ghost.', { fx: 'phone' }], ['VINCENT', 'Two left.'], ['VALE', 'Take it to your mechanic. He can have the other two out in ten minutes, if he stops talking.', { fx: 'phone' }], ['VINCENT', 'He doesn\'t stop talking.'], ['VALE', 'Then twenty.', { fx: 'phone' }]]]);
      await reach(m, at(jp, 7), { r: 8, text: 'Take the truck to <b>Jax</b> at Wrench Works.', vehicle: truck, stop: true });
      m.stopChatter(); m.fails.length = 0;
      // ---- Wrench Works: two trackers out, one onto a bus
      P.leaveVehicle(true); truck.locked = true;
      const j0 = at(jp, 4.6, 2.4), jax = castStory(m, 'jax', j0.x, j0.z, jp.faceYaw + Math.PI);
      await scene(m, async () => {
        const vp = at(jp, 5.4, -1.2); m.put(P, vp.x, vp.z); face(P, jax); face(jax, P);
        m.shot({ x: truck.x + jp.dir.x * 6 + 4, y: 1.6, z: truck.z + jp.dir.z * 6 + 3 }, { x: jax.x, y: 1.3, z: jax.z }, { dur: 6, fov: 36, sway: 0.4, light: jax });
        await m.talk({ VINCENT: P, JAX: jax }, [
          ['JAX', 'Is that a Corvane truck? Vin. Why is there a Corvane truck in my life?', { shot: 'cu', expr: 'fear' }],
          ['VINCENT', 'Two trackers. Dash and chassis.', { shot: 'cu' }],
          ['JAX', 'Okay. Okay, that\'s the Halberd unit, under the dash, two screws. And there\'s a pigtail on the chassis rail everybody misses. I don\'t miss it.', { shot: 'ots', do: () => { m.pose(jax, 'kneel'); } }],
          ['VINCENT', 'You know a lot about trackers.', { shot: 'cu' }],
          ['JAX', 'It\'s a whole industry, man. Half my business is putting them on, the other half is taking them off.', { shot: 'cu', do: () => { m.pose(jax, 'idle'); jax.ch.weapon = 'phone'; } }],
          ['VINCENT', 'Could you find one on a car? If somebody put one there.', { shot: 'ecu', gest: '' }],
          ['JAX', 'Anybody could. I mean, I could. Anybody. Why?', { shot: 'ecu', expr: 'fear', gest: '' }],
          ['VINCENT', 'Just asking.', { shot: 'cu' }],
        ], { face: false });
        jax.ch.weapon = 'none';
      }, { stop: true });
      const bs = roadNear(jp.street.x + jp.dir.z * 60, jp.street.z - jp.dir.x * 60), bus = m.driven('metro', bs.x, bs.z, jp.parkYaw, { kind: 'worker' }, { color: 0x2a6a9a });
      bus.drv.ignoreTraffic = true; bus.drv.setRoute([{ x: jp.street.x - jp.dir.z * 300, z: jp.street.z + jp.dir.x * 300 }], 11);
      m.banter([['JAX', 'And this little guy goes on the forty-one. Calloway Island and back, all night. Those cops are going to see so much of the airport.']]);
      m.later(1.0, () => m.cutaway(bus.v, { dur: 2.8 }));
      truck.locked = false;
      await m.enterVehicle(truck, 'Take the clean truck to <b>Starlite Lanes</b>.');
      m.failIf(() => truck.dead || truck.exploded, 'The Corvane truck was destroyed.');
      m.chatter([3, [['VINCENT', 'Vale. It\'s clean.'], ['VALE', 'Clean is a big word for an armoured car. Bring it round the side. Mind the bins, they\'re mine.', { fx: 'phone' }]]]);
      await reach(m, HIDEOUT.park, { r: 7, text: 'Take the clean truck to <b>Starlite Lanes</b>.', vehicle: truck, stop: true });
      m.stopChatter(); m.fails.length = 0; P.leaveVehicle(true); truck.locked = true;
      await scene(m, async () => {
        const v0 = at(HIDEOUT, 1.4, 2.6), vale = xcast(m, 'vale', v0.x, v0.z, HIDEOUT.faceYaw); const pp = at(HIDEOUT, 3.4, 1.0); m.put(P, pp.x, pp.z); face(P, vale); face(vale, P);
        await m.talk({ VINCENT: P, VALE: vale }, [
          ['VALE', 'Did anybody get hurt?', { shot: 'two' }],
          ['VINCENT', 'A man lost his pickles.', { shot: 'cu' }],
          ['VALE', 'That\'s the right kind of casualty. Thursday, Mister Cross. I\'ll have a crew on the board.', { shot: 'cu', expr: 'smile' }],
        ]);
      }, { stop: true });
      m.reward(1800, 50);
    } }, { requires: ['casing'], giver: valeAt('leaning on her van with a second fuel tank, smoking', [['VALE', 'Walk with me, Mister Cross. I have been sitting all day and my hip has opinions.']], { anim: 'smoke' }) });

  // ---------------------------------------------------------------- the score · THE COUNTING HOUSE
  add({ id: 'countinghouse', title: 'The Counting House', sub: 'Corvane Armored · Depot 4', act: 'Act One', passNote: 'The manifests are countersigned D. Cross.',
    onPass: () => S.after('countinghouse'), restart: backToLanes,
    async run(m, opts) {
      const P = m.P, dp = DEPOT, T = G.interiors.T.depot, X = T.x0, Z = T.z0, D = HX.doors.depot;
      const H = m.data.h1 || (m.data.h1 = { haul: 0 });
      let alarm = false;
      m.onCleanup(() => { if (D) D.clear(); HX.alarmOff('depot'); viewfinder(false); });
      alarmLoop(m, 'depot', () => alarm && P.interior && P.interior.id === 'depot');
      // ---- the board: the approach, and the crew
      if (m.before(1)) {
        G.sky.setTime(1.2); G.sky.locked = true;
        if (P.inVehicle) P.leaveVehicle(true);
        await inside(m, 'hideout', HIDEOUT, async (I, X0, Z0) => {
          redraw('h1', S, {}, { photos: ['GATE', 'ROTA', 'BAY', 'DEKE'] });
          const vale = atBoard(m, X0, Z0);
          const lucia = xcast(m, 'lucia', X0 + 21.2, Z0 + 5.6, -Math.PI / 2), wes = xcast(m, 'wes', X0 + 22.8, Z0 + 8.4, -2.4, { anim: 'phone' });
          const hollis = xcast(m, 'hollis', X0 + 14.4, Z0 + 6.0, Math.PI / 2, { anim: animOr('arms', 'idle') }), rudy = xcast(m, 'rudy', X0 + 12.2, Z0 + 9.4, 2.2);
          const neil = xcast(m, 'neil', X0 + 16.2, Z0 + 7.4, 0.3);
          m.seat(lucia, X0 + 21.2, Z0 + 5.6, -Math.PI / 2, { y: 0.42 }); m.seat(neil, X0 + 16.2, Z0 + 7.5, Math.PI, { y: 0.42 }); neil.ch.weapon = 'phone';
          m.shot({ x: X0 + 9.6, y: 2.4, z: Z0 + 13 }, { x: X0 + 18, y: 1.4, z: Z0 + 4 }, { to: { x: X0 + 12, y: 2.0, z: Z0 + 10.4 }, dur: 10, fov: 46, sway: 0.3, light: vale });
          await m.fade(0, 0.6); sting('rise');
          m.stage({ VINCENT: P, VALE: vale, LUCIA: lucia, WES: wes, HOLLIS: hollis, RUDY: rudy, NEIL: neil }, { face: false, noMaster: true });
          await m.d('VALE', 'Your crew, Mister Cross. Candidates. I don\'t hire. I introduce.', { shot: 'hold', gest: 'wave' });
          await m.d('LUCIA', 'Lucia Ferro. Eleven years on an ambulance. They fired me over my response times.', { shot: 'cu', to: 'VINCENT', gest: '' });
          await m.d('VINCENT', 'Too slow?', { shot: 'cu', to: 'LUCIA' });
          await m.d('LUCIA', 'Too fast. It made the other crews look bad.', { shot: 'cu', to: 'VINCENT', expr: 'smile' });
          await m.d('WES', 'Wes. Hey. I drive for Hitch, so, I mean, I drive professionally. Four point nine stars. The point one was a guy who threw up.', { shot: 'cu', to: 'VINCENT', anim: 'idle', gest: 'wave' });
          await m.d('HOLLIS', 'Hollis Grant. Twenty years an army armourer. I can strip anything you point at me. I\'d rather nobody pointed anything.', { shot: 'cu', to: 'VINCENT' });
          await m.d('RUDY', 'Rudy Calvo. Benny\'s cousin, from the car wash? Benny says you\'re legit. I\'m legit. I got a gun and a cousin.', { shot: 'cu', to: 'VINCENT', gest: 'point' });
          await m.d('NEIL', 'Neil Fairbanks. Nine years in IT at City Hall. They let me go for, quote, unauthorised access. Which I would describe as access.', { shot: 'cu', to: 'VINCENT', gest: '' });
          await m.d('IZZY', 'No names. I\'m on the laptop, because I don\'t do bowling alleys. Thirteen percent and their cameras will play yesterday on a loop.', { fx: 'phone', shot: () => m.frame('cu', neil, null, { dur: 5 }) });
          await m.d('VINCENT', 'Is thirteen a good price?', { shot: 'cu', to: 'VALE' });
          await m.d('VALE', 'It\'s a fair price. Fair is the most expensive word in the language.', { shot: 'cu', to: 'VINCENT' });
          await m.d('VALE', 'Two ways in. We go in as the two a.m. pickup in their own truck, and leave before they notice it\'s ours. Or we use the truck as a door, and leave before they notice it\'s open.', { shot: boardShot(m), to: 'VINCENT', gest: 'point' });
          let c = H.approach === 'loud' ? 1 : 0;
          if (!H.approach) c = await m.choice('THE APPROACH', [
            { label: 'QUIET — The two a.m. pickup. Their uniforms, their truck.', hint: 'Stealth · They load the cart for you · A smaller haul' },
            { label: 'LOUD — Through the gate. Blow the door.', hint: 'Shootout · Every cage in the vault · Every cop in Ironside' },
          ]);
          H.approach = c === 0 ? 'quiet' : 'loud';
          if (c === 0) { await m.d('VINCENT', 'We go in as the pickup.', { shot: 'cu', to: 'VALE' }); await m.d('VALE', 'Good. I hate cleaning up.', { shot: 'cu', to: 'VINCENT' }); }
          else { await m.d('VINCENT', 'We go through the gate.', { shot: 'cu', to: 'VALE' }); await m.d('VALE', 'Then I\'ll bring the good charges. Fourteen inches of my best work, Mister Cross. Be gentle with it.', { shot: 'cu', to: 'VINCENT', expr: 'sad' }); }
          const pick = H.crew || await pickCrew(m, S, 'h1', {
            lucia: [['LUCIA', 'I\'ll have a clean car at the switch and the scanner in my ear. If I stop reading my book, something\'s wrong.', { shot: 'cu', to: 'VINCENT' }]],
            wes: [['WES', 'Oh, sick. Okay. I\'ll keep the engine running. Do I keep the meter running? I\'ll keep the meter off.', { shot: 'cu', to: 'VINCENT', gest: 'wave' }], ['VALE', 'Cheap is a kind of expensive you pay for later.', { shot: 'cu', to: 'VINCENT' }]],
            dutch: [['DUTCH', 'Hotshoe! I haven\'t driven a getaway since the stewards called it a pit stop. I\'m in.', { shot: 'cu', to: 'VINCENT' }]],
            hollis: [['HOLLIS', 'I\'ll tell my wife it\'s a poker game.', { shot: 'cu', to: 'VINCENT' }], ['VINCENT', 'Do you play poker?', { shot: 'cu', to: 'HOLLIS' }], ['HOLLIS', 'No. That\'s why she worries.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }]],
            rudy: [['RUDY', 'Yes! Benny\'s going to lose his mind. Can I tell Benny? I\'m not going to tell Benny.', { shot: 'cu', to: 'VINCENT', gest: 'point' }], ['VALE', 'Rudy. If you tell Benny, I will know.', { shot: 'ecu', to: 'RUDY', gest: '' }]],
            izzy: [['IZZY', 'Good choice. I\'ll be on the phone. Don\'t say my name. You don\'t know it, but still.', { fx: 'phone', shot: () => m.frame('cu', neil, null, { dur: 4 }) }]],
            neil: [['NEIL', 'I\'ve seen this firmware before. Twice.', { shot: 'cu', to: 'VINCENT' }], ['VINCENT', 'And?', { shot: 'cu', to: 'NEIL' }], ['NEIL', 'Once it worked.', { shot: 'cu', to: 'VINCENT', gest: 'shrug' }]],
          });
          H.crew = pick;
          await m.d('VALE', 'Thursday. Two a.m. Wear the uniforms. Don\'t wear your own shoes.', { shot: 'two', to: 'VINCENT' });
        });
        m.checkpoint(1, 'The crew');
      }
      const pick = H.crew, proG = CREW[pick.gunman].pro, proH = CREW[pick.hacker].pro;
      const GID = pick.gunman.toUpperCase(), quiet = H.approach === 'quiet';
      S.flags.h1 = { approach: H.approach, ...pick };
      // ---- the drive, in their own truck
      let truck = null, gun = null;
      const crewUp = (v) => { gun = crewAlly(m, pick.gunman, v.x + 2, v.z + 2, proG ? 'rifle' : 'shotgun', proG); gun.showWeapon(false); gun.enterVehicle(v, 1); };
      if (m.before(2)) {
        truck = m.vehicle('bastion', HIDEOUT.park.x, HIDEOUT.park.z, HIDEOUT.parkYaw, { color: 0x4a5a6a, parked: false });
        P.enterVehicle(truck, true); crewUp(truck);
        if (pick.hacker === 'neil') { const hk = xcast(m, 'neil', truck.x - 2, truck.z, 0); hk.enterVehicle(truck, 2); }
        m.failIf(() => truck.dead || truck.exploded, 'The truck was destroyed.');
        const lines = [];
        if (pick.gunman === 'hollis') lines.push(['HOLLIS', 'Corvane uniforms. Polyester. It\'s like wearing a lie that doesn\'t breathe.'], ['VINCENT', 'You\'ve worn a lot of uniforms.'], ['HOLLIS', 'Twenty years of them. This is the first one that fits.']);
        else lines.push(['RUDY', 'Yo, this truck is armoured? Like, if I punched the window.'], ['VINCENT', 'Don\'t punch the window.'], ['RUDY', 'I wasn\'t gonna. I was asking for later.']);
        if (pick.hacker === 'izzy') lines.push(['IZZY', 'I\'m in their camera server. The admin password is the name of the CEO\'s dog. I\'m not going to tell you the dog\'s name.', { fx: 'phone' }], ['IZZY', 'It\'s Biscuit.', { fx: 'phone' }]);
        else lines.push(['NEIL', 'So the cameras are on a nine-oh-four Halberd controller. I\'ve seen this exact unit before.'], ['VINCENT', 'You said. Twice.'], ['NEIL', 'Three times, counting tonight. Tonight counts.']);
        if (pick.driver === 'lucia') lines.push(['LUCIA', 'Switch car is in place. Blue Calder. I\'m on page two hundred.', { fx: 'phone' }]);
        else if (pick.driver === 'dutch') lines.push(['DUTCH', 'Switch car\'s warm, Hotshoe. Blue Calder. Handles like a shopping trolley, but it\'s a proud trolley.', { fx: 'phone' }]);
        else lines.push(['WES', 'Hey! I\'m at the switch. I think. There\'s a blue Calder here. Is the Calder mine? It\'s mine. Okay. Five stars.', { fx: 'phone' }]);
        if (S.flags.cleanVireo) lines.push(['VINCENT', 'Last car I stole, I gave back without a scratch.'], pick.gunman === 'hollis' ? ['HOLLIS', 'And this one?'] : ['RUDY', 'For real? And this one?'], ['VINCENT', 'This one\'s armoured.']);
        m.chatter([2, lines]);
        await reach(m, at(dp, 22, -16), { r: 9, text: quiet ? 'Drive the truck to <b>Corvane Depot 4</b>. You\'re the two a.m. pickup.' : 'Drive the truck to <b>Corvane Depot 4</b>. Then make a door.', vehicle: truck });
        m.stopChatter();
        m.checkpoint(2, 'Ironside');
      }
      if (!truck) { const pv = P.vehicle; truck = pv && (pv.type === 'bastion' || !m.before(4)) ? pv : m.vehicle('bastion', P.x + 3, P.z, P.yaw, { color: 0x4a5a6a, parked: false }); if (P.vehicle !== truck) { if (P.inVehicle) P.leaveVehicle(true); P.enterVehicle(truck, true); } crewUp(truck); }
      m.failIf(() => truck.dead || truck.exploded, 'The truck was destroyed.');
      if (m.before(3)) {
      // ---- the gate
      if (quiet) {
        await reach(m, at(dp, 9, 0), { r: 6, text: 'Pull up to the <b>gate</b>.', vehicle: truck, stop: true });
        const gg = at(dp, 2.6, -2.4), gk = m.ped({ x: gg.x, z: gg.z, yaw: dp.faceYaw, look: guardLook(), kind: 'cop', role: 'story', name: 'Guard', invincible: true });
        await scene(m, async () => {
          m.carShot(truck, 'side', { dur: 8, fov: 30 }); face(gk, P);
          await m.say('GUARD', 'You\'re early, Four. Two-ten is two-ten.', { ch: gk.ch });
          await m.say('VINCENT', 'Traffic was light.');
          await m.say('GUARD', 'Traffic\'s never light.', { ch: gk.ch });
          m.shot({ x: dp.door.x + dp.dir.x * 0.6 - dp.dir.z * 1.6, y: 4.6, z: dp.door.z + dp.dir.z * 0.6 + dp.dir.x * 1.6 }, { x: P.x, y: 1.4, z: P.z }, { dur: 4, fov: 34, sway: 0.2, light: null });
          if (proH) await m.say('IZZY', 'Camera\'s looped. He\'s watching yesterday. Yesterday was boring.', { fx: 'phone' });
          else await m.say('NEIL', 'Camera\'s looped. Ninety percent. Eighty-five. It\'s looped.');
          m.carShot(truck, 'side', { dur: 4, fov: 28 });
          await m.say('GUARD', 'Bay\'s open. Don\'t scratch the rails, they bill us.', { ch: gk.ch });
        }, { stop: true });
        walkOff(m, gk);
      } else {
        const gm = { x: dp.park.x, z: dp.park.z };
        m.objective('Ram the <b>gate</b>. Don\'t slow down.');
        const b = m.blip(gm, 'dest', 'Gate', true), mk = m.marker({ x: gm.x, z: gm.z, r: 6, style: 'hidden', as: 'arrive', inVehicle: 'only' });
        await m.until(() => dist2(P.x, P.z, gm.x, gm.z) < 7 && P.vehicle === truck);
        m.unblip(b); m.unmarker(mk);
        await scene(m, async () => {
          G.cam.shake(1.0); if (G.audio) { G.audio.play('crash', 1); G.audio.playAt('glass', dp.door.x, 2, dp.door.z, 1.4); }
          if (G.particles) G.particles.burst('spark', dp.door.x, 1.2, dp.door.z, 50, 14, 1.4);
          m.shot({ x: dp.door.x + dp.dir.x * 3 - dp.dir.z * 7, y: 0.7, z: dp.door.z + dp.dir.z * 3 + dp.dir.x * 7 }, { x: dp.door.x, y: 1.4, z: dp.door.z }, { dur: 3, fov: 40, sway: 1.2, light: null });
          if (pick.gunman === 'hollis') await m.say('HOLLIS', 'Knock knock.'); else await m.say('RUDY', 'Oh, that was sick! Was that supposed to happen? That was sick!');
          await m.wait(0.6);
        }, { stop: true });
      }
      // ---- inside the depot
      m.policeOff(true); G.police.clear();
      await m.fade(1, 0.4);
      const ix = truck.x, iz = truck.z;
      P.leaveVehicle(true); truck.hidden = true; if (gun.vehicle) gun.leaveVehicle(1);
      G.interiors.enter('depot', dp, true); m.onCleanup(() => { if (P.interior && P.interior.id === 'depot') G.interiors.leave(true); });
      const prop = m.vehicle('bastion', X + 17, Z + 23.6, quiet ? 0 : -0.25, { color: 0x4a5a6a }); prop.locked = true;
      D.reset(); D.show(true);
      m.put(P, X + 15.2, Z + 21.0, Math.PI); m.put(gun, X + 18.8, Z + 21.0, Math.PI); gun.followPlayer = false;
      const neilP = pick.hacker === 'neil' ? xcast(m, 'neil', X + 17, Z + 26.8, Math.PI) : null; if (neilP) neilP.ch.weapon = 'phone';
      const staff = [];
      for (const [x, z] of [[15.6, 8.6], [19.4, 8.6], [22.0, 14.8]]) staff.push(m.ped({ x: X + x, z: Z + z, yaw: z < 10 ? Math.PI : 0, kind: 'worker', role: 'civ', anim: 'idle', name: 'Counter' }));
      const sup = m.ped({ x: X + 19, z: Z + 8.4, yaw: Math.PI, look: guardLook(), kind: 'cop', role: 'story', name: 'Supervisor', invincible: true });
      const guards = [];
      await m.fade(0, 0.5);
      const loot = () => { H.haul++; if (G.audio) G.audio.play('cash', 0.6); G.hud.pickupText(`Cash cage ${H.haul}  ·  $${(H.haul * 21000).toLocaleString()}`); };
      const vaultMarks = [[14.7, 2.2], [16.7, 2.2], [18.7, 2.2], [20.7, 2.2], [22.7, 2.2]].map(([x, z]) => ({ x: X + x, z: Z + z }));
      const office = { x: X + 30.2, z: Z + 8.9 };
      const readManifests = async () => {
        await scene(m, async () => {
          P.ch.weapon = 'phone'; m.armed = true;
          m.frame('cu', P, null, { dur: 6, push: 0.1 });
          await m.say('VINCENT', 'Delivery addresses. City Hall, the parking level. The police pension office.', { ch: P.ch });
          m.frame('ecu', P, null, { dur: 6 });
          await m.say('VINCENT', 'Club Elysium. Every Thursday.', { ch: P.ch });
          if (proH) await m.say('IZZY', 'Who signs for it?', { fx: 'phone' }); else await m.say('NEIL', 'Who signs? There\'s always a who signs.');
          await m.say('VINCENT', 'Danny.', { ch: P.ch, dur: 1.8 });
          m.armed = false; P.ch.weapon = 'none';
        });
      };
      if (quiet) {
        // the con: walk in like you belong, let them load your truck, take the paperwork from under their noses
        gun.follow(2.6);
        await reach(m, { x: X + 17, z: Z + 15.6 }, { r: 1.6, text: 'Walk into the <b>count room</b> like you belong there.', onFoot: true, color: 0x7ad0ff });
        await scene(m, async () => {
          face(sup, P); face(P, sup);
          m.frame('two', sup, P, { dur: 6 });
          await m.say('GUARD', 'Two-ten, ladies. Door\'s opening. Hands where the camera likes them.', { ch: sup.ch });
          m.shot({ x: X + 17.2, y: 1.2, z: Z + 11.2 }, { x: X + 19, y: 1.8, z: Z + 6.8 }, { to: { x: X + 17.8, y: 1.5, z: Z + 10.2 }, dur: 6, fov: 40, sway: 0.3, light: null });
          const sw = swing(m, D, 4.2);
          await m.say('VALE', 'Listen to that relocker. Like a cello, tuning up.', { fx: 'phone' });
          await sw;
          m.frame('cu', sup, P, { dur: 5 });
          await m.say('GUARD', 'Pallet\'s on the cart, Four. My boys will run it out to you. Sign the manifest in the office. The pen\'s on a chain because of men like you.', { ch: sup.ch });
          await m.say('VINCENT', 'Men like me?', { ch: P.ch });
          await m.say('GUARD', 'Drivers. You steal pens.', { ch: sup.ch });
        });
        for (const s of staff) s.goTo(X + 17 + rand(-1, 1), Z + 21.2, false, null, 0.8);
        // the loop is running. The way to the office goes past two men who did not sign up for this
        m.timer(proH ? 75 : 42, 'CAMERA LOOP');
        const ga = m.enemy(X + 25.2, Z + 15, 'hale', 'pistol', { look: guardLook(), name: 'Guard', hostile: false, guard: false }), gb = m.enemy(X + 29, Z + 13.4, 'hale', 'smg', { look: guardLook(), name: 'Guard', hostile: false, guard: false });
        guards.push(ga, gb);
        const sn = stealth(m, [{ ped: ga, route: [{ x: X + 25.2, z: Z + 15 }, { x: X + 21, z: Z + 15.6 }] }, { ped: gb, route: [{ x: X + 29, z: Z + 13.4 }, { x: X + 31.6, z: Z + 15.4 }] }], { range: 9.5, half: 0.55, label: 'SUSPICION', onSpotted: () => { m.radio('GUARD', 'Hey! Four! The office is staff only! Hey!', null); } });
        m.help('The manifests are in the <b>manager\'s office</b>, east of the count room. Stay out of sight, and get back to the truck before the loop runs out.', 9);
        await reach(m, office, { r: 2.2, text: 'Sneak into the <b>manager\'s office</b> and take the manifests.', onFoot: true, color: 0x7ad0ff });
        await readManifests();
        H.haul = proH ? 4 : 3; // the cart, as far as the counters got with it
        if (!proH) {
          await scene(m, async () => {
            m.frame('cu', neilP || P, null, { dur: 5 });
            await m.say('NEIL', 'Okay. Small thing. The loop has finished. Looping.');
            await m.say('VINCENT', 'Finished.');
            await m.say('NEIL', 'It looped once. Very convincingly.');
          });
        } else {
          await reach(m, { x: X + 17, z: Z + 19.2 }, { r: 1.6, text: 'Sneak back to the <b>truck</b>.', onFoot: true });
          await scene(m, async () => {
            m.frame('two', sup, P, { dur: 7 });
            await m.say('GUARD', 'Gate to bay. Corvane Four is at the gate.', { fx: 'radio' });
            await m.say('GUARD', 'Four\'s already in the bay.', { ch: sup.ch });
            await m.say('GUARD', 'Then who\'s at the gate?', { fx: 'radio' });
            m.frame('cu', sup, P, { dur: 4 }); sup.ch.expr = 'fear';
            if (proG) await m.say('VINCENT', 'Hollis. Doors.'); else await m.say('VINCENT', 'Rudy. Don\'t.');
          });
        }
        m.timer(null); sn.stop();
        alarm = true; sting('hit');
        await scene(m, async () => {
          m.shot({ x: X + 17, y: 4.2, z: Z + 27.8 }, { x: X + 17, y: 1.2, z: Z + 18 }, { to: { x: X + 17, y: 3.6, z: Z + 26 }, dur: 4, fov: 46, sway: 0.6, light: null });
          if (G.audio) G.audio.play('wanted', 0.7);
          await m.say('GUARD', 'Lock it down! Lock the bay down! Those aren\'t ours!', { fx: 'radio' });
          await m.wait(0.8);
        });
        for (const s of staff) s.cower(60); sup.cower(60);
        gun.showWeapon(true); gun.follow(3);
        for (const [x, z, w] of [[6, 9, 'pistol'], [3, 14, 'smg'], [30, 6, 'pistol'], [24, 16.4, 'shotgun']]) { const e = m.enemy(X + x, Z + z, 'hale', w, { look: guardLook(), name: 'Guard', guard: false, health: 100 }); e.attack(P); guards.push(e); }
        for (const g of guards) if (!g.dead) { g.hostile = true; g.attack(P); }
      } else {
        // loud: the bay is a shooting gallery. The counters scramble into the corner by the carts
        [[24.6, 16.6], [25.2, 14.4], [23.4, 17.2]].forEach(([x, z], i) => { m.put(staff[i], X + x, Z + z); staff[i].cower(90); }); m.put(sup, X + 13.2, Z + 16.8); sup.cower(90);
        alarm = true; sting('hit');
        gun.showWeapon(true); gun.follow(3);
        for (const [x, z, w] of [[3, 22, 'smg'], [30, 24, 'pistol'], [28.6, 26.6, 'smg'], [6, 26.4, 'shotgun'], [16, 16.6, 'pistol'], [21, 14.4, 'smg']]) { const e = m.enemy(X + x, Z + z, 'hale', w, { look: guardLook(), name: 'Guard', guard: false, health: 110 }); e.attack(P); guards.push(e); }
        const brain = allyBrain(m, [gun]);
        await m.killAll(guards, 'Clear the <u>Corvane guards</u> out of the bay.');
        m.clearFail(brain);
        await reach(m, { x: X + 19, z: Z + 7.8 }, { r: 1.4, text: 'Set Vale\'s charge on the <b>vault door</b>.', onFoot: true, color: 0xff5a3a });
        await scene(m, async () => {
          m.pose(P, 'kneel'); m.put(P, X + 18.2, Z + 7.6, Math.PI);
          m.shot({ x: X + 22.6, y: 2.2, z: Z + 10.6 }, { x: X + 18.6, y: 1.1, z: Z + 7.2 }, { to: { x: X + 21.8, y: 1.9, z: Z + 9.8 }, dur: 5, fov: 38, sway: 0.4, light: P });
          await m.say('VALE', 'Two charges, on the hinge side. The hinge side, Mister Cross. I designed the other side to laugh at you.', { fx: 'phone' });
          m.pose(P, 'idle'); m.put(P, X + 16.6, Z + 12.4, 0);
          m.shot({ x: X + 14.4, y: 1.3, z: Z + 13.8 }, { x: X + 19, y: 1.8, z: Z + 6.8 }, { dur: 4, fov: 36, sway: 0.5, light: null });
          await m.wait(1.6);
          G.combat.explosion(X + 19, 1.6, Z + 7.4, 3.0, 0, P); D.blow(); G.cam.shake(1.0);
          await m.wait(1.4);
          await m.say('VALE', 'You weren\'t gentle.', { fx: 'phone' });
        });
        // grab the cages while they come at you from the bay
        const wv = waves(m, [
          { from: { x: X + 4, z: Z + 26 }, crew: ['pistol', 'smg'], call: [['GUARD', 'They blew the vault! Bay team, on me!']] },
          { from: { x: X + 30, z: Z + 26 }, crew: ['smg', 'shotgun'], gap: 20 },
          { from: { x: X + 6, z: Z + 9 }, crew: ['pistol', 'pistol', 'smg'], gap: 22 },
        ], { at: { x: X + 19, z: Z + 10 }, every: 18, first: 6, cutaway: false });
        const brain2 = allyBrain(m, [gun], 30);
        m.timer(proH ? 95 : 64, 'SHUTTERS'); const shut = m.failIf(() => m.timeLeft() <= 0, proH ? 'The shutters came down.' : 'The shutters came down. Neil said sorry.');
        m.help(proH ? 'Your hacker is holding the bay shutters open. Grab the <b>cash cages</b> and go.' : 'Neil is holding the bay shutters open. Probably. Grab the <b>cash cages</b> and go.', 8);
        for (let i = 0; i < vaultMarks.length; i++) {
          await reach(m, vaultMarks[i], { r: 1.9, text: `Grab the <b>cash cages</b> (${H.haul}/${vaultMarks.length}).`, onFoot: true, color: 0x9fe38a });
          loot();
          if (i === 2) {
            await scene(m, async () => {
              m.put(gun, X + 18.4, Z + 9.6, Math.PI); m.frame('cu', gun, null, { dur: 6 });
              if (G.audio) G.audio.gun('smg', X + 18, 1.4, Z + 14, 1);
              if (proG) {
                m.pose(gun, animOr('stagger', 'idle'));
                await m.say('HOLLIS', 'Vest caught it. Remind me to write the manufacturer a letter.', { ch: gun.ch });
                await m.say('VINCENT', 'Can you walk?');
                await m.say('HOLLIS', 'I can walk. I can also be very angry. Watch.', { ch: gun.ch });
              } else {
                m.pose(gun, 'kneel');
                await m.say('RUDY', 'I\'m hit! I\'m hit! Vin, I am so hit!', { ch: gun.ch });
                await m.say('VINCENT', 'Where?');
                await m.say('RUDY', 'The leg! The good leg! I dropped the bag! I dropped a whole bag, Vin!', { ch: gun.ch }); S.flags.rudyHits = (S.flags.rudyHits || 0) + 1;
                H.haul = Math.max(0, H.haul - 1); G.hud.pickupText('A cage of cash lost on the count room floor');
              }
              m.pose(gun, 'idle');
            });
            if (!proG) { gun.health = Math.max(gun.health, 120); gun.runSpeed = 3.2; }
          }
        }
        m.clearFail(shut); m.timer(null); wv.stop(); m.clearFail(brain2);
        await reach(m, office, { r: 2.2, text: 'Take the <b>manifests</b> from the manager\'s office.', onFoot: true, color: 0x7ad0ff });
        await readManifests();
        for (const u of wv.units) for (const c of u.crew) if (!c.dead) guards.push(c);
      }
      const brain3 = allyBrain(m, [gun], 30);
      const home = { x: X + 17, z: Z + 21.2 };
      m.objective(quiet ? 'Fight your way back to the <b>truck</b>.' : 'Back to the <b>truck</b>. Now.');
      await m.until(() => guards.every((g) => g.dead || g.removed) || dist2(P.x, P.z, home.x, home.z) < 3);
      if (dist2(P.x, P.z, home.x, home.z) > 3) await reach(m, home, { r: 2, text: 'Get back to the <b>truck</b>.', onFoot: true });
      m.clearFail(brain3);
      // ---- out the door, into Ironside
      await m.fade(1, 0.4);
      G.interiors.leave(true, true); alarm = false; D.clear();
      for (const p of [...guards, ...staff, sup, neilP]) if (p && !p.removed) G.peds.remove(p);
      G.vehicles.removeVehicle(prop);
      truck.hidden = false; truck.x = ix; truck.z = iz; truck.yaw = dp.parkYaw; truck.vx = truck.vz = 0;
      P.teleport(truck.x + 2, truck.z, truck.yaw); P.enterVehicle(truck, true); gun.followPlayer = false; gun.enterVehicle(truck, 1); gun.showWeapon(false);
      m.policeOff(false); G.police.setLevel(quiet ? 3 : 4); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
      await m.fade(0, 0.5);
      m.checkpoint(3, 'Out of the depot');
      } else { m.policeOff(false); G.police.setLevel(quiet ? 3 : 4); }
      if (m.before(4)) {
      // the cavalry, and an eye in the sky
      const cops = scriptedCops(m, 2, 50);
      await scene(m, async () => {
        const c = cops.list[0];
        m.shot({ x: P.x - dp.dir.x * 6 + dp.dir.z * 9, y: 1.2, z: P.z - dp.dir.z * 6 - dp.dir.x * 9 }, { x: c.v.x, y: 1, z: c.v.z }, { lookEnt: c.v, lookH: 1.0, dur: 4, fov: 30, sway: 0.9, light: null });
        await m.say('DISPATCH', 'All units, armed robbery at Corvane Armored, Ironside. Shots fired. Air One is up.', { fx: 'radio' });
        const Hh = G.police.heli; if (Hh) { Hh.x = P.x + 90; Hh.z = P.z - 120; }
        m.carShot(truck, 'driver', { dur: 5 });
        if (proG) await m.say('HOLLIS', 'Helicopter. Two o\'clock high.'); else await m.say('RUDY', 'Is that a helicopter? For us? Benny\'s never had a helicopter.');
        await m.say('VINCENT', 'Everybody look at me.');
      }, { fast: true });
      cops.stop(); m.later(3, () => { const Hh = G.police.heli; if (Hh && Hh.active) m.cutaway(Hh, { dur: 2.4 }); });
      // ---- the switch: the truck goes one way, the money goes the other
      const clean = await theSwitch(m, pick, truck, dp.door, { crew: [gun],
        wesLine: [['WES', 'So. Slight thing. A parking officer was giving me a look, so I moved. I\'m at a Bay Burger. It\'s fine. It\'s near.', { fx: 'phone' }], ['VINCENT', 'How near?'], ['WES', 'Near in a car. Not near near.', { fx: 'phone' }]],
        lines: async (dr) => {
          if (pick.driver === 'lucia') {
            await m.say('LUCIA', 'I\'ll take the truck south with the lights on. They\'ll follow it. They always follow the big thing. Give me ninety seconds, then go north.', { ch: dr.ch });
            await m.say('VINCENT', 'And when they catch you?');
            await m.say('LUCIA', 'They\'ll catch an empty truck and a paramedic with her hands up, asking which of them is hurt.', { ch: dr.ch, expr: 'smile' });
          } else if (pick.driver === 'dutch') {
            await m.say('DUTCH', 'I\'ll take the tin can south and give them a show. I haven\'t had a police escort since eighty-nine.', { ch: dr.ch });
            await m.say('VINCENT', 'Don\'t get caught.');
            await m.say('DUTCH', 'Hotshoe, I have never once been caught. I have been disqualified.', { ch: dr.ch, expr: 'smile' });
          } else {
            await m.say('WES', 'Okay, I am here, I am present, I am so sorry about the Bay Burger. Do I drive the truck? I don\'t think I can drive the truck.', { ch: dr.ch, expr: 'fear' });
            await m.say('VINCENT', 'Get in the back.');
            await m.say('WES', 'Getting in the back. Five stars.', { ch: dr.ch });
          }
        } });
      void clean;
      m.checkpoint(4, 'The switch');
      }
      m.chatter([2, CREW[pick.driver].pro ? [proG ? ['HOLLIS', 'That is a good driver.'] : ['RUDY', 'They just drove off in a truck full of cops. On purpose. Is that legal?'], ['VINCENT', 'No.']] : [['WES', 'Is it always like this? Is this a normal amount of helicopter?'], ['VINCENT', 'It\'s a little more than normal.'], ['WES', 'Okay. Okay. I\'m giving this ride five stars anyway.']]]);
      await m.loseWanted('Lose the <b>cops</b>. The clean car is clean as long as nobody sees it.');
      m.stopChatter();
      m.chatter([2, [proG ? ['HOLLIS', 'I\'ve done two tours and a divorce. That was the loudest night of my life.'] : quiet ? ['RUDY', 'Can I just say? Best night of my life. And nobody even shot me.'] : ['RUDY', 'Can I just say? Best night of my life. Even the leg. Especially the leg.'], ['VINCENT', 'Don\'t tell Benny.']]]);
      await reach(m, HIDEOUT.park, { r: 7, text: 'Take the haul to <b>Starlite Lanes</b>.', stop: true });
      m.stopChatter(); m.fails.length = 0;
      // ---- the split
      if (P.inVehicle) P.leaveVehicle(true);
      const take = Math.max(1, H.haul) * 21000, sp = split(take, pick);
      await inside(m, 'hideout', HIDEOUT, async (I, X0, Z0) => {
        redraw('h1', S, pick, { sub: 'DONE · $' + take.toLocaleString(), notes: ['Counted twice', 'D. CROSS on every page'] });
        const vale = atBoard(m, X0, Z0), gm = xcast(m, pick.gunman, X0 + 21.4, Z0 + 6.4, -2.2);
        m.shot({ x: X0 + 15.4, y: 1.8, z: Z0 + 11 }, { x: X0 + 18.4, y: 1.5, z: Z0 + 4 }, { to: { x: X0 + 16, y: 1.7, z: Z0 + 9.6 }, dur: 9, fov: 40, sway: 0.3, light: vale });
        await m.fade(0, 0.6); sting('warm');
        const card = payoutCard(m, 'THE COUNTING HOUSE · THE SPLIT', take, sp.rows);
        const A = { VINCENT: P, VALE: vale }; A[GID] = gm;
        m.stage(A, { face: false, noMaster: true });
        await m.d('VALE', 'Counted twice. The second time for pleasure.', { shot: 'hold', gest: '' });
        if (pick.gunman === 'hollis') { await m.d('HOLLIS', 'My wife is going to ask how poker went.', { shot: 'cu', to: 'VINCENT' }); await m.d('VINCENT', 'Tell her you won.', { shot: 'cu', to: 'HOLLIS' }); await m.d('HOLLIS', 'She\'ll know I\'m lying. I never win.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }); }
        else if (!quiet) { await m.d('RUDY', 'The clinic says it went clean through. I asked if I could keep the bullet. For Benny.', { shot: 'cu', to: 'VINCENT' }); await m.d('VINCENT', 'You said you wouldn\'t tell Benny.', { shot: 'cu', to: 'RUDY' }); await m.d('RUDY', 'I\'m not telling him. I\'m showing him.', { shot: 'cu', to: 'VINCENT', gest: 'shrug' }); }
        else { await m.d('RUDY', 'I didn\'t even shoot nobody. Is that good? Vale says that\'s good.', { shot: 'cu', to: 'VINCENT' }); await m.d('VINCENT', 'That\'s good.', { shot: 'cu', to: 'RUDY' }); }
        await m.wait(1.2); card.remove();
        await m.d('VALE', 'Your brother\'s initials. On every page. Thursday after Thursday.', { shot: 'cu', to: 'VINCENT', expr: 'sad' });
        await m.d('VINCENT', 'He was keeping receipts.', { shot: 'ecu', to: 'VALE', gest: '' });
        await m.d('VALE', 'Then take them to somebody who reads for a living. I only read blueprints.', { shot: 'cu', to: 'VINCENT' });
        await m.d('VINCENT', 'His letter mentioned a reporter. Elena Reyes.', { shot: 'cu', to: 'VALE' });
        await m.d('VALE', 'Then go and be mentioned.', { shot: 'two', to: 'VINCENT', expr: 'smile' });
      });
      m.reward(sp.mine, 90); m.extraReward = [H.haul + ' cages', quiet ? 'The quiet way' : 'The loud way'];
      S.flags.h1 = { approach: H.approach, ...pick, take, cut: sp.mine };
    } }, { requires: ['armour'], giver: valeAt('holding the door of the bowling alley open', [['VALE', 'They\'re all inside. Try not to look like you\'re choosing a puppy.']], { anim: 'idle', schedule: 'night' }) });
}

// ====================================================================== ACT TWO · SAFE DEPOSIT
// the Harbor Renewal laydown site on the quay, where Meridian keeps the drill
const SITE = { x: 2034, z: 1108 };
function defineSafeDeposit(S) {
  const add = (def, o) => S.addMission(def, o);

  // ---------------------------------------------------------------- setup 1 · INSIDE MAN
  add({ id: 'insideman', title: 'Inside Man', sub: 'Crown District', act: 'Act Two', passNote: 'Peregrine Fisk\'s phone has a twin. Vale is wearing it.',
    onPass: () => S.after('insideman'), restart: backToLanes,
    async run(m) {
      const P = m.P, mp = POI.meridian, cf = POI.cafe;
      if (m.before(1)) {
        if (P.inVehicle) P.leaveVehicle(true);
        G.sky.setTime(12.4); G.sky.locked = true;
        await inside(m, 'hideout', HIDEOUT, async (I, X, Z) => {
          redraw('h2', S, {}, { notes: ['Fisk visits Fridays', 'His phone talks to the time lock'] });
          const vale = atBoard(m, X, Z);
          m.shot({ x: X + 21.6, y: 2.2, z: Z + 10 }, { x: X + 18, y: 1.8, z: Z + 1 }, { to: { x: X + 20.4, y: 1.9, z: Z + 8.6 }, dur: 9, fov: 40, sway: 0.3, light: vale });
          await m.fade(0, 0.6);
          await m.talk({ VINCENT: P, VALE: vale }, [
            ['VALE', 'First Calloway Trust. The bank for people who don\'t trust banks. Box four four one oh is rented by a company called Fenwick Limited, which is rented by Victoria Lang.', { shot: 'hold', gest: 'point' }],
            ['VINCENT', 'What does she keep in it?', { shot: 'cu' }],
            ['VALE', 'Everyone. Every councilman, every judge, every policeman who has ever been sensible on her behalf. It\'s not a box, it\'s a leash.', { shot: 'cu' }],
            S.flags.saintDeal ? ['VINCENT', 'Saint wants her off the board. He\'d pay a lot for that leash.', { shot: 'cu' }] : ['VINCENT', 'Saint wants her off the board. I told him to go to hell.', { shot: 'cu' }],
            S.flags.saintDeal ? ['VALE', 'Then don\'t tell him we\'re going to take it. Men who pay a lot like to pay nothing.', { shot: 'ecu', gest: '' }] : ['VALE', 'Then he will want it even more. Nothing makes a man covet a thing like being told no.', { shot: 'ecu', gest: '' }],
            ['VALE', 'Every Friday her assistant visits the box. Peregrine Fisk. He rides a motorcycle because he believes it makes him interesting.', { shot: 'two' }],
            ['VALE', 'The bank lets its very special clients in after hours. The time lock listens to their phones. I want a copy of Mister Fisk\'s phone.', { shot: 'cu', do: () => { vale.ch.weapon = 'phone'; } }],
            ['VINCENT', 'How close do I have to get?', { shot: 'cu' }],
            ['VALE', 'Closer than he\'d like, for longer than you\'d like. Twenty seconds. Smile at him if he notices. People forgive a smile.', { shot: 'cu', expr: 'smile', do: () => { vale.ch.weapon = 'none'; } }],
          ], { face: false });
        });
        m.checkpoint(1, 'Starlite Lanes');
      }
      // ---- Meridian Tower: wait for him
      const start = { x: mp.street.x - 18, z: mp.street.z + 2 };
      if (m.before(2)) {
        m.chatter([4, [['VALE', 'He leaves the tower at one, every Friday, the minute Lang leaves for lunch. Never before. He is very brave when she can\'t see him.', { fx: 'phone' }], ['VINCENT', 'You\'ve been watching him.'], ['VALE', 'I\'ve been watching that bank since nineteen ninety-eight. He\'s just the latest thing to walk in and out of it.', { fx: 'phone' }]]]);
        await reach(m, start, { r: 14, text: 'Wait for <u>Fisk</u> outside <b>Meridian Tower</b>. Bring a car.', anyVehicle: true, as: 'arrive' });
        m.stopChatter();
        m.checkpoint(2, 'Meridian Tower');
      }
      if (!P.inVehicle) { const v = m.vehicle('calder', P.x + 3, P.z, 0, { color: 0x3a3a44, parked: false }); P.enterVehicle(v, true); }
      // ---- the tail: a man on a motorcycle who thinks he is in a film
      const dest = at(cf, 7, -6), f0 = m.before(3) ? roadNear(mp.door.x + 6, mp.door.z + 22) : dest;
      const fk = m.driven('wasp', f0.x, f0.z, Math.PI / 2, { look: xlook('fisk'), kind: 'suit', role: 'story', faction: 'civ', name: 'Fisk', invincible: true }, { color: 0xd8d8d8, invincible: true });
      fk.drv.halt(99999);
      if (m.before(3)) {
      await scene(m, async () => {
        m.shot({ x: P.x, y: P.y + 1.3, z: P.z }, { x: fk.v.x, y: 1.0, z: fk.v.z }, { lookEnt: fk.v, lookH: 1.2, dur: 5, fov: 18, sway: 0.5, light: null, focus: dist2(P.x, P.z, fk.v.x, fk.v.z) });
        await m.say('VINCENT', 'White helmet. White bike. White knuckles.');
        await m.say('VALE', 'That\'s him. Don\'t follow too close, he checks his reflection in every shop window.', { fx: 'phone' });
      });
      let arrived = false; fk.drv.haltT = 0; fk.drv.ignoreTraffic = true; if (!fk.drv.driveTo(dest.x, dest.z, 14, () => { arrived = true; })) arrived = true;
      pace(m, fk, 14, { near: 70, far: 115, slow: 0.45 });
      const b = m.blip(fk.v, 'target', 'Fisk', false);
      let sus = 0, far = 0;
      m.objective('Tail <u>Fisk</u>. Stay out of his mirrors.');
      m.chatter([14, [['VALE', 'Has he done the thing with his hair yet? At red lights. He does a thing.', { fx: 'phone' }], ['VINCENT', 'He\'s doing the thing.']], 10, [['VINCENT', 'He\'s going to Dot\'s. On Sixth.'], ['VALE', 'Lunch. Lang eats salad. He eats pastry where she can\'t see. We all have our rebellions.', { fx: 'phone' }]]]);
      let stuck = 0;
      await m.until(() => {
        const v = fk.v, d = dist2(P.x, P.z, v.x, v.z);
        // a motorcycle boxed in for long enough finds another way through
        if (v.speed < 0.6) stuck += G.dt; else stuck = 0;
        if (stuck > 10) { stuck = 0; fk.drv.haltT = 0; fk.drv.ignoreTraffic = true; if (!fk.drv.driveTo(dest.x, dest.z, 14, () => { arrived = true; })) arrived = true; }
        const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = P.x - v.x, rz = P.z - v.z, behind = -(rx * fx + rz * fz), lat = Math.abs(rx * fz - rz * fx);
        const gain = ((d < 16 ? 0.24 : 0) + (behind > 0 && behind < 30 && lat < 4 ? 0.1 * (1 - behind / 30) : 0)) * (v.speed < 2.5 ? 0.35 : 1);
        sus = gain > 0 ? Math.min(1, sus + gain * G.dt) : Math.max(0, sus - 0.07 * G.dt);
        if (d > 120) far += G.dt; else far = Math.max(0, far - G.dt * 2);
        m.meter(d > 95 ? 'LOSING HIM' : 'FISK\'S SUSPICION', d > 95 ? Math.min(1, far / 11) : sus, d > 95 ? '#7ad0ff' : sus > 0.6 ? '#ff5a3a' : '#ffd23d', sus > 0.6 || d > 95);
        return arrived || dist2(v.x, v.z, dest.x, dest.z) < 8 || sus >= 1 || far > 12;
      });
      if (sus >= 1) m.fail('Fisk made you.'); if (far > 12) m.fail('You lost Fisk.');
      m.meter(null); m.unblip(b); m.stopChatter();
      m.checkpoint(3, 'Dot\'s Coffee');
      }
      // ---- Dot's: pastry, and company
      fk.drv.halt(99999);
      const tb = at(cf, 3.2, 3.4), fisk = fk.ped; fisk.leaveVehicle(1);
      m.seat(fisk, tb.x, tb.z, cf.faceYaw + Math.PI / 2, { anim: 'phone' }); fisk.ch.weapon = 'phone';
      const dk0 = at(cf, 3.0, 4.9), deke = castStory(m, 'deke', dk0.x, dk0.z, cf.faceYaw - Math.PI / 2);
      const gp = at(cf, 4.6, -4.5), goon = m.enemy(gp.x, gp.z, 'hale', 'pistol', { hostile: false, guard: false, anim: 'smoke' });
      if (P.inVehicle) { /* the scene plays wherever you stopped */ }
      await scene(m, async () => {
        m.shot({ x: tb.x + cf.dir.x * 14 - cf.dir.z * 9, y: 1.6, z: tb.z + cf.dir.z * 14 + cf.dir.x * 9 }, { x: tb.x, y: 1.0, z: tb.z }, { dur: 5, fov: 22, sway: 0.6, light: null });
        await m.say('VINCENT', 'He has company.');
        m.frame('two', deke, fisk, { dur: 7 });
        await m.say('DEKE', 'Saint wants to know what she put in the box this week.', { ch: deke.ch });
        await m.say('FISK', 'Saint can read about it in the papers, like everybody else. Eventually.', { ch: fisk.ch });
        await m.say('DEKE', 'He\'s paying you for eventually?', { ch: deke.ch });
        m.frame('cu', fisk, deke, { dur: 4 });
        await m.say('FISK', 'He\'s paying me for not mentioning him to Ms Lang. It\'s a different rate.', { ch: fisk.ch });
        await m.say('VALE', 'Everyone in this city is following someone, Mister Cross. It\'s the only thing that keeps the traffic moving.', { fx: 'phone' });
      }, { stop: true });
      // ---- the clone: twenty seconds, close enough to smell the pastry, without Deke's man seeing you
      const sn = stealth(m, [{ ped: goon, yaw: cf.faceYaw - Math.PI / 2 }], { range: 11, half: 0.6, onSpotted: () => m.radio('THUG', 'Deke! Deke, that\'s the wheelman! Right there!', null) });
      const nearT = at(cf, 6.2, 9.5);
      await reach(m, nearT, { r: 3.5, text: 'Get within <b>cloning range</b> of Fisk\'s table. Keep out of sight of Deke\'s man.', onFoot: true, as: 'spot' });
      let k = 0; const R = 11; // (all of the spot he is sent to is in range)
      m.objective('Stay close while the cloner copies <u>Fisk\'s</u> phone.');
      await m.until(() => {
        const d = dist2(P.x, P.z, fisk.x, fisk.z);
        if (d < R && !sn.spotted) k = Math.min(1, k + G.dt * (G.timeScale ?? 1) / 20); else if (d >= R) k = Math.max(0, k - G.dt * 0.05);
        m.meter(d < R ? 'CLONING' : 'OUT OF RANGE', k, d < R ? '#7ad0ff' : '#ff5a3a', d >= R);
        return k >= 1 || sn.spotted;
      });
      m.meter(null); sn.stop();
      // ---- warm phone
      await scene(m, async () => {
        m.frame('cu', fisk, deke, { dur: 5 });
        await m.say('FISK', 'Ow. Why is my phone warm? Why is it warm, it\'s never warm.', { ch: fisk.ch });
        m.frame('cu', deke, fisk, { dur: 4 });
        deke.ch.expr = 'angry';
        await m.say('DEKE', 'Because somebody\'s in it.', { ch: deke.ch });
        m.frame('ecu', deke, P, { dur: 4 });
        await m.say('DEKE', 'Legend. Of course it\'s you.', { ch: deke.ch });
      });
      m.unpin(fisk); fisk.ch.weapon = 'none'; fisk.goTo(fk.v.x, fk.v.z, true, (p) => { p.enterVehicle(fk.v, 0); fk.drv.haltT = 0; fk.drv.driveTo(mp.street.x, mp.street.z, 20); }, 1.4);
      deke.invincible = true; deke.goTo(at(cf, 2, -30).x, at(cf, 2, -30).z, true, (p) => p.exitOut(), 2); m.later(0.8, () => m.cutaway(deke, { dur: 2.2, lookH: 1.4 }));
      goon.hostile = true; goon.attack(P);
      const u = gangCar(m, 'warden', cf.street.x - cf.dir.z * 140, cf.street.z + cf.dir.x * 140, cf.parkYaw + Math.PI, 'hale', ['smg', 'pistol', 'pistol']);
      arriveAndDeploy(u, tb.x + cf.dir.x * 7, tb.z + cf.dir.z * 7, 22); m.later(2.5, () => m.cutaway(u.v, { dur: 2.4 }));
      m.banter([['VALE', 'I have it. I have all of it. Mister Cross, whatever is happening, I would like it to stop happening near my phone.', { fx: 'phone' }]]);
      m.objective('Deke\'s crew is coming. <b>Get clear</b> of Sixth Street.');
      await m.until(() => [goon, ...u.crew].every((c) => c.dead || c.removed) || dist2(P.x, P.z, cf.front.x, cf.front.z) > 230);
      await m.loseWanted();
      await m.phone('VALE', [['VALE', 'I\'m inside his phone. He has nine hundred photographs of his own motorcycle, and one of his mother.'], ['VINCENT', 'And the time lock?'], ['VALE', 'Likes him very much. Now it likes me. Come in on Friday and meet the crew. Bring Deke\'s regards, if he sent any.']]);
      m.reward(2500, 60);
    } }, { requires: ['halloran'], giver: valeAt('feeding quarters into a dead pinball machine in the doorway', [['VALE', 'Mister Cross. Do you know what a time lock is afraid of? Nothing. It\'s why I like them.']], { anim: 'idle' }) });

  // ---------------------------------------------------------------- setup 2 · HOT WORK
  add({ id: 'hotwork', title: 'Hot Work', sub: 'Harbor Road', act: 'Act Two', passNote: 'Meridian\'s core drill, parked behind a bowling alley.',
    onPass: () => S.after('hotwork'), restart: backToLanes,
    async run(m) {
      const P = m.P;
      let drill = null;
      if (m.before(1)) {
        if (P.inVehicle) P.leaveVehicle(true);
        G.sky.setTime(21.8); G.sky.locked = true;
        await inside(m, 'hideout', HIDEOUT, async (I, X, Z) => {
          redraw('h2', S, {}, { notes: ['30 in. reinforced (I specified it)', 'Meridian core drill', 'Harbor Rd · laydown yard'] });
          const vale = xcast(m, 'vale', X + 4.2, Z + 16.5, 0); m.seat(vale, X + 4.2, Z + 16.6, Math.PI, { y: 0.45 }); vale.ch.weapon = 'phone';
          m.put(P, X + 6.4, Z + 13.6, -2.4);
          m.shot({ x: X + 9.2, y: 1.3, z: Z + 11.2 }, { x: X + 4.6, y: 1.1, z: Z + 16.4 }, { to: { x: X + 8.4, y: 1.4, z: Z + 12.4 }, dur: 9, fov: 38, sway: 0.3, light: vale });
          await m.fade(0, 0.6);
          await m.talk({ VINCENT: P, VALE: vale }, [
            ['VALE', 'The back wall of the Calloway vault sits against the old steam tunnel under Crown Avenue. Thirty inches of reinforced concrete. I specified it. I was very pleased with myself.', { shot: 'hold' }],
            ['VINCENT', 'And now you need to go through it.', { shot: 'cu' }],
            ['VALE', 'There is one drill in this state that will. Meridian bought it to sink the harbour pilings, and Saint Hale\'s men sleep next to it.', { shot: 'cu' }],
            ['VINCENT', 'Sleep?', { shot: 'cu' }],
            ['VALE', 'They\'ll wake up. They always wake up. Bring it back in one piece. The drill, Mister Cross. The men are optional.', { shot: 'ecu', gest: '', expr: 'smile' }],
          ], { face: false });
        });
        m.checkpoint(1, 'Starlite Lanes');
      }
      // ---- the quay at night
      const site = SITE, E = [];
      drill = m.vehicle('bulldog', site.x, site.z + 6, Math.PI, { color: 0xd86a28, lights: true }); drill.locked = true; drill.maxHealth = drill.health = 1900; // four tons of it
      for (const [ox, oz, t, yw] of [[-8, -10, 'atlas', 0.2], [10, -4, 'atlas', -0.3], [-12, 14, 'packrat', 1.4], [12, 18, 'bulldog', 2.8], [0, -22, 'atlas', 1.6], [-4, 28, 'packrat', 0]]) { const v = m.vehicle(t, site.x + ox, site.z + oz, yw, { color: t === 'atlas' ? 0xd86a28 : 0x5a5e64 }); v.locked = true; }
      for (const [ox, oz, w] of [[-6, -4, 'smg'], [6, 2, 'pistol'], [-10, 8, 'shotgun'], [8, 12, 'smg'], [2, -14, 'rifle'], [-4, 20, 'pistol'], [12, -12, 'pistol']]) { const e = m.enemy(site.x + ox, site.z + oz, 'hale', w, { guard: true }); e.alertRange = 26; E.push(e); }
      if (m.before(2)) {
        m.chatter([4, [['VALE', 'The drill sits on an orange pickup. You will know it. It is the only orange thing in Port Valencia that isn\'t a traffic cone.', { fx: 'phone' }], ['VINCENT', 'How many men?'], ['VALE', 'Seven, if Meridian is paying them. Twelve, if Saint is. He likes round numbers and he hates counting.', { fx: 'phone' }]]]);
        await reach(m, { x: site.x - 70, z: site.z }, { r: 14, text: 'Get to the <b>Harbor Renewal site</b> on the quay.', as: 'arrive' });
        m.stopChatter();
        m.checkpoint(2, 'Harbor Road');
      }
      // arrival: a look down the quay at what you are walking into
      await scene(m, async () => {
        m.shot({ x: site.x - 38, y: 7, z: site.z - 26 }, { x: site.x, y: 1.5, z: site.z }, { to: { x: site.x - 30, y: 4.5, z: site.z - 20 }, dur: 6, fov: 38, sway: 0.25, light: null });
        await m.say('VINCENT', 'Seven. Meridian\'s paying.');
        m.carShot(drill, 'front', { dur: 4 });
        await m.say('VALE', 'There she is. Two hundred horsepower of disrespect.', { fx: 'phone' });
      }, { stop: true });
      m.help('The quay is all parked machinery. Use the trucks for cover.', 7);
      await m.killAll(E, 'Take the quay from <u>Hale\'s men</u>.');
      drill.locked = false;
      await m.enterVehicle(drill, 'Take the <b>drill truck</b>.');
      // the floodlights, and the gate they shut on you
      const gp = roadNear(site.x - 60, site.z - 40), gate = m.vehicle('warden', gp.x, gp.z, Math.PI / 2, { color: 0x101014 }); gate.locked = true;
      await scene(m, async () => {
        G.cam.shake(0.3); if (G.audio) G.audio.play('wanted', 0.5);
        m.carShot(drill, 'driver', { dur: 5 });
        await m.say('THUG', 'Lock the quay! Nobody leaves with that drill! Deke says burn it before it leaves!', { fx: 'radio' });
        m.shot({ x: gp.x + 8, y: 2.2, z: gp.z + 10 }, { x: gate.x, y: 1.0, z: gate.z }, { dur: 4, fov: 34, sway: 0.5, light: null });
        await m.say('VINCENT', 'They parked a truck across the road. That\'s adorable.');
      }, { stop: true });
      m.checkpoint(3, 'The drill');
      m.failIf(() => drill.dead || drill.exploded || drill.inWater, 'The drill was destroyed.');
      m.leash(() => (P.vehicle === drill ? 0 : dist2(P.x, P.z, drill.x, drill.z)), 60, 'You left the drill.', 'You are leaving the <b>drill</b> behind. <b>Go back.</b>');
      const u1 = gangCar(m, 'mesa', site.x - 140, site.z - 160, 0.5, 'hale', ['smg', 'pistol']), u2 = gangCar(m, 'warden', site.x - 150, site.z + 170, 2.6, 'hale', ['smg', 'rifle']);
      chase(m, u1); chase(m, u2); m.later(2, () => m.cutaway(u1.v, { dur: 2.4 }));
      m.chatter([3, [['VALE', 'Mister Cross. That drill weighs four tons. It does not corner. It negotiates.', { fx: 'phone' }], ['VINCENT', 'I\'m negotiating.']], 10, [['VALE', 'Do not take the bridge. Do not take anything with a weight limit. Come home by the flat roads, like a pensioner.', { fx: 'phone' }]]]);
      await reach(m, HIDEOUT.park, { r: 7, text: 'Bring the drill to <b>Starlite Lanes</b>. Shake Hale\'s men first.', vehicle: drill, stop: true, as: 'arrive' });
      await m.until(() => [u1, u2].every((u) => u.crew.every((c) => c.dead || c.removed || dist2(c.x, c.z, P.x, P.z) > 80)));
      await m.loseWanted();
      m.stopChatter(); m.fails.length = 0; P.leaveVehicle(true); drill.locked = true;
      await scene(m, async () => {
        const v0 = at(HIDEOUT, 1.4, 2.4), vale = xcast(m, 'vale', v0.x, v0.z, HIDEOUT.faceYaw); const pp = at(HIDEOUT, 3.6, 0.6); m.put(P, pp.x, pp.z); face(P, vale); face(vale, drill);
        m.shot({ x: drill.x + 4, y: 1.4, z: drill.z + 5 }, { x: vale.x, y: 1.5, z: vale.z }, { dur: 6, fov: 34, sway: 0.4, light: vale });
        await m.say('VALE', 'Hello, gorgeous.', { ch: vale.ch });
        m.frame('cu', P, vale, { dur: 4 });
        await m.say('VINCENT', 'Thank you.');
        m.frame('cu', vale, P, { dur: 4 });
        await m.say('VALE', 'I was talking to the drill.', { ch: vale.ch, expr: 'smile' });
      }, { stop: true });
      m.reward(3000, 70);
    } }, { requires: ['insideman'], giver: valeAt('measuring the door frame of the bowling alley with a tape, frowning at it', [['VALE', 'Thirty inches. I said thirty, and they poured thirty. Nobody listens to me except concrete.']], { anim: 'idle' }) });

  // ---------------------------------------------------------------- the score · SAFE DEPOSIT
  add({ id: 'deposit', title: 'Safe Deposit', sub: 'First Calloway Trust', act: 'Act Two', passNote: 'Box 4410: Lang\'s leash, and the note on Cross Auto.',
    onPass: () => S.after('deposit'), restart: backToLanes,
    async run(m) {
      const P = m.P, bk = BANK, T = G.interiors.T.bank, X = T.x0, Z = T.z0, D = HX.doors.bank;
      const H = m.data.h2 || (m.data.h2 = { haul: 0 });
      let alarm = false, gateBox = null;
      m.onCleanup(() => { if (D) D.clear(); HX.alarmOff('bank'); if (gateBox) G.col.removeBox(gateBox); });
      alarmLoop(m, 'bank', () => alarm && P.interior && P.interior.id === 'bank');
      // ---- the board
      if (m.before(1)) {
        if (P.inVehicle) P.leaveVehicle(true);
        await inside(m, 'hideout', HIDEOUT, async (I, X0, Z0) => {
          redraw('h2', S, {}, {});
          const vale = atBoard(m, X0, Z0);
          const hollis = xcast(m, 'hollis', X0 + 14.4, Z0 + 6.0, Math.PI / 2), rudy = xcast(m, 'rudy', X0 + 21.6, Z0 + 7.2, -2.0);
          const lucia = xcast(m, 'lucia', X0 + 21.2, Z0 + 5.6, -Math.PI / 2), neil = xcast(m, 'neil', X0 + 16.2, Z0 + 7.4, 0.3), wes = xcast(m, 'wes', X0 + 12.2, Z0 + 9.4, 2.2, { anim: 'phone' });
          m.seat(lucia, X0 + 21.2, Z0 + 5.6, -Math.PI / 2, { y: 0.42 }); m.seat(neil, X0 + 16.2, Z0 + 7.5, Math.PI, { y: 0.42 }); neil.ch.weapon = 'phone';
          const dutch = S.flags.dutchCrew ? xcast(m, 'dutch', X0 + 23.4, Z0 + 9.2, -2.6) : null;
          m.shot({ x: X0 + 9.6, y: 2.4, z: Z0 + 13 }, { x: X0 + 18, y: 1.4, z: Z0 + 4 }, { to: { x: X0 + 12, y: 2.0, z: Z0 + 10.4 }, dur: 10, fov: 46, sway: 0.3, light: vale });
          await m.fade(0, 0.6); sting('rise');
          const A = { VINCENT: P, VALE: vale, LUCIA: lucia, WES: wes, HOLLIS: hollis, RUDY: rudy, NEIL: neil }; if (dutch) A.DUTCH = dutch;
          m.stage(A, { face: false, noMaster: true });
          await m.d('VALE', 'The Halberd Royal. Twenty-two tons of door. I drew it in nineteen ninety-eight and I have never once been allowed to open it.', { shot: 'hold', gest: 'point' });
          if (S.flags.h1 && S.flags.h1.approach === 'loud') await m.d('VALE', 'Last time you blew my door off its hinges. This one weighs twenty-two tons, so I would take it as a personal favour if you didn\'t.', { shot: 'cu', to: 'VINCENT' });
          else await m.d('VALE', 'Last time they loaded your truck for you and asked you to sign. Nobody at the Calloway will be that polite.', { shot: 'cu', to: 'VINCENT' });
          await m.d('VINCENT', 'Everybody\'s here.', { shot: 'cu', to: 'VALE' });
          await m.d('RUDY', 'Benny says hi. I didn\'t tell Benny anything. He just says hi in general.', { shot: 'cu', to: 'VINCENT', gest: 'wave' });
          await m.d('HOLLIS', 'Vale said there\'d be a bank. I like banks. They\'re quiet, they\'re clean, and everyone in them already feels robbed.', { shot: 'cu', to: 'VINCENT' });
          if (dutch) await m.d('DUTCH', 'Hotshoe! You never said your friends rob banks. I\'d have come to more of your parties.', { shot: 'cu', to: 'VINCENT', gest: 'wave' });
          await m.d('VALE', 'Two ways into my vault. At night, through the steam tunnel, with the drill and Mister Fisk\'s phone. Or in daylight, through the front door, with the drill and a great deal of shouting.', { shot: boardShot(m), to: 'VINCENT' });
          let c = H.approach === 'loud' ? 1 : 0;
          if (!H.approach) c = await m.choice('THE APPROACH', [
            { label: 'QUIET — After hours. Up through the steam tunnel.', hint: 'Stealth · Fisk\'s clone opens the time lock · Fewer boxes' },
            { label: 'LOUD — Opening hours. Masks, the lobby, the drill on the door.', hint: 'Hostages · Police siege · Every box you can carry' },
          ]);
          H.approach = c === 0 ? 'quiet' : 'loud';
          if (c === 0) { await m.d('VINCENT', 'We go up through the floor.', { shot: 'cu', to: 'VALE' }); await m.d('VALE', 'Like rats, Mister Cross. Very well-paid rats.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }); }
          else { await m.d('VINCENT', 'We walk in the front.', { shot: 'cu', to: 'VALE' }); await m.d('VALE', 'Then wear a mask, and don\'t say anything clever. Hostages remember clever.', { shot: 'cu', to: 'VINCENT' }); }
          const pick = H.crew || await pickCrew(m, S, 'h2', {
            lucia: [['LUCIA', 'Same as before. Clean car, quiet street, my book. I\'m on chapter nine. Somebody dies in chapter ten.', { shot: 'cu', to: 'VINCENT' }]],
            wes: [['WES', 'Second job! I\'m basically staff now. Can I get a lanyard? I\'d love a lanyard.', { shot: 'cu', to: 'VINCENT', gest: 'wave' }]],
            dutch: [['DUTCH', 'I\'ll have a car round the corner that does nought to sixty before the alarm finishes its first syllable.', { shot: 'cu', to: 'VINCENT' }]],
            hollis: [['HOLLIS', 'I\'ll take the lobby. People listen to me. It\'s the size. I\'ve never once had to raise my voice in a bank.', { shot: 'cu', to: 'VINCENT' }]],
            rudy: [['RUDY', 'I\'ve been practising. The hostage voice. Everybody on the floor, nobody be a hero. You want to hear it?', { shot: 'cu', to: 'VINCENT', gest: 'point' }], ['VINCENT', 'No.', { shot: 'cu', to: 'RUDY' }]],
            izzy: [['IZZY', 'Fisk\'s phone is very chatty. It told me his PIN, his ex-wife\'s birthday, and that he\'s afraid of geese. Thirteen percent.', { fx: 'phone', shot: () => m.frame('cu', vale, null, { dur: 5 }) }]],
            neil: [['NEIL', 'I\'ve been reading about the Halberd Royal. There\'s a forum.', { shot: 'cu', to: 'VINCENT' }], ['VALE', 'I wrote the forum, Neil. Under a pseudonym.', { shot: 'cu', to: 'NEIL', gest: '' }]],
          });
          H.crew = pick;
          await m.d('VALE', 'One more thing. Box four four one oh is Lang\'s. Everything else in that room belongs to people who should have hidden it better.', { shot: 'cu', to: 'VINCENT', expr: 'smile' });
        });
        m.checkpoint(1, 'The crew');
      }
      const pick = H.crew, proG = CREW[pick.gunman].pro, proH = CREW[pick.hacker].pro, proD = CREW[pick.driver].pro, quiet = H.approach === 'quiet';
      S.flags.h2 = { approach: H.approach, ...pick };
      if (quiet) G.sky.setTime(23.4); else G.sky.setTime(11.2); G.sky.locked = true;
      // ---- the drive: the drill truck, the crew, Crown Avenue
      let car = null, gun = null;
      const crewUp = (v) => { gun = crewAlly(m, pick.gunman, v.x + 2, v.z + 2, proG ? 'rifle' : 'smg', proG); gun.showWeapon(false); gun.enterVehicle(v, 1); };
      const there = quiet ? at(bk, 16, -14) : at(bk, 9, -10);
      if (m.before(2)) {
        car = m.vehicle('bulldog', HIDEOUT.park.x, HIDEOUT.park.z, HIDEOUT.parkYaw, { color: 0xd86a28, parked: false });
        P.enterVehicle(car, true); crewUp(car);
        const L = [];
        if (pick.gunman === 'hollis') L.push(['HOLLIS', 'You know what I like about you, Cross? You don\'t talk on the way in.'], ['VINCENT', 'You\'re talking.'], ['HOLLIS', 'I\'m nervous. I talk when I\'m nervous. I\'m usually very interesting.']);
        else L.push(['RUDY', 'Okay, so the mask. Do I go skull, or do I go president? Benny says skull is played out.'], ['VINCENT', 'You don\'t go anything. Vale bought the masks.'], ['RUDY', 'What kind?'], ['VINCENT', 'Plain.'], ['RUDY', 'That\'s so much scarier. That\'s genius.']);
        if (proH) L.push(['IZZY', 'Fisk\'s twin is awake. The time lock thinks it\'s Friday, and that he\'s wonderful.', { fx: 'phone' }]);
        else L.push(['NEIL', 'Quick question. When the vault opens, can I see it? I\'ve read so much about it.'], ['VINCENT', 'You\'re in the van.'], ['NEIL', 'From the van, then. Spiritually.']);
        if (pick.driver === 'wes') L.push(['WES', 'Switch car is in position and I have not moved it. I\'ve been staring at it for an hour. I\'m not blinking.', { fx: 'phone' }]);
        else if (pick.driver === 'dutch') L.push(['DUTCH', 'Car\'s in place, Hotshoe. Behind the florist. I bought you some carnations, as cover.', { fx: 'phone' }]);
        else L.push(['LUCIA', 'In place. There\'s a black Warden on the corner of Crown and Fifth that\'s been parked too long. Probably nothing.', { fx: 'phone' }]);
        if (S.flags.raceWon) L.push(['VINCENT', 'Don\'t touch the radio.'], [proG ? 'HOLLIS' : 'RUDY', 'Why?'], ['VINCENT', 'Last time I raced, I listened to a man shout about money for twenty minutes. I\'d like the quiet.']);
        m.failIf(() => car.dead || car.exploded, 'The drill truck was destroyed.');
        m.chatter([2, L]);
        await reach(m, there, { r: 10, text: quiet ? 'Take the drill to the <b>steam vent on Crown Avenue</b>, behind the bank.' : 'Pull up outside the <b>First Calloway Trust</b>.', vehicle: car, as: 'arrive' });
        m.stopChatter();
        m.checkpoint(2, 'Crown Avenue');
      }
      if (!car) { const pv = P.vehicle; car = pv && (pv.type === 'bulldog' || !m.before(4)) ? pv : m.vehicle('bulldog', P.x + 3, P.z, P.yaw, { color: 0xd86a28, parked: false }); if (P.vehicle !== car) P.enterVehicle(car, true); crewUp(car); }
      if (m.before(3)) {
      // ---- going in
      m.policeOff(true); G.police.clear();
      const ox = car.x, oz = car.z; let carBack = () => {};
      if (quiet) {
        await scene(m, async () => {
          m.carShot(car, 'front', { dur: 5 });
          await m.say('VALE', 'Manhole cover by the kerb. The tunnel runs under the bank\'s back wall. Mind your heads, it was built by short men in nineteen twelve.', { fx: 'phone' });
          if (G.audio) G.audio.play('door', 0.8);
          m.shot({ x: car.x + 6, y: 0.6, z: car.z + 4 }, { x: car.x, y: 0.3, z: car.z }, { dur: 3, fov: 40, sway: 0.4, light: null });
          await m.wait(1.4);
        }, { stop: true });
      } else {
        await scene(m, async () => {
          if (P.inVehicle) P.leaveVehicle(true); if (gun.vehicle) gun.leaveVehicle(1);
          const d0 = at(bk, 2.4, -1), d1 = at(bk, 2.4, 1);
          m.put(P, d0.x, d0.z, bk.faceYaw + Math.PI); m.put(gun, d1.x, d1.z, bk.faceYaw + Math.PI);
          m.shot({ x: bk.door.x + bk.dir.x * 9 + bk.dir.z * 5, y: 0.9, z: bk.door.z + bk.dir.z * 9 - bk.dir.x * 5 }, { x: bk.door.x, y: 1.6, z: bk.door.z }, { dur: 5, fov: 36, sway: 0.6, light: null });
          await m.say('VINCENT', 'Masks.');
          if (proG) await m.say('HOLLIS', 'After you.'); else await m.say('RUDY', 'Oh my God. Okay. Okay. Masks.');
        }, { stop: true });
      }
      await m.fade(1, 0.4);
      if (P.inVehicle) P.leaveVehicle(true); if (gun.vehicle) gun.leaveVehicle(1); const kept = stash(m, car, { x: ox, z: oz }); carBack = () => { car = kept(); };
      G.interiors.enter('bank', bk, true); m.onCleanup(() => { if (P.interior && P.interior.id === 'bank') G.interiors.leave(true); });
      D.reset(); D.show(true);
      gateBox = G.col.addBox(X + 13.4, Z + 11.9, X + 16.6, Z + 12.1, 0, 2.7);
      const guards = [], civs = [];
      const neilP = pick.hacker === 'neil' && !quiet ? xcast(m, 'neil', X + 15, Z + 32.4, Math.PI) : null; if (neilP) neilP.ch.weapon = 'phone';
      const loot = (what) => { H.haul++; if (G.audio) G.audio.play('cash', 0.6); G.hud.pickupText(what); };
      const boxes = [[10.6, 2.6, 'Box 1180 · bearer bonds'], [19.4, 2.6, 'Box 2207 · a velvet bag of stones'], [11.8, 1.5, 'Box 3312 · gold coins in a cigar tin'], [18.2, 1.5, 'Box 0914 · cash, and somebody\'s love letters']];
      if (quiet) {
        // up through the floor of the plant room
        m.put(P, X + 28.2, Z + 4.6, -Math.PI / 2); m.put(gun, X + 28.4, Z + 6.2, -Math.PI / 2); gun.followPlayer = false;
        await m.fade(0, 0.5);
        await scene(m, async () => {
          m.shot({ x: X + 25.6, y: 1.2, z: Z + 6.6 }, { x: X + 29.8, y: 0.8, z: Z + 4 }, { dur: 6, fov: 38, sway: 0.5, light: null });
          for (let i = 0; i < 4; i++) { if (G.particles) G.particles.burst('spark', X + 29.7, 0.7, Z + 4, 18, 6, 0.8); if (G.audio) G.audio.play('repair', 0.6); await m.wait(0.5); }
          await m.say('VALE', 'Thirty inches. I specified thirty. It took you eleven minutes. I need to sit down.', { fx: 'phone' });
          if (proG) await m.say('HOLLIS', 'Want me to carry you?'); else await m.say('RUDY', 'We\'re in the bank! Vin, we\'re literally inside a bank!');
        });
        // the antechamber: a guard on his round, another watching the monitors
        const ga = m.enemy(X + 11, Z + 10.4, 'hale', 'pistol', { kind: 'suit', name: 'Guard', hostile: false, guard: false }), gb = m.enemy(X + 4.4, Z + 3.4, 'hale', 'pistol', { kind: 'suit', name: 'Guard', hostile: false, guard: false }), gc = m.enemy(X + 6, Z + 14.4, 'hale', 'smg', { kind: 'suit', name: 'Guard', hostile: false, guard: false });
        guards.push(ga, gb, gc);
        const sn = stealth(m, [{ ped: ga, route: [{ x: X + 11, z: Z + 10.4 }, { x: X + 19.4, z: Z + 10.4 }] }, { ped: gb, yaw: Math.PI }, { ped: gc, route: [{ x: X + 6, z: Z + 14.4 }, { x: X + 24, z: Z + 14.4 }] }], { range: 10, half: 0.55, onSpotted: () => { m.radio('GUARD', 'Who\'s there? Hands! Show me hands!', null); } });
        gun.follow(2.4);
        m.help('A guard walks the antechamber. Wait for his back, then get to the <b>vault door</b> and let the clone talk to the time lock.', 9);
        await reach(m, { x: X + 15, z: Z + 8.2 }, { r: 2.2, text: 'Sneak to the <b>vault door</b>.', onFoot: true, as: 'spot' });
        // the clone talks to the lock
        const win = proH ? 30 : 18; let k = 0; m.timer(win, 'TIME LOCK');
        await m.until(() => { if (dist2(P.x, P.z, X + 15, Z + 8.2) < 4 && !sn.spotted) k += G.dt * (G.timeScale ?? 1); m.meter('HANDSHAKE', Math.min(1, k / 8), '#7ad0ff'); return k >= 8 || sn.spotted || m.timeLeft() <= 0; });
        m.meter(null); m.timer(null);
        if (sn.spotted || k < 8) {
          alarm = true;
          if (!proH) { await scene(m, async () => { m.frame('cu', P, null, { dur: 4 }); await m.say('NEIL', 'The time lock says I\'m not Fisk. Which is fair. I\'m not.', { fx: 'phone' }); await m.say('VINCENT', 'Open it anyway.'); await m.say('NEIL', 'Opening it angrily. That\'s louder.', { fx: 'phone' }); }); }
        }
        sn.stop();
        await scene(m, async () => {
          m.shot({ x: X + 15.6, y: 1.0, z: Z + 11.4 }, { x: X + 15, y: 2.0, z: Z + 6.9 }, { to: { x: X + 15.4, y: 1.3, z: Z + 10.2 }, dur: 7, fov: 42, sway: 0.3, light: null });
          const sw = swing(m, D, 5);
          await m.say('VALE', 'Twenty-two tons, and it moves like a curtain. Look at it, Mister Cross. Somebody tell me it\'s beautiful.', { fx: 'phone' });
          await sw;
          m.frame('cu', P, null, { dur: 3 });
          await m.say('VINCENT', 'It\'s beautiful.');
        });
        if (alarm) { for (const g of guards) if (!g.dead) { g.hostile = true; g.attack(P); } }
      } else {
        // the lobby: customers, tellers, two guards, and a very long two seconds
        for (const [x, z, k2] of [[6, 25, 'suit'], [9, 29, 'civ'], [21, 26, 'civ'], [24, 30, 'suit'], [14, 27, 'civ'], [5, 18, 'suit'], [12, 18, 'suit'], [20, 18, 'suit']]) civs.push(m.ped({ x: X + x, z: Z + z, yaw: rand(0, 6.28), kind: k2, role: 'civ', anim: 'idle', name: 'Customer' }));
        for (const [x, z] of [[3, 31], [27, 31]]) { const g = m.enemy(X + x, Z + z, 'hale', 'pistol', { kind: 'suit', name: 'Guard', hostile: false, guard: false }); guards.push(g); }
        m.put(P, X + 14, Z + 31.2, Math.PI); m.put(gun, X + 16.4, Z + 31.4, Math.PI); gun.showWeapon(true); m.armed = true; P.ch.weapon = 'rifle';
        await m.fade(0, 0.5);
        await scene(m, async () => {
          m.shot({ x: X + 15, y: 3.4, z: Z + 21 }, { x: X + 15, y: 1.4, z: Z + 31 }, { to: { x: X + 15, y: 2.6, z: Z + 23 }, dur: 6, fov: 44, sway: 0.5, light: null });
          if (G.audio) G.audio.gun('rifle', X + 15, 4, Z + 30, 1);
          for (const c of civs) c.cower(90);
          if (proG) await m.say('HOLLIS', 'Good morning. Everybody sit down on the nice floor. Nobody here is getting hurt today unless they volunteer.', { ch: gun.ch });
          else await m.say('RUDY', 'Everybody on the floor! Nobody be a hero! I said it! I finally said it!', { ch: gun.ch });
          m.frame('cu', P, null, { dur: 4 });
          await m.say('VINCENT', 'Keys to the gate. The man in the grey tie. Thank you.');
        });
        m.armed = false;
        for (const g of guards) { g.hostile = true; g.attack(P); }
        await m.killAll(guards, 'Deal with the <u>bank guards</u>.');
        // the gate
        await reach(m, { x: X + 15, z: Z + 13.4 }, { r: 2.2, text: 'Get to the <b>security gate</b> behind the tellers.', onFoot: true, as: 'door' });
        if (proH) await m.say('IZZY', 'Gate.', { fx: 'phone', dur: 1.2 }); else await m.say('NEIL', 'Gate. Gate gate gate. Okay, gate.', { dur: 2 });
        G.col.removeBox(gateBox); gateBox = null; if (G.audio) G.audio.play('door', 0.8);
        await reach(m, { x: X + 15, z: Z + 8.4 }, { r: 2.2, text: 'Set up the <b>drill</b> on the vault door.', onFoot: true, as: 'item' });
        alarm = true;
        // the siege begins
        await scene(m, async () => {
          m.shot({ x: X + 4, y: 2.6, z: Z + 33 }, { x: X + 1, y: 2.2, z: Z + 25 }, { dur: 4, fov: 38, sway: 0.7, light: null });
          if (G.audio) { G.audio.play('wanted', 0.7); G.audio.play('glass', 0.5); }
          await m.say('COP', 'This is the Port Valencia Police Department! The building is surrounded! Release the hostages and come out with your hands where we can see them!', { fx: 'mega' });
          m.frame('cu', P, null, { dur: 4 });
          await m.say('VINCENT', 'How long on the drill?');
          if (proH) await m.say('IZZY', 'Ninety seconds. I\'ve put their radios on a loop of a man reading the weather. That buys you thirty more.', { fx: 'phone' });
          else await m.say('NEIL', 'Ninety seconds. Roughly. In drill time. Which is like dog years, but for drills.', { ch: neilP ? neilP.ch : null });
        });
        const wv = waves(m, [
          { from: { x: X + 15, z: Z + 33 }, crew: ['smg', 'pistol'], faction: 'police', call: [['COP', 'Entry team, go! Go!', { fx: 'radio' }]] },
          { from: { x: X + 6, z: Z + 32 }, crew: ['rifle', 'smg'], faction: 'police', gap: proH ? 26 : 18 },
          { from: { x: X + 24, z: Z + 32 }, crew: ['smg', 'smg', 'pistol'], faction: 'police', gap: proH ? 26 : 18 },
          { from: { x: X + 15, z: Z + 33 }, crew: ['rifle', 'rifle'], faction: 'police', gap: 20 },
        ], { at: { x: X + 15, z: Z + 14 }, every: 20, first: proH ? 14 : 6, cutaway: false });
        const brain = allyBrain(m, [gun], 30);
        m.timer(proH ? 70 : 90, 'DRILL');
        m.objective('Hold the vault while the <b>drill</b> chews through the door.');
        let hitDone = false;
        await m.until(() => {
          if (!hitDone && m.timeLeft() < 40) { hitDone = true; m.later(0, () => crewHit()); }
          return m.timeLeft() <= 0;
        });
        async function crewHit() {
          await scene(m, async () => {
            m.put(gun, X + 14, Z + 13.2, Math.PI); m.frame('cu', gun, null, { dur: 6 });
            if (G.audio) G.audio.gun('rifle', X + 15, 1.4, Z + 24, 1);
            if (proG) { await m.say('HOLLIS', 'Took one in the shoulder. The bad one. I only had the one good one.', { ch: gun.ch }); await m.say('VINCENT', 'Can you shoot?'); await m.say('HOLLIS', 'Left-handed. Badly. Don\'t tell my sergeant.', { ch: gun.ch }); }
            else { m.pose(gun, 'kneel'); if (S.flags.rudyHits) await m.say('RUDY', 'Again! The same leg! What are the odds? Vin, what are the odds?', { ch: gun.ch }); else await m.say('RUDY', 'I\'m hit! The leg! Vin, they got my leg!', { ch: gun.ch }); S.flags.rudyHits = (S.flags.rudyHits || 0) + 1; await m.say('VINCENT', 'Better than yours if you stand up.'); m.pose(gun, 'idle'); }
          }).catch(() => {});
        }
        m.timer(null); m.clearFail(brain);
        await scene(m, async () => {
          m.shot({ x: X + 15.6, y: 1.0, z: Z + 11.4 }, { x: X + 15, y: 2.0, z: Z + 6.9 }, { to: { x: X + 15.4, y: 1.3, z: Z + 10.2 }, dur: 7, fov: 42, sway: 0.4, light: null });
          if (G.particles) G.particles.burst('spark', X + 15.6, 1.6, Z + 7.4, 40, 10, 1.2);
          const sw = swing(m, D, 4.5);
          await m.say('VALE', 'Twenty-two tons, and it moves like a curtain. Look at it, Mister Cross. Somebody tell me it\'s beautiful.', { fx: 'phone' });
          await sw;
          await m.say('VINCENT', 'It\'s beautiful. There\'s a SWAT team in the lobby.');
          await m.say('VALE', 'Yes, well. Nothing\'s perfect.', { fx: 'phone' });
        });
        for (const u of wv.units) for (const c of u.crew) if (!c.dead) guards.push(c);
        wv.stop();
      }
      // ---- the box room
      await reach(m, { x: X + 15.2, z: Z + 1.8 }, { r: 2.2, text: 'Open <b>box 4410</b>.', onFoot: true, as: 'item' });
      await scene(m, async () => {
        P.ch.weapon = 'phone'; m.armed = true;
        m.shot({ x: X + 13.6, y: 1.9, z: Z + 3.4 }, { x: X + 15.2, y: 1.6, z: Z + 0.8 }, { to: { x: X + 14.2, y: 1.7, z: Z + 2.8 }, dur: 5, fov: 34, sway: 0.4, light: P });
        await m.say('VINCENT', 'Councilmen. Judges. A deputy chief with a second family in Eastbrook.', { ch: P.ch });
        m.frame('cu', P, null, { dur: 6, push: 0.1 });
        await m.say('VINCENT', 'A file on Saint. It\'s thicker than the one on the Mayor.', { ch: P.ch });
        await m.say('VALE', 'Then he isn\'t her partner. He\'s her tenant.', { fx: 'phone' });
        m.frame('ecu', P, null, { dur: 6 });
        await m.say('VINCENT', 'And the note on Cross Auto. My father\'s signature. Sold to Meridian for one dollar.', { ch: P.ch });
        await m.say('VINCENT', 'He always said the place was worth at least five.', { ch: P.ch });
        m.armed = false; P.ch.weapon = 'none';
      });
      S.flags.crossNote = true;
      for (let i = 0; i < (quiet ? 2 : 4); i++) { const [bx, bz, what] = boxes[i]; await reach(m, { x: X + bx, z: Z + bz }, { r: 1.9, text: `Empty the <b>boxes</b> that belong to people who should have hidden things better (${i}/${quiet ? 2 : 4}).`, onFoot: true, as: 'item' }); loot(what); }
      // ---- out
      const brain2 = allyBrain(m, [gun], 30);
      if (quiet) {
        if (!alarm && !proH) {
          alarm = true;
          await scene(m, async () => {
            m.shot({ x: X + 20, y: 2.6, z: Z + 11 }, { x: X + 26, y: 1.3, z: Z + 5 }, { dur: 4, fov: 38, sway: 0.6, light: null });
            await m.say('GUARD', 'There\'s a hole in the plant room! There is a hole in the wall of the plant room!', { fx: 'radio' });
          });
        }
        for (const g of guards) if (!g.dead && alarm) { g.hostile = true; g.attack(P); }
        await reach(m, { x: X + 28.4, z: Z + 4.4 }, { r: 2.2, text: 'Back down the <b>steam tunnel</b>.', onFoot: true, as: 'door' });
      } else {
        await reach(m, { x: X + 15, z: Z + 31.6 }, { r: 2.4, text: 'Out through the <b>lobby</b>.', onFoot: true, as: 'door' });
      }
      m.clearFail(brain2);
      await m.fade(1, 0.4);
      G.interiors.leave(true, true); alarm = false; D.clear();
      for (const p of [...guards, ...civs, neilP]) if (p && !p.removed) G.peds.remove(p);
      carBack();
      P.teleport(car.x + 2, car.z, car.yaw); P.enterVehicle(car, true); gun.followPlayer = false; gun.enterVehicle(car, 1); gun.showWeapon(false);
      m.policeOff(false); G.police.setLevel(quiet ? (alarm || !proH ? 2 : 1) : 4); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
      await m.fade(0, 0.5);
      m.checkpoint(3, 'Out of the bank');
      } else { m.policeOff(false); G.police.setLevel(quiet ? 1 : 4); }
      let betrayed = !!(S.flags.h2 && S.flags.h2.betrayed);
      if (m.before(4)) {
      if (!quiet) {
        await scene(m, async () => {
          const Hh = G.police.heli; if (Hh) { Hh.x = P.x - 120; Hh.z = P.z - 80; Hh.y = 70; }
          m.shot({ x: P.x + 8, y: 1.0, z: P.z + 8 }, { x: P.x - 60, y: 40, z: P.z - 40 }, { toLook: { x: P.x, y: 6, z: P.z }, dur: 6, fov: 40, sway: 0.7, light: null });
          await m.say('DISPATCH', 'Suspects leaving the Calloway in an orange pickup. Air One, take the lead.', { fx: 'radio' });
          m.carShot(car, 'driver', { dur: 4 });
          await m.say('VINCENT', 'An orange pickup. We stole the one car in town you can see from space.');
        }, { fast: true });
      }
      // ---- the switch, and who is waiting at it
      const sw0 = roadNear(bk.door.x - 380, bk.door.z + 260), sw1 = roadNear(bk.door.x + 420, bk.door.z - 220);
      const at0 = proD ? sw1 : sw0, dk = gangCar(m, 'warden', sw0.x + 8, sw0.z + 6, 0.4, 'hale', ['smg', 'pistol', 'smg']); dk.drv.halt(99999);
      for (const c of dk.crew) c.hostile = false;
      if (proD) m.later(9, () => {
        m.banter(pick.driver === 'lucia' ? [['LUCIA', 'That Warden on Crown and Fifth. It moved to the switch. Three men in it, pretending to read. I\'ve moved us.', { fx: 'phone' }], ['VINCENT', 'Whose?'], ['LUCIA', 'Whoever reads that badly.', { fx: 'phone' }]] : [['DUTCH', 'Hotshoe, there\'s a black truck parked where my car was supposed to be, full of large men. I took the scenic route. Follow the carnations.', { fx: 'phone' }]]);
        m.cutaway(dk.v, { dur: 2.6 });
      });
      m.objective('Get to the <b>switch car</b>.');
      const sb = m.blip(at0, 'dest', 'Switch car', true), smk = m.marker({ x: at0.x, z: at0.z, r: 9, style: 'hidden', as: 'meet', inVehicle: 'only' });
      await m.until(() => dist2(P.x, P.z, at0.x, at0.z) < 11 && P.inVehicle && P.vehicle.speed < 5);
      m.unblip(sb); m.unmarker(smk);
      betrayed = false;
      if (proD) {
        await scene(m, async () => {
          m.carShot(car, 'driver', { dur: 7 });
          await m.say('SAINT', 'Vin. You moved the car.', { fx: 'phone' });
          await m.say('VINCENT', 'Somebody parked in my spot.');
          if (S.flags.saintDeal) await m.say('SAINT', 'I said partners. Partners share. I\'d hate to think you were keeping her leash for yourself.', { fx: 'phone' });
          else await m.say('SAINT', 'You told me you would get him out yourself. I am only trying to help. Bring me the box, and I\'ll stop helping.', { fx: 'phone' });
          await m.say('VINCENT', 'Goodnight, Marcus.');
        }, { stop: true });
      } else {
        // Wes is at the switch, and so is Deke
        betrayed = true;
        const wes = xcast(m, 'wes', at0.x + 3, at0.z + 1, 0, { anim: 'handsup' }), deke = castStory(m, 'deke', at0.x + 4.6, at0.z + 2.6, 0);
        face(deke, P); face(wes, P); deke.ch.weapon = 'pistol'; m.armed = true;
        for (const c of dk.crew) { if (c.vehicle) c.leaveVehicle(-1); }
        await scene(m, async () => {
          if (P.inVehicle) P.leaveVehicle(true);
          m.put(P, at0.x - 1.4, at0.z - 2, 0); face(P, deke);
          m.frame('two', deke, wes, { dur: 6 });
          await m.say('WES', 'Hi. So. These guys were here when I got here. I\'d like to give them one star.', { ch: wes.ch, expr: 'fear' });
          m.frame('cu', deke, P, { dur: 5 });
          await m.say('DEKE', 'Saint says thank you for the box, legend. He\'ll take it from here.', { ch: deke.ch });
          await m.say('VINCENT', 'Saint can ask nicely.');
          await m.say('DEKE', 'He did. This is nicely.', { ch: deke.ch, expr: 'angry' });
        }, { stop: true });
        m.armed = false; wes.stand('cower'); wes.cower(30);
        for (const c of dk.crew) { c.hostile = true; c.attack(P); } deke.invincible = true; deke.goTo(at0.x + 60, at0.z + 60, true, (p) => p.exitOut(), 2);
        const brain3 = allyBrain(m, [gun], 30);
        await m.killAll(dk.crew, 'Deke\'s crew want the box. <u>Keep it</u>.');
        m.clearFail(brain3);
        if (!wes.removed) { wes.idleAnim = 'idle'; }
      }
      S.flags.h2 = { ...S.flags.h2, betrayed };
      if (proD) { G.police.setLevel(Math.min(G.police.level, 1)); }
      // into the clean car either way
      const clean = m.vehicle('calder', at0.x + 4, at0.z - 3, car.yaw, { color: 0x2a4a7a, parked: false });
      await m.enterVehicle(clean, 'Get in the <b>clean car</b>. Leave the orange one.');
      if (!gun.dead) gun.enterVehicle(clean, 1);
      m.fails.length = 0; m.failIf(() => clean.dead || clean.exploded, 'The clean car was wrecked.'); torch(m, car);
      m.checkpoint(4, 'The switch');
      }
      m.chatter([2, proG ? [['HOLLIS', 'Your friend Saint. Is he the kind of friend who waits outside banks for you?'], ['VINCENT', 'He\'s the kind who sends someone.'], ['HOLLIS', 'I had a sergeant like that. We gave him a medal and a transfer.']] : [['RUDY', 'Who was that guy? The bald guy? He looked at me like I owed him money.'], ['VINCENT', 'Everybody owes Deke money. Deke just doesn\'t know which of us.']]]);
      await m.loseWanted('Lose the <b>cops</b>.');
      m.stopChatter();
      await reach(m, HIDEOUT.park, { r: 7, text: 'Take the boxes to <b>Starlite Lanes</b>.', stop: true, as: 'arrive' });
      m.fails.length = 0; if (P.inVehicle) P.leaveVehicle(true);
      // ---- the split
      const take = 60000 + H.haul * 28000, sp = split(take, pick);
      await inside(m, 'hideout', HIDEOUT, async (I, X0, Z0) => {
        redraw('h2', S, pick, { sub: 'DONE · $' + take.toLocaleString(), notes: ['4410: opened', 'Saint knew. How?'] });
        const vale = atBoard(m, X0, Z0), gm = xcast(m, pick.gunman, X0 + 21.4, Z0 + 6.4, -2.2);
        m.shot({ x: X0 + 15.4, y: 1.8, z: Z0 + 11 }, { x: X0 + 18.4, y: 1.5, z: Z0 + 4 }, { to: { x: X0 + 16, y: 1.7, z: Z0 + 9.6 }, dur: 9, fov: 40, sway: 0.3, light: vale });
        await m.fade(0, 0.6); sting('warm');
        const card = payoutCard(m, 'SAFE DEPOSIT · THE SPLIT', take, sp.rows);
        const A = { VINCENT: P, VALE: vale }; if (pick.gunman === 'hollis') A.HOLLIS = gm; else A.RUDY = gm;
        m.stage(A, { face: false, noMaster: true });
        await m.d('VALE', 'Bearer bonds, three kinds of stone, and the love letters of a man who sits on the zoning board. I\'m keeping the letters.', { shot: 'hold' });
        if (pick.gunman === 'hollis') await m.d('HOLLIS', 'I\'m going to buy my wife the house with the porch. She\'ll ask where the money came from. I\'ll say poker.', { shot: 'cu', to: 'VINCENT', expr: 'smile' });
        else await m.d('RUDY', 'Benny\'s going to be so mad. He\'s got a cousin who robs banks now. That\'s me. I\'m the cousin.', { shot: 'cu', to: 'VINCENT', gest: 'point' });
        await m.wait(1); card.remove();
        await m.d('VALE', 'Saint\'s man was waiting at the switch. He knew where we would come out.', { shot: 'cu', to: 'VINCENT', expr: 'neutral' });
        await m.d('VINCENT', 'He was paying Fisk. Fisk knew what was in the box. Saint just needed somebody stupid enough to open it.', { shot: 'cu', to: 'VALE' });
        await m.d('VALE', 'And are you? Stupid enough?', { shot: 'cu', to: 'VINCENT' });
        await m.d('VINCENT', 'I\'m the one holding it.', { shot: 'ecu', to: 'VALE', gest: '' });
        await m.d('VALE', 'Then hold it carefully. Leashes work at both ends.', { shot: 'two', to: 'VINCENT' });
      });
      m.reward(sp.mine, 110); m.extraReward = [H.haul + 1 + ' boxes', quiet ? 'The quiet way' : 'The loud way'];
      S.flags.h2 = { ...S.flags.h2, take, cut: sp.mine };
    } }, { requires: ['hotwork'], giver: valeAt('sitting on a crate of masks by the door, doing a crossword in pen', [['VALE', 'Seven letters, a thing you cannot put back. Don\'t answer that. Come inside.']], { anim: 'sit' }) });
}

// ====================================================================== ACT THREE · PROBABLE CAUSE
// the yacht lies along the north side of the Azure Pier head; the transformer sits at the land end of the pier
const YACHT_AT = { x: -213, z: 912 }, XFMR = { x: -14, z: 967 };
function showYacht(m) { const g = HX.yachtOut; if (!g) return; g.position.set(YACHT_AT.x, -0.4, YACHT_AT.z); g.rotation.y = Math.PI / 2; g.visible = true; m.onCleanup(() => { g.visible = false; }); }
function defineProbableCause(S) {
  const add = (def, o) => S.addMission(def, o);
  const PB = PIER_END;

  // ---------------------------------------------------------------- setup 1 · PLUS ONE
  add({ id: 'guestlist', title: 'Plus One', sub: 'Azure Beach', act: 'Act Three', passNote: 'Two hundred guests, and one plus one.',
    onPass: () => S.after('guestlist'), restart: backToLanes,
    async run(m) {
      const P = m.P;
      if (m.before(1)) {
        if (P.inVehicle) P.leaveVehicle(true);
        G.sky.setTime(19.6); G.sky.locked = true;
        await inside(m, 'hideout', HIDEOUT, async (I, X, Z) => {
          redraw('h3', S, {}, { notes: ['Stand-down: 11:04 PM, Hudson St.', 'Who gave the order?'] });
          const vale = atBoard(m, X, Z);
          m.shot({ x: X + 14.6, y: 1.7, z: Z + 9.6 }, { x: X + 18.6, y: 1.6, z: Z + 2.6 }, { to: { x: X + 15.4, y: 1.6, z: Z + 8.4 }, dur: 9, fov: 38, sway: 0.3, light: vale });
          await m.fade(0, 0.6); sting('low');
          await m.talk({ VINCENT: P, VALE: vale }, [
            ['VALE', 'The night your friend was shot, a dispatcher told every car in the Narrows to stand down. A captain told her. A phone call told him.', { shot: 'hold' }],
            ['VALE', 'Chief Brandt wrote that phone call down. He writes everything down, because he trusts nobody and remembers nothing.', { shot: 'cu' }],
            ['VINCENT', 'Where?', { shot: 'ecu', gest: '', expr: 'angry' }],
            ['VALE', 'In a ledger, in a safe, in the stateroom of a yacht called Probable Cause.', { shot: 'cu' }],
            ['VINCENT', 'He named his boat Probable Cause.', { shot: 'cu' }],
            ['VALE', 'He\'s very proud of it. It has never once left the pier. He gets seasick.', { shot: 'cu', gest: 'shrug' }],
            ['VALE', 'Saturday is the Police Benevolent gala. Two hundred guests, forty badges, and Hartigan and Bloom doing the canapes. Their van brings the staff uniforms and the guest list tonight.', { shot: 'two', gest: 'point' }],
            ['VINCENT', 'Then I\'ll sign for it.', { shot: 'cu' }],
            ['VALE', 'Mister Cross. You can be angry, or you can be careful. On Saturday I need careful. Tonight, I suppose, you can be what you like.', { shot: 'ecu', gest: '', expr: 'sad' }],
          ], { face: false });
        });
        m.checkpoint(1, 'Starlite Lanes');
      }
      // ---- the van, on its way down Ocean Drive
      const vs = roadNear(260, 760), van = m.driven('packrat', vs.x, vs.z, 0, { kind: 'worker', role: 'story', faction: 'civ', name: 'Driver', invincible: true }, { color: 0xf0f0ec });
      van.drv.ignoreTraffic = true; let gone = false; van.drv.driveTo(PB.street.x + 30, PB.street.z, 15, () => { gone = true; });
      van.v.invincible = false; van.v.maxHealth = van.v.health = Math.max(van.v.health, 900);
      const b = m.blip(van.v, 'target', 'Catering van', true);
      pace(m, van, 15);
      m.failIf(() => gone, 'The van reached the pier. The uniforms are aboard.');
      m.failIf(() => van.v.exploded || van.v.inWater, 'The van is a fireball of canapes.');
      m.chatter([2, [['VALE', 'White van, green writing, Hartigan and Bloom. It\'s on Ocean Drive, heading for the pier. Stop it somewhere the gala can\'t see.', { fx: 'phone' }], ['VINCENT', 'How hard?'], ['VALE', 'Hard enough to stop. Soft enough that the uniforms don\'t smell of smoke. Waiters do not smell of smoke.', { fx: 'phone' }]]]);
      m.objective('Stop the <u>catering van</u> before it reaches the pier. Don\'t burn it.');
      await m.until(() => van.v.health < van.v.maxHealth * 0.45 || (van.v.speed < 0.6 && van.v.age > 10 && dist2(P.x, P.z, van.v.x, van.v.z) < 9 && van.drv.stuckT > 0.5));
      m.unblip(b); m.fails.length = 0; van.drv.halt(99999); van.v.health = Math.max(van.v.health, 200); van.v.burning = 0;
      const drv = van.ped; drv.leaveVehicle(1); drv.invincible = false; drv.flee(P.x, P.z, 20);
      m.checkpoint(2, 'The van');
      // ---- the back doors
      if (P.inVehicle) P.leaveVehicle(true);
      const back = { x: van.v.x - Math.sin(van.v.yaw) * 3.6, z: van.v.z - Math.cos(van.v.yaw) * 3.6 };
      await reach(m, back, { r: 2.6, text: 'Open the <b>back of the van</b>.', onFoot: true, as: 'door' });
      const pip = xcast(m, 'pip', back.x + Math.sin(van.v.yaw) * 1.2, back.z + Math.cos(van.v.yaw) * 1.2, van.v.yaw + Math.PI, { anim: 'handsup' });
      await scene(m, async () => {
        face(P, pip); if (G.audio) G.audio.play('door', 0.8);
        m.frame('two', pip, P, { dur: 6 });
        await m.say('PIP', 'Don\'t shoot! I\'m only the server! I\'m only here because I can carry four plates!', { ch: pip.ch, expr: 'fear' });
        await m.say('VINCENT', 'Nobody\'s shooting. I need the uniforms. And the guest list.');
        m.frame('cu', pip, P, { dur: 5 });
        await m.say('PIP', 'You\'re robbing the canapes? There\'s eight hundred vol-au-vents in here!', { ch: pip.ch, anim: 'idle' });
        await m.say('VINCENT', 'Then I\'ll drive carefully.');
        pip.ch.weapon = 'phone';
        await m.say('PIP', 'Tablet. Two hundred names. And can I say, the plus ones are a disgrace. Look. Marcus Hale, plus one. He brought a plus one to a police gala.', { ch: pip.ch });
        m.frame('ecu', P, pip, { dur: 5 });
        await m.say('VINCENT', 'Saint\'s going.', { expr: 'angry' });
        if (S.flags.h2 && S.flags.h2.betrayed) await m.say('VINCENT', 'Last time he sent Deke to meet me. This time he\'s coming himself.');
        await m.say('PIP', 'He tips in cash and stares at the shrimp like they owe him money. Can I go now? I\'m taking a tray. I\'m taking two trays.', { ch: pip.ch });
      }, { stop: true });
      pip.ch.weapon = 'none'; pip.ch.weapon = 'bag'; pip.goTo(back.x + 40, back.z + 40, true, (p) => p.exitOut(), 2);
      // the van reports itself
      van.drv.release(); van.v.locked = false;
      await m.enterVehicle(van.v, 'Take the <b>van</b>.');
      G.police.setLevel(2); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
      m.radio('DISPATCH', 'All units, catering vehicle hijacked on Ocean Drive. White Packrat, green lettering. Proceed with caution, the vehicle contains food.', 'radio');
      m.failIf(() => van.v.exploded || van.v.dead, 'The van is a fireball of canapes.');
      await m.loseWanted('Lose the <b>cops</b>. Gently. Eight hundred vol-au-vents.');
      m.chatter([2, [['VALE', 'Have you got it?', { fx: 'phone' }], ['VINCENT', 'Uniforms, the list, a lot of pastry.'], ['VALE', 'Is Saint on the list?', { fx: 'phone' }], ['VINCENT', 'Plus one.'], ['VALE', 'Then we will be serving a man who wants us dead. Practise smiling.', { fx: 'phone' }]]]);
      await reach(m, HIDEOUT.park, { r: 7, text: 'Bring the van to <b>Starlite Lanes</b>.', vehicle: van.v, stop: true, as: 'arrive' });
      m.stopChatter(); m.fails.length = 0; P.leaveVehicle(true); van.v.locked = true;
      await scene(m, async () => {
        const v0 = at(HIDEOUT, 1.4, 2.6), vale = xcast(m, 'vale', v0.x, v0.z, HIDEOUT.faceYaw); const pp = at(HIDEOUT, 3.4, 1.0); m.put(P, pp.x, pp.z); face(P, vale); face(vale, P);
        await m.talk({ VINCENT: P, VALE: vale }, [
          ['VALE', 'Is that a vol-au-vent in your pocket?', { shot: 'two' }],
          ['VINCENT', 'There were eight hundred. Nobody\'s counting.', { shot: 'cu' }],
          ['VALE', 'Brandt is counting. Brandt counts everything. That\'s the point of him.', { shot: 'cu' }],
        ]);
      }, { stop: true });
      m.reward(2500, 80);
    } }, { requires: ['ashes'], giver: valeAt('sitting on the bonnet of her van, for once not smoking', [['VALE', 'How is she? Don\'t answer if it\'s bad.']], { anim: 'sit' }) });

  // ---------------------------------------------------------------- setup 2 · DEAD LIGHTS (rings you while you drive)
  add({ id: 'tidewater', title: 'Dead Lights', sub: 'Azure Pier', act: 'Act Three', passNote: 'At ten fifteen on Saturday, Azure Pier goes dark for four minutes.',
    onPass: () => S.after('tidewater'), restart: backToLanes,
    async run(m, opts) {
      const P = m.P;
      if (m.before(1)) {
        G.sky.setTime(Math.max(21.5, G.sky.hour < 6 ? 21.5 : G.sky.hour)); G.sky.locked = true;
        if (opts.byPhone) await m.phone('VALE', [['VALE', 'Are you driving? Good. Listen while you can\'t do anything stupid with your hands.'], ['VALE', 'The pier lights and the yacht\'s shore power run off one transformer, at the land end of Azure Pier. Put my timer on it, and on Saturday the whole pier goes dark for four minutes.'], ['VINCENT', 'Four minutes.'], ['VALE', 'Four minutes is a very long time in the dark. Brandt has private security on the pier all week. Off-duty police. Try not to make them on-duty.']]);
        else {
          if (P.inVehicle) P.leaveVehicle(true);
          m.cine(true); m.mood('night');
          const v0 = at(HIDEOUT, 1.6, -3.4), vale = xcast(m, 'vale', v0.x, v0.z, HIDEOUT.faceYaw, { anim: 'smoke' }), sp = at(HIDEOUT, 3.6, -1.2); m.put(P, sp.x, sp.z); face(P, vale); face(vale, P);
          vale.ch.weapon = 'phone';
          await m.talk({ VINCENT: P, VALE: vale }, [
            ['VALE', 'The pier lights and the yacht\'s shore power run off one transformer, at the land end of Azure Pier. Put my timer on it, and on Saturday the whole pier goes dark for four minutes.', { shot: 'two' }],
            ['VINCENT', 'Four minutes.', { shot: 'cu' }],
            ['VALE', 'Four minutes is a very long time in the dark. Brandt has private security on the pier all week. Off-duty police. Try not to make them on-duty.', { shot: 'cu', expr: 'smile' }],
          ]);
          vale.ch.weapon = 'none'; m.cine(false); m.mood(null); walkOff(m, vale);
        }
        m.chatter([4, [['VINCENT', 'You built the timer?'], ['VALE', 'I built it in nineteen seventy-nine for a science fair. It came second. The boy who won went into insurance.', { fx: 'phone' }], ['VINCENT', 'Did it ever work?'], ['VALE', 'It has never once not worked. That\'s why it came second. The judges found it boring.', { fx: 'phone' }]]]);
        await reach(m, { x: 30, z: 952 }, { r: 14, text: 'Get to <b>Azure Pier</b>.', as: 'arrive' });
        m.stopChatter();
        m.checkpoint(1, 'Azure Pier');
      }
      showYacht(m);
      if (P.inVehicle) P.leaveVehicle(true);
      // the pier at night: the yacht lit up like a wedding cake, two men walking a beat
      const g1 = m.enemy(XFMR.x - 4, XFMR.z + 6, 'police', 'pistol', { kind: 'suit', name: 'Security', hostile: false, guard: false }), g2 = m.enemy(-40, 946, 'police', 'pistol', { kind: 'suit', name: 'Security', hostile: false, guard: false });
      await scene(m, async () => {
        m.shot({ x: 10, y: 6, z: 990 }, { x: -120, y: 2, z: 940 }, { to: { x: 4, y: 4.5, z: 980 }, toLook: { x: YACHT_AT.x, y: 3, z: YACHT_AT.z }, dur: 7, fov: 36, sway: 0.2, light: null });
        await m.say('VINCENT', 'Lit up like a wedding cake, and it\'s never been to sea.');
        await m.say('VALE', 'The transformer is the green box by the boardwalk. Two men. They walk like they\'re paid by the hour.', { fx: 'phone' });
      }, { stop: true });
      const sn = stealth(m, [{ ped: g1, route: [{ x: XFMR.x - 4, z: XFMR.z + 6 }, { x: XFMR.x - 4, z: XFMR.z - 14 }] }, { ped: g2, route: [{ x: -40, z: 946 }, { x: -90, z: 946 }] }], { range: 12, half: 0.6, onSpotted: () => m.radio('COP', 'Hey! You! Step away from the box!', null) });
      const seen = m.failIf(() => sn.spotted, 'Brandt\'s security saw you at the transformer. They\'ll guard it now.');
      await reach(m, XFMR, { r: 2.4, text: 'Sneak to the <b>transformer</b> and plant Vale\'s timer.', onFoot: true, as: 'item' });
      m.clearFail(seen);
      await scene(m, async () => {
        m.pose(P, 'kneel'); m.frame('profile', P, null, { dur: 6 });
        await m.say('VALE', 'Ten fifteen. Not ten sixteen. Ten sixteen is when the Chief makes his toast, and I want him to make it in the dark.', { fx: 'phone' });
        m.pose(P, 'idle');
      }, { stop: true });
      sn.stop();
      m.checkpoint(2, 'The transformer');
      // Pruitt arrives. Vincent hears more than he came for
      const pc = m.driven('cruiser', 60, 952, -Math.PI / 2, { look: lookStory('pruitt'), kind: 'cop', role: 'story', faction: 'civ', name: 'Pruitt', invincible: true }, { color: 0x2a2c32, invincible: true });
      pc.drv.ignoreTraffic = true; pc.drv.setRoute(G.vehicles.list.some((v) => v !== pc.v && !v.removed && v.x > 10 && v.x < 58 && Math.abs(v.z - 952) < 2.6) ? [{ x: 50, z: 947.6 }, { x: 14, z: 947.6 }, { x: 8, z: 952 }] : [{ x: 8, z: 952 }], 10);
      // (the getaway car is usually left on this same bit of road: he pulls out round it, and if the road is blocked the cut to him covers the last few metres)
      let still = 0; await m.until(() => { still = Math.abs(pc.v.speed) < 0.6 ? still + G.dt : 0; return dist2(pc.v.x, pc.v.z, 8, 952) < 6 || still > 3; }, 12); pc.drv.halt(99999);
      if (dist2(pc.v.x, pc.v.z, 8, 952) > 9) { pc.v.x = 8; pc.v.z = 952; pc.v.yaw = -Math.PI / 2; pc.v.vx = pc.v.vz = 0; }
      const pr = pc.ped; pr.leaveVehicle(1);
      const hide = { x: XFMR.x + 1.4, z: XFMR.z + 2.4 }; m.put(P, hide.x, hide.z); m.pose(P, 'crouch');
      await scene(m, async () => {
        m.walk(pr, XFMR.x - 3, XFMR.z - 3, { wait: false });
        m.shot({ x: hide.x + 0.6, y: 0.9, z: hide.z + 1.6 }, { x: pr.x, y: 1.5, z: pr.z }, { lookEnt: pr, lookH: 1.5, dur: 7, fov: 30, sway: 0.7, light: null });
        await m.say('PRUITT', 'Chief wants the safe code changed every night until the gala. Every night. Like I got nothing else going on.', { ch: pr.ch });
        if (S.flags.photos === 'okafor') await m.say('PRUITT', 'I got an Internal Affairs hearing Monday because of some photographs. Of me. At work.', { ch: pr.ch });
        else if (S.flags.photos === 'saint') await m.say('PRUITT', 'Somebody sold Saint Hale pictures of me. He framed one. It\'s in his bathroom. I\'ve seen it.', { ch: pr.ch });
        else await m.say('PRUITT', 'Somebody\'s got pictures of me. Nobody\'s used them yet. That\'s worse. That\'s so much worse.', { ch: pr.ch });
        await m.say('PRUITT', 'And Saint\'s coming Saturday. Plus one. The Chief says sit him far from the bar and near a lifeboat.', { ch: pr.ch });
        m.frame('cu', P, null, { dur: 4 });
        await m.say('VINCENT', 'Near a lifeboat.', { dur: 1.8 });
      }, { stop: true });
      m.pose(P, 'idle');
      // a torch finds him anyway
      const E = [g1, g2].filter((e) => !e.dead);
      for (const [x, z] of [[-44, 954], [-60, 944], [4, 940], [10, 962]]) { const e = m.enemy(x, z, 'police', ['pistol', 'smg', 'shotgun'][E.length % 3], { kind: 'suit', name: 'Security', guard: false }); E.push(e); }
      for (const e of E) { e.hostile = true; e.alertRange = 50; e.attack(P); }
      pr.invincible = true; pr.goTo(pc.v.x, pc.v.z, true, (p) => { p.enterVehicle(pc.v, 0); pc.drv.haltT = 0; pc.drv.driveTo(200, 952, 20); }, 2);
      m.later(0.4, () => m.cutaway(pr, { dur: 2.2, lookH: 1.4 }));
      m.radio('PRUITT', 'Somebody\'s by the box! Light him up! Not the box! Don\'t shoot the box!', null);
      await m.killAll(E, 'Brandt\'s private security found you. <u>Deal with them</u>.');
      await m.loseWanted();
      await m.phone('VALE', [['VALE', 'Is it set?'], ['VINCENT', 'It\'s set. Pruitt\'s running the door on Saturday, and Saint is sitting near a lifeboat.'], ['VALE', 'Then we will be very polite to Sergeant Pruitt, and we will not be near the lifeboats.']]);
      m.reward(3000, 90);
    } }, { requires: ['guestlist'], giver: valeAt('holding a small brass timer up to the streetlight', [['VALE', 'Nineteen seventy-nine. Still keeps better time than the police.']], { anim: 'idle' }) });

  // ---------------------------------------------------------------- the score · PROBABLE CAUSE
  add({ id: 'probablecause', title: 'Probable Cause', sub: 'Azure Pier', act: 'Act Three', passNote: 'Brandt\'s ledger. Forty-one names and one phone call.',
    onPass: () => { S.flags.brandtLedger = true; S.after('probablecause'); }, restart: backToLanes,
    async run(m) {
      const P = m.P, T = G.interiors.T.yacht, X = T.x0, Z = T.z0, SD = HX.doors.yacht;
      const H = m.data.h3 || (m.data.h3 = { haul: 0 });
      let alarm = false;
      m.onCleanup(() => { if (SD) { SD.reset(); SD.show(false); } HX.alarmOff('yacht'); });
      alarmLoop(m, 'yacht', () => alarm && P.interior && P.interior.id === 'yacht');
      // ---- the board
      if (m.before(1)) {
        if (P.inVehicle) P.leaveVehicle(true);
        G.sky.setTime(20.4); G.sky.locked = true;
        await inside(m, 'hideout', HIDEOUT, async (I, X0, Z0) => {
          redraw('h3', S, {}, {});
          const vale = atBoard(m, X0, Z0);
          const hollis = xcast(m, 'hollis', X0 + 14.4, Z0 + 6.0, Math.PI / 2), rudy = xcast(m, 'rudy', X0 + 21.6, Z0 + 7.2, -2.0);
          const lucia = xcast(m, 'lucia', X0 + 21.2, Z0 + 5.6, -Math.PI / 2), neil = xcast(m, 'neil', X0 + 16.2, Z0 + 7.4, 0.3), wes = xcast(m, 'wes', X0 + 12.2, Z0 + 9.4, 2.2);
          const izzy = castStory(m, 'izzy', X0 + 23.6, Z0 + 4.2, -2.4);
          m.seat(lucia, X0 + 21.2, Z0 + 5.6, -Math.PI / 2, { y: 0.42 }); m.seat(neil, X0 + 16.2, Z0 + 7.5, Math.PI, { y: 0.42 }); neil.ch.weapon = 'phone';
          const dutch = S.flags.dutchCrew ? xcast(m, 'dutch', X0 + 23.4, Z0 + 9.2, -2.6) : null;
          m.shot({ x: X0 + 9.6, y: 2.4, z: Z0 + 13 }, { x: X0 + 18, y: 1.4, z: Z0 + 4 }, { to: { x: X0 + 12, y: 2.0, z: Z0 + 10.4 }, dur: 10, fov: 46, sway: 0.3, light: vale });
          await m.fade(0, 0.6); sting('rise');
          const A = { VINCENT: P, VALE: vale, LUCIA: lucia, WES: wes, HOLLIS: hollis, RUDY: rudy, NEIL: neil, IZZY: izzy }; if (dutch) A.DUTCH = dutch;
          m.stage(A, { face: false, noMaster: true });
          await m.d('IZZY', 'No names. But yes. I came in person. Rosa fed me every Sunday for a year.', { shot: 'cu', to: 'VINCENT', gest: '' });
          await m.d('VINCENT', 'Izzy.', { shot: 'cu', to: 'IZZY' });
          await m.d('IZZY', 'Don\'t make it weird.', { shot: 'ecu', to: 'VINCENT', gest: '' });
          await m.d('HOLLIS', 'Heard about your friend\'s diner. I don\'t need a cut for this one. I\'ll take it, I\'m not a saint. But I don\'t need it.', { shot: 'cu', to: 'VINCENT' });
          await m.d('RUDY', 'Benny ate at Rosa\'s once. He said the pie made him call his mother. Benny hates his mother.', { shot: 'cu', to: 'VINCENT' });
          await m.d('VALE', 'The yacht. Two ways. We go aboard as the catering staff and walk the ledger out on a silver tray. Or we wait for the lights to go, and we go up the gangway like the Navy.', { shot: boardShot(m), to: 'VINCENT', gest: 'point' });
          let c = H.approach === 'loud' ? 1 : 0;
          if (!H.approach) c = await m.choice('THE APPROACH', [
            { label: 'QUIET — Black tie. Serve the canapes, crack the safe in the dark.', hint: 'Stealth · Saint is aboard · The lights give you four minutes' },
            { label: 'LOUD — Boarding party. When the lights go, take the boat.', hint: 'Deck fight among the guests · Blow the safe · The whole pier comes for you' },
          ]);
          H.approach = c === 0 ? 'quiet' : 'loud';
          if (c === 0) { await m.d('VINCENT', 'We serve the canapes.', { shot: 'cu', to: 'VALE' }); await m.d('VALE', 'Hold the tray flat. Policemen notice a tilted tray.', { shot: 'cu', to: 'VINCENT' }); }
          else { await m.d('VINCENT', 'We take the boat.', { shot: 'cu', to: 'VALE' }); await m.d('VALE', 'Forty off-duty policemen and two hundred guests, Mister Cross. Mind the guests. The policemen can mind themselves.', { shot: 'cu', to: 'VINCENT' }); }
          const pick = H.crew || await pickCrew(m, S, 'h3', {
            lucia: [['LUCIA', 'I\'ll be at the land end in a black Vesta, reading. Nobody looks twice at a woman reading in a Vesta. They assume she\'s waiting for a husband.', { shot: 'cu', to: 'VINCENT' }]],
            wes: [['WES', 'Third job. Can I say something? I\'ve really grown here. My rating\'s down to four point six, but I\'ve grown.', { shot: 'cu', to: 'VINCENT' }]],
            dutch: [['DUTCH', 'Pier\'s got one way off it, Hotshoe. Lucky for you, I invented the other way off it in nineteen eighty-six.', { shot: 'cu', to: 'VINCENT' }]],
            hollis: [['HOLLIS', 'I\'ll carry the ice bucket. Nobody stops a man carrying ice.', { shot: 'cu', to: 'VINCENT' }]],
            rudy: [(S.flags.rudyHits || 0) >= 2 ? ['RUDY', 'I\'ve been shot in the leg twice working for you. I\'m doing this one for Rosa. And for my leg.', { shot: 'cu', to: 'VINCENT' }] : S.flags.rudyHits ? ['RUDY', 'I took one in the leg on the last job, and I\'d do it again. I\'m doing this one for Rosa.', { shot: 'cu', to: 'VINCENT' }] : ['RUDY', 'Two jobs and nobody\'s shot me. I\'m doing this one for Rosa. I\'d like to keep the streak.', { shot: 'cu', to: 'VINCENT' }]],
            izzy: [['IZZY', 'I\'ll be in the van at the end of the pier with Fisk\'s old phone and Brandt\'s new password. He uses his yacht\'s name. With a nine on the end.', { shot: 'cu', to: 'VINCENT' }]],
            neil: [['NEIL', 'I\'ve brought a laptop and a backup laptop. And a backup laptop for the backup. That\'s growth.', { shot: 'cu', to: 'VINCENT' }]],
          });
          H.crew = pick;
          await m.d('VALE', 'Ten fifteen, the lights go. You have four minutes of dark, and after that you have whatever you can carry.', { shot: 'two', to: 'VINCENT' });
        });
        m.checkpoint(1, 'The crew');
      }
      const pick = H.crew, proG = CREW[pick.gunman].pro, proH = CREW[pick.hacker].pro, quiet = H.approach === 'quiet';
      S.flags.h3 = { approach: H.approach, ...pick };
      G.sky.setTime(22.1); G.sky.locked = true;
      // ---- to the pier
      let car = null, gun = null;
      const crewUp = (v) => { gun = crewAlly(m, pick.gunman, v.x + 2, v.z + 2, proG ? 'rifle' : 'shotgun', proG); gun.showWeapon(false); gun.enterVehicle(v, 1); };
      if (m.before(2)) {
        car = m.vehicle(quiet ? 'packrat' : 'mesa', HIDEOUT.park.x, HIDEOUT.park.z, HIDEOUT.parkYaw, { color: quiet ? 0xf0f0ec : 0x1c1c22, parked: false });
        P.enterVehicle(car, true); crewUp(car);
        const L = [];
        if (pick.gunman === 'hollis') L.push(['HOLLIS', 'Waiter\'s jacket\'s too small. I look like a bear at a christening.'], ['VINCENT', 'Bears don\'t carry ice.'], ['HOLLIS', 'This one does.']);
        else L.push(['RUDY', 'Vin. If the Chief\'s there, can I hit him? Like, once? Not with a gun. With a tray.'], ['VINCENT', 'No.'], ['RUDY', 'A small tray.']);
        if (S.flags.jax === 'forgiven') L.push(['VINCENT', 'Jax is building me something heavy. He won\'t tell me what it weighs.'], proG ? ['HOLLIS', 'The ones who won\'t tell you have already weighed it.'] : ['RUDY', 'Like a tank? Is it a tank? Benny would lose his mind.'], ['VINCENT', 'Don\'t tell Benny.']);
        else L.push(['VINCENT', 'A kid I trusted put a tracker on my car. Rosa still asks if he\'s eating.'], proG ? ['HOLLIS', 'Is he?'] : ['RUDY', 'Is he, though?'], ['VINCENT', 'I don\'t know.']);
        if (proH) L.push(['IZZY', 'Pier camera\'s mine. Brandt\'s security are watching a very relaxing loop of seagulls.', { fx: 'phone' }]);
        else L.push(['NEIL', 'Pier camera is down. Or up. It\'s a status. I\'m in a status with it.', { fx: 'phone' }]);
        m.failIf(() => car.dead || car.exploded, 'The car was destroyed.');
        m.chatter([2, L]);
        await reach(m, { x: 20, z: 954 }, { r: 12, text: 'Get to <b>Azure Pier</b>. Ten fifteen.', vehicle: car, as: 'arrive' });
        m.stopChatter();
        m.checkpoint(2, 'Azure Pier');
      }
      if (!car) { car = P.vehicle || m.vehicle('mesa', P.x + 3, P.z, P.yaw, { color: 0x1c1c22, parked: false }); if (P.vehicle !== car) P.enterVehicle(car, true); crewUp(car); }
      if (m.before(6)) {
      showYacht(m);
      m.policeOff(true); G.police.clear();
      const ox = car.x, oz = car.z; let carBack = () => {};
      const guests = [], cops = [];
      const board = async () => {
        await m.fade(1, 0.4);
        if (P.inVehicle) P.leaveVehicle(true); if (gun.vehicle) gun.leaveVehicle(1); const kept = stash(m, car, { x: ox, z: oz }); carBack = () => { car = kept(); };
        G.interiors.enter('yacht', PB, true); m.onCleanup(() => { if (P.interior && P.interior.id === 'yacht') G.interiors.leave(true); });
        SD.reset(); SD.show(true);
        for (const [x, z, k2, a] of [[3, 36.2, 'suit', 'talk'], [3.8, 37.8, 'club', 'idle'], [8.6, 34.6, 'suit', 'talk'], [7.2, 36.2, 'club', 'talk'], [13.2, 36, 'suit', 'idle'], [3.2, 42.2, 'club', 'talk'], [8, 45.6, 'suit', 'phone'], [14.8, 46.2, 'suit', 'talk'], [14, 33.4, 'club', 'idle'], [9.6, 24, 'suit', 'talk'], [6.4, 22.6, 'club', 'idle']]) guests.push(m.ped({ x: X + x, z: Z + z, yaw: rand(0, 6.28), kind: k2, role: 'civ', anim: a, name: 'Guest' }));
        for (const [x, z, w] of [[1.2, 30.2, 'pistol'], [14.6, 30.2, 'pistol'], [8, 12, 'smg'], [5.8, 7.4, 'pistol']]) { const e = m.enemy(X + x, Z + z, 'police', w, { kind: 'suit', name: 'Security', hostile: false, guard: false }); e.yaw = Math.PI; cops.push(e); }
      };
      const brandt = () => castStory(m, 'brandt', X + 2.6, Z + 34.3, 0.4, { anim: 'talk' });
      let chief = null, saint = null;
      if (quiet) {
        // ---- the gangway, and the man with the list
        await reach(m, { x: PB.door.x, z: PB.door.z + 4 }, { r: 3, text: 'Walk up to the <b>gangway</b> with a tray.', onFoot: true, as: 'door' });
        const pr = castStory(m, 'pruitt', PB.door.x - 1.2, PB.door.z + 1.4, 0, { kind: 'cop' }); pr.ch.weapon = 'phone';
        await scene(m, async () => {
          face(P, pr); face(pr, P); m.frame('two', pr, P, { dur: 7 });
          await m.say('PRUITT', 'Name.', { ch: pr.ch });
          await m.say('VINCENT', 'Hartigan and Bloom.');
          await m.say('PRUITT', 'That\'s two names.', { ch: pr.ch });
          await m.say('VINCENT', 'It\'s a big company.');
          m.frame('cu', pr, P, { dur: 5 });
          await m.say('PRUITT', 'Do I know you?', { ch: pr.ch });
          await m.say('VINCENT', 'I did your cousin\'s wedding.');
          await m.say('PRUITT', 'My cousin\'s been married four times.', { ch: pr.ch });
          await m.say('VINCENT', 'I did all of them.');
        }, { stop: true });
        await board(); G.peds.remove(pr); // (once the picture is black)
        chief = brandt(); saint = castStory(m, 'saint', X + 13.2, Z + 43.8, -2.2, { anim: 'idle' }); saint.ch.weapon = 'none';
        m.put(P, X + 8, Z + 47.6, Math.PI); m.put(gun, X + 9.6, Z + 47.4, Math.PI); P.ch.weapon = 'none';
        await m.fade(0, 0.5);
        gun.follow(3);
        // a word with an old friend
        await reach(m, { x: X + 11.8, z: Z + 42.6 }, { r: 2.2, text: 'Work the deck. Somebody at the aft table <u>wants a word</u>.', onFoot: true, as: 'meet' });
        await scene(m, async () => {
          face(saint, P); face(P, saint);
          m.stage({ VINCENT: P, SAINT: saint });
          await m.d('SAINT', 'Vin. You look tired. Hospitals do that to a man.', { shot: 'cu', to: 'VINCENT' });
          await m.d('VINCENT', 'You should know. You sent her there.', { shot: 'cu', to: 'SAINT', expr: 'angry' });
          await m.d('SAINT', 'I sent men for a reporter. Rosa stood in the way. Rosa always stood in the way. It\'s what I loved about her.', { shot: 'ots', to: 'VINCENT' });
          await m.d('SAINT', 'Go on. Serve the room. I want to see what you came for. I always did like watching you work.', { shot: 'ecu', to: 'VINCENT', gest: '', expr: 'smile', push: 0.1 });
          m.unstage();
        });
        // Brandt takes the microphone
        await scene(m, async () => {
          m.shot({ x: X + 6.4, y: 1.6, z: Z + 39.4 }, { x: X + 2.6, y: 1.9, z: Z + 34.3 }, { lookEnt: chief, lookH: 1.75, dur: 8, fov: 30, sway: 0.4, light: chief });
          await m.say('BRANDT', 'Ladies and gentlemen. To the men and women of the Port Valencia Police Department, who keep this city safe, whatever it costs.', { ch: chief.ch });
          await m.say('BRANDT', 'And to the boat. Which has never once let me down by going anywhere.', { ch: chief.ch });
          if (G.audio) G.audio.play('door', 0.4);
          m.frame('cu', P, null, { dur: 4 });
          await m.say('VINCENT', 'Ten fourteen.');
        });
        // the lights go
        HX.alarmOff('yacht'); G.sky.setInterior(true, 0x202848, 0.18); for (const l of G.interiors.lights) l.intensity *= 0.08;
        for (const g of guests) g.cower(10);
        m.banter([['BRANDT', 'Nobody panic. Nobody panic! Pruitt, the lights!'], [proH ? 'IZZY' : 'NEIL', proH ? 'Four minutes. Go.' : 'Four minutes. Go. Go now. Why are you still listening to me?', { fx: 'phone' }]]);
        m.timer(proH ? 240 : 170, 'DARK');
        const sn = stealth(m, cops.slice(2).map((c) => ({ ped: c, yaw: Math.PI })), { range: 6.5, half: 0.5, label: 'IN THE DARK' });
        await reach(m, { x: X + 7.6, z: Z + 2.6 }, { r: 2.2, text: 'In the dark: sneak forward to the <b>stateroom safe</b>.', onFoot: true, as: 'item' });
        sn.stop();
      } else {
        // ---- boarding party: the lights go, and so do you
        await reach(m, { x: PB.door.x, z: PB.door.z + 10 }, { r: 4, text: 'Wait at the foot of the <b>pier head</b> for ten fifteen.', onFoot: true, as: 'spot' });
        await scene(m, async () => {
          m.shot({ x: PB.door.x + 6, y: 2.2, z: PB.door.z + 14 }, { x: YACHT_AT.x, y: 3, z: YACHT_AT.z }, { dur: 5, fov: 34, sway: 0.4, light: null });
          await m.say('VINCENT', 'Ten fifteen.');
          if (G.audio) G.audio.play('thud', 1);
          await m.wait(0.6);
          if (proG) await m.say('HOLLIS', 'Lights out. After you, Mister Cross.'); else await m.say('RUDY', 'Lights out! Oh, that\'s so much darker than I thought.');
        }, { stop: true });
        await board();
        chief = brandt(); saint = castStory(m, 'saint', X + 13.2, Z + 43.8, -2.2);
        G.sky.setInterior(true, 0x202848, 0.25); for (const l of G.interiors.lights) l.intensity *= 0.2;
        m.put(P, X + 8, Z + 47.6, Math.PI); m.put(gun, X + 9.6, Z + 47.4, Math.PI); gun.showWeapon(true);
        await m.fade(0, 0.5);
        alarm = true;
        for (const g of guests) g.cower(90);
        // Saint simply walks off the boat
        saint.invincible = true; saint.goTo(X + 8, Z + 49.6, false, (p) => p.exitOut(), 1);
        m.later(1.2, () => m.cutaway(saint, { dur: 2.6, lookH: 1.6 }));
        m.banter([['SAINT', 'Gentlemen. Chief. Lovely party. I\'ll see myself out.'], ['BRANDT', 'Hale! Hale, where are you going? Hale!']]);
        for (const [x, z, w] of [[2, 40, 'smg'], [14, 41, 'pistol'], [8, 33, 'shotgun'], [4, 30.6, 'pistol']]) { const e = m.enemy(X + x, Z + z, 'police', w, { kind: 'suit', name: 'Security', guard: false }); cops.push(e); }
        for (const e of cops) { e.hostile = true; e.attack(P); }
        const brain = allyBrain(m, [gun], 30);
        await m.killAll(cops, 'Take the deck from <u>Brandt\'s security</u>. Mind the guests.');
        m.clearFail(brain);
        // the Chief
        chief.stand('handsup');
        await reach(m, { x: chief.x + 1.6, z: chief.z + 1.6 }, { r: 2.4, text: 'Find the <u>Chief</u>.', onFoot: true, as: 'meet' });
        await scene(m, async () => {
          face(chief, P); face(P, chief);
          m.stage({ VINCENT: P, BRANDT: chief });
          await m.d('BRANDT', 'Do you have any idea who I am?', { shot: 'cu', to: 'VINCENT', anim: 'handsup' });
          await m.d('VINCENT', 'You\'re the man who wrote it down.', { shot: 'cu', to: 'BRANDT' });
          await m.d('BRANDT', 'Cross. You will not reach the end of that pier.', { shot: 'ecu', to: 'VINCENT', gest: '', expr: 'angry' });
          await m.d('VINCENT', 'Then you\'d better hope your boat goes somewhere.', { shot: 'cu', to: 'BRANDT' });
          m.unstage();
        });
        chief.cower(90);
        await reach(m, { x: X + 7.6, z: Z + 3.0 }, { r: 2.2, text: 'Get to the <b>stateroom safe</b> and set the charge.', onFoot: true, as: 'item' });
      }
      // ---- the safe
      await scene(m, async () => {
        m.shot({ x: X + 9.6, y: 1.8, z: Z + 4.6 }, { x: X + 7.4, y: 1.8, z: Z + 1.2 }, { to: { x: X + 8.8, y: 1.8, z: Z + 3.8 }, dur: 6, fov: 34, sway: 0.4, light: null });
        if (quiet) {
          if (proH) await m.say('IZZY', 'Probable Cause nine. I told you. Opening.', { fx: 'phone' }); else await m.say('NEIL', 'It\'s Probable Cause seven. No. Eight. It\'s nine. Opening. It\'s opening!', { fx: 'phone' });
          let t = 0; await m.until(() => { t += G.dt * (G.timeScale ?? 1); SD.spin(t * 6); SD.set(t / 2.4); return t >= 2.4 || m.skipTalk; }); SD.set(1);
        } else {
          await m.say('VINCENT', 'Down.');
          G.combat.explosion(X + 7.4, 1.6, Z + 1.6, 1.6, 0, P); SD.blow(); G.cam.shake(0.6);
          await m.wait(1.2);
        }
        P.ch.weapon = 'phone'; m.armed = true;
        m.frame('cu', P, null, { dur: 7, push: 0.1 });
        await m.say('VINCENT', 'Hudson Street. Stand-down, all units, eleven-oh-four p.m. Authorised H.B.', { ch: P.ch });
        m.frame('ecu', P, null, { dur: 6 });
        await m.say('VINCENT', 'Forty-one names. He paid them two hundred dollars each. Rosa\'s worth eight thousand two hundred dollars to the Port Valencia Police Department.', { ch: P.ch });
        m.armed = false; P.ch.weapon = 'none';
      });
      H.haul = quiet ? 3 : 4; G.hud.pickupText('Brandt\'s ledger · bearer bonds · his retirement');
      // ---- it comes apart
      alarm = true; m.timer(null);
      G.sky.setInterior(true, T.tint, T.level); for (const l of G.interiors.lights) l.intensity = l.userData.base || 0;
      if (quiet) {
        await scene(m, async () => {
          const pr2 = castStory(m, 'pruitt', X + 8, Z + 9, Math.PI, { kind: 'cop', invincible: false }); cops.push(pr2); pr2.ch.weapon = 'pistol';
          m.frame('cu', pr2, P, { dur: 6 });
          await m.say('PRUITT', 'Lights are back, waiter. Saint Hale says hello. He says you were always a lousy tipper.', { ch: pr2.ch });
          m.frame('cu', P, pr2, { dur: 4 });
          await m.say('VINCENT', 'He bought a ticket to watch.');
          pr2.invincible = false; pr2.hostile = true; pr2.attack(P);
        });
        for (const e of cops) if (!e.dead) { e.hostile = true; e.alertRange = 40; e.attack(P); }
        for (const g of guests) g.cower(90);
        for (const [x, z, w] of [[3, 26, 'smg'], [13, 26, 'pistol'], [8, 40, 'shotgun']]) { const e = m.enemy(X + x, Z + z, 'police', w, { kind: 'suit', name: 'Security', guard: false }); e.attack(P); cops.push(e); }
        gun.showWeapon(true);
      } else {
        // loud: the gunman takes one on the way out
        await scene(m, async () => {
          m.put(gun, X + 8.6, Z + 7.4, Math.PI); m.frame('cu', gun, null, { dur: 6 });
          if (G.audio) G.audio.gun('rifle', X + 8, 1.4, Z + 14, 1);
          if (proG) { await m.say('HOLLIS', 'That one went through the jacket. Hartigan and Bloom are going to want it back.', { ch: gun.ch }); await m.say('VINCENT', 'Are you hit?'); await m.say('HOLLIS', 'Only my pride, and my side, and my pride again.', { ch: gun.ch }); }
          else { m.pose(gun, 'kneel'); if (S.flags.rudyHits) await m.say('RUDY', 'The arm! It\'s the arm this time! Vin, it\'s a new place!', { ch: gun.ch }); else await m.say('RUDY', 'I\'m hit! The arm! Is the arm a good one to get hit in? Tell me it\'s a good one!', { ch: gun.ch }); S.flags.rudyHits = (S.flags.rudyHits || 0) + 1; await m.say('VINCENT', 'Congratulations. Get up.'); m.pose(gun, 'idle'); H.haul = Math.max(1, H.haul - 1); G.hud.pickupText('A bundle of bonds lost over the side'); }
        });
        for (const [x, z, w] of [[3, 20, 'smg'], [13, 20, 'rifle'], [8, 40, 'shotgun'], [3, 44, 'smg']]) { const e = m.enemy(X + x, Z + z, 'police', w, { kind: 'swat', guard: false }); e.attack(P); cops.push(e); }
      }
      const brain2 = allyBrain(m, [gun], 30);
      await reach(m, { x: X + 8, z: Z + 48.4 }, { r: 2.6, text: 'Fight your way to the <b>gangway</b>.', onFoot: true, as: 'door' });
      m.clearFail(brain2);
      // ---- the pier, and everyone on it
      await m.fade(1, 0.4);
      G.interiors.leave(true, true); alarm = false;
      for (const p of [...guests, ...cops, chief, saint]) if (p && !p.removed) G.peds.remove(p);
      SD.reset(); SD.show(false);
      m.put(P, PB.door.x - 1, PB.door.z + 3, 0); m.put(gun, PB.door.x + 1.2, PB.door.z + 3.4, 0); gun.followPlayer = false; gun.follow(3);
      G.sky.setInterior(false);
      await m.fade(0, 0.5);
      const blk = [];
      await scene(m, async () => {
        for (const [x, z, yw] of [[-60, 946, 1.2], [-62, 955, 2], [-120, 951, 1.6]]) { const c = m.vehicle('cruiser', x, z, yw, { siren: true, lights: true, owner: 'police' }); c.siren = true; blk.push(c); }
        m.shot({ x: P.x - 4, y: 2.0, z: P.z + 6 }, { x: -90, y: 1.4, z: 950 }, { to: { x: P.x - 6, y: 3.0, z: P.z + 8 }, dur: 6, fov: 32, sway: 0.7, light: null });
        if (G.audio) G.audio.play('wanted', 0.7);
        await m.say('COP', 'This is the Port Valencia Police! You are on a pier! There is nowhere to go!', { fx: 'mega' });
        const Hh = G.police.heli; if (Hh) { Hh.x = P.x + 80; Hh.z = P.z + 120; }
        m.frame('cu', P, null, { dur: 4 });
        await m.say('VINCENT', 'There\'s always somewhere to go.');
      }, { stop: true });
      const E2 = [];
      for (const [x, z, w] of [[-58, 950, 'rifle'], [-64, 948, 'smg'], [-118, 953, 'smg'], [-122, 947, 'pistol'], [-150, 951, 'shotgun']]) { const e = m.enemy(x, z, 'police', w, { kind: 'swat', guard: false }); e.attack(P); E2.push(e); }
      m.policeOff(false); G.police.setLevel(4); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
      const brain3 = allyBrain(m, [gun], 40);
      await m.killAll(E2, 'Fight your way <b>down the pier</b>.');
      m.clearFail(brain3);
      carBack();
      await m.enterVehicle(car, 'Get back to the <b>car</b>.');
      if (!gun.dead) gun.enterVehicle(car, 1);
      m.failIf(() => car.dead || car.exploded, 'The car was destroyed.');
      const clean = await theSwitch(m, pick, car, { x: ox, z: oz }, { ax: 380, az: 160, bx: 620, bz: -260, crew: [gun],
        wesLine: [['WES', 'Small thing. I\'m at the switch, but the switch is a Bay Burger again. I think it\'s a comfort thing for me.', { fx: 'phone' }]],
        lines: async (dr) => {
          if (pick.driver === 'lucia') { await m.say('LUCIA', 'I\'ll take your car into the hills with the lights on. They\'ll follow the noise. They always follow the noise.', { ch: dr.ch }); await m.say('VINCENT', 'Thank you.'); await m.say('LUCIA', 'Don\'t. I knew Rosa too. Everybody knew Rosa.', { ch: dr.ch }); }
          else if (pick.driver === 'dutch') { await m.say('DUTCH', 'I\'ll take her up Ridgeline with the lights on, Hotshoe. Every cop in the city, behind an old man doing ninety. It\'ll be like nineteen eighty-six.', { ch: dr.ch }); await m.say('VINCENT', 'Don\'t win.'); await m.say('DUTCH', 'I never win the ones that matter. That\'s how I know they matter.', { ch: dr.ch }); }
          else { await m.say('WES', 'I brought you a burger. I don\'t know why. I panicked. It\'s a good burger.', { ch: dr.ch }); await m.say('VINCENT', 'Get in the back, Wes.'); await m.say('WES', 'Getting in the back.', { ch: dr.ch }); }
        } });
      void clean;
      m.checkpoint(6, 'The switch');
      }
      await m.loseWanted('Lose the <b>cops</b>.');
      m.chatter([2, proG ? [['HOLLIS', 'Forty-one names.'], ['VINCENT', 'Forty-one names.'], ['HOLLIS', 'In the army, when a man got paid to look away, we had a word for him.'], ['VINCENT', 'What was it?'], ['HOLLIS', 'Sir.']] : [['RUDY', 'Vin. Is Rosa going to be okay?'], ['VINCENT', 'She asked if I ate.'], ['RUDY', 'That\'s good, right? That\'s a good sign?'], ['VINCENT', 'That\'s the best sign there is.']]]);
      await reach(m, HIDEOUT.park, { r: 7, text: 'Take the ledger to <b>Starlite Lanes</b>.', stop: true, as: 'arrive' });
      m.stopChatter(); m.fails.length = 0; if (P.inVehicle) P.leaveVehicle(true);
      // ---- the split
      const take = 90000 + H.haul * 30000, sp = split(take, pick);
      await inside(m, 'hideout', HIDEOUT, async (I, X0, Z0) => {
        redraw('h3', S, pick, { sub: 'DONE · $' + take.toLocaleString(), notes: ['41 names', 'H.B. 11:04 PM'] });
        const vale = atBoard(m, X0, Z0);
        m.shot({ x: X0 + 15.4, y: 1.8, z: Z0 + 11 }, { x: X0 + 18.4, y: 1.5, z: Z0 + 4 }, { to: { x: X0 + 16, y: 1.7, z: Z0 + 9.6 }, dur: 9, fov: 40, sway: 0.3, light: vale });
        await m.fade(0, 0.6); sting('sad');
        const card = payoutCard(m, 'PROBABLE CAUSE · THE SPLIT', take, sp.rows);
        await m.talk({ VINCENT: P, VALE: vale }, [
          ['VALE', 'His retirement, in bearer bonds. He was going to buy a bigger boat that also didn\'t go anywhere.', { shot: 'hold' }],
          ['VINCENT', 'Keep my cut on the board.', { shot: 'cu' }],
          ['VALE', 'Why?', { shot: 'cu' }],
          ['VINCENT', 'Somebody has to buy Rosa a new floor.', { shot: 'ecu', gest: '' }],
        ], { face: false, keep: true });
        await m.wait(0.6); card.remove();
        await m.d('VALE', 'And the ledger?', { shot: 'cu' });
        await m.d('VINCENT', 'Elena prints every name. Okafor knocks on every door. And Brandt finds out what it feels like when nobody comes.', { shot: 'cu' });
        await m.d('VALE', 'Mister Cross. I have planned three jobs with you, and that is the first time you have sounded like you enjoyed one.', { shot: 'two', expr: 'smile' });
        m.unstage();
      });
      m.reward(sp.mine, 140); m.extraReward = ['The ledger', quiet ? 'The quiet way' : 'The loud way'];
      S.flags.h3 = { approach: H.approach, ...pick, take, cut: sp.mine };
    } }, { requires: ['tidewater'], giver: valeAt('standing in the doorway in a black dress she has clearly owned since 1979', [['VALE', 'Don\'t say anything about the dress. It still fits. That\'s the whole sentence.']], { anim: 'idle' }) });
}
