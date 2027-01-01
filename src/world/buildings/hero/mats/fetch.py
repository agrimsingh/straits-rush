"""Cached downloads of CC0 assets from Poly Haven and ambientCG. Standard library only, so Blender can import it."""
import io, json, os, re, threading, time, zipfile
from concurrent.futures import ThreadPoolExecutor
from urllib import request

CACHE = os.environ.get('HERO_MATS_CACHE', '/tmp/hero-mats-cache')
# HERO_MATS_TIER=high builds the richer variant for the high and ultra quality levels in its own work folder.
HIGH = os.environ.get('HERO_MATS_TIER') == 'high'
WORK = os.path.join(CACHE, 'work-high' if HIGH else 'work')
UA = {'User-Agent': 'hero-materials/1.0'}


def fetch(url):
    for k in range(5):
        try:
            return request.urlopen(request.Request(url, headers=UA), timeout=180).read()
        except Exception:
            if k == 4: raise
            time.sleep(2 * (k + 1))


def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f'{path}.{os.getpid()}-{threading.get_ident()}.part'
    with open(tmp, 'wb') as f: f.write(data)
    os.replace(tmp, path)
    return path


def cached(url, path):
    return path if os.path.exists(path) else save(path, fetch(url))


def jget(url, path):
    return json.load(open(cached(url, path)))


def is_acg(i):
    return bool(re.fullmatch(r"[A-Z][A-Za-z]*\d{3}[A-Z]?", i))  # ambientCG ids look like Metal063 or Granite002A


def files(i):
    return jget(f'https://api.polyhaven.com/files/{i}', f'{CACHE}/meta/{i}.files.json')


def info(i):
    """Author, page, licence and real-world size in metres (None when the source gives none)."""
    if is_acg(i):
        a = jget(f'https://ambientcg.com/api/v2/full_json?id={i}&include=dimensionsData,displayData', f'{CACHE}/meta/{i}.json')['foundAssets'][0]
        return dict(id=i, source='ambientCG', url=f'https://ambientcg.com/view?id={i}', author='ambientCG',
                    license='CC0-1.0', method=a.get('creationMethodName') or a.get('creationMethod'),
                    size=(a['dimensionX'] / 100) if a.get('dimensionX') else None)
    a = jget(f'https://api.polyhaven.com/info/{i}', f'{CACHE}/meta/{i}.json')
    d = a.get('dimensions')
    return dict(id=i, source='Poly Haven', url=f'https://polyhaven.com/a/{i}', author=', '.join(a.get('authors', {})),
                license='CC0-1.0', method={0: 'HDR capture', 1: 'scan', 2: 'model'}.get(a.get('type'), ''), size=round(d[0] / 1000, 3) if d else None)


ACG = {'Color': 'diff', 'NormalGL': 'nor', 'Roughness': 'rough', 'AmbientOcclusion': 'ao', 'Displacement': 'disp',
       'Opacity': 'alpha', 'Metalness': 'metal'}
PH = {'Diffuse': 'diff', 'nor_gl': 'nor', 'arm': 'arm', 'Rough': 'rough', 'AO': 'ao', 'Displacement': 'disp', 'Metal': 'metal', 'Mask': 'alpha'}


def texture(i, res='2k', only=None):
    """Returns {map: path}. Maps: diff nor rough ao disp alpha metal arm."""
    d = f'{CACHE}/tex/{i}-{res}' + ('-' + '-'.join(only) if only else '')
    if not os.path.exists(d + '/ok'):
        os.makedirs(d, exist_ok=True)
        want = lambda v: only is None or v in only
        if is_acg(i):
            z = zipfile.ZipFile(io.BytesIO(fetch(f'https://ambientcg.com/get?file={i}_{res.upper()}-JPG.zip')))
            for n in z.namelist():
                k = n.rsplit('_', 1)[-1].split('.')[0]
                if k in ACG and want(ACG[k]): save(f'{d}/{ACG[k]}.jpg', z.read(n))
        else:
            f = files(i)
            for k, v in PH.items():
                if k not in f or not want(v) or (v in ('rough', 'ao') and 'arm' in f and want('arm')): continue
                e = f[k].get(res) or f[k]['1k']
                ext = 'jpg' if 'jpg' in e else 'png'
                cached(e[ext]['url'], f'{d}/{v}.{ext}')
        save(d + '/ok', b'1')
    return {n.split('.')[0]: f'{d}/{n}' for n in os.listdir(d) if '.' in n}


def model(i, res='1k'):
    g = files(i)['gltf'][res]['gltf']
    d = f'{CACHE}/model/{i}'
    for rel, e in g['include'].items(): cached(e['url'], f'{d}/{rel}')
    return cached(g['url'], f'{d}/{i}.gltf')


def hdri(i, res='2k'):
    return cached(files(i)['hdri'][res]['hdr']['url'], f'{CACHE}/hdri/{i}-{res}.hdr')


def pmap(fn, items, n=8):
    with ThreadPoolExecutor(n) as ex: return list(ex.map(fn, items))
