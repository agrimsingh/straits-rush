"""Room layouts. blender -b --python scenes.py -- <outDir> [res] [samples] [kind[:variant] ...]"""
import math, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit, dress, local, local2, local3
from kit import Scene, mat, emit, glass
from furniture import *
from heritage import home, kopitiam
from roomdefs import SHAPES, RENDERED

WALLS = [(.66, .65, .62), (.62, .62, .62), (.65, .61, .55), (.6, .6, .58)]
ACCENT = [(.16, .21, .26), (.3, .22, .16), (.22, .27, .25), (.4, .37, .32)]
CARPET = [(.14, .15, .17), (.2, .18, .16), (.13, .14, .14), (.24, .23, .21)]
TOPS = [WHITE, OAK, lambda: mat((.32, .32, .33), .4), WALNUT]


def wall(c): return mat(c, .85, tex='plaster', con=.5)
def carpet(c): return mat(c, .95, tex='carpet', con=.7)
def ceil(): return mat((.75, .75, .73), .9, tex='ceiling', con=.7)
def frange(a, b, st):
    n = max(1, round((b - a) / st)); return [a + (i + .5) * (b - a) / n for i in range(n)]


def grid(s, v, x0=0, x1=None, k=1., y0=0, y1=None, off=0.):
    x1 = s.W if x1 is None else x1; y1 = s.D if y1 is None else y1
    for i, x in enumerate(frange(x0, x1, 2.2)):
        for j, y in enumerate(frange(y0, y1, 2.2)):
            if off and s.chance(off): continue
            if v % 2: panel(s, x, y, .6, .6, k)
            else: panel(s, x, y, .12, 1.5, k)
            if (i + j) % 2 == 0 and x + 1.1 < x1 - .3: vent(s, x + 1.1, y)


def inner_room(s, x, w, y, d, k=1., kind=0):
    """A glazed office or meeting room behind the main space."""
    with s.at(x, y):
        glazing(s, w, s.H)
        s.box(-w / 2, d / 2, 0, .08, d, s.H, wall((.6, .6, .58)), 0); s.box(w / 2, d / 2, 0, .08, d, s.H, wall((.6, .6, .58)), 0)
        if kind:
            with s.at(0, d * .55):
                table(s, w * .55, .9, top=OAK())
                for e in (-.5, .5):
                    with s.at(e, -.7, rot=180): office_chair(s)
        else:
            with s.at(0, d * .5, rot=180): desk(s, 1.5, on=k > .5)
        with s.at(0, d): art(s, 1.2, .7)
        if k > .2: panel(s, 0, d / 2, .6, .6, k)


def office(s, v):
    W, H, D = s.W, s.H, s.D
    shell(s, wall(WALLS[v]), carpet(CARPET[v]), ceil() if v != 1 else wall((.75, .75, .73)), back=wall(ACCENT[v]) if v != 3 else wall(WALLS[3]))
    fill(s)
    top = TOPS[v](); ch = [(.04, .04, .045), (.12, .08, .05), (.1, .13, .17), (.3, .3, .3)][v]
    if v == 1:
        z = cove(s, .5, .2)
        for x in (.25, W - .25):
            for y in (1.2, 2.7, 4.2): down(s, x, y, 1, z)
        pendant(s, W / 2, 2.7, 2.2, 2, 2)
    else: grid(s, v)
    wash(s, .5, W - .5, D, .8)
    if v == 0:
        with s.at(W / 2 + .2, 2.6, rot=180): desk(s, 1.8, .85, top, chair=ch, screens=2)
        with s.at(W - .5, 3.3, rot=-90): cabinet(s, 1.4, .7, m=top); s.box(0, 0, .7, .5, .4, .3, mat((.6, .6, .6), .4), .02)
        with s.at(1.2, D - .2): shelf(s, 1.8, 2.1, m=WHITE())
        with s.at(W - 1, D): door(s)
        with s.at(0, 2.6, rot=90): board(s, 2.2)
        with s.at(1.0, 1.3, rot=160): office_chair(s, ch)
        plant(s, W - .5, 1.1, 1.7); plant(s, 2.6, D - .4, 1.0)
    elif v == 1:
        with s.at(W / 2, D): panels(s, W, H, WALNUT(), .9)
        with s.at(W / 2, 2.8, rot=180): desk(s, 2., .9, top, chair=ch, screens=1)
        with s.at(W / 2, D - .3): cabinet(s, 3., .8, m=WALNUT()); s.prop('ceramic_vase_01', 1.1, 0, .8); files(s, -1.3, 0, .8)
        with s.at(W / 2, D - .04): art(s, 1.6, 1., 1.7)
        with s.at(W / 2, 2.2): rug(s, 3, 2.6, (.35, .32, .28))
        for e in (-1, 1): s.prop('modern_arm_chair_01', W / 2 + e * .6, 1.6, rot=180 + e * 15, k=.85)
        plant(s, .45, D - .9, 1.9)
    elif v == 2:
        with s.at(.4, 2.4, rot=90): desk(s, 1.8, .75, top, chair=ch, screens=2)
        with s.at(0, 2.4, 1.6, rot=90): shelf(s, 1.8, .45, m=WHITE(), rows=1, d=.3)
        with s.at(W / 2 + .7, 3.6):
            rtable(s, .5, top=WHITE()); laptop(s, 0, 0, .75)
            for a in (20, 140, 260):
                with s.at(0, 0, rot=a):
                    with s.at(0, -.75, rot=180): office_chair(s, ch)
        with s.at(1.3, D - .25): cabinet(s, 2., 1.1, m=mat((.45, .46, .47), .5)); files(s, -.8, 0, 1.1, 8); s.prop('potted_plant_02', .6, 0, 1.1, h=.6)
        with s.at(1.3, D): board(s, 1.8, 1.85)
        with s.at(W - .9, D): door(s, WHITE())
        with s.at(W, 3, rot=-90): art(s)
        plant(s, W - .5, 1.2, 1.6)
    else:
        with s.at(W / 2, 2.7):
            for e in (-1, 1):
                with s.at(0, e * .4, rot=0 if e < 0 else 180): desk(s, 1.7, .75, OAK(), chair=ch)
        with s.at(W / 2, D - .2): shelf(s, 3.4, 2.3, m=OAK(), fill_='deco', lit=True)
        with s.at(0, 2.5, rot=90): art(s, 1.4, .9)
        with s.at(W - .25, 2.6, rot=-90): cabinet(s, 1.6, .75, m=WHITE()); s.prop('ceramic_vase_03', .4, 0, .75)
        plant(s, .5, 1.2, 1.8)


