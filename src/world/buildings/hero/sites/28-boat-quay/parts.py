"""Shared parts for 26-28 Boat Quay."""
import math
import numpy as np
from shapely import constrained_delaunay_triangles
from shapely.geometry import Polygon, box as sbox
from shapely.ops import unary_union
from kit import Tex, Surf, Mesh, arch, unit, rgb, blur, fbm, noise, depth_map, height_ao, lamp_map
import tex as X
from solve import hexof

# Albedo calibrated from the solved photos (see measure.json in the inputs).
COL = dict(wall='#d8ccb4', wall27='#d8ccb2', side='#c6bba4', blue='#2c4f8c', navy='#1f3470', dark='#23272b', roof='#a35a40',
           eave='#26383a', teal='#1f4a4c', wood='#b07a45', white='#d9d8d2', black='#1d1d1f', gold='#c9a55a', red='#8e2a24', floor='#8a4a38')


class Lib:
    def __init__(self): self.T = []; self.S = {}; self.cache = {}
    def t(self, t): self.T.append(t); return t
    def flat(self, col, rough=.6, **k):
        """Plain painted surface."""
        key = (col, rough, tuple(sorted(k.items())))
        if key not in self.cache:
            tk = ('sw', rough)
            if tk not in self.cache: self.cache[tk] = self.t(X.swatch('#e6e6e6', rough, .05))
            c = X.C(col) / X.C('#e6e6e6')
            self.cache[key] = Surf(self.cache[tk], 'tile', tint=hexof(np.minimum(c, 1)), **k)
        return self.cache[key]
    def glow(self, col, k=3., day=.3, **o):
        key = ('g', col, k, day)
        if key not in self.cache:
            if 'gt' not in self.cache: self.cache['gt'] = self.t(Tex(.2, .2, 80, '#ffffff', .4, b=1.))
            self.cache[key] = Surf(self.cache['gt'], 'tile', tint=col, emit=k, day=day, ghost=True, **o)
        return self.cache[key]


def cornice(m, x0, x1, top, h=.5, out=.22, s=None, dent=True):
    """Classical cornice whose top sits at `top`."""
    y = top - h
    if m.lod: m.box(x0, y + h * .3, 0, x1, top, out * .8, 'ftb', s); return
    P = [(0, 0), (.03, .02), (.04, .1), (.06, .14), (.06, .4), (.1, .44), (.1, .62), (out * .8, .7), (out * .85, .82), (out, .88), (out, .97), (0, 1)]
    m.mould(x0, x1, y, [(o, v * h) for o, v in P], s)


def dentils(t, x0, x1, y0, y1, pitch=.11):
    m = t.rmask(x0, y0, x1, y1); g = (((t.X - x0) / pitch) % 1 > .55).astype(np.float32) * m
    t.hgt -= blur(g, .7) * .03; t.ao *= 1 - .5 * g; t.alb *= (1 - .12 * g)[..., None]


def flutes(t, x0, x1, y0, y1, n=6):
    m = t.rmask(x0, y0, x1, y1); f = np.sin(((t.X - x0) / (x1 - x0) * n % 1) * np.pi)
    t.hgt -= f * m * .015; t.ao *= 1 - .25 * f * m


def capital(t, cx, y0, w, h):
    """Acanthus relief of a Corinthian capital."""
    def d(p):
        for row, n in ((0, 4), (1, 3)):
            for i in range(n):
                x = cx - w / 2 + w * (i + .5) / n; yb = y0 + h * (.05 + .35 * row); lw = w / n * .42
                p.poly([(x - lw, yb), (x + lw, yb), (x + lw * .8, yb + h * .3), (x, yb + h * .42), (x - lw * .8, yb + h * .3)])
        for sg in (-1, 1): p.ell(cx + sg * w * .38, y0 + h * .82, w * .1, w=w * .05)
    m = blur(t.mask(d), 1.); r = t.rmask(cx - w / 2, y0, cx + w / 2, y0 + h)
    t.hgt += m * .03; t.ao *= 1 - .45 * r * (1 - m)


