"""Bakes the Marina Centre cluster. python build.py OUT_DIR [--fast] [--work DIR] [key=value ...]"""
import json, os, sys, math
import numpy as np
from bake import Scene, Site, write, noise
import hotel, link, mall

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, *['..'] * 6))


def panorama(W=512, H=256):
    """Generated surroundings for glazing: bright sky over a broken skyline."""
    az = (np.arange(W) + .5) / W; el = (.5 - (np.arange(H) + .5) / H) * math.pi
    A, E = np.meshgrid(az, el)
    t = np.clip(E / 1.2, 0, 1)[..., None]
    sky = np.array([1.5, 1.6, 1.7]) * (1 - t) + np.array([.45, .7, 1.2]) * t
    cl = np.clip(noise((H, W), (6, 24), 3) * 1.5, 0, 1)[..., None] * (E > .05)[..., None]
    sky = sky * (1 - cl * .5) + 1.8 * cl * .5
    r = np.random.default_rng(4); top = np.zeros(W); tone = np.zeros(W); x = 0
    while x < W:
        w = r.integers(6, 22); a = x / W * 2 * math.pi - math.pi
        # taller neighbours to the north and west
        tall = .5 + .5 * math.cos(a + 2.2)
        top[x:x + w] = .03 + r.uniform(0, .35) * tall; tone[x:x + w] = r.uniform(.15, .6); x += w
    city = tone[None, :, None] * np.array([1, 1, 1.05]) * (.8 + .3 * (np.mod(E * 120, 1) < .5))[..., None]
    img = np.where((E < top[None, :])[..., None], city, sky)
    return np.where((E < -.02)[..., None], np.array([.16, .17, .14]), img).astype(np.float32)


def main():
    args = sys.argv[1:]; out = os.path.abspath(args[0]); fast = '--fast' in args
    work = args[args.index('--work') + 1] if '--work' in args else '/tmp/mcb'
    K = {k: v if v.startswith('#') else float(v) for k, v in (a.split('=') for a in args if '=' in a)}
    d = json.load(open(os.path.join(HERE, 'site.json')))
    site = Site(100, -1300, 900, -600)
    for n in d['near']: site.add(n['f'], n['h'])
    for p in d['parts'].values(): site.add(p['f'], p['y1'])
    S = Scene()
    for mod in (hotel, link, mall):
        n0 = len(S.parts); mod.build(S, d['parts'], K)
        print(mod.__name__, [sum(len(p[5]) for p in S.parts[n0:] if p[1] & m) for m in (1, 2, 4)])
    write(S, site, REPO, work, out, 'marinactr-b', ['w742205653', 'w46594821'] + (['w303311927'] if K.get('fullmall') else []),
          tune=K, gains=dict(night=1, day=0, bounce=K.get('bounce', 1.2), sky=K.get('sky', .5), envMax=4, maxSize=2048), fast=fast, env=panorama())


main()
