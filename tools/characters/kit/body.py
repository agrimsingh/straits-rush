"""Body types on one shared tube topology, and the exposed skin parts cut from it."""
import numpy as np
from core import *
from head import SKIN

SX, SY, SZ, HX = 0.178, 1.385, 0.012, 0.09


class Tube:
    """Radial field around a centreline. Row 0 is the top; column angle 0 faces front, seam at the back."""

    def __init__(self, C, D, R, th):
        self.C, self.D, self.R, self.th = C, D, R, th

    @property
    def P(self):
        return self.C + self.D * self.R[..., None]

    def copy(self):
        return Tube(self.C.copy(), self.D.copy(), self.R.copy(), self.th.copy())

    def at(self, rows):
        """New tube sampled at fractional rows (H,) or per-vertex (H, W)."""
        rows = np.asarray(rows, float)
        W = self.R.shape[1]
        if rows.ndim == 1:
            rows = np.repeat(rows[:, None], W, 1)
        rows = np.clip(rows, 0, len(self.R) - 1)
        i0 = np.minimum(rows.astype(int), len(self.R) - 2); t = rows - i0
        j = np.arange(W)[None]
        L = lambda A: A[i0, j] * (1 - t[..., None] if A.ndim == 3 else 1 - t) + A[i0 + 1, j] * (t[..., None] if A.ndim == 3 else t)
        C = np.broadcast_to(self.C, self.D.shape)
        return Tube(L(C), norm(L(self.D)), L(self.R), self.th)


def ring_dirs(th, side=1):
    """th=0 front (-z); positive th turns toward +x*side."""
    return np.stack([side * np.sin(th), np.zeros_like(th), -np.cos(th)], -1)


BODIES = {
    'm': dict(fem=0.0, fat=0.0, mus=0.3),
    'f': dict(fem=1.0, fat=0.0, mus=0.0),
    'mh': dict(fem=0.0, fat=0.6, mus=0.1),
    'fh': dict(fem=1.0, fat=0.5, mus=0.0),
    'c': dict(fem=0.6, fat=0.0, mus=0.0, child=True),
}


