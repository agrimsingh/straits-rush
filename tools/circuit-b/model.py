"""Low-poly game meshes mapped onto the baked charts.

Frame: x right, y up, z toward the viewer. Run modules (barriers, wall bays) span x = 0..length with
the body behind z = 0. Every face names a role, which the game fills with a tint and shading mode.
"""
import math
import numpy as np

ROLES = ['fixed', 'tint', 'tint2', 'board', 'metal', 'glow', 'cue', 'mesh', 'shade', 'skin', 'skin2']


def unit(v):
    v = np.asarray(v, float); return v / max(np.linalg.norm(v), 1e-12)


class Skin:
    """A chart region in metres, with the role its faces take."""

    def __init__(self, chart, role='fixed', box=None, turn=False):
        self.chart, self.role, self.turn = chart, role, turn
        self.box = box or (0, 0, chart.w, chart.h)

    def uv(self, u, v):
        if self.turn: u, v = v, u
        x0, y0, x1, y1 = self.box
        return ((x0 + (x1 - x0) * u) / self.chart.w, (y0 + (y1 - y0) * v) / self.chart.h)

    def sub(self, x0, y0, x1, y1, role=None, turn=None):
        return Skin(self.chart, role or self.role, (x0, y0, x1, y1), self.turn if turn is None else turn)

    def fit(self, w, h, rng=None):
        """A patch of about w by h metres, turned when that fits better."""
        x0, y0, x1, y1 = self.box; W, H = x1 - x0, y1 - y0
        turn = (h > w) != (H > W) and (w > W or h > H)
        if turn: w, h = h, w
        w, h = min(w, W), min(h, H)
        ox, oy = (rng.random(2) if rng is not None else (.5, .5))
        a, b = x0 + (W - w) * ox, y0 + (H - h) * oy
        return Skin(self.chart, self.role, (a, b, a + w, b + h), turn)


class Local:
    """Faces whose uv the game resolves: printed boards and fence mesh."""
    name, w, h = '@', 1.0, 1.0


def local(role, box=(0, 0, 1, 1)): return Skin(Local, role, box)


