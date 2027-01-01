"""Parkroyal Collection Marina Bay: John Portman's raked ziggurat."""
import math
import numpy as np
from bake import *
from paint import *

O = np.array([444.44, -946.21]); T = unit([.866, .501]); Nn = np.array([-T[1], T[0]])
ANG = math.atan2(T[1], T[0])
WHITE = '#f2efe8'


def xz(s, n): return tuple(O + T * s + Nn * n)
def P(s, y, n): x, z = xz(s, n); return np.array([x, y, z])
def loc(p): d = np.asarray(p, float) - O; return float(d @ T), float(d @ Nn)
def D(s, n): d = T * s + Nn * n; return np.array([d[0], 0, d[1]])


def wall(S, a, b, y0, y1, ppm, **k):
    A, B = xz(*a), xz(*b); L = math.dist(A, B)
    c = S.chart(L, y1 - y0, ppm, WHITE, .85, **k)
    c.fill = .15
    return Face.wall(S, c, A, B, y0), c


def build(S, parts, K):
    rng = np.random.default_rng(7)
    # Night light fitted to 2023-2026 photos: neutral concrete, fewer lit rooms, dark crown.
    fit = fitter(K); g = K.get
    wash = g('wash', 1.)
    lit = g('lit', fit(.6, .28))
    glow = fit(GOLD, GREY) * wash
    body = g('body', fit(.12, .19))  # fill on solid concrete
    rise = g('rise', fit(1., .2))  # uplight from the foot
    side = S.swatch('h-side', '#e8e5de', .85, e=glow * fit(.14, .11), inner=.75)
    sidew = S.swatch('h-sidew', '#ece9e2', .85, e=glow * fit(.30, .2), grad=(fit(1.3, 1.1), fit(.8, .95)))
    soff = S.swatch('h-soff', '#dcd8d0', .85, e=glow * fit(.45, .07), inner=.5, grad=(1.4, .6))
    topw = S.swatch('h-top', '#e4e1da', .85, e=glow * fit(.1, .04), inner=.8)

    H0, H1, NF = 25.2, 79.2, 15
    FH = (H1 - H0) / NF
    REACH, HW = 62.5, 11.5
    TOPP = H1 + 1.2

    # ---------------- prow
    f, c = wall(S, (-HW, REACH), (HW, REACH), 13, TOPP + 2.4, 8)
    allm = c.X > -1
    concrete(c, allm, WHITE, FH, H0 - 13, vj=5.6)
    v0 = H0 - 13
    sl0, sl1, pw = 7.6, 12.4, 2.2  # two slots either side of a raised pier
    pc = (sl0 + sl1) / 2
    slots = [(sl0, pc - pw / 2), (pc + pw / 2, sl1)]
    for a, b in slots:
        m = c.box(a, 0, b, c.h)
        j = np.floor((c.Y - v0) / FH); y = c.Y - v0 - j * FH
        r = hash2(j, j * 0 + a, 3)
        e = np.where((r > fit(.7, .9))[..., None], COOL * 1.1, WARM) * ((fit(.5, .7) + fit(1.3, .8) * r) * (.5 + y / FH))[..., None]
        c.glass(m, '#26282c', -1.2, e)
        c.put(m & (y < .7), '#8a867c', -.6, .8)
    # uplight from the foot of the prow
    yy = np.maximum(c.Y - v0 + 6, 0)
    sc = 1 - fit(.15, .05) * (1 - np.cos(c.X / 5.6 * 2 * math.pi))
    up = (g('prow', fit(.16, .3)) + .45 * rise * np.exp(-yy / 38)) * sc
    c.light(glow, up * (~c.G))
    # cool halo where the crown sign sits
    halo = np.exp(-((np.abs(c.X - 17.5) / fit(3.2, 2.2)) ** fit(2., 6.) + (np.abs(c.Y - (TOPP - 13 - 5)) / fit(2.6, .7)) ** fit(2., 6.)))
    c.light(COOL, halo * fit(.9, .6) * wash)
    top = TOPP - 13
    f.rect(0, 0, sl0, top, 0, L01); f.rect(sl1, 0, c.w, top, 0, L01)
    for a, b in slots:
        f.rect(a, 0, b, top, -1.2, L01)
        S.sq(sidew, [f.at(a, 0, -1.2), f.at(a, top, -1.2), f.at(a, top, 0), f.at(a, 0, 0)], L01, f.tu)
        S.sq(sidew, [f.at(b, 0, -1.2), f.at(b, top, -1.2), f.at(b, top, 0), f.at(b, 0, 0)], L01, -f.tu)
    f.ledge(pc - pw / 2, 0, pc + pw / 2, c.h, -1.2, .7, sidew, L01, 'tlr', top=topw)
    f.rect(0, 0, c.w, top, 0, FAR); f.rect(pc - pw / 2, top, pc + pw / 2, c.h, 0, FAR)
    # returns of the prow parapet
    S.sq(side, [f.at(0, H1 - 13, -1), f.at(c.w, H1 - 13, -1), f.at(c.w, top, -1), f.at(0, top, -1)], L01, -f.n)
    S.sq(topw, [f.at(0, top, -1), f.at(c.w, top, -1), f.at(c.w, top, 0), f.at(0, top, 0)], L01, [0, 1, 0])
    S.sq(side, [f.at(pc - pw / 2, top, -1.2), f.at(pc + pw / 2, top, -1.2), f.at(pc + pw / 2, c.h, -1.2), f.at(pc - pw / 2, c.h, -1.2)], ALL, -f.n)

    # ---------------- raked flanks
    def half(q, t):
        """Half width at q (0 prow .. 1 back) and t (0 foot .. 1 head)."""
        back = 37 + (21 - 37) * t
        front = HW + 4.5 * (1 - t)
        bow = 1 - (1 - q) ** (1.35 - .3 * t)
        return front + (back - front) * bow

    L = 66.
    BW = 4.7
    for sg in (-1, 1):
        c = S.chart(L, H1 - H0, 8, WHITE, .85, reach=2.2, cavity=.3, glass=0)
        c.gain_ao, c.bump, c.fill = .6, .35, K.get('fill', .3)
        # u runs left to right seen from outside
        Q = (lambda u: 1 - u / L) if sg < 0 else (lambda u: u / L)
        def at(u, v, d=0., Q=Q, sg=sg):
            q, t = Q(u), v / (H1 - H0)
            return P(sg * (half(q, t) + d), H0 + v, REACH * (1 - q))
        def nrm(u, v, Q=Q, sg=sg):
            q, t = min(max(Q(u), .01), .99), min(max(v / (H1 - H0), .02), .98)
            ds = (half(q + .01, t) - half(q - .01, t)) / (.02 * REACH)
            dt = (half(q, t + .02) - half(q, t - .02)) / (.04 * (H1 - H0))
            return unit(D(sg, ds) + [0, -dt, 0])
        u0 = 0 if sg > 0 else L - 14 * BW
        rooms(c, c.X > -1, u0, 0, BW, FH, depth=1.6, fin=.9, slab=.75, rail=.9, wall=WHITE, lit=lit, gain=K.get('win', 1.5), glass='#4c5054', fit=fit)
        c.light(glow, (K.get('nfill', fit(.11, .13)) + .16 * rise * np.exp(-c.Y / 30)) * (~c.G))
        c.macro = lambda X, Y, Q=Q, sg=sg: (lambda q, t: (np.dstack([(O[0] + T[0] * sg * half(q, t) + Nn[0] * REACH * (1 - q)), H0 + Y, (O[1] + T[1] * sg * half(q, t) + Nn[1] * REACH * (1 - q))]),
                                                           np.broadcast_to(D(sg, .3), X.shape + (3,))))(Q(X), Y / (H1 - H0))

        def patch(ua, ub, va, vb, d, mask, nu, nv=1):
            Pp, N, UV, Tr = [], [], [], []
            for j in range(nv + 1):
                for i in range(nu + 1):
                    u, v = ua + (ub - ua) * i / nu, va + (vb - va) * j / nv
                    Pp.append(at(u, v, d)); N.append(nrm(u, v)); UV.append((u, v))
            for j in range(nv):
                for i in range(nu):
                    a = j * (nu + 1) + i; Tr += [[a, a + 1, a + nu + 2], [a, a + nu + 2, a + nu + 1]]
            S.add(c, Pp, UV, Tr, mask, N)

        # a crisper drawing of the same grid for distance
        k = K.get('coarse', 1.17)
        nb_, nf_ = round(14 / k), round(NF / k)
        bw_, fh_ = L / nb_, (H1 - H0) / nf_
        fc_ = S.chart(L, H1 - H0, 6, WHITE, .85, reach=1, cavity=0, glass=0, seed=c.seed, texels=(nb_ * 32, nf_ * 32))
        fc_.gain_ao, fc_.bump, fc_.fill, fc_.macro, fc_.deep, fc_.cell = 0, 0, K.get('fill', .3), c.macro, K.get('deep', .4), 32
        coffers(fc_, fc_.X > -1, 0, 0, bw_, fh_, fin=bw_ * K.get('finf', .25), band=fh_ * K.get('bandf', .5), wall=WHITE, lit=K.get('lit', fit(.68, .28)), gain=K.get('win', fit(1.7, 2.3)), glass=K.get('glass', '#363a40'),
                off=g('off', fit(.12, .022)), fit=fit, body=glow * (K.get('nfill', fit(.15, .15)) + .2 * rise * np.exp(-fc_.Y / 30))[..., None])
        near_c, c = c, fc_
        patch(0, L, 0, c.h, 0, L12, 8, 2)
        c = near_c
        patch(0, L, 0, c.h, -1.3, NEAR, 8)
        # storey slabs
        for k in range(NF + 1):
            va, vb = max(0, k * FH - .1), min(c.h, k * FH + 1.65)
            for mask, n in ((NEAR, 10),):
                patch(0, L, va, vb, .5, mask, n)
                for i in range(n):
                    a, b = L * i / n, L * (i + 1) / n
                    S.sq(topw, [at(a, vb, -1.3), at(b, vb, -1.3), at(b, vb, .5), at(a, vb, .5)], mask, [0, 1, 0])
                    if k: S.sq(soff, [at(a, va, -1.3), at(b, va, -1.3), at(b, va, .5), at(a, va, .5)], mask, [0, -1, 0])
        # party fins
        for i in range(16):
            a = u0 + i * BW
            if a < -.01 or a + .9 > L + .01: continue
            b = a + .9
            patch(a, b, 0, c.h, .4, NEAR, 1, 3)
            for j in range(3):
                va, vb = c.h * j / 3, c.h * (j + 1) / 3
                tu = unit(at(b, va) - at(a, va))
                S.sq(side, [at(a, va, -1.3), at(a, vb, -1.3), at(a, vb, .4), at(a, va, .4)], NEAR, -tu)
                S.sq(side, [at(b, va, -1.3), at(b, vb, -1.3), at(b, vb, .4), at(b, va, .4)], NEAR, tu)
        # close the cheek beside the prow
        ue = L if sg < 0 else 0
        S.quad(sidew, [P(sg * HW, H0, REACH), at(ue, 0, .5), at(ue, c.h, .5), P(sg * HW, H1, REACH)], [(.2, .2), (3.8, .2), (3.8, 3.8), (.2, 3.8)], ALL, out=D(0, 1))
        S.sq(side, [P(sg * HW, H1, REACH), P(sg * HW, H1, REACH - 1), P(sg * HW, TOPP, REACH - 1), P(sg * HW, TOPP, REACH)], L01, D(sg, 0))

        # foot below the terraces
        pts = [(sg * half(q, 0), REACH * (1 - q)) for q in np.linspace(0, 1, 7)]
        if sg < 0: pts = pts[::-1]
        w = [xz(*p) for p in pts]; ln = sum(math.dist(w[i], w[i + 1]) for i in range(6))
        fc = S.chart(ln, H0 - 13, 5, WHITE)
        concrete(fc, fc.X > -1, WHITE, 3.6)
        curtain(fc, fc.box(1, 3, ln - 1, 7.5), 0, 3, 3, 4.5, '#3c4246', '#6a6a66', -.6, fit(.8, .5), fit(1.3, .9), GOLD, 4, exact=3)
        fc.put(fc.Y > fc.h - 2.2, WHITE, .6, .85)
        fc.light(glow, (fit(.25, .08) + .4 * rise * np.exp(-fc.Y / 6)) * (~fc.G))
        st = Strip(S, fc, w, 13); st.full()
        st.ledge(0, fc.h - 2.2, ln, fc.h, 0, .7, sidew, L01, 'tb', top=topw, bot=soff)

    # ---------------- roof of the wedge and its skylight
    ring = [xz(-half(q, 1), REACH * (1 - q)) for q in np.linspace(1, 0, 7)] + [xz(half(q, 1), REACH * (1 - q)) for q in np.linspace(0, 1, 7)]
    R = Roof(S, ring, H1, 5, ANG); rc = R.c
    membrane(rc, rc.X > -1, '#a09c94')
    cu, cv = R.uv(xz(1, 0))
    sky = (np.abs(rc.X - cu) < 7.5 - (cv - rc.Y) * .08) & (cv - rc.Y > 18) & (cv - rc.Y < 52)
    skylight(rc, sky, cv - rc.Y, rc.X - cu, 3, fit(1.2, .3))
    foliage(rc, (R.edge < 3.5) & (R.edge > .8) & ~sky, .8, 2)
    R.build()
    drum = [loc(p) for p in parts['w742205648']['f']]
    drum = orient([xz(*p) for p in drum])
    ln = sum(math.dist(drum[i], drum[i + 1]) for i in range(len(drum) - 1)) + math.dist(drum[-1], drum[0])
    dc = S.chart(ln, 85.3 - H1, 4, WHITE); concrete(dc, dc.X > -1, WHITE, 0)
    curtain(dc, dc.box(0, 1.5, ln, 6.5), 0, 1.5, 3, 5, '#3a4248', '#c8c4ba', -.3, fit(.85, .1), fit(1.4, .5), GOLD, 3, exact=2)
    dc.light(glow, body * .6 * (~dc.G))
    Strip(S, dc, drum + drum[:1], H1).full()
    S.poly(topw, drum, lambda x, z: (x, 85.3, z), [0, 1, 0], uv=np.full((len(drum), 2), 3.))

    # ---------------- spine
    Y0, Y1 = 13, 85.3
    def plain(a, b, ppm=3, k=.12):
        f, c = wall(S, a, b, Y0, Y1, ppm); concrete(c, c.X > -1, WHITE, 3.6, H0 - Y0, vj=6)
        c.light(glow, k / .12 * body + .2 * rise * np.exp(-np.maximum(c.Y - 8, 0) / 20)); f.full(); return f

    plain((-48.4, 0), (-20, 0), k=.15); plain((20, 0), (47, 0), k=.15)
    # short ends: a column of balcony ends
    for a, b in (((-48.3, -14.9), (-48.4, 0)), ((47, 0), (47.2, -11))):
        f, c = wall(S, a, b, Y0, Y1, 5); concrete(c, c.X > -1, WHITE, 3.6, H0 - Y0)
        c.light(glow, body + .15 * rise * np.exp(-np.maximum(c.Y - 8, 0) / 20))
        m = c.box(c.w - 3.2, 10.8, c.w - .6, 66.6) if a[0] < 0 else c.box(.6, 10.8, 3.2, 66.6)
        rooms(c, m, (c.w - 3.2) if a[0] < 0 else .6, 10.8, 3.2, 3.6, 1.2, .3, .6, .9, WHITE, lit, fit(1.5, 1.3), fit=fit)
        f.full()
    for a, b in (((47.2, -11), (42.2, -11)), ((42.2, -11), (42.1, -15)), ((42.1, -15), (35.8, -15)), ((35.8, -15), (35.8, -18.5)), ((-33, -18.5), (-33, -14.9)), ((-33, -14.9), (-48.3, -14.9))):
        plain(a, b, 2.5)
    # rear: long balconies between solid cores
    f, c = wall(S, (35.8, -18.5), (-33, -18.5), Y0, Y1, 6, reach=2.2, cavity=.3, glass=0)
    c.gain_ao, c.bump, c.fill = .6, .35, K.get('fill', .3)
    concrete(c, c.X > -1, WHITE, 3.6, 10.8)
    c.light(glow, body + .15 * rise * np.exp(-np.maximum(c.Y - 6, 0) / 20))
    m0, m1, b0, b1 = 6., c.w - 6., 10.8, 10.8 + 15 * 3.6
    nb = 12; bw = (m1 - m0) / nb
    rooms(c, c.box(m0, b0, m1, b1), m0, b0, bw, 3.6, 1.4, .7, .75, .9, WHITE, lit, K.get('win', fit(1.5, 1.3)), glass='#4c5054', fit=fit)
    # dark slots between the cores and the balcony field
    for a in (m0 - 1.6, m1):
        q = c.box(a, 4, a + 1.6, b1); c.glass(q, '#30343a', -.8, WARM * fit(.12, .03), .4)
    c.light(glow, np.where(c.Y > b1, fit(.35, 0), 0))
    f.rect(0, 0, m0, c.h); f.rect(m1, 0, c.w, c.h); f.rect(m0, b1, m1, c.h); f.rect(m0, 0, m1, b0)
    f.rect(m0, b0, m1, b1, 0, L12); f.rect(m0, b0, m1, b1, -1.2, NEAR)
    for k in range(16):
        v = b0 + k * 3.6; f.ledge(m0, v - .1, m1, min(v + 1.65, b1 + .01), -1.2, .2, side, NEAR, 'tb', top=topw, bot=soff)
    for i in range(1, nb): f.ledge(m0 + i * bw, b0, m0 + i * bw + .7, b1, -1.2, .1, side, NEAR, 'lr')
    S.sq(side, [f.at(m0, b0, -1.2), f.at(m0, b1, -1.2), f.at(m0, b1, 0), f.at(m0, b0, 0)], NEAR, f.tu)
    S.sq(side, [f.at(m1, b0, -1.2), f.at(m1, b1, -1.2), f.at(m1, b1, 0), f.at(m1, b0, 0)], NEAR, -f.tu)
    f.ledge(m0, b1 - .2, m1, b1 + .6, -1.2, .4, side, L01, 'tb', front=topw)

    sp = [xz(*p) for p in ((-48.4, 0), (47, 0), (47.2, -11), (42.2, -11), (42.1, -15), (35.8, -15), (35.8, -18.5), (-33, -18.5), (-33, -14.9), (-48.3, -14.9))]
    R = Roof(S, sp, Y1, 4, ANG); membrane(R.c, R.c.X > -1, '#9a968e')
    cu, cv = R.uv(xz(0, -9)); plant(R.c, cu - 20, cv - 5, cu + 20, cv + 4, rng, 8); R.build()
    parapet(S, sp, Y1, 1., side, L01)
    x, z = xz(-36, -7); block(S, side, topw, x, Y1, z, 5, 4, 3, ANG)
    x, z = xz(30, -8); block(S, side, topw, x, Y1, z, 4, 4, 3.5, ANG)

    # ---------------- garden wings
    leaf = S.swatch('leaf', '#4a6230', .9, e=(.03, .035, .01), inner=.4, var=.35)
    leaf2 = S.swatch('leaf2', '#5e7436', .9, e=(.04, .04, .012), inner=.4, var=.35)
    for pid, top in (('w742205652', 20.5), ('w742205651', 18.)):
        ring = orient(parts[pid]['f'])
        # only the outer edges show
        for i in range(len(ring)):
            a, b = ring[i], ring[(i + 1) % len(ring)]; ln = math.dist(a, b)
            mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); s, n = loc(mid)
            if ln < 20 or (abs(s) < 49 and -19 < n < 1): continue
            c = S.chart(ln, top - 13, 5, WHITE); concrete(c, c.X > -1, WHITE, 0)
            curtain(c, c.box(.8, .8, ln - .8, top - 13 - 1.6), 0, .8, 3, top - 13 - 2.4, '#3a4044', '#5a5a58', -.8, fit(.8, .45), fit(1.3, .9), GOLD, 4, exact=3)
            c.light(glow, fit(.3, .08) * (~c.G))
            f = Face.wall(S, c, a, b, 13); f.full()
            f.ledge(0, c.h - 1.6, ln, c.h + .6, 0, .6, sidew, L01, 'tb', front=sidew, top=topw)
            for u in np.arange(0, ln, 9): f.ledge(u, 0, u + .8, c.h - 1.6, 0, .5, sidew, NEAR, 'lr', front=sidew)
        R = Roof(S, ring, top, 5, ANG); rc = R.c
        foliage(rc, rc.X > -1, 1.5, 3.5)
        keep = np.zeros_like(R.m)
        if pid == 'w742205652':
            cu, cv = R.uv((383.2, -986.3)); keep = pool(rc, cu, cv, 11, 6.6, R.rot(.29))
            path = (np.abs(rc.Y - cv - 14 - 4 * np.sin(rc.X / 9)) < 1.3) & ~keep
            rc.put(path, '#b0a48e', .2, .8, GOLD * .12)
            keep |= path
        R.build()
        # tree crowns
        ys, xs = np.nonzero((R.edge > 3) & ~keep)
        for k in rng.choice(len(ys), min(len(ys), 60 if pid.endswith('2') else 18), replace=False):
            x, z = rc.X[ys[k], xs[k]], rc.Y[ys[k], xs[k]]; wx, wz = R.xz(x, z); s, n = loc((wx, wz))
            if n > -1 and abs(s) < half(max(0, 1 - n / REACH), 0) + 2: continue
            if n <= 0 and s > -50 and n > -20: continue
            r = rng.uniform(2.2, 4.2)
            blob(S, leaf if k % 2 else leaf2, wx, top + r * .7, wz, r, r * .9, r, L01 if k % 3 == 0 else NEAR, 6, int(k))
