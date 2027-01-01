"""Kopi Dabao, Takraw Ball, Chaser Kite, Durian Drop, Sky Toll."""
import numpy as np

import samples as sm
import syn as s
from reg import cue
from signals import alarm
from syn import Mix, hz, j, u

LOOP = dict(loop=True, pri=55, range=70, maxVoices=3)
HIT = dict(n=2, gain=-4, pri=80, pitchVar=0.6, reverb=0.12, range=90, maxVoices=3, low=80)
WARN = dict(gain=-3, pri=92, duck=3, cooldown=1.0, maxVoices=1, verb=0.06, reverb=0.05)


# ---------------- kopi ----------------
def slurp(d=0.4, v=0):
    """Air and liquid drawn up a straw: recorded suction gurgle, gently bent upward."""
    g = s.fit(sm.fol(['slurp2', 'slurp1'][v], d + 0.1), s.N(d + 0.1))
    g = s.fit(s.warp(g, np.linspace(0.95, 1.2, s.N(d))), s.N(d))
    return s.att(g * s.fenv(d, [(0, 0.5), (0.15, 1), (0.8, 1), (1, 0)]), 0.01, 0.03)


def surge(d, f0, f1):
    """Rushing air with a breathy turbo whistle; the live engine carries the rev."""
    mx = Mix(d)
    one = np.ones(s.N(d))
    mx.add(s.air(d, f0, f1, one, 1.0, 0.7, 0.4), 0, 1)
    mx.add(s.grain_field(d, 500, s.kbank(8, f0, f1 * 2.5, 0.002, 0.006, 0.9), 2), 0, 0.35)
    mx.add(s.whistle(s.glide(d, f0 * 2.2, f1 * 1.6, 0.6), 0.9, 0.2), 0, 0.25)
    return mx.x


@cue('kopi_boost.use', n=2, gain=-3.5, pri=75, pitchVar=0.5, range=50, reverb=0.08, note='crinkle, slurp, then a rising surge (1.5 s boost)')
def _(v):
    mx = Mix(1.5)
    d = 0.25
    mx.add(s.fit(s.lp(sm.fol(f'bag{v + 1}', d, [0.4, 0.5][v]), 9000), s.N(d)) * s.fenv(d, [(0, 0.8), (0.5, 1), (1, 0)]), 0, 0.3)
    mx.add(slurp(0.4, v), 0.03, 1.2)
    d2 = 1.15
    mx.add(s.att(surge(d2, 600, 2400) * s.fenv(d2, [(0, 0), (0.2, 1), (0.7, 0.6), (1, 0)])), 0.38, 0.4)
    mx.add(s.lp(sm.fol(f'ice{v + 1}', 0.5), 8000), 0.42, 0.35)
    return mx.x


@cue('kopi_boost.loop', gain=-8, verb=0, **LOOP, note='surge with rattling ice')
def _(v):
    d = 2.0
    mx = Mix(d, True)
    mx.add(s.fnoise(d, s.band(500, 3500, 0.8)) * (0.8 + 0.2 * s.wob(d, 6, True)), 0, 0.35)
    
    sl = s.grain_field(d, 60, s.bbank(8, 400, 1100, 0.6), 1.8, True)
    mx.add(sl, 0, 0.2)
    for i in range(18):
        t = (i + u(-0.45, 0.45)) * d / 18
        if i % 4 == 0:
            mx.add(s.lp(sm.fol(f'ice{1 + (i // 4) % 2}', 0.35, at=u(0, 0.15), semis=u(-2, 2)), 7000), t, 0.7)
        for k in range(int(u(2, 5))):
            mx.add(s.lp(s.ice(u(1600, 3200), u(0.008, 0.018)), 6500), t + k * u(0.015, 0.03), u(0.5, 0.9) * 0.75 ** k)
    return mx.x


@cue('kopi_boost.end', gain=-11, pri=45, pitchVar=0.5, range=40)
def _(v):
    mx = Mix(0.5)
    d = 0.45
    mx.add(s.air(d, 2000, 600, s.arc(d, 0.3)), 0, 0.4)
    mx.add(sm.fol('ice1', 0.5), 0, 1)
    return mx.x


