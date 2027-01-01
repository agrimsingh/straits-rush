"""Reusable physical layers shared by the cue recipes."""
import numpy as np

import dsp as d
import rec


def scrub(r, n, lo=300, hi=4000, rate=900, loop=True):
    """Abrasive rubber-on-asphalt texture: dense micro-scuffs plus modulated roar."""
    g = d.grains(r, n, rate, lambda v: d.nb(r, 1.5 + v * 0.7, lo * (1 + v * 0.3), hi), 5, loop=loop, spread=0.5)
    bed = d.noise(r, n, [(lo / 4, -40), (lo, -6), (lo * 2.5, 0), (hi, -10), (hi * 3, -40)])
    mod = np.clip(1 + 0.3 * d.wobble(r, n, 40, 6) + 0.15 * d.wobble(r, n, 3), 0.2, 3)
    return d.un((d.un(g) * 0.6 + bed) * mod)


def air(r, n, centre=500, depth=0.35, bw=1.0, lo_weight=1.0):
    """Gusting airflow: several independent bands that swell on their own, plus low buffeting."""
    y = np.zeros(n)
    for i, (mult, g) in enumerate([(0.35, 0.8 * lo_weight), (0.7, 1.0), (1.2, 0.9), (2.2, 0.5), (4, 0.22)]):
        c = centre * mult
        b = d.noise(r, n, [(c / 4, -40), (c / 2 ** bw, -10), (c, 0), (c * 2 ** bw, -10), (c * 5, -45)])
        m = np.clip(1 + depth * d.wobble(r, n, 1.6 + i * 0.4), 0.2, 3)
        y += b * m * g
    buff = d.noise(r, n, [(20, -20), (60, 0), (140, -6), (400, -40)])
    buff *= np.clip(0.8 + 0.6 * d.wobble(r, n, 9, 2), 0, 3)
    return d.un(y + 0.35 * lo_weight * buff)


def sparks(r, n, rate, amp=None, curve=None, loop=True, lo=2500, hi=9000):
    """Grinding sparks: tiny snaps with a hint of metal ring."""
    def mk(v):
        g = d.nb(r, 0.4 + v * 0.35, lo * (1 + 0.15 * v), hi)
        ring = d.modal(r, 0.02, [(r.uniform(lo, hi * 0.7), 0.003 + v * 0.001, 1.2) for _ in range(2)])
        return d.fit(g, len(ring)) + ring
    return d.grains(r, n, rate, mk, 5, amp=amp, curve=curve, loop=loop, spread=0.8)


def bar(r, f, dur=1.2, tau=0.35, bright=1.0):
    """Warm struck chime: recorded vibraphone and hand chime over a modelled bar with a full partial set."""
    m = 69 + 12 * np.log2(f / 440)
    parts = [(1, tau, 1.0), (1.003, tau * 0.9, 0.4), (2.0, tau * 0.7, 0.6), (3.0, tau * 0.55, 0.4 * bright),
             (4.0, tau * 0.4, 0.3 * bright), (5.02, tau * 0.25, 0.15 * bright), (0.5, tau * 0.6, 0.25)]
    y = d.pk(d.modal(r, dur, [(f * k, t, a) for k, t, a in parts if f * k < 10000]))
    y = y * np.minimum(1, d.T(len(y)) / 0.004)
    n = len(y)
    vib = d.fit(rec.note('vib', m, dur, tau * 1.3), n)
    ch = d.fit(rec.note('chime', m, dur, tau * 1.3), n)
    body = d.fit(rec.note('vib', m - 12, dur, tau * 0.8), n)
    return d.pk(0.7 * y + 0.9 * vib + 0.5 * bright * ch + 0.3 * body)


def hum(r, n, f, bright=3, loop=True):
    """Soft sustained resonance: breathy partials around a pitch, no bare oscillator."""
    y = np.zeros(n)
    for k in range(1, bright + 1):
        if loop:
            ph = d.loop_phase(f * k * (1 + 0.0015 * d.wobble(r, n, 1.5)), n)
            ph2 = d.loop_phase(np.full(n, f * k * 1.004), n)
        else:
            t = np.full(n, f * k)
            ph, ph2 = d.osc(t, n), d.osc(t * 1.004, n)
        m = np.clip(1 + 0.3 * d.wobble(r, n, 5 + k * 2), 0.2, 2)
        y += (np.sin(ph) + 0.5 * np.sin(ph2)) / k ** 1.8 * m
    breath = d.res(r.standard_normal(n), f * 2, 12, loop) + d.res(r.standard_normal(n), f, 10, loop)
    return d.un(y) + 0.35 * d.un(breath)


def jet(r, n, fc, flutter=35, loop=False):
    """Turbulent exhaust jet: low-passed roar with chaotic low-frequency flicker and crackle."""
    if loop:
        roar = d.noise(r, n, [(30, -20), (90, 0), (300, -3), (1000, -11), (4000, -24), (12000, -45)])
        roar = d.un(roar)
    else:
        roar = d.un(d.hp(d.sweep_lp(r, n, fc, 1.5), 50))
    fl = np.clip(1 + 0.25 * d.wobble(r, n, flutter, 8), 0.3, 2)
    crackle = d.grains(r, n, 120, lambda v: d.nb(r, 2 + v, 400, 5000), 4, loop=loop, spread=0.9)
    return d.un(roar * fl) + 0.05 * d.un(crackle)


