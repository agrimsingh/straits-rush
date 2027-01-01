"""Saturation, contrast and white balance of each capture against its photo: measure.py <dir> <refs root>"""
import json, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def stats(path, c):
    im = Image.open(path).convert('RGB'); w, h = im.size
    a = np.asarray(im.crop((int(c[0] * w), int(c[1] * h), int(c[2] * w), int(c[3] * h))), float) / 255
    mx, mn = a.max(-1), a.min(-1)
    sat = ((mx - mn) / np.maximum(mx, 1e-3)).mean()
    p5, p95 = np.percentile(a @ [0.2126, 0.7152, 0.0722], [5, 95])
    m = a.reshape(-1, 3).mean(0)
    return f'{sat:.2f} / {p95 - p5:.2f} / {m[0] / max(m[2], 1e-3):.2f}'


d, refs = sys.argv[1:3]
cfg = json.load(open(os.path.join(HERE, 'views.json')))
rows = [(f'chase-{k}-{q}', r, [0.41, 0.6, 0.59, 0.85], [0.1, 0.1, 0.9, 0.9]) for k, r in cfg['chase'].items() for q in ('medium', 'ultra')]
rows += [(k, v['ref'], v['crop'], v['refCrop']) for k, v in cfg['views'].items()]
print('| View | Photo | Before | After |\n|---|---|---|---|')
for k, r, c, rc in rows:
    f = [os.path.join(d, f'{s}-{k}.jpg') for s in ('old', 'new')]
    if all(map(os.path.exists, f)):
        print(f'| {k} | {stats(os.path.join(refs, r + ".jpg"), rc)} | ' + ' | '.join(stats(x, c) for x in f) + ' |')