# ---------------- takraw ----------------
def cane(mx, t, count, span, g, lo=900, hi=3000):
    for i in range(count):
        dt = span * (u(0, 1) ** 1.5)
        mx.add(s.wood(u(lo, hi), u(0.006, 0.015), 0.85, grit=0.5), t + dt, g * u(0.4, 1) * (1 - 0.8 * dt / span))


@cue('takraw_ball.use', n=3, gain=-4, pri=72, pitchVar=0.6, range=80, note='hollow woody kick')
def _(v):
    mx = Mix(0.5)
    f = j(420, 0.06)
    mx.add(sm.fol('thud2', 0.3, semis=6 + v, tau=0.06), 0, 0.6)
    mx.add(s.rattan(f, 0.02, 0.7), 0.001, 0.6)
    mx.add(sm.hit('log_hi', v, 14 + v, 0.3, 0.06), 0, 0.9)
    mx.add(sm.hit('block', v, -14, 0.25, 0.05), 0, 0.6)
    mx.add(sm.fol('twig3', 0.15, semis=4 + v, tau=0.05), 0.02, 0.25)
    mx.add(s.burst(0.05, 0.008, 800, 4000), 0, 0.35)
    cane(mx, 0.015, 5, 0.12, 0.3)
    d = 0.4
    mx.add(s.air(d, 1800, 700, s.arc(d, 0.2)), 0.03, 0.25)
    return mx.x


@cue('takraw_ball.loop', gain=-6, **LOOP, note='rolling rattle')
def _(v):
    d = 1.8
    mx = Mix(d, True)
    bank = [sm.hit('block', k, u(-10, -3), 0.12, 0.02) for k in range(4)] + [s.rattan(u(600, 900), 0.01, 0.7) for _ in range(2)]
    turns = 15  # rotational knocks
    for i in range(turns):
        t = i * d / turns + u(-0.03, 0.03)
        mx.add(bank[int(u(0, 6))], t, u(0.5, 1))
        for _ in range(4):
            mx.add(s.wood(u(1000, 2600), 0.008, 0.8), t + u(0, 0.1), u(0.15, 0.4))
    rum = s.fnoise(d, s.band(300, 1800, 1)) * (0.6 + 0.4 * s.psine(turns / d, d))
    mx.add(rum, 0, 0.25)
    mx.add(s.grain_field(d, 400 * (0.6 + 0.4 * s.wob(d, 8, True)), s.kbank(10, 1200, 5000, 0.001, 0.004, 0.8), 1.5, True), 0, 0.5)
    return mx.x


@cue('takraw_ball.bounce', n=3, gain=-6, pri=60, pitchVar=0.8, gainVar=1.5, range=80, cooldown=0.06, reverb=0.15)
def _(v):
    mx = Mix(0.3)
    mx.add(s.rattan(j(620, 0.1), 0.014, 0.9), 0, 0.4)
    mx.add(sm.hit('clave', v, -7, 0.2, 0.03), 0, 0.6)
    mx.add(sm.hit('block', v, -4 + 1.5 * v, 0.25, 0.05), 0, 1.2)
    mx.add(sm.hit('log_hi', v, 18, 0.2, 0.03), 0, 0.4)
    mx.add(s.burst(0.03, 0.004, 1500, 7000), 0, 0.4)
    cane(mx, 0.01, 4, 0.08, 0.3)
    return mx.x


