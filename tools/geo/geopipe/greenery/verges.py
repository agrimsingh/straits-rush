"""Planting lines along roadside verges and centre medians."""
from collections import defaultdict
import numpy as np
import shapely
from scipy import ndimage as nd


from ..common import lines

STEP = 3.0
OFFS = np.arange(0.5, 20.5, 0.5)
FREE, WALK, ROAD, BLOCK = 0, 1, 2, 3
# rank -> (default offset from kerb, max offset, nominal verge width)
VERGE = {6: (4.0, 8, 3.0), 5: (3.0, 6, 2.5), 4: (2.5, 5.5, 2.0), 3: (2.0, 5, 2.0), 2: (1.8, 4.5, 1.8), 1: (1.6, 4, 1.5)}


def road_chains(site, rank):
    """Merge consecutive edges sharing way and road class so that short edges still carry trees."""
    groups = defaultdict(list)
    for i, e in enumerate(site.roads):
        r = rank(e)
        if r == 0 or e["bridge"] or e.get("passage") or e.get("covered") or e.get("roundabout") or (e.get("layer") or 0) != 0:
            continue
        groups[(e.get("name") or e["way"], r, bool(e.get("link")), round(site.road_half[i]))].append(i)
    out = []
    for key, ids in sorted(groups.items(), key=lambda kv: (-kv[0][1], kv[0][0])):
        merged = shapely.line_merge(shapely.MultiLineString([site.road_lines[i] for i in ids]))
        tree = shapely.STRtree(site.road_lines[ids])
        for l in lines(merged):
            if l.length >= 2 * STEP:
                out.append((key, l, ids, tree))
    return out


