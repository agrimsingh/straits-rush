"""Adapted from tools/characters/cast/body3d.py: arms are left out of the field and added as shells of their own.

Fit a closed 3D body to the front, three-quarter, profile and rear views of one posed person.

Body space: x toward image right in the front view (the person's left), y up, z toward the front camera.
A view at yaw a shows u = x cos a + z sin a and looks from (-sin a, 0, cos a).
"""
import numpy as np, cv2
from scipy import ndimage as ndi

PPM = 160
CW, CH, FOOT = 288, 400, 12   # 1.8 x 2.5 m canvases
SIDES = ('R', 'L')
SG = {'R': -1.0, 'L': 1.0}
LIMB = ('sh', 'el', 'wr', 'hip', 'kn', 'an')


def mx(c): return (np.asarray(c, float) - CW / 2) / PPM
def my(r): return (CH - FOOT - np.asarray(r, float)) / PPM
def row(y): return int(np.clip(round(CH - FOOT - y * PPM), 0, CH - 1))
def col(u): return int(np.clip(round(CW / 2 + u * PPM), 0, CW - 1))


def sdf2(m):
    """Signed distance in metres, positive inside."""
    return ((ndi.distance_transform_edt(m) - ndi.distance_transform_edt(~m)) / PPM).astype(np.float32)


def runs(r, gap=2):
    d = np.diff(np.r_[0, r.astype(np.int8), 0])
    out = []
    for a, b in zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0]):
        if out and a - out[-1][1] <= gap: out[-1][1] = b
        else: out.append([a, b])
    return [o for o in out if o[1] - o[0] >= 2]


def nearest_run(r, c):
    rs = runs(r)
    if not rs: return None
    return min(rs, key=lambda o: 0 if o[0] <= c < o[1] else min(abs(o[0] - c), abs(o[1] - c)))


def seg_dist(P, a, b):
    ab = b - a; t = np.clip(((P - a) @ ab) / max(ab @ ab, 1e-9), 0, 1)
    return np.linalg.norm(P - (a + t[..., None] * ab), axis=-1), t


def chain_dist(P, pts):
    return np.min([seg_dist(P, pts[i], pts[i + 1])[0] for i in range(len(pts) - 1)], axis=0)


YY, XX = np.mgrid[0:CH, 0:CW].astype(np.float32)
GRID = np.dstack([mx(XX), my(YY)]).astype(np.float32)


class View:
    def __init__(s, v, pose, yaw):
        s.src, s.yaw = v, yaw
        s.J = {k: np.array(p[:2]) for k, p in pose['body'].items()}
        s.conf = {k: p[2] for k, p in pose['body'].items()}
        s.m0, s.bot = v['A'] > 0.5, v['o'][1]

    def place(s, scale, cx):
        """Resample onto the shared canvas with source column cx at u = 0."""
        s.scale, s.cx = scale, cx
        M = np.float32([[scale, 0, CW / 2 - cx * scale], [0, scale, CH - FOOT - s.bot * scale]])
        s.C = cv2.warpAffine(s.src['C'], M, (CW, CH), borderMode=cv2.BORDER_REPLICATE); s.A = cv2.warpAffine(s.src['A'], M, (CW, CH))
        s.M = s.A > 0.5
        s.j = {k: np.array([(p[0] - cx) * scale / PPM, (s.bot - p[1]) * scale / PPM]) for k, p in s.J.items()}

    def origin(s):
        """Where the atlas ground point lies along u."""
        return (s.src['o'][0] - s.cx) * s.scale / PPM

    def shift(s, du): s.place(s.scale, s.cx - du * PPM / s.scale)

    def mid(s, a):
        p = [s.J[a + k] for k in SIDES if a + k in s.J]
        return np.mean(p, 0) if p else None


# Prior depth of elbow and wrist ahead of the shoulder line, in metres.
PRIOR = {'watch': (0.0, 0.05), 'fold': (0.08, 0.16), 'hips': (-0.08, 0.0), 'talk': (0.0, 0.2), 'drink': (0.05, 0.2),
         'film': (0.18, 0.32), 'lean': (0.2, 0.35), 'leanFilm': (0.2, 0.35), 'cheer': (0.05, 0.1), 'fist': (0.1, 0.15),
         'wave': (0.05, 0.1), 'clap': (0.12, 0.3), 'leanCheer': (0.2, 0.35)}


