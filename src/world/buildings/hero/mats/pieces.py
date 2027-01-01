"""Fittings and furniture for the high-tier layouts in local.py, local2.py and local3.py.
Pieces sit at the origin of the current frame with their front toward -y, as in furniture.py."""
import math
import numpy as np
import kit
import furniture as F
import dress as X
from kit import Scene, mat, emit, picture, glass
from furniture import BLACK, WHITE, CHROME, STEEL, BRASS, OAK, WALNUT, MARBLE, CLOTH, LAMP

RAW_LIGHT = Scene.light  # taken before dress.install wraps it


def light(s, x, y, z, power, sx=.5, sy=None, col=(1, 1, 1), aim=(0, 0, -1), spot=None, spread=None):
    o = RAW_LIGHT(s, x, y, z, power, sx, sy, col, aim, spot)
    if not spot and sx * (sy or sx) > 1.5: o.visible_glossy = False  # hidden fills must not show in polished floors
    if spread and not spot: o.data.spread = math.radians(spread)
    return o


def ambient(s, k=1., y0=0, y1=None, x0=0, x1=None, z=None):
    """Soft general light from the ceiling plane, k = 1 is an ordinary lit room."""
    y1 = s.D if y1 is None else y1; x1 = s.W if x1 is None else x1; z = s.H - .05 if z is None else z
    w, d = x1 - x0, y1 - y0
    light(s, (x0 + x1) / 2, (y0 + y1) / 2, z, 9 * k * w * d, w * .8, d * .8)
    light(s, (x0 + x1) / 2, (y0 + y1) / 2, s.H * .45, 3.5 * k * w * d, w * .7, d * .7, aim=(0, 0, 1))  # bounce that keeps ceilings light


def daylight(s, k=1.):
    light(s, s.W / 2, -.8, s.H * .55, 2.2 * k * s.W * s.H, s.W * .9, s.H * .8, aim=(0, 1, -.15))


def steps(a, b, st):
    n = max(1, round((b - a) / st)); return [a + (i + .5) * (b - a) / n for i in range(n)]


# ---- finishes ----
def paint(c=(.72, .72, .7)): return mat(c, .85, tex='plaster', con=.5)
def wood(c=(.45, .3, .17), r=.45): return mat(c, r, tex='oak')
def darkwood(c=(.14, .08, .05), r=.4): return mat(c, r, tex='walnut')
def felt(c): return mat(c, .95, tex='fabric', con=.6)
def leather(c): return mat(c, .5, tex='leather', con=.6)
def carpet(c, t='streak'): return mat(c, .95, tex=t)
def stone(c, r=.2, t='slabs', sc=1., con=1.): return mat(c, r, tex=t, con=con, scale=sc, coat=.6 if r < .15 else 0)
def polished(c, t='slabs', sc=1., con=.6, r=.05): return mat(c, r, tex=t, con=con, scale=sc, coat=1)
def mirror(): return mat((.8, .8, .8), .03, 1, coat=.1)
def lime(c): return mat(c, .9, tex='lime', con=.5, bump=.1)
def lacquer(c, r=.4): return mat(c, r)


def room(s, wall, floor, ceil=None, back=None, x0=0, x1=None, extra=0):
    F.shell(s, wall, floor, ceil or paint((.76, .76, .74)), x0, x1, back, True, extra)


L_ = lambda s, t, z=0, o=0: s.at(o, t, z, rot=90)
R_ = lambda s, t, z=0, o=0: s.at(s.W - o, t, z, rot=-90)
B_ = lambda s, t, z=0, o=0: s.at(t, s.D - o, z)


# ---- ceilings and light fittings ----
def troffer(s, x, y, sx=1.2, sy=.3, k=1., z=None):
    z = s.H if z is None else z
    s.box(x, y, z - .01, sx + .04, sy + .04, .01, WHITE(), 0); s.box(x, y, z - .014, sx, sy, .014, LAMP(18 * k), 0)
    if min(sx, sy) > .2:
        n = int(max(sx, sy) / .15)
        for i in range(1, n):
            t = (i / n - .5)
            if sx > sy: s.box(x + t * sx, y, z - .018, .012, sy, .006, WHITE(), 0)
            else: s.box(x, y + t * sy, z - .018, sx, .012, .006, WHITE(), 0)
    light(s, x, y, z - .03, 55 * k, max(sx, .2), max(sy, .2), spread=130)


