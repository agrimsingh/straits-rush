"""Anatomical body surfaces, skin weights and posing. Game space, bind pose."""
import numpy as np
from lib import *

TAU = 2 * np.pi
SH = np.array([0.178, 1.385, 0.012])
ARMLEN, LEGLEN = 0.535, 0.82

# y, half width, front, back, zc
TORSO_M = [(0.80, 0.07, 0.05, 0.05, 0.01), (0.84, 0.135, 0.08, 0.09, 0.01), (0.90, 0.158, 0.098, 0.108, 0.01),
           (0.97, 0.156, 0.104, 0.102, 0.006), (1.06, 0.14, 0.104, 0.092, 0.004), (1.14, 0.142, 0.108, 0.096, 0.006),
           (1.22, 0.15, 0.12, 0.108, 0.008), (1.30, 0.158, 0.12, 0.112, 0.012), (1.355, 0.166, 0.104, 0.108, 0.016),
           (1.405, 0.172, 0.084, 0.096, 0.02), (1.432, 0.15, 0.068, 0.08, 0.022), (1.45, 0.092, 0.06, 0.066, 0.02),
           (1.475, 0.058, 0.055, 0.058, 0.016), (1.52, 0.054, 0.052, 0.055, 0.012)]
TORSO_F = [(0.80, 0.07, 0.05, 0.05, 0.01), (0.84, 0.14, 0.08, 0.095, 0.01), (0.90, 0.166, 0.098, 0.116, 0.01),
           (0.97, 0.158, 0.1, 0.104, 0.006), (1.06, 0.128, 0.096, 0.086, 0.004), (1.13, 0.122, 0.098, 0.088, 0.006),
           (1.21, 0.138, 0.108, 0.1, 0.008), (1.29, 0.146, 0.108, 0.106, 0.012), (1.355, 0.158, 0.096, 0.102, 0.016),
           (1.405, 0.166, 0.078, 0.09, 0.02), (1.432, 0.145, 0.064, 0.076, 0.022), (1.45, 0.086, 0.055, 0.061, 0.02),
           (1.475, 0.053, 0.051, 0.054, 0.016), (1.52, 0.05, 0.049, 0.052, 0.012)]
# t along arm (0 shoulder, 0.533 elbow, 1 wrist), x radius, z radius, z shift
ARM = [(-0.08, 0.012, 0.016, 0), (-0.05, 0.028, 0.038, 0), (0.0, 0.038, 0.05, 0), (0.1, 0.04, 0.05, 0),
       (0.2, 0.039, 0.047, 0), (0.32, 0.038, 0.045, -0.002), (0.45, 0.037, 0.04, 0.002), (0.533, 0.038, 0.039, 0.004),
       (0.62, 0.037, 0.042, 0), (0.72, 0.033, 0.038, 0), (0.86, 0.025, 0.032, 0), (1.0, 0.019, 0.028, 0), (1.04, 0.017, 0.027, 0)]
# t along leg (0 hip, 0.5 knee, 1 ankle), x radius, z radius, z shift, x shift
LEG = [(-0.08, 0.06, 0.08, 0.008, -0.01), (0.0, 0.08, 0.094, 0.008, -0.008), (0.1, 0.083, 0.092, 0.0, -0.006),
       (0.25, 0.075, 0.082, -0.006, -0.005), (0.4, 0.062, 0.066, -0.005, -0.005), (0.5, 0.056, 0.06, -0.006, -0.005),
       (0.57, 0.054, 0.058, 0.004, -0.005), (0.66, 0.057, 0.063, 0.012, -0.006), (0.8, 0.044, 0.048, 0.01, -0.004),
       (0.93, 0.033, 0.039, 0.005, -0.002), (1.02, 0.032, 0.04, 0.004, -0.002)]


def sq(x, e):
    return np.sign(x) * np.abs(x) ** e


