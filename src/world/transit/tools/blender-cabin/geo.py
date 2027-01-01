"""Mesh building for the baked cabin. Coordinates are the game's: metres, +Y up, forward -Z.

Every surface is a patch with its own lightmap chart (in metres) or, for small fittings,
per-vertex light. Patches collect into named modules.
"""
import math
import numpy as np


def V(*a):
    return np.array(a if len(a) > 1 else a[0], dtype=float)


def norm(a):
    a = np.asarray(a, float)
    l = np.linalg.norm(a, axis=-1, keepdims=True)
    return a / np.maximum(l, 1e-12)


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(a, b, v):
    t = np.clip((np.asarray(v, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def arclen(p):
    p = np.asarray(p, float)
    return np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])


def spline(k, per=4):
    """Catmull-Rom through the points."""
    k = np.asarray(k, float)
    n = len(k)
    out = []
    for i in range(n - 1):
        a, b, c, d = k[max(i - 1, 0)], k[i], k[i + 1], k[min(i + 2, n - 1)]
        for j in range(per):
            t = j / per
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(k[-1])
    return np.array(out)


def fillet(pts, r, steps=4, closed=False):
    """Round the corners of a polyline. `r` may be one radius or one per point."""
    p = np.asarray(pts, float)
    n = len(p)
    rs = r if isinstance(r, (list, tuple, np.ndarray)) else [r] * n
    out = []
    for i in range(n):
        if (not closed and i in (0, n - 1)) or rs[i] <= 0:
            out.append(p[i]); continue
        a, b, c = p[i - 1], p[i], p[(i + 1) % n]
        da, dc = a - b, c - b
        la, lc = np.linalg.norm(da), np.linalg.norm(dc)
        da, dc = da / la, dc / lc
        ang = math.acos(np.clip(da @ dc, -1, 1))
        if ang > math.pi - 1e-3:
            out.append(b); continue
        t = min(rs[i] / math.tan(ang / 2), la * 0.49, lc * 0.49)
        s, e = b + da * t, b + dc * t
        for j in range(steps + 1):
            u = j / steps
            out.append((1 - u) ** 2 * s + 2 * u * (1 - u) * b + u * u * e)
    return np.array(out)


def rrect(x0, y0, x1, y1, r, seg=4, top=None):
    """Counter-clockwise rounded rectangle."""
    top = r if top is None else top
    out = []
    for cx, cy, a0, rr in ((x1 - r, y0 + r, -90, r), (x1 - top, y1 - top, 0, top), (x0 + top, y1 - top, 90, top), (x0 + r, y0 + r, 180, r)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            out.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    return np.array(out)


def area2(p):
    p = np.asarray(p)
    q = np.roll(p, -1, 0)
    return 0.5 * np.sum(p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1])


def offset2(p, d, closed=True):
    """Offset a counter-clockwise outline inward by d."""
    p = np.asarray(p, float)
    n = len(p)
    e = np.roll(p, -1, 0) - p
    e = norm(e)
    en = np.stack([-e[:, 1], e[:, 0]], 1)
    prev = np.roll(en, 1, 0)
    if not closed:
        prev[0] = en[0]; en = en.copy(); en[-1] = en[-2]
    m = norm(prev + en)
    k = 1 / np.maximum((m * en).sum(1), 0.5)
    return p + m * (d * k)[:, None]


def triangulate(p):
    """Ear clipping for a simple polygon."""
    p = np.asarray(p, float)
    idx = list(range(len(p)))
    if area2(p) < 0:
        idx.reverse()
    out = []
    cr = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    guard = 0
    while len(idx) > 3 and guard < 5000:
        guard += 1
        cut = False
        m = len(idx)
        for i in range(m):
            ia, ib, ic = idx[i - 1], idx[i], idx[(i + 1) % m]
            A, B, C = p[ia], p[ib], p[ic]
            c = cr(A, B, C)
            if abs(c) < 1e-10:
                idx.pop(i); cut = True; break
            if c < 0:
                continue
            if any(cr(A, B, p[k]) > 1e-10 and cr(B, C, p[k]) > 1e-10 and cr(C, A, p[k]) > 1e-10 for k in idx if k not in (ia, ib, ic)):
                continue
            out.append((ia, ib, ic)); idx.pop(i); cut = True; break
        if not cut:
            break
    for i in range(1, len(idx) - 1):
        out.append((idx[0], idx[i], idx[i + 1]))
    return np.array(out, int).reshape(-1, 3)


class Chart:
    """A rectangle of lightmap, sized in metres."""
    def __init__(self, w, h, density=1.0, lo=(0, 0)):
        self.w, self.h, self.density, self.lo = max(w, 1e-3), max(h, 1e-3), density, np.array(lo, float)
        self.at = None  # (x, y, sx, sy) in texels once packed


class Patch:
    def __init__(self, mat, pos, nrm, uv, tri, lm=None, chart=None, var=0.5, mode='map'):
        self.mat, self.pos, self.nrm, self.uv, self.tri = mat, pos, nrm, uv, tri
        self.lm, self.chart, self.var, self.mode = lm, chart, var, mode
        self.light = None
        self.cast = True
        self.tag = ''
        self.slot = 0
        self.shape = None   # (rows, columns) of a grid
        self.far = None     # False drops it from the reduced mesh, True keeps every triangle


class Mesh:
    """Collects patches under a stack of transforms."""

    def __init__(self):
        self.patches = []
        self.M = np.eye(4)
        self.stack = []
        self.density = 1.0
        self.mode = 'map'
        self.var = 0.5
        self.cast = True
        self.planes = []  # planar charts that decals can share
        self.far = None

    # ---- transforms
    def push(self, M):
        self.stack.append(self.M); self.M = self.M @ M; return self

    def pop(self):
        self.M = self.stack.pop()

    def frame(self, o, R, U, N):
        """Local x along R, y along U, z along N."""
        M = np.eye(4); M[:3, 0] = R; M[:3, 1] = U; M[:3, 2] = N; M[:3, 3] = o
        return self.push(M)

    def move(self, x=0, y=0, z=0, yaw=0.0, sx=1.0):
        c, s = math.cos(yaw), math.sin(yaw)
        M = np.array([[c * sx, 0, s, x], [0, 1, 0, y], [-s * sx, 0, c, z], [0, 0, 0, 1]], float)
        return self.push(M)

    def world(self, p):
        return np.asarray(p, float) @ self.M[:3, :3].T + self.M[:3, 3]

    def wdir(self, n):
        return norm(np.asarray(n, float) @ self.M[:3, :3].T)

    # ---- core
    def add(self, mat, pos, nrm, uv, tri, lm=None, chart=None, mode=None, density=None, share=False):
        pos, nrm, uv, tri = np.asarray(pos, float), np.asarray(nrm, float), np.asarray(uv, float), np.asarray(tri, int).reshape(-1, 3)
        if not len(tri):
            return None
        P, N = self.world(pos), self.wdir(nrm)
        # orient every triangle with its normals
        a, b, c = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]
        fn = np.cross(b - a, c - a)
        keep = np.linalg.norm(fn, axis=1) > 1e-10
        tri, fn = tri[keep], fn[keep]
        flip = (fn * (N[tri[:, 0]] + N[tri[:, 1]] + N[tri[:, 2]])).sum(1) < 0
        tri = tri.copy(); tri[flip] = tri[flip][:, [0, 2, 1]]
        mode = mode or self.mode
        if mode == 'map':
            lm = uv.copy() if lm is None else np.asarray(lm, float)
            if chart is None:
                lo, hi = lm.min(0), lm.max(0)
                chart = Chart(*(hi - lo), density=density or self.density, lo=lo)
        pt = Patch(mat, P, N, uv, tri, lm, chart, self.var, mode)
        pt.cast = self.cast
        pt.far = self.far
        self.patches.append(pt)
        if share and mode == 'map':
            # affine map from world position to chart coordinates
            sol = np.linalg.lstsq(np.c_[P - P[0], np.ones(len(P))], lm, rcond=None)[0]; sol[3] -= P[0] @ sol[:3]
            self.planes.append((N[0], P[0], P.min(0), P.max(0), sol, chart))
        return pt

    def grid(self, mat, G, hint=None, N=None, uv=None, closed=False, **kw):
        """G[i, j] positions. Normals come from the grid unless given; `hint` picks the side."""
        G = np.asarray(G, float)
        ni, nj = G.shape[:2]
        if N is None:
            di = np.gradient(G, axis=0); dj = np.gradient(G, axis=1)
            if closed:
                dj = np.roll(G, -1, 1) - np.roll(G, 1, 1)
                dj[:, 0] = dj[:, -1] = G[:, 1] - G[:, -2]
            N = norm(np.cross(di, dj))
            if hint is not None:
                h = hint(G) if callable(hint) else np.broadcast_to(np.asarray(hint, float), G.shape)
                if (N * h).sum() < 0:
                    N = -N
        if uv is None:
            u = arclen(G[:, nj // 2]); v = arclen(G[ni // 2])
            if u[-1] < 1e-6: u = arclen(G[:, 0])
            if v[-1] < 1e-6: v = arclen(G[0])
            uv = np.stack(np.meshgrid(u, v, indexing='ij'), -1)
        i, j = np.meshgrid(np.arange(ni - 1), np.arange(nj - 1), indexing='ij')
        a = (i * nj + j).ravel(); b = a + nj; c = b + 1; d = a + 1
        tri = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
        pt = self.add(mat, G.reshape(-1, 3), np.asarray(N).reshape(-1, 3), np.asarray(uv).reshape(-1, 2), tri, **kw)
        if pt is not None: pt.shape = (ni, nj)
        return pt

    def quad(self, mat, a, b, c, d, n, uv=None, **kw):
        P = np.array([a, b, c, d], float)
        if uv is None:
            w, h = np.linalg.norm(P[1] - P[0]), np.linalg.norm(P[3] - P[0])
            uv = [(0, 0), (w, 0), (w, h), (0, h)]
        return self.add(mat, P, np.tile(n, (4, 1)), uv, [(0, 1, 2), (0, 2, 3)], **kw)

    def poly(self, mat, pts, mp, n, **kw):
        """Flat polygon; mp maps (k, 2) to (k, 3)."""
        pts = np.asarray(pts, float)
        P = mp(pts)
        return self.add(mat, P, np.tile(n, (len(P), 1)), pts, triangulate(pts), **kw)

    def ring(self, mat, A, B, mp, n, closed=True, **kw):
        """Flat band between two outlines with equal counts."""
        A, B = np.asarray(A, float), np.asarray(B, float)
        k = len(A)
        pts = np.concatenate([A, B])
        tri = []
        for i in range(k if closed else k - 1):
            j = (i + 1) % k
            tri += [(i, j, k + j), (i, k + j, k + i)]
        return self.add(mat, mp(pts), np.tile(n, (2 * k, 1)), pts, tri, **kw)

    def band(self, mat, A, B, hint, closed=True, **kw):
        A, B = np.asarray(A, float), np.asarray(B, float)
        if closed:
            A = np.vstack([A, A[:1]]); B = np.vstack([B, B[:1]])
        return self.grid(mat, np.stack([A, B]), hint, closed=closed, **kw)

    def sweep(self, mat, prof, z0, z1, hint, soft=0.6, n=1, share=False, **kw):
        """Extrude an (x, y) profile along z, splitting normals at sharp corners."""
        prof = np.asarray(prof, float)
        e = norm(np.diff(prof, axis=0))
        en = np.stack([-e[:, 1], e[:, 0]], 1)
        mid = (prof[1:] + prof[:-1]) / 2
        h = np.array([hint(np.array([m[0], m[1], 0]))[:2] if callable(hint) else hint[:2] for m in mid])
        if (en * h).sum() < 0:
            en = -en
        L = arclen(prof)
        chart = None
        mode = kw.pop('mode', None) or self.mode
        if mode == 'map':
            chart = Chart(L[-1], abs(z1 - z0), kw.pop('density', None) or self.density)
        kw.pop('density', None)
        zs = np.linspace(z0, z1, n + 1)
        runs, cur = [], [0]
        for i in range(1, len(e)):
            if en[i] @ en[i - 1] < soft:
                runs.append(cur); cur = []
            cur.append(i)
        runs.append(cur)
        for run in runs:
            ids = run + [run[-1] + 1]
            nn = []
            for k, i in enumerate(ids):
                if k == 0: nn.append(en[run[0]])
                elif k == len(ids) - 1: nn.append(en[run[-1]])
                else: nn.append(norm(en[i - 1] + en[i]))
            nn = np.c_[nn, np.zeros(len(nn))]
            G = np.array([[[prof[i][0], prof[i][1], z] for z in zs] for i in ids])
            N = np.repeat(nn[:, None], len(zs), 1)
            uv = np.array([[(L[i], abs(z - z0)) for z in zs] for i in ids])
            self.grid(mat, G, N=N, uv=uv, chart=chart, mode=mode, **kw)
            if share and chart is not None:
                for i in run:
                    if L[i + 1] - L[i] < 0.15: continue
                    P = self.world([(prof[i][0], prof[i][1], z0), (prof[i + 1][0], prof[i + 1][1], z0), (prof[i][0], prof[i][1], z1)])
                    lm = np.array([(L[i], 0), (L[i + 1], 0), (L[i], abs(z1 - z0))])
                    A = np.c_[P - P[0], np.ones(3)]
                    sol = np.linalg.lstsq(A, lm, rcond=None)[0]; sol[3] -= P[0] @ sol[:3]
                    Q = self.world([(prof[i + 1][0], prof[i + 1][1], z1)])
                    allp = np.vstack([P, Q])
                    self.planes.append((self.wdir((en[i][0], en[i][1], 0)), P[0], allp.min(0), allp.max(0), sol, chart))
        return chart

    def tube(self, mat, path, r, seg=10, caps=False, closed=False, **kw):
        path = np.asarray(path, float)
        keep = np.r_[True, np.linalg.norm(np.diff(path, axis=0), axis=1) > 1e-6]
        rr = np.broadcast_to(np.asarray(r, float), (len(path),))[keep]
        path = path[keep]
        # split long spans so per-vertex light follows them
        P2, R2 = [path[0]], [rr[0]]
        for i in range(1, len(path)):
            k = max(1, int(np.linalg.norm(path[i] - path[i - 1]) / 1.2))
            for j in range(1, k + 1):
                P2.append(lerp(path[i - 1], path[i], j / k)); R2.append(lerp(rr[i - 1], rr[i], j / k))
        path, rr = np.array(P2), np.array(R2)
        if closed:
            path = np.vstack([path, path[:1]]); rr = np.r_[rr, rr[0]]
        T = norm(np.gradient(path, axis=0))
        if closed:
            T = norm(np.roll(path, -1, 0) - np.roll(path, 1, 0)); T[0] = T[-1] = norm(path[1] - path[-2])
        ref = V(0, 0, 1) if abs(T[0][2]) < 0.9 else V(1, 0, 0)
        u = norm(np.cross(T[0], ref))
        ang = np.linspace(0, 2 * math.pi, seg + 1)
        N = []
        for t in T:
            u = norm(u - t * (u @ t)); w = np.cross(t, u)
            N.append(np.cos(ang)[:, None] * u + np.sin(ang)[:, None] * w)
        N = np.array(N)
        G = path[:, None] + N * rr[:, None, None]
        L = arclen(path)
        uv = np.stack(np.meshgrid(L, ang * rr.mean(), indexing='ij'), -1)
        kw.setdefault('mode', 'vert')
        self.grid(mat, G, N=N, uv=uv, **kw)
        if caps:
            for i, s in ((0, -1), (-1, 1)):
                ring = G[i, :-1]
                P = np.vstack([path[i], ring])
                tri = [(0, k + 1, (k + 1) % seg + 1) for k in range(seg)]
                self.add(mat, P, np.tile(T[i] * s, (seg + 1, 1)), np.zeros((seg + 1, 2)), tri, mode='vert')

    def rod(self, mat, pts, r, bend=0.06, seg=10, steps=4, **kw):
        self.tube(mat, fillet(pts, bend, steps), r, seg, **kw)

    def lathe(self, mat, c, axis, prof, seg=12, **kw):
        """prof: (radius, height) pairs turned about axis."""
        c, ax = V(c), norm(axis)
        ref = V(1, 0, 0) if abs(ax[0]) < 0.9 else V(0, 0, 1)
        u = norm(np.cross(ax, ref)); w = np.cross(ax, u)
        prof = np.asarray(prof, float)
        ang = np.linspace(0, 2 * math.pi, seg + 1)
        rad = np.cos(ang)[:, None] * u + np.sin(ang)[:, None] * w
        G = c + prof[:, 1, None, None] * ax + prof[:, 0, None, None] * rad[None]
        d = norm(np.gradient(prof, axis=0))
        N = norm(d[:, 1, None, None] * rad[None] - d[:, 0, None, None] * ax)
        kw.setdefault('mode', 'vert')
        return self.grid(mat, G, N=N, **kw)

    def slab(self, mat, outline, depth, bevel=0.01, steps=2, back=False, sides=True, **kw):
        """Rounded extrusion of a 2D outline in the local frame, from z=0 to z=depth."""
        o = np.asarray(outline, float)
        if area2(o) < 0: o = o[::-1]
        mp = lambda z: (lambda q: np.c_[q, np.full(len(q), z)])
        out2 = norm(offset2(o, -0.01) - o)
        rings, nrms = [], []
        if sides:
            rings.append(mp(0)(o)); nrms.append(np.c_[out2, np.zeros(len(o))])
        for i in range(steps + 1):
            a = math.pi / 2 * i / steps
            q = offset2(o, bevel * (1 - math.cos(a))) if bevel > 0 else o
            rings.append(mp(depth - bevel * (1 - math.sin(a)))(q))
            nrms.append(np.c_[out2 * math.cos(a), np.full(len(o), math.sin(a))])
            if bevel <= 0: break
        G = np.array(rings); N = np.array(nrms)
        G = np.concatenate([G, G[:, :1]], 1); N = np.concatenate([N, N[:, :1]], 1)
        side = dict(kw); side.setdefault('mode', 'vert' if depth < 0.08 else self.mode)
        side.pop('share', None)
        self.grid(mat, G, N=N, **side)
        inner = offset2(o, bevel) if bevel > 0 else o
        self.poly(mat, inner, mp(depth), (0, 0, 1), **kw)
        if back:
            self.poly(mat, o, mp(0), (0, 0, -1), **kw)

    def box(self, mat, lo, hi, r=0.01, skip=(), **kw):
        """Axis-aligned box with bevelled edges."""
        lo, hi = np.minimum(lo, hi).astype(float), np.maximum(lo, hi).astype(float)
        r = min(r, (hi - lo).min() * 0.45)
        c, h = (lo + hi) / 2, (hi - lo) / 2
        kw.setdefault('mode', 'vert' if h.max() < 0.12 else self.mode)
        names = {(0, -1): 'x', (0, 1): 'X', (1, -1): 'y', (1, 1): 'Y', (2, -1): 'z', (2, 1): 'Z'}
        for (ax, s), nm in names.items():
            if nm in skip: continue
            a, b = [k for k in range(3) if k != ax]
            ca = [-h[a], -h[a] + r, h[a] - r, h[a]] if r > 0 else [-h[a], h[a]]
            cb = [-h[b], -h[b] + r, h[b] - r, h[b]] if r > 0 else [-h[b], h[b]]
            G = np.zeros((len(ca), len(cb), 3)); N = np.zeros_like(G)
            for i, u in enumerate(ca):
                for j, v in enumerate(cb):
                    p = np.zeros(3); p[ax] = s * h[ax]; p[a] = u; p[b] = v
                    q = np.clip(p, -h + r, h - r)
                    d = norm(p - q) if r > 0 else np.eye(3)[ax] * s
                    G[i, j] = c + q + d * r; N[i, j] = d
            uv = np.stack(np.meshgrid(ca, cb, indexing='ij'), -1)
            self.grid(mat, G, N=N, uv=uv, **kw)

    def decal(self, mat, c, R, U, w, h, n=None, lift=0.002, uv=(0, 0, 1, 1)):
        """Artwork lying on a surface; shares that surface's lightmap chart when it can."""
        c, R, U = V(c), V(R), V(U)
        n = norm(np.cross(R, U) if n is None else n)
        c = c + n * lift
        r, u = R * w / 2, U * h / 2
        P = np.array([c - r - u, c + r - u, c + r + u, c - r + u])
        u0, v0, u1, v1 = uv
        UV = np.array([(u0, v0), (u1, v0), (u1, v1), (u0, v1)], float)
        W, N = self.world(P), self.wdir(n)
        wc = W.mean(0)
        for pn, po, lo, hi, sol, chart in reversed(self.planes):
            if pn @ N > 0.99 and abs((wc - po) @ pn) < 0.02 and np.all(wc > lo - 0.01) and np.all(wc < hi + 0.01):
                lm = np.c_[W, np.ones(4)] @ sol
                rel = lm - chart.lo
                if rel.min() < -0.01 or (rel - (chart.w, chart.h)).max() > 0.01: continue
                pt = self.add(mat, P, np.tile(n, (4, 1)), UV, [(0, 1, 2), (0, 2, 3)], lm=lm, chart=chart, mode='map')
                pt.cast = False; pt.tag = 'decal'
                return pt
        pt = self.add(mat, P, np.tile(n, (4, 1)), UV, [(0, 1, 2), (0, 2, 3)], mode='vert')
        pt.cast = False; pt.tag = 'decal'
        return pt
