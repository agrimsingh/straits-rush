"""Shophouse interiors: upper-floor homes and kopitiam coffee shops."""
import math
from kit import mat, emit, picture, glass
from furniture import (BLACK, WHITE, CHROME, STEEL, BRASS, OAK, WALNUT, MARBLE, CLOTH, LAMP, shell, fill, pendant, down,
                       shelf, cabinet, art, tv, plant, sofa, table, rtable, chair, counter, rug, sconce, wash, books)

ROSEWOOD = lambda: mat((.13, .055, .03), .35, tex='walnut')
TEAK = lambda: mat((.3, .17, .08), .45, tex='oak')
TILE = lambda k, v=.3: mat((v, v, v), .3, tex=f'pattern{k}', bump=.2)  # .4 keeps the stored colours
LIME = lambda c: mat(c, .9, tex='lime', con=.6, bump=.2)
PLASTIC = lambda c: mat(c, .35)


def steps(a, b, st):
    n = max(1, round((b - a) / st)); return [a + (i + .5) * (b - a) / n for i in range(n)]


def joists(s, m, st=.55, across=True):
    """Exposed ceiling joists."""
    if across:
        for y in steps(0, s.D, st): s.span(0, y - .04, s.H - .16, s.W, y + .04, s.H, m, 0)
    else:
        for x in steps(0, s.W, st): s.span(x - .04, .3, s.H - .16, x + .04, s.D, s.H, m, 0)
        s.span(0, .1, s.H - .24, s.W, .35, s.H, m, 0)  # trimmer beam hides the joist ends


def fan(s, x, y, drop=.35):
    z = s.H - drop - .5
    s.rod((x, y, z + .45), (x, y, s.H), .015, BLACK()); s.prop('ceiling_fan', x, y, z, s.u(0, 120))


def tube(s, x, y, z=None, k=1., along=False):
    """Fluorescent batten."""
    z = s.H if z is None else z
    sx, sy = (.08, 1.2) if along else (1.2, .08)
    s.box(x, y, z - .04, sx + .04, sy + .04, .04, WHITE(), 0); s.box(x, y, z - .08, sx, sy, .04, LAMP(30 * k), 0)
    s.light(x, y, z - .12, 110 * k, max(sx, .3), max(sy, .3))


def dome(s, x, y, k=1.):
    s.ball(x, y, s.H, .22, LAMP(12 * k), .45); s.light(x, y, s.H - .2, 140 * k, .4)


def dado(s, h, m, rail=None):
    """Wainscot on both side walls and the back."""
    for x, y, r, w in ((0, s.D / 2, 90, s.D), (s.W, s.D / 2, -90, s.D), (s.W / 2, s.D, 0, s.W)):
        with s.at(x, y, rot=r):
            s.box(0, -.01, 0, w, .02, h, m, 0)
            if rail: s.box(0, -.025, h, w, .05, .05, rail, 0)


def doorway(s, w=1.1, h=2.4, m=None, k=1., leaves=True):
    """Timber-framed doorway with panelled leaves ajar onto a dim inner room."""
    m = m or ROSEWOOD()
    s.box(0, -.012, 0, w, .01, h, emit(.35 * k, (1, .93, .82)), 0)
    s.box(0, -.02, 0, w, .006, .5, mat((.16, .1, .06), .6), 0)
    s.quad(w * .1, -.025, 1.6, w * .4, w * .28, emit(.3 * k, image='art2'))  # picture glimpsed beyond
    for e in (-1, 1): s.box(e * (w / 2 + .05), -.04, 0, .1, .08, h + .1, m)
    s.box(0, -.04, h, w + .2, .08, .1, m)
    for i in range(7): s.box(-w / 2 + (i + .5) * w / 7, -.04, h + .1, .03, .04, .3, m, 0)  # vent grille
    s.box(0, -.015, h + .1, w, .01, .3, mat((.05, .04, .03), .8), 0); s.box(0, -.04, h + .4, w + .2, .08, .08, m)
    s.light(0, -.3, h / 2, 25 * k, w, h, aim=(0, -1, 0))
    for e in ((-1, 1) if leaves else (-1,)):
        lw = w / 2 if leaves else w * .8
        with s.at(e * w / 2, -.05, rot=e * (60 if e < 0 else 25)):
            s.box(-e * lw / 2, 0, 0, lw, .04, h, m)
            for z, ph in ((.2, .7), (1.1, h - 1.3)): s.box(-e * lw / 2, 0, z, lw - .2, .06, ph, m)


