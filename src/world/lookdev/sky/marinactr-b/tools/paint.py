"""Facade and roof patterns painted as relief, albedo and light."""
import numpy as np
from bake import col, hash2, noise

WARM = np.array([1.0, .78, .56], np.float32)
GOLD = np.array([1.0, .82, .62], np.float32)
NEUT = np.array([1.0, .86, .68], np.float32)
COOL = np.array([.80, .90, 1.05], np.float32)
BLUE = np.array([.45, .55, 1.2], np.float32)
GREY = np.array([.84, .85, .88], np.float32)  # city glow on pale concrete
LAMP = np.array([1.0, .80, .60], np.float32)
FIT = 1.  # strength of the night refit: 1 matches recent photos, lower values move toward the earlier, brighter look


def fitter(K):
    f = K.get('fit', FIT)
    # eased so that half strength also looks halfway
    return lambda old, new: old + (new - old) * (1 - (1 - f) ** 1.5)


def share(i, j, m, score, lit):
    """Lights exactly `lit` of the cells inside m, highest scores first."""
    if not m.any(): return np.zeros_like(score, np.float32)
    _, k = np.unique((i[m].astype(np.int64) + 4096) * 8192 + j[m].astype(np.int64) + 4096, return_index=True)
    s = np.sort(score[m][k])[::-1]; n = int(round(len(s) * lit))
    return (score >= s[n - 1]).astype(np.float32) if n else np.zeros_like(score, np.float32)


def guests(i, j, m, lit, seed):
    """Hotel rooms in use: mostly single, with some pairs and the odd run of three."""
    if not m.any(): return np.zeros_like(i, np.float32)
    i0, j0 = int(i[m].min()), int(j[m].min())
    I, J = (i - i0).astype(int), (j - j0).astype(int)
    W, H = I[m].max() + 1, J[m].max() + 1
    have = np.zeros((H, W), bool); have[J[m], I[m]] = True
    x, y = np.meshgrid(np.arange(W) + i0, np.arange(H) + j0)
    # loose patches over the face
    s = hash2(x, y, seed + 43) + .25 * hash2(np.floor(x / 5), np.floor(y / 4), seed + 42) + .1 * hash2(y, y * 0, seed + 44)
    s = np.where(have, s, -9.); on = np.zeros((H, W), np.float32)
    pair = hash2(x, y, seed + 41)
    for _ in range(int(round(have.sum() * lit))):
        b, a = np.unravel_index(np.argmax(s), s.shape); on[b, a] = 1; s[b, a] = -9
        for da, db in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)):
            c, d = a + da, b + db
            if 0 <= c < W and 0 <= d < H and have[d, c] and not on[d, c]:
                s[d, c] += .5 if db == 0 and da == 1 and pair[b, a] < .3 else (-.7 if da == 0 or db == 0 else -.25)
    return on[np.clip(J, 0, H - 1), np.clip(I, 0, W - 1)] * m


def tenants(i, j, m, lit, seed, cluster):
    """Office floors in use: long runs with dark gaps between them."""
    o = np.floor(hash2(j, j * 0, seed + 40) * cluster)
    return share(i, j, m, .8 * hash2(np.floor((i + o) / cluster), j, seed + 45) + .2 * hash2(j, j * 0, seed + 46) + .06 * hash2(i, j, seed + 47), lit)


def grid(c, u0, v0, bw, fh):
    gu, gv = (c.X - u0) / bw, (c.Y - v0) / fh
    i, j = np.floor(gu), np.floor(gv)
    return i, j, (gu - i) * bw, (gv - j) * fh


