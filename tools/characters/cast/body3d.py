"""Fit a closed 3D body to the front, three-quarter, profile and rear views of one posed person.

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
    def __init__(s, views, act, sex='m', spare=None):
        s.views, s.act, s.sex, s.bag, s.spare, s.borrowed = views, act, sex, None, spare, None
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
        for n in ('sh', 'hip'):   # keep pairs plausible
            if J[n + 'L'][0] < J[n + 'R'][0]: J[n + 'L'], J[n + 'R'] = J[n + 'R'], J[n + 'L']
        s.nose = F.j.get('nose', (J['shL'] + J['shR']) / 2 + [0, 0.11 * H]).copy()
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
        return np.array([sh, el, wr, wr + d * 0.11 * s.k])

    def hidden_head(s, v):
        """True when an arm crosses the head in this profile."""
        n = v.J.get('nose')
        if n is None: return False
        u = v.src['ppm']
        c = n + [-0.1 * u, -0.02 * u]
        for k in SIDES:
            pts = [v.J[q + k] for q in ('sh', 'el', 'wr') if q + k in v.J]
            if len(pts) >= 2 and chain_dist(c[None], np.array(pts))[0] < 0.11 * u: return True
        return False

    def uncover_head(s):
        """When a raised arm hides the head in profile, borrow the head from the same person's other pose."""
        S, O = s.S, s.spare
        if O is None or not s.hidden_head(S) or s.hidden_head(O) or 'nose' not in O.J: return
        O.place(S.scale, O.src['o'][0])
        du = S.j['nose'][0] - O.j['nose'][0]
        dy = np.clip(S.j['nose'][1] - O.j['nose'][1], -0.03, 0.03)
        M = np.float32([[1, 0, du * PPM], [0, 1, -dy * PPM]])
        C = cv2.warpAffine(O.C, M, (CW, CH), borderMode=cv2.BORDER_REPLICATE); A = cv2.warpAffine(O.A, M, (CW, CH))
        ny, nx = O.j['nose'][1] + dy, S.j['nose'][0]
        reg = (GRID[..., 1] > ny - 0.13) & (GRID[..., 1] < ny + 0.2) & (GRID[..., 0] > nx - 0.3) & (GRID[..., 0] < nx + 0.06)
        w = cv2.GaussianBlur(reg.astype(np.float32), (0, 0), 2)
        S.armC, S.armM = S.C, S.M
        S.C = (S.C * (1 - w[..., None]) + C * w[..., None]).astype(np.float32)
        S.A = np.where(reg, A, S.A).astype(np.float32); S.M = S.A > 0.5
        for q in ('nose', 'earL', 'earR'):
            if q in O.j: S.j[q] = O.j[q] + [du, dy]; S.conf[q] = O.conf[q]
            else: S.j.pop(q, None)
        s.borrowed = reg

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
        g = np.clip(np.median(meas), 0.85, 1.35) if len(meas) > 8 else 1.0
        hw = hw * g
        # Above the shoulders: neck and head.
        headw = 0.115 * k_
        over = ys - s.shy
        hwu = np.interp(over, [0, 0.05, 0.09, 0.14, 0.3, 0.4], [hw[row(s.shy)], 0.6 * hw[row(s.shy)], 0.075 * k_, headw, headw, headw])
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

        s.uncover_head()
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
        ratio = np.interp(t, [0, 0.3, 0.7, 1], [0.72, 0.74, 0.72 if fem else 0.68, 0.6])
        exp_d = np.clip(width * ratio, 0.17 * k_, 0.36 * k_)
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
        if s.borrowed is not None: sd = np.where(s.borrowed, 9.0, sd)
        hit_f = np.array([sd[r, col(zf[r] - 0.02)] < 0.12 or sd[r, col(zf[r] + 0.03)] < 0.1 for r in idx])
        tight_f = np.array([sd[r, col(zf[r] - 0.01)] < 0.07 for r in idx])
        tight_b = np.array([sd[r, col(zb[r] + 0.01)] < 0.07 for r in idx])
        hit_b = np.array([sd[r, col(zb[r] + 0.02)] < 0.1 for r in idx])
        hit_f = ndi.binary_dilation(hit_f, iterations=8); hit_b = ndi.binary_dilation(hit_b, iterations=6)
        trunk = (ys > s.hipy - 0.15) & (ys < s.shy + 0.06)
        # Calibrate expected depth on clean rows.
        clean = trunk & ~hit_f & ~hit_b & (ys < s.shy - 0.08)
        # A pack shows as extra depth behind the back between waist and shoulders.
        mid_t = (t > 0.3) & (t < 0.8)
        bulge = np.median(zb[row(s.hipy):row(s.hipy) + 8]) - np.median(zb[mid_t])
        if bulge > 0.07 and np.median((zf - zb)[mid_t]) > 1.3 * np.median(exp_d[mid_t]) and s.act != 'hips' and not s.act.startswith('lean'):
            s.bag = 'backpack'
        bagx = 0.14 if s.bag == 'backpack' else 0.0
        cal = np.clip(np.median((zf - zb)[clean] / exp_d[clean]), 0.8, 1.15) if clean.sum() > 10 and not bagx else 1.0
        exp_d = exp_d * cal
        # Back edge: where an elbow sticks out behind, bridge over it.
        bb = trunk & hit_b & (ys > s.hipy)
        if bb.any() and (~bb & trunk).sum() > 5:
            ref = ~bb & ok
            br = np.interp(idx, idx[ref], zb[ref])
            zb = np.where(bb, np.maximum(zb, br - 0.01), zb)
        lim_f = zb + exp_d * 1.08 + bagx
        if s.act in ('lean', 'leanFilm', 'leanCheer', 'film', 'clap', 'fold'):
            lim_f = zb + exp_d * 1.05 + bagx
            hit_f = hit_f | (trunk & (ys > s.hipy + 0.1))
        zf = np.where(trunk & hit_f, np.minimum(zf, lim_f), zf)
        # Generated profiles are often a little turned, which overstates depth.
        over_d = np.where(trunk, np.maximum(zf - zb - (exp_d * 1.12 + bagx), 0), 0)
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
        hd = np.interp(ys, [s.shy, ny - 0.15, ny - 0.1, ny, H], [d0, 0.14 * k_, 0.2 * k_, 0.23 * k_, 0.23 * k_])
        hc = np.interp(ys, [s.shy, ny - 0.08], [c0, hz])
        neck = (ys >= s.shy) 
        lim_front = hc + hd / 2 + 0.02
        lim_back = hc - hd / 2 - (0.06 if fem else 0.02)
        zf = np.where(neck & (tight_f | hit_f) & (ys < ny - 0.1), np.minimum(zf, lim_front), zf)
        zf = np.where(neck & tight_f, np.minimum(zf, lim_front), zf)
        zb = np.where(neck & tight_b, np.maximum(zb, lim_back), zb)
        zf = np.where(head, np.minimum(zf, hc + hd / 2 + 0.07), zf)
        zb = np.where(head, np.maximum(zb, hc - hd / 2 - 0.1), zb)
        # Never pinch the neck shut.
        zf = np.where(neck & (ys < ny), np.maximum(zf, hc + 0.3 * hd), zf)
        zb = np.where(neck & (ys < ny), np.minimum(zb, hc - 0.3 * hd), zb)
        # Legs: a stride in profile must not fatten both legs.
        legs = ys < s.hipy - 0.1
        foot = ys < 0.13
        maxd = np.interp(ys / H, [0.07, 0.2, 0.3, 0.45], [0.12, 0.14, 0.15, 0.22]) * k_
        two = np.array([len([o for o in runs(core[r]) if o[1] - o[0] > 6]) >= 2 for r in idx])
        # Trouser legs that touch in front are still two legs; a skirt stays one shape.
        s.split_y = 0.0
        gap = [ys[r] for r in idx if two[r] and 0.08 < ys[r] < s.hipy]
        if len(gap) > 4 and max(gap) > 0.12:
            g = max(gap)
            flare = width[row(g + 0.06)] / max(width[row(s.hipy)], 0.1)
            if g > s.hipy - 0.26 or flare < 1.12: s.split_y = s.hipy - 0.14
        legs_two = two | (ys < s.split_y)
        mid = (zb + zf) / 2; d = zf - zb
        lim = np.where(legs_two, maxd, np.maximum(maxd, width * 0.56))
        lim = np.where(foot, 0.30 * k_, lim)
        dd = np.where(legs, np.minimum(d, lim), d)
        c2 = np.where(legs & legs_two, np.clip(mid, -0.06, 0.06), mid)
        c2 = np.where(legs & foot & two, np.clip(mid, -0.02, 0.08), c2)
        zb, zf = c2 - dd / 2, c2 + dd / 2
        top = row(H)
        for arr in (zb, zf): arr[:top + 3] = arr[top + 3]
        sm = lambda a: np.where(ys > s.shy + 0.1, ndi.gaussian_filter1d(ndi.median_filter(a, 5), 2), ndi.gaussian_filter1d(ndi.median_filter(a, 9), 4))
        s.zb, s.zf = sm(zb), sm(zf)
        s.exp_d = exp_d
        # Hands held in front of the chest stay outside it.
        for k in SIDES:
            for n, push in (('el', 0.0), ('wr', 0.03)):
                p = s.J[n + k]; r = row(p[1])
                if p[2] < s.zsh - 0.04: continue   # hands behind the back
                if abs(p[0] - cx[r]) < env[r] - 0.04 and s.hipy - 0.1 < p[1] < H and (p[1] > s.J['el' + k][1] - 0.15 or n == 'el'):
                    if n == 'wr' and s.act != 'hips': p[2] = max(p[2], s.zf[r] + push)
                    if n == 'el': p[2] = max(p[2], (s.zb[r] + s.zf[r]) / 2 + 0.03)

    # ------------------------------------------------------------ volume
    def field(s, vox=0.016):
        k_ = s.k
        pts = np.array([c for k in SIDES for c in s.chain(k)])
        ys_, xs_ = np.nonzero(s.F.M)
        lo = np.array([min(mx(xs_.min()), pts[:, 0].min()) - 0.08, -2 * vox, min(s.zb.min(), pts[:, 2].min()) - 0.1])
        hi = np.array([max(mx(xs_.max()), pts[:, 0].max()) + 0.08, max(my(ys_.min()), pts[:, 1].max()) + 0.08, max(s.zf.max(), pts[:, 2].max()) + 0.12])
        n = np.ceil((hi - lo) / vox).astype(int) + 1
        X, Y, Zc = [lo[i] + vox * np.arange(n[i]) for i in range(3)]
        s.lo, s.vox = lo, vox
        gx, gz = np.meshgrid(X, Zc, indexing='ij')
        core = np.full(tuple(n), -0.2, np.float32)
        for j, y in enumerate(Y):
            if y < 0 or y > s.H + 0.03: continue
            r = row(y)
            rs = [o for o in runs(s.core[r], 3) if o[1] - o[0] >= 3]
            if not rs: continue
            # Merge slivers into the trunk above the crotch.
            if y > s.hipy - 0.02 and len(rs) > 1:
                c = col(s.cx[r]); main = min(rs, key=lambda o: abs((o[0] + o[1]) / 2 - c) if not o[0] <= c < o[1] else -1)
                rs = [main]
            if len(rs) == 1 and y < s.split_y and rs[0][1] - rs[0][0] > 0.16 * PPM:
                a, b = rs[0]; m = (a + b) // 2; ov = int(0.012 * PPM)
                rs = [[a, m + ov], [m - ov, b]]
            z0, z1 = s.zb[r], s.zf[r]
            sl = np.full(gx.shape, -0.2, np.float32)
            for a, b in rs:
                x0, x1 = mx(a), mx(b)
                ax, az = (x1 - x0) / 2, (z1 - z0) / 2
                cxx, czz = (x0 + x1) / 2, (z0 + z1) / 2
                if y < s.hipy - 0.05 and len(rs) > 1:
                    az = min(az, max(ax * (2.6 if y < 0.12 else 1.25), 0.05))
                    if y < 0.12: czz = z0 + az if (z1 - z0) / 2 - az < 0.03 else czz
                elif s.hipy - 0.05 <= y < s.shy + 0.05:
                    az2 = min(az, max(ax * 1.15, 0.1))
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
                elif y >= s.shy + 0.05 and az > min(ax * 1.45, 0.115 * k_):
                    # Hair behind the skull stays narrower than the skull.
                    a1 = min(ax * 1.35, 0.11 * k_); c1 = z1 - a1
                    q = ((np.abs(gx - cxx) / (ax * 0.75)) ** 2 + (np.abs(gz - czz) / az) ** 2) ** 0.5
                    sl = np.maximum(sl, (1 - q) * ax * 0.75); az, czz = a1, c1
                e = 2.5 if s.hipy - 0.1 < y < s.shy else 2.1
                q = ((np.abs(gx - cxx) / ax) ** e + (np.abs(gz - czz) / az) ** e) ** (1 / e)
                sl = np.maximum(sl, (1 - q) * min(ax, az))
            core[:, j, :] = sl
        core = ndi.gaussian_filter(core, (1.0, 2.2, 1.0))
        # Round off the ends of slices: blend with a true distance near caps.
        occ = core > 0
        d3 = (ndi.distance_transform_edt(occ) - ndi.distance_transform_edt(~occ)) * vox
        d3 = ndi.gaussian_filter(d3.astype(np.float32), 0.8)
        core = np.where(np.abs(d3 - core) > 2.5 * vox, d3, 0.65 * core + 0.35 * d3).astype(np.float32)

        P = np.stack(np.meshgrid(X, Y, Zc, indexing='ij'), -1).astype(np.float32)
        # Front silhouette distance on the grid.
        fd = sdf2(s.F.M)
        cc = np.clip(CW / 2 + X * PPM, 0, CW - 1); rr = np.clip(CH - FOOT - Y * PPM, 0, CH - 1)
        R_, C_ = np.meshgrid(rr, cc, indexing='ij')
        f2 = ndi.map_coordinates(fd, [R_, C_], order=1).T[:, :, None]   # x, y, 1
        arms = {}
        for k in SIDES:
            c = s.chain(k).astype(np.float32); rad = s.rad[k]
            a = np.full(tuple(n), -0.2, np.float32)
            c = c.copy(); c[0, 0] -= SG[k] * 0.03; c[0, 1] -= 0.025
            for i, (r0, r1) in enumerate(((1.0, 0.95), (0.95, 0.75), (0.9, 0.75))):
                d, t = seg_dist(P, c[i], c[i + 1])
                a = np.maximum(a, (r0 + (r1 - r0) * t) * rad - d)
            # Trim to the front outline but keep a solid spine.
            arms[k] = np.maximum(np.minimum(a + 0.008, f2 + 0.004), a - 0.012)
        # Leftovers of the front outline near the hands (fingers, phones) at hand depth.
        extra = np.full(tuple(n), -0.2, np.float32)
        for k in SIDES:
            c = s.chain(k).astype(np.float32)
            d, t = seg_dist(P[..., :2], c[2, :2], c[3, :2] + (c[3, :2] - c[2, :2]) * 0.6)
            zc = c[2, 2] + (c[3, 2] - c[2, 2]) * t
            # Only raised hands keep their fingers; elsewhere a stray slab reads as a second hand.
            if c[2, 1] < s.shy: continue
            slab = np.minimum(f2, np.minimum(0.06 - d, 0.02 - np.abs(P[..., 2] - zc)))
            extra = np.maximum(extra, np.where(core > -0.03, -0.2, slab))
        vol = core
        for a in (arms['R'], arms['L'], extra):
            h = np.clip(0.5 + 0.5 * (a - vol) / 0.03, 0, 1)
            vol = vol + (a - vol) * h + 0.03 * h * (1 - h) * 0.5
        vol[:, Y < 0, :] = np.minimum(vol[:, Y < 0, :], -0.01)
        vol[0], vol[-1], vol[:, -1], vol[:, :, 0], vol[:, :, -1] = -0.1, -0.1, -0.1, -0.1, -0.1
        lab, m = ndi.label(vol > 0)
        if m > 1:
            keep = lab == (np.argmax(ndi.sum(vol > 0, lab, range(1, m + 1))) + 1)
            vol = np.where((lab > 0) & ~keep, -0.01, vol)
        s.vol, s.coref, s.armf = vol.astype(np.float32), core, arms
        return s.vol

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
