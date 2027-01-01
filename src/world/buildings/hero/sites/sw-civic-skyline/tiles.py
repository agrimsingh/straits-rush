"""Draws the relief tiles of the Civic District skyline and packs one atlas per hero.

    python tiles.py <data dir> <prefix>        (needs numpy, scipy, PIL)
Writes <data dir>/high/ and <data dir>/coleman/. <prefix> is the folder as the baker sees it, e.g. d-r1.
"""
import json, os, sys, tempfile, shutil
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../sculpt'))
import pack

rng = np.random.default_rng(1974)
TMP = tempfile.mkdtemp()
META = {}
DENS = float(os.environ.get('DENS', '1'))
WASH = float(os.environ.get('WASH', '1'))

FONTS = {
    'sans': ['/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
    'reg': ['/System/Library/Fonts/Supplemental/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'],
    'serif': ['/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'],
    'cjk': ['/System/Library/Fonts/STHeiti Medium.ttc', '/System/Library/Fonts/Hiragino Sans GB.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'],
}


def font(px, name='sans'):
    for f in FONTS[name]:
        if os.path.exists(f):
            return ImageFont.truetype(f, int(px))
    return ImageFont.load_default(int(px))


def noise(h, w, s, wrap=True):
    n = nd.gaussian_filter(rng.standard_normal((h, w)), s, mode='wrap' if wrap else 'reflect')
    return (n - n.mean()) / (n.std() + 1e-9)


def hexc(c):
    if not isinstance(c, str): return np.asarray(c, float)
    return np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], float)


