"""Sits a fitted standing body down. The seated body reuses the standing body's texture."""
import copy
import numpy as np
from body3d import SIDES, SG, seg_dist
from limbs import unit
from shape import ss

SEAT = 0.43


def turn(a, b):
    """Rotation taking direction a onto direction b."""
    a, b = unit(a), unit(b); v = np.cross(a, b); c = float(a @ b)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


class Seat:
    def __init__(s, sk, V, part):
        s.sk = sk; k = s.k = sk['h'] / 1.7
        hip, knee, ank = (np.mean(sk[n], 0) for n in ('hip', 'knee', 'ankle'))
        s.cx, s.hy, s.hz = hip[0], hip[1], hip[2]
        s.ky = float(np.clip(knee[1], 0.42 * k, 0.56 * k)); s.ay = 0.1
        core = V[part == 0]
        band = core[np.abs(core[:, 1] - (s.hy - 0.05)) < 0.04]
        back = s.hz - (band[:, 2].min() if len(band) else s.hz - 0.1)
        s.back = float(np.clip(back, 0.07, 0.14))
        s.top = SEAT + s.back * 0.85          # height of the hip joint when seated
        s.z0 = -0.03                          # hips sit just behind the origin
        # Centre line of the legs in (y, z), walked downward from above the hip.
        L = s.hy - s.ky
        s.drop = s.hy - s.top
        s.tilt = 1.42
        s.L = L * 0.92
        s.kz = s.z0 + s.L * np.sin(s.tilt); s.kY = s.top - s.L * np.cos(s.tilt)
        s.az = s.kz + 0.03
        s.lean = 0.06
        s.arms = {}
        for i, side in enumerate(SIDES):
            sh, el, wr = (np.array(sk[n][i], float) for n in ('sh', 'el', 'hand'))
            if wr[1] > el[1] - 0.08 or el[1] > sh[1] - 0.1: continue
            # Hanging arms come forward to rest on the thighs.
            lu, lf = np.linalg.norm(el - sh), np.linalg.norm(wr - el)
            S2 = s.trunk(sh[None])[0]
            E2 = S2 + unit(np.array([SG[side] * 0.03, -1, 0.28])) * lu
            goal = np.array([s.cx + SG[side] * 0.12 * k, s.top + 0.1, s.z0 + 0.3 * k])
            W2 = E2 + unit(goal - E2) * lf
            s.arms[i + 1] = (sh, el, wr, S2, E2, W2, turn(el - sh, E2 - S2), turn(wr - el, W2 - E2))

    def trunk(s, P):
        Q = P.copy(); Q[:, 1] -= s.drop; Q[:, 2] += s.z0 - s.hz
        Q[:, 2] += s.lean * np.maximum(Q[:, 1] - s.top, 0)
        return Q

    def legs(s, P):
        """Bends the legs about the hip and knee, blending turns so the joints keep their volume."""
        y, dz = P[:, 1], P[:, 2] - s.hz
        # Angle of the leg's axis from straight down, eased across each joint.
        shin = np.arctan2(s.az - s.kz, s.kY - s.ay)
        a = s.tilt * ss(s.hy + 0.1, s.hy - 0.1, y)
        a = a + (shin - s.tilt) * ss(s.ky + 0.07, s.ky - 0.07, y)
        a = a * ss(s.ay - 0.03, s.ay + 0.06, y)
        # Axis point for each height.
        t1 = np.clip((s.hy - y) / (s.hy - s.ky), 0, 1); t2 = np.clip((s.ky - y) / (s.ky - s.ay), 0, 1)
        cy = np.where(y > s.hy, y - s.drop, np.where(y > s.ky, s.top + (s.kY - s.top) * t1, np.where(y > s.ay, s.kY + (s.ay - s.kY) * t2, y)))
        cz = np.where(y > s.ky, s.z0 + (s.kz - s.z0) * t1, s.kz + (s.az - s.kz) * t2)
        # The seat flattens the underside of the thighs.
        under = (dz < 0) & (y < s.hy + 0.05) & (y > s.ky)
        d = np.where(under, dz * 0.88, dz)
        Q = P.copy()
        Q[:, 1] = cy + d * np.sin(a); Q[:, 2] = cz + d * np.cos(a)
        Q[:, 0] += (P[:, 0] - s.cx) * 0.25 * t1
        Q[:, 2] += s.lean * np.maximum(Q[:, 1] - s.top, 0) * (y > s.hy)
        return Q

    def __call__(s, V, part):
        out = s.trunk(V); core = part == 0
        out[core] = s.legs(V[core])
        for i, (sh, el, wr, S2, E2, W2, A, B) in s.arms.items():
            m = part == i; P = V[m]
            _, t = seg_dist(P, sh, el)
            f = ss(0.8, 1.0, t)[:, None]
            d0 = np.linalg.norm(P - el, axis=1)
            f = np.where(((P - el) @ unit(wr - el) > 0)[:, None], np.maximum(f, 0.5 + 0.5 * ss(0, 0.05, d0)[:, None]), f * 0.5)
            out[m] = ((P - sh) @ A.T + S2) * (1 - f) + ((P - el) @ B.T + E2) * f
        return out

    def skeleton(s):
        r3 = lambda q: [round(float(c), 3) for c in q]
        sk = copy.deepcopy(s.sk)
        T = lambda q: r3(s.trunk(np.array([q], float))[0])
        G = lambda q: r3(s.legs(np.array([q], float))[0])
        for n in ('neck', 'head'): sk[n] = T(sk[n])
        sk['pelvis'] = G(sk['pelvis'])
        for n in ('hip', 'knee', 'ankle'): sk[n] = [G(q) for q in sk[n]]
        for n in ('sh', 'el', 'hand'): sk[n] = [T(q) for q in sk[n]]
        for i, a in s.arms.items(): sk['el'][i - 1] = r3(a[4]); sk['hand'][i - 1] = r3(a[5])
        sk['h'] = round(sk['h'] - s.drop, 3); sk['seated'] = True
        return sk