def office_open(s, v):
    W, H, D = s.W, s.H, s.D
    ext = 5 if v != 3 else 0
    exposed = v in (1, 2)
    c = mat((.22, .22, .22) if v == 1 else (.62, .62, .6), .9, tex='concrete') if exposed else ceil()
    shell(s, wall(WALLS[v]), carpet(CARPET[v]) if v != 2 else mat((.35, .34, .32), .35, tex='cfloor'), c, -ext, W + ext, back=wall(ACCENT[v]), extra=3)
    fill(s, .8)
    if exposed:
        for y in frange(0, D + 3, 3): s.span(-ext, y, H - .35, W + ext, y + .4, H, c, 0)
        dm = STEEL() if v == 1 else c
        s.rod((-ext, 4, H - .55), (W + ext, 4, H - .55), .2, dm, 16); s.rod((2, 0, H - .5), (2, D, H - .5), .05, mat((.35, .12, .1)), 8)
        s.span(4.5, 0, H - .45, 5, D, H - .4, STEEL(), 0)
        for x in frange(-ext, W + ext, 1.8):
            for y in (2, 5, 7.8):
                s.box(x, y, H - .75, .08, 2.2, .06, BLACK(), 0); panel(s, x, y, .07, 2.1, 1, H - .75)
    else: grid(s, v + 1, -ext, W + ext, off=.1 if v == 0 else 0)
    top = TOPS[v]() if v != 3 else WHITE(); scr = CLOTH([(.22, .28, .34), (.35, .3, .25), (.22, .3, .25), (.4, .4, .4)][v])
    for r, y in enumerate((2.0, 5.2)):
        for i, x in enumerate(frange(-ext + .3, W + ext - .3, 1.6)):
            if (v == 2 and 2.5 < x < 4.5) or (v == 0 and r == 1 and x > 4.5 and x < 7.5) or (v == 1 and r == 0 and x < 2.5 and x > -1): continue
            with s.at(x, y - .4): desk(s, 1.55, .75, top)
            with s.at(x, y + .4, rot=180): desk(s, 1.55, .75, top)
            s.box(x, y, .75, 1.55, .03, .42, scr)
    if v == 0:
        with s.at(6, 5.2):
            table(s, 1., 1.6, 1.05, OAK())
            for e in (-1, 1):
                for q in (-.4, .4):
                    with s.at(e * .75, q): stool(s)
            pendant(s, 0, 0, 2.2, 1, 1.5)
    if v == 1:
        with s.at(1, 2.2):
            rug(s, 2.6, 2.2); sofa(s, 1.8, (.45, .3, .18))
            with s.at(0, -1): rtable(s, .4, .42)
    if v == 2:
        with s.at(3.5, 3.6, rot=90): planter(s, 3.5, .9)
    for x in ((W * .72,) if v % 2 else (W * .22,)):
        s.box(x, 7.2, 0, .7, .7, H, wall((.65, .65, .63)) if not exposed else mat((.4, .4, .4), .8, tex='concrete'))
    for i, x in enumerate(frange(-ext, W + ext, 3.4)):
        w = (W + 2 * ext) / max(1, round((W + 2 * ext) / 3.4))
        inner_room(s, x, w, D, 3, s.pick([.5, 1, 1.3]), i % 2)
    with s.at(W * .5, D - .6): cabinet(s, 1.8, .9, m=OAK() if v % 2 else WHITE())
    plant(s, .5, 7.8, 2); plant(s, W - .6, 7.9, 2)


