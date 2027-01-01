# Extract coarse far-field blocks outside the detailed coverage from an OSM extract.
# uv run --with osmium --with shapely python farfield.py in.osm.pbf city.json out.json
import json, math, sys
import osmium
from shapely.geometry import Polygon

src, city, out = sys.argv[1:4]
x0, z0, x1, z1 = json.load(open(city))['bounds']


def num(v):
    try:
        return float(str(v).split()[0].rstrip('m'))
    except (ValueError, IndexError):
        return None


rows = []
fp = osmium.FileProcessor(src).with_locations().with_filter(osmium.filter.KeyFilter('building'))
for o in fp:
    if not o.is_way():
        continue
    t = o.tags
    kind = t.get('building', 'yes')
    if kind in ('roof', 'no', 'construction'):
        continue
    try:
        pts = [((n.lon - 103.8530) * 111296.0, -(n.lat - 1.2830) * 110575.0) for n in o.nodes]
    except osmium.InvalidLocationError:
        continue
    cx = sum(p[0] for p in pts) / len(pts)
    cz = sum(p[1] for p in pts) / len(pts)
    if x0 <= cx <= x1 and z0 <= cz <= z1 or len(pts) < 4:
        continue
    poly = Polygon(pts)
    if poly.area < 150:
        continue
    h = num(t.get('height')) or ((num(t.get('building:levels')) or 0) * 3.3)
    if h and h < 8 and poly.area < 1500:
        continue
    if not h:
        if poly.area < 500:
            continue
        h = 30 if t.get('residential') in ('HDB', 'condominium') or kind == 'apartments' else 12
    r = poly.minimum_rotated_rectangle
    c = list(r.exterior.coords)
    ax, az, bx, bz = c[1][0] - c[0][0], c[1][1] - c[0][1], c[2][0] - c[1][0], c[2][1] - c[1][1]
    a, b = math.hypot(ax, az), math.hypot(bx, bz)
    k = max(0.6, math.sqrt(min(1, poly.area / max(a * b, 1))))
    m = r.centroid
    res = 1 if kind in ('residential', 'apartments') or 'HDB' in t.get('residential', '') else 0
    rows.append([round(m.x), round(m.y), round(a * k), round(b * k), round(math.atan2(az, ax), 2), round(h), res])
rows.sort(key=lambda r: -(r[5] * math.sqrt(r[2] * r[3])))
rows = rows[:5000]
json.dump(rows, open(out, 'w'), separators=(',', ':'))
print(len(rows), 'far blocks')
