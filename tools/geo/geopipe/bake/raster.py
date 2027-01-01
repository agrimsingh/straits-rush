"""Read raster layers (terrain, canopy) described by a JSON header plus a binary or inline payload."""
import gzip, os
from dataclasses import dataclass
import numpy as np

from ..frame import TILE

COLS = ("cols", "ncols", "columns", "width", "nx", "sizeX", "countX", "numCols", "cellsX")
ROWS = ("rows", "nrows", "height", "nz", "ny", "sizeZ", "countZ", "numRows", "cellsZ")
STEP = ("step", "cell", "cellSize", "cellSizeM", "spacing", "spacingM", "resolution", "resolutionM", "res", "cellM",
        "gridM", "stepM", "pixelSize", "dx", "interval")
FILE = ("file", "bin", "data", "dataFile", "href", "path", "binary", "heightsFile")
DTYPE = ("dtype", "type", "dataType", "format", "encoding", "sampleType")

ALIASES = {"float32": "<f4", "f32": "<f4", "float": "<f4", "float32array": "<f4", "float64": "<f8", "f64": "<f8",
           "int16": "<i2", "i16": "<i2", "int16array": "<i2", "uint16": "<u2", "u16": "<u2", "uint16array": "<u2",
           "uint8": "u1", "u8": "u1", "int8": "i1", "i8": "i1", "int32": "<i4", "i32": "<i4", "uint32": "<u4", "u32": "<u4"}
USED = set(COLS + ROWS + STEP + FILE + DTYPE)


def pick(d, names, ok=lambda v: True):
    for n in names:
        if n in d and d[n] is not None and ok(d[n]):
            return d[n]
    return None


def _num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


@dataclass
class Raster:
    name: str
    a: np.ndarray       # (rows, cols) float64, row index grows with +z
    x0: float           # world position of a[0, 0]
    z0: float
    step: float
    unit: float         # quantization step
    meta: dict

    def sample(self, xs, zs):
        """Bilinear sampling on a lattice of xs, zs; clamped at the edges."""
        R, C = self.a.shape
        fx = np.clip((np.asarray(xs) - self.x0) / self.step, 0, C - 1)
        fz = np.clip((np.asarray(zs) - self.z0) / self.step, 0, R - 1)
        i0 = np.minimum(fx.astype(int), max(C - 2, 0)); j0 = np.minimum(fz.astype(int), max(R - 2, 0))
        i1 = np.minimum(i0 + 1, C - 1); j1 = np.minimum(j0 + 1, R - 1)
        u = (fx - i0)[None, :]; v = (fz - j0)[:, None]
        a = self.a
        top = a[np.ix_(j0, i0)] * (1 - u) + a[np.ix_(j0, i1)] * u
        bot = a[np.ix_(j1, i0)] * (1 - u) + a[np.ix_(j1, i1)] * u
        return top * (1 - v) + bot * v

    def tile(self, t):
        """Samples covering tile t inclusively. Keeps the source lattice when it lines up with tile corners."""
        x, z = t[0] * TILE, t[1] * TILE
        R, C = self.a.shape
        if x > self.x0 + C * self.step or z > self.z0 + R * self.step or x + TILE < self.x0 - self.step or z + TILE < self.z0 - self.step:
            return None
        n = TILE / self.step
        fi, fj = (x - self.x0) / self.step, (z - self.z0) / self.step
        aligned = all(abs(v - round(v)) < 1e-6 for v in (n, fi, fj))
        i, j, k = round(fi), round(fj), round(n)
        if aligned and i >= 0 and j >= 0 and i + k < C and j + k < R:
            return self.a[j:j + k + 1, i:i + k + 1], x, z, self.step
        k = max(1, round(n))
        step = TILE / k
        off = np.arange(k + 1) * step
        return self.sample(x + off, z + off), x, z, step


def _fill(a, fallback=0.0):
    bad = ~np.isfinite(a)
    if not bad.any():
        return a
    if bad.all():
        return np.full_like(a, fallback)
    return np.where(bad, float(np.nanmedian(np.where(bad, np.nan, a))), a)


def looks_like_raster(d):
    if not isinstance(d, dict):
        return False
    return any(pick(h, COLS, _num) is not None and pick(h, ROWS, _num) is not None and
               (pick(h, STEP, _num) is not None or pick(h, FILE) is not None) for h in _headers(d))


def _headers(d):
    yield d
    for k in ("grid", "raster", "header", "heights", "dem"):
        if isinstance(d.get(k), dict):
            yield {**d, **d[k]}


