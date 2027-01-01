"""Export base geometry for projection texturing.
blender -b --python tools/characters/cast/dump.py -- <id> <out.npz>"""
import sys, os, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from lib import *
from body import *
from head import to_local
import build, cast, bl

LODS = {'hero': (0.62, 1.0, (12, 16)), 'near': (0.3, 0.5, (6, 8)), 'mid': (0.14, 0.3, (4, 6))}
ROOM = {'hero': 24000, 'near': 4600, 'mid': 1250}


def main(cid, out):
    S = copy.copy(cast.CAST[cid])
    S['extra'] = []
    S['groom'] = None
    # fuller face and looser, more folded clothes, as in the first round
    S['face'] = dict(S['face'], lean=0.0, jaw=1.0, adam=0.3, lower=1.0)
    S['top'] = dict(S['top'], placket=False, folds=0.8, ease=0.02, sl_ease=1.3, grow=0.05)
    S['bottom'] = dict(S['bottom'], folds=0.8, grow=0.05, ease=0.014)
    bl.reset()
    body, H, surfs, gr, pose = build.assemble(S)
    for s in surfs:
        s.share = False; s.chart = s.name
    D = {}
    for lod, (q, hq, eq) in LODS.items():
        hands = []
        for sd in (-1, 1):
            for e in body.hand(sd, hq):
                e.W = rigid(e.pos, 7 if sd < 0 else 10); e.normals(); e.tint = 1; e.aux = 60
                if lod == 'mid': e.helper = None
                hands.append(e)
        room = ROOM[lod] - sum(len(m.tris) for m in hands)
        for _ in range(10):
            ms, _ = build.surf_meshes(surfs, lod, q)
            n = sum(len(m.tris) for m in ms)
            if n <= room: break
            q *= max(0.6, np.sqrt(room / n) * 0.97)
        ms += hands
        names = [m.name for m in ms]
        off = np.cumsum([0] + [len(m.pos) for m in ms])
        jw = [with_helpers(m.W, m.helper) for m in ms]
        per = lambda k: np.concatenate([np.broadcast_to(getattr(m, k), (len(m.pos),)) for m in ms])
        cat = lambda k: np.concatenate([getattr(m, k) for m in ms])
        d = dict(pos=cat('pos'), nrm=cat('nrm'), uv=cat('uv'), W=cat('W'), sway=cat('sway'), mat=per('mat'), tint=per('tint'), aux=per('aux'),
                 J=np.concatenate([a for a, _ in jw]), Wt=np.concatenate([b for _, b in jw]),
                 tris=np.concatenate([m.tris + o for m, o in zip(ms, off)]),
                 part=np.concatenate([np.full(len(m.pos), i) for i, m in enumerate(ms)]),
                 names=np.array(names), charts=np.array([m.chart for m in ms]))
        D.update({f'{lod}/{k}': v for k, v in d.items()})
        print('T', lod, len(d['tris']))
    D['sizes'] = np.array([s.size for s in surfs]); D['snames'] = np.array([s.name for s in surfs])
    D['lut'] = H.lut; D['lutn'] = H.lutn
    for sd, k in ((-1, 'earL'), (1, 'earR')):
        for lod, (_, _, eq) in LODS.items():
            e = H.ear(sd, *eq)
            D[f'{lod}/{k}'] = to_local(e.pos); D[f'{lod}/{k}t'] = e.tris; D[f'{lod}/{k}uv'] = e.uv
    np.savez(out, **D)


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    main(a[0], a[1])
