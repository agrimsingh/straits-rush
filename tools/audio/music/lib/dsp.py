"""DSP primitives and effects. Stereo audio is float32 (n, 2)."""
import ctypes
import functools
import hashlib
import os
import subprocess

import numpy as np
from scipy import signal
from scipy.ndimage import minimum_filter1d, uniform_filter1d

from .core import CACHE, HERE, SR, db, rng


def _load():
    src = os.path.join(HERE, 'dsp.c')
    h = hashlib.sha1(open(src, 'rb').read()).hexdigest()[:12]
    so = os.path.join(CACHE, f'dsp-{h}.so')
    if not os.path.exists(so):
        tmp = f'{so}.{os.getpid()}'
        subprocess.run(['cc', '-O3', '-ffast-math', '-shared', '-fPIC', '-o', tmp, src, '-lm'], check=True)
        os.replace(tmp, so)
    return ctypes.CDLL(so)


_C = _load()
F = ctypes.c_float


def f32(x):
    return np.ascontiguousarray(x, dtype=np.float32)


def P(x):
    assert x.dtype == np.float32 and x.flags.c_contiguous
    return ctypes.c_void_p(x.ctypes.data)


def arr(v, n):
    return f32(np.full(n, v) if np.isscalar(v) else v)


def st(x):
    return f32(np.stack([x, x], 1)) if x.ndim == 1 else f32(x)


SHAPES = {'saw': 0, 'pulse': 1, 'tri': 2, 'sine': 3}


def osc(freq, shape='saw', pw=0.5, pwm=0.0, gain=1.0, phase=0.0, out=None):
    freq = f32(freq)
    out = np.zeros(len(freq), np.float32) if out is None else out
    _C.osc(P(out), P(freq), len(freq), F(SR), SHAPES[shape], F(pw), F(pwm), F(gain), F(phase % 1))
    return out


def filt(x, fc, res=0.1, mode='lp', stages=2):
    """Time-varying filter. x mono or stereo."""
    y = f32(x).copy()
    c = arr(fc, len(y))
    m = {'lp': 0, 'bp': 1, 'hp': 2}[mode]
    if y.ndim == 1:
        _C.svf(P(y), P(c), len(y), F(SR), F(res), m, stages)
    else:
        for k in range(2):
            ch = f32(y[:, k].copy())
            _C.svf(P(ch), P(c), len(y), F(SR), F(res), m, stages)
            y[:, k] = ch
    return y


def varispeed(x, ratio, n, start=0):
    x = f32(x)
    r = arr(ratio, n)
    ch = x.shape[1]
    out = np.zeros((n, ch), np.float32)
    k = _C.varispeed(P(x), len(x), ch, P(out), P(r), n, F(start))
    return out[:k]


def string(exc, n, f, t60=2.0, damp=0.3, stiff=-0.1, pick=0.15):
    exc = f32(exc)
    out = np.zeros(n, np.float32)
    _C.string(P(out), P(exc), len(exc), n, F(SR), F(f), F(t60), F(damp), F(stiff), F(pick))
    return out


def modes(n, md, glide=0.0, gtime=0.05, seed=1, out=None):
    """md: rows of (freq, amp, t60, attack)."""
    m = f32(np.array(md, np.float32).reshape(-1, 4))
    out = np.zeros(n, np.float32) if out is None else out
    _C.modes(P(out), n, F(SR), P(m), len(m), F(glide), F(gtime), ctypes.c_uint(seed))
    return out


def chorus(x, depth=0.0025, rate=0.6, mix=0.5):
    if x.ndim == 2:
        m = f32(x.mean(1))
        side = (x[:, 0] - x[:, 1]) / 2
    else:
        m, side = f32(x), None
    out = np.zeros((len(m), 2), np.float32)
    _C.chorus(P(m), P(out), len(m), F(SR), F(depth), F(rate), F(mix))
    if side is not None:
        out[:, 0] += side
        out[:, 1] -= side
    return out


def _biquad(kind, f, g=0.0, q=0.707):
    A = 10 ** (g / 40)
    w = 2 * np.pi * min(f, SR * 0.45) / SR
    cw, sw = np.cos(w), np.sin(w)
    al = sw / (2 * q)
    sA = 2 * np.sqrt(A) * al
    if kind == 'peak':
        b, a = [1 + al * A, -2 * cw, 1 - al * A], [1 + al / A, -2 * cw, 1 - al / A]
    elif kind == 'ls':
        b = [A * ((A + 1) - (A - 1) * cw + sA), 2 * A * ((A - 1) - (A + 1) * cw), A * ((A + 1) - (A - 1) * cw - sA)]
        a = [(A + 1) + (A - 1) * cw + sA, -2 * ((A - 1) + (A + 1) * cw), (A + 1) + (A - 1) * cw - sA]
    elif kind == 'hs':
        b = [A * ((A + 1) + (A - 1) * cw + sA), -2 * A * ((A - 1) + (A + 1) * cw), A * ((A + 1) + (A - 1) * cw - sA)]
        a = [(A + 1) - (A - 1) * cw + sA, 2 * ((A - 1) - (A + 1) * cw), (A + 1) - (A - 1) * cw - sA]
    elif kind == 'hp':
        b, a = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2], [1 + al, -2 * cw, 1 - al]
    elif kind == 'lp':
        b, a = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2], [1 + al, -2 * cw, 1 - al]
    else:
        raise ValueError(kind)
    return np.array(b + a) / a[0]


