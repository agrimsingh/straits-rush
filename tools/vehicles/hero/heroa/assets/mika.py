"""Mika, a smooth-coated otter in a neoprene racing suit."""
import numpy as np
from geo import *
import pipeline as pl
import racerlib as R
from racerlib import Sculpt, Rig, J, GRIP, strands, folds
from pipeline import Asset, Mat, Scan, noise, hexc

H = A((0, 1.0, 0.13))
HS = 1.18
h = lambda x, y, f: H + A((x, y, -f)) * HS
hr = lambda x, y, z: A((x, y, z)) * HS          # head offsets: right, up, forward
TAIL = A([(0, 0.39, 0.26), (0, 0.40, 0.32), (0, 0.50, 0.45), (0, 0.595, 0.61), (0, 0.58, 0.80), (0, 0.562, 0.99), (0, 0.555, 1.17)])
COLLAR = lambda p: p[..., 1] - 0.885 - 0.25 * (p[..., 2] - 0.18)
rig = Rig()
S = {}


def sculpt(step):
    sc = Sculpt((-0.34, 0.17, -0.82), (0.34, 1.14, 1.24), step)
    suit = dict(region='suit')
    # Torso: pear-shaped, thick through the hips, flowing into the neck.
    sc.ell((0, 0.41, 0.17), (0.165, 0.115, 0.13), bone='hips', **suit)
    sc.ell((0, 0.52, 0.17), (0.158, 0.14, 0.14), 0.06, bone='spine', **suit)
    sc.ell((0, 0.67, 0.195), (0.158, 0.14, 0.122), 0.06, bone='chest', **suit)
    sc.ell((0, 0.75, 0.19), (0.135, 0.085, 0.108), 0.06, bone='chest', **suit)
    sc.cone((0, 0.76, 0.19), (0, 0.86, 0.185), 0.125, 0.108, 0.06, bone='neck', **suit)
    sc.mirror = True
    sc.ell((0.07, 0.70, 0.12), (0.075, 0.06, 0.05), 0.04, bone='chest', **suit)       # pectorals
    sc.ell((0.07, 0.71, 0.255), (0.06, 0.07, 0.04), 0.05, bone='chest', **suit)       # shoulder blades
    sc.cone((0.04, 0.85, 0.19), (0.18, 0.76, 0.18), 0.065, 0.048, 0.06, bone='clavicleR', **suit)
    sh, el, wr = J['upperArmR'], J['foreArmR'], J['handR']
    sc.ell(sh + [-0.005, -0.015, 0], (0.052, 0.056, 0.054), 0.05, bone='upperArmR', **suit)
    sc.cone(sh, el, 0.056, 0.046, 0.03, bone='upperArmR', **suit)
    sc.cone(el, mix(el, wr, 0.9), 0.046, 0.036, 0.02, bone='foreArmR', **suit)
    sc.ell(mix(el, wr, 0.3), (0.047, 0.047, 0.07), 0.02, R=frame(wr - el), bone='foreArmR', **suit)
    hp, kn, an = J['thighR'], J['shinR'], J['footR']
    sc.cone(hp, kn, 0.085, 0.062, 0.04, bone='thighR', **suit)
    sc.cone(kn, mix(kn, an, 0.88), 0.06, 0.043, 0.02, bone='shinR', **suit)
    # Paws closed around the grips.
    g = dict(bone='handR', region='paw')
    X, U, Z = A((1, 0, 0)), R.WHEEL_UP, R.WHEEL_AX
    sc.cone(mix(el, wr, 0.85), wr, 0.034, 0.032, 0.01, **g)
    palm = GRIP + X * 0.03 + Z * 0.012
    sc.cone(wr, palm, 0.032, 0.036, 0.015, flat=(X, 0.75), **g)
    sc.ell(palm, (0.022, 0.045, 0.03), 0.01, R=np.stack([X, U, Z], 1), **g)
    for i, o in enumerate((-0.03, -0.01, 0.01, 0.03)):
        arc = [GRIP + U * o + 0.03 * (np.cos(t) * X - np.sin(t) * Z) for t in np.linspace(-0.3, 2.9, 5)]
        sc.chain(arc, [0.0125, 0.012, 0.0115, 0.011, 0.0095], 0.006, inner=0.003, **g)
    sc.chain([palm + Z * 0.015 + U * 0.02, GRIP + Z * 0.032 + U * 0.035 - X * 0.005, GRIP + Z * 0.028 + U * 0.05 - X * 0.02], [0.014, 0.012, 0.01], 0.008, **g)
    f = dict(bone='footR', region='paw')
    sc.cone(mix(kn, an, 0.85), an, 0.04, 0.038, 0.01, **f)
    toe = A((0.13, 0.31, -0.74))
    sc.cone(an, toe, 0.04, 0.05, 0.02, flat=(norm((0, 0.9, 0.4)), 0.6), **f)
    for o in (-0.033, -0.011, 0.011, 0.033):
        sc.cone(toe + [o, 0, 0.01], toe + [o * 1.15, 0.02, -0.03], 0.013, 0.011, 0.008, **f)
    sc.mirror = False

    # Neck and head: one continuous mass, broad and flat-crowned.
    fur = dict(region='fur')
    sc.chain([(0, 0.84, 0.185), (0, 0.90, 0.18), h(0, -0.03, -0.035)], [0.112, 0.106, 0.098], 0.04, bones=['neck', 'head'], inner=0.03, **fur)
    hd = dict(bone='head', region='fur')
    sc.ell(h(0, 0.0, -0.01), hr(0.104, 0.066, 0.108), 0.04, **hd)                 # cranium
    sc.ell(h(0, -0.065, -0.01), hr(0.078, 0.055, 0.08), 0.04, bone='head', region='fur')
    sc.ell(h(0, -0.008, 0.07), hr(0.082, 0.054, 0.07), 0.04, **hd)             # muzzle bridge
    sc.ell(h(0, -0.012, 0.115), hr(0.058, 0.04, 0.04), 0.03, **hd)
    sc.cone(h(0, -0.055, 0.03), h(0, -0.056, 0.11), 0.052, 0.028, 0.02, flat=((0, 1, 0), 0.6), **hd)  # jaw
    sc.mirror = True
    sc.ell(h(0.058, -0.03, 0.02), hr(0.042, 0.042, 0.06), 0.035, **hd)         # cheeks
    sc.ell(h(0.03, -0.026, 0.122), hr(0.036, 0.026, 0.032), 0.018, **hd)      # whisker pads
    sc.ell(h(0.045, 0.03, 0.075), hr(0.025, 0.014, 0.025), 0.02, **hd)         # brow
    sc.mirror = False

    # Eyes sit in shallow sockets.
    d = norm((0.45, 0.12, -0.88))
    e = sc.cast(h(0.047, 0.014, 0.09) + d * 0.2, -d)
    S['eye'], S['eyedir'], S['eyer'] = e - d * 0.010, d, 0.013
    sc.mirror = True
    sc.ell(e - d * 0.004, (0.017, 0.016, 0.016), 0.008, **hd)                 # lids
    sc.ell(e + d * 0.004, (0.0135, 0.0115, 0.013), 0.004, cut=True)
    mouth = [sc.cast(h(x, y, 0.06) + norm((x * 8, -0.1, -1)) * 0.2, -norm((x * 8, -0.1, -1))) for x, y in ((0.001, -0.047), (0.02, -0.052), (0.04, -0.052), (0.056, -0.048))]
    S['mouth'] = np.array(mouth)
    sc.chain(mouth, [0.003, 0.0035, 0.0035, 0.002], 0.004, cut=True)
    # Small rounded ears.
    eb = sc.cast(h(0.3, -0.012, -0.03), (-1, 0, 0))
    up, face = norm((0.7, 0.5, 0.5)), norm((0.75, 0, -0.65))
    z = norm(face - up * (face @ up)); M = np.stack([np.cross(up, z), up, z], 1)
    S['ear'], S['earup'] = eb, up
    sc.ell(eb + up * 0.008, (0.025, 0.022, 0.01), 0.01, R=M, bone='earR', region='fur')
    sc.ell(eb + up * 0.012 + z * 0.009, (0.016, 0.013, 0.008), 0.004, R=M, cut=True)
    sc.mirror = False

    # Thick, dorsoventrally flattened tail.
    path = spline(TAIL, 19)
    t = np.linspace(0, 1, 19)
    rad = np.interp(t, [0, 0.15, 0.35, 0.55, 0.75, 0.92, 1], [0.09, 0.105, 0.108, 0.095, 0.072, 0.04, 0.016])
    bones = ['hips' if i < 3 else f'tail{min(4, (i - 3) // 3)}' for i in range(18)]
    for i in range(18):
        ax = norm(np.cross(path[i + 1] - path[i], (1, 0, 0)))
        sc.cone(path[i], path[i + 1], rad[i], rad[i + 1], 0.04 if i < 4 else 0.0, bone=bones[i], region='tail', flat=(ax, mix(0.8, 0.55, t[i])))
    return sc


