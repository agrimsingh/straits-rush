"""Surface layers for the baked props, composed from CC0 scans.

Follows the recipes of the cycles trial (tools/lookdev/trials/cycles on wip/lookdev-trial-cycles):
scans are normalised to their mean, greyed, and laid over an authored base colour with broad
variation and run-off streaks. Arrays are indexed [row, col] with row 0 at the bottom.
"""
import json, os
import numpy as np
from PIL import Image
from scipy import ndimage

LUM = np.array([.2126, .7152, .0722], np.float32)
SC = {}


def load(d):
    for k, r in json.load(open(os.path.join(d, 'scans.json'))).items():
        rd = lambda m: np.asarray(Image.open(os.path.join(d, f'{k}_{m}.jpg')).convert('RGB'), np.float32)[::-1] / 255
        c = rd('diff'); c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
        rel = np.clip(c / c.reshape(-1, 3).mean(0), 0, 4)
        n = rd('nor')[..., :2] * 2 - 1
        ro = rd('rough')[..., 0]
        SC[k] = dict(size=r['size'], rel=rel.astype(np.float32), n=n, r=ro - ro.mean(), rec=r)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t, np.float32)
    if t.ndim == 2: t = t[..., None]
    return a * (1 - t) + np.asarray(b, np.float32) * t