def rooms(c, m, u0, v0, bw, fh, depth=1.8, fin=.45, slab=.45, rail=.9, wall='#e4e0d6', lit=.4, gain=1.6, glass='#55585a', stagger=0., railc=None, warm=WARM, fit=None):
    """Deep balcony coffers: slab, balustrade, party fins and a glazed back wall."""
    j = np.floor((c.Y - v0) / fh); off = (j % 2) * stagger * bw
    gu = (c.X - u0 + off) / bw; i = np.floor(gu); x = (gu - i) * bw; y = (c.Y - v0) - j * fh
    r1, r2, r3 = hash2(i, j, c.seed), hash2(i, j, c.seed + 7), hash2(i, j, c.seed + 13)
    W = col(wall)
    # back wall: shaded concrete with a glazed door
    c.put(m, W * .7, 0., .8)
    win = m & (x > fin + .25) & (x < bw - .25) & (y > slab) & (y < fh - .2)
    t = np.clip((y - slab - rail) / max(.5, fh - slab - rail), 0, 1)
    g = col(glass) * ((.92 + .16 * r1) * (1.3 - .55 * t))[..., None]
    g = np.where((r2 > .85)[..., None], g * 1.3, g)
    run = hash2(np.floor((i + np.floor(hash2(j, j * 0, c.seed) * 3)) / 3), j, c.seed + 21)
    on = ((r1 * .5 + run * .5 - .5) * 1.4 + .5 < lit).astype(np.float32)
    temp = np.where((r3 > .85)[..., None], NEUT, warm)
    shade = (.8 + .35 * t) * (.75 + .5 * r2)
    rest = warm * .05; amb = warm * .02
    if fit:
        on = guests(i, j, m, lit, c.seed)
        temp = np.where((r3 > .8)[..., None], NEUT * .5 + COOL * .5, fit(warm, LAMP))
        rest = fit(rest, GREY * .02); amb = fit(amb, GREY * .005)
    e = temp * (on * shade * gain)[..., None] + rest
    c.glass(win, g, 0., e, .4)
    glow = (on * (.3 + .4 * r2) * gain)[..., None] * temp
    c.I += np.where(m[..., None], glow * .12 + amb, 0)
    # balustrade, seen as a pale band from afar
    bal = m & (y >= slab) & (y < slab + rail)
    bars = np.where(np.mod(x, .6) < .3, 1., .9)
    rc = col(railc) if railc else W
    c.put(bal, rc * np.where(y > slab + rail - .2, 1., bars)[..., None], depth - .2, .8)
    c.I[bal] = c.I[bal] * .7 + amb
    sl = m & (y < slab); c.put(sl, W, depth + .1, .8); c.I[sl] = c.I[sl] * .7 + amb
    fn = m & (x < fin); c.put(fn, W, depth, .8); c.I[fn] *= .7
    return i, j


def coffers(c, m, u0, v0, bw, fh, fin=.9, band=1.6, wall='#f2efe8', lit=.6, gain=1.4, glass='#3a3e44', warm=WARM, off=.12, fit=None, body=None):
    """The same coffers drawn for distance: flat tones, hard edges and no fine detail."""
    i, j, x, y = grid(c, u0, v0, bw, fh)
    r1, r2, r3 = hash2(i, j, c.seed), hash2(i, j, c.seed + 7), hash2(i, j, c.seed + 13)
    run = hash2(np.floor((i + np.floor(hash2(j, j * 0, c.seed) * 3)) / 3), j, c.seed + 21)
    on = ((r1 * .6 + run * .4 - .5) * 1.4 + .5 < lit).astype(np.float32)
    temp = np.where((r3 > .85)[..., None], NEUT, warm)
    t = np.clip((y - band) / (fh - band), 0, 1)
    c.put(m, wall, 0., .8)
    win = m & (x >= fin) & (y >= band)
    g = col(glass) * (1.15 - .3 * t)[..., None]
    e = temp * (on * (.75 + .5 * r2) * gain)[..., None] + warm * (off * (1 - on))[..., None]
    if fit:
        # the lit room shows through part of the opening; the rest of the recess stays in shade
        on = guests(i, j, m, lit, c.seed)
        temp = np.where((r3 > .8)[..., None], NEUT * .5 + COOL * .5, fit(warm, LAMP))
        u = (x - fin) / (bw - fin); ins = fit(0., .125) * (.6 + .8 * r1)
        core = np.where((u >= ins) & (u < 1 - ins), 1., fit(1., .45)) * (1 - fit(0., .25) * t)
        e = temp * (on * core * (.75 + .6 * r2) * gain)[..., None] + fit(warm, GREY) * off
        c.glass(win, g, 0., e, .5)
        # slab edges catch more of the glow than the fins
        c.I += np.where((m & ~win)[..., None], (on * .04 * gain)[..., None] * temp + body * np.where(y < band, 1., fit(1., .65))[..., None], 0)
        return
    c.glass(win, g, 0., e, .5)
    c.I += np.where((m & ~win)[..., None], (on * .05 * gain)[..., None] * temp, 0)


def concrete(c, m, base='#e2ded4', joint=3.6, v0=0., h=0., vj=0.):
    c.put(m, base, h, .85)
    c.vary(.035, 6, 1, m); c.vary(.02, .7, 2, m)
    if joint:
        y = np.mod(c.Y - v0, joint); g = m & (y < max(.12, c.sy))
        c.A[g] *= .9; c.H[g] -= .06
    if vj:
        g = m & (np.mod(c.X, vj) < max(.1, c.sx)); c.A[g] *= .9


