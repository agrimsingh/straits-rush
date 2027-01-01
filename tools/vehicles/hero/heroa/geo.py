"""Mesh construction helpers. Everything is authored in the game frame: +X right, +Y up, -Z forward."""
import numpy as np

A = lambda x: np.asarray(x, dtype=np.float64)


def norm(v):
    v = A(v)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def smooth(a, b, x):
    t = np.clip((A(x) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def rot(axis, ang):
    x, y, z = norm(axis)
    c, s = np.cos(ang), np.sin(ang)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + s * K + (1 - c) * K @ K


def align(a, b):
    """Rotation taking direction a onto b."""
    a, b = norm(a), norm(b)
    c = np.cross(a, b)
    d = float(a @ b)
    if np.linalg.norm(c) < 1e-8:
        if d > 0:
            return np.eye(3)
        o = np.cross(a, [1, 0, 0] if abs(a[0]) < 0.9 else [0, 1, 0])
        return rot(o, np.pi)
    return rot(c, np.arctan2(np.linalg.norm(c), d))


def frame(fwd, up=(0, 1, 0)):
    """Matrix whose columns are right, up, fwd."""
    f = norm(fwd)
    if abs(f @ norm(up)) > 0.98:
        up = (1, 0, 0) if abs(f[0]) < 0.9 else (0, 0, 1)
    r = norm(np.cross(up, f))
    return np.stack([r, np.cross(f, r), f], 1)


class Mesh:
    """Triangle mesh. `aux` holds per-vertex coordinates the material stage may use."""

    def __init__(self, v, f, n=None, aux=None):
        self.v = A(v).reshape(-1, 3)
        self.f = np.asarray(f, np.int64).reshape(-1, 3)
        self.n = None if n is None else A(n)
        self.aux = np.zeros((len(self.v), 3)) if aux is None else A(aux)

    def copy(self):
        return Mesh(self.v.copy(), self.f.copy(), None if self.n is None else self.n.copy(), self.aux.copy())

    def xform(self, M=None, t=(0, 0, 0), s=1.0):
        M = np.eye(3) if M is None else A(M)
        L = M * A(s)
        v = self.v @ L.T + A(t)
        f = self.f[:, ::-1] if np.linalg.det(L) < 0 else self.f
        n = None if self.n is None else norm(self.n @ np.linalg.inv(L))
        return Mesh(v, f.copy(), n, self.aux.copy())

    def move(self, *t):
        return self.xform(t=t[0] if len(t) == 1 else t)

    def mirror(self):
        return self.xform(s=(-1, 1, 1))

    def aim(self, at, d, up=(0, 1, 0)):
        """Place a part modelled along +Z so that +Z points along d."""
        return self.xform(frame(d, up), at)

    def flip(self):
        return Mesh(self.v, self.f[:, ::-1].copy(), None if self.n is None else -self.n, self.aux)

    def warp(self, fn):
        return Mesh(fn(self.v.copy()), self.f.copy(), None, self.aux.copy())

    def face_normals(self):
        a, b, c = (self.v[self.f[:, i]] for i in range(3))
        return np.cross(b - a, c - a)

    def smooth_normals(self):
        fn = self.face_normals()
        n = np.zeros_like(self.v)
        for i in range(3):
            np.add.at(n, self.f[:, i], fn)
        self.n = norm(n)
        return self

    def outward(self):
        """Make a closed mesh wind outward."""
        a, b, c = (self.v[self.f[:, i]] for i in range(3))
        vol = np.einsum('ij,ij->i', a, np.cross(b, c)).sum()
        return self.flip() if vol < 0 else self

    def facing(self, d):
        fn = self.face_normals()
        d = A(d)
        if d.ndim == 1:
            s = (fn @ d).sum()
        else:
            s = np.einsum('ij,ij->i', fn, d[self.f[:, 0]]).sum()
        return self.flip() if s < 0 else self

    def shade(self, angle=50):
        """Split vertices along creases sharper than `angle` degrees and assign smooth normals."""
        if self.n is not None:
            return self
        fn = self.face_normals()
        un = norm(fn)
        nf = len(self.f)
        cv = self.f.ravel()
        cf = np.repeat(np.arange(nf), 3)
        order = np.argsort(cv, kind='stable')
        cv, cf = cv[order], cf[order]
        cosang = np.cos(np.radians(angle))
        # Pairwise accumulation inside each vertex group, vectorised by rank.
        start = np.r_[0, np.flatnonzero(np.diff(cv)) + 1]
        cnt = np.diff(np.r_[start, len(cv)])
        grp = np.repeat(start, cnt)
        gcnt = np.repeat(cnt, cnt)
        acc = np.zeros((len(cv), 3))
        for k in range(cnt.max() if len(cnt) else 0):
            m = gcnt > k
            o = cf[grp[m] + k]
            me = cf[m]
            w = (np.einsum('ij,ij->i', un[me], un[o]) > cosang)[:, None]
            acc[m] += fn[o] * w
        acc = norm(acc)
        key = np.c_[cv, np.round(acc * 60)].astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        f = np.empty(len(cv), np.int64)
        f[order] = inv.ravel()
        src = cv[first]
        return Mesh(self.v[src], f.reshape(-1, 3), acc[first], self.aux[src])

    def two_sided(self):
        m = self.shade()
        return merge(m, m.flip())

    @property
    def tris(self):
        return len(self.f)


def merge(*ms):
    ms = [m for m in ms if m is not None and len(m.f)]
    if any(m.n is not None for m in ms):
        ms = [m.shade() for m in ms]
    off = np.cumsum([0] + [len(m.v) for m in ms[:-1]])
    return Mesh(np.concatenate([m.v for m in ms]), np.concatenate([m.f + o for m, o in zip(ms, off)]),
                np.concatenate([m.n for m in ms]) if ms[0].n is not None else None, np.concatenate([m.aux for m in ms]))


def grid(P, wrap_u=False, wrap_v=False, aux=None):
    """Quads over a (nu, nv, 3) array of points."""
    P = A(P)
    nu, nv = P.shape[:2]
    if aux is None:
        u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv), indexing='ij')
        aux = np.stack([u, v, np.zeros_like(u)], -1)
    i, j = np.meshgrid(np.arange(nu if wrap_u else nu - 1), np.arange(nv if wrap_v else nv - 1), indexing='ij')
    i2, j2 = (i + 1) % nu, (j + 1) % nv
    a, b, c, d = i * nv + j, i2 * nv + j, i2 * nv + j2, i * nv + j2
    f = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
    return Mesh(P.reshape(-1, 3), f, aux=A(aux).reshape(-1, 3))


