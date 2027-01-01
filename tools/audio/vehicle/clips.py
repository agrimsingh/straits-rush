#!/usr/bin/env python3
"""Fixed demo scenarios mixed from the rendered bank at one shared gain. usage: clips.py <outdir>"""
import json
import os
import sys

import numpy as np

import dsp as d
from dsp import N, aud
import spectro  # noqa: E402  (path set by dsp)

bank = json.load(open(os.path.join(aud.ROOT, 'src/audio/banks/vehicle.json')))
_c = {}


def smp(e):
    if e['file'] not in _c:
        x = aud.load(os.path.join(aud.ASSETS, e['file']), 1).astype(float)
        _c[e['file']] = x[N(e['loopStart']):N(e['loopEnd'])] if 'loopStart' in e else x
    return _c[e['file']]


def read(x, rate):
    pos = (np.cumsum(rate) - rate) % len(x)
    return np.interp(pos, np.arange(len(x) + 1), np.append(x, x[0]))


def _shape(x, cyc):
    per = len(x) / cyc
    b = ((np.arange(len(x)) / per) % 1 * 64).astype(int)
    sh = np.bincount(b, x, 64) / np.maximum(1, np.bincount(b, minlength=64))
    ex = (sh ** 2).mean() + 1e-12
    return sh / np.sqrt(ex), min(1.0, ex / (x ** 2).mean())


def engine(u, load, name='quayside'):
    """Mirrors the runtime mixer: log-interpolated pitch from the on layers, narrowed crossfades,
    layers aligned on the firing cycle and correlation-aware gains."""
    e = bank['engines'][name]
    width = e.get('crossfade', 0.4)
    on = [l for l in e['layers'] if l['load'] == 'on']
    target = np.exp(np.interp(u, [l['rpm'] for l in on], np.log([l['hz'] for l in on])))
    phase = np.cumsum(target) / d.SR  # shared firing phase
    ref = None
    out = np.zeros(len(u))
    for kind, w in (('on', load), ('off', 1 - load)):
        L = [l for l in e['layers'] if l['load'] == kind]
        us = np.array([l['rpm'] for l in L])
        i = np.clip(np.searchsorted(us, u) - 1, 0, len(us) - 2)
        t = np.clip(((u - us[i]) / (us[i + 1] - us[i]) - 0.5) / width + 0.5, 0, 1)
        t = t * t * (3 - 2 * t)
        for j, l in enumerate(L):
            x = smp(l['sample'])
            cyc = round(l['hz'] * len(x) / d.SR)
            sh, strength = _shape(x, cyc)
            if ref is None:
                ref, rs = sh, strength
            c = [np.mean(ref * np.roll(sh, -k)) for k in range(64)]
            k = int(np.argmax(c))
            corr = float(np.clip(c[k] * np.sqrt(strength * rs), 0, 1))
            gx, gy = np.cos(t * np.pi / 2), np.sin(t * np.pi / 2)
            norm = 1 / np.sqrt(1 + 2 * corr * gx * gy)
            g = np.where(i == j, gx, 0) + np.where(i + 1 == j, gy, 0)
            if not g.any():
                continue
            pos = ((phase + k / 64) / cyc * len(x)) % len(x)
            out += np.interp(pos, np.arange(len(x) + 1), np.append(x, x[0])) * g * norm * np.sqrt(w) * d.db(l.get('gain', 0))
    return out * d.db(e['gain'])


def shot(y, cid, at, v=0):
    c = bank['cues'].get(cid)
    if c:
        d.mix(y, smp(c['samples'][v % len(c['samples'])]), at, d.db(c['gain']))


def loop(y, cid, a, b, f=0.12):
    c = bank['cues'].get(cid)
    if c:
        n = N(b - a)
        d.mix(y, d.fade(read(smp(c['samples'][0]), np.ones(n)), f, f), a, d.db(c['gain']))


