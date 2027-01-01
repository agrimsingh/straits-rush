"""Hand-placed cloth folds. Main folds are broad rolls and creases that the mesh carries;
fine wrinkles ride beside them in the normal map. Both gather where the body bends."""
import numpy as np
from scipy import ndimage
from .core import *


class Folds:
    def __init__(self, seed, period=None, scale=1.0, width=1.0, main=False):
        self.r = np.random.default_rng(seed)
        self.items = []
        self.period = period
        self.scale, self.width = scale, width
        self.main = main
        self.map = None
        self.sharp = False

    def add(self, a, b, w, amp, bow=0.0, flip=None, sk=None):
        """Stroke from a to b in (x, y) metres."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        d = b - a
        L = np.linalg.norm(d)
        t = d / L
        n = np.array([-t[1], t[0]])
        if flip is None:
            flip = 1 if self.r.random() < 0.5 else -1
        sk = self.r.uniform(0.7, 1.3) if sk is None else sk
        self.items.append((a, t, n, L, w * self.width, amp * self.scale, bow, flip, self.r.uniform(0, 6.28), sk))

    def group(self, c, direction, count, spacing, length_, w, amp, spread=0.25, jitter=0.3, bow=0.0, fan=0.0, flip=None):
        """A loose family of roughly parallel folds around centre c."""
        c = np.asarray(c, float)
        ang0 = np.arctan2(direction[1], direction[0])
        r = self.r
        off = -spacing * (count - 1) / 2
        for i in range(count):
            u = (i - (count - 1) / 2) / max(1, (count - 1) / 2)
            ang = ang0 + fan * u + r.normal(0, spread * 0.5)
            t = np.array([np.cos(ang), np.sin(ang)])
            n = np.array([-np.sin(ang0), np.cos(ang0)])
            t0 = np.array([np.cos(ang0), np.sin(ang0)])
            L = length_ * r.uniform(0.7, 1.2) * (1 - 0.25 * abs(u))
            m = c + n * off + t0 * r.normal(0, length_ * jitter * 0.5)
            k = r.uniform(0.7, 1.2) * (1 - 0.35 * abs(u))
            self.add(m - t * L / 2, m + t * L / 2, w * r.uniform(0.85, 1.2), amp * k, bow + r.normal(0, L * 0.05), flip)
            off += spacing * r.uniform(0.8, 1.25)

    def pull(self, a, ang, L, w, amp, count=1, gap=0.012):
        """Tension folds leaving an anchor point, strongest near the anchor."""
        t = np.array([np.cos(ang), np.sin(ang)])
        n = np.array([-t[1], t[0]])
        for i in range(count):
            o = (i - (count - 1) / 2) * gap * self.r.uniform(0.85, 1.2)
            s = np.asarray(a, float) + n * o
            g = ang + o * 8 + self.r.normal(0, 0.05)
            k = self.r.uniform(0.75, 1.15)
            self.add(s, s + L * k * np.array([np.cos(g), np.sin(g)]), w * self.r.uniform(0.85, 1.15), amp * k, self.r.normal(0, L * 0.05), sk=0.65)

    def bake(self):
        """Rasterise every stroke once into a map that wraps around the garment."""
        nx = int(self.period / (0.0016 if self.main else 0.0008))
        px = self.period / nx
        ends = np.array([[a[1], a[1] + t[1] * L] for a, t, _, L, *_ in self.items])
        y0 = ends.min() - 0.1
        ny = int((ends.max() + 0.1 - y0) / px) + 1
        M = np.zeros((ny, nx))
        for a, t, n, L, w, amp, bow, flip, ph, sk in self.items:
            reach = w * 6 + abs(bow)
            c = a + t * L / 2
            rx, ry = abs(t[0]) * L / 2 + reach, abs(t[1]) * L / 2 + reach
            i = np.arange(int(np.floor((c[0] - rx) / px)), int(np.ceil((c[0] + rx) / px)))
            j = np.arange(max(0, int((c[1] - ry - y0) / px)), min(ny, int((c[1] + ry - y0) / px) + 1))
            dx, dy = i[None, :] * px - a[0], y0 + j[:, None] * px - a[1]
            u = (dx * t[0] + dy * t[1]) / L
            v = dx * n[0] + dy * n[1]
            uc = np.clip(u, 0, 1)
            env = np.sin(np.pi * uc ** sk)
            if self.main:
                # a rounded roll of cloth with one steep flank dropping into a narrower crease
                env = env ** 0.8
                v = (v - bow * 4 * uc * (1 - uc) - w * 0.35 * np.sin(uc * 4 + ph)) * flip
                ww = w * (0.6 + 0.4 * env)
                roll = np.exp(-((v - ww * 0.9) / np.where(v > ww * 0.9, ww * 1.5, ww * 0.85)) ** 2)
                crease = -0.6 * np.exp(-np.abs((v + ww * 0.8) / (ww * 0.8)) ** 1.6)
                if self.sharp:
                    # a crisp ridge falling away gently on one side into a tight crease
                    roll = 0.85 * np.exp(-np.abs((v - ww * 0.7) / np.where(v > ww * 0.7, ww * 1.9, ww * 0.75)) ** 1.3)
                    crease = -0.75 * np.exp(-np.abs((v + ww * 0.7) / (ww * 0.7)) ** 1.3)
                prof = roll + crease
            else:
                env = env ** 1.1
                v = (v - bow * 4 * uc * (1 - uc) - w * 0.5 * np.sin(uc * 5 + ph)) * flip
                ww = w * (0.5 + 0.5 * env)
                vv = np.where(v > 0, v / (ww * 0.7), v / (ww * 1.4))
                prof = -np.exp(-np.abs(vv) ** 1.1 * 1.2) + 0.6 * np.exp(-np.abs((v - ww * 1.8) / (ww * 1.4)) ** 1.5)
            M[np.ix_(j, i % nx)] += prof * env * amp
        self.map = (M, px, y0)

    def eval(self, x, y):
        if not self.items:
            return np.zeros_like(x)
        if self.map is None:
            self.bake()
        M, px, y0 = self.map
        return ndimage.map_coordinates(M, [np.clip((y - y0) / px, 0, len(M) - 1), x / px], order=1, mode='grid-wrap')

    def companions(self, fine, per=1.5):
        """Fine wrinkles that run along and fork off each main fold."""
        r = fine.r
        for a, t, n, L, w, amp, bow, flip, *_ in self.items:
            for _ in range(int(per + r.random())):
                s = a + t * L * r.uniform(0.1, 0.7) - n * flip * w * r.uniform(0.4, 1.3)
                g = r.normal(0, 0.18)
                d = t * np.cos(g) + n * np.sin(g)
                fine.add(s, s + d * L * r.uniform(0.25, 0.5), 0.002, 0.0016 * r.uniform(0.6, 1.3) * min(1.3, amp / 0.008), bow * 0.3, flip)


FABRIC = {  # amplitude, width, count
    'woven': (1.0, 1.0, 1.0), 'quilted': (0.8, 1.3, 0.7), 'leather': (0.9, 1.4, 0.7), 'perforated': (0.75, 1.4, 0.6),
}


class Garment:
    def __init__(self, seed, period, amp, wid):
        self.main = Folds(seed, period, amp, wid, main=True)
        self.fine = Folds(seed + 100, period, amp, wid)


class SuitFolds:
    def __init__(self, body, seed=1, straps=()):
        self.b = b = body
        S = body.spec['suit']
        amp, wid, cnt = FABRIC[S['fabric']]
        amp *= body.rig.T['folds'] * (0.8 + 0.5 * body.spec['build']['looseness'])
        N = lambda n: max(1, int(round(n * cnt)))
        self.CA, self.CL, self.CT = 0.27, 0.42, 0.86
        D = body.rig.T['drop']
        self.arms, self.legs = [], []
        for side in (0, 1):
            # ---- sleeve: x around (0 outer elbow, +-C/2 inside the bend), y along ----
            G = Garment(seed * 10 + side, self.CA, amp, wid)
            F, f, C = G.main, G.fine, self.CA
            s0, sj, se = b.arm_s0, b.arm_sj, b.arm_se
            o = b.arm_out
            # compression inside the elbow, wrapping round both sides of the sleeve
            F.group((C / 2, sj - 0.005), (1, 0.08), N(4), 0.04, 0.2, 0.009, 0.0095, spread=0.2, jitter=0.35, fan=0.55, bow=0.01, flip=1)
            f.group((C / 2, sj), (1, 0.1), N(7), 0.016, 0.13, 0.002, 0.0022, spread=0.25, fan=0.5, bow=0.006)
            for k in (-1, 1):
                F.pull((C / 2 + k * 0.04, sj - 0.01), np.arctan2(-0.75, k), 0.12, 0.008, 0.008)
                F.pull((C / 2 + k * 0.045, sj + 0.015), np.arctan2(0.7, k), 0.11, 0.0075, 0.007)
            # drag folds spiralling down from the armpit
            F.pull((C / 2 - o * 0.01, s0 + 0.05), np.arctan2(0.9, -o), 0.17, 0.009, 0.009, N(2), 0.04)
            F.pull((C / 2 + o * 0.01, s0 + 0.07), np.arctan2(0.8, o), 0.15, 0.009, 0.008)
            F.group((o * 0.02, mix(s0, sj, 0.62)), (1, -0.6 * o), N(2), 0.045, 0.13, 0.0085, 0.007, spread=0.2, jitter=0.5)
            # forearm twist and gathering above the gauntlet
            F.group((o * 0.04, mix(sj, se, 0.45)), (1, 0.7 * o), N(2), 0.04, 0.13, 0.0075, 0.0065, spread=0.2, jitter=0.5)
            for k in range(2):
                F.group((k * C / 2 + 0.05 * side, se - 0.1), (1, 0.2 * (2 * k - 1)), N(2), 0.036, 0.14, 0.0075, 0.0055, spread=0.5, jitter=0.6)
            F.companions(f)
            self.arms.append(G)

            # ---- leg: 0 top of the thigh, +-C/2 underside ----
            G = Garment(seed * 10 + 5 + side, self.CL, amp, wid)
            F, f, C = G.main, G.fine, self.CL
            s0, sj, se = b.leg_s0, b.leg_sj, b.leg_se
            o = b.leg_out
            # hip crease
            F.group((0.02 * o, s0 + 0.1), (1, -0.3 * o), N(4), 0.042, 0.26, 0.011, 0.012, spread=0.2, jitter=0.4, fan=0.35, bow=0.012, flip=1)
            f.group((0.0, s0 + 0.1), (1, -0.3 * o), N(6), 0.02, 0.18, 0.0022, 0.0022, spread=0.25, jitter=0.5)
            # long tension folds from the crotch toward the outside of the knee
            F.pull((-o * 0.15, s0 + 0.17), np.arctan2(1, o * 1.1), 0.3, 0.012, 0.012, N(3), 0.055)
            F.pull((o * 0.2, s0 + 0.12), np.arctan2(1, -o * 0.8), 0.24, 0.011, 0.01, N(2), 0.06)
            F.group((o * 0.06, sj - 0.12), (1, 0.35 * o), N(2), 0.045, 0.2, 0.01, 0.009, spread=0.2, jitter=0.4)
            # behind the knee
            F.group((C / 2, sj), (1, 0), N(5), 0.036, 0.3, 0.0095, 0.012, spread=0.2, jitter=0.3, fan=0.5, flip=1)
            f.group((C / 2, sj), (1, 0), N(7), 0.016, 0.2, 0.0022, 0.0024, spread=0.25, fan=0.45)
            for k in (-1, 1):
                F.pull((C / 2 + k * 0.07, sj), np.arctan2(-0.8, k), 0.16, 0.01, 0.009)
            F.group((0.05 * o, mix(sj, se, 0.55)), (1, 0.5), N(2), 0.05, 0.2, 0.01, 0.008, spread=0.3, jitter=0.5)
            for k in range(2):
                F.group((k * C / 2, se - 0.06), (1, 0.2), N(2), 0.035, 0.22, 0.009, 0.009, spread=0.3)
            F.companions(f)
            self.legs.append(G)

        # ---- torso: x around (0 front centre, +C/4 right flank, C/2 back), y height ----
        G = self.torso = Garment(seed * 10 + 9, self.CT, amp * 0.8, wid * 1.15)
        F, f, C = G.main, G.fine, self.CT
        belt = 0.535
        r = F.r
        # waist compression below and above the belt
        F.group((0.0, 0.475), (1, 0.05), N(2), 0.036, 0.24, 0.009, 0.009, spread=0.15, jitter=0.4, bow=-0.01)
        F.group((0.01, belt + 0.065), (1, -0.05), N(2), 0.04, 0.24, 0.0095, 0.01, spread=0.2, jitter=0.5, bow=0.01, flip=1)
        F.group((C / 2, belt + 0.055), (1, 0.06), N(2), 0.04, 0.3, 0.012, 0.008, spread=0.15, jitter=0.5, bow=0.012, flip=1)
        for k in (-1, 1):
            pit = k * C / 4
            F.group((pit, belt + 0.075), (1, 0.3 * k), N(3), 0.04, 0.16, 0.01, 0.0085, spread=0.2, jitter=0.4, flip=1)
            f.group((pit, belt + 0.07), (1, 0.3 * k), N(5), 0.018, 0.12, 0.002, 0.002, spread=0.25, jitter=0.5)
            # tension fans from each armpit across the chest and the back
            for i in range(N(2)):
                a = 0.1 + i * 0.35 + r.normal(0, 0.05)
                F.pull((pit - k * 0.05, 0.69 - D - i * 0.035), np.arctan2(-np.sin(a) + 0.1, -k * np.cos(a)), 0.16, 0.009, 0.008)
            for i in range(N(2)):
                a = 0.55 - i * 0.6 + r.normal(0, 0.05)
                F.pull((pit + k * 0.05, 0.70 - D - i * 0.045), np.arctan2(np.sin(a), k * np.cos(a)), 0.15, 0.014, 0.008)
            # blousing above the belt
            for j in range(N(5)):
                x = k * (0.04 + j * 0.06) + r.normal(0, 0.012)
                F.add((x, belt + 0.02), (x + r.normal(0, 0.02), belt + 0.1 + r.uniform(0, 0.04)), 0.011, 0.007 * r.uniform(0.7, 1.2), sk=0.6)
        # folds drawn toward each strap
        for c in straps:
            zc = b.tprof(c[:, 1])[:, 0]
            th = np.arctan2(c[:, 0], -(c[:, 2] - zc))
            for i in range(14, len(c) - 12, 17):
                y = c[i, 1]
                if not 0.57 < y < 0.74 - D or abs(th[i]) > 1.6:
                    continue
                x = th[i] / (2 * np.pi) * C
                d = np.array([wrap(th[i + 4] - th[i - 4]) / (2 * np.pi) * C, c[i + 4, 1] - c[i - 4, 1]])
                d /= np.linalg.norm(d)
                nrm = np.array([-d[1], d[0]]) * (1 if (i // 17) % 2 else -1)
                g = np.arctan2(nrm[1], nrm[0]) + r.uniform(-0.6, 0.6)
                F.pull(np.array([x, y]) + nrm * 0.022, g, 0.11, 0.0085, 0.007)
        F.companions(f, 1.2)

    def _sum(self, c, layer):
        b = self.b
        w = c['w']
        out = np.zeros(len(w))
        for i, side in enumerate((-1, 1)):
            m = (c['side'] == side) & (w[:, 1] > 0.02)
            if m.any():
                s = c['sa'][m]
                fade = sm(b.arm_s0 + 0.02, b.arm_s0 + 0.09, s) * sm(b.arm_se - 0.05, b.arm_se - 0.09, s)
                out[m] += w[m, 1] * fade * getattr(self.arms[i], layer).eval(c['aa'][m] / (2 * np.pi) * self.CA, s)
            m = (c['side'] == side) & (w[:, 2] > 0.02)
            if m.any():
                s = c['sl'][m]
                fade = sm(b.leg_s0 - 0.06, b.leg_s0 + 0.03, s) * sm(b.leg_se, b.leg_se - 0.03, s)
                out[m] += w[m, 2] * fade * getattr(self.legs[i], layer).eval(c['al'][m] / (2 * np.pi) * self.CL, s)
        m = w[:, 0] > 0.02
        if m.any():
            p = c['p'][m]
            y = p[:, 1]
            fade = sm(0.42, 0.47, y) * sm(b.y1 - 0.04, b.y1 - 0.1, y)
            if b.spec['suit']['belt']:
                fade = fade * sm(0.02, 0.045, np.abs(y - 0.535))
            # calm under the lettering on the back
            yy = y + b.rig.T['drop']
            calm = sm(0.0, 0.05, p[:, 2] - c['zc'][m]) * sm(0.11, 0.06, np.abs(p[:, 0])) * sm(0.6, 0.65, yy) * sm(0.79, 0.75, yy)
            fade = fade * (1 - (0.85 if layer == 'main' else 1.0) * calm)
            out[m] += w[m, 0] * fade * getattr(self.torso, layer).eval(c['th'][m] / (2 * np.pi) * self.CT, y)
        p = c['p']
        # pressed flat against the seat
        return out * sat(sm(0.31, 0.37, p[:, 1]) + (p[:, 2] < -0.1))

    def eval(self, c):
        """Main folds in metres, soft-limited."""
        # keep the armpit and crotch creases clean
        F = np.sort(c['F'], 1)
        return 0.014 * np.tanh(self._sum(c, 'main') / 0.014) * mix(0.25, 1.0, sm(0.0, 0.03, F[:, 1] - F[:, 0]))

    def fine(self, c):
        return np.clip(self._sum(c, 'fine'), -0.004, 0.004)
