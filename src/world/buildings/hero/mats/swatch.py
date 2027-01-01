"""Renders a material layer on a gently curved panel under daylight, for setting beside reference photographs.

python3 swatch.py <workDir> <outDir> [name ...]
The panel bows toward the viewer so that gloss and roughness breakup show as they do on a real wall.
"""
import json, os, sys
import cv2
import numpy as np
from PIL import Image
from common import lin, srgb, load


def env(d, rough):
    """Sky above, a band of distant buildings at the horizon and ground below; blurred with roughness."""
    y, x = d[..., 1], d[..., 0]
    w = .08 + rough * .9
    up = np.clip(.5 + y / w, 0, 1)[..., None]
    sky = np.array([.75, .85, 1.0], np.float32) * 1.1
    ground = np.array([.32, .3, .28], np.float32)
    e = ground + (sky - ground) * up
    # a few tall shapes break the horizon
    city = (np.sin(x * 7) * .5 + np.sin(x * 13 + 1) * .3 + .3) * .35
    occ = np.clip(.5 + (city - y) / w, 0, 1) * np.clip(.5 + (y + .2) / w, 0, 1) * (1 - rough * .7)
    return e * (1 - .6 * occ[..., None])


def render(work, k, row, n=640, metres=None):
    base = f'{work}/layers/{k:02}_{row["name"]}'
    metres = metres or row['size']
    reps = metres / row['size']
    t = int(np.clip(n / reps, 64, 2048))
    maps = [lin(load(base + '_a.png', t)), load(base + '_n.png', t) * 2 - 1, load(base + '_o.png', t)]
    c = (np.arange(n, dtype=np.float32) + .5) / n
    u, v = np.meshgrid(c, c)
    mx, my = (u * reps * t) % t, (v * reps * t) % t
    a, nm, o = [cv2.remap(m, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP) for m in maps]
    # bowed panel
    bx, by = (u - .5) * .6, (.5 - v) * .3 + .12
    N = np.dstack([nm[..., 0] + bx, nm[..., 1] + by, nm[..., 2]]); N /= np.linalg.norm(N, axis=-1, keepdims=True)
    V = np.dstack([(.5 - u) * .6, (v - .5) * .6, np.ones_like(u)]); V /= np.linalg.norm(V, axis=-1, keepdims=True)
    L = np.array([-.5, .55, .67], np.float32); L /= np.linalg.norm(L)
    ao, r, metal = o[..., :1], np.clip(o[..., 1:2], .05, 1), row['metal']
    nl = np.clip((N * L).sum(-1, keepdims=True), 0, 1)
    nv = np.clip((N * V).sum(-1, keepdims=True), 1e-3, 1)
    R = 2 * nv * N - V
    f0 = .04 + (a - .04) * metal
    F = f0 + (np.maximum(1 - r, f0) - f0) * (1 - nv) ** 5
    H = L + V; H /= np.linalg.norm(H, axis=-1, keepdims=True)
    al = r * r; nh = np.clip((N * H).sum(-1, keepdims=True), 0, 1)
    D = al * al / (np.pi * (nh * nh * (al * al - 1) + 1) ** 2)
    spec = np.minimum(D * f0 * nl / 4, 3) * .7
    sun = np.array([1.0, .96, .9], np.float32) * 1.15
    diff = a * (1 - metal) * (nl * sun + .38 * ao * np.array([.9, .95, 1.05], np.float32))
    out = diff + F * env(R, r[..., 0]) * ao * (1 - .5 * r * (1 - metal)) + spec
    if row['name'] == 'emissive': out = a * 1.1
    if row['name'] == 'glass-clear': out = env(-V, r[..., 0] * .5) * a * .6 + F * env(R, r[..., 0]) * 3 + spec
    out = np.where(out < .8, out, .8 + .2 * (1 - np.exp(-(out - .8) / .2)))
    return srgb(out)


if __name__ == '__main__':
    work, dst, only = sys.argv[1], sys.argv[2], sys.argv[3:]
    os.makedirs(dst, exist_ok=True)
    for k, row in enumerate(json.load(open(f'{work}/materials.json'))):
        if only and row['name'] not in only: continue
        Image.fromarray((render(work, k, row) * 255).astype(np.uint8)).save(f'{dst}/{row["name"]}.jpg', quality=90)
