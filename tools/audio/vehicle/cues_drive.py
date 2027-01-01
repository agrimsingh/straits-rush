"""Tyres, surfaces, wind, suspension, drift and boosts."""
import numpy as np

import dsp as d
import layers as ly
import rec
from dsp import N, T
from reg import cue

VAR = dict(pitchVar=0.8, gainVar=1, maxVoices=2, cooldown=0.1)


def mod(r, n, rate, depth, lo=0.0):
    return np.clip(1 + depth * d.wobble(r, n, rate, lo), 0.1, 3)


# ------------------------------------------------------------------ rolling
@cue('drive.tyre', gain=-13, pri=40, loop=True, kbps=80, maxVoices=3, range=50)
def tyre(r, v):
    n = N(6.4)
    road = d.eq(rec.bed('road', n, 1.0), [(100, -10), (300, -2), (900, 2), (3000, 0), (8000, -10)], True)
    cav = d.noise(r, n, [(60, -30), (150, -6), (240, 0), (420, -12), (900, -45)])
    # tread grain and the odd patch in the surface
    grain = rec.cloud(r, 'cobble', n, 0.3, 3, 0, 1)
    y = d.un(road) + 0.45 * ly.road(r, n, 700, 0.9, 0.2) + 0.35 * cav + 0.3 * grain
    for at in (1.3, 4.1, 4.25):
        d.mix(y, d.pk(d.lp(rec.hit('tom1', -5, 0.25, 0.05), 900)), at, 2.5, True)
    return d.lp(y, 6000, 2, True)


@cue('drive.skid', gain=-8, pri=55, loop=True, maxVoices=3, range=70, reverb=0.1)
def skid(r, v):
    n = N(3.2)
    y = ly.squeal(r, n, 1180) + 0.55 * rec.bed('road', n, 2) + 0.3 * ly.road(r, n, 1000, 1.0, 0.35)
    return d.room(d.lp(d.hp(y, 200, 2, True), 6000, 2, True), 0.15, loop=True)


@cue('drive.kerb', gain=-10, pri=50, loop=True, kbps=80, maxVoices=2, range=50)
def kerb(r, v):
    n = N(2.0)
    k = 56  # 28 ribs a second
    pos = (np.arange(k) + r.uniform(-0.04, 0.04, k)) * n / k
    tr = d.place(n, pos, r.uniform(0.75, 1.1, k), True)
    ir = d.fit(d.thump(r, 190, 110, 0.018, harm=0.6), N(0.1)) + 0.5 * d.fit(rec.hit('tom1', 2, 0.1, 0.02), N(0.1))
    ir2 = d.modal(r, 0.06, d.plate(r, 300, 2000, 12, 0.012, 0.005))
    y = d.un(d.conv(tr, ir, True)) + 0.5 * d.un(d.conv(tr, ir2, True))
    y = y + 0.4 * rec.bed('cobble', n) * (0.6 + 0.4 * d.lfo(n, k))
    return d.peak(y, 300, 1, -2, True)


def _thuds(r, n, rate, f=90):
    k = r.poisson(rate * n / d.SR)
    ir = d.fit(rec.hit('tom2', -7, 0.2, 0.04), N(0.2)) + 0.5 * d.fit(d.thump(r, f * 1.5, f, 0.03), N(0.2))
    return d.un(d.conv(d.place(n, r.uniform(0, n, k), r.uniform(0.3, 1, k), True), d.lp(ir, 1200), True))


@cue('drive.grass', gain=-10, pri=50, loop=True, kbps=80, maxVoices=2, range=40)
def grass(r, v):
    n = N(4.0)
    swish = d.noise(r, n, [(300, -40), (900, -8), (2200, 0), (5000, -6), (10000, -30)]) * mod(r, n, 14, 0.5, 2)
    leaves = rec.cloud(r, 'forest', n, 0.2, 4, 2, 2)
    y = 1.0 * swish + 0.6 * d.sat(leaves, 1.5) + 0.6 * _thuds(r, n, 14) + 0.5 * ly.road(r, n, 350, 1, 0.4)
    return d.lp(y, 8000, 2, True)


