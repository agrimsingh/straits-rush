"""Model the hero Mika: the standard Mika's anatomy under the hero rebuild's clothing.

Run in the creature virtualenv. Writes WORK/model.pkl for bake.py and build.py.
"""
import importlib.util, math, os, pickle, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shape import *
from scipy.spatial import cKDTree
import pipeline as pl
import racerlib as R
from racerlib import GRIP
from geo import Mesh, ellipsoid, frame, grid, lathe, merge, rot, spline, sweep
from pipeline import Asset, Mat

CK = os.path.join(pl.ROOT, 'tools/vehicles/creatures')
sys.path.append(CK)
from ck import anatomy as An, body as Bd, kernel as K
from ck.creature import Creature
from ck.mesh import mesh_sculpt, simplify, simplify_zoned, vertex_normals, Mesh as CMesh
from ck.rig import auto_weights, top4
from ck.sculpt import Frame, Sculpt, basis

spec = importlib.util.spec_from_file_location('standard_mika', os.path.join(CK, 'creatures/mika.py'))
O = importlib.util.module_from_spec(spec); spec.loader.exec_module(O)
HEAD = O.HEAD = Frame.anatomical(HO, scale=HK, pitch=-5)


class Field(R.Sculpt):
    """The standard sculpt sampled on a grid, so the hero clothing can be fitted to it."""

    def __init__(self, sc, step=0.003):
        lo, hi = sc.bounds
        super().__init__(lo - 0.03, hi + 0.03, step)
        ax = [self.lo[i] + np.arange(self.shape[i]) * step for i in range(3)]
        ops, nodes = sc.compile()
        self.d = K.eval_grid(ops, nodes, len(ops), *ax, 0.15, 6)


def conv(m):
    return Mesh(m.v, m.f, m.n)


def shot_anatomy():
    """The body the generated photographs were made from."""
    cr = Creature('mika')
    sc = Sculpt('body')
    k = HK
    with sc.using(region='suit'):
        # Narrower, sloping shoulders that flow out of the neck.
        Bd.torso(sc, hip=(0.168, 0.128), waist=(0.16, 0.135), chest=(0.152, 0.122), shoulder=(0.125, 0.105), belly=0.02, e=2.1)
        with sc.using(mirror=True):
            sc.ell((0.068, 0.71, 0.125), (0.07, 0.055, 0.05), k=0.06, bone='chest', tag='torso')
            sc.ell((0.075, 0.715, 0.275), (0.06, 0.075, 0.05), k=0.06, bone='chest', tag='torso')
            sc.tube([(0.04, 0.845, 0.2), (0.1, 0.81, 0.195), (0.165, 0.765, 0.185)], [0.05, 0.045, 0.04], k=0.07, bone=['chest', 'clavicleR'], tag='torso')
        Bd.arm(sc, r=(0.052, 0.045, 0.035), k=0.06, stop=0.93)
        Bd.leg(sc, r=(0.08, 0.06, 0.042), k=0.05)
        with sc.group(k=0.03):
            sc.sweep([Bd.st((0, 0.76, 0.195), 0.135, 0.11), Bd.st((0, 0.84, 0.19), 0.12, 0.107), Bd.st(HEAD.p((0, -8.5, -4.6)), 7.6 * k + 0.005, 7.0 * k + 0.005),
                      Bd.st((0, 0.97, 0.17), 0.09, 0.09)], up=(0, 0, -1), bone=['chest', 'neck'], tag='collar')
            sc.plane(O.COLLAR_C + [0, -0.022, 0], O.COLLAR_N, k=0.006)
    O.neck(sc)
    eye, mouth = O.head(sc)
    ebase, ecen, eup, eface = O.ears(sc)
    cr.bone('earR', 'head', HEAD.p(ebase), tip=HEAD.p(ecen + eup * 1.5), mirror=True)
    cr.rig('earR', mirror=True, dir=tuple(norm(HEAD.d(eup))), amount=0.8)
    with sc.using(region='paw'):
        # Short, blunt, partly webbed fingers.
        Bd.hand(sc, size=1.12, fingers=4, curl=120)
        d = norm(J['foreArmR'] - J['handR'])
        sc.tube([J['handR'], J['handR'] + d * 0.05], [0.032, 0.034], k=0.01, mirror=True, bone='handR', tag='hand')
        Bd.foot(sc, length=0.15, width=0.05, thick=0.035, toes=4)
    with sc.using(region='fur'):
        Bd.tail(cr, sc, SHOT_W, SHOT_H, path=SHOT_TAIL, k=0.05, root=(0, 0.4, 0.22), e=2.1, fit=False)
    cr.rig('tail0', amount=0.6, maxAngle=0.12)
    nose = O.nose(sc)
    sc.include(nose, k=0.002, cut=True, inflate=-0.0015)
    return cr, sc, nose, eye, mouth, (ecen, eup, eface)


