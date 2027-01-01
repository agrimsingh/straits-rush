"""Trade-specific shophouse ground floors for the Blender room renderer of the hero material tools.
blender -b --python layouts.py -- <heroMatsDir> <outDir> <res> <samples> [name ...]
Axes: x right, y into the room, z up. Every room is W x H x D metres."""
import math, os, sys, time, traceback
args = sys.argv[sys.argv.index('--') + 1:]
sys.path.insert(0, args[0])
import kit, dress as X, furniture as F, heritage as G, local3
from kit import Scene, mat, emit, picture, glass
from pieces import *
from furniture import MARBLE

W, H, D = 4.6, 3.4, 7.0
WARM = (1, .86, .68)
GOLD = lambda: mat((.85, .6, .22), .25, 1)
BRICK = lambda: mat((.36, .19, .13), .9, tex='brick')
TERRA = lambda: mat((.36, .18, .11), .45, tex='terracotta', con=.7)
PLANKS = lambda c=(.3, .2, .13): mat(c, .5, tex='planks', con=.7)
CONC = lambda c=(.36, .35, .33): mat(c, .5, tex='cfloor', con=.6)
TILEF = lambda c=(.45, .43, .4): mat(c, .4, tex='bigtile', con=.5)
BRIGHT = [(.55, .08, .06), (.7, .5, .08), (.1, .25, .5), (.12, .38, .2), (.7, .68, .62), (.6, .28, .08), (.4, .15, .35), (.1, .1, .1)]
EARTH = [(.6, .56, .48), (.45, .3, .18), (.25, .3, .32), (.5, .2, .14), (.3, .35, .25), (.7, .66, .58), (.2, .18, .16)]
GLAZE = [(.7, .7, .66), (.15, .25, .45), (.35, .45, .38), (.5, .3, .18), (.2, .15, .12), (.6, .5, .35)]
SPIRIT = [(.45, .22, .05), (.1, .2, .1), (.55, .55, .5), (.3, .08, .05), (.6, .45, .15)]


def stock(s, pal, kind='pack', w=.13, h=.22, mix=.25):
    return lambda a, b, y, z, g: run(s, a, b, y, z, g, pal, kind, w, h, mix)


def walls(s, w_side, fill, m, n=5, h=2.0, z0=.3, d=.32, lit=False, back=None, y=None, wb=None):
    y = y or D / 2 + .3
    for fr in (L_(s, y), R_(s, y)):
        with fr: rows(s, w_side, h, n, m, fill, d, back, lit, z0)
    if wb != 0:
        with B_(s, W / 2): rows(s, wb or W - .9, h, n, m, fill, d, back, lit, z0)


def tubes(s, k=1., n=3):
    for y in steps(.6, D - .4, (D - 1) / n):
        for x in (1.3, W - 1.3): G.tube(s, x, y, None, k, True)


def track(s, k=1.):
    for x in (1.0, W - 1.0):
        s.span(x - .02, .4, H - .3, x + .02, D - .4, H - .27, BLACK(), 0)
        for y in steps(.5, D - .5, 1.1):
            s.cyl(x, y, H - .45, .04, .14, BLACK(), n=10)
            light(s, x, y, H - .47, 70 * k, .04, col=WARM, aim=((x - W / 2) * .4, 0, -1), spot=60)


def table4(s, x, y, top, chair, w=1.0, d=.7, food=True):
    with s.at(x, y, rot=s.u(-4, 4)):
        four(s, w, d, .75, top)
        for e in (-1, 1):
            for q in ((-.25, .25) if w > .9 else (0,)):
                with s.at(q, e * (d / 2 + .25), rot=0 if e > 0 else 180): chair()
                if food and s.chance(.55): X.meal(s, q, e * .17, .75)
        X.caddy(s, -.08, 0, .75) if food else X.tissue(s, 0, 0, .75)


def pair(s, x, y, top, chair, a=90):
    with s.at(x, y, rot=a):
        bistro(s, .36, .75, top); cupset(s, .12, -.1); cupset(s, -.1, .12)
        around(s, 2, .66, chair)


def kitchen(s, w, k=0, front=None):
    """Open kitchen pass at the back: steel bench, pots, hood and a lit menu."""
    s.box(0, -.02, 0, w, .04, 2.6, mat((.6, .6, .58), .3, tex='tiles', scale=.5), 0)
    s.box(0, -.35, 0, w - .2, .6, .9, STEEL())
    for x in steps(-w / 2 + .4, w / 2 - .4, .7):
        s.cyl(x, -.35, .9, .17, .28, CHROME()); s.cyl(x, -.35, 1.18, .18, .02, STEEL())
    s.box(0, -.15, 1.45, w - .4, .25, .03, STEEL(), 0)
    run(s, -w / 2 + .3, w / 2 - .3, -.15, 1.48, .3, [(.3, .1, .05), (.6, .5, .3), (.15, .1, .08), (.7, .7, .68)], 'bottle', .14, .24)
    s.box(0, -.4, 1.95, w - .3, .8, .4, STEEL(), 0); s.box(0, -.4, 1.93, w - .6, .06, .02, LAMP(25), 0)
    light(s, 0, -.5, 1.9, 90, w - .6, .5)
    with s.at(0, -1.5):
        bar(s, w - 1.0, .6, 1.05, front or darkwood(), STEEL())
        for i in range(4):
            for j in range(5): s.cyl(-w / 2 + .8 + i * .22, 0, 1.05 + j * .03, .06, .05, WHITE(), .09, 12)
        till(s, w / 2 - .9, 0, 1.05)
        s.box(0, 0, 2.45, w - 1.2, .1, .6, BLACK(), 0); s.quad(0, -.055, 2.75, w - 1.3, .54, emit(2.0, image=f'menu{k % 4}'))


def jar(s, x, y, z, r, h, c):
    m = mat(c, .25)
    s.lathe(x, y, z, [(r * .55, 0), (r, h * .45), (r * .9, h * .75), (r * .45, h * .9), (r * .5, h)], m, 14)


def jars(s, pal):
    def f(a, b, y, z, g):
        x = a + .12
        while x < b - .12:
            r = s.u(.07, .13); h = min(g, r * s.u(1.6, 3.2))
            if s.chance(.3):
                for j in range(4): s.cyl(x, y, z + j * .025, .12, .02, mat(s.pick(pal), .25), n=14)
            else: jar(s, x, y, z, r, h, s.pick(pal))
            x += r * 2 + .06
    return f


