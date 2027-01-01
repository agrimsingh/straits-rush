"""Footsteps per surface, landings and the interaction tick."""
from functools import lru_cache

from common import shot
from dsp import *

# source, high-pass, pre-roll, tail, gap, count
KINDS = {'hard': ('hard', 120, 0.03, 0.25, 0.4, 10), 'grass': ('grass', 120, 0.1, 0.32, 0.45, 8),
         'wood': ('wood', 80, 0.04, 0.3, 0.5, 8), 'metal': ('metal', 150, 0.02, 0.35, 0.8, 5)}


@lru_cache(None)
def falls_of(kind):
    """Typical footfalls: skip the loudest outliers and keep each step's lead-in."""
    name, low, pre, post, gap, n = KINDS[kind]
    x = hp(src(name), low)
    e = rms(x, 0.02)[::240]
    idx, _ = signal.find_peaks(e, distance=int(gap * 200), prominence=np.median(e) * 1.5)
    idx = sorted((i for i in idx if N(pre) < i * 240 < len(x) - N(post)), key=lambda i: -e[i])
    skip = 1 if len(idx) > n + 1 else 0
    out = []
    for i in sorted(idx[skip:skip + n]):
        h = x[i * 240 - N(pre):i * 240 + N(post)]
        out.append(fade(h / np.abs(h).max(), pre * 0.6, post * 0.4))
    return out


def damp(h, hold, tau):
    t = np.arange(len(h)) / SR
    return h * np.exp(-np.maximum(0, t - hold) / tau)


def thump(f, r, tau=0.03):
    t = T(0.2)
    return np.sin(2 * np.pi * np.cumsum(f * (1 + 0.5 * np.exp(-t / 0.01))) / SR) * np.exp(-t / tau) * np.minimum(1, t / 0.002)


def scuff(r, dur=0.12, lo=800, hi=5000):
    t = T(dur)
    return bp(r.standard_normal(len(t)), lo, hi) * np.sin(np.pi * t / dur) ** 2


STEP = dict(n=4, pri=30, pitchVar=0.7, gainVar=2, cooldown=0.1, maxVoices=3, reverb=0.2)


def indoor(i):
    """Heel then toe on polished stone."""
    r, hs = rng(f'in{i}'), falls_of('hard')
    x = buf(0.3)
    add(x, eq(damp(hs[i], 0.08, 0.06), 2200, 2), 0)
    add(x, lp(damp(hs[i + 5], 0.05, 0.04), 4000), r.uniform(0.06, 0.09), -10)
    return fade(x, 0.002, 0.05)


def grass(i):
    h = falls_of('grass')[i * 2]
    return fade(lp(h, 9000), 0.03, 0.1)


def wood(i):
    x = buf(0.35)
    add(x, damp(falls_of('wood')[i * 2], 0.1, 0.1), 0)
    return fade(x, 0.002, 0.08)


def metal(i):
    """Shoe on a steel deck: a hard step exciting a short plate ring."""
    r = rng(f'm{i}')
    x = buf(0.4)
    add(x, damp(falls_of('hard')[i + 1], 0.07, 0.05), 0)
    add(x, damp(falls_of('metal')[i], 0.06, 0.08), 0.01, -3)
    k = 1 + 0.04 * i
    add(x, modal([f * k for f in (230, 417, 689, 1130, 1720)], [0.09, 0.08, 0.06, 0.05, 0.03], [1, 0.8, 0.6, 0.4, 0.25], 0.35, r), 0.03, -18)
    return fade(x, 0.002, 0.1)


def land(i):
    r, hs = rng(f'l{i}'), falls_of('hard')
    x = buf(0.45)
    add(x, damp(events(hp(src('land'), 60), 1, pre=0.01, post=0.35)[0], 0.08, 0.1), 0)
    add(x, damp(hs[i], 0.07, 0.05), 0, -3)
    add(x, damp(hs[i + 4], 0.07, 0.05), 0.03 + 0.01 * i, -5)
    add(x, thump(75 + 6 * i, r, 0.06), 0.01, -6)
    add(x, scuff(r, 0.2, 500, 4000), 0.05, -24)
    return fade(x, 0.002, 0.1)


shot('step.indoor', -12, **STEP)(indoor)
shot('step.grass', -12, **{**STEP, 'reverb': 0.05})(grass)
shot('step.wood', -12, **STEP)(wood)
shot('step.metal', -13, **STEP)(metal)
shot('step.land', -9, **{**STEP, 'n': 3, 'pri': 35, 'cooldown': 0.3, 'maxVoices': 1})(land)


@shot('ui.interact', -11, n=2, bus='ui', pri=70, pitchVar=0.3, cooldown=0.2, maxVoices=1, reverb=0)
def interact(i):
    """A soft physical click with a short warm two-note lift."""
    r = rng(f'ui{i}')
    x = buf(0.3)
    add(x, damp(events(src('click'), 1, pre=0.003, post=0.05)[0], 0.005, 0.012), 0, -8)
    for t, m in ((0.0, 72), (0.055, [79, 77][i])):
        f = 440 * 2 ** ((m - 69) / 12)
        add(x, modal([f, 2 * f, 3.01 * f], [0.06, 0.03, 0.015], [1, 0.3, 0.1], 0.24, r), t, -4 if t else -6)
    return fade(x, 0.001, 0.06)
