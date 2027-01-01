"""Cheap far levels: separate low shells that share one small set of texture charts."""
import numpy as np
import raster3d as R, skin3d as S, limbs as L
from body3d import SIDES, seg_dist
from sheets import fill
from body3d import CH, FOOT, PPM


def rows(y): return np.clip(np.round(CH - FOOT - np.asarray(y) * PPM).astype(int), 0, CH - 1)


def shell(b, V, T, tris, level, pose=None):
    """A low trunk with coarse arms. V, T is the trunk before slimming."""
    if level == 0: av, aT, ap = L.build(b, 5, False)
    else:
        vs, ts, ps, o = [], [], [], 0
        for i, k in enumerate(SIDES):
            sh, el, wr = b.J['sh' + k], b.J['el' + k], b.J['wr' + k]
            r = float(np.clip(b.rad[k] * 1.25, 0.05 * b.k, 0.06 * b.k))
            tip = wr + L.unit(wr - el) * 0.08 * b.k
            root = sh + [0.25 * (b.cx_sh - sh[0]), -0.02, 0]
            v, t = L.tube([root, el, tip], [r, r * 0.9, r * 0.6], [r, r * 0.9, r * 0.6], np.array([1.0, 0, 0.3]), 3)
            t = t[(t != 0).all(1)]  # the root is buried in the shoulder
            vs.append(v); ts.append(t + o); ps.append(np.full(len(v), i + 1)); o += len(v)
        av, aT, ap = np.concatenate(vs), np.concatenate(ts), np.concatenate(ps)
    if level > 0: v, t = slices(b, pose is not None)
    else: v, t = reduced(V, T, tris - len(aT), pose)
    return np.vstack([v, av]), np.vstack([t, aT + len(v)]), np.r_[np.zeros(len(v), int), ap]


def reduced(V, T, n, pose):
    # A seated shell is reduced in its seated pose, so no facet bridges the bend.
    t = R.reduce(V if pose is None else pose(V), T, n, 1.0)
    used, inv = np.unique(t, return_inverse=True)
    return V[used], inv.reshape(-1, 3)


def slices(b, seated):
    """The coarsest trunk as three prisms measured from cross-sections: body with head, and each leg."""
    K, F = b.k, b.vol > 0
    X = b.lo[0] + b.vox * np.arange(F.shape[0]); Z = b.lo[2] + b.vox * np.arange(F.shape[2])
    def cut(y, side=0, reach=9.0, cx=0.0):
        j = int(round((y - b.lo[1]) / b.vox))
        for d in (0, 1, -1, 2, -2, 3, -3, 4, -4):
            m = F[:, int(np.clip(j + d, 0, F.shape[1] - 1))] & (np.abs(X - cx) < reach)[:, None]
            if side: m = m & (((X - b.cx_hip) * side > 0)[:, None])
            if m.sum() > 3: break
        else: return np.array([b.cx_hip + side * 0.09, y, b.J['hipR'][2]]), 0.06, 0.06
        i, k = np.nonzero(m)
        x0, x1, z0, z1 = X[i.min()], X[i.max()], Z[k.min()], Z[k.max()]
        return np.array([(x0 + x1) / 2, y, (z0 + z1) / 2]), max((x1 - x0) / 2, 0.035), max((z1 - z0) / 2, 0.035)
    hip = (b.J['hipR'][1] + b.J['hipL'][1]) / 2; knee = float(np.clip((b.J['knR'][1] + b.J['knL'][1]) / 2, 0.42 * K, 0.56 * K))
    def prism(C, ring, low, high):
        seg = len(ring); V = [C[0][0] - [0, 0.01, 0]]
        for c, a, w in C: V += [c + [u * a, 0, q * w] for u, q in ring]
        V.append(C[-1][0] + [0, 0.05 if high else 0.0, 0])
        V = np.array(V); at = lambda i, j: 1 + i * seg + j % seg; T = []
        for j in range(seg):
            if low: T.append([0, at(0, j), at(0, j + 1)])
            if high: T.append([len(V) - 1, at(len(C) - 1, j + 1), at(len(C) - 1, j)])
            for i in range(len(C) - 1): T += [[at(i, j), at(i + 1, j), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i, j + 1)]]
        T = np.array(T); o = V.mean(0)
        vol = np.einsum('ij,ij->i', V[T[:, 0]] - o, np.cross(V[T[:, 1]] - o, V[T[:, 2]] - o)).sum()
        return V, T if vol > 0 else T[:, ::-1]
    # A diamond splits cleanly into front and back.
    diamond = [(1.1, 0), (0, 1.15), (-1.1, 0), (0, -1.15)]
    tri = [(0, 1.05), (-1.0, -0.7), (1.0, -0.7)]
    chin = max(b.nose[1] - 0.1 * K, b.shy + 0.1)
    body = [cut(hip - (0.02 if seated else 0.1)), cut(b.shy - 0.05, reach=b.half_sh + 0.06, cx=b.cx_sh),
            cut(chin, reach=0.11, cx=b.nose[0]), cut(b.H - 0.06, reach=0.12, cx=b.nose[0])]
    if not seated: body.insert(1, cut((hip + b.shy) / 2 - 0.05, reach=b.half_sh + 0.08, cx=(b.cx_sh + b.cx_hip) / 2))
    parts = [prism(body, diamond, False, True)]
    for sg in (-1, 1):
        ys = [0.02, knee, hip - 0.08, hip + 0.1] if seated else [0.02, knee, hip]
        parts.append(prism([cut(y, sg) for y in ys], tri, True, False))
    V, T, o = [], [], 0
    for v, t in parts: V.append(v); T.append(t + o); o += len(v)
    return np.concatenate(V), np.concatenate(T)


