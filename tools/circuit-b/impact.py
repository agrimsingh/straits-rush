"""Impact hardware and bridge edges: strapped energy-absorbing blocks, bare and belted tyre walls,
a triple-beam steel guardrail and the lower debris fence of a bridge deck.

Impact modules stand in front of the wall line, which stays at z = 0.
"""
import math
import numpy as np
from kit import CHARTS, F0, FZ, L, NEUTRAL, arc, chart, model
from model import Skin, local
from surf import ss, mix

RUBBER = (.07, .068, .066)
WEB = (.035, .035, .037)
ZINC = ((.32, .32, .33), .4)


def scuffs(c, n, y0, y1, amt=.6, length=(.4, 1.6), thick=(.015, .06), col=(.025, .025, .025)):
    """Fine drag marks of tyres and bodywork, many thin streaks inside each smear."""
    R = c.rng; acc = np.zeros((c.H, c.W), np.float32)
    for _ in range(n):
        ln = R.uniform(*length); cx = R.uniform(0, c.w); cy = R.uniform(y0, y1)
        th = R.uniform(*thick); sl = R.normal(0, .05)
        t = (c.x - cx) / (ln / 2); d = (c.y - cy - sl * (c.x - cx)) / th
        acc = np.maximum(acc, ss(1, .2, np.abs(d)) * ss(1, .3, np.abs(t)) * R.uniform(.35, 1))
    fine = c.noise(.9, .012, 3)
    a = np.clip(acc * ss(.35, .62, fine + acc * .15) * amt, 0, 1)
    c.put(a, col, .7)
    return a


# ---------------------------------------------------------------- energy-absorbing blocks
AW, AH, AD = 1.5, 1.2, .58
GROOVE = (.4, .64, .88)
AP = [(-AD + .02, -.08), (-AD, .04), (-AD, AH - .05), (-AD + .015, AH - .012), (-AD + .05, AH), (-.05, AH), (-.012, AH - .015), (0, AH - .05), (0, -.08)]


def abs_chart(k):
    """Front and top of one moulded block. Fine grooves stop short of the ends; webbing lashes each joint."""
    A = arc(AP); c = chart(f'abs{k}', AW, A[5], 125, ao=.12, ground=.08)
    c.base('rubber', NEUTRAL, .6, .4, mask=1, bump=.5, scale=.6)
    g, _, n, _ = c.scan('plaster', 1.3); c.shade(1 + (g - 1) * .45); c.nrm += n * .3
    c.weather(.6, .1)
    c.runoff(A[2], .7, .1 + .05 * k, .1)
    c.grime(.08, .45 + .1 * k, .5)
    e = np.minimum(c.x, AW - c.x)
    h = .02 * ss(0, .03, e) + (c.noise(.6, .4, 2) - .5) * .008
    # Moulded channels with rounded ends.
    ch = np.zeros_like(c.x)
    for y in GROOVE:
        ch = np.maximum(ch, ss(.02, .01, c.seg((.16, y + .08), (AW - .16, y + .08))))
    h = h - .016 * ch
    c.shade(1 - .22 * ch)
    # Forklift pockets.
    pk = np.zeros_like(c.x)
    for x in (.42, 1.08): pk = np.maximum(pk, c.rect(x - .1, .08, x + .1, .15))
    h = h - .06 * pk; c.put(pk, (.02, .02, .02), .9, 0)
    t = A[4] + (A[5] - A[4]) / 2
    hh = np.zeros_like(c.x)
    for x in (.3, 1.2): hh = np.maximum(hh, ss(.03, .022, c.seg((x - .08, t), (x + .08, t))))
    h = h - .04 * hh; c.shade(1 - .55 * hh)
    c.shade(1 - .4 * ss(.025, .004, e))
    scuffs(c, (6, 12, 8)[k], .2, 1.0, .8)
    scuffs(c, (1, 3, 2)[k], .35, .75, .55, (.6, 1.6), (.06, .12))
    # Webbing over the block near one end, carrying on across the top.
    x = (.07, 1.43, .07)[k]
    w = c.band(c.x - x, .024)
    weave = .85 + .3 * ((c.y / .012) % 1 < .5)
    c.put(w, np.asarray(WEB, np.float32) * weave[..., None], .85, 0)
    c.grid(h + .01 * w, 2)
    c.floor(-.08)
    by = (.62, .84, .5)[k]
    c.block(x - .035, by - .07, x + .035, by + .07, .045, .008, ZINC)
    c.block(x - .012, by - .02, x + .012, by + .11, .06, .005, ((.5, .2, .03), .5))
    c.bolt(AW / 2, t, .02, .045, .015, ((.08, .08, .08), .6), 12)
    return c, A


