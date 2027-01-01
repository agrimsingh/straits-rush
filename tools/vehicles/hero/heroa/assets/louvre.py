"""Louvre: a narrow sprinter drawn from shophouse lanes. Framed shutter slats in each side pod,
one round arch on moulded pilasters for a roll hoop, and a slatted transom between arched lamps."""
import base64, io, json, os, struct
import numpy as np
from PIL import Image
from geo import *
import bl
import kartlib as K
import pipeline as pl
from pipeline import Asset, Mat, place, noise, hexc

FRONT = dict(R=0.225, W=0.2, x=0.6, z=-0.625)
REAR = dict(R=0.235, W=0.23, x=0.595, z=0.625)


def keys(*kv):
    kv = A(kv)
    return curve(kv[:, 0], kv[:, 1])


def spow(x, e):
    return np.sign(x) * np.abs(x) ** e


def both_sides(X, bone='chassis'):
    return [(X, bone), (place(s=(-1, 1, 1)) @ X, bone)]


def surf(P, out, wrap=False, aux=None):
    """Smooth grid facing `out` (a direction or per-point directions)."""
    return grid(P, wrap_v=wrap, aux=aux).facing(out).smooth_normals()


def radial(P, c):
    return (A(P) - A(c)).reshape(-1, 3)


def loft(rings, centre, aux=None):
    """Closed-around rings, facing away from a point or per-ring centres."""
    P = A(rings)
    c = A(centre)
    d = P - (c[:, None] if c.ndim == 2 else c)
    return surf(P, d.reshape(-1, 3), True, aux)


def resample(o, n):
    o2 = np.vstack([o, o[:1]])
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(o2, axis=0), axis=1))]
    s = np.linspace(0, L[-1], n, endpoint=False)
    return np.c_[[np.interp(s, L, o2[:, i]) for i in range(o.shape[1])]].T


def arch_outline(w, h, n=12, r=0.008):
    """Arch in XY: half width w, total height h, sill at y = 0."""
    pts = [(w - r + r * np.cos(a), r + r * np.sin(a)) for a in np.linspace(-np.pi / 2, 0, 3)]
    pts += [(w, (r + h - w) / 2)]
    pts += [(w * np.cos(a), h - w + w * np.sin(a)) for a in np.linspace(0, np.pi, n + 1)]
    pts += [(-w, (r + h - w) / 2)]
    pts += [(-w + r + r * np.cos(a), r + r * np.sin(a)) for a in np.linspace(np.pi, 1.5 * np.pi, 3)]
    pts += [(0, 0)]
    return A(pts)


def grow(o, d):
    """Offset a closed 2D outline outward by d."""
    T = norm(np.roll(o, -1, 0) - np.roll(o, 1, 0))
    N = np.c_[T[:, 1], -T[:, 0]]
    if (N * (o - o.mean(0))).sum() < 0:
        N = -N
    return o + N * d


def moulding(o, prof):
    """Sweep a (offset, z) profile around a closed 2D outline, in the XY plane facing +Z."""
    P = np.array([np.c_[grow(o, d), np.full(len(o), z)] for d, z in prof])
    c = np.r_[o.mean(0), prof[0][1] - 0.05]
    return loft(P, c)


def dome(o, z0, rise, c=None, n=5):
    c = o.mean(0) if c is None else A(c)
    P = []
    for k in np.linspace(0, 1, n):
        s = np.cos(k * np.pi / 2) * 0.98 + 0.02 if k < 1 else 0.0
        P.append(np.c_[c + (o - c) * s, np.full(len(o), z0 + rise * np.sin(k * np.pi / 2))])
    return surf(np.array(P), (0, 0, 1), True)


# ---------------------------------------------------------------- central body
NOSE, TAIL, NOSE_L = -1.0, 0.9, 0.24
W_ = keys((-0.76, 0.29), (-0.62, 0.312), (-0.46, 0.365), (-0.3, 0.405), (0, 0.415), (0.3, 0.41), (0.6, 0.405), (TAIL, 0.365))
TOP = keys((-0.76, 0.488), (-0.62, 0.53), (-0.45, 0.5), (-0.2, 0.49), (0.4, 0.482), (TAIL, 0.478))
BOT = keys((-0.76, 0.125), (-0.5, 0.115), (0.4, 0.12), (TAIL, 0.19))
EXP = 0.5
GY, GW, GH = 0.262, 0.15, 0.056
LAMP_XY = (0.212, 0.405)


def closure(z):
    s = np.clip((A(z) - NOSE) / NOSE_L, 0, 1)
    # Zero curvature where the nose meets the body.
    return np.sqrt(np.maximum(0, 1 - (1 - s) ** 3))


mid_y = lambda z: mix(BOT(z), TOP(z), 0.42)


def haunch(x, z):
    """Raised shoulders beside the tail channel."""
    r = smooth(0.155, 0.225, x) * (1 - smooth(0.31, 0.41, x)) * smooth(0.5, 0.66, z) * (1 - smooth(0.78, 0.95, z) * 0.6)
    return 0.04 * r


def body_f(z, t):
    """Half section: t = 0 on the crown, 0.5 at the widest point, 1 at the keel."""
    z, t = np.broadcast_arrays(A(z), A(t))
    k, m = closure(z), mid_y(z)
    a = np.clip(t, 0, 1) * np.pi
    c = np.cos(a)
    h = np.where(c > 0, TOP(z) - m, m - BOT(z)) * k
    x = W_(z) * k * np.maximum(0, np.sin(a)) ** EXP
    y = m + h * spow(c, EXP)
    y = y + haunch(x, z) * smooth(0.0, 0.5, c)
    return np.stack([x, y, z], -1)


def t_at_x(z, x):
    return np.arcsin(np.clip(A(x) / np.maximum(1e-4, W_(z) * closure(z)), 0, 1) ** (1 / EXP)) / np.pi


def t_at_y(z, y):
    z, y = A(z), A(y)
    k, m = np.maximum(closure(z), 1e-3), mid_y(z)
    h = np.where(y > m, TOP(z) - m, m - BOT(z)) * k
    return np.arccos(np.clip(spow((y - m) / h, 1 / EXP), -1, 1)) / np.pi


deck_y = lambda x, z: body_f(z, t_at_x(z, np.abs(x)))[..., 1]

C0, C1, FLOOR = -0.52, 0.475, 0.15
OPEN = keys((C0, 0), (-0.512, 0.12), (-0.485, 0.23), (-0.44, 0.295), (-0.365, 0.322), (-0.1, 0.335), (0.2, 0.335), (0.37, 0.325), (0.43, 0.285), (0.462, 0.19), (C1, 0))
edge = lambda z: np.where((A(z) > C0) & (A(z) < C1), OPEN(z), 0.0)
# Linear in z, so the boundary stays straight however the mesh is reduced.
waist = lambda z: 0.25 + 0.08 * (A(z) + 1.0) / 1.9
SPINE = 0.085


def spine_d(p):
    return SPINE - np.abs(p[:, 0])


def waist_d(p):
    return waist(p[:, 2]) - p[:, 1]


def enamel(t, s):
    # Gloss enamel with a slight break in the gloss.
    s.rough += 0.04 * noise(t.p, 5, 2) + 0.02 * noise(t.p, 30, 2)


def body_fx(t, s):
    enamel(t, s)
    x, y, z = t.p.T
    up = t.n[:, 1] > 0.3
    # Bonnet that narrows toward the nose, and an engine lid that follows the haunches.
    bon = K.sd_box(np.c_[x * (1 + 0.9 * np.clip(-0.68 - z, 0, 1)), z], A((0, -0.755)), (0.14, 0.105), 0.045)
    lid = K.sd_box(np.c_[x * (1 + 0.6 * np.clip(z - 0.7, 0, 1)), z], A((0, 0.70)), (0.15, 0.16), 0.06)
    d = np.where(up & (z < -0.6), bon, 1.0)
    d = np.where(up & (z > 0.5), lid, d)
    K.seam(s, d, 0.001)


