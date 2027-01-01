"""Cut the close-up sheets into views and find their landmarks.

python3 prep.py SHEETS WORK MARKS_BIN
SHEETS holds <id>h.jpg (head: front, profile, back), <id>b.jpg (body in an A-pose: front, back) and folds*.jpg (2x2 cloth wrinkles).
"""
import glob, json, os, shutil, subprocess, sys
import numpy as np, cv2
from scipy import ndimage as ndi

PAD = 60
# Share of a sheet's height to keep where something stray was drawn below the shoulders.
KEEP = {'n27h': 0.74}


def key(img):
    f = img.astype(np.float32)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    ex = g - np.maximum(r, b)
    border = np.concatenate([ex[:20].ravel(), ex[-20:].ravel()])
    bg = float(np.median(border))
    a = np.clip((0.62 * bg - ex) / (0.32 * bg), 0, 1)
    # Despill.
    lim = np.maximum(r, b)
    f[..., 1] = np.where(ex > 0, lim + ex * 0.0, g)
    return f.clip(0, 255).astype(np.uint8), a


def columns(m, n):
    """Split n figures standing side by side at the emptiest columns between them."""
    W = m.shape[1]; occ = ndi.uniform_filter1d(m.sum(0).astype(float), 9)
    cuts = [0]
    for k in range(1, n):
        c = int(W * k / n); r = int(W / n * 0.3)
        cuts.append(c - r + int(np.argmin(occ[c - r:c + r] + np.abs(np.arange(-r, r)) * 0.02)))
    return list(zip(cuts, cuts[1:] + [W]))


def main(src, work, marks):
    os.makedirs(work + '/cut', exist_ok=True)
    files = []
    for p in glob.glob(src + '/folds*.jpg'): shutil.copy(p, work)
    for p in sorted(glob.glob(src + '/n*.jpg')):
        name = os.path.basename(p)[:-4]
        img = cv2.cvtColor(cv2.imread(p), cv2.COLOR_BGR2RGB)
        rgb, a = key(img)
        if name in KEEP: a[int(len(a) * KEEP[name]):] = 0
        n = 3 if name.endswith('h') else 2
        m = a > 0.5
        for k, (x0, x1) in enumerate(columns(m, n)):
            sub = m[:, x0:x1]
            lab, cnt = ndi.label(sub)
            if not cnt: continue
            big = 1 + int(np.argmax(ndi.sum(sub, lab, range(1, cnt + 1))))
            keep = ndi.binary_dilation(lab == big, iterations=4)
            al = np.where(keep, a[:, x0:x1], 0)
            ys, xs = np.where(al > 0.5)
            y0, y1, u0, u1 = max(ys.min() - 8, 0), min(ys.max() + 9, a.shape[0]), max(xs.min() - 8, 0), min(xs.max() + 9, x1 - x0)
            c, al = rgb[y0:y1, x0 + u0:x0 + u1], al[y0:y1, u0:u1]
            cv2.imwrite(f'{work}/cut/{name}_{k}.png', cv2.cvtColor(np.dstack([c, (al * 255).astype(np.uint8)]), cv2.COLOR_RGBA2BGRA))
            grey = (c * al[..., None] + 128 * (1 - al[..., None])).astype(np.uint8)
            q = f'{work}/cut/{name}_{k}_p.png'
            cv2.imwrite(q, cv2.cvtColor(cv2.copyMakeBorder(grey, PAD, PAD, PAD, PAD, cv2.BORDER_CONSTANT, value=(128, 128, 128)), cv2.COLOR_RGB2BGR))
            files.append(q)
    res = json.loads(subprocess.run([marks, *files], capture_output=True, check=True).stdout)
    out = {}
    for f, d in res.items():
        o = {}
        if 'body' in d: o['body'] = {k: [x - PAD, y - PAD, c] for k, (x, y, c) in d['body'].items()}
        if 'face' in d: o['face'] = {k: (v if k == 'yaw' else (np.array(v) - PAD).tolist()) for k, v in d['face'].items()}
        out[f.replace('_p.png', '')] = o
    json.dump(out, open(work + '/marks.json', 'w'))
    for f in files: os.remove(f)
    for f in sorted(out):
        if f.endswith(('h_0', 'b_0', 'b_1')) and not out[f]: print('no marks', f)


if __name__ == '__main__':
    main(*sys.argv[1:4])