def case(s, w, base, velvet, d=.6):
    """Lit jewellery counter."""
    s.box(0, 0, 0, w, d, .8, base); s.box(0, 0, .8, w - .04, d - .04, .02, felt(velvet), 0)
    s.box(0, 0, .8, w, d, .25, glass(), 0); s.box(0, -d / 2 + .05, 1.03, w - .1, .03, .015, LAMP(25), 0)
    s.box(0, 0, 1.05, w, d, .015, BRASS(), 0)
    for x in steps(-w / 2 + .05, w / 2 - .05, .16):
        for q in (-.14, .12): s.box(x, q, .82, .09, .14, .04, GOLD(), .01)
    light(s, 0, 0, 1.02, 25 * w, w, .3)


def showcase(s, w, frame_, velvet):
    """Wall cabinet of necklaces on busts."""
    s.box(0, -.02, .9, w, .04, 1.5, felt(velvet), 0); s.box(0, -.2, .85, w + .1, .4, .08, frame_); s.box(0, -.2, 2.4, w + .1, .4, .1, frame_)
    for x in steps(-w / 2, w / 2, 1.0): s.box(x - .5, -.2, .9, .05, .4, 1.5, frame_, 0)
    for z in (1.0, 1.7):
        s.box(0, -.2, z - .03, w, .36, .03, frame_, 0); s.box(0, -.3, z + .6, w - .1, .03, .015, LAMP(20), 0)
        for x in steps(-w / 2 + .1, w / 2 - .1, .3):
            s.blob(x, -.2, z + .2, .1, .06, .18, felt((.7, .66, .6)), 10); s.lathe(x, -.2, z + .16, [(.1, 0), (.07, .12)], GOLD(), 12, cap=False)
    light(s, 0, -.6, 2.3, 30 * w, w, .3, aim=(0, .5, -1))


def drawers(s, w, h, m):
    """Apothecary chest of many small drawers."""
    s.box(0, -.25, 0, w, .5, h, m)
    nx, nz = int(w / .26), int(h / .2)
    for i in range(nx):
        for j in range(nz):
            x, z = -w / 2 + (i + .5) * w / nx, .05 + j * h / nz
            s.box(x, -.505, z, w / nx - .02, .015, h / nz - .03, X.vary(m, (i * 7 + j * 3) % 4), 0)
            s.box(x, -.515, z + .06, .1, .005, .05, mat((.65, .55, .35), .6), 0)


def tee(s, x, y, z, c):
    """Garment hung face on."""
    m = CLOTH(c)
    s.box(x, y, z - .62, .42, .03, .6, m, .012)
    for e in (-1, 1):
        with s.at(x + e * .25, y, z - .12, roll=e * 50): s.box(0, 0, -.1, .14, .03, .2, m, .01)
    if s.chance(.5): s.box(x, y - .018, z - .35, .2, .005, .16, mat(s.pick(BRIGHT), .8), 0)


def gondola(s, w, fill, m=None, h=1.5):
    m = m or WHITE()
    s.box(0, 0, 0, w, .06, h, m, 0)
    with s.at(0, -.03): rows(s, w, h, 4, m, fill, .35)
    with s.at(0, .03, rot=180): rows(s, w, h, 4, m, fill, .35)


def cartons(s, x, y, n=3):
    for i in range(n): s.prop('cardboard_box_01', x + s.u(-.05, .05), y + s.u(-.05, .05), i * .34, s.u(-20, 20), h=.34)


# ---------------- food ----------------
def kopi0(s):  # old coffee shop with marble tables
    room(s, lime((.62, .58, .48)), TERRA(), paint((.6, .58, .52)))
    G.dado(s, 1.3, mat((.3, .42, .36), .3, tex='tiles', scale=.5), darkwood())
    tubes(s, 1.0); ambient(s, .3); fan_(s, W / 2, 2.4, .2, darkwood()); fan_(s, W / 2, 4.6, .2, darkwood())
    with B_(s, W / 2, 1.5): G.tins(s, 4.0, 2)
    with B_(s, W / 2): X.sign(s, 0, 2.8, 2.6, .7, 'menu0', glow=1.6)
    with s.at(W / 2, D - 1.2): G.drinks_counter(s, 3.6, darkwood((.2, .12, .08)))
    with L_(s, 2.5): frame(s, 'art2', 1.1, .7, 2.0, darkwood())
    with R_(s, 3.2): frame(s, 'menu2', 1.8, .65, 2.1, darkwood())
    with L_(s, 4.6): local3.wallfan(s)
    for x, y in ((1.15, 1.2), (W - 1.15, 1.5), (1.2, 3.2), (W - 1.2, 3.5), (W / 2, 4.6)):
        with s.at(x, y): G.kopi_table(s, .45, 4, seat=y < 4)
    s.prop('wall_clock', W / 2 + 1.8, D - .05, 2.6)


def kopi1(s):  # noodle stall with plastic chairs
    room(s, paint((.66, .64, .58)), TILEF((.42, .4, .36)), paint((.65, .65, .62)))
    sides(s, mat((.55, .5, .42), .3, tex='tiles', scale=.5), 2, None, 1.2, .001)
    tubes(s, 1.1); ambient(s, .3)
    with s.at(W / 2, D - 1.0): G.stall(s, W - .1, 1, mat((.6, .3, .2), .3, tex='tiles', scale=.5))
    with L_(s, 2.6): frame(s, 'menu3', 2.0, .7, 2.1)
    with R_(s, 2.4): X.sign(s, 0, 1.7, .9, .6, 'notice'); local3.wallfan(s)
    with s.at(W - .4, 4.6, rot=-90): G.fridge(s, 1.1)
    for x, y in ((1.0, 1.2), (W - 1.0, 1.3), (1.0, 3.0), (W - 1.0, 3.0), (1.2, 4.7)):
        table4(s, x, y, mat((.62, .6, .55), .35), lambda: local3.mono(s, (.5, .16, .1)))
    fan_(s, W / 2, 2.6, .2); X.tray_rack(s, .4, 5.6)


def kopi2(s):  # roast-meat shop
    room(s, mat((.62, .62, .6), .3, tex='tiles', scale=.5), mat((.32, .2, .14), .45, tex='browntile'), paint((.6, .6, .58)))
    tubes(s, 1.0); ambient(s, .25)
    with s.at(W / 2, D - 1.0): G.stall(s, W - .1, 3, darkwood((.25, .1, .06)))
    with s.at(.9, 1.0, rot=90):  # roast display at the front
        bar(s, 1.6, .7, .95, STEEL(), STEEL()); s.box(0, 0, .95, 1.5, .6, .8, glass(), 0); s.box(0, 0, 1.75, 1.5, .6, .05, STEEL(), 0)
        s.box(0, 0, 1.72, 1.3, .05, .02, LAMP(25), 0)
        for i in range(6): s.blob(-.6 + i * .24, 0, 1.45, .08, .07, .15, mat((.45, .16, .05) if i % 2 else (.6, .4, .15), .35), 10)
        light(s, 0, 0, 1.7, 30, 1.2, .4)
    with R_(s, 3.0): frame(s, 'menu1', 2.0, .7, 2.2, darkwood())
    for x, y in ((W - 1.0, 1.3), (W - 1.0, 3.0), (1.0, 3.2), (W - 1.0, 4.6), (1.0, 4.7)):
        table4(s, x, y, MARBLE(), lambda: X.chair(s, darkwood()))
    for i in range(3): s.prop('plastic_crate_02', .3, 2.2, i * .25)