@cue('drive.dirt', gain=-10, pri=50, loop=True, kbps=80, maxVoices=2, range=40)
def dirt(r, v):
    n = N(4.0)
    y = rec.cloud(r, 'gravel', n, 0.25, 4, 0, 2) + 0.6 * rec.cloud(r, 'pebbles', n, 0.2, 3, -2, 2)
    y = y + 0.35 * _thuds(r, n, 25, 100) + 0.6 * ly.road(r, n, 400, 1, 0.4)
    y = d.eq(y, [(40, -15), (100, 0), (4000, 0), (8000, -10), (14000, -30)], True)
    return d.comp(y, 2, 3, rel=0.04, loop=True)


@cue('drive.sand', gain=-10, pri=50, loop=True, kbps=80, maxVoices=2, range=40)
def sand(r, v):
    n = N(4.0)
    hiss = rec.bed('grain', n, -5) * mod(r, n, 5, 0.3)
    y = 0.7 * hiss + 0.8 * rec.bed('ocean', n, -2) + 0.7 * ly.road(r, n, 300, 1, 0.35) * mod(r, n, 6, 0.4)
    return d.eq(y, [(60, -10), (200, 0), (3000, 0), (7000, -10), (14000, -30)], True)


@cue('drive.wind', gain=-12, pri=40, loop=True, kbps=80, maxVoices=1)
def wind(r, v):
    n = N(4.8)
    y = ly.air(r, n, 560, 0.35, 0.9, 0.3)
    c = 900 * (1 + 0.12 * d.wobble(r, n, 1.2))
    edge = d.un(d.sweep_noise(r, n, c, 0.18, True)) * np.clip(0.6 + 0.5 * d.wobble(r, n, 1.5), 0, 2)
    airy = d.noise(r, n, [(1500, -40), (3500, 0), (7000, -6), (12000, -30)]) * mod(r, n, 2, 0.5)
    return d.hp(y + 0.18 * edge + 0.22 * airy, 60, 2, True)


@cue('drive.boostwind', gain=-13, pri=45, loop=True, kbps=80, maxVoices=1)
def boostwind(r, v):
    n = N(3.2)
    y = ly.air(r, n, 1100, 0.3, 0.9, 0.2) * mod(r, n, 25, 0.2, 6)
    edge = d.un(d.sweep_noise(r, n, 1800 * (1 + 0.1 * d.wobble(r, n, 2)), 0.25, True))
    return d.hp(y + 0.3 * edge + 0.4 * rec.bed('jet', n, 3), 200, 2, True)


def _pop(r, s=1.0):
    """Afterfire in the exhaust: a pressure crack ringing briefly in the pipe."""
    n = N(0.2)
    x = d.burst(r, 0.2, 0.009 * s, 200, 6000, 0.0003)
    ir = np.zeros(N(0.03))
    for i in range(6):
        ir[N(i * 0.0027)] = (-0.55) ** i
    y = d.conv(x, ir)[:n] + 0.8 * d.fit(d.thump(r, 260, 120, 0.015 * s, harm=0.6), n)
    return d.pk(d.satp(y, 2.5))


@cue('drive.overrun', gain=-11, pri=40, var=2, pitchVar=1.5, gainVar=2, maxVoices=1, cooldown=1.5, range=50)
def overrun(r, v):
    y = d.buf(1.1)
    t = 0.02
    for i in range(6 + v * 2):
        d.mix(y, _pop(r, r.uniform(0.7, 1.3)), t, (1 - t) * r.uniform(0.5, 1))
        t += r.uniform(0.05, 0.16) * (1 + t)
        if t > 0.9:
            break
    return d.room(d.lp(y, 5000), 0.15)


