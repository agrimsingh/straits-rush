"""Sculpting API. Build a `Sculpt` from lofts, tubes, ellipsoids and cuts."""
from contextlib import contextmanager
import math
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline
from scipy.ndimage import gaussian_filter1d

from . import kernel as K


def v3(a):
    return np.asarray(a, dtype=np.float64)


def norm(a):
    a = v3(a)
    n = np.linalg.norm(a, axis=-1, keepdims=True)
    return a / np.maximum(n, 1e-12)


def rot(yaw=0.0, pitch=0.0, roll=0.0):
    """Rotation matrix (local -> parent) in degrees. yaw about Y (+ turns toward -X from -Z, i.e. left),
    pitch about X (+ raises the -Z nose), roll about Z."""
    y, p, r = np.radians([yaw, pitch, roll])
    cy, sy, cp, sp, cr, sr = math.cos(y), math.sin(y), math.cos(p), math.sin(p), math.cos(r), math.sin(r)
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rx = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
    Rz = np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
    return Ry @ Rx @ Rz


def basis(axis, up=(0, 1, 0)):
    """Matrix whose columns are (side, up, axis)."""
    z = norm(axis)
    u = v3(up)
    if abs(np.dot(z, norm(u))) > 0.98:
        u = v3((0, 0, 1)) if abs(z[2]) < 0.9 else v3((1, 0, 0))
    x = norm(np.cross(u, z))
    return np.stack([x, np.cross(z, x), z], axis=1)


class Frame:
    """A working coordinate system. `anatomical=True` reads points as (right, up, forward)."""

    def __init__(self, origin=(0, 0, 0), scale=1.0, R=None, anatomical=False):
        self.o = v3(origin)
        self.s = float(scale)
        self.R = np.eye(3) if R is None else np.asarray(R, float)
        self.flip = np.diag([1.0, 1.0, -1.0]) if anatomical else np.eye(3)
        self.M = self.R @ self.flip  # local dir -> kart dir

    @staticmethod
    def anatomical(origin, scale=0.01, yaw=0, pitch=0, roll=0):
        return Frame(origin, scale, rot(yaw, pitch, roll), True)

    def p(self, q):
        return (v3(q) * self.s) @ self.M.T + self.o

    def d(self, q):
        return v3(q) @ self.M.T

    def local(self, P):
        return ((v3(P) - self.o) @ self.M) / self.s

    def child(self, origin, scale=1.0, R=None):
        """Sub-frame offset to `origin` (in this frame's units)."""
        f = Frame(self.p(origin), self.s * scale, self.R @ (np.eye(3) if R is None else R))
        f.flip = self.flip
        f.M = f.R @ f.flip
        return f


WORLD = Frame()


def spline(points, n=None, step=None, closed=False, smooth=False):
    """Centripetal Catmull-Rom through (k, c) rows; the first three columns are position."""
    P = np.asarray(points, float)
    if len(P) == 2:
        L = np.linalg.norm(P[1, :3] - P[0, :3])
        m = n or max(2, int(math.ceil(L / (step or L))) + 1)
        t = np.linspace(0, 1, m)[:, None]
        return P[0] * (1 - t) + P[1] * t
    X = P[:, :3]
    seg = np.maximum(np.linalg.norm(np.diff(X, axis=0), axis=1), 1e-9)
    tt = np.concatenate([[0], np.cumsum(seg)])
    total = tt[-1]
    m = n or max(len(P) * 3, int(math.ceil(total / step)) + 1 if step else len(P) * 5)
    s = np.linspace(0, total, m)
    out = PchipInterpolator(tt, P, axis=0)(s)
    if smooth and m > 12:
        # soften the slight kinks Pchip leaves at knots
        sig = max(1.0, m / (len(P) - 1) * 0.35)
        sm = gaussian_filter1d(out, sig, axis=0, mode='nearest')
        w = np.clip(np.minimum(np.arange(m), np.arange(m)[::-1]) / (2 * sig), 0, 1)[:, None]
        out = out * (1 - w) + sm * w
    return out


def smooth_path(points, n=24):
    """C2-ish path through points (cubic spline), for motion-like curves."""
    P = np.asarray(points, float)
    seg = np.linalg.norm(np.diff(P[:, :3], axis=0), axis=1)
    tt = np.concatenate([[0], np.cumsum(np.maximum(seg, 1e-9))])
    return CubicSpline(tt, P, bc_type='natural')(np.linspace(0, tt[-1], n))


