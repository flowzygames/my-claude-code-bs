"""Performance layer of the voice pipeline: turns a flat TTS read into a directed delivery.

numpy only, so it runs in the same venv as kokoro-onnx and in a bare python with numpy.
  params()        a delivery's settings, interpolated from neutral by intensity, with seeded per-clip variation
  plan()          split a line into chunks (sentences, ellipses, dashes), each with its own speed, pause and breath
  stress()        put stress and length on emphasised words in a Kokoro phoneme string
  render()        join the chunk renders, then: TD-PSOLA (pitch shift, contour, range, tremor, jitter, time-warp,
                  formant), LPC noise resynthesis (whisper, breathiness), zero-phase EQ, transient shaper,
                  compressor, oversampled saturation, tremolo, synthesized breaths
  finish()        speech-gated level, soft limiter, edge fades; envelope() builds the lip-sync string
  f0_track()      YIN pitch tracker, shared with measure.py
"""
import json, math, re
import numpy as np

SR = 24000
HOP = 120            # analysis hop, 5 ms
UNV = 120            # grain spacing in unvoiced stretches
VERSION = 'p2'       # bump when the rendering code changes, so every clip re-records

DELIVERY_NAMES = ['neutral', 'calm', 'warm', 'wry', 'urgent', 'angry', 'shout', 'whisper', 'scared', 'sad', 'pained', 'drunk', 'sarcastic']

# Settings at intensity 0 (neutral) and at intensity 1 for each delivery. Units: *_x factors, *_st semitones,
# *_db decibels, *_hz rates; the rest are 0..1 amounts. Anything a delivery leaves out stays at neutral.
NEUTRAL = dict(
    speed_x=1.0,     # Kokoro speed factor (on top of the speaker's recipe speed)
    sent_var=0.025,  # per-sentence random speed spread
    pitch_st=0.0,    # global pitch shift
    range_x=1.05,    # F0 excursion around the clip median
    sent_st=0.3,     # per-sentence random pitch offset spread
    decl_st=0.0,     # extra pitch ramp across each sentence (negative falls)
    final_st=0.0,    # rise-fall on the last ~0.45 s of each sentence
    tremor_st=0.0, tremor_hz=6.0,   # F0 tremor
    wander_st=0.0, wander_hz=0.7,   # slow random F0 drift
    jitter=0.0,      # cycle-to-cycle period jitter (fraction of a period)
    shimmer=0.0,     # cycle-to-cycle amplitude jitter
    warp=0.0, warp_hz=1.1,          # slow random time-warp depth (fraction)
    formant_x=1.0,   # vocal-tract scaling (>1 brighter/smaller, <1 darker/bigger)
    breathy=0.0,     # aspiration noise mixed under the voice
    whisper=0.0,     # voicing replaced by formant-shaped noise
    tremolo=0.0, tremolo_hz=5.5,    # amplitude modulation
    tilt_db=0.0,     # vocal-effort slope: rises from 500 Hz to its full value at 4 kHz and stays
    presence_db=0.0, # 1-4 kHz bell
    warmth_db=0.0,   # 250 Hz bell
    air_db=0.0,      # shelf above 4.5 kHz
    lowcut_hz=60.0,
    attack=0.0,      # onset emphasis
    comp=0.0,        # compression
    drive=0.0,       # saturation
    level_db=0.0,    # relative to the clip kind's loudness target
    pause_x=1.0,     # pause lengths
    breath=0.45,     # how often breaths are taken
    gasp=0.0,        # 0 relaxed inhale .. 1 sharp gasp
    emph=0.0,        # >0.5: auto-stress one key word per sentence
)
DELIVERIES = {
    'neutral': {},
    'calm': dict(speed_x=0.95, pitch_st=-0.6, range_x=0.85, sent_st=0.15, pause_x=1.2, level_db=-1.5, tilt_db=-1.0, warmth_db=1.5, air_db=-1.0, breath=0.6),
    'warm': dict(speed_x=0.97, pitch_st=-0.4, range_x=1.32, pause_x=1.1, warmth_db=2.5, air_db=-1.0, breathy=0.12, breath=0.55),
    'wry': dict(speed_x=0.98, pitch_st=-0.3, range_x=1.38, final_st=0.9, pause_x=1.12, presence_db=0.5),
    'urgent': dict(speed_x=1.13, pitch_st=1.2, range_x=1.25, decl_st=0.4, pause_x=0.6, tilt_db=3.0, presence_db=1.5, attack=0.3, comp=0.35, level_db=1.5, breath=0.55, gasp=0.5, sent_var=0.035),
    'angry': dict(speed_x=1.04, pitch_st=1.0, range_x=1.45, tilt_db=5.0, presence_db=2.0, warmth_db=-0.5, attack=0.5, comp=0.6, drive=0.25, level_db=2.5, pause_x=0.8, formant_x=1.02, jitter=0.004, breath=0.4, gasp=0.4),
    'shout': dict(speed_x=1.05, pitch_st=3.6, range_x=1.3, tilt_db=9.0, presence_db=3.0, warmth_db=-2.5, air_db=-1.0, lowcut_hz=120.0, attack=0.8, comp=0.85, drive=0.5, level_db=4.0, formant_x=1.05, pause_x=0.75, breath=0.8, gasp=0.6),
    'whisper': dict(speed_x=0.95, whisper=1.0, range_x=1.0, presence_db=1.0, air_db=1.0, warmth_db=-3.0, lowcut_hz=300.0, comp=0.3, level_db=-10.0, pause_x=1.15, breath=0.5),
    'scared': dict(speed_x=1.14, pitch_st=2.0, range_x=1.35, tremor_st=0.45, tremor_hz=7.5, jitter=0.012, shimmer=0.06, tremolo=0.12, tremolo_hz=6.5, breathy=0.25, pause_x=0.7, level_db=0.5, breath=1.0, gasp=0.9, sent_var=0.04),
    'sad': dict(speed_x=0.86, pitch_st=-1.6, range_x=0.7, decl_st=-1.5, tremor_st=0.15, tremor_hz=5.0, breathy=0.35, tilt_db=-3.0, presence_db=-1.0, air_db=-2.0, formant_x=0.985, level_db=-3.0, pause_x=1.5, breath=0.9, gasp=0.1),
    'pained': dict(speed_x=0.92, pitch_st=1.0, range_x=1.3, jitter=0.02, shimmer=0.1, tremor_st=0.35, tremor_hz=5.0, tremolo=0.1, tremolo_hz=4.0, breathy=0.3, tilt_db=3.0, presence_db=1.5, comp=0.5, drive=0.2, level_db=0.5, pause_x=1.3, breath=1.0, gasp=1.0),
    'drunk': dict(speed_x=0.85, pitch_st=-0.6, range_x=1.25, wander_st=1.6, wander_hz=0.7, warp=0.16, warp_hz=1.1, jitter=0.006, formant_x=0.98, breathy=0.1, tilt_db=-2.0, air_db=-4.0, pause_x=1.4, breath=0.6, sent_var=0.06),
    'sarcastic': dict(speed_x=0.94, pitch_st=0.4, range_x=1.6, final_st=1.2, pause_x=1.15, presence_db=0.5, emph=1.0),
}
_GEO = {'speed_x', 'range_x', 'formant_x', 'pause_x'}           # interpolated geometrically
_RATE = {'tremor_hz', 'wander_hz', 'warp_hz', 'tremolo_hz'}     # not scaled by intensity
GAPS = {'.': 0.20, '!': 0.16, '?': 0.22, '?!': 0.20, ';': 0.16, 'ellipsis': 0.42, 'dash': 0.10}   # silence added between chunks, s
COMMA_PAUSE = 0.15   # target length of a comma pause at pause_x 1
MIN_WORDS = 4        # sentences shorter than this are read together with the next one
EMPH = dict(accent_st=2.2, stretch=0.14, gain_db=2.0)   # what an emphasised word gets on top of its phoneme stress
BREATH = dict(lead_s=3.5, lead_words=12, next_words=6, level_db=-21.0, gasp_db=-14.0)


