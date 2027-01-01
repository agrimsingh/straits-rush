"""Fixed review scenarios. Every cue plays at its bank gain; one shared gain for all clips."""
import os
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache

import numpy as np

import aud
import samples as sm
import spectro
import syn as s
from reg import REG

CLIP_GAIN = 2.0
STEPS = [0, 2, 4, 5, 7, 9]  # COIN_STEPS in src/audio/drive/driver.ts
A = ['kopi_boost', 'takraw_ball', 'homing_kite', 'durian_trap', 'sky_toll']
B = ['showtime', 'chope_lane', 'guli_tin', 'ice_kacang', 'tow_line']
ORDER = ['use', 'loop', 'bounce', 'windup', 'burst', 'hit', 'block', 'end']


@lru_cache(None)
def pcm(f):
    return aud.load(os.path.join(aud.ASSETS, f), 1).astype(float)


class Clip:
    def __init__(self, bank):
        self.bank, self.mx, self.t, self.idx, self.n = bank, s.Mix(1), 0.3, [], {}

    def play(self, cid, at=None, semis=0, gap=0.35):
        c = self.bank[cid]
        i = self.n.get(cid, 0)
        self.n[cid] = i + 1
        e = c['samples'][i % len(c['samples'])]
        x = pcm(e['file'])
        label = cid + (f' #{i % len(c["samples"]) + 1}' if len(c['samples']) > 1 else '')
        if 'loopStart' in e:
            a, b = round(e['loopStart'] * s.SR), round(e['loopEnd'] * s.SR)
            x = s.att(np.concatenate([x[a:b], x[a:b]]), 0.01, 0.05)
            label += f' (loop x2, seam at {(self.t if at is None else at) + e["dur"]:.2f}s)'
        if semis:
            x = sm.shift(x, semis)
        if cid == 'guli.get':
            label += f' +{semis} st'
        t = self.t if at is None else at
        self.mx.add(x * 10 ** (c['gain'] / 20), t, 1, raw=True)
        self.idx.append(f'{int(t // 60)}:{t % 60:05.2f}  {label}')
        if at is None:
            self.t = t + len(x) / s.SR + gap
        return t + len(x) / s.SR

    def seq(self, *ids, gap=0.35):
        for c in ids:
            self.play(c, gap=gap)


def items(bank, group):
    c = Clip(bank)
    for it in group:
        for k in ORDER:
            cid = f'{it}.{k}'
            if cid in bank and 'alias' not in REG[cid]:
                reps = 2 if k in ('bounce', 'hit') and len(bank[cid]['samples']) > 1 else 1
                for _ in range(reps):
                    c.play(cid, gap=0.25)
        c.t += 0.7
    return c


def make(bank, out):
    cl = {}
    g = cl['guli'] = Clip(bank)
    for i in range(1, 10):
        g.play('guli.get', at=0.3 + (i - 1) * 0.22, semis=STEPS[int(np.floor((i - 1) / 9 * 5 + 0.5))])
    g.play('guli.full', at=0.3 + 9 * 0.22)
    g.idx.append('(the tenth pickup is guli.full, as in the runtime)')
    g.t = 4.6
    g.seq('guli.get', 'guli.full', 'guli.lost', 'guli.lost', gap=0.5)

    p = cl['pickup'] = Clip(bank)
    p.play('pickup.get', at=0.3)
    e = p.play('pickup.roll', at=0.45)
    p.t = e
    p.seq('pickup.granted', 'pickup.shift', 'pickup.double', 'pickup.get', gap=0.5)

    cl['items-a'] = items(bank, A)
    cl['items-b'] = items(bank, B)
    cl['items-b'].seq('hit.light', 'hit.medium', 'hit.heavy', 'hit.severe', 'item.lost', 'item.poof', gap=0.4)

    w = cl['warnings'] = Clip(bank)
    w.seq('threat.warn', *[k for k in ['homing_kite.warn', 'sky_toll.warn', 'showtime.warn', 'ice_kacang.warn']], gap=0.5)
    t = w.t + 0.3  # approach as the driver plays it
    w.play('homing_kite.warn', at=t)
    t += 1.0
    for urg in (0.5, 0.65, 0.8, 0.95):
        w.play('threat.warn', at=t, semis=round(urg * 3))
        t += 1.2 - urg * 0.6
    w.t = t + 0.5
    w.seq('sky_toll.windup', 'race.wrongway', gap=0.5)

    r = cl['race'] = Clip(bank)
    for i in range(3):
        r.play('race.count', at=0.3 + i)
    r.t = r.play('race.go', at=3.3) + 0.5
    r.seq('race.overtake', 'race.overtaken', 'race.lap', 'race.wrongway', 'race.final', gap=0.5)

    ui = cl['ui'] = Clip(bank)
    ui.seq('ui.move', 'ui.move', 'ui.move', 'ui.move', gap=0.15)
    ui.t += 0.3
    ui.seq('ui.select', 'ui.back', 'ui.tab', 'ui.toggle', 'ui.toggle', 'ui.error', gap=0.35)
    for k, n, st in (('ui.slider', 10, 0.07), ('ui.count', 10, 0.07), ('ui.points', 7, 0.125)):
        for i in range(n):
            ui.play(k, at=ui.t + i * st)
        ui.t += 1.3
    ui.seq('ui.pause', 'ui.resume', 'ui.start', 'ui.unlock', gap=0.45)

    for d in ('clips', 'spec'):
        os.makedirs(os.path.join(out, d), exist_ok=True)

    def one(name):
        x = np.pad(cl[name].mx.x, (0, s.N(0.3))) * 10 ** (CLIP_GAIN / 20)
        assert np.abs(x).max() < 1
        f = os.path.join(out, 'clips', name + '.mp3')
        aud._ff(aud._raw(aud._f32(x)) + ['-c:a', 'libmp3lame', '-b:a', '160k', '-id3v2_version', '0', '-map_metadata', '-1', f],
                aud._f32(x).tobytes())
        spectro.render(f, os.path.join(out, 'spec', name + '.jpg'))

    with ThreadPoolExecutor(7) as ex:
        list(ex.map(one, cl))
    with open(os.path.join(out, 'index.md'), 'w') as f:
        f.write(f'# Clip index\n\nEvery cue at its bank gain, plus a fixed +{CLIP_GAIN:g} dB on all clips.\n')
        f.write('Variants alternate. Per-item `.warn` cues are in `warnings`.\n')
        for k, c in cl.items():
            f.write(f'\n## {k}.mp3\n\n```\n' + '\n'.join(c.idx) + '\n```\n')
    with open(os.path.join(out, 'cues.md'), 'w') as f:
        f.write('| cue | files | s | gain | notes |\n|---|---|---|---|---|\n')
        for k, c in bank.items():
            tag = ' (loop)' if 'loopStart' in c['samples'][0] else ''
            key = ' [keyed]' if 'keyRoot' in c else ''
            f.write(f"| {k}{tag} | {len(c['samples'])} | {c['samples'][0]['dur']:.2f} | {c['gain']:g} | {REG[k]['note']}{key} |\n")
