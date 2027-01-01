"""Street side of 26 Boat Quay and the rear lot, plus roofs and party walls."""
import math
import numpy as np
from shapely.geometry import Polygon, box as sbox
from kit import Tex, Surf, blur
import tex as X
from parts import *

# Diagonal wall frame from the panorama solve: u=35 at the bend, u=6.9 at the neighbour.
BEND = np.array([.3, -18.0]); D = np.array([10.4, -26.2]); D /= np.linalg.norm(D)
ORG = BEND + D * 35; U0 = 6.9
def P(u, w=0.): t = -D; n = np.array([-t[1], t[0]]); return tuple(ORG + t * u + n * w)
def zat(u): return P(u)[1]
def xat(z): return .3 + (z + 18) * D[0] / D[1]
FOOT = Polygon([(0, 0), (.3, -18), (xat(-44.2), -44.2), (13.7, -44.2), (13.4, -38.6), (20.8, -38.4), (20.8, 0)])

TOP = [(U0, 8.45), (8.96, 8.45), (10.8, 7.5), (10.8, 6.5), (14.0, 6.5), (14.0, 7.3), (16.1, 8.3), (18.0, 7.6), (18.6, 7.35), (18.6, 5.15), (26.5, 5.15), (26.5, 7.2), (29.5, 8.85), (32.9, 7.0), (35.0, 7.15)]
LOWV = [(9.98, 1.6, 11.58, 2.24), (12.73, 1.6, 14.33, 2.24), (33.2, 2.0, 34.15, 2.55)]
WIN1 = [(20.38, 1.16, 21.38, 2.29), (26.53, 1.16, 27.51, 2.29), (27.12, 5.17, 28.1, 6.3), (28.66, 5.17, 29.63, 6.3), (15.4, 5.05, 16.5, 6.3)]
WIN3 = (22.84, 1.16, 25.08, 2.29)
WIN4 = (32.9, 5.1, 34.6, 6.6)
DOOR = (16.3, -.3, 17.85, 2.3); SDOOR = (29.66, -.3, 30.84, 2.41)
LAT3 = [(c, 4.55, c + 1.0, 4.95) for c in (19.85, 22.22, 24.55)] + [(11.2, 5.8, 12.25, 6.25)]
LAT2 = [(9.5, 5.8, 10.2, 6.2), (9.5, 6.85, 10.2, 7.3)]
ATTV = (29.15, 7.5, 29.6, 7.95)

# Straight side, u = z + 18.
STOP = [(0, 7.15), (1.2, 7.2), (10.6, 11.3), (13.0, 10.2), (15.2, 11.0), (18.0, 9.75)]
SWIN = [(c - .55, 5.45, c + .55, 6.5) for c in (4.6, 10.6, 14.0)]
SLOW = (3.4, 1.6, 4.6, 2.6); SLV = (.6, 2.05, 2.4, 2.6)
SATT = [(10.2, 8.5, 11.0, 9.3), (16.6, 8.4, 17.4, 9.5)]
SOP = (16.1, -.3, 17.6, 3.0)

# Party wall of 27 at x=6.1 and of 28 at x=11.6, (z, top).
W27 = [(-33.0, 7.2), (-31.5, 7.6), (-27.7, 9.5), (-24.4, 8.6), (-22.8, 9.3), (-22.8, 12.5), (-21.2, 12.8), (-18.4, 14.6), (-15.2, 13.6), (-8.0, 15.7), (-2.4, 13.9), (0, 13.0)]
W28 = [(-38.5, 12.6), (-32.5, 14.4), (-30.7, 13.4), (-26.8, 15.3), (-26.8, 16.2), (-25.0, 17.0), (-23.2, 16.2), (-23.2, 15.3), (-21.5, 14.4), (-20.0, 14.2), (-16.5, 16.0), (-13.5, 14.4), (-8.8, 16.5), (-.4, 13.0), (0, 13.0)]


def arches(p, x, y, s):
    for sg in (-1, 1): p.arc(x + sg * s * .25, y - s * .5, s * .25, s, 0, 180, s * .13)


