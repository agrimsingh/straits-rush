"""Shared offline helpers: I/O, loudness, seamless-loop MP3 export, banks, metrics.

Import with:
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'common'))
    import aud
Audio arrays are float32, shape (n,) mono or (n, 2) stereo, at aud.SR.
"""
import json
import os
import subprocess

import numpy as np
from scipy import signal
from scipy.ndimage import minimum_filter1d, uniform_filter1d

SR = 48000
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
ASSETS = os.environ.get('AUDIO_ASSETS', os.path.join(ROOT, 'public', '__cursor', 'assets', 'audio'))
LOOP_MARGIN = 0.2  # seconds of wrapped audio on each side of a loop


def _f32(x):
    return np.ascontiguousarray(x, dtype=np.float32)


def stereo(x):
    x = np.asarray(x)
    return np.stack([x, x], 1) if x.ndim == 1 else x


def mono(x):
    x = np.asarray(x)
    return x if x.ndim == 1 else x.mean(1)


def _ff(args, data=None):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-v', 'error', '-y'] + args, input=data, capture_output=True)
    if r.returncode:
        raise RuntimeError(r.stderr.decode(errors='replace'))
    return r.stdout


def _raw(x):
    ch = 1 if x.ndim == 1 else x.shape[1]
    return ['-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', 'pipe:0']


def load(path, channels=2):
    b = _ff(['-i', path, '-f', 'f32le', '-ar', str(SR), '-ac', str(channels), 'pipe:1'])
    x = np.frombuffer(b, np.float32).copy()
    return x if channels == 1 else x.reshape(-1, channels)


def save_wav(path, x):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    x = _f32(x)
    _ff(_raw(x) + ['-c:a', 'pcm_f32le', path], x.tobytes())


def write_bank(name, bank):
    p = os.path.join(ROOT, 'src', 'audio', 'banks', name + '.json')
    with open(p, 'w') as f:
        json.dump(bank, f, indent=1)
        f.write('\n')


def _kweight(x):
    x = x if x.ndim == 2 else x[:, None]
    b1 = [1.53512485958697, -2.69169618940638, 1.19839281085285]
    a1 = [1.0, -1.69065929318241, 0.73248077421585]
    b2 = [1.0, -2.0, 1.0]
    a2 = [1.0, -1.99004745483398, 0.99007225036621]
    return signal.lfilter(b2, a2, signal.lfilter(b1, a1, x.astype(np.float64), axis=0), axis=0)


def _blocks(x, win=0.4, hop=0.1):
    y = _kweight(x)
    # Mono is measured as if played on both channels.
    p = (y ** 2).sum(1) * (2 if y.shape[1] == 1 else 1)
    w, h = int(win * SR), int(hop * SR)
    if len(p) < w:
        return np.array([p.sum() / w])
    c = np.concatenate([[0], np.cumsum(p)])
    i = np.arange(0, len(p) - w + 1, h)
    return (c[i + w] - c[i]) / w


def _db(p):
    return -0.691 + 10 * np.log10(np.maximum(p, 1e-12))


def lufs(x):
    b = _blocks(x)
    b = b[_db(b) > -70]
    if not len(b):
        return -120.0
    b = b[_db(b) > _db(b.mean()) - 10]
    return float(_db(b.mean()))


def lufs_max(x, win=0.4):
    return float(_db(_blocks(x, win, 0.05).max()))


def true_peak(x):
    return float(20 * np.log10(max(np.abs(signal.resample_poly(x, 4, 1, axis=0)).max(), 1e-9)))


def limit(x, ceiling_db=-1.5, loop=False):
    """Look-ahead peak limiter. For loops processes a wrapped copy to keep the seam clean."""
    if loop:
        n = len(x)
        m = min(n, SR)
        y = limit(np.concatenate([x[-m:], x, x[:m]]), ceiling_db)
        return y[m:m + n]
    c = 10 ** (ceiling_db / 20)
    a = np.abs(signal.resample_poly(x, 2, 1, axis=0))
    a = a if a.ndim == 1 else a.max(1)
    a = a[:2 * len(x)].reshape(-1, 2).max(1)
    g = np.minimum(1, c / np.maximum(a, 1e-9))
    w = int(0.004 * SR)
    g = uniform_filter1d(minimum_filter1d(g, 4 * w + 1), 2 * w)
    slow = uniform_filter1d(minimum_filter1d(g, 20 * w), 10 * w)
    g = np.minimum(g, 0.5 * (g + slow))
    return x * (g if x.ndim == 1 else g[:, None])


