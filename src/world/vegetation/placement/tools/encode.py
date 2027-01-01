"""Byte-exact writers/readers for the formats in core/placement.ts."""
import json
import math
import struct

import numpy as np

from common import TILE

PMAGIC, GMAGIC = 0x31504C56, 0x31475256
REC = np.dtype([('x', '<u2'), ('z', '<u2'), ('y', '<i2'), ('sp', 'u1'), ('h', 'u1'), ('scale', 'u1'),
                ('spread', 'u1'), ('vf', 'u1'), ('sr', 'u1')])


def _pad(n):
    return (n + 3) & ~3


def _q(v, lo, hi):
    # JS Math.round rounds .5 up.
    return np.clip(np.floor(np.asarray(v, np.float64) + 0.5), lo, hi)


def encode_plants(a, species_ids, source=''):
    """a: dict of equal-length arrays x, y, z, sp, heading, scale, spread, variant, seed, flags, rank."""
    x, z = np.asarray(a['x'], float), np.asarray(a['z'], float)
    tx, tz = np.floor(x / TILE).astype(int), np.floor(z / TILE).astype(int)
    order = np.lexsort((np.asarray(a['rank']), tx, tz))
    x, z, tx, tz = x[order], z[order], tx[order], tz[order]
    g = {k: np.asarray(v)[order] for k, v in a.items()}
    tiles = []
    if len(x):
        brk = np.flatnonzero((np.diff(tx) != 0) | (np.diff(tz) != 0)) + 1
        starts = np.concatenate([[0], brk])
        ends = np.concatenate([brk, [len(x)]])
        tiles = [[int(tx[s]), int(tz[s]), int(s), int(e - s)] for s, e in zip(starts, ends)]
    head = {'version': 1, 'species': list(species_ids),
            'bounds': [round(float(v), 2) for v in (x.min(), z.min(), x.max(), z.max())], 'tiles': tiles, 'source': source}
    js = json.dumps(head, separators=(',', ':')).encode()
    r = np.zeros(len(x), REC)
    r['x'] = _q((x - tx * TILE) / TILE * 65536, 0, 65535)
    r['z'] = _q((z - tz * TILE) / TILE * 65536, 0, 65535)
    r['y'] = _q(g['y'] * 50.0, -32768, 32767)
    r['sp'] = g['sp']
    r['h'] = np.mod(np.floor(g['heading'] / (2 * math.pi) * 256 + 0.5), 256)
    r['scale'] = _q(g['scale'] * 100.0, 1, 255)
    r['spread'] = _q(g['spread'] * 128.0, 1, 255)
    r['vf'] = (g['variant'].astype(int) & 15) | ((g['flags'].astype(int) & 15) << 4)
    r['sr'] = (g['seed'].astype(int) & 63) | ((g['rank'].astype(int) & 3) << 6)
    return struct.pack('<II', PMAGIC, len(js)) + js + b'\0' * (_pad(len(js)) - len(js)) + r.tobytes()


def decode_plants(buf):
    magic, jl = struct.unpack_from('<II', buf, 0)
    assert magic == PMAGIC
    head = json.loads(buf[8:8 + jl])
    n = sum(t[3] for t in head['tiles'])
    r = np.frombuffer(buf, REC, n, 8 + _pad(jl))
    ox = np.zeros(n); oz = np.zeros(n)
    for tx, tz, f, c in head['tiles']:
        ox[f:f + c] = tx * TILE; oz[f:f + c] = tz * TILE
    return head, dict(x=ox + r['x'] / 65536 * TILE, z=oz + r['z'] / 65536 * TILE, y=r['y'] / 50.0, sp=r['sp'].astype(int),
                      heading=r['h'] / 256 * 2 * math.pi, scale=r['scale'] / 100.0, spread=r['spread'] / 128.0,
                      variant=r['vf'] & 15, flags=r['vf'] >> 4, seed=r['sr'] & 63, rank=r['sr'] >> 6)


def encode_ground(res, hres, tiles):
    """tiles: iterable of (tx, tz, cells uint8[res,res], heights_m float[hres,hres])."""
    tiles = list(tiles)
    per, hb = res * res, hres * hres * 2
    stride = _pad(4 + per + hb)
    out = bytearray(struct.pack('<IIII', GMAGIC, res, hres, len(tiles)))
    tail = b'\0' * (stride - 4 - per - hb)
    for tx, tz, cells, heights in tiles:
        out += struct.pack('<hh', tx, tz)
        out += _q(np.asarray(heights) * 50.0, -32768, 32767).astype('<i2').tobytes()
        out += np.ascontiguousarray(cells, np.uint8).tobytes() + tail
    return bytes(out)


def decode_ground(buf):
    magic, res, hres, n = struct.unpack_from('<IIII', buf, 0)
    assert magic == GMAGIC
    per, hb = res * res, hres * hres * 2
    stride = _pad(4 + per + hb)
    tiles = {}
    for i in range(n):
        o = 16 + i * stride
        tx, tz = struct.unpack_from('<hh', buf, o)
        h = np.frombuffer(buf, '<i2', hres * hres, o + 4).reshape(hres, hres) / 50.0
        c = np.frombuffer(buf, np.uint8, per, o + 4 + hb).reshape(res, res)
        tiles[(tx, tz)] = (c, h)
    return res, hres, tiles
