"""Rooftop screen and bar, umbrella canopies and outdoor terraces of Customs House."""
import math
import numpy as np
import rooms
from house import BAY, U0, U1, V0, V1, VM, TOP, ROOF, OUT, side, sign
from props import stand, setting, sofa, parasol, furled, card, bush, fanpalm, festoon, fins, impostor, pendant

SA, SB = U0 + .6, U1 - 3 * BAY          # extent of the rooftop enclosure
SC, SD = V0 + 1.7, V1 - 1.7
SH = 11.9
CU = U1 - 3.6                           # axis of the canopy row
CV = [V0 - 3.7 - 7.3 * i for i in range(3)]
CR = 3.65


def at(k, u, v, z=0, rot=0): return k.at(u, -v, z, rot)


def slab(k, u0, v0, u1, v1, z, dens=1.): k.rect(u0, -v1, u1, -v0, z, dens=dens)


def block(k, u0, v0, z0, u1, v1, z1, **kw): k.box(u0, -v1, z0, u1, -v0, z1, **kw)


def rail(k, a, b, z, h=1.1):
    L = math.dist(a, b); n = max(1, round(L / 1.8))
    with side(k, a, b):
        with k.using('rail'), k.lod(1): k.rect(0, z, L, z + h)
        with k.using('steel'), k.reuse('rail'):
            k.box(0, z + h, -.03, L, z + h + .05, .03)
            with k.lod(1):
                for i in range(n + 1): x = i * L / n; k.box(x - .025, z, -.025, x + .025, z + h, .025, skip='-y +y')


def planting(k, a, b, z, gap=.7, mats=('shrub0', 'shrub1', 'shrub0', 'bloom'), size=1.0, trail=True):
    """Low planting along a parapet, in a facade frame whose z = 0 is the outer face."""
    L = math.dist(a, b); r = k.rng
    with side(k, a, b), k.reuse('leaf'):
        for x in np.arange(.4, L - .2, gap):
            with stand(k, x + r.uniform(-.2, .2), z, -.45):
                with k.lod(3 if int(x / gap) % 3 == 0 else 1): bush(k, list(mats), (0, 0, .2), .4, .25, .25, 3, size)
            if trail and r.random() < .3:
                with k.using('trail'), k.lod(1), stand(k, x, z - .25, .06): card(k, (0, 0, 0), 1.0, .8, 0)