def ears(sc, s=0.8):
    """The standard ears, slightly smaller."""
    with sc.using(HEAD, bone='earR', region='fur', mirror=True):
        p, _ = An.on_skin(sc, [(6.5, 0.8, -1.9)], origin=(0, 0.3, -1.9))
        base = p[0]
        up, face = norm((0.75, 0.45, -0.75)), norm((0.8, 0.0, 0.8))
        c = base + up * 0.45 * s + [0.15 * s, 0, 0]
        z = norm(face - up * (face @ up))
        M = np.stack([norm(np.cross(up, z)), up, z], 1)
        sc.ell(c, A((1.65, 1.35, 0.6)) * s, R=M, k=1.0 * s, tag='ear')
        sc.ell(c - (z * 0.45 + up * 0.3) * s, A((1.3, 1.2, 0.7)) * s, R=M, k=0.9 * s, tag='ear')
        sc.ell(c + (z * 0.6 + up * 0.25) * s, A((1.1, 0.85, 0.5)) * s, R=M, k=0.35 * s, cut=True)
        return base, c, up, z


def nose(body):
    """Wide, flat rhinarium with the species' peaked top and recessed nostrils. Returns it and the nostrils."""
    sc = Sculpt('nose')
    with body.using(HEAD):
        f = body.hit((0, -0.4, 30), (0, 0, -1))[2] - 1.0
    y = -0.35
    with sc.using(HEAD, bone='head', region='nose'):
        sc.loft([dict(at=f - 1.9, top=y + 1.8, bot=y - 1.0, w=1.2, mid=y + 0.4, e=2.2, pinch=0.8),
                 dict(at=f - 0.4, top=y + 1.45, bot=y - 1.2, w=2.15, mid=y - 0.1, e=2.5, pinch=0.7),
                 dict(at=f + 0.4, top=y + 1.1, bot=y - 1.1, w=2.05, mid=y - 0.2, e=2.6, pinch=0.6)],
                cap0=0.6, cap1=0.4)
        with sc.using(mirror=True):
            sc.ell((1.25, y - 0.25, f + 0.45), (0.85, 0.72, 0.55), k=1.0)
        with sc.using(mirror=True):
            hit = sc.hit((1.3, y - 0.35, 30), (0, 0, -1))
            d = norm((0.45, 0.0, 1.0))
            M = basis(d) @ rot((0, 0, 1), -0.35)
            sc.ell(hit + d * 0.1, (0.36, 0.2, 0.5), R=M, k=0.12, cut=True)
        An.groove(sc, [(0, y - 0.6, 30), (0, y - 1.0, 30), (0, y - 1.4, 30)], [0.03, 0.07, 0.1], k=0.25, toward=(0, 0, -1))
    return sc, HEAD.p(hit - d * 0.2), (y, f)


