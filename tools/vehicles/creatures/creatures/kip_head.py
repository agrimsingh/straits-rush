"""Kip's head: a narrow skull with flat cheeks, seated eyes, a thin serrated comb and soft wattles."""
import math
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
from ck import anatomy as A, geo, parts as Pt
from ck.mesh import merge
from ck.sculpt import Frame, Sculpt, norm, smooth_path, v3
from ck.surface import col, mix, solid
from ck.tex import sstep, fbm

# Head units (right, up, forward), 2.4 cm each; origin at the centre of the skull.
HEAD = Frame.anatomical((0, 1.06, 0.15), scale=0.024, pitch=2)
RED = '#b8222a'
EYE_R = 0.62
LOBE = np.array([1.95, -1.25, -0.75])
HINGE = (0, -0.75, 1.3)


def full(c, n):
    return np.broadcast_to(col(c), (n, 3)).copy()


def S(at, top, bot, w, e=2.3, pinch=0.0):
    return dict(at=at, top=top, bot=bot, w=w, e=e, pinch=pinch)


def lobe_dist(L):
    """Irregular, kidney-like outline of the ear lobe in the side plane; < 1 inside."""
    y, z = L[:, 1] - LOBE[1], L[:, 2] - LOBE[2]
    z = z + 0.25 * y
    a = np.arctan2(y, z)
    wob = 1 + 0.12 * np.sin(2 * a + 0.5) + 0.07 * np.sin(3 * a + 1)
    return np.hypot(z / (0.62 + 0.12 * np.clip(-y, -1, 1)), y / 0.95) / wob


def face_mask(L, jit=0.0):
    """Bare red skin: around the eye, forward to the bill and up to the comb."""
    x, y, z = L.T
    # rear border runs from the back of the comb base, behind the ear, down to the throat
    back = np.interp(y, [-4, -2.6, -1.6, -0.5, 0.8, 2.0, 3.2], [1.6, 0.6, -0.6, -0.9, -0.6, 0.0, -0.6])
    m = sstep(-0.12, 0.12, z - back + jit)
    # a strip along the midline under the comb
    strip = sstep(1.25, 1.0, x + jit) * sstep(1.6, 2.0, y) * sstep(-2.8, -2.3, z + jit)
    return np.maximum(m, strip) * sstep(-4.2, -3.6, y)


def skull(sc):
    with sc.using(HEAD, bone='head', region='hackle', flow=(0, -0.5, 1)):
        # Narrow skull, flat cheeks, tapering into the bill.
        sc.loft([S(-3.3, 0.7, -1.3, 0.8), S(-2.7, 1.9, -2.2, 1.6), S(-1.5, 2.65, -2.6, 2.1), S(-0.2, 2.85, -2.65, 2.2, 2.5),
                 (1.1, 2.65, -2.45, 2.05, 2.6), (2.2, 2.15, -2.0, 1.65, 2.6), (3.0, 1.6, -1.6, 1.28, 2.4), (3.6, 1.15, -1.25, 1.0, 2.3)],
                cap0=0.8, cap1=0.4, k=1.2, tag='skull')
        sc.ell((0, -2.5, -1.4), (1.9, 2.3, 2.1), k=1.8, bone=['neck', 'head'])
        with sc.using(mirror=True):
            # flat ear lobe
            p = sc.hit((10, LOBE[1], LOBE[2]), (-1, 0, 0))
            LOBE[0] = p[0]
            sc.ell(LOBE - [0.12, 0, 0], (0.3, 0.95, 0.62), k=0.2, dir=(0, -0.25, 1), tag='lobe')
            sc.ell(LOBE + [-0.12, -0.45, -0.15], (0.28, 0.5, 0.5), k=0.3, tag='lobe')
            # slight lip of skin where the bill begins
            A.ridge(sc, [(1.3, 0.9, 3.25), (1.5, 0.2, 3.05), (1.5, -0.6, 2.9), (1.4, -1.3, 3.0)], [0.06, 0.1, 0.1, 0.05], k=0.35, origin=(0, -0.2, 2.0))
        return socket(sc)


