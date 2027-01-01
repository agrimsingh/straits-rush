"""Further hardware for the later stretches: crisp energy-absorbing blocks, a warning mast, straight and
gated fence bays and a plainer cast wall."""
import numpy as np
from kit import CHARTS, F0, F1, F2, FZ, CRANK, L, NEUTRAL, WALL, arc, chart, model, post, wall_body
from model import Skin, local
from surf import ss

BW, BH, BD = 1.5, 1.16, .56
G3 = (.33, .6, .87)


def block_profile(d0=0.0, H=BH, D=BD):
    p = [(d0 + .03, -.05), (d0, .06)]
    for g in G3: p += [(d0, g - .035), (d0 + .035, g - .012), (d0 + .035, g + .012), (d0, g + .035)]
    return p + [(d0, H - .05), (d0 + .015, H - .012), (d0 + .05, H), (d0 + D - .05, H), (d0 + D - .012, H - .015), (d0 + D, H - .05), (d0 + D, -.05)]


def blocks(T):
    """Single 1.5 m blocks with flat faces and three narrow grooves, so the game can mix colours block by block.
    The back of the block lies on z = 0."""
    P = block_profile(-BD); A = arc(P); n = len(P); top = n - 5
    for k in range(3):
        c = chart(f'blk{k}', BW, A[top + 1], 120, ao=.15, ground=.05)
        c.base('rubber', NEUTRAL, .5, .2, mask=1, bump=.4, scale=.8)
        c.weather(.7, .06); c.grime(.05, .35 + .1 * k, .35)
        c.rubber((1, 4, 2)[k], .2, .8, (.5, 1.4), (.02, .07), .5)
        e = np.minimum(c.x, BW - c.x)
        h = .025 * ss(0, .04, e)
        for i in range(3): h = h - .03 * np.exp(-((c.y - (A[3 + 4 * i] + A[4 + 4 * i]) / 2) / .02) ** 2)
        # Shallow moulded recess in each rib.
        for y in (.2, .47, .74, 1.02): h = h - .005 * c.rect(.15, y - .05, BW - .15, y + .05)
        c.grid(h, 2)
        c.shade(1 - .3 * ss(.05, 0, e))
        c.put(c.band(c.x - BW / 2, .02) * (c.y < A[top + 1]), (.04, .04, .04), .8, 0)
        c.block(BW / 2 - .035, .7, BW / 2 + .035, .78, .04, .006, ((.3, .3, .31), .4))
        t = A[top] + .23
        for x in (.3, 1.2): c.put(c.rect(x - .1, t - .035, x + .1, t + .035), (.05, .05, .05), .8, 0)
    ao = [.7, .9] + [1, .55, .55, 1] * 3 + [1, 1, 1, 1, .9, .8, .6]
    vm = np.minimum(A / A[top + 1], 1); vm[-1] = .3
    for lod in ('', '_far'):
        for k in range(3):
            sk = Skin(CHARTS[f'blk{k}'], 'tint'); m = model(f'blk{k}{lod}', (BW, BH, BD), k)
            if not lod:
                m.loft([(.008, .005, .03), (.035, .023, 0), (BW - .035, .977, 0), (BW - .008, .995, .03)], P, sk, vm, crease=35, ao=ao)
                Q = [(-BD, -.05), (-BD, BH - .05), (-BD + .05, BH), (-.05, BH), (0, BH - .05), (0, -.05)]
                end = Skin(CHARTS[f'blk{k}'], 'tint', (.1, .0, .66, 1.2))
                m.cap(.012, Q, end, -1); m.cap(BW - .012, Q, end, 1)
            else:
                idx = [0, 1, 14, 16, 17, 20]
                m.loft([(0, 0, 0), (BW, 1, 0)], [P[j] for j in idx], sk, vm[idx])
        # Rear row, seen over and behind the front one.
        m = model('blkR' + lod, (BW, 1.3, .5)); sk = Skin(CHARTS['blk0'], 'tint2', (.05, .2, 1.45, 1.2))
        R = [(-.02, .5), (-.02, 1.25), (.03, 1.3), (.45, 1.3), (.5, 1.25), (.5, -.05)]
        m.loft([(.01, 0, 0), (BW - .01, 1, 0)], R, sk, [0, .6, .65, .95, 1, .3], crease=35, ao=[.6, 1, 1, 1, .9, .6])
        if not lod: m.cap(.01, R, sk, -1); m.cap(BW - .01, R, sk, 1)
        # Banner stretched over three blocks.
        m = model('blkB' + lod, (3 * BW, BH, BD))
        m.quad((.12, .18, BD + .012), (3 * BW - .12, .18, BD + .012), (3 * BW - .12, 1.08, BD + .012), (.12, 1.08, BD + .012), local('board'), ao=(.85, .85, 1, 1))
        if not lod:
            for x in (.1, 3 * BW - .1): m.box((x - .02, .15, BD), (x + .02, 1.11, BD + .025), T['rubber'], 'b')


