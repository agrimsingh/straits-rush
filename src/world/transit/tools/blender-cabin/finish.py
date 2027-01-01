"""Clean up the Cycles bake and write the runtime inputs: lightmap, probe atlas and mesh arrays.

python finish.py BAKE_DIR
"""
import json, math, os, pickle, sys
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import stock
from materials import MATS, NAMES, ART, linear
from pack import PAD

D = sys.argv[1]
raw = np.load(os.path.join(D, 'bake.npz'))
meta = pickle.load(open(os.path.join(D, 'mesh.pkl'), 'rb'))
flat = meta['flat']
ST, model = stock.load(meta.get('stock', 'c951'))
L = raw['light'][..., :3].astype(np.float32)
valid = raw['light'][..., 3] > 0.5
AO = raw['ao'].astype(np.float32)
S = L.shape[0]

LMAX = 6.0      # irradiance range of the lightmap
TARGET = ST.target   # median irradiance over the cabin, in three.js units
lum = lambda c: c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722
lit = valid & (lum(L) > 1e-3)
scale = TARGET / np.median(lum(L[lit]))
print('scale', scale)


def shape(c):
    """Scale into runtime units and soften the hottest spots beside the lamps."""
    c = c * scale
    l = np.maximum(lum(c), 1e-5)[..., None]
    k = 2.6
    x = np.maximum(l - k, 0)
    o = np.minimum(l, k) + x / (1 + x / 2.5)
    return c * (o / l)


def denoise(img, w):
    """Edge-aware smoothing inside one chart."""
    out = img.copy()
    l0 = lum(img)
    for step in (1, 2, 4):
        acc = out * w[..., None]; ws = w.copy()
        l = lum(out)
        H, W = l.shape
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            oy, ox = dy * step, dx * step
            if abs(oy) >= H or abs(ox) >= W: continue
            ys, yd = (slice(oy, H), slice(0, H - oy)) if oy >= 0 else (slice(0, H + oy), slice(-oy, H))
            xs, xd = (slice(ox, W), slice(0, W - ox)) if ox >= 0 else (slice(0, W + ox), slice(-ox, W))
            diff = np.abs(l[ys, xs] - l[yd, xd]) / (0.25 * (l[ys, xs] + l[yd, xd]) * 0.5 + 0.08)
            k = w[ys, xs] * np.exp(-diff * diff) * (0.7 if dy and dx else 1.0)
            acc[yd, xd] += out[ys, xs] * k[..., None]; ws[yd, xd] += k
        out = np.where(w[..., None] > 0, acc / np.maximum(ws, 1e-6)[..., None], out)
    return out


def fill(img, w):
    if w.all() or not w.any(): return img
    idx = ndimage.distance_transform_edt(~w, return_distances=False, return_indices=True)
    return img[idx[0], idx[1]]


out = np.zeros((S, S, 4), np.float32)
Ls = shape(L)
for x, y, w, h, _ in meta['rects']:
    sl = (slice(y, y + h), slice(x, x + w))
    v = valid[sl]
    c = Ls[sl]
    # texels buried inside other geometry come out black; fill them from their neighbours
    good = v & (lum(c) > 0.02)
    if ST.mend and min(w, h) > 6:
        inner = ndimage.binary_erosion(v, iterations=1, border_value=0)
        if inner.any(): good &= inner
    if not good.any(): good = v
    c = denoise(c, good.astype(np.float32))
    a = ndimage.uniform_filter(np.where(good, AO[sl], 0), 3) / np.maximum(ndimage.uniform_filter(good.astype(np.float32), 3), 1e-3)
    rgba = fill(np.dstack([c, np.clip(a, 0, 1)]), good)
    if not good.any(): rgba[...] = (TARGET * 0.5, TARGET * 0.5, TARGET * 0.5, 0.5)
    out[y - PAD:y + h + PAD, x - PAD:x + w + PAD] = np.pad(rgba, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')

enc = lambda c: np.sqrt(np.clip(c / LMAX, 0, 1))
img8 = np.dstack([enc(out[..., :3]), out[..., 3]])
# row 0 of the file is v = 0
Image.fromarray((img8 * 255 + 0.5).astype(np.uint8), 'RGBA').save(os.path.join(D, 'light.png'))

# ---------------------------------------------------------------- per-vertex light
# A cloud of lit surface samples, in the frame each module was baked in.
def where(k):
    x, z, turn = ST.at(k)
    return (np.array([-1, 1, -1.]) if turn else np.ones(3)), np.array([x, 0, z], float)


rng = np.random.default_rng(1)
cp, cn, cl = [], [], []
for k, F in flat.items():
    s, o = where(k)
    t = F['tri']; t = t[(F['info'][t[:, 0], 3] == 0) & F['cast'][t[:, 0]]]
    if not len(t): continue
    P = F['pos'][t]
    area = 0.5 * np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
    n = np.maximum(1, np.round(area / 0.01)).astype(int)
    ti = np.repeat(np.arange(len(t)), n)
    r = rng.random((len(ti), 2)); r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]
    bc = np.c_[1 - r.sum(1), r]
    tt = t[ti]
    pos = (F['pos'][tt] * bc[..., None]).sum(1); uv = (F['lm'][tt] * bc[..., None]).sum(1)
    nr = F['nrm'][tt[:, 0]]
    px = np.clip((uv * S).astype(int), 0, S - 1)
    cp.append(pos * s + o); cn.append(nr * s); cl.append(out[px[:, 1], px[:, 0], :3])