def sample_verges(site, rank):
    """Rows of candidate stations: dict of arrays."""
    g = site.g
    cls = np.full(g.shape, FREE, np.uint8)
    cls[g.mask([l.buffer(min(h, 1.0), quad_segs=1) for l, h in zip(site.path_lines, site.path_half)])] = WALK
    cls[site.m_bld | site.m_water | site.m_other | site.m_hard] = BLOCK
    cls[g.mask(site.road_geoms)] = ROAD
    rows = []
    for ci, ((name, r, link, _), l, ids, tree) in enumerate(road_chains(site, rank)):
        n = int(l.length // STEP)
        d = (np.arange(n) + 0.5) * (l.length / n)
        P = shapely.get_coordinates(shapely.line_interpolate_point(l, d))
        T = shapely.get_coordinates(shapely.line_interpolate_point(l, d + 1.5)) - shapely.get_coordinates(shapely.line_interpolate_point(l, np.maximum(d - 1.5, 0)))
        T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
        eid = np.array(ids)[tree.query_nearest(shapely.points(P), all_matches=False)[1]]
        # a merged chain may run against an edge's own direction
        fwd = np.array([np.dot(np.subtract(site.roads[e]["points"][-1], site.roads[e]["points"][0]), t) >= 0 for e, t in zip(eid, T)])
        dflt, mx, vw = VERGE[r]
        for side in (1, -1):
            N = np.column_stack((T[:, 1], -T[:, 0])) * side  # side 1 = left of the chain
            half = np.where(fwd == (side == 1), site.road_side[eid, 0], site.road_side[eid, 1])
            Q = P[:, None, :] + N[:, None, :] * (half[:, None] + OFFS[None, :])[..., None]
            C = g.at(cls, Q[..., 0], Q[..., 1])
            C[~g.inside(Q[..., 0], Q[..., 1])] = BLOCK
            # stop at first road/block
            hard = C >= ROAD
            hard[:, :2] &= C[:, :2] == BLOCK
            first = np.where(hard.any(1), hard.argmax(1), len(OFFS))
            gap = np.where(first < len(OFFS), OFFS[np.minimum(first, len(OFFS) - 1)], 99.0)
            hitroad = C[np.arange(n), np.minimum(first, len(OFFS) - 1)] == ROAD
            hitroad &= first < len(OFFS)
            med = hitroad & (gap <= (16 if r >= 3 else 10))
            walk = (C == WALK) & (np.arange(len(OFFS))[None, :] < first[:, None])
            wstart = np.where(walk.any(1), OFFS[walk.argmax(1)], 99.0)
            off = np.full(n, dflt, np.float32)
            wstart = nd.median_filter(wstart, 7, mode="nearest")
            inner = (wstart >= 2.0) & (wstart <= mx + 2)
            off[inner] = np.clip(wstart[inner] - 0.8, 1.2, mx)
            outer = wstart < 2.0
            if outer.any():
                after = (C[:, 2:] == FREE) & (OFFS[2:] > wstart[:, None] + 1.0)
                o2 = OFFS[2:][after.argmax(1)] + 1.0
                off[outer] = np.where(after[outer].any(1) & (o2[outer] <= mx + 1), o2[outer], np.nan)
            tight = ~med & (gap < mx + 1)
            off[tight] = np.minimum(off[tight], np.where(gap[tight] >= 2.5, gap[tight] / 2 + 0.1, np.nan))
            off[med] = (gap[med] - 0.25) / 2
            off[med & (gap < 2.0)] = np.nan
            ok = np.isfinite(off)
            if ok.sum() < 3:
                continue
            # steady the planting line
            f = np.where(ok, off, np.nanmedian(off))
            sm = nd.uniform_filter1d(nd.median_filter(f, 9, mode="nearest"), 5, mode="nearest")
            off2 = np.where(med, np.clip(sm, f - 0.6, f + 0.6), sm)
            ok &= np.abs(off2 - f) < 2.5
            i = np.nonzero(ok)[0]
            X = P[i] + N[i] * (half[i] + off2[i])[:, None]
            width = np.where(med[i], np.minimum(gap[i] - 0.8, 6), np.minimum(vw, np.minimum(gap[i], wstart[i]) - 0.6))
            width = np.where(outer[i] & ~med[i], vw, np.maximum(width, 0.8))
            rows.append(np.column_stack((X, T[i], N[i], np.full(len(i), ci), np.full(len(i), side), eid[i],
                                         np.full(len(i), r), med[i], gap[i], np.maximum(width, 0.8), d[i],
                                         np.full(len(i), float(link)))))
    cols = "x z tx tz nx nz chain side edge rank med gap width along link".split()
    A = np.concatenate(rows) if rows else np.zeros((0, len(cols)))
    V = {c: A[:, k] for k, c in enumerate(cols)}
    for c in ("chain", "side", "edge", "rank"):
        V[c] = V[c].astype(int)
    V["med"], V["link"] = V["med"] > 0, V["link"] > 0
    return V


def median_owner(V):
    """Each median is planted once: drop stations facing a median already sampled."""
    keep = np.ones(len(V["x"]), bool)
    pts = np.column_stack((V["x"], V["z"]))
    cell, seen = 6.0, defaultdict(list)
    for i in np.nonzero(V["med"])[0]:
        x, z = pts[i]
        cx, cz = int(x // cell), int(z // cell)
        dup = False
        for a in (cx - 1, cx, cx + 1):
            for b in (cz - 1, cz, cz + 1):
                for j in seen.get((a, b), ()):
                    if V["chain"][j] != V["chain"][i] and abs(pts[j, 0] - x) < 4 and abs(pts[j, 1] - z) < 4:
                        dup = True
                        break
                if dup:
                    break
            if dup:
                break
        if dup:
            keep[i] = False
        else:
            seen[(cx, cz)].append(i)
    return keep


def near_junctions(V, site, rank):
    """True where another public road meets the station's road across or from its side."""
    out = np.zeros(len(V["x"]), bool)
    idx = [i for i, e in enumerate(site.roads) if rank(e) > 0]
    if not idx or not len(out):
        return out
    tree = shapely.STRtree(site.road_lines[idx])
    pts = shapely.points(V["x"], V["z"])
    a, b = tree.query(pts, predicate="dwithin", distance=22.0)
    b = np.array(idx)[b]
    b_ok = ~V["med"][a]
    a, b = a[b_ok], b[b_ok]
    L = site.road_lines[b]
    d = shapely.line_locate_point(L, pts[a])
    diff = shapely.get_coordinates(shapely.line_interpolate_point(L, d + 1)) - shapely.get_coordinates(shapely.line_interpolate_point(L, np.maximum(d - 1, 0)))
    diff /= np.maximum(np.linalg.norm(diff, axis=1, keepdims=True), 1e-9)
    dot = np.abs(diff[:, 0] * V["tx"][a] + diff[:, 1] * V["tz"][a])
    clear = shapely.distance(L, pts[a]) - site.road_half[b]
    need = np.where(V["rank"][a] >= 3, 7.0, 5.0)
    out[a[(dot < 0.6) & (clear < need)]] = True
    return out