def cushion(T):
    """Warning lamp on a mast behind the crash cushion of a fork."""
    m = model('mast', (.4, 2.2, .4))
    m.tube((0, 1.0, 0), (0, 1.9, 0), .05, T['steel'], 6)
    m.lathe((0, 1.9, 0), [(.13, 0), (.13, .14), (.08, .22), (.01, .24)], T['glow'], 8)


def fences(T):
    for lod in ('', '_far'):
        near = not lod
        # Straight bay for under a deck.
        m = model('fenceS' + lod, (L, F1, .6)); z = FZ - .05
        m.beam((0, F0, z), (0, F1 + .05, z), .09, .08, T['galv'], caps=near)
        m.tube((0, F1, FZ), (L, F1, FZ), .025, T['galv'], 5 if near else 3)
        if near:
            m.box((-.12, F0, z - .08), (.12, F0 + .03, z + .1), T['steel'], 'd')
            for y in (1.7, 2.6): m.tube((0, y, FZ + .01), (L, y, FZ + .01), .011, T['galv'], 3)
        # Bay with a framed marshal gate and a raking stay.
        m = model('fenceG' + lod, (L, F2, 1.4)); post(m, T, 0, near)
        m.tube((0, F2, FZ + CRANK), (L, F2, FZ + CRANK), .022, T['galv'], 5 if near else 3)
        x0, x1, y1 = 1.3, 2.7, 3.1
        for x in (x0, x1): m.beam((x, F0, FZ), (x, y1, FZ), .07, .06, T['galv'])
        for y in (F0 + .05, y1): m.beam((x0, y, FZ), (x1, y, FZ), .07, .06, T['galv'])
        m.box((x1 - .2, 1.9, FZ + .02), (x1 - .05, 2.1, FZ + .07), T['paint'], 'b')
        if near:
            m.tube((0, F1, FZ), (L, F1, FZ), .02, T['galv'], 4)
            m.beam((x0, F0 + .05, FZ), (x1, y1, FZ), .04, .04, T['galv'])
            for y in (1.7, 2.6):
                m.tube((0, y, FZ + .01), (x0, y, FZ + .01), .011, T['galv'], 3); m.tube((x1, y, FZ + .01), (L, y, FZ + .01), .011, T['galv'], 3)
            for y in (1.5, 2.7): m.box((x0 - .06, y, FZ - .04), (x0 + .06, y + .14, FZ + .05), T['steel'])
        m = model('stay' + lod, (.2, 3, 1.4))
        m.tube((0, 2.9, FZ - .1), (0, -.2, FZ - 1.2), .035, T['galv'], 5 if near else 3)
    m = model('fenceSMesh', (L, F1, .6))
    m.quad((0, F0, FZ), (L, F0, FZ), (L, F1, FZ), (0, F1, FZ), local('mesh', (0, F0, L, F1)))
    m = model('postS', (.3, F1, .6)); m.beam((0, F0, FZ - .05), (0, F1 + .05, FZ - .05), .09, .08, T['galv'], caps=True)


def cast(T):
    """Plainer, freshly cast units with one tie hole each side, as on Raffles Boulevard."""
    A = arc(WALL)
    for k in range(2):
        c = chart(f'cast{k}', L, A[5], 130, ao=.3, ground=.3)
        c.base('precast' if k else 'stone', NEUTRAL, .85, .6, mask=1, bump=1.0, scale=.8)
        g, _, n, _ = c.scan('concrete', 1.2); c.shade(1 + (g - 1) * .15); c.nrm += n * .3
        c.weather(1.4, .08); c.runoff(A[3], .7, .12 + .08 * k, .1); c.grime(.3, .35, .35)
        c.rubber(1 + 2 * k, .5, .9, (.6, 2), (.02, .05), .4)
        c.floor(-.08)
        H = np.zeros_like(c.x)
        for x in (.9, 3.1): H = np.maximum(H, c.disc(x, .95, .025))
        c.put(H, (.04, .04, .04), .95, 0)
        e = np.minimum(c.x, L - c.x); c.shade(1 - .35 * ss(.1, .03, e))
        c.grid(np.minimum(0, (e - .05) * 1.5) - .07 * H, 2)
        for lod in ('', '_far'): wall_body(model(f'cast{k}{lod}', (L, 1.06, .62), k + 5), Skin(c, 'tint'), A, not lod, T)


def build(T):
    blocks(T); cushion(T); fences(T); cast(T)