class Model:
    def __init__(self, name, size=(1, 1, 1), seed=3):
        self.name, self.size = name, size
        self.v, self.i = [], []
        self.rng = np.random.default_rng(seed)

    def vert(self, p, n, skin, u, v, ao=1.0):
        self.v.append((tuple(map(float, p)), tuple(map(float, n)), skin.uv(u, v), skin.chart.name, ROLES.index(skin.role), ao))
        return len(self.v) - 1

    def quad(self, a, b, c, d, skin, uv=((0, 0), (1, 0), (1, 1), (0, 1)), ao=(1, 1, 1, 1), n=None, ns=None):
        """Counter-clockwise from the front."""
        a, b, c, d = map(np.asarray, (a, b, c, d))
        if n is None: n = unit(np.cross(b - a, d - a) + np.cross(c - d, c - b))
        if np.isscalar(ao): ao = (ao,) * 4
        k = [self.vert(p, ns[j] if ns is not None else n, skin, *uv[j], ao[j]) for j, p in enumerate((a, b, c, d))]
        self.i += [k[0], k[1], k[2], k[0], k[2], k[3]]

    def face(self, pts, n, skin, ao=1.0):
        """Polygon facing `n`, mapped flat."""
        pts = [np.asarray(p, float) for p in pts]; n = unit(n)
        if np.dot(np.cross(pts[1] - pts[0], pts[2] - pts[0]), n) < 0: pts = pts[::-1]
        t = unit(np.cross([0, 1, 0] if abs(n[1]) < .9 else [0, 0, -1], n)); b = np.cross(n, t)
        q = np.array([[p @ t, p @ b] for p in pts]); lo, hi = q.min(0), q.max(0); ext = np.maximum(hi - lo, 1e-4)
        s = skin.fit(*ext, self.rng) if skin.box == (0, 0, skin.chart.w, skin.chart.h) else skin
        k = [self.vert(p, n, s, *((c - lo) / ext), ao) for p, c in zip(pts, q)]
        for j in range(1, len(k) - 1): self.i += [k[0], k[j], k[j + 1]]

    def box(self, lo, hi, skin, skip='', front=None, ao=.85, top=None):
        """Axis-aligned box. skip: any of 'fblrtd' (front, back, left, right, top, down)."""
        (x0, y0, z0), (x1, y1, z1) = lo, hi
        F = {'f': ((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)), 'b': ((x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)),
             'r': ((x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)), 'l': ((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)),
             't': ((x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)), 'd': ((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1))}
        for k, q in F.items():
            if k in skip: continue
            q = [np.array(p, float) for p in q]
            s = front if k == 'f' and front else top if k == 't' and top else skin.fit(np.linalg.norm(q[1] - q[0]), np.linalg.norm(q[3] - q[0]), self.rng)
            self.quad(*q, s, ao=(ao, ao, 1, 1) if k in 'fblr' else (1 if k == 't' else .6))

    def beam(self, a, b, w, h, skin, side=(0, 0, 1), caps=False):
        """Rectangular member from a to b; w across `side`, h along it."""
        a, b = np.asarray(a, float), np.asarray(b, float); L = np.linalg.norm(b - a); t = unit(b - a)
        s = np.asarray(side, float); s = unit(s - t * (s @ t)); u = np.cross(t, s)
        C = [u * w / 2 + s * h / 2, -u * w / 2 + s * h / 2, -u * w / 2 - s * h / 2, u * w / 2 - s * h / 2]
        for k in range(4):
            p, q = C[k], C[(k + 1) % 4]
            sk = skin.fit(L, np.linalg.norm(q - p), self.rng)
            self.quad(a + p, b + p, b + q, a + q, sk, n=unit(p + q)) if np.dot(np.cross(b - a, q - p), p + q) > 0 else self.quad(b + p, a + p, a + q, b + q, sk, n=unit(p + q))
        if caps:
            self.face([a + c for c in C], -t, skin); self.face([b + c for c in C], t, skin)

    def tube(self, a, b, r, skin, n=6, r1=None, caps=False):
        a, b = np.asarray(a, float), np.asarray(b, float); L = np.linalg.norm(b - a); t = unit(b - a); r1 = r if r1 is None else r1
        u = unit(np.cross(t, [0, 1, 0] if abs(t[1]) < .9 else [1, 0, 0])); v = np.cross(t, u)
        sk = skin.fit(L, 2 * math.pi * r, self.rng)
        R = [math.cos(2 * math.pi * i / n) * u + math.sin(2 * math.pi * i / n) * v for i in range(n + 1)]
        A = [self.vert(a + d * r, d, sk, 0, i / n, .9) for i, d in enumerate(R)]
        B = [self.vert(b + d * r1, d, sk, 1, i / n) for i, d in enumerate(R)]
        for i in range(n): self.i += [A[i], A[i + 1], B[i + 1], A[i], B[i + 1], B[i]]
        if caps:
            self.face([b + d * r1 for d in R[:n]], t, skin); self.face([a + d * r for d in R[:n]], -t, skin)

    def lathe(self, c, prof, skin, n=10, axis='y', arc=(0, 2 * math.pi)):
        """prof: (radius, height) from bottom to top."""
        c = np.asarray(c, float); acc = np.r_[0, np.cumsum([math.dist(prof[j], prof[j + 1]) for j in range(len(prof) - 1)])]
        rows = []
        for j, (r, y) in enumerate(prof):
            p0, p1 = prof[max(0, j - 1)], prof[min(len(prof) - 1, j + 1)]
            dr, dy = p1[0] - p0[0], p1[1] - p0[1]
            row = []
            for i in range(n + 1):
                a = arc[0] + (arc[1] - arc[0]) * i / n; ca, sa = math.cos(a), -math.sin(a)
                p, nn = np.array([ca * r, y, sa * r]), unit([ca * dy, -dr, sa * dy])
                if axis == 'z': p, nn = p[[0, 2, 1]] * [1, -1, 1], nn[[0, 2, 1]] * [1, -1, 1]
                row.append(self.vert(c + p, nn, skin, i / n, acc[j] / acc[-1], .7 if j == 0 else 1))
            rows.append(row)
        for j in range(len(rows) - 1):
            for i in range(n):
                a, b, cc, d = rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]
                self.i += [a, b, cc, a, cc, d]

    def loft(self, rings, prof, skin, vmap=None, crease=40, ao=None):
        """Extrude a profile of (depth, height) along x. rings: [(x, u, inset)] with inset pulling toward the core.
        vmap gives the chart v (0..1) of each profile point; default follows arc length."""
        P = np.array(prof, float); n = len(P) - 1
        E = P[1:] - P[:-1]; L = np.linalg.norm(E, axis=1); acc = np.r_[0, np.cumsum(L)]
        vm = acc / acc[-1] if vmap is None else np.asarray(vmap)
        EN = np.c_[-E[:, 1], E[:, 0]] / L[:, None]
        lim = math.cos(math.radians(crease))
        def vn(k, e):
            if e < 0 or e >= n or EN[k] @ EN[e] < lim: return EN[k]
            return unit(EN[k] + EN[e])
        core = np.array([(P[0, 0] + P[-1, 0]) / 2, min(P[0, 1], P[-1, 1])])
        W = lambda q: np.array([0, q[1], -q[0]])
        def at(r, k):
            x, _, ins = r; q = P[k] + unit(core - P[k]) * ins
            return np.array([x, q[1], -q[0]])
        for k in range(n):
            a, b = W(vn(k, k - 1)), W(vn(k, k + 1))
            oa, ob = (ao[k], ao[k + 1]) if ao else (1, 1)
            prev = None
            for r in rings:
                cur = (self.vert(at(r, k), a, skin, r[1], vm[k], oa), self.vert(at(r, k + 1), b, skin, r[1], vm[k + 1], ob))
                if prev: self.i += [prev[0], cur[0], cur[1], prev[0], cur[1], prev[1]]
                prev = cur

    def cap(self, x, prof, skin, sign=1, ao=.8):
        P = np.array(prof, float); c = np.array([(P[0, 0] + P[-1, 0]) / 2, max(P[0, 1], P[-1, 1]) + .01])
        lo, hi = P.min(0), P.max(0); ext = hi - lo
        f = lambda q: self.vert((x, q[1], -q[0]), (sign, 0, 0), skin, *((q - lo) / ext), ao)
        h = f(c); ks = [f(q) for q in P]
        for k in range(len(ks) - 1):
            # Seen from +x, depth runs to the right.
            self.i += [h, ks[k + 1], ks[k]] if sign > 0 else [h, ks[k], ks[k + 1]]
