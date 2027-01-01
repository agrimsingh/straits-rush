"""Small physical-modelling and foley toolkit for the item, race and UI sounds."""
import os
import sys
import zlib

import numpy as np
from scipy import signal

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'common'))
import aud  # noqa: E402

SR = aud.SR
class _Rng:
    def __init__(self):
        self.g = np.random.default_rng(0)

    def __getattr__(self, k):
        return getattr(self.g, k)


R = _Rng()


def seed(name):
    R.g = np.random.default_rng(zlib.crc32(name.encode()))


def u(a, b, n=None):
    return R.uniform(a, b, n)


def j(v, amt=0.05):
    return v * (1 + R.uniform(-amt, amt))


def N(d):
    return max(1, int(round(d * SR)))


def T(d):
    return np.arange(N(d)) / SR


def noise(d):
    return R.standard_normal(N(d))


def pink(d):
    return colored(N(d), 1.0)


def colored(n, slope=1.0):
    """Periodic 1/f^slope noise: seamless by construction."""
    X = np.fft.rfft(R.standard_normal(n))
    f = np.fft.rfftfreq(n, 1 / SR)
    f[0] = f[1] if n > 2 else 1
    g = (f / 1000) ** (-slope / 2)
    g[f < 30] *= (f[f < 30] / 30) ** 2
    y = np.fft.irfft(X * g, n)
    return y / (y.std() + 1e-12)


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


# ---------- filters ----------
def _sos(kind, f, order=2):
    return signal.butter(order, f, kind, fs=SR, output='sos')


def lp(x, f, o=2):
    return signal.sosfilt(_sos('low', min(f, SR * 0.45), o), x)


def hp(x, f, o=2):
    return signal.sosfilt(_sos('high', f, o), x)


def bp(x, lo, hi, o=2):
    return signal.sosfilt(_sos('band', [lo, min(hi, SR * 0.45)], o), x)


def res(x, f, q=5):
    b, a = signal.iirpeak(min(max(f, 20), SR * 0.45), q, fs=SR)
    return signal.lfilter(b, a, x)


def circ(fn, x):
    """Run a filter/process on a periodic signal so its state wraps."""
    n = len(x)
    return fn(np.concatenate([x, x, x]))[n:2 * n]


def shape_spec(x, wfn):
    """Apply a frequency weighting function in the FFT domain (periodic)."""
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) * wfn(f + 1e-3), n)


def band(lo, hi, tilt=0.0, order=2):
    def w(f):
        g = 1 / np.sqrt(1 + (lo / f) ** (2 * order)) / np.sqrt(1 + (f / hi) ** (2 * order))
        return g * (f / 1000) ** (-tilt / 2) if tilt else g
    return w


def pk(f0, q, g=1.0):
    return lambda f: g / np.sqrt(1 + (q * (f / f0 - f0 / f)) ** 2)


def fnoise(d, *ws):
    """Periodic noise shaped by the product of weighting functions."""
    n = N(d)
    def w(f):
        g = np.ones_like(f)
        for fn in ws:
            g = g * fn(f)
        return g
    return rms1(shape_spec(R.standard_normal(n), w))


def sweep(x, fc, q=1.5, lo=60, hi=14000, nb=9):
    """Time-varying bandpass: crossfade between fixed bands. fc in Hz per sample."""
    fc = np.broadcast_to(np.asarray(fc, float), x.shape)
    cs = np.geomspace(lo, hi, nb)
    pos = np.clip(np.log(fc / lo) / np.log(hi / lo) * (nb - 1), 0, nb - 1)
    y = np.zeros_like(x, dtype=float)
    for i, c in enumerate(cs):
        w = np.maximum(0, 1 - np.abs(pos - i))
        if w.max() <= 0:
            continue
        y += res(x, c, q) * w / np.sqrt(c / 1000)
    return y


def formants(x, fs):
    """Sum of resonators [(f, q, g)]."""
    return sum(res(x, f, q) * g / np.sqrt(f / 1000 * q / 5) for f, q, g in fs)


# ---------- envelopes ----------
def dec(d, tau):
    return np.exp(-T(d) / tau)


def env(d, pts):
    """Piecewise envelope [(t, v)], t in seconds."""
    a, b = zip(*pts)
    return np.interp(T(d), a, b)


def fenv(d, pts):
    a, b = zip(*pts)
    return np.interp(T(d) / d, a, b)


