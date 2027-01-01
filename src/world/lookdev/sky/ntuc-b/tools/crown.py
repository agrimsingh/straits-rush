"""The crown sign on the core of NTUC Centre. By day a large silver mark stands on reddish-brown cladding
(commons-89058757, -157871412, -59447035); after dark the same mark glows red (commons-204006942, -194956273)."""
import numpy as np
from PIL import Image, ImageDraw
from baker import lin, blur

# size: height of the mark in metres. glow: red emission. lift: share of the recess's occlusion taken off the mark.
# halo: red spill on the cladding around the mark. shift: metres toward the west wing, clear of the tall wing.
SIGN = dict(size=15.5, glow=2.6, lift=1.0, halo=0.05, shift=1.2, top=2.2)

CORE = lin('#8c5440')
SILVER = lin('#e6eaee')
RED = lin('#d42a2a')
GLOW = np.array([1.0, 0.02, 0.07], np.float32)


def mark(size):
    """An invented mark: a tall and a shorter leaning stroke with a wide gap, so it stays legible from far away.
    Not any company's logo."""
    S, k = 512, 0.2; im = Image.new('L', (S, S), 0)
    for box in ((70, 6, 225, 506), (300, 130, 445, 506)):
        bar = Image.new('L', (S, S), 0); ImageDraw.Draw(bar).rounded_rectangle(box, radius=46, fill=255)
        im.paste(255, mask=bar.transform((S, S), Image.AFFINE, (1, k, -k * S / 2, 0, 1, 0), Image.BICUBIC))
    return np.asarray(im.resize(size, Image.LANCZOS), np.float32) / 255


def place(g, s0, t0, s1, t1, glow=1.0, col=SILVER):
    """Draw the mark and return its coverage over the whole chart."""
    ys, xs = g.span(s0, t0, s1, t1)
    W, H = xs.stop - xs.start, ys.stop - ys.start
    M = np.zeros((g.H, g.W), np.float32)
    if W < 2 or H < 2: return M
    m = mark((W, H)); M[ys, xs] = m
    # brushed metal, a little brighter toward the top
    shade = (1.0 - 0.18 * np.linspace(0, 1, H, dtype=np.float32))[:, None, None]
    # contact shadow of the raised strokes on the cladding
    sh = blur(np.roll(M, (int(0.5 * g.ky), int(0.35 * g.kx)), (0, 1)), 0.3 * g.kx)
    g.alb *= (1 - 0.55 * sh)[..., None]
    g.alb[ys, xs] = g.alb[ys, xs] * (1 - m[..., None]) + col * shade * m[..., None]
    hard = m > 0.5
    g.depth[ys, xs][hard] = 0.6; g.rough[ys, xs][hard] = 0.45; g.glass[ys, xs][hard] = 0
    g.nrm[ys, xs][hard] = (0, 0, 1)
    e = GLOW * SIGN['glow'] * glow
    halo = blur(M, 1.2 * g.kx) * SIGN['halo']
    g.emit[:] = g.emit * (1 - M[..., None]) + (M + halo * (1 - M))[..., None] * e
    return M


def on_core(g, side):
    ch = g.ch
    if side == '-z':
        h = SIGN['size']; w = min(h * 0.9, ch.w - 2.4); c = min(ch.w / 2 + SIGN['shift'], ch.w - w / 2 - 1.0)
        t1 = ch.h - SIGN['top']
        return place(g, c - w / 2, t1 - h, c + w / 2, t1)
    if side == '-x' and ch.w > 10:
        h = min(11.0, ch.h - 3); c = 7.5; t1 = ch.h - 2.0
        return place(g, c - h * 0.45, t1 - h, c + h * 0.45, t1)
    return None


def lift(M, ao):
    """Keep the raised mark out of the recess's occlusion so it reads against the cladding."""
    H, W = ao.shape
    m = M.reshape(H, M.shape[0] // H, W, M.shape[1] // W).mean((1, 3))
    return ao + (1 - ao) * m * SIGN['lift']