def read_rasters(name, d, folder, default_unit):
    h = next(h for h in _headers(d) if pick(h, COLS, _num) is not None and pick(h, ROWS, _num) is not None)
    cols, rows = int(pick(h, COLS, _num)), int(pick(h, ROWS, _num))
    cov = h.get("bounds") if isinstance(h.get("bounds"), dict) else h.get("coverage") or {}
    bands = h.get("bands") if isinstance(h.get("bands"), (list, dict)) else None
    payload = pick(h, (*FILE, "values", "heights", "samples", "cells"))
    if isinstance(bands, dict):
        bands = [{"name": k, **(v if isinstance(v, dict) else {"data": v})} for k, v in bands.items()]
    if not bands:
        bands = [{"name": name}]
    out = []
    cursor = 0
    for i, b in enumerate(bands):
        b = {"name": b} if isinstance(b, str) else b
        bh = {**h, **b}
        src = pick(b, (*FILE, "values", "heights", "samples")) or pick(bh, (*FILE, "values", "heights", "samples", "cells"))
        if src is None:
            for ext in (".bin", ".f32", ".i16", ".u8"):
                if os.path.exists(os.path.join(folder, name + ext)):
                    src = name + ext
                    break
        if src is None and isinstance(payload, (list, str)):
            src = payload
        shared = "bands" in h and pick(b, (*FILE, "values")) is None
        off = pick(b, ("byteOffset", "offsetBytes"), _num)
        if off is None:
            off = pick(b, ("offset",), _num) if shared else 0
            off = cursor if off is None else off
        a, used = _load(src, bh, folder, cols, rows, off, len(bands) if shared else 1)
        if shared:
            cursor = off + used
        nodata = pick(bh, ("nodata", "noData", "nodataValue", "fillValue"), _num)
        if nodata is not None:
            a = np.where(a == nodata, np.nan, a)
        scale = float(pick(bh, ("scale", "valueScale", "unit", "zScale", "scaleFactor"), _num) or 1)
        bias = pick(bh, ("valueOffset", "zOffset", "addOffset", "base", "bias"), _num)
        if bias is None and not shared:
            bias = pick(bh, ("offset",), _num)
        a = _fill(a * scale + (bias or 0))
        x0, z0, step, flip = _georef(h, cov, cols, rows)
        if flip:
            a = a[::-1]
        bname = name if len(bands) == 1 else f"{name}.{b.get('name', i)}"
        bh = bh if len(bands) > 1 else h
        meta = {k: v for k, v in bh.items() if k not in USED and k not in ("bands", "values", "heights", "samples", "cells", "grid", "raster")}
        out.append(Raster(bname, a, x0, z0, step, float(pick(bh, ("quantize",), _num) or default_unit), meta))
    return out


def _alias(v):
    v = v.lower().lstrip("<")
    return v[:-2] if v.endswith("le") and v[:-2] in ALIASES else v


def _load(src, h, folder, cols, rows, off, nbands):
    n = cols * rows
    if isinstance(src, list):
        return np.array(src, dtype=np.float64).reshape(rows, cols), 0
    if not isinstance(src, str):
        raise ValueError("raster has no payload")
    with open(os.path.join(folder, src), "rb") as f:
        buf = f.read()
    if buf[:2] == b"\x1f\x8b":
        buf = gzip.decompress(buf)
    if buf[:6] == b"\x93NUMPY":
        return np.load(os.path.join(folder, src)).astype(np.float64).reshape(rows, cols), 0
    dt = pick(h, DTYPE, lambda v: isinstance(v, str) and _alias(v) in ALIASES)
    if dt:
        dtype = np.dtype(ALIASES[_alias(dt)])
    else:
        per = len(buf) // max(1, n * nbands)
        dtype = np.dtype({1: "u1", 2: "<i2", 4: "<f4", 8: "<f8"}[per])
    size = n * dtype.itemsize
    a = np.frombuffer(buf, dtype=dtype, count=n, offset=int(off)).astype(np.float64).reshape(rows, cols)
    return a, size


def _georef(h, cov, cols, rows):
    step = pick(h, STEP, _num)
    minx = pick(h, ("minX", "x0", "xmin", "originX", "xMin", "startX"), _num)
    minz = pick(h, ("minZ", "z0", "zmin", "originZ", "zMin", "startZ"), _num)
    o = h.get("origin")
    if minx is None and isinstance(o, list) and len(o) == 2:
        minx, minz = o
    elif minx is None and isinstance(o, dict):
        minx, minz = o.get("x"), o.get("z")
    explicit = minx is not None and minz is not None
    if not explicit:
        minx, minz = cov["minX"], cov["minZ"]
    w = cov.get("maxX", 0) - cov.get("minX", 0) if cov else 0
    if step is None:
        s1 = w / max(cols - 1, 1)
        s0 = w / cols
        step = s1 if abs(s1 - round(s1, 2)) < abs(s0 - round(s0, 2)) else s0
    step = float(step)
    mode = str(pick(h, ("registration", "sample", "sampling", "align", "alignment", "pixel", "anchor")) or "").lower()
    order = str(pick(h, ("rowOrder", "order", "zDirection", "rowsFrom")) or "").lower()
    flip = any(s in order for s in ("south", "bottom", "-z", "north-up-flipped")) and "top" not in order
    centred = any(s in mode for s in ("cent", "cell", "area", "pixel"))
    if not mode and w:
        centred = abs(cols * step - w) < 1e-6
    if flip and explicit:
        minz -= (rows if centred else rows - 1) * step
    if centred:
        minx, minz = minx + step / 2, minz + step / 2
    return float(minx), float(minz), step, flip