def absorbers(T):
    for k in range(3): _, A = abs_chart(k)
    vm = np.minimum(A / A[5], 1); vm[6:] = [vm[2], vm[2] - .02, .2]
    for lod in ('', '_far'):
        near = not lod
        for k in range(3):
            sk = Skin(CHARTS[f'abs{k}'], 'skin'); m = model(f'abs{k}{lod}', (AW, AH, AD), k)
            if near:
                m.loft([(.004, .003, .012), (.02, .013, 0), (AW - .02, .987, 0), (AW - .004, .997, .012)], AP, sk, vm, crease=50, ao=[.7, .85, 1, 1, 1, 1, .95, .85, .6])
                end = sk.sub(.2, .1, .75, 1.2)
                m.cap(.006, AP, end, -1); m.cap(AW - .006, AP, end, 1)
            else:
                idx = [0, 1, 2, 4, 5, 8]; m.loft([(0, 0, 0), (AW, 1, 0)], [AP[j] for j in idx], sk, vm[idx])
        # Rear row of absorber blocks, staggered half a block and a little taller.
        m = model('absR' + lod, (AW, 1.26, .56)); sk = Skin(CHARTS['abs2'], 'skin2', (0, .1, AW, A[5]))
        R = [(-.01, .6), (-.01, 1.3), (.03, 1.34), (.52, 1.34), (.56, 1.3), (.56, -.08)]
        m.loft([(.006, 0, 0), (AW - .006, 1, 0)], R, sk, [.3, .66, .7, .98, .66, .0], crease=40, ao=[.6, 1, 1, 1, .9, .6])
        if near: m.cap(.006, R, sk.sub(.2, .2, .75, 1.2), -1); m.cap(AW - .006, R, sk.sub(.2, .2, .75, 1.2), 1)
        # Printed vinyl stretched over three blocks and laced at both ends.
        m = model('absB' + lod, (3 * AW, AH, AD)); z = AD + .012
        m.quad((.08, .2, z), (3 * AW - .08, .2, z), (3 * AW - .08, 1.1, z), (.08, 1.1, z), local('board'), ao=(.85, .85, 1, 1))
        if near:
            for x in (.06, 3 * AW - .06): m.box((x - .025, .17, AD), (x + .025, 1.13, AD + .022), T['rubber'], 'b')


# ---------------------------------------------------------------- tyres
TR, TH, TN = 1 / 3, .27, 4
TW, TOP = 2.0, TH * TN


def tyre_chart(k):
    """One stack seen from the front, unrolled over the visible half: five tyres with tread and dust.
    k = 0 bare rubber, k = 1 worn paint over rubber."""
    W = math.pi * TR; c = chart(f'tyre{k}', W, TOP, 150, ao=.15, ground=0)
    c.base('rubber', RUBBER, .72, .7, bump=1.0, scale=.5)
    h = np.zeros_like(c.x); R = c.rng
    for i in range(TN):
        f = (c.y - i * TH) / TH; on = ((f >= 0) & (f < 1)).astype(np.float32)
        u = np.clip(f * 2 - 1, -1, 1)
        prof = np.sqrt(np.clip(1 - np.abs(u) ** 2.6, 0, 1))
        # Worn slicks and road tyres: faint circumferential grooves and a few slanted sipes.
        kind = R.integers(3); ph = R.uniform(0, 1)
        gr = sum(c.band(f - q, .025) for q in ((.35, .65) if kind == 1 else (.5,) if kind == 2 else ()))
        s = ((c.x / (.11 + .03 * kind) + ph + (f - .5) * .8 * np.sign(f - .5)) % 1)
        sipe = ss(.1, .03, np.abs(s - .5)) * (np.abs(u) > .45) * (kind > 0)
        cut = np.maximum(gr, sipe * .7) * (np.abs(u) < .75)
        h += on * (.08 * prof - .008 * cut)
        tone = R.uniform(.75, 1.35)
        dust = ss(.4, .75, c.noise(.25, .08, 3)) * R.uniform(.2, .7)
        base = mix(c.col * tone, (.17, .155, .14), dust * .6)
        c.put(on, base, .62 + .25 * dust)
        if k:
            rub = ss(.55, .7, c.noise(.5, .04, 3) + R.uniform(-.08, .08)) * ss(.7, .2, np.abs(u))
            paint = on * ss(1, .75, np.abs(u)) * (1 - .8 * rub) * (1 - .6 * cut)
            c.put(paint, np.asarray(NEUTRAL, np.float32) * (.9 + .2 * R.random()) * (1 + c.grit[..., None] * .3), .6, 1)
        c.shade(1 - on * (.35 * cut + .8 * ss(.5, 1, np.abs(u))))
    c.grime(0, .3, .4)
    scuffs(c, 4, .2, .8, .35, (.2, .6), (.01, .03), (.16, .15, .14))
    c.grid(h, 2)
    if k:
        # Lashing strap down the stack.
        x = W / 2 + .12
        c.block(x - .022, 0, x + .022, TOP, .088, .006, (WEB, .85))
        c.block(x - .032, .6, x + .032, .68, .1, .006, ZINC)
    return c


