"""Birds, insects, rain and water."""
import numpy as np
from dsp import *
from reg import loop, shot
from cues_city import wide


def bird(name, lo, hi):
    x = bp(src(name), lo, hi, 3)
    x = denoise(x, 1.3, 0.15)
    # expander keyed on the call band keeps gaps quiet
    e = 20 * np.log10(rms(x, 0.03))
    g = np.clip((e - (np.percentile(e, 98) - 28)) * 0.8, -14, 0)
    x = x * db(uniform_filter1d(g, N(0.02)))
    return x / (np.abs(x).max() + 1e-9)


def phrase(name, lo, hi, sec, k=0):
    """The k-th loudest window of `sec` seconds, cut at quiet points."""
    x = bird(name, lo, hi)
    e = rms(x, 0.05)[::480]
    w = min(int(sec * 100), len(e) - 1)
    c = np.convolve(e, np.ones(w), 'valid')
    for _ in range(k):
        j = int(c.argmax())
        c[max(0, j - w):j + w] = -1
        if c.max() < 0:
            c = np.convolve(e, np.ones(w), 'valid')
    j = int(c.argmax())
    a0, b0 = max(0, j - 30), min(len(e) - 1, j + w)
    a = a0 + int(np.argmin(e[a0:j + 10] if j + 10 > a0 else e[:1]))
    b = b0 + int(np.argmin(e[max(0, b0 - 10):b0 + 30])) - 10
    y = x[a * 480:max(a + 50, min(len(e), b)) * 480]
    return fade(y, 0.04, 0.15)


def far(x, wet=0.12):
    return fade(verb(x, wet, 0.9, 0.7, 0.02), 0, 0.4)


BIRD = dict(n=3, pri=20, pitchVar=0.5, gainVar=2, maxVoices=2, cooldown=5, reverb=0.1)


def calls(name, spec, gain=-10, **kw):
    shot(name, gain=gain, **{**BIRD, 'n': len(spec), **kw})(lambda i: far(phrase(*spec[i])))


calls('bird.koel', [('koel1', 700, 4500, 6.5, 0), ('koel2', 700, 4500, 5, 0), ('koel3', 700, 4500, 5.5, 0)], -11, cooldown=10, maxVoices=1)
calls('bird.myna', [('myna1', 1100, 8000, 3, 0), ('myna1', 1100, 8000, 2.5, 1), ('myna2', 1100, 8000, 1.8, 0)], -11)
calls('bird.bulbul', [('bulbul1', 1400, 8000, 1.6, 0), ('bulbul1', 1400, 8000, 1.6, 1), ('bulbul2', 1400, 8000, 2.2, 0)], -11)
calls('bird.sunbird', [('sunbird1', 3200, 11000, 2.2, 2), ('sunbird1', 2500, 11000, 2.0, 1), ('sunbird2', 2500, 11000, 2.5, 0)], -13)
calls('bird.crow', [('crow1', 500, 5000, 2.4, 0), ('crow1', 500, 5000, 2.4, 1), ('crow2', 500, 5000, 2.8, 0)], -12, cooldown=5)

BG = [('bulbul1', 1600, 7000, 1.5, 2), ('myna1', 1400, 7000, 1.8, 2), ('sunbird1', 2800, 9000, 1.5, 3),
      ('myna1', 1400, 7000, 1.6, 3), ('bulbul1', 1600, 7000, 1.5, 3), ('sunbird1', 2800, 9000, 1.5, 0),
      ('myna1', 1400, 7000, 1.4, 4), ('bulbul2', 1600, 7000, 1.2, 1)]


def birdsong(sec, r, count, ch):
    out = buf(sec, ch)
    ps = [phrase(*s) for s in BG]
    for k in range(count):
        p = lp(resample(ps[r.integers(len(ps))], r.uniform(0.95, 1.06)), r.uniform(4000, 8000))
        add(out, pan(p, r.uniform(-0.9, 0.9)) if ch == 2 else p, (k + r.uniform(0, 0.8)) * sec / count, r.uniform(-10, 0))
    return verb(out, 0.35, 1.3, 0.7, 0.02, True)


