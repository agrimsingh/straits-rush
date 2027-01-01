"""Re-poses a fitted standing body into candid tourist poses. Every pose reuses the body's texture.

Body space: +Y up, the face looks along +Z, side 0 (right) is at -X.
"""
import numpy as np
from body3d import seg_dist
from limbs import unit, tube
from shape import ss

SG = (-1.0, 1.0)
RAIL = 1.05     # height of the rail top
REACH = 0.36    # distance from the origin to the rail


def rx(a): c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])   # +a tips +Y toward +Z
def ry(a): c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])   # +a turns +Z toward +X
def rz(a): c, s = np.cos(a), np.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])   # +a tips +Y toward -X


def turn(a, b):
    a, b = unit(a), unit(b); v = np.cross(a, b); c = float(a @ b)
    if c < -0.999:
        ax = unit(np.cross(a, [1.0, 0, 0] if abs(a[0]) < 0.9 else [0, 0, 1.0]))
        return 2 * np.outer(ax, ax) - np.eye(3)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def ik(a, goal, l1, l2, pole):
    """Middle and end joint of a two-bone chain."""
    d = goal - a; n = np.linalg.norm(d); u = d / max(n, 1e-6)
    n = float(np.clip(n, abs(l1 - l2) + 0.03, (l1 + l2) * 0.985))
    x = (l1 * l1 - l2 * l2 + n * n) / (2 * n); h = np.sqrt(max(l1 * l1 - x * x, 0))
    p = np.asarray(pole, float); p = unit(p - u * (p @ u))
    return a + u * x + p * h, a + u * n


def limb(P, a, b, c, A, B, C, R0, soft=0.05):
    """Moves points of a two-bone chain a-b-c onto A-B-C."""
    R1 = turn(R0 @ (b - a), B - A) @ R0
    R2 = turn(R1 @ (c - b), C - B) @ R1
    ax = unit(unit(b - a) + unit(c - b))
    f = ss(-soft, soft, (P - b) @ ax)[:, None]
    return ((P - a) @ R1.T + A) * (1 - f) + ((P - b) @ R2.T + B) * f


class Rig:
    def __init__(s, sk, V, part):
        s.sk, s.V, s.part = sk, V, part
        k = s.k = sk['h'] / 1.7
        s.core = V[part == 0]
        s.hip = sk['pelvis'].copy(); s.chest = sk['sh'].mean(0); s.neck = sk['neck'].copy(); s.head = sk['head'].copy()
        s.cx = s.hip[0]
        s.ky = float(np.clip(sk['knee'][:, 1].mean(), 0.42 * k, 0.56 * k))
        s.knee = np.array([[sk['hip'][i][0] * 0.5 + sk['ankle'][i][0] * 0.5, s.ky, sk['knee'][i][2]] for i in (0, 1)])
        s.ank = np.array([[sk['ankle'][i][0], 0.09, sk['ankle'][i][2]] for i in (0, 1)])
        # Keep the legs' centres under the mesh.
        for i in (0, 1):
            for J in (s.knee, s.ank):
                m = (np.abs(s.core[:, 1] - max(J[i][1], 0.15)) < 0.05) & ((s.core[:, 0] - s.cx) * SG[i] > 0)
                if m.sum() > 4: J[i][0] = s.core[m, 0].mean()
        ys = np.arange(0, 2.2, 0.04); fr, bk, hw = [], [], []
        for y in ys:
            m = s.core[(np.abs(s.core[:, 1] - y) < 0.05) & (np.abs(s.core[:, 0] - s.cx) < 0.3)]
            if len(m) < 4: fr.append(0.1); bk.append(-0.1); hw.append(0.15); continue
            fr.append(np.percentile(m[:, 2], 95)); bk.append(np.percentile(m[:, 2], 5)); hw.append(np.percentile(np.abs(m[:, 0] - s.cx), 95))
        s.ys, s.fr, s.bk, s.hw = ys, np.array(fr), np.array(bk), np.array(hw)
        s.lu = [float(np.clip(np.linalg.norm(sk['el'][i] - sk['sh'][i]), 0.25 * k, 0.32 * k)) for i in (0, 1)]
        s.lf = [float(np.clip(np.linalg.norm(sk['hand'][i] - sk['el'][i]), 0.22 * k, 0.28 * k)) for i in (0, 1)]

    def front(s, y): return float(np.interp(y, s.ys, s.fr))
    def back(s, y): return float(np.interp(y, s.ys, s.bk))
    def half(s, y): return float(np.interp(y, s.ys, s.hw))


