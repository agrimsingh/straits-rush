"""Street-circuit hardware: relief charts, the game meshes that carry them, and the printed boards.

Run modules span x = 0..4 with the track face at z = 0 and the body toward -z.
"""
import math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from bake import Chart
from model import Model, Skin, local
from surf import Surf, ss, mix

CHARTS, MODELS = {}, {}
DENSITY = 1.4
NEUTRAL = (.5, .5, .5)
STEEL = ((.2, .205, .21), .5)
DARK = ((.03, .03, .032), .7)
L = 4.0


def chart(name, w, h, ppm, **kw):
    c = Chart(name, w, h, ppm * DENSITY, seed=sum(map(ord, name)) * 7 + len(CHARTS), **kw); CHARTS[name] = c; return c


def model(name, size, seed=3):
    m = Model(name, size, seed); MODELS[name] = m; return m


def arc(prof):
    P = np.array(prof, float); return np.r_[0, np.cumsum(np.linalg.norm(P[1:] - P[:-1], axis=1))]


def trims():
    T = {}
    c = chart('galv', 2, .5, 128, ao=.1); c.base('sheet', (.24, .25, .26), .45, .35, bump=.4, rv=.6); c.weather(.6, .08)
    c.put(ss(.66, .82, c.noise(.3)) * .35, (.24, .17, .11), .8); T['galv'] = Skin(c, 'metal')
    c = chart('steel', 2, .5, 128, ao=.1); c.base('sheet', (.07, .072, .076), .55, .5, bump=.5, rv=.6); c.weather(.6, .15)
    c.put(ss(.68, .8, c.noise(.12)) * .5, (.16, .09, .05), .85); T['steel'] = Skin(c, 'metal')
    c = chart('conc', 2, 1, 112, ao=.1); c.base('stone', (.36, .35, .33), .85, .8, bump=1.2); c.base('concrete', (.36, .35, .33), .85, .4, cov=.35)
    c.weather(1, .1); c.runoff(1, .8, .22); c.grime(0, .35, .35); T['conc'] = Skin(c)
    c = chart('rubberT', 1, .5, 96, ao=.1); c.base('rubber', (.035, .035, .036), .85, .8, bump=1.5); c.shade(1 + (c.noise(.3) - .5)); T['rubber'] = Skin(c)
    c = chart('paintT', 2, .5, 112, ao=.1); c.base('plaster', NEUTRAL, .55, .4, mask=1, bump=.5)
    c.weather(.8, .07); c.runoff(.5, .4, .12); T['paint'] = Skin(c, 'tint2')
    c = chart('lamp', .5, .25, 128, ao=.05); c.put(1, (.5, .5, .5), .4, 1); T['glow'] = Skin(c, 'glow')
    c = chart('hazard', 2, .5, 112, ao=.1); c.base('plaster', (.03, .03, .03), .65, .5)
    st = np.clip((.25 - np.abs(((c.x + c.y) / .5) % 1 - .5)) * .5 / c.px, 0, 1)
    c.put(c.wear(st, .08), (.6, .4, .06), .6); c.weather(.8, .12); T['hazard'] = Skin(c)
    return T

# ---------------------------------------------------------------- precast wall
# Section of a 4 m precast circuit barrier: near-vertical track face, chamfered top, sloping back.
WALL = [(0, -.3), (0, .14), (.06, .26), (.09, 1.0), (.13, 1.06), (.40, 1.06), (.45, 1.01), (.56, .3), (.62, .12), (.62, -.3)]
NOTCH = [(.8, 1.16), (2.84, 3.2)]