def stations():
    nose = NOSE + NOSE_L * (1 - np.cos(np.linspace(0.04, 1, 26) * np.pi / 2))
    a = np.linspace(NOSE + NOSE_L, C0, 11)[1:]
    b = np.r_[C0 + np.array([0.004, 0.01, 0.02, 0.035, 0.055, 0.08, 0.115, 0.155]), np.linspace(-0.32, 0.33, 14), C1 - np.array([0.105, 0.07, 0.045, 0.028, 0.015, 0.006, 0])]
    c = np.linspace(C1, TAIL, 18)[1:]
    return np.r_[nose, a, b, c]


def opening_d(v):
    """Signed distance outside the intake and lamp openings in the nose."""
    d = np.minimum(grille_d(v[:, 0], v[:, 1]), np.hypot(v[:, 0] - LAMP_XY[0], v[:, 1] - LAMP_XY[1]) - 0.046)
    return np.where(v[:, 2] < -0.8, d, 1.0)


def hull(a):
    zs = stations()
    t0 = t_at_x(zs, edge(zs))
    tm = t_at_x(zs, 0.2)
    tw = t_at_y(zs, waist(zs))

    def band(lo, hi, r):
        T = lo[:, None] + (hi - lo)[:, None] * A(r)[None]
        return body_f(zs[:, None], T)

    # Three bands share their edges; each carries one simple two-tone boundary.
    up = band(np.minimum(t0, tm), tm, np.linspace(0, 1, 16))
    side = band(np.maximum(t0, tm), tw + 0.12, np.linspace(0, 1, 26))
    low = band(tw + 0.12, np.ones_like(zs), np.linspace(0, 1, 11))
    G = np.concatenate([up, side[:, 1:], low[:, 1:]], 1)
    full = grid(G).facing(radial(G, np.c_[0 * zs, mid_y(zs), np.clip(zs, -0.76, 1)][:, None])).smooth_normals()
    N = full.n.reshape(G.shape).copy()
    N[:, 0, 0] = np.where(t0 <= 0, 0, N[:, 0, 0]); N[:, -1, 0] = 0
    N = norm(N)
    full.n = N.reshape(-1, 3)
    i1, i2 = up.shape[1] - 1, up.shape[1] + side.shape[1] - 2

    # Openings: drop the faces inside and draw the rim onto the outline, under the surrounds.
    V = G.reshape(-1, 3).copy()
    d = opening_d(V)
    inside = d < 0
    fin = inside[full.f]
    rimv = np.unique(full.f[fin.any(1) & ~fin.all(1)])
    rimv = rimv[inside[rimv]]
    for _ in range(4):
        e = 1e-3
        p = V[rimv]
        d0 = opening_d(p)
        g = np.c_[opening_d(p + [e, 0, 0]) - d0, opening_d(p + [0, e, 0]) - d0] / e
        V[rimv, :2] -= g * d0[:, None] / np.maximum((g ** 2).sum(1, keepdims=True), 1e-6)
    V[:, 0] = np.maximum(V[:, 0], 0)
    H = V.reshape(G.shape)

    def piece(j0, j1):
        P = H[:, j0:j1 + 1]
        m = grid(P).facing(N[:, j0:j1 + 1].reshape(-1, 3))
        m.n = N[:, j0:j1 + 1].reshape(-1, 3)
        ins = inside.reshape(G.shape[:2])[:, j0:j1 + 1].ravel()
        return subset(m, (np.linalg.norm(m.face_normals(), axis=1) > 1e-9) & ~ins[m.f].all(1))

    tip = G[0]
    c = A((0, float(mid_y(NOSE)), NOSE))

    def tipcap(j0, j1):
        r = tip[j0:j1 + 1]
        f = [(len(r), i, i + 1) for i in range(len(r) - 1)]
        m = Mesh(np.vstack([r, c]), f).facing((0, 0, -1))
        m.n = norm(np.vstack([N[0, j0:j1 + 1] * [1, 1, 3], [0, 0, -1]]))
        return subset(m, opening_d(m.v[m.f].mean(1)) > 0)
    a.pair('deck', merge(piece(0, i1), tipcap(0, i1)), density=1.15, keep=3.0, group='shell')
    a.pair('flank', merge(piece(i1, i2), tipcap(i1, i2)), density=1.1, keep=3.0, group='shell')
    a.pair('belly', merge(piece(i2, G.shape[1] - 1), tipcap(i2, G.shape[1] - 1)), density=0.45, keep=1.2, group='shell')
    closed = merge(full, full.mirror(), cap(np.vstack([G[-1], G[-1, ::-1] * [-1, 1, 1]])))
    return bl.Probe(closed), zs[(zs >= C0) & (zs <= C1)]


def leather_fx(t, s):
    # Soft creasing and a little polish where hands and bodies rub.
    cr = noise(t.p * [1, 2.5, 1], 30, 2)
    s.h += 0.0006 * cr
    s.rough += 0.08 * noise(t.p, 12, 2)


def coaming_fx(t, s):
    leather_fx(t, s)
    u, v = t.aux[:, 0], t.aux[:, 1]
    for line in (0.17, 0.33):
        d = np.abs(v - line)
        st = (1 - smooth(0.006, 0.014, d)) * ((u * 140) % 1 < 0.65)
        s.col *= (1 - 0.45 * st)[:, None]
        s.h -= 0.0006 * (1 - smooth(0.0, 0.03, d))


def pleat_fx(pitch, axis=0):
    def fx(t, s):
        leather_fx(t, s)
        u = t.aux[:, axis] / pitch
        f = np.abs(u - np.round(u)) * pitch
        s.h += 0.003 * smooth(0, pitch * 0.4, f)
        s.col *= (0.62 + 0.38 * smooth(0, 0.008, f))[:, None]
        s.ao *= 0.7 + 0.3 * smooth(0, 0.01, f)
        st = (np.abs(f - 0.007) < 0.0011) & ((t.aux[:, 1 - axis] * 150) % 1 < 0.6)
        s.col[st] *= 0.6
    return fx


def cockpit(a, cz):
    e = edge(cz); y = deck_y(e, cz)
    rim = np.c_[e, y, cz]
    loop = resample(np.vstack([rim, rim[-2:0:-1] * [-1, 1, 1]]), 96)
    loop[:, 1] = deck_y(loop[:, 0], loop[:, 2])
    a.add('coaming', sweep(loop + [0, 0.003, 0], profile=superellipse(10, 0.019, 0.015, 2.4), closed=True, up=(0, 1, 0)).smooth_normals(), keep=1.3, density=1.2)
    fw = smooth(-0.28, -0.4, cz); bk = smooth(0.36, C1, cz) * 0.03
    x = mix(e, 0.24, fw); fz = mix(cz + bk, -0.81, fw); rz = mix(cz + bk, np.minimum(cz, -0.48), fw)
    R = np.array([rim, np.c_[x, mix(0.42, 0.44, fw), rz], np.c_[x, mix(0.28, 0.44, fw), mix(cz + bk, -0.81, fw * fw)],
                  np.c_[x, np.full_like(x, FLOOR), fz], np.c_[0 * x, np.full_like(x, FLOOR), fz]]).transpose(1, 0, 2)
    aux = np.zeros(R.shape); aux[..., 0] = R[..., 2] + R[..., 0]; aux[..., 1] = R[..., 1]
    wall = grid(R[:, :4], aux=aux[:, :4])
    wall = wall.facing(radial(R[:, :4], (0, 0.6, -0.1)) * -1)
    a.pair('liner', wall, density=0.6)
    a.pair('carpet', grid(R[:, 3:]).facing((0, 1, 0)), density=0.4)
    # Dashboard under the scuttle, with two round gauges.
    a.add('dark', box(0.44, 0.06, 0.04, 0.012).move(0, 0.455, -0.475), density=0.6, minlod=2)
    for gx, r in ((0.15, 0.022), (0.095, 0.017)):
        a.pair('chrome', torus(r, 0.0035, 18, 4).move(gx, 0.455, -0.454), minlod=1)
        a.pair('dial', lathe([(r, 0), (0, 0.002)], 18).move(gx, 0.455, -0.4545), minlod=1, density=2)


