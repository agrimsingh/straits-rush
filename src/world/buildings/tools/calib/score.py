"""Colour and contrast error of renders against the photos they match."""
import json, os

import numpy as np
from PIL import Image

import measure as M
from scene import REFS, Cam, jload, load_refs


def stats(img, mask):
    """Median Lab of the facade, the colour of its wall (60th to 90th percentile of lightness) and its contrast (p90 - p10 of L)."""
    c = M.lab(M.LUT[img[mask]])
    p10, p60, p90 = np.percentile(c[:, 0], [10, 60, 90])
    return np.median(c, 0), np.median(c[(c[:, 0] >= p60) & (c[:, 0] <= p90)], 0), float(p90 - p10)


def leaves(img):
    s = img.astype(np.float32)
    return M.box((s[..., 1] > s[..., 0] + 6) & (s[..., 1] > s[..., 2] + 8), 2) > 0.3


def run(C, views, ids, dirs, out=None):
    """For every view with a `ref`, compares the masked facades of `ids` in each render folder with the photo."""
    refs = {r["file"]: r for r in load_refs().values()}
    want = [C.index[i] for i in ids if i in C.index]
    rows = []
    for v in jload(views):
        f = (v.get("ref") or "").split("/refs/")[-1]
        if f not in refs or v.get("refMatch"): continue
        files = [os.path.join(d, v["name"] + ".jpg") for d in dirs]
        if not all(os.path.exists(q) for q in files): continue
        r = refs[f]
        size = (v["w"] // 2, v["h"] // 2)
        load = lambda q: np.asarray(Image.open(q).convert("RGB").resize(size, Image.BILINEAR))
        photo, shots = load(os.path.join(REFS, f)), [load(q) for q in files]
        own = C.owners(C.cast(Cam(*v["pos"], v["b"], v["p"], v["fov"], *size), 256)[0])
        up = lambda a: np.asarray(Image.fromarray(a.astype(np.uint8) * 255).resize(size, Image.NEAREST)) > 0
        sp = M.SEG and os.path.join(M.SEG, r["id"] + ".png")
        built = (np.asarray(Image.open(sp).resize(size, Image.NEAREST)) == 1) if sp and os.path.exists(sp) else ~M.foliage(photo.astype(np.float32))
        for s in shots: built = built & ~leaves(s)
        for i in want:
            m = own == i
            if m.sum() < 150: continue
            m = up(M.box(m, 2) > 0.99) & built
            if m.sum() < 500: continue
            pc, pw, pk = stats(photo, m)
            row = dict(view=v["name"], id=C.b[i]["id"], px=int(m.sum()), photo=[round(float(x), 1) for x in pc], contrast=round(pk, 1))
            for d, s in zip(dirs, shots):
                c, w, k = stats(s, m)
                row[os.path.basename(d.rstrip("/"))] = dict(lab=[round(float(x), 1) for x in c], dE=round(float(np.linalg.norm(c - pc)), 1), dW=round(float(np.linalg.norm(w - pw)), 1),
                                                            dC=round(float(np.linalg.norm(c[1:] - pc[1:])), 1), dK=round(abs(k - pk), 1), contrast=round(k, 1))
            rows.append(row)
    names = [os.path.basename(d.rstrip("/")) for d in dirs]
    mean = {n: {k: round(float(np.mean([r[n][k] for r in rows])), 2) for k in ("dE", "dW", "dC", "dK", "contrast")} for n in names} if rows else {}
    res = dict(n=len(rows), photoContrast=round(float(np.mean([r["contrast"] for r in rows])), 2) if rows else 0, mean=mean, rows=rows)
    print(json.dumps({k: res[k] for k in ("n", "photoContrast", "mean")}))
    if out:
        with open(out, "w") as fh: json.dump(res, fh, indent=1)
    return res