def chassis(r, scale=1.0, tau=0.05, f0=110):
    """The kart's frame and panels answering a hit."""
    modes = [(f0, tau * 1.5, 0.8), (f0 * 1.63 * r.uniform(.95, 1.05), tau, 0.6), (f0 * 2.41, tau * .8, 0.4)]
    modes += d.plate(r, 250, 2600, int(16 * scale) + 6, tau * 0.8, tau * 0.25, -0.45)
    return d.pk(d.modal(r, tau * 8, modes))


def rubber_hit(r, f=120, tau=0.04):
    """Tyre or bumper squash: low damped cavity plus a dull slap."""
    th = d.thump(r, f * 1.7, f, tau, harm=0.45)
    slap = d.burst(r, tau * 6, tau * 0.35, 150, 1400, 0.001)
    return d.pk(th + 0.35 * slap)



def squeal(r, n, f0, drift=0.06, jit=0.012, breaks=0.5, loop=True, fc=None):
    """Tyre squeal: a fairly steady stick-slip tone with clear harmonics, slow wander, a noisy skirt
    and brief breaks."""
    fc = np.full(n, float(f0)) if fc is None else fc
    c = fc * (1 + drift * d.wobble(r, n, 1.8) + 0.012 * d.wobble(r, n, 10, 3))
    f = c * (1 + jit * d.wobble(r, n, 100, 30))
    ph = d.loop_phase(f, n) if loop else d.osc(f, n)
    tone = sum(np.sin(k * ph + k * 1.3) * a for k, a in [(1, 1.0), (2, 0.5), (3, 0.28), (4, 0.12)])
    skirt = sum(d.un(d.sweep_noise(r, n, c * k, 0.07, loop)) * a for k, a in [(1, 1.0), (2, 0.6), (3, 0.3)])
    gate = np.clip((d.wobble(r, n, 5, 1) + 1.6 - breaks) * 1.5, 0.1, 1)
    am = np.clip(1 + 0.3 * d.wobble(r, n, 25, 8), 0.2, 2.5)
    return d.un((d.un(tone) + 0.7 * d.un(skirt)) * gate * am)


def creak(r, dur=0.18, f0=500, f1=350):
    """Suspension bushing creak: a short run of stick-slip pulses through a springy resonance."""
    n = d.N(dur)
    f = np.geomspace(f0, f1, n) * (1 + 0.05 * d.wobble(r, n, 60, 10))
    ph = np.cumsum(f) / d.SR
    i = np.nonzero(np.diff(np.floor(ph)) > 0)[0].astype(float)
    ir = d.modal(r, 0.03, [(900, 0.006, 1), (1450, 0.005, .8), (2300, 0.004, .5), (620, 0.008, .6)])
    y = d.conv(d.place(n, i, r.uniform(0.5, 1, len(i))), ir)[:n]
    return d.pk(y * np.sin(np.pi * np.arange(n) / n))


def whoosh(r, dur, f0, f1, f2=None, peak=0.4, bw=0.8):
    n = d.N(dur)
    f2 = f2 or f1
    fc = d.env(n, [(0, f0), (dur * peak, f1), (dur, f2)])
    return d.un(d.sweep_noise(r, n, fc, bw)) * d.env(n, [(0, 0), (dur * peak, 1), (dur, 0)], 1.5)


def bubbles(r, n, rate, lo=300, hi=2500, curve=None, loop=False):
    """Minnaert bubbles: short rising chirps."""
    def mk(v):
        f = lo * (hi / lo) ** (v / 7)
        tau = 0.002 + 6 / f
        k = d.N(tau * 5)
        t = d.T(k)
        return np.sin(d.osc(f * (1 + 0.6 * t / (tau * 5)), k)) * d.dec(k, tau, 0.0008)
    return d.grains(r, n, rate, mk, 8, amp=curve, curve=curve, loop=loop, spread=0.6)


def latch(r, f=1200):
    """Small mechanical click."""
    y = d.modal(r, 0.06, d.plate(r, f * 0.6, f * 3.5, 8, 0.01, 0.004, -0.2))
    return d.pk(y + d.fit(d.nb(r, 1.2, f, f * 5) * 0.5, len(y)))


def road(r, n, centre=900, width=1.3, rough=0.25):
    """Continuous tyre-road contact noise with irregular tread modulation."""
    y = np.zeros(n)
    for k, g in [(0.3, 0.6), (0.6, 0.9), (1.0, 1.0), (1.7, 0.6), (3.0, 0.25)]:
        c = centre * k
        b = d.noise(r, n, [(c / 2 ** (width * 1.5), -40), (c / 2 ** width, -9), (c, 0), (c * 2 ** width, -9), (c * 2 ** (width * 2), -45)])
        m = np.clip(1 + rough * d.wobble(r, n, 60 * k + 20, 5) + rough * 0.5 * d.wobble(r, n, 4), 0.2, 2.5)
        y += b * m * g
    return d.un(y)