def socket(sc, at=(1.9, 0.75, 1.45), r=EYE_R):
    g = norm(A.aim(55, 5))
    with sc.using(HEAD, bone='head', region='hackle', tag='lid', mirror=True):
        skin = sc.hit(v3(at) + g * 30, -g)
        C = skin - g * r * 0.7
        Bm = A.eye_basis(g, 0)
        X, Y, Z = Bm.T
        # shallow hollow, then a thin ring of lid
        sc.ell(skin + g * r * 1.25, (r * 2.0, r * 1.8, r * 1.4), R=Bm, k=r * 1.0, cut=True)
        sc.ell(C - Z * r * 0.2, (r * 1.18, r * 1.18, r * 1.2), R=Bm, k=r * 1.0)
        w, u, d = r * 0.78, r * 0.64, r * 0.66
        for hh, sgn in ((u, 1), (d, -1)):
            rad = (w * w + hh * hh) / (2 * hh)
            cc = C + Y * sgn * (hh - rad) + Z * r * 0.5
            with sc.group(k=r * 0.14, cut=True):
                sc.ell(cc, (rad, rad, r * 1.3), R=Bm)
                sc.box(C + Z * r * 0.6 - Y * sgn * 0.04 * r + Y * sgn * r * 2, (w * 1.2, r * 2, r * 3), R=Bm, cut='clip')
        sc.ell(C, r * 0.98, k=r * 0.04, cut=True)
    e = A.Eye(HEAD.p(C), HEAD.M @ Bm, r * HEAD.s, w * HEAD.s, u * HEAD.s, d * HEAD.s, True,
              dict(iris='#e0a030', iris_outer='#a8561a', sclera='#5a2414', iris_size=0.95, pupil=0.33, bulge=0.02))
    e.C, e.Bm = C, Bm
    return e


def eyes(cr, e):
    Pt.eyes(cr, e, lid_color='#9c2a2c', look_limit=0.06)
    part = next(p for p in cr.parts if p.name == 'eyes')
    r = e.radius
    up_a = math.asin(e.open_up / r)

    def paint(tx):
        d = (tx.uv - 0.5) * 2
        t = np.linalg.norm(d, axis=1) * Pt.EYE_T1
        ang = np.arctan2(d[:, 1], d[:, 0])
        q = t / 0.86
        fib = fbm(np.c_[np.cos(ang) * 6, np.sin(ang) * 6, q * 1.5], 1.2, 3, 5)
        c = mix(full('#dca040', tx.n), col('#a85a1c'), sstep(0.45, 0.95, q)) * (0.8 + 0.4 * fib)[:, None]
        c = mix(c, col('#080504'), 1 - sstep(0.31, 0.36, q))
        c = mix(c, col('#4a1c12'), sstep(0.92, 1.05, q))
        elev = np.arcsin(np.clip(np.sin(t) * np.sin(ang), -1, 1))
        shade = 1 - 0.45 * sstep(0.15, up_a, elev)
        tx.fill(c * shade[:, None], rough=0.08, gloss=1.0)
        tx.ao = 0.7 + 0.3 * shade
    part.paint = paint


def flesh(tx, m, P=None, stretch=(1, 1, 1)):
    """Red skin with fine creases and a slight moist sheen."""
    P = tx.P if P is None else P
    n = fbm(P, 0.025, 3, 8)
    c = mix(full(RED, tx.n), col('#8c1a22'), sstep(0.4, 0.72, n) * 0.55)
    Q = P * stretch
    w1 = fbm(Q, 0.006, 3, 12, True)
    w2 = fbm(Q * [1, 1.6, 0.7], 0.0035, 2, 13, True)
    crease = (sstep(0.8, 0.93, w1) * 0.7 + sstep(0.8, 0.93, w2) * 0.5) * (0.4 + 0.6 * sstep(0.35, 0.6, n))
    c = c * (1 - 0.22 * crease)[:, None]
    tx.fill(c, rough=0.45 + 0.12 * crease + (n - 0.5) * 0.15, fuzz=0.55, gloss=0.5, metal=0.0, mask=m)
    tx.height -= crease * 0.00035 * m
    tx.occl *= 1 - 0.15 * crease * m


