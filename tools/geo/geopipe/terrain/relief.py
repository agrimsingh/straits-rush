"""Fixed lowland level: genuine hills rise out of a perfectly flat plain at GROUND_Y.

relief.json holds curated small hills, keep-flat areas and the frozen core definition.
frozen-core.png is the frozen relief field (Uint16, centimetres above GROUND_Y) over the core
working grid. Any run uses that field inside `frozen.bounds` and blends out to the general rule
across `frozen.blend` metres beyond it. Regenerate with `python -m geopipe.terrain.relief <debug.pkl>`.
"""
import json, math, os, pickle, sys
import numpy as np
import shapely
from PIL import Image
from scipy import ndimage
from rasterio.features import shapes
from shapely.geometry import Polygon, box, shape as gshape

from ..common import read_json, polys, shape
from ..frame import AREAS, to_xz
from .grid import Grid, upsample


GROUND_Y = 4.0
THRESHOLD = 8.5     # cleaned height where relief starts
MIN_PROMINENCE = 5.0
MIN_AREA = 40000.0  # m2 above THRESHOLD
RUNOUT = 130.0      # metres of gentle foot around each hill
HERE = os.path.dirname(__file__)
CONFIG = os.path.join(HERE, "relief.json")
FROZEN = os.path.join(HERE, "frozen-core.png")


