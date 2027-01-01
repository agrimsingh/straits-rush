"""Lightmap atlas packing and post-processing."""
import numpy as np


def pack(charts, size, pad=3, extra=0):
    """Shelf-pack charts into a square atlas, leaving `extra` rows at the bottom. Returns texels per metre."""
    charts = [c for c in charts if c.hi[0] > c.lo[0]]

    def attempt(k):
        items = []
        for c in charts:
            ext = c.hi - c.lo
            s = k * c.density
            w, h = max(2, int(np.ceil(ext[0] * s))), max(2, int(np.ceil(ext[1] * s)))
            rot = h > w
            items.append((c, s, w, h, rot))
        items.sort(key=lambda t: -(t[2] if t[4] else t[3]))
        x = y = row = 0
        out = []
        for c, s, w, h, rot in items:
            W, H = (h, w) if rot else (w, h)
            W += 2 * pad
            H += 2 * pad
            if W > size:
                return None
            if x + W > size:
                x, y, row = 0, y + row, 0
            if y + H > size - extra:
                return None
            out.append((c, (x + pad, y + pad, s, w, h, rot)))
            x += W
            row = max(row, H)
        return out

    lo, hi, best = 2.0, 80.0, None
    for _ in range(14):
        k = (lo + hi) / 2
        r = attempt(k)
        if r:
            lo, best = k, r
        else:
            hi = k
    for c, r in best:
        c.rect = r
    return lo


def uv_of(c, p):
    """Texel coordinates of world point p in chart c."""
    x, y, s, w, h, rot = c.rect
    q = (c.proj(p) - c.lo) * s
    return (x + q[1], y + q[0]) if rot else (x + q[0], y + q[1])


def blur(a, r=1):
    """Separable box-ish blur with edge clamping."""
    k = np.array([1, 2, 1], np.float32) if r == 1 else np.array([1, 4, 6, 4, 1], np.float32)
    k /= k.sum()
    n = len(k) // 2
    for ax in (0, 1):
        pw = [(0, 0)] * a.ndim
        pw[ax] = (n, n)
        b = np.pad(a, pw, mode='edge')
        o = np.zeros_like(a)
        for i, w in enumerate(k):
            sl = [slice(None)] * a.ndim
            sl[ax] = slice(i, i + a.shape[ax])
            o += w * b[tuple(sl)]
        a = o
    return a


def fill(img, mask):
    """Push-pull fill of invalid texels from valid ones."""
    levels = [(img * mask[..., None], mask.astype(np.float32))]
    while max(levels[-1][1].shape) > 1:
        a, m = levels[-1]
        H, W = m.shape
        a = np.pad(a, ((0, H % 2), (0, W % 2), (0, 0)))
        m = np.pad(m, ((0, H % 2), (0, W % 2)))
        a = a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, 3).sum((1, 3))
        m = m.reshape(m.shape[0] // 2, 2, m.shape[1] // 2, 2).sum((1, 3))
        levels.append((a, m))
    a, m = levels[-1]
    cur = a / np.maximum(m, 1e-6)[..., None]
    for a, m in reversed(levels[:-1]):
        H, W = m.shape
        up = np.repeat(np.repeat(cur, 2, 0), 2, 1)[:H, :W]
        if min(H, W) > 4:
            up = blur(up)
        k = np.minimum(m, 1)[..., None]
        cur = a / np.maximum(m, 1e-6)[..., None] * k + up * (1 - k)
    return cur


def boxes(charts):
    for c in charts:
        if c.rect:
            x, y, s, w, h, rot = c.rect
            W, H = (h, w) if rot else (w, h)
            yield y, x, H, W


def prepare(img, charts, pad=3):
    """Per chart: drop texels buried in geometry, fill holes and dilate into the padding."""
    out = np.zeros_like(img)
    valid = np.zeros(img.shape[:2], bool)
    for y, x, H, W in boxes(charts):
        t = img[y:y + H, x:x + W].copy()
        lum = t.mean(-1)
        mask = lum > 1e-6
        if not mask.any():
            continue
        med = np.median(lum[mask])
        good = mask & (lum > med * 0.06)
        if good.sum() < 2:
            good = mask
        t = np.minimum(t, np.percentile(lum[good], 99) * 2 + 1e-4)
        t = fill(t, good)
        out[y - pad:y + H + pad, x - pad:x + W + pad] = np.pad(t, ((pad, pad), (pad, pad), (0, 0)), mode='edge')
        valid[y - pad:y + H + pad, x - pad:x + W + pad] = True
    return out, valid


def finish(img, charts, pad=3, smooth=False):
    out = np.zeros_like(img)
    for y, x, H, W in boxes(charts):
        t = img[y:y + H, x:x + W]
        if min(W, H) > 6:
            t = blur(blur(t, 2), 2) if smooth else blur(t, 1)
        elif max(W, H) > 16:  # thin strips: average along their length
            t = along(t, 0 if H > W else 1, 6)
        out[y - pad:y + H + pad, x - pad:x + W + pad] = np.pad(t, ((pad, pad), (pad, pad), (0, 0)), mode='edge')
    return out


def along(t, ax, r):
    pw = [(0, 0)] * 3
    pw[ax] = (r, r)
    b = np.pad(t, pw, mode='edge')
    o = np.zeros_like(t)
    for i in range(2 * r + 1):
        sl = [slice(None)] * 3
        sl[ax] = slice(i, i + t.shape[ax])
        o += b[tuple(sl)]
    return o / (2 * r + 1)


def soften(img, charts, passes=2):
    """Edge-preserving smoothing inside each chart, removing leftover low-frequency mottle.
    Ceilings and walls are lit mostly by bounce, so they take a wider filter than floors."""
    out = img.copy()
    for c, (y, x, H, W) in zip([c for c in charts if c.rect], boxes(charts)):
        if min(W, H) < 8:
            continue
        floor = c.n[1] > 0.7
        k, tol = (passes - 1, 0.18) if floor else (passes, 0.32)
        t = out[y:y + H, x:x + W]
        t = blur(t, 1 if floor else 2)
        for i in range(k):
            step = 1 << i
            if step * 2 > max(W, H):
                break
            lum = t.mean(-1) + 1e-5
            acc, ws = t.copy(), np.ones_like(lum)
            R = 2 * step
            pt = np.pad(t, ((R, R), (R, R), (0, 0)), mode='edge')
            pl = np.pad(lum, R, mode='edge')
            for dy in range(-2, 3):
                for dx in range(-2, 3):
                    if not dx and not dy:
                        continue
                    sl = (slice(R + dy * step, R + dy * step + H), slice(R + dx * step, R + dx * step + W))
                    w = np.exp(-((pl[sl] - lum) / (tol * lum)) ** 2) * (1.0 / (1 + dx * dx + dy * dy))
                    acc += pt[sl] * w[..., None]
                    ws += w
            t = acc / ws[..., None]
        out[y:y + H, x:x + W] = t
    return out