def setup(L):
    S = L.S
    t = sheet(L, 'd', U0 - .2, 0, 35.2 - U0 + .2, 9.2, 34, COL['side'], 1.3)
    X.grime(t, 0, 1.0, .3); X.streaks(t, 9, 35, 4.25, 1.4, .14); X.streaks(t, 18.6, 26.5, 5.1, .8, .12)
    for b in WIN1 + [WIN3, WIN4] + LOWV: X.streaks(t, b[0], b[2], b[1], 1.2, .16)
    t.paint(t.rmask(8.9, 0, 9.0, 8.4), '#6a645a', k=.5)
    t = sheet(L, 's', -.2, 0, 18.4, 11.6, 30, COL['side'], 1.3)
    X.grime(t, 0, 1.0, .3); X.streaks(t, 0, 18, 4.3, 1.4, .14)
    for b in SWIN: X.streaks(t, b[0], b[2], b[1], 1.2, .16)
    t = sheet(L, 'b', -33.4, 4, 33.6, 12.8, 20, COL['side'], 1.0)
    X.streaks(t, -33, 0, 12.5, 3, .1)
    mc = Tex(5.06, .71, 120, '#1b1b1d', .4)
    mc.paint(mc.mask(lambda p: arches(p, .55, 3.5 / 10, .46), 3), '#f2b51c', b=1.)
    mc.paint(mc.mask(lambda p: (p.text(2.45, .355, "McDonald's", .3, 'sans', maxw=2.5), p.text(4.7, .355, '24', .26, 'sans')), 3), '#e8e6e0', b=1.)
    mc.paint(mc.mask(lambda p: p.ell(4.25, .355, .1)), '#f2b51c', b=1.); S['mc'] = Surf(L.t(mc), emit=1.4, day=.05)
    m2 = Tex(1.0, 1.2, 120, '#b8283a', .4, b=.6); m2.paint(m2.rmask(0, 0, 1, .45), '#1b1b1d', b=0.)
    m2.paint(m2.mask(lambda p: (arches(p, .5, .82, .5), p.ell(.3, .22, .09)), 3), '#f2b51c', b=1.)
    m2.paint(m2.mask(lambda p: p.text(.68, .22, '24', .22, 'sans'), 3), '#e8e6e0', b=1.); S['mc2'] = Surf(L.t(m2), emit=1.2, day=.05)
    g = '#1d4a52'
    S['lv2'] = Surf(L.t(louv_tex(g, 1.0, 1.13, 2, 90)), contact=.4); S['lv5'] = Surf(L.t(louv_tex(g, 2.24, 1.13, 5, 80)), contact=.4)
    S['lv3'] = Surf(L.t(louv_tex(g, 1.6, .64, 3, 90)), contact=.4); S['lv4'] = Surf(L.t(louv_tex(g, 1.7, 1.0, 3, 80)), contact=.4)
    S['lv1'] = Surf(L.t(louv_tex(g, .5, 1.05, 1, 90)), contact=.4); S['gtrim'] = L.flat(g, .55)
    S['wsh'] = Surf(L.t(louv_tex('#d4d2cc', .5, 1.05, 1, 90)))
    S['lat3'] = Surf(L.t(lattice_tex('#3a6a60', 3))); S['lat2'] = Surf(L.t(lattice_tex('#3a6a60', 2)))
    d = Tex(1.1, 2.4, 80, '#1c3a3c', .5); X.louvres(d, .1, .15, 1.0, 1.3, .06); X.panel(d, .1, 1.45, 1.0, 2.3); S['sdoor'] = Surf(L.t(d))
    d = Tex(.95, 2.4, 80, '#1e2233', .4); X.panel(d, .12, .2, .83, 1.1); d.paint(d.mask(lambda p: (p.text(.47, 1.9, '28', .25, 'serif'), p.text(.47, 1.6, 'UOB', .1, 'sans')), 3), '#d8d4c8'); S['door28'] = Surf(L.t(d))
    e = L.t(Tex(2.0, .8, 80, '#2c6a58', .35, wrap=True)); f = (e.X / .25) % 1; pr = np.sin(f * np.pi) ** 2
    e.hgt = (pr * .05).astype(np.float32); e.ao = .55 + .45 * pr; e.alb *= (.7 + .5 * pr)[..., None]; e.vary(.1, .5); S['green'] = Surf(e, 'tile', contact=.5)
    S['sh27'] = Surf(L.t(louv_tex('#23282c', 3.5, 1.55, 6, 50, .5)))
    gl = Tex(1, .6, 100, '#20262a', .3); gl.paint(gl.mask(lambda p: [p.poly([(i * .25 + .03, .08), (i * .25 + .22, .08), (i * .25 + .22, .5), (i * .25 + .03, .4)]) for i in range(4)]), '#8a949a', rough=.2); S['glv'] = Surf(L.t(gl))
    S['deck'] = Surf(L.t(X.timber('#6e5a48', 1.2, 1.2, 64, .15)), 'tile')
    S['bin'] = L.flat('#2a2c2e', .6); S['cable'] = L.flat('#3a3836', .6)
    S['redl'] = L.glow('#b8241a', 2.5, .1)
    mc_in = Tex(2, 2.6, 60, '#8a6a48', .6, b=.6); mc_in.paint(mc_in.rmask(0, 0, 2, .9), '#5a4030', b=.3); mc_in.paint(mc_in.rmask(.3, 1.6, 1.7, 2.1), '#e0b060', b=1.); S['mcin'] = Surf(L.t(mc_in), emit=1.2, day=.4, indoor=.6)