def scroll(s, z=1.8, h=1.3):
    w = h / 2
    s.quad(0, -.03, z, w, h, picture(f'scroll{s.rng.randrange(2)}'))
    for e in (-1, 1): s.rod((-w / 2 - .04, -.03, z + e * h / 2), (w / 2 + .04, -.03, z + e * h / 2), .02, ROSEWOOD())


def floor_lamp(s, x, y):
    s.cyl(x, y, 0, .15, .03, BRASS()); s.cyl(x, y, 0, .015, 1.3, BRASS())
    s.cyl(x, y, 1.3, .22, .32, emit(6, (1, .88, .7)), .16); s.light(x, y, 1.7, 50, .3); s.light(x, y, 1.25, 30, .3)


def lantern(s, x, y, z, c=(1, .1, .04), r=.22):
    s.rod((x, y, z), (x, y, s.H), .006, BLACK())
    s.ball(x, y, z, r, emit(1.6, c), .85)
    for e in (-1, 1): s.cyl(x, y, z + e * r * .82 - .03, r * .5, .06, BRASS())
    s.cyl(x, y, z - r * 1.6, .02, r * .8, mat((.5, .05, .03), .8))
    s.light(x, y, z - r - .05, 35, .2)


def aircon(s, z=2.6):
    s.box(0, -.12, z, .9, .24, .3, WHITE(), .04); s.box(0, -.245, z + .04, .8, .01, .04, mat((.3, .3, .3)), 0)


def wardrobe(s, w=1.8, h=2.3, m=None):
    m = m or TEAK()
    s.box(0, 0, 0, w, .6, h, m); s.box(0, 0, h, w + .06, .66, .08, m)
    n = max(2, round(w / .5))
    for i in range(n):
        x = -w / 2 + (i + .5) * w / n
        s.box(x, -.305, .12, w / n - .03, .02, h - .24, m); s.box(x, -.32, .3, w / n - .2, .015, h - .6, m)
        s.box(x + (w / n - .12) / 2 * (1 if i % 2 == 0 else -1), -.33, 1.05, .02, .03, .12, BRASS(), 0)


def fourposter(s, w=1.7, c=(.78, .76, .7), acc=(.4, .12, .1)):
    m = ROSEWOOD(); L = 2.1
    s.box(0, 0, .25, w, L, .2, m); s.box(0, 0, .45, w - .06, L - .06, .2, CLOTH(c), .05)
    s.box(0, -.55, .46, w - .02, .7, .21, mat(acc, .8, tex='jacquard'), .04)
    for e in (-1, 1):
        with s.at(e * w / 4, .78, .65, tilt=-15): s.box(0, 0, 0, w / 2 - .15, .16, .36, CLOTH(c), .06)
        for q in (-1, 1): s.box(e * w / 2, q * L / 2, 0, .08, .08, 2.3, m)
        s.box(e * w / 2, 0, 2.2, .06, L, .12, m); s.box(0, e * L / 2, 2.2, w, .06, .12, m)
        s.cyl(e * (w / 2 - .06), -L / 2 + .06, .6, .07, 1.6, CLOTH((.8, .78, .72)), .05)  # tied mosquito net
    s.box(0, L / 2, .4, w, .06, .9, m)


