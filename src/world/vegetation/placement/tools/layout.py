#!/usr/bin/env python3
"""Hand-authored layouts (layouts/*.json) that replace the generated planting inside a zone.

Every plant stands exactly where it was authored: nothing is snapped, thinned or reshaped.
Run directly to apply layouts over an existing plants.bin:
  layout.py --base plants.bin --ground ground.bin --out plants.bin [--flat plants.json]
"""
import argparse
import glob
import json
import math
import os

import numpy as np
import shapely
from shapely.geometry import Polygon

from common import DEFAULT_Y, FLAG_ABSOLUTE_Y, FLAG_HERO, FLAG_MEDIAN, HOME, TILE, heading_along, heading_facing, inside, load_catalog, stable_hash, stable_unit
from encode import decode_ground, decode_plants, encode_plants
from planting import SRC_BED, SRC_CORRIDOR, SRC_SHRUB

LAYOUTS = os.path.join(HOME, 'layouts')
SCALE = (0.4, 1.9)
SPREAD = (0.6, 1.6)


def load_layouts(d=LAYOUTS):
    return [json.load(open(f)) for f in sorted(glob.glob(os.path.join(d, '*.json')))] if d else []


def sized(s, h, w):
    sc = min(max(h / s.height, SCALE[0]), SCALE[1])
    return sc, min(max(w / (s.crown * sc), SPREAD[0]), SPREAD[1])


def _plant(s, key, x, z, heading, sc, sp, variant, e):
    flags = FLAG_HERO | (FLAG_MEDIAN if e.get('median') else 0) | (FLAG_ABSOLUTE_Y if 'y' in e else 0)
    return dict(id=key, species=s.id, x=float(x), y=e.get('y'), z=float(z), heading=float(heading) % (2 * math.pi),
                scale=round(sc, 2), spread=round(sp * 128) / 128, variant=int(variant) % s.variants,
                seed=stable_hash('layout', key) % 64, flags=flags, rank=0)


VARY = {'hedge': dict(height=0.07, shift=0.06, turn=0.025), 'bed': dict(height=0.12, shift=0.15, turn=0.06), 'shrub': dict(height=0.2, width=0.15, shift=0.3, jitter=0.3)}


def run(e, s):
    """Segments (or shrubs) along a polyline, fronts facing left of travel. Each differs a little from the next;
    `vary` scales that difference (0 keeps the run even)."""
    P = np.asarray(e['line'], float)
    seg = np.diff(P, axis=0); L = np.hypot(seg[:, 0], seg[:, 1]); cum = np.concatenate([[0], np.cumsum(L)])
    total = cum[-1]
    sc, sp = sized(s, e.get('height', s.height), e.get('depth', s.crown * e.get('height', s.height) / s.height))
    reach = (s.length or s.crown) * sc * sp
    step = e.get('spacing', reach * (0.92 if s.length else 0.8))
    n = max(1, round(total / step))
    if s.length and 'spacing' not in e:  # close the run without gaps or overhang
        sp = min(max(sp * total / n / step, SPREAD[0]), SPREAD[1])
    vs = e.get('variants', list(range(s.variants)))
    amt = e.get('vary', 1.0)
    V = {k: v * amt for k, v in VARY['hedge' if 'hedge' in s.id else 'bed' if s.length else 'shrub'].items()}
    top = 1.3 if s.id == 'hero-bed' else SCALE[1]
    phase = stable_unit('lp', e['id']) * 2 * math.pi
    last = None
    for i in range(n):
        key = f"{e['id']}.{i}"
        r = lambda w: 2 * stable_unit(w, key) - 1
        t = (i + 0.5 + V.get('jitter', 0) * r('lj')) * total / n
        k = min(max(int(np.searchsorted(cum, t, 'right')) - 1, 0), len(L) - 1)
        d = seg[k] / L[k]; x, z = P[k] + d * (t - cum[k]) + np.array([-d[1], d[0]]) * V['shift'] * r('lo')
        if s.length:
            h = heading_along(d[0], d[1]) + V['turn'] * r('lt')
            c = min(max(sc * (1 + V['height'] * (.5 * math.sin(t / 5 + phase) + .5 * r('ls'))), SCALE[0]), max(top, sc))
            w = min(max(sp * sc / c, SPREAD[0]), SPREAD[1])
        else:
            h = stable_unit('lh', key) * 2 * math.pi
            c = min(max(sc * (1 + V['height'] * r('ls')), SCALE[0]), SCALE[1])
            w = min(max(sp * (1 + V['width'] * r('lw')), SPREAD[0]), SPREAD[1])
        choice = [v for v in vs if v != last] or vs
        last = choice[stable_hash('lv', key) % len(choice)]
        yield _plant(s, key, x, z, h, c, w, last, e)


