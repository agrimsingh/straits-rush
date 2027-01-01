#!/usr/bin/env python3
"""Render every vehicle sound and write src/audio/banks/vehicle.json.

    python3 tools/audio/vehicle/build.py            # everything, plus metrics, demo clips and spectrograms
    python3 tools/audio/vehicle/build.py --only hit.  # re-render matching cues (bank left alone)

Assets go to $AUDIO_ASSETS/veh (default public/__cursor/assets/audio/veh).
Metrics, clips and spectrograms go to out/audio/vehicle/.
"""
import argparse
import json
import os
import shutil
from multiprocessing import Pool

import numpy as np

import clips
import dsp as d
import engine
import cues_drive  # noqa: F401  (registers cues)
import cues_hit  # noqa: F401
import cues_travel  # noqa: F401
import rec
from reg import CUES

aud = d.aud
OUT = os.path.join(aud.ROOT, 'out', 'audio', 'vehicle')


def export(rel, x, loop, kbps):
    target = (-18 if loop else -16) + 0.4  # offsets the encoder's loss
    ceil = -2.0
    for _ in range(4):
        y = aud.norm(x, target, ceil, loop=loop, short=not loop)
        e = aud.export(rel, y, loop, kbps)
        z = aud.load(os.path.join(aud.ASSETS, rel), 1)
        m = aud.metrics(z, (e['loopStart'], e['loopEnd']) if loop else None)
        if m['truePeak'] <= -1.1:
            break
        ceil -= m['truePeak'] + 1.3
    return e, m


def job(j):
    if j[0] == 'eng':
        _, name, i, load = j
        u = engine.steps(name, load)[i]
        x, hz = engine.render(engine.ENGINES[name], name, u, load == 'on')
        e, m = export(f'veh/eng/{name}-{load}-{i}.mp3', x, True, 96)
        return ('eng', name), {'rpm': u, 'load': load, 'sample': e, 'hz': round(hz, 4), 'gain': engine.layer_gain(u, load == 'on')}, e['file'], m
    _, cid, v = j
    c = CUES[cid]
    x = np.asarray(c['fn'](d.rng(f'{cid}/{v}'), v), float)
    x = d.hp(x, 30, 2, True) if c['loop'] else d.finish(x)
    base = cid.replace('.', '-')
    rel = f'veh/sfx/{base}-{v + 1}.mp3' if c['var'] > 1 else f'veh/sfx/{base}.mp3'
    e, m = export(rel, x, c['loop'], c['kbps'])
    return ('cue', cid), e, rel, m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    a = ap.parse_args()
    jobs = [('eng', n, i, l) for n in engine.ENGINES for l in ('on', 'off') for i in range(len(engine.steps(n, l)))]
    jobs += [('cue', c, v) for c, s in CUES.items() for v in range(s['var'])]
    jobs = [j for j in jobs if j[1].startswith(tuple(a.only.split(',')))]
    if not a.only:
        shutil.rmtree(os.path.join(aud.ASSETS, 'veh'), ignore_errors=True)
    rec.fetch_all()
    with Pool(min(8, os.cpu_count() or 2)) as p:
        res = p.map(job, jobs, chunksize=1)
    os.makedirs(OUT, exist_ok=True)
    metrics = {f: m for _, _, f, m in res}
    for f, m in metrics.items():
        if m.get('seam', 0) > 1.5 or m['truePeak'] > -1:
            print('check', f, m.get('seam'), m['truePeak'])
        if a.only:
            print(f, m['dur'], m['lufs'], m['lufsMaxM'], m['truePeak'], m['centroid'], list(m['bands'].values()), m.get('seam', ''))
    size = sum(os.path.getsize(os.path.join(aud.ASSETS, f)) for f in metrics)
    print(f'{len(metrics)} files, {size / 1e6:.2f} MB')
    if a.only:
        return
    bank = {'engines': {}, 'cues': {}}
    for (kind, key), e, _, _ in res:
        if kind == 'eng':
            bank['engines'].setdefault(key, {'layers': [], 'gain': -5, 'crossfade': 0.35})['layers'].append(e)
        else:
            c = CUES[key]
            bank['cues'].setdefault(key, aud.cue([], 'sfx', c['gain'], c['pri'], **c['kw']))['samples'].append(e)
    aud.write_bank('vehicle', bank)
    with open(os.path.join(OUT, 'metrics.json'), 'w') as f:
        json.dump(metrics, f, indent=1)
    clips.render_all(OUT)


if __name__ == '__main__':
    main()
