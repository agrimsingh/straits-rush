"""Layouts that differ in the kit room library from the shared renders: furnished lobbies, a rebuilt bakery and hotel
reception, and fixes to prints. roomslices.py renders these rooms afresh."""
import math
import numpy as np
import dress as X, furniture as F, heritage as G, local, local2, local3, trades
from kit import mat, emit, glass
from furniture import MARBLE
from pieces import *
from trades import art, base, tile, menus, plaque, pic, arrange
from local3 import wallfan

# Rooms seen only upstairs or left bare keep a single image.
SKIP = ('plant-', 'dark-', 'meeting-', 'hotel-business', 'hotel-classic', 'hotel-twin', 'hotel-grand', 'vacant', 'office-', 'open-')
BUILD = {k: getattr(m, 'plantroom' if k == 'plant' else k.replace('-', '_')) for m, ks in (
    (local, ('office', 'office-open', 'meeting', 'lobby', 'shop')), (local2, ('cafe', 'restaurant', 'hotel', 'plant', 'dark')),
    (local3, ('home', 'kopitiam'))) for k in ks}
# Campaign advert each trade shows.
ADVERT = {'goldsmith': 'ad1', 'goldsmith-white': 'ad1', 'drinks-kiosk': 'ad5', 'dessert-cafe': 'ad6', 'reflexology': 'ad4', 'fast-food': 'ad7'}
WARM = (1, .82, .6)


# ---- bakery ----
CRUST = [(.55, .27, .08), (.42, .19, .06), (.66, .42, .17), (.3, .14, .06), (.7, .55, .32)]


def bun(s, x, y, z, kind, c):
    m = mat(c, .55)
    if kind == 0:  # glazed bun
        s.blob(x, y, z + .03, .055, .055, .038, mat(c, .35), 8); s.blob(x, y, z + .062, .02, .02, .01, mat((.8, .7, .5), .8), 8)
    elif kind == 1:  # long roll
        s.blob(x, y, z + .028, .085, .035, .032, m, 8)
    elif kind == 2:  # loaf
        s.box(x, y, z, .12, .09, .07, m, .02); s.blob(x, y, z + .07, .06, .045, .025, mat(tuple(v * .75 for v in c), .5), 8)
    elif kind == 3:  # tart
        s.cyl(x, y, z, .04, .03, m, .05, 10); s.cyl(x, y, z + .03, .04, .006, mat((.85, .6, .15), .3), n=10)
    elif kind == 4:  # iced bun
        s.blob(x, y, z + .03, .055, .055, .036, m, 8); s.blob(x, y, z + .045, .05, .05, .028, mat(s.pick([(.12, .06, .04), (.85, .8, .75), (.8, .45, .5)]), .4), 8)
    else:  # croissant
        s.prop('croissant', x, y, z, s.u(-30, 30), k=.8)


def tray(s, x, y, z, w=.42, d=.3, tilt=14):
    kind, c = s.rng.randrange(6), s.pick(CRUST)
    with s.at(x, y, z + .03, tilt=tilt):
        s.box(0, 0, 0, w, d, .015, mat((.1, .09, .08), .4), 0)
        nx = 2 if kind in (1, 2) else 3
        for i in range(nx):
            for j in range(2): bun(s, (i - (nx - 1) / 2) * w / nx, (j - .5) * d / 2, .015, kind, c)
    s.box(x, y - d / 2 - .03, z - .03, .1, .005, .045, WHITE(), 0)


def bread_case(s, w):
    """Lit glass case with three stepped tiers of small breads."""
    ow = wood((.55, .4, .25)); d = .8
    s.box(0, 0, 0, w, d, .62, ow); s.box(0, -.005, 0, w, d, .08, BLACK(), 0)
    for x in np.arange(-w / 2 + .06, w / 2, .08): s.box(x, -d / 2 - .004, .1, .012, .01, .5, wood((.4, .28, .16)), 0)
    s.box(0, d / 2 - .02, .62, w - .04, .02, .85, emit(.5, (1, .8, .55)), 0)
    for j in range(3):
        z, y = .64 + j * .27, -.2 + j * .17
        s.box(0, y, z - .02, w - .06, .34, .02, wood((.5, .35, .2)), 0)
        for x in steps(-w / 2 + .05, w / 2 - .05, .46): tray(s, x, y, z, .42, .28, 22)
        s.box(0, y - .1, z + .25, w - .1, .02, .01, emit(8, WARM), 0)
        light(s, 0, y - .25, z + .3, 14 * w, w * .9, .1, WARM, (0, .6, -1))
    s.box(0, 0, .62, w, d, .86, glass(), 0)
    for e in (-1, 0, 1): s.box(e * w / 2, -d / 2, .62, .02, .02, .86, STEEL(), 0)
    for y in (-d / 2, d / 2): s.box(0, y, 1.48, w, .02, .02, STEEL(), 0)