def spot(s, x, y, k=1., z=None, aim=(0, 0, -1), cone=65):
    z = s.H if z is None else z
    s.cyl(x, y, z - .006, .07, .006, WHITE()); s.cyl(x, y, z - .01, .045, .01, LAMP(50 * k))
    light(s, x, y, z - .04, 80 * k, .05, aim=aim, spot=cone)


def spots(s, k=1., st=1.5, z=None, x0=0, x1=None, y0=0, y1=None):
    for x in steps(x0, s.W if x1 is None else x1, st):
        for y in steps(y0, s.D if y1 is None else y1, st): spot(s, x, y, k, z)


def graze(s, x0, x1, y, k=1., z=None):
    z = s.H if z is None else z
    for x in steps(x0, x1, 1.): spot(s, x, y - .5, .6 * k, z, (0, .4, -1), 75)


def slot(s, x0, y0, x1, y1, z=None, w=.06):
    """Linear air slot or shadow gap in a ceiling."""
    z = s.H if z is None else z
    s.span(x0 - (w / 2 if x0 == x1 else 0), y0 - (w / 2 if y0 == y1 else 0), z - .006, x1 + (w / 2 if x0 == x1 else 0), y1 + (w / 2 if y0 == y1 else 0), z, mat((.06, .06, .06), .7), 0)


def strip(s, x0, y0, x1, y1, z, k=1., w=.05, power=40):
    """Linear LED along x or y at height z."""
    L = abs(x1 - x0) + abs(y1 - y0); sx, sy = (L, w) if x0 != x1 else (w, L)
    s.box((x0 + x1) / 2, (y0 + y1) / 2, z - .01, sx, sy, .012, LAMP(20 * k), 0)
    light(s, (x0 + x1) / 2, (y0 + y1) / 2, z - .04, power * k * L, max(sx, .15), max(sy, .15), spread=140)


def hung(s, x0, y0, x1, y1, z, k=1., body=None):
    """Suspended linear pendant."""
    L = abs(x1 - x0) + abs(y1 - y0); sx, sy = (L, .07) if x0 != x1 else (.07, L)
    s.box((x0 + x1) / 2, (y0 + y1) / 2, z, sx, sy, .07, body or BLACK(), 0)
    for t in (.15, .85): s.rod((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z), (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, s.H), .004, BLACK(), 6)
    strip(s, x0, y0, x1, y1, z, k, .05, 50)


def ring(s, x, y, z, w, d, k=1., body=None):
    """Rectangular loop of linear light."""
    for e in (-1, 1):
        hung(s, x - w / 2, y + e * d / 2, x + w / 2, y + e * d / 2, z, k * .6, body); hung(s, x + e * w / 2, y - d / 2, x + e * w / 2, y + d / 2, z, k * .6, body)


def hang(s, x, y, z, kind='globe', k=1., shade=None, r=.15):
    s.rod((x, y, z + .05), (x, y, s.H), .005, BLACK(), 6)
    warm = (1, .9, .76)
    if kind == 'globe': s.ball(x, y, z, r, emit(12 * k, warm)); s.cyl(x, y, z + r * .9, .03, .05, BRASS())
    elif kind == 'bulb': s.ball(x, y, z, .05, emit(40 * k, warm), 1.3); s.cyl(x, y, z + .05, .025, .08, BRASS())
    elif kind == 'cone':
        s.lathe(x, y, z - .05, [(r, 0), (r * .8, r * .5), (.04, r * 1.1), (.02, r * 1.2)], shade or BLACK(), cap=False); s.ball(x, y, z, .05, emit(40 * k, warm))
    elif kind == 'dome':
        s.lathe(x, y, z - .1, [(r, 0), (r * .95, r * .35), (r * .75, r * .7), (r * .4, r * .95), (.03, r * 1.02)], shade or felt((.5, .5, .5)), 24, cap=False)
        s.cyl(x, y, z - .06, r * .9, .01, emit(8 * k, warm))
    elif kind == 'drum': s.lathe(x, y, z - r * .6, [(r, 0), (r * .95, r * 1.2)], emit(2.5 * k, warm), 24, cap=False)
    elif kind == 'tube': s.cyl(x, y, z - .15, .03, .3, shade or BRASS()); s.cyl(x, y, z - .16, .025, .01, emit(60 * k, warm))
    light(s, x, y, z - r - .08, 40 * k, .15, col=warm)