@cue('takraw_ball.hit', **HIT, note='crunchy clack, rattan scatters')
def _(v):
    mx = Mix(1)
    mx.add(sm.fol(f'thud{v + 1}', 0.3, semis=5, tau=0.06), 0, 0.6)
    mx.add(sm.hit('slap', v, -4, 0.3, 0.06), 0, 0.4)
    mx.add(sm.hit('log_hi', v, 12, 0.4, 0.08), 0, 0.7)
    mx.add(sm.fol(f'crack{v + 1}', 0.5, semis=-3), 0.01, 0.9)
    for i in range(3):
        mx.add(sm.hit('block', i + v, u(-9, -3), 0.2, 0.03), i * 0.015, 1 - 0.2 * i)
    d = 0.3
    mx.add(s.crunch(d, s.dec(d, 0.07), 500, 5000, 2500), 0.005, 0.4)
    bank = [sm.hit('block', k, u(-6, 2), 0.12, 0.02) for k in range(4)]
    for _ in range(7):
        f, t = u(700, 2200), u(0.08, 0.4)
        for bt, a in s.bounce_times(t, u(0.1, 0.18), 0.6, 3):
            mx.add(bank[int(f) % 4], bt, 0.6 * a)
    cane(mx, 0.05, 14, 0.7, 0.3)
    return mx.x


@cue('takraw_ball.block', gain=-6, pri=65, pitchVar=0.6, range=70, note='used as a trailing guard')
def _(v):
    mx = Mix(0.5)
    mx.add(sm.hit('block', 1, -8, 0.2, 0.04), 0, 1)
    mx.add(sm.fol('twig3', 0.3, semis=-3), 0.02, 0.6)
    d = 0.2
    mx.add(s.crunch(d, s.dec(d, 0.05), 600, 4000, 1500), 0, 0.5)
    cane(mx, 0.05, 8, 0.4, 0.3)
    mx.add(sm.note('glock', 84, 0.3, 0.08), 0.03, 0.15)
    return mx.x


# ---------------- kite ----------------
def cloth_snap(weight=1.0, f=900):
    d = 0.15 + 0.1 * weight
    mx = Mix(d)
    mx.add(s.burst(d, 0.018 * weight + 0.01, f * 0.3, f * 4, 0.001), 0, 1)
    mx.add(s.formants(s.noise(d) * s.dec(d, 0.03), [(f * 0.4, 2, 1), (f, 3, 0.8), (f * 2.2, 3, 0.4)]), 0, 0.7)
    mx.add(sm.hit('frame_mute', 0, u(-3, 3), 0.3, 0.05), 0, 0.4 * weight)
    return mx.x


@cue('homing_kite.use', n=2, gain=-4.5, pri=72, pitchVar=0.5, range=80, note='cloth snap and zipping line')
def _(v):
    mx = Mix(0.8)
    d = 0.2
    mx.add(s.air(d, 500, 1500, s.fenv(d, [(0, 0.2), (0.6, 1), (1, 0)])), 0, 0.4)
    mx.add(cloth_snap(1, j(1000, 0.1)), 0.06, 1)
    d2 = 0.55
    mx.add(s.fit(sm.fol(f'rope{v + 1}', d2, [0.2, 0.6][v], 5), s.N(d2)) * s.arc(d2, 0.3, 1.0), 0.08, 0.7)
    mx.add(s.fibers(d2, 2000, 4500, s.arc(d2, 0.3, 1.2)), 0.08, 0.3)
    mx.add(s.air(0.6, 600, 2200, s.arc(0.6, 0.4)), 0.08, 0.35)
    return mx.x


@cue('homing_kite.loop', gain=-7, **LOOP, note='fluttering sail hum; raise playback rate as distance closes')
def _(v):
    d = 3.0
    mx = Mix(d, True)
    sw = 0.8 + 0.2 * s.wob(d, 1.5, True)
    # Irregular flaps: each one a soft slap of air, grouped into gusts.
    t = 0.0
    flaps = [s.burst(0.09, u(0.012, 0.03), u(300, 600), u(1800, 4000), 0.006) for _ in range(8)]
    while t < d:
        mx.add(flaps[int(u(0, 8))], t, u(0.4, 1))
        t += u(0.04, 0.11)
    mx.x *= sw
    mx.add(s.fnoise(d, s.band(400, 2200, 1)) * sw * (0.7 + 0.3 * s.wob(d, 7, True)), 0, 0.35)
    # Aeolian hum of the taut line.
    tt = s.T(d)
    p = 2 * np.pi * 440 * tt + 0.8 * np.sin(2 * np.pi * tt / d)
    hum = sum(a * np.sin(k * p) for k, a in [(1, 0.6), (2, 0.8), (3, 1), (4, 0.6), (5, 0.4)])
    mx.add(hum * (0.75 + 0.25 * s.wob(d, 3, True)), 0, 0.55)
    return mx.x


