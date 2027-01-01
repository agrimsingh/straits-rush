"""seats.py GEO_DIR OUT.json [--indoor 0.6]
Finds dining seats in the triangles harvest.ts wrote: small level tops at seat height beside a table top."""
import argparse, glob, json, os
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

C = 0.05


def samples(T, step=C):
    """Points spread over each triangle, with the triangle they came from."""
    e = np.maximum(np.linalg.norm(T[:, 1] - T[:, 0], axis=1), np.maximum(np.linalg.norm(T[:, 2] - T[:, 0], axis=1), np.linalg.norm(T[:, 2] - T[:, 1], axis=1)))
    n = np.clip(np.ceil(e / step).astype(int), 1, 400)
    P, I = [], []
    for k in np.unique(n):
        idx = np.nonzero(n == k)[0]
        a, b = np.meshgrid(np.arange(k + 1), np.arange(k + 1)); m = a + b <= k
        u, v = a[m] / k, b[m] / k
        w = np.stack([1 - u - v, u, v], 1)
        for s in range(0, len(idx), max(1, 400000 // len(w))):
            j = idx[s:s + max(1, 400000 // len(w))]
            P.append(np.einsum('wk,tkc->twc', w, T[j]).reshape(-1, 3)); I.append(np.repeat(j, len(w)))
    return np.concatenate(P), np.concatenate(I)


def patches(T, F):
    """Level tops: centre, height, area, extent, indoor flag."""
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); a = np.linalg.norm(n, axis=1)
    up = (n[:, 1] > 0.9 * a) & (a > 1e-7) & (F < 2)
    U, FU, A = T[up], F[up], a[up] / 2
    big = A > 1.5
    S, FS, SA = U[~big], FU[~big], A[~big]
    # Group coplanar triangles that touch.
    c = S.mean(1)
    tree = cKDTree(c[:, [0, 2]])
    key = np.round(S.reshape(-1, 3) * 200).astype(np.int64)
    _, w = np.unique(key, axis=0, return_inverse=True); w = w.reshape(-1, 3)
    par = np.arange(w.max() + 1)
    def find(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    for x, y, z in w:
        rx = find(x); par[find(y)] = rx; par[find(z)] = rx
    lab = np.array([find(x) for x in w[:, 0]])
    order = np.argsort(lab); cuts = np.nonzero(np.diff(lab[order]))[0] + 1
    out = []
    for g in np.split(order, cuts):
        area = SA[g].sum()
        if area < 0.04 or area > 3.0: continue
        V = S[g].reshape(-1, 3); ctr = (c[g] * SA[g, None]).sum(0) / area
        d = V[:, [0, 2]] - ctr[[0, 2]]
        _, _, vt = np.linalg.svd(d, full_matrices=False)
        ext = np.ptp(d @ vt.T, axis=0)
        out.append(dict(c=ctr, area=area, ext=ext, ind=float(FS[g].mean())))
    return out, U


def find_seats(T, F, most):
    tops, U = patches(T, F)
    if not tops: return []
    UP, _ = samples(U, 0.1); ut = cKDTree(UP[:, [0, 2]])
    AP, AI = samples(T[F < 2], 0.08); at = cKDTree(AP[:, [0, 2]])

    def floor(c, lo, hi):
        # Highest broad level surface below, sampled around the point.
        best = []
        for dx, dz in ((0.3, 0), (-0.3, 0), (0, 0.3), (0, -0.3)):
            j = ut.query_ball_point([c[0] + dx, c[2] + dz], 0.08)
            y = UP[j, 1] if j else np.array([])
            y = y[(y < c[1] - lo) & (y > c[1] - hi)]
            if len(y): best.append(y.max())
        return np.median(best) if len(best) >= 2 else None

    def busy(p, r, y0, y1):
        j = at.query_ball_point(p, r)
        if not j: return 0
        y = AP[j, 1]; return int(((y > y0) & (y < y1)).sum())

    seats, tables = [], []
    for t in tops:
        lo, hi = t['ext'].min(), t['ext'].max()
        if t['ind'] > most: continue
        if 0.26 < lo and hi < 0.62 and t['area'] < 0.32:
            f = floor(t['c'], 0.36, 0.56)
            if f is not None: seats.append(dict(t, f=f))
        if 0.45 < lo and hi < 2.6 and t['area'] > 0.22:
            f = floor(t['c'], 0.64, 0.86)
            if f is None:
                j = ut.query_ball_point(t['c'][[0, 2]], 1.2); y = UP[j, 1]
                y = y[(y < t['c'][1] - 0.64) & (y > t['c'][1] - 0.86)]
                f = np.median(y) if len(y) > 20 else None
            if f is not None: tables.append(dict(t, f=f))
    if not tables or not seats: return []
    TC = np.array([t['c'] for t in tables]); tt = cKDTree(TC[:, [0, 2]])
    res = []
    for s in seats:
        c = s['c']
        if busy(c[[0, 2]], 0.1, c[1] + 0.12, c[1] + 0.8) > 3: continue
        cand = [k for k in tt.query_ball_point(c[[0, 2]], 1.5) if 0.2 < TC[k, 1] - c[1] < 0.42]
        if not cand: continue
        # Nearest point of a table top.
        j = np.array(ut.query_ball_point(c[[0, 2]], 0.75), int)
        if not len(j): continue
        q = UP[j]; q = q[(q[:, 1] > c[1] + 0.2) & (q[:, 1] < c[1] + 0.42)]
        if len(q) < 6: continue
        d = np.linalg.norm(q[:, [0, 2]] - c[[0, 2]], axis=1)
        if d.min() < 0.12 or d.min() > 0.6: continue
        k = min(cand, key=lambda k: np.linalg.norm(TC[k, [0, 2]] - c[[0, 2]]))
        near = q[d < d.min() + 0.25]
        v = (near[:, [0, 2]].mean(0) - c[[0, 2]])
        tc = TC[k, [0, 2]] - c[[0, 2]]
        if np.linalg.norm(tc) < 1.1 and tables[k]['ext'].max() < 1.5: v = tc
        v = v / np.linalg.norm(v)
        if any(np.hypot(r[0] - c[0], r[2] - c[2]) < 0.4 for r in res): continue
        res.append([round(float(c[0]), 2), round(float(s['f']), 2), round(float(c[2]), 2), round(float(np.arctan2(-v[0], -v[1])), 3),
                    round(float(c[1] - s['f']), 2), round(float(d.min()), 2), round(float(np.median(q[:, 1]) - s['f']), 2), round(s['ind'], 2),
                    round(float(TC[k, 0]), 2), round(float(TC[k, 2]), 2), round(float(tables[k]['ext'].min() / 2), 2)])
    return res


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('geo'); ap.add_argument('out'); ap.add_argument('--indoor', type=float, default=0.6)
    a = ap.parse_args(); allr = {}
    for f in sorted(glob.glob(a.geo + '/*.bin')):
        T = np.fromfile(f, np.float32).reshape(-1, 3, 3).astype(float); F = np.fromfile(f[:-4] + '.flag', np.float32)
        name = os.path.basename(f)[:-4]
        allr[name] = find_seats(T, F, a.indoor)
        r = np.array(allr[name])
        print(name, len(r), np.round(r.mean(0), 2) if len(r) else '', flush=True)
    json.dump(allr, open(a.out, 'w'))
