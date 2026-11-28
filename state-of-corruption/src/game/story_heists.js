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
import { cast as castStory, look as lookStory, at, face, inside, gangCar, deploy, chase, arriveAndDeploy, scriptedCops, escort, roadNear, beat, stealth, waves, scriptedHeli, flipCar, exterior, viewfinder, viewfinderCount, autopilot } from './storykit.js';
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
export const HIDEOUT = place('starlite', 'STARLITE LANES', 12, 11, 'S', 10);
export const DEPOT = place('corvane', 'CORVANE ARMORED', 15, 12, 'E');
export const BANK = place('calloway', 'FIRST CALLOWAY TRUST', 7, 7, 'S');
export const PIER_END = { id: 'pierEnd', name: 'AZURE PIER', door: { x: -236, z: 950 }, dir: { x: -1, z: 0 }, front: { x: -237.6, z: 950 }, park: { x: -60, z: 950 }, parkYaw: 0, street: { x: -40, z: 950 }, faceYaw: -Math.PI / 2, kind: null };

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
    if (dist2(P.x, P.z, pos.x, pos.z) > r + (P.inVehicle ? 1.5 : 0)) return false;
    if (o.vehicle && P.vehicle !== o.vehicle) return false;
    if (o.anyVehicle && !P.inVehicle) return false;
    if (o.onFoot && P.inVehicle) return false;
    if (o.stop && P.inVehicle && P.vehicle.speed > 3) return false;
    return true;
  });
  m.unblip(b); m.unmarker(mk);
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
    const amb = G.missions.ambient; let t = 6;
    G.missions.ambient = (dt) => {
      if (amb) amb(dt);
      t -= dt; if (t > 0) return; t = 2;
      if (G.mode !== 'play' || G.paused || G.missions.busy || G.missions.talking || S.pending.length) return;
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
  if (proD) { dr.enterVehicle(cur, 0); autopilot(m, cur, { to: roadNear(cur.x + 600, cur.z + 600), speed: 24 }); G.police.setLevel(Math.min(G.police.level, 1)); m.later(9, () => { if (!cur.removed && !cur.dead) { G.combat.explosion(cur.x, cur.y + 1, cur.z, 4, 0, null); cur.health = 0; } }); }
  else { G.combat.explosion(cur.x, cur.y + 1, cur.z, 4, 0, null); cur.health = 0; dr.enterVehicle(clean, 2); }
  P.enterVehicle(clean, true); let seat = 1; for (const a of o.crew || []) if (a && !a.dead && !a.removed) a.enterVehicle(clean, seat++ === 2 && !proD ? 3 : seat - 1);
  m.fails.length = 0; m.failIf(() => clean.dead || clean.exploded, 'The switch car was wrecked.');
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
      m.failIf(() => P.vehicle !== truck && dist2(P.x, P.z, truck.x, truck.z) > 60, 'You left the truck.');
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
        await m.until(() => dist2(P.x, P.z, yard.x, yard.z) < 9 && P.vehicle === truck && truck.speed < 4);
        m.unblip(b); m.unmarker(mk);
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
          await m.d('VALE', 'Two ways in. We go in as the two a.m. pickup in their own truck, and leave before they notice it\'s ours. Or we use the truck as a door, and leave before they notice it\'s open.', { shot: 'two', to: 'VINCENT', gest: 'point' });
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
      if (!truck) { truck = P.vehicle && P.vehicle.type === 'bastion' ? P.vehicle : m.vehicle('bastion', P.x + 3, P.z, P.yaw, { color: 0x4a5a6a, parked: false }); if (P.vehicle !== truck) { if (P.inVehicle) P.leaveVehicle(true); P.enterVehicle(truck, true); } crewUp(truck); }
      m.failIf(() => truck.dead || truck.exploded, 'The truck was destroyed.');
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
        G.peds.remove(gk);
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
        // loud: the bay is a shooting gallery
        for (const s of staff) s.cower(60); sup.cower(60);
        alarm = true; sting('hit');
        gun.showWeapon(true); gun.follow(3);
        for (const [x, z, w] of [[3, 22, 'smg'], [30, 24, 'pistol'], [28.6, 26.6, 'smg'], [6, 26.4, 'shotgun'], [16, 16.6, 'pistol'], [21, 14.4, 'smg']]) { const e = m.enemy(X + x, Z + z, 'hale', w, { look: guardLook(), name: 'Guard', guard: false, health: 110 }); e.attack(P); guards.push(e); }
        const brain = allyBrain(m, [gun]);
        await m.killAll(guards, 'Clear the <u>Corvane guards</u> out of the bay.');
        m.clearFail(brain);
        await reach(m, { x: X + 19, z: Z + 7.8 }, { r: 1.4, text: 'Set Vale\'s charge on the <b>vault door</b>.', onFoot: true, color: 0xff5a3a });
        await scene(m, async () => {
          m.pose(P, 'kneel'); m.frame('profile', P, null, { dur: 4 });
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
                await m.say('RUDY', 'The leg! The good leg! I dropped the bag! I dropped a whole bag, Vin!', { ch: gun.ch });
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

// placeholders until the later acts are written
function defineSafeDeposit(S) { void S; }
function defineProbableCause(S) { void S; }
