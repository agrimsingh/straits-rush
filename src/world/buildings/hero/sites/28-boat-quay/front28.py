"""28 Boat Quay (Harry's), river front. Dimensions measured from solved photos."""
import math
import numpy as np
from shapely.geometry import Polygon, box as sbox
from shapely.ops import unary_union
from kit import Tex, Surf, arch, blur, fbm, noise, rgb
import tex as X
from parts import *

X0, X1 = 11.6, 20.8
BAYS = [13.42, 16.32, 19.22]
C1, C2, C3 = 4.82, 8.74, 12.36
AW, AS = 1.9, 2.6          # arch width, springing
W2, W2a, W2b = 1.22, 4.95, 7.05
W3, W3a, W3b = 1.26, 8.77, 11.3
WALK = 2.4                 # five-foot way depth
PIL = [12.0, 14.87, 17.77, 20.5]
PX0, PX1, PE, PA = 14.45, 18.2, 13.82, 14.95


def awning_tex(text, kind):
    w, h = 3.0, 1.5; t = Tex(w, h, 90, COL['navy'], .85)
    f = (t.X / w * 8) % 1; seam = 1 - X.sm(0, .05, np.minimum(f, 1 - f))
    t.hgt += np.sin(f * np.pi) * .02 - seam * .01; t.ao *= 1 - .3 * seam; t.vary(.08, .4)
    t.paint(t.mask(lambda p: p.text(w / 2, .14, text, .13 if kind == 'sans' else .17, kind, maxw=1.3, track=.12 if kind == 'sans' else 0), 3), '#e6e4de')
    return t


def fan_tex():
    w, h = 1.24, .62; t = Tex(w, h, 128, '#15181c', .3)
    def d(p):
        for a in np.linspace(8, 172, 13):
            r = math.radians(a); p.line([(w / 2 + .12 * math.cos(r), .12 * math.sin(r)), (w / 2 + .7 * math.cos(r), .7 * math.sin(r))], .022)
        for r in (.2, .4): p.arc(w / 2, 0, r, r, 0, 180, .025)
        for a in np.linspace(15, 165, 7): r = math.radians(a); p.ell(w / 2 + .5 * math.cos(r), .5 * math.sin(r), .06, w=.018)
    t.b[:] = .5; t.paint(t.mask(d), '#2a2d31', rough=.5, hgt=.02, b=0.); return t


def bal_open(x0, x1, y0, y1, n=8):
    """Pointed openings of the parapet balustrade."""
    p = (x1 - x0) / n; o = []
    for i in range(n):
        a, b = x0 + i * p + .055, x0 + (i + 1) * p - .055; c = (a + b) / 2; s = y1 - .2
        o.append(Polygon([(a, y0), (b, y0), (b, s), (c + (b - c) * .55, s + .12), (c, y1), (c - (b - c) * .55, s + .12), (a, s)]))
    return o


