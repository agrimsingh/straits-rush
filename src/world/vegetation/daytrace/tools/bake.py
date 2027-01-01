"""bake.py EXPORT KIT OUT [--opt JSON] [--raw RAW.npz] [--rays N]

Path-traces sun, sky and bounce light through every tree of the stretch and writes the light volume
the game reads. EXPORT comes from export.ts and KIT is the extracted foliage kit of the stretch.
"""
import argparse, ctypes, json, math, os, subprocess, time
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
F32 = lambda a: np.ascontiguousarray(a, np.float32)
ptr = lambda a: a.ctypes.data_as(ctypes.c_void_p)

OPT = dict(
    # Tracing.
    cell=0.5, cone=0.04, leafT=0.05, dens=1.5, skip=0.35, glow=1.5, leaf=(0.16, 0.24, 0.05), bark=0.12, wall=0.3, scat=0.25,
    road=(0.13, 0.13, 0.13), grass=(0.09, 0.13, 0.04), depth=3, jitter=0.3,
    # Shaping.
    soft=0.5, clump=0.6, reach=3.0,
)


def tracer():
    src, so = f'{HERE}/trace.c', '/tmp/daytrace.so'
    if not os.path.exists(so) or os.path.getmtime(so) < os.path.getmtime(src):
        subprocess.check_call(['cc', '-O3', '-shared', '-fPIC', '-o', so, src, '-lm', '-lpthread'])
    C = ctypes.CDLL(so); P, I, F = ctypes.c_void_p, ctypes.c_int, ctypes.c_float
    C.setup.argtypes = [P, I, P, I, P]
    C.trace.argtypes = [P, I, P, P, I, I, F, F, F, F, I, I, I, I]
    C.visibility.argtypes = [P, I, P]
    return C


def load(d):
    m = json.load(open(f'{d}/scene.json'))
    out = {}
    for x in m['meshes']:
        V = np.fromfile(f"{d}/{x['id']}.v", np.float32).reshape(-1, x['stride'])
        I = np.fromfile(f"{d}/{x['id']}.i", np.uint32).reshape(-1, 3).astype(np.int64)
        if x['kind'] == 'leaves': I = I[V[I[:, 0], 13] < 1.5]
        out.setdefault((x['kind'], x['lod']), []).append((V, I))
    g, r = m['ground'], m['roofs']
    m['G'] = np.fromfile(f'{d}/ground.f', np.float32).reshape(g['H'], g['W'], 3)
    m['R'] = np.fromfile(f'{d}/roofs.f', np.float32).reshape(r['H'], r['W'])
    return m, out


def tris(P, U=None, kind=0, cov=0.0):
    t = np.zeros((len(P), 16), np.float32); t[:, :9] = P.reshape(-1, 9); t[:, 15] = kind
    if U is not None: t[:, 9:15] = U.reshape(-1, 6)
    else: t[:, 9] = cov
    return t


def blob(t):
    """Coarse stand-in for a city tree beside the stretch."""
    r = t['w'] * 0.38; clear = min(t['clear'] or t['h'] * 0.4, t['h'] * 0.6)
    ry = (t['h'] - clear) / 2; c = np.array([t['x'], t['y'] + clear + ry, t['z']])
    cov = 0.2 if t['kind'] == 'palm' else 0.5
    q = []
    for k in range(8):
        a0, a1 = k * math.pi / 4, (k + 1) * math.pi / 4
        e0 = c + [math.cos(a0) * r, 0, math.sin(a0) * r]; e1 = c + [math.cos(a1) * r, 0, math.sin(a1) * r]
        q += [[e0, e1, c + [0, ry, 0]], [e1, e0, c - [0, ry, 0]]]
    return tris(np.array(q), kind=2, cov=cov)


def walls(m, y0):
    r, R = m['roofs'], m['R']; q = []
    P = np.pad(R, 1)
    for j, i in zip(*np.nonzero(R > 2)):
        x0, z0, c, h = r['x0'] + i * r['c'], r['z0'] + j * r['c'], r['c'], y0 + R[j, i]
        for dj, di, a, b in ((0, -1, (0, 0), (0, 1)), (0, 1, (1, 0), (1, 1)), (-1, 0, (0, 0), (1, 0)), (1, 0, (0, 1), (1, 1))):
            lo = P[j + 1 + dj, i + 1 + di]
            if lo >= R[j, i] - 1: continue
            A = [x0 + a[0] * c, y0 + lo, z0 + a[1] * c]; B = [x0 + b[0] * c, y0 + lo, z0 + b[1] * c]
            q += [[A, B, [B[0], h, B[2]]], [A, [B[0], h, B[2]], [A[0], h, A[2]]]]
    return tris(np.array(q).reshape(-1, 3, 3), kind=3)