def meeting(s, v):
    W, H, D = s.W, s.H, s.D
    glazed = v in (0, 3)
    shell(s, wall(WALLS[v]), carpet(CARPET[v]), ceil() if v % 2 else wall((.74, .74, .72)), x1=W + (4 if glazed else 0),
          back=[wall(WALLS[0]), wall(ACCENT[0]), wall(WALLS[2]), wall(ACCENT[3])][v])
    fill(s)
    if glazed:
        with s.at(W, D / 2, rot=-90): glazing(s, D, H)
        grid(s, 1, W, W + 4, 1.2)
        for y in (1.5, 3.8):
            with s.at(W + 2, y, rot=-90): desk(s)
    if v == 2:
        with s.at(W / 2, D): slats(s, W, H)
    if v == 0:
        with s.at(W / 2, D): panels(s, W, H, WALNUT(), 1.1)
    top = [WALNUT(), WHITE(), OAK(), MARBLE()][v]; ch = [(.05, .05, .05), (.25, .25, .27), (.3, .18, .1), (.12, .15, .2)][v]
    if v == 3:
        with s.at(W / 2, 2.6):
            rtable(s, .85, top=top); laptop(s, .2, -.3, .75)
            for a in range(0, 360, 60):
                with s.at(0, 0, rot=a + 30):
                    with s.at(0, -1.15, rot=180): office_chair(s, ch)
        pendant(s, W / 2, 2.6, 2.15, 2, 2.5)
        for x in (.8, W - .8):
            for y in (1, 2.6, 4.2): down(s, x, y, .8)
    else:
        L = D - 2.4; cy = .9 + L / 2
        s.box(W / 2, cy, .71, 1.3, L, .05, top, .015)
        for y in (cy - L / 3, cy + L / 3): s.box(W / 2, y, 0, .6, .3, .71, BLACK())
        for y in frange(cy - L / 2, cy + L / 2, .85):
            for e in (-1, 1):
                with s.at(W / 2 + e * .95, y, rot=-e * 90 + s.u(-12, 12)): office_chair(s, ch)
                if s.chance(.4):
                    with s.at(W / 2 + e * .38, y, rot=e * 90): laptop(s, 0, 0, .76)
                elif s.chance(.5): s.cyl(W / 2 + e * .4, y, .76, .035, .12, mat((.7, .75, .75), .05, .6))
        if v == 1: grid(s, 1)
        else:
            s.box(W / 2, cy, H - .6, .5, L * .8, .05, BLACK(), 0); panel(s, W / 2, cy, .46, L * .8 - .04, 1.4, H - .6)
            for x in (.6, W - .6):
                for y in frange(0, D, 1.8): down(s, x, y, .8)
    with s.at(W / 2, D - .07): tv(s, 2., 1.55, on=v != 1)
    with s.at(W / 2, D - .32): cabinet(s, 2.4, .7, m=top if v != 3 else WALNUT())
    with s.at(0, 2.6, rot=90): board(s, 2.4) if v % 2 == 0 else art(s, 1.6, 1)
    if not glazed:
        with s.at(W, 2.8, rot=-90): art(s, 1.6, 1)
        with s.at(W, D - .8, rot=-90): door(s)
    wash(s, .5, W - .5, D, .7)
    plant(s, .5, D - .5, 1.8)


