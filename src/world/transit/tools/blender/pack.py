"""Calibrates the bake and writes the runtime assets.

python3 pack.py <workDir> <outDir> [--exposure 1.0]
"""
import argparse
import importlib
import glob
import json
import os
import struct
import subprocess

import numpy as np
from PIL import Image

import parts  # noqa: F401  (registers the current finishes)
from geom import MATS
from runtime import rounded

ap = argparse.ArgumentParser()
ap.add_argument('work')
ap.add_argument('out')
ap.add_argument('--exposure', type=float)
ap.add_argument('--contrast', type=float)
ap.add_argument('--contact', type=float, help='strength of baked contact occlusion')
ap.add_argument('--fill', type=float, help='share of flat fill mixed in')
ap.add_argument('--tune', default='{}', help='JSON overrides of the runtime tune')
A = ap.parse_args()
W, OUT = A.work, A.out
os.makedirs(OUT, exist_ok=True)
L = json.load(open(f'{W}/layout.json'))
H = importlib.import_module(L.get('model', 'hall'))
for k, v in dict(dict(exposure=1.0, contrast=1.0, contact=0.6, fill=0.0), **H.PACK).items():
    if getattr(A, k) is None:
        setattr(A, k, v)
S = json.load(open(f'{W}/scene.json'))
D = np.load(f'{W}/mesh.npz')
lm = np.load(f'{W}/lightmap.npy')
vol = np.load(f'{W}/volume.npy')
P, N, T, MID, UV = D['P'], D['N'], D['T'], D['MID'], D['UV']
size = S['size']
RANGE = 8.0  # irradiance stored at 1.0


def look(uv):
    i = np.clip((uv * size).astype(int), 0, size - 1)
    return lm[i[:, 1], i[:, 0]]


# Cycles' diffuse bake is radiance of a white surface; three.js irradiance is pi times that.
# Match the mean floor light of the procedural station so both halves of the station agree.
names = [m['name'] for m in S['mats']]
S['mats'] = [dict(name=n, **{**MATS[n], **getattr(H, 'FINISH', {}).get(n, {})}) for n in names]  # finishes may be retuned without rebaking
cen = P[T].mean(1)
cuv = UV[T].mean(1)
sel = (MID[T[:, 0]] == names.index('terrazzo')) & (np.abs(cen[:, 1] - H.level(L)) < 0.01)
area = 0.5 * np.linalg.norm(np.cross(P[T[sel, 1]] - P[T[sel, 0]], P[T[sel, 2]] - P[T[sel, 0]]), axis=1)
mean = (look(cuv[sel]) * area[:, None]).sum(0) / area.sum()
target = L['calib']['floor'] * A.exposure
# keep a gentle warm cast
tint = np.array(H.TINT)
gain = target / mean * tint
print('floor mean', mean, 'gain', gain)


def grade(v):
    v = v * gain
    l = v.mean(-1, keepdims=True) + 1e-5
    v = l * tint + (v - l * tint) * 0.6  # restrain coloured bounce
    g = target * (l / target) ** A.contrast
    g = g * (1 - A.fill) + target * A.fill * np.clip(l / (target * 0.25), 0, 1)
    # soft shoulder
    g = np.where(g > 5, 5 + (g - 5) * 0.4, g)
    return v * (g / l)


def enc(v):
    return np.sqrt(np.clip(v / RANGE, 0, 1))


