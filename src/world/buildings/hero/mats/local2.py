"""High-tier interiors modelled on real Singapore rooms: cafes, restaurants, hotel rooms, plant rooms and unlit rooms."""
import math
import numpy as np
import furniture as F
import dress as X
from kit import mat, emit, picture, glass
from pieces import *

PALE = (.55, .42, .28)


def two(s, x, y, top, chair, r=.36, a=0, n=2):
    with s.at(x, y, rot=a):
        bistro(s, r, .75, top); cupset(s, .1, -.08)
        if s.chance(.5): cupset(s, -.12, .1)
        around(s, n, r + .3, chair)


def cafe(s, v):
    W, H, D = s.W, s.H, s.D
    daylight(s)
    if v == 0:  # roastery with a long curved timber bar
        pl = lime((.7, .62, .52)); oak = wood((.52, .34, .18))
        room(s, pl, mat((.5, .44, .36), .4, tex='cfloor', con=.5), pl)
        ambient(s, .5); slot(s, 1.6, 0, 1.6, D)
        baffles(s, 2.6, 0, W, D, H - .35, oak, .4, .25)
        # bar running into the room with a rounded end
        s.span(3.1, 1.8, 0, 3.9, D - 1, .95, oak); s.cyl(3.9, 1.8, 0, .8, .95, oak, n=40); s.span(3.9, 1.0, 0, W, 1.8, .95, oak)
        s.span(3.0, 1.8, .95, 3.95, D - 1, 1.0, oak); s.cyl(3.9, 1.8, .95, .9, .05, oak, n=40); s.span(3.9, .9, .95, W, 1.85, 1.0, oak)
        with s.at(3.5, 3.4, rot=90): espresso(s, 0, 0, 1.0)
        cupset(s, 3.3, 2.0, 1.0); cupset(s, 4.2, 1.2, 1.0); s.prop('ceramic_vase_03', 4.5, 1.5, 1.0, h=.3)
        for y in (2.0, 2.8, 3.6):
            with s.at(2.65, y): perch(s, (.15, .1, .07), .7, OAK())
        with s.at(4.3, .55): perch(s, (.15, .1, .07), .7, OAK())
        with s.at(3.5, 4.3, rot=90): vitrine(s, 0, 0, 1.0, .9)
        for y in (2.7, 4.1): spot(s, 3.3, y, 1.0, H - .37)
        for y in (2.0, 3.4): hang(s, 3.3, y, 2.2, 'cone', 1.6, BLACK(), .12)
        with R_(s, 4.0, 1.3): rows(s, 2.6, .9, 2, oak, lambda a, b, y, z, g: run(s, a, b, y, z, g, [(.7, .68, .62), (.3, .2, .12)], 'cup', .16, .12))
        with s.at(.32, 2.6, rot=90): bench(s, 3.6, (.65, .6, .52), True, oak)
        for y in (1.5, 2.7, 3.9):
            with s.at(1.15, y): bistro(s, .33, .75, oak, oak); cupset(s, 0, 0)
            with s.at(1.8, y, rot=-90): seat(s, (.65, .6, .52), oak, True, .3)
        for y in (2, 3.5): spot(s, .6, y, .9, aim=(-.4, 0, -1))
        with B_(s, 1.4): window(s, 2.2, 2.2, .3, oak, 3, 2, .4)
        s.prop('potted_plant_02', 2.75, D - .4, h=1.1)
    elif v == 1:  # mall cafe around a round column under a circular cove
        room(s, paint((.5, .4, .3)), polished((.22, .11, .05), 'parquet', 1., 1., .09), paint((.7, .62, .52)), back=darkwood((.08, .06, .05)))
        ambient(s, .3); spots(s, .8, 1.6)
        with B_(s, .9): window(s, 1.5, 2.4, .1, darkwood(), 2, 1, .4)
        s.cyl(2.2, 3.4, 0, .55, H, wood((.25, .16, .1)), n=32)
        s.lathe(2.2, 3.4, H - .2, [(1.9, 0), (1.9, .2)], paint((.7, .67, .62)), 48, cap=False)
        s.lathe(2.2, 3.4, H - .12, [(1.85, 0), (1.85, .05)], emit(4, (1, .85, .65)), 48, cap=False)
        for i in range(14):
            a = -2.2 + i * .09; b = a + .09
            s.rod((2.2 + .57 * math.cos(a), 3.4 + .57 * math.sin(a), 2.1 + .15 * math.sin(i)), (2.2 + .57 * math.cos(b), 3.4 + .57 * math.sin(b), 2.1 + .15 * math.sin(i + 1)), .015, LAMP(10), 6)
        with s.at(2.2, 2.6): bench(s, 1.6, (.15, .12, .1))
        with s.at(2.2, 2.05): bistro(s, .35, .6, darkwood()); cupset(s, 0, 0, .6)
        for e in (-.45, .45):
            with s.at(2.2 + e, 1.45, rot=180 + e * 30): seat(s, skin=leather((.15, .1, .07)), leg=BLACK())
        with B_(s, 3.2, 1.2): rows(s, 2.6, 1.2, 3, darkwood(), lambda a, b, y, z, g: run(s, a, b, y, z, g, [(.1, .15, .08), (.4, .25, .1), (.6, .55, .5)], 'bottle', .12, .28), lit=True)
        with s.at(3.2, D - 1.1): bar(s, 3.0, .6, 1.05, darkwood(), MARBLE(), True); espresso(s, -.9, 0, 1.05); vitrine(s, .8, 0, 1.05, 1.0)
        for x in (2.2, 3.2, 4.2): hang(s, x, D - 1.1, 2.2, 'tube', 1.5)
        two(s, 4.0, 3.0, darkwood(), lambda: seat(s, skin=leather((.15, .1, .07)), leg=BLACK()), a=60)
        with s.at(3.9, 1.6, rot=-15): s.box(0, 0, 0, .5, .05, 1.3, BLACK()); s.quad(0, -.03, .9, .44, .7, picture('poster'))
        with L_(s, 3): X.slats(s, 4, 2.6, wood((.4, .28, .18)), .1)
        two(s, .9, 4.3, darkwood(), lambda: seat(s, skin=leather((.15, .1, .07)), leg=BLACK()), a=90)
        two(s, .8, 1.2, darkwood(), lambda: seat(s, skin=leather((.15, .1, .07)), leg=BLACK()), a=20)
    elif v == 2:  # chain coffee house with a lit fascia
        room(s, paint((.55, .45, .36)), mat((.35, .28, .22), .3, tex='browntile', con=.5), paint((.72, .7, .66)), back=darkwood((.2, .12, .07)))
        ambient(s, .8); spots(s, .8, 1.3, y0=1)
        s.span(0, .3, 2.55, W, .5, H, darkwood((.06, .05, .04)))
        with s.at(.7, .3, 2.87, tilt=90): s.cyl(0, 0, 0, .22, .02, LAMP(6), n=24); s.cyl(0, 0, .02, .17, .005, darkwood((.06, .05, .04)), n=24)
        for i in range(16):
            if i not in (3, 10): s.box(1.4 + i * .19, .29, 2.78, .11, .02, .16 + .06 * (i in (0, 4, 11)), LAMP(4), 0)
        with B_(s, W / 2):
            for i in (-1.2, 0, 1.2): X.sign(s, i, 2.5, 1.1, .55, f'menu{int(i + 2) % 4}', glow=1.5)
            rows(s, 3.6, .8, 2, darkwood(), lambda a, b, y, z, g: run(s, a, b, y, z, g, [(.3, .15, .2), (.5, .35, .15), (.15, .1, .08)], 'pack', .14, .24), z0=1.2, lit=True)
        with s.at(W / 2, D - 1.2): bar(s, 3.8, .7, 1.05, darkwood((.2, .12, .07)), MARBLE()); espresso(s, -1.2, 0, 1.05); vitrine(s, .9, 0, 1.05, 1.5); till(s, -.1, -.1, 1.05)
        ch = lambda: seat(s, (.4, .28, .16), STEEL(), True, .32)
        for x, y in ((1.0, 1.4), (2.6, 1.3), (4.1, 1.6), (1.7, 2.7), (3.4, 2.8), (1.0, 3.9), (2.5, 4.0), (4.1, 3.9)): two(s, x, y, darkwood((.2, .12, .07)), ch, a=s.u(0, 90), n=3 if y > 2 else 2)
        sides(s, darkwood((.22, .13, .08)), .6, None, 1.2)
        for y in (1.5, 3.2): hang(s, 2.5, y, 2.3, 'cone', 1.4, BLACK(), .16)
        with L_(s, 2.8): frame(s, 'canvas1', 1.2, .8, 1.8)
        with R_(s, 2.8): frame(s, 'art3', 1.2, .8, 1.8)
        s.prop('potted_plant_01', .4, D - .6, h=1.2)
    else:  # heritage lounge bar with leather booths and terracotta
        room(s, lime((.32, .27, .22)), mat((.4, .18, .1), .3, tex='terracotta'), darkwood((.2, .1, .06)), back=darkwood((.15, .08, .05)))
        ambient(s, .15)
        lea = leather((.06, .04, .035))
        for x, r in ((.75, 90), (W - .75, -90)):
            with s.at(x, 2.2, rot=r):
                bench(s, 3.4, lea, True, darkwood()); s.box(0, .35, 0, 3.4, .2, 1.25, lea, .06)
                for e in (-1, 1): s.box(e * 1.7, -.3, 0, .5, 1.2, .95, lea, .08)
        with s.at(W / 2, 2.2):
            drum(s, .45, .55, darkwood()); s.cyl(0, 0, .62, .5, .015, glass(), n=32); s.cyl(0, 0, .64, .04, .08, LAMP(20))
        for x in (.45, W - .45):
            s.box(x, 4.5, 0, .8, .8, .9, darkwood((.2, .12, .08))); s.box(x, 4.7, .9, .7, .05, .6, emit(2.5, (1, .9, .75)), 0); run(s, x - .35, x + .4, 4.45, .9, .3, [(.4, .2, .05), (.1, .2, .1), (.6, .55, .5)], 'bottle', .12, .28)
            s.box(x, 4.5, 1.5, .9, .9, .5, darkwood()); light(s, x, 4.0, 1.2, 40, .5, .5, aim=(0, -1, -.3))
        with B_(s, W / 2):
            arch(s, 1.6, 2.8, darkwood(), darkwood((.05, .03, .02)))
            with s.at(0, -.03, 1.0): rows(s, 1.3, 1.0, 3, BRASS(), lambda a, b, y, z, g: run(s, a, b, y, z, g, [(.4, .2, .05), (.1, .2, .1)], 'bottle', .12, .26), .2, lit=True)
            for e in (-1.3, 1.3):
                with s.at(e, 0): X.sconce(s, 1.8, 1.5)
        with s.at(W / 2, 4.6): bistro(s, .35, .75, darkwood()); around(s, 2, .65, lambda: seat(s, (.45, .15, .06)), 90)
        spots(s, .7, 1.8); hang(s, W / 2, 2.2, 2.5, 'globe', 1.2, r=.15)
        for fr in (L_(s, 2.2), R_(s, 2.2)):
            with fr: X.sconce(s, 1.9, 1.5)