def anatomy():
    cr = Creature('mika')
    cr.joint('upperArmR', tuple(SHOULDER))
    sc = Sculpt('body')
    k, st = HK, Bd.st
    s, el, w = J['upperArmR'], J['foreArmR'], J['handR']
    with sc.using(region='suit'):
        # One tapered mass from the hips into the neck, with no square shoulders.
        sc.sweep([st((0, 0.36, 0.17), 0.135, 0.077), st((0, 0.43, 0.18), 0.17, 0.128),
                  st((0, 0.54, 0.195), 0.166, top=0.155, bot=0.135), st((0, 0.66, 0.2), 0.152, 0.124),
                  st((0, 0.75, 0.195), 0.138, 0.114), st((0, 0.82, 0.19), 0.12, 0.104)],
                 up=(0, 0, -1), cap0=0.6, cap1=0.6, bone=['hips', 'spine', 'chest'], flow=(0, -1, 0), tag='torso')
        with sc.using(mirror=True):
            sc.ell((0.062, 0.69, 0.125), (0.065, 0.06, 0.05), k=0.06, bone='chest', tag='torso')
            sc.ell((0.068, 0.69, 0.272), (0.058, 0.08, 0.048), k=0.06, bone='chest', tag='torso')
            sc.tube([(0.06, 0.84, 0.195), (0.11, 0.79, 0.19), s + [-0.01, 0.0, 0]], [0.05, 0.046, 0.04], k=0.07, bone=['chest', 'clavicleR'], tag='torso')
        Bd.limb(sc, s, el, w, (0.047, 0.044, 0.035), bones=['upperArmR', 'foreArmR'], k=0.06, bulge=0.08, into=(-0.05, 0.03, 0.01), stop=0.93, up=(1, 0, 0.3))
        Bd.leg(sc, r=(0.08, 0.06, 0.042), k=0.05)
        with sc.group(k=0.03):
            sc.sweep([st((0, 0.76, 0.195), 0.135, 0.11), st((0, 0.84, 0.19), 0.12, 0.107), st(HEAD.p((0, -8.5, -4.6)), 7.6 * k + 0.005, 7.0 * k + 0.005),
                      st((0, 0.97, 0.17), 0.09, 0.09)], up=(0, 0, -1), bone=['chest', 'neck'], tag='collar')
            sc.plane(O.COLLAR_C + [0, -0.022, 0], O.COLLAR_N, k=0.006)
    O.neck(sc)
    eye, mouth = O.head(sc)
    ebase, ecen, eup, eface = ears(sc)
    cr.bone('earR', 'head', HEAD.p(ebase), tip=HEAD.p(ecen + eup * 1.5), mirror=True)
    cr.rig('earR', mirror=True, dir=tuple(norm(HEAD.d(eup))), amount=0.8)
    with sc.using(region='paw'):
        # Short, blunt, partly webbed fingers.
        Bd.hand(sc, size=1.12, fingers=4, curl=120)
        d = norm(el - w)
        sc.tube([w, w + d * 0.05], [0.032, 0.034], k=0.01, mirror=True, bone='handR', tag='hand')
        Bd.foot(sc, length=0.15, width=0.05, thick=0.035, toes=4)
    with sc.using(region='fur'):
        Bd.tail(cr, sc, TAIL_W, TAIL_H, path=TAIL, k=0.05, root=(0, 0.4, 0.22), e=2.2, fit=True)
    cr.rig('tail0', amount=0.6, maxAngle=0.12)
    ns, nostril, (y, f) = nose(sc)
    sc.include(ns, k=0.002, cut=True, inflate=-0.0015)
    # Clear the muzzle in front of the nose so it stays exposed.
    with sc.using(HEAD, mirror=True):
        sc.ell((0.9, y - 0.1, f + 1.6), (1.1, 0.85, 1.3), k=0.4, cut=True)
    return cr, sc, ns, nostril, eye, mouth, (ecen, eup, eface)


def tufts(m, count, where, flow, length, width, seed):
    """A few tapered clumps of damp fur that lift off the surface and break the outline."""
    rng = np.random.default_rng(seed)
    cand = np.flatnonzero(where(m.v, m.n))
    rng.shuffle(cand)
    picked, out = [], []
    for i in cand:
        p, n = m.v[i], m.n[i]
        if any(np.linalg.norm(p - q) < length * 0.7 for q in picked):
            continue
        picked.append(p)
        d = flow(p[None])[0] + rng.normal(0, 0.12, 3)
        d = norm(d - n * (d @ n))
        L, W = length * rng.uniform(0.8, 1.25), width * rng.uniform(0.8, 1.2)
        t = np.linspace(0, 1, 6)[:, None]
        path = p + d * L * t + n * (W * (-0.7 + 1.15 * np.sin(np.pi * t * 0.6)))
        r = W * (1 - 0.95 * t[:, 0] ** 1.3)
        out.append(sweep(path, 1.0, 6, caps=False, up=n, scale=np.c_[r, r * 0.4]))
        if len(out) == count:
            break
    return merge(*out)


def both(a, rig, mat, m, bone='head', **kw):
    for s in (1, -1):
        b = bone if bone == 'head' else bone + ('R' if s > 0 else 'L')
        a.add(mat, m if s > 0 else m.mirror(), skin=rig.rigid(b), **kw)