def bakery(s):
    W, H, D = s.W, s.H, s.D; ow = wood((.5, .35, .2)); dw = darkwood((.14, .08, .05))
    base(s, paint((.72, .66, .56)), tile((.5, .46, .4)), paint((.7, .66, .6)), k=.7, lights=None, back=mat((.62, .6, .56), .25, tex='tiles', scale=.5))
    for y in (2.0, 4.4): s.span(0, y - .12, H - .25, W, y + .12, H, dw, 0)
    spots(s, 1.1, 1.6)
    bread = lambda a, b, y, z, g: [tray(s, x, y, z) for x in steps(a, b, .46)]
    with L_(s, 3.6): s.box(0, -.25, 0, 5.6, .5, .6, ow); rows(s, 5.6, 1.5, 4, ow, bread, .4, dw, True, .7)
    with R_(s, 4.6): s.box(0, -.25, 0, 3.6, .5, .6, ow); rows(s, 3.6, 1.5, 4, ow, bread, .4, dw, True, .7)
    with R_(s, 1.6): art(s, 'ad6', .9, 1.35, 1.7, glow=.9)
    with s.at(2.9, 3.2): bread_case(s, 2.8)
    with s.at(4.55, 3.2): bar(s, .5, .8, 1.0, ow, MARBLE()); till(s, 0, 0, 1.0)
    with s.at(2.9, 3.4):
        plaque(s, 2.7, 2.6, 4, 1.2); s.box(0, .03, 2.4, 2.8, .06, .4, BLACK(), 0)
        for e in (-1, 1): s.rod((e, .03, 2.8), (e, .05, H), .01, BLACK(), 6)
    with B_(s, W / 2):
        s.box(0, -.35, 0, 4.6, .7, .9, STEEL())
        for x in (-1.4, -.2): s.box(x, -.35, .9, 1.0, .6, .9, STEEL()); s.box(x, -.66, 1.05, .8, .01, .5, emit(1.2, (1, .6, .25)), 0)
        with s.at(1.4, 0): rows(s, 1.6, 1.3, 4, STEEL(), bread, .4, None, False, 1.0)
    for x in (1.9, 2.9, 3.9): hang(s, x, 2.5, 2.45, 'dome', 1.0, BRASS(), .2)
    with s.at(1.0, 1.6):
        four(s, .8, .6, .8, ow, dw)
        for x in (-.2, .2): s.prop('wicker_basket_01', x, 0, .8, h=.12); bun(s, x, 0, .86, 1, CRUST[0]); bun(s, x, .06, .88, 0, CRUST[1])


# ---- hotel reception ----
def carved_desk(s, w):
    """Dark reception desk with deeply carved panels between pilasters."""
    dw = mat((.02, .014, .01), .6, tex='walnut'); relief = mat((.03, .022, .016), .8, tex='stonewall', con=1, scale=.6, bump=1.5)
    s.box(0, 0, 0, w, .8, 1.1, dw); s.box(0, -.03, 1.1, w + .1, .9, .07, polished((.08, .08, .08), 'marble'), .01)
    s.box(0, -.42, 0, w, .06, .12, dw)
    n = round(w / .8)
    for i in range(n + 1): s.box(-w / 2 + i * w / n, -.43, 0, .1, .1, 1.1, dw)
    for x in steps(-w / 2, w / 2, w / n):
        pw = w / n - .14
        s.box(x, -.405, .16, pw, .02, .88, relief, 0)
        for j in range(26):  # chisel facets
            with s.at(x + s.u(-.4, .4) * pw, -.42, s.u(.22, .95), roll=s.u(-40, 40)): s.box(0, 0, 0, s.u(.05, .12), s.u(.02, .05), s.u(.04, .1), relief if j % 3 else dw, 0)
    s.box(0, -.47, 1.08, w - .1, .02, .012, emit(10, WARM), 0)
    light(s, 0, -.75, 1.25, 2 * w, w, .1, WARM, (0, .5, -1))
    for e in (-.8, .8):
        with s.at(e, .25, rot=180): X.monitor(s, 0, 0, 1.17)


