"""Showtime, Chope Packet, Guli Tin, Ice Kacang, Tow Line."""
import numpy as np

import samples as sm
import syn as s
from items_core import HIT, LOOP, WARN
from reg import alias, cue
from signals import alarm, guli_tink, tone
from syn import Mix, hz, j, u

KEY = dict(keyRoot=60)


def breaker():
    mx = Mix(0.3)
    mx.add(sm.hit('brake', 1, -10, 0.6, 0.1), 0, 0.9)
    mx.add(sm.hit('log_hi', 0, 10, 0.4, 0.07), 0, 0.8)
    mx.add(sm.hit('frame_hi', 0, -2, 0.5, 0.12), 0, 0.6)
    mx.add(s.latch(1300, 0.02), 0.03, 0.7)
    mx.add(sm.hit('brake', 2, -4, 0.4, 0.05), 0.06, 0.5)
    return mx.x


def hum_mains(d, f=100):
    y = s.osc(f, d, amps=[(0.2 if k < 2 else 1.0) / (1 + k * 0.3) for k in range(24)])
    return s.bp(y, 300, 2500)


# ---------------- showtime ----------------
@cue('showtime.use', gain=-3.5, pri=90, duck=4, range=80, verb=0.08, note='breaker clunk and a swell of applause')
def _(v):
    mx = Mix(2)
    mx.add(sm.cut(breaker(), 0.4, 0.08), 0, 0.5)
    d = 0.8
    mx.add(hum_mains(d) * s.fenv(d, [(0, 0), (0.1, 1), (1, 0)]), 0.05, 0.1)
    d2 = 2.0
    a = s.fit(sm.fol('applause', d2, 0.6), s.N(d2)) * s.env(d2, [(0, 0.25), (0.5, 1), (1.3, 0.9), (2.0, 0)])
    mx.add(a, 0.08, 1.6)
    for i in range(4):
        mx.add(sm.hit('clap1', i, u(-1, 1), 0.25), 0.4 + i * 0.21, 0.4)
    mx.add(sm.note('glock', 91, 1.0, 0.25), 0.1, 0.15)
    return mx.x


BPM = 138


@cue('showtime.loop', loop=True, gain=-5, pri=70, range=90, maxVoices=2, verb=0.08,
     note=f'frame drum and shaker, 2 bars at {BPM} bpm. heard for rivals, or when the music has no overlay')
def _(v):
    st = 60 / BPM / 4
    d = st * 32
    mx = Mix(d, True)
    pat = {'frame_lo': ('X..x..x...X..x..', 0.6, 7), 'frame_hi': ('....X..g.X..X..g', 0.8, 3),
           'frame_mute': ('.g.g.g..x..g.gX.', 1.0, 2), 'shaker': ('xoXoxoXoxoXoxoXo', 0.35, -3)}
    vel = {'X': 1, 'x': 0.7, 'o': 0.5, 'g': 0.4}
    for name, (p, g, sh) in pat.items():
        hs = [sm.hit(name, i, sh, 0.5, 0.15) for i in range(4)]
        for i, ch in enumerate(p * 2):
            if ch in vel:
                mx.add(hs[i % 4], i * st + u(-0.004, 0.006) + (0.012 if i % 2 else 0), g * vel[ch] * u(0.9, 1.05))
    return mx.x


@cue('showtime.warn', **dict(WARN, gain=-4), note='an invincible rival is closing: bright taps and claps')
def _(v):
    mx = Mix(0.7)
    for i, m in enumerate([84, 91, 84, 91]):
        t = i * 0.13
        mx.add(tone(m, 0.15, 0.8, d=0.5), t, 0.8)
        mx.add(alarm(hz(m), hz(m), 0.1), t, 0.6)
        mx.add(sm.hit('clap', i, 0, 0.2), t, 0.5)
    return mx.x


@cue('showtime.end', gain=-5, pri=80, note='1.5 s before the end: filament flicker, bulbs tick out')
def _(v):
    d = 1.6
    mx = Mix(d)
    gate = np.zeros(s.N(d))
    t = 0.0
    for i in range(7):
        L = 0.16 - 0.012 * i
        a, b = s.N(t) if t else 0, min(len(gate), s.N(t + L))
        gate[a:b] = (np.sin(np.linspace(0, np.pi, b - a)) > 0.1) * (0.6 + 0.4 * (s.R.random(b - a)))
        mx.add(s.latch(j(2000, 0.1), 0.01), t, 1)
        mx.add(s.glass(hz(92) * (1 - 0.02 * i), 0.05, 0.9, d=0.25), t, 0.6)
        mx.add(s.modes(hz(80), [1, 2.4], [1, 0.5], [0.05, 0.02], 0.2, 0.8), t, 0.6)
        t += 0.24 - 0.006 * i
    gate = s.lp(gate, 300)
    mx.add(s.sat(hum_mains(d, 120), 3) * gate, 0, 0.3)
    mx.add(s.latch(1400, 0.02), 1.5, 0.8)
    return mx.x


