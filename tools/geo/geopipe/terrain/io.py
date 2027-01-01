"""Reading and writing terrain.bin."""
import os
import numpy as np

from ..common import read_json
from .grid import Grid

U16_OFFSET, U16_SCALE = -20.0, 0.01


def encode(h, encoding):
    if encoding == "float32":
        return np.asarray(h, "<f4").tobytes(), {}
    q = np.clip(np.rint((np.asarray(h, float) - U16_OFFSET) / U16_SCALE), 0, 65535).astype("<u2")
    return q.tobytes(), {"offset": U16_OFFSET, "scale": U16_SCALE}


def load(path):
    """Return (meta, Grid, heights[row, col])."""
    meta = read_json(os.path.join(path, "terrain.json"))
    g = Grid(meta["x0"], meta["z0"], meta["width"], meta["height"], meta["spacing"])
    raw = os.path.join(path, meta["file"])
    if meta["encoding"] == "float32":
        h = np.fromfile(raw, "<f4")
    else:
        h = (np.fromfile(raw, "<u2") * meta["scale"] + meta["offset"]).astype(np.float32)
    return meta, g, h.reshape(g.shape)