# ---------------------------------------------------------------- comb

# Valleys and tips of the serrated edge, (z, y) from front to back. Tips lean backward.
EDGE = [(3.85, 1.5), (4.15, 2.7), (4.2, 4.1), (3.6, 3.6), (3.3, 5.5), (2.6, 4.5), (1.9, 6.6), (1.3, 5.0),
        (0.2, 7.05), (-0.1, 5.2), (-1.7, 6.5), (-1.6, 5.1), (-3.5, 5.7), (-3.1, 4.6), (-4.8, 4.2)]
BASE = [(3.8, 1.25), (3.3, 1.2), (2.4, 1.7), (1.2, 2.2), (0.0, 2.4), (-1.2, 2.2), (-2.2, 1.8), (-3.0, 2.3), (-3.9, 3.2), (-4.7, 4.1)]
CZ, CY = (-5.0, 4.6), (1.0, 7.2)


def comb_edge(per):
    """Points along the serrated edge with slightly concave flanks."""
    E = np.array(EDGE, float)
    out = [E[0]]
    for i in range(len(E) - 1):
        a, b = E[i], E[i + 1]
        d = b - a
        nrm = np.array([d[1], -d[0]]) / np.linalg.norm(d)   # outward-ish
        if nrm @ ((a + b) / 2 - [0.5, 2.5]) < 0:
            nrm = -nrm
        for s in np.linspace(0, 1, per + 1)[1:]:
            bow = 0.1 * np.linalg.norm(d) * math.sin(math.pi * s) * (1.0 if i % 2 == 0 else -0.2)
            out.append(a + d * s + nrm * bow)
    return np.array(out)


def arc(P):
    a = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    return a / a[-1]


def comb_frame(per):
    top = comb_edge(per)
    # Columns run from the base to the edge; tips are paired with base points ahead of them.
    E = np.array(EDGE, float)
    B = smooth_path(np.c_[BASE, np.zeros(len(BASE))], 200)[:, :2]
    key = np.array([0, 0.05, 0.12, 0.17, 0.25, 0.31, 0.4, 0.46, 0.55, 0.61, 0.7, 0.76, 0.85, 0.9, 1.0])
    s = np.interp(np.linspace(0, len(E) - 1, len(top)), np.arange(len(E)), key)
    ab = arc(B)
    base = np.c_[np.interp(s, ab, B[:, 0]), np.interp(s, ab, B[:, 1])]
    return base, top


def comb_thick(z, y, dist):
    """Half thickness: a fleshy base thinning toward the edge."""
    core = 0.78 * np.exp(-((z - 0.6) / 3.4) ** 2) + 0.12
    body = core * (1 - 0.72 * sstep(2.2, 6.2, y))
    return body * (1 - (1 - np.clip(dist / 1.3, 0, 1)) ** 2)


def comb_lean(z, y):
    return 1.1 * sstep(2.8, 7.0, y) * (0.7 + 0.5 * sstep(2, -4, z))


def lens(G, half, uv, thin=None, frame=HEAD, side=None):
    """Closed two-sided slab around mid surface G (rows, cols, 3)."""
    side = np.array([1.0, 0, 0]) if side is None else side
    ms = []
    for sg in (1, -1):
        V = G + side * (half * sg)[..., None]
        m = geo.grid(frame.p(V.reshape(-1, 3)).reshape(V.shape), uv=uv)
        out = frame.d(np.broadcast_to(side, V.shape).reshape(-1, 3) * sg)
        if (m.n * out).sum() < 0:
            m.f = m.f[:, ::-1].copy(); m.n = -m.n
        if thin is not None:
            m.attrs['thin'] = thin.ravel().copy()
        ms.append(m)
    return merge(ms)


