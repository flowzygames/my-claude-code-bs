#!/usr/bin/env python3
"""Objective checks for recorded voice clips: pitch, voice quality, tone, loudness and artefacts.

  python tools/voices/measure.py clip.mp3 [clip.wav ...]       # one row per file
  python tools/voices/measure.py --png out.png a.mp3 b.mp3     # stacked spectrograms with the F0 track (needs Pillow)

Metrics (speech-active frames only, unless noted):
  dur      length in seconds (whole file)
  f0       median F0 in Hz;  range  5th-95th percentile F0 span in semitones;  f0sd  F0 standard deviation in semitones
  voiced   share of active frames with a pitch;  hnr  median harmonic-to-noise ratio in dB (autocorrelation method)
  tilt     level of 1-4 kHz minus 0.1-1 kHz in dB (higher = brighter, more effort);  hf  4-8 kHz minus 0.1-1 kHz
  rms      active RMS in dBFS;  lufs  K-weighted gated loudness (BS.1770 style);  peak  dBFS;  crest  peak minus rms
  clip     samples at or above full scale;  dc  mean offset (x1000)
  clicks   waveform discontinuities per second (second-difference outliers against the local level; the TTS's
           own sharp onsets count too, so compare against a neutral or earlier render of the same line)
  rise     median onset rise time in ms (-20 dB to -3 dB of the following peak; shorter = harder attack)
  holes    share of active frames with a 1/6-octave band (1-7 kHz) 15 dB under both neighbours, in %; holes(x, ref)
           instead counts 1/3-octave bands the MP3 coder dropped 15 dB below the pre-MP3 clip
  jit      frame-to-frame F0 roughness in % (pitch-mark trouble shows up here; scared/pained raise it on purpose)
"""
import math, os, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from perform import SR, HOP, f0_track, _env, _biquad_mag, _runs

COLS = ['dur', 'f0', 'range', 'f0sd', 'voiced', 'hnr', 'tilt', 'hf', 'rms', 'lufs', 'peak', 'crest', 'rise', 'clip', 'dc', 'clicks', 'holes', 'jit']


def load(path):
    if path.endswith('.npy'): return np.load(path).astype(np.float64)
    pcm = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), 'pipe:1'], stdout=subprocess.PIPE, check=True).stdout
    return np.frombuffer(pcm, dtype=np.float32).astype(np.float64)


def _frames(x, n, hop):
    if len(x) < n: x = np.concatenate([x, np.zeros(n - len(x))])
    k = 1 + (len(x) - n) // hop
    return x[np.arange(k)[:, None] * hop + np.arange(n)[None, :]]


