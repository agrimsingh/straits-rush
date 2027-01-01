"""Hawker centres, crowds and footsteps."""
from functools import lru_cache

import numpy as np
from dsp import *
from reg import loop, shot

HALL = dict(decay=1.3, damp=0.5, pre=0.02)

@lru_cache(None)
def _hits(name, n=10, post=0.3, gap=0.25):
    return [h for h in events(hp(src(name), 150), n, post=post, gap=gap) if len(h) > N(0.08)]


def hits(*a, **k):
    return list(_hits(*a, **k))


def wok_hit(r, k=0):
    """Ladle against a wok: a recorded pan strike, damped."""
    hs = hits('wok', 8, post=0.3)
    h = hs[k % len(hs)]
    return fade(eq(lp(h * np.exp(-np.arange(len(h)) / SR / 0.1), 7000), 1800, 3), 0.001, 0.08)


def chop_hit(r, k):
    """Cleaver on a board: recorded knife chops, pitched down for weight."""
    h = hits('chop', 12, post=0.15, gap=0.15)
    h = resample(h[k % len(h)], 0.93)
    return fade(eq(h, 220, 3, 1.0), 0.001, 0.06)


def sizzle(sec, r, start=0):
    x = hp(src('fry', start=start, dur=sec), 300)
    return at(x, -20)


@loop('hawker.chatter', gain=-6, pri=30, reverb=0.1, maxVoices=1)
def chatter(i):
    r = rng('hawker')
    sec = 24
    w = walla(sec, ['kopi', 'court', 'kopi', 'crowd2', 'cafe'], r, 5, cut=4500)
    room = loopify(tame(hp(src('court', start=0, dur=sec + 1.5), 100), 4), sec)
    c = buf(sec)
    hs = hits('cup', 8, post=0.35, gap=0.2) + hits('dishes', 8, post=0.35)
    for _ in range(34):
        add(c, lp(resample(hs[r.integers(len(hs))], r.uniform(0.8, 1.15)), 6000), r.uniform(0, sec), r.uniform(-14, -2))
    for k in range(10):
        add(c, wok_hit(r, k), r.uniform(0, sec), r.uniform(-16, -8))
    c = verb(c, 0.5, loop=True, **HALL)
    fry = loopify(sizzle(sec + 1, r), sec, 1)
    hood = loopify(src('hood', dur=sec + 1), sec, 1)
    return at(verb(w, 0.3, loop=True, **HALL), -22) + at(room, -28) + at(c, -27) + at(fry, -33) + at(hood, -36)


@shot('hawker.wok', gain=-9, n=3, pri=25, pitchVar=1, gainVar=2, cooldown=6, maxVoices=1, reverb=0.2)
def wok(i):
    r = rng(f'wok{i}')
    sec = [2.6, 2.2, 3.0][i]
    t = T(sec)
    flare = np.clip(t / 0.15, 0, 1) * np.exp(-np.maximum(0, t - 0.3) / 1.5)
    x = fade(eq(lp(sizzle(sec, r, i * 3), 6500), 2000, 4, 0.7) * (0.6 + 0.6 * flare) * 3, 0.05, 0.6)
    pat = [[0.1, 0.45, 0.62, 1.2, 1.38], [0.05, 0.4, 1.1, 1.3], [0.2, 0.35, 1.1, 1.9, 2.05]][i]
    for k, tt in enumerate(pat):
        add(x, wok_hit(r, k + i * 2), tt, r.uniform(-12, -8), False)
    return fade(verb(x, 0.2, 1.0), 0, 0.5)


@shot('hawker.cleaver', gain=-10, n=3, pri=25, pitchVar=0.7, gainVar=2, cooldown=4, maxVoices=1, reverb=0.2)
def cleaver(i):
    r = rng(f'cleaver{i}')
    pat = [[0, .35, .62, .95, 1.5], [0, .22, .47, .7, .98, 1.6, 1.85], [0, .5, .8, 1.05]][i]
    x = buf(pat[-1] + 0.4)
    hs = [chop_hit(r, (k + 2 * i) % 8) for k in range(4)]
    for k, tt in enumerate(pat):
        add(x, hs[k % 4], tt + r.uniform(0, 0.04), r.uniform(-5, 0), False)
    return fade(verb(x, 0.22, 1.0), 0, 0.4)


@shot('hawker.dishes', gain=-11, n=3, pri=20, pitchVar=1.2, gainVar=2, cooldown=2, maxVoices=2, reverb=0.2)
def dishes(i):
    r = rng(f'dishes{i}')
    name, a, b = [('cup', 0.2, 1.4), ('cup', 2.6, 4.6), ('cup2', 0, 1.6)][i]
    x = fade(hp(seg(src(name), a, b), 150), 0.01, 0.15)
    return fade(verb(lp(x, 8000), 0.25, 1.0), 0, 0.4)


def cheer_voices(name, sec, start=0.0):
    """One moment of roadside cheering, thickened with detuned copies so single voices blur."""
    out = src(name, start=start, dur=sec)
    for off, rate in ((0.4, 0.93), (0.8, 1.07)):
        out = out + 0.6 * src(name, start=start + off, dur=sec, rate=rate)
    return eq(at(hp(out, 180), -20), 1200, 3)


