"""High-tier shophouse interiors modelled on real Singapore homes and coffee shops."""
import numpy as np
import heritage as G
import dress as X
from kit import mat, picture
from pieces import *

ROSE = G.ROSEWOOD
GOLD = lambda: mat((.7, .5, .2), .4, .8)


def beams(s, m, st=1.4, h=.2):
    for y in steps(0, s.D, st): s.span(0, y - .08, s.H - h, s.W, y + .08, s.H, m, 0)


def fret(s, w, z, h=.45, y=-.05):
    """Carved and gilded frieze across an opening."""
    s.box(0, y, z, w, .08, h, ROSE(), 0)
    for x in steps(-w / 2, w / 2, h * 2): s.quad(x, y - .042, z + h / 2, h * 2 - .06, h - .06, picture('carving', .5))


def canopy_bed(s, w=2.1, d=1.6):
    """Carved Peranakan bridal bed, open on its long front."""
    r = mat((.22, .05, .03), .4, tex='walnut'); teal = mat((.08, .18, .22), .6, tex='brocade')
    s.box(0, 0, .15, w, d, .35, r); s.box(0, -d / 2 - .005, .22, w - .2, .01, .2, GOLD(), 0)
    s.box(0, 0, .5, w - .1, d - .1, .12, CLOTH((.7, .65, .6)), .03); s.box(0, -d / 2 - .01, .35, w - .1, .01, .2, CLOTH((.7, .68, .62)), 0)
    s.box(0, d / 2 - .03, .5, w, .05, 1.6, r)
    for e in (-1, 1):
        s.box(e * (w / 2 - .03), 0, .5, .05, d, 1.8, r)
        with s.at(e * (w / 2 + .002), 0, rot=e * 90):
            for z in (.9, 1.45, 2.0): s.quad(0, 0, z, d - .2, .5, picture('carving', .5))
        s.quad(e * w / 4, d / 2 - .06, 1.5, w / 2 - .1, .6, picture('carving', .5))
        s.box(e * w / 2, -d / 2, 0, .08, .08, 2.4, r)
        s.cyl(e * (w / 2 - .2), -d / 2 + .05, .6, .1, 1.4, teal, .16, 12); s.cyl(e * (w / 2 - .2), -d / 2 + .05, 1.2, .13, .05, GOLD(), n=12)
    s.box(0, 0, 2.3, w + .06, d + .06, .12, r)
    s.quad(0, -d / 2 - .04, 2.15, w, .32, picture('valance', .7)); s.quad(0, -d / 2 - .04, 2.6, w * .8, .35, picture('carving', .5))
    s.box(0, -d / 2, 2.42, w * .8, .06, .36, r, 0); s.box(0, -d / 2, 1.99, w, .06, .32, r, 0)
    s.box(0, .3, .62, .8, .3, .15, CLOTH((.6, .1, .08)), .05)


