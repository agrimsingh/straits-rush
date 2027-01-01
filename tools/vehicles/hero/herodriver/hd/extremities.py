"""Gloved hands closed on the wheel rim, and race boots. Authored for the right side."""
import numpy as np
from .core import *
from .mesh import Grid, tube
from .tex import grade, box

TAU = 2 * np.pi
D = np.pi / 180


class Grip:
    def __init__(self, g):
        self.g = g
        self.C, self.A, self.R, self.T, self.G = (np.array(g[k]) for k in ('center', 'axis', 'rad', 'tan', 'grip'))

    def gp(self, l):
        l = np.asarray(l)
        return self.G + l[..., 0:1] * self.R + l[..., 1:2] * self.T + l[..., 2:3] * self.A

    def bp(self, l):
        l = np.asarray(l)
        rad = self.g['radius']
        a = l[..., 1:2] / rad
        rr = rad + l[..., 0:1]
        return self.C + np.cos(a) * rr * self.R + np.sin(a) * rr * self.T + l[..., 2:3] * self.A

    def around(self, ang, rad, t):
        return self.bp(V(np.cos(ang) * rad, t, -np.sin(ang) * rad))

    def local(self, p):
        d = p - self.G
        return V(d @ self.R, d @ self.T, d @ self.A)


def make_hands(spec, rig, grip):
    G = Grip(grip)
    gl = spec['gloves']
    k = rig.T['saturation']
    base, panel, trim = grade(gl['base'], k), grade(gl['panel'], k), grade(gl['trim'], k)
    hs = 1 + (spec['build']['girth'] - 1) * 0.4
    WL, KL = np.array(grip['wristLocal']), np.array(grip['knuckleLocal'])
    K0, K1, KE, FR, RIM = grip['k0'], grip['k1'], grip['kend'], grip['fr'], grip['rim']
    arm = norm(G.local(rig.E) - WL)
    fwd = norm(KL - WL)
    L = np.linalg.norm(KL - WL)
    GL = 0.105  # long gauntlet
    short = bool(rig.T.get('layered'))  # tucked under a jacket cuff
    if short:
        GL = 0.04
    pts = [WL + arm * GL, WL + arm * GL / 2, WL, WL + fwd * L * 0.5 + V(0.003, 0, 0.002), KL,
           V(np.cos(K0 + 18 * D) * (FR - 0.003), 0, -np.sin(K0 + 18 * D) * (FR - 0.003))]
    P = Path(pts, V(1, 0, 0.3), 120)
    # dorsal normal = t x (0,1,0)
    P.n = norm(np.cross(P.t, V(0, 1, 0)))
    P.b = np.cross(P.t, P.n)
    up = np.sign(P.b[60, 1])
    ln = P.len
    sW, sK = P.find(WL) / ln, P.find(KL) / ln
    prof = curve([[0, 0.03, 0.032], [0.012, 0.039, 0.041], [0.04, 0.039, 0.041], [sW * 0.5, 0.033, 0.035], [sW * 0.88, 0.021, 0.027], [sW, 0.0175, 0.026],
                  [mix(sW, sK, 0.35), 0.0155, 0.033], [mix(sW, sK, 0.8), 0.0125, 0.0375], [sK, 0.0108, 0.037], [1, 0.005, 0.031]])
    if short:
        prof = curve([[0, 0.02, 0.024], [0.02, 0.025, 0.029], [sW * 0.6, 0.023, 0.028], [sW, 0.0175, 0.026],
                      [mix(sW, sK, 0.35), 0.0155, 0.033], [mix(sW, sK, 0.8), 0.0125, 0.0375], [sK, 0.0108, 0.037], [1, 0.005, 0.031]])
    fingers = grip['fingers']
    back = -0.004 if short else 0.018

    def palm(u, v):
        a = -np.pi + u * TAU
        c, t, n, b = P.at(v * ln)
        kk = prof(v)
        ca, sa = np.cos(a), np.sin(a)
        sq = mix(1.0, 0.8, sm(sW * 0.7, (sW + sK) / 2, v))
        side = sa * up * kk[..., 1]
        dn = np.sign(ca) * np.abs(ca) ** sq * kk[..., 0] * hs
        kn = gauss(v - sK + 0.03, 0.08) * sm(0, 0.5, ca)
        bump = sum(0.0045 * gauss(side - f[0], 0.0075) for f in fingers)
        dn = dn + kn * bump + np.minimum(ca, 0) * 0.008 * gauss(v - mix(sW, sK, 0.35), 0.14) * gauss(side - 0.018, 0.022)
        band = 0.0035 * sm(0.012, 0.009, np.abs(v * ln - (sW * ln - back)))
        dn = dn + band * ca + 0.0025 * sm(0.3, 0.6, ca) * gauss(v - mix(sW, sK, 0.45), 0.1) * sm(0.03, 0.02, np.abs(side))
        l = c + n * dn[..., None] + b * (np.sign(sa) * np.abs(sa) ** sq * (kk[..., 1] + band) * hs)[..., None]
        return mix(G.bp(l), G.gp(l), sm(sK, sW * 0.8, v)[..., None])

    def leather(T, c=base, r=0.62):
        T.base(c, r)

    def grain(T):
        T.scan('leather', scale=0.35, col=0.07, hgt=0.00025, rgh=0.06)

    def paint_palm(T):
        leather(T)
        a = -np.pi + T.u * TAU
        x, y, aa = a * 0.032, T.y, np.abs(a)
        y0, y1 = sW * ln, sK * ln
        grip_c = mix(base, trim, 0.22)
        T.put(grip_c, T.fill((1.7 - aa) * 0.03), 0.95)
        T.seam((aa - 1.7) * 0.032, y, trim * 0.7, 0.003, 0.5)
        # palm grip: a stitched suede patch with raised dots
        gp = box((np.pi - aa) * 0.032, y - mix(y0, y1, 0.5), 0.03, (y1 - y0) * 0.4, 0.01)
        gk = T.panel(gp, x + y, base * 1.3, trim * 0.7, 0.95, 0.001)
        dots = sm(0.35, 0.2, np.hypot((x / 0.006) % 1 - 0.5, (y / 0.006) % 1 - 0.5)) * gk
        T.h += 0.0008 * dots
        T.shade(1 + 0.3 * dots)
        # gauntlet band with a bound hem
        if not short:
            T.panel(y - (y0 - 0.05), x, panel, trim * 0.8, 0.85, 0.0008)
            T.panel(y - 0.012, x, base, trim * 0.8, 0.85, 0.0012)
        ym = mix(y0, y1, 0.45)
        T.panel(box(x, y - ym, 0.02, (y1 - y0) * 0.27, 0.008), x + y, panel, trim * 0.8, 0.7, 0.0008)
        T.put(trim, T.line(y - ym + x * 0.5, 0.004) * T.fill(np.abs(x) - 0.017))
        side = np.sin(a) * 0.037
        kd = np.min([box(side - f[0], y - (y1 - 0.006), 0.0062, 0.008, 0.004) for f in fingers], 0)
        T.put(base * 1.5, T.fill(kd), 0.45)
        T.h += 0.002 * sm(0.002, -0.003, kd)
        T.ao *= 1 - 0.4 * gauss(kd - 0.002, 0.002)
        # wrist closure: a raised strap with a stitched pull tab
        T.panel(box(x, y - (y0 - back), 0.2, 0.01 if not short else 0.007, 0.004), x, base * 1.5 if not short else panel, trim * 0.8, 0.8, 0.0015)
        T.panel(box(x - 0.012, y - (y0 - back), 0.016, 0.0065 if not short else 0.005, 0.004), x + y, panel if not short else base * 1.5, trim, 0.75, 0.0015)
        T.put(trim, T.line(x - 0.022, 0.004) * T.fill(np.abs(y - (y0 - back)) - 0.005))
        for k in (-1, 1):
            T.seam(x - k * 0.027, y, trim * 0.7, 0.0, 0.6 * sm(y0, y0 + 0.01, y), 0.0006)
        T.h += 0.0008 * np.sin(y * 500 + x * 80) * gauss(y - y0, 0.012)
        grain(T)

    parts = [Grid('palm', palm, 28, 30, (0.2, ln), paint_palm, lambda S, u, v, p: S.add('twistR', 1).to('handR', sm(sW - 0.1, sW + 0.08, v)),
                  wrap=True, cls='leather', mirror=True, density=1.2)]

    shared = None
    for ft0, fl, th, g0 in fingers:
        grp = 'index' if gl['twoFinger'] and ft0 > 0 else g0
        ft = ft0 * hs
        end = K0 + (KE - K0) * fl
        J = [K0, K1, mix(K1, end, 0.55), end]
        fp = [G.around(K0 - 30 * D, FR - 0.004, ft), G.around(K0, FR + 0.002, ft)]
        for q in range(3):
            fp += [G.around(mix(J[q], J[q + 1], 0.5), FR - 0.001, ft), G.around(J[q + 1], FR + (0.0015 if q < 2 else 0), ft)]
        F = Path(fp, fp[2] - G.bp(V(0, ft, 0)), 80)
        s0, s1, s2 = F.find(fp[1]) / F.len, F.find(fp[3]) / F.len, F.find(fp[5]) / F.len

        def rad(s, a, F=F, s0=s0, s1=s1, s2=s2, r0=th * hs):
            v = s / F.len
            kn = gauss(v - s0, 0.07) + gauss(v - s1, 0.05) + 0.7 * gauss(v - s2, 0.045)
            r = r0 * mix(1.02, 0.84, v) * (1 + 0.1 * kn)
            r = r * np.sqrt(sat(1 - (np.maximum(v - 0.9, 0) / 0.1) ** 2))
            return r * (0.95 + 0.1 * sm(0.4, 0.8, np.cos(a))), r

        def paint_f(T):
            leather(T)
            a = np.abs(-np.pi + T.u * TAU) * 0.01
            T.put(mix(base, trim, 0.22), T.fill(0.017 - a), 0.95)
            T.seam(a - 0.017, T.y, None, depth=0.0008)
            # separate dorsal panels between the joints
            T.panel(np.maximum(a - 0.0095, (T.v - 0.86) * 0.1), T.y, panel, trim, 0.7, 0.001)
            T.panel(box(a, (T.v - 0.62) * 0.1, 0.0055, 0.008, 0.003), T.y, trim * 0.8, None, 0.6, 0.001)
            T.h += 0.0006 * np.sin(T.v * 120) * gauss(T.v - 0.56, 0.07)
            T.ao *= 1 - 0.4 * sm(0.01, 0.015, a) * sm(0.024, 0.018, a)
            grain(T)
        part = Grid('finger', tube(F, rad), 10, 20, (0.06, 0.1), paint_f,
                    lambda S, u, v, p, grp=grp, s0=s0, s1=s1: S.add('handR', 1).to(grp + 'R', sm(s0 - 0.1, s0 + 0.06, v)).to(grp + 'R1', sm(s1 - 0.07, s1 + 0.07, v)),
                    wrap=True, cls='leather', mirror=True, density=1.2, share=shared, lods=(0, 1, 2))
        shared = shared or part
        parts.append(part)

    pa = lambda k, r=0, t=0, b=0: mix(WL, KL, k) + V(r, t, b)
    TH = [pa(0.2, -0.004, 0.012), pa(0.55, -0.013, 0.032, 0.002), V(0.012, 0.036, 0.03), V(-0.012, 0.046, RIM + 0.006)]
    Hh = Path([G.gp(p) for p in TH], G.A + G.T * 0.6, 60)

    def trad(s, a):
        v = s / Hh.len
        r = (mix(0.015, 0.0098, sm(0, 0.55, v)) + 0.001 * gauss(v - 0.66, 0.08)) * hs
        r = r * np.sqrt(sat(1 - (np.maximum(v - 0.86, 0) / 0.14) ** 2))
        return r * 0.9, r

    def paint_t(T):
        leather(T)
        T.panel(box(T.x - T.W / 2, T.y - 0.048, 0.009, 0.016, 0.004), T.y, panel, trim, 0.7, 0.001)
        T.seam(np.abs(T.x - T.W / 2) - 0.012, T.y, trim, 0.0, 0.7, 0.0008)
        grain(T)
    parts.append(Grid('thumb', tube(Hh, trad), 10, 12, (0.07, 0.08), paint_t, lambda S, u, v, p: S.add('handR', 1).to('thumbR', sm(0.25, 0.5, v)),
                      wrap=True, cls='leather', mirror=True, lods=(0, 1, 2)))
    M = Path([G.around(K0 - 10 * D, FR, 0), G.around(K1, FR, 0), G.around(175 * D, FR, 0), G.around(KE, FR, 0)], G.gp(V(1, 0, -0.5)) - G.G, 40)
    parts.append(Grid('mitten', tube(M, lambda s, a: (0.011 + 0 * s, 0.037 + 0 * s)), 24, 24, (0.1, 0.1), lambda T: T.base(base, 0.7), 'fingersR',
                      wrap=True, cls='leather', mirror=True, density=0.3, lods=(3,)))
    return parts


