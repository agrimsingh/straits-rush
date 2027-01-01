"""DSP toolkit for the ambience generator. Mono (n,) or stereo (n, 2) float64 at 48 kHz."""
import os
import sys
import zlib
from functools import lru_cache

import numpy as np
from scipy import signal
from scipy.ndimage import uniform_filter, uniform_filter1d, maximum_filter1d

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'common'))
import aud  # noqa: E402

SR = aud.SR
STORE = os.environ.get('STUDIO_STORE', '.cache/studio')
SOURCES = os.environ.get('AMB_SOURCES', os.path.join(STORE, 'internal', 'audio', 'sources', 'ambience'))


def rng(name):
    return np.random.default_rng(zlib.crc32(str(name).encode()))


def N(sec):
    return int(round(sec * SR))


def db(g):
    return 10 ** (g / 20)


def seg(x, a, b):
    return x[N(a):N(b)]


def T(sec):
    return np.arange(N(sec)) / SR


# ---------- sources ----------
@lru_cache(maxsize=None)
def _load(name, ch):
    return aud.load(os.path.join(SOURCES, name + '.flac'), ch).astype(np.float64)


@lru_cache(maxsize=None)
def _lev(name, ch, rate):
    x = _load(name, ch)
    if rate != 1.0:
        x = resample(x, rate)
    l = aud.lufs(x)
    if l < -100:
        l = aud.lufs_max(x)
    return x * db(-20 - l)


