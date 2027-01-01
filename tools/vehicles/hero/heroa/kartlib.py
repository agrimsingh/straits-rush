"""Reusable kart components, materials and export. Components are modelled along +Z (outward)."""
import base64, io, os
import numpy as np
from PIL import Image
from scipy import ndimage
from geo import *
import pipeline as pl
from pipeline import Mat, Scan, noise, hexc, place, PLAIN, PAINT, TYRE, HEAD, TAIL, BOOST, SOFT, CHROME


# ---------------------------------------------------------------- material effects
def paint_fx(t, s):
    # Faint orange peel and broad polish variation.
    s.rough += 0.1 * noise(t.p, 6, 2) + 0.04 * noise(t.p, 25, 2)
    s.coat *= 0.92 + 0.08 * noise(t.p, 9, 2)


def seam(s, d, w=0.0018):
    """Panel gap at signed distance d."""
    g = 1 - smooth(w * 0.5, w * 1.6, np.abs(d))
    lip = 1 - smooth(0, w * 5, np.abs(d))
    s.col *= (1 - 0.85 * g)[:, None]
    s.ao *= 1 - 0.5 * g - 0.12 * lip
    s.coat *= 1 - g
    s.h -= 0.0012 * lip


def sd_box(q, c, h, r):
    d = np.abs(q - c) - (A(h) - r)
    return np.linalg.norm(np.maximum(d, 0), axis=1) + np.minimum(d.max(1), 0) - r


def pleats(pitch, axis=0):
    def fx(t, s):
        u = t.aux[:, axis] / pitch
        f = np.abs(u - np.round(u)) * pitch
        s.h += 0.0025 * smooth(0, pitch * 0.35, f)
        s.col *= (0.6 + 0.4 * smooth(0, 0.006, f))[:, None]
        stitch = (np.abs(f - 0.006) < 0.0009) & ((t.aux[:, 1 - axis] * 160) % 1 < 0.6)
        s.col[stitch] = s.col[stitch] * 1.8 + 0.03
    return fx


def tread_height(u, v, width):
    """Tread relief 0..1. u around the tyre in metres, v across in metres from centre."""
    a = np.abs(v) / (width / 2)
    groove = np.zeros_like(u)
    for c in (0.22, 0.55):
        groove = np.maximum(groove, 1 - smooth(0.025, 0.045, np.abs(a - c)))
    pitch = 0.075
    ph = (u + 0.05 * a * np.sign(v) + 0.02 * (v > 0)) / pitch
    lat = np.abs(ph - np.round(ph)) * pitch
    groove = np.maximum(groove, (1 - smooth(0.002, 0.0045, lat)) * smooth(0.5, 0.58, a))
    ph2 = (u - 0.03 * a) / (pitch / 2)
    sipe = np.abs(ph2 - np.round(ph2)) * pitch / 2
    groove = np.maximum(groove, 0.6 * (1 - smooth(0.0008, 0.002, sipe)) * ((a > 0.25) & (a < 0.52)))
    return 1 - groove


_TEXT = {}


def lettering(text, ang, q, height, radius, repeats=3):
    """Mask of a word repeated around a sidewall."""
    if text not in _TEXT:
        from PIL import ImageDraw, ImageFont
        font = ImageFont.load_default(64)
        w = int(font.getlength(text)) + 8
        im = Image.new('L', (w, 80)); ImageDraw.Draw(im).text((4, 4), text, fill=255, font=font)
        im = im.crop(im.getbbox())
        _TEXT[text] = np.asarray(im, np.float32) / 255
    T = _TEXT[text]
    h = height * 0.3
    w = h * T.shape[1] / T.shape[0]
    u = -(((ang / (2 * np.pi) * repeats) % 1) - 0.5) * 2 * np.pi * radius / repeats / w + 0.5
    v = 0.5 - (q - 0.5) * height / h
    return ndimage.map_coordinates(T, [v * T.shape[0], u * T.shape[1]], order=1, cval=0)


