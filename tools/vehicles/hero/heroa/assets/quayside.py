"""Quayside: a compact club roadster with pontoon wings, a chrome waistline and a two-tone body."""
import numpy as np
from geo import *
import bl
import kartlib as K
import pipeline as pl
from pipeline import Asset, Mat, place, noise, hexc

FRONT = dict(R=0.235, W=0.21, x=0.625, z=-0.625)
REAR = dict(R=0.25, W=0.25, x=0.62, z=0.625)

# z, half width, deck height, wing crest height, crest x, waist height, floor height
ST = A([
    (-1.00, 0.30, 0.36, 0.44, 0.25, 0.33, 0.22),
    (-0.93, 0.37, 0.42, 0.52, 0.30, 0.36, 0.17),
    (-0.80, 0.41, 0.475, 0.565, 0.325, 0.385, 0.14),
    (-0.64, 0.42, 0.505, 0.575, 0.33, 0.395, 0.13),
    (-0.50, 0.425, 0.515, 0.55, 0.335, 0.395, 0.125),
    (-0.40, 0.48, 0.515, 0.52, 0.39, 0.39, 0.12),
    (-0.28, 0.59, 0.51, 0.50, 0.49, 0.385, 0.12),
    (-0.12, 0.665, 0.505, 0.485, 0.555, 0.38, 0.12),
    (0.08, 0.67, 0.505, 0.485, 0.56, 0.38, 0.12),
    (0.24, 0.63, 0.505, 0.49, 0.52, 0.385, 0.125),
    (0.36, 0.50, 0.50, 0.50, 0.41, 0.39, 0.13),
    (0.48, 0.40, 0.49, 0.515, 0.32, 0.395, 0.14),
    (0.62, 0.37, 0.48, 0.56, 0.285, 0.40, 0.15),
    (0.78, 0.37, 0.478, 0.57, 0.285, 0.40, 0.165),
    (0.90, 0.375, 0.47, 0.55, 0.285, 0.395, 0.19),
    (0.96, 0.36, 0.46, 0.53, 0.275, 0.39, 0.21),
])
station = curve(ST[:, 0], ST[:, 1:])
waist = lambda z: station(z)[..., 4]
# The cream deck narrows over the wings, leaving the haunches in body colour.
deck_w = curve([-1.1, -0.9, -0.6, -0.42, -0.25, 0.2, 0.4, 0.6, 1.1], [0.12, 0.17, 0.2, 0.3, 0.56, 0.56, 0.40, 0.2, 0.19])


def deck_d(x, y, z):
    """Signed distance into the cream upper body."""
    return np.minimum(y - waist(z), deck_w(z) - np.abs(x))

COCK = dict(c=(0.0, 0.03), h=(0.335, 0.45), r=0.16)


def cock_d(x, z):
    return K.sd_box(np.c_[x, z], A(COCK['c']), COCK['h'], COCK['r'])


def section(z):
    w, top, cr, cx, wy, bot = station(z)
    cock = float(smooth(-0.55, -0.35, z) * (1 - smooth(0.4, 0.6, z)))
    rear = float(smooth(0.35, 0.6, z))
    vx = mix(mix(cx * 0.55, 0.17, rear), cx - 0.14, cock)
    vy = mix(min(top, cr) - mix(0.035, 0.0, rear), top, cock)
    d = wy - bot
    return A([
        (0, top), (vx * 0.55, top - 0.006), (vx, vy), (mix(vx, cx, 0.55), mix(vy, cr, 0.78)), (cx, cr + 0.01),
        (mix(cx, w, 0.72), mix(cr, wy, 0.38)), (w, wy + 0.01), (w - 0.004, wy - d * 0.3), (w * 0.95, wy - d * 0.68),
        (w * 0.86, bot + 0.01), (w * 0.6, bot), (w * 0.3, bot), (0, bot)])