def home(s, v):
    W, H, D = s.W, s.H, s.D
    wl = LIME([(.66, .6, .5), (.55, .64, .6), (.68, .66, .62), (.66, .58, .52)][v])
    fl = [mat((.32, .18, .09), .4, tex='planks'), mat((.26, .15, .08), .4, tex='oldplanks'),
          mat((.45, .33, .22), .4, tex='planks'), mat((.36, .22, .12), .4, tex='planks')][v]
    beams = v != 2
    shell(s, wl, fl, mat((.5, .4, .3), .7, tex='planks') if v == 1 else LIME((.72, .7, .66)),
          back=LIME((.2, .32, .3)) if v == 3 else None)
    fill(s, .8)
    if beams: joists(s, TEAK() if v != 3 else LIME((.7, .68, .64)), across=v != 0)
    s.light(W / 2, D / 2, H - .3, 90, 2.5, 3)
    if v == 0:  # traditional sitting room
        dado(s, .9, ROSEWOOD(), ROSEWOOD())
        s.prop('chinese_console_table', W / 2, D - .3, h=.85)
        for e in (-1, 1): s.prop('antique_ceramic_vase_01', W / 2 + e * .7, D - .3, .85, h=.4)
        with s.at(W / 2, D - .03): scroll(s, 1.95, 1.4)
        for e in (-1, 1):
            with s.at(W / 2 + e * 1.05, D - .03): sconce(s, 1.9, 1.3)
            s.prop('chinese_armchair', W / 2 + e * 1.5, D - .75, rot=-e * 20, h=1.1)
        s.prop('chinese_sofa', .6, 3.0, rot=90, k=.9)
        s.prop('chinese_tea_table', 2.0, 3.0, k=1.1); s.prop('tea_set_01', 2.0, 3.0, .55, rot=90, k=.7)
        s.prop('chinese_cabinet', W - .3, 3.8, rot=-90, h=2.1)
        s.prop('chinese_armchair', 3.2, 3.3, rot=-70, h=1.05)
        s.prop('chinese_stool', 2.6, 2.2, rot=20, h=.45)
        with s.at(0, 3.0, rot=90): art(s, 1.5, .9, 1.85)
        with s.at(2.0, 3.0): rug(s, 2.4, 2.8, (.25, .12, .1))
        s.rod((W / 2, 3.6, 2.9), (W / 2, 3.6, H), .01, BLACK()); s.prop('chinese_chandelier', W / 2, 3.6, 2.3, h=.65)
        s.ball(W / 2, 3.6, 2.6, .16, LAMP(25)); s.light(W / 2, 3.6, 2.25, 120, .4)
        fan(s, W / 2, 1.8, .2)
        plant(s, .45, 1.2, 1.2)
    elif v == 1:  # family dining room
        s.prop('vintage_cabinet_01', 1.5, D - .4)
        with s.at(W - 1.3, D): doorway(s, 1.0, 2.3, TEAK(), 1.2, leaves=False)
        with s.at(W / 2, 2.9):
            table(s, 1.0, 2.0, top=TEAK(), leg=TEAK())
            s.box(0, 0, .75, .4, 2.02, .005, mat((.6, .5, .4), .9, tex='check'), 0)
            s.prop('tea_set_01', 0, .2, .755, rot=90, k=.7); s.prop('antique_ceramic_vase_01', 0, -.5, .755, h=.28)
            for y in (-.55, .55):
                for e in (-1, 1): s.prop('gallinera_chair', e * .75, y, rot=-e * 90 + s.u(-10, 10), h=.95)
            s.prop('gallinera_chair', 0, 1.3, h=.95)
        pendant(s, W / 2, 2.9, 2.2, 2, 2.5); fan(s, W / 2, 4.6, .3)
        s.prop('vintage_day_bed', W - .5, 3.2, rot=-90)
        with s.at(W, 3.2, rot=-90): art(s, 1.4, .9, 1.9)
        with s.at(0, 2.4, rot=90): scroll(s, 1.8); s.prop('wall_clock', -1.0, -.05, 2.2, k=1.3)
        s.prop('chinese_screen_panels', .45, 4.3, rot=80, h=1.8); plant(s, .45, 1.2, 1.2)
        wash(s, .5, 2.5, D, .8, H - .17)
    elif v == 2:  # modernised living room
        for x in (1.2, W - 1.2):
            for y in (1.3, 3.0, 4.7): down(s, x, y, 1.0)
        fan(s, W / 2, 3.0, .25)
        with s.at(1.4, D): doorway(s, 1.0, 2.3, OAK(), 1.0, leaves=False)
        with s.at(W - 1.1, D - .2): shelf(s, 1.6, 2.3, m=OAK(), fill_='deco', lit=True)
        with s.at(.55, 3.0, rot=90): sofa(s, 2.4, (.36, .38, .4))
        with s.at(0, 3.0, rot=90): art(s, 1.6, 1.0, 1.8)
        with s.at(2.0, 3.0): rug(s, 2.2, 2.8, (.5, .47, .42)); rtable(s, .45, .4, OAK()); books(s, -.1, .1, 0, .4, .05)
        with s.at(W - .25, 3.0, rot=-90): cabinet(s, 2.0, .5, m=OAK()); s.prop('potted_plant_04', .7, 0, .5)
        with s.at(W, 3.0, rot=-90): tv(s, 1.4, 1.3)
        with s.at(W, 1.2, rot=-90): aircon(s)
        s.prop('mid_century_lounge_chair', 2.9, 1.5, rot=-140, k=.85)
        floor_lamp(s, .4, 4.6); plant(s, .5, 1.1, 1.7)
    else:  # bedroom
        with s.at(W / 2, D - 1.15): fourposter(s, acc=(.45, .2, .12))
        for e in (-1, 1):
            x = W / 2 + e * 1.35
            s.box(x, D - .3, 0, .5, .42, .6, ROSEWOOD()); s.cyl(x, D - .3, .6, .06, .25, WHITE())
            s.cyl(x, D - .3, .85, .18, .26, emit(6, (1, .88, .7)), .14); s.light(x, D - .5, 1.2, 40, .25)
        with s.at(W / 2, D): art(s, 1.2, .6, 1.85)
        with s.at(.32, 2.2, rot=90): wardrobe(s, 2.0)
        with s.at(W - .28, 2.4, rot=-90):
            cabinet(s, 1.3, .85, m=TEAK()); s.prop('ceramic_vase_02', .4, 0, .85)
            s.prop('ornate_mirror_01', 0, .25, 1.15, k=1.3)
        with s.at(W / 2, 2.6): rug(s, 2.4, 1.8, (.42, .36, .28))
        s.prop('chinese_armchair', W - 1.0, 1.2, rot=-60, h=1.0)
        fan(s, W / 2, 2.6, .25); dome(s, W / 2, 1.4, .8)
        wash(s, .8, W - .8, D, .6, H - .17)