def tyre_fx(R, W, rim):
    def fx(t, s):
        r = np.hypot(t.lp[:, 0], t.lp[:, 1])
        ang = np.arctan2(t.lp[:, 1], t.lp[:, 0])
        circ = 2 * np.pi * R
        n = round(circ / 0.075)
        u = (ang / (2 * np.pi) + 0.5) * n * 0.075
        v = t.lp[:, 2]
        on = smooth(R - 0.03, R - 0.012, r)
        th = tread_height(u, v, W)
        ring = np.c_[np.cos(ang), np.sin(ang), v * 3] * 1.0
        wear = noise(ring, 2.5, 3)
        scuff = smooth(0.45, 0.8, noise(ring * [1, 1, 4], 9, 2))
        # Dust gathers at groove edges and on the shoulders.
        edge = 4 * th * (1 - th)
        shoulder = smooth(0.6, 0.95, np.abs(v) / (W / 2))
        patch = smooth(0.0, 0.7, noise(ring * [1.5, 1.5, 2], 4, 3))
        dust = on * np.clip(0.15 + 0.4 * edge + 0.4 * shoulder * (0.6 + wear) + 0.4 * scuff + 0.35 * patch, 0, 1) + (1 - on) * (0.1 + 0.3 * patch)
        s.col *= (1 + 0.3 * wear)[:, None]
        s.col = s.col * (1 - dust[:, None] * 0.6) + dust[:, None] * 0.6 * hexc('#6a645c')
        s.col *= (1 - on * (1 - th) * 0.6)[:, None]
        s.ao *= 1 - on * (1 - th) * 0.5
        s.h -= on * (1 - th) * 0.002
        s.rough += 0.12 * wear + 0.1 * patch - 0.14 * on * (1 - shoulder) * th
        s.h += 0.0004 * scuff
        # Sidewall: moulded rings and blocks of lettering.
        side = 1 - on
        q = (r - rim) / (R - rim)
        rings = np.exp(-((q - 0.18) / 0.02) ** 2) + np.exp(-((q - 0.78) / 0.02) ** 2)
        letters = lettering('STRAITS GT', ang, q, (r - rim) * 0 + (R - rim), (R + rim) / 2) * side
        s.h += side * (0.0008 * rings + 0.0015 * letters)
        s.col = s.col * (1 - 0.7 * letters[:, None]) + 0.7 * letters[:, None] * 0.2
    return fx


def lens_fx(core=(0.0, 0.0), R=0.04, ribs=0.006):
    def fx(t, s):
        x, y = t.lp[:, 0] - core[0], t.lp[:, 1] - core[1]
        d = np.hypot(x, y) / R
        rib = np.sin(x / ribs * 2 * np.pi)
        ring = np.sin(d * 28)
        s.h += 0.0004 * rib + 0.0003 * ring
        # Green carries the emission mask; the shader supplies the red.
        e = np.clip(np.exp(-(d / 0.5) ** 2) + 0.4 * (1 - smooth(0.6, 1.5, d)), 0, 1) * (0.85 + 0.15 * rib)
        s.col = np.c_[0.75 + 0.25 * (0.5 + 0.5 * ring), e, e * 0]
    return fx


def head_fx(R):
    """Fluted glass over a faceted reflector: dark gaps between bright facets around a central bulb."""
    def fx(t, s):
        x, y = t.lp[:, 0] / R, t.lp[:, 1] / R
        d = np.hypot(x, y); ang = np.arctan2(y, x)
        flute = np.sin(x * 9 * np.pi)
        facet = 0.5 + 0.5 * np.cos(ang * 8)
        ring = np.exp(-((d - 0.62) / 0.1) ** 2)
        # Sky in the lower half of the bowl, ground in the upper.
        bowl = 0.25 + 0.55 * smooth(0.5, -0.6, y)
        bulb = 1 - smooth(0.16, 0.24, d)
        shade = np.clip(bowl * (0.7 + 0.4 * facet) + 0.5 * ring, 0.05, 1) * (1 - 0.6 * smooth(0.85, 1.0, d))
        shade = mix(shade, 1.0, bulb) * (0.92 + 0.08 * flute)
        s.h += 0.00025 * flute
        e = np.clip(bulb + 0.45 * (1 - d) * (0.6 + 0.4 * facet) + 0.3 * ring, 0.05, 1)
        s.col = np.c_[shade, e, e * 0]
    return fx


