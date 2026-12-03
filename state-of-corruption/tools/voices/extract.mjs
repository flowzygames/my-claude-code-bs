// Collects every spoken line in the game into tools/voices/script.json for recording.
//   node tools/voices/extract.mjs
// Dialogue is found in the source by shape: a call or array whose first two entries are string literals and whose
// first entry is a speaker id from SPEAKERS (src/game/missions.js). Barks come from BARKS (src/entities/peds.js) and
// LIFE_BARKS (src/entities/pedtalk.js); two-person street conversations from CONVOS (pedtalk.js), each line recorded once
// by its speaker's street voice as a bark clip; radio talk from src/game/radio.js.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';
import * as walk from 'acorn-walk';
import { vnorm, lineKey, barkKey } from '../../src/engine/vkey.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const parse = (f) => acorn.parse(read(f), { ecmaVersion: 'latest', sourceType: 'module' });
const cast = JSON.parse(read('tools/voices/cast.json'));
const NOT_SPEECH = new Set(['notify', 'objective', 'help', 'toast', 'radioName', 'titleCard', 'credit']);
const str = (n) => n && n.type === 'Literal' && typeof n.value === 'string' ? n.value : n && n.type === 'TemplateLiteral' && n.expressions.length === 0 ? n.quasis[0].value.cooked : null;
const prop = (o, name) => o.properties.find((p) => p.type === 'Property' && ((p.key.name || p.key.value) === name));

// speaker ids and casting notes
const speakers = new Set(), notes = {};
walk.simple(parse('src/game/missions.js'), { VariableDeclarator(n) {
  if (n.id.name === 'SPEAKERS' && n.init.type === 'ObjectExpression') for (const p of n.init.properties) speakers.add(p.key.name || p.key.value);
  if (n.id.name === 'VOICE_NOTES' && n.init.type === 'ObjectExpression') for (const p of n.init.properties) notes[p.key.name || p.key.value] = str(p.value);
} });
for (const k of Object.keys(notes)) speakers.add(k);

const items = [], seen = new Map(), warn = [];
function add(kind, who, text, group, extra = {}) {
  text = vnorm(text); if (!text) return;
  const key = kind === 'bark' ? barkKey(who, text) : lineKey(who, text);
  const prev = seen.get(key);
  if (prev) { if (prev.who !== who || prev.text !== text) warn.push(`hash collision: ${who}|${text}  vs  ${prev.who}|${prev.text}`); return; }
  const it = { key, kind, who, text, group, ...extra }; seen.set(key, it); items.push(it);
}
const missionOf = (anc, fallback = 'common') => { for (let i = anc.length - 1; i >= 0; i--) { const o = anc[i]; if (o.type !== 'ObjectExpression') continue; const id = prop(o, 'id'), v = id && str(id.value); if (v && (prop(o, 'run') || prop(o, 'title'))) return v; } return fallback; };

for (const f of ['src/game/story_act1.js', 'src/game/story_act2.js', 'src/game/story_act3.js', 'src/game/story_heists.js', 'src/game/story_side.js', 'src/game/story.js', 'src/game/storykit.js', 'src/game/missions.js', 'src/game/activities.js', 'src/game/interiors.js', 'src/game/economy.js', 'src/entities/police.js', 'src/entities/player.js']) {
  const fallback = f.endsWith('/story.js') ? 'calls' : 'common'; // between-mission phone calls are preloaded as their own pack
  if (!fs.existsSync(path.join(root, f))) continue;
  walk.ancestor(parse(f), {
    CallExpression(n, _s, anc) {
      const name = n.callee.type === 'MemberExpression' ? n.callee.property.name : n.callee.name;
      if (NOT_SPEECH.has(name)) return;
      const a = str(n.arguments[0]), b = str(n.arguments[1]);
      if (a && b && speakers.has(a)) add('line', a, b, missionOf(anc, fallback));
      else if (a && speakers.has(a) && n.arguments[1] && !['Literal', 'ArrayExpression', 'ObjectExpression'].includes(n.arguments[1].type) && /^(line|say|d|banter|phone)$/.test(name || '')) warn.push(`${f}: ${name}('${a}', …) has a non-literal text and cannot be recorded`);
    },
    ArrayExpression(n, _s, anc) {
      if (n.elements.length < 2) return; const a = str(n.elements[0]), b = str(n.elements[1]);
      if (a && b && speakers.has(a) && a === a.toUpperCase()) add('line', a, b, missionOf(anc, fallback));
    },
  });
}