class Body:
    def __init__(self, fem=0.0, build=0.0):
        self.fem, self.build = fem, build
        ys = np.linspace(0.8, 1.52, 37)
        t = mix(spline(TORSO_M, ys), spline(TORSO_F, ys), fem)
        bel = g(ys, 1.08, 0.14) * build
        gir = g(ys, 1.12, 0.25) * build * sm(1.47, 1.4, ys)
        t[:, 0] += 0.012 * gir + 0.012 * bel
        t[:, 1] += 0.012 * gir + 0.06 * bel
        t[:, 2] += 0.012 * gir
        self.tab = np.c_[ys, t]
        self.limb = 1 - 0.12 * fem + 0.14 * build

    def torso(self, y, th, grow=0.0):
        """th=0 front, +pi/2 at +X."""
        y, th = np.broadcast_arrays(np.asarray(y, float), np.asarray(th, float))
        r = spline(self.tab, y)
        hw, fr, bk, zc = (r[..., i] for i in range(4))
        s, c = np.sin(th), np.cos(th)
        x = (hw + grow) * sq(s, 0.92)
        z = zc - (np.where(c > 0, fr, bk) + grow) * sq(c, 0.92)
        ax = np.abs(x)
        fw, bw = sm(0, 0.5, c), sm(0, -0.5, c)
        pec = 0.008 * g(ax, 0.075, 0.05) * g(y, 1.30, 0.05)
        bust = 0.02 * g(ax, 0.07, 0.06) * g(y, 1.265, 0.06)
        z = z - fw * mix(pec, bust, self.fem)
        z = z + bw * (0.007 * g(ax, 0.08, 0.05) * g(y, 1.31, 0.06) + (0.01 + 0.008 * self.fem) * g(ax, 0.075, 0.05) * g(y, 0.89, 0.06)
                      - 0.006 * g(ax, 0, 0.025) * g(y, 1.2, 0.12))
        return np.stack([x, y, z], -1)

    def arm_r(self, t):
        r = spline(ARM, t)
        return r[..., 0] * self.limb, r[..., 1] * self.limb, r[..., 2]

    def arm(self, side, t, th, grow=0.0):
        """th=0 front, pi/2 outward."""
        t, th = np.broadcast_arrays(np.asarray(t, float), np.asarray(th, float))
        rx, rz, dz = self.arm_r(t)
        s, c = np.sin(th), np.cos(th)
        k = 1 + 0.07 * g(t, 0.33, 0.1) * np.maximum(c, 0) + 0.06 * g(t, 0.25, 0.12) * np.maximum(-c, 0) \
            + 0.08 * g(t, 0.62, 0.08) * np.maximum(s * 0.7 + c * 0.7, 0) + 0.06 * g(t, 0.53, 0.04) * np.maximum(-c, 0)
        x = side * (SH[0] + (rx * k + grow) * s)
        return np.stack([x, SH[1] - t * ARMLEN, SH[2] + dz - (rz * k + grow) * c], -1)

    def leg_r(self, t):
        r = spline(LEG, t)
        k = 1 + 0.12 * self.build + 0.05 * self.fem * g(t, 0.1, 0.2) - 0.06 * self.fem * sm(0.3, 0.6, t)
        return r[..., 0] * k, r[..., 1] * k, r[..., 2], r[..., 3]

    def leg(self, side, t, th, grow=0.0):
        t, th = np.broadcast_arrays(np.asarray(t, float), np.asarray(th, float))
        rx, rz, dz, dx = self.leg_r(t)
        s, c = np.sin(th), np.cos(th)
        k = 1 + 0.05 * g(t, 0.3, 0.12) * np.maximum(c, 0) + 0.06 * g(t, 0.66, 0.08) * np.maximum(-c, 0)
        x = side * (0.09 + dx + (rx * k + grow) * s)
        return np.stack([x, 0.9 - t * LEGLEN, dz - (rz * k + grow) * c], -1)

    # ---------- hands
    def hand(self, side, q=1.0):
        """Relaxed right/left hand in bind pose: palm toward the body, thumb forward."""
        sc = 1 - 0.08 * self.fem + 0.05 * self.build
        o = np.array([side * SH[0], 0.85, SH[2]])
        out = []
        nC = max(4, int(8 * q)); nR = max(4, int(12 * q))

        def W(p):  # local: a = down the hand, b = forward (thumb side), c = toward palm
            p = p * sc
            return o + np.stack([-side * p[..., 2], -p[..., 0], -p[..., 1]], -1)

        def tube(path, rad, flat=0.85, name='finger', v0=0.0, v1=1.0, u0=0.0, u1=1.0, n=nR, hb=26):
            path = np.asarray(path, float)
            L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
            ss = L[-1] * (1 - (1 - np.linspace(0, 1, n)) ** 1.3)
            C = np.stack([np.interp(ss, L, path[:, i]) for i in range(3)], -1)
            for _ in range(2):
                C[1:-1] = (C[:-2] + 2 * C[1:-1] + C[2:]) / 4
            T = norm(np.gradient(C, axis=0))
            ref = np.array([0, 1.0, 0])
            N1 = norm(np.cross(T, ref)); N2 = np.cross(N1, T)
            tt = ss / L[-1]
            rr = np.interp(tt, np.linspace(0, 1, len(rad)), rad) * np.sqrt(np.clip(1 - (np.maximum(tt - 0.9, 0) / 0.105) ** 2, 0.05, 1))
            th = np.linspace(-np.pi, np.pi, nC + 1)  # 0 = back of hand
            P = C[:, None] + rr[:, None, None] * (-np.cos(th)[None, :, None] * N1[:, None] * flat + np.sin(th)[None, :, None] * N2[:, None])
            v, u = np.meshgrid(np.linspace(v0, v1, n), np.linspace(u0, u1, nC + 1), indexing='ij')
            m = grid_mesh(W(P), np.stack([u, v], -1), 0, name, 'hand', center=np.repeat(W(C), nC + 1, 0))
            # fingers curl progressively from the knuckle
            m.helper = (hb + (side > 0), np.repeat(sm(0.0, 0.3, tt) * (0.55 + 0.45 * sm(0.35, 0.6, tt)), nC + 1))
            out.append(m)

        # palm
        pr, pc = max(4, int(12 * q)), max(6, int(16 * q))
        v, u = np.meshgrid(np.linspace(0, 1, pr), np.linspace(0, 1, pc + 1), indexing='ij')
        th = (u - 0.5) * TAU
        tab = spline([(0, -0.012, 0.026, 0.018, 0), (0.2, 0.012, 0.031, 0.017, 0.002), (0.5, 0.045, 0.035, 0.016, 0.001),
                      (0.8, 0.078, 0.036, 0.013, 0.0), (0.93, 0.092, 0.035, 0.011, 0.0), (1.0, 0.1, 0.031, 0.005, 0.0)], v)
        a, wb, wc, bb = (tab[..., i] for i in range(4))
        b = bb + wb * sq(np.sin(th), 0.7)
        c = -wc * sq(np.cos(th), 0.8) + 0.004 * g(v, 0.35, 0.2) * g(b, 0.02, 0.015) * (np.cos(th) < 0)
        c = c + 0.006 * sm(0.3, 1, v) + 0.003 * (np.abs(b) / 0.04) ** 2 * v
        a = a - 0.008 * (np.abs(b + 0.005) / 0.04) ** 2 * sm(0.6, 1, v)
        P = np.stack([a, b, c], -1)
        out.append(grid_mesh(W(P), np.stack([u, v * 0.5], -1), 0, 'palm', 'hand', center=W(np.stack([a, bb, c * 0 + 0.003], -1))))
        # fingers: b offset, length, radius, curl
        F = [(0.025, 0.08, 0.0088, 0.22), (0.0085, 0.088, 0.009, 0.28), (-0.0085, 0.083, 0.0086, 0.34), (-0.0245, 0.068, 0.0079, 0.4)]
        for i, (fb, fl, fr, cu) in enumerate(F):
            p = np.array([0.082 - 0.006 * (i == 3) - 0.002 * (i == 0), fb, 0.004 + 0.002 * abs(i - 1.5)])
            pts = [p.copy()]; ang = 0.05
            for seg, k in ((0.12, 0), (0.42, 0.6), (0.27, 1.0), (0.22, 0.6)):
                ang += cu * k
                p = p + fl * seg * np.array([np.cos(ang), (i - 1.3) * 0.025, np.sin(ang)]); pts.append(p.copy())
            tube(pts, [fr * 1.05, fr, fr * 1.02, fr * 0.9, fr * 0.92, fr * 0.82, fr * 0.78], u0=i * 0.2, u1=i * 0.2 + 0.2, v0=0.5, v1=1)
        tube([(0.015, 0.016, 0.004), (0.04, 0.033, 0.012), (0.068, 0.041, 0.022), (0.092, 0.043, 0.03), (0.112, 0.041, 0.037)],
             [0.015, 0.014, 0.0115, 0.0104, 0.0095, 0.0088], u0=0.8, u1=1.0, v0=0.5, v1=1, hb=28)
        return out


