"""Helpers for fitting straps, scarves and cloth to a sculpted body."""
import numpy as np
from scipy.ndimage import gaussian_filter1d
from . import geo
from .mesh import merge
from .sculpt import norm, v3, smooth_path


def ring(sc, center, axis, n=48, offset=0.004, reach=0.3, ref=(1, 0, 0), smooth=1.5):
    """Closed loop around a body part: rays cast inward toward `center` in the plane normal to `axis`."""
    c, a = v3(center), norm(axis)
    x = norm(v3(ref) - a * (v3(ref) @ a))
    y = np.cross(a, x)
    th = np.linspace(0, 2 * np.pi, n, endpoint=False)
    D = np.cos(th)[:, None] * x + np.sin(th)[:, None] * y
    hit, ok = sc.raycast(c + D * reach, -D, tmax=reach)
    r = np.linalg.norm(hit - c, axis=1)
    if not ok.any():
        raise ValueError('ring: nothing to wrap')
    r = np.interp(np.arange(n), np.nonzero(ok)[0], r[ok], period=n)
    if smooth:
        r = np.maximum(r, gaussian_filter1d(r, smooth, mode='wrap'))
    return c + D * (r + offset)[:, None], D


def drape(sc, G, offset=0.005, iters=6):
    """Push a (rows, cols, 3) sheet out of the body."""
    sh = G.shape
    P = np.array(G, float).reshape(-1, 3)
    for _ in range(iters):
        d = sc.dist(P, margin=0.1)
        inside = d < offset
        if not inside.any():
            break
        P[inside] += sc.grad(P[inside], margin=0.1) * (offset - d[inside])[:, None]
    return P.reshape(sh)


def strap(P, width, thick=0.002, N=None, closed=False, sc=None, offset=0.003):
    """Flat band along P lying on the surface."""
    P = np.asarray(P, float)
    if sc is not None:
        P = drape(sc, P, offset + thick)
    if N is None:
        N = sc.grad(P, h=0.004, margin=0.1) if sc is not None else np.tile([0, 1.0, 0], (len(P), 1))
    prof = geo.rrect(1.0, thick / (width / 2), min(thick, width / 2) / (width / 2) * 0.9, 2)
    return geo.tube(P, width / 2, up=N, profile=prof, closed=closed)


def on_body(sc, center, theta, y=None, reach=0.45):
    """Surface points around an upright body. theta (radians) 0 faces forward, +pi/2 faces +X."""
    th = np.atleast_1d(np.asarray(theta, float))
    C = np.array(np.broadcast_to(v3(center), (len(th), 3)))
    if y is not None:
        C[:, 1] = y
    D = np.c_[np.sin(th), np.zeros_like(th), -np.cos(th)]
    P, ok = sc.raycast(C + D * reach, -D, tmax=reach)
    if not ok.all():
        P[~ok] = sc.project(C[~ok])
    return P


def fitted_path(sc, pts, n=48, offset=0.006, closed=False, relax=4):
    """Smooth a path of control points and settle it onto the surface. Returns (P, N)."""
    pts = np.asarray(pts, float)
    if closed:
        P = smooth_path(np.vstack([pts[-1], pts, pts[:2]]), (len(pts) + 2) * 8 + 1)[8:-16]
        P = np.stack([np.interp(np.linspace(0, len(P), n, endpoint=False), np.arange(len(P) + 1), np.r_[P[:, c], P[0, c]]) for c in range(3)], 1)
    else:
        P = smooth_path(pts, n)
    P = sc.project(P, offset, 12)
    mode = 'wrap' if closed else 'nearest'
    for _ in range(relax):
        P = sc.project(gaussian_filter1d(P, 1.5, axis=0, mode=mode), offset, 4)
    N = norm(gaussian_filter1d(sc.grad(P, h=0.01, margin=0.1), 2, axis=0, mode=mode))
    return P, N


