"""One-piece perforated leather race suit with chevron panels, accordion stretch inserts,
a terry-cloth neck roll and a helmet with a moulded intake ridge.
Enabled per driver with tune.raceLeather; drivers without it build exactly as before."""
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from .core import *
from .folds import Folds, SuitFolds
from .gear import suit_skin, ribbon, drape
from .jacket import garment, overlay, pipe
from .mesh import CLS, Grid, rbox
from .suit import sub, merge
from .tex import Texels, grade, lum, text, box

TAU = 2 * np.pi
BLACK = np.array([0.07, 0.075, 0.08])
CLS.setdefault('racehide', (0.0, 0.05, 0.0, 0.22))
CLS.setdefault('terry', (0.0, 1.0, 0.0, 0.5))
CLS.setdefault('smoke', (0.2, 0.0, 0.2, 0.0))
R = 0.137


def stroke(F, x, y, deg, L, w, amp, bow=0.0, flip=None):
    """One hand-placed crease centred on (x, y), running at `deg` from the horizontal."""
    t = np.array([np.cos(np.radians(deg)), np.sin(np.radians(deg))]) * L / 2
    c = np.array([x, y])
    F.add(c - t, c + t, w, amp, bow, flip)


class Hide(Texels):
    """Suit texels with fine, low-contrast stitching."""

    def stitch(self, d, along, c, off=0.004, k=0.9, pitch=0.0055):
        q = (along / pitch) % 1.0
        s = self.line(d - off, max(0.0013, self.aa * 0.9)) * (0.45 + 0.55 * sm(0.1, 0.35, q) * sm(0.95, 0.7, q)) * k * 0.5
        self.put(c, s)
        self.h += s * 0.0003


class LeatherFolds(SuitFolds):
    """A few crisp, unevenly spaced creases where close-cut leather bends."""

    def __init__(self, body, seed):
        self.b = b = body
        self.CA, self.CL, self.CT = 0.27, 0.42, 0.86
        A, D = body.rig.T['folds'], body.rig.T['drop']
        self.arms, self.legs = [], []
        for side in (0, 1):
            G = garment(seed * 10 + side, self.CA, A * 1.15, 0.85)
            F, f, C = G.main, G.fine, self.CA
            s0, sj, se, o = b.arm_s0, b.arm_sj, b.arm_se, b.arm_out
            m, e = C / 2, (1 if side else -1)
            # inside of the elbow: one deep crease, two shorter ones fanning off it
            stroke(F, m + 0.005 * e, sj - 0.004, 6 * e, 0.24, 0.0085, 0.012, 0.008, 1)
            stroke(F, m - 0.03 * o, sj - 0.04, -24 * o, 0.13, 0.008, 0.009, -0.005, 1)
            stroke(F, m + 0.035 * o, sj + 0.027 + 0.008 * side, 30 * o, 0.11, 0.0075, 0.008, 0.004, -1)
            f.group((m, sj), (1, 0.1), 5, 0.014, 0.12, 0.002, 0.0018, spread=0.35, jitter=0.5, fan=0.5, bow=0.006)
            # tension from the armpit and across the upper arm
            F.pull((m - o * 0.01, s0 + 0.06), np.arctan2(0.9, -o), 0.16, 0.009, 0.008)
            F.pull((m + o * 0.01, s0 + 0.09), np.arctan2(0.7, o), 0.13, 0.0085, 0.007)
            stroke(F, o * 0.05, mix(sj, se, 0.3 + 0.1 * side), 38 * o, 0.12, 0.008, 0.006, 0.006)
            stroke(F, 0.03 * e, se - 0.115, 14 * e, 0.13, 0.0075, 0.0055, -0.005)
            stroke(F, -0.05 * e, se - 0.1, -18 * e, 0.08, 0.007, 0.004)
            stroke(F, o * 0.07, sj - 0.03, 40 * o, 0.1, 0.008, 0.008, 0.005)
            stroke(F, o * 0.06, mix(s0, sj, 0.62), -35 * o + 10 * e, 0.11, 0.0085, 0.007, -0.006)
            stroke(F, -0.02 * o, mix(sj, se, 0.45), 50 * o, 0.09, 0.0075, 0.005, 0.004)
            F.companions(f, 1.2)
            self.arms.append(G)

            G = garment(seed * 10 + 5 + side, self.CL, A * 1.15, 0.9)
            F, f, C = G.main, G.fine, self.CL
            s0, sj, se, o = b.leg_s0, b.leg_sj, b.leg_se, b.leg_out
            # hip crease
            stroke(F, 0.01 * o, s0 + 0.085, -14 * o, 0.26, 0.0105, 0.012, 0.01, 1)
            stroke(F, -0.05 * o, s0 + 0.135 + 0.012 * side, -30 * o, 0.17, 0.0095, 0.009, -0.008, 1)
            stroke(F, 0.08 * o, s0 + 0.115, 12 * o, 0.11, 0.009, 0.007, 0.005, -1)
            f.group((0.0, s0 + 0.1), (1, -0.3 * o), 4, 0.02, 0.17, 0.0022, 0.0018, spread=0.35, jitter=0.6)
            F.pull((-o * 0.14, s0 + 0.18), np.arctan2(1, o * 1.1), 0.26, 0.011, 0.008)
            # a single crease behind the knee keeps the underside of the thigh clean
            stroke(F, C / 2 + 0.02 * o, sj + 0.005, 8 * o, 0.2, 0.009, 0.008, 0.006)
            stroke(F, C / 2 - 0.05 * o, sj + 0.045, -22 * o, 0.11, 0.0085, 0.005)
            f.group((C / 2, sj), (1, 0), 4, 0.016, 0.15, 0.0022, 0.0018, spread=0.35, jitter=0.5, fan=0.45)
            stroke(F, 0.04 * o, mix(sj, se, 0.62), 28 * o, 0.17, 0.0095, 0.006, 0.008)
            stroke(F, 0.08 * e, se - 0.055, 10, 0.18, 0.0085, 0.007, -0.006)
            F.pull((o * 0.17, s0 + 0.12), np.arctan2(1, -o * 0.8), 0.22, 0.0105, 0.011)
            stroke(F, o * 0.12, sj - 0.06, -40 * o, 0.15, 0.0095, 0.01, 0.008)
            stroke(F, o * 0.11, s0 + 0.2, 25 * o, 0.14, 0.01, 0.009, -0.006)
            F.companions(f, 1.1)
            self.legs.append(G)

        G = self.torso = garment(seed * 10 + 9, self.CT, A * 0.85, 1.0)
        F, f, C = G.main, G.fine, self.CT
        stroke(F, 0.01, 0.475, 4, 0.24, 0.009, 0.01, -0.01, 1)
        stroke(F, -0.04, 0.515, -9, 0.17, 0.009, 0.009, 0.008, 1)
        stroke(F, 0.04, 0.565, 12, 0.15, 0.009, 0.007, 0.006, -1)
        stroke(F, C / 2 + 0.03, 0.515, -7, 0.24, 0.011, 0.007, 0.01)
        for k in (-1, 1):
            pit = k * C / 4
            stroke(F, pit, 0.59 + 0.01 * k, 18 * k, 0.16, 0.0095, 0.008, 0.006)
            stroke(F, pit - k * 0.03, 0.635, 34 * k, 0.1, 0.009, 0.006)
            f.group((pit, 0.6), (1, 0.3 * k), 4, 0.018, 0.12, 0.002, 0.0018, spread=0.35, jitter=0.6)
            a = 0.3 + 0.1 * k
            F.pull((pit - k * 0.05, 0.68 - D), np.arctan2(-np.sin(a) + 0.1, -k * np.cos(a)), 0.13, 0.009, 0.007)
            a = 0.45 - 0.15 * k
            F.pull((pit + k * 0.04, 0.7 - D), np.arctan2(np.sin(a), k * np.cos(a)), 0.1, 0.011, 0.007)
        F.companions(f, 0.8)

        # two soft diagonal creases that carry across the back, under the lettering
        self.cross = Folds(seed * 10 + 11, C, A, 1.0, main=True)
        self.cross.sharp = True
        self.cross.add((C / 2 - 0.16, 0.73 - D), (C / 2 + 0.1, 0.59 - D), 0.014, 0.0085, 0.012, 1, 0.75)
        self.cross.add((C / 2 + 0.16, 0.71 - D), (C / 2 + 0.01, 0.66 - D), 0.013, 0.006, -0.008, -1, 0.7)

    def _sum(self, c, layer):
        out = super()._sum(c, layer)
        if layer == 'main':
            out = out + c['w'][:, 0] * self.cross.eval(c['th'] / TAU * self.CT, c['p'][:, 1])
        return out