@cue('showtime.hit', n=3, cut=0.8, gain=-6, pri=78, range=90, maxVoices=3, reverb=0.15, note='glassy bulb chime', **KEY)
def _(v):
    mx = Mix(1)
    for i, m in enumerate([(86, 91), (84, 86), (86, 89)][v]):
        mx.add(s.glass(hz(m), 0.3, 0.9), i * 0.05, 0.8)
        mx.add(guli_tink(m - 12, 0.2), i * 0.05, 0.8)
    mx.add(s.ice(2600, 0.02), 0, 0.3)
    return mx.x


# ---------------- chope ----------------
def packet_slap(v=0):
    mx = Mix(0.2)
    mx.add(sm.hit('clap1', 3, -2, 0.25), 0, 1.4)
    mx.add(sm.hit('clap1', 2, -4, 0.25), 0.004, 0.8)
    mx.add(s.burst(0.06, 0.01, 1000, 6000), 0, 0.3)
    mx.add(sm.fol('thud2', 0.3, semis=7, tau=0.05), 0, 0.6)  # table
    mx.add(sm.fol('bag2', 0.3, 0.9, fade=0.02), 0.02, 0.3)
    return mx.x


@cue('chope_lane.use', gain=-4, pri=75, range=60, note='packet slap, lane unrolls')
def _(v):
    mx = Mix(1)
    mx.add(packet_slap(), 0, 1)
    d = 0.7
    mx.add(s.air(d, 700, 3000, s.arc(d, 0.5)), 0.06, 0.25)
    mx.add(tone(84, 0.15, 0.5, d=0.6), 0.14, 0.22)
    mx.add(tone(91, 0.2, 0.6, d=0.8), 0.24, 0.25)
    return mx.x


@cue('chope_lane.loop', gain=-9, verb=0, **LOOP, **KEY, note='soft airy hum on an open fifth')
def _(v):
    d = 4.0
    mx = Mix(d, True)
    w = sum(a * s.psine(hz(n), d, (1, 0.5, 0.25)) + 0.6 * a * s.psine(hz(n) + 0.75, d, (1, 0.4, 0.2)) for n, a in [(72, 0.7), (79, 1), (84, 0.8), (91, 0.4)])
    w = s.rms1(w) + 0.5 * s.rms1(s.fnoise(d, lambda f: s.pk(1300, 4)(f)))
    mx.add(w * (0.75 + 0.25 * s.psine(0.5, d)), 0, 1)
    mx.add(s.fnoise(d, s.band(2500, 6000, 1, 2)) * (0.6 + 0.4 * s.wob(d, 1.5, True)), 0, 0.18)
    mx.add(s.fit(sm.fol('paper', 1.2, 1.0, fade=0.4), s.N(1.2)), 1.3, 0.25)
    return mx.x


@cue('chope_lane.block', n=2, gain=-5, pri=75, pitchVar=0.6, range=80, note='springy fwip deflection')
def _(v):
    mx = Mix(0.5)
    d = 0.22
    t = s.T(d)
    f = j(380) * (1 + 3 * (t / d) ** 0.7) * (1 + 0.06 * np.sin(2 * np.pi * 32 * t))
    sh = s.fenv(d, [(0, 0), (0.15, 1), (0.7, 0.7), (1, 0)])
    mx.add(s.osc(f, amps=(1, 0.6, 0.35, 0.2)) * sh, 0, 1)
    mx.add(s.air(d, 900, 4500, sh, 2), 0, 0.5)
    mx.add(sm.hit('clap1', v + 1, 0, 0.2), 0, 0.6)
    mx.add(sm.fol(f'bag{v + 1}', 0.2, 0.6, tau=0.08), 0, 0.4)
    mx.add(s.modes(f[-1], [1, 2], [1, 0.3], [0.05, 0.02], 0.25, 0.7), d - 0.06, 0.3)
    return mx.x


