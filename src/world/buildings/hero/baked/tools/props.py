"""Furniture, fixtures and planting shared by baked sites. Props stand on local z = 0 and face -y."""
import math
import bpy
from contextlib import contextmanager
import numpy as np
from kit import norm


@contextmanager
def stand(k, x, y, z, rot=0):
    """Upright prop frame inside a facade frame."""
    with k.frame(np.array([[1, 0, 0, x], [0, 0, 1, y], [0, -1, 0, z], [0, 0, 0, 1.]])), k.at(rot=rot): yield


@contextmanager
def detail(k):
    """Full-detail only, unless already inside a game-only block."""
    if k.mode == 'lo':
        with k.lod(0), k.only('hi'), k._set(group=-1): yield
    else:
        with k.only('hi'): yield


@contextmanager
def simple(k):
    """Game-only stand-in for detail."""
    if k.mode == 'hi':
        with k.lod(0), k.only('lo'): yield
    else:
        with k.only('lo'), k.lod(k.lods & 1): yield


def table(k, top, leg, w=.8, d=.8, h=.75, round_=False):
    with k.using(top):
        if round_: k.cyl(0, 0, w / 2, h - .04, h, 10 if k.mode != 'hi' else 20)
        else: k.box(-w / 2, -d / 2, h - .04, w / 2, d / 2, h, bev=.01)
    with k.using(leg):
        k.box(-.035, -.035, 0, .035, .035, h - .04, skip='+z -z')
        with detail(k): k.box(-.25, -.25, 0, .25, .25, .03)


def chair(k, seat, leg=None):
    leg = leg or seat
    with k.using(seat):
        k.box(-.21, -.21, .42, .21, .21, .47, skip='-z', bev=.015)
        with k.at(0, .2, .46, rx=-10): k.box(-.2, -.02, .12, .2, .02, .42, skip='-z -x +x', bev=.012)
    with k.using(leg):
        for x in (-.18, .18):
            for y in (-.18, .18):
                with detail(k): k.box(x - .016, y - .016, 0, x + .016, y + .016, .62 if y > 0 else .42, skip='-z +z')
                with simple(k): k.quad((x - .02, y, 0), (x + .02, y, 0), (x + .02, y, .42), (x - .02, y, .42)); k.quad((x + .02, y, 0), (x - .02, y, 0), (x - .02, y, .42), (x + .02, y, .42))


def stool(k, seat, leg, h=.72):
    with k.using(seat): k.cyl(0, 0, .18, h - .06, h, 8)
    with k.using(leg):
        for a in range(3):
            c, s = math.cos(a * 2.09), math.sin(a * 2.09); k.beam((c * .2, s * .2, 0), (c * .12, s * .12, h - .05), .03, skip='-x +x -z')


def setting(k, top, seat, leg, n=2, ware=None, w=.8):
    r = k.rng; table(k, top, leg, w, w)
    for i in (0, 2, 1, 3)[:n]:
        a = i * 90 + r.uniform(-12, 12); d = w / 2 + .22 + r.uniform(-.05, .12)
        with k.at(rot=a), k.at(r.uniform(-.08, .08), d, 0): chair(k, seat, leg)
        if ware:
            with k.at(rot=i * 90), detail(k), k.using(ware):
                k.cyl(0, w * .28, .12, .75, .765, 10); k.cyl(.17, w * .15, .035, .75, .87, 6)


def sofa(k, L, fab, base):
    with k.using(base): k.box(-L / 2, -.3, 0, L / 2, .3, .3, skip='-z +y')
    with k.using(fab):
        k.box(-L / 2, -.32, .3, L / 2, .3, .46, skip='-z +y', bev=.04); k.box(-L / 2, .14, .46, L / 2, .32, 1.05, skip='-z +y', bev=.04)


def pendant(k, shade, bulb, drop=1., r=.2):
    with k.using(shade):
        k.lathe([(r, 0), (r * .8, r * .6), (r * .25, r)], 8)
        with detail(k): k.box(-.008, -.008, r, .008, .008, drop, skip='+z -z')
    with k.using(bulb): k.poly([(r * .9 * math.cos(a), r * .9 * math.sin(a), .02) for a in np.linspace(0, -6.28, 8, endpoint=False)])


