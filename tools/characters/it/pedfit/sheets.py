"""Cut a generated turnaround sheet into the views the fitter takes."""
import hashlib, json, os, sys
import numpy as np, cv2
from scipy import ndimage as ndi
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(HERE, '..', '..', 'cast'))
from views3d import detect, fill
import faces

PPM = 200


def blur(v, s): return cv2.GaussianBlur(v.astype(np.float32), (0, 0), s)
def lab_of(c): return cv2.cvtColor(np.ascontiguousarray(c, np.float32), cv2.COLOR_RGB2Lab)
def cdist(L, c):
    d = L - c
    return np.sqrt((d[..., 0] * 0.4) ** 2 + d[..., 1] ** 2 + d[..., 2] ** 2)


def bleed(img, m):
    o = fill(img, m)
    return np.where(m[..., None], img, blur(o, 3))


def key(img):
    """Chroma key against the sheet's own green."""
    c = img.astype(np.float32) / 255
    g = c[..., 1] - np.maximum(c[..., 0], c[..., 2])
    bg = np.median(g[:8])
    a = np.clip((0.75 * bg - g) / (0.45 * bg), 0, 1)
    c[..., 1] = np.minimum(c[..., 1], np.maximum(c[..., 0], c[..., 2]) + 0.02)
    return c, a.astype(np.float32)


