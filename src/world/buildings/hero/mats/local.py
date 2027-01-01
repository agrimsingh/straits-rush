"""High-tier interiors modelled on real Singapore rooms: offices, meeting rooms, lobbies and shops.
Each variant follows one photographed example."""
import math
import numpy as np
import furniture as F
import dress as X
from kit import mat, emit, picture, glass
from pieces import *

PALE = (.55, .42, .28)
TEAKC = (.32, .17, .08)


def office(s, v):
    W, H, D = s.W, s.H, s.D
    daylight(s)
    if v == 0:  # executive suite: dark marble, gilt cove, lounge chairs
        room(s, paint((.72, .7, .66)), polished((.05, .045, .04), 'marble2', 1., .8), mat((.65, .5, .28), .5, .3))
        z = F.cove(s, .7, .25, k=1.5)
        for x in (.35, W - .35):
            for y in steps(0, D, 1.3): spot(s, x, y, .9, z)
        ambient(s, .5, z=z - .05)
        with B_(s, 1.2, o=.0): s.box(0, -.02, 0, 2.4, .04, z, mat((.6, .48, .3), .45, .4), 0); screen(s, 1.6, 1.6, None)
        with B_(s, 3.45): X.slats(s, 2.1, z, wood((.4, .3, .22)), .06)
        with s.at(3.4, D - .3): credenza(s, 1.9, .8, m=wood((.35, .25, .18))); s.prop('brass_vase_03', .5, 0, .8, h=.35)
        with s.at(3.3, 3.6, rot=180): slab(s, 1.7, .8, wood((.35, .25, .18)), wood((.35, .25, .18))); X.laptop(s, .2, .1, .75); X.paper(s, -.4, 0, .75, 2)
        with s.at(3.3, 4.4): task(s, (.3, .16, .08), True)
        with L_(s, 2.6): frame(s, 'carving', 1.6, 1.2, 1.6, darkwood())
        s.cyl(1.6, 2.0, 0, 1.25, .012, carpet((.55, .52, .47), 'leafcarpet'), n=40)
        with s.at(1.6, 2.0):
            drum(s, .4, .45, MARBLE(), BRASS()); flowers(s, 0, 0, .45, (.8, .78, .7), .7)
            around(s, 3, .95, lambda: tub(s, (.6, .56, .5), (.35, .14, .07)), 60)
        with s.at(3.6, 1.6, rot=-120): tub(s, (.6, .56, .5), (.35, .14, .07))
    elif v == 1:  # small project room: green acoustic wall, round table
        room(s, paint(), carpet((.18, .18, .19)), back=mat((.12, .23, .15), .95, tex='quilt'))
        ambient(s, .8); spots(s, .8, 1.4); slot(s, .5, 1, .5, D - .5); slot(s, W - .5, 1, W - .5, D - .5)
        with B_(s, W / 2): screen(s, 1.9, 1.6, 'screen6')
        with s.at(W / 2, 2.3):
            bistro(s, .8, .75, wood(PALE), WHITE())
            around(s, 6, 1.1, lambda: task(s), 20)
            X.laptop(s, .25, -.25, .75); X.bottle(s, -.3, .1, .75); X.mug(s, .1, .35, .75)
        with L_(s, 2.6): X.board(s, 2.2, 1.5)
        with s.at(W - .25, 2.5, rot=-90): credenza(s, 1.8, .8, m=wood(TEAKC)); F.files(s, -.6, 0, .8, 5); s.prop('potted_plant_04', .5, 0, .8)
        X.bin_(s, .3, D - .4); X.bag(s, 3.9, 1.0, rot=40)
        with L_(s, 4.5): window(s, 1.6, 2.4, .2, STEEL(), 1, 1, .6, img='canvas2')
    elif v == 2:  # team room behind black-framed glass
        room(s, paint(), carpet((.2, .2, .2)), mat((.75, .75, .73), .9, tex='ceiling', con=.7), back=mat((.04, .06, .13), .95, tex='quilt'), x0=-3)
        with s.at(0, D / 2, rot=90): partition(s, D, H, bay=1.1)
        for y in (1.5, 3.8):
            with s.at(-1.6, y, rot=90): desk_(s)
            troffer(s, -1.5, y, .6, .6)
        for x in (1.3, 3.2):
            for y in (1.4, 3.6): troffer(s, x, y, .3, 1.2, 1.2)
        F.vent(s, W / 2, 2.5); ambient(s, .6)
        with B_(s, W / 2): screen(s, 1.8, 1.55, 'screen5')
        with s.at(W / 2, 2.4):
            slab(s, 1.2, 2.6, wood(PALE), BLACK())
            for y in (-.85, 0, .85):
                for e in (-1, 1):
                    with s.at(e * .9, y, rot=-e * 90): task(s, (.22, .22, .23), True)
            s.box(0, 0, .75, .12, .3, .01, BLACK(), 0); X.laptop(s, -.25, -.5, .75); X.paper(s, .3, .5, .75)
        with s.at(W - .5, D - .6, rot=-30): s.box(0, 0, .6, .7, .03, 1.0, WHITE()); s.rod((0, .05, 0), (0, .05, 1.6), .015, STEEL())
        X.bin_(s, W - .3, 1.0)
    else:  # partner's office: walnut slats, loop light, built-in media wall
        room(s, paint((.72, .7, .67)), carpet((.3, .22, .16)))
        with R_(s, D / 2): X.slats(s, D, H, wood(TEAKC), .09)
        ambient(s, .6); ring(s, W / 2, 2.8, H - .12, 1.4, 1.4, 1.2, WHITE()); spots(s, .7, 2.2)
        with B_(s, W / 2):
            s.box(0, -.2, 0, 3.2, .4, .75, wood(TEAKC)); s.box(0, -.05, .75, 3.2, .1, 1.5, paint((.7, .68, .65)), 0)
            for e in (-1, 1): s.box(e * 1.6, -.2, 0, .06, .4, 2.3, wood(TEAKC))
            s.box(0, -.2, 2.25, 3.26, .4, .06, wood(TEAKC)); s.box(0, -.3, 2.23, 3.1, .02, .01, LAMP(10), 0)
            with s.at(0, -.1): screen(s, 2.0, 1.5, 'screen0')
            s.prop('ceramic_vase_02', 1.2, -.25, .75); X.stack(s, -1.2, -.25, .75)
        with s.at(W / 2, 2.5, rot=180):
            four(s, 2.0, 1.0, .75, wood(TEAKC), wood(TEAKC)); X.laptop(s, 0, 0, .75); X.paper(s, .5, -.1, .75, 2); X.mug(s, -.6, .1, .75)
        for e in (-1, 1):
            with s.at(W / 2 + e * .5, 3.35): seat(s, skin=leather((.35, .15, .06)), leg=CHROME(), arms=True, back=.5)
            with s.at(W / 2 + e * .5, 1.65, rot=180): seat(s, skin=leather((.35, .15, .06)), leg=CHROME(), arms=True, back=.5)
        with L_(s, 2.6): frame(s, 'canvas1', 1.5, 1.0, 1.6)
        tree(s, .4, D - .5, 1.7, (.1, .1, .1))
        graze(s, .5, W - .5, D, .6)


