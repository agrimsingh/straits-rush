"""Fetch, cache and reproject source data."""
import glob, hashlib, html, json, math, os, re, shutil, tarfile, tempfile, time, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path

import numpy as np
import osmium
import pyogrio
import pyogrio.raw
import shapely
from pyproj import Transformer

from ..common import read_json
from ..frame import LAT0, LON0, M_PER_DEG_LAT, M_PER_DEG_LON, to_lat, to_lon

DATAMALL = "https://datamall.lta.gov.sg"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"
DGS = {"bicycle_rack": "d_937424cca6d1617288a82a7aeb89f76d"}

# Layer prefix -> columns read. Surveyor and officer fields are never read.
LTA_LAYERS = {
    "KerbLine": [], "LaneMarking": ["TYP_CD", "LVL_NUM", "RD_CD"],
    "ArrowMarking": ["TYP_CD", "LVL_NUM", "BEARG_NUM", "RD_CD"],
    "WordMarking": ["DESC_TXT", "BEARG_NUM", "LVL_NUM", "RD_CD"], "StreetPaint": [], "DetectorLoop": [],
    "RoadCrossing": [], "TrafficLight": ["TYP_CD", "BEARG_NUM", "LVL_NUM", "RD_CD"],
    "TrafficSign": ["TYP_CD", "BEARG_NUM", "MOUNT_MTD_", "LVL_NUM", "TYP_CD_DES"],
    "LampPost": ["LAMPPOST_N", "LVL_NUM", "RD_CD"], "Bollard": [], "GuardRail": [], "Railing": [],
    "ControlBox": [], "ConvexMirror": ["BEARG_NUM", "LVL_NUM", "RD_CD"], "RoadHump": [],
    "SpeedRegulatingStrip": [], "TaxiStand": ["LVL_NUM", "TYPE_CD", "TYP_CD", "NO_LOTS", "LOC_NUM", "LOC_DESC", "RD_CD"],
    "PassengerPickupBay": [], "RetainingWall": [], "CoveredLinkWay": [],
    "PedestrainOverheadbridge_UnderPass": ["TYP_CD", "LVL_NUM", "BRDG_NUM", "SHLTR_IND", "MIN_HT_NUM", "BCYL_WHL_R", "LIFT_IND", "RD_CD"],
    "VehicleBridge_FlyOver_Underpass": ["TYP_CD", "MIN_HT_NUM", "STRUC_NAM", "RD_CD"],
    "ERPGantry": ["TYP_CD", "MIN_HT_NUM", "LVL_NUM", "GNTRY_NUM", "RD_CD"],
    "Footpath": [], "CyclingPath": ["CYL_PATH_C", "LVL_NUM", "WIDTH", "IS_SHARING", "TYP_MATERI", "SPEED", "ONEWAY", "Name"],
    "RoadSectionLine": ["RD_CD", "RD_CATG_NA"], "SchoolZone": ["SITENAME"], "SilverZone": ["SITENAME"],
    "BusStopLocation": ["BUS_STOP_N", "BUS_ROOF_N", "LOC_DESC", "LVL_NUM"],
}

TO_LL = Transformer.from_crs(3414, 4326, always_xy=True)
TO_SVY = Transformer.from_crs(4326, 3414, always_xy=True)


def get(url, headers=None, timeout=120, tries=5):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or i == tries - 1:
                raise
        except (urllib.error.URLError, TimeoutError):
            if i == tries - 1:
                raise
        time.sleep(6 * (i + 1))


def download(url, path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = f"{path}.part"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=300) as r, open(tmp, "wb") as f:
        shutil.copyfileobj(r, f, 1 << 20)
    os.replace(tmp, path)
    return path


def find_lta_zip(cache, prefix):
    hits = sorted(glob.glob(os.path.join(cache, "lta", f"{prefix}_*.zip")))
    hits = [h for h in hits if re.fullmatch(rf"{prefix}_[A-Za-z]+\d*\.zip", os.path.basename(h))]
    return hits[-1] if hits else None


_links = None


def lta_zip(cache, prefix):
    """Cached DataMall archive for a layer; file names carry a changing month suffix."""
    global _links
    hit = find_lta_zip(cache, prefix)
    if hit:
        return hit
    if _links is None:
        page = get(f"{DATAMALL}/content/datamall/en/static-data.html").decode("utf-8", "replace")
        _links = sorted(set(re.findall(r'/content/dam/datamall/datasets/Geospatial/[^/"]+\.zip', page)))
    for link in _links:
        name = link.rsplit("/", 1)[1]
        if re.fullmatch(rf"{prefix}_[A-Za-z]+\d*\.zip", name):
            print("downloading", name)
            return str(download(DATAMALL + urllib.parse.quote(link), os.path.join(cache, "lta", name)))
    raise FileNotFoundError(f"LTA layer {prefix} not listed on DataMall")


def extract_shp(zpath, dest):
    shp = None
    with zipfile.ZipFile(zpath) as zf:
        for m in zf.infolist():
            base = m.filename.replace("\\", "/").rsplit("/", 1)[-1]
            if base.lower().endswith((".shp", ".shx", ".dbf", ".cpg", ".prj")):
                out = os.path.join(dest, base)
                with zf.open(m) as s, open(out, "wb") as d:
                    shutil.copyfileobj(s, d)
                if base.lower().endswith(".shp"):
                    shp = out
    return shp


