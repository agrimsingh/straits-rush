"""trees.json: surveyed trees, verge planting and crowns detected in canopy."""
import math, re
from collections import defaultdict

import numpy as np
import shapely
from scipy import ndimage as nd
from scipy.spatial import cKDTree

from ..common import r2, num
from .grid import blocks
from .site import dist, rank, Index
from .species import SP, u01, kind_of, binomial, dims
from . import verges

CONTEXTS = ["street", "median", "park", "waterfront", "courtyard", "forest"]


class Spacer:
    """Spatial hash of placed trunks with their own exclusion radius."""

    def __init__(self):
        self.cells = defaultdict(list)

    def free(self, x, z, r):
        k = int(math.ceil(max(r, 16) / 16))
        cx, cz = math.floor(x / 16), math.floor(z / 16)
        for a in range(cx - k, cx + k + 1):
            for b in range(cz - k, cz + k + 1):
                for (px, pz, pr) in self.cells.get((a, b), ()):
                    lim = 0.5 * (r + pr)
                    if (px - x) ** 2 + (pz - z) ** 2 < lim * lim:
                        return False
        return True

    def add(self, x, z, r):
        self.cells[(math.floor(x / 16), math.floor(z / 16))].append((x, z, r))


class Context:
    def __init__(self, site, can, green, V):
        self.s, self.c = site, can
        g4 = self.g = site.g.coarse(4)
        f = lambda m: blocks(m, 4).mean((1, 3)) > 0.3
        big = [site.water_geoms[i] for i, w in enumerate(site.water) if w.get("cutsLand") and w["areaM2"] > 8000]
        sea = [site.water_geoms[i] for i, w in enumerate(site.water) if w["kind"] == "sea"]
        self.d_water = dist(g4.mask(big), 4)
        self.d_sea = dist(g4.mask(sea), 4)
        self.d_bld = dist(f(can.bld), 4)
        pub = [site.road_geoms[i] for i, e in enumerate(site.roads) if rank(e) > 0 and not e["bridge"]]
        self.d_road = dist(g4.mask(pub), 4)
        self.towers = dist(g4.mask([o for b, o in zip(site.buildings, site.outlines) if (b["height"] or 0) > 12]), 4)
        self.d_major = dist(g4.mask([site.road_geoms[i] for i, e in enumerate(site.roads) if rank(e) >= 3]), 4)
        order = sorted(range(len(green.items)), key=lambda i: -green.items[i]["areaM2"])
        self.gitems = green.items
        self.lab = g4.burn([(green.geoms[i], i + 1) for i in order])
        outer = [i for i in order if green.items[i]["name"] and green.items[i]["kind"] in ("park", "garden", "wood")]
        self.named = g4.burn([(green.geoms[i], i + 1) for i in outer])
        self.park = g4.mask([g for it, g in zip(green.items, green.geoms)
                             if it["kind"] in ("park", "garden", "cemetery", "golf", "wood", "wetland") and it["designation"] != "managed-grove"])
        self.forest = nd.binary_opening(f(can.forest), iterations=1) | g4.mask(
            [g for it, g in zip(green.items, green.geoms) if it["kind"] == "wood" and it["designation"] in ("secondary-forest", "nature-reserve", "nature-area", "nature-park")])
        self.forest &= self.d_bld > 6
        med = V["med"]
        self.medk = cKDTree(np.column_stack((V["x"][med], V["z"][med]))) if med.any() else None

    def item(self, x, z, arr=None):
        i = int(self.g.at(self.lab if arr is None else arr, x, z))
        return self.gitems[i - 1] if i else None

    def of(self, x, z):
        r, c = self.g.rc(x, z)
        if self.medk is not None and self.medk.query((x, z), distance_upper_bound=4)[0] < 4:
            return "median"
        dr, dw, db = self.d_road[r, c], self.d_water[r, c], self.d_bld[r, c]
        if self.forest[r, c]:
            return "forest"
        pk = self.park[r, c]
        if dw <= 32 and dr > 5:
            return "waterfront"
        if dr <= (6 if pk else 10):
            return "street"
        if pk:
            return "park"
        return "courtyard" if db <= 40 else "park"

    def fit(self, x, z, crown):
        """Limit how far a crown reaches into nearby tall buildings."""
        d = float(self.g.at(self.towers, x, z))
        return round(min(crown, max(4.0, 2.6 * d + 3)), 1)

    def mix(self, ctx, x, z):
        r, c = self.g.rc(x, z)
        if ctx == "waterfront":
            return "coastal" if self.d_sea[r, c] < 120 else "waterfront"
        if ctx == "street":
            return "arterial" if self.d_major[r, c] < 16 else "local"
        if ctx == "median":
            return "median"
        if ctx == "park" and not self.park[r, c]:
            return "openland"
        return ctx