// barks: BARKS = { category: ['...'] } — each category is recorded by the voices listed for it in cast.json
// Big pools would record every line in every voice (the street pools have 16-20 voices). Each line gets a fixed handful
// instead, two per gender where the pool has them: Voice.bark falls back to a recorded voice of the same gender.
const isFem = (v) => /^f|copf/.test(v);
function pickVoices(voices, t) {
  if (voices.length <= 4) return voices;
  let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  const out = [];
  for (const fem of [false, true]) { const g = voices.filter((v) => isFem(v) === fem); for (let k = 0; k < Math.min(2, g.length); k++) out.push(g[((h >>> (k * 5)) + k * 7) % g.length]); }
  return [...new Set(out)];
}
let nb = 0;
for (const [file, name] of [['src/entities/peds.js', 'BARKS'], ['src/entities/pedtalk.js', 'LIFE_BARKS']]) walk.simple(parse(file), { VariableDeclarator(n) {
  if (n.id.name !== name || !n.init || n.init.type !== 'ObjectExpression') return;
  for (const p of n.init.properties) {
    const cat = p.key.name || p.key.value; if (p.value.type !== 'ArrayExpression') continue;
    const voices = cast.barkCategories[cat] || cast.barkCategories['*'];
    if (!cast.barkCategories[cat]) warn.push(`bark category '${cat}' has no voices in cast.json (using default)`);
    for (const e of p.value.elements) { const t = str(e); if (!t) continue; nb++; for (const v of pickVoices(voices, t)) add('bark', v, t, 'bk_' + v, { cat, ...((cast.megaCategories || []).includes(cat) ? { fx: 'mega' } : {}) }); } // one pack per bark voice, loaded as that voice is first heard
  }
} });
// street conversations: CONVOS = [{ id, a: 'voice', b: 'voice', where, need?, lines: [['a' | 'b', '...'], ...] }]
let nc = 0, ncl = 0;
walk.simple(parse('src/entities/pedtalk.js'), { VariableDeclarator(n) {
  if (n.id.name !== 'CONVOS' || !n.init || n.init.type !== 'ArrayExpression') return;
  for (const o of n.init.elements) {
    if (!o || o.type !== 'ObjectExpression') continue;
    const id = str(prop(o, 'id')?.value), va = str(prop(o, 'a')?.value), vb = str(prop(o, 'b')?.value), L = prop(o, 'lines')?.value;
    if (!va || !vb || !L || L.type !== 'ArrayExpression') { warn.push(`convo ${id}: needs literal a, b and lines`); continue; }
    for (const v of [va, vb]) if (!cast.barkVoices[v]) warn.push(`convo ${id}: voice '${v}' is not in cast.json barkVoices`);
    nc++;
    for (const ln of L.elements) {
      const who = ln && ln.type === 'ArrayExpression' ? str(ln.elements[0]) : null, t = ln && ln.type === 'ArrayExpression' ? str(ln.elements[1]) : null;
      if ((who !== 'a' && who !== 'b') || !t) { warn.push(`convo ${id}: a line is not ['a' | 'b', 'literal text']`); continue; }
      const v = who === 'a' ? va : vb; ncl++; add('bark', v, t, 'bk_' + v, { convo: id });
    }
  }
} });

