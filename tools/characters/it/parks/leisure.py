"""Re-poses a fitted standing body to sit, recline or lie on grass.

Body space: +Y up, the face looks along +Z, side 0 (right) is at -X. The origin lies on the ground under the hips.
"""
import numpy as np
import shared  # noqa: F401
from body3d import seg_dist
from limbs import unit, tube
from shape import ss
import poses as base
from poses import rx, ry, rz, turn, ik, box, slab, SG

# Motion the shader plays, in the order src/characters/it/parks/data.ts lists them.
ACTS = ['idle', 'chat', 'phone', 'eat', 'lie', 'walk', 'jog', 'morph', 'prop']


def frame(d, pole):
    """Rotation whose -Y runs along d and whose +Z leans toward pole."""
    y = -unit(np.asarray(d, float)); z = np.asarray(pole, float); z = z - y * (z @ y)
    if np.linalg.norm(z) < 1e-3: z = np.cross(y, [1.0, 0, 0])
    z = unit(z); return np.stack([np.cross(y, z), y, z], 1)


def part_turn(R, f):
    """Per-point share f of rotation R."""
    a = np.arccos(np.clip((np.trace(R) - 1) / 2, -1, 1))
    if a < 1e-4: return np.broadcast_to(np.eye(3), (len(f), 3, 3))
    ax = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]])
    if np.linalg.norm(ax) < 1e-5: ax = np.sqrt(np.maximum((np.diag(R) + 1) / 2, 0))
    x, y, z = unit(ax); K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    t = (a * f)[:, None, None]
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * (K @ K)


def cyl(c, r0, r1, h, seg=8):
    return tube([c, c + [0, h, 0]], [r0, r1], [r0, r1], np.array([1.0, 0, 0]), seg)


def part_legs(f, cx, cut):
    """Gives each leg its own copy of the vertices the thighs share below `cut`, so the legs can move apart."""
    V, part = f['V'], f['part']
    x = V[:, 0] - cx; low = (V[:, 1] < cut) & (part == 0)
    own = np.where(x > 0, 1, 0)

    def cross(T, ids):
        g = ids[T]
        side = (x[g].mean(1) > 0).astype(int)
        return np.nonzero(low[g] & (own[g] != side[:, None]))

    ids = f['ids']
    # Every level may need copies of its own.
    need = {int(ids[l[t, j]]) for l in f['levels'] for t, j in zip(*cross(l, ids))}
    order, out, o, side = [], [], 0, []
    remap = np.zeros(len(V), int); where = {}
    for s0, s1, t in f['shells']:
        loc = np.arange(s0, s1)
        hit = list(zip(*cross(t, loc)))
        ex = sorted({int(t[a, j]) + s0 for a, j in hit} | {v for v in need if s0 <= v < s1})
        remap[s0:s1] = o + np.arange(s1 - s0)
        for q, v in enumerate(ex): where[v] = o + s1 - s0 + q
        t2 = t.copy()
        for a, j in hit: t2[a, j] = where[int(t[a, j]) + s0] - o
        idx = np.r_[loc, np.array(ex, int)]
        order.append(idx); out.append((o, o + len(idx), t2)); o += len(idx)
        side.append(np.r_[own[loc], 1 - own[np.array(ex, int)]])
    order, side = np.concatenate(order), np.concatenate(side)
    twin = {}
    levels = []
    for l in f['levels']:
        l2 = l.copy()
        for t, j in zip(*cross(l, ids)): l2[t, j] = twin.setdefault(int(l[t, j]), len(ids) + len(twin))
        levels.append(l2)
    ex = np.array(list(twin), int)
    ids2 = np.r_[remap[ids], [where[int(ids[i])] for i in ex]].astype(int)
    g = dict(f, V=V[order], part=part[order], ao=f['ao'][order], shells=out, ids=ids2, levels=levels,
             cid=np.r_[f['cid'], f['cid'][ex]], uv=np.vstack([f['uv'], f['uv'][ex]]))
    return g, side


