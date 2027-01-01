"""High-tier furniture and everyday belongings for the interiors.

install() swaps the richer pieces into furniture.py and heritage.py, so the standard build is untouched.
"""
import math
import numpy as np
from mathutils import Matrix
import kit
import furniture as F
import heritage as G
from kit import Scene, mat, emit, picture

BASE = {k: getattr(F, k) for k in ('office_chair', 'clutter', 'desk', 'books', 'door', 'board', 'sofa',
                                    'table', 'rug', 'chair', 'setting', 'counter', 'garment', 'sconce', 'panels', 'slats', 'laptop', 'monitor')}


def light(orig):
    """Lights of the shared pieces: each fitting differs a little, as real lamps do."""
    def lit(s, x, y, z, power, sx=.5, sy=None, col=(1, 1, 1), aim=(0, 0, -1), spot=None):
        broad = not spot and sx * (sy or sx) > 3.5 and aim == (0, 0, -1)
        if s.kind != 'dark' and y > 0:
            if broad: power *= .45
            else:
                power *= s.extra.uniform(.8, 1.15) * (1 + .4 * math.sin(x * .9 + y * .7 + s.v * 1.7))
                t = s.extra.uniform(-.05, .05); col = (col[0] * (1 + t), col[1], col[2] * (1 - t))
        o = orig(s, x, y, z, power, sx, sy, col, aim, spot)
        if not spot and not broad and y > 0 and aim == (0, 0, -1): o.data.spread = math.radians(120)  # fittings throw pools of light
        return o
    return lit


def office_chair(s, c=(.04, .04, .045)):
    m = F.CLOTH(c); f = F.BLACK()
    if s.kind in ('office', 'office-open', 'meeting') and s.extra.random() < .18: jacket(s)
    for i in range(5):
        a = i * 1.2566; px, py = .3 * math.cos(a), .3 * math.sin(a)
        s.rod((0, 0, .12), (px, py, .07), .02, f); s.ball(px, py, .035, .032, f)
    s.cyl(0, 0, .1, .03, .18, f); s.cyl(0, 0, .28, .022, .12, F.CHROME()); s.box(0, 0, .38, .2, .24, .05, f)
    s.box(0, -.01, .42, .5, .48, .08, m, .04)
    with s.at(0, .24, .52, tilt=-10):
        # curved back in five staves with a frame behind
        for i in range(-2, 3):
            with s.at(i * .09, -.012 * i * i, 0, rot=-i * 8):
                s.box(0, 0, 0, .1, .05, .56 - .02 * abs(i), m, .02)
        s.box(0, .04, -.1, .07, .03, .45, f); s.box(0, -.035, .1, .36, .03, .14, m, .014)
    for e in (-1, 1):
        s.rod((e * .22, .05, .42), (e * .28, .05, .64), .015, f); s.box(e * .28, 0, .64, .07, .26, .03, f, .014)


def clutter(s, w, d, z):
    BASE['clutter'](s, w, d, z)
    r = s.extra
    if r.random() < .25: s.prop('desk_lamp_arm_01', w / 2 - .2, d / 2 - .15, z, r.uniform(-30, 30), h=.5)
    if r.random() < .3: s.prop('clipboard', r.uniform(-.4, .4), -.05, z + .001, r.uniform(-20, 20))
    s.box(.3, -.14, z, .06, .1, .025, F.BLACK(), .012)  # mouse
    if r.random() < .5: paper(s, r.uniform(-w / 3, w / 3), -.15, z + .011, r.randrange(1, 4))
    if r.random() < .45: bottle(s, r.choice((-1, 1)) * (w / 2 - .1), r.uniform(-.2, .1), z, r.choice([(.55, .62, .66), (.2, .3, .35), (.5, .3, .3)]))
    if r.random() < .3: mug(s, -.35, -.2, z)
    if r.random() < .25: tissue(s, w / 2 - .2, .05, z)
    if r.random() < .3: stack(s, -w / 2 + .2, -.1, z, r.randrange(2, 5))
    if r.random() < .3: s.box(-.3, -.25, z, .07, .14, .01, F.BLACK(), 0)  # phone