def spline(pts, n, closed=False):
    """Centripetal-ish Catmull-Rom resample of a polyline."""
    P = A(pts)
    if closed:
        Q = np.concatenate([P[-1:], P, P[:2]])
        segs = len(P)
        t = np.linspace(0, segs, n, endpoint=False)
    else:
        Q = np.concatenate([2 * P[:1] - P[1:2], P, 2 * P[-1:] - P[-2:-1]])
        segs = len(P) - 1
        t = np.linspace(0, segs, n)
    i = np.minimum(t.astype(int), segs - 1)
    s = (t - i)[:, None]
    p0, p1, p2, p3 = Q[i], Q[i + 1], Q[i + 2], Q[i + 3]
    return 0.5 * (2 * p1 + (p2 - p0) * s + (2 * p0 - 5 * p1 + 4 * p2 - p3) * s * s + (3 * p1 - p0 - 3 * p2 + p3) * s ** 3)


def curve(keys, vals):
    """Smooth monotone-ish interpolation through keys."""
    from scipy.interpolate import PchipInterpolator
    keys = A(keys)
    f = PchipInterpolator(keys, A(vals), axis=0)
    return lambda x: f(np.clip(x, keys[0], keys[-1]))


def fillet(pts, r, k=4):
    """Round the corners of a polyline."""
    P = A(pts)
    out = [P[0]]
    for i in range(1, len(P) - 1):
        a, b, c = P[i - 1], P[i], P[i + 1]
        la, lc = np.linalg.norm(a - b), np.linalg.norm(c - b)
        d = min(r, la * 0.45, lc * 0.45)
        p, q = b + (a - b) / la * d, b + (c - b) / lc * d
        for t in np.linspace(0, 1, k):
            out.append((1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q)
    out.append(P[-1])
    return np.array(out)


def cap(ring, centre=None):
    ring = A(ring)
    c = ring.mean(0) if centre is None else A(centre)
    n = len(ring)
    f = [(n, i, (i + 1) % n) for i in range(n)]
    return Mesh(np.vstack([ring, c]), f)


def sweep(path, r=0.01, sides=8, closed=False, caps=True, profile=None, up=None, scale=None):
    """Sweep a circle or 2D profile along a path. `r` may be per point; `scale` (n, 2)."""
    P = A(path)
    n = len(P)
    if closed:
        T = norm(np.roll(P, -1, 0) - np.roll(P, 1, 0))
    else:
        T = norm(np.gradient(P, axis=0))
    if profile is None:
        a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        profile = np.c_[np.cos(a), np.sin(a)]
        sc = np.broadcast_to(A(r), (n,))[:, None] * np.ones(2)
    else:
        profile = A(profile)
        sc = np.ones((n, 2))
    if scale is not None:
        sc = sc * np.broadcast_to(A(scale), (n, 2)) if np.ndim(scale) else sc * scale
    if up is not None:
        U = np.broadcast_to(A(up), (n, 3))
        N = norm(U - T * (U * T).sum(1, keepdims=True))
    else:
        N = np.zeros_like(P)
        N[0] = frame(T[0])[:, 1]
        for i in range(1, n):
            N[i] = norm(N[i - 1] - T[i] * (N[i - 1] @ T[i]))
    B = np.cross(N, T)
    R = P[:, None] + (B[:, None] * profile[None, :, :1] * sc[:, None, :1]) + (N[:, None] * profile[None, :, 1:] * sc[:, None, 1:])
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    aux = np.zeros(R.shape)
    aux[..., 0] = L[:, None]
    aux[..., 1] = np.linspace(0, 1, len(profile), endpoint=False)[None]
    aux[..., 2] = (L / max(L[-1], 1e-9))[:, None]
    m = grid(R, wrap_u=closed, wrap_v=True, aux=aux)
    # Orientation: outward from the path.
    m = m.facing(m.v - np.repeat(P, len(profile), 0))
    if caps and not closed:
        c0, c1 = cap(R[0]).facing(-T[0]), cap(R[-1]).facing(T[-1])
        c1.aux[:, 0] = L[-1]; c1.aux[:, 2] = 1
        m = merge(m, c0, c1)
    return m


def lathe(prof, seg=32, arc=2 * np.pi):
    """Revolve (radius, z) pairs about +Z. Walk the profile from the back toward the front on the outside."""
    prof = A(prof)
    full = arc >= 2 * np.pi - 1e-6
    a = np.linspace(0, arc, seg, endpoint=not full)
    r, z = prof[:, 0], prof[:, 1]
    P = np.stack([r[None] * np.cos(a)[:, None], r[None] * np.sin(a)[:, None], np.broadcast_to(z, (seg, len(r)))], -1)
    aux = np.stack([np.broadcast_to(a[:, None] / (2 * np.pi), P.shape[:2]), np.broadcast_to(r, P.shape[:2]), P[..., 2]], -1)
    return grid(P, wrap_u=full, aux=aux)


def superellipse(n, w, h, e=2.0, phase=0.0):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False) + phase
    c, s = np.cos(a), np.sin(a)
    return np.c_[w * np.sign(c) * np.abs(c) ** (2 / e), h * np.sign(s) * np.abs(s) ** (2 / e)]


