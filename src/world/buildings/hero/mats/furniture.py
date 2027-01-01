"""Furniture and fittings. Each piece sits at the origin of the current frame with its front toward -y."""
import math
from kit import mat, emit, picture, glass

BLACK = lambda: mat((.03, .03, .032), .45)
WHITE = lambda: mat((.75, .75, .73), .4)
CHROME = lambda: mat((.8, .8, .8), .15, 1)
STEEL = lambda: mat((.6, .6, .6), .35, 1, 'metal')
BRASS = lambda: mat((.75, .55, .3), .3, 1)
OAK = lambda: mat((.45, .3, .17), .45, tex='oak')
WALNUT = lambda: mat((.16, .09, .05), .4, tex='walnut')
MARBLE = lambda: mat((.72, .71, .69), .15, tex='marble', con=.8)
CLOTH = lambda c: mat(c, .9, tex='fabric', con=.5)
LAMP = lambda k=30: emit(k, (1, .97, .93))


def shell(s, wall, floor, ceil, x0=0, x1=None, back=None, front=True, extra=0):
    x1 = s.W if x1 is None else x1
    D, H = s.D + extra, s.H
    s.span(x0 - .2, -1, -.2, x1 + .2, D + .2, 0, floor, 0)
    s.span(x0 - .2, -1, H, x1 + .2, D + .2, H + .2, ceil, 0)
    s.span(x0 - .2, D, 0, x1 + .2, D + .2, H, back or wall, 0)
    s.span(x0 - .2, -1, 0, x0, D, H, wall, 0); s.span(x1, -1, 0, x1 + .2, D, H, wall, 0)
    if front: s.span(x0, -1.2, 0, x1, -1, H, mat((.3, .3, .3), .8), 0)
    sk = mat((.12, .12, .12), .5)
    s.span(x0, D - .012, 0, x1, D, .08, sk, 0); s.span(x0, 0, 0, x0 + .012, D, .08, sk, 0); s.span(x1 - .012, 0, 0, x1, D, .08, sk, 0)


def fill(s, k=1.):
    """Soft light entering through the glazing."""
    s.light(s.W / 2, -.8, s.H * .55, 4 * k * s.W * s.H, s.W * .9, s.H * .8, aim=(0, 1, -.15))


def panel(s, x, y, sx=.6, sy=.6, k=1., z=None):
    z = s.H if z is None else z
    s.box(x, y, z - .008, sx + .04, sy + .04, .008, WHITE(), 0); s.box(x, y, z - .012, sx, sy, .012, LAMP(25 * k), 0)
    s.light(x, y, z - .03, 70 * k * max(.6, sx * sy / .36) ** .6, sx, sy)


def down(s, x, y, k=1., z=None, spot=70):
    z = s.H if z is None else z
    s.cyl(x, y, z - .01, .06, .01, LAMP(60 * k))
    s.light(x, y, z - .04, 90 * k, .05, spot=spot)


def pendant(s, x, y, z, kind=0, k=1., shade=None):
    s.rod((x, y, z + .1), (x, y, s.H), .005, BLACK())
    if kind == 0: s.ball(x, y, z, .13, LAMP(14 * k))
    elif kind == 1:
        s.lathe(x, y, z - .08, [(.2, 0), (.17, .1), (.06, .2), (.02, .22)], shade or BLACK(), cap=False)
        s.ball(x, y, z - .02, .06, LAMP(40 * k))
    elif kind == 2:
        s.lathe(x, y, z - .12, [(.22, 0), (.2, .24)], emit(5 * k, (1, .9, .75)), cap=False)
    else: s.cyl(x, y, z - .2, .035, .4, BRASS()); s.cyl(x, y, z - .21, .03, .01, LAMP(60 * k))
    s.light(x, y, z - .24, 45 * k, .15)


def office_chair(s, c=(.04, .04, .045)):
    m = CLOTH(c); f = BLACK()
    for i in range(5):
        a = i * 1.2566; s.rod((0, 0, .1), (.3 * math.cos(a), .3 * math.sin(a), .06), .018, f); s.ball(.3 * math.cos(a), .3 * math.sin(a), .03, .03, f)
    s.cyl(0, 0, .1, .025, .32, CHROME())
    s.box(0, 0, .42, .5, .48, .08, m, .035)
    with s.at(0, .24, .5, tilt=-10):
        s.box(0, 0, 0, .46, .06, .55, m, .028); s.box(0, .04, -.05, .06, .03, .3, f)
    for e in (-1, 1):
        s.box(e * .27, .02, .45, .03, .05, .2, f); s.box(e * .27, 0, .65, .06, .26, .03, f, .012)


