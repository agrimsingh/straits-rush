"""Crossing signals and MRT station sounds."""
import numpy as np
from dsp import *
from reg import loop, shot


def loudspeaker(x, r, looped=True):
    """Small driver in a plastic housing: band limit, soft saturation, box resonance."""
    x = bp(x, 450, 6500, 2, looped)
    x = np.tanh(x / (np.abs(x).max() + 1e-9) * 1.8)
    box = reson(x if not looped else np.concatenate([x, x]), 1350, 5)
    box2 = reson(x if not looped else np.concatenate([x, x]), 2900, 8)
    y = (x if not looped else np.concatenate([x, x])) + 0.6 * box + 0.3 * box2
    return y[len(x):] if looped else y


def chirp(f0, f1, dur, tau, r, harm=0.5):
    t = T(dur)
    f = f1 + (f0 - f1) * np.exp(-t / (dur * 0.3))
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) + harm * np.sin(2 * ph + 0.4) + harm * 0.6 * np.sin(3 * ph + 1.1) + harm * 0.25 * np.sin(5 * ph)
    return fade(y * np.exp(-t / tau) * np.minimum(1, t / 0.0008), 0, dur * 0.3)


def tick(f, r):
    """Percussive 'tock' of an audio-tactile crossing unit."""
    c = chirp(f * 1.5, f, 0.06, 0.008, r, 0.7) * 0.7
    k = strike(0.06, r, 1500, 6000, 0.0025)
    body = modal([f * 0.52, 2100, 3350], [0.02, 0.008, 0.006], [0.5, 0.25, 0.15], 0.06, r)
    return c + 0.5 * k + body


@loop('cross.wait', gain=-14, pri=30, reverb=0.15, range=25, maxVoices=2)
def wait(i):
    # Slow locator: one soft double-blip every 1.6 s.
    r = rng('wait')
    x = buf(3.2)
    for t in (0.2, 1.8):
        add(x, chirp(1250, 880, 0.09, 0.03, r, 0.45), t)
        add(x, tick(880, r), t, -10)
    return verb(loudspeaker(x, r), 0.12, 0.5, 0.6, 0.02, True)


def walk_ticks(sec, r, rate=8.0, start=0.03, end=None):
    x = buf(sec)
    k, t = 0, start
    end = end or sec
    while t < end - 0.01:
        add(x, tick(900 if k % 2 == 0 else 820, r), t, 0 if k % 2 == 0 else -2)
        t += 1 / rate
        k += 1
    return x


@loop('cross.walk', gain=-11, pri=35, reverb=0.15, range=40, maxVoices=2)
def walk(i):
    r = rng('walk')
    return verb(loudspeaker(walk_ticks(2.0, r), r), 0.12, 0.5, 0.6, 0.02, True)


@shot('cross.go', gain=-8, n=2, pri=35, reverb=0.15, cooldown=15, maxVoices=1)
def go(i):
    """Change to walk: a falling sweep, then several seconds of rapid ticks."""
    r = rng(f'go{i}')
    sec = [7.5, 6.0][i]
    x = buf(sec)
    t = T(0.35)
    f = 500 + 2600 * np.exp(-t / [0.07, 0.09][i])
    ph = 2 * np.pi * np.cumsum(f) / SR
    z = (np.sin(ph) + 0.4 * np.sin(2 * ph) + 0.2 * np.sin(3 * ph)) * np.exp(-t / 0.1)
    add(x, fade(z, 0.002, 0.1), 0)
    ticks = walk_ticks(sec, r, [8.0, 8.6][i], start=[0.4, 0.5][i], end=sec - 0.3)
    ticks *= np.interp(T(sec), [0, sec - 1.5, sec - 0.2, sec], [1, 1, 0.1, 0])
    # Balance the sweep against the ticks before the shared loudspeaker stage.
    x *= np.abs(ticks).max() / np.abs(x).max() * 0.75
    y = loudspeaker(x + ticks, r, False)
    return verb(y, 0.12, 0.5, 0.6, 0.02)


