"""Packs baked tiles into the shared hero atlas layout plus a sculpt manifest.

usage: python pack.py <tilesDir> <outDir> [size=2048]
<tilesDir>/tiles.json maps tile name -> options (size, depth, map, repeat, mode, rough, glowMask, normal, ao).
Each <name>.npz holds top-down float arrays: color (h,w,3 linear; 0.5 = unchanged for tinted tiles),
alpha (roughness, or glow mask), normal (h,w,2 in -1..1, +y up), ao, height.
Writes sculpt_albedo.png, sculpt_normal.png, sculpt_orm.png (R occlusion, G roughness or mask, B height) and sculpt.json.
"""
import json, os, sys
import numpy as np
from PIL import Image

PAD = 12


def save_tile(d, name, color, alpha, normal, ao, height):
    os.makedirs(d, exist_ok=True)
    h, w = ao.shape
    full = lambda a: np.broadcast_to(np.asarray(a, np.float32), (h, w)).astype(np.float16)
    color = np.broadcast_to(np.asarray(color, np.float32), (h, w, 3)).astype(np.float16)
    np.savez_compressed(f'{d}/{name}.npz', color=color, alpha=full(alpha), normal=normal.astype(np.float16), ao=full(ao), height=full(height))


def layout(sizes, N):
    """Skyline packing, largest first."""
    sky = np.zeros(N, int); out = {}
    for name, (w, h) in sorted(sizes.items(), key=lambda t: (-max(t[1]), t[0])):
        W, H = w + 2 * PAD, h + 2 * PAD; best = None
        for x in range(0, N - W + 1, 4):
            y = sky[x:x + W].max()
            if y + H <= N and (best is None or y < best[1]): best = (x, y)
        if best is None: return None
        x, y = best; sky[x:x + W] = y + H; out[name] = (x + PAD, y + PAD)
    return out


def rs(a, w, h):
    if a.ndim == 3: return np.dstack([rs(a[..., i], w, h) for i in range(a.shape[2])])
    return np.asarray(Image.fromarray(a).resize((w, h), Image.LANCZOS))


def srgb(c):
    c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def main(src, dst, N=2048):
    meta = json.load(open(f'{src}/tiles.json'))
    data = {k: {a: b.astype(np.float32) for a, b in np.load(f'{src}/{k}.npz').items()} for k in meta}
    k = 1.
    while True:
        sz = {n: (int(t['ao'].shape[1] * k), int(t['ao'].shape[0] * k)) for n, t in data.items()}
        pos = layout(sz, N)
        if pos: break
        k -= .03
    A = np.full((N, N, 3), .9, np.float32); Nm = np.zeros((N, N, 3), np.float32); Nm[...] = (.5, .5, 1); O = np.zeros((N, N, 3), np.float32); O[...] = (1, .8, 1)
    for n, t in data.items():
        w, h = sz[n]; x, y = pos[n]; o = meta[n]
        if k < 1: t = {a: rs(b, w, h) for a, b in t.items()}
        # tinted tiles are stored near white; the surface tint multiplies them
        col = t['color'] if o.get('mode') == 'color' else t['color'] * 1.9
        nz = np.sqrt(np.clip(1 - (t['normal'] ** 2).sum(2), 0, 1))
        mode = 'wrap' if o.get('map') == 'world' or o.get('repeat') else 'edge'
        for arr, img in ((A, col), (Nm, np.dstack([t['normal'] * .5 + .5, nz * .5 + .5])), (O, np.dstack([t['ao'], t['alpha'], t['height']]))):
            arr[y - PAD:y + h + PAD, x - PAD:x + w + PAD] = np.pad(img, ((PAD, PAD), (PAD, PAD), (0, 0)), mode=mode)
        o['rect'] = [round(v, 6) for v in (x / N, 1 - (y + h) / N, (x + w) / N, 1 - y / N)]
        if o.get('glowMask') and 'rough' not in o: o['rough'] = .6
    os.makedirs(dst, exist_ok=True)
    for n, a in (('albedo', srgb(A)), ('normal', Nm), ('orm', O)):
        Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8), 'RGB').save(f'{dst}/sculpt_{n}.png')
    json.dump(dict(albedo='sculpt_albedo.png', normal='sculpt_normal.png', orm='sculpt_orm.png', tiles=meta), open(f'{dst}/sculpt.json', 'w'), indent=1)
    print(f'sculpt atlas: {len(meta)} tiles in {N}px at {k:.2f} scale')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], *(int(a) for a in sys.argv[3:4]))
