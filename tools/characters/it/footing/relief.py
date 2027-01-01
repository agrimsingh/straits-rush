"""Works out where feet stand and where nobody fits at every place pedfit covers, from what probe.mjs recorded.

python3 tools/characters/it/footing/relief.py PROBE_DIR PACK_DIR --kept KEPT_DIR [--show DIR] [--only a,b]
KEPT_DIR holds grounds.json and grounds.bin of pedfit3, whose seats and paving are carried over,
with the paving brought up to date.
Writes grounds.json and grounds.bin (see src/characters/it/pedfit/relief.ts).
"""
import argparse, json, os, subprocess, zlib
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

S = 0.2
HERE = os.path.dirname(os.path.abspath(__file__))
AREAS = json.loads(subprocess.check_output(['node', '-e', f"import('{os.path.join(HERE, '..', 'pedfit3', 'areas.mjs')}').then(m=>console.log(JSON.stringify(m.AREAS)))"]))
LAWN, BED, POND, METAL, FURN, BLDG, TIMBER, MARK = 1, 2, 4, 8, 16, 32, 64, 128
PATH, GATHER, STAIRS, CROSS, RAISED, INSIDE, CORRIDOR, BLOCKED = 1, 2, 4, 8, 16, 32, 64, 128
TRUNK, SHRUB, COVER, WET, ROAD, MAPPED, GROWN = 1, 2, 4, 8, 16, 32, 64
# Tallest riser people step up, and how far above or below the crowd's own height feet may go.
RISER, UP, DOWN = 0.36, 1.25, 0.7
TILE = 16  # cells along a stored tile
OUT, SHUT = 0, 255
DATUM = -20.0
# Raised lawns that no surface marks as grass: x0, z0, x1, z1.
LAWNS = {'raffles': (-190, -180, -150, -90)}


def load(d, a):
    x0, z0, x1, z1 = a['box']; W, D = round((x1 - x0) / S), round((z1 - z0) / S); n = W * D
    raw = open(os.path.join(d, a['id'] + '.bin'), 'rb').read()
    f = lambda k: np.frombuffer(raw, np.float32, n, k * n * 4).reshape(D, W).astype(np.float64)
    u = lambda k: np.frombuffer(raw, np.uint8, n, n * (14 + k)).reshape(D, W).copy()
    return dict(R=f(0), T=f(1), F=f(2), O=np.frombuffer(raw, np.uint16, n, n * 12).reshape(D, W).astype(np.int32),
                C=u(0).astype(int) - 1, K=u(1), U=u(2), P=u(3), J=json.load(open(os.path.join(d, a['id'] + '.json'))))


def big(m, area):
    lab, n = ndi.label(m)
    if not n: return m
    size = ndi.sum(m, lab, range(1, n + 1))
    return np.isin(lab, 1 + np.nonzero(size * S * S >= area)[0])


def small(m, area): return m & ~big(m, area)


def bands(lo, hi):
    """Mask of the occupancy bits lying between lo and hi metres above the reference."""
    a = np.clip(np.floor((lo - 0.1) * 10 + 1e-6), 0, 16).astype(np.int32)
    b = np.clip(np.floor((hi - 0.1) * 10 + 1e-6), -1, 15).astype(np.int32)
    return np.where(b >= a, ((1 << (b + 1)) - 1) & ~((1 << a) - 1), 0)


def grow(G, seed, ok):
    """Cells of `ok` reached from `seed` without climbing more than a riser at a time."""
    got = seed & ok
    front = got.copy()
    H, W = G.shape
    P = np.pad(G, 1, constant_values=1e3)
    nb = [(P[1 + dj:H + 1 + dj, 1 + di:W + 1 + di], dj, di) for dj, di in ((1, 0), (-1, 0), (0, 1), (0, -1))]
    link = [np.abs(Q - G) <= RISER for Q, _, _ in nb]
    while front.any():
        F = np.pad(front, 1)
        new = np.zeros_like(got)
        for (Q, dj, di), L in zip(nb, link): new |= F[1 + dj:H + 1 + dj, 1 + di:W + 1 + di] & L
        new &= ok & ~got
        got |= new; front = new
    return got


