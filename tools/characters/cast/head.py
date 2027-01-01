"""Head sculpt (signed distance field, millimetres) and its loop topology.

Local frame: x lateral, y up from the chin, f forward. Eyes at y=113, mouth at y=48, crown at y=225.
"""
import numpy as np
from lib import *

EY, EX, EF, ER = 113.0, 31.5, 72.5, 13.2
MY = 48.0


def to_game(p):
    p = np.asarray(p, float)
    return np.stack([p[..., 0] / 1000, p[..., 1] / 1000 + 1.475, -p[..., 2] / 1000], -1)


def to_local(p):
    p = np.asarray(p, np.float32)
    return np.stack([p[..., 0] * 1000, (p[..., 1] - 1.475) * 1000, -p[..., 2] * 1000], -1).astype(np.float32)


DEFAULT = dict(width=1.0, jaw=1.0, chin=1.0, cheek=1.0, brow=1.0, nose=1.0, nosew=1.0, bridge=1.0, lips=1.0,
               mouthw=26.0, eyew=14.2, eyeh=4.9, tilt=1.0, crease=1.0, fold=0.5, age=0.0, fat=0.0, neck=1.0,
               smile=0.0, fem=0.0, adam=1.0, lift=0.0, lean=0.0, lower=0.95)


class Head:
    def __init__(self, **kw):
        self.p = p = {**DEFAULT, **kw}
        self.__dict__.update(p)
        w, j, c, fat = self.width, self.jaw, self.chin, self.fat
        # y, half width, front, back, centre, front exponent
        self.prof = [
            (-10, 16 * c, 32, 20, 52, 2.2),
            (2, 22 * c, 35, 30, 53, 2.2),
            (8, 28 * c, 39, 40, 52, 2.2),
            (16, 34 * c + 20 * (j - 1), 49.5, 60, 44, 2.15),
            (30, 45 * j * w + 2 * fat, 68, 68, 24, 2.2),
            (44, 53.5 * j * w + 2 * fat, 77, 74, 15, 2.5),
            (60, 59.5 * (0.5 + 0.5 * j) * w + 2 * fat, 83.5, 80, 10, 2.5),
            (78, 65.5 * w + 1.5 * fat, 89.5, 86, 6, 2.45),
            (98, 70 * w, 92, 92, 3, 2.6),
            (115, 72 * w, 93, 97, 0, 2.7),
            (135, 75 * w, 96, 100, -2, 2.5),
            (160, 76 * w, 94, 100, -4, 2.3),
            (185, 70 * w, 85, 91, -6, 2.1),
            (205, 57 * w, 69, 74, -7, 2.0),
            (218, 40 * w, 48, 52, -8, 2.0),
            (225, 22, 27, 30, -8, 2.0),
            (232, 10, 12, 12, -8, 2.0)]

    # ---------- sculpt
    def base(self, q):
        """Skull, face mass and neck, without nose and lips."""
        x, y, f = np.abs(q[..., 0]), q[..., 1], q[..., 2]
        m = np.stack([x, y, f], -1)
        w, fat, fem = self.width, self.fat, self.fem
        r = spline(self.prof, y).astype(np.float32)
        hw, fr, bk, zc, ex = (r[..., i] for i in range(5))
        df = f - zc
        dep = np.where(df > 0, fr, bk)
        e = np.where(df > 0, ex, 2.1)
        k = (np.abs(x / hw) ** e + np.abs(df / dep) ** e) ** (1 / e)
        d = (k - 1) * np.minimum(hw, dep) * 0.9
        d = smax(d, (y - 225) + 0.004 * (x * x + (f + 8) ** 2) - 3 * np.maximum(190 - y, 0), 8)
        # under-jaw plane rising toward the back
        cut = (10 + self.lift + 0.55 * np.maximum(70 - f, 0) - y) * 0.85 - 4 * fat
        d = smax(d, cut, 8)
        # cheekbones
        d = smin(d, ell(m, (45 * w, 96, 56), (16, 11, 20 + 2 * self.cheek)), 12)
        d = smin(d, ell(m, (34 * w, 82 - 5 * self.age, 66), (17 + 3 * fat, 15, 12 + 3 * fat + 1.0 * fem)), 14)
        d = smin(d, ell(m, (36 * w, 55, 55), (14 + 3 * fat, 20, 14 + 4 * fat)), 14)
        # hollow below the cheekbone and in front of the jaw corner
        ln = self.lean + 0.6 * self.age
        if ln > 0:
            d = smax(d, -ell(m, (70 * w, 66, 58), (14 + 4 * ln, 16, 16)), 16)
        if self.age > 0.2:
            a_ = self.age
            # sagging cheek mass and jowls
            d = smin(d, ell(m, (34 * w, 30, 60), (9 + 4 * a_, 11, 12 + 3 * a_)), 9)
            d = smin(d, ell(m, (40 * w, 74, 66), (13, 10, 10 + 4 * a_)), 10)
            d = smax(d, -ell(m, (98 * w, 128, 50), (22 + 4 * a_, 24, 20)), 12)
        # brow ridge
        br = self.brow
        d = smin(d, cap(m, (12, 131, 83 + 4 * br), (44, 130, 69 + 3.5 * br), 7, 6), 10)
        # temples
        d = smax(d, -ell(m, (99 * w, 124, 52), (24, 26, 22)), 12)
        # neck
        n = self.neck
        nk = cap(m * np.array([1, 1, 0.97], np.float32), (0, -90, -14), (0, 80, -12), 58 * n, 53 * n)
        nk = smin(nk, cap(m, (0, -85, -22), (120, -110, -24), 50, 30), 22)
        nk = smin(nk, cap(m, (46 * n, 60, -16), (14, -45, 28 * n), 9, 7), 16)
        if self.adam > 0:
            nk = smin(nk, ell(m, (0, -8, 36 * n), (7, 11, 4 + 2 * self.adam)), 12)
        if self.age > 0.2:
            # loose neck bands
            nk = smin(nk, cap(m, (14, 12, 42), (10, -45, 39 * n), 2 + 2 * self.age, 2.5), 12)
            nk = smax(nk, -cap(m, (0, 5, 52), (0, -40, 51 * n), 3 + 2 * self.age, 4), 12)
        return smin(d, nk, 9 + 12 * fat)

    def sdf(self, q):
        m = np.stack([np.abs(q[..., 0]), q[..., 1], q[..., 2]], -1)
        d = self.base(q)
        # eye sockets
        d = smax(d, -ell(m, (EX + 1, EY + 3, EF + 29), (22, 13, 17)), 12)
        d = smax(d, -ell(m, (EX - 14, EY + 1, EF + 22), (6, 8, 10)), 9)
        # nose
        mn = m + np.array([0, 3, 0], np.float32)
        L, nw, br = self.nose, self.nosew, self.bridge
        tip = 93 + 20 * L
        nose = cap(mn, (0, 118, 87 + 3 * br), (0, 83, tip - 9), 6 + 1.5 * br, 8)
        nose = smin(nose, cap(mn * np.array([0.85, 1, 1], np.float32), (0, 112, 80), (0, 81, tip - 17), 8, 11), 6)
        nose = smin(nose, ell(mn, (0, 81, tip - 9.5), (10 * nw, 9, 9.5)), 6)
        nose = smin(nose, ell(mn, (12 * nw, 77.5, 95 + 2 * L), (6.8 * nw, 6.8, 8.5)), 3.5)
        nose = smin(nose, cap(mn, (0, 75, tip - 10), (0, 71, 91), 4.5, 5), 5)
        d = smin(d, nose, 10)
        d = smax(d, -ell(mn, (6.8 * nw, 69.5, tip - 15), (2.2, 1.8, 3.5)), 2)
        # nasolabial: a broad soft ridge, only marked with age
        fo = self.fold
        d = smin(d, cap(m, (28, 80, 74), (38, 54, 66), 4 + 3 * fo, 4 + 3 * fo), 16)
        if fo > 0.5:
            k_ = fo - 0.5
            d = smin(d, chain(m, [(25, 79, 82, 3 + 4 * k_), (31, 66, 79, 4 + 5 * k_), (36, 52, 74, 3 + 4 * k_)], 4), 10)
            d = smax(d, -chain(m, [(20, 76, 99, 1.5 + 4 * k_), (26, 64, 96, 2 + 5 * k_), (30, 50, 92, 1.5 + 4 * k_)], 3), 8)
        # mentolabial sulcus
        d = smax(d, -cap(m, (0, 32, 100), (13, 31, 96), 4.5, 3.5), 10)
        # lids over the globe
        d = smin(d, ell(m, (EX, EY, EF - 1), (ER + 4, ER + 2.5, ER + 3.2)), 9)
        if self.age > 0.2:
            a_ = self.age
            d = smin(d, ell(m, (EX + 2, EY - 12, EF + 6), (12, 3.5 + 2.5 * a_, 5 + 3 * a_)), 5)
            d = smax(d, -cap(m, (EX - 11, EY - 10, EF + 17), (EX + 6, EY - 20, EF + 15), 1.5 + 3 * a_, 1 + 2 * a_), 6)
            # hooded outer lid
            d = smin(d, ell(m, (EX + 9, EY + 10, EF + 2), (10, 5, 8 + 3 * a_)), 6)
        return d

    # ---------- rays
    def rays(self, th, s):
        """th: 0 front, +-pi back. s in 0..1 from the neck base to the crown."""
        th, s = np.broadcast_arrays(np.asarray(th, float), np.asarray(s, float))
        # s, origin y, origin f, elevation deg
        tab = [(0.0, -62, -14, -6), (0.10, -30, -10, -14), (0.18, 8, 0, -30), (0.24, 30, 10, -24),
               (0.30, 42, 10, -14), (0.38, 52, 10, -3), (0.46, 66, 10, -2), (0.52, 78, 10, -4),
               (0.58, 90, 10, 0), (0.66, 113, 10, 0), (0.74, 132, 6, 4), (0.82, 145, 0, 22),
               (0.92, 148, -6, 55), (1.0, 148, -6, 89.7)]
        r = spline(tab, s)
        oy, of, el = r[..., 0], r[..., 1], r[..., 2]
        back = sm(1.0, 2.4, np.abs(th)) * sm(0.8, 0.7, s)
        el = np.radians(el * (1 - 0.8 * back))
        o = np.stack([np.zeros_like(th), oy, of], -1)
        d = np.stack([np.sin(th) * np.cos(el), np.sin(el), np.cos(th) * np.cos(el)], -1)
        return o, d

    def surf(self, th, s, fn=None):
        o, d = self.rays(th, s)
        return march(fn or self.sdf, o, d, 0, 200, 70, 14).astype(float)

    def front(self, x, y, fn=None):
        x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
        o = np.stack([x, y, np.full_like(x, 20.0)], -1)
        d = np.zeros_like(o); d[..., 2] = 1
        return march(fn or self.sdf, o, d, 0, 120, 60).astype(float)

    def prepare(self):
        """Dense lookup of the sculpt over the chart."""
        R, C = 300, 400
        v, u = np.meshgrid(np.linspace(0, 1, R), np.linspace(0, 1, C), indexing='ij')
        self.lut = self.surf(th_of(u), v)
        self.lut = smooth_grid(self.lut, 4, closed=True, w=0.5)
        self.lutn = grid_normals(self.lut, closed=True)
        if (self.lutn[150, 200, 2]) < 0:
            self.lutn = -self.lutn
        return self

    def at(self, u, v):
        return sample(self.lut, v, u)

    # ---------- features in front projection
    def eye_edge(self, a):
        """Almond outline in eye-local coords (x outward). a=0 outer corner, pi inner corner."""
        c, s = np.cos(a), np.sin(a)
        x = self.eyew * c
        # the upper lid rests over the top of the iris; with age the outer lid droops
        up = self.eyeh * 0.82 * (1.0 - (0.15 + 0.3 * self.age) * c) * np.abs(s) ** 0.85
        lo = self.eyeh * (0.95 + 0.12 * c) * np.abs(s) ** 0.9
        y = np.where(s > 0, up, -lo) + self.tilt * c - 0.6
        return x, y

    def lip_edges(self, x):
        """Heights of the mouth line and the upper and lower vermilion borders."""
        t = np.clip(np.abs(x) / self.mouthw, 0, 1)
        line = MY + self.smile * t ** 2.5 - 0.4 * g(t, 0, 0.2) + 0.3 * g(t, 0.35, 0.25) - 0.8 * self.age * t ** 3
        L = self.lips
        hu = 5.2 * L * (1 - t ** 2.6) ** 0.75 * (1 + 0.14 * g(t, 0.24, 0.18) - 0.08 * g(t, 0, 0.1))
        hl = 6.8 * L * (1 - t ** 2.5) ** 0.8
        return line, hu, hl

    def lip_push(self, x, y):
        line, hu, hl = self.lip_edges(x)
        t = np.clip(np.abs(x) / self.mouthw, 0, 1.5)
        dy = y - line
        h = np.where(dy > 0, hu, hl) + 1e-3
        r = np.abs(dy) / h
        inside = sm(1.05, 0.9, t)
        prof = np.sqrt(np.clip(1 - ((r - 0.45) / 0.75) ** 2, 0, 1))
        amp = np.where(dy > 0, 1.3, 1.7) * self.lips * (1 - np.minimum(t, 1) ** 2.5) ** 0.6
        push = amp * prof * inside
        push += 0.4 * g(r, 1.0, 0.8) * inside * (1 - np.minimum(t, 1))
        push -= 1.0 * g(dy, 0, 1.3) * sm(1.1, 0.85, t)
        push -= 0.35 * g(np.abs(x), self.mouthw + 0.5, 5) * g(dy, 0, 5)
        # philtrum ridges
        push += 0.5 * g(np.abs(x), 5, 2.5) * sm(MY + 6, MY + 10, y) * sm(MY + 24, MY + 18, y)
        return push

    # ---------- topology
    def build(self, R, C, rings=6, detail=1.0):
        """Quad-loop head. Returns Mesh in game space; m.loc holds local coords, m.feat per-vertex tags."""
        v, u = np.meshgrid(np.linspace(0, 1, R), np.linspace(0, 1, C), indexing='ij')
        P = self.at(u, v)
        idx = np.arange(R * C).reshape(R, C)
        keep = np.ones((R - 1, C - 1), bool)
        pos = [P.reshape(-1, 3)]; uvs = [np.stack([u, vmap(v)], -1).reshape(-1, 2)]
        feat = [np.zeros((R * C, 3))]
        tris = []
        nv = R * C

        def block(cx, cy, hw, hh):
            # find the grid cell nearest the feature centre
            dd = (P[..., 0] - cx) ** 2 + (P[..., 1] - cy) ** 2 + (P[..., 2] < 30) * 1e6
            ci, cj = np.unravel_index(dd.argmin(), dd.shape)
            row = P[ci, :, 0]; col = P[:, cj, 1]
            j0 = int(np.argmin(np.abs(row - (cx - hw)) + (np.abs(np.arange(C) - cj) > C / 4) * 1e6))
            j1 = int(np.argmin(np.abs(row - (cx + hw)) + (np.abs(np.arange(C) - cj) > C / 4) * 1e6))
            near = np.abs(np.arange(R) - ci) > R / 5
            i0 = int(np.argmin(np.abs(col - (cy - hh)) + near * 1e6)); i1 = int(np.argmin(np.abs(col - (cy + hh)) + near * 1e6))
            return i0, i1, j0, j1

        def loop(i0, i1, j0, j1):
            L = [(i0, j) for j in range(j0, j1)] + [(i, j1) for i in range(i0, i1)] + \
                [(i1, j) for j in range(j1, j0, -1)] + [(i, j0) for i in range(i1, i0, -1)]
            return np.array(L)

        def patch(bx, fn, extra):
            nonlocal nv
            i0, i1, j0, j1 = bx
            keep[i0:i1, j0:j1] = False
            L = loop(*bx)
            ids = idx[L[:, 0], L[:, 1]]
            B0 = P[L[:, 0], L[:, 1]]; U0 = np.stack([u[L[:, 0], L[:, 1]], vmap(v[L[:, 0], L[:, 1]])], -1)
            ringpts, ringuv, ringf = fn(B0, U0)
            n = len(ids); prev = ids
            for k in range(len(ringpts)):
                cur = nv + np.arange(n); nv += n
                pos.append(ringpts[k]); uvs.append(ringuv[k]); feat.append(ringf[k])
                nx = np.roll(np.arange(n), -1)
                tris.append(np.stack([prev, prev[nx], cur], -1)); tris.append(np.stack([prev[nx], cur[nx], cur], -1))
                prev = cur
            if extra:
                c = nv; nv += 1
                cp = ringpts[-1].mean(0, keepdims=True); cp[0, 2] = ringpts[-1][:, 2].max() - 0.5
                pos.append(cp); uvs.append(ringuv[-1].mean(0, keepdims=True)); feat.append(ringf[-1][:1])
                tris.append(np.stack([prev, np.roll(prev, -1), np.full(n, c)], -1))

        def angles(B0, cx, cy, sx, sy):
            a = np.arctan2((B0[:, 1] - cy) / sy, (B0[:, 0] - cx) / sx)
            # even out spacing while keeping correspondence
            return a

        def uvmap(cx, cy, Q, shrink=1.0):
            M = self.uvfit(cx, cy)
            c0 = np.array([cx, cy, 1]) @ M
            return c0 + (np.c_[Q[:, :2], np.ones(len(Q))] @ M - c0) * shrink

        def eye_fn(side):
            def fn(B0, U0):
                cx = side * EX
                a = angles(B0, cx, EY, 22, 15)
                ex, ey = self.eye_edge(a if side > 0 else np.pi - a)
                ex = ex * side
                E = np.stack([cx + ex, EY + ey], -1)
                uc = U0.mean(0)
                pts, uv, ft = [], [], []
                up = np.sin(a) > 0
                for k in range(1, rings + 1):
                    t = k / rings
                    tt = 1 - (1 - t) ** 1.3
                    Q = mix(B0[:, :2], E, tt)
                    S = self.front(Q[:, 0], Q[:, 1])
                    # globe-hugging lid
                    rr = np.hypot(Q[:, 0] - cx, Q[:, 1] - EY)
                    rad = ER + 1.2 + 2.0 * (1 - t)
                    lid = EF + np.sqrt(np.maximum(rad ** 2 - rr ** 2, 0.2 * rad ** 2))
                    wgt = sm(0.3, 1.0, t)
                    z = mix(S[:, 2], lid, wgt)
                    dist = np.hypot(*(Q - E).T)
                    # upper lid crease and lower lid roll
                    cr = np.where(up, -1.3 * self.crease * g(dist, 4.2 - 1.5 * (1 - min(self.crease, 1)), 1.3) + 0.6 * g(dist, 7.5, 2.5),
                                  0.2 * g(dist, 2.5, 1.5))
                    z = z + cr * np.abs(np.sin(a)) * sm(0, 0.3, t)
                    z = np.where(rr < ER + 0.5, np.maximum(z, EF + np.sqrt(np.maximum((ER + 0.6) ** 2 - rr ** 2, 0))), z)
                    if k == 1:
                        S0 = self.front(B0[:, 0], B0[:, 1])
                    z = z + (B0[:, 2] - S0[:, 2]) * (1 - sm(0, 0.6, t))
                    pts.append(np.c_[Q, z])
                    uv.append(uvmap(cx, EY, Q))
                    ft.append(np.c_[np.full(len(a), t), np.sin(a), np.zeros(len(a))])
                # lid margin thickness
                rr = np.hypot(E[:, 0] - cx, E[:, 1] - EY)
                z = np.minimum(pts[-1][:, 2] - 1.2, EF + np.sqrt(np.maximum((ER - 0.5) ** 2 - rr ** 2, 1)))
                pts.append(np.c_[mix(E, [cx, EY], 0.04), z]); uv.append(uvmap(cx, EY, E, 0.9))
                ft.append(np.c_[np.full(len(a), 1.2), np.sin(a), np.zeros(len(a))])
                return pts, uv, ft
            return fn

        def mouth_fn(B0, U0):
            a = angles(B0, 0, MY, 36, 16)
            c, s = np.cos(a), np.sin(a)
            # outer vermilion and slit targets
            xo = self.mouthw * 1.04 * np.sign(c) * np.abs(c) ** 0.8
            line, hu, hl = self.lip_edges(xo)
            O = np.stack([xo, line + np.where(s > 0, hu, -hl) * np.minimum(1, np.abs(s) * 3)], -1)
            xi = self.mouthw * np.sign(c) * np.abs(c) ** 0.8
            li, _, _ = self.lip_edges(xi)
            I = np.stack([xi, li + 0.25 * np.sign(s) * np.minimum(1, np.abs(s) * 3)], -1)
            uc = U0.mean(0)
            S0 = self.front(B0[:, 0], B0[:, 1])
            pts, uv, ft = [], [], []
            n1 = max(2, rings // 2 + 1); n2 = max(2, rings // 2 + 1)
            steps = [(k / n1, 0) for k in range(1, n1 + 1)] + [(1, k / n2) for k in range(1, n2 + 1)]
            for k, (t1, t2) in enumerate(steps):
                Q = mix(B0[:, :2], O, t1) if t2 == 0 else mix(O, I, t2)
                S = self.front(Q[:, 0], Q[:, 1])
                z = S[:, 2] + (B0[:, 2] - S0[:, 2]) * (1 - t1) + self.lip_push(Q[:, 0], Q[:, 1]) * sm(0, 0.6, t1)
                z = z - 0.2 * sm(0.7, 1, t2)
                pts.append(np.c_[Q, z])
                uv.append(uvmap(0, MY, Q))
                ft.append(np.c_[np.zeros(len(a)), np.zeros(len(a)), np.full(len(a), 0.5 * t1 + 0.5 * t2)])
            return pts, uv, ft

        if rings > 0:
            for side in (-1, 1):
                patch(block(side * (EX + 1), EY, 20, 15), eye_fn(side), False)
            patch(block(0, MY, 36, 15), mouth_fn, True)
        i, j = np.nonzero(keep)
        a, b, c, d = idx[i, j], idx[i, j + 1], idx[i + 1, j], idx[i + 1, j + 1]
        tris += [np.stack([a, b, c], -1), np.stack([b, d, c], -1)]
        loc = np.concatenate(pos); T = np.concatenate(tris); UV = np.concatenate(uvs); F = np.concatenate(feat)
        used, inv = np.unique(T, return_inverse=True)
        m = Mesh(to_game(loc[used]), UV[used], inv.reshape(-1, 3), chm.MAT['skin'], 'head')
        m.loc = loc[used]; m.feat = F[used]
        m.orient(m.pos - [0, 1.58, 0.0])
        m.normals()
        # soften shading across patch borders and cheeks
        T = m.tris; E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
        keepn = np.maximum(sm(0.5, 0.9, m.feat[:, 0]), sm(0.5, 0.8, m.feat[:, 2]))
        keepn = np.maximum(keepn, g(m.loc[:, 0], 0, 22) * g(m.loc[:, 1], 78, 14))[:, None]
        # analytic normals from the sculpt keep coarse meshes smooth
        Ns = sdf_normal(self.sdf, m.loc.astype(np.float32), 2.0) * np.array([1, 1, -1.0])
        free = (1 - sm(0.0, 0.6, np.maximum(m.feat[:, 0], m.feat[:, 2]))) * ((Ns * m.nrm).sum(1) > 0.3)
        m.nrm = norm(mix(m.nrm, Ns, free[:, None]))
        N0 = m.nrm.copy()
        for _ in range(max(2, R // 12)):
            acc = m.nrm.copy()
            np.add.at(acc, E[:, 0], m.nrm[E[:, 1]]); np.add.at(acc, E[:, 1], m.nrm[E[:, 0]])
            m.nrm = norm(mix(norm(acc), N0, keepn))
        return m

    def warp(self, p):
        """Shorten the lower face of finished head geometry (game space)."""
        p = np.array(p, float)
        y = (p[:, 1] - 1.475) * 1000; f = -p[:, 2] * 1000
        d = np.clip(100 - y, 0, 100)
        p[:, 1] += d * (1 - self.lower) * sm(-40, 0, y) * (0.3 + 0.7 * sm(-40, 30, f)) / 1000
        return p

    def lid_weights(self, m):
        """Upper lids ride the blink helpers."""
        t, s = m.feat[:, 0], m.feat[:, 1]
        w = sm(0.35, 0.95, t) * sm(-0.1, 0.5, s)
        return np.where(m.loc[:, 0] < 0, 33, 34), w

    def pivots(self):
        out = {}
        for sd, n in ((-1, 'L'), (1, 'R')):
            c = [round(float(v), 4) for v in to_game([sd * EX, EY, EF])]
            out['eye' + n] = c; out['lid' + n] = c
        return out

    def uvfit(self, cx, cy):
        key = (cx, cy)
        if not hasattr(self, '_fit'): self._fit = {}
        if key not in self._fit:
            r, c, _ = self.lut.shape
            v, u = np.meshgrid(np.linspace(0, 1, r), np.linspace(0, 1, c), indexing='ij')
            L = self.lut
            m = (np.abs(L[..., 0] - cx) < 30) & (np.abs(L[..., 1] - cy) < 20) & (L[..., 2] > 40)
            A = np.c_[L[m][:, :2], np.ones(m.sum())]
            self._fit[key] = np.linalg.lstsq(A, np.c_[u[m], vmap(v[m])], rcond=None)[0]
        return self._fit[key]

    # ---------- eyes and ears
    def eyeball(self, side, n=16):
        c = np.array([side * EX, EY, EF])
        v, u = np.meshgrid(np.linspace(0, 1, n // 2 + 2), np.linspace(0, 1, n + 1), indexing='ij')
        ph = 0.02 + v ** 1.3 * 1.9; th = u * 2 * np.pi
        r = ER + 0.9 * sm(0.55, 0.0, ph)
        d = np.stack([np.sin(ph) * np.cos(th), np.sin(ph) * np.sin(th), np.cos(ph)], -1)
        P = c + d * r[..., None]
        uv = 0.5 + 0.5 * np.stack([d[..., 0], -d[..., 1]], -1) * (ph / 1.92 / np.maximum(np.sin(ph), 1e-3))[..., None] * 1.0
        uv = np.clip(uv, 0, 1)
        m = grid_mesh(to_game(P), uv, chm.MAT['eye'], 'eye', 'eye', center=to_game(c))
        m.normals()
        return m

    def ear(self, side, R=14, C=20):
        """Concentric ear shell: helix rim, scapha, antihelix, concha."""
        v, u = np.meshgrid(np.linspace(0, 1, R), np.linspace(0, 1, C + 1), indexing='ij')
        a = u * 2 * np.pi  # 0 = back, pi/2 = top
        ca, sa = np.cos(a), np.sin(a)
        # outline in (back, up)
        ob = 15 * ca * (1 + 0.15 * sa) + 3 * sa
        ou = 30 * sa * np.where(sa < 0, 1.0, 1.0)
        ob = ob * np.where(sa < 0, 1 + 0.25 * sa, 1)
        # v: 0 back root -> 0.3 rim -> 1 concha centre
        rr = np.interp(v, [0, 0.2, 0.3, 0.4, 0.5, 0.62, 0.75, 1.0], [0.55, 0.95, 1.0, 0.9, 0.78, 0.62, 0.45, 0.03])
        hh = np.interp(v, [0, 0.2, 0.3, 0.4, 0.5, 0.62, 0.75, 1.0], [-6, 9, 12, 12, 8.5, 10.5, 4, 2])
        front = sm(0.2, -0.8, ca)
        lobe = sm(-0.5, -0.9, sa)
        hh = mix(hh, np.interp(v, [0, 0.3, 1], [-6, 7, 3]), lobe)
        hh = hh * (1 - 0.75 * front)
        cb, cu = -4.0, -3.0
        b = cb + (ob - cb) * rr; up = cu + (ou - cu) * rr
        # attach to the side of the head
        root = self.at(np.array([u_of(1.6)]), np.array([0.62]))[0]
        x0 = abs(root[0]) - 8
        ang = 0.18
        X = x0 + hh + (b + 12) * ang
        P = np.stack([side * X, 104 + up, -4 - b], -1)
        m = grid_mesh(to_game(P), np.stack([u, v], -1), chm.MAT['skin'], 'ear', 'ear', center=to_game([side * (x0 - 20), 104, -4]))
        m.normals()
        return m


def th_of(u):
    t = np.asarray(u) * 2 - 1
    return np.pi * (0.45 * t + 0.55 * t ** 3)


def vmap(v):
    """Texture rows: most of the chart goes to the face."""
    return 1 - np.interp(v, [0, 0.2, 0.3, 0.78, 1.0], [0, 0.08, 0.2, 0.9, 1.0])


_T = np.linspace(0, 1, 2001)


def u_of(th):
    return np.interp(th, th_of(_T), _T)