def monitor(s, x, y, z, on=True):
    s.box(x, y, z, .22, .16, .012, BLACK()); s.box(x, y + .03, z, .05, .02, .2, BLACK())
    s.box(x, y, z + .12, .6, .025, .36, BLACK(), .005)
    if on: s.quad(x, y - .014, z + .3, .57, .33, emit(2.2, image=f'screen{s.rng.randrange(6)}'))


def clutter(s, w, d, z):
    if s.chance(.7): s.box(s.u(-w / 3, w / 3), s.u(-d / 3, 0), z, .21, .3, .01, WHITE(), 0)
    if s.chance(.6): s.cyl(s.u(-w / 2.4, w / 2.4), -.1, z, .04, .1, mat(s.pick([(.7, .7, .7), (.5, .1, .08), (.1, .2, .4)]), .3))
    if s.chance(.3): s.prop('potted_plant_04', w / 2 - .12, d / 2 - .12, z)
    if s.chance(.3): s.prop('stationery_supplies', -w / 2 + .25, d / 2 - .1, z)
    if s.chance(.35): files(s, -w / 2 + .1, d / 2 - .16, z, s.rng.randrange(2, 5))
    if s.chance(.3):
        for i in range(s.rng.randrange(2, 6)): s.box(w / 2 - .2, -.15, z + i * .03, .24, .3, .028, mat(s.pick([(.7, .7, .7), (.2, .3, .5), (.6, .5, .3)])), 0)
    if s.chance(.25): s.box(.35, -.15, z, .08, .1, .03, BLACK(), 0)


def desk(s, w=1.5, d=.75, top=None, on=True, chair=(.04, .04, .045), screens=None):
    """The sitter is on the -y side."""
    top = top or WHITE(); f = mat((.2, .2, .21), .4, .5)
    s.box(0, 0, .72, w, d, .03, top)
    for e in (-1, 1):
        for q in (-1, 1): s.box(e * (w / 2 - .06), q * (d / 2 - .06), 0, .04, .04, .72, f)
        s.box(e * (w / 2 - .06), 0, .68, .04, d - .1, .04, f)
    s.box(0, d / 2 - .08, .4, w - .14, .015, .32, f, 0)
    if s.chance(.6): s.box(w / 2 - .32, 0, 0, .4, .55, .6, mat((.5, .5, .5), .5))
    n = screens or (2 if s.chance(.45) else 1)
    for i in range(n): monitor(s, (i - (n - 1) / 2) * .62, d / 2 - .18, .75, on and s.chance(.85))
    s.box(0, -.12, .75, .42, .14, .015, BLACK(), 0)
    clutter(s, w, d, .75)
    if chair:
        with s.at(s.u(-.15, .15), -d / 2 - s.u(.2, .4), rot=180 + s.u(-25, 25)):
            office_chair(s, chair)
            if s.chance(.15): s.box(0, .3, .55, .48, .1, .55, CLOTH(s.pick([(.3, .25, .2), (.1, .12, .2), (.5, .5, .5)])), .04)


def books(s, x0, x1, y, z, h=.3):
    x = x0
    pal = [(.5, .45, .38), (.12, .16, .24), (.35, .12, .1), (.7, .68, .62), (.18, .25, .2), (.08, .08, .08), (.5, .4, .25), (.6, .6, .6)]
    while x < x1 - .05:
        if s.chance(.1): x += s.u(.08, .25); continue
        c = s.pick(pal); hh = h * s.u(.75, 1)
        for _ in range(s.rng.randrange(1, 6)):
            t = s.u(.025, .05)
            if x > x1 - .05: break
            s.box(x + t / 2, y, z, t - .003, .2, hh, mat(c, .6), 0); x += t


