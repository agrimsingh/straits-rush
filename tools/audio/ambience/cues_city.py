"""Traffic, city beds and mobile emitters."""
import numpy as np
from dsp import *
from reg import loop, shot
from cues_transit import hiss


def wide(name, sec, off=7.0, mix=0.25, **kw):
    """Decorrelate a mono excerpt into a stereo loop."""
    a = loopify(src(name, start=0, dur=sec + 1.5, **kw), sec)
    b = loopify(src(name, start=off, dur=sec + 1.5, **kw), sec)
    a, b = tame(level(a, 0.6), 6), tame(level(b, 0.6), 6)
    return np.stack([a + mix * b, b + mix * a], 1)


def tyre(sec, r, g=-26):
    x = at(noise(sec, r, -4), g)
    return eq(eq(bp(x, 200, 5000), 900, 5, 1.2), 2500, -3)


def engine(name, sec, rate=1.0, start=0.0):
    return at(level(hp(src(name, start=start, dur=sec, rate=rate), 35), 0.8, 0.5, 10), -20)


@loop('city.day', gain=-10, bed=True, pri=60, reverb=0)
def city_day(i):
    r = rng('day')
    sec = 24
    a = at(wide('street', sec, 11), -22)
    b = at(wide('hwy', sec, 11), -29)
    x = hp(a + b, 90, 2, True)
    x = eq(x, 250, -2)
    w = at(walla(sec, ['fest', 'crowd1'], r, 4, 2, cut=1800), -38)
    return at(lp(x, 7000, 2, True), -21) + w


@loop('city.night', gain=-11, bed=True, pri=60, reverb=0)
def city_night(i):
    r = rng('night')
    sec = 26
    a = lp(wide('hwy2', sec, 8), 3500, 2, True)
    h = lp(wide('fan', sec, 6), 1500, 2, True)
    ins = hp(wide('crickets', sec, 10), 2500, 2, True)
    return at(hp(a, 80, 2, True), -21) + at(h, -38) + at(ins, -40)


@loop('city.sky', gain=-8, pri=25, reverb=0, maxVoices=1)
def sky(i):
    r = rng('sky')
    sec = 16
    n = N(sec)
    gust = drift(n, r, 3.5)
    base = wide('hwy', sec, 6)[:, 0]
    airn = bp(noise(sec, r, -5), 90, 2500, 2, True) * db(6 * gust)
    hi = bp(noise(sec, r, -3), 500, 1600, 2, True) * db(9 * gust)
    return at(lp(base, 500, 2, True), -28) + at(airn, -21) + at(hi, -32)


@loop('city.tunnel', gain=-9, pri=20, reverb=0.2, maxVoices=1)
def tunnel(i):
    sec, r = 14, rng('tunnel')
    a = loopify(level(src('hwy', dur=sec + 1.5), 0.8), sec)
    f = loopify(src('fan', start=3, dur=sec + 1), sec, 1)
    t = T(sec)
    hum = sum(np.sin(2 * np.pi * round(h * sec) / sec * t) * g for h, g in ((100, 1), (150, .5), (200, .3)))
    x = at(a, -22) + at(f, -27) + at(hum, -45)
    return verb(hp(x, 45, 2, True), 0.6, 2.8, 0.4, 0.02, True)


@loop('city.underpass', gain=-11, pri=20, reverb=0.2, maxVoices=1)
def underpass(i):
    sec, r = 14, rng('under')
    a = lp(loopify(level(src('hwy2', dur=sec + 1.5), 0.8), sec), 1800, 2, True)
    f = loopify(src('fan', start=8, dur=sec + 1), sec, 1)
    s = loopify(src('steps', dur=sec + 1.5), sec)
    return verb(at(a, -24) + at(f, -30) + at(hp(s, 150), -32), 0.5, 1.4, 0.45, 0.01, True)


@loop('city.hall', gain=-10, pri=20, reverb=0.15, maxVoices=1)
def hall(i):
    sec, r = 16, rng('hall')
    w = walla(sec, ['mall', 'cafe', 'mall', 'crowd1'], r, 4, cut=3500)
    air = at(loopify(hp(src('fan', dur=sec + 1.5), 80), sec), -38)
    return verb(w, 0.4, 2.4, 0.6, loop=True) + air


@shot('city.plane', gain=-12, n=1, pri=10, cooldown=40, maxVoices=1, reverb=0)
def plane(i):
    x = hp(lp(src('jet'), 3500), 90)
    return fade(x, 4, 6)


@loop('traffic.flow', gain=-9, pri=25, reverb=0.1, maxVoices=2)
def flow(i):
    sec, r = 20, rng('flow')
    x = at(loopify(tame(level(hp(src('hwy', dur=sec + 1.5), 60), 0.7), 4), sec), -22)
    p = buf(sec)
    for k in range(8):
        e = engine('car', 8, r.uniform(1.0, 1.35), r.uniform(0, 2)) + tyre(8, r, -30)
        add(p, passby(e, 6, r.uniform(8, 16), r.uniform(11, 17), 700, 5000), k * 2.5 + r.uniform(-0.8, 0.8) + 1, r.uniform(-4, 0))
    return x + at(p, -25)