def exhaust_fx(t, s):
    # aux z runs 0 at the lip to 1 inboard; straw and bronze heat tint, soot at the lip.
    z = t.lp[:, 2]
    k = smooth(-0.09, -0.01, z)
    tint = np.array([1.0, 0.82, 0.6])
    s.col *= 1 - (0.55 * np.sin(k * np.pi))[:, None] * (1 - tint)
    soot = smooth(-0.012, 0.004, z + 0.006 * noise(t.p, 80))
    s.col *= (1 - 0.6 * soot)[:, None]
    s.rough += 0.25 * soot


def grille_fx(t, s):
    x, y = t.lp[:, 0] / 0.012, t.lp[:, 1] / 0.012
    g = np.maximum(np.abs((x + y) % 1 - 0.5), np.abs((x - y) % 1 - 0.5))
    wire = smooth(0.36, 0.42, g)
    s.col = s.col * (0.3 + 2.5 * wire)[:, None]
    s.h += 0.0015 * wire
    s.ao *= 0.4 + 0.6 * wire


def brushed_fx(t, s):
    s.rough += 0.08 * noise(t.lp * [0.1, 8, 8], 20, 2)


def rotor_fx(t, s):
    r = np.hypot(t.lp[:, 0], t.lp[:, 1]); a = np.arctan2(t.lp[:, 1], t.lp[:, 0])
    s.col *= (0.9 + 0.1 * np.sin(r * 2500))[:, None]
    hole = (np.abs(((a / (2 * np.pi) * 18 + r * 30) % 1) - 0.5) < 0.12) & (np.abs(((r / 0.014) % 1) - 0.5) < 0.22)
    s.col[hole] *= 0.15; s.h[hole] -= 0.001