def ll_to_xz(c):
    return np.column_stack(((c[:, 0] - LON0) * M_PER_DEG_LON, -(c[:, 1] - LAT0) * M_PER_DEG_LAT))


def svy_to_xz(c):
    lon, lat = TO_LL.transform(c[:, 0], c[:, 1])
    return ll_to_xz(np.column_stack((lon, lat)))


def svy_bbox(area):
    xs = [area.min_x, area.max_x, area.min_x, area.max_x]
    zs = [area.min_z, area.min_z, area.max_z, area.max_z]
    e, n = TO_SVY.transform([to_lon(x) for x in xs], [to_lat(z) for z in zs])
    return (min(e), min(n), max(e), max(n))


def stable_key(geom, *attrs):
    """Id fragment from source coordinates, independent of the requested area."""
    c = np.round(shapely.get_coordinates(geom), 1)
    blob = c.tobytes() + "|".join("" if a is None else str(a) for a in attrs).encode()
    return hashlib.blake2s(blob, digest_size=5).hexdigest()


def read_lta(cache, prefix, area):
    """[(key, geometry in x/z, attrs)] for one LTA layer."""
    with tempfile.TemporaryDirectory() as tmp:
        shp = extract_shp(lta_zip(cache, prefix), tmp)
        have = set(pyogrio.read_info(shp)["fields"])
        cols = [c for c in LTA_LAYERS[prefix] if c in have]
        meta, _, wkb, data = pyogrio.raw.read(shp, columns=cols, bbox=svy_bbox(area))
    if len(wkb) == 0:
        return []
    g = shapely.force_2d(shapely.from_wkb(wkb))
    keep = [i for i in range(len(g)) if g[i] is not None and not g[i].is_empty]
    cols = [c.tolist() for c in data]
    names = list(meta["fields"])
    out, seen = [], set()
    src = g[keep]
    xz = shapely.transform(src, svy_to_xz) if keep else src
    for j, i in enumerate(keep):
        a = {}
        for n, c in zip(names, cols):
            v = c[i]
            if isinstance(v, str):
                v = v.strip() or None
            elif isinstance(v, float) and math.isnan(v):
                v = None
            a[n] = v
        k = stable_key(src[j], a.get("TYP_CD"), a.get("BEARG_NUM"), a.get("DESC_TXT"), a.get("LVL_NUM"))
        if k in seen:
            continue
        seen.add(k)
        out.append((k, xz[j], a))
    return out


def dgs_file(cache, name):
    path = Path(cache) / "dgs" / f"{name}.geojson"
    if path.exists():
        return path
    base = f"https://api-open.data.gov.sg/v1/public/api/datasets/{DGS[name]}"
    for i in range(20):
        for step in ("initiate-download", "poll-download"):
            url = (json.loads(get(f"{base}/{step}")).get("data") or {}).get("url")
            if url:
                return download(url, path)
        time.sleep(8)
    raise RuntimeError(f"data.gov.sg download for {name} did not start")


def read_dgs(cache, name, area):
    feats = read_json(dgs_file(cache, name))["features"]
    out = []
    for f in feats:
        g = f.get("geometry")
        if not g or g["type"] != "Point":
            continue
        lon, lat = g["coordinates"][:2]
        x, z = ll_to_xz(np.array([[lon, lat]]))[0]
        if not area.contains(x, z):
            continue
        p = dict(f.get("properties") or {})
        if "Description" in p and "<th>" in (p["Description"] or ""):
            p = {k: html.unescape(v).strip() for k, v in re.findall(r"<th>(.*?)</th>\s*<td>(.*?)</td>", p["Description"])}
        out.append((stable_key(shapely.Point(round(x, 1), round(z, 1))), float(x), float(z), p))
    return out


def find_pbf(cache, area_name, cov):
    cands = [os.path.join(cache, f"{area_name}.osm.pbf"), os.path.join(cache, "raw", f"{area_name}.osm.pbf"),
             os.path.join(cache, "osm", f"{area_name}.osm.pbf")]
    cands += sorted(glob.glob(os.path.join(cache, "*.osm.pbf")) + glob.glob(os.path.join(cache, "..", "osm", "*.osm.pbf")),
                    key=os.path.getsize)
    w, s, e, n = cov.lonlat_bbox()
    for c in cands:
        if not os.path.exists(c):
            continue
        r = osmium.io.Reader(c, osmium.osm.osm_entity_bits.NOTHING)
        b = r.header().box()
        r.close()
        if not b.valid() or (b.bottom_left.lon <= w + 0.001 and b.bottom_left.lat <= s + 0.001
                             and b.top_right.lon >= e - 0.001 and b.top_right.lat >= n - 0.001):
            return c
    raise FileNotFoundError(f"no OSM extract covering the area in {cache}; pass --pbf")


def unpack_cache(cache, local):
    """Accept a cache holding loose zips and *.tar bundles; returns a writable cache dir."""
    c = Path(cache)
    tars, zips = sorted(c.glob("*.tar")), sorted(c.glob("*.zip"))
    zips = [z for z in zips if z.name != "Traffic_Count_Data.zip"]
    if not tars and not zips:
        return cache
    local = Path(local)
    (local / "lta").mkdir(parents=True, exist_ok=True)
    for t in tars:
        with tarfile.open(t) as tf:
            tf.extractall(local, filter="data")
    for z in zips:
        shutil.copy(z, local / "lta" / z.name)
    for f in c.glob("*.gz"):
        shutil.copy(f, local / f.name)
    return str(local)