class Shape:
    def __init__(self, op, tag=None, bone=None, nodes=None, additive=True, region=None, flow=None):
        self.op, self.tag, self.bone, self.nodes = op, tag, bone, nodes
        self.additive, self.region, self.flow = additive, region, flow


class Sculpt:
    """An ordered list of shape operations. k is the blend radius in the active frame's units.

    Per-shape metadata: `tag` (name for queries), `bone` (skin binding, a name or list of names),
    `region` (surface/material region), `flow` (fur/feather direction override).
    `detail=True` shapes are applied only when baking the normal map.
    """

    def __init__(self, name='sculpt'):
        self.name = name
        self.ops = []          # list of float arrays
        self.nodes = []
        self.nnodes = 0
        self.shapes = []
        self.frame = WORLD
        self.defaults = {}
        self.detail = []       # deferred ops
        self._compiled = None
        self.clipped = {}

    # ---- context -------------------------------------------------------
    @contextmanager
    def using(self, frame=None, **defaults):
        old_f, old_d = self.frame, self.defaults
        if frame is not None:
            self.frame = frame
        self.defaults = {**old_d, **defaults}
        try:
            yield self
        finally:
            self.frame, self.defaults = old_f, old_d

    def _meta(self, kw):
        m = dict(self.defaults)
        m.update({k: v for k, v in kw.items() if v is not None})
        return m

    def _emit(self, op, kw, nodes=None, additive=True):
        m = self._meta(kw)
        self._compiled = None
        if m.get('detail'):
            row = op.copy()
            self.detail.append((row, None if nodes is None else nodes.copy()))
            return None
        if nodes is not None:
            op[16] = self.nnodes
            self.nodes.append(nodes)
            self.nnodes += len(nodes)
        self.ops.append(op)
        sh = Shape(len(self.ops) - 1, m.get('tag'), m.get('bone'), nodes, additive and m.get('own', True), m.get('region'), m.get('flow'))
        sh.mirror = op[3] > 0.5
        if additive:
            self.shapes.append(sh)
        return sh

    def _op(self, kind, mode, k, mirror, lo=None, hi=None, inflate=0.0):
        f = self.frame
        op = np.zeros(K.OPW)
        op[0], op[1], op[2] = kind, mode, k * f.s
        op[3] = 1.0 if self._m(mirror) else 0.0
        if op[3] and lo is not None and mode != 2 and lo[0] < op[2]:
            op[3] = 2.0
            lo = np.array([0.0, lo[1], lo[2]])
        op[7:16] = np.eye(3).ravel()
        if lo is not None:
            op[22:25], op[25:28] = lo - inflate, hi + inflate
        else:
            op[22:25], op[25:28] = -1e3, 1e3
        op[28] = inflate
        return op

    def _m(self, mirror):
        return self.defaults.get('mirror', False) if mirror is None else mirror

    @staticmethod
    def _mode(cut):
        return {'add': 0, 'cut': 1, 'clip': 2, False: 0, True: 1}[cut]

    def _local(self, kind, c, R, params, half, mode, k, mirror, kw):
        f = self.frame
        C = f.p(c)
        Rw = f.M @ (np.eye(3) if R is None else np.asarray(R, float))
        ext = np.abs(Rw) @ (v3(half) * f.s)
        op = self._op(kind, mode, k, mirror, None if kind == K.K_PLANE else C - ext, C + ext if kind != K.K_PLANE else None)
        op[4:7] = C
        op[7:16] = Rw.T.ravel()
        op[16:16 + len(params)] = params
        return self._emit(op, kw, additive=mode == 0)

    # ---- primitives ----------------------------------------------------
    def ell(self, c, r, k=0.0, cut=False, mirror=None, dir=None, up=(0, 1, 0), R=None, e=2.0, **kw):
        """Ellipsoid with radii r. With `dir`, the third radius lies along `dir`. e>2 squares it off."""
        r = v3([r] * 3 if np.isscalar(r) else r)
        if dir is not None:
            R = basis(dir, up)
        return self._local(K.K_ELLIPSOID, c, R, [*(r * self.frame.s), e], r, self._mode(cut), k, mirror, kw)

    def box(self, c, half, bevel=0.0, k=0.0, cut=False, mirror=None, dir=None, up=(0, 1, 0), R=None, **kw):
        half = v3(half)
        if dir is not None:
            R = basis(dir, up)
        s = self.frame.s
        return self._local(K.K_BOX, c, R, [*(half * s), min(bevel, half.min()) * s], half, self._mode(cut), k, mirror, kw)

    def cyl(self, c, r, h, bevel=0.0, k=0.0, cut=False, mirror=None, axis=(0, 1, 0), side=None, e=2.0, **kw):
        """Elliptic cylinder centred at c; h is half height."""
        rx, rz = (r, r) if np.isscalar(r) else r
        y = norm(axis)
        x = norm(np.cross(y, (0, 0, 1) if abs(y[2]) < 0.9 else (1, 0, 0))) if side is None else norm(np.cross(y, np.cross(v3(side), y)))
        R = np.stack([x, y, np.cross(x, y)], 1)
        s = self.frame.s
        return self._local(K.K_CYL, c, R, [rx * s, h * s, rz * s, bevel * s, e], (rx, h, rz), self._mode(cut), k, mirror, kw)

    def plane(self, c, n=(0, 1, 0), k=0.0, cut='clip', mirror=False, **kw):
        """Half-space. As a clip it keeps what lies behind the normal n."""
        y = norm(n)
        x = norm(np.cross(y, (0, 0, 1) if abs(y[2]) < 0.9 else (1, 0, 0)))
        return self._local(K.K_PLANE, c, np.stack([x, y, np.cross(x, y)], 1), [0, 0, 0], (0, 0, 0), self._mode(cut), k, mirror, kw)

    def sweep(self, stations, k=0.0, cut=False, mirror=None, up=(0, 1, 0), cap0=1.0, cap1=1.0, n=None, align=None, **kw):
        """Lofted solid along a spline. Each station is a dict or tuple:
        (p, w) | (p, w, h) | dict(p=, w=, h=, top=, bot=, e=2, ridge=0, pinch=0, up=).
        w half-width, top/bot half-heights, e squareness (2 ellipse, 3-5 boxy, <2 diamond),
        ridge raises a dorsal keel, pinch tapers the upper (or, negative, lower) half.
        cap0/cap1 scale the rounded ends (0 is not flat; use ~0.2 for blunt)."""
        f = self.frame
        rows = []
        for st in stations:
            if not isinstance(st, dict):
                st = dict(p=st[0], w=st[1], h=st[2] if len(st) > 2 else st[1])
            w = st.get('w', st.get('r'))
            h = st.get('h', w)
            rows.append([*f.p(st['p']), w * f.s, st.get('top', h) * f.s, st.get('bot', h) * f.s, st.get('e', 2.0),
                         st.get('ridge', 0.0) * f.s, st.get('pinch', 0.0), *norm(f.d(st.get('up', up)))])
        rows = np.array(rows, float)
        length = np.linalg.norm(np.diff(rows[:, :3], axis=0), axis=1).sum()
        rmax = rows[:, 3:6].max()
        if n is None:
            n = 3 if len(rows) == 2 else int(np.clip(length / max(rmax * 0.15, 0.001), len(rows) * 4 + 1, 96))
        S = spline(rows, n=n, step=length, smooth=True)
        return self._sweep_rows(S, k, cut, mirror, cap0, cap1, kw, align)

    def _sweep_rows(self, S, k, cut, mirror, cap0, cap1, kw, align=None):
        P = S[:, :3]
        T = norm(np.gradient(P, axis=0))
        if align is not None:
            ax = norm(self.frame.d(align))
            if ax @ (P[-1] - P[0]) < 0:
                ax = -ax
            T = np.tile(ax, (len(P), 1))
        U = S[:, 9:12].copy()
        # parallel transport where up is parallel to tangent
        side = np.cross(U, T)
        for i in range(len(P)):
            if np.linalg.norm(side[i]) < 1e-3:
                side[i] = side[i - 1] if i else basis(T[i])[:, 0]
        side = norm(side)
        U = norm(np.cross(T, side))
        N = np.zeros((len(P), K.NODEW))
        N[:, 0:3], N[:, 3:6], N[:, 6:9] = P, side, U
        N[:, 9:14] = S[:, 3:8]
        N[:, 9:12] = np.maximum(N[:, 9:12], 1e-5)
        N[:, 15] = S[:, 8]
        arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
        N[:, 14] = arc
        N[:, 18:21] = T
        # scale distance down where the section changes quickly along the path
        dl = np.maximum(np.linalg.norm((np.diff(P, axis=0) * T[:-1]).sum(1)[:, None], axis=1), 1e-6)
        slope = np.abs(np.diff(S[:, 3:6], axis=0)).max(1) / dl
        seg = arc[-1] / max(len(P) - 1, 1)
        rad = N[:, 9:12].max(1) + N[:, 13]
        N[:, 16] = max(3, math.ceil(2.5 * rad.max() / max(seg, 1e-6)))
        N[:, 17] = rad + 8 * seg
        sl = np.r_[slope[0], 0.5 * (slope[1:] + slope[:-1]), slope[-1]]
        corr = 1 / np.sqrt(1 + 0.6 * np.minimum(sl, 2.0) ** 2)
        if len(corr) > 8:
            corr = gaussian_filter1d(corr, max(2.0, 0.5 * rad.mean() / seg), mode='nearest')
        ramp = np.clip(np.minimum(arc, arc[-1] - arc) / max(rad.max() * 0.5, 1e-4), 0, 1)
        N[:, 21] = 1 + (corr - 1) * ramp
        lo = (P - rad[:, None] * max(1, cap0, cap1)).min(0)
        hi = (P + rad[:, None] * max(1, cap0, cap1)).max(0)
        mode = self._mode(cut)
        op = self._op(K.K_SWEEP, mode, k, mirror, lo, hi)
        op[17], op[18], op[19] = len(N), max(cap0, 0.05), max(cap1, 0.05)
        return self._emit(op, kw, nodes=N, additive=mode == 0)

    def tube(self, points, r, k=0.0, flat=1.0, **kw):
        """Tapered tube. r is a number, (r0, r1) or one radius per point. flat<1 flattens along `up`."""
        P = [tuple(p) for p in points]
        if np.isscalar(r):
            rs = [r] * len(P)
        elif len(r) == len(P):
            rs = list(r)
        else:
            rs = np.interp(np.linspace(0, 1, len(P)), np.linspace(0, 1, len(r)), r)
        e = kw.pop('e', 2.0)
        return self.sweep([dict(p=p, w=q, h=q * flat, e=e) for p, q in zip(P, rs)], k=k, **kw)

    def loft(self, sections, x=0.0, **kw):
        """Axis-aligned loft from silhouette numbers. sections: dict(at=, top=, bot=, w=, e=, ...) or
        tuples (at, top, bot, w). `at` runs along local axis 2 (forward in an anatomical frame),
        top/bot along axis 1, w is the half width along axis 0."""
        st = []
        for s in sections:
            if not isinstance(s, dict):
                s = dict(zip(('at', 'top', 'bot', 'w', 'e'), s))
            s = dict(s)
            at, top, bot = s.pop('at'), s.pop('top'), s.pop('bot')
            mid = s.pop('mid', (top + bot) / 2)
            s.update(p=(s.pop('x', x), mid, at), top=top - mid, bot=mid - bot)
            st.append(s)
        kw.setdefault('cap0', 0.3)
        kw.setdefault('cap1', 0.3)
        n = kw.pop('n', 96)
        # Keep every station's frame aligned with the axis so silhouettes stay exact.
        return self.sweep(st, n=n, align=(0, 0, 1), **kw)

    # ---- combinators ---------------------------------------------------
    @contextmanager
    def group(self, k=0.0, cut=False, inflate=0.0):
        """Evaluate enclosed ops on their own, then combine the result."""
        mode = self._mode(cut)
        op = self._op(K.K_PUSH, mode, k, False)
        i = len(self.ops)
        self.ops.append(op)
        lo, hi = np.full(3, 1e9), np.full(3, -1e9)
        yield self
        for o in self.ops[i + 1:]:
            if o[1] == 0 and int(o[0]) != K.K_POP:
                a, b = o[22:25].copy(), o[25:28].copy()
                if o[3] > 0.5:
                    a[0] = -b[0]
                lo, hi = np.minimum(lo, a), np.maximum(hi, b)
        inf = inflate * self.frame.s
        op[16] = len(self.ops)
        op[22:25], op[25:28] = lo - max(inf, 0), hi + max(inf, 0)
        for q in range(i + 1, len(self.ops)):
            self.clipped.setdefault(q, i)
        if mode != 0:
            for sh in self.shapes:
                if sh.op > i:
                    sh.additive = False
        end = self._op(K.K_POP, mode, k, False, lo, hi, inf)
        self.ops.append(end)
        self._compiled = None

    def offset(self, d):
        op = self._op(K.K_OFFSET, 3, 0, False)
        op[16] = d * self.frame.s
        self.ops.append(op)
        self._compiled = None

    def shell(self, thickness, at=0.0):
        """Turn the current solid (inside a group) into a hollow shell."""
        op = self._op(K.K_OFFSET, 4, at, False)
        op[16] = thickness * self.frame.s / 2
        self.ops.append(op)
        self._compiled = None

    def include(self, other, k=0.0, cut=False, inflate=0.0):
        """Reuse another sculpt inside this one (e.g. as the base of a garment)."""
        mode = self._mode(cut)
        op = self._op(K.K_PUSH, mode, k, False)
        i = len(self.ops)
        self.ops.append(op)
        inf = inflate * self.frame.s
        lo, hi = other.bounds
        for sh_op in other.ops:
            o = sh_op.copy()
            if int(o[0]) == K.K_SWEEP:
                o[16] += self.nnodes
            if int(o[0]) == K.K_PUSH:
                o[16] += i + 1
            self.ops.append(o)
        self.nodes += other.nodes
        self.nnodes += other.nnodes
        op[16] = len(self.ops)
        op[22:25], op[25:28] = lo - abs(inf), hi + abs(inf)
        self.ops.append(self._op(K.K_POP, mode, k, False, lo, hi, inf))
        self._compiled = None

    # ---- evaluation ----------------------------------------------------
    @property
    def bounds(self):
        lo, hi = np.full(3, 1e9), np.full(3, -1e9)
        for o in self.ops:
            if o[1] == 0 and int(o[0]) in (0, 1, 2, 4, 6) and o[25] < 500:
                a, b = o[22:25].copy(), o[25:28].copy()
                if o[3] > 0.5:
                    a[0] = min(a[0], -b[0])
                lo, hi = np.minimum(lo, a - o[2]), np.maximum(hi, b + o[2])
            if o[1] == 3:
                lo, hi = lo - abs(o[16]), hi + abs(o[16])
        return lo, hi

    def compile(self, detail=False):
        if self._compiled is None:
            N = np.concatenate(self.nodes) if self.nodes else np.zeros((2, K.NODEW))
            self._compiled = (np.array(self.ops).reshape(-1, K.OPW), N)
            extra, nodes, cnt = [], [N], len(N)
            for o, nd in self.detail:
                o = o.copy()
                if nd is not None:
                    o[16] = cnt
                    nodes.append(nd)
                    cnt += len(nd)
                extra.append(o)
            self._detailed = (np.concatenate([self._compiled[0], *([np.array(extra)] if extra else [])]), np.concatenate(nodes))
        return self._detailed if detail else self._compiled

    def dist(self, P, margin=0.05, detail=False):
        O, N = self.compile(detail)
        P = np.ascontiguousarray(np.asarray(P, float).reshape(-1, 3))
        return K.eval_points(O, N, len(O), P, margin)

    def grad(self, P, h=0.0006, margin=0.05, detail=False):
        O, N = self.compile(detail)
        P = np.ascontiguousarray(np.asarray(P, float).reshape(-1, 3))
        return K.eval_grad(O, N, len(O), P, h, margin)

    def project(self, P, offset=0.0, iters=8):
        """Move points onto the surface (world space)."""
        P = np.array(P, float).reshape(-1, 3)
        for _ in range(iters):
            d = self.dist(P, margin=0.2) - offset
            P -= self.grad(P, margin=0.2) * np.clip(d, -0.05, 0.05)[:, None]
        return P

    def raycast(self, origins, dirs, tmax=3.0):
        O, N = self.compile()
        o = np.ascontiguousarray(np.asarray(origins, float).reshape(-1, 3))
        d = np.ascontiguousarray(np.broadcast_to(norm(dirs), o.shape))
        t = K.march(O, N, len(O), o, d, tmax)
        return o + d * t[:, None], t < tmax

    # convenience in the active frame
    def hit(self, p, direction):
        """First surface point (active frame) along a ray from p (active frame)."""
        f = self.frame
        q, ok = self.raycast([f.p(p)], f.d(direction))
        if not ok[0]:
            raise ValueError(f'{self.name}: ray from {p} along {direction} misses the surface')
        return f.local(q[0])

    def owner_fields(self, P, shapes=None, margin=0.06):
        O, N = self.compile()
        shapes = shapes or [s for s in self.shapes if s.additive]
        if not shapes:
            return [], np.zeros((len(P), 0)), np.zeros((len(P), 0))
        ids = np.array([s.op for s in shapes], np.int64)
        grp = np.array([self.clipped.get(s.op, -1) for s in shapes], np.int64)
        D, par = K.eval_shapes(O, N, ids, grp, np.ascontiguousarray(P, float), margin)
        return shapes, D, par
