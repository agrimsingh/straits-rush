"""Ready-made parts: eyes with blinking lids, whiskers, claws, fur fringe, feather cards."""
import math
import numpy as np
from . import geo
from .mesh import merge
from .sculpt import norm, v3
from .surface import col, mix, solid
from .tex import sstep, fbm, sample_surface


def pair_weights(cr, right, left):
    """Weight function sending +X vertices to `right` and -X to `left`."""
    def f(V):
        W = np.zeros((len(V), len(cr.skel.bones)))
        W[V[:, 0] >= 0, cr.skel.index(right)] = 1
        W[V[:, 0] < 0, cr.skel.index(left)] = 1
        return W
    return f


def pair(m):
    return merge([m, m.mirrored()])


EYE_T1 = 2.0


def eyes(cr, e, *, parent='head', blink=True, lid_color='#3b2c24', look_limit=0.18, name='eyes'):
    """Add eyeballs (and lid shells that close on blink) for an anatomy.Eye.

    look keys: iris, iris_outer, sclera, iris_size (angular radius of iris in radians),
    pupil (0..1 of iris), slit (1 round, <1 vertical slit)."""
    L = e.look
    r = e.radius
    Y, Z = e.R[:, 1], e.R[:, 2]
    # right-handed frame for placing meshes
    Xr = norm(np.cross(Y, Z))
    R = np.stack([Xr, Y, Z], 1)
    iris_a = L.get('iris_size', 0.7)
    bulge = L.get('bulge', 0.04)
    cr.bone('eyeR', parent, e.center, mirror=True)
    cr.rig('eyeR', mirror=True, maxAngle=look_limit)

    def make(l):
        if l == 2:
            return None
        seg, rings = ((18, 10), (8, 4))[l]
        m = geo.sphere(r, seg, rings, 0, EYE_T1, bulge=bulge, bulge_r=iris_a * 1.15)
        return pair(m.transform(R, e.center))

    ci, co = col(L.get('iris', '#3a2214')), col(L.get('iris_outer', '#140b07'))
    cs = col(L.get('sclera', '#2a1c16'))
    pupil, slit = L.get('pupil', 0.5), L.get('slit', 1.0)
    open_up = math.asin(min(e.open_up / r, 0.99)); open_dn = math.asin(min(e.open_dn / r, 0.99))

    def paint(tx):
        d = (tx.uv - 0.5) * 2
        t = np.linalg.norm(d, axis=1) * EYE_T1
        ang = np.arctan2(d[:, 1], d[:, 0])
        q = t / iris_a
        fib = fbm(np.c_[np.cos(ang) * 6, np.sin(ang) * 6, q * 1.5], 1.2, 3, 5)
        c = mix(np.broadcast_to(ci, (tx.n, 3)).copy(), co, sstep(0.55, 1.0, q))
        c = c * (0.55 + 0.9 * fib)[:, None]
        # caustic brightening low in the iris fakes depth
        c *= (1 + 0.6 * sstep(0.2, -0.8, d[:, 1] * EYE_T1 / iris_a))[:, None]
        pq = np.hypot(d[:, 0] / slit, d[:, 1] / (1 if slit > 0.9 else 1.5)) * EYE_T1 / iris_a
        c = mix(c, col('#030202'), 1 - sstep(pupil * 0.9, pupil * 1.08, pq))
        c = mix(c, cs, sstep(0.97, 1.1, q))
        elev = np.arcsin(np.clip(np.sin(t) * np.sin(ang), -1, 1))
        shade = 1 - 0.85 * sstep(0.0, open_up * 0.95, elev)
        shade *= 1 - 0.4 * sstep(open_dn * 0.6, open_dn * 1.1, -elev)
        tx.fill(c * shade[:, None], rough=0.06, gloss=1.0)
        tx.ao = 0.35 + 0.55 * shade

    cr.add_mesh(name, make, paint, tile=(96, 96), bone=pair_weights(cr, 'eyeR', 'eyeL'), ao=0, lods=(0, 1))

    if blink:
        # Lid shell parked behind the upper lid; rotating it down about Xr covers the eye.
        edge = open_up + 0.18
        close = edge + open_dn * 0.85
        cr.bone('lidR', parent, e.center, mirror=True)
        # positive rotation about Xr swings the gaze axis downward
        cr.rig('lidR', mirror=True, axis=tuple(Xr), angle=close)

        def lid(l):
            if l > 0:
                return None
            u, v = np.meshgrid(np.linspace(-1.5, 1.5, 9), np.linspace(0, 1, 7))
            lat = edge + v * (close + 0.3)
            Dl = np.stack([np.sin(u), np.cos(u) * np.sin(lat), np.cos(u) * np.cos(lat)], -1)
            rad = r * (1 + bulge + 0.04) * (1 - 0.5 * (v == 0)[..., None] * 0.25)
            m = geo.grid(Dl * rad)
            geo.orient_out(m, (0, 0, 0))
            return pair(m.transform(R, e.center))
        cr.add_mesh(name + '_lids', lid, solid(lid_color, rough=0.6, fuzz=0.4), tile=(16, 16), bone=pair_weights(cr, 'lidR', 'lidL'), lods=(0,))


