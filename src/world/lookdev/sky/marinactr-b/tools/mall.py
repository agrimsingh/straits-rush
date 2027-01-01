"""Marina Square: bronze-louvred mall podium with garden roofs."""
import math
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from bake import *
from paint import *
from hotel import ANG, xz

BODY, SCREEN, CORE, EAST, NORTH, ATRIUM, LINK, CRESCENT, SKY = 'w742205655', 'w742205649', 'w742205650', 'w743776031', 'w743776030', 'w743776028', 'w393090491', 'w743776029', 'w743776034'
GF = 5.2
CHAMP = '#b8a688'
PALE = '#d6d4cc'


def bearing(a, b):
    t = unit([b[0] - a[0], b[1] - a[1]]); n = (-t[1], t[0])
    return (math.degrees(math.atan2(n[0], -n[1])) + 360) % 360, n


def build(S, parts, K):
    rng = np.random.default_rng(5)
    G = K.get('mall', fitter(K)(1., .35))  # roofs are mostly dark at night
    ids = [k for k in parts if not k.startswith('w7422056') or k in (BODY, SCREEN, CORE)]
    ids = [k for k in ids if k != 'w46594821']
    solids = {k: (orient(p['f']), p['y0'], p['y1']) for k, p in parts.items()}
    solids[ATRIUM] = (solids[ATRIUM][0], 0, 24)

    champ = S.swatch('m-champ', CHAMP, .45, e=GOLD * .22 * G)
    brz = S.swatch('m-brz', '#86694e', .5, e=GOLD * .12 * G)
    ochre = S.swatch('m-ochre', '#a8704a', .6, e=GOLD * .3 * G)
    soff = S.swatch('m-soff', '#a89880', .7, e=GOLD * .9 * G, inner=.6, grad=(1.2, .7))
    pale = S.swatch('m-pale', PALE, .8, e=GOLD * .22 * G)
    dk = S.swatch('m-dk', '#4a4a4a', .5, e=GOLD * .05)
    leaf = S.swatch('leaf'); leaf2 = S.swatch('leaf2')
    pl = S.swatch('plant'); plt = S.swatch('plantt')
    pier = S.swatch('m-pier', '#c8c4ba', .7, e=GOLD * .4 * G)

    def abut(pid, a, b):
        _, n = bearing(a, b); hs = []
        for t in (.25, .5, .75):
            q = (a[0] + (b[0] - a[0]) * t + n[0] * 1.5, a[1] + (b[1] - a[1]) * t + n[1] * 1.5)
            hs.append(max([y1 for k, (r, y0, y1) in solids.items() if k != pid and y0 < 14 and inside(q, r)], default=0))
        return min(hs)

    def style(pid, a, b, L):
        br, _ = bearing(a, b); mx, mz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        if pid == EAST: return 'white'
        if pid in (NORTH, LINK, CRESCENT): return 'pale'
        if pid == SCREEN: return 'screen' if 100 < br < 240 else 'bronze'
        if pid in (SKY, 'w743776033'): return 'glass'
        if pid == BODY:
            if mz > -930 and 70 < br < 240:
                if br > 215 and L > 60: return 'glass'
                return 'wing'
            if 270 < br < 320 and mz < -905 and L > 60: return 'lane'
            return 'bronze'
        return 'bronze'

    def facade(kind, pts, y0, y1, ground, show):
        L = sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
        H = y1 - y0
        c = S.chart(L, H, (6 if show else 3.2) if L > 3 else 2, '#6e5a48', .6, glass=.14, reach=2.)
        f = Strip(S, c, pts, y0); Y = c.Y + y0; X = c.X
        span = lambda a, b: (Y >= a) & (Y < b)
        lo = GF if ground else y0
        ledges = []  # (v0, v1, d, swatch)
        awn = None
        if ground:
            g = Y < GF
            if kind in ('wing', 'glass', 'white', 'lane') or (show and L > 20):
                shops(c, g, 0, GF, 9 if L > 12 else max(L, 3), 1.7 * G, -.5, '#6a5c4c' if kind != 'white' else PALE)
            else:
                concrete(c, g, PALE if kind == 'pale' else '#6a6054', 1.5); c.light(GOLD, np.where(g, .12 * G, 0))
        up = Y >= lo
        if kind == 'screen':
            slats(c, up & span(lo, 8.6)); curtain(c, up & span(8.6, 11.6), 0, 8.6 - y0, 1.5, 3, '#44525a', '#6a645a', -.4, .85, 1.3 * G, GOLD, 8)
            foliage(c, up & span(8.6, 9.4) & (noise(c.H.shape, 4, 3) > -.3), .6, 1.)
            c.put(up & span(11.6, 13.3), CHAMP, .6, .45)
            curtain(c, up & span(13.3, 16.4), 0, 13.3 - y0, 1.5, 3.1, '#44525a', '#6a645a', -.4, .85, 1.3 * G, GOLD, 8)
            c.put(up & span(16.4, 17.3), CHAMP, 1.2, .45)
            slats(c, up & span(17.3, y1 - .4), .6, .5); c.put(Y >= y1 - .4, '#5e544a', .9, .5)
            ledges = [(11.6, 13.3, .6, champ), (16.4, 17.3, 1.2, champ), (17.3, y1, .5, brz), (GF, 8.6, .4, brz)]
            awn = (4, brz)
        elif kind == 'wing':
            slats(c, up & span(lo, 8)); curtain(c, up & span(8, y1 - 2.2), 0, 8 - y0, 1.5, y1 - 10.2, '#44525a', '#6a645a', -.3, .85, 1.3 * G, GOLD, 8)
            pan = up & span(8, y1 - 2.2) & (np.mod(X + 14, 26) < 9) & (L > 20); slats(c, pan, .6, .4)
            slats(c, up & span(y1 - 2.2, y1 - .4), .6, .3); c.put(Y >= y1 - .4, CHAMP, .6, .45)
            ledges = [(y1 - 2.2, y1, .4, brz)]
            awn = (4.5, ochre)
        elif kind == 'glass':
            curtain(c, up, 0, lo - y0, 1.5, 2.6 if H > 5 else H, '#46565e', '#3c4244', 0, .85, 1.2 * G, NEUT, 6)
            c.put(up & (np.mod(X, 9) < .5), '#6a6c6c', .5, .5); c.put(Y >= y1 - .7, '#4c4e50', .5, .5)
            ledges = [(y1 - .7, y1, .5, dk)]; awn = (3.5, dk)
        elif kind == 'lane':
            slats(c, up, .7, .3, ('#5a5650', '#66625a', '#4e4a46'))
            ph = np.mod(Y, 1.4); c.E[up & (ph < .3) & (np.mod(X, 18) < 12)] = BLUE * 1.2
            curtain(c, up & (np.mod(X, 18) >= 12.5) & span(lo + 1, y1 - 1), 0, lo + 1 - y0, 1.8, y1 - lo - 2, '#44525a', '#555555', 0, .8, 1.2 * G, GOLD, 4)
            awn = (3, dk)
        elif kind == 'pale':
            concrete(c, up, PALE, 0)
            fl = 4. if H > 5 else H
            for v in np.arange(lo, y1 - 2.5, fl):
                curtain(c, span(v + 1, min(v + 3.2, y1 - .5)), 0, v + 1 - y0, 1.5, 2.2, '#4a5a62', '#8a8c8c', -.3, .8, 1.1 * G, NEUT, 8)
            c.light(GOLD, np.where(up & ~c.G, .16 * G, 0)); ledges = [(y1 - .4, y1, .4, pale)]
        elif kind == 'white':
            concrete(c, up, PALE, 0)
            nb = max(1, round(L / 13.5)); bw = L / nb; i, _, x, _ = grid(c, 0, 0, bw, 10)
            solid = (i % 4) == 3
            curtain(c, up & ~solid & (x > 2) & (x < bw - 2) & span(GF + 1.3, y1 - 1.3), 0, GF + 1.3, 1.5, y1 - GF - 2.6, '#4c5a60', '#b8b8b4', -.6, .9, 1.3 * G, GOLD, 6)
            c.put(up & solid & (np.abs(x - bw / 2) < 2.5) & (np.mod(x, 2) < 1.1) & span(GF + 2, GF + 3.2), '#8a8a86', -.2, .6)
            c.H[up & ((x < 2) | (x > bw - 2) | (Y > y1 - 1))] = 1.
            c.light(GOLD, np.where(up & ~c.G, .3 * G, 0))
            ledges = [(y1 - 1, y1, 1.4, pale), (GF, GF + 1.1, 1.1, pale)]
            for k in range(nb):
                for u in (k * bw, (k + 1) * bw - 2): f.ledge(u, GF + 1.1, u + 2, y1 - 1, 0, 1., pale, L01, 'lr')
            awn = (5, pale)
        else:
            slats(c, up)
            if H > 6 and L > 8:
                v = max(lo + 1.5, 9) if ground else lo + 1
                curtain(c, span(v, v + 3) & (X > 1) & (X < L - 1), 0, v - y0, 1.5, 3, '#44525a', '#6a645a', -.3, .7, 1.1 * G, GOLD, 8)
            c.put(Y >= y1 - .4, '#7a6c5c', .5, .5)
        if kind in ('screen', 'wing', 'bronze'):
            c.light(GOLD, np.where(up & ~c.G, (.10 + .35 * np.exp(-np.maximum(Y - lo, 0) / 4)) * G, 0))
        f.full()
        if L > 6:
            for a, b, d, sw in ledges:
                a = max(a, lo)
                if b - a > .1: f.ledge(0, a - y0, L, b - y0, 0, d, sw, L01 if show else NEAR, 'tblr' if len(pts) == 2 else 'tb', bot=soff if d > 1 else sw)
            if ground and awn and L > 12:
                d, sw = awn
                f.ledge(.3, GF, L - .3, GF + .9, 0, d, sw, L01, 'tblr', front=sw, bot=soff)
                for u in np.arange(4, L - 2, 9): f.ledge(u, 0, u + .6, GF, d - 1.2, d - .6, pier, NEAR, 'lr', front=pier)
        return f

    over = not K.get('fullmall')
    lift = .25 if over else 0
    for pid in ([] if over else ids):
        if pid == ATRIUM: continue
        ring, y0, y1 = solids[pid]
        if pid in (SCREEN, CORE): y0 = 0 if pid == SCREEN else 13.3
        ground = y0 < 1
        if pid == LINK: y0, ground = 4.4, False
        n = len(ring); edges = []
        for i in range(n):
            a, b = ring[i], ring[(i + 1) % n]; L = math.dist(a, b)
            if L < .3: continue
            ab = abut(pid, a, b)
            if ab >= y1 - .3: continue
            lo = max(y0, ab - .3 if ab > y0 + 1 else y0)
            edges.append((i, a, b, L, round(lo, 1), style(pid, a, b, L)))
        # chain short edges of one style
        runs = []
        for e in edges:
            r = runs[-1] if runs else None
            if r and r[-1][0] == e[0] - 1 and r[-1][4:] == e[4:] and e[3] < 25 and r[-1][3] < 25 and sum(q[3] for q in r) < 120: r.append(e)
            else: runs.append([e])
        for r in runs:
            pts = [r[0][1]] + [e[2] for e in r]; lo, kind = r[0][4], r[0][5]
            br, _ = bearing(pts[0], pts[-1])
            show = (60 < br < 260) or kind in ('lane', 'white')
            facade(kind, pts, lo, y1, ground and lo < 1, show)
        if pid == LINK:
            S.poly(soff, ring, lambda x, z: (x, 4.4, z), [0, -1, 0], uv=np.full((len(ring), 2), 2.))

    # ---------------- roofs
    def roof(pid, ppm, base='#8f8b84'):
        ring, _, y1 = solids[pid]; R = Roof(S, ring, y1 + lift, ppm, ANG); membrane(R.c, R.c.X > -1, base); return R

    def trees(R, m, n, r=(2, 3.5)):
        ys, xs = np.nonzero(m & (R.edge > 2.5))
        if not len(ys): return
        for q, k in enumerate(rng.choice(len(ys), min(n, len(ys)), replace=False)):
            x, z = R.xz(R.c.X[ys[k], xs[k]], R.c.Y[ys[k], xs[k]]); s = rng.uniform(*r)
            blob(S, leaf if q % 2 else leaf2, x, R.y + s * .6, z, s, s * .8, s, L01 if q % 3 == 0 else NEAR, 6, int(k))

    def unitbox(R, u, v, hu, hv, h, mask=L01):
        if all(inside(R.xz(u + a, v + b), R.ring) for a in (-hu - 2, hu + 2) for b in (-hv - 2, hv + 2)):
            R.c.put(R.c.box(u - hu, v - hv, u + hu, v + hv), '#a4a6a6', h, .6)
            x, z = R.xz(u, v); block(S, pl, plt, x, R.y, z, hu, hv, h, ANG, mask)

    def covered(R, pid):
        im = Image.new('L', (R.c.W, R.c.Hh)); d = ImageDraw.Draw(im)
        for k, (r, _, y1) in solids.items():
            if k != pid and y1 > R.y + .5: d.polygon([(u / R.c.sx, R.c.Hh - v / R.c.sy) for u, v in map(R.uv, r)], fill=1)
        return np.asarray(im, bool)

    def lamps(c, m, pitch=8.):
        i, j, x, y = grid(c, 0, 0, pitch, pitch); d = np.hypot(x - pitch / 2, y - pitch / 2)
        c.light(GOLD, np.where(m & (hash2(i, j, 61) < G), .9 * np.exp(-d / 1.6) * G, 0))

    # main deck
    R = roof(BODY, 3.4); c = R.c; cov = covered(R, BODY)
    free = ndimage.distance_transform_edt(R.m & ~cov) * c.sx
    ou, ov = R.uv(xz(0, 0)); s_, n_ = c.X - ou, ov - c.Y
    front = (n_ > 30) & (s_ < 50)
    # garden terrace wrapping the hotel
    c.put(front, '#a89e8c', .1, .85); c.vary(.05, 6, 51, front)
    gi, gj, gx, gy = grid(c, ou, ov, 24, 16)
    cell = (gx > 3) & (gx < 22) & (gy > 3) & (gy < 14) & (free > 9)
    lawn = front & cell & (hash2(gi, gj, 3) < .5)
    c.put(lawn, '#5d7038', .3, .95); c.vary(.06, 6, 52, lawn)
    beds = front & (((free < 6) & (free > 1.2)) | (cell & (hash2(gi, gj, 3) >= .5)))
    foliage(c, beds, 1.2, 4, '#34482a', '#5e7238')
    lamps(c, front & ~beds)
    # skylight along the spine of the mall
    sk = (np.abs(n_ - 78) < 4) & (s_ > -70) & (s_ < 30) & (free > 8)
    skylight(c, sk, s_, n_ - 78, 3, .9 * G)
    sk2 = (np.abs(n_ + 40) < 4) & (s_ > 75) & (s_ < 150) & (free > 6)
    skylight(c, sk2, s_, n_ + 40, 3, .9 * G)
    back = R.m & ~front & (free > 1) & (free < 4) & (s_ < -90); foliage(c, back, .8, 2.5)
    c.put(R.edge < .8, '#a89c8a', 1., .7)
    R.build(); parapet(S, R.ring, R.y, .9, champ, NEAR)
    trees(R, beds & ~sk, 40)
    for s, n, a, b, h in ((-100, -40, 3, 5, 2.5), (170, -40, 9, 6, 3), (32, 58, 6, 5, 3), (-43, -35, 6, 3, 2.5), (-85, 50, 4, 6, 2.5)):
        unitbox(R, ou + s, ov - n, a, b, h)

    # south screen block
    R = roof(SCREEN, 4); c = R.c; ou, ov = R.uv(xz(0, 0)); s_, n_ = c.X - ou, ov - c.Y
    smax, nmax = s_[R.m].max(), n_[R.m].max(); smin, nmin = s_[R.m].min(), n_[R.m].min()
    terr = (n_ > nmax - 16)
    c.put(terr, '#a89c88', .1, .85); beds = terr & ((n_ > nmax - 5) | ((np.mod(s_, 14) < 6) & (n_ < nmax - 9)))
    foliage(c, beds, 1., 2.5); lamps(c, terr & ~beds, 7)
    sk = (np.abs(n_ - (nmin + 14)) < 4) & (s_ > smin + 8) & (s_ < smax - 8); skylight(c, sk, s_, n_ - nmin - 14, 3, .9 * G)
    plant(c, ou + smin + 8, ov - (nmax - 20), ou + smin + 34, ov - (nmax - 32), rng, 6)
    c.put(R.edge < .8, CHAMP, 1., .6); R.build(); parapet(S, R.ring, R.y, .8, champ)
    trees(R, beds, 24, (1.6, 2.6))
    unitbox(R, ou + smax - 20, ov - (nmax - 26), 8, 5, 3, ALL)

    # core and its crown
    R = roof(CORE, 3.4); c = R.c; cov = covered(R, CORE); free = ndimage.distance_transform_edt(R.m & ~cov) * c.sx
    g = (free > 2) & (free < 7); c.put((free >= 7) & (free < 10), '#a89c88', .1, .85); foliage(c, g, 1., 3); R.build(); parapet(S, R.ring, R.y, .8, champ)
    trees(R, g, 20)
    for pid in ('w743776035', 'w743776033'):
        R = roof(pid, 3, '#7e7c78'); R.build()
    R = roof(SKY, 4); c = R.c; skylight(c, c.X > -1, c.X, c.Y - c.h / 2, 2.5, 1.1 * G); R.build()
    # pyramidal cap over the atrium
    ring = solids[SKY][0]; cx, cz = np.mean(ring, 0); gl = S.swatch('m-sky', '#6e8490', .15, e=NEUT * .8 * G, glass=.15, inner=.8)
    for i in range(4):
        a, b = ring[i], ring[(i + 1) % 4]
        S.add(gl, [(a[0], R.y, a[1]), (b[0], R.y, b[1]), (cx, R.y + 4.5, cz)], [(.2, .2), (3.8, .2), (2, 3.8)], [[0, 1, 2]] if np.cross([b[0] - a[0], 0, b[1] - a[1]], [cx - a[0], 4.5, cz - a[1]])[1] > 0 else [[0, 2, 1]])

    # north wing, link and east wing
    R = roof(NORTH, 3.4); c = R.c; foliage(c, c.X > -1, 1.2, 3.5); d = pool(c, *R.uv((567.1, -1038.7)), 9.8, 8, R.rot(2.99)); R.build(); trees(R, ~d & ~covered(R, NORTH), 30)
    R = roof(CRESCENT, 3); foliage(R.c, R.edge > 1.5, .8, 2.5); R.build()
    R = roof(LINK, 3.4)
    for p in ((561.8, -957.1), (541.4, -969.1)): court(R.c, *R.uv(p), 19.2, 9.6, R.rot(2.09))
    R.c.light(COOL, .25 * G); R.build()
    R = roof(EAST, 3.6); c = R.c; foliage(c, c.X > -1, 1.2, 3.5); d = pool(c, *R.uv((641.2, -803.7)), 10.8, 6.3, R.rot(2.1))
    c.put(R.edge < 1, PALE, 1, .8); R.build(); parapet(S, R.ring, R.y, .8, pale); trees(R, ~d, 40)

    if over: return

    # ---------------- barrel-vaulted north entrance
    q = np.array(parts[ATRIUM]['f'])  # q[0]-q[3] is the north-west front
    a, b, back = q[3], q[0], q[1]
    L = np.linalg.norm(b - a); Dp = np.linalg.norm(back - q[0]); t = (b - a) / L; inw = (back - q[0]) / Dp
    if np.dot([-t[1], t[0]], inw) > 0: a, b = b, a; t = -t
    Hh, spring, N = 24., 8., 8
    prof = [(0, 0), (0, spring)] + [(Dp * .8 * (1 - math.cos(k / N * math.pi / 2)), spring + math.sin(k / N * math.pi / 2) * (Hh - spring)) for k in range(1, N + 1)] + [(Dp, Hh)]
    arc = np.concatenate([[0], np.cumsum([math.dist(prof[i], prof[i + 1]) for i in range(len(prof) - 1)])])
    c = S.chart(L, arc[-1], 4, '#3c4244')
    curtain(c, c.X > -1, 0, 0, 1.5, 2.4, '#4a5a60', '#3c4244', 0, .9, 1.2 * G, GOLD, 6)
    c.put(c.Y > arc[-2], '#c4bfb2', 0, .8)
    W = lambda u, k: (lambda p: (p[0], prof[k][1], p[1]))(a + t * u + inw * prof[k][0])
    for k in range(len(prof) - 1):
        S.quad(c, [W(0, k), W(L, k), W(L, k + 1), W(0, k + 1)], [(0, arc[k]), (L, arc[k]), (L, arc[k + 1]), (0, arc[k + 1])], ALL, out=(-inw[0], .5, -inw[1]))
    cream = S.swatch('m-cream', '#cfc8b6', .8, e=GOLD * .25 * G, inner=.8)
    for u, sg in ((0, -1), (L, 1)):
        sh = prof + [(Dp, 0)]
        S.poly(cream, sh, lambda d, y, u=u: (lambda p: (p[0], y, p[1]))(a + t * u + inw * d), [t[0] * sg, 0, t[1] * sg], uv=np.array([(1 + d / Dp * 2, 1 + y / Hh * 2) for d, y in sh]))
    S.sq(cream, [W(0, len(prof) - 1), W(L, len(prof) - 1), np.array(W(L, len(prof) - 1)) * [1, 0, 1], np.array(W(0, len(prof) - 1)) * [1, 0, 1]], ALL, [inw[0], 0, inw[1]])

    # ---------------- flared glass entrance on the south front
    A, B = np.array([410.3, -852.7]), np.array([499.8, -800.]); t = unit(B - A); n = np.array([-t[1], t[0]])
    if n[1] < 0: n = -n
    if np.dot([-t[1], t[0]], n) < 0: t = -t
    C = A + unit(B - A) * 62
    def E(u, y, d): p = C + t * u + n * d; return np.array([p[0], y, p[1]])
    c = S.chart(26, 18, 6, '#46565e', .2, glass=.2)
    curtain(c, c.X > -1, 0, 0, 1.6, 3, '#4c5e68', '#8a9094', 0, .95, 1.4 * G, NEUT, 8)
    c.put(c.Y > 17.2, '#6a7074', .3, .4, BLUE * 1.5)
    c.put((np.abs(c.Y - 15.5) < .5) & (np.abs(c.X - 13) < 8) & (np.mod(c.X, 1.6) < 1.1), '#34488a', .3, .4, BLUE * 2.2)
    M = 8
    for k in range(M):
        f0, f1 = k / M, (k + 1) / M
        def pt(f, top):
            w = 13 if top else 10.5; bow = 2.5 * math.cos((f - .5) * math.pi)
            return E((f - .5) * 2 * w, 24 if top else 6, (4 if top else 2) + bow)
        S.quad(c, [pt(f0, 0), pt(f1, 0), pt(f1, 1), pt(f0, 1)], [(f0 * 26, 0), (f1 * 26, 0), (f1 * 26, 18), (f0 * 26, 18)], ALL, out=(n[0], 0, n[1]))
        S.sq(dk, [E((f0 - .5) * 26, 24, -2), E((f1 - .5) * 26, 24, -2), pt(f1, 1), pt(f0, 1)], ALL, [0, 1, 0])
        S.sq(soff, [E((f0 - .5) * 21, 6, -1), E((f1 - .5) * 21, 6, -1), pt(f1, 0), pt(f0, 0)], ALL, [0, -1, 0])
        if k in (0, M - 1):
            f, sg = (f0, -1) if k == 0 else (f1, 1)
            S.sq(dk, [E(sg * 10.5, 6, -1), E(sg * 13, 24, -1), pt(f, 1), pt(f, 0)], ALL, [t[0] * sg, 0, t[1] * sg])
    for u in (-6, 6):
        p = E(u, 0, 3); block(S, pier, pier, p[0], 0, p[2], .5, .5, 6, ANG, L01)