def planted(G, d, ok, green):
    """Raised beds that no surface marks as soil: small level patches with much of them planted."""
    flat = ndi.maximum_filter(G, 3) - ndi.minimum_filter(G, 3) < 0.08
    inner = ok & flat & (d > 0.12)
    lab, n = ndi.label(inner)
    if not n: return inner
    k = np.arange(1, n + 1)
    size, share = ndi.sum(inner, lab, k), ndi.mean(green, lab, k)
    bed = np.isin(lab, k[(share > 0.2) & (size * S * S < 150)])
    # Back out to the rim.
    for _ in range(2): bed |= ndi.binary_dilation(bed) & ok & (d > 0.12)
    return bed


def classify(a, M):
    """Returns the height feet stand at and where nobody fits."""
    R, T, F, O, C, K, U, P = (M[k] for k in 'RTFOCKUP')
    seen = T > -50
    used = (U & (PATH | GATHER)) > 0
    near = ndi.distance_transform_edt(~used) * S if used.any() else np.full(R.shape, 1e9)
    # Fill pinholes between triangles.
    hole = (F < -50) & seen & (T - R < 0.3)
    G = np.where(F > -50, F, T)
    d = G - R
    # Something drawn in the space a body takes. Thin things overhead with room beneath are let be.
    body = (O & bands(d + 0.3, d + 1.5)) > 0
    tall = ((T - G > 0.3) & (body | ((T - R > 1.7) & (O == 0)))) | ((F < -50) & seen & ~hole)
    # Where the level surface found is itself a table top, the lower ground decides.
    low = ndi.minimum_filter(np.where(seen & ~tall, G, 1e3), 9)
    rel = G - low

    soft = ((K & (LAWN | BED)) > 0) | ((C == 1) & ((U & RAISED) == 0)) | ((P & GROWN) > 0) & (d > 0.2)
    if a['id'] in LAWNS:
        x0, z0, x1, z1 = LAWNS[a['id']]; zz, xx = np.mgrid[0:R.shape[0], 0:R.shape[1]]
        xx, zz = a['box'][0] + xx * S, a['box'][1] + zz * S
        soft |= (xx > x0) & (xx < x1) & (zz > z0) & (zz < z1) & (d > 0.2)
    soil = (soft & ((d > 0.08) | (rel > 0.12))) | planted(G, d, seen & ~tall, (P & (SHRUB | COVER)) > 0)
    rim = ndi.maximum_filter(np.where(soil, G, -1e3), 7)
    soil |= (rim > -1e3) & (G > rim - 0.08) & (d > 0.08)
    fit = (((K & (FURN | METAL)) > 0) & (d > 0.22)) | (((K & FURN) > 0) & (rel > 0.15) & (d > 0.1))
    wet = ((K & POND) > 0) | (((P & WET) > 0) & (d < -0.3))
    plants = (P & (TRUNK | SHRUB)) > 0
    hard = tall | soil | fit | wet | plants

    # Small raised things are furniture or plinths.
    base = ndi.grey_opening(np.where(seen & ~hard, G, np.where(low < 1e3, low, R)), size=15)
    bump = (G - base > 0.2) & ~hard & seen
    hard |= small(bump, 8)
    # Whatever walls close in.
    wall = ndi.binary_closing(tall, iterations=1)
    hard |= small(ndi.binary_fill_holes(wall) & ~wall, 400)
    # Hollow things and the inside of buildings.
    hard |= (C == 5) & ~used & ((U & RAISED) == 0)

    walk = seen & ~hard & (d < UP) & (d > -DOWN)
    seed = walk & (np.abs(d) < 0.2)
    got = grow(G, seed, walk)
    shut = seen & ~got
    # The brink of a sheer drop.
    lo = ndi.minimum_filter(np.where(got, G, 1e3), 3)
    shut |= got & (G - lo > RISER + 0.04)
    # Lone specks.
    shut &= ~small(shut & ~plants & ~fit, 0.1)
    # Where the crowd's ways run deep inside something for a long stretch, the map and the drawing disagree
    # altogether, as on an upper walkway. Those stretches are left as they are.
    deep = shut & used & ~plants & (ndi.distance_transform_edt(~got) * S > 3)
    astray = ndi.binary_dilation(big(deep, 40), iterations=15) & shut
    shut &= ~astray
    core = shut.copy()
    shut = ndi.binary_dilation(shut, iterations=1) & ~astray

    keep = (near < 5) & seen & ~astray & ((U & INSIDE) == 0)
    # Commuters wait where the bus shelter puts them.
    for x0, z0, x1, z1 in M['J'].get('stops', []):
        c = lambda v, o, n: int(np.clip((v - o) / S, 0, n))
        keep[c(z0 - 1, a['box'][1], R.shape[0]):c(z1 + 1, a['box'][1], R.shape[0]), c(x0 - 1, a['box'][0], R.shape[1]):c(x1 + 1, a['box'][0], R.shape[1])] = False
    # Nobody is sent onto the road or off the walkway.
    road = ((C == 6) | ((P & ROAD) > 0)) & ((U & RAISED) == 0)
    off = road | ((C == 4) & ~used & ((U & RAISED) == 0))
    return G, shut & ~off, keep & ~off, core & ~off, astray