def wall_chart(name, wear):
    A = arc(WALL); top = A[5]; c = chart(name, L, top, 150, ao=.3, ground=.3)
    c.base('stone', NEUTRAL, .85, .9, mask=1, bump=1.4, scale=.8)
    g, _, n, _ = c.scan('concrete', 1.2); c.shade(1 + (g - 1) * (.18 + .15 * wear)); c.nrm += n * .4
    g2, _, _, _ = c.scan('plaster', 1.6); c.shade(1 + (g2 - 1) * .8)
    c.weather(1.2, .1)
    c.runoff(A[3], .9, .16 + .14 * wear, .07); c.runoff(A[3], .5, .12, .3)
    # Horizontal form line and a joint across the middle of the unit.
    seam = np.maximum(c.band(c.x - 2.0, .006), c.band(c.y - (A[2] + .4), .005) * .6); c.shade(1 - .28 * seam)
    c.grime(.3, .42 + .15 * wear, .42)
    c.rubber(int(2 + 6 * wear), .5, .95, (.6, 2.2), (.02, .06), .5)
    chip = ss(.06, 0, np.minimum(np.minimum(c.x, L - c.x), np.abs(c.y - A[4]))) * ss(.5, .6, c.noise(.1))
    c.put(chip * .8, (.22, .21, .19), .95, 0)
    for x in (1.0, 3.0):
        c.put(ss(.07, 0, np.abs(c.x - x) + (c.noise(.1, .4) - .5) * .08) * ss(A[3] - .5, A[3], c.y) * (c.y < A[3]) * .3 * wear, (.3, .2, .13), .9)
    c.floor(-.08)
    H = np.zeros_like(c.x)
    for x in (1.0, 3.0): H = np.maximum(H, c.rect(x - .12, A[4] + .08, x + .12, A[4] + .19))
    for x in (.5, 1.5, 2.5, 3.5): H = np.maximum(H, c.disc(x, 1.1, .022))
    c.put(H, (.04, .04, .04), .95, 0)
    e = np.minimum(c.x, L - c.x)
    c.shade(1 - .35 * ss(.12, .03, e))
    c.grid(np.minimum(0, (e - .05) * 1.5) - .07 * H - .006 * seam, 2)
    for x in (1.0, 3.0): c.tube((x - .09, A[4] + .135, -.03), (x + .09, A[4] + .135, -.03), .012, ((.1, .08, .07), .6))
    return c, A


def wall_body(m, sk, A, near, T):
    vm = np.minimum(A / A[5], 1); vm[6:] = [vm[3], vm[2], vm[1], vm[0]]
    if not near:
        idx = [0, 2, 3, 4, 5, 8, 9]
        m.loft([(.03, 0, 0), (L - .03, 1, 0)], [WALL[i] for i in idx], sk, vm[idx])
        m.loft([(-.05, 0, 0), (.05, .02, 0)], [(.05, -.1), (.13, 1.0), (.42, 1.0)], T['rubber']); return
    rings = [(.03, .008, .04), (.07, .018, 0), (L - .07, .982, 0), (L - .03, .992, .04)]
    m.loft(rings, WALL[1:9], sk, vm[1:9], crease=30, ao=[.8, .95, 1, 1, 1, 1, .8, .7])
    # Foot with real forklift notches.
    xs = [.03] + [x for n in NOTCH for x in n] + [L - .03]
    for i in range(0, 6, 2):
        a, b = xs[i], xs[i + 1]
        m.loft([(a, a / L, 0), (b, b / L, 0)], WALL[0:2], sk, vm[0:2], ao=[.6, .8])
        m.loft([(a, a / L, 0), (b, b / L, 0)], WALL[8:10], sk, vm[8:10])
    for a, b in NOTCH:
        m.quad((a, -.1, -.3), (b, -.1, -.3), (b, .14, -.3), (a, .14, -.3), T['rubber'], ao=.5)
        m.quad((a, .14, -.3), (b, .14, -.3), (b, .14, 0), (a, .14, 0), T['conc'], ao=.4)
        m.face([(a, -.1, 0), (a, -.1, -.3), (a, .14, -.3), (a, .14, 0)], (1, 0, 0), T['conc'], .5)
        m.face([(b, -.1, 0), (b, -.1, -.3), (b, .14, -.3), (b, .14, 0)], (-1, 0, 0), T['conc'], .5)
    # Joint filler and steel coupling.
    core = [(.06, -.1), (.14, 1.0), (.42, 1.0), (.58, -.1)]
    m.loft([(-.05, 0, 0), (.05, .03, 0)], core, T['rubber'], ao=[.6] * 4)
    m.box((-.14, 1.06, -.34), (.14, 1.08, -.2), T['steel'], 'd')