def basisu(out, files, flags):
    r = subprocess.run([os.environ.get('BASISU', 'basisu'), '-ktx2', '-quiet', *flags, '-output_file', out, *files], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(r.stdout[-2000:] + r.stderr)


trim = np.array([m['lit'] for m in S['mats']])
for i in np.where((trim != 1) | np.array([m['gamma'] != 1 for m in S['mats']]))[0]:
    # scale the lightmap islands of one finish, padding included
    uv = UV[T[MID[T[:, 0]] == i]]
    uv = uv[uv[:, 0, 0] >= 0]
    if not len(uv):
        continue
    px = uv * size
    mask = np.zeros((size, size), bool)
    lo, hi = np.floor(px.min(1)).astype(int) - 3, np.ceil(px.max(1)).astype(int) + 3
    for (x0, y0), (x1, y1) in zip(np.maximum(lo, 0), np.minimum(hi, size)):
        mask[y0:y1, x0:x1] = True
    g = S['mats'][i]['gamma']
    if g != 1:
        l = lm[mask].mean(-1, keepdims=True) + 1e-5
        lm[mask] *= np.clip((l / np.median(l)) ** (g - 1), 0.3, 2.5)
    lm[mask] *= trim[i]

occ = np.load(f'{W}/occlusion.npy')
lm = lm * (1 - A.contact * (1 - np.clip(occ / 0.9, 0, 1)))[..., None]
img = (enc(grade(lm)) * 255 + 0.5).astype(np.uint8)
Image.fromarray(img).save(f'{W}/lightmap.png')
basisu(f'{OUT}/lightmap.ktx2', [f'{W}/lightmap.png'], ['-uastc', '-uastc_level', '2', '-uastc_rdo_l', '0.5', '-linear', '-no_alpha'])
RT = H.runtime(L)
if 'surfaces' not in RT:
    basisu(f'{OUT}/surfaces.ktx2', sorted(glob.glob(f'{W}/tex/l*.png')), ['-tex_array', '-mipmap', '-uastc', '-uastc_level', '1', '-uastc_rdo_l', '1.5', '-linear', '-mip_linear', '-no_alpha'])

# ---------------------------------------------------------------- glb
table_c = np.array([[(m['c'] >> 16) & 255, (m['c'] >> 8) & 255, m['c'] & 255] for m in S['mats']], np.uint8)
table_s = np.array([[m['p'], round(m['r'] * 255), round(m['m'] * 255), round(min(1, m['e'] / 8) * 255)] for m in S['mats']], np.uint8)
q8 = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)

mapped = UV[:, 0] >= 0
col = np.hstack([table_c[MID], q8(D['SEED'])[:, None]])
surf = table_s[MID]
# vertex-lit faces sample the room volume, which the trim for lightmapped coves does not apply to
vl = grade(D['VL'] * np.maximum(trim[MID], 1)[:, None]) * D['AO'][:, None]
light = np.hstack([q8(enc(vl)), np.where(mapped, 255, q8(D['AO'] * 0.98))[:, None].astype(np.uint8)])
light[mapped, :3] = 0
uvq = (np.clip(UV, 0, 1) * 65535 + 0.5).astype(np.uint16)


def weld(attrs, tris):
    """Merge identical vertices."""
    rec = np.concatenate([a.view(np.uint8).reshape(len(a), -1) for a in attrs], 1)
    rec = np.ascontiguousarray(rec).view(np.dtype((np.void, rec.shape[1]))).ravel()
    _, first, inv = np.unique(rec, return_index=True, return_inverse=True)
    return [a[first] for a in attrs], inv.ravel()[tris].astype(np.uint32)


blob = bytearray()
J = dict(asset=dict(version='2.0', generator='straits-rush transit blender'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], buffers=[])


def acc(a, ctype, typ, target, norm=False, mm=False):
    while len(blob) % 4:
        blob.append(0)
    b = np.ascontiguousarray(a).tobytes()
    J['bufferViews'].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(b), target=target))
    blob.extend(b)
    d = dict(bufferView=len(J['bufferViews']) - 1, componentType=ctype, count=len(a), type=typ)
    if norm:
        d['normalized'] = True
    if mm:
        d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
    J['accessors'].append(d)
    return len(J['accessors']) - 1


