"""Water levels and the separate illustrative bed below cutsLand water."""
import numpy as np
import shapely
from scipy import ndimage
from shapely.strtree import STRtree

from ..common import r2
from .grid import Grid

DEFAULT_WATER_Y = 1.0
EDGE_DEPTH = 1.0
MAX_DEPTH = {"sea": 6.0, "reservoir": 5.0, "bay": 5.0, "harbour": 6.0, "dock": 5.0, "river": 3.0, "canal": 2.0, "lake": 2.0}
LOCAL_MAX_DEPTH = 1.2
LOCAL_FREEBOARD = 0.5
BANK_FALL = 0.15  # steepest descent of a hillside into water
QUAY_STRIP = 30.0  # flat strip kept along connected water
MAIN = ("sea", "reservoir", "river", "bay", "harbour", "dock")


def levels(base, g, ground, water_y, ground_y):
    """Assign a shore level and a surface level to every cutsLand water body."""
    items = [w for w in base.water if w.get("cutsLand")]
    geoms = [w["geom"] for w in items]
    tree = STRtree(geoms)
    comp = [-1] * len(items)
    groups = []
    for i in range(len(items)):
        if comp[i] >= 0:
            continue
        comp[i] = len(groups)
        stack, grp = [i], []
        while stack:
            j = stack.pop()
            grp.append(j)
            for k in sorted(int(v) for v in tree.query(geoms[j].buffer(1.0), predicate="intersects")):
                if comp[k] < 0:
                    comp[k] = len(groups)
                    stack.append(k)
        groups.append(grp)
    out = [None] * len(items)
    for grp in groups:
        hull = shapely.union_all([geoms[j] for j in grp])
        pts = shapely.get_coordinates(shapely.segmentize(hull.buffer(12).boundary, 8))
        shore = float(np.percentile(g.sample(ground, pts[:, 0], pts[:, 1]), 30))
        kinds = {items[j]["kind"] for j in grp}
        area = sum(items[j]["areaM2"] for j in grp)
        main = "sea" in kinds or (kinds & set(MAIN) and area > 50000 and (shore < ground_y + 6 or "reservoir" not in kinds))
        if main or shore < ground_y + 0.5:
            y, shore, how = water_y, ground_y, "connected"
        else:
            shore, how = r2(shore), "estimated"
            y = shore - LOCAL_FREEBOARD
        for j in grp:
            w = items[j]
            big = area > 50000
            depth = MAX_DEPTH.get(w["kind"], 2.0) if how == "connected" else LOCAL_MAX_DEPTH
            out[j] = {"w": w, "y": r2(y), "shore": shore, "how": how, "depth": depth, "big": big}
    return out


def masks(g, base, lv):
    ids = g.burn([(l["w"]["geom"], i + 1) for i, l in sorted(enumerate(lv), key=lambda t: -t[1]["w"]["areaM2"])], dtype="int32")
    if not base.land:
        return ids, ~~_cover(g, [l["w"]["geom"] for l in lv])
    return ids, ~_cover(g, [l["geom"] for l in base.land])


def _cover(g, geoms):
    """Mask that treats samples lying exactly on the coverage edge consistently on all four sides."""
    m = g.mask(geoms)
    sp = g.spacing * 0.01
    m[:, 0] |= Grid(g.x0 + sp, g.z0, 1, g.height, g.spacing).mask(geoms)[:, 0]
    m[:, -1] |= Grid(g.bounds[2] - sp, g.z0, 1, g.height, g.spacing).mask(geoms)[:, 0]
    m[0] |= Grid(g.x0, g.z0 + sp, g.width, 1, g.spacing).mask(geoms)[0]
    m[-1] |= Grid(g.x0, g.bounds[3] - sp, g.width, 1, g.spacing).mask(geoms)[0]
    return m


def _fields(g, ids, lv):
    dist, (ri, ci) = ndimage.distance_transform_edt(ids == 0, return_indices=True)
    near = ids[ri, ci] - 1
    f = lambda k: np.array([l[k] for l in lv], float)[near]
    return dist * g.spacing, f("y"), f("shore"), f("depth")


def continue_land(g, land, ids, wet, lv):
    """Carry the shore level across each water body, easing hillsides down to meet it."""
    if not lv or not (ids > 0).any():
        return land
    conn = np.array([False] + [l["how"] == "connected" and l["big"] for l in lv])
    out = land
    cids = np.where(conn[ids], ids, 0)
    if (cids > 0).any():
        dist, _, shore, _ = _fields(g, cids, lv)
        e = np.maximum(dist - QUAY_STRIP, 0)
        out = np.minimum(out, shore + 0.35 * e * e / (e + 80))
    loc = np.array([False] + [l["how"] != "connected" for l in lv])
    lids = np.where(loc[ids], ids, 0)
    if (lids > 0).any():
        dist, _, shore, _ = _fields(g, lids, lv)
        out = np.minimum(out, shore + BANK_FALL * dist)
    _, _, shore, _ = _fields(g, ids, lv)
    return np.where(wet, shore, out)


def bed(g, land, ids, wet, lv):
    if not lv or not (ids > 0).any():
        return land
    _, Y, _, D = _fields(g, ids, lv)
    dist_in = ndimage.distance_transform_edt(wet) * g.spacing
    edge = np.minimum(EDGE_DEPTH, D)
    Ds = np.minimum(ndimage.gaussian_filter(D, 24 / g.spacing, mode="nearest"), D + 1)
    ramp = np.clip((dist_in - g.spacing) / (Ds * 16), 0, 1)
    depth = edge + np.maximum(Ds - edge, 0) * ramp * ramp * (3 - 2 * ramp)
    return np.where(wet, Y - depth, land)


def records(lv):
    return [{"id": l["w"]["id"], "water": l["w"]["id"], "kind": l["w"]["kind"], "name": l["w"].get("name"),
             "surfaceY": l["y"], "shoreY": l["shore"], "baseSurfaceY": l["w"].get("surfaceY"), "levelSource": l["how"],
             "estimated": l["how"] == "estimated", "edgeDepth": min(EDGE_DEPTH, l["depth"]), "maxDepth": l["depth"]} for l in lv]
