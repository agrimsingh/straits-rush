"""Proportions read from the AI-generated turnaround sheets (front, side, back), in rig metres."""
from functools import lru_cache
import numpy as np
from core import *
import photo as PH


@lru_cache(None)
def sheet_views(key):
    R = PH.raw(key + '_body')
    m = PH.matte(key + '_body', 0.06)
    lab, n = ndi.label(m)
    sz = ndi.sum(m, lab, range(1, n + 1))
    views = []
    for i in np.argsort(-sz)[:3] + 1:
        ys, xs = np.where(lab == i)
        views.append(dict(m=lab == i, top=ys.min(), bot=ys.max(), cx=(xs.min() + xs.max()) / 2, k=1.70 / (ys.max() - ys.min())))
    return R, sorted(views, key=lambda v: v['cx'])


def row(v, h):
    return int(v['bot'] - h / v['k'])


def height(v, r):
    return float((v['bot'] - r) * v['k'])


def runs(mask_row):
    xs = np.where(mask_row)[0]
    return [s for s in np.split(xs, np.where(np.diff(xs) > 2)[0] + 1) if len(s) > 3] if len(xs) else []


@lru_cache(None)
def measure(key):
    R, (F, S, B) = sheet_views(key)
    r, g_, b = R[..., 0], R[..., 1], R[..., 2]
    skin = (r - b > 0.12) & (r - g_ > 0.05)
    white = (R.mean(-1) > 0.72) & (r - b < 0.12)
    lower = (b - r > 0.06) if key == 'f1' else (g_ - b > 0.04) & (r - g_ < 0.03)
    out = {}
    c = int(F['cx'])
    band = lambda M: ndi.binary_opening(M & F['m'], iterations=1)
    W, Lo, Sk = band(white), band(lower), band(skin)
    ys = np.where(W[row(F, 1.5):row(F, 0.7), c - 3:c + 3].any(1))[0] + row(F, 1.5)
    out['neck'], out['top_hem'] = height(F, ys[0]), height(F, ys[-1])
    ys = np.where(Lo[row(F, 1.2):row(F, 0.05), c - 45:c + 45].sum(1) > 15)[0] + row(F, 1.2)
    out['low_top'], out['low_hem'] = height(F, ys[0]), height(F, ys[-1])
    width = lambda M, h: float(M[row(F, h)].sum() * F['k'])
    out['top_w'] = width(W, 1.14)
    out['low_w'] = width(Lo, out['low_hem'] + 0.08)
    out['hip_w'] = width(Lo, min(0.9, out['low_top'] - 0.03))
    arm = [len(s) * F['k'] for s in runs(Sk[row(F, 1.15)]) if abs(s.mean() - c) * F['k'] > 0.12]
    out['arm_w'] = float(np.mean(arm)) if arm else 0.07
    leg = [len(s) * F['k'] for s in runs(Sk[row(F, 0.28)])]
    out['leg_w'] = float(np.mean(leg)) if len(leg) == 2 else None
    xs = np.where(S['m'][row(S, out['low_hem'] + 0.08)])[0]
    out['low_d'] = float((xs.max() - xs.min()) * S['k'])
    lin = to_lin(R)
    out['top_c'] = np.median(lin[ndi.binary_erosion(W, iterations=4)], 0)
    out['low_c'] = np.median(lin[ndi.binary_erosion(Lo, iterations=4)], 0)
    return out
