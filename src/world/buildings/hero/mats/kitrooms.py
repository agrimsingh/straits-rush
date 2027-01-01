"""Grades and encodes the kit room library (buildings/rooms/).
HERO_MATS_TIER=high python3 kitrooms.py <tradeRenders> <outDir>
The first 48 layers come from the high-tier renders in $HERO_MATS_CACHE/work-high/raw.
Geometry passes from roomdepth.py in work-high/geo and depth layers from roomslices.py in work-high/slices
add extra layers after the colour layers. Run roomlayers.py afterwards to record their layout."""
import glob, json, os, re, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
import rooms, roomlayers
from common import WORK, resize, save, srgb, mean3
from roomdefs import SHAPES
from encode import BASISU, COMMON, COLOR

HERE = os.path.dirname(os.path.abspath(__file__))
SIZE = {m[0]: tuple(map(float, m[1:])) for m in re.findall(r"\['([a-z-]+)', ([\d.]+), ([\d.]+), ([\d.]+),", open(os.path.join(HERE, '../../rooms/catalog.ts')).read())}
IDS = list(SIZE)
STATS = os.path.join(HERE, 'tradestats.json')
# Layer sizes. 360 divides evenly into the tiles of roomlayers.py.
SIZES = {'rooms': 360, 'rooms-high': 720}
KIND = {'bar': 'cafe', 'bakery': 'cafe', 'drinks-kiosk': 'cafe', 'fast-food': 'kopitiam', 'zichar': 'restaurant', 'indian-eatery': 'restaurant',
        'pub': 'cafe', 'bakery-cafe': 'cafe', 'dessert-cafe': 'cafe', 'korean-grill': 'restaurant', 'noodle-house': 'kopitiam',
        'clan-hall': 'home', 'clinic': 'office', 'bank-branch': 'office', 'studio-office': 'office', 'vacant-unit': 'office'}


def kind_of(name):
    return KIND.get(name, 'lobby' if 'lobby' in name else 'shop')


def read(p, n=512): return np.maximum(resize(rooms.read_hdr(p), n), 0)


def one(job):
    k, name, src, out = job
    own = f'{roomlayers.SLICES}/{name}.hdr'
    img = read(own if os.path.exists(own) else src, 768)
    if k < 48:
        kind, v = list(SHAPES)[k // 4], k % 4
        if kind in rooms.PHOTO: img, grade = rooms.filmic_fit(img, .3, kind, v)
        else: img, grade = rooms.grade(img, .12), lambda o: rooms.grade(o, .12)
    else:
        kind = kind_of(name)
        ref = json.load(open(STATS)) if os.path.exists(STATS) else {}
        base = ref.get(kind, rooms.PHOTO[kind]); own = ref.get(name, base)
        rooms.PHOTO[name] = {q: base[q] * (1 - t) + own[q] * t for q, t in (('contrast', .5), ('sat', .7))}
        img, grade = rooms.filmic_fit(img, .3, name)
    geo, lay = os.path.exists(f'{roomlayers.GEO}/{name}.npy'), None
    if geo:
        M = roomlayers.meta(name)
        img = roomlayers.form(img, name, M['lamps'] if M else (), SIZE[name])
        lay = roomlayers.layers(name, img, grade, read, SIZE[name]) if M else dict(sky=[roomlayers.geo(name)[1]])
    for f, n in SIZES.items(): save(srgb(resize(img, n)), f'{out}/{f}/{k:03}_{name}.png')
    return img.reshape(-1, 3).mean(0).tolist(), lay


def main(src, out):
    work = roomlayers.BUILT
    for f in SIZES:
        os.makedirs(f'{work}/{f}', exist_ok=True)
        for p in glob.glob(f'{work}/{f}/*.png'): os.remove(p)
    raws = [f'{rooms.RAW}/{k}_{v}.hdr' for k in SHAPES for v in range(4)] + [f'{src}/{n}.hdr' for n in IDS[48:]]
    with ProcessPoolExecutor(4) as ex: res = list(ex.map(one, [(k, n, r, work) for k, (n, r) in enumerate(zip(IDS, raws))]))
    avg, lay = [r[0] for r in res], [r[1] for r in res]
    deep, count = all(g is not None for g in lay), 0
    if deep:
        items, skies, table = [], [], {}
        for name, g in zip(IDS, lay):
            e = table[name] = dict(slot=-1, depth=[0, 0], sky=[-1, -1, -1])
            if 'plate' in g: e.update(slot=len(items), depth=g['depth']); items.append(g)
            for i, q in enumerate(g['sky']):
                if q.mean() > .002: e['sky'][i] = len(skies); skies.append(q)
        for f, n in SIZES.items():
            extra = roomlayers.pack(items, skies, n); count = len(extra)
            for i, sheet in enumerate(extra): save(sheet, f'{work}/{f}/{len(IDS) + i:03}_depth.png')
        json.dump(dict(sheets=count, rooms=table), open(f'{work}/layers.json', 'w'))
    os.makedirs(out, exist_ok=True)
    for f in SIZES:
        files = sorted(glob.glob(f'{work}/{f}/*.png'))
        r = subprocess.run([BASISU, *COMMON, *COLOR, '-mip_clamp', '-q', '220', '-output_file', f'{out}/{f}.ktx2', *files], capture_output=True, text=True)
        if r.returncode: sys.exit(r.stdout[-3000:] + r.stderr)
        print(f, len(files), f'{os.path.getsize(f"{out}/{f}.ktx2") / 1e6:.1f} MB', flush=True)
    sets = [dict(name=kind, first=i * 4, count=4, aspect=round(W / H, 3), depth=D, avg=mean3(np.mean(avg[i * 4:i * 4 + 4], 0)[None]), gain=1.0)
            for i, (kind, (W, H, D)) in enumerate(SHAPES.items())]
    man = dict(version=1, file='rooms.ktx2', high='rooms-high.ktx2', ids=IDS, rooms=sets)
    if deep: man['depth'] = dict(first=len(IDS), layout=roomlayers.LAYOUT, layers=count)
    json.dump(man, open(f'{out}/rooms.json', 'w'), indent=1)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