def cable(m, L, u0, u1, y=4.3):
    if m.lod: m.rect(u0, y - .04, u1, y + .04, .06, s=L.S['cable']); return
    m.box(u0, y - .03, 0, u1, y + .02, .04, 'ftb', L.S['cable'])
    us = np.arange(u0, u1 + .01, .6)
    m.tube([(u, y + .06 - .04 * abs(math.sin(u * 1.3)), .07) for u in us], .025, 4, L.S['cable'])
    m.tube([(u, y - .02 - .07 * abs(math.sin(u * .9 + 1)), .1) for u in us], .018, 4, L.S['cable'])


def tilehood(m, L, x0, x1, y, out, drop):
    S = L.S; hood(m, x0, x1, y, out, drop, S['green'], S['dwood'], 0, .06); m.rect(x0, y - drop - .1, x1, y - drop + .03, out, s=S['green'])
    if not m.lod:
        for x in (x0 + .25, x1 - .25):
            m.beam((x, y - drop - .6, .04), (x, y - drop - .06, out - .1), .07, .09, S['dwood']); m.box(x - .05, y - drop - .7, 0, x + .05, y - .05, .08, 'flr', S['dwood'])


def diag(m, L):
    S = L.S; w = S['wd']; lod = m.lod
    with m.frame(P(0), P(1)):
        m.use(w)
        holes = LOWV + WIN1 + [WIN3, WIN4, DOOR, SDOOR, ATTV] + LAT3 + LAT2
        g = Polygon([(U0, -.4)] + TOP + [(35, -.4)])
        m.shape(cut(g, holes), 0)
        m.extrude(cut(g, [(0, -1, 40, 4.4)]), -.25, 0, front=False, back=True)
        for seg in (TOP[0:3], TOP[5:9], TOP[9:11], TOP[11:15]): coping(m, seg)
        for b in LOWV: vent(m, b, w, S['lv3'], .08)
        for b in LAT3: vent(m, b, w, S['lat3'])
        for b in LAT2: vent(m, b, w, S['lat2'])
        vent(m, ATTV, w, S['dark'], .2); vent(m, WIN3, w, S['lv5'], .12)
        for i, b in enumerate(WIN1):
            if i in (2, 3):
                opening(m, *b, .14, w, dict(room='home', lit=.7 if i == 2 else .3, kelvin=2800, reflect=.2, tint='#3a4044'))
                m.rect(b[0], b[1], b[0] + .38, b[3], -.08, s=S['lv1']); m.rect(b[2] - .38, b[1], b[2], b[3], -.08, s=S['lv1'])
            else: vent(m, b, w, S['lv2'])
        a, b, c, d = WIN4; opening(m, a, b, c, d, .15, w, dict(room='home', lit=.4, kelvin=3000, reflect=.25, tint='#3a4044'), S['gtrim'], (3, 1))
        m.rect(a, b, c, b + 1.0, -.08, s=S['lv4'])
        if not lod: m.box(a - .2, d + .1, 0, c + .2, d + .2, .45, 'flrtb', w)
        # entrance
        vent(m, SDOOR, w, S['sdoor'], .2)
        a, _, c, d = DOOR; m.reveal(a, 0, c, d, -2.5, 0, 'lrt', S['inwall']); m.rect(a, 0, c, d, -2.5, s=S['mcin']); m.rect(a + .1, .05, a + .7, d - .1, -.1, s=S['glass']); m.reveal(a, .05, c, d, -2.5, 0, 'b', S['infloor'])
        for x in (a, c - .1): m.box(x, 0, -.15, x + .1, d, .03, 'flr', S['gtrim'])
        m.box(a, d - .1, -.15, c, d, .03, 'fb', S['gtrim'])
        tilehood(m, L, 15.7, 18.6, 2.95, .8, .35); tilehood(m, L, 15.25, 16.65, 6.65, .45, .25)
        board(m, 14.62, 3.18, 19.68, 3.89, 0, .12, S['mc'], S['black'])
        cable(m, L, U0, 35)
        reg(m, S['td'], [(17.1, 2.3, .6, 1.0, 1.2), (17.1, 3.0, .5, .5, 1.6), (27.6, 5.7, .4, .15, .8), (33.7, 6.3, .4, .1, .8), (14, 6, 8, .12, 8), (30, 6, 8, .1, 8)], zmax=1.5)
        m.light((17.1, 2.3, 1.2), '#ffb070', .8, 7)
        if lod: return
        for x in (16.1, 18.1): ball(m, (x, 2.35, .5), .13, S['redl'])
        for x in (31.6, 33.3): m.box(x - .025, 4.3, 0, x + .025, 7.5 if x < 32 else 5.0, .05, 'flr', S['pipe'])
        m.box(33.25, 2.55, 0, 33.35, 4.3, .08, 'flr', S['pipe'])
        for i, (x, s) in enumerate(((32.0, 'bin'), (32.9, 'bin'))):
            m.box(x - .38, 0, .2, x + .38, 1.1, 1.0, 'fklr', S[s]); m.box(x - .42, 1.1, .16, x + .42, 1.18, 1.04, 'fklrtb', S[s])
        for x in (15.1, 15.5): m.cyl(x, 1.2, .03, 0, .75, 6, S['steel'])
        m.box(15.1, .68, 1.19, 15.5, .73, 1.21, 'fk', S['redseat'])