def shelf(s, w=1.2, h=2., d=.35, m=None, fill_='books', rows=5, lit=False):
    m = m or OAK()
    for e in (-1, 1): s.box(e * w / 2, 0, 0, .03, d, h, m)
    s.box(0, d / 2, 0, w, .015, h, m, 0)
    for i in range(rows + 1):
        z = .05 + i * (h - .08) / rows
        s.box(0, 0, z, w, d, .03, m)
        if i == rows: break
        g = (h - .08) / rows - .06
        if lit: s.box(0, -d / 2 + .05, z + g + .02, w - .1, .02, .01, LAMP(12), 0)
        if fill_ == 'books': books(s, -w / 2 + .04, w / 2 - .04, .02, z + .03, min(g, .3))
        elif fill_ == 'goods': goods(s, -w / 2 + .05, w / 2 - .05, 0, z + .03, g)
        elif fill_ == 'wine':
            for j in range(int(w / .7)): s.prop('wine_bottles_01', -w / 2 + .36 + j * .7, 0, z + .03, h=min(.3, g))
        elif fill_ == 'deco':
            for j in range(int(w / .4)):
                xx = -w / 2 + .22 + j * .4
                if s.chance(.5): s.prop(s.pick(['ceramic_vase_01', 'ceramic_vase_02', 'ceramic_vase_03', 'ceramic_vase_04']), xx, 0, z + .03, h=min(g * .8, .3))
                else: books(s, xx - .15, xx + .15, .02, z + .03, min(g, .28))
    if lit: s.light(0, -d / 2 - .3, h, 40, w, .2, aim=(0, .5, -1))


def m_c(c): return tuple(round(v * 20) / 20 for v in c)


def goods(s, x0, x1, y, z, g):
    pal = getattr(s, 'pal', None) or [(.5, .18, .12), (.15, .25, .42), (.65, .55, .4), (.2, .35, .28), (.75, .74, .7), (.55, .38, .4), (.1, .1, .1), (.65, .5, .2)]
    base = s.pick(pal); kind = s.rng.randrange(4); x = x0; hh = min(g, s.u(.16, .3))
    while x < x1 - .12:
        if s.chance(.15): base = s.pick(pal)
        c = tuple(min(1, v * s.u(.8, 1.15)) for v in base) if s.chance(.8) else (.7, .7, .7)
        m = mat(tuple(round(v * 20) / 20 for v in c), .5)
        if kind == 0:
            w = .12; s.box(x + w / 2, y, z, w - .015, .14, hh, m, .004); s.box(x + w / 2, y - .071, z + hh * .4, w * .6, .003, hh * .3, WHITE(), 0); x += w
        elif kind == 3:
            if x > x1 - .3: break
            s.blob(x + .14, y, z + .11, .13, .07, .11, mat(m_c(c), .45, tex='leather')); s.rod((x + .07, y, z + .18), (x + .14, y, z + .3), .01, BLACK()); s.rod((x + .21, y, z + .18), (x + .14, y, z + .3), .01, BLACK()); x += .32
        elif kind == 1:
            if x > x1 - .3: break
            for j in range(s.rng.randrange(2, 6)): s.box(x + .15, y, z + j * .045, .28, .24, .042, CLOTH(m_c(c)), .02)
            x += .34
        else:
            s.lathe(x + .05, y, z, [(.035, 0), (.04, .14), (.015, .2), (.015, .25)], m, 10); x += .1


def cabinet(s, w=1.6, h=.8, d=.45, m=None):
    m = m or WHITE()
    s.box(0, 0, .06, w, d, h - .06, m); s.box(0, .02, 0, w - .05, d - .05, .06, BLACK(), 0)
    n = max(1, round(w / .5))
    for i in range(1, n): s.box(-w / 2 + i * w / n, -d / 2, .07, .006, .004, h - .08, BLACK(), 0)
    for i in range(n): s.box(-w / 2 + (i + .8) * w / n, -d / 2 - .01, h - .2, .015, .02, .1, STEEL(), 0)


def door(s, m=None):
    m = m or OAK()
    s.box(0, -.02, 0, 1.02, .04, 2.16, mat((.15, .15, .15), .5)); s.box(0, -.03, 0, .92, .04, 2.1, m)
    s.box(.36, -.07, 1.02, .14, .03, .02, CHROME())


def art(s, w=1.2, h=.8, z=1.5):
    s.box(0, -.02, z - h / 2 - .025, w + .05, .04, h + .05, s.pick([BLACK(), OAK()]))
    s.quad(0, -.042, z, w, h, picture(f'art{s.rng.randrange(6)}'))


