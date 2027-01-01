"""Render the ambience bank. `python3 tools/audio/ambience/build.py [prefix ...]`"""
import json
import os
import sys
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
from dsp import aud, hp, mo, st, fade, N  # noqa: E402
from reg import CUES  # noqa: E402
import cues_transit, cues_people, cues_city, cues_nature  # noqa: E402,F401

OUT = os.path.join(aud.ROOT, 'out', 'audio', 'ambience')
# dB added to cue gains by prefix (first match wins). Distinctive local sounds sit forward; beds stay under.
TRIMS = [('crowd.cheer', 3), ('hawker.', 2), ('water.', 2), ('bird.', 2), ('mrt.chime', 1), ('crowd.', 1),
         ('mrt.', 0), ('cross.', 0), ('nature.', 0), ('rain.', -3), ('mobile.', -2), ('step.', 0), ('', -1)]
BEDS = {'city.day': -2, 'city.night': -2, 'bird.canopy': -1, 'nature.night': -1}


def trim(short):
    return BEDS[short] if short in BEDS else next(g for p, g in TRIMS if short.startswith(p))


def short(name):
    return name[4:] if name.startswith('amb.') else name


def render(job):
    name, i = job
    c = CUES[name]
    x = np.nan_to_num(np.asarray(c['fn'](i), np.float64))
    x = st(x) if c['bed'] else mo(x)
    x = hp(x, 30, 2, c['loop'])
    if c['loop']:  # start the cycle where the wrap is least exposed
        for k in range(12):
            z = np.roll(x, k * 9973, axis=0)
            if aud.seam(mo(z)) < 0.8:
                x = z
                break
    fam, cue = short(name).split('.')
    rel = f'amb/{fam}/{cue}' + (f'_{i + 1}' if c['n'] > 1 else '') + '.mp3'
    kbps = 96 if c['bed'] else 80
    ceil = -2.5
    for _ in range(3):
        y = aud.norm(x, -20, ceil, loop=True) if c['loop'] else aud.norm(fade(x, 0.003, 0.05), -16, ceil, short=True)
        e = aud.export(rel, y, c['loop'], kbps)
        d = aud.load(os.path.join(aud.ASSETS, rel), 2 if c['bed'] else 1)
        if aud.true_peak(d) <= -1.1:
            break
        ceil -= 1.5
    m = aud.metrics(d, (e['loopStart'], e['loopEnd']) if c['loop'] else None)
    return name, i, e, m


def main(sel):
    names = [n for n in CUES if not sel or any(short(n).startswith(s) for s in sel)]
    jobs = [(n, i) for n in names for i in range(CUES[n]['n'])]
    with Pool(8) as p:
        res = p.map(render, jobs, chunksize=1)
    bp = os.path.join(aud.ROOT, 'src/audio/banks/ambience.json')
    mp = os.path.join(OUT, 'metrics.json')
    os.makedirs(OUT, exist_ok=True)
    cues = json.load(open(bp))['cues'] if sel else {}
    met = json.load(open(mp)) if sel and os.path.exists(mp) else {}
    for n in names:
        c = CUES[n]
        cues[n] = aud.cue([e for k, _, e, _ in res if k == n], 'ambience', c['gain'] + trim(short(n)), **c['kw'])
    for n, i, e, m in res:
        met[e['file']] = m
        flag = ' !!' if m.get('seam', 0) > 1.5 or m['truePeak'] > -1 or (CUES[n]['loop'] and m['lufs'] < -21) else ''
        print(f"{e['file']:32} {m['dur']:5.1f}s {m['lufs']:6.1f} tp {m['truePeak']:5.1f} cen {m['centroid']:5} lra {m['lra']:4} seam {m.get('seam', '-')}{flag}")
    aud.write_bank('ambience', {'cues': dict(sorted(cues.items()))})
    json.dump(met, open(mp, 'w'), indent=1)
    tot = sum(os.path.getsize(os.path.join(aud.ASSETS, e['file'])) for c in cues.values() for e in c['samples'])
    print(f'{len(cues)} cues, {sum(len(c["samples"]) for c in cues.values())} files, {tot / 1e6:.2f} MB')


if __name__ == '__main__':
    main(sys.argv[1:])
