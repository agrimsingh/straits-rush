"""Re-poses a fitted standing body into candid poses for each kind of place: drinks on the quays, browsing in the market, looking up in the grove. Every pose reuses the body's texture.

Body space: +Y up, the face looks along +Z, side 0 (right) is at -X.
"""
import numpy as np
from body3d import seg_dist
from limbs import unit, tube
from shape import ss

SG = (-1.0, 1.0)
RAIL = 1.05     # height of the rail top
REACH = 0.28    # distance from the origin to the rail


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


KINDS = dict(photo=4, photo1=3, selfie=3, phone=3, pose=7, lean=3, rail=4, talk=6, listen=6, gaze=7, walk=5, walkphone=1,
             drink=5, toast=4, raildrink=2, sway=3, call=2, browse=5, snack=4, walkbag=3, walksnack=1, lookup=5, filmup=3, point=2)
# Props keep to a few colours so they share swatches.
BEER, WINE, PUNCH, BOTTLE, FOAM = (0.62, 0.36, 0.08), (0.3, 0.05, 0.08), (0.7, 0.3, 0.2), (0.16, 0.09, 0.04), (0.85, 0.82, 0.74)
PAPER = [(0.55, 0.44, 0.32), (0.66, 0.64, 0.6), (0.45, 0.14, 0.12), (0.14, 0.14, 0.16), (0.58, 0.48, 0.26)]
SNACK, CUP, WOOD = (0.55, 0.32, 0.14), (0.72, 0.6, 0.45), (0.6, 0.48, 0.3)