def services(s, c=(.6, .6, .6), x0=0, x1=None, y0=0, y1=None):
    """Exposed soffit: ducts, sprinkler main and conduit."""
    x1 = s.W if x1 is None else x1; y1 = s.D if y1 is None else y1; H = s.H
    m = mat(c, .6); red = mat((.4, .08, .06), .5)
    for y in steps(y0, y1, 3.2): s.span(x0, y - .3, H - .4, x1, y + .3, H - .1, m, 0)
    for x in steps(x0, x1, 2.6): s.rod((x, y0, H - .48), (x, y1, H - .48), .025, red if int(x) % 2 else m, 8)
    s.rod((x0, (y0 + y1) / 2 + .9, H - .55), (x1, (y0 + y1) / 2 + .9, H - .55), .03, red, 8)


def baffles(s, x0, y0, x1, y1, z, m, st=.15, h=.15, along=False):
    if along:
        for x in steps(x0, x1, st): s.box(x, (y0 + y1) / 2, z, .03, y1 - y0, h, m, 0)
    else:
        for y in steps(y0, y1, st): s.box((x0 + x1) / 2, y, z, x1 - x0, .03, h, m, 0)


# ---- walls ----
def screen(s, w=1.6, z=1.5, img='screen6', k=1.6):
    h = w * .5625
    s.box(0, -.04, z - h / 2, w, .05, h, BLACK())
    s.quad(0, -.067, z, w - .03, h - .03, emit(k, image=img) if img else mat((.012, .012, .014), .15))


def frame(s, img, w, h, z, f=None, b=.03):
    s.box(0, -.02, z - h / 2 - b, w + 2 * b, .04, h + 2 * b, f or BLACK()); s.quad(0, -.042, z, w, h, picture(img, .6))


def partition(s, w, h, f=None, bay=1.2, band=False, t=.04):
    f = f or BLACK()
    s.box(0, 0, 0, w, .012, h, glass(), 0)
    if band: s.box(0, -.01, 1.0, w, .006, .5, mat((.62, .64, .64), .5), 0)
    n = max(1, round(w / bay))
    for i in range(n + 1): s.box(-w / 2 + i * w / n, 0, 0, t, .06, h, f, 0)
    s.box(0, 0, h - t, w, .06, t, f, 0); s.box(0, 0, 0, w, .06, t, f, 0)


def window(s, w, h, z=.6, f=None, cols=3, rows=1, glow=.5, blind=0., img=None):
    """Glazed opening onto a dim court beyond, kept low so it also holds at night."""
    f = f or BLACK()
    s.box(0, -.01, z, w, .01, h, kit.sky(glow * 2.2, (.9, .95, 1)), 0)
    if img: s.quad(0, -.018, z + h / 2, w, h, kit.sky(glow * 1.5, image=img))
    for i in range(cols + 1): s.box(-w / 2 + i * w / cols, -.03, z, .05, .05, h, f, 0)
    for j in range(rows + 1): s.box(0, -.03, z + j * h / rows - .025, w + .05, .05, .05, f, 0)
    if blind: s.box(0, -.07, z + h * (1 - blind), w, .01, h * blind, felt((.62, .61, .58)), 0)
    light(s, 0, -.15, z + h / 2, 30 * glow * w * h, w, h, aim=(0, -1, -.2))


def curtain(s, w, h, c, z=0, y=-.1):
    m = felt(c); n = max(3, int(w / .1))
    for i in range(n): s.cyl(-w / 2 + (i + .5) * w / n, y + .02 * (i % 2), z, w / n * .62, h, m, n=8)


