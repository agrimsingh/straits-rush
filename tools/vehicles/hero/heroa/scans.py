"""Fetch the CC0 Poly Haven scans the pipeline bakes into its atlases.

    python3 scans.py            # downloads into ~/.cache/heroa/scans/<name>/
"""
import json, os, sys
from urllib import request

CACHE = os.environ.get('HEROA_CACHE', os.path.expanduser('~/.cache/heroa'))
SCANS = os.path.join(CACHE, 'scans')

# role -> (Poly Haven id, metres per tile)
TABLE = {
    'leather': ('fabric_leather_02', 0.5),
    'neoprene': ('scuba_suede', 0.28),
    'fleece': ('polar_fleece', 0.27),
    'jersey': ('cotton_jersey', 0.26),
    'webbing': ('hessian_380', 0.27),
    'rubber': ('rubberized_track', 2.0),
    'paint': ('blue_metal_plate', 2.5),
    'metal': ('metal_plate_02', 2.0),
}
MAPS = {'Diffuse': 'diff', 'Rough': 'rough', 'Displacement': 'disp'}


def get(url):
    with request.urlopen(request.Request(url, headers={'User-Agent': 'heroa-pipeline/1.0'}), timeout=60) as r:
        return r.read()


def fetch():
    for role, (aid, _) in TABLE.items():
        d = os.path.join(SCANS, role)
        os.makedirs(d, exist_ok=True)
        if all(os.path.exists(os.path.join(d, m + '.jpg')) for m in MAPS.values()):
            continue
        files = json.loads(get(f'https://api.polyhaven.com/files/{aid}'))
        for key, name in MAPS.items():
            src = files.get(key) or files.get('Diffuse') or next(iter(files.values()))
            fmt = src['1k'].get('jpg') or src['1k'].get('png')
            open(os.path.join(d, name + '.jpg'), 'wb').write(get(fmt['url']))
        print('fetched', role, aid, file=sys.stderr)


if __name__ == '__main__':
    fetch()