@cue('drive.shift', gain=-14, pri=35, var=2, pitchVar=1, gainVar=1, maxVoices=1, cooldown=0.5)
def shift(r, v):
    y = d.buf(0.25)
    d.mix(y, rec.hit('clasp1' if v else 'clunk', 3 + v, 0.12, 0.03), 0, 0.6)
    d.mix(y, ly.latch(r, 900 + 200 * v), 0, 0.5)
    d.mix(y, d.thump(r, 240, 150, 0.025, harm=0.6), 0.01, 0.6)
    d.mix(y, rec.hit('steam', -4, 0.18, 0.05), 0.01, 0.25)
    return y


# ------------------------------------------------------------------ suspension
@cue('drive.hop', gain=-10, pri=55, var=3, range=40, **VAR)
def hop(r, v):
    y = d.buf(0.45)
    k = r.uniform(0.92, 1.08)
    d.mix(y, d.fade(ly.chassis(r, 0.8, 0.025, 190 * k)), 0.0, 0.7)           # suspension tops out
    d.mix(y, rec.hit(f'tom{v % 2 + 1}', 2 - v, 0.2, 0.04), 0, 0.9)
    d.mix(y, ly.rubber_hit(r, 180 * k, 0.025), 0, 0.6)
    d.mix(y, ly.creak(r, 0.12, 380 * k, 620 * k), 0.01, 0.3)
    d.mix(y, ly.whoosh(r, 0.3, 500, 1400, 1800, 0.25), 0, 0.15)
    d.mix(y, d.pk(d.rattle(r, 0.25, 10, (600, 2500), 0.008, 0.14, 0.08)), 0.02, 0.3)
    return d.room(y, 0.1)


@cue('drive.hopland', gain=-9, pri=50, var=2, range=40, **VAR)
def hopland(r, v):
    y = d.buf(0.45)
    k = r.uniform(0.92, 1.08)
    d.mix(y, ly.rubber_hit(r, 200 * k, 0.03), 0, 1.0)
    d.mix(y, rec.hit(f'tom{v + 1}', -1, 0.25, 0.05), 0, 1.0)
    d.mix(y, ly.chassis(r, 0.7, 0.025, 260 * k), 0.003, 0.5)
    d.mix(y, ly.creak(r, 0.14, 600 * k, 400 * k), 0.03, 0.35)
    n = N(0.25)
    d.mix(y, ly.scrub(r, n, 600, 4000, 1200, False) * d.dec(n, 0.05, 0.005), 0.005, 0.15)
    return d.room(y, 0.08)


def _land(r, v, hard=1.0):
    y = d.buf(1.2 * hard + 0.2)
    k = r.uniform(0.93, 1.07)
    d.mix(y, rec.hit('bdrum', 2, 0.6, 0.1 * hard), 0, 1.0)
    d.mix(y, d.thump(r, 130 * k, 70 * k, 0.07 * hard, harm=0.6), 0, 0.7)
    d.mix(y, ly.rubber_hit(r, 190 * k, 0.05), 0, 0.8)
    d.mix(y, rec.hit(f'tom{v % 2 + 1}', -2, 0.4, 0.07), 0, 0.8)
    d.mix(y, rec.hit(f'tom{(v + 1) % 2 + 1}', 0, 0.3, 0.06), r.uniform(0.04, 0.07), 0.6)  # second axle
    d.mix(y, ly.chassis(r, hard, 0.05 * hard, 240 * k), 0.004, 0.7)
    d.mix(y, rec.hit(f'cage{v % 2 + 1}', -3, 0.7, 0.15 * hard), 0.01, 0.45 * hard)
    d.mix(y, d.pk(d.rattle(r, 0.9, int(30 * hard), (500, 3500), 0.012, 0.6 * hard, 0.3 * hard)), 0.03, 0.5)
    d.mix(y, ly.creak(r, 0.22, 520 * k, 330 * k), 0.08, 0.25)
    d.mix(y, rec.hit('tom2', 1, 0.25, 0.05), 0.3, 0.5)  # settle
    d.mix(y, ly.chassis(r, 0.8, 0.03, 260 * k), 0.3, 0.3)
    n = N(0.5)
    d.mix(y, ly.scrub(r, n, 400, 3500, 1000, False) * d.dec(n, 0.1, 0.01), 0.01, 0.2)
    if hard > 1:
        d.mix(y, rec.hit('thump', 0, 0.8, 0.2), 0, 0.8)
        d.mix(y, rec.hit('clonk', -2, 1.0, 0.3), 0.03, 0.5)
        d.mix(y, d.thump(r, 110, 55, 0.12, harm=0.6), 0, 0.6)
    return d.room(d.satp(d.peak(y, 140, 1.2, -3), 1.5), 0.14)


