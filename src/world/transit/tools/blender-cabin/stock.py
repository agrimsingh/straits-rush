"""Per-stock settings for the bake. Each stock type is one entry here plus its own model module.

A model module provides DOORS, CABF and build(), which returns {name: builder}. A builder has
`m` (a geo.Mesh), `lamps` [(centre, half extents, power)] and `glass` [quads].
"""
import importlib
from dataclasses import dataclass, field
import numpy as np
import materials

LEAVES = {'leaf0': (1.52, 2.85 + 0.375, False), 'leaf1': (1.52, 2.85 - 0.375, False)}
VIEWS = {'a': ((0.3, 1.5, 3.6), (-0.2, 1.2, -6), 62), 'b': ((0.3, 1.5, 8.0), (0, 1.1, 12), 70),
         'c': ((0.2, 1.4, 9.9), (-1.4, 1.1, 10.4), 70), 'd': ((-0.1, 1.4, -2.7), (-1.5, 1.3, -2.85), 80),
         'e': ((0.4, 1.3, 1.0), (-1.2, 0.7, -1.2), 60), 'f': ((0, 1.5, -8.2), (0, 1.3, -12), 70)}


@dataclass
class Stock:
    id: str
    module: str
    # modules baked in place, in the order they are built; others default to the origin
    where: dict
    # alternative inserts, left out of the main bake
    hidden: tuple = ()
    # alternative inserts, all listed in `hidden`; each is baked in a pass of its own and the probes see the first
    swap: tuple = ()
    # modules copied to the -z end while probes are captured
    mirror: tuple = ('end',)
    # materials that take the car colour, and their tint: 1 seat, 2 priority seat, 3 grip
    tinted: dict = field(default_factory=lambda: {'seat': 1, 'perch': 1, 'grip': 1})
    preview: dict = field(default_factory=lambda: {1: (0.35, 0.5, 0.1)})
    probes: tuple = ((0.0, 1.3, 0.0), (0.0, 1.3, 2.85), (0.0, 1.3, 9.9))
    # fittings hidden from the probes: (material, half width, z, half depth, lowest y)
    hung: tuple = ()
    # lamp row x and y, and the colour of the bake lights
    lamp: tuple = (0.9, 2.25)
    light: tuple = (1.0, 0.96, 0.91)
    glow: tuple = ('lamp', 'spot')
    # overrides of materials.MATS and materials.ART
    mats: dict = field(default_factory=dict)
    art: dict = field(default_factory=dict)
    # median irradiance over the cabin, in three.js units
    target: float = 1.45
    # glass meshes: name -> function(model, glass of each module) -> [(points, kind)]
    glass: object = None
    # modules that also get a reduced `<name>_far` mesh
    far: tuple = ()
    # refill the outer ring of texels of each chart, which sits in the corner where surfaces meet
    mend: bool = False
    # per-type data the runtime reads from the glb extras
    spec: object = None
    views: dict = field(default_factory=lambda: VIEWS)

    def at(self, k):
        return self.where.get(k, (0, 0, False))


def windows(m, kind=0):
    return [([(s * m.GX, m.WY0, z - m.WH), (s * m.GX, m.WY0, z + m.WH), (s * m.GX, m.WY1, z + m.WH), (s * m.GX, m.WY1, z - m.WH)], kind) for s in (-1, 1) for z in m.BAYS]


LEAF_GLASS = [([(0, 0.76, -0.34), (0, 0.76, 0.34), (0, 1.92, 0.34), (0, 1.92, -0.34)], 0)]

C951 = Stock(
    'c951', 'model',
    where={'cab': (0, 0, True), **LEAVES},
    hidden=('chair',), mirror=('end', 'perch'),
    hung=(('trim', 0.51, -1.0, 0.06, 2.0),),
    glass=lambda m, g: {'glass': windows(m), 'glass_end': [(q, 1) for q in g['end']], 'glass_leaf': LEAF_GLASS},
)

STOCKS = {'c951': lambda: C951, 'r151': lambda: importlib.import_module('r151').STOCK}


def load(name='c951'):
    """Returns (settings, model module) with the shared palette and artwork sheet set for that stock."""
    if name not in STOCKS: raise SystemExit(f'unknown stock {name}; choose from {", ".join(STOCKS)}')
    s = STOCKS[name]()
    # updated in place, because the other scripts hold references to these tables
    materials.MATS.update(s.mats)
    materials.NAMES[:] = list(materials.MATS)
    materials.ART.update(s.art)
    return s, importlib.import_module(s.module)


def hung_mask(s, P, ids):
    out = np.zeros(len(P), bool)
    for mat, hw, z, hd, y in s.hung:
        out |= (np.abs(P[:, 0]) < hw) & (np.abs(P[:, 2] - z) < hd) & (P[:, 1] > y) & (ids == materials.NAMES.index(mat))
    return out