cp, cn, cl = map(np.concatenate, (cp, cn, cl))
tree = cKDTree(cp)


def lookup(P, N, reach=0.5):
    d, i = tree.query(P, k=48, distance_upper_bound=3.0)
    ok = np.isfinite(d); i = np.where(ok, i, 0); d = np.where(ok, d, 9)
    facing = np.clip((cn[i] * N[:, None]).sum(-1), 0, 1)
    w = ok * (0.05 + facing ** 2) / (d + reach * 0.1) ** 2
    return (cl[i] * w[..., None]).sum(1) / np.maximum(w.sum(1), 1e-9)[:, None]


for k, F in flat.items():
    s, o = where(k)
    vert = F['info'][:, 3] > 0
    vl = np.zeros((len(vert), 3), np.float32)
    if vert.any():
        P, N = F['pos'][vert] * s + o, F['nrm'][vert] * s
        est = lookup(P, N)
        if 'vl' in F:
            b = shape(F['vl'][vert])
            # smooth over neighbours and repair vertices that sat inside other geometry
            tr = cKDTree(P); d, i = tr.query(P, k=min(12, len(P)))
            w = np.exp(-(d / 0.08) ** 2) * (lum(b[i]) > 0.05) * (0.2 + np.clip((N[i] * N[:, None]).sum(-1), 0, 1))
            sm = (b[i] * w[..., None]).sum(1) / np.maximum(w.sum(1), 1e-9)[:, None]
            bad = (lum(sm) < 0.25 * lum(est)) | ~F['cast'][vert]
            vl[vert] = np.where(bad[:, None], est * 0.8 + 0 * sm, sm)
            vl[vert] = np.where(F['cast'][vert][:, None], vl[vert], est)
        else:
            vl[vert] = est
    F['lit'] = (enc(vl) * 255 + 0.5).astype(np.uint8)

# ---------------------------------------------------------------- probes
# Octahedral tiles. Each probe has LEVELS prefiltered levels laid out in one atlas.
TILE, LEVELS = 512, 5
PMAX = 48.0


def oct_dirs(n, border):
    c = (np.arange(n) + 0.5 - border) / (n - 2 * border) * 2 - 1
    u, v = np.meshgrid(c, c)
    # fold the border back across the edges
    for _ in range(2):
        m = np.abs(u) > 1; u2 = np.where(m, np.sign(u) * 2 - u, u); v2 = np.where(m, -v, v); u, v = u2, v2
        m = np.abs(v) > 1; v2 = np.where(m, np.sign(v) * 2 - v, v); u2 = np.where(m, -u, u); u, v = u2, v2
    y = 1 - np.abs(u) - np.abs(v)
    x, z = u.copy(), v.copy()
    lo = y < 0
    x[lo] = (1 - np.abs(v[lo])) * np.sign(u[lo]); z[lo] = (1 - np.abs(u[lo])) * np.sign(v[lo])
    d = np.stack([x, y, z], -1)
    return d / np.linalg.norm(d, axis=-1, keepdims=True)


def equirect(img, d):
    """Blender panorama looking down -Z: centre is -Z, right is +X, row 0 is the bottom."""
    h, w = img.shape[:2]
    lon = np.arctan2(d[..., 0], -d[..., 2]); lat = np.arcsin(np.clip(d[..., 1], -1, 1))
    fx = (lon / (2 * math.pi) + 0.5) * w - 0.5; fy = (lat / math.pi + 0.5) * h - 0.5
    return np.stack([ndimage.map_coordinates(img[..., c], [fy, fx], order=1, mode='grid-wrap') for c in range(img.shape[-1])], -1)


# radiance in runtime units: Cycles' diffuse value * scale is irradiance, so radiance = value * scale / pi
probes = raw['probes'][..., :3] * (scale / math.pi)
# The diffusers were rendered dimmer than the area lights that lit the bake; restore some of that energy.
pl = lum(probes)[..., None]
probes = probes * (1 + 2.0 * np.clip((pl - 1.0) / 0.8, 0, 1))
masks = raw['masks'][..., :2]
BORDER = 4
# atlas: per probe a 512 tile, then 256, 128, 64, 32 beside it
AW, AH = 1024, 2048
atlas = np.zeros((AH, AW, 4), np.float32)
tiles = []