def kopi_table(s, r=.45, n=4, seat=None):
    """Round marble-topped table on a turned timber pedestal, with stools."""
    m = ROSEWOOD()
    s.cyl(0, 0, .73, r, .03, MARBLE(), n=32)
    s.lathe(0, 0, 0, [(.06, .05), (.08, .2), (.05, .35), (.07, .5), (.05, .73)], m, 12)
    for i in range(4):
        a = i * math.pi / 2 + .4; s.rod((0, 0, .2), (.3 * math.cos(a), .3 * math.sin(a), 0), .03, m)
    a0 = s.u(0, 90)
    for i in range(n):
        with s.at(0, 0, rot=a0 + i * 360 / n):
            with s.at(s.u(-.05, .05), -r - s.u(.22, .32)):
                if seat: s.prop('gallinera_chair', 0, 0, rot=180 + s.u(-15, 15), h=.9)
                else: low_stool(s, TEAK())
            if s.chance(.6): cup(s, 0, -r * .6, .76)


def low_stool(s, m):
    s.cyl(0, 0, .42, .16, .04, m)
    for i in range(4):
        a = i * math.pi / 2 + .78; s.rod((.17 * math.cos(a), .17 * math.sin(a), 0), (.1 * math.cos(a), .1 * math.sin(a), .42), .02, m)


def cup(s, x, y, z):
    s.cyl(x, y, z, .075, .012, WHITE()); s.cyl(x, y, z + .012, .035, .07, WHITE(), .045)