def dine(s, x, y, w, d, chair, cloth=(.8, .8, .78), nap=None, sides_=((-1, 0), (1, 0)), top=None):
    with s.at(x, y):
        if top: four(s, w, d, .75, top)
        else: clothed(s, w, d, cloth)
        for ex, ey in sides_:
            a = math.degrees(math.atan2(ex, -ey)); dist = (w if ex else d) / 2
            with s.at(0, 0, rot=a):
                place(s, 0, -dist + .2, .765, nap)
                with s.at(0, -dist - .28, rot=180): chair()
        s.cyl(0, 0, .765, .03, .08, LAMP(15))


def round_dine(s, x, y, r, n, chair, cloth=(.8, .8, .78)):
    with s.at(x, y):
        clothed(s, r * 2, r * 2, cloth, .45, True); s.cyl(0, 0, .76, r * .55, .03, glass(), n=32); flowers(s, 0, 0, .79, (.7, .4, .45), .8)
        for i in range(n):
            with s.at(0, 0, rot=i * 360 / n + 20):
                place(s, 0, -r + .2, .765)
                with s.at(0, -r - .3, rot=180): chair()


def restaurant(s, v):
    W, H, D = s.W, s.H, s.D
    daylight(s, .7)
    if v == 0:  # trattoria in a riverside shophouse
        brick = mat((.35, .18, .12), .9, tex='brick'); dw = darkwood((.2, .08, .05))
        room(s, paint((.55, .45, .38)), mat((.35, .17, .1), .4, tex='terracotta'), paint((.5, .42, .38)), back=brick)
        for x in (1.2, 3, 4.8):
            for y in (1.5, 3.5, 5.5): s.blob(x, y, H - .1, .9, 1.0, .2, felt((.45, .28, .28)), 16)
        ambient(s, .3, z=H - .4)
        sides(s, brick, 3, None, 1.0, .001)
        for y in (2.5, 4.5): s.span(0, y - .1, H - .25, W, y + .1, H, dw, 0)
        for i, x in enumerate((1.2, 3, 4.8)):
            with B_(s, x):
                if i == 1: arch(s, 1.1, 2.7, brick, darkwood()); frame(s, 'art0', .7, 1.0, 1.7)
                else:
                    window(s, 1.1, 1.4, 1.1, wood((.35, .2, .1)), 2, 2, .4)
                    for e in (-.3, .3): flowers(s, e, -.15, 1.05, (.6, .1, .1), .9)
        with L_(s, 3): arch(s, 1.1, 2.7, brick, darkwood()); frame(s, 'art3', .7, 1.0, 1.7)
        for y in (1.3, 4.8):
            with L_(s, y): window(s, 1.0, 1.4, 1.1, wood((.35, .2, .1)), 2, 2, .4)
        ch = lambda: seat(s, (.55, .5, .44), dw, False, .5)
        for x, y in ((1.4, 1.4), (4.5, 1.5), (3.0, 3.1), (1.3, 4.9), (4.6, 5.2), (3.0, 6.0)):
            dine(s, x, y, 1.2, 1.0, ch, nap=(.55, .06, .05), sides_=((-1, 0), (1, 0), (0, 1), (0, -1)) if y < 6 else ((-1, 0), (1, 0)))
            spot(s, x, y, 1.0, H - .35)
        with R_(s, 3.6, o=.3): credenza(s, 1.4, .9, m=dw); run(s, -.6, .2, 0, .9, .3, [(.1, .15, .08)], 'bottle', .12, .3)
        with R_(s, 3.6, 1.4, .04): rows(s, 2.4, .9, 2, dw, lambda a, b, y, z, g: run(s, a, b, y, z, g, [(.1, .15, .08), (.2, .06, .06)], 'bottle', .12, .3), .25, dw, True)
    elif v == 1:  # omakase counter in pale hinoki
        hin = wood((.6, .4, .22)); pl = lime((.3, .22, .16))
        room(s, pl, mat((.25, .16, .1), .4, tex='floorwood', con=.6), wood((.45, .3, .17)))
        ambient(s, .08)
        s.span(0, 0, 0, .9, D, H, pl, 0)
        with R_(s, 3.5): s.box(0, -.01, 0, D, .02, 1.0, wood((.4, .28, .18)), 0)
        with R_(s, 3.0): frame(s, 'scroll1', .6, 1.2, 1.9, hin)
        with R_(s, 5.0): X.sconce(s, 1.8, 1.2)
        with s.at(3.0, 3.2, rot=90):
            s.box(0, 0, 0, 5.6, .9, .85, hin); s.box(0, 0, .85, 5.7, 1.0, .08, hin)
            s.box(0, .3, .93, 5.2, .35, .18, hin)
            for x in steps(-2.6, 2.6, .75):
                s.box(x, -.15, .93, .3, .18, .02, darkwood(), 0); s.cyl(x + .22, -.1, .93, .03, .08, WHITE(), n=10)
                with s.at(x, -.8, rot=180):
                    perch(s, CLOTH((.4, .3, .22)), .62, hin); s.box(0, .18, .65, .36, .05, .25, CLOTH((.4, .3, .22)), .02)
        with L_(s, 3.6, o=.9):
            s.box(0, -.3, 0, 5.5, .6, .9, hin); s.box(0, -.3, 1.95, 5.4, .03, .01, LAMP(12), 0)
            rows(s, 5.5, .45, 1, hin, lambda a, b, y, z, g: run(s, a, b, y, z, g, [(.7, .68, .62), (.2, .2, .22), (.4, .3, .2)], 'cup', .3, .12, .5), .3, None, False, 1.5)
            s.box(0, -.02, 1.98, 5.5, .04, .8, hin, 0)
            run(s, -2, 2, -.3, .9, .2, [(.7, .68, .62), (.2, .2, .22)], 'cup', .4, .1)
            light(s, 0, -.6, 1.5, 60, 5, .2)
        strip(s, 3.2, .6, 3.2, 5.8, H, 1.0, .05, 40)
        ambient(s, .12, x0=.9)
        with B_(s, 4.9): s.box(0, -.02, 0, 2.0, .04, 1.0, hin, 0)
        with B_(s, 4.9, o=.04): frame(s, 'scroll0', .6, 1.2, 1.9, hin)
        with s.at(4.9, D - .3): credenza(s, 1.6, .8, m=hin); flowers(s, 0, 0, .8, (.8, .8, .75))
        for y in (2, 4, 6): spot(s, 5.0, y, .4)
    elif v == 2:  # casual all-day diner
        room(s, paint((.72, .72, .7)), mat((.5, .4, .28), .4, tex='parquet'), mat((.12, .1, .09), .8))
        baffles(s, 0, 0, W, D, H - .3, wood((.35, .22, .13)), .5, .12)
        ambient(s, .5, z=H - .35); spots(s, .8, 1.8, H - .32)
        with R_(s, 3.5): s.box(0, -.02, 0, D, .04, 1.1, paint((.1, .25, .2)), 0)
        for y in (2, 4.5):
            with R_(s, y): window(s, 1.8, 1.5, 1.2, BLACK(), 3, 2, .4)
        with B_(s, W / 2): s.box(0, -.02, 0, W, .04, 1.1, paint((.1, .25, .2)), 0); s.quad(.6, -.02, 2.0, 3.6, 1.6, picture('canvas2', .9))
        with s.at(W / 2, D - .35): bench(s, W - .4, (.12, .28, .22))
        with L_(s, 3.5):
            s.box(0, -.02, 0, 5, .04, H, paint((.15, .15, .16)), 0)
            for i in range(8):
                with s.at(-2 + (i % 4) * .6, -.04): frame(s, f'art{i % 6}', .45, .35, 1.5 + (i // 4) * .5, WHITE())
        ch = lambda: seat(s, (.3, .28, .26), BLACK(), False, .35)
        for x in (1.2, 3, 4.8): dine(s, x, D - 1.15, .8, .7, ch, sides_=((0, -1),), top=wood(PALE))
        with s.at(1.6, 2.0):  # trestle table
            s.box(0, 0, .72, 1.0, 2.2, .05, darkwood())
            for e in (-.8, .8):
                s.rod((-.4, e, 0), (.3, e, .72), .04, BLACK()); s.rod((.4, e, 0), (-.3, e, .72), .04, BLACK())
            for e in (-1, 1): s.box(e * .75, 0, .42, .35, 2.0, .05, darkwood()); s.box(e * .75, 0, 0, .05, 1.6, .42, BLACK())
            for y in (-.6, 0, .6): X.caddy(s, 0, y, .77)
        for x, y in ((4.5, 1.6), (4.3, 3.7), (1.8, 4.3)):
            with s.at(x, y):
                bistro(s, .5, .75, wood(PALE)); X.caddy(s, 0, 0, .75); around(s, 4, .78, ch, 30)
        for i in range(9): hang(s, 1.2 + (i % 3) * .4 if i < 6 else 4.3 + (i % 2) * .2, 1.8 + (i * .7) % 2.6, 2.2 + (i % 3) * .15, 'bulb', 1.2)
    else:  # formal Chinese dining room
        wv = mat((.3, .19, .1), .6, tex='oak', con=1., scale=.6)
        room(s, wv, carpet((.5, .45, .38), 'leafcarpet'), paint((.55, .5, .42)))
        sides(s, wv, 1.0, 1.6); ambient(s, .2)
        with B_(s, W / 2):
            clad(s, W, H, wv, 1.0, 1.6)
            with s.at(0, -.04): frame(s, 'canvas0', 2.0, 1.35, 2.0, darkwood(), .05)
            for e in (-1, 1):
                s.box(e * 1.9, -.4, 0, .4, .4, 1.1, darkwood((.25, .08, .05))); s.prop('brass_vase_01', e * 1.9, -.4, 1.1, h=.7)
        with s.at(W / 2, D - .4): credenza(s, 2.6, .9, m=mat((.55, .4, .2), .4, .3, 'oak')); lamp(s, -1, 0, .9, 1.5, .2); lamp(s, 1, 0, .9, 1.5, .2); flowers(s, 0, 0, .9)
        graze(s, 1.5, W - 1.5, D, 1)
        ch = lambda: seat(s, skin=leather((.05, .04, .04)), leg=darkwood(), arms=True, back=.5)
        for x, y in ((1.7, 1.7), (4.3, 3.6), (1.6, 4.9)):
            round_dine(s, x, y, .85, 6, ch); hang(s, x, y, 2.6, 'drum', 1.2, r=.28); spot(s, x, y - .5, 1.4, aim=(0, .25, -1))


def hotel(s, v):
    W, H, D = s.W, s.H, s.D
    daylight(s, .8)
    if v == 0:  # contemporary business hotel
        room(s, paint((.68, .66, .62)), carpet((.14, .14, .15), 'gridcarpet'))
        ambient(s, .45); spots(s, .7, 1.5); slot(s, 0, D - .8, W, D - .8)
        with L_(s, 3.0): s.box(0, -.01, 0, 4.4, .02, H, mat((.55, .54, .52), .9, tex='wallcover'), 0)
        with s.at(1.2, 2.5, rot=90): bed_(s, 1.9, acc=(.25, .22, .2), runner=False, head=1.3, headm=CLOTH((.3, .24, .18)))
        for y in (1.15, 3.85):
            s.cyl(.35, y, 0, .22, .55, darkwood()); s.box(.12, y, .8, .12, .35, .3, emit(6, (1, .92, .8)), 0); light(s, .4, y, 1.0, 20, .2)
        with s.at(W / 2 + .5, D - .5): couch(s, 1.8, (.55, .45, .35))
        with B_(s, W / 2 + .5):
            window(s, 3.0, 2.5, .1, BLACK(), 3, 1, .6, .25, 'canvas1')
            for e in (-1.6, 1.6):
                with s.at(e, 0): curtain(s, .5, H - .05, (.25, .22, .2))
        with s.at(W / 2 + .5, D - 1.4): drum(s, .3, .45, darkwood())
        with s.at(W - .3, 2.6, rot=-90): four(s, 1.6, .55, .75, mat((.1, .1, .1), .15, tex='marble2')); X.laptop(s, .2, 0, .75)
        with s.at(W - .9, 2.6, rot=90): seat(s, skin=leather((.4, .22, .1)), leg=darkwood(), arms=True)
        with R_(s, 2.6): screen(s, 1.2, 1.6, None)
        X.suitcase(s, 3.9, 4.0, 80)
    elif v == 1:  # classic room with a runner and a bathroom window
        room(s, paint((.62, .55, .46)), carpet((.32, .2, .11), 'leafcarpet'), back=paint((.6, .54, .46)))
        ambient(s, .6); s.span(0, D - 1, H - .35, W, D, H, paint(), 0); spots(s, .8, 1.5, y1=D - 1)
        with B_(s, 1.5):
            s.box(0, -.01, 0, 3, .02, H - .35, paint((.2, .17, .15)), 0)
            for i in (-.6, 0, .6):
                with s.at(i, -.02): frame(s, 'carving', .5, .9, 1.85, darkwood())
        with s.at(1.5, D - 1.15): bed_(s, 1.8, acc=(.4, .4, .15), headm=CLOTH((.4, .36, .32)))
        with s.at(1.5, D - 2.6): s.box(0, 0, .1, 1.3, .4, .35, CLOTH((.4, .36, .32)), .04)
        bedside(s, 2.85, D - .3)
        with B_(s, 3.7): F.door(s, wood((.35, .25, .16))); X.grille(s, 0, 2.25)
        with s.at(W - .3, 2.2, rot=-90): four(s, 1.8, .55, .75, wood((.35, .25, .16)), wood((.35, .25, .16))); X.mug(s, .5, 0, .75); X.paper(s, -.3, 0, .75, 2)
        with s.at(W - .9, 2.2, rot=90): X.chair(s, wood((.35, .25, .16)), CLOTH((.4, .42, .25)))
        with R_(s, 2.2): screen(s, 1.1, 1.6, None)
        with s.at(.8, 1.5, rot=50): tub(s, (.4, .36, .3))
        with L_(s, 1.6): frame(s, 'canvas1', 1.0, .7, 1.7, darkwood())
        X.suitcase(s, 2.7, 3.6, 20)
    elif v == 2:  # compact twin room
        room(s, paint((.62, .52, .64)), mat((.52, .4, .28), .4, tex='floorwood', con=.5))
        ambient(s, .5); spots(s, .8, 1.6)
        with B_(s, W / 2): s.box(0, -.02, 0, W, .04, 1.1, wood((.35, .28, .22)), 0); s.quad(-.6, -.01, 1.85, 3.0, 1.3, picture('canvas1', .9))
        for x in (1.0, 2.9):
            with s.at(x, D - 1.15): bed_(s, 1.1, runner=False, head=.1, headm=darkwood())
        bedside(s, 1.95, D - .3, wood((.35, .28, .22)))
        with s.at(W - .25, 1.8, rot=-90): s.box(0, 0, .72, 1.6, .45, .04, wood((.35, .28, .22))); X.bottle(s, .5, 0, .76); X.laptop(s, -.2, 0, .76)
        with s.at(W - .8, 1.8, rot=90): seat(s, (.3, .12, .25), BLACK())
        with R_(s, 1.8): screen(s, 1.0, 1.6, None)
        with L_(s, 1.8):
            for i in (-.5, 0, .5):
                with s.at(i, 0): frame(s, 'art2', .35, .35, 1.6, WHITE())
        X.suitcase(s, .4, 1.5, 80); X.bag(s, 3.8, 3.0, rot=30)
    else:  # grand hotel room with mirrored panels
        room(s, mat((.56, .47, .35), .9, tex='wallcover'), mat((.32, .19, .09), .35, tex='parquet'))
        z = F.cove(s, .5, .2, k=1.3); ambient(s, .6, z=z - .05)
        for x in (.25, W - .25):
            for y in (1.3, 2.8, 4.3): spot(s, x, y, .7, z)
        with s.at(1.2, 2.4, rot=90): bed_(s, 1.9, runner=False, head=1.4, headm=CLOTH((.5, .45, .38)))
        with L_(s, 2.6): s.box(0, -.01, 0, 3.2, .02, z, darkwood((.2, .12, .08)), 0)
        bedside(s, .35, 1.0); bedside(s, .35, 3.8)
        with B_(s, W / 2 + .4):
            for e in (-1.1, 1.1):
                with s.at(e, 0): s.box(0, -.02, .3, .9, .04, 2.0, wood(PALE)); s.box(0, -.045, .4, .7, .01, 1.8, mirror(), 0)
        with s.at(W / 2 + .4, D - .5): couch(s, 1.8, (.6, .56, .5))
        with s.at(W / 2 + .4, D - 1.45): drum(s, .38, .42, mat((.65, .6, .52), .3)); flowers(s, 0, 0, .42, (.7, .5, .3), .7)
        with s.at(3.0, 2.8): X.rug(s, 2.2, 3.4, (.5, .46, .4))
        with s.at(W - .6, 3.3, rot=-60): tub(s, (.5, .3, .2))
        with s.at(W - .3, 1.6, rot=-90): four(s, 1.3, .55, .75, wood(PALE), wood(PALE))
        with s.at(W - .9, 1.6, rot=90): seat(s, (.55, .5, .42), wood(PALE), True)
        with R_(s, 1.6): frame(s, 'canvas1', 1.0, .7, 1.6, wood(PALE))


# ---- plant rooms ----
JACKET = lambda: mat((.7, .7, .7), .35, 1, 'metal', .5)
BLUE = lambda: mat((.03, .1, .5), .4)


def pipe(s, pts, r=.12, m=None):
    m = m or JACKET()
    for p, q in zip(pts, pts[1:]):
        s.rod(p, q, r, m, 16)
        L = math.dist(p, q)
        for t in np.arange(.4, L, .9):
            a = [p[i] + (q[i] - p[i]) * t / L for i in range(3)]; b = [p[i] + (q[i] - p[i]) * (t + .03) / L for i in range(3)]
            s.rod(a, b, r * 1.03, STEEL(), 16)
    for p in pts[1:-1]: s.ball(*p, r, m)


def valve(s, p, axis='z', r=.12):
    x, y, z = p; d = {'x': (.1, 0, 0), 'y': (0, .1, 0), 'z': (0, 0, .1)}[axis]
    s.rod((x - d[0] * 1.3, y - d[1] * 1.3, z - d[2] * 1.3), (x + d[0] * 1.3, y + d[1] * 1.3, z + d[2] * 1.3), r * 1.5, BLUE(), 16)
    s.rod((x, y, z), (x, y - r - .2, z), .02, STEEL())
    with s.at(x, y - r - .2, z, tilt=90):
        s.lathe(0, 0, 0, [(.15, 0), (.15, .03)], BLACK(), 16, cap=False); s.box(0, 0, 0, .3, .02, .02, BLACK(), 0); s.box(0, 0, 0, .02, .3, .02, BLACK(), 0)


def gauge(s, x, y, z):
    s.rod((x, y, z), (x, y - .03, z), .06, WHITE(), 12)


def batten(s, x, y, z, along=False):
    sx, sy = (.1, 1.3) if along else (1.3, .1)
    s.box(x, y, z, sx, sy, .06, LAMP(25), 0); light(s, x, y, z - .05, 110, max(sx, .3), max(sy, .3))
    for e in (-.5, .5): s.rod((x + (0 if along else e), y + (e if along else 0), z), (x + (0 if along else e), y + (e if along else 0), s.H), .005, STEEL(), 6)


def switchboard(s, n, m):
    for i in range(n):
        x = (i - (n - 1) / 2) * .8
        s.box(x, 0, 0, .79, .6, 2.2, m)
        for z in (.6, 1.2, 1.7): s.box(x, -.302, z, .76, .006, .008, BLACK(), 0)
        s.box(x - .05, -.31, 1.3, .22, .02, .22, BLACK()); s.box(x + .3, -.32, .9, .03, .03, .14, BLACK(), 0)
        for j, c in enumerate(((1, .1, .1), (1, .6, .1), (.1, .3, 1))): s.box(x - .15 + j * .1, -.31, 1.9, .035, .02, .035, emit(6, c), 0)
        X.sign(s, x - .05, .9, .2, .1, 'sign', -.3); s.box(x + .2, -.305, 1.4, .08, .005, .08, mat((.7, .55, .05)), 0)


def plantroom(s, v):
    W, H, D = s.W, s.H, s.D
    wl = paint((.68, .68, .66)) if v != 2 else mat((.5, .5, .49), .9, tex='concrete', con=.6)
    fl = [mat((.45, .45, .45), .35, tex='cfloor', con=.5), mat((.3, .32, .33), .35, tex='cfloor', con=.5), mat((.22, .3, .26), .35, tex='cfloor', con=.5), mat((.4, .4, .4), .35, tex='cfloor', con=.5)][v]
    room(s, wl, fl, wl); ambient(s, .35); daylight(s, .4)
    grey = mat((.55, .57, .56), .45, .2)
    if v == 0:  # LV switch room with orange containment
        with s.at(W / 2, D - .4): switchboard(s, 5, grey)
        with s.at(.4, 2.4, rot=90): switchboard(s, 4, grey)
        with s.at(W - .4, 4.3, rot=-90): switchboard(s, 2, grey)
        orange = mat((.6, .22, .05), .5)
        s.span(.3, D - .5, 2.7, W - .3, D - .2, 2.8, orange, 0); s.span(.3, 1, 2.7, .6, D - .2, 2.8, orange, 0)
        for x in (1.0, 2.6, 4.0): s.box(x, D - .35, 2.2, .3, .1, .5, orange, 0)
        s.span(.6, D - 1.7, 0, W - .6, D - .9, .008, mat((.04, .04, .04), .8), 0)
        s.span(1.3, 1.2, 0, 1.38, 4.2, .005, mat((.7, .5, .05)), 0)
        X.extinguisher(s, W - .3, 2.6, -90)
        with R_(s, 1.6): X.sign(s, 0, 1.6, .45, .6, 'placard')
        s.span(1.2, D - 2.6, 0, 3.8, D - 1.7, .008, mat((.04, .04, .04), .8), 0)
        X.tray(s, (0, 3.0, H - .25), (W, 3.0))
        batten(s, 2.8, 2, H - .4); batten(s, 2.8, 4, H - .4)
    elif v == 1:  # chiller hall with jacketed pipework
        body = mat((.55, .55, .45), .4, .2)
        for x in (1.3,):
            s.box(x, 3.6, 0, 1.6, 3.4, .15, wl)
            s.rod((x, 2.2, .75), (x, 5.2, .75), .5, body, 24); s.rod((x, 2.4, 1.6), (x, 4.8, 1.6), .32, body, 24)
            for y in (2.6, 4.8): s.box(x, y, .15, 1.2, .1, 1.5, STEEL())
            s.box(x + .75, 3.2, .9, .3, 1.0, .9, grey); s.box(x + .91, 3.2, 1.4, .01, .25, .15, emit(3, (.3, .8, .5)), 0)
        for i, y in enumerate((2.0, 3.4)):
            px = 3.6 + i * .6
            pipe(s, [(1.3, 2.2 if i == 0 else 5.2, .75), (1.3, 1.8 if i == 0 else 5.6, .75), (px, 1.8 if i == 0 else 5.6, .75), (px, 1.8 if i == 0 else 5.6, H - .5), (px, 0, H - .5)], .16)
            valve(s, (px, 1.8 if i == 0 else 5.6, 1.6), 'z', .16); gauge(s, px + .25, (1.8 if i == 0 else 5.6) - .1, 2.0)
        for y in (1.0, 3.0, 5.0):
            for x in (3.2, 4.6): s.box(x, y, 0, .08, .08, H - .7, STEEL(), 0)
            s.box(3.9, y, H - .74, 1.5, .08, .08, STEEL(), 0)
        pipe(s, [(0, D - .3, 2.4), (W, D - .3, 2.4)], .14); pipe(s, [(0, D - .3, .5), (W, D - .3, .5)], .1)
        for i, x in enumerate((2.4, 2.9)):
            pipe(s, [(x, 3.0 + i, 0), (x, 3.0 + i, H - .9), (0, 3.0 + i, H - .9)], .1); valve(s, (x, 3.0 + i, 1.3), 'z', .1)
        for z in (1.2, 2.0): pipe(s, [(W - .2, 0, z), (W - .2, D, z)], .08)
        pipe(s, [(.6, 0, H - .4), (.6, D, H - .4)], .15)
        for x in (.8, 1.6, 2.4, 3.2): pipe(s, [(x, D - .3, .5), (x, D - .3, 2.4)], .07); valve(s, (x, D - .3, 1.9), 'z', .07)
        pipe(s, [(0, 4.6, H - .6), (W, 4.6, H - .6)], .12)
        for x in (3.2, 4.6): s.box(x, 1.0, 0, .1, .1, .3, mat((.7, .5, .05)), 0)
        s.span(2.2, .8, 0, 2.28, 5.5, .005, mat((.7, .5, .05)), 0)
        batten(s, 2.6, 2.5, H - .3, True); batten(s, 2.6, 4.8, H - .3, True)
    elif v == 2:  # pump set
        for i, x in enumerate((1.2, 2.5, 3.8)):
            s.box(x, 4.0, 0, .9, 2.0, .2, wl)
            s.rod((x, 3.2, .6), (x, 4.0, .6), .3, mat((.06, .08, .15), .4), 20); s.rod((x, 4.0, .6), (x, 4.6, .6), .36, mat((.06, .08, .15), .4), 20)
            s.box(x, 3.9, .2, .5, 1.4, .2, BLACK())
            pipe(s, [(x, 4.4, .9), (x, 4.4, 2.3), (x, D - .5, 2.3)], .12); valve(s, (x, 4.4, 1.5))
            pipe(s, [(x, 4.7, .6), (x, D - .4, .6)], .12); gauge(s, x + .2, 4.3, 1.9)
        pipe(s, [(0, D - .5, 2.3), (W, D - .5, 2.3)], .2); pipe(s, [(0, D - .4, .6), (W, D - .4, .6)], .2)
        s.rod((0, 2.5, H - .3), (W, 2.5, H - .3), .05, mat((.45, .06, .05), .5), 10)
        for x in (.8, 1.4, 4.2): pipe(s, [(x, 0, H - .55), (x, D, H - .55)], .13)
        with s.at(.3, 1.8, rot=90): switchboard(s, 2, grey)
        s.span(.8, 2.7, 0, 4.3, 2.78, .005, mat((.7, .5, .05)), 0)
        X.extinguisher(s, W - .3, 1.5, -90)
        batten(s, W / 2, 1.6, H - .4); batten(s, W / 2, 3.6, H - .4)
    else:  # riser and header gallery
        for i, z in enumerate((.8, 1.6, 2.4)):
            pipe(s, [(.4, 0, z), (.4, D - .5, z), (W - .4, D - .5, z)], .2 if i == 0 else .14)
            valve(s, (1.5 + i, D - .5, z), 'x', .2 if i == 0 else .14)
        for x in (1.2, 2.5, 3.8):
            pipe(s, [(x, D - .5, 2.4), (x, D - .5, H)], .1); s.box(x + .5, D - .5, 0, .1, .1, 2.2, STEEL(), 0)
        pipe(s, [(W - .5, 3, 0), (W - .5, 3, H)], .18); valve(s, (W - .5, 3, 1.3), 'z', .18)
        X.tray(s, (2.5, 0, H - .3), (2.5, D))
        valve(s, (2.0, 4.5, 2.0), 'y', .16); s.span(1.0, 1.0, 0, 1.08, 3.0, .005, mat((.7, .5, .05)), 0)
        pipe(s, [(.4, 3.5, .8), (2.0, 3.5, .8), (2.0, 3.5, 2.0), (2.0, D - .5, 2.0)], .16); valve(s, (1.2, 3.5, .8), 'x', .16)
        for x in (1.0, 3.0, 4.4): pipe(s, [(x, D - .25, 0), (x, D - .25, H)], .05, BLUE() if x == 3.0 else None)
        pipe(s, [(.4, 2.2, 2.4), (W, 2.2, 2.4)], .12)
        s.prop('utility_box_02', W - .3, 4.6, rot=-90)
        batten(s, 1.6, 2.5, H - .4, True); batten(s, 3.4, 3.5, H - .4, True)


def dark(s, v):
    W, H, D = s.W, s.H, s.D
    daylight(s, 2.4)
    tile = mat((.75, .75, .73), .9, tex='ceiling', con=.7)
    if v == 0:
        room(s, paint(), carpet((.2, .2, .2)), tile)
        with s.at(W / 2, 2.3, rot=180): desk_(s, 1.6, on=False)
        with s.at(1, D - .25): credenza(s, 1.6, 1.1)
        with B_(s, W - 1): s.box(0, -.01, 0, .95, .02, 2.1, emit(1.5, (1, .95, .9)), 0); light(s, 0, -.1, 1.2, 30, .9, 2, aim=(0, -1, 0))
        with L_(s, 2.4): X.board(s, 1.8)
    elif v == 1:
        room(s, paint(), carpet((.2, .2, .2)), tile)
        with s.at(W / 2, 2.4): pod(s, 2, WHITE(), (.45, .45, .45))
        with s.at(W / 2, D - .3): credenza(s, 2.4, .9); X.printer(s, .5, 0, .9)
        exit_(s, .8, D - .05, 2.4)
    elif v == 2:  # shuttered stall
        room(s, paint((.6, .6, .58)), mat((.4, .4, .4), .4, tex='granite'), mat((.5, .5, .5), .9, tex='concrete'))
        sh = mat((.5, .5, .5), .5, .6)
        for x in (1.05, 3.15):
            s.box(x, D - .1, 0, 1.9, .05, 2.2, sh, 0)
            for z in np.arange(.05, 2.2, .08): s.box(x, D - .13, z, 1.9, .02, .02, mat((.3, .3, .3), .5, .6), 0)
            s.box(x, D - .12, 2.25, 1.9, .1, .4, mat((.4, .15, .1) if x < 2 else (.15, .25, .35), .5))
        X.tray_rack(s, 3.4, 2.6, 20); s.prop('plastic_crate_03', .6, 3.2, rot=10); s.prop('plastic_crate_03', .6, 3.2, .28, rot=25)
        exit_(s, W / 2, D - .2, 2.4); s.rod((0, 2, H - .2), (W, 2, H - .2), .03, mat((.4, .08, .06)), 8)
    else:
        room(s, paint((.7, .68, .64)), mat((.35, .22, .12), .4, tex='planks'))
        with s.at(W / 2, D - .6): couch(s, 2.4, (.12, .12, .12))
        for e in (-1, 1): bedside(s, W / 2 + e * 1.6, D - .4, k=.3)
        with B_(s, W / 2): frame(s, 'canvas1', 1.4, .9, 1.7)
        with s.at(W / 2, D - 1.8): drum(s, .4, .4, darkwood())
        spot(s, W - .8, D - 1, .3); fan_(s, W / 2, 2.4, .1)