def lobby(s, v):
    W, H, D = s.W, s.H, s.D
    stone = [mat((.6, .54, .45), .35, tex='stonewall'), mat((.7, .69, .67), .2, tex='marble', scale=1.5), mat((.1, .1, .11), .2, tex='marble2', con=.6), mat((.55, .52, .47), .5, tex='stone')][v]
    fl = [mat((.38, .36, .33), .12, tex='marble', scale=1.5), mat((.62, .61, .59), .12, tex='marble', scale=1.5), mat((.12, .12, .12), .1, tex='marble2', con=.5), mat((.5, .46, .4), .2, tex='stone', scale=1.5)][v]
    shell(s, stone, fl, wall((.7, .69, .66)) if v != 1 else OAK())
    side_panels(s, stone, 1.25, 2.5)
    fill(s, .7)
    z = H
    if v in (0, 2):
        z = cove(s, 1., .4, k=1.5)
        if v == 0:
            s.span(2, 1.5, H - .02, W - 2, D - 2, H, emit(2.5, (1, .96, .9)), 0)
            for y in frange(1.5, D - 2, 1.6): s.span(2, y, H - .06, W - 2, y + .05, H, BRASS(), 0)
            for y in (3, 6): s.light(W / 2, y, H - .1, 600, 4, 2.5)
    if v == 1:
        for x in frange(0, W, .22): s.box(x, D / 2, H - .3, .05, D, .3, OAK(), 0)
        z = H - .31
        for x in (2, 4, 6): s.box(x, D / 2, z - .01, .06, D - 2, .02, LAMP(20), 0); s.light(x, D / 2, z - .05, 500, .2, D - 2)
    if v == 3:
        for x in frange(0, W, 2.6):
            for y in frange(0, D, 2.5):
                s.box(x, y, H - .4, .3, 2.5, .4, wall((.7, .7, .68)), 0); s.box(x, y - 1.25, H - .4, 2.7, .3, .4, wall((.7, .7, .68)), 0)
    for x in frange(0, W, 2 if v != 3 else 2.6):
        for y in frange(0, D, 2.5):
            if v == 0 and 1.5 < x < W - 1.5 and y < D - 1.5: continue
            down(s, x + .15, y + .15, 2.5, z if v == 1 else H)
    if v in (0, 2):
        for x in (1.5, W - 1.5):
            for y in (3.5, 7):
                if v == 0: s.cyl(x, y, 0, .4, H, MARBLE(), n=32); s.cyl(x, y, 0, .42, .15, BRASS(), n=32)
                else: s.box(x, y, 0, .8, .8, H, stone)
    with s.at(W / 2, D):
        if v == 0: slats(s, 5.5, 4.2, WALNUT(), .12)
        elif v == 1:  # backlit feature wall
            s.box(0, -.02, .4, 6, .04, 3.8, emit(2.2, (1, .9, .75)), 0)
            for i in range(60): s.box(-3 + i * .1, -.08, .4, .03 + .03 * math.sin(i * .3) ** 2, .04, 3.8, BRASS(), 0)
        elif v == 2:
            for i in range(4): s.box(-2.1 + i * 1.4, -.03, .6, 1.3, .05, 3.4, BLACK(), 0); s.quad(-2.1 + i * 1.4, -.06, 2.3, 1.3, 3.4, emit(1.1, image='onyx'))
        else:
            with s.at(0, 0, .6): greenwall(s, 5, 3.4)
    wash(s, 1.5, W - 1.5, D, 2.5, z)
    with s.at(W / 2, D - 2.2):
        counter(s, 3.4, .8, 1.1, MARBLE() if v != 1 else WALNUT(), MARBLE() if v == 1 else mat((.1, .1, .1), .15, tex='marble2'))
        s.prop('ceramic_vase_01', 1.2, 0, 1.1, h=.5); s.prop('calathea_orbifolia_01', 1.2, 0, 1.5, h=.4)
    if v == 1:
        for i in range(6):  # speed gates
            s.box(W / 2 - 2.5 + i, 5, 0, .2, 1.4, 1., STEEL(), .04); s.box(W / 2 - 2.5 + i, 5, 1., .18, 1.3, .02, BLACK(), 0)
            if i < 5: s.box(W / 2 - 2 + i, 5, .35, .8, .02, .8, glass(), 0)
        with s.at(1, 2.5, rot=90): sofa(s, 2, (.3, .3, .3))
    else:
        with s.at(W / 2, 5.2): rug(s, 3.6, 3, (.3, .28, .25) if v != 2 else (.35, .3, .25))
        with s.at(2.6, 5.2, rot=90): sofa(s, 2.2, (.3, .27, .23) if v != 2 else (.45, .3, .18))
        with s.at(3.9, 5.2): rtable(s, .55, .4, MARBLE()); s.prop('ceramic_vase_02', 0, 0, .4)
        for q in (-.6, .6): s.prop('modern_arm_chair_01', 5.3, 5.2 + q, rot=-90)
    if v == 2:
        for i in range(12):
            a = i * 2.4; r = .3 + i * .09
            pendant(s, W / 2 + r * math.cos(a), 5.2 + r * math.sin(a), 3 + (i % 4) * .3, 0, 1.2)
    for y in (6.2, 8.6):  # lift doors
        with s.at(.04 if v % 2 else W - .04, y, rot=90 if v % 2 else -90):
            s.box(0, -.03, 0, 1.5, .06, 2.7, BRASS() if v != 1 else BLACK()); s.box(0, -.05, 0, 1.2, .06, 2.5, STEEL())
            s.box(0, -.085, 0, .012, .01, 2.5, BLACK(), 0); s.box(0, -.07, 2.85, .3, .02, .08, LAMP(8), 0)
    with s.at(W - .04 if v % 2 else .04, 3, rot=-90 if v % 2 else 90): art(s, 2.4, 1.6, 2.2)
    plant(s, .8, D - .8, 2.8); plant(s, W - .8, D - .8, 2.8); plant(s, W - .8 if v % 2 else .8, 1.2, 2.2)