def split(a):
    """Connected figures left to right."""
    m = cv2.morphologyEx((a > 0.5).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
    lab, n = ndi.label(m)
    if not n: return []
    size = ndi.sum(m, lab, range(1, n + 1))
    out = []
    for i in np.nonzero(size > 0.3 * size.max())[0]:
        own = lab == i + 1
        ys, xs = np.nonzero(own)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        out.append((x0, y0, x1, y1, own[y0:y1, x0:x1]))
    return sorted(out, key=lambda o: o[0])


def crown(m, J):
    """Row of the top of the head, ignoring raised hands."""
    H = m.shape[0]
    xs = [J[k][0] for k in ('nose', 'earL', 'earR', 'eyeL', 'eyeR') if k in J] or [J[k][0] for k in ('neck',) if k in J]
    if not xs:
        cols = np.nonzero(m[int(H * 0.55):int(H * 0.65)])[1]
        xs = [cols.mean()]
    x = int(np.mean(xs)); w = max(3, int(H * 0.02))
    rows = np.nonzero(m[:, max(0, x - w):x + w].mean(1) > 0.5)[0]
    top = rows.min()
    ref = [J[k][1] for k in ('nose', 'earL', 'earR') if k in J]
    if ref:
        e = np.mean(ref); guess = e - 0.085 * (H - e)
        if top < guess - 0.04 * H: top = guess
    return float(top), x


def facing(m, J):
    """+1 when the figure looks toward image right."""
    H = m.shape[0]
    feet = np.nonzero(m[int(H * 0.95):])[1].mean(); shin = np.nonzero(m[int(H * 0.82):int(H * 0.9)])[1].mean()
    s = (feet - shin) / H * 40
    ears = [J[k][0] for k in ('earL', 'earR') if k in J]
    if 'nose' in J and ears: s += (J['nose'][0] - np.mean(ears)) / H * 40
    return 1 if s >= 0 else -1


def flip(v, J):
    W = v['A'].shape[1]
    v['C'] = v['C'][:, ::-1].copy(); v['A'] = v['A'][:, ::-1].copy()
    return {k: [W - 1 - p[0], p[1], p[2]] for k, p in J.items()}


def dominant(px):
    if len(px) < 30: return None
    px = np.ascontiguousarray(px[::max(1, len(px) // 1500)], np.float32)
    cv2.setRNGSeed(3)
    _, lb, cen = cv2.kmeans(px, 3, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 0.5), 2, cv2.KMEANS_PP_CENTERS)
    n = np.bincount(lb.ravel(), minlength=3)
    return cen[n.argmax()]


def load(d, cache, only=None):
    """[(person, [(view, pose, yaw), ...])] for every usable sheet listed in <d>/people.json."""
    P = [p for p in json.load(open(os.path.join(d, 'people.json'))) if os.path.exists(os.path.join(d, p['file'])) and (not only or p['id'] in only)]
    ok = [p for p in P if p.get('prompt') and p.get('age', 0) >= 18]
    for p in P:
        if p not in ok: print('skip', p['id'], 'needs a recorded prompt and an adult age')
    P = ok
    raw, todo = {}, {}
    for p in P:
        data = open(os.path.join(d, p['file']), 'rb').read(); tag = hashlib.md5(data).hexdigest()[:8]
        c, a = key(np.array(Image.open(os.path.join(d, p['file'])).convert('RGB')))
        parts = split(a)
        if len(parts) not in (4, 5): print('skip', p['id'], len(parts), 'figures'); continue
        # A fifth figure is an extra rear view; keep the last.
        parts = parts[:3] + parts[-1:]
        cells = []
        for i, (x0, y0, x1, y1, own) in enumerate(parts):
            A = a[y0:y1, x0:x1] * own
            core = cv2.erode((A > 0.9).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
            v = dict(C=bleed(c[y0:y1, x0:x1], core), A=A)
            name = f"{p['id']}-{i}-{tag}"; todo[name] = v; cells.append((name, v))
        raw[p['id']] = (p, cells)
    poses = detect(todo, cache)
    out = []
    for p, cells in raw.values():
        vs = []
        for i, (name, v) in enumerate(cells):
            J = dict(poses[name]['body']); m = v['A'] > 0.5
            if i in (1, 2) and facing(m, J) < 0: J = flip(v, J); m = v['A'] > 0.5
            vs.append([v, J, *crown(m, J)])
        tall = np.median([v['A'].shape[0] - t for v, _, t, _ in vs])
        s = p['h'] * PPM / tall
        res = []
        for (v, J, top, hx), yaw in zip(vs, p.get('yaws', [0, 45, 90, 135])):
            H, W = v['A'].shape; w, h = round(W * s), round(H * s); pad = 8
            C = np.clip(cv2.resize(v['C'], (w, h), interpolation=cv2.INTER_AREA), 0, 1)
            A = cv2.resize(v['A'], (w, h), interpolation=cv2.INTER_AREA)
            C = cv2.copyMakeBorder(C, pad, pad, pad, pad, cv2.BORDER_REPLICATE); A = cv2.copyMakeBorder(A, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=0)
            J = {k: [q[0] * s + pad, q[1] * s + pad, q[2]] for k, q in J.items()}
            m = A > 0.5; yy, xx = np.mgrid[0:A.shape[0], 0:A.shape[1]]
            t = (yy - (top * s + pad)) / (tall * s)
            ax = xx[m & (t > 0.5) & (t < 0.62)].mean()
            hi = faces.keep(v['C'], s, pad, hx, top + 0.07 * tall)
            res.append([dict(hi=hi, C=C, A=A, o=[float(ax), float(h + pad)], h=p['h'], ppm=PPM, t=t, dx=(xx - (hx * s + pad)) / PPM, L=lab_of(C)), dict(body=J), yaw])
        dress(res)
        out.append((p, [tuple(r) for r in res]))
    return out


def dress(res):
    """Add detail normals from the photograph's folds and a mask of the top for recolouring."""
    grab = lambda v, a, b, w: v['L'][(v['A'] > 0.5) & (v['t'] > a) & (v['t'] < b) & (np.abs(v['dx']) < w)]
    F, Bk = res[0][0], res[-1][0]
    top = dominant(np.concatenate([grab(Bk, 0.22, 0.42, 0.13), grab(F, 0.3, 0.44, 0.13)]))
    bot = dominant(grab(F, 0.62, 0.72, 0.16))
    skin = dominant(grab(F, 0.06, 0.11, 0.04))
    for v, _, _ in res:
        C, m = v['C'], v['A'] > 0.5; w = m.astype(np.float32)
        lum = np.log(C.mean(2) + 0.05)
        low = blur(lum * w, 0.04 * PPM) / np.maximum(blur(w, 0.04 * PPM), 1e-3)
        hgt = blur(np.clip(lum - low, -0.5, 0.5), 1.2)
        gy, gx = np.gradient(hgt)
        inner = blur(cv2.erode(w, np.ones((7, 7), np.uint8)), 1.5)
        det = np.clip(np.dstack([-gx, gy]) * 3.0, -0.4, 0.4) * inner[..., None]
        G = np.zeros_like(w)
        if top is not None:
            L = cv2.bilateralFilter(v['L'], 5, 12, 3); dt = cdist(L, top)
            T = m & (dt < 18) & (v['t'] < 0.56)
            if bot is not None and cdist(top, bot) > 12: T &= dt <= cdist(L, bot)
            if skin is not None and cdist(top, skin) > 10: T &= dt < cdist(L, skin)
            T &= ~((v['t'] < 0.14) & (np.abs(v['dx']) < 0.11))
            T = cv2.morphologyEx(T.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
            T = cv2.morphologyEx(T, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
            G = blur(cv2.dilate(T, np.ones((5, 5), np.uint8)), 1)
        v['C'] = np.dstack([C, det, G]).astype(np.float32)
        for k in ('t', 'dx', 'L'): del v[k]