def whiskers(cr, roots, dirs, lengths, *, radius=0.0006, droop=0.25, sweep_back=0.15, color='#e8e0d0', tip=None,
             bone='head', mirror=True, name='whiskers', seg=4):
    """Fine tapered hairs in kart space. Mirrored to the left side by default."""
    roots, dirs = np.asarray(roots, float), norm(np.asarray(dirs, float))
    lengths = np.broadcast_to(np.asarray(lengths, float), (len(roots),))

    def make(l):
        if l > 0:
            return None
        ms = []
        for o, d, L in zip(roots, dirs, lengths):
            t = np.linspace(0, 1, seg + 1)[:, None]
            P = o - d * radius * 2 + d * L * t + (np.array([0, -droop, sweep_back]) * L) * t ** 2
            ms.append(geo.tube(P, radius * (1 - 0.8 * t[:, 0]), sides=3))
        m = merge(ms)
        return pair(m) if mirror else m

    c0, c1 = col(color), col(tip or color)

    def paint(tx):
        tx.fill(mix(np.broadcast_to(c0, (tx.n, 3)), c1, tx.uv[:, 1]), rough=0.4, gloss=0.6)
    cr.add_mesh(name, make, paint, tile=(8, 32), bone=bone, ao=0, lods=(0,))


def claw_mesh(root, d, length, r, *, bend=0.35, down=(0, -1, 0), flat=0.8, sides=6, seg=5):
    """A curved tapered claw or talon."""
    d, dn = norm(d), norm(down)
    dn = norm(dn - d * (dn @ d))
    t = np.linspace(0, 1, seg + 1)[:, None]
    P = v3(root) - d * r + d * length * t + dn * length * bend * t ** 2
    rad = r * (1 - t[:, 0]) ** 0.8 + r * 0.03
    return geo.tube(P, rad, sides=sides, flat=1 / flat, up=dn)


def claws(cr, mesh, *, color='#2b2420', tip='#8a7a68', bone='footR', mirror=True, name='claws'):
    """mesh: claw geometry on the right side (from claw_mesh, merged)."""
    full = pair(mesh) if mirror else mesh
    c0, c1 = col(color), col(tip)

    def paint(tx):
        v = tx.uv[:, 1]
        tx.fill(mix(np.broadcast_to(c0, (tx.n, 3)), c1, v ** 1.5), rough=0.35, gloss=0.6)
        tx.height += 0.0001 * np.sin(tx.uv[:, 0] * 60)
    w = pair_weights(cr, bone, bone[:-1] + 'L') if mirror and bone.endswith('R') else bone
    cr.add_mesh(name, full, paint, tile=(16, 32), bone=w, lods=(0, 1))