class Body:
    def __init__(self, name):
        self.name = name
        b = BODIES[name]
        self.fem, self.fat, self.mus = fem, fat, mus = b['fem'], b['fat'], b['mus']
        # y, half width, front, back, zc
        M = [(0.79, 0.05, 0.04, 0.04, 0.01), (0.83, 0.12, 0.075, 0.085, 0.01), (0.89, 0.156, 0.090, 0.102, 0.01),
             (0.97, 0.152, 0.096, 0.096, 0.006), (1.06, 0.140, 0.100, 0.086, 0.002), (1.14, 0.140, 0.102, 0.090, 0.004),
             (1.22, 0.146, 0.106, 0.100, 0.008), (1.30, 0.152, 0.104, 0.104, 0.012), (1.35, 0.162, 0.090, 0.098, 0.016),
             (1.385, 0.160, 0.074, 0.086, 0.02), (1.408, 0.122, 0.060, 0.070, 0.02), (1.432, 0.064, 0.052, 0.055, 0.014),
             (1.475, 0.048, 0.050, 0.050, 0.012), (1.56, 0.046, 0.048, 0.048, 0.012)]
        Fm = [(0.79, 0.05, 0.04, 0.04, 0.01), (0.83, 0.13, 0.075, 0.09, 0.01), (0.89, 0.166, 0.090, 0.108, 0.01),
              (0.97, 0.156, 0.093, 0.096, 0.006), (1.06, 0.128, 0.090, 0.080, 0.002), (1.14, 0.128, 0.093, 0.083, 0.004),
              (1.22, 0.137, 0.098, 0.092, 0.008), (1.30, 0.143, 0.096, 0.098, 0.012), (1.35, 0.155, 0.084, 0.092, 0.016),
              (1.385, 0.155, 0.070, 0.082, 0.02), (1.406, 0.118, 0.058, 0.068, 0.02), (1.430, 0.058, 0.048, 0.050, 0.014),
              (1.475, 0.042, 0.045, 0.045, 0.012), (1.56, 0.040, 0.042, 0.042, 0.012)]
        T = mix(np.array(M), np.array(Fm), fem)
        rows = []
        for y, w, fr, bk, zc in T:
            bel = g(y, 1.07, 0.13) * fat; allf = ss(1.46, 1.38, y) * fat
            # girth near measured Singapore waists and hips (Yishun study, 2020), trimmed so the fixed rig's arms clear the hips
            gw = g(y, 1.05, 0.12) * (1 - 0.5 * fat); gh = g(y, 0.9, 0.09)
            k_w = 1 + (0.04 + 0.0 * fem) * gw + 0.02 * gh
            k_x = 1 + (0.0 - 0.02 * fem) * gw - (0.0 + 0.06 * fem) * gh
            tw, td = b.get('tw', 1.0), b.get('td', 1.0)
            fitw = ss(1.40, 1.30, y)
            k_x *= mix(1, tw, fitw); k_w *= mix(1, td, fitw)
            rows.append((y, 0, zc, w * k_x + 0.018 * bel + 0.006 * allf, fr * k_w + 0.04 * bel + 0.01 * allf, bk * k_w + 0.01 * allf, 2.25 if y < 1.44 else 2.0))
        F = Field().loft(rows)
        F.ell((0.07, 0.88, 0.055), (0.075, 0.085, 0.058 + 0.01 * fem), 0.05, True)          # glutes
        if b.get('child'):
            F.ell((0, 1.08, -0.06), (0.11, 0.1, 0.045), 0.06)
        elif fem > 0.5:
            F.ell((0.08, 1.255, -0.07), (0.058, 0.058, 0.042), 0.05, True)
        else:
            F.ell((0, 1.29, -0.062 - 0.006 * fat), (0.13, 0.07, 0.036), 0.06)
        F.ell((0.08, 1.31, 0.085), (0.06, 0.08, 0.035), 0.05, True)                          # scapulae
        F.cap((0.05, 1.408, 0.03), (0.15, 1.383, 0.02), 0.022, 0.028, 0.03, True)               # trapezius
        if fat > 0:
            F.ell((0, 1.06, -0.07), (0.13, 0.13, 0.05 + 0.05 * fat), 0.06)
        self.torso_f = F

        # arm (+x side)
        k = 0.90 * (1 - 0.12 * fem) * (1 + 0.14 * fat) * (1 + 0.05 * mus) * b.get('arm', 1.0)
        A = [(1.425, -0.03, 0.012, 0.02, 0.02, 0), (1.41, -0.018, 0.028, 0.038, 0.038, 0), (1.38, -0.004, 0.040, 0.048, 0.048, 0),
             (1.33, 0.0, 0.043, 0.049, 0.048, 0), (1.26, 0.0, 0.040, 0.045, 0.045, 0), (1.19, 0.0, 0.039, 0.046, 0.044, 0),
             (1.12, 0.0, 0.037, 0.038, 0.040, 0.003), (1.09, 0.0, 0.038, 0.039, 0.040, 0.003), (1.04, 0.002, 0.037, 0.041, 0.040, 0),
             (0.97, 0.0, 0.031, 0.036, 0.035, 0), (0.90, 0.0, 0.024, 0.030, 0.030, 0), (0.85, 0.0, 0.020, 0.028, 0.028, 0),
             (0.82, 0.0, 0.019, 0.027, 0.027, 0)]
        F = Field().loft([(y, SX + ox, SZ + oz, rx * k, fr * k, bk * k, 2.1) for y, ox, rx, fr, bk, oz in A])
        F.ell((SX + 0.008, 1.33, SZ), (0.032 * k, 0.075, 0.046 * k), 0.03)        # deltoid
        F.ell((SX - 0.004, 1.21, SZ - 0.02), (0.03 * k, 0.07, 0.03 * k), 0.03)   # biceps
        F.ell((SX + 0.002, 1.24, SZ + 0.02), (0.032 * k, 0.08, 0.03 * k), 0.03)  # triceps
        F.ell((SX, 1.095, SZ + 0.03), (0.016, 0.02, 0.016), 0.02)                # elbow
        F.ell((SX + 0.012, 1.05, SZ - 0.012), (0.028 * k, 0.06, 0.03 * k), 0.03)
        self.arm_f = F

        k = 0.93 * (1 + 0.02 * fem) * (1 + 0.1 * fat) * b.get('leg', 1.0)
        Lg = [(0.98, -0.015, 0.065, 0.08, 0.085, 0.01), (0.90, -0.01, 0.082, 0.09, 0.095, 0.008), (0.80, -0.008, 0.082, 0.09, 0.088, 0.0),
              (0.70, -0.006, 0.074, 0.082, 0.076, -0.004), (0.60, -0.004, 0.063, 0.068, 0.064, -0.004), (0.52, -0.003, 0.055, 0.058, 0.056, -0.004),
              (0.48, -0.003, 0.054, 0.056, 0.055, -0.002), (0.43, -0.003, 0.052, 0.05, 0.058, 0.004), (0.36, -0.004, 0.055, 0.048, 0.066, 0.008),
              (0.27, -0.003, 0.045, 0.042, 0.052, 0.008), (0.17, -0.002, 0.034, 0.036, 0.040, 0.006), (0.10, 0.0, 0.031, 0.036, 0.038, 0.004),
              (0.04, 0.0, 0.031, 0.038, 0.038, 0.004)]
        kk = lambda y: 1 + (k - 1) * ss(0.08, 0.4, y)
        F = Field().loft([(y, HX + ox, oz, rx * kk(y), fr * kk(y), bk * kk(y), 2.1) for y, ox, rx, fr, bk, oz in Lg])
        F.ell((HX, 0.495, -0.045), (0.026, 0.03, 0.018), 0.025)                  # kneecap
        F.ell((HX - 0.018, 0.36, 0.033), (0.033 * k, 0.08, 0.033), 0.03)          # calf
        F.ell((HX - 0.03, 0.56, -0.02), (0.03, 0.05, 0.035), 0.03)
        self.leg_f = F

        # torso tube
        H, W = 320, 361
        th = np.linspace(-np.pi, np.pi, W)
        y = np.linspace(1.56, 0.80, H)
        C = np.stack([np.zeros(H), y, np.full(H, 0.01)], 1)[:, None]
        D = np.broadcast_to(ring_dirs(th)[None], (H, W, 3)).copy()
        # tilt the upper rings so they sample the shoulder slope evenly
        tilt = 0.5 * ss(1.36, 1.50, y)
        D[..., 1] = tilt[:, None]; C[:, :, 1] -= 0.05 * ss(1.36, 1.50, y)[:, None]
        D = norm(D)
        self.torso = Tube(C, D, blur(F_cast(self.torso_f, C, D), 1.5, True), th)
        self.torso.y = y

        H, W = 220, 129
        th = np.linspace(-np.pi, np.pi, W) + np.pi / 2   # seam on the inner side
        y = np.linspace(1.43, 0.83, H)
        cx = SX - 0.03 * ss(1.37, 1.43, y)
        C = np.stack([cx, np.minimum(y, 1.40), np.full(H, SZ)], 1)[:, None]
        D = np.broadcast_to(ring_dirs(th)[None], (H, W, 3)).copy()
        D[..., 1] = (2.5 * ss(1.39, 1.43, y))[:, None]
        D = norm(D)
        self.arm = Tube(C, D, blur(F_cast(self.arm_f, C, D), 1.5, True), th); self.arm.y = y

        H, W = 300, 129
        y = np.linspace(0.97, 0.05, H)
        C = np.stack([np.full(H, HX - 0.004), y, np.full(H, 0.004)], 1)[:, None]
        D = np.broadcast_to(ring_dirs(th)[None], (H, W, 3)).copy()
        self.leg = Tube(C, D, blur(F_cast(self.leg_f, C, D), 1.5, True), th); self.leg.y = y