def shop(s, v):
    W, H, D = s.W, s.H, s.D
    fl = [mat((.45, .32, .2), .4, tex='floorwood'), mat((.6, .6, .58), .25, tex='terrazzo'), mat((.4, .4, .4), .3, tex='cfloor'), mat((.25, .16, .1), .35, tex='floorwood')][v]
    shell(s, wall(WALLS[v]), fl, wall((.75, .75, .75)) if v != 2 else mat((.12, .12, .12), .8))
    fill(s, .7)
    for x in (1.1, W / 2, W - 1.1):
        s.box(x, D / 2, H - .05, .04, D - 1, .04, BLACK(), 0)
        for y in frange(.5, D - .5, 1.1):
            s.cyl(x, y, H - .2, .04, .14, BLACK()); s.light(x, y, H - .22, 110, .04, aim=((x - W / 2) * .4, 0, -1), spot=60); s.cyl(x, y, H - .21, .035, .01, LAMP(50))
    s.light(W / 2, D / 2, H - .3, 150, 2, 3)
    fm = [OAK(), WHITE(), BLACK(), WALNUT()][v]
    if v == 0:  # fashion
        s.pal = [(.6, .55, .47), (.12, .14, .22), (.72, .71, .68), (.42, .22, .17), (.28, .32, .27), (.08, .08, .08)]
        for x, r in ((.35, 90), (W - .35, -90)):
            for y in (2, 4):
                with s.at(x, y, rot=r): rack(s, 1.7, s.pal)
                with s.at(x - (.15 if r > 0 else -.15), y, 1.9, rot=r): shelf(s, 1.7, .4, m=fm, fill_='goods', rows=1)
        for y in (2.6, 4.1):
            with s.at(W / 2, y): table(s, 1.3, .8, .8, OAK(), OAK()); goods(s, -.6, .6, -.15, .8, .3); goods(s, -.6, .6, .18, .8, .3)
        with s.at(W / 2, D - .2): shelf(s, 3.6, 2.4, m=fm, fill_='goods', lit=True)
        for x, c in ((1.5, s.pal[3]), (W - 1.5, s.pal[1])):
            with s.at(x, 1.3, rot=s.u(-25, 25)): mannequin(s, c, s.pal[5])
    elif v == 2:  # electronics
        for x, r in ((.03, 90), (W - .03, -90)):
            with s.at(x, 3, rot=r):
                panels(s, 4.5, 2.6, OAK(), .9)
                for i in (-1.4, 0, 1.4):
                    with s.at(i, -.04): tv(s, 1.2, 1.7)
                with s.at(0, -.3): cabinet(s, 4.2, .8, m=WHITE())
        for y in (2, 3.9):
            with s.at(W / 2, y):
                table(s, 1.8, 1., .9, OAK(), OAK())
                for i in range(4): laptop(s, -.63 + i * .42, -.1, .9)
        with s.at(W / 2, D): s.box(0, -.02, .5, 3.6, .04, 2.2, emit(1.5), 0); s.quad(0, -.05, 1.6, 3.6, 2.2, emit(1.6, image='screen1'))
        s.box(W / 2, 3, H - .3, 2.2, 3.4, .05, BLACK(), 0); panel(s, W / 2, 3, 2.1, 3.3, .8, H - .3)
    else:
        kind = 'goods' if v == 1 else 'books'
        if v == 1: s.pal = [(.75, .72, .68), (.6, .45, .42), (.3, .38, .35), (.7, .6, .45), (.2, .2, .22)]
        for x, r in ((.2, 90), (W - .2, -90)):
            for y in (1.4, 3.2):
                with s.at(x, y, rot=r): shelf(s, 1.75, 2.3, m=fm, fill_=kind, lit=True, rows=6 if v == 3 else 5)
        with s.at(W / 2, D - .2): shelf(s, W - 1., 2.5, m=fm, fill_='deco' if v == 1 else kind, lit=True)
        for (x, y) in ((W / 2 - .5, 2.2), (W / 2 + .4, 3.7)):
            with s.at(x, y):
                s.box(0, 0, 0, 1.3, .9, .75, fm); s.box(0, .2, .75, 1.1, .4, .2, fm)
                if v == 1: goods(s, -.6, .6, -.2, .75, .3); goods(s, -.5, .5, .2, .95, .3)
                else:
                    for i in range(5):
                        for j in range(s.rng.randrange(3, 8)): s.box(-.5 + i * .25, -.2, .75 + j * .035, .2, .26, .032, mat(s.pick([(.5, .2, .15), (.7, .68, .6), (.2, .3, .4), (.6, .5, .3)])), 0)
                    books(s, -.5, .5, .2, .95, .25)
            pendant(s, x, y, 2.3, 0 if v == 1 else 1, 1.5, BRASS())
        with s.at(W - 1.3, D - 1.1): counter(s, 1.4, .6, 1., fm); monitor(s, .3, 0, 1.)
        if v == 3: s.prop('mid_century_lounge_chair', 1.3, 4.3, rot=40, k=.8)
        else: plant(s, 1., D - .8, 1.8)