def plain(c, r=0.6, m=0.0, role='leather', edge=None):
    def paint(T):
        T.base(c, r, m)
        if role:
            T.scan(role, scale=0.4, col=0.06, hgt=0.0002)
        if edge is not None:
            T.stitch(np.minimum(np.minimum(T.x, T.W - T.x), np.minimum(T.y, T.H - T.y)), T.x + T.y, edge, 0.004, 0.8)
    return paint


def low_shell(S, th, y):
    """The low helmet without the tight cheek bulge, so reflections run cleanly round it."""
    th, y = np.broadcast_arrays(np.asarray(th, float), np.asarray(y, float))
    c, sn = np.cos(th), np.sin(th)
    s, A = S.s, S.ang
    h = np.minimum(1, np.maximum(y, 0) / S.top)
    pw = lambda x, e: np.maximum(x, 0) ** e
    kw, kf, kb = pw(1 - h ** 3.0, 1 / 2.2), pw(1 - h ** mix(2.2, 1.9, A), 1 / 2.3), pw(1 - h ** 3.0, 1 / 2.6)
    d = np.maximum(-y, 0) / S.bot
    kw, kf, kb = (np.where(y < 0, fn(d)[..., 0], u) for fn, u in ((S.kw, kw), (S.kf, kf), (S.kb, kb)))
    ex = mix(S.sq, 3.1, sm(0.0, -0.08 * s, y) * sm(0, 0.6, c) * min(1, 0.4 + A))
    q = 2 / ex
    X, Z = np.sign(sn) * np.abs(sn) ** q, np.sign(c) * np.abs(c) ** q
    x = X * S.W * kw
    z = -Z * mix(S.B * kb, S.F * kf, sm(-0.5, 0.5, c)) + 0.012 * s * h
    x = x + x * 0.06 * gauss(y / s + 0.065, 0.05) * sm(0.15, -0.05, z / s)
    return np.stack([x, y, z], -1)