def halves(b, V, T, part):
    """Part of each triangle and whether it belongs to the rear half."""
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    tp = part[T].max(1); c = V[T].mean(1)
    r = rows(c[:, 1]); zc = (b.zb[r] + b.zf[r]) / 2; hz = np.maximum((b.zf[r] - b.zb[r]) / 2, 0.05)
    zc = np.where(c[:, 1] > b.shy + 0.06, b.hz, zc)
    # On the trunk, depth decides with the normal, so a coarse facet can't flip a patch of face to the back.
    k = np.where(tp == 0, 0.5 * fn[:, 2] + (c[:, 2] - zc) / hz, fn[:, 2])
    return tp, (k < 0).astype(int)


def charts(b, V, T, part, tpm, pad=2):
    """Front and back projections per part, shared by every far shell. Returns (charts, per-vertex uv of each chart)."""
    tp, back = halves(b, V, T, part)
    out = []
    for p in range(4):
        for side in (0, 1):
            fs = np.nonzero((tp == p) & (back == side))[0]
            if not len(fs): continue
            ids, inv = np.unique(T[fs], return_inverse=True)
            q = project(b, V[ids], p) * tpm
            lo = q.min(0); q = q - lo + pad
            wh = tuple(int(c) for c in np.ceil(q.max(0)) + 1 + pad)
            out.append(dict(wh=wh, ids=ids, uv=q, T=inv.reshape(-1, 3), part=p, side=side, lo=lo))
    return out


def project(b, P, p):
    if p in (1, 2):
        # Arms unroll along their length, whichever way they point.
        c = b.chain(SIDES[p - 1]); best = np.full(len(P), 9.0); s = np.zeros(len(P)); w = np.zeros(len(P)); acc = 0.0
        for i in range(len(c) - 1):
            d, t = seg_dist(P, c[i], c[i + 1]); ax = c[i + 1] - c[i]; n = max(np.linalg.norm(ax), 1e-3); ax = ax / n
            u = np.cross(ax, [0, 0, 1.0]); u = u / max(np.linalg.norm(u), 1e-3) if np.linalg.norm(u) > 0.2 else np.array([1.0, 0, 0])
            m = d < best; best[m] = d[m]; s[m] = acc + t[m] * n; w[m] = ((P - c[i]) @ u)[m]; acc += n
        return np.c_[w, s]
    return P[:, :2].copy()


def paint(b, srcs, V, N, C, light):
    for c in C:
        w, h = c['wh']
        tid, bc, _ = R.raster(np.c_[c['uv'], V[c['ids'], 2] * (1 if c['side'] == 0 else -1)], c['T'], w, h)
        m = tid >= 0
        P = R.interp(V[c['ids']], c['T'], tid, bc)[m]; Nn = R.interp(N[c['ids']], c['T'], tid, bc)[m]
        if not len(P):
            P, Nn = V[c['ids'][:1]], N[c['ids'][:1]]
        Nn = Nn / np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-9)
        pt = np.full(len(P), c['part'])
        val = S.shade(b, srcs, P, Nn, pt)
        if light: val[:, :3] = light(b, val, P, Nn, pt)
        if m.any():
            img = np.zeros((h, w, 7), np.float32); img[m] = val; c['img'] = fill(img, m)
        else: c['img'] = np.tile(val[0].astype(np.float32), (h, w, 1))


def borrow(b, V, T, part, C, tpm, pad=2):
    """Maps a coarser shell onto the charts of a finer one."""
    tp, back = halves(b, V, T, part)
    have = {(c['part'], c['side']): i for i, c in enumerate(C)}
    which = np.array([have.get((p, s), have.get((p, 1 - s), 0)) for p, s in zip(tp, back)])
    out = []
    for i, c in enumerate(C):
        fs = np.nonzero(which == i)[0]
        if not len(fs): continue
        ids, inv = np.unique(T[fs], return_inverse=True)
        q = np.clip(project(b, V[ids], c['part']) * tpm - c['lo'] + pad, 0.5, np.array(c['wh']) - 1.5)
        out.append((i, ids, q, inv.reshape(-1, 3)))
    return out