def size(sp, h_obs, crown_obs, key, heritage=False):
    d = dims(sp)
    j, j2 = 0.88 + 0.24 * u01(key + "h"), 0.9 + 0.2 * u01(key + "c")
    lo = 3.0 if d["h"] < 7 else max(5.0, d["h"] * 0.5)
    if h_obs:
        h = 0.65 * h_obs + 0.35 * d["h"]
        h = min(max(h, lo), d["maxH"]) * (0.96 + 0.08 * u01(key + "h"))
    else:
        h = d["h"] * j
    if heritage:
        h = h_obs if h_obs and h_obs > 8 else d["h"] * 1.05
    model = h * d["ratio"] * j2
    if d["kind"] == "palm":
        model = min(model, 8.5 if h > 10 else 7)
    c = model if (not crown_obs or d["kind"] in ("palm", "frangipani")) else 0.6 * model + 0.4 * min(max(crown_obs, model * 0.8), model * 1.3)
    if d["kind"] == "rain-tree":
        c = max(c, h * 1.1)
    if heritage:
        c *= 1.1
    cmax = {"rain-tree": 28, "mangrove": 12}.get(d["kind"], 22)
    return round(float(h), 1), round(float(min(max(c, 2.5), cmax)), 1)


# trunk diameter per (height x crown)^0.5, approximating Ghosh et al. 2016 (mean DBH 35 cm at 11.9 m)
GIRTH = {"rain-tree": 1.45, "angsana": 1.25, "broadleaf": 1.0, "mangrove": 0.7, "frangipani": 1.1, "shrub-tree": 0.8}


def trunk(kind, h, c, key):
    j = 0.9 + 0.2 * u01(key + "d")
    if kind == "palm":
        return round(min(0.2 + 0.012 * h, 0.45) * j, 2)
    return round(min(max(0.031 * (h * c) ** 0.5 * GIRTH[kind] * (h / 11) ** 0.25, 0.08), 1.8) * j, 2)


def tree_id(x, z):
    """Stable across releases while the trunk stays in the same 5 m cell of the world grid."""
    return f"t{math.floor((x + 50000) / 5):x}.{math.floor((z + 50000) / 5):x}"


def record(fid, x, z, sp, h, c, source, ctx, **extra):
    k = dims(sp)["kind"]
    return {"id": fid, "x": round(float(x), 1), "z": round(float(z), 1), "species": sp, "commonName": SP[sp]["common"],
            "leafType": "palm" if k == "palm" else "broadleaved", "denotation": None, "name": None, "height": h, "crown": c,
            "sizeEstimated": True, "source": source, "kind": k, "estimated": True, "context": ctx,
            "trunkDiameter": trunk(k, h, c, f"{int(x)}_{int(z)}"), "trunkEstimated": True, **extra}


class Obs:
    def __init__(self, can):
        self.g = can.site.g.coarse(2)
        self.h = np.asarray(blocks(np.where(can.mask, can.h, 0), 2).max((1, 3)), np.float32)
        self.hmax = nd.maximum_filter(self.h, 3)
        self.cov = blocks(can.mask, 2).mean((1, 3)).astype(np.float32)
        self.near = nd.uniform_filter(self.cov, 5)
        self.wide = nd.uniform_filter(self.cov, 15)
        f = self.cov > 0
        num = nd.uniform_filter(self.h * f, 25)
        den = nd.uniform_filter(f.astype(np.float32), 25)
        self.avg = np.where(den > 0.05, 1.15 * num / np.maximum(den, 1e-3), 0).astype(np.float32)