def parasol(k, cloth, pole, R=1.6, H=2.75, n=8, valance=.14):
    """Square-ish market parasol with a vented crown."""
    with k.using(pole):
        k.box(-.03, -.03, 0, .03, .03, H, skip='-z +z')
        k.cbox(0, 0, 0, .55, .55, .08, skip='-z')
    A = np.linspace(0, 2 * math.pi, n, endpoint=False) + math.pi / n
    def ring(f, z, sag=0.):
        out = []
        for i, a in enumerate(A):
            b = A[(i + 1) % n] + (2 * math.pi if i == n - 1 else 0)
            p, q = np.array([math.cos(a), math.sin(a)]) * R * f, np.array([math.cos(b), math.sin(b)]) * R * f
            out += [(*p, z), (*((p + q) / 2 * (1 - sag * .3)), z - sag)]
        return out
    rim = H - .55
    G = [ring(1, rim, .07), ring(.55, H - .22, .04), ring(.08, H)]
    C = [G[0][::2], G[2][::2]]
    with k.using(cloth):
        k.grid(G, close=True, smooth=False, coarse=C)
        U = [[(x, y, z - .015) for x, y, z in g] for g in G]; k.grid(U, close=True, smooth=False, flip=True, coarse=[U[0][::2], U[2][::2]])
        with k.lod(k.lods & 1):
            if valance: k.grid([ring(1, rim - valance, .07), ring(1, rim, .07)], close=True, smooth=False)
            k.grid([ring(.3, H - .06), ring(.04, H + .12)], close=True, smooth=False)
    with k.using(pole), detail(k):
        for a in A: k.beam((0, 0, H - .75), (math.cos(a) * R * .55, math.sin(a) * R * .55, H - .27), .02)


def furled(k, cloth, pole):
    with k.using(pole): k.box(-.03, -.03, 0, .03, .03, 2.9, skip='-z')
    with k.using(cloth):
        A = np.linspace(0, 6.28, 12, endpoint=False)
        k.grid([[(r * (1 + .18 * (i % 2)) * math.cos(a), r * (1 + .18 * (i % 2)) * math.sin(a), z) for i, a in enumerate(A)]
                for r, z in ((.2, 1.0), (.24, 1.25), (.13, 1.9), (.2, 2.45), (.04, 2.85))], close=True)


def card(k, c, w, h, yaw, tilt=0., n=None, bend=0.):
    """Foliage card centred at c. `n` overrides shading normals."""
    ca, sa = math.cos(yaw), math.sin(yaw); u = np.array([ca, sa, 0]) * w / 2; f = np.array([sa, -ca, 0])
    v = (np.array([0, 0, 1.]) * math.cos(tilt) - f * math.sin(tilt)) * h / 2; c = np.asarray(c, float)
    P = np.array([c - u - v, c + u - v, c + u + v, c - u + v]); T = [(0, 1, 2), (0, 2, 3)]; UV = np.array([(0, 0), (1, 0), (1, 1), (0, 1.)])
    N = np.tile(norm(f + (0, 0, .8)), (4, 1)) if n is None else norm(P - np.asarray(n) + (0, 0, .3))
    k.emit(P, T, UV * (w, h), (w, h), N, UV)


def bush(k, mats, c, rx, ry, rz, count=8, size=.7):
    r = k.rng; c = np.asarray(c, float)
    for i in range(count):
        a = r.uniform(0, 6.28); e = r.uniform(-.2, 1.2); d = r.uniform(.4, .9)
        p = c + np.array([rx * math.cos(a) * math.cos(e), ry * math.sin(a) * math.cos(e), rz * math.sin(e)]) * d
        s = size * r.uniform(.8, 1.25)
        with k.using(r.choice(mats)), k.tinted(r.uniform(.8, 1.1)): card(k, p, s, s, a + math.pi / 2 + r.uniform(-.6, .6), e * .6, c - (0, 0, rz * .5))


def leafstrip(k, base, d, L, W, rise, droop, seg=4, fold=.15):
    """Arching folded leaf from `base` along horizontal direction d."""
    base, d = np.asarray(base, float), norm([d[0], d[1], 0]); s = np.array([d[1], -d[0], 0])
    G, UV = [], []
    for i in range(seg + 1):
        t = i / seg; p = base + d * L * t + (0, 0, L * (rise * t - droop * t * t))
        G.append([p - s * W / 2 - (0, 0, fold * W), p, p + s * W / 2 - (0, 0, fold * W)]); UV += [(0, t), (.5, t), (1, t)]
    P = np.array(G).reshape(-1, 3); UV = np.array(UV); T = []
    for i in range(seg):
        for j in range(2): a = i * 3 + j; T += [(a, a + 1, a + 4), (a, a + 4, a + 3)]
    N = norm(np.tile(d * .5 + (0, 0, 1), (len(P), 1)) + (P - base) * .3)
    k.emit(P, T, UV * (W, L), (W, L), N, UV)