def hull_grid(levels=2):
    rows = []

    def push(z, src, k=1.0, ky=None, lead=0.0, lean=0.0):
        ky = k if ky is None else ky
        h = section(src)
        c = mix(h[-1, 1], h[0, 1], 0.5)
        wing = np.exp(-((np.arange(len(h)) - 4.5) / 2.2) ** 2)
        y = c + (h[:, 1] - c) * ky
        r = np.c_[h[:, 0] * k, y, z + (c - y) * lean - lead * wing]
        rows.append(np.vstack([r, r[-2:0:-1] * [-1, 1, 1]]))

    f0, l0 = -0.95, 0.91
    for dz, k in ((-0.078, 0.12), (-0.076, 0.25), (-0.07, 0.42), (-0.058, 0.62), (-0.042, 0.78), (-0.022, 0.91)):
        push(f0 + dz, f0, k, k, 0.03 * k, 0.15)
    for z in np.linspace(f0, l0, 26):
        nf = 1 - float(smooth(f0, f0 + 0.3, z))
        push(z, z, lead=0.04 * nf, lean=0.15 * nf)
    for k in (0.97, 0.92, 0.85, 0.76, 0.65, 0.52, 0.38, 0.24, 0.1):
        push(l0 + 0.085 * (1 - k ** 4) ** 0.25, l0, k, k ** 1.1, lean=-0.1)
    return subdivide(np.array(rows), levels)


def closed(G):
    m = grid(G, wrap_v=True).outward()
    c0, c1 = cap(G[0]).facing((0, 0, -1)), cap(G[-1]).facing((0, 0, 1))
    return merge(m, c0, c1).smooth_normals()


def body_fx(t, s):
    K.paint_fx(t, s)
    x, y, z = t.p.T
    ax = np.abs(x)
    up = t.n[:, 1] > 0.2
    q = np.c_[ax, z]
    # Bonnet, following the valley between the wings.
    bon = K.sd_box(np.c_[x * (1 + 0.5 * np.clip(-0.6 - z, 0, 1)), z], A((0, -0.70)), (0.17, 0.2), 0.06)
    # Boot lid wrapping down the tail.
    lid = K.sd_box(np.c_[x, z - np.maximum(0.44 - y, 0) * 0.0], A((0, 0.80)), (0.165, 0.25), 0.05)
    lid = np.where(z > 0.9, np.maximum(ax - 0.165, 0.40 - y), lid)
    # Door shut lines on the flanks.
    door = K.sd_box(np.c_[z, y], A((0.0, 0.36)), (0.2, 0.17), 0.05)
    d = np.full(len(x), 1.0)
    d = np.where(up & (z < -0.45), bon, d)
    d = np.where((z > 0.5) & (y > 0.36), lid, d)
    d = np.where((ax > 0.45) & (np.abs(z) < 0.3), door, d)
    K.seam(s, d)
    # Scuffs low on the nose and pod corners.
    rub = np.maximum((1 - smooth(-1.0, -0.9, z)) * (1 - smooth(0.25, 0.35, y)), smooth(0.6, 0.67, ax) * (1 - smooth(0.2, 0.3, y)))
    sc = rub * smooth(0.3, 0.7, noise(t.p * [1, 3, 0.4], 25, 2)) * 0.5
    s.tint *= 1 - sc; s.coat *= 1 - sc


