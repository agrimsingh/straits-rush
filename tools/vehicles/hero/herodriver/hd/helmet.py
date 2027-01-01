"""Full-face helmet: shell, visor, pivots, vents, spoiler, rim trim and liner.
Shell proportions and graphics follow the shared suit-body helmet so identities carry over."""
import numpy as np
from .core import *
from .mesh import Grid
from .tex import grade, lum, text, box

TAU = 2 * np.pi
BLACK = np.array([0.07, 0.075, 0.08])
# width, height, length, chin, angularity
SHAPES = {'angular': (0.98, 1.0, 1.02, 1, 1), 'classic': (1, 1, 1, 0.85, 0.4), 'low': (1.16, 0.84, 1.04, 0.9, 0.6), 'retro': (1.12, 1.06, 0.94, 0.3, 0.0)}


def lin(a, b, x):
    return np.clip((x - a) / (b - a), 0, 1)


def chamfer(a):
    m = 0
    for i in range(8):
        c = np.cos(a - i * TAU / 8)
        m = m + np.where(c > 0.3, np.maximum(c, 0) ** 14, 0)
    return 1 / (np.maximum(m, 1e-9) ** (1 / 14) * 1.07)


def shoulder(h, knee):
    q = lin(0, 1, h)
    rnd = np.sqrt(np.maximum(0, 1 - q ** 2.4))
    cut = np.where(q < knee, 1 - 0.18 * q, (1 - 0.18 * knee) * np.maximum(0, 1 - (q - knee) / (1 - knee)) ** 0.8)
    return mix(rnd, cut, 0.75)


def pw(x, e):
    return np.maximum(x, 0) ** e


