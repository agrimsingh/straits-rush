"""Guli, tingkat pickups, shared hit tiers, race signals and UI."""
import numpy as np

import samples as sm
import syn as s
from reg import cue, mot
from syn import Mix, hz, j, u

TONE = dict(keyRoot=60, pitchVar=0)


def tone(m, tau=0.25, glass=0.5, hard=0.55, d=None):
    """House voice: recorded marimba and chime over a modelled bronze body, with a glass glint."""
    f = hz(m)
    d = d or min(2.0, tau * 5)
    mx = Mix(0.05)
    mx.add(sm.note('marimba', m, d, tau * 0.6), 0, 0.8)
    mx.add(s.modes(f, [0.5, 2.0, 3.0, 4.0, 5.0], [0.35, 1, 0.8, 0.6, 0.3], [tau * 0.5, tau * 0.8, tau * 0.6, tau * 0.5, tau * 0.4],
                   d, 0.8, 0.2, 0.002, 0.003), 0, 0.5)
    mx.add(s.bronze(f, tau, 0.75, d), 0.002, 0.35)
    if glass:
        mx.add(sm.note('glock', m + 12 if m < 84 else m, d, tau * 0.7), 0.004, 0.5 * glass)
        mx.add(s.glass(f * 2 if m < 84 else f, tau * 0.5, 0.7, d=d), 0.004, 0.25 * glass)
    return mx.x


# ---------------- guli ----------------
def guli_tink(m, tau=0.16):
    f = hz(m)
    mx = Mix(0.3)
    mx.add(s.marble(j(2600, 0.1), 0.015), 0, 0.6)
    mx.add(s.marble(j(3400, 0.1), 0.01), j(0.025, 0.3), 0.25)
    mx.add(s.glass(f, tau, 0.9, d=0.8), 0.001, 0.8)
    mx.add(s.modes(f * 2, [1, 1.5, 2.32, 2.0], [1, 0.25, 0.5, 0.3], [tau, tau * 0.5, tau * 0.6, tau * 0.4], 0.7, 0.9, 0.1, 0.004, 0.004), 0.001, 0.45)
    mx.add(sm.note('chime', m, 0.8, tau * 1.4), 0, 0.5)
    mx.add(sm.note('glock', m + 12, 0.7, tau * 1.2), 0.002, 0.4)
    mx.add(s.brass(f * 1.5, 0.08, 0.8), 0.003, 0.12)  # the thin brass ring
    mx.add(s.marimba(f / 2, 0.05, 0.6), 0, 0.15)
    return mx.x


@cue('guli.get', n=3, gain=-7, pri=60, maxVoices=4, cooldown=0.04, reverb=0.12, gainVar=0.4,
     note='glass tink (G5 over keyRoot C); the runtime steps it up 0..9 semitones', verb=0.08, cut=0.8, **TONE)
def _(v):
    x = guli_tink(79, 0.14 + 0.015 * v)
    return s.lp(x, 11000)


@cue('guli.full', gain=-5, pri=75, reverb=0.15, note='three-marble clack chord', **TONE)
def _(v):
    mx = Mix(1)
    for i, m in enumerate([72, 79, 84]):
        t = i * 0.065
        mx.add(s.marble(j(1900 + 300 * i), 0.02), t, 0.5)
        mx.add(s.glass(hz(m), 0.32, 0.8), t, 0.8 - 0.1 * i)
        mx.add(sm.note('chime', m, 1.8, 0.5), t, 0.8)
        mx.add(sm.note('marimba', m, 1.0, 0.25), t, 0.5)
        mx.add(s.glass(hz(m) * 2, 0.2, 0.8), t, 0.3)
    mx.add(s.marimba(hz(60), 0.15), 0.13, 0.5)
    mx.add(tone(72, 0.4, 0.3), 0.13, 0.5)
    return s.lp(mx.x, 10000)


def stone_tick(f, a=1.0):
    mx = Mix(0.05)
    mx.add(s.marble(f, 0.012), 0, 1)
    mx.add(s.burst(0.03, 0.004, 1500, 8000), 0, 0.4)
    mx.add(s.modes(j(1200, 0.2), [1, 1.9, 3.1], [1, 0.6, 0.3], [0.012, 0.008, 0.005], 0.06, 0.9, 0.6), 0, 0.5)
    return mx.x


