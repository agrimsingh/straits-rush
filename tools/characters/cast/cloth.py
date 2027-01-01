"""Garments: pattern panels assembled around the body and draped with Blender's cloth solver."""
import bpy
import numpy as np
from lib import *
from body import *
import bl


class Garment:
    """A set of quad panels (grids) sharing seam vertices."""

    def __init__(self, name):
        self.name = name; self.panels = []; self.pos = []; self.pin = []; self.slack = []

    def add(self, P, pin=0.0, slack=0.0):
        P = np.asarray(P, float).reshape(-1, 3); n = len(P)
        i0 = len(self.pos)
        self.pos += list(P)
        self.pin += list(np.broadcast_to(pin, (n,))); self.slack += list(np.broadcast_to(slack, (n,)))
        return np.arange(i0, i0 + n)

    def panel(self, name, G, closed=True, **kw):
        """G: (R, C) vertex ids. For closed panels the last column repeats the first."""
        self.panels.append(dict(name=name, G=np.asarray(G), closed=closed, **kw))
        return self.panels[-1]

    def finish(self):
        self.pos = np.array(self.pos); self.pin = np.array(self.pin, float); self.slack = np.array(self.slack, float)
        return self

    def faces(self):
        F = []
        for p in self.panels:
            G = p['G']
            q = np.stack([G[:-1, :-1], G[:-1, 1:], G[1:, 1:], G[1:, :-1]], -1).reshape(-1, 4)
            if 'skip' in p:
                q = q[~p['skip'].reshape(-1)]
            if p.get('flip'):
                q = q[:, ::-1]
            F.append(q)
        return np.concatenate(F)

    def grid(self, p):
        return self.pos[p['G']]


def collider(meshes, thick=0.004):
    obs = []
    for i, (P, T) in enumerate(meshes):
        o = bl.to_obj(f'col{i}', P, T)
        o.modifiers.new('c', 'COLLISION')
        o.collision.thickness_outer = thick; o.collision.cloth_friction = 8
        obs.append(o)
    return obs


def drape(G, frames=40, bend=0.5, grow=0.06, mass=0.2, stiff=15, dist=0.005, gravity=1.0):
    """Run Blender cloth on the garment in place. slack scales how much extra fabric each area has."""
    sc = bpy.context.scene
    me = bpy.data.meshes.new(G.name)
    F = G.faces()
    me.from_pydata(chm.to_blender(G.pos).tolist(), [], F.tolist())
    me.update()
    ob = bpy.data.objects.new(G.name, me); sc.collection.objects.link(ob)
    for nm, w in (('pin', G.pin), ('slack', G.slack)):
        vg = ob.vertex_groups.new(name=nm)
        q = np.round(np.clip(w, 0, 1) * 20).astype(int)
        for k in np.unique(q):
            if k > 0:
                vg.add(np.nonzero(q == k)[0].tolist(), k / 20, 'REPLACE')
    md = ob.modifiers.new('cloth', 'CLOTH'); s = md.settings
    s.quality = 6; s.mass = mass; s.air_damping = 2
    s.tension_stiffness = stiff; s.compression_stiffness = stiff; s.shear_stiffness = stiff * 0.5
    s.bending_stiffness = bend
    s.vertex_group_mass = 'pin'; s.pin_stiffness = 2
    s.vertex_group_shrink = 'slack'; s.shrink_min = 0.0; s.shrink_max = -grow
    s.effector_weights.gravity = gravity
    c = md.collision_settings; c.distance_min = dist; c.collision_quality = 3; c.use_self_collision = False
    md.point_cache.frame_start = 1; md.point_cache.frame_end = frames
    sc.frame_start = 1; sc.frame_end = frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    out = bl.get_pos(ob)
    sc.frame_set(1)
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    bad = ~np.isfinite(out).all(1) | (np.linalg.norm(out - G.pos, axis=1) > 0.15)
    if bad.any():
        print('I drape outliers', G.name, bad.sum())
        out[bad] = G.pos[bad]
    G.rest = G.pos.copy(); G.pos = out
    relax(G, G.pin < 0.9, 10, 0.5)
    return G


def clear(obs):
    for o in obs:
        bpy.data.objects.remove(o)