def fix_v0(site, ctx, obs, pick, dgs, sp_):
    out = [dict(t) for t in site.trees0]
    tags = site.osm
    her = []
    for p, g in dgs.get("heritage", []):
        if g.geom_type == "Point" and site.cov.contains(g.x, g.y):
            her.append((p, g.x, g.y))
    kd = cKDTree([(t["x"], t["z"]) for t in out]) if out else None
    merged = {}
    for p, x, z in her:
        if kd is not None:
            near_i = kd.query_ball_point((x, z), 8)
            for i in sorted(near_i, key=lambda i: math.dist((x, z), (out[i]["x"], out[i]["z"]))):
                if i not in merged:
                    merged[i] = p
                    break
            else:
                merged_add(out, p, x, z)
        else:
            merged_add(out, p, x, z)
    for i, t in enumerate(out):
        x, z = t["x"], t["z"]
        c = ctx.of(x, z)
        tg = {}
        if t["id"].startswith("n") and t["id"][1:].isdigit():
            tg = tags.nodes.get(int(t["id"][1:]), (0, 0, {}))[2]
        elif ":" in t["id"] and t["id"][1:].split(":")[0].isdigit():
            w = tags.ways.get(int(t["id"][1:].split(":")[0]))
            tg = w.tags if w else {}
        p = merged.get(i) or t.pop("_h", None)
        hobs = float(obs.g.at(obs.hmax, x, z)) if obs.g.at(obs.near, x, z) > 0.15 else 0
        if p:
            sp = binomial(p.get("NAME"))
            t["species"] = t["species"] or sp
            t["commonName"] = t["commonName"] or p.get("COMMON")
            t["heritage"], t["heritageRef"] = True, p.get("HT")
            h, cr = size(sp, hobs or None, None, t["id"], True)
            t["kind"] = dims(sp)["kind"]
        else:
            known = " ".join(v for v in (t["species"], t["commonName"], t["name"], tg.get("genus"), tg.get("taxon")) if v)
            sp = binomial(t["species"]) or next((s for s in SP if s.lower() in known.lower()), None)
            if not known and t["leafType"] == "palm":
                sp = pick.pick("palm-garden", t["id"])
            elif not known:
                m = ctx.mix(c, x, z)
                key = t["id"].split(":")[0] if ":" in t["id"] else t["id"]
                area = (ctx.item(x, z, ctx.named) or {}).get("name")
                s2, m2 = pick.themed(x, z, t["id"], area=area)
                sp = s2 or pick.pick(m2 or m, key, hobs or None)
                t["kindEstimated"] = True
            sp = sp or known
            h, cr = size(sp, hobs or None, None, t["id"])
            t["kind"] = kind_of(known) or dims(sp)["kind"]
        if t.get("sizeEstimated"):
            t["height"] = h
            if "diameter_crown" not in tg:
                t["crown"] = cr
        t["estimated"] = False
        t["context"] = c
        circ = num(tg.get("circumference"))
        dia = num(tg.get("diameter")) or (circ / math.pi if circ else None)
        t["trunkDiameter"] = round(dia, 2) if dia and 0.03 < dia < 5 else trunk(t["kind"], t["height"], t["crown"], t["id"])
        t["trunkEstimated"] = not (dia and 0.03 < dia < 5)
        if tg.get("denotation") == "natural_monument":
            t["heritage"] = True
        sp_.add(x, z, max(6.0, min(t["crown"], 14)))
    return out


def merged_add(out, p, x, z):
    fid = "ht" + re.sub(r"[^0-9-]", "", p.get("HT") or str(p.get("OBJECTID")))
    out.append({"id": fid, "x": r2(x), "z": r2(z), "species": None, "commonName": None, "leafType": None, "denotation": "natural_monument",
                "name": None, "height": 0, "crown": 0, "sizeEstimated": True, "source": "nparks-heritage", "_h": p})