// radio
const radio = await import(path.join(root, 'src/game/radio.js'));
for (const dj of radio.DJS) for (const t of dj.lines) add('line', dj.id, t, 'radio');
for (const ad of radio.ADS) for (const [w, t] of ad) add('line', w, t, 'radio');
for (const n of radio.NEWS) for (const [w, t] of n.lines) add('line', w, t, 'radio');

// random world events: EV_LINES = { category: { v, fx?, lines: ['...'] } } in src/game/eventdata.js. v names the voices that record a
// category (below), or a story speaker id (VINCENT, DISPATCH) whose lines go in the 'events' pack. EV_NEWS holds radio bulletins.
const EV_VOICES = { civ: ['m1', 'm2', 'f1', 'f2'], m: ['m1', 'm2'], f: ['f1', 'f2'], gang: ['g1', 'g2', 'g3'], cop: ['cop1', 'cop2', 'copf'], mega: ['cop1', 'cop2'] };
let nev = 0;
walk.simple(parse('src/game/eventdata.js'), { VariableDeclarator(n) {
  if (n.id.name === 'EV_LINES' && n.init && n.init.type === 'ObjectExpression') for (const p of n.init.properties) {
    const cat = p.key.name || p.key.value; if (p.value.type !== 'ObjectExpression') { warn.push(`eventdata ${cat}: not an object`); continue; }
    const vp = prop(p.value, 'v'), fp = prop(p.value, 'fx'), lp = prop(p.value, 'lines'), v = vp && str(vp.value), fx = fp && str(fp.value);
    if (!lp || lp.value.type !== 'ArrayExpression') { warn.push(`eventdata ${cat}: no lines array`); continue; }
    if (!speakers.has(v) && !EV_VOICES[v]) warn.push(`eventdata ${cat}: unknown voice '${v}' (using civ)`);
    for (const e of lp.value.elements) {
      const t = str(e); if (!t) { warn.push(`eventdata ${cat}: a line is not a string literal and cannot be recorded`); continue; } nev++;
      if (speakers.has(v)) add('line', v, t, 'events');
      else for (const voice of EV_VOICES[v] || EV_VOICES.civ) add('bark', voice, t, 'bk_' + voice, fx ? { fx } : {});
    }
  }
  if (n.id.name === 'EV_NEWS' && n.init && n.init.type === 'ArrayExpression') for (const o of n.init.elements) {
    const lp = o && o.type === 'ObjectExpression' && prop(o, 'lines'); if (!lp || lp.value.type !== 'ArrayExpression') continue;
    for (const pair of lp.value.elements) { const w = pair && pair.elements && str(pair.elements[0]), t = pair && pair.elements && str(pair.elements[1]); if (w && t) add('line', w, t, 'radio'); else warn.push('eventdata EV_NEWS: a bulletin line is not a pair of literals'); }
  }
} });
console.log('event lines', nev);

fs.writeFileSync(path.join(root, 'tools/voices/script.json'), JSON.stringify({ notes, items }, null, 1));
const by = {}; for (const it of items) { const g = by[it.group] || (by[it.group] = { n: 0, c: 0 }); g.n++; g.c += it.text.length; }
const whoN = {}; for (const it of items) if (it.kind === 'line') whoN[it.who] = (whoN[it.who] || 0) + 1;
console.log('conversations', nc, '| conversation lines', ncl);
console.log('clips', items.length, '| bark texts', nb, '| est. minutes', (items.reduce((s, i) => s + i.text.length, 0) / 15 / 60).toFixed(1));
console.log('groups', Object.entries(by).map(([g, v]) => `${g}:${v.n}`).join(' '));
console.log('speakers', Object.entries(whoN).sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w}:${n}`).join(' '));
const uncast = Object.keys(whoN).filter((w) => !cast.speakers[w]); if (uncast.length) console.log('NOT CAST (default voice):', uncast.join(' '));
for (const w of warn.slice(0, 30)) console.log('warn:', w);