class Body:
    def __init__(s, views, act, sex='m', bag=None, skirt=False):
        s.views, s.act, s.sex, s.bag, s.borrowed, s.skirt = views, act, sex, bag, None, skirt
        by = {v.yaw: v for v in views}
        s.F, s.Q, s.S, s.B = by[0], by.get(45), by[90], by.get(135)
        s.register()
        s.k = s.H / 1.7
        s.skeleton()
        s.profiles()

    # ------------------------------------------------------------ registration
    def register(s):
        F = s.F
        s.H = F.src['h']
        for v in s.views:
            hc = v.src['h'] * v.src['ppm']
            c = [p[0] for p in (v.mid('hip'), v.mid('sh')) if p is not None]
            if v is s.S or not c:
                r0, r1 = int(v.bot - 0.5 * hc), int(v.bot - 0.42 * hc)
                c = [np.nonzero(v.m0[r0:r1])[1].mean()]
            # Trust the atlas scale unless a view is clearly off.
            r = np.clip(v.src['h'] / s.H, 0.96, 1.04)
            v.place(PPM / v.src['ppm'] / r, float(np.mean(c)))

    # ------------------------------------------------------------ skeleton
    def front_joints(s):
        F, H = s.F, s.H
        T = {'sh': (0.105, 0.81), 'el': (0.13, 0.64), 'wr': (0.13, 0.50), 'hip': (0.055, 0.52), 'kn': (0.06, 0.28), 'an': (0.065, 0.06)}
        J = {}
        for n, (x, y) in T.items():
            for k in SIDES:
                J[n + k] = F.j.get(n + k, np.array([SG[k] * x * H, y * H])).copy()
        if s.act in ('clap', 'film', 'cheer', 'watch'):
            # These poses are symmetric: a joint the detector lost or misplaced mirrors its partner.
            c = F.j['nose'][0] if 'nose' in F.j else (J['hipL'][0] + J['hipR'][0]) / 2
            cf = lambda n: F.conf.get(n, 0)
            for n in ('sh', 'el', 'wr'):
                a, b = (n + 'R', n + 'L') if cf(n + 'R') >= cf(n + 'L') else (n + 'L', n + 'R')
                if cf(a) > 0.3 and (cf(b) < 0.35 or (n == 'sh' and abs(J[a][1] - J[b][1]) > 0.06)):
                    J[b] = np.array([2 * c - J[a][0], J[a][1]])
        for n in ('sh', 'hip'):   # keep pairs plausible
            if J[n + 'L'][0] < J[n + 'R'][0]: J[n + 'L'], J[n + 'R'] = J[n + 'R'], J[n + 'L']
        s.nose = F.j.get('nose', (J['shL'] + J['shR']) / 2 + [0, 0.11 * H]).copy()
        # A crown height measured too low would cut the head off.
        if 'nose' in F.j and s.H < s.nose[1] + 0.07: s.H = float(s.nose[1] + 0.12); s.k = s.H / 1.7
        return J

    def arms_of(s, v):
        """Detected arm chains in a view: list of (label, {sh, el, wr}, conf)."""
        out = []
        for k in SIDES:
            c = {n: v.j[n + k] for n in ('sh', 'el', 'wr') if n + k in v.j}
            if 'wr' in c or 'el' in c:
                out.append((k, c, np.mean([v.conf[n + k] for n in c if n != 'sh'])))
        return out

    def match(s, v, J, strict):
        """Assign a view's arm chains to the front view's arms by height."""
        cands = s.arms_of(v)
        def cost(k, c):
            lab, ch, cf = c
            e = sum(abs(ch[n][1] - J[n + k][1]) * (1.0 if n == 'wr' else 0.7) for n in ('el', 'wr') if n in ch)
            return e + (0 if lab == k else (0.12 if strict else 0.03)) - 0.05 * cf
        res = {}
        if not cands: return res
        if len(cands) == 2:
            a, b = cands
            pair = (('R', a), ('L', b)) if cost('R', a) + cost('L', b) <= cost('R', b) + cost('L', a) else (('R', b), ('L', a))
        else:
            k = min(SIDES, key=lambda k: cost(k, cands[0])); pair = ((k, cands[0]),)
        for k, c in pair:
            if cost(k, c) < 0.22: res[k] = c
        return res

    def estimate_yaw(s, v, J, lo, hi):
        """Yaw from the foreshortening of the shoulder and hip spans."""
        r = []
        for n in ('sh', 'hip'):
            if n + 'L' in v.j and n + 'R' in v.j and min(v.conf[n + 'L'], v.conf[n + 'R']) > 0.3:
                r.append((v.j[n + 'L'][0] - v.j[n + 'R'][0]) / max(J[n + 'L'][0] - J[n + 'R'][0], 0.05))
        if not r: return np.radians(v.yaw)
        a = np.degrees(np.arccos(np.clip(np.mean(r), -1, 1)))
        return np.radians(np.clip(0.5 * a + 0.5 * v.yaw, lo, hi))

    def skeleton(s):
        J = s.front_joints(); k_ = s.k; H = s.H
        s.J2 = J
        s.ang = {0: 0.0, 90: np.pi / 2}
        if s.Q: s.ang[45] = s.estimate_yaw(s.Q, J, 35, 55)
        if s.B: s.ang[135] = s.estimate_yaw(s.B, J, 125, 175)
        shy = (J['shL'][1] + J['shR'][1]) / 2; hipy = (J['hipL'][1] + J['hipR'][1]) / 2
        s.shy, s.hipy = shy, hipy

        # Spine depth from the profile.
        S = s.S
        def smid(y, c=0.0):
            o = nearest_run(S.M[row(y)], col(c))
            return None if o is None else (float(mx(o[0])), float(mx(o[1])))
        # Put z = 0 under the middle of the thighs.
        o = [smid(y) for y in np.linspace(hipy - 0.2, hipy - 0.1, 5)]
        o = [q for q in o if q]
        if o: S.shift(-np.mean([(a + b) / 2 for a, b in o]))
        sh_s = [S.j['sh' + k][0] for k in SIDES if 'sh' + k in S.j and S.conf['sh' + k] > 0.4]
        o = smid(shy - 0.12, np.mean(sh_s) if sh_s else 0.0) or (-0.12, 0.12)
        # The shoulder sits a little behind the chest's middle; ignore arms reaching forward.
        back = o[0]
        zsh = back + min(0.11 * k_, 0.45 * (o[1] - o[0]))
        if s.bag == 'backpack': zsh = max(zsh, o[1] - 0.13 * k_)
        s.zsh = zsh

        Z = {n: 0.0 for n in J}
        for k in SIDES:
            Z['sh' + k] = zsh; Z['hip' + k] = 0.0

        # Arms.
        ms = s.match(S, J, False)
        mq = s.match(s.Q, J, True) if s.Q else {}
        s.ms, s.mq = ms, mq
        s.mb = s.match(s.B, J, True) if s.B else {}
        # Align the three-quarter view on the trunk.
        if s.Q: s.align(s.Q, J, Z)
        pe, pw = PRIOR.get(s.act, (0.0, 0.08))
        for k in SIDES:
            sh, el, wr = J['sh' + k], J['el' + k], J['wr' + k]
            inward = (wr[0] - sh[0]) * SG[k] < -0.04
            raised = wr[1] > sh[1] + 0.05
            bent = wr[1] > el[1] - 0.12 or inward
            if s.act in ('fist', 'wave', 'leanCheer', 'talk', 'drink'):
                active = raised or (bent and s.act in ('talk', 'drink')) or (s.act == 'leanCheer')
            else: active = True
            e0, w0 = (pe, pw) if active else (0.0, 0.05)
            if s.act == 'leanCheer' and raised: e0, w0 = 0.08, 0.12
            if s.act == 'watch' and inward: e0, w0 = 0.05, 0.17
            if not raised and not bent and s.act not in ('lean', 'leanFilm'): e0, w0 = min(e0, 0.02), min(w0, 0.08)
            obs = {}
            for n, p0 in (('el', e0), ('wr', w0)):
                acc, wsum = p0 * 0.5, 0.5
                c = ms.get(k)
                if c is None and len(ms) == 1:
                    o_ = next(iter(ms)); 
                    if abs(J['wr' + o_][1] - wr[1]) < 0.1 and s.act not in ('talk', 'drink'): c = ms[o_]
                if c and n in c[1] and abs(c[1][n][1] - J[n + k][1]) < 0.15:
                    w = 2.0 * c[2] + 0.3; acc += w * (c[1][n][0] - zsh); wsum += w
                c = mq.get(k)
                if c and n in c[1]:
                    a = s.ang[45]
                    z = (c[1][n][0] - J[n + k][0] * np.cos(a)) / np.sin(a) - zsh
                    w = 0.6 * c[2]; acc += w * np.clip(z, -0.25, 0.5); wsum += w
                obs[n] = acc / wsum
            # Bone lengths bound the depth.
            prev, pz = sh, 0.0
            for n, L in (('el', 0.29 * k_), ('wr', 0.26 * k_)):
                d2 = np.linalg.norm(J[n + k] - prev)
                lim = np.sqrt(max((L * 1.12) ** 2 - d2 ** 2, 0.003))
                z = np.clip(obs[n], pz - lim, pz + lim)
                if raised: z = np.clip(z, -0.08, 0.1 if n == 'el' else 0.16)
                if s.act == 'film': z = min(z, 0.2 if n == 'el' else 0.38)
                if not raised and not bent and w0 < 0.1: z = np.clip(z, -0.06, 0.03 if n == 'el' else 0.06)
                Z[n + k] = zsh + z; prev, pz = J[n + k], z
        # Keep the two arms of a symmetric pose together in depth.
        if abs(J['wrL'][1] - J['wrR'][1]) < 0.08 and abs(J['wrL'][0] + J['wrR'][0] - J['shL'][0] - J['shR'][0]) < 0.15 or s.act in ('film', 'clap', 'fold', 'lean', 'leanFilm'):
            for n in ('el', 'wr'):
                m = (Z[n + 'L'] + Z[n + 'R']) / 2
                for k in SIDES: Z[n + k] = 0.7 * m + 0.3 * Z[n + k]
        s.J = {n: np.array([J[n][0], J[n][1], Z[n]]) for n in J}
        if s.Q: s.align(s.Q, J, Z)
        if s.B: s.align(s.B, J, Z)

    def proj(s, yaw, p):
        a = s.ang[yaw]
        return np.array([p[0] * np.cos(a) + p[2] * np.sin(a), p[1]])

    def align(s, v, J, Z):
        d = []
        for n in ('sh', 'hip', 'kn', 'an'):
            for k in SIDES:
                if n + k in v.j and v.conf[n + k] > 0.3:
                    d.append(v.j[n + k][0] - s.proj(v.yaw, [J[n + k][0], 0, Z[n + k]])[0])
        if d: v.shift(-float(np.median(d)))

    def chain(s, k):
        sh, el, wr = s.J['sh' + k], s.J['el' + k], s.J['wr' + k]
        d = wr - el; d = d / max(np.linalg.norm(d), 1e-6)
        if s.act == 'fold': return np.array([sh, el, wr, wr + [d[0] * 0.05, d[1] * 0.05, -0.03]])   # hands tuck in
        return np.array([sh, el, wr, wr + d * 0.11 * s.k])

    # ------------------------------------------------------------ core profiles
    def profiles(s):
        F, S, k_, H = s.F, s.S, s.k, s.H
        J = s.J2
        cx_sh = (J['shL'][0] + J['shR'][0]) / 2; cx_hip = (J['hipL'][0] + J['hipR'][0]) / 2
        half_sh = np.clip((J['shL'][0] - J['shR'][0]) / 2, 0.13 * k_, 0.22 * k_)
        half_hip = np.clip((J['hipL'][0] - J['hipR'][0]) / 2, 0.07, 0.14)
        s.cx_sh, s.cx_hip, s.half_sh = cx_sh, cx_hip, half_sh
        ys = my(np.arange(CH))
        t = np.clip((ys - s.hipy) / (s.shy - s.hipy), 0, 1)
        cx = cx_hip + (cx_sh - cx_hip) * t
        up = np.clip((ys - s.shy) / max(s.nose[1] - s.shy, 0.05), 0, 1)
        cx = cx + (s.nose[0] - cx_sh) * up
        s.cx = cx

        # Arm thickness from free stretches of each arm.
        D = sdf2(F.M)
        s.rad = {}
        for k in SIDES:
            c = s.chain(k)[:, :2]
            samp = [c[i] + (c[i + 1] - c[i]) * q for i in (0, 1) for q in np.linspace(0.4 if i == 0 else 0.1, 0.9, 6)]
            r = [D[row(p[1]), col(p[0])] for p in samp if abs(p[0] - cx[row(p[1])]) > half_sh + 0.05 or p[1] > s.shy + 0.12]
            r = [q for q in r if q > 0.015]
            s.rad[k] = float(np.clip(np.median(r), 0.032, 0.06)) if len(r) > 3 else 0.042 * k_
        if abs(s.rad['L'] - s.rad['R']) > 0.012: s.rad = {k: min(s.rad.values()) + 0.004 for k in SIDES}

        # Torso half width that is surely trunk.
        arm_d = np.min([chain_dist(GRID, s.chain(k)[0:4, :2]) for k in SIDES], axis=0)
        fore_d = np.min([chain_dist(GRID, s.chain(k)[1:4, :2]) for k in SIDES], axis=0)
        # Measure the trunk where no arm touches its edge.
        hw = np.interp(t, [0, 0.35, 0.75, 1.0], [half_hip + 0.085 * k_, half_sh * 0.82, half_sh * 0.95, half_sh * 0.9])
        meas = []
        for r in range(row(s.shy - 0.15), row(s.hipy + 0.05)):
            o = nearest_run(F.M[r], col(cx[r]))
            if o is None: continue
            for e in o:
                if arm_d[r, min(e, CW - 1)] > 0.09: meas.append((abs(mx(e) - cx[r])) / hw[r])
        g = np.clip(np.median(meas), 0.85, 1.2) if len(meas) > 8 else 0.95
        hw = hw * g
        # Above the shoulders: neck and head.
        headw = (0.11 if s.sex == 'f' else 0.1) * k_
        over = ys - s.shy
        hwu = np.interp(over, [0, 0.05, 0.09, 0.14, 0.3, 0.4], [hw[row(s.shy)], 0.55 * hw[row(s.shy)], 0.065 * k_, headw, headw, headw])
        env = np.where(over > 0, hwu, hw)
        dx = np.abs(GRID[..., 0] - cx[:, None])
        inside = dx < env[:, None]
        reach = max(s.rad.values()) + 0.035
        near_arm = arm_d < reach
        # Hands and held phones reach further.
        for k in SIDES:
            c = s.chain(k)[:, :2]
            near_arm |= np.linalg.norm(GRID - c[3], axis=-1) < 0.13
        core = F.M & (inside | ~near_arm)
        core &= ~((GRID[..., 1] > H + 0.03))
        core &= ~((GRID[..., 1] > s.shy + 0.08) & (dx > 0.2 * k_))
        # Below the hips arms only matter near the hands.
        low = GRID[..., 1] < s.hipy - 0.12
        core |= F.M & low & (fore_d > 0.07)
        core = cv2.morphologyEx(core.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
        lab, n = ndi.label(core)
        if n > 1: core = lab == (np.argmax(ndi.sum(core, lab, range(1, n + 1))) + 1)
        s.core = core

        # ---- depth profile from the profile view
        zb = np.full(CH, np.nan); zf = np.full(CH, np.nan)
        ear = [S.j[n][0] for n in ('earR', 'earL') if n in S.j and S.conf[n] > 0.3]
        nose = S.j['nose'][0] if 'nose' in S.j and S.conf['nose'] > 0.4 else None
        guess_h = np.mean(ear) + 0.01 if ear else (nose - 0.1 if nose is not None else s.zsh + 0.04)
        zc_guess = np.interp(ys, [0, s.hipy, s.shy, s.nose[1]], [0, 0, s.zsh + 0.01, guess_h])
        for r in range(row(H + 0.02), CH - FOOT):
            o = nearest_run(S.M[r], col(zc_guess[r]))
            if o and o[0] - 6 <= col(zc_guess[r]) <= o[1] + 6: zb[r], zf[r] = mx(o[0]), mx(o[1])
        ok = ~np.isnan(zb); idx = np.arange(CH)
        zb = np.interp(idx, idx[ok], zb[ok]); zf = np.interp(idx, idx[ok], zf[ok])

        # Expected depth of the trunk, relative to the back edge.
        width = np.array([min(core[r].sum() / PPM, 0.5) for r in idx])
        width = ndi.uniform_filter1d(width, 9)
        fem = s.sex == 'f'
        ratio = np.interp(t, [0, 0.3, 0.7, 1], [0.68, 0.66, 0.7 if fem else 0.66, 0.56])
        exp_d = np.clip(width * ratio, 0.16 * k_, 0.3 * k_)
        # Arms seen in profile.
        sd = np.full((CH, CW), 9.0, np.float32)
        for k in SIDES:
            sd = np.minimum(sd, chain_dist(GRID, s.chain(k)[:, [2, 1]]))
        for _, ch, _ in s.arms_of(S):
            pts = [ch[n] for n in ('sh', 'el', 'wr') if n in ch]
            if len(pts) >= 2:
                if 'wr' in ch and 'el' in ch:
                    d = ch['wr'] - ch['el']; pts.append(ch['wr'] + d / max(np.linalg.norm(d), 1e-6) * 0.14)
                sd = np.minimum(sd, chain_dist(GRID, np.array(pts)))
        hit_f = np.array([sd[r, col(zf[r] - 0.02)] < 0.12 or sd[r, col(zf[r] + 0.03)] < 0.1 for r in idx])
        tight_f = np.array([sd[r, col(zf[r] - 0.01)] < 0.07 for r in idx])
        tight_b = np.array([sd[r, col(zb[r] + 0.01)] < 0.07 for r in idx])
        hit_b = np.array([sd[r, col(zb[r] + 0.02)] < 0.1 for r in idx])
        hit_f = ndi.binary_dilation(hit_f, iterations=8); hit_b = ndi.binary_dilation(hit_b, iterations=6)
        trunk = (ys > s.hipy - 0.15) & (ys < s.shy + 0.06)
        # Calibrate expected depth on clean rows.
        clean = trunk & ~hit_f & ~hit_b & (ys < s.shy - 0.08)
        bagx = 0.14 if s.bag == 'backpack' else 0.0
        cal = np.clip(np.median((zf - zb)[clean] / exp_d[clean]), 0.85, 1.08) if clean.sum() > 10 and not bagx else 1.0
        exp_d = exp_d * cal
        # Back edge: where an elbow sticks out behind, bridge over it.
        bb = trunk & hit_b & (ys > s.hipy)
        if bb.any() and (~bb & trunk).sum() > 5:
            ref = ~bb & ok
            br = np.interp(idx, idx[ref], zb[ref])
            zb = np.where(bb, np.maximum(zb, br - 0.01), zb)
        lim_f = zb + exp_d * 1.03 + bagx
        if s.act in ('lean', 'leanFilm', 'leanCheer', 'film', 'clap', 'fold'):
            lim_f = zb + exp_d + bagx
            hit_f = hit_f | (trunk & (ys > s.hipy + 0.1))
        zf = np.where(trunk & hit_f, np.minimum(zf, lim_f), zf)
        # Generated profiles are often a little turned, which overstates depth.
        over_d = np.where(trunk, np.maximum(zf - zb - (exp_d * 1.05 + bagx), 0), 0)
        zb, zf = zb + over_d * 0.4, zf - over_d * 0.6

        # Head and neck.
        head = ys >= s.shy + 0.06
        hr = row(s.nose[1] + 0.03)
        hz = guess_h
        if not (tight_f[hr] or tight_b[hr]) and 0.15 < zf[hr] - zb[hr] < 0.27: hz = (zb[hr] + zf[hr]) / 2
        elif nose is not None and not tight_f[hr]: hz = zf[hr] - 0.11 * k_
        s.hz = hz
        r0 = row(s.shy)
        c0 = (zb[r0] + zf[r0]) / 2; d0 = zf[r0] - zb[r0]
        ny = max(s.nose[1], s.shy + 0.16)
        hd = np.interp(ys, [s.shy, ny - 0.15, ny - 0.1, ny, H], [d0, 0.12 * k_, 0.18 * k_, 0.21 * k_, 0.21 * k_])
        hc = np.interp(ys, [s.shy, ny - 0.08], [c0, hz])
        neck = (ys >= s.shy) 
        lim_front = hc + hd / 2 + 0.02
        lim_back = hc - hd / 2 - (0.06 if fem else 0.02)
        zf = np.where(neck & (tight_f | hit_f) & (ys < ny - 0.1), np.minimum(zf, lim_front), zf)
        zf = np.where(neck & tight_f, np.minimum(zf, lim_front), zf)
        zb = np.where(neck & tight_b, np.maximum(zb, lim_back), zb)
        zf = np.where(head, np.minimum(zf, hc + hd / 2 + 0.03), zf)
        zb = np.where(head, np.maximum(zb, hc - hd / 2 - (0.07 if fem else 0.03)), zb)
        # Never pinch the neck shut.
        zf = np.where(neck & (ys < ny), np.maximum(zf, hc + 0.3 * hd), zf)
        zb = np.where(neck & (ys < ny), np.minimum(zb, hc - 0.3 * hd), zb)
        rawb, rawf = zb.copy(), zf.copy()
        # Legs: a stride in profile must not fatten both legs.
        legs = ys < s.hipy - 0.1
        foot = ys < 0.13
        maxd = np.interp(ys / H, [0.07, 0.2, 0.3, 0.4], [0.11, 0.13, 0.135, 0.17]) * k_
        two = np.array([len([o for o in runs(core[r]) if o[1] - o[0] > 6]) >= 2 for r in idx])
        # Trouser legs that touch in front are still two legs; a skirt stays one shape.
        s.split_y = 0.0
        gap = [ys[r] for r in idx if two[r] and 0.08 < ys[r] < s.hipy]
        if len(gap) > 4 and max(gap) > 0.12:
            g = max(gap)
            flare = width[row(g + 0.06)] / max(width[row(s.hipy)], 0.1)
            if g > s.hipy - 0.26 or flare < 1.12: s.split_y = s.hipy - 0.12
        if s.skirt: s.split_y = 0.0
        else: s.split_y = s.hipy - 0.12
        # A skirt or dress ends in a hem where the outline narrows sharply onto the legs.
        s.hem = 0.0
        if not s.split_y:
            wraw = core.sum(1) / PPM
            for r in range(row(s.hipy - 0.12), row(0.08)):
                if wraw[r - 6] > 0.3 * k_ and wraw[r + 6] < 0.8 * wraw[r - 6]:
                    seg = wraw[r - 6:r + 7]; s.hem = float(ys[r - 6 + int(np.argmax(seg < (seg[0] + seg[-1]) / 2))]); break
            if not s.hem and not any(two[row(s.hipy):row(0.15)]): s.hem = 0.14
            if s.hem and two[row(s.hipy):row(s.hem + 0.05)].sum() > 3: s.hem = 0.0   # wide trousers, not a skirt
            if s.skirt and not s.hem: s.hem = float(np.clip(max(gap) if gap else 0.45, 0.3, s.hipy - 0.2))
        legs_two = (two | (ys < s.split_y)) & ~((ys >= s.hem) & (s.hem > 0))
        mid = (zb + zf) / 2; d = zf - zb
        lim = np.where(legs_two, maxd, np.maximum(maxd, width * 0.62))
        dd = np.where(legs, np.minimum(d, lim), d)
        # One shared shift for both legs and feet keeps the ankles over the shoes.
        shin = (ys > 0.16) & (ys < 0.4)
        shift = float(np.clip(np.median(mid[shin]), -0.04, 0.04) - np.median(mid[shin]))
        c2 = np.where(legs & legs_two, np.clip(mid + shift, -0.07, 0.07), mid)
        # Taper from the pelvis into the thighs, so no ledge shows at the hips.
        rh = row(s.hipy + 0.02); hd0, hc0 = zf[rh] - zb[rh], (zf[rh] + zb[rh]) / 2
        tap = np.clip((s.hipy + 0.02 - ys) / 0.3, 0, 1); tap = tap * tap * (3 - 2 * tap)
        band_ = (ys < s.hipy + 0.02) & (ys > s.hipy - 0.28) & ~((ys >= s.hem) & (s.hem > 0))
        dd = np.where(band_, hd0 * (1 - tap) + np.minimum(d, maxd) * tap, dd)
        c2 = np.where(band_, hc0 * (1 - tap) + c2 * tap, c2)
        zb, zf = c2 - dd / 2, c2 + dd / 2
        top = row(H)
        for arr in (zb, zf): arr[:top + 3] = arr[top + 3]
        sm = lambda a: np.where(ys > s.shy + 0.1, ndi.gaussian_filter1d(ndi.median_filter(a, 5), 2), ndi.gaussian_filter1d(ndi.median_filter(a, 9), 4))
        s.zb, s.zf = sm(zb), sm(zf)
        if s.hem > 0:
            # Cloth hangs: from the hips down the skirt falls in a straight line and ends square at the hem.
            r0, r1 = row(s.hipy + 0.08), row(s.hem)
            span = np.arange(r0, min(r1 + 4, CH))
            top_ = slice(r0, r0 + 8); low_ = slice(max(r0, r1 - 16), max(r0 + 1, r1 - 4))
            c0 = float(np.mean((s.zb[top_] + s.zf[top_]) / 2)); d0 = float(np.mean(s.zf[top_] - s.zb[top_]))
            c1 = float(np.mean((rawb[low_] + rawf[low_]) / 2)); d1 = float(np.mean(rawf[low_] - rawb[low_]))
            if s.hem > 0.2:
                shin_c = float(np.mean(c2[min(r1 + 10, CH - 1):min(r1 + 24, CH)]))
                c1 = float(np.clip(0.5 * (c1 + shin_c), shin_c - 0.02, shin_c + 0.02))
            c1 = c0 + float(np.clip(c1 - c0, -0.04, 0.04))
            d1 = max(min(d1, d0 + 0.07 * k_, 0.29 * k_), d0 * 0.95)
            u = np.clip((span - r0) / max(r1 - r0, 1), 0, 1)
            cc, dd_ = c0 + (c1 - c0) * u, d0 + (d1 - d0) * u
            t_ = np.clip(np.arange(len(span)) / 12, 0, 1); t_ = t_ * t_ * (3 - 2 * t_)
            s.zb[span] = s.zb[span] * (1 - t_) + (cc - dd_ / 2) * t_; s.zf[span] = s.zf[span] * (1 - t_) + (cc + dd_ / 2) * t_
            # Ease the waist into the skirt.
            wz = slice(row(s.hipy + 0.3), row(s.hipy - 0.1)); ew = np.sin(np.linspace(0, np.pi, wz.stop - wz.start))
            for arr in (s.zb, s.zf): arr[wz] += (ndi.gaussian_filter1d(arr[wz], 10, mode='nearest') - arr[wz]) * ew
            if s.hem > 0.2:
                under = np.arange(r1 - 4, r1 + 10)
                s.legb, s.legf = sm(zb), sm(zf)
                s.legb[under], s.legf[under] = s.legb[r1 + 10], s.legf[r1 + 10]
        # Shoes from the raw profile.
        band = (ys > 0.03) & (ys < 0.09)
        heel, toe = np.percentile(rawb[band], 30) + shift, np.percentile(rawf[band], 70) + shift
        ra = row(0.17); ank = (s.zb[ra] + s.zf[ra]) / 2
        L = float(np.clip(toe - heel, 0.23 * k_, 0.26 * k_))
        heel = float(np.clip(heel, ank - 0.075 * k_, ank - 0.055 * k_))
        s.shoe = (heel, heel + L)
        low = ys < 0.14
        s.zb[low], s.zf[low] = heel, heel + L
        s.exp_d = exp_d
        if s.act == 'fold':
            # Folded forearms cross the chest; a wrist the detector lost is mirrored from the other.
            cross = {k: (s.J['wr' + k][0] - cx_sh) * SG[k] < 0 for k in SIDES}
            for k, o in (('R', 'L'), ('L', 'R')):
                if not cross[k]:
                    el = s.J['el' + k]
                    y = s.J['wr' + o][1] if cross[o] else el[1]
                    s.J['wr' + k][:2] = [cx_sh - SG[k] * 0.6 * half_sh, y + 0.02]
                    el[1] = min(el[1], y)
            for i, k in enumerate(SIDES):
                el, wr = s.J['el' + k], s.J['wr' + k]
                el[2] = s.zf[row(el[1])] - 0.1
                wr[2] = s.zf[row(wr[1])] - 0.015 + 0.01 * i
                wr[0] = cx_sh + np.clip(wr[0] - cx_sh, -0.45 * half_sh, 0.45 * half_sh)
        # Hands held in front of the chest stay outside it.
        for k in SIDES:
            if s.act == 'fold': break
            for n, push in (('el', 0.0), ('wr', 0.07)):
                p = s.J[n + k]; r = row(p[1])
                if p[2] < s.zsh - 0.04: continue   # hands behind the back
                if abs(p[0] - cx[r]) < env[r] - 0.04 and s.hipy - 0.1 < p[1] < H and (p[1] > s.J['el' + k][1] - 0.15 or n == 'el'):
                    if n == 'wr' and s.act != 'hips': p[2] = max(p[2], s.zf[r] + push)
                    if n == 'el': p[2] = max(p[2], (s.zb[r] + s.zf[r]) / 2 + 0.03)

    # ------------------------------------------------------------ volume
    def field(s, vox=0.016):
        k_ = s.k
        s.measure_head()
        pts = np.array([c for k in SIDES for c in s.chain(k)])
        ys_, xs_ = np.nonzero(s.F.M)
        lo = np.array([min(mx(xs_.min()), pts[:, 0].min()) - 0.08, -2 * vox, min(s.zb.min(), pts[:, 2].min()) - 0.1])
        hi = np.array([max(mx(xs_.max()), pts[:, 0].max()) + 0.08, max(my(ys_.min()), pts[:, 1].max()) + 0.08, max(s.zf.max(), pts[:, 2].max()) + 0.12])
        n = np.ceil((hi - lo) / vox).astype(int) + 1
        X, Y, Zc = [lo[i] + vox * np.arange(n[i]) for i in range(3)]
        s.lo, s.vox = lo, vox
        gx, gz = np.meshgrid(X, Zc, indexing='ij')
        def soften(core):
            core = ndi.gaussian_filter(core, (0.6, 1.3, 0.6))
            # Round off the ends of slices: blend with a true distance near caps.
            occ = core > 0
            d3 = (ndi.distance_transform_edt(occ) - ndi.distance_transform_edt(~occ)) * vox
            d3 = ndi.gaussian_filter(d3.astype(np.float32), 0.8)
            return np.where(np.abs(d3 - core) > 2.5 * vox, d3, 0.8 * core + 0.2 * d3).astype(np.float32)
        def section(cxx, czz, ax, az, e):
            q = ((np.abs(gx - cxx) / ax) ** e + (np.abs(gz - czz) / az) ** e) ** (1 / e)
            return (1 - q) * min(ax, az)
        core = np.full(tuple(n), -0.2, np.float32)
        skirt = np.full(tuple(n), -0.2, np.float32) if s.hem > 0 else None
        legp = s.leg_profile()
        skp = s.skirt_profile() if skirt is not None else None
        for j, y in enumerate(Y):
            if y < 0 or y > s.H + 0.03: continue
            r = row(y)
            if skirt is not None and s.hem - 0.12 < y < s.hipy + 0.08:
                # The skirt is carried past its hem and cut square after smoothing.
                rs_ = row(max(y, s.hem + 0.04))
                x0, x1, z0, z1 = skp[rs_]
                skirt[:, j, :] = section((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, 2.3)
                if s.hem <= y < s.hipy - 0.04: continue
            if legp is not None and 0.14 <= y < legp[0]:
                sl = np.full(gx.shape, -0.2, np.float32)
                for q in legp[1]:
                    cx_, ax_, cz_, az_ = q[r]
                    sl = np.maximum(sl, section(cx_, cz_, ax_, az_, 2.1))
                core[:, j, :] = sl; continue
            rs = [o for o in runs(s.core[r], 3) if o[1] - o[0] >= 3]
            if not rs: continue
            # Merge slivers into the trunk above the crotch.
            if y > s.hipy - 0.02 and len(rs) > 1:
                c = col(s.cx[r]); main = min(rs, key=lambda o: abs((o[0] + o[1]) / 2 - c) if not o[0] <= c < o[1] else -1)
                rs = [main]
            if y < 0.14 and (s.hem == 0 or s.hem > 0.2):
                # Ankles only; the shoes below are modelled.
                aw = (0.032 if y < 0.1 else 0.036) * k_
                rs = [[col(c_ - aw), col(c_ + aw)] for c_ in s.ankles()]
            elif len(rs) == 1 and y < s.split_y and rs[0][1] - rs[0][0] > 0.16 * PPM:
                a, b = rs[0]; m = (a + b) // 2; ov = int(0.012 * PPM) if y > s.hipy - 0.2 else -1
                rs = [[a, m + ov], [m - ov, b]]
            z0, z1 = (s.legb[r], s.legf[r]) if skirt is not None and hasattr(s, 'legb') and y < s.hem else (s.zb[r], s.zf[r])
            if y < 0.14: ra = row(0.16); z0, z1 = s.zb[ra], s.zf[ra]
            sl = np.full(gx.shape, -0.2, np.float32)
            for a, b in rs:
                x0, x1 = mx(a), mx(b)
                ax, az = (x1 - x0) / 2, (z1 - z0) / 2
                cxx, czz = (x0 + x1) / 2, (z0 + z1) / 2
                if y < s.hipy - 0.05 and len(rs) > 1:
                    az = min(az, max(ax * 1.15, 0.045) + max(0.0, 0.06 - 0.25 * (s.hipy - y)))
                elif y < s.hipy - 0.05:
                    az = min(az, max(ax * 0.9, 0.06))
                elif s.hipy - 0.05 <= y < s.shy + 0.05:
                    az2 = min(az, max(ax * 0.9, 0.085)) if y > s.shy - 0.12 else az
                    if s.bag == 'backpack' and y > s.hipy:
                        az2 = min(az, s.exp_d[r] / 2)
                        if az - az2 > 0.01:
                            # The pack rides on the back, narrower than the trunk.
                            pa = min(ax * 0.8, 0.15 * k_); pz = az - az2 + 0.05
                            q = ((np.abs(gx - cxx) / pa) ** 3 + (np.abs(gz - (z0 + pz)) / pz) ** 3) ** (1 / 3)
                            sl = np.maximum(sl, (1 - q) * min(pa, pz))
                        czz = z1 - az2
                    else: czz -= (az - az2) * 0.5
                    az = az2
                elif y >= s.shy + 0.05:
                    sl = np.maximum(sl, s.head_slice(section, y, cxx, ax, z0, z1)); continue
                e = 2.4 if s.hipy - 0.1 < y < s.shy else 2.1
                sl = np.maximum(sl, section(cxx, czz, ax, az, e))
            core[:, j, :] = sl
        if skirt is not None:
            # Legs reach up inside the skirt so the two join.
            j0 = int(np.searchsorted(Y, s.hem - 0.05))
            if s.hem > 0.2: core[:, j0:int(np.searchsorted(Y, s.hem + 0.1)), :] = core[:, j0:j0 + 1, :]
            # Carry the hips down into the skirt so smoothing leaves no notch at the join.
            j1 = int(np.searchsorted(Y, s.hipy - 0.04)); core[:, j1 - 5:j1, :] = np.maximum(core[:, j1 - 5:j1, :], core[:, j1:j1 + 1, :])
            both = soften(np.maximum(core, skirt))
            under = (Y < s.hem)[None, :, None]
            core = np.where(under, np.maximum(soften(core), np.minimum(both, (Y - s.hem)[None, :, None])), both).astype(np.float32)
        else: core = soften(core)

        vol = core
        shoes = s.shoes(gx, gz, Y)
        if shoes is not None:
            core = np.maximum(core, shoes); vol = np.maximum(vol, shoes)
        vol[:, Y < 0, :] = np.minimum(vol[:, Y < 0, :], -0.01)
        vol[0], vol[-1], vol[:, -1], vol[:, :, 0], vol[:, :, -1] = -0.1, -0.1, -0.1, -0.1, -0.1
        lab, m = ndi.label(vol > 0)
        if m > 1:
            keep = lab == (np.argmax(ndi.sum(vol > 0, lab, range(1, m + 1))) + 1)
            vol = np.where((lab > 0) & ~keep, -0.01, vol)
        s.vol, s.coref = vol.astype(np.float32), core
        return s.vol

    def leg_profile(s):
        """Centre and half sizes of each leg per row, smoothed so knees and calves carry no lumps."""
        top = s.hem if s.hem else s.hipy - 0.12
        if top < 0.3: return None
        r0, r1 = row(top), row(0.14)
        zb, zf = (s.legb, s.legf) if s.hem and hasattr(s, 'legb') else (s.zb, s.zf)
        A = np.full((2, CH, 2), np.nan)
        for r in range(r0, r1):
            rs = [o for o in runs(s.core[r], 3) if o[1] - o[0] >= 3]
            if not rs: continue
            c = col(s.cx_hip)
            if len(rs) == 1:
                a, b = rs[0]
                if b - a < 0.16 * PPM: continue
                m = (a + b) // 2; rs = [[a, m - 1], [m + 1, b]]
            left = [o for o in rs if (o[0] + o[1]) / 2 < c]; right = [o for o in rs if (o[0] + o[1]) / 2 >= c]
            for i, side in enumerate((left, right)):
                if side:
                    o = max(side, key=lambda q: q[1] - q[0]); A[i, r] = mx((o[0] + o[1]) / 2), (o[1] - o[0]) / PPM / 2
        idx = np.arange(r0, r1); ys = my(idx)
        if min(np.isfinite(A[:, idx, 0]).sum(1)) < len(idx) * 0.6: return None
        out = []
        for i in (0, 1):
            ok = np.isfinite(A[i, idx, 0])
            sm = lambda v, g: ndi.gaussian_filter1d(ndi.median_filter(v, 11, mode='nearest'), g, mode='nearest')
            cx_ = sm(np.interp(idx, idx[ok], A[i, idx[ok], 0]), 5); ax_ = sm(np.interp(idx, idx[ok], A[i, idx[ok], 1]), 4)
            # Ease into the ankle above the shoe.
            w = np.clip((0.22 - ys) / 0.08, 0, 1)
            cx_ = cx_ * (1 - w) + s.ankles()[i] * w; ax_ = ax_ * (1 - w) + 0.036 * s.k * w
            az_ = np.minimum((zf[idx] - zb[idx]) / 2, np.maximum(ax_ * 1.15, 0.045) + np.maximum(0.0, 0.06 - 0.25 * (s.hipy - ys)))
            az_ = ndi.gaussian_filter1d(az_, 4, mode='nearest')
            q = np.zeros((CH, 4)); q[idx] = np.c_[cx_, ax_, (zb[idx] + zf[idx]) / 2, az_]; q[r1:] = q[r1 - 1]
            out.append(q)
        return top, out

    def skirt_profile(s):
        """Smoothed outline of the skirt per row."""
        r0, r1 = row(s.hipy + 0.1), row(s.hem + 0.03)
        idx = np.arange(r0, r1); A = np.full((len(idx), 2), np.nan)
        for i, r in enumerate(idx):
            o = max(runs(s.core[r], 3), key=lambda q: q[1] - q[0], default=None) if my(r) > s.hipy - 0.02 else nearest_run(s.core[r], col(s.cx[r]))
            if o: A[i] = mx((o[0] + o[1]) / 2), (o[1] - o[0]) / PPM / 2
        ok = np.isfinite(A[:, 0])
        # Hands resting on the skirt notch its outline; bridge over them.
        ys = my(idx)
        for k in SIDES:
            wr = s.J['wr' + k][1]
            hid = (ys < wr + 0.03) & (ys > wr - 0.24 * s.k)
            if (ok & ~hid & (ys < wr)).sum() > 4 and (ok & ~hid & (ys > wr)).sum() > 4: ok = ok & ~hid
        c, a = [np.interp(idx, idx[ok], A[ok, j]) for j in (0, 1)]
        # Cloth falls from the hips without tucking back in.
        below = ys < s.hipy - 0.05
        a[below] = np.maximum(a[below], np.maximum.accumulate(a[below]) - 0.012)
        c, a = [ndi.gaussian_filter1d(ndi.median_filter(q, 9, mode='nearest'), 6, mode='nearest') for q in (c, a)]
        out = np.zeros((CH, 4)); out[idx] = np.c_[c - a, c + a, s.zb[idx], s.zf[idx]]
        out[r1:] = out[r1 - 1]; out[:r0] = out[r0]
        return out

    def head_slice(s, section, y, cxx, ax, z0, z1):
        """Neck, jaw and skull on an anatomical template, sized by the measured outline. Extra width is hair behind the cheeks."""
        K, fem = s.k, s.sex == 'f'
        tall = float(np.clip(s.H - (s.nose[1] - 0.125 * K), 0.225 * K, 0.27 * K))
        u = (s.H - y) / tall   # 0 at the crown, 1 at the chin
        front = s.face_z
        neck_w = (0.052 if fem else 0.06) * K
        if u > 1.0:
            # Shoulders slope up into the neck.
            t = np.clip((y - s.shy - 0.05) / max(s.H - tall - s.shy - 0.05, 0.02), 0, 1)
            w = max(min(ax, neck_w + (1 - t) * 0.16 * K), neck_w)
            d = max(min((z1 - z0) / 2, (0.058 + 0.04 * (1 - t)) * K), 0.05 * K)
            out = section(cxx + (s.nose[0] - cxx) * t, (z0 + z1) / 2 * (1 - t) + (front - 0.12 * K) * t, w, d, 2.3)
            if fem and ax > neck_w + 0.02 * K: out = np.maximum(out, section(cxx, front - 0.15 * K, min(ax, 0.11 * K), 0.06 * K, 2.2))
            return out
        U = [0, 0.06, 0.15, 0.3, 0.5, 0.68, 0.82, 0.93, 1.0]
        W = np.interp(u, U, [0.02, 0.05, 0.068, 0.078, 0.077, 0.072, 0.065, 0.052, 0.036]) * K * s.head_k
        D = np.interp(u, U, [0.025, 0.06, 0.085, 0.098, 0.1, 0.095, 0.082, 0.065, 0.045]) * K * s.head_k
        F = front - np.interp(u, U, [0.075, 0.04, 0.015, 0.005, 0.0, 0.003, 0.01, 0.02, 0.04]) * K
        out = section(s.nose[0], F - D, W, D, 2.3)
        if u > 0.7: out = np.maximum(out, section(s.nose[0], front - 0.12 * K, neck_w, 0.055 * K, 2.0))
        if 0.45 < u < 0.65: out = np.maximum(out, section(s.nose[0], F - 0.005, 0.014 * K, 0.016 * K, 2.0))
        if fem and ax > W + 0.008 and u > 0.1:
            out = np.maximum(out, section(cxx, F - D - 0.03 * K, min(ax, W + 0.03 * K), D * 0.85, 2.2))
        elif z0 < F - 2 * D - 0.02 and u > 0.2:
            out = np.maximum(out, section(s.nose[0], (z0 + F - D) / 2, W * 0.6, (F - D - z0) / 2, 2.0))
        return out

    def measure_head(s):
        K = s.k; band = slice(row(s.H - 0.05 * K), row(s.H - 0.12 * K))
        w = np.median(s.core[band].sum(1)) / PPM / 2
        s.head_k = float(np.clip(w / (0.078 * K), 0.95, 1.1))
        s.face_z = float(np.median(s.zf[row(s.nose[1] + 0.06):row(s.nose[1] - 0.02)]))
        s.hz = s.face_z - 0.1 * K * s.head_k

    def ankles(s):
        if not hasattr(s, '_ank'):
            cxs = []
            for k in SIDES:
                ax_ = s.J2['an' + k][0]
                o = nearest_run(s.F.M[row(0.15)], col(ax_))
                if o and o[1] - o[0] < 0.16 * PPM: ax_ = float(mx((o[0] + o[1]) / 2))
                cxs.append(ax_)
            if cxs[1] - cxs[0] < 0.09: m = sum(cxs) / 2; cxs = [m - 0.05, m + 0.05]
            s._ank = cxs
        return s._ank

    def shoes(s, gx, gz, Y):
        """Two shoes pointing forward, as long as the profile shows, with flat soles and sloping insteps."""
        k_ = s.k; heel, toe = s.shoe; L = toe - heel
        cols = np.nonzero(s.F.M[row(0.12):row(0.0)].any(0))[0]
        if not len(cols): return None
        cxs = []
        for k in SIDES:
            ax_ = s.J2['an' + k][0]
            o = nearest_run(s.F.M[row(0.15)], col(ax_))
            if o and o[1] - o[0] < 0.16 * PPM: ax_ = float(mx((o[0] + o[1]) / 2))
            cxs.append(ax_)
        if cxs[1] - cxs[0] < 0.09: m = sum(cxs) / 2; cxs = [m - 0.05, m + 0.05]
        out = np.full((len(gx), len(Y), gx.shape[1]), -0.2, np.float32)
        t = np.clip((gz - heel) / L, 0, 1)
        half = np.interp(t, [0, 0.2, 0.45, 0.72, 1], [0.03, 0.034, 0.036, 0.046, 0.036]) * k_
        top = np.interp(t, [0, 0.25, 0.4, 0.65, 0.85, 1], [0.07, 0.095, 0.09, 0.062, 0.048, 0.035]) * k_
        for c in cxs:
            q = ((np.abs(gx - c) / half) ** 2.6 + (np.abs(gz - (heel + toe) / 2) / (L / 2)) ** 3) ** (1 / 2.8)
            plan = (1 - q) * 0.06
            for j in np.nonzero((Y >= 0) & (Y < 0.14 * k_))[0]:
                out[:, j, :] = np.maximum(out[:, j, :], np.minimum(plan, top - Y[j]))
        return out

    def sample(s, f, p):
        return ndi.map_coordinates(f, ((p - s.lo) / s.vox).T, order=1, mode='nearest')


def surface_nets(f, lo, vox):
    """Closed quad mesh of the zero level of f (positive inside), as triangles."""
    ins = f > 0
    nx, ny, nz = f.shape
    cnt = np.zeros((nx - 1, ny - 1, nz - 1), np.int8)
    for i in (0, 1):
        for j in (0, 1):
            for k in (0, 1): cnt += ins[i:nx - 1 + i, j:ny - 1 + j, k:nz - 1 + k]
    cells = np.argwhere((cnt > 0) & (cnt < 8))
    vid = -np.ones(cnt.shape, np.int32); vid[tuple(cells.T)] = np.arange(len(cells))
    acc = np.zeros((len(cells), 3)); num = np.zeros(len(cells))
    corners = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    val = {c: f[tuple((cells + c).T)] for c in corners}
    for a in corners:
        for ax in range(3):
            if a[ax]: continue
            b = list(a); b[ax] = 1; b = tuple(b)
            va, vb = val[a], val[b]; e = (va > 0) != (vb > 0)
            t = va[e] / (va[e] - vb[e])
            acc[e] += np.array(a) + t[:, None] * (np.array(b) - np.array(a)); num[e] += 1
    V = lo + (cells + acc / num[:, None]) * vox
    quads = []
    for ax in range(3):
        u, w = (ax + 1) % 3, (ax + 2) % 3
        sl0 = [slice(1, -1)] * 3; sl1 = [slice(1, -1)] * 3
        sl0[ax] = slice(0, -1); sl1[ax] = slice(1, None)
        A, B = ins[tuple(sl0)], ins[tuple(sl1)]
        E = np.argwhere(A != B); flip = ~A[tuple(E.T)]
        E[:, u] += 1; E[:, w] += 1
        q = []
        for du, dw in ((-1, -1), (0, -1), (0, 0), (-1, 0)):
            o = E.copy(); o[:, u] += du; o[:, w] += dw; q.append(vid[tuple(o.T)])
        q = np.stack(q, 1); q[flip] = q[flip][:, ::-1]
        quads.append(q)
    Q = np.concatenate(quads)
    T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
    return V, T
