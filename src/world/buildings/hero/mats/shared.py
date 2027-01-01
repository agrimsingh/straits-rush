"""Reuses layers of the render team's shared scan library (src/render/materials/pbr) inside the hero arrays.

shared.json holds the table rows of the scans in use. Refresh it from that library's table.ts with
  python3 shared.py <path/to/table.ts>
The packed arrays are read from $HERO_SHARED_PBR or public/__cursor/assets/render/pbr.
"""
import glob, json, os, re, shutil, subprocess, sys
import numpy as np
from PIL import Image
import fetch

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, *['..'] * 5))
TABLE = os.path.join(HERE, 'shared.json')
LIB = os.environ.get('HERO_SHARED_PBR') or os.path.join(ROOT, 'public/__cursor/assets/render/pbr')


def table():
    return json.load(open(TABLE))


def available():
    return os.path.exists(os.path.join(LIB, 'data.ktx2'))


def _unpack(name):
    src = os.path.join(LIB, name + '.ktx2')
    d = f'{fetch.CACHE}/shared/{name}-{os.path.getsize(src)}'
    if not os.path.isdir(d):
        tmp = d + '.tmp'; shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
        subprocess.run([os.environ.get('BASISU', 'basisu'), '-unpack', '-no_ktx', '-format_only', '6', '-output_path', tmp, '-file', src],
                       check=True, capture_output=True)
        os.makedirs(d)
        for f in glob.glob(f'{tmp}/*_rgba_*.png'):
            if '_level_' in f and '_level_0_' not in f: continue
            os.replace(f, f'{d}/{int(re.search(r"layer_(\d+)", f).group(1))}.png')
        shutil.rmtree(tmp)
    return d


def _px(path):
    return np.asarray(Image.open(path).convert('RGBA'), np.float32)[::-1] / 255  # stored bottom row first


def prepare():
    for n in ('albedo-hi-0', 'albedo-hi-1', 'data'): _unpack(n)


def has(name):
    """Older builds of the library lack later layers."""
    return available() and os.path.exists(f'{_unpack("data")}/{table()["scans"][name]["layer"] + 1}.png')


def layer(name):
    """Returns (sRGB albedo, normal xy, roughness, height, ao, row)."""
    # the split between the two albedo arrays moves as the library grows
    e = table()['scans'][name]; i, half = e['layer'], len(os.listdir(_unpack('albedo-hi-0')))
    a = _px(f'{_unpack(f"albedo-hi-{i // half}")}/{i % half}.png')[..., :3]
    d = _px(f'{_unpack("data")}/{i}.png')
    h0, k = e['cavity']
    ao = np.clip(1 - k * np.maximum(h0 - d[..., 3], 0), .2, 1)
    return a, d[..., :2] * 2 - 1, d[..., 2], d[..., 3], ao, e


def refresh(path):
    src = open(path).read()
    old = table() if os.path.exists(TABLE) else {'scans': {}}
    out = {'split': int(re.search(r'ALBEDO_SPLIT = (\d+)', src).group(1)), 'scans': {}}
    for m in re.finditer(r"'([\w-]+)': \{ layer: (\d+), metres: ([\d.]+), mode: (\d+),.*?metal: ([\d.]+), macro: ([\d.]+),.*?rough: ([\d.]+), cavity: \[([\d.]+), ([\d.]+)\]", src):
        n, l, me, mode, metal, mac, r, h0, k = m.groups()
        if n in old['scans']:
            out['scans'][n] = dict(layer=int(l), size=float(me), detile={0: 2, 1: 1}.get(int(mode), 0), metal=float(metal), grime=float(mac),
                                   rough=float(r), cavity=[float(h0), float(k)], sources=old['scans'][n]['sources'])
    json.dump(out, open(TABLE, 'w'), indent=1)


if __name__ == '__main__':
    refresh(sys.argv[1])
