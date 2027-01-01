"""Shared frame constants and catalog access for the placement baker."""
import ast
import hashlib
import math
import os
import re
import zlib

# Mirrors src/core/geo.ts (checked by placement.test.ts through the fixture).
LAT0, LON0 = 1.283, 103.853
M_PER_DEG_LON, M_PER_DEG_LAT = 111296.0, 110575.0
TILE = 256
PLAY_AREA = (-2200.0, -1600.0, 2000.0, 2200.0)
# The geo coverage: streets just outside the play area are in view from it, so they are planted too.
BAKE_AREA = (-2560.0, -2048.0, 2304.0, 2560.0)
SLICE_AREA = (-700.0, -1500.0, 1600.0, 1100.0)
DEFAULT_Y = 4.0

FLAG_SURVEYED, FLAG_ABSOLUTE_Y, FLAG_MEDIAN, FLAG_HERO = 1, 2, 4, 8
COVER = dict(none=0, lawn=1, rough=2, soil=3, litter=4, mulch=5, wet=6, shade=7)

TOOLS = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.dirname(TOOLS)
REPO = os.path.abspath(os.path.join(HOME, '../../../..'))
CATALOG = os.path.join(HOME, '..', 'core', 'catalog.ts')


def to_xz(lon, lat):
    return (lon - LON0) * M_PER_DEG_LON, -(lat - LAT0) * M_PER_DEG_LAT


def to_lonlat(x, z):
    return LON0 + x / M_PER_DEG_LON, LAT0 - z / M_PER_DEG_LAT


def heading_along(dx, dz):
    """Heading that runs a segment's local +X along (dx, dz); its front (-Z) is left of travel."""
    return math.atan2(-dz, dx)


def heading_facing(fx, fz):
    """Heading whose front (-Z) points along (fx, fz)."""
    return math.atan2(-fx, -fz)


def stable_hash(*parts):
    return zlib.crc32('|'.join(str(p) for p in parts).encode())


def stable_unit(*parts):
    return int.from_bytes(hashlib.md5('|'.join(str(p) for p in parts).encode()).digest()[:4], 'little') / 2**32


def inside(x, z, r):
    return r[0] <= x < r[2] and r[1] <= z < r[3]


class Species:
    __slots__ = ('id', 'index', 'family', 'kind', 'latin', 'height', 'crown', 'length', 'variants', 'trunk', 'core', 'fallback')

    @property
    def is_tree(self):
        return self.kind in ('tree', 'palm')


def load_catalog(path=CATALOG):
    """Parse ROWS from core/catalog.ts so the baker cannot drift from it."""
    src = open(path, encoding='utf-8').read()
    body = src[src.index('const ROWS'):src.index('} satisfies')]
    cat = {}
    for m in re.finditer(r"^\s*'([a-z0-9-]+)':\s*(\[.*\]),?\s*$", body, re.M):
        row = ast.literal_eval(m.group(2).replace('true', 'True').replace('false', 'False'))
        s = Species()
        s.id, s.index = m.group(1), len(cat)
        s.family, s.kind, s.latin, s.height, s.crown, s.length, s.variants, s.trunk, s.core = row[:9]
        s.fallback = row[9] if len(row) > 9 else None
        cat[s.id] = s
    if not cat:
        raise RuntimeError('could not parse catalog')
    return cat


def pick(mix, u):
    """Weighted pick from {id: weight} with u in [0, 1)."""
    total = sum(mix.values())
    acc = u * total
    for k, w in mix.items():
        acc -= w
        if acc < 0:
            return k
    return next(reversed(mix))