@cue('drive.land', gain=-5, pri=65, var=3, pitchVar=0.7, gainVar=1, maxVoices=2, cooldown=0.15, range=60, reverb=0.1)
def land(r, v):
    return _land(r, v, 1.0)


@cue('drive.land.hard', gain=-3.5, pri=75, pitchVar=0.7, maxVoices=2, cooldown=0.3, range=70, duck=2, reverb=0.12)
def land_hard(r, v):
    return _land(r, 1, 1.5)


@cue('drive.takeoff', gain=-8, pri=60, pitchVar=0.7, maxVoices=2, cooldown=0.3, range=50)
def takeoff(r, v):
    y = d.buf(0.8)
    d.mix(y, rec.hit('tom1', 0, 0.25, 0.05), 0, 1.0)
    d.mix(y, ly.rubber_hit(r, 150, 0.04), 0, 0.8)
    d.mix(y, ly.chassis(r, 1, 0.04, 200), 0, 0.6)
    d.mix(y, ly.creak(r, 0.15, 350, 650), 0.02, 0.3)
    d.mix(y, ly.whoosh(r, 0.75, 300, 1500, 900, 0.35, 0.9), 0, 0.22)
    d.mix(y, d.pk(d.rattle(r, 0.4, 12, (600, 3000), 0.01, 0.25, 0.12)), 0.03, 0.3)
    return d.room(y, 0.12)


@cue('drive.trick', gain=-7, pri=70, maxVoices=2, cooldown=0.4, range=40, keyRoot=60)
def trick(r, v):
    y = d.buf(0.7)
    d.mix(y, ly.whoosh(r, 0.5, 500, 2600, 1200, 0.4, 0.6), 0, 0.45)
    d.mix(y, ly.whoosh(r, 0.35, 900, 3200, 1500, 0.5, 0.5), 0.15, 0.3)
    d.mix(y, ly.latch(r, 1400), 0, 0.4)
    d.mix(y, rec.note('chime', 86, 0.5, 0.12), 0.08, 0.45)
    d.mix(y, rec.note('chime', 91, 0.5, 0.15), 0.16, 0.45)
    return d.room(y, 0.15)


# ------------------------------------------------------------------ drift
@cue('drift.start', gain=-8, pri=60, var=2, range=40, **VAR)
def drift_start(r, v):
    n = N(0.4)
    f = d.env(n, [(0, 1250 + 80 * v), (0.4, 1000)])
    y = ly.squeal(r, n, 0, 0.03, 0.012, 0, False, f) + 0.6 * ly.scrub(r, n, 400, 3500, 1200, False)
    return d.room(y * d.env(n, [(0, 0), (0.03, 1), (0.15, 0.8), (0.4, 0)], 1.3), 0.1)


