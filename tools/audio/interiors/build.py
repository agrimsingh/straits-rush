"""Render the interiors bank. `python3 tools/audio/interiors/build.py [prefix ...]`"""
import json
import os
import sys
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
from common import CUES  # noqa: E402
from dsp import aud, hp, mo, st, fade  # noqa: E402
import rooms, steps  # noqa: E402,F401

OUT = os.path.join(aud.ROOT, 'out', 'audio', 'interiors')


def short(name):
    return name[4:] if name.startswith('amb.') else name


def render(job):
    name, i = job
    c = CUES[name]
    x = np.nan_to_num(np.asarray(c['fn'](i), np.float64))
    x = hp(st(x) if c['loop'] else mo(x), 30, 2, c['loop'])
    if c['loop']:
        x = min((np.roll(x, k * 9973, axis=0) for k in range(8)), key=lambda z: aud.seam(mo(z)))
    fam, cue = short(name).split('.')
    rel = f'amb2/{fam}/{cue}' + (f'_{i + 1}' if c['n'] > 1 else '') + '.mp3'
    ceil = -2.5
    for _ in range(3):
        y = aud.norm(x, -20, ceil, loop=True) if c['loop'] else aud.norm(fade(x, 0.002, 0.03), -16, ceil, short=True)
        e = aud.export(rel, y, c['loop'], 112 if c['loop'] else 80)
        d = aud.load(os.path.join(aud.ASSETS, rel), 2 if c['loop'] else 1)
        if aud.true_peak(d) <= -1.1:
            break
        ceil -= 1.5
    return name, e, aud.metrics(d, (e['loopStart'], e['loopEnd']) if c['loop'] else None)


def main(sel):
    names = [n for n in CUES if not sel or any(short(n).startswith(s) for s in sel)]
    with Pool(8) as p:
        res = p.map(render, [(n, i) for n in names for i in range(CUES[n]['n'])], chunksize=1)
    bp, mp = os.path.join(aud.ROOT, 'src/audio/banks/interiors.json'), os.path.join(OUT, 'metrics.json')
    os.makedirs(OUT, exist_ok=True)
    cues = json.load(open(bp))['cues'] if sel else {}
    met = json.load(open(mp)) if sel and os.path.exists(mp) else {}
    for n in names:
        c = CUES[n]
        cues[n] = aud.cue([e for k, e, _ in res if k == n], c['bus'], c['gain'], **c['kw'])
    for n, e, m in res:
        met[e['file']] = m
        flag = ' !!' if m.get('seam', 0) > 1.5 or m['truePeak'] > -1 or (CUES[n]['loop'] and m['lufs'] < -21) else ''
        print(f"{e['file']:30} {m['dur']:5.1f}s {m['lufs']:6.1f} tp {m['truePeak']:5.1f} cen {m['centroid']:5} lra {m['lra']:4} seam {m.get('seam', '-')}{flag}")
    aud.write_bank('interiors', {'cues': dict(sorted(cues.items()))})
    json.dump(met, open(mp, 'w'), indent=1)
    files = [e['file'] for c in cues.values() for e in c['samples']]
    print(f'{len(cues)} cues, {len(files)} files, {sum(os.path.getsize(os.path.join(aud.ASSETS, f)) for f in files) / 1e6:.2f} MB')


if __name__ == '__main__':
    main(sys.argv[1:])