# ---------------------------------------------------------------- seat
def cushion(path, width, thick, n=12, bolster=0.0, cols=13):
    """Padded slab swept along a path in YZ; aux = (across, along) in metres."""
    P = spline(path, n)
    T = norm(np.gradient(P, axis=0))
    N = np.c_[np.zeros(len(P)), -T[:, 2], T[:, 1]]
    if N[:, 2].mean() > 0.5:
        N = -N
    u = np.sin(np.linspace(-1, 1, cols) * np.pi / 2)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    Wd = np.full(len(P), width) if np.ndim(width) == 0 else np.interp(np.linspace(0, 1, len(P)), np.linspace(0, 1, len(width)), width)
    lift = thick * (1 - np.abs(u) ** 4) ** 0.6 + bolster * smooth(0.55, 0.85, np.abs(u)) * (1 - smooth(0.9, 1, np.abs(u)))
    end = np.minimum(smooth(-0.02, 0.05, L), smooth(-0.02, 0.06, L[-1] - L)) * 0.6 + 0.4
    X = np.array([1, 0, 0])
    top = P[:, None] + X * (u[None, :, None] * Wd[:, None, None]) + N[:, None] * (lift[None] * end[:, None])[..., None]
    bot = P[:, None] + X * (u[None, ::-1, None] * Wd[:, None, None] * 0.96) - N[:, None] * 0.012
    R = np.concatenate([top, bot], 1)
    aux = np.zeros(R.shape); aux[..., 0] = R[..., 0]; aux[..., 1] = L[:, None]
    m = surf(R, (R - (P + N * thick * 0.3)[:, None]).reshape(-1, 3), True, aux)
    return merge(m, cap(R[0]).facing(-T[0]), cap(R[-1], R[-1].mean(0) + T[-1] * 0.012).facing(T[-1]))


def seat(a):
    a.add('pleat', cushion([(0, 0.25, 0.30), (0, 0.25, 0.1), (0, 0.262, -0.08)], 0.25, 0.05, 10, 0.05), density=0.8)
    a.add('dark', box(0.44, 0.1, 0.34, 0.01).move(0, 0.2, 0.12), density=0.3, minlod=2)
    path = [(0, 0.26, 0.39), (0, 0.42, 0.41), (0, 0.54, 0.43), (0, 0.63, 0.448)]
    wid = [0.082, 0.086, 0.086, 0.084, 0.078, 0.064, 0.036]
    a.pair('pleat', cushion(path, wid, 0.062, 16, cols=15).move(0.21, 0, 0), density=1.2, keep=1.3)
    # Moulded shell wrapping the back of each half.
    sh = [(0, y, z + 0.02) for _, y, z in path]
    sh[-1] = (0, 0.636, 0.47)
    a.pair('seatback', cushion(sh, [w + 0.007 for w in wid], 0.02, 14).move(0.21, 0, 0), keep=1.3)
    a.add('pleat', cushion(path[:3] + [(0, 0.6, 0.442)], 0.135, 0.058, 10), bone='seatFill', minlod=2, group='fill')
    a.add('seatback', cushion(sh[:3] + [(0, 0.605, 0.464)], 0.135, 0.02, 8), bone='seatFill', minlod=2, group='fill')
    # Harness straps through a slot in each half.
    st = spline([(0.205, 0.575, 0.39), (0.205, 0.565, 0.372), (0.2, 0.46, 0.35), (0.18, 0.33, 0.322)], 10)
    a.pair('dark', box(0.056, 0.014, 0.02, 0.005).move(0.205, 0.578, 0.384), minlod=1)
    a.pair('webbing', sweep(st, profile=A([(-0.02, -0.003), (0.02, -0.003), (0.02, 0.003), (-0.02, 0.003)]), up=(0, 0.3, -1)), minlod=1)
    a.pair('steel', box(0.046, 0.032, 0.012, 0.004).move(0.2, 0.46, 0.344), minlod=1)


def steering(a):
    c, ax, R = A((0, 0.62, -0.25)), A((0, 0.5, 0.8660254)), 0.17
    M = frame(ax)
    put = lambda m: m.xform(M, c)
    a.add('coaming', put(torus(R, 0.015, 48, 10)).smooth_normals(), bone='steer', keep=1.2)
    a.add('paint', put(sweep(np.c_[R * np.cos(q := np.linspace(1.47, 1.67, 4)), R * np.sin(q), 0 * q], 0.0165, 10, up=(0, 0, 1))), bone='steer', minlod=1)
    sp = []
    for ang in (0, np.pi, -np.pi / 2):
        for o in (-0.011, 0.011):
            cs, sn = np.cos(ang), np.sin(ang)
            sp.append(rod((cs * 0.03 - sn * o, sn * 0.03 + cs * o, -0.03), (cs * R - sn * o * 0.6, sn * R + cs * o * 0.6, 0), 0.006, 6))
    a.add('alu', put(merge(*sp)), bone='steer', minlod=2)
    a.add('dark', put(lathe([(0.03, -0.06), (0.045, -0.035), (0.042, -0.015), (0, -0.01)], 20)), bone='steer')
    a.add('chrome', put(lathe([(0.022, -0.013), (0.02, -0.006), (0, -0.004)], 16)), bone='steer', minlod=1)
    a.add('dark', rod(c - ax * 0.05, c - ax * 0.3, 0.018, 10), minlod=2)


# ---------------------------------------------------------------- louvres
def slat(o, run, up, out, length, pitch, depth, seg=1):
    """One angled slat with a rounded outer lip. aux.x runs 0 inside to 1 at the lip."""
    prof = A([(-0.5, 0.34), (0.36, -0.24), (0.48, -0.33), (0.5, -0.42), (0.44, -0.48), (0.34, -0.47), (-0.5, 0.12)])
    o, run, up, out = map(A, (o, run, up, out))
    sec = out * prof[:, :1] * depth + up * prof[:, 1:] * pitch * 1.15
    P = np.array([o + run * length * k + sec for k in np.linspace(0, 1, seg + 1)])
    aux = np.zeros(P.shape); aux[..., 0] = prof[:, 0] + 0.5; aux[..., 1] = np.linspace(0, length, seg + 1)[:, None]
    return grid(P, wrap_v=True, aux=aux).facing((P - P.mean(1, keepdims=True)).reshape(-1, 3))


def slat_fx(t, s):
    enamel(t, s)
    k = smooth(0.1, 0.95, t.aux[:, 0])
    s.col *= (0.45 + 0.55 * k)[:, None]
    s.ao = np.maximum(s.ao, 0.25) * (0.55 + 0.45 * k)
    s.ao = np.minimum(1, s.ao * 1.25)


# ---------------------------------------------------------------- side pods
P0, P1, PX, PIN, PY0, PY1 = -0.37, 0.37, 0.675, 0.36, 0.13, 0.44
WZ0, WZ1, WY0, WY1 = -0.2, 0.22, 0.19, 0.365


def pod_x(z):
    f, r = np.clip((z - P0) / 0.15, 0, 1), np.clip((P1 - z) / 0.13, 0, 1)
    k = min(np.sqrt(1 - (1 - f) ** 2), np.sqrt(1 - (1 - r) ** 2))
    return mix(0.47 if z < 0 else 0.5, PX, k)


pod_top = lambda z: PY1 + 0.015 * (z / P1) - 0.07 * (1 - smooth(P0 - 0.04, -0.18, z)) - 0.03 * smooth(0.24, P1 + 0.03, z)
pod_bot = lambda z: PY0 + 0.03 * (1 - smooth(P0 - 0.03, -0.2, z)) + 0.02 * smooth(0.24, P1 + 0.03, z)


def pod_f(z, v):
    x, t, bt, r, rb = pod_x(z), float(pod_top(z)), float(pod_bot(z)), 0.075, 0.045
    y2, y3 = min(WY1 + 0.012, t - r * 0.6), WY0 - 0.012
    R = max(0.01, min(r, t - y2))
    if v <= 1: return (mix(PIN, x - R, v), t + 0.016 * np.sin(np.pi * v), z)
    if v <= 2:
        q = (v - 1) * np.pi / 2; return (x - R + R * np.sin(q), y2 + (t - y2) * np.cos(q), z)
    if v <= 3: return (x, mix(y2, y3, v - 2), z)
    if v <= 4:
        q = (v - 3) * np.pi / 2; return (x - rb + rb * np.cos(q), y3 - (y3 - bt) * np.sin(q), z)
    return (mix(x - rb, PIN, v - 4), bt, z)