@cue('drift.loop', gain=-7.5, pri=65, loop=True, maxVoices=4, range=60, reverb=0.08)
def drift_loop(r, v):
    n = N(3.2)
    # rear tyres sliding: a little lower, with more scrub than a braking skid
    y = ly.squeal(r, n, 1020, 0.07, 0.014, 0.7) + 0.35 * ly.squeal(r, n, 1240, 0.05, 0.014, 1.2)
    y = y + 0.7 * rec.bed('road', n, 0, 3) + 0.4 * ly.road(r, n, 800, 1.0, 0.4)
    return d.room(d.lp(d.hp(y, 150, 2, True), 5500, 2, True), 0.12, loop=True)


# Each tier's chime and charge share their notes. Degrees 1, 2 and 5 fit every track mode.
TIERS = {1: [79], 2: [79, 84], 3: [84, 86, 91]}
CHARGE = {1: [91], 2: [91, 96], 3: [91, 96, 98]}  # G6; G6 C7; G6 C7 D7


def _tick(r, m, tau=0.05):
    f = d.midi(m)
    y = d.modal(r, tau * 6, [(f, tau, 1), (f * 2, tau * 0.5, 0.35), (f * 1.5, tau * 0.4, 0.15)])
    return d.pk(y + d.fit(d.nb(r, 1.0, 1500, 5000) * 0.5, len(y)))


def _charge(r, lvl):
    """Identity sits at 1.5-3.5 kHz: sparse ticks, then steady crackle, then the arc buzz."""
    n = N(3.2)
    notes = CHARGE[lvl]
    y = np.zeros(n)
    if lvl == 1:
        for i in range(16):  # five a second, loosely spaced
            at = i * 0.2 + r.uniform(-0.03, 0.03)
            d.mix(y, _tick(r, notes[0], 0.04), at % 3.2, r.uniform(0.6, 1), True)
            if i % 4 == 1:
                d.mix(y, _tick(r, notes[0], 0.025), (at + 0.07) % 3.2, 0.5, True)
        y = d.un(y) + 0.2 * d.un(ly.hum(r, n, d.midi(notes[0]), 2))
        y = y + 0.2 * d.un(d.bp(rec.bed('crackle', n), 1500, 5000, 2, True))
    elif lvl == 2:
        for i in range(40):  # 12.5 a second, alternating
            d.mix(y, _tick(r, notes[i % 2], 0.035), (i * 0.08 + r.uniform(-0.012, 0.012)) % 3.2, r.uniform(0.5, 1), True)
        cr = d.un(d.bp(rec.bed('fry', n) + rec.bed('crackle', n, 0, 2), 1500, 4500, 2, True))
        tone = d.un(sum(ly.hum(r, n, d.midi(m), 2) for m in notes))
        y = d.un(y) + 0.6 * cr + 0.4 * tone
    else:
        # pulsing arc under the bumper: rough buzz with about six swells a second
        swell = 0.65 + 0.35 * d.lfo(n, 18)
        ph = d.loop_phase(np.full(n, d.midi(48)), n)
        arc = d.bp(d.white(r, n), 500, 4500, 2, True) * (1.6 + np.sin(ph) + 0.6 * np.sin(2 * ph))
        pos = np.nonzero(np.diff(np.floor(ph / (2 * np.pi))) > 0)[0].astype(float)
        buzz = d.conv(d.place(n, pos, r.uniform(0.6, 1.2, len(pos)), True), d.modal(r, 0.05, d.plate(r, 250, 3000, 16, 0.01, 0.004)), True)
        chord = d.un(sum(ly.hum(r, n, d.midi(m), 2) for m in notes))
        for i in range(48):
            d.mix(y, _tick(r, notes[i % 3], 0.03), i * 3.2 / 48, 1, True)
        y = (0.8 * d.un(d.un(arc) + d.un(buzz)) + 0.9 * chord + 0.5 * d.un(y)) * swell
        y = y + 0.3 * d.un(d.bp(rec.bed('fry', n, 2), 1500, 4500, 2, True))
    return d.comp(d.room(y, 0.1, loop=True), 4, 2.5, rel=0.03, loop=True)