alias('chope_lane.hit', 'chope_lane.block', 'same as .block')


@cue('chope_lane.end', gain=-6, pri=60, note='1 s before the end: tissues flutter off')
def _(v):
    mx = Mix(1.2)
    d = 1.2
    sh = s.fenv(d, [(0, 0.5), (0.2, 1), (0.8, 0.7), (1, 0)])
    mx.add(s.fit(sm.fol('paper', d, 0.2, fade=0.03), s.N(d)) * sh, 0, 0.7)
    mx.add(s.air(d, 2500, 900, sh), 0, 0.2)
    mx.add(tone(91, 0.1, 0.2, d=0.5), 0, 0.6)
    mx.add(tone(86, 0.1, 0.2, d=0.5), 0.3, 0.6)
    mx.add(tone(84, 0.12, 0.2, d=0.6), 0.8, 0.6)
    return mx.x


# ---------------- guli tin ----------------
@cue('guli_tin.use', gain=-4.5, pri=75, range=40, reverb=0.1, note='lid pop, marbles roll in tin, two rising clinks', **KEY)
def _(v):
    mx = Mix(1.4)
    # lid flexing open
    d = 0.08
    t = s.T(d)
    pop = np.sin(s.ph(500 + 700 * (1 - np.exp(-t / 0.015)))) * np.exp(-t / 0.015)
    mx.add(s.att(pop, 0.001), 0, 0.7)
    mx.add(s.burst(0.04, 0.006, 1200, 6000), 0, 0.3)
    mx.add(sm.fol('lid', 0.4, semis=-5, tau=0.12), 0, 0.9)
    mx.add(s.tin(700, 0.06, 0.9), 0.005, 0.5)
    # marbles circling inside
    body = [s.tin(u(600, 1400), 0.03, 0.85, 8) for _ in range(5)]
    mb = [s.marble(2000, 0.012), s.marble(2500, 0.01)]
    rr = Mix(0.5)
    dd = 0.4
    spin = 0.5 + 0.5 * np.sin(s.ph(s.glide(dd, 9, 18)))
    rr.add(s.grain_field(dd, 300 * spin * s.arc(dd, 0.3, 0.7), body, 2), 0, 1)
    rr.add(s.grain_field(dd, 90 * s.arc(dd, 0.3, 0.7), mb, 1.5), 0, 0.6)
    mx.add(rr.x, 0.08, 0.45)
    mx.add(s.lp(sm.fol('tinbox', 0.35, tau=0.15), 7000), 0.12, 0.35)
    mx.add(guli_tink(79), 0.45, 0.9)
    mx.add(guli_tink(84, 0.22), 0.6, 1)
    return mx.x


# ---------------- ice kacang ----------------
def snow(d, sh, rate=3000):
    """Compressing snow: fine, dense grains with a softer crush bed."""
    g = s.grain_field(d, rate * sh * np.clip(0.7 + 0.6 * s.wob(d, 40), 0, 1.5), s.kbank(12, 700, 6000, 0.0008, 0.003, 0.75), 1.8)
    bed = s.bp(s.pink(d), 600, 5000) * sh
    return s.att(s.rms1(s.sat(g, 3)) + 0.3 * s.rms1(bed) * sh, 0.002, 0.02)


def tinkle(mx, t0, span, count, g):
    bank = [s.ice(u(2200, 5000), u(0.03, 0.07)) for _ in range(8)]
    for _ in range(count):
        r = u(0, 1) ** 1.6
        mx.add(bank[int(u(0, 8))], t0 + r * span, g * u(0.4, 1) * (1 - 0.75 * r))


@cue('ice_kacang.use', n=2, gain=-4.5, pri=72, pitchVar=0.6, range=80, note='ice-shaver crunch, then the whistling arc (0.9 s lob)')
def _(v):
    mx = Mix(1)
    d = 0.4
    t = s.T(d)
    blade = (0.5 + 0.5 * np.sin(2 * np.pi * 22 * t)) ** 2
    sh = s.fenv(d, [(0, 0.8), (0.1, 1), (0.7, 0.9), (1, 0)])
    rec = s.fit(sm.fol(f'frost{v + 1}', d, fade=0.003), s.N(d))
    mx.add(rec * sh * (0.75 + 0.25 * blade), 0, 1.4)
    mx.add(s.fit(sm.fol('crunch', d, 0.3 + v), s.N(d)) * sh, 0, 0.4)
    d2 = 0.55
    mx.add(s.whistle(s.glide(d2, 2300, 1200, 1.4), 0.7, 0.15) * s.arc(d2, 0.6, 1.5), 0.33, 0.3)
    return mx.x