def hotel_lobby(s):
    W, H, D = s.W, s.H, s.D
    dw = darkwood((.16, .09, .05)); st = stone((.42, .38, .33), .35, 'slabs', 1.4, .8)
    base(s, st, polished((.3, .27, .24), 'slabs', 1.3, .6), paint((.6, .56, .5)), back=dw, k=.8, lights=None)
    z = F.cove(s, .9, .4, dw, 1.6); spots(s, 1.6, 2.0, z, x0=.2, x1=W - .2)
    sides(s, st, 1.4, 1.1)
    for fr in (L_, R_):
        for y in (1.2, 5.0, 8.6):
            with fr(s, y): s.box(0, -.2, 0, .7, .4, H, dw); s.box(0, -.41, 2.2, .08, .04, .9, emit(8, WARM), 0); light(s, 0, -.7, 2.6, 60, .3, 1, WARM, (0, -1, 0))
    with B_(s, W / 2):
        X.slats(s, W, H, dw, .12)
        s.box(0, -.1, 1.5, 4.4, .06, 2.3, BRASS()); s.box(0, -.14, 1.58, 4.24, .04, 2.14, emit(.7, (1, .8, .55)), 0)
        for i in range(70):  # scattered calligraphy strokes on the lit screen
            cx, cz = -1.8 + (i % 10) * .4, 1.9 + (i // 10) * .26
            if abs(cx) < .7 and 2.2 < cz < 3.2: continue
            with s.at(cx + s.u(-.08, .08), -.17, cz, roll=s.pick([0, 80, 20, -30])): s.box(0, 0, 0, s.u(.08, .2), .01, .03, BLACK(), 0)
        with s.at(0, -.2, 2.7, tilt=90): s.cyl(0, 0, 0, .45, .05, BLACK(), n=32); s.cyl(0, 0, .05, .3, .01, BRASS(), n=32); s.cyl(0, 0, .06, .26, .01, BLACK(), n=32)
        light(s, 0, -.6, 2.6, 250, 4, 2, WARM, (0, -1, -.3))
    graze(s, 1, W - 1, D - .4, 1.4, z)
    with s.at(W / 2, D - 3.2):
        carved_desk(s, 4.0); arrange(s, -1.6, 0, 1.17, (.7, .12, .1), 1.4); lamp(s, 1.6, 0, 1.17, 1.4)
    for i in range(9):  # cluster of warm pendants over the desk
        a = i * 2.4; r = .3 + 1.3 * (i / 9) ** .5
        hang(s, W / 2 + r * math.cos(a) * 1.3, D - 3.6 + r * math.sin(a) * .6, 2.7 + (i * 7 % 5) * .22, 'drum' if i % 3 else 'globe', 1.6, r=.2)
    light(s, W / 2, D - 4.0, 2.6, 100, 3, 1, WARM)
    for x, r in ((1.5, 90), (W - 1.5, -90)):
        e = 1 if r > 0 else -1
        mat_floor(s, x + e * .6, 3.3, 2.8, 3.0, 'rug2')
        with s.at(x - e * .5, 3.6, rot=r): couch(s, 2.4, (.4, .16, .1))
        with s.at(x + e * .7, 3.6): drum(s, .5, .42, MARBLE(), dw); flowers(s, 0, 0, .42, (.8, .7, .5), 1.2)
        with s.at(x + e * .7, 4.7): tub(s, (.55, .45, .32), (.25, .14, .08))
        with s.at(x + e * .7, 2.2, rot=180): tub(s, (.2, .3, .28))
        G.floor_lamp(s, x - e * .7, 5.6)
        hang(s, x + e * .6, 3.6, 2.8, 'dome', 1.6, BRASS(), .35)
    with L_(s, 3.1, 0, .05): art(s, 'paint5', 1.8, 1.3, 2.3, BRASS(), .06)
    with R_(s, 3.1, 0, .05): art(s, 'paint5', 1.8, 1.3, 2.3, BRASS(), .06)
    tree(s, 1.0, 8.8, 2.8, (.15, .13, .12)); tree(s, W - 1.0, 8.8, 2.8, (.15, .13, .12))
    with s.at(W - .5, 7.4, rot=-90): s.prop('chinese_cabinet', 0, 0, 0, h=2.0)
    X.suitcase(s, 6.4, 5.9, 20); X.suitcase(s, 6.8, 5.7, -10)


# ---- fast food ----
def fast_food(s):
    W, H, D = s.W, s.H, s.D; acc = (.6, .1, .05); ow = wood((.5, .35, .2))
    base(s, mat((.45, .25, .17), .8, tex='brick'), tile((.35, .33, .3)), paint((.12, .12, .12)), k=.8, lights='line', back=mat((.6, .58, .55), .25, tex='tiles', scale=.5))
    with B_(s, W / 2):
        s.box(0, -.3, 0, 4.6, .6, .95, STEEL())
        for x in (-1.5, -.3, 1.0): s.box(x, -.35, .95, .8, .5, .6, STEEL())
        s.box(0, -.4, 2.0, 4.4, .8, .5, STEEL())
    with s.at(W / 2, D - 1.6):
        bar(s, 4.2, .7, 1.0, lacquer(acc), ow, True); till(s, -1, 0, 1); till(s, .4, 0, 1)
        menus(s, 4.2, 2.6, 4); s.box(0, .05, 2.25, 4.3, .08, .7, BLACK(), 0)
    for x in (1.0, 1.7): totem(s, x, 4.2, 0, 'menu1')
    with s.at(W - .35, 2.6, rot=-90): bench(s, 4, acc, True, ow)
    for y in (1.3, 2.6, 3.9):
        with s.at(3.9, y): four(s, .7, .9, .75, ow); X.meal(s, 0, 0)
        with s.at(3.25, y, rot=90): X.chair(s, BLACK(), mat((.8, .6, .1), .4))
        hang(s, 3.9, y, 2.3, 'dome', 1.2, mat(acc, .4), .22)
    with L_(s, 2.6):
        X.slats(s, 4.4, H, ow, .12)
        s.box(0, -.3, 1.0, 3.4, .5, .05, ow)
        for x in (-1.1, 0, 1.1):
            with s.at(x, -.85): perch(s, (.1, .1, .1))
        with s.at(0, -.07): art(s, 'ad7', .7, 1.05, 1.9, glow=1)
    with s.at(2.3, 2.0): four(s, .7, 1.6, .75, ow)
    for y in (1.6, 2.4):
        for e in (-1, 1):
            with s.at(2.3 + e * .6, y, rot=-90 * e): X.chair(s, BLACK(), mat((.8, .6, .1), .4))
    X.tray_rack(s, 3.0, 4.9)


# ---- office lobbies ----
def core(s, x, y, w, d, m, h):
    """Banded stone core with a glowing crown."""
    s.box(x, y, 0, w, d, h, m)
    for z in np.arange(.45, h, .45): s.box(x, y, z, w + .006, d + .006, .015, mat((.08, .08, .08)), 0)
    s.box(x, y, 0, w + .02, d + .02, .15, mat((.1, .1, .1), .3), 0)
    s.box(x, y, h, w - .2, d - .2, s.H - h, emit(2, (1, .9, .78)), 0)
    light(s, x, y - d / 2 - .3, h - .1, 70, w, .3, (1, .9, .8), (0, .5, -1))


def lobby(s, v):
    W, H, D = s.W, s.H, s.D
    daylight(s, .8)
    pale = stone((.62, .62, .6), .25, 'marble', 1.6, .8); grey = stone((.36, .37, .38), .3, 'slabs', 1.5); dark = mat((.1, .1, .11), .3, tex='granite')
    wall, pier_ = [(pale, grey), (grey, pale), (stone((.45, .34, .26), .5, 'slabs', 2, .6), stone((.5, .36, .26), .5, 'slabs', 2, .6)), (stone((.6, .55, .47), .25, 'marble', 1.5, .6), stone((.3, .27, .24), .3, 'slabs', 1.4))][v]
    room(s, wall, polished((.5, .5, .49), 'slabs', 1.3, .5, .06), paint((.62, .62, .6)), back=dark if v != 2 else wall, extra=2)
    ambient(s, .45, y1=D + 2); spots(s, 1.6, 2.2, y1=D + 2)
    for y in steps(0, D + 2, 2.4): strip(s, 2.6, y, 5.4, y, H, 1.0, .08, 70)
    for y in (3, 6.5, 10): s.box(W / 2, y, 0, W, .3, .004, dark, 0)
    flip = v % 2
    X_ = (lambda x: W - x) if flip else (lambda x: x)
    for y in (4.0, 9.0):
        for x in (.9, W - .9): core(s, x, y, 1.8, 1.8, pier_, H - .5)
    for fr in (L_, R_):
        with fr(s, 6.6):
            s.box(0, -.03, 0, 3.0, .06, 3.6, dark if v != 2 else darkwood(), 0)
            with s.at(0, -.06): lift(s, BRASS(), STEEL())
            s.box(0, -.1, 3.6, 3.0, .05, .04, emit(12, (1, .9, .78)), 0); light(s, 0, -.4, 3.5, 120, 2.8, .2, (1, .9, .8), (0, .4, -1))
    with s.at(W / 2, D + 2):
        for e in (-1.3, 1.3):
            with s.at(e, 0): lift(s, BRASS() if v > 1 else STEEL(), STEEL())
        s.box(0, -.1, 3.4, 5, .05, .05, emit(14, (1, .9, .78)), 0); light(s, 0, -.6, 3.3, 300, 5, .3, (1, .9, .8), (0, .4, -1))
    with s.at(W / 2, 5.6): gate(s, 5, 0, 0, body=mat((.4, .41, .43), .35, .8))
    if v in (0, 2):
        with s.at(X_(2.6), 2.4): local.reception(s, 2.2, dark, MARBLE()); s.box(0, -.41, .1, 2.1, .02, .03, emit(10, (1, .92, .8)), 0); flowers(s, -.7, 0, 1.13, (.85, .85, .8), 1.4)
        tree(s, X_(6.6), 2.2, 2.8, (.15, .15, .15))
        with s.at(X_(5.6), 2.6): greenery(s, 1.4, .6, dark, .5)
    else:
        with s.at(X_(2.4), 2.6):
            drum(s, .5, .42, dark); flowers(s, 0, 0, .42, (.85, .8, .7), 1.3)
            for e in (-1, 1):
                with s.at(e * 1.0, 0, rot=-90 * e): tub(s, (.3, .32, .36) if v == 1 else (.5, .35, .22))
        tree(s, X_(6.7), 2.0, 2.8, (.15, .15, .15))
        with s.at(X_(5.4), 3.0): greenery(s, 1.6, .6, dark, .5)
        with s.at(X_(4.6), 9.6): local.reception(s, 2.6, pale, MARBLE())
    for x in (2.3, W - 2.3): tree(s, x, 8.2, 2.4, (.15, .15, .15))
    totem(s, X_(1.2), 6.2, 60 if not flip else -60)


# ---- additions to shared rooms ----
def diner(s):
    q = s.quad

    def quad(x, y, z, w, h, m, rot=0):
        if w == 3.6 and h == 1.6:  # the mural becomes three small framed prints
            for i, img in enumerate(('art1', 'art3', 'art4')):
                with s.at(x - 1.3 + i * 1.0, 0): frame(s, img, .7, .5, 1.95, darkwood())
            return
        q(x, y, z, w, h, m, rot)
    s.quad = quad
    local2.restaurant(s, 2)
    del s.quad


def kopi(s):
    local3.kopitiam(s, 2)
    D = s.D; dado = mat((.2, .32, .3), .25, tex='tiles', scale=.5)
    for fr in (L_, R_):
        with fr(s, D / 2): s.box(0, -.01, 0, D, .02, 1.2, dado, 0); s.box(0, -.02, 1.2, D, .04, .06, paint((.5, .15, .1)), 0)
    with R_(s, 1.4): frame(s, 'menu3', 1.8, .6, 2.0)
    with R_(s, 4.6): wallfan(s)
    with L_(s, 4.8): wallfan(s)
    with L_(s, 1.2, 0, .02): X.sign(s, 0, 1.6, .6, .8, 'notice')
    with s.at(s.W - .3, 4.9, rot=-90):
        rows(s, 1.4, .8, 2, STEEL(), lambda a, b, y, z, g: run(s, a, b, y, z, g, [(.6, .6, .58), (.5, .1, .08), (.15, .3, .5)], 'cup', .14, .16), .3, None, False, 1.25)
    for y in (2.6, 4.8): s.span(0, y - .12, s.H - .3, s.W, y + .12, s.H, paint((.6, .6, .58)), 0)


OWN = {'bakery': bakery, 'hotel-lobby-grand': hotel_lobby, 'fast-food': fast_food, 'diner-casual': diner, 'kopi-neighbourhood': kopi,
       **{n: (lambda s, v=v: lobby(s, v)) for v, n in enumerate(('lobby-gates', 'lobby-concierge', 'lobby-sandstone', 'lobby-cream'))}}
# Rooms that need a fresh colour render.
CHANGED = set(OWN) | set(ADVERT) | {'optician', 'bak-kwa'}


def install():
    trades.pic = lambda name, glow=0, rough=.5: pic(ADVERT.get(CUR[0], name) if name in ('ad0', 'ad1') else name, glow, rough)


CUR = ['']


def build(s, i, name):
    CUR[0] = name
    if name in OWN: OWN[name](s)
    elif i < 48: BUILD[s.kind](s, s.v)
    else: trades.ROOMS[name](s)