class Shell:
    def __init__(self, spec, rig):
        H = self.H = spec['helmet']
        sh = self.shape = H['shape']
        k = SHAPES[sh]
        s = self.s = H['scale']
        self.W = 0.123 * s * k[0] * H['width']
        self.top = 0.138 * s * k[1] * H['height']
        self.bot = 0.13 * s * k[1] * H['height']
        L = s * k[2] * H['length']
        self.F, self.B = 0.16 * L, 0.148 * L
        c = self.chin = k[3] * H['chin']
        A = self.ang = k[4] if H.get('angularity') is None else H['angularity']
        self.sq = mix(2.05, 2.6, A)
        self.retro, self.low, self.angular = sh == 'retro', sh == 'low', sh == 'angular'
        self.ky = self.top / s / 0.138 if self.retro or self.low else 1
        kf = [[0, 1], [0.3, 1 + 0.01 * c], [0.5, 1 + 0.08 * c], [0.68, 1 + 0.15 * c], [0.84, 1 + 0.12 * c - 0.02], [1.1, 1 - 0.02 * c - 0.06]]
        kw = [[0, 1], [0.3, 0.985], [0.7, 0.93], [1.05, 0.85]]
        kb = [[0, 1], [0.35, 0.95], [0.6, 0.9 + 0.04 * A], [0.9, 0.9 + 0.06 * A]]
        if self.retro:
            kw, kb = [[0, 1], [0.4, 0.96], [0.75, 0.86], [1.05, 0.74]], [[0, 1], [0.35, 0.96], [0.65, 0.86], [1, 0.72]]
            kf = [[0, 1], [0.35, 1.0 + 0.05 * c], [0.65, 1.0 + 0.12 * c - 0.03], [1.05, 0.9 + 0.1 * c]]
        if self.low:
            kw = [[0, 1], [0.45, 1.02], [0.8, 1.0], [1.05, 0.93]]
            kf = [[0, 1], [0.35, 1.02], [0.5, 1 + 0.13 * c], [0.8, 1 + 0.15 * c], [1.1, 1 + 0.06 * c]]
        if self.angular:
            kf = [[0, 1], [0.3, 1 + 0.01 * c], [0.45, 1 + 0.08 * c], [0.62, 1 + 0.14 * c], [0.8, 1 + 0.13 * c], [1.15, 1 + 0.04 * c]]
            kw = [[0, 1], [0.35, 1.0], [0.6, 0.99], [0.8, 0.91], [1.1, 0.8]]
            kb = [[0, 1], [0.4, 0.98], [0.6, 0.97], [0.9, 0.9]]
        self.kf, self.kw, self.kb = curve(kf), curve(kw), curve(kb)
        self.C = rig.P['head'] + V(0, 0.062 + (-0.008 if self.low else 0.012 if self.retro else 0), -0.01)
        self.R = rot(V(1, 0, 0), -rig.T['headPitch'])

    def world(self, q):
        return self.C + q @ self.R.T

    def rim(self, th):
        c = np.cos(th)
        if self.retro:
            return (-0.122 + 0.012 * sm(0.5, -0.8, c)) * self.s
        if self.low:
            return (-0.108 + 0.018 * sm(0.3, -0.8, c)) * self.s
        return (-0.122 + 0.03 * sm(0.3, -0.8, c) - 0.012 * sm(0.5, 1, c) * self.chin) * self.s

    def y_at(self, th, v):
        return np.where(v < 0.4, mix(self.rim(th), 0, sat(v / 0.4)), np.sin(sat((v - 0.4) / 0.6) * np.pi / 2) * self.top)

    def port(self, th):
        a, s, A = np.abs(th), self.s, self.ang
        if self.retro:
            return (0.05 - 0.012 * a * a) * s, (-0.058 + 0.02 * sm(0.5, 1.25, a) * a) * s
        if self.low:
            return (0.036 - 0.004 * a) * s, (-0.03 + 0.006 * gauss(a, 0.3) + 0.03 * sm(0.85, 1.22, a)) * s
        if self.angular:
            return ((0.04 + 0.008 * lin(0, 0.7, a) - 0.036 * lin(0.8, 1.2, a)) * s,
                    (-0.05 + 0.016 * (1 - lin(0, 0.22, a)) + 0.02 * lin(0.3, 0.75, a) + 0.035 * lin(0.8, 1.2, a)) * s)
        return ((0.042 - 0.01 * sm(0.1, 1.1, a) - 0.025 * sm(0.8, 1.2, a) * A) * s,
                (-0.046 + 0.011 * gauss(a, 0.2) + 0.012 * sm(0.3, 0.8, a) + 0.04 * sm(0.75, 1.2, a) * (0.6 + 0.5 * A)) * s)

    def port_d(self, th, y):
        top, bot = self.port(th)
        return np.maximum(np.maximum(y - top, bot - y), (np.abs(th) - 1.2) * 0.13)

    def base(self, th, y):
        th, y = np.broadcast_arrays(np.asarray(th, float), np.asarray(y, float))
        c, sn = np.cos(th), np.sin(th)
        s, A = self.s, self.ang
        h = np.minimum(1, np.maximum(y, 0) / self.top)
        e = mix(2.2, 2.7, A)
        kw = pw(1 - h ** e, 1 / e)
        kf = pw(1 - h ** mix(2.2, 1.9, A), 1 / 2.3)
        kb = pw(1 - h ** mix(2.3, 2.8, A), 1 / mix(2.2, 2.5, A))
        lean = 0.012 * s * h
        if self.retro:
            kw = kf = kb = np.sqrt(np.maximum(0, 1 - h * h))
            lean = 0 * h
        if self.low:
            kw, kb = pw(1 - h ** 3.2, 1 / 2.2), pw(1 - h ** 3.4, 1 / 3)
        if self.angular:
            kw, kf, kb = mix(kw, shoulder(h, 0.5), A * 0.8), mix(kf, shoulder(h, 0.4), A * 0.7), mix(kb, shoulder(h, 0.55), A * 0.6)
        d = np.maximum(-y, 0) / self.bot
        lo = y < 0
        kw, kf, kb = (np.where(lo, f(d)[..., 0], u) for f, u in ((self.kw, kw), (self.kf, kf), (self.kb, kb)))
        jaw = sm(0.0, -0.07 * s, y)
        ex = mix(self.sq, 3.1 if self.low else mix(self.sq, 1.75, 0.85), jaw * sm(0, 0.5, c) * min(1, 0.4 + A))
        if self.retro:
            ex = 2 + 0 * y
        q = 2 / ex
        X, Z = np.sign(sn) * np.abs(sn) ** q, np.sign(c) * np.abs(c) ** q
        if self.angular:
            ch, m2 = chamfer(th), 0.85 * A * (0.55 + 0.45 * sm(self.top, self.top * 0.4, y))
            X, Z = mix(X, sn * ch, m2), mix(Z, c * ch, m2)
            X = X * (1 - 0.16 * jaw * sm(0.1, 0.8, c) * A * sm(0.15, 1, c))
        x = X * self.W * kw
        z = -Z * mix(self.B * kb, self.F * kf, sm(-0.3, 0.3, c)) + lean
        if self.low:
            x = x + np.sign(x) * 0.012 * s * gauss(y / s + 0.065, 0.03) * sm(0.05, 0.1, np.abs(x) / s) * sm(0.12, 0.02, z / s)
        return np.stack([x, y, z], -1)

    def normal(self, th, y):
        th, y = np.broadcast_arrays(np.asarray(th, float), np.asarray(y, float))
        y2 = np.minimum(y, self.top * 0.995)
        e = 0.02
        n = norm(np.cross(self.base(th, y2 + 0.003) - self.base(th, y2 - 0.003), self.base(th + e, y2) - self.base(th - e, y2)))
        return norm(mix(n, V(0, 1, 0), sm(self.top * 0.97, self.top, y)[..., None]))

    def vents(self, th, p):
        """Signed distance to the nearest intake, in nominal metres, and a slat phase."""
        s, a = self.s, np.abs(wrap(th))
        y, lx, arc = p[..., 1] / s / self.ky, np.abs(p[..., 0]) / s, a * 0.15
        nv = self.H['vents']
        d, rib = np.full(np.shape(y), 1.0), y * 0
        if nv == 0:
            return d, rib

        def add(dd, r, m=True):
            nonlocal d, rib
            dd = np.where(m, dd, 1.0)
            rib = np.where(dd < d, r, rib)
            d = np.minimum(d, dd)
        if self.retro:
            for o in (-0.024, 0, 0.024):
                add(np.hypot(th * 0.15 - o, y + 0.084) - 0.007, 0.2 + 0 * y)
            return d, rib
        add(box(arc - 0.03, y + 0.08 - (arc - 0.03) * 0.3, 0.016, 0.007, 0.004), arc / 0.007, a < 0.8)
        add(box(lx - 0.04, (y - 0.078) - (lx - 0.04) * 0.25, 0.018, 0.006, 0.005), lx / 0.006, a < 1)
        if nv > 1:
            add(box(arc - 0.085, y + 0.07 - (arc - 0.085) * 0.35, 0.014, 0.004, 0.003), arc / 0.007, a < 1)
        if nv > 2:
            add(box(lx - 0.085, p[..., 2] / s + 0.02, 0.006, 0.03, 0.005), p[..., 2] / s / 0.008, a < 1.6)
        # rear extractors either side of the number
        rx = (np.pi - a) * 0.21
        add(box(rx - 0.098, y + 0.008 - (rx - 0.098) * 0.25, 0.015, 0.019, 0.006), y / 0.009, a > 2.2)
        return d, rib

    def relief(self, th, y, p):
        s, A = self.s, self.ang
        a, Y, X = np.abs(wrap(th)), y / s, np.abs(p[..., 0]) / s
        sy = -0.085 + 0.06 * sm(0.2, 2.4, a)
        d = A * 0.006 * sm(0.03, 0, np.abs(Y - sy)) * sm(0.15, 0.6, a)
        d = d + A * (0.006 if self.angular else 0.004) * sm(0.055, 0.042, X) * sm(0.085, 0.11, Y)
        d = d + A * 0.005 * gauss(a, 0.25) * gauss(Y + 0.095, 0.03)
        if self.angular:
            above = Y - (self.port(np.minimum(a, 1.1))[0] / s + 0.02)
            d = d + A * 0.008 * lin(0.0, 0.008, above) * lin(0.045, 0.01, above) * sm(1.6, 1.0, a)
            ty = -0.03 + 0.05 * lin(1.2, 2.8, a)
            d = d + A * 0.008 * lin(0.0, 0.008, Y - ty) * lin(0.05, 0.015, Y - ty) * sm(1.4, 1.8, a) * sm(2.7, 2.2, a)
            d = d + A * 0.005 * lin(0.0, 0.008, -Y - 0.062) * lin(-0.12, -0.075, Y) * sm(1.3, 0.7, a)
            d = d + A * 0.005 * gauss(a - 1.5, 0.35) * gauss(Y + 0.075, 0.02)
        else:
            d = d + (0.0015 + A * 0.003) * gauss(Y - self.port(a)[0] / s - 0.026, 0.01) * sm(1.5, 0.9, a)
        d = d - 0.012 * sm(0.004, -0.008, self.port_d(a, y) / s)
        vd, _ = self.vents(th, p)
        d = d - 0.005 * sm(0.008, -0.006, vd)
        return d * s * sm(self.top, self.top * 0.95, y)

    def at(self, th, y, off=0.0, raw=True):
        th, y = np.broadcast_arrays(np.asarray(th, float), np.asarray(y, float))
        p = self.base(th, y)
        off = np.asarray(off, float) + (0 if raw else self.relief(th, y, p))
        return p + self.normal(th, y) * off[..., None]


