"""Detailed facade models of the tower, one builder per surface style."""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from baker import GBuf, lin, blur, noise
import nightfit

F = 4.5      # storey height
BAY = 1.5    # curtain wall module
BASE = 9.5   # top of the lobby
FONT = '/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf'

# Tunables for a bake.
LOOK = dict(lit=0.42, gain=1.15, mullion=0.12, transom=0.16, spine=0.3, sign=0.55, dim=0.035, grid=0.04)

GLASS_BODY = lin('#173434')
SPANDREL = lin('#4a7370')
MULLION = lin('#b4c0c0')
TRANSOM = lin('#a4b0b0')


def temp(t):
    """0 cool white .. 1 warm."""
    a, b, c = np.array([0.92, 0.99, 1.04]), np.array([1.08, 0.97, 0.80]), np.array([1.18, 0.9, 0.62])
    return (a + (b - a) * t * 2 if t < 0.5 else b + (c - b) * (t * 2 - 1)).astype(np.float32)


class Tenancy:
    """Which parts of each floor are lit. Shared by all faces so a lit floor wraps the corners."""

    def __init__(self, seed, floors=40, lit=0.34):
        r = np.random.default_rng(seed)
        self.level = np.zeros(floors); self.warm = np.zeros(floors); self.blind = np.zeros(floors)
        k = 0; prev = False
        while k < floors:
            n = int(r.choice([1, 1, 1, 2, 2]))
            # alternate busy and quiet floors so no long stretch of the shaft goes black
            on = r.random() < (0.45 if prev else 0.85)
            lvl = np.clip(lit * (r.uniform(1.1, 1.5) if on else r.uniform(0.5, 0.75)), 0, 0.95)
            w = np.clip(r.normal(0.58, 0.16), 0.15, 0.95); b = r.uniform(0, 0.5)
            for j in range(k, min(floors, k + n)):
                self.level[j] = np.clip(lvl * r.uniform(0.85, 1.1), 0, 1); self.warm[j] = w; self.blind[j] = b
            k += n; prev = on
        # the top floors under the sign stay quieter, as in the night photos
        self.level[31:] *= 0.6


