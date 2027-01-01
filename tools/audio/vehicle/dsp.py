"""Small DSP kit for the vehicle sound generator. Everything is mono float64 at 48 kHz.

Functions taking loop=True treat the buffer as one period, so output wraps seamlessly.
"""
import os
import sys
import warnings
import zlib

import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d, uniform_filter1d

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'common'))
import aud  # noqa: E402

SR = aud.SR


def rng(name):
    return np.random.default_rng(zlib.crc32(name.encode()))


def N(sec):
    return int(round(sec * SR))


def T(n):
    return np.arange(n) / SR


def buf(sec):
    return np.zeros(N(sec))


def rms(x):
    return float(np.sqrt(np.mean(x * x)) + 1e-12)


def un(x):
    """Unit RMS."""
    return x / rms(x)


def pk(x, a=1.0):
    return x * (a / (np.abs(x).max() + 1e-12))


def db(d):
    return 10 ** (d / 20)


def midi(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def sat(x, drive=1.5):
    """Soft saturation relative to RMS."""
    r = rms(x)
    return np.tanh(x / r * drive / 2) * r


def satp(x, drive=1.5):
    """Soft saturation relative to peak (for one-shots)."""
    p = np.abs(x).max() + 1e-12
    return np.tanh(x / p * drive) / np.tanh(drive) * p


# ---------------------------------------------------------------- filters
def _run(sos, x, loop):
    if not loop:
        return signal.sosfilt(sos, x)
    m = min(len(x), N(0.5))
    return signal.sosfilt(sos, np.concatenate([x[-m:], x]))[m:]


def lp(x, f, o=2, loop=False):
    return _run(signal.butter(o, min(f, 22000), 'low', fs=SR, output='sos'), x, loop)


def hp(x, f, o=2, loop=False):
    return _run(signal.butter(o, f, 'high', fs=SR, output='sos'), x, loop)


def bp(x, lo, hi, o=2, loop=False):
    return _run(signal.butter(o, [lo, min(hi, 22000)], 'band', fs=SR, output='sos'), x, loop)


def _rbj(f, q, g):
    A = 10 ** (g / 40)
    w = 2 * np.pi * f / SR
    al = np.sin(w) / (2 * q)
    c = np.cos(w)
    b = np.array([1 + al * A, -2 * c, 1 - al * A])
    a = np.array([1 + al / A, -2 * c, 1 - al / A])
    return np.concatenate([b / a[0], a / a[0]])[None]


def peak(x, f, q, g, loop=False):
    return _run(_rbj(f, q, g), x, loop)


def eq(x, pts, loop=False):
    """Zero-phase EQ from (hz, dB) breakpoints, interpolated on a log axis."""
    n = len(x)
    m = n if loop else int(2 ** np.ceil(np.log2(n + 4096)))
    f = np.fft.rfftfreq(m, 1 / SR)
    fs, gs = zip(*pts)
    g = db(np.interp(np.log(np.maximum(f, 1)), np.log(fs), gs))
    return np.fft.irfft(np.fft.rfft(x, m) * g, m)[:n]


def res(x, f, q, loop=False):
    """Two-pole resonator, unity gain at centre."""
    b, a = signal.iirpeak(f, q, fs=SR)
    return _run(signal.tf2sos(b, a), x, loop)


# ---------------------------------------------------------------- convolution
def conv(x, ir, loop=False):
    if loop:
        n = len(x)
        return np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(aud.wrap_tail(ir, n), n), n)
    return signal.oaconvolve(x, ir)


def fit(x, n):
    return x[:n] if len(x) >= n else np.concatenate([x, np.zeros(n - len(x))])


def mix(dst, x, at=0.0, g=1.0, loop=False):
    i = N(at)
    if loop:
        dst += np.roll(aud.wrap_tail(x, len(dst)) if len(x) > len(dst) else fit(x, len(dst)), i) * g
        return dst
    if i < len(dst):
        k = min(len(x), len(dst) - i)
        dst[i:i + k] += x[:k] * g
    return dst


def place(n, pos, amp, loop=False, tail=0):
    """Impulse train at fractional sample positions."""
    out = np.zeros(n + tail)
    i = np.floor(pos).astype(int)
    fr = pos - i
    if loop:
        np.add.at(out, i % n, amp * (1 - fr))
        np.add.at(out, (i + 1) % n, amp * fr)
    else:
        ok = (i >= 0) & (i < n - 1)
        np.add.at(out, i[ok], (amp * (1 - fr))[ok])
        np.add.at(out, i[ok] + 1, (amp * fr)[ok])
    return out


# ---------------------------------------------------------------- noise and envelopes
def white(r, n):
    return r.standard_normal(n)


def noise(r, n, pts):
    """Periodic noise shaped by (hz, dB) breakpoints."""
    return un(eq(r.standard_normal(n), pts, True))