def walls(T):
    c, A = wall_chart('wall0', .2); c1, _ = wall_chart('wall1', .9); c2, _ = wall_chart('wall2', .5)
    for k, ch in enumerate((c, c1, c2)):
        sk = Skin(ch, 'tint')
        for lod in ('', '_far'):
            near = not lod
            wall_body(model(f'wall{k}{lod}', (L, 1.06, .62), k), sk, A, near, T)
            if k == 2: continue
            # The same unit faced almost full height by a sponsor board in a folded aluminium frame.
            m = model(f'faced{k}{lod}', (L, 1.08, .62), k)
            wall_body(m, sk, A, near, T)
            y0, y1, x0, x1 = .16, 1.0, .05, L - .05
            z = lambda y: .04 - .04 * (y - y0) / (y1 - y0)
            m.quad((x0, y0, z(y0)), (x1, y0, z(y0)), (x1, y1, z(y1)), (x0, y1, z(y1)), local('board'), n=(0, .05, .998), ao=(.85, .85, 1, 1))
            m.quad((x0, y1, z(y1)), (x1, y1, z(y1)), (x1, y1, -.14), (x0, y1, -.14), T['galv'])
            m.beam((x0 - .02, y1 + .025, z(y1) + .01), (x1 + .02, y1 + .025, z(y1) + .01), .05, .05, T['galv'])
            if near:
                m.quad((x0, y0, -.1), (x1, y0, -.1), (x1, y0, z(y0)), (x0, y0, z(y0)), T['steel'], ao=.5)
                for x, s in ((x0, -1), (x1, 1)): m.face([(x, y0, z(y0)), (x, y0, -.1), (x, y1, -.14), (x, y1, z(y1))], (s, 0, 0), T['steel'])
                for x in (1.6, 2.4): m.box((x - .04, y1, -.24), (x + .04, 1.085, 0), T['steel'], 'd')
    m = model('wallCap', (.1, 1.06, .62)); m.cap(0, WALL, T['conc'], 1); m.cap(0, WALL, T['conc'], -1)
    # Orange padded end cap, as at marshal gaps.
    c = chart('pad', 1.2, 1.1, 96, ao=.2, ground=0)
    c.base('rubber', (.6, .17, .03), .55, .3, bump=.6); c.grime(0, .4, .35); c.rubber(2, .3, .6, (.4, 1), (.03, .08), .4)
    f = (c.y / .275) % 1
    c.grid(.03 * np.sin(f * np.pi) + (c.noise(.4, .1) - .5) * .01, 2)
    c.shade(.8 + .2 * np.sin(f * np.pi))
    m = model('endCap', (.5, 1.1, .7))
    m.lathe((0, -.1, -.31), [(.36, 0), (.37, .6), (.36, 1.1), (.3, 1.2), (.01, 1.22)], Skin(c), 10, arc=(-math.pi / 2, math.pi / 2))


# ---------------------------------------------------------------- energy-absorbing blocks
GROOVES = (.4, .76)


def tec_profile(d0=0.0, H=1.12, D=.56):
    p = [(d0 + .04, -.05), (d0, .1)]
    for g in GROOVES:
        p += [(d0, g - .05), (d0 + .045, g - .015), (d0 + .045, g + .015), (d0, g + .05)]
    return p + [(d0, H - .08), (d0 + .03, H - .02), (d0 + .09, H), (d0 + D - .09, H), (d0 + D - .02, H - .03), (d0 + D, H - .1), (d0 + D, -.05)]


def tec(T):
    """One row of grooved blocks standing in front of the wall line, which stays at z = 0."""
    P = tec_profile(-.56); A = arc(P); W = 4 / 3
    for k in range(2):
        c = chart(f'tec{k}', W, A[-1], 110, ao=.2, ground=.05)
        c.base('rubber', NEUTRAL, .55, .25, mask=1, bump=.5, scale=.8)
        c.weather(.8, .07); c.grime(.05, .4, .38)
        c.rubber(2 + 3 * k, .3, .9, (.4, 1.2), (.03, .08), .45)
        e = np.minimum(c.x, W - c.x)
        h = .05 * ss(0, .12, e) + (c.noise(.5, .2, 3) - .5) * .006
        for g in GROOVES: h = h - .035 * np.exp(-((c.y - g - .05) / .03) ** 2)
        c.grid(h, 2)
        x = W / 2
        c.put(c.band(c.x - x, .016) * (c.y < A[13]), (.05, .05, .05), .8, 0)
        c.block(x - .03, .6, x + .03, .66, .07, .008, ((.25, .25, .26), .4))
        top = A[12] + .19
        c.put(c.rect(.2, top - .04, .45, top + .04), (.05, .05, .05), .8, 0)
    groove = [.7, .85] + [1, .6, .6, 1] * 2 + [1] * 7
    for lod in ('', '_far'):
        near = not lod
        for name, printed in (('tec', False), ('tecB', True)):
            m = model(name + lod, (L, 1.12, .56))
            for i in range(3):
                x0 = i * W; sk = Skin(CHARTS[f'tec{(i + 1) % 2}'], 'tint')
                if near:
                    r = [(x0 + .015, .01, .07), (x0 + .08, .06, 0), (x0 + W - .08, .94, 0), (x0 + W - .015, .99, .07)]
                    m.loft(r, P, sk, A / A[-1], crease=50, ao=groove)
                else:
                    idx = [0, 1, 10, 12, 13, 15]
                    m.loft([(x0, 0, 0), (x0 + W, 1, 0)], [P[j] for j in idx], sk, (A / A[-1])[idx])
            m.quad((0, 0, .3), (L, 0, .3), (L, 1.05, .3), (0, 1.05, .3), T['rubber'], ao=.4)
            if printed:
                m.quad((.3, .2, .575), (L - .3, .2, .575), (L - .3, 1.02, .575), (.3, 1.02, .575), local('board'), ao=(.85, .85, 1, 1))
    m = model('tecCap', (.1, 1.12, .56)); sk = Skin(CHARTS['tec0'], 'tint', (.1, .2, .6, 1.0))
    Q = [(-.56, -.05), (-.56, 1.04), (-.47, 1.12), (-.09, 1.12), (0, 1.04), (0, -.05)]
    m.cap(0, Q, sk, 1); m.cap(0, Q, sk, -1)