def tv(s, w=1.6, z=1.5, on=True):
    h = w * .5625
    s.box(0, -.03, z - h / 2, w, .05, h, BLACK())
    s.quad(0, -.057, z, w - .03, h - .03, emit(1.8, image=f'screen{s.rng.randrange(6)}') if on else mat((.01, .01, .01), .1))


def board(s, w=1.8, z=1.5):
    s.box(0, -.01, z - .55, w, .02, 1.1, mat((.85, .85, .85), .15))
    for i in range(6): s.box(s.u(-w / 2.5, w / 3), -.022, z + s.u(-.4, .4), s.u(.15, .5), .003, .015, mat(s.pick([(.1, .2, .6), (.6, .1, .1), (.1, .1, .1)])), 0)


def plant(s, x, y, h=1.6):
    if h > 1.3:
        r = .16 * h
        s.lathe(x, y, 0, [(r * .8, 0), (r, .3 * h), (r * .95, .3 * h)], mat(s.pick([(.6, .6, .58), (.08, .08, .08), (.4, .35, .3)]), .6))
        s.prop('pachira_aquatica_01', x, y, .28 * h, s.u(0, 360), h=h * .8)
        s.prop('calathea_orbifolia_01', x, y, .28 * h, s.u(0, 360), h=.3 * h)
    else: s.prop(s.pick(['potted_plant_01', 'potted_plant_02']), x, y, 0, s.u(0, 360), h=h)


def sofa(s, w=2., c=(.3, .28, .25), m=None):
    m = m or CLOTH(c)
    s.box(0, 0, .1, w, .9, .2, m, .04)
    n = max(1, round((w - .3) / .7)); cw = (w - .36) / n
    for i in range(n):
        x = -w / 2 + .18 + (i + .5) * cw
        s.box(x, -.08, .28, cw - .01, .7, .16, m, .06); s.box(x, .3, .4, cw - .01, .22, .45, m, .08)
    if w > 1.4:
        for e in (-1, 1):
            with s.at(e * (w / 2 - .45), .12, .62, tilt=-15, roll=e * 10): s.blob(0, 0, 0, .2, .08, .2, CLOTH((.6, .55, .45) if sum(c) < 1 else (.25, .2, .18)))
    for e in (-1, 1):
        s.box(e * (w / 2 - .09), 0, .1, .18, .9, .52, m, .06)
        for q in (-1, 1): s.cyl(e * (w / 2 - .1), q * .35, 0, .02, .1, BLACK())


def table(s, w=1.2, d=.8, h=.75, top=None, leg=None):
    top = top or OAK(); leg = leg or BLACK()
    s.box(0, 0, h - .035, w, d, .035, top, .01)
    for e in (-1, 1):
        for q in (-1, 1): s.cyl(e * (w / 2 - .08), q * (d / 2 - .08), 0, .02, h - .03, leg, .025)


def rtable(s, r=.45, h=.75, top=None, leg=None):
    leg = leg or BLACK()
    s.cyl(0, 0, h - .03, r, .03, top or OAK(), n=32); s.cyl(0, 0, 0, .03, h - .03, leg); s.cyl(0, 0, 0, r * .55, .02, leg, r * .5)


def chair(s, m=None, seat=None):
    m = m or OAK(); seat = seat or m
    s.box(0, 0, .43, .44, .44, .05, seat, .02)
    for e in (-1, 1):
        s.rod((e * .2, -.2, 0), (e * .18, -.18, .44), .016, m); s.rod((e * .2, .22, 0), (e * .18, .22, .85), .016, m)
    s.box(0, .22, .64, .42, .03, .2, seat, .012)


def stool(s, m=None):
    m = m or BLACK()
    s.cyl(0, 0, .72, .18, .05, OAK()); s.cyl(0, 0, 0, .025, .72, m); s.cyl(0, 0, 0, .2, .02, m); s.cyl(0, 0, .28, .15, .015, m)


def setting(s, x, y, z=.75):
    s.cyl(x, y, z, .12, .012, WHITE())
    s.lathe(x + .16, y + .1, z, [(.03, 0), (.035, .12)], mat((.7, .75, .75), .05, .6), 10)


