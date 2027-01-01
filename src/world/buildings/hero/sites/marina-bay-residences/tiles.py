"""Draws the balcony interiors and soffits of Marina Bay Residences and packs them.

    python tiles.py <data dir>/b1     (needs numpy, PIL)
"""
import json, os, sys, tempfile, shutil
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../sculpt'))
import pack

rng = np.random.default_rng(1169)
TMP = tempfile.mkdtemp()
META = {}


def lin(c):
    c = np.asarray(c, np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def save(name, col, mask, size, ao=None, **kw):
    h, w = mask.shape
    ao = np.ones((h, w), np.float32) if ao is None else ao
    pack.save_tile(TMP, name, col, mask, np.zeros((h, w, 2), np.float32), ao, np.ones((h, w)))
    META[name] = dict(size=list(size), map='uv', mode='color', glowMask=True, rough=0.7, far=True, **kw)


class Art:
    """Canvas in metres, y up."""

    def __init__(self, w, h, ppm, base):
        self.w, self.h, self.k = w, h, ppm
        self.W, self.H = int(round(w * ppm)), int(round(h * ppm))
        self.c = np.zeros((self.H, self.W, 3), np.float32); self.c[...] = lin(base)
        self.g = np.zeros((self.H, self.W), np.float32)

    def sl(self, x0, y0, x1, y1):
        a, b = int(round(x0 * self.k)), int(round(x1 * self.k))
        c, d = self.H - int(round(y1 * self.k)), self.H - int(round(y0 * self.k))
        return slice(max(c, 0), min(d, self.H)), slice(max(a, 0), min(b, self.W))

    def rect(self, x0, y0, x1, y1, col=None, g=None):
        s = self.sl(x0, y0, x1, y1)
        if col is not None: self.c[s] = lin(col)
        if g is not None: self.g[s] = g


CURTAINS = [(132, 138, 144), (120, 128, 136), (112, 120, 130), (140, 144, 148), (108, 114, 122), (104, 112, 122), (126, 128, 130)]
FRAME = (56, 64, 74)
PIER = (120, 128, 138)


def room(a, x0, x1, y0, y1, lit):
    """Open glazing: a dim interior by day, a lit room with furniture at night."""
    s = a.sl(x0, y0, x1, y1)
    h, w = a.g[s].shape
    if h < 2 or w < 2: return
    v = np.linspace(1, 0, h)[:, None]; u = np.linspace(0, 1, w)[None, :]
    tone = rng.uniform(0.9, 1.15)
    base = lin((62, 74, 90)) * tone
    grad = 0.75 + 0.5 * (1 - v) + 0.15 * np.sin(u * 5 + rng.uniform(0, 6))
    a.c[s] = base * grad[..., None]
    cx = rng.uniform(0.2, 0.8)
    lamp = np.exp(-((u - cx) ** 2) / 0.35 - ((v - 0.95) ** 2) / 0.5)
    g = (0.65 + 0.35 * lamp) * (0.8 + 0.2 * v)
    # back wall furniture and a doorway
    fx = rng.uniform(0, 0.6); fw = rng.uniform(0.25, 0.5); fh = rng.uniform(0.22, 0.4)
    furn = ((u > fx) & (u < fx + fw) & (v < fh))
    g = np.where(furn, g * 0.35, g)
    if rng.random() < 0.5:
        dx = rng.uniform(0.1, 0.7)
        g = np.where((u > dx) & (u < dx + 0.22) & (v < 0.75), g * rng.choice([0.4, 1.3]), g)
    a.g[s] = np.clip(g * lit, 0, 1)


def curtain(a, x0, x1, y0, y1, col, lit):
    s = a.sl(x0, y0, x1, y1)
    h, w = a.g[s].shape
    if h < 2 or w < 2: return
    v = np.linspace(1, 0, h)[:, None]; u = np.arange(w)[None, :] / a.k
    fold = 0.9 + 0.1 * np.sin(u * 2 * np.pi / 0.32 + rng.uniform(0, 6)) + 0.04 * np.sin(u * 7)
    a.c[s] = lin(col) * (fold * (0.92 + 0.1 * (1 - v)))[..., None]
    a.g[s] = np.clip(lit * 0.7 * (0.75 + 0.25 * v) * fold * np.ones_like(v), 0, 1)


def bay(name, n, style, w=6.4, h=3.2):
    """One apartment's run of sliding doors."""
    a = Art(w, h, 24, FRAME)
    pier = rng.choice([0.0, 0.35, 0.5, 0.8]) if style != 'open' else 0.0
    left = rng.random() < 0.5
    x0, x1 = (pier, w) if left else (0, w - pier)
    if pier: a.rect(0 if left else w - pier, 0, pier if left else w, h, PIER, 0.1)
    top = h - 0.3
    a.rect(x0, top, x1, h, (110, 118, 128), 0.15)  # downstand beam
    m = (x1 - x0) / n
    col = CURTAINS[rng.integers(len(CURTAINS))]
    # two rooms per bay; the second is often off or dimmer
    split = int(rng.integers(2, n - 1))
    lits = [1.0, rng.choice([0.9, 0.7, 0.5, 0.3, 0.15])]
    if rng.random() < 0.5: lits.reverse()
    p_closed = {'shut': 0.7, 'mix': 0.4, 'open': 0.15, 'dim': 0.25}[style]
    closed = [rng.random() < p_closed for _ in range(n)]
    for i in range(n):
        u0, u1 = x0 + i * m, x0 + (i + 1) * m
        lit = lits[0 if i < split else 1] * rng.uniform(0.8, 1.0)
        c = col if (i < split) == (style != 'mix') else CURTAINS[(CURTAINS.index(col) + 3) % len(CURTAINS)]
        if style == 'dim': c = tuple(int(q * 0.7) for q in c)
        room(a, u0, u1, 0, top, lit)
        if closed[i]:
            if rng.random() < 0.75: curtain(a, u0, u1, 0, top, c, lit)
            else: curtain(a, u0, u1, top * rng.uniform(0.3, 0.6), top, c, lit)
        elif rng.random() < 0.6:
            cw = m * rng.uniform(0.2, 0.45)
            if rng.random() < 0.5: curtain(a, u0, u0 + cw, 0, top, c, lit)
            else: curtain(a, u1 - cw, u1, 0, top, c, lit)
    for i in range(n + 1):
        u = x0 + i * m
        a.rect(u - 0.05, 0, u + 0.05, top, FRAME, 0.0)
    a.rect(x0 + split * m - 0.14, 0, x0 + split * m + 0.14, top, (90, 98, 108), 0.0)
    a.rect(x0, top - 0.08, x1, top, FRAME, 0.0)
    # shade under the slab above and beside the party walls
    v = np.linspace(1, 0, a.H)[:, None]; u = np.linspace(0, 1, a.W)[None, :]
    sh = (1 - 0.3 * np.clip((v - 0.6) / 0.4, 0, 1)) * (0.8 + 0.2 * np.clip(np.minimum(u, 1 - u) * 10, 0, 1))
    a.c *= sh[..., None]
    save(name, a.c, a.g, (w, h))


def amenity(name, w=9.6, h=3.2):
    a = Art(w, h, 20, FRAME)
    n = 6; m = w / n; top = h - 0.3
    room(a, 0, w, 0, top, 1.0)
    s = a.sl(0, 0, w, top)
    hh, ww = a.g[s].shape
    v = np.linspace(1, 0, hh)[:, None]; u = np.linspace(0, 1, ww)[None, :]
    a.g[s] = np.clip(0.45 + 0.5 * v ** 1.5 + 0.1 * np.sin(u * 40), 0, 1) * np.ones_like(u)
    a.c[s] = lin((92, 96, 96)) * (0.7 + 0.5 * (1 - v))[..., None] * np.ones((1, ww, 1))
    for _ in range(5):
        x = rng.uniform(0, w - 1.5); a.rect(x, 0, x + rng.uniform(0.8, 1.8), rng.uniform(0.7, 1.3), (58, 74, 50), 0.15)
    for i in range(n + 1): a.rect(i * m - 0.05, 0, i * m + 0.05, top, FRAME, 0.0)
    a.rect(0, top, w, h, (110, 118, 128), 0.3)
    save(name, a.c, a.g, (w, h))


def soffit(name):
    """Balcony ceiling: light falls off from the glazing (bottom of the tile) to the edge."""
    W, H = 96, 32
    v = np.linspace(0, 1, H)[:, None]; u = np.linspace(0, 1, W)[None, :]
    g = (0.15 + 0.85 * v ** 1.6) * (0.5 + 0.5 * np.sin(u * np.pi))
    c = np.ones((H, W, 3), np.float32) * 0.5
    pack.save_tile(TMP, name, c, g.astype(np.float32), np.zeros((H, W, 2), np.float32), np.ones((H, W)), np.ones((H, W)))
    META[name] = dict(size=[6.4, 1.6], map='uv', mode='tint', glowMask=True, rough=0.8, far=True)


for i, st in enumerate(['shut', 'mix', 'mix', 'open', 'mix', 'open', 'open', 'mix', 'dim', 'open', 'mix', 'dim']):
    bay(f'bay{i}', 5 if i % 3 else 4, st)
amenity('amen0'); amenity('amen1')
soffit('soffit')
json.dump(META, open(f'{TMP}/tiles.json', 'w'))
pack.main(TMP, sys.argv[1], 1024)
shutil.rmtree(TMP)
# The baker resolves maps from the site's data folder.
man = json.load(open(f'{sys.argv[1]}/sculpt.json'))
for k in ('albedo', 'normal', 'orm'): man[k] = f'{os.path.basename(os.path.normpath(sys.argv[1]))}/{man[k]}'
json.dump(man, open(f'{sys.argv[1]}/sculpt.json', 'w'), indent=1)