def setup(L):
    S = L.S
    t = L.t(X.plaster(X1 - X0 + .4, 15.2, 58, COL['wall'], X0 - .2, 0)); S['t28'] = t
    S['w28'] = Surf(t, 'sheet', 'plaster', lamp=1.6, glowColor='#ffd9ad', contact=.6, grain=.5, vertex=.15)
    for c, h in ((C1, .6), (C2, .5), (C3, .6)): dentils(t, X0, X1, c - h + h * .16, c - h + h * .4)
    dentils(t, X0, X1, C3 - .6 + .27, C3 - .6 + .37, .24)
    for i, p in enumerate(PIL):
        w = .62 if i in (1, 2) else .45
        flutes(t, p - w / 2 + .04, p + w / 2 - .04, 5.15, 7.55, 7 if i in (1, 2) else 5); capital(t, p, 7.62, w + .08, .5)
        if i in (1, 2): capital(t, p, 3.6, w + .1, .5)
        flutes(t, p - .3, p - .16, 9.1, 11.3, 3); flutes(t, p + .16, p + .3, 9.1, 11.3, 3)
    for b in BAYS:
        X.streaks(t, b - .7, b + .7, 8.3, .9, .10); X.streaks(t, b - .9, b + .9, 11.5, .5, .10)
    X.streaks(t, X0, X1, 11.8, 1.2, .08); X.grime(t, 0, .9, .22)
    S['sh2'] = Surf(L.t(X.shutter(COL['blue'], .6, 2.1, 110)), ghost=False, contact=.4)
    S['sh3'] = Surf(L.t(X.shutter(COL['blue'], .6, 2.4, 100, .4, False)), contact=.4)
    S['blue'] = L.flat(COL['blue'], .5)
    S['rail'] = Surf(L.t(X.railing(COL['dark'], 1.2, .85, 110, 8)), cut=True, ghost=True)
    S['fan'] = Surf(L.t(fan_tex()), emit=.8, glowColor='#ffcf96')
    S['aw0'] = Surf(L.t(awning_tex("Harry's", 'script')), contact=.3); S['aw1'] = Surf(L.t(awning_tex('BAR + DINING', 'sans')), contact=.3)
    S['awu'] = L.flat('#1a2448', .9)
    S['p0'] = Surf(L.t(X.poster(.55, .75, 160, '#1b1d22', '#d8c9a8', 'HAPPY HOUR', 1)), emit=.5, day=0.)
    S['p1'] = Surf(L.t(X.poster(.55, .75, 160, '#e4e0d8', '#a33a30', '22', 2)))
    S['blade'] = Surf(L.t(X.sign(1.1, .8, 200, '#1c2440', [("Harry's", .6, .2, 'script'), ('BAR + DINING', .24, .06, 'sans', None, .15)], '#f0eee8', glow=1.)), emit=1.5, day=.05)
    S['bar'] = Surf(L.t(X.backbar(5, 2.8, 72)), emit=1.3, day=.25, indoor=.6)
    e = L.t(Tex(2.0, .8, 96, COL['eave'], .35, wrap=True)); f = (e.X / .25) % 1; pr = np.sin(f * np.pi) ** 2
    e.hgt = (pr * .05).astype(np.float32); e.ao = .55 + .45 * pr; e.alb *= (.7 + .5 * pr)[..., None]; e.vary(.1, .5); S['eave'] = Surf(e, 'tile', contact=.5)


