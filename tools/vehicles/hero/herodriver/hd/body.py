"""Seated posture, anatomy and the one-piece suit as a distance field."""
import numpy as np
from .core import *

DEFAULT_TUNE = {
    'lean': 0.085,       # metres the shoulders sit further back than the shared skeleton
    'drop': 0.016,        # metres the shoulders settle
    'round': 0.012,       # shoulders rolled forward toward the wheel
    'elbowOut': 0.36,     # outward share of the elbow pole
    'upperArm': 0.262,
    'foreArm': 0.262,
    'headPitch': 0.15,    # radians the helmet tips forward
    'headDrop': 0.024,
    'folds': 1.0,
    'saturation': 0.74,   # dyed cloth
    'paintSaturation': 0.95,
    'anatomy': 1.0,
}


def solve_elbow(S, W, a, b, pole):
    d = W - S
    dist = np.linalg.norm(d)
    d = d / dist
    al = (a * a - b * b + dist * dist) / (2 * dist)
    h = np.sqrt(max(a * a - al * al, 1e-6))
    pole = norm(pole - d * (pole @ d))
    return S + d * al + pole * h


class Rig:
    def __init__(self, data):
        self.T = T = {**DEFAULT_TUNE, **data.get('tune', {})}
        self.names = data['bones']
        self.idx = {n: i for i, n in enumerate(self.names)}
        base = {b['name']: np.array(b['pos'], float) for b in data['skeleton']}
        self.base = base
        P = {k: v.copy() for k, v in base.items()}
        lean, drop = T['lean'], T['drop']
        P['hips'] += V(0, -0.004, 0.0)
        P['spine'] += V(0, -drop * 0.3, lean * 0.35)
        P['chest'] += V(0, -drop * 0.7, lean * 0.9)
        P['neck'] += V(0, -drop, lean * 1.05)
        P['head'] += V(0, -T['headDrop'], lean * 0.85)
        g = data['grip']
        W = np.array(g['wrist'])
        S = base['upperArmR'] + V(-0.004, -drop, lean - T['round'])
        E = solve_elbow(S, W, T['upperArm'], T['foreArm'], V(T['elbowOut'], -1, 0.1))
        for s, k in (('L', -1), ('R', 1)):
            m = V(k, 1, 1)
            P['clavicle' + s] = base['clavicle' + s] + V(0, -drop, lean)
            P['upperArm' + s], P['foreArm' + s], P['hand' + s] = S * m, E * m, W * m
        self.P = P
        self.S, self.E, self.W = S, E, W
        extras = []
        for s, k in (('L', -1), ('R', 1)):
            extras += [
                {'name': 'twist' + s, 'parent': 'foreArm' + s, 'pos': ((E + W) / 2 * V(k, 1, 1)).tolist()},
                {'name': 'shoulderHelper' + s, 'parent': 'clavicle' + s, 'pos': (S * V(k, 1, 1)).tolist()},
                {'name': 'elbowHelper' + s, 'parent': 'upperArm' + s, 'pos': (E * V(k, 1, 1)).tolist()},
            ]
        self.extras = extras + data['hands']['bones']
        self.bone_opts = data['hands']['opts']
        assert [e['name'] for e in self.extras] == self.names[20:]

    def overrides(self):
        return {k: [round(float(x), 5) for x in v] for k, v in self.P.items() if np.abs(v - self.base[k]).max() > 1e-6}