@cue('homing_kite.warn', **WARN, note='two-note rising whistle for the target')
def _(v):
    mx = Mix(0.8)
    for t, d, f in [(0, 0.2, hz(84)), (0.25, 0.4, hz(91))]:
        fc = f * (1 - 0.12 * s.dec(d, 0.03)) + f * 0.02 * s.T(d) / d
        sh = s.fenv(d, [(0, 0), (0.08, 1), (0.75, 0.9), (1, 0)])
        mx.add(s.whistle(fc, 0.4, 0.35) * sh, t, 1)
        mx.add(s.whistle(fc * 1.008, 0.2, 0.2) * sh, t + 0.006, 0.35)
        mx.add(alarm(f * 0.5, f * 0.5, d), t, 0.25)
    mx.add(s.air(0.6, 800, 2500, s.arc(0.6, 0.6)), 0, 0.15)
    return mx.x


def kite_whump(mx, w=1.0):
    d = 0.5
    mx.add(s.thump(170, 80, 0.08 * w, click=0.1), 0, 0.6 * w)
    mx.add(s.lp(sm.hit('frame_lo', int(u(0, 2)), 6, 0.5, 0.12), 2500), 0, 0.7)
    mx.add(s.formants(s.pink(d), [(350, 2, 1), (650, 2.5, 1), (1100, 3, 0.6)]) * s.dec(d, 0.08), 0, 1.0)
    mx.add(s.burst(d, 0.07, 250, 2200, 0.003), 0, 0.8)
    mx.add(cloth_snap(1.6, j(600, 0.1)), 0, 0.7)
    mx.add(s.wood(j(500), 0.015, 0.6), 0.01, 0.25)  # spar
    d2 = 0.6
    mx.add(s.flutter(d2, s.glide(d2, 14, 8), 400, 3000) * s.dec(d2, 0.22), 0.05, 0.4)


@cue('homing_kite.hit', **HIT, note='heavy canvas whump')
def _(v):
    mx = Mix(0.8)
    kite_whump(mx)
    mx.x *= 0.4
    mx.add(sm.fol(['flump2', 'flump1'][v], 0.6, fade=0.002), 0, 1.5)
    mx.add(s.hp(sm.fol('rope3', 0.4, 0.3, fade=0.02), 1200), 0.02, 0.45)
    return mx.x


@cue('homing_kite.block', gain=-6, pri=65, pitchVar=0.6, range=70)
def _(v):
    mx = Mix(0.5)
    mx.add(cloth_snap(1.2, 800), 0.01, 0.5)
    mx.add(sm.fol('flump3', 0.5, tau=0.15), 0, 1)
    mx.add(sm.fol('twig3', 0.2, semis=-4), 0, 0.5)
    mx.add(sm.note('glock', 84, 0.3, 0.08), 0.03, 0.15)
    return mx.x


# ---------------- durian ----------------
def spikes(d=0.08):
    return s.crunch(d, s.dec(d, 0.03), 1200, 5500, 2500)


@cue('durian_trap.use', n=3, gain=-5, pri=68, pitchVar=0.6, range=60, note='dull spiky thud')
def _(v):
    mx = Mix(0.4)
    mx.add(spikes(0.12), 0, 0.45)
    mx.add(sm.fol('twig1', 0.15, semis=v, tau=0.05), 0, 0.35)
    mx.add(s.wood(j(450, 0.1), 0.025, 0.55), 0.005, 0.4)
    mx.add(sm.fol(f'thud{1 + v % 2}', 0.35, semis=2 + v, tau=0.12), 0.005, 1.4)
    mx.add(s.burst(0.15, 0.03, 300, 2500), 0.005, 0.6)
    mx.add(sm.fol('thud2', 0.2, semis=4, tau=0.05), j(0.16, 0.15), 0.3)
    return mx.x