def meal(s, x, y, z=.75):
    food = mat(s.pick([(.6, .4, .15), (.4, .2, .08), (.75, .72, .65), (.55, .2, .08)]), .5)
    if s.chance(.5): s.lathe(x, y, z, [(.04, 0), (.09, .07)], WHITE(), 14); s.cyl(x, y, z + .07, .08, .005, food, n=14)
    else: s.cyl(x, y, z, .12, .015, WHITE(), n=16); s.blob(x, y, z + .02, .08, .08, .03, food, 10)
    s.cyl(x + .17, y + .08, z, .035, .13, mat(s.pick([(.3, .18, .1), (.7, .4, .1), (.7, .7, .65)]), .2), .04, 10)


def hawker_table(s, c, top=None, busy=.5):
    """Fixed round table with four attached stools."""
    f = STEEL(); sm = PLASTIC(c)
    s.cyl(0, 0, .72, .5, .035, top or mat((.62, .6, .55), .3, tex='terrazzo'), n=32); s.cyl(0, 0, 0, .05, .72, f)
    a0 = s.u(0, 90)
    for i in range(4):
        with s.at(0, 0, rot=a0 + i * 90):
            s.rod((0, 0, .15), (0, -.72, .15), .025, f); s.rod((0, -.72, .15), (0, -.72, .42), .025, f)
            s.cyl(0, -.72, .42, .16, .05, sm)
            if s.chance(busy): meal(s, 0, -.3, .755)


def square_set(s, c, top=None):
    table(s, 1.2, .75, top=top or mat((.6, .58, .52), .3), leg=STEEL())
    m = PLASTIC(c)
    for x in (-.3, .3):
        for e in (-1, 1):
            with s.at(x, e * .62 + s.u(-.05, .08), rot=(0 if e > 0 else 180) + s.u(-12, 12)): chair(s, m)
            if s.chance(.5): meal(s, x, e * .2)


def urn(s, x, y, z):
    s.cyl(x, y, z, .17, .55, CHROME()); s.cyl(x, y, z + .55, .17, .08, CHROME(), .05); s.box(x, y - .19, z + .1, .03, .06, .03, BLACK(), 0)