def build(m, L):
    S = L.S; w = S['w28']; m.use(w); lod = m.lod
    holes = []
    for b in BAYS:
        holes += [Polygon(arch(b, -.5, AW, AS, n=14 if not lod else 6)), sbox(b - W2 / 2, W2a, b + W2 / 2, W2b), Polygon(arch(b, 7.2, W2, 7.62, .2, 8)), sbox(b - W3 / 2, W3a, b + W3 / 2, W3b)]
    m.shape(sbox(X0, -.3, X1, C3 - .3).difference(unary_union(holes)), 0)
    # cornices
    cornice(m, X0, X1 + .1, C1, .6, .24); cornice(m, X0, X1 + .1, C2, .5, .22); cornice(m, X0, X1 + .15, C3, .6, .32)
    # ground arcade
    for b in BAYS:
        o = np.array(arch(b, 0, AW, AS, n=14 if not lod else 6))
        m.wall(o[1:].tolist() + [o[0].tolist()], -.45, 0, smooth=False) if lod else m.wall(np.vstack([o[1:], o[:1]]), -.45, 0, smooth=True)
        if not lod:
            r = AW / 2; path = [(b + (r + .2) * math.cos(a), AS + (r + .2) * math.sin(a)) for a in np.linspace(0, math.pi, 17)]
            m.sweep(path, [(0, 0), (.04, .02), (.05, .08), (.07, .1), (.07, .17), (0, .2)], smooth=False, caps=False)
            m.extrude(Polygon([(b - .1, AS + r - .04), (b + .1, AS + r - .04), (b + .17, AS + r + .42), (b - .17, AS + r + .42)]), 0, .12)
            m.cbox(b - .22, AS + r + .42, 0, b + .22, AS + r + .5, .16)
            for sg in (-1, 1):
                x = b + sg * r; m.cbox(min(x - sg * .08, x + sg * .3), AS - .14, -.45, max(x - sg * .08, x + sg * .3), AS + .02, .08, .02, 'fklrtb')
        dome(m, b, AS - .02, AW / 2 + .02, .85, .88, .28, S['aw1'] if b == BAYS[1] else S['aw0'], S['awu'])
    for i, p in enumerate(PIL):
        mid = i in (1, 2); pw = .62 if mid else .45
        if mid: pilaster(m, p, 0, 4.2, pw, .1, w, .6)
        else: m.box(p - pw / 2, 0, 0, p + pw / 2, 4.22, .1, 'flr')
        pilaster(m, p, C1, 8.22, pw, .1, w, .6)
        quoins(m, p, C2 + .25, 11.45, .36, .09, w); m.box(p - .26, C2, 0, p + .26, C2 + .25, .13, 'flrt')
        if not lod: m.box(p - .34, C2, 0, p + .34, 11.5, .03, 'flr')
    # upper windows
    lit = [(.7, 2900), (0, 3000), (.45, 3200), (0, 3000), (.55, 2700), (.25, 3500)]
    for i, b in enumerate(BAYS):
        for j, (ww, a, c, sh) in enumerate(((W2, W2a, W2b, 'sh2'), (W3, W3a, W3b, 'sh3'))):
            l, k = lit[j * 3 + i]
            opening(m, b - ww / 2, a, b + ww / 2, c, .22, w, dict(room='hotel', lit=l, kelvin=k, reflect=.25, depth=4, tint='#4a5054', blind=.0 if j == 0 else .25 * (i % 2)), S['white'], (2, 2), .07)
            m.rect(b - ww / 2, a, b + ww / 2, a + .85, -.08, s=S['rail'])
            if j == 0:
                leaf(m, b - ww / 2 - .01, a, .03, -.6, c - a, 6 + 5 * i, S[sh], S['blue']); leaf(m, b + ww / 2 + .01, a, .03, .6, c - a, 4 + 6 * ((i + 1) % 3), S[sh], S['blue'])
            else:
                leaf(m, b - ww / 2, a + .05, -.12, .6, c - a - .1, 100 + 8 * i, S[sh], S['blue']); leaf(m, b + ww / 2, a + .05, -.12, -.6, c - a - .1, 108 - 6 * i, S[sh], S['blue'])
        fo = Polygon(arch(b, 7.2, W2, 7.62, .2, 8)); m.wall(np.array(fo.exterior.coords)[::-1], -.12, 0)
        m.rect(b - W2 / 2, 7.2, b + W2 / 2, 7.82, -.12, s=S['fan'])
        if not lod: m.cbox(b - W2 / 2 - .08, 7.1, 0, b + W2 / 2 + .08, 7.2, .08)
    # tiled eave
    e0, e1 = X0 + .1, X1 + .3
    m.quad((e0, 11.62, .75), (e1, 11.62, .75), (e1, 11.85, 0), (e0, 11.85, 0), s=S['eave'])
    m.quad((e0, 11.72, 0), (e1, 11.72, 0), (e1, 11.52, .75), (e0, 11.52, .75), s=S['dark'])
    m.rect(e0, 11.52, e1, 11.64, .75, s=S['eave'])
    for x, sg in ((e0, -1), (e1, 1)):
        q = [(x, 11.52, .75), (x, 11.72, 0), (x, 11.85, 0), (x, 11.62, .75)]; m.quad(*(q if sg > 0 else q[::-1]), s=S['dark'])
    if not lod:
        for x in (12.35, 15.15, 17.55, 20.45):
            m.beam((x, 10.6, .05), (x, 11.58, .6), .08, .1, S['dark']); m.box(x - .05, 10.5, 0, x + .05, 11.75, .1, 'flrb', S['dark'])
            m.beam((x, 11.7, .05), (x, 11.55, .7), .08, .08, S['dark'])
        for x in (12.12, 20.62):
            m.tube([(x, 12.0, .3), (x, 11.8, .16), (x, 4.95, .16), (x, 4.85, .3), (x, 4.3, .3), (x, 4.15, .16), (x, .1, .16)], .05, 6, S['pipe'])
    # parapet and pediment
    for a, c in ((X0 + .2, PX0 + .25), (PX1 - .3, X1 - .35)):
        g = sbox(a - .12, C3, c + .12, 13.45).difference(unary_union(bal_open(a, c, C3 + .12, 13.3)))
        m.extrude(g, -.2, -.06); m.box(a - .14, 13.42, -.24, c + .14, 13.5, -.02, 'fktb')
    m.box(X1 - .3, C3, -.4, X1, 13.0, .02, 'fklrt'); m.box(X1 - .25, 13.0, -.35, X1 - .05, 13.4, -.03, 'fklrt')
    m.box(PX0 + .3, C3, -.4, PX1 - .3, PE, 0, 'fklr')
    cx = (PX0 + PX1) / 2; tri = Polygon([(PX0, PE), (PX1, PE), (cx, PA)])
    m.extrude(tri, -.4, -.02, back=True)
    if not lod:
        m.sweep([(PX1 + .05, PE), (PX0 - .05, PE)], [(0, -.06), (.1, -.04), (.12, .06), (0, .08)])
        m.sweep([(PX0 - .05, PE), (cx, PA + .03), (PX1 + .05, PE)], [(-.05, -.1), (.1, -.08), (.12, .04), (-.4, .06)])
    for p in (PIL[1] + .5, PIL[2] - .55): quoins(m, p, C3, PE - .08, .4, .08, w, 6)
    m.box(cx - .7, 13.3, 0, cx + .7, PE - .05, .05, 'flrb')
    if lod: return
    # fixtures
    for p, s in ((PIL[1], 'p0'), (PIL[2], 'p1')):
        m.box(p - .28, 1.2, .1, p + .28, 1.95, .15, 'f', S[s]); m.box(p - .28, 1.2, .1, p + .28, 1.95, .15, 'lrtb', S['black'])
        m.cyl(p, .2, .05, 2.45, 2.75, 8, S['black']); m.cyl(p, .2, .04, 2.44, 2.45, 8, L.glow('#ffd7a0', 4, 0), True)
        m.lathe([(0, 2.43), (.045, 2.43)], 8, L.glow('#ffd7a0', 4, 0), (p, 0, .2), smooth=False)
    m.beam((X1 - .1, 6.3, .1), (X1 - .1, 6.3, 1.6), .05, s=S['black'])
    with m.at((X1 - .1, 5.45, 1.55), 90): m.box(0, 0, -.05, 1.1, .8, .05, 'fk', S['blade']); m.box(0, 0, -.05, 1.1, .8, .05, 'lrtb', S['black'])