def fanleaf(k, base, d, L, W, pitch, roll=0., seg=3, droop=.35):
    """A fan leaf on its stalk: the blade leaves `base` at `pitch` radians above horizontal and its tips droop."""
    base, d = np.asarray(base, float), norm([d[0], d[1], 0]); s = np.array([d[1], -d[0], 0])
    s = norm(s + (0, 0, roll)); G, UV = [], []
    p = base.copy()
    for i in range(seg + 1):
        t = i / seg; a = pitch - droop * 2.2 * t * t
        f = d * math.cos(a) + np.array([0, 0, math.sin(a)]); up = np.cross(s, f)
        G.append([p - s * W / 2 - up * .16 * W, p, p + s * W / 2 - up * .16 * W]); UV += [(0, t), (.5, t), (1, t)]
        p = p + f * L / seg
    P = np.array(G).reshape(-1, 3); UV = np.array(UV); T = []
    for i in range(seg):
        for j in range(2): a = i * 3 + j; T += [(a, a + 1, a + 4), (a, a + 4, a + 3)]
    N = norm((P - base) + d * .4 + (0, 0, .7))
    k.emit(P, T, UV * (W, L), (W, L), N, UV)


def fanpalm(k, bark, leaf, H=2.6, n=16, R=1.1):
    r = k.rng; lean = np.array([r.uniform(-.15, .15), r.uniform(-.15, .15), 0])
    pts = [lean * t * t + (0, 0, H * t) for t in np.linspace(0, 1, 5)]
    with k.using(bark): k.tube(pts, .14, 7, .11); k.tube([pts[-1] - (0, 0, .5), pts[-1] + (0, 0, .1)], .13, 7, .2)
    top = pts[-1]
    for i in range(n):
        a = i * 2.4 + r.uniform(-.2, .2); f = i / n; d = np.array([math.cos(a), math.sin(a), 0])
        pitch = 1.25 - 1.35 * f + r.uniform(-.1, .1); L = R * r.uniform(.85, 1.15)
        st = top - (0, 0, .3 * f); e = st + (d * math.cos(pitch) + (0, 0, math.sin(pitch))) * R * .3
        with k.using(bark), k.lod(k.lods & 1): k.beam(st, e + (e - st) * .3, .035, skip='-x +x -z')
        with k.using(leaf), k.tinted(r.uniform(.8, 1.1)): fanleaf(k, e, d, L, L * 1.15, pitch, r.uniform(-.5, .5))


def impostor(k, mat, w, h, n=2, yaw=0.):
    """Crossed cards carrying a sprite rendered by views.sprite."""
    with k.using(mat):
        for i in range(n): card(k, (0, 0, h / 2), w, h, yaw + i * math.pi / n)


def clad(k, mat, body, w, d, h):
    """Box whose front (-y) carries a rendered sprite."""
    with k.using(body): k.box(-w / 2, -d / 2, 0, w / 2, d / 2, h, skip='-z -y')
    with k.using(mat): k.quad((-w / 2, -d / 2, 0), (w / 2, -d / 2, 0), (w / 2, -d / 2, h), (-w / 2, -d / 2, h), tuv=[(0, 0), (1, 0), (1, 1), (0, 1)])


def fins(k, x0, y0, x1, y1, z, mat, back, pitch=.2, w=.06, depth=.15, seg=4.8, rails=(), vary=.08):
    """Vertical fin screen in a facade frame, projected onto flat panels `seg` wide."""
    n = max(1, round((x1 - x0) / seg)); L = (x1 - x0) / n
    with k.relief(.1, depth + .2):
        with k.using(back): k.rect(x0, y0, x1, y1, z - depth)
        with k.using(mat):
            m = int((x1 - x0) / pitch)
            for i in range(m):
                x = x0 + (i + .5) * (x1 - x0) / m
                with k.tinted(1 - k.rng.uniform(0, vary)): k.box(x - w / 2, y0, z - depth, x + w / 2, y1, z, skip='-z -y +y')
            for y in rails: k.box(x0, y - .03, z - depth, x1, y + .03, z - depth * .5, skip='-z')
        with k.hull(), k.using(mat):
            for i in range(n): k.rect(x0 + i * L, y0, x0 + (i + 1) * L, y1, z - depth * .3)