def home(s, v):
    W, H, D = s.W, s.H, s.D
    daylight(s)
    if v == 0:  # ancestral hall of a Peranakan townhouse
        room(s, G.LIME((.62, .66, .7)), G.TILE(2, .3), G.LIME((.72, .72, .7)))
        ambient(s, .7)
        with s.at(W / 2, 4.2):
            fret(s, W, 2.75, .5, 0)
            for e in (-1, 1): s.box(e * (W / 2 - .1), 0, 0, .15, .15, H, ROSE())
        with B_(s, W / 2 - .3):
            s.box(0, -.3, 0, 1.6, .5, 1.1, ROSE()); s.box(0, -.1, 1.1, 1.3, .1, 1.3, ROSE()); s.quad(0, -.16, 2.2, 1.3, .4, picture('carving'))
            for e in (-1, 1):
                s.box(e * .95, -.05, 1.0, .25, .05, 1.6, BLACK()); s.box(e * .95, -.08, 1.2, .06, .01, 1.2, GOLD(), 0)
                s.prop('antique_ceramic_vase_01', e * .55, -.3, 1.1, h=.4)
            s.box(0, -.7, 0, 1.0, .4, .8, ROSE()); s.box(0, -.91, .3, .8, .01, .5, mat((.5, .06, .05), .6, tex='brocade'), 0)
        with B_(s, W - .6): G.doorway(s, .8, 2.2, ROSE(), 1.5, False)
        with B_(s, .55): shutters(s, .7, 1.3, 1.0, paint((.6, .55, .3)), .4, False)
        with s.at(W / 2 - .2, 2.5):
            four(s, 2.0, .9, .78, wood((.35, .2, .1)), wood((.35, .2, .1))); flowers(s, 0, 0, .78, (.7, .3, .4))
            for x in (-.65, 0, .65):
                for e in (-1, 1): s.prop('gallinera_chair', x, e * .7, rot=0 if e > 0 else 180, h=.95)
        for x in (1.3, 3.1): hang(s, x, 2.5, 2.5, 'globe', 1.6, r=.12)
        with s.at(W - .3, 1.4, rot=-90): credenza(s, 1.8, 1.0, .5, wood((.25, .13, .06))); s.prop('marble_bust_01', 0, 0, 1.0, h=.55); s.prop('mantel_clock_01', .6, 0, 1.0, h=.3)
        with L_(s, 2.6):
            for i, z in ((-1.2, 1.8), (-.4, 2.1), (.4, 1.8), (1.1, 2.2)): s.prop('fancy_picture_frame_01', i, -.05, z, h=.5 + .2 * (i > 0))
        with R_(s, 1.8):
            s.prop('fancy_picture_frame_01', -.4, -.05, 1.9, h=.8); s.prop('fancy_picture_frame_01', .6, -.05, 1.5, h=.5)
        s.prop('chinese_sofa', .5, 1.6, rot=90, k=.85); s.prop('vintage_grandfather_clock_01', .3, 4.9, rot=90, h=2.1)
    elif v == 1:  # restored shophouse: long timber dining table
        wl = G.LIME((.72, .71, .68)); dk = darkwood((.12, .08, .06))
        room(s, wl, mat((.4, .26, .15), .4, tex='planks'), G.LIME((.74, .73, .7)))
        ambient(s, .7); beams(s, dk, 1.2, .18)
        for x in (1.6, 3.0):
            with B_(s, x): shutters(s, .95, 2.2, .05, glow=.5)
        with s.at(W / 2, 1.9):
            s.box(0, 0, .68, 1.2, 2.6, .1, dk, .01)
            for e in (-.8, .8): s.box(0, e, 0, .8, .12, .68, dk)
            s.prop('ceramic_vase_01', -.2, .5, .77, h=.35); s.prop('wooden_bowl_01', .15, -.4, .77)
            for y in (-.6, .6):
                for e in (-1, 1):
                    with s.at(e * .85, y, rot=-e * 90): X.chair(s, dk)
        for y in (1.4, 2.4): hang(s, W / 2, y, 2.2, 'cone', 1.5, BLACK(), .14)
        with s.at(W - .5, 4.9, rot=-90): couch(s, 1.6, (.6, .58, .55), True)
        tree(s, .5, D - .6, 2.2, (.3, .28, .25))
        with L_(s, 2.4): s.box(0, -.03, 1.1, 1.4, .05, 1.0, STEEL()); s.box(0, -.06, 1.13, 1.34, .01, .94, mirror(), 0)
        with R_(s, 2.4): shutters(s, 1.2, 1.2, 1.2, glow=.3, arch=False)
        fan_(s, W / 2, 4.6, .2, BLACK())
    elif v == 2:  # restored shophouse living room
        wl = G.LIME((.72, .71, .68)); dk = darkwood((.12, .08, .06))
        room(s, wl, mat((.4, .26, .15), .4, tex='planks'), dk)
        ambient(s, .7, z=H - .25); beams(s, dk, 1.0, .2)
        for i, x in enumerate((1.0, 2.3, 3.6)):
            with B_(s, x): shutters(s, .95, 2.3 if i == 1 else 1.6, .05 if i == 1 else .75, glow=.5)
        with L_(s, 2.4):
            s.box(0, -.2, 0, 3.6, .4, .7, darkwood((.2, .12, .07)))
            rows(s, 3.6, 1.8, 4, darkwood((.2, .12, .07)), lambda a, b, y, z, g: X.books(s, a, b, y, z, min(g, .3)), .35, darkwood((.2, .12, .07)), True, .7)
        mat_floor(s, 2.6, 2.6, 2.4, 3.0, 'rug0')
        with s.at(W - .55, 2.8, rot=-90): couch(s, 2.8, (.55, .54, .52), True)
        with s.at(2.5, 2.6): drum(s, .4, .42, MARBLE(), dk); s.prop('potted_plant_04', 0, 0, .42)
        with s.at(1.3, 4.9, rot=30): tub(s, (.5, .48, .45))
        tree(s, W - .45, D - .5, 2.3, (.2, .2, .2)); fan_(s, W / 2, 3.0, .2, BLACK())
        G.floor_lamp(s, W - .4, 4.6)
        for x in (1.2, 3.4): spot(s, x, 4.5, .8, H - .22)
    else:  # bridal chamber
        room(s, G.LIME((.5, .4, .4)), mat((.06, .04, .04), .15, tex='bigtile', con=.6), G.LIME((.6, .58, .56)))
        ambient(s, .5)
        for x in np.arange(.6, W, .6): s.box(x, D / 2, 0, .015, D, .004, mat((.3, .05, .04)), 0)
        for y in np.arange(.6, D, .6): s.box(W / 2, y, 0, W, .015, .004, mat((.3, .05, .04)), 0)
        with s.at(1.4, D - 1.0): canopy_bed(s, 2.4, 1.7)
        with s.at(W - 1.15, 2.9, rot=-55): canopy_bed(s, 1.9, 1.4)
        mat_floor(s, 1.3, 2.4, 1.8, 2.4, 'rug1')
        with s.at(1.3, 2.5):
            bistro(s, .4, .75, MARBLE(), ROSE()); flowers(s, 0, 0, .75, (.7, .1, .1))
            for a in (30, 150, 270):
                with s.at(0, 0, rot=a): s.prop('chinese_stool', 0, -.7, h=.45)
        with s.at(3.6, D - .35): G.wardrobe(s, 1.6, 2.3, ROSE())
        with B_(s, 3.6): s.quad(0, -.685, 1.6, 1.2, .5, picture('carving', .5))
        hang(s, 1.8, 3.0, 2.6, 'globe', 2, r=.14); spot(s, 1.5, 4.0, 1, aim=(0, .5, -1)); spot(s, 2.4, 1.8, 1, aim=(.6, .4, -1))