def base_mats():
    return {
        'paint': Mat(slot=1, kind=PAINT, rough=0.32, coat=1.0, scan='paint', scale=0.5, var=0.04, rvar=0.08, fx=paint_fx),
        'paint2': Mat(slot=2, kind=PAINT, rough=0.32, coat=1.0, scan='paint', scale=0.5, var=0.04, rvar=0.08, fx=paint_fx),
        'chrome': Mat('#e4e4e2', rough=0.07, metal=1, kind=CHROME, scan='metal', scale=0.4, var=0.03, rvar=0.03, grime=0.15),
        'satinchrome': Mat('#c4c4c2', rough=0.24, metal=1, kind=CHROME, scan='metal', scale=0.4, var=0.05, rvar=0.08, grime=0.3),
        'alu': Mat('#b4b6b8', rough=0.34, metal=1, scan='metal', scale=0.4, var=0.08, rvar=0.1, fx=brushed_fx),
        'wheel': Mat('#b9babb', rough=0.32, metal=0.55, scan='metal', scale=0.3, var=0.08, rvar=0.1, grime=0.6),
        'steel': Mat('#8d9094', rough=0.38, metal=0.9, scan='metal', scale=0.4, var=0.12, rvar=0.12, wear=0.3),
        'link': Mat('#a9acb0', rough=0.36, metal=0.6, scan='metal', scale=0.3, var=0.1, rvar=0.1, grime=0.4),
        'cast': Mat('#7c7e80', rough=0.5, metal=0.7, scan='rubber', scale=0.15, var=0.15, rvar=0.1, bump=0.0004),
        'dark': Mat('#2c2d2f', rough=0.6, scan='rubber', scale=0.3, var=0.2, rvar=0.1),
        'rubber': Mat('#262626', rough=0.75, kind=SOFT, scan='rubber', scale=0.2, var=0.15, rvar=0.1, bump=0.0003),
        'under': Mat('#2a2a2a', rough=0.8, scan='rubber', scale=0.5, var=0.3, grime=1.0),
        'caliper': Mat('#a8321f', rough=0.4, coat=0.4, scan='paint', scale=0.2, var=0.1, wear=0.3),
        'spring': Mat('#b08a2e', rough=0.35, coat=0.5, scan='paint', scale=0.2, var=0.1),
        'rotor': Mat('#8a8a88', rough=0.4, metal=1, fx=rotor_fx),
        'exhaust': Mat('#b9b6b0', rough=0.25, metal=1, scan='metal', scale=0.2, var=0.08, rvar=0.1, fx=exhaust_fx, grime=0.2),
        'soot': Mat('#151312', rough=0.9, kind=BOOST, grime=0),
        'grille': Mat('#3a3b3c', rough=0.5, metal=0.5, fx=grille_fx),
        'leather': Mat('#6b4129', rough=0.5, kind=SOFT, scan='leather', scale=0.6, var=0.15, rvar=0.12, bump=0.0005, grime=0.1),
        'leather2': Mat('#4a2d1e', rough=0.55, kind=SOFT, scan='leather', scale=0.6, var=0.15, rvar=0.12, bump=0.0005, grime=0.1),
        'carpet': Mat('#33302d', rough=0.95, kind=SOFT, scan='fleece', scale=1.5, var=0.25, bump=0.0008, grime=0.2),
        'webbing': Mat('#3b3a38', rough=0.85, kind=SOFT, scan='webbing', scale=0.5, var=0.25, bump=0.0005, grime=0.1),
        'wood': Mat('#6a3a1e', rough=0.3, coat=0.8, grime=0, fx=lambda t, s: s.col.__imul__((1 + 0.3 * noise(t.lp * [0.1, 3, 3], 30, 3))[:, None])),
        'amber': Mat('#b5651a', rough=0.15, coat=1, grime=0),
        'plate': Mat('#d9d6cc', rough=0.4, grime=0.3),
        'gauge': Mat('#151515', rough=0.2, coat=1, grime=0),
    }


def road_film(T, S, mid, names, wheels, amount=1.0):
    """Dust and road film low on the body, behind each wheel and in recesses."""
    p = T.p
    sc = Scan.get('paint').tri(p, T.n, 0.6)[:, 0]
    n = noise(p * [1, 0.5, 0.6], 7, 3)
    low = 1 - smooth(0.12, 0.36, p[:, 1] + 0.05 * n)
    thrown = np.zeros(len(p))
    for (x, y, z), r in wheels:
        dz = p[:, 2] - z
        d = np.hypot(p[:, 0] - x, (p[:, 1] - y) * 0.8)
        thrown = np.maximum(thrown, (1 - smooth(0.15, 0.4, d)) * smooth(-0.1, 0.25, dz) * (1 - smooth(0.3, 0.6, dz)))
    cav = (1 - smooth(0.3, 0.7, T.ao)) * (1 - smooth(0.3, 0.45, p[:, 1]))
    g = np.clip((0.45 * low + 0.4 * thrown + 0.3 * cav) * (0.7 + 0.6 * n + 0.5 * sc), 0, 0.7) * S.grime * amount
    dust = hexc('#6e665c')
    tinted = S.tint > 0
    S.tint = np.where(tinted, S.tint * (1 - g), 0)
    S.col = np.where(tinted[:, None], S.col, S.col * (1 - g[:, None] * 0.6) + dust * g[:, None] * 0.6)
    S.rough = S.rough + (0.85 - S.rough) * g
    S.coat *= 1 - g