def pod_fx(t, s):
    enamel(t, s)
    x, y, z = t.p.T


def pods(a):
    e = 0.13 * (1 - np.cos(np.linspace(0, 1, 9) * np.pi / 2))
    zs = np.r_[P0 + e / 0.13 * 0.15, np.linspace(WZ0, WZ1, 8), (P1 - e)[::-1]]
    vs = np.r_[np.linspace(0, 1, 5), np.linspace(1, 2, 8)[1:], np.linspace(2, 3, 5)[1:], np.linspace(3, 4, 6)[1:], 4.5, 5]
    G = A([[pod_f(z, v) for v in vs] for z in zs])
    m = surf(G, radial(G, (0.45, 0.28, 0)))
    c = m.v[m.f].mean(1)
    hole = (c[:, 0] > PX - 1e-4) & (c[:, 2] > WZ0) & (c[:, 2] < WZ1)
    a.pair('pod', merge(subset(m, ~hole), cap(G[0]).facing((0, 0, -1)), cap(G[-1]).facing((0, 0, 1))), density=1.1, keep=2.6, group='shell')

    zc, yc, L, H = (WZ0 + WZ1) / 2, (WY0 + WY1) / 2, WZ1 - WZ0, WY1 - WY0
    # Local frame on the pod face: x along the kart (toward the nose), y up, z outward.
    X = place(frame((1, 0, 0)), (PX, yc, zc))
    inst = both_sides(X)
    o = rrect(L - 0.016, H - 0.016, 0.008, 4)
    # Plenum.
    well = np.array([np.c_[grow(rrect(L, H + 0.024, 0.004, 3), 0), np.full(12, d)] for d in (0.0, -0.065)])
    a.add('plenum', merge(grid(well, wrap_v=True).facing(-radial(well, (0, 0, -0.03)) * [1, 1, 0]), cap(well[1]).facing((0, 0, 1))), inst=inst, density=0.4)
    # Moulded shutter frame with a stepped bead.
    fr = [(0.034, -0.012), (0.034, 0.004), (0.03, 0.011), (0.024, 0.014), (0.016, 0.014), (0.013, 0.01), (0.006, 0.01), (0.0, 0.004), (0.0, -0.03)]
    a.add('trim', moulding(o, fr), inst=inst, keep=1.4, density=1.2)
    a.add('trim', box(0.028, H - 0.01, 0.03, 0.007).move(0, 0, -0.006), inst=inst, keep=1.3)
    # Sill ledge under the frame, as on a shophouse window.
    a.add('trim', box(L + 0.07, 0.016, 0.04, 0.006).move(0, -H / 2 - 0.03, 0.004), inst=inst, minlod=2)
    n, hh = 6, H - 0.016
    bank = [slat((-L / 2 + 0.004, -hh / 2 + (i + 0.5) * hh / n, -0.016), (1, 0, 0), (0, 1, 0), (0, 0, 1), L - 0.008, hh / n, 0.034, 2) for i in range(n)]
    a.add('slat', merge(*bank), inst=inst, density=1.2, keep=1.6, minlod=2, angle=40)
    # Brass hinges and a latch.
    hg = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            p = A((sx * (L / 2 + 0.008), sy * 0.05, 0.016))
            hg += [cyl(0.0045, 0.03, 8).aim(p, (0, 1, 0)), box(0.016, 0.022, 0.003, 0.001, 1).move(p - [0, 0, 0.002])]
    hg.append(ellipsoid(0.006, 0.014, 0.006, 10, 6).move(0, 0, 0.012))
    a.add('brass', merge(*hg), inst=inst, minlod=1, density=1.5)


# ---------------------------------------------------------------- arch
AZ, AR, SPRING, RISE = 0.575, 0.375, 0.6, 0.372


def arch_at(s):
    q = A(s) * np.pi / 2
    return np.stack([AR * np.sin(q), SPRING + RISE * np.cos(q), np.full_like(q, AZ)], -1)


def stack(prof, n=28, e=3.0, aspect=1.2):
    """Moulded collar about +Y from (radius, y) pairs."""
    o = superellipse(n, 1, aspect, e)
    P = np.array([np.c_[o[:, 0] * r, np.full(n, y), o[:, 1] * r] for r, y in prof])
    return grid(P, wrap_v=True).facing((P * [1, 0, 1]).reshape(-1, 3) + [0, 0.002, 0])


def hoop(a):
    ss = np.linspace(-1, 1, 49)
    line = np.vstack([(-AR, 0.38, AZ), (-AR, 0.5, AZ), arch_at(ss), (AR, 0.5, AZ), (AR, 0.38, AZ)])
    slim = np.r_[1, 1, mix(1, 0.78, smooth(0.0, 0.8, 1 - np.abs(ss))), 1, 1]
    sc = np.c_[slim, mix(1, 0.88, (1 - slim) / 0.22)]
    a.add('paint', sweep(line, profile=superellipse(20, 0.036, 0.042, 3.0), up=(0, 0, 1), scale=sc, caps=False).smooth_normals(), keep=3.5, density=1.1)
    # Raised cream archivolt on both faces of the crown.
    crown = arch_at(ss)
    for d in (-1, 1):
        p = crown + np.c_[0 * ss, 0 * ss, d * 0.041 * sc[2:-2, 1]]
        a.add('trim', sweep(p, profile=A([(-0.011, -0.004), (-0.01, 0.002), (-0.006, 0.0045), (0.006, 0.0045), (0.01, 0.002), (0.011, -0.004)]), up=(0, 0, d)), keep=1.6, minlod=2)
    at = (AR, 0, AZ)
    # Capital: necking, flared echinus and a rounded abacus.
    capl = [(0.036, 0.565), (0.041, 0.568), (0.042, 0.575), (0.039, 0.579), (0.04, 0.588), (0.046, 0.597), (0.05, 0.602), (0.051, 0.616), (0.048, 0.621), (0.034, 0.623)]
    a.pair('trim', stack(capl).move(at), keep=1.4, angle=45)
    # Plinth: torus moulding over a square base on a bolted flange.
    plinth = [(0.04, 0.33), (0.05, 0.38), (0.05, 0.47), (0.047, 0.476), (0.048, 0.484), (0.045, 0.492), (0.04, 0.496), (0.041, 0.502), (0.034, 0.506)]
    a.pair('trim', stack(plinth).move(at), keep=1.4, angle=45)
    a.pair('steel', merge(*[bolt(0.0055).aim((AR + 0.05, 0.45, AZ + dz), (1, 0, 0)) for dz in (-0.025, 0.025)]), minlod=1)
    # Back stays with clevis feet.
    f = arch_at(0.8); g = A((0.3, float(deck_y(0.3, 0.83)), 0.83))
    a.pair('paint', sweep([f, mix(f, g, 0.5), g], np.array([0.014, 0.016, 0.019]), 12), keep=1.4)
    a.pair('paint', lathe([(0.04, -0.05), (0.04, 0.0), (0.032, 0.012), (0.024, 0.03), (0.019, 0.05), (0.0, 0.05)], 16).smooth_normals().aim(g, norm(f - g) + [0, 0.6, 0]), minlod=2)


# ---------------------------------------------------------------- nose
LR = 0.041


def bowl_fx(t, s):
    """Crisp faceted reflector: red is reflectance, green emission."""
    x, y = t.lp[:, 0] / LR, t.lp[:, 1] / LR
    d, ang = np.hypot(x, y), np.arctan2(y, x)
    seg = (ang / (2 * np.pi) * 16) % 1
    gap = smooth(0.0, 0.08, seg) * (1 - smooth(0.92, 1.0, seg))
    rings = 1 - 0.6 * np.exp(-((d - 0.55) / 0.025) ** 2) - 0.5 * np.exp(-((d - 0.9) / 0.025) ** 2)
    # A parabolic bowl shows the sky below and the ground above.
    bowl = mix(0.95, 0.4, smooth(-0.15, 0.15, y))
    bulb = 1 - smooth(0.2, 0.24, d)
    flute = 0.5 + 0.5 * np.sin(x * 14 * np.pi)
    shade = np.clip(bowl * (0.72 + 0.28 * gap) * rings * (0.9 + 0.1 * flute), 0.05, 1)
    shade = mix(shade, 1.0, bulb)
    e = np.clip(bulb + 0.55 * (1 - d) * (0.7 + 0.3 * gap) + 0.25 * np.exp(-((d - 0.75) / 0.08) ** 2), 0.06, 1)
    s.h += 0.00015 * flute
    s.col = np.c_[shade, e, 0 * e]