def suit_mask(p):
    """1 on neoprene."""
    q = np.c_[np.abs(p[:, 0]), p[:, 1:]]
    m = 1 - smooth(-0.002, 0.002, COLLAR(p))
    el, wr, kn, an = J['foreArmR'], J['handR'], J['shinR'], J['footR']
    cuff = (q - mix(el, wr, 0.9)) @ norm(wr - el)
    m *= np.where((q[:, 0] > 0.12) & (q[:, 1] > 0.5), 1 - smooth(-0.002, 0.002, cuff), 1)
    ank = (q - mix(kn, an, 0.86)) @ norm(an - kn)
    m *= np.where(q[:, 2] < -0.3, 1 - smooth(-0.002, 0.002, ank), 1)
    m *= 1 - np.maximum(smooth(0.325, 0.335, q[:, 2]) * (1 - smooth(0.56, 0.58, q[:, 1])), smooth(0.37, 0.38, q[:, 2]))
    return m


def relief(p):
    """Folds in the neoprene at every bent joint, in metres."""
    q = np.c_[np.abs(p[:, 0]), p[:, 1:]]
    el, sh, wr, kn, hp = J['foreArmR'], J['upperArmR'], J['handR'], J['shinR'], J['thighR']
    f = folds(q, el, norm(wr - sh), 0.07, 230)
    f += 0.8 * folds(q, mix(el, wr, 0.8), wr - el, 0.05, 260, 2)
    f += 0.7 * folds(q, sh + [-0.02, -0.07, -0.02], el - sh, 0.08, 170, 4)
    f += folds(q, kn, (0, -0.3, -1), 0.08, 200, 6)
    f += folds(q, (0.06, 0.5, 0.06), (0, 1, 0.2), 0.11, 150, 8)
    f += 0.6 * folds(q, (0.05, 0.56, 0.31), (0.3, 1, 0), 0.12, 130, 10)
    f += 0.5 * folds(q, (0.08, 0.84, 0.2), (0, 1, 0), 0.07, 220, 12)
    return f