def desk(s, w=1.5, d=.75, top=None, on=True, chair=(.04, .04, .045), screens=None):
    BASE['desk'](s, w, d, top, on, chair, screens)
    s.box(0, d / 2 - .12, .62, w * .6, .1, .06, F.BLACK(), 0)  # cable tray
    cable(s, (-.3, d / 2 - .12, .62), (-w / 2 + .1, d / 2 - .1, .02), .05)
    if s.extra.random() < .35: bin_(s, -w / 2 + .28, .05)
    elif s.extra.random() < .3: bag(s, -w / 2 + .3, 0, rot=s.extra.uniform(-40, 40))


SPINES = [(.5, .45, .38), (.12, .16, .24), (.35, .12, .1), (.7, .68, .62), (.18, .25, .2), (.08, .08, .08), (.5, .4, .25), (.6, .6, .6)]


def books(s, x0, x1, y, z, h=.3):
    r = s.extra; x = x0
    if h > .2 and x1 - x0 > .6 and r.random() < .3:
        s.prop('book_encyclopedia_set_01', x + .28, y - .02, z, h=min(h, .24)); x += .6
    while x < x1 - .05:
        q = r.random()
        if q < .08: x += r.uniform(.06, .2); continue
        if q < .16 and x1 - x > .3 and h > .15:  # a flat stack
            for i in range(r.randrange(2, 6)): s.box(x + .13, y, z + i * .035, .24, .18, .033, mat(r.choice(SPINES), .6), .003)
            x += .28; continue
        c = r.choice(SPINES); hh = h * r.uniform(.75, 1); dd = r.uniform(.17, .22)
        for _ in range(r.randrange(1, 6)):
            t = r.uniform(.022, .05)
            if x > x1 - .05: break
            s.box(x + t / 2, y, z, t - .003, dd, hh, mat(c, .55), .003)
            if r.random() < .6: s.box(x + t / 2, y - dd / 2, z + hh * .72, t * .6, .003, hh * .08, mat((.7, .66, .55), .5), 0)
            x += t


def door(s, m=None):
    BASE['door'](s, m)
    s.box(.4, -.06, 1.0, .05, .02, .06, F.CHROME())
    for z in (.3, 1.1, 1.8): s.box(-.46, -.052, z, .012, .012, .1, F.CHROME(), 0)


def board(s, w=1.8, z=1.5):
    r = s.extra
    s.box(0, -.01, z - .55, w, .02, 1.1, mat((.85, .85, .85), .15))
    s.quad(0, -.022, z, w, 1.1, picture(f'board{r.randrange(2)}', .2))
    for e in (-1, 1):
        s.box(0, -.015, z + e * .55 - .01, w + .02, .03, .02, F.STEEL(), 0); s.box(e * w / 2, -.015, z - .55, .02, .03, 1.1, F.STEEL(), 0)
    s.box(0, -.05, z - .58, w * .6, .07, .02, F.STEEL(), 0)


def cushion(s, x, y, z, w, d, h, m):
    s.box(x, y, z, w, d, h, m, min(.07, min(w, d, h) * .4))


def sofa(s, w=2., c=(.3, .28, .25), m=None):
    m = m or F.CLOTH(c)
    cushion(s, 0, 0, .12, w, .9, .16, m)
    n = max(1, round((w - .3) / .7)); cw = (w - .36) / n
    for i in range(n):
        x = -w / 2 + .18 + (i + .5) * cw
        cushion(s, x, -.08, .27, cw - .015, .72, .17, m)
        with s.at(x, .28, .4, tilt=-12): cushion(s, 0, 0, 0, cw - .02, .2, .46, m)
    cushion(s, 0, .4, .2, w, .12, .55, m)
    if w > 1.4:
        pc = F.CLOTH((.6, .55, .45) if sum(c) < 1 else (.25, .2, .18))
        for e in (-1, 1):
            with s.at(e * (w / 2 - .45), .1, .6, rot=e * 15, tilt=-18, roll=e * 12): s.blob(0, 0, 0, .21, .08, .2, pc, 16)
    for e in (-1, 1):
        cushion(s, e * (w / 2 - .09), 0, .12, .18, .9, .48, m)
        for q in (-1, 1): s.cyl(e * (w / 2 - .1), q * .35, 0, .015, .12, F.WALNUT(), .025)


def table(s, w=1.2, d=.8, h=.75, top=None, leg=None):
    BASE['table'](s, w, d, h, top, leg)
    leg = leg or F.BLACK()
    for e in (-1, 1):
        s.box(0, e * (d / 2 - .08), h - .1, w - .16, .02, .065, leg, 0); s.box(e * (w / 2 - .08), 0, h - .1, .02, d - .16, .065, leg, 0)