def leaves(sec, r, ch=1):
    n = N(sec)
    g = drift(n, r, 4)
    x = noise(sec, r, -3, ch)
    if ch == 2:
        x = x * shape(db(6 * g), x)
    else:
        x = x * db(6 * g)
    return at(bp(x, 400, 6000, 2, True), -20)


def cic(sec, ch=2):
    w = wide('cicada', sec, 9)
    w = eq(eq(hp(w, 1500, 3, True), 5500, -3, 1.5), 3500, -2)
    return at(w if ch == 2 else mo(w), -20)


def crickets(sec, ch=2, name='crickets'):
    w = hp(wide(name, sec, 9), 1500 if name == 'jungle' else 700, 2, True)
    w = eq(w, 4500, -2)
    return at(w if ch == 2 else mo(w), -20)


@loop('bird.canopy', gain=-11, bed=True, pri=60, reverb=0)
def canopy(i):
    r, sec = rng('canopy'), 28
    city = at(lp(wide('hwy2', sec, 6), 1200, 2, True), -34)
    return (at(birdsong(sec, r, 26, 2), -22) + at(cic(sec), -29) + at(crickets(sec, name='jungle'), -30)
            + at(leaves(sec, r, 2), -33) + city)


@loop('nature.night', gain=-11, bed=True, pri=60, reverb=0)
def night(i):
    r, sec = rng('nnight'), 26
    city = at(lp(wide('hwy', sec, 5), 800, 2, True), -34)
    a = hp(loopify(src('crickets', start=0, dur=sec + 1.5), sec), 700, 2, True)
    b = hp(loopify(src('crickets', start=12, dur=sec + 1.5), sec), 700, 2, True)
    return at(np.stack([a + 0.4 * b, b + 0.4 * a], 1), -21) + at(crickets(sec, name='jungle'), -30) + city


@loop('nature.cicadas', gain=-14, pri=20, reverb=0.05, maxVoices=1)
def cicadas(i):
    r, sec = rng('cic'), 16
    swell = db(4 * np.sin(2 * np.pi * T(sec) / sec * 2))
    return lp(cic(sec, 1), 11000, 2, True) * swell


@loop('nature.insects', gain=-13, pri=20, reverb=0.05, maxVoices=1)
def insects(i):
    sec = 16
    a = at(hp(loopify(src('crickets', start=6, dur=sec + 1.5), sec), 700, 2, True), -20)
    return a + crickets(sec, 1, 'jungle') * 0.4


@loop('nature.frogs', gain=-14, pri=15, reverb=0.05, maxVoices=1)
def frogs(i):
    sec = 14
    return level(hp(loopify(src('frogs', dur=sec + 1.5), sec), 250, 2, True), 0.7)


@loop('bird.park', gain=-12, pri=20, reverb=0.05, maxVoices=1)
def park(i):
    r, sec = rng('park'), 18
    return at(birdsong(sec, r, 16, 1), -21) + at(crickets(sec, 1, 'jungle'), -34)


# ---------- rain ----------
def drops(sec, r, per_s, ch=2, lo=1500, hi=9000, g=1.0):
    out = buf(sec, ch)
    bank = []
    for _ in range(24):
        f = np.exp(r.uniform(np.log(lo), np.log(hi)))
        t = T(0.03)
        ph = 2 * np.pi * np.cumsum(f * (1 + 0.6 * t / 0.03)) / SR
        bank.append(np.sin(ph) * np.exp(-t / r.uniform(0.002, 0.007)) * 0.5 + strike(0.03, r, lo * 0.8, min(15000, hi * 1.4), 0.0015))
    for _ in range(int(per_s * sec)):
        d = bank[r.integers(len(bank))] * min(3, r.lognormal(-0.4, 0.6))
        add(out, pan(d, r.uniform(-1, 1)) if ch == 2 else d, r.uniform(0, sec))
    return at(out, -20)


def rainrec(name, sec, off=8, low=120):
    return at(hp(wide(name, sec, off, 0.15), low, 2, True), -20)


RAIN = 20