# ---------------------------------------------------------------- debris fence
FZ, F0, F1, CRANK, F2 = -.4, 1.06, 3.5, .5, 4.05


def post(m, T, x=0.0, near=True, y0=F0):
    """A galvanised post at each wall joint, with the top cranked over the track."""
    z = FZ - .05
    if not near:
        m.beam((x, y0, z), (x, F1, z), .08, .07, T['galv'])
        m.beam((x, F1, z), (x, F2, z + CRANK), .07, .06, T['galv']); return
    m.beam((x, y0, z), (x, F1 + .03, z), .09, .08, T['galv'])
    m.beam((x, F1, z), (x, F2 + .02, z + CRANK), .075, .065, T['galv'], caps=True)
    m.box((x - .12, y0, z - .08), (x + .12, y0 + .03, z + .1), T['steel'], 'd')
    for y in (1.7, 2.6, 3.4): m.box((x - .08, y - .025, z + .03), (x + .08, y + .025, FZ + .02), T['steel'], 'b')


def fence(T):
    for lod in ('', '_far'):
        near = not lod
        for name in ('fence', 'fenceB', 'fenceP', 'fenceM'):
            m = model(name + lod, (L, F2, .6))
            post(m, T, 0, near)
            m.tube((0, F2, FZ + CRANK), (L, F2, FZ + CRANK), .022, T['galv'], 5 if near else 3)
            if near:
                m.tube((0, F1, FZ), (L, F1, FZ), .02, T['galv'], 4)
                for y in (1.7, 2.6): m.tube((0, y, FZ + .01), (L, y, FZ + .01), .011, T['galv'], 3)
            if name == 'fenceB':
                # Vinyl banner tied to the track side of the mesh, bellying between its ties.
                y0, y1, x0, x1 = 1.35, 2.45, .1, L - .1
                N, M = (8, 3) if near else (1, 1)
                def P(i, j):
                    u, v = i / N, j / M
                    b = .03 * math.sin(math.pi * ((u * 4) % 1)) * math.sin(math.pi * v) + .02 * math.sin(math.pi * v)
                    return (x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, FZ + .06 + b)
                def Nn(i, j):
                    u, v = i / N, j / M
                    a = np.array([-.2 * math.cos(math.pi * ((u * 4) % 1)) * math.sin(math.pi * v), -.15 * math.cos(math.pi * v), 1]); return a / np.linalg.norm(a)
                for i in range(N):
                    for j in range(M):
                        q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                        m.quad(*[P(*k) for k in q], local('board'), [(a / N, b / M) for a, b in q], ns=[Nn(*k) for k in q])
                m.quad((x1, y0, FZ + .04), (x0, y0, FZ + .04), (x0, y1, FZ + .04), (x1, y1, FZ + .04), T['steel'], ao=.6)
                m.beam((x0, y1 + .03, FZ + .06), (x1, y1 + .03, FZ + .06), .05, .06, T['galv'])
            if name in ('fenceM', 'fenceP'):
                # Red marker plate on the post.
                m.box((-.15, 2.5, FZ + .02), (.15, 2.9, FZ + .06), T['paint'], 'b')
            if name == 'fenceM':
                # Light signal panel.
                m.box((2.9, 2.7, FZ + .02), (3.6, 3.4, FZ + .14), T['steel'], 'b')
                m.quad((2.97, 2.77, FZ + .145), (3.53, 2.77, FZ + .145), (3.53, 3.33, FZ + .145), (2.97, 3.33, FZ + .145), Skin(CHARTS['signal'], 'glow'))
    m = model('fenceMesh', (L, F2, .6))
    m.quad((0, F0, FZ), (L, F0, FZ), (L, F1, FZ), (0, F1, FZ), local('mesh', (0, F0, L, F1)))
    m.quad((0, F1, FZ), (L, F1, FZ), (L, F2, FZ + CRANK), (0, F2, FZ + CRANK), local('mesh', (0, F1, L, F1 + .75)))
    m = model('post', (.3, F2, .6)); post(m, T)
    # Contact shade along the foot.
    m = model('shade', (L, .1, 1))
    m.quad((0, 0, -.1), (0, 0, 1.0), (L, 0, 1.0), (L, 0, -.1), local('shade'), ((0, 0), (0, 1), (1, 1), (1, 0)))