def tube_collider(P):
    """Closed collider from an open (R, C, 3) grid with duplicated seam."""
    R, C, _ = P.shape
    Q = P[:, :-1].reshape(-1, 3)
    T = grid_tris(R, C - 1, closed=True)
    m = Mesh(Q, np.zeros((len(Q), 2)), T)
    m.orient(Q - np.repeat(P[:, :-1].mean(1), C - 1, 0))
    return m.pos, m.tris


def ring_order(G, i0, i1, j0, j1):
    """Boundary of a block, starting at bottom centre."""
    C = G.shape[1] - 1
    jc = (j0 + j1) // 2
    L = [(i0, j) for j in range(jc, j1)] + [(i, j1) for i in range(i0, i1)] + [(i1, j) for j in range(j1, j0, -1)] + \
        [(i, j0) for i in range(i1, i0, -1)] + [(i0, j) for j in range(j0, jc + 1)]
    return np.array([G[i, j % C] for i, j in L])


def outward_fix(G):
    """Make every panel's winding face away from its own axis."""
    for p in G.panels:
        P = G.grid(p)
        n = grid_normals(P, p['closed'])
        c = P.mean(1, keepdims=True) if p['closed'] else p.get('inside', P.mean((0, 1)))
        # grid_normals = dv x du ; faces() order (a, b=u+1, d, c=v+1) gives du x dv
        p['flip'] = (n * (P - c)).sum() > 0


