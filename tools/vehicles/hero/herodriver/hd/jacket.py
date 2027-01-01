"""Layered outfit: a cropped leather jacket modelled as its own thick shell over the suit,
with a lined hem, open fronts, a popped collar, modelled zips and raised gear.
Main folds, seams, piping, quilting and pads are sculpted into the mesh.
Enabled per driver with tune.layered; drivers without it build exactly as before."""
import copy
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from .core import *
from .folds import Folds, Garment
from .gear import suit_skin, ribbon, drape
from .mesh import CLS, Grid, rbox
from .suit import suit_painter, sub, merge
from .tex import Texels, grade, lum, text, box

TAU = 2 * np.pi
HEM, PIVOT = 0.575, 0.66
HINGES = [('clothHemA', 0.7), ('clothHemB', 1.75), ('clothHemC', np.pi), ('clothHemD', -1.75), ('clothHemE', -0.7)]
WALL = 0.008
CLS.setdefault('hide', (0.0, 0.12, 0.0, 0.06))
BAND = HEM + 0.026  # top of the waistband
POCKETS = ((0.738, 0.03, -1), (0.63, 0.028, 0))


def opening(yy):
    """Half width of the open front in metres."""
    return mix(0.0035, 0.082, sm(0.668, 0.835, yy))


def slab(surf, thick, wrap=False, rim=0.08):
    """Give an open sheet real thickness. surf(u, v) -> (points, normals).
    The returned surface runs up the outside, over a rounded edge and back down the inside."""
    def f(u, v):
        # v: 0..0.45 outside, 0.45..0.55 edge, 0.55..1 inside
        k = np.where(v < 0.5, sat(v / 0.45), sat((1 - v) / 0.45))
        e = sat((v - 0.45) / 0.1) * np.pi
        p, n = surf(u, k)
        p2, _ = surf(u, np.minimum(k, 0.98))
        p3, _ = surf(u, np.minimum(k, 0.98) + 0.02)
        t = norm(p3 - p2)
        h = thick(u, k) if callable(thick) else thick + 0 * u
        if not wrap:
            h = h * (0.15 + 0.85 * sm(0, rim * 0.3, np.minimum(u, 1 - u)))
        return p + n * (np.cos(e) * h / 2)[..., None] + t * (np.sin(e) * h / 2)[..., None]
    return f


def overlay(part, u0, u1, v0, v1, lift, name, paint, nu=12, nv=8, size=(0.1, 0.05), shape=None, **kw):
    """A raised panel cut from the surface of another grid part, with bevelled sides."""
    def at(u, v):
        if shape:
            u, v = shape(u, v)
        return mix(u0, u1, u), mix(v0, v1, v)

    def f(u, v):
        a, b = at(u, v)
        e = 0.004
        p = part.surf(a, b)
        n = norm(np.cross(part.surf(a + e, b) - part.surf(a - e, b), part.surf(a, b + e) - part.surf(a, b - e))) * (-1 if part.flip else 1)
        edge = np.minimum(v, 1 - v) if kw.get('wrap') else np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
        return p + n * (lift * (sm(0.0, 0.22, edge) * 1.5 - 0.5))[..., None]

    def skin(S, u, v, p):
        a, b = at(u, v)
        if isinstance(part.skin, str):
            S.add(part.skin, 1)
        else:
            part.skin(S, a, b, p)
    opts = dict(cls=part.cls, mirror=part.mirror, lods=(0, 1), density=0.8)
    opts.update(kw)
    return Grid(name, f, nu, nv, size, paint, skin, flip=part.flip, **opts)


class Creases(Folds):
    """Thinner, sharper and less regular main folds."""

    def __init__(self, seed, period, scale, width):
        super().__init__(seed, period, scale, width, main=True)
        self.sharp = True

    def group(self, c, direction, count, spacing, length_, w, amp, spread=0.25, jitter=0.3, bow=0.0, fan=0.0, flip=None):
        super().group(c, direction, count, spacing, length_, w, amp, spread + 0.25, jitter + 0.35, bow, fan, flip)


def garment(seed, period, amp, wid):
    G = Garment(seed, period, amp, wid)
    G.main = Creases(seed, period, amp, wid)
    return G


def keep(v, f, m):
    f = f[m]
    used, inv = np.unique(f, return_inverse=True)
    return v[used], inv.reshape(-1, 3)


def pick(c, m):
    return {k: (pick(v, m) if isinstance(v, dict) else v[m]) for k, v in c.items()}


def pocket(F, py, ln, side):
    """Distance to a zip pocket's welt and to its slot."""
    e = F['edge'] - 0.068
    q = F['yy'] - py + e * 0.2
    m = F['front'] & ((F['x'] < 0) if side else True)
    return np.where(m, box(e, q, ln + 0.006, 0.008, 0.004), 1.0), np.where(m, box(e, q, ln, 0.003, 0.002), 1.0)


def pipe(T, d, c, w=0.006, h=0.0022):
    """Corded piping standing proud of the leather."""
    T.put(c, T.line(d, w), 0.42)
    T.h += 0.0012 * gauss(d, w * 0.45)
    T.rel = T.rel + h * gauss(d, 0.0055)
    g = gauss(np.abs(d) - w * 0.5 - 0.002, 0.0025)
    T.ao *= 1 - 0.3 * g
    T.shade(1 - 0.12 * g)


def quilt(T, d, along, c, thread, pitch=0.02, thick=0.0025):
    """Channel-quilted padding."""
    k = T.pad(d, along, c, thread, 0.5, thick)
    q = np.abs((along / pitch) % 1 - 0.5) * 2
    inner = sm(-0.004, -0.012, d)
    T.rel = T.rel + 0.0012 * (np.sqrt(np.maximum(0, 1 - q * q)) - 0.6) * inner
    g = sm(0.75, 1.0, q) * inner
    T.h += (np.sqrt(np.maximum(0, 1 - q * q)) - 0.6) * 0.0015 * inner
    T.ao *= 1 - 0.25 * g
    T.shade(1 - 0.1 * g)
    T.stitch((1 - q) * pitch / 2, T.p[:, 0] + T.p[:, 2] + T.p[:, 1], thread, 0.0, 0.5 * inner)
    return k