def spec(name, r, rig, kind=None):
    """One pose. Hands are given in the rest frame of the trunk (x outward for that side, y from the shoulders, z ahead of the chest)
    unless `world` is set. `kind` picks one of the KINDS[name] ways of doing it."""
    u = lambda a, b: float(r.uniform(a, b))
    sy = rig.chest[1]
    eye = rig.head[1] - sy
    side = 1 if r.random() < 0.5 else -1
    P = dict(shift=np.array([side * u(0.02, 0.05), -0.015, 0.0]), tilt=side * u(0.03, 0.07), lean=u(-0.03, 0.06), roll=-side * u(0.03, 0.08),
             twist=u(-0.15, 0.15), yaw=u(-0.3, 0.3), nod=u(-0.06, 0.1), cock=u(-0.07, 0.07), feet=[np.zeros(3), np.zeros(3)],
             arms=[('hang',), ('hang',)], props=[], move=[0.3, 0.3], look=1.0, sway=1.0)
    free = 1 if side < 0 else 0     # the unloaded leg
    P['feet'][free] = np.array([SG[free] * u(0.02, 0.1), 0, u(-0.08, 0.18)])
    P['feet'][1 - free] = np.array([-SG[1 - free] * 0.02, 0, 0])
    d = int(r.random() < 0.5); o = 1 - d; A = P['arms']
    kind = int(r.integers(KINDS[name])) if kind is None else kind % KINDS[name]
    P['kind'] = kind

    def idle(i):
        return [('hang',), ('pocket',), ('hang',), ('clasp',), ('strap',), ('pocket',)][int(r.integers(6))]

    def both(a, b=None):
        A[d] = (a,) if isinstance(a, str) else a
        b = a if b is None else b
        A[o] = (b,) if isinstance(b, str) else b

    def wide():
        P['feet'] = [np.array([SG[i] * u(0.05, 0.1), 0, u(-0.05, 0.05)]) for i in (0, 1)]

    if name == 'photo':
        # At the eyes, at the chest, held high over a crowd, or turned for a portrait.
        h, z, w, pole = [(eye - u(0.05, 0.1), u(0.24, 0.3), 0.075, (0.6, -1, 0.1)), (eye - u(0.24, 0.3), u(0.22, 0.27), 0.05, (0.3, -1, -0.1)),
                         (eye - u(0.02, 0.05), u(0.2, 0.24), 0.075, (0.8, -0.8, 0.2)), (eye - u(0.12, 0.18), u(0.2, 0.26), 0.05, (0.2, -1, 0))][kind]
        for i in (0, 1): A[i] = ('at', (w, h - 0.07, z), pole)
        P.update(lean=[u(-0.02, 0.06), u(0.06, 0.14), u(-0.08, -0.02), u(0.0, 0.08)][kind], nod=[0.0, 0.3, -0.2, 0.08][kind], yaw=0.0, twist=u(-0.08, 0.08),
                 move=[0.2, 0.2], look=0.3)
        if kind == 3: P.update(cock=side * 0.1)
        if kind in (0, 2): wide()
        P['props'].append(('phone2', w > 0.06))
    elif name == 'photo1':
        h, z, x = [(eye - u(0.1, 0.16), u(0.26, 0.32), 0.1), (eye - u(0.24, 0.3), u(0.24, 0.28), 0.08), (eye - u(0.14, 0.2), u(0.22, 0.26), 0.14)][kind]
        A[d] = ('at', (x, h, z), (0.4, -1, 0)); A[o] = [('pocket',), ('hang',), ('strap',)][kind]
        P.update(nod=[-0.05, 0.2, -0.12][kind], yaw=SG[d] * 0.12, twist=SG[d] * u(0.0, 0.2), move=[0.25, 0.2], look=0.3); P['props'].append(('phone1', d, 'up'))
    elif name == 'selfie':
        # Held in front of the face with a bent elbow; a straight arm out to the side reads as pointing.
        x, h, z = [(0.12, eye - 0.1, 0.27), (0.05, eye - 0.14, 0.26), (0.1, eye - 0.18, 0.25)][kind]
        if kind == 1:
            for i in (0, 1): A[i] = ('at', (0.06, h - 0.05, z), (0.4, -1, 0))
            P['props'].append(('phone2', True))
        else:
            A[d] = ('at', (x, h, z), (0.5, -1, -0.2)); A[o] = [('pocket',), ('hang',), ('hip',)][kind]
            P['props'].append(('phone1', d, 'up'))
        P.update(yaw=0.0 if kind == 1 else SG[d] * 0.15, nod=[-0.08, -0.03, 0.05][kind], cock=-SG[d] * u(0.08, 0.15), twist=SG[d] * 0.1, look=0.25, move=[0.2, 0.2])
    elif name == 'phone':
        h = u(-0.32, -0.22)
        if kind == 0:
            for i in (0, 1): A[i] = ('at', (0.055, h, 0.2), (0.3, -1, -0.2))
            P['props'].append(('phone2', False))
        elif kind == 1:
            A[d] = ('at', (0.06, h, 0.22), (0.3, -1, -0.2)); A[o] = idle(o); P['props'].append(('phone1', d, 'flat'))
        else:
            # One forearm across the waist props up the other.
            A[d] = ('at', (0.05, h + 0.06, 0.2), (0.2, -1, 0)); A[o] = ('fold',); P['props'].append(('phone1', d, 'flat'))
        P.update(nod=u(0.38, 0.55), lean=u(0.04, 0.12), yaw=u(-0.1, 0.1), look=0.2, move=[0.12, 0.12])
    elif name == 'pose':
        both(*[('peace', 'hang'), ('hip', 'hang'), ('clasp', 'clasp'), ('pocket', 'hang'), ('behind', 'behind'), ('strap', 'pocket'), ('fold', 'fold')][kind])
        P.update(cock=SG[d] * u(0.05, 0.14), yaw=u(-0.15, 0.15), nod=u(-0.08, 0.04), twist=SG[d] * u(0.1, 0.3), look=0.3, move=[0.15, 0.15])
        if kind == 3: P['feet'][free] = np.array([-SG[free] * 0.1, 0, 0.1])
        elif kind in (0, 1): P['feet'][free] = np.array([SG[free] * 0.08, 0, 0.12])
    elif name == 'lean':
        P.update(lean=u(0.4, 0.55), shift=np.array([side * 0.02, -0.03, -0.04]), nod=-0.4, yaw=u(-0.3, 0.3), twist=0.0, move=[0.1, 0.1], look=0.8, sway=0.3)
        for i in (0, 1): A[i] = ('world', (0.07 + u(0, 0.05), RAIL + 0.05, REACH + 0.14), (1, -0.8, 0.1))
        P['feet'] = [np.array([0, 0, -0.06]), np.array([0, 0, -0.06])]; P['feet'][free] = np.array([SG[free] * 0.03, 0, -0.16])
        if kind == 1:
            # Turned along the rail on one forearm, talking to a neighbour.
            P.update(lean=0.36, yaw=SG[o] * 0.7, nod=-0.3, look=0.5)
            for i in (0, 1): A[i] = ('world', (0.12, RAIL + 0.05, REACH + 0.1), (1, -0.8, 0.1))
        elif kind == 2:
            P.update(lean=0.5, nod=-0.1, look=0.3)
            for i in (0, 1): A[i] = ('world', (0.055, RAIL + 0.1, REACH + 0.16), (0.8, -1, 0.1))
            P['props'].append(('phone2', False))
    elif name == 'rail':
        P.update(lean=u(0.2, 0.28), nod=-0.2, yaw=u(-0.3, 0.3), twist=0.0, move=[0.1, 0.1], look=0.9, sway=0.3)
        for i in (0, 1): A[i] = ('world', (0.2 + u(0, 0.06), RAIL + 0.06, REACH - 0.06), (1, -0.5, -0.6))
        if kind == 1:
            A[d] = ('at', (0.1, eye - 0.24, 0.26), (0.4, -1, 0)); P['props'].append(('phone1', d, 'up')); P.update(yaw=0.0, nod=0.05, look=0.3)
        elif kind == 2:
            A[o] = ('pocket',); P.update(lean=0.18, yaw=SG[o] * u(0.3, 0.7), nod=-0.12)
        elif kind == 3:
            P.update(lean=0.3, nod=-0.28)
            for i in (0, 1): A[i] = ('world', (0.14, RAIL + 0.06, REACH + 0.04), (1, -0.7, -0.2))
            wide()
    elif name == 'talk':
        low = (0.4, -1, -0.3)
        if kind == 0: A[d] = ('at', (0.16 + u(0, 0.06), u(-0.3, -0.24), u(0.14, 0.2)), low); A[o] = idle(o)
        elif kind == 1:
            for i in (0, 1): A[i] = ('at', (0.16 + u(0, 0.05), u(-0.34, -0.28), u(0.13, 0.18)), low)
        elif kind == 2: A[d] = ('at', (0.1, u(-0.28, -0.2), 0.2), (0.2, -1, -0.2)); A[o] = ('fold',)
        elif kind == 3: both('pocket', 'hang'); P.update(lean=0.1, nod=0.05)
        elif kind == 4: A[d] = ('at', (0.14, -0.36, 0.16), low); A[o] = ('pocket',); P['props'].append(('phone1', d, 'flat'))
        else: both('clasp'); P.update(lean=0.08)
        P.update(lean=P['lean'] + u(0.0, 0.06), cock=u(-0.1, 0.1), nod=u(-0.06, 0.1), look=0.5)
        P['move'] = [0.2, 0.2]
        if kind < 3: P['move'][d] = 0.8
        if kind == 1: P['move'][o] = 0.6
    elif name == 'listen':
        both(*[('fold',), ('clasp',), ('behind',), ('pocket', 'hang'), ('chin', 'fold'), ('strap', 'hang')][kind])
        P.update(cock=u(-0.1, 0.1), nod=u(0.0, 0.14), look=0.6, move=[0.1, 0.1])
    elif name == 'gaze':
        both(*[('pocket',), ('behind',), ('fold',), ('hang', 'pocket'), ('hang',), ('clasp',), ('strap', 'hang')][kind])
        P.update(nod=u(-0.25, -0.03), yaw=u(-0.4, 0.4), look=1.0, move=[0.1, 0.1])
        if kind == 2: wide(); P['lean'] = -0.05
        if kind == 4: P['feet'][free] = np.array([SG[free] * 0.06, 0, 0.2])
    elif name == 'drink':
        # Listening with a drink in hand.
        low = (0.35, -1, -0.3)
        held = ('at', (u(0.08, 0.14), u(-0.3, -0.22), u(0.16, 0.22)), low)
        what = ['beer', 'bottle', 'wine', 'beer', 'punch'][kind]
        A[d] = held; P.update(cock=u(-0.1, 0.1), nod=u(0.0, 0.12), look=0.6, move=[0.1, 0.1])
        if kind == 0: A[o] = ('pocket',)
        elif kind == 1: A[d] = ('at', (0.2, -0.42, 0.1), (0.4, -0.6, -1)); A[o] = ('hang',); P['feet'][free] = np.array([SG[free] * 0.07, 0, 0.14])
        elif kind == 2: A[o] = ('fold',); A[d] = ('at', (0.08, -0.2, 0.18), (0.2, -1, 0))
        elif kind == 3:
            # A sip.
            A[d] = ('at', (0.05, eye - 0.2, 0.13), (0.4, -1, 0.2)); A[o] = ('pocket',); P.update(nod=-0.12, yaw=0.0, look=0.2)
        else:
            for i in (0, 1): A[i] = ('at', (0.05, -0.3, 0.17), (0.3, -1, -0.3))
        P['props'].append(('cup2', what) if kind == 4 else ('cup', d, what))
    elif name == 'toast':
        # Talking with a drink in hand.
        low = (0.4, -1, -0.3)
        what = ['beer', 'wine', 'bottle', 'punch'][kind]
        A[d] = ('at', (u(0.1, 0.16), u(-0.26, -0.18), 0.2), low)
        A[o] = ('at', (0.16 + u(0, 0.06), u(-0.32, -0.24), u(0.14, 0.2)), low)
        P.update(lean=u(0.02, 0.1), cock=u(-0.1, 0.1), nod=u(-0.08, 0.08), look=0.5, move=[0.25, 0.25]); P['move'][o] = 0.8
        if kind == 1: A[o] = ('hip',); P['move'][o] = 0.1
        elif kind == 2:
            # Raising the glass to the others.
            A[d] = ('at', (0.1, -0.12, 0.26), (0.4, -1, 0)); A[o] = ('pocket',); P['move'] = [0.3, 0.3]; P['move'][o] = 0.1
        elif kind == 3:
            # Laughing, head back.
            A[o] = ('fold',); P.update(lean=-0.08, nod=-0.22, cock=SG[d] * 0.12); P['move'][o] = 0.1
        P['props'].append(('cup', d, what))
    elif name == 'raildrink':
        P.update(lean=u(0.2, 0.28), nod=-0.2, yaw=SG[o] * u(0.2, 0.6), twist=0.0, move=[0.1, 0.1], look=0.7, sway=0.3)
        A[o] = ('world', (0.18, RAIL + 0.06, REACH - 0.04), (1, -0.6, -0.5))
        A[d] = ('world', (0.12, RAIL + 0.1, REACH + 0.02), (0.8, -0.8, -0.2)) if kind == 0 else ('at', (0.12, -0.24, 0.2), (0.4, -1, -0.2))
        if kind == 1: P.update(lean=0.14, nod=-0.08)
        P['props'].append(('cup', d, ['beer', 'bottle'][kind]))
    elif name == 'sway':
        # Moving to the music.
        P.update(shift=np.array([side * 0.06, -0.04, 0.0]), tilt=side * 0.1, roll=-side * 0.1, twist=SG[d] * 0.25, cock=-side * 0.12, nod=u(-0.12, 0.05), look=0.6, sway=3.0, move=[0.7, 0.7])
        P['feet'][free] = np.array([SG[free] * 0.1, 0, 0.1])
        if kind == 0:
            A[d] = ('at', (0.2, -0.08, 0.2), (0.6, -1, 0)); A[o] = ('at', (0.18, -0.28, 0.2), (0.6, -1, -0.2)); P['props'].append(('cup', o, 'punch'))
        elif kind == 1:
            for i in (0, 1): A[i] = ('at', (0.2, -0.22 + 0.08 * i, 0.18), (0.7, -1, -0.2))
        else:
            A[d] = ('at', (0.14, -0.16, 0.22), (0.5, -1, 0)); A[o] = ('hip',); P['move'][o] = 0.1; P['props'].append(('cup', d, 'bottle'))
    elif name == 'call':
        A[d] = ('ear',); A[o] = [('pocket',), ('fold',)][kind]
        P.update(cock=-SG[d] * 0.1, nod=u(0.05, 0.18), yaw=SG[o] * 0.2, look=0.4, move=[0.05, 0.05]); P['props'].append(('ear', d))
    elif name == 'browse':
        # Looking over goods on a stall.
        P.update(lean=u(0.1, 0.18), nod=u(0.3, 0.45), yaw=u(-0.25, 0.25), look=0.5, move=[0.15, 0.15])
        reach = ('at', (0.14, -0.4, 0.3), (0.4, -1, -0.3))
        if kind == 0: both('behind'); P.update(lean=0.24, nod=0.3)
        elif kind == 1: A[d] = reach; A[o] = ('hang',); P['move'][d] = 0.4
        elif kind == 2:
            # Turning something over in both hands.
            for i in (0, 1): A[i] = ('at', (0.07, -0.3, 0.2), (0.3, -1, -0.3))
            P.update(lean=0.06, nod=0.5, yaw=0.0, look=0.2); P['props'].append(('goods', int(r.integers(len(PAPER)))))
        elif kind == 3: both('chin', 'fold'); P.update(lean=0.08, nod=0.25, cock=0.1)
        else:
            A[d] = ('carry',); A[o] = ('at', (0.12, -0.3, 0.26), (0.4, -1, -0.2)); P.update(lean=0.06, nod=0.15, yaw=SG[o] * 0.3); P['props'].append(('shop', d, int(r.integers(len(PAPER)))))
    elif name == 'snack':
        # Street food eaten standing.
        low = (0.3, -1, -0.3)
        P.update(nod=u(0.05, 0.25), look=0.5, move=[0.1, 0.1])
        if kind == 0:
            A[o] = ('at', (0.06, -0.3, 0.2), low); A[d] = ('at', (0.04, eye - 0.22, 0.14), (0.4, -1, 0.1))
            P['props'] += [('cup', o, 'snack'), ('skewer', d)]; P.update(nod=0.1, yaw=0.0); P['move'][d] = 0.5
        elif kind == 1:
            A[d] = ('at', (0.1, -0.24, 0.2), low); A[o] = ('carry',)
            P['props'] += [('cup', d, 'tea'), ('shop', o, int(r.integers(len(PAPER))))]
        elif kind == 2:
            for i in (0, 1): A[i] = ('at', (0.05, -0.26, 0.18), low)
            P['props'].append(('cup2', 'tea')); P.update(nod=0.3)
        else:
            A[o] = ('at', (0.06, -0.32, 0.2), low); A[d] = ('at', (0.02, -0.26, 0.22), low)
            P['props'] += [('cup', o, 'snack'), ('skewer', d)]; P.update(nod=0.42, yaw=0.0, look=0.3); P['move'][d] = 0.4
    elif name == 'lookup':
        # Heads tipped back under the supertrees.
        both(*[('pocket',), ('behind',), ('fold',), ('hang', 'pocket'), ('clasp',)][kind])
        P.update(nod=u(-0.55, -0.38), lean=u(-0.1, -0.05), yaw=u(-0.35, 0.35), look=0.8, move=[0.1, 0.1])
        if kind == 2: wide()
        if kind == 3: P['feet'][free] = np.array([SG[free] * 0.06, 0, 0.2])
    elif name == 'filmup':
        h, z = [(eye - u(0.04, 0.1), 0.24), (eye - u(0.14, 0.2), 0.26), (eye - 0.1, 0.25)][kind]
        P.update(lean=u(-0.1, -0.05), nod=u(-0.45, -0.3), yaw=0.0, twist=u(-0.06, 0.06), move=[0.15, 0.15], look=0.25)
        if kind < 2:
            for i in (0, 1): A[i] = ('at', (0.075 if kind == 0 else 0.05, h - 0.06, z), (0.6, -1, 0.1))
            P['props'].append(('phone2', kind == 0))
            if kind == 0: wide()
        else:
            A[d] = ('at', (0.1, h, z), (0.4, -1, 0)); A[o] = ('pocket',); P['props'].append(('phone1', d, 'up'))
    elif name == 'point':
        # Showing a companion something overhead, elbow bent.
        A[d] = ('at', (u(0.12, 0.18), [-0.02, -0.08][kind], 0.26), (0.5, -1, -0.1)); A[o] = [('hang',), ('pocket',)][kind]
        P.update(nod=u(-0.4, -0.28), lean=-0.04, yaw=[0.0, SG[o] * 0.35][kind], twist=SG[d] * 0.12, look=0.3, move=[0.1, 0.1]); P['move'][d] = 0.4
    elif name in ('walk', 'walkphone', 'walkbag', 'walksnack'):
        P.update(shift=np.zeros(3), tilt=0.0, roll=0.0, twist=0.0, lean=u(0.03, 0.08), yaw=0.0, nod=0.0, cock=0.0, feet=[np.zeros(3), np.zeros(3)], move=[1.0, 1.0], look=0.5, sway=0.0)
        for i in (0, 1): A[i] = ('swing',)
        if name == 'walk':
            if kind in (1, 2): A[d] = ('pocket',); P['move'][d] = 0.0
            if kind == 2: A[o] = ('pocket',); P['move'][o] = 0.0
            if kind == 3: A[d] = ('strap',); P['move'][d] = 0.0
            if kind == 4: P.update(move=[0.6, 0.6], yaw=u(-0.3, 0.3), look=0.9)
        if name == 'walkbag':
            A[d] = ('carry',); P['move'][d] = 0.25; P['props'].append(('shop', d, int(r.integers(len(PAPER)))))
            if kind == 1: A[o] = ('strap',); P['move'][o] = 0.0
            if kind == 2: P.update(yaw=u(-0.35, 0.35), look=0.9)
        if name == 'walksnack':
            A[d] = ('at', (0.12, -0.28, 0.2), (0.3, -1, -0.3)); P['props'].append(('cup', d, 'tea')); P['move'][d] = 0.0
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
    elif kind == 'strap':
        # A hand resting at the chest, as on a bag strap.
        y = sy - 0.2 * k; goal = at(0.11 * k, y, rig.front(y) + 0.06); pole = np.array([g * 0.3, -1, -0.3])
    elif kind == 'chin':
        goal = at(0.05, rig.head[1] - 0.2 * k, rig.front(sy - 0.12) + 0.1); pole = np.array([g * 0.1, -1, 0.2])
    elif kind == 'carry':
        goal = sh + [g * 0.1, -(rig.lu[i] + rig.lf[i]) * 0.96, 0.03]
    elif kind == 'ear':
        goal = np.array([rig.head[0] + g * 0.13 * k, rig.head[1] - 0.1 * k, rig.head[2] + 0.02]); pole = np.array([g * 0.5, -1, 0.5])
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