def hnr_frames(x, act_db=-25.0):
    n, hop = 960, 240; fr = _frames(x, n, hop); w = np.hanning(n); nfft = 2048
    e = np.sqrt(np.mean(fr ** 2, 1)); act = e > e.max() * 10 ** (act_db / 20)
    fr = (fr - fr.mean(1, keepdims=True)) * w
    r = np.fft.irfft(np.abs(np.fft.rfft(fr, nfft)) ** 2, nfft)[:, :n // 2]
    rw = np.fft.irfft(np.abs(np.fft.rfft(w, nfft)) ** 2, nfft)[:n // 2]
    r = r / np.maximum(r[:, :1], 1e-12) / (rw / rw[0])
    lo, hi = int(SR / 500), int(SR / 60); m = np.clip(r[:, lo:hi].max(1), 1e-4, 0.9999)
    return 10 * np.log10(m / (1 - m)), act


def ltas(x, act):
    n, hop = 1024, 256; fr = _frames(x, n, hop); e = np.sqrt(np.mean(fr ** 2, 1)); a = e > e.max() * 10 ** (-30 / 20)
    P = np.mean(np.abs(np.fft.rfft(fr[a] * np.hanning(n))) ** 2, 0) if a.any() else np.ones(n // 2 + 1)
    return np.fft.rfftfreq(n, 1 / SR), P


def band(f, P, lo, hi):
    m = (f >= lo) & (f < hi); return 10 * np.log10(np.sum(P[m]) + 1e-20)


def lufs(x):
    N = 1 << int(math.ceil(math.log2(len(x) + 1))); f = np.fft.rfftfreq(N, 1 / SR)
    H = _biquad_mag('hs', 1681.0, 4.0, 0.707, f) * _biquad_mag('hp', 38.0, 0, 0.5, f)
    y = np.fft.irfft(np.fft.rfft(x, N) * H, N)[:len(x)]
    blk = int(0.4 * SR); hop = blk // 4; fr = _frames(y, blk, hop); ms = np.mean(fr ** 2, 1) + 1e-12
    l = -0.691 + 10 * np.log10(ms); g = l > -70
    if not g.any(): return -70.0
    rel = -0.691 + 10 * np.log10(np.mean(ms[g])) - 10; g &= l > rel
    return float(-0.691 + 10 * np.log10(np.mean(ms[g])))


def clicks(x, k=8.5):
    """Waveform discontinuities: second-difference samples standing k times over their local (5 ms) mean
    absolute level, counted as separate events. Plosive bursts and sharp glottal pulses register too, so read it
    against the neutral render of the same line rather than as an absolute."""
    x = np.asarray(x, np.float64)
    if len(x) < 400: return 0
    d2 = np.abs(x[2:] - 2 * x[1:-1] + x[:-2]); W = 121
    c = np.concatenate([[0.0], np.cumsum(d2)]); h = W // 2
    lo = np.clip(np.arange(len(d2)) - h, 0, len(d2)); hi = np.clip(np.arange(len(d2)) + h + 1, 0, len(d2))
    loc = (c[hi] - c[lo]) / (hi - lo)
    idx = np.nonzero(d2 > k * loc + 0.004)[0]
    return 0 if not len(idx) else 1 + int(np.sum(np.diff(idx) > 48))


def _bands(x, cs, frac):
    n, hop = 512, 128; fr = _frames(x, n, hop); S = np.abs(np.fft.rfft(fr * np.hanning(n))) ** 2; f = np.fft.rfftfreq(n, 1 / SR)
    B = [10 * np.log10(S[:, (f >= c / 2 ** (frac / 2)) & (f < c * 2 ** (frac / 2))].sum(1) + 1e-20) for c in cs]
    return np.stack(B, 1), 10 * np.log10(np.mean(fr ** 2, 1) + 1e-20)


def holes(x, ref=None):
    """% of active frames with a spectral hole. With ref (the clip before MP3 coding): a 1/3-octave band 1-8 kHz
    that the codec dropped 15 dB or more below the original. Without: a 1/6-octave band 1-7 kHz 15 dB under both
    neighbours (from 1 kHz up a band always spans several harmonics, so a dip there is not just harmonic spacing)."""
    if ref is not None:
        n = min(len(x), len(ref)); cs = 1000 * 2 ** (np.arange(0, 9) / 3.0)
        A, ea = _bands(x[:n], cs, 1 / 3); R, er = _bands(ref[:n], cs, 1 / 3)
        act = er > er.max() - 25; sig = R > R.max() - 50
        hole = (A < R - 15) & sig
        return float(100 * hole[act].any(1).mean()) if act.any() else 0.0
    cs = 1000 * 2 ** (np.arange(0, 17) / 6.0); B, e = _bands(x, cs, 1 / 6); act = e > e.max() - 25
    if not act.any(): return 0.0
    B = B[act]; hole = (B[:, 1:-1] < B[:, :-2] - 15) & (B[:, 1:-1] < B[:, 2:] - 15)
    return float(100 * hole.any(1).mean())


def rise(x):
    e = _env(x, 120)[::24]; e = 20 * np.log10(e / (e.max() or 1) + 1e-9); out = []   # 1 ms steps
    i = 1
    while i < len(e) - 5:
        if e[i - 1] < -25 <= e[i]:
            pk_i = i + int(np.argmax(e[i:i + 80])); pk = e[pk_i]
            if pk > -12:
                seg = e[max(0, i - 20):pk_i + 1]; a = np.nonzero(seg >= pk - 20)[0]; b = np.nonzero(seg >= pk - 3)[0]
                if len(a) and len(b): out.append(b[0] - a[0])
            i = pk_i + 1
        else: i += 1
    return float(np.median(out)) if out else 0.0


def metrics(x, ref=None):
    """ref: the same clip before MP3 coding, if x is the decoded MP3 (clicks are then counted on ref)."""
    x = np.asarray(x, np.float64); out = {'dur': len(x) / SR}
    e = _env(x, 240); act = e > e.max() * 10 ** (-35 / 20)
    f0, ap, rms = f0_track(x); v = f0 > 0
    fa = (np.arange(len(f0)) * HOP).clip(0, len(x) - 1); af = act[fa]
    if v.sum() > 3:
        st = 12 * np.log2(f0[v] / np.median(f0[v]))
        out.update(f0=float(np.median(f0[v])), range=float(np.percentile(st, 95) - np.percentile(st, 5)), f0sd=float(st.std()))
        jj = []
        for s, t in _runs(v):
            if t - s > 2: jj.append(np.abs(np.diff(np.log2(f0[s:t]))) * 12)
        out['jit'] = float(100 * np.mean(np.concatenate(jj)) / 12 * np.log(2)) if jj else 0.0
    else:
        out.update(f0=0.0, range=0.0, f0sd=0.0, jit=0.0)
    out['voiced'] = float((v & af).sum() / max(1, af.sum()))
    h, ha = hnr_frames(x); out['hnr'] = float(np.median(h[ha])) if ha.any() else 0.0
    f, P = ltas(x, act); low = band(f, P, 100, 1000)
    out['tilt'] = band(f, P, 1000, 4000) - low; out['hf'] = band(f, P, 4000, 8000) - low
    r = np.sqrt(np.mean(x[act] ** 2)) if act.any() else 1e-9
    out['rms'] = 20 * math.log10(max(r, 1e-9)); out['lufs'] = lufs(x)
    pk = float(np.abs(x).max()) or 1e-9; out['peak'] = 20 * math.log10(pk); out['crest'] = out['peak'] - out['rms']
    out['clip'] = int(np.sum(np.abs(x) >= 0.999)); out['dc'] = float(np.mean(x) * 1000)
    out['rise'] = rise(x)
    out['clicks'] = clicks(x if ref is None else np.asarray(ref, np.float64)) / max(out['dur'], 0.1); out['holes'] = holes(x, ref)
    return out


def fmt(m):
    w = {'dur': '%.2f', 'f0': '%.0f', 'range': '%.1f', 'f0sd': '%.2f', 'voiced': '%.2f', 'hnr': '%.1f', 'tilt': '%.1f', 'hf': '%.1f', 'rms': '%.1f', 'lufs': '%.1f',
         'peak': '%.1f', 'crest': '%.1f', 'rise': '%.0f', 'clip': '%d', 'dc': '%.2f', 'clicks': '%.1f', 'holes': '%.1f', 'jit': '%.2f'}
    return [w[c] % m[c] for c in COLS]


# ---------------------------------------------------------------- spectrogram pictures
_CM = np.array([[0, 0, 4], [40, 11, 84], [101, 21, 110], [159, 42, 99], [212, 72, 66], [245, 125, 21], [250, 193, 39], [252, 255, 164]], float)


def _cmap(v):
    v = np.clip(v, 0, 1) * (len(_CM) - 1); i = np.minimum(v.astype(int), len(_CM) - 2); t = (v - i)[..., None]
    return (_CM[i] * (1 - t) + _CM[i + 1] * t).astype(np.uint8)


def spectrogram_img(x, label='', fmax=10000, h=220, px_hop=96, dyn=70):
    from PIL import Image, ImageDraw
    n = 768; fr = _frames(np.concatenate([np.zeros(n // 2), x, np.zeros(n)]), n, px_hop)
    S = 20 * np.log10(np.abs(np.fft.rfft(fr * np.hanning(n))) + 1e-9); f = np.fft.rfftfreq(n, 1 / SR)
    top = S.max(); S = (S - (top - dyn)) / dyn
    rows = np.linspace(fmax, 0, h); img = np.stack([np.interp(rows, f, col) for col in S], 1)
    im = Image.fromarray(_cmap(img), 'RGB'); d = ImageDraw.Draw(im)
    f0, _, _ = f0_track(x)
    for i, v in enumerate(f0):
        if v > 0:
            px = int(i * HOP / px_hop); py = int((1 - v * 4 / fmax) * (h - 1))  # F0 drawn at 4x so it clears the bottom rows
            d.point([(px, py)], fill=(80, 255, 255))
    for k in range(1000, fmax, 1000):
        y = int((1 - k / fmax) * (h - 1)); d.line([(0, y), (6, y)], fill=(200, 200, 200))
    d.text((10, 4), label, fill=(255, 255, 255))
    return im


def save_png(path, clips):
    """clips: [(label, samples)], stacked top to bottom on a shared time scale."""
    from PIL import Image
    ims = [spectrogram_img(x, lab) for lab, x in clips]; W = max(i.width for i in ims) + 2; H = sum(i.height + 3 for i in ims)
    out = Image.new('RGB', (W, H), (20, 20, 24)); y = 0
    for im in ims: out.paste(im, (0, y)); y += im.height + 3
    out.save(path)


if __name__ == '__main__':
    a = sys.argv[1:]
    if a and a[0] == '--png':
        save_png(a[1], [(os.path.basename(p), load(p)) for p in a[2:]]); sys.exit(0)
    print('file'.ljust(28) + ''.join(c.rjust(8) for c in COLS))
    for p in a: print(os.path.basename(p)[:27].ljust(28) + ''.join(v.rjust(8) for v in fmt(metrics(load(p)))))
