"""Measure the tone distribution of reference photographs and of captured frames.
usage: exposure.py IMAGE...   prints 8-bit luma percentiles and the mean colour of the midtones."""
import sys, os
import numpy as np
from PIL import Image

def measure(p):
    a = np.asarray(Image.open(p).convert('RGB').resize((640, 360), Image.BILINEAR), np.float32)
    l = a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    q = np.percentile(l, [5, 25, 50, 75, 95, 99])
    mid = a[(l > q[1]) & (l < q[4])].mean(0)
    return np.concatenate([q, [np.percentile(l[180:], 50)], mid / mid.mean()])

rows = []
print(f'{"image":40s}   p5  p25  p50  p75  p95  p99  low    r    g    b')
for p in sys.argv[1:]:
    r = measure(p); rows.append(r)
    print(f'{os.path.basename(p)[:40]:40s} ' + ' '.join(f'{v:4.0f}' for v in r[:7]) + ' ' + ' '.join(f'{v:.2f}' for v in r[7:]))
if len(rows) > 1:
    r = np.median(rows, 0)
    print(f'{"median":40s} ' + ' '.join(f'{v:4.0f}' for v in r[:7]) + ' ' + ' '.join(f'{v:.2f}' for v in r[7:]))