def make_boots(spec, rig):
    bt = spec['boots']
    k = rig.T['saturation']
    base, panel, trim, sole_c = grade(bt['base'], k), grade(bt['panel'], k), grade(bt['trim'], k), grade(bt['sole'], k)
    g = 1 + (spec['build']['girth'] - 1) * 0.5
    A, K = rig.P['footR'], rig.P['shinR']
    up = norm(K - A)
    pitch = 24 * D
    F = norm(V(0.06, np.sin(pitch), -np.cos(pitch)))
    X = norm(np.cross(F, V(0, 1, 0)))
    U = norm(np.cross(X, F))
    sole = A - U * 0.068
    fp = lambda f, x, u: sole + np.asarray(f)[..., None] * F + np.asarray(x)[..., None] * X + np.asarray(u)[..., None] * U
    prof = curve([[0, 0.0, 0.012, 0.012], [0.02, 0.02, 0.045, 0.006], [0.07, 0.031, 0.07, 0.001], [0.16, 0.036, 0.088, 0], [0.32, 0.037, 0.1, 0],
                  [0.5, 0.04, 0.084, 0], [0.68, 0.046, 0.066, 0.001], [0.8, 0.045, 0.06, 0.004], [0.9, 0.039, 0.054, 0.008], [0.96, 0.028, 0.042, 0.011],
                  [0.99, 0.014, 0.024, 0.013], [1, 0.0, 0.008, 0.014]])

    def foot(u, v):
        a = u * TAU
        kk = prof(v)
        c, s = np.cos(a), np.sin(a)
        w = kk[..., 0] * g
        sh = 0.014 * sm(0, 0.025, w)
        x = np.sign(c) * np.abs(c) ** 0.85 * w
        y = np.where(s >= 0, sh + kk[..., 1] * g * np.maximum(s, 0) ** 0.85 * 0.92, np.maximum(0, sh + 0.03 * s))
        return fp(-0.062 + v * 0.222, x, y + kk[..., 2])

    def paint_foot(T):
        T.base(base, 0.7)
        a = T.u * TAU
        s = np.sin(a)
        T.panel(np.maximum(np.abs(s - 0.42 - (T.v - 0.5) * 0.8) * 0.05 - 0.01, (np.abs(T.v - 0.5) - 0.22) * 0.2), T.y, panel)
        T.panel((0.78 - T.v + 0.04 * s) * 0.2, T.x, base * 0.75, trim, 0.75, 0.001)
        T.panel((T.v - 0.2 + 0.08 * s) * 0.2, T.x, trim, None, 0.6, 0.0012)
        lace = T.fill(box(s - 1.0, (T.v - 0.62) * 0.2, 0.12, 0.035))
        T.put(mix(base, trim, 0.7), lace * sm(0.3, 0.5, np.sin(T.v * 190)))
        T.scan('leather', scale=0.5, col=0.07, hgt=0.0003)
        so = T.fill(s * 0.05 + 0.002)
        T.put(sole_c, so, 0.85)
        T.scan('rubber', scale=0.5, col=0.1, hgt=0.0004, mask=so)

    b0 = fp(-0.005, 0.0, 0.025)
    Sh = Path([b0, mix(b0, A, 0.55), A + up * 0.045, A + up * 0.15], norm(V(0, 1, 0) - up * up[1]), 60)
    sp = curve([[0, 0.03, 0.024], [0.1, 0.048, 0.033], [0.25, 0.05, 0.038], [0.42, 0.046, 0.038], [0.62, 0.046, 0.042], [0.85, 0.048, 0.046], [1, 0.04, 0.038]])

    def srad(s, a):
        v = s / Sh.len
        kk = sp(v)
        d = 0.005 * gauss(v - 0.3, 0.09) + 0.003 * gauss(v - 0.62, 0.05)
        return kk[..., 0] * g, kk[..., 1] * g + d

    def paint_shaft(T):
        T.base(base, 0.7)
        x = (-np.pi + T.u * TAU) * 0.045
        T.panel(np.abs(T.v - 0.62) * 0.22 - 0.013, x, panel, None, 0.7, 0.0012)
        fl = T.fill(box(x, (T.v - 0.42) * 0.22, 0.025, 0.025, 0.01))
        T.put(base * 0.65, fl, 0.9)
        T.h += 0.001 * np.sin(T.v * 180) * fl
        T.scan('leather', scale=0.5, col=0.07, hgt=0.0003)
    return [
        Grid('boot', foot, 20, 22, (0.26, 0.24), paint_foot, 'footR', wrap=True, cls='leather', mirror=True, density=0.8),
        Grid('shaft', tube(Sh, srad), 20, 14, (0.3, 0.22), paint_shaft, lambda S, u, v, p: S.add('footR', 1).to('shinR', sm(0.4, 0.85, v)),
             wrap=True, cls='leather', mirror=True, density=0.6),
    ]
