"""Point-sampled grids in the world frame. Sample (row, col) sits at (x0 + col*s, z0 + row*s)."""
from dataclasses import dataclass
import math
import numpy as np
import shapely
from rasterio.features import rasterize
from rasterio.transform import Affine
from scipy import ndimage

from ..frame import Area, LAT0, LON0, M_PER_DEG_LAT, M_PER_DEG_LON


@dataclass(frozen=True)
class Grid:
    x0: float
    z0: float
    width: int
    height: int
    spacing: float

    @classmethod
    def cover(cls, area: Area, spacing):
        w = (area.max_x - area.min_x) / spacing
        h = (area.max_z - area.min_z) / spacing
        if abs(w - round(w)) > 1e-6 or abs(h - round(h)) > 1e-6:
            raise ValueError(f"spacing {spacing} does not divide the coverage {area.bounds}")
        return cls(area.min_x, area.min_z, int(round(w)) + 1, int(round(h)) + 1, spacing)

    @property
    def shape(self):
        return (self.height, self.width)

    @property
    def xs(self):
        return self.x0 + np.arange(self.width) * self.spacing

    @property
    def zs(self):
        return self.z0 + np.arange(self.height) * self.spacing

    @property
    def bounds(self):
        return (self.x0, self.z0, self.x0 + (self.width - 1) * self.spacing, self.z0 + (self.height - 1) * self.spacing)

    def area(self, name="grid"):
        return Area(name, *self.bounds)

    def mesh(self):
        return np.meshgrid(self.xs, self.zs)

    @property
    def transform(self):
        # +z runs down the rows; GDAL accepts an inverted raster with positive pixel height
        s = self.spacing
        return Affine(s, 0, self.x0 - s / 2, 0, -s, -(self.z0 - s / 2))

    def index(self, x, z):
        return (np.asarray(z) - self.z0) / self.spacing, (np.asarray(x) - self.x0) / self.spacing

    def sample(self, a, x, z, order=1, mode="nearest"):
        r, c = self.index(x, z)
        shp = np.shape(r)
        out = ndimage.map_coordinates(a, [np.ravel(r), np.ravel(c)], order=order, mode=mode, prefilter=False, cval=np.nan)
        return out.reshape(shp)

    def mask(self, geoms, all_touched=False):
        return self.burn([(g, 1) for g in geoms], dtype="uint8", all_touched=all_touched).astype(bool)

    def burn(self, pairs, dtype="float32", fill=0, all_touched=False, merge_alg=None):
        pairs = [(g, v) for g, v in pairs if g is not None and not g.is_empty]
        if not pairs:
            return np.full(self.shape, fill, dtype=dtype)
        # rasterize works in a y-up frame, so flip z on the fly
        geoms = shapely.transform(np.array([g for g, _ in pairs], dtype=object), lambda c: np.column_stack((c[:, 0], -c[:, 1])))
        kw = {"merge_alg": merge_alg} if merge_alg is not None else {}
        return rasterize(list(zip(geoms.tolist(), [v for _, v in pairs])), out_shape=self.shape, transform=self.transform,
                         fill=fill, dtype=dtype, all_touched=all_touched, **kw)


def lonlat(x, z):
    return LON0 + np.asarray(x) / M_PER_DEG_LON, LAT0 - np.asarray(z) / M_PER_DEG_LAT


def upsample(src: Grid, a, dst: Grid, order=3):
    """Resample between aligned grids with a separable spline."""
    r = (dst.zs - src.z0) / src.spacing
    c = (dst.xs - src.x0) / src.spacing
    coef = ndimage.spline_filter(a.astype(np.float64), order=order, mode="nearest") if order > 1 else a
    R, C = np.meshgrid(r, c, indexing="ij")
    return ndimage.map_coordinates(coef, [R, C], order=order, mode="nearest", prefilter=False).astype(np.float32)


def padded(grid: Grid, pad_m, step):
    """Coarser working grid covering `grid` plus padding, aligned to multiples of `step` in world space."""
    x0, z0, x1, z1 = grid.bounds
    a = math.floor((x0 - pad_m) / step) * step
    b = math.floor((z0 - pad_m) / step) * step
    c = math.ceil((x1 + pad_m) / step) * step
    d = math.ceil((z1 + pad_m) / step) * step
    return Grid(a, b, int(round((c - a) / step)) + 1, int(round((d - b) / step)) + 1, step)
