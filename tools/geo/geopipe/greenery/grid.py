"""Axis-aligned raster grids in world x/z. Row 0 is the northern edge (min z)."""
import math
from dataclasses import dataclass

import numpy as np
from affine import Affine
import rasterio
from rasterio.features import rasterize
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.windows import Window, from_bounds

from ..frame import Area, M_PER_DEG_LAT, M_PER_DEG_LON, to_lat, to_lon


@dataclass(frozen=True)
class Grid:
    x0: float
    z0: float
    res: float
    w: int
    h: int

    @classmethod
    def over(cls, area, res):
        return cls(area.min_x, area.min_z, res, math.ceil((area.max_x - area.min_x) / res - 1e-6),
                   math.ceil((area.max_z - area.min_z) / res - 1e-6))

    @property
    def shape(self):
        return (self.h, self.w)

    @property
    def transform(self):
        return Affine(self.res, 0, self.x0, 0, self.res, self.z0)

    @property
    def ll_transform(self):
        """The same cells expressed in lon/lat through the frame constants."""
        return Affine(self.res / M_PER_DEG_LON, 0, to_lon(self.x0), 0, -self.res / M_PER_DEG_LAT, to_lat(self.z0))

    @property
    def area(self):
        return Area("grid", self.x0, self.z0, self.x0 + self.w * self.res, self.z0 + self.h * self.res)

    def coarse(self, k):
        return Grid(self.x0, self.z0, self.res * k, self.w // k, self.h // k)

    def rc(self, x, z):
        c = np.clip(((np.asarray(x) - self.x0) / self.res).astype(int), 0, self.w - 1)
        r = np.clip(((np.asarray(z) - self.z0) / self.res).astype(int), 0, self.h - 1)
        return r, c

    def xz(self, r, c):
        return self.x0 + (np.asarray(c) + 0.5) * self.res, self.z0 + (np.asarray(r) + 0.5) * self.res

    def at(self, a, x, z):
        r, c = self.rc(x, z)
        return a[r, c]

    def inside(self, x, z):
        return (x >= self.x0) & (z >= self.z0) & (x < self.x0 + self.w * self.res) & (z < self.z0 + self.h * self.res)

    def mask(self, geoms, all_touched=False):
        return self.burn([(g, 1) for g in geoms], "uint8", all_touched).astype(bool)

    def burn(self, pairs, dtype="int32", all_touched=False):
        pairs = [(g, v) for g, v in pairs if g is not None and not g.is_empty]
        if not pairs:
            return np.zeros(self.shape, dtype)
        return rasterize(pairs, out_shape=self.shape, transform=self.transform, dtype=dtype, all_touched=all_touched)


def blocks(a, k):
    h, w = a.shape
    return a.reshape(h // k, k, w // k, k)


def warp(src, grid, resampling=Resampling.nearest, fill=0, dtype=None, band=1, overview=1, strip=2048):
    """Resample a rasterio dataset onto `grid`. Processed in strips to bound memory."""
    dtype = np.dtype(dtype or src.dtypes[0])
    out = np.full(grid.shape, fill, dtype)
    for r0 in range(0, grid.h, strip):
        sub = Grid(grid.x0, grid.z0 + r0 * grid.res, grid.res, grid.w, min(strip, grid.h - r0))
        b = transform_bounds("EPSG:4326", src.crs, *sub.area.lonlat_bbox(), densify_pts=10)
        win = from_bounds(*b, transform=src.transform)
        c0, r_0 = math.floor(win.col_off) - 4, math.floor(win.row_off) - 4
        c1, r1 = math.ceil(win.col_off + win.width) + 4, math.ceil(win.row_off + win.height) + 4
        c0, r_0, c1, r1 = max(c0, 0), max(r_0, 0), min(c1, src.width), min(r1, src.height)
        if c1 <= c0 or r1 <= r_0:
            continue
        win = Window(c0, r_0, c1 - c0, r1 - r_0)
        shape = (max(1, round(win.height / overview)), max(1, round(win.width / overview)))
        data = src.read(band, window=win, out_shape=shape)
        tr = src.window_transform(win) @ Affine.scale(win.width / shape[1], win.height / shape[0])
        dst = np.full(sub.shape, fill, data.dtype)
        nd = src.nodata
        reproject(data, dst, src_transform=tr, src_crs=src.crs, dst_transform=sub.ll_transform, dst_crs="EPSG:4326",
                  resampling=resampling, src_nodata=nd, dst_nodata=fill, init_dest_nodata=True)
        out[r0:r0 + sub.h] = dst
    return out


def save_raster(path, a, grid):
    tmp = f"{path}.tmp.tif"
    with rasterio.open(tmp, "w", driver="GTiff", width=grid.w, height=grid.h, count=1, dtype=a.dtype, crs="EPSG:4326",
                       transform=grid.ll_transform, compress="deflate", tiled=True, blockxsize=512, blockysize=512,
                       zlevel=6) as d:
        d.write(a, 1)
        d.update_tags(x0=grid.x0, z0=grid.z0, res=grid.res)
    return tmp
