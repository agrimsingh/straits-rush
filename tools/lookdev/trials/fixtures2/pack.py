"""Trim the first `fixtures` trial's textures (commit 724eb905) to what this stretch uses.
usage: pack.py <fixtures r1 assets dir> <out dir>"""
import json, os, sys
from PIL import Image
src, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)

# Order must match T in src/world/lookdev/trials/fixtures2/light.ts: asphalt, concrete, worn concrete, noise, then three normal maps.
A, B = (Image.open(os.path.join(src, f)).convert('RGB') for f in ('tiles.webp', 'tiles-n.webp'))
T = A.size[0]
layers = [(A, 0), (A, 1), (A, 6), (A, 8), (B, 0), (B, 1), (B, 6)]
tiles = Image.new('RGB', (T, T * len(layers)))
for i, (im, k) in enumerate(layers):
    tiles.paste(im.crop((0, k * T, T, (k + 1) * T)), (0, i * T))
tiles.save(os.path.join(out, 'tiles.webp'), quality=92, method=5)

im = Image.open(os.path.join(src, 'atlas.webp')).convert('RGB')
W, H = im.size
rects = json.load(open(os.path.join(src, 'atlas.json')))['board']
h = H // 2  # boards fill the top half
im.crop((0, 0, W, h)).save(os.path.join(out, 'atlas.webp'), quality=90)
json.dump({'board': [[a, round((b - 0.5) * 2, 5), c, round((d - 0.5) * 2, 5)] for a, b, c, d in rects]}, open(os.path.join(out, 'atlas.json'), 'w'))