def spec(name, r, rig):
    """One pose. Hands are given in the rest frame of the trunk (x outward for that side, y from the shoulders, z ahead of the chest)
    unless `world` is set."""
    u = lambda a, b: float(r.uniform(a, b))
    sy = rig.chest[1]
    eye = rig.head[1] - sy
    side = 1 if r.random() < 0.5 else -1
    P = dict(shift=np.array([side * u(0.02, 0.045), -0.015, 0.0]), tilt=side * u(0.03, 0.06), lean=u(-0.02, 0.05), roll=-side * u(0.03, 0.07),
             twist=u(-0.12, 0.12), yaw=u(-0.25, 0.25), nod=u(-0.05, 0.08), cock=u(-0.06, 0.06), feet=[np.zeros(3), np.zeros(3)],
             arms=[('hang',), ('hang',)], props=[], move=[0.3, 0.3], look=1.0, sway=1.0)
    free = 1 if side < 0 else 0     # the unloaded leg
    P['feet'][free] = np.array([SG[free] * u(0.02, 0.09), 0, u(-0.06, 0.16)])
    P['feet'][1 - free] = np.array([-SG[1 - free] * 0.02, 0, 0])
    d = int(r.random() < 0.5); o = 1 - d; A = P['arms']

    def idle(i):
        return [('hang',), ('pocket',), ('hip',), ('hang',), ('clasp',)][int(r.integers(5))]

    if name == 'photo':
        h = eye + u(-0.16, -0.03); z = u(0.22, 0.3); w = 0.075 if r.random() < 0.6 else 0.05
        for i in (0, 1): A[i] = ('at', (w, h - 0.07, z), (0.5, -1, 0.1))
        P.update(lean=u(-0.04, 0.08), nod=0.1 if h < eye - 0.15 else -0.05, yaw=0.0, twist=u(-0.05, 0.05), move=[0.25, 0.25], look=0.3)
        P['props'].append(('phone2', w > 0.06))
    elif name == 'photo1':
        A[d] = ('at', (0.11, eye - u(0.1, 0.18), u(0.25, 0.3)), (0.5, -1, 0)); A[o] = idle(o)
        P.update(nod=-0.06, yaw=SG[d] * 0.12, move=[0.3, 0.3], look=0.3); P['props'].append(('phone1', d, 'up'))
    elif name == 'selfie':
        A[d] = ('at', (0.24, eye - u(0.0, 0.08), 0.4), (0.6, -1, 0)); A[o] = [('hip',), ('pocket',), ('hang',)][int(r.integers(3))]
        P.update(yaw=SG[d] * 0.35, nod=-0.15, cock=-SG[d] * 0.12, twist=SG[d] * 0.15, look=0.25, move=[0.3, 0.3])
        P['props'].append(('phone1', d, 'up'))
    elif name == 'phone':
        h = u(-0.3, -0.22)
        if r.random() < 0.6:
            for i in (0, 1): A[i] = ('at', (0.055, h, 0.2), (0.3, -1, -0.2))
            P['props'].append(('phone2', False))
        else:
            A[d] = ('at', (0.06, h, 0.22), (0.3, -1, -0.2)); A[o] = idle(o); P['props'].append(('phone1', d, 'flat'))
        P.update(nod=u(0.4, 0.55), lean=0.08, yaw=0.0, look=0.2, move=[0.15, 0.15])
    elif name == 'pose':
        kind = int(r.integers(5))
        if kind == 0: A[d] = ('peace',) if r.random() < 0.6 else ('hip',); A[o] = ('hip',) if r.random() < 0.5 else ('hang',)
        elif kind == 1: A[d] = ('at', (0.2, -0.2, 0.2), (0.5, -1, -0.2)); A[o] = ('hip',)
        elif kind == 2: A[d] = ('hip',); A[o] = ('hip',)
        elif kind == 3: A[d] = ('clasp',); A[o] = ('clasp',)
        else: A[d] = ('pocket',); A[o] = ('hang',)
        P.update(cock=SG[d] * u(0.06, 0.14), yaw=u(-0.15, 0.15), nod=-0.05, twist=SG[d] * 0.2, look=0.3, move=[0.25, 0.25])
        P['feet'][free] = np.array([SG[free] * 0.1, 0, 0.1])
    elif name == 'lean':
        P.update(lean=u(0.42, 0.55), shift=np.array([side * 0.02, -0.03, -0.04]), nod=-0.4, yaw=u(-0.3, 0.3), twist=0.0, move=[0.1, 0.1], look=0.8, sway=0.3)
        for i in (0, 1): A[i] = ('world', (0.07 + u(0, 0.05), RAIL + 0.05, REACH + 0.16), (1, -0.8, 0.1))
        P['feet'] = [np.array([0, 0, -0.06]), np.array([0, 0, -0.06])]; P['feet'][free] = np.array([SG[free] * 0.03, 0, -0.16])
    elif name == 'rail':
        P.update(lean=u(0.16, 0.24), nod=-0.15, yaw=u(-0.3, 0.3), twist=0.0, move=[0.1, 0.1], look=0.9, sway=0.3)
        for i in (0, 1): A[i] = ('world', (0.22 + u(0, 0.08), RAIL + 0.06, REACH - 0.08), (0.8, -0.6, -0.6))
        if r.random() < 0.4:
            A[d] = ('at', (0.1, eye - 0.2, 0.24), (0.4, -1, 0)); P['props'].append(('phone1', d, 'up')); P.update(yaw=0.0, nod=0.0, look=0.3)
    elif name == 'talk':
        A[d] = ('at', (0.18 + u(0, 0.12), u(-0.3, -0.17), u(0.18, 0.28)), (0.4, -1, -0.3))
        A[o] = ('at', (0.2, -0.3, 0.2), (0.4, -1, -0.3)) if r.random() < 0.35 else idle(o)
        P.update(lean=u(0.03, 0.1), cock=u(-0.1, 0.1), nod=u(-0.05, 0.1), look=0.5); P['move'][d] = 1.0; P['move'][o] = 0.5
    elif name == 'listen':
        kind = int(r.integers(4))
        if kind == 0: A[0] = A[1] = ('fold',); P['move'] = [0.1, 0.1]
        elif kind == 1: A[0] = A[1] = ('clasp',); P['move'] = [0.1, 0.1]
        elif kind == 2: A[0] = A[1] = ('behind',); P['move'] = [0.1, 0.1]
        else: A[d] = ('pocket',); A[o] = ('hip',)
        P.update(cock=u(-0.1, 0.1), nod=u(0.0, 0.12), look=0.6)
    elif name == 'gaze':
        kind = int(r.integers(4))
        A[0], A[1] = [(('pocket',), ('pocket',)), (('behind',), ('behind',)), (('fold',), ('fold',)), (('hang',), ('hip',))][kind]
        P.update(nod=u(-0.25, -0.05), yaw=u(-0.35, 0.35), look=1.0, move=[0.1, 0.1])
    elif name in ('walk', 'walkphone'):
        P.update(shift=np.zeros(3), tilt=0.0, roll=0.0, twist=0.0, lean=0.05, yaw=0.0, nod=0.0, cock=0.0, feet=[np.zeros(3), np.zeros(3)], move=[1.0, 1.0], look=0.5, sway=0.0)
        for i in (0, 1): A[i] = ('swing',)
        if name == 'walk' and r.random() < 0.35:
            A[d] = ('pocket',); P['move'][d] = 0.0
            if r.random() < 0.4: A[o] = ('pocket',); P['move'][o] = 0.0
        if name == 'walkphone':
            A[d] = ('at', (0.07, -0.25, 0.22), (0.3, -1, -0.2)); P['props'].append(('phone1', d, 'flat')); P.update(nod=0.45, look=0.1); P['move'][d] = 0.0
    return P


