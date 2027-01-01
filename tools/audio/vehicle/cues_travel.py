"""Water, rails, wall rides, gliding and the rescue tug."""
import numpy as np

import dsp as d
import layers as ly
import rec
from cues_drive import mod
from cues_hit import grind
from dsp import N
from reg import cue

ONE = dict(pitchVar=0.8, maxVoices=2, cooldown=0.3, range=60)
LOOP = dict(loop=True, maxVoices=3, range=60)


# ------------------------------------------------------------------ water
def _splash(r, src, semis, dur, weight=1.0):
    n = N(dur)
    y = np.zeros(n)
    d.mix(y, rec.hit(src, semis, dur, dur * 0.35), 0, 1.0)
    e = d.dec(n, dur * 0.22, 0.01)
    y += 0.2 * rec.cloud(r, 'falls', n, 0.25, 3, semis, 1, False) * e
    y += 0.12 * rec.cloud(r, 'spray', n, 0.2, 3, -3, 1, False) * d.dec(n, dur * 0.3, 0.05)
    y += 0.12 * d.un(ly.bubbles(r, n, 500, 300, 2500, np.clip(e, 0, 1)))
    d.mix(y, d.fade(d.thump(r, 200, 90, 0.06 * weight, harm=0.6), 0.006), 0, 0.3 * weight)
    d.mix(y, rec.hit(src, semis - 5, dur, dur * 0.3), 0.01, 0.5 * weight)
    return d.fade(y, 0.002, dur * 0.3)


cue('water.enter', gain=-6, pri=70, var=2, **ONE)(lambda r, v: _splash(r, f'splash{v + 1}', -2, 1.3, 0.8))
cue('water.land', gain=-4.5, pri=75, duck=1.5, **ONE)(lambda r, v: _splash(r, 'splash3', -5, 1.7, 1.6))
cue('water.hop', gain=-9, pri=55, var=2, pitchVar=1, maxVoices=2, cooldown=0.15, range=40)(
    lambda r, v: _splash(r, ['splash4', 'splash2'][v], 1, 0.55, 0.4))


@cue('water.exit', gain=-7, pri=65, **ONE)
def water_exit(r, v):
    n = N(1.4)
    y = np.zeros(n)
    d.mix(y, rec.hit('splash4', -1, 0.8, 0.2), 0, 0.8)
    e = d.dec(n, 0.4, 0.02)
    y += 0.2 * rec.cloud(r, 'stream', n, 0.25, 3, 0, 1, False) * e
    y += 0.15 * d.un(ly.bubbles(r, n, 250, 500, 3000, e * 0.6))
    d.mix(y, rec.hit('tom1', 0, 0.3, 0.05), 0.05, 0.5)  # tyres find the road
    d.mix(y, ly.latch(r, 800), 0.12, 0.3)                # foils fold away
    return d.fade(y, 0.002, 0.4)


@cue('water.wake', gain=-10, pri=55, **LOOP)
def wake(r, v):
    n = N(4.8)
    y = rec.bed('falls', n, -1) + 0.7 * rec.bed('tide', n) + 0.5 * rec.bed('flow', n, -3) * mod(r, n, 4, 0.3)
    y = y + 0.3 * rec.bed('spray', n, -4) * mod(r, n, 6, 0.4)
    # hull slapping small chop
    for i in range(11):
        d.mix(y, rec.hit(f'splash{i % 4 + 1}', -4, 0.4, 0.08), i * 0.43 + r.uniform(0, 0.2), r.uniform(1.5, 3), True)
    return d.eq(y, [(60, -20), (150, 0), (4000, 0), (9000, -8), (16000, -25)], True)


@cue('water.idle', gain=-13, pri=40, loop=True, kbps=80, maxVoices=1)
def water_idle(r, v):
    n = N(4.8)
    return rec.bed('lap', n, 0, 0, 0.4) + 0.5 * rec.bed('tide', n, -3, 2) + 0.15 * d.un(ly.bubbles(r, n, 25, 250, 1200, loop=True))


@cue('water.skid', gain=-9, pri=60, loop=True, maxVoices=2, range=50)
def water_skid(r, v):
    n = N(3.2)
    y = 0.5 * rec.bed('spray', n, -5) * mod(r, n, 10, 0.3, 2) + rec.bed('falls', n, 3, 1) + 0.6 * rec.bed('flow', n, 0, 3)
    for i in range(14):
        d.mix(y, rec.hit(f'splash{i % 4 + 1}', 1, 0.5, 0.12), i * 0.23 + r.uniform(0, 0.1), r.uniform(1.5, 2.5), True)
    return d.eq(y, [(100, -20), (300, 0), (3000, 0), (7000, -10), (14000, -30)], True)


# ------------------------------------------------------------------ rails and walls
def _rail(r, n, loop=True):
    g = grind(r, n, 700, 4000, 0.06, loop)
    sing = d.un(sum(d.res(d.white(r, n), f, 40, loop) * a for f, a in [(1240, 1), (1870, .7), (2730, .5)]))
    br = rec.cloud(r, 'brush', n, 0.2, 3, -4, 1, loop)
    return d.un(g + 0.25 * sing * mod(r, n, 3, 0.5) + 0.5 * br)