def rrect(w, h, r, k=3):
    """Rounded rectangle outline centred on the origin."""
    r = min(r, w / 2 - 1e-5, h / 2 - 1e-5)
    out = []
    for i, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        for a in np.linspace(i * np.pi / 2, (i + 1) * np.pi / 2, k):
            out.append((sx * (w / 2 - r) + r * np.cos(a), sy * (h / 2 - r) + r * np.sin(a)))
    return np.array(out)


def extrude(outline, depth, bevel=0.0, k=2):
    """Extrude a convex-ish 2D outline along Z, centred, with rounded rims."""
    O = A(outline)
    c = O.mean(0)
    d = O - c
    rad = np.linalg.norm(d, axis=1, keepdims=True)
    inset = lambda b: c + d * np.maximum(rad - b, rad * 0.2) / rad
    h = depth / 2
    if bevel > 0:
        bevel = min(bevel, h * 0.95)
        ang = np.linspace(0, np.pi / 2, k + 1)
        rings = [(inset(bevel * (1 - np.sin(t))), -h + bevel * (1 - np.cos(t))) for t in ang]
        rings += [(inset(bevel * (1 - np.cos(t))), h - bevel * (1 - np.sin(t))) for t in ang]
    else:
        rings = [(O, -h), (O, h)]
    P = np.array([np.c_[o, np.full(len(o), z)] for o, z in rings])
    side = grid(P, wrap_v=True).facing(np.c_[P[..., :2] - c, np.zeros(P.shape[:2] + (1,))].reshape(-1, 3))
    return merge(side, cap(P[0]).facing((0, 0, -1)), cap(P[-1]).facing((0, 0, 1)))


