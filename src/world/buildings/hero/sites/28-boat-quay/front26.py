"""26 and 27 Boat Quay (The Penny Black), river front."""
import math
import numpy as np
from shapely.geometry import Polygon, box as sbox
from kit import Tex, Surf, blur
import tex as X
from parts import *

XM, X1 = 6.1, 11.6
WALK = 2.3
G26, G27 = (.85, -.3, 5.55, 3.0), (7.0, -.3, 11.0, 3.0)
W26 = [1.85, 3.3, 4.75]; W26w, W26a, W26b = 1.05, 4.5, 6.1
ATT = (.55, 7.65, 6.0, 8.8)
W27 = (6.85, 4.85, 11.0, 7.0); TR = 6.5
LOG = (7.16, 8.2, 10.85, 11.14)
P27 = (6.45, 11.35)


def fascia(w, h, lines, num):
    t = X.sign(w, h, 120, '#16171a', [], border=COL['gold'], glow=1.)
    def d(p):
        for s, y, c in lines: p.text(w / 2, h * y, s, c, 'serif', maxw=w - 1.5)
        for x in (.42, w - .42):
            p.ell(x, h / 2, h * .32, w=.02); p.ell(x, h / 2, h * .23, w=.012); p.text(x, h / 2, num, h * .2, 'serif')
    t.paint(t.mask(d, 3), COL['gold'], b=1.); return t


def canopy_tex(w, d):
    t = Tex(w, d, 90, '#232326', .9); t.vary(.1, .5)
    t.paint(t.mask(lambda p: p.ell(w / 2, d * .62, .28, w=.03)), '#d8d6d0')
    t.paint(t.rmask(w / 2 - .75, d * .3, w / 2 + .75, d * .3 + .2), '#8e2420')
    t.paint(t.mask(lambda p: (p.text(w / 2, d * .3 + .1, 'THE PENNY BLACK', .11, 'serif', maxw=1.4), p.text(w / 2, d * .3 - .1, 'VICTORIAN LONDON PUB', .07, 'serif', maxw=1.5)), 3), '#e0ddd6')
    return t