def counter(s, w, d=.7, h=1.05, front=None, top=None, glow=True):
    s.box(0, 0, .08, w, d, h - .12, front or WALNUT()); s.box(0, 0, h - .04, w + .04, d + .06, .04, top or MARBLE())
    s.box(0, .04, 0, w - .04, d - .08, .08, BLACK(), 0)
    if glow: s.box(0, -d / 2 + .03, .06, w - .1, .02, .015, LAMP(15), 0)


def slats(s, w, h, m=None, step=.08):
    m = m or OAK()
    s.box(0, -.01, 0, w, .02, h, BLACK(), 0)
    for i in range(int(w / step)): s.box(-w / 2 + (i + .5) * step, -.04, 0, step * .55, .04, h, m, 0)


def glazing(s, w, h):
    """Framed glass partition with a manifestation band."""
    f = BLACK()
    s.box(0, -.02, 0, w, .01, h, glass(), 0); s.box(0, -.03, 1.0, w, .012, .12, mat((.7, .7, .7), .6), 0)
    n = max(1, round(w / 1.2))
    for i in range(n + 1): s.box(-w / 2 + i * w / n, -.03, 0, .04, .05, h, f, 0)
    s.box(0, -.03, h - .04, w, .05, .04, f, 0); s.box(0, -.03, 0, w, .05, .05, f, 0)


def bed(s, w=1.8, c=(.8, .8, .78), acc=(.3, .25, .2)):
    """Head at +y."""
    L = 2.1
    s.box(0, 0, .08, w, L, .25, CLOTH(acc), .03); s.box(0, 0, .3, w - .04, L - .04, .25, CLOTH(c), .06)
    s.box(0, -.6, .32, w + .02, .5, .25, CLOTH(acc), .05)
    s.box(0, L / 2, 0, w + .3, .1, 1.25, CLOTH(acc), .04)
    for e in (-1, 1):
        with s.at(e * w / 4, .8, .55, tilt=-20): s.box(0, 0, 0, w / 2 - .12, .16, .4, CLOTH(c), .07)


def rug(s, w, d, c=(.35, .32, .28)):
    s.box(0, 0, 0, w, d, .012, mat(c, .95, tex='carpet2'), 0)


def vent(s, x, y, z=None):
    """Ceiling air diffuser."""
    z = s.H if z is None else z
    s.box(x, y, z - .01, .6, .6, .01, WHITE(), 0)
    for i in range(6): s.box(x, y - .22 + i * .088, z - .014, .5, .03, .005, mat((.15, .15, .15), .6), 0)


def cove(s, inset=.5, drop=.25, m=None, k=1., x0=0, x1=None):
    """Perimeter bulkhead with a hidden light strip washing the raised centre."""
    x1 = s.W if x1 is None else x1
    H, D = s.H, s.D; m = m or mat((.72, .72, .7), .9, tex='plaster', con=.4); z = H - drop
    s.span(x0, -.5, z, x0 + inset, D, H, m, 0); s.span(x1 - inset, -.5, z, x1, D, H, m, 0); s.span(x0, D - inset, z, x1, D, H, m, 0)
    e = LAMP(8 * k)
    s.span(x0 + inset, 0, z + .05, x0 + inset + .03, D - inset, z + .08, e, 0); s.span(x1 - inset - .03, 0, z + .05, x1 - inset, D - inset, z + .08, e, 0)
    s.span(x0 + inset, D - inset - .03, z + .05, x1 - inset, D - inset, z + .08, e, 0)
    return z


def panels(s, w, h, m, pw=1.2, ph=None, gap=.012):
    """Jointed wall cladding in front of the plane y=0."""
    ph = ph or h
    s.box(0, -.004, 0, w, .008, h, mat((.05, .05, .05), .8), 0)
    nx, nz = max(1, round(w / pw)), max(1, round(h / ph))
    for i in range(nx):
        for j in range(nz): s.box(-w / 2 + (i + .5) * w / nx, -.02, j * h / nz + gap / 2, w / nx - gap, .03, h / nz - gap, m, .003)


def side_panels(s, m, pw=1.2, ph=None):
    with s.at(0, s.D / 2, rot=90): panels(s, s.D, s.H, m, pw, ph)
    with s.at(s.W, s.D / 2, rot=-90): panels(s, s.D, s.H, m, pw, ph)