def sstep(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def smax(a, b, k=1.5):
    m = np.maximum(a, b)
    soft = k * np.clip(1 - np.abs(a - b) / k, 0, 1) ** 2 / 4
    return np.where((a > 0) & (b > 0), m + soft, m)


def remap(h, t=THRESHOLD):
    """Relief above GROUND_Y: zero up to t, a smooth knee, then true height on high ground."""
    e = np.maximum(h - t, 0.0)
    gap, soft, blend = t - GROUND_Y, 3.0, 14.0
    return e * e / (e + soft) + (gap + soft) * (e * e / (e * e + blend * blend))


def bumps_removed(g, h):
    """Cells belonging to relief bodies that are tall and broad enough to be real."""
    above = h > THRESHOLD
    lab, n = ndimage.label(above)
    if not n:
        return above
    idx = np.arange(1, n + 1)
    top = ndimage.maximum(h, lab, idx)
    area = ndimage.sum(above, lab, idx) * g.spacing ** 2
    keep = np.concatenate([[False], (top >= THRESHOLD + MIN_PROMINENCE) & (area >= MIN_AREA)])
    return keep[lab]


def runout(g, r):
    """Extend a concave foot outward from every hill."""
    body = r > 0.3
    if not body.any():
        return r
    sp = g.spacing
    hgt = ndimage.gaussian_filter(ndimage.maximum_filter(r, int(120 / sp) | 1), 3)
    dist = np.maximum(ndimage.distance_transform_edt(~body) * sp - 0, 0)
    dist = ndimage.gaussian_filter(dist, 1.5)
    t = sstep(dist / RUNOUT)
    foot = np.minimum(0.25 * hgt + 0.8, 6.0) * (1 - t) ** 2
    foot = np.where(dist < RUNOUT, foot, 0)
    out = smax(r, foot, 2.0)
    sm = ndimage.gaussian_filter(out, 1.6)
    w = sstep(r / 10)
    out = np.where(out > 0, sm * (1 - w) + out * w, 0)
    return np.where(out > 0.02, out, 0.0)


def general(g, h, cfg):
    keep = ndimage.binary_dilation(bumps_removed(g, h), iterations=1)
    r = np.where(keep, remap(h), 0.0)
    X, Z = g.mesh()
    hs = ndimage.gaussian_filter(h, 2)
    for s in cfg.get("smallHills", []):
        # named low hills that sit under or near the general threshold
        x, z = to_xz(s["lon"], s["lat"])
        c, sn = math.cos(s.get("angle", 0)), math.sin(s.get("angle", 0))
        u, v = (X - x) * c + (Z - z) * sn, -(X - x) * sn + (Z - z) * c
        env = sstep(1 - np.hypot(u / s["rx"], v / s["rz"]))
        rise = np.clip(hs - s["base"], 0, None) * s["gain"]
        rise = np.minimum(rise, s.get("cap", 1e9))
        r = smax(r, rise * np.minimum(env * 1.6, 1))
    r = runout(g, r)
    flat = [Polygon(k["ring"]) for k in cfg.get("keepFlat", [])]
    if flat:
        m = g.mask(flat)
        if m.any():
            d = ndimage.distance_transform_edt(~m) * g.spacing
            r = r * sstep((d - g.spacing) / 120)
    return r


def load_frozen(cfg):
    f = cfg.get("frozen")
    if not f or not os.path.exists(FROZEN):
        return None
    q = np.asarray(Image.open(FROZEN)).astype(float) / 100
    return Grid(f["x0"], f["z0"], q.shape[1], q.shape[0], f["spacing"]), q


def apply(cg, h, g):
    """Return (coarse surface, fine surface, flat mask on the fine grid)."""
    cfg = read_json(CONFIG)
    r = general(cg, h, cfg)
    fz = load_frozen(cfg)
    if fz:
        fg, fr = fz
        f = cfg["frozen"]
        X, Z = cg.mesh()
        x0, z0, x1, z1 = f["bounds"]
        out = np.maximum.reduce([x0 - X, X - x1, z0 - Z, Z - z1, np.zeros_like(X)])
        w = 1 - sstep((out - 2 * fg.spacing) / f["blend"])
        r = w * fg.sample(fr, X, Z) + (1 - w) * r
        r = np.where(r > 1e-6, r, 0.0)
    fine = upsample(cg, r, g).astype(float)
    # stop spline ringing from spreading past the foot
    near = upsample(cg, ndimage.binary_dilation(r > 0).astype(float), g, order=1) > 0.5
    fine = np.where(near & (fine >= 0.005), fine, 0.0)
    return GROUND_Y + r, GROUND_Y + fine, fine == 0


def _vectorise(g, mask, simplify):
    geom = [shapely.transform(gshape(s), lambda c: np.column_stack((c[:, 0], -c[:, 1])))
            for s, v in shapes(mask.astype(np.uint8), mask=mask, transform=g.transform)]
    if not geom:
        return Polygon()
    return shapely.union_all(geom).buffer(g.spacing).buffer(-g.spacing).simplify(simplify)


def zones(g, fine):
    """Flat-zone polygons describing where the shipped grid is exactly GROUND_Y."""
    k = max(1, int(8 // g.spacing))
    sub = Grid(g.x0, g.z0, len(g.xs[::k]), len(g.zs[::k]), g.spacing * k)
    z = _vectorise(sub, fine[::k, ::k] == GROUND_Y, 6).intersection(box(*g.bounds))
    ps = sorted(polys(shapely.make_valid(z), 2000), key=lambda p: (-p.area, p.bounds))
    return [{"id": f"flat{i}", **shape(p), "y": GROUND_Y} for i, p in enumerate(ps)]


def freeze(path):
    D = pickle.load(open(path, "rb"))
    cfg = read_json(CONFIG)
    cg = D["cg"]
    r = general(cg, D["clean"], cfg)
    q = np.clip(np.rint(r * 100), 0, 65535).astype(np.uint16)
    Image.fromarray(q).save(FROZEN, optimize=True)
    b = AREAS["core"].grow(200).snap().bounds
    hills = _vectorise(cg, q > 0, 10).intersection(box(*b))
    cfg["frozen"] = {"bounds": list(b), "field": "frozen-core.png", "x0": cg.x0, "z0": cg.z0, "spacing": cg.spacing,
                     "blend": 300, "hills": [shape(p) for p in polys(hills, 1000)]}
    json.dump(cfg, open(CONFIG, "w"), separators=(",", ":"))


if __name__ == "__main__":
    freeze(sys.argv[1])