# ---------------------------------------------------------------- components
def tyre(R, W, rim, seg=64, k=1.0):
    """Tyre about +Z. Returns (low, high) with modelled grooves on the high mesh."""
    h = W / 2
    side = R - rim
    prof = A([(rim, -h * 0.86), (rim + side * 0.25, -h * 0.98), (rim + side * 0.55, -h * 1.02), (R - side * 0.2, -h * 0.97),
              (R - 0.004, -h * 0.86), (R, -h * 0.6), (R + 0.002, 0), (R, h * 0.6), (R - 0.004, h * 0.86),
              (R - side * 0.2, h * 0.97), (rim + side * 0.55, h * 1.02), (rim + side * 0.25, h * 0.98), (rim, h * 0.86)])
    low = lathe(spline(prof, int(15 * k) + 4), seg).smooth_normals()
    hp = spline(prof, 90)
    high = lathe(hp, 480)
    r = np.hypot(high.v[:, 0], high.v[:, 1]); ang = np.arctan2(high.v[:, 1], high.v[:, 0])
    n = round(2 * np.pi * R / 0.075)
    u = (ang / (2 * np.pi) + 0.5) * n * 0.075
    d = (1 - tread_height(u, high.v[:, 2], W)) * 0.006 * smooth(R - 0.03, R - 0.012, r)
    high.v[:, :2] *= ((r - d) / r)[:, None]
    return low, high.smooth_normals()


def rim_parts(R, W, rim, spokes=8, seg=48):
    """Classic alloy wheel about +Z, outer face toward +Z. Returns {material: mesh}."""
    h = W / 2 * 0.86
    face = h * 0.3
    barrel = lathe([(rim * 0.97, -h), (rim * 0.93, -h * 0.8), (rim * 0.93, h * 0.7), (rim * 0.97, h)], seg)
    barrel = barrel.facing(-np.c_[barrel.v[:, :2], np.zeros(len(barrel.v))])
    lip = lathe([(rim * 0.95, h * 0.75), (rim * 0.96, h * 0.95), (rim * 1.0, h * 1.04), (rim * 1.05, h * 1.02), (rim * 1.06, h * 0.95)], seg)
    hub = lathe([(rim * 0.36, face - 0.05), (rim * 0.36, face - 0.012), (rim * 0.32, face), (rim * 0.16, face + 0.004), (0, face + 0.004)], 24)
    sp = []
    for i in range(spokes):
        a = i / spokes * 2 * np.pi
        t = np.linspace(0, 1, 6)
        rr = mix(rim * 0.3, rim * 0.97, t)
        path = np.c_[rr * np.cos(a), rr * np.sin(a), mix(face - 0.012, h * 0.7, t ** 1.2)]
        wd = rim * (0.17 - 0.07 * np.sin(t * np.pi) - 0.03 * t)
        prof = A([(-1, -0.6), (-1, 0.2), (-0.6, 0.6), (0.6, 0.6), (1, 0.2), (1, -0.6)])
        sp.append(sweep(path, profile=prof, up=(0, 0, 1), scale=np.c_[wd, np.full(6, 0.016)], caps=False))
    nuts = merge(*[bolt(0.008, 0.01).move(rim * 0.24 * np.cos(a), rim * 0.24 * np.sin(a), face) for a in np.linspace(0, 2 * np.pi, 4, endpoint=False) + 0.4])
    capm = lathe([(rim * 0.15, face), (rim * 0.14, face + 0.012), (rim * 0.08, face + 0.018), (0, face + 0.019)], 16)
    rz = face - 0.05
    rotor = lathe([(rim * 0.3, rz - 0.01), (rim * 0.78, rz - 0.01), (rim * 0.78, rz + 0.005), (rim * 0.3, rz + 0.005), (rim * 0.3, rz - 0.01)], 32)
    back = lathe([(rim * 0.95, -h * 0.6), (0, -h * 0.6)], 20).facing((0, 0, 1))
    return dict(wheel=merge(hub, *sp), satinchrome=lip, cast=barrel, steel=nuts, chrome=capm, rotor=rotor, dark=back)


def wheel_instances(corners):
    """corners: [(name, centre)]. Local +Z faces outward on both sides."""
    out = []
    for name, c in corners:
        s = np.sign(c[0])
        out.append((place(s=(s, 1, 1)) @ place(rot((0, 1, 0), np.pi / 2), (abs(c[0]), c[1], c[2])), name))
    return out