def shutters(s, w=.9, h=1.5, z=.8, m=None, glow=.45, arch=True):
    """Shophouse window or French door: louvred lower leaves, glazed upper panes and a fanlight."""
    m = m or mat((.74, .73, .7), .5)
    s.box(0, -.01, z, w, .01, h, kit.sky(glow * 2.4, (.92, .95, 1)), 0)
    for e in (-1, 0, 1): s.box(e * w / 2, -.03, z, .06, .05, h, m, 0)
    for t in (0, .45, .72, 1): s.box(0, -.03, z + t * h - .025, w, .05, .05, m, 0)
    for e in (-.25, .25): s.box(e * w, -.03, z + .45 * h, .025, .04, .55 * h, m, 0)
    for i in range(int(.45 * h / .06)): s.box(0, -.035, z + .03 + i * .06, w - .04, .03, .035, m, 0)
    if arch:
        r = w / 2; top = z + h
        v = [(0, -.012, top)] + [(r * math.cos(a), -.012, top + r * .6 * math.sin(a)) for a in np.linspace(0, math.pi, 13)]
        s.add(kit.sky(glow * 2.4, (.92, .95, 1)), v, [(0, i, i + 1) for i in range(1, 13)])
        for p, q in zip(v[1:], v[2:]): s.rod((p[0], -.03, p[2]), (q[0], -.03, q[2]), .03, m, 6)
        for a in (.8, 1.57, 2.36): s.rod((0, -.03, top), (r * math.cos(a), -.03, top + r * .6 * math.sin(a)), .015, m, 6)
    light(s, 0, -.2, z + h / 2, 35 * glow * w * h, w, h, aim=(0, -1, -.2))


def arch(s, w, h, m, inner):
    """Arched niche in front of the wall plane."""
    r = w / 2; top = h - r
    s.box(0, -.01, 0, w, .01, top, inner, 0)
    v = [(0, -.016, top)] + [(r * math.cos(a), -.016, top + r * math.sin(a)) for a in np.linspace(0, math.pi, 17)]
    s.add(inner, v, [(0, i, i + 1) for i in range(1, 17)])
    for p, q in zip(v[1:], v[2:]): s.rod((p[0], -.05, p[2]), (q[0], -.05, q[2]), .09, m, 8)
    for e in (-1, 1): s.box(e * r, -.05, 0, .18, .12, top, m)


def clad(s, w, h, m, pw=1.2, ph=None, gap=.008): X.panels(s, w, h, m, pw, ph, gap)


def sides(s, m, pw=1.2, ph=None, h=None, gap=.008):
    with L_(s, s.D / 2): clad(s, s.D, h or s.H, m, pw, ph, gap)
    with R_(s, s.D / 2): clad(s, s.D, h or s.H, m, pw, ph, gap)


def mat_floor(s, x, y, w, d, img, rot=0):
    with s.at(x, y, .012, rot=rot, tilt=-90): s.quad(0, 0, 0, w, d, picture(img, .95))


# ---- seating ----
def task(s, c=(.04, .04, .045), high=False):
    with s.at(s.u(-.05, .05), s.u(-.04, .08), rot=s.u(-10, 10)):
        X.office_chair(s, c)
        if high:
            with s.at(0, .24, .52, tilt=-10): s.box(0, 0, .56, .3, .06, .16, CLOTH(c), .03)


def seat(s, c=(.3, .28, .25), leg=None, arms=False, back=.38, skin=None):
    """Upholstered dining or side chair."""
    m = skin or CLOTH(c); leg = leg or OAK()
    with s.at(0, 0, rot=s.u(-6, 6)):
        s.box(0, 0, .4, .48, .46, .08, m, .035)
        for e in (-1, 1):
            for q in (-1, 1): s.rod((e * .22, q * .22, 0), (e * .18, q * .18, .42), .014, leg)
            if arms: s.box(e * .25, .02, .44, .05, .4, .2, m, .02)
        with s.at(0, .22, .46, tilt=-10):
            for i in range(-2, 3):
                with s.at(i * .095, -.014 * i * i, 0, rot=-i * 9): s.box(0, 0, 0, .11, .06, back - .02 * abs(i), m, .025)