def shirt(body, hem=0.86, sleeve=0.95, ease=0.014, neck=0.03, vneck=0.0, tuck=False, flare=0.0, cuff=0.006, seed=0, R=41, C=64, hang_=0.4, sl_ease=1.0):
    G = Garment('top')
    th = np.linspace(0, 1, C + 1) * TAU - np.pi  # seam at the back
    front = np.maximum(np.cos(th), 0)
    top = 1.466 - neck * front ** 2 - vneck * np.clip(1 - np.abs(th) / 0.6, 0, 1)
    bot = hem + 0 * th + (0 if tuck else 0.012 * np.abs(np.sin(th)) ** 4)
    v = np.linspace(0, 1, R)[:, None]
    # rows: hem .. 1.40 evenly, then the shoulder slope in to the neckline
    vs = 0.8
    Y = np.where(v < 0.5, mix(bot[None], 1.27, v / 0.5), np.where(v < vs, mix(1.27, 1.40, (v - 0.5) / 0.3), mix(1.40, np.maximum(top, 1.44)[None], (v - vs) / (1 - vs))))
    TH = np.broadcast_to(th, Y.shape)
    # fabric hangs from the chest instead of following the waist
    e = ease * (1 - 0.6 * sm(1.36, 1.45, Y)) * (1 - 0.3 * g(Y, 1.1, 0.1)) + flare * sm(1.15, min(hem, 1.0), Y)
    if tuck:
        e = e * (0.3 + 0.7 * sm(hem, hem + 0.08, Y))
    P = body.torso(np.maximum(Y, 0.9), TH, e); P[..., 1] = Y
    hang = body.torso(np.clip(Y, 1.27, 2), TH, e)
    # cloth falls from the chest in front and follows the waist at the sides
    k = (sm(1.27, 1.15, Y) * (0.2 if tuck else hang_ * (0.5 + 0.8 * np.abs(np.cos(TH)))))[..., None]
    rad = lambda A: np.hypot(A[..., 0], A[..., 2] - 0.01)
    H = np.where((rad(hang) > rad(P))[..., None], mix(P, hang, k), P); H[..., 1] = Y
    P = H
    # pull the neckline onto the neck
    nr = (0.059 if body.fem < 0.5 else 0.054) + 0.005 * body.build + max(neck - 0.03, 0) * 0.3
    ringp = np.stack([nr * np.sin(th), top, 0.014 - (nr + 0.004) * np.cos(th)], -1)
    kn = sm(vs + 0.05, 1.0, v)[..., None]
    P = mix(P, ringp[None], kn ** 1.5)
    # small seeded irregularity so folds start
    wob = (fbm(P * 7 + seed * 3.1, 2) - 0.5) * 0.004 * sm(1.4, 1.3, Y)
    P = P + wob[..., None] * norm(P * [1, 0, 1] - [0, 0, 0.01])
    pin = np.maximum(sm(1.36, 1.42, Y) * 0.9 + (v > 0.95), 0.6 * sm(0.1, 0.14, np.abs(P[..., 0])) * sm(1.24, 1.3, Y))
    if tuck:
        pin = np.maximum(pin, sm(hem + 0.03, hem, Y))
    slack = sm(1.38, 1.25, Y) * (0.6 + 0.8 * fbm(P * 6 + 5 + seed, 2))
    if tuck:
        slack = slack * (0.6 + 0.8 * g(Y, hem + 0.07, 0.06))
    ids = G.add(P[:, :-1], pin[:, :-1].ravel(), np.clip(slack[:, :-1], 0, 1).ravel()).reshape(R, C)
    T = np.c_[ids, ids[:, :1]]
    skip = np.zeros((R - 1, C), bool)
    G.panel('torso', T, skip=skip, kind='torso')
    armw = [np.zeros(len(G.pos))]
    for side in ((-1, 1) if sleeve > 0 else ()):
        jc = C // 4 if side < 0 else 3 * C // 4
        col = Y[:, jc]
        i0, i1, hw = 20, 32, 4
        skip[i0:i1, jc - hw:jc + hw] = True
        ring = ring_order(T, i0, i1, jc - hw, jc + hw)
        n = len(ring) - 1
        B0 = np.array(G.pos)[ring]
        # round the rectangular armhole into an oval
        cen = B0[:-1].mean(0)
        ext = np.abs(B0 - cen).max(0)
        ang = np.arctan2((B0[:, 1] - cen[1]) / ext[1], (B0[:, 2] - cen[2]) / ext[2])
        ov = B0.copy(); ov[:, 1] = cen[1] + ext[1] * np.sin(ang); ov[:, 2] = cen[2] + ext[2] * 1.05 * np.cos(ang)
        ov[:, 0] = cen[0] + side * (0.02 * np.sin(ang) + 0.006); ov[:, 1] += 0.01 * np.maximum(np.sin(ang), 0)
        B0 = ov
        for k, i in enumerate(ring[:-1]):
            G.pos[i] = B0[k]; G.pin[i] = 0.8
        # angle around the arm for each ring vertex: -pi at the armpit (inner), 0 outer
        a = np.linspace(-np.pi, np.pi, n + 1)
        # determine direction: does the ring go toward the front first?
        dirn = 1 if B0[2, 2] < B0[0, 2] else -1
        tha = np.pi / 2 + dirn * a
        ns = max(8, int(sleeve * 40) // 4 * 4)
        rows = [ring]
        t0 = 0.10
        for r in range(1, ns + 1):
            s = r / ns
            t = mix(0.02, sleeve, s)
            gr = (ease * 0.5 + 0.002) * sl_ease
            if sleeve > 0.8:
                gr = gr + 0.002 * g(t, sleeve - 0.14, 0.08)
                gr = mix(gr, cuff, sm(sleeve - 0.12, sleeve - 0.08, t))
            else:
                gr = gr + 0.004 * s
            tt = mix(t0, sleeve, max(0, (s - 0.15) / 0.85))
            Q = body.arm(side, tt, tha, gr)
            # tilt the sleeve head so the cap rounds over the deltoid
            tilt = 1 - sm(0.1, 0.35, tt)
            sn = np.sin(tha)
            Q[:, 1] += tilt * (0.045 * np.maximum(sn, 0) + 0.06 * np.minimum(sn, 0))
            Q[:, 0] -= side * 0.008 * (1 - sm(0.1, 0.5, tt))
            b = min(1, (r / ns) * sleeve / 0.14)
            Q = mix(B0, Q, b)
            Q[:, 1] += 0.012 * np.sin(np.pi * b) * np.maximum(sn, 0)
            pn = 0.8 * sm(0.3, 0.15, tt) + (0.8 * sm(sleeve - 0.1, sleeve - 0.06, tt) if sleeve > 0.8 else 0)
            sl = (0.5 + 0.5 * g(tt, 0.55, 0.15) + 0.5 * g(tt, sleeve - 0.16, 0.07)) * sm(0.2, 0.4, tt)
            ids = G.add(Q[:-1], min(pn, 1), min(sl, 1))
            armw.append(np.full(n, sm(0.0, 1.0, b)))
            rows.append(np.r_[ids, ids[0]])
        G.panel('sleeve' + ('L' if side < 0 else 'R'), np.array(rows), kind='sleeve', side=side)
    if sleeve <= 0:
        # sleeveless: cut away the shoulder caps
        pos = np.array(G.pos)
        for jc in (C // 4, 3 * C // 4):
            i0, i1, hw = 22, 33, 4
            skip[i0:i1, jc - hw:jc + hw] = True
            # round the cut into an oval armhole
            for i in range(i0 - 4, i1 + 4):
                for j in range(jc - hw - 4, jc + hw + 5):
                    bi, bj = min(max(i, i0), i1), min(max(j, jc - hw), jc + hw)
                    dd = max(abs(i - bi), abs(j - bj))
                    yy = (bi - (i0 + i1) / 2) / ((i1 - i0) / 2); zz = (bj - jc) / hw
                    an = np.arctan2(yy, zz)
                    ty = (i0 + i1) / 2 + (i1 - i0) / 2 * 1.1 * np.sin(an); tz = jc + hw * 1.15 * np.cos(an)
                    src = lambda r_, c_: sample(pos[T], np.array(r_ / (R - 1)), np.array(c_ / C))
                    G.pos[T[i, j]] = pos[T[i, j]] + (src(ty, tz) - pos[T[bi, bj]]) * (1 - sm(0, 4.5, dd))
    G.finish()
    G.arm = np.concatenate(armw)
    relax(G, (np.abs(G.pos[:, 0]) > 0.1) & (G.pos[:, 1] > 1.24), 8 if sleeve > 0 else 3)
    G.W = w_upper(G.pos, G.arm) if sleeve > 0 else w_torso(G.pos)
    if hem < 0.85:
        m = (G.pos[:, 1] < 0.98) & (G.arm == 0)
        G.W[m] = w_skirt(G.pos[m])
    smooth_w(G, 6)
    outward_fix(G)
    return G


def relax(G, mask, n=4, w=0.5):
    F = G.faces()
    E = np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 3]], F[:, [3, 0]]]), 1), axis=0)
    for _ in range(n):
        acc = np.zeros_like(G.pos); cnt = np.zeros(len(acc))
        for a, b in ((0, 1), (1, 0)):
            np.add.at(acc, E[:, a], G.pos[E[:, b]]); np.add.at(cnt, E[:, a], 1)
        m = mask & (cnt > 2)
        G.pos[m] = mix(G.pos[m], acc[m] / cnt[m, None], w)