class Body:
    def __init__(s, f):
        o, e, _ = f['shells'][0]
        s.rig = r = base.Rig(f['sk'], f['V'][o:e], f['part'][o:e])
        s.hy = float(r.sk['hip'][:, 1].mean())
        cut = s.hy - 0.1 * r.k
        f, own = part_legs(f, r.cx, cut)
        s.f = f
        r.V, r.part = f['V'], f['part']
        s.k, s.V, s.part = r.k, f['V'].copy(), f['part']
        V = s.V; y = V[:, 1]
        s.hip = np.array([[r.cx + SG[i] * np.clip(abs(r.sk['hip'][i][0] - r.cx), 0.08, 0.11), s.hy, r.knee[i][2]] for i in (0, 1)])
        s.mid = s.hip.mean(0)
        s.l1 = np.linalg.norm(r.knee - s.hip, axis=1); s.l2 = np.linalg.norm(r.ank - r.knee, axis=1)
        core = (s.part == 0)
        s.wt = ss(s.hy - 0.02, s.hy + 0.28 * s.k, y)
        s.wh = ss(r.neck[1] - 0.03, r.neck[1] + 0.06, y) * core
        # Legs part cleanly below the crotch.
        s.side = np.where(y < cut, own.astype(float), ss(-0.05, 0.05, V[:, 0] - r.cx))
        # Tuck the parted edges into their own thigh.
        tuck = (y < cut) & core & (np.abs(V[:, 0] - r.cx) < 0.05)
        g = np.where(own > 0, 1.0, -1.0)
        V[tuck, 0] = r.cx + g[tuck] * np.maximum(g[tuck] * (V[tuck, 0] - r.cx), 0.012 * ss(cut, cut - 0.06, y[tuck]))
        s.wl = ss(s.hy + 0.07, s.hy - 0.13, y) * core
        s.arm = []
        for i in (0, 1):
            m = s.part == i + 1; a, b, c = r.sk['sh'][i], r.sk['el'][i], r.sk['hand'][i]
            _, t1 = seg_dist(V[m], a, b); _, t2 = seg_dist(V[m], b, c)
            s.arm.append(np.where((V[m] - b) @ unit(c - b) > 0, 0.5 + 0.5 * t2, 0.5 * t1))
        s.depth = max(0.08, s.mid[2] - r.back(s.hy))

    def pose(s, P):
        """Returns posed vertices, motion (channel, weight), the posed skeleton and props."""
        r, V, k = s.rig, s.V, s.k
        piv = s.mid
        at = np.asarray(P.get('at', piv), float)
        Rp = ry(P.get('spin', 0)) @ rx(P.get('pitch', 0)) @ rz(P.get('tilt', 0))
        Rt = Rp @ ry(P.get('twist', 0)) @ rx(P.get('lean', 0)) @ rz(P.get('roll', 0))
        pelvis = lambda Q: (Q - piv) @ Rp.T + at
        trunk = lambda Q: (Q - piv) @ Rt.T + at
        to_rest = lambda Q: (Q - at) @ Rt + piv
        Rh = Rt @ ry(P.get('yaw', 0)) @ rx(P.get('nod', 0)) @ rz(P.get('cock', 0))
        neck2 = trunk(r.neck)
        head = lambda Q: (Q - r.neck) @ Rh.T + neck2
        wt, wh = s.wt[:, None], s.wh[:, None]
        Q = pelvis(V) * (1 - wt) + trunk(V) * wt
        Q = Q * (1 - wh) + head(V) * wh

        y = V[:, 1]
        L = np.zeros_like(V); knees, anks, hips = [], [], []
        for i in (0, 1):
            a, b, c = s.hip[i], r.knee[i], r.ank[i]
            leg = P['legs'][i]
            A = pelvis(a)
            goal, pole = np.asarray(leg['to'], float), np.asarray(leg.get('pole', (SG[i] * 0.15, 0, 1)), float)
            l1, l2 = s.l1[i], s.l2[i]
            B, C = ik(A, goal, l1, l2, pole)
            F0 = frame(b - a, (0, 0, 1)); R1 = frame(B - A, pole) @ F0.T
            R2 = turn(R1 @ (c - b), C - B) @ R1
            ax = unit(unit(b - a) + unit(c - b))
            f = ss(-0.06, 0.06, (V - b) @ ax)[:, None]
            M = ((V - a) @ R1.T + A) * (1 - f) + ((V - b) @ R2.T + B) * f
            Rf = leg.get('foot')
            Rf = R2 @ rx(-0.35) if Rf is None else Rf
            ff = ss(0.15, 0.07, y)[:, None]
            M = M * (1 - ff) + ((V - c) @ Rf.T + C) * ff
            # The hip turns through part of the bend, which keeps its volume.
            blend = (s.wl > 0) & (s.wl < 1)
            Rb = part_turn(Rp.T @ R1, s.wl[blend])
            M[blend] = pelvis(a + np.einsum('nij,nj->ni', Rb, V[blend] - a))
            L += M * (s.side if i else 1 - s.side)[:, None]
            hips.append(A); knees.append(B); anks.append(C)
        on = (s.wl > 0)[:, None]
        Q = np.where(on, L, Q)

        ch = np.full(len(V), 4); w = s.wt.copy()
        hm = s.wh > 0.02; ch[hm] = 0; w[hm] = s.wh[hm]
        lm = s.wl > 0.05
        along = np.where(y > r.ky, 0.5 * np.clip((s.hy - y) / (s.hy - r.ky), 0, 1), 0.5 + 0.5 * np.clip((r.ky - y) / (r.ky - 0.09), 0, 1))
        ch[lm] = 3; w[lm] = np.where(s.side[lm] > 0.5, 1, -1) * (0.05 + 0.95 * along[lm])

        ctx = dict(knee=knees, ank=anks, hip=hips, at=at, head=head(r.head), trunk=trunk)
        S2, els, hands = [], [], []
        for i in (0, 1):
            m = s.part == i + 1
            a, b, c = r.sk['sh'][i], r.sk['el'][i], r.sk['hand'][i]
            spec = P['arms'][i]
            if callable(spec): spec = spec(ctx, i)
            if spec[0] == 'w':
                goal = to_rest(np.asarray(spec[1], float)); pole = np.asarray(spec[2], float) @ Rt
                E, H = ik(a, goal, r.lu[i], r.lf[i], pole)
            else: E, H = base.solve_arm(r, i, spec, to_rest)
            A2, E2, H2 = trunk(a), trunk(E), trunk(H)
            Q[m] = base.limb(V[m], a, b, c, A2, E2, H2, Rt, 0.04)
            ch[m] = 1 + i; w[m] = 0.02 + 0.98 * s.arm[i]
            S2.append(A2); els.append(E2); hands.append(H2)

        props = []
        hd = ctx['head']
        for pr in P.get('props', []):
            kind, i = pr[0], pr[1]
            d = unit(hands[i] - els[i]); c = hands[i] + d * 0.08
            if kind in ('phone', 'phone2', 'book'):
                if kind != 'phone': c = (hands[0] + hands[1]) / 2 + unit((hands[0] + hands[1]) / 2 - (els[0] + els[1]) / 2) * 0.08
                f = unit(c - hd); xx = unit(np.cross([0, 1.0, 0], f)); R = np.stack([xx, np.cross(f, xx), f], 1)
                if kind == 'book':
                    col = pr[2]
                    for g in (-1, 1):
                        Rg = R @ ry(g * 0.3); o = c + R @ [g * 0.06, 0.02, -0.02]
                        props += [(*box(o, (0.064, 0.09, 0.008), Rg), col, 1 + i), (*box(o + Rg @ [0, 0, -0.01], (0.059, 0.085, 0.004), Rg), (0.86, 0.84, 0.78), 1 + i)]
                else:
                    body, scr = slab(c, 0.037, 0.075, R)
                    props += [(*body, (0.05, 0.05, 0.06), 1 + i), (*scr, (0.16, 0.18, 0.22), 1 + i)]
            elif kind == 'cup':
                c = c + [0, -0.04, 0.01]
                props += [(*cyl(c, 0.03, 0.04, 0.11), pr[2], 1 + i), (*cyl(c + [0, 0.11, 0], 0.042, 0.04, 0.015), (0.9, 0.9, 0.88), 1 + i)]
            elif kind == 'bun':
                props.append((*box(c + d * 0.03, (0.04, 0.028, 0.045), round_=0.5), (0.72, 0.5, 0.27), 1 + i))
        # Settle a seated body onto the ground, and let nothing sink into it.
        if P.get('settle'):
            o0, e0, _ = s.f['shells'][0]
            # The seat carries the weight, so it is what touches the ground.
            seat = (s.part[o0:e0] == 0) & (np.hypot(Q[o0:e0, 0] - at[0], Q[o0:e0, 2] - at[2]) < 0.2)
            dy = float(np.clip(np.percentile(Q[o0:e0, 1][seat], 6) + 0.012, -0.02, 0.1))
            Q[:, 1] -= dy; off = np.array([0, dy, 0])
            at, neck2, hd = at - off, neck2 - off, hd - off
            S2, els, hands, hips, knees, anks = ([q - off for q in l] for l in (S2, els, hands, hips, knees, anks))
            props = [(pv - off, pt, col, c) for pv, pt, col, c in props]
        # Flesh and cloth flatten where they press on the ground.
        Q[:, 1] = np.where(Q[:, 1] < 0.04, 0.04 - 0.036 * np.tanh((0.04 - Q[:, 1]) / 0.036), Q[:, 1])
        sk = dict(pelvis=at, neck=neck2, head=hd, sh=S2, el=els, hand=hands, hip=hips, knee=knees, ankle=anks)
        return Q, ch, w, sk, props


