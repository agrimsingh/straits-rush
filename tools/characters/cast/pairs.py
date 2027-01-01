"""Compose photo/render pairs and compare colour. python pairs.py views.json RENDERDIR OUTDIR"""
import sys, os, json
import numpy as np
from PIL import Image


def stats(im):
    a = np.asarray(im.convert('RGB').resize((200, 200)), float) / 255
    a = a[30:170, 60:140].reshape(-1, 3)  # central region, mostly the person
    y = a @ [0.2126, 0.7152, 0.0722]
    mx, mn = a.max(1), a.min(1)
    m = a.mean(0)
    return dict(luma=round(float(y.mean()), 3), contrast=round(float(y.std()), 3),
                sat=round(float(((mx - mn) / np.maximum(mx, 1e-3)).mean()), 3),
                r_over_b=round(float(m[0] / max(m[2], 1e-3)), 3), rgb=[round(float(v), 3) for v in m])


def main(vf, rd, od):
    os.makedirs(od, exist_ok=True); res = {}
    for v in json.load(open(vf)):
        p = Image.open(v['photo']).convert('RGB'); w, h = p.size; c = v['crop']
        p = p.crop((int(c[0] * w), int(c[1] * h), int(c[2] * w), int(c[3] * h)))
        r = Image.open(f"{rd}/{v['name']}.jpg").convert('RGB')
        p = p.resize(r.size, Image.LANCZOS)
        S = Image.new('RGB', (r.width * 2, r.height)); S.paste(p, (0, 0)); S.paste(r, (r.width, 0))
        S.save(f"{od}/{v['name']}.jpg", quality=88)
        res[v['name']] = dict(photo=stats(p), render=stats(r))
    return res


if __name__ == '__main__':
    res = main(*sys.argv[1:4])
    json.dump(res, open(sys.argv[4] if len(sys.argv) > 4 else os.path.join(sys.argv[2], 'colour.json'), 'w'), indent=1)
    for k, v in res.items():
        print(k, *[(v['photo'][m], v['render'][m]) for m in ('luma', 'contrast', 'sat', 'r_over_b')])
