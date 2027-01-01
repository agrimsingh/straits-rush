"""Trims the reviewed chinatown-1200 candidates to what the shipped builders read.
python3 tools/photo/chinatown/prepare.py SRC OUT   (both roots hold chinatown-1200/<layer>/<name>/)
Then: tools/photo/pack/pack.sh chinatown-1200 --from OUT --only --use light=china-light,edge=china-edge,fronts=china-fronts,crowd=china-crowd2"""
import json, os, shutil, sys
import numpy as np
from PIL import Image

SRC, OUT = (os.path.join(p, 'chinatown-1200') for p in sys.argv[1:3])
shutil.rmtree(OUT, ignore_errors=True)

def layer(path):
    a, b = f'{SRC}/{path}', f'{OUT}/{path}'
    os.makedirs(b)
    m = json.load(open(f'{a}/layer.json'))
    for k in ('branch', 'commit', 'track', 's0', 's1', 'hour'): m.pop(k, None)
    return a, b, m

def save(b, m): json.dump(m, open(f'{b}/layer.json', 'w'), separators=(',', ':'))

# Light: one ground row per metre and the probes, RGB half floats in exposed radiance.
a, b, m = layer('light/china-light')
meta = json.load(open(f'{a}/meta.json')); W, R = meta['light']; k = m['extra']['trace']['scale']
L = np.fromfile(f'{a}/light.bin', '<f2').reshape(R, W, 4)[:, :224, :3].astype(np.float32)
L = L.reshape(300, R // 300, 224, 3).mean(1)
P = np.fromfile(f'{a}/probe.bin', '<f2').reshape(-1, 4)[:, :3].astype(np.float32)
(np.concatenate([L.ravel(), P.ravel()]) * k).astype('<f2').tofile(f'{b}/light.bin')
m.pop('surfaces'); m.pop('extra'); save(b, m)

# Edge: name every texture in a surface so the packer compresses it.
a, b, m = layer('edge/china-edge')
X = m['extra']['street']; X.pop('kind'); m['extra'].pop('style')
for f in (X['tex'], X['slabs'], X['soil'], X['faces']): shutil.copy(f'{a}/{f}', b)
for f, metres in (('street.webp', 6), ('slabs.webp', 2.4), ('bed.webp', 2)):
    for s in range(1200, 1500, 30):
        m['surfaces'].append({'kind': 'wall', 'tex': f, 'rect': [0, 0, 1, 1], 's': [s, s + metres], 'side': 'left', 'height': [0, metres]})
save(b, m)

# Fronts: the dusk atlas only, and depth in one byte per texel with 0 for no surface.
a, b, m = layer('fronts/china-fronts')
shutil.copy(f'{a}/fronts.webp', b)
d = np.asarray(Image.open(f'{a}/depth.png').convert('RGB'))
np.where(d[..., 1] > 127, np.maximum(d[..., 0], 1), 0).astype(np.uint8).tofile(f'{b}/depth.bin')
faces = [{k: v for k, v in f.items() if k not in ('far', 'label')} for f in m['extra']['faces']]
m['extra'] = {'depth': 'depth.bin', 'size': Image.open(f'{a}/fronts.webp').size[0], 'faces': faces}
save(b, m)

# Crowd.
a, b, m = layer('crowd/china-crowd2')
m.pop('extra'); m.pop('surfaces')
S = m['instances'][0]
used = sorted({i['clip'] for i in S['items']})
for p in S['protos']:
    p['clips'] = used
    for f in (p['skin'], p['skinFar'], p['tex']): shutil.copy(f'{a}/{f}', b)
for i in S['items']: i.pop('replaces', None)
save(b, m)