def scene(m, geo):
    T = []
    for V, I in geo[('leaves', 0)]: T.append(tris(V[I][..., :3], V[I][..., 9:11], 1))
    for V, I in geo[('bark', 0)]: T.append(tris(V[I][..., :3], kind=0))
    T += [blob(t) for t in m['trees']]
    T.append(walls(m, float(np.median(m['G'][..., 0]))))
    return F32(np.concatenate(T))


def points(geo, n=6):
    """Points spread over every tree surface of every level."""
    rng = np.random.default_rng(1); out = []
    for (kind, _), L in geo.items():
        for V, I in L:
            P = V[I][..., :3]; k = n if kind == 'leaves' else 2
            u, v = rng.random((2, len(P), k, 1)); s = u + v > 1; u[s] = 1 - u[s]; v[s] = 1 - v[s]
            out.append((P[:, :1] + (P[:, 1:2] - P[:, :1]) * u + (P[:, 2:] - P[:, :1]) * v).reshape(-1, 3))
    return np.concatenate(out)


def frame(P, cell):
    """A grid turned to lie along the stretch."""
    xz = P[:, [0, 2]]; c = xz.mean(0)
    _, _, vt = np.linalg.svd(xz[::50] - c, full_matrices=False); ax = vt[0] / np.linalg.norm(vt[0]); ay = np.array([-ax[1], ax[0]])
    M = np.array([[ax[0], 0, ax[1]], [0, 1, 0], [ay[0], 0, ay[1]]])
    Q = P @ M.T; lo = Q.min(0) - 2 * cell; hi = Q.max(0) + 2 * cell
    lo[1] = max(lo[1], np.percentile(Q[:, 1], 0.1) - cell)
    n = np.ceil((hi - lo) / cell).astype(int) + 1
    return M, lo, n


def trace(m, geo, alpha, o, rays):
    C = tracer(); T = scene(m, geo)
    prm = F32([*m['sun'], o['cone'], o['leafT'], o['dens'], o['skip'], o['glow'], *o['leaf'], o['bark'], o['wall'], o['scat']])
    C.setup(ptr(T), len(T), ptr(alpha), alpha.shape[0], ptr(prm))
    g = m['ground']; G = np.zeros((*m['G'].shape[:2], 6), np.float32); G[..., 0] = m['G'][..., 0]
    jj, ii = np.mgrid[:g['H'], :g['W']]
    q = np.stack([g['x0'] + (ii + .5) * g['c'], g['z0'] + (jj + .5) * g['c']], -1).reshape(-1, 2)
    R = np.array(m['route']); d, i = cKDTree(R[:, [1, 3]]).query(q)
    road = ((d < R[i, 4] + 0.5) | (m['G'][..., 1].ravel() > 0)).reshape(g['H'], g['W'])
    G[..., 1:4] = np.where(road[..., None], o['road'], o['grass'])
    P = points(geo); M, lo, n = frame(P, o['cell'])
    idx = np.clip(np.round((P @ M.T - lo) / o['cell']).astype(int), 0, n - 1)
    occ = np.zeros(n, bool); occ[idx[:, 0], idx[:, 1], idx[:, 2]] = True
    occ = ndi.binary_dilation(occ, iterations=1)
    W = np.argwhere(occ); S = F32((W * o['cell'] + lo) @ M)
    S[:, 1] = np.maximum(S[:, 1], np.median(G[..., 0]) + 0.25)
    O = np.zeros((len(S), 13), np.float32)
    print(f'{len(T)} triangles, grid {n}, {len(S)} probes', flush=True)
    t0 = time.time()
    C.trace(ptr(S), len(S), ptr(O), ptr(G), g['W'], g['H'], g['x0'], g['z0'], g['c'], o['jitter'], rays, 24, o['depth'], os.cpu_count() or 4)
    print(f'traced in {time.time() - t0:.0f}s', flush=True)
    return dict(M=M, lo=lo, n=n, cell=o['cell'], W=W, O=O, G=G)