@cue('rail.loop', gain=-9, pri=65, **LOOP)
def rail_loop(r, v):
    n = N(3.2)
    y = _rail(r, n) + 0.4 * ly.road(r, n, 300, 1, 0.3)
    y = y + 0.2 * d.un(ly.sparks(r, n, 300, lo=2500, hi=8000))
    for i in range(6):  # rail joints
        d.mix(y, rec.hit(f'brake{i % 2 + 1}', -5, 0.2, 0.03), i * 3.2 / 6 + 0.1, 3.0, True)
    return d.lp(y, 8000, 2, True)


@cue('rail.on', gain=-6, pri=70, **ONE)
def rail_on(r, v):
    y = d.buf(0.8)
    d.mix(y, rec.hit('anvil1', -7, 0.7, 0.12), 0, 0.8)
    d.mix(y, rec.hit('brake1', -4, 0.6, 0.1), 0.005, 0.7)
    d.mix(y, rec.hit('tom2', 0, 0.3, 0.05), 0, 0.7)
    n = N(0.6)
    d.mix(y, _rail(r, n, False) * d.dec(n, 0.2, 0.02), 0.02, 0.25)
    return d.room(y, 0.15)


@cue('rail.off', gain=-8, pri=60, **ONE)
def rail_off(r, v):
    y = d.buf(0.6)
    n = N(0.3)
    d.mix(y, _rail(r, n, False) * d.dec(n, 0.07, 0.005), 0, 0.3)
    d.mix(y, rec.hit('brake2', -2, 0.4, 0.07), 0, 0.6)
    d.mix(y, ly.whoosh(r, 0.4, 600, 1800, 1200, 0.3), 0.02, 0.25)
    return d.room(y, 0.12)


def _wallbed(r, n, loop=True):
    return d.un(ly.road(r, n, 600, 1, 0.35) + 0.7 * rec.cloud(r, 'cobble', n, 0.25, 3, -2, 1, loop)
                + 0.3 * grind(r, n, 300, 1500, 0.01, loop))


@cue('wallride.loop', gain=-7, pri=60, **LOOP)
def wallride_loop(r, v):
    n = N(3.2)
    y = _wallbed(r, n) * (0.85 + 0.15 * d.lfo(n, 40))
    for i in range(8):  # panel seams
        d.mix(y, rec.hit('tom1', -3, 0.15, 0.03), i * 0.4 + 0.05, 2.5, True)
    return y + 0.25 * ly.squeal(r, n, 900, 0.05, 0.015, 1.3)


@cue('wallride.on', gain=-7, pri=65, **ONE)
def wallride_on(r, v):
    y = d.buf(0.7)
    d.mix(y, rec.hit('tom1', -1, 0.3, 0.06), 0, 0.9)
    d.mix(y, rec.hit('tom2', 1, 0.3, 0.05), 0.05, 0.7)
    d.mix(y, ly.chassis(r, 1, 0.04, 220), 0, 0.5)
    n = N(0.5)
    d.mix(y, _wallbed(r, n, False) * d.dec(n, 0.15, 0.01), 0.01, 0.3)
    d.mix(y, ly.squeal(r, n, 1100, 0.03, 0.014, 0, False) * d.dec(n, 0.1, 0.01), 0.01, 0.2)
    return d.room(y, 0.15)


@cue('wallride.off', gain=-8, pri=60, **ONE)
def wallride_off(r, v):
    y = d.buf(0.6)
    d.mix(y, rec.hit('tom2', 1, 0.25, 0.05), 0, 1.0)
    d.mix(y, ly.rubber_hit(r, 170, 0.035), 0, 0.8)
    d.mix(y, ly.creak(r, 0.12, 400, 650), 0.01, 0.3)
    d.mix(y, ly.whoosh(r, 0.5, 500, 1600, 1000, 0.3), 0, 0.2)
    return d.room(y, 0.12)


# ------------------------------------------------------------------ gliding
def _flutter(r, n, rate, loop=True):
    """Sailcloth flapping: irregular soft slaps."""
    k = int(rate * n / d.SR)
    pos = (np.arange(k) + r.uniform(-0.45, 0.45, k)) * n / k
    a = r.uniform(0.4, 1, k)
    ir = d.burst(r, 0.12, 0.025, 300, 2500, 0.015)
    return d.un(d.conv(d.place(n, np.abs(pos), a, loop), ir, loop)[:n])


@cue('glide.open', gain=-6, pri=70, **ONE)
def glide_open(r, v):
    y = d.buf(0.9)
    d.mix(y, ly.latch(r, 1000), 0, 0.5)
    d.mix(y, ly.whoosh(r, 0.3, 500, 2500, 1500, 0.7), 0, 0.3)
    n = N(0.25)
    d.mix(y, _flutter(r, n, 30, False) * np.hanning(n), 0.02, 0.2)
    # the sail fills
    d.mix(y, d.thump(r, 180, 100, 0.06, harm=0.6), 0.22, 0.7)
    d.mix(y, d.burst(r, 0.4, 0.06, 250, 3500, 0.006), 0.22, 0.5)
    d.mix(y, rec.hit('tom1', 2, 0.25, 0.04), 0.22, 0.5)
    d.mix(y, ly.latch(r, 1300), 0.25, 0.4)
    return d.room(y, 0.1)