# ---------- MRT ----------
def bell(midi, r, dur=2.4, bright=1.0):
    """Soft struck-bar tone through a station PA."""
    f = 440 * 2 ** ((midi - 69) / 12)
    t = T(dur)
    ratios, dec, amp = [1, 1.0015, 2.0, 2.76, 4.07, 5.4], [0.9, 0.8, 0.5, 0.22, 0.12, 0.07], [1, 0.6, 0.35, 0.18, 0.1, 0.05]
    amp = [a * (1 if k < 2 else bright) for k, a in enumerate(amp)]
    y = modal([f * q for q in ratios], dec, amp, dur, r)
    y += 0.08 * strike(dur, r, 1200, 6000, 0.004)
    return fade(y * np.minimum(1, t / 0.004), 0, 0.4)


def pa(x, wet=0.45):
    x = bp(x, 220, 7000)
    x = eq(x, 1800, 3, 1.2)
    x = np.tanh(1.3 * x / np.abs(x).max())
    y = x.copy()
    for d, g in ((0.045, 0.35), (0.11, 0.22)):  # neighbouring PA speakers
        add(y, lp(x, 3500) * g, d, wrap=False)
    return fade(verb(y, wet, 2.2, 0.45, 0.03), 0, 0.8)


@shot('mrt.chime', gain=-7, n=2, pri=40, keyRoot=60, cooldown=20, maxVoices=1, reverb=0.2)
def chime(i):
    # Original four-note arrival figure on C: G C A E over a low C.
    r = rng(f'chime{i}')
    x = buf(3.6)
    add(x, bell(60, r, 3.0, 0.6), 0.28, -7 - 3 * i)
    for t, m, g in ((0, 79, -2), (0.28, 84, 0), (0.56, 81, -1), (0.98, 76, 0)):
        add(x, bell(m, r, bright=[1.0, 0.6][i]), t * [1.0, 1.12][i], g - (2 if i and m == 84 else 0), False)
    return pa(x, [0.45, 0.65][i])


def sliding(name, rate=1.0):
    return fade(resample(hp(src(name), 80), rate), 0.01, 0.2)


def clunk(r, f=140):
    hit = src('clunk', raw=True)[:N(0.5)]
    hit = fade(hit / np.abs(hit).max(), 0.002, 0.3)
    th = modal([f, f * 1.7, f * 2.9, 1150], [0.06, 0.04, 0.03, 0.02], [1, 0.5, 0.3, 0.15], 0.5, r)
    out = th * 0.3
    out[:len(hit)] += hit
    return out


def hiss(dur, r, lo=2500, tau=0.25):
    t = T(dur)
    x = hp(src('air', start=r.uniform(0, 1), dur=dur), lo) * 6
    return fade(x * np.exp(-t / tau), 0.01, 0.1)


@shot('mrt.doors', gain=-8, n=2, pri=35, cooldown=4, maxVoices=2, reverb=0.25, pitchVar=0.2)
def doors(i):
    r = rng(f'doors{i}')
    x = buf(4.2)
    o = 0.0
    if i == 0:  # closing: two soft original pulses first
        for k in range(2):
            tt = T(0.11)
            p = (np.sin(2 * np.pi * 1175 * tt) + 0.3 * np.sin(2 * np.pi * 2350 * tt) + 0.2 * np.sin(2 * np.pi * 1760 * tt))
            add(x, fade(p, 0.015, 0.03), k * 0.26, -16, False)
        o = 0.6
    add(x, hiss(0.5, r, 1800, 0.18), o, -14, False)
    add(x, sliding('door' if i == 0 else 'door2', 0.9), o, 10, False)
    add(x, clunk(r, 120 if i == 0 else 160), o + (2.2 if i == 0 else 2.6), -6 if i == 0 else -12, False)
    return fade(verb(x, 0.35, 1.8, 0.5, 0.02), 0, 0.8)


