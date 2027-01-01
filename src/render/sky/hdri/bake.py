"""Bake CC0 Poly Haven skies for the photographic sky.

usage: python bake.py <dir with <id>.hdr> <asset out dir> <stats.ts>
needs numpy, scipy, pillow, ffmpeg.

Each output is the upper hemisphere in the sky dome mapping (see ../gpu.ts DOME_GLSL),
with the sun centred at u = 0.5, the sun disc removed and the cosine-weighted
mean luminance normalised to 1. Radiance is stored log-encoded in a JPEG.

The cumulus of one daytime photograph is separated from the clear air and relit for each
later hour, over the broad gradient of a sky photographed at that hour. 4k sources are
expected for the daytime sky; 1k is enough for the gradients. CACHE=file.npz reuses the
separated layers between runs.
"""
import json, os, re, subprocess, sys
import numpy as np
from PIL import Image
from scipy.ndimage import binary_fill_holes, gaussian_filter, grey_closing, label, map_coordinates, zoom

LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)
W, H = 3072, 768
# v = log2(1 + x / K) / log2(1 + MAX / K)
K, MAX = 0.08, 12.0

# One photographed cumulus field carries the whole day, so crossfades relight the same clouds.
# cut: degrees of smeared horizon to skip; haze: (strength, height in degrees, colour) of humid horizon air.
# fine, mid, con: sharpening and separation of cloud shading; air: tint of the clear sky.
DAY = dict(src='kloofendal_48d_partly_cloudy_puresky', sat=0.95, wb=(0.95, 1.01, 1.03), flat=0.35, cut=3.0,
           haze=(0.5, 7.0, (1.35, 1.42, 1.52)), knee=2.2,
           fine=1.0, mid=0.4, con=1.2, air=(0.84, 1.04, 1.0), airLevel=0.9)

# Later skies: the same clouds relit over the broad gradient of a sky photographed at that hour.
# shade, lit: (colour, radiance) of cloud. Colours are fitted to Singapore photographs as they should
# appear on screen; model.ts offsets the white balance of the post grade.
# side, under, top, front: light gained by the parts of a cloud exposed in that direction.
# backBase, rim: shading of clouds seen against the sun. relief: fine detail kept at both ends.
RELIT = [
    dict(id='afternoon', sky='qwantani_sunrise_puresky', el=8,
         shape=dict(flat=0.7, sat=1.1, wb=(0.93, 1.03, 1.03), cap=1.7),
         shade=((0.88, 1.02, 1.15), 0.7), lit=((1.5, 0.94, 0.46), 3.3), con=1.2, fine=0.7, mid=0.35, relief=0.5,
         side=0.45, top=0.3, front=0.2, bias=0.05,
         backBase=-0.1, rim=0.35, gain=(1.1, 0.85), air=0.04, glow=(0.55, (1.7, 0.9, 0.4), 40, 11)),
    dict(id='sunset', sky='qwantani_sunrise_puresky', el=0,
         shape=dict(flat=0.55, sat=0.9, wb=(0.85, 1.04, 1.1), cap=1.4),
         shade=((0.92, 1.0, 1.15), 0.55), lit=((2.6, 0.68, 0.25), 2.0), con=1.0, fine=0.5, mid=0.25, relief=0.4,
         side=0.3, under=0.4, front=0.0, away=(0.9, (1.25, 0.97, 0.85), 1.3),
         backBase=0.05, rim=0.2, follow=0.3, air=0.06, glow=(0.95, (2.9, 0.62, 0.2), 44, 20)),
    dict(id='dusk', sky='industrial_sunset_02_puresky', el=0,
         shape=dict(flat=0.5, sat=1.15, wb=(0.85, 1.02, 1.25), cap=1.6),
         shade=((0.85, 1.0, 1.5), 0.42), lit=((0.75, 1.02, 1.7), 0.95), con=0.8, fine=0.15, mid=0.1, relief=0.2,
         side=0.0, under=0.1, front=0.0, backBase=0.0, rim=0.0, follow=0.8, air=0.12, soft=3.0, opacity=0.9),
    dict(id='night', sky='qwantani_dawn_puresky', el=0,
         shape=dict(flat=0.7, sat=0.0, wb=(0.95, 0.98, 1.2), even=1.0),
         shade=((0.95, 0.98, 1.15), 0.95), lit=((1.08, 0.98, 1.0), 1.4), con=0.6, fine=0.2, mid=0.1, relief=0.2,
         side=0.0, under=0.4, front=0.0, backBase=0.0, rim=0.0, air=0.08, soft=2.0, opacity=0.8),
]