def pilaster(m, cx, y0, y1, w, out, s, cap=.5):
    m.box(cx - w / 2, y0, 0, cx + w / 2, y1 - cap, out, 'flr', s)
    if m.lod: m.box(cx - w / 2 - .04, y1 - cap, 0, cx + w / 2 + .04, y1, out + .05, 'fb', s); return
    m.cbox(cx - w / 2 - .04, y0, 0, cx + w / 2 + .04, y0 + .16, out + .04, .02, 'flrt', s)
    yc = y1 - cap
    m.cbox(cx - w / 2 - .02, yc - .05, 0, cx + w / 2 + .02, yc, out + .02, .015, s=s)
    a, b = w / 2, w / 2 + .06
    m.quad((cx - a, yc, out), (cx + a, yc, out), (cx + b, y1 - .1, out + .06), (cx - b, y1 - .1, out + .06), s=s)
    m.quad((cx - a, yc, 0), (cx - a, yc, out), (cx - b, y1 - .1, out + .06), (cx - b, y1 - .1, 0), s=s)
    m.quad((cx + a, yc, out), (cx + a, yc, 0), (cx + b, y1 - .1, 0), (cx + b, y1 - .1, out + .06), s=s)
    m.cbox(cx - b - .04, y1 - .1, 0, cx + b + .04, y1, out + .1, .02, s=s)


def quoins(m, cx, y0, y1, w, out, s, n=None):
    if m.lod: m.box(cx - w / 2, y0, 0, cx + w / 2, y1, out, 'flr', s); return
    n = n or max(2, round((y1 - y0) / .22)); h = (y1 - y0) / n
    for i in range(n):
        e = w / 2 + (.03 if i % 2 else 0)
        m.cbox(cx - e, y0 + i * h + .012, 0, cx + e, y0 + (i + 1) * h - .012, out, .015, 'flrtb', s)


def opening(m, x0, y0, x1, y1, depth, s, win=None, frame=None, bars=(2, 2), fw=.06, bottom=True):
    m.reveal(x0, y0, x1, y1, -depth, 0, 'lrt' + ('b' if bottom else ''), s)
    if win: m.window(x0, y0, x1, y1, -depth, **win)
    if frame and not m.lod:
        z = -depth + .05
        for a, b, c, d in ((x0, y0, x0 + fw, y1), (x1 - fw, y0, x1, y1), (x0 + fw, y1 - fw, x1 - fw, y1), (x0 + fw, y0, x1 - fw, y0 + fw)): m.box(a, b, -depth, c, d, z, 'flrtb', frame)
        for i in range(1, bars[0]): x = x0 + (x1 - x0) * i / bars[0]; m.box(x - fw * .6, y0 + fw, -depth, x + fw * .6, y1 - fw, z, 'flr', frame)
        for j in range(1, bars[1]): y = y0 + (y1 - y0) * j / bars[1]; m.box(x0 + fw, y - fw * .4, -depth, x1 - fw, y + fw * .4, z - .01, 'ftb', frame)


def leaf(m, hx, y0, z, w, h, ang, s, edge, th=.04):
    """Shutter hinged at (hx, z). w<0 extends left. ang opens outward in degrees (0 closed over the opening side)."""
    sg = 1 if w > 0 else -1; W = abs(w)
    with m.at((hx, y0, z), yaw=(-ang if sg > 0 else 180 + ang)):
        if m.lod: m.card(0, 0, W, h, 0, s); return
        m.box(0, 0, -th / 2, W, h, th / 2, 'f', s); m.box(0, 0, -th / 2, W, h, th / 2, 'k', s)
        m.box(0, 0, -th / 2, W, h, th / 2, 'lrtb', edge)


def dome(m, cx, y, r, depth, rise, val, s, under, seg=14, rings=6):
    """Quarter-ellipsoid awning; texture u runs around, v from the valance up."""
    if m.lod: seg, rings = 8, 3
    A = np.linspace(math.pi, 0, seg + 1); B = np.linspace(0, math.pi / 2 * .97, rings + 1)
    tot = val + rise * 1.4
    G, UV = [], []
    for i, a in enumerate(A):
        col = [(cx + r * math.cos(a), y - val, depth * math.sin(a))]; uv = [(i / seg, 0)]
        for b in B:
            col.append((cx + r * math.cos(a) * math.cos(b), y + rise * math.sin(b), depth * math.sin(a) * math.cos(b))); uv.append((i / seg, (val + b / B[-1] * rise * 1.4) / tot))
        G.append(col); UV.append(uv)
    G = np.array(G); m.grid(G, s, True, np.array(UV))
    m.grid(G[::-1], under, True)


def high_table(m, x, z, top, leg, r=.36, h=1.05):
    m.cyl(x, z, r, h - .04, h, 14, top); m.lathe([(0, h - .04), (r, h - .04)], 14, top, (x, 0, z), smooth=False)
    m.cyl(x, z, .04, .03, h - .04, 6, leg, False); m.cyl(x, z, .25, 0, .03, 10, leg, r1=.2)