@cue('ice_kacang.loop', gain=-9, **LOOP, note='cold air and frost ticks; continues through the fuse')
def _(v):
    d = 2.0
    mx = Mix(d, True)
    mx.add(s.fnoise(d, lambda f: s.pk(1600, 10)(f) + 0.4 * s.pk(3200, 8)(f)) * (0.8 + 0.2 * s.wob(d, 3, True)), 0, 1)
    mx.add(s.fnoise(d, s.band(3000, 7000)), 0, 0.12)
    tinkle(mx, 0, d, 10, 0.5)
    return mx.x


@cue('ice_kacang.windup', gain=-5, pri=80, range=70, maxVoices=2, note='landing, then 2 s of quickening glassy ticks')
def _(v):
    d = 2.0
    mx = Mix(d)
    mx.add(s.glass(900, 0.08, 0.9), 0, 0.9)
    mx.add(sm.hit('log_hi', 0, 14, 0.3, 0.05), 0, 0.6)
    mx.add(snow(0.2, s.dec(0.2, 0.06)), 0, 0.5)
    t = 0.1
    while t < 1.96:
        p = t / d
        f = 1700 * 2 ** (0.25 * p)
        mx.add(s.glass(f, 0.025, 0.95, d=0.12), t, 0.6 + 0.4 * p)
        mx.add(s.click(j(3000), 0.006), t, 0.4)
        mx.add(s.ice(f * 1.3, 0.03), t, 0.5)
        t += 0.28 * (0.22 ** p)
    return mx.x


@cue('ice_kacang.warn', **dict(WARN, gain=-4), note='glassy ticks on approach')
def _(v):
    mx = Mix(0.5)
    for i, t in enumerate([0, 0.14, 0.25, 0.34]):
        f = hz(86)
        mx.add(s.glass(f, 0.08, 0.95), t, 0.8 + 0.1 * i)
        mx.add(alarm(f * 0.75, f * 0.75, min(0.08, 0.12 - 0.01 * i)), t, 0.6)
    mx.add(sm.fol('frost1', 0.35, tau=0.15), 0, 0.4)
    return mx.x


def shimmer(d=1.0):
    t = s.T(d)
    y = sum(np.sin(2 * np.pi * f * t) * (0.5 + 0.5 * np.sin(2 * np.pi * u(5, 11) * t + u(0, 6))) for f in u(2500, 5500, 14))
    y = s.rms1(y) * 0.6 + 0.5 * s.rms1(s.bp(s.noise(d), 3000, 7000))
    return s.att(y * s.fenv(d, [(0, 0), (0.2, 1), (1, 0)]))


def ice_burst(scale=1.0):
    mx = Mix(1.5)
    d = 0.7 * scale
    mx.add(snow(d, s.dec(d, 0.18 * scale), 4000), 0, 0.5)
    mx.add(sm.fol(f'frost{int(u(1, 3))}', d, fade=0.002), 0, 2.0)
    mx.add(sm.fol('crunch', d, u(0, 1.8), 0, 0.25 * scale), 0, 0.8)
    mx.add(sm.hit('frame_hi', 0, 0, 0.4, 0.08), 0, 0.6)
    mx.add(s.thump(200, 100, 0.06), 0, 0.4)
    mx.add(s.glass(j(1300), 0.1), 0, 0.4)
    tinkle(mx, 0.04, 1.1 * scale, int(30 * scale), 0.4)
    mx.add(shimmer(1.2 * scale), 0.08, 0.25)
    d2 = 1.2 * scale
    mx.add(s.air(d2, 4000, 1200, s.dec(d2, 0.3), 0.8), 0.02, 0.3)
    return mx.x


@cue('ice_kacang.burst', gain=-3.5, pri=88, duck=3, maxVoices=2, cooldown=0.15, space='street', verb=0.15, range=120, low=80)
def _(v):
    return ice_burst(1.0)


@cue('ice_kacang.hit', **dict(HIT, maxVoices=2), note='carries a smaller burst so victims hear it')
def _(v):
    return ice_burst(0.8)


# ---------------- tow line ----------------
def crack(v=0):
    mx = Mix(0.1)
    mx.add(s.lp(sm.hit('slap', v, 0, 0.25, 0.04), 9000), 0, 1)
    n = s.N(0.0008)
    mx.add(np.pad(np.linspace(1, -1, n), (0, 2000)), 0, 0.5)
    return mx.x