def fur_noise(p, across, along):
    out = np.zeros(len(p))
    for m, fl in (((p[:, 2] > 0.33), (0, -0.05, 1)), ((p[:, 2] <= 0.33) & (p[:, 1] > 0.95), (0, -0.25, 1)), ((p[:, 2] <= 0.33) & (p[:, 1] <= 0.95), (0, -1, 0.35))):
        if m.any():
            out[m] = strands(p[m], fl, across, along)
    return out


def fur_at(p, n, size):
    out = np.zeros((2, len(p)))
    tail = (p[:, 2] > 0.3) & (p[:, 1] < 0.75); head = p[:, 1] > 0.93
    for m, fl in ((tail, (0, -0.05, 1)), (~tail & ~head, (0, -1, 0.35))):
        if m.any():
            out[:, m] = R.fur(p[m], n[m], fl, size)
    if head.any():
        # Hair radiates back from the nose: unwrap around that axis.
        q = p[head] - h(0, -0.01, 0.2)
        r = np.hypot(q[:, 0], q[:, 1])
        ang = np.arctan2(q[:, 0], q[:, 1])
        u = np.c_[ang * 0.09, np.zeros(len(q)), q[:, 2] + r * 0.5]
        out[:, head] = R.fur(u, np.tile([0, 1.0, 0], (len(q), 1)), (0, 0, 1), size)
    return out


