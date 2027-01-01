"""Decodes a baked set and draws previews of it.

python3 look.py <set dir> <out.jpg> [--poses a,b] [--lod 0] [--yaws 30] [--ppm 110]
"""
import argparse, json, os, sys, zlib
import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
import raster3d as R


def unplane(raw, at, n, cols):
    b = np.frombuffer(raw, np.uint8, n * cols * 2, at).reshape(2, cols, n).astype(np.int64)
    d = b[0] | (b[1] << 8); d = np.where(d >= 32768, d - 65536, d)
    return np.cumsum(d, 1).T


def load(d):
    M = json.load(open(os.path.join(d, 'bodies.json')))
    g = zlib.decompress(open(os.path.join(d, 'bodies.bin'), 'rb').read(), -15)
    t = zlib.decompress(open(os.path.join(d, 'topo.bin'), 'rb').read(), -15)
    UV, I, at = [], [], 0
    for nv, ni in M['blocks']:
        UV.append(unplane(t, at, nv, 2) / 4 - 0.5); at += nv * 4
        I.append(unplane(t, at, ni, 1)[:, 0]); at += ni * 2
    UV, I = np.vstack(UV), np.concatenate(I)
    img = np.asarray(Image.open(os.path.join(d, 'bodies.webp')).convert('RGB'), np.float32) / 255
    out, at = [], 0
    for b in M['bodies']:
        n = b['v'][1]
        V = unplane(g, at, n, 3) / 500; N = np.frombuffer(g, np.int8, n * 4, at + n * 6).reshape(4, n).T / 127
        at += n * 14
        out.append((b, V, N, UV[b['t']:b['t'] + n], [I[f:f + c].reshape(-1, 3) for f, c in b['lods']]))
    return out, img


def draw(V, N, T, UV, img, yaw, W, H, ppm, ss=2):
    tid, bc, _ = R.raster(R.ortho(V, np.radians(yaw), W * ss, H * ss, ppm * ss, 4 * ss), T, W * ss, H * ss)
    m = tid >= 0; q = R.interp(np.c_[UV, N], T, tid, bc)[m]
    c = img[np.clip(q[:, 1].round().astype(int), 0, img.shape[0] - 1), np.clip(q[:, 0].round().astype(int), 0, img.shape[1] - 1)]
    L = np.array([0.4, 0.8, 0.45]); L /= np.linalg.norm(L)
    c = np.where(q[:, 5:] < 0, c, c * (0.55 + 0.6 * np.clip(q[:, 2:5] @ L, 0, 1))[:, None])
    im = np.full((H * ss, W * ss, 3), 0.2, np.float32); im[m] = c
    return im.reshape(H, ss, W, ss, 3).mean((1, 3))


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('out')
    ap.add_argument('--poses'); ap.add_argument('--lod', type=int, default=0); ap.add_argument('--yaws', default='30')
    ap.add_argument('--ppm', type=float, default=110); ap.add_argument('--cols', type=int, default=8); ap.add_argument('--max', type=int, default=32); ap.add_argument('--skip', type=int, default=0)
    a = ap.parse_args()
    B, img = load(a.dir)
    B = [b for b in B if not a.poses or b[0]['pose'] in a.poses.split(',')][a.skip:a.skip + a.max]
    cells = [draw(V, N, L[a.lod], U, img, y, int(a.ppm * 1.3), int(a.ppm * 2.2), a.ppm) for _, V, N, U, L in B for y in map(float, a.yaws.split(','))]
    cols = min(a.cols, len(cells)); cells += [np.full_like(cells[0], 0.2)] * (-len(cells) % cols)
    out = np.vstack([np.hstack(cells[i:i + cols]) for i in range(0, len(cells), cols)])
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(a.out, quality=90)
