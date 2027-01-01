"""Compare foliage colour in renders and photos. Usage: python photometry.py <label>=<glob> ... [--json out]
Measures green foliage pixels in the lower part of each frame: HSV saturation, luma percentiles,
contrast (p90/p10 luma) and the red/green and blue/green balance."""
import glob, json, sys
import numpy as np
from PIL import Image


def measure(path, top=0.45):
    im = Image.open(path).convert('RGB'); im.thumbnail((800, 800))
    a = np.asarray(im).astype(np.float32) / 255
    a = a[int(a.shape[0] * top):].reshape(-1, 3)
    mx, mn = a.max(1), a.min(1); d = mx - mn
    r, g, b = a.T
    sat = d / np.maximum(mx, 1e-4)
    hue = np.where(mx == g, 60 * ((b - r) / np.maximum(d, 1e-4)) + 120, np.where(mx == r, (60 * ((g - b) / np.maximum(d, 1e-4))) % 360, 240))
    m = (hue > 55) & (hue < 170) & (sat > 0.12) & (mx > 0.08)
    if m.sum() < 2000: return None
    p = a[m]; l = p @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    p10, p50, p90 = np.percentile(l, [10, 50, 90]); mean = p.mean(0)
    return dict(sat=float(np.median(sat[m])), hue=float(np.median(hue[m])), hueSpread=float(np.subtract(*np.percentile(hue[m], [90, 10]))),
                p10=float(p10), p50=float(p50), p90=float(p90), contrast=float(p90 / max(p10, 1e-3)), rg=float(mean[0] / mean[1]), bg=float(mean[2] / mean[1]))


def group(files, top=0.45):
    rows = [q for q in (measure(f, top) for f in files) if q]
    return {k: round(float(np.median([q[k] for q in rows])), 3) for k in rows[0]} | {'n': len(rows)} if rows else {}


if __name__ == '__main__':
    args = sys.argv[1:]; out = None
    if '--json' in args: i = args.index('--json'); out = args[i + 1]; del args[i:i + 2]
    res = {}
    for a in args:
        k, pat = a.split('=', 1)
        res[k] = group(sorted(f for q in pat.split(',') for f in glob.glob(q, recursive=True)))
        print(k, res[k])
    if out: json.dump(res, open(out, 'w'), indent=1)