def ring_chart():
    """Top sidewall of a tyre, seen from above."""
    D = 2 * TR; c = chart('ring', D, D, 180, ao=.1)
    r = np.hypot(c.x - TR, c.y - TR)
    c.base('rubber', NEUTRAL, .7, .5, mask=1, bump=.6, scale=.5)
    c.weather(.2, .1)
    inner = .19
    h = .04 * np.sin(np.clip((r - inner) / (TR - inner), 0, 1) * math.pi) ** .6
    h += .004 * c.band(r - .23, .006) + .004 * c.band(r - .29, .005)
    # Paint rubbed off the shoulder.
    bare = ss(.55, .7, c.noise(.15)) * ss(.27, .33, r) * .8
    c.put(bare, RUBBER, .75, 0)
    c.put(ss(inner + .005, inner - .01, r), (.012, .012, .012), .95, 0)
    c.grid(h - .1 * ss(inner + .01, inner - .01, r), 2)
    return c


def belt_chart(k):
    """Rubber conveyor belting bolted over three stacks, painted in the tint colour."""
    H = .8; c = chart(f'belt{k}', TW, H, 125, ao=.15, ground=0)
    c.base('rubber', NEUTRAL, .68, .6, mask=1, bump=1.0, scale=.7)
    g, _, n, _ = c.scan('plaster', 1.5); c.shade(1 + (g - 1) * .4); c.nrm += n * .3
    c.weather(.8, .1); c.runoff(H, .6, .18, .08); c.grime(0, .35, .45)
    # The belt sags between stacks and shows the tyres faintly through it.
    f = (c.x / (2 * TR)) % 1
    h = .012 * np.sin(f * math.pi) + (c.noise(.7, .4, 3) - .5) * .02
    c.shade(.93 + .07 * np.sin(f * math.pi))
    worn = ss(.05, .0, np.minimum(c.y, H - c.y) + (c.noise(.3, .05, 3) - .5) * .08)
    c.put(worn * .8, RUBBER, .8, 0)
    scuffs(c, 5 + 5 * k, .1, .7, .75, (.5, 2.2), (.02, .07)); scuffs(c, 1 + 2 * k, .25, .55, .55, (.8, 2), (.08, .14))
    # Overlapped splice at the left end.
    sp = c.rect(0, 0, .12, H); h = h + .012 * sp; c.shade(1 - .4 * c.band(c.x - .125, .006))
    c.grid(h, 2)
    for i in range(3):
        for y in (.12, H - .12):
            x = (i + .5) * 2 * TR
            c.bolt(x, y, .012, .016, .012, ((.12, .12, .12), .6))
    for y in (.25, .55): c.bolt(.06, y, .02, .016, .012, ((.12, .12, .12), .6))
    return c


def stack(m, cx, cz, sk, ring, T, near, arc_=(-.25, 1.25), top=TOP, rows=None, n=6):
    """A stack of tyres around (cx, cz). arc_ in half turns, 0.5 facing +z."""
    a0, a1 = arc_[0] * math.pi, arc_[1] * math.pi
    ang = [a0 + (a1 - a0) * i / n for i in range(n + 1)]
    D = [(math.cos(a), math.sin(a)) for a in ang]
    if rows is None: rows = [(0, 1, .8), (top, 1, 1)]
    prev = None
    for y, r, ao in rows:
        cur = [m.vert((cx + dx * TR * r, y, cz + dz * TR * r), (dx, 0, dz), sk, 1 - i / n, min(1, max(0, y / TOP)), ao) for i, (dx, dz) in enumerate(D)]
        if prev:
            for i in range(n): m.i += [prev[i + 1], prev[i], cur[i], prev[i + 1], cur[i], cur[i + 1]]
        prev = cur
    crown(m, cx, cz, top, ring, T, near)


