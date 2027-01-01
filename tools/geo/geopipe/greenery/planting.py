"""planting.json: shrub beds, hedges and planter strips."""
import numpy as np
import shapely
from shapely.ops import substring
from rasterio.features import shapes
from scipy import ndimage as nd
from shapely.geometry import LineString, shape as gj_shape

from ..common import num, line, lines, polys, r2, shape
from .areas import PAL, gid
from .species import u01


def lpts(l, tol=0.4):
    return [[round(x, 1), round(z, 1)] for x, z in l.simplify(tol).coords]


def runs(V, mask, min_len=4):
    """Split station rows into continuous runs."""
    idx = np.nonzero(mask)[0]
    if not len(idx):
        return
    brk = (V["chain"][idx[1:]] != V["chain"][idx[:-1]]) | (V["side"][idx[1:]] != V["side"][idx[:-1]]) | \
          (V["med"][idx[1:]] != V["med"][idx[:-1]]) | (V["along"][idx[1:]] - V["along"][idx[:-1]] > 4) | (np.hypot(np.diff(V["x"][idx]), np.diff(V["z"][idx])) > 4.5)
    for seg in np.split(idx, np.nonzero(brk)[0] + 1):
        if len(seg) >= min_len:
            yield seg


class Planter:
    def __init__(self, site):
        self.s, self.out, self.ids = site, [], set()

    def _id(self, fid):
        while fid in self.ids:
            fid += "b"
        self.ids.add(fid)
        return fid

    def _style(self, pal, key, h=None):
        plants = PAL["palettes"][pal]["plants"]
        sp, hh = plants[int(u01(key) * len(plants))]
        return {"palette": pal, "species": sp, "height": h or hh}

    def strip(self, l, width, kind, ctx, pal, key, min_len=6, clip=("building", "road", "water", "other", "hard", "walk"), **extra):
        g = l.buffer(width / 2, cap_style="flat", quad_segs=2)
        cut = [shapely.buffer(self.s.idx[k].union_in(g), 0.1 if k == "walk" else width / 2 + 0.05, quad_segs=1) for k in clip]
        c = l.difference(shapely.union_all(cut))
        base = gid("p", l)
        for i, p in enumerate(lines(c.intersection(self.s.region))):
            if p.length >= min_len:
                self.out.append({"id": self._id(base + (f".{i}" if i else "")), "form": "line", "kind": kind, "points": lpts(p),
                                 "length": round(p.length, 1), "width": round(float(width), 1), **self._style(pal, key),
                                 "context": ctx, "source": "generated", "estimated": True, **extra})

    def bed(self, g, kind, ctx, pal, key, min_area=10, **extra):
        for k in ("building", "road", "water", "other", "hard", "walk", "kerb"):
            g = g.difference(self.s.idx[k].union_in(g))
        for p in polys(g.buffer(-0.4, quad_segs=1).buffer(0.4, quad_segs=1), min_area):
            self.out.append({"id": self._id(gid("b", p)), "form": "area", "kind": kind, **shape(p.simplify(0.4)),
                             "areaM2": r2(p.area), **self._style(pal, key), "context": ctx, "source": "generated", "estimated": True, **extra})