def smooth_w(G, n=4):
    F = G.faces()
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 3]], F[:, [3, 0]]])
    for _ in range(n):
        acc = G.W.copy(); cnt = np.ones(len(acc))
        np.add.at(acc, E[:, 0], G.W[E[:, 1]]); np.add.at(cnt, E[:, 0], 1)
        np.add.at(acc, E[:, 1], G.W[E[:, 0]]); np.add.at(cnt, E[:, 1], 1)
        G.W = acc / cnt[:, None]


def trousers(body, waist=1.0, length=1.0, ease=0.012, loose=0.5, seed=0, C=48):
    """Pelvis panels splitting into two legs. Column 0 of each leg is the inseam."""
    G = Garment('bottom')
    half = C // 2
    Rp = 13
    # pelvis ring: index 0 front centre, going toward +X
    th = np.arange(C) / C * TAU
    crotch = 0.835
    rows = []
    for r in range(Rp):
        s = r / (Rp - 1)
        y = mix(waist, crotch + 0.03, s) - 0.012 * np.maximum(np.cos(th), 0) * (1 - s)
        P = body.torso(np.maximum(y, 0.86), th, ease)
        P[:, 1] = y
        if s > 0.5:
            # blend toward the union of both thighs
            k = sm(0.5, 1.0, s)
            Q = P.copy()
            for side in (-1, 1):
                m = (np.sin(th) * side) > 1e-6
                a = np.where(side > 0, th[m], TAU - th[m])  # 0 front .. pi back
                L = body.leg(side, (0.9 - y[m]) / LEGLEN, mix(-0.9, np.pi + 0.9, a / np.pi), ease)
                Q[m] = L
            Q[0] = [0, y[0] - 0.005, P[0, 2] + 0.01]; Q[half] = [0, y[0] - 0.005, P[half, 2] - 0.01]
            P = mix(P, Q, k)
        rows.append(G.add(P, np.maximum(sm(0.3, 0.1, s), 0.5 * sm(0.6, 1, s)), 0.2 * s))
    T = np.array(rows); T = np.c_[T, T[:, :1]]
    G.panel('hips', T, kind='hips')
    nb = 8
    F0, B0 = np.array(G.pos[T[-1, 0]]), np.array(G.pos[T[-1, half]])
    f = np.linspace(0, 1, nb + 2)[1:-1]
    br = mix(B0, F0, f[:, None]); br[:, 1] -= 0.035 * np.sin(np.pi * f)
    bridge = G.add(br, 0.8, 0.0)
    legw = [np.full(len(G.pos), np.nan)]
    sidew = [np.zeros(len(G.pos))]
    for side in (-1, 1):
        outer = [T[-1, (j * side) % C] for j in range(half + 1)]  # front -> outer -> back
        ring = np.array(list(bridge[nb // 2:]) + outer + list(bridge[:nb // 2 + 1]))
        n = len(ring) - 1
        a = np.arange(n + 1) / n * TAU - np.pi / 2  # start inner, go to front
        R0 = np.array(G.pos)[ring]
        nl = max(8, int(44 * length) // 4 * 4)
        rws = [ring]
        for r in range(1, nl + 1):
            s = r / nl
            t = mix(0.1, length, s)
            rx, rz, dz, dx = body.leg_r(t)
            # straight-cut legs keep width below the knee
            kx, kz, _, _ = body.leg_r(0.5)
            fall = mix(0.0, 1.0, loose)
            wx = np.maximum(rx + ease, (kx + ease) * mix(0.8, 1.05, fall) * (1 - 0.12 * sm(0.5, 1, t) * (1 - fall)) * (t > 0.45))
            wz = np.maximum(rz + ease, (kz + ease) * mix(0.8, 1.08, fall) * (1 - 0.12 * sm(0.5, 1, t) * (1 - fall)) * (t > 0.45))
            cx = 0.09 + dx * 0.5 + 0.004
            if loose <= 0.05:
                wx, wz, cx = rx + ease, rz + ease, 0.09 + dx
            if length < 0.6:
                wx = wx + 0.012 * loose * s; wz = wz + 0.012 * loose * s
            wx = min(wx, cx - 0.004) if t > 0.2 else wx
            Q = np.stack([side * (cx + wx * np.sin(a)), np.full(n + 1, 0.9 - t * LEGLEN), dz * 0.6 - wz * np.cos(a)], -1)
            bl = min(0.22, length * 0.6)
            Q = mix(R0, Q, sm(0, bl, s * length) * 0.8 + 0.2 * min(1, s * length / bl))
            sl = 0.35 + 0.6 * g(t, 0.52, 0.1) + 0.7 * g(t, 0.93, 0.07) * sm(0.15, 0.3, t)
            ids = G.add(Q[:-1], 0.7 * sm(length - 0.03, length, t), min(sl, 1))
            legw.append(np.full(n, sm(0.0, 0.25, s * length))); sidew.append(np.full(n, side))
            rws.append(np.r_[ids, ids[0]])
        G.panel('leg' + ('L' if side < 0 else 'R'), np.array(rws), kind='leg', side=side)
    G.finish()
    lw = np.concatenate(legw); sw = np.concatenate(sidew)
    W0 = w_lower(G.pos)
    W = W0.copy()
    for side in (-1, 1):
        m = sw == side
        base = w_lower(G.pos[m], None)
        full = w_leg(G.pos[m], side)
        W[m] = mix(base, full, lw[m, None])
    G.W = W
    relax(G, (G.pos[:, 1] > 0.74) & (G.pos[:, 1] < 0.93), 10)
    smooth_w(G, 5)
    outward_fix(G)
    return G


def body_colliders(body, pose=None, grow=0.0):
    out = []
    th = np.linspace(0, TAU, 41)
    y = np.linspace(0.80, 1.52, 40)
    parts = [(body.torso(y[:, None], th[None], grow), None)]
    for s in (-1, 1):
        parts.append((body.arm(s, np.linspace(0.05, 1.04, 32)[:, None], th[None, ::2], grow - 0.004), ('a', s)))
        parts.append((body.leg(s, np.linspace(-0.08, 1.02, 40)[:, None], th[None, ::2], grow), ('l', s)))
    for P, k in parts:
        if pose is not None and k and k[0] == 'a':
            P = skin(P.reshape(-1, 3), w_arm(P.reshape(-1, 3), k[1]), pose).reshape(P.shape)
        out.append(tube_collider(P))
    return out


def drape_posed(G, body, pose, extra=(), **kw):
    G.pos = skin(G.pos, G.W, pose)
    obs = collider(body_colliders(body, pose, -0.004) + list(extra))
    drape(G, **kw)
    clear(obs)
    G.posed = G.pos.copy()
    G.pos = unskin(G.pos, G.W, pose)
    return G


def layer_over(G, under, gap=0.016):
    """Keep an untucked top outside the trousers and let it follow their skinning."""
    T = G.panels[0]['G'][:, :-1]
    P = G.pos[T].copy()
    U = under.pos
    ua = np.arctan2(U[:, 0], -(U[:, 2] - 0.01)); ur = np.hypot(U[:, 0], U[:, 2] - 0.01)
    top = U[:, 1].max() + 0.04
    push = np.zeros(T.shape)
    for i, j in zip(*np.nonzero(P[..., 1] < top)):
        x, y, z = P[i, j]
        a = np.arctan2(x, -(z - 0.01)); r = np.hypot(x, z - 0.01)
        m = (np.abs(U[:, 1] - y) < 0.03) & (np.abs((ua - a + np.pi) % TAU - np.pi) < 0.2)
        if m.any():
            push[i, j] = max(0, ur[m].max() + gap - r)
    # spread the correction so the cloth stays smooth
    sp = push.copy()
    for _ in range(6):
        nb = np.maximum.reduce([np.roll(sp, 1, 1), np.roll(sp, -1, 1), np.roll(sp, 1, 0), np.roll(sp, -1, 0)])
        sp = np.maximum(push, 0.5 * sp + 0.5 * nb * 0.95)
    d = norm((P - [0, 0, 0.01]) * [1, 0, 1])
    P = P + d * sp[..., None]
    G.pos[T] = P
    G.posed[T] = G.posed[T] + d * sp[..., None]
    ids = T[P[..., 1] < 1.0]
    if len(ids):
        q = G.pos[ids]
        G.W[ids] = w_skirt(q, 0.98, 1.0 if P[..., 1].min() < 0.84 else 0.6)
        smooth_w(G, 4)


def hide_under(under, top, margin=0.2):
    """Drop the part of the lower garment that a long top always covers, so it cannot poke through in motion."""
    lim = top.grid(top.panels[0])[0, :, 1].max() + margin
    keep = []
    for p in under.panels:
        Y = under.grid(p)[..., 1].min(1)
        hid = Y > lim
        if hid.all(): continue
        n = int(np.argmin(hid)) if hid[0] else 0
        if n > 0 and hid[:n].all(): p['cut'] = n
        keep.append(p)
    under.panels = keep


def skirt(body, waist=1.0, hem=0.5, ease=0.01, flare=0.06, seed=0, C=64):
    G = Garment('bottom')
    R = max(17, int((waist - hem) * 60))
    th = np.linspace(0, 1, C + 1)[:-1] * TAU - np.pi
    v = np.linspace(0, 1, R)[:, None]
    Y = mix(waist, hem, v) + 0.006 * np.sin(3 * th + seed)[None] * v
    TH = np.broadcast_to(th, Y.shape)
    e = ease * sm(0, 0.15, v) + 0.004 + flare * sm(0.9, hem, Y) ** 1.2
    P = body.torso(np.maximum(Y, 0.9), TH, e); P[..., 1] = Y
    # below the hips the skirt spans both thighs
    P[..., 2] = 0.01 + (P[..., 2] - 0.01) * (1 + 0.25 * sm(0.9, 0.6, Y))
    ids = G.add(P, (sm(0.2, 0.05, v) + 0 * Y).ravel(), (0.5 * sm(0.2, 0.8, v) + 0 * Y).ravel()).reshape(R, C)
    G.panel('skirt', np.c_[ids, ids[:, :1]], kind='skirt')
    G.finish()
    G.W = w_skirt(G.pos, min(waist, 1.0))
    outward_fix(G)
    return G
