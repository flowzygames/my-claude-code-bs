#!/usr/bin/env python3
"""Delivery direction: how each clip is performed (delivery, intensity, stressed words).

Order of precedence, first hit wins:
  1. direction.json "lines": keyed by clip key (src/engine/vkey.js lineKey / barkKey), by "WHO|exact text",
     or by "bark|exact text" (every voice that records that bark)
  2. heuristics (auto): bark category, punctuation (! ?! ...), ALL-CAPS words, imperatives in combat,
     a few word cues (pain, fear, hush, sarcasm, laughter), then the speaker's default
  direction.json "speakers" sets a speaker's default, what they do on exclamations (excl), and can remap or cap
  auto choices (it never overrides 1.)
  direction.json "categories" sets each bark category's default (patterns in CAT_PATTERNS catch new ones)

Writers:
  python tools/voices/direction.py list [--who VINCENT] [--group intro] [--delivery shout] [--auto|--set] [--grep text]
  python tools/voices/direction.py set "VINCENT|Get in the car." angry 0.7 [--stress car]   # or a key, or a text fragment
  python tools/voices/direction.py clear KEY
  python tools/voices/direction.py check         # entries whose line no longer exists (text was rewritten)
  python tools/voices/direction.py stats
Run node tools/voices/extract.mjs first so script.json matches the game; synth.py re-records only clips whose
direction (or text, or voice) changed.
"""
import argparse, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(HERE, 'direction.json')
sys.path.insert(0, HERE)
from perform import DELIVERY_NAMES, caps_words  # noqa: E402

IMPERATIVE = set('go move run get drop stop freeze down hands hold keep cover take cut circle put show stay turn lose drive floor step '
                 'hurry duck back kill waste light watch look check spread fan sweep pull open shut give leave call find'.split())
COMBAT = re.compile(r"\b(go|move|run|drive|get down|get in|lose them|behind us|cops?|chopper|shoot|shots?|guns?|they're (on|coming)|"
                    r"step on it|floor it|faster|grenade|cover|reload|incoming|ambush|light it up|now)\b", re.I)
PAIN = re.compile(r"\b(a+h+|agh+|argh+|ugh+|ow+|ouch|i'm hit|he got me|i'm bleeding|my arm|my leg|took one|it hurts)\b", re.I)
FEAR = re.compile(r"\b(please[,!]|please don't|don't shoot|oh (my )?god|oh no|help me|i have kids|i got a family|don't hurt|i swear|not again|don't kill)\b", re.I)
HUSH = re.compile(r"(^|[.!?]\s+)(shh+|quiet|keep (it|your voice) down|hush|not a sound|easy\.\s+quiet)\b", re.I)
SARC = re.compile(r"\b(oh,? great|perfect\.|wonderful\.|nice going|thanks a lot|sure you are|real nice|lucky me|how original)\b", re.I)
LAUGH = re.compile(r"\b(ha+|haha+|heh)\b[!.,]", re.I)
ANGER = re.compile(r"\b(damn|hell|idiot|moron|bastard|screw|shut up|break your|waste him|i'm gonna|you're dead|kill him)\b", re.I)

# fallbacks for bark categories that direction.json does not list
CAT_PATTERNS = [
    (r'stealth|sneak|whisper|hush|quiet|creep', 'whisper', 0.85), (r'scream|panic|cower|flee|fear|beg', 'scared', 0.7),
    (r'hit|hurt|pain|wound|dying', 'pained', 0.7), (r'mega|heli|loud|bullhorn', 'shout', 0.65), (r'drunk|tipsy|wasted', 'drunk', 0.6),
    (r'taunt|mock', 'sarcastic', 0.5), (r'^cop|^gang|^guard|alert|found', 'urgent', 0.5), (r'greet|thank|chat|browse', 'neutral', 0.3),
]


def load(path=PATH):
    if not os.path.exists(path): return {'lines': {}, 'speakers': {}, 'categories': {}}
    d = json.load(open(path))
    for k in ('lines', 'speakers', 'categories'): d.setdefault(k, {})
    return d


def _sentences(text):
    return [s for s in re.split(r'(?<=[.!?…])\s+', text.strip()) if re.search('[A-Za-z]', s)]