def expand(lay, cat):
    out = []
    for e in lay.get('plants', []):
        s = cat[e['species']]
        h = e.get('height', s.height)
        sc, sp = sized(s, h, e.get('crown', s.crown * h / s.height))
        head = heading_facing(*e['facing']) if 'facing' in e else stable_unit('lh', e['id']) * 2 * math.pi
        out.append(_plant(s, e['id'], e['x'], e['z'], head, sc, sp, e.get('variant', stable_hash('lv', e['id'])), e))
    for e in lay.get('runs', []):
        out.extend(run(e, cat[e['species']]))
    return out


def apply_layouts(P, layouts, cat, ground_y, area=None, stats=None):
    """Drop generated plants inside each layout's zone and add the authored ones."""
    for lay in layouts:
        g = Polygon(lay['zone'])
        keep = ~shapely.contains_xy(g, P['x'], P['z'])
        add = [p for p in expand(lay, cat) if area is None or inside(p['x'], p['z'], area)]
        if stats is not None:
            stats[f"layout:{lay['id']}:removed"] = int((~keep).sum()); stats[f"layout:{lay['id']}:added"] = len(add)
        P = {k: v[keep] for k, v in P.items()}
        if not add:
            continue
        x = np.array([p['x'] for p in add]); z = np.array([p['z'] for p in add])
        y = np.array(ground_y(x, z), float)
        y = np.array([gy if p['y'] is None else p['y'] for gy, p in zip(y, add)])
        S = [cat[p['species']] for p in add]
        new = dict(x=x, y=y, z=z, sp=[s.index for s in S], pit=[False] * len(S),
                   src=[SRC_CORRIDOR if s.is_tree else SRC_BED if s.length else SRC_SHRUB for s in S],
                   **{k: [p[k] for p in add] for k in ('heading', 'scale', 'spread', 'variant', 'seed', 'flags', 'rank')})
        P = {k: np.concatenate([v, np.asarray(new[k], v.dtype)]) for k, v in P.items()}
    return P


def raster_y(buf):
    _, hres, tiles = decode_ground(buf)

    def f(X, Z):
        out = []
        for x, z in zip(X, Z):
            tx, tz = math.floor(x / TILE), math.floor(z / TILE)
            t = tiles.get((tx, tz))
            if t is None:
                out.append(DEFAULT_Y); continue
            u, v = (x / TILE - tx) * (hres - 1), (z / TILE - tz) * (hres - 1)
            i, j = min(int(u), hres - 2), min(int(v), hres - 2); a, b = u - i, v - j; H = t[1]
            out.append((H[j, i] * (1 - a) + H[j, i + 1] * a) * (1 - b) + (H[j + 1, i] * (1 - a) + H[j + 1, i + 1] * a) * b)
        return np.array(out)
    return f


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--base', required=True); ap.add_argument('--ground', required=True)
    ap.add_argument('--out', required=True); ap.add_argument('--flat', help='also write the expanded instances as JSON')
    ap.add_argument('--layouts', default=LAYOUTS)
    a = ap.parse_args()
    cat = load_catalog(); lays = load_layouts(a.layouts); gy = raster_y(open(a.ground, 'rb').read())
    head, P = decode_plants(open(a.base, 'rb').read())
    P['sp'] = np.array([cat[s].index for s in head['species']])[P['sp']]
    stats = {}
    Q = apply_layouts(P, lays, cat, gy, stats=stats)
    open(a.out, 'wb').write(encode_plants(Q, list(cat), head['source'] + '; layouts=' + ','.join(l['id'] for l in lays)))
    if a.flat:
        flat = []
        for lay in lays:
            for p in expand(lay, cat):
                s = cat[p['species']]
                y = p['y'] if p['y'] is not None else float(gy([p['x']], [p['z']])[0])
                flat.append({**p, 'x': round(p['x'], 2), 'y': round(y, 2), 'z': round(p['z'], 2), 'heading': round(p['heading'], 3),
                             'height': round(s.height * p['scale'], 2), 'crown': round(s.crown * p['scale'] * p['spread'], 2)})
        with open(a.flat, 'w') as f:
            f.write('{"zones": ' + json.dumps({l['id']: l['zone'] for l in lays}) + ',\n"plants": [\n' + ',\n'.join(json.dumps(p) for p in flat) + '\n]}\n')
    print(stats)


if __name__ == '__main__':
    main()