def curve(n, pts):
    return d.env(n, pts)


def drive(dur, pts, load=None, name='quayside'):
    n = N(dur)
    return engine(curve(n, pts), curve(n, load or [(0, 0.9), (dur, 0.9)]), name)


def sweep():
    pts, t = [(0, 0.04), (2, 0.04)], 2.0
    load = [(0, 0), (1.9, 0), (2.1, 1)]
    shifts = []
    for g, dur in enumerate((1.8, 2.2, 2.6, 3.0)):
        top = 0.68 + 0.02 * g
        pts += [(t + dur, top), (t + dur + 0.15, 0.39 + 0.03 * g)]
        load += [(t + dur, 1), (t + dur + 0.05, 0.2), (t + dur + 0.15, 0.2), (t + dur + 0.2, 1)]
        shifts.append(t + dur)
        t += dur + 0.15
    pts[-1] = (t, 0.74)
    load = load[:-1] + [(40, 0)]
    pts += [(t + 5, 0.04), (t + 6, 0.04)]
    y = drive(t + 6, pts, load)
    for i, s in enumerate(shifts[:-1]):
        shot(y, 'drive.shift', s, i)
    shot(y, 'drive.overrun', shifts[-1])
    return d.fade(y, 0.2, 0.4)


def drift():
    y = drive(14, [(0, .6), (1, .64), (1.4, .67), (4.8, .64), (5.1, .92), (7.4, .9), (8.2, .62), (8.5, .9), (9.0, .88), (9.8, .62),
                   (10.8, .62), (11.1, .95), (11.9, .94), (12.8, .62), (14, .62)])
    loop(y, 'drive.tyre', 0, 14)
    loop(y, 'drive.wind', 0, 14)
    shot(y, 'drive.hop', 1.0)
    shot(y, 'drive.hopland', 1.35)
    shot(y, 'drift.start', 1.35)
    loop(y, 'drift.loop', 1.35, 4.8)
    for i, (a, b) in enumerate([(2.2, 3.15), (3.15, 4.1), (4.1, 4.8)]):
        shot(y, f'drift.tier.{i + 1}', a)
        loop(y, f'drift.charge.{i + 1}', a, b, 0.05)
    for c, a, dur in [('boost.drift.3', 4.8, 2.6), ('boost.drift.1', 8.2, 0.62), ('boost.pad', 10.8, 1.0)]:
        shot(y, c, a)
        loop(y, 'boost.loop', a, a + dur)
        loop(y, 'drive.boostwind', a, a + dur, 0.2)
        shot(y, 'boost.end', a + dur)
    return d.fade(y, 0.2, 0.4)


def seq(items, gap=1.6):
    y = d.buf(gap * len(items) + 1.5)
    for i, c in enumerate(items):
        shot(y, c, 0.2 + i * gap, i)
    return y


HITS = ['hit.bump.light', 'hit.wall.light', 'hit.bump.heavy', 'hit.wall.heavy', 'drive.land', 'drive.land.hard']


def impacts():
    a = seq(HITS)
    b = drive(len(a) / d.SR, [(0, .62), (20, .62)])
    loop(b, 'drive.tyre', 0, len(a) / d.SR)
    for i, c in enumerate(HITS):
        shot(b, c, 0.2 + i * 1.6, i + 1)
    return np.concatenate([a, d.fade(b, 0.2, 0.4)])


def solos():
    names = ['drive.skid', 'drift.loop', 'drift.charge.1', 'drift.charge.2', 'drift.charge.3']
    y = d.buf(len(names) * 6.6)
    for i, c in enumerate(names):
        loop(y, c, i * 6.6, i * 6.6 + 6.4)
    return y