class Surf:
    """Layers of one chart, w by h metres."""

    def __init__(self, w, h, ppm, seed=1):
        self.w, self.h, self.ppm = w, h, ppm
        self.W, self.H = int(round(w * ppm / 4)) * 4, int(round(h * ppm / 4)) * 4
        self.rng = np.random.default_rng(seed)
        y, x = np.mgrid[0:self.H, 0:self.W].astype(np.float32)
        self.x = (x + .5) / self.W * w; self.y = (y + .5) / self.H * h
        self.px = w / self.W
        self.col = np.full((self.H, self.W, 3), .5, np.float32)
        self.rough = np.full((self.H, self.W), .7, np.float32)
        self.mask = np.zeros((self.H, self.W), np.float32)
        self.nrm = np.zeros((self.H, self.W, 2), np.float32)
        self.grit = np.zeros((self.H, self.W), np.float32)

    # ----- sources
    def _sample(self, a, u, v):
        n = a.shape[0]
        co = [np.mod(v, 1) * n, np.mod(u, 1) * a.shape[1]]
        if a.ndim == 2: return ndimage.map_coordinates(a, co, order=1, mode='grid-wrap')
        return np.stack([ndimage.map_coordinates(a[..., i], co, order=1, mode='grid-wrap') for i in range(a.shape[2])], -1)

    def scan(self, key, scale=1.0, turn=False, off=None, x=None, y=None):
        """(grey detail around 1, colour detail, normal xy, roughness delta)."""
        s = SC[key]; size = s['size'] * scale
        x = self.x if x is None else x; y = self.y if y is None else y
        o = self.rng.random(2) if off is None else off
        u, v = (y, x) if turn else (x, y)
        u, v = u / size + o[0], v / size + o[1]
        # Prefilter so minified scans do not alias.
        k = max(1, int(1024 / size / self.ppm))
        ck = ('f', k)
        if ck not in s:
            f = (lambda a: a if k == 1 else a.reshape(1024 // k, k, 1024 // k, k, *a.shape[2:]).mean((1, 3))) if 1024 % k == 0 else (lambda a: ndimage.uniform_filter(a, (k, k) + (1,) * (a.ndim - 2), mode='wrap'))
            s[ck] = (f(s['rel']), f(s['n']), f(s['r']))
        rel, n, r = s[ck]
        c = self._sample(rel, u, v); nn = self._sample(n, u, v)
        if turn: nn = nn[..., ::-1]
        return c @ LUM, c, nn, self._sample(r, u, v)

    def noise(self, sx, sy=None, oct=4):
        """Fractal noise around 0.5 with feature size in metres."""
        sy = sy or sx; out = np.zeros((self.H, self.W), np.float32); amp, tot = 1.0, 0.0
        for _ in range(oct):
            gx, gy = int(self.w / sx) + 4, int(self.h / sy) + 4
            g = self.rng.random((gy, gx)).astype(np.float32)
            out += amp * ndimage.map_coordinates(g, [self.y / sy + 1, self.x / sx + 1], order=3, mode='nearest')
            tot += amp; amp *= .5; sx /= 2; sy /= 2
        return out / tot

    def streaks(self, width=.12, length=1.5):
        return self.noise(width, length, 3)

    # ----- shapes (coverage 0..1)
    def rect(self, x0, y0, x1, y1):
        d = np.minimum(np.minimum(self.x - x0, x1 - self.x), np.minimum(self.y - y0, y1 - self.y))
        return np.clip(d / self.px + .5, 0, 1)

    def band(self, d, hw):
        return np.clip((hw - np.abs(d)) / self.px + .5, 0, 1)

    def disc(self, cx, cy, r):
        return np.clip((r - np.hypot(self.x - cx, self.y - cy)) / self.px + .5, 0, 1)

    def seg(self, a, b):
        """Distance to segment a-b."""
        ax, ay = a; bx, by = b; dx, dy = bx - ax, by - ay
        t = np.clip(((self.x - ax) * dx + (self.y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
        return np.hypot(self.x - ax - t * dx, self.y - ay - t * dy)

    def edge(self, x0=0, y0=0, x1=None, y1=None):
        x1 = self.w if x1 is None else x1; y1 = self.h if y1 is None else y1
        return np.minimum(np.minimum(self.x - x0, x1 - self.x), np.minimum(self.y - y0, y1 - self.y))

    # ----- layering
    def put(self, cov, col, rough=None, mask=None, nrm=None):
        cov = np.broadcast_to(np.asarray(cov, np.float32), (self.H, self.W))
        self.col = mix(self.col, col, cov).astype(np.float32)
        if rough is not None: self.rough = (self.rough * (1 - cov) + rough * cov).astype(np.float32)
        if mask is not None: self.mask = (self.mask * (1 - cov) + mask * cov).astype(np.float32)
        if nrm is not None: self.nrm = mix(self.nrm, nrm, cov).astype(np.float32)

    def shade(self, k):
        k = np.asarray(k, np.float32)
        self.col = self.col * (k[..., None] if k.ndim == 2 else k)

    def base(self, key, col, rough=.7, k=.6, scale=1.0, bump=1.0, cov=1.0, mask=0.0, turn=False, chroma=0.0, off=None, x=None, y=None, rv=1.0):
        """A scanned material: mean-normalised detail over `col`."""
        g, c, n, r = self.scan(key, scale, turn, off, x, y)
        det = g[..., None] * (1 - chroma) + c * chroma
        self.put(cov, np.asarray(col, np.float32) * np.clip(1 + (det - 1) * k, .2, 2.5), np.clip(rough + r * rv, .05, 1), mask, n * bump)
        cv = np.broadcast_to(np.asarray(cov, np.float32), g.shape)
        self.grit = self.grit * (1 - cv) + (g - 1) * cv
        return g

    def bump(self, height):
        """Add relief from a height field in metres."""
        gy, gx = np.gradient(height.astype(np.float32), self.px)
        self.nrm = self.nrm + np.stack([-gx, -gy], -1)

    def weather(self, size=2.0, amt=.12):
        self.shade(1 + (self.noise(size) - .5) * 2.5 * amt)

    def runoff(self, top, reach=1.0, amt=.3, width=.15, tint=(1, .97, .92)):
        """Streaks running down from height `top`."""
        s = self.streaks(width, reach * 1.2); L = reach * (.3 + 1.2 * self.noise(width * 5, 9, 2))
        d = top - self.y
        a = ss(.45, .75, s) * ss(L, 0, d) * (d > 0)
        self.col = mix(self.col, self.col * (1 - amt) * np.asarray(tint, np.float32), a)

    def grime(self, y0=0.0, reach=.4, amt=.4, tint=(.9, .85, .78)):
        a = ss(reach, 0, self.y - y0 + (self.noise(.5) - .5) * reach * 1.2 + self.grit * .2)
        self.col = mix(self.col, self.col * (1 - amt) * np.asarray(tint, np.float32), a)

    def rubber(self, n, y0, y1, length=(.8, 3), thick=(.04, .14), amt=.5, slope=.08, col=(.03, .03, .03)):
        """Tyre smears lying along x."""
        R = self.rng; acc = np.zeros((self.H, self.W), np.float32)
        fine = self.noise(1.2, .03, 3)
        for _ in range(n):
            L = R.uniform(*length); cx = R.uniform(-.2, self.w + .2); cy = R.uniform(y0, y1)
            th = R.uniform(*thick); sl = R.normal(0, slope); bend = R.normal(0, .04)
            t = (self.x - cx) / (L / 2)
            d = (self.y - cy - sl * (self.x - cx) - bend * t * t) / (th * (1 - .5 * np.clip(t * t, 0, 1)))
            acc = np.maximum(acc, ss(1, .3, np.abs(d)) * ss(1, .4, np.abs(t)) * R.uniform(.4, 1))
        a = np.clip(acc * ss(.3, .65, fine + acc * .2) * amt, 0, 1)
        # Tinted surfaces keep their mask, or a half-covered smear would turn pale.
        self.put(a, col, .55)
        return a

    def wear(self, cov, amt=.3, size=.25, edge=None):
        """Coverage of paint eaten away in patches and along `edge` (metres to the nearest edge)."""
        f = self.noise(size, None, 4) * .7 + self.noise(size * 5, None, 2) * .3 - self.grit * .25
        if edge is not None: f = f - .35 * ss(.06, 0, edge)
        th = .22 + amt * .5
        return cov * ss(th, th + .06, f)