def signal():
    c = chart('signal', .56, .56, 120, ao=.05)
    c.put(1, (.02, .02, .02), .4, 0)
    g = (np.hypot((c.x / .04) % 1 - .5, (c.y / .04) % 1 - .5) < .38).astype(np.float32)
    d = np.abs(c.x - .28) * .5 - (c.y - .28)
    c.mask = (g * (np.abs(d) < .07) * (np.abs(c.x - .28) < .2)).astype(np.float32)


# ---------------------------------------------------------------- race cues
def cues(T):
    """Framed chevron board and braking board, centred on x = 0 with the face at z = 0."""
    for name, W, H in (('chev', 3.6, .9), ('brake', .85, .85)):
        m = model(name, (W, H, .1)); w = W / 2; y0 = 1.4
        m.quad((-w, y0, .012), (w, y0, .012), (w, y0 + H, .012), (-w, y0 + H, .012), local('cue'))
        m.box((-w - .06, y0 - .06, -.08), (w + .06, y0 + H + .06, 0), T['steel'], ao=1)
        for x in ((-w * .6, w * .6) if W > 2 else (0,)):
            m.beam((x, .9, -.12), (x, y0 + H * .8, -.12), .07, .07, T['galv'])
        if W > 2:
            m.box((-.12, y0 + H + .06, -.1), (.12, y0 + H + .1, .04), T['steel'])
            m.lathe((0, y0 + H + .1, -.03), [(.09, 0), (.09, .1), (.06, .16), (.01, .17)], T['glow'], 8)


# ---------------------------------------------------------------- bridge parapet
def parapet(T):
    """Pale cast parapet of a bridge deck, with a reflector on its coping."""
    P = [(0, -.5), (0, .14), (.12, .32), (.18, .88), (.22, .92), (.48, .92), (.52, .88), (.56, -.6)]
    A = arc(P)
    c = chart('para', L, A[5], 128, ao=.25, ground=.5)
    c.base('stone', NEUTRAL, .85, .8, mask=1, bump=1.2, scale=.8)
    g, _, n, _ = c.scan('concrete', 1.2); c.shade(1 + (g - 1) * .2); c.nrm += n * .4
    c.weather(1.2, .1); c.runoff(A[3], .7, .28, .06); c.grime(.5, .4, .4)
    c.rubber(3, .7, 1.1, (.6, 2), (.02, .05), .45)
    e = np.minimum(c.x, L - c.x)
    c.grid(np.minimum(0, (e - .03) * 1.5) - .005 * c.band(c.x - 2, .006), 2)
    sk = Skin(c, 'tint'); vm = np.minimum(A / A[5], 1); vm[6:] = [vm[3], vm[0]]
    for lod in ('', '_far'):
        near = not lod
        for name in ('para', 'paraB'):
            m = model(name + lod, (L, .92, .56))
            if near: m.loft([(.02, .005, .03), (.05, .012, 0), (L - .05, .988, 0), (L - .02, .995, .03)], P, sk, vm, crease=30, ao=[.6, .75, .95, 1, 1, 1, 1, .6])
            else:
                idx = [0, 1, 2, 3, 6, 7]; m.loft([(.02, 0, 0), (L - .02, 1, 0)], [P[i] for i in idx], sk, vm[idx])
            m.loft([(-.04, 0, 0), (.04, .03, 0)], [(.05, -.2), (.24, .88), (.5, .88)], T['rubber'])
            if name == 'para': m.quad((1.92, .76, -.165), (2.08, .76, -.165), (2.08, .83, -.172), (1.92, .83, -.172), T['glow'])
            else:
                m.quad((.12, .2, .02), (L - .12, .2, .02), (L - .12, .88, .02), (.12, .88, .02), local('board'), ao=(.85, .85, 1, 1))
                m.quad((.12, .9, .02), (L - .12, .9, .02), (L - .12, .9, -.22), (.12, .9, -.22), T['galv'])
                m.beam((.1, .9, .03), (L - .1, .9, .03), .05, .05, T['galv'])
                if near:
                    for x, sg in ((.12, -1), (L - .12, 1)): m.face([(x, .2, .02), (x, .2, -.1), (x, .88, -.22), (x, .88, .02)], (sg, 0, 0), T['steel'])