def mesh(name, p, n, uv, c, s, l, t):
    used, inv = np.unique(t, return_inverse=True)
    (p, n, uv, c, s, l), t = weld([p[used], n[used], uv[used], c[used], s[used], l[used]], inv.reshape(-1, 3))
    # order vertices by first use for better compression
    _, first = np.unique(t.ravel(), return_index=True)
    order = np.argsort(first)
    remap = np.empty_like(order)
    remap[order] = np.arange(len(order))
    t = remap[t].astype(np.uint32)
    p, n, uv, c, s, l = (a[order] for a in (p, n, uv, c, s, l))
    at = dict(POSITION=acc(p.astype(np.float32), 5126, 'VEC3', 34962, mm=True), NORMAL=acc(n.astype(np.float32), 5126, 'VEC3', 34962),
              TEXCOORD_0=acc(uv, 5123, 'VEC2', 34962, True), _COL=acc(c, 5121, 'VEC4', 34962, True),
              _SURF=acc(s, 5121, 'VEC4', 34962, True), _LIGHT=acc(l, 5121, 'VEC4', 34962, True))
    J['meshes'].append(dict(name=name, primitives=[dict(attributes=at, indices=acc(t.ravel(), 5125, 'SCALAR', 34963))]))
    J['nodes'].append(dict(name=name, mesh=len(J['meshes']) - 1))
    J['scenes'][0]['nodes'].append(len(J['nodes']) - 1)
    return len(t)


# split along the hall for frustum culling
total = 0
cuts = [-1e9, *H.CUTS, 1e9]
for i in range(len(cuts) - 1):
    total += mesh(f'hall{i}', P, N, uvq, col, surf, light, T[(cen[:, 2] >= cuts[i]) & (cen[:, 2] < cuts[i + 1])])
GP, GN, GT, GM = D['GP'], D['GN'], D['GT'], D['GM']
gc = np.hstack([table_c[GM], np.full((len(GP), 1), 128, np.uint8)])
gl = np.hstack([q8(enc(grade(D['GL']))), np.full((len(GP), 1), 200, np.uint8)])
total += mesh('glass', GP, GN, np.zeros((len(GP), 2), np.uint16), gc, table_s[GM], gl, GT)
J['buffers'].append(dict(byteLength=len(blob)))
js = json.dumps(J).encode()
js += b' ' * (-len(js) % 4)
blob += b'\0' * (-len(blob) % 4)
with open(f'{W}/hall.raw.glb', 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + blob)

# ---------------------------------------------------------------- manifest
VX, VY, VZ = (np.array(S['volume'][k]) for k in 'xyz')


def probe(p):
    i, j, k = (int(np.abs(g - v).argmin()) for g, v in zip((VX, VY, VZ), p))
    return grade(vol[i, j, k, 2])


steps = []
for b in L['parts']:
    if b['kind'] != 'bank' or not H.STEPS:
        continue
    run = (b['y1'] - b['y0']) / 0.6
    ws = [2.6 if k == 's' else 1.7 for k in b['lanes']]
    x = b['x'] - sum(ws) / 2
    for k, w in zip(b['lanes'], ws):
        if k != 's':
            pts = [probe((x + w / 2, b['y0'] + (b['y1'] - b['y0']) * t + 0.8, b['z'] + b['dir'] * run * t)) for t in np.linspace(0, 1, 6)]
            steps.append(dict(x=round(x + w / 2, 3), y=b['y0'], z=round(b['z'], 3), z1=round(b['z'] + b['dir'] * run, 3), light=[round(float(q.mean()), 3) for q in pts]))
        x += w

fixtures = []
for l in S['lights']:
    if l['group'] in H.FIXTURES:
        fixtures.append([round(v, 2) for v in l['p']] + [H.FIXTURES[l['group']]])

RT = rounded(RT)
RT['tune'] = {**RT.get('tune', {}), **json.loads(A.tune)}
man = dict(dict(version=4, model='hall.glb', lightmap='lightmap.ktx2', surfaces='surfaces.ktx2', range=RANGE, triangles=int(total),
           density=round(S['density'], 1), samples=S['samples'], bakeSeconds=round(S['seconds']),
           splits={k: v['hash'] for k, v in L['splits'].items()}, steps=steps, fixtures=fixtures), **RT)
json.dump(man, open(f'{OUT}/hall.json', 'w'), separators=(',', ':'))
print('triangles', total)