class Body:
    def __init__(self, spec, rig):
        self.spec, self.rig = spec, rig
        B = spec['build']
        T = rig.T
        g = B['girth']
        ease = 0.005 + 0.01 * B['looseness']
        self.g = g
        hp = g * B['hips']
        wa = g * B['waist']
        ch = (1 + (g - 1) * 0.85) * B['chest']
        sh = (1 + (g - 1) * 0.5) * B['shoulders']
        self.lg = lg = (1 + (g - 1) * 0.9) * B['limbs']
        self.mu = B['muscle']
        self.bust = B['bust']
        L, D = T['lean'], T['drop']
        belly = B['belly'] * 0.03
        # y, centre z, half width, front depth, back depth, squareness
        rows = [
            [0.300, 0.170, 0.06, 0.04, 0.05, 2.2],
            [0.325, 0.172, 0.130 * hp, 0.085, 0.100, 2.3],
            [0.365, 0.180, 0.156 * hp, 0.100, 0.122, 2.4],
            [0.42, 0.192, 0.155 * hp, 0.105 * g, 0.128, 2.4],
            [0.48, 0.206 + L * 0.15, 0.140 * mix(hp, wa, 0.6), 0.102 * wa + belly, 0.124 - L * 0.15, 2.4],
            [0.54, 0.214 + L * 0.35, 0.128 * wa, 0.096 * wa + belly, 0.120 - L * 0.3, 2.4],
            [0.60 - D * 0.5, 0.216 + L * 0.65, 0.131 * mix(wa, ch, 0.5), 0.098 * ch + belly * 0.5, 0.116 * (0.5 + g / 2) - L * 0.35, 2.5],
            [0.67 - D * 0.8, 0.212 + L * 0.9, 0.143 * ch, 0.104 * ch, 0.114 * (0.5 + g / 2) - L * 0.35, 2.5],
            [0.725 - D, 0.206 + L, 0.150 * mix(ch, sh, 0.6), 0.100 * ch, 0.108 * (0.5 + g / 2) - L * 0.3, 2.5],
            [0.762 - D, 0.202 + L, 0.156 * sh, 0.090 * ch, 0.096 - L * 0.2, 2.4],
            [0.788 - D, 0.200 + L, 0.146 * sh, 0.080, 0.086 - L * 0.15, 2.3],
            [0.812 - D, 0.199 + L, 0.122 * sh, 0.072, 0.080, 2.3],
            [0.838 - D, 0.197 + L, 0.078, 0.062, 0.066, 2.1],
            [0.858 - D, 0.196 + L, 0.055, 0.052, 0.055, 2.0],
        ]
        rows = np.array(rows)
        rows[1:-1, 2:4] += ease
        rows[5:-1, 4] += ease * 0.5
        self.rows = rows
        self.prof = curve(rows)
        self.y0, self.y1 = rows[0, 0], rows[-1, 0]
        self.ys = np.linspace(self.y0, self.y1, 400)
        self.tab = self.prof(self.ys)

        S, E, W = rig.S, rig.E, rig.W
        self.d1, self.d2 = norm(E - S), norm(W - E)
        self.l1, self.l2 = np.linalg.norm(E - S), np.linalg.norm(W - E)
        out = norm(self.d1 - self.d2)
        self.arm_end = W - self.d2 * 0.03
        self.arm = Path([S - self.d1 * 0.06, S, mix(S, E, 0.5), E - self.d1 * 0.05, E - out * 0.008, E + self.d2 * 0.05, mix(E, W, 0.5), self.arm_end, W], norm(out + V(0.5, 0.2, 0)))
        self.arm_s0, self.arm_sj, self.arm_se = self.arm.find(S), self.arm.find(E), self.arm.find(self.arm_end)
        _, _, n, b = self.arm.at(self.arm_s0 + 0.12)
        self.arm_out = 1.0 if b[0] + b[1] >= 0 else -1.0
        mu = 1 + self.mu * 0.12
        a0, aj, ae = self.arm_s0, self.arm_sj, self.arm_se
        # s, radius along bend normal, sideways radius
        self.arm_r = curve([
            [0, 0.012, 0.012], [a0 * 0.6, 0.03 * lg, 0.032 * lg], [a0, 0.044 * lg * mu, 0.046 * lg],
            [mix(a0, aj, 0.25), 0.049 * lg * mu, 0.049 * lg], [mix(a0, aj, 0.55), 0.045 * lg * mu, 0.043 * lg],
            [mix(a0, aj, 0.85), 0.040 * lg, 0.041 * lg], [aj, 0.040 * lg, 0.042 * lg],
            [mix(aj, ae, 0.22), 0.044 * lg * mu, 0.044 * lg], [mix(aj, ae, 0.5), 0.038 * lg, 0.040 * lg],
            [mix(aj, ae, 0.8), 0.031 * lg, 0.034 * lg], [ae, 0.026, 0.029], [self.arm.len, 0.024, 0.027],
        ])
        H, K, A = rig.P['thighR'], rig.P['shinR'], rig.P['footR']
        self.H, self.K, self.A = H, K, A
        self.e1, self.e2 = norm(K - H), norm(A - K)
        self.leg_end = A - self.e2 * 0.11
        self.leg = Path([V(0.09, 0.385, 0.25), H, mix(H, K, 0.5), K - self.e1 * 0.06, K + V(0, -0.008, 0), K + self.e2 * 0.06, mix(K, A, 0.5), self.leg_end, A], V(0.1, 1, 0))
        self.leg_s0, self.leg_sj, self.leg_se = self.leg.find(H), self.leg.find(K), self.leg.find(self.leg_end)
        _, _, n, b = self.leg.at(self.leg_s0 + 0.15)
        self.leg_out = 1.0 if b[0] >= 0 else -1.0
        b0, bj, be = self.leg_s0, self.leg_sj, self.leg_se
        self.leg_r = curve([
            [0, 0.05, 0.05], [b0, 0.082 * lg, 0.078 * lg * B['hips']], [mix(b0, bj, 0.3), 0.080 * lg * mu, 0.078 * lg],
            [mix(b0, bj, 0.65), 0.068 * lg, 0.066 * lg], [bj, 0.058 * lg, 0.058 * lg],
            [mix(bj, be, 0.4), 0.058 * lg * mu, 0.055 * lg], [be, 0.047, 0.046], [self.leg.len, 0.04, 0.04],
        ])
        self.ease = ease
        self.neck_r = 0.056 * (0.5 + B['neck'] / 2) * np.sqrt(g)
        self.collar_y = rig.P['neck'][1] + 0.004
        self.straps = []  # centre lines of the harness, filled in by the gear

    def tprof(self, y):
        f = np.clip((y - self.y0) / (self.y1 - self.y0), 0, 1) * 399
        i = np.minimum(f.astype(int), 398)
        k = (f - i)[:, None]
        return self.tab[i] * (1 - k) + self.tab[i + 1] * k

    # ----- fields (p mirrored to +x) -----
    def torso(self, p):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        k = self.tprof(y)
        zc, w, fr, bk, e = k.T
        dz = z - zc
        dep = mix(fr, bk, sm(-0.02, 0.02, dz))
        q = (np.abs(x / w) ** e + np.abs(dz / dep) ** e) ** (1 / e)
        r = np.hypot(x, dz)
        d = (q - 1) * np.where(q > 0.05, r / np.maximum(q, 0.05), np.minimum(w, dep))
        d = smax(d, self.y0 - y + 0.004, 0.02)
        d = smax(d, y - self.y1, 0.01)
        D, L = self.rig.T['drop'], self.rig.T['lean']
        # trapezius slope from neck to shoulder
        S = self.rig.S
        d = smin(d, sd_capsule(p, V(0.04, 0.812 - D, 0.205 + L), S + V(-0.012, 0.0, 0.008), 0.042, 0.035), 0.035)
        # yoke under the collar
        nk = self.rig.P['neck']
        d = smin(d, sd_ellipsoid(p, nk + V(0.0, -0.02, 0.004), V(0.115, 0.05, 0.106)), 0.04)
        # chest
        if self.bust > 0:
            d = smin(d, sd_ellipsoid(p, V(0.055, 0.67 - D, 0.15 + L - 0.01 * self.bust), V(0.07, 0.06, 0.04 + 0.006 * self.bust)), 0.07)
        else:
            d = smin(d, sd_ellipsoid(p, V(0.07, 0.70 - D, 0.14 + L), V(0.065, 0.05, 0.035 + 0.01 * self.mu)), 0.04)
        d = d - self.back(x, y) * sm(0.0, 0.06, dz)
        # level seat for the collar foot
        rc = np.hypot(x / 1.06, (z - nk[2] - 0.006) / 1.1) - self.neck_r
        return smax(d, y - (self.collar_y + np.maximum(0, 0.03 - rc) * 0.8) + np.maximum(0, rc - 0.04) * 0.3, 0.02)

    def back(self, x, y):
        """Outward relief of the back muscles under the cloth. x >= 0."""
        y = y + self.rig.T['drop']
        A = self.rig.T['anatomy'] * (0.85 + 0.5 * self.mu)
        # spinal furrow between the erector columns
        r = -0.010 * gauss(x, 0.024) * sm(0.46, 0.56, y) * sm(0.80, 0.73, y)
        r = r + 0.006 * gauss(x - 0.035, 0.02) * gauss(y - 0.58, 0.07)
        # scapula: a tilted plate with a firmer inner and lower border
        u, v = x - 0.092, y - 0.715
        u2, v2 = u * 0.94 + v * 0.34, v * 0.94 - u * 0.34
        plate = np.sqrt((u2 / 0.05) ** 2 + (v2 / 0.068) ** 2)
        r = r + 0.013 * sm(1.35, 0.5, plate)
        r = r - 0.003 * gauss(plate - 1.35, 0.3) * sm(0.02, -0.02, u2 + v2 * 0.6)
        # scapular spine running out to the acromion
        r = r + 0.007 * gauss(y - (0.745 + (x - 0.06) * 0.3), 0.014) * sm(0.04, 0.08, x) * sm(0.19, 0.15, x)
        # trapezius mass beside the neck
        r = r + 0.006 * gauss(x - 0.06, 0.04) * gauss(y - 0.79, 0.03)
        # latissimus flare under the armpit
        r = r + 0.009 * gauss(x - 0.125, 0.035) * gauss(y - 0.64, 0.05)
        return r * A

    def _limb(self, p, path, rf):
        s, a, r = path.project(p)
        k = rf(s)
        ca, sa = np.cos(a), np.sin(a)
        rr = 1 / np.sqrt((ca / k[:, 0]) ** 2 + (sa / k[:, 1]) ** 2)
        return s, a, r, rr

    def armf(self, p):
        s, a, r, rr = self._limb(p, self.arm, self.arm_r)
        u1 = (s - self.arm_s0) / (self.arm_sj - self.arm_s0)
        u2 = (s - self.arm_sj) / (self.arm_se - self.arm_sj)
        ca, sa = np.cos(a), np.sin(a) * self.arm_out
        # loose sleeve, drawn in under the gauntlet
        rr = rr + (self.ease + 0.004) * sm(0.85, 0.55, u2) * sm(0.1, 0.45, u1) + 0.004 * gauss(u1 - 0.85, 0.25) - 0.004 * sm(0.6, 0.8, u2)
        rr = rr + (0.004 + 0.006 * self.mu) * gauss(u1 - 0.55, 0.22) * sat(-ca)        # biceps
        rr = rr + (0.006 + 0.005 * self.mu) * gauss(u1 - 0.5, 0.22) * sat(ca)          # triceps
        rr = rr + 0.008 * gauss(u1 - 0.16, 0.15) * sat(0.4 + ca + sa * 0.5)            # rear deltoid
        rr = rr - 0.005 * gauss(u1 - 0.38 - 0.06 * sa, 0.07) * sat(0.5 + ca)           # deltoid insertion
        rr = rr + 0.004 * gauss(u2 - 0.22, 0.18) * sat(sa * 0.7 - ca * 0.7)            # brachioradialis
        rr = rr + 0.004 * gauss(u1 - 1.0, 0.1) * sat(ca) ** 2                          # olecranon
        rr = rr + 0.005 * gauss(u2 - 0.56, 0.1)                                        # cloth gathers above the gauntlet
        d = r - rr
        d = smax(d, s - self.arm_se, 0.004)
        d = smax(d, 0.01 - s, 0.03)
        S = self.rig.S
        R = np.stack([*frame(self.d1, V(1, 0, 0)), self.d1], 1)
        delt = sd_ellipsoid(p, S + self.d1 * 0.056 + V(0.002, -0.006, 0.0), V(0.055, 0.058, 0.08) * (0.5 + self.lg / 2) * (1 + self.mu * 0.06), R)
        return smin(d, delt, 0.03)

    def legf(self, p):
        s, a, r, rr = self._limb(p, self.leg, self.leg_r)
        u1 = (s - self.leg_s0) / (self.leg_sj - self.leg_s0)
        u2 = (s - self.leg_sj) / (self.leg_se - self.leg_sj)
        ca, sa = np.cos(a), np.sin(a) * self.leg_out
        rr = rr + self.ease + 0.005 * sm(0.9, 0.6, u2)
        rr = rr + (0.006 + 0.006 * self.mu) * gauss(u1 - 0.5, 0.28) * sat(ca)
        rr = rr + (0.008 + 0.006 * self.mu) * gauss(u2 - 0.4, 0.25) * sat(-ca)
        rr = rr + 0.005 * gauss(u1 - 1.0, 0.08) * sat(ca)
        d = r - rr
        d = smax(d, s - self.leg_se, 0.006)
        return np.maximum(d, -s)

    def fields(self, p):
        q = p.copy()
        q[:, 0] = np.abs(q[:, 0])
        t = self.torso(q)
        a = np.full(len(p), 1.0)
        m = (q[:, 0] > 0.08) & (q[:, 1] > 0.42)
        if m.any():
            a[m] = self.armf(q[m])
        l = np.full(len(p), 1.0)
        m = q[:, 1] < 0.62
        if m.any():
            l[m] = self.legf(q[m])
        return t, a, l

    def sdf(self, p):
        t, a, l = self.fields(p)
        y = p[:, 1]
        D = self.rig.T['drop']
        # Wide blend over the shoulder, tight at the armpit so the arm stays separate below it.
        k = 0.012 + 0.04 * sm(0.70 - D, 0.78 - D, y)
        h = np.maximum(k - np.abs(t - a), 0) / k
        d = np.minimum(t, a) - h * h * k * 0.25
        d = smin(d, l, 0.025)
        # Seat cushion and backrest flatten the cloth.
        d = smax(d, np.where(p[:, 2] > -0.12, 0.305 - y, -1), 0.02)
        return d

    def torso_only(self, p):
        q = p.copy()
        q[:, 0] = np.abs(q[:, 0])
        t = self.torso(q)
        a = self.armf(q)
        y = p[:, 1]
        D = self.rig.T['drop']
        k = 0.012 + 0.04 * sm(0.70 - D, 0.78 - D, y)
        h = np.maximum(k - np.abs(t - a), 0) / k
        return np.where(y > 0.7 - D, np.minimum(t, a) - h * h * k * 0.25, t)

    def coords(self, p):
        """Per-point garment coordinates used for folds, paint and skinning."""
        t, a, l = self.fields(p)
        q = p.copy()
        q[:, 0] = np.abs(q[:, 0])
        side = np.where(p[:, 0] < 0, -1.0, 1.0)
        F = np.stack([t, a, l], 1)
        m = F.min(1, keepdims=True)
        w = np.exp(-(F - m) / 0.008)
        w /= w.sum(1, keepdims=True)
        sa, aa, ra = self.arm.project(q)
        sl, al, rl = self.leg.project(q)
        zc = self.tprof(p[:, 1])[:, 0]
        th = np.arctan2(p[:, 0], -(p[:, 2] - zc))  # 0 front, +pi/2 right, pi back
        return dict(p=p, q=q, side=side, w=w, F=F, sa=sa, aa=aa, ra=ra, sl=sl, al=al, rl=rl, th=th, zc=zc)