def crown(m, cx, cz, y, ring, T, near, n=None):
    """Sidewall and hollow of the top tyre."""
    n = n or (10 if near else 6)
    uv = lambda dx, dz: (.5 + dx / (2 * TR), .5 - dz / (2 * TR))
    P = [(math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)) for i in range(n)]
    if not near:
        k = [m.vert((cx + a * TR, y, cz + b * TR), (0, 1, 0), ring, *uv(a * TR, b * TR)) for a, b in P]
        for i in range(1, n - 1): m.i += [k[0], k[i + 1], k[i]]
        return
    def loop(r, h, ao, tilt):
        out = []
        for a, b in P:
            nn = np.array([a * tilt, 1, b * tilt]); nn /= np.linalg.norm(nn)
            out.append(m.vert((cx + a * r, y + h, cz + b * r), nn, ring, *uv(a * r, b * r), ao))
        return out
    o, mid, i = loop(TR, -.03, .9, .8), loop(.27, .01, 1, 0), loop(.19, -.02, .8, -.8)
    for A, B in ((o, mid), (mid, i)):
        for j in range(n):
            q = (j + 1) % n; m.i += [A[q], A[j], B[j], A[q], B[j], B[q]]
    w0 = [m.vert((cx + a * .19, y - .02, cz + b * .19), (-a, 0, -b), T['rubber'], j / n, 1, .7) for j, (a, b) in enumerate(P)]
    w1 = [m.vert((cx + a * .19, y - .35, cz + b * .19), (-a, 0, -b), T['rubber'], j / n, 0, .15) for j, (a, b) in enumerate(P)]
    for j in range(n):
        q = (j + 1) % n; m.i += [w0[q], w0[j], w1[j], w0[q], w1[j], w1[q]]
    for j in range(1, n - 1): m.i += [w1[0], w1[j + 1], w1[j]]


def bulge():
    rows = []
    for i in range(TN):
        y = i * TH
        rows += [(y, .86, .5), (y + TH * .25, 1, 1), (y + TH * .75, 1, 1)]
    return rows + [(TOP - .03, .97, .9)]


def tyres(T):
    bare, painted = tyre_chart(0), tyre_chart(1); ring = ring_chart(); belts = [belt_chart(0), belt_chart(1)]
    S0, S1, RG = Skin(bare), Skin(painted, 'skin'), Skin(ring, 'skin2')
    zc = TR + .02
    for lod in ('', '_far'):
        near = not lod
        for name, sk in (('tyre', S0), ('tyreP', S1)):
            m = model(name + lod, (TW, TOP, 2 * TR), 7)
            for i in range(3):
                x = (i + .5) * 2 * TR; dz = m.rng.uniform(-.02, .02); top = TOP + m.rng.uniform(-.015, .015)
                if near:
                    rows = [(y * top / TOP, r, a) for y, r, a in bulge()]
                    stack(m, x, zc + dz, sk, RG, T, True, (-.1, 1.1), top, rows, 6)
                else:
                    stack(m, x, zc, sk, RG, T, False, (0, 1), TOP, [(-.05, 1, .8), (TOP, 1, 1)], 3)
            m.quad((0, -.05, zc - .1), (TW, -.05, zc - .1), (TW, TOP - .08, zc - .1), (0, TOP - .08, zc - .1), T['rubber'], ao=.3)
        for k, b in enumerate(belts):
            m = model(f'belt{k}{lod}', (TW, TOP, 2 * TR), 11 + k); sk = Skin(b, 'skin')
            zf = zc + TR + .015
            for i in range(3):
                x = (i + .5) * 2 * TR; top = TOP + m.rng.uniform(-.02, .02)
                # The top tyre shows above the belt.
                stack(m, x, zc, S0, RG, T, near, (-.1, 1.1), top, [(top - .32, .9, .5), (top - .2, 1, 1), (top - .08, 1, 1), (top - .03, .97, .9)] if near else [(top - .3, 1, .7), (top, 1, 1)], 6 if near else 3)
            N = 3 if near else 1
            for j in range(N):
                u0, u1 = j / N, (j + 1) / N
                z = lambda u: zf - .012 * math.sin(u * math.pi)
                m.quad((u0 * TW, .02, z(u0)), (u1 * TW, .02, z(u1)), (u1 * TW, .82, z(u1) - .01), (u0 * TW, .82, z(u0) - .01), sk,
                       ((u0, 0), (u1, 0), (u1, 1), (u0, 1)), (.8, .8, 1, 1), n=(0, 0, 1))
            m.quad((0, -.05, zc), (TW, -.05, zc), (TW, TOP - .1, zc), (0, TOP - .1, zc), T['rubber'], ao=.3)
        # Second row behind the first, its tops in view.
        m = model('tyreR' + lod, (TW, TOP, 2 * TR), 5)
        for i in range(3):
            x = (i + .5) * 2 * TR + .15; top = TOP + .04 + m.rng.uniform(-.02, .02)
            stack(m, x, -TR + .04, S0, RG, T, near, (.1, .9), top, [(top - .3, 1, .6), (top - (.03 if near else 0), 1, 1)], 4 if near else 2)
        # A whole stack closing the end of a run.
        m = model('tyreE' + lod, (.1, TOP, 2 * TR), 3)
        stack(m, 0, zc, S1, RG, T, near, (0, 2), TOP + .01, [(y, r, a) for y, r, a in bulge()] if near else [(-.05, 1, .8), (TOP, 1, 1)], 10 if near else 6)