def setup(L):
    S = L.S
    t = sheet(L, '26', -.2, 0, 12.0, 13.7, 56, COL['wall27'], 1.6)
    X.grime(t, 0, .8, .2); X.streaks(t, 0, 6, 7.65, .5, .12); X.streaks(t, 0, 6, 6.8, .6, .1); X.streaks(t, 6.1, 11.6, 11.75, .6, .1)
    X.streaks(t, 7, 11, 7.75, .7, .1)
    for p in P27:
        flutes(t, p - .15, p + .15, 8.4, 11.1, 4)
        c = t.mask(lambda q: [q.ell(p + dx, 11.5 + dy, .07) for dx, dy in ((.08, 0), (-.08, 0), (0, .08), (0, -.08))])
        t.hgt += blur(c, 1) * .03; t.ao *= 1 - .3 * blur(t.rmask(p - .2, 11.3, p + .2, 11.7) - c, 1)
    for x in (.5, 5.75): capital(t, x, 5.95, .3, .3)
    dentils(t, 6.1, 11.6, 7.85, 7.95); dentils(t, 6.1, 11.6, 11.8, 11.9)
    S['pb26'] = Surf(L.t(fascia(4.7, .62, [('VICTORIAN LONDON PUB', .5, .24)], '26')), emit=1.3, day=.05)
    S['pb27'] = Surf(L.t(fascia(4.1, .78, [('THE PENNY BLACK', .6, .28), ('PUBLIC HOUSE', .25, .11)], '27')), emit=1.3, day=.05)
    S['pbside'] = Surf(L.t(X.sign(2.2, .62, 140, '#16171a', [('PENNY BLACK', .66, .2, 'serif'), ('VICTORIAN LONDON PUB', .28, .11, 'serif')], COL['gold'], COL['gold'], glow=1.)), emit=1.3, day=.05)
    S['can'] = Surf(L.t(canopy_tex(4.2, 1.5)), contact=.3)
    S['canu'] = L.flat('#1c1c1f', .9)
    S['val'] = Surf(L.t(X.sign(4.2, .24, 120, '#232326', [('www.pennyblack.com.sg', .5, .12, 'sans')], '#dcdad4', rough=.9)))
    o = Tex(.8, 1.0, 160, '#1a1a1c', .4)
    o.paint(o.mask(lambda p: p.ell(.4, .6, .38)), '#a3262a'); o.paint(o.mask(lambda p: p.ell(.4, .6, .32)), '#e4e0d8')
    o.paint(o.mask(lambda p: [p.text(.4, .72 - i * .12, s, .07, 'serif', maxw=.5) for i, s in enumerate(('Victorian', 'Lounge', 'Bar'))], 3), '#1a1a1a')
    o.paint(o.rmask(.05, .03, .75, .18), '#a3262a'); o.paint(o.mask(lambda p: p.text(.4, .105, 'THE PENNY BLACK', .06, 'serif', maxw=.64), 3), '#eeeae0')
    S['oval'] = Surf(L.t(o))
    S['tile'] = Surf(L.t(X.tiles('#a52a22', '#b9a79c', 6, .6, 200, .25, .08)), 'tile')
    S['dwood'] = Surf(L.t(X.timber('#3a2a22', 1, 1, 64)), 'tile')
    S['shb'] = Surf(L.t(X.shutter('#2a2c30', .52, 1.6, 100, .45)), contact=.4)
    S['shl'] = Surf(L.t(X.shutter('#2a2c30', .52, 1.65, 100, .45)), contact=.4)
    tr = louv_tex('#2a2c30', 4.15, .5, 8, 80); S['trans'] = Surf(L.t(tr))
    S['bal'] = Surf(L.t(X.railing('#6a3028', 1.0, .8, 110, 6, .035, .06, .02)), cut=True, ghost=True)
    b = Tex(3.7, .8, 80, '#2a3f66', .5)
    def d(p):
        p.rect(0, .7, 3.7, .8); p.rect(0, 0, 3.7, .08)
        for i in range(18):
            x = .1 + i * .2055; p.rect(x - .1, .05, x - .07, .72); p.ell(x, .4, .06, .2, w=.025); p.rect(x - .1, .64, x + .1, .7); p.rect(x - .1, .08, x + .1, .14)
    b.b = b.mask(d).copy(); b.vary(.08, .3); S['bal27'] = Surf(L.t(b), cut=True, ghost=True)
    S['menu'] = Surf(L.t(X.poster(.8, 1.1, 140, '#e6e2da', '#b5452c', 'LUNCH SET', 5)))
    S['menu2'] = Surf(L.t(X.poster(.6, 1.0, 140, '#e6e2da', '#8a2a2a', 'LUNCH', 6)))
    S['brass'] = L.flat('#b8923e', .3, metal=.8)
    S['lampglass'] = L.glow('#f0dcb8', 2.2, .08)
    ac = Tex(.8, .6, 100, '#b8b6b0', .5); ac.paint(ac.mask(lambda p: p.ell(.3, .3, .22)), '#2a2a2a'); ac.paint(ac.mask(lambda p: [p.ell(.3, .3, r, w=.015) for r in (.08, .14, .2)]), '#8a8a86')
    X.louvres(ac, .6, .1, .75, .5); S['ac'] = Surf(L.t(ac), tint='#a8a8a8'); S['acb'] = L.flat('#7a7a76', .5)
    # pub interior
    w = Tex(4, 3.2, 64, '#6a4a30', .8, b=.35); w.paint(w.rmask(0, 0, 4, 1.3), '#4a2c1c', b=.2)
    for i in range(8): X.panel(w, i * .5 + .06, .15, i * .5 + .44, 1.15)
    w.paint(w.rmask(1.4, 1.7, 2.6, 2.4), '#7fa86a', b=1.); w.paint(w.rmask(1.5, 0, 2.5, 1.3), '#151210', b=0.)
    for x in (.4, 3.1): w.paint(w.rmask(x, 1.8, x + .5, 2.4), '#b8a888', b=.5)
    w.vary(.12, .3); S['pubw'] = Surf(L.t(w), emit=1.1, day=.25, indoor=.6)
    S['carpet'] = L.flat('#4e1a1c', .95, indoor=.6)
    S['steel'] = L.flat('#9a9c9e', .35, metal=.7)


