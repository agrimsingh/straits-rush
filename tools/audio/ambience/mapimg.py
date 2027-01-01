"""Top-down map of emitters over water, green, roads and courses. Needs Pillow."""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from place import Geo, HERE, ROOT, STORE  # noqa: E402

COL = {'cross': '#ffffff', 'mrt': '#ff3b6b', 'hawker': '#ffb21e', 'traffic': '#b0b0b0', 'bird': '#7dff6a', 'nature': '#c8e04a',
       'crowd': '#ff7a3d', 'water': '#3fd0ff', 'city': '#b48cff'}
X0, Z0, X1, Z1, S = -1700, -1650, 1800, 1000, 0.5


def main(out, geo):
    g = Geo(geo)
    W, H = int((X1 - X0) * S), int((Z1 - Z0) * S)
    im = Image.new('RGB', (W, H), '#0c1b21')
    d = ImageDraw.Draw(im, 'RGBA')
    P = lambda x, z: ((x - X0) * S, (z - Z0) * S)  # noqa: E731
    for w in g.items('green'):
        if w['areaM2'] > 3000:
            d.polygon([P(*p) for p in w['footprint']], fill='#17352a')
    for w in g.items('water'):
        if w.get('surfaceY') is not None:
            d.polygon([P(*p) for p in w['footprint']], fill='#14405c')
            for h in w.get('holes') or []:
                d.polygon([P(*p) for p in h], fill='#0c1b21')
    for e in g.items('roads', 'edges'):
        if e['class'] != 'service':
            big = e['class'] in ('primary', 'trunk', 'motorway', 'secondary')
            d.line([P(*p) for p in e['points']], fill='#5d7076' if big else '#33454b', width=2 if big else 1)
    for c in json.load(open(os.path.join(HERE, 'courses.json'))):
        pts = [P(l[0], l[2]) for l in c['line']]
        d.line(pts + (pts[:1] if c['closed'] else []), fill=(255, 255, 255, 110), width=5)
    m = json.load(open(os.path.join(ROOT, 'src/audio/ambience/map.json')))
    for e in m['emitters']:
        c = COL[e['cue'].split('.')[1]]
        x, y = P(e['x'], e['z'])
        rgb = tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))
        r = min(e['radius'], 120) * S
        if 'every' not in e:
            d.ellipse((x - r, y - r, x + r, y + r), fill=rgb + (40,), outline=rgb + (120,))
        d.ellipse((x - 3, y - 3, x + 3, y + 3), fill=rgb, outline=(0, 0, 0) if 'every' in e else None)
    f = ImageFont.load_default(18)
    d.rectangle((10, H - 30 - 26 * len(COL), 150, H - 10), fill=(12, 27, 33, 220))
    for i, (k, c) in enumerate(COL.items()):
        y = H - 20 - 26 * (len(COL) - i)
        d.ellipse((22, y + 3, 36, y + 17), fill=c)
        d.text((46, y), k, fill='#f3ede1', font=f)
    im.save(out)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else os.path.join(STORE, 'internal/data/processed'))