@shot('mrt.gate', gain=-10, n=3, pri=25, cooldown=1.5, maxVoices=2, reverb=0.25, pitchVar=0.3)
def gate(i):
    r = rng(f'gate{i}')
    x = buf(1.3)
    add(x, bell(88, r, 0.3, 0.4) * 0.5, 0, wrap=False)
    add(x, bell(91 if i != 2 else 93, r, 0.45, 0.4) * 0.5, 0.09, wrap=False)
    add(x, fade(seg(sliding('door', 1.2), 0.6 + 0.2 * i, 0.95 + 0.2 * i), 0.05, 0.1), 0.1, 6, False)
    add(x, clunk(r, 220 + 30 * i), 0.42 + 0.04 * i, -8, False)
    return fade(verb(x, 0.3, 1.2, 0.5), 0, 0.5)


@loop('mrt.escalator', gain=-10, pri=20, reverb=0.2, maxVoices=1)
def escalator(i):
    r = rng('esc')
    sec = 12
    x = loopify(level(hp(src('esc', dur=sec + 1), 60), 0.8, 1), sec, 1)
    return x


@loop('mrt.platform', gain=-8, pri=20, reverb=0.1, maxVoices=1)
def platform(i):
    r = rng('platform')
    sec = 20
    air = at(loopify(hp(src('fan', dur=sec + 1), 50), sec, 1), -34)
    hum = at(loopify(verb(lp(src('metro', rate=0.8, dur=sec + 1.5), 600), 0.5, 2, loop=False)[:N(sec+1.5)], sec), -30)
    w = verb(walla(sec, ['crowd1', 'crowd2', 'fest'], r, 4, cut=2200), 0.6, 2.2, 0.5, loop=True)
    return air + hum + at(w, -22)


def train_body(sec, r, start=0):
    return at(hp(src('metro', start=start, dur=sec), 40), -20)


@shot('mrt.arrive', gain=-9, pri=25, cooldown=20, maxVoices=1, reverb=0.3)
def arrive(i):
    r = rng('arrive')
    sec = 8
    t = T(sec)
    rate = 1.05 - 0.3 * (t / sec) ** 1.5
    x = varispeed(train_body(sec + 2, r), rate)[:N(sec)]
    env = np.interp(t, [0, 2, 5.5, 8], [0.3, 1, 0.7, 0.1])
    y = x * env
    add(y, hiss(1.0, r, 1500, 0.4), 5.8, -14, False)
    return fade(verb(fade(y, 0.8, 1.5), 0.2, 2.0, 0.5), 0, 1)


@shot('mrt.depart', gain=-9, pri=25, cooldown=20, maxVoices=1, reverb=0.3)
def depart(i):
    """Brake release, then the train pulls away and recedes into the tunnel."""
    r = rng('depart')
    sec = 8
    t = T(sec)
    sp = np.clip((t - 0.5) / 6.5, 0, 1) ** 0.8
    x = varispeed(train_body(sec + 2, r, 5), 0.72 + 0.4 * sp)[:N(sec)]
    away = np.clip((t - 3.5) / 4, 0, 1)
    x = (1 - away) * x + away * lp(x, 700)
    y = x * np.interp(t, [0, 0.6, 2.5, 4, 8], [0.05, 0.3, 0.9, 1, 0.08])
    add(y, hiss(0.9, r, 1500, 0.3), 0.05, -14, False)
    return fade(verb(fade(y, 0.02, 2), 0.25, 2.0, 0.5), 0, 1)


@loop('mobile.train', gain=-5, pri=30, range=160, maxVoices=2, reverb=0.2)
def train(i):
    r = rng('train')
    x = loopify(level(train_body(11, r), 0.8, 0.8), 10, 1)
    return eq(x, 250, -2)