def gooseneck(m, L, x, y):
    m.tube([(x, y - .05, .02), (x, y + .25, .08), (x, y + .28, .25), (x, y + .15, .36)], .015, 4, L.S['black'])
    m.lathe([(.1, .02), (.1, .08), (.03, .16)], 8, L.S['brass'], (x, y, .36))
    m.lathe([(0, .015), (.09, .02)], 8, L.glow('#ffd7a0', 4, .1), (x, 0 + y, .36), smooth=False)


def planter(m, L, x0, x1, y, ferns=False):
    m.box(x0, y, 0, x1, y + .2, .25, 'flrtb', L.S['black'])
    if m.lod: return
    for i, x in enumerate(np.arange(x0 + .25, x1, .55 if not ferns else .8)): plant(m, L, x, y + .15, .14, .25 if not ferns else .4 + .1 * (i % 2))


def build(m, L):
    S = L.S; w = S['w26']; m.use(w); lod = m.lod
    win = lambda l, k=2800, r='hotel': dict(room=r, lit=l, kelvin=k, reflect=.3, depth=4, tint='#4a5054')
    # ---- 26 ----
    ops = [(c - W26w / 2, W26a, c + W26w / 2, W26b) for c in W26]
    m.shape(cut(sbox(0, -.3, XM, 9.0), [G26, ATT] + ops), 0)
    m.reveal(*G26, -.4, 0, 'lrt', w); m.reveal(*G27, -.4, 0, 'lrt', w)
    for i, o in enumerate(ops):
        opening(m, *o, .2, w, win([.6, 0, .4][i]), S['dwood'], (2, 3), .06)
        m.rect(o[0], o[1], o[2], o[1] + .8, -.06, s=S['bal'])
        leaf(m, o[0], o[1], .02, -.5, 1.6, 60 + 12 * i, S['shb'], S['black']); leaf(m, o[2], o[1], .02, .5, 1.6, 75 - 10 * i, S['shb'], S['black'])
    cornice(m, 0, XM, 6.4, .25, .1); cornice(m, 0, XM, 4.2, .25, .1)
    for x in (.5, 5.75): pilaster(m, x, 4.2, 6.2, .28, .07, w, .3)
    # attic with condensers
    m.room(ATT[0], ATT[1], -1.6, ATT[2], ATT[3], 0, 'klrtb', S['dark'])
    for x, y in ((1.0, 7.65), (2.8, 7.7), (3.75, 7.65), (5.2, 7.9)):
        m.box(x - .4, y, -1.0, x + .4, y + .6, -.65, 'lrt', S['acb']); m.rect(x - .4, y, x + .4, y + .6, -.65, s=S['ac'])
    # green tiled hood
    m.quad((.1, 7.0, .6), (XM, 7.0, .6), (XM, 7.22, 0), (.1, 7.22, 0), s=S['green'])
    m.quad((.1, 7.1, 0), (XM, 7.1, 0), (XM, 6.92, .6), (.1, 6.92, .6), s=S['dark'])
    m.rect(.1, 6.86, XM, 7.04, .6, s=S['green'])
    m.quad((.1, 6.92, 0), (.1, 6.92, .6), (.1, 7.0, .6), (.1, 7.22, 0), s=S['dark'])
    if not lod:
        for x in (.5, 2.45, 4.1, 5.7): m.beam((x, 6.4, .05), (x, 6.95, .5), .07, .08, S['dark'])
        m.tube([(.3, 8.88, .5), (5.8, 8.88, .5)], .06, 6, S['pipe'])
        m.tube([(5.8, 8.88, .5), (6.0, 8.7, .12), (6.0, 4.3, .14), (6.0, 4.1, .14)], .045, 6, S['pipe'])
    # ---- 27 ----
    cx = (P27[0] + P27[1]) / 2; hw = (P27[1] - P27[0]) / 2
    arc = [(cx + hw * math.cos(a), 12.9 + .45 * math.sin(a)) for a in np.linspace(0, math.pi, 13 if not lod else 5)]
    g = Polygon([(XM, -.3), (X1, -.3), (X1, 12.9)] + arc + [(XM, 12.9)])
    m.shape(cut(g, [G27, W27, LOG]), 0)
    m.extrude(cut(g, [(-1, -1, 13, 12.3)]), -.3, 0, front=False, back=True)
    cornice(m, XM, X1, 4.8, .4, .14); cornice(m, XM, X1, 8.05, .3, .16); cornice(m, XM, X1, 11.95, .25, .14); cornice(m, XM, X1, 12.3, .2, .16); cornice(m, XM, X1, 12.85, .18, .12)
    if not lod: m.sweep(arc[::-1], [(0, -.1), (.06, -.08), (.06, .02), (-.3, .02)])
    for p in P27:
        m.box(p - .22, 8.05, 0, p + .22, 12.85, .07, 'flr'); m.box(p - .28, 11.25, 0, p + .28, 11.75, .11, 'flrtb')
        m.box(p - .25, 12.85, -.35, p + .25, 13.3, .05, 'fklrt'); m.lathe([(.2, 13.3), (.17, 13.42), (.08, 13.52), (0, 13.55)], 10, w, (p, 0, -.15))
        m.box(p - .2, 4.8, 0, p + .2, 7.75, .06, 'flr')
    # loggia
    a, b, c, d = LOG; m.room(a, b, -1.8, c, d, 0, 'lrb', S['ceil']); m.room(a, b, -1.8, c, d, 0, 't', S['dwood'])
    m.rect(a, b, c, d, -1.8, s=S['ceil'])
    m.window(a + .1, b, c - .1, 10.5, -1.75, room='hotel', lit=.35, kelvin=3000, reflect=.25, tint='#3c4246', depth=4)
    m.rect(a + .1, b, c - .1, 9.75, -1.7, s=S['sh27'])
    if not lod:
        for x in np.linspace(a + .1, c - .1, 7): m.box(x - .04, b, -1.75, x + .04, 10.5, -1.68, 'flr', S['dark'])
        m.box(a + .1, 10.45, -1.75, c - .1, 10.55, -1.68, 'fb', S['dark'])
        m.box(10.35, 9.2, -1.0, 10.7, 9.8, -.2, 'lrt', S['acb'])
    m.rect(a, b, c, b + .8, -.1, s=S['bal27'])
    # second floor
    a, b, c, d = W27; opening(m, a, b, c, d, .18, w)
    m.rect(a, TR, c, d, -.14, s=S['trans']); bw = (c - a) / 4
    for i in range(4):
        x0, x1 = a + i * bw, a + (i + 1) * bw
        m.window(x0, b, x1, TR, -.18, **win([.5, .5, 0, .3][i], 2700), seed=3)
        m.box(x0 - .04, b, -.18, x0 + .04, TR, -.1, 'flr', S['black'])
        if i % 2 == 0: m.rect(x0, b, x1, b + .8, -.08, s=S['bal'])
        else: m.rect(x0, b, x1, b + .8, -.12, s=S['shl'])
        leaf(m, x0 + .03, b + .02, -.05, .5, 1.6, 85 - 8 * i, S['shl'], S['black']); leaf(m, x1 - .03, b + .02, -.05, -.5, 1.6, 70 + 9 * i, S['shl'], S['black'])
    m.box(a, TR - .05, -.18, c, TR + .03, -.08, 'ftb', S['black'])
    planter(m, L, .9, 5.6, 4.25); planter(m, L, 6.85, 11.0, 4.72, True)
    # ---- shopfront ----
    board(m, .85, 3.2, 5.55, 3.82, 0, .12, S['pb26'], S['black']); board(m, 6.95, 3.2, 11.05, 3.98, 0, .12, S['pb27'], S['black'])
    for g in (G26, G27):
        hood(m, g[0] - .05, g[2] + .05, 3.12, 1.5, .6, S['can'], S['canu'], 0)
        m.rect(g[0] - .05, 2.28, g[2] + .05, 2.52, 1.5, s=S['val']); m.quad((g[2] + .05, 2.28, 1.49), (g[0] - .05, 2.28, 1.49), (g[0] - .05, 2.52, 1.49), (g[2] + .05, 2.52, 1.49), s=S['canu'])
    for x0, x1 in ((.2, .85), (5.55, 7.0), (11.0, 11.6)):
        m.box(x0, 0, 0, x1, 1.15, .03, 'ft', S['tile'])
    m.box(.82, 0, -.4, .85, 1.15, .03, 'r', S['tile']); m.box(5.55, 0, -.4, 5.58, 1.15, .03, 'l', S['tile'])
    m.box(6.97, 0, -.4, 7.0, 1.15, .03, 'r', S['tile']); m.box(11.0, 0, -.4, 11.03, 1.15, .03, 'l', S['tile'])
    lamps = [(x, 3.95, .36, .9, .6) for x in (1.3, 2.3, 3.3, 4.3, 5.2)] + [(x, 4.1, .36, .9, .6) for x in (7.4, 8.5, 9.5, 10.6)]
    reg(m, S['t26'], lamps + [(x, 2.9, .5, 1.0, .9) for x in (.45, 6.3, 11.3)] + [(3.2, 2.2, .8, .5, 1.5), (9, 2.2, .8, .5, 1.5), (3.3, 5.2, .5, .15, 1.2), (8.5, 5.5, .5, .15, 1.2), (6, 4, 6, .08, 8)])
    if lod: return
    for l in lamps: gooseneck(m, L, l[0], l[1] - .08)
    for x in (.45, 6.3, 11.3): lantern(m, x, 3.35, L, .35, .9)
    board(m, 5.75, 1.25, 6.85, 2.6, 0, .06, S['menu'], S['black']); board(m, .2, 1.3, .8, 2.3, 0, .05, S['menu2'], S['black'])
    m.beam((.6, 6.0, 0), (.6, 6.0, 1.1), .04, s=S['black'])
    with m.at((.6, 4.95, 1.05), 90): m.box(0, 0, -.04, .8, 1.0, .04, 'fk', S['oval']); m.box(0, 0, -.04, .8, 1.0, .04, 'lrtb', S['black'])
    m.tube([(6.3, 11.3, .12), (6.2, 11.1, .14), (6.2, 8.3, .14), (6.0, 8.1, .14)], .04, 6, S['pipe'])


