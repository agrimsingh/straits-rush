"""Keeps faces sharp: head texels are sampled from the full-resolution sheet and given extra contrast."""
import numpy as np, cv2
from body3d import CW, CH, FOOT

FACE = 720      # texels per metre on the face
SIDE = 440      # on the sides of the head
SPAN = 0.24     # half size of the kept crop, metres


def keep(C, s, pad, cx, cy):
    """Crop around (cx, cy) in source pixels. `o` is the crop's origin in the resampled view's pixels."""
    r = int(SPAN * 240 / s)
    x0, y0 = int(max(0, cx - r)), int(max(0, cy - r))
    crop = np.ascontiguousarray(C[y0:int(cy + r), x0:int(cx + r)], np.float32)
    # Local contrast at the scale of eyes and mouth, then a fine edge.
    wide = cv2.GaussianBlur(crop, (0, 0), max(1.5, 0.012 * 240 / s))
    fine = cv2.GaussianBlur(crop, (0, 0), 1.0)
    out = crop + 0.25 * (crop - wide) + 0.45 * (crop - fine)
    return dict(C=np.clip(out, 0, 1).astype(np.float32), s=s, o=(x0 * s + pad, y0 * s + pad), src=(x0, y0))


def lookup(v, px, py, samp):
    """Colour at canvas pixels (px, py) of view v, and whether the crop covers them."""
    h = v.src['hi']
    # Canvas -> resampled view -> crop.
    u = (px - CW / 2) / v.scale + v.cx
    w = (py - (CH - FOOT)) / v.scale + v.bot
    cu, cw = (u - h['o'][0]) / h['s'], (w - h['o'][1]) / h['s']
    H, W = h['C'].shape[:2]
    return samp(h['C'], cu, cw), (cu > 2) & (cw > 2) & (cu < W - 3) & (cw < H - 3)