def hull(a):
    G = hull_grid(2)
    m = closed(G)
    full = m.copy()
    d = cock_d(m.v[:, 0], m.v[:, 2])
    inside = (d < 0) & (m.v[:, 1] > 0.35)
    fin = inside[m.f]
    cut = fin.any(1)
    # Pull the rim of the opening onto the cockpit outline.
    edge = np.unique(m.f[cut & ~fin.all(1)])
    edge = edge[~inside[edge]]
    v = m.v.copy()
    for _ in range(3):
        e = 1e-3
        p = v[edge]
        d0 = cock_d(p[:, 0], p[:, 2])
        g = np.c_[cock_d(p[:, 0] + e, p[:, 2]) - d0, cock_d(p[:, 0], p[:, 2] + e) - d0] / e
        v[edge, 0] -= g[:, 0] * d0; v[edge, 2] -= g[:, 1] * d0
    m.v = v
    shell = subset(m, ~cut)
    cen = shell.v[shell.f].mean(1)
    under = (shell.n[shell.f].mean(1)[:, 1] < -0.75) & (cen[:, 1] < 0.25)
    # Gloss paint keeps the smooth surface normals; relief comes from the material stage.
    a.add('body', subset(shell, ~under), density=1.0, keep=2.0, group='shell')
    a.add('under', subset(shell, under), density=0.25, group='shell')
    return bl.Probe(full)


def cockpit(a, pr):
    o = rrect(COCK['h'][0] * 2, COCK['h'][1] * 2, COCK['r'], 8)
    # Resample evenly.
    o2 = np.vstack([o, o[:1]]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(o2, axis=0), axis=1))]
    s_ = np.linspace(0, L[-1], 72, endpoint=False)
    o = np.c_[np.interp(s_, L, o2[:, 0]), np.interp(s_, L, o2[:, 1])] + COCK['c']
    rim = np.array([(x, pr.top(x, z), z) for x, z in o])
    a.add('leather2', sweep(rim + [0, 0.004, 0], profile=superellipse(10, 0.022, 0.016), closed=True, up=(0, 1, 0)), keep=1.2)
    c = A((0, 0, COCK['c'][1]))
    inward = lambda k, y: np.c_[c[0] + (rim[:, 0]) * k, np.full(len(rim), y) if np.isscalar(y) else y, c[2] + (rim[:, 2] - c[2]) * (0.5 + 0.5 * k)]
    R = np.array([rim, inward(0.97, rim[:, 1] - 0.03), inward(0.95, 0.3), inward(0.9, 0.16)])
    wall = grid(R, wrap_v=True)
    wall = wall.facing(np.c_[-wall.v[:, 0], np.zeros(len(wall.v)), c[2] - wall.v[:, 2]])
    a.add('leather2', wall, density=0.5)
    a.add('carpet', cap(R[-1]).facing((0, 1, 0)), density=0.4)
    # Footwell mouth.
    a.add('dark', box(0.46, 0.26, 0.02, 0.01).move(0, 0.29, -0.40), density=0.3, minlod=2)
    # Dashboard.
    a.add('wood', box(0.56, 0.07, 0.03, 0.012).move(0, 0.455, -0.415), density=0.8, minlod=2)
    for x, r in ((-0.17, 0.026), (0.17, 0.026), (0.1, 0.018), (-0.1, 0.018)):
        a.add('chrome', torus(r, 0.004, 16, 4).move(x, 0.455, -0.398), minlod=1)
        a.add('gauge', lathe([(r, 0), (0, 0.002)], 16).move(x, 0.455, -0.399), minlod=1)


def cushion(path, width, thick, n=10, bolster=0.0):
    """Padded slab swept along a path in YZ; aux = (across, along) in metres."""
    P = spline(path, n)
    T = norm(np.gradient(P, axis=0))
    N = np.c_[np.zeros(len(P)), -T[:, 2], T[:, 1]]
    if N[:, 2].mean() > 0.5:
        N = -N
    u = np.linspace(-1, 1, 13)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    W = np.broadcast_to(width, (len(P),)) if np.ndim(width) == 0 else np.interp(np.linspace(0, 1, len(P)), np.linspace(0, 1, len(width)), width)
    lift = thick * (1 - np.abs(u) ** 6) + bolster * smooth(0.55, 0.85, np.abs(u)) * (1 - smooth(0.9, 1, np.abs(u)))
    end = np.minimum(smooth(-0.02, 0.05, L), smooth(-0.02, 0.05, L[-1] - L)) * 0.7 + 0.3
    top = P[:, None] + np.array([1, 0, 0]) * (u[None, :, None] * W[:, None, None]) + N[:, None] * (lift[None] * end[:, None])[..., None]
    bot = P[:, None] + np.array([1, 0, 0]) * (u[None, ::-1, None] * W[:, None, None] * 0.97) - N[:, None] * 0.01
    R = np.concatenate([top, bot], 1)
    aux = np.zeros(R.shape); aux[..., 0] = R[..., 0]; aux[..., 1] = L[:, None]
    m = grid(R, wrap_v=True, aux=aux)
    m = m.facing(m.v - np.repeat(P + N * thick * 0.3, R.shape[1], 0))
    return merge(m, cap(R[0]).facing(-T[0]), cap(R[-1], R[-1].mean(0) + T[-1] * 0.012).facing(T[-1]))