def _tier(r, lvl):
    y = d.buf([1.1, 1.3, 1.8][lvl - 1])
    n = N(0.3)
    d.mix(y, d.un(d.bp(d.white(r, n), 1500, 6000)) * d.dec(n, 0.05, 0.004) * 0.06 * lvl)
    gap, tau, bright = [(0, 0.28, 0.8), (0.11, 0.32, 1.0), (0.1, 0.55, 1.2)][lvl - 1]
    for i, m in enumerate(TIERS[lvl]):
        last = i == lvl - 1
        d.mix(y, ly.bar(r, d.midi(m), 1.5 if lvl == 3 else 1.1, tau if last else tau * 0.8, bright), 0.005 + i * gap, 1.0 if last else 0.85)
    if lvl == 3:
        d.mix(y, rec.note('vib', 72, 1.4, 0.5), 0.205, 0.45)
        d.mix(y, rec.note('vib', 79, 1.4, 0.5), 0.205, 0.35)
        d.mix(y, d.thump(r, 200, d.midi(43), 0.16, glide=0.04, harm=0.9), 0, 0.9)
        d.mix(y, d.hp(rec.hit('bdrum', 5, 0.6, 0.15), 60), 0, 0.7)
        d.mix(y, d.satp(d.thump(r, 320, 160, 0.08, harm=0.8), 2), 0, 0.4)
        d.mix(y, ly.whoosh(r, 0.7, 1200, 4500, 3000, 0.3, 0.6), 0, 0.1)
    return d.room(d.lp(y, 9000), [0.18, 0.22, 0.28][lvl - 1])


for _l in (1, 2, 3):
    cue(f'drift.charge.{_l}', gain=[-13, -11.5, -10][_l - 1], pri=70, loop=True, keyRoot=60, maxVoices=2, reverb=0.1)(
        lambda r, v, l=_l: _charge(r, l))
    cue(f'drift.tier.{_l}', gain=[-7, -5.5, -4][_l - 1], pri=85, keyRoot=60, maxVoices=2, reverb=0.1)(
        lambda r, v, l=_l: _tier(r, l))


# ------------------------------------------------------------------ boosts
def boost(r, dur, power=1.0, push=1.0, rush=1.0, burn=1.0, tone=1.0):
    """Air and exhaust only; the runtime lifts the live engine. Firm ignition, body held to the end."""
    total = dur + 0.35
    n = N(total)
    e = d.env(n, [(0, 0), (0.035, 1), (0.15, 0.88), (dur * 0.85, 0.78), (dur, 0.55), (total, 0)], 1.2)
    fc = d.env(n, [(0, 2500), (0.06, 3500 + 1500 * power), (dur * 0.8, 2800 + 1000 * power), (total, 700)]) * tone
    roar = d.un(d.hp(ly.jet(r, n, fc), 220))
    flame = d.un(d.hp(rec.cloud(r, 'fire', n, 0.3, 3, 5, 1.5, False), 250))
    jet = d.un(d.hp(rec.cloud(r, 'jet', n, 0.35, 3, 2, 1, False), 250))
    y = (0.1 * roar + 0.08 * flame + 0.2 * jet) * e * burn
    wc = d.env(n, [(0, 450), (min(0.3, dur * 0.45), 1300 + 600 * power), (dur * 0.85, 1000 + 500 * power), (total, 500)]) * tone
    w = d.un(d.sweep_noise(r, n, wc, 0.55)) * mod(r, n, 20, 0.15, 5)
    w2 = d.un(d.sweep_noise(r, n, wc * 0.45, 0.5))
    y = y + (0.5 * w + 0.3 * w2) * e * rush
    # ignition
    d.mix(y, d.fade(d.thump(r, 200, 90, 0.06 + 0.03 * power, glide=0.04, harm=0.7), 0.008), 0, 0.45 * push)
    d.mix(y, d.burst(r, 0.3, 0.06, 400, 4000, 0.015), 0, 0.2 * push)
    d.mix(y, d.fade(rec.hit('steam', -5, 0.4, 0.12), 0.01), 0, 0.35 * push)
    return d.room(d.satp(d.lp(y, 10000), 1.3), 0.1)