def make_helmet(spec, rig):
    S = Shell(spec, rig)
    H, s, W = spec['helmet'], S.s, S.world
    k = rig.T['paintSaturation']
    base, panel, trim = grade(H['base'], k), grade(H['panel'], k), grade(H['trim'], k)
    gloss, met = (0.55, 0.0) if H['matte'] else (0.2, H['metallic'])
    parts = []

    def shell(u, v):
        th = wrap(u * TAU)  # seam at the front, mostly behind the visor
        return W(S.at(th, S.y_at(th, v), 0, raw=False))

    def paint_shell(T):
        th = wrap(T.u * TAU)
        yr = S.y_at(th, T.v)
        p = S.base(th, yr)
        aa = np.abs(th)
        lx, y, z = np.abs(p[:, 0]) / s, yr / s / S.ky, p[:, 2] / s
        arc = aa * 0.15
        T.base(base, gloss, met)
        pat = H['pattern']
        if pat == 'waterline':
            # measured along the shell's length so the stripe runs straight
            wy = -0.106 + 0.045 * sm(-0.13, 0.04, z)
            T.put(panel, T.fill(np.abs(y - wy) - 0.0055))
            T.put(trim, T.fill(y - (wy - 0.012)))
            T.put(trim, T.fill(np.maximum(arc - (0.007 + np.maximum(0, -0.062 - y) * 0.3), y + 0.062)) * (aa < 0.4))
            T.put(panel, T.line(y - (wy + 0.012), 0.0022))
            # twin crown stripes tapering to a point at both ends
            sweep = lx - (0.035 + (z + 0.1) * 0.22)
            taper = sm(-0.13, -0.03, z) * np.where(z > 0, sm(0.06, 0.11, y), 1)
            T.put(panel, T.fill(np.abs(sweep) - 0.012 * taper + 0.0005))
            T.put(trim, T.fill(np.abs(sweep - 0.022) - 0.0022 * sm(-0.1, -0.04, z) * np.where(z > 0, sm(0.075, 0.115, y), 1) + 0.0003))
        elif pat == 'centreStripe':
            T.put(panel, T.fill(lx - 0.025)); T.put(trim, T.line(lx - 0.033, 0.005))
        elif pat == 'pinstripes':
            T.put(panel, T.fill(lx - 0.017)); T.put(panel, T.line(lx - 0.027, 0.005)); T.put(trim, T.line(lx - 0.038, 0.0045))
            T.put(panel, T.fill(np.abs(y + 0.098) - 0.006)); T.put(trim, T.line(y + 0.086, 0.004))
            T.put(panel, T.fill(np.abs(y) - 0.006 * sm(1.6, 2.1, aa)) * sm(1.6, 1.75, aa))
        elif pat == 'swoosh':
            c, w = -0.1 + (z + 0.16) * 0.55, 0.012 + 0.03 * sm(-0.05, 0.15, z)
            T.put(panel, T.fill(np.abs(y - c) - w)); T.put(trim, T.line(y - c - w - 0.01, 0.006))
            T.put(panel, T.fill(lx - 0.012) * sm(0.05, 0.06, y))
        elif pat == 'chevron':
            for i in range(3):
                c = z + 0.05 - i * 0.05 - np.abs(y - 0.03) * 0.9
                T.put(trim if i == 1 else panel, T.fill(np.maximum(np.maximum(np.abs(c) - 0.013, -0.075 - y), 0.035 - lx)))
            T.put(panel, T.fill(np.maximum(np.abs(y + 0.07 - lx * 0.35) * 0.94 - 0.01, lx - 0.11)) * (z > 0.06))
        elif pat == 'twoTone':
            c = y + 0.03 - z * 0.5
            T.put(panel, T.fill(c)); T.put(trim, T.line(c - 0.008, 0.007))
        # number plate on the rear
        rx = p[:, 0] / s
        rear = aa > 2.2
        if spec['number']:
            T.put(panel, T.fill(box(rx, y + 0.01, 0.036, 0.024, 0.007)) * rear, gloss, 0.05)
            T.put(BLACK if lum(panel) > 0.5 else (0.84, 0.84, 0.82), text(str(spec['number']), rx, y + 0.01, 0.03, 0.06, 'heavy', 0.15) * rear, gloss, 0)
        if H['spoiler'] != 'wing' and spec['label']:
            T.put(BLACK if lum(base) > 0.55 else (0.84, 0.84, 0.82), text(spec['label'], rx, y - 0.04, 0.014, 0.1) * rear)
        # intakes with slats
        vd, rib = S.vents(th, p)
        m = T.fill(vd)
        slat = sm(0.25, 0.45, np.abs(rib % 1 - 0.5))
        T.put(mix(BLACK, np.array([0.22, 0.22, 0.23]), (slat * 0.7)[:, None]), m, 0.65, 0)
        T.h += -0.004 * sm(0.006, -0.001, vd) + slat * m * 0.0015
        T.ao *= (1 - 0.6 * m) * (1 - 0.25 * sm(0.008, 0, vd) * (1 - m))
        T.put(BLACK, T.line(vd - 0.002, 0.003), 0.6, 0)
        # gasket and lower trim
        pd = S.port_d(aa, yr) / s
        T.put(BLACK, T.fill(pd - 0.007), 0.6, 0)
        T.h += 0.002 * sm(0.009, 0.004, pd) - 0.004 * sm(0, -0.006, pd)
        rim = (yr - S.rim(th)) / s
        T.put(BLACK, T.fill(rim - 0.012), 0.6, 0)
        _, _, r = T.scans['scuff'].at(th * 0.15, y, 1.5)
        T.r += np.clip(r, -1, 3) * 0.006
        T.put((0.3, 0.3, 0.3), sm(1.8, 2.8, r) * sm(0.06, 0.015, rim) * (0.3 + 0.6 * H['scuffs']), 0.6, 0)

    parts.append(Grid('shell', shell, 112, 64, (0.95 * s, 0.36 * s), paint_shell, 'head', wrap=True, cls='paint', density=1.7, ao=0.3))

    # ---- visor ----
    VE, PY = 1.62, -0.004 * s

    def span(a):
        aa = np.abs(a)
        top, bot = S.port(np.minimum(aa, 1.1))
        kk = sm(0.85, 1.45, aa)
        top, bot = mix(top + 0.016 * s, PY + 0.018 * s, kk), mix(bot - 0.008 * s, PY - 0.018 * s, kk)
        cap = sm(VE - 0.14, VE, aa)
        mid, half = (top + bot) / 2, (top - bot) / 2 * np.sqrt(np.maximum(0.02, 1 - cap * cap))
        return mid - half, mid + half

    def visor(u, v):
        a = (u * 2 - 1) * VE
        b, t = span(a)
        bulge = (0.01 if S.retro else 0.004) * s * np.sin(v * np.pi) * sm(1.4, 0.6, np.abs(a))
        edge = sm(0, 0.05, np.minimum(v, 1 - v))
        return W(S.at(a, mix(b, t, v), mix(-0.002, 0.0065, edge) * s + bulge))

    vc = np.array(H['visor'])

    def paint_visor(T):
        a = (T.u * 2 - 1) * VE
        aa = np.abs(a)
        edge = sm(0.9, 1.6, aa)
        c = mix(vc * mix(1.1, 0.62, sm(0, 1, T.v))[:, None], np.array([0.08, 0.09, 0.1]), (edge * 0.8)[:, None])
        T.base(c, 0.05, mix(0.4, 1, H['mirror']) * (1 - edge * 0.5))
        _, _, r = T.scans['scuff'].at(T.x, T.y, 1.2)
        T.r += np.clip(r, 0, 3) * 0.004
        T.put(BLACK, sm(0.06, 0.02, np.minimum(T.v, 1 - T.v)) * 0.7, 0.2, 0.3)
        # faint outline of the cheek and brow padding behind the coating
        pd = S.port_d(aa, mix(*span(a), T.v)) / s
        pad = sm(-0.016, -0.004, pd) * (1 - edge)
        T.shade(1 - 0.3 * pad)
        T.r += 0.04 * pad
        if H['brow']:
            band = T.fill((0.8 - T.v) * 0.12 + sm(0.75, 0.95, aa) * 0.03) * (aa < 0.95)
            T.put(panel, band, 0.3, 0.1)
            T.put(BLACK if lum(panel) > 0.5 else (0.85, 0.85, 0.85), text(spec['sponsor'], -a / VE * 0.17, (T.v - 0.895) * 0.12, 0.015, 0.2, 'heavy', 0.15) * band)
        T.put((0.1, 0.1, 0.11), T.fill((1.36 - aa) * 0.14 - (T.v - 0.5) * 0.01), 0.35, 0.2)
    parts.append(Grid('visor', visor, 56, 14, (0.5, 0.13), paint_visor, 'head', flip=True, cls='visor', density=1.4, ao=0.0))

    def flat(c, r, m=0.0, role=None):
        def f(T):
            T.base(c, r, m)
            if role:
                T.scan(role, scale=0.5, col=0.06, hgt=0.00015, rgh=0.05)
        return f

    def fitting(name, a, y, rx, ry, h, paint, off=0.0, cls='rubber', n=16, lods=(0, 1, 2)):
        c, nn = S.at(a, y, off * s), S.normal(a, y)
        e1 = norm(S.base(a + 0.05, y) - S.base(a, y))
        e2 = norm(np.cross(nn, e1))
        e1 = np.cross(e2, nn)

        def f(u, v):
            an = u * TAU
            rr = np.interp(v, [0, 0.5, 0.75, 1], [1, 1, 0.85, 0])
            hh = np.interp(v, [0, 0.5, 0.75, 1], [-0.6, 0.6, 1, 1.15])
            return W(c + e1 * (np.cos(an) * rx * s * rr)[..., None] + e2 * (np.sin(an) * ry * s * rr)[..., None] + nn * (h * s * hh)[..., None])
        parts.append(Grid(name, f, n, 4, (0.12, 0.04), paint, 'head', wrap=True, cls=cls, mirror=a != 0, lods=lods, density=0.6, ao=0.3))
    plastic, metal = flat((0.11, 0.115, 0.12), 0.4, 0.1), flat((0.62, 0.63, 0.65), 0.3, 1)
    if H['pods']:
        fitting('pod', 1.56, PY - 0.012 * s, 0.046, 0.046, 0.02, flat(base, gloss, met), -0.004, 'paint', 24)
        fitting('podcap', 1.56, PY - 0.012 * s, 0.024, 0.024, 0.01, flat(trim, 0.3, 0.8), 0.016, 'metal')
    else:
        fitting('pivot', 1.5, PY, 0.024, 0.021, 0.005, plastic)
        fitting('pivotcap', 1.5, PY, 0.01, 0.01, 0.004, metal, 0.006, 'metal', 12, (0, 1))
        if not S.retro:
            fitting('latch', 1.3, -0.012 * s, 0.011, 0.005, 0.005, flat(panel, 0.35, 0.1), 0.006, 'paint', 10, (0, 1))
    if not S.retro:
        fitting('post', 0.85, -0.015 * s, 0.004, 0.004, 0.005, metal, 0.009, 'metal', 8, (0, 1))
        fitting('tab', 0, float(S.port(0.0)[1]) - 0.008 * s, 0.012, 0.006, 0.008, plastic, 0.004, n=8, lods=(0, 1))
        fitting('anchor', 2.2, -0.045 * s, 0.011, 0.011, 0.005, metal, 0.002, 'metal', 12, (0, 1))

    if H['vents'] > 0 and not S.retro:
        def scoop(u, v):
            a = 0.62 + (u - 0.5) * 0.26
            y = mix(0.088, 0.125, v) * s * S.ky
            hh = np.where(v < 0.12, v / 0.12, pw(1 - (v - 0.12) / 0.88, 1.2))
            return W(S.at(a, y, (hh * pw(np.sin(np.pi * u), 0.6) * 0.006 - 0.001) * s, raw=False))

        def paint_scoop(T):
            T.base(base, gloss, met)
            T.put(BLACK, T.fill(T.v - 0.13), 0.7, 0)
        parts.append(Grid('scoop', scoop, 8, 8, (0.03, 0.05), paint_scoop, 'head', flip=True, mirror=True, cls='paint', lods=(0, 1), ao=0.3))

    # ---- spoiler ----
    spc = grade(H['spoilerColor'], k)
    scls = 'carbon' if H['carbonSpoiler'] else 'paint'

    def sp_base(T):
        if H['carbonSpoiler']:
            c, h, r = T.scans['carbon'].at(T.x, T.y, 1.2)
            # 2x2 twill, drawn large enough to survive the atlas
            q = np.stack([T.x + T.y, T.x - T.y], 1) / 0.006
            cell = np.floor(q)
            warp = ((cell[:, 0] + cell[:, 1]) % 4) < 2
            tow = np.sin(np.pi * np.where(warp, q[:, 0] % 1, q[:, 1] % 1))
            T.base((0.15, 0.15, 0.16), 0.3, 0.35)
            T.shade(np.where(warp, 1.5, 0.7) * (0.75 + 0.35 * tow) * (1 + 0.1 * np.clip(c, -2, 2)))
            T.r += np.where(warp, -0.06, 0.06) + 0.03 * np.clip(r, -2, 2)
            T.h += 0.00015 * tow + 0.00005 * h
        else:
            T.base(spc, 0.3, 0.1)
    sp = H['spoiler']
    if sp == 'wing':
        # compact aero spoiler grown out of the shell and kept inside its width
        def spoiler(u, v):
            w = u * 2 - 1
            th = wrap(np.pi + w * 1.0)
            taper = 1 - sm(0.3, 0.98, np.abs(w))
            yb = (0.078 - 0.012 * np.abs(w) ** 2) * s
            root_t, root_b = S.at(th, yb + 0.032 * s, -0.004), S.at(th, yb - 0.018 * s, -0.004)
            mid = S.at(th, yb)
            tip = mid.copy()
            tip[..., 0] = mid[..., 0] * (1 + 0.06 * taper)
            tip[..., 2] = mix(mid[..., 2], S.B * 0.82 + 0.05 * s - 0.02 * s * w ** 2, taper)
            tip[..., 1] = yb + 0.012 * s * taper
            tip = mix(tip, S.at(th, yb, -0.006), sm(0.7, 0.98, np.abs(w))[..., None])
            kk = np.where(v < 0.5, v * 2, (1 - v) * 2)[..., None]
            top = (v < 0.5)[..., None]
            edge = tip + np.where(top, V(0, 0.003, 0), V(0, -0.003, 0)) * s * taper[..., None]
            q = mix(np.where(top, root_t, root_b), edge, kk)
            q[..., 1] += np.where(v < 0.5, 0.006, 0.004) * s * np.sin(kk[..., 0] * np.pi) * taper
            return W(q)

        def paint_sp(T):
            sp_base(T)
            ends = np.abs(T.u * 2 - 1)
            # the shell's paint flows onto the root and the ends
            T.put(base, T.fill(np.minimum(T.v - 0.1, (0.86 - ends) * 0.5)), gloss, met)
            T.put(panel, T.line(T.v - 0.5, 0.08 * sm(0.85, 0.6, ends) + 1e-4) * (ends < 0.85), 0.3, 0.0)
            # exhaust slot under the lip
            T.put(BLACK, T.fill(box((T.u - 0.5) * 0.3, (T.v - 0.75) * 0.1, 0.07, 0.006, 0.004)), 0.7, 0)
        parts.append(Grid('spoiler', spoiler, 32, 12, (0.3, 0.1), paint_sp, 'head', flip=False, cls=scls, density=1.2, ao=0.3))
    elif sp in ('lip', 'split'):
        split = sp == 'split'

        def lip(u, v):
            a = mix(1.6, 2.9, u) if split else mix(1.75, TAU - 1.75, u)
            ext = 0.035 * s * pw(np.sin(np.pi * u), 0.7) * (sm(1.6, 2.8, a) * 1.3 if split else 1)
            up, tip, dn = S.at(a, 0.105 * s * S.ky, -0.002), S.at(a, 0.07 * s * S.ky), S.at(a, 0.01 * s, -0.004)
            rad = norm(tip * V(1, 0, 1))
            tip = tip + rad * ext[..., None] + V(0, 0.45, 0) * ext[..., None]
            kk = (np.where(v < 0.5, v, v - 0.5) * 2)[..., None]
            under = mix(tip, dn, kk) - rad * (0.006 * s * np.sin((v - 0.5) * TAU))[..., None]
            return W(np.where((v < 0.5)[..., None], mix(up, tip, kk), under))

        def paint_lip(T):
            sp_base(T)
            T.put(panel if H['carbonSpoiler'] else trim, T.fill(np.abs(T.v - 0.5) * 0.1 - 0.016))
        parts.append(Grid('spoiler', lip, 28, 8, (0.3, 0.08), paint_lip, 'head', flip=False, mirror=split, cls=scls, density=1.1, ao=0.3))

    # ---- rim trim, liner and neck curtain ----
    def trimring(u, v):
        th = (u - 0.5) * TAU
        a = v * TAU
        return W(S.at(th, S.rim(th) + 0.004 * s + np.sin(a) * 0.009 * s, -0.003 * s + np.cos(a) * 0.008 * s))
    parts.append(Grid('rimtrim', trimring, 64, 8, (0.8, 0.05), flat((0.08, 0.08, 0.085), 0.6, 0, 'rubber'), 'head', wrap=True, flip=True, cls='rubber', density=0.5, lods=(0, 1, 2)))

    def liner(u, v):
        th = (u - 0.5) * TAU
        o = S.at(th, S.rim(th) + 0.015 * s, -0.012 * s)
        inner = np.stack([np.sin(th) * 0.05, -0.1 * s + 0 * th, 0.015 - np.cos(th) * 0.055], -1)
        q = mix(o, inner, sm(0, 1, v)[..., None])
        q[..., 1] -= 0.012 * np.sin(v * np.pi)
        return W(q)
    parts.append(Grid('liner', liner, 32, 4, (0.7, 0.08), flat((0.12, 0.12, 0.13), 0.95, 0, 'stretch'), 'head', wrap=True, flip=False, density=0.3))

    def curtain(u, v):
        th = (u - 0.5) * TAU
        o = S.at(th, S.rim(th) + 0.02 * s, -0.02 * s)
        kk = 0.2 + 0.5 * v + 0.1 * np.sin(v * np.pi)
        return W(np.stack([mix(o[..., 0], np.sin(th) * 0.074, kk), o[..., 1] - 0.05 * v * s * (0.6 + 0.4 * sm(1, 0, np.cos(th))),
                           mix(o[..., 2], 0.02 - np.cos(th) * 0.078, kk)], -1))
    parts.append(Grid('curtain', curtain, 32, 5, (0.6, 0.05), flat((0.12, 0.12, 0.13), 0.95, 0, 'stretch'), 'head', wrap=True, flip=False, density=0.4, lods=(0, 1, 2)))
    return S, parts
