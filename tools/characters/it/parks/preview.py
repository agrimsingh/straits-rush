"""Draws poses of fitted bodies for inspection.

python3 tools/characters/it/parks/preview.py <fit dir> <out.jpg> --who park15,ped16 --poses cross,lie [--yaws 30,90] [--ppm 120]
"""
import argparse, os, pickle
import numpy as np
from PIL import Image
import shared  # noqa: F401
import raster3d as R
import leisure as Lz


def draw(V, N, T, C, yaw, pitch, W, H, ppm, img):
    c, s = np.cos(yaw), np.sin(yaw); cp, sp = np.cos(pitch), np.sin(pitch)
    M = np.array([[c, 0, s], [s * sp, cp, -c * sp], [-s * cp, sp, c * cp]])
    Q = V @ M.T
    P = np.stack([W / 2 + Q[:, 0] * ppm, H - 0.3 * ppm - Q[:, 1] * ppm, Q[:, 2]], 1)
    tid, bc, _ = R.raster(P, T, W, H)
    m = tid >= 0; q = R.interp(np.c_[C, N @ M.T], T, tid, bc)[m]
    L = np.array([0.4, 0.8, 0.45]); L /= np.linalg.norm(L)
    col = img[np.clip(q[:, 1].round().astype(int), 0, img.shape[0] - 1), np.clip(q[:, 0].round().astype(int), 0, img.shape[1] - 1)]
    im = np.full((H, W, 3), 0.25, np.float32); im[m] = col * (0.6 + 0.6 * np.clip(q[:, 3:] @ L, 0, 1))[:, None]
    return im


def colours(f):
    H = sum(i.shape[0] for i in f['imgs']) + 64; W = max(i.shape[1] for i in f['imgs'])
    img = np.zeros((H, W, 3)); C = np.zeros((len(f['ids']), 3)); o = 64
    for i, c in enumerate(f['imgs']):
        img[o:o + c.shape[0], :c.shape[1]] = c / 255; m = f['cid'] == i; C[m, :2] = f['uv'][m] + [0, o]; o += c.shape[0]
    return C, img


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('out'); ap.add_argument('--who'); ap.add_argument('--poses')
    ap.add_argument('--yaws', default='35,100'); ap.add_argument('--ppm', type=float, default=130); ap.add_argument('--cols', type=int, default=6)
    ap.add_argument('--lod', type=int, default=0); ap.add_argument('--tall', type=float, default=2.1)
    a = ap.parse_args(); cells = []
    for who in a.who.split(','):
        f = pickle.load(open(os.path.join(a.dir, who + '.pkl'), 'rb')); b = Lz.Body(f); f = b.f; C, img = colours(f)
        for nm in a.poses.split(','):
            Q, _, _, _, props = b.pose(Lz.spec(nm, np.random.default_rng(3), b))
            N = np.concatenate([R.normals(Q[s0:s1], t) for s0, s1, t in f['shells']])
            V, NN, CC, T = [Q[f['ids']]], [N[f['ids']]], [C], [f['levels'][a.lod]]; n = len(C)
            for j, (pv, pt, col, _) in enumerate(props):
                img[j] = col
                V.append(pv); NN.append(R.normals(pv, pt)); CC.append(np.tile([1, j, 0], (len(pv), 1))); T.append(pt + n); n += len(pv)
            for y in map(float, a.yaws.split(',')):
                cells.append(draw(np.vstack(V), np.vstack(NN), np.vstack(T), np.vstack(CC), np.radians(y), 0.2, int(a.ppm * 1.9), int(a.ppm * a.tall), a.ppm, img))
    cols = min(a.cols, len(cells)); cells += [np.full_like(cells[0], 0.25)] * (-len(cells) % cols)
    Image.fromarray((np.clip(np.vstack([np.hstack(cells[i:i + cols]) for i in range(0, len(cells), cols)]), 0, 1) * 255).astype(np.uint8)).save(a.out, quality=90)