B = dict(pri=80, maxVoices=2, range=70, reverb=0.1)
cue('boost.drift.1', gain=-5, var=2, **B)(lambda r, v: boost(r, 0.62, 0.9, 1.2))
cue('boost.drift.2', gain=-4.5, duck=1.5, **B)(lambda r, v: boost(r, 1.65, 1.05))


@cue('boost.drift.3', gain=-4, duck=2.5, **B)
def boost3(r, v):
    y = boost(r, 2.6, 1.3, 1.3, 1.2, 1.15)
    d.mix(y, d.thump(r, 180, 70, 0.12, harm=0.7), 0.1, 0.8)
    d.mix(y, d.burst(r, 0.3, 0.06, 300, 4000, 0.015), 0.1, 0.3)
    return d.satp(y, 1.2)


@cue('boost.pad', gain=-4, duck=2, keyRoot=60, **B)
def boost_pad(r, v):
    """Surge Strip: tyres drum over the light slats, a rising charge, then the push."""
    y = boost(r, 1.0, 1.1, 0.8, 1.3, 0.8)
    t = 0.0
    for i in range(7):
        k = d.modal(r, 0.1, [(400 + i * 50, 0.015, 1), (900 + i * 90, 0.01, .6), (1700 + i * 120, 0.006, .4)])
        d.mix(y, k, t, 0.8 * (1 - i / 10))
        t += 0.045 * 0.88 ** i
    n = N(0.9)
    tt = T(n)
    f = d.midi(72) * (1 + 1.0 * (1 - np.exp(-tt / 0.12)))
    ph = d.osc(f * (1 + 0.004 * d.wobble(r, n, 20)), n)
    tone = sum(np.sin(k * ph + k) / k ** 1.5 for k in range(1, 6)) * (1 + 0.3 * np.sin(2 * np.pi * 28 * tt))
    d.mix(y, d.lp(d.un(tone), 4000) * d.env(n, [(0, 0), (0.05, 1), (0.35, 0.6), (0.9, 0)], 1.3), 0, 0.35)
    d.mix(y, ly.bar(r, d.midi(84), 0.9, 0.25, 1.0), 0.12, 0.8)
    d.mix(y, ly.bar(r, d.midi(91), 0.8, 0.2, 0.8), 0.18, 0.6)
    return y


@cue('boost.item', gain=-4, duck=2, **B)
def boost_item(r, v):
    """A pressurised charge venting: valve snap, then a hotter, brighter jet."""
    y = boost(r, 1.5, 1.25, 1.2, 1.1, 1.2, 1.2)
    n = N(1.6)
    d.mix(y, rec.cloud(r, 'vapor', n, 0.3, 3, -4, 1, False) * d.env(n, [(0, 1), (0.4, 0.5), (1.3, 0.4), (1.6, 0)]), 0, 0.2)
    d.mix(y, ly.latch(r, 1500), 0, 0.8)
    return y


@cue('boost.trick', gain=-5.5, keyRoot=60, **B)
def boost_trick(r, v):
    y = boost(r, 0.6, 0.9, 1.0, 1.3, 0.8, 1.15)
    d.mix(y, rec.note('chime', 91, 0.6, 0.15), 0.02, 0.6)
    return y


@cue('boost.launch', gain=-4.5, duck=1.5, **B)
def boost_launch(r, v):
    """Jump Start: tyres bite and chirp as the kart leaves the line."""
    y = boost(r, 1.1, 1.1, 1.3)
    n = N(0.6)
    s = ly.squeal(r, n, 0, 0.03, 0.014, 0, False, d.env(n, [(0, 1000), (0.6, 1300)]))
    d.mix(y, s * d.env(n, [(0, 0), (0.03, 1), (0.3, 0.7), (0.6, 0)]), 0, 0.4)
    d.mix(y, _pop(r, 1.5), 0, 0.6)
    return y