def load(p):
    with open(p, 'rb') as f:
        m = re.search(rb'-Y (\d+) \+X (\d+)', f.read(600))
    h, w = int(m[1]), int(m[2])
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'rawvideo', '-pix_fmt', 'gbrpf32le', '-'],
                         capture_output=True, check=True).stdout
    a = np.frombuffer(raw, np.float32).reshape(3, h, w)[:, : h // 2]
    return np.stack([a[2], a[0], a[1]], -1).copy()


def lum(a):
    return a @ LUM


def unit(c):
    c = np.asarray(c, np.float64)
    return c / (c @ LUM)


def dirs(az, el):
    return np.stack([np.sin(az) * np.cos(el), np.sin(el), -np.cos(az) * np.cos(el)], -1).astype(np.float32)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def down(a, f):
    h, w, _ = a.shape
    return a.reshape(h // f, f, w // f, f, 3).mean((1, 3))


def up(a, h, w):
    return np.stack([np.asarray(Image.fromarray(a[..., c].astype(np.float32)).resize((w, h), Image.BILINEAR)) for c in range(3)], -1)



def grid(h=H, w=W):
    u = (np.arange(w) + 0.5) / w
    v = 1 - (np.arange(h) + 0.5) / h
    return np.meshgrid((v ** (4 / 3)) * (np.pi / 2), (u - 0.5) * 2 * np.pi, indexing='ij')


E, A = grid()
DEG = np.degrees(E).astype(np.float32)
_v = 1 - (np.arange(H) + 0.5) / H
WT = (np.cos(E) * np.sin(E) * ((np.pi / 2) * (4 / 3) * (_v ** (1 / 3)) / H)[:, None]).astype(np.float32)


def mean(im):
    return (im * WT[..., None]).sum((0, 1), dtype=np.float64) / WT.sum()


def col(c, l=1.0):
    return (unit(c) * l).astype(np.float32)


def blur(a, s):
    sy, sx = (s, s) if np.isscalar(s) else s
    if a.ndim == 3:
        return gaussian_filter(a, (sy, sx, 0), mode=('nearest', 'wrap', 'nearest'))
    return gaussian_filter(a, (sy, sx), mode=('nearest', 'wrap'))


def resize(a, h, w):
    f = (h / a.shape[0], w / a.shape[1]) + ((1,) if a.ndim == 3 else ())
    return zoom(a, f, order=1, mode='grid-wrap', grid_mode=True).astype(np.float32)


def shrink(a, f=8):
    h, w = a.shape[:2]
    return a.reshape((h // f, f, w // f, f) + a.shape[2:]).mean((1, 3))


def wide(a, s):
    """Broad blur, `s` in texels of the full dome."""
    return resize(blur(shrink(a), s / 8), H, W)


def to_dome(a, sun_az, cut, h=H, w=W, order=1):
    """Resample an equirect upper hemisphere into the dome mapping, sun at u = 0.5."""
    sh, sw = a.shape[:2]
    de, da = grid(h, w)
    c = np.radians(cut)
    se = c + de * (1 - c / (np.pi / 2))
    sy = (0.5 - se / np.pi) * 2 * sh - 0.5
    sx = (((da + sun_az) / (2 * np.pi)) % 1.0) * sw - 0.5
    pad = 8
    out = np.empty((h, w, 3), np.float32)
    for k in range(3):
        ch = np.pad(a[..., k], ((0, 0), (pad, pad)), mode='wrap')
        out[..., k] = map_coordinates(ch, [sy, sx + pad], order=order, mode='nearest')
    return np.maximum(out, 0)


def day_sky(src_dir):
    cfg = DAY
    a = load(os.path.join(src_dir, cfg['src'] + '.hdr'))
    h, w, _ = a.shape
    el = (0.5 - (np.arange(h) + 0.5) / (2 * h)) * np.pi
    az = (np.arange(w) + 0.5) / w * 2 * np.pi
    sa = (np.cos(el) * (np.pi / (2 * h)) * (2 * np.pi / w))[:, None]
    cw = sa * np.sin(el)[:, None]
    L = lum(a)
    med = float(np.median(L[::4, ::4]))
    a /= med
    L /= med
    y, x = np.unravel_index(L.argmax(), L.shape)
    sun_az, sun_el = az[x], el[y]
    del L
    # Remove the sun disc inside a window around it.
    ry, rx = int(h * 0.07), int(w * 0.04)
    ys = np.arange(max(0, y - ry), min(h, y + ry))
    xs = np.arange(x - rx, x + rx) % w
    win = a[ys[:, None], xs[None, :]]
    EE, AA = np.meshgrid(el[ys], az[xs], indexing='ij')
    ang = np.degrees(np.arccos(np.clip(dirs(AA, EE) @ dirs(np.array(sun_az), np.array(sun_el)), -1, 1)))
    bg = np.median(win[(ang > 3.0) & (ang < 5.0)], 0)
    excess = np.maximum(win - bg, 0) * (ang < 3.0)[..., None]
    sun = (excess * sa[ys][..., None]).sum((0, 1))
    fill = (1 - smooth(1.2, 3.0, ang))[..., None]
    a[ys[:, None], xs[None, :]] = np.minimum(win, bg * 1.3) * (1 - fill) + bg * fill

    a = np.minimum(a, 30)
    low = up(gaussian_filter(down(a, w // 256), (8, 12, 0), mode=('nearest', 'wrap', 'nearest')), h, w)
    prof = lum(low.mean(1, keepdims=True))
    a *= ((prof / np.maximum(lum(low), 1e-4)) ** cfg['flat'])[..., None]
    del low
    smean = lambda im: (im * cw[..., None]).sum((0, 1)) / (cw.sum() * w)
    m0 = lum(smean(np.minimum(a, 20)))
    a /= m0
    l = lum(a)
    knee = cfg['knee']
    lc = np.where(l > knee, knee + (l - knee) / (1 + (l - knee) / 3.0), l)
    a *= (lc / np.maximum(l, 1e-6))[..., None]
    l = lum(a)[..., None]
    a = l + (a - l) * (1 - 0.6 * smooth(knee, knee + 2.5, l))
    a /= lum(smean(a))
    ratio = float(lum(sun) / m0 / np.pi)
    if w > 4096:
        # Prefilter before the 2x reduction so fine edges do not alias.
        for k in range(3):
            a[..., k] = gaussian_filter(a[..., k], 0.6, mode=('nearest', 'wrap'))
    img = to_dome(a, sun_az, cfg['cut'], order=3)
    cut = np.radians(cfg['cut'])
    return img, (sun_el - cut) / (1 - cut / (np.pi / 2)), sun, ratio


def split(img, sun_el):
    """Fit the clear air behind the clouds and return cloud opacity and cloud radiance."""
    h, w = 96, 384
    s = shrink(img, W // w)
    e, az = grid(h, w)
    c = np.cos(e) * np.cos(az) * np.cos(sun_el) + np.sin(e) * np.sin(sun_el)
    ang = np.arccos(np.clip(c, -1, 1))
    y = np.sin(e)
    X = np.stack([np.ones_like(e), np.exp(-y * 20), np.exp(-y * 8), np.exp(-y * 3), y, np.exp(-ang * 1.5),
                  np.exp(-ang * 4), np.exp(-ang * 10), c, c * c, c * np.exp(-y * 4)], -1).reshape(-1, 11)
    Y = np.log(s.reshape(-1, 3) + 1e-3)
    m = np.ones(len(Y), bool)
    for it in range(8):
        P = X @ np.linalg.lstsq(X[m], Y[m], rcond=None)[0]
        res = (Y[:, 0] - Y[:, 2]) - (P[:, 0] - P[:, 2])
        m = (res < np.percentile(res, 35)) if it < 3 else ((res < 0.06) & (Y[:, 1] - P[:, 1] < 0.2))
    mm = m.reshape(h, w).astype(np.float32)
    R = blur((Y - P).reshape(h, w, 3) * mm[..., None], (8, 16)) / (blur(mm, (8, 16))[..., None] + 0.05)
    b = np.exp(P.reshape(h, w, 3) + R)
    # The fit is extrapolated under large clouds, so hold it near the clear air of the same row.
    bl = lum(b)
    bq = b / bl[..., None]
    rowq = np.stack([np.median(bq[i][mm[i] > 0], 0) if mm[i].sum() > 8 else np.median(bq[i], 0) for i in range(h)])
    rowl = np.array([np.percentile(bl[i], 90) for i in range(h)])
    rowq = gaussian_filter(rowq, (3, 0), mode='nearest')
    bq = np.clip(bq, rowq[:, None] * 0.85, rowq[:, None] * 1.2)
    b = bq * np.minimum(bl, rowl[:, None] * 1.3)[..., None]
    bg = resize(b, H, W)

    qb = bg[..., 0] / bg[..., 2]
    q = img[..., 0] / np.maximum(img[..., 2], 1e-4)
    # Shaded cloud is bluer than lit cloud, so the matte saturates well before neutral.
    span = 0.7 * np.maximum(0.82 - qb, 0.15)
    span = span * (1 - 0.45 * smooth(8, 22, DEG))
    al = np.clip((q - qb - 0.04) / span, 0, 1)
    L = lum(img)
    over = np.clip((L / lum(bg) - 1.3) / 0.8, 0, 1)
    al = np.maximum(al, over * smooth(0.05, 0.35, al))
    # Fill the cores of cloud bodies, including the spot where the sun disc was removed.
    half = shrink(al, 2)
    closed = grey_closing(half, size=(11, 11), mode=('nearest', 'wrap'))
    solid = closed > 0.5
    holes, n = label(binary_fill_holes(solid) & ~solid)
    area = np.bincount(holes.ravel(), minlength=n + 1)
    small = (area < 2500) & (np.arange(n + 1) > 0)
    closed = np.where(small[holes], 1.0, closed)
    inner = smooth(0.6, 0.95, blur(closed, 4)) * smooth(5, 14, DEG[::2, ::2])
    al = np.maximum(al, resize(inner, H, W))
    al = np.clip(al, 0, 1).astype(np.float32)

    # Unmix the cloud's radiance at soft edges and carry it outward, so edges take the colour of the cloud.
    est = np.maximum(L - (1 - al) * lum(bg), 0.3 * al) / np.maximum(al, 0.3)
    est = np.minimum(est, 8)
    wgt = smooth(0.5, 0.9, al)
    near = blur(est * wgt, 6) / np.maximum(blur(wgt, 6), 1e-3)
    far = wide(est * wgt, 60) / np.maximum(wide(wgt, 60), 1e-3)
    cover = np.clip(blur(wgt, 6) * 5, 0, 1)
    fillv = np.where(wide(wgt, 60) > 0.005, far, L)
    fillv = near * cover + fillv * (1 - cover)
    k = smooth(0.35, 0.8, al)
    cl = est * k + fillv * (1 - k)
    return al, cl.astype(np.float32)


_GRADS = {}


def gradient(src_dir, name, cut=6.0):
    """Broad colour and brightness of a photographed sky, mirrored about the sun."""
    if name in _GRADS:
        return _GRADS[name]
    a = load(os.path.join(src_dir, name + '.hdr'))
    h, w, _ = a.shape
    a = a / float(np.median(lum(a)))
    L = lum(a)
    if L.max() > 200:
        x = np.unravel_index(L.argmax(), L.shape)[1]
    else:
        band = gaussian_filter(lum(np.minimum(a, 8))[int(h * 0.7):int(h * 0.93)].mean(0), w / 24, mode='wrap')
        x = int(band.argmax())
    s = down(np.minimum(a, 16), w // 512)
    g = to_dome(s, (x + 0.5) / w * 2 * np.pi, cut, 96, 384)
    g = 0.5 * (g + g[:, ::-1])
    g = np.exp(blur(np.log(g + 1e-3), (5, 10)))
    g = resize(g, H, W)
    _GRADS[name] = g / lum(mean(g))
    return _GRADS[name]


def shape(g, flat=0.0, sat=1.0, wb=(1, 1, 1), cap=None, even=0.0):
    if even:
        g = g * (1 - even) + g.mean(1, keepdims=True) * even
    l = lum(g)[..., None]
    c = np.maximum(l + (g - l) * sat, 0) * col(wb)
    k = l ** (-flat)
    if cap:
        l2 = l * k
        k = k * np.where(l2 > cap, (cap + (l2 - cap) / (1 + (l2 - cap) / cap)) / l2, 1)
    g = c * k
    return (g / lum(mean(g))).astype(np.float32)


def detail(cl, al, fine, mid):
    """Sharpen cloud shading in log space."""
    z = np.log(np.maximum(cl, 0.05))
    d1 = z - blur(z, 1.4)
    d2 = z - wide(z * al, 14) / np.maximum(wide(al, 14), 0.02)
    return np.exp(z + al * (fine * np.clip(d1, -0.5, 0.5) + mid * np.clip(d2, -0.8, 0.8))).astype(np.float32)


def facing(al):
    """How exposed each cloud texel is: toward the sun's azimuth, from below and from above."""
    s = shrink(al, 4)
    h, w = s.shape
    e, az = grid(h, w)
    side = np.where(az > 0, -1, 1)
    occ = np.zeros_like(s)
    below = np.zeros_like(s)
    above = np.zeros_like(s)
    tot = 0.0
    for k in range(1, 25):
        wt = np.exp(-k / 10)
        tot += wt
        occ += wt * np.where(side < 0, np.roll(s, k, 1), np.roll(s, -k, 1))
        below += wt * np.concatenate([s[k:], np.repeat(s[-1:], k, 0)], 0)
        above += wt * np.concatenate([np.repeat(s[:1], k, 0), s[:-k]], 0)
    return [resize(blur(1 - o / tot, 1.5), H, W) for o in (occ, below, above)]


def haze(img, strength, height, colour):
    hw = (strength * np.exp(-(DEG / height) ** 1.5))[..., None]
    return img * (1 - hw) + colour * hw


def midday(img, al, cl):
    cfg = DAY
    # Crisper edges and more separation between lit tops and grey bases.
    z = np.log(np.maximum(lum(img), 0.05))
    mask = np.clip(blur(al, 2) * 1.5, 0, 1)
    d1 = np.clip(z - blur(z, 1.5), -0.25, 0.4)
    d2 = np.clip(z - blur(z, 5), -0.5, 0.5) * smooth(0.3, 0.9, al)  # kept inside the cloud to avoid halos
    ref = wide(z * al, 60) / np.maximum(wide(al, 60), 0.05)
    d3 = np.clip(z - ref, -0.8, 0.8) * smooth(0.5, 1.0, al)
    gain = np.exp(mask * (cfg['fine'] * d1 + cfg['mid'] * d2) + (cfg['con'] - 1) * d3)
    out = img * gain[..., None].astype(np.float32)
    # Clear air a touch deeper and toward the cyan of tropical skies.
    k = (1 - al)[..., None]
    air = out * col(cfg['air'], cfg['airLevel'])
    out = out * (1 - k) + air * k
    l = lum(out)[..., None]
    out = np.maximum(l + (out - l) * cfg['sat'], 0) * col(cfg['wb'])
    out /= lum(mean(out))
    hs, hh, hc = cfg['haze']
    return haze(out, hs, hh, np.array(hc, np.float32))


def relight(cfg, src_dir, al, cl, face, under, top):
    g = shape(gradient(src_dir, cfg['sky']), **cfg.get('shape', {}))
    gl = lum(g)
    cs = np.cos(A).astype(np.float32)
    front = smooth(-0.3, 0.9, -cs)      # clouds seen with the sun behind the viewer
    back = smooth(0.5, 1.0, cs)         # clouds seen against the sun
    side = np.clip(1 - np.maximum(front, back), 0, 1)

    # Shading inside each cloud, normalised over its surroundings so every cloud spans shade to light.
    z = np.log(np.maximum(detail(cl, al, cfg.get('fine', 0.6), cfg.get('mid', 0.2)), 0.05))
    mu = wide(z * al, 120) / np.maximum(wide(al, 120), 0.03)
    mu = 0.6 * mu + 0.4 * float((z * al).sum() / al.sum())
    dz = (z - mu) * cfg.get('con', 1.0)
    x = dz + cfg.get('side', 0.3) * side * (face - 0.25) + cfg.get('under', 0.0) * (under - 0.25)
    x = x + cfg.get('top', 0.0) * (top - 0.25) + cfg.get('front', 0.15) * front + cfg.get('bias', 0.0)
    # Against the sun the body of a cloud is in shade and its thin parts glow.
    thin = 1 - smooth(0.3, 1.0, wide(al, 28))
    xb = cfg.get('backBase', 0.0) + cfg.get('rim', 0.4) * thin + 0.8 * dz
    x = x * (1 - back) + xb * back
    # A soft shoulder keeps structure inside the brightest and darkest parts.
    t = 0.5 + 0.5 * np.tanh(2.0 * x)

    shade = col(*cfg['shade'])
    lit = col(*cfg['lit'])
    tt = t[..., None]
    # Fine relief rides on top of the blend so it survives at both ends.
    loc = wide(z * al, 24) / np.maximum(wide(al, 24), 0.02)
    relief = np.exp(np.clip(cfg.get('relief', 0.5) * (z - loc), -0.4, 0.4))[..., None]
    cloud = (shade * (1 - tt) + lit * tt) * relief
    if 'away' in cfg:
        # Afterglow is strongest toward the sun; clouds elsewhere keep a fainter, paler light.
        k, colour, level = cfg['away']
        far = (k * (1 - smooth(0.0, 0.95, cs)))[..., None]
        cloud = cloud * (1 - far) + (shade * (1 - tt) + col(colour, level) * tt) * relief * far
    if 'gain' in cfg:
        f, b = cfg['gain']
        cloud = cloud * (1 + (f - 1) * front + (b - 1) * back)[..., None]
    if cfg.get('follow'):
        # Clouds take on some of the brightness and colour of the air around them.
        k = cfg['follow']
        cloud = cloud * (g / gl[..., None]) ** k * (gl[..., None] ** (k * 0.7))
    # Distant cloud sinks into the air in front of it.
    air = (1 - np.exp(-cfg.get('air', 0.06) / np.maximum(np.sin(E), 0.01)))[..., None].astype(np.float32)
    cloud = cloud * (1 - air) + g * air
    # After sunset cloud edges lose their crispness against the dim sky.
    soft = cfg.get('soft', 0.0)
    a2 = al
    if soft:
        # Thin fringes turn translucent, which removes the cut-out outline.
        body = smooth(0.1, 1.0, blur(al, soft))
        a2 = np.minimum(al, body)
    a3 = (a2 * cfg.get('opacity', 1.0))[..., None]
    out = g * (1 - a3) + cloud * a3
    if 'glow' in cfg:
        strength, colour, width, height = cfg['glow']
        k = (np.exp(-(np.degrees(A) / width) ** 2) * np.exp(-(DEG / height) ** 2))[..., None].astype(np.float32)
        ol = lum(out)[..., None]
        # Pass through a pale gold so the edge of the glow does not turn mauve.
        edge = col((1.25, 1.0, 0.6))
        hue = edge * (1 - k) + col(colour) * k
        w = strength * np.sqrt(k)
        out = out * (1 - w) + hue * ol * (1 + 0.25 * k) * w
    out = out / lum(mean(out))
    return out.astype(np.float32)


def save(id_, source, img, out_dir, sun_el=0.0, sun=None, ratio=0.0, glow_el=None):
    img = (img / lum(mean(img))).astype(np.float32)
    enc = np.log2(1 + np.clip(img, 0, MAX) / K) / np.log2(1 + MAX / K)
    rng = np.random.default_rng(1)
    q = np.clip(np.round(enc * 255 + rng.uniform(-0.5, 0.5, enc.shape)), 0, 255).astype(np.uint8)
    Image.fromarray(q).save(os.path.join(out_dir, id_ + '.jpg'), quality=95, subsampling=0)
    sky = mean(img)
    bandm = (DEG > 2) & (DEG < 9)
    far = bandm & (np.abs(A) > np.pi / 2)
    hor = img[far].mean(0)
    ge = sun_el if glow_el is None else glow_el
    g_el = np.arctan2(np.sin(ge) * 0.8 + 0.02, np.cos(ge))
    c = dirs(A, E) @ dirs(np.array(0.0), np.array(g_el))
    hg = lambda c, g: (1 - g * g) / (4 * np.pi) / (1 + g * g - 2 * g * c) ** 1.5
    ph = 0.5 * (hg(c, 0.72) + hg(c, 0.3))
    sel = (DEG > 1) & (DEG < 14)
    pf = ph[far].mean()
    X = (ph[sel] - pf)[:, None]
    Y = img[sel] - hor
    glow = np.maximum((X * Y).sum(0) / (X * X).sum(), 0)
    if glow_el is not None:
        # The relit glow is partly a shift of hue, so fit its strength and take its colour from the sky near the sun.
        near = bandm & (np.abs(A) < 0.5)
        nc = img[near].mean(0)
        gl = max(float((X[:, 0] * lum(Y)).sum() / (X * X).sum()), 0.0)
        if id_ != 'night':
            gl = max(gl, 0.4 * float(lum(nc)) / max(float(ph[near].mean() - pf), 1e-3))
        glow = (0.65 * unit(nc) + 0.35) * gl
    hor_b = np.maximum(hor - glow * pf, hor * 0.5)
    r = lambda t: [round(float(i), 4) for i in t]
    if os.environ.get('PREVIEW'):
        prev = img * 0.45
        prev = np.clip(prev / (1 + prev * 0.7) * 1.3, 0, 1) ** (1 / 2.2)
        Image.fromarray((prev * 255).astype(np.uint8)).resize((1024, 256)).save(os.path.join(os.environ['PREVIEW'], f'prev-{id_}.jpg'))
    return dict(id=id_, source=source, sunElevation=round(float(np.degrees(max(0.0, sun_el))), 2),
                sky=r(sky), horizon=r(hor_b), glow=r(glow),
                sun=r(unit(sun)) if sun is not None else None, sunRatio=round(ratio, 3))


def layers(src_dir):
    cache = os.environ.get('CACHE')
    if cache and os.path.exists(cache):
        d = np.load(cache)
        return d['img'], d['al'], d['cl'], float(d['el']), d['sun'], float(d['ratio'])
    img, el, sun, ratio = day_sky(src_dir)
    al, cl = split(img, el)
    if cache:
        np.savez(cache, img=img, al=al, cl=cl, el=el, sun=sun, ratio=ratio)
    return img, al, cl, el, sun, ratio


if __name__ == '__main__':
    src, dst, ts = sys.argv[1:4]
    os.makedirs(dst, exist_ok=True)
    img, al, cl, el, sun, ratio = layers(src)
    face, under, top = facing(al)
    stats = [save('midday', DAY['src'], midday(img, al, cl), dst, el, sun, ratio)]
    for cfg in RELIT:
        stats.append(save(cfg['id'], cfg['sky'], relight(cfg, src, al, cl, face, under, top), dst, glow_el=np.radians(cfg.get('el', 0))))
    body = json.dumps(stats, indent=2)
    body = re.sub(r'\[\s+([-\d.,\s]+?)\s+\]', lambda m: '[' + ' '.join(m[1].split()) + ']', body)
    with open(ts, 'w') as f:
        f.write('// Generated by bake.py. Radiance is relative to a mean sky luminance of 1.\n')
        f.write("import type { HdriStats } from './model';\n\n")
        f.write(f'export const ENCODING = {{ k: {K}, max: {MAX} }};\n\n')
        f.write(f'export const HDRI_STATS: HdriStats[] = {body};\n')
    print(body)