# ---------------------------------------------------------------- divider
def divider(T):
    """Low precast divider under a grind rail, capped by a flat steel grinding edge. Centred on z = 0."""
    S = 2.5
    c = chart('spine', S, .6, 128, ao=.15, ground=0)
    c.base('stone', NEUTRAL, .85, .9, mask=1, bump=1.2, scale=.8)
    g, _, _, _ = c.scan('concrete', 1.0); c.shade(1 + (g - 1) * .25)
    c.weather(1, .1); c.grime(0, .3, .4); c.rubber(3, .2, .5, (.5, 1.5), (.02, .05), .5)
    e = np.minimum(c.x, S - c.x)
    c.grid(np.minimum(0, (e - .03) * 1.5), 2)
    sk = Skin(c, 'tint')
    # y runs 0..1 and is scaled to the rail height.
    H = [(.4, -.3), (.4, .2), (.36, .3), (.27, .42), (.16, .92), (.12, 1.0)]
    P = [(-d, y) for d, y in H] + H[::-1]
    vm = [0, .3, .4, .5, 1, 1] + [1, 1, .5, .4, .3, 0]; ao = [.6, .8, .95, .9, 1, 1]; ao = ao + ao[::-1]
    for lod in ('', '_far'):
        near = not lod
        for name in ('spine', 'spineE'):
            m = model(name + lod, (S, 1, .8))
            r = [(.015, 0, .025), (.04, .02, 0), (S - .04, .98, 0), (S - .015, 1, .025)] if near else [(.01, 0, 0), (S - .01, 1, 0)]
            m.loft(r, P, T['hazard'] if name == 'spineE' else sk, vm, crease=30, ao=ao)
            if near: m.loft([(-.04, 0, 0), (.04, .03, 0)], [(-.36, 0), (-.12, .9), (.12, .9), (.36, 0)], T['rubber'])
        # Steel cap in true metres around the rail axis, with a lit dash of the traversal cue.
        m = model('head' + lod, (S, .1, .2))
        m.loft([(0, 0, 0), (S, 1, 0)], [(-.1, -.07), (-.08, 0), (.08, 0), (.1, -.07)], T['galv'])
        for s in (-1, 1):
            m.face([(.85, -.055, s * .1), (1.65, -.055, s * .1), (1.65, -.025, s * .092), (.85, -.025, s * .092)], (0, .3, s), T['glow'])
        m.face([(.85, .006, -.025), (1.65, .006, -.025), (1.65, .006, .025), (.85, .006, .025)], (0, 1, 0), T['glow'])
    m = model('spineCap', (.1, 1, .8))
    m.cap(0, P, T['hazard'], 1); m.cap(0, P, T['hazard'], -1)
    m.face([(.01, .95, -.1), (.01, .95, .1), (.01, 1.15, .08), (.01, 1.15, -.08)], (1, 0, 0), T['glow'])
    m = model('beacon', (.2, .2, .2))
    m.lathe((0, 0, 0), [(.1, 0), (.1, .05), (.08, .05)], T['steel'], 8)
    m.lathe((0, .05, 0), [(.08, 0), (.08, .08), (.05, .13), (.01, .14)], T['glow'], 8)
    m = model('shade2', (S, .1, 2))
    for s in (-1, 1):
        q = [(0, 0, s * .38), (S, 0, s * .38), (S, 0, s * 1.0), (0, 0, s * 1.0)]
        m.quad(*q, local('shade'), ((0, 0), (1, 0), (1, 1), (0, 1)))


# ---------------------------------------------------------------- printed boards
FONTS = ['/System/Library/Fonts/Supplemental/', '/usr/share/fonts/truetype/dejavu/']


