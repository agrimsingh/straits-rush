"""Bare-earth clean-up: mask structures, reject residual bumps and pits, inpaint and smooth."""
import numpy as np
import shapely
from scipy import ndimage, sparse
from scipy.sparse.linalg import spsolve

from . import sources
from .base import kind, road_class
from .datum import shift_grid
from .grid import Grid


def gsmooth(a, sigma):
    return ndimage.gaussian_filter(a, sigma, mode="nearest")


def nsmooth(a, w, sigma):
    den = gsmooth(w, sigma)
    return gsmooth(a * w, sigma) / np.maximum(den, 1e-9), den


def _penalty(shape, plate, membrane):
    h, w = shape
    n = h * w
    idx = np.arange(n).reshape(h, w)
    cx, cy = idx[:, 1:-1].ravel(), idx[1:-1].ravel()
    k = np.concatenate([cx, cy])
    lo = np.concatenate([cx - 1, cy - w])
    hi = np.concatenate([cx + 1, cy + w])
    m = len(k)
    D2 = sparse.csr_matrix((np.tile([1.0, -2.0, 1.0], m), (np.repeat(np.arange(m), 3), np.column_stack((lo, k, hi)).ravel())), shape=(m, n))
    a = np.concatenate([idx[:, :-1].ravel(), idx[:-1].ravel()])
    b = np.concatenate([idx[:, 1:].ravel(), idx[1:].ravel()])
    D1 = sparse.csr_matrix((np.tile([1.0, -1.0], len(a)), (np.repeat(np.arange(len(a)), 2), np.column_stack((a, b)).ravel())), shape=(len(a), n))
    return (plate * (D2.T @ D2) + membrane * (D1.T @ D1)).tocsc()


def _solve(d, w, plate, membrane):
    mean = (d * w).sum() / max(w.sum(), 1e-9)
    A = _penalty(d.shape, plate, membrane) + sparse.diags(w.ravel() + 1e-7)
    return mean + spsolve(A.tocsc(), (w * (d - mean)).ravel(), permc_spec="MMD_AT_PLUS_A").reshape(d.shape)