@loop('rain.light', gain=-12, bed=True, pri=60, reverb=0)
def rain_light(i):
    r = rng('rl')
    x = tame(rainrec('rainlt', RAIN, 9, 300), 4)
    return at(eq(x, 6000, -2), -22) + at(drops(RAIN, r, 35), -28)


@loop('rain.mid', gain=-9, bed=True, pri=60, reverb=0)
def rain_mid(i):
    r = rng('rm')
    x = rainrec('rainmid', RAIN, 10, 250)
    return at(eq(x, 3500, -2), -21) + at(rainrec('rainlt', RAIN, 5, 300)[:, ::-1], -27) + at(drops(RAIN, r, 90), -30)


@loop('rain.heavy', gain=-6, bed=True, pri=60, reverb=0)
def rain_heavy(i):
    r = rng('rh')
    x = eq(rainrec('rainhv', RAIN, 8, 60), 3500, -3)
    y = rainrec('rainmid', RAIN, 5, 200)[:, ::-1]
    body = at(bp(noise(RAIN, r, -4, 2), 80, 1500, 2, True), -28) * shape(db(2 * drift(N(RAIN), r, 4)), x)
    gut = at(lp(wide('stream', RAIN, 5), 3000, 2, True), -32)
    return x + at(y, -25) + body + gut + at(drops(RAIN, r, 160, lo=800), -30)


@loop('rain.roof', gain=-8, bed=True, pri=60, reverb=0.1)
def rain_roof(i):
    """Rain drumming on a corrugated shelter roof."""
    r, sec = rng('roof'), 18
    x = at(eq(rainrec('tin', sec, 7, 100), 2800, -3), -21)
    y = at(rainrec('tin2', sec, 6, 80)[:, ::-1], -25)
    d = drops(sec, r, 60, lo=500, hi=4000)
    metal = sum(reson(d, f, 25) * g for f, g in ((310, 1), (537, .8), (880, .6), (1390, .4)))
    return x + y + at(metal, -33)


@shot('rain.thunder', gain=-5, n=3, pri=50, pitchVar=1, gainVar=2, cooldown=8, maxVoices=1, reverb=0)
def thunder(i):
    x = hp(src(f'thun{i + 1}'), 35 if i < 2 else 70, 3)
    x = np.tanh(x * 2.5)
    body = lp(x, 250, 2)
    return fade(x + body * (0.8 if i < 2 else 0), 0.15 if i else 0.03, 3)


# ---------- water ----------
def slaps(sec, r, per):
    out = buf(sec)
    hs = [h for h in events(hp(src('splash'), 200), 10, 0.05, 0.8, 1.0)]
    t = 0.3
    while t < sec:
        add(out, lp(resample(hs[r.integers(len(hs))], r.uniform(0.8, 1.1)), 3500), t, r.uniform(-8, 0))
        t += r.uniform(0.6, 1.4) * per
    return out


@loop('water.bay', gain=-10, pri=25, reverb=0, maxVoices=2)
def bay(i):
    r, sec = rng('bay'), 18
    a = at(level(hp(loopify(src('lap', dur=sec + 1.5), sec), 250, 2, True), 0.5), -25)
    s = at(lp(tame(level(hp(loopify(src('surf', dur=sec + 1.5), sec), 150, 2, True), 0.6), 5), 5000), -22)
    return tame(a + s + at(slaps(sec, r, 2.2), -36), 4)


@loop('water.river', gain=-10, pri=25, reverb=0.05, maxVoices=2)
def river(i):
    r, sec = rng('river'), 16
    # Slow lapping against the stone embankment.
    a = at(level(hp(loopify(src('lap', start=8, dur=sec + 1.5, rate=0.94), sec), 200, 2, True), 0.4), -22)
    return tame(a + at(verb(slaps(sec, r, 1.3), 0.3, 0.8, 0.6, loop=True), -27), 5)


@loop('water.fountain', gain=-11, pri=20, reverb=0.05, maxVoices=1)
def fountain(i):
    sec = 12
    return lp(hp(loopify(src('fountain', dur=sec + 1), sec, 1), 100, 2, True), 9000, 2, True)
