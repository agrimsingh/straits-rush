"""Download CC0 leaf scans (ambientCG, Poly Haven) and cut them into an upright source sheet.
Usage: python leaves.py <workdir>"""
import glob, io, json, os, subprocess, sys, zipfile
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

W = sys.argv[1]
SRC = os.path.join(W, 'scans')

# group: [(source, points inside each leaf (1k pixels), quarter turns ccw)]
PICK = {
    'oval': [('022', [(510, 250), (845, 250), (510, 760)], 0), ('island_tree_01', [(257, 200), (597, 200)], 0)],
    'lance': [('018', [(830, 240), (175, 250), (500, 250)], 0), ('island_tree_01', [(82, 220), (100, 820)], 0)],
    'small': [('periwinkle_plant', [(470, 905), (760, 905), (293, 162), (684, 107)], 1)],
    'broad': [('024', [(512, 170), (170, 170), (850, 170), (170, 510)], 0)],
    'old': [('periwinkle_plant', [(528, 192)], 1), ('island_tree_01', [(432, 200)], 0)],
    'flower': [('periwinkle_plant', [(417, 375), (902, 700)], 0)],
}


def get(url):
    return subprocess.run(['curl', '-sSfL', '-A', 'hero-c-baker', url], check=True, capture_output=True).stdout


def source(n):
    d = os.path.join(SRC, n)
    os.makedirs(d, exist_ok=True)
    if n.isdigit():
        if not glob.glob(d + '/*_Color.jpg'):
            zipfile.ZipFile(io.BytesIO(get(f'https://ambientcg.com/get?file=LeafSet{n}_1K-JPG.zip'))).extractall(d)
        return [glob.glob(f'{d}/*_{k}.jpg')[0] for k in ('Color', 'Opacity', 'NormalGL')]
    names = ['diff.jpg', 'alpha.png', 'nor.jpg']
    if not all(os.path.exists(f'{d}/{f}') for f in names):
        f = json.loads(get('https://api.polyhaven.com/files/' + n))
        keys = [('leaves_diff', 'jpg'), ('leaves_alpha', 'png'), ('leaves_nor_gl', 'jpg')] if 'leaves_diff' in f else \
            [('Diffuse', 'jpg'), ('Alpha' if 'Alpha' in f else 'opacity', 'png'), ('nor_gl', 'jpg')]
        for (k, fmt), o in zip(keys, names):
            if k in f: open(f'{d}/{o}', 'wb').write(get(f[k]['1k'][fmt]['url']))
    return [f'{d}/{o}' for o in names]


