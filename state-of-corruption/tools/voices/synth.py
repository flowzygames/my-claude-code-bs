#!/usr/bin/env python3
"""Records every line in tools/voices/script.json and writes the packs the game loads (voice/index.js, voice/<group>.js).

The voices are synthetic: Kokoro-82M (Apache-2.0) run locally through kokoro-onnx. Each speaker is a weighted blend
of the model's stock voices, set in tools/voices/cast.json. Each clip is then performed: direction.py picks a
delivery (direction.json, else heuristics) and perform.py renders it (per-sentence speed and pauses, stressed words,
breaths, pitch and contour by PSOLA, whisper, effort, dynamics). Check results with measure.py.

  pip install kokoro-onnx numpy          # plus ffmpeg on PATH
  # put kokoro-v1.0.onnx and voices-v1.0.bin (kokoro-onnx release "model-files-v1.0") in MODEL_DIR
  node tools/voices/extract.mjs
  python tools/voices/synth.py --model MODEL_DIR --cache CACHE_DIR [--only group,group] [--limit N] [--pack-only]
  # faster on a multi-core machine: one process per core, each single-threaded, then pack
  for i in 0 1 2 3; do python tools/voices/synth.py --model M --cache C --threads 1 --part $i/4 & done; wait
  python tools/voices/synth.py --model M --cache C --pack-only

A clip re-records only when its text, voice recipe, direction (delivery, intensity, stressed words) or the
performance settings of its delivery change.
"""
import argparse, base64, hashlib, json, os, subprocess, sys, time, wave
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import perform, direction  # noqa: E402

VERSION = '2'          # bump to force a re-record of everything
SR = perform.SR
FPS = 30               # lip-sync envelope rate
ACTIVE = 1.115         # speech-gated RMS / whole-clip RMS of the old single-sentence renders: keeps loudness where it was

ap = argparse.ArgumentParser()
ap.add_argument('--model', required=True); ap.add_argument('--cache', default=os.path.join(HERE, '.cache'))
ap.add_argument('--only', default=''); ap.add_argument('--limit', type=int, default=0); ap.add_argument('--bitrate', default='32k')
ap.add_argument('--part', default='')   # i/n: record only every n-th missing clip (run several processes in parallel)
ap.add_argument('--pack-only', action='store_true')   # skip recording, pack whatever is already in the cache
ap.add_argument('--keys', default='')   # record only these clip keys (comma list); no packing
ap.add_argument('--out', default=os.path.join(ROOT, 'voice'))   # where the packs go
ap.add_argument('--wav-dir', default='')   # also keep each recorded clip as a WAV (before MP3 coding), named by key
ap.add_argument('--raw-cache', default='')   # keep Kokoro's raw sentence renders, so retuning perform.py skips the TTS
ap.add_argument('--threads', type=int, default=0)   # onnxruntime threads per process (0: its default)
ap.add_argument('--script', default=os.path.join(HERE, 'script.json'))   # alternative script (auditions, samples)
ap.add_argument('--direction', default=direction.PATH)   # alternative direction file
args = script = cast = D = items = keys = None


def setup(argv=None):
    """Parse arguments and load the script, cast and direction (importable, for auditions and tests)."""
    global args, script, cast, D, items, keys
    args = ap.parse_args(argv)
    os.makedirs(args.cache, exist_ok=True)
    script = json.load(open(args.script))
    cast = json.load(open(os.path.join(HERE, 'cast.json')))
    D = direction.load(args.direction)
    items = script['items']
    only = set(filter(None, args.only.split(',')))
    if only: items = [i for i in items if i['group'] in only]
    keys = set(filter(None, args.keys.split(',')))
    if keys: items = [i for i in items if i['key'] in keys]


def recipe(it):
    r = (cast['barkVoices'] if it['kind'] == 'bark' else cast['speakers']).get(it['who']) or cast['default']
    return r


def cast_ok(it):  # a bark voice listed with only a description has not been cast yet: its lines wait
    return 'mix' in recipe(it)