def lin(c):
    c = np.asarray(c, np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


class Tile:
    """A facade patch in metres, y up. Height is metres outward (0 = deepest)."""

    def __init__(self, L, T, ppm, col='#c8c8c4', z=0.5, glow=0.0, wrap=True):
        self.L, self.T, self.ppm, self.wrap = L, T, ppm, wrap
        self.W, self.H = int(round(L * ppm)), int(round(T * ppm))
        y, x = np.mgrid[0:self.H, 0:self.W].astype(float)
        self.X = (x + .5) / self.W * L
        self.Y = T - (y + .5) / self.H * T
        self.px = L / self.W
        self.col = np.ones((self.H, self.W, 3)) * hexc(col)
        self.z = np.full((self.H, self.W), float(z))
        self.g = np.full((self.H, self.W), float(glow))
        self.occ = np.ones((self.H, self.W))

    def sl(self, x0, y0, x1, y1):
        a = max(0, int(np.floor(x0 / self.L * self.W)) - 1); b = min(self.W, int(np.ceil(x1 / self.L * self.W)) + 1)
        c = max(0, int(np.floor((self.T - y1) / self.T * self.H)) - 1); d = min(self.H, int(np.ceil((self.T - y0) / self.T * self.H)) + 1)
        return (slice(c, d), slice(a, b))

    def cov(self, s, x0, y0, x1, y1):
        X, Y, p = self.X[s], self.Y[s], self.px
        cx = np.clip((np.minimum(X - x0, x1 - X)) / p + .5, 0, 1)
        cy = np.clip((np.minimum(Y - y0, y1 - Y)) / p + .5, 0, 1)
        return cx * cy

    def rect(self, x0, y0, x1, y1, col=None, z=None, g=None, k=1.0):
        s = self.sl(x0, y0, x1, y1)
        if s[0].stop <= s[0].start or s[1].stop <= s[1].start: return
        m = self.cov(s, x0, y0, x1, y1) * k
        if col is not None:
            c = hexc(col)
            if c.ndim == 3: c = c[s]
            self.col[s] = self.col[s] * (1 - m[..., None]) + c * m[..., None]
        if z is not None: self.z[s] = self.z[s] * (1 - m) + z * m
        if g is not None:
            if isinstance(g, np.ndarray): g = g[s]
            self.g[s] = self.g[s] * (1 - m) + g * m

    def mul(self, x0, y0, x1, y1, f):
        s = self.sl(x0, y0, x1, y1)
        if s[0].stop <= s[0].start or s[1].stop <= s[1].start: return
        m = self.cov(s, x0, y0, x1, y1)
        self.col[s] *= (1 + (f - 1) * m)[..., None]

    def win(self, x0, y0, x1, y1, glass, lit=0.0, z=0.0, blind=0.0, curtain=False, refl=None, dim=0.02, tone=1.0):
        """One opening: reflective glass with a vertical gradient, blinds or curtains, and a lit room."""
        s = self.sl(x0, y0, x1, y1)
        m = self.cov(s, x0, y0, x1, y1)
        u = np.clip((self.X[s] - x0) / (x1 - x0), 0, 1); v = np.clip((self.Y[s] - y0) / (y1 - y0), 0, 1)
        c = hexc(glass) * tone
        grad = 0.82 + 0.36 * v
        col = c[None, None] * grad[..., None]
        if refl is not None: col = col * refl[s][..., None]
        if curtain:
            bc = np.clip((np.abs(u - .5) * 2 - (1 - blind)) / 0.08 + .5, 0, 1) if blind > 0 else np.zeros_like(u)
            bcol = hexc('#9a968e') * 0.72
        else:
            bc = np.clip((v - (1 - blind)) / 0.06 + .5, 0, 1) if blind > 0 else np.zeros_like(u)
            bcol = hexc('#a8aaa8') * 0.68
        col = col * (1 - bc[..., None]) + bcol * bc[..., None]
        # room light: brighter toward the ceiling, softer at the jambs
        room = (0.75 + 0.4 * v ** 1.3) * (0.85 + 0.15 * np.sin(u * np.pi))
        room = room * (1 - bc) + (0.7 + 0.1 * v) * bc
        g = dim + lit * room
        self.col[s] = self.col[s] * (1 - m[..., None]) + col * m[..., None]
        self.z[s] = self.z[s] * (1 - m) + z * m
        self.g[s] = self.g[s] * (1 - m) + g * m

    def refl(self, amp=0.25, scale=6.0):
        return 1 + amp * noise(self.H, self.W, (scale * self.ppm * .6, scale * self.ppm), self.wrap)

    def grain(self, a=0.02, b=0.02):
        n = noise(self.H, self.W, 0.8, self.wrap) * a + noise(self.H, self.W, max(3, self.ppm * 1.5), self.wrap) * b
        self.col *= (1 + n)[..., None]

    def streaks(self, a=0.05):
        st = noise(self.H, self.W, (self.ppm * 2.0, max(.8, self.ppm * .15)), self.wrap)
        self.col *= (1 - a * np.clip(st - .6, 0, 2))[..., None]

    def joints(self, bw, bh, dark=0.15, w=0.03, vary=0.02, bond=0.0, depth=0.02, mask=None):
        row = np.floor(self.Y / bh).astype(int)
        Xs = self.X + (row % 2) * bw * bond
        cl = np.floor(Xs / bw).astype(int)
        fx, fy = Xs % bw, self.Y % bh
        e = np.minimum(np.minimum(fx, bw - fx), np.minimum(fy, bh - fy))
        ww = max(w, self.px * .6)
        j = np.clip((ww - e) / self.px + .5, 0, 1) * (w / ww)
        nr, nc = int(round(self.T / bh)) or 1, int(round(self.L / bw)) or 1
        tone = rng.normal(0, vary, (nr + 1, nc + 1))[row % nr, cl % nc]
        k = (1 + tone) * (1 - dark * j)
        if mask is not None: k = 1 + (k - 1) * mask; j = j * mask
        self.col *= k[..., None]
        self.z -= depth * j

    def save(self, name, rough=0.6, depth=None, bump=1.0, ao=1.0, shade=0.35, mask=True, mode='color', bevel=0.06, relief=True, **kw):
        wm = 'wrap' if self.wrap else 'nearest'
        z = self.z
        zs = nd.gaussian_filter(z, max(.7, bevel * self.ppm), mode=wm)
        gy = np.gradient(zs, axis=0) if not self.wrap else (np.roll(zs, -1, 0) - np.roll(zs, 1, 0)) * .5
        gx = np.gradient(zs, axis=1) if not self.wrap else (np.roll(zs, -1, 1) - np.roll(zs, 1, 1)) * .5
        k = bump / self.px
        n = np.dstack([-gx * k, gy * k])
        n = n / np.maximum(1, np.linalg.norm(n, axis=2, keepdims=True) / 0.9)
        occ = np.zeros_like(z)
        for r, wgt in ((0.25, 1.2), (0.8, 0.8), (2.0, 0.5)):
            occ += np.maximum(nd.gaussian_filter(z, max(1, r * self.ppm), mode=wm) - z, 0) * wgt
        A = np.clip(1 - occ * ao, 0.35, 1) * self.occ
        # sky shadow under overhangs, so relief reads out of the sun
        sh = np.zeros_like(z)
        for i in range(1, 9):
            d = i * 0.12; o = int(round(d * self.ppm))
            if o == 0: continue
            up = np.roll(z, o, 0)
            if not self.wrap: up[:o] = z[0]
            sh = np.maximum(sh, np.clip((up - z) * 1.3 - d, 0, .3) / .3)
        sh = nd.gaussian_filter(sh, .8, mode=wm)
        col = np.clip(self.col * (1 - shade * sh)[..., None] * (0.75 + 0.25 * A)[..., None], 0, 255)
        g = self.g
        if mask and relief:
            # wall wash follows the relief, so piers and ledges stay readable at night
            wall = np.clip((z - z.min()) / max(z.max() - z.min(), 1e-3), 0, 1) if z.max() > z.min() else np.ones_like(z)
            lum = np.clip(self.col.mean(2) / 200, 0.4, 1.2)
            g = np.where(wall > 0.12, g * lum * A * (1 - 0.6 * sh) * (1 + 0.8 * np.clip(n[..., 1], -0.5, 0.6)), g)
        z0, z1 = z.min(), z.max()
        hgt = (z - z0) / max(z1 - z0, 1e-3)
        dep = (z1 - z0) if depth is None else depth
        o = dict(size=[round(self.L, 4), round(self.T, 4)], depth=round(float(dep), 3), far=True, **kw)
        if self.wrap and 'map' not in o and 'repeat' not in o: o['repeat'] = True
        if mask: o.update(glowMask=True, rough=rough)
        if mode == 'color':
            o['mode'] = 'color'; c = lin(col)
        else:
            c = col / 255 * 0.5 / 0.8
        pack.save_tile(TMP, name, c, np.clip(g if mask else rough, 0, 1), n, A, hgt)
        META[name] = o


def text_mask(W, H, t, f='sans', fill=0.8, track=0.0, width=0.92):
    S = 3
    im = Image.new('L', (W * S, H * S), 0); d = ImageDraw.Draw(im)
    px = H * S * fill
    while True:
        F = font(px, f)
        ws = [d.textlength(ch, font=F) for ch in t]
        tot = sum(ws) + track * px * (len(t) - 1)
        if tot <= W * S * width or px < 8: break
        px *= 0.95
    x = (W * S - tot) / 2
    bb = d.textbbox((0, 0), t, font=F, anchor='ls')
    y = H * S / 2 - (bb[1] + bb[3]) / 2
    for ch, w in zip(t, ws):
        d.text((x, y), ch, font=F, fill=255, anchor='ls'); x += w + track * px
    return np.asarray(im.resize((W, H), Image.LANCZOS)).astype(float) / 255


def sign(name, t, L, T, ppm, bg, fg, f='sans', fill=0.8, track=0.05, halo=0.15, base=0.0, width=0.94):
    a = Tile(L, T, ppm, bg, 0.0, base, wrap=False)
    m = text_mask(a.W, a.H, t, f, fill, track, width)
    a.col = a.col * (1 - m[..., None]) + hexc(fg) * m[..., None]
    a.z = m * 0.15
    a.g = np.clip(base + m + halo * nd.gaussian_filter(m, ppm * 0.25), 0, 1)
    a.save(name, rough=0.5, depth=0, shade=0.3, ao=0.5, relief=False)


def occupancy(nf, nb, share, run=4):
    """Office light in tenant runs along each floor."""
    o = np.zeros((nf, nb))
    for f in range(nf):
        fl = share * DENS * rng.uniform(0.55, 1.4)
        i = -rng.integers(0, run)
        while i < nb:
            n = rng.integers(max(1, run // 2), run + 2)
            if rng.random() < fl:
                lv = rng.uniform(0.6, 1.0)
                for j in range(max(i, 0), min(i + n, nb)):
                    if rng.random() > 0.15: o[f, j] = lv * rng.uniform(0.85, 1.1)
            i += n
    return o


def rooms(nf, nb, share):
    o = np.where(rng.random((nf, nb)) < share * DENS, rng.uniform(0.55, 1.0, (nf, nb)), 0)
    return o


def panels(name, bw, bh, nx, ny, ppm, dark=0.22, w=0.02, vary=0.025, rough=0.45, bond=0.0, streak=0.03):
    a = Tile(bw * nx, bh * ny, ppm, (204, 204, 204), 0.05)
    a.joints(bw, bh, dark, w, vary, bond, 0.03)
    a.grain(0.008, 0.01); a.streaks(streak)
    a.save(name, rough=rough, depth=0, bump=0.3, mask=False, mode='tint', shade=0.1, map='world', bevel=0.01)


def louvre(name, L, T, ppm, col, pitch=0.25, post=2.0, glow=0.0):
    a = Tile(L, T, ppm, col, 0.2, glow)
    ph = (a.Y % pitch) / pitch
    a.z = 0.1 + 0.15 * ph
    a.col *= (0.6 + 0.5 * ph)[..., None]
    for i in range(int(round(L / post))):
        x = i * L / round(L / post)
        a.rect(x, 0, x + 0.12, T, hexc(col) * 1.05, 0.3)
    a.grain()
    a.save(name, rough=0.55, depth=0.1, shade=0.1, mask=glow > 0)


# ---------------------------------------------------------------- High Street

def high():
    panels('clad', 1.5, 1.3, 6, 6, 40, dark=0.14, w=0.025, vary=0.012, rough=0.42, streak=0.015)
    panels('drum', 2.4, 1.2, 4, 6, 40, dark=0.1, w=0.02, vary=0.012, rough=0.35, streak=0.01)
    panels('stone', 2.0, 1.3, 4, 6, 40, dark=0.15, w=0.03, vary=0.02, rough=0.7, bond=0.5, streak=0.03)
    panels('blue', 2.0, 1.5, 4, 4, 40, dark=0.15, w=0.03, vary=0.02, rough=0.4, streak=0.01)

    # rooftop mesh screen
    a = Tile(8, 4, 40, '#aeb2b7', 0.2)
    m = ((a.X * 8).astype(int) + (a.Y * 8).astype(int)) % 2
    a.col *= (0.95 + 0.05 * m + 0.02 * noise(a.H, a.W, 20))[..., None]
    for i in range(4): a.rect(i * 2, 0, i * 2 + .14, 4, '#c9ccd0', 0.3)
    for y in (0, 1.95, 3.85): a.rect(0, y, 8, y + .15, '#c9ccd0', 0.3)
    a.save('screen', rough=0.5, depth=0, mask=False, shade=0.15)
    louvre('louvre', 8, 4, 40, '#8d9094')

    # Treasury grid for the rear and end faces: 4 bays x 4 floors
    B, F = 4.0, 4.0
    a = Tile(B * 4, F * 4, 24, '#3d5680', 0.8, 0.03)
    o = occupancy(4, 4, 0.4, 3); R = a.refl(0.2)
    for f in range(4):
        for i in range(4):
            x, y = i * B, f * F
            a.win(x + .2, y + .5, x + B - .2, y + F - .1, '#2c4266', o[f, i], 0, rng.choice([0, 0, .3]), refl=R, tone=rng.uniform(.9, 1.1))
            for q in (1, 2): a.rect(x + q * B / 3 - .04, y + .5, x + q * B / 3 + .04, y + F, '#1c2636', 0.05, 0.02)
            a.rect(x, y + 1.3, x + B, y + 1.38, '#1c2636', 0.05, 0.02)
            a.rect(x, y, x + B, y + .5, '#44608e', 0.8, 0.05)
            a.rect(x - .18, y, x + .18, y + F, '#b4b8be', 0.7, 0.06)
            a.rect(x + B - .18, y, x + B, y + F, '#b4b8be', 0.7, 0.06)
    a.grain()
    a.save('tgrid', rough=0.45, depth=0.8)

    # Treasury podium: paired stone piers, tall openings, attic row of small windows. 3 bays, 18 m.
    B = 6.4
    a = Tile(B * 3, 18, 24, '#c4c2bc', 0.8, 0.05)
    R = a.refl(0.2)
    a.joints(1.6, 1.0, 0.15, 0.03, 0.03)
    o = occupancy(3, 3, 0.45, 2)
    for i in range(3):
        x = i * B
        a.win(x + .8, 0, x + B - .8, 4.2, '#3a3c3e', 0.7, 0, refl=R)
        a.rect(x, 4.2, x + B, 4.6, '#3f5a8a', 0.9, 0.05)
        a.win(x + 1.1, 5.2, x + B - 1.1, 13.6, '#33496c', 0, 0, refl=R)
        for f in range(3):
            y = 5.2 + f * 2.8
            a.win(x + 1.1, y + .2, x + B - 1.1, y + 2.8, '#33496c', o[f, i], 0, refl=R)
            a.rect(x + 1.1, y, x + B - 1.1, y + .3, '#44608e', 0.5, 0.04)
        a.rect(x + B / 2 - .06, 5.2, x + B / 2 + .06, 13.6, '#222a36', 0.05, 0.02)
        for q in (x + .45, x + B - .45):
            a.rect(q - .06, 4.6, q + .06, 13.8, '#8e8c88', 0.6)
        a.win(x + B / 2 - .8, 15.2, x + B / 2 + .8, 17.0, '#33496c', o[0, (i + 1) % 3], 0.4, refl=R)
    a.rect(0, 13.9, B * 3, 14.5, '#5a5c62', 1.0, 0.05)
    # uplight on the piers
    up = np.exp(-((a.Y - 5) / 5.0)) * (a.Y > 4.6) * (a.z > 0.7)
    a.g = np.where(a.z > 0.7, 0.05 + 0.3 * up, a.g)
    a.grain(); a.streaks()
    a.save('tpod', rough=0.7, depth=0.8, repeat='u')

    # plain ribbon glazing for the hidden faces of High Street Plaza
    F = 3.8
    a = Tile(16, F * 4, 24, '#c6c9cd', 0.3, 0.05)
    a.joints(1.6, 0.95, 0.2, 0.03, 0.03)
    o = occupancy(4, 4, 0.4, 2); R = a.refl(0.2)
    for f in range(4):
        for i in range(4):
            a.win(i * 4, f * F + 1.0, i * 4 + 4, f * F + 2.75, '#3a5064', o[f, i], 0, rng.choice([0, 0, .4]), refl=R)
        for i in range(10): a.rect(i * 1.6 - .04, f * F + 1, i * 1.6 + .04, f * F + 2.75, '#2a3038', 0.05, 0.02)
    a.grain()
    a.save('hrib', rough=0.45, depth=0.3)

    sign('hsign', 'HIGH STREET PLAZA', 14, 1.6, 48, '#c6c9cd', '#3a3e44', 'reg', 0.75, 0.08, 0.1, 0.04)


# ---------------------------------------------------------------- Coleman Street

PP = '#d2d1cb'
PB, PF, PG = 1.35, 3.65, 8.1   # bay, floor, group of six bays


def plaza():
    wash = 0.1 * WASH
    for v in 'abc':
        # one whole face: three groups of six bays between piers
        nf, P = 20, 1.1
        L = PG * 3 + P * 2
        a = Tile(L, PF * nf, 14, PP, 0.7, wash, wrap=False)
        o = occupancy(nf, 18, 0.5, 4); R = a.refl(0.18, 5)
        for f in range(nf):
            y = f * PF
            for gi in range(3):
                bl = rng.choice([0, 0, .2, .35, .6])
                for i in range(6):
                    x = gi * (PG + P) + i * PB
                    b = bl if rng.random() < .75 else rng.choice([0, .3])
                    # spandrels sit back between the fins, so the vertical strips lead
                    a.rect(x + .22, y, x + PB - .22, y + 1.3, '#c4c2ba', 0.3, wash * .55)
                    a.win(x + .22, y + 1.3, x + PB - .22, y + PF - .05, '#4a4644', o[f, gi * 6 + i], 0, b, refl=R, tone=rng.uniform(.9, 1.12), dim=0.012)
                    a.rect(x + .22, y + 1.15, x + PB - .22, y + 1.3, '#d6d4cc', 0.4, wash * .7)
        # floodlight falls off with height
        wallm = a.z > 0.2
        a.g = np.where(wallm, a.g * (1.25 - 0.5 * a.Y / a.T), a.g)
        a.grain(0.015, 0.02); a.streaks(0.04)
        a.save('pp' + v, rough=0.7, depth=0.7, shade=0.3)

    # crown: tall slots
    a = Tile(PG, 7.0, 20, PP, 0.7, wash, wrap=False)
    for i in range(6):
        x = i * PB
        a.rect(x + .22, 0.4, x + PB - .22, 6.6, '#3c3e42', 0, 0.015)
        a.rect(x + .22, 3.3, x + PB - .22, 3.6, '#8a8a88', 0.3, wash * .5)
    a.grain()
    a.save('ppcrown', rough=0.7, depth=0.7)

    # corner chamfer with triple slots
    a = Tile(5.2, PF * 4, 20, PP, 0.6, wash)
    for i in range(3):
        x = 1.3 + i * 1.3
        a.rect(x - .4, 0, x + .4, PF * 4, '#c6c5bf', 0.45, wash * .9)
        for f in range(4):
            a.win(x - .25, f * PF + 1.0, x + .25, f * PF + 3.1, '#3e3c3c', 0.5 if rng.random() < .15 else 0, 0, dim=0.015)
    a.grain(); a.streaks(0.04)
    a.save('ppcorner', rough=0.7, depth=0.4, repeat='v')

    # core face: mostly solid with narrow slot columns
    a = Tile(PG, PF * 6, 16, PP, 0.5, wash)
    for i in range(6):
        x = i * PB + PB / 2
        a.rect(x - .3, 0, x + .3, PF * 6, '#c4c3bd', 0.35, wash * .85)
        for f in range(6):
            if i % 3 != 1: a.win(x - .2, f * PF + 0.9, x + .2, f * PF + 3.0, '#4a4846', 0.6 if rng.random() < .25 * DENS else 0, 0, dim=0.02)
    a.grain(); a.streaks(0.05)
    a.save('ppback', rough=0.7, depth=0.4)

    # plain pier
    a = Tile(4, PF * 2, 20, PP, 0.5, wash)
    a.joints(2, PF, 0.08, 0.04, 0.015)
    a.grain(); a.streaks(0.04)
    a.save('ppwall', rough=0.7, depth=0)

    sign('ppsign', 'PENINSULA PLAZA', 20, 2.8, 28, PP, '#6c7088', 'sans', 0.85, 0.06, 0.15, 0.05)
    sign('ppcjk', '半島大廈', 12, 2.8, 28, PP, '#6c7088', 'cjk', 0.95, 0.25, 0.15, 0.05)

    # podium screen of pointed fins
    a = Tile(12, 12, 20, PP, 0.6, 0.08)
    R = a.refl(0.2)
    for i in range(8):
        x = i * 1.5
        a.win(x + .2, 0.8, x + 1.3, 10.5, '#4c4844', 0.3 if rng.random() < .6 else 0.08, 0, refl=R)
        for y in (4, 7.3): a.rect(x, y, x + 1.5, y + .4, '#bdbbb4', 0.3, 0.06)
    a.grain()
    a.save('pppod', rough=0.7, depth=0.6, repeat='u')


EXC = '#dcdcd6'
EB, EF = 3.8, 3.2


def excelsior():
    wash = 0.07 * WASH
    for v in 'ab':
        nb, nf = 5, 9
        a = Tile(EB * nb, EF * nf, 14, EXC, 0.6, wash)
        o = rooms(nf, nb, 0.45); R = a.refl(0.15, 5)
        for f in range(nf):
            for i in range(nb):
                x, y = i * EB, f * EF
                # splayed cheeks of the bay
                a.rect(x + .55, y, x + .85, y + EF, '#c4c6c4', 0.45, wash * .8)
                a.rect(x + EB - .85, y, x + EB - .55, y + EF, '#c4c6c4', 0.45, wash * .8)
                a.rect(x + .85, y, x + EB - .85, y + 1.0, '#cfd0cc', 0.3, wash * .9)
                a.win(x + .9, y + 1.0, x + EB - .9, y + EF - .25, '#3c4448', o[f, i], 0, rng.choice([.2, .4, .6, 1.0]), True, R, tone=rng.uniform(.9, 1.15), dim=0.015)
                a.rect(x + EB / 2 - .05, y + 1, x + EB / 2 + .05, y + EF - .25, '#8a8e90', 0.05, 0.04)
        a.grain(); a.streaks(0.04)
        a.save('ex' + v, rough=0.75, depth=0.6, shade=0.35)
    a = Tile(EB * 5, EF * 2, 16, EXC, 0.5, wash)
    o = rooms(2, 5, 0.45)
    for f in range(2):
        for i in range(5):
            x, y = i * EB, f * EF
            a.win(x + .8, y + .8, x + EB - .8, y + EF - .5, '#3c4448', o[f, i], 0, rng.choice([.3, .6, 1.0]), True)
    a.grain()
    a.save('extop', rough=0.75, depth=0.5, repeat='u')
    sign('exsign', 'PENINSULA EXCELSIOR', 16, 2.0, 28, '#cfd0cc', '#5c6066', 'sans', 0.8, 0.03, 0.2, 0.05)


PHC = '#d8d8d2'
HB, HF = 7.2, 3.2


def peninsula():
    wash = 0.07 * WASH
    for v in 'ab':
        nb, nf = 3, 8
        a = Tile(HB * nb, HF * nf, 14, PHC, 1.2, wash)
        o = rooms(nf, nb * 2, 0.45); R = a.refl(0.15, 5)
        for f in range(nf):
            y = f * HF
            for i in range(nb * 2):
                x = i * HB / 2
                a.win(x, y + 1.15, x + HB / 2, y + HF, '#3a4248', o[f, i], 0, rng.choice([0, .3, .5, 1.0]), True, R, dim=0.015)
                for q in (1, 2): a.rect(x + q * 1.2 - .05, y + 1.15, x + q * 1.2 + .05, y + HF, '#6a7074', 0.05, 0.03)
            a.rect(0, y, HB * nb, y + 1.15, PHC, 1.2, wash)
            a.rect(0, y + 1.05, HB * nb, y + 1.15, '#e4e4de', 1.25, wash)
            for i in range(nb + 1):
                a.rect(i * HB - .25, y, i * HB + .25, y + HF, '#c8c8c2', 0.9, wash * .8)
        a.grain(); a.streaks(0.05)
        a.save('ph' + v, rough=0.75, depth=1.2, shade=0.4, ao=0.6)
    a = Tile(HB * 3, HF * 2, 16, PHC, 0.6, wash)
    o = rooms(2, 6, 0.45)
    for f in range(2):
        for i in range(6):
            x, y = i * HB / 2, f * HF
            a.win(x + .45, y + .9, x + HB / 2 - .45, y + HF - .4, '#3a4248', o[f, i], 0, rng.choice([.2, .5, 1.0]), True)
    a.grain()
    a.save('phtop', rough=0.75, depth=0.6, repeat='u')
    # standing-seam mansard
    a = Tile(8, 4, 20, '#5f8a82', 0.1, 0.05)
    ph = (a.X % 0.8) / 0.8
    a.z = 0.1 + 0.08 * (ph < .15)
    a.col *= (0.92 + 0.12 * (ph < .15))[..., None]
    a.grain(0.02, 0.04)
    a.save('phroof', rough=0.45, depth=0)
    sign('phsign', 'PENINSULA', 18, 3.4, 24, '#c9cac6', '#3e4a6a', 'serif', 0.85, 0.04, 0.15, 0.03)


def capitol():
    B, F = 4.5, 3.6
    a = Tile(B * 4, F * 6, 14, '#e2e3e0', 1.0, 0.07)
    o = rooms(6, 4, 0.45); R = a.refl(0.2)
    for f in range(6):
        for i in range(4):
            x, y = i * B, f * F
            a.win(x + .3, y + .9, x + B - .3, y + F - .3, '#56707e', o[f, i], 0, rng.choice([0, .3, .6]), True, R)
            a.rect(x + B / 2 - .05, y + .9, x + B / 2 + .05, y + F - .3, '#cfd2d2', 0.05, 0.05)
            a.rect(x + .3, y + .9, x + B - .3, y + 1.5, '#a9b6ba', 0.8, 0.05 + o[f, i] * .3, k=.6)
    a.grain(0.01, 0.015)
    a.save('cap', rough=0.6, depth=1.0)
    a = Tile(16, 16, 14, '#e2e3e0', 0.5, 0.07)
    R = a.refl(0.2)
    for i in range(4):
        for f in range(3):
            a.win(i * 4 + .3, 1 + f * 4.6, i * 4 + 3.7, 5.2 + f * 4.6, '#4e6a78', 0.5, 0, refl=R)
    a.save('cappod', rough=0.5, depth=0.5, repeat='u')


def pullman():
    B, F = 4.0, 3.6
    for v in 'ab':
        a = Tile(B * 5, F * 5, 14, '#3a3e44', 0.6, 0.06)
        o = rooms(5, 5, 0.5); R = a.refl(0.25)
        for f in range(5):
            for i in range(5):
                x, y = i * B, f * F
                a.win(x + .25, y + .7, x + B - .25, y + F, '#3c4a5a', o[f, i], 0, rng.choice([0, 0, .2, .4]), True, R, dim=0.02)
                a.rect(x + .25, y, x + B - .25, y + .7, '#2c3440', 0.05, 0.03)
                for q in (1, 2): a.rect(x + q * B / 3 - .07, y, x + q * B / 3 + .07, y + F, '#4a4e54', 0.3, 0.05)
                a.rect(x - .2, y, x + .2, y + F, '#55585e', 0.6, 0.08)
                a.rect(x + B - .2, y, x + B, y + F, '#55585e', 0.6, 0.08)
        a.save('pul' + v, rough=0.4, depth=0.6)
    # crown screen, lit from below
    a = Tile(16, 5, 16, '#3a3e44', 0.4, 0.05)
    for i in range(24):
        x = i * 16 / 24
        a.rect(x, 0.3, x + .3, 4.7, '#6a6c70', 0.6, 0.16)
    a.g *= np.clip(1.2 - a.Y / 6, 0.3, 1.2)
    a.save('pulcrown', rough=0.5, depth=0.2, repeat='u', relief=False)
    a = Tile(12, 12, 14, '#a8543a', 0.3, 0.12)
    a.joints(1.5, 0.6, 0.2, 0.05, 0.06)
    a.grain()
    a.save('terra', rough=0.8, depth=0)
    sign('pulsign', 'pullman', 12, 3, 24, '#3a3e44', '#d8d8d8', 'reg', 0.8, 0.02, 0.2, 0.03)


def plain():
    panels('wall', 2.0, 1.6, 4, 4, 20, dark=0.12, w=0.04, vary=0.02, rough=0.75, streak=0.05)
    louvre('louvre', 8, 4, 20, '#8d9094', 0.4, 2.0)


def emit(dst, prefix, sub, fns):
    global TMP, META
    TMP = tempfile.mkdtemp(); META = {}
    for fn in fns: fn()
    json.dump(META, open(f'{TMP}/tiles.json', 'w'))
    out = f'{dst}/{sub}'
    pack.main(TMP, out, 2048)
    m = json.load(open(f'{out}/sculpt.json'))
    for k in ('albedo', 'normal', 'orm'): m[k] = f'{prefix}/{sub}/{m[k]}'
    json.dump(m, open(f'{out}/sculpt.json', 'w'), indent=1)
    shutil.rmtree(TMP)


if __name__ == '__main__':
    emit(sys.argv[1], sys.argv[2], 'high', [high])
    emit(sys.argv[1], sys.argv[2], 'coleman', [plaza, excelsior, peninsula, capitol, pullman, plain])
