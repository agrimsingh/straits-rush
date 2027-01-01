#!/usr/bin/env python3
"""Build every item, race-signal and UI sound, the bank and the review clips.

    python3 tools/audio/items/build.py            full build: assets, bank, metrics, clips
    python3 tools/audio/items/build.py guli ui    render only matching cues (bank untouched)
"""
import json
import os
import shutil
import sys
from multiprocessing import Pool

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'common'))
import aud  # noqa: E402
import clips  # noqa: E402
import items_core  # noqa: E402,F401
import items_more  # noqa: E402,F401
import samples  # noqa: E402
import signals  # noqa: E402,F401
import syn as s  # noqa: E402
from reg import REG  # noqa: E402

OUT = os.path.join(aud.ROOT, 'out', 'audio', 'items')
TARGET = -16.0


def master(x):
    """Reach -16 LUFS momentary, limiting by at most 7 dB. Returns (audio, shortfall dB)."""
    x = s.nrm(x)
    x = np.tanh(x * 1.5) / np.tanh(1.5)
    g = TARGET - aud.lufs_max(x)
    g = min(g, -2.5 - aud.true_peak(x) + 7.0)
    y = s.att(aud.limit(x * 10 ** (g / 20), -2.5), 0, 0.005)
    return y, max(0.0, TARGET - aud.lufs_max(y))


def tame(x):
    """About -3.5 dB shelf above 7 kHz to keep repeated cues from tiring."""
    return 0.67 * x + 0.33 * s.lp(x, 7000)


def finish(c, x):
    x = np.asarray(x, float)
    assert np.isfinite(x).all(), c['id']
    if c['loop']:
        x = s.circ(lambda y: tame(s.lp(s.hp(y, c['low']), 12000)), x)
        if c['verb']:
            x = s.lverb(x, c['verb'], c['space'])
        return aud.norm(x, -18, -2.5, loop=True), 0.0
    x = tame(s.lp(s.hp(x, c['low']), 13000))
    if c['verb']:
        x = s.verb(x, c['verb'], c['space'])
    a = np.abs(x)
    last = np.nonzero(a > a.max() * 0.004)[0][-1]
    n = min(len(x), last + 480)
    if c['cut']:
        n = min(n, s.N(c['cut']))
    x = s.att(x[:n], 0.0005, (0.4 if c['cut'] else 0.15) * n / s.SR if n < 0.5 * s.SR else min(0.4, 0.2 * n / s.SR))
    return master(x)


def encode(rel, y, c):
    e = aud.export(rel, y, loop=c['loop'], kbps=c['kbps'])
    dec = aud.load(os.path.join(aud.ASSETS, e['file']), 1)
    return e, aud.metrics(dec, (e['loopStart'], e['loopEnd']) if c['loop'] else None)


def render(cid):
    c = REG[cid]
    group, name = cid.split('.')
    done = []
    for v in range(c['n']):
        s.seed(f'{cid}/{v}')
        x, deficit = finish(c, c['fn'](v))
        rel = f'item/{group}/{name}{"_" + str(v + 1) if c["n"] > 1 else ""}.mp3'
        for trim in (0, -1.0, -2.0):
            y = x * 10 ** (trim / 20)
            e, met = encode(rel, y, c)
            if met['truePeak'] <= -1:
                break
        done.append([rel, y, e, met, deficit - trim])
    # Level-match variations.
    low = min(d[3]['lufsMaxM'] for d in done)
    res = []
    for rel, y, e, met, deficit in done:
        over = met['lufsMaxM'] - low
        if over > 0.4:
            e, met = encode(rel, y * 10 ** (-over / 20), c)
            deficit += over
        res.append((cid, e, met, deficit))
    return res


def main(filters):
    samples.fetch_all()
    samples.fetch_foley()
    ids = [k for k, c in REG.items() if 'alias' not in c and (not filters or any(f in k for f in filters))]
    if not filters:
        shutil.rmtree(os.path.join(aud.ASSETS, 'item'), ignore_errors=True)
    with Pool(os.cpu_count()) as p:
        res = [r for rs in p.map(render, ids, chunksize=1) for r in rs]
    cues, mets, deficits = {}, {}, {}
    for cid, e, met, dfc in res:
        cues.setdefault(cid, []).append(e)
        deficits.setdefault(cid, []).append(dfc)
        mets[e['file']] = met
    bank = {}
    for cid, c in REG.items():
        src = c.get('alias', cid)
        if src not in cues:
            continue
        o = REG[src]
        # Very short ticks cannot reach -16 LUFS cleanly; hand part of the deficit back in the bank.
        g = round(o['gain'] + min(6.0, float(np.mean(deficits[src]))), 1)
        bank[cid] = aud.cue(cues[src], o['bus'], g, o['pri'], **o['kw'])
    os.makedirs(OUT, exist_ok=True)
    for f, m in mets.items():
        print(f"{f:40s} {m['dur']:5.2f}s {m['lufsMaxM']:6.1f}LU tp{m['truePeak']:6.1f} cr{m['crest']:5.1f} "
              f"c{m['centroid']:5d} fl{m['flatness']:.3f} {list(m['bands'].values())} {m.get('seam', '')}")
    if filters:
        return
    aud.write_bank('items', {'cues': bank})
    with open(os.path.join(OUT, 'metrics.json'), 'w') as f:
        json.dump(mets, f, indent=1)
    clips.make(bank, OUT)


if __name__ == '__main__':
    main(sys.argv[1:])