def tub(s, c=(.5, .46, .4), outer=None):
    """Rounded lounge chair."""
    m = CLOTH(c); o = leather(outer) if outer else m
    s.cyl(0, 0, 0, .25, .03, BLACK()); s.cyl(0, 0, .03, .04, .15, BLACK())
    s.cyl(0, 0, .18, .4, .14, o, n=24); s.lathe(0, -.03, .3, [(.36, 0), (.37, .08), (.33, .13)], m, 24)
    for i in range(13):
        a = math.radians(-20 + i * 220 / 12); hh = .3 + .22 * max(0, math.sin(a))
        with s.at(.38 * math.cos(a), .38 * math.sin(a), .25, rot=math.degrees(a) + 90):
            s.box(0, .02, 0, .17, .06, hh, o, .025); s.box(0, -.04, 0, .16, .08, hh, m, .035)


def couch(s, w=2., c=(.4, .38, .35), low=False):
    if not low: X.sofa(s, w, c); return
    m = CLOTH(c)
    s.box(0, 0, .05, w, .95, .36, m, .1); s.box(0, .36, .3, w, .25, .42, m, .1)
    for e in (-1, 1): s.box(e * (w / 2 - .12), 0, .05, .25, .95, .52, m, .1)
    with s.at(-w / 4, .15, .55, tilt=-15): s.blob(0, 0, 0, .22, .08, .18, CLOTH((.7, .68, .64)))


def bench(s, w, c, back=True, base=None, h=.45):
    m = CLOTH(c) if isinstance(c, tuple) else c
    s.box(0, 0, 0, w, .55, h - .12, base or WALNUT()); s.box(0, -.02, h - .12, w, .55, .12, m, .04)
    if back:
        n = max(1, round(w / .7))
        for i in range(n): s.box(-w / 2 + (i + .5) * w / n, .22, h - .02, w / n - .01, .14, .5, m, .05)


def perch(s, c=(.2, .15, .1), h=.72, leg=None):
    leg = leg or BLACK(); m = leather(c) if isinstance(c, tuple) else c
    s.cyl(0, 0, h - .05, .18, .06, m)
    for i in range(4):
        a = i * 1.5708 + .78; s.rod((.22 * math.cos(a), .22 * math.sin(a), 0), (.12 * math.cos(a), .12 * math.sin(a), h - .04), .014, leg)
    s.lathe(0, 0, h * .38, [(.18, 0), (.18, .015)], leg, 16, cap=False)


def around(s, n, r, fn, a0=0):
    for i in range(n):
        with s.at(0, 0, rot=a0 + i * 360 / n):
            with s.at(0, -r, rot=180): fn()


# ---- tables and joinery ----
def slab(s, w, d, top, base=None, h=.75, t=.04):
    """Meeting table on two solid pedestals."""
    s.box(0, 0, h - t, w, d, t, top, .012)
    long_y = d > w
    for e in (-1, 1):
        if long_y: s.box(0, e * d * .3, 0, w * .45, .12, h - t, base or BLACK())
        else: s.box(e * w * .3, 0, 0, .12, d * .45, h - t, base or BLACK())


def drum(s, r, h, top, base=None):
    s.cyl(0, 0, h - .03, r, .03, top, n=32); s.cyl(0, 0, 0, r * .45, h - .03, base or top, r * .35, 24)


def bistro(s, r=.35, h=.75, top=None, leg=None):
    leg = leg or BLACK()
    s.cyl(0, 0, h - .03, r, .03, top or OAK(), n=28); s.cyl(0, 0, 0, .03, h - .03, leg); s.cyl(0, 0, 0, r * .6, .02, leg, r * .55)


def four(s, w=1.2, d=.8, h=.75, top=None, leg=None): X.table(s, w, d, h, top, leg)


def clothed(s, w, d, c=(.8, .8, .78), drop=.3, round_=False):
    m = mat(c, .9, tex='fabric', con=.2)
    if round_:
        s.cyl(0, 0, 0, .05, .7, BLACK()); s.lathe(0, 0, .76 - drop, [(w / 2 + .05, 0), (w / 2 + .01, drop - .02), (w / 2 - .01, drop)], m, 40)
    else:
        four(s, w, d, .74, m); s.box(0, 0, .76 - drop, w + .03, d + .03, drop, m, .012); X.drape(s, 0, 0, .765, w + .02, d + .02, drop, m, s.u(0, 9))