def street_trees(site, can, ctx, obs, pick, V, sp_, scale, routes):
    n = len(V["x"])
    if not n:
        return [], np.zeros(0, bool)
    x, z = np.round(V["x"], 1), np.round(V["z"], 1)
    ok = site.clear(x, z, ("hard", "walk", "feature")) & V["keep"] & ~verges.near_junctions(V, site, rank)
    ok &= ~V["link"] | (obs.g.at(obs.near, x, z) > 0.3)
    near, wide = obs.g.at(obs.near, x, z), obs.g.at(obs.wide, x, z)
    hmax, avg = obs.g.at(obs.hmax, x, z), obs.g.at(obs.avg, x, z)
    ndvi = site.g.at(can.v1, x, z)
    d_b, d_w = ctx.g.at(ctx.d_bld, x, z), ctx.g.at(ctx.d_water, x, z)
    nw = np.zeros(n, bool)
    if routes:
        gi = Index(routes)
        nw[gi.tree.query(shapely.points(x, z), predicate="dwithin", distance=40)[0]] = True
    out = []
    # per chain-side smoothing of evidence so rows don't flicker
    bounds = np.nonzero((np.diff(V["chain"]) != 0) | (np.diff(V["side"]) != 0))[0] + 1
    usable = np.zeros(n, bool)
    FILL = {6: 0.7, 5: 0.8, 4: 0.85, 3: 0.75, 2: 0.6, 1: 0.35}
    for seg in np.split(np.arange(n), bounds):
        if not len(seg):
            continue
        sm = nd.uniform_filter1d(wide[seg], 9)
        ev = nd.uniform_filter1d(ndvi[seg], 9)
        e0 = site.roads[V["edge"][seg[0]]]
        road = e0.get("name") or e0["way"]
        r = int(V["rank"][seg[0]])
        last, spc = -1e9, 0
        for q, i in enumerate(seg):
            med = bool(V["med"][i])
            seen = near[i] > 0.2
            # gap filling only where the surroundings look planted
            prior = FILL[r] * (1.4 if (sm[q] > 0.10 or ev[q] > 0.38 or nw[i]) else 0.9 if ev[q] > 0.26 or sm[q] > 0.04 else 0.55 if r >= 3 else 0.0)
            if med:
                prior *= 0.85 if V["gap"][i] >= 3 else 0.4
                if V["gap"][i] < 2.5:
                    seen = seen and near[i] > 0.4
            elif d_b[i] < 4 and not seen:
                prior *= 0.5 if r >= 3 else 0.2
            prior = min(prior * (1.15 if nw[i] else 1.0), 0.95)
            if prior > 0.3 or seen:
                usable[i] = True
            if not ok[i] or V["along"][i] - last < spc:
                continue
            key = f"{int(x[i])}_{int(z[i])}"
            if not seen and u01(f"{road}{int(x[i] // 60)}_{int(z[i] // 60)}") * 0.6 + u01(key) * 0.4 > prior:
                continue
            gap = V["gap"][i]
            narrow = med and gap < 3.5
            if med:
                c, mix = "median", "median-narrow" if narrow else "median"
            else:
                c = "waterfront" if d_w[i] <= 24 and r < 5 else "street"
                mix = ctx.mix("waterfront", x[i], z[i]) if c == "waterfront" else "expressway" if r >= 5 else "arterial" if r >= 3 else "local"
            hobs = float(hmax[i]) if seen else (float(avg[i]) if avg[i] > 4 else None)
            if narrow and hobs:
                hobs = min(hobs, 10)
            rowkey = f"{road}|{mix}|{int((x[i] + z[i] * 0.7) // 600)}"
            s2, m2 = pick.themed(x[i], z[i], key, road=road, area=(ctx.item(x[i], z[i], ctx.named) or {}).get("name"), small=narrow)
            share = 0.35 if nw[i] else 0.72
            if s2:
                sp = s2
            elif u01(key + "m") < share:
                hk = 7.0 if narrow else (max(9.0, round(float(avg[i]) / 5) * 5) if avg[i] else None)
                sp = pick.pick(m2 or mix, rowkey, hk)
            else:
                sp = pick.pick(m2 or mix, key, hobs)
            if not seen and rank(site.roads[V["edge"][i]]) >= 3 and not narrow and hobs:
                hobs = max(hobs, 9.0)
            hh, cr = size(sp, hobs, (gap * 2.6 + 1) if narrow else None, key)
            cr = ctx.fit(x[i], z[i], cr)
            k = SP[sp]["kind"]
            radius = max(7.0, (1.0 if k == "palm" else 0.85) * min(cr, 17)) * scale
            if med and not seen and r < 3:
                radius *= 1.2
            if not sp_.free(x[i], z[i], radius):
                continue
            sp_.add(x[i], z[i], radius)
            last, spc = V["along"][i], radius
            e = site.roads[V["edge"][i]]
            out.append(record(tree_id(x[i], z[i]), x[i], z[i], sp, hh, cr, "canopy-verge" if seen else "verge-fill", c,
                              road=e["id"]))
    return out, usable