# ---------------------------------------------------------------- guardrail
def beam_profile(y, d0=0.0, H=.5):
    """Triple-beam rail: three ribs with two valleys."""
    p = [(d0 + .08, y)]
    for i in range(3):
        a = y + H * i / 3; s = H / 3
        p += [(d0, a + s * .3), (d0, a + s * .7), (d0 + .08, a + s)]
    return p


def guardrail(T):
    """Two triple-beam rails on steel posts over a low concrete kerb, as on Anderson Bridge in race trim."""
    P1, P2 = beam_profile(.16, .02), beam_profile(.68, .02)
    A = arc(P1)
    c = chart('armco', L, A[-1], 110, ao=.12)
    c.base('sheet', (.24, .25, .26), .42, .5, bump=.5, rv=.6); c.weather(1.2, .12)
    c.put(ss(.62, .8, c.noise(.5, .2)) * .4, (.2, .16, .12), .8)
    c.runoff(A[-1], .5, .2, .08)
    for i in range(3):
        mid = (A[1 + 3 * i] + A[2 + 3 * i]) / 2
        scuffs(c, 3, mid - .03, mid + .03, .6, (.6, 2.5), (.01, .03))
    for i in range(4): c.shade(1 - .5 * ss(.07, 0, np.abs(c.y - A[3 * i])))
    c.shade(1 - .4 * c.band(c.x - .02, .012))
    c.floor()
    for x in (.08, .2, 2.0):
        for i in range(2): c.bolt(x, A[3 + 3 * i], 0, .02, .015, ZINC)
    sk = Skin(c, 'metal'); vm = A / A[-1]
    ao = [.35] + [1, 1, .35] * 3
    K = [(0, -.3), (0, .1), (.04, .14), (.6, .14), (.6, -.3)]
    for lod in ('', '_far'):
        near = not lod
        m = model('armco' + lod, (L, 1.2, .6))
        m.loft([(0, 0, 0), (L, 1, 0)], K, Skin(CHARTS['wall2'], 'tint', (0, .1, L, .9)), [0, .4, .45, .9, .2], ao=[.7, .9, 1, 1, .6])
        for P, y in ((P1, .16), (P2, .68)):
            if near: m.loft([(0, 0, 0), (L, 1, 0)], P, sk, vm, crease=20, ao=ao)
            else: m.loft([(0, 0, 0), (L, 1, 0)], [(.03, y), (.03, y + .5)], sk, [0, 1])
            m.quad((L, y, -.1), (0, y, -.1), (0, y + .5, -.1), (L, y + .5, -.1), T['steel'], ao=.6)
        for x in (0, 2):
            m.box((x - .07, .14, -.5), (x + .07, 1.2, -.36), T['galv'], 'd')
            if near:
                for y in (.3, .82): m.box((x - .06, y, -.36), (x + .06, y + .22, -.1), T['steel'], 'fb')
        m.quad((1.9, .66, -.015), (2.1, .66, -.015), (2.1, .7, -.015), (1.9, .7, -.015), T['glow'])
        # The same rails carrying a sponsor board.
        m = model('armcoB' + lod, (L, 1.2, .6))
        m.loft([(0, 0, 0), (L, 1, 0)], K, Skin(CHARTS['wall2'], 'tint', (0, .1, L, .9)), [0, .4, .45, .9, .2])
        m.quad((.05, .22, .01), (L - .05, .22, .01), (L - .05, 1.12, .01), (.05, 1.12, .01), local('board'), ao=(.85, .85, 1, 1))
        m.box((.03, .2, -.1), (L - .03, 1.14, 0), T['steel'], 'f')
        if near: m.beam((.02, 1.14, 0), (L - .02, 1.14, 0), .04, .05, T['galv'])
        for x in (0, 2): m.box((x - .07, .14, -.5), (x + .07, 1.2, -.36), T['galv'], 'd')
        # Single rail on short posts above a wall, as beside The Fullerton.
        m = model('rail' + lod, (L, 1.45, .6))
        Q = [(d + .1, y) for d, y in [(.08, 1.14), (0, 1.2), (0, 1.25), (.07, 1.3), (0, 1.35), (0, 1.4), (.08, 1.46)]]
        if near: m.loft([(0, 0, 0), (L, 1, 0)], Q, sk, [0, .1, .23, .33, .43, .56, .66], crease=20, ao=[.35, 1, 1, .35, 1, 1, .35])
        else: m.loft([(0, 0, 0), (L, 1, 0)], [(.11, 1.14), (.11, 1.46)], sk, [0, .66])
        m.quad((L, 1.14, -.18), (0, 1.14, -.18), (0, 1.46, -.18), (L, 1.46, -.18), T['steel'], ao=.6)
        for x in (1, 3): m.box((x - .06, 1.0, -.3), (x + .06, 1.46, -.17), T['galv'], 'd')