def credenza(s, w=1.6, h=.75, d=.45, m=None): F.cabinet(s, w, h, d, m)


def desk_(s, w=1.5, d=.75, top=None, ch=(.04, .04, .045), n=None, on=True): F.desk(s, w, d, top, on, ch, n)


def pod(s, n, top, scr=(.4, .4, .4), w=1.5, ch=(.04, .04, .045), edge=None):
    """Back-to-back workstations running along x."""
    for i in range(n):
        x = (i - (n - 1) / 2) * w
        with s.at(x, -.39): desk_(s, w - .02, .75, top, ch)
        with s.at(x, .39, rot=180): desk_(s, w - .02, .75, top, ch)
        if edge: s.box(x, 0, .715, w - .02, 1.55, .012, edge, 0)
    if scr: s.box(0, 0, .75, n * w - .05, .03, .38, felt(scr), .01)


def bar(s, w, d=.7, h=1.05, front=None, top=None, glow=False): X.counter(s, w, d, h, front, top, glow)


def greenery(s, w, h=.8, m=None, d=.4):
    """Planter trough."""
    s.box(0, 0, 0, w, d, h, m or WHITE())
    for x in steps(-w / 2, w / 2, .3): s.prop('calathea_orbifolia_01', x, s.u(-.04, .04), h - .05, s.u(0, 360), h=s.u(.3, .45))


def tree(s, x, y, h=1.8, pot=(.6, .6, .58)):
    r = .15 * h
    s.lathe(x, y, 0, [(r * .8, 0), (r, .28 * h), (r * .95, .28 * h)], mat(pot, .6))
    s.cyl(x, y, .28 * h - .01, r * .93, .005, mat((.06, .04, .03), .95))
    s.prop('pachira_aquatica_01', x, y, .26 * h, s.u(0, 360), h=h * .82); s.prop('calathea_orbifolia_01', x, y, .26 * h, s.u(0, 360), h=.3 * h)


def flowers(s, x, y, z, c=(.6, .25, .3), k=1.):
    s.lathe(x, y, z, [(.05 * k, 0), (.08 * k, .1 * k), (.05 * k, .22 * k)], WHITE(), 14)
    s.blob(x, y, z + .3 * k, .16 * k, .16 * k, .11 * k, mat((.08, .16, .06), .7, tex='leaves'))
    for i in range(9):
        a = i * 2.4; rr = .13 * k * (i / 9) ** .5
        s.ball(x + rr * math.cos(a), y + rr * math.sin(a), z + (.4 - .5 * rr / k) * k, .04 * k, mat(c, .7))


def lamp(s, x, y, z, k=1., r=.15):
    s.cyl(x, y, z, .05, .25, BRASS(), .03); s.cyl(x, y, z + .24, r, .22, emit(3.5 * k, (1, .88, .7)), r * .8)
    light(s, x, y, z + .55, 25 * k, .2, col=(1, .9, .78)); light(s, x, y, z + .22, 10 * k, .2)


def place(s, x, y, z=.76, nap=None):
    X.setting(s, x, y, z)
    if nap: s.box(x, y, z + .02, .1, .14, .02, CLOTH(nap), .008)


def cupset(s, x, y, z=.75):
    s.cyl(x, y, z, .07, .01, WHITE(), n=14); s.cyl(x, y, z + .01, .032, .07, WHITE(), .042, 14); s.cyl(x, y, z + .078, .036, .004, mat((.2, .1, .05)), n=12)


def espresso(s, x, y, z):
    s.box(x, y, z, .75, .5, .45, STEEL(), .03); s.box(x, y - .26, z + .15, .65, .02, .1, BLACK())
    for i in (-.2, .2): s.box(x + i, y - .3, z + .17, .08, .1, .06, CHROME()); s.rod((x + i, y - .35, z + .19), (x + i, y - .48, z + .17), .015, BLACK())
    for i in range(6): s.cyl(x - .3 + i * .12, y, z + .45, .04, .08, WHITE(), n=12)
    s.box(x + .6, y, z, .18, .25, .35, BLACK(), .02); s.cyl(x + .6, y, z + .35, .05, .18, mat((.2, .12, .07), .3), .1)