def chair(s, m=None, seat=None):
    m = m or F.OAK(); seat = seat or m
    s.box(0, 0, .43, .44, .44, .045, seat, .02)
    for e in (-1, 1):
        s.rod((e * .21, -.21, 0), (e * .18, -.18, .44), .015, m); s.rod((e * .21, .24, 0), (e * .18, .19, .44), .016, m)
        s.rod((e * .18, .19, .44), (e * .18, .25, .86), .015, m); s.rod((e * .2, -.2, .2), (e * .2, .22, .2), .01, m)
    with s.at(0, .23, .6, tilt=-10):
        for i in range(-2, 3):
            with s.at(i * .085, -.01 * i * i, 0, rot=-i * 7): s.box(0, 0, 0, .095, .03, .24, seat, .012)


def setting(s, x, y, z=.75):
    s.lathe(x, y, z, [(.07, 0), (.08, .008), (.13, .02), (.12, .022), (.07, .012)], F.WHITE(), 20)
    s.lathe(x + .16, y + .1, z, [(.03, 0), (.004, .01), (.004, .08), (.035, .12), (.03, .18)], mat((.7, .75, .75), .05, .6), 12)
    for e in (-1, 1): s.box(x + e * .16, y - .02, z, .015, .18, .005, F.CHROME(), 0)
    s.box(x, y, z + .013, .1, .14, .012, F.CLOTH((.75, .73, .68)), .004)


def counter(s, w, d=.7, h=1.05, front=None, top=None, glow=True):
    BASE['counter'](s, w, d, h, front, top, glow)
    n = max(2, round(w / .6))
    for i in range(1, n): s.box(-w / 2 + i * w / n, -d / 2, .08, .008, .004, h - .12, F.BLACK(), 0)


def drape(s, x, y, z, w, d, drop, m, seed=0, foot=True):
    """Cloth lying over a w x d top at height z, falling `drop` on the sides and foot, with soft folds."""
    nu, nv = 40, 36; ph = seed * 1.7
    U, V = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv))
    ex = w / 2 + drop; ey = d + (drop if foot else 0)
    px = U * ex; py = d / 2 - V * ey
    ox = np.maximum(abs(px) - w / 2, 0); oy = np.maximum(-d / 2 - py, 0)
    fall = np.maximum(ox, oy)
    fold = .012 * np.sin(px * 17 + ph + 2 * np.sin(py * 3)) + .008 * np.sin(py * 11 + px * 5 + ph)
    X = np.sign(px) * (np.minimum(abs(px), w / 2) + np.minimum(ox, .04) + fold * (ox > 0))
    Y = np.maximum(py, -d / 2) - np.minimum(oy, .04)
    Z = z - fall + fold * .7 * (fall == 0) + .02 * np.exp(-((py - d / 2 + .25) / .12) ** 2)
    v = np.stack([X + x, Y + y, Z], -1).reshape(-1, 3)
    f = [(j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i) for j in range(nv - 1) for i in range(nu - 1)]
    s.add(m, v, f, True)


def rug(s, w, d, c=(.35, .32, .28)):
    BASE['rug'](s, w, d, c)
    b = mat(tuple(v * .6 for v in c), .95, tex='carpet2')
    for e in (-1, 1):
        s.box(0, e * (d / 2 - .1), .012, w - .14, .06, .003, b, 0); s.box(e * (w / 2 - .1), 0, .012, .06, d - .14, .003, b, 0)


def garment(s, x, y, z, c, L=.7):
    m = F.CLOTH(c); r = s.extra; L = L * r.uniform(.92, 1.08)
    with s.at(x, y, z, rot=r.uniform(-6, 6)):
        s.rod((0, 0, 0), (0, 0, .04), .004, F.CHROME())
        with s.at(0, 0, 0):
            old = s.xf
            s.xf = old @ Matrix.Diagonal((.14, 1, 1, 1))
            s.lathe(0, 0, -L, [(.2, 0), (.19, L * .4), (.17, L * .65), (.21, L - .12), (.18, L - .06), (.06, L - .02)], m, 14)
            s.xf = old
        for e in (-1, 1): s.rod((0, e * .2, -.1), (0, e * .25, -min(L, .62)), .022, m)