def seat(a):
    a.mats['pleat'] = Mat('#70452b', rough=0.5, kind=pl.SOFT, scan='leather', scale=0.6, var=0.15, rvar=0.12, bump=0.0005, grime=0.1, fx=K.pleats(0.055))
    # Cushion: top at y = 0.3.
    a.add('pleat', cushion([(0, 0.25, 0.30), (0, 0.25, 0.1), (0, 0.265, -0.08)], 0.25, 0.05, 10, 0.05))
    a.add('dark', box(0.44, 0.1, 0.34, 0.01).move(0, 0.2, 0.12), density=0.3, minlod=2)
    # Split backrest either side of the tail port.
    back = cushion([(0, 0.27, 0.385), (0, 0.42, 0.405), (0, 0.52, 0.425), (0, 0.585, 0.44)], [0.085, 0.085, 0.08, 0.065, 0.035], 0.06, 14)
    back = back.move(0.212, 0, 0)
    a.pair('pleat', back, density=1.2)
    shell = cushion([(0, 0.27, 0.41), (0, 0.42, 0.43), (0, 0.52, 0.45), (0, 0.59, 0.465)], [0.09, 0.09, 0.085, 0.07, 0.04], 0.03, 12).move(0.212, 0, 0)
    a.pair('leather2', shell)
    a.add('pleat', cushion([(0, 0.27, 0.385), (0, 0.42, 0.405), (0, 0.52, 0.425), (0, 0.58, 0.44)], 0.14, 0.058, 10), bone='seatFill', minlod=2)
    # Harness straps over each backrest half.
    st = spline([(0.2, 0.55, 0.465), (0.2, 0.605, 0.435), (0.2, 0.57, 0.375), (0.19, 0.45, 0.34), (0.17, 0.32, 0.31)], 14)
    a.pair('webbing', sweep(st, profile=A([(-0.022, -0.003), (0.022, -0.003), (0.022, 0.003), (-0.022, 0.003)]), up=(0, 0.3, -1)), minlod=1)
    a.pair('steel', box(0.05, 0.035, 0.012, 0.004).move(0.19, 0.45, 0.333), minlod=1)