@cue('tow_line.use', n=2, gain=-4.5, pri=72, pitchVar=0.6, range=90, note='whip and zipping rope')
def _(v):
    mx = Mix(0.8)
    d = 0.12
    mx.add(s.air(d, 600, 3000, s.arc(d, 0.9)), 0, 0.4)
    mx.add(crack(v), 0.1, 1)
    d2 = 0.6
    sh = s.arc(d2, 0.15, 1.2)
    mx.add(s.fit(sm.fol(['rope2', 'rope1'][v], d2, [0.9, 0.3][v]), s.N(d2)) * sh, 0.11, 1.0)
    mx.add(s.fibers(d2, 3500, 1200, sh), 0.11, 0.35)
    mx.add(s.air(d2, 2500, 900, sh), 0.12, 0.3)
    return mx.x


@cue('tow_line.loop', gain=-6, verb=0, **LOOP, note='creaking rope that tightens over 2.5 s (loops start at t=0)')
def _(v):
    d = 3.0
    mx = Mix(d, True)
    t = s.T(d)
    rise = np.where(t < 2.7, t / 2.7, 1 - (t - 2.7) / 0.3)
    phr = np.clip(0.6 + 0.7 * np.sin(2 * np.pi * 7 * t / d) + 0.3 * s.wob(d, 4, True), 0.15, 1.3)
    mx.add(s.creak(d, 35 + 45 * rise, (650, 1100, 1700, 2500), True) * phr, 0, 1)
    mx.add(s.creak(d, 60 + 60 * rise, (1300, 2100, 3100), True) * phr[::-1].copy(), 0, 0.6)
    # Recorded cord friction, laid down in phrases.
    for i, (n, at) in enumerate([('rope3', 0.1), ('rope1', 0.2), ('rope3', 0.3), ('rope2', 0.8), ('rope1', 0.5)]):
        seg = s.fit(sm.fol(n, 0.8, at, i, fade=0.2), s.N(0.8))
        mx.add(seg * s.arc(0.8, 0.4, 1), i * 0.6, 0.6)
    f = 600 + 600 * rise
    f *= round((f / s.SR).sum()) / (f / s.SR).sum()
    p = 2 * np.pi * np.cumsum(f) / s.SR
    hum = sum(a * np.sin(k * p) for k, a in enumerate([1, 0.8, 0.5, 0.3], 1))
    win = np.clip(np.minimum(t / 0.1, (2.7 - t) / 0.2), 0, 1)
    mx.add(hum * (0.6 + 0.4 * s.wob(d, 3, True)) * s.fit(win, s.N(d)), 0, 0.2)
    return mx.x * (0.75 + 0.35 * rise)


@cue('tow_line.hit', **HIT, note='rubbery fender bonk and rope snap')
def _(v):
    mx = Mix(0.7)
    d = 0.35
    t = s.T(d)
    f = j(420, 0.08) * (1 + 0.6 * np.exp(-t / 0.02))
    bonk = s.osc(f, amps=(1, 0.6, 0.4, 0.2)) * np.exp(-t / 0.06)
    mx.add(s.att(bonk, 0.002, 0.03), 0, 1)
    mx.add(s.wood(j(520), 0.04, 0.6), 0, 0.7)
    mx.add(sm.hit('frame_mute', v, -4, 0.3, 0.06), 0, 0.7)
    mx.add(crack(v), 0.18, 0.6)
    d2 = 0.3
    mx.add(s.air(d2, 3000, 800, s.arc(d2, 0.3)), 0.2, 0.3)
    return mx.x


@cue('tow_line.end', gain=-10, pri=50, pitchVar=0.6, range=70, maxVoices=1, cooldown=0.6, note='line lets go with a puff of spray')
def _(v):
    mx = Mix(0.5)
    mx.add(crack(2), 0, 0.5)
    d = 0.45
    mx.add(sm.fol('squirt', 0.35), 0.02, 0.7)
    mx.add(s.fit(sm.fol('steam', d, 0.1), s.N(d)) * s.dec(d, 0.15), 0.02, 0.5)
    mx.add(s.grain_field(d, 150 * s.dec(d, 0.15), s.bbank(8, 900, 2500, 1)), 0.02, 0.5)
    mx.add(sm.fol('rope3', 0.3, 0.35, tau=0.12), 0, 0.5)
    return mx.x