def prefilter(src, rough):
    """Blur an equirectangular image roughly as a GGX lobe of this roughness."""
    h, w = src.shape[:2]
    sig = rough * rough * 1.1 / math.pi * h
    if sig < 0.5: return src
    f = max(1, int(sig / 4))
    small = src[:h // f * f, :w // f * f].reshape(h // f, f, w // f, f, -1).mean((1, 3))
    res = np.empty_like(small)
    hh = small.shape[0]
    vert = ndimage.gaussian_filter1d(small, sig / f, axis=0, mode='nearest')
    for r0 in range(0, hh, max(1, hh // 16)):
        r1 = min(hh, r0 + max(1, hh // 16))
        lat = ((r0 + r1) / 2 / hh - 0.5) * math.pi
        res[r0:r1] = ndimage.gaussian_filter1d(vert[r0:r1], min(sig / f / max(math.cos(lat), 0.15), w / f / 4), axis=1, mode='wrap')
    return res


ROUGH = [0.0, 0.12, 0.25, 0.4, 0.65]
for i in range(len(probes)):
    c = probes[i]
    l = np.minimum(lum(c), PMAX)
    ch = (c[..., 0] - c[..., 2]) / np.maximum(c[..., 0] + c[..., 2], 1e-4)
    src = np.dstack([l, ch * l, masks[i]]).astype(np.float32)
    y0 = i * TILE
    spots = [(0, y0, 512), (512, y0, 256), (768, y0, 128), (896, y0, 64), (960, y0, 32)]
    for (x, y, n), r in zip(spots, ROUGH):
        atlas[y:y + n, x:x + n] = equirect(prefilter(src, r), oct_dirs(n, BORDER))
    tiles.append(spots)
l = atlas[..., 0]
ch = atlas[..., 1] / np.maximum(l, 1e-4)
# log-like encoding keeps both dim walls and lamps
penc = np.log2(1 + l * 16) / math.log2(1 + PMAX * 16)
p8 = np.dstack([penc, ch * 0.5 + 0.5, atlas[..., 2], atlas[..., 3]])
Image.fromarray((np.clip(p8, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(os.path.join(D, 'probes.png'))
prev = np.clip(probes[0][::-1] / 1.0, 0, 1) ** (1 / 2.2)
Image.fromarray((prev * 255).astype(np.uint8)).save(os.path.join(D, 'probe_preview.jpg'))

# ---------------------------------------------------------------- mesh
os.makedirs(os.path.join(D, 'mesh'), exist_ok=True)
meshes = []


def emit(name, attrs, tri):
    ent = {'name': name, 'attrs': {}}
    for sem, (a, norm_) in attrs.items():
        fn = f'{name}{sem}.bin'; a.tofile(os.path.join(D, 'mesh', fn))
        ent['attrs'][sem] = {'file': fn, 'dtype': str(a.dtype), 'n': a.shape[1], 'norm': norm_}
    tri.astype(np.uint32).tofile(os.path.join(D, 'mesh', f'{name}.idx')); ent['idx'] = f'{name}.idx'
    meshes.append(ent)


def body(name, F, tri):
    used, inv = (np.unique(tri, return_inverse=True) if tri is not F['tri'] else (slice(None), tri))
    emit(name, {
        'POSITION': (F['pos'][used].astype(np.float32), False), 'NORMAL': (F['nrm'][used].astype(np.float32), False),
        'TEXCOORD_0': (np.round(F['lm'][used] * 65535).astype(np.uint16), True), 'TEXCOORD_1': (F['uv'][used].astype(np.float32), False),
        '_INFO': (F['info'][used], False), '_LIGHT': (np.c_[F['lit'][used], np.full(len(F['lit'][used]), 255, np.uint8)], True),
    }, inv.reshape(-1, 3))


for k, F in flat.items():
    body(k, F, F['tri'])
    if 'far' in F:
        body(k + '_far', F, F['far'])
        print(k, len(F['tri']), '->', len(F['far']), 'triangles')


def glass(name, quads):
    P, N, T = [], [], []
    for q, kind in quads:
        q = np.array(q, float); n = np.cross(q[1] - q[0], q[2] - q[0]); n /= np.linalg.norm(n)
        b = len(P); P += list(q); N += [n] * len(q); T += [(b, b + i, b + i + 1) for i in range(1, len(q) - 1)]
    emit(name, {'POSITION': (np.array(P, np.float32), False), 'NORMAL': (np.array(N, np.float32), False),
                '_INFO': (np.array([[kind, 0, 0, 0] for q, kind in quads for _ in q], np.uint8), False)}, np.array(T))


for name, panes in ST.glass(model, meta['glass']).items():
    glass(name, panes)

extras = {
    'version': 1, 'lmax': LMAX, 'pmax': PMAX, 'atlas': [AW, AH], 'border': BORDER, 'rough': ROUGH,
    'probes': meta['probes'], 'tiles': tiles, 'art': ART,
    'mats': [[*linear(c), r, mt, kind, e, ST.tinted.get(n, 0)] for n, (c, r, mt, kind, e) in MATS.items()],
    'names': NAMES,
}
if ST.id != 'c951': extras['stock'] = ST.id
if ST.spec: extras['spec'] = ST.spec(model)
json.dump({'meshes': meshes, 'extras': extras}, open(os.path.join(D, 'mesh', 'index.json'), 'w'))
print('finished')