def can(c, r0, r1, h, seg=6):
    return tube([c - [0, h / 2, 0], c + [0, h / 2, 0]], [r0, r1], [r0, r1], np.array([1.0, 0, 0]), seg)


def cup(c, what):
    """Something held upright in the hand, as [(V, T, colour)]."""
    up = np.array([0, 1.0, 0])
    if what == 'beer': return [(*can(c, 0.032, 0.04, 0.15), BEER), (*can(c + up * 0.085, 0.04, 0.038, 0.025), FOAM)]
    if what == 'bottle': return [(*can(c, 0.03, 0.03, 0.14), BOTTLE), (*can(c + up * 0.11, 0.022, 0.012, 0.08), BOTTLE)]
    if what == 'wine': return [(*can(c + up * 0.07, 0.025, 0.04, 0.08), WINE), (*can(c, 0.008, 0.008, 0.08, 4), FOAM)]
    if what == 'punch': return [(*can(c, 0.03, 0.038, 0.14), PUNCH)]
    if what == 'tea': return [(*can(c, 0.032, 0.045, 0.14), CUP), (*can(c + up * 0.1, 0.007, 0.007, 0.08, 4), PAPER[2])]
    return [(*box(c, (0.07, 0.025, 0.05)), FOAM), (*box(c + up * 0.035, (0.055, 0.015, 0.038)), SNACK)]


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
    elif kind == 'tote':
        # A shoulder bag hanging at the hip.
        g = SG[int(r.integers(2))]
        y = hy + 0.12
        c = np.array([cx + g * (rig.half(y) + 0.05), y, (rig.front(y) + rig.back(y)) / 2 - 0.04])
        col = [(0.07, 0.07, 0.08), (0.3, 0.22, 0.16), (0.5, 0.48, 0.43), (0.26, 0.13, 0.13)][int(r.integers(4))]
        out.append((*box(c, (0.045, 0.12, 0.15), round_=0.2), col))
        top = np.array([cx + g * 0.13 * k, sy + 0.04, rig.chest[2]])
        for q in (-1, 1): out.append((*strap([c + [0, 0.1, q * 0.07], top + [0, 0, q * 0.03]], 0.012), tuple(v * 0.8 for v in col)))
    elif kind == 'sling':
        # A small bag worn across the chest.
        g = SG[int(r.integers(2))]
        y = sy - 0.24 * k
        c = np.array([cx + g * 0.03, y, rig.front(y) + 0.035])
        out.append((*box(c, (0.1, 0.06, 0.04), rz(g * 0.5), 0.3), col))
        top = np.array([cx - g * 0.11 * k, sy + 0.045, rig.chest[2]])
        out.append((*strap([c, [cx - g * 0.08, sy - 0.1, rig.front(sy - 0.1) + 0.008], top, [cx, y, rig.back(y) - 0.008], [cx + g * rig.half(y - 0.1), y - 0.1, rig.chest[2]], c], 0.014), (0.06, 0.06, 0.06)))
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
        grip = lambda i: hands[i] + unit(hands[i] - els[i]) * 0.07
        if pr[0] == 'cup':
            props += [(*m, wts(pr[1])) for m in cup(grip(pr[1]) + [0, 0.03, 0], pr[2])]; continue
        if pr[0] == 'cup2':
            props += [(*m, wts(0)) for m in cup((grip(0) + grip(1)) / 2 + [0, 0.03, 0], pr[1])]; continue
        if pr[0] == 'skewer':
            i = pr[1]; f = unit(hd - grip(i)); c = grip(i) + f * 0.06
            props += [(*box(c, (0.006, 0.006, 0.09), turn([0, 0, 1.0], f)), WOOD, wts(i)), (*box(c + f * 0.04, (0.016, 0.016, 0.04), turn([0, 0, 1.0], f)), SNACK, wts(i))]; continue
        if pr[0] == 'goods':
            props.append((*box((grip(0) + grip(1)) / 2 + [0, 0.03, 0], (0.08, 0.05, 0.06), rx(-0.4)), PAPER[pr[1]], wts(0))); continue
        if pr[0] == 'shop':
            i = pr[1]; c = grip(i) + [SG[i] * 0.03, -0.18, 0]
            props += [(*box(c, (0.05, 0.13, 0.12)), PAPER[pr[2]], wts(i)), (*box(c + [0, 0.16, 0], (0.01, 0.04, 0.05)), PAPER[pr[2]], wts(i))]; continue
        if pr[0] == 'ear':
            i = pr[1]; c = (grip(i) + hd + [SG[i] * 0.09, -0.02, 0]) / 2
            props.append((*box(c, (0.006, 0.066, 0.033), rx(-0.5)), (0.04, 0.04, 0.05), np.array([1.0, 0, 0, 0]))); continue
        if pr[0] == 'phone2':
            c = (hands[0] + hands[1]) / 2 + unit((hands[0] + hands[1]) / 2 - (els[0] + els[1]) / 2) * 0.08
            hw, hh = (0.068, 0.033) if pr[1] else (0.033, 0.066); w = wts(0)
        else:
            i = pr[1]; c = hands[i] + unit(hands[i] - els[i]) * 0.07 + [0, 0.025, 0]; hw, hh = 0.033, 0.066; w = wts(i)
        f = unit(c - hd); up = np.array([0, 1.0, 0]); xx = unit(np.cross(up, f)); yy = np.cross(f, xx)
        R = np.stack([xx, yy, f], 1)
        body, scr = slab(c, hw, hh, R)
        props += [(*body, (0.04, 0.04, 0.05), w), (*scr, 'glow', w)]
    for bv, bt, col in bag:
        t = ss(hy - 0.02, hy + 0.28 * k, bv[:, 1])[:, None]
        props.append((pelvis(bv) * (1 - t) + trunk(bv) * t, bt, col, np.zeros(4)))
    out = dict(pelvis=pelvis(rig.hip), neck=neck2, head=hd, sh=S2, el=els, hand=hands, hip=[pelvis(q) for q in sk['hip']], knee=knees, ankle=anks)
    return Q, W, out, props