_dir = {}
def dirn(it):
    if it['key'] not in _dir: _dir[it['key']] = direction.resolve(it, D, cast)
    return _dir[it['key']]


def sha(it):
    d = dirn(it)
    return hashlib.sha1(json.dumps([VERSION, recipe(it), it['text'], it['kind'], direction.key_of(d), perform.signature(d['delivery'])], sort_keys=True).encode()).hexdigest()[:20]


_k = None; _styles = {}; _ph = {}
def kokoro():
    global _k
    if _k is None:
        import onnxruntime as rt
        from kokoro_onnx import Kokoro
        so = rt.SessionOptions(); so.add_session_config_entry('session.intra_op.allow_spinning', '0')
        if args.threads: so.intra_op_num_threads = args.threads; so.inter_op_num_threads = 1
        sess = rt.InferenceSession(os.path.join(args.model, 'kokoro-v1.0.onnx'), so, providers=['CPUExecutionProvider'])
        _k = Kokoro.from_session(sess, os.path.join(args.model, 'voices-v1.0.bin'))
    return _k


def style(mix):
    key = json.dumps(mix, sort_keys=True)
    if key not in _styles:
        k = kokoro(); tot = sum(mix.values()); s = None
        for name, w in mix.items():
            v = k.get_voice_style(name) * (w / tot); s = v if s is None else s + v
        _styles[key] = s.astype(np.float32)
    return _styles[key]


def phonemize(text, lang):
    if (text, lang) not in _ph: _ph[(text, lang)] = kokoro().tokenizer.phonemize(text, lang)
    return _ph[(text, lang)]


def tts(c, r):
    """One chunk through Kokoro: phonemes (with stressed words) at the chunk's speed."""
    lang = r.get('lang', 'en-us'); t = c['text']
    for w in c['stress']: t = t.replace(w, w.lower()) if w.isupper() else t   # caps would be spelt out as letters
    ph = phonemize(t, lang)
    if c['stress']: ph, c['emph'] = perform.stress(ph, [phonemize(w.lower(), lang) for w in c['stress']])
    c['ph'] = ph
    spd = float(min(2.0, max(0.5, c['speed'])))
    raw = None
    if args.raw_cache:
        os.makedirs(args.raw_cache, exist_ok=True)
        raw = os.path.join(args.raw_cache, hashlib.sha1(json.dumps([r['mix'], lang, round(spd, 4), ph], sort_keys=True).encode()).hexdigest()[:20] + '.npy')
        if os.path.exists(raw): return np.load(raw).astype(np.float64) / 32767
    x, sr = kokoro().create(ph, voice=style(r['mix']), speed=spd, lang=lang, is_phonemes=True)
    assert sr == SR, sr
    x = np.asarray(x, dtype=np.float32).flatten()
    if raw: np.save(raw, (np.clip(x, -1, 1) * 32767).astype(np.int16))
    return x.astype(np.float64)


def render_item(it):
    """The finished clip as float samples, its breath mask, and what was done."""
    r = recipe(it); d = dirn(it); bark = it['kind'] == 'bark'
    p = perform.params(d['delivery'], d['intensity'], seed=int(it['key'], 16), kind=it['kind'])
    chunks = perform.plan(it['text'], p, base_speed=r.get('speed', 1.0), stress_words=d.get('stress') or [])
    for c in chunks: c['audio'] = tts(c, r)
    y, mask, info = perform.render(chunks, p)
    target = r.get('level', 0.12 if bark else 0.105) * ACTIVE * 10 ** (p['level_db'] / 20)
    x = perform.finish(y, target).astype(np.float32)
    info.update(params=p, chunks=[{k: v for k, v in c.items() if k != 'audio'} for c in chunks])
    return x, mask, info