def wobble(r, n, rate, lo=0.0):
    """Smooth periodic random signal, roughly unit std, energy below `rate` Hz."""
    k = max(2, int(rate * n / SR))
    k0 = max(1, int(lo * n / SR))
    S = np.zeros(n // 2 + 1, complex)
    idx = np.arange(k0, min(k + 1, len(S)))
    w = 1 / np.sqrt(np.arange(1, len(idx) + 1))
    S[idx] = (r.standard_normal(len(idx)) + 1j * r.standard_normal(len(idx))) * w
    return un(np.fft.irfft(S, n))


def lfo(n, cycles, ph=0.0):
    return np.sin(2 * np.pi * (round(cycles) * np.arange(n) / n + ph))


def env(n, pts, curve=1.0):
    """Envelope from (sec, value) breakpoints."""
    a, b = zip(*pts)
    e = np.interp(T(n), a, b)
    return e ** curve if curve != 1 else e


def dec(n, tau, att=0.001):
    t = T(n)
    return np.exp(-t / tau) * np.minimum(1, t / max(att, 1e-5))


def burst(r, dur, tau, lo=None, hi=None, att=0.0005):
    n = N(dur)
    x = r.standard_normal(n)
    if lo and hi:
        x = bp(x, lo, hi)
    elif lo:
        x = hp(x, lo)
    elif hi:
        x = lp(x, hi)
    return un(x) * dec(n, tau, att)


def fade(x, a=0.002, b=0.03):
    x = x.copy()
    i, j = min(len(x), N(a)), min(len(x), N(b))
    if i:
        x[:i] *= np.linspace(0, 1, i)
    if j:
        x[-j:] *= np.linspace(1, 0, j) ** 2
    return x


def sweep_noise(r, n, fc, bw=0.6, loop=False, tilt=0.0):
    """Noise through a time-varying band (bw in octaves), STFT shaped. fc per sample."""
    hop, w = 256, 1024
    x = r.standard_normal(n)
    pad = w if not loop else 0
    src = np.concatenate([x[-w:], x, x[:w]]) if loop else np.concatenate([x, np.zeros(pad + w)])
    fcs = np.concatenate([fc[-w:], fc, fc[:w]]) if loop else np.concatenate([fc, np.full(pad + w, fc[-1])])
    f, t, Z = signal.stft(src, SR, nperseg=w, noverlap=w - hop, boundary=None, padded=False)
    c = fcs[np.clip((t * SR).astype(int), 0, len(fcs) - 1)]
    lf = np.log2(np.maximum(f, 10))[:, None]
    G = np.exp(-0.5 * ((lf - np.log2(c)[None]) / bw) ** 2) * (np.maximum(c, 20) / 500)[None] ** -0.5
    if tilt:
        G = G * (np.maximum(f, 20) / 500)[:, None] ** tilt
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # edges only; trimmed below
        _, y = signal.istft(Z * G, SR, nperseg=w, noverlap=w - hop, boundary=False)
    return y[w:w + n] if loop else y[:n]


def sweep_lp(r, n, fc, slope=2.0, src=None):
    """Noise (pink-ish) through a time-varying low-pass."""
    hop, w = 256, 1024
    x = np.concatenate([r.standard_normal(n) if src is None else src, np.zeros(w)])
    fcs = np.concatenate([fc, np.full(w, fc[-1])])
    f, t, Z = signal.stft(x, SR, nperseg=w, noverlap=w - hop, boundary='even', padded=False)
    c = fcs[np.clip((t * SR).astype(int), 0, len(fcs) - 1)]
    ff = np.maximum(f, 20)[:, None]
    G = (1 / np.sqrt(1 + (ff / c[None]) ** (2 * slope))) * (ff / 300) ** -0.5
    _, y = signal.istft(Z * G, SR, nperseg=w, noverlap=w - hop)
    return fit(y, n)


# ---------------------------------------------------------------- physical primitives
def modal(r, dur, modes, exc=None):
    """Sum of damped partials. modes: [(hz, tau, amp)]. Returns an IR."""
    n = N(dur)
    t = T(n)
    y = np.zeros(n)
    for f, tau, a in modes:
        if f > 20000:
            continue
        k = min(n, N(tau * 8))
        tt = t[:k]
        y[:k] += a * np.sin(2 * np.pi * f * tt + r.uniform(0, 0.6)) * np.exp(-tt / tau)
    y *= np.minimum(1, t / 0.0004 + 0.2)
    if exc is not None:
        y = signal.oaconvolve(y, exc)[:n]
    return fade(y, 0, min(0.02, dur / 4))


def plate(r, f0, f1, count, tau0, tau1, tilt=-0.5):
    """Inharmonic panel modes spread log-uniformly."""
    f = np.exp(r.uniform(np.log(f0), np.log(f1), count))
    u = np.log(f / f0) / np.log(f1 / f0)
    tau = tau0 * (tau1 / tau0) ** u * r.uniform(0.6, 1.4, count)
    a = (f / f0) ** tilt * r.uniform(0.4, 1.0, count)
    return list(zip(f, tau, a / np.sqrt(count)))


def thump(r, f0, f1, tau, dur=None, glide=0.02, harm=0.3):
    """Damped mass-spring impact: a slightly gliding low resonance with soft overtones."""
    n = N(dur or tau * 6)
    t = T(n)
    f = f1 + (f0 - f1) * np.exp(-t / glide)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) + harm * np.sin(2 * ph + 0.4) * np.exp(-t / (tau * 0.5)) + harm * 0.5 * np.sin(2.76 * ph) * np.exp(-t / (tau * 0.3))
    return fade(y * dec(n, tau, 0.0015), 0, 0.01)