def smooth_fill(d, w, length, membrane=0.05):
    """Weighted thin-plate smoothing and inpainting; `length` is the smoothing scale in cells.

    Long scales are solved on a coarser pyramid level."""
    k = 1
    while length / k > 3.0 or max(d.shape) / k > 700 and length / k > 2 and min(d.shape) / k > 64:
        k *= 2
    if k == 1:
        return _solve(d, w, length ** 4, membrane)
    h, wd = d.shape
    ph, pw = -h % k, -wd % k
    W = np.pad(w, ((0, ph), (0, pw)))
    V = np.pad(d * w, ((0, ph), (0, pw)))
    red = lambda a: a.reshape(a.shape[0] // k, k, a.shape[1] // k, k).sum((1, 3))
    W, V = red(W), red(V)
    u = _solve(V / np.maximum(W, 1e-9), W / (k * k), (length / k) ** 4, membrane / (k * k))
    R, C = np.meshgrid((np.arange(h) + 0.5) / k - 0.5, (np.arange(wd) + 0.5) / k - 0.5, indexing="ij")
    return ndimage.map_coordinates(u, [R, C], order=3, mode="nearest")


def fraction(g: Grid, geoms, sub=4):
    """Area fraction of polygons in each cell."""
    s = g.spacing / sub
    f = Grid(g.x0 - g.spacing / 2 + s / 2, g.z0 - g.spacing / 2 + s / 2, g.width * sub, g.height * sub, s)
    return f.mask(geoms).reshape(g.height, sub, g.width, sub).mean(axis=(1, 3))


def context(base, extra=None):
    """Mask inputs from the base layers, optionally extended beyond coverage by a context Base."""
    out = {"bld": [], "wood": [], "site": [], "cut": [], "over": []}
    cov = shapely.box(*base.coverage.bounds)
    for b in (base, extra):
        if b is None:
            continue
        keep = (lambda g: not cov.contains(g.centroid)) if b is extra else (lambda g: True)
        out["bld"] += [(it["geom"], float(it.get("height") or 10)) for it in b.buildings if (it.get("layer") or 0) >= 0 and keep(it["geom"])]
        out["wood"] += [g["geom"] for g in b.green if g["kind"] == "wood"]
        out["site"] += [g["geom"] for g in b.ground if g["kind"] == "construction"]
        out["over"] += [it["geom"].buffer(8) for it in b.bridges if it["form"] == "area"]
        portals, adj = set(), {}
        for e in b.edges:
            k, rc = kind(e), road_class(e)
            if rc in ("service", "residential", "living_street"):
                continue
            if k == "bridge":
                out["over"].append(e["geom"].buffer(e["width"] / 2 + 12))
            elif k == "tunnel":
                portals |= {e["from"], e["to"]}
            else:
                adj.setdefault(e["from"], []).append((e["to"], e))
                adj.setdefault(e["to"], []).append((e["from"], e))
        # open cuttings leading into tunnel portals
        stack = [(n, 400.0) for n in portals if n in adj]
        seen = {n for n, _ in stack}
        while stack:
            n, left = stack.pop()
            for nxt, e in adj.get(n, []):
                out["cut"].append(e["geom"].buffer(e["width"] / 2 + 16))
                if left > e["length"] and nxt not in seen:
                    seen.add(nxt)
                    stack.append((nxt, left - e["length"]))
    return out


def load_sources(g: Grid, cache, primary="gem15"):
    bbox = g.area().grow(60).lonlat_bbox()
    shift = shift_grid(g).astype(float)
    dem = sources.sample_grid(sources.load(primary, bbox, cache), g) + shift
    info = {"shift": float(shift.mean()), "used": [primary] if np.isfinite(dem).any() else []}
    obj = np.full(g.shape, np.nan)
    if info["used"]:
        obj = sources.sample_grid(sources.load("gem15-dsm", bbox, cache), g, 0) + shift - dem
    wc = sources.sample_grid(sources.load("worldcover", bbox, cache), g, order=0)
    if np.isfinite(wc).any():
        info["used"].append("worldcover")
    # large gaps in GEM-15 (whole missing tiles) fall back to GEDTM30, bias-matched where they overlap
    valid = np.isfinite(dem)
    dist = ndimage.distance_transform_edt(~valid) * g.spacing if valid.any() else np.full(g.shape, np.inf)
    far = (wc != 80) & np.isfinite(wc) & (dist > 500)
    fallback = np.zeros(g.shape, bool)
    if far.sum() * g.spacing ** 2 > 1e6 or not valid.any():
        fb = sources.sample_grid(sources.load("gedtm30", bbox, cache), g) + shift
        both = np.isfinite(fb) & valid
        bias = float(np.median(dem[both] - fb[both])) if both.sum() > 1000 else 0.0
        fallback = far & np.isfinite(fb) | ((~valid) & np.isfinite(fb) & (not valid.any()))
        if fallback.any():
            info["used"].append("gedtm30")
            dem = np.where(fallback, fb + bias, dem)
    return dem, obj, wc, fallback, info


def clean(g: Grid, base, cache, extra=None):
    dem, obj, wc, fallback, info = load_sources(g, cache)
    ctx = context(base, extra)
    cell = g.spacing
    px = lambda m: m / cell
    win = lambda m: int(px(m)) | 1

    valid = np.isfinite(dem)
    if not valid.any():
        dem, valid = np.zeros(g.shape), np.ones(g.shape, bool)
    d = np.where(valid, dem, 0.0)
    edge_dist = ndimage.distance_transform_edt(valid)

    bld = fraction(g, [b for b, _ in ctx["bld"]])
    tall = ndimage.maximum_filter(g.burn(sorted(ctx["bld"], key=lambda t: t[1])), 3)
    wood = fraction(g, ctx["wood"])
    site = ndimage.maximum_filter(fraction(g, ctx["site"]), 3)
    over = np.clip(fraction(g, ctx["over"], 2), 0, 1)
    cut = fraction(g, ctx["cut"], 2)
    o = np.nan_to_num(obj, nan=0.0)
    trees = (wc == 10) | (wc == 95) | (wood > 0.5)
    canopy = np.where(trees, np.clip((o - 6) / 8, 0, 1), 0.0)
    canopy = np.maximum(canopy, 0.6 * wood) * (bld < 0.3)
    unmapped = np.where(~trees, np.clip((o - 4) / 10, 0, 1), 0.0)
    struct = np.maximum.reduce([ndimage.maximum_filter(bld, 3), unmapped * ~trees, over])

    # trust: open ground 1, canopy partial (hills are wooded), footprints low, masked cells 0
    w0 = np.where(valid, 1.0, 0.0) * np.where(edge_dist <= 1.5, 0.3, 1.0)
    w0 *= 1 - 0.75 * np.maximum(bld, 0.8 * unmapped)
    w0 *= 1 - 0.4 * canopy
    w0 *= 1 - 0.7 * over

    # iterative rejection of residual bumps and pits
    reject = np.zeros(g.shape, bool)
    for _ in range(2):
        w = np.where(reject, 0.0, w0)
        u = smooth_fill(d, w, px(35))
        res = d - u
        gz, gx = np.gradient(gsmooth(u, 2), cell)
        slope = np.hypot(gx, gz)
        tol = 0.6 + 25 * slope
        # crests of real hills carry large residuals too, so be lenient unless a tall object stands there
        ob = ndimage.maximum_filter(o, 3)
        lenient = np.where(ob < 9, 0.6 + 30 * ndimage.maximum_filter(slope, win(100)) + 0.04 * np.maximum(u - 10, 0), tol)
        reject |= valid & (((struct > 0.3) & (res > lenient + 0.5)) | ((canopy > 0.3) & (res > lenient + 2.0))
                           | (((site > 0.3) | (cut > 0.3)) & (res < -tol - 0.5))
                           | ((struct > 0.6) & (res < -lenient - 0.5))
                           | (np.abs(res) > 1.3 * lenient + 4))
    reject |= ndimage.binary_dilation(reject) & valid & ((struct > 0.3) | (cut > 0.3) | (site > 0.3) | (bld > 0.5))
    u = smooth_fill(d, np.where(reject, 0.0, w0), px(30))
    closed = gsmooth(ndimage.grey_closing(u, size=win(200)), 2)
    reject |= valid & ((cut > 0.3) | (site > 0.3)) & (closed - d > 1.0)
    opened = gsmooth(ndimage.grey_opening(u, size=win(120)), 2)
    reject |= valid & (tall > 20) & (d - opened > 3) & (opened < 12)
    if fallback.any():
        reject |= fallback & (bld > 0.3)
        w0 = np.where(fallback, w0 * 0.15, w0)
    w = np.where(reject, 0.0, w0)

    # relief-adaptive smoothing: hard on the coastal plain, gentle on hills
    top = gsmooth(ndimage.maximum_filter(u, win(200)), 5)
    t = np.clip((top - 6) / 10, 0, 1)
    t = t * t * (3 - 2 * t)
    detail = smooth_fill(d, w + 0.5 * t * (valid & ~reject) * (struct < 0.3), px(16), 0.02)
    broad = smooth_fill(d, w * np.where(bld > 0.5, 0.05, 1.0), px(75), 0.2)
    out = broad * (1 - t) + detail * t
    info["maskedFraction"] = float(reject[valid].mean())
    return out, {"dem": dem, "reject": reject, "obj": obj, "wc": wc, "w": w, "bld": bld, "canopy": canopy, "struct": struct}, info
