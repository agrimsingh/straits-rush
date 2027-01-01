"""Download the CC0 Poly Haven scans used by the circuit hardware.
python3 tools/circuit-b/fetch_scans.py OUT_DIR"""
import json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

SCANS = {
    'concrete': 'concrete_floor_02',
    'wall': 'concrete_wall_007',
    'stone': 'concrete_wall_008',
    'precast': 'precast_concrete_wall',
    'worn': 'asphalt_track',
    'asphalt': 'asphalt_04',
    'plaster': 'white_plaster_02',
    'wood': 'wood_planks_grey',
    'ply': 'plywood',
    'timber': 'fine_grained_wood',
    'plate': 'metal_plate',
    'sheet': 'blue_metal_plate',
    'rust': 'rusty_metal_02',
    'rubber': 'rubberized_track',
    'granite': 'granite_tile',
    'brushed': 'brushed_concrete',
}
MAPS = {'diff': 'Diffuse', 'nor': 'nor_gl', 'rough': 'Rough'}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'lookdev-pathtrace'}), timeout=60).read()


def fetch(job):
    key, asset, out = job
    files = json.loads(get(f'https://api.polyhaven.com/files/{asset}'))
    info = json.loads(get(f'https://api.polyhaven.com/info/{asset}'))
    rec = {'asset': asset, 'size': (info.get('dimensions') or [2000])[0] / 1000, 'authors': list(info.get('authors', {})), 'url': f'https://polyhaven.com/a/{asset}', 'license': 'CC0'}
    for k, m in MAPS.items():
        if m not in files:
            continue
        f = os.path.join(out, f'{key}_{k}.jpg')
        if not os.path.exists(f):
            open(f, 'wb').write(get(files[m]['1k']['jpg']['url']))
        rec[k] = f
    return key, rec


if __name__ == '__main__':
    out = os.path.abspath(sys.argv[1])
    os.makedirs(out, exist_ok=True)
    with ThreadPoolExecutor(8) as ex:
        res = dict(ex.map(fetch, [(k, v, out) for k, v in SCANS.items()]))
    json.dump(res, open(os.path.join(out, 'scans.json'), 'w'), indent=1)
    print({k: v['size'] for k, v in res.items()})