def solve_arm(rig, i, a, to_rest):
    sk, k, g = rig.sk, rig.k, SG[i]
    sh = sk['sh'][i]; cx = rig.chest[0]; sy = rig.chest[1]; hy = rig.hip[1]
    kind = a[0]
    at = lambda x, y, z: np.array([cx + g * x, y, z])
    pole = np.array([g * 0.4, -0.3, -1.0])
    if kind == 'hang':
        goal = sh + [g * 0.05, -(rig.lu[i] + rig.lf[i]) * 0.97, 0.05]
    elif kind == 'swing':
        goal = sh + [g * 0.04, -(rig.lu[i] + rig.lf[i]) * 0.95, 0.06]
    elif kind == 'pocket':
        y = hy + 0.04; goal = at(rig.half(y) + 0.0, y, rig.front(y) - 0.05); pole = np.array([g * 0.8, 0, -1.0])
    elif kind == 'hip':
        y = hy + 0.14 * k; goal = at(rig.half(y) + 0.05, y, (rig.front(y) + rig.back(y)) / 2 + 0.02); pole = np.array([g * 1.0, 0.1, -0.35])
    elif kind == 'clasp':
        y = hy + 0.02; goal = at(0.06, y + 0.02 * i, rig.front(y) + 0.07); pole = np.array([g * 0.5, 0, -1.0])
    elif kind == 'behind':
        y = hy + 0.06; goal = at(0.06, y, rig.back(y) - 0.06); pole = np.array([g * 0.6, 0, -0.6])
    elif kind == 'fold':
        y = sy - 0.2 * k; goal = at(-0.07, y + 0.05 * i, rig.front(y) + 0.07 + 0.03 * i); pole = np.array([g * 0.5, -1, 0.3])
    elif kind == 'peace':
        goal = at(0.2, sy - 0.02, rig.front(sy - 0.1) + 0.14); pole = np.array([g * 0.6, -1, 0])
    elif kind == 'at':
        (x, y, z), p = a[1], a[2]
        goal = at(x * k, sy + y * k, rig.front(sy - 0.12) + z * k); pole = np.array([g * p[0], p[1], p[2]])
    else:
        (x, y, z), p = a[1], a[2]
        goal = to_rest(np.array([g * x, y, z])); pole = np.array([g * p[0], p[1], p[2]])
    return ik(sh, goal, rig.lu[i], rig.lf[i], pole)