def drinks_counter(s, w, front):
    counter(s, w, .7, 1.0, front, MARBLE(), glow=False)
    urn(s, -w / 2 + .35, .1, 1.0); urn(s, -w / 2 + .8, .1, 1.0)
    for i in range(10): cup(s, -.3 + (i % 5) * .17, -.15 + (i // 5) * .17, 1.0)
    s.prop('metal_jug', .7, .1, 1.0); s.prop('plastic_thermos', 1.0 if w > 2.4 else .9, .15, 1.0)
    x = w / 2 - .5  # bread case
    s.box(x, 0, 1.0, .8, .5, .4, glass(), 0); s.box(x, 0, 1.38, .7, .03, .01, LAMP(10), 0)
    for i in range(4): s.box(x - .27 + i * .18, 0, 1.01, .13, .3, .12, mat((.55, .35, .15), .7), .02)


def tins(s, w, rows=3):
    """Open shelves of coffee tins, jars and cups."""
    for r in range(rows):
        z = r * .42; s.box(0, -.15, z, w, .3, .03, TEAK(), 0); x = -w / 2 + .1
        while x < w / 2 - .15:
            c = s.pick([(.35, .08, .06), (.12, .24, .15), (.45, .33, .12), (.65, .64, .6), (.3, .2, .12), (.5, .5, .5)])
            for _ in range(s.rng.randrange(2, 6)):
                if x > w / 2 - .15: break
                s.cyl(x, -.15, z + .03, .07, .2 if r % 2 else .26, mat(c, .35), n=12); x += .17
            x += .08


def fridge(s, w=1.2):
    s.box(0, 0, 0, w, .65, 2.0, mat((.5, .06, .05), .4))
    s.box(0, -.33, .25, w - .12, .01, 1.5, emit(2.2, (.95, .98, 1)), 0)
    for r in range(4):
        z = .3 + r * .36; s.box(0, -.36, z, w - .12, .06, .02, STEEL(), 0)
        for i in range(int((w - .2) / .1)):
            if i % 4 == 0: c = s.pick([(.5, .05, .05), (.1, .4, .1), (.8, .4, .05), (.1, .2, .5), (.6, .6, .6)])
            s.cyl(-w / 2 + .15 + i * .1, -.37, z + .02, .035, .24, mat(c, .3), n=8)
    s.box(0, -.42, .25, w - .1, .01, 1.5, glass(), 0); s.box(0, -.42, .25, .04, .03, 1.5, BLACK(), 0)
    s.light(0, -.6, 1.0, 30, w, 1.4, aim=(0, -1, 0))


def stall(s, w, k, front):
    """Hawker stall: tiled counter, display case, lit menu board and kitchen behind."""
    s.box(0, .9, 0, w, .05, 2.6, mat((.45, .45, .43), .25, tex='tiles', scale=.5), 0)
    for e in (-1, 1): s.box(e * w / 2, .4, 0, .1, 1.1, 3.0, front)
    s.box(0, -.1, 2.9, w, .2, s.H - 2.9, LIME((.7, .68, .64)), 0)
    s.box(0, -.15, 2.15, w - .1, .12, .75, BLACK(), 0); s.quad(0, -.215, 2.525, w - .2, .68, emit(2.4, image=f'menu{k % 4}'))
    s.box(0, 0, 0, w - .1, .6, .95, front); s.box(0, 0, .95, w - .1, .66, .04, STEEL())
    cw = w * .55; cx = -w / 2 + cw / 2 + .15
    s.box(cx, -.05, .99, cw, .45, .6, glass(), 0); s.box(cx, -.05, 1.58, cw, .45, .04, STEEL(), 0)
    s.box(cx, -.05, 1.56, cw - .1, .04, .02, LAMP(14), 0)
    for i in range(int(cw / .3)):
        x = cx - cw / 2 + .18 + i * .3
        s.box(x, -.05, .99, .26, .34, .05, STEEL(), 0)
        s.blob(x, -.05, 1.05, .11, .14, .05, mat(s.pick([(.6, .35, .1), (.45, .15, .06), (.3, .4, .12), (.7, .6, .4)]), .5), 10)
        if k % 2: s.blob(x, 0, 1.35, .07, .06, .12, mat((.45, .2, .06), .3), 10)  # hanging roast
    for i in range(3):  # stacked bowls
        for j in range(5): s.cyl(w / 2 - .3 - i * .22, 0, .99 + j * .03, .06, .05, WHITE(), .09, 12)
    s.box(0, .65, 0, w - .2, .45, .9, STEEL())
    for i in range(3): s.cyl(-w / 3 + i * w / 3, .65, .9, .16, .3, CHROME())
    s.box(0, .75, 1.4, w - .4, .25, .03, STEEL(), 0)
    for i in range(int(w / .25)): s.cyl(-w / 2 + .35 + i * .25, .75, 1.43, .05, .2, mat(s.pick([(.3, .1, .05), (.6, .5, .3), (.15, .1, .08)]), .4), n=8)
    s.box(0, .4, 2.1, w - .4, .06, .04, LAMP(25), 0); s.light(0, .4, 2.05, 35, w - .5, .5)
    s.box(0, .6, 1.85, w - .3, .55, .3, STEEL(), 0)  # hood


def kopitiam(s, v):
    W, H, D = s.W, s.H, s.D
    wl = LIME([(.7, .66, .56), (.62, .68, .64), (.7, .7, .68), (.68, .62, .52)][v])
    fl = [TILE(0, .28), mat((.36, .2, .13), .45, tex='terracotta'), mat((.45, .44, .42), .35, tex='terrazzo'), TILE(1, .28)][v]
    shell(s, wl, fl, LIME((.72, .71, .68)) if v != 3 else mat((.45, .35, .25), .7, tex='planks'))
    fill(s, .8)
    spots = [(1.3, 1.6), (W - 1.3, 1.9), (1.35, 3.9), (W - 1.35, 4.2)]
    extra = spots + [(W / 2, 2.9), (W / 2, 5.2)]
    if v in (0, 3):  # traditional coffee shop
        joists(s, TEAK() if v == 3 else LIME((.7, .68, .62)), across=v == 3)
        dado(s, 1.3, TILE(2 if v == 0 else 0, .32), TEAK())
        with s.at(W / 2 - .6, D - 1.5): drinks_counter(s, 3.2, TEAK() if v == 0 else mat((.12, .25, .2), .4, tex='tiles', scale=.5))
        with s.at(W / 2 - .6, D - .03, 1.3): tins(s, 3.0)
        with s.at(W - .8, D - .45): fridge(s, 1.0)
        s.prop('wall_clock', W / 2 - .6, D - .05, 2.75, k=1.5)
        s.light(W / 2 - .6, D - 1.0, H - .3, 120, 3, .5, aim=(0, .6, -1))
        for x, y in spots + ([(W / 2, 3.0)] if v == 0 else []):
            with s.at(x, y): kopi_table(s, .5, 4, seat=v == 3)
            if x == W / 2: continue
            if v == 0: pendant(s, x, y, 2.6, 1, 2.2, mat((.1, .25, .18), .3))
            else: lantern(s, x, y, 2.75)
        fan(s, W / 2, 4.6, .3)
        if v == 3:
            for x in (1.5, W - 1.5): tube(s, x, 5.4, H - .17, .8)
        else: tube(s, W / 2 - .6, D - 1.0, H - .17, 1)
        with s.at(0, 2.7, rot=90):
            for i in (-1.2, 0, 1.2):
                with s.at(i, 0): art(s, .8, .6, 2.0)
        with s.at(W, 2.9, rot=-90): scroll(s, 2.1, 1.1); s.prop('ornate_mirror_01', 1.3, -.06, 1.6, k=1.2)
        for i in range(3): s.prop('plastic_crate_02', .35, D - 2.4, i * .25)
    elif v == 1:  # neighbourhood coffee shop with stalls
        front = mat((.7, .7, .68), .25, tex='tiles', scale=.5)
        dado(s, 1.2, mat((.25, .4, .35), .3, tex='tiles', scale=.5))
        for i in range(2):
            with s.at(W * (.25 + .5 * i), D - 1.0): stall(s, W / 2 - .05, i * 2 + 1, front)
        for x, y in extra:
            with s.at(x, y): hawker_table(s, (.5, .2, .06))
        for y in (1.4, 3.4, 5.4):
            for x in (1.4, W - 1.4): tube(s, x, y, None, 1.1, True)
        fan(s, W / 2, 2.4, .3); fan(s, W / 2, 4.8, .3)
        with s.at(W, 5.6, rot=-90): tv(s, 1.1, 2.4)
        s.prop('wall_clock', .05, 3, 2.3, rot=90, k=1.4)
        with s.at(0, 1.6, rot=90): art(s, 1.0, .7, 1.9)
        with s.at(W, 3.0, rot=-90): art(s, 1.2, .8, 1.9)
        for i in range(4): s.prop('plastic_crate_02', .35, 5.8, i * .25)
    else:  # modern food court style
        front = mat((.2, .2, .2), .4, tex='concrete')
        for i in range(2):
            with s.at(W * (.25 + .5 * i), D - 1.0): stall(s, W / 2 - .05, i * 3, front)
        for x, y in spots:
            with s.at(x, y): square_set(s, (.1, .25, .26) if y < 3 else (.5, .36, .12), OAK())
        for y in (1.6, 3.8, 5.6):
            s.span(.6, y, H - .5, W - .6, y + .08, H - .44, BLACK(), 0); s.span(.65, y + .01, H - .51, W - .65, y + .07, H - .5, LAMP(25), 0)
            s.light(W / 2, y, H - .55, 260, 4, .3)
        with s.at(.4, 5.6, rot=90): fridge(s)
        with s.at(0, 2.7, rot=90):
            s.box(0, -.02, 0, 4, .04, 1.1, OAK(), 0); art(s, 2.2, 1.1, 1.95)
        with s.at(W, 2.7, rot=-90): s.box(0, -.02, 0, 4, .04, 1.1, OAK(), 0); aircon(s, 2.8)
        plant(s, W - .45, 5.8, 1.8)