def straight(m, L):
    S = L.S; w = S['ws']; lod = m.lod
    with m.frame(tuple(BEND), (0, 0)):
        m.use(w)
        g = Polygon([(0, -.4)] + STOP + [(18.0, -.4)])
        m.shape(cut(g, SWIN + [SLOW, SLV, SOP] + SATT), 0)
        m.extrude(cut(g, [(-1, -1, 20, 6.8)]), -.3, 0, front=False, back=True)
        coping(m, STOP, .3)
        for i, b in enumerate(SWIN):
            opening(m, *b, .15, w, dict(room='home', lit=[0, .5, .25][i], kelvin=2900, reflect=.25, tint='#3a4044'), S['dark'], (2, 1))
            leaf(m, b[0], b[1], .03, -.5, 1.05, 25 + 10 * i, S['wsh'], S['white']); leaf(m, b[2], b[1], .03, .5, 1.05, 35 - 8 * i, S['wsh'], S['white'])
        vent(m, SLOW, w, S['lv2']); vent(m, SLV, w, S['glv']); vent(m, SATT[0], w, S['dark'], .2); vent(m, SATT[1], w, S['lv1'])
        if not lod: m.box(10.57, 8.5, -.15, 10.63, 9.3, -.05, 'flr', w)
        a, _, c, d = SOP; m.reveal(a, 0, c, d, -.3, 0, 'lrt', w)
        m.quad((a, 0, -.3), (a, 0, -1.2), (a, 3.3, -1.2), (a, 3.3, -.3), s=S['ceil'])
        board(m, 15.7, 3.45, 17.9, 4.07, 0, .1, S['pbside'], S['black'])
        hood(m, 15.6, 17.9, 3.35, 1.3, .6, S['can'], S['canu'], .22)
        m.box(17.6, 0, 0, 18.0, 1.15, .03, 'ft', S['tile']); m.box(17.6, 0, -.3, 17.63, 1.15, .03, 'l', S['tile'])
        cable(m, L, 0, 17.9, 4.35)
        reg(m, S['ts'], [(16.8, 2.6, .7, .9, 1.2), (16.8, 4.1, .4, .5, .8), (10.6, 6, .4, .12, .8), (8, 6, 8, .12, 8)], zmax=1.5)
        m.light((16.8, 2.5, 1.5), '#ffc890', .7, 7)
        if not lod: board(m, 15.3, 1.2, 15.95, 2.3, 0, .05, S['menu2'], S['black'])


