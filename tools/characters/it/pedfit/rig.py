"""Re-poses a fitted standing body into the canonical bind pose of src/world/crowds/people/rig.ts and skins it."""
import numpy as np
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix
from body3d import SIDES, SG, row, seg_dist, PPM

PELVIS, SPINE, CHEST, NECK, HEAD = range(5)
ARM = {'L': 5, 'R': 8}
LEG = {'L': 11, 'R': 15}
HIP_X, HIP_Y, KNEE_Y, ANKLE_Y = 0.09, 0.9, 0.49, 0.08
SHO_X, SHO_Y, SHO_Z, UPPER, FORE = 0.178, 1.385, 0.012, 0.285, 0.25
SKIRT = 30   # marker bone: cloth shared by both thighs


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def unit(v): return v / max(np.linalg.norm(v), 1e-9)


def turn(a, b):
    """Rotation matrix taking unit a onto unit b."""
    v = np.cross(a, b); c = a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def adjacency(V, T):
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(len(V),) * 2).tocsr()
    A.data[:] = 1
    return A


class Rig:
    """Everything is worked out in fitted orientation (left at +x, facing +z) and turned at the end."""

    def __init__(s, b, V, part):
        s.b = b
        H = b.H
        # Uniform scale that respects both stature and shoulder height.
        s.k = k = 0.5 * (1.7 / H) + 0.5 * (SHO_Y / b.shy)
        hip = float(np.clip(b.hipy * k, HIP_Y - 0.04, HIP_Y + 0.04))
        sh = float(np.clip(b.shy * k, SHO_Y - 0.04, SHO_Y + 0.04))
        knee = ANKLE_Y + (hip - ANKLE_Y) * (KNEE_Y - ANKLE_Y) / (HIP_Y - ANKLE_Y)
        s.src = np.array([-1, 0, ANKLE_Y, knee, hip, sh, sh + 1.0])
        s.dst = np.array([-1, 0, ANKLE_Y, KNEE_Y, HIP_Y, SHO_Y, SHO_Y + 1.0])
        s.height = float(np.interp(H * k, s.src, s.dst))
        s.cx = (b.cx_hip + b.cx_sh) / 2
        band = slice(row(b.shy - 0.1), row(b.hipy))
        front = np.median(b.zf[band]); depth = np.median(np.minimum(b.zf[band] - b.zb[band], b.exp_d[band] * 1.05))
        s.cz = 0.5 * (front - depth / 2) + 0.5 * float(np.median(((b.zb + b.zf) / 2)[row(b.hipy - 0.1):row(b.hipy - 0.3)]))
        s.hem = float(np.interp(b.hem * k, s.src, s.dst)) if b.hem > 0 else 0.0

        # Leg axes measured on the trunk mesh.
        P = s.base(V[part == 0])
        s.ys = np.linspace(0.05, 0.85, 33)
        s.legs = {}
        for side in SIDES:
            sg = SG[side]; xs = np.full(len(s.ys), np.nan); zs = xs.copy()
            for i, y in enumerate(s.ys):
                m = (np.abs(P[:, 1] - y) < 0.03) & (P[:, 0] * sg > 0.01)
                if m.sum() > 3:
                    xs[i] = (P[m, 0].min() + P[m, 0].max()) / 2; zs[i] = (P[m, 2].min() + P[m, 2].max()) / 2
            ok = ~np.isnan(xs)
            if ok.sum() < 3: xs[:] = sg * HIP_X; zs[:] = 0; ok[:] = True
            xs = np.interp(s.ys, s.ys[ok], xs[ok]); zs = np.interp(s.ys, s.ys[ok], zs[ok])
            # Shoes reach forward; keep the ankle's axis under them.
            i0 = np.searchsorted(s.ys, 0.17); xs[:i0] = xs[i0]; zs[:i0] = zs[i0]
            if s.hem:
                i1 = min(np.searchsorted(s.ys, max(s.hem - 0.06, 0.2)), len(s.ys) - 1)
                xs[i1:] = xs[i1] if s.hem > 0.25 else sg * HIP_X; zs[i1:] = zs[i1] if s.hem > 0.25 else 0
            xs = ndi.gaussian_filter1d(xs, 2); zs = ndi.gaussian_filter1d(zs, 3)
            dx, dz = np.clip(sg * HIP_X - xs, -0.08, 0.08), np.clip(-zs, -0.05, 0.05)
            # The ankle joint sits a heel's length ahead of the back of the shoe.
            heel = (b.shoe[0] - s.cz) * k
            w = ss(0.45, 0.15, s.ys)
            dz = dz * (1 - w) + np.clip(-0.06 - heel, -0.08, 0.08) * w
            s.legs[side] = (dx, dz)

        # Arms.
        s.arms = {}
        own = []
        for side in SIDES:
            sg = SG[side]
            S0, E0, W0 = s.base(np.array([b.J[n + side] for n in ('sh', 'el', 'wr')]))
            own.append(S0[0] * sg)
            S1 = np.array([sg * SHO_X, SHO_Y, -SHO_Z]); E1 = S1 - [0, UPPER, 0]; W1 = E1 - [0, FORE, 0]
            segs = []
            for a0, b0, a1, b1 in ((S0, E0, S1, E1), (E0, W0, E1, W1)):
                d = b0 - a0; L = np.linalg.norm(d); d = d / L
                segs.append((a0, a1, d, turn(d, np.array([0, -1.0, 0])), np.clip(np.linalg.norm(b1 - a1) / L, 0.8, 1.25), L))
            s.arms[side] = (S0, E0, W0, S1, E1, W1, segs)
        # How far this body's shoulders sit outside the canonical ones.
        s.shoulder = float(np.clip(np.mean(own) - SHO_X, -0.03, 0.03))

    def base(s, V):
        P = np.array(V, float).copy()
        P[:, 0] = (P[:, 0] - s.cx) * s.k; P[:, 2] = (P[:, 2] - s.cz) * s.k
        P[:, 1] = np.interp(P[:, 1] * s.k, s.src, s.dst)
        return P

    def trunk(s, P):
        out = P.copy(); y = P[:, 1]
        fade = ss(0.92, 0.72, y)
        # A skirt hangs straight; only the legs below it move onto the rig's axes.
        if s.hem: fade = ss(s.hem + 0.02, s.hem - 0.12, y)
        left = ss(-0.03, 0.03, P[:, 0])
        if s.hem: left = np.where(y > s.hem - 0.01, ss(-0.12, 0.12, P[:, 0]), left)
        for side, w in (('L', left), ('R', 1 - left)):
            dx, dz = s.legs[side]
            out[:, 0] += w * fade * np.interp(y, s.ys, dx); out[:, 2] += w * fade * np.interp(y, s.ys, dz)
        return out

    def arm(s, side, P, N):
        S0, E0, W0, S1, E1, W1, segs = s.arms[side]
        res = []
        for j, (a0, a1, d, R, f, L) in enumerate(segs):
            r = P - a0; al = r @ d
            # Beyond the wrist the hand keeps its length.
            al2 = np.where(al > L, L * f + (al - L), np.where(al < 0, al, al * f)) if j else np.where(al < 0, al, al * f)
            res.append((a1 + (r + np.outer(al2 - al, d)) @ R.T, N @ R.T))
        t = ss(-0.04, 0.04, (P - E0) @ unit(segs[0][2] + segs[1][2]))[:, None]
        return res[0][0] * (1 - t) + res[1][0] * t, res[0][1] * (1 - t) + res[1][1] * t

    def __call__(s, V, N, T, part):
        """Returns bind positions, normals (canonical frame), and skin (bone a, bone b, weight of b)."""
        P = s.base(V); Q = s.trunk(P); M = N.copy()
        W = np.zeros((len(V), 19))
        y, x = Q[:, 1], Q[:, 0]
        # Trunk chain.
        cuts = [(SPINE, 0.97, 1.10), (CHEST, 1.13, 1.27), (NECK, 1.41, 1.48), (HEAD, 1.49, 1.55)]
        rest = np.ones(len(V)); prev = PELVIS
        for bone, a, c in cuts:
            t = ss(a, c, y); W[:, prev] += rest * (1 - t); rest = rest * t; prev = bone
        W[:, prev] += rest
        # Legs take over below the hips.
        lw = ss(0.97, 0.80, y)
        side = np.where(x >= 0, 1.0, 0.0)
        if s.hem: side = np.where(y > s.hem - 0.015, ss(-0.13, 0.13, x), side)
        else: side = np.where(y > 0.80, ss(-0.05, 0.05, x), side)
        W *= (1 - lw)[:, None]
        kn = ss(KNEE_Y + 0.08, KNEE_Y - 0.08, y); an = np.maximum(ss(ANKLE_Y + 0.04, ANKLE_Y + 0.005, y), ss(0.07, 0.11, Q[:, 2]) * ss(0.16, 0.12, y))
        toe = ss(0.11, 0.16, Q[:, 2]) * an
        for sd, w in (('L', side), ('R', 1 - side)):
            o = LEG[sd]; g = lw * w
            W[:, o] += g * (1 - kn); W[:, o + 1] += g * kn * (1 - an); W[:, o + 2] += g * an * (1 - toe); W[:, o + 3] += g * toe
        # Shoulders of the trunk follow the arm a little.
        for sd in SIDES:
            S0 = s.arms[sd][0]
            d = np.linalg.norm((P - S0) * [1, 1.2, 0.8], axis=1)
            a = 0.35 * ss(0.11, 0.03, d) * ss(0.08, 0.15, P[:, 0] * SG[sd])
            W *= (1 - a)[:, None]; W[:, ARM[sd]] += a
        # Smooth over the trunk surface.
        A = adjacency(V, T); deg = np.maximum(np.asarray(A.sum(1)), 1)
        for _ in range(3): W = 0.5 * W + 0.5 * (A @ W) / deg

        for i, sd in enumerate(SIDES):
            m = part == i + 1
            if not m.any(): continue
            Q[m], M[m] = s.arm(sd, P[m], N[m])
            o = ARM[sd]; yy = Q[m, 1]
            c = 0.6 * ss(SHO_Y - 0.10, SHO_Y + 0.01, yy)
            e = ss(SHO_Y - UPPER + 0.05, SHO_Y - UPPER - 0.05, yy)
            h = ss(SHO_Y - UPPER - FORE + 0.025, SHO_Y - UPPER - FORE - 0.025, yy)
            Wm = np.zeros((m.sum(), 19))
            Wm[:, CHEST] = c; Wm[:, o] = (1 - c) * (1 - e); Wm[:, o + 1] = e * (1 - h); Wm[:, o + 2] = h
            W[m] = Wm
        top = np.argsort(-W, 1)[:, :2]
        w0 = np.take_along_axis(W, top[:, :1], 1)[:, 0]; w1 = np.take_along_axis(W, top[:, 1:], 1)[:, 0]
        skin = np.c_[top, w1 / np.maximum(w0 + w1, 1e-6)]
        if s.hem:
            m = (part == 0) & (y > s.hem - 0.015) & (y < 0.95)
            skin[m] = np.c_[np.full(m.sum(), SKIRT), np.full(m.sum(), SKIRT), lw[m]]
        flip = np.array([-1.0, 1, -1])
        M /= np.maximum(np.linalg.norm(M, axis=1, keepdims=True), 1e-9)
        return Q * flip, M * flip, skin

    def unbridge(s, V, T, part):
        """Drops trunk triangles that span the gap between the legs, which would stretch into webbing mid-stride."""
        P = s.base(V)
        lim = min(0.74, s.hem - 0.02) if s.hem else 0.74
        X = P[T, 0]; Y = P[T, 1]
        bad = (Y.max(1) < lim) & (X.min(1) < -0.015) & (X.max(1) > 0.015) & (part[T].max(1) == 0)
        return T[~bad]
