#!/usr/bin/env python3
"""Regenerate the committed fixture from a tiny synthetic city."""
import json
import os
import tempfile

import numpy as np

import bake
from common import HOME, SLICE_AREA, heading_along, load_catalog, to_xz
from encode import decode_ground, decode_plants, encode_ground, encode_plants

OUT = os.path.join(HOME, 'fixture')


def rect(x0, z0, x1, z1):
    return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]


def city(root):
    proc = os.path.join(root, 'processed'); os.makedirs(proc)
    ox = -256
    R = lambda a, b, c, d: rect(ox + a, b, ox + c, d)
    layers = {
        'land': [{'id': 'l', 'footprint': R(-50, -50, 306, 306)}],
        'buildings': [{'id': 'b', 'type': 'yes', 'parts': [{'footprint': R(20, 20, 90, 80), 'minHeight': 0, 'height': 30}]}],
        'roads': None,
        'water': [{'id': 'w', 'kind': 'pond', 'footprint': R(190, 30, 240, 80), 'areaM2': 2500}],
        'green': [{'id': 'g', 'kind': 'garden', 'footprint': R(10, 170, 250, 250)},
                  {'id': 'p', 'kind': 'pitch', 'footprint': R(110, 20, 170, 80)}],
        'trees': [{'id': 'n1', 'x': ox + 60, 'z': 200, 'species': 'Samanea saman', 'source': 'osm', 'sizeEstimated': True}],
    }
    edge = lambda i, zz, ow: {'id': i, 'way': i, 'class': 'primary', 'name': 'Test Avenue', 'width': 10, 'oneway': 1,
                              'points': [[ox - 40, zz], [ox + 296, zz]][::ow]}
    for n, v in layers.items():
        body = {'items': v} if v else {'edges': [edge('e0', 120, 1), edge('e1', 136, -1)], 'nodes': []}
        json.dump(body, open(os.path.join(proc, n + '.json'), 'w'))
    json.dump({'coverage': {'minX': -512, 'minZ': -256, 'maxX': 256, 'maxZ': 512},
               'layers': {n: {'file': n + '.json', 'release': 'v0'} for n in layers}}, open(os.path.join(proc, 'manifest.json'), 'w'))
    return [(ox + 20, 20, ox + 90, 80), (ox + 190, 30, ox + 240, 80), (ox + 110, 20, ox + 170, 80), (ox, 115, ox + 256, 125), (ox, 131, ox + 256, 141)]


def main():
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        blocked = city(tmp)
        # A mass that only the buildings bake knows, and an MRT shelter, both inside the garden.
        pack = lambda x0, z0, x1, z1: [x0 * 10, z0 * 10, (x1 - x0) * 10, 0, 0, (z1 - z0) * 10, (x0 - x1) * 10, 0]
        mass, shelter = (-170, 190, -130, 230), (-60, 200, -50, 220)
        json.dump({'v': 1, 'release': 'fixture', 'b': [{'i': 'm', 'h': 12, 'ty': 'mall', 'm': [{'p': pack(*mass), 'y': [0, 12]}]},
                                                       {'i': 'x', 'h': 5, 'ty': 'station', 'm': [{'p': pack(*shelter), 'y': [0, 5]}]}]},
                  open(os.path.join(tmp, 'city.json'), 'w'))
        blocked += [mass, (shelter[0] - 2, shelter[1] - 2, shelter[2] + 2, shelter[3] + 2)]
        clear = (-240, 180, -215, 205)
        json.dump({'zones': [{'id': 'clear', 'op': 'remove', 'what': 'all', 'poly': rect(*clear)},
                             {'id': 'move', 'op': 'move', 'circle': [-196, 200, 3], 'by': [0, 25]},
                             {'id': 'small', 'op': 'resize', 'line': [[-120, 180], [-70, 180]], 'reach': 8, 'h': [9, 10], 'w': [7, 8], 'mix': {'tembusu': 1}},
                             {'id': 'palm', 'op': 'add', 'points': [[-228, 192]], 'mix': {'royal-palm': 1}}]}, open(os.path.join(tmp, 'ov.json'), 'w'))
        blocked.append((-240, 180, -232, 205))
        bake.main(['--overrides', os.path.join(tmp, 'ov.json'), '--data', tmp, '--guides', tmp, '--live', '', '--buildings', os.path.join(tmp, 'city.json'), '--area=-256,0,0,256', '--out', OUT, '--work', os.path.join(tmp, 'w')])
    # A hand-made record set so the test can compare bytes with the TypeScript encoder.
    sample = [dict(species='rain-tree', x=-300.25, y=4.2, z=700.5, heading=heading_along(0.6, 0.8), scale=1.13, spread=0.8, variant=1, seed=40, flags=9, rank=0),
              dict(species='ixora', x=-299.0, y=31.3, z=650.0, heading=-1.2, scale=0.9, spread=1.0, variant=2, seed=3, flags=0, rank=3),
              dict(species='bed-layered', x=1000.3, y=4.0, z=-900.7, heading=heading_along(-1, 0.2), scale=1.0, spread=1.25, variant=3, seed=63, flags=4, rank=1)]
    cat = load_catalog()
    cols = {k: np.array([s[k] for s in sample]) for k in sample[0] if k != 'species'}
    cols['sp'] = np.array([cat[s['species']].index for s in sample])
    cells = np.array([[0x1F, 0x00, 0x58], [0x71, 0x2A, 0x33], [0x44, 0x66, 0x00]], np.uint8)
    hts = np.array([[4.0, 4.5], [5.0, 6.2]])
    _, P = decode_plants(open(os.path.join(OUT, 'plants.bin'), 'rb').read())
    json.dump({'sample': sample, 'samplePlants': encode_plants(cols, list(cat), 'fixture').hex(),
               'sampleGround': encode_ground(3, 2, [(-2, 3, cells, hts)]).hex(),
               'ground': {'cells': cells.ravel().tolist(), 'heights': hts.ravel().tolist()},
               'catalog': {k: [v.height, v.crown, v.length, v.variants] for k, v in cat.items()},
               'origin': to_xz(103.86, 1.29), 'slice': SLICE_AREA, 'count': len(P['x']), 'blocked': blocked,
               'tiles': len(decode_ground(open(os.path.join(OUT, 'ground.bin'), 'rb').read())[2])},
              open(os.path.join(OUT, 'fixture.json'), 'w'))


if __name__ == '__main__':
    main()