def box(w, h, d, r=0.005, k=2):
    return extrude(rrect(w, h, max(r, 1e-4), k + 1), d, r, k)


def cyl(r, length, seg=16, bevel=0.0, r2=None):
    """Cylinder along Z centred on the origin."""
    r2 = r if r2 is None else r2
    h = length / 2
    b = bevel
    if b > 0:
        return lathe([(0, -h), (r - b, -h), (r, -h + b), (r2, h - b), (r2 - b, h), (0, h)], seg)
    return lathe([(0, -h), (r, -h), (r2, h), (0, h)], seg)


def rod(a, b, r, seg=8, caps=False):
    return sweep([a, b], r, seg, caps=caps)


def torus(R, r, seg=32, sides=8):
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    return sweep(np.c_[R * np.cos(a), R * np.sin(a), 0 * a], r, sides, closed=True, up=(0, 0, 1))


def ellipsoid(rx, ry, rz, seg=16, rings=10):
    t = np.linspace(-np.pi / 2, np.pi / 2, rings + 1)
    return lathe(np.c_[np.cos(t), np.sin(t)], seg).xform(s=(rx, ry, rz))


def helix(a, b, R, r, turns, per=12, sides=5):
    a, b = A(a), A(b)
    M = frame(b - a)
    L = np.linalg.norm(b - a)
    t = np.linspace(0, 1, int(turns * per) + 1)
    ang = t * turns * 2 * np.pi
    # Closed end coils.
    z = np.clip((t - 0.5) * 1.12 + 0.5, 0.02, 0.98) * L
    P = np.c_[R * np.cos(ang), R * np.sin(ang), z] @ M.T + a
    return sweep(P, r, sides, caps=False)


def bolt(r=0.006, h=None):
    h = h or r * 0.6
    return merge(lathe([(r * 1.5, 0), (r * 1.5, h * 0.25), (r, h * 0.3)], 10), lathe([(r, 0), (r, h), (r * 0.8, h * 1.15), (0, h * 1.15)], 6))


def subdivide(P, levels=1, wrap_v=True):
    """Catmull-Clark subdivision of an open-ended (nu, nv, 3) cage that keeps the grid layout."""
    P = A(P)
    for _ in range(levels):
        Q = P if wrap_v else P
        nu, nv = Q.shape[:2]
        nxt = lambda X: np.roll(X, -1, 1)
        prv = lambda X: np.roll(X, 1, 1)
        if not wrap_v:
            raise ValueError('wrap_v only')
        F = (Q[:-1] + Q[1:] + nxt(Q[:-1]) + nxt(Q[1:])) / 4
        Eu = (Q[:-1] + Q[1:] + F + prv(F)) / 4          # edge along u
        Ev = np.empty_like(Q)                             # edge along v
        mid = (Q + nxt(Q)) / 2
        Ev[1:-1] = (Q[1:-1] + nxt(Q[1:-1]) + F[1:] + F[:-1]) / 4
        Ev[0], Ev[-1] = mid[0], mid[-1]
        V = Q.copy()
        Fa = (F[1:] + F[:-1] + prv(F[1:]) + prv(F[:-1])) / 4
        c = Q[1:-1]
        Ra = ((c + Q[2:]) + (c + Q[:-2]) + (c + nxt(c)) + (c + prv(c))) / 8
        V[1:-1] = (Fa + 2 * Ra + c) / 4
        V[0] = (prv(Q[0]) + 6 * Q[0] + nxt(Q[0])) / 8
        V[-1] = (prv(Q[-1]) + 6 * Q[-1] + nxt(Q[-1])) / 8
        O = np.empty((2 * nu - 1, 2 * nv, 3))
        O[::2, ::2], O[::2, 1::2], O[1::2, ::2], O[1::2, 1::2] = V, Ev, Eu, F
        P = O
    return P


def subset(m, keep):
    """Faces where `keep` is true, with unused vertices dropped."""
    f = m.f[keep]
    used, inv = np.unique(f, return_inverse=True)
    return Mesh(m.v[used], inv.reshape(-1, 3), None if m.n is None else m.n[used], m.aux[used])