def skin_fx(t, s):
    p, n = t.p, t.n
    ax, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    fwd, up = (H[2] - z) / HS, (y - H[1]) / HS
    suit = suit_mask(p)
    # ---- fur
    (fine, tone), clump, broad = fur_at(p, n, 0.07), fur_noise(p, 220, 40), noise(p, 12, 3)
    scan = Scan.get('fleece').tri(p * [1, 1, 0.5], n, 1.0)[:, 0]
    brown = hexc('#4f3a2c') * (1 + 0.12 * broad)[:, None]
    brown = brown * (1 - 0.25 * smooth(0.2, 1.0, n[:, 1]) * (z > 0.33))[:, None]
    # Pale throat, cheeks and muzzle of Lutrogale.
    line = -0.012 - 0.25 * np.maximum(0.06 - fwd, 0) + 0.006 * clump
    pale = (1 - smooth(line - 0.012, line + 0.012, up)) * smooth(-0.07, 0.0, fwd) * (y > 0.8)
    pale = np.maximum(pale, (1 - smooth(0.0, 0.02, up - 0.0)) * smooth(0.1, 0.13, fwd) * (ax > 0.02) * 0.8 * (y > 0.9))
    pale *= 1 - smooth(0.0, 0.6, n[:, 2]) * (y < 0.97)
    furc = mix(brown, hexc('#a8957c')[None] * np.ones(3), (pale * 0.85)[:, None])
    furc = furc * np.clip(1 + 0.2 * fine + 0.14 * tone + 0.1 * clump + 0.06 * scan, 0.4, 1.8)[:, None]
    # Guard hairs catch a silvery tip.
    furc += (smooth(0.6, 1.1, tone) * 0.02)[:, None]
    paw = ((y < 0.8) & (z < 0.0)).astype(float)
    furc *= (1 - 0.35 * paw)[:, None]
    e = S['eye']; q = np.c_[ax, y, z]
    de = np.linalg.norm(q - e, axis=1)
    furc *= (0.35 + 0.65 * smooth(0.014, 0.022, de))[:, None]
    dm = np.min([np.linalg.norm(q - m, axis=1) for m in spline(S['mouth'], 12)], 0)
    furc *= (0.3 + 0.7 * smooth(0.002, 0.008, dm))[:, None]
    dots = (np.sin(fwd * 700) * np.sin(up * 700) > 0.8) & (fwd > 0.1) & (up < -0.015) & (up > -0.045) & (ax > 0.02)
    furc[dots] *= 0.6
    furr = 0.68 + 0.12 * clump - 0.1 * smooth(0.3, 0.8, clump)
    furh = 0.0005 * fine + 0.0008 * clump

    # ---- neoprene
    nz = Scan.get('neoprene').tri(p, n, 1.2)
    teal, sand = hexc('#176c6b'), hexc('#a89a80')
    # Flank panels sweep from the hip up under the arm; a yoke crosses the shoulders.
    zc = 0.19 + 0.03 * np.sin(y * 9)
    flank = (0.045 + 0.02 * smooth(0.5, 0.7, y)) - np.abs(z - zc) - np.maximum(0.11 - ax, 0) * 3 - np.maximum(y - 0.70, 0) * 2
    sh, el, wr = J['upperArmR'], J['foreArmR'], J['handR']
    outer = norm((1, 0.5, 0.1))
    def along(a, b):
        d = b - a; u = np.clip(((q - a) @ d) / (d @ d), 0, 1)
        return q - (a + u[:, None] * d), u
    ra, ua = along(sh, el); rb, ub = along(el, wr)
    arm = (np.minimum(np.linalg.norm(ra, axis=1), np.linalg.norm(rb, axis=1)) < 0.065) & (ax > 0.16)
    stripe = np.where(np.linalg.norm(ra, axis=1) < np.linalg.norm(rb, axis=1), norm(ra) @ outer, norm(rb) @ norm((0.6, 0.8, 0)))
    rl, _ = along(J['thighR'], J['shinR'])
    leg = (z < 0.05) & (y < 0.53)
    panel = np.where(arm, (stripe - 0.72) * 0.05, np.where(leg, (norm(rl) @ norm((1, 0.4, 0)) - 0.8) * 0.06, flank))
    # Shoulder yoke seen from the chase camera.
    # Raglan panels over the shoulders, tapering down the back.
    yoke = np.minimum(np.minimum(y - (0.83 - 0.45 * ax), 0.05 - np.abs(z - 0.2 - (0.85 - y) * 0.3)), ax - 0.09)
    yoke = np.where((arm & (ua > 0.2)) | ((np.linalg.norm(rb, axis=1) < 0.07) & (ua >= 1)), -1, yoke)
    pm = np.maximum(panel, yoke)
    k = smooth(-0.001, 0.001, pm)
    cloth = mix(teal[None] * np.ones(3), sand[None] * np.ones(3), k[:, None])
    rel = relief(p)
    cloth = cloth * (1 + 0.1 * nz[:, 0] + 0.06 * broad + 0.07 * rel)[:, None]
    # Welded seams with twin stitching.
    zipd = np.where((z > 0.2) & (y > 0.6) & (y < 0.9), ax, 1.0)
    sd = np.minimum(np.abs(pm), zipd)
    groove = 1 - smooth(0.001, 0.003, sd)
    st = (np.abs(sd - 0.006) < 0.0008) & (((p.sum(1)) * 180) % 1 < 0.6)
    cloth *= (1 - 0.55 * groove)[:, None]
    cloth[st] = cloth[st] * 0.5 + 0.12
    # Rubbed, slightly faded elbows and seat.
    worn = np.exp(-(np.linalg.norm(q - el, axis=1) / 0.05) ** 2) * smooth(-0.2, 0.6, noise(p, 60, 2))
    cloth = mix(cloth, cloth * 0.6 + 0.06, (worn * 0.5)[:, None])
    edge = np.minimum(np.abs(COLLAR(p)), 1)
    band = (1 - smooth(0.012, 0.016, edge)) * (y > 0.8)
    cloth *= (1 - 0.5 * band)[:, None]
    clothr = 0.78 + 0.08 * nz[:, 1] - 0.1 * worn
    clothh = 0.00025 * nz[:, 2] + 0.0012 * rel - 0.0012 * groove + 0.0004 * st

    m = suit[:, None]
    s.col = mix(furc, cloth, m).astype(np.float32)
    s.rough = mix(furr, clothr, suit)
    s.h = mix(furh, clothh, suit)
    s.fuzz = mix(0.85 * np.ones_like(suit), 0.25, suit)