def build_planting(site, can, green, ctx, V, usable, obs, routes):
    P = Planter(site)
    for w in site.osm.ways.values():
        t = w.tags
        if t.get("barrier") == "hedge" and len(w.pts) > 1:
            for i, p in enumerate(lines(LineString(w.pts).intersection(site.region))):
                c = p.interpolate(0.5, normalized=True)
                P.out.append({"id": P._id(f"w{w.id}" + (f".{i}" if i else "")), "form": "line", "kind": "hedge",
                              "points": line(p.coords), "length": r2(p.length), "width": num(t.get("width"), 0.8),
                              **P._style("hedge", f"w{w.id}", num(t.get("height"))), "context": ctx.of(c.x, c.y),
                              "source": "osm", "estimated": False})
    for a in site.osm.areas:
        t = a.tags
        if (t.get("landuse") in ("flowerbed", "shrubbery") or t.get("natural") == "shrubbery" or t.get("man_made") == "planter") and a.geom.intersects(site.region):
            for i, p in enumerate(polys(a.geom.intersection(site.region), 2)):
                c = p.representative_point()
                P.out.append({"id": P._id(a.id + (f".{i}" if i else "")), "form": "area", "kind": "shrub-bed", **shape(p), "areaM2": r2(p.area),
                              **P._style("tropical", a.id, num(t.get("height"))), "context": ctx.of(c.x, c.y), "source": "osm", "estimated": False,
                              **({"green": a.id} if t.get("landuse") in ("flowerbed", "shrubbery") else {})})

    # roadside verges and medians
    if len(V["x"]):
        nw = np.zeros(len(V["x"]), bool)
        if routes:
            nw[shapely.STRtree(routes).query(shapely.points(V["x"], V["z"]), predicate="dwithin", distance=40)[0]] = True
        m = usable & V["keep"] & ~site.g.at(site.m_feat, V["x"], V["z"]) & (V["med"] | (V["rank"] >= 2))
        for seg in runs(V, m, 4):
            i = seg[len(seg) // 2]
            e = site.roads[V["edge"][i]]
            key = (e.get("name") or e["way"]) + str(bool(V["med"][i]))
            med = bool(V["med"][i])
            if not med and not nw[i] and u01(key + "v") > {2: 0.8, 3: 0.9}.get(int(V["rank"][i]), 0.95):
                continue
            pal = "natureway" if nw[i] else "low" if (med and V["gap"][i] < 4) or V["link"][i] else "verge"
            l = LineString(np.column_stack((V["x"][seg], V["z"][seg])))
            w = float(np.clip(np.percentile(V["width"][seg], 30), 0.8, 3.0 if med else 1.4))
            P.strip(l, w, "strip", "median" if med else "street", pal, key + str(int(V["x"][i] // 300)), min_len=7, road=e["id"])

    # foundation planting beside buildings
    for b in site.buildings:
        if b["areaM2"] < 250 or b.get("underConstruction") or b["type"] in ("roof", "construction", "train_station", "industrial", "greenhouse"):
            continue
        if u01(b["id"] + "pl") > 0.6:
            continue
        g = shapely.Polygon(b["footprint"])
        if g.area < 0.45 * g.minimum_rotated_rectangle.area and len(g.exterior.coords) > 80:
            continue  # free-form landmark shells
        off = g.buffer(1.6, join_style="mitre").simplify(1.0)
        if off.is_empty or off.geom_type != "Polygon":
            continue
        c = np.asarray(off.exterior.coords)
        sides = sorted(zip(np.hypot(*(c[1:] - c[:-1]).T), range(len(c) - 1)), reverse=True)[:3]
        use = str(b.get("use")) + b["type"] + str(b.get("landuse"))
        resi = "resid" in use or "apart" in use
        for L, k in sides:
            if L < 14:
                continue
            a, z = c[k], c[k + 1]
            u = (z - a) / L
            n = max(1, int(L // 35))
            for q in range(n):
                s0 = 3 + q * (L - 6) / n
                seg = LineString([a + u * s0, a + u * (s0 + min((L - 6) / n - 4, 24))])
                mid = seg.interpolate(0.5, normalized=True)
                if site.g.at(can.v1, mid.x, mid.y) < 0.22 and obs.g.at(obs.wide, mid.x, mid.y) < 0.03:
                    continue
                P.strip(seg, 1.4, "hedge" if resi and q % 2 else "planter", "courtyard", "hedge" if resi and q % 2 else "tropical", b["id"],
                        building=b["id"])

    # waterfront and park-path beds
    edges = []
    for w, g in zip(site.water, site.water_geoms):
        if w.get("cutsLand") and w["areaM2"] > 8000 and w["kind"] != "sea":
            edges.append((g.buffer(4, quad_segs=2).boundary, "waterfront", 2.2, 0.45))
    park = site.g.coarse(4)
    for e, l in zip(site.walks, site.walk_lines):
        if e["length"] > 25 and e["class"] in ("footway", "pedestrian") and not e["bridge"] and not e.get("covered") and e.get("subtype") is None:
            m = l.interpolate(0.5, normalized=True)
            if park.at(ctx.park, m.x, m.y) and park.at(ctx.d_road, m.x, m.y) > 15:
                edges.append((l.offset_curve((e["width"] or 2) / 2 + 1.4), "park", 1.8, 0.3))
    for geom, c, w, share in edges:
        for l in lines(geom):
            for s0 in np.arange(2, l.length - 12, 30):
                seg = substring(l, s0, min(s0 + 22, l.length - 2))
                if seg.length < 8:
                    continue
                m = seg.interpolate(0.5, normalized=True)
                if not site.g.inside(m.x, m.y):
                    continue
                key = f"{int(m.x)}_{int(m.y)}"
                if u01(key) > share or site.g.at(can.v1, m.x, m.y) < 0.3 or obs.g.at(obs.wide, m.x, m.y) < 0.08:
                    continue
                if park.at(ctx.forest, m.x, m.y):
                    continue
                it = ctx.item(m.x, m.y)
                pal = "coastal" if c == "waterfront" else "garden" if it and it["kind"] == "garden" else "tropical"
                P.strip(seg, w, "strip", c, pal, f"{int(m.x // 150)}_{int(m.y // 150)}")

    # low canopy (1-2.5 m shrubs) observed off-canopy in parks and gardens
    g2 = site.g2
    shrubby = (can.h[::2, ::2] >= 1) & (can.h[::2, ::2] < 3) & site.free[::2, ::2] & ~site.m_walk[::2, ::2]
    gm = g2.mask([g for it, g in zip(green.items, green.geoms) if it["kind"] == "garden" and not it.get("layer")])
    sh = nd.binary_opening(shrubby & gm)
    lab, n = nd.label(sh)
    if n:
        sz = np.bincount(lab.ravel())
        keep = (sz >= 6) & (sz <= 60)
        keep[0] = False
        for geom, v in shapes(np.where(keep[lab], lab, 0).astype(np.int32), mask=keep[lab], transform=g2.transform):
            p = gj_shape(geom).buffer(2.0, quad_segs=3).buffer(-1.6, quad_segs=3).simplify(0.6).buffer(0.5, quad_segs=2)
            c = p.representative_point()
            P.bed(p, "shrub-bed", ctx.of(c.x, c.y), "garden", f"{int(c.x // 100)}_{int(c.y // 100)}", 16)
            for it in P.out[-1:]:
                if it["form"] == "area" and it["source"] == "generated":
                    it["source"] = "canopy"
    return P.out