def pub_stool(m, x, z, yaw, s, seat, h=.75):
    with m.at((x, 0, z), yaw):
        m.box(-.2, h - .05, -.2, .2, h, .2, 'fklrtb', seat)
        for sx in (-1, 1):
            for sz in (-1, 1): m.beam((sx * .22, 0, sz * .22), (sx * .17, h - .04, sz * .17), .04, s=s)
        m.beam((-.2, .3, .2), (.2, .3, .2), .03, s=s)
        for i in range(4): xx = -.15 + i * .1; m.beam((xx, h, -.18), (xx, h + .4, -.23), .05, .02, s)
        m.beam((-.2, h + .4, -.23), (.2, h + .4, -.23), .04, .06, s)


def inside(m, L):
    S = L.S; z = -WALK
    m.quad((0, .08, 2.2), (X1, .08, 2.2), (X1, .08, z), (0, .08, z), s=S['floor']); m.rect(0, -.3, X1, .08, 2.2, s=S['kerb'])
    m.quad((0, -.3, 0), (0, -.3, 2.2), (0, .08, 2.2), (0, .08, 0), s=S['kerb'])
    m.quad((.3, 3.3, z), (X1, 3.3, z), (X1, 3.3, -.4), (.3, 3.3, -.4), s=S['ceil'])
    m.shape(cut(sbox(0, 0, X1, 3.3), [G26, G27]), -.4, True, S['ceil'])
    m.quad((X1, 0, z), (X1, 0, -.4), (X1, 3.3, -.4), (X1, 3.3, z), s=S['ceil'])
    ops = [(.9, .08, 5.5, 2.9), (7.0, .08, 9.9, 2.9)]
    m.shape(cut(sbox(.3, 0, X1, 3.3), ops), z, s=S['ceil'])
    m.rect(10.0, .08, 10.95, 2.5, z + .02, s=S['door28'])
    for i, (a, b, c, d) in enumerate(ops):
        if m.lod: m.window(a, b, c, d, z - .05, room='restaurant', lit=.35, kelvin=2600, cell=[2.3, 2.9], litShare=1.); continue
        zb = z - 5; m.room(a, b, zb, c, 3.3, z, 'lrt', S['inwall']); m.room(a, b, zb, c, 3.3, z, 'b', S['carpet'])
        m.rect(a, b, c, 3.3, zb, s=S['pubw'])
        if i == 0: m.rect(a + .8, b, c - .8, 2.9, zb + .05, s=S['bar'])
        if i == 0: m.box(a + .5, b, zb + 1, c - .5, 1.1, zb + 1.5, 'flrt', S['inwood'])
        n = 5 if i == 0 else 3; bw = (c - a) / n
        m.box(a, 2.4, z - .08, c, 2.5, z, 'ftb', S['black']); m.rect(a, 2.5, c, d, z - .04, s=S['glass'])
        for k in range(n + 1): x = a + k * bw; m.box(x - .05, b, z - .1, x + .05, d, z, 'flr', S['black'])
        for k in range(n):
            x = a + k * bw
            if k == (3 if i == 0 else 1): continue
            m.rect(x, b, x + bw, 2.4, z - .05, s=S['glass']); m.box(x, b, z - .08, x + bw, .6, z - .02, 'ft', S['dwood'])
            m.box(x, 1.5, z - .07, x + bw, 1.54, z - .03, 'ftb', S['black'])
        cx = (a + c) / 2
        for dx in (-.8, .8):
            m.beam((cx + dx, 3.3, z - 2), (cx + dx, 2.6, z - 2), .015, s=S['black']); ball(m, (cx + dx, 2.55, z - 2), .12, L.glow('#ffc27a', 4, .4))
            m.box(cx + dx - .4, .8, z - 2.4, cx + dx + .4, .85, z - 1.6, 'fklrtb', S['inwood']); m.box(cx + dx - .05, b, z - 2.05, cx + dx + .05, .8, z - 1.95, 'flr', S['black'])
        m.light((cx, 2.8, z - 2.5), '#ffc080', 1.2, 7, spill=False); m.light((cx, 3.0, -1.1), '#ffc890', .9, 5, spill=False)
        m.light((cx, 2.4, 1.6), '#ffc890', .7, 8)
    if m.lod: return
    with m.at((0, .08, 0)):
        for i, x in enumerate((1.5, 3.0, 4.6, 7.8, 10.3)):
            zz = 1.1 + .15 * (i % 2); high_table(m, x, zz, S['dwood'], S['black'], .33, 1.05)
            for k, a in enumerate((190 + 20 * i, 350 - 10 * i)):
                r = math.radians(a); sx, sz = x + .6 * math.cos(r), zz + .6 * math.sin(r)
                pub_stool(m, sx, sz, math.degrees(math.atan2(x - sx, zz - sz)), S['dwood'], S['redseat'])
        m.box(5.6, 1.05, 1.0, 7.0, 1.1, 1.4, 'fklrtb', S['dwood'])
        for x in (5.7, 6.9): m.box(x - .04, 0, 1.1, x + .04, 1.05, 1.3, 'fklr', S['black'])
        for x in (5.9, 6.7):
            m.cyl(x, 1.75, .17, .72, .76, 4, S['steel'], r1=.17)
            for sx in (-1, 1):
                for sz in (-1, 1): m.beam((x + sx * .2, 0, 1.75 + sz * .2), (x + sx * .12, .73, 1.75 + sz * .12), .035, s=S['steel'])