def office_open(s, v):
    W, H, D = s.W, s.H, s.D
    E = 5
    daylight(s)
    tile = mat((.75, .75, .73), .9, tex='ceiling', con=.7)
    if v == 0:  # neutral corporate floor with glazed rooms
        room(s, paint(), carpet((.2, .2, .2)), tile, x0=-E, x1=W + E, extra=3.5)
        for x in steps(-E, W + E, 2.4):
            for y in steps(0, D + 3.5, 2.4): troffer(s, x, y, 1.2, .3, 1.1)
        ambient(s, .5, x0=-E, x1=W + E)
        for y in (1.6, 5.0):
            with s.at(5.6, y): pod(s, 3, WHITE(), (.45, .45, .45))
            with s.at(3.05, y, rot=-90): credenza(s, 1.5, 1.05, .45)
            with s.at(10.5, y): pod(s, 3, WHITE(), (.45, .45, .45))
        with s.at(1.2, 4.5, rot=90): partition(s, 9, H, STEEL(), 1.5, t=.03)
        s.box(-.9, 6.5, 0, 4.2, .1, H, paint(), 0)
        with s.at(-.8, 3.5): bistro(s, .6, .75, WHITE(), WHITE()); around(s, 4, .9, lambda: task(s), 45)
        for i, x in enumerate(steps(-E, W + E, 3.4)):
            with s.at(x, D): partition(s, 3.4, H, STEEL(), 1.7, t=.03)
            s.box(x + 1.7, D + 1.75, 0, .1, 3.5, H, paint(), 0)
            with s.at(x, D + 1.8): four(s, 1.6, .9, top=WHITE())
            for e in (-.4, .4):
                with s.at(x + e, D + 1.1, rot=180): task(s)
            with s.at(x, D + 3.5): screen(s, 1.4, 1.5, 'screen6' if i % 2 else None)
        s.box(2.2, 7.6, 0, .7, .7, H, paint())
        with s.at(5, 8.4): credenza(s, 2.4, .9); X.printer(s, -.5, 0, .9)
        tree(s, 1.8, 8.4, 1.8, (.1, .1, .1))
    elif v == 1:  # branded floor: one strong blue wall, red-edged desks
        room(s, paint(), carpet((.25, .25, .25)), tile, x0=-E, x1=W + E)
        with B_(s, 6): s.box(0, -.02, 0, 6, .04, H, paint((.03, .12, .6)), 0)
        with B_(s, .5): s.box(0, -.02, 1.0, 3.5, .04, 1.4, paint((.45, .07, .06)), 0)
        with s.at(.5, D - .4): bar(s, 3.4, .6, 1.0, WHITE(), WHITE())
        with B_(s, .5, 1.5, .05): s.box(0, -.15, .3, 3.4, .3, .7, WHITE())
        for x in steps(-E, W + E, 2.4):
            for y in steps(0, D, 2.2): troffer(s, x, y, 1.2, .6, .9)
        ambient(s, .5, x0=-E, x1=W + E)
        for x in (1.8, 6.2, 10.5, -2.6):
            for y in (1.7, 5.0):
                with s.at(x, y): pod(s, 2, wood(PALE), (.6, .6, .6), 1.4, edge=mat((.5, .06, .05), .4))
        with s.at(4.0, 3.9, rot=90): greenery(s, 1.4, 1.1)
        with s.at(6.2, 8.6): credenza(s, 3.0, .9); greenery_top(s, 3.0, .9)
        exit_(s, 2.6, 7.5); graze(s, 3, 9, D, .8)
        with s.at(-1.5, 8.6): credenza(s, 2, .9); X.printer(s, 0, 0, .9)
    elif v == 2:  # workplace cafe and collaboration zone
        room(s, paint(), stone((.6, .6, .58), .2), x0=-E, x1=W + E, back=paint((.6, .4, .36)))
        ambient(s, .7)
        for x in (1.5, 6.5):
            for i in range(3): s.box(x, 4.5, H - .08 - i * .06, 3.6 - i * .5, 5.6 - i * .5, .05, paint((.74 - i * .04,) * 3), .02)
            for e in (-1, 1): strip(s, x + e * 1.85, 1.8, x + e * 1.85, 7.2, H, .8)
        slot(s, 4, 0, 4, D, w=.12); spots(s, .7, 2.4, x0=-E, x1=W + E)
        s.box(3.5, 4.3, 0, 5.5, 5, .01, mat((.55, .42, .3), .4, tex='parquet'), 0)
        with B_(s, 3, 1.3): rows(s, 3.6, 1.0, 2, wood(PALE), lambda a, b, y, z, g: run(s, a, b, y, z, g, [(.75, .74, .7), (.6, .4, .3), (.3, .3, .3)], 'cup', .14, .12), lit=True)
        with s.at(3, D - 1.3): bar(s, 3.8, .7, 1.0, WHITE(), MARBLE()); espresso(s, -.8, 0, 1.0)
        for x in steps(1.6, 4.4, .7):
            with s.at(x, D - 2.1): perch(s, (.55, .2, .08))
        with B_(s, 6.8, .3): F.greenwall(s, 2.2, 2.3)
        with B_(s, -2): X.slats(s, 3, H, wood((.45, .3, .25)))
        for x, y in ((1.6, 1.9), (4.6, 2.3), (3.0, 4.2), (6.4, 4.6)):
            with s.at(x, y):
                bistro(s, .45, .75, wood(PALE)); cupset(s, .1, .1); around(s, 4, .72, lambda: seat(s, (.55, .2, .08), BLACK(), back=.3), 45)
            hang(s, x, y, 2.2, 'globe', 1.2)
        with s.at(-1.2, 4, rot=90): bench(s, 4, (.6, .38, .33))
        with s.at(9, 4, rot=90): pod(s, 3, WHITE())
        tree(s, 7.3, 6.5, 2.0, (.08, .08, .08)); tree(s, .2, 7.5, 1.9, (.08, .08, .08)); exit_(s, -.5, 7)
    else:  # exposed soffit over a collaboration lounge and a framed booth
        c = mat((.55, .55, .55), .9, tex='concrete')
        room(s, paint((.7, .7, .68)), mat((.4, .4, .39), .35, tex='cfloor', con=.6), c, x0=-E, x1=W + E)
        services(s, (.6, .6, .6), -E, W + E)
        baffles(s, 0, 3.5, W, 8.5, H - .75, paint((.7, .7, .7)), .2, .12)
        ambient(s, .6, x0=-E, x1=W + E, z=H - .8)
        for x in steps(-E, W + E, 2.5):
            for y in (2, 5, 7.5): spot(s, x, y, 1.2, H - .78)
        # booth
        with s.at(4.2, 4.8):
            f = BLACK()
            for e in (-1, 1):
                for q in (-1, 1): s.box(e * 1.5, q * 1.1, 0, .08, .08, 2.2, f)
                s.box(0, e * 1.1, 2.15, 3.08, .08, .08, f); s.box(e * 1.5, 0, 2.15, .08, 2.2, .08, f)
            s.box(0, 0, 0, 3, 2.2, .012, carpet((.3, .25, .2), 'carpet2'), 0)
            with s.at(0, .7): couch(s, 2.4, (.5, .36, .28))
            with s.at(0, -.2): drum(s, .4, .45, OAK())
            for e in (-1, 1):
                with s.at(e * .9, -.6, rot=180 - e * 30): tub(s, (.5, .36, .28))
            hang(s, 0, 0, 1.9, 'drum', 1.5, r=.25)
        with s.at(5.4, 1.5):
            four(s, 2.4, .8, 1.0, wood(PALE)); s.box(0, .42, 1.0, 2.4, .04, .4, felt((.15, .15, .16)))
            for x in (-.8, 0, .8):
                with s.at(x, -.65): perch(s, (.12, .12, .12), .72, OAK())
            X.laptop(s, -.7, -.1, 1.0)
        with s.at(1.5, 2.2): drum(s, .4, .45, darkwood()); around(s, 3, .95, lambda: tub(s, (.25, .25, .26)), 30)
        with s.at(-2.5, 5, rot=90): pod(s, 3, wood(PALE), (.2, .2, .2))
        with s.at(10, 5, rot=90): pod(s, 3, wood(PALE), (.2, .2, .2))
        with B_(s, 1.5): X.slats(s, 4, H, wood(TEAKC), .1)
        with s.at(1.5, D - .5): greenery(s, 3, .9, mat((.1, .1, .1), .5))
        with s.at(7.5, 6.5, rot=90): greenery(s, 2.5, .9, mat((.1, .1, .1), .5))
        with B_(s, 6): screen(s, 1.8, 1.6, None)
        tree(s, .3, 7.6, 2.0, (.08, .08, .08))