def box(c, half, R=np.eye(3), round_=0.0):
    """A closed box, rounded when asked."""
    hx, hy, hz = half
    if round_ <= 0:
        V = np.array([[i * hx, j * hy, l * hz] for i in (-1, 1) for j in (-1, 1) for l in (-1, 1)], float)
        T = np.array([[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]])
    else:
        q = 1 - round_
        V, T = tube([[0, -hy, 0], [0, -hy * q, 0], [0, hy * q, 0], [0, hy, 0]], [hx * q, hx, hx, hx * q], [hz * q, hz, hz, hz * q], np.array([1.0, 0, 0]), 8)
    o = V.mean(0)
    if np.einsum('ij,ij->i', V[T[:, 0]] - o, np.cross(V[T[:, 1]] - o, V[T[:, 2]] - o)).sum() < 0: T = T[:, ::-1]
    return V @ R.T + c, T


def slab(c, hw, hh, R):
    """A phone: dark body and a lit screen on its -Z side. Returns two meshes."""
    body = box(c, (hw, hh, 0.006), R)
    scr = box(c + R @ [0, 0, -0.007], (hw * 0.88, hh * 0.9, 0.002), R)
    return body, scr


def strap(pts, w=0.018):
    n = len(pts)
    return tube(pts, [w] * n, [0.006] * n, np.array([1.0, 0, 0.2]), 4)