def sconce(s, z=1.8, k=1.):
    BASE['sconce'](s, z, k)
    s.box(0, -.055, z + .1, .104, .104, .05, F.LAMP(6), 0)


# ---- everyday fittings and belongings ----

def vary(m, i):
    """One of four slightly different batches of the same finish."""
    if m.name not in kit.SPEC: return m
    col, rough, metal, tex, con, coat, scale, bump = kit.SPEC[m.name]
    k = (.94, .98, 1.02, 1.06)[i % 4]
    return mat(tuple(min(.95, c * k) for c in col), min(1, rough + (k - 1) * .6), metal, tex, con, coat, scale, bump)


def panels(s, w, h, m, pw=1.2, ph=None, gap=.012):
    ph = ph or h
    s.box(0, -.004, 0, w, .008, h, mat((.05, .05, .05), .8), 0)
    nx, nz = max(1, round(w / pw)), max(1, round(h / ph))
    for i in range(nx):
        for j in range(nz):
            s.box(-w / 2 + (i + .5) * w / nx, -.02 - s.extra.uniform(0, .004), j * h / nz + gap / 2, w / nx - gap, .03, h / nz - gap, vary(m, s.extra.randrange(4)), .005)


def slats(s, w, h, m=None, step=.08):
    m = m or F.OAK()
    s.box(0, -.01, 0, w, .02, h, F.BLACK(), 0)
    for i in range(int(w / step)): s.box(-w / 2 + (i + .5) * step, -.04, 0, step * .55, .04 + s.extra.uniform(-.004, .004), h, vary(m, s.extra.randrange(4)), 0)


def laptop(s, x, y, z):
    with s.at(x, y, rot=s.extra.uniform(-9, 9)): BASE['laptop'](s, 0, 0, z)


def monitor(s, x, y, z, on=True):
    with s.at(x, y, rot=s.extra.uniform(-5, 5)):
        BASE['monitor'](s, 0, 0, z, on)
        cable(s, (.02, .05, z + .2), (.12, .12, z + .005), .08)


def cable(s, p, q, sag=.1, r=.005):
    pts = [(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t - sag * math.sin(math.pi * t)) for t in np.linspace(0, 1, 6)]
    for a, b in zip(pts, pts[1:]): s.rod(a, b, r, F.BLACK(), 6)


def loose(fn, turn=10, shift=.06):
    """Seating never stands exactly where the plan put it."""
    def f(s, *a, **k):
        r = s.extra
        with s.at(r.uniform(-shift, shift), r.uniform(-shift, shift * 1.6), rot=r.uniform(-turn, turn)): fn(s, *a, **k)
    return f


def bin_(s, x, y, h=.32, c=(.08, .08, .085)):
    r = h * .42; m = mat(c, .45, .4)
    s.lathe(x, y, 0, [(r * .85, 0), (r, h), (r * .93, h), (r * .8, .02)], m, 16, cap=False); s.cyl(x, y, 0, r * .85, .02, m, n=16)


def sign(s, x, z, w=.36, h=.18, img='sign', y=0, glow=0):
    s.box(x, y - .01, z - h / 2 - .01, w + .02, .02, h + .02, F.BLACK(), 0)
    s.quad(x, y - .022, z, w, h, emit(glow, image=img) if glow else picture(img))


def exit_sign(s, x, z, y=0): sign(s, x, z, .36, .16, 'exit', y, 3)


def grille(s, x, z, w=.6, h=.3, y=0):
    s.box(x, y - .01, z, w, .02, h, F.WHITE(), 0)
    for i in range(int(h / .04) - 1): s.box(x, y - .021, z + .03 + i * .04, w - .06, .004, .018, mat((.12, .12, .12), .7), 0)


def extinguisher(s, x, y, rot=0):
    s.prop('korean_fire_extinguisher_01', x, y, 0, rot)


def bottle(s, x, y, z, c=(.55, .62, .66)):
    s.lathe(x, y, z, [(.03, 0), (.033, .15), (.014, .2), (.014, .22)], mat(c, .2, .3), 10); s.cyl(x, y, z + .22, .016, .02, F.BLACK(), n=8)