def dining0(s):  # casual kitchen and dining
    room(s, lime((.6, .55, .47)), PLANKS(), darkwood((.2, .14, .1)))
    G.joists(s, darkwood((.25, .16, .1))); ambient(s, .35, z=H - .25)
    G.dado(s, 1.1, wood((.35, .22, .13)))
    with B_(s, W / 2): kitchen(s, W - .2, 2, wood((.35, .22, .13)))
    with s.at(.32, 2.6, rot=90): bench(s, 4.4, (.35, .22, .15))
    for y in (1.1, 2.6, 4.1):
        with s.at(1.05, y):
            four(s, .7, .9, .75, wood((.45, .3, .18))); X.meal(s, 0, -.2); X.caddy(s, -.2, .2, .75)
            with s.at(.62, 0, rot=-90): X.chair(s, darkwood())
        hang(s, 1.05, y, 2.3, 'cone', 1.6, BRASS(), .16)
    for y in (1.4, 3.3):
        table4(s, W - 1.0, y, wood((.45, .3, .18)), lambda: X.chair(s, darkwood())); hang(s, W - 1.0, y, 2.3, 'cone', 1.6, BRASS(), .16)
    for i in range(6):
        with R_(s, 1.2 + (i % 3) * .8): frame(s, f'art{i}', .5, .4, 1.6 + (i // 3) * .55, darkwood())


def dining1(s):  # Korean grill with extractor hoods
    dw = darkwood((.22, .14, .09))
    room(s, mat((.3, .29, .28), .8, tex='concrete', con=.6), CONC((.25, .24, .23)), mat((.1, .1, .1), .8))
    services(s, (.2, .2, .2)); ambient(s, .25, z=H - .6)
    with B_(s, W / 2): X.slats(s, W, H, wood((.4, .26, .15)), .1)
    with B_(s, W / 2, o=.07): X.sign(s, 0, 2.3, 2.4, .8, 'menu2', glow=1.8)
    with s.at(W / 2, D - 1.0): bar(s, 3.0, .6, 1.0, dw, mat((.2, .2, .2), .4)); till(s, .8, 0, 1.0); run(s, -1.3, 0, 0, 1.0, .3, [(.1, .4, .15)], 'bottle', .1, .22)
    for x, y in ((1.0, 1.2), (W - 1.0, 1.3), (1.0, 3.1), (W - 1.0, 3.2), (1.0, 4.8)):
        with s.at(x, y):
            s.box(0, 0, .7, 1.3, .8, .06, dw); s.box(0, 0, 0, .5, .5, .7, BLACK())
            s.cyl(0, 0, .76, .2, .02, STEEL()); s.cyl(0, 0, .78, .17, .005, emit(3, (1, .4, .1)))
            for e in (-1, 1):
                s.box(0, e * .72, .4, 1.2, .36, .07, leather((.25, .12, .07)), .02); s.box(0, e * .72, 0, 1.1, .3, .4, dw)
                for q in (-.45, .45): s.cyl(q, e * .25, .76, .07, .04, WHITE(), n=10)
            run(s, .3, .6, 0, .76, .3, [(.1, .4, .15)], 'bottle', .1, .22)
        s.cyl(x, y, 1.75, .05, H - 1.75, STEEL()); s.cyl(x, y, 1.45, .2, .3, mat((.6, .35, .2), .35, 1), .05)
        light(s, x, y, 1.43, 45, .25, col=WARM)
    with L_(s, 3): X.slats(s, 5, 1.2, wood((.4, .26, .15)), .1)


def dining2(s):  # Chinese family restaurant
    red = mat((.4, .07, .05), .45)
    room(s, lime((.66, .6, .5)), G.TILE(1, .3), paint((.66, .62, .55)))
    G.dado(s, 1.1, G.ROSEWOOD(), GOLD()); ambient(s, .4)
    with B_(s, W / 2): frame(s, 'canvas0', 2.0, 1.3, 2.0, G.ROSEWOOD(), .06)
    for e in (-1.6, 1.6):
        with B_(s, W / 2 + e): G.scroll(s, 1.9)
    with s.at(W / 2, D - .35): credenza(s, 2.6, .9, m=G.ROSEWOOD()); jar(s, -.9, 0, .9, .18, .5, (.15, .25, .45)); jar(s, .9, 0, .9, .18, .5, (.15, .25, .45))
    with L_(s, 3): frame(s, 'canvas1', 1.6, 1.0, 1.9, G.ROSEWOOD())
    with s.at(W - .4, 5.2, rot=-90): G.fridge(s, 1.0)
    for x, y in ((1.3, 1.5), (W - 1.3, 3.0), (1.3, 4.6)):
        with s.at(x, y):
            clothed(s, 1.3, 1.3, (.75, .7, .6), .4, True); s.cyl(0, 0, .76, .38, .03, glass(), n=24)
            for i in range(5):
                with s.at(0, 0, rot=i * 72 + 15):
                    s.cyl(0, -.5, .765, .1, .015, WHITE(), n=12)
                    with s.at(0, -.95, rot=180): X.chair(s, G.ROSEWOOD(), CLOTH((.45, .1, .08)))
            s.blob(0, 0, .83, .15, .15, .05, mat((.55, .3, .1), .5))
        G.lantern(s, x, y, 2.6); spot(s, x + .5, y, 1.0)
    s.span(0, D - 2.2, 2.9, W, D - 2.1, H, red, 0)


def dining3(s):  # brick bistro
    room(s, BRICK(), PLANKS((.25, .17, .11)), mat((.15, .14, .13), .8))
    ambient(s, .2); G.joists(s, BLACK(), .9)
    with B_(s, W / 2): rows(s, 3.6, 1.4, 3, darkwood(), stock(s, SPIRIT, 'bottle', .11, .3), .28, emit(1.2, WARM), True, 1.1)
    with s.at(W / 2, D - 1.2): bar(s, 3.2, .6, 1.05, darkwood(), MARBLE()); espresso(s, -.6, 0, 1.05)
    for x, y in ((1.1, 1.2), (W - 1.1, 1.4), (1.1, 3.0), (W - 1.1, 3.2), (W / 2, 4.5)):
        with s.at(x, y):
            clothed(s, .8, .8, (.75, .73, .68)); s.cyl(0, 0, .77, .03, .08, LAMP(15))
            for e in (-1, 1):
                place(s, e * .22, 0, .77)
                with s.at(e * .68, 0, rot=-e * 90): seat(s, (.3, .2, .14), darkwood())
        hang(s, x, y, 2.3, 'globe', 1.5, r=.13); spot(s, x, y, .8, H - .2)
    with L_(s, 2.8): frame(s, 'art5', 1.4, .9, 1.9)
    tree(s, W - .4, 4.8, 1.8, (.4, .25, .18))


def cafe0(s):  # timber cafe
    oak = wood((.5, .34, .2))
    room(s, lime((.68, .64, .58)), CONC((.4, .38, .35)), lime((.6, .58, .54)))
    ambient(s, .4); G.joists(s, oak, .7)
    with B_(s, W / 2):
        s.box(0, -.02, 0, W, .04, H, mat((.25, .35, .3), .35, tex='fingertile'), 0)
        rows(s, 3.4, .9, 2, oak, stock(s, EARTH, 'cup', .16, .12, .5), .25, None, False, 1.3)
        X.sign(s, 0, 2.7, 1.8, .5, 'menu3', -.04)
    with s.at(W / 2 + .3, D - 1.3): bar(s, 3.0, .7, 1.0, oak, WHITE()); espresso(s, -.7, 0, 1.0); vitrine(s, .8, 0, 1.0, 1.0)
    for x in (1.6, 2.6, 3.6): hang(s, x, D - 1.3, 2.3, 'dome', 1.5, felt((.6, .5, .35)), .22)
    with s.at(.32, 2.4, rot=90): bench(s, 3.6, (.4, .35, .28), True, oak)
    for y in (1.3, 2.5, 3.6):
        with s.at(1.0, y):
            bistro(s, .32, .75, oak); cupset(s, 0, 0)
            with s.at(.6, 0, rot=-90): X.chair(s, oak)
    with s.at(W - .25, 2.4): s.box(0, 0, 1.0, .45, 3.2, .05, oak)
    for y in (1.3, 2.1, 2.9, 3.6):
        with s.at(W - .8, y): perch(s, (.3, .2, .12), .72, oak)
        cupset(s, W - .25, y, 1.05)
    with L_(s, 2.4): frame(s, 'canvas2', 1.4, .9, 1.9, oak)
    tree(s, .5, 4.9, 1.9, (.5, .3, .2)); spots(s, .6, 1.8, H - .2)


def cafe1(s):  # brick coffee bar
    room(s, BRICK(), mat((.3, .3, .3), .5, tex='granite'), mat((.2, .2, .2), .8), back=paint((.6, .58, .54)))
    ambient(s, .3); services(s, (.3, .3, .3))
    with s.at(W - 1.5, 3.8, rot=-90):
        bar(s, 3.6, .7, 1.0, mat((.15, .15, .16), .5), wood()); espresso(s, .3, 0, 1.0); vitrine(s, -1.0, 0, 1.0, 1.0); till(s, 1.4, 0, 1.0)
    with R_(s, 3.8): rows(s, 3.4, 1.0, 2, darkwood(), stock(s, EARTH, 'pack', .16, .24), .25, None, True, 1.4)
    with B_(s, 1.5): frame(s, 'menu0', 1.8, .5, 2.1, darkwood()); frame(s, 'menu2', 1.8, .5, 1.5, darkwood())
    with s.at(1.4, D - .35): bench(s, 2.4, (.3, .25, .2))
    for x, y in ((1.1, 1.2), (1.2, 2.9), (1.1, 4.5), (W - 1.1, 1.1)):
        pair(s, x, y, wood((.4, .27, .16)), lambda: X.chair(s, BLACK(), wood()), 0)
        hang(s, x, y, 2.2, 'bulb', 2.0); spot(s, x, y, .8, H - .6)
    tree(s, 2.6, D - .5, 1.7)


def bar0(s):  # long bar with a backlit bottle wall
    dw = darkwood((.16, .09, .05))
    room(s, BRICK(), PLANKS((.2, .13, .09)), mat((.08, .07, .06), .8), back=dw)
    ambient(s, .12)
    with L_(s, 3.8): rows(s, 5.0, 1.5, 4, dw, stock(s, SPIRIT, 'bottle', .11, .3), .25, emit(1.6, (1, .7, .4)), True, 1.0)
    with s.at(1.6, 3.8, rot=90):
        bar(s, 5.0, .6, 1.08, dw, wood((.3, .18, .1)), True)
        for x in steps(-2.2, 2.2, .7):
            with s.at(x, -.65): perch(s, (.25, .1, .06))
            s.cyl(x, -.1, 1.08, .035, .12, mat((.7, .45, .1), .2), n=10)
    for y in (1.8, 3.0, 4.2, 5.4): hang(s, 1.6, y, 2.3, 'cone', 1.6, BRASS(), .14)
    with B_(s, 3.3): screen(s, 1.3, 2.2, 'screen2', 1.2)
    for y in (1.4, 3.4, 5.4):
        with s.at(W - .9, y):
            bistro(s, .35, 1.05, dw); around(s, 3, .6, lambda: perch(s, (.2, .12, .08)), 30); s.cyl(0, 0, 1.05, .03, .07, LAMP(20))
        spot(s, W - .9, y, .9)
    with R_(s, 3.4): frame(s, 'art4', 1.2, .8, 1.9, dw)


def bar1(s):  # cocktail lounge
    g = paint((.1, .2, .18))
    room(s, g, mat((.25, .16, .1), .45, tex='parquet', con=.6), paint((.12, .12, .12)))
    ambient(s, .12)
    for x in (1.2, W / 2, W - 1.2):
        with B_(s, x):
            arch(s, 1.1, 2.9, BRASS(), darkwood((.06, .04, .03)))
            with s.at(0, -.03): rows(s, 1.0, 1.2, 3, BRASS(), stock(s, SPIRIT, 'bottle', .11, .28), .2, emit(1.4, WARM), True, 1.1)
    with s.at(W / 2, D - 1.3): bar(s, 3.6, .6, 1.08, darkwood(), MARBLE(), True)
    for x in (1.2, 1.9, 2.7, 3.4):
        with s.at(x, D - 2.0): perch(s, (.1, .2, .18), .72, BRASS())
    for x, r in ((.35, 90), (W - .35, -90)):
        with s.at(x, 2.4, rot=r): bench(s, 3.6, leather((.35, .15, .08)))
    for y in (1.4, 3.2):
        for x in (1.15, W - 1.15):
            with s.at(x, y): drum(s, .35, .6, MARBLE(), BRASS()); s.cyl(0, 0, .6, .04, .1, LAMP(15))
            spot(s, x, y, .8)
    for fr in (L_(s, 2.3), R_(s, 2.3)):
        with fr: X.sconce(s, 1.8, 2.0)
    hang(s, W / 2, 2.4, 2.6, 'drum', 1.5, r=.3)


def bakery0(s):
    room(s, paint((.7, .66, .58)), TILEF((.5, .46, .4)), paint((.72, .7, .66)))
    ambient(s, .5); spots(s, .8, 1.5)
    bread = lambda a, b, y, z, g: [s.blob(x, y, z + .06, .1, .12, .07, mat(s.pick([(.55, .32, .12), (.45, .25, .1), (.65, .45, .2)]), .7), 10) for x in steps(a, b, .24)]
    oak = wood((.5, .35, .2))
    with B_(s, W / 2): rows(s, 4.0, 1.5, 4, oak, bread, .35, oak, True, .9)
    with L_(s, 3.5): rows(s, 4.5, 1.6, 4, oak, bread, .4, oak, False, .5)
    with s.at(W / 2 + .5, 4.6): bar(s, 2.8, .7, .9, WHITE(), MARBLE()); vitrine(s, -.5, 0, .9, 1.5); till(s, 1.0, 0, .9)
    with s.at(2.6, 2.0):
        four(s, 1.6, 1.0, .8, oak, oak); bread(-.7, .7, -.25, .8, 0); bread(-.7, .7, .05, .8, 0)
        s.box(0, .3, .8, 1.2, .3, .2, oak); bread(-.55, .55, .3, 1.0, 0)
    with R_(s, 2.5): rows(s, 2.6, 1.4, 4, oak, stock(s, [(.6, .1, .08), (.7, .55, .2), (.7, .65, .55)], 'pack', .16, .22), .3, None, False, .6)
    for x in (2.1, 3.1): hang(s, x, 2.0, 2.4, 'globe', 1.2)


# ---------------- shops ----------------
def textile0(s):  # packed garment shop
    room(s, paint((.65, .63, .6)), TILEF((.45, .44, .42)), paint((.68, .68, .66)))
    tubes(s, 1.1); ambient(s, .4)
    pal = [(.1, .15, .35), (.6, .45, .08), (.55, .1, .08), (.7, .7, .68), (.1, .35, .4), (.08, .08, .08), (.5, .25, .35), (.3, .3, .32)]
    for fr in (L_(s, 3.6), R_(s, 3.6)):
        with fr:
            rows(s, 5.6, 1.0, 3, WHITE(), stock(s, pal, 'fold', .34, mix=.7), .35, None, False, 1.8)
            with s.at(0, -.4): rail(s, 5.4, pal, 1.65, .08, L=(.7, 1.2))
    with B_(s, W / 2):
        for i in range(6):
            for j in range(3): tee(s, -1.6 + i * .64, -.08, 2.9 - j * .8, s.pick(pal))
    for x, y in ((2.3, 1.6), (2.3, 3.6)):
        with s.at(x, y):
            s.box(0, 0, 0, 1.2, 1.0, .75, wood((.4, .3, .2)))
            for q in (-.3, 0, .3): run(s, -.6, .6, q, .75, .3, pal, 'fold', .3, mix=1)
    with s.at(1.3, .7, rot=20): F.mannequin(s, pal[1], pal[0])
    with s.at(W - 1.3, .8, rot=-20): F.mannequin(s, pal[2], pal[5])
    with s.at(W / 2, D - 1.0): bar(s, 2.0, .6, 1.0, WHITE(), WHITE()); till(s, .4, 0, 1.0)


def textile1(s):  # fabric and batik shop
    room(s, lime((.62, .58, .5)), PLANKS(), paint((.65, .62, .58)))
    tubes(s, .9); ambient(s, .35)
    pal = [(.45, .12, .1), (.12, .2, .4), (.6, .4, .12), (.2, .35, .25), (.5, .2, .3), (.65, .6, .5), (.3, .18, .1)]
    def bolts(a, b, y, z, g):
        for x in steps(a, b, .14): s.box(x, y, z, .12, .4, g * .95, mat(s.pick(pal), .9, tex=s.pick(['jacquard', 'brocade', 'check'])), .02)
    walls(s, 5.4, bolts, wood((.4, .28, .18)), 4, 2.6, .1, .45)
    with s.at(W / 2, 3.0):
        four(s, 1.4, 2.6, .85, wood((.4, .28, .18)))
        for i in range(7): s.box(0, -1.1 + i * .36, .85, 1.1, .3, .12 + (i % 3) * .08, mat(s.pick(pal), .9, tex='jacquard'), .03)
    for i in range(5): s.box(.9 + i * .7, D - 1.3, 1.4, .6, .02, 1.6, mat(pal[i], .9, tex='brocade' if i % 2 else 'jacquard'), 0)
    s.rod((.5, D - 1.3, 3.0), (W - .5, D - 1.3, 3.0), .02, CHROME())


def textile2(s):  # boutique
    room(s, lime((.7, .67, .62)), mat((.45, .33, .22), .45, tex='parquet', con=.6), paint((.7, .7, .68)))
    ambient(s, .4); track(s)
    pal = [(.7, .68, .62), (.55, .45, .35), (.2, .25, .3), (.45, .25, .18), (.1, .1, .1), (.4, .45, .4)]
    with s.at(.45, 3.4, rot=90): rail(s, 4.4, pal, 1.7, .1, BRASS())
    with R_(s, 3.4): rows(s, 4.0, 1.8, 4, wood(), stock(s, pal, 'fold', .36, mix=.8), .35, None, True, .4)
    with s.at(W / 2, D - .5): rail(s, 2.8, pal, 1.8, .1, BRASS(), (.9, 1.4))
    with B_(s, W - .6): s.box(0, -.03, .1, .7, .04, 2.0, mirror())
    with s.at(W / 2, 3.0): four(s, 1.2, .8, .8, wood(), wood()); run(s, -.55, .6, -.15, .8, .3, pal, 'fold', .36, mix=1); run(s, -.55, .6, .2, .8, .4, pal, 'bag', .36, .3, 1)
    with s.at(1.5, 1.0, rot=15): F.mannequin(s, pal[3], pal[0])
    tree(s, W - .6, 5.9, 1.8)


def goods0(s):  # provision shop packed to the ceiling
    room(s, paint((.66, .65, .62)), TILEF((.5, .49, .46)), paint((.7, .7, .68)))
    tubes(s, 1.2); ambient(s, .4)
    f = stock(s, BRIGHT, 'pack', .14, .24, .2)
    walls(s, 5.6, f, WHITE(), 6, 2.3, .15, .35, wb=0)
    for x in (1.6, 3.0):
        with s.at(x, D - .4): G.fridge(s, 1.35)
    with s.at(W / 2, 3.2, rot=90): gondola(s, 3.0, stock(s, BRIGHT, 'bottle', .1, .24))
    with s.at(W / 2, 1.5): rows(s, .8, 1.4, 4, WHITE(), f, .3, WHITE())
    with s.at(W - 1.2, .9, rot=-90): bar(s, 1.2, .5, 1.0, mat((.5, .1, .08), .4), WHITE()); till(s, 0, 0, 1.0)
    cartons(s, 1.0, 5.6, 2)


def goods1(s):  # souvenir shop hung with lamps and trinkets
    room(s, lime((.55, .45, .35)), PLANKS((.3, .2, .12)), darkwood())
    ambient(s, .3)
    pal = [(.6, .1, .06), (.7, .5, .1), (.1, .3, .5), (.15, .4, .3), (.6, .3, .1), (.5, .15, .4)]
    walls(s, 5.8, stock(s, pal, 'pack', .16, .24, .5), darkwood((.25, .15, .08)), 6, 2.4, .2, .35, True)
    cols = [(1, .3, .1), (.2, .6, 1), (1, .7, .2), (.3, 1, .5), (1, .3, .6), (1, .9, .7)]
    for i in range(34):
        x, y, z = s.u(.6, W - .6), s.u(.6, D - .8), s.u(2.3, 3.0)
        s.rod((x, y, z), (x, y, H), .005, BLACK(), 6); s.ball(x, y, z, s.u(.08, .14), emit(3, s.pick(cols)), 1.1)
    light(s, W / 2, D / 2, 2.2, 160, 3, 5, col=WARM)
    for x, y in ((1.4, 1.4), (W - 1.4, 2.6), (1.5, 4.2)):
        with s.at(x, y):
            s.box(0, 0, 0, 1.0, .8, .7, darkwood()); run(s, -.5, .5, -.2, .7, .3, pal, 'tin', .14, .2, .6); jars(s, pal)(-.5, .5, .15, .7, .35)
    with s.at(W - 1.3, 1.0, rot=-20): s.quad(0, 0, 1.0, 1.0, 1.8, picture('rug0', .9)); s.box(0, .03, 0, 1.05, .04, 1.95, darkwood(), 0)


def goods2(s):  # dried goods and tea
    dw = wood((.35, .2, .1))
    room(s, lime((.6, .55, .45)), mat((.35, .22, .15), .45, tex='browntile'), paint((.6, .58, .52)))
    tubes(s, .9); ambient(s, .3)
    pal = [(.5, .08, .06), (.6, .45, .12), (.15, .3, .18), (.65, .6, .5), (.3, .18, .1)]
    walls(s, 5.6, stock(s, pal, 'tin', .15, .24, .2), dw, 6, 2.4, .2, .35, False, dw)
    with s.at(W / 2, D - 1.2): bar(s, 2.8, .6, 1.0, dw, MARBLE()); till(s, .8, 0, 1.0)
    for y in (1.5, 3.3):
        with s.at(W / 2, y):
            s.box(0, 0, 0, 1.3, 1.0, .7, dw)
            for i in range(4):
                for j in range(3):
                    x, q = -.48 + i * .32, -.32 + j * .32
                    s.cyl(x, q, .7, .14, .25, glass(), n=12); s.cyl(x, q, .7, .12, .18, mat(s.pick([(.5, .3, .12), (.3, .15, .08), (.6, .5, .3), (.45, .12, .08)]), .8), n=12)
    for i in range(4): s.blob(.9 + (i % 2) * .5, .7 + (i // 2) * .5, .3, .25, .22, .32, felt((.6, .52, .4)))
    cartons(s, W - 1.0, 4.6, 3)


def craft0(s):  # ceramics and antiques
    room(s, lime((.6, .55, .47)), TERRA(), darkwood((.25, .17, .11)))
    G.joists(s, darkwood((.3, .2, .12))); ambient(s, .35, z=H - .25); track(s, .8)
    walls(s, 5.2, jars(s, GLAZE), G.TEAK(), 5, 2.3, .3, .35)
    with s.at(W / 2, 2.8):
        four(s, 1.3, 2.2, .8, G.ROSEWOOD(), G.ROSEWOOD())
        for i in range(10): jar(s, s.u(-.45, .45), -.9 + i * .2, .8, s.u(.08, .14), s.u(.2, .45), s.pick(GLAZE))
    for x, y in ((1.0, .9), (W - 1.0, 1.0), (W - 1.3, 1.5)): jar(s, x, y, 0, .28, .9, (.2, .3, .5))
    s.prop('chinese_armchair', W / 2, D - 1.2); G.lantern(s, W / 2, 2.8, 2.6)


def craft1(s):  # gift and homeware shop
    room(s, paint((.68, .66, .62)), CONC((.42, .4, .37)), paint((.7, .7, .68)))
    ambient(s, .45); spots(s, .8, 1.4)
    oak = wood((.5, .36, .22))
    with L_(s, 3.6): rows(s, 5.2, 2.0, 5, oak, stock(s, EARTH + BRIGHT[:3], 'box', .2, .25, .5), .35, None, False, .3)
    with R_(s, 3.6): rows(s, 5.2, 2.0, 5, oak, jars(s, GLAZE), .35, None, False, .3)
    with B_(s, W / 2): rows(s, 3.6, 2.0, 5, oak, lambda a, b, y, z, g: X.books(s, a, b, y, z, g), .3, None, True, .3)
    for x, y, h in ((1.7, 1.6, .6), (2.9, 2.8, .8), (1.8, 4.2, .7)):
        s.box(x, y, 0, 1.0, 1.0, h, oak); jars(s, GLAZE)(x - .5, x + .5, y - .2, h, .4); run(s, x - .5, x + .5, y + .25, h, .4, BRIGHT, 'bag', .33, .3, 1)
    for y in (1.6, 3.0, 4.4): hang(s, W / 2, y, 2.5, 'dome', 1.3, felt((.6, .48, .3)), .25)
    tree(s, W - .9, 5.6, 1.6)


def jewel0(s):  # goldsmith in red and gold
    red = mat((.4, .05, .04), .5)
    room(s, red, polished((.6, .56, .5), 'marble', 1., .5, .12), paint((.7, .66, .6)))
    ambient(s, .5); spots(s, 1.0, 1.3)
    for fr in (L_(s, 3.6), R_(s, 3.6)):
        with fr: showcase(s, 5.0, GOLD(), (.3, .03, .03))
    with B_(s, W / 2):
        showcase(s, 3.6, GOLD(), (.3, .03, .03)); s.box(0, -.05, 2.65, 2.4, .08, .5, BLACK()); s.quad(0, -.1, 2.9, 2.2, .4, picture('carving'))
    for x, r in ((1.3, 90), (W - 1.3, -90)):
        with s.at(x, 3.4, rot=r): case(s, 4.4, red, (.5, .05, .05))
    with s.at(W / 2, D - 1.2): case(s, 2.4, red, (.5, .05, .05))
    hang(s, W / 2, 3.2, 2.8, 'drum', 1.2, r=.35)


def jewel1(s):  # jade and watch dealer
    dw = darkwood((.18, .11, .07))
    room(s, lime((.62, .6, .54)), mat((.35, .34, .32), .4, tex='granite'), paint((.68, .68, .66)))
    ambient(s, .4); spots(s, .9, 1.4)
    with B_(s, W / 2): showcase(s, 3.6, dw, (.08, .2, .15))
    with L_(s, 3.5): showcase(s, 4.0, dw, (.08, .2, .15))
    with s.at(W / 2, 4.4): case(s, 3.2, dw, (.1, .25, .18))
    with s.at(1.3, 2.4, rot=90): case(s, 3.0, dw, (.1, .25, .18))
    with R_(s, 2.6): frame(s, 'canvas1', 1.5, 1.0, 1.8, dw)
    with s.at(W - .5, 2.6, rot=-90): couch(s, 1.8, (.3, .25, .2))
    for x in (1.6, 3.0):
        with s.at(x, 3.7): perch(s, (.2, .12, .08), .6)


def herbs0(s):  # traditional medical hall
    dw = darkwood((.25, .12, .06))
    room(s, lime((.62, .57, .47)), G.TILE(0, .3), paint((.62, .6, .55)))
    tubes(s, 1.0); ambient(s, .35)
    with B_(s, W / 2): drawers(s, 4.2, 2.4, dw); s.box(0, -.05, 2.6, 2.2, .08, .55, BLACK()); s.quad(0, -.1, 2.87, 2.0, .42, picture('carving'))
    pal = [(.55, .1, .06), (.6, .45, .12), (.65, .6, .5), (.2, .3, .2)]
    for fr in (L_(s, 3.2), R_(s, 3.2)):
        with fr:
            s.box(0, -.25, 0, 5, .5, .8, dw); rows(s, 5, 1.7, 5, dw, stock(s, pal, 'pack', .15, .24), .32, dw, False, .85)
    with s.at(W / 2, D - 1.5):
        bar(s, 3.4, .6, 1.0, dw, MARBLE())
        for i in range(6): jar(s, -1.4 + i * .3, 0, 1.0, .1, .3, (.6, .5, .35))
    with s.at(1.4, 2.2, rot=90):
        s.box(0, 0, 0, 2.4, .6, .75, dw); s.box(0, 0, .75, 2.4, .6, .3, glass(), 0)
        run(s, -1.1, 1.1, 0, .75, .25, pal, 'box', .2, .15)
    for y in (2.0, 3.0): s.prop('chinese_stool', W - 1.2, y)


def herbs1(s):  # modern pharmacy-style herbalist
    room(s, paint((.7, .7, .68)), TILEF((.52, .52, .5)), paint((.72, .72, .7)))
    tubes(s, 1.1); ambient(s, .4)
    pal = [(.7, .7, .68), (.15, .4, .25), (.6, .15, .1), (.65, .5, .15), (.2, .35, .55)]
    walls(s, 5.4, stock(s, pal, 'pack', .12, .2), WHITE(), 6, 2.1, .3, .3, True)
    with s.at(W / 2, D - 1.3): bar(s, 3.0, .6, 1.0, mat((.15, .35, .25), .4), WHITE()); till(s, .7, 0, 1.0); run(s, -1.3, 0, 0, 1.0, .25, pal, 'tin', .12, .18)
    with s.at(W / 2, 2.6, rot=90): gondola(s, 2.4, stock(s, pal, 'bottle', .1, .2), WHITE(), 1.3)


def office0(s):  # reception of a small firm
    room(s, paint((.66, .64, .6)), PLANKS((.38, .28, .2)), paint((.7, .7, .68)))
    ambient(s, .45); spots(s, .7, 1.6)
    with B_(s, W / 2): X.slats(s, 3.0, H, wood((.4, .27, .16)), .09)
    with B_(s, W / 2, o=.08): X.sign(s, 0, 2.0, 1.4, .5, 'sign')
    with s.at(W / 2, D - 1.4): bar(s, 2.4, .7, 1.05, wood((.4, .27, .16)), WHITE()); X.monitor(s, .5, .1, 1.05); flowers(s, -.8, 0, 1.05)
    with s.at(.5, 2.4, rot=90): couch(s, 2.2, (.3, .33, .35))
    with s.at(1.6, 2.4): drum(s, .4, .42, wood()); X.stack(s, 0, 0, .42)
    with s.at(W / 2, 2.4): X.rug(s, 2.4, 2.8, (.4, .37, .33))
    with R_(s, 2.8): rows(s, 3.0, 2.0, 5, wood(), lambda a, b, y, z, g: X.books(s, a, b, y, z, g), .3, None, False, .2)
    with L_(s, 2.4): frame(s, 'art1', 1.4, .9, 1.8)
    tree(s, .5, 4.6, 1.8); tree(s, W - .5, 5.6, 1.6)
    with s.at(W - 1.3, 4.4, rot=-130): tub(s, (.5, .4, .3))


def office1(s):  # travel agency or clinic front office
    room(s, paint((.68, .69, .7)), TILEF((.45, .45, .45)), paint((.72, .72, .72)), back=paint((.25, .35, .45)))
    ambient(s, .45); tubes(s, .7)
    for x, y in ((1.4, 3.4), (3.2, 3.6), (1.4, 5.4), (3.2, 5.5)):
        with s.at(x, y, rot=180): desk_(s, 1.5, .75, WHITE(), (.1, .12, .16), 1)
        with s.at(x, y - .8, rot=180): seat(s, (.3, .3, .32))
    for i in range(3):
        with L_(s, 1.2 + i * 1.1): frame(s, f'art{i + 2}', .7, 1.0, 1.7)
    with s.at(W - .4, 1.6, rot=-90): bench(s, 2.0, (.25, .3, .38), True, STEEL())
    with B_(s, W / 2): screen(s, 1.6, 2.1, 'screen3', 1.2)
    with s.at(W - .3, 6.5): credenza(s, .8, 1.2, m=mat((.5, .5, .5), .4))
    s.prop('potted_plant_01', .4, .8, h=1.2)


def office2(s):  # clan association hall
    room(s, lime((.66, .62, .54)), G.TILE(2, .3), paint((.66, .64, .6)))
    G.dado(s, 1.1, G.ROSEWOOD()); ambient(s, .35); G.joists(s, G.ROSEWOOD(), .8)
    with B_(s, W / 2): frame(s, 'canvas0', 1.8, 1.2, 2.1, G.ROSEWOOD(), .06)
    for e in (-1.5, 1.5):
        with B_(s, W / 2 + e): G.scroll(s, 2.0)
    s.prop('chinese_console_table', W / 2, D - .3); s.prop('chinese_sofa', W / 2, D - 1.0)
    for y in (2.0, 3.6):
        s.prop('chinese_armchair', .5, y, rot=90); s.prop('chinese_armchair', W - .5, y, rot=-90)
    s.prop('chinese_tea_table', .5, 2.8, rot=90); s.prop('chinese_tea_table', W - .5, 2.8, rot=-90)
    for y in (2.0, 4.0): G.lantern(s, W / 2, y, 2.6); spot(s, W / 2 + .8, y, 1.0, H - .2)
    for i in range(4):
        with L_(s, 1.5 + i * 1.2): frame(s, f'art{i}', .6, .45, 1.9, G.ROSEWOOD())


def salon0(s):  # hair salon
    room(s, paint((.66, .64, .62)), CONC((.4, .39, .38)), paint((.7, .7, .7)))
    ambient(s, .45); spots(s, .7, 1.5)
    for fr, y in [(L_, 1.8), (L_, 3.4), (L_, 5.0), (R_, 2.6), (R_, 4.2)]:
        with fr(s, y):
            s.box(0, -.02, .9, .8, .03, 1.3, emit(1.5, WARM), 0); s.box(0, -.04, .95, .7, .02, 1.2, mirror(), 0)
            s.box(0, -.2, .8, .9, .4, .05, wood()); run(s, -.4, -.1, -.15, .85, .25, EARTH, 'bottle', .08, .2)
            with s.at(0, -1.0, rot=180): seat(s, skin=leather((.08, .07, .07)), leg=CHROME(), arms=True, back=.5)
    with B_(s, W / 2): rows(s, 3.0, 1.6, 4, wood(), stock(s, EARTH, 'bottle', .1, .22), .25, None, True, .8)
    with s.at(W - 1.0, 1.0, rot=-60): bar(s, 1.2, .5, 1.05, WHITE(), wood()); flowers(s, 0, 0, 1.05)
    tree(s, W - .5, 6.2, 1.7)


def salon1(s):  # foot reflexology parlour
    room(s, lime((.55, .48, .4)), PLANKS((.28, .19, .13)), paint((.5, .46, .4)))
    ambient(s, .25)
    for x, r in ((.6, 90), (W - .6, -90)):
        for y in (1.6, 2.9, 4.2, 5.5):
            with s.at(x, y, rot=r):
                m = leather((.3, .18, .12))
                s.box(0, 0, 0, .8, .8, .45, m, .08)
                with s.at(0, .35, .4, tilt=-20): s.box(0, 0, 0, .8, .2, .75, m, .08)
                for e in (-1, 1): s.box(e * .42, 0, .3, .15, .8, .3, m, .05)
                s.box(0, -.75, 0, .5, .45, .35, m, .06)
    for y in (2.2, 4.8):
        with L_(s, y): X.sconce(s, 1.9, 1.5)
        with R_(s, y): X.sconce(s, 1.9, 1.5)
        hang(s, W / 2, y, 2.6, 'drum', 1.2, r=.25)
    with B_(s, W / 2): curtain(s, W, 2.8, (.4, .3, .22))
    tree(s, W / 2, D - .6, 1.6)


def gallery0(s):  # gallery and design studio
    room(s, paint((.72, .72, .7)), CONC((.4, .4, .39)), paint((.7, .7, .7)))
    ambient(s, .4); track(s, 1.2)
    with B_(s, W / 2): frame(s, 'canvas2', 2.2, 1.5, 1.7, BLACK())
    for i, y in enumerate((1.6, 3.4, 5.2)):
        with L_(s, y): frame(s, f'art{i}', 1.1, .8, 1.6, wood())
        with R_(s, y + .3): frame(s, f'canvas{i}', .9, 1.2, 1.6, BLACK())
    for x, y in ((1.6, 2.4), (3.0, 4.0)):
        s.box(x, y, 0, .5, .5, 1.0, WHITE()); s.prop('marble_bust_01' if x < 2 else 'antique_ceramic_vase_01', x, y, 1.0, h=.55)
    with s.at(W / 2, 5.4): bench(s, 1.8, (.3, .3, .3), False, wood())
    with s.at(W - 1.1, 1.6): four(s, 1.0, .7, .8, wood(), wood()); X.stack(s, -.2, 0, .8, 5); X.stack(s, .2, .1, .8, 3)


ROOMS = [kopi0, kopi1, kopi2, dining0, dining1, dining2, dining3, cafe0, cafe1, bar0, bar1, bakery0,
         textile0, textile1, textile2, goods0, goods1, goods2, craft0, craft1, jewel0, jewel1, herbs0, herbs1,
         office0, office1, office2, salon0, salon1, gallery0]

if __name__ == '__main__':
    X.install()
    out, res, spp = args[1], int(args[2]), int(args[3])
    os.makedirs(out, exist_ok=True)
    for i, fn in enumerate(ROOMS):
        name = fn.__name__
        if args[4:] and name not in args[4:]: continue
        p = f'{out}/{name}.hdr'
        if os.path.exists(p) and not args[4:]: continue
        t0 = time.time(); kit.reset()
        s = Scene(W, H, D, name); s.kind, s.v = 'shop', i
        if res == 0:  # dry run: build every layout and report failures
            try: fn(s); print('OK', name, flush=True)
            except Exception: traceback.print_exc(); print('FAIL', name, flush=True)
            continue
        daylight(s, .6); fn(s)
        kit.render(s, p, res, spp)
        print(f'ROOM {name} {time.time() - t0:.1f}s', flush=True)