def headlamp(a, pr):
    lx, ly = LAMP_XY
    ang = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    circ = np.c_[np.cos(ang), np.sin(ang)]
    c0, n0 = pr.hit((lx, ly, -3), (0, 0, 1))
    n0 = n0 if n0[2] < 0 else -n0
    d = norm(n0 * 0.6 + A((0, 0, -1)))
    M = frame(d)

    def on_body(c, r, lift=0.0):
        out = []
        for q in circ:
            p = c + M @ np.r_[q * r, 0]
            h, n = pr.hit(p + d * 0.5, -d)
            if h is None:
                h, n = pr.near(p)
            out.append(h + (n if n @ d > -0.2 else -n) * lift)
        return np.array(out)
    foot = on_body(c0, LR * 1.2)
    depth = (foot - c0) @ d
    c = c0 + d * (depth.max() + 0.004)
    # Collar: leaves the bezel and sweeps out to lie on the shoulder, so no seam shows.
    back = on_body(c0, LR * 1.75, -0.001)
    mouth = c + (np.c_[circ * LR * 1.16, np.full(40, -0.006)] @ M.T)
    R = []
    for k in np.linspace(0, 1, 9):
        # Leave along the lamp axis, arrive along the body.
        ctrl = mouth - d * 0.02 + (np.c_[circ * LR * 0.3, np.zeros(40)] @ M.T)
        R.append((1 - k) ** 2 * mouth + 2 * k * (1 - k) * ctrl + k ** 2 * back)
    R = np.array(R)
    col = loft(R, c - d * 0.15)
    # Ease the shading into the body's so the join disappears.
    bn = np.array([pr.near(p)[1] for p in back]); bn *= np.sign((bn * (back - [0, 0.28, -0.7])).sum(1, keepdims=True))
    w = np.repeat(smooth(0.2, 1.0, np.linspace(0, 1, 9)), 40)[:, None]
    col.n = norm(mix(col.n, np.tile(bn, (9, 1)), w))
    a.pair('paint', col, keep=1.8, group='nacelle', density=1.1)
    inst = both_sides(place(M, c))
    r = LR
    a.add('trim', lathe([(r * 1.17, -0.014), (r * 1.2, 0.0), (r * 1.15, 0.009), (r * 1.06, 0.011), (r * 1.0, 0.006)], 40), inst=inst, keep=1.6, density=1.2)
    a.add('chrome', lathe([(r * 1.02, 0.004), (r * 1.0, 0.009), (r * 0.95, 0.009), (r * 0.93, 0.0)], 40), inst=inst, keep=1.4, minlod=2)
    # Modelled parabolic bowl with shallow facets and a bulb shield.
    q = np.linspace(0, 1, 8)
    rr = r * 0.95 * (1 - q)
    bowl = lathe(np.c_[rr, -0.002 - 0.03 * (1 - (rr / r) ** 2)], 48)
    th = np.arctan2(bowl.v[:, 1], bowl.v[:, 0])
    bowl.v[:, 2] += 0.0015 * np.cos(th * 16) * (1 - np.tile(q, 48))
    bowl = bowl.facing((0, 0, 1))
    shield = lathe([(r * 0.2, -0.03), (r * 0.22, -0.016), (r * 0.16, -0.008), (0, -0.006)], 16)
    a.add('head', merge(bowl, shield), inst=inst, density=4.0, keep=1.6, angle=35, group='lamp')
    return c


def grille_d(x, y):
    """Approximate signed distance outside the nose intake."""
    u, v = np.abs(x) / GW, (y - GY) / GH
    e = np.where(v > 0, 2.8, 5.0)
    return ((u ** e + np.abs(v) ** e) ** (1 / e) - 1) * GH * 1.3


def grille_rim(n=64, k=1.0):
    ang = np.linspace(0, 2 * np.pi, n, endpoint=False)
    ex = np.where(np.sin(ang) > 0, 2.8, 5)
    return np.c_[GW * k * spow(np.cos(ang), 2 / ex), GY + GH * k * spow(np.sin(ang), 2 / ex)]


def nose_z(x, y):
    lo, hi = np.full_like(A(x), NOSE), np.full_like(A(x), NOSE + NOSE_L)
    for _ in range(20):
        z = (lo + hi) / 2; m = mid_y(z); k = np.maximum(1e-4, closure(z))
        h = np.where(y > m, TOP(z) - m, m - BOT(z)) * k
        out = (np.abs(x) / (W_(z) * k)) ** 4 + (np.abs(y - m) / h) ** 4 > 1
        lo, hi = np.where(out, z, lo), np.where(out, hi, z)
    return hi


def nose(a, pr):
    lamp = headlamp(a, pr)
    on = lambda q, l=0.0: np.c_[q, nose_z(q[:, 0], q[:, 1]) - l]
    rim = grille_rim()
    # Surround rolled into the opening, then a dark duct behind it.
    o1, o2, o3 = on(grille_rim(k=1.0) + (rim - [0, GY]) * [0.1, 0.26], -0.004), on(rim + (rim - [0, GY]) * [0.06, 0.16], 0.007), on(rim, 0.006)
    inner = o3 + [0, 0, 0.012]
    F = np.array([o1, o2, o3, inner])
    a.add('trim', grid(F, wrap_v=True).facing((0, 0, -1)).smooth_normals(), keep=1.6, density=1.2)
    back = np.c_[rim[:, 0] * 0.95, GY + (rim[:, 1] - GY) * 0.95, np.full(len(rim), -0.86)]
    D = np.array([inner, back])
    a.add('plenum', merge(grid(D, wrap_v=True).facing(-radial(D, (0, GY, -0.9)) * [1, 1, 0]), cap(back).facing((0, 0, -1))), density=0.5)
    bars = []
    for dy in (-0.036, -0.012, 0.012, 0.034):
        e_ = 2.8 if dy > 0 else 5
        w = GW * (1 - abs(dy / GH) ** e_) ** (1 / e_) + 0.004
        p = on(np.c_[np.linspace(-w, w, 15), np.full(15, GY + dy)], -0.012)
        bars.append(sweep(p, profile=superellipse(8, 0.005, 0.012, 2.5), up=(0, 0, -1)))
    a.add('paint2', merge(*bars), minlod=2, keep=1.3, angle=40)
    # Small amber indicators under the lamps.
    q, n = pr.hit((0.25, 0.325, -3), (0, 0, 1))
    n = norm((n if n[2] < 0 else -n) + [0, 0, -0.8])
    a.pair('chrome', lathe([(0.017, -0.02), (0.017, 0.004), (0.013, 0.007)], 16).aim(q, n), minlod=1)
    a.pair('amber', lathe([(0.014, 0.005), (0.01, 0.011), (0, 0.013)], 16).aim(q, n), minlod=2)

    # Low wrap-around deflector in smoked glass.
    u = np.linspace(-1, 1, 25)
    x = u * 0.25; z = -0.615 + 0.09 * u ** 2
    h = 0.008 + 0.045 * np.sqrt(np.maximum(0, 1 - u ** 4))
    y0 = np.array([pr.top(i, j) for i, j in zip(x, z)]) - 0.008
    S = np.array([np.c_[x * (1 - 0.04 * v), y0 + v * h, z + v * 0.05] for v in (0, 0.5, 1)])
    a.add('smoke', grid(S).smooth_normals().two_sided(), minlod=2, density=0.6)
    a.add('chrome', sweep(S[-1], 0.004, 6), minlod=2)
    a.add('rubber', sweep(S[0] + [0, 0.008, 0], 0.007, 6), minlod=1)
    return lamp