def auto(it, D, cast=None):
    """Heuristic direction for a script item ({kind, who, text, cat?})."""
    text, kind, who = it['text'], it['kind'], it['who']; why = []
    sents = _sentences(text) or [text]
    ends = [s.rstrip('"”’\')')[-2:] for s in sents]
    n_ex = sum(1 for e in ends if e.endswith('!')); frac_ex = n_ex / len(sents)
    interrobang = '?!' in text or '!?' in text
    first = [re.sub(r"[^a-z']", '', s.split()[0].lower()) if s.split() else '' for s in sents]
    imperative = any(w in IMPERATIVE for w in first)
    caps = caps_words(text)
    trailing = text.rstrip().endswith(('...', '…'))
    cat = it.get('cat')
    if kind == 'bark':
        c = D['categories'].get(cat) if cat else None
        if c: d, i = c['delivery'], c.get('intensity', 0.6); why.append('cat:' + cat)
        else:
            d, i = 'neutral', 0.3
            for pat, dd, ii in CAT_PATTERNS:
                if cat and re.search(pat, cat, re.I): d, i = dd, ii; why.append('catpat:' + cat); break
        if cast and cat in (cast.get('megaCategories') or []): d, i = 'shout', max(i, 0.7); why.append('megaphone')
        combat = bool(cat and re.match(r'(gang|cop|guard|rob|hale|kozak|thug)', cat)) or bool(COMBAT.search(text))
    else:
        s = D['speakers'].get(who, {})
        d, i = s.get('delivery', 'neutral'), s.get('intensity', 0.3); why.append('speaker')
        combat = bool(COMBAT.search(text))
    base_d = d
    # word cues
    if PAIN.search(text) and (n_ex or kind == 'bark'): d, i = 'pained', max(i, 0.7); why.append('pain')
    elif HUSH.search(text): d, i = 'whisper', max(i, 0.7); why.append('hush')
    elif FEAR.search(text) and (n_ex or base_d == 'scared'): d, i = 'scared', max(i, 0.6); why.append('fear')
    elif SARC.search(text): d, i = 'sarcastic', max(i, 0.5); why.append('sarcasm')
    elif LAUGH.search(text) and n_ex: d, i = 'warm', max(i, 0.7); why.append('laugh')
    elif ANGER.search(text) and n_ex and d in ('neutral', 'calm', 'warm', 'wry', 'urgent'): d, i = 'angry', max(i, 0.55); why.append('anger')
    # punctuation and emphasis
    if interrobang:
        if d in ('neutral', 'calm', 'warm', 'wry', 'urgent', 'angry'): d = 'shout' if (combat or d in ('urgent', 'angry')) else 'urgent'
        i = max(i, 0.6) + 0.1; why.append('?!')
    elif frac_ex >= 0.5 and kind == 'line' and D['speakers'].get(who, {}).get('excl') and not why[1:]:
        x = D['speakers'][who]['excl']; d = x['delivery']; i = max(i, x.get('intensity', 0.6)) + 0.05 * min(3, n_ex); why.append('excl')
    elif frac_ex >= 0.5:
        if imperative and combat and d == 'angry' and n_ex >= 2: d = 'shout'
        if imperative and combat:
            if d in ('neutral', 'calm', 'warm', 'wry'): d = 'urgent'
            if d == 'urgent' and i >= 0.55: d = 'shout'
            why.append('imperative')
        elif d in ('neutral', 'calm'): d = 'urgent' if combat else 'warm'
        i += 0.08 * min(3, n_ex); why.append('!x%d' % n_ex)
    if caps:
        i += 0.15; why.append('CAPS')
        if (len(caps) >= 2 or n_ex) and d in ('neutral', 'urgent', 'angry'): d = 'shout'
    if trailing and d == 'neutral': d, i = 'sad', 0.3; why.append('trailing')
    # speaker rules
    s = D['speakers'].get(who, {}) if kind == 'line' else {}
    if d in s.get('remap', {}): d = s['remap'][d]; why.append('remap')
    i = min(i, s.get('max', {}).get(d, 1.0))
    i = round(min(1.0, max(0.15, i)), 2)
    return {'delivery': d, 'intensity': i, 'stress': caps, 'source': 'auto', 'why': ' '.join(why)}


def resolve(it, D, cast=None):
    L = D['lines']
    e = L.get(it['key']) or L.get(it['who'] + '|' + it['text']) or (L.get('bark|' + it['text']) if it['kind'] == 'bark' else None)
    if e:
        d = e.get('delivery', 'neutral')
        if d not in DELIVERY_NAMES: raise ValueError(f"direction.json: unknown delivery '{d}' for {it['who']}|{it['text']}")
        caps = caps_words(it['text'])
        return {'delivery': d, 'intensity': round(float(e.get('intensity', 0.6)), 2), 'stress': list(e.get('stress', caps)), 'source': 'set', 'why': e.get('note', '')}
    return auto(it, D, cast)


def key_of(e):
    """The part of a resolved direction that changes the recording."""
    return [e['delivery'], e['intensity'], sorted(e.get('stress') or [])]


