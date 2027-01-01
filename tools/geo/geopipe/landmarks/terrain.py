"""Sample ground height from the terrain layer (terrain.json + heightfield), as geopipe.assemble does.

A flat JSON mapping {"<site id>": y} is also accepted.
"""
import os
import numpy as np

from ..common import read_json


class Grid:
    def __init__(self, d, m):
        self.m = m
        dt = "<u2" if "16" in m["encoding"] else "<f4"
        a = np.fromfile(os.path.join(d, m.get("file", "terrain.bin")), dt).reshape(m["height"], m["width"]).astype("f8")
        self.a = m.get("offset", 0) + m.get("scale", 1) * a if dt == "<u2" else a

    def at(self, x, z):
        m, a = self.m, self.a
        fx = min(max((x - m["x0"]) / m["spacing"], 0), m["width"] - 1.0001)
        fz = min(max((z - m["z0"]) / m["spacing"], 0), m["height"] - 1.0001)
        i, j = int(fx), int(fz)
        u, v = fx - i, fz - j
        return float((a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v)

    def covers(self, x, z):
        m = self.m
        return m["x0"] <= x <= m["x0"] + (m["width"] - 1) * m["spacing"] and m["z0"] <= z <= m["z0"] + (m["height"] - 1) * m["spacing"]


def load(path):
    """-> callable(site_id, x, z) -> y or None outside the grid"""
    f = os.path.join(path, "terrain.json") if os.path.isdir(path) else path
    if not os.path.isfile(f):
        raise ValueError(f"no terrain at {path}")
    m = read_json(f)
    if "encoding" in m:
        g = Grid(os.path.dirname(os.path.abspath(f)), m)
        return lambda sid, x, z: g.at(x, z) if g.covers(x, z) else None
    if m and all(isinstance(v, (int, float)) for v in m.values()):
        return lambda sid, x, z: m.get(sid)
    raise ValueError(f"unrecognised terrain in {path}")
