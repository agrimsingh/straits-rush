"""Kip, red junglefowl (Gallus gallus)."""
import numpy as np
from ck.sculpt import Sculpt, norm
from ck import body as Bd, parts as Pt, geo, feathers as Fe
from ck.mesh import merge
from ck.creature import Creature
from ck.rig import B
from ck.surface import col, mix, solid
from ck.tex import sstep
from creatures import kip_feathers as Kf, kip_head as Hd, kip_gear as Kg
from creatures.kip_head import HEAD

st = Bd.st


def feet(sc):
    a = B['footR']
    tips = []
    with sc.using(mirror=True, bone='footR', tag='foot'):
        ball = a + [0, -0.035, -0.05]
        sc.tube([a + [0, 0.02, 0.03], ball], [0.026, 0.028], k=0.015)
        for o in (-1, 0, 1):
            d = norm((o * 0.45, 0.25, -1))
            L = 0.11 if o == 0 else 0.09
            mid, end = ball + d * L * 0.5 + [0, 0.006, 0], ball + d * L
            sc.tube([ball, mid, end], [0.017, 0.014, 0.011], k=0.01)
            tips.append((end, d))
        sc.tube([ball, ball + [0, -0.01, 0.06]], [0.014, 0.01], k=0.01)
    return tips


def build():
    cr = Creature('kip')
    cr.material.update(sheen=0.6, sheenColor='#ffdca8', wrap=0.4, nightFill=1.3)
    cr.tile_share = 0.24
    cr.joint('upperArmR', offset=(-0.012, -0.02, -0.015))
    # Move the elbow toward the wrist to shorten the forearm.
    cr.joint('foreArmR', offset=(0.008, 0.0, -0.035))
    cr.joint('head', (0, 0.99, 0.17))
    cr.joint('neck', (0, 0.85, 0.19))
    S, E, W = B['upperArmR'], B['foreArmR'], B['handR']
    H, K, F = B['thighR'], B['shinR'], B['footR']
    sc = Sculpt('body')
    back = norm(E - W)

    with sc.using(region='jacket'):
        # Teardrop body: full, forward-thrust breast tapering up into the neck.
        sc.sweep([st((0, 0.37, 0.17), 0.12, 0.08), st((0, 0.45, 0.18), 0.16, top=0.15, bot=0.12),
                  st((0, 0.56, 0.185), 0.178, top=0.185, bot=0.13), st((0, 0.67, 0.19), 0.168, top=0.18, bot=0.13),
                  st((0, 0.76, 0.19), 0.13, top=0.13, bot=0.112), st((0, 0.83, 0.19), 0.094, 0.09), st((0, 0.87, 0.19), 0.078, 0.076)],
                 up=(0, 0, -1), cap0=0.6, cap1=0.5, bone=['hips', 'spine', 'chest'], flow=(0, -1, 0), tag='torso')
        # Sleeves: full at the shoulder, tapering to the cuff.
        end = W + back * (Kg.CUFF0 - 0.01)
        sc.sweep([st(S + [-0.07, 0.0, 0.01], 0.045), st(S + (E - S) * 0.22 + [-0.008, 0, 0], 0.05), st(S + (E - S) * 0.6, 0.049), st(E, 0.044),
                  st(E + (end - E) * 0.4, 0.045), st(end, 0.037)],
                 k=0.05, mirror=True, bone=['upperArmR', 'foreArmR'], tag='arm', cap1=0.3, up=(0, 1, 0))
    with sc.using(region='hackle'):
        k = HEAD.s
        sc.sweep([st((0, 0.8, 0.195), 0.09, 0.085), st((0, 0.87, 0.19), 0.082, 0.078), st((0, 0.94, 0.185), 0.064, 0.062),
                  st(HEAD.p((0, -2.6, -1.3)), 1.95 * k, 2.1 * k), st(HEAD.p((0, -0.6, -1.1)), 1.8 * k, 2.0 * k)],
                 up=(0, 0, -1), k=0.02, bone=['chest', 'neck', 'head'], tag='neck', flow=(0, -1, 0.3))
    eye = Hd.skull(sc)
    with sc.using(region='glove'):
        Bd.hand(sc, size=1.0, cuff=0.012, curl=150, rigged=cr)
    for s in 'LR':
        cr.rigopts['fingers' + s]['angle'] = 1.4
    with sc.using(region='dark'):
        sc.sweep([st(H + [0, 0.005, 0.02], 0.08), st(H + (K - H) * 0.5, 0.076, 0.07), st(K, 0.056), st(K + (F - K) * 0.3, 0.045)],
                 k=0.04, mirror=True, bone=['thighR', 'shinR'], tag='leg', cap1=0.8)
    with sc.using(region='rump'):
        # Rump through the seat port; the sickles spring from it.
        Bd.tail(cr, sc, [0.08, 0.07, 0.055, 0.04, 0.02], [0.06, 0.05, 0.042, 0.032, 0.018],
                path=[(0, 0.41, 0.25), (0, 0.44, 0.4), (0, 0.5, 0.52), (0, 0.57, 0.6)], bones=2, k=0.07, root=(0, 0.44, 0.18))
    cr.rig('tail0', amount=0.3, maxAngle=0.04)
    with sc.using(region='shank'):
        sc.tube([K + (F - K) * 0.2, K + (F - K) * 0.6, F], [0.032, 0.026, 0.026], k=0.015, mirror=True, bone='shinR', tag='shank')
        toes = feet(sc)

    cr.detail_zone(HEAD.p((0, -0.8, 0.5)), 0.12, step=0.0013, share=0.42, tex_share=0.36)
    cr.focus.append((np.array([0, 0.72, 0.16]), 0.24, 0.3, 0.42))
    cr.refine += [((0.13, 0.56, -0.3), (0.24, 0.68, -0.16), 0.0022), ((-0.24, 0.56, -0.3), (-0.13, 0.68, -0.16), 0.0022)]

    def paint(tx):
        P = tx.P
        Q = tx.sym()
        dark, glove, shank, rump = (sstep(0.3, 0.7, tx.region(r)) for r in ('dark', 'glove', 'shank', 'rump'))
        arm = tx.tag('arm', 0.006)
        # Crisp boundaries placed by geometry, hidden under the collar and cuffs.
        hack = sstep(-0.012, -0.008, Kg.collar_d(P)) * (arm < 0.5)
        dw = (Q - W) @ back
        near = np.linalg.norm(Q - W, axis=1) < 0.14
        glove = np.where(near, sstep(0.04, 0.036, dw), glove)
        rest = np.clip(1 - hack - dark - glove - shank - rump, 0, 1)
        low = sstep(Kg.HEM + 0.002, Kg.HEM - 0.002, P[:, 1]) * (arm < 0.5)
        dark = np.maximum(dark, rest * low) * (1 - rump); jacket = rest * (1 - low)
        L = tx.local(HEAD)
        jit = (tx.noise(0.008, 3, 2) - 0.5) * 0.5

        face = Hd.face_mask(L, jit) * hack
        lobe = sstep(1.05, 0.95, Hd.lobe_dist(L)) * (L[:, 0] > 1.2) * hack
        plume = np.clip(hack - face - lobe, 0, 1)

        tx.fill(Kf.hackle_color(P[:, 1]) * 0.8, mask=hack)
        is_head = sstep(0.99, 1.05, P[:, 1])
        fl = norm(np.c_[P[:, 0] * 4, -1 + 0.6 * is_head, 0.25 + 1.2 * is_head])
        tx.flow = norm(mix(tx.flow, fl, hack))
        Fe.contour(tx, plume, length=0.07, width=0.007, spacing=0.008, relief=0.7, point=0.9, fray=0.15, contrast=0.12,
                   rough=0.55, gloss=0.35, fuzz=0.5, shade=0.45, sheen='#d8a040', sheen_amt=0.35, scale=1.0 - 0.5 * is_head,
                   color_fn=lambda R, r: Kf.hackle_color(R[:, 1]) * 0.85)
        tx.grad *= (1 - np.maximum(face, lobe))[:, None]
        Hd.flesh(tx, face, stretch=(1, 0.7, 1.3))
        q = (L - eye.C) @ eye.Bm
        de = np.hypot(q[:, 0], q[:, 1]) / Hd.EYE_R
        on = (q[:, 2] > -0.5) * face
        tx.paint('#6a1a1e', sstep(0.95, 0.78, de) * on, 0.6)
        tx.paint('#c08028', sstep(0.6, 0.45, de) * (q[:, 2] > -1.2), 1.0)
        tx.fill(mix(np.broadcast_to(col('#d4cfc2'), (tx.n, 3)).copy(), col('#b8c0c4'), sstep(0.4, 0.7, tx.noise(0.01, 2, 4)) * 0.6),
                rough=0.45, fuzz=0.2, gloss=0.45, mask=lobe)
        tx.pores(lobe, size=0.002, depth=0.0001, dark=0.06)

        # Plain dark trousers.
        tx.fill('#1c2a26', rough=0.7, metal=0.0, mask=dark)
        tx.cloth(dark, kind='twill', weave=0.005, depth=0.0001, rough=0.72, fuzz=0.3, mottle=0.03)
        tx.wrinkles(dark * 0.5, (0, 0.3, 1), 0.05, 0.0012)

        tx.fill('#0b0e0e', mask=rump)
        tx.flow = norm(mix(tx.flow, np.tile([0, 0.4, 1.0], (tx.n, 1)), rump))
        Fe.contour(tx, rump, length=0.06, width=0.014, relief=0.5, point=0.6, rough=0.45, gloss=0.5, fuzz=0.1, sheen='#16382c', sheen_amt=0.5)
        tx.detail = 0.5 * rump

        tx.fill('#6f7378', rough=0.5, mask=shank)
        tx.plumage(shank, kind='scale', length=0.014, width=0.016, spacing=0.011, depth=0.0008, edge='#2e3034', edge_amt=0.6, gloss=0.4)

        tx.fill('#2a2624', mask=glove)
        tx.cloth(glove, kind='leather', weave=0.004, depth=0.00015, rough=0.5, fuzz=0.1)
        Kg.paint_jacket(tx, jacket)

    cr.add_sculpt('body', sc, paint, step=0.004)

    # A breast bone that swells when Kip puffs up.
    cr.bone('puff', 'chest', (0, 0.63, 0.2))
    cr.rig('puff', off=True)

    def puff(part, V, Wt):
        if part.name != 'body':
            return Wt
        w = sstep(0.16, 0.04, V[:, 2]) * sstep(0.45, 0.58, V[:, 1]) * sstep(0.84, 0.72, V[:, 1]) * sstep(0.2, 0.1, np.abs(V[:, 0]))
        w = w * (V[:, 2] > -0.1)
        Wt = Wt * (1 - w)[:, None]
        Wt[:, cr.skel.index('puff')] = w
        return Wt
    cr.weighers.append(puff)

    Hd.add_bill(cr)
    Hd.add_flesh(cr)
    Hd.eyes(cr, eye)
    Pt.claws(cr, merge([Pt.claw_mesh(p, d, 0.025, 0.008, bend=0.4, sides=4, seg=2) for p, d in toes]), color='#4a4640', tip='#b0a898')

    snaps = []
    for yy in (0.78, 0.71, 0.64, 0.57):
        p = sc.hit((0.018, yy, -0.4), (0, 0, 1))
        n = sc.grad(p[None], h=0.004)[0]
        snaps.append(geo.sphere(0.009, 10, 3, 0, 1.6, scale=(1, 1, 0.45)).transform(basis_z(n), p))
    cr.add_mesh('snaps', merge(snaps), solid('#c8a050', rough=0.3, metal=1.0, gloss=0.7), tile=(8, 8), bone='skin', ao=0, lods=(0,))

    Kg.add_trim(cr, sc)

    def keep(P):
        L = HEAD.local(P); L[:, 0] = np.abs(L[:, 0])
        return (Hd.face_mask(L, 0.2) < 0.1) & (Hd.lobe_dist(L) > 1.15)

    axis_z = lambda y: np.interp(y, [0.8, 0.94, 1.0, 1.1], [0.195, 0.185, 0.18, 0.175])
    Kf.add_hackles(cr, sc, axis_z, keep, Kg.collar_y)
    Kf.add_tail(cr)
    Kf.add_shed(cr, (0, 0.65, 0.2))
    return cr


def basis_z(n):
    z = norm(n); x = norm(np.cross([0, 1, 0], z))
    return np.stack([x, np.cross(z, x), z], 1)