def tiles(G, R, shut, keep):
    """Cuts the area into tiles, leaving out empty ones."""
    D, W = G.shape; td, tw = -(-D // TILE), -(-W // TILE)
    def cut(m, v=0):
        m = np.pad(m, ((0, td * TILE - D), (0, tw * TILE - W)), constant_values=v)
        return m.reshape(td, TILE, tw, TILE).swapaxes(1, 2).reshape(td * tw, TILE * TILE)
    cm = lambda v: np.round((v - DATUM) * 100).astype(np.int32)
    g, r, s, k = cut(cm(G)), cut(cm(R)), cut(shut, False), cut(keep, False)
    have = k.any(1)
    index = np.full(td * tw, -1, np.int32); index[have] = np.arange(have.sum())
    g, r, s, k = g[have], r[have], s[have], k[have]
    ok = k & ~s
    lo, hi = np.where(k, r, 99999).min(1), np.where(k, r, 0).max(1)
    base = np.where(ok.any(1), np.where(ok, g, 99999).min(1), lo)
    span = np.where(ok, g, 0).max(1) - base
    step = np.maximum(1, -(-span // 253))
    q = (1 + np.round((g - base[:, None]) / step[:, None])).clip(1, 254).astype(np.uint8)
    q[s] = SHUT; q[~k] = OUT
    return tw, td, index, np.stack([base, lo, hi, step], 1).astype('<u2'), q


def repave(M, blob, A, G, shut, keep, core):
    """Brings the paving pedfit's own people gather on up to date: off new obstacles and onto the drawn height."""
    a = next((a for a in M['areas'] if a['id'] == A['id']), None)
    if not a: return 0, 0
    c = M['cell']; q = blob[a['at']:a['at'] + a['w'] * a['d']].reshape(a['d'], a['w'])
    gone = moved = 0
    for j, i in zip(*np.nonzero(q)):
        i0, j0 = int(i * c / S), int(j * c / S); i1, j1 = int(np.ceil((i + 1) * c / S)), int(np.ceil((j + 1) * c / S))
        k = keep[j0:j1, i0:i1]
        if not k.any(): continue
        if core[j0:j1, i0:i1].mean() > 0.3: q[j, i] = 0; gone += 1; continue
        ok = k & ~shut[j0:j1, i0:i1]
        if not ok.any(): continue
        y, h = a['base'] + q[j, i] * M['step'], float(np.median(G[j0:j1, i0:i1][ok]))
        if 0.08 < abs(h - y) < 0.6:
            q[j, i] = np.clip(round((h - a['base']) / M['step']), 1, 255); moved += 1
    return gone * c * c, moved * c * c


def show(path, M, G, shut, keep, core, astray):
    R, U = M['R'], M['U']; d = G - R
    im = np.full(R.shape + (3,), 70.0)
    im[..., 0] += np.clip(d, 0, 1) * 185; im[..., 1] += np.clip(d, 0, 1) * 130
    im[..., 2] += np.clip(-d, 0, 1) * 185; im[..., 1] += np.clip(-d, 0, 1) * 120
    im[shut] = [120, 30, 30]; im[core] = [230, 40, 40]
    im[~keep] = [15, 20, 50]; im[astray] = [200, 0, 200]
    im[(U & 3) == 0] *= 0.6
    Image.fromarray(im.clip(0, 255).astype(np.uint8)).save(path)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('out'); ap.add_argument('--kept', required=True); ap.add_argument('--show'); ap.add_argument('--only'); a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    if a.show: os.makedirs(a.show, exist_ok=True)
    M = json.load(open(os.path.join(a.kept, 'grounds.json')))
    blob = zlib.decompress(open(os.path.join(a.kept, 'grounds.bin'), 'rb').read(), -15)
    last = M['areas'][-1]; blob = np.frombuffer(blob[:last['at'] + last['w'] * last['d']], np.uint8).copy()
    M.pop('relief', None)
    areas, idx, qs, rs, n = [], [], [], [], 0
    for A in AREAS:
        if a.only and A['id'] not in a.only.split(','): continue
        if not os.path.exists(os.path.join(a.dir, A['id'] + '.bin')): continue
        X = load(a.dir, A)
        G, shut, keep, core, astray = classify(A, X)
        gone, moved = repave(M, blob, A, G, shut, keep, core)
        tw, td, index, r, q = tiles(G, X['R'], core, keep)
        index[index >= 0] += n; n += len(q)
        areas.append(dict(id=A['id'], x=A['box'][0], z=A['box'][1], w=tw, d=td)); idx.append(index); qs.append(q); rs.append(r)
        used = (X['U'] & 3) > 0; d = G - X['R']
        m2 = lambda m: int((m & used).sum() * S * S)
        print(f"{A['id']:11s} used {m2(used):5d} m2  raised {m2(keep & ~shut & (d > .1)):4d}  lowered {m2(keep & ~shut & (d < -.1)):4d}  shut {m2(keep & core):4d}  astray {m2(astray):4d}  paving -{gone:.0f} ~{moved:.0f}", flush=True)
        if a.show:
            show(os.path.join(a.show, A['id'] + '.png'), X, G, shut, keep, core, astray)
            np.savez_compressed(os.path.join(a.show, A['id'] + '.npz'), G=G.astype(np.float32), shut=shut & keep, core=core & keep, keep=keep)
    index, q, r = np.concatenate(idx), np.concatenate(qs), np.concatenate(rs)
    M['footing'] = dict(cell=S, tile=TILE, datum=DATUM, at=len(blob), count=n, areas=areas)
    blob = blob.tobytes() + index.astype('<i4').tobytes() + r.tobytes() + q.tobytes()
    json.dump(M, open(os.path.join(a.out, 'grounds.json'), 'w'), separators=(',', ':'))
    z = zlib.compressobj(9, zlib.DEFLATED, -15)
    out = z.compress(blob) + z.flush()
    open(os.path.join(a.out, 'grounds.bin'), 'wb').write(out)
    print(n, 'tiles,', round(len(blob) / 1e6, 1), 'MB raw,', round(len(out) / 1e6, 2), 'MB packed')


if __name__ == '__main__':
    main()