class Jacket:
    def __init__(self, spec, rig, body, folds, scans):
        self.spec, self.rig, self.b, self.folds, self.scans = spec, rig, body, folds, scans
        S = spec['suit']
        G = lambda c: grade(c, rig.T['saturation'])
        self.col, self.trim, self.base, self.dark = G(S['jacket']) * np.array([0.98, 0.96, 0.92]), G(S['jacketTrim']), G(S['base']), G(S['dark'])
        self.hw, self.prt = np.clip(np.array(S['hardware']), 0.05, 0.86), G(S['print'])
        self.thread = mix(self.col, self.trim, 0.6)
        self.D = rig.T['drop']
        self.cuff = body.arm_se - 0.03
        self.share = [0.38, 0.42, 0.5, 0.6]
        self.slack = [0, 150, 100, 80]
        self.tabs = []
        inner = copy.deepcopy(spec)
        inner['suit']['jacket'] = None
        inner['label'], inner['number'], inner['sponsor'] = '', 0, ''
        # leather bridges the deepest hollows of the back
        rig.T['anatomy'] *= 0.75
        self.inner = suit_painter(inner, rig, body, folds, lambda p: np.full(len(p), 0.1))
        self.make_folds(int(spec['number']) + 3)
        self.refine(folds)
        rig.names = list(rig.names)
        rig.extras, rig.bone_opts = list(rig.extras), dict(rig.bone_opts)
        for name, a in HINGES:
            pos = self.on(a, PIVOT - self.D)
            rig.idx[name] = len(rig.names)
            rig.names.append(name)
            rig.extras.append({'name': name, 'parent': 'chest', 'pos': [round(float(c), 5) for c in pos]})
            rig.bone_opts[name] = {'dir': [0, -1, 0.1], 'stiffness': 1.2, 'damping': 1.3, 'wind': 0.5, 'maxAngle': 0.1}

    # ---------- shape ----------
    def on(self, a, y):
        zc = self.b.tprof(np.array([y]))[0, 0]
        return project(self.b.sdf, np.array([[np.sin(a) * 0.15, y, zc - np.cos(a) * 0.12]]), 0, 8)[0]

    def frame(self, p):
        """Design coordinates on the torso."""
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        zc = self.b.tprof(y)[:, 0]
        th = np.arctan2(x, -(z - zc))
        yy = y + self.D
        front = np.cos(th) >= 0
        arc = np.abs(np.where(front, th, wrap(th - np.pi))) * 0.14
        edge = np.abs(x) - opening(yy)
        return dict(x=x, yy=yy, th=th, front=front, arc=arc, edge=edge, dz=z - zc)

    def torso_field(self, q):
        b = self.b
        t = b.torso(q)
        # the hem hangs away from the waist
        top = 0.68 - self.D
        low = q[:, 1] < top
        if low.any():
            r = q[low].copy()
            r[:, 1] = mix(r[:, 1], np.full(len(r), top), 0.5 * sm(top, top - 0.12, r[:, 1]))
            t[low] = np.minimum(t[low], b.torso(r))
        # leather spans the hollows behind the lettering
        x, y, z = q[:, 0], q[:, 1], q[:, 2]
        dz = z - b.tprof(y)[:, 0]
        span = sm(0.13, 0.07, x) * sm(0.8, 0.75, y + self.D) * sm(0.0, 0.06, dz)
        yb = mix(y, np.full(len(y), top), 0.5 * sm(top, top - 0.12, y))
        return t + (b.back(x, yb) - 0.002) * 0.85 * span

    def fields(self, p):
        b = self.b
        q = p.copy()
        q[:, 0] = np.abs(q[:, 0])
        t = self.torso_field(q)
        a = np.full(len(p), 1.0)
        m = q[:, 0] > 0.07
        s, ang = np.zeros(len(p)), np.zeros(len(p))
        if m.any():
            a[m] = b.armf(q[m])
            s[m], ang[m], _ = b.arm.project(q[m])
        return t, a, s, ang

    def outer(self, p, parts=False):
        b = self.b
        t, a, s, ang = self.fields(p)
        F = self.frame(p)
        yy = F['yy']
        D = self.D
        y = p[:, 1]
        # leather blouses over a snug waistband
        loose = 0.011 + 0.005 * sm(PIVOT + 0.06, BAND + 0.02, yy) + 0.003 * gauss(yy - BAND - 0.02, 0.025) - 0.003 * sm(BAND + 0.01, BAND - 0.01, yy)
        loose = loose * (1 - 0.45 * sm(0.79, 0.83, yy))
        # turned-back fronts
        loose = loose + 0.006 * gauss(F['edge'] - 0.01, 0.014) * sm(0.67, 0.76, yy) * F['front']
        dt = t - loose
        u2 = (s - b.arm_sj) / (b.arm_se - b.arm_sj)
        # slimmer than the suit's own ease, gathering above the knit cuff
        da = a - (-0.003 + 0.012 * sm(0.4, 0.85, u2) + 0.003 * sm(self.cuff - 0.03, self.cuff - 0.01, s))
        k = 0.01 + 0.045 * sm(0.70 - D, 0.78 - D, y)
        h = np.maximum(k - np.abs(dt - da), 0) / k
        d = np.minimum(dt, da) - h * h * k * 0.25
        arm = sm(0.008, -0.008, da - dt)
        return (d, F, s, ang, arm, dt, da) if parts else d

    def cut(self, F, s, arm):
        """Positive outside the garment's pattern pieces."""
        hem = HEM - F['yy']
        gap = np.minimum(-F['edge'], -F['dz'] - 0.03)
        neck = F['yy'] - 0.84
        ct = np.maximum(np.maximum(hem, gap), neck)
        ca = s - self.cuff
        return mix(ct, ca, sm(0.3, 0.7, arm))

    def sdf(self, p):
        d, F, s, ang, arm, dt, da = self.outer(p, True)
        c = self.cut(F, s, arm)
        sh = smax(d, c, 0.004)
        # a hollow shell, so every free edge shows its thickness and lining
        return smax(sh, -(d + WALL), 0.002)

    def coords(self, p):
        c = self.b.coords(p)
        d, F, s, ang, arm, dt, da = self.outer(p, True)
        c['F'] = np.stack([dt, da, np.full(len(p), 1.0)], 1)
        w = np.exp(-(c['F'] - c['F'].min(1, keepdims=True)) / 0.008)
        c['w'] = w / w.sum(1, keepdims=True)
        c['J'], c['depth'], c['cut'] = F, -d, self.cut(F, s, arm * sm(0.04, 0.02, da))
        return c

    # ---------- folds ----------
    def refine(self, folds):
        """Sharpen and thin the suit's folds and drop the ripples under the thighs."""
        r = np.random.default_rng(11)
        for G in folds.legs + [folds.torso]:
            F = G.main
            F.sharp = True
            keep_ = []
            for a, t, n, L, w, amp, bow, flip, ph, sk in F.items:
                c = a + t * L / 2
                if G is not folds.torso and abs(wrap(c[0] / F.period * TAU)) > 1.9:
                    if r.random() < 0.45:
                        continue
                    amp *= 0.6
                g = r.normal(0, 0.18)
                t = np.array([t[0] * np.cos(g) - t[1] * np.sin(g), t[0] * np.sin(g) + t[1] * np.cos(g)])
                n = np.array([-t[1], t[0]])
                c = c + r.normal(0, 0.012, 2)
                L = L * r.uniform(0.75, 1.2)
                keep_.append((c - t * L / 2, t, n, L, w * 0.8, amp * r.uniform(0.85, 1.25), bow, flip, ph, sk))
            F.items = keep_

    def make_folds(self, seed):
        b = self.b
        A = self.rig.T['folds']
        self.arms = []
        for side in (0, 1):
            G = garment(seed * 7 + side, 0.27, A, 0.85)
            F, f = G.main, G.fine
            C, s0, sj, se, o = 0.27, b.arm_s0, b.arm_sj, self.cuff, b.arm_out
            # heavy rolls inside the elbow, wrapping round the sleeve
            F.group((C / 2, sj - 0.005), (1, 0.1), 3, 0.045, 0.2, 0.0095, 0.012, spread=0.2, jitter=0.35, fan=0.55, bow=0.01)
            f.group((C / 2, sj), (1, 0.1), 6, 0.018, 0.14, 0.0022, 0.0022, spread=0.25, fan=0.5, bow=0.006)
            for k in (-1, 1):
                F.pull((C / 2 + k * 0.04, sj - 0.012), np.arctan2(-0.75, k), 0.13, 0.009, 0.009)
                F.pull((C / 2 + k * 0.045, sj + 0.015), np.arctan2(0.7, k), 0.12, 0.0085, 0.008)
            # drag from the armpit
            F.pull((C / 2 - o * 0.01, s0 + 0.06), np.arctan2(0.9, -o), 0.17, 0.01, 0.009, 2, 0.045)
            F.pull((C / 2 + o * 0.01, s0 + 0.08), np.arctan2(0.8, o), 0.15, 0.01, 0.008)
            F.group((o * 0.02, mix(s0, sj, 0.72)), (1, -0.6 * o), 1, 0.045, 0.14, 0.009, 0.0075, spread=0.2, jitter=0.5)
            # forearm twist and stacking above the cuff
            F.group((o * 0.04, mix(sj, se, 0.5)), (1, 0.7 * o), 1, 0.042, 0.14, 0.0085, 0.0075, spread=0.2, jitter=0.5)
            for k in range(2):
                F.group((k * C / 2 + 0.05 * side, se - 0.05), (1, 0.2 * (2 * k - 1)), 2, 0.036, 0.16, 0.008, 0.006, spread=0.4, jitter=0.6, flip=1)
            F.companions(f, 1.2)
            self.arms.append(G)
        G = self.torso = garment(seed * 7 + 5, 0.9, A * 0.85, 0.95)
        F, f, C = G.main, G.fine, 0.9
        r = F.r
        for k in (-1, 1):
            pit = k * C / 4
            # tension fans from each armpit
            for i in range(2):
                a = 0.2 + i * 0.4 + r.normal(0, 0.05)
                F.pull((pit - k * 0.04, 0.72 - i * 0.035), np.arctan2(-np.sin(a) + 0.1, -k * np.cos(a)), 0.15, 0.01, 0.009)
                a = 0.6 - i * 0.55 + r.normal(0, 0.05)
                F.pull((pit + k * 0.04, 0.72 - i * 0.04), np.arctan2(np.sin(a), k * np.cos(a)), 0.14, 0.012, 0.009)
            F.group((pit, 0.65), (1, 0.35 * k), 2, 0.045, 0.17, 0.01, 0.009, spread=0.2, jitter=0.4, flip=1)
            f.group((pit, 0.65), (1, 0.35 * k), 5, 0.02, 0.12, 0.0022, 0.002, spread=0.25, jitter=0.5)
            # blousing above the waistband
            for j in range(6):
                x = k * (0.05 + j * 0.07) + r.normal(0, 0.012)
                F.add((x, BAND - 0.005), (x + r.normal(0, 0.02), BAND + 0.07 + r.uniform(0, 0.04)), 0.011, 0.008 * r.uniform(0.7, 1.2), sk=0.6)
        F.group((0.0, 0.625), (1, 0.05), 2, 0.04, 0.24, 0.01, 0.008, spread=0.2, jitter=0.5)
        F.companions(f, 1.0)

    def fold(self, c, layer='main'):
        b, w, F = self.b, c['w'], c['J']
        out = np.zeros(len(w))
        for i, side in enumerate((-1, 1)):
            m = (c['side'] == side) & (w[:, 1] > 0.02)
            if m.any():
                s = c['sa'][m]
                out[m] += w[m, 1] * sm(b.arm_s0 + 0.03, b.arm_s0 + 0.1, s) * sm(self.cuff - 0.005, self.cuff - 0.035, s) * getattr(self.arms[i], layer).eval(c['aa'][m] / TAU * 0.27, s)
        m = w[:, 0] > 0.02
        if m.any():
            yy, fr = F['yy'][m], F['front'][m]
            fade = sm(0.8, 0.74, yy) * sm(BAND - 0.012, BAND + 0.015, yy) * np.where(fr, sm(0.012, 0.045, F['edge'][m]), 1.0)
            # calm under the lettering on the back
            calm = (~fr) * sm(0.14, 0.09, np.abs(F['x'][m])) * sm(0.6, 0.63, yy)
            fade = fade * (1 - calm)
            out[m] += w[m, 0] * fade * getattr(self.torso, layer).eval(F['th'][m] / TAU * 0.9, yy)
        if layer != 'main':
            return np.clip(out, -0.004, 0.004)
        gap = np.abs(c['F'][:, 0] - c['F'][:, 1])
        return 0.014 * np.tanh(out / 0.014) * mix(0.25, 1.0, sm(0.0, 0.03, gap))

    def tab_edge(self, p):
        out = np.full(len(p), 0.1)
        for tr, hw in self.tabs:
            d, _ = tr.query(p, distance_upper_bound=0.13)
            out = np.minimum(out, d - hw)
        return out

    # ---------- skin ----------
    def swing(self, W, p, k):
        loose = sm(PIVOT + 0.01, HEM + 0.01, p[:, 1] + self.D) * 0.8 * k
        th = self.frame(p)['th']
        K = np.stack([np.maximum(0, 1 - np.abs(wrap(th - h)) / 1.4) for _, h in HINGES], 1)
        K /= K.sum(1, keepdims=True)
        W = W * (1 - loose)[:, None]
        for i, (n, _) in enumerate(HINGES):
            W[:, self.rig.idx[n]] += K[:, i] * loose
        return W

    def skin(self, c):
        return self.swing(suit_skin(self.b, c), c['p'], c['w'][:, 0])

    def skin_part(self, S, u, v, p):
        S.W = self.skin(self.coords(p))

    # ---------- mesh ----------
    def sculpt(self, v, f, n, g, disp, reduce, target):
        """Displace a dense surface along g, tilt its normals and reduce it."""
        disp = smooth_attr(disp[:, None], f, 2)[:, 0]
        vd = v + g * disp[:, None]
        nd = norm(n + smooth_attr(vertex_normals(vd, f) - vertex_normals(v, f), f, 2))
        used, inv = reduce(vd, f, nd, target)
        return v[used], vd[used], inv.reshape(-1, 3).astype(np.int64), n[used], nd[used]

    def mesh(self, decimate, reduce, target):
        b = self.b
        blank = lambda v, n: Texels(v, n, np.zeros((len(v), 2)), (1, 1), 0.004, self.scans)
        jv, jf = isosurface(self.sdf, [-0.4, 0.45, -0.25], [0.4, 0.9, 0.5], 0.0035)
        # drop lining that can never be seen
        jc = self.coords(jv)
        inside = (jc['depth'] > WALL * 0.8) & ((jc['cut'] < -0.04) | (jc['w'][:, 1] > 0.5))
        jv, jf = keep(jv, jf, ~inside[jf].all(1))
        jv, jf = decimate(jv, jf, len(jf), 3)
        jv = project(self.sdf, jv, 0, 2)
        jn = gradient(self.sdf, jv, 0.0025)
        g = gradient(self.outer, jv, 0.005)
        jc = self.coords(jv)
        T = blank(jv, jn)
        self.regions(T, jc)
        e = self.tab_edge(jv)
        free = sm(0.0, 0.025, e)
        gap = sm(0.0, 0.02, np.abs(jc['F'][:, 0] - jc['F'][:, 1]))
        neck = sm(0.845, 0.81, jc['J']['yy'])
        disp = self.fold(jc) * free * (1 - 0.8 * T.stiff) + np.clip(T.rel, -0.004, 0.01) * free * gap * neck
        disp = disp - 0.005 * sm(0.015, -0.005, e) + 0.003 * gauss(e - 0.022, 0.014)
        jv, jd, jf, jn, jnd = self.sculpt(jv, jf, jn, g, disp, reduce, int(target * 0.6))
        jc = self.coords(jv)

        v, f = isosurface(b.sdf, [-0.4, 0.2, -0.64], [0.4, 0.92, 0.48], 0.004)
        hidden = self.coords(v)['cut'] < -0.04
        v, f = keep(v, f, ~hidden[f].all(1))
        v, f = decimate(v, f, len(f), 4)
        v = project(b.sdf, v, 0, 2)
        n = gradient(b.sdf, v, 0.003)
        c = b.coords(v)
        T = blank(v, n)
        disp = self.inner.relief(T, c)
        t = blank(v, n)
        self.under(t, c)
        # slimmer legs
        disp = disp * (1 - 0.6 * t.stiff) + t.rel - 0.006 * c['w'][:, 2] * sm(b.leg_se, b.leg_se - 0.06, c['sl']) * sm(0.31, 0.36, v[:, 1])
        # the suit stays tucked in under the jacket
        cover = sm(0.035, -0.005, self.coords(v)['cut'])
        disp = disp * (1 - cover) - 0.004 * cover
        v, vd, f, n, nd = self.sculpt(v, f, n, n, disp, reduce, target - len(jf))
        c = b.coords(v)

        self.W = np.vstack([smooth_attr(suit_skin(b, c), f, 8), smooth_attr(self.skin(jc), jf, 8)])
        self.cls = np.vstack([np.tile(CLS['cloth'], (len(v), 1)), np.tile(CLS['hide'], (len(jv), 1))])
        self.nb = len(v)
        return np.vstack([v, jv]), np.vstack([vd, jd]), np.vstack([f, jf + len(v)]), np.vstack([n, jn]), np.vstack([nd, jnd])

    # ---------- paint ----------
    def hide(self, T, x, y):
        T.scan('creased', x, y, 0.7, col=0.02, hgt=0.00006, rgh=0.05)
        T.scan('leather', x, y, 0.6, col=0.015, hgt=0.00007, rgh=0.04)
        n = fbm(T.p * 9, 5.0, 2) - 0.5
        T.shade(1 + 0.1 * n)
        T.r += 0.12 * n

    def paint_torso(self, T, c):
        F = c['J']
        x, yy, arc, e, th = F['x'], F['yy'], F['arc'], F['edge'], F['th']
        fr = F['front'].astype(float)
        bk = 1 - fr
        T.base(self.col, 0.5)
        T.seam((np.pi / 2 - np.abs(th)) * 0.14, yy, self.thread, 0.005, 0.8, 0.0012, 0.004)
        pr = arc - np.where(bk > 0, 0.125, 0.1) - (yy - 0.6) * 0.1
        T.seam(np.maximum(np.abs(pr), yy - 0.76), yy, self.thread, 0.005, 0.8, 0.0012, 0.004)
        st = yy - 0.668 - e * 0.15
        T.panel(np.where(fr > 0, np.abs(st) - 0.012, 1.0), e, self.base, self.thread, 0.45, 0.001, 0.0025)
        pipe(T, np.where(fr > 0, st - 0.022, 1.0), self.trim)
        for py, ln, side in POCKETS:
            welt, slot = pocket(F, py, ln, side)
            T.panel(welt, e + yy, self.col * 0.95, self.thread, 0.5, 0.001, 0.0025)
            T.stiff = np.maximum(T.stiff, sm(0.01, -0.005, welt))
            T.put((0.1, 0.09, 0.09), T.fill(slot), 0.7)
            T.h -= 0.002 * sm(0.004, 0, slot)
            T.rel = T.rel - 0.004 * sm(0.006, -0.002, slot)
            T.put(self.hw, T.fill(slot + 0.0012) * ((e / 0.005) % 1 < 0.5), 0.35, 1)
        yk = np.where(bk > 0, 0.805 - 0.045 * sm(0.03, 0.17, arc) - yy, 1.0)
        T.panel(yk, arc, self.base, self.thread, 0.45, 0.0012, 0.0045)
        T.ao *= 1 - 0.25 * gauss(yk - 0.004, 0.005)
        pipe(T, yk - 0.012, self.trim, 0.007)
        # front yoke seam over the shoulder
        T.seam(np.where(fr > 0, yy - (0.79 - arc * 0.2), 1.0), arc, self.thread, 0.005, 0.9, 0.0014, 0.0045)
        self.hide(T, th * 0.14, yy)
        # large, dark lettering that survives at chase distance
        ink = self.base * np.array([0.5, 0.3, 0.45]) if lum(self.col) > 0.5 else self.prt
        wear = 0.97 + 0.03 * noise(T.p * 250)
        lab = text(self.spec['label'], x, yy - 0.742, 0.046, 0.18, 'heavy', 0.08) * bk
        num = text(str(self.spec['number']), x, yy - 0.66, 0.074, 0.16, 'heavy', 0.1) * bk
        T.put(ink, (lab + num).clip(0, 1) * wear, 0.6)
        T.h += 0.0006 * (lab + num)
        # waistband
        bd = yy - BAND
        k = T.pad(bd, th * 0.14, self.trim, self.thread, 0.5, 0.004)
        T.stitch(bd, th * 0.14, self.thread, -0.02, 0.8)
        T.shade(1 - 0.08 * k * sm(0.0, 0.02, -bd))
        # placket
        pl = np.where(fr > 0, e - 0.018, 1.0)
        T.rel = T.rel + 0.004 * sm(0.004, -0.008, pl)
        T.seam(pl, yy, self.thread, -0.004, 0.9, 0.0014)
        T.put(self.dark, T.fill(e - 0.006) * fr, 0.7)
        T.shade(1 - 0.1 * sm(0.02, 0, e) * fr)

    def paint_arm(self, T, c):
        b = self.b
        s, a = c['sa'], c['aa']
        cm = a / TAU * 0.27
        out = cm * b.arm_out
        r0, j, e = b.arm_s0, b.arm_sj, self.cuff
        T.base(self.col, 0.5)
        T.seam(0.135 - np.abs(cm) - 0.06, s, self.thread, 0.005, 0.8, 0.0012, 0.0035)
        T.seam(s - (r0 + 0.04 + 0.012 * np.cos(a)), cm, self.thread, 0.005, 0.9, 0.0015, 0.005)
        # quilted shoulder cap
        cap = box(out - 0.015, s - (r0 + 0.09), 0.06, 0.03, 0.012)
        quilt(T, cap, s - r0, self.col * 0.95, self.thread, 0.015, 0.002)
        T.panel(np.abs(s - (r0 + 0.15)) - 0.012, cm, self.base, self.thread, 0.45, 0.001, 0.0025)
        pipe(T, s - (r0 + 0.172), self.trim)
        pipe(T, np.maximum(np.abs(out + 0.02), r0 + 0.185 - s), self.trim)
        pad = np.hypot(cm * 0.9, (s - j) * 0.7) - 0.036
        quilt(T, pad, s - j, self.col * 0.92, self.thread, 0.016, 0.0025)
        zd = box(out - 0.03, s - (e - 0.05), 0.0025, 0.03, 0.002)
        T.rel = T.rel + 0.003 * sm(0.006, -0.004, zd - 0.008) - 0.003 * sm(0.005, 0, zd)
        T.stitch(zd - 0.008, s, self.thread, 0.0, 0.8)
        T.put(self.dark, T.fill(zd - 0.002), 0.7)
        T.put(self.hw, T.fill(zd) * ((s / 0.005) % 1 < 0.55), 0.35, 1)
        T.stitch(e - 0.008 - s, cm, self.thread, 0.0, 0.8)
        self.hide(T, cm, s)

    def regions(self, T, c):
        hole = c['sa'] - (self.b.arm_s0 + 0.03 + 0.012 * np.cos(c['aa']))
        outer = np.abs(T.p[:, 0]) - (self.rig.S[0] - 0.012)
        arm = (c['w'][:, 1] > 0.5) & ~((hole < 0) & (outer < 0.02))
        arm |= (outer > 0) & (T.p[:, 1] > self.rig.S[1] - 0.12) & (c['F'][:, 1] < 0.03)
        for sel, fn in ((~arm, self.paint_torso), (arm, self.paint_arm)):
            if sel.any():
                q = sub(T, sel)
                fn(q, pick(c, sel))
                merge(T, q, sel)

    def under(self, T, c):
        """Extra tailoring on the suit beneath: raised stripes and stitched knee channels."""
        b = self.b
        th = c['th']
        arc = np.abs(np.where(np.cos(th) >= 0, th, wrap(th - np.pi))) * 0.137
        S = self.spec['suit']
        thread = grade(S['stitch'], self.rig.T['saturation'])
        if S['pattern'] == 'retro':
            d = np.where(c['w'][:, 0] > 0.5, np.abs(arc - 0.076) - 0.022, 1.0)
            out = c['al'] / TAU * 0.44 * b.leg_out
            d = np.where(c['w'][:, 2] > 0.5, np.abs(out - 0.081) - 0.018, d)
            T.rel = T.rel + 0.0025 * sm(0.004, -0.008, d)
            T.seam(d, c['sl'] + T.p[:, 1], thread, 0.004, 0.8, 0.0012)
        if not S['knees']:
            cm = c['al'] / TAU * 0.44
            # a flat sewn knee panel with a double-stitched border
            d = np.where(c['w'][:, 2] > 0.5, box(cm, c['sl'] - b.leg_sj - 0.01, 0.045, 0.07, 0.02), 1.0)
            soft = mix(thread, self.base, 0.3)
            k = T.panel(d, cm + c['sl'], self.base * 0.88, soft, 0.88, 0.0008, 0.0015)
            T.stitch(d, cm + c['sl'], soft, -0.009, 0.8)
            T.stiff = np.maximum(T.stiff, 0.5 * k)

    def paint_inner(self, T):
        self.inner(T)
        c = self.coords(T.p)
        bc = self.b.coords(T.p)
        self.under(T, bc)
        near = sm(0.05, 0.0, c['cut'])
        T.ao *= 1 - 0.5 * near
        T.shade(1 - 0.3 * near)

    def paint(self, T):
        c = self.coords(T.p)
        self.regions(T, c)
        e = self.tab_edge(T.p)
        free = sm(0.0, 0.025, e) * (1 - 0.8 * T.stiff)
        f, w = self.fold(c) * free, self.fold(c, 'fine') * free
        T.h += w
        cav, crest, fw = sat(-f / 0.007), sat(f / 0.01), sat(-w / 0.002)
        T.ao *= (1 - 0.4 * cav) * (1 - 0.3 * fw)
        T.shade(1 - 0.16 * cav + 0.04 * crest - 0.1 * fw)
        T.r += 0.08 * cav - 0.08 * crest
        p = T.p
        rel = self.b.back(np.abs(p[:, 0]), p[:, 1]) * sm(0.0, 0.06, c['J']['dz']) * c['w'][:, 0]
        rel = rel * sm(0.08, 0.14, np.abs(p[:, 0]))
        T.shade(1 + np.clip(rel * 4, -0.1, 0.06))
        T.ao *= 1 - sat(-rel / 0.012) * 0.4
        u = sm(0.025, 0.0, e)
        T.ao *= 1 - 0.6 * u
        T.shade(1 - 0.3 * u * u)
        # warm patina where leather rubs
        wear = gauss(c['sa'] - self.b.arm_sj, 0.05) * sat(np.cos(c['aa'])) * c['w'][:, 1] + 0.6 * sm(-0.012, 0.0, c['cut'])
        wear = sat(wear) * (0.5 + noise(p * 60))
        T.c *= 1 - (0.14 * wear)[:, None] * np.array([0.6, 1.0, 1.6])
        # lining inside the free edges
        lin = sm(WALL * 0.7, WALL * 0.95, c['depth']) * sm(-0.001, -0.004, c['cut'])
        T.put(self.base * 0.6, lin, 0.75, 0)
        T.h = T.h * (1 - lin)
        T.r = np.clip(T.r, 0.3, 1)

    # ---------- separate parts ----------
    def metal(self, T):
        T.base(self.hw * 0.85, 0.42, 0.9)
        T.scan('scuff', scale=0.3, col=0.1, hgt=0.00008, rgh=0.1)

    def front_at(self, x, yy):
        y = yy - self.D
        zc = self.b.tprof(y)[:, 0]
        zs = np.linspace(-0.25, 0.0, 126)
        P = np.stack([np.repeat(x, 126), np.repeat(y, 126), (zc[:, None] + zs[None]).ravel()], 1)
        d = self.outer(P).reshape(len(x), 126)
        i = (d < 0).argmax(1)
        return project(self.outer, P.reshape(len(x), 126, 3)[np.arange(len(x)), i], 0, 3)

    def pull(self, name, c, n, down, size=1.0, mirror=False):
        t = norm(down - n * (down @ n))
        R = np.stack([np.cross(t, n), t, n], 1)
        c = c + n * 0.002
        return [Grid(name, rbox(c + n * 0.003, R, (0.005 * size, 0.006 * size, 0.003)), 12, 6, (0.03, 0.02), self.metal, self.skin_part, wrap=True, cls='metal', lods=(0, 1), density=0.6, mirror=mirror),
                Grid(name + 'tab', rbox(c + n * 0.006 + t * 0.012 * size, R, (0.0035 * size, 0.011 * size, 0.0015)), 12, 6, (0.03, 0.03), self.metal, self.skin_part, wrap=True, cls='metal', lods=(0, 1), density=0.6, mirror=mirror)]

    def parts(self, parts, shell):
        b, rig = self.b, self.rig
        by = {p.name: p for p in parts}
        parts = [p for p in parts if p.name not in ('collar', 'epaulette', 'curtain', 'pod')]
        out = []
        nr, neck = b.neck_r, rig.P['neck']
        zc = neck[2] + 0.006

        def neckp(T):
            T.base(self.base * 0.8, 0.95)
            T.scan('stretch', scale=0.8, col=0.06, hgt=0.0004)
            T.h += 0.0006 * np.sin(T.x * 900)
        by['neck'].paint = neckp

        # inner knit collar of the suit
        cy = b.collar_y

        def inner(u, v):
            a = u * TAU
            k = v
            r = nr + 0.012 - 0.004 * k
            return np.stack([np.sin(a) * r * 1.06, cy + mix(-0.02, 0.05, k), zc + np.cos(a) * r * 1.1], -1), np.stack([np.sin(a), 0 * a, np.cos(a)], -1)

        def knit(color, ribs=90):
            def paint(T):
                T.base(color, 0.92)
                rib = np.sin(T.u * TAU * ribs)
                T.h += 0.0007 * rib
                T.shade(0.92 + 0.1 * rib)
                T.scan('stretch', scale=0.8, col=0.05, hgt=0.0003)
            return paint
        out.append(Grid('icollar', slab(inner, 0.008, wrap=True), 32, 10, (0.42, 0.14), knit(self.base), 'chest', wrap=True, flip=False, density=0.6))

        # popped leather collar with real thickness, its foot seated in the shoulders
        A_ = np.linspace(-2.3, 2.3, 47)
        foot = np.stack([-np.sin(A_) * (nr + 0.036) * 1.1, np.full(47, cy), zc + np.cos(A_) * (nr + 0.036) * 1.05], 1)
        ys = np.linspace(cy + 0.08, cy - 0.1, 91)
        Q = np.repeat(foot, 91, 0)
        Q[:, 1] = np.tile(ys, 47)
        fy = ys[(self.outer(Q).reshape(47, 91) < 0).argmax(1)]
        fy = gaussian_filter1d(np.minimum(fy, 0.835 - self.D), 3, mode='nearest') - 0.012
        rim = shell.world(shell.at(np.pi, shell.rim(np.pi)))[1]

        def collar(u, k):
            a = mix(-2.3, 2.3, u)  # 0 at the back
            fr = sm(1.1, 2.3, np.abs(a))
            y0 = np.interp(a, A_, fy)
            top = rim + 0.012 - 0.014 * fr + 0.02 * sm(1.9, 2.3, np.abs(a))
            r = nr + mix(0.036, 0.056, k ** 1.1) + 0.02 * fr * k
            y = mix(y0, top, k)
            sn, cs = -np.sin(a), np.cos(a)
            p = np.stack([sn * r * 1.1, y, zc + cs * r * 1.05], -1)
            return p, norm(np.stack([sn * 1.0, -0.45 + 0 * a, cs], -1))

        def paint_collar(T):
            k = np.where(T.v < 0.5, sat(T.v / 0.45), sat((1 - T.v) / 0.45))
            ins = sm(0.5, 0.52, T.v)
            T.base(self.col, 0.5)
            T.put(self.base * 0.8, ins, 0.6)
            T.ao *= 1 - ins * 0.35 * (1 - k)
            T.panel(np.where(ins < 0.5, np.abs(k - 0.6) * 0.08 - 0.007, 1.0), T.x, self.base, self.thread, 0.46, 0.001)
            end = np.minimum(T.u, 1 - T.u) * 0.5
            T.panel(np.minimum((0.88 - k) * 0.08, end - 0.006), T.x + T.y, self.trim, self.thread, 0.5, 0.0012)
            T.ao *= 0.6 + 0.4 * sm(0.05, 0.4, k)
            self.hide(T, T.x, T.y)
        out.append(Grid('jcollar', slab(collar, lambda u, k: 0.0065 + 0.001 * sm(0.85, 0.92, k)), 56, 20, (0.5, 0.17), paint_collar, 'chest', flip=True, cls='hide', density=1.1, ao=0.6))

        # zip track along both fronts
        yy = np.linspace(HEM + 0.004, 0.815, 60)
        c = self.front_at(opening(yy) + 0.0045, yy)
        c = gaussian_filter1d(c, 1.5, axis=0, mode='nearest')
        n = norm(gaussian_filter1d(gradient(self.outer, c, 0.004), 4, axis=0, mode='nearest'))
        t = norm(np.gradient(c, axis=0))
        bn = norm(np.cross(t, n))
        n = norm(np.cross(bn, t))
        surf, L, _ = ribbon(self.outer, (c, n, t, bn), 0.007, 0.003, 0.004)

        def teeth(T):
            T.base(self.dark, 0.7)
            tooth = (((T.y / 0.006) + (T.u > 0.5) * 0.5) % 1 < 0.6) * T.fill(np.abs(T.u - 0.5) - 0.3)
            T.put(self.hw, tooth, 0.32, 1.0)
            T.h += 0.0008 * tooth
        out.append(Grid('zip', surf, 6, 60, (0.01, L), teeth, self.skin_part, fixed_u=True, flip=False, mirror=True, cls='metal', lods=(0, 1, 2), density=1.2))
        p0 = self.front_at(np.array([0.0]), np.array([0.672]))
        out += self.pull('zippull', p0[0], gradient(self.outer, p0, 0.004)[0], V(0, -1, 0), 1.0)
        for py, _, side in POCKETS:
            p0 = self.front_at(np.array([0.048 + opening(py)]), np.array([py + 0.004]))
            nn = gradient(self.outer, p0, 0.004)[0]
            if side:
                out += self.pull('pocket', p0[0] * V(-1, 1, 1), nn * V(-1, 1, 1), V(0, -1, 0), 0.65)
            else:
                out += self.pull('pocket', p0[0], nn, V(0, -1, 0), 0.65, True)

        # ribbed knit cuffs
        def cuff(u, k):
            a = u * TAU
            s = mix(self.cuff - 0.012, b.arm_se + 0.012, k)
            cc, _, n1, n2 = b.arm.at(s)
            rr = b.arm_r(s)
            d = n1 * np.cos(a)[..., None] + n2 * np.sin(a)[..., None]
            rad = 1 / np.sqrt((np.cos(a) / rr[..., 0]) ** 2 + (np.sin(a) / rr[..., 1]) ** 2) + 0.003 - 0.001 * k
            return cc + d * rad[..., None], d
        out.append(Grid('cuff', slab(cuff, 0.006, wrap=True), 28, 8, (0.2, 0.09), knit(self.trim, 40), 'twistR', wrap=True, flip=False, mirror=True, lods=(0, 1, 2), density=0.7))
        # buckled waist tabs on each flank
        tf = lambda p: self.torso_field(p * V(0, 1, 1) + np.abs(p) * V(1, 0, 0)) - 0.016
        ty = BAND + 0.004 - self.D
        tz = b.tprof(np.array([ty]))[0, 0]
        ang = np.linspace(1.15, 2.25, 8)
        fr_ = drape(tf, np.stack([np.sin(ang) * 0.14, np.full(8, ty), tz - np.cos(ang) * 0.11], 1), 40)
        surf, L, _ = ribbon(tf, fr_, 0.022, 0.006, -0.002)
        self.tabs = [(cKDTree(fr_[0]), 0.011), (cKDTree(fr_[0] * V(-1, 1, 1)), 0.011)]

        def tab(T):
            T.base(self.col * 0.85, 0.5)
            ed = np.minimum(T.u, 1 - T.u)
            T.shade(0.75 + 0.25 * sm(0.1, 0.2, ed))
            T.stitch((ed - 0.25) * T.W, T.y, self.thread, 0.0, 0.9)
            self.hide(T, T.x, T.y)
        out.append(Grid('wtab', surf, 6, 24, (0.03, L), tab, self.skin_part, fixed_u=True, flip=False, mirror=True, cls='hide', lods=(0, 1, 2), density=0.8))
        cc, nn, tt, bb = (q[18] for q in fr_)
        R = np.stack([bb, tt, nn], 1)
        o = cc + nn * 0.005

        def buckle(T):
            self.metal(T)
            q = (T.p - o) @ R
            hole = T.fill(box(q[:, 0], q[:, 1], 0.008, 0.005, 0.002))
            T.put(self.col * 0.6, hole, 0.6, 0)
            T.put(self.hw, T.line(q[:, 1], 0.003) * hole, 0.32, 1)
            T.h -= 0.0015 * hole
        out.append(Grid('wbuckle', rbox(o, R, (0.013, 0.01, 0.003)), 16, 8, (0.06, 0.04), buckle, self.skin_part, wrap=True, cls='metal', mirror=True, lods=(0, 1), density=0.8))
        return parts + out + self.gear(by, shell)

    def gear(self, by, S):
        """Raised pieces on gloves, boots and helmet."""
        G = lambda c: grade(c, self.rig.T['saturation'])
        gl, bt, H = self.spec['gloves'], self.spec['boots'], self.spec['helmet']
        out = []

        def plain(c, r=0.6, m=0.0, role='leather', edge=None):
            def paint(T):
                T.base(c, r, m)
                if role:
                    T.scan(role, scale=0.4, col=0.06, hgt=0.00025)
                if edge is not None:
                    T.stitch(np.minimum(np.minimum(T.x, T.W - T.x), np.minimum(T.y, T.H - T.y)), T.x + T.y, edge, 0.004, 0.8)
            return paint

        palm = by['palm']
        out.append(overlay(palm, 0.36, 0.64, 0.72, 0.88, 0.003, 'gguard', plain(G(gl['base']) * 1.6, 0.45, edge=G(gl['trim'])), 16, 6, (0.07, 0.025)))
        boot, shaft = by['boot'], by['shaft']
        out.append(overlay(boot, 0.47, 1.03, 0.03, 0.985, 0.004, 'sole', plain(G(bt['sole']), 0.85, role='rubber'), 12, 18, (0.12, 0.22), cls='rubber', density=0.5))
        out.append(overlay(shaft, 0.0, 1.0, 0.56, 0.68, 0.004, 'bstrap', plain(G(bt['panel']), 0.65), 20, 5, (0.3, 0.026), wrap=True, density=0.5))

        k, s = self.rig.T['paintSaturation'], S.s
        base, panel, trim = grade(H['base'], k), grade(H['panel'], k), grade(H['trim'], k)
        W = S.world
        black = plain((0.08, 0.08, 0.085), 0.55, role='rubber')

        def disc(name, a, y, prof, paint, cls, n=24, lods=(0, 1, 2)):
            c, nn = S.at(a, y), S.normal(a, y)
            e1 = norm(S.base(a + 0.05, y) - S.base(a, y))
            e2 = norm(np.cross(nn, e1))
            e1 = np.cross(e2, nn)
            P = np.array(prof, float)
            ts = np.linspace(0, 1, len(P))

            def f(u, v):
                an = u * TAU
                rr, hh = np.interp(v, ts, P[:, 0]) * s, np.interp(v, ts, P[:, 1]) * s
                return W(c + e1 * (np.cos(an) * rr)[..., None] + e2 * (np.sin(an) * rr)[..., None] + nn * hh[..., None])
            g = Grid(name, f, n, len(P) * 2, (0.2, 0.06), paint, 'head', wrap=True, cls=cls, mirror=a != 0, lods=lods, density=0.5, ao=0.3)
            out.append(g)
            return g

        sh = by['shell']
        old = sh.paint
        if S.retro:
            # one continuous profile through the equator keeps reflections clean
            low = lambda k: (lambda d: (1 - k * d * d)[..., None])
            S.kw, S.kb = low(0.27), low(0.28)
            S.kf = lambda d: (1 - 0.12 * d * d + 0.14 * np.sin(np.pi * np.minimum(d, 1.1) / 1.1) ** 2)[..., None]
            sh.nu, sh.nv = 128, 72

            def port_d(th, y):
                # keep the eye port and its gasket inside the visor's outline
                aa = np.abs(th)
                top, bot = S.port(np.minimum(aa, 1.1))
                kk, py = sm(0.85, 1.45, aa), -0.004 * s
                t2, b2 = mix(top + 0.016 * s, py + 0.018 * s, kk), mix(bot - 0.008 * s, py - 0.018 * s, kk)
                return np.maximum(np.maximum(y - (t2 - 0.02 * s), (b2 + 0.014 * s) - y), (aa - 1.15) * 0.13)
            S.port_d = port_d
        if H['pattern'] == 'pinstripes' and self.spec['label']:
            # keep the name legible across the centre stripe
            def sh_paint(T):
                old(T)
                th = wrap(T.u * TAU)
                yr = S.y_at(th, T.v)
                p = S.base(th, yr)
                T.put(base, T.fill(box(p[:, 0] / s, yr / s / S.ky - 0.04, 0.042, 0.012)) * (np.abs(th) > 2.2), 0.2, H['metallic'])
                T.put((0.84, 0.84, 0.82) if lum(base) < 0.55 else (0.06, 0.06, 0.06), text(self.spec['label'], p[:, 0] / s, yr / s / S.ky - 0.04, 0.014, 0.1) * (np.abs(th) > 2.2))
                T.r = np.where(T.r < 0.3, 0.2, T.r)
            sh.paint = sh_paint

        if H['pods']:
            py = -0.016 * s

            def pod(T):
                T.base(base, 0.28, H['metallic'])
                T.put(trim, T.fill(np.abs(T.v - 0.4) - 0.12), 0.35, 0.5)
                T.put(panel, T.fill(0.6 - T.v), 0.35, 0.1)
            g = disc('pod', 1.56, py, [(0.047, -0.014), (0.047, 0.004), (0.045, 0.01), (0.04, 0.015), (0.0, 0.017)], pod, 'paint', 28)
            g.lods = (0, 1, 2, 3)
            disc('podknob', 1.56, py, [(0.009, 0.02), (0.009, 0.027), (0.007, 0.0285), (0.0, 0.0285)], black, 'rubber', 12, (0, 1))

        if S.retro:
            if H['vents']:
                for o in (0.0, 0.024):
                    disc('bezel', o / 0.15, -0.084 * s * S.ky, [(0.0095, -0.002), (0.0095, 0.0006), (0.008, 0.0015), (0.0068, 0.0003), (0.0068, -0.004)], plain((0.42, 0.42, 0.44), 0.4, 1, None), 'metal', 14, (0, 1))
            for a in (0.75, 2.3):
                disc('snap', a, float(S.rim(a)) + 0.03 * s, [(0.0045, -0.002), (0.0045, 0.0006), (0.0035, 0.0015), (0.0, 0.0017)], plain(trim * 0.85, 0.4, 0.9, None), 'metal', 10, (0, 1))
        return out