def trim(a, pr):
    # Chrome waistline around the whole body.
    pts = []
    for z in np.linspace(-0.97, 0.95, 60):
        y = float(waist(z))
        p, n = pr.hit((2, y, z), (-1, 0, 0))
        pts.append(p)
    right = np.array(pts)

    def around(zc, sgn, k=9):
        out = []
        for ang in np.linspace(0.12, np.pi / 2, k):
            d = A((np.cos(ang), 0, sgn * np.sin(ang)))
            y = float(waist(zc + sgn * 0.2))
            o = A((0, y, zc)) + d * 2
            out.append(pr.hit(o, -d)[0])
        return np.array(out)
    mid = right[(right[:, 2] > -0.86) & (right[:, 2] < 0.86)]
    half = np.vstack([around(-0.86, -1)[::-1], mid, around(0.86, 1)])
    loop = np.vstack([half, half[-2:0:-1] * [-1, 1, 1]])
    loop = spline(loop, 160, closed=True)
    loop = np.array([pr.near(p)[0] for p in loop])
    # Relax kinks where the trace turns the corner of the nose.
    for _ in range(40):
        loop[:, 1] = (np.roll(loop[:, 1], 1) + 2 * loop[:, 1] + np.roll(loop[:, 1], -1)) / 4
    cen = np.c_[np.zeros(len(loop)), loop[:, 1], np.clip(loop[:, 2], -0.7, 0.7)]
    dirs = norm(loop - cen)
    loop = np.array([pr.hit(c + d * 2, -d)[0] for c, d in zip(cen, dirs)])
    out = np.array([pr.near(p)[1] for p in loop])
    out = norm(np.c_[loop[:, 0], 0 * loop[:, 0], loop[:, 2] - np.clip(loop[:, 2], -0.7, 0.7)])
    a.add('chrome', sweep(loop + out * 0.002, profile=A([(-0.009, -0.004), (-0.007, 0.004), (0, 0.007), (0.007, 0.004), (0.009, -0.004)]), closed=True, up=out), keep=1.5)



def front(a, pr):
    hit = lambda x, y: pr.hit((x, y, -3), (0, 0, 1))[0]
    zs = [hit(0.30 + 0.064 * np.cos(t), 0.455 + 0.064 * np.sin(t))[2] for t in np.linspace(0, 2 * np.pi, 16, endpoint=False)]
    lamp = (0.30, 0.455, min(zs) - 0.004)
    K.round_lamp(a, lamp, (0.05, 0.03, -1), 0.056, depth=max(zs) - min(zs) + 0.12, body='paint')
    q = hit(0.30, 0.30)
    a.pair('amber', ellipsoid(0.022, 0.022, 0.014, 12, 6).move(q + [0, 0, -0.004]), minlod=2)
    # Grille mouth conformed to the nose.
    o = superellipse(40, 0.17, 0.062, 2.6)
    c = A((0, 0.285, -1.0))
    ring, _ = pr.drape(np.c_[o, np.zeros(40)] + c, (0, 0, -1), 0.004)
    a.add('chrome', sweep(ring, 0.009, 8, closed=True))
    rings = [pr.drape(np.c_[o * k, np.zeros(40)] + c, (0, 0, -1), 0.003)[0] for k in (1, 0.7, 0.4, 0.05)]
    a.add('grille', grid(np.array(rings), wrap_v=True).facing((0, 0, -1)), density=1.5)
    bars = []
    for x in np.linspace(-0.12, 0.12, 7):
        hh = 0.06 * (1 - (abs(x) / 0.17) ** 2.6) ** (1 / 2.6)
        e, _ = pr.drape([c + (x, -hh, 0), c + (x, hh, 0)], (0, 0, -1), 0.008)
        bars.append(rod(e[0], e[1], 0.004, 5))
    a.add('satinchrome', merge(*bars), minlod=1)
    # Bonnet louvres.
    lv = []
    for i in range(6):
        z = -0.80 + i * 0.035
        pts, _ = pr.drape([(x, 0, z) for x in np.linspace(0.05, 0.13, 4)], (0, 1, 0), 0.002)
        lv.append(sweep(pts, profile=A([(-0.008, 0), (0.006, 0.007), (0.008, 0)]), up=(0, 1, 0)))
    a.pair('dark', merge(*lv), minlod=1)
    return lamp