def greenery_top(s, w, z):
    s.box(0, .05, z, w - .1, .25, .15, wood(PALE))
    for x in steps(-w / 2 + .1, w / 2 - .1, .3): s.prop('calathea_orbifolia_01', x, .05, z + .12, s.u(0, 360), h=.3)


def board_table(s, cx, cy, L, w, top, base, chair, pitch=.8):
    with s.at(cx, cy):
        slab(s, w, L, top, base)
        for y in steps(-L / 2, L / 2, pitch):
            for e in (-1, 1):
                with s.at(e * (w / 2 + .3), y, rot=-e * 90): chair()
                q = s.u(0, 1)
                if q < .25:
                    with s.at(e * (w / 2 - .25), y, rot=e * 90): X.laptop(s, 0, 0, .75)
                elif q < .5: X.paper(s, e * (w / 2 - .25), y, .75)
                elif q < .7: s.cyl(e * (w / 2 - .3), y + .2, .75, .035, .12, mat((.7, .75, .75), .05, .6), n=12)
        for y in (-L / 4, L / 4): s.box(0, y, .75, .14, .35, .008, BLACK(), 0)


def meeting(s, v):
    W, H, D = s.W, s.H, s.D
    daylight(s)
    if v == 0:  # long marble table, timber-framed glass, brass cluster
        room(s, paint(), mat((.55, .42, .28), .4, tex='floorwood', con=.6), x1=W + 3.5)
        with s.at(W, D / 2, rot=-90): partition(s, D, H, wood(TEAKC), 1.3, False, .08)
        ambient(s, .6); ambient(s, .8, x0=W, x1=W + 3.5)
        for x in (1.1, W - 1.1):
            slot(s, x, .4, x, D - .4, w=.14)
            for y in steps(.5, D - .5, 1): light(s, x, y, H - .04, 60, .05, spot=60)
        with s.at(.3, D / 2, rot=90): bench(s, D - .6, (.55, .53, .5), True, wood(PALE))
        board_table(s, W / 2 + .1, 2.4, 3.6, 1.3, MARBLE(), BLACK(), lambda: seat(s, (.5, .45, .3), CHROME(), True, .5))
        s.rod((W / 2 + .1, 1.2, 2.45), (W / 2 + .1, 4, 2.45), .015, BRASS())
        for i in range(9):
            x, y, z = W / 2 + .1 + .15 * (1 if i % 2 else -1), 1.3 + i * .32, 2.3 + .1 * (i % 3)
            s.rod((W / 2 + .1, y, 2.45), (x, y, z), .008, BRASS(), 6); s.ball(x, y, z, .07, emit(8, (1, .88, .7)))
        for y in (1.5, 3.7): s.rod((W / 2 + .1, y, 2.45), (W / 2 + .1, y, H), .005, BRASS(), 6)
        with B_(s, W / 2): s.box(0, -.02, .9, 2.4, .04, 1.4, darkwood((.08, .07, .06)), 0); screen(s, 2.1, 1.6, None)
        with s.at(W + 1.8, 2.5, rot=-90): desk_(s)
    elif v == 1:  # boardroom with a single suspended line of light
        room(s, paint((.7, .68, .64)), carpet((.32, .24, .16), 'carpet2'), back=mat((.45, .36, .26), .8, tex='wallcover'))
        z = F.cove(s, .6, .2, k=1.2); ambient(s, .6, z=z - .05)
        for x in (.3, W - .3):
            for y in steps(0, D, 1.2): spot(s, x, y, .7, z)
        hung(s, W / 2, 1.0, W / 2, 4.2, 2.3, 1.5, WHITE())
        board_table(s, W / 2, 2.4, 3.8, 1.4, stone((.68, .66, .62), .15, 'marble'), wood((.3, .22, .16)), lambda: task(s, (.1, .07, .05), True), .85)
        with B_(s, W / 2): screen(s, 2.6, 1.55, None)
        with s.at(W / 2, D - .3): credenza(s, 2.8, .7, m=wood((.3, .22, .16)))
        with L_(s, D / 2):
            for i in (-1.5, 0, 1.5):
                with s.at(i, 0): window(s, 1.3, 2.0, .6, STEEL(), 1, 1, .5, .25)
        with R_(s, D - 1): F.door(s, wood(PALE))
        s.cyl(W - .3, 1.2, 0, .3, H, paint((.72, .71, .68)), n=24)
    elif v == 2:  # red chairs, grey felt, felt dome pendants
        room(s, paint(), carpet((.22, .22, .23)), x1=W + 4, back=felt((.25, .26, .28)))
        with L_(s, D / 2): s.box(0, -.02, 0, D, .04, H, felt((.25, .26, .28)), 0)
        with s.at(W, D / 2, rot=-90): partition(s, D, H, BLACK(), 1.7, t=.03)
        ambient(s, .7); spots(s, .7, 1.6)
        services(s, (.6, .6, .6), W, W + 4); ambient(s, .8, x0=W, x1=W + 4, z=H - .6)
        with s.at(W + 2.2, 3, rot=-90): bar(s, 2.5, .6, 1.0, WHITE(), wood(PALE))
        for y in (2.3, 3, 3.7):
            with s.at(W + 1.5, y): perch(s, (.3, .3, .3))
        with s.at(W + 2, D, .3): F.greenwall(s, 1.6, 2.2)
        with B_(s, W / 2, o=.02):
            for e in (-.75, .75):
                with s.at(e, 0): screen(s, 1.45, 1.6, 'screen2' if e < 0 else 'screen4')
        board_table(s, W / 2 + .2, 2.3, 3.0, 1.3, wood((.6, .42, .24)), WHITE(), lambda: task(s, (.6, .04, .04)), .85)
        for y in (1.3, 2.3, 3.3): hang(s, W / 2 + .2, y, 2.2, 'dome', 1.5, felt((.35, .35, .36)), .3)
        with L_(s, 2.6, o=.04): X.board(s, 2.4, 1.5)
    else:  # mediation room: square table under a recessed skylight panel
        room(s, mat((.32, .32, .34), .9, tex='fabric', con=.3), carpet((.1, .12, .22), 'carpet2'))
        z = F.cove(s, .8, .3, k=1.2)
        s.box(W / 2, 2.6, H - .01, 1.8, 1.8, .01, LAMP(6), 0); light(s, W / 2, 2.6, H - .05, 220, 1.8, 1.8)
        for x in (.4, W - .4):
            for y in steps(0, D, 1.2): spot(s, x, y, .8, z)
        with s.at(W / 2, 2.7):
            for e in (-1, 1):
                with s.at(0, e * .7): four(s, 2.0, .6, .75, wood((.55, .36, .18)), STEEL())
                with s.at(e * .7, 0): four(s, .6, .8, .75, wood((.55, .36, .18)), STEEL())
            for a in (0, 90, 180, 270):
                with s.at(0, 0, rot=a):
                    for x in (-.45, .45):
                        with s.at(x, -1.35, rot=180): task(s)
                        X.paper(s, x, -.8, .75); X.bottle(s, x + .2, -.65, .75)
        with L_(s, 2.6): screen(s, 1.8, 1.7, None)
        with s.at(W / 2, D - .3): bench(s, 3.6, (.3, .3, .32), False, darkwood())
        with B_(s, W / 2):
            for e in (-1.2, 1.2):
                with s.at(e, 0): window(s, 1.2, 1.4, 1.0, WHITE(), 2, 2, .35, .4)
        with s.at(W - .6, D - 1, rot=-30): s.box(0, 0, .8, .7, .03, .9, WHITE()); s.rod((0, .05, 0), (0, .05, 1.7), .015, STEEL())
        tree(s, .45, D - .8, 1.6)


