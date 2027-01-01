"""Collisions with barriers and other karts."""
import numpy as np

import dsp as d
import layers as ly
import rec
from dsp import N
from reg import cue

MUD = [(20, -30), (60, -8), (110, 0), (300, -3), (600, 0), (1800, 3), (4500, 3), (12000, -3)]
HIT = dict(pitchVar=1.0, gainVar=1.5, maxVoices=3, cooldown=0.12, reverb=0.12)


def _out(y):
    return d.room(d.eq(y, MUD), 0.18)


def grind(r, n, lo=400, hi=3500, tau=0.02, loop=True):
    """Metal dragged over a hard surface: pressure-modulated friction exciting panel modes."""
    press = np.clip(0.8 + 0.35 * d.wobble(r, n, 8, 1) + 0.35 * d.wobble(r, n, 150, 30), 0, 2.5)
    exc = d.white(r, n) * press
    ir = d.modal(r, tau * 5, d.plate(r, lo, hi, 24, tau, tau * 0.5, -0.3))
    ring = d.un(d.conv(exc, ir, loop)[:n])
    return d.un(ring + 0.6 * d.un(d.bp(exc, lo, hi * 1.5, 2, loop)))


def _wall(r, v, heavy):
    h = 1.6 if heavy else 1.0
    k = [0.92, 1.08, 1.0][v] * r.uniform(0.97, 1.03)
    y = d.buf(1.4 if heavy else 0.7)
    d.mix(y, ly.rubber_hit(r, 110 * k, 0.045 * h), 0, 0.8)
    d.mix(y, rec.hit(f'tom{v % 2 + 1}', -3, 0.4, 0.06 * h), 0, 0.7)
    d.mix(y, d.burst(r, 0.1, 0.008 * h, 500, 7000, 0.0003), 0, 0.5)
    d.mix(y, d.pk(d.modal(r, 0.4, d.plate(r, 180, 1800, 20, 0.03 * h, 0.01, -0.3))), 0, 0.6)
    d.mix(y, d.pk(d.modal(r, 0.8, d.plate(r, 380 * k, 3800, 22, 0.12 * h, 0.04, -0.5))), 0.002, 0.3 * h)
    d.mix(y, rec.hit(f'cage{v % 2 + 1}', -4 + 2 * v, 0.6 * h, 0.08 * h), 0.002, 0.6)
    d.mix(y, ly.chassis(r, h, 0.05 * h, 140 * k), 0.003, 0.5)
    n = N(0.35 * h)
    d.mix(y, ly.scrub(r, n, 500, 5000, 1500, False) * d.dec(n, 0.07 * h, 0.01), 0.01, 0.16)
    d.mix(y, d.pk(d.rattle(r, 0.7, int(18 * h), (600, 4000), 0.012, 0.3 * h, 0.12 * h)), 0.02, 0.3 * h)
    if heavy:
        d.mix(y, rec.hit('thump', -1 + 2 * v, 0.9, 0.2), 0, 0.9)
        d.mix(y, rec.hit('bdrum', 3, 0.5, 0.1), 0, 0.6)
        d.mix(y, ly.rubber_hit(r, 95 * k, 0.06), r.uniform(0.05, 0.08), 0.7)
        d.mix(y, d.burst(r, 0.6, 0.1, 150, 2500, 0.003), 0.01, 0.35)
        d.mix(y, d.fade(rec.hit('clonk', -3 + 3 * v, 1.0, 0.25), 0, 0.4), 0.04, 0.5)
        d.mix(y, d.pk(d.modal(r, 1.0, d.plate(r, 90, 600, 12, 0.15, 0.06))), 0, 0.4)
    return _out(d.satp(y, 1.6 if heavy else 1.3))