def stool(m, x, z, yaw, wood, cord, h=.74):
    """Teak bar stool with a curved cord back; faces local +z."""
    with m.at((x, 0, z), yaw):
        m.box(-.21, h - .04, -.2, .21, h, .2, 'fklrtb', wood)
        for sx in (-1, 1):
            for sz in (-1, 1): m.beam((sx * .24, 0, sz * .23), (sx * .17, h - .03, sz * .16), .035, s=wood)
        m.beam((-.22, .28, .21), (.22, .28, .21), .025, s=wood); m.beam((-.22, .3, -.21), (.22, .3, -.21), .025, s=wood)
        a = np.linspace(math.radians(170), math.radians(370), 7); P = [(.25 * math.cos(q), .25 * math.sin(q) * .95) for q in a]
        m.tube([(px, h + .2, pz) for px, pz in P], .022, 4, wood)
        for i in range(6):
            (ax, az), (bx, bz) = P[i], P[i + 1]
            q = [(ax * .85, h, az * .85), (bx * .85, h, bz * .85), (bx, h + .19, bz), (ax, h + .19, az)]
            m.quad(*q, s=cord); m.quad(q[1], q[0], q[3], q[2], s=cord)


def bake_sheet(t, m, M=None, lamps=(), k=1., radius=.7, skip=(), zmax=3.):
    D = depth_map(m, t, M, zmax, skip=skip)
    ao = height_ao(np.maximum(D, -1.5), t.ppm, radius)
    ao = blur(ao, .8) * (.6 + .4 * height_ao(np.maximum(D, -1.5), t.ppm, radius * 3, 8, 6)); t.ao *= np.clip(1 - (1 - ao) * 1.25 * k, .2, 1)
    if lamps: t.b = np.sqrt(np.clip(lamp_map(t, np.maximum(D, -1.), lamps) * (.5 + .5 * ao), 0, 1)).astype(np.float32)
    return D


# ---------------- shared helpers for the rest of the block ----------------
SHEETS = []   # (tex, frame matrix, lamps, kwargs) filled while LOD0 is built


def sheet(L, key, x0, y0, w, h, ppm, col, lamp=1.4, glow='#ffd9ad'):
    t = L.t(X.plaster(w, h, ppm, col, x0, y0)); L.S['t' + key] = t
    L.S['w' + key] = Surf(t, 'sheet', 'plaster', lamp=lamp, glowColor=glow, contact=.6, grain=.6, vertex=.15)
    return t


def reg(m, t, lamps=(), **k):
    if not m.lod: SHEETS.append((t, m.M.copy(), list(lamps), k))


def cut(g, boxes): return g.difference(unary_union([b if hasattr(b, 'geom_type') else sbox(*b) for b in boxes])) if boxes else g


def board(m, x0, y0, x1, y1, z0, z1, s, edge):
    """Signboard standing off the wall."""
    m.rect(x0, y0, x1, y1, z1, s=s); m.box(x0, y0, z0, x1, y1, z1, 'lrtb' if not m.lod else 'tb', edge)


def hood(m, x0, x1, y, out, drop, s, under, val=.2, th=.04):
    """Sloped awning hinged at height y on the wall."""
    m.quad((x0, y - drop, out), (x1, y - drop, out), (x1, y, 0), (x0, y, 0), s=s)
    m.quad((x0, y - th, 0), (x1, y - th, 0), (x1, y - drop - th, out), (x0, y - drop - th, out), s=under)
    if val: m.card(x0, y - drop - val, x1, y - drop, out, under)


def ball(m, c, r, s, seg=8):
    m.lathe([(r * math.sin(a), -r * math.cos(a)) for a in np.linspace(.15, math.pi - .15, 5)], seg, s, c)


def lantern(m, x, y, L, out=.4, k=1.):
    """Victorian wall lantern hanging from a bracket at (x, y)."""
    b = L.S['black']; g = L.S['lampglass']
    m.box(x - .05, y - .15, 0, x + .05, y + .1, .04, 'flrtb', b)
    m.tube([(x, y, 0), (x, y + .12, out * .5), (x, y + .08, out), (x, y - .05, out)], .018, 4, b)
    with m.at((x, y - .05, out), 45, scale=k):
        m.lathe([(.2, -.2), (.06, -.06), (0, 0)], 4, b, smooth=False)
        m.lathe([(.1, -.55), (.17, -.2)], 4, g, smooth=False)
        m.lathe([(0, -.62), (.11, -.55)], 4, b, smooth=False)
        for a in range(4):
            q = a * math.pi / 2; m.beam((.1 * math.cos(q), -.55, .1 * math.sin(q)), (.17 * math.cos(q), -.2, .17 * math.sin(q)), .02, s=b)