def ground_trees(site, can, ctx, obs, pick, sp_, scale, limit):
    """Greedy non-maximum suppression of crown centres over the canopy model."""
    g = obs.g
    free2 = blocks(site.free & ~site.m_walk, 2).all((1, 3))
    inside = nd.distance_transform_edt(obs.cov > 0.3).astype(np.float32) * 2
    hs = nd.gaussian_filter(np.where(obs.cov > 0, obs.h, 0), 1.2)
    score = hs + 1.5 * np.minimum(inside, 6)
    rr, cc = np.nonzero((obs.cov > 0.45) & (obs.near > 0.4) & free2)
    sel = ((rr + cc) % 2) == 0
    rr, cc = rr[sel], cc[sel]
    # deterministic jitter breaks ties on plateaus
    X, Z = g.xz(rr, cc)
    jit = np.modf(np.abs(np.sin(X * 12.9898 + Z * 78.233) * 43758.5453))[0]
    order = np.argsort(-(score[rr, cc] + jit * 1.5))
    placed = []
    fill2 = can.filled[::2, ::2]
    mang2 = can.mangrove[::2, ::2]
    for o in order:
        r, c = rr[o], cc[o]
        h = max(float(obs.hmax[r, c]), float(hs[r, c]))
        allot = 2.5 + 0.75 * h
        crown = float(np.clip(2.5 * inside[r, c] + 2.0, 0.85 * allot, 1.25 * allot))
        radius = max(6.0, 0.85 * crown) * scale
        x, z = float(X[o]), float(Z[o])
        if not sp_.free(x, z, radius):
            continue
        sp_.add(x, z, radius)
        placed.append((x, z, h, crown, bool(fill2[r, c]), bool(mang2[r, c]), jit[o]))
    if len(placed) > limit:
        raise OverflowError(len(placed))
    if not placed:
        return []
    A = np.array([p[:2] for p in placed])
    okv = site.clear(A[:, 0], A[:, 1])
    out = []
    for (x, z, h, crown, filled, mang, j), good in zip(placed, okv):
        if not good:
            continue
        key = f"{int(x)}_{int(z)}"
        c = "forest" if mang else ctx.of(x, z)
        mix = "mangrove" if mang else ctx.mix(c, x, z)
        area = (ctx.item(x, z, ctx.named) or {}).get("name")
        s2, m2 = (None, None) if mang else pick.themed(x, z, key, area=area)
        # landscaping comes in clusters of one species
        grp = f"g{int(x // 35)}_{int(z // 35)}{mix}" if u01(key + "g") < 0.5 else key
        sp = s2 or pick.pick(m2 or mix, grp, h if grp == key else round(h / 5) * 5 + 0.5)
        hh, cr = size(sp, h, crown, key)
        cr = ctx.fit(x, z, cr)
        src = "ncs-canopy" if filled else "canopy"
        out.append(record(tree_id(x, z), x, z, sp, hh, cr, src, c))
    return out
