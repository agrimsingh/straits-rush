"""python -m geopipe.terrain --area core --base DIR --out DIR --cache DIR"""
import argparse, hashlib, os, pickle, tarfile, time
import numpy as np
import shapely
from scipy import ndimage
from PIL import Image
from shapely.strtree import STRtree

from ..build import envelope, build_base
from ..cli import DEFAULT_WORK
from ..common import r2, write_json
from ..frame import TILE, parse_area
from . import clean, profiles, relief, shape, water, io
from .base import Base
from .grid import Grid, padded, upsample
from .sources import SOURCES, Source

RELEASE = "v1"
PAD = 512
WORK_STEP = 16
EXTRA = {
    "worldcover": Source("worldcover", "ESA WorldCover 10 m 2021 v200", "landcover", 10, "-", "CC BY 4.0",
                         "https://esa-worldcover.org", "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium"),
    "osm": Source("openstreetmap", "OpenStreetMap", "vector", 0, "-", "ODbL 1.0", "https://www.openstreetmap.org/copyright",
                  "© OpenStreetMap contributors"),
}


def context_base(pbf, cov, cache):
    if not pbf:
        return None
    d = os.path.join(cache, "context", f"{cov.name}_{'_'.join(f'{v:g}' for v in cov.bounds)}")
    if not os.path.exists(os.path.join(d, "manifest.json")):
        build_base(pbf, cov, d, margin=PAD)
    return Base(d)


def unpack(cache):
    """Accept either an extracted cache dir or one holding dem-cache.tar."""
    t = os.path.join(cache, "dem-cache.tar")
    if os.path.exists(t) and not os.path.isdir(os.path.join(cache, "gem15")):
        with tarfile.open(t) as f:
            f.extractall(cache, filter="data")