def squelch(d=0.4):
    sh = s.fenv(d, [(0, 0.2), (0.1, 1), (0.4, 0.6), (0.6, 0.9), (1, 0)])
    src = s.noise(d) * np.clip(0.6 + s.wob(d, 50), 0, 2)
    fc = 500 + 900 * s.fenv(d, [(0, 1), (0.35, 0.1), (0.6, 0.8), (1, 0.2)])
    y = s.rms1(s.sweep(src, fc, 6) + 0.5 * s.sweep(src, fc * 2.3, 6)) * sh
    b = s.grain_field(d, 250 * sh, s.bbank(12, 250, 1400, 1.2), 1.5)
    return s.att(y * 0.6 + s.rms1(b) * 0.8, 0.003, 0.03)


@cue('durian_trap.hit', **HIT, note='husk crack, squelch, descending wobble')
def _(v):
    mx = Mix(1.2)
    mx.add(s.burst(0.05, 0.008, 700, 6000), 0, 0.8)
    mx.add(s.wood(j(420), 0.03, 0.9), 0, 0.8)
    mx.add(s.thump(200, 100, 0.05), 0, 0.45)
    mx.add(sm.hit('slap', v, -8, 0.3, 0.06), 0, 0.5)
    d = 0.18
    mx.add(s.crunch(d, s.dec(d, 0.06), 600, 5000, 2500), 0.01, 0.5)
    mx.add(sm.fol(['crack2', 'crack1'][v], 0.35, semis=-4, tau=0.15), 0.0, 0.8)
    mx.add(sm.fol('crunch', 0.25, 2.2 - v, -4, 0.1), 0, 0.5)
    mx.add(squelch(0.42), 0.06, 0.8)
    mx.add(sm.fol('gurgle', 0.45, 0.2 + 0.4 * v, 3 + 2 * v, 0.2), 0.08, 0.6)
    mx.add(sm.fol('squirt', 0.3, semis=-4 - v), 0.07, 0.4)
    d2 = 0.85
    lfo = np.sin(s.ph(s.glide(d2, 13, 6)))
    f = s.glide(d2, 700, 260, 0.8) * (1 + 0.08 * lfo)
    w = s.osc(f, amps=(1, 0.7, 0.5, 0.35, 0.25, 0.15, 0.1)) * (0.8 + 0.2 * lfo)
    w = s.lp(w, 3000) * s.fenv(d2, [(0, 0), (0.1, 1), (0.6, 0.7), (1, 0)])
    mx.add(w, 0.15, 0.4)
    d3 = 0.6
    mx.add(s.air(d3, 1500, 500, s.arc(d3, 0.3)), 0.3, 0.15)
    return mx.x


@cue('durian_trap.block', gain=-6, pri=65, pitchVar=0.6, range=70)
def _(v):
    mx = Mix(0.5)
    mx.add(spikes(0.12), 0, 0.6)
    mx.add(sm.fol('thud1', 0.35, semis=3, tau=0.1), 0, 1.3)
    mx.add(sm.fol('gurgle', 0.3, 0.3, 4, 0.1), 0.04, 0.6)
    mx.add(sm.note('glock', 84, 0.3, 0.08), 0.03, 0.15)
    return mx.x


# ---------------- sky toll ----------------
def piezo(f, d):
    """Small terminal transducer in a plastic housing."""
    y = s.osc(f * (1 + 0.002 * s.wob(d, 40)), amps=(1, 0.35, 0.3, 0.1, 0.12))
    y = s.sat(y, 1.8)
    y = y + 0.6 * s.res(y, 3200, 3)
    y = s.att(y, 0.004, 0.02)
    mx = Mix(d)
    mx.add(y, 0, 1)
    mx.add(s.click(1800, 0.005), 0, 0.15)
    return s.hp(mx.x, 600)


