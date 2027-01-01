"""Decodes a baked set and draws previews of it, posed by frames from poses.ts.

python3 look.py <set dir> <out.jpg> [--ids a,b] [--lod 0] [--yaws 30] [--ppm 160] [--poses poses.json --pose walk,stand]
"""
import argparse, json, os, sys, zlib
import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
import sheets  # noqa: F401
import raster3d as R, skin3d as S


def unplane(raw, at, n, cols):
    b = np.frombuffer(raw, np.uint8, n * cols * 2, at).reshape(2, cols, n).astype(np.int64)
    d = b[0] | (b[1] << 8); d = np.where(d >= 32768, d - 65536, d)
    return np.cumsum(d, 1).T


def load(d):
    M = json.load(open(os.path.join(d, 'pedfit.json')))
    raw = zlib.decompress(open(os.path.join(d, 'pedfit.bin'), 'rb').read(), -15)
    nv, ni = M['vertices'], M['indices']
    P = unplane(raw, 0, nv, 3) / 2000
    UV = unplane(raw, nv * 6, nv, 2) / 4 - 0.5
    I = (unplane(raw, nv * 10, ni, 1)[:, 0] % 65536).astype(np.int64)
    o = nv * 10 + ni * 2
    N = np.frombuffer(raw, np.int8, nv * 4, o).reshape(4, nv).T / 127
    K = np.frombuffer(raw, np.uint8, nv * 3, o + nv * 4).reshape(3, nv).T.astype(float)
    img = np.asarray(Image.open(os.path.join(d, 'pedfit.webp')).convert('RGB'), np.float32) / 255
    return M, P, UV, I, N, K, img


def qrot(q, v):
    t = 2 * np.cross(q[..., :3], v)
    return v + q[..., 3:] * t + np.cross(q[..., :3], t)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def pose(V, N, K, F, shoulder, hem=0.0):
    F = np.array(F); F[5:8, 4] -= shoulder; F[8:11, 4] += shoulder
    ap = lambda b, v=V: qrot(F[b, :4], v) + F[b, 4:7]
    a, b, w = K[:, 0].astype(int), K[:, 1].astype(int), K[:, 2:] / 255
    sk = a == 30; a = np.where(sk, 0, a); b = np.where(sk, 0, b)
    P = ap(a) * (1 - w) + ap(b) * w
    M = qrot(F[a, :4], N) * (1 - w) + qrot(F[b, :4], N) * w
    if hem > 0:
        # Mirrors the skirt motion in shader.ts.
        hem = min(max(hem, 0.3), 0.7); L = 0.92 - hem
        fwd = qrot(F[0, :4], np.array([0, 0, -1.0])) * [1, 0, 1]; fwd /= np.linalg.norm(fwd)
        kn = ss(0.57, 0.41, hem)
        axes = [np.array([-0.09, hem, 0]), np.array([0.09, hem, 0])]
        legs = [ap(t, v) * (1 - kn) + ap(t + 1, v) * kn for t, v in zip((11, 15), axes)]
        lim = 0.5 * L
        dl, dr = [lim * np.tanh((g - ap(0, v)) @ fwd / lim) for g, v in zip(legs, axes)]
        def cloth(Q, u):
            own = dr + (dl - dr) * ss(-0.2, 0.2, -Q[..., 0])
            fr = own + (max(dl, dr) - own) * 0.6; bk = own + (min(dl, dr) - own) * 0.5
            fr = np.where(fr > 0, fr * 0.9, fr * 0.5); bk = np.where(bk < 0, bk * 0.65, bk * 0.45)
            s = (bk + (fr - bk) * ss(-0.16, 0.16, -Q[..., 2])) * u
            return ap(0, Q) + fwd * s[..., None] + np.array([0, 1.0, 0]) * (s * s / L * 0.5)[..., None]
        P[sk] = cloth(V[sk], np.clip((0.92 - V[sk, 1]) / L, 0, 1.1))
        for i in (0, 1):
            m = (a >= 11 + 4 * i) & (a <= 14 + 4 * i)
            P[m] += (cloth(axes[i], np.array(1.0)) - legs[i]) * np.clip((V[m, 1:2] - 0.1) / (hem - 0.1), 0, 1)
    return P, M


def draw(V, N, T, UV, img, yaw, W, H, ppm, ss=2, clay=False):
    V = V * [-1, 1, -1]; N = N * [-1, 1, -1, 1]
    tid, bc, _ = R.raster(R.ortho(V, np.radians(yaw), W * ss, H * ss, ppm * ss, 6 * ss), T, W * ss, H * ss)
    m = tid >= 0; q = R.interp(UV, T, tid, bc)[m]; n = R.interp(N, T, tid, bc)[m]
    c, s = np.cos(np.radians(yaw)), np.sin(np.radians(yaw))
    L = np.array([0.5, 0.7, 0.5]); L /= np.linalg.norm(L)
    nv = np.c_[n[:, 0] * c + n[:, 2] * s, n[:, 1], -n[:, 0] * s + n[:, 2] * c]
    lit = (0.45 + 0.8 * np.clip(nv[:, :3] @ L, 0, 1)) * n[:, 3]
    col = np.full((len(q), 3), 0.5) if clay else S.samp(img, q[:, 0], q[:, 1]) ** 2.2
    im = np.full((H * ss, W * ss, 3), 0.3, np.float32); im[m] = np.clip(col * lit[:, None], 0, 1) ** (1 / 2.2)
    return im.reshape(H, ss, W, ss, 3).mean((1, 3))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('out')
    ap.add_argument('--ids'); ap.add_argument('--lod', type=int, default=0); ap.add_argument('--yaws', default='30')
    ap.add_argument('--ppm', type=float, default=160); ap.add_argument('--cols', type=int, default=10)
    ap.add_argument('--poses'); ap.add_argument('--pose', default='bind'); ap.add_argument('--clay', action='store_true')
    a = ap.parse_args()
    M, P, UV, I, N, K, img = load(a.dir)
    F = json.load(open(a.poses)) if a.poses else {}
    cells = []
    for p in M['people']:
        if a.ids and p['id'] not in a.ids.split(','): continue
        o, n = p['v']; f, c = p['lods'][a.lod]; T = I[f:f + c].reshape(-1, 3); sl = slice(o, o + n)
        for ps in a.pose.split(','):
            V, Nn = P[sl], N[sl]
            if ps != 'bind':
                V, m3 = pose(V, Nn[:, :3], K[sl], F[ps], p['shoulder'], p['hem']); Nn = np.c_[m3, Nn[:, 3]]
            for y in map(float, a.yaws.split(',')):
                cells.append(draw(V, Nn, T, UV[sl], img, y, int(a.ppm * 1.0), int(a.ppm * 1.9), a.ppm, clay=a.clay))
    cols = min(a.cols, len(cells)); cells += [np.full_like(cells[0], 0.3)] * (-len(cells) % cols)
    out = np.vstack([np.hstack(cells[i:i + cols]) for i in range(0, len(cells), cols)])
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(a.out, quality=90)


if __name__ == '__main__':
    main()
