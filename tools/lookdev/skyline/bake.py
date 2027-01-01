# Bake the generalised map of land, relief, cover and traffic routes beyond the covered city.
# uv run --with osmium --with shapely --with numpy --with pillow --with rasterio --with scipy \
#   python tools/lookdev/skyline/bake.py <data dir> [--preview out.png]
# <data dir> holds raw/osm/sg-central.osm.pbf, raw/terrain/dem-cache.tar and processed/.
import argparse, base64, json, math, os, tarfile, zlib
import numpy as np, osmium, rasterio, shapely.affinity, shapely.wkb
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely.geometry import LineString, Point, box
from shapely.ops import linemerge, unary_union

ap = argparse.ArgumentParser()
ap.add_argument('data'); ap.add_argument('--preview')
ap.add_argument('--out', default='src/world/lookdev/skyline/mapData.ts')
args = ap.parse_args()

X0, Z0, CELL, W, H = -9216, -7168, 64, 288, 224
SUB = 4
S = CELL / SUB
to_x = lambda lon: (lon - 103.853) * 111296.0
to_z = lambda lat: -(lat - 1.283) * 110575.0

tar = tarfile.open(os.path.join(args.data, 'raw/terrain/dem-cache.tar'))
def raster(name):
    m = next(m for m in tar.getmembers() if m.name.startswith(name + '/') and m.name.endswith('.tif'))
    with rasterio.MemoryFile(tar.extractfile(m).read()) as mf, mf.open() as r:
        return r.read(1), r.transform

def sample(name, sub):
    a, t = raster(name)
    step = CELL / sub
    xs = X0 + (np.arange(W * sub) + 0.5) * step; zs = Z0 + (np.arange(H * sub) + 0.5) * step
    c = ((103.853 + xs / 111296.0 - t.c) / t.a).astype(int); r = ((1.283 - zs / 110575.0 - t.f) / t.e).astype(int)
    return a[np.ix_(np.clip(r, 0, a.shape[0] - 1), np.clip(c, 0, a.shape[1] - 1))]

down = lambda a: a.reshape(H, SUB, W, SUB).mean((1, 3))
wc = sample('worldcover', SUB)
land_f = (wc != 80) & (wc != 0)
tree_f = (wc == 10) | (wc == 95) | (wc == 20)
built_f = wc == 50

# ---- processed core data
P = os.path.join(args.data, 'processed')
land_doc = json.load(open(os.path.join(P, 'land.json')))
cov = land_doc['coverage']
cx0, cz0, cx1, cz1 = cov['minX'], cov['minZ'], cov['maxX'], cov['maxZ']
def canvas(sub, ss=1): return Image.new('L', (W * sub * ss, H * sub * ss), 0)
def px(p, sub=SUB, ss=1): k = sub * ss / CELL; return [((x - X0) * k, (z - Z0) * k) for x, z in p]
core = canvas(SUB, 4); d = ImageDraw.Draw(core)
for it in sorted(land_doc['items'], key=lambda i: -i['areaM2']):
    d.polygon(px(it['footprint'], SUB, 4), fill=255)
    for h in it['holes']: d.polygon(px(h, SUB, 4), fill=0)
core = np.asarray(core.resize((W * SUB, H * SUB), Image.BOX)) / 255.0
fx = X0 + (np.arange(W * SUB) + .5) * S; fz = Z0 + (np.arange(H * SUB) + .5) * S
inside_f = ((fx >= cx0) & (fx < cx1))[None, :] & ((fz >= cz0) & (fz < cz1))[:, None]
landf = np.where(inside_f, core, land_f.astype(float))

# ---- OSM
ROADW = {'motorway': 3, 'trunk': 3, 'primary': 2, 'secondary': 1.5, 'tertiary': 0.8}
roads, sea = [], {'anchorage': [], 'fairway': [], 'separation_zone': [], 'dredged_area': []}
foot = np.zeros((H, W)); tall = np.zeros((H, W))
fp = osmium.FileProcessor(os.path.join(args.data, 'raw/osm/sg-central.osm.pbf')).with_locations().with_areas() \
    .with_filter(osmium.filter.KeyFilter('building', 'highway', 'seamark:type'))