def webbing(P, N, width, thick=0.006, closed=False, sc=None, lift=0.0, cols=3, tiles=1.0, sink=0.004):
    """Stitched band that follows the curvature across its width. u runs across (0..1 on the face,
    the skirt shares the edges), v tiles along the length `tiles` times."""
    P, N = np.asarray(P, float), np.asarray(N, float)
    T = norm(np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else norm(np.gradient(P, axis=0))
    S = norm(np.cross(T, N))
    w = np.broadcast_to(np.asarray(width, float), (len(P),))[:, None, None] / 2
    x = np.linspace(-1, 1, cols)
    G = P[:, None] + S[:, None] * x[None, :, None] * w
    if sc is not None:
        G = sc.project(G.reshape(-1, 3), 0.0, 10).reshape(G.shape)
    L = np.broadcast_to(np.asarray(lift, float), (len(P),))[:, None, None]
    top = G + N[:, None] * (L + thick) + N[:, None] * (0.25 * thick * (1 - x ** 2))[None, :, None]
    e = 1.06
    skirt0 = G[:, 0] + (G[:, 0] - G[:, 1]) * (e - 1) * (cols - 1) / 2 - N * sink
    skirt1 = G[:, -1] + (G[:, -1] - G[:, -2]) * (e - 1) * (cols - 1) / 2 - N * sink
    prof = np.concatenate([skirt0[:, None], top, skirt1[:, None]], 1)
    xs = np.r_[0.0, x * 0.5 + 0.5, 1.0]
    xs = 0.02 + 0.96 * xs
    if closed:
        prof = np.concatenate([prof, prof[:1]]); Nn = np.vstack([N, N[:1]])
    else:
        Nn = N
    mid = prof[:, len(xs) // 2]
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(mid, axis=0), axis=1))]
    arc /= arc[-1]
    uv = np.stack(np.meshgrid(xs, arc), -1)
    if tiles != 1:
        # split into runs so the strip texture repeats
        cuts = np.linspace(0, 1, int(np.ceil(tiles)) + 1)
        outs = []
        for a, b in zip(cuts[:-1], cuts[1:]):
            s = np.r_[a, arc[(arc > a + 1e-6) & (arc < b - 1e-6)], b]
            Q = np.stack([[np.interp(s, arc, prof[:, j, c]) for c in range(3)] for j in range(len(xs))], 1).transpose(2, 1, 0)
            outs.append(_face(Q, np.stack(np.meshgrid(xs, (s - a) / (b - a)), -1), Nn, arc, s))
        return merge(outs)
    return _face(prof, uv, Nn, arc, arc)


def _face(G, uv, N, arc, s):
    m = geo.grid(G, uv=uv)
    nn = np.stack([np.interp(s, arc, N[:, c]) for c in range(3)], 1)
    if (m.n.reshape(*G.shape)[:, G.shape[1] // 2] * nn).sum() < 0:
        m = geo.grid(G, uv=uv, flip=True)
    return m


def frame_at(N, T):
    """Right-handed basis (across, along, outward) on a surface."""
    Z = norm(N); Y = norm(v3(T) - Z * (v3(T) @ Z)); X = np.cross(Y, Z)
    return np.stack([X, Y, Z], 1)


def buckle(c, R, hw, hl, r=0.004, n=3, sides=5, bar=True):
    """Rounded rectangular metal buckle with a centre bar."""
    loop = geo.rrect(hw, hl, min(hw, hl) * 0.35, n)
    W = lambda q: np.c_[q, np.zeros(len(q))] @ R.T + c
    ms = [geo.tube(W(loop), r, sides=sides, up=R[:, 2], closed=True)]
    if bar:
        ms.append(geo.tube(W(np.array([[-hw, 0.0], [hw, 0.0]])), r * 0.8, sides=max(sides - 1, 3), up=R[:, 2]))
        ms.append(geo.tube(W(np.array([[0.0, 0.0], [0.0, hl * 1.1]])), r * 0.6, sides=3, up=R[:, 2]))
    return merge(ms)