def eq(x, *bands):
    """eq(x, ('hp', 120), ('peak', 400, -3), ('hs', 8000, 2, 0.7), ('lp24', 9000))"""
    sos = []
    for b in bands:
        if b[0] in ('hp24', 'lp24'):
            sos += [_biquad(b[0][:2], b[1], 0, 0.54), _biquad(b[0][:2], b[1], 0, 1.31)]
        else:
            sos.append(_biquad(*b))
    if not sos:
        return x
    return f32(signal.sosfilt(np.array(sos), x, axis=0))


def bp(x, lo, hi, order=2):
    return f32(signal.sosfilt(signal.butter(order, [lo, min(hi, 23000)], 'bandpass', fs=SR, output='sos'), x, axis=0))


def lp(x, f, order=2):
    return f32(signal.sosfilt(signal.butter(order, min(f, 23000), 'lowpass', fs=SR, output='sos'), x, axis=0))


def hp(x, f, order=2):
    return f32(signal.sosfilt(signal.butter(order, f, 'highpass', fs=SR, output='sos'), x, axis=0))


def active_rms(x):
    """Mean power (dB) over the louder half of 50 ms blocks; robust to sparse parts."""
    m = x if x.ndim == 1 else x.mean(1)
    h = 2400
    n = max(1, len(m) // h)
    p = (m[:n * h].astype(np.float64) ** 2).reshape(n, -1).mean(1) if len(m) >= h else np.array([(m ** 2).mean()])
    p = p[p > p.max() * 1e-3]
    if not len(p):
        return -120.0
    top = np.sort(p)[len(p) // 3:]
    return float(10 * np.log10(top.mean() + 1e-12))


def comp(x, amount=4.0, ratio=3.0, att=0.01, rel=0.12, mix=1.0, key=None):
    """Level-relative compressor: threshold sits `amount` dB below the part's active level."""
    src = x if key is None else key
    k = f32(src if src.ndim == 1 else src.mean(1))
    lvl = active_rms(k) + 3
    g = np.ones(len(k), np.float32)
    thr = lvl - amount / (1 - 1 / ratio)
    _C.comp(P(k), P(g), len(k), F(SR), F(thr), F(ratio), F(att), F(rel), F(6.0))
    y = x * (g if x.ndim == 1 else g[:, None]) * np.float32(db(amount * 0.8))
    return f32(y if mix >= 1 else mix * y + (1 - mix) * x)


def sat(x, drive=2.0, mix=1.0, asym=0.1):
    """Soft saturation, oversampled 2x, normalised to the part's level."""
    ref = float(db(active_rms(x))) * 2.5
    u = signal.resample_poly(x / ref, 2, 1, axis=0)
    y = (np.tanh(u * drive + asym) - np.tanh(asym)) / np.tanh(drive)
    y = signal.resample_poly(y, 1, 2, axis=0)[:len(x)] * ref
    return f32(mix * y + (1 - mix) * x)


def amp(x, drive=4.0):
    """Guitar amp and cabinet."""
    y = eq(x, ('hp', 180), ('peak', 800, 5, 0.8))
    y = sat(y, drive, 1.0, 0.25)
    return eq(y, ('hp24', 90), ('peak', 140, 2), ('peak', 500, -2), ('peak', 2200, 2), ('lp24', 5500))


def pan(x, p=0.0):
    """Constant-power pan for mono, balance for stereo. p in -1..1."""
    a = (np.clip(p, -1, 1) + 1) * np.pi / 4
    l, r = np.cos(a) * 1.4142, np.sin(a) * 1.4142
    if x.ndim == 1:
        return f32(np.stack([x * l, x * r], 1))
    return f32(x * np.array([l, r], np.float32))


def width(x, w=1.0, mono_below=0):
    m, s = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2 * w
    if mono_below:
        s = hp(s, mono_below, 4)
    return f32(np.stack([m + s, m - s], 1))


@functools.lru_cache(None)
def impulse(t60=1.8, predelay=0.02, damp=0.5, er=0.5, seed=7, bright=9000):
    """Generated stereo room impulse response: early reflections plus a band-wise decaying tail."""
    r = rng('ir', seed)
    n = int(t60 * 1.1 * SR)
    t = np.arange(n) / SR
    ir = np.zeros((n, 2))
    edges = [20, 250, 600, 1500, 3500, 7000, 20000]
    for i in range(len(edges) - 1):
        k = i / 5
        tt = t60 * (1.0 - 0.8 * damp * k ** 1.3) * (0.8 if i == 0 else 1.0)
        noise = signal.sosfilt(signal.butter(2, [edges[i], edges[i + 1]], 'bandpass', fs=SR, output='sos'),
                               r.standard_normal((n, 2)), axis=0)
        ir += noise * (np.exp(-6.9 * t / tt) * (1 - np.exp(-t / 0.03)))[:, None]
    ir /= np.sqrt((ir ** 2).sum(0))
    e = np.zeros((n, 2))
    for j in range(14):
        d = int(SR * (0.004 + 0.07 * (j / 14) ** 1.2 + r.uniform(0, 0.004)))
        g = 0.35 * np.exp(-j / 7)
        e[d, 0] += g * r.uniform(0.4, 1) * r.choice([-1, 1])
        e[d + int(r.integers(10, 200)), 1] += g * r.uniform(0.4, 1) * r.choice([-1, 1])
    ir = lp(ir + er * lp(e, 6000), bright)
    ir = np.concatenate([np.zeros((int(predelay * SR), 2), np.float32), ir])
    return f32(ir / np.sqrt((ir ** 2).sum(0).mean()))


def convolve(x, ir):
    return f32(np.stack([signal.oaconvolve(x[:, c], ir[:, c]) for c in range(2)], 1))


def pingpong(x, sec, fb=0.35, taps=5, tone=3500):
    d = int(sec * SR)
    m = x.mean(1)
    out = np.zeros((len(m) + d * taps, 2), np.float32)
    cur, g = m, 1.0
    for i in range(1, taps + 1):
        cur = hp(lp(cur, tone), 300)
        c = i % 2
        out[i * d:i * d + len(m), c] += cur * g
        out[i * d:i * d + len(m), 1 - c] += cur * g * 0.25
        g *= fb
    return out


def duck_env(n, hits, depth_db=6.0, rel=0.16, att=0.004):
    """Gain curve that dips at each hit sample index."""
    g = np.ones(n, np.float32)
    na, nr = int(att * SR), int(rel * SR)
    depth = 1 - float(db(-depth_db))
    shape = np.concatenate([np.linspace(0, 1, na), (1 - np.linspace(0, 1, nr)) ** 2])
    shape = (1 - depth * shape).astype(np.float32)
    for h in hits:
        a = int(h) - na
        s = shape[max(0, -a):max(0, min(len(shape), n - a))]
        a = max(a, 0)
        g[a:a + len(s)] = np.minimum(g[a:a + len(s)], s)
    return g


def adsr(n, gate, a=0.005, d=0.2, s=0.7, r=0.1):
    """Envelope of n samples; gate in samples. d and r are approximate times to settle."""
    t = np.arange(n) / SR
    env = np.where(t < a, t / max(a, 1e-4), s + (1 - s) * np.exp(-(t - a) * 3 / max(d, 1e-3)))
    if gate < n:
        lvl = env[max(gate - 1, 0)]
        k = n - gate
        env[gate:] = lvl * np.exp(-np.arange(k) / SR * 5 / max(r, 1e-3))
        f = min(k, 240)
        env[n - f:] *= np.linspace(1, 0, f)
    return f32(env)


def fade_out(x, start, length):
    x = x[:start + length].copy()
    k = len(x) - start
    if k > 0:
        c = np.linspace(1, 0, k) ** 2
        x[start:] *= c if x.ndim == 1 else c[:, None]
    return x


def spread(x, amount=0.35):
    """Mono-compatible width: a decorrelated copy added to one side and subtracted from the other."""
    m = x.mean(1)
    ir = impulse(0.12, 0.0, 0.7, 0.0, 21, 7000)[:int(0.04 * SR), 0].copy()
    ir *= np.linspace(1, 0, len(ir))
    ir /= np.sqrt((ir ** 2).sum())
    s = hp(signal.oaconvolve(m, ir)[:len(m)], 400) * amount
    return f32(np.stack([x[:, 0] + s, x[:, 1] - s], 1))


def tame(x, crest_db=12.0):
    """Pull down peaks that stick out more than crest_db above the part's active level."""
    ceiling = active_rms(x) + 3 + crest_db
    a = np.abs(x).max(1)
    g = np.minimum(1, float(db(ceiling)) / np.maximum(a, 1e-9))
    w = int(0.003 * SR)
    g = uniform_filter1d(minimum_filter1d(g, 6 * w), 3 * w)
    return f32(x * g[:, None])


def cab(x, drive=1.8):
    """Lightly driven combo amp: tightens the lows, adds bite and rolls off like a 12-inch speaker."""
    y = eq(x, ('hp', 110), ('peak', 450, -2, 1.0), ('peak', 1600, 4, 0.8))
    y = sat(y, drive, 0.8, 0.2)
    return eq(y, ('peak', 180, 2), ('peak', 2600, 1.5, 1.5), ('peak', 4200, -3, 3), ('lp24', 6500))


def split_band(x, lo, hi):
    """Zero-phase complementary band split: x - band leaves no phase smear."""
    sos = signal.butter(2, [lo, hi], 'bandpass', fs=SR, output='sos')
    return f32(signal.sosfiltfilt(sos, x, axis=0))