def cafe(s, v):
    W, H, D = s.W, s.H, s.D
    wl = [mat((.35, .18, .12), .9, tex='brick'), wall((.7, .68, .63)), mat((.18, .28, .24), .3, tex='tiles', scale=.6), wall((.6, .55, .48))][v]
    fl = [mat((.35, .34, .32), .4, tex='cfloor'), mat((.55, .52, .48), .3, tex='terrazzo'), mat((.3, .2, .12), .4, tex='floorwood'), mat((.42, .3, .19), .4, tex='floorwood')][v]
    shell(s, wall(WALLS[v]) if v else wl, fl, mat((.15, .15, .15), .9) if v == 0 else wall((.72, .71, .68)), back=wl)
    fill(s, .8)
    s.pal = [(.6, .5, .38), (.75, .74, .7), (.25, .18, .12), (.3, .35, .3)]
    cx = [W / 2, W / 2 + .6, W / 2 - .6, W / 2][v]
    with s.at(cx, D - .2, 1.25): shelf(s, 3., 1.1, m=OAK(), fill_='goods' if v % 2 == 0 else 'deco', rows=3, lit=True)
    with s.at(cx, D - 1.5):
        counter(s, 3.2, .7, 1.05, [OAK(), mat((.7, .7, .68), .3, tex='tiles', scale=.5), WALNUT(), mat((.55, .4, .3), .5, tex='terrazzo')][v])
        s.box(-.9, .1, 1.05, .8, .5, .45, STEEL(), .03); s.box(-.9, -.16, 1.2, .7, .02, .1, BLACK())
        for i in range(6): s.cyl(-1.2 + i * .12, .1, 1.5, .04, .08, WHITE())
        s.box(.8, 0, 1.05, 1.1, .55, .45, glass(), 0); s.box(.8, 0, 1.27, 1.05, .5, .01, glass(), 0); s.box(.8, 0, 1.48, 1., .03, .01, LAMP(10), 0)
        for i in range(8): s.prop('croissant', .42 + (i % 4) * .25, -.1, 1.07 + (i // 4) * .21, s.u(0, 360))
        for x in (-1.1, 0, 1.1): pendant(s, x, 0, 2.2, v % 3, 1.5, BRASS())
    if v == 0: s.rod((0, 3.5, H - .25), (W, 3.5, H - .25), .15, STEEL(), 16)
    if v == 3:
        for y in frange(0, D, .8): s.span(0, y, H - .2, W, y + .1, H, OAK(), 0)
    for x in frange(0, W, 1.7):
        for y in frange(0, D, 1.7): down(s, x + .2, y + .3, .9)
    seat = [(.3, .15, .08), (.5, .45, .38), (.35, .2, .1), (.3, .35, .3)][v]
    if v == 1:
        with s.at(W - .25, 2.2, rot=-90):
            s.box(0, 0, 1., 3.4, .45, .04, OAK())
            for i in range(5):
                with s.at(-1.3 + i * .65, -.5): stool(s)
        spots = [(1.3, 1.5), (2.2, 3.), (1.1, 4.6)]
    else:
        with s.at(.32, 2.3, rot=90): banquette(s, 3.4, seat)
        spots = [(1.15, 1.3), (1.15, 2.3), (1.15, 3.3), (W - 1.4, 1.6), (W - 1.6, 3.2)]
    for (x, y) in spots:
        with s.at(x, y):
            rtable(s, .36, top=MARBLE() if v % 2 else OAK()); setting(s, .1, 0); s.cyl(-.1, .1, .75, .04, .09, WHITE())
            with s.at(.62, 0, rot=-90 + s.u(-15, 15)): chair(s, OAK() if v != 2 else BLACK())
            if x > 2 or v == 1:
                with s.at(-.62 if x > 1.2 else 0, 0 if x > 1.2 else .62, rot=(90 if x > 1.2 else 0) + s.u(-15, 15)): chair(s, OAK() if v != 2 else BLACK())
        pendant(s, x, y, 2.05, (v + 1) % 3)
    with s.at(W if v != 1 else 0, 2.4, rot=-90 if v != 1 else 90):
        for i in (-.8, .8):
            with s.at(i, 0): art(s, 1.1, .8, 1.75)
    plant(s, .45 if cx >= W / 2 else W - .45, D - .5, 1.9)


def restaurant(s, v):
    W, H, D = s.W, s.H, s.D
    wl = [WALNUT(), wall((.25, .22, .2)), wall((.6, .55, .48)), mat((.13, .18, .16), .7, tex='plaster')][v]
    shell(s, wl, mat((.22, .14, .08), .35, tex='floorwood') if v != 2 else mat((.4, .38, .35), .25, tex='stone'), wall((.5, .48, .45)) if v != 1 else mat((.1, .1, .1), .8))
    fill(s, .4)
    if v == 0: side_panels(s, WALNUT(), 1., 1.6)
    if v == 1:  # open kitchen
        s.span(1, D - .05, 1, W - 1, D, 2.6, mat((.4, .4, .38), .3, tex='tiles', scale=.5), 0)
        s.span(1.2, D - .9, 2.2, W - 1.2, D, 2.8, STEEL()); s.span(1.3, D - .8, 2.18, W - 1.3, D - .7, 2.2, LAMP(4), 0)
        s.light(W / 2, D - .6, 2.1, 40, 3.5, .6); s.span(1.2, D - .8, 0, W - 1.2, D, .9, STEEL())
        with s.at(W / 2, D - 1.8): counter(s, 4, .6, 1.05, mat((.2, .2, .2), .5, tex='concrete'), STEEL())
    else:
        with s.at(W / 2, D - .2, .9): shelf(s, 3.6, 1.8, m=WALNUT(), fill_='wine' if v != 2 else 'deco', rows=4, lit=True)
        s.light(W / 2, D - 1, H - .3, 150, 3.5, .5, aim=(0, .7, -1))
        with s.at(W / 2, D - 1.4): counter(s, 3.6, .6, 1.05, WALNUT(), MARBLE())
    zc = H
    if v == 2:
        for x in frange(0, W, .3): s.box(x, D / 2, H - .25, .05, D, .25, WALNUT(), 0)
        zc = H - .26
    if v == 3: cove(s, .7, .3)
    seat = [(.3, .1, .08), (.4, .25, .12), (.5, .45, .38), (.4, .3, .15)][v]
    cloth = [mat((.8, .8, .78), .8), WALNUT(), OAK(), MARBLE()][v]
    with s.at(.36, 2.6, rot=90): banquette(s, 4, seat)
    spots = [(1.25, 1.3), (1.25, 2.6), (1.25, 3.9)]
    if v == 1:
        with s.at(3.8, 2.7):
            table(s, 1., 3., top=WALNUT())
            for y in (-1.1, -.37, .37, 1.1):
                for e in (-1, 1):
                    setting(s, e * .3, y)
                    with s.at(e * .75, y, rot=-e * 90): chair(s, BLACK(), CLOTH(seat))
            for y in (-1, 0, 1): pendant(s, 0, y, 2., 1, 1.8, BRASS())
    else: spots += [(3.2, 2.6), (4.8, 1.5), (4.8, 3.8)] if v != 3 else [(3.9, 1.7), (3.9, 3.9)]
    for (x, y) in spots:
        with s.at(x, y):
            big = v == 3 and x > 2
            if big: rtable(s, .75, top=cloth); s.cyl(0, 0, .75, .4, .02, glass(), n=24); angs = range(0, 360, 60)
            else: table(s, .85, .85, top=cloth); angs = (90,) if x < 2 else (0, 90, 180, 270)
            for a in angs:
                with s.at(0, 0, rot=a):
                    setting(s, 0, -.55 if big else -.26)
                    with s.at(0, -1. if big else -.68, rot=180 + s.u(-8, 8)):
                        if v == 0: s.prop('dining_chair_02', 0, 0)
                        else: chair(s, WALNUT(), CLOTH(seat))
            s.cyl(0, 0, .75, .03, .08, LAMP(20))
        pendant(s, x, y, 2.05, [2, 1, 0, 2][v], 1.8, BRASS())
    for x in frange(0, W, 2):
        for y in frange(0, D, 2): down(s, x + .1, y, .6, zc)
    with s.at(.05, 2.6, rot=90):
        for i in (-1.3, 0, 1.3):
            with s.at(i, 0): sconce(s)
    with s.at(W - .05, 2.8, rot=-90): art(s, 1.8, 1.1, 1.7)
    plant(s, .5, D - .6, 2); plant(s, W - .5, D - .6, 2)


def hotel(s, v):
    W, H, D = s.W, s.H, s.D
    acc = [(.35, .3, .25), (.22, .26, .3), (.4, .27, .2), (.3, .32, .28)][v]
    shell(s, wall((.65, .62, .57)), carpet((.3, .27, .23)) if v % 2 == 0 else mat((.35, .24, .15), .4, tex='floorwood'), wall((.75, .74, .72)))
    fill(s, .8)
    z = cove(s, .5, .2)
    for x in (.25, W - .25):
        for y in (1.2, 2.8, 4.4): down(s, x, y, .8, z)
    wood = WALNUT() if v < 2 else OAK()
    if v in (0, 2):
        with s.at(0, 2.9, rot=90): panels(s, 3.6, z, wood, .9); art(s, 1.5, .6, 1.85) if v == 2 else None
        with s.at(1.2, 2.9, rot=90): bed(s, 1.9, acc=acc)
        with s.at(2.6, 2.9, rot=90): s.box(0, 0, .1, 1.4, .45, .35, CLOTH(acc), .05)
        lamps = [(.35, 1.55), (.35, 4.25)]
        with s.at(W, 2.9, rot=-90): panels(s, 2.4, 2.2, wood, .8); tv(s, 1.4, 1.45, on=v == 2)
        with s.at(W - .28, 2.9, rot=-90): cabinet(s, 1.8, .55, m=wood)
        with s.at(W / 2 + .4, D - .55): sofa(s, 1.8, acc)
        with s.at(W / 2 + .4, D): art(s, 1.4, .9, 1.65)
        s.prop('mid_century_lounge_chair', W - .9, 1.1, rot=-50, k=.85)
        with s.at(W - 1.6, 1.3): rtable(s, .3, .5, MARBLE())
    else:
        with s.at(W / 2, D): panels(s, W, z, wood if v == 1 else CLOTH((.45, .42, .38)), .55)
        with s.at(W / 2, D - 1.25): bed(s, 1.9, acc=acc)
        with s.at(W / 2, D - .05): art(s, 1.6, .6, 1.9)
        lamps = [(W / 2 - 1.45, D - .35), (W / 2 + 1.45, D - .35)]
        with s.at(.3, 1.8, rot=90): table(s, 1.4, .55, top=wood); laptop(s, .2, 0, .75)
        with s.at(.9, 1.8, rot=-90): chair(s, wood, CLOTH(acc))
        with s.at(0, 1.8, rot=90): tv(s, 1.2, 1.55, on=v == 1)
        with s.at(W - .55, 1.6, rot=-90): sofa(s, 1.6, acc)
        with s.at(W, 1.6, rot=-90): art(s, 1.2, .8, 1.6)
        with s.at(W / 2, 2.6): rug(s, 2.6, 1.8, (.45, .42, .38))
    for x, y in lamps:
        s.box(x, y, 0, .45, .4, .55, wood); s.cyl(x, y, .55, .03, .25, BRASS())
        s.cyl(x, y, .78, .16, .25, emit(6, (1, .88, .7)), .13); s.light(x, y, 1.1, 30, .2)
    s.light(W / 2, D / 2, H - .1, 80, 2, 2)
    if v == 3: pendant(s, W / 2, 2.3, 2.3, 2, 1.5)


def plantroom(s, v):
    W, H, D = s.W, s.H, s.D
    c = mat((.4, .4, .39), .9, tex='concrete')
    shell(s, c, mat((.2, .28, .24) if v == 0 else (.3, .3, .3), .4, tex='cfloor'), c)
    fill(s, .5)
    for y in (1.5, 3.5, 5.): panel(s, W / 2, y, 1.4, .15, 1.4, H - .6)
    grey = mat((.5, .52, .52), .45, .3)
    for i in range(4): s.rod((W - .2, 0, 2.3 + i * .12), (W - .2, D, 2.3 + i * .12), .025, STEEL())
    if v == 0:  # switchboards
        for i in range(6):
            x = .55 + i * .78; s.box(x, D - .4, 0, .77, .6, 2.2, grey)
            for zz in (.5, 1.1, 1.7): s.box(x, D - .705, zz, .7, .01, .01, BLACK(), 0)
            s.box(x - .1, D - .71, 1.3, .25, .02, .18, BLACK()); s.box(x + .28, D - .72, 1.2, .03, .03, .15, BLACK())
            for j, col in enumerate(((1, .1, .1), (.1, 1, .2), (1, .6, .1))): s.box(x - .2 + j * .1, D - .71, 1.9, .03, .02, .03, emit(8, col), 0)
            for j in range(5): s.box(x, D - .705, .15 + j * .05, .4, .01, .02, BLACK(), 0)
        s.span(.2, D - .6, 2.6, W - .2, D - .2, 2.68, STEEL(), 0)
        for i in range(3): s.box(.4, 2 + i * .8, 0, .6, .78, 2., grey)
        s.span(1.2, 1.5, 0, 1.3, 4.8, .005, mat((.7, .5, .05)), 0)
        s.prop('korean_fire_extinguisher_01', W - .3, 3.5, rot=-90); s.prop('power_box_01', W - .22, 2.3, 1.2, rot=-90)
    else:  # chillers
        body = mat((.15, .28, .36), .4, .2)
        for x in (1.3, W - 1.3):
            s.box(x, 3.5, 0, 1.3, 3., .15, c)
            s.rod((x, 2.3, .7), (x, 4.8, .7), .45, body, 24); s.rod((x, 2.5, 1.5), (x, 4.4, 1.5), .3, body, 24)
            for y in (2.6, 4.4): s.box(x, y, .15, 1.1, .1, 1.3, STEEL())
            s.box(x, 2.1, .9, .7, .25, .8, grey); s.box(x, 1.97, 1.4, .2, .01, .12, emit(3, (.3, .8, .5)), 0)
            for j, col in enumerate(((.35, .1, .08), (.12, .25, .15))):
                pm = mat(col, .4); px = x + (j - .5) * .5
                s.rod((px, 4.6, 1.), (px, 4.6, H - .35), .1, pm, 16); s.rod((px, 4.6, H - .35), (px, 0, H - .35), .1, pm, 16)
                s.cyl(px, 4.6, 2.1, .15, .08, STEEL())
        for i in range(3): s.rod((0, D - .3, .6 + i * .5), (W, D - .3, .6 + i * .5), .12, STEEL(), 16)
        s.prop('utility_box_01', W / 2, D - .8)
    s.span(1.6, 0, H - .3, 2.2, D, H - .25, STEEL(), 0)


def dark(s, v):
    W, H, D = s.W, s.H, s.D
    shell(s, wall(WALLS[v]), carpet(CARPET[v]), ceil())
    fill(s, 1.2)
    if v == 0:
        with s.at(W / 2, 2.3, rot=180): desk(s, 1.6, chair=(.05, .05, .05), on=False)
        with s.at(1, D - .25): cabinet(s, 1.6, 1.3, m=mat((.4, .4, .4)))
        with s.at(W - 1, D): s.box(0, -.01, 0, .95, .02, 2.1, emit(1.5, (1, .95, .9)), 0); s.light(0, -.1, 1.2, 30, .9, 2, aim=(0, -1, 0))
    elif v == 1:
        for x in (1.2, 2.9):
            with s.at(x, 2.5): desk(s, 1.6, screens=1)
        with s.at(W / 2, D - .2): shelf(s, 2.4, 1.8, rows=4)
    elif v == 2:
        for x in (.9, 2.3):
            with s.at(x, D - .3):
                for e in (-1, 1): s.box(e * .6, 0, 0, .04, .5, 2.1, STEEL())
                for z in (.1, .8, 1.5):
                    s.box(0, 0, z, 1.2, .5, .03, STEEL())
                    for e in (-.3, .3):
                        if s.chance(.8): s.prop('cardboard_box_01', e, 0, z + .03, s.u(-10, 10))
        s.prop('cardboard_box_01', 3.4, 3., 0, 20); s.prop('cardboard_box_01', 3.5, 3.7, 0, 70)
        s.box(3.5, D - .05, 2.3, .3, .05, .12, emit(10, (.1, 1, .3)), 0)
    else:
        with s.at(W / 2, D - .7): sofa(s, 2., (.3, .3, .3))
        with s.at(W / 2, D): art(s)
        with s.at(W / 2, D - 1.8): rtable(s, .45, .4)
        down(s, W - .8, D - 1, .25)


BUILD = {'office': office, 'office-open': office_open, 'meeting': meeting, 'lobby': lobby, 'shop': shop, 'cafe': cafe,
         'restaurant': restaurant, 'hotel': hotel, 'plant': plantroom, 'dark': dark,
         'home': home, 'kopitiam': kopitiam}

if __name__ == '__main__':
    if kit.HIGH:
        dress.install()
        BUILD.update({k: getattr(m, 'plantroom' if k == 'plant' else k.replace('-', '_')) for m, ks in (
            (local, ('office', 'office-open', 'meeting', 'lobby', 'shop')), (local2, ('cafe', 'restaurant', 'hotel', 'plant', 'dark')),
            (local3, ('home', 'kopitiam'))) for k in ks})
    args = sys.argv[sys.argv.index('--') + 1:]
    out, res, spp = args[0], int(args[1]), int(args[2])
    os.makedirs(out, exist_ok=True)
    todo = args[3:] or list(BUILD)
    for t in todo:
        kind, _, only = t.partition(':')
        for v in ([int(only)] if only else range(RENDERED[kind])):
            p = f'{out}/{kind}_{v}.hdr'
            if os.path.exists(p) and not only: continue
            t0 = time.time(); kit.reset()
            W, H, D = SHAPES[kind]
            s = Scene(W, H, D, f'{kind}{v}'); s.kind, s.v = kind, v; BUILD[kind](s, v)
            kit.render(s, p, res, spp)
            print(f'ROOM {kind} {v} {time.time() - t0:.1f}s', flush=True)
