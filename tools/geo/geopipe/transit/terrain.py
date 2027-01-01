"""Ground heights from the shared terrain layer (terrain.json + terrain.bin), flat 4.0 without it."""
from pathlib import Path

import numpy as np

from ..common import read_json

GROUND_Y = 4.0


class Terrain:
    def __init__(self, folder=None):
        self.grid, self.plain = None, GROUND_Y
        meta = Path(folder) / "terrain.json" if folder else None
        if not meta or not meta.exists():
            return
        m = read_json(meta)
        self.plain = float(m.get("groundY", GROUND_Y))
        raw = meta.parent / m.get("file", "terrain.bin")
        if m.get("encoding", "float32") == "uint16":
            g = np.fromfile(raw, "<u2") * float(m.get("scale", 1)) + float(m.get("offset", 0))
        else:
            g = np.fromfile(raw, "<f4").astype(float)
        self.grid = g.reshape(m["height"], m["width"])
        self.x0, self.z0, self.step = m["x0"], m["z0"], m["spacing"]

    @property
    def source(self):
        return "flat" if self.grid is None else "terrain"

    def at(self, x, z):
        """Bilinear ground height; the plain level outside the grid."""
        if self.grid is None:
            return self.plain
        c, r = (x - self.x0) / self.step, (z - self.z0) / self.step
        h, w = self.grid.shape
        if not (0 <= c <= w - 1 and 0 <= r <= h - 1):
            return self.plain
        i, j = min(int(c), w - 2), min(int(r), h - 2)
        u, v, g = c - i, r - j, self.grid
        return float((g[j, i] * (1 - u) + g[j, i + 1] * u) * (1 - v) + (g[j + 1, i] * (1 - u) + g[j + 1, i + 1] * u) * v)