def interior(g, ys, width, clear, rng, level, warm, blind, pitch_up=0.22, depth=11.0, gain=1.0, force=None, night=None):
    """Trace one office floor: ceiling with fittings, partitions, columns, desks and blinds.
    Returns albedo, emission and glass weight for the rows `ys`."""
    T = g.t[ys]; S = g.s
    t0 = float(T.min()) - 0.5 / g.ky
    h = np.broadcast_to(T - t0, (len(T), g.W)).astype(np.float32)
    x = np.broadcast_to(S, h.shape).astype(np.float32)
    # lighting zones along the floor
    zones = []; s = -rng.uniform(0, 6); prev = rng.random() < level
    while s < width:
        w = float(rng.choice([3.0, 3.0, 3.0, 4.5, 6.0, 9.0]))
        # runs of lit bays along the floor
        on = rng.random() < np.clip(level + (0.12 if prev else -0.12) * (1 - abs(2 * level - 1)), 0, 1) if force is None else True
        prev = on
        b = (rng.uniform(0.6, 1.05) if on else 0.0) * (force or 1.0)
        zones.append((s, s + w, b, rng.uniform(0, 1), rng.uniform(5, depth)))
        s += w
    edges = np.array([z[1] for z in zones])
    zb = np.array([z[2] for z in zones], np.float32); zr = np.array([z[3] for z in zones], np.float32); zd = np.array([z[4] for z in zones], np.float32)
    zi = np.minimum(np.searchsorted(edges, x), len(zones) - 1)
    D = zd[zi]
    # ray rising into the room
    dc = (clear - h) / pitch_up
    hit_c = dc < D
    d = np.where(hit_c, dc, D)
    hb = h + d * pitch_up
    # ceiling fittings: rows of linear or square troffers
    kind = rng.integers(0, 3); px = [3.0, 2.4, 1.8][kind]; pz = [2.4, 3.0, 2.4][kind]
    fx = np.abs(((x + 0.7) / px) % 1 - 0.5) * px; fz = np.abs(((d + 0.4) / pz) % 1 - 0.5) * pz
    lx, lz = [(0.65, 0.22), (0.35, 0.35), (0.18, 0.9)][kind]
    lamp = hit_c & (fx < lx) & (fz < lz)
    pool = np.exp(-((fx / (px * 0.45)) ** 2 + (fz / (pz * 0.5)) ** 2))
    ceil = 0.65 + 0.4 * pool + lamp * 1.0
    # back wall with doors, cabinets and pictures
    seg = np.floor(x / 2.2)
    hsh = np.sin(seg * 12.9898 + rng.uniform(0, 100)) * 43758.5453; hsh = hsh - np.floor(hsh)
    wall = (0.55 + 0.5 * np.clip(hb / clear, 0, 1)) * (0.75 + 0.4 * hsh)
    wall = np.where((hsh > 0.7) & (hb < 2.1), wall * 0.45, wall)
    wall = np.where((hsh < 0.25) & (hb < 1.3), wall * 0.6, wall)
    L = np.where(hit_c, ceil, wall) * np.exp(-d / 22)
    # desks and screens near the glass, then partitions and columns
    for dd, top, per, fill, val in ((1.6, 0.85, 2.6, 0.8, 0.22), (1.9, 1.25, 1.3, 0.35, 0.15), (4.5, 1.4, 5.0, 0.6, 0.35)):
        hh = h + dd * pitch_up
        c = np.floor((x + dd * 3) / per); q = np.sin(c * 78.233 + dd) * 4375.85; q = q - np.floor(q)
        m = (hh < top) & (q < fill) & (d > dd)
        L = np.where(m, val * (0.7 + 0.6 * q), L); d = np.where(m, dd, d)
    colx = np.abs(((x + 3.0) / 9.0) % 1 - 0.5) * 9.0
    m = (colx < 0.45) & (d > 6.0)
    L = np.where(m, 0.5, L)
    # partitions between zones
    for z in zones:
        if z[3] < 0.6:
            L = np.where(np.abs(x - z[1]) < 0.12, L * 0.25, L)
    B = zb[zi] * (0.8 + 0.4 * zr[zi])
    # each pair of panes differs: a desk lamp, a screen, a half-drawn blind
    pc = np.floor(x / (BAY * 2)).astype(int)
    B = B * rng.choice([0.3, 0.75, 1.0, 1.1, 1.2], pc.max() + 1).astype(np.float32)[pc]
    def glow(B, reach=2.0, k=0.12):
        # spill from neighbouring lit zones
        spill = blur(B[:1].repeat(2, 0), reach * g.kx)[0][None, :] * k
        E = L * (B + spill) + (1 - np.minimum(B * 4, 1)) * LOOK['dim'] * (0.5 + 1.0 * zr[zi]) * np.clip(L, 0.5, 1.1)
        E = np.where(bl, (B + spill) * 0.4 + LOOK['dim'] * 0.5, E)
        # keep the lower part of each window darker so floors stay apart at distance
        return E * (0.55 + 0.6 * np.clip(h / clear * 1.6, 0, 1))
    # roller blinds, drawn per pair of bays
    pair = np.floor(x / (BAY * 2)).astype(int)
    nb = pair.max() + 1
    drop = np.where(rng.random(nb) < blind, rng.uniform(0.2, 0.95, nb), 0).astype(np.float32)[pair]
    bl = h > clear - drop * clear
    E = glow(B)
    col = temp(np.clip(warm + rng.normal(0, 0.06), 0, 1))
    emit = E[..., None] * col * gain
    # unlit floors keep a faint cool glow through the green glass
    cool = np.array([0.7, 1.0, 1.15], np.float32)
    emit = np.where((B < 0.01)[..., None], emit * cool, emit)
    # daylight: the room seen through tinted glass
    day = (0.35 + 0.65 * np.exp(-d / 6)) * np.clip(L, 0, 1.2)
    alb = GLASS_BODY * (0.7 + 0.6 * day[..., None]) + emit * 0.006
    if night is not None:
        # the fitted layout replaces only the emission, so daylight stays as baked before
        B = night[0](x); ng = night[1]
        E = glow(B, 1.0, 0.05)
        E = np.where(B > 0.01, E * np.clip((h / clear - nightfit.val('thin') * 0.5) / 0.25, 0.15, 1.0), E)
        emit = E[..., None] * temp(night[2]) * ng
        emit = np.where((B < 0.01)[..., None], emit * cool * (gain / ng), emit)
    alb = np.where(bl[..., None], lin('#4c6462') * (0.8 + 0.3 * zr[zi])[..., None], alb)
    gl = np.where(bl, 0.85, 1.0).astype(np.float32)
    return alb.astype(np.float32), emit.astype(np.float32), gl