def run(args):
    t0 = time.time()
    log = lambda m: print(f"[{time.time() - t0:6.1f}s] {m}", flush=True)
    area = parse_area(args.area)
    base = Base(args.base)
    cov = base.coverage if base.manifest else area.grow(200).snap()
    if cov != area.grow(200).snap():
        print(f"note: using base coverage {cov.bounds}")
    wy = args.water_y
    g = Grid.cover(cov, args.spacing)
    os.makedirs(args.out, exist_ok=True)
    os.makedirs(args.cache, exist_ok=True)
    unpack(args.cache)

    cg = padded(g, PAD, WORK_STEP)
    key = hashlib.md5(repr((cg, bool(args.osm), open(os.path.join(args.base, "roads.json"), "rb").read(), open(os.path.join(args.base, "buildings.json"), "rb").read() if os.path.exists(os.path.join(args.base, "buildings.json")) else b"",
                            open(clean.__file__).read())).encode()).hexdigest()[:12]
    cp = os.path.join(args.cache, f"clean-{key}.pkl")
    if os.path.exists(cp):
        c, dbg, info = pickle.load(open(cp, "rb"))
    else:
        c, dbg, info = clean.clean(cg, base, args.cache, context_base(args.osm, cov, args.cache))
        pickle.dump((c, dbg, info), open(cp, "wb"))
    log(f"cleaned {info}")

    gy = quay = floor = relief.GROUND_Y
    c2, land, flat = relief.apply(cg, c, g)
    lv = water.levels(base, g, land, wy, gy)
    ids, wet = water.masks(g, base, lv)
    shore_y = np.where(wet, water.continue_land(g, land, ids, wet, lv), 0)
    land = shape.flatten_pads(g, water.continue_land(g, land, ids, wet, lv), base)
    land = np.where(wet, shore_y, np.where(flat | (land < gy + 0.005), gy, land))

    geoms = [l["w"]["geom"] for l in lv]
    tree = STRtree(geoms)
    lvy = np.array([l["y"] for l in lv] or [0.0])
    lvk = np.array([l["w"]["kind"] for l in lv] or [""], object)

    def water_at(x, z):
        wl, wk = np.full(len(x), np.nan), np.full(len(x), "", object)
        i, j = tree.query(shapely.points(x, z), predicate="intersects")
        wl[i], wk[i] = lvy[j], lvk[j]
        return wl, wk

    # fine surface inside coverage, coarse beyond it
    gx0, gz0, gx1, gz1 = g.bounds

    def terrain_at(x, z):
        inside = (x >= gx0) & (x <= gx1) & (z >= gz0) & (z <= gz1)
        v = np.where(inside, g.sample(land, x, z), cg.sample(c2, x, z))
        return np.where(v < gy + 0.005, gy, v)

    net = profiles.solve(base, terrain_at, water_at, gy)
    recs = profiles.records(net)
    log(f"roads solved: {len(recs)} edges")

    h, on_road = shape.press_roads(g, land, net)
    # shaping fades out toward the plain so it never spills onto it
    fade = np.clip(ndimage.distance_transform_edt(~flat) * g.spacing / 40, 0, 1)
    h = land + (h - land) * fade * fade * (3 - 2 * fade)
    h = np.where(wet, shore_y, np.where(flat | (h < gy + 0.005), gy, h))
    bottom = water.bed(g, h, ids, wet, lv)
    if profiles.cut_under(net):
        recs = profiles.records(net)
    log("roads pressed")

    blob, extra = io.encode(h, args.encoding)
    with open(os.path.join(args.out, "terrain.bin"), "wb") as f:
        f.write(blob)
    with open(os.path.join(args.out, "terrain-bed.bin"), "wb") as f:
        f.write(io.encode(bottom, args.encoding)[0])
    used = [SOURCES.get(s) or EXTRA[s] for s in info["used"]] + [EXTRA["osm"]]
    src = [s.id for s in used]

    step = max(1, int(np.ceil(max(g.shape) / 512)))
    prev = h[::step, ::step]
    lo_, hi_ = float(np.floor(h.min())), float(np.ceil(h.max()))
    Image.fromarray(np.rint((prev - lo_) / max(hi_ - lo_, 1) * 255).astype(np.uint8)).save(os.path.join(args.out, "terrain-preview.png"))

    meta = {
        "file": "terrain.bin", "encoding": args.encoding, "endianness": "little", **extra,
        "layout": "row-major: index = row*width + col; x = x0 + col*spacing; z = z0 + row*spacing",
        "x0": g.x0, "z0": g.z0, "width": g.width, "height": g.height, "spacing": g.spacing,
        "samplesPerTile": int(TILE / g.spacing) + 1 if TILE % g.spacing == 0 else None,
        "min": r2(h.min()), "max": r2(h.max()),
        "verticalDatum": "Singapore Height Datum (SHD, y=0)",
        "datumShift": {"from": "EGM2008", "meanOffset": r2(info["shift"]),
                       "method": "y = H_egm2008 + N_egm2008 - N_sgeoid09"},
        "groundY": gy, "waterY": wy, "quayY": quay, "minLandY": floor,
        "surface": "land continued across water; clip water with land polygons",
        "bed": {"file": "terrain-bed.bin", "min": r2(bottom.min()), "max": r2(bottom.max()), "edgeDepth": water.EDGE_DEPTH,
                "maxDepth": water.MAX_DEPTH, "localMaxDepth": water.LOCAL_MAX_DEPTH, "estimated": True,
                "note": "Same grid and encoding as terrain.bin with an illustrative bed carved below water."},
        "water": {"levels": "water-levels.json",
                  "note": "waterY 1.0 is the shared contract level (about the high water mark, 0.96 m SHD)."},
        "flatFraction": round(float((h == gy).mean()), 3),
        "frozenCore": "frozen-core.png in geopipe/terrain fixes the base relief inside the core coverage",
        "flatZones": relief.zones(g, h),
        "preview": {"file": "terrain-preview.png", "width": prev.shape[1], "height": prev.shape[0],
                    "spacing": g.spacing * step, "min": lo_, "max": hi_},
        "licences": [{"id": s.id, "title": s.title, "licence": s.licence, "url": s.url, "credit": s.credit,
                      "resolution": s.resolution} for s in used],
    }
    write_json(os.path.join(args.out, "terrain.json"), envelope("terrain", meta, cov, RELEASE, src))
    write_json(os.path.join(args.out, "road-heights.json"), envelope(
        "road-heights", {"gradeLimits": profiles.GRADE, "items": recs}, cov, RELEASE, src))
    write_json(os.path.join(args.out, "water-levels.json"), envelope(
        "water-levels", {"waterY": wy, "groundY": gy, "quayY": quay, "items": water.records(lv)}, cov, RELEASE, src))
    if args.debug:
        pickle.dump({"cg": cg, "clean": c, "dbg": dbg, "info": info, "land": land.astype(np.float32), "wet": wet,
                     "onRoad": on_road, "net": net}, open(args.debug, "wb"))
    log("done")


def main():
    ap = argparse.ArgumentParser(prog="geopipe.terrain")
    ap.add_argument("--area", default="core")
    ap.add_argument("--base", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", default=os.path.join(DEFAULT_WORK, "terrain"))
    ap.add_argument("--spacing", type=float, default=4.0)
    ap.add_argument("--encoding", choices=["float32", "uint16"], default="float32")
    ap.add_argument("--water-y", type=float, default=water.DEFAULT_WATER_Y)
    ap.add_argument("--osm", help="optional OSM extract for building and road masks beyond the coverage")
    ap.add_argument("--debug", help="pickle intermediate results here (for geopipe.terrain.review)")
    run(ap.parse_args())


if __name__ == "__main__":
    main()