def _bump(r, v, heavy):
    """Kart on kart: rubber bumpers and hollow composite panels."""
    h = 1.5 if heavy else 1.0
    k = [0.88, 1.0, 1.15][v]
    y = d.buf(1.0 if heavy else 0.5)
    d.mix(y, ly.rubber_hit(r, 150 * k, 0.035 * h), 0, 0.6)
    d.mix(y, d.pk(d.modal(r, 0.4, [(f * k, t * h, a) for f, t, a in
                                  [(420, .035, 1), (610, .03, .9), (870, .022, .7), (1180, .015, .5), (1900, .008, .25)]])), 0.001, 1.0)
    d.mix(y, rec.hit(f'plast{v % 2 + 1}', -7 + 2 * v, 0.35, 0.06 * h), 0, 0.7)
    d.mix(y, d.burst(r, 0.12, 0.012 * h, 400, 3500), 0, 0.3)
    d.mix(y, ly.rubber_hit(r, 170 * k, 0.03), 0.025 + 0.015 * v, 0.4)
    d.mix(y, d.pk(d.rattle(r, 0.5, int(12 * h), (500, 2800), 0.01, 0.2 * h, 0.1 * h)), 0.02, 0.25 * h)
    if heavy:
        d.mix(y, rec.hit(f'tom{v % 2 + 1}', -4 + 2 * v, 0.4, 0.08), 0, 0.8)
        d.mix(y, rec.hit(['mbox', 'tool', 'cage2'][v], -5, 0.6, 0.12), 0.005, 0.6)
        d.mix(y, ly.chassis(r, 1.3, 0.07, 160 * k), 0.005, 0.5)
        d.mix(y, d.burst(r, 0.08, 0.01, 1200, 6000), 0, 0.3)
        n = N(0.4)
        d.mix(y, ly.scrub(r, n, 400, 3500, 1200, False) * d.dec(n, 0.1, 0.01), 0.02, 0.15)
    return _out(d.satp(y, 1.4))


cue('hit.wall.light', gain=-7, pri=65, var=3, range=60, **HIT)(lambda r, v: _wall(r, v, False))
cue('hit.wall.heavy', gain=-3.5, pri=80, var=2, range=80, duck=2, **HIT)(lambda r, v: _wall(r, v, True))
cue('hit.bump.light', gain=-7, pri=65, var=3, range=50, **HIT)(lambda r, v: _bump(r, v, False))
cue('hit.bump.heavy', gain=-4.5, pri=78, var=3, range=70, duck=1.5, **HIT)(lambda r, v: _bump(r, v, True))


@cue('hit.scrape', gain=-9, pri=60, loop=True, maxVoices=2, range=50)
def scrape(r, v):
    n = N(2.4)
    y = grind(r, n, 500, 4000, 0.05) + 0.6 * rec.cloud(r, 'brush', n, 0.2, 3, -6, 2) + 0.4 * rec.cloud(r, 'bristle', n, 0.2, 3, 0, 2)
    return d.comp(d.lp(y, 7000, 2, True), 3, 3, rel=0.04, loop=True)


@cue('hit.knock', gain=-4.5, pri=80, maxVoices=3, pitchVar=1, cooldown=0.3, range=70, duck=1.5, reverb=0.12)
def knock(r, v):
    y = d.buf(1.2)
    d.mix(y, rec.hit('bdrum', 4, 0.5, 0.1), 0, 1.0)
    d.mix(y, ly.rubber_hit(r, 140, 0.07), 0, 1.0)
    d.mix(y, ly.chassis(r, 1.3, 0.07, 200), 0, 0.7)
    d.mix(y, rec.hit('tom1', 0, 0.4, 0.08), 0, 0.9)
    d.mix(y, rec.hit('plast2', -6, 0.6, 0.15), 0, 0.7)
    d.mix(y, rec.hit('cage1', -2, 0.7, 0.15), 0.005, 0.6)
    d.mix(y, d.burst(r, 0.1, 0.012, 600, 6000), 0, 0.5)
    n = N(0.9)
    t = d.T(n)
    s = ly.squeal(r, n, 0, 0.03, 0.014, 0, False, 1150 - 300 * t + 80 * np.sin(2 * np.pi * 3 * t))
    d.mix(y, s * d.env(n, [(0, 0), (0.1, 1), (0.9, 0)]), 0.08, 0.12)
    return _out(d.satp(y, 1.5))


@cue('hit.spin', gain=-8, pri=70, loop=True, maxVoices=2, range=50)
def spin(r, v):
    n = N(2.0)
    rot = 5  # 2.5 turns a second
    sw = 0.6 + 0.4 * d.lfo(n, rot)
    s = ly.squeal(r, n, 0, 0.03, 0.014, 0.3, True, 1050 * (1 + 0.05 * d.lfo(n, rot, 0.25)))
    w = d.un(d.sweep_noise(r, n, 900 * (1 + 0.4 * d.lfo(n, rot)), 0.8, True))
    return (s + 0.7 * w + 0.5 * ly.road(r, n, 700, 1, 0.4)) * sw