# ---------------------------------------------------------------- tail
TW, TH = 0.04, 0.098


def tail_fx(t, s):
    x, y = t.lp[:, 0], t.lp[:, 1]
    # Horizontal cells under a fanlight, with one hot core in the middle.
    pitch = 0.022
    f = (y / pitch) % 1
    cell = smooth(0.0, 0.3, f) * (1 - smooth(0.7, 1.0, f))
    fan = y > TH - TW
    ang = np.arctan2(y - (TH - TW), x)
    spoke = np.abs(((ang / np.pi * 5) % 1) - 0.5)
    cell = np.where(fan, 1 - smooth(0.38, 0.48, spoke), cell)
    d = np.hypot(x / 0.036, (y - 0.045) / 0.04)
    e = np.clip(0.85 * np.exp(-(d / 0.55) ** 2) + 0.3, 0, 1) * (0.65 + 0.35 * cell)
    # The lowest cell is the amber indicator; blue marks it for the shader.
    amber = 1 - smooth(0.018, 0.021, y)
    s.h += 0.0003 * cell
    s.col = np.c_[0.65 + 0.35 * cell, e * (1 - 0.8 * amber), amber]


def outlet_fx(t, s):
    k = t.aux[:, 0]
    tint = np.array([1.0, 0.8, 0.58])
    blue = np.array([0.72, 0.78, 1.0])
    s.col *= 1 - (0.6 * np.exp(-((k - 0.6) / 0.18) ** 2))[:, None] * (1 - tint)
    s.col *= 1 - (0.5 * np.exp(-((k - 0.82) / 0.08) ** 2))[:, None] * (1 - blue)
    soot = smooth(0.9, 1.02, k + 0.04 * noise(t.p, 80))
    s.col *= (1 - 0.5 * soot)[:, None]
    s.rough += 0.2 * soot


def tail(a):
    t = np.linspace(0, 1, 25)
    half = body_f(TAIL, t)
    ring = np.vstack([half, half[-2:0:-1] * [-1, 1, 1]])
    c = A((0, float(mid_y(TAIL)), TAIL))
    inset = lambda k, d: np.c_[c[:2] + (ring[:, :2] - c[:2]) * k, np.full(len(ring), TAIL + d)]
    lip = np.array([inset(k, d) for k, d in ((1, 0), (0.99, 0.008), (0.97, 0.013), (0.945, 0.014), (0.92, 0.01), (0.905, 0.002), (0.9, -0.035))])
    a.add('paint2', grid(lip, wrap_v=True).facing((0, 0, 1)).smooth_normals(), keep=1.8)
    a.add('backing', cap(inset(0.9, -0.035)).facing((0, 0, 1)), density=0.8)
    lo, hi, n = float(BOT(TAIL)) + 0.02, float(TOP(TAIL)) - 0.02, 9
    pitch = (hi - lo) / n

    def half_at(y):
        h = float(TOP(TAIL) - c[1] if y > c[1] else c[1] - BOT(TAIL)) * 0.9
        return float(W_(TAIL)) * 0.9 * max(0, 1 - min(1, abs(y - c[1]) / h) ** 4) ** 0.25
    bank = []
    for i in range(n):
        y = lo + (i + 0.5) * pitch
        w = min(half_at(y + pitch * 0.4), half_at(y - pitch * 0.5)) + 0.004
        bank.append(slat((-w, y, TAIL - 0.02), (1, 0, 0), (0, 1, 0), (0, 0, 1), 2 * w, pitch, 0.024, 3))
    a.add('slat2', merge(*bank), density=1.1, keep=1.6, minlod=2, angle=40)

    # Arched tail lamps in a dark housing with a cream surround and a sill.
    lamp = A((0.235, 0.362, TAIL + 0.012))
    o = arch_outline(TW, TH, 14)
    inst = both_sides(place(t=lamp - [0, TH / 2, 0]))
    a.add('gloss', merge(moulding(o, [(0.012, -0.06), (0.012, 0.0), (0.0, 0.004)]), cap(np.c_[o, np.full(len(o), 0.0)]).facing((0, 0, 1))), inst=inst, density=0.6)
    a.add('trim', moulding(o, [(0.015, -0.02), (0.016, 0.004), (0.012, 0.011), (0.006, 0.012), (0.001, 0.007), (0.0, 0.0)]), inst=inst, keep=1.6)
    a.add('trim', box(2 * TW + 0.046, 0.012, 0.03, 0.004).move(0, -0.016, 0.0), inst=inst, minlod=2)
    a.add('tail', dome(o, 0.002, 0.008, (0, 0.045)), inst=inst, density=3.0, keep=1.6)

    # Number plate above the outlets.
    py = 0.384
    a.add('gloss', box(0.22, 0.094, 0.05, 0.01).move(0, py, TAIL - 0.012))
    a.add('plate', box(0.206, 0.082, 0.008, 0.003).move(0, py, TAIL + 0.014))
    a.add('steel', merge(*[lathe([(0.004, 0), (0.004, 0.002), (0, 0.003)], 8).move(sx, py, TAIL + 0.018) for sx in (-0.085, 0.085)]), minlod=1)
    a.meta['decals'] = [dict(kind='roundel', at=[0, py, TAIL + 0.021], n=[0, 0, 1], size=0.078, flat=True)]

    # Twin polished outlets for the twin-cylinder engine, sharing one wide cream bezel.
    ey = 0.274
    bo = superellipse(40, 0.112, 0.042, 3.2)
    Xb = (0, ey, TAIL)
    a.add('plenum', merge(moulding(bo, [(0.0, -0.05), (0.0, 0.004)]).flip(), cap(np.c_[bo, np.full(40, -0.0)]).facing((0, 0, 1))).move(Xb), density=0.4)
    a.add('trim', moulding(bo, [(0.014, -0.045), (0.014, 0.006), (0.01, 0.014), (0.004, 0.015), (0.0, 0.008), (0.0, -0.01)]).move(Xb), keep=1.5)
    ex = A((0.052, ey + 0.002, TAIL + 0.07))
    sec = superellipse(32, 0.042, 0.033, 2.3)

    def tube(prof):
        P, aux = [], []
        for k, g in prof:
            q = sec * (mix(0.85, 1, smooth(0, 0.7, k))) + norm(sec) * g
            z = -0.13 + 0.13 * k + q[:, 1] / 0.033 * 0.007 * k
            P.append(np.c_[q, z]); aux.append(np.c_[np.full(len(sec), k), np.zeros((len(sec), 2))])
        return np.array(P), np.array(aux)
    P, aux = tube([(0, 0), (0.4, 0), (0.7, 0), (0.96, 0), (0.995, -0.001), (1.01, -0.003), (1.0, -0.005), (0.98, -0.006)])
    outer = grid(P, wrap_v=True, aux=aux).facing((P * [1, 1, 0.3]).reshape(-1, 3))
    Q, _ = tube([(0.98, -0.006), (0.6, -0.007), (0.3, -0.007)])
    inner = merge(grid(Q, wrap_v=True).facing(-(Q * [1, 1, 0]).reshape(-1, 3)), cap(Q[-1]).facing((0, 0, 1)))
    inst = both_sides(place(t=ex))
    a.add('outlet', outer, inst=inst, density=1.6, keep=1.5)
    a.add('soot', inner, inst=inst, density=0.5)

    # Finned diffuser and gearbox under the transom.
    a.add('under', box(0.5, 0.06, 0.4, 0.02).move(0, 0.165, 0.66), density=0.4)
    a.add('cast', merge(ellipsoid(0.08, 0.06, 0.09, 16, 10).move(0, 0.17, 0.64), *[box(0.008, 0.04, 0.14, 0.003).move(x, 0.135, 0.8) for x in (-0.12, -0.06, 0, 0.06, 0.12)]), minlod=2, density=0.6)
    return lamp, ex


