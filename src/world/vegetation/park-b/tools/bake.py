"""bake.py WORK [preset]: grow every tree of Straits View."""
import json, os, sys
from multiprocessing import Pool
import numpy as np
import model

BARK, LEAVES = 'hero-b/bark', 'hero-grown/leaves'
BASE = dict(fill=1.0, card=1.0, air=1.0, spread=1.0, vary=1.0, gain=1.0, bark=0.9, vis=(0.42, 1.0), depth=0.45, layer=0.3, high=0.22, loc=0.4, hue=(1, 1, 1), seed=0, up=0.05)
PRESETS = {'base': {}, 'full': dict(fill=1.2, air=0.7), 'airy': dict(fill=0.85, air=1.4)}


def one(job):
    idx, form, v, work, opt = job
    levels, clear = model.grow(form, v, opt)
    buf, lods = bytearray(), []
    def put(a):
        o = len(buf); buf.extend(a.tobytes()); return o
    b8 = lambda x: np.round(np.clip(x, 0, 1) * 255).astype('u1')
    for lod, (wood, leaf) in enumerate(levels):
        parts = []
        for at, (P, N, U, C, W, I) in ((BARK, wood), (LEAVES, leaf)):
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
