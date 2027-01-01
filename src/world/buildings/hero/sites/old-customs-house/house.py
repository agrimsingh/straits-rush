"""Customs House, 70 Collyer Quay (1969): the two-storey block with butterfly fascias and the lookout tower."""
import math, os
import numpy as np
import art, views
from props import stand, louvres, letters, bush, slats
import rooms

BAY, NB = 3.6, 16
U0 = 2.4; U1 = U0 + BAY * NB
V0, V1 = -.4, 17.6; VM = (V0 + V1) / 2; WID = V1 - V0
TOP, ROOF = 8.0, 7.7
OUT = .8                       # fascia projection
LO, HI = 2.85, 6.65            # underside of each fascia at the piers
RISE, DIP = .42, .16
SILL, TRANSOM, DOOR = 4.25, 6.15, 3.4
TU, CAB = U1 + .25, 18.4

# bays west to east on the south side, east to west on the north
# upper: g glass, l louvre, w wall | lower: o open, g glazed, w wall, d door, 0-3 tenant board
SOUTH = ('wlwgggggggglllgg', 'sswgw2ogggd0w1go')
NORTH = ('gggggggggggggggw', 'gggogg3goggggwgd')


def P(u, v): return (u, -v)


def side(k, a, b): return k.wall(P(*a), P(*b))


def glazing_views(k):
    """Opaque glazing: pre-rendered rooms behind tinted glass."""
    def mk(i, curtain):
        def build(q):
            rooms.indoor(q); rooms.room(q, -.6, 3.9, -.4, 3.2, 0, 5, i, 1.6, front=1.6)
            if curtain:
                with q.using('icurt'):
                    xs = np.linspace(-.1, 3.4, 60); q.grid([[(x, y, -.25 - .04 * math.sin(x * 30)) for x in xs] for y in (3.2 - curtain, 3.2)])
        return build
    spec = [(0, 0), (1, 0), (2, .9), (3, 0), (5, 0), (1, 1.6)]
    for i, (t, c) in enumerate(spec):
        d, n = views.room_views(art.OUT, f'up{i}', mk(t, c), 3.3, 3.0, 192, 8, 1.0, 32, day=.12, night=.22)
        for on in (0, 1):
            k.material(f'up{i}{on}', '#9aa8a4', .06, image=d, eimage=n, emit='#ffffff', glow=(1.8 if on else .15), glass=.12, day=.04, dens=.9, spec=.8)
    d, n = views.room_views(art.OUT, 'east', mk(0, 0), 3.3, 3.0, 192, 8, 1.0, 32, day=.08, night=.22)
    k.material('mirror', '#3c383c', .05, image=f'{art.OUT}/up3_d.png', eimage=n, emit='#ffffff', glow=2.4, glass=.24, day=.02, dens=.9, spec=1.)
    k.material('cabglass', '#6c6a58', .06, image=f'{art.OUT}/up3_d.png', eimage=f'{art.OUT}/up3_n.png', emit='#ffd8a8', glow=.8, glass=.12, day=.08, dens=.6, spec=.6)
    k.material('slot', '#4a403a', .1, emit='#ffc890', glow=.2, glass=.1)
    k.material('far', '#ffffff', .8, glass=.12, dens=.22)


def fascia(k, i, y0, y1):
    """One bay of butterfly fascia: arched soffit, dipped top, notch and key block at the pier."""
    x0 = i * BAY; e = .07
    def sec(n):
        t = np.linspace(0, 1, n + 1); a = 1 - (2 * t - 1) ** 2; x = x0 + e + t * (BAY - 2 * e)
        return x, y0 + RISE * a, y1 - DIP * a
    def faces(n):
        x, b, t = sec(n)
        return ([[(x[j], b[j], OUT) for j in range(n + 1)], [(x[j], t[j], OUT) for j in range(n + 1)]],
                [[(x[j], b[j], 0) for j in range(n + 1)], [(x[j], b[j], OUT) for j in range(n + 1)]],
                [[(x[j], t[j], OUT) for j in range(n + 1)], [(x[j], t[j], -.3) for j in range(n + 1)]])
    F, C = faces(8), faces(2)
    with k.using('trim'):
        k.grid(F[0], coarse=C[0]); k.grid(F[1], coarse=C[1], dens=.6); k.grid(F[2], coarse=C[2], dens=.35)
        for x, sg in ((x0 + e, -1), (x0 + BAY - e, 1)):
            q = [(x, y0, OUT), (x, y0, 0), (x, y1, 0), (x, y1, OUT)]
            with k.lod(1): k.quad(*(q if sg > 0 else q[::-1]), dens=.4)
        # recessed joint and key
        with k.lod(1): k.rect(x0 - e, y0 + .05, x0 + e, y1 - .12, OUT - .12, dens=.4)
        k.box(x0 - .14, y0 - .08, OUT - .15, x0 + .14, y0 + .62, OUT + .13, skip='-z', bev=.025)


