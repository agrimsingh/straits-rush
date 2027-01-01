"""Compare captures with references.

    compare.py measure <dir> <refs root>            saturation, contrast and white balance table
    compare.py pair <before> <after> <out> [crop]   labelled side-by-side
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
CHASE = {'chinatown': 'club-roadster/commons-130289743', 'esplanade': 'club-roadster/commons-28416822',
         'meadows': 'club-roadster/commons-35674833', 'marina-night': 'night-tail-lamp/commons-5468140',
         'river': 'club-roadster/commons-12695703'}


def crop(path, c):
    im = Image.open(path).convert('RGB'); w, h = im.size
    return np.asarray(im.crop((int(c[0] * w), int(c[1] * h), int(c[2] * w), int(c[3] * h))), float) / 255


def stats(a):
    mx, mn = a.max(-1), a.min(-1)
    sat = ((mx - mn) / np.maximum(mx, 1e-3)).mean()
    l = a @ [0.2126, 0.7152, 0.0722]
    p5, p95 = np.percentile(l, [5, 95])
    m = a.reshape(-1, 3).mean(0)
    return f'{sat:.2f} / {p95 - p5:.2f} / {m[0] / max(m[2], 1e-3):.2f}'


def measure(d, refs):
    views = json.load(open(os.path.join(HERE, 'views.json')))
    rows = [(f'chase-{k}-{q}', r, [0.41, 0.6, 0.59, 0.85], [0.1, 0.1, 0.9, 0.9]) for k, r in CHASE.items() for q in ('medium', 'ultra')]
    rows += [(k, v['ref'], v['crop'], v['refCrop']) for k, v in views.items()]
    print('| View | Photo | Before | After |\n|---|---|---|---|')
    for k, r, c, rc in rows:
        f = [os.path.join(d, f'{s}-{k}.jpg') for s in ('old', 'new')]
        if all(map(os.path.exists, f)):
            print(f'| {k} | {stats(crop(os.path.join(refs, r + ".jpg"), rc))} | ' + ' | '.join(stats(crop(x, c)) for x in f) + ' |')


def pair(a, b, out, c=None):
    ims = [Image.open(x).convert('RGB') for x in (a, b)]
    if c:
        x, y, w, h = map(int, c.split(','))
        ims = [i.crop((x, y, x + w, y + h)).resize((w * 2, h * 2), Image.LANCZOS) for i in ims]
    W, H = ims[0].size
    S = Image.new('RGB', (W * 2, H))
    try:
        font = ImageFont.load_default(18)
    except TypeError:
        font = ImageFont.load_default()
    for i, (im, t) in enumerate(zip(ims, ('Before', 'After'))):
        S.paste(im, (i * W, 0))
        d = ImageDraw.Draw(S); d.rectangle((i * W + 8, 8, i * W + 80, 34), fill=(0, 0, 0)); d.text((i * W + 14, 11), t, fill=(255, 255, 255), font=font)
    S.save(out, quality=88)


if __name__ == '__main__':
    {'measure': measure, 'pair': pair}[sys.argv[1]](*sys.argv[2:])
