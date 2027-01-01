"""Open elevation sources: remote windowed reads, local caching, sampling in the world frame."""
from dataclasses import dataclass
import io, math, os, sqlite3, zipfile
import numpy as np
import rasterio
import requests
from rasterio.io import MemoryFile
from rasterio.warp import transform as warp_transform
from rasterio.windows import from_bounds, Window
from scipy import ndimage

from .grid import Grid, lonlat

os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "4")
os.environ.setdefault("GDAL_HTTP_RETRY_DELAY", "2")
os.environ.setdefault("GDAL_HTTP_TIMEOUT", "60")
os.environ.setdefault("CPL_VSIL_CURL_CHUNK_SIZE", "1048576")

GEM = "https://storage.googleapis.com/climate-and-sustainability/gem-15_v1.1.0"
COP = "https://copernicus-dem-30m.s3.amazonaws.com"
GEDTM = "https://s3.opengeohub.org/global/dtm/v1.2/gedtm_rf_m_30m_s_20060101_20151231_go_epsg.4326.3855_v1.2.tif"
DELTA = "https://data.4tu.nl"
DELTA_ID = "1da2e70f-6c4d-4b03-86bd-b53e789cc629"
MDT_CSV = "https://zenodo.org/records/23341921/files/DeltaDTM_v1.1.csv"
FAB = "https://data.bris.ac.uk/datasets/s5hqmjcdj8yo2ibzi9b4ew3sn"

COP_CREDIT = ("produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 "
              "provided under COPERNICUS by the European Union and ESA; all rights reserved")


@dataclass(frozen=True)
class Source:
    id: str
    title: str
    kind: str
    resolution: int
    datum: str
    licence: str
    url: str
    credit: str
    shippable: bool = True


SOURCES = {s.id: s for s in [
    Source("gem15", "GEM-15 v1.1 DTM", "DTM", 15, "EGM2008", "CC BY 4.0", GEM,
           "GEM-15 v1.1: This dataset is produced by Google. CC BY 4.0. Batchu et al. 2026, doi:10.31223/X55N75. Modified."),
    Source("gedtm30", "GEDTM30 v1.2", "DTM", 30, "EGM2008", "CC BY 4.0", "https://doi.org/10.5281/zenodo.18887460",
           "GEDTM30 v1.2, Ho et al., OpenGeoHub, PeerJ 13:e19673 (2025), CC BY 4.0. Modified."),
    Source("deltadtm", "DeltaDTM v1.1.1", "DTM", 30, "EGM2008", "CC BY 4.0", "https://doi.org/10.4121/21997565.v4",
           f"DeltaDTM v1.1, Pronk et al. 2024, doi:10.1038/s41597-024-03091-9, CC BY 4.0. Modified. {COP_CREDIT}"),
    Source("cop30", "Copernicus GLO-30", "DSM", 30, "EGM2008", "Copernicus WorldDEM-30 licence (free, full and open)",
           "https://registry.opendata.aws/copernicus-dem/",
           f"{COP_CREDIT}. The organisations in charge of the Copernicus programme by law or by delegation do not incur "
           "any liability for any use of the Copernicus WorldDEM-30"),
    Source("deltadtm-msl", "DeltaDTM v1.1 re-referenced to local MSL (GOCO06s MDT)", "DTM", 30, "local MSL (GOCO06s+MDT)",
           "CC BY-NC-SA 4.0", "https://zenodo.org/records/23341921", "Seeger & Minderhoud 2026, Nature, doi:10.1038/s41586-026-10196-1", False),
    Source("fabdem", "FABDEM V1-2", "DTM", 30, "EGM2008", "CC BY-NC-SA 4.0", "https://doi.org/10.5523/bris.s5hqmjcdj8yo2ibzi9b4ew3sn",
           "FABDEM V1-2, Hawker et al. 2022, University of Bristol", False),
]}


def _ns(lat):
    return f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}"


