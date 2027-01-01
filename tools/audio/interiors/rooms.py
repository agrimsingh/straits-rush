"""Stereo room tones for interiors, the MRT and the Flyer capsule."""
from common import room
from dsp import *
from cues_city import wide
from cues_nature import phrase
from steps import falls_of


def bed(name, sec, start=0.0, low=80, amt=0.7, ch=2):
    x = src(name, ch, start=start, dur=sec + 1.5)
    return at(tame(level(hp(loopify(x, sec), low, 2, True), amt, 1.0, 10), 5), -20)


def air(sec, low=60, high=2500, name='aircon', off=7):
    return at(lp(hp(wide(name, sec, off, 0.2), low, 2, True), high, 2, True), -20)


def people(sec, names, r, layers=6, cut=3500):
    return at(hp(walla(sec, names, r, layers, 2, cut=cut), 200, 2, True), -20)


def walkers(sec, r, count, kind='hard', per=(4, 8)):
    """Scattered passers-by crossing the stereo field."""
    out, hs = buf(sec, 2), falls_of(kind)
    for _ in range(count):
        t, p, dp, g = r.uniform(0, sec), r.uniform(-0.8, 0.8), r.uniform(-0.08, 0.08), r.uniform(-8, 0)
        pace = r.uniform(0.45, 0.6)
        for k in range(r.integers(*per)):
            h = lp(hp(resample(hs[r.integers(len(hs))], r.uniform(0.9, 1.1)), 250), 3500)
            add(out, pan(h, np.clip(p + dp * k, -1, 1)), t + k * pace + r.uniform(-0.02, 0.02), g + r.uniform(-3, 0))
    return out


def space(x, wet, decay, damp=0.5, pre=0.03):
    return verb(x, wet, decay, damp, pre, True)


def hum(sec, f, parts=((1, 1), (2, 0.4), (3, 0.15))):
    t = T(sec)
    return sum(a * np.sin(2 * np.pi * round(f * m * sec) / sec * t) for m, a in parts)


@room('room.mall', -7)
def mall(i):
    r, sec = rng('mall'), 22
    w = people(sec, ['mallb', 'crowd2', 'mall', 'crowd1'], r, 6, 4500)
    x = at(bed('mallb', sec, low=150), -27) + at(w, -22) + at(walkers(sec, r, 7), -34)
    return space(x, 0.35, 2.2) + at(air(sec), -37)


@room('room.museum', -11)
def museum(i):
    r, sec = rng('museum'), 20
    w = people(sec, ['crowd2', 'crowd1', 'mall'], r, 4, 3500)
    x = at(w, -22) + at(walkers(sec, r, 4, per=(3, 6)), -32)
    return space(x, 0.35, 2.6, 0.5, 0.04) + at(air(sec, high=1800), -33)


@room('room.conservatory', -10)
def conservatory(i):
    r, sec = rng('dome'), 20
    w = people(sec, ['palm', 'crowd1'], r, 4, 2800)
    water = at(hp(wide('stream', sec, 6), 300, 2, True), -24)
    b = buf(sec, 2)
    calls = [phrase('bulbul1', 1600, 7000, 1.2, 3), phrase('sunbird1', 2800, 9000, 1.4, 3), phrase('bulbul2', 1600, 7000, 1.2, 1)]
    for k, t in enumerate((1.5, 6.8, 11.0, 16.2)):
        add(b, pan(calls[k % 3], r.uniform(-0.8, 0.8)), t, r.uniform(-6, 0))
    x = at(w, -27) + water + at(b, -28) + at(walkers(sec, r, 2), -34)
    return space(x, 0.35, 2.4) + at(air(sec, high=3000), -34)


@room('room.cafe', -8)
def cafe(i):
    r, sec = rng('cafe2'), 22
    w = people(sec, ['cafeb', 'kopi', 'cafeb', 'crowd2'], r, 5, 5000)
    cups = buf(sec, 2)
    hs = events(hp(src('cup'), 300), 8, post=0.3, gap=0.2) + events(hp(src('dishes'), 300), 6, post=0.3)
    for _ in range(26):
        add(cups, pan(lp(resample(hs[r.integers(len(hs))], r.uniform(0.9, 1.2)), 7000), r.uniform(-0.8, 0.8)), r.uniform(0, sec), r.uniform(-12, 0))
    m = buf(sec, 2)
    add(m, pan(fade(lp(hp(src('esp', dur=6), 200), 5000), 0.4, 1.0), -0.5), 5)
    add(m, pan(fade(hp(src('air', dur=3.5), 1500), 0.3, 0.8), -0.5), 15, -8)
    x = at(w, -22) + at(bed('cafeb', sec, low=200), -27) + at(cups, -27) + at(m, -32)
    return space(x, 0.2, 0.8, 0.6, 0.012)


@room('room.worship', -16, reverb=0)
def worship(i):
    """Neutral, quiet room air only."""
    r, sec = rng('quiet'), 16
    soft = at(bp(noise(sec, r, -4.5, 2), 50, 1600, 2, True), -22)
    return soft + at(air(sec, 70, 1200), -27)


@room('room.arena', -7)
def arena(i):
    r, sec = rng('arena'), 20
    w = eq(people(sec, ['crowd1', 'crowd2', 'fest', 'crowd2'], r, 6, 5000), 1200, 3) * shape(db(1.5 * drift(N(sec), r, 5)), np.zeros((1, 2)))
    ap = at(hp(wide('appl', sec, 7), 400, 2, True), -36) * db(5 * drift(N(sec), r, 4))[:, None]
    return space(at(w, -21) + ap, 0.45, 3.2, 0.45, 0.05) + at(air(sec, high=1500), -38)


@room('room.waterfall', -8)
def waterfall(i):
    sec = 18
    x = eq(eq(bed('falls', sec, low=70, amt=0.8), 3500, -3, 0.8), 200, 2)
    return space(lp(x, 10000, 2, True), 0.3, 2.6)


@room('mrt.concourse', -8)
def concourse(i):
    r, sec = rng('concourse'), 20
    w = people(sec, ['hallb', 'crowd1', 'crowd2'], r, 6, 3500)
    esc = at(wide('esc', sec, 5), -33)
    far = at(lp(wide('metro', sec, 4, rate=0.85), 500, 2, True), -32)
    x = at(bed('hallb', sec, low=120), -26) + at(w, -23) + at(walkers(sec, r, 12), -30)
    return space(x, 0.45, 2.4, 0.45) + esc + far + at(air(sec), -37)


@room('mrt.cabin', -8, reverb=0.05)
def cabin(i):
    r, sec = rng('cabin'), 18
    x = eq(bed('subway', sec, low=40, amt=0.9), 250, -2)
    w = people(sec, ['crowd2', 'crowd1'], r, 4, 2000)
    return lp(x, 6000, 2, True) + at(w, -36) + at(air(sec, 100, 3000), -34)


@room('ride.flyer', -14, reverb=0)
def flyer(i):
    r, sec = rng('flyer'), 14
    a = air(sec, 80, 2200, 'fan', 6)
    h = st(hum(sec, 100) * db(1.5 * drift(N(sec), r, 4)))
    city = at(lp(wide('street', sec, 9), 400, 2, True), -30)
    return at(a, -21) + at(h, -40) + city