def upper_bay(k, i, kind, view, lit):
    x0 = i * BAY; a, b = x0 + .17, x0 + BAY - .17; z = -.18; top = HI + RISE + .05
    with k.using('trim'):
        k.box(x0 - .17, LO + 1.0, -.3, x0 + .17, HI + .05, .28, skip='-z -y +y', bev=.03)
        k.box(a, SILL - .3, -.3, b, SILL, .05, skip='-z -y -x +x', dens=.6)
    if kind == 'w':
        with k.using('wall'): k.rect(a, SILL, b, top, -.05)
        return
    m0, m1 = a + .72, b - .72
    with k.using('trim'): k.reveal(a, SILL, b, top, z, -.05, 't b', .5)
    mat = f'up{view}{int(lit)}'
    def pane(p, q, r, s, zz=z):
        f = lambda x, y: ((x - a) / (b - a), (y - SILL) / (top - SILL))
        with k.using(mat): k.quad((p, q, zz), (r, q, zz), (r, s, zz), (p, s, zz), tuv=[f(p, q), f(r, q), f(r, s), f(p, s)])
    # minor glazing bars are baked into the pane; the main mullions stay modelled
    with k.relief(.12, .1):
        pane(a, SILL, b, top)
        with k.using('frame'):
            bar = lambda p, q, r, s: k.box(p, q, z, r, s, z + .05, skip='-z')
            bar(x0 + BAY / 2 - .035, TRANSOM, x0 + BAY / 2 + .035, top)
            for y in (SILL + .62, SILL + 1.26): bar(a, y, m0, y + .06); bar(m1, y, b, y + .06)
            bar(a, SILL, b, SILL + .08)
            for x in (m0, m1): bar(x - .045, SILL, x + .045, top)
            bar(a, TRANSOM - .05, b, TRANSOM + .05)
        with k.hull():
            if kind == 'l': pane(a, SILL, m0, TRANSOM, z + .02); pane(m1, SILL, b, TRANSOM, z + .02); pane(a, TRANSOM, b, top, z + .02)
            else: pane(a, SILL, b, top, z + .02)
    if kind == 'l': louvres(k, m0, SILL, m1, TRANSOM, z + .03, 'louvre', 'void')
    with k.using('frame'), k.lod(1), k.reuse('frame'):
        for x in (m0, m1): k.box(x - .04, SILL, z + .02, x + .04, top, z + .09, skip='-z -y +y')
        k.box(a, TRANSOM - .045, z + .02, b, TRANSOM + .045, z + .09, skip='-z -x +x')


def shopfront(k, x0, x1, y1, z, frame, opened, tr=2.45, pitch=1.05, y0=0.):
    n = max(2, round((x1 - x0) / pitch)); w = (x1 - x0) / n
    with k.using('glass'), k.lod(1): k.rect(x0, tr if opened else y0, x1, y1, z)
    with k.using(frame), k.lod(1), k.reuse('shop'):
        for i in range(n + 1):
            x = x0 + i * w; k.box(x - .035, tr if opened and 0 < i < n else y0, z - .05, x + .035, y1, z + .05, skip='-y +y')
        k.box(x0, tr - .05, z - .05, x1, tr + .05, z + .05, skip='-x +x'); k.box(x0, y1 - .08, z - .05, x1, y1, z + .05, skip='+y -x +x')
        if not opened: k.box(x0, y0, z - .05, x1, y0 + .1, z + .05, skip='-y -x +x')
    if opened:
        for x, g in ((x0 + .08, 1), (x1 - .08, -1)):
            for j in range(3):
                xx = x + g * j * .07
                with k.using(frame), k.lod(1), k.reuse('shop'):
                    k.box(xx - .025, 0, z + .62, xx + .025, tr - .05, z + .68, skip='-y +y')
                    k.box(xx - .025, 0, z, xx + .025, .08, z + .68, skip='-y'); k.box(xx - .025, tr - .12, z, xx + .025, tr - .05, z + .68)
            with k.using('glass'), k.lod(1): k.quad((x + g * .07, .08, z), (x + g * .07, .08, z + .65), (x + g * .07, tr - .1, z + .65), (x + g * .07, tr - .1, z))