def fittings(a, pr):
    # Flush quarter-turn fasteners.
    fs = []
    for x, z in ((0.115, 0.575), (0.1, 0.835), (0.112, -0.675)):
        q, n = pr.hit((x, 2, z), (0, -1, 0))
        fs.append(lathe([(0.007, -0.003), (0.007, 0.0015), (0, 0.0025)], 10).aim(q, n if n[1] > 0 else -n))
    a.pair('steel', merge(*fs), minlod=1)
    # Raised louvres on the engine lid, each over a dark slot.
    lv, slots = [], []
    xs = np.linspace(0.025, 0.115, 6)
    taper = np.array([0.1, 1, 1, 1, 1, 0.1])
    for i in range(6):
        z = 0.64 + i * 0.03
        p = np.c_[xs, deck_y(xs, z), np.full(6, z)]
        # Local x of the profile runs along the kart; the lip rises toward the tail.
        prof = A([(-0.011, -0.002), (0.006, 0.009), (0.009, 0.008), (0.009, 0.005), (0.004, -0.002)])
        m = sweep(p, profile=prof, up=(0, 1, 0), scale=np.c_[np.ones(6), taper])
        if (m.v[1] - p[0])[2] < 0:
            m = sweep(p, profile=prof * [-1, 1], up=(0, 1, 0), scale=np.c_[np.ones(6), taper])
        lv.append(m)
        slots.append(sweep(p + [0, 0.0005, 0.007], profile=A([(-0.006, 0), (0, 0.0015), (0.006, 0)]), up=(0, 1, 0), scale=np.c_[np.maximum(taper, 0.5), np.ones(6)]))
    a.pair('deck', merge(*lv), minlod=2, density=1.3)
    a.pair('slot', merge(*slots), minlod=2)
    # The glider masts rise through a filler cap on the right and a flush hatch on the left.
    gx, gz = 0.262, 0.72
    gy = pr.top(gx, gz)
    n0 = len(a.parts)
    K.filler_cap(a, (gx, gy - 0.01, gz), 0.028)
    for p in a.parts[n0:]:
        p.inst = p.inst[:1]
    hatch = lathe([(0.036, -0.03), (0.036, 0.006), (0.032, 0.011), (0, 0.012)], 28).aim((-gx, gy - 0.008, gz), (0, 1, 0), (0, 0, -1))
    a.add('paint', hatch, minlod=2, keep=2.0)
    a.add('rubber', lathe([(0.039, -0.03), (0.039, 0.006), (0.035, 0.008)], 28).aim((-gx, gy - 0.008, gz), (0, 1, 0), (0, 0, -1)), minlod=1)
    # Flush lift sockets.
    lifts = [A((0.2, pr.top(0.2, -0.6), -0.6)), A((0.5, float(pod_top(0.27)) + 0.016, 0.27))]
    for q in lifts:
        a.pair('alu', lathe([(0.021, -0.006), (0.021, 0.003), (0.015, 0.004), (0.014, 0.0)], 16).aim(q, (0, 1, 0), (0, 0, -1)), minlod=1)
        a.pair('dark', lathe([(0.015, 0.002), (0, 0.002)], 16).aim(q, (0, 1, 0), (0, 0, -1)), minlod=1)
    # Race numbers on the bonnet and the pod tops. The runtime orients decals from +Y, so lean them slightly.
    z = -0.75
    a.meta['decals'].append(dict(kind='roundel', at=[0, float(deck_y(0, z)), z], n=[0, 1, -0.2], size=0.15))
    for s in (-1, 1):
        a.meta['decals'].append(dict(kind='roundel', at=[s * 0.52, float(pod_top(0.0)) + 0.016, 0.0], n=[s * 0.12, 1, 0], size=0.15))
    return (gx, gy + 0.005, gz), lifts


SPOKES = 10
SPOKE = 1.25  # paint, flagged for spin blur in src/vehicles/karts/louvre/hero.ts


def spin_travel(p):
    """Tangential travel, in metres, that smears each spoke edge into its neighbours at speed."""
    rear = p[:, 2] > 0
    Wd = lambda k: np.where(rear, REAR[k], FRONT[k])
    dy, dz = p[:, 1] - Wd('R'), p[:, 2] - Wd('z')
    r = np.hypot(dy, dz)
    step = 2 * np.pi / SPOKES
    # Spokes lie on multiples of `step` from +Z (local +X of the wheel).
    ang = np.arctan2(dy, dz)
    off = (ang + step / 2) % step - step / 2
    return np.sign(off) * np.minimum(0.1, np.maximum(0, r * step * 0.3 - np.abs(off) * r)) * (r > 0.03)


BASE_TYRE = K.tyre_fx


def tyre_fx(R, W, rim):
    base = BASE_TYRE(R, W, rim)

    def fx(t, s):
        base(t, s)
        r = np.hypot(t.lp[:, 0], t.lp[:, 1]); ang = np.arctan2(t.lp[:, 1], t.lp[:, 0]); v = t.lp[:, 2]
        n = round(2 * np.pi * R / 0.075)
        th = K.tread_height((ang / (2 * np.pi) + 0.5) * n * 0.075, v, W)
        on = smooth(R - 0.03, R - 0.012, r)
        ring = np.c_[np.cos(ang) * R, np.sin(ang) * R, v]
        fine = noise(ring * [1, 1, 6], 60, 2)
        scuff = smooth(0.35, 0.8, fine) * on
        worn = smooth(0.55, 0.9, np.abs(v) / (W / 2)) * smooth(R - 0.04, R - 0.015, r)
        dust = hexc('#7a7266')
        k = np.clip(0.35 * scuff + 0.3 * worn * (0.6 + 0.6 * noise(ring, 25, 2)) + 0.35 * on * (1 - th) * smooth(0.2, 0.7, noise(ring, 40, 2)), 0, 0.6)
        s.col = s.col * (1 - k[:, None]) + dust * k[:, None]
        s.rough += 0.1 * fine * on
        s.h += 0.0004 * scuff
        q = (r - rim) / (R - rim)
        s.h += 0.0015 * K.lettering('STRAITS GT', ang, q, R - rim, (R + rim) / 2) * (1 - on)
    return fx


def wheels(a):
    base = K.rim_parts

    def rims(R, W, rim, spokes=SPOKES, seg=48):
        p = base(R, W, rim, spokes, seg)
        # Slimmer spokes for a ten-spoke wheel.
        h = W / 2 * 0.86; face = h * 0.3
        p['wheel'] = lathe([(rim * 0.34, face - 0.05), (rim * 0.34, face - 0.012), (rim * 0.3, face), (rim * 0.16, face + 0.004), (0, face + 0.004)], 24)
        sp = []
        prof = A([(-1, -0.6), (-1, 0.2), (-0.6, 0.6), (0.6, 0.6), (1, 0.2), (1, -0.6)])
        t = np.linspace(0, 1, 5)
        for i in range(spokes):
            q = i / spokes * 2 * np.pi
            rr = mix(rim * 0.28, rim * 0.97, t)
            path = np.c_[rr * np.cos(q), rr * np.sin(q), mix(face - 0.012, h * 0.7, t ** 1.2)]
            sp.append(sweep(path, profile=prof, up=(0, 0, 1), scale=np.c_[rim * (0.1 - 0.035 * np.sin(t * np.pi)), np.full(5, 0.014)], caps=False))
        p['spoke'] = merge(*sp)
        p['paint2'] = p.pop('chrome')
        return p
    K.rim_parts, K.tyre_fx = rims, tyre_fx
    try:
        for tag, Wd, (l, r), inner in (('f', FRONT, ('FL', 'FR'), 0.27), ('r', REAR, ('RL', 'RR'), 0.37)):
            cs = [(r, (Wd['x'], Wd['R'], Wd['z'])), (l, (-Wd['x'], Wd['R'], Wd['z']))]
            n0 = len(a.parts)
            K.add_wheels(a, cs, Wd['R'], Wd['W'], Wd['R'] * 0.7, tag, spokes=SPOKES, seg=56)
            for p in a.parts[n0:]:
                p.keep = {'spoke': 1.6, 'satinchrome': 1.4, 'wheel': 1.4, 'dark': 1.5}.get(p.mat, p.keep)
            K.add_suspension(a, cs, inner, Wd['W'], spread=0.1, rear=tag == 'r')
    finally:
        K.rim_parts, K.tyre_fx = base, BASE_TYRE