# ---------- skinning
def dense(n):
    return np.zeros((n, 19))


def w_torso(p):
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    W = dense(len(p))
    a = sm(0.96, 1.10, y); b = sm(1.12, 1.27, y); c = sm(1.44, 1.50, y) * sm(0.11, 0.06, np.abs(x))
    W[:, 0] = 1 - a; W[:, 1] = a * (1 - b); W[:, 2] = b * (1 - c); W[:, 3] = c
    return W


def w_head(p):
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    W = dense(len(p))
    # jaw line: the chin belongs to the head
    yy = y + 0.06 * sm(0.0, -0.06, z) * sm(1.44, 1.475, y)
    h = sm(1.49, 1.545, yy); n = sm(1.42, 1.475, yy)
    W[:, 2] = 1 - n; W[:, 3] = n * (1 - h); W[:, 4] = h
    return W


def rigid(p, b):
    W = dense(len(p)); W[:, b] = 1; return W


def w_arm(p, side):
    t = (SH[1] - p[:, 1]) / ARMLEN
    o = 5 if side < 0 else 8
    W = dense(len(p))
    e = sm(0.45, 0.62, t); h = sm(0.95, 1.04, t)
    W[:, o] = 1 - e; W[:, o + 1] = e * (1 - h); W[:, o + 2] = h
    return W


