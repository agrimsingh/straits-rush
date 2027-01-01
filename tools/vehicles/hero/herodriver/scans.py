"""Fetch the CC0 scanned materials the baker uses (Poly Haven and ambientCG).
Usage: python3 scans.py <cache dir>"""
import io, json, os, sys, zipfile
from concurrent.futures import ThreadPoolExecutor
from urllib import request

# role -> (source, id, metres per tile)
SCANS = {
    'suit': ('polyhaven', 'bi_stretch', 0.264),
    'stretch': ('polyhaven', 'cotton_jersey', 0.264),
    'webbing': ('polyhaven', 'denim_fabric_05', 0.27),
    'leather': ('polyhaven', 'leather_white', 0.30),
    'creased': ('polyhaven', 'leather_red_02', 0.60),
    'rubber': ('ambientcg', 'Rubber004', 0.25),
    'carbon': ('ambientcg', 'Fabric004', 0.10),
    'scuff': ('ambientcg', 'Smear002', 0.30),
}
PH = {'col': 'Diffuse', 'nor': 'nor_gl', 'rgh': 'Rough', 'hgt': 'Displacement'}
ACG = {'col': '_Color.', 'nor': '_NormalGL.', 'rgh': '_Roughness.', 'hgt': '_Displacement.'}


def get(url):
    with request.urlopen(request.Request(url, headers={'User-Agent': 'straits-rush-tools/1.0'}), timeout=120) as r:
        return r.read()


def fetch(cache, role):
    src, aid, _ = SCANS[role]
    d = os.path.join(cache, aid)
    if os.path.exists(os.path.join(d, 'ok')):
        return
    os.makedirs(d, exist_ok=True)
    if src == 'polyhaven':
        files = json.loads(get(f'https://api.polyhaven.com/files/{aid}'))
        for k, name in PH.items():
            if name in files:
                open(os.path.join(d, k + '.jpg'), 'wb').write(get(files[name]['1k']['jpg']['url']))
    else:
        z = zipfile.ZipFile(io.BytesIO(get(f'https://ambientcg.com/get?file={aid}_1K-JPG.zip')))
        for k, name in ACG.items():
            for n in z.namelist():
                if name in n:
                    open(os.path.join(d, k + '.jpg'), 'wb').write(z.read(n))
    open(os.path.join(d, 'ok'), 'w').close()


def fetch_all(cache):
    with ThreadPoolExecutor(6) as ex:
        list(ex.map(lambda r: fetch(cache, r), SCANS))


if __name__ == '__main__':
    fetch_all(sys.argv[1])