def sconce(s, z=1.8, k=1.):
    s.box(0, -.05, z, .1, .1, .25, BRASS()); s.box(0, -.05, z + .25, .08, .08, .01, LAMP(40), 0)
    s.light(0, -.12, z + .3, 25 * k, .04, aim=(0, -.15, 1), spot=80); s.light(0, -.12, z - .05, 25 * k, .04, aim=(0, -.15, -1), spot=80)


def wash(s, x0, x1, y, k=1., z=None):
    """Row of wall washers grazing a back wall."""
    z = s.H if z is None else z
    n = max(1, round((x1 - x0) / 1.1))
    for i in range(n):
        x = x0 + (i + .5) * (x1 - x0) / n
        s.cyl(x, y - .45, z - .01, .05, .01, LAMP(50 * k)); s.light(x, y - .6, z - .05, 45 * k, .06, aim=(0, .4, -1), spot=75)


def garment(s, x, y, z, c, L=.7):
    m = CLOTH(c)
    s.box(x, y, z - L, .035, .4, L - .08, m, .016); s.blob(x, y, z - .1, .02, .22, .07, m, 10)


def rack(s, w, pal):
    for e in (-1, 1): s.rod((e * w / 2, 0, 0), (e * w / 2, 0, 1.55), .015, BLACK()); s.box(e * w / 2, 0, 0, .04, .5, .03, BLACK())
    s.rod((-w / 2, 0, 1.55), (w / 2, 0, 1.55), .012, CHROME())
    n = int(w / .07); c = s.pick(pal)
    for i in range(n):
        if i % 6 == 0: c = s.pick(pal)
        garment(s, -w / 2 + .06 + i * .07, 0, 1.52, c, s.pick([.65, .7, .95]) if i % 6 else .7)


def mannequin(s, c, c2):
    skin = mat((.7, .68, .65), .4)
    s.cyl(0, 0, 0, .2, .02, BLACK())
    for e in (-1, 1): s.rod((e * .1, 0, .05), (e * .09, 0, .95), .06, CLOTH(c2), 12); s.rod((e * .21, 0, 1.42), (e * .25, -.03, .9), .04, CLOTH(c), 10)
    s.blob(0, 0, 1.2, .19, .12, .32, CLOTH(c)); s.blob(0, 0, .95, .18, .12, .14, CLOTH(c2))
    s.cyl(0, 0, 1.45, .045, .12, skin); s.blob(0, 0, 1.65, .08, .1, .11, skin)


def greenwall(s, w, h):
    s.box(0, -.05, 0, w + .1, .1, h + .1, BLACK()); s.box(0, -.1, .05, w, .04, h, mat((.04, .09, .03), .8, tex='leaves'), 0)
    for i in range(int(w * h * 5)):
        with s.at(s.u(-w / 2 + .1, w / 2 - .1), -.1, s.u(.15, h - .05), tilt=s.u(60, 100)):
            s.prop('calathea_orbifolia_01', 0, 0, 0, s.u(0, 360), h=s.u(.3, .5))


def planter(s, w, h=.5):
    s.box(0, 0, 0, w, .4, h, mat((.2, .2, .2), .6))
    for i in range(int(w / .3)): s.prop('calathea_orbifolia_01', -w / 2 + .2 + i * .3, s.u(-.05, .05), h - .05, s.u(0, 360), h=s.u(.35, .55))


def laptop(s, x, y, z):
    s.box(x, y, z, .32, .22, .012, STEEL(), 0)
    with s.at(x, y + .11, z, tilt=-15): s.box(0, 0, 0, .32, .01, .21, STEEL(), 0); s.quad(0, -.007, .105, .3, .19, emit(1.5, image=f'screen{s.rng.randrange(6)}'))


def files(s, x, y, z, n=6):
    c = s.pick([(.1, .15, .3), (.5, .1, .08), (.15, .15, .15), (.6, .6, .58)])
    for i in range(n): s.box(x + i * .065, y, z, .06, .26, .31, mat(c, .5), 0); s.box(x + i * .065, y - .131, z + .12, .035, .003, .12, WHITE(), 0)


def banquette(s, w, c):
    m = mat(c, .5, tex='leather', con=.6)
    s.box(0, 0, 0, w, .6, .3, WALNUT()); s.box(0, -.03, .3, w, .58, .16, m, .05)
    n = int(w / .15)
    for i in range(n): s.box(-w / 2 + (i + .5) * w / n, .22, .42, w / n, .14, .65, m, .05)