@cue('guli.lost', n=2, gain=-7, pri=60, pitchVar=0.7, cooldown=0.3, maxVoices=2, note='marbles clatter across stone')
def _(v):
    mx = Mix(1.2)
    for k in range(4):
        f = u(1800, 3200)
        t0 = [0, u(0.05, 0.09), u(0.13, 0.17), u(0.22, 0.3)][k]
        g = 1.0 - 0.15 * k
        for i, (t, a) in enumerate(s.bounce_times(t0, u(0.16, 0.24), u(0.58, 0.7), 7)):
            mx.add(s.lp(stone_tick(f), 9000 - 4000 * t0 - 500 * k), t, g * a)
        mx.add(stone_tick(f * 1.2), t + u(0.05, 0.15), 0.08)
    mx.add(tone(79, 0.08, 0, d=0.3), 0, 0.15)
    return mx.x


# ---------------- tingkat ----------------
def steam(d=0.5, peak=0.2):
    sh = s.arc(d, peak, 1.6)
    return s.fit(sm.fol('steam', d, 0.03), s.N(d)) * sh


def tiers(mx, count, spacing=0.07, k=0):
    for i in range(count):
        t = i * spacing
        mx.add(sm.fol(f'pot{(i + k) % 3 + 1}', 0.5, fade=0.001), t, 1.3 - 0.4 * i)


@cue('pickup.get', n=3, gain=-5, pri=70, pitchVar=0.4, reverb=0.1, note='enamel clank, latch click, steam')
def _(v):
    mx = Mix(0.6)
    tiers(mx, 2, 0.09, v)
    mx.add(sm.fol('lid', 0.25, tau=0.06), 0.17, 0.3)
    mx.add(steam(0.45), 0.12, 0.2)
    return mx.x


@cue('pickup.double', gain=-4.5, pri=72, reverb=0.12, note='three-tier clank', **TONE)
def _(v):
    mx = Mix(0.7)
    tiers(mx, 3, 0.065)
    mx.add(sm.fol('clatter', 0.4, tau=0.15), 0.02, 0.4)
    mx.add(steam(0.65), 0.08, 0.25)
    mx.add(tone(84, 0.15, 0.4, d=0.6), 0.2, 0.22)
    mx.add(tone(89, 0.2, 0.5, d=0.7), 0.28, 0.25)
    return mx.x


@cue('pickup.roll', loop=True, gain=-7, pri=65, reverb=0.05, note='spoon ticking on tin, 12.5 ticks/s', verb=0.05)
def _(v):
    d = 1.6
    mx = Mix(d, True)
    body = [s.tin(j(700, 0.02), 0.035, 0.9) for _ in range(4)]
    spoon = [s.steel(j(2600, 0.03), 0.015, 0.95, 6) for _ in range(3)]
    ticks = [s.hp(sm.fol('lid', 0.15, semis=k, tau=0.05, fade=0.001), 700) for k in (-1, 0, 0.7)]
    ticks += [s.hp(sm.fol('clatter', 0.12, semis=k, tau=0.04, fade=0.001), 700) for k in (0, 1)]
    for i in range(20):
        t = i * 0.08 + u(-0.004, 0.004)
        a = [1, 0.6, 0.8, 0.6][i % 4] * u(0.85, 1.1)
        mx.add(body[0], t, 0.25 * a)
        mx.add(ticks[i % 5], t, a)
        mx.add(spoon[i % 3], t, 0.3 * a)
        if i % 3 == 0:
            mx.add(body[(i + 1) % 4], t + 0.022, 0.25 * a)
    return s.circ(lambda x: s.lp(x, 7500), mx.x)


@cue('pickup.granted', gain=-5, pri=75, reverb=0.12, note='clean lid ding', **TONE)
def _(v):
    mx = Mix(1)
    mx.add(s.enamel(600, 0.02, 0.8), 0, 0.35)
    mx.add(s.latch(2400, 0.008, 0.5), 0, 0.25)
    mx.add(s.modes(hz(84), [1, 2.0, 2.41, 3.0, 4.1], [1, 0.45, 0.12, 0.18, 0.08],
                   [0.32, 0.25, 0.1, 0.18, 0.1], 1.3, 0.9, 0.15, 0.002, 0.003), 0.005, 0.7)
    mx.add(sm.note('glock', 84, 1.3, 0.3), 0.005, 0.5)
    mx.add(s.hp(sm.fol('pot1', 0.5, semis=6, tau=0.1), 800), 0, 0.35)
    mx.add(s.bronze(hz(72), 0.3), 0.005, 0.4)
    mx.add(sm.note('chime', 84, 1.3, 0.35), 0.005, 0.7)
    mx.add(sm.note('chime', 72, 1.3, 0.35), 0.005, 0.5)
    mx.add(sm.note('marimba', 72, 0.6, 0.12), 0.005, 0.4)
    return mx.x