def whole(r, extent):
    """The grid over `extent` inclusive, on the source lattice when it aligns."""
    x0, z0, x1, z1 = extent
    step = TILE / max(2, round(TILE / r.step))
    k = round((x1 - x0) / step), round((z1 - z0) / step)
    i, j = (x0 - r.x0) / step, (z0 - r.z0) / step
    if abs(step - r.step) < 1e-9 and abs(i - round(i)) < 1e-6 and abs(j - round(j)) < 1e-6 and i >= 0 and j >= 0 \
            and i + k[0] < r.a.shape[1] and j + k[1] < r.a.shape[0]:
        i, j = round(i), round(j)
        return r.a[j:j + k[1] + 1, i:i + k[0] + 1], step
    return r.sample(x0 + np.arange(k[0] + 1) * step, z0 + np.arange(k[1] + 1) * step), step


def read_terrain(doc, folder):
    """(surface, bed|None) from terrain.json."""
    h = {**doc, **doc["meta"]} if isinstance(doc.get("meta"), dict) else dict(doc)
    surface = read_rasters("terrain", {k: v for k, v in h.items() if k not in ("bands", "meta")}, folder, 0.01)[0]
    for k in ("preview", "bed", "min", "max"):
        surface.meta.pop(k, None)
    for k in ("layout", "endianness", "x0", "z0", "offset", "scale", "samplesPerTile"):
        surface.meta.pop(k, None)
    spec = h.get("bed")
    if spec is None and isinstance(h.get("water"), dict) and isinstance(h["water"].get("bed"), dict):
        spec = h["water"]["bed"]
    if isinstance(spec, str):
        spec = {"file": spec}
    if spec is None and isinstance(h.get("bedFile"), str):
        spec = {"file": h["bedFile"]}
    if spec is None and os.path.exists(os.path.join(folder, "terrain-bed.bin")):
        spec = {"file": "terrain-bed.bin"}
    bed = None
    if isinstance(spec, dict):
        bh = {k: v for k, v in h.items() if k not in ("bands", "meta", "bed", "file")}
        if pick(spec, DTYPE) is not None and pick(spec, DTYPE) != pick(h, DTYPE):
            bh.pop("offset", None); bh.pop("scale", None)
        bh = {k: v for k, v in bh.items() if k not in DTYPE} if pick(spec, DTYPE) is not None else bh
        bed = read_rasters("terrain-bed", {"file": "terrain-bed.bin", **bh, **spec}, folder, 0.01)[0]
        bed.meta = spec
    return surface, bed


@dataclass
class Cells:
    """One uint8 band of a planar cell grid, preserved byte for byte."""
    name: str
    band: str
    raw: np.ndarray
    x0: float   # outer corner of cell (0, 0)
    z0: float
    step: float
    scale: float
    bias: float
    nodata: int | None
    meta: dict

    def encoded(self, encode, w, raw, i, j):
        h = self.step / 2
        return {"kind": "raster", **encode(w, raw, self.x0 + i * self.step + h, self.z0 + j * self.step + h,
                                           self.step, self.scale, self.bias, self.nodata)}

    def tile(self, t):
        k = round(TILE / self.step)
        i, j = round((t[0] * TILE - self.x0) / self.step), round((t[1] * TILE - self.z0) / self.step)
        if i < 0 or j < 0 or i + k > self.raw.shape[1] or j + k > self.raw.shape[0]:
            return None
        return self.raw[j:j + k, i:i + k], i, j


def is_cells(d):
    r = d.get("raster")
    return isinstance(r, dict) and r.get("layout") == "planar" and r.get("encoding") == "uint8" \
        and isinstance(r.get("bands"), list) and abs(TILE / r["cellSize"] - round(TILE / r["cellSize"])) < 1e-9


def read_cells(name, d, folder):
    r = d["raster"]
    buf = np.fromfile(os.path.join(folder, r["file"]), np.uint8)
    W, H, off, out = r["width"], r["height"], 0, []
    for b in r["bands"]:
        off = b.get("offset", off)
        raw = buf[off:off + W * H].reshape(H, W)
        off += W * H
        nodata = b.get("nodata", b.get("noData", 0 if b["name"] == "ndvi" else None))
        meta = {k: b[k] for k in ("unit", "description") if k in b}
        if b["name"] == "ecosystem" and "ecosystemClasses" in r:
            meta["classes"] = r["ecosystemClasses"]
            meta["categorical"] = True
        if name == "canopy" and b["name"] == "height" and "minCanopyHeight" in r:
            meta["minCanopyHeight"] = r["minCanopyHeight"]
        out.append(Cells(f"{name}.{b['name']}", b["name"], raw, r["originX"], r["originZ"], r["cellSize"],
                         b.get("scale", 1), b.get("bias", 0), nodata, meta))
    return out