def signature(delivery):
    """Everything that shapes a clip of this delivery; part of the recording hash."""
    return [VERSION, NEUTRAL, DELIVERIES.get(delivery, {}), GAPS, COMMA_PAUSE, BREATH, MIN_WORDS, EMPH]


def params(delivery, intensity=0.6, seed=0, kind='line'):
    d = DELIVERIES.get(delivery, {}); i = float(min(max(intensity, 0.0), 1.5)); p = {}
    for k, n in NEUTRAL.items():
        t = d.get(k, n)
        p[k] = t if k in _RATE else n * (t / n) ** i if k in _GEO else n + (t - n) * i
    rng = np.random.default_rng(seed & 0xffffffff)
    v = 1.0 if kind == 'bark' else 0.4     # barks share a few voices, so they vary more from clip to clip
    p['pitch_st'] += rng.normal(0, 0.45 * v)
    p['speed_x'] *= 1 + float(np.clip(rng.normal(0, 0.03 * v), -0.07, 0.07))
    p['range_x'] *= 1 + float(np.clip(rng.normal(0, 0.07 * v), -0.15, 0.15))
    p['formant_x'] = float(np.clip(p['formant_x'] * (1 + rng.normal(0, 0.008 * v)), 0.9, 1.12))
    p['pause_x'] *= 1 + float(np.clip(rng.normal(0, 0.1), -0.2, 0.2))
    p.update(delivery=delivery, intensity=i, seed=int(seed), kind=kind)
    return p


# ---------------------------------------------------------------- text planning
_BRK = re.compile(r'(?P<ell>\.\.\.|…)(?=\s|$)|(?P<dash>\s*(?:—|--)\s*)|(?P<end>[.!?;]+["”’\')]*)(?=\s|$)')
_ABBR = re.compile(r'\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|No)\.$')
_FUNC = set('a an the and or but so to of in on at by for with from is are was were be been am i you he she it we they me him her us them my your his its our their this that these those there here not no do does did have has had will would can could should just very really what who how why when where if then than as up out all any some one'.split())
_CAPS = re.compile(r"\b[A-Z][A-Z']*[A-Z]\b")
ACRONYMS = {'PVPD', 'TV', 'OK', 'ID', 'FBI', 'DA', 'ER', 'CCTV', 'USA', 'PV', 'GPS', 'ATM', 'VIP', 'CEO', 'LA', 'NY', 'AM', 'PM', 'DJ', 'SWAT', 'DMV', 'IRS', 'NYPD', 'LAPD'}


def caps_words(text):
    return [w for w in _CAPS.findall(text) if w not in ACRONYMS and re.search('[AEIOUY]', w) and len(w) >= 2]


def split_chunks(text):
    """[(chunk text, break after it)], break in GAPS or 'final'."""
    out, last = [], 0
    for m in _BRK.finditer(text):
        if m.group('end') and _ABBR.search(text[last:m.end()]): continue
        if m.group('dash'):
            seg, brk = text[last:m.start()].strip(), 'dash'
            if seg: seg += '—'
        else:
            seg = text[last:m.end()].strip()
            if m.group('ell'): brk = 'ellipsis'
            else:
                e = re.sub('[^.!?;]', '', m.group('end'))
                brk = '?!' if ('?' in e and '!' in e) else '!' if '!' in e else '?' if '?' in e else ';' if ';' in e else '.'
        last = m.end()
        if not re.search(r'[A-Za-z0-9]', seg):
            if out and seg: out[-1] = (out[-1][0] + seg, out[-1][1])
            continue
        out.append((seg, brk))
    tail = text[last:].strip()
    if re.search(r'[A-Za-z0-9]', tail): out.append((tail, 'final'))
    elif out: out[-1] = (out[-1][0] + tail, out[-1][1])
    if out: out[-1] = (out[-1][0], 'final')
    # a very short sentence read on its own comes out slow and over-final: keep it with its neighbour
    nw = lambda t: len(re.findall(r"[A-Za-z0-9']+", t))
    i = 0
    while i < len(out) - 1:
        (t, b), (t2, b2) = out[i], out[i + 1]
        if b in ('.', '!', '?', '?!', ';') and (nw(t) < MIN_WORDS or nw(t2) < MIN_WORDS and b2 == 'final'):
            out[i:i + 2] = [(t + ' ' + t2, b2)]
        else: i += 1
    return out or [(text, 'final')]


