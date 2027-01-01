"""Decodes a baked set and draws previews of it.

python3 look.py <set dir> <out.jpg> [--ids a,b] [--lods 0,1,2,3] [--yaws 30] [--ppm 110]
"""
import argparse, json, os, sys, zlib
import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
import sheets  # noqa: F401  (puts the shared cast tools on the path)
import raster3d as R, skin3d as S


def unplane(raw, at, n, cols):
    b = np.frombuffer(raw, np.uint8, n * cols * 2, at).reshape(2, cols, n).astype(np.int64)
    d = b[0] | (b[1] << 8); d = np.where(d >= 32768, d - 65536, d)
    return np.cumsum(d, 1).T


def load(d):
    M = json.load(open(os.path.join(d, 'volume.json')))
    raw = zlib.decompress(open(os.path.join(d, 'volume.bin'), 'rb').read(), -15)
    nv, ni = M['vertices'], M['indices']
    P = unplane(raw, 0, nv, 4) / [500, 500, 500, 100]
    UV = unplane(raw, nv * 8, nv, 2) / 4 - 0.5
    I = (unplane(raw, nv * 12, ni, 1)[:, 0] % 65536).astype(np.int64)
    N = np.frombuffer(raw, np.int8, nv * 4, nv * 12 + ni * 2).reshape(4, nv).T / 31
    img = np.asarray(Image.open(os.path.join(d, 'volume.webp')).convert('RGB'), np.float32) / 255
    return M, P, UV, I, N, img


def draw(V, T, UV, img, yaw, W, H, ppm, shift=(0, 0, 0), ss=2):
    tid, bc, _ = R.raster(R.ortho(V - shift, np.radians(yaw), W * ss, H * ss, ppm * ss, 4 * ss), T, W * ss, H * ss)
    m = tid >= 0; q = R.interp(UV, T, tid, bc)[m]
    im = np.full((H * ss, W * ss, 3), 0.22, np.float32); im[m] = S.samp(img, q[:, 0], q[:, 1])
    return im.reshape(H, ss, W, ss, 3).mean((1, 3))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('out')
    ap.add_argument('--ids'); ap.add_argument('--lods', default='0'); ap.add_argument('--yaws', default='30')
    ap.add_argument('--ppm', type=float, default=110); ap.add_argument('--cols', type=int, default=8); ap.add_argument('--max', type=int, default=64)
    ap.add_argument('--face', action='store_true')
    a = ap.parse_args()
    M, P, UV, I, N, img = load(a.dir)
    who = [p for p in M['people'] if not a.ids or p['id'] in a.ids.split(',')][:a.max]
    cells = []
    for p in who:
        e = M['meshes'][p['m']]; o, n = e['v']; V, U = P[o:o + n, :3], UV[o:o + n]
        for l in map(int, a.lods.split(',')):
            f, c = e.get('lods', [e['i']])[l]; T = I[f:f + c].reshape(-1, 3)
            for y in map(float, a.yaws.split(',')):
                if a.face:
                    h = np.array(e['skeleton']['head']); cells.append(draw(V, T, U, img, y, 160, 160, 480, h - [0, 0.17, 0]))
                else: cells.append(draw(V, T, U, img, y, int(a.ppm * 1.25), int(a.ppm * 2.25), a.ppm))
    cols = min(a.cols, len(cells)); cells += [np.full_like(cells[0], 0.22)] * (-len(cells) % cols)
    out = np.vstack([np.hstack(cells[i:i + cols]) for i in range(0, len(cells), cols)])
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(a.out, quality=90)


if __name__ == '__main__':
    main()