def water():
    y = drive(16, [(0, .62), (6, .62), (8, .1), (11, .1), (12.5, .62), (16, .62)], [(0, .9), (6, .9), (6.3, 0), (11, 0), (11.2, .9), (16, .9)])
    shot(y, 'water.enter', 0.5)
    loop(y, 'water.wake', 0.6, 7.5, 0.4)
    shot(y, 'water.hop', 2.0)
    loop(y, 'water.skid', 3.0, 5.5)
    loop(y, 'water.idle', 7.0, 11.8, 0.6)
    shot(y, 'water.land', 12.5)
    loop(y, 'water.wake', 12.6, 14.6)
    shot(y, 'water.exit', 14.5)
    return d.fade(y, 0.2, 0.4)


def traversal():
    y = drive(20, [(0, .62), (11, .62), (12, .4), (16, .4), (17, .62), (20, .62)])
    loop(y, 'drive.grass', 0, 2)
    loop(y, 'drive.dirt', 2, 3.5)
    shot(y, 'rail.on', 3.5)
    loop(y, 'rail.loop', 3.5, 7)
    shot(y, 'rail.off', 7)
    shot(y, 'wallride.on', 7.6)
    loop(y, 'wallride.loop', 7.6, 10.6)
    shot(y, 'wallride.off', 10.6)
    shot(y, 'drive.takeoff', 11)
    shot(y, 'glide.open', 11.3)
    loop(y, 'glide.loop', 11.5, 16.5, 0.3)
    shot(y, 'glide.close', 16.4)
    shot(y, 'drive.land', 17)
    loop(y, 'drive.kerb', 17.5, 19.5)
    return d.fade(y, 0.2, 0.4)


def karts():
    parts = []
    for name in bank['engines']:
        y = drive(4.5, [(0, .05), (0.6, .05), (2.2, .72), (2.35, .45), (3.3, .65), (4.5, .3)],
                  [(0, 0), (0.55, 0), (0.65, 1), (2.2, 1), (2.25, .2), (2.35, .2), (2.4, 1), (3.4, 1), (3.5, 0), (4.5, 0)], name)
        parts += [d.fade(y, 0.15, 0.3), d.buf(0.4)]
    return np.concatenate(parts)


def rescue():
    y = d.buf(5)
    shot(y, 'rescue.horn', 0.2)
    loop(y, 'rescue.rotor', 0.2, 4.2, 0.4)
    shot(y, 'rescue.attach', 0.9)
    shot(y, 'rescue.release', 3.2)
    return y


CLIPS = {
    'engine-sweep': sweep,
    'drift': drift,
    'impacts': impacts,
    'tiers': lambda: seq(['drift.tier.1', 'drift.tier.2', 'drift.tier.3']),
    'loops': solos,
    'water': water,
    'traversal': traversal,
    'karts': karts,
    'rescue': rescue,
    'boosts': lambda: seq(['boost.launch', 'launch.stall', 'boost.drift.2', 'boost.item', 'boost.trick', 'boost.draft', 'boost.small'], 2.2),
}
GAIN_DB = 4.0  # one fixed gain for every clip, so relative levels match the game


def render_all(out):
    os.makedirs(os.path.join(out, 'clips'), exist_ok=True)
    os.makedirs(os.path.join(out, 'spec'), exist_ok=True)
    bank.update(json.load(open(os.path.join(aud.ROOT, 'src/audio/banks/vehicle.json'))))
    _c.clear()
    for k, f in CLIPS.items():
        x = f() * d.db(GAIN_DB)
        tp = aud.true_peak(x)
        if tp > -1:
            print('clip over -1 dBTP:', k, round(tp, 1))
        w = os.path.join(out, 'clips', k + '.wav')
        aud.save_wav(w, x)
        m = w[:-4] + '.mp3'
        aud._ff(['-i', w, '-b:a', '128k', '-id3v2_version', '0', '-map_metadata', '-1', m])
        os.remove(w)
        spectro.render(m, os.path.join(out, 'spec', k + '.jpg'))


if __name__ == '__main__':
    render_all(sys.argv[1])