def main():
    c0 = HEAD.p((0, -1.5, 1.0))
    _, old, old_nose, *_ = shot_anatomy()
    shot = [conv(simplify(mesh_sculpt(old, 0.004, [(c0 - 0.17, c0 + 0.17, 0.002)]), 150000)), conv(simplify(mesh_sculpt(old_nose, 0.001), 1500))]
    cr, sc, nose, nostril, eye, mouth, (ecen, eup, eface) = anatomy()
    rig = R.Rig()
    for n, par, pos in cr.skel.bones[len(R.SKELETON):]:
        rig.bone(n, par, pos, **cr.rigopts.get(n, {}))
    outfit.rig = rig
    mats = {
        'skin': Mat(gloss=0.45), 'eye': Mat('#1c100a', rough=0.06, gloss=1.0), 'lid': Mat('#4f3b2d', rough=0.6, gloss=0.4, fuzz=0.7),
        'nose': Mat('#3d2c29', rough=0.3, gloss=0.55), 'tuft': Mat('#5a4231', rough=0.5, gloss=0.4, fuzz=0.6), 'cloth': Mat('#c4bfb2', rough=0.9, gloss=0.2, fuzz=0.6),
        'cuff': Mat('#17403f', rough=0.95, gloss=0.1, fuzz=0.05), 'strap': Mat('#2b2d30', rough=0.6, gloss=0.4),
        'goggle': Mat('#2c2e30', rough=0.4, gloss=0.5), 'rim': Mat('#c4beb0', rough=0.35, gloss=0.5),
        'lens': Mat('#6a4a2a', rough=0.08, metal=0.35, gloss=0.8), 'whisker': Mat('#c8c0b2', rough=0.6, gloss=0.3),
    }
    a = Asset('mika', mats, 2048)
    a.groups = {'body': dict(extrude=0.008, reach=0.02, ground=False, ao_res=1024, sees=['face', 'cloth']),
                'face': dict(extrude=0.003, reach=0.008, ground=False, ao_res=1024, sees=['body']),
                'cloth': dict(extrude=0.0015, reach=0.004, ground=False, ao_res=1024, sees=['body']),
                'hair': dict(extrude=0.001, reach=0.003, ground=False, ao_res=256)}
    a.ao_dist = 0.2

    c = HEAD.p((0, -1.5, 1.0))
    dense = mesh_sculpt(sc, 0.0035, [(c - 0.17, c + 0.17, 0.0015), (GRIP - 0.07, GRIP + 0.07, 0.002), (GRIP * [-1, 1, 1] - 0.07, GRIP * [-1, 1, 1] + 0.07, 0.002)])
    pl.log('meshed', len(dense.f))
    # The hero rebuild's folds, in the mesh itself.
    sm = suit_mask(dense.v)
    seam = np.exp(-((np.abs(panel_d(dense.v)) - 0.006) / 0.004) ** 2)
    (ch, _, _), cw = clumps(dense.v)
    disp = (relief(dense.v) * 0.0055 + seam * 0.0018) * sm + ch * cw * np.where(is_tail(dense.v), 0.003, 0.0008) * (1 - sm)
    moved = CMesh(dense.v + dense.n * disp[:, None], dense.f); moved.normals()
    high = conv(simplify(moved, 500000)); high.smooth_normals()
    low = simplify_zoned(moved, 37000, [(c, 0.17, 0.4), (A((0, 0.53, 0.8)), 0.3, 0.14), (GRIP, 0.08, 0.04), (GRIP * [-1, 1, 1], 0.08, 0.04)])
    mn = vertex_normals(low.v, low.f)
    g = sc.grad(low.v, h=0.0015)
    low.n = np.where(((g * mn).sum(1) > 0.6)[:, None], norm(g + 0.3 * mn), mn)
    low.n = np.where(is_tail(low.v)[:, None], norm(g + mn), low.n)
    j, w = top4(auto_weights(cr.skel, sc, low, iters=20))
    lm = conv(low)
    lm.aux = np.c_[np.arange(len(lm.v)), np.zeros((len(lm.v), 2))]
    zones = R.split_zones(lm, [(lambda q: q[:, 1] > 0.9, 2.4), (lambda q: (q[:, 2] < -0.2) & (q[:, 1] < 0.52), 0.5), (lambda q: q[:, 2] > 0.4, 1.4)])
    for i, (m, dens) in enumerate(zones):
        ix = m.aux[:, 0].astype(int)
        a.add('skin', m, high=high if i == 0 else False, skin=(j[ix], w[ix]), density=dens, keep=1.3 if i == 0 else 1.0)
    tree = cKDTree(lm.v)
    skin = lambda v: (j[tree.query(v)[1]], w[tree.query(v)[1]])
    outfit.S['skin'] = skin

    # Eyes and blinking lids.
    r = eye.radius
    Y, Z = eye.R[:, 1], eye.R[:, 2]
    X = norm(np.cross(Y, Z)); M = np.stack([X, Y, Z], 1)
    up, dn = math.asin(eye.open_up / r), math.asin(eye.open_dn / r)
    edge = up + 0.15; close = edge + dn * 0.9
    for s, n in ((1, 'R'), (-1, 'L')):
        ax = X if s > 0 else X * [1, -1, -1]
        rig.bone('eye' + n, 'head', eye.center * [s, 1, 1], maxAngle=0.12)
        rig.bone('lid' + n, 'head', eye.center * [s, 1, 1], axis=[round(float(v), 4) for v in ax], angle=round(close, 3))
    both(a, rig, 'eye', ellipsoid(r, r, r * 1.04, 20, 14).xform(M, eye.center), 'eye', density=3, minlod=2, group='face', keep=1.5)
    both(a, rig, 'lid', outfit.lid_shell(r * 1.05, edge, close + 0.4).xform(M, eye.center), 'lid', density=2, minlod=1, group='face', keep=2)

    nm = mesh_sculpt(nose, 0.0007, relax=2)
    nl = simplify(nm, 1800); nl.n = nose.grad(nl.v, h=0.0005)
    a.add('nose', conv(nl), high=conv(nm), skin=rig.rigid('head')(nl.v), density=5, minlod=2, group='face', keep=1.5)

    roots, dirs, lens = O.whisker_layout(sc)
    t = np.linspace(0, 1, 5)[:, None]
    rng = np.random.default_rng(4)
    ws = []
    for o, d, L in zip(roots, dirs, lens):
        # Each root carries a pair, so the whiskers read full.
        for jj in range(2 if L > 0.05 else 1):
            dd = norm(d + rng.normal(0, 0.1, 3) * jj)
            LL = L * (1.0 if jj == 0 else rng.uniform(0.7, 0.95))
            ws.append(sweep(o - dd * 0.001 + dd * LL * t + A((0, -0.22, 0.25)) * LL * t ** 2, np.linspace(0.00055, 0.00018, 5), 3, caps=False))
    both(a, rig, 'whisker', merge(*ws), density=2.5, minlod=1, keep=2, group='hair')

    side = lambda v, n: (v[:, 2] > 0.6) & (v[:, 2] < 1.06) & (np.abs(tail_frame(v)[0]) > 0.9) & (np.abs(tail_frame(v)[0]) < 1.9)
    a.add('tuft', tufts(low, 12, side, lambda v: np.tile([0, -0.05, 1.0], (len(v), 1)), 0.08, 0.007, 3), skin=skin, minlod=1, keep=1.5, group='hair')
    nape = lambda v, n: (v[:, 1] > 0.95) & (v[:, 1] < 1.02) & (v[:, 2] > 0.2) & (n[:, 2] > 0.4)
    a.add('tuft', tufts(low, 6, nape, lambda v: np.tile([0, -1, 0.2], (len(v), 1)), 0.035, 0.005, 5), skin=skin, minlod=1, keep=1.5, group='hair')

    F = Field(sc)
    outfit.kerchief(a, F)

    # Cuffs: a soft band that follows the wrist.
    for j0, j1, bone in (('foreArmR', 'handR', 'foreArm'), ('shinR', 'footR', 'shin')):
        ax = norm(J[j1] - J[j0]); cc = mix(J[j0], J[j1], 0.86)
        rows = []
        for o, lift in ((-0.04, -0.003), (-0.036, 0.003), (-0.028, 0.005), (-0.016, 0.006), (-0.006, 0.007), (-0.001, 0.0065), (0.0015, 0.003), (0.0, -0.002), (-0.005, -0.007)):
            s = min(o, -0.008)
            rr, dd = outfit.ring_on(F, cc + ax * s, ax, 28, 0.0)
            th = np.linspace(0, 2 * np.pi, 28, endpoint=False)[:, None]
            rows.append(outfit.relax(rr, 3) + ax * (o - s + 0.002 * np.sin(th * 2)) + dd * lift * (1 + 0.25 * np.sin(th * 5 + o * 90)))
        G = np.array(rows)
        both(a, rig, 'cuff', grid(G, wrap_v=True).facing(G.reshape(-1, 3) - cc), bone, minlod=2, angle=70)

    # Slim swim goggles on a level strap.
    with sc.using(HEAD):
        p, n = An.on_skin(sc, [(2.95, 4.2, 4.0)], origin=(0, 0.0, 1.5))
    p, n = HEAD.p(p[0]), norm(HEAD.d(n[0]) + [0, -0.1, -0.25])
    G = frame(n, (0, 1, 0.5)) * [1.25, 0.85, 1]
    put = lambda prof: lathe(prof, 24).xform(G, p)
    both(a, rig, 'goggle', put([(0.022, -0.012), (0.0215, 0.002), (0.0225, 0.006), (0.022, 0.009)]), density=1.5, minlod=2, keep=2.5)
    both(a, rig, 'rim', put([(0.022, 0.009), (0.021, 0.0115), (0.0185, 0.0115), (0.018, 0.009)]), density=1.5, minlod=2, keep=2.5)
    both(a, rig, 'lens', put([(0.0182, 0.009), (0.012, 0.0115), (0, 0.0125)]), density=1.5, minlod=2, keep=2.5)
    b0 = p - G[:, 0] * np.sign(G[0, 0]) * 0.021 + n * 0.004
    mid = F.cast(A((0, b0[1], b0[2])) + [0, 0.1, -0.03], (0, -1, 0.3)) + [0, 0.004, 0]
    br = sweep(spline([b0 * [-1, 1, 1], mid, b0], 7), 0.003, 6, caps=False)
    a.add('strap', br, skin=rig.rigid('head'), minlod=1)
    end = p + G[:, 0] * np.sign(G[0, 0]) * 0.02 + n * 0.002
    gc = A((0, end[1] - 0.004, HO[2] + 0.02))
    a0 = np.arctan2(end[0], gc[2] - end[2])
    th = np.linspace(a0, 2 * np.pi - a0, 56)
    D = np.c_[np.sin(th), 0 * th, -np.cos(th)]
    rows = []
    for o, lift in ((-0.0065, -0.002), (-0.0065, 0.002), (-0.005, 0.003), (0.005, 0.003), (0.0065, 0.002), (0.0065, -0.002)):
        rr = outfit.relax(outfit.exits(F, np.tile(gc + [0, o, 0], (len(D), 1)), D), 4, False) + D * lift
        # Run the strap's ends into the goggle cups.
        for sgn, sl in ((1, slice(0, 5)), (-1, slice(-1, -6, -1))):
            wgt = np.linspace(1, 0, 5)[:, None]
            rr[sl] = mix(rr[sl], end * [sgn, 1, 1] + [0, o, 0] + D[sl] * lift, wgt)
        rows.append(rr)
    Gs = np.array(rows)
    st = grid(Gs).facing(Gs.reshape(-1, 3) - gc)
    a.add('strap', st, skin=rig.rigid('head'), minlod=2, angle=60)

    for pt in a.parts:
        if callable(pt.skin):
            pt.skin = pt.skin(pt.mesh.v)
    pl.unwrap(a)
    a.meta = dict(eye=eye.center, eyer=r, eyeM=M, nose=nm.v.mean(0), nostril=nostril, shot=shot, shot_nose=shot[1].v.mean(0), overrides=cr.skel.moved, mouth=np.asarray(mouth), ear=HEAD.p(ecen),
                  earin=HEAD.p(ecen + eface * 0.15 + eup * 0.25), roots=roots, goggle=p, cloth=outfit.S['cloth'].data.copy())
    pickle.dump((a, rig), open(os.path.join(WORK, 'model.pkl'), 'wb'), protocol=4)
    pl.log('model', sum(pl.count(p) for p in a.parts))


if __name__ == '__main__':
    main()