def F_cast(F, C, D):
    return F.cast(C, D, 0.4)


def rows_for(t, y):
    """Fractional row index of height y on tube t."""
    return np.interp(-np.asarray(y), -t.y, np.arange(len(t.y)))


def cut(t, y0, y1, H=None, W=None):
    """Sub-tube between heights y0 (top) and y1 (bottom); either may vary per column."""
    H = H or max(8, int(abs(np.mean(y0) - np.mean(y1)) / 0.0025))
    s = np.linspace(0, 1, H)[:, None]
    W0 = t.R.shape[1]
    a = np.broadcast_to(rows_for(t, y0), (W0,)); b = np.broadcast_to(rows_for(t, y1), (W0,))
    o = t.at(a + (b - a) * s)
    if W and W != W0:
        o = recols(o, W)
    return o


def rows_at_height(t, y):
    """Per-column fractional row where the surface reaches height y."""
    Y = t.P[..., 1]
    y = np.broadcast_to(y, (Y.shape[1],))
    idx = np.arange(len(Y))
    return np.array([np.interp(-y[j], -np.minimum.accumulate(Y[:, j]), idx) for j in range(Y.shape[1])])


def cut_surface(t, y0, y1, H=None, W=None):
    a = rows_at_height(t, y0)
    b = np.broadcast_to(rows_for(t, y1), a.shape)
    H = H or max(8, int(abs(np.mean(y0) - np.mean(y1)) / 0.0025))
    o = t.at(a + (b - a) * np.linspace(0, 1, H)[:, None])
    return recols(o, W) if W and W != len(a) else o