@cue('boost.draft', gain=-6, **B)
def boost_draft(r, v):
    y = boost(r, 1.0, 0.9, 0.4, 1.6, 0.35, 0.9)
    d.mix(y, ly.whoosh(r, 0.8, 400, 2200, 1000, 0.3, 0.5), 0, 0.5)
    return y


cue('boost.small', gain=-9, pri=60, var=2, maxVoices=2, pitchVar=0.7, reverb=0.1)(lambda r, v: boost(r, 0.3, 0.7, 0.6, 1.3, 0.6, 1.2))


@cue('boost.end', gain=-11, pri=50, maxVoices=1, pitchVar=0.7, cooldown=0.3)
def boost_end(r, v):
    n = N(0.5)
    y = d.un(d.sweep_noise(r, n, d.env(n, [(0, 2200), (0.5, 500)]), 0.7)) * d.dec(n, 0.13, 0.02)
    d.mix(y, rec.hit('steam', -5, 0.4, 0.1), 0, 1.5)
    return y


@cue('boost.loop', gain=-14, pri=55, loop=True, kbps=80, maxVoices=1, reverb=0.05)
def boost_loop(r, v):
    n = N(3.2)
    y = d.un(d.hp(ly.jet(r, n, None, loop=True), 250, 2, True)) + 0.7 * rec.cloud(r, 'fire', n, 0.3, 3, 5, 1.5)
    y = y + 0.5 * rec.bed('jet', n, 0, 3)
    return d.eq(y, [(100, -20), (300, -3), (800, 0), (2500, 0), (6000, -8), (12000, -25)], True)


@cue('launch.stall', gain=-5, pri=80, maxVoices=2, range=50, duck=1.5)
def stall(r, v):
    """Flooded engine: a cough, a few failing chugs and a dying wheeze."""
    y = d.buf(1.5)
    d.mix(y, _pop(r, 2.0), 0, 0.8)
    d.mix(y, rec.hit('eng_jawa', 0, 0.3, 0.1, at=1.0), 0, 0.8)
    t = 0.12
    for i in range(9):
        g = (1 - i / 10) * r.uniform(0.6, 1)
        chug = rec.hit('eng_lift', 4 - i, 0.16, 0.06, at=r.uniform(0, 5))
        d.mix(y, d.fade(chug, 0.01), t, 1.0 * g)
        d.mix(y, _pop(r, 1.6), t, 0.35 * g)
        d.mix(y, d.burst(r, 0.15, 0.03, 250, 2500, 0.005), t, 0.2 * g)
        t += 0.07 * 1.13 ** i
    n = N(1.2)
    d.mix(y, d.un(d.sweep_noise(r, n, d.env(n, [(0, 1500), (1.2, 300)]), 0.8)) * d.dec(n, 0.4, 0.05), 0.1, 0.15)
    return d.room(d.satp(y, 1.5), 0.15)


@cue('draft.start', gain=-13, pri=55, maxVoices=1, cooldown=5)
def draft_start(r, v):
    return ly.whoosh(r, 0.8, 300, 1400, 900, 0.55, 0.5) + 0.5 * ly.whoosh(r, 0.8, 600, 2400, 1500, 0.6, 0.4)


@cue('draft.loop', gain=-13, pri=50, loop=True, kbps=80, maxVoices=1)
def draft_loop(r, v):
    """Hollow, fluttering pocket of air behind another kart."""
    n = N(3.2)
    c = 800 * (1 + 0.15 * d.wobble(r, n, 2))
    y = d.un(d.sweep_noise(r, n, c, 0.3, True)) + 0.5 * d.un(d.sweep_noise(r, n, c * 1.9, 0.3, True))
    return y * (0.75 + 0.25 * d.lfo(n, 22)) + 0.4 * ly.air(r, n, 600, 0.3)
