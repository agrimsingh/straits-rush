"""Baked Customs House. Run with hero/baked/tools/run.py old-customs-house ..."""
import math, os
import bpy
import art, rooms, house as H, extras as X
from house import U0, U1, V0, V1, VM, TU, OUT, TOP, CAB, P, side

_l = math.hypot(61.3, 3.2)
rect = lambda u0, v0, u1, v1: [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)]
SITE = dict(id='old-customs-house', replaces=['w395113920', 'w406900756'], origin=(19.5, 40.5), axis=(61.3 / _l, 3.2 / _l), ground=4.0, seed=1969, range=900,
            hdri='kloofendal_48d_partly_cloudy_puresky',
            sources=['LeafSet024', 'potted_plant_02', 'potted_plant_04', 'lifebuoy', 'wine_bottles_01', 'bar_chair_round_01', 'dining_chair_02', 'modern_arm_chair_01'],
            collision=[(rect(U0, V0, U1, V1), -2, 12), (rect(TU - 1.5, VM - 1.5, TU + 1.5, VM + 1.5), -2, 23), (rect(X.CU - 3.1, X.CV[1] - 3.1, X.CU + 3.1, V0), -2, 5)])
GRADE = {f'up{i}{on}': ((.6, .7, .75), .6 if on else .2) for i in range(6) for on in (0, 1)}
GRADE.update(mirror=((.7, .75, .9), .6), cabglass=((.5, .55, .6), .7), fan=((1.5, 1.7, 1.3), 1.5), shrub0=((1.2, 1.3, 1.1), 1), shrub1=((1.2, 1.3, 1.1), 1),
             bloom=((.9, 1.2, .9), 1), trail=((.8, 1.1, .8), 1), pot3d=((.6, .75, .55), 1), bulb=((.5, .5, .5), 1), goldc=((1, 1, 1), .35), menu1=((.7, .7, .7), .4), menu2=((.8, .8, .8), .3))
GAIN = dict(night=1.6, emit=.7, bounce=1.5, surface=2048, ambient=1024, grade=GRADE)
TUNE = dict(night=1.0, day=.3, bounce=1.5, sky=.5, envMax=4, maxSize=4096)


def env():
    f = f'{art.OUT}/env.png'
    return f if os.path.exists(f) else None


def far(k):
    """LOD2: boxes carrying the full model projected onto them."""
    def shell(u0, v0, u1, v1, z0, z1, out=1., depth=3.):
        c = [(u0, v1), (u1, v1), (u1, v0), (u0, v0)]
        with k.relief(out, depth, 'far'), k.hull(), k.lod(4), k.using('far'):
            for i in range(4):
                with side(k, c[i], c[(i + 1) % 4]): k.rect(0, z0, math.dist(c[i], c[(i + 1) % 4]), z1)
            X.slab(k, u0, v0, u1, v1, z1)
    shell(U0, V0, U1, V1, 0, TOP - .1, .4, 2.5)
    shell(X.SA, X.SC, X.SB, X.SD, TOP - .1, X.SH, .5, 1.5)
    shell(U0 - 2.6, V0 + 1.7, U0, V1 - 1.7, 0, X.SH, 1.2, 1.)
    shell(X.CU - 3.1, X.CV[1] - 3.1, X.CU + 3.1, V0, 0, 4.5, .3, 7.)
    shell(X.CU - X.CR, X.CV[2] - X.CR, X.CU + X.CR, X.CV[0] + X.CR, 5.2, 5.65, .3, .8)
    with k.relief(.6, 1.5, 'far'), k.hull(), k.lod(4), k.using('far'):
        k.cyl(TU, -VM, 1.5, 0, CAB, 8, cap=False)
        k.lathe([(1.5, CAB), (3.5, CAB), (3.85, CAB + 1.4), (4.4, CAB + 4.1), (.1, CAB + 4.6)], 8, TU, -VM, a0=0, a1=360, smooth=False)
        k.cyl(X.CU, -X.CV[2], .6, 0, 5.2, 4, cap=False)


def build(k):
    rooms.materials(k); H.glazing_views(k); H.sign_mats(k)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k.ground = [P(-40, 21.5), P(71, 21.5), P(71, -37), P(-40, -37)]
    with side(k, (U0, V1 - OUT), (U1, V1 - OUT)): H.long_side(k, *H.SOUTH, 0, {5, 6, 9, 14}, corner=(14, 15))
    with side(k, (U1, V0 + OUT), (U0, V0 + OUT)): H.long_side(k, *H.NORTH, 2, {1, 2, 6, 7, 11}, corner=(0, 1))
    H.east_end(k); H.west_end(k); H.tower(k)
    X.rooftop(k); X.canopies(k); X.terrace(k)
    k.caster(U0 + .3, -(V1 - .3), 0, U1 - .3, -(V0 + .3), TOP - .2)
    k.caster(TU - 1.2, -VM - 1.2, 0, TU + 1.2, -VM + 1.2, CAB)
    k.caster(TU - 3, -VM - 3, CAB + .2, TU + 3, -VM + 3, CAB + 4)
    far(k)


def context(k):
    """Ground and water for Cycles previews."""
    k.material('cground', '#8f8c86', .8); k.material('cwater', '#3c4a40', .15)
    with k.using('cground'):
        X.block(k, -60, -5.5, -3, 71, 21.5, -.01, skip='-z'); X.block(k, 46.5, -37, -3, 71, -5.5, -.01, skip='-z')
    with k.using('cwater'): X.slab(k, -800, -800, 800, 800, -3)