def add_wheels(asset, corners, R, W, rim, tag, spokes=8, seg=64):
    asset.mats['tyre_' + tag] = Mat('#3a3835', rough=0.78, kind=TYRE, scan='rubber', scale=0.25, var=0.12, rvar=0.08, bump=0.0003, grime=0.15, fx=tyre_fx(R, W, rim))
    g = 'wheel_' + tag
    asset.groups[g] = dict(extrude=0.008, reach=0.03, ground=False, ao_res=asset.res // 2)
    inst = wheel_instances([('wheel' + n, c) for n, c in corners])
    hub = wheel_instances([('hub' + n, c) for n, c in corners])
    low, high = tyre(R, W, rim, seg)
    asset.add('tyre_' + tag, low, high=high, inst=inst, group=g, density=1.4, keep=1.3)
    for m, mesh in rim_parts(R, W, rim, spokes).items():
        asset.add(m, mesh, inst=inst, group=g, density=0.8, minlod=1 if m in ('steel', 'rotor') else 9, keep=0.8)
    cal = box(0.05, 0.11, 0.05, 0.012).move(0, rim * 0.68, W / 2 * 0.86 * 0.3 - 0.05).xform(rot((0, 0, 1), 0.9))
    asset.add('caliper', cal, inst=hub, group=g, minlod=2)
    up = merge(box(0.06, rim * 1.25, 0.035, 0.01).move(0, 0, -W / 2 + 0.01), cyl(0.045, 0.06, 14).move(0, 0, -W / 2 + 0.03))
    asset.add('cast', up, inst=hub, group=g, minlod=2)


def add_suspension(asset, side_corners, inner, W, spread=0.11, rear=False):
    """Double wishbones and a coilover for one axle. `side_corners` = [(R name, c), (L name, c)]."""
    (nr, c), (nl, _) = side_corners
    x, y, z = c
    xo, xi = x - W / 2 - 0.005, inner
    inst = [(place(), 'hub' + nr), (place(s=(-1, 1, 1)), 'hub' + nl)]
    kw = dict(inst=inst, blend=(xi, xo), density=0.7)
    arms = []
    for dy, r in ((-0.085, 0.014), (0.08, 0.012)):
        for k in (-1, 1):
            arms.append(rod((xi - 0.03, y + dy + 0.01, z + k * spread), (xo, y + dy, z), r, 8))
    arms.append(rod((xi - 0.03, y + 0.01, z + (0.1 if rear else 0.09)), (xo, y + 0.01, z + 0.07), 0.009, 6))
    if rear:
        arms.append(rod((xi - 0.03, y, z), (xo + 0.02, y, z), 0.018, 10))
    asset.add('link', merge(*arms), minlod=2, **kw)
    joints = merge(*[ellipsoid(0.02, 0.018, 0.02, 8, 6).move(xo, y + dy, z) for dy in (-0.085, 0.08)])
    asset.add('cast', joints, minlod=1, **kw)
    if rear:
        boot = lathe([(0.02 + 0.012 * (i % 2) + 0.004, i * 0.01) for i in range(8)], 12).aim((xo - 0.08, y, z), (1, 0, 0))
        asset.add('rubber', boot, minlod=1, **kw)
    a, b = A((xo - 0.03, y - 0.07, z + (0.06 if rear else -0.05))), A((xi + 0.005, y + 0.15, z + (0.07 if rear else -0.06)))
    L = np.linalg.norm(b - a); d = (b - a) / L
    asset.add('spring', helix(a + d * L * 0.25, a + d * L * 0.85, 0.026, 0.0055, 6, 10, 5), minlod=1, keep=1.5, **kw)
    asset.add('dark', merge(rod(a, a + d * L * 0.55, 0.016, 10, True), *[cyl(0.033, 0.008, 12).aim(a + d * L * f, d) for f in (0.24, 0.86)]), minlod=2, **kw)
    asset.add('chrome', rod(a + d * L * 0.5, b, 0.008, 8), minlod=1, **kw)
    hose = spline([(xi, y + 0.11, z + spread), (mix(xi, xo, 0.5), y + 0.115, z + spread * 0.6), (xo, y + 0.05, z + 0.04)], 8)
    asset.add('rubber', sweep(hose, 0.005, 5, caps=False), minlod=1, **kw)


def round_lamp(asset, at, d, R, tag='head', depth=0.08, body='chrome'):
    """Classic round headlamp: faired housing, bezel and domed lens over a reflector. Mirrored to the left."""
    asset.mats[tag] = Mat('#c8c8c4', rough=0.08, metal=0.85, coat=1, kind=HEAD, grime=0, fx=head_fx(R))
    t = np.linspace(0, 1, 12)
    # The housing flares back into the wing.
    bowl = lathe(np.c_[R * (1.1 + 0.5 * (1 - t) ** 1.3), -depth * (1 - t) - 0.004], 32).smooth_normals()
    bez = lathe([(R * 1.1, -0.012), (R * 1.15, 0), (R * 1.12, 0.012), (R * 1.02, 0.016), (R * 0.96, 0.006)], 36)
    q = np.linspace(0, 1, 7)
    lens = lathe(np.c_[R * np.cos(q * np.pi / 2), 0.004 + R * 0.16 * np.sin(q * np.pi / 2)], 32)
    X = place(frame(d), at)
    inst = [(X, 'chassis'), (place(s=(-1, 1, 1)) @ X, 'chassis')]
    asset.add(body, bowl, inst=inst, density=0.8, keep=1.5)
    asset.add('chrome', bez, inst=inst, density=0.8, keep=1.5)
    asset.add(tag, lens, inst=inst, density=3.0, keep=1.5)


def filler_cap(asset, at, R=0.04):
    """Round flip-top filler cap on a dark gasket, mirrored to the left."""
    X = place(frame((0, 1, 0), (0, 0, -1)), at)
    inst = [(X, 'chassis'), (place(s=(-1, 1, 1)) @ X, 'chassis')]
    kw = dict(inst=inst, minlod=2, keep=3.0)
    asset.add('rubber', lathe([(R * 1.2, -0.03), (R * 1.2, 0.008), (R * 1.1, 0.011), (R, 0.011)], 28), **kw)
    asset.add('chrome', lathe([(R * 1.08, 0.006), (R * 1.08, 0.016), (R, 0.02), (R * 0.85, 0.02), (R * 0.8, 0.028), (R * 0.5, 0.034), (0, 0.036)], 28), **kw)
    asset.add('chrome', box(R * 1.2, 0.01, 0.008, 0.003).move(0, 0, 0.036), inst=inst, minlod=1, keep=3.0)


def tail_lamp(asset, at, d, w, h, tag='tail', up=(0, 1, 0)):
    """Pill tail lamp in a broad satin bezel with a gasket. Mirrored to the left."""
    R = min(w, h) / 2
    asset.mats[tag] = Mat('#5a0806', rough=0.12, coat=1, kind=TAIL, grime=0, fx=lens_fx(R=R))
    o = superellipse(32, w / 2, h / 2, 3.0)
    X = place(frame(d, up), at)
    inst = [(X, 'chassis'), (place(s=(-1, 1, 1)) @ X, 'chassis')]

    def ring(levels):
        return grid(np.array([np.c_[o * k, np.full(len(o), z)] for k, z in levels]), wrap_v=True)
    gasket = ring([(1.3, -0.06), (1.3, 0.004), (1.15, 0.008)])
    bez = ring([(1.24, 0.0), (1.24, 0.012), (1.16, 0.02), (1.04, 0.02), (0.98, 0.012)])
    lens = ring([(1.0, 0.01), (0.9, 0.02), (0.6, 0.026), (0.25, 0.028), (0.0, 0.028)])
    fix = lambda m: m.facing(m.v - [0, 0, -0.05])
    asset.add('rubber', fix(gasket), inst=inst, density=0.6, minlod=2)
    asset.add('satinchrome', fix(bez), inst=inst)
    asset.add(tag, fix(lens), inst=inst, density=3.0)


def exhaust(asset, at, d, R=0.034, L=0.14):
    X = place(frame(d), at)
    inst = [(X, 'chassis'), (place(s=(-1, 1, 1)) @ X, 'chassis')]
    outer = lathe([(R * 0.8, -L - 0.1), (R * 0.8, -L), (R, -L + 0.03), (R, -0.004), (R * 0.97, 0.002), (R * 0.9, 0.003), (R * 0.86, -0.002)], 28)
    inner = lathe([(R * 0.86, -0.002), (R * 0.84, -0.08), (0, -0.09)], 20)
    asset.add('exhaust', outer, inst=inst, density=1.5)
    asset.add('soot', inner, inst=inst, density=0.5)


def steering(asset, centre=(0, 0.62, -0.25), axis=(0, 0.5, 0.8660254), R=0.17):
    X = place(frame(axis), centre)
    put = lambda m: m.xform(X[:3, :3], X[:3, 3])
    asset.add('wood', put(torus(R, 0.015, 48, 10)), bone='steer', keep=1.2)
    sp = []
    for a in (0, np.pi, -np.pi / 2):
        for o in (-0.012, 0.012):
            c, s_ = np.cos(a), np.sin(a)
            sp.append(rod((c * 0.03 - s_ * o, s_ * 0.03 + c * o, -0.03), (c * R - s_ * o * 0.6, s_ * R + c * o * 0.6, 0), 0.006, 6))
    asset.add('alu', put(merge(*sp)), bone='steer', minlod=2)
    asset.add('dark', put(lathe([(0.03, -0.06), (0.045, -0.035), (0.042, -0.015), (0, -0.01)], 20)), bone='steer')
    asset.add('chrome', put(lathe([(0.022, -0.013), (0.02, -0.006), (0, -0.004)], 16)), bone='steer', minlod=1)
    c, ax = A(centre), A(axis)
    asset.add('dark', rod(c - ax * 0.05, c - ax * 0.36, 0.018, 10), minlod=2)


# ---------------------------------------------------------------- export
def kart_surf(p, M):
    return [M.slot / 4, M.metal, M.coat, M.kind / 8]


def footprint(asset, half=(1.6, 1.8)):
    import bl
    ms = [pl.apply(p.mesh, X) for p in asset.parts for X, _ in (p.inst or [(np.eye(4), 0)])]
    M = merge(*ms)
    near = bl.ground_ao(M, half, 128, 64, 0.35)
    far = bl.ground_ao(M, half, 128, 64, 1.4)
    # Near and far occlusion; the near channel also shapes the soft sun shadow.
    img = np.stack([ndimage.gaussian_filter(near, 0.8), ndimage.gaussian_filter(far, 1.5), np.zeros_like(near)], -1)
    b = io.BytesIO(); Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(b, 'PNG')
    return dict(shadow=base64.b64encode(b.getvalue()).decode(), shadowHalf=list(half))


def export_kart(asset, maps, out, budgets=(80000, 34000, 7000, 1800), name=None, rival=None):
    lods = []
    # Stored order: medium, lod1, lod2, ultra and an optional lighter LOD 0 for rivals.
    for level, target in ((1, budgets[1]), (2, budgets[2]), (3, budgets[3]), (0, budgets[0])) + (((1, rival),) if rival else ()):
        lods.append(pl.assemble(asset, pl.lod_faces(asset, level, target), kart_surf))
    c = np.concatenate
    res = asset.res
    # Two samplers only: the scene's lighting fills the rest.
    tex = [pl.webp(c([maps['col'], maps['tint']], -1), 86, 60),
           pl.webp(c([maps['nrm'], maps['rough'], maps['ao']], -1), 84, 60)]
    head = dict(id=asset.id, kind='kart', bones=asset.bones, res=res, **asset.meta)
    return pl.write(os.path.join(out, f"{name or asset.id + '-kart'}.bin"), b'HRA1', head, lods, tex)