@cue('pickup.shift', gain=-10, pri=50, pitchVar=0.3, note='reserve slides forward')
def _(v):
    mx = Mix(0.25)
    d = 0.1
    mx.add(s.air(d, 1500, 3500, s.arc(d, 0.7), 2), 0, 0.3)
    mx.add(sm.fol('lid', 0.3, tau=0.08, fade=0.001), 0.08, 1)
    mx.add(s.latch(2500), 0.1, 0.4)
    return mx.x


# ---------------- shared threats and hits ----------------
def alarm(f0, f1, d, form=(1500, 2900)):
    """Horn-like call pitched where engines leave room."""
    f = s.glide(d, f0, f1, 0.6) if f0 != f1 else np.full(s.N(d), float(f0))
    y = (s.buzzer(f, d, 3.0, form, odd=True) + 0.5 * s.buzzer(f * 1.01, d, 2, form, odd=True)) * s.fenv(d, [(0, 0), (0.04, 1), (0.85, 0.9), (1, 0)])
    mx = Mix(d)
    mx.add(y, 0, 1)
    mx.add(s.whistle(f * 2, 0.3, 0.2) * s.fenv(d, [(0, 0), (0.1, 1), (0.7, 0.7), (1, 0)]), 0, 0.25)
    return s.hp(mx.x, 700, 3)


@cue('threat.warn', gain=-6, pri=90, duck=3, cooldown=0.5, maxVoices=1, verb=0.06, reverb=0.05, note='generic incoming threat')
def _(v):
    mx = Mix(0.4)
    for t in [0, 0.17]:
        mx.add(alarm(1250, 1250, 0.12), t, 1)
        mx.add(s.click(2500, 0.005), t, 0.2)
    return mx.x


def impact(size):
    """Kart chassis hit under each item's own hit: panel knock, crunch, loose rattle."""
    mx = Mix(0.3)
    mx.add(s.thump(220, 95 - 10 * size, 0.04 + 0.03 * size), 0, 0.55)
    mx.add(sm.fol(f'thud{int(u(1, 3))}', 0.4, semis=2 - size * 1.5, tau=0.1), 0, 0.6)
    d = 0.15 + 0.12 * size
    mx.add(s.burst(d, 0.03 + 0.03 * size, 300, 3000 + 800 * size), 0, 0.6)
    mx.add(s.crunch(d + 0.1, s.dec(d + 0.1, 0.05 + 0.06 * size), 400, 5000, 800 + 600 * size), 0.005, 0.55 + 0.1 * size)
    mx.add(s.steel(u(330, 480) - 30 * size, 0.05 + 0.04 * size, 0.7, 12), 0.003, 0.5)
    mx.add(sm.hit('brake', int(u(0, 3)), u(-12, -8), 0.6, 0.05 + 0.04 * size), 0.004, 0.45 + 0.08 * size)
    mx.add(sm.hit('log_hi', int(u(0, 2)), 12, 0.3, 0.05), 0, 0.5)
    for i in range(int(3 + 4 * size)):
        t = u(0.08, 0.25 + 0.15 * size)
        mx.add(s.tin(u(450, 1200), 0.03, 0.8, 6), t, u(0.08, 0.2) * (1 - t))
    if size >= 2:
        d2 = 0.5 + 0.2 * size
        mx.add(s.bp(s.pink(d2), 120, 1200) * s.dec(d2, 0.1 * size), 0.01, 0.5)
    return s.sat(mx.x, 1.4 + 0.5 * size)


for _i, (_name, _g, _dk) in enumerate([('light', -9, 0), ('medium', -7.5, 0), ('heavy', -6.5, 3), ('severe', -6, 4)]):
    cue('hit.' + _name, n=2, gain=_g, pri=78 + 2 * _i, pitchVar=0.6, maxVoices=2, cooldown=0.15, reverb=0.12,
        kbps=80, note='chassis layer under the per-item hit', **({'duck': _dk} if _dk else {}))(lambda v, i=_i: impact(i))