def w_leg(p, side):
    t = (0.9 - p[:, 1]) / LEGLEN
    o = 11 if side < 0 else 15
    W = dense(len(p))
    k = sm(0.42, 0.58, t); f = sm(0.95, 1.03, t)
    W[:, o] = 1 - k; W[:, o + 1] = k * (1 - f); W[:, o + 2] = f
    return W


def w_upper(p, armness):
    """Shared field for torso and sleeves. armness 0 torso .. 1 sleeve."""
    W = w_torso(p)
    ax = np.abs(p[:, 0])
    sh = 0.45 * sm(0.11, 0.19, ax) * sm(1.26, 1.36, p[:, 1])
    k = np.maximum(armness, sh)
    for side in (-1, 1):
        m = (p[:, 0] * side) > 0
        W[m] = W[m] * (1 - k[m, None]) + w_arm(p[m], side) * k[m, None]
    return W


def w_skirt(p, top=0.98, amt=1.0):
    """Skinning for a closed tube of cloth over both legs: a wide blend between the legs keeps the hem in one piece."""
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    d = np.clip(top - y, 0, None)
    leg = amt * sm(0.0, 0.16, d) * 0.95
    wdt = 0.04 + 0.22 * d
    r = sm(-wdt, wdt, x)
    W = w_torso(p) * (1 - leg[:, None])
    k = 0.6 * sm(0.56, 0.4, y)
    for o, sh in ((11, 1 - r), (15, r)):
        W[:, o] = leg * sh * (1 - k); W[:, o + 1] = leg * sh * k
    return W