def mono(s, c):
    """Stackable moulded plastic chair."""
    m = mat(c, .4)
    with s.at(0, 0, rot=s.u(-10, 10)):
        s.box(0, 0, .42, .44, .42, .04, m, .015)
        for e in (-1, 1):
            for q in (-1, 1): s.rod((e * .23, q * .23, 0), (e * .19, q * .18, .43), .022, m, 6)
            s.box(e * .22, 0, .6, .04, .4, .03, m, 0); s.rod((e * .22, -.18, .43), (e * .22, -.18, .6), .015, m, 6)
        with s.at(0, .21, .44, tilt=-12):
            for i in range(5): s.box(-.18 + i * .09, 0, 0, .06, .025, .4, m, 0)
            s.box(0, 0, .36, .44, .03, .08, m, 0)


def wallfan(s, z=2.5):
    s.box(0, -.1, z, .08, .2, .08, WHITE())
    with s.at(0, -.3, z, tilt=70): s.cyl(0, 0, 0, .22, .08, mat((.6, .6, .6), .5, .5), n=20); s.cyl(0, 0, .08, .06, .03, WHITE())


def kopitiam(s, v):
    W, H, D = s.W, s.H, s.D
    daylight(s)
    if v == 0:  # long, narrow old coffee shop
        wt = mat((.62, .62, .6), .25, tex='tiles', scale=.5)
        room(s, wt, mat((.3, .15, .09), .4, tex='browntile'), paint((.74, .74, .72)), extra=3)
        for fr in (L_(s, D / 2), R_(s, D / 2)):
            with fr: s.box(0, -.01, 2.0, D, .02, .08, mat((.5, .15, .1)), 0)
        with s.at(W / 2, .4):
            s.box(0, 0, 3.0, W, .2, .6, paint(), 0)
            for i in range(18):
                if i not in (2, 11): s.box(-1.6 + i * .19, -.11, 3.2, .1, .01, .16, mat((.2, .15, .1)), 0)
        for y in (1.5, 3.5, 5.5, 7.5, 9.5):
            for x in (1.6, W - 1.6): G.tube(s, x, y, None, .9)
        with L_(s, 2.2): frame(s, 'menu0', 2.2, .8, 2.6, wood((.3, .2, .1)))
        for y in (4.5, 7):
            with L_(s, y): wallfan(s)
            with R_(s, y - 1): wallfan(s)
        with R_(s, 2.5): X.sign(s, 0, 1.5, .7, .5, 'notice'); X.sign(s, .8, 1.5, .4, .5, 'placard'); frame(s, 'menu2', 2.0, .7, 2.6, wood((.3, .2, .1)))
        with L_(s, 5.8): frame(s, 'art2', 1.2, .7, 1.5, wood((.3, .2, .1)))
        for y in (1.3, 2.9, 4.5, 6.1, 7.7):
            for x in (.75, W - .75):
                with s.at(x, y):
                    four(s, 1.1, .7, .75, MARBLE(), darkwood())
                    for e in (-1, 1):
                        for q in (-.28, .28):
                            with s.at(q, e * .62, rot=0 if e > 0 else 180): X.chair(s, darkwood())
                    G.cup(s, -.25, -.15, .75); G.cup(s, .3, .15, .75)
                    if s.chance(.5): X.tissue(s, .1, 0, .75)
        s.span(0, D + 1.2, 0, W, D + 1.3, H, paint((.2, .3, .26)), 0)
        with s.at(W / 2, D): G.drinks_counter(s, 3.8, darkwood((.2, .12, .08)))
        with s.at(W / 2, D + 1.2, 1.4): G.tins(s, 4.2)
        light(s, W / 2, D, H - .3, 120, 3, .5)
    elif v == 1:  # hawker centre stalls
        room(s, paint((.6, .59, .56)), mat((.4, .39, .37), .4, tex='granite'), mat((.4, .4, .39), .9, tex='concrete', con=.6))
        with L_(s, 3.2): X.sign(s, 0, 1.7, 1.2, .8, 'notice'); X.sign(s, 1.2, 1.7, .45, .6, 'placard')
        with R_(s, 3.0): frame(s, 'menu1', 2.0, .7, 2.2)
        sides(s, mat((.45, .3, .2), .3, tex='tiles', scale=.5), 2, None, 1.1, .001)
        services(s, (.65, .65, .65), y1=D - 1.3)
        for y in (1.6, 3.8, 5.8):
            for x in (1.4, W - 1.4): G.tube(s, x, y, H - .7, 1.1, True)
        front = mat((.7, .7, .68), .25, tex='tiles', scale=.5)
        for i in range(2):
            with s.at(W * (.25 + .5 * i), D - 1.0): G.stall(s, W / 2 - .05, [1, 3][i], front)
        for x, y in ((1.3, 1.3), (W - 1.3, 1.6), (W / 2, 3.0), (1.2, 4.6), (W - 1.2, 4.7)):
            with s.at(x, y): G.hawker_table(s, (.5, .42, .28) if x < 3 else (.45, .28, .2), mat((.6, .58, .25), .35), .5)
        X.tray_rack(s, W / 2 + .4, 5.9); X.bin_(s, .35, 6.2, .7, (.5, .5, .5)); fan_(s, W / 2, 2.9, .5)
        s.box(W / 2, D - 1.3, 0, .4, .4, H, paint((.68, .67, .64)))
    elif v == 2:  # open-fronted neighbourhood coffee shop
        room(s, G.LIME((.6, .58, .52)), mat((.42, .4, .36), .4, tex='bigtile', con=.6), paint((.6, .6, .58)))
        with L_(s, 3.0): frame(s, 'menu1', 2.2, .7, 2.3)
        s.span(0, .2, 3.0, W, .5, H, mat((.25, .3, .28), .6), 0)
        for y in (1.5, 3.7, 5.9):
            for x in (1.4, W - 1.4): G.tube(s, x, y, None, 1.0)
        front = mat((.6, .62, .6), .25, tex='tiles', scale=.5)
        for i in range(2):
            with s.at(W * (.25 + .5 * i), D - 1.0): G.stall(s, W / 2 - .05, [0, 2][i], front)
        for x, y in ((1.3, 1.4), (W - 1.3, 1.5), (W / 2, 3.2), (1.3, 4.9), (W - 1.3, 4.9)):
            with s.at(x, y):
                bistro(s, .55, .75, mat((.6, .58, .52), .35), STEEL()); around(s, 4, .85, lambda: mono(s, (.08, .35, .33)), s.u(0, 90))
                G.meal(s, .1, -.25); G.cup(s, -.2, .1, .75); X.caddy(s, 0, .2, .75)
        fan_(s, W / 2, 3.0, .3)
        with R_(s, 3.0): screen(s, 1.0, 2.6, 'screen1')
        with s.at(.4, 6.2, rot=90): G.fridge(s, 1.0)
        for i in range(3): s.prop('plastic_crate_02', W - .35, 6.3, i * .25)
    else:  # modern toast-and-kopi outlet
        room(s, paint((.7, .68, .64)), mat((.5, .47, .42), .3, tex='bigtile', con=.5), paint((.72, .71, .7)), back=paint((.22, .3, .26)))
        ambient(s, .5); spots(s, .9, 1.6)
        with R_(s, 3.0): s.box(0, -.02, 0, 5, .04, 1.1, wood((.45, .28, .14)), 0); frame(s, 'canvas1', 1.4, .9, 1.9, darkwood())
        for y in (1.6, 3.8): hang(s, 3.9, y, 2.4, 'cone', 1.5, BRASS(), .18)
        with s.at(1.7, 3.6, rot=90):
            s.box(0, 0, 0, 5, .7, .95, mat((.6, .55, .45), .4, tex='fingertile')); s.box(0, 0, .9, 5.1, .8, .15, BLACK())
            light(s, 0, -.6, .85, 30, 4.5, .1, (1, .85, .65))
            s.box(0, -.37, .93, 5, .02, .015, LAMP(12), 0)
            vitrine(s, -1.3, 0, 1.05, 1.6); vitrine(s, .3, 0, 1.05, 1.2); G.urn(s, 1.4, .1, 1.05); G.urn(s, 1.9, .1, 1.05); till(s, 2.3, 0, 1.05)
            s.box(0, -.36, 0, 5, .02, .12, BLACK(), 0)
            s.box(0, 0, 2.6, 5, .5, .08, wood((.5, .36, .22))); s.box(0, -.2, 2.58, 4.9, .03, .015, LAMP(12), 0)
            run(s, -2.3, 2.3, 0, 2.68, .3, [(.6, .45, .1), (.1, .3, .15), (.7, .7, .68)], 'tin', .3, .25)
            for e in (-2, 2): s.rod((e, 0, 2.68), (e, 0, H), .01, STEEL(), 6)
        with L_(s, 3.6): s.box(0, -.005, 0, 6, .01, H, paint((.4, .42, .38)), 0)
        with L_(s, 3.6, 1.4): rows(s, 4.5, .9, 2, STEEL(), lambda a, b, y, z, g: run(s, a, b, y, z, g, [(.7, .7, .68), (.2, .35, .2), (.6, .45, .1)], 'tin', .16, .24))
        with B_(s, 3.6):
            for i in (-.7, .7): X.sign(s, i, 2.5, 1.3, .5, 'menu0' if i < 0 else 'menu3', glow=1.5)
        with s.at(3.6, D - .4): G.fridge(s, 1.4)
        s.box(3.9, 3.4, 0, 2.6, 6, .008, G.TILE(1, .35), 0)
        for x, y in ((3.9, 1.6), (3.9, 3.8), (3.6, 6.0)):
            with s.at(x, y): G.kopi_table(s, .45, 3)
        s.box(W - .3, 6.3, 0, .6, .6, H, mat((.6, .6, .6), .3, tex='marble'))
