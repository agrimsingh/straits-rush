"""Ground-floor interiors for the shared kits, one per trade, after photographed Singapore shops and lobbies.
blender -b --python trades.py -- <outDir> <res> <samples> [name ...]"""
import math, os, re, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np
import kit, dress as X, furniture as F, heritage as G
from kit import Scene, mat, emit, picture, glass
from furniture import MARBLE
from pieces import *
from local import reception
from local2 import two, dine, round_dine
from local3 import mono, wallfan, beams, fret

GOLD = lambda: mat((1., .7, .22), .35, .55)
RED = (.5, .04, .03)
BRIGHT = [(.55, .06, .05), (.06, .18, .45), (.7, .45, .06), (.08, .35, .15), (.7, .28, .05), (.7, .7, .68), (.4, .15, .35), (.3, .16, .08)]
SOFT = [(.7, .68, .62), (.12, .16, .28), (.45, .32, .22), (.08, .08, .09), (.5, .12, .1), (.3, .4, .5), (.6, .5, .3), (.25, .35, .28)]
PHARMA = [(.75, .75, .75), (.7, .72, .75), (.2, .45, .7), (.3, .6, .4), (.8, .45, .5), (.85, .6, .2)]
SPIRIT = [(.45, .2, .04), (.1, .25, .1), (.6, .6, .55), (.3, .1, .04), (.15, .3, .45)]
BLOOM = [(.75, .1, .15), (.85, .4, .55), (.9, .7, .1), (.85, .85, .8), (.5, .2, .6), (.9, .4, .1)]
ROOMS = {}


def trade(fn): ROOMS[fn.__name__.strip('_').replace('_', '-')] = fn; return fn


# ---- shared fittings ----
def tile(c=(.6, .6, .58), r=.25, t='bigtile'): return mat(c, r, tex=t, con=.5)
def floorwood(c=(.42, .28, .16)): return mat(c, .4, tex='floorwood', con=.7)
def grid_ceiling(): return mat((.7, .7, .68), .9, tex='ceiling')


def pic(name, glow=0, rough=.5):
    """A print made by tradeprints.py."""
    return emit(glow, image=f'../tradeprints/{name}') if glow else picture(f'../tradeprints/{name}', rough)


def art(s, name, w, h, z, f=None, b=.03, glow=0):
    s.box(0, -.02, z - h / 2 - b, w + 2 * b, .04, h + 2 * b, f or BLACK()); s.quad(0, -.042, z, w, h, pic(name, glow, .6))


def plaque(s, w, z, k=0, glow=0):
    h = w / 4.8 if k >= 10 else w / 8
    art(s, f'plaque{k - 10}' if k >= 10 else f'brand{k}', w, h, z, BLACK() if k < 10 else BRASS(), .02, glow)


def base(s, wall, floor, ceil=None, back=None, k=.6, lights='spot'):
    """Shell lit mostly by its fittings, so light pools and the ceiling falls off between them."""
    room(s, wall, floor, ceil or paint((.62, .62, .6)), back); daylight(s, .6)
    w, d = s.W, s.D
    light(s, w / 2, d / 2, s.H - .05, 4.5 * k * w * d, w * .8, d * .8)
    light(s, w / 2, d / 2, s.H * .4, 1.3 * k * w * d, w * .7, d * .7, aim=(0, 0, 1))
    if lights == 'spot':
        for x in (.7, w - .7):
            for y in steps(.4, d - .4, 1.3): spot(s, x, y, 1.3, aim=(-.35 if x < w / 2 else .35, 0, -1), cone=60)
        for y in steps(.6, d - .6, 1.8): spot(s, w / 2, y, 1.2, cone=55)
        F.vent(s, 1.7, 2.6)
    elif lights == 'panel':
        for x in (1.3, w - 1.3):
            for y in steps(.3, d - .3, 2.1): troffer(s, x, y, .6, 1.2, 1.5)
        F.vent(s, w / 2, 2.4); F.vent(s, w / 2, 5.0)
    elif lights == 'line':
        for x in (1.4, w - 1.4): strip(s, x, .6, x, d - .6, s.H, 1.1, .08, 40)
        F.vent(s, w / 2, 2.6)
    elif lights == 'tube':
        for x in (1.3, w - 1.3):
            for y in steps(.3, d - .3, 2.2): G.tube(s, x, y, None, 1.2, True)


def stock(s, pal, w=.12, h=None, mix=.25, kind='box'):
    """Rows of merchandise for long runs of shelving."""
    def fill(a, b, y, z, g):
        x, c, hh = a, s.pick(pal), min(g, h or s.u(.16, .26))
        pre, n = ('pp', 8) if pal is PHARMA else ('gp', 10)
        pk = s.rng.randrange(n); ww = w
        while x < b - ww * .8:
            if s.chance(mix):
                c = s.pick(pal); hh = min(g, h * s.u(.85, 1) if h else s.u(.14, .28)); pk = s.rng.randrange(n)
                ww = w if kind in ('spine', 'bottle') else w * s.pick((.8, 1, 1.3))
                if s.chance(.06): x += w
            if x > b - ww * .8: break
            m = mat(c, .45); cx = x + ww / 2
            if kind == 'box':
                s.box(cx, y, z, ww - .012, .16, hh, m, 0); s.quad(cx, y - .0815, z + hh / 2, ww - .016, hh - .004, pic(f'{pre}{pk}'))
            elif kind == 'round':
                s.cyl(cx, y, z, ww * .42, hh, m, n=8); s.cyl(cx, y, z + hh * .3, ww * .44, hh * .35, mat((.75, .72, .65), .6), n=8)
                s.cyl(cx, y, z + hh, ww * .36, .025, STEEL() if pk % 2 else mat(RED, .4), n=8)
            elif kind == 'bottle':
                s.lathe(cx, y, z, [(w * .38, 0), (w * .4, hh * .6), (w * .14, hh * .78), (w * .14, hh)], mat(c, .2, .2), 8)
                s.cyl(cx, y, z + hh * .2, w * .41, hh * .25, mat((.7, .65, .55), .6), n=8)
            elif kind == 'spine':
                t = w * s.u(.6, 1.2); q = hh * s.u(.8, 1.05)
                s.box(x + t / 2, y, z, t - .005, .2, q, m, 0); x += t - ww
            x += ww
    return fill


def walls(s, fill, m=None, h=2.1, n=6, d=.35, z0=.1, back=None, lit=False, L=None, R=None, B=None):
    """Shelving on the side and back walls. Each of L, R, B is (centre, width) or None."""
    m = m or WHITE()
    for spec, fr in ((L, L_), (R, R_), (B, B_)):
        if spec:
            with fr(s, spec[0]): rows(s, spec[1], h, n, m, fill, d, back, lit, z0)


def gondola(s, x, y, L, fill, m=None, h=1.4, n=4, rot=90):
    with s.at(x, y, rot=rot):
        s.box(0, 0, 0, L, .05, h + .05, m or WHITE())
        for r in (0, 180):
            with s.at(0, 0, rot=r): rows(s, L, h, n, m or WHITE(), fill, .35, None, False, .08)
        with s.at(-L / 2, 0, rot=-90): rows(s, .7, h, n, m or WHITE(), fill, .3, None, False, .08)


def case(s, w, body, fill=None, d=.6, h=.7, g=.3, bed=None):
    """Glazed display counter."""
    s.box(0, 0, 0, w, d, h, body); s.box(0, 0, h, w - .04, d - .04, .015, bed or WHITE(), 0)
    s.box(0, 0, h, w, d, g, glass(), 0); s.box(0, -d / 2 + .05, h + g - .02, w - .1, .03, .012, LAMP(12), 0)
    for e in (-1, 1): s.box(e * w / 2, -d / 2, h, .02, .02, g, STEEL(), 0)
    s.box(0, -d / 2, h + g, w, .02, .02, STEEL(), 0)
    light(s, 0, 0, h + g - .04, 12 * w, w * .9, .2)
    if fill: fill(-w / 2 + .1, w / 2 - .1, h + .015)


def chiller(s, w, pal=BRIGHT, body=None, h=2.1):
    s.box(0, .3, 0, w, .05, h, body or BLACK()); s.box(0, 0, h - .25, w, .65, .25, body or BLACK()); s.box(0, 0, 0, w, .65, .2, body or BLACK())
    for e in (-1, 1): s.box(e * w / 2, 0, 0, .05, .65, h, body or BLACK())
    s.box(0, .27, .2, w - .1, .01, h - .45, emit(1.8, (.95, .98, 1)), 0)
    with s.at(0, .26): rows(s, w - .1, h - .5, 5, STEEL(), stock(s, pal, .1, .22, .3, 'round'), .5, None, False, .22)
    s.box(0, -.32, .2, w - .1, .01, h - .45, glass(), 0)
    for x in steps(-w / 2, w / 2, .75): s.box(x - .37, -.33, .2, .04, .03, h - .45, BLACK(), 0)
    light(s, 0, -.5, 1.1, 25 * w, w, 1.4, aim=(0, -1, 0))


def counter(s, x, y, w=2., front=None, top=None, rot=0, h=1.0, glow=False):
    with s.at(x, y, rot=rot): bar(s, w, .65, h, front, top, glow); till(s, w * .25, 0, h)


def menus(s, w, z, n=3, k=0):
    for i in range(n): X.sign(s, -w / 2 + (i + .5) * w / n, z, w / n - .06, .6, f'menu{(i + k) % 4}', glow=1.8)


def waiting(s, n, c):
    """Linked beam seating."""
    m = mat(c, .4); w = n * .55
    s.box(0, 0, .35, w, .06, .06, STEEL())
    for e in (-1, 1): s.box(e * (w / 2 - .2), 0, 0, .05, .45, .35, STEEL())
    for i in range(n):
        x = -w / 2 + (i + .5) * .55
        s.box(x, 0, .42, .48, .45, .06, m, .02)
        with s.at(x, .22, .46, tilt=-10): s.box(0, 0, 0, .48, .05, .42, m, .02)


def bunch(s, x, y, z, c, k=1.):
    s.cyl(x, y, z, .11 * k, .3 * k, mat((.12, .12, .12), .5), .14 * k, 10)
    leaf = mat((.06, .16, .04), .7); s.prop('calathea_orbifolia_01', x, y, z + .25 * k, s.u(0, 360), h=.32 * k)
    m = mat(c, .6); m2 = mat(tuple(v * .7 for v in c), .6); tall = s.u(.5, .68)
    for i in range(14):
        a = i * 2.4; r = .2 * k * ((i + .5) / 14) ** .5
        p = (x + r * math.cos(a), y + r * math.sin(a), z + (tall - .9 * r / k + s.u(-.03, .03)) * k)
        s.rod((x, y, z + .25 * k), p, .006, leaf, 4); bud(s, *p, .04 * k, m if i % 3 else m2)


def bud(s, x, y, z, r, m):
    """Low-poly bloom."""
    v = [(x + r * math.cos(i * 1.2566), y + r * math.sin(i * 1.2566), z) for i in range(5)] + [(x, y, z + r * .8), (x, y, z - r * .8)]
    s.add(m, v, [(i, (i + 1) % 5, 5) for i in range(5)] + [((i + 1) % 5, i, 6) for i in range(5)], True)


def loaf(s, x, y, z, k=1.):
    c = s.pick([(.5, .24, .06), (.38, .17, .05), (.62, .38, .14)])
    s.blob(x, y, z + .05 * k, .09 * k, .08 * k, .065 * k, mat(c, .6), 10)
    s.blob(x, y, z + .1 * k, .05 * k, .015 * k, .02 * k, mat((.75, .6, .4), .8), 8)


def trays(s, x0, x1, y, z, pal=None):
    for x in steps(x0, x1, .34):
        s.box(x, y, z, .31, .45, .05, STEEL(), 0)
        s.box(x, y, z + .04, .27, .4, .03, mat(s.pick(pal or [(.7, .4, .08), (.5, .15, .05), (.75, .65, .3), (.25, .4, .1), (.6, .3, .1)]), .5, tex='cfloor'), .01)


def mannequin(s, x, y, a, b, rot=0):
    with s.at(x, y, rot=rot): F.mannequin(s, a, b)


def bust(s, x, y, z, c=(.06, .05, .05)):
    s.lathe(x, y, z, [(.1, 0), (.12, .12), (.05, .24), (.04, .3)], felt(c), 12)
    for i in range(9):
        a = math.pi * i / 8; bud(s, x - .09 * math.cos(a), y - .125 + .04 * abs(math.cos(a)), z + .2 - .12 * math.sin(a), .022, GOLD())