def rear(a, pr):
    hit = lambda x, y: pr.hit((x, y, 3), (0, 0, -1))
    p, n = hit(0.27, 0.445)
    d = norm(n * [0.6, 0.3, 1] + [0, 0, 0.6])
    lamp = p - d * 0.004
    K.tail_lamp(a, lamp, d, 0.085, 0.12)
    # Number plate on a backing panel; the race number is laid over it at runtime.
    pz = max(hit(x, y)[0][2] for x in (-0.1, 0, 0.1) for y in (0.31, 0.335, 0.36))
    a.add('dark', box(0.25, 0.085, 0.06, 0.008).move(0, 0.335, pz - 0.02))
    a.add('plate', box(0.235, 0.072, 0.01, 0.003).move(0, 0.335, pz + 0.01))
    a.meta['decals'] = [dict(kind='roundel', at=[0, 0.335, pz + 0.018], n=[0, 0, 1], size=0.07, flat=True)]
    # Chrome bumper blade with overriders.
    xs = np.linspace(-0.36, 0.36, 25)
    zs = np.array([hit(np.clip(x, -0.33, 0.33), 0.265)[0][2] for x in xs])
    zs = np.convolve(np.pad(zs, 3, mode='edge'), np.ones(7) / 7, 'valid') + 0.035 - 0.05 * smooth(0.28, 0.37, np.abs(xs))
    path = np.c_[xs, np.full(25, 0.262), zs]
    a.add('chrome', sweep(path, profile=superellipse(10, 0.012, 0.018, 2.5), up=(0, 1, 0)), keep=1.4)
    i = 18
    a.pair('chrome', ellipsoid(0.02, 0.05, 0.022, 12, 8).move(path[i] + [0, 0.005, 0.008]), minlod=2)
    a.pair('dark', box(0.03, 0.025, 0.08, 0.005).move(path[i] - [0, 0, 0.04]), minlod=1)
    # Exhausts below the bumper, either side of a finned valance and the differential.
    ex = (0.17, 0.19, 1.03)
    K.exhaust(a, ex, (0.06, -0.03, 1), 0.033)
    a.add('under', box(0.56, 0.07, 0.5, 0.02).move(0, 0.185, 0.68), density=0.4)
    a.add('cast', merge(ellipsoid(0.09, 0.075, 0.1, 16, 10).move(0, 0.24, 0.64), *[box(0.01, 0.03, 0.16, 0.003).move(x, 0.15, 0.82) for x in (-0.08, -0.04, 0, 0.04, 0.08)]), minlod=2, density=0.6)
    a.pair('steel', sweep(spline([(0.08, 0.17, 0.5), (0.15, 0.18, 0.7), (0.165, 0.193, 0.9)], 8), 0.026, 10, caps=False), minlod=1)
    # Engine louvres on the boot lid.
    lv = []
    for i in range(7):
        z = 0.66 + i * 0.028
        pts, _ = pr.drape([(x, 0, z) for x in np.linspace(0.035, 0.115, 4)], (0, 1, 0), 0.0015)
        lv.append(sweep(pts, profile=A([(-0.005, 0), (0.004, 0.004), (0.005, 0)]), up=(0, 1, 0)))
    a.pair('dark', merge(*lv), minlod=2)
    # Boot handle.
    h = hit(0, 0.425)[0]
    a.add('chrome', merge(ellipsoid(0.035, 0.01, 0.012, 12, 6), cyl(0.012, 0.02, 10)).move(h + [0, 0, 0.008]), minlod=1)
    # Quarter-turn fasteners on the lid.
    for z in (0.6, 0.9):
        q, qn = pr.hit((0.14, 2, z), (0, -1, 0))
        a.pair('steel', lathe([(0.009, -0.003), (0.009, 0.002), (0, 0.003)], 10).aim(q, qn if qn[1] > 0 else -qn), minlod=1)
    # Round filler caps seated on each wing crest; the glider masts rise through them.
    # Sit on top of the crest.
    x = max(np.linspace(0.25, 0.33, 17), key=lambda x: pr.top(x, 0.74))
    my = pr.top(x, 0.74)
    K.filler_cap(a, (x, my - 0.006, 0.74), 0.03)
    return lamp, ex, (x, my + 0.005, 0.74)