# ---------------------------------------------------------------- bridge fence
B1, B2, BC = 3.0, 3.55, .45


def bpost(m, T, near):
    z = FZ - .05
    m.beam((0, F0, z), (0, B1 + .02, z), .075, .07, T['galv'])
    m.beam((0, B1, z), (0, B2 + .02, z + BC), .065, .06, T['galv'], caps=near)
    if near:
        m.box((-.1, F0, z - .08), (.1, F0 + .03, z + .09), T['steel'], 'd')
        for y in (1.5, 2.0, 2.5): m.box((-.06, y - .02, z + .03), (.06, y + .02, FZ + .02), T['steel'], 'b')


def bridge_fence(T):
    for lod in ('', '_far'):
        near = not lod
        for name in ('fenceC', 'fenceCP', 'fenceCG'):
            m = model(name + lod, (L, B2, .6)); bpost(m, T, near)
            m.tube((0, B2, FZ + BC), (L, B2, FZ + BC), .02, T['galv'], 5 if near else 3)
            m.tube((0, B1, FZ), (L, B1, FZ), .018, T['galv'], 4 if near else 3)
            if near:
                for y in (1.5, 2.0, 2.5): m.tube((0, y, FZ + .01), (L, y, FZ + .01), .01, T['galv'], 3)
            if name == 'fenceCP': m.box((-.13, 2.3, FZ + .02), (.13, 2.65, FZ + .05), T['paint'], 'b')
            if name == 'fenceCG':
                x0, x1, y1 = 1.4, 2.6, 2.9
                for x in (x0, x1): m.beam((x, F0, FZ), (x, y1, FZ), .06, .05, T['galv'])
                for y in (F0 + .05, y1): m.beam((x0, y, FZ), (x1, y, FZ), .06, .05, T['galv'])
                m.box((x1 - .18, 1.9, FZ + .02), (x1 - .05, 2.08, FZ + .07), T['paint'], 'b')
                if near: m.beam((x0, F0 + .05, FZ), (x1, y1, FZ), .035, .035, T['galv'])
    m = model('fenceCMesh', (L, B2, .6))
    m.quad((0, F0, FZ), (L, F0, FZ), (L, B1, FZ), (0, B1, FZ), local('mesh', (0, F0, L, B1)))
    m.quad((0, B1, FZ), (L, B1, FZ), (L, B2, FZ + BC), (0, B2, FZ + BC), local('mesh', (0, B1, L, B1 + .7)))
    m = model('postC', (.3, B2, .6)); bpost(m, T, True)


def build(T):
    absorbers(T); tyres(T); guardrail(T); bridge_fence(T)
