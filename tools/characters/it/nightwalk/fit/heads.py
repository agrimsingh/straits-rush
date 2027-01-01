"""Lays a generated close-up of the same invented person over the small head in the turnaround sheet."""
import os
import numpy as np, cv2
from PIL import Image

UP = 3      # close-up pixels per sheet pixel


def panels(path, key):
    """Front, profile and back panels of a head sheet as (colour, alpha)."""
    c, a = key(np.array(Image.open(path).convert('RGB')))
    H, W = a.shape
    # Shoulders may touch, so cut at the emptiest columns near the thirds.
    colsum = (a[:int(H * 0.7)] > 0.5).sum(0)
    cuts = [0] + [int(W * (k / 3 - 0.1)) + int(np.argmin(colsum[int(W * (k / 3 - 0.1)):int(W * (k / 3 + 0.1))])) for k in (1, 2)] + [W]
    out = []
    for x0, x1 in zip(cuts, cuts[1:]):
        m = a[:, x0:x1] > 0.5
        rows = np.nonzero(m.sum(1) > 8)[0]
        if len(rows) < H * 0.3: return None
        out.append((c[:, x0:x1], a[:, x0:x1]))
    return out


def extent(m, top, depth):
    """Left and right of the head over a band below its crown."""
    band = m[int(top + depth * 0.25):int(top + depth * 0.75)]
    xs = np.nonzero(band.mean(0) > 0.5)[0]
    return (xs.min(), xs.max()) if len(xs) > 3 else None


def register(lo, la, hi, ha, ppm, side):
    """Warps the close-up onto the sheet's head crop, UP times larger. Returns colour and coverage, or None."""
    m = la > 0.5
    rows = np.nonzero(m.sum(1) > 2)[0]
    if not len(rows): return None
    top = rows.min(); depth = 0.2 * ppm
    e = extent(m, top, depth)
    if e is None: return None
    hm = ha > 0.5
    htop = np.nonzero(hm.sum(1) > 8)[0].min()
    # First guess from the width of the skull.
    s = (e[1] - e[0]) / (hm.shape[1] * 0.45)
    for _ in range(4):
        he = extent(hm, htop, depth / s)
        if he is None: return None
        s = (e[1] - e[0]) / max(he[1] - he[0], 1)
    H, W = la.shape
    cx, hcx = (e[0] + e[1]) / 2, (he[0] + he[1]) / 2

    def warp(img, k, dx, dy, f=1, interp=cv2.INTER_LINEAR):
        M = np.float32([[k * f, 0, (cx + dx - hcx * k) * f], [0, k * f, (top + dy - htop * k) * f]])
        return cv2.warpAffine(img, M, (W * f, H * f), flags=interp, borderMode=cv2.BORDER_CONSTANT)

    # Search scale and shift against the sheet's own head.
    small = cv2.GaussianBlur(hi, (0, 0), max(0.5, 0.5 / s))
    y0, y1 = int(max(0, top - 3)), int(min(H, top + 0.25 * ppm))
    x0, x1 = int(max(0, e[0] - 4)), int(min(W, e[1] + 5))
    ref = lo[y0:y1, x0:x1] * la[y0:y1, x0:x1, None]; rm = la[y0:y1, x0:x1]
    def cost(k, dx, dy):
        A = warp(ha, k, dx, dy)[y0:y1, x0:x1]; C = warp(small, k, dx, dy)[y0:y1, x0:x1] * A[..., None]
        return np.abs(A - rm).mean() + 1.5 * np.abs(C - ref).mean()
    best = (cost(s, 0, 0), s, 0.0, 0.0)
    for step in (0.08, 0.04, 0.02):
        _, k0, a0, b0 = best
        for dk in (-step, 0, step):
            for da in (-1, 0, 1):
                for db in (-1, 0, 1):
                    k, dx, dy = k0 * (1 + dk), a0 + da * step * 40, b0 + db * step * 40
                    c = cost(k, dx, dy)
                    if c < best[0]: best = (c, k, dx, dy)
    c, k, dx, dy = best
    if c > 0.42: return None

    C = warp(cv2.GaussianBlur(hi, (0, 0), max(0.3, 0.4 / (k * UP))), k, dx, dy, UP)
    A = warp(ha, k, dx, dy, UP)
    L = cv2.resize(lo, (W * UP, H * UP), interpolation=cv2.INTER_CUBIC)
    LA = cv2.resize(la, (W * UP, H * UP), interpolation=cv2.INTER_LINEAR)
    # Pull features onto the sheet's with a coarse flow, so eyes and chin stay where the mesh expects them.
    g = lambda im, al: (np.clip((im * al[..., None]).mean(2), 0, 1) * 255).astype(np.uint8)
    blur = lambda im: cv2.GaussianBlur(im, (0, 0), UP * 0.8)
    flow = cv2.calcOpticalFlowFarneback(g(blur(L), LA), g(blur(C), A), None, 0.5, 3, int(0.08 * ppm * UP) | 1, 4, 7, 1.5, 0)
    flow = cv2.GaussianBlur(np.clip(flow, -0.015 * ppm * UP, 0.015 * ppm * UP), (0, 0), 0.02 * ppm * UP)
    yy, xx = np.mgrid[0:H * UP, 0:W * UP].astype(np.float32)
    mx, my = (xx + flow[..., 0]).astype(np.float32), (yy + flow[..., 1]).astype(np.float32)
    C = cv2.remap(C, mx, my, cv2.INTER_LINEAR); A = cv2.remap(A, mx, my, cv2.INTER_LINEAR)
    both = (A > 0.9) & (LA > 0.9)
    if both.sum() < 200: return None
    # Match the sheet's exposure and colour.
    gain = np.clip((L[both].mean(0) + 0.02) / (C[both].mean(0) + 0.02), 0.75, 1.3)
    C = np.clip(C * gain, 0, 1)
    inner = cv2.erode((A > 0.9).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32)
    # The close-up owns the head and fades out down the neck.
    t = (yy / UP - top) / ppm
    w = np.clip((0.27 - t) / 0.05, 0, 1) * cv2.GaussianBlur(inner, (0, 0), UP)
    if side == 2: w *= 0.8
    return L * (1 - w[..., None]) + C * w[..., None], c


def apply(path, cells, key, ppm):
    """cells: per view (colour, alpha, hi dict). Replaces the front, profile and back crops."""
    if not os.path.exists(path): return 0
    P = panels(path, key)
    if not P: return 0
    done = 0
    for side, vi in ((0, 0), (1, 2), (2, 3)):
        C, A, h = cells[vi]
        s = h['s']; x0, y0 = h['src']; hh, ww = h['C'].shape[:2]
        lo, la = np.ascontiguousarray(C[y0:y0 + hh, x0:x0 + ww], np.float32), np.ascontiguousarray(A[y0:y0 + hh, x0:x0 + ww], np.float32)
        hi, ha = P[side]
        r = register(lo, la, hi, ha, ppm / s, side)
        if r is None: continue
        h['C'] = np.clip(r[0], 0, 1).astype(np.float32); h['s'] = s / UP; h['close'] = True
        done += 1
    return done