def add_comb(cr):
    cr.bone('comb', 'head', HEAD.p((0, 2.6, 0.6)), tip=HEAD.p((0.8, 7.0, 0.6)))
    cr.rig('comb', off=True)
    dense = comb_edge(12)
    tree = cKDTree(dense)
    rear = cKDTree(smooth_path(np.c_[BASE[6:], np.zeros(4)], 60)[:, :2])

    def raw(z, y):
        q = np.c_[z.ravel(), y.ravel()]
        d = np.minimum(tree.query(q)[0], rear.query(q)[0] + 0.6 * sstep(-3.2, -2.2, q[:, 0]))
        return d.reshape(z.shape)
    # Blur the distance field so the medial creases under each point disappear.
    gz, gy = np.meshgrid(np.linspace(*CZ, 120), np.linspace(*CY, 80), indexing='ij')
    R0 = raw(gz, gy)
    field = gaussian_filter(np.minimum(R0, 2.0), 5, mode='nearest')

    def dist(z, y):
        i = np.clip(((z - CZ[0]) / (CZ[1] - CZ[0]) * 119).round().astype(int), 0, 119)
        j = np.clip(((y - CY[0]) / (CY[1] - CY[0]) * 79).round().astype(int), 0, 79)
        d = raw(z, y)
        return np.minimum(field[i, j], d * 1.6)

    def make(l):
        per, nr = ((4, 11), (2, 4), (1, 2))[l]
        base, top = comb_frame(per)
        t = 1 - (1 - np.linspace(0, 1, nr)) ** 1.3
        Q = base[None] + (top - base)[None] * t[:, None, None]
        z, y = Q[..., 0], Q[..., 1]
        d = dist(z, y)
        half = comb_thick(z, y, d)
        if l == 0:
            half = gaussian_filter(half, (0.6, 1.0), mode='nearest')
        half[-1] = 0
        if l == 2:
            half = np.maximum(half, 0.25 * (t[:, None] < 1))
        G = np.stack([comb_lean(z, y), y, z], -1)
        uv = np.stack([(z - CZ[0]) / (CZ[1] - CZ[0]), 0.36 + 0.63 * (y - CY[0]) / (CY[1] - CY[0])], -1)
        thin = np.clip(sstep(3.0, 5.5, y) * 0.8 + sstep(0.8, 0.0, d) * 0.4 * sstep(2.5, 3.5, y), 0, 1)
        return lens(G, half, uv, thin)
    return make, dist


def comb_weights(cr, V):
    L = HEAD.local(V)
    k = sstep(2.6, 4.8, L[:, 1])
    W = np.zeros((len(V), len(cr.skel.bones)))
    W[:, cr.skel.index('comb')] = k
    W[:, cr.skel.index('head')] = 1 - k
    return W


# ---------------------------------------------------------------- wattles

WAT_TOP = [(3.9, -1.05), (3.2, -1.1), (2.4, -1.2), (1.7, -1.5)]
WAT_BOT = [(3.9, -1.15), (4.05, -2.2), (3.9, -3.3), (3.4, -4.3), (2.8, -4.75), (2.25, -4.5), (1.85, -3.6), (1.65, -2.5), (1.7, -1.6)]