def vitrine(s, x, y, z, w=1., d=.5, h=.45, cakes=True):
    s.box(x, y, z, w, d, h, glass(), 0); s.box(x, y, z + h / 2, w - .04, d - .04, .01, glass(), 0); s.box(x, y, z + h - .02, w - .1, .03, .01, LAMP(10), 0)
    for i, xx in enumerate(steps(x - w / 2, x + w / 2, .25)):
        s.prop('croissant', xx, y - .08, z + .01, s.u(0, 360))
        s.prop('carrot_cake' if i % 2 else 'strawberry_chocolate_cake', xx, y + .05, z + h / 2 + .01)


def till(s, x, y, z):
    with s.at(x, y, z, rot=160): s.box(0, 0, 0, .04, .04, .15, BLACK()); s.box(0, 0, .15, .32, .02, .22, BLACK())


def rows(s, w, h, n, m, fill, d=.3, back=None, lit=False, z0=0):
    """Open shelving against the wall plane; fill(x0, x1, y, z, gap) stocks each shelf."""
    if back: s.box(0, -.01, z0, w, .02, h, back, 0)
    for i in range(n):
        z = z0 + i * h / n; s.box(0, -d / 2 - .02, z, w, d, .03, m)
        if lit: s.box(0, -d + .03, z + h / n - .015, w - .1, .02, .01, LAMP(10), 0)
        fill(-w / 2 + .05, w / 2 - .05, -d / 2 - .02, z + .03, h / n - .07)
    s.box(0, -d / 2 - .02, z0 + h, w, d, .03, m)
    if lit: light(s, 0, -d - .4, z0 + h, 18 * w, w, .2, aim=(0, .5, -1))


def run(s, x0, x1, y, z, g, pal, kind='box', w=.1, h=None, mix=.2):
    """A stocked row of one kind of merchandise."""
    x = x0; c = s.pick(pal); hh = min(g, h or s.u(.15, .28)); pk = s.rng.randrange(16)
    while x < x1 - w:
        if s.chance(mix): c = s.pick(pal); pk = s.rng.randrange(16)
        m = mat(c, .45); cx = x + w / 2
        if kind == 'box': s.box(cx, y, z, w - .012, .14, hh, m, .004); s.box(cx, y - .071, z + hh * .45, w * .6, .003, hh * .25, WHITE(), 0)
        elif kind == 'pack': s.box(cx, y, z, w - .012, .1, hh, m, .004); s.quad(cx, -.0 + y - .0515, z + hh / 2, w - .016, hh - .004, picture(f'pack{pk}'))
        elif kind == 'card': s.box(cx, y, z, w - .02, .02, hh, m, 0); s.box(cx, y - .012, z + hh * .2, w * .55, .01, hh * .55, BLACK() if s.chance(.5) else WHITE(), 0)
        elif kind == 'tin': s.cyl(cx, y, z, w * .45, hh, mat(c, .35, .3), n=12); s.cyl(cx, y, z + hh * .3, w * .46, hh * .35, mat((.75, .7, .6), .6), n=12)
        elif kind == 'bottle':
            s.lathe(cx, y, z, [(w * .38, 0), (w * .4, hh * .6), (w * .14, hh * .8), (w * .14, hh)], mat(c, .25), 10); s.cyl(cx, y, z + hh * .2, w * .41, hh * .28, WHITE(), n=10)
        elif kind == 'fold':
            for j in range(s.rng.randrange(2, 6)): s.box(cx, y, z + j * .045, w - .05, .24, .043, CLOTH(c), .02)
        elif kind == 'bag':
            lm = CLOTH(c); s.box(cx, y, z, w - .05, .13, hh * .7, lm, .04)
            pts = [(cx + .07 * math.cos(a), y, z + hh * .68 + .08 * math.sin(a)) for a in np.linspace(0, math.pi, 7)]
            for p, q in zip(pts, pts[1:]): s.rod(p, q, .008, lm, 6)
        elif kind == 'cup': s.cyl(cx, y, z, w * .35, hh, mat(c, .3), w * .45, 12)
        elif kind == 'shoe':
            for e in (-.05, .05): s.box(cx + e, y, z, .08, .24, .07, leather(c), .03)
        x += w


