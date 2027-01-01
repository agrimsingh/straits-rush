"""Joins the blocks measured for the night crowds into one ground map per place, classified as in ../footing/relief.py.

python3 tools/characters/it/nightfoot/ground.py PROBE_DIR OUT_DIR [--show DIR] [--only place,place]
PROBE_DIR comes from ../footing/probe.mjs --areas tools/characters/it/nightfoot/areas.mjs --time 21 --night 1 --margin 6.4
Writes ground.json and ground.bin (see src/characters/it/pedfit/relief.ts). With --show, also keeps each block's
classification for faults.py.
"""
import argparse, json, os, subprocess, sys, zlib
from multiprocessing import Pool
import numpy as np
from scipy import ndimage as ndi

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'footing'))
import relief as R  # noqa: E402

AREAS = json.loads(subprocess.check_output(['node', '-e', f"import('{os.path.join(HERE, 'areas.mjs')}').then(m=>console.log(JSON.stringify(m.AREAS)))"]))


def ledges(X, G, core):
    """Strips too narrow to stand on between a railing and the water."""
    d = G - X['R']; seen = X['T'] > -50
    wet = (X['C'] == 4) | ((X['P'] & R.WET) > 0)
    drop = R.big(~seen | (wet & (d < -R.DOWN)), 20)
    if not drop.any(): return drop
    free = seen & ~core & ~drop
    room = R.big(ndi.distance_transform_edt(np.pad(free, 1, mode='edge'))[1:-1, 1:-1] * R.S > 0.45, 4)
    narrow = free & ~ndi.binary_dilation(room, iterations=3, mask=free)
    return narrow & (ndi.distance_transform_edt(~drop) * R.S <= 1.2)


def classify(A, X):
    G, shut, keep, core, astray = R.classify(A, X)
    if A['place'] != 'bay': return G, shut, keep, core, astray
    L = ledges(X, G, core) & keep
    return G, shut | L, keep, core | L, astray


def block(job):
    d, show, A = job
    X = R.load(d, dict(A, box=json.load(open(os.path.join(d, A['id'] + '.json')))['box']))
    G, shut, keep, core, astray = classify(A, X)
    x0, z0 = X['J']['box'][:2]
    c = lambda v, o: round((v - o) / R.S)
    b = A['box']; s = (slice(c(b[1], z0), c(b[3], z0)), slice(c(b[0], x0), c(b[2], x0)))
    G, ref, shut, keep, core, astray, U = (m[s] for m in (G, X['R'], shut, keep, core, astray, X['U']))
    if show:
        R.show(os.path.join(show, A['id'] + '.png'), dict(R=ref, U=U), G, shut, keep, core, astray)
        np.savez_compressed(os.path.join(show, A['id'] + '.npz'), G=G.astype(np.float32), R=ref.astype(np.float32), core=core & keep, keep=keep)
    used = (U & 3) > 0; h = G - ref
    m2 = lambda m: int((m & used).sum() * R.S * R.S)
    st = [m2(used), m2(keep & ~core & (h > .1)), m2(keep & ~core & (h < -.1)), m2(keep & core), m2(astray)]
    return A, R.tiles(G, ref, core, keep), st


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('out'); ap.add_argument('--show'); ap.add_argument('--only'); a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    if a.show: os.makedirs(a.show, exist_ok=True)
    todo = [A for A in AREAS if os.path.exists(os.path.join(a.dir, A['id'] + '.json')) and (not a.only or A['place'] in a.only.split(','))]
    with Pool(4) as p: done = p.map(block, [(a.dir, a.show, A) for A in todo], chunksize=1)
    T = R.S * R.TILE
    places = {}
    for A, t, st in done:
        print(f"{A['id']:14s} used {st[0]:5d} m2  raised {st[1]:4d}  lowered {st[2]:4d}  shut {st[3]:4d}  astray {st[4]:4d}")
        places.setdefault(A['place'], []).append((A, t))
    areas, idx, qs, rs, n = [], [], [], [], 0
    for name, L in places.items():
        x0, z0 = min(A['box'][0] for A, _ in L), min(A['box'][1] for A, _ in L)
        W, D = round((max(A['box'][2] for A, _ in L) - x0) / T), round((max(A['box'][3] for A, _ in L) - z0) / T)
        index = np.full((D, W), -1, np.int32)
        for A, (tw, td, ix, r, q) in L:
            ix = ix.copy(); ix[ix >= 0] += n; n += len(q)
            i, j = round((A['box'][0] - x0) / T), round((A['box'][1] - z0) / T)
            index[j:j + td, i:i + tw] = ix.reshape(td, tw); qs.append(q); rs.append(r)
        areas.append(dict(id=name, x=x0, z=z0, w=W, d=D)); idx.append(index.ravel())
    blob = np.concatenate(idx).astype('<i4').tobytes() + np.concatenate(rs).tobytes() + np.concatenate(qs).tobytes()
    json.dump(dict(cell=R.S, tile=R.TILE, datum=R.DATUM, at=0, count=n, areas=areas), open(os.path.join(a.out, 'ground.json'), 'w'), separators=(',', ':'))
    z = zlib.compressobj(9, zlib.DEFLATED, -15)
    out = z.compress(blob) + z.flush()
    open(os.path.join(a.out, 'ground.bin'), 'wb').write(out)
    print(n, 'tiles,', round(len(blob) / 1e6, 1), 'MB raw,', round(len(out) / 1e6, 2), 'MB packed')


if __name__ == '__main__':
    main()