def card_texture(kind='fur', seed=2, strands=9):
    """Alpha and shading for a tuft or feather card. v runs root to tip."""
    rng = np.random.default_rng(seed)
    xs = np.sort(rng.uniform(0.12, 0.88, strands))
    lens = rng.uniform(0.6, 1.0, strands)
    wid = rng.uniform(0.035, 0.06, strands) * 9 / strands

    def f(uv):
        u, v = uv[:, 0], uv[:, 1]
        if kind == 'feather':
            s = np.abs(u - 0.5) * 2
            w = np.sin(np.pi * np.clip(v * 0.85 + 0.12, 0, 1) ** 0.7) ** 0.6
            w = w * sstep(0, 0.1, v + 0.02)
            notch = (fbm(np.c_[v * 12, np.sign(u - .5) * 3, v * 0], 1, 1, seed) > 0.72) & (s > w * 0.6)
            a = ((s < w * 0.95) & ~notch | (s < 0.05) & (v < 0.97)).astype(float)
            sh = 0.85 + 0.15 * np.sin((v - s * 0.25) * 80) + 0.2 * (s < 0.05)
            return a, sh
        a = np.zeros(len(u))
        for x, L, w in zip(xs, lens, wid):
            t = v / L
            cx = 0.5 + (x - 0.5) * (1 - 0.35 * v)
            a = np.maximum(a, ((np.abs(u - cx) < w * (1 - t) + 0.006) & (t < 1)).astype(float))
        a = np.maximum(a, (v < 0.12).astype(float) * (np.abs(u - 0.5) < 0.4))
        return a, 0.7 + 0.5 * v + 0.1 * np.sin(u * 60)
    return f


def fringe(cr, src_mesh, weight_fn, count, *, length=0.015, width=0.01, lift=0.25, flow=(0, -1, 0), color='#5a4030',
           tip=None, kind='fur', name='fringe', bone='skin', seed=3, camber=0.0):
    """Scatter alpha-tested cards on a mesh. weight_fn(P, N)->0..1 selects where; flow is a vector
    or fn(P)->dirs. Use sparingly along silhouettes (cheeks, ruffs, hackles)."""
    P0, N0, F = src_mesh.v, src_mesh.normals(), src_mesh.f
    w = np.clip(weight_fn(P0, N0), 0, 1)[F].mean(1)
    rng = np.random.default_rng(seed)
    t, b, _ = sample_surface(P0, F, count, rng, w)
    P = (P0[F[t]] * b[..., None]).sum(1)
    N = norm((N0[F[t]] * b[..., None]).sum(1))
    Fl = flow(P) if callable(flow) else np.broadcast_to(norm(flow), P.shape)
    D = norm(Fl - N * (Fl * N).sum(1, keepdims=True))
    Ls = length * rng.uniform(0.75, 1.25, len(P))

    def make(l):
        if l > 0:
            return None
        ms = []
        for p, n, d, L in zip(P, N, D, Ls):
            pts = [p - n * L * 0.15 - d * L * 0.1, p + d * L * 0.5 + n * L * lift, p + d * L + n * L * lift * 1.2]
            ms.append(geo.blade(pts, [width * 0.8, width, width * 0.7], seg=2, across=1 if kind == 'fur' else 2, up=n, camber=camber))
        m = merge(ms)
        # shade cards with the underlying surface normal
        per = len(ms[0].v)
        m.n = norm(np.repeat(N, per, 0) + 0.0 * m.n)
        return m
    tex_fn = card_texture(kind, seed)
    c0, c1 = col(color), col(tip or color)

    def paint(tx):
        a, sh = tex_fn(tx.uv)
        tx.fill(mix(np.broadcast_to(c0, (tx.n, 3)), c1, tx.uv[:, 1]) * sh[:, None], rough=0.6 if kind == 'fur' else 0.45,
                fuzz=0.8 if kind == 'fur' else 0.3, gloss=0.3)
        tx.alpha = a
    return cr.add_mesh(name, make, paint, tile=(64, 64) if kind == 'fur' else (48, 128), bone=bone, card=True, lods=(0,), ao=0.5)