def dec(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def enc(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


cache = {}
def load(n):
    if n not in cache:
        c, a, nm = source(n)
        C = np.asarray(Image.open(c).convert('RGB'), np.float32) / 255
        A = np.asarray(Image.open(a).convert('L'), np.float32) / 255
        N = np.asarray(Image.open(nm).convert('RGB'), np.float32)[..., :2] / 255 * 2 - 1
        cache[n] = (C, A, N, ndi.label(A > 0.5)[0])
    return cache[n]


def dilate(img, m):
    idx = ndi.distance_transform_edt(~m, return_distances=False, return_indices=True)
    return img[idx[0], idx[1]]


def cut(n, k, turns, group):
    C, A, N, L = load(n)
    win = L[k[1] - 12:k[1] + 13, k[0] - 12:k[0] + 13]
    m = L == np.bincount(win[win > 0]).argmax()
    ys, xs = np.nonzero(m)
    sl = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
    keep = ndi.binary_dilation(m[sl], iterations=2)
    c, a, nm = dec(C[sl]), A[sl] * keep, N[sl].copy()
    c, a, nm = np.rot90(c, turns), np.rot90(a, turns), np.rot90(nm, turns).copy()
    for _ in range(turns): nm = np.stack([-nm[..., 1], nm[..., 0]], -1)
    if group not in ('flower',):
        # Trim the petiole: drop rows narrower than a fifth of the blade.
        wid = (a > 0.5).sum(1)
        rows = np.nonzero(wid > wid.max() * 0.12)[0]
        sl2 = slice(rows[0], rows[-1] + 1)
        c, a, nm = c[sl2], a[sl2], nm[sl2]
        cols = np.nonzero((a > 0.5).any(0))[0]
        c, a, nm = c[:, cols[0]:cols[-1] + 1], a[:, cols[0]:cols[-1] + 1], nm[:, cols[0]:cols[-1] + 1]
    core = ndi.binary_erosion(a > 0.9, iterations=2)
    if core.sum() < 50: core = a > 0.5
    mean = c[core].mean(0)
    # Store detail around 0.25 so the baker can recolour each leaf while keeping the scan's texture.
    if group == 'flower':
        lum = c @ np.array([0.3, 0.5, 0.2], np.float32)
        c = np.repeat((lum / lum[core].mean())[..., None], 3, -1)
    else:
        c = c / mean
        lum = (c @ np.array([0.3, 0.6, 0.1], np.float32))[..., None]
        c = lum + (c - lum) * (0.6 if group == 'bark' else 0.25)
        c = 1 + (c - 1) * 1.2
    c = np.clip(c, 0.3, 2.2) * 0.25
    c = dilate(c, core); nm = dilate(nm, core)
    return c, a, nm


def resize(x, size):
    if x.ndim == 2: return np.asarray(Image.fromarray(x.astype(np.float32), 'F').resize(size, Image.LANCZOS))
    return np.stack([resize(x[..., i], size) for i in range(x.shape[2])], -1)


S, CW, CH, P = 2048, 256, 384, 6
alb = np.zeros((S, S, 4), np.float32); nor = np.zeros((S, S, 3), np.float32); nor[..., :2] = 0.5
meta, i = {}, 0
def put(c, a, nm, group):
    global i
    h, w = a.shape
    x, y = (i % 8) * CW, (i // 8) * CH; i += 1
    k = min((CW - 2 * P) / w, (CH - 2 * P) / h)
    tw, th = int(w * k), int(h * k)
    ox, oy = x + (CW - tw) // 2, y + (CH - th) // 2
    cc, aa, nn = resize(c, (tw, th)), np.clip(resize(a, (tw, th)), 0, 1), resize(nm, (tw, th))
    alb[y:y + CH, x:x + CW, :3] = enc(cc.reshape(-1, 3).mean(0))
    alb[oy:oy + th, ox:ox + tw, :3] = enc(cc); alb[oy:oy + th, ox:ox + tw, 3] = aa
    nor[oy:oy + th, ox:ox + tw, :2] = nn * 0.5 + 0.5
    meta.setdefault(group, []).append({'uv': [ox / S, 1 - (oy + th) / S, (ox + tw) / S, 1 - oy / S], 'aspect': w / h})

for g, lst in PICK.items():
    for n, ks, t in lst:
        for k in ks: put(*cut(n, k, t, g), g)
c, a, nm = source('bark_brown_02')
C = dec(np.asarray(Image.open(c).convert('RGB'), np.float32)[200:900, 300:560] / 255)
N = np.asarray(Image.open(nm).convert('RGB'), np.float32)[200:900, 300:560, :2] / 255 * 2 - 1
C = np.repeat((C @ np.array([0.3, 0.6, 0.1], np.float32))[..., None], 3, -1)
put(np.clip(C / C.mean(), 0.4, 2.2) * 0.25, np.ones(C.shape[:2], np.float32), N, 'bark')
q = lambda x: Image.fromarray(np.clip(np.round(x * 255), 0, 255).astype(np.uint8))
q(alb).save(f'{W}/sheet.png'); q(nor).save(f'{W}/sheetn.png')
json.dump(meta, open(f'{W}/sheet.json', 'w'))
prev = alb[..., :3] * alb[..., 3:] + 0.3 * (1 - alb[..., 3:])
q(prev).resize((1024, 1024)).save(f'{W}/sheet.jpg')
