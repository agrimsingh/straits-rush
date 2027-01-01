"""bake.py WORK [preset]: grow every site tree."""
import json, os, sys
from multiprocessing import Pool
import numpy as np
import model

NEAR, FAR, BARK = 'hero-b/leaves', 'hero-b/far', 'hero-b/bark'
# Per level: sprays, their scale, share of leaf area, most sprays.
K = ['ka0', 'ka1', 'ka2']; HB = ['ha0', 'hb0', 'ha1', 'hb1']
AG = [(['k0', 'k1', 'k2', 'k3', 'k4', 't0', 't2'], 1.15, 1.0, 2000), (K + ['ta0'], 0.72, 0.85, 600), (K + ['ta1', 'kb2'], 0.9, 0.8, 320), (['kb0', 'kb2', 'ka1'], 0.9, 0.75, 160)]
THIN = [(['k0', 'k1', 'k2', 'k3', 't0', 't1'], 1.0, 1.0, 1200), (['ka0', 'ka2', 'ta1', 'ya0'], 0.6, 0.9, 400), (['ka0', 'ka2', 'ta1', 'ya0'], 0.75, 0.85, 220), (['ka0', 'ka1', 'tb1'], 0.85, 0.8, 120)]
FL = [(HB, 0.95, 1.0, 1500), (HB, 1.1, 0.85, 750), (['hb0', 'hb1', 'hd0', 'hd1'], 1.05, 0.8, 380), (['hd0', 'hd1', 'hb0'], 1.2, 0.75, 190)]
BASE = dict(fill=1.0, vary=1.0, gain=1.0, bark=1.0, vis=(0.5, 1.0), depth=1.0, lodgain=(1, 1, 1, 1), ag=AG, thin=THIN, fl=FL)
PRESETS = {'base': {}, 'airy': dict(fill=0.8)}


def one(job):
    idx, form, v, work, opt = job
    levels, clear, lv = model.grow(form, v, opt)
    buf, lods = bytearray(), []
    def put(a):
        o = len(buf); buf.extend(a.tobytes()); return o
    b8 = lambda x: np.round(np.clip(x, 0, 1) * 255).astype('u1')
    for lod, (wood, leaf) in enumerate(levels):
        parts = []
        cells = lv[lod][0]
        for at, (P, N, U, C, W, I) in ((BARK, wood), (NEAR if len(cells[0]) == 2 else FAR, leaf)):
            C = np.concatenate([C[:, :3] / 2, C[:, 3:]], 1)
            parts.append(dict(atlas=at, n=len(P), ni=len(I), p=put(P.astype('<f4')), nrm=put(N.astype('<f4')), uv=put(U.astype('<f4')),
                              tint=put(b8(C)), wind=put(b8(W)), i=put(I.astype('<u4'))))
        lods.append(parts)
    f = f'{work}/{idx:02d}-{form}{v}'
    open(f + '.bin', 'wb').write(buf)
    json.dump(dict(species='young-street-tree', variant=idx, form=form, clear=float(clear), lods=lods), open(f + '.json', 'w'))
    return form, v, [sum(p['ni'] for p in l) // 3 for l in lods]


if __name__ == '__main__':
    work = sys.argv[1]
    opt = {**BASE, **PRESETS[sys.argv[2] if len(sys.argv) > 2 else 'base']}
    os.makedirs(work, exist_ok=True)
    todo = [(f, v) for f, _, vs in model.FORMS for v in vs]
    with Pool(4) as pool:
        for form, v, t in pool.imap(one, [(i, f, v, work, opt) for i, (f, v) in enumerate(todo)]):
            print(form, v, t)