def long_side(k, up, down, t0, lit, bays=range(NB), corner=()):
    z = -.35
    for i in bays:
        x0 = i * BAY
        fascia(k, i, LO, SILL + .05); fascia(k, i, HI, TOP)
        upper_bay(k, i, up[i], (i // 3 + t0 + (i % 3 == 2) * 3) % 6, i in lit)
        with k.using('trim'): k.box(x0 - .2, 0, -.5, x0 + .2, LO + .05, .3, skip='-z -y +y', bev=.03)
        # uplights at the foot of each pier
        with k.using('dark'), k.lod(1), k.reuse('fix'): k.box(x0 - .07, SILL + .02, .3, x0 + .07, SILL + .12, .42, skip='-y')
        k.light((x0, SILL + .2, .7), 45, '#ffd6a0', 'SPOT', (x0, HI, .1), 80, .04, .7)
        k.light((x0 + BAY / 2, HI - .1, .45), 9, '#ffd6a0', 'SPOT', (x0 + BAY / 2, HI + .6, .3), 120, .1, .8)
        if i % 2 == 0: k.light((x0, .15, .7), 18, '#ffd6a0', 'SPOT', (x0, LO, .1), 60, .04, .7)
    with k.using('trim'): k.box(NB * BAY - .2, 0, -.5, NB * BAY + .2, LO + .05, .3, skip='-z -y +y')
    i = bays[0]
    while i < bays[-1] + 1:
        ch = down[i]; j = i + 1; shop = ch in 'og'
        if shop:
            while j <= bays[-1] and down[j] in 'og' and j - i < 3 and (j in corner) == (i in corner): j += 1
        x0, x1 = i * BAY + .2, j * BAY - .2; c = (x0 + x1) / 2
        if shop:
            t = (t0 + i // 3) % 6
            with k.using('trim'): k.reveal(x0, 0, x1, DOOR, z, 0, 'b', .5)
            if i not in corner:  # corner bays open into the room behind the east end
                with k.lod(1): rooms.room(k, x0 - .15, x1 + .15, 0, DOOR, z, 5.2, t)
            for q in range(i, j): shopfront(k, q * BAY + .2, (q + 1) * BAY - .2, DOOR, z + .05, 'dark' if t % 2 else 'frame', down[q] == 'o')
            with k.lod(2), k.reuse('lod1'), k.using(f'up{t % 4}1'): k.rect(x0, 0, x1, DOOR, z, fit=True)
            k.light((c, 2.6, .4), 0.01, spill=(.5, 7))
        else:
            with k.using('wall'): k.rect(x0, 0, x1, DOOR, -.2)
            with k.using('trim'), k.lod(1): k.reveal(x0, 0, x1, DOOR, -.2, 0, 'b t', .4)
            if ch == 's':
                if i == 0: stair(k)
            elif ch == 'd':
                with k.using('frame'): k.box(c - .95, 0, -.2, c + .95, 2.35, -.15, skip='-z -y')
                with k.using('plant'):
                    for g in (-1, 1): k.box(c + g * .02, 0, -.15, c + g * .88, 2.28, -.12, skip='-z -y')
                louvres(k, c - .7, .25, c - .2, .7, -.1, 'louvre', 'void')
            elif ch.isdigit():
                with k.using('dark'): k.box(c - 1.05, 1.0, -.2, c + 1.05, 2.4, -.1, skip='-z')
                with k.using(f'board{ch}'): k.rect(c - 1, 1.05, c + 1, 2.35, -.09, fit=True)
            elif i % 2 == 0 or t0 == 0 and i == 4:
                with k.using('dark'): k.box(c - .9, 1.0, -.2, c + .9, 2.35, -.14, skip='-z')
                with k.using(f'menu{(i // 2 + t0) % 3}'): k.rect(c - .85, 1.05, c + .85, 2.3, -.13, fit=True)
        i = j


def stair(k):
    """Open stair in the two western bays of the south side."""
    z0, z1 = -.2, .45
    with k.using('trim'):
        k.box(4.0, 1.9, z0, 6.9, 2.15, z1, skip='-z'); k.box(6.6, 0, z1 - .3, 6.9, 1.9, z1, skip='-y +y')
        k.box(3.9, 4.0, z0, 6.9, 4.25, z1, skip='-z')
    for a, b, y0, y1 in ((.6, 4.0, 0, 2.15), (6.8, 4.0, 2.15, 4.25)):
        za, zb = (z0, z1) if y0 == 0 else (z0, .12)
        with k.using('trim'):
            k.beam((a, y0 - .12, (za + zb) / 2), (b, y1 - .12, (za + zb) / 2), zb - za, .25, up=(0, 1, 0), skip='-x +x')
        with k.using('dark'), k.lod(1), k.reuse('fix'):
            k.beam((a, y0 + .95, zb - .03), (b, y1 + .95, zb - .03), .04, up=(0, 1, 0), skip='-x +x')
            for t in (.1, .5, .9):
                x, y = a + (b - a) * t, y0 + (y1 - y0) * t; k.box(x - .02, y, zb - .05, x + .02, y + .95, zb - .01, skip='-y +y')
    with k.using('dark'), k.lod(1), k.reuse('fix'): k.box(4.0, 3.08, z1 - .05, 6.9, 3.12, z1 - .01)
    with k.using('plant'), k.lod(1): k.box(4.6, 5.2, -.2, 6.2, 6.0, -.05, skip='-z')


def sign(k, x0, y0, x1, y1, z, mat, depth=.08, text='CUSTOMS HOUSE'):
    """Raised lettering projected onto a cut-out card."""
    with k.relief(.1, .25):
        letters(k, text, rooms.SERIF(), x0, y0, x1, y1, z, depth, mat)
        with k.hull(), k.using(mat + 'c'): k.rect(x0, y0, x1, y1, z + depth)


def east_end(k):
    L, c = WID, WID / 2
    ups = [(1.6, 4.3, c - 1.75, 6.95), (c + 1.75, 4.3, L - 1.6, 6.95)]
    downs = [(1.6, 0, c - 3.3, 3.2), (c + 1.75, 0, L - 1.6, 3.2)]
    with side(k, (U1, V1), (U1, V0)):
        with k.using('wall'): k.panel(0, 0, L, TOP, ups + downs)
        with k.using('trim'):
            for a, b in ((-.04, 1.45), (L - 1.45, L + .04)):
                for y0, y1 in ((LO, SILL + .05), (HI + .1, TOP)): k.box(a, y0, -.3, b, y1, .22, skip='-z', bev=.03)
            k.quad((0, TOP, 0), (L, TOP, 0), (L, TOP, -.3), (0, TOP, -.3), .4); k.rect(0, ROOF, L, TOP, -.3, back=True, dens=.4)
        for a, y0, b, y1 in ups:
            with k.using('trim'): k.reveal(a, y0, b, y1, -.12, 0)
            with k.using('mirror'): k.rect(a, y0, b, y1, -.12, fit=True)
            with k.using('frame2'), k.reuse('frame'):
                for q in range(4): x = a + (b - a) * q / 3; k.box(x - .04, y0, -.12, x + .04, y1, -.06, skip='-z -y +y')
                for y in (y0, y1 - .07): k.box(a, y, -.12, b, y + .07, -.06, skip='-z -x +x')
        for i, (a, _, b, y1) in enumerate(downs):
            m = (a + b) / 2
            with k.using('trim'): k.reveal(a, 0, b, y1, -.3, 0, 'b')
            with k.lod(1):
                # the room wraps round the corner to the long side
                ra, rb, t = (OUT + .35, c - .3, 4) if i == 0 else (c + .3, L - OUT - .35, 0)
                rooms.room(k, ra, rb, 0, 3.5, -.3, 2 * BAY - .5, t, 1.2, sides=False, rows=2)
                with k.using(f'iw{t}'):
                    k.reveal(ra, 0, rb, 3.5, -.3 - 2 * BAY + .5, -.3, 'b t ' + 'lr'[i])
                    with k.frame(np.diag([-1, 1, -1, 1.])): k.panel(-rb, 0, -ra, 3.5, [(-b, 0, -a, y1)], .31)
            with k.lod(2), k.reuse('lod1'), k.using('up01'): k.rect(a, 0, b, y1, -.3, fit=True)
            shopfront(k, a, b, y1, -.25, 'frame', True, 2.55, 1.0)
            # floodlight over the door
            with k.using('plant'), k.lod(1):
                k.box(m - .08, 3.45, 0, m + .08, 3.6, .35, skip='-z')
                with k.frame(np.array([[1, 0, 0, m], [0, .94, .34, 3.55], [0, -.34, .94, .5], [0, 0, 0, 1.]])):
                    k.box(-.45, -.16, -.15, .45, .16, .15, bev=.03)
                    with k.using('lamp'): k.quad((-.38, -.17, -.1), (.38, -.17, -.1), (.38, -.17, .1), (-.38, -.17, .1))
            k.light((m, 3.3, .7), 60, '#ffd6a6', 'SPOT', (m, 0, 2.5), 110, .2, .8, spill=(.6, 8))
        with k.using('plant'), k.lod(1):
            k.box(c - 2.9, 0, 0, c - 2.1, 2.2, .04, skip='-z -y')
            k.box(L - .5, 3.85, .22, L - .38, 3.97, .5, skip='-z')
        sign(k, c + 1.85, 7.12, L - 1.45, 7.82, .04, 'ink')
        k.light((c - 4, .2, 1.2), 25, '#ffd6a6', 'SPOT', (c - 4, 6, 0), 90, .1, .9); k.light((c + 4, .2, 1.2), 25, '#ffd6a6', 'SPOT', (c + 4, 6, 0), 90, .1, .9)


def west_end(k):
    """Substation block on the west end: battened flanks, patchwork panels and a planted wall."""
    L = WID; H = 11.9; D = 2.6; a, b = 1.7, L - 1.7
    with side(k, (U0, V0), (U0, V1)):
        with k.using('wall'): k.rect(0, 0, a, TOP, 0, dens=.5); k.rect(b, 0, L, TOP, 0, dens=.5)
        with k.using('trim'): k.quad((0, TOP, 0), (L, TOP, 0), (L, TOP, -.3), (0, TOP, -.3), .4)
        slats(k, a, 0, a + 1.8, H, D, 'batten', 'battenback'); slats(k, b - 2.4, 0, b, H, D, 'batten', 'battenback')
        with k.using('checker'): k.rect(a + 1.8, 0, b - 2.4, H, D, fit=True)
        m = a + 5.4
        with k.using('greenwall'): k.rect(m - 2.0, 0, m + 2.0, H, D + .3, fit=True)
        with k.using('core'): k.box(m - 2.0, 0, D, m + 2.0, H, D + .3, skip='-z +z -y')
        with k.lod(1), k.reuse('leaf'):
            for q in range(12):
                with stand(k, m + k.rng.uniform(-1.8, 1.8), k.rng.uniform(.8, 7), D + .4): bush(k, ['shrub0', 'shrub1'], (0, 0, 0), .4, .1, .5, 2, .9)
        sign(k, m - 1.7, 9.4, m + 1.7, 10.2, D + .5, 'inkw', text='CUSTOMS'); sign(k, m - 1.3, 8.2, m + 1.3, 9.0, D + .5, 'inkw', text='HOUSE')
        with k.using('roof'): k.quad((a, H, D), (b, H, D), (b, H, -.6), (a, H, -.6))
        with k.using('screenback'): k.rect(a, ROOF, b, H, -.6, back=True, dens=.3)
        for x, g in ((a, 1), (b, -1)):
            with k.frame(np.array([[0, 0, -g, x], [0, 1, 0, 0], [g, 0, 0, -.6 if g > 0 else D], [0, 0, 0, 1.]])):
                slats(k, 0, 0, D + .6, H, 0, 'batten', 'battenback')
                if g > 0:
                    with k.using('dark'), k.lod(1): k.box(.8, 0, 0, 2.4, 2.4, .03, skip='-z -y')


def octa(r, z, i=None):
    f = lambda i: (TU + r * math.cos(i * math.pi / 4), -VM + r * math.sin(math.pi / 8 + i * math.pi / 4), z)
    return [f(i) for i in range(8)] if i is None else np.array(f(i))


def tower(k):
    R = 1.5; slots = [5.3 + i * 3.05 for i in range(4)]; hw = .19  # half angle
    with k.at(TU, -VM, 0), k.using('wall'):
        prof = lambda z: R if z < 15.6 else R + .38 * ((z - 15.6) / 3.1) ** 1.6
        zs = [-.3] + [z for s in slots for z in (s, s + 2.35)] + [15.6, 17.9, 18.8]
        zs = sorted(set(zs))
        deg = math.degrees(hw)
        k.lathe([(prof(z), z) for z in zs], 30, n1=12, a0=deg, a1=360 - deg)
        for z0, z1 in zip(zs, zs[1:]):
            if z0 in slots:
                with k.frame(np.array([[0, 0, 1, 0], [1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 1.]])):
                    w = R * math.sin(hw); d = R * math.cos(hw)
                    k.reveal(-w, z0, w, z1, 1.25, d + .02)
                    with k.using('slot'): k.rect(-w, z0, w, z1, 1.27)
                    with k.using('bronze'), k.lod(1):
                        k.box(-w, z0 + 1.15, 1.27, w, z0 + 1.21, 1.33, skip='-z')
                        if z0 != slots[2]:
                            A, B, C, D = (-w + .02, z0 + 1.25, d + .35), (w - .02, z0 + 1.25, d + .35), (w - .02, z1 - .03, d - .05), (-w + .02, z1 - .03, d - .05)
                            with k.using('slot'): k.quad(A, B, C, D)
                            k.quad(B, A, D, C)
                            for p, q in ((A, B), (B, C), (D, A)): k.beam(p, q, .04, skip='-x +x')
            else: k.lathe([(prof(z0), z0), (prof(z1), z1)], 4, n1=1, a0=-deg, a1=deg)
    def band(pts, dens=1.):
        for (r0, z0), (r1, z1) in zip(pts, pts[1:]):
            for i in range(8): k.quad(octa(r0, CAB + z0, i), octa(r0, CAB + z0, i + 1), octa(r1, CAB + z1, i + 1), octa(r1, CAB + z1, i), dens)
    with k.using('trim'):
        band([(1.6, .3), (3.25, .3), (3.25, .0), (3.5, .0), (3.85, 1.4), (3.6, 1.45)])
        band([(1.0, 3.65), (4.3, 3.65), (4.4, 3.75), (4.4, 4.1), (4.3, 4.2)])
        with k.using('roof'): band([(4.3, 4.2), (2.6, 4.5), (.05, 4.6)])
        for i in range(8):
            k.beam(octa(3.72, CAB + 1.35, i), octa(4.15, CAB + 3.7, i), .32, .32, skip='-x +x')
            k.beam(octa(1.6, CAB - .35, i), octa(3.4, CAB + .15, i), .28, .4, skip='-x +x +z')
    for i in range(8):
        a, b, c, d = octa(3.64, CAB + 1.42, i), octa(3.64, CAB + 1.42, i + 1), octa(4.08, CAB + 3.68, i + 1), octa(4.08, CAB + 3.68, i)
        with k.using('cabglass'): k.quad(a, b, c, d, tuv=[(0, 0), (1, 0), (1, 1), (0, 1)])
        with k.using('frame'), k.lod(1), k.reuse('cab'):
            for t in (.36, .64): k.beam(a + (b - a) * t, d + (c - d) * t, .08, skip='-x +x')
            k.beam(a + (d - a) * .03, b + (c - b) * .03, .08, skip='-x +x')
        with k.using('dark'), k.lod(1), k.reuse('cab'):
            e = octa(4.4, CAB + 3.85, i) * .8 + octa(4.4, CAB + 3.85, i + 1) * .2; k.cbox(e[0], e[1], e[2], .16, .16, .12)
    for g in (-1, 1): k.light((TU - 1.5, -VM + g * 3.5, TOP + .5), 160, '#f4e4e0', 'SPOT', (TU, -VM, 15), 45, .3, 1)
    k.light((TU + 4, -VM, .5), 120, '#ffdcb0', 'SPOT', (TU + 1, -VM, 8), 50, .3, 1)


def sign_mats(k):
    for n in ('gold', 'ink', 'inkw'):
        m = k.mats[n]; k.material(n + 'c', '#ffffff', m.rough, m.metal, dens=m.dens, cut=True).color = m.color