def turbine(f, rough=0.3):
    """Ducted fan: blade-pass tone, its harmonics, rotor buzz and jet roar. f: blade-pass Hz."""
    d = len(f) / s.SR
    ff = f * (1 + 0.003 * s.wob(d, 8))
    w = s.osc(ff, amps=(1, 0.5, 0.25, 0.12)) + 0.6 * s.osc(ff * 1.013, amps=(1, 0.4)) + 0.3 * s.osc(ff * 0.618, amps=(1, 0.5))
    buzz = s.sat(s.osc(ff / 9, amps=[1 / (k + 1) for k in range(20)]), 2)
    roar = s.bp(s.pink(d), 250, 7000)
    comb = sum(s.res(roar, ff.mean() * r, 3) for r in (0.41, 0.77, 1.3))
    return s.rms1(w) * 0.35 + s.rms1(s.hp(buzz, 200)) * rough + s.rms1(roar) * 0.8 + s.rms1(comb) * 0.25


@cue('sky_toll.use', gain=-3, pri=90, duck=5, space='street', verb=0.15, range=150, note='three-note chime then turbine spin-up')
def _(v):
    mx = Mix(2)
    # G6 - C#6 - E6: an uneasy, newly composed payment figure
    for i, (m, d) in enumerate([(91, 0.09), (85, 0.09), (88, 0.22)]):
        mx.add(piezo(hz(m), d), i * 0.11, 0.6)
    mx.add(s.latch(1200, 0.02), 0.36, 0.5)
    d = 1.6
    f = s.glide(d, 250, 1900, 0.7)
    sh = s.fenv(d, [(0, 0), (0.15, 0.4), (0.55, 1), (0.8, 0.6), (1, 0)])
    mx.add(turbine(f) * sh, 0.38, 1)
    mx.add(s.air(d, 300, 2500, sh, 0.8), 0.38, 0.4)
    return mx.x


@cue('sky_toll.loop', loop=True, gain=-6, pri=80, range=200, maxVoices=2, verb=0.08, space='street', note='turbine whine')
def _(v):
    d = 3.0
    t = s.T(d)
    pm = 6 * np.sin(2 * np.pi * t / d) + 1.5 * np.sin(2 * np.pi * 4 * t / d)
    def comp(f, amps):
        p = 2 * np.pi * s.q_f(f, d) * t + pm * f / 1000
        return sum(a * np.sin(k * p) for k, a in enumerate(amps, 1) if k * f < 12000)
    mx = Mix(d, True)
    w = comp(1700, (1, 0.55, 0.3, 0.15)) + 0.7 * comp(1723, (1, 0.4, 0.2)) + 0.4 * comp(1051, (1, 0.6, 0.3, 0.2))
    w = np.tanh(w * 0.9)
    mx.add(w * (0.85 + 0.15 * s.wob(d, 2, True)), 0, 0.8)
    buzz = np.tanh(2.5 * comp(1800 / 9, [1 / k for k in range(1, 24)]))
    mx.add(s.shape_spec(buzz, s.band(300, 3500)), 0, 0.35)
    roar = s.fnoise(d, s.band(200, 5000, 1.5)) * (0.85 + 0.15 * s.wob(d, 5, True))
    mx.add(roar, 0, 0.6)
    mx.add(s.fnoise(d, lambda f: s.pk(2600, 6)(f) + s.pk(700, 4)(f)), 0, 0.25)
    return mx.x


@cue('sky_toll.warn', **dict(WARN, gain=-2.5, pri=96), note='threat raised: you are the target')
def _(v):
    mx = Mix(0.7)
    for i, m in enumerate([88, 85, 88]):
        mx.add(piezo(hz(m), 0.13), i * 0.17, 0.7)
        mx.add(alarm(hz(m - 12), hz(m - 12), 0.13), i * 0.17, 0.8)
    return mx.x


