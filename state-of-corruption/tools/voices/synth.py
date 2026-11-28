#!/usr/bin/env python3
"""Records every line in tools/voices/script.json and writes the packs the game loads (voice/index.js, voice/<group>.js).

The voices are synthetic: Kokoro-82M (Apache-2.0) run locally through kokoro-onnx. Each speaker is a weighted blend
of the model's stock voices, set in tools/voices/cast.json.

  pip install kokoro-onnx numpy          # plus ffmpeg on PATH
  # put kokoro-v1.0.onnx and voices-v1.0.bin (kokoro-onnx release "model-files-v1.0") in MODEL_DIR
  node tools/voices/extract.mjs
  python tools/voices/synth.py --model MODEL_DIR --cache CACHE_DIR [--only group,group] [--limit N] [--pack-only]
"""
import argparse, base64, hashlib, json, os, subprocess, sys, time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
VERSION = '1'          # bump to force a re-record of everything
SR = 24000
FPS = 30               # lip-sync envelope rate

ap = argparse.ArgumentParser()
ap.add_argument('--model', required=True); ap.add_argument('--cache', default=os.path.join(HERE, '.cache'))
ap.add_argument('--only', default=''); ap.add_argument('--limit', type=int, default=0); ap.add_argument('--bitrate', default='32k')
ap.add_argument('--part', default='')   # i/n: record only every n-th missing clip (run several processes in parallel)
ap.add_argument('--pack-only', action='store_true')   # skip recording, pack whatever is already in the cache
args = ap.parse_args()
os.makedirs(args.cache, exist_ok=True)

script = json.load(open(os.path.join(HERE, 'script.json')))
cast = json.load(open(os.path.join(HERE, 'cast.json')))
items = script['items']
only = set(filter(None, args.only.split(',')))
if only: items = [i for i in items if i['group'] in only]

def recipe(it):
    r = (cast['barkVoices'] if it['kind'] == 'bark' else cast['speakers']).get(it['who']) or cast['default']
    return r

def cast_ok(it):  # a bark voice listed with only a description has not been cast yet: its lines wait
    return 'mix' in recipe(it)

def sha(it):
    return hashlib.sha1(json.dumps([VERSION, recipe(it), it['text'], it['kind']], sort_keys=True).encode()).hexdigest()[:20]

_k = None; _styles = {}
def kokoro():
    global _k
    if _k is None:
        from kokoro_onnx import Kokoro
        _k = Kokoro(os.path.join(args.model, 'kokoro-v1.0.onnx'), os.path.join(args.model, 'voices-v1.0.bin'))
    return _k

def style(mix):
    key = json.dumps(mix, sort_keys=True)
    if key not in _styles:
        k = kokoro(); tot = sum(mix.values()); s = None
        for name, w in mix.items():
            v = k.get_voice_style(name) * (w / tot); s = v if s is None else s + v
        _styles[key] = s.astype(np.float32)
    return _styles[key]

def record(it):
    r = recipe(it); text = it['text']; spd = r.get('speed', 1.0)
    if it['kind'] == 'bark': spd *= 1.03
    if text.endswith('!'): spd *= 1.04
    if '...' in text or '…' in text: spd *= 0.96
    x, sr = kokoro().create(text, voice=style(r['mix']), speed=spd, lang=r.get('lang', 'en-us'))
    assert sr == SR, sr
    x = np.asarray(x, dtype=np.float32).flatten()
    # trim silence, keep a short lead-in and tail
    a = np.abs(x); pk = float(a.max()) or 1.0; idx = np.nonzero(a > pk * 0.02)[0]
    if len(idx): x = x[max(0, idx[0] - int(0.03 * SR)): min(len(x), idx[-1] + int(0.10 * SR))]
    # loudness: fixed RMS target with a peak ceiling
    rms = float(np.sqrt(np.mean(x * x))) or 1e-6; target = r.get('level', 0.12 if it['kind'] == 'bark' else 0.105)
    g = target / rms; g = min(g, 0.92 / (float(np.abs(x).max()) or 1.0)); x = x * g
    f = int(0.006 * SR); x[:f] *= np.linspace(0, 1, f); x[-f:] *= np.linspace(1, 0, f)
    # envelope for mouth movement
    hop = SR // FPS; n = max(1, len(x) // hop); e = np.sqrt(np.mean(x[: n * hop].reshape(n, hop) ** 2, axis=1))
    e = np.clip(e / (0.75 * (e.max() or 1e-6)), 0, 1) ** 0.8
    env = '0' + ''.join('%x' % int(round(v * 15)) for v in e)
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
    mp3 = subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', 'pipe:0', '-codec:a', 'libmp3lame', '-b:a', args.bitrate,
                          '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', 'pipe:1'], input=pcm, stdout=subprocess.PIPE, check=True).stdout
    return mp3, {'dur': int(len(x) / SR * 1000) + 60, 'env': env}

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
if args.part or args.limit: sys.exit(0)

# ---- packs
out = os.path.join(ROOT, 'voice'); os.makedirs(out, exist_ok=True); written = {'index.js'}
all_items = script['items']; groups = []; keys = {}; fxk = {}; total = 0; missing = 0
for it in all_items:
    if it['group'] not in groups: groups.append(it['group'])
for gi, g in enumerate(groups):
    ks, offs, envs, blob = [], [0], [], bytearray()
    for it in all_items:
        if it['group'] != g: continue
        p = os.path.join(args.cache, sha(it))
        if not os.path.exists(p + '.json'): missing += 1; continue
        meta = json.load(open(p + '.json')); blob += open(p + '.mp3', 'rb').read()
        ks.append(it['key']); offs.append(len(blob)); envs.append(meta['env']); keys[it['key']] = [gi, meta['dur']]
        if it.get('fx'): fxk[it['key']] = it['fx']
    name = os.path.join(out, g + '.js')
    if not ks:
        if os.path.exists(name): os.remove(name)
        continue
    with open(name, 'w') as f:
        f.write('__SOCV_PACK(' + json.dumps(g) + ',' + json.dumps({'k': ks, 'o': offs, 'e': envs, 'd': base64.b64encode(bytes(blob)).decode()}, separators=(',', ':')) + ');\n')
    written.add(g + '.js'); total += len(blob); print(f'  {g}: {len(ks)} clips, {len(blob) / 1024:.0f} KB')
with open(os.path.join(out, 'index.js'), 'w') as f:
    f.write('window.__SOCV_INDEX=' + json.dumps({'v': 1, 'groups': groups, 'keys': keys, 'fx': cast.get('fx', {}), 'fxk': fxk}, separators=(',', ':')) + ';\n')
for f in os.listdir(out):   # packs from an older script
    if f.endswith('.js') and f not in written: os.remove(os.path.join(out, f))
mins = sum(v[1] for v in keys.values()) / 60000
print(f'packed {len(keys)} clips, {mins:.1f} min, {total / 1048576:.1f} MB of MP3' + (f', {missing} missing' if missing else ''))
