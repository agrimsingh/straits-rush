"""Bake the tailored diners and their meals into one set for src/characters/it/dinefit.

python3 bake.py WORK cast.json OUT [--food SHEETS] [--only n00,n01] [--width 4096] [--reuse | --again n00,n01]
WORK holds the views and marks that prep.py wrote.
"""
import argparse, json, os, pickle, zlib
from multiprocessing import Pool
import numpy as np
from PIL import Image
import food as FD
import tailor as TL


def pack(sizes, W):
    order = sorted(range(len(sizes)), key=lambda i: -sizes[i][1]); pos = [None] * len(sizes); x = y = h = 0
    for i in order:
        w, hh = sizes[i]
        if x + w > W: x, y, h = 0, y + h, 0
        pos[i] = (x, y); x += w; h = max(h, hh)
    return pos, y + h


def planar(a):
    a = np.asarray(a).astype(np.int64)
    d = np.diff(a, axis=0, prepend=0).astype(np.int16).T.copy().view(np.uint16)
    return (d & 255).astype(np.uint8).tobytes() + (d >> 8).astype(np.uint8).tobytes()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('work'); ap.add_argument('cast'); ap.add_argument('out')
    ap.add_argument('--only', default=''); ap.add_argument('--reuse', action='store_true'); ap.add_argument('--food', default='')
    ap.add_argument('--again', default=''); ap.add_argument('--width', type=int, default=4096)
    a = ap.parse_args()
    cast = [c for c in json.load(open(a.cast)) if not a.only or c['id'] in a.only.split(',')]
    marks = json.load(open(a.work + '/marks.json'))
    todo = [c for c in cast if (c['id'] in a.again.split(',') if a.again else not a.reuse)]
    if todo:
        with Pool(5) as p: p.map(TL.one, [(a.work, marks, c) for c in todo], chunksize=1)
    B = [pickle.load(open(f"{a.work}/fit/{c['id']}.pkl", 'rb')) for c in cast]
    nb = len(B)
    if a.food:
        charts_, props = FD.build(a.food)
        B.append(dict(crops=charts_, levels=[]))
    keys = [(i, c) for i, b in enumerate(B) for c in b['crops']]
    pos, AH = pack([B[i]['crops'][c].shape[1::-1] for i, c in keys], a.width); AH = -(-AH // 8) * 8
    assert AH <= 4096, 'atlas too tall'
    atlas = np.zeros((AH, a.width, 3), np.float32); at = {}
    for (i, c), (x, y) in zip(keys, pos):
        im = B[i]['crops'][c]; atlas[y:y + im.shape[0], x:x + im.shape[1]] = im; at[i, c] = (x, y)
    blob, man, vo, io = [], [], 0, 0

    def emit(levels, i):
        nonlocal vo, io
        Vs, Ns, Ws, Xs, U, I, lods, n = [], [], [], [], [], [], [], 0
        for L in levels:
            m = len(L['V']); z = np.zeros(m)
            Vs.append(L['V']); Ns.append(np.c_[L['N'], L['ao']]); Ws.append(L.get('W', np.zeros((m, 4))))
            Xs.append(np.c_[L['bone'] / 127, L.get('cloth', z), L.get('mat', z), z])
            U.append(L['uv'] + np.array([at[i, c] for c in L['cid']]))
            I.append(L['T'].ravel() + n); lods.append([io, L['T'].size]); io += L['T'].size; n += m
        V, N, W, X, U, I = map(np.concatenate, (Vs, Ns, Ws, Xs, U, I))
        blob.append(planar(np.round(V * 1000)) + planar(np.round(U * 8)) + b''.join(np.round(q * 127).astype('i1').T.tobytes() for q in (N, W, X)) + planar(I[:, None]))
        out = dict(v=[vo, n], lods=lods); vo += n
        return out

    for i in range(nb): man.append(dict(B[i]['info'], **emit(B[i]['levels'], i)))
    pr = [dict(kind=p['kind'], h=p['h'], **emit(p['levels'], nb)) for p in props] if a.food else []
    os.makedirs(a.out, exist_ok=True)
    z = zlib.compressobj(9, zlib.DEFLATED, -15)
    open(a.out + '/diners.bin', 'wb').write(z.compress(b''.join(blob)) + z.flush())
    img = (atlas.clip(0, 1) * 255).astype(np.uint8)
    Image.fromarray(img).save(a.out + '/diners.webp', quality=86, method=5)
    json.dump(dict(v=3, size=[a.width, AH], seat=TL.SEAT, bodies=man, props=pr), open(a.out + '/diners.json', 'w'), separators=(',', ':'))
    print(len(man), 'bodies,', len(pr), 'props, atlas', a.width, AH, {k: os.path.getsize(f'{a.out}/{k}') // 1024 for k in os.listdir(a.out)})
    print('most triangles per level', [max(m['lods'][l][1] // 3 for m in man) for l in range(4)])
    if pr: print('props', [max(m['lods'][l][1] // 3 for m in pr) for l in range(3)])


if __name__ == '__main__':
    main()