def grains(r, n, rate, make, variants=6, amp=None, loop=False, spread=0.6, curve=None):
    """Scatter short random events. rate: events/s (scalar). curve: optional 0..1 density per sample.
    amp: optional per-sample amplitude."""
    if curve is None:
        k = r.poisson(rate * n / SR)
        pos = r.uniform(0, n - 1, k)
    else:
        k = r.poisson(rate * n / SR)
        pos = r.uniform(0, n - 1, k)
        pos = pos[r.random(k) < curve[pos.astype(int)]]
    a = r.lognormal(0, spread, len(pos)) * r.choice([-1, 1], len(pos))
    if amp is not None:
        a = a * amp[pos.astype(int)]
    out = np.zeros(n if loop else n + 4096)
    which = r.integers(0, variants, len(pos))
    for v in range(variants):
        s = which == v
        ir = make(v)
        tr = place(n, pos[s], a[s], loop)
        if loop:
            out += conv(tr, ir, True)
        else:
            y = conv(tr, ir)
            kk = min(len(out), len(y))
            out[:kk] += y[:kk]
    return out[:n]


def nb(r, ms, lo, hi):
    """Tiny band-limited noise grain."""
    return burst(r, ms / 1000 * 4, ms / 1000, lo, hi, 0.0002)


def rattle(r, dur, count, modes_f, tau=0.01, span=None, decay=0.15):
    """Loose parts buzzing after an impact: a decaying cluster of knocks."""
    n = N(dur)
    span = span or dur * 0.7
    pos = np.sort(r.exponential(span / 3, count))
    pos = pos[pos < span]
    a = np.exp(-pos / decay) * r.uniform(0.3, 1, len(pos))
    out = np.zeros(n)
    for v in range(3):
        ir = modal(r, tau * 6, plate(r, modes_f[0], modes_f[1], 10, tau, tau * 0.5, -0.3))
        ir = ir + fit(nb(r, 1.0, modes_f[0], modes_f[1]) * 0.15, len(ir))
        s = np.arange(len(pos)) % 3 == v
        out += conv(place(n, pos[s] * SR, a[s]), ir)[:n]
    return out


_ROOMS = {}


def room(x, wet=0.12, kind='street', loop=False):
    """Convolution with a generated outdoor IR: ground bounce, a few facades, short diffuse tail."""
    if kind not in _ROOMS:
        r = rng('room-' + kind)
        rt, taps = {'street': (0.45, [(7, .5), (19, .3), (41, .25), (73, .16), (120, .1)]),
                    'near': (0.12, [(2.1, .5), (5.3, .3), (11, .2)])}[kind]
        n = N(rt * 1.3)
        t = T(n)
        e = r.standard_normal(n) * np.exp(-6.9 * t / rt) * np.minimum(1, t / 0.02)
        e = un(0.5 * lp(e, 2500) + 0.5 * lp(e, 700) * 1.5) * 0.05
        e = hp(e, 120)
        for ms, g in taps:
            e[N(ms / 1000)] += g
        _ROOMS[kind] = e / np.sqrt((e ** 2).sum())
    ir = _ROOMS[kind]
    w = conv(x, ir, loop)
    if loop:
        return x + wet * w
    y = np.zeros(len(w))
    y[:len(x)] = x
    return y + wet * w


def comp(x, thresh_db=-6, ratio=3, att=0.003, rel=0.08, loop=False):
    """Simple RMS-ish compressor; threshold relative to overall RMS."""
    mode = 'wrap' if loop else 'nearest'
    lvl = np.sqrt(np.maximum(uniform_filter1d(x * x, N(max(att, 0.005) * 2), mode=mode), 0)) + 1e-9
    over = np.maximum(0, 20 * np.log10(lvl / rms(x)) - thresh_db)
    g = over * (1 - 1 / ratio)
    g = maximum_filter1d(g, N(rel / 2), mode=mode)
    g = uniform_filter1d(g, N(rel / 2), mode=mode)
    return x * db(-g)


def osc(f, n, ph=0.0):
    """Phase (radians) of an oscillator following per-sample frequency f."""
    return 2 * np.pi * np.cumsum(np.broadcast_to(f, (n,)) if np.ndim(f) == 0 else f) / SR + ph


def loop_phase(f, n):
    """Phase whose total over the loop is a whole number of cycles, for seamless tonal loops."""
    f = np.broadcast_to(f, (n,)).astype(float)
    tot = f.sum() / SR
    f = f * (max(1, round(tot)) / tot)
    return 2 * np.pi * np.concatenate([[0], np.cumsum(f[:-1])]) / SR


def finish(x, tail=0.25):
    """Tidy a one-shot."""
    x = hp(x, 28)
    a = np.abs(x)
    idx = np.nonzero(a > a.max() * 0.002)[0]
    x = x[:idx[-1] + 1]
    return fade(x, 0.0005, min(tail, len(x) / SR / 3))