def carry(rig, kind, r):
    """A bag in the rest frame: list of (V, T, colour)."""
    k, cx, sy, hy = rig.k, rig.cx, rig.chest[1], rig.hip[1]
    cols = [(0.07, 0.07, 0.08), (0.12, 0.13, 0.17), (0.3, 0.22, 0.16), (0.45, 0.42, 0.37), (0.26, 0.13, 0.13), (0.22, 0.24, 0.27), (0.5, 0.48, 0.43)]
    col = cols[int(r.integers(len(cols)))]
    out = []
    if kind == 'pack':
        y = sy - 0.2 * k; z = rig.back(y) - 0.045
        out.append((*box(np.array([cx, y, z]), (0.14 * k, 0.19 * k, 0.075), round_=0.3), col))
        out.append((*box(np.array([cx, y - 0.08, z - 0.065]), (0.09 * k, 0.07, 0.025), round_=0.3), tuple(c * 0.8 for c in col)))
        for g in SG:
            x = cx + g * 0.1 * k
            out.append((*strap([[x, y + 0.15, z + 0.05], [x, sy + 0.045, rig.chest[2]], [x, sy - 0.02, rig.front(sy - 0.06) + 0.01], [x + g * 0.02, sy - 0.2, rig.front(sy - 0.2) + 0.01],
                                [x + g * 0.06, sy - 0.32, rig.chest[2]]]), (0.06, 0.06, 0.06)))
    elif kind == 'cross':
        g = SG[int(r.integers(2))]
        y = hy + 0.1
        c = np.array([cx + g * (rig.half(y) - 0.03), y, rig.front(y) + 0.01]); R = ry(g * 0.6)
        out.append((*box(c, (0.1, 0.075, 0.04), R, 0.3), col))
        top = np.array([cx - g * 0.1 * k, sy + 0.045, rig.chest[2]])
        mid = (sy + y) / 2
        out.append((*strap([c + [0, 0.07, 0], [cx, mid, rig.front(mid) + 0.008], [top[0], sy - 0.06, rig.front(sy - 0.08) + 0.005], top,
                            [cx, mid, rig.back(mid) - 0.008], [cx + g * (rig.half(y) - 0.01), y + 0.05, rig.back(y) + 0.04], c], 0.014), tuple(q * 0.7 for q in col)))
    return out