def mug(s, x, y, z):
    m = mat(s.extra.choice([(.7, .7, .68), (.2, .25, .3), (.45, .3, .22), (.1, .1, .1)]), .3)
    s.cyl(x, y, z, .04, .1, m, n=12); s.box(x + .05, y, z + .03, .025, .012, .05, m, 0)


def paper(s, x, y, z, n=1):
    for i in range(n):
        with s.at(x, y, z + i * .004, rot=s.extra.uniform(-25, 25)): s.box(0, 0, 0, .21, .29, .004, mat((.72, .72, .7), .8), 0)


def stack(s, x, y, z, n=3):
    for i in range(n):
        with s.at(x, y, z + i * .035, rot=s.extra.uniform(-15, 15)): s.box(0, 0, 0, .24, .18, .033, mat(s.extra.choice(SPINES), .6), .003)


def bag(s, x, y, z=0, rot=0, c=None):
    """Backpack or tote left on the floor."""
    m = F.CLOTH(c or s.extra.choice([(.06, .06, .07), (.12, .15, .22), (.35, .28, .2), (.25, .25, .24)]))
    with s.at(x, y, z, rot=rot, tilt=-8):
        s.box(0, 0, 0, .3, .18, .42, m, .07); s.box(0, -.1, .06, .22, .06, .18, m, .025)
        s.rod((-.05, 0, .4), (0, 0, .46), .01, m); s.rod((.05, 0, .4), (0, 0, .46), .01, m)


def jacket(s):
    c = F.CLOTH(s.extra.choice([(.3, .26, .2), (.1, .12, .18), (.4, .4, .4), (.2, .24, .2), (.35, .15, .12)]))
    with s.at(0, .27, .5, tilt=-10):
        s.box(0, .03, .1, .44, .06, .5, c, .03); s.box(0, -.04, .42, .46, .14, .2, c, .06)
        for e in (-1, 1): s.rod((e * .23, .03, .55), (e * .27, .05, .05), .045, c)


def suitcase(s, x, y, rot=0):
    m = mat(s.extra.choice([(.1, .12, .16), (.35, .36, .37), (.3, .12, .1)]), .4)
    with s.at(x, y, rot=rot):
        s.box(0, 0, .05, .42, .26, .6, m, .04)
        for i in (-.1, 0, .1): s.box(i, -.132, .12, .02, .006, .46, m, 0)
        for e in (-1, 1):
            s.rod((e * .08, .08, .64), (e * .08, .08, .95), .01, F.STEEL()); s.ball(e * .16, 0, .03, .03, F.BLACK())
        s.box(0, .08, .95, .2, .03, .03, F.BLACK())


def tissue(s, x, y, z):
    with s.at(x, y, z, rot=s.extra.uniform(-40, 40)):
        s.box(0, 0, 0, .2, .11, .08, mat(s.extra.choice([(.3, .4, .45), (.6, .55, .45), (.5, .3, .25)]), .6), .005); s.blob(0, 0, .09, .05, .02, .03, F.WHITE(), 8)


def caddy(s, x, y, z):
    """Condiment caddy on a coffee-shop table."""
    s.box(x, y, z, .16, .1, .06, F.STEEL(), .005)
    for i, c in enumerate(((.08, .04, .03), (.5, .08, .05))): s.cyl(x - .04 + i * .08, y, z + .06, .025, .1, mat(c, .3), n=10)
    s.cyl(x + .16, y, z, .04, .12, F.STEEL(), n=10)
    for i in range(5): s.rod((x + .16, y, z + .1), (x + .13 + i * .015, y + (i % 2) * .03 - .015, z + .24), .004, F.OAK(), 6)


def tray_rack(s, x, y, rot=0):
    with s.at(x, y, rot=rot):
        f = F.STEEL()
        for e in (-1, 1):
            for q in (-1, 1): s.box(e * .3, q * .25, .08, .03, .03, 1.4, f, 0); s.ball(e * .3, q * .25, .04, .04, F.BLACK())
        for i in range(9):
            z = .2 + i * .14; s.box(0, 0, z, .6, .5, .012, f, 0)
            if s.extra.random() < .6: s.box(0, -.02, z + .012, .45, .35, .025, mat((.35, .2, .12), .4), .005)
        s.box(0, 0, 1.48, .64, .04, .16, mat((.15, .3, .25), .5), 0)