def slope(m, g, h, s, down=False, axis='z'):
    """Roof over plan polygon g with height h(x, z); tiles run along `axis`."""
    g = g if hasattr(g, 'geom_type') else Polygon(g)
    P, I, U = [], [], []
    for t in constrained_delaunay_triangles(g).geoms:
        q = np.array(t.exterior.coords)[:3]; p = np.array([(x, h(x, z), z) for x, z in q])
        n = np.cross(p[1] - p[0], p[2] - p[0])
        if (n[1] < 0) != down: p = p[::-1]
        I.append((len(P), len(P) + 1, len(P) + 2)); P += list(p)
        U += [(x, z * 1.12) if axis == 'z' else (z, x * 1.12) for x, _, z in p]
    if P: m.add(P, I, U if s.mode == 'tile' else None, s=s)


def lin(a, ha, b, hb): return lambda x, z: ha + (hb - ha) * (z - a) / (b - a)


def gable_wall(m, x, prof, y0, out, th=.25, s=None, holes=(), back=True):
    """Wall in the plane x=`x`; prof [(z, top)]. out=-1 faces -x, +1 faces +x. Local u = z (out<0) or -z."""
    sg = -out
    with m.frame((x, 0), (x, sg)):
        pts = [(sg * z, y) for z, y in prof]
        g = Polygon([(pts[0][0], y0)] + pts + [(pts[-1][0], y0)]).buffer(0)
        m.extrude(cut(g, holes), -th, 0, back=back and not m.lod, s=s)


def roof(m, x0, x1, z0, h0, z1, h1, s, under=None, clip=None):
    """Pitched roof between depths z0 and z1."""
    g = sbox(x0, min(z0, z1), x1, max(z0, z1))
    if clip is not None: g = g.intersection(clip)
    f = lin(z0, h0, z1, h1); slope(m, g, f, s)
    if under is not None: slope(m, g, lambda x, z: f(x, z) - .08, under, True)
    return f


def jack(m, L, x0, x1, zc, half, y, rise, lit=.3):
    """Raised jack roof with a clerestory band."""
    S = L.S; a, b = x0 + .5, x1 - .5; e = half - .3
    m.box(a, y - .8, zc - e, b, y + .1, zc + e, 'fklr', S['dark'])
    w = dict(room='office', lit=lit, kelvin=3200, cell=[1.2, .5], litShare=.35, reflect=.2, tint='#3a4044')
    m.window(a + .1, y - .45, b - .1, y - .02, zc + e + .02, **w)
    with m.frame((b, zc - e - .02), (a, zc - e - .02)): m.window(.1, y - .45, b - a - .1, y - .02, 0, **w)
    for sg in (1, -1): roof(m, x0, x1, zc + sg * (half + .15), y, zc, y + rise, S['roof'], None if m.lod else S['dark'])
    if not m.lod: m.box(x0, y + rise - .04, zc - .1, x1, y + rise + .06, zc + .1, 'fkt', S['ridge'])


def coping(m, prof, th=.25, s=None):
    if m.lod: return
    p = sorted(prof)
    m.sweep(p, [(-th - .06, -.14), (.07, -.12), (.07, .03), (-th - .06, .05)], s)


def plant(m, L, x, y, z, r=.35, n=3):
    for i in range(n):
        with m.at((x, y - r * .2, z), i * 180 / n + x * 37): m.card(-r, 0, r, r * 1.6, 0, L.S['leaf'])


def vent(m, b, w, s, d=.12):
    opening(m, *b, d, w); m.rect(*b, -d, s=s)


def louv_tex(col, w=1., h=1.1, n=2, ppm=90, split=.0):
    t = Tex(w, h, ppm, col, .55); t.vary(.08, .3)
    for i in range(n):
        a, b = w * i / n, w * (i + 1) / n; t.paint(t.rmask(b - .012, 0, b + .012, h), '#0c0c0c')
        if split: X.panel(t, a + .07, .08, b - .07, h * split - .04); X.louvres(t, a + .07, h * split + .04, b - .07, h - .07, .06)
        else: X.louvres(t, a + .07, .07, b - .07, h - .07, .06)
    t.cavity(.015); return t


def lattice_tex(col, n=3):
    w, h = n * .33, .4; t = Tex(w, h, 160, '#14181a', .8)
    def d(p):
        for i in range(n):
            c = (i + .5) * .33; p.ell(c, .2, .13, w=.035); p.poly([(c, .1), (c + .1, .2), (c, .3), (c - .1, .2)])
            p.rect(c - .165, 0, c - .14, h); p.rect(c + .14, 0, c + .165, h)
        p.rect(0, 0, w, .04); p.rect(0, h - .04, w, h)
    m = t.mask(d); t.paint(m, col, hgt=.03); t.ao *= .4 + .6 * m; return t
