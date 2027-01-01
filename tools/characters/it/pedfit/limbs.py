"""Arms as closed shells of their own, so they can swing clear of the trunk and of each other."""
import numpy as np
from body3d import SIDES, SG, row, PPM, FOOT

unit = lambda v: v / max(np.linalg.norm(v), 1e-9)


def tube(C, A, W, across, seg):
    """Closed tube through centres C with half sizes A (along `across`) and W (perpendicular)."""
    C = np.asarray(C, float)
    ang = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    V = [C[0] - unit(C[1] - C[0]) * 0.004]
    for i, c in enumerate(C):
        d = unit(C[min(i + 1, len(C) - 1)] - C[max(i - 1, 0)])
        u = across - d * (across @ d)
        if np.linalg.norm(u) < 0.2: u = np.cross(d, [0, 0, 1.0])
        u = unit(u); v = np.cross(d, u)
        V += list(c + np.cos(ang)[:, None] * A[i] * u + np.sin(ang)[:, None] * W[i] * v)
    V.append(C[-1] + unit(C[-1] - C[-2]) * 0.004)
    V = np.array(V); T = []
    at = lambda i, j: 1 + i * seg + j % seg
    for j in range(seg):
        T += [[0, at(0, j + 1), at(0, j)], [len(V) - 1, at(len(C) - 1, j), at(len(C) - 1, j + 1)]]
        for i in range(len(C) - 1): T += [[at(i, j), at(i, j + 1), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i + 1, j)]]
    T = np.array(T); o = C.mean(0)
    vol = np.einsum('ij,ij->i', V[T[:, 0]] - o, np.cross(V[T[:, 1]] - o, V[T[:, 2]] - o)).sum()
    return V, T if vol > 0 else T[:, ::-1]


def arrange(b):
    """Keeps the observed chains; hanging arms stay just clear of the trunk."""
    b.seen = {k: b.chain(k).copy() for k in SIDES}
    b.phone = None
    J = b.J
    for k in SIDES:
        sh, el, wr = J['sh' + k], J['el' + k], J['wr' + k]
        rad, K, sg = min(b.rad[k], 0.045), b.k, SG[k]
        for p in (el, wr):
            xs = np.nonzero(b.core[row(p[1])])[0]
            if not len(xs): continue
            edge = ((xs.min() if sg < 0 else xs.max()) - b.core.shape[1] / 2) / PPM
            if (p[0] - edge) * sg < rad * 0.8: p[0] = edge + sg * rad * 0.8
        # Plausible bone lengths.
        for a, c, L in ((sh, el, 0.29 * K), (el, wr, 0.255 * K)):
            d = c - a; n = np.linalg.norm(d)
            if not 0.8 * L < n < 1.2 * L: c[:] = a + d / max(n, 1e-6) * np.clip(n, 0.8 * L, 1.2 * L)


def arm(b, k, seg=10, fine=True):
    K, sg = b.k, SG[k]
    sh, el, wr = b.J['sh' + k], b.J['el' + k], b.J['wr' + k]
    rad = float(np.clip(b.rad[k] * 1.05, (0.038 if b.sex == 'f' else 0.042) * K, 0.05 * K))
    up, fo = unit(el - sh), unit(wr - el)
    root = sh + [-sg * 0.035, -0.02, 0]
    C, A, W = [], [], []
    def ring(c, a, w=None): C.append(np.asarray(c)); A.append(a); W.append(a if w is None else w)
    ring(root - up * rad * 0.6, rad * 0.45)
    for t, r in (((0, 0.95), (0.15, 1.08), (0.4, 1.02), (0.7, 0.92), (0.88, 0.86)) if fine else ((0.05, 1.05), (0.5, 1.05))):
        ring(root + (el - root) * t, rad * r)
    ring(el, rad * 0.84)
    for t, r in (((0.14, 0.87), (0.3, 0.85), (0.6, 0.72), (1.0, 0.58)) if fine else ((1.0, 0.62),)):
        ring(el + (wr - el) * t, rad * r)
    hd = fo
    across = np.array([1.0, 0, 0])
    # A relaxed hand: fingers curl toward the palm and taper to the fingertips.
    H = 0.16 * K
    inward = -sg * unit(across - hd * (across @ hd))
    prof = ((0.12, 0.019, 0.03, 0), (0.3, 0.018, 0.038, 0.002), (0.52, 0.016, 0.039, 0.006), (0.72, 0.013, 0.035, 0.014), (0.88, 0.011, 0.028, 0.024), (1.0, 0.007, 0.016, 0.034))
    if not fine: prof = prof[1::2]
    for t, a, w, curl in prof: ring(wr + hd * H * t + inward * curl * K, a * K, w * K)
    if fine:
        V, T = tube(C, A, W, across, seg)
        # Thumb along the front edge of the palm.
        fwd = unit(np.cross(hd, across)); fwd = fwd if fwd[2] > 0 else -fwd
        o = wr + hd * H * 0.2 + fwd * 0.022 * K
        tc = [o, o + (hd * 0.035 + fwd * 0.022 + inward * 0.012) * K, o + (hd * 0.07 + fwd * 0.026 + inward * 0.022) * K, o + (hd * 0.09 + fwd * 0.022 + inward * 0.028) * K]
        tr = np.array([0.016, 0.013, 0.0105, 0.007]) * K
        v2, t2 = tube(tc, tr, tr, across, 6)
        return np.vstack([V, v2]), np.vstack([T, t2 + len(V)])
    return tube(C, A, W, across, seg)


def build(b, seg=10, fine=True):
    """Both arms (and a phone) as one mesh, with the part of each vertex: 1 right, 2 left, 3 phone."""
    V, T, P, o = [], [], [], 0
    shells = [(arm(b, k, seg, fine), i + 1) for i, k in enumerate(SIDES)]
    for (v, t), p in shells:
        V.append(v); T.append(t + o); P.append(np.full(len(v), p)); o += len(v)
    return np.concatenate(V), np.concatenate(T), np.concatenate(P)
