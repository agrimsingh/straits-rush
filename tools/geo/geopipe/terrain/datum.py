"""EGM2008 -> Singapore Height Datum.

H_shd = H_egm2008 + N_egm2008 - N_sgeoid09. Around central Singapore the zero of SHD lies
about 1.6 m above the EGM2008 geoid.
"""
from functools import lru_cache
import os
import numpy as np
from rasterio.warp import transform as warp_transform
from scipy import ndimage

from ..common import read_json
from .grid import lonlat

HERE = os.path.dirname(__file__)


@lru_cache(1)
def _table():
    t = read_json(os.path.join(HERE, "egm2008_sg.json"))
    t["n"] = np.array(t["n"])
    return t


def sgeoid09(easting, northing):
    """SGeoid09 geometric geoid polynomial (SLA / Tor 2010), SVY21 metres, clipped to its valid range."""
    e = (np.clip(easting, 4847.3, 55634.5) - 4813.123) / 43462.405
    n = (np.clip(northing, 15910.4, 49582.5) - 25542.573) / 24037.684
    return 8.94184 + 2.08529 * e - 0.16502 * n - 0.661429 * e ** 2 - 0.139884 * n ** 2 + 0.232462 * e ** 6 * n


def egm_to_shd(lon, lat):
    """Offset to add to EGM2008 heights. Zero outside the Singapore table."""
    t = _table()
    lon, lat = np.atleast_1d(np.asarray(lon, float)).ravel(), np.atleast_1d(np.asarray(lat, float)).ravel()
    c, r = (lon - t["lon0"]) / t["step"], (t["lat0"] - lat) / t["step"]
    inside = (c >= 0) & (r >= 0) & (r <= t["n"].shape[0] - 1) & (c <= t["n"].shape[1] - 1)
    out = np.zeros(lon.shape)
    if inside.any():
        n_egm = ndimage.map_coordinates(t["n"], [r[inside], c[inside]], order=1)
        E, N = (np.asarray(v) for v in warp_transform("EPSG:4326", "EPSG:3414", lon[inside], lat[inside]))
        # outside the fitted range carry the edge offset rather than mixing mismatched geoids
        Ec, Nc = np.clip(E, 4847.3, 55634.5), np.clip(N, 15910.4, 49582.5)
        lo, la = (np.asarray(v) for v in warp_transform("EPSG:3414", "EPSG:4326", Ec, Nc))
        n_edge = ndimage.map_coordinates(t["n"], [(t["lat0"] - la) / t["step"], (lo - t["lon0"]) / t["step"]], order=1, mode="nearest")
        out[inside] = np.where((E == Ec) & (N == Nc), n_egm, n_edge) - sgeoid09(Ec, Nc)
    return out


def shift_grid(g):
    k = 17
    X, Z = np.meshgrid(np.linspace(g.bounds[0], g.bounds[2], k), np.linspace(g.bounds[1], g.bounds[3], k))
    coarse = egm_to_shd(*lonlat(X, Z)).reshape(k, k)
    R, C = np.meshgrid(np.linspace(0, k - 1, g.height), np.linspace(0, k - 1, g.width), indexing="ij")
    return ndimage.map_coordinates(coarse, [R, C], order=1).astype(np.float32)