def record(it):
    d = dirn(it); x, mask, info = render_item(it)
    env = perform.envelope(x, mask, FPS)
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
    if args.wav_dir:
        os.makedirs(args.wav_dir, exist_ok=True)
        with wave.open(os.path.join(args.wav_dir, it['key'] + '.wav'), 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm)
    mp3 = subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', 'pipe:0', '-codec:a', 'libmp3lame', '-b:a', args.bitrate,
                          '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', 'pipe:1'], input=pcm, stdout=subprocess.PIPE, check=True).stdout
    return mp3, {'dur': int(len(x) / SR * 1000) + 60, 'env': env, 'dir': [d['delivery'], d['intensity'], d['source']]}


def main():
    uncast = sorted({it['who'] for it in items if not cast_ok(it)})
    if uncast: print('not cast yet (skipped):', ' '.join(uncast), flush=True)
    todo = [it for it in items if cast_ok(it) and not os.path.exists(os.path.join(args.cache, sha(it) + '.json'))]
    if args.pack_only: todo = []
    if args.part:
        pi, pn = map(int, args.part.split('/')); todo = todo[pi::pn]
    if args.limit: todo = todo[: args.limit]
    print(f'{len(items)} clips, {len(todo)} to record', flush=True)
    t0 = time.time(); secs = 0
    for n, it in enumerate(todo):
        try:
            mp3, meta = record(it)
        except Exception as e:  # keep going; the line just stays silent in game
            print('FAILED', it['who'], it['text'][:60], repr(e)[:120], flush=True); continue
        h = sha(it); open(os.path.join(args.cache, h + '.mp3'), 'wb').write(mp3); json.dump(meta, open(os.path.join(args.cache, h + '.json'), 'w'))
        secs += meta['dur'] / 1000
        if n % 25 == 24: print(f'  {n + 1}/{len(todo)}  {secs / 60:.1f} min of audio in {time.time() - t0:.0f}s', flush=True)
    if args.part or args.limit or keys: return

    # ---- packs
    out = args.out; os.makedirs(out, exist_ok=True); written = {'index.js'}
    all_items = script['items']; groups = []; ik = {}; fxk = {}; total = 0; missing = 0
    for it in all_items:
        if it['group'] not in groups: groups.append(it['group'])
    for gi, g in enumerate(groups):
        ks, offs, envs, blob = [], [0], [], bytearray()
        for it in all_items:
            if it['group'] != g: continue
            p = os.path.join(args.cache, sha(it))
            if not os.path.exists(p + '.json'): missing += 1; continue
            meta = json.load(open(p + '.json')); blob += open(p + '.mp3', 'rb').read()
            ks.append(it['key']); offs.append(len(blob)); envs.append(meta['env']); ik[it['key']] = [gi, meta['dur']]
            if it.get('fx'): fxk[it['key']] = it['fx']
        name = os.path.join(out, g + '.js')
        if not ks:
            if os.path.exists(name): os.remove(name)
            continue
        with open(name, 'w') as f:
            f.write('__SOCV_PACK(' + json.dumps(g) + ',' + json.dumps({'k': ks, 'o': offs, 'e': envs, 'd': base64.b64encode(bytes(blob)).decode()}, separators=(',', ':')) + ');\n')
        written.add(g + '.js'); total += len(blob); print(f'  {g}: {len(ks)} clips, {len(blob) / 1024:.0f} KB')
    with open(os.path.join(out, 'index.js'), 'w') as f:
        f.write('window.__SOCV_INDEX=' + json.dumps({'v': 1, 'groups': groups, 'keys': ik, 'fx': cast.get('fx', {}), 'fxk': fxk}, separators=(',', ':')) + ';\n')
    for f in os.listdir(out):   # packs from an older script
        if f.endswith('.js') and f not in written: os.remove(os.path.join(out, f))
    mins = sum(v[1] for v in ik.values()) / 60000
    print(f'packed {len(ik)} clips, {mins:.1f} min, {total / 1048576:.1f} MB of MP3' + (f', {missing} missing' if missing else ''))


if __name__ == '__main__':
    setup(); main()