def recols(t, W):
    c = np.linspace(0, t.R.shape[1] - 1, W); r = np.arange(len(t.R))
    C = np.broadcast_to(t.C, t.D.shape)
    return Tube(resample(C, r, c), norm(resample(t.D, r, c)), resample(t.R, r, c), np.interp(c, np.arange(len(t.th)), t.th))


def skin_patch(P, inside, w, res, closed=True, seed=0):
    p = Patch(P, closed=closed, inside=inside, mat='skin', tint='skin', w=w, res=res)
    n1, n2, n3 = noise(P, 0.05, 3, seed), noise(P, 0.012, 2, seed + 1), noise(P, 0.003, 1, seed + 2)
    p.col = srgb(SKIN) * (1 + 0.05 * n1 + 0.03 * n2 + 0.02 * n3)[..., None]
    p.col *= 1 + np.clip(n1, 0, 1)[..., None] * np.array([0.03, -0.06, -0.06])
    p.rough = 0.62 + 0.06 * n2
    p.bump = 0.00006 * n3
    return p


def limb_skin(t, y0, y1, w, res=(14, 14), hair=0.0):
    o = cut(t, y0, y1)
    o.R = o.R - 0.008 * ss(0.25, 0.05, np.linspace(0, 1, len(o.R)))[:, None]
    p = skin_patch(o.P, o.C, w, res)
    if hair > 0:
        st = noise(o.P * [1, 0.3, 1], 0.002, 1, 9)
        p.col *= (1 - hair * 0.18 * np.clip(st, 0, 1))[..., None]
    s = np.linspace(0, 1, len(o.R))[:, None]
    p.ao = (0.55 + 0.45 * ss(0.0, 0.12, s)) * np.ones_like(o.R)
    return p


def sweep(path, rx, ry=None, n=24, m=16, ref=(1, 0, 0), cap=True, e=2.0):
    """Grid around a polyline. rx along the side axis, ry along `ref`. Returns P, C."""
    path = np.asarray(path, float)
    rx = np.broadcast_to(rx, (len(path),)).astype(float)
    ry = rx if ry is None else np.broadcast_to(ry, (len(path),)).astype(float)
    S = spline(np.c_[path, rx, ry], n=n)
    C, a, b = S[:, :3], S[:, 3], S[:, 4]
    T = norm(np.gradient(C, axis=0))
    U = norm(np.asarray(ref, float) - T * (T @ np.asarray(ref, float))[:, None])
    V = np.cross(T, U)
    if cap:
        L = np.minimum(a[-1], b[-1])
        ang = np.linspace(0, 1.5, 6)[1:]
        C = np.r_[C, C[-1] + T[-1] * (L * np.sin(ang))[:, None]]
        a = np.r_[a, a[-1] * np.cos(ang)]; b = np.r_[b, b[-1] * np.cos(ang)]
        U = np.r_[U, np.repeat(U[-1:], 5, 0)]; V = np.r_[V, np.repeat(V[-1:], 5, 0)]
    th = np.linspace(0, 2 * np.pi, m)
    c, s = np.cos(th), np.sin(th)
    c = np.sign(c) * np.abs(c) ** (2 / e); s = np.sign(s) * np.abs(s) ** (2 / e)
    P = C[:, None] + U[:, None] * (b[:, None] * c)[..., None] + V[:, None] * (a[:, None] * s)[..., None]
    return P, C[:, None]


