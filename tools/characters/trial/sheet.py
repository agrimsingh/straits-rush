"""Splitting and facing detection for multi-view turnaround sheets."""
import numpy as np, cv2
from scipy import ndimage as ndi


def key(img):
    a = img.astype(np.float32) / 255
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    ex = g - np.maximum(r, b)
    bg = np.percentile(ex, 70)
    alpha = 1 - np.clip((ex - 0.08) / max(0.05, bg * 0.7 - 0.08), 0, 1)
    alpha = np.clip((alpha - 0.2) / 0.7, 0, 1)
    # Unmix the backdrop from edge pixels before clamping spill.
    bgc = np.median(a[ex > bg * 0.8], axis=0)
    edge = (alpha > 0.02) & (alpha < 0.98)
    k = np.maximum(alpha, 0.35)[..., None]
    a = np.where(edge[..., None], np.clip((a - (1 - k) * bgc) / k, 0, 1), a)
    lim = np.maximum(a[..., 0], a[..., 2])
    a[..., 1] = np.minimum(a[..., 1], lim + 0.01)
    return a, alpha.astype(np.float32)


def _cut(profile, lo, hi):
    lo, hi = int(lo), int(hi)
    seg = profile[lo:hi]
    best = np.nonzero(seg <= seg.min())[0]
    return lo + int(best[np.argmin(np.abs(best - len(seg) / 2))])


def split(alpha, cols, rows=2):
    """Masks [row][col], or None when the grid can't be found."""
    m = alpha > 0.5
    H, W = m.shape
    lab, n = ndi.label(cv2.dilate(m.astype(np.uint8), np.ones((3, 3))))
    if n == 0: return None
    sizes = ndi.sum(m, lab, range(1, n + 1))
    total = cols * rows
    out = [[None] * cols for _ in range(rows)]
    if n >= total:
        big = list(np.argsort(sizes)[::-1][:total] + 1)
        if sizes[big[-1] - 1] > 0.4 * sizes[big[0] - 1]:
            cents = ndi.center_of_mass(m, lab, range(1, n + 1))
            big.sort(key=lambda i: cents[i - 1][0])
            grid = [sorted(big[r * cols:(r + 1) * cols], key=lambda i: cents[i - 1][1]) for r in range(rows)]
            owner = np.zeros(n + 1, int)
            for i in range(1, n + 1):
                if i in big: owner[i] = i
                elif sizes[i - 1] > 12:
                    owner[i] = min(big, key=lambda j: abs(cents[j - 1][1] - cents[i - 1][1]) + abs(cents[j - 1][0] - cents[i - 1][0]))
            o = owner[lab]
            return [[o == i for i in row] for row in grid]
    # Touching figures: cut along the emptiest lines.
    yc = _cut(m.sum(1), H * 0.38, H * 0.62)
    for r, (y0, y1) in enumerate(((0, yc), (yc, H))):
        prof = m[y0:y1].sum(0)
        xs = [0] + [_cut(prof, W * (c - 0.3) / cols, W * (c + 0.3) / cols) for c in range(1, cols)] + [W]
        for c in range(cols):
            cell = np.zeros_like(m); cell[y0:y1, xs[c]:xs[c + 1]] = True
            l2, k = ndi.label(cell & m)
            if k == 0: return None
            s2 = ndi.sum(m, l2, range(1, k + 1))
            keep = np.isin(l2, np.nonzero(s2 > 0.01 * s2.max())[0] + 1)
            out[r][c] = (cv2.dilate(keep.astype(np.uint8), np.ones((5, 5))) > 0) & cell
    return out


def crop(rgb, alpha, own):
    a = alpha * own
    ys, xs = np.nonzero(a > 0.5)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    p = 2
    return np.pad(rgb[y0:y1, x0:x1], ((p, p), (p, p), (0, 0))), np.pad(a[y0:y1, x0:x1], p)


def core(m, frac=0.04):
    """The thick body mass with thin limbs removed."""
    h = m.shape[0]
    rad = max(2, int(h * frac))
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * rad + 1, 2 * rad + 1))
    o = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, k)
    lab, n = ndi.label(o)
    if n > 1: o = lab == (np.argmax(ndi.sum(o, lab, range(1, n + 1))) + 1)
    return o > 0


def head(m, frac=0.04):
    o = core(m, frac)
    ys, xs = np.nonzero(o)
    top = ys.min()
    band = ys < top + m.shape[0] * 0.08
    return int(top), float(xs[band].mean())


def skin_mask(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx, mn = rgb.max(-1), rgb.min(-1)
    s = (mx - mn) / np.maximum(mx, 1e-3)
    hue = (g - b) / np.maximum(r - b, 1e-3)
    return (r > g) & (g >= b * 0.97) & (hue > 0.2) & (hue < 0.75) & (s > 0.15) & (s < 0.7) & (mx > 0.25)


def facing(rgb, alpha, kind, pose):
    """Positive when the body faces image right."""
    m = alpha > 0.5
    H = m.shape[0]
    top, hx = head(m)
    B = H - top
    yy, xx = np.mgrid[0:H, 0:m.shape[1]].astype(np.float32)
    t = (yy - top) / B

    def cx(a, b, mask=m):
        sel = mask & (t >= a) & (t < b)
        return xx[sel].mean() if sel.any() else hx

    score = 0.0
    if kind == 'sit':
        score += (cx(0.85, 1.0) - cx(0.0, 0.4)) / B * 10
        return score
    # Toes reach ahead of the shins.
    score += (cx(0.965, 1.01) - cx(0.82, 0.9)) / B * 25
    # The face is on the front of the head.
    sk = skin_mask(rgb) & m & (t > 0.03) & (t < 0.12) & (np.abs(xx - hx) < 0.09 * B)
    if sk.sum() > 10:
        score += (xx[sk].mean() - cx(0.03, 0.12, m & (np.abs(xx - hx) < 0.09 * B))) / B * 40
    if pose in ('lean', 'leanFilm', 'film', 'clap', 'drink', 'talk'):
        sel = m & (t > 0.08) & (t < 0.42)
        hip = cx(0.5, 0.6)
        l, r = np.percentile(xx[sel], [2, 98])
        score += ((r - hip) - (hip - l)) / B * 12
    return score


def decide(scores, yaws):
    """Per-view facing (+1 right). Views of one sheet mostly agree, so weak evidence follows the rest."""
    w = [[(0.5 if y < 70 else 1.0) * float(np.clip(s, -4, 4)) for s, y in zip(row, yaws)] for row in scores]
    prior = 0.6 + 0.35 * float(np.mean([v for row in w for v, y in zip(row, yaws) if y > 0] or [0]))
    out = []
    for r, row in enumerate(w):
        out.append([1 if y == 0 or v + prior + 0.3 * w[1 - r][k] >= 0 else -1 for k, (v, y) in enumerate(zip(row, yaws))])
    return out