@cue('item.lost', n=2, gain=-5, pri=60, pitchVar=0.6, cooldown=0.3)
def _(v):
    mx = Mix(0.5)
    mx.add(s.wood(j(380), 0.03, 0.7), 0, 1)
    mx.add(s.burst(0.1, 0.02, 500, 4000), 0, 0.4)
    d = 0.35
    mx.add(s.air(d, 2500, 600, s.arc(d, 0.25)), 0.02, 0.35)
    mx.add(tone(89, 0.12, 0.2, d=0.5), 0.02, 0.5)
    mx.add(tone(84, 0.16, 0.2, d=0.6), 0.12, 0.5)
    return mx.x


@cue('item.poof', n=2, gain=-10, pri=35, pitchVar=1, range=60, maxVoices=3, note='destroyed or expired entity')
def _(v):
    mx = Mix(0.4)
    d = 0.35
    mx.add(s.bubble(j(450), 0.03, 1.4), 0, 0.4)
    mx.add(s.lp(s.fit(sm.fol('steam', d, 0.1 + 0.2 * v), s.N(d)), 5000) * s.arc(d, 0.2, 2), 0, 1)
    return mx.x


# ---------------- race gantry ----------------
def relay(w=1.0):
    mx = Mix(0.1)
    mx.add(s.latch(1500, 0.008), 0, 0.8)
    mx.add(s.steel(j(210, 0.04), 0.12, 0.6, 12), 0, 0.5 * w)  # truss resonance
    mx.add(sm.hit('brake', 1, -9, 0.4, 0.07), 0, 0.4 * w)
    return mx.x


def horn(f, d, drive=3.0, rel=0.08):
    """Pair of compression drivers on a horn stack, slightly detuned."""
    fr = f * (1 - 0.03 * s.dec(d, 0.012))
    a = s.buzzer(fr, d, drive, (1100, 2600), odd=True)
    b = s.buzzer(fr * 1.004, d, drive, (950, 2200), odd=True)
    y = s.hp(a + 0.7 * np.roll(b, 290), 280, 3)
    y = s.sat(s.rms1(y) * 0.6 + 0.08 * s.rms1(s.bp(s.noise(d), 1500, 5000)), 1.5)
    y = y * s.env(d, [(0, 0), (0.008, 1), (0.05, 0.9), (d - rel, 0.8), (d, 0)])
    return y


GANTRY = dict(space='gantry', verb=0.22, pri=95, reverb=0.1)


@cue('race.count', gain=-4, duck=4, cut=1.0, note='gantry relay + horn driver', **GANTRY, **TONE)
def _(v):
    mx = Mix(0.5)
    mx.add(relay(), 0, 0.7)
    mx.add(horn(hz(72), 0.26), 0.012, 1)
    mx.add(s.bronze(hz(72), 0.15, 0.7), 0.012, 0.3)
    return mx.x


@cue('race.go', gain=-3, duck=6, note='long gantry horn a fifth above the count', **GANTRY, **TONE)
def _(v):
    mx = Mix(1)
    mx.add(relay(1.5), 0, 0.8)
    mx.add(sm.hit('frame_lo', 0, 4, 0.8, 0.2), 0, 0.7)
    mx.add(s.thump(160, 70, 0.12), 0, 0.35)
    mx.add(horn(hz(79), 0.9, 4.0, 0.25), 0.012, 1)
    mx.add(horn(hz(67), 0.9, 4.0, 0.25), 0.012, 0.7)
    mx.add(s.bronze(hz(79), 0.3, 0.8), 0.012, 0.3)
    return mx.x


@cue('race.lap', gain=-5, duck=3, space='gantry', verb=0.15, pri=85, reverb=0.1, note='head of the shared motif', **TONE)
def _(v):
    mx = Mix(1)
    mx.add(relay(), 0, 0.5)
    for i, (m, t, _) in enumerate(mot('head', 72, 0.17)):
        mx.add(tone(m, 0.2 if i < 2 else 0.4, 0.6, 0.65), 0.01 + t, 0.8 if i < 2 else 1)
        mx.add(horn(hz(m), 0.08 if i < 2 else 0.22, 1.8), 0.01 + t, 0.15)
    return mx.x


@cue('race.final', gain=-4, duck=5, low=90, note='gantry strikes and the driving form of the motif', **GANTRY, **TONE)
def _(v):
    mx = Mix(2)
    mx.add(relay(1.5), 0, 0.6)
    for i in range(4):
        mx.add(s.bronze(hz(79), 0.12, 0.85, d=0.5), i * 0.1, 0.5 + 0.06 * i)
        mx.add(sm.hit('brake', 0, 12 * np.log2(hz(91) / 1442), 0.4, 0.08), i * 0.1, 0.4)
    for i, (m, t, L) in enumerate(mot('drive', 72, 0.3)):
        t += 0.44
        last = i == 4
        mx.add(horn(hz(m), 0.8 if last else L * 0.85, 2.4, 0.4 if last else 0.04), t, 0.45)
        mx.add(tone(m, 0.6 if last else 0.25, 0.7), t, 0.9)
    mx.add(sm.note('chime', 84, 2, 0.6), t, 0.5)
    mx.add(sm.note('marimba', 60, 1.2, 0.3), t, 0.5)
    return mx.x