def build(draft=False):
    global rig
    rig = Rig()
    sc = sculpt(0.005 if draft else 0.003)
    S['sc'] = sc
    for s_, n_ in ((1, 'R'), (-1, 'L')):
        rig.bone('ear' + n_, 'head', S['ear'] * [s_, 1, 1], dir=[round(float(v), 4) for v in S['earup'] * [s_, 1, 1]], amount=0.8)
    for i in range(5):
        rig.bone(f'tail{i}', 'hips' if i == 0 else f'tail{i - 1}', TAIL[i + 1], **(dict(amount=0.6, maxAngle=0.12) if i == 0 else {}))

    mats = {
        'skin': Mat(fx=skin_fx, gloss=0.4),
        'eye': Mat('#1c100a', rough=0.06, gloss=1.0),
        'nose': Mat('#3e2e2b', rough=0.32, gloss=0.6, scan='leather', scale=0.15, var=0.2, rvar=0.1, bump=0.0004),
        'cloth': Mat('#c4bfb2', rough=0.9, gloss=0.3, fuzz=0.6, scan='jersey', scale=0.8, var=0.08, bump=0.0004,
                     fx=lambda t, s: s.col.__imul__((1 + 0.08 * noise(t.p, 30, 2))[:, None])),
        'strap': Mat('#2b2d30', rough=0.55, gloss=0.45),
        'goggle': Mat('#3a3c3e', rough=0.4, gloss=0.5),
        'lens': Mat('#8a5a24', rough=0.1, metal=0.6, gloss=0.8),
        'whisker': Mat('#cfc6b4', rough=0.5, gloss=0.4),
    }
    a = Asset('mika', mats, 1024 if draft else 2048)
    a.groups = {'body': dict(extrude=0.006, reach=0.016, ground=False, ao_res=a.res // 2)}
    a.ao_dist = 0.2

    dense = sc.mesh()
    pl.log('sculpt', dense.tris)
    high = R.reduce(dense, 400000 if not draft else 150000)
    sm = suit_mask(high.v)
    disp = relief(high.v) * 0.0022 * sm + fur_noise(high.v, 160, 30) * 0.0008 * (1 - sm) * (high.v[:, 1] < 0.9)
    high.v = high.v + high.n * disp[:, None]
    high.smooth_normals()
    low = R.reduce(dense, 38000, [(h(0, -0.01, 0.04), 0.16, 2.2), (GRIP, 0.07, 1.8), (GRIP * [-1, 1, 1], 0.07, 1.8)])
    low.n = sc.grad(low.v)
    j, w = rig.weights(sc, low.v)
    j, w = R.smooth_weights(low, j, w, len(rig.names))
    from scipy.spatial import cKDTree
    tree = cKDTree(low.v)
    zones = R.split_zones(low, [(lambda c: c[:, 1] > 0.9, 2.0), (lambda c: (c[:, 2] < -0.2) & (c[:, 1] < 0.52), 0.6), (lambda c: c[:, 2] > 0.4, 1.1)])
    for i, (m, dens) in enumerate(zones):
        _, ix = tree.query(m.v)
        a.add('skin', m, high=high if i == 0 else False, skin=(j[ix], w[ix]), density=dens)
    S['skin'] = lambda v: (j[tree.query(v)[1]], w[tree.query(v)[1]])
    face(a, sc)
    gear(a, sc)
    return a


def both(a, mat, m, bone='head', **kw):
    for s in (1, -1):
        b = bone if bone == 'head' else bone + ('R' if s > 0 else 'L')
        a.add(mat, m if s > 0 else m.mirror(), skin=rig.rigid(b), **kw)


def face(a, sc):
    e, d, r = S['eye'], S['eyedir'], S['eyer']
    both(a, 'eye', ellipsoid(r, r, r, 16, 10).aim(e, d), density=1.5, minlod=2)
    # Rhinarium with the peaked upper edge of the species.
    tip = sc.cast(h(0, -0.006, 0.4), (0, 0, 1))
    nose = ellipsoid(0.028, 0.016, 0.014, 20, 12)
    nose = nose.warp(lambda v: v * np.c_[1 - 0.45 * smooth(0, 0.017, v[:, 1]), np.ones((len(v), 2))])
    nose = merge(nose, *[ellipsoid(0.011, 0.009, 0.009, 10, 6).move(s * 0.017, -0.004, 0.002) for s in (1, -1)])
    a.add('nose', nose.move(tip + [0, 0, 0.005]), skin=rig.rigid('head'), density=3, minlod=2)
    both(a, 'eye', ellipsoid(0.005, 0.0035, 0.004, 8, 4).move(tip + [0.013, -0.004, -0.006]), minlod=1)
    rng = np.random.default_rng(3)
    ws = []
    for i in range(9):
        o = h(0.03 + 0.012 * (i % 3), -0.022 - 0.009 * (i // 3), 0.125 - 0.01 * (i % 3))
        root = sc.project(o[None])[0]
        dr = norm((1, -0.15 - 0.25 * (i // 3) + rng.normal() * 0.05, -0.35 + 0.2 * (i % 3)))
        L = 0.07 + 0.03 * rng.random()
        t = np.linspace(0, 1, 5)[:, None]
        ws.append(sweep(root + dr * L * t + A((0, -0.02, 0.01)) * t ** 2, np.linspace(0.0009, 0.0002, 5), 3, caps=False))
    both(a, 'whisker', merge(*ws), density=0.3, minlod=1, keep=2)


def ring_on(sc, c, n, count=48, lift=0.0):
    M = frame(n, (0, 0, 1) if abs(n[1]) > 0.9 else (0, 1, 0))
    ang = np.linspace(0, 2 * np.pi, count, endpoint=False)
    dirs = np.cos(ang)[:, None] * M[:, 0] + np.sin(ang)[:, None] * M[:, 1]
    return np.array([sc.exit(c, d, 0.2) for d in dirs]) + dirs * lift, dirs


def gear(a, sc):
    # Kerchief: a rolled band around the neck with a knot and one short tail.
    c, n = A((0, 0.885, 0.18)), norm((0, 1, -0.25))
    rows = []
    for o, lift in ((-0.018, 0.001), (-0.01, 0.008), (0.0, 0.007), (0.009, 0.009), (0.018, 0.001)):
        r, dirs = ring_on(sc, c + n * o, n, 48, lift)
        ang = np.linspace(0, 2 * np.pi, 48, endpoint=False)
        rows.append(r + dirs * (0.002 * np.sin(ang * 9 + o * 200))[:, None])
    G = np.array(rows)
    band = grid(G, wrap_v=True).facing(G.reshape(-1, 3) - c)
    a.add('cloth', band, skin=S['skin'], minlod=2)
    k = sc.exit(c + [0.04, -0.01, 0], (0.2, 0, -1)) + [0, 0, -0.012]
    pts = [k, k + [0.008, -0.04, -0.012], k + [0.016, -0.075, -0.012]]
    pts = [pts[0]] + [sc.project(np.array([p]), 0.012)[0] for p in pts[1:]]
    for i, p in enumerate(pts):
        rig.bone(f'cloth{i}', 'chest' if i == 0 else f'cloth{i - 1}', p, **(dict(amount=0.35, maxAngle=0.12) if i == 0 else {}))
    a.add('cloth', ellipsoid(0.018, 0.015, 0.014, 12, 8).move(k), skin=rig.rigid('cloth0'), minlod=2)
    path = spline(pts + [pts[2] + [0.006, -0.03, 0]], 8)
    wd = np.interp(np.linspace(0, 1, 8), [0, 0.5, 1], [0.4, 1, 0.15])
    a.add('cloth', sweep(path, profile=superellipse(8, 0.024, 0.005), up=(0.3, 0.2, -1), scale=np.c_[wd, np.ones(8)]), skin=rig.rigid('cloth1'), minlod=1)

    # Swim goggles pushed up on the brow.
    gc, gn = h(0, 0.034, -0.005), norm((0, 1, 0.42))
    r, dirs = ring_on(sc, gc, gn, 48, 0.003)
    a.add('strap', sweep(r, profile=A([(-0.008, -0.002), (0.008, -0.002), (0.008, 0.002), (-0.008, 0.002)]), closed=True, up=dirs), skin=rig.rigid('head'), minlod=2)
    for_ = norm((0.3, 0.62, -0.72))
    p = sc.exit(h(0.03, 0.0, 0.0), for_) + for_ * 0.0
    cup = lathe([(0.027, -0.008), (0.028, 0.008), (0.025, 0.016), (0.021, 0.015)], 20).xform(s=(1.15, 0.9, 1))
    both(a, 'goggle', cup.aim(p, for_, (0, 1, 0.5)), density=1.5, minlod=2)
    both(a, 'lens', lathe([(0.022, 0.013), (0.014, 0.017), (0, 0.018)], 20).xform(s=(1.15, 0.9, 1)).aim(p, for_, (0, 1, 0.5)), minlod=2)
    a.add('strap', rod(p + for_ * 0.01 - [0.02, 0, 0], (p + for_ * 0.01) * [-1, 1, 1] + [0.02, 0, 0], 0.004, 6), skin=rig.rigid('head'), minlod=1)


def export(asset, maps, out):
    return R.export_racer(asset, maps, out, rig, dict(sheen=0.6, sheenColor='#f3e6d8', wrap=0.4, catchlight=0.8))