def hand(scale=1.08):
    """Right hand, relaxed curl. Local: i toward the palm (body), d down, f forward."""
    def H(i, d, f):
        return np.array([SX - i * scale, 0.85 - d * scale, SZ - f * scale])
    w = arm_w
    parts = []
    path = [H(0, -0.02, 0), H(0, 0.0, 0), H(0.001, 0.03, 0.002), H(0.003, 0.058, 0.002), H(0.006, 0.082, 0.001), H(0.008, 0.09, 0.0)]
    P, C = sweep(path, np.array([0.024, 0.025, 0.030, 0.034, 0.035, 0.032]) * scale,
                 np.array([0.018, 0.019, 0.017, 0.0145, 0.012, 0.008]) * scale, 40, 48, ref=(-1, 0, 0), cap=False, e=2.6)
    # thenar swell and knuckles
    loc_i = (SX - P[..., 0]) / scale; loc_d = (0.85 - P[..., 1]) / scale; loc_f = (SZ - P[..., 2]) / scale
    palm = ss(0.0, 0.01, loc_i)
    P = P.copy()
    P[..., 0] -= scale * 0.010 * g2(loc_d, loc_f, 0.035, 0.022, 0.02, 0.014) * palm
    P[..., 0] -= scale * 0.004 * g2(loc_d, loc_f, 0.045, -0.028, 0.025, 0.01) * palm
    p = skin_patch(P, C, w, (7, 12), seed=3)
    p.col *= 1 + palm[..., None] * np.array([0.06, 0.02, 0.02])
    p.ao = 0.95 - 0.15 * palm
    parts.append(p)

    def digit(pts, r, nail=True):
        pts = [H(*q) for q in pts]
        rs = np.array(r) * scale
        P, C = sweep(pts, rs, rs * 0.92, 28, 20, ref=(-1, 0, 0))
        q = skin_patch(P, C, rigid('handR'), (6, 7), seed=len(parts))
        n = len(P)
        s = np.linspace(0, 1, n)[:, None]; a = np.linspace(0, 2 * np.pi, 20)[None]
        back = -np.cos(a)
        q.col *= 1 + (0.5 * ss(0.6, 1, s) + 0.4 * g(s, 0.45, 0.06))[..., None] * np.array([0.02, -0.1, -0.1])
        q.bump = q.bump - 0.0003 * g(s, 0.45, 0.03) * (back > 0)
        nm = ss(0.70, 0.74, s) * ss(0.93, 0.9, s) * ss(0.6, 0.75, back)
        q.paint(srgb(SKIN) * [1.15, 1.1, 1.12], nm * 0.8)
        q.rough = mix(q.rough, 0.3, nm)
        q.ao = (0.7 + 0.3 * ss(0, 0.3, s)) * (0.8 + 0.2 * np.abs(back)) * np.ones(P.shape[:2])
        q.lod = (1, 0.6, 0.4); q.maxlod = 1
        parts.append(q)

    for k, (f0, L, r, curl) in enumerate([(0.0255, 0.076, 0.0083, 0.8), (0.0085, 0.084, 0.0085, 0.95), (-0.009, 0.079, 0.0081, 1.1), (-0.0245, 0.064, 0.0073, 1.25)]):
        d0 = 0.084 - (0.008 if k == 3 else 0.002 if k in (0, 2) else 0)
        i, d, ang = 0.006, d0, 0.12
        pts = [(i, d - 0.012, f0), (i, d, f0)]
        for seg, bend in ((0.45, 0.35), (0.30, 0.55), (0.22, 0.3)):
            ang += bend * curl
            i += np.sin(ang) * L * seg; d += np.cos(ang) * L * seg
            pts.append((i, d, f0 * (1 - 0.04 * len(pts))))
        digit(pts, [r, r * 1.02, r * 0.95, r * 0.86, r * 0.76])
    digit([(0.004, 0.015, 0.018), (0.012, 0.04, 0.036), (0.022, 0.065, 0.046), (0.030, 0.088, 0.047)], [0.014, 0.0125, 0.0105, 0.009])
    # mid level: one mitten-like block, only used far away
    path = [H(0, -0.01, 0), H(0.004, 0.08, 0), H(0.02, 0.13, 0), H(0.045, 0.16, 0)]
    P, C = sweep(path, np.array([0.027, 0.042, 0.038, 0.03]) * scale, np.array([0.018, 0.014, 0.012, 0.01]) * scale, 12, 12, ref=(-1, 0, 0))
    q = skin_patch(P, C, rigid('handR'), (4, 6)); q.minlod = 2; q.lod = (1, 1, 1)
    parts.append(q)
    parts[0].maxlod = 1
    out = []
    for q in parts:
        m = q.mirrored()
        if q.w is not arm_w:
            m.w = rigid('handL')
        out += [q, m]
    return out