def gems(s, a, b, z, bed=(.35, .03, .03)):
    for x in steps(a, b, .3):
        s.box(x, 0, z, .26, .36, .03, felt(bed), 0)
        for i in range(12): s.box(x - .09 + (i % 4) * .06, -.12 + (i // 4) * .12, z + .03, .04, .08, .03, GOLD(), 0)


def stand(s, name, glow=0):
    """Poster on a floor stand."""
    s.box(0, .03, 0, .05, .05, .8, BLACK()); s.box(0, .03, 0, .4, .3, .02, BLACK()); art(s, name, .6, .9, 1.25, glow=glow)


def chandelier(s, x, y, z, r, k=1.):
    """Tiered rings of small lamps."""
    warm = (1, .88, .7); s.rod((x, y, z), (x, y, s.H), .015 * max(1, r), BRASS(), 6)
    for j, (rr, dz, n) in enumerate(((1, 0, 16), (.7, .3, 12), (.4, .55, 8), (.5, -.25, 8))):
        R = r * rr; zz = z + dz * r
        s.lathe(x, y, zz, [(R, 0), (R, .03)], BRASS(), 24, cap=False)
        for i in range(n):
            a = i * 6.283 / n + j; px, py = x + R * math.cos(a), y + R * math.sin(a)
            bud(s, px, py, zz - .05 * r, .06 * max(.6, r), emit(10, warm))
    light(s, x, y, z - .4 * r, 150 * k, r, col=warm); light(s, x, y, z + .7 * r, 60 * k, r, col=warm, aim=(0, 0, 1))


def arrange(s, x, y, z, c, k=1.):
    s.lathe(x, y, z, [(.06 * k, 0), (.1 * k, .12 * k), (.07 * k, .22 * k)], WHITE(), 14)
    for i in range(5): s.prop('calathea_orbifolia_01', x + .08 * k * math.cos(i * 1.26), y + .08 * k * math.sin(i * 1.26), z + .18 * k, i * 70, h=.22 * k)
    for i in range(70):
        a = i * 2.4; t = (i + .5) / 70; r = .24 * k * t ** .5
        bud(s, x + r * math.cos(a), y + r * math.sin(a), z + (.5 - .22 * t) * k, .03 * k, mat(c if i % 4 else (.85, .8, .7), .6))


# ---- retail ----
@trade
def goldsmith(s):
    W, D = s.W, s.D; red = felt((.4, .03, .03)); cream = lacquer((.7, .62, .48)); body = lacquer((.42, .04, .03))
    base(s, paint((.68, .6, .48)), polished((.6, .54, .44), 'marble', 1., .6, .08), paint((.7, .66, .6)), k=.9)
    F.cove(s, .6, .25, cream, 1.5)
    def necks(a, b, y, z, g):
        for x in steps(a, b, .3): bust(s, x, y, z, (.55, .06, .04))
    for fr, w in ((L_(s, 3.6), 5), (R_(s, 3.6), 5), (B_(s, W / 2), 4.4)):
        with fr:
            s.box(0, -.2, 0, w, .4, .8, cream); rows(s, w, 1.4, 3, GOLD(), necks, .3, red, True, .9)
            s.box(0, -.36, .9, w, .01, 1.4, glass(), 0)
            for x in steps(-w / 2, w / 2, 1.2): s.box(x - .6, -.36, .9, .04, .04, 1.4, GOLD(), 0)
    with B_(s, W / 2): plaque(s, 2.6, 2.7, 10)
    for x, r in ((1.25, 90), (W - 1.25, -90)):
        with s.at(x, 3.4, rot=r): case(s, 4.2, body, lambda a, b, z: gems(s, a, b, z), bed=red)
        for y in (2, 3.4, 4.8):
            with s.at(x + (.6 if r > 0 else -.6), y): perch(s, (.4, .05, .04), .6, GOLD())
    with s.at(W / 2, D - 1.3): case(s, 2.0, body, lambda a, b, z: gems(s, a, b, z), bed=red)
    for y in (2.2, 4.4): chandelier(s, W / 2, y, 2.75, .4, .8)
    with s.at(4.3, .7, rot=-20): stand(s, 'ad1', 1)


@trade
def jeweller_modern(s):
    W, D = s.W, s.D; navy = lacquer((.05, .08, .14)); pale = stone((.7, .68, .64), .3, 'marble')
    base(s, paint((.68, .66, .62)), polished((.6, .58, .55), 'marble'), k=.5, back=navy)
    for fr in (L_(s, 3.5), R_(s, 3.5)):
        with fr:
            for x in (-1.8, 0, 1.8):
                s.box(x, -.15, 0, 1.2, .3, 2.6, navy); s.box(x, -.31, .9, .9, .02, 1.2, emit(1.2, (1, .95, .88)), 0)
                for z in (1.0, 1.55): s.box(x, -.4, z - .03, .9, .2, .03, WHITE()); bust(s, x - .2, -.42, z); bust(s, x + .2, -.42, z)
    with B_(s, W / 2):
        s.quad(0, -.03, 1.7, 2.4, 1.4, emit(.8, image='onyx')); plaque(s, 2.4, 2.8, 2)
    for x, y in ((1.6, 1.8), (3.4, 2.6), (1.7, 4.2)):
        with s.at(x, y): case(s, 1.1, pale, lambda a, b, z: gems(s, a, b, z, (.1, .12, .2)), .7, .85, .3, felt((.1, .12, .2)))
    with s.at(3.2, 5.2):
        four(s, 1.4, .7, .78, pale, BRASS())
        for e in (-.35, .35):
            with s.at(e, -.65, rot=180): seat(s, (.12, .16, .28), BRASS(), True)
    with s.at(W / 2, D - .8): case(s, 2.4, navy, lambda a, b, z: gems(s, a, b, z, (.6, .58, .55)))
    ring(s, W / 2, 3.2, 2.9, 2, 3, .8, BRASS())


@trade
def florist(s):
    W, D = s.W, s.D; green = paint((.12, .24, .16))
    base(s, paint((.7, .68, .62)), tile((.4, .39, .36), .4, 'terrazzo'), k=.7, back=green)
    for x, r in ((.55, 90), (W - .55, -90)):
        with s.at(x, 3.0, rot=r):
            for i in range(3):
                y = (i - 1) * .3
                s.box(0, y, 0, 4.6, .32, .25 + i * .3, wood())
                for t in steps(-2.2, 2.2, .36): bunch(s, t, y, .25 + i * .3, s.pick(BLOOM), 1.1)
    with s.at(W / 2, D - .35):
        s.box(0, .3, 0, 4, .05, 2.3, WHITE()); s.box(0, .26, .2, 3.8, .01, 1.9, emit(1.5), 0); s.box(0, 0, 2.1, 4, .65, .3, green)
        for z in (.2, .85, 1.5):
            s.box(0, 0, z - .03, 3.9, .6, .03, WHITE())
            for x in steps(-1.8, 1.8, .36): bunch(s, x, 0, z, s.pick(BLOOM), .9)
        s.box(0, -.32, .2, 3.9, .01, 1.9, glass(), 0)
        for x in (-2, -1, 0, 1, 2): s.box(x, -.32, 0, .05, .05, 2.1, WHITE())
    with s.at(W / 2, 4.4):
        four(s, 1.6, .8, .85, wood()); [bunch(s, x, s.u(-.2, .2), .85, s.pick(BLOOM)) for x in (-.6, -.2, .2, .6)]
    for x, y, h in ((1.8, 1.1, .3), (3.2, 1.4, .5), (2.5, 2.7, .6)):
        s.box(x, y, 0, .8, .6, h, wood((.5, .38, .25))); bunch(s, x - .2, y, h, s.pick(BLOOM), 1.2); bunch(s, x + .2, y + .05, h, s.pick(BLOOM), 1.3)
    for x in (1.6, 3.4):
        for y in (1.5, 3.5): hang(s, x, y, 2.6, 'globe', 1.2)
    for fr in (L_(s, 3, 1.9), R_(s, 3, 1.9)):
        with fr: rows(s, 4.4, .8, 2, wood(), lambda a, b, y, z, g: [s.prop('calathea_orbifolia_01', x, y, z, s.u(0, 360), h=.32) for x in steps(a, b, .45)])


@trade
def tcm_hall(s):
    W, D = s.W, s.D; dw = G.ROSEWOOD()
    base(s, lime((.7, .66, .58)), G.TILE(0, .35), paint((.7, .68, .62)), k=.7, lights='tube')
    def drawers(w):
        s.box(0, -.25, 0, w, .5, 2.5, dw)
        for x in steps(-w / 2, w / 2, .25):
            for z in steps(.2, 2.4, .2):
                s.box(x, -.505, z - .09, .23, .01, .18, X.vary(wood((.3, .16, .08)), s.rng.randrange(4)), 0); s.box(x, -.515, z, .1, .005, .04, mat((.75, .7, .55)), 0)
    with B_(s, W / 2): drawers(4.6); plaque(s, 2.6, 2.85, 11)
    jars = stock(s, [(.5, .35, .15), (.35, .15, .08), (.6, .5, .3), (.45, .08, .05), (.7, .6, .2)], .2, .28, .3, 'round')
    with L_(s, 3.4): s.box(0, -.22, 0, 5.4, .44, .8, dw); rows(s, 5.4, 1.8, 5, dw, jars, .35, dw, True, .8)
    with R_(s, 4.6): drawers(3.6)
    with R_(s, 1.6): rows(s, 2.2, 2.3, 6, dw, stock(s, [RED, (.7, .5, .1), (.15, .35, .2)], .18, .25), .35, dw, False, .2)
    herb = lambda a, b, z: trays(s, a, b, 0, z, [(.55, .42, .25), (.3, .15, .08), (.6, .15, .08), (.7, .62, .45)])
    with s.at(1.4, 3.4, rot=90): case(s, 3.8, dw, herb)
    with s.at(W / 2 + .3, D - 1.4): case(s, 2.6, dw, herb)
    for x, y in ((3.6, 1.3), (3.9, 2.2)):
        s.box(x, y, 0, .8, .7, .6, dw); trays(s, x - .35, x + .35, y, .6, [(.55, .42, .25), (.3, .15, .08), (.6, .15, .08)])
    for y in (1.5, 4): G.lantern(s, W / 2 + .3, y, 2.6)


@trade
def tailor(s):
    W, D = s.W, s.D; dw = darkwood((.2, .1, .06))
    base(s, lime((.7, .68, .62)), tile((.5, .48, .45), .3, 'tiles'), paint((.6, .6, .56)), k=.8, lights='tube')
    beams(s, dw, 2.2, .2)
    cloth = [(.1, .12, .2), (.3, .3, .32), (.5, .45, .38), (.08, .08, .08), (.6, .6, .62), (.35, .2, .12), (.5, .1, .15), (.15, .3, .3)]
    def bolts(a, b, y, z, g):
        for x in steps(a, b, .13): s.box(x, y, z, .11, .35, g * s.u(.85, 1), CLOTH(s.pick(cloth)), .02)
    walls(s, bolts, dw, 2.4, 6, .4, .1, dw, L=(3.6, 5.6), B=(W / 2, 4.4))
    with R_(s, 3.5):
        s.box(0, -.25, 0, 5, .5, .8, dw); s.box(0, -.02, .8, 5, .04, 1.6, dw)
        with s.at(0, -.35): rail(s, 4.6, cloth[:5], 2.2, .12, dw, (.8, 1.1))
        s.box(0, -.52, .8, 5, .01, 1.6, glass(), 0)
        for x in np.arange(-2.5, 2.6, 1.25): s.box(x, -.52, .8, .06, .05, 1.6, dw, 0)
        s.box(0, -.27, 2.4, 5.1, .55, .1, dw)
    with s.at(W / 2, 4.2):
        s.box(0, 0, 0, 1.1, 2.6, .9, dw); s.box(0, 0, .9, 1.2, 2.7, .05, MARBLE())
        for y in (-.8, 0, .7): s.box(s.u(-.1, .1), y, .95, .7, .5, .06, CLOTH(s.pick(cloth)), .01)
    mannequin(s, 1.2, 1.2, (.12, .14, .25), (.12, .14, .25), 20); mannequin(s, 3.8, 1.3, (.45, .4, .33), (.3, .27, .22), -20)
    fan_(s, W / 2, 2.5, .1, dw)


@trade
def minimart(s):
    W, D = s.W, s.D; f = stock(s, BRIGHT, .13)
    base(s, paint((.75, .75, .73)), tile((.65, .65, .63)), grid_ceiling(), k=.9, lights='panel')
    walls(s, f, h=2.0, n=6, L=(3.8, 5.6))
    with s.at(W / 2, D - .35): chiller(s, 4.6)
    with B_(s, W / 2): s.box(0, -.02, 2.5, W, .04, .5, lacquer((.02, .15, .06)), 0); plaque(s, 4, 2.75, 0, .6)
    gondola(s, 1.9, 3.8, 3.0, f); gondola(s, 3.3, 4.6, 1.6, stock(s, BRIGHT, .1, .22, .3, 'bottle'), h=1.3)
    with s.at(W - 1.0, 2.2, rot=-90):
        bar(s, 2.6, .7, 1.0, lacquer((.1, .4, .2)), WHITE()); till(s, .3, 0, 1.0); till(s, -.7, 0, 1.0)
        f(-1.2, 1.2, -.45, .3, .3); f(-1.2, 1.2, -.45, .65, .3); s.box(0, -.45, .27, 2.5, .2, .03, WHITE()); s.box(0, -.45, .62, 2.5, .2, .03, WHITE())
    walls(s, stock(s, BRIGHT, .1, .15), h=1.4, n=5, d=.2, z0=1.0, R=(2.2, 3))
    walls(s, f, h=2.0, n=6, R=(5.2, 2.2))
    with s.at(1.0, 1.0): s.box(0, 0, 0, .9, .6, .7, lacquer((.75, .4, .05))); f(-.45, .45, -.15, .7, .3); f(-.45, .45, .1, .7, .3)
    for x, y in ((1.9, 2.0), (3.2, 4.8)):
        with s.at(x, y): art(s, 'ad3', .36, .48, 2.55, WHITE(), .01); s.rod((0, 0, 2.8), (0, 0, s.H), .005, BLACK(), 6)


@trade
def pharmacy(s):
    W, D = s.W, s.D; f = stock(s, PHARMA, .11, None, .2); teal = (.05, .45, .45)
    base(s, paint((.76, .76, .75)), tile((.68, .68, .66)), k=.9, lights='line')
    walls(s, f, h=2.0, n=7, lit=True, L=(3.5, 5.8), R=(3.5, 5.8), B=(W / 2, 4.2))
    for fr in (L_(s, 3.5), R_(s, 3.5)):
        with fr: plaque(s, 4, 2.5, 1, .6)
    with B_(s, W / 2):
        s.box(0, -.05, 2.45, .18, .05, .6, emit(3, (.2, 1, .5)), 0); s.box(0, -.05, 2.66, .6, .05, .18, emit(3, (.2, 1, .5)), 0)
    gondola(s, 1.8, 3.4, 2.6, f, h=1.3); gondola(s, 3.3, 3.0, 2.2, stock(s, PHARMA, .1, .2, .2, 'round'), h=1.3)
    counter(s, 3.2, 5.6, 2.0, lacquer(teal), WHITE())


@trade
def fashion_store(s):
    W, D = s.W, s.D
    base(s, paint((.74, .73, .7)), floorwood((.55, .42, .3)), k=.8, lights='line')
    folds = lambda a, b, y, z, g: run(s, a, b, y, z, g, SOFT, 'fold', .36, mix=.5)
    walls(s, folds, wood((.6, .48, .35)), 2.2, 6, .35, .2, L=(4.6, 3.6), B=(W / 2, 4.4))
    with s.at(.4, 1.6, rot=90): rail(s, 2.2, SOFT, 1.7, .08)
    with s.at(W - .4, 3.4, rot=-90): rail(s, 5.4, SOFT, 1.7, .08)
    with R_(s, 3.4, 1.9): rows(s, 5.4, .4, 1, WHITE(), folds, .35)
    for x, y in ((2.0, 2.8), (3.1, 4.4)):
        with s.at(x, y): four(s, 1.3, .9, .8, WHITE(), WHITE()); folds(-.65, .65, -.2, .8, .3); folds(-.65, .65, .2, .8, .3)
    mannequin(s, 1.3, 1.0, (.6, .15, .12), (.1, .12, .2), 15); mannequin(s, 3.7, 1.2, (.7, .68, .6), (.4, .32, .22), -15)
    counter(s, 3.6, 5.9, 1.4, WHITE(), wood())
    with B_(s, W / 2): plaque(s, 3.2, 2.85, 3, .8)
    with s.at(3.2, 2.4, rot=20): rail(s, 1.2, SOFT, 1.4, .08, L=(.6, .9))


@trade
def optician(s):
    W, D = s.W, s.D
    base(s, paint((.75, .75, .74)), tile((.6, .6, .6)), k=.8)
    def frames(w):
        s.box(0, -.05, .7, w, .1, 1.7, emit(1.6, (.97, .98, 1)), 0); s.box(0, -.2, 0, w, .4, .7, wood((.5, .38, .26)))
        for x in np.arange(-w / 2, w / 2 + .01, w / max(1, round(w / 1.2))): s.box(x, -.15, .7, .08, .3, 1.75, wood((.5, .38, .26)), 0)
        s.box(0, -.15, 2.4, w, .3, .1, wood((.5, .38, .26)), 0)
        for z in steps(.8, 2.3, .2):
            s.box(0, -.13, z - .08, w, .1, .012, WHITE(), 0)
            for x in steps(-w / 2 + .1, w / 2 - .1, .2):
                m = mat(s.pick([(.02, .02, .02), (.02, .02, .02), (.25, .12, .05), (.5, .1, .1), (.1, .2, .4)]), .3)
                for e in (-.04, .04): s.box(x + e, -.14, z - .04, .065, .02, .05, m, 0)
    with L_(s, 3.4): frames(5)
    with R_(s, 3.4): frames(5)
    with B_(s, 1.5): frames(2.4)
    with B_(s, 3.9): X.door(s, WHITE())
    with B_(s, 1.5): plaque(s, 2.4, 2.85, 3, .8)
    with s.at(3.7, 1.8): case(s, 1.2, WHITE(), lambda a, b, z: [s.box(x, 0, z, .14, .05, .05, BLACK(), 0) for x in steps(a, b, .2)])
    with s.at(2.2, 3.0):
        four(s, 1.4, .7, .78, WHITE(), STEEL()); s.box(0, 0, .78, .25, .03, .35, mirror())
        with s.at(0, -.65, rot=180): seat(s, (.2, .3, .45), STEEL())
        with s.at(0, .65): seat(s, (.2, .3, .45), STEEL())
    counter(s, 3.0, 5.3, 2.0, WHITE(), wood((.5, .38, .26)), glow=True)
    with s.at(1.0, .9, rot=20): stand(s, 'ad0', 1.2)


@trade
def bookshop(s):
    W, D = s.W, s.D; ow = wood((.5, .36, .22))
    sp = [(.6, .15, .1), (.15, .3, .5), (.75, .7, .6), (.7, .55, .2), (.2, .4, .3), (.1, .1, .12), (.8, .8, .78), (.5, .3, .45)]
    f = stock(s, sp, .045, .26, .45, 'spine')
    base(s, paint((.7, .68, .62)), floorwood(), k=.7)
    walls(s, f, ow, 2.5, 7, .3, .1, ow, L=(3.5, 6.2), R=(3.5, 6.2), B=(W / 2, 4.4))
    for x, y in ((1.9, 2.0), (3.1, 3.8), (2.0, 5.3)):
        with s.at(x, y):
            s.box(0, 0, 0, 1.3, .9, .75, ow)
            for i in range(8):
                c = mat(s.pick(sp), .5); bx, by = -.48 + (i % 4) * .32, -.2 + (i // 4) * .4
                s.box(bx, by, .75, .24, .3, s.u(.08, .2), c, 0)
                with s.at(bx, by - .1, .95, tilt=-15): s.quad(0, 0, .15, .22, .3, pic(f'cover{s.rng.randrange(8)}'))
        hang(s, x, y, 2.5, 'dome', 1.2, mat((.1, .25, .2), .4), .25)


@trade
def gift_shop(s):
    W, D = s.W, s.D; f = stock(s, BRIGHT, .16, None, .5)
    base(s, paint((.72, .68, .6)), tile((.5, .45, .4), .35, 'tiles'), k=.8, lights='tube')
    walls(s, f, wood(), 2.3, 7, .35, .1, L=(3.5, 6.2), B=(W / 2, 4.4))
    with s.at(W - .4, 3.5, rot=-90): rail(s, 6, BRIGHT, 1.8, .08, L=(.65, .8))
    with R_(s, 3.5, 2.0): rows(s, 6, .5, 1, wood(), stock(s, BRIGHT, .25, .3, 1, 'round'), .3)
    for x, y in ((1.8, 1.6), (3.0, 3.3), (2.0, 5.0)):
        with s.at(x, y):
            s.box(0, 0, 0, 1.2, .8, .7, wood()); f(-.6, .6, -.25, .7, .3); s.box(0, .15, .7, 1.0, .4, .25, wood()); stock(s, BRIGHT, .15, .2, 1, 'round')(-.5, .5, .15, .95, .3)
    for i, y in enumerate((1.0, 2.2, 3.4, 4.6)):
        for x in (1.5, 3.5): G.lantern(s, x, y, 2.75, (1, .12, .05) if i % 2 else (1, .6, .1), .14)
    for x in (.8, 4.2): s.prop('wicker_basket_01', x, .5, h=.4)


@trade
def homeware(s):
    W, D = s.W, s.D; ow = wood((.5, .38, .26))
    base(s, lime((.7, .66, .6)), mat((.45, .42, .38), .5, tex='cfloor', con=.6), k=.55)
    pot = [(.75, .72, .66), (.2, .3, .5), (.5, .28, .18), (.35, .45, .4), (.15, .15, .15)]
    def pots(a, b, y, z, g):
        for x in steps(a, b, .27):
            m = mat(s.pick(pot), .35); h = g * s.u(.5, .95)
            s.lathe(x, y, z, [(.06, 0), (.11, h * .4), (.09, h * .8), (.05, h)], m, 12)
    walls(s, pots, ow, 2.2, 5, .35, .3, L=(3.5, 5.5), B=(W / 2, 4.2))
    with s.at(W - .6, 4.2, rot=-90): couch(s, 2.2, (.55, .45, .35))
    with R_(s, 4.2): art(s, 'paint0', 1.6, 1.0, 1.9, ow)
    with R_(s, 1.8): rows(s, 1.6, 2.0, 5, ow, pots, .35, None, True, .3)
    mat_floor(s, 2.6, 3.6, 2.4, 3.2, 'rug1')
    with s.at(1.9, 2.4): four(s, 1.6, .9, .78, ow, ow); pots(-.8, .8, -.2, .78, .4); pots(-.8, .8, .2, .78, .45)
    with s.at(2.6, 5.0): drum(s, .5, .45, ow); pots(-.4, .4, 0, .45, .5)
    for x, y in ((1.9, 2.4), (2.6, 4.6), (3.6, 1.6)): hang(s, x, y, 2.4, 'dome', 1.3, mat((.6, .45, .25), .8), .3)
    s.prop('wicker_basket_01', 1.0, 4.5, h=.5); tree(s, 4.3, 1.0, 1.8)


@trade
def gallery(s):
    W, D = s.W, s.D
    base(s, paint((.78, .78, .77)), mat((.4, .4, .4), .35, tex='cfloor', con=.5), k=.6, lights=None)
    for x in (1.0, W - 1.0):
        s.span(x - .02, .5, s.H - .04, x + .02, D - .5, s.H, BLACK(), 0)
        for y in (1.6, 3.6, 5.6): spot(s, x, y, 1.4, aim=(-.6 if x < 2 else .6, 0, -1), cone=45)
    for i, y in enumerate((1.6, 3.6, 5.6)):
        with L_(s, y): art(s, f'paint{i}', 1.3, 1.1, 1.6, WHITE(), .01)
        with R_(s, y): art(s, f'paint{i + 3}', 1.1, 1.3, 1.6, BLACK(), .02)
    with B_(s, W / 2): art(s, 'paint1', 2.6, 1.8, 1.7, WHITE(), .01)
    graze(s, 1, 4, D, 1.2)
    s.box(2.0, 3.0, 0, .5, .5, 1.0, WHITE()); s.prop('marble_bust_01', 2.0, 3.0, 1.0, h=.6)
    s.box(3.2, 4.8, 0, .6, .6, .8, WHITE()); s.prop('ceramic_vase_02', 3.2, 4.8, .8, h=.6)
    with s.at(3.3, 2.2): bench(s, 1.4, (.1, .1, .1), False, wood())


@trade
def provisions(s):
    W, D = s.W, s.D; f = stock(s, [(.6, .1, .06), (.7, .55, .15), (.2, .4, .2), (.6, .5, .35), (.15, .25, .5)], .15, None, .2)
    base(s, lime((.65, .62, .55)), tile((.4, .36, .3), .4, 'tiles'), paint((.6, .6, .56)), k=.7, lights='tube')
    walls(s, f, STEEL(), 2.5, 7, .4, .1, L=(3.6, 6), R=(4.4, 4.4), B=(W / 2, 4.2))
    for i in range(5):  # sacks and baskets of dried goods
        x, y = 1.3 + (i % 2) * .1, 1.0 + i * .75
        s.cyl(x, y, 0, .3, .55, felt((.6, .55, .45)), .28, 12); s.blob(x, y, .56, .26, .26, .08, mat(s.pick([(.75, .7, .6), (.4, .2, .1), (.6, .45, .15), (.2, .12, .08)]), .8, tex='cfloor'), 12)
    for i in range(5):
        x, z = 3.9 + (i % 2) * .45, (i // 2) * .32
        s.box(x, 1.2, z, .43, .5, .31, mat((.5, .36, .22), .8), .005); s.quad(x, .948, z + .15, .25, .2, pic(f'gp{i}'))
    gondola(s, 2.9, 3.4, 1.8, f, STEEL(), 1.5)
    for i in range(4): s.prop('plastic_crate_03', 4.2, 2.6, i * .3, h=.3)
    counter(s, 3.0, 5.4, 1.8, G.TEAK(), wood())
    for x in steps(.8, 4.2, .5): s.rod((x, 2.2, 3.0), (x, 2.2, 2.8), .005, BLACK(), 6); s.box(x, 2.2, 2.55, .2, .06, .26, mat(s.pick(BRIGHT), .5), .02); s.quad(x, 2.165, 2.68, .19, .25, pic(f'gp{s.rng.randrange(10)}'))
    s.rod((.5, 2.2, 3.0), (4.5, 2.2, 3.0), .01, STEEL(), 6)
    fan_(s, W / 2, 4.0, 0)


# ---- food and drink ----
@trade
def bar_(s):
    W, D = s.W, s.D; dw = darkwood((.12, .07, .04))
    base(s, mat((.3, .16, .1), .8, tex='brick'), floorwood((.2, .12, .07)), paint((.08, .08, .08)), k=.3, lights=None, back=paint((.05, .09, .08)))
    bt = stock(s, SPIRIT, .1, .28, .6, 'bottle')
    with L_(s, 3.8):
        s.box(0, -.25, 0, 5, .5, .95, dw); s.box(0, -.02, 1.1, 5, .02, 1.5, emit(.7, (1, .6, .28)), 0)
        rows(s, 5, 1.5, 4, dw, bt, .25, None, True, 1.1)
        for x in np.arange(-2.5, 2.6, 1.25): s.box(x, -.15, 1.1, .06, .3, 1.5, dw, 0)
    with s.at(1.6, 3.8, rot=90):
        bar(s, 4.6, .7, 1.08, dw, darkwood((.25, .14, .07)), True)
        for x in (-1.8, -1.1, -.4, .3, 1.0, 1.7):
            with s.at(x, -.7): perch(s, (.3, .12, .06), .75, BRASS())
        bt(-.6, .2, .15, 1.08, .3); s.box(1.2, .1, 1.08, .5, .08, .35, BRASS())
        for i in range(12): s.cyl(-2 + i * .36, -.15, 1.08, .035, .12, mat((.7, .6, .4), .1, .5), n=8)
    with B_(s, 3.3):
        s.box(0, -.02, .9, 2.4, .02, 1.8, emit(.7, (1, .6, .28)), 0); rows(s, 2.4, 1.8, 5, dw, bt, .25, None, False, .9)
        s.box(0, -.25, 0, 2.6, .5, .9, dw)
        for x in (-1.25, 0, 1.25): s.box(x, -.15, .9, .08, .3, 1.8, dw, 0)
    with s.at(W - .35, 3.2, rot=-90): F.banquette(s, 5.2, (.3, .08, .06))
    for y in (1.4, 2.8, 4.2, 5.4):
        with s.at(3.95, y): bistro(s, .35, .75, dw); s.cyl(0, 0, .75, .04, .08, emit(20, (1, .7, .4)))
        with s.at(3.3, y, rot=90): seat(s, (.2, .1, .06), dw)
        hang(s, 3.95, y, 2.1, 'bulb', 2.0); hang(s, 1.6, y + .3, 2.3, 'cone', 2.0, BRASS(), .16)
    for y in (2.1, 4.5):
        with R_(s, y): art(s, 'paint1', 1.2, .8, 1.9, BRASS())


@trade
def bakery(s):
    W, D = s.W, s.D; ow = wood((.5, .33, .18)); dw = darkwood((.14, .08, .05))
    base(s, paint((.7, .64, .55)), tile((.5, .45, .4)), dw, k=.8, lights=None, back=paint((.3, .18, .11)))
    baffles(s, .3, .3, W - .3, D - .3, 3.05, ow, .2, .2, True)
    for x in (1.2, 2.5, 3.8): strip(s, x, .6, x, D - .6, 3.05, 1.0, .06, 30)
    def bread(a, b, y, z, g):
        for x in steps(a, b, .5):
            with s.at(x, y, z + .02, tilt=18):
                s.box(0, 0, 0, .46, .34, .02, BLACK(), 0)
                for i in range(6): loaf(s, -.14 + (i % 3) * .14, -.08 + (i // 3) * .16, .02, .75)
            s.box(x, y - .2, z - .04, .12, .005, .05, WHITE(), 0)
    with L_(s, 3.4): s.box(0, -.25, 0, 5.4, .5, .6, ow); rows(s, 5.4, 1.6, 4, ow, bread, .4, ow, True, .7)
    with R_(s, 2.8): s.box(0, -.25, 0, 4.2, .5, .6, ow); rows(s, 4.2, 1.6, 4, ow, bread, .4, ow, True, .7)
    with s.at(W / 2, 3.0):
        s.box(0, 0, 0, 1.3, 2.4, .8, ow); s.box(0, 0, .8, .5, 2.2, .25, ow)
        for y in steps(-1.1, 1.1, .37):
            for x in (-.45, .45):
                s.box(x, y, .8, .36, .34, .02, BLACK(), 0)
                for i in range(4): loaf(s, x - .08 + (i % 2) * .16, y - .08 + (i // 2) * .16, .82, .8)
            loaf(s, -.12, y, 1.05, 1.2); loaf(s, .12, y, 1.05, 1.2)
    with B_(s, W / 2): rows(s, 4.2, 1.2, 3, ow, bread, .35, None, True, 1.3); plaque(s, 3, 2.8, 4)
    with s.at(W / 2, D - 1.3):
        bar(s, 3.6, .7, .9, ow, MARBLE()); vitrine(s, -.8, 0, .9, 1.6, .55, .5); vitrine(s, .7, 0, .9, 1.2, .55, .5); till(s, 1.55, 0, .9)
    for x in (1.9, 3.1):
        for y in (2.2, 3.8): hang(s, x, y, 2.5, 'globe', 1.3, r=.16)


@trade
def fast_food(s):
    W, D = s.W, s.D; acc = (.7, .12, .05)
    base(s, paint((.6, .58, .55)), tile((.4, .38, .36)), paint((.15, .15, .15)), k=.8, lights='line')
    with B_(s, W / 2):
        s.box(0, -.3, 0, 4.6, .6, .95, STEEL()); s.box(0, -.01, .95, 4.6, .02, 1.2, STEEL(), 0)
        for x in (-1.5, -.3, 1.0): s.box(x, -.35, .95, .8, .5, .6, STEEL())
    with s.at(W / 2, D - 1.6):
        bar(s, 4.2, .7, 1.0, wood((.4, .28, .18)), WHITE(), True); till(s, -1, 0, 1); till(s, .4, 0, 1)
        menus(s, 4.2, 2.6, 4); s.box(0, .05, 2.25, 4.3, .08, .7, BLACK(), 0)
    for x in (1.0, 1.7): totem(s, x, 4.2, 0, 'menu1')
    with s.at(W - .35, 2.6, rot=-90): bench(s, 4, acc, True, wood())
    for y in (1.3, 2.6, 3.9):
        with s.at(3.9, y): four(s, .7, .9, .75, wood((.6, .45, .3))); X.meal(s, 0, 0)
        with s.at(3.25, y, rot=90): X.chair(s, BLACK(), mat((.8, .6, .1), .4))
        hang(s, 3.9, y, 2.3, 'dome', 1.2, mat(acc, .4), .22)
    with s.at(.3, 2.2, rot=90):
        s.box(0, 0, 1.0, 3, .5, .05, wood((.6, .45, .3)))
        for x in (-1, 0, 1):
            with s.at(x, -.55): perch(s, (.1, .1, .1))
    with s.at(2.3, 2.0): four(s, .7, 1.6, .75, wood((.6, .45, .3)))
    for y in (1.6, 2.4):
        for e in (-1, 1):
            with s.at(2.3 + e * .6, y, rot=-90 * e): X.chair(s, BLACK(), mat((.8, .6, .1), .4))
    with L_(s, 2.2): X.sign(s, 0, 2.0, 1.8, .8, 'menu2', glow=1.5)
    X.tray_rack(s, 3.0, 4.9)
    with L_(s, 4.6): art(s, 'ad3', .8, 1.2, 1.7, glow=1.2)


@trade
def drinks_kiosk(s):
    W, D = s.W, s.D; acc = (.75, .45, .1)
    base(s, paint((.75, .74, .7)), tile((.6, .58, .55), .3, 'terrazzo'), k=.9, lights='line', back=mat((.7, .7, .68), .25, tex='fingertile'))
    with s.at(W / 2, 3.2):
        bar(s, 4.4, .8, 1.05, mat((.75, .72, .66), .3, tex='fingertile'), MARBLE(), True)
        s.box(0, -.41, .3, 4.4, .02, .4, lacquer(acc), 0)
        till(s, 1.3, 0, 1.05)
        for i in range(8): s.cyl(-1.9 + i * .14, -.1, 1.05, .045, .16, mat(s.pick([(.6, .4, .25), (.8, .5, .1), (.4, .55, .2), (.7, .3, .4)]), .3), .055, 10)
        for i in range(3): s.cyl(.2 + i * .25, .1, 1.05, .1, .3, glass(), n=12); s.cyl(.2 + i * .25, .1, 1.06, .09, .22, mat(BLOOM[i], .4), n=12)
        menus(s, 4.2, 2.6, 3, 1); s.box(0, .05, 2.25, 4.3, .08, .7, BLACK(), 0)
    with B_(s, W / 2):
        s.box(0, -.35, 0, 4.6, .7, .9, STEEL())
        for x in (-1.8, -1.2, -.6): G.urn(s, x, -.35, .9)
        for x in (.5, 1.4): s.box(x, -.35, .9, .6, .5, .6, WHITE())
        rows(s, 4, .8, 2, wood(), stock(s, [acc, (.3, .5, .2), (.5, .3, .2)], .2, .25, .3, 'round'), .3, None, False, 1.7)
    for y in (1.2, 2.2):
        with s.at(.3, y, rot=90): s.box(0, 0, 1.0, .9, .45, .05, wood())
        with s.at(.9, y): perch(s, acc)
    with R_(s, 1.6): art(s, 'ad0', 1.0, 1.5, 1.7, glow=1.2)
    with s.at(W / 2, 3.2): s.quad(0, -.425, .5, 3.2, .4, pic('brand5'))
    with s.at(W / 2, 2.7): s.box(0, 0, 2.95, W, .3, .35, lacquer(acc), 0)
    with s.at(4.4, 1.0, rot=-30): stand(s, 'ad0')


@trade
def zichar(s):
    W, D = s.W, s.D
    base(s, mat((.68, .66, .6), .3, tex='tiles', scale=.5), tile((.45, .4, .35), .35, 'tiles'), paint((.7, .7, .68)), k=.8, lights='tube')
    G.dado(s, 1.1, wood((.35, .18, .1)))
    for x, y in ((1.4, 1.7), (3.6, 3.0), (1.4, 4.4)):
        with s.at(x, y):
            bistro(s, .65, .75, mat((.7, .3, .3), .4), STEEL()); s.cyl(0, 0, .75, .38, .03, glass(), n=24)
            around(s, 5, .95, lambda: mono(s, (.55, .08, .06)), s.u(0, 60))
            for i in range(3): X.meal(s, .45 * math.cos(i * 2.1), .45 * math.sin(i * 2.1))
            X.tissue(s, 0, 0, .78)
    with B_(s, 1.6): menus(s, 2.8, 2.3, 2)
    with s.at(3.9, D - .4): G.fridge(s, 1.4)
    with s.at(1.6, D - .8):
        bar(s, 2.6, .7, .95, STEEL(), STEEL()); trays(s, -1.2, 1.2, 0, .95); s.box(0, 0, .95, 2.5, .6, .5, glass(), 0)
    with L_(s, 3): frame(s, 'menu3', 2.2, .7, 2.0); wallfan(s, 2.6)
    with R_(s, 4.8): X.sign(s, 0, 1.8, 1.2, .8, 'notice'); s.prop('wall_clock', 1.2, -.05, 2.2)
    with R_(s, 1.6): frame(s, 'menu1', 1.8, .6, 2.0); G.aircon(s)
    for i in range(5): s.prop('plastic_crate_02', 4.5, 5.6, i * .3, h=.3)
    fan_(s, W / 2, 2.6, 0); G.lantern(s, 1.0, .8, 2.7); G.lantern(s, 4.0, .8, 2.7)


@trade
def indian_eatery(s):
    W, D = s.W, s.D
    base(s, paint((.74, .72, .66)), tile((.55, .52, .48), .3, 'tiles'), k=.9, lights='tube', back=paint((.7, .6, .42)))
    G.dado(s, .9, wood((.35, .2, .1)))
    with s.at(1.5, 4.6, rot=90):
        bar(s, 3.4, .8, .95, STEEL(), STEEL()); trays(s, -1.6, 1.6, 0, .95, [(.8, .5, .05), (.6, .2, .05), (.3, .4, .1), (.75, .6, .2), (.45, .2, .08)])
        s.box(0, -.1, 1.4, 3.4, .5, .02, glass(), 0); s.box(0, -.1, 1.38, 3.3, .03, .01, LAMP(12), 0)
        for x in (-1.6, 0, 1.6): s.box(x, -.3, .95, .03, .03, .45, STEEL(), 0)
    with L_(s, 4.6): menus(s, 3.4, 2.4, 3, 2)
    with B_(s, 1.4): menus(s, 2.4, 2.3, 2, 1)
    with B_(s, 3.6):
        art(s, 'shrine', 1.0, 1.2, 1.9, GOLD(), .06)
        for i in range(13):
            a = math.pi * i / 12; s.blob(.65 * math.cos(a), -.1, 1.9 + .75 * math.sin(a) - .1, .07, .07, .07, mat((.9, .5, .05) if i % 2 else (.9, .75, .1), .7), 8)
    for x, y in ((3.7, 1.4), (1.3, 1.5), (3.7, 3.4), (3.7, 5.3)):
        with s.at(x, y):
            four(s, 1.2, .75, .75, mat((.6, .6, .58), .3, tex='granite'), STEEL())
            for e in (-1, 1):
                for q in (-.3, .3):
                    with s.at(q, e * .65, rot=0 if e > 0 else 180): X.chair(s, STEEL(), mat((.2, .3, .15), .4))
                    s.box(q, e * .18, .75, .35, .22, .005, mat((.15, .4, .1), .5), 0); s.blob(q, e * .18, .77, .08, .06, .03, mat((.8, .75, .6), .7), 8)
    fan_(s, 3.2, 2.5, 0); fan_(s, 3.2, 4.6, 0)
    with R_(s, 3.4): menus(s, 1.8, 2.1, 2)
    with R_(s, 1.4): menus(s, 1.6, 2.1, 2, 2)
    with R_(s, 5.2): frame(s, 'menu2', 1.6, .6, 2.0)
    with L_(s, 1.5): menus(s, 1.8, 2.1, 2, 3)


# ---- services ----
@trade
def salon(s):
    W, D = s.W, s.D
    base(s, paint((.7, .66, .62)), floorwood((.5, .4, .3)), k=.7, back=paint((.45, .32, .3)))
    for fr in (L_(s, 3.6), R_(s, 3.6)):
        with fr:
            s.box(0, -.2, .8, 5, .4, .05, MARBLE())
            for x in (-1.7, 0, 1.7):
                s.box(x, -.02, 1.0, .8, .03, 1.3, emit(4, (1, .95, .88)), 0); s.box(x, -.04, 1.05, .7, .02, 1.2, mirror(), 0)
                stock(s, PHARMA, .08, .18, .5, 'round')(x + .15, x + .45, -.15, .85, .3)
                with s.at(x, -1.0, rot=180):
                    s.cyl(0, 0, 0, .28, .03, CHROME()); s.cyl(0, 0, 0, .05, .45, CHROME())
                    s.box(0, 0, .45, .55, .55, .14, leather((.08, .07, .07)), .05); s.box(0, .25, .55, .55, .12, .55, leather((.08, .07, .07)), .05)
                    for e in (-.3, .3): s.box(e, 0, .6, .08, .45, .15, leather((.08, .07, .07)), .03)
    with B_(s, W / 2): rows(s, 3, 1.2, 3, WHITE(), stock(s, PHARMA, .1, .2, .4, 'bottle'), .25, None, True, 1.3); plaque(s, 3, 2.9, 3, .8)
    counter(s, W / 2, D - 1.0, 1.8, MARBLE(), BRASS())
    for y in (2, 3.6, 5.2):
        for x in (2.0, 3.0): hang(s, x, y, 2.6, 'globe', 1.2, r=.12)
    tree(s, .6, .6, 1.6)


@trade
def clinic(s):
    W, D = s.W, s.D; blue = (.2, .45, .6)
    base(s, paint((.76, .77, .76)), tile((.62, .64, .64)), grid_ceiling(), k=.8, lights='panel', back=paint((.5, .62, .68)))
    with s.at(.4, 2.6, rot=90): waiting(s, 5, blue)
    with s.at(W - .4, 2.4, rot=-90): waiting(s, 4, blue)
    with L_(s, 2.6): art(s, 'ad2', .6, .8, 1.8)
    with L_(s, 3.6): art(s, 'ad4', .6, .8, 1.8)
    with L_(s, 1.4): X.sign(s, 0, 1.8, .8, .8, 'notice')
    with B_(s, 2.0): plaque(s, 3, 2.9, 2, .8)
    with s.at(2.5, 4.0): waiting(s, 3, blue)
    with R_(s, 2.4): screen(s, 1.2, 2.0, 'screen2')
    with s.at(2.0, 5.2):
        bar(s, 2.8, .7, 1.1, WHITE(), wood((.6, .48, .35))); s.box(0, -.36, .5, 2.8, .02, .2, lacquer(blue), 0)
        with s.at(-.5, .1, rot=180): X.monitor(s, 0, 0, 1.1)
    with B_(s, 2.0): rows(s, 2.4, 1.2, 3, WHITE(), stock(s, PHARMA, .12, .2), .3, None, False, 1.3)
    with B_(s, 4.2): X.door(s, wood((.6, .48, .35)))
    with s.at(2.5, 2.2): four(s, .9, .5, .45, WHITE(), STEEL()); X.stack(s, 0, 0, .45)
    s.box(4.5, 3.9, 0, .35, .35, 1.0, WHITE()); s.cyl(4.5, 3.9, 1.0, .14, .4, mat((.3, .5, .7), .2))
    F.plant(s, 4.4, 4.6, 1.4)


@trade
def bank_branch(s):
    W, D = s.W, s.D; acc = (.03, .1, .32)
    base(s, paint((.74, .74, .73)), tile((.55, .55, .55)), k=.8, lights='line', back=paint(acc))
    with B_(s, W / 2): plaque(s, 4, 2.7, 2, .8)
    with R_(s, 2.6): art(s, 'ad2', 1.0, 1.4, 1.8, glow=1)
    with R_(s, 4.4): screen(s, 1.4, 1.8, 'screen3')
    with s.at(W / 2, 5.4):
        bar(s, 4.2, .8, 1.05, WHITE(), STEEL()); s.box(0, -.1, 1.05, 4.2, .02, 1.0, glass(), 0)
        for x in (-1.4, 0, 1.4):
            s.box(x - .7, -.1, 1.05, .04, .05, 1.0, STEEL(), 0); s.box(x, -.1, 2.1, .4, .05, .2, BLACK()); s.box(x, -.13, 2.15, .25, .01, .1, emit(4, (1, .3, .2)), 0)
            with s.at(x, .2, rot=180): X.monitor(s, 0, 0, 1.05)
    with L_(s, 2.2):
        for x in (-1.2, 0, 1.2):
            s.box(x, -.3, 0, 1.0, .6, 2.2, lacquer(acc)); s.box(x, -.61, .8, .7, .02, .9, STEEL(), 0); s.quad(x, -.625, 1.35, .4, .3, emit(1.5, image='screen3'))
    with s.at(W - .5, 2.6, rot=-90): couch(s, 2.4, (.3, .3, .32))
    with s.at(3.4, 2.6): bistro(s, .35, .45, WHITE())
    for y in (3.6, 4.4):
        for x in (1.8, 3.2): s.cyl(x, y, 0, .03, .95, CHROME())
        s.box(2.5, y, .85, 1.4, .01, .06, lacquer(acc), 0)
    totem(s, 1.2, 4.3, 20)


@trade
def money_changer(s):
    W, D = s.W, s.D; acc = (.1, .3, .2)
    base(s, paint((.72, .72, .68)), tile((.5, .5, .48), .3, 'granite'), grid_ceiling(), k=.8, lights='panel')
    with s.at(W / 2, 4.2):
        bar(s, W, .7, 1.05, lacquer(acc), STEEL()); s.box(0, 0, 1.05, W, .03, 1.3, glass(), 0); s.box(0, 0, 2.35, W, .3, 1.0, paint(), 0)
        for x in (-1.6, 0, 1.6):
            s.box(x - .8, 0, 1.05, .06, .08, 1.3, STEEL(), 0); s.box(x, -.3, 1.05, .4, .3, .03, STEEL(), 0)
        for e in (-1.2, 1.2):
            with s.at(e, -.15): art(s, 'rates', 2.2, .85, 2.82, glow=2.0)
        for x in (-1.6, 0, 1.6): s.box(x, -.36, .2, 1.2, .01, .7, mat((.06, .2, .13), .4), 0)
    with s.at(W / 2, 5.6):
        for x in (-1.5, 0, 1.5):
            with s.at(x, 0, rot=180): desk_(s, 1.3)
    with B_(s, 1.0): s.box(0, -.4, 0, 1.0, .8, 1.6, mat((.2, .22, .22), .4, .6))
    with B_(s, 3.5): rows(s, 2, 1.5, 4, STEEL(), stock(s, SOFT, .1, .3, .2, 'spine'), .3, None, False, .8)
    with s.at(.4, 2.0, rot=90): waiting(s, 3, (.3, .3, .3))
    with R_(s, 2.0): X.sign(s, 0, 1.7, 1.0, 1.2, 'notice')
    with L_(s, 2.0): art(s, 'ad2', .8, 1.1, 1.8)
    with s.at(4.3, 1.0, rot=-30): stand(s, 'ad4')
    for x in (1.8, 3.2): s.cyl(x, 3.0, 0, .03, .95, CHROME()); s.cyl(x, 3.0, 0, .15, .03, CHROME())
    s.box(2.5, 3.0, .85, 1.4, .01, .06, lacquer(acc), 0)


@trade
def gym(s):
    W, D = s.W, s.D; acc = (.9, .35, .05)
    base(s, paint((.2, .2, .21)), mat((.1, .1, .1), .8, tex='cfloor'), paint((.06, .06, .06)), k=.6, lights=None)
    with R_(s, 2.6): s.box(0, -.02, 1.1, 3.4, .03, 1.3, mirror(), 0)
    services(s, (.1, .1, .1))
    for x in (1.3, 3.7): hung(s, x, .8, x, D - .8, 2.7, 1.2)
    with B_(s, W / 2): s.box(0, -.02, .3, 4.6, .03, 2.2, mirror(), 0); s.box(0, -.04, 2.55, 4.6, .03, .05, emit(8, acc), 0)
    with L_(s, 3.5): s.box(0, -.01, 1.2, D, .02, .25, lacquer(acc), 0)
    for y in (1.4, 2.6, 3.8):  # treadmills
        with s.at(1.1, y, rot=90):
            s.box(0, 0, .05, .8, 1.7, .18, BLACK(), .03)
            for e in (-.38, .38): s.rod((e, .6, .2), (e, .75, 1.25), .03, STEEL())
            s.box(0, .75, 1.2, .8, .2, .25, BLACK(), .03); s.quad(0, .64, 1.33, .4, .15, emit(1.5, image='screen4'))
    with s.at(3.6, 5.6):  # rack
        for e in (-.6, .6):
            for q in (-.5, .5): s.box(e, q, 0, .07, .07, 2.3, mat(acc, .4))
            s.box(e, 0, 2.25, .07, 1.07, .07, BLACK())
        s.rod((-1.1, -.5, 1.4), (1.1, -.5, 1.4), .015, CHROME())
        for e in (-.9, .9): s.rod((e, -.5, 1.4), (e + .06, -.5, 1.4), .22, BLACK(), 16)
    with R_(s, 2.6):
        for z in (.4, .8):
            s.box(0, -.3, z, 3, .5, .05, BLACK())
            for x in steps(-1.4, 1.4, .3): s.rod((x - .08, -.3, z + .13), (x + .08, -.3, z + .13), .08, mat((.15, .15, .15), .5), 8)
    for x, y in ((3.0, 2.2), (2.4, 4.6)): s.box(x, y, .4, .35, 1.2, .1, leather((.1, .1, .1)), .03); s.box(x, y, 0, .08, .9, .4, STEEL())
    for i in range(3): s.ball(.5 + i * .6, 6.4, .3, .3, mat(BRIGHT[i], .5))


@trade
def laundry(s):
    W, D = s.W, s.D; acc = (.1, .4, .65)
    base(s, paint((.75, .76, .76)), tile((.6, .62, .64), .3, 'tiles'), k=.9, lights='panel')
    def machines(n):
        for i in range(n):
            x = (i - (n - 1) / 2) * .8
            s.box(x, -.4, 0, .78, .8, 1.9, STEEL())
            for z in (.55, 1.4):
                with s.at(x, -.8, z, tilt=90): s.cyl(0, 0, 0, .3, .04, CHROME(), n=20); s.cyl(0, 0, .04, .23, .01, mat((.08, .1, .12), .1, .5), n=20)
            s.box(x, -.81, .95, .6, .02, .1, lacquer(acc), 0)
    with L_(s, 3.8): machines(7)
    with B_(s, W / 2): machines(5); plaque(s, 4, 2.6, 2, .8)
    with R_(s, 2.8, 1.3): rows(s, 1.6, .9, 3, WHITE(), stock(s, PHARMA, .12, .22, .4, 'bottle'), .25)
    s.box(4.6, 5.8, 0, .7, .6, 1.8, lacquer(acc))
    with s.at(3.2, 3.6): four(s, .9, 2.4, .9, WHITE(), STEEL()); run(s, -.3, .3, -.5, .9, .3, SOFT, 'fold', .3); run(s, -.3, .3, .5, .9, .3, SOFT, 'fold', .3)
    with s.at(W - .4, 1.6, rot=-90): waiting(s, 3, acc)
    with R_(s, 4.5): X.sign(s, 0, 1.7, 1.2, .9, 'notice')
    s.prop('plastic_crate_02', 2.2, 1.6, h=.35)


@trade
def studio_office(s):
    W, D = s.W, s.D; dw = darkwood((.2, .12, .07))
    base(s, lime((.74, .73, .7)), mat((.42, .28, .16), .4, tex='planks'), dw, k=.7, lights=None)
    G.joists(s, dw, .7)
    with s.at(2.5, 4.0, rot=90): pod(s, 2, wood((.6, .48, .35)), (.3, .4, .38))
    hung(s, 2.5, 2.6, 2.5, 5.4, 2.5, 1.2)
    with B_(s, 1.4): shutters(s, 1.0, 1.8, .6, WHITE(), .5)
    with B_(s, 3.5): rows(s, 2.2, 2.2, 5, dw, lambda a, b, y, z, g: X.books(s, a, b, y, z, g * .8), .3)
    with s.at(.55, 1.6, rot=90): couch(s, 2.0, (.25, .35, .35))
    with L_(s, 1.6): art(s, 'paint2', 1.4, .9, 1.8, dw)
    with R_(s, 3.8): X.board(s, 2.0, 1.6)
    with s.at(1.6, 1.6): bistro(s, .4, .42, wood())
    tree(s, 4.4, 1.2, 1.9); tree(s, .6, 6.2, 1.7)


@trade
def vacant_unit(s):
    W, D = s.W, s.D
    room(s, paint((.6, .6, .58)), mat((.35, .35, .34), .6, tex='cfloor'), grid_ceiling()); daylight(s, 2.5); ambient(s, .25)
    troffer(s, 2.5, 4.5, .6, 1.2, .8); troffer(s, 1.3, 2.0, .6, 1.2, .02); troffer(s, 3.7, 2.0, .6, 1.2, .02)
    F.vent(s, 3.5, 5.5); F.vent(s, 1.5, 4)
    with B_(s, 3.8): X.door(s, paint((.5, .5, .5))); X.exit_sign(s, 0, 2.4)
    s.box(1.2, 5.0, 0, .6, .6, s.H, paint((.6, .6, .58)))
    for i in range(3): s.prop('cardboard_box_01', 3.6 + i * .45, 5.6 + (i % 2) * .3, h=.4)
    with s.at(2.4, 3.2, rot=20):  # stepladder
        for e in (-.25, .25): s.rod((e, -.3, 0), (e * .7, 0, 1.8), .02, STEEL()); s.rod((e, .4, 0), (e * .7, 0, 1.8), .02, STEEL())
        for i in range(1, 6): s.box(0, -.3 + i * .05, i * .3, .48 - i * .02, .1, .03, STEEL(), 0)
    s.cyl(1.5, 2.5, 0, .15, .35, WHITE()); s.cyl(1.9, 2.7, 0, .15, .35, WHITE())
    X.extinguisher(s, 4.7, 6.5)


# ---- lobbies ----
@trade
def hotel_lobby_grand(s):
    W, H, D = s.W, s.H, s.D; cream = mat((.7, .62, .5), .3, tex='marble', con=.5, scale=1.5); dw = darkwood((.2, .11, .06))
    base(s, cream, polished((.6, .52, .42), 'inlay', 1.5, .7), paint((.74, .7, .64)), k=1.0, lights=None)
    z = F.cove(s, 1.0, .5, cream, 2.0); spots(s, 2.0, 2.0, z, x0=.2, x1=W - .2)
    sides(s, cream, 1.5, 2.2)
    for y in (2.6, 7.2):
        for x in (.9, W - .9): s.cyl(x, y, 0, .4, H, cream, n=24); s.cyl(x, y, 0, .5, .4, dw, n=24); s.cyl(x, y, H - .9, .5, .4, BRASS(), n=24)
    chandelier(s, W / 2, 4.6, 3.3, 1.1, 3)
    with s.at(W / 2, 4.6): drum(s, 1.0, .85, MARBLE(), dw); arrange(s, 0, 0, .85, (.75, .15, .15), 3)
    with B_(s, W / 2):
        clad(s, W, 4.5, dw, 1.0, 1.5)
        with s.at(0, -.05): art(s, 'paint0', 3.2, 2.0, 2.6, BRASS(), .1)
    graze(s, 1.5, 6.5, D - .5, 1.6, z)
    with s.at(W / 2, D - 1.5): reception(s, 4.4, cream, MARBLE()); lamp(s, -1.6, 0, 1.13, 1.5); lamp(s, 1.6, 0, 1.13, 1.5)
    for x, r in ((1.3, 90), (W - 1.3, -90)):
        e = 1 if r > 0 else -1
        mat_floor(s, x + e * .9, 4.9, 2.6, 3.4, 'rug0')
        with s.at(x - e * .5, 4.9, rot=r): couch(s, 2.6, (.45, .2, .12))
        with s.at(x + e * .8, 4.9): drum(s, .45, .42, dw)
        for y in (3.4, 6.4):
            with s.at(x + e * .8, y, rot=180 if y < 4 else 0): tub(s, (.6, .48, .32))
        for y in (3.3, 6.5): bedside(s, x - e * .6, y, dw, 1.5)
    for fr in (L_(s, 4.9, 0, .05), R_(s, 4.9, 0, .05)):
        with fr: art(s, 'paint3', 2.2, 1.5, 2.5, BRASS(), .08)
    tree(s, 1.0, 9.0, 2.8); tree(s, W - 1.0, 9.0, 2.8); X.suitcase(s, 5.6, 7.6, 20)


@trade
def hotel_lobby_boutique(s):
    W, H, D = s.W, s.H, s.D; tk = G.TEAK()
    base(s, lime((.7, .66, .58)), G.TILE(1, .35), paint((.72, .7, .66)), k=.55, lights=None)
    with B_(s, W / 2): X.slats(s, W, H, tk, .1)
    with B_(s, W / 2, 0, .07): art(s, 'paint5', 1.8, 1.1, 2.2, BRASS())
    G.joists(s, tk, .6)
    graze(s, .5, W - .5, D, 1.2)
    with s.at(W / 2, D - 1.4): reception(s, 2.8, mat((.15, .25, .22), .3, tex='fingertile'), MARBLE()); flowers(s, -1, 0, 1.13, (.8, .5, .2), 1.3)
    for i in range(5): hang(s, 1.5 + i * .5, D - 1.6 + (i % 2) * .3, 2.5 + (i % 3) * .2, 'globe', 1.4)
    with s.at(.55, 3.0, rot=90): couch(s, 2.6, (.55, .3, .15))
    with s.at(1.8, 3.0): bistro(s, .45, .42, MARBLE(), BRASS())
    with s.at(2.9, 3.2, rot=-100): tub(s, (.6, .55, .45))
    with L_(s, 3.0): art(s, 'paint0', 1.8, 1.1, 1.9, tk)
    mat_floor(s, 2.0, 3.0, 2.4, 3.0, 'rug2'); G.floor_lamp(s, .5, 4.7)
    with R_(s, 4.5): rows(s, 3, 2.4, 5, tk, lambda a, b, y, z, g: X.books(s, a, b, y, z, g * .8), .3, None, True, .2)
    for y in (2, 4): hang(s, 2.2, y, 2.6, 'dome', 1.4, mat((.6, .45, .25), .8), .35)
    tree(s, 4.3, 1.3, 2.2); tree(s, .6, 6.3, 2.0); X.suitcase(s, 3.6, 5.6, 20)


@trade
def condo_lobby(s):
    W, H, D = s.W, s.H, s.D; st = stone((.55, .5, .44), .3, 'slabs', 1.3); dw = wood((.3, .2, .12))
    base(s, st, polished((.5, .47, .42), 'slabs', 1.2, .5), paint((.72, .71, .68)), back=dw, k=.9, lights=None)
    z = F.cove(s, .8, .35, None, 1.8); spots(s, 1.8, 1.8, z, x0=.2, x1=W - .2); sides(s, st, 1.2, 2.0)
    graze(s, 1, W - 1, D - .4, 1.5, z)
    with B_(s, W / 2): X.slats(s, W, H, dw, .12)
    for e in (-1.6, 1.6):
        with B_(s, W / 2 + e, 0, .08): lift(s, BRASS(), mat((.5, .4, .3), .3, 1))
    with B_(s, W / 2, 0, .08): art(s, 'paint0', 1.2, 1.6, 2.0, BLACK())
    mat_floor(s, 2.4, 4.2, 3.2, 3.6, 'rug2')
    with s.at(1.1, 4.2, rot=90): couch(s, 2.8, (.6, .57, .52), True)
    with s.at(2.5, 4.2): drum(s, .55, .38, MARBLE()); flowers(s, 0, 0, .38, (.8, .8, .75), 1.2)
    for y in (3.5, 4.9):
        with s.at(3.7, y, rot=-90): tub(s, (.35, .3, .26))
    chandelier(s, 2.5, 4.2, 3.0, .8, 2)
    with s.at(5.6, 6.4, rot=-30): reception(s, 2.2, st, MARBLE())
    with R_(s, 3.0, 0, .05): F.greenwall(s, 3.5, 3.0)
    with L_(s, 4.2, 0, .05): art(s, 'paint4', 2.2, 1.3, 2.2, BLACK())
    gate(s, 3, W / 2, 7.4, 1.0, mat((.4, .35, .3), .3, 1))


@trade
def condo_lobby_small(s):
    W, H, D = s.W, s.H, s.D
    base(s, stone((.55, .5, .44), .35, 'slabs'), polished((.45, .42, .38), 'granite', 1., .6, .12), k=.8, back=wood((.3, .2, .12)))
    F.cove(s, .5, .25, None, 1.5)
    with B_(s, 2.6): s.box(0, -.02, .3, .12, .04, 2.6, emit(.8, (1, .9, .75)), 0)
    with B_(s, 1.6): lift(s)
    with B_(s, 3.6): lift(s)
    with L_(s, 3.2):  # letterboxes
        s.box(0, -.15, .5, 3.2, .3, 1.6, STEEL())
        for x in steps(-1.6, 1.6, .32):
            for z in steps(.5, 2.1, .2): s.box(x, -.305, z - .09, .3, .01, .18, mat((.45, .42, .38), .35, .8), 0); s.box(x, -.312, z + .03, .2, .005, .02, BLACK(), 0)
    with R_(s, 3.0): art(s, 'paint3', 1.6, 1.1, 1.7, wood())
    with R_(s, 4.8): X.sign(s, 0, 1.6, .8, .8, 'notice')
    with s.at(W - .5, 3.0, rot=-90): bench(s, 2.0, (.3, .25, .2), False, wood())
    counter(s, 1.3, 5.6, 1.6, wood((.35, .25, .16)), MARBLE(), 30)
    tree(s, 4.4, 5.6, 1.8); tree(s, .6, .9, 1.6)
    s.box(W / 2, 1.2, 0, 2.4, 1.4, .01, carpet((.15, .15, .15)), 0)


# ---- further trades and second variants ----
@trade
def korean_grill(s):
    W, D = s.W, s.D; ow = wood((.5, .34, .2)); dw = darkwood((.12, .08, .05))
    base(s, mat((.42, .4, .38), .8, tex='concrete'), floorwood((.3, .2, .12)), paint((.08, .08, .08)), k=.6, lights=None, back=ow)
    X.tray(s, (2.5, .3, 3.0), (2.5, D))
    with s.at(.35, 3.2, rot=90): bench(s, 5.4, (.25, .12, .07), True, dw)
    with s.at(W - .35, 3.2, rot=-90): bench(s, 5.4, (.25, .12, .07), True, dw)
    for y in (1.3, 3.1, 4.9):
        for x in (1.25, W - 1.25):
            with s.at(x, y):
                four(s, 1.0, 1.1, .75, ow, dw); s.cyl(0, 0, .75, .2, .03, STEEL()); s.cyl(0, 0, .78, .17, .01, BLACK())
                for i in range(6): s.cyl(-.38 + (i % 2) * .76, -.35 + (i // 2) * .35, .75, .06, .04, WHITE(), .07, 10)
                s.lathe(0, 0, 1.35, [(.24, 0), (.2, .08), (.07, .18), (.07, s.H - 1.35)], mat((.55, .32, .2), .35, .8), 16)  # extractor
                s.cyl(0, 0, 1.34, .2, .01, emit(8, (1, .85, .65)))
                light(s, 0, 0, 1.3, 40, .3, col=(1, .88, .72))
            for e in (-.3, .3):
                with s.at(x + (.8 if x < 2 else -.8), y + e): G.low_stool(s, dw)
    with B_(s, 1.6): rows(s, 2.4, 1.2, 3, dw, stock(s, [(.1, .4, .15), (.1, .4, .15), (.4, .2, .05)], .1, .25, .3, 'bottle'), .25, None, True, 1.3)
    with s.at(3.9, D - .4): G.fridge(s, 1.2)
    with s.at(1.6, D - 1.0): bar(s, 2.4, .6, 1.0, dw, ow); till(s, .5, 0, 1.0)
    for y in (2.2, 4.0):
        with L_(s, y): art(s, 'paint5', 1.4, 1.0, 1.9, dw)
        with R_(s, y): art(s, 'paint5', 1.4, 1.0, 1.9, dw)


@trade
def reflexology(s):
    W, D = s.W, s.D; dw = darkwood((.16, .09, .05)); lea = leather((.25, .3, .38))
    base(s, mat((.55, .45, .35), .8, tex='wallcover'), floorwood((.3, .2, .12)), paint((.6, .55, .48)), k=.6, back=paint((.25, .18, .14)))
    F.cove(s, .5, .2, None, 1.4)
    def recliner():
        s.box(0, 0, .05, .7, .8, .4, lea, .06); s.box(0, -.6, .25, .55, .5, .15, lea, .05)
        with s.at(0, .35, .4, tilt=-25): s.box(0, 0, 0, .7, .2, .8, lea, .08); s.box(0, -.11, .55, .4, .02, .25, WHITE(), 0)
        for e in (-.4, .4): s.box(e, 0, .05, .15, .8, .55, lea, .05)
        s.cyl(0, -1.15, 0, .22, .2, wood(), .25, 16); s.cyl(0, -1.15, .2, .22, .005, mat((.3, .4, .4), .1), n=16)
        with s.at(0, -1.6): G.low_stool(s, dw)
    for y in (2.4, 3.5, 4.6, 5.7):
        with s.at(.6, y, rot=90): recliner()
    for y in (3.5, 4.6, 5.7):
        with s.at(W - .6, y, rot=-90): recliner()
    with B_(s, W / 2): art(s, 'paint5', 1.8, 1.3, 1.9, dw, .05)
    for x in (1.2, 3.8):
        with B_(s, x): curtain(s, .8, 2.8, (.45, .3, .22))
    counter(s, 3.9, 1.6, 1.4, dw, MARBLE(), -30, glow=True)
    with R_(s, 1.6): art(s, 'ad0', .7, 1.0, 1.9, dw, glow=.8)
    for y in (3, 5.1):
        with L_(s, y): X.sconce(s, 1.9, 1.5)
    tree(s, .6, 1.0, 1.6); hang(s, W / 2, 3.5, 2.6, 'drum', 1.2, r=.3)


@trade
def clan_hall(s):
    W, D = s.W, s.D; dw = G.ROSEWOOD()
    base(s, lime((.72, .68, .6)), G.TILE(2, .35), mat((.3, .2, .12), .6, tex='planks'), k=.8, lights='tube')
    G.joists(s, dw, .7); G.dado(s, 1.2, dw, G.TEAK())
    with s.at(W / 2, 3.4):
        slab(s, 1.3, 3.6, dw, dw, .78, .06)
        for y in (-1.3, -.45, .45, 1.3):
            for e in (-1, 1):
                s.prop('chinese_armchair', e * 1.0, y, rot=-90 * e, h=1.0)
                G.cup(s, e * .4, y, .78)
    with B_(s, W / 2):
        plaque(s, 2.8, 2.75, 11); art(s, 'paint5', 1.6, 1.1, 1.75, dw, .05)
        for e in (-1.4, 1.4):
            with s.at(e, 0): G.scroll(s, 1.75, 1.3)
    s.prop('chinese_console_table', W / 2, D - .35, h=.9)
    for e in (-.5, .5): s.prop('antique_ceramic_vase_01', W / 2 + e, D - .35, .9, h=.4)
    for y in (1.8, 3.2, 4.6, 6.0):
        with L_(s, y): frame(s, 'art2' if y < 4 else 'art5', .6, .75, 2.0, dw)
        with R_(s, y): frame(s, 'art5' if y < 4 else 'art2', .6, .75, 2.0, dw)
    fan_(s, W / 2, 3.4, .1, dw); G.lantern(s, 1.2, 1.0, 2.6); G.lantern(s, 3.8, 1.0, 2.6)


@trade
def craft_shop(s):
    W, D = s.W, s.D; tk = G.TEAK()
    base(s, lime((.7, .64, .55)), mat((.45, .25, .16), .5, tex='terracotta'), paint((.6, .56, .5)), k=.8, lights='tube')
    pal = [(.15, .25, .5), (.7, .68, .62), (.5, .15, .1), (.2, .4, .35), (.6, .45, .15), (.15, .12, .1)]
    def ware(a, b, y, z, g):
        for x in steps(a, b, .24):
            m = mat(s.pick(pal), .3); h = g * s.u(.55, .95); q = s.rng.randrange(3)
            if q == 0: s.lathe(x, y, z, [(.05, 0), (.1, h * .5), (.05, h)], m, 10)
            elif q == 1: [s.cyl(x, y, z + i * .04, .06, .05, m, .1, 10) for i in range(3)]
            else: s.box(x, y, z, .18, .18, h * .7, m, .01); s.box(x, y - .092, z + h * .2, .1, .005, h * .3, GOLD(), 0)
    walls(s, ware, tk, 2.4, 6, .35, .1, tk, True, L=(3.5, 6.2), R=(3.5, 6.2), B=(W / 2, 4.2))
    with s.at(W / 2, 3.2):
        s.box(0, 0, 0, 1.2, 3.0, .75, tk); s.box(0, 0, .75, .5, 2.6, .35, tk)
    for r, x in ((90, W / 2 + .42), (-90, W / 2 - .42)):
        with s.at(x, 3.2, rot=r): ware(-1.45, 1.45, 0, .75, .3); ware(-1.25, 1.25, .3, 1.1, .35)
    for i in range(8):  # paper parasols and fans overhead
        x, y = 1.3 + (i % 2) * 2.4, 1.2 + (i // 2) * 1.4
        s.rod((x, y, 2.8), (x, y, s.H), .005, BLACK(), 4); s.cyl(x, y, 2.7, .32, .16, mat(s.pick(pal[:1] + pal[2:5]), .7), .02, 16)
    for x in (1.0, 4.0): s.prop('antique_ceramic_vase_01', x, .7, h=.6); s.prop('wicker_basket_02', x, 5.6, h=.4)
    with B_(s, W / 2): plaque(s, 2.4, 2.9, 12)


@trade
def tcm_modern(s):
    W, D = s.W, s.D; ow = wood((.5, .35, .2)); gr = (.05, .25, .15)
    base(s, paint((.74, .72, .66)), tile((.6, .58, .54)), k=.9, lights='line', back=paint(gr))
    f = stock(s, [(.6, .45, .1), (.5, .08, .06), gr], .14, .22, .2)
    jars = stock(s, [(.6, .5, .3), (.4, .2, .1), (.7, .65, .5)], .18, .26, .3, 'round')
    walls(s, f, ow, 2.2, 6, .35, .2, None, True, L=(3.6, 5.6), R=(3.6, 5.6))
    with B_(s, W / 2): rows(s, 4.2, 1.3, 3, ow, jars, .35, None, True, 1.1); plaque(s, 2.4, 2.85, 12, .6)
    with s.at(W / 2, D - 1.2): case(s, 3.4, lacquer(gr), lambda a, b, z: trays(s, a, b, 0, z, [(.7, .62, .45), (.55, .42, .25), (.6, .15, .08)]))
    for x, y in ((2.0, 2.0), (3.0, 3.6)):
        with s.at(x, y):
            s.box(0, 0, 0, 1.2, .8, .7, ow); f(-.6, .6, -.22, .7, .3); s.box(0, .15, .7, 1.0, .4, .3, ow); jars(-.5, .5, .15, 1.0, .3)
    with s.at(3.9, 1.0, rot=-20): stand(s, 'ad4')


@trade
def goldsmith_white(s):
    W, D = s.W, s.D; wh = lacquer((.75, .73, .7)); body = lacquer((.5, .05, .05))
    base(s, paint((.76, .75, .72)), polished((.65, .63, .6), 'bigtile', 1., .5, .1), k=1.0, lights='line', back=paint((.45, .05, .05)))
    necks = lambda a, b, y, z, g: [bust(s, x, y, z, (.7, .65, .58)) for x in steps(a, b, .32)]
    with L_(s, 3.5): s.box(0, -.2, 0, 5.4, .4, .8, wh); rows(s, 5.4, 1.4, 3, wh, necks, .3, felt((.1, .08, .08)), True, .9)
    with B_(s, W / 2): rows(s, 4, 1.2, 3, GOLD(), necks, .3, felt((.6, .55, .48)), True, 1.1); plaque(s, 2.4, 2.8, 13, .6)
    with R_(s, 2.2): art(s, 'ad1', 1.2, 1.8, 1.6, GOLD(), glow=1.2)
    with R_(s, 4.6): rows(s, 2.4, 1.4, 3, wh, necks, .3, felt((.1, .08, .08)), True, .9)
    with s.at(1.4, 3.6, rot=90): case(s, 4.4, wh, lambda a, b, z: gems(s, a, b, z))
    with s.at(3.2, D - 1.3): case(s, 2.8, body, lambda a, b, z: gems(s, a, b, z))
    for y in (2.4, 4.0):
        with s.at(3.4, y): case(s, 1.2, wh, lambda a, b, z: gems(s, a, b, z), .8)
    for y in (2.5, 4, 5.2):
        with s.at(2.05, y): perch(s, (.6, .55, .5), .6, CHROME())


@trade
def bakery_cafe(s):
    W, D = s.W, s.D; dk = lacquer((.06, .12, .1)); ow = wood((.45, .3, .18))
    base(s, mat((.7, .68, .64), .3, tex='tiles', scale=.4), floorwood((.35, .24, .15)), paint((.12, .12, .12)), k=.7, lights=None)
    with L_(s, 3.8): s.box(0, -.3, 0, 4, .6, .9, ow)
    with s.at(1.6, 3.8, rot=90):
        case(s, 3.6, dk, lambda a, b, z: [s.prop('croissant' if i % 2 else 'strawberry_chocolate_cake', x, 0, z, s.u(0, 360), h=.1 if i % 2 else .14) for i, x in enumerate(steps(a, b, .28))], .7, .8, .45)
    with L_(s, 3.8):
        rows(s, 4, 1.0, 3, ow, lambda a, b, y, z, g: [loaf(s, x, y, z, 1.3) for x in steps(a, b, .3)], .3, None, True, 1.3)
        frame(s, 'chalk', 2.4, .7, 2.8)
    with s.at(W - .35, 3.2, rot=-90): bench(s, 5, (.5, .3, .12), True, ow)
    for y in (1.4, 2.8, 4.2, 5.4):
        with s.at(4.0, y): bistro(s, .35, .75, MARBLE()); cupset(s, .1, 0)
        with s.at(3.4, y, rot=90): X.chair(s, ow)
        hang(s, 4.0, y, 2.2, 'dome', 1.6, BRASS(), .2); hang(s, 1.6, y + .4, 2.3, 'bulb', 2.0)
    with B_(s, W / 2):
        s.box(0, -.3, 0, 4, .6, .95, STEEL()); espresso(s, -.8, -.3, .95); s.box(1.0, -.3, .95, 1.2, .6, .9, STEEL()); s.box(1.0, -.61, 1.2, .9, .01, .4, emit(1.5, (1, .6, .25)), 0)
        plaque(s, 3.2, 2.6, 4, .6)
    with R_(s, 3.5): art(s, 'paint0', 1.4, 1.0, 1.9, ow)


@trade
def barber(s):
    W, D = s.W, s.D; dw = darkwood((.14, .08, .05)); lea = leather((.35, .1, .06))
    base(s, mat((.35, .2, .14), .8, tex='brick'), mat((.35, .35, .35), .35, tex='check', con=.6, scale=1.5), paint((.1, .1, .1)), k=.7, lights=None, back=paint((.08, .14, .12)))
    with L_(s, 3.6):
        s.box(0, -.25, 0, 5.4, .5, .9, dw); s.box(0, -.25, .9, 5.4, .55, .04, MARBLE())
        for x in (-1.8, 0, 1.8):
            s.box(x, -.03, 1.1, .9, .05, 1.2, BRASS()); s.box(x, -.06, 1.15, .8, .01, 1.1, mirror(), 0)
            for e in (-.6, .6): s.cyl(x + e, -.1, 1.6, .04, .3, emit(15, (1, .9, .75)), n=8)
            stock(s, SPIRIT, .08, .18, .5, 'bottle')(x - .4, x, -.2, .94, .3)
            with s.at(x, -1.2, rot=180):
                s.cyl(0, 0, 0, .3, .04, CHROME()); s.cyl(0, 0, 0, .08, .45, CHROME()); s.box(0, 0, .45, .55, .55, .15, lea, .05); s.box(0, .27, .55, .55, .12, .7, lea, .05)
                s.box(0, .3, 1.28, .3, .08, .15, lea, .03); s.box(0, -.5, .15, .4, .2, .03, CHROME())
                for e in (-.32, .32): s.box(e, 0, .65, .08, .5, .08, lea, .03)
            light(s, x, -1.2, 2.8, 120, .6)
    with s.at(W - .55, 3.8, rot=-90): couch(s, 2.6, (.2, .12, .07))
    for y in (3.0, 4.6):
        with R_(s, y): frame(s, 'art2', .9, 1.1, 1.9)
    with B_(s, W / 2): rows(s, 3.6, 1.2, 3, dw, stock(s, SPIRIT, .1, .2, .5, 'bottle'), .25, None, True, 1.2); plaque(s, 3, 2.8, 4, .6)
    counter(s, 4.1, 1.4, 1.2, dw, MARBLE(), -60)
    for y in (1.8, 3.6, 5.4): hang(s, 2.6, y, 2.5, 'cone', 2.0, BLACK(), .25)


@trade
def dried_goods(s):
    W, D = s.W, s.D; dw = G.ROSEWOOD()
    base(s, lime((.7, .66, .58)), tile((.5, .46, .4), .35, 'tiles'), paint((.62, .6, .56)), k=.8, lights='tube')
    dry = [(.6, .45, .25), (.25, .12, .06), (.65, .2, .06), (.75, .7, .55), (.4, .3, .15)]
    jars = stock(s, dry, .22, .3, .5, 'round')
    with R_(s, 3.6): s.box(0, -.25, 0, 5.6, .5, .7, dw); rows(s, 5.6, 1.8, 5, dw, jars, .35, dw, True, .8)
    with B_(s, W / 2): rows(s, 4.4, 2.2, 6, dw, stock(s, dry, .16, .26, .3), .35, dw, True, .2); plaque(s, 2.4, 2.85, 10)
    with s.at(1.0, 3.2, rot=90):  # stepped bins
        for i in range(3):
            y = (i - 1) * .45; h = .5 + i * .3; s.box(0, y, 0, 4.6, .45, h, G.TEAK())
            for x in steps(-2.3, 2.3, .46):
                s.box(x, y, h, .44, .43, .08, G.TEAK(), 0); s.blob(x, y, h + .08, .2, .19, .08, mat(s.pick(dry), .9, tex='cfloor'), 10)
    with L_(s, 3.2, 1.7): rows(s, 4.6, .9, 2, dw, jars, .3, dw)
    with s.at(3.0, D - 1.2): case(s, 2.4, dw, lambda a, b, z: trays(s, a, b, 0, z, dry))
    for y in steps(1.2, 5, .5):
        s.rod((2.0, y, 3.0), (2.0, y, 2.75), .005, BLACK(), 4); s.blob(2.0, y, 2.6, .1, .13, .18, mat(s.pick(dry), .7), 8)
    s.rod((2.0, 1.0, 3.0), (2.0, 5.2, 3.0), .01, STEEL(), 6)
    for i in range(4):
        x, y = 3.0 + (i % 2) * .7, 1.6 + (i // 2) * .9
        s.cyl(x, y, 0, .25, .5, wood((.5, .38, .22)), .32, 14); s.blob(x, y, .5, .3, .3, .1, mat(dry[i], .9, tex='cfloor'), 12)


@trade
def pub(s):
    W, D = s.W, s.D; tk = wood((.35, .2, .1)); gr = paint((.06, .16, .12))
    base(s, gr, mat((.3, .2, .12), .45, tex='planks'), paint((.1, .1, .1)), k=.5, lights=None)
    G.dado(s, 1.1, tk, tk); beams(s, tk, 1.6, .2)
    bt = stock(s, SPIRIT, .11, .28, .6, 'bottle')
    with B_(s, W / 2): s.box(0, -.02, 1.1, 4, .02, 1.2, emit(.6, (1, .7, .4)), 0); rows(s, 4, 1.2, 3, tk, bt, .25, None, False, 1.1)
    with s.at(W / 2, D - 1.4):
        bar(s, 4.2, .7, 1.08, tk, darkwood(), True)
        for i in range(6): s.cyl(-.6 + i * .2, .1, 1.08, .025, .4, BRASS(), n=8)
        for x in (-1.5, -.5, .5, 1.5):
            with s.at(x, -.7): perch(s, (.1, .25, .15), .75)
    for x, y in ((1.1, 1.5), (3.9, 1.8), (1.2, 3.6), (3.8, 3.9)):
        with s.at(x, y):
            bistro(s, .4, 1.0, tk); around(s, 3, .7, lambda: perch(s, (.2, .12, .06), .72), s.u(0, 90))
            for i in range(2): s.cyl(.15 * i - .1, 0, 1.0, .04, .16, mat((.7, .4, .08), .2), n=8)
        hang(s, x, y, 2.3, 'dome', 2.2, mat((.05, .2, .12), .4), .25)
    with L_(s, 2.6): screen(s, 1.6, 2.1, 'screen3')
    with R_(s, 2.8): screen(s, 1.6, 2.1, 'screen1')
    with L_(s, 4.8): frame(s, 'chalk', 1.2, .9, 1.9, tk)


@trade
def noodle_house(s):
    W, D = s.W, s.D; ow = wood((.55, .4, .25))
    base(s, mat((.7, .7, .68), .3, tex='tiles', scale=.5), tile((.4, .4, .4), .35, 'terrazzo'), paint((.65, .65, .63)), k=.9, lights='line')
    G.dado(s, 1.0, ow)
    for y in (1.3, 2.9, 4.5):
        for x in (1.1, 3.9):
            with s.at(x, y):
                four(s, 1.2, .7, .75, ow); X.caddy(s, 0, 0, .75)
                for e in (-1, 1):
                    for q in (-.3, .3):
                        with s.at(q, e * .58): G.low_stool(s, ow)
                        if s.chance(.6): X.meal(s, q, e * .18)
    with s.at(W / 2, D - .95): G.stall(s, 4.6, 1, mat((.6, .12, .08), .4))
    for y in (2.1, 3.7):
        with L_(s, y): frame(s, 'menu2', 1.3, .5, 1.9)
        with R_(s, y): frame(s, 'menu0', 1.3, .5, 1.9)
    with L_(s, 5.2): G.aircon(s)


@trade
def dessert_cafe(s):
    W, D = s.W, s.D; acc = (.55, .36, .2); ow = wood((.6, .48, .35))
    base(s, paint((.74, .7, .64)), tile((.6, .58, .55), .3, 'terrazzo'), k=.9, back=paint((.2, .12, .08)))
    with s.at(W / 2, D - 1.6):
        case(s, 3.8, lacquer(acc), lambda a, b, z: trays(s, a, b, 0, z, [(.8, .7, .6), (.8, .45, .5), (.4, .6, .3), (.3, .18, .1), (.85, .7, .3)]), .7, .8, .4)
    with B_(s, W / 2): menus(s, 4, 2.4, 3, 2)
    with s.at(.35, 2.8, rot=90): bench(s, 4.4, acc, True, ow)
    for y in (1.4, 2.8, 4.2):
        with s.at(1.1, y): bistro(s, .35, .75, MARBLE(), BRASS()); cupset(s, 0, .1)
        with s.at(1.75, y, rot=-90): seat(s, (.6, .55, .5), BRASS())
        hang(s, 1.1, y, 2.3, 'globe', 1.3)
    for y in (1.8, 3.6): two(s, 3.8, y, MARBLE(), lambda: seat(s, acc, BRASS()))
    with R_(s, 2.7): art(s, 'ad0', 1.0, 1.5, 1.8, glow=1)
    with L_(s, 2.8, 1.6): rows(s, 3, .5, 1, ow, lambda a, b, y, z, g: run(s, a, b, y, z, g, [acc, (.7, .7, .7)], 'cup', .2, .15), .25)


MEAT = [(.3, .04, .015), (.38, .08, .02), (.2, .035, .015), (.45, .16, .04), (.5, .3, .12)]
LACQ = lambda: lacquer((.42, .015, .01), .3)
GILT = lambda: mat((1., .62, .12), .3, .3)


def meat_tray(s, x, y, z, w=.4, d=.3, tilt=20):
    """Steel tray of sliced bak kwa, coins, floss or sausages."""
    kind, c = s.rng.randrange(4), s.pick(MEAT[:4])
    m = mat(c, .3); m2 = mat(tuple(v * .7 for v in c), .35)
    with s.at(x, y, z + .05, tilt=tilt):
        s.box(0, 0, 0, w, d, .02, STEEL(), 0)
        for i in range(4 if kind == 0 else 6 if kind == 1 else 3):
            for j in range(3 if kind != 1 else 4):
                if kind == 0:  # overlapping slices
                    s.box((i - 1.5) * w / 4.2, (j - 1) * d / 3.2, .02 + i * .004, w / 3.6, d / 3.5, .012, m if (i + j) % 2 else m2, 0)
                elif kind == 1:  # coins
                    s.cyl((i - 2.5) * w / 6.3, (j - 1.5) * d / 4.3, .02, w / 14, .015, m if (i + j) % 2 else m2, n=8)
                elif kind == 2:  # floss
                    s.blob((i - 1) * w / 3.3, (j - 1) * d / 3.3, .03, w / 6.5, d / 6.5, .04, mat(MEAT[4] if j % 2 else MEAT[3], .9, tex='cfloor'), 8)
                else:  # sausages
                    for e in (-.025, .025): s.rod(((i - 1) * w / 3.2 + e, (j - 1.45) * d / 3.1, .035), ((i - 1) * w / 3.2 + e, (j - .55) * d / 3.1, .035), .016, m, 6)
    s.box(x, y - d / 2 - .04, z - .04, .1, .005, .04, WHITE(), 0)


def meat_case(s, w):
    """Red and gold counter carrying a lit glass case with two tiers of trays."""
    red, d = LACQ(), .75
    s.box(0, 0, 0, w, d, .75, red); s.box(0, 0, .75, w + .04, d + .04, .04, STEEL())
    for x in steps(-w / 2, w / 2, .6):
        s.box(x, -d / 2 - .005, .12, .46, .01, .5, GILT(), 0); s.box(x, -d / 2 - .012, .17, .36, .01, .4, red, 0); s.box(x, -d / 2 - .02, .3, .14, .01, .14, GILT(), 0)
    s.box(0, d / 2 - .02, .79, w - .04, .02, .6, emit(.35, (1, .7, .4)), 0)
    for j in range(2):
        z, y = .82 + j * .26, -.14 + j * .2
        if j: s.box(0, y, z - .02, w - .06, .32, .02, STEEL(), 0)
        for x in steps(-w / 2 + .05, w / 2 - .05, .44): meat_tray(s, x, y, z, .4, .28)
    s.box(0, -.2, 1.36, w - .1, .03, .012, emit(10, (1, .85, .65)), 0)
    light(s, 0, -.3, 1.36, 16 * w, w * .9, .15, (1, .85, .65), (0, .5, -1))
    s.box(0, 0, .79, w, d, .6, glass(), 0)
    for e in (-1, 0, 1): s.box(e * w / 2, -d / 2, .79, .02, .02, .6, GILT(), 0)
    s.box(0, -d / 2, 1.39, w, .025, .025, GILT(), 0)


@trade
def bak_kwa(s):
    W, H, D = s.W, s.H, s.D; red = LACQ(); cream = lacquer((.7, .55, .35))
    base(s, paint((.72, .6, .42)), polished((.55, .48, .38), 'bigtile', 1., .5, .12), paint((.7, .62, .5)), k=.9, lights='spot', back=paint((.4, .02, .015)))
    gift = [(.5, .02, .015), (.75, .42, .05), (.5, .02, .015), (.8, .65, .4)]

    def packs(a, b, y, z, g):
        c, kind = s.pick(gift), s.rng.randrange(3)
        for i, x in enumerate(steps(a, b, .17)):
            if i % 4 == 0: c, kind = s.pick(gift), s.rng.randrange(3)
            m, hh = mat(c, .35), min(g, .24)
            if kind == 0:  # gift box with a gold band
                s.box(x, y, z, .15, .14, hh, m, 0); s.box(x, y - .072, z + hh * .55, .15, .004, .04, GOLD(), 0)
            elif kind == 1:  # tin
                s.cyl(x, y, z, .07, hh * .8, m, n=10); s.cyl(x, y, z + hh * .8, .072, .02, GOLD(), n=10); s.cyl(x, y, z + hh * .3, .072, .06, cream, n=10)
            else:  # vacuum pack showing the meat
                s.box(x, y, z, .14, .03, hh, m, 0); s.box(x, y - .017, z + .04, .1, .004, hh * .6, mat(MEAT[i % 3], .3), 0)

    for fr in (L_, R_):
        with fr(s, 3.6):
            s.box(0, -.22, 0, 5.6, .44, .7, red); s.box(0, -.23, .7, 5.6, .46, .04, GILT(), 0)
            rows(s, 5.6, 1.5, 4, GILT(), packs, .3, cream, True, .8)
            s.box(0, -.15, 2.35, 5.6, .3, .45, red, 0)
            for x in np.arange(-2.8, 2.81, 1.4): s.box(x, -.17, .74, .06, .34, 1.6, red, 0)
    with B_(s, W / 2):
        plaque(s, 2.6, 2.8, 10, 1.0)
        rows(s, 4.2, .9, 2, GILT(), packs, .25, cream, True, 1.45)
        s.box(0, -.35, 0, 4.4, .7, .9, STEEL())
        for x in (-1.2, 0, 1.2):  # grills under a hood
            s.box(x, -.4, .9, 1.0, .5, .08, BLACK(), 0); s.box(x, -.4, .98, .9, .42, .01, emit(1.5, (1, .35, .08)), 0)
            for k in range(5): s.box(x - .36 + k * .18, -.4, .99, .15, .34, .012, mat(MEAT[k % 3], .3), 0)
        light(s, 0, -.5, 1.4, 60, 4, .4, (1, .85, .65))
    with s.at(1.9, 2.6): meat_case(s, 2.3)
    with s.at(3.5, 4.4): meat_case(s, 1.8)
    with s.at(1.2, 4.8): bar(s, 1.2, .6, 1.0, red, GOLD()); till(s, 0, 0, 1.0)
    with s.at(3.9, 1.8):
        s.box(0, 0, 0, .9, .6, .7, red); s.box(0, 0, .7, .94, .64, .03, GOLD(), 0)
        for j in range(3):
            for i in range(4 - j): s.box((i - (3 - j) / 2) * .2, 0, .73 + j * .1, .18, .3, .095, mat(gift[(i + j) % 2], .35), 0); s.box((i - (3 - j) / 2) * .2, -.152, .76 + j * .1, .18, .004, .03, GOLD(), 0)
    for x, y in ((1.4, 2.3), (2.5, 2.3), (3.5, 4.1)): hang(s, x, y, 2.3, 'dome', 1.1, GILT(), .18)


def sizes():
    src = open(os.path.join(HERE, '../../rooms/catalog.ts')).read()
    return {m[0]: tuple(map(float, m[1:])) for m in re.findall(r"\['([a-z-]+)', ([\d.]+), ([\d.]+), ([\d.]+),", src)}


if __name__ == '__main__':
    X.install()
    args = sys.argv[sys.argv.index('--') + 1:]
    out, res, spp = args[0], int(args[1]), int(args[2])
    os.makedirs(out, exist_ok=True); S = sizes()
    for name in args[3:] or list(ROOMS):
        p = f'{out}/{name}.hdr'
        if os.path.exists(p) and not args[3:]: continue
        t0 = time.time(); kit.reset()
        s = Scene(*S[name], name); s.kind, s.v = name, 0
        ROOMS[name](s); kit.render(s, p, res, spp)
        print(f'ROOM {name} {time.time() - t0:.1f}s', flush=True)