def printer(s, x, y, z):
    g = mat((.62, .62, .6), .5)
    s.box(x, y, z, .55, .5, .4, g, .02); s.box(x, y + .02, z + .4, .55, .46, .1, mat((.2, .2, .21), .5), .01)
    s.box(x + .15, y - .26, z + .36, .16, .04, .08, F.BLACK(), 0); s.box(x - .32, y, z + .2, .12, .3, .02, F.WHITE(), 0)


def tray(s, p, q, w=.4):
    """Overhead cable tray along y or x with a bundle of cables."""
    (x0, y0, z), (x1, y1) = p, q
    along = abs(y1 - y0) > abs(x1 - x0)
    with s.at((x0 + x1) / 2, (y0 + y1) / 2, z, rot=0 if along else 90):
        L = abs(y1 - y0) if along else abs(x1 - x0)
        for e in (-1, 1): s.box(e * w / 2, 0, 0, .015, L, .08, F.STEEL(), 0)
        for y in np.arange(-L / 2, L / 2, .3): s.box(0, y, 0, w, .03, .015, F.STEEL(), 0)
        for i in range(5): s.rod(((i - 2) * w / 6, -L / 2, .035), ((i - 2) * w / 6, L / 2, .035), .018, F.BLACK() if i % 3 else mat((.4, .25, .1), .5), 6)
        for y in np.arange(-L / 2 + .5, L / 2, 1.5):
            for e in (-1, 1): s.rod((e * w / 2, y, 0), (e * w / 2, y, s.H - z), .006, F.STEEL(), 6)


def meal(s, x, y, z=.75):
    r = s.extra; food = mat(r.choice([(.5, .36, .18), (.36, .2, .1), (.65, .62, .55), (.45, .22, .1)]), .5, tex='cfloor')
    with s.at(x, y, z, rot=r.uniform(-12, 12)):
        s.box(0, 0, 0, .36, .26, .015, mat((.3, .18, .12), .45), .005)
        s.lathe(-.04, 0, .015, [(.04, 0), (.085, .06), (.08, .065)], F.WHITE(), 16); s.cyl(-.04, 0, .07, .078, .006, food, n=16)
        s.blob(-.05, .01, .078, .03, .025, .012, mat((.15, .25, .08), .6), 8)
        for e in (0, .015): s.rod((-.12, -.03 + e, .085), (.05, -.01 + e, .085), .004, F.OAK(), 6)
        s.cyl(.11, .04, .015, .032, .13, mat(r.choice([(.25, .15, .08), (.6, .4, .15), (.65, .65, .6)]), .25), .038, 12)


def tins(s, w, rows=3):
    r = s.extra
    for j in range(rows):
        z = j * .42; s.box(0, -.15, z, w, .3, .03, F.OAK(), 0); x = -w / 2 + .1
        while x < w / 2 - .15:
            c = r.choice([(.35, .08, .06), (.12, .24, .15), (.45, .33, .12), (.65, .64, .6), (.3, .2, .12), (.5, .5, .5)])
            hh = r.uniform(.16, .28); rad = r.uniform(.05, .075)
            for _ in range(r.randrange(2, 6)):
                if x > w / 2 - .15: break
                s.cyl(x, -.15, z + .03, rad, hh, mat(c, .4), n=12); s.cyl(x, -.15, z + .03 + hh * .3, rad + .002, hh * .35, mat((.7, .66, .56), .6), n=12)
                s.cyl(x, -.15, z + .03 + hh, rad + .003, .02, F.STEEL(), n=12); x += rad * 2 + .03
            x += r.uniform(.04, .15)


def stall(s, w, k, front):
    STALL(s, w, k, front)
    s.prop('pot_enamel_01', w / 6, .6, .9, h=.28)
    for i in range(6): s.rod((-w / 2 + .5 + i * .3, .7, 1.85), (-w / 2 + .5 + i * .3, .7, 1.68), .008, F.STEEL(), 6)
    sign(s, w / 2 - .5, .6, .5, .34, 'notice', -.3)


STALL = G.stall


def install():
    Scene.light = light(Scene.light)
    new = {k: globals()[k] for k in BASE}
    new['office_chair'] = loose(office_chair, 12, .07); new['chair'] = loose(chair, 8, .05)
    for mod in (F, G):
        for k, fn in new.items():
            if getattr(mod, k, None) is BASE[k]: setattr(mod, k, fn)
    G.meal, G.tins, G.stall = meal, tins, stall