@shot('traffic.pass', gain=-10, n=4, pri=20, pitchVar=1, gainVar=2, cooldown=6, maxVoices=1, reverb=0.15)
def car_pass(i):
    r = rng(f'pass{i}')
    name = ['pass', 'pass2', 'pass3', 'pass4'][i]
    x = eq(hp(src(name), 160, 3), 1200, 4, 0.8)
    e = uniform_filter1d(rms(x, 0.4), N(0.4))
    return fade(x * (e / e.max()) ** 0.5, 0.8, 1.2)


def airbrake(r, dur=1.1, sharp=1.0):
    t = T(dur)
    x = bp(src('air', start=r.uniform(0, 1.5), dur=dur), 700, 9000) * 8
    env = np.minimum(1, t / 0.02) * np.exp(-np.maximum(0, t - 0.12) / (0.3 / sharp))
    # pressure drop: blend bright to darker
    k = np.exp(-t / 0.15)
    y = (k * x + (1 - k) * lp(x, 3500)) * env
    return fade(y, 0.005, 0.2)


@shot('traffic.airbrake', gain=-12, n=3, pri=20, pitchVar=1, gainVar=2, cooldown=15, maxVoices=1, reverb=0.25)
def brake(i):
    r = rng(f'brake{i}')
    x = buf(1.8)
    add(x, airbrake(r, 1.1, [1, 0.7, 1.3][i]), 0, 0, False)
    if i != 1:
        add(x, airbrake(r, 0.8, 1.6), [0.45, 0, 0.7][i], -8, False)
    return x


@shot('traffic.bus', gain=-10, n=2, pri=20, pitchVar=0.5, cooldown=15, maxVoices=1, reverb=0.2)
def bus(i):
    """Bus pulling in, air released, pulling away."""
    r = rng(f'bus{i}')
    sec = 9
    t = T(sec)
    e = engine('bus', sec + 2, 1.0 + 0.08 * i)
    sp = np.interp(t, [0, 3, 5, 9], [1.0, 0, 0, 0.9])
    rate = 0.85 + 0.45 * sp
    y = varispeed(e, rate)[:N(sec)] + tyre(sec, r, -24) * sp
    y = y * np.interp(t, [0, 2.5, 5, 9], [0.15, 1, 0.9, 0.1])
    y = fade(y, 0.5, 1.5)
    add(y, airbrake(r) * 0.18, 3.1, 0, False)
    add(y, airbrake(r, 0.8, 1.4) * 0.12, 4.8, 0, False)
    return y


def honk_note(name, start, dur, rate=1.0, twin=1.26):
    """One press of a recorded horn, doubled a third up like a two-tone car horn."""
    x = hp(src(name, start=start, dur=dur * rate + 0.1, rate=1.0), 250)
    a = resample(x, rate)[:N(dur)]
    if twin:
        b = resample(src(name, start=start + 0.05, dur=dur * rate * twin + 0.1), rate * twin)[:N(dur)]
        a = a + 0.7 * hp(b, 250)
    return fade(eq(lp(a, 4000), 3200, -5, 1.0), 0.008, 0.04)


@shot('traffic.honk', gain=-9, n=3, pri=35, pitchVar=0.8, gainVar=1.5, cooldown=2, maxVoices=2, range=80, reverb=0.3)
def honk(i):
    pat = [[(0, 0.45)], [(0, 0.14), (0.24, 0.3)], [(0, 0.12), (0.2, 0.12), (0.4, 0.16)]][i]
    name, rate, twin = [('horn', 1.0, 1.25), ('horn', 1.08, 1.2), ('horn2', 1.4, 1.25)][i]
    x = buf(pat[-1][0] + pat[-1][1] + 0.1)
    for k, (t, d) in enumerate(pat):
        add(x, honk_note(name, 0.1 + 0.2 * k, d, rate, twin), t, 0, False)
    return fade(verb(x, 0.18, 0.9, 0.6, 0.04), 0, 0.4)


@loop('mobile.car', gain=-8, pri=25, range=70, maxVoices=3, reverb=0.1)
def m_car(i):
    r = rng('mcar')
    return loopify(engine('car', 7, 1.2) + tyre(7, r, -32), 6, 1)


@loop('mobile.bus', gain=-6, pri=25, range=100, maxVoices=2, reverb=0.1)
def m_bus(i):
    r = rng('mbus')
    return loopify(engine('bus', 8, 1.15) + tyre(8, r, -25), 7, 1)


@loop('mobile.bike', gain=-8, pri=25, range=90, maxVoices=2, reverb=0.1)
def m_bike(i):
    return loopify(eq(engine('bike', 6.5, 1.25), 3000, -3), 6, 0.5)


def boat_engine(sec):
    return engine('boat', sec, 1.15)


@loop('mobile.boat', gain=-8, pri=25, range=120, maxVoices=2, reverb=0.1)
def m_boat(i):
    sec = 8
    w = at(hp(src('lap', dur=sec + 1), 200), -26) + at(src('stream', dur=sec + 1), -32)
    return loopify(boat_engine(sec + 1) + w, sec, 1)


@shot('water.boat', gain=-11, n=2, pri=15, pitchVar=0.5, cooldown=20, maxVoices=1, reverb=0.1)
def boat_pass(i):
    r = rng(f'boatp{i}')
    sec = 10
    e = engine('boat', sec + 1, [1.2, 1.35][i]) + at(src('stream', dur=sec + 1, start=i * 3), -28)
    return verb(passby(e, sec, 14, 7, 500, 4000), 0.15, 1.2, 0.6, 0.06)[:N(sec + 0.8)]