def pier(s, x, y, w, d, m, h, glow=True):
    """Stone-clad pier stopping short of the ceiling, lit from a hidden cove."""
    s.box(x, y, 0, w, d, h, m)
    for z in np.arange(1.2, h, 1.2): s.box(x, y, z, w + .004, d + .004, .006, mat((.2, .2, .2)), 0)
    if glow:
        s.box(x, y, h - .02, w + .02, d + .02, .05, emit(12, (1, .8, .55)), 0); s.box(x, y, h, w - .3, d - .3, s.H - h, emit(1.5, (1, .8, .55)), 0)
        light(s, x, y - d / 2 - .3, h - .1, 300, w, .3, (1, .78, .55), (0, .5, -1))


def reception(s, w, front, top=None):
    s.box(0, 0, 0, w, .8, 1.05, front, .01); s.box(0, -.05, 1.05, w + .02, .5, .08, top or STEEL(), .005)
    s.box(0, -.402, .8, w, .005, .01, BLACK(), 0)
    with s.at(.4, .3, rot=180): X.monitor(s, 0, 0, 1.0)


def lobby(s, v):
    W, H, D = s.W, s.H, s.D
    daylight(s, 1.5)
    if v in (0, 1):  # white marble piers, grey polished granite, gridded ceiling
        white = mat((.78, .77, .75), .2, tex='marble', con=1., scale=1.6)
        room(s, white, polished((.1, .1, .1), 'slabs', 1., .5, .04), paint((.7, .7, .7)), extra=4)
        for x in np.arange(0, W + .1, .8): slot(s, x, 0, x, D + 4, w=.015)
        for y in np.arange(0, D + 4, .8): slot(s, 0, y, W, y, w=.015)
        ambient(s, .6, y1=D + 4); spots(s, 1.8, 2.4, y1=D + 4)
        if v == 0:
            pier(s, 1.0, 3.5, 2.0, 3.0, white, H - .5); pier(s, 1.0, 9.5, 2.0, 3.0, white, H - .5)
            s.span(0, 5, 0, .1, 8, H - .5, wood((.4, .25, .13)), 0)
            with s.at(.1, 6.5, rot=90): lift(s, BRASS(), darkwood())
            gate(s, 5, 4.8, 5.5)
            with s.at(3.4, 3.2): reception(s, 2.6, white)
            with s.at(W / 2 + 1, D + 4): s.box(0, -.05, 0, 4, .1, 3, mat((.6, .58, .55), .3, tex='marble'), 0); s.box(0, -.12, 3, 4, .05, .03, emit(15, (1, .85, .65)), 0)
            with s.at(W / 2 + 1, D + 3.4): bench(s, 3.4, (.4, .2, .1), False, darkwood())
            with R_(s, 9): window(s, 8, H - .4, .1, STEEL(), 6, 3, .45)
        else:
            pier(s, W - 1.2, 5, 2.4, 3.4, white, H - .5)
            with s.at(W - 3.2, 3.0, rot=-60): reception(s, 3.2, white)
            gate(s, 4, 2.8, 6.5)
            with L_(s, 7): window(s, 12, H - .4, .1, STEEL(), 8, 3, .45)
            for y in (3, 7.5, 12): s.box(.5, y, 0, 1.0, 1.0, H, white)
            with s.at(W / 2, D + 4):
                for e in (-1, 0, 1):
                    with s.at(e * .9, 0): s.box(0, -.1, 0, .7, .2, 1.8, STEEL()); s.quad(0, -.205, 1.3, .5, .4, emit(1.5, image='screen6'))
                s.box(0, -.1, H - .5, W, .05, .03, emit(15, (1, .85, .65)), 0)
            totem(s, 1.6, 5.5, 20)
    elif v == 2:  # banded sandstone cores with glowing crowns
        sand = mat((.45, .27, .18), .5, tex='slabs', con=.6, scale=2)
        room(s, sand, polished((.6, .6, .58)), paint((.75, .75, .75)), extra=4)
        for y in (3.5, 9.5):
            for x in (1.1, W - 1.1):
                s.box(x, y, 0, 2.2, 2.6, H - .6, sand)
                for z in np.arange(.5, H - .6, .5): s.box(x, y, z, 2.205, 2.605, .012, mat((.25, .18, .13)), 0)
                s.box(x, y, H - .6, 2.0, 2.4, .6, emit(2.5, (1, .7, .4)), 0)
        for x in (1.1, W - 1.1):
            with s.at(x + (1.1 if x < 4 else -1.1), 9.5, rot=90 if x < 4 else -90): lift(s, darkwood(), STEEL())
        gate(s, 4, W / 2, 5.2, body=mat((.4, .4, .42), .3, 1))
        for y in (3, 7.5, 12): s.box(W / 2, y, 0, 3.6, .25, .004, mat((.2, .15, .12), .2), 0)
        ambient(s, .8, y1=D + 4)
        for y in steps(0, D + 4, 2.5): strip(s, 3, y, 5, y, H, .8, .06, 80)
        for i in range(7): hang(s, 3 + (i % 3) * .5 + (i // 3) * .2, 3 + (i * .37) % 1, 3.2 + (i % 4) * .25, 'tube', 1.5, WHITE())
        with s.at(W / 2, D + 2.5): reception(s, 3.0, sand, MARBLE())
        tree(s, 2.7, 8.2, 2.2, (.15, .15, .15))
    else:  # cream stone hall with stepped light troughs and a curved glass wall
        cream = mat((.66, .58, .47), .25, tex='marble', con=.5, scale=1.5)
        room(s, cream, polished((.55, .48, .38), 'slabs', 1.2, .6), paint((.76, .75, .72)), extra=3)
        for y in (3, 8):
            for i in range(3):
                w, d = 5 - i * 1.2, 3.6 - i * .9
                s.box(W / 2, y, H - .1 - i * .08, w, d, .02, emit(1.5 + i * 1.5, (1, .95, .88)), 0)
            light(s, W / 2, y, H - .4, 700, 4, 3)
        for x in (.8, W - .8): strip(s, x, 1, x, D + 2, H, .7, .05, 30)
        # curved frameless glass
        pts = [(2.6 + 1.8 * math.cos(a), 5 + 1.8 * math.sin(a)) for a in np.linspace(-1.2, 1.9, 10)]
        for p, q in zip(pts, pts[1:]):
            a = math.degrees(math.atan2(q[1] - p[1], q[0] - p[0])); L = math.dist(p, q)
            with s.at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, rot=a): s.box(0, 0, 0, L, .015, 3.2, glass(), 0); s.box(0, 0, 3.2, L, .04, .04, STEEL(), 0)
        with s.at(2.4, 5, rot=60): s.box(0, 0, 0, 2.4, .5, .45, CLOTH((.7, .68, .64)), .08)
        for x in (6.2, 7.0):
            s.cyl(x, 4 + (x - 6) * 1.5, 0, .14, 1.3, STEEL()); s.cyl(x, 4 + (x - 6) * 1.5, 1.0, .145, .2, LAMP(8))
        with s.at(W / 2, D + 3):
            for e in (-2.5, 0, 2.5):
                with s.at(e, 0): lift(s, cream, BRASS())
        with s.at(5.8, 8.5, rot=-20): reception(s, 2.6, cream, MARBLE())
        tree(s, 1.0, 10.5, 2.4)


def shop(s, v):
    W, H, D = s.W, s.H, s.D
    daylight(s)
    if v == 0:  # quiet boutique: plaster, one long rail, polished concrete
        pl = lime((.72, .71, .68))
        room(s, pl, mat((.42, .42, .41), .3, tex='bigtile', con=.5), pl)
        ambient(s, .7); spots(s, .8, 1.3); graze(s, .5, W - .5, D, 1)
        pal = [(.75, .73, .68), (.6, .52, .42), (.5, .3, .14), (.4, .33, .4), (.72, .7, .66), (.55, .42, .3)]
        with s.at(2.1, D - .5): rail(s, 3.2, pal, 1.8, .08, L=(.9, 1.4))
        run(s, .9, 3.3, D - .5, 0, .1, [(.5, .35, .2), (.1, .1, .1), (.7, .65, .6)], 'shoe', .5, mix=1)
        tree(s, 4.3, D - .7, 2.2, (.65, .63, .6))
        with s.at(4.1, 4.2, rot=-30): seat(s, (.55, .45, .32), OAK(), True)
        with s.at(.3, 2.2):
            s.cyl(0, 0, 0, .9, 1.0, pl, n=32); s.cyl(0, 0, .6, 1.15, .06, pl, n=32)
            s.prop('ceramic_vase_01', .5, -.3, 1.0, h=.35); run(s, .3, .9, .3, 1.0, .1, [(.5, .35, .2)], 'shoe', .3)
        with R_(s, 2.4, .5): rows(s, 2.0, 1.4, 3, wood(PALE), lambda a, b, y, z, g: run(s, a, b, y, z, g, pal, 'fold', .36, mix=.6), .35)
        with s.at(2.6, 2.6): drum(s, .45, .4, pl); run(s, -.3, .3, 0, .4, .3, pal, 'fold', .3)
    elif v == 1:  # tea merchant: dark joinery, brass, inlaid floor
        dw = darkwood((.1, .055, .03)); gold = (.55, .4, .15)
        room(s, dw, polished((.5, .34, .18), 'inlay', 1., 1., .08), paint((.6, .5, .38)))
        ambient(s, .6); spots(s, .9, 1.2)
        for x in (.8, W - .8): strip(s, x, .5, x, D - .3, H, .6)
        for x in (.25, W - .25): s.box(x, .6, 0, .12, .12, H, BRASS())
        s.span(0, .55, 2.75, W, .65, 2.85, BRASS(), 0)
        pal = [gold, gold, (.1, .08, .06), (.4, .08, .06), (.1, .2, .35), (.15, .3, .2), (.6, .3, .35)]
        tins = lambda a, b, y, z, g: run(s, a, b, y, z, g, pal, 'tin', .11, .16, .12)
        for fr in (L_(s, 3.2), R_(s, 3.2)):
            with fr:
                s.box(0, -.25, 0, 5, .5, .85, dw); s.box(0, -.25, .85, 5, .52, .03, BRASS(), 0)
                rows(s, 5, 1.6, 5, dw, tins, .3, dw, True, .9)
                for x in steps(-2.5, 2.5, 1.25): s.box(x - .62, -.18, .9, .05, .34, 1.6, BRASS(), 0)
        with B_(s, W / 2):
            rows(s, 4, 1.5, 5, dw, tins, .3, dw, False, .9)
            s.box(0, -.05, 2.55, 1.4, .06, .45, mat((.03, .03, .03), .6)); s.box(0, -.09, 2.73, .9, .01, .08, mat((.6, .42, .15), .6), 0)
        graze(s, .5, W - .5, D, 1.0)
        with s.at(W / 2, D - 1.2): bar(s, 3, .6, 1.0, dw, MARBLE()); tins(-1.3, -.3, 0, 1.0, .2); till(s, .8, 0, 1.0)
        with s.at(W / 2, 2.3):
            four(s, 1.2, .8, .8, dw, dw); tins(-.55, .55, -.2, .8, .2); s.box(0, .15, .8, 1.0, .3, .2, dw); tins(-.45, .45, .15, 1.0, .2)
        for e in (1.1, W - 1.1):
            for i in range(5): s.ball(e, 1.4, .45 + i * .3, .17, emit(1.8, (1, .9, .75)), .85)
            s.cyl(e, 1.4, 0, .15, .32, BRASS())
        hang(s, W / 2, 2.3, 2.5, 'drum', 1.5, r=.3)
    elif v == 2:  # phone-accessory kiosk packed wall to wall
        room(s, paint(), mat((.25, .25, .25), .25, tex='granite'))
        for y in (1.2, 2.8, 4.4): troffer(s, W / 2, y, 2.4, .12, 1.6)
        ambient(s, .6)
        pal = [(.7, .05, .05), (.05, .2, .7), (.8, .55, .05), (.7, .2, .45), (.1, .1, .1), (.1, .55, .25), (.7, .7, .7)]
        cards = lambda a, b, y, z, g: run(s, a, b, y, z, g, pal, 'card', .12, .2, .35)
        for fr in (L_(s, 3.3), R_(s, 3.3)):
            with fr: rows(s, 4.6, 2.4, 8, WHITE(), cards, .12, WHITE(), False, .3)
        with B_(s, W / 2): rows(s, 4.4, 2.2, 7, WHITE(), cards, .12, WHITE(), False, .5)
        for x, c, r in ((.85, (.3, .55, .15), 90), (W - .85, (.65, .35, .4), -90)):
            with s.at(x, 2.0, rot=r):
                s.box(0, 0, 0, 2.6, .6, .75, lacquer(c)); s.box(0, 0, .75, 2.6, .6, .25, glass(), 0); s.box(0, 0, .75, 2.56, .56, .01, WHITE(), 0)
                s.box(0, -.25, .98, 2.5, .02, .01, LAMP(10), 0)
                for i in range(20): s.box(-1.2 + (i % 10) * .26, -.12 + (i // 10) * .24, .76, .08, .15, .015, mat(s.pick(pal), .3), 0)
                s.box(.6, -.3, .98, .32, .02, .44, WHITE(), 0); s.quad(.6, -.312, 1.2, .3, .4, picture('promo'))
        for x in (.5, W - .5):
            with s.at(x, 4.3): s.box(0, 0, 0, .6, .6, .8, WHITE()); run(s, -.3, .3, -.15, .8, .3, pal, 'pack', .12); run(s, -.3, .3, .1, .8, .3, pal, 'box', .12)
        with L_(s, .5): X.sign(s, 0, 1.6, .5, .8, 'promo')
        with s.at(W / 2, D - 1.1): bar(s, 2.2, .6, 1.0, WHITE(), WHITE()); till(s, .4, 0, 1.0); run(s, -1, 0, 0, 1.0, .2, pal, 'box', .12)
        with s.at(W / 2, .6):
            s.box(0, 0, 2.6, W, .1, .6, WHITE(), 0)
            for i in range(8): s.quad(-2.2 + i * .63, -.055, 2.9, .55, .4, picture(f'pack{i * 2}'))
    else:  # bag store in a mall
        room(s, paint((.6, .56, .5)), mat((.6, .5, .38), .35, tex='floorwood', con=.5), back=paint((.2, .18, .17)))
        ambient(s, .6); spots(s, 1.0, 1.2)
        pal = [(.55, .08, .08), (.6, .3, .08), (.1, .2, .45), (.6, .25, .4), (.08, .08, .08), (.15, .35, .3), (.4, .3, .5), (.6, .5, .2)]
        bags = lambda a, b, y, z, g: run(s, a, b, y, z, g, pal, 'bag', .36, .32, .5)
        for fr in (L_(s, 3), R_(s, 3)):
            with fr: rows(s, 4.4, 1.8, 4, WHITE(), bags, .3, None, True, .4)
        with B_(s, W / 2): rows(s, 4, 1.8, 4, WHITE(), bags, .3, None, True, .5)
        with s.at(.9, 1.2): s.box(0, 0, 0, .8, .5, .5, mat((.6, .5, .1), .4)); bags(-.4, .4, 0, .5, .4)
        with s.at(1.0, 2.4): s.box(0, 0, 0, .7, .7, .7, WHITE()); bags(-.35, .4, 0, .7, .4)
        for x, y in ((2.3, 1.6), (3.5, 3.2), (2.5, 4.5)):
            with s.at(x, y): four(s, 1.3, .8, .8, WHITE(), WHITE()); bags(-.6, .65, -.2, .8, .4); bags(-.6, .65, .2, .8, .4)
        with s.at(1.1, 3.6, rot=90): bar(s, 1.3, .6, 1.0, WHITE(), WHITE()); till(s, 0, 0, 1.0)
        with s.at(W - 1.2, 1.4, rot=-15):
            s.box(0, 0, .9, .5, .03, .7, BLACK()); s.quad(0, -.02, 1.25, .46, .66, picture('promo'))
            for e in (-.2, .2): s.rod((e, .02, 1.5), (e * 1.3, -.05, 0), .012, BLACK())