def add_flesh(cr):
    """Comb and wattles share one tile."""
    make_comb, dist = add_comb(cr)
    cr.bone('jiggleWattleR', 'jaw', HEAD.p((0.55, -1.4, 2.8)), tip=HEAD.p((0.9, -4.6, 2.8)), mirror=True)
    cr.rig('jiggleWattleR', mirror=True, amount=1.3, maxAngle=0.16)
    bot = smooth_path(np.c_[WAT_BOT, np.zeros(len(WAT_BOT))], 200)[:, :2]
    top = smooth_path(np.c_[WAT_TOP, np.zeros(len(WAT_TOP))], 100)[:, :2]
    wtree = cKDTree(bot)
    cache = {}

    def wattle(l):
        nc, nr = ((17, 8), (8, 4), (5, 3))[l]
        s = np.linspace(0.02, 0.98, nc)
        at = lambda C: np.c_[np.interp(s, arc(C), C[:, 0]), np.interp(s, arc(C), C[:, 1])]
        a, b = at(top), at(bot)
        t = np.linspace(0, 1, nr)
        Q = a[None] + (b - a)[None] * t[:, None, None]
        z, y = Q[..., 0], Q[..., 1]
        d = wtree.query(Q.reshape(-1, 2))[0].reshape(z.shape)
        drop = -1.1 - y
        half = (0.3 - 0.03 * drop) * np.sqrt(np.clip(d / 0.6, 0, 1))
        x = 0.5 + 0.1 * drop + 0.2 * (2.8 - z) + 0.08 * np.sin(z * 3 + drop)
        G = np.stack([x, y, z], -1)
        uv = np.stack([0.02 + 0.6 * (z - 1.4) / 2.9, 0.01 + 0.33 * (y + 5.0) / 4.1], -1)
        thin = 0.35 + 0.4 * sstep(0.6, 0, d)
        return Pt.pair(lens(G, half, uv, thin))

    def make(l):
        c, w = make_comb(l), wattle(l)
        cache[len(c.v) + len(w.v)] = len(c.v)
        return merge([c, w])

    def weights(V):
        n = cache[len(V)]
        W = Pt.pair_weights(cr, 'jiggleWattleR', 'jiggleWattleL')(V)
        W[:n] = comb_weights(cr, V[:n])
        return W

    def paint(tx):
        u, v = tx.uv.T
        is_c = v > 0.35
        z = np.where(is_c, CZ[0] + u * (CZ[1] - CZ[0]), 1.4 + (u - 0.02) / 0.6 * 2.9)
        y = np.where(is_c, CY[0] + (v - 0.36) / 0.63 * (CY[1] - CY[0]), -5.0 + (v - 0.01) / 0.33 * 4.1)
        P = np.c_[np.where(is_c, 0.0, 1.0), y, z] * HEAD.s
        flesh(tx, np.ones(tx.n), P, (1, 0.6, 1.2))
        d = dist(z, y)
        # warm glow through the thinner flesh, as in a backlit comb
        glow = is_c * np.exp(-(((z - 0.3) / 2.6) ** 2 + ((y - 4.3) / 1.1) ** 2)) * sstep(0.2, 1.2, d)
        tx.paint('#d8502a', glow, 0.3)
        tx.paint('#d23a34', is_c * sstep(1.2, 0.0, d) * sstep(3, 4, y), 0.5)
        wd = wtree.query(np.c_[z, y])[0]
        tx.paint('#cf3a34', (~is_c) * sstep(0.8, 0.0, wd), 0.4)
        tx.occl *= np.where(is_c, 0.8 + 0.2 * sstep(2.4, 3.4, y), 0.7 + 0.3 * sstep(-1.2, -2.4, y))
    cr.add_mesh('comb', make, paint, tile=(224, 224), bone=weights, ao=0)


# ---------------------------------------------------------------- bill

NOSTRIL = np.array([0.7, 0.35, 4.15])


def bill(upper):
    sc = Sculpt('bill' if upper else 'jaw')
    if upper:
        with sc.using(HEAD, bone='head', region='bill'):
            sc.sweep([dict(p=(0, 0.1, 2.7), w=1.08, top=1.25, bot=0.75, pinch=0.35), dict(p=(0, 0.05, 3.6), w=0.98, top=1.05, bot=0.68, pinch=0.4),
                      dict(p=(0, -0.05, 4.3), w=0.76, top=0.8, bot=0.55, pinch=0.45), dict(p=(0, -0.3, 5.1), w=0.52, top=0.55, bot=0.4, pinch=0.4),
                      dict(p=(0, -0.75, 5.75), w=0.28, top=0.3, bot=0.24), dict(p=(0, -1.2, 6.0), w=0.08, h=0.08)], cap1=0.6)
            with sc.using(mirror=True):
                p = sc.hit((10, NOSTRIL[1], NOSTRIL[2]), (-1, 0, 0))
                NOSTRIL[0] = p[0]
                # operculum over a deep nostril slit
                sc.ell(p + [-0.08, 0.15, 0], (0.14, 0.1, 0.32), k=0.12, dir=(-0.3, -0.15, 1))
                sc.ell(p + [0.06, -0.02, 0], (0.18, 0.08, 0.26), k=0.05, cut=True, dir=(-0.3, -0.15, 1))
    else:
        with sc.using(HEAD, bone='jaw', region='bill'):
            sc.sweep([dict(p=(0, -0.95, 2.4), w=0.98, top=0.35, bot=0.6), dict(p=(0, -0.95, 3.8), w=0.72, top=0.32, bot=0.45),
                      dict(p=(0, -1.0, 4.9), w=0.42, top=0.24, bot=0.28), dict(p=(0, -1.15, 5.55), w=0.1, h=0.1)], cap1=0.6)
    return sc