class RaceLeather:
    grain = 'leather'  # scan behind the runtime detail grain

    def __init__(self, spec, rig, body, scans):
        self.spec, self.rig, self.b, self.scans = spec, rig, body, scans
        S = spec['suit']
        G = lambda c: grade(c, rig.T['saturation'])
        self.base, self.pc, self.tc, self.dark, self.thread, self.prt = (G(S[k]) for k in ('base', 'panel', 'trim', 'dark', 'stitch', 'print'))
        self.base = np.minimum(self.base * 1.05, 0.88)
        self.soft = mix(self.thread, self.base, 0.6) * 0.85
        self.hw = np.clip(np.array(S['hardware']), 0.05, 0.8) * 0.75
        self.rough = 0.47
        self.D = rig.T['drop']
        self.share = [0.4, 0.42, 0.5, 0.6]
        self.slack = [0, 0, 0, 90]
        self.straps = []
        # close-cut leather: slimmer chest, shoulders and limbs than a cloth suit
        body.ease = -0.002
        D = self.D
        cut_in = sm(0.5, 0.64, body.ys) * sm(body.y1 - 0.02, body.y1 - 0.08, body.ys)
        body.tab = body.tab.copy()
        body.tab[:, 2] -= 0.008 * cut_in
        body.tab[:, 3] -= 0.008 * cut_in
        body.tab[:, 4] -= 0.003 * cut_in
        body.lg *= 0.9
        body.mu *= 0.75
        arm_r, leg_r = body.arm_r, body.leg_r
        a0, ae, b0, be = body.arm_s0, body.arm_se, body.leg_s0, body.leg_se
        # the sleeve tapers early so the whole gauntlet stays clear of it
        body.arm_r = lambda s: arm_r(s) * (1 - 0.07 * sm(a0 - 0.02, a0 + 0.03, s) * sm(ae - 0.06, ae - 0.1, s) - 0.22 * sm(ae - 0.11, ae - 0.07, s) * sm(ae + 0.01, ae - 0.02, s))[..., None]
        body.leg_r = lambda s: leg_r(s) * (1 - 0.05 * sm(b0, b0 + 0.1, s) * sm(be - 0.02, be - 0.12, s))[..., None]
        # the leather spans the deepest hollows of the back
        back = body.back

        def calm_back(x, y):
            r = back(x, y)
            k = sm(0.13, 0.07, x) * sm(0.5, 0.6, y + D) * sm(0.8, 0.76, y + D)
            return mix(r, 0.003 + 0.25 * r, 0.75 * k)
        body.back = calm_back
        self.folds = LeatherFolds(body, int(spec['number']) + 1)

    # ---------- tailoring ----------
    def hide(self, T, x, y, perf):
        """Leather grain with zoned perforation."""
        T.scan('leather', x, y, 0.5, col=0.012, hgt=0.00008, rgh=0.04)
        T.scan('creased', x, y, 0.6, col=0.006, hgt=0.00007, rgh=0.05)
        # broad, soft breakup of the sheen only
        T.r += 0.2 * (fbm(T.p * 14, 4.0, 3) - 0.5)
        k = 0.0075
        cx = x / k
        cy = y / k + (np.floor(cx) % 2) * 0.5
        hole = gauss(np.hypot(cx % 1 - 0.5, cy % 1 - 0.5), 0.2) * perf
        T.shade(1 - 0.32 * hole)
        T.h -= hole * 0.0006
        T.ao *= 1 - 0.2 * hole
        T.r += 0.2 * hole

    def stretch(self, T, d, x, y):
        k = T.panel(d, y, self.dark, self.thread * 0.8, 0.95, 0.0, -0.002)
        rib = np.sin(y * TAU / 0.007)
        T.scan('stretch', x, y, 1.0, col=0.08, hgt=0.0003, mask=k)
        T.h += 0.0005 * rib * k
        T.shade(1 + 0.12 * rib * k)
        return k

    def accordion(self, T, d, along, x, c, pitch=0.013):
        """Pleated stretch insert sewn into the leather."""
        k = T.panel(d, x + along, c, self.thread, 0.6, 0.0008, 0.0015)
        inner = sm(-0.003, -0.01, d)
        q = np.abs((along / pitch) % 1 - 0.5) * 2
        pleat = np.sqrt(np.maximum(0, 1 - q * q)) - 0.6
        T.h += 0.0018 * pleat * inner
        T.rel = T.rel + 0.0008 * pleat * inner
        g = sm(0.7, 1.0, q) * inner
        T.ao *= 1 - 0.35 * g
        T.shade(1 - 0.2 * g)
        T.stiff = np.maximum(T.stiff, 0.6 * k)
        return k

    def sewn(self, T, d, along, c, lift=0.0015):
        k = T.panel(d, along, c, self.thread, self.rough, 0.0006, lift)
        # light rubbing along the seam
        w = gauss(d + 0.0025, 0.003) * sm(0.45, 0.7, noise(T.p * 45, 7.0))
        T.c += (0.55 - T.c) * (0.12 * w)[:, None]
        T.r += 0.1 * w
        return k

    def guard(self, T, d, along, c):
        """Thin reinforcement panel with a double-stitched border."""
        k = T.panel(d, along, c, self.thread, 0.48, 0.001, 0.0015)
        T.stitch(d, along, self.thread, -0.009, 0.8)
        T.stiff = np.maximum(T.stiff, 0.6 * k)
        return k

    def torso(self, T, c):
        p = T.p
        x, y = p[:, 0], p[:, 1]
        th = c['th']
        front = np.cos(th) >= 0
        F = front.astype(float)
        B = 1 - F
        arc = np.abs(np.where(front, th, wrap(th - np.pi))) * R
        side = np.abs(np.pi / 2 - np.abs(th)) * R
        yy = y + self.D * sm(0.5, 0.75, y)
        T.base(self.base, self.rough)
        cover = np.zeros(T.N)
        # princess seams
        pr = arc - (0.07 + 0.025 * sm(0.45, 0.75, yy))
        T.seam(np.where(front, pr, np.where(yy < 0.52, pr - 0.035, 1.0)), yy, self.soft, 0.005, 0.8, 0.001, 0.002)
        # three nested chevrons in front, one across the back
        for i in range(3):
            d = (yy - (0.665 - i * 0.05 + arc * 0.6)) * 0.86
            cover = np.maximum(cover, self.sewn(T, np.where(front, np.maximum(np.abs(d) - 0.013, arc - 0.17), 1.0), arc + yy, self.pc))
            if i == 2:
                pipe(T, np.where(front, np.maximum(np.abs(d + 0.024), arc - 0.17), 1.0), self.tc, 0.005, 0.0018)
        d = (yy - (0.54 + arc * 0.45)) * 0.9
        cover = np.maximum(cover, self.sewn(T, np.where(front, 1.0, np.maximum(np.abs(d) - 0.012, arc - 0.17)), arc + yy, self.pc))
        pipe(T, np.where(front, 1.0, np.maximum(np.abs(d + 0.023), arc - 0.17)), self.tc, 0.005, 0.0018)
        # accordion panel across the lower back
        cover = np.maximum(cover, self.accordion(T, np.where(front, 1.0, box(arc, yy - 0.465, 0.09, 0.026, 0.012)), yy, arc, self.base * 0.9))
        # flank panels and stretch gussets
        cover = np.maximum(cover, self.sewn(T, np.where(front, 0.165 - 0.03 * sm(0.6, 0.45, yy), 0.16) - arc, yy, self.pc))
        cover = np.maximum(cover, self.stretch(T, side - 0.016 + np.maximum(0, yy - 0.66) * 0.5, th * R, yy))
        # yoke
        yk = np.where(front, 0.745, 0.765) + arc * 0.25 - yy
        cover = np.maximum(cover, self.sewn(T, yk, arc, self.pc, 0.0035))
        T.ao *= 1 - 0.3 * gauss(yk - 0.004, 0.005)
        pipe(T, np.where(front, yk - 0.011, np.maximum(np.abs(yk - 0.011), arc - 0.16)), self.tc, 0.006, 0.002)
        T.seam(yy - (0.805 - np.maximum(0, arc - 0.05) * 0.3), arc, self.thread, 0.005, 0.8, 0.001, 0.002)
        # placket
        pl = np.where(front, np.maximum(arc - 0.012, 0.42 - yy), 1.0)
        cover = np.maximum(cover, T.fill(pl))
        T.rel = T.rel + 0.0025 * sm(0.004, -0.008, pl)
        T.seam(pl, yy, self.thread, -0.004, 0.8, 0.0012)
        T.put(BLACK, T.fill(arc - 0.003) * F * sm(0.42, 0.43, yy), 0.7)
        # sponsor on the yoke
        T.put(self.tc * 0.9, text(self.spec['sponsor'], -x - 0.075, yy - 0.782, 0.012, 0.06, 'bold') * F, 0.6)
        zone = np.where(front, box(arc - 0.09, yy - 0.6, 0.06, 0.1, 0.02), box(arc - 0.138, yy - 0.7, 0.012, 0.05, 0.01))
        perf = sm(0.0, -0.006, zone) * (1 - cover)
        self.hide(T, th * R, yy, perf)
        # large, dark lettering
        ink = self.prt * 0.7
        wear = 0.97 + 0.03 * noise(p * 250)
        lab = text(self.spec['label'], x, yy - 0.722, 0.034, 0.19, 'heavy', 0.08) * B
        num = text(str(self.spec['number']), x, yy - 0.648, 0.076, 0.14, 'heavy', 0.12) * B
        T.put(ink, (lab + num).clip(0, 1) * wear, 0.6)
        T.h += 0.0006 * (lab + num)

    def arm(self, T, c):
        b = self.b
        s, a = c['sa'], c['aa']
        C = 0.27
        cm = a / TAU * C
        am = np.abs(cm)
        out = cm * b.arm_out
        r0, j, e = b.arm_s0, b.arm_sj, b.arm_se
        T.base(self.base, self.rough)
        T.seam(np.where(s > r0 + 0.1, C / 2 - am - 0.06, 1.0), s, self.soft, 0.005, 0.8, 0.001, 0.002)
        cover = self.stretch(T, C / 2 - am + 0.004 - 0.026 * sm(r0 + 0.07, r0 + 0.16, s) * sm(j + 0.06, j - 0.04, s), cm, s)
        cover = np.maximum(cover, self.sewn(T, s - (r0 + 0.06 + 0.012 * np.cos(a)), cm, self.pc, 0.002))
        # moulded shoulder slider
        sl = np.hypot((out - 0.03) * 1.1, (s - (r0 + 0.015)) * 0.85) - 0.03
        k = T.panel(sl, cm + s, self.pc * 1.1, None, 0.45, 0.0012, 0.0028)
        T.ao *= 1 - 0.4 * gauss(sl - 0.003, 0.003)
        T.stiff = np.maximum(T.stiff, k)
        T.put(self.base, T.fill(np.maximum(np.abs(s - (r0 + 0.025) + np.abs(out - 0.03) * 0.7) - 0.005, sl + 0.01)), 0.45)
        for i in range(3):
            d = s - (r0 + 0.105 + i * 0.032) + np.abs(out - 0.03) * 0.7
            if i < 2:
                cover = np.maximum(cover, self.sewn(T, np.abs(d) - 0.011, cm, self.pc))
            else:
                pipe(T, d, self.tc, 0.006, 0.0015)
        cover = np.maximum(cover, self.accordion(T, box(cm, s - (j - 0.075), 0.035, 0.025, 0.01), s, cm, self.base * 0.9, 0.012))
        cover = np.maximum(cover, self.guard(T, np.hypot(am * 0.95, (s - j) * 0.7) - 0.03, cm + s, self.pc))
        fore = np.maximum(np.maximum(np.abs(out - 0.025) - 0.04, j + 0.05 - s), s - (e - 0.1))
        fk = self.sewn(T, fore, s, self.pc)
        cover = np.maximum(cover, T.panel(e - 0.09 - s, cm, self.dark, self.thread, 0.9))
        self.hide(T, cm, s, sm(-0.008, -0.014, fore) * fk)

    def leg(self, T, c):
        b = self.b
        s, a = c['sl'], c['al']
        C = 0.44
        cm = a / TAU * C
        am = np.abs(cm)
        out = cm * b.leg_out
        r0, j, e = b.leg_s0, b.leg_sj, b.leg_se
        T.base(self.base, self.rough)
        T.seam(out - 0.05, s, self.soft, 0.005, 0.7, 0.001, 0.002)
        cover = np.zeros(T.N)
        for i in range(2):
            d = s - (j - 0.2 + i * 0.05) + np.abs(out) * 0.7
            cover = np.maximum(cover, self.sewn(T, np.abs(d) - 0.014, cm, self.pc))
        cover = np.maximum(cover, self.sewn(T, np.abs(out - 0.09) - 0.02, s, self.pc))
        cover = np.maximum(cover, self.stretch(T, np.maximum(C / 2 - am - 0.05, np.abs(s - (r0 + 0.12)) - 0.2), cm, s))
        if self.spec['suit']['knees']:
            cover = np.maximum(cover, self.accordion(T, box(cm, s - (j - 0.1), 0.045, 0.025, 0.012), s, cm, self.base * 0.9))
            cover = np.maximum(cover, self.guard(T, box(cm, s - j - 0.01, 0.04, 0.058, 0.025), cm + s, self.dark))
        cover = np.maximum(cover, T.panel(e - 0.02 - s, cm, self.dark, self.thread, 0.9, raise_=0.003))
        zone = np.minimum(box(out, s - (j + 0.14), 0.05, 0.05, 0.015), box(out, s - (r0 + 0.12), 0.05, 0.06, 0.02))
        self.hide(T, cm, s, sm(0.0, -0.006, zone) * (1 - cover))
        T.shade(1 - 0.1 * sm(e - 0.15, e, s))

    def regions(self, T, c):
        b = self.b
        reg = c['w'].argmax(1)
        hole = c['sa'] - (b.arm_s0 + 0.03 + 0.012 * np.cos(c['aa']))
        outer = np.abs(T.p[:, 0]) - (self.rig.S[0] - 0.012)
        reg = np.where((reg == 1) & (hole < 0) & (outer < 0.02), 0, reg)
        reg = np.where((reg == 0) & (outer > 0) & (T.p[:, 1] > self.rig.S[1] - 0.12) & (c['F'][:, 1] < 0.03), 1, reg)
        for i, fn in enumerate((self.torso, self.arm, self.leg)):
            m = reg == i
            if m.any():
                t = sub(T, m)
                t.__class__ = Hide
                fn(t, {k: v[m] for k, v in c.items()})
                merge(T, t, m)

    def edge(self, p):
        out = np.full(len(p), 0.1)
        for tr, hw in self.straps:
            d, _ = tr.query(p, distance_upper_bound=0.1)
            out = np.minimum(out, d - hw)
        return out

    def mesh(self, decimate, reduce, target):
        b = self.b
        v, f = isosurface(b.sdf, [-0.42, 0.2, -0.64], [0.42, 0.92, 0.48], 0.004)
        v, f = decimate(v, f, len(f), 4)
        v = project(b.sdf, v, 0, 2)
        n = gradient(b.sdf, v, 0.003)
        c = b.coords(v)
        T = Texels(v, n, np.zeros((len(v), 2)), (1, 1), 0.004, self.scans)
        self.regions(T, c)
        e = self.edge(v)
        free = sm(0.0, 0.025, e)
        keep = sm(b.collar_y + 0.005, b.collar_y - 0.03, v[:, 1]) * sat(sm(0.31, 0.36, v[:, 1]) + (v[:, 2] < -0.1))
        keep = keep * mix(1.0, sm(b.arm_se - 0.08, b.arm_se - 0.11, c['sa']), c['w'][:, 1])
        Fs = np.sort(c['F'], 1)
        keep = keep * sm(0.0, 0.02, Fs[:, 1] - Fs[:, 0])
        disp = self.folds.eval(c) * free * (1 - 0.8 * T.stiff) + np.clip(T.rel, -0.004, 0.01) * free * keep
        disp = disp - 0.004 * sm(0.015, -0.005, e) + 0.002 * gauss(e - 0.02, 0.012)
        disp = smooth_attr(disp[:, None], f, 2)[:, 0]
        vd = v + n * disp[:, None]
        nd = norm(n + smooth_attr(vertex_normals(vd, f) - vertex_normals(v, f), f, 2))
        used, inv = reduce(vd, f, nd, target)
        f = inv.reshape(-1, 3).astype(np.int64)
        c = {k: a[used] for k, a in c.items()}
        self.W = smooth_attr(suit_skin(b, c), f, 8)
        self.cls = np.tile(CLS['racehide'], (len(used), 1))
        self.nb = len(used)
        return v[used], vd[used], f, n[used], nd[used]

    def paint_inner(self, T):
        b = self.b
        c = b.coords(T.p)
        self.regions(T, c)
        e = self.edge(T.p)
        free = sm(0.0, 0.025, e) * (1 - 0.8 * T.stiff)
        f, w = self.folds.eval(c) * free, self.folds.fine(c) * free
        T.h += w
        cav, crest, fw = sat(-f / 0.007), sat(f / 0.01), sat(-w / 0.002)
        T.ao *= (1 - 0.35 * cav) * (1 - 0.25 * fw)
        T.shade(1 - 0.12 * cav + 0.03 * crest - 0.08 * fw)
        T.r += 0.1 * cav - 0.1 * crest
        p = T.p
        rel = b.back(np.abs(p[:, 0]), p[:, 1]) * sm(0.0, 0.06, p[:, 2] - c['zc']) * c['w'][:, 0] * sm(0.08, 0.13, np.abs(p[:, 0]))
        T.shade(1 + np.clip(rel * 3, -0.06, 0.05))
        T.ao *= 1 - sat(-rel / 0.012) * 0.4
        u = sm(0.02, 0.0, e)
        T.ao *= 1 - 0.5 * u
        T.shade(1 - 0.25 * u * u)
        # rubbed leather at elbows, knees and cuffs
        wear = gauss(c['sa'] - b.arm_sj, 0.04) * sat(np.cos(c['aa'])) * c['w'][:, 1] + gauss(c['sl'] - b.leg_sj, 0.05) * sat(np.cos(c['al'])) * c['w'][:, 2]
        wear = wear + 0.8 * gauss(c['sa'] - (b.arm_se - 0.1), 0.015) * c['w'][:, 1] + 0.8 * gauss(c['sl'] - (b.leg_se - 0.03), 0.02) * c['w'][:, 2]
        wear = sat(wear) * sm(0.4, 0.7, fbm(p * 60, 2.0, 2))
        T.c += (0.55 - T.c) * (0.2 * wear)[:, None]
        T.r += 0.14 * wear
        T.r = np.clip(T.r, 0.28, 1)

    paint = paint_inner

    # ---------- separate parts ----------
    def skin_part(self, S, u, v, p):
        S.W = suit_skin(self.b, self.b.coords(p))

    def metal(self, T):
        T.base(self.hw, 0.48, 0.9)
        T.scan('scuff', scale=0.3, col=0.1, hgt=0.00008, rgh=0.1)

    def pull(self, c, n, down, size=1.0, mirror=False):
        t = norm(down - n * (down @ n))
        M = np.stack([np.cross(t, n), t, n], 1)
        kw = dict(wrap=True, cls='metal', lods=(0, 1), density=0.6, mirror=mirror)
        return [Grid('pull', rbox(c + n * 0.004, M, (0.0045 * size, 0.0055 * size, 0.003)), 12, 6, (0.03, 0.02), self.metal, self.skin_part, **kw),
                Grid('pulltab', rbox(c + n * 0.006 + t * 0.012 * size, M, (0.0032 * size, 0.01 * size, 0.0015)), 12, 6, (0.03, 0.03), self.metal, self.skin_part, **kw)]

    def parts(self, parts, shell):
        b, rig, S = self.b, self.rig, self.spec['suit']
        by = {p.name: p for p in parts}
        drop = {'epaulette', 'post', 'tab', 'anchor', 'scoop', 'latch', 'pivot', 'pivotcap'}
        if S['collar'] == 'roll':
            drop |= {'collar', 'curtain'}
        if self.spec['helmet']['spoiler'] == 'lip':
            drop.add('spoiler')
        parts = [p for p in parts if p.name not in drop]
        out = []
        if S['collar'] == 'roll':
            out.append(self.roll(shell))

        # front zip
        tfn = lambda p: b.torso(p * V(0, 1, 1) + np.abs(p) * V(1, 0, 0))
        ys = np.linspace(0.46, b.collar_y - 0.03, 12)
        fr = drape(tfn, np.stack([np.zeros(12), ys, b.tprof(ys)[:, 0] - 0.11], 1), 60)
        surf, L, _ = ribbon(tfn, fr, 0.006, 0.002, 0.002)

        def teeth(T):
            T.base(BLACK, 0.7)
            tooth = (((T.y / 0.004) + (T.u > 0.5) * 0.5) % 1 < 0.6) * T.fill(np.abs(T.u - 0.5) - 0.2)
            T.put(self.hw, tooth, 0.4, 1.0)
            T.h += 0.0005 * tooth
        out.append(Grid('zip', surf, 6, 50, (0.01, L), teeth, self.skin_part, fixed_u=True, flip=False, cls='metal', lods=(0, 1, 2), density=1.6))
        out += self.pull(fr[0][-6] + fr[1][-6] * 0.004, fr[1][-6], V(0, -1, 0), 0.85)

        # cinch straps at the waist
        ty = 0.535
        tz = b.tprof(np.array([ty]))[0, 0]
        ang = np.linspace(1.0, 2.1, 8)
        fr = drape(tfn, np.stack([np.sin(ang) * 0.14, np.full(8, ty), tz - np.cos(ang) * 0.11], 1), 40)
        surf, L, _ = ribbon(tfn, fr, 0.024, 0.005, -0.001)
        self.straps = [(cKDTree(fr[0]), 0.012), (cKDTree(fr[0] * V(-1, 1, 1)), 0.012)]

        def strap(T):
            T.base(self.pc * 1.1, 0.75)
            T.scan('webbing', scale=0.6, col=0.08, hgt=0.0003)
            T.stitch((np.minimum(T.u, 1 - T.u) - 0.25) * T.W, T.y, self.thread, 0.0, 0.45)
        out.append(Grid('cinch', surf, 6, 24, (0.03, L), strap, self.skin_part, fixed_u=True, flip=False, mirror=True, cls='webbing', lods=(0, 1, 2), density=0.8))
        cc, nn, tt, bb = (q[14] for q in fr)
        M = np.stack([bb, tt, nn], 1)
        o = cc + nn * 0.005

        def buckle(T):
            self.metal(T)
            q = (T.p - o) @ M
            hole = T.fill(box(q[:, 0], q[:, 1], 0.009, 0.005, 0.002))
            T.put(self.pc, hole, 0.7, 0)
            T.h -= 0.0015 * hole
        out.append(Grid('cinchbuckle', rbox(o, M, (0.014, 0.01, 0.003)), 16, 8, (0.06, 0.04), buckle, self.skin_part, wrap=True, cls='metal', mirror=True, lods=(0, 1), density=0.8))

        out += self.gloves(parts, by)
        G = lambda c: grade(c, rig.T['saturation'])
        bt = self.spec['boots']
        out.append(overlay(by['boot'], 0.47, 1.03, 0.03, 0.985, 0.004, 'sole', plain(G(bt['sole']), 0.85, role='rubber'), 12, 18, (0.12, 0.22), cls='rubber', density=0.5))
        out.append(overlay(by['shaft'], 0.0, 1.0, 0.56, 0.68, 0.004, 'bstrap', plain(G(bt['panel']), 0.65), 20, 5, (0.3, 0.026), wrap=True, density=0.5))
        return parts + out + self.helmet(by, shell)

    def gloves(self, parts, by):
        """Long gauntlets with a flared cuff, a wrist strap and clearly separate panels."""
        G = lambda c: grade(c, self.rig.T['saturation'])
        gl = self.spec['gloves']
        gb, gp, gt = G(gl['base']), G(gl['panel']) * 0.9, G(gl['trim']) * 0.92
        suede = mix(gb, gt, 0.38)
        palm = by['palm']
        ln = palm.size[1]
        y0 = 0.105  # wrist, measured from the cuff
        y1 = ln * 0.95
        src = palm.surf

        def flared(u, v):
            p = src(u, v)
            c = (src(u, v * 0 + 0.1) + src((u + 0.5) % 1, v * 0 + 0.1)) / 2
            k = 0.12 * sm(0.03, 0.0, v * ln)
            return p + (p - c) * k[..., None]
        palm.surf = flared

        def gauntlet(T):
            T.base(gb, 0.5)
            a = (T.u - 0.5) * TAU
            x, y, aa = a * 0.032, T.y, np.abs(a)
            hand = sm(y0 - 0.005, y0 + 0.005, y)
            # suede palm with a stitched grip
            T.put(suede, T.fill((1.75 - aa) * 0.03) * hand, 0.95)
            T.seam(np.where(hand > 0.5, (aa - 1.75) * 0.032, 1.0), y, gt, 0.003, 0.4)
            ym = mix(y0, y1, 0.45)
            grip = box((np.pi - aa) * 0.032, y - ym, 0.028, (y1 - y0) * 0.36, 0.01)
            gk = T.panel(grip, x + y, gb * 1.25, gt * 0.7, 0.9, 0.0012)
            T.ao *= 1 - 0.4 * gauss(grip - 0.002, 0.002)
            dots = sm(0.35, 0.2, np.hypot((x / 0.006) % 1 - 0.5, (y / 0.006) % 1 - 0.5)) * gk
            T.h += 0.0008 * dots
            T.shade(1 + 0.3 * dots)
            # cuff: bound hem, a chevron on the back and the contrasting band
            T.panel(y - 0.009, x, gp, None, 0.55, 0.001)
            T.put(gt, T.fill(np.abs(y - 0.022) - 0.005), 0.65)
            ch = np.maximum(np.abs(y - 0.058 + np.abs(x) * 0.6) - 0.007, np.abs(x) - 0.035)
            T.panel(ch, x + y, gp, None, 0.5, 0.001)
            T.ao *= 1 - 0.35 * gauss(ch - 0.002, 0.002)
            # back of the hand
            bk = box(x, y - ym, 0.019, (y1 - y0) * 0.26, 0.008)
            T.panel(bk, x + y, gp, gb, 0.5, 0.0012)
            T.ao *= 1 - 0.45 * gauss(bk - 0.002, 0.002)
            T.put(gb, T.fill(np.maximum(np.abs(y - ym - 0.004 + np.abs(x) * 0.6) - 0.003, bk + 0.003)))
            for k in (-1, 1):
                T.seam(np.where(hand > 0.5, x - k * 0.027, 1.0), y, gt * 0.7, 0.0, 0.35, 0.0008)
            T.h += 0.0007 * np.sin(y * 500 + x * 80) * gauss(y - y0, 0.01)
            T.panel(np.abs(y - (y0 - 0.018)) - 0.009, x, gb * 1.6, None, 0.8, 0.001)
            T.scan('leather', scale=0.35, col=0.03, hgt=0.00015, rgh=0.06)
        palm.paint = gauntlet

        def finger(T):
            T.base(gb, 0.5)
            a = np.abs(T.u - 0.5) * TAU * 0.01
            T.put(suede, T.fill(0.018 - a), 0.95)
            T.seam(a - 0.018, T.y, None, depth=0.001)
            T.ao *= 1 - 0.5 * sm(0.011, 0.015, a) * sm(0.022, 0.017, a)
            for c, h in ((0.36, 0.07), (0.6, 0.08), (0.8, 0.05)):
                d = box(a, (T.v - c) * 0.1, 0.008, h * 0.1, 0.003)
                T.panel(d, T.y, gp if c < 0.7 else gb * 1.7, None, 0.5, 0.0015)
                T.ao *= 1 - 0.5 * gauss(d - 0.0015, 0.0015)
            T.scan('leather', scale=0.35, col=0.03, hgt=0.00015, rgh=0.06)
        for p in parts:
            if p.name == 'finger':
                p.paint = finger

        def band(T):
            T.base(gt, 0.65)
            T.scan('leather', scale=0.4, col=0.04, hgt=0.00015)
            T.stitch(np.minimum(T.y, T.H - T.y), T.x, gb, 0.004, 0.3)

        def tab(T):
            T.base(gb * 1.7, 0.8)
            T.scan('webbing', scale=0.5, col=0.06, hgt=0.0002)
            T.put(gp, T.fill(T.u - 0.22), 0.6)
        return [overlay(palm, 0.0, 1.0, 0.015 / ln, 0.029 / ln, 0.002, 'gband', band, 24, 5, (0.26, 0.014), wrap=True, lods=(0, 1, 2)),
                overlay(palm, 0.3, 0.72, (y0 - 0.027) / ln, (y0 - 0.009) / ln, 0.0022, 'gtab', tab, 14, 4, (0.09, 0.018)),
                overlay(palm, 0.36, 0.64, 0.78, 0.92, 0.0035, 'gguard', plain(gb * 1.7, 0.42), 16, 6, (0.07, 0.025))]

    def roll(self, shell):
        """Tall terry-cloth neck roll, tucked under the helmet and opening toward the front."""
        b, rig, S = self.b, self.rig, self.spec['suit']
        col = grade(S['collarColor'], rig.T['saturation'])
        nr, neck = b.neck_r, rig.P['neck']
        zc = neck[2] + 0.004
        cy = b.collar_y + 0.012
        # height of the helmet rim above each bearing around the neck
        th = np.linspace(-np.pi, np.pi, 181)
        rim = shell.world(shell.at(th, shell.rim(th)))
        bear = np.arctan2(-(rim[:, 0]), rim[:, 2] - zc)
        o = np.argsort(bear)
        rim_y = lambda a: np.interp(a, bear[o], rim[o, 1], period=TAU)
        A0, A1 = -np.pi + 0.16, np.pi - 0.3

        def f(u, v):
            a = mix(A0, A1, u)  # 0 at the back
            fr = sm(1.2, np.pi - 0.2, np.abs(a))
            end = np.minimum(u, 1 - u) * 0.55
            cap = np.sqrt(sat(1 - (1 - sat(end / 0.03)) ** 2)) * 0.97 + 0.03
            q = mix(-2.6, 3.68, v)
            top = np.maximum(rim_y(a) + 0.016, cy + 0.03) - 0.006 * fr * fr - 0.004 * (a < 0) * fr
            bot = cy - 0.034 - 0.016 * fr
            mid, hh = (top + bot) / 2, (top - bot) / 2
            R0 = nr + 0.026 + 0.004 * np.sin(a) ** 2 + 0.012 * fr
            tube = mix(0.037, 0.03, fr)
            # soft, uneven bunching of the cloth
            lump = 0.0028 * np.sin(a * 3 + 1 + q) + 0.0018 * np.sin(a * 7 - q * 2.5 + 2) + 0.001 * np.sin(a * 13 + q * 3)
            twist = 0.004 * np.sin(a * 2 + 0.6)
            k = cap * (1 - 0.08 * fr)
            rr = R0 + np.cos(q) * (tube + lump) * k - 0.008 * sat(np.sin(q)) * (1 - fr)
            y = mid + twist * 0.5 + np.sin(q) * (hh + lump) * (0.35 + 0.65 * cap) - 0.008 * (1 - cap)
            return np.stack([-np.sin(a) * rr * 1.1, y, zc + np.cos(a) * rr * 1.08], -1)

        def paint(T):
            T.base(col, 0.97)
            a = mix(A0, A1, T.u)
            end = np.minimum(T.u, 1 - T.u) * 0.55
            T.put(self.base * 0.92, T.fill(np.abs(np.abs(a) * 0.11 - 0.06) - 0.014))
            T.put(self.base * 0.92, T.fill(np.abs(end - 0.05) - 0.01))
            T.put(self.base * 0.92, T.fill(np.abs(end - 0.07) - 0.003))
            loop = noise(T.p * 420, 1.0) - 0.5
            clump = fbm(T.p * 90, 3.0, 2) - 0.5
            T.h += 0.0014 * loop + 0.001 * clump
            T.shade(0.97 + 0.18 * loop + 0.1 * clump)
            T.scan('stretch', scale=1.5, col=0.05, hgt=0.0005)
            q = mix(-2.6, 3.68, T.v)
            # a long fold where the towel is rolled over
            fold = (q - 0.9 - 0.25 * np.sin(a * 2.3)) * 0.035
            T.h -= 0.002 * gauss(fold, 0.003)
            T.ao *= 1 - 0.3 * gauss(fold, 0.004)
            T.ao *= 0.7 + 0.3 * sm(-1.5, -0.2, q) * sm(2.6, 1.4, q)
        return Grid('roll', f, 84, 20, (0.6, 0.22), paint, lambda Sk, u, v, p: Sk.add('chest', 1).to('neck', sm(cy, cy + 0.06, p[:, 1]) * 0.3),
                    flip=True, cls='terry', density=1.1, ao=0.7)

    def shell_graphics(self, T, S, th, yr, base, panel, trim):
        """Chevron livery measured around the shell, so the stripes stay continuous."""
        H, s = self.spec['helmet'], S.s
        p = S.base(th, yr)
        aa = np.abs(th)
        lx, y = np.abs(p[:, 0]) / s, yr / s / S.ky
        arc = aa * 0.15
        T.base(base, 0.2, H['metallic'])
        T.h[:] = 0
        T.ao[:] = 1
        back = (np.pi - aa) * 0.15
        # the rearmost chevron runs on under the number plate
        low = y + 0.08 - back * 0.28
        for i in range(3):
            c = (arc - 0.28 + i * 0.05) * 0.6 - np.abs(y - 0.03) * 0.9
            w = 0.012 * sm(0.014, 0.06, low) * sm(0.04, 0.07, lx) if i < 2 else 0.012 * sm(0.04, 0.07, lx)
            d = np.abs(c) - w + 0.0005
            if i == 2:
                d = np.minimum(np.maximum(d, -low * 0.95 - 0.01), np.maximum(np.abs(low) * 0.95 - 0.01, 0.17 - arc))
            T.put(trim if i == 1 else panel, T.fill(d))
        rx, rear = p[:, 0] / s, aa > 2.2
        T.put(panel, T.fill(box(rx, y + 0.012, 0.04, 0.027, 0.008)) * rear, 0.2, 0.05)
        T.put(BLACK if lum(panel) > 0.5 else (0.84, 0.84, 0.82), text(str(self.spec['number']), rx, y + 0.012, 0.036, 0.07, 'heavy', 0.15) * rear, 0.2, 0)
        vd, rib = S.vents(th, p)
        m = T.fill(vd)
        slat = sm(0.25, 0.45, np.abs(rib % 1 - 0.5))
        T.put(mix(BLACK, np.array([0.22, 0.22, 0.23]), (slat * 0.7)[:, None]), m, 0.65, 0)
        T.h += -0.004 * sm(0.006, -0.001, vd) + slat * m * 0.0015
        T.ao *= (1 - 0.6 * m) * (1 - 0.25 * sm(0.008, 0, vd) * (1 - m))
        T.put(BLACK, T.line(vd - 0.002, 0.003), 0.6, 0)
        pd = S.port_d(aa, yr) / s
        T.put(BLACK, T.fill(pd - 0.007), 0.6, 0)
        T.h += 0.002 * sm(0.009, 0.004, pd) - 0.004 * sm(0, -0.006, pd)
        T.put(BLACK, T.fill((yr - S.rim(th)) / s - 0.012), 0.6, 0)

    def helmet(self, by, S):
        H, s, W = self.spec['helmet'], S.s, S.world
        k = self.rig.T['paintSaturation']
        base, panel, trim = grade(H['base'], k), grade(H['panel'], k), grade(H['trim'], k)
        out = []
        sh = by['shell']
        sh.nu, sh.nv = 128, 72
        if S.low:
            # continuous curves through the equator keep reflections clean
            S.kw = lambda d: (1 - 0.07 * d * d)[..., None]
            S.kb = lambda d: (1 - 0.12 * d * d)[..., None]
            S.kf = lambda d: (1 + 0.13 * sm(0.2, 0.75, d) - 0.08 * sm(0.8, 1.2, d))[..., None]
            S.base = lambda th, y: low_shell(S, th, y)

        def port_d(th, y):
            aa = np.abs(th)
            top, bot = S.port(np.minimum(aa, 1.1))
            kk, py = sm(0.85, 1.45, aa), -0.004 * s
            t2, b2 = mix(top + 0.016 * s, py + 0.018 * s, kk), mix(bot - 0.008 * s, py - 0.018 * s, kk)
            return np.maximum(np.maximum(y - (t2 - 0.02 * s), (b2 + 0.014 * s) - y), (aa - 1.15) * 0.13)
        S.port_d = port_d
        # intakes stay in the normal map, so they do not ripple the shell's reflections
        S.relief = lambda th, y, p: -0.012 * s * sm(0.004, -0.008, port_d(np.abs(wrap(th)), y) / s)

        if not H['pods']:
            # low-profile visor pivot with a nearly flush stud
            a, py = 1.5, -0.004 * s
            c, nn = S.at(a, py), S.normal(a, py)
            e1 = norm(S.base(a + 0.05, py) - S.base(a, py))
            e2 = norm(np.cross(nn, e1))
            e1 = np.cross(e2, nn)
            P = np.array([(0.0095, 0.002), (0.0095, 0.0072), (0.0085, 0.0082), (0.005, 0.0084), (0.0045, 0.009), (0.0, 0.0092)])
            ts = np.linspace(0, 1, len(P))

            def pivot(u, v):
                an = u * TAU
                rr, hh = np.interp(v, ts, P[:, 0]) * s, np.interp(v, ts, P[:, 1]) * s
                return W(c + e1 * (np.cos(an) * rr * 1.2)[..., None] + e2 * (np.sin(an) * rr)[..., None] + nn * hh[..., None])

            def paint_pivot(T):
                T.base((0.11, 0.115, 0.12), 0.4, 0.1)
                T.put((0.5, 0.5, 0.52), T.fill(0.7 - T.v), 0.4, 0.9)
            out.append(Grid('pivot', pivot, 16, 8, (0.12, 0.04), paint_pivot, 'head', wrap=True, cls='rubber', mirror=True, lods=(0, 1, 2), density=0.6, ao=0.3))

        # smoked visor: one even curve and a softer reflection that hides the blocky skyline
        vis = by['visor']
        old_vis = vis.paint

        def visor(u, v):
            a = (u * 2 - 1) * 1.62
            aa = np.abs(a)
            top, bot = S.port(np.minimum(aa, 1.1))
            kk, py = sm(0.85, 1.45, aa), -0.004 * s
            top, bot = mix(top + 0.016 * s, py + 0.018 * s, kk), mix(bot - 0.008 * s, py - 0.018 * s, kk)
            cap = sm(1.48, 1.62, aa)
            mid, half = (top + bot) / 2, (top - bot) / 2 * np.sqrt(np.maximum(0.02, 1 - cap * cap))
            y = mix(mid - half, mid + half, v)
            off = mix(-0.002, 0.0065, sm(0, 0.05, np.minimum(v, 1 - v))) * s + 0.004 * s * np.sin(v * np.pi) * sm(1.4, 0.6, aa)
            p = S.base(a, y)
            # radial offset keeps the surface free of the shell's small undulations
            rad = norm(p * V(1, 0.35, 1))
            return W(p + rad * off[..., None])

        def paint_visor(T):
            old_vis(T)
            glass = T.r < 0.25
            vc = np.array(H['visor'])
            c = vc * (mix(1.0, 0.7, sm(0.1, 0.8, T.v)) + 0.5 * gauss(T.v - 0.62, 0.12))[:, None]
            T.c = np.where(glass[:, None], c, T.c)
            T.r = np.where(glass, 0.27, T.r)
            T.m = np.where(glass, mix(0.35, 0.8, H['mirror']), T.m)
            T.ao = np.where(glass, 0.8, T.ao)
        if not S.retro:
            vis.surf, vis.paint, vis.cls = visor, paint_visor, 'smoke'

        old = sh.paint
        rng = np.random.default_rng(5)
        marks = [(rng.uniform(-3, 3), rng.uniform(0.02, 0.06), rng.uniform(0.012, 0.035), rng.uniform(-0.5, 0.5), rng.uniform(0.003, 0.007)) for _ in range(int(10 * H['scuffs']))]

        def paint_shell(T):
            th = wrap(T.u * TAU)
            yr = S.y_at(th, T.v)
            if H['pattern'] == 'chevron':
                self.shell_graphics(T, S, th, yr, base, panel, trim)
            else:
                old(T)
            rim = (yr - S.rim(th)) / s
            gloss = T.r < 0.3
            T.r = np.where(gloss, 0.2, T.r)
            # rubber transfer marks low on the shell
            grain = sm(0.3, 0.7, fbm(T.p * V(60, 300, 60), 6.0, 2))
            for a, h, ln, tilt, w in marks:
                dx = wrap(th - a) * 0.14
                dy = rim - h - dx * tilt
                m = gauss(np.hypot(dx / ln, dy / w), 1.0) * grain * gloss * (T.c[:, 2] < 0.5)
                T.put((0.14, 0.14, 0.14), sat(m * 1.2) * 0.55, 0.55, 0)
        sh.paint = paint_shell

        if H['ridge']:
            # moulded centre intake running over the crown
            E = np.linspace(0.62, np.pi - 0.75, 80)
            sp = np.array([S.base(0.0 if e < np.pi / 2 else np.pi, min(S.top * np.sin(e), S.top * 0.999)) for e in E])
            sp = gaussian_filter1d(sp, 1.5, axis=0, mode='nearest')
            t = norm(np.gradient(sp, axis=0))
            nrm = np.stack([0 * t[:, 0], t[:, 2], -t[:, 1]], 1)
            idx = np.linspace(0, 1, 80)

            def ridge(u, v):
                c = np.stack([np.interp(v, idx, sp[:, i]) for i in range(3)], -1)
                n = np.stack([np.interp(v, idx, nrm[:, i]) for i in range(3)], -1)
                w = u * 2 - 1
                hw = mix(0.022, 0.03, np.sin(v * np.pi)) * s * mix(1, 0.6, sm(0.7, 1, v))
                hgt = (sm(0.0, 0.07, v) * (1 - sm(0.65, 1.0, v))) * 0.022 * s
                prof = 1 - np.abs(w) ** 4
                q = c + n * (hgt * prof - 0.006 * s * (np.abs(w) ** 2 + (hgt < 0.002 * s)))[..., None]
                q[..., 0] = w * hw
                return W(q)

            def paint_ridge(T):
                T.base(panel, 0.2, H['metallic'])
                w = np.abs(T.u - 0.5)
                T.put(trim, T.line(w - 0.3, 0.05), 0.2, 0)
                mouth = T.fill(np.maximum((T.v - 0.06) * 0.3, (w - 0.36) * 0.06))
                slat = sm(0.3, 0.6, np.abs((T.u * 8) % 1 - 0.5) * 2)
                T.put(mix(BLACK, np.array([0.2, 0.2, 0.21]), (slat * 0.6)[:, None]), mouth, 0.7, 0)
                ex = T.fill(box((T.u - 0.5) * 0.06, (T.v - 0.82) * 0.3, 0.012, 0.02, 0.004))
                T.put(BLACK, ex, 0.7, 0)
                T.h -= 0.002 * (mouth + ex)
            out.append(Grid('ridge', ridge, 14, 36, (0.06, 0.3), paint_ridge, 'head', flip=True, cls='paint', density=1.2, ao=0.3))

        if H['spoiler'] == 'lip':
            spc = grade(H['spoilerColor'], k)

            def lip(u, v):
                a = mix(1.8, TAU - 1.8, u)
                taper = np.maximum(0, np.sin(np.pi * u)) ** 0.8
                ext = 0.028 * s * taper
                up, tip, dn = S.at(a, 0.115 * s * S.ky, -0.003), S.at(a, 0.08 * s * S.ky), S.at(a, 0.04 * s * S.ky, -0.004)
                rad = norm(tip * V(1, 0, 1))
                tip = tip + rad * (ext - 0.006 * (1 - taper))[..., None] + V(0, 0.4, 0) * ext[..., None]
                kk = (np.where(v < 0.5, v, v - 0.5) * 2)[..., None]
                edge = tip + np.where((v < 0.5)[..., None], V(0, 0.002, 0), V(0, -0.002, 0)) * s * taper[..., None]
                top = mix(up, edge, kk) + rad * (0.004 * s * np.sin(kk * np.pi)) * taper[..., None]
                return W(np.where((v < 0.5)[..., None], top, mix(edge, dn, kk)))

            def paint_lip(T):
                T.base(spc, 0.25, 0.1)
                ends = np.minimum(T.u, 1 - T.u)
                T.put(base, T.fill(np.minimum(T.v - 0.12, ends - 0.08)), 0.2, H['metallic'])
                T.put(trim, T.line(T.v - 0.5, 0.07) * (ends > 0.12), 0.3, 0)
                T.put(BLACK, T.fill(box((T.u - 0.5) * 0.3, (T.v - 0.72) * 0.1, 0.05, 0.005, 0.004)), 0.7, 0)
            out.append(Grid('spoiler', lip, 40, 14, (0.3, 0.1), paint_lip, 'head', flip=False, cls='paint', lods=(0, 1, 2), density=1.1, ao=0.3))
        return out