def plan(text, p, base_speed=1.0, stress_words=(), rng=None):
    """Chunks to synthesize: dicts with text, speed, gap (s of silence after), breath ('lead'/'gap'/None, before it), stress words."""
    rng = rng or np.random.default_rng(p['seed'] + 1)
    bark = p['kind'] == 'bark'; chunks = split_chunks(text); out = []
    auto = set(caps_words(text)); explicit = [w for w in stress_words]
    for ci, (t, brk) in enumerate(chunks):
        words = re.findall(r"[A-Za-z0-9']+", t); nw = len(words)
        spd = base_speed * p['speed_x'] * (1.03 if bark else 1.0)
        if brk in ('!', '?!') or (brk == 'final' and t.rstrip('"”’\')').endswith('!')): spd *= 1.03
        if brk == 'ellipsis' or t.endswith('...') or t.endswith('…'): spd *= 0.95
        if nw <= 3: spd *= 1.02
        if len(chunks) > 1 and ci == len(chunks) - 1 and not t.rstrip('"”’\')').endswith(('?', '!')): spd *= 0.99
        spd *= 1 + float(np.clip(rng.normal(0, p['sent_var']), -2.5 * p['sent_var'], 2.5 * p['sent_var']))
        sw = [w for w in words if w in auto or any(w.lower() == e.lower() for e in explicit)]
        if p['emph'] >= 0.5 and not sw:
            cand = [w for w in words if w.lower() not in _FUNC and len(w) >= 4]
            if cand: sw = [cand[0]]
        gap = 0.0 if brk == 'final' else GAPS[brk] * p['pause_x'] * (0.8 if bark else 1.0) * float(rng.uniform(0.85, 1.15))
        out.append(dict(text=t, brk=brk, words=nw, speed=float(np.clip(spd, 0.55, 1.8)), gap=gap, stress=sw, breath=None, bdur=0.0, pitch=float(rng.normal(0, p['sent_st']))))
    # breaths
    gasp = p['gasp'] >= 0.6; est = sum(len(c['text']) for c in out) / 14.0 / max(0.5, p['speed_x'])
    words = sum(c['words'] for c in out)
    if (not bark and (est > BREATH['lead_s'] or words >= BREATH['lead_words']) and rng.random() < p['breath']) or \
       (gasp and rng.random() < p['breath'] * (0.8 if bark else 1.0)):
        out[0]['breath'] = 'lead'; out[0]['bdur'] = float(rng.uniform(0.14, 0.2) if gasp or bark else rng.uniform(0.22, 0.3))
    for a, b in zip(out, out[1:]):
        if a['gap'] >= 0.15 and b['words'] >= BREATH['next_words'] and rng.random() < 0.45 * p['breath']:
            b['breath'] = 'gap'; b['bdur'] = float(rng.uniform(0.14, 0.2) if gasp else rng.uniform(0.2, 0.28))
            a['gap'] = max(a['gap'], b['bdur'] + 0.08)
    return out


_V = set('aeiouɑɐɒæɔəɘɚɛɜɝɞɪɨʊʉʌʏøœɤɯᵻᵊAIOWYQ')
_PUN = set(';:,.!?¡¿—…"«»“”()')
_DIPH = {'aɪ', 'aʊ', 'eɪ', 'oʊ', 'ɔɪ', 'əʊ', 'ɪə', 'eə', 'ʊə', 'ɑɪ'}


def _parts(tok):
    i, j = 0, len(tok)
    while i < j and tok[i] in _PUN: i += 1
    while j > i and tok[j - 1] in _PUN: j -= 1
    return tok[:i], tok[i:j], tok[j:]


def stress(ph, words_ph, lengthen=True):
    """Give each emphasised word in a Kokoro phoneme string primary stress and a lengthened nucleus.
    words_ph: the emphasised words phonemized on their own (same phonemizer), in order of appearance.
    Returns (phonemes, indices of the emphasised words among the space-separated tokens). Kokoro lengthens a
    short vowel given extra length marks (about +0.1 s), ignores them on a long vowel and can drag a diphthong
    out by half a second, so only short vowels get them; render() adds a pitch accent, a stretch and a lift on
    the word as well (see EMPH)."""
    toks = ph.split(' '); used = set()
    bare = lambda s: s.replace('ˈ', '').replace('ˌ', '')
    for w in words_ph:
        wc = _parts(w.strip())[1]; wb = bare(wc)
        if not wb: continue
        for i, t in enumerate(toks):
            lead, core, trail = _parts(t)
            if i in used or bare(core) != wb: continue
            k = wc.find('ˈ'); pos = len(bare(wc[:k])) if k >= 0 else next((j for j, ch in enumerate(wb) if ch in _V), 0)
            core = wb; j = pos
            while j < len(core) and core[j] not in _V: j += 1
            diph = core[j:j + 2] in _DIPH
            if j < len(core): j += 2 if diph else 1
            if lengthen and not diph and j <= len(core) and (j == len(core) or core[j] != 'ː'): core = core[:j] + 'ːː' + core[j:]   # short monophthongs only: on diphthongs Kokoro stretches unpredictably
            toks[i] = lead + core[:pos] + 'ˈ' + core[pos:] + trail; used.add(i)
            break
    return ' '.join(toks), sorted(used)