def slats(k, x0, y0, x1, y1, z, mat, back, pitch=.25, w=.1, depth=.1):
    """Horizontal battens projected onto one face."""
    with k.relief(.08, depth + .15):
        with k.using(back): k.rect(x0, y0, x1, y1, z - depth)
        with k.using(mat):
            n = int((y1 - y0) / pitch)
            for i in range(n): y = y0 + (i + .5) * (y1 - y0) / n; k.box(x0, y - w / 2, z - depth, x1, y + w / 2, z, skip='-z -x +x')
        with k.hull(), k.using(mat): k.rect(x0, y0, x1, y1, z)


def festoon(k, a, b, wire, bulb, sag=.4, gap=.7, light=None):
    a, b = np.asarray(a, float), np.asarray(b, float); n = max(2, round(np.linalg.norm(b - a) / gap))
    P = [a + (b - a) * t - (0, 0, sag * 4 * t * (1 - t)) for t in np.linspace(0, 1, n + 1)]
    with k.using(wire), detail(k): k.tube(P, .01, 3)
    if k.mode == 'both':
        W = k.W(np.array(P)); s = norm(np.cross(W[-1] - W[0], (0, 0, 1))) * .007; u = np.array([0, 0, .007])
        for o in (s, u):
            Q = np.concatenate([W - o, W + o]); n1 = len(W)
            T = np.array([t for i in range(n1 - 1) for t in ((i, i + 1, n1 + i + 1), (i, n1 + i + 1, n1 + i))])
            k.late.append((wire, k.lods & 1, Q, np.concatenate([T, T[:, ::-1]])))
    with k.using(bulb), k.reuse('bulb'):
        for p in P[1:-1]:
            x, y, z = p - (0, 0, .05); e = .03
            k.emit([(x - e, y - e, z), (x + e, y - e, z), (x, y + e, z), (x, y, z + e * 1.6), (x, y, z - e)], [(0, 1, 3), (1, 2, 3), (2, 0, 3), (1, 0, 4), (2, 1, 4), (0, 2, 4)],
                   [(0, 0), (.1, 0), (.1, .1), (.05, .1), (.05, 0)], (.1, .1), N=norm([(-1, -1, 0), (1, -1, 0), (0, 1, 0), (0, 0, 1), (0, 0, -1)]))
    if light:
        for t in (.25, .75): k.light(a + (b - a) * t - (0, 0, sag + .2), light, '#ffc27a', size=.3)


def louvres(k, x0, y0, x1, y1, z, mat, back, pitch=.08, frame=.05):
    """Blade louvre in a facade frame, projected onto one face."""
    with k.relief(.08, .12):
        with k.using(back): k.rect(x0, y0, x1, y1, z - .06)
        with k.using(mat):
            n = int((y1 - y0) / pitch)
            for i in range(n):
                y = y0 + i * (y1 - y0) / n; k.quad((x0, y, z + .02), (x1, y, z + .02), (x1, y + pitch * 1.1, z - .04), (x0, y + pitch * 1.1, z - .04))
            for a, b, c, d in ((x0, y0, x1, y0 + frame), (x0, y1 - frame, x1, y1), (x0, y0, x0 + frame, y1), (x1 - frame, y0, x1, y1)): k.box(a, b, z - .05, c, d, z + .03, skip='-z')
        with k.hull(), k.using(mat): k.rect(x0, y0, x1, y1, z + .02)


def letters(k, text, fnt, x0, y0, x1, y1, z, depth, mat, track=.02):
    """Extruded lettering in a facade frame, fitted to the box. Full-detail source."""
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = text; cu.font = bpy.data.fonts.load(fnt, check_existing=True)
    cu.extrude = .05; cu.bevel_depth = .006; cu.bevel_resolution = 0; cu.resolution_u = 4; cu.space_character = 1 + track
    o = bpy.data.objects.new('t', cu); bpy.context.scene.collection.objects.link(o)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.calc_loop_triangles()
    P = np.array([v.co[:] for v in me.vertices]); T = np.array([t.vertices[:] for t in me.loop_triangles])
    bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
    lo, hi = P.min(0), P.max(0); Q = (P - lo) / (hi - lo) * (x1 - x0, y1 - y0, depth) + (x0, y0, z)
    with k.using(mat): k.emit(Q, T, Q[:, :2], (1, 1))