def _ew(lon):
    return f"{'E' if lon >= 0 else 'W'}{abs(lon):03d}"


class _HttpFile(io.RawIOBase):
    """Seekable read-only file over HTTP range requests, for pulling one member out of a huge zip."""

    def __init__(self, url):
        self.s = requests.Session()
        r = self.s.get(url, headers={"Range": "bytes=0-0"}, timeout=60)
        r.raise_for_status()
        self.url, self.size, self.pos = r.url, int(r.headers["Content-Range"].split("/")[1]), 0
        self.blocks = {}

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, off, whence=0):
        self.pos = (0, self.pos, self.size)[whence] + off
        return self.pos

    def fetch(self, a, b):
        for i in range(4):
            r = self.s.get(self.url, headers={"Range": f"bytes={a}-{b - 1}"}, timeout=300)
            if r.status_code == 206:
                return r.content
        r.raise_for_status()
        raise IOError("range request refused")

    def readinto(self, buf):
        n = min(len(buf), self.size - self.pos)
        if n <= 0:
            return 0
        B = 1 << 20
        out = bytearray()
        while len(out) < n:
            k, o = divmod(self.pos, B)
            if k not in self.blocks:
                last = min(self.size, (k + max(1, math.ceil((n - len(out)) / B))) * B)
                data = self.fetch(k * B, last)
                for i in range(0, len(data), B):
                    self.blocks[k + i // B] = data[i:i + B]
            chunk = self.blocks[k][o:o + n - len(out)]
            out += chunk
            self.pos += len(chunk)
        buf[:n] = out
        return n


def _zip_member(url, suffix):
    with zipfile.ZipFile(io.BufferedReader(_HttpFile(url), 1 << 16)) as z:
        for n in z.namelist():
            if n.endswith(suffix):
                return z.read(n)
    return None


_delta = None


def _delta_zip(lat, lon):
    global _delta
    if _delta is None:
        files = {f["name"]: f["download_url"] for f in requests.get(f"{DELTA}/v2/articles/{DELTA_ID}/files", timeout=60).json()}
        db = sqlite3.connect(":memory:")
        db.deserialize(requests.get(files["deltadtm_tiles.gpkg"], timeout=120).content)
        _delta = {t: files.get(z) for t, z in db.execute("select tile, zipfile from data")}
    return _delta.get(f"DeltaDTM_v1_1_{_ns(lat)}{_ew(lon)}.tif")


_mdt = None


def _mdt_url(lat, lon):
    global _mdt
    if _mdt is None:
        _mdt = {}
        for row in requests.get(MDT_CSV, timeout=120).text.splitlines()[1:]:
            u = row.split(",")[0].strip('"')
            _mdt[u.rsplit("/", 1)[1][14:21]] = u
    return _mdt.get(f"{_ns(lat)}{_ew(lon)}")


def _sign(v):
    return f"{'p' if v >= 0 else 'm'}{abs(v)}"


def tile_sources(src, lat, lon):
    """Return a list of (url | ('zip', url, suffix), bands) for one 1-degree cell."""
    cell = f"{_ns(lat)}{_ew(lon)}"
    if src in ("gem15", "gem15-dsm"):
        b = f"{_sign(lat // 10 * 10)}_{_sign(lon // 10 * 10)}/w{_sign(lon).lstrip('p')}s{_sign(lat).lstrip('p')}"
        return (f"{GEM}/{b}/dtm/zall/mosaic.tif", [1]) if src == "gem15" else (f"{GEM}/{b}/dsm/zall/mosaic.tif", [1, 2, 5])
    if src == "cop30":
        n = f"Copernicus_DSM_COG_10_{_ns(lat)}_00_{_ew(lon)}_00_DEM"
        return f"{COP}/{n}/{n}.tif", [1]
    if src == "gedtm30":
        return GEDTM, [1]
    if src == "deltadtm":
        z = _delta_zip(lat, lon)
        return (("zip", z, f"DeltaDTM_v1_1_{cell}.tif"), [1]) if z else None
    if src == "deltadtm-msl":
        u = _mdt_url(lat, lon)
        return (u, [1]) if u else None
    if src == "fabdem":
        a, o = lat // 10 * 10, lon // 10 * 10
        return ("zip", f"{FAB}/{_ns(a)}{_ew(o)}-{_ns(a + 10)}{_ew(o + 10)}_FABDEM_V1-2.zip", f"{cell}_FABDEM_V1-2.tif"), [1]
    if src == "worldcover":
        a, o = lat // 3 * 3, lon // 3 * 3
        return f"https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{_ns(a)}{_ew(o)}_Map.tif", [1]
    raise KeyError(src)


def _window(ds, bands, bbox, path, raw=False):
    w, s, e, n = bbox
    xs, ys = warp_transform("EPSG:4326", f"EPSG:{ds.crs.to_epsg() or 4326}", [w, e, w, e], [s, s, n, n])
    win = from_bounds(min(xs) - 0, min(ys), max(xs), max(ys), ds.transform)
    win = Window(math.floor(win.col_off) - 3, math.floor(win.row_off) - 3, math.ceil(win.width) + 7, math.ceil(win.height) + 7)
    win = win.intersection(Window(0, 0, ds.width, ds.height))
    a = ds.read(bands, window=win)
    if not raw:
        a = a.astype(np.float32)
        nd = ds.nodata
        if nd is not None and not math.isnan(nd):
            a[a == nd] = np.nan
        a[(a < -500) | (a > 9000)] = np.nan
    prof = dict(driver="GTiff", width=a.shape[2], height=a.shape[1], count=a.shape[0], dtype=a.dtype, crs=ds.crs,
                transform=ds.window_transform(win), compress="deflate", predictor=2 if raw else 3, tiled=True,
                nodata=0 if raw else np.nan)
    with rasterio.open(path + ".tmp", "w", **prof) as o:
        o.write(a)
        o.update_tags(**{k: v for k, v in ds.tags().items()})
    os.replace(path + ".tmp", path)


def _enclosing(d, bb):
    for f in sorted(os.listdir(d)):
        if f.endswith(".tif"):
            w, s, e, n = map(float, f[:-4].split("_"))
            if w <= bb[0] + 1e-6 and s <= bb[1] + 1e-6 and e >= bb[2] - 1e-6 and n >= bb[3] - 1e-6:
                return os.path.join(d, f)
    return None


def load(src, bbox, cache):
    """Cached native-grid windows covering bbox (w, s, e, n). Returns a list of (array, transform, epsg)."""
    w, s, e, n = bbox
    # quantise the request outward so nearby areas share cache entries
    q = 0.05
    out = []
    d = os.path.join(cache, src)
    os.makedirs(d, exist_ok=True)
    for lat in range(math.floor(s), math.floor(n - 1e-9) + 1):
        for lon in range(math.floor(w), math.floor(e - 1e-9) + 1):
            bb = (max(lon, math.floor(w / q) * q), max(lat, math.floor(s / q) * q),
                  min(lon + 1, math.ceil(e / q) * q), min(lat + 1, math.ceil(n / q) * q))
            path = os.path.join(d, "_".join(f"{v:.2f}" for v in bb) + ".tif")
            path = _enclosing(d, bb) or path
            if os.path.exists(path + ".none"):
                continue
            if not os.path.exists(path):
                print(f"fetch {src} {bb}", flush=True)
                t = tile_sources(src, lat, lon)
                data = None
                if t and isinstance(t[0], tuple):
                    data = _zip_member(t[0][1], t[0][2])
                    t = t if data else None
                elif t and requests.head(t[0], timeout=60).status_code in (403, 404):
                    t = None
                if not t:
                    open(path + ".none", "w").close()
                    continue
                raw = src == "worldcover"
                if data:
                    with MemoryFile(data) as m, m.open() as ds:
                        _window(ds, t[1], bb, path, raw)
                else:
                    env = rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR")
                    with env, rasterio.open("/vsicurl/" + t[0]) as ds:
                        _window(ds, t[1], bb, path, raw)
            with rasterio.open(path) as ds:
                out.append((ds.read(), ds.transform, ds.crs.to_epsg() or 4326))
    return out


def sample(parts, x, z, band=0, order=1):
    """Sample mosaicked native windows at world positions. NaN where there is no data."""
    lon, lat = lonlat(x, z)
    shp = lon.shape
    lon, lat = lon.ravel(), lat.ravel()
    out = np.full(lon.shape, np.nan, np.float32)
    for a, tr, epsg in parts:
        arr = a[band].astype(np.float32)
        if epsg == 4326:
            px, py = lon, lat
        else:
            px, py = (np.asarray(v) for v in warp_transform("EPSG:4326", f"EPSG:{epsg}", lon, lat))
        inv = ~tr
        c = inv.a * px + inv.b * py + inv.c - 0.5
        r = inv.d * px + inv.e * py + inv.f - 0.5
        if order == 0:
            v = ndimage.map_coordinates(arr, [r, c], order=0, mode="nearest")
        else:
            valid = np.isfinite(arr)
            if valid.all():
                v = ndimage.map_coordinates(arr, [r, c], order=1, mode="nearest")
            else:
                num = ndimage.map_coordinates(np.where(valid, arr, 0), [r, c], order=1, mode="nearest")
                den = ndimage.map_coordinates(valid.astype(np.float32), [r, c], order=1, mode="nearest")
                v = np.where(den > 0.5, num / np.maximum(den, 1e-6), np.nan)
        inside = (r > -0.5) & (c > -0.5) & (r < arr.shape[0] - 0.5) & (c < arr.shape[1] - 0.5)
        take = inside & np.isnan(out)
        out[take] = v[take]
    return out.reshape(shp)


def sample_grid(parts, g: Grid, band=0, order=1):
    if parts and any(p[2] != 4326 for p in parts) and g.width * g.height > 200000:
        # exact projection on a sparse lattice, interpolated in between (sub-centimetre error)
        rr = np.linspace(0, g.height - 1, 33)
        cc = np.linspace(0, g.width - 1, 33)
        out = np.full(g.shape, np.nan, np.float32)
        X, Z = np.meshgrid(g.x0 + cc * g.spacing, g.z0 + rr * g.spacing)
        lon, lat = lonlat(X, Z)
        R, C = np.meshgrid(np.linspace(0, 32, g.height), np.linspace(0, 32, g.width), indexing="ij")
        for a, tr, epsg in parts:
            px, py = warp_transform("EPSG:4326", f"EPSG:{epsg}", lon.ravel(), lat.ravel())
            inv = ~tr
            c = (inv.a * np.asarray(px) + inv.c - 0.5).reshape(X.shape)
            r = (inv.e * np.asarray(py) + inv.f - 0.5).reshape(X.shape)
            r = ndimage.map_coordinates(r, [R, C], order=1)
            c = ndimage.map_coordinates(c, [R, C], order=1)
            arr = a[band].astype(np.float32)
            valid = np.isfinite(arr)
            num = ndimage.map_coordinates(np.where(valid, arr, 0), [r, c], order=1, mode="nearest")
            den = ndimage.map_coordinates(valid.astype(np.float32), [r, c], order=1, mode="nearest")
            v = np.where(den > 0.5, num / np.maximum(den, 1e-6), np.nan)
            inside = (r > -0.5) & (c > -0.5) & (r < arr.shape[0] - 0.5) & (c < arr.shape[1] - 0.5)
            take = inside & np.isnan(out)
            out[take] = v[take]
        return out
    X, Z = g.mesh()
    return sample(parts, X, Z, band, order)
