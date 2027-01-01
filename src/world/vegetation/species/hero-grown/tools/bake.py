"""bake.py SRC WORK ATLAS [preset]: build the foliage atlas and grow every model of the library."""
import json, os, sys, zlib
from multiprocessing import Pool
import numpy as np
import atlas, model

VARIANTS = {'rain-tree': 3, 'angsana': 3, 'pulai': 2, 'gelam': 2}
LEAVES, BARK = 'hero-grown/leaves', 'hero-b/bark'
BASE = dict(fill=1.0, vary=1.0, gain=1.0, bark=0.85, vis=(0.48, 1.0), holes=5)
PRESETS = {'base': {}, 'full': dict(fill=1.3, vary=1.3, holes=1, gain=0.92)}


def one(job):
    name, v, work, opt = job
    seed = zlib.crc32(name.encode()) % 100000
    levels, clear = model.grow(name, seed + v, seed + v, opt)
    buf, lods = bytearray(), []
    def put(a):
        o = len(buf); buf.extend(a.tobytes()); return o
    for wood, leaf in levels:
        parts = []
        for at, (P, N, U, C, W, I) in ((BARK, wood), (LEAVES, leaf)):
            C = np.concatenate([C[:, :3] / 2, C[:, 3:]], 1)
            b8 = lambda x: np.round(np.clip(x, 0, 1) * 255).astype('u1')
            parts.append(dict(atlas=at, n=len(P), ni=len(I), p=put(P.astype('<f4')), nrm=put(N.astype('<f4')), uv=put(U.astype('<f4')),
                              tint=put(b8(C)), wind=put(b8(W)), i=put(I.astype('<u4'))))
        lods.append(parts)
    f = f'{work}/{name}-{v}'
    open(f + '.bin', 'wb').write(buf)
    json.dump(dict(species=name, variant=v, clear=clear, lods=lods), open(f + '.json', 'w'))
    return name, v, [sum(p['ni'] for p in l) // 3 for l in lods]


if __name__ == '__main__':
    src, work, out = sys.argv[1:4]
    opt = {**BASE, **PRESETS[sys.argv[4] if len(sys.argv) > 4 else 'base']}
    os.makedirs(work, exist_ok=True)
    if not os.environ.get('SKIP_ATLAS'): atlas.build(src, out)
    jobs = [(s, v, work, opt) for s in model.SPECIES for v in range(VARIANTS.get(s, 2))]
    with Pool(4) as pool:
        for name, v, t in pool.imap(one, jobs):
            if v == 0: print(name, t)