def word_spans(ph, a):
    """Rough time span (samples) of each space-separated phoneme token in a chunk render. Phrase ends (tokens
    with , . ! ? ; : —) are pinned to the pauses found in the audio, then each phrase's speaking time is shared
    out by a per-phoneme weight, vowels heaviest. Good to a syllable or so, not to a phoneme."""
    toks = ph.split(' ')
    wt = np.array([0.15 + sum(1.0 if ch in _V else 0.4 if ch == 'ː' else 0.0 if ch in 'ˈˌ' else 0.55 for ch in _parts(t)[1]) for t in toks])
    fr = 120; nb = max(1, len(a) // fr); e = _env(np.asarray(a, np.float64), 480)[fr // 2::fr][:nb] if len(a) >= fr else np.zeros(1)
    act = e > (e.max() or 1) * 10 ** (-35 / 20); idx = np.nonzero(act)[0]
    if not len(idx): return [(0, len(a))] * len(toks)
    sp = np.zeros(nb, bool); sp[idx[0]: idx[-1] + 1] = True; pauses = []
    for s, t in _runs(e < (e.max() or 1) * 0.1):   # 100 ms or more 20 dB down: a pause (or a murmured tail)
        if s > idx[0] and t <= idx[-1] and t - s >= 20: sp[s:t] = False; pauses.append((s, t))
    # pin each phrase end to the pause nearest where the weights put it, if one is close enough, keeping order
    cw = np.cumsum(wt) / wt.sum(); span = idx[-1] - idx[0]; pe, pp, last = [], [], -1
    for i in range(len(toks) - 1):
        if not any(c in _parts(toks[i])[2] for c in '.!?…—,;:'): continue
        te = idx[0] + cw[i] * span; best = None
        for j in range(last + 1, len(pauses)):
            d = abs(pauses[j][0] - te)
            if d < max(40, 0.18 * span) and (best is None or d < best[0]): best = (d, j)
        if best: pe.append(i); pp.append(pauses[best[1]]); last = best[1]
    ends, pauses = pe, pp
    tb = [0] + [i + 1 for i in ends] + [len(toks)]; fb = [idx[0]] + [s for s, t in pauses] + [idx[-1] + 1]; fs = [idx[0]] + [t for s, t in pauses]
    out = [None] * len(toks)
    for k in range(len(tb) - 1):
        frames = np.nonzero(sp[fs[k]:fb[k + 1]])[0] + fs[k]
        if not len(frames): frames = np.array([fs[k]])
        T = len(frames); w = wt[tb[k]:tb[k + 1]]; edges = np.concatenate([[0], np.cumsum(w)]) / max(w.sum(), 1e-9) * T
        for j in range(tb[k + 1] - tb[k]):
            f0 = frames[min(T - 1, int(edges[j]))]; f1 = frames[min(T - 1, max(int(edges[j]), int(np.ceil(edges[j + 1])) - 1))] + 1
            out[tb[k] + j] = (int(f0 * fr), int(f1 * fr))
    return out


# ---------------------------------------------------------------- analysis
def _frames(x, n, hop, lead=0):
    pad = np.concatenate([np.zeros(lead), x, np.zeros(n + hop)])
    nf = 1 + len(x) // hop
    return pad[np.arange(nf)[:, None] * hop + np.arange(n)[None, :]]


def f0_track(x, fmin=60.0, fmax=520.0, thresh=0.15):
    """YIN. Returns (f0 Hz per 5 ms frame, 0 where unvoiced; aperiodicity 0..1; frame rms)."""
    W = 480; tmax = int(SR / fmin); tmin = int(SR / fmax); N = W + tmax + 2; nfft = 1 << int(math.ceil(math.log2(N + W)))
    fr = _frames(np.asarray(x, np.float64), N, HOP, lead=W // 2)
    fr = fr - fr[:, :W].mean(1, keepdims=True)
    r = np.fft.irfft(np.conj(np.fft.rfft(fr[:, :W], nfft)) * np.fft.rfft(fr, nfft), nfft)[:, :tmax + 2]
    e = np.concatenate([np.zeros((len(fr), 1)), np.cumsum(fr * fr, 1)], 1)
    tau = np.arange(tmax + 2)
    d = e[:, W][:, None] + (e[:, W + tau] - e[:, tau]) - 2 * r
    d = np.maximum(d, 0); d[:, 0] = 0
    cm = np.cumsum(d[:, 1:], 1); dn = np.ones_like(d); dn[:, 1:] = d[:, 1:] * tau[1:] / np.maximum(cm, 1e-12)
    sub = dn[:, tmin:tmax + 1]; rows = np.arange(len(sub))
    below = sub < thresh; has = below.any(1); pos = np.argmax(below, 1)
    for _ in range(60):
        nxt = np.minimum(pos + 1, sub.shape[1] - 1); better = has & (sub[rows, nxt] < sub[rows, pos])
        if not better.any(): break
        pos = np.where(better, nxt, pos)
    pos = np.where(has, pos, np.argmin(sub, 1)); val = sub[rows, pos]
    a = sub[rows, np.maximum(pos - 1, 0)]; c = sub[rows, np.minimum(pos + 1, sub.shape[1] - 1)]
    den = a - 2 * val + c; delta = np.where(np.abs(den) > 1e-12, 0.5 * (a - c) / np.where(np.abs(den) > 1e-12, den, 1), 0)
    f0 = SR / (tmin + pos + np.clip(delta, -1, 1))
    rms = np.sqrt(np.mean(fr[:, :W] ** 2, 1))
    loud = rms > (rms.max() or 1) * 10 ** (-42 / 20)
    voiced = (val < 0.3) & loud
    f0 = np.where(voiced, f0, 0.0)
    f0 = _clean_f0(f0, val)
    return f0, val, rms


def _runs(mask):
    m = np.concatenate([[0], mask.astype(np.int8), [0]]); d = np.diff(m)
    return list(zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0]))


def _clean_f0(f0, ap):
    """Octave errors and spurious runs out of a raw YIN track."""
    v = f0 > 0
    if v.sum() < 3: return np.zeros_like(f0)
    L = np.where(v, np.log2(np.maximum(f0, 1)), np.nan)
    # whole runs far from the clip's median are formant or noise lock-ons, or octave slips
    w = np.where(v, 1.0 - np.clip(ap, 0, 1), 0)
    med = float(np.nanmedian(L[v & (ap < np.percentile(ap[v], 60))])) if v.sum() > 5 else float(np.nanmedian(L))
    for s, e in _runs(v):
        rm = float(np.nanmedian(L[s:e])); dv = rm - med
        if abs(dv) > 0.8:
            k = np.round(dv)
            if abs(dv - k) < 0.35 and abs(k) <= 2: L[s:e] -= k
            else: L[s:e] = np.nan
    # inside a run: walk out from its cleanest frame, folding octave jumps and dropping what still jumps
    for s, e in _runs(~np.isnan(L)):
        seg = L[s:e]; anc = int(np.argmin(np.where(np.isnan(seg), 9, ap[s:e])))
        for rng_ in (range(anc + 1, e - s), range(anc - 1, -1, -1)):
            prev = seg[anc]
            for j in rng_:
                dv = seg[j] - prev
                if abs(dv) > 0.55: seg[j] -= np.round(dv); dv = seg[j] - prev
                if abs(dv) > 0.3: seg[j] = np.nan
                else: prev = seg[j]
        L[s:e] = seg
    out = np.where(np.isnan(L), 0.0, 2 ** np.nan_to_num(L))
    for s, e in _runs(out > 0):
        if e - s < 3: out[s:e] = 0
    for s, e in _runs(out == 0):
        if s > 0 and e < len(out) and e - s <= 2: out[s:e] = np.exp(np.linspace(np.log(out[s - 1]), np.log(out[e]), e - s + 2)[1:-1])
    for s, e in _runs(out > 0):
        if e - s >= 3: out[s + 1:e - 1] = np.median(np.stack([out[s:e - 2], out[s + 1:e - 1], out[s + 2:e]]), 0)
    return out


def _lowpass(x, fc, width=None):
    n = len(x); N = 1 << int(math.ceil(math.log2(n + 2048))); X = np.fft.rfft(x, N); f = np.fft.rfftfreq(N, 1 / SR)
    w = width or fc * 0.4
    H = np.clip((fc + w / 2 - f) / w, 0, 1); H = 0.5 - 0.5 * np.cos(np.pi * H)
    return np.fft.irfft(X * H, N)[:n]