def norm(x, target=-16.0, ceiling_db=-1.5, loop=False, short=False):
    """Normalise to a loudness target (integrated, or max momentary when short=True) and limit."""
    x = np.nan_to_num(np.asarray(x, np.float64))
    meas = lufs_max if short else lufs
    y = x * 10 ** ((target - meas(x)) / 20)
    for _ in range(3):
        z = limit(y, ceiling_db, loop)
        err = target - meas(z)
        if err < 0.3:
            return z
        y = y * 10 ** (err / 20)
    return limit(y, ceiling_db, loop)


def crossfade_loop(x, fade=0.5):
    """Make a seamless loop from material; output is `fade` seconds shorter."""
    n = int(fade * SR)
    t = np.linspace(0, np.pi / 2, n)
    if x.ndim == 2:
        t = t[:, None]
    y = x[:-n].copy()
    y[:n] = x[:n] * np.sin(t) + x[-n:] * np.cos(t)
    return y


def wrap_tail(x, n):
    """Fold everything after sample n back onto the start (for tails/reverb of musical loops)."""
    y = x[:n].copy()
    rest = x[n:]
    while len(rest):
        k = min(n, len(rest))
        y[:k] += rest[:k]
        rest = rest[k:]
    return y


def export(rel, x, loop=False, kbps=None):
    """Encode to ASSETS/rel (.mp3) and return the sample entry for a bank.

    loop=False: one-shot. Leading silence is trimmed.
    loop=True: x is one seamless cycle. The file carries LOOP_MARGIN of wrapped
    audio on both sides so decoder offsets in any browser cannot break the seam.
    """
    assert rel.endswith('.mp3')
    x = np.nan_to_num(np.asarray(x, np.float64))
    m = int(LOOP_MARGIN * SR)
    e = {'file': rel}
    if loop:
        tiled = np.concatenate([x] * (int(np.ceil(m / len(x))) + 1))
        y = np.concatenate([tiled[-m:], x, tiled[:m]])
        e.update(loopStart=m / SR, loopEnd=round((m + len(x)) / SR, 6), dur=round(len(x) / SR, 6))
    else:
        a = np.abs(x) if x.ndim == 1 else np.abs(x).max(1)
        idx = np.nonzero(a > a.max() * 0.003)[0]
        if len(idx):
            x = x[max(0, idx[0] - 48):min(len(x), idx[-1] + 960)].copy()
        k = min(len(x), 480)
        ramp = np.linspace(1, 0, k)
        x[len(x) - k:] *= ramp if x.ndim == 1 else ramp[:, None]
        y = x
        e['dur'] = round(len(x) / SR, 4)
    kbps = kbps or (96 if x.ndim == 1 else 160)
    path = os.path.join(ASSETS, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    y = _f32(np.clip(y, -1, 1))
    _ff(_raw(y) + ['-c:a', 'libmp3lame', '-b:a', f'{kbps}k',
                   '-id3v2_version', '0', '-map_metadata', '-1', path], y.tobytes())
    return e


def metrics(x, loop=None):
    """Objective descriptors for review. loop=(start_s, end_s) adds a seam check."""
    m = mono(x).astype(np.float64)
    st = stereo(x).astype(np.float64)
    f, p = signal.welch(m, SR, nperseg=min(8192, len(m)))
    tot = p.sum() + 1e-20
    bands = {}
    for name, lo, hi in [('sub', 20, 60), ('low', 60, 250), ('lowmid', 250, 500), ('mid', 500, 2000),
                         ('highmid', 2000, 6000), ('high', 6000, 20000)]:
        bands[name] = round(float(10 * np.log10(p[(f >= lo) & (f < hi)].sum() / tot + 1e-12)), 1)
    sel = p[(f > 100) & (f < 10000)] + 1e-20
    rms = np.sqrt((m ** 2).mean()) + 1e-9
    st3 = _db(_blocks(x, 3.0, 0.5)) if len(x) > 3 * SR else np.array([lufs(x)])
    st3 = st3[st3 > -60] if (st3 > -60).any() else st3
    d = {
        'dur': round(len(x) / SR, 3),
        'lufs': round(lufs(x), 1),
        'lufsMaxM': round(lufs_max(x), 1),
        'lra': round(float(np.percentile(st3, 95) - np.percentile(st3, 10)), 1),
        'truePeak': round(true_peak(x), 2),
        'crest': round(float(20 * np.log10(np.abs(m).max() / rms + 1e-9)), 1),
        'clipped': int((np.abs(x) >= 0.999).sum()),
        'dc': round(float(m.mean()), 5),
        'centroid': round(float((f * p).sum() / tot)),
        'flatness': round(float(np.exp(np.log(sel).mean()) / sel.mean()), 4),
        'corr': round(float(np.corrcoef(st[:, 0], st[:, 1])[0, 1]) if st[:, 0].std() > 0 else 1.0, 2),
        'bands': bands,
    }
    if loop:
        a, b = int(round(loop[0] * SR)), min(len(m), int(round(loop[1] * SR)))
        d['seam'] = seam(m[a:b])
    return d


def seam(m):
    """Ratio of the step across the loop seam to the 99th percentile step. < ~1.5 is clean."""
    d = np.abs(np.diff(m))
    w = min(len(m) // 4, SR // 20)
    cat = np.concatenate([m[-w:], m[:w]])
    hp = signal.lfilter([1, -2, 1], [1], cat)
    ref = signal.lfilter([1, -2, 1], [1], m[:SR * 10])
    return round(float(max(abs(m[0] - m[-1]) / (np.percentile(d, 99) + 1e-7),
                           np.abs(hp[w - 2:w + 4]).max() / (np.percentile(np.abs(ref), 99.9) + 1e-7))), 2)


def spectro(src, dst, w=1600, h=700):
    """Spectrogram above a waveform. No labels, so it stays blind-review safe."""
    _ff(['-i', src, '-filter_complex',
         f'[0:a]aformat=channel_layouts=mono,asplit[a][b];'
         f'[a]showspectrumpic=s={w}x{h - 200}:legend=0:fscale=log:scale=log:color=magma:gain=2:stop=20000,scale={w}:{h - 200}[s];'
         f'color=c=0x0c1b21:s={w}x200[bg];[b]showwavespic=s={w}x200:colors=0x9fb3b5[wv];[bg][wv]overlay[v];[s][v]vstack',
         '-frames:v', '1', '-q:v', '3', dst])


def spectro_video(src, dst, start=0, dur=12):
    """Short H.264 clip with AAC audio and a scrolling spectrogram, for progress media."""
    _ff(['-ss', str(start), '-t', str(dur), '-i', src, '-filter_complex',
         '[0:a]asplit[a][b];[a]showspectrum=s=960x540:slide=scroll:fscale=log:color=magma:fps=25,format=yuv420p[v]',
         '-map', '[v]', '-map', '[b]', '-c:v', 'libx264', '-crf', '26', '-preset', 'veryfast',
         '-c:a', 'aac', '-b:a', '160k', '-t', str(dur), '-movflags', '+faststart', dst])


def cue(samples, bus='sfx', gain=0.0, pri=50, **kw):
    """Build a cue. gain in dB. Optional kw: pitchVar (semitones), gainVar (dB), maxVoices,
    cooldown (s), reverb (0..1 send), range (m, positional cutoff), duck (dB), keyRoot (midi)."""
    if isinstance(samples, dict):
        samples = [samples]
    c = {'bus': bus, 'gain': gain, 'pri': pri, 'samples': samples}
    c.update(kw)
    return c