def apply(rig, P, bag=()):
    """Returns posed vertices, motion weights (4 per vertex), the posed skeleton and props [(V, T, colour or 'glow', weights)]."""
    sk, V, part, k = rig.sk, rig.V, rig.part, rig.k
    piv = rig.hip + [0, 0.05, 0]
    Rt = ry(P['twist']) @ rx(P['lean']) @ rz(P['roll'])
    Rp = rz(P['tilt'])
    sh_ = P['shift']
    trunk = lambda Q: (Q - piv) @ Rt.T + piv + sh_
    pelvis = lambda Q: (Q - piv) @ Rp.T + piv + sh_
    to_rest = lambda Q: (Q - piv - sh_) @ Rt + piv
    Rh = Rt @ ry(P['yaw']) @ rx(P['nod']) @ rz(P['cock'])
    neck2 = trunk(rig.neck)
    head = lambda Q: (Q - rig.neck) @ Rh.T + neck2

    y = V[:, 1]; hy = rig.hip[1]
    wt = ss(hy - 0.02, hy + 0.28 * k, y)[:, None]
    wh = ss(rig.neck[1] - 0.03, rig.neck[1] + 0.06, y)[:, None] * (part == 0)[:, None]
    Q = pelvis(V) * (1 - wt) + trunk(V) * wt
    Q = Q * (1 - wh) + head(V) * wh

    # Legs.
    side = ss(-0.035, 0.035, V[:, 0] - rig.cx)
    wl = ss(hy + 0.06, hy - 0.14, y)[:, None] * (part == 0)[:, None]
    L = np.zeros_like(V); knees, anks = [], []
    for i in (0, 1):
        a, b, c = sk['hip'][i].copy(), rig.knee[i], rig.ank[i]
        a[2] = b[2]
        A = pelvis(a); l1, l2 = np.linalg.norm(b - a), np.linalg.norm(c - b)
        goal = c + P['feet'][i]
        reach = max(1.0, np.linalg.norm(goal - A) / ((l1 + l2) * 0.98))
        B, C = ik(A, goal, l1 * reach, l2 * reach, [SG[i] * 0.15, 0, 1])
        M = limb(V, a, b, c, A, B, C, np.eye(3), 0.07)
        f = ss(0.14, 0.06, y)[:, None]
        M = M * (1 - f) + (V + (C - c)) * f
        L += M * (side if i else 1 - side)[:, None]
        knees.append(B); anks.append(C)
    Q = Q * (1 - wl) + L * wl

    # Motion weights: head, right arm, left arm, legs (signed).
    W = np.zeros((len(V), 4))
    W[:, 0] = wh[:, 0]
    W[:, 3] = (2 * side - 1) * wl[:, 0] * np.clip((hy - y) / hy, 0, 1)

    els, hands, S2 = [], [], []
    for i in (0, 1):
        m = part == i + 1
        a, b, c = sk['sh'][i], sk['el'][i], sk['hand'][i]
        E, H = solve_arm(rig, i, P['arms'][i], to_rest)
        A2, E2, H2 = trunk(a), trunk(E), trunk(H)
        Q[m] = limb(V[m], a, b, c, A2, E2, H2, Rt, 0.04)
        _, t1 = seg_dist(V[m], a, b)
        along = np.where((V[m] - b) @ unit(c - b) > 0, 0.5 + 0.5 * np.clip(np.linalg.norm(V[m] - b, axis=1) / 0.3, 0, 1), 0.5 * t1)
        W[m] = 0; W[m, 1 + i] = along * P['move'][i]
        S2.append(A2); els.append(E2); hands.append(H2)

    props = []
    hd = head(rig.head)
    def wts(i):
        w = np.zeros(4); w[1 + i] = P['move'][i]; return w
    for pr in P['props']:
        if pr[0] == 'phone2':
            c = (hands[0] + hands[1]) / 2 + unit((hands[0] + hands[1]) / 2 - (els[0] + els[1]) / 2) * 0.08
            hw, hh = (0.075, 0.037) if pr[1] else (0.037, 0.075); w = wts(0)
        else:
            i = pr[1]; c = hands[i] + unit(hands[i] - els[i]) * 0.09 + [0, 0.03, 0]; hw, hh = 0.037, 0.075; w = wts(i)
        f = unit(c - hd); up = np.array([0, 1.0, 0]); xx = unit(np.cross(up, f)); yy = np.cross(f, xx)
        R = np.stack([xx, yy, f], 1)
        body, scr = slab(c, hw, hh, R)
        props += [(*body, (0.04, 0.04, 0.05), w), (*scr, 'glow', w)]
    for bv, bt, col in bag:
        t = ss(hy - 0.02, hy + 0.28 * k, bv[:, 1])[:, None]
        props.append((pelvis(bv) * (1 - t) + trunk(bv) * t, bt, col, np.zeros(4)))
    out = dict(pelvis=pelvis(rig.hip), neck=neck2, head=hd, sh=S2, el=els, hand=hands, hip=[pelvis(q) for q in sk['hip']], knee=knees, ankle=anks)
    return Q, W, out, props