def pitch_marks(x, f0):
    """Analysis marks: one per glottal period where voiced (consistent polarity peaks of a low-passed signal),
    every UNV samples elsewhere. Returns (marks, voiced flags)."""
    n = len(x); ft = np.arange(len(f0)) * HOP; lp = _lowpass(x, 900.0)
    marks, flags, cur = [], [], 0
    for i0, i1 in _runs(f0 > 0):
        s = max(0, i0 * HOP - HOP // 2); e = min(n, (i1 - 1) * HOP + HOP // 2)
        if e - s < 2 * SR / 500: continue
        for m in range(cur, s - UNV // 2, UNV): marks.append(m); flags.append(False)
        fs, ff = ft[i0:i1], f0[i0:i1]
        seg = lp[s:e]; sign = 1.0 if seg.max() >= -seg.min() else -1.0; y = sign * lp
        P = SR / float(np.interp(s, fs, ff)); m = s + int(np.argmax(y[s:s + int(P)])); last = None
        while m < e:
            marks.append(m); flags.append(True); last = m
            P = SR / float(np.interp(m, fs, ff)); c = m + P
            lo, hi = int(c - 0.25 * P), int(c + 0.25 * P) + 1
            if lo >= e or hi >= n: break
            sg = y[lo:hi]; idx = np.arange(lo, hi)
            sc = sg - 0.5 * np.abs(idx - c) / P * (np.abs(sg).max() + 1e-9)
            m = lo + int(np.argmax(sc))
        cur = (last + int(P)) if last is not None else e
    for m in range(cur, n, UNV): marks.append(m); flags.append(False)
    a = np.array(marks, dtype=np.int64); v = np.array(flags, dtype=bool)
    keep = np.concatenate([[True], np.diff(a) > 8]); return a[keep], v[keep]


def lpc(frames, order):
    """Autocorrelation-method LPC for a stack of windowed frames. Returns (a [nf, order+1], prediction error)."""
    N = frames.shape[1]; nfft = 1 << int(math.ceil(math.log2(2 * N)))
    S = np.fft.rfft(frames, nfft); r = np.fft.irfft(np.abs(S) ** 2, nfft)[:, :order + 1]
    lag = np.exp(-0.5 * (2 * np.pi * 50.0 * np.arange(order + 1) / SR) ** 2); r = r * lag
    r[:, 0] = r[:, 0] * 1.0001 + 1e-10
    nf = len(r); a = np.zeros((nf, order + 1)); a[:, 0] = 1; err = r[:, 0].copy()
    for i in range(1, order + 1):
        acc = r[:, i] + np.sum(a[:, 1:i] * r[:, i - 1:0:-1], 1) if i > 1 else r[:, 1].copy()
        k = -acc / err
        if i > 1: a[:, 1:i] = a[:, 1:i] + k[:, None] * a[:, i - 1:0:-1]
        a[:, i] = k; err = err * np.maximum(1 - k * k, 1e-6)
    return a, err


# ---------------------------------------------------------------- signal blocks
def _lpnoise(n, rate_hz, frame_rate, rng):
    """Smooth random curve with unit std, about rate_hz wiggles per second, sampled at frame_rate."""
    if n < 2: return np.zeros(n)
    w = rng.standard_normal(n + 64); W = np.fft.rfft(w); f = np.fft.rfftfreq(len(w), 1 / frame_rate)
    W *= np.exp(-0.5 * (f / max(rate_hz, 1e-3)) ** 2); y = np.fft.irfft(W, len(w))[32:32 + n]
    s = y.std(); return y / s if s > 1e-9 else y


def _cubic(x, pos):
    """4-point cubic (Catmull-Rom) interpolation of x at fractional positions."""
    i = np.floor(pos).astype(np.int64); t = pos - i
    xm1 = x[np.clip(i - 1, 0, len(x) - 1)]; x0 = x[np.clip(i, 0, len(x) - 1)]; x1 = x[np.clip(i + 1, 0, len(x) - 1)]; x2 = x[np.clip(i + 2, 0, len(x) - 1)]
    return x0 + 0.5 * t * (x1 - xm1 + t * (2 * xm1 - 5 * x0 + 4 * x1 - x2 + t * (3 * (x0 - x1) + x2 - xm1)))


def _halfwin(L, R):
    l = 0.5 - 0.5 * np.cos(np.pi * np.arange(L) / L) if L > 0 else np.zeros(0)
    r = 0.5 + 0.5 * np.cos(np.pi * np.arange(R) / R) if R > 0 else np.zeros(0)
    return np.concatenate([l, r])


def psola(x, marks, mv, f0, beta_f, gamma_f=None, formant=1.0, jitter=0.0, shimmer=0.0, rng=None):
    """TD-PSOLA. beta_f: pitch factor per analysis frame; gamma_f: local duration factor per frame (time-warp);
    formant: grain time-scaling (>1 raises formants). Returns (y, tmap) with tmap(t_in samples) -> t_out samples."""
    rng = rng or np.random.default_rng(0)
    n = len(x); nf = len(beta_f); ft = np.arange(nf + 1, dtype=np.float64) * HOP
    g = np.ones(nf) if gamma_f is None else np.asarray(gamma_f, np.float64)
    Tf = np.concatenate([[0.0], np.cumsum(g * HOP)])
    out_n = int(np.interp(n, ft, Tf)); warp = gamma_f is not None
    PAD = 2048; xp = np.concatenate([np.zeros(PAD), x, np.zeros(PAD)])
    y = np.zeros(out_n + 2 * PAD); ws = np.zeros_like(y)
    a = marks; K = len(a); d = np.diff(a) if K > 1 else np.array([UNV])
    # each grain spans from the previous mark to the next one, so at beta = gamma = 1 the windows sum to one
    Pl = np.minimum(np.concatenate([[min(d[0], UNV)], d]), 600); Pr = np.minimum(np.concatenate([d, [min(d[-1], UNV)]]), 600)
    t = 0.0; ip = 0
    while t < out_n:
        tin = float(np.interp(t, Tf, ft))
        while ip + 1 < K and abs(a[ip + 1] - tin) <= abs(a[ip] - tin): ip += 1
        while ip > 0 and abs(a[ip - 1] - tin) < abs(a[ip] - tin): ip -= 1
        L, R = int(Pl[ip]), int(Pr[ip]); c = float(a[ip]); amp = 1.0
        if mv[ip]:
            b = float(np.interp(tin, ft[:-1], beta_f)); step = R / b
            if shimmer: amp += float(np.clip(rng.normal(0, shimmer), -2.5 * shimmer, 2.5 * shimmer))
            if jitter: step *= 1 + float(np.clip(rng.normal(0, jitter), -2.5 * jitter, 2.5 * jitter))
        else:
            step = R
            if warp: c = float(round(tin + rng.uniform(-R / 2, R / 2)))   # stretched noise: pick grains loosely so they never repeat in step
        pos = int(round(t)); w = _halfwin(L, R)
        if formant == 1.0:
            ci = int(c) + PAD; gr = xp[ci - L: ci + R]
        else:
            gr = _cubic(xp, c + PAD + np.arange(-L, R) * formant)
        y[PAD + pos - L: PAD + pos + R] += gr * w * amp; ws[PAD + pos - L: PAD + pos + R] += w
        t += max(step, 8.0)
    y = y[PAD: PAD + out_n]; ws = ws[PAD: PAD + out_n]
    k = 240; wsm = np.convolve(ws, np.ones(k) / k, mode='same')
    y = y / np.maximum(wsm, 0.35)
    tmap = lambda ts: np.interp(ts, ft, Tf)
    return y, tmap


def lpc_noise(x, rng, order=28, nfft=512, hop=128):
    """x's formant envelope (frame by frame) imposed on white noise, frame energies matched to x."""
    n = len(x); pre = np.concatenate([[x[0]], x[1:] - 0.9 * x[:-1]])
    win = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(nfft) / nfft)
    nf = 1 + (n + nfft // 2) // hop
    pad = np.concatenate([np.zeros(nfft // 2), pre, np.zeros(nfft + hop)])
    idx = np.arange(nf)[:, None] * hop + np.arange(nfft)[None, :]
    fr = pad[idx] * win; X = np.fft.rfft(fr)
    a, err = lpc(fr, order)
    A = np.fft.rfft(a, nfft); H = np.sqrt(np.maximum(err, 1e-12))[:, None] / np.maximum(np.abs(A), 1e-6)
    noise = rng.standard_normal(len(pad)); Nf = np.fft.rfft(noise[idx] * win)
    # the envelope is of the pre-emphasised read; give a third of that tilt back so it does not hiss
    f = np.fft.rfftfreq(nfft, 1 / SR); Y = Nf * H / np.abs(1 - 0.9 * np.exp(-2j * np.pi * f / SR)) ** 0.3
    sc = np.sqrt(np.sum(np.abs(X) ** 2, 1) / np.maximum(np.sum(np.abs(Y) ** 2, 1), 1e-20)); Y *= sc[:, None]
    yf = np.fft.irfft(Y, nfft) * win
    out = np.zeros(len(pad)); norm = np.zeros(len(pad))
    for i in range(nf): out[i * hop: i * hop + nfft] += yf[i]; norm[i * hop: i * hop + nfft] += win * win
    out = out / np.maximum(norm, 1e-3)
    return out[nfft // 2: nfft // 2 + n]


def _env(x, k):
    return np.sqrt(np.convolve(x * x, np.ones(k) / k, mode='same') + 1e-12)


def _biquad_mag(kind, f0, gain_db, q, f):
    A = 10 ** (gain_db / 40); w0 = 2 * np.pi * f0 / SR; al = np.sin(w0) / (2 * q); cw = np.cos(w0)
    if kind == 'peak': b = [1 + al * A, -2 * cw, 1 - al * A]; a = [1 + al / A, -2 * cw, 1 - al / A]
    elif kind == 'hp': b = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2]; a = [1 + al, -2 * cw, 1 - al]
    elif kind == 'lp': b = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2]; a = [1 + al, -2 * cw, 1 - al]
    elif kind in ('hs', 'ls'):
        sA = 2 * np.sqrt(A) * al; s = 1 if kind == 'hs' else -1
        b = [A * ((A + 1) + s * (A - 1) * cw + sA), -2 * s * A * ((A - 1) + s * (A + 1) * cw), A * ((A + 1) + s * (A - 1) * cw - sA)]
        a = [(A + 1) - s * (A - 1) * cw + sA, 2 * s * ((A - 1) - s * (A + 1) * cw), (A + 1) - s * (A - 1) * cw - sA]
    else: raise ValueError(kind)
    z = np.exp(-1j * 2 * np.pi * f / SR)
    return np.abs(b[0] + b[1] * z + b[2] * z * z) / np.abs(a[0] + a[1] * z + a[2] * z * z)


def eq(x, bands, tilt_db=0.0):
    """Zero-phase EQ: the product of biquad magnitude responses (bands: (kind, Hz, dB, Q)) and an effort slope
    (tilt_db reached at 4 kHz, ramping in log frequency from 500 Hz), applied in one FFT."""
    bands = [b for b in bands if b[0] in ('hp', 'lp') or abs(b[2]) > 0.05]
    if (not bands and abs(tilt_db) < 0.05) or len(x) == 0: return x
    n = len(x); N = 1 << int(math.ceil(math.log2(n + 4096))); X = np.fft.rfft(x, N); f = np.fft.rfftfreq(N, 1 / SR)
    H = np.ones_like(f)
    for kind, fc, g, q in bands: H *= _biquad_mag(kind, fc, g, q, f)
    if abs(tilt_db) >= 0.05: H *= 10 ** (tilt_db * np.clip(np.log2(np.maximum(f, 1) / 500.0) / 3.0, 0, 1) / 20)
    return np.fft.irfft(X * H, N)[:n]


def _follow(e, att, rel):
    out = np.empty_like(e); s = e[0]
    for i in range(len(e)):
        v = e[i]; s = v + (s - v) * (att if v > s else rel); out[i] = s
    return out


def compress(x, amount, B=48):
    if amount <= 0 or len(x) < B * 4: return x
    n = len(x); nb = -(-n // B); xp = np.concatenate([x, np.zeros(nb * B - n)])
    e = np.sqrt(np.mean(xp.reshape(nb, B) ** 2, 1)) + 1e-9; db = 20 * np.log10(e)
    act = db > db.max() - 40; ref = 10 * np.log10(np.mean(e[act] ** 2)) if act.any() else db.max()
    thr = ref - 2 - 10 * amount; ratio = 1.5 + 4.5 * amount; knee = 6.0
    s = _follow(db, math.exp(-B / (0.003 * SR)), math.exp(-B / (0.07 * SR)))
    o = s - thr
    gr = np.where(o <= -knee / 2, 0, np.where(o >= knee / 2, o * (1 - 1 / ratio), (1 - 1 / ratio) * (o + knee / 2) ** 2 / (2 * knee)))
    gr = np.concatenate([gr[1:], gr[-1:]])  # one block of look-ahead
    gain = 10 ** (-gr / 20); tc = (np.arange(nb) + 0.5) * B
    return x * np.interp(np.arange(n), tc, gain)


def transient(x, amount, B=24):
    """Onset emphasis: boost where a fast envelope runs ahead of a slow one."""
    if amount <= 0 or len(x) < B * 4: return x
    n = len(x); nb = -(-n // B); xp = np.concatenate([x, np.zeros(nb * B - n)])
    e = np.sqrt(np.mean(xp.reshape(nb, B) ** 2, 1)) + 1e-7
    fast = _follow(e, math.exp(-B / (0.0007 * SR)), math.exp(-B / (0.02 * SR)))
    slow = _follow(e, math.exp(-B / (0.025 * SR)), math.exp(-B / (0.02 * SR)))
    floor = e.max() * 10 ** (-40 / 20)
    boost = np.clip((fast + floor) / (slow + floor), 1, 4) ** (0.9 * amount)
    boost = np.minimum(boost, 10 ** (8 * amount / 20))
    boost = np.convolve(boost, np.ones(5) / 5, mode='same'); tc = (np.arange(nb) + 0.5) * B   # gain moves over ~5 ms, never a step
    return x * np.interp(np.arange(n), tc, boost)


def saturate(x, drive):
    """tanh soft clipper on the peak-normalised signal, run at 2x sample rate."""
    if drive <= 0 or len(x) == 0: return x
    pk = float(np.percentile(np.abs(x), 99.95)) or 1.0; n = len(x); N = 1 << int(math.ceil(math.log2(n + 1024)))
    X = np.fft.rfft(x / pk, N); X2 = np.zeros(N + 1, complex); X2[:len(X)] = X
    u = np.fft.irfft(X2, 2 * N) * 2
    k = 1 + 3 * drive; s = np.tanh(k * u) / k
    S = np.fft.rfft(s); y = np.fft.irfft(S[:N // 2 + 1], N) / 2
    return y[:n] * pk


def breath_noise(n, shape_db, gasp, rng):
    """A synthesized inhale n samples long, unit RMS. shape_db: the speaker's average vocal-tract envelope (257 bins to 12 kHz)."""
    if n <= 32: return np.zeros(max(n, 0))
    N = 1 << int(math.ceil(math.log2(n + 512))); f = np.fft.rfftfreq(N, 1 / SR)
    W = np.fft.rfft(rng.standard_normal(N))
    tract = np.interp(f, np.linspace(0, SR / 2, len(shape_db)), shape_db - np.max(shape_db)) * 0.45
    H = 10 ** (tract / 20) * _biquad_mag('hp', 700.0 + 500 * gasp, 0, 0.7, f) * _biquad_mag('lp', 6500.0, 0, 0.7, f)
    H *= _biquad_mag('peak', 1700.0 + 900 * gasp, 4 + 3 * gasp, 0.9, f)
    y = np.fft.irfft(W * H, N)[256:256 + n]
    u = np.linspace(0, 1, n); rise = 0.22 if gasp > 0.5 else 0.45; fall = 0.12 if gasp > 0.5 else 0.35
    env = np.where(u < rise, np.sin(0.5 * np.pi * u / rise) ** 2, np.where(u > 1 - fall, np.cos(0.5 * np.pi * (u - 1 + fall) / fall) ** 2, 1.0))
    env *= 1 + 0.15 * _lpnoise(n, 8.0, SR, rng) * (u > 0)
    y = y * env; r = np.sqrt(np.mean(y * y)); return y / r if r > 0 else y


# ---------------------------------------------------------------- rendering
def _trim(a, lead=0.025, tail=0.06, db=-42.0):
    a = np.asarray(a, np.float64)
    if not len(a): return a
    e = _env(a, 120); pk = e.max() or 1.0; idx = np.nonzero(e > pk * 10 ** (db / 20))[0]
    if not len(idx): return a
    a = a[max(0, idx[0] - int(lead * SR)): min(len(a), idx[-1] + int(tail * SR))].copy()
    f = min(len(a) // 4, int(0.004 * SR))
    if f > 1: a[:f] *= np.linspace(0, 1, f); a[-f:] *= np.linspace(1, 0, f)
    return a


def _stretch_pauses(a, nmarks, target):
    """Lengthen the nmarks longest internal pauses of a chunk to at least target seconds."""
    if nmarks <= 0 or target <= 0 or len(a) < SR * 0.3: return a
    fr = 120; nb = len(a) // fr
    if nb < 6: return a
    e = np.sqrt(np.mean(a[:nb * fr].reshape(nb, fr) ** 2, 1)); low = e < e.max() * 10 ** (-36 / 20)
    runs = [(s, t) for s, t in _runs(low) if s > 2 and t < nb - 2 and t - s >= 4]
    runs = sorted(runs, key=lambda r: r[0] - r[1])[:nmarks]
    for s, t in sorted(runs, reverse=True):
        cur = (t - s) * fr; add = int(target * SR) - cur
        if add <= 0: continue
        mid = (s + t) // 2 * fr; f = 96
        left = a[:mid].copy(); right = a[mid:].copy(); left[-f:] *= np.linspace(1, 0, f); right[:f] *= np.linspace(0, 1, f)
        a = np.concatenate([left, np.zeros(add), right])
    return a


def _shape_db(x):
    """Average formant envelope of the louder frames (dB, 257 bins) for breath colouring."""
    nfft = 512; fr = _frames(np.asarray(x, np.float64), nfft, 256)
    if len(fr) < 2: return np.zeros(257)
    e = np.sqrt(np.mean(fr ** 2, 1)); fr = fr[e > e.max() * 0.25]
    if len(fr) == 0: return np.zeros(257)
    fr = fr * np.hanning(nfft); a, err = lpc(fr, 24)
    H = np.sqrt(err)[:, None] / np.maximum(np.abs(np.fft.rfft(a, nfft)), 1e-6)
    return 20 * np.log10(np.mean(H, 0) + 1e-9)


def render(chunks, p, rng=None):
    """chunks: plan() dicts with an 'audio' array each. Returns (y, breath mask, info)."""
    rng = rng or np.random.default_rng(p['seed'] + 2)
    parts, spans, slots, emph, pos = [], [], [], [], 0
    for ci, c in enumerate(chunks):
        a = _trim(c['audio'], lead=0.02, tail=0.10 if ci == len(chunks) - 1 else 0.035)
        ncomma = len(re.findall(r'[,:;](?=\s)', c['text']))
        a = _stretch_pauses(a, ncomma, COMMA_PAUSE * p['pause_x'])
        if c['breath']:
            lead = int((c['bdur'] + (0.03 if c['breath'] == 'lead' else 0.0)) * SR)
            if c['breath'] == 'lead': parts.append(np.zeros(lead)); slots.append((pos, int(c['bdur'] * SR))); pos += lead
            else: slots.append((pos - int((c['bdur'] + 0.04) * SR), int(c['bdur'] * SR)))
        if c.get('emph') and c.get('ph'):
            ws = word_spans(c['ph'], a)
            for wi in c['emph']:
                if wi < len(ws): emph.append((pos + ws[wi][0], pos + ws[wi][1]))
        spans.append((pos, pos + len(a), c.get('pitch', 0.0))); parts.append(a); pos += len(a)
        if c['gap'] > 0: g = int(c['gap'] * SR); parts.append(np.zeros(g)); pos += g
    x = np.concatenate(parts) if parts else np.zeros(1)
    info = {}
    # ---- pitch, timing and voice quality on the joined read
    f0, aper, frms = f0_track(x); nf = len(f0); tt = np.arange(nf) * HOP / SR
    v = f0 > 0; st = np.zeros(nf)
    if v.sum() > 4:
        L = np.where(v, 12 * np.log2(np.maximum(f0, 1)), np.nan); ref = np.nanmedian(L)
        Ls = L.copy()
        for s, e in _runs(v):
            seg = L[s:e]; k = min(7, e - s); Ls[s:e] = np.convolve(seg, np.ones(k) / k, mode='same') / np.convolve(np.ones(e - s), np.ones(k) / k, mode='same')
        dev = np.clip(np.nan_to_num(Ls - ref), -10, 10)
        st += (p['range_x'] - 1) * dev
        info['f0_ref'] = float(2 ** (ref / 12))
    st += p['pitch_st']
    for s0, s1, po in spans:
        i0, i1 = s0 // HOP, min(nf, s1 // HOP + 1)
        if i1 - i0 < 2: continue
        st[i0:i1] += po + p['decl_st'] * np.linspace(0, 1, i1 - i0)
        if p['final_st']:
            # the last voiced 0.45 s of the chunk
            vv = np.nonzero(v[i0:i1])[0]
            if len(vv):
                e_ = i0 + vv[-1] + 1; b_ = max(i0, e_ - int(0.45 * SR / HOP)); u = np.linspace(0, 1, e_ - b_)
                st[b_:e_] += p['final_st'] * np.sin(np.pi * u) ** 1.5
    if p['tremor_st']: st += p['tremor_st'] * np.sin(2 * np.pi * p['tremor_hz'] * tt + 0.8 * _lpnoise(nf, 1.5, SR / HOP, rng) + rng.uniform(0, 6.3))
    if p['wander_st']: st += p['wander_st'] * _lpnoise(nf, p['wander_hz'], SR / HOP, rng)
    gamma = 1 + p['warp'] * _lpnoise(nf, p['warp_hz'], SR / HOP, rng) if p['warp'] > 0.005 else None
    gain_f = np.zeros(nf)
    for e0, e1 in emph:   # emphasised words: pitch accent, a little longer, a little louder
        i0, i1 = e0 // HOP, min(nf, e1 // HOP + 1)
        if i1 - i0 < 3: continue
        w = np.sin(np.pi * np.linspace(0, 1, i1 - i0)) ** 1.2
        st[i0:i1] += EMPH['accent_st'] * w
        if gamma is None: gamma = np.ones(nf)
        gamma[i0:i1] += EMPH['stretch'] * w; gain_f[i0:i1] += EMPH['gain_db'] * w
    info['emph'] = len(emph)
    beta = np.clip(2 ** (st / 12), 0.6, 1.8)
    if gamma is not None: gamma = np.clip(gamma, 0.7, 1.5)
    need = np.abs(st).max() > 0.02 or gamma is not None or abs(p['formant_x'] - 1) > 0.002 or p['jitter'] > 0 or p['shimmer'] > 0
    tmap = lambda t: np.asarray(t, np.float64)
    if need and v.sum() > 4:
        marks, mv = pitch_marks(x, f0)
        y, tmap = psola(x, marks, mv, f0, beta, gamma, p['formant_x'], p['jitter'], p['shimmer'], rng)
        # keep the read's loudness contour through the resynthesis (overlap and phase effects)
        ein = _env(x, 480); eo = _env(y, 480); ein_m = np.interp(np.arange(len(y)), tmap(np.arange(len(x))), ein)
        y = y * np.clip(ein_m / np.maximum(eo, 1e-6), 0.6, 1.6)
        if emph: y = y * 10 ** (np.interp(np.arange(len(y)), tmap(np.arange(nf) * HOP), gain_f) / 20)
    else:
        y = x.copy()
    info['psola'] = bool(need)
    # ---- whisper and breathiness: formant-shaped noise
    if p['whisper'] > 0.01 or p['breathy'] > 0.01:
        nz = lpc_noise(y, rng)
        nz *= np.clip(_env(y, 240) / np.maximum(_env(nz, 240), 1e-7), 0, 4)
        gv = max(0.0, 1 - p['whisper']) ** 1.2; gn = p['whisper'] + 0.45 * p['breathy'] * (1 - p['whisper'])
        y = gv * y + gn * nz
    # ---- amplitude modulation
    if p['tremolo'] > 0:
        t = np.arange(len(y)) / SR; ph = rng.uniform(0, 6.3) + 0.6 * np.interp(t, np.arange(nf) * HOP / SR, _lpnoise(nf, 1.2, SR / HOP, rng))
        y = y * (1 + p['tremolo'] * np.sin(2 * np.pi * p['tremolo_hz'] * t + ph))
    # ---- dynamics, drive, then tone (last, so it also clears any offset the saturation leaves)
    y = transient(y, p['attack']); y = compress(y, p['comp']); y = saturate(y, p['drive'])
    y = eq(y, [('hp', p['lowcut_hz'], 0, 0.707), ('peak', 250.0, p['warmth_db'], 0.9), ('peak', 2300.0, p['presence_db'], 0.75), ('hs', 4500.0, p['air_db'], 0.7)], tilt_db=p['tilt_db'])
    # ---- breaths, placed through the time map, level relative to the speech
    mask = np.zeros(len(y), bool)
    if slots:
        act = _env(y, 480); sp = np.sqrt(np.mean(y[act > act.max() * 0.1] ** 2)) if (act > 0).any() else 0.1
        shp = _shape_db(x)
        for s0, ln in slots:
            o0 = int(tmap(max(0, s0))); ln = int(ln)
            if ln <= 0 or o0 + ln > len(y): continue
            lvl = BREATH['gasp_db'] if p['gasp'] >= 0.6 else BREATH['level_db']
            b = breath_noise(ln, shp, p['gasp'], rng) * sp * 10 ** ((lvl + rng.uniform(-2, 2)) / 20)
            if p['whisper'] > 0.5: b *= 0.6
            y[o0:o0 + ln] += b; mask[o0:o0 + ln] = True
    info['spans'] = [(int(tmap(a)), int(tmap(b))) for a, b, _ in spans]
    return y, mask, info


def finish(y, target_rms, ceiling=0.95):
    """Speech-gated RMS to target, soft limiter above 0.85, short edge fades."""
    y = np.asarray(y, np.float64); e = _env(y, 240); act = e > e.max() * 10 ** (-30 / 20)
    r = np.sqrt(np.mean(y[act] ** 2)) if act.any() else (np.sqrt(np.mean(y * y)) or 1e-6)
    y = y * (target_rms / max(r, 1e-6))
    knee = 0.85; head = ceiling - knee; a = np.abs(y); over = a > knee
    y[over] = np.sign(y[over]) * (knee + head * np.tanh((a[over] - knee) / head))
    f = min(len(y) // 4, int(0.006 * SR))
    if f > 1: y[:f] *= np.linspace(0, 1, f); y[-f:] *= np.linspace(1, 0, f)
    return y


def envelope(y, mask=None, fps=30):
    """Lip-sync string: one hex digit per frame, mouth nearly closed through breaths."""
    hop = SR // fps; n = max(1, len(y) // hop); yy = y[: n * hop]
    e = np.sqrt(np.mean(yy.reshape(n, hop) ** 2, axis=1)) if len(yy) >= hop else np.zeros(1)
    if mask is not None and len(mask) >= n * hop and mask.any():
        m = mask[: n * hop].reshape(n, hop).mean(1) > 0.5; e = np.where(m, np.minimum(e, 0.1 * e.max()), e)
    e = np.clip(e / (0.75 * (e.max() or 1e-6)), 0, 1) ** 0.8
    return '0' + ''.join('%x' % int(round(v * 15)) for v in e)