def volume(raw, ch, sigma):
    """Dense grid of the given channels, smoothed inside the occupied cells and spread outward."""
    n, W = tuple(raw['n']), raw['W']; w = np.zeros(n, np.float32); w[tuple(W.T)] = 1
    idx = ndi.distance_transform_edt(w == 0, return_distances=False, return_indices=True)
    ws = ndi.gaussian_filter(w, sigma) if sigma else w
    out = []
    for c in ch:
        v = np.zeros(n, np.float32); v[tuple(W.T)] = c
        if sigma: v = ndi.gaussian_filter(v, sigma) / np.maximum(ws, 1e-4)
        out.append(v[tuple(idx)])
    return np.stack(out, -1)


LUM = np.array([0.2126, 0.7152, 0.0722])


def write(d, m, raw, o):
    os.makedirs(d, exist_ok=True)
    O = raw['O']; bl = O[:, 5:8] @ LUM; fg = O[:, 11]
    # Two ends of the bounce colour: light off leaves and light off the ground.
    X = np.stack([1 - fg, fg], 1) * bl[:, None]
    leafc, grc = np.maximum(np.linalg.lstsq(X, O[:, 5:8], rcond=None)[0], 0.05)
    leafc = leafc / (leafc @ LUM); grc = grc / (grc @ LUM)
    A = volume(raw, [O[:, 0]], o['soft'])
    B = volume(raw, [O[:, 1], bl, fg, O[:, 2], O[:, 3], O[:, 4], O[:, 9]], 1.0)
    smax = float(np.percentile(O[:, 1], 99.5)); bmax = float(np.percentile(bl, 99.5))
    enc = lambda v: np.sqrt(np.clip(v, 0, 1))
    sun = A[..., 0]; sky = B[..., 0] / smax
    if o['clump']:
        # Clumps that catch more light than their surroundings stand out from them.
        wide = volume(raw, [O[:, 0], O[:, 1]], o['reach'])
        sun = np.clip(sun + o['clump'] * (sun - wide[..., 0]), 0, 1)
        sky = np.clip(sky * (np.maximum(sky, 0.02) / np.maximum(wide[..., 1] / smax, 0.02)) ** o['clump'], 0, 1)
    one = np.stack([enc(sun), enc(sky), enc(B[..., 1] / bmax), B[..., 2]], -1)
    two = np.stack([B[..., 3], B[..., 4], B[..., 5], B[..., 6]], -1) * 0.5 + 0.5
    # x fastest, then y, then z.
    for name, v in (('a', one), ('b', two)):
        np.round(np.clip(v, 0, 1) * 255).astype(np.uint8).transpose(2, 1, 0, 3).tofile(f'{d}/{name}.bin')
    n = [int(x) for x in raw['n']]
    meta = dict(v=1, n=n, cell=float(raw['cell']), lo=[float(x) for x in raw['lo']], axis=[float(raw['M'][0, 0]), float(raw['M'][0, 2])],
                sun=m['sun'], smax=smax, bmax=bmax, leaf=[round(float(x), 3) for x in leafc], ground=[round(float(x), 3) for x in grc])
    json.dump(meta, open(f'{d}/light.json', 'w'))
    print(meta)
    for k, v in (('sun', O[:, 0]), ('sky', O[:, 1]), ('bounce', bl), ('ground', fg)): print(k, np.percentile(v, [5, 25, 50, 75, 95]).round(4))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('kit'); ap.add_argument('out')
    ap.add_argument('--opt', default='{}'); ap.add_argument('--rays', type=int, default=96); ap.add_argument('--raw')
    a = ap.parse_args(); o = {**OPT, **json.loads(a.opt)}
    m, geo = load(a.src)
    if a.raw and os.path.exists(a.raw): raw = dict(np.load(a.raw))
    else:
        im = Image.open(f'{a.kit}/cards_albedo.webp').convert('RGBA').resize((1024, 1024), Image.BOX)
        alpha = np.ascontiguousarray(np.asarray(im)[..., 3])
        raw = trace(m, geo, alpha, o, a.rays)
        if a.raw: np.savez(a.raw, **raw)
    write(a.out, m, raw, o)


if __name__ == '__main__': main()