def rail(s, w, pal, h=1.6, gap=.09, f=None, L=(.7, 1.1)):
    f = f or CHROME()
    s.rod((-w / 2, 0, h), (w / 2, 0, h), .012, f)
    for e in (-1, 1): s.rod((e * w / 2, 0, 0), (e * w / 2, 0, h), .014, f); s.box(e * w / 2, 0, 0, .04, .45, .03, f)
    n = int(w / gap); c = s.pick(pal); l = s.u(*L)
    for i in range(n):
        if i % 4 == 0: c = s.pick(pal); l = s.u(*L)
        X.garment(s, -w / 2 + .08 + i * (w - .16) / max(1, n - 1), 0, h - .03, c, l)


def gate(s, n, x, y, pitch=.95, body=None):
    """Row of speed gates."""
    body = body or STEEL()
    for i in range(n):
        gx = x + (i - (n - 1) / 2) * pitch
        s.box(gx, y, 0, .16, 1.4, 1., body, .03); s.box(gx, y, 1., .14, 1.3, .02, BLACK(), 0)
        s.box(gx, y - .55, 1.02, .08, .1, .01, emit(4, (.3, 1, .5)), 0)
        if i < n - 1: s.box(gx + pitch / 2, y, .3, pitch - .18, .015, .9, glass(), 0)


def lift(s, f=None, d=None):
    s.box(0, -.03, 0, 1.5, .06, 2.6, f or STEEL()); s.box(0, -.05, 0, 1.15, .06, 2.4, d or STEEL())
    s.box(0, -.085, 0, .012, .01, 2.4, BLACK(), 0); s.box(0, -.07, 2.75, .3, .02, .07, LAMP(6), 0); s.box(.95, -.03, 1.05, .1, .03, .25, STEEL(), 0)


def totem(s, x, y, rot=0, img='directory'):
    with s.at(x, y, rot=rot): s.box(0, 0, 0, .6, .1, 1.8, BLACK(), .01); s.quad(0, -.052, 1.15, .52, 1.05, emit(1.2, image=img))


def exit_(s, x, y, z=None):
    z = s.H - .35 if z is None else z
    with s.at(x, y): X.exit_sign(s, 0, z)
    if z < s.H - .2: s.rod((x, y, z + .08), (x, y, s.H), .006, BLACK(), 6)


def bed_(s, w=1.8, c=(.8, .8, .78), acc=(.4, .36, .3), runner=True, head=1.2, headm=None):
    L = 2.1; hm = headm or CLOTH(acc)
    s.box(0, 0, .08, w, L, .25, hm, .04); s.box(0, 0, .3, w - .06, L - .06, .25, CLOTH(c), .07)
    X.drape(s, 0, -.2, .57, w - .06, L - .46, .26, CLOTH(c), s.u(0, 9))
    if runner: X.drape(s, 0, -.62, .595, w - .02, .5, .29, CLOTH(acc) if isinstance(runner, bool) else runner, 3, False)
    s.box(0, L / 2 + .02, 0, w + .2, .1, head, hm, .04)
    for e in ((-1, 1) if w > 1.3 else (0,)):
        pw = (w / 2 if e else w) - .12
        for j, (dy, hh) in enumerate(((.85, .42), (.7, .34))):
            with s.at(e * w / 4, dy, .55, tilt=-18 - j * 8): s.box(0, 0, 0, pw - j * .1, .15, hh, CLOTH(c), .07)


def bedside(s, x, y, m=None, k=1.):
    s.box(x, y, 0, .45, .4, .55, m or WALNUT()); lamp(s, x, y, .55, k)


def fan_(s, x, y, drop=.3, m=None):
    z = s.H - drop - .45; m = m or WHITE()
    s.rod((x, y, z), (x, y, s.H), .015, m); s.cyl(x, y, z - .05, .12, .1, m)
    a0 = s.u(0, 2)
    for i in range(3):
        with s.at(x, y, z - .02, rot=math.degrees(a0) + i * 120): s.box(.42, 0, 0, .6, .13, .012, m, 0)