def src(name, ch=1, gain=0.0, start=0.0, dur=None, rate=1.0, raw=False):
    """Recording excerpt normalised to -20 LUFS + gain. With dur, tiles seamlessly to fill."""
    x = _load(name, ch) if raw else _lev(name, ch, round(rate, 3))
    g = db(gain)
    if dur is None:
        return x[N(start):] * g
    need = N(dur)
    if len(x) >= N(start) + need:
        return x[N(start):N(start) + need] * g
    cyc = aud.crossfade_loop(x, min(1.0, len(x) / SR / 5))
    cyc = np.roll(cyc, -N(start) % len(cyc), axis=0)
    return np.concatenate([cyc] * (need // len(cyc) + 1))[:need] * g


def join(a, b, f):
    n = min(N(f), len(a), len(b))
    t = shape(np.linspace(0, np.pi / 2, n), a)
    return np.concatenate([a[:-n], a[-n:] * np.cos(t) + b[:n] * np.sin(t), b[n:]])


def shape(e, x):
    return e[:, None] if x.ndim == 2 else e


def resample(x, rate):
    """rate > 1 raises pitch and shortens."""
    d = int(round(200 / rate))
    return signal.resample_poly(x, d, 200, axis=0)


def varispeed(x, rate):
    pos = np.cumsum(rate)
    pos = pos[pos < len(x) - 1]
    return np.interp(pos, np.arange(len(x)), x)


def st(x):
    return np.stack([x, x], 1) if x.ndim == 1 else x


def mo(x):
    return x if x.ndim == 1 else x.mean(1)


def pan(x, p):
    a = (np.asarray(p) + 1) * np.pi / 4
    return np.stack([mo(x) * np.cos(a), mo(x) * np.sin(a)], 1)


def rev(x):
    return x[:, ::-1].copy()


# ---------- filters ----------
def filt(x, kind, f, order=2, loop=False):
    sos = signal.butter(order, f, kind, fs=SR, output='sos')
    if loop:
        m = min(len(x), SR)
        return signal.sosfilt(sos, np.concatenate([x[-m:], x]), axis=0)[m:]
    return signal.sosfilt(sos, x, axis=0)


def hp(x, f, o=2, loop=False):
    return filt(x, 'highpass', f, o, loop)


def lp(x, f, o=2, loop=False):
    return filt(x, 'lowpass', f, o, loop)


def bp(x, lo, hi, o=2, loop=False):
    return filt(x, 'bandpass', [lo, hi], o, loop)


def eq(x, f, g, q=1.0):
    A = 10 ** (g / 40)
    w = 2 * np.pi * f / SR
    al = np.sin(w) / (2 * q)
    b = [1 + al * A, -2 * np.cos(w), 1 - al * A]
    a = [1 + al / A, -2 * np.cos(w), 1 - al / A]
    return signal.lfilter(b, a, x, axis=0)


def reson(x, f, q):
    b, a = signal.iirpeak(f, q, fs=SR)
    return signal.lfilter(b, a, x, axis=0)


# ---------- envelopes ----------
def fade(x, a=0.01, b=0.05):
    x = x.copy()
    na, nb = min(N(a), len(x)), min(N(b), len(x))
    if na:
        x[:na] *= shape(np.sin(np.linspace(0, np.pi / 2, na)) ** 2, x)
    if nb:
        x[-nb:] *= shape(np.cos(np.linspace(0, np.pi / 2, nb)) ** 2, x)
    return x


def drift(n, r, period=3.0, depth=1.0):
    """Smooth periodic random curve in roughly [-1, 1]."""
    k = max(2, int(n / SR / period))
    pts = r.uniform(-1, 1, k)
    t = np.arange(n) * k / n
    i = t.astype(int)
    fr = t - i
    fr = fr * fr * (3 - 2 * fr)
    return (pts[i % k] * (1 - fr) + pts[(i + 1) % k] * fr) * depth


def rms(x, win=0.5):
    m = mo(x)
    return np.sqrt(uniform_filter1d(m ** 2, max(1, N(win)), mode='wrap') + 1e-12)


def level(x, amt=0.6, win=1.5, lim=8):
    """Slow gain riding that evens out a bed."""
    e = 20 * np.log10(rms(x, win))
    g = np.clip((np.median(e) - e) * amt, -lim, lim)
    return x * shape(db(uniform_filter1d(g, N(win / 2), mode='wrap')), x)


def tame(x, over=8.0):
    """Pull down conspicuous events more than `over` dB above the median."""
    e = 20 * np.log10(rms(x, 0.15))
    g = -np.maximum(0, e - np.median(e) - over)
    g = -maximum_filter1d(-g, N(0.2), mode='wrap')
    return x * shape(db(uniform_filter1d(g, N(0.15), mode='wrap')), x)


def loopify(x, sec, f=1.5):
    assert len(x) >= N(sec + f) - 2, (len(x) / SR, sec)
    return aud.crossfade_loop(x[:N(sec) + N(f)], f)[:N(sec)]


def buf(sec, ch=1):
    return np.zeros(N(sec) if ch == 1 else (N(sec), 2))


def add(dst, x, t, g=0.0, wrap=True):
    if dst.ndim == 2:
        x = st(x)
    i = N(t) if t >= 0 else 0
    x = x * db(g)
    if wrap:
        i %= len(dst)
        pos = 0
        while pos < len(x):
            k = min(len(dst) - i, len(x) - pos)
            dst[i:i + k] += x[pos:pos + k]
            pos += k
            i = 0
    else:
        k = min(len(dst) - i, len(x))
        if k > 0:
            dst[i:i + k] += x[:k]
    return dst


# ---------- noise and space ----------
def noise(sec, r, slope=0.0, ch=1):
    """Periodic coloured noise, slope in dB/octave."""
    n = N(sec)
    f = np.fft.rfftfreq(n, 1 / SR)
    amp = np.maximum(f, 20) ** (slope / 6.02)
    amp /= amp[np.searchsorted(f, 1000)]
    amp[f < 15] = 0
    outs = []
    for _ in range(ch):
        z = (r.standard_normal(len(f)) + 1j * r.standard_normal(len(f))) * amp
        y = np.fft.irfft(z, n)
        outs.append(y / y.std())
    return outs[0] if ch == 1 else np.stack(outs, 1)


def at(x, lufs_db):
    return x * db(lufs_db - aud.lufs(x))


@lru_cache(maxsize=32)
def ir(decay=1.5, damp=0.5, pre=0.015, ch=2, seed=1, er=0.5):
    r = rng(f'ir{decay}{seed}')
    n = N(decay * 1.2)
    t = np.arange(n) / SR
    f = np.fft.rfftfreq(n, 1 / SR)
    chans = []
    for c in range(ch):
        y = np.zeros(n)
        edges = [0, 300, 1200, 4000, 30000]
        for b in range(4):
            z = r.standard_normal(len(f)) + 1j * r.standard_normal(len(f))
            z[(f < edges[b]) | (f >= edges[b + 1])] = 0
            rt = decay * (1 - damp * b / 3.5)
            y += np.fft.irfft(z, n) * np.exp(-6.9 * t / rt)
        y *= np.minimum(1, t / 0.04)
        y /= np.sqrt((y ** 2).sum())
        for k in range(8):
            y[N(r.uniform(0.004, 0.07))] += er * r.choice([-1, 1]) * r.uniform(0.1, 0.3)
        chans.append(np.concatenate([np.zeros(N(pre)), y]))
    return chans[0] if ch == 1 else np.stack(chans, 1)


def verb(x, wet=0.3, decay=1.5, damp=0.5, pre=0.015, loop=False, ch=None, seed=1):
    ch = ch or (1 if x.ndim == 1 else 2)
    h = ir(decay, damp, pre, ch, seed)
    if ch == 2:
        xs = st(x)
        w = np.stack([signal.oaconvolve(xs[:, c], h[:, c]) for c in range(2)], 1)
    else:
        xs = mo(x)
        w = signal.oaconvolve(xs, h)
    if loop:
        return xs + wet * aud.wrap_tail(w, len(xs))
    y = w * wet
    y[:len(xs)] += xs
    return y


def denoise(x, strength=1.6, floor=0.12):
    """Spectral subtraction against the quiet 20th percentile."""
    f, t, S = signal.stft(x, SR, nperseg=2048)
    mag = np.abs(S)
    nz = np.percentile(mag, 25, axis=1, keepdims=True)
    g = np.clip(1 - strength * nz / (mag + 1e-12), floor, 1)
    g = uniform_filter(g, (3, 3))
    return signal.istft(S * g, SR, nperseg=2048)[1][:len(x)]


def events(x, n=12, pre=0.01, post=0.25, gap=0.3):
    """The n strongest separated hits in a recording."""
    e = rms(x, 0.01)[::240]
    idx, _ = signal.find_peaks(e, distance=max(1, int(gap * 200)))
    idx = sorted(idx, key=lambda i: -e[i])[:n]
    out = []
    for i in sorted(idx):
        c = i * 240
        s = x[max(0, c - N(pre)):c + N(post)]
        out.append(fade(s / (np.abs(s).max() + 1e-9), 0.004, post * 0.5))
    return out


def modal(freqs, decays, amps, dur, r=None):
    t = T(dur)
    y = np.zeros_like(t)
    for f, d, a in zip(freqs, decays, amps):
        ph = r.uniform(0, 6.28) if r is not None else 0
        y += a * np.sin(2 * np.pi * f * t + ph) * np.exp(-t / d)
    return y * np.minimum(1, t / 0.0015)


def strike(dur, r, lo=500, hi=8000, tau=0.004):
    t = T(dur)
    return bp(r.standard_normal(len(t)), lo, hi) * np.exp(-t / tau)


def walla(sec, names, r, layers=5, ch=1, cut=3200, scatter=True):
    """Stack offset, pitch-shifted, equalised slices of crowd recordings until no sentence survives."""
    out = buf(sec, ch)
    for L in range(layers):
        nm = names[L % len(names)]
        rate = r.choice([0.94, 0.97, 1.0, 1.03, 1.06])
        x = tame(level(hp(src(nm, 1, rate=rate), 140), 0.8, 0.6, 10), 3)
        x = at(x, -20)
        layer = buf(sec)
        if scatter:
            t0, t = r.uniform(0, 1), 0.0
            while t < sec:
                seg = r.uniform(2.5, 4.5)
                s0 = r.integers(0, max(1, len(x) - N(seg)))
                add(layer, fade(x[s0:s0 + N(seg)], 0.6, 0.6), t0 + t)
                t += seg - 0.6
        else:
            layer = loopify(np.concatenate([x, x, x])[N(r.uniform(0, 5)):], sec)
        layer *= db(r.uniform(-2, 1))
        if ch == 2:
            out += pan(layer, (L / max(1, layers - 1)) * 1.6 - 0.8)
        else:
            out += layer
    out = lp(out, cut, 2, True)
    return at(out, -20)


def passby(x, sec, dist=8.0, speed=14.0, dark=900, bright=9000, r=None):
    """Apply distance, air absorption and doppler for a straight pass. x must be long enough."""
    n = N(sec)
    t = np.arange(n) / SR - sec / 2
    d = np.hypot(speed * t, dist)
    pos = np.arange(n) - (d - dist) / 343 * SR
    pos = np.clip(pos - pos.min(), 0, len(x) - 1)
    y = np.interp(pos, np.arange(len(x)), x)
    near = (dist / d)
    g = near ** 1.3
    y = g * (near * lp(y, bright) + (1 - near) * lp(y, dark))
    return fade(y, sec * 0.2, sec * 0.25)