def bays(w, bay=BAY):
    n = max(1, round(w / bay)); return n, w / n


def curtain(g, rng, ten, y0, lit=1.0, fins=False, bands=0, weight=1.0, dark=1.0, force=None, edge=True):
    """Unitised curtain wall: spandrel, vision glass over traced offices, mullion caps and transoms."""
    ch = g.ch; w, h = ch.w, ch.h
    n, bw = bays(w)
    g.fill(SPANDREL * dark, 0.25, 0.85, 0.0)
    k0 = int(math.floor((y0 - BASE) / F + 1e-3)); k1 = int(math.ceil((y0 + h - BASE) / F - 1e-3))
    for k in range(k0, k1):
        t = BASE + k * F - y0
        kk = int(np.clip(k, 0, len(ten.level) - 1))
        sp = 1.45 if k >= bands else 2.1
        clear = F - sp - 0.25
        ys, _ = g.span(0, t + sp, w, t + sp + clear)
        if ys.stop - ys.start > 1:
            night = None if force is not None else nightfit.row(ch.name, ch.kw.get('side'), k, w, lit, ten.level[kk])
            alb, em, gl = interior(g, ys, w, clear, rng, min(1, ten.level[kk] * lit), ten.warm[kk], ten.blind[kk] * 0.35, gain=LOOK['gain'], force=force, night=night)
            g.alb[ys] = alb * dark; g.emit[ys] = em; g.glass[ys] = gl * 0.8; g.rough[ys] = 0.08
        # spandrel panels, each pane leaning slightly
        for i in range(n):
            s = i * bw
            if k < bands:
                g.box(s, t, s + bw, t + sp, 0.12, lin('#a9b0b0') * rng.uniform(0.93, 1.03), 0.45, 0.0, bevel=0.05)
            else:
                v = rng.uniform(0.95, 1.05)
                g.box(s, t, s + bw, t + sp, 0.0, SPANDREL * v * dark, 0.2, 1.0)
        tw = LOOK['transom'] * weight
        g.box(0, t - tw / 2, w, t + tw / 2, 0.14, TRANSOM, 0.4)
        g.box(0, t + sp - tw / 2, w, t + sp + tw / 2, 0.16, TRANSOM, 0.4)
        g.box(0, t + sp + clear - 0.03, w, t + sp + clear + 0.03, 0.05, lin('#56686a'), 0.4)
    mw = LOOK['mullion'] * weight
    # wider shadow gaps at every second mullion keep the window rhythm at distance
    gap = (np.abs(((g.s / (bw * 2)) + 0.5) % 1 - 0.5) * bw * 2 < 0.38)
    g.emit *= np.where(gap, nightfit.val('gap'), 1.0)[..., None]
    for i in range(n + 1):
        s = i * bw
        if fins:
            g.box(s - 0.16, 0, s + 0.16, h, 0.6, lin('#b8bcbc') * rng.uniform(0.95, 1.02), 0.35, bevel=0.14)
        else:
            heavy = 1.25 if i % 6 == 0 else 1.0
            g.box(s - mw * heavy / 2, 0, s + mw * heavy / 2, h, 0.2 if heavy > 1 else 0.15, MULLION, 0.4)
    if edge:
        for s in (0, w - 0.22): g.box(s, 0, s + 0.22, h, 0.25, MULLION, 0.4, bevel=0.05)
        g.box(0, h - 0.3, w, h, 0.25, MULLION, 0.4, bevel=0.05)
        g.box(0, 0, w, 0.3, 0.25, MULLION, 0.4, bevel=0.05)
    # city glow caught by spandrels, mullions and transoms keeps the grid readable after dark
    if LOOK['grid'] > 0:
        solid = np.clip(1 - g.glass * 1.25, 0, 1)
        lum = g.alb.mean(-1)
        up = np.clip((g.t + y0) / 160, 0, 1)
        g.emit += ((0.25 + lum * 1.6) * solid * LOOK['grid'] * nightfit.val('grid') * (1.3 - 0.5 * up))[..., None] * np.array([0.85, 1.0, 1.08], np.float32)
    # a faint even glow through the glass keeps the body readable between lit runs
    if nightfit.val('body') > 0:
        g.emit += (np.clip(g.glass * 1.25, 0, 1) * nightfit.val('body') * dark)[..., None] * np.array([0.75, 1.0, 1.05], np.float32)
    # each pane leans a little and the whole wall waves slowly; kept in the normal map for the reflections
    if not fins:
        fl = np.floor((g.t + y0 - BASE) / F); bx = np.floor(g.s / (bw * 2))
        for c, (p, q) in enumerate(((12.9898, 78.233), (39.346, 11.135))):
            hsh = np.sin(fl * p + bx * q + rng.uniform(0, 50)) * 43758.5453
            wav = noise(g.H, g.W, 40 * g.ky, rng, 25 * g.kx) - 0.5
            g.nrm[..., c] = ((hsh - np.floor(hsh)) - 0.5) * 0.5 + wav * 0.8
    g.occlude(0.6 if fins else 0.3, 1.0)