@cue('sky_toll.windup', gain=-3, pri=97, duck=6, verb=0.06, reverb=0.08, note='2 s lock-on: truss unfolds, beeps accelerate')
def _(v):
    d = 2.0
    mx = Mix(d)
    t = 0.0
    while t < 1.93:
        p = t / d
        gap = 0.32 * (0.2 ** p)
        f = hz(86 + 5 * p)
        mx.add(piezo(f, min(0.1, gap * 0.55)), t, 0.8 + 0.3 * p)
        mx.add(alarm(f / 2, f / 2, min(0.1, gap * 0.6)), t, 0.35)
        t += gap
    sh = s.fenv(d, [(0, 0.1), (0.9, 1), (1, 0)])
    mx.add(turbine(s.glide(d, 900, 2600, 1.5), 0.5) * sh, 0, 0.45)
    mx.add(sm.hit('brake', 1, -7, 0.5, 0.1), 0, 0.4)
    mx.add(sm.fol('gears', 0.3, semis=-8), 0.02, 0.2)
    mx.add(sm.hit('brake', 2, -5, 0.5, 0.1), 0.25, 0.4)
    mx.add(s.air(d, 300, 4000, sh, 1), 0, 0.3)
    return mx.x


def paper_fall(d=1.3):
    sh = s.fenv(d, [(0, 0.6), (0.1, 1), (1, 0)])
    fl = s.fit(sm.fol('paper', d, 0.8), s.N(d))
    return (s.rms1(fl) + 0.4 * s.rms1(s.rustle(d, np.ones(s.N(d)), 1000, 6000, 600))) * sh


@cue('sky_toll.burst', gain=-4, pri=95, duck=6, maxVoices=1, cooldown=0.5, low=60, space='street', verb=0.18, range=150,
     note='strike in the world: air thump and paper (also heard on an escape)')
def _(v):
    mx = Mix(2)
    mx.add(s.sat(s.thump(160, 55, 0.22, 1.4, 0.3, 3), 2.5), 0, 0.8)
    mx.add(sm.hit('frame_lo', 0, 0, 1.2, 0.3), 0, 0.6)
    d2 = 1.4
    mx.add(s.att(s.bp(s.pink(d2), 200, 2500) * s.dec(d2, 0.25), 0.002, 0.1), 0, 1)
    mx.add(s.air(1.0, 4000, 300, s.dec(1.0, 0.22), 0.7, 0.5), 0, 0.8)
    mx.add(sm.hit('brake', 0, -10, 0.8, 0.2), 0, 0.35)
    mx.add(paper_fall(1.5), 0.25, 0.4)
    return mx.x


@cue('sky_toll.hit', gain=-3, pri=97, maxVoices=1, cooldown=0.5, range=120, space='street', verb=0.15,
     note='declined-card buzz on the victim, layered over .burst')
def _(v):
    mx = Mix(1)
    d = 0.6
    b = s.buzzer(277, d, 4, (1300, 2600)) + 0.8 * s.buzzer(262, d, 4, (1500, 2800))
    b = s.hp(b, 300) * s.env(d, [(0, 0), (0.005, 1), (0.2, 1), (0.21, 0.05), (0.27, 0.05), (0.275, 1), (0.57, 0.9), (0.6, 0)])
    mx.add(b, 0, 1)
    mx.add(s.burst(0.5, 0.12, 300, 3000), 0, 0.5)
    mx.add(s.thump(200, 90, 0.1), 0, 0.4)
    return mx.x


@cue('sky_toll.end', gain=-9, pri=55, range=150, space='street', verb=0.15, note='folds up and flies away')
def _(v):
    mx = Mix(1.5)
    mx.add(sm.hit('brake', 1, -6, 0.5, 0.1), 0, 0.6)
    mx.add(s.latch(1100, 0.03), 0.12, 0.6)
    d = 1.4
    mx.add(turbine(s.glide(d, 2000, 1300)) * s.fenv(d, [(0, 0), (0.15, 1), (1, 0)]), 0.05, 0.8)
    return mx.x