def att(x, a=0.002, r=0.005):
    x = np.array(x, float)
    na, nr = min(len(x), N(a)), min(len(x), N(r))
    if a > 0:
        x[:na] *= np.linspace(0, 1, na) ** 1.5
    if r > 0:
        x[-nr:] *= np.linspace(1, 0, nr) ** 2
    return x


def arc(d, peak=0.4, p=2.0):
    t = np.linspace(0, 1, N(d))
    e = np.where(t < peak, (t / peak), (1 - t) / (1 - peak))
    return np.clip(e, 0, 1) ** p


def wob(d, rate, periodic=False):
    """Smooth random modulation in -1..1."""
    n = N(d)
    k = max(2, int(d * rate) + 1)
    v = R.uniform(-1, 1, k + 1)
    if periodic:
        v = np.fft.irfft(np.fft.rfft(R.standard_normal(n)) * (np.arange(n // 2 + 1) <= d * rate), n)
        return v / (np.abs(v).max() + 1e-9)
    xs = np.linspace(0, n, k + 1)
    i = np.minimum((np.arange(n) / n * k).astype(int), k - 1)
    fr = (np.arange(n) - xs[i]) / (n / k)
    fr = 0.5 - 0.5 * np.cos(np.pi * fr)
    return v[i] * (1 - fr) + v[i + 1] * fr


def glide(d, f0, f1, curve=1.0):
    t = np.linspace(0, 1, N(d)) ** curve
    return f0 * (f1 / f0) ** t


# ---------- oscillators ----------
def ph(f, d=None):
    f = np.full(N(d), float(f)) if np.isscalar(f) else np.asarray(f)
    return np.cumsum(f) / SR * 2 * np.pi + R.uniform(0, 6.28)


def osc(f, d=None, amps=(1,), start=None):
    f = np.full(N(d), float(f)) if np.isscalar(f) else np.asarray(f, float)
    p = ph(f) if start is None else np.cumsum(f) / SR * 2 * np.pi + start
    fmax = f.max()
    return sum(a * np.sin((k + 1) * p) for k, a in enumerate(amps) if a and fmax * (k + 1) < 15000)


def q_f(f, d):
    """Quantise a frequency to whole cycles per loop."""
    return round(f * d) / d


def psine(f, d, amps=(1,)):
    f = q_f(f, d)
    p = 2 * np.pi * f * T(d) + R.uniform(0, 6.28)
    return sum(a * np.sin((k + 1) * p) for k, a in enumerate(amps) if f * (k + 1) < 15000)


# ---------- levels and mixing ----------
def rms1(x):
    return x / (np.sqrt(np.mean(x ** 2)) + 1e-12)


def nrm(x, g=1.0):
    x = np.asarray(x, float)
    return x * (g / (np.abs(x).max() + 1e-12))


def lvl(x, g=1.0):
    """Scale by the RMS of the loudest 30 ms, so layers of different crest balance predictably."""
    x = np.asarray(x, float)
    w = min(len(x), 1440)
    c = np.concatenate([[0], np.cumsum(x ** 2)])
    e = ((c[w:] - c[:-w]) / w).max()
    return x * (g / (np.sqrt(e) + 1e-12)) * 0.2


class Mix:
    def __init__(self, d, loop=False):
        self.d = d
        self.loop = loop
        self.x = np.zeros(N(d))

    def add(self, s, t=0.0, g=1.0, raw=False):
        s = np.asarray(s, float)
        s = s * g if raw else lvl(s, g)
        i = int(round(t * SR))
        n = len(self.x)
        if i < 0:
            if self.loop:
                i %= n
            else:
                s, i = s[-i:], 0
        if not self.loop and i + len(s) > n:
            self.x = np.concatenate([self.x, np.zeros(i + len(s) - n)])
            n = len(self.x)
        if self.loop:
            i %= n
            while len(s):
                k = min(len(s), n - i)
                self.x[i:i + k] += s[:k]
                s = s[k:]
                i = 0
        else:
            self.x[i:i + len(s)] += s
        return self

    def out(self):
        return self.x


def sat(x, drive=2.0):
    x = nrm(x)
    return np.tanh(x * drive) / np.tanh(drive)


# ---------- excitation and modal bodies ----------
def exciter(hard=0.6, grit=0.2, d=0.03):
    """Contact pulse: a Hertzian half-sine whose width shrinks with hardness, plus scratch noise."""
    w = max(2, int(SR * (0.006 * (0.03 ** hard) + 0.00008)))
    n = max(N(d), w + 8)
    x = np.zeros(n)
    x[:w] = np.sin(np.linspace(0, np.pi, w))
    x -= x.mean()
    if grit:
        g = R.standard_normal(n) * np.exp(-np.arange(n) / (SR * (0.0008 + 0.004 * (1 - hard))))
        x += hp(g, 700) * grit * 0.5
    return x


def conv(a, b):
    return signal.oaconvolve(a, b)[:max(len(a), len(b))]


def modes(f0, ratios, amps, taus, d=None, hard=0.7, grit=0.25, jit=0.004, split=0.0, exc=None):
    d = d or min(4.0, max(taus) * 6)
    t = T(d)
    y = np.zeros(len(t))
    for r, a, tau in zip(ratios, amps, taus):
        f = f0 * r * (1 + R.uniform(-jit, jit) if r != 1 else 1)
        if f > 17000:
            continue
        a = a * R.uniform(0.75, 1.25) if r != 1 else a
        k = min(len(t), int(tau * 8 * SR))
        e = np.exp(-t[:k] / tau)
        if split:
            df = f * split * R.uniform(0.4, 1.2)
            s = np.sin(2 * np.pi * f * t[:k]) * 0.65 + np.sin(2 * np.pi * (f + df) * t[:k] + 1) * 0.35
        else:
            s = np.sin(2 * np.pi * f * t[:k])
        y[:k] += a * s * e
    e = exciter(hard, grit) if exc is None else exc
    # Excite through convolution so contact time shapes the spectrum.
    y = np.tanh(nrm(y) * 0.3)
    out = conv(np.diff(y, prepend=0) * 3000 / f0, e - e.mean() if exc is None else e)
    out = nrm(out) + nrm(np.pad(hp(e, 1500), (0, len(out) - len(e)))) * grit * 0.6
    return att(out, 0.0003, min(0.5, d * 0.35))


def cloud(f0, count, span, a0, tau0, damp=1.0, roll=0.6, jit=0.0):
    """Dense set of inharmonic modes for plates and shells."""
    rs = np.sort(np.exp(np.linspace(0, np.log(span), count)) * R.uniform(0.93, 1.07, count))
    rs[0] = 1.0
    amps = a0 / rs ** roll * R.uniform(0.4, 1.3, count)
    taus = tau0 / rs ** damp * R.uniform(0.7, 1.3, count)
    return rs, amps, taus


def glass(f, tau=0.18, hard=0.85, body=1.0, d=None):
    """Struck glass: doublet modes of a shell of revolution."""
    rs = [1, 2.32, 4.25, 6.63, 3.1]
    return modes(f, rs, [1, 0.5, 0.28, 0.12, 0.06], [tau, tau * 0.55, tau * 0.3, tau * 0.18, tau * 0.2], d, hard, 0.3, 0.01, 0.004)


def marble(f=2100, tau=0.05, hard=0.95):
    """Solid glass sphere: very stiff, short, mostly click."""
    return modes(f, [1, 1.47, 1.93, 2.61, 3.4], [1, 0.7, 0.55, 0.35, 0.2],
                 [tau, tau * 0.8, tau * 0.6, tau * 0.45, tau * 0.3], min(0.5, tau * 6), hard, 0.5, 0.03)


def bronze(f, tau=0.5, hard=0.6, d=None):
    """Small tuned bronze bar / bowl, warm and consonant (no church-bell minor third)."""
    return modes(f, [1, 2.0, 2.76, 4.0, 5.4], [1, 0.32, 0.16, 0.14, 0.07],
                 [tau, tau * 0.6, tau * 0.35, tau * 0.3, tau * 0.15], d, hard, 0.15, 0.002, 0.0025)


def brass(f, tau=0.25, hard=0.8, d=None):
    rs, a, taus = cloud(f, 7, 6, 1, tau, 0.8, 0.5)
    return modes(f, rs, a, taus, d or tau * 5, hard, 0.25, 0.0, 0.005)


def wood(f, tau=0.03, hard=0.55, d=None, grit=0.3):
    return modes(f, [1, 1.58, 2.44, 3.9, 5.3], [1, 0.6, 0.45, 0.25, 0.15],
                 [tau, tau * 0.7, tau * 0.5, tau * 0.35, tau * 0.25], d or tau * 7, hard, grit, 0.03)


def marimba(f, tau=0.12, hard=0.45, d=None):
    """Tuned hardwood bar: the family's warm tonal voice."""
    return modes(f, [1, 3.98, 9.8, 2.0], [1, 0.28, 0.08, 0.05], [tau, tau * 0.3, tau * 0.1, tau * 0.5], d or tau * 6, hard, 0.2, 0.003)


def enamel(f, tau=0.08, hard=0.8, count=12, d=None):
    """Enamelled steel pot: dense shell modes, medium damping, hard click."""
    rs, a, taus = cloud(f, count, 9, 1, tau, 0.7, 0.45)
    return modes(f, rs, a, taus, d or tau * 6, hard, 0.4, 0.0)


def tin(f, tau=0.05, hard=0.85, count=14, d=None):
    """Thin tin sheet: dense, bright, quickly damped."""
    rs, a, taus = cloud(f, count, 12, 1, tau, 0.5, 0.3)
    return modes(f, rs, a, taus, d or tau * 6, hard, 0.45, 0.0)


def steel(f, tau=0.2, hard=0.8, count=16, d=None):
    rs, a, taus = cloud(f, count, 14, 1, tau, 0.9, 0.4)
    return modes(f, rs, a, taus, d or min(2.5, tau * 6), hard, 0.35, 0.0)


def rattan(f=420, tau=0.025, hard=0.6):
    """Hollow woven sphere: Helmholtz-like cavity plus cane modes."""
    return modes(f, [1, 1.62, 2.27, 2.9, 3.7, 4.9, 6.4], [1, 0.75, 0.6, 0.45, 0.35, 0.25, 0.15],
                 [tau * 1.3, tau, tau * 0.8, tau * 0.7, tau * 0.6, tau * 0.5, tau * 0.4], tau * 8, hard, 0.45, 0.05)


def ice(f=2600, tau=0.018, hard=0.9):
    return modes(f, [1, 1.31, 1.78, 2.2, 2.9], [1, 0.8, 0.6, 0.5, 0.3],
                 [tau, tau * 0.8, tau * 0.7, tau * 0.5, tau * 0.4], tau * 6, hard, 0.5, 0.08)


def thump(f0=140, f1=55, tau=0.08, d=None, click=0.2, sat_=1.6):
    d = d or tau * 6
    t = T(d)
    f = f1 + (f0 - f1) * np.exp(-t / (tau * 0.4))
    y = np.sin(np.cumsum(f) / SR * 2 * np.pi) * np.exp(-t / tau)
    y = np.tanh(y * sat_) + click * lp(R.standard_normal(len(t)), 2500) * np.exp(-t / 0.006)
    return att(y, 0.001, 0.01)


def burst(d, tau, lo, hi, a=0.0005):
    return att(bp(noise(d), lo, hi) * dec(d, tau), a, 0.005)


def click(f=3000, tau=0.006):
    return modes(f, [1, 1.7, 2.6], [1, 0.7, 0.4], [tau, tau * 0.8, tau * 0.6], tau * 8, 0.9, 0.6, 0.05)


def latch(f=1800, gap=0.012, weight=1.0):
    m = Mix(0.1)
    m.add(click(f * 1.3, 0.004), 0, 0.6)
    m.add(click(f, 0.008), gap, 1)
    m.add(click(f * 0.4, 0.012), gap, 0.6 * weight)
    m.add(burst(0.03, 0.004, 2000, 9000), gap, 0.3)
    return m.x


# ---------- granular foley ----------
def impulses(n, rate, alpha=1.6, cap=12):
    """Poisson impulses with power-law amplitudes. rate: scalar or per-sample events/s."""
    p = np.broadcast_to(np.asarray(rate, float) / SR, (n,))
    hit = R.random(n) < p
    k = hit.sum()
    x = np.zeros(n)
    x[hit] = np.minimum(cap, R.pareto(alpha, k) + 1) / cap * R.choice([-1, 1], k)
    return x


def grain_field(d, rate, bank, alpha=1.6, loop=False):
    """Excite a bank of short grain kernels with power-law impulses (efficient granular foley)."""
    n = N(d)
    imp = impulses(n, rate, alpha)
    which = R.integers(0, len(bank), n)
    y = np.zeros(n + max(len(b) for b in bank))
    for i, b in enumerate(bank):
        s = np.where(which == i, imp, 0)
        c = signal.oaconvolve(s, b - b.mean())
        y[:len(c)] += c
    return aud.wrap_tail(y, n) if loop else y[:n]


def kbank(count, lo, hi, tlo, thi, noisy=0.5):
    out = []
    for _ in range(count):
        f = np.exp(R.uniform(np.log(lo), np.log(hi)))
        tau = R.uniform(tlo, thi)
        d = tau * 6
        t = T(d)
        s = np.sin(2 * np.pi * f * t) * np.exp(-t / tau)
        z = bp(R.standard_normal(len(t) + 200), f * 0.7, f * 1.6)[200:]
        z = nrm(z) * np.exp(-t / tau)
        out.append(att((1 - noisy) * s + noisy * z, 0.0002, 0.001))
    return out


def crinkle(d, shape, rate=900, lo=1200, hi=9000):
    """Plastic film buckling: clustered bursts of crackle."""
    clus = np.clip(0.55 + 0.9 * wob(d, 28), 0, 1.5)
    r = rate * shape * clus
    a = grain_field(d, r, kbank(10, lo, hi, 0.0006, 0.0025, 0.7), 1.4)
    b = grain_field(d, r * 0.08, kbank(6, 400, 1600, 0.002, 0.006, 0.6), 1.3)
    bed = bp(noise(d), 2500, 9000) * shape * clus
    return att(nrm(a) + nrm(b) * 0.45 + rms1(bed) * 0.03, 0.002, 0.01)


def rustle(d, shape, lo=1500, hi=8000, rate=500):
    """Paper / tissue rustle: softer and noisier than plastic."""
    clus = np.clip(0.6 + 0.8 * wob(d, 18), 0, 1.4) * shape
    a = grain_field(d, rate * clus, kbank(8, lo, hi, 0.002, 0.006, 0.9), 2.0)
    bed = bp(pink(d), lo, hi) * clus
    return att(nrm(a) + rms1(bed) * 0.08, 0.005, 0.02)


def crunch(d, shape, lo=500, hi=6000, rate=1500):
    clus = np.clip(0.6 + 1.0 * wob(d, 45), 0, 1.6)
    a = grain_field(d, rate * shape * clus, kbank(12, lo, hi, 0.001, 0.005, 0.55), 1.2)
    return att(sat(a, 2.5) * 0.7 + nrm(a) * 0.5, 0.001, 0.01)


def bubble(f, tau=0.02, rise=0.6):
    """Minnaert bubble: chirp up in pitch as it decays."""
    t = T(tau * 6)
    ff = f * (1 + rise * t / (tau * 6))
    return att(np.sin(np.cumsum(ff) / SR * 2 * np.pi) * np.exp(-t / tau), 0.001, 0.003)


def bbank(count, lo, hi, rise=0.8):
    return [bubble(np.exp(R.uniform(np.log(lo), np.log(hi))), R.uniform(0.006, 0.02), rise) for _ in range(count)]


def air(d, f0, f1, shape, q=1.2, curve=1.0, tex=0.3):
    """Moving air with turbulent texture."""
    src = pink(d)
    fc = glide(d, f0, f1, curve)
    y = sweep(src, fc, q) + 0.35 * sweep(src, np.minimum(fc * 2.3, 13000), q * 1.5)
    return att(y * shape * (1 + tex * wob(d, 22)), 0.003, 0.02)


def flutter(d, rate, lo=250, hi=2500, depth=1.0, loop=False):
    """Flapping cloth: irregular sharp-edged amplitude flaps of band-limited noise."""
    n = N(d)
    rate = np.broadcast_to(np.asarray(rate, float), (n,)).copy()
    rate *= 1 + 0.25 * wob(d, 3 if loop else 6, loop)
    if loop:
        rate *= round(rate.sum() / SR) / (rate.sum() / SR)
    p = (np.cumsum(rate) / SR) % 1.0
    flap = np.exp(-p * 7) * np.minimum(1, p * 40)
    flap = (1 - depth) * 0.4 + flap
    base = fnoise(d, band(lo, hi, 0.6)) if loop else bp(pink(d), lo, hi)
    y = base * flap
    return y if loop else att(y, 0.005, 0.02)


def creak(d, rate, fs=(380, 720, 1150, 1900), loop=False):
    """Stick-slip friction."""
    n = N(d)
    rate = np.broadcast_to(np.asarray(rate, float), (n,)) * (1 + 0.35 * wob(d, 20, loop) + 0.15 * wob(d, 90, loop))
    p = np.cumsum(np.maximum(rate, 5)) / SR
    idx = np.nonzero(np.diff(np.floor(p)) > 0)[0]
    imp = np.zeros(n)
    imp[idx] = R.uniform(0.3, 1, len(idx))
    ker = formants(np.pad(np.hanning(30), (0, 3000)), [(f, 9, 1 / (i + 1) ** 0.5) for i, f in enumerate(fs)])
    y = signal.oaconvolve(imp, ker)
    return aud.wrap_tail(y, n) if loop else att(y[:n], 0.01, 0.02)


def whistle(f, breath=0.25, harm=0.12):
    """Breath-driven whistle with jitter."""
    f = np.asarray(f, float)
    d = len(f) / SR
    f = f * (1 + 0.006 * wob(d, 25) + 0.004 * np.sin(2 * np.pi * 6.5 * T(d)))
    y = osc(f, amps=(1, harm, harm * 0.4)) * (1 + 0.1 * wob(d, 40))
    return y + breath * rms1(sweep(noise(d), f, 6)) * 0.7 + breath * 0.3 * rms1(bp(noise(d), 2000, 7000))


def buzzer(f, d, drive=3.0, form=(1100, 2400), odd=False):
    """Electromechanical horn / piezo through a small driver: raspy, band-limited."""
    f = np.full(N(d), float(f)) if np.isscalar(f) else np.asarray(f, float)
    amps = [(1 / (k + 1)) * ((0.35 if odd and k % 2 else 1)) for k in range(24)]
    f = f * (1 + 0.002 * wob(len(f) / SR, 30))
    y = sat(osc(f, amps=amps) + 0.05 * noise(len(f) / SR), drive)
    y = hp(y, 250)
    return lp(0.6 * y + 0.5 * rms1(formants(y, [(form[0], 3, 1), (form[1], 4, 0.7)])) * 0.5, 7000)


# ---------- space ----------
_IR = {}


def ir(kind='room'):
    if kind in _IR:
        return _IR[kind]
    g = np.random.default_rng(zlib.crc32(kind.encode()))
    rt, pre, bright, early = {'room': (0.28, 0.006, 6000, 8), 'street': (0.9, 0.02, 4500, 10),
                              'gantry': (1.3, 0.03, 4000, 12), 'tiny': (0.08, 0.002, 7000, 6)}[kind]
    n = N(rt * 1.2)
    t = np.arange(n) / SR
    z = g.standard_normal(n)
    lowp = lp(z, 800) * np.exp(-6.9 * t / rt)
    highp = hp(lp(z, bright), 800) * np.exp(-6.9 * t / (rt * 0.6))
    y = (lowp * 0.5 + highp) * np.minimum(1, t / 0.02) * 0.3
    if kind == 'gantry':
        y *= 0.6
        for dt, a in [(0.09, 0.5), (0.17, 0.35), (0.29, 0.2)]:
            y[N(dt):N(dt) + 400] += lp(g.standard_normal(400), 3000) * a * 4 * np.hanning(400)
    y = np.concatenate([np.zeros(N(pre)), y])
    for _ in range(early):
        y[N(g.uniform(pre, pre + 0.04))] += g.uniform(0.3, 0.9) * g.choice([-1, 1]) * 8
    y = hp(y, 180)
    _IR[kind] = y / np.sqrt((y ** 2).sum())
    return _IR[kind]


def verb(x, wet=0.15, kind='room'):
    w = signal.oaconvolve(x, ir(kind))
    return np.pad(x, (0, len(w) - len(x))) + wet * w


def lverb(x, wet=0.15, kind='room'):
    w = signal.oaconvolve(x, ir(kind))
    return x + wet * aud.wrap_tail(w, len(x))


def warp(x, rate):
    """Varispeed playback with a rate curve (Doppler / pitch bends)."""
    pos = np.cumsum(rate)
    pos = pos[pos < len(x) - 1]
    return np.interp(pos, np.arange(len(x)), x)


def bounce_times(t0, gap, k=0.62, count=6):
    out, t, a = [], t0, 1.0
    for _ in range(count):
        out.append((t, a))
        t += gap
        gap *= k
        a *= k ** 1.3
    return out


def fit(x, n):
    return np.pad(x, (0, max(0, n - len(x))))[:n]


def fibers(d, f0, f1, shape, rate=1500):
    """Fibres or line dragged fast: dense irregular grains through a moving band, no periodic buzz."""
    g = grain_field(d, rate * shape * np.clip(0.7 + 0.6 * wob(d, 60), 0.1, 1.6), kbank(10, 1200, 6000, 0.0007, 0.002, 1.0), 2.2)
    src = rms1(g) + 0.5 * rms1(pink(d))
    fc = glide(d, f0, f1, 0.8)
    return att(rms1(sweep(src, fc, 2.5)) * shape, 0.005, 0.02)