def panels(g, rng, col, pw, ph, rough=0.5, glass=0.0, emit=None, joint=0.05, var=0.05, bevel=0.04, grime=0.08):
    ch = g.ch
    g.fill(col * 0.35, 0.8, 0.0, -0.05)
    nx, a = bays(ch.w, pw); ny, b = bays(ch.h, ph)
    for j in range(ny):
        for i in range(nx):
            v = 1 + rng.uniform(-var, var)
            e = None if emit is None else emit * (1 + rng.uniform(-0.12, 0.12))
            g.box(i * a + joint / 2, j * b + joint / 2, (i + 1) * a - joint / 2, (j + 1) * b - joint / 2, 0.0, col * v, rough, glass, e, bevel=bevel, tilt=rng.normal(0, 0.01, 2))
    st = noise(g.H, g.W, 12 * g.ky, rng, 1.5 * g.kx)
    g.alb *= (1 - grime + 2 * grime * st)[..., None]
    g.occlude(0.25, 0.8)


def wordmark(size, text='velora'):
    """An invented wordmark."""
    f = ImageFont.truetype(FONT, 200)
    b = f.getbbox(text); im = Image.new('L', (b[2] - b[0] + 20, b[3] - b[1] + 20), 0)
    ImageDraw.Draw(im).text((10 - b[0], 10 - b[1]), text, font=f, fill=255)
    return np.asarray(im.resize(size, Image.LANCZOS), np.float32) / 255


def sign(g, shape, s0, t0, s1, t1, alb, emit, d=0.5):
    ys, xs = g.span(s0, t0, s1, t1)
    W, H = xs.stop - xs.start, ys.stop - ys.start
    if W < 2 or H < 2: return
    m = shape((W, H)) > 0.5
    g.box(s0, t0, s1, t1, d, alb, 0.4, 0.0, emit, mask=m)


RED, RED_E = lin('#c8302a'), np.array([2.2, 0.10, 0.14], np.float32)