def curtain(c, m, u0, v0, bw, fh, glass='#3c4854', frame='#5a6066', h=0., lit=.5, gain=1.3, temp=NEUT, cluster=6, spandrel=0., spc='#2c3238', fw=.12, var=.25, zone=None, exact=0):
    i, j, x, y = grid(c, u0, v0, bw, fh)
    r1, r2 = hash2(i, j, c.seed), hash2(i, j, c.seed + 3)
    zi = np.floor((i + np.floor(hash2(j, j * 0, c.seed) * cluster)) / cluster)
    rz = hash2(zi, j, c.seed + 5) if zone is None else zone
    g = col(glass) * (1 - var / 2 + var * r1)[..., None]
    blind = (r2 > .8) & (y > fh * (.4 + .5 * r1))
    g = np.where(blind[..., None], g * 1.6 + .03, g)
    on = tenants(i, j, m, lit, c.seed, exact) if exact else ((rz * .75 + r2 * .25) < lit).astype(np.float32)
    t = np.clip(y / fh, 0, 1)
    shade = (.45 + .9 * t ** 1.5) * (.6 + .8 * hash2(zi, j, c.seed + 9)) * (.8 + .4 * r1)
    # ceiling fittings and furniture silhouettes
    shade = shade + .6 * ((np.mod(x, 1.5) < .7) & (np.abs(t - .86) < .04))
    shade = shade * np.where((t < .25 + .12 * hash2(np.floor(c.X / .9), j, 3)) & (spandrel < .5), .55, 1.)
    e = temp * (on * shade * gain * np.where(blind, .55, 1.))[..., None]
    c.glass(m, g, h, e)
    c.R[m & blind] = .3
    if spandrel: c.put(m & (y < spandrel), spc, h, .4)
    f = max(fw, c.sx * .9)
    c.put(m & ((x < f) | (y < f)), frame, h + .08, .5)


def shops(c, m, v0, v1, unit=9., gain=1.8, h=0., pier='#8a8478'):
    i = np.floor(c.X / unit); x = c.X - i * unit; t = (c.Y - v0) / (v1 - v0)
    r = hash2(i, i * 0 + 1, c.seed)
    pal = np.array([GOLD, NEUT, WARM, COOL * .9, GOLD], np.float32)
    temp = pal[(r * 5).astype(int) % 5]
    cl = noise(c.H.shape, (max(1, .6 / c.sy), max(1, .8 / c.sx)), c.seed + 4)
    hue = np.dstack([noise(c.H.shape, max(1, 1.2 / c.sx), c.seed + k) for k in (5, 6, 7)])
    shade = (.5 + .8 * np.clip(t, 0, 1)) * (1 + .45 * cl) * (.6 + .6 * hash2(i, i * 0, 11))
    e = temp * (1 + .25 * hue) * (shade * gain)[..., None]
    g = col('#3a3c3c') * (1 + .5 * cl)[..., None] + .02 * (hue + 1)
    c.glass(m, g, h, e)
    c.put(m & (np.mod(x, 2.25) < max(.1, c.sx)), '#4a4a48', h + .05, .5)
    c.put(m & (np.abs(t - .72) < .025), '#4a4a48', h + .05, .5)
    c.put(m & (x < .7), pier, h + .5, .7)


def slats(c, m, pitch=.6, h=0., pal=('#8a6c50', '#9c7c5c', '#7a5e46', '#a88a68', '#6e5642'), length=9.):
    """Staggered bronze louvres."""
    j = np.floor(c.Y / pitch); y = c.Y / pitch - j
    u = c.X / length + hash2(j, j * 0, c.seed) * 3; i = np.floor(u)
    P = np.array([col(p) for p in pal]); k = (hash2(i, j, c.seed) * len(P)).astype(int) % len(P)
    a = P[k] * (.9 + .2 * hash2(i, j, 4))[..., None]
    gap = (y < .22) | ((u - i) * length < max(.08, c.sx))
    a = np.where(gap[..., None], col('#3a3028'), a * (.85 + .3 * (1 - y))[..., None])
    c.put(m, a, h + .3 * (1 - y) * (~gap), .45)


def foliage(c, m, h=1., scale=2.5, dark='#2c3d1e', light='#6c8040', seed=0):
    s = max(1., scale / c.sx)
    n = noise(c.H.shape, s, c.seed + seed) * .7 + noise(c.H.shape, max(1., s / 3), c.seed + seed + 1) * .5
    t = np.clip(n * .9 + .5, 0, 1)
    a = col(dark) + (col(light) - col(dark)) * t[..., None]
    c.put(m, a, h + n * scale * .6, .9)