@loop('crowd.murmur', gain=-8, pri=25, reverb=0.05, maxVoices=2)
def murmur(i):
    r = rng('murmur')
    sec = 22
    w = walla(sec, ['fest', 'fest', 'crowd2'], r, 4, cut=4500)
    w *= db(1.5 * drift(len(w), r, 5))
    return verb(eq(w, 300, -2), 0.15, 1.2, 0.7, 0.03, True)


@loop('crowd.night', gain=-8, pri=25, reverb=0.08, maxVoices=2)
def nightlife(i):
    """Busier quayside crowd with a little glassware."""
    r = rng('nightlife')
    sec = 20
    w = walla(sec, ['crowd2', 'fest', 'court', 'crowd1'], r, 5, cut=4800)
    g = buf(sec)
    hs = hits('cup', 8, post=0.3, gap=0.2)
    for _ in range(22):
        add(g, hs[r.integers(len(hs))], r.uniform(0, sec), r.uniform(-12, 0))
    return w + at(verb(g, 0.4, 1.0, loop=True), -36)


@loop('crowd.spectators', gain=-7, pri=30, reverb=0.1, maxVoices=2)
def spectators(i):
    r = rng('spec')
    sec = 20
    base = at(walla(sec, ['crowd1', 'crowd1', 'fest'], r, 3, cut=5000), -23)
    fans = buf(sec)
    for name, t0, g in (('fans1', 2.5, 0), ('fans2', 9.5, -2), ('fans3', 15, -1)):
        add(fans, fade(cheer_voices(name, 4.5), 1.0, 2.0), t0, g - 3)
    ap = at(loopify(hp(src('appl', dur=sec + 1.5), 400), sec), -35) * db(5 * drift(N(sec), r, 3))
    return verb(eq(base, 1000, 2) + fans + ap, 0.15, 1.5, 0.6, 0.03, True)


# Each variant: its own cheering moment, its own applause, length, time to peak, applause level.
CHEERS = [('cheer1', 'clap1', 4.0, 0.7, -11), ('cheer2', 'clap2', 4.5, 0.8, -15),
          ('cheer3', 'clap3', 3.6, 0.5, -12), ('cheer4', 'clap4', 4.8, 1.2, -10)]


@shot('crowd.cheer', gain=-6, n=4, pri=45, pitchVar=0.6, gainVar=1.5, cooldown=8, maxVoices=1, reverb=0.15)
def cheer(i):
    v, c, sec, peak, g = CHEERS[i]
    t = T(sec)
    env = np.where(t < peak, (t / peak) ** 1.5, np.exp(-(t - peak) / (sec * 0.45)))
    a = at(hp(src(c, start=0.5, dur=sec), 300), -20) * np.interp(t, [0, peak * 0.6, peak + 0.3, sec], [0, 0.3, 1, 0.5])
    x = cheer_voices(v, sec) * env + a * env.clip(0.2, 1) ** 0.7 * db(g)
    return fade(verb(fade(x, 0.05, 1.0), 0.2, 1.4, 0.6, 0.03), 0, 0.8)


@lru_cache(None)
def footfalls():
    x = denoise(hp(src('foot'), 70), 1.2, 0.2)
    return [h for h in events(x, 12, pre=0.015, post=0.28, gap=0.4) if len(h) > N(0.25)]


@shot('crowd.avoid', gain=-8, n=3, pri=40, pitchVar=1, gainVar=1.5, cooldown=3, maxVoices=1, range=40, reverb=0.1)
def avoid(i):
    """Pedestrians dodging: a sharp intake of breath and a quick shuffle of feet."""
    r = rng(f'avoid{i}')
    x = buf(1.3)
    g = src(f'gasp{i + 1}')
    g = fade(hp(g / np.abs(g).max(), 200), 0.01, 0.1)
    add(x, g, 0, 0, False)
    g2 = src(f'gasp{(i + 1) % 3 + 1}', rate=[1.15, 0.88, 1.1][i])
    add(x, fade(hp(g2 / np.abs(g2).max(), 250), 0.01, 0.1), 0.07, -7, False)
    fs = footfalls()
    t = 0.12
    for k in range(4 + i % 2):
        add(x, resample(fs[r.integers(len(fs))], r.uniform(0.95, 1.15)), t, r.uniform(-10, -5), False)
        t += r.uniform(0.13, 0.22)
    return fade(verb(x, 0.12, 0.7, 0.6), 0, 0.3)


@shot('step.default', gain=-12, n=4, pri=30, pitchVar=0.8, gainVar=2, cooldown=0.1, maxVoices=3, reverb=0.15)
def step(i):
    """A single footstep on hard paving."""
    h = footfalls()[i * 2 + 1]
    h = h * np.exp(-np.maximum(0, np.arange(len(h)) / SR - 0.1) / 0.1)
    return fade(eq(h, 160, 3), 0.003, 0.06)