wkb = osmium.geom.WKBFactory()
for o in fp:
    t = o.tags
    if o.is_area():
        k = t.get('seamark:type')
        if k in sea:
            try:
                g = shapely.wkb.loads(wkb.create_multipolygon(o), hex=True)
                sea[k].append(shapely.affinity.affine_transform(g, [111296, 0, 0, -110575, -103.853 * 111296, 1.283 * 110575]))
            except Exception: pass
        continue
    if not o.is_way(): continue
    hw, b = t.get('highway'), t.get('building')
    if hw not in ROADW and (not b or b in ('roof', 'no')): continue
    if t.get('tunnel') == 'yes': continue
    try: p = np.array([(to_x(n.lon), to_z(n.lat)) for n in o.nodes])
    except osmium.InvalidLocationError: continue
    if len(p) < 2: continue
    if hw in ROADW: roads.append((hw, p)); continue
    if len(p) < 4: continue
    c = p.mean(0); q = p - c
    area = abs((q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1]).sum() / 2)
    i, j = int((c[0] - X0) // CELL), int((c[1] - Z0) // CELL)
    if 0 <= i < W and 0 <= j < H:
        foot[j, i] += min(area, 12000)
        try: lv = float(t.get('building:levels', '0').split(';')[0])
        except ValueError: lv = 0
        res = b == 'apartments' or 'residential' in t or b in ('hotel', 'office', 'commercial')
        tall[j, i] += min(area, 3000) * (1 if lv >= 8 or (res and lv == 0) else 0)

# ---- relief, in metres above the lowland datum
dem = sample('gedtm30', SUB).astype(float)
tj = json.load(open(os.path.join(P, 'terrain.json')))
ter = np.fromfile(os.path.join(P, tj['file']), '<f4').reshape(tj['height'], tj['width'])
tc = np.clip(((fx - tj['x0']) / tj['spacing']).astype(int), 0, tj['width'] - 1)
tr = np.clip(((fz - tj['z0']) / tj['spacing']).astype(int), 0, tj['height'] - 1)
tcore = down(ter[np.ix_(tr, tc)]) - tj['groundY']
dem = down(np.nan_to_num(dem, nan=0.0))
inside = down(inside_f) > 0.5
land = down(landf)
m = inside & (tcore > 6)
off = float(np.median(tcore[m] - dem[m]))
relief = np.clip(ndimage.gaussian_filter(dem, 0.8) + off, 0, 120)
# ease toward the covered edge so the seam has no step
gx = X0 + (np.arange(W) + .5) * CELL; gz = Z0 + (np.arange(H) + .5) * CELL
GX, GZ = np.meshgrid(gx, gz)
edge = np.hypot(np.maximum(np.maximum(cx0 - GX, GX - cx1), 0), np.maximum(np.maximum(cz0 - GZ, GZ - cz1), 0))
k = np.clip(edge / 500, 0, 1); k = k * k * (3 - 2 * k)
relief = np.where(inside, tcore, tcore * (1 - k) + relief * k) * np.clip(land * 1.5, 0, 1)

tree = np.clip(down(tree_f) / np.maximum(land, .25), 0, 1)
cj = json.load(open(os.path.join(P, 'canopy.json')))['raster']
cb = np.fromfile(os.path.join(P, 'canopy.bin'), np.uint8).reshape(-1, cj['height'], cj['width'])[1] / 255.0
cc = np.clip(((fx - cj['originX']) / 4).astype(int), 0, cj['width'] - 1); cr = np.clip(((fz - cj['originZ']) / 4).astype(int), 0, cj['height'] - 1)
tree = np.where(inside, np.clip(down(cb[np.ix_(cr, cc)]) / np.maximum(land, .25), 0, 1), tree)

osm = np.clip(ndimage.gaussian_filter(foot, 0.8) / (CELL * CELL) / 0.3, 0, 1)
dens = np.clip(ndimage.gaussian_filter(tall, 1.2) / (CELL * CELL) / 0.12, 0, 1)
wcb = np.clip(down(built_f) / np.maximum(land, .25), 0, 1)
# Where mapping is thin, fall back on land cover.
cover_osm = ndimage.gaussian_filter((foot > 0).astype(float), 4)
built = np.clip(0.45 * wcb + 0.35 * osm + 0.35 * dens, 0, 1)
built = np.where(cover_osm < 0.15, wcb * 0.75, built)

ri = canvas(1, 8); d = ImageDraw.Draw(ri)
for hw, p in roads:
    if hw != 'tertiary': d.line(px(p, 1, 8), fill=255, width=int(ROADW[hw] * 1.2))
road = np.clip(np.asarray(ri.resize((W, H), Image.BOX)) / 255.0 * 2.2, 0, 1)

# Land cover stays at 64 m for the coast; everything else is generalised to 128 m.
half = lambda a: a.reshape(H // 2, 2, W // 2, 2).mean((1, 3))
hl = half(land)
norm = lambda a: np.where(hl > 0.02, half(a * land) / np.maximum(hl, 0.02), 0)
def q(a, n): return np.clip(np.round(a * n), 0, n).astype(np.uint8)
planes = [q(land, 3), q(norm(tree), 7), q(norm(built), 7), q(np.clip(half(road) * 1.6, 0, 1), 3), q(norm(relief) / 96, 32)]
raw = b''.join(p.tobytes() for p in planes)
co = zlib.compressobj(9, zlib.DEFLATED, -15); z = co.compress(raw) + co.flush()
print('dem offset', off, 'relief max', relief.max(), 'map bytes', len(z))

# ---- major lit routes as simplified polylines (for scattered street lights)
out_routes = []
outer = box(X0, Z0, X0 + W * CELL, Z0 + H * CELL).difference(box(cx0, cz0, cx1, cz1))
near = box(cx0 - 2600, cz0 - 2600, cx1 + 2600, cz1 + 2600).intersection(outer)
merged = linemerge(unary_union([LineString(p) for hw, p in roads if hw in ('motorway', 'trunk', 'primary')])).intersection(near)
geoms = sorted([g for g in getattr(merged, 'geoms', [merged]) if g.geom_type == 'LineString'], key=lambda g: -g.length)
route_pts = []
taken = []
for g in geoms:
    if g.length < 500: continue
    g = g.simplify(50)
    if any(g.buffer(90).intersection(o).length > g.length * .5 for o in taken): continue
    taken.append(g)
    if sum(o.length for o in taken) > 70000: break
for g in taken:
    out_routes.append([int(round(v / 8) * 8) for xy in g.coords for v in xy])

# ---- anchorages
anch = unary_union(sea['anchorage']) if sea['anchorage'] else None
rng = np.random.default_rng(7)
ships = []
waterdist = ndimage.distance_transform_edt(land < 0.05) * CELL
region = anch if anch is not None and anch.area > 1e6 else box(0, 0, 9000, 7000)
minx, minz, maxx, maxz = region.bounds
for _ in range(20000):
    x, zz = rng.uniform(minx, maxx), rng.uniform(minz, maxz)
    i, j = int((x - X0) // CELL), int((zz - Z0) // CELL)
    if not (0 <= i < W and 0 <= j < H) or waterdist[j, i] < 500: continue
    pt = Point(x, zz)
    if not region.contains(pt): continue
    if x < -1500 or np.hypot(x - 600, zz) > 8000 or np.hypot(x - 600, zz) < 2600: continue
    if cx0 - 200 < x < cx1 + 200 and cz0 - 200 < zz < cz1 + 200: continue
    if any((x - a) ** 2 + (zz - b) ** 2 < 480 ** 2 for a, b in ships): continue
    ships.append((int(x), int(zz)))
    if len(ships) >= 56: break
ships.sort(key=lambda s: math.hypot(s[0] - 600, s[1]))
print('ships', len(ships), ships[:5], ships[-3:])

if args.preview:
    img = np.zeros((H, W, 3))
    img[:] = (20, 50, 90)
    c = np.stack([90 + relief * 1.5, 120 + relief, 70 + relief], -1)
    c = c * (1 - tree[..., None]) + np.array([30, 90, 35]) * (1 + relief[..., None] / 50) * tree[..., None]
    c = c * (1 - built[..., None]) + np.array([190, 180, 170]) * built[..., None]
    c = c * (1 - road[..., None] * .6) + np.array([255, 170, 60]) * road[..., None] * .6
    img = img * (1 - land[..., None]) + c * land[..., None]
    im = Image.fromarray(img.clip(0, 255).astype(np.uint8)).resize((W * 4, H * 4), Image.NEAREST); d = ImageDraw.Draw(im)
    for r in out_routes: d.line(px(list(zip(r[::2], r[1::2])), 4), fill=(255, 255, 0))
    d.rectangle(px([(cx0, cz0), (cx1, cz1)], 4), outline=(255, 0, 0))
    for g in sea['anchorage']:
        for gg in g.geoms: d.line(px(gg.exterior.coords, 4), fill=(100, 200, 255))
    for s in px(ships, 4): d.ellipse([s[0] - 2, s[1] - 2, s[0] + 2, s[1] + 2], fill=(255, 255, 255))
    im.save(args.preview)

js = lambda v: json.dumps(v, separators=(',', ':'))
# routes delta-coded as one flat list: n, x, z, dx, dz...
flat = []
for r in out_routes:
    a = [v // 8 for v in r]; flat += [len(a) // 2, a[0], a[1]] + [a[i] - a[i - 2] for i in range(2, len(a))]
with open(args.out, 'w') as f:
    f.write('// Generated by tools/lookdev/skyline/bake.py. Sources in CREDITS.md.\n')
    f.write(f'export const MAP = {{ x0: {X0}, z0: {Z0}, cell: {CELL}, w: {W}, h: {H}, core: [{int(cx0)}, {int(cz0)}, {int(cx1)}, {int(cz1)}] as const }};\n')
    f.write('/** Deflated planes: land 0..3 at full size, then tree 0..7, built 0..7, road 0..3, relief in 3 m steps at half size. */\n')
    f.write(f"export const MAP_B64 = '{base64.b64encode(z).decode()}';\n")
    f.write('/** Major routes: [count, x, z, dx, dz, ...] in 8 m units. */\n')
    f.write(f'export const ROUTES: number[] = {js(flat)};\n')
    f.write('/** Anchorage berths [x, z, ...], nearest first. */\n')
    f.write(f'export const BERTHS: number[] = {js([v for s in ships for v in s])};\n')
print('routes', len(out_routes), 'out bytes', os.path.getsize(args.out))