def lobby(g, rng):
    ch = g.ch
    g.fill(lin('#3a3a36'), 0.1, 0.6)
    ys = slice(0, g.H)
    alb, em, gl = interior(g, ys, ch.w, ch.h, rng, 1, 0.8, 0, pitch_up=0.12, depth=14, gain=0.9, force=0.8)
    g.alb[:] = alb * 1.6 + lin('#2a2620') * 0.5; g.emit[:] = em + alb * 0.2
    n, bw = bays(ch.w, 1.8)
    for i in range(n + 1): g.box(i * bw - 0.05, 0, i * bw + 0.05, ch.h, 0.1, lin('#6a6c6a'), 0.4)
    for t in (3.2, 6.4): g.box(0, t - 0.05, ch.w, t + 0.05, 0.1, lin('#6a6c6a'), 0.4)
    g.occlude(0.3)


def soffit(g, rng, col, glow):
    ch = g.ch
    panels(g, rng, col, 1.5, 1.5, 0.6, joint=0.04, var=0.04)
    # downlights and their pools
    S, T = g.s, g.t
    fx = ((S / 3.0) % 1 - 0.5) * 3; fy = ((T / 3.0) % 1 - 0.5) * 3
    r = np.sqrt(fx ** 2 + fy ** 2)
    L = 0.45 + 0.5 * np.exp(-r / 0.9) + (r < 0.18) * 2.5
    g.emit[:] = L[..., None] * temp(0.85) * glow * (col / col.max() * 0.5 + 0.5)


def roof(g, rng, garden=False):
    ch = g.ch
    n1 = noise(g.H, g.W, 6 * g.ky, rng); n2 = noise(g.H, g.W, 0.8 * g.ky, rng)
    g.fill(lin('#7d807e'), 0.85)
    g.alb *= (0.8 + 0.3 * n1 + 0.15 * n2)[..., None]
    if garden:
        g.box(1.2, 1.2, ch.w - 1.2, ch.h - 1.2, 0.3, lin('#3d5230'), 0.95)
        g.alb *= (0.7 + 0.6 * n2)[..., None]
        g.box(ch.w * 0.4, 1.2, ch.w * 0.6, ch.h - 1.2, 0.35, lin('#8a8070'), 0.8)
    else:
        for _ in range(int(ch.w * ch.h / 60)):
            s, t = rng.uniform(2, max(2.1, ch.w - 6)), rng.uniform(2, max(2.1, ch.h - 6))
            g.box(s, t, s + rng.uniform(1.5, 4), t + rng.uniform(1.5, 3), 1.2, lin('#9a9c9a') * rng.uniform(0.8, 1.1), 0.5, bevel=0.2)
    for a in ((0, 0, ch.w, 0.5), (0, ch.h - 0.5, ch.w, ch.h), (0, 0, 0.5, ch.h), (ch.w - 0.5, 0, ch.w, ch.h)):
        g.box(*a, 1.3, lin('#a0a6a6'), 0.5, bevel=0.1)
    g.occlude(1.5)


def foliage(g, rng, glow=0.0):
    n1 = noise(g.H, g.W, g.H / 5, rng); n2 = noise(g.H, g.W, g.H / 16, rng); n3 = noise(g.H, g.W, 3, rng)
    v = np.clip(0.5 * n1 + 0.35 * n2 + 0.25 * n3, 0, 1.2)
    up = (g.t / g.ch.h)
    g.fill(lin('#34482a'), 0.9)
    g.alb *= (0.45 + 1.1 * v * (0.6 + 0.6 * up))[..., None]
    g.depth[:] = v * 0.6
    gy, gx = np.gradient(blur(v, 1.5))
    g.nrm[..., 0] = -gx * 12; g.nrm[..., 1] = gy * 12
    g.ao[:] = np.clip(0.5 + 0.7 * v, 0, 1)
    g.emit[:] = (g.alb * 4) * (np.clip(1 - up * 1.3, 0, 1) * glow)[..., None] * temp(0.8)


def metal(g, rng, col, rough=0.4, glow=None, grad=None):
    n = noise(g.H, g.W, g.H / 3, rng, g.W / 8)
    g.fill(col, rough); g.alb *= (0.92 + 0.14 * n)[..., None]
    if glow is not None:
        k = np.ones_like(g.t) if grad is None else grad(g.t / g.ch.h)
        g.emit[:] = np.asarray(glow, np.float32) * k[..., None]