def font(name, size):
    for d in FONTS:
        p = os.path.join(d, name)
        if os.path.exists(p): return ImageFont.truetype(p, size)
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',):
        if os.path.exists(p): return ImageFont.truetype(p, int(size * .8))
    return ImageFont.load_default(size)


COND = 'DIN Condensed Bold.ttf'
# Invented sponsors: name, ground, ink, accent, typeface, emblem, tag.
SPONSORS = [
    ('TIDEWELL', '#23468f', '#f4f4f0', '#9cc4f0', COND, 'wave', ''),
    ('SQUALL', '#1c5a3c', '#f0ecdf', '#d0b060', 'Georgia Bold.ttf', 'ring', 'GRAND PRIX PARTNER'),
    ('NINEKNOT', '#9c2228', '#f6f2ea', '#f6f2ea', 'Arial Bold Italic.ttf', 'knot', ''),
    ('BANDEKO', '#d2a420', '#1c1c1c', '#1c1c1c', COND, 'bars', ''),
    ('LUMIRAH', '#1b2a55', '#ecd8a4', '#ecd8a4', COND, 'star', 'AIRWAYS'),
    ('TEKTALA', '#e4e2dc', '#1c3270', '#c8382c', COND, 'clock', 'OFFICIAL TIMEKEEPER'),
    ('OLLA FUEL', '#e6e4de', '#b81c22', '#e0a818', COND, 'drop', ''),
    ('PALMWRIGHT', '#1f6a48', '#f4f4f0', '#e8c850', 'Trebuchet MS Bold Italic.ttf', 'leaf', ''),
    ('SAMPAN AIR', '#dcdcd8', '#18263c', '#1c8498', 'Arial Bold.ttf', 'wing', ''),
    ('HALVARA', '#2a6c80', '#f4f4f0', '#f4f4f0', COND, 'bars', ''),
    ('CORVANTA', '#6e2230', '#f0e6d8', '#f0e6d8', COND, 'ring', ''),
    ('STRAITLINE', '#26282c', '#eceae4', '#e0702a', COND, 'cheq', ''),
]


def emblem(d, kind, x, y, r, col, bg):
    w = max(4, int(r * .16))
    if kind == 'wave':
        for k in (-1, 0, 1): d.line([(x - r + i * r / 10, y + k * r * .5 + math.sin(i / 3.2) * r * .16) for i in range(21)], fill=col, width=w)
    elif kind == 'ring':
        d.ellipse((x - r, y - r, x + r, y + r), outline=col, width=w); d.ellipse((x - r * .45, y - r * .45, x + r * .45, y + r * .45), fill=col)
    elif kind == 'knot':
        d.ellipse((x - r, y - r * .6, x + r * .2, y + r * .6), outline=col, width=w); d.ellipse((x - r * .2, y - r * .6, x + r, y + r * .6), outline=col, width=w)
    elif kind == 'bars':
        for k in range(3):
            a = x - r + k * r * .65; d.polygon([(a, y + r * .8), (a + r * .4, y + r * .8), (a + r * .8, y - r * .8), (a + r * .4, y - r * .8)], fill=col)
    elif kind == 'star':
        d.polygon([(x + math.cos(i * math.pi / 4) * r * (1 if i % 2 == 0 else .3), y + math.sin(i * math.pi / 4) * r * (1 if i % 2 == 0 else .3)) for i in range(8)], fill=col)
    elif kind == 'clock':
        d.ellipse((x - r, y - r, x + r, y + r), outline=col, width=w); d.line([(x, y - r * .6), (x, y), (x + r * .45, y + r * .2)], fill=col, width=w)
    elif kind == 'cup':
        d.polygon([(x - r * .7, y - r * .5), (x + r * .5, y - r * .5), (x + r * .3, y + r * .8), (x - r * .5, y + r * .8)], fill=col); d.arc((x + r * .1, y - r * .4, x + r, y + r * .4), -90, 90, fill=col, width=w)
    elif kind == 'drop':
        d.ellipse((x - r * .65, y - r * .2, x + r * .65, y + r), fill=col); d.polygon([(x, y - r), (x - r * .6, y + r * .2), (x + r * .6, y + r * .2)], fill=col)
    elif kind == 'leaf':
        d.pieslice((x - r, y - r, x + r * 1.6, y + r * 1.6), 180, 270, fill=col); d.pieslice((x - r * 1.6, y - r * 1.6, x + r, y + r), 0, 90, fill=col)
    elif kind == 'wing':
        for k in range(3): d.polygon([(x - r + k * r * .3, y - r * .7 + k * r * .5), (x + r, y - r * .7 + k * r * .5), (x + r * .7, y - r * .4 + k * r * .5), (x - r * .8 + k * r * .3, y - r * .4 + k * r * .5)], fill=col)
    elif kind == 'arc':
        d.arc((x - r, y - r, x + r, y + r), 150, 390, fill=col, width=w * 2); d.ellipse((x - r * .3, y - r * .3, x + r * .3, y + r * .3), fill=col)
    elif kind == 'cheq':
        s = r / 2
        for i in range(4):
            for j in range(4):
                if (i + j) % 2: d.rectangle((x - r + i * s, y - r + j * s, x - r + (i + 1) * s, y - r + (j + 1) * s), fill=col)