def roofs(m, L):
    S = L.S; R, Wl = S['roof'], S['plain']; m.use(Wl)
    clip = FOOT.buffer(-.1)
    # 26 front ranges, following the side gables
    for (u0, h0), (u1, h1) in zip(STOP[1:], STOP[2:]):
        roof(m, .1, 6.1, u0 - 18, h0 - .3, u1 - 18, h1 - .3, R, None if m.lod else S['dark'])
    m.rect(.3, 8.8, 6.1, 9.5, -.05, s=Wl)
    # 26 rear gable range
    za, zb, zc = zat(26.5), zat(29.5), zat(32.9)
    roof(m, 0, 6.1, zc, 6.8, zb, 8.6, R, None, clip); roof(m, 0, 6.1, za, 7.0, zb, 8.6, R, None, clip)
    roof(m, 0, 6.1, zc, 6.8, -16.8, 6.9, R, None, clip)
    m.box(xat(za), 4.3, za, 6.1, 7.1, za + .2, 'k', Wl)
    # terrace
    zt = zat(18.6); terr = sbox(0, zt, 6.1, za).intersection(clip)
    m.slab(terr, 4.4, s=S['deck'])
    m.rect(xat(za) + .2, 4.4, 6.0, 6.5, za - .03, s=Wl)
    with m.frame((6.0, za - .05), (0, za - .05)):
        for i in range(2): m.window(.3 + i * 1.3, 4.5, 1.5 + i * 1.3, 6.4, 0, room='restaurant', lit=.6, kelvin=2800, reflect=.25, tint='#3a4044', bars=[2, 1], frameColor='#d9d8d2')
    # white pergola
    z0, z1 = -31.4, za - .4; xo = lambda z: xat(z) - .5
    for z in np.linspace(z0, z1, 16 if not m.lod else 8): m.beam((xo(z), 6.6, z), (6.1, 7.0, z), .07 if not m.lod else .12, .12, S['white'])
    m.beam((xo(z0) + .3, 6.55, z0), (xo(z1) + .3, 6.55, z1), .12, .16, S['white']); m.beam((6.0, 6.9, z0), (6.0, 6.9, z1), .12, .16, S['white'])
    for z in (-29.0, z1 - .1): m.beam((xo(z) + .3, 4.4, z), (xo(z) + .3, 6.55, z), .14, s=S['white'])
    # rear lot
    zr, zp, zq = zat(14.0), zat(16.1), zt
    roof(m, 0, 11.6, zr, 7.1, zp, 8.05, R, None, clip); roof(m, 0, 11.6, zq, 7.15, zp, 8.05, R, None, clip)
    m.slab(sbox(0, -44.2, 14, zr).intersection(clip), 6.3, s=S['flat'])
    m.box(xat(zr), 6.2, zr - .2, 11.6, 7.2, zr, 'k', Wl)
    m.box(xat(zq), 4.3, zq - .2, 6.1, 7.3, zq, 'f', Wl)
    m.box(xat(-44.2), -.4, -44.2, 13.7, 6.3, -44.0, 'fk', Wl)
    m.prism([(11.6, -38.5), (13.4, -38.6), (13.7, -44.2), (11.6, -44.2)], -.4, 6.3, False, Wl)
    # 27 party wall
    w = S['wb']
    with m.frame((6.1, 0), (6.1, 1)):
        m.use(w)
        tri = Polygon([(-20.8, 9.6), (-16.4, 9.6), (-16.4, 11.6), (-18.2, 13.1), (-20.8, 11.5)]); rec = (-22.3, 9.3, -21.2, 11.2)
        g = Polygon([(W27[0][0], 4.2)] + W27 + [(0, 4.2)])
        m.extrude(cut(g, [tri, rec]), -.25, 0, back=True)
        for seg in (W27[:5], W27[5:]): coping(m, seg)
        m.shape(tri, -.2, s=S['dark']); m.window(-20.8, 9.6, -16.4, 11.5, -.18, room='office', lit=.4, kelvin=3200, reflect=.3, tint='#3a4044', cell=[2.2, 1.9], litShare=.5)
        m.shape(tri.intersection(sbox(-21, 11.5, -16, 14)), -.17, s=S['sky'])
        if not m.lod:
            for x in np.arange(-20.0, -16.5, 1.0): m.shape(tri.intersection(sbox(x, 9, x + .07, 14)), -.12, s=S['dark'])
            for y in (11.5, 12.0, 12.5): m.shape(tri.intersection(sbox(-21, y, -16, y + .07)), -.12, s=S['dark'])
            for i in range(5): leaf(m, -20.6 + i * .85, 10.0, -.05, .6, 1.4, 70, S['lv1'], S['gtrim'])
        opening(m, *rec, .8, w, dict(room='dark', lit=0)); m.rect(rec[0], rec[1], rec[2], rec[1] + .9, -.1, s=S['rail'])
        # sign on the set-back wall
        board(m, -32.9, 5.8, -31.9, 7.0, 0, .1, S['mc2'], S['black'])
        reg(m, S['tb'], [(-18.5, 10.5, .6, .15, 1.5), (-20, 10, 10, .08, 12)], zmax=1.0, radius=1.0)
        if not m.lod: m.box(-29.6, 4.4, 0, -29.5, 8.3, .1, 'flr', S['pipe'])
    m.use(Wl)
    # 27 roofs
    for (z0, h0), (z1, h1) in zip(W27, W27[1:]):
        if z1 > z0: roof(m, 6.2, 11.6, z0, h0 - .35, z1, h1 - .35, R)
    m.box(6.1, 8.5, -22.9, 11.6, 12.3, -22.7, 'k', Wl)
    m.box(6.4, 8.3, -25.4, 11.4, 10.6, -22.9, 'kl', S['dwood']); roof(m, 6.3, 11.6, -25.7, 10.5, -22.8, 12.1, R)
    with m.frame((6.38, -25.8), (6.38, -24.8)):
        for i in range(2): m.window(.5 + i * 1.05, 9.4, 1.4 + i * 1.05, 10.4, 0, room='office', lit=.3 * i, kelvin=3500, reflect=.2, tint='#3a4044')
    jack(m, L, 6.7, 11.35, -8.0, 1.2, 15.2, .75)
    # 28
    gable_wall(m, 11.6, W28, 6.0, -1)
    gable_wall(m, 20.8, W28, -.4, 1)
    for (z0, h0), (z1, h1) in zip(W28, W28[1:]):
        if z1 > z0: roof(m, 11.7, 20.7, z0, h0 - .35, z1, h1 - .35, R)
    jack(m, L, 12.2, 20.0, -8.8, 1.3, 16.5, .7); jack(m, L, 12.2, 20.0, -16.5, 1.2, 16.0, .6); jack(m, L, 11.85, 20.55, -25.0, 1.5, 16.9, .6)
    m.box(11.6, -.4, -38.5, 20.8, 12.6, -38.3, 'k', Wl)
    with m.frame((20.8, 0), (20.8, -1)):
        for i, u in enumerate((4.5, 8.0, 11.5)):
            m.rect(u - .6, 1.0, u + .6, 2.2, .03, s=S['lv2'])
        m.rect(14, 0, 15.2, 2.5, .03, s=S['sdoor'])
        for u in (17, 19.5): m.rect(u - .5, 9, u + .5, 10.2, .03, s=S['lv2'])
        if not m.lod:
            m.sweep([(1, 4.5), (8, 7.5), (11, 10.5), (15, 8.5)], [(0, -.1), (.06, -.08), (.06, .1), (0, .12)], Wl)
            m.tube([(13.5, 14.2, .1), (13.5, .1, .1)], .05, 6, S['pipe'])
    dome_side(m, L)


def dome_side(m, L):
    with m.frame((20.8, 0), (20.8, -1)):
        m.rect(.8, 0, 2.6, 3.2, .03, s=L.S['dark']); dome(m, 1.7, 2.6, .95, .8, .85, .28, L.S['aw0'], L.S['awu'])