@cue('race.wrongway', gain=-5, pri=90, duck=4, cooldown=1.8, reverb=0.05, verb=0.12, note='falling klaxon pair, repeats every 2 s')
def _(v):
    mx = Mix(1)
    for r in range(2):
        for i, f in enumerate([hz(86), hz(80)]):
            t = r * 0.5 + i * 0.2
            mx.add(alarm(f * 0.75, f * 0.75, 0.17), t, 1)
    return mx.x


@cue('race.overtake', n=2, gain=-8, reverb=0.1, pri=55, cooldown=0.8, maxVoices=1, **TONE)
def _(v):
    mx = Mix(0.4)
    d = 0.25
    mx.add(s.air(d, 900, 3200, s.arc(d, 0.5)), 0, 0.25)
    mx.add(tone(79, 0.12, 0.3), 0.06, 0.8)
    mx.add(tone(84, 0.2, 0.5), 0.12 + 0.02 * v, 1)
    return mx.x


@cue('race.overtaken', n=2, gain=-9, reverb=0.1, pri=50, cooldown=1.2, maxVoices=1, **TONE)
def _(v):
    mx = Mix(0.4)
    d = 0.25
    mx.add(s.air(d, 2400, 700, s.arc(d, 0.4)), 0, 0.25)
    mx.add(tone(84, 0.12, 0.1, d=0.5), 0.04, 1)
    mx.add(tone(79, 0.15, 0.1, d=0.6), 0.12 + 0.02 * v, 0.9)
    return s.lp(mx.x, 7000)


# ---------------- UI: glass, wood and metal ----------------
def ui(name, gain=-10, cut=None, **kw):
    kw.setdefault('cooldown', 0.04)
    kw.setdefault('reverb', 0)
    return cue('ui.' + name, bus='ui', gain=gain, pri=70, verb=0.06, space='tiny', cut=cut, **kw)


def tap(m, tau=0.03, hard=0.5):
    mx = Mix(0.05)
    mx.add(sm.note('marimba', m, 0.14, tau), 0, 0.8)
    mx.add(sm.hit('block', int(u(0, 4)), -1 + (m - 79) * 0.5, 0.1, 0.02), 0, 0.5 + 0.5 * (hard - 0.4))
    mx.add(s.modes(hz(m), [2, 3.98], [1, 0.6], [tau * 0.6, tau * 0.4], 0.1, 0.8, 0.3), 0, 0.3)
    mx.add(s.burst(0.02, 0.003, 1500, 6000), 0, 0.12)
    return mx.x


@ui('move', -14, cut=0.12, n=3, pitchVar=0.2, gainVar=0.8, maxVoices=2)
def _(v):
    mx = Mix(0.1)
    mx.add(tap(79, 0.03), 0, 1)
    mx.add(s.glass(hz(91), 0.02, 0.5, d=0.1), 0.002, 0.12)
    return s.lp(mx.x, 6500)


@ui('select', -11, cut=0.145)
def _(v):
    mx = Mix(0.1)
    mx.add(tap(77, 0.035, 0.6), 0, 0.8)
    mx.add(tap(84, 0.045, 0.6), 0.05, 1)
    mx.add(sm.note('glock', 84, 0.09, 0.05), 0.05, 0.35)
    return mx.x


@ui('back', -12, cut=0.145)
def _(v):
    mx = Mix(0.1)
    mx.add(tap(79, 0.035, 0.4), 0, 0.9)
    mx.add(tap(72, 0.05, 0.4), 0.05, 1)
    return s.lp(mx.x, 5000)


@ui('tab', -13, cut=0.14, n=2, pitchVar=0.2)
def _(v):
    mx = Mix(0.1)
    d = 0.07
    mx.add(s.air(d, 1800, 4000, s.arc(d, 0.6), 1.5), 0, 0.2)
    mx.add(tap(86, 0.03, 0.6), 0.05, 1)
    return mx.x