def build(draft=False):
    mats = K.base_mats()
    gloss = lambda slot, **kw: Mat(**{**dict(slot=slot, kind=pl.PAINT, rough=0.26, coat=1.0, scan='paint', scale=0.5, var=0.03, rvar=0.04, fx=enamel), **kw})
    hide = lambda c, fx=leather_fx, **kw: Mat(c, rough=0.52, kind=pl.SOFT, scan='leather', scale=0.4, var=0.1, rvar=0.12, bump=0.0004, grime=0.05, fx=fx, **kw)
    mats.update({
        'paint': gloss(1), 'paint2': gloss(2), 'trim': gloss(3, rough=0.3),
        'deck': gloss(1, fx=body_fx, split=spine_d), 'flank': gloss(1, fx=body_fx, split=waist_d), 'belly': gloss(2, fx=body_fx),
        'pod': gloss(1, fx=pod_fx, split=lambda p: p[:, 1] - 0.165),
        'slat': gloss(2, rough=0.36, coat=0.7, fx=slat_fx, grime=0.3),
        'slat2': gloss(2, rough=0.42, coat=0.4, fx=lambda t, s: (slat_fx(t, s), s.col.__imul__(0.3)), grime=0.3),
        'coaming': hide('#c9b998', coaming_fx), 'pleat': hide('#bba784', pleat_fx(0.045)),
        'seatback': hide('#8f7556'),
        'liner': hide('#9c876a', pleat_fx(0.06)),
        'carpet': Mat('#4a4038', rough=0.95, kind=pl.SOFT, scan='fleece', scale=1.5, var=0.25, bump=0.0008, grime=0.2),
        'webbing': Mat('#6e3a2c', rough=0.85, kind=pl.SOFT, scan='webbing', scale=0.5, var=0.25, bump=0.0005, grime=0.1),
        'brass': Mat('#c2a066', rough=0.3, metal=1, scan='metal', scale=0.2, var=0.1, rvar=0.1, grime=0.2),
        'backing': Mat('#4d5a55', rough=0.7, grime=0.2, fx=lambda t, s: s.col.__imul__((0.25 + 0.75 * smooth(0.2, 0.8, (t.p[:, 1] / 0.028) % 1))[:, None])),
        'slot': Mat('#3a3431', rough=0.8, grime=0.2),
        'plenum': Mat('#1c1a19', rough=0.8, grime=0.2),
        'gloss': Mat('#1e1d1d', rough=0.3, coat=0.6, grime=0.2),
        'smoke': Mat('#3c4c4a', rough=0.08, metal=0.6, coat=1, grime=0),
        'plate': Mat('#bdb8aa', rough=0.45, grime=0.3),
        'dial': Mat('#d8d0bc', rough=0.3, coat=1, grime=0),
        'wheel': gloss(3, rough=0.34, coat=0.6, grime=0.7),
        'spoke': gloss(3, rough=0.34, coat=0.6, grime=0.7, kind=SPOKE, split=spin_travel),
        'caliper': gloss(1, rough=0.38, coat=0.5), 'spring': gloss(2, rough=0.35, coat=0.5),
        'head': Mat('#c8c8c4', rough=0.06, metal=1.0, coat=1, kind=pl.HEAD, grime=0, fx=bowl_fx),
        'tail': Mat('#5a0806', rough=0.06, coat=1, kind=pl.TAIL, grime=0, fx=tail_fx),
        'outlet': Mat('#bdb9b2', rough=0.24, metal=0.85, scan='metal', scale=0.2, var=0.06, rvar=0.08, fx=outlet_fx, grime=0.1),
    })
    a = Asset('louvre', mats, 1024 if draft else 2048)
    half = a.res // 2
    a.groups = {'shell': dict(extrude=0.006, reach=0.02, sees=('body',), ao_res=half),
                'nacelle': dict(extrude=0.004, reach=0.012, sees=('body',), ao_res=half),
                'body': dict(extrude=0.003, reach=0.01, sees=('shell', 'nacelle'), ao_res=half),
                'lamp': dict(extrude=0.003, reach=0.01, ao_res=half, ground=False),
                'fill': dict(extrude=0.004, reach=0.012, sees=('shell', 'body'), ao_res=half)}
    pr, cz = hull(a)
    cockpit(a, cz); seat(a); steering(a); pods(a); hoop(a)
    head = nose(a, pr)
    tl, ex = tail(a)
    mount, lifts = fittings(a, pr)
    a.add('under', box(0.56, 0.03, 1.3, 0.012).move(0, 0.115, 0.0), density=0.25, minlod=2)
    wheels(a)
    both = lambda p: [[-float(p[0]), float(p[1]), float(p[2])], [float(v) for v in p]]
    a.meta.update(
        wheels=dict(radius=FRONT['R'], rearRadius=REAR['R'], width=FRONT['W'], rearWidth=REAR['W'], track=FRONT['x'], rearTrack=REAR['x'], maxSteer=0.3),
        anchors=dict(headlights=both(head), taillights=both(tl), exhausts=both(ex), liftPoints=both(lifts[0]) + both(lifts[1])),
        gliderMount=[float(v) for v in mount])
    return a


def post(T, S, mid, names):
    # A thin, even film of road dust that fades upward, a little heavier behind each wheel.
    p = T.p
    fine = noise(p * [1, 1.5, 0.5], 45, 2)
    low = 1 - smooth(0.1, 0.32, p[:, 1] + 0.015 * fine)
    thrown = np.zeros(len(p))
    for Wd in (FRONT, REAR):
        dz = p[:, 2] - Wd['z']
        d = np.hypot(np.abs(p[:, 0]) - Wd['x'], (p[:, 1] - Wd['R']) * 0.8)
        thrown = np.maximum(thrown, (1 - smooth(0.1, 0.4, d)) * smooth(0.0, 0.3, dz) * (1 - smooth(0.3, 0.7, dz)))
    g = np.clip((0.5 * low + 0.25 * thrown) * (1 + 0.25 * fine), 0, 0.6) * S.grime
    tinted = S.tint > 0
    S.tint = np.where(tinted, S.tint * (1 - g), 0)
    S.col = np.where(tinted[:, None], S.col, S.col * (1 - g[:, None] * 0.5) + hexc('#6e665c') * g[:, None] * 0.5)
    S.rough = S.rough + (0.8 - S.rough) * g
    S.coat *= 1 - g


def extra_bakes(a):
    m = K.footprint(a)
    # Steepen the channel that shapes the sun shadow, for a crisper outer edge.
    img = np.asarray(Image.open(io.BytesIO(base64.b64decode(m['shadow']))), float) / 255
    occ = 1 - img[..., 0]
    img = img.copy(); img[..., 0] = 1 - np.clip(0.45 + (occ - 0.45) * 1.8, 0, 1)
    b = io.BytesIO(); Image.fromarray((img * 255).astype(np.uint8)).save(b, 'PNG')
    m['shadow'] = base64.b64encode(b.getvalue()).decode()
    return m
RIVAL_RES = 512


def export(a, maps, out):
    name = 'louvre-kart'
    K.export_kart(a, maps, out, (60000, 29000, 5800, 1450), name=name, rival=20000)
    # Rivals read their own small copy of the atlas; see src/vehicles/karts/louvre/hero.ts.
    path = os.path.join(out, name + '.bin')
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[4:8])[0]
    head, blob = json.loads(raw[8:8 + n]), bytearray(raw[8 + n:])
    c = np.concatenate
    spans = []
    for img in (c([maps['col'], maps['tint']], -1), c([maps['nrm'], maps['rough'], maps['ao']], -1)):
        b = pl.webp(img, 86, 70, RIVAL_RES)
        blob.extend(b'\0' * (-len(blob) % 4))
        spans.append([len(blob), len(b)]); blob.extend(b)
    head['rivalTex'] = spans
    js = json.dumps(head, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    open(path, 'wb').write(raw[:4] + struct.pack('<I', len(js)) + js + bytes(blob))
    pl.log('rival textures', [s[1] // 1024 for s in spans], 'KB; total', os.path.getsize(path) // 1024)