# ---------------------------------------------------------------- CLI
def _script():
    return json.load(open(os.path.join(HERE, 'script.json')))['items']


def _find(items, ref):
    if re.fullmatch(r'[0-9a-f]{8}', ref): return [i for i in items if i['key'] == ref]
    if '|' in ref:
        who, t = ref.split('|', 1); m = [i for i in items if i['who'] == who and i['text'] == t]
        return m or [i for i in items if i['who'] == who and t.lower() in i['text'].lower()]
    return [i for i in items if ref.lower() in i['text'].lower()]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('list'); p.add_argument('--who'); p.add_argument('--group'); p.add_argument('--delivery'); p.add_argument('--grep')
    p.add_argument('--auto', action='store_true'); p.add_argument('--set', action='store_true')
    p = sub.add_parser('set'); p.add_argument('ref'); p.add_argument('delivery', choices=DELIVERY_NAMES); p.add_argument('intensity', nargs='?', type=float, default=0.6)
    p.add_argument('--stress', default=''); p.add_argument('--all', action='store_true', help='apply to every match (a text fragment can hit several lines)')
    p.add_argument('--note', default='')
    p = sub.add_parser('clear'); p.add_argument('ref')
    sub.add_parser('check'); sub.add_parser('stats')
    a = ap.parse_args(); D = load(); items = _script(); cast = json.load(open(os.path.join(HERE, 'cast.json')))
    if a.cmd == 'list':
        for it in items:
            if a.who and it['who'] != a.who: continue
            if a.group and it['group'] != a.group: continue
            if a.grep and a.grep.lower() not in it['text'].lower(): continue
            e = resolve(it, D, cast)
            if a.delivery and e['delivery'] != a.delivery: continue
            if a.auto and e['source'] != 'auto': continue
            if a.set and e['source'] != 'set': continue
            print(f"{it['key']}  {it['who']:8s} {e['delivery']:9s} {e['intensity']:.2f} {e['source']:4s} {it.get('cat') or it['group']:12s} {it['text'][:70]}" + (f"   [{e['why']}]" if e['why'] else ''))
    elif a.cmd == 'set':
        if a.ref.startswith('bark|'):   # one entry for every voice that records this bark
            t = a.ref[5:]; n = sum(1 for i in items if i['kind'] == 'bark' and i['text'] == t)
            if not n: sys.exit('no bark is exactly ' + repr(t))
            e = {'delivery': a.delivery, 'intensity': a.intensity}
            if a.stress: e['stress'] = [w for w in a.stress.split(',') if w]
            if a.note: e['note'] = a.note
            D['lines'][a.ref] = e; save(D); print('set', a.ref, a.delivery, a.intensity, f'({n} voices)'); return
        m = _find(items, a.ref)
        if not m: sys.exit('no line matches ' + a.ref)
        if len(m) > 1 and not a.all:
            for it in m[:20]: print(' ', it['key'], it['who'], it['text'][:80])
            sys.exit(f'{len(m)} lines match; narrow it down, use a key, or pass --all')
        for it in m:
            e = {'delivery': a.delivery, 'intensity': a.intensity, 'who': it['who'], 'text': it['text']}
            if a.stress: e['stress'] = [w for w in a.stress.split(',') if w]
            if a.note: e['note'] = a.note
            D['lines'][it['key']] = e; print('set', it['key'], it['who'], a.delivery, a.intensity, it['text'][:60])
        save(D)
    elif a.cmd == 'clear':
        ks = [k for k in D['lines'] if k == a.ref] or [i['key'] for i in _find(items, a.ref) if i['key'] in D['lines']]
        for k in ks: D['lines'].pop(k); print('cleared', k)
        save(D)
    elif a.cmd == 'check':
        keys = {i['key'] for i in items}; wt = {i['who'] + '|' + i['text'] for i in items}; bt = {'bark|' + i['text'] for i in items if i['kind'] == 'bark'}
        bad = [k for k in D['lines'] if k not in keys and k not in wt and k not in bt]
        for k in bad: print('orphan', k, D['lines'][k].get('who', ''), D['lines'][k].get('text', '')[:70])
        print(f'{len(D["lines"])} entries, {len(bad)} orphaned')
    elif a.cmd == 'stats':
        from collections import Counter
        c = Counter((resolve(i, D, cast)['delivery'], i['kind']) for i in items)
        for d in DELIVERY_NAMES: print(f"{d:10s} lines {c[(d, 'line')]:4d}  barks {c[(d, 'bark')]:4d}")


def save(D):
    with open(PATH, 'w') as f: json.dump(D, f, indent=1, ensure_ascii=False); f.write('\n')


if __name__ == '__main__':
    main()