def rooftop(k):
    r = k.rng
    with k.using('roof'):
        slab(k, U0 + .3, V0 + OUT + .3, U1 - .3, V1 - OUT - .3, ROOF)
    with k.using('trim'):
        for a, b in (((U1 - .3, V1 - OUT - .3), (U0 + .3, V1 - OUT - .3)), ((U0 + .3, V0 + OUT + .3), (U1 - .3, V0 + OUT + .3))):
            with side(k, a, b): k.rect(0, ROOF, U1 - U0 - .6, TOP - .16, 0, dens=.3)
    # fin screen
    for a, b in (((SA, SD), (SB, SD)), ((SB, SC), (SA, SC))):
        L = SB - SA
        with side(k, a, b):
            fins(k, 0, ROOF, L, SH, 0, 'screen', 'screenback', .22, .09, .14, rails=(ROOF + 1.4, ROOF + 2.8))
            with k.using('screen'):
                k.box(0, SH, -.3, L, SH + .12, .03, skip='-z'); k.box(L - .1, ROOF, -.3, L, SH, .02, skip='-y +y -z'); k.box(0, ROOF, -.3, .1, SH, .02, skip='-y +y -z')
                k.rect(0, SH - .5, L, SH, -.3, back=True, dens=.3)
            if a[1] == SD:
                sign(k, 1.6, ROOF + 1.5, 12.0, ROOF + 2.9, .08, 'gold')
                # aerials and cabinets at the east end
                with k.using('plant'), k.lod(1), k.reuse('fix'):
                    k.box(L - 1.0, 9.6, 0, L - .7, 11.0, .18, skip='-z'); k.box(L - 2.0, 8.4, 0, L - 1.3, 9.3, .3, skip='-z')
                with k.using('steel'), k.lod(1), k.reuse('fix'): k.box(L - 1.68, 9.3, .05, L - 1.63, SH + .4, .1, skip='-y')
            else:
                sign(k, L - 12.5, ROOF + 1.0, L - 2.0, ROOF + 2.3, .08, 'inkw')
    with k.using('roof'): slab(k, SA, SC + .3, SB, SD - .3, SH - .5)
    # solar array and plant
    with k.using('solar'), k.reuse('solar'):
        for i in range(14):
            for j in range(5):
                u, v = SA + 2 + i * 1.9 + (i // 5) * .8, SC + 2 + j * 2.3
                k.quad((u, -v - 1.9, SH - .4), (u + 1.8, -v - 1.9, SH - .4), (u + 1.8, -v, SH - .15), (u, -v, SH - .15), tuv=[(0, 0), (1, 0), (1, 1), (0, 1)])
    with k.using('plant'):
        block(k, SB - 12, SC + 2, SH - .5, SB - 7, SC + 5, SH + .5, skip='-z'); block(k, SB - 11, SD - 6, SH - .5, SB - 6, SD - 2.5, SH + .2, skip='-z')

    # terrace bar
    y = ROOF + .15; L = SD - SC; e = U1 - .35
    with k.using('deck'): block(k, SB, V0 + 1.0, ROOF, e, V1 - 1.0, y, skip='-z -x')
    with side(k, (SB, SD), (SB, SC)):
        with k.using('mural'): k.rect(0, y, 4.8, y + 3.5, 0, fit=True)
        with k.using('screenback'): k.panel(0, ROOF, L, SH, [(0, y, 4.8, y + 3.5), (4.8, y, L - .4, y + 3.2)], 0, dens=.5)
        with k.lod(1): rooms.room(k, 4.8, L - .4, y, y + 3.2, 0, 4.5, 6, 1.3)
        with k.lod(2), k.reuse('lod1'), k.using('up01'): k.rect(4.8, y, L - .4, y + 3.2, 0, fit=True)
        with k.using('dark'), k.reuse('bar'):
            for q in np.linspace(4.8, L - .4, 5): k.box(q - .06, y, -.06, q + .06, y + 3.2, .06, skip='-y +y')
        with k.using('plant'), k.lod(1), k.reuse('fix'):
            k.box(.5, y + 2.2, 0, 1.1, y + 3.1, .25, skip='-z'); k.box(1.6, y + 2.4, 0, 2.2, y + 3.2, .25, skip='-z')
        # pergola
        D = 5.6
        with k.using('frame'), k.reuse('bar'):
            for q in np.linspace(.4, L - .4, 4): k.box(q - .08, y, D, q + .08, y + 3.4, D + .16, skip='-y +y')
            k.box(.2, y + 3.3, D, L - .2, y + 3.55, D + .16)
            with k.lod(1):
                for q in np.linspace(.4, L - .4, 4): k.box(q - .06, y + 3.35, 0, q + .06, y + 3.5, D, skip='-z +z')
        with k.using('awning'):
            for q0, q1 in ((.3, 4.9), (5.0, 9.6), (9.7, L - .3)):
                k.quad((q0, y + 3.55, D), (q1, y + 3.55, D), (q1, y + 3.8, 0), (q0, y + 3.8, 0))
                k.quad((q0, y + 3.75, 0), (q1, y + 3.75, 0), (q1, y + 3.5, D), (q0, y + 3.5, D))
        with k.lod(1):
            with k.reuse('roofbar'):
                for i in range(5):
                    with stand(k, 1.5 + i * 2.8, y, 2.6 + (i % 2) * 1.2, r.uniform(0, 90)): setting(k, 'wood', 'cushion', 'dark', 4)
                for i in range(3):
                    with stand(k, 2.5 + i * 4.6, y, 8.0 if i != 1 else 7.0, 90): sofa(k, 2.2, 'cushion', 'rattan')
            for i in range(3): festoon(k, (1.5 + i * 5.5, y + 3.3, D), (1.5 + i * 5.5, y + 2.9, D + 3.6), 'dark', 'bulb', .25, .6, 12)
        with k.using('dark'), k.lod(1), k.reuse('bar'):
            for i in range(3): x = 1.5 + i * 5.5; k.box(x - .03, y, D + 3.57, x + .03, y + 2.95, D + 3.63, skip='-y')
        with k.using('neon'), k.lod(1), k.reuse('bulb'): k.box(.3, y + .1, .05, .4, y + 3.2, .15)
        k.light((.8, y + 2.2, 1.5), 40, '#8a50ff', size=.4); k.light((2.5, y + 3.0, 1.5), 30, '#ffc890', size=.4)
        k.light((L * .6, y + 2.8, 3.5), 60, '#ffb080', size=.5, spill=(.6, 9))
    # awning over the north edge
    with side(k, (e - 3, V0 + 1.2), (SB + .5, V0 + 1.2)), k.using('awning'):
        w = e - 3 - SB - .5; q = [(0, 10.0, .3), (w, 10.0, .3), (w, 11.3, -1.6), (0, 11.3, -1.6)]
        k.quad(*q); k.quad(*q[::-1])
        with k.using('frame'), k.reuse('bar'):
            k.box(0, 9.9, .25, w, 10.02, .35)
            for x in np.linspace(0, w, 5): k.box(x - .05, ROOF, .25, x + .05, 9.9, .35, skip='-y +y')
    rail(k, (SB, V1 - .5), (e, V1 - .5), TOP - .1, 1.2); rail(k, (e, V0 + .5), (SB, V0 + .5), TOP - .1, 1.2)
    rail(k, (e, V1 - .5), (e, VM + 1.5), TOP); rail(k, (e, VM - 1.5), (e, V0 + .5), TOP)
    planting(k, (U0, V1), (U1, V1), TOP - .1); planting(k, (U1, V0), (U0, V0), TOP - .1)
    # tall hedge on the north-east corner of the roof
    with k.reuse('leaf'):
        for i in range(9):
            with at(k, SB + .5 + i * 1.1, V0 + .5, TOP - .2):
                bush(k, ['shrub0', 'shrub1'], (0, 0, 1.2), .7, .5, 1.2, 10, 1.5)
    k.caster(SA, -SD, ROOF, SB, -SC, SH)


def umbrella(k, u, v):
    """Square inverted-pyramid canopy on one column."""
    def ring(s, z, n):
        out = []
        for i in range(4):
            a = np.array([(1, -1), (1, 1), (-1, 1), (-1, -1)][i], float); b = np.array([(1, 1), (-1, 1), (-1, -1), (1, -1)][i], float)
            out += [(*(s * (a + (b - a) * j / n)), z) for j in range(n)]
        return out
    prof = [(.5, -.2), (.5, 3.3)] + [(.5 + (CR - .5) * t, 3.3 + 1.9 * t ** .55) for t in (.08, .2, .38, .6, .8, 1)]
    with at(k, u, v), k.using('trim'):
        G = [ring(s, z, 3) for s, z in prof]; C = [ring(s, z, 1) for s, z in (prof[0], prof[1], prof[4], prof[-1])]
        k.grid(G, close=True, smooth=False, coarse=C, dens=.7)
        k.box(-CR, -CR, 5.2, CR, CR, 5.65, skip='-z +z', dens=.7)
        with k.using('roof'): k.rect(-CR, -CR, CR, CR, 5.65, dens=1.4)
    k.caster(u - CR, -v - CR, 5.1, u + CR, -v + CR, 5.6)


def canopies(k):
    for v in CV: umbrella(k, CU, v)
    a, b, c, d, H = CU - 3.1, CU + 3.1, CV[1] - 3.1, V0 + OUT - .05, 4.2
    with k.using('dark'): block(k, a, c, H, b, d, H + .3, skip='-z')
    with k.using('iceil'), k.lod(1): k.rect(a, -d, b, -c, H, back=True)
    with k.using('if2'), k.lod(1): slab(k, a, c, b, d, .03)
    for i, (p, q) in enumerate((((b, d), (b, c)), ((b, c), (a, c)), ((a, c), (a, d)))):
        L = math.dist(p, q)
        with side(k, p, q):
            with k.using('smoke'), k.lod(1): k.rect(0, 0, L, H)
            with k.lod(2), k.reuse('lod1'), k.using('up21'): k.rect(0, 0, L, H, 0, fit=True)
            n = round(L / 1.25)
            with k.using('dark'), k.reuse('pav'):
                for j in range(n + 1):
                    x = j * L / n
                    with k.lod(3 if j % 3 == 0 else 1): k.box(x - .05, 0, -.06, x + .05, H, .06, skip='-y +y')
                for h in (0, 2.7, 3.45, H - .1): k.box(0, h, -.06, L, h + .1, .06, skip='-x +x')
            if i == 0:
                with k.using('wood'): k.box(1.2, 0, -.1, 2.4, 2.7, .08)
                # interior, seen through all three sides
                with k.lod(1), k.reuse('in2'):
                    for j in range(6):
                        for s in (1.3, 4.9):
                            if abs((j * 2.2 + 1.3) - 3.65) < 1 or abs((j * 2.2 + 1.3) - 10.95) < 1: continue
                            with stand(k, 1.3 + j * 2.2, .03, -s, 20 * j): setting(k, 'it2', 'is2', 'idark', 2, 'iware')
                            with stand(k, 1.3 + j * 2.2, 2.3, -s): pendant(k, 'ibrass', 'il2', H - 2.3)
    with k.lod(1), side(k, (b, c), (a, c)):
        # bar counter between the columns
        with k.using('it2'): k.box(2.2, 0, -8.6, 4.0, 1.05, -5.2, skip='-y')
        with k.using('imarble'): k.box(2.1, 1.05, -8.7, 4.1, 1.1, -5.1)
        with k.using('ishelf'):
            k.rect(2.4, 1.3, 3.8, 2.6, -5.6, fit=True); k.rect(2.4, 1.3, 3.8, 2.6, -8.2, back=True, fit=True)
    for j in range(4): k.light((CU, -(c + 1.8 + j * 3.4), 3.6), 70, '#ffc890', 'AREA', (CU, -(c + 1.8 + j * 3.4), 0), dims=(3, 2.5), spill=(.5, 8) if j == 1 else None)
    # sign on the outer canopy, facing east
    with side(k, (CU + CR - .3, CV[2] + CR), (CU + CR - .3, CV[2] - CR)):
        sign(k, .7, 5.75, 6.6, 6.5, 0, 'inkw')
        with k.using('dark'), k.lod(1): k.box(.7, 5.65, -.05, 6.6, 5.72, 0)
    for du, dv in ((-1.8, -1.6), (1.8, -1.6), (-1.8, 1.7), (1.8, 1.7)):
        with at(k, CU + du, CV[2] + dv, 0, 30), k.lod(1), k.reuse('out'): setting(k, 'wood', 'seat', 'dark', 4)
    k.light((CU + 1, -CV[2] + 1, 3.4), 50, '#ffdcb4', size=.4)


def palm(k, u, v, s=1., lit=False):
    with at(k, u, v):
        with k.reuse('planter'):
            with k.using('mint'): k.cbox(0, 0, 0, 1.1, 1.1, .85, skip='-z +z', bev=.03)
            with k.using('soil'): k.rect(-.55, -.55, .55, .55, .82)
        with k.reuse('palm'):
            with k.at(0, 0, .8, k.rng.uniform(0, 360)): fanpalm(k, 'bark', 'fan', 2.1 * s, 20, 1.5 * s)
    if lit: k.light((u + .7, -v - .3, 1.0), 12, '#ffd090', 'SPOT', (u, -v, 3.2), 70, .1, .8)


def shade(k, u, v, i, opened=True, cloth=None, R=1.5):
    with at(k, u, v, 0, 45 * (i % 2)), k.reuse('shade'):
        if opened: parasol(k, cloth or f'cloth{i % 3}', 'steel', R, 2.8, 4 if i % 3 else 8)
        else:
            with k.lod(1): furled(k, cloth or f'cloth{i % 3}', 'steel')


def dine(k, u, v, n=2, seat='seat', rot=0):
    with at(k, u, v, 0, rot), k.lod(1), k.reuse('out'): setting(k, 'wood', seat, 'dark', n)


def terrace(k):
    r = k.rng
    # south
    v = V1 + 1.5
    for i in range(10):
        u = U0 + 3.5 * BAY + i * 4.3 + r.uniform(-.3, .3)
        if i < 9: shade(k, u, v, i, i not in (4, 8))
        dine(k, u - .9, v, 2, 'seat' if i < 5 else 'rattan'); dine(k, u + .9, v + .1, 2, 'seat' if i < 5 else 'rattan')
    for i, u in enumerate((17.2, 25.8, 34.4, 43.0, 51.6, 56.5)): palm(k, u, V1 + 2.7, .9 + .1 * (i % 3), i % 2 == 0)
    # east
    for i in range(6):
        w = V1 - 1.8 - i * 2.9
        dine(k, U1 + 3.6 + (i % 2) * .8, w, 4, 'rattan', r.uniform(0, 40))
        if i % 2 == 0: shade(k, U1 + 4.4, w - 1.2, i + 1, i != 2, 'navy' if i == 4 else None, 1.7)
    with k.reuse('leaf'), k.lod(1):
        for w in (V1 - 1.0, V1 - 6.0, VM - 1.6, V0 + 1.0):
            with at(k, U1 + .7, w): impostor(k, 'pot3d', 1.5, 1.5, 3)
    for w in (VM + 2.6, VM - 2.4):
        with at(k, U1 + 2.0, w, 0, 90), k.lod(1), k.reuse('fix'):
            with k.using('dark'): k.box(-.03, -.03, 0, .03, .03, .9, skip='-z'); k.box(-.35, -.03, .9, .35, .03, 1.45)
            with k.using('menu1'): k.quad((-.32, -.04, .93), (.32, -.04, .93), (.32, -.04, 1.42), (-.32, -.04, 1.42), tuv=[(0, 0), (1, 0), (1, 1), (0, 1)])
    # festoon lights round the east terrace and along the south edge
    posts = [(U1 + 7.5, V1 + 1.5), (U1 + 7.5, VM), (U1 + 7.5, V0), (U1 + 7.5, V0 - 8), (U1 + 7.5, V0 - 16)]
    with k.using('dark'), k.lod(1), k.reuse('fix'):
        for u, w in posts: block(k, u - .04, w - .04, 0, u + .04, w + .04, 3.4, skip='-z')
    with k.lod(1):
        for (u0, w0), (u1, w1) in zip(posts, posts[1:]): festoon(k, (u0, -w0, 3.3), (u1, -w1, 3.3), 'dark', 'bulb', .5, .8, 10)
        for u, w in posts[:3]: festoon(k, (u, -w, 3.3), (U1 + .1, -w + (1.5 if w > V1 else 0), 3.6), 'dark', 'bulb', .4, .8, 8)
        for i in range(3, 15, 2): festoon(k, (U0 + i * BAY, -V1 - .1, 3.0), (U0 + (i + 2) * BAY, -V1 - .1, 3.0), 'dark', 'bulb', .35, .8)
    k.light((U1 + 5, -VM, 3.0), 30, '#ffc27a', size=.5, spill=(.5, 10))
    # north
    for i in range(6):
        u = 22 + i * 4.6
        shade(k, u, V0 - 2.2, i + 2, i != 3, R=1.6); dine(k, u - .9, V0 - 2.2, 2); dine(k, u + .9, V0 - 2.0, 2, 'rattan')
    with k.reuse('leaf'), k.lod(1):
        for u in (24.3, 33.5, 42.7):
            with at(k, u, V0 - 4.6, 1.0): impostor(k, 'ring3d', .8, .85, 1, math.pi)
    for u in (CU + 5, CU - 5):
        for w in (CV[0], CV[1] - 2):
            with at(k, u, w), k.reuse('leaf'): bush(k, ['shrub0', 'shrub1'], (0, 0, .9), .6, .6, .4, 6, .9)
            with at(k, u, w), k.using('wood'), k.reuse('planter'): k.cbox(0, 0, 0, 1.2, 1.2, .6, skip='-z')