def w_lower(p, legness=None, side=None):
    W = w_torso(p)
    x, y = p[:, 0], p[:, 1]
    if legness is None:
        legness = sm(0.97, 0.80, y) * (0.35 + 0.65 * sm(0.0, 0.07, np.abs(x)))
        legness = np.maximum(legness, sm(0.84, 0.74, y))
    if side is None:
        r = sm(-0.03, 0.03, x)
    else:
        r = np.full(len(p), 1.0 if side > 0 else 0.0)
    L = w_leg(p, -1) * (1 - r[:, None]) + w_leg(p, 1) * r[:, None]
    return W * (1 - legness[:, None]) + L * legness[:, None]


def top4(W):
    j = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, j, 1)
    return j, w / np.maximum(w.sum(1, keepdims=True), 1e-9)


def rot(axis, a):
    axis = norm(np.asarray(axis, float)); x, y, z = axis; c, s = np.cos(a), np.sin(a); C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
                     [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


def fk(local, shift=(0, 0, 0)):
    """local: {bone: 3x3}. Returns world rotations and translations (p' = R p + t)."""
    R = np.tile(np.eye(3), (19, 1, 1)); T = np.zeros((19, 3))
    for i in range(19):
        L = local.get(i, np.eye(3)); par = chm.PARENT[i]
        if par < 0:
            R[i] = L; T[i] = BIND[i] + shift - L @ BIND[i]
        else:
            R[i] = R[par] @ L
            T[i] = R[par] @ BIND[i] + T[par] - R[i] @ BIND[i]
    return R, T


def skin(p, W, pose, n=None):
    R, T = pose
    M = np.einsum('nb,bij->nij', W, R); t = W @ T
    q = np.einsum('nij,nj->ni', M, p) + t
    return q if n is None else (q, norm(np.einsum('nij,nj->ni', M, n)))


def unskin(q, W, pose):
    R, T = pose
    M = np.einsum('nb,bij->nij', W, R); t = W @ T
    return np.linalg.solve(M, (q - t)[..., None])[..., 0]


X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)


def apose(a=0.6):
    return fk({5: rot(Z, -a), 8: rot(Z, a)})


POSES = {
    'walk': lambda: fk({11: rot(X, 0.45), 12: rot(X, -0.15), 15: rot(X, -0.3), 16: rot(X, -0.5), 17: rot(X, -0.2),
                        5: rot(X, -0.35) @ rot(Z, -0.08), 6: rot(X, 0.25), 8: rot(X, 0.35) @ rot(Z, 0.08), 9: rot(X, 0.4), 1: rot(Y, 0.08)}),
    'sit': lambda: fk({11: rot(X, 1.5), 15: rot(X, 1.5), 12: rot(X, -1.5), 16: rot(X, -1.5), 5: rot(X, 0.3) @ rot(Z, -0.1),
                       8: rot(X, 0.3) @ rot(Z, 0.1), 6: rot(X, 0.9), 9: rot(X, 0.9)}, (0, -0.4, 0)),
    'raise': lambda: fk({5: rot(Z, -2.5), 6: rot(Z, -0.3), 8: rot(Z, 1.4), 9: rot(X, 1.2), 4: rot(Y, 0.5)}),
}


HPARENT = np.array([2, 2, 6, 9, 7, 10, 7, 10, 4, 4, 4, 4, 4, 4])


def with_helpers(W, helper=None):
    """Top-4 joints and weights, moving a share of a parent bone's weight onto a runtime helper."""
    if helper is None:
        return top4(W)
    hb, fr = helper
    hb = np.broadcast_to(hb, (len(W),)).astype(int); fr = np.broadcast_to(fr, (len(W),))
    X_ = np.zeros((len(W), 36)); X_[:, :19] = W
    par = HPARENT[hb - 22]; i = np.arange(len(W))
    mv = X_[i, par] * fr
    X_[i, par] -= mv; X_[i, hb] += mv
    return top4(X_)