BW, BH = 1024, 256


def prints():
    """Sixteen cells in a 2 x 8 grid, row 0 at the bottom: twelve sponsors, two chevrons and braking boards."""
    out = np.zeros((BH * 8, BW * 2, 3), np.float32)
    for i in range(16):
        if i < 12:
            name, bg, fg, acc, face, em, tag = SPONSORS[i]
            im = Image.new('RGB', (BW, BH), bg); d = ImageDraw.Draw(im)
            size = (200 if face == COND else 140) - (30 if tag else 0)
            f = font(face, size)
            while d.textlength(name, font=f) > 720: size -= 4; f = font(face, size)
            tw = d.textlength(name, font=f); r = 54; total = tw + 2 * r + 34; x0 = (BW - total) / 2
            if i % 4 == 1 or i == 11: d.rectangle((0, BH - 24, BW, BH - 12), fill=acc)
            emblem(d, em, x0 + r, BH / 2, r, acc, bg)
            cy = BH / 2 - (16 if tag else 0) + (14 if face == COND else 0)
            d.text((x0 + 2 * r + 34, cy), name, font=f, fill=fg, anchor='lm')
            if tag: d.text((x0 + 2 * r + 38, BH - 52), ' '.join(tag), font=font('Arial Bold.ttf', 24), fill=acc, anchor='lm')
        elif i < 14:
            im = Image.new('RGB', (BW, BH), '#c0181c'); d = ImageDraw.Draw(im)
            for k in range(5):
                x = 60 + k * 200
                pts = [(x, 24), (x + 70, 24), (x + 150, 128), (x + 70, 232), (x, 232), (x + 80, 128)]
                d.polygon([(BW - a, b) if i == 12 else (a, b) for a, b in pts], fill='#f4f2ec')
        elif i == 14:
            im = Image.new('RGB', (BW, BH), '#eeeeea'); d = ImageDraw.Draw(im)
            for k, t in enumerate(('150', '100', '50')): d.text((128 + k * 256, 140), t, font=font(COND, 170), fill='#141414', anchor='mm')
        else:
            im = Image.new('RGB', (BW, BH), '#d86a1c'); d = ImageDraw.Draw(im)
            for k in range(8): d.polygon([(k * 160 - 100, BH), (k * 160 - 20, BH), (k * 160 + 100, 0), (k * 160 + 20, 0)], fill='#f0eee8')
        a = np.asarray(im, np.float32)[::-1] / 255
        a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4) * .8
        s = Surf(4, 1, 256, seed=100 + i)
        s.col = a.astype(np.float32)
        g, _, _, _ = s.scan('plaster', 1.5); s.shade(1 + (g - 1) * .25); s.grit = g - 1
        s.weather(1.5, .06)
        # Soft creases of stretched vinyl.
        s.shade(1 + (s.noise(.25, .9, 3) - .5) * .16)
        if i < 12:
            s.grime(0, .35, .35); s.runoff(1, .5, .12, .1)
            s.rubber(1 + i % 3, .15, .45, (.5, 1.6), (.02, .05), .35)
            s.shade(1 - .3 * ss(.025, 0, s.edge()))
            for x in (.12, 2.0, 3.88):
                for y in (.08, .92): s.put(s.disc(x, y, .012), (.2, .2, .2))
        else: s.grime(0, .2, .12)
        out[(i // 2) * BH:(i // 2 + 1) * BH, (i % 2) * BW:(i % 2 + 1) * BW] = np.sqrt(np.clip(s.col, 0, 1))
    return out


import more  # noqa: E402  (more and impact build on the helpers above)
import impact  # noqa: E402


def build():
    T = trims(); signal()
    walls(T); tec(T); fence(T); cues(T); parapet(T); divider(T)
    more.build(T); impact.build(T)
    return CHARTS, MODELS
