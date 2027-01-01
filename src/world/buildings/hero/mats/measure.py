"""Colour statistics used to hold the high-tier interiors to real photographs.

python3 measure.py <image or folder> ...   prints the median statistics of each argument.
contrast: standard deviation of sRGB luma. low, high: its 5th and 95th percentiles.
local: spread of luma within a small neighbourhood (surface and object detail).
sat: mean chroma once the global cast is removed. cast: log(red / blue) of the mean colour.
"""
import glob, json, os, sys
import cv2
import numpy as np
from PIL import Image
from common import lin, srgb, lum

KEYS = ('contrast', 'low', 'high', 'local', 'sat', 'cast')


def stats(a):
    """a: sRGB float image."""
    a = cv2.resize(np.ascontiguousarray(a, np.float32), (384, 256), interpolation=cv2.INTER_AREA)
    L = lin(a); m = L.reshape(-1, 3).mean(0) + 1e-6
    e = .3 / lum(m)  # compare at the exposure the layers are delivered at
    for _ in range(4):
        X = L * e; X = np.where(X < .7, X, .7 + .3 * (1 - np.exp(-(X - .7) / .3))); e *= .3 / lum(X).mean()
    y = lum(srgb(X)); L = X
    n = srgb(L / (m / lum(m)))
    lo, hi = np.percentile(y, [5, 95])
    return dict(contrast=float(y.std()), low=float(lo), high=float(hi), local=float((y - cv2.GaussianBlur(y, (0, 0), 6)).std()),
                sat=float((n.max(-1) - n.min(-1)).mean()), cast=float(np.log(m[0] / m[2])))


def read(p):
    return np.asarray(Image.open(p).convert('RGB'), np.float32) / 255


def median(rows):
    return {k: round(float(np.median([r[k] for r in rows])), 3) for k in KEYS}


if __name__ == '__main__':
    for arg in sys.argv[1:]:
        fs = sorted(glob.glob(arg + '/*.png') + glob.glob(arg + '/*.jpg')) if os.path.isdir(arg) else sorted(glob.glob(arg))
        print(arg, len(fs), json.dumps(median([stats(read(f)) for f in fs])))