def membrane(c, m, base='#8e8a82', tile=6.):
    c.put(m, base, 0., .9)
    i, j, x, y = grid(c, 0, 0, tile, tile)
    k = (.95 + .1 * hash2(i, j, c.seed)) * np.where((x < c.sx * 1.1) | (y < c.sy * 1.1), .85, 1.)
    c.A *= np.where(m, k, 1.)[..., None]
    c.vary(.08, 14, 21, m); c.vary(.04, 2, 22, m)


def pool(c, cu, cv, hu, hv, ang=0.):
    dx, dy = c.X - cu, c.Y - cv; ca, sa = np.cos(ang), np.sin(ang)
    a, b = dx * ca + dy * sa, -dx * sa + dy * ca
    deck = (np.abs(a) < hu + 4) & (np.abs(b) < hv + 4)
    c.put(deck, '#b8a88e', .1, .8); c.vary(.08, 1.5, 31, deck)
    q = (np.abs(a / hu) ** 4 + np.abs(b / hv) ** 4)
    w = q < 1
    c.put((q < 1.35) & ~w, '#d8d4c8', .25, .6)
    t = np.clip(q, 0, 1)[..., None]
    wc = col('#1f7f9c') * (1 - t) + col('#58b8c4') * t
    c.glass(w, wc, -.2, (col('#30c0e0') * (.5 + .6 * t)), .1)
    c.vary(.08, 1.2, 32, w)
    for k in range(-int(hu), int(hu), 3):
        c.put((np.abs(a - k) < .5) & (np.abs(b - hv - 2.4) < 1), '#e8e4da', .5, .7)
    return deck


def court(c, cu, cv, hu, hv, ang=0.):
    dx, dy = c.X - cu, c.Y - cv; ca, sa = np.cos(ang), np.sin(ang)
    a, b = np.abs(dx * ca + dy * sa), np.abs(-dx * sa + dy * ca)
    c.put((a < hu) & (b < hv), '#4e6a4a', .05, .8)
    ia, ib = hu * .62, hv * .57
    c.put((a < ia) & (b < ib), '#3e5a80', .05, .8)
    w = max(.15, c.sx * .8)
    ln = ((np.abs(a - ia) < w) & (b < ib)) | ((np.abs(b - ib) < w) & (a < ia)) | ((np.abs(b - ib * .75) < w) & (a < ia)) | ((np.abs(a - ia * .54) < w) & (b < ib * .75)) | ((b < w) & (a < ia * .54))
    c.put(ln, '#d0d0c8', .05, .8); c.put((a < w) & (b < ib + 1), '#303030', 1., .8)


def skylight(c, m, along, across, pitch=2.5, glow=1.):
    rib = np.mod(along, pitch) < max(.2, c.sx * 1.2)
    rib |= np.mod(across, pitch * 1.5) < max(.15, c.sx)
    c.glass(m, '#6e8490', 1.5 + .8 * np.cos(across * .2), NEUT * glow * (.7 + .3 * np.cos(along * .4))[..., None], .15)
    c.vary(.1, 3, 41, m)
    c.put(m & rib, '#b8bcbc', 2.4, .5)


def plant(c, u0, v0, u1, v1, rng, n=6):
    """A fenced plant court with chillers and ducts."""
    m = c.box(u0, v0, u1, v1); c.put(m, '#6e6c68', .1, .9)
    c.put(m & ~c.box(u0 + .5, v0 + .5, u1 - .5, v1 - .5), '#a8a8a4', 2.5, .6)
    w = (u1 - u0 - 3) / n
    for k in range(n):
        a = u0 + 1.5 + k * w; b = v0 + 1.5 + rng.uniform(0, 1)
        d = min(v1 - v0 - 3, rng.uniform(3, 7))
        q = c.box(a, b, a + w * .8, b + d); c.put(q, '#b4b6b4', 2.2, .5)
        for f in range(max(1, int(d / 2.5))):
            r = np.hypot(c.X - (a + w * .4), c.Y - (b + 1.3 + f * 2.5))
            c.put(q & (r < min(1., w * .3)), '#3c3e40', 2.3, .6)
        if v1 - (b + d) > 3: c.put(c.box(a + w * .3, b + d, a + w * .5, v1 - 1), '#9a9c9c', 1., .5)