@cue('glide.loop', gain=-10, pri=60, **LOOP)
def glide_loop(r, v):
    n = N(4.8)
    y = ly.air(r, n, 700, 0.3, 0.9, 0.4)
    fl = _flutter(r, n, 16) * np.clip(0.6 + 0.5 * d.wobble(r, n, 2), 0.1, 2)
    line = d.un(d.sweep_noise(r, n, 620 * (1 + 0.06 * d.wobble(r, n, 1)), 0.08, True)) * mod(r, n, 1.5, 0.5)
    return y + 0.15 * fl + 0.15 * line


@cue('glide.close', gain=-8, pri=60, **ONE)
def glide_close(r, v):
    y = d.buf(0.6)
    n = N(0.3)
    d.mix(y, _flutter(r, n, 35, False) * d.dec(n, 0.1, 0.01), 0, 0.3)
    d.mix(y, ly.whoosh(r, 0.3, 2000, 1200, 500, 0.3), 0, 0.3)
    d.mix(y, rec.hit('belt', -3, 0.25, 0.05), 0.22, 0.6)
    d.mix(y, ly.latch(r, 900), 0.22, 0.6)
    d.mix(y, d.thump(r, 220, 140, 0.03, harm=0.5), 0.22, 0.5)
    return d.room(y, 0.1)


# ------------------------------------------------------------------ rescue tug
def _toot(semis, dur):
    """One blast cut from a recorded ship horn, raised to tug size."""
    n = N(dur)
    x = d.un(d.fit(rec.hit('horn', semis, dur), n))
    return x * d.env(n, [(0, 0), (0.03, 1), (dur - 0.07, 0.9), (dur, 0)])


@cue('rescue.horn', gain=-5, pri=85, maxVoices=2, range=80, duck=2, reverb=0.2)
def horn(r, v):
    y = d.buf(0.8)
    d.mix(y, _toot(12, 0.22), 0)
    d.mix(y, _toot(15, 0.45), 0.28)
    return d.room(d.lp(y, 6000), 0.15)


@cue('rescue.rotor', gain=-9, pri=70, loop=True, maxVoices=2, range=60)
def rotor(r, v):
    """Four ducted rotors, slightly apart in speed so they beat against each other."""
    n = N(3.2)
    y = np.zeros(n)
    wash = d.noise(r, n, [(80, -30), (300, -3), (900, 0), (3000, -10), (8000, -30)])
    for i, f in enumerate([118, 121.5, 125, 128.5]):
        ph = d.loop_phase(f * (1 + 0.006 * d.wobble(r, n, 2)), n)
        y += sum(np.sin(k * ph + i) / k ** 1.4 for k in range(1, 9)) * 0.5
        y += np.roll(wash, i * 9000) * (0.6 + 0.4 * np.sin(ph)) * 0.5
    y = d.un(y) * (0.85 + 0.15 * d.lfo(n, 64))
    return d.lp(y + 0.6 * rec.bed('vent', n, 2), 5000, 2, True)


def _coil(r, f0, f1, dur):
    n = N(dur)
    ph = d.osc(np.geomspace(f0, f1, n), n)
    return d.un(d.lp(sum(np.sin(k * ph) / k for k in range(1, 10)), 3000))


@cue('rescue.attach', gain=-6, pri=75, maxVoices=2, range=50)
def attach(r, v):
    y = d.buf(0.8)
    n = N(0.12)
    d.mix(y, _coil(r, 80, 200, 0.12) * np.linspace(0, 1, n), 0, 0.15)
    d.mix(y, rec.hit('anvil2', -9, 0.5, 0.07), 0.12, 0.9)
    d.mix(y, rec.hit('clunk', 0, 0.4, 0.08), 0.12, 0.8)
    d.mix(y, d.thump(r, 200, 100, 0.06, harm=0.7), 0.12, 0.8)
    d.mix(y, rec.hit('clasp2', -4, 0.3, 0.05), 0.17, 0.4)
    d.mix(y, _coil(r, 100, 100, 0.5) * d.dec(N(0.5), 0.15, 0.01), 0.12, 0.12)
    return d.room(d.satp(y, 1.3), 0.15)


@cue('rescue.release', gain=-7, pri=70, maxVoices=2, range=50)
def release(r, v):
    y = d.buf(0.7)
    d.mix(y, rec.hit('brake2', -6, 0.4, 0.06), 0, 0.8)
    d.mix(y, rec.hit('mbox', 2, 0.4, 0.08), 0, 0.7)
    d.mix(y, ly.latch(r, 1200), 0.06, 0.5)
    d.mix(y, _coil(r, 220, 60, 0.35) * d.dec(N(0.35), 0.12, 0.005), 0, 0.15)
    d.mix(y, rec.hit('steam', -2, 0.3, 0.07), 0.02, 0.25)
    return d.room(y, 0.15)