def flanks(a, pr):
    # Side gills behind the front wheels.
    g = []
    for i in range(4):
        z = -0.40 + i * 0.022
        pts, ns = pr.drape([(0.5, y, z) for y in np.linspace(0.25, 0.34, 4)], (1, 0, 0), 0.002)
        g.append(sweep(pts, profile=A([(-0.006, 0), (0.004, 0.006), (0.006, 0)]), up=ns))
    a.pair('dark', merge(*g), minlod=1)
    p, n = pr.hit((2, 0.30, 0.0), (-1, 0, 0))
    for s in (1, -1):
        a.meta['decals'].append(dict(kind='roundel', at=[s * p[0], 0.30, 0.0], n=[s, 0, 0], size=0.15))
    q, qn = pr.hit((2, 0.43, 0.14), (-1, 0, 0))
    a.pair('chrome', ellipsoid(0.008, 0.008, 0.035, 10, 6).move(q + [0.008, 0, 0]), minlod=1)
    # Mirrors on short stalks.
    b = A((0.40, pr.top(0.40, -0.36), -0.36))
    a.pair('chrome', merge(rod(b - [0, 0.01, 0], b + [0.07, 0.06, 0.0], 0.006, 6), ellipsoid(0.04, 0.028, 0.02, 14, 8).move(b + [0.09, 0.07, 0])), minlod=2)
    a.pair('gauge', ellipsoid(0.035, 0.024, 0.004, 12, 4).move(b + [0.09, 0.07, 0.018]), minlod=1)


def build(draft=False):
    mats = K.base_mats()
    mats['body'] = Mat(slot=1, kind=pl.PAINT, rough=0.3, coat=1.0, scan='paint', scale=0.5, var=0.04, rvar=0.08, fx=body_fx, split=lambda p: deck_d(p[:, 0], p[:, 1], p[:, 2]))
    a = Asset('quayside', mats, 1024 if draft else 2048)
    a.groups = {'shell': dict(extrude=0.01, reach=0.03, sees=('body',), ao_res=a.res // 2),
                'body': dict(extrude=0.004, reach=0.012, sees=('shell',), ao_res=a.res // 2)}
    pr = hull(a)
    cockpit(a, pr); seat(a); trim(a, pr)
    head = front(a, pr)
    tail, ex, mount = rear(a, pr)
    flanks(a, pr)
    K.steering(a)
    for tag, W, (l, r), inner in (('f', FRONT, ('FL', 'FR'), 0.36), ('r', REAR, ('RL', 'RR'), 0.32)):
        cs = [(r, (W['x'], W['R'], W['z'])), (l, (-W['x'], W['R'], W['z']))]
        K.add_wheels(a, cs, W['R'], W['W'], W['R'] * 0.68, tag, seg=48 if draft else 72)
        K.add_suspension(a, cs, inner, W['W'], rear=tag == 'r')
    both = lambda p: [[-float(p[0]), float(p[1]), float(p[2])], [float(v) for v in p]]
    lift = [(0.33, pr.top(0.33, -0.66), -0.66), (0.36, pr.top(0.36, 0.52), 0.52)]
    a.meta.update(
        wheels=dict(radius=FRONT['R'], rearRadius=REAR['R'], width=FRONT['W'], rearWidth=REAR['W'], track=FRONT['x'], rearTrack=REAR['x'], maxSteer=0.3),
        anchors=dict(headlights=both(head), taillights=both(tail), exhausts=both(ex), liftPoints=both(lift[0]) + both(lift[1])),
        gliderMount=[float(v) for v in mount])
    return a


def post(T, S, mid, names):
    K.road_film(T, S, mid, names, [((s * W['x'], W['R'], W['z']), W['R']) for W in (FRONT, REAR) for s in (-1, 1)], 1.5)


extra_bakes = K.footprint
export = lambda a, maps, out: K.export_kart(a, maps, out, (60000, 32000, 5200, 1300), name='quayside-kart-r2', rival=22000)