def add_bill(cr):
    cr.bone('jaw', 'head', HEAD.p(HINGE), tip=HEAD.p((0, -1.15, 5.55)))
    cr.rig('jaw', axis=(1, 0, 0), angle=-0.55)

    def painter(upper):
        def paint(tx):
            L = tx.local(HEAD)
            x, y, z = L.T
            N = tx.N @ HEAD.M
            c = mix(full('#80603a', tx.n), col('#bfa070'), sstep(3.4, 5.6, z))
            c = mix(c, col('#6a5640'), sstep(0.6, 0.1, x) * sstep(5.4, 4.0, z) * 0.5)
            tx.fill(c)
            tx.keratin(rough=0.34, along=(0, 0, 1), streak=0.1)
            # pale cutting edge
            edge = sstep(-0.25, -0.55, y) if upper else sstep(-0.95, -0.7, y)
            tx.paint('#ccb080', edge * 0.4)
            # fleshy gape where horn meets skin
            gape = sstep(3.55, 3.25, z - 0.25 * y + (tx.noise(0.006, 2, 3) - 0.5) * 0.2)
            tx.fill('#a8403a', rough=0.4, gloss=0.55, mask=gape * 0.85)
            inside = sstep(0.75, 0.92, -N[:, 1] if upper else N[:, 1]) * sstep(5.4, 4.6, z)
            tx.fill('#7a3a38', rough=0.4, gloss=0.5, mask=inside)
            if upper:
                q = (L - NOSTRIL + [0.05, 0.02, 0]) / [0.4, 0.08, 0.27]
                nos = sstep(1.1, 0.7, np.linalg.norm(q, axis=1))
                tx.fill('#3a2a1c', rough=0.6, gloss=0.2, mask=nos)
                tx.occl *= 1 - 0.6 * nos
            tx.shade(1 - 0.35 * sstep(0.1, 0.5, tx.cav))
        return paint
    cr.add_sculpt('bill', bill(True), painter(True), step=0.001, tris=(1000, 160, 60), texel=2.2, relax=2, ao=0.5)
    cr.add_sculpt('jaw', bill(False), painter(False), step=0.0012, tris=(400, 80, 0), lods=(0, 1), texel=1.5, relax=2, ao=0.5)

    # Mouth lining stretched between the two halves of the bill.
    def make(l):
        t, s = np.meshgrid(np.linspace(0, 1, 5), np.linspace(0, 1, 4), indexing='ij')
        z = 1.6 + t * (2.0 - 0.5 * np.sin(np.pi * s))
        x = 1.0 - 0.45 * t - 0.15 * np.sin(np.pi * s)
        y = -0.4 - s * 0.65
        G = HEAD.p(np.stack([x, y, z], -1).reshape(-1, 3)).reshape(5, 4, 3)
        a = geo.grid(G)
        b = geo.grid(G, flip=True)
        return Pt.pair(merge([a, b]))

    def weights(V):
        s = np.tile(np.linspace(0, 1, 4), 5)
        s = np.tile(s, len(V) // 20)
        W = np.zeros((len(V), len(cr.skel.bones)))
        W[:, cr.skel.index('head')] = 1 - s
        W[:, cr.skel.index('jaw')] = s
        return W
    cr.add_mesh('mouth', make, solid('#5a2426', rough=0.45, gloss=0.5), tile=(8, 8), bone=weights, ao=0, lods=(0, 1))