def spec(name, r, b):
    """One pose."""
    u = lambda a, c: float(r.uniform(a, c))
    k, rig = b.k, b.rig
    d = int(r.random() < 0.5); o = 1 - d
    eye = rig.head[1] - rig.chest[1]
    P = dict(arms=[None, None], legs=[None, None], props=[], move=[0.0, 0.0], look=0.8, sway=1.0, act='idle', yaw=u(-0.2, 0.2), nod=u(0.0, 0.1))
    A, Lg = P['arms'], P['legs']
    L1, L2 = b.l1.mean(), b.l2.mean()
    cup = [(0.62, 0.45, 0.3), (0.85, 0.85, 0.82), (0.55, 0.2, 0.18), (0.25, 0.35, 0.5)][int(r.integers(4))]
    cover = [(0.5, 0.15, 0.12), (0.15, 0.25, 0.45), (0.7, 0.55, 0.2), (0.2, 0.2, 0.22)][int(r.integers(4))]
    down = lambda i: (SG[i] * 0.4, -1, -0.3)

    def on_knee(t=0.8, up=0.09, out=0.0):
        return lambda c, i: ('w', c['hip'][i] + (c['knee'][i] - c['hip'][i]) * t + [SG[i] * out, up, 0], (SG[i] * 0.8, -0.4, -0.6))

    def lap(c, i):
        # Hands gathered loosely in the lap.
        m = (c['hip'][0] + c['hip'][1]) / 2
        f = (c['knee'][0] + c['knee'][1]) / 2 - m
        return ('w', m + f * 0.75 + [SG[i] * 0.05, 0.13 + 0.02 * i, 0.02 * i], (SG[i] * 0.7, -0.6, -0.5))

    def ground(x, z):
        def at(c, i):
            # The hand stays within easy reach, so the elbow keeps a little bend.
            sh = c['trunk'](rig.sk['sh'][i])
            reach, drop = (rig.lu[i] + rig.lf[i]) * 0.95, sh[1] - 0.07
            room = np.sqrt(max(reach * reach - drop * drop, 0.004))
            v = np.array([SG[i] * x, z]); v = v * min(1, room / max(np.linalg.norm(v), 1e-3))
            return ('w', [sh[0] + v[0], 0.07, sh[2] + v[1]], (SG[i] * 0.4, 0.1, -1))
        return at

    def upper(kind, rest):
        """Arms and head for what a seated person does."""
        A[0] = A[1] = rest
        if kind == 'chat':
            A[d] = ('at', (u(0.12, 0.22), u(-0.32, -0.22), u(0.16, 0.24)), (0.3, -1, -0.3)); P['move'][d] = 1.0
            P.update(act='chat', look=0.6, twist=u(-0.25, 0.25), cock=u(-0.1, 0.1))
        elif kind == 'phone':
            for i in (0, 1): A[i] = ('at', (0.055, -0.3, 0.17), (0.3, -1, -0.2))
            P['props'].append(('phone2', 0)); P.update(act='phone', nod=0.45, yaw=0.0, look=0.3)
        elif kind == 'book':
            for i in (0, 1): A[i] = ('at', (0.1, -0.3, 0.2), (0.4, -1, -0.2))
            P['props'].append(('book', 0, cover)); P.update(act='phone', nod=0.42, yaw=0.0, look=0.2)
        elif kind == 'eat':
            A[d] = ('at', (0.1, u(-0.3, -0.22), 0.16), (0.3, -1, -0.2)); P['props'].append(('bun', d)); P['move'][d] = 1.0
            P.update(act='eat', nod=u(0.12, 0.25), yaw=0.0, look=0.5, twist=u(-0.15, 0.15))
        elif kind == 'drink':
            A[d] = ('at', (0.12, -0.3, 0.16), (0.3, -1, -0.2)); P['props'].append(('cup', d, cup)); P['move'][d] = 1.0
            P.update(act='eat', nod=u(0.0, 0.12), yaw=0.0, look=0.5, twist=u(-0.15, 0.15))

    def crossed():
        P.update(at=[0, 0.11 * k, 0], pitch=-0.05, lean=u(0.18, 0.36), settle=True)
        top = int(r.random() < 0.5)
        for i in (0, 1):
            hi = i == top
            Lg[i] = dict(to=[-SG[i] * u(0.06, 0.16), 0.1 if hi else 0.06, (u(0.3, 0.38) if hi else u(0.22, 0.28)) * k], pole=[SG[i] * 1.0, u(0.08, 0.3), 0.5])

    def knees_up(one=False):
        P.update(at=[0, 0.11 * k, 0], pitch=-0.2, lean=u(0.32, 0.5), settle=True)
        for i in (0, 1):
            if one and i == o: Lg[i] = dict(to=[SG[i] * 0.16, 0.07, (L1 + L2) * u(0.78, 0.9)], pole=[SG[i] * 1.0, 0.6, 0.2])
            else: Lg[i] = dict(to=[SG[i] * u(0.12, 0.17), 0.09, u(0.46, 0.56) * k], pole=[SG[i] * u(0.2, 0.45), 1, 0.3], foot=ry(SG[i] * 0.15))

    def on_shin(t=0.25):
        return lambda c, i: ('w', c['knee'][i] + (c['ank'][i] - c['knee'][i]) * t + [-SG[i] * 0.03, 0.06, 0.05], (SG[i] * 0.8, -0.2, -0.2))

    kind, _, what = name.partition(':')
    what = what or 'rest'
    busy = what in ('chat', 'eat', 'drink')
    if kind == 'cross':
        crossed(); upper(what, on_knee(0.85, 0.1))
        P['nod'] -= 0.6 * (P['lean'] - 0.15)
        v = r.random()
        if what == 'rest' or busy:
            # Hunched forward, forearms over the knees or hands in the lap.
            P.update(lean=u(0.3, 0.46), nod=P['nod'] - 0.1, roll=u(-0.1, 0.1))
            A[o] = on_knee(0.75, 0.08, -0.08) if v < 0.6 else lap
            if what == 'rest': A[d] = on_knee(0.9, 0.1, -0.04) if v < 0.6 else lap
    elif kind == 'side':
        # Both legs folded to one side, the trunk leaning over the other hand.
        P.update(at=[0, 0.11 * k, 0], pitch=-0.12, lean=u(0.1, 0.2), settle=True)
        for i in (0, 1):
            Lg[i] = dict(to=[SG[d] * (0.32 if i == d else 0.2), 0.07 if i == d else 0.12, (0.14 if i == d else 0.24) * k], pole=[SG[d] * 0.5, 0.12, 1])
        upper(what, lap)
        A[o] = ground(0.12, -0.06); P.update(tilt=-SG[o] * 0.1, roll=-SG[o] * u(0.2, 0.26), twist=P.get('twist', 0) * 0.5 + SG[d] * 0.15, cock=SG[o] * 0.12)
    elif kind == 'knees':
        one = what != 'rest' or r.random() < 0.4
        knees_up(one)
        upper(what, on_shin(0.2))
        P['nod'] -= 0.5 * (P['lean'] - 0.3)
        if one and r.random() < 0.45:
            A[o] = ground(0.08, -0.16); P.update(pitch=-0.42, lean=u(0.14, 0.22), roll=-SG[o] * u(0.08, 0.14), nod=P['nod'] + 0.3)
        elif one: A[o] = on_knee(0.6, 0.1); P['lean'] += 0.06
        if what == 'rest' and not one:
            for i in (0, 1): A[i] = lambda c, i: ('w', (c['knee'][0] + c['knee'][1]) / 2 + [SG[i] * 0.04, -0.08 - 0.03 * i, 0.13], (SG[i] * 1, -0.3, 0))
            P['nod'] = -0.1
    elif kind == 'recline':
        P.update(at=[0, 0.11 * k, 0], pitch=-0.62, lean=u(-0.1, 0.0), nod=0.4, sway=0.3, settle=True)
        for i in (0, 1):
            if i == d and r.random() < 0.7: Lg[i] = dict(to=[SG[i] * 0.15, 0.09, 0.52 * k], pole=[SG[i] * 0.3, 1, 0.2], foot=np.eye(3))
            else: Lg[i] = dict(to=[SG[i] * u(0.1, 0.2), 0.07, (L1 + L2) * 0.97], pole=[SG[i] * 0.6, 1, 0])
            A[i] = ground(0.08, -0.14)
        if what == 'chat':
            A[d] = ('at', (0.2, -0.25, 0.2), (0.4, -1, -0.3)); P['move'][d] = 1.0; P['act'] = 'chat'
    elif kind == 'lie':
        P.update(at=[0, b.depth + 0.01, 0], pitch=-1.55, lean=0.02, nod=-0.05, act='lie', look=0.5, sway=0.0, yaw=u(-0.3, 0.3))
        both = r.random() < 0.5
        for i in (0, 1):
            if both or i == d: Lg[i] = dict(to=[SG[i] * 0.14, 0.09, 0.55 * k], pole=[SG[i] * 0.25, 1, 0.1], foot=np.eye(3))
            else: Lg[i] = dict(to=[SG[i] * 0.16, 0.08, (L1 + L2) * 0.97], pole=[SG[i] * 0.4, 1, 0])
        if what == 'phone':
            for i in (0, 1): A[i] = ('at', (0.06, eye - 0.16, 0.2), (0.6, -1, 0))
            P['props'].append(('phone2', 0)); P.update(nod=0.3, yaw=0.0, look=0.1)
        elif r.random() < 0.5:
            for i in (0, 1): A[i] = ('at', (0.08, eye - 0.04, -0.27), (1, 0.4, 0))
        else:
            A[d] = ('at', (0.05, -0.36, 0.06), (1, -0.3, -0.3))
            A[o] = lambda c, i: ('w', c['at'] * [1, 0, 1] + [SG[i] * 0.36, 0.06, -0.05], (SG[i], 0.3, 0))
    else: raise ValueError(name)
    return P
