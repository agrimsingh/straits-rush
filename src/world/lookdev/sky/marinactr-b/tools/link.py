"""One Raffles Link: silver sunshade exoskeleton between dark glass ends."""
import math
import numpy as np
from bake import *
from paint import *

SILVER = '#dcdedd'
STONE = '#b4a48c'


def louvres(c, m, y, led, fill=.22):
    """Horizontal sunshade blades; y is metres inside the band."""
    ph = np.mod(y, .8) / .8
    a = col(SILVER) * (.88 + .15 * ph)[..., None]
    a = np.where((ph < .2)[..., None], col('#b4b8b8'), a)
    c.put(m, a, 1.6 + .15 * ph, .5)
    c.light(COOL, np.where(m, fill, 0))
    if led: c.E[m & (ph > .4) & (ph < .8)] = BLUE * led


def build(S, parts, K):
    rng = np.random.default_rng(11)
    ring = orient(parts['w46594821']['f'])
    # Night light fitted to photos: broken runs of cool-white offices behind an unlit screen.
    fit = fitter(K)
    lit = K.get('office', fit(.82, .36)); win = K.get('owin', fit(1.3, 1.2))
    temp = COOL * fit(.5, .75) + NEUT * fit(.5, .25); edge = COOL * fit(.2, .04)
    sil = S.swatch('l-sil', SILVER, .4, e=COOL * fit(.06, .025), inner=.6)
    soff = S.swatch('l-soff', '#8a8e90', .5, e=COOL * fit(.12, .04), inner=.4)
    stone = S.swatch('l-stone', STONE, .8, e=GOLD * .2)
    dk = S.swatch('l-dk', '#3a4046', .5, e=(.01, .01, .015))
    B, FH, NFL, TOP = 8., 5.2, 5, 40.
    HEAD = B + FH * NFL  # 34
    led = K.get('led', fit(.8, 0.))

    def base(c, shops_on=True):
        m = c.Y < B; concrete(c, m, STONE, 1.2, 0, vj=2.4)
        if shops_on and c.w > 8: shops(c, c.box(1, 0, c.w - 1, 5.2), 0, 5.2, 9, fit(1.6, 1.3), -.8, STONE)
        c.light(GOLD, np.where(m & ~c.G, fit(.25, .15), 0))

    n = len(ring)
    for i in range(n):
        a, b = ring[i], ring[(i + 1) % n]; L = math.dist(a, b)
        t = unit([b[0] - a[0], b[1] - a[1]]); out = np.array([-t[1], t[0]])
        long_ = L > 90
        east = out[0] > .5
        if long_:
            c = S.chart(L, TOP, 6, SILVER, .5, glass=.16, reach=2.5, cavity=.35)
            c.gain_ao, c.bump, c.fill = .4, .2, .3
            f = Face.wall(S, c, a, b, 0)
            base(c)
            nb = round(L / 9); bw = L / nb
            m = (c.Y >= B) & (c.Y < HEAD)
            curtain(c, m, 0, B, 1.5, FH, '#5e6c70', '#7e8688', 0, lit, win, temp, 12, 0, '#a4a8a8', .12, .1, exact=12)
            _, j, x, y = grid(c, 0, B, bw, FH)
            band = m & (y < 2.6)
            louvres(c, band, y, led * (1. if east else 0.), fit(.22, .05))
            c.put(m & (np.mod(c.X, bw / 2) < .6), SILVER, 2.0, .5)
            up = c.Y >= HEAD
            curtain(c, up, 0, HEAD, 1.5, TOP - HEAD, '#5e6c70', '#7e8688', -1.5, fit(.9, .2), win, fit(NEUT, temp), 12, 1.0, '#b0b4b4', .12, .1, exact=12)
            c.put(up & (c.Y > TOP - 1.2), SILVER, .5, .5, BLUE * led * .5 + edge * fit(0., 1.) if east else edge)
            c.put(up & (x < .9), SILVER, 1., .4)
            f.rect(0, 0, L, TOP, 0, FAR)
            f.rect(0, 0, L, HEAD, 0, MID)
            f.rect(0, 0, L, HEAD, -1.4, NEAR)
            f.rect(0, HEAD, L, TOP, -3.5, L01)
            # plinth face
            f.ledge(0, 5.2, L, B, -1.4, .2, stone, NEAR, 'tb')
            f.rect(0, 0, L, 5.2, -.6, NEAR)
            for k in range(NFL):
                v = B + k * FH
                f.ledge(0, v, L, v + 2.6, -1.4, .3, sil, NEAR, 'tblr', bot=soff)
            f.ledge(0, HEAD - .3, L, HEAD + .2, -3.5, .3, sil, L01, 't', front=sil)
            for q in range(2 * nb + 1):
                u = min(q * bw / 2, L - .4)
                f.ledge(u, B, u + .4, HEAD, -1.4, .6, sil, NEAR, 'lr', front=sil)
                if q % 2 == 0:
                    # raking bracket over the set-back floor
                    f.ledge(u, HEAD, u + .6, TOP - .8, -3.5, -.4, sil, NEAR, 'tlr', front=sil)
            f.ledge(0, TOP - 1.0, L, TOP, -3.5, .2, sil, L01, 'tb', bot=soff)
            # end caps of the recess
            for u, sg in ((0, 1), (L, -1)):
                S.sq(dk, [f.at(u, 0, -3.5), f.at(u, TOP, -3.5), f.at(u, TOP, 0), f.at(u, 0, 0)], NEAR, f.tu * sg)
                S.sq(dk, [f.at(u, HEAD, -3.5), f.at(u, TOP, -3.5), f.at(u, TOP, 0), f.at(u, HEAD, 0)], MID, f.tu * sg)
        else:
            c = S.chart(L, TOP, 5 if L > 12 else 3, '#3a4654', .3, glass=.24)
            f = Face.wall(S, c, a, b, 0); base(c, L > 12)
            m = c.Y >= B
            curtain(c, m, 0, B, 1.6, FH, '#4a5c6c', '#7a848c', 0, fit(.68, .36), win * .92, temp, 6, .9, '#56626c', .1, .25, exact=6)
            c.put(c.Y > TOP - 1.2, SILVER, .6, .5, edge)
            f.full()
            if L > 12: f.ledge(0, TOP - 1.2, L, TOP, 0, 1., sil, L01, 'tblr', bot=soff)
    R = Roof(S, ring, TOP, 4, math.atan2(-.87, .49)); rc = R.c
    membrane(rc, rc.X > -1, '#8c8c8a')
    rc.put(R.edge < 1.2, SILVER, 1., .5)
    cu, cv = R.uv((317, -1001))
    plant(rc, cu - 30, cv - 9, cu + 5, cv + 9, rng, 7); plant(rc, cu + 15, cv - 7, cu + 40, cv + 7, rng, 5)
    R.build()
    ang = math.atan2(-.87, .49)
    for u, w, h in ((-12, 14, 3.5), (27, 10, 3), (-50, 5, 4)):
        x, z = R.xz(cu + u, cv); block(S, S.swatch('plant', '#a0a2a2', .6, inner=.6, var=.1), S.swatch('plantt', '#b0b2b2', .6, inner=.9, var=.1), x, TOP, z, w, 6, h, ang, ALL)