def inside(m, L):
    S = L.S; z = -WALK
    m.quad((X0, .08, 0), (X1, .08, 0), (X1, .08, z), (X0, .08, z), s=S['floor'])
    m.rect(X0, -.3, X1, .08, .0, s=S['kerb'])
    m.quad((X0, .08, 2.2), (X1, .08, 2.2), (X1, .08, 0), (X0, .08, 0), s=S['floor']); m.rect(X0, -.3, X1, .08, 2.2, s=S['kerb'])
    m.quad((X0, 4.0, z), (X1, 4.0, z), (X1, 4.0, -.45), (X0, 4.0, -.45), s=S['ceil'])
    m.shape(sbox(X0, 0, X1, 4).difference(unary_union([Polygon(arch(b, -.5, AW, AS, n=8)) for b in BAYS])), -.45, True, S['ceil'])
    m.quad((X1 - .3, 0, z), (X1 - .3, 0, -.45), (X1 - .3, 4, -.45), (X1 - .3, 4, z), s=S['ceil'])
    m.quad((X0, 0, -.45), (X0, 0, z), (X0, 4, z), (X0, 4, -.45), s=S['ceil'])
    ops = [(b - .95, .08, b + .95, 3.0) for b in BAYS]
    m.shape(sbox(X0, 0, X1, 4).difference(unary_union([sbox(*o) for o in ops])), z, s=S['ceil'])
    if m.lod:
        for o in ops: m.window(*o, z - .05, room='restaurant', lit=.35, kelvin=2800)
        return
    # bar room
    zb = z - 6; m.room(X0 + .3, .08, zb, X1 - .3, 3.6, z, 'lrt', S['inwall']); m.room(X0 + .3, .08, zb, X1 - .3, 3.6, z, 'b', S['infloor'])
    m.rect(X0 + .3, .08, X1 - .3, 3.6, zb, s=S['inwall'])
    m.rect(13.8, .1, 18.8, 2.9, zb + .05, s=S['bar'])
    m.box(13.6, .08, zb + 1.3, 19.0, 1.1, zb + 1.8, 'flr', S['inwood']); m.box(13.5, 1.1, zb + 1.2, 19.1, 1.16, zb + 1.95, 'flrtb', S['inwood'])
    for i, (a, b, c, d) in enumerate(ops):
        m.reveal(a, b, c, d, z - .2, z, 'lrt', S['inwood'])
        for x in (a, c - .08): m.box(x, b, z - .1, x + .08, d, z, 'flr', S['dark'])
        m.box(a, d - .1, z - .1, c, d, z, 'fb', S['dark'])
        if i != 1: m.box((a + c) / 2 - .04, b, z - .1, (a + c) / 2 + .04, d, z, 'flr', S['dark'])
        m.rect(a, b, c, d, z - .06, s=S['glass']) if i != 1 else None
    for x in (13.4, 16.3, 19.2):
        for zz in (z - 1.8, z - 3.8):
            m.beam((x, 3.6, zz), (x, 2.7, zz), .015, s=S['black']); m.lathe([(0, 2.5), (.1, 2.55), (.12, 2.63), (.05, 2.72)], 8, L.glow('#ffc27a', 4, .4), (x, 0, zz))
        m.box(x - .5, .8, z - 2.3, x + .5, .85, z - 1.5, 'fklrtb', S['inwood']); m.box(x - .05, .08, z - 1.95, x + .05, .8, z - 1.85, 'flr', S['black'])
        # festoon under the walkway
        for k in range(4):
            a = math.radians(50 + k * 27); m.lathe([(0, -.04), (.04, 0), (0, .04)], 5, L.glow('#ffcf8a', 5, .3), (x + .7 * math.cos(a), 2.75, .55 * math.sin(a)))
        m.light((x, 3.4, -1.2), '#ffcf9a', .9, 5, spill=False)
    m.light((16.3, 3.0, z - 3), '#ffc890', 1.4, 8, spill=False)
    for x, sg in ((X0 + .35, 1), (X1 - .35, -1)):
        with m.at((x, 0, zb + 3), 90 * sg): m.rect(-2, .1, 2, 3.3, 0, s=S['pubw'])
    for x in (14.9, 17.7):
        m.box(x - .6, .08, zb + 2.6, x + .6, .9, zb + 3.2, 'fklrt', S['booth'])
    m.light((16.3, 2.6, 1.5), '#ffd2a0', .8, 9)


def furniture(m, L):
    if m.lod: return
    S = L.S
    with m.at((0, .08, 0)):
        for i, x in enumerate((12.6, 14.9, 17.75, 20.0)):
            z = 1.25 + .1 * (i % 2); high_table(m, x, z, S['wood'], S['black'])
            for k, a in enumerate((200 + 15 * i, 340 - 12 * i, 95 + 20 * (i % 2))):
                if k == 2 and i % 2: continue
                r = math.radians(a); sx, sz = x + .62 * math.cos(r), z + .62 * math.sin(r)
                stool(m, sx, sz, math.degrees(math.atan2(x - sx, z - sz)), S['wood'], S['cord'])