@ui('toggle', -13, cut=0.12)
def _(v):
    mx = Mix(0.1)
    mx.add(s.latch(1900, 0.018), 0, 0.5)
    mx.add(tap(74, 0.03, 0.7), 0.018, 1)
    return mx.x


@ui('slider', -17, cut=0.06, n=3, pitchVar=0.4, gainVar=0.8, cooldown=0.035, maxVoices=2)
def _(v):
    mx = Mix(0.04)
    mx.add(sm.hit('block', 1, -2 + v, 0.05, 0.015), 0, 1)
    mx.add(s.glass(2600, 0.008, 0.6, d=0.04), 0, 0.15)
    return s.lp(mx.x, 6500)


@ui('error', -12, cooldown=0.25)
def _(v):
    mx = Mix(0.35)
    for t in (0, 0.11):
        mx.add(sm.note('marimba', 65, 0.2, 0.06), t, 1)
        mx.add(sm.note('marimba', 71, 0.2, 0.05), t, 0.5)
        mx.add(sm.hit('log_hi', 0, 14, 0.15, 0.04), t, 0.6)
        mx.add(s.modes(hz(65), [2, 3, 4.2], [1, 0.8, 0.5], [0.05, 0.04, 0.03], 0.2, 0.8), t, 0.6)
    return mx.x


@ui('start', -6, duck=4, cooldown=0.5, cut=2.6, note='full shared motif')
def _(v):
    mx = Mix(1.5)
    mx.add(relay(1.3), 0, 0.7)
    ms = mot('call', 72, 0.24)
    t1 = ms[-1][1] + 0.03
    mx.add(s.air(t1, 500, 3500, s.arc(t1, 0.9)), 0, 0.15)
    mx.add(sm.hit('frame_lo', 0, 4, 0.8, 0.2), t1, 0.6)
    for i, (m, t, _) in enumerate(ms):
        mx.add(tone(m, 0.6 if i == 4 else 0.25, 0.6, 0.6), 0.03 + t, 0.8 + 0.05 * i)
    mx.add(sm.note('chime', 72, 1.5, 0.5), t1, 0.5)
    return s.verb(mx.x, 0.15, 'room')


@ui('pause', -10, cooldown=0.15)
def _(v):
    mx = Mix(0.4)
    mx.add(relay(0.8), 0, 0.4)
    mx.add(tone(79, 0.15, 0.3, d=0.6), 0.01, 1)
    mx.add(tone(72, 0.2, 0.2, d=0.7), 0.1, 1)
    return mx.x


@ui('resume', -10, cooldown=0.15)
def _(v):
    mx = Mix(0.4)
    mx.add(tone(72, 0.12, 0.3, d=0.6), 0, 1)
    mx.add(tone(79, 0.2, 0.5, d=0.7), 0.1, 1)
    mx.add(s.latch(1700), 0.1, 0.25)
    return mx.x


@ui('unlock', -9, duck=2, cooldown=0.3, note='latch opens, head of the motif; short because the UI also uses it for Random')
def _(v):
    mx = Mix(1)
    mx.add(s.latch(1600, 0.02), 0, 0.5)
    mx.add(sm.fol('gears', 0.12, semis=-6), 0.0, 0.2)
    mx.add(s.latch(2200, 0.01), 0.11, 0.35)
    for i, (m, t, _) in enumerate(mot('head', 72, 0.14)):
        mx.add(tone(m, 0.3 if i == 2 else 0.15, 0.9, d=1.1 if i == 2 else 0.6), 0.12 + t, 0.8)
    for m in (72, 84):
        mx.add(sm.note('chime', m, 1.1, 0.3), 0.12 + t, 0.35)
    return s.verb(mx.x, 0.12, 'room')


@ui('count', -17, cut=0.07, n=3, pitchVar=0.3, gainVar=0.8, cooldown=0.04, maxVoices=2, note='tally tick')
def _(v):
    mx = Mix(0.05)
    mx.add(sm.hit('block', 2, 2.5 + 0.5 * v, 0.06, 0.018), 0, 0.8)
    mx.add(s.glass(hz(91), 0.015, 0.6, d=0.06), 0, 0.4)
    return mx.x


@ui('points', -13, cut=0.2, n=2, cooldown=0.1, maxVoices=3, note='short glassy tick: results fire it every 125 ms')
def _(v):
    mx = Mix(0.1)
    mx.add(tap(84, 0.04, 0.6), 0, 0.8)
    mx.add(tone(84, 0.08, 0.9, d=0.2), 0, 1)
    return mx.x
