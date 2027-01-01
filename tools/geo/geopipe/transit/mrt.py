"""mrt.json: lines, tracks with depth, stations, exits, platforms, transfers."""
import math, re, zipfile
from collections import defaultdict
from itertools import combinations

import numpy as np
import shapely
import xlrd
from shapely.geometry import LineString, Point, Polygon, shape as gshape
from shapely.strtree import STRtree

from ..common import inum, names as osm_names, polys, pt, r2, read_json, shape, unshape, yes
from ..frame import to_xz, tile_id
from ..osm import lonlat_to_xz
from . import profile
from .exits import ExitHeadings
from .network import LINE_ORDER, code_num
from .terrain import Terrain
from .util import Path2, heading, left_of, norm, read_shp

TRAIN_LEN = {"NSL": 140, "EWL": 140, "NEL": 140, "CCL": 70, "DTL": 70, "TEL": 93, "CRL": 140, "JRL": 60}
# typical platform depth below ground per line (m), used when nothing is published
TYPICAL = {"NSL": 15, "EWL": 15, "NEL": 20, "CCL": 22, "DTL": 23, "TEL": 23}
LTA_LINE = {"TEC": "TEL"}


def depth_source(ref, estimated):
    if estimated or not ref:
        return "estimate"
    if "wikipedia.org" in ref:
        return "wikipedia"
    return "sgwiki" if "sgwiki" in ref else "engineering-report"


def level_num(lv):
    m = re.fullmatch(r"([BL])(\d+)", lv or "")
    if not m:
        return 0
    return -int(m.group(2)) if m.group(1) == "B" else int(m.group(2)) - 1


def shp_poly(parts):
    g = None
    rings = [Polygon(p).buffer(0) for p in parts if len(p) >= 4]
    if not rings:
        return None
    rings.sort(key=lambda r: -r.area)
    for r in rings:  # even-odd fill handles holes without trusting ring orientation
        g = r if g is None else g.symmetric_difference(r)
    return g.buffer(0)


def rect(c, u, v, half_l, v0, v1):
    """Quad around centre c spanning ±half_l along u and v0..v1 along v."""
    f = lambda a, b: (c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b)
    return Polygon([f(-half_l, v0), f(half_l, v0), f(half_l, v1), f(-half_l, v1)])


class RailBuilder:
    def __init__(self, net, osm, paths, base, cov, terrain=None):
        self.terrain = terrain or Terrain()
        self.net, self.osm, self.paths, self.base, self.cov = net, osm, paths, base, cov
        self.cur = net.cur

    # ---------- footprints and names
    def load_static(self):
        net = self.net
        self.zh, self.zh_line = {}, {}
        if "codes.zip" in self.paths:
            with zipfile.ZipFile(self.paths["codes.zip"]) as z:
                book = xlrd.open_workbook(file_contents=z.read(next(n for n in z.namelist() if n.endswith(".xls"))))
            sh = book.sheet_by_index(0)
            for r in range(1, sh.nrows):
                code, _, zh, _, zl = [str(v).strip() for v in sh.row_values(r)[:5]]
                code = net.alias.get(code, code)
                if code in net.info and zh:
                    self.zh[code] = zh
                    if not net.info[code]["former"] and zl:
                        self.zh_line.setdefault(net.info[code]["line"], zl)
        self.foot, self.lvl = defaultdict(list), {}
        if "station.zip" in self.paths:
            for a, parts in read_shp(self.paths["station.zip"], ["STN_NAM", "RTS_LVL_NU", "LIN_NAM"]):
                codes = [net.alias.get(c.strip(), c.strip()) for c in (a["STN_NAM"] or "").split("/")]
                g = shp_poly(parts)
                for c in codes:
                    if c not in net.info or g is None:
                        continue
                    want = LTA_LINE.get(a["LIN_NAM"], a["LIN_NAM"])
                    if want in LINE_ORDER and want != net.info[c]["line"]:  # mislabelled box, reassign within the station
                        c = next((o for o in net.by_code[c].codes if net.info[o]["line"] == want), None)
                        if not c:
                            continue
                    self.foot[c].append(g)
                    self.lvl[c] = a["RTS_LVL_NU"]
        self.ura = defaultdict(list)
        self.by_name = {norm(s.name): s for s in net.stations.values()}
        if "dgs-railstation.geojson" in self.paths:
            for f in read_json(self.paths["dgs-railstation.geojson"])["features"]:
                st = self.by_name.get(norm(f["properties"].get("NAME")))
                if st and f["geometry"]:
                    self.ura[(st.id, f["properties"].get("RAIL_TYPE", "").lower())].append((lonlat_to_xz(gshape(f["geometry"])).buffer(0), f["properties"].get("GRND_LEVEL")))
        self.osm_st = defaultdict(list)
        for nid, (x, z, t) in self.osm.nodes.items():
            if t.get("railway") == "station" or (t.get("public_transport") == "station" and (t.get("subway") or t.get("light_rail") or t.get("monorail"))):
                self.osm_st[norm(t.get("name:en") or t.get("name"))].append((f"n{nid}", (x, z), t))
        for wid, (t, p) in self.osm.ways.items():
            if (t.get("railway") == "station" or (t.get("public_transport") == "station" and "ferry" not in str(t.get("amenity")))) and not t.get("construction"):
                self.osm_st[norm(t.get("name:en") or t.get("name"))].append((f"w{wid}", (sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p)), t))

    # ---------- per-face layout
    def faces(self):
        net = self.net
        self.F = {}
        labels = defaultdict(list)
        gplat = defaultdict(lambda: defaultdict(int))
        for t in net.feed.trips:
            d = net.assign(t)
            if d:
                for c, _, _, p in t["stops"]:
                    if p:
                        gplat[(c, d.index)][p] += 1
        for st in net.stations.values():
            for pl in (st.src.get("layout") or {}).get("platforms", []):
                for d in net.dirs:
                    c = next((c for c in st.codes if net.info[c]["line"] == pl["lineId"]), None)
                    if c and d.service in pl.get("serviceIds", []) and c in d.codes:
                        labels[(c, d.index)].append(pl["label"])
        primary = {}
        for d in net.dirs:
            for i, c in enumerate(d.codes):
                primary.setdefault((c, d.index), (d, i))
        for (c, k), (d, i) in primary.items():
            tags = net.stopnodes.get((c, k), {})
            lab = "/".join(dict.fromkeys(labels[(c, k)]))
            src = "mrtdown" if lab else None
            if not lab and gplat.get((c, k)):
                lab, src = re.sub(r"\s*/\s*", "/", max(gplat[(c, k)], key=gplat[(c, k)].get)), "lta-gtfs"
            hd = d.track.dir(d.pos[i], 10)
            nxt = d.codes[i + 1] if i + 1 < len(d.codes) else (d.codes[1] if d.circular else None)
            self.F[(c, k)] = {"code": lab or None, "codeSource": src, "dir": d, "at": d.track.at(d.pos[i]), "u": hd, "next": nxt,
                              "side": tags.get("side"), "tags": tags}

    def structure(self, c):
        s = self.net.info[c]["structure"]
        if s:
            return s
        lv = self.lvl.get(c)
        if lv in (1, 2, 3):
            return {1: "underground", 2: "at_grade", 3: "elevated"}[lv]
        st = self.net.by_code[c]
        u = self.ura.get((st.id, "lrt" if self.lrt(c) else "mrt"))
        if u:
            return "elevated" if u[0][1] == "ABOVEGROUND" else "underground"
        return "elevated" if self.lrt(c) else "underground"

    def lrt(self, c):
        return self.net.lines[self.net.info[c]["line"]]["mode"] == "lrt"

    def resolve(self):
        net = self.net
        self.G = {}
        for c, inf in net.info.items():
            lid, cur, stru = inf["line"], self.cur["platforms"].get(c, {}), self.structure(c)
            fs = [self.F[(c, k)] for k in (0, 1) if (c, k) in self.F]
            layout, lsrc = cur.get("layout"), "curated"
            if not layout:
                sides = {f["side"] for f in fs}
                if self.lrt(c):
                    layout, lsrc = ("island" if c in ("STC", "PTC") else "side"), "typical"
                elif sides == {"left"}:
                    layout, lsrc = "side", "openstreetmap"
                else:
                    layout, lsrc = "island", "openstreetmap" if "right" in sides else "typical"
            for f in fs:
                k = str(f["dir"].index)
                fc = {**cur, **cur.get("faces", {}).get(k, {})}
                lv = fc.get("level")
                lv_est = lv is None
                if lv is None:
                    lv = {"underground": "B2", "elevated": "L2", "at_grade": "L1"}.get(stru, "B1" if stru == "in_building" else "L2")
                    if self.lrt(c) and c in ("STC", "PTC"):
                        lv = "L3"
                d = fc.get("depth")
                if d is not None:
                    y, est, dsrc = -float(d), bool(fc.get("depthEstimated")), fc.get("depthSource")
                else:
                    est, dsrc = True, None
                    if stru in ("underground", "in_building"):
                        y = -float(TYPICAL.get(lid, 28))
                        n = -level_num(lv)
                        if not lv_est and n > 2:
                            y = min(y, -(6.0 * n + 4))
                    elif stru == "at_grade":
                        y = 0.0
                    else:
                        y = 9.0 if self.lrt(c) else (15.0 if level_num(lv) > 1 else 11.0)
                f.update(level=lv, levelEstimated=lv_est, rel=y, y=y, est=est, dsrc=dsrc)
                if cur.get("faces", {}).get(k, {}).get("bothWays"):  # trains reverse here, so the arrival track also departs
                    other = next(o for o in fs if o is not f)
                    f["u"], f["next"] = (-f["u"][0], -f["u"][1]), other["next"]
                if cur.get("faces", {}).get(k, {}).get("code"):
                    f["code"], f["codeSource"] = fc["code"], "curated"
            self.G[c] = {"layout": layout, "layoutSource": lsrc, "faces": fs, "structure": stru, "note": cur.get("note"),
                         "cross": bool(cur.get("crossPlatform"))}
        # published depths are below the ground at the station; everything emitted is absolute world y
        partner = {a: b for p in self.cur["crossPlatform"] for a, b in (p, p[::-1])}
        for c, G in self.G.items():
            for f in G["faces"]:
                grp = [o for o in G["faces"] if o["level"] == f["level"]]
                o = partner.get(c)
                if G["cross"] and o in self.G and self.G[o]["cross"]:
                    grp += [q for q in self.G[o]["faces"] if q["level"] == f["level"]]
                f["ground"] = self.terrain.at(sum(q["at"][0] for q in grp) / len(grp), sum(q["at"][1] for q in grp) / len(grp))
                f["y"] = f["ground"] + f["rel"]

    # ---------- depth along tracks
    def profiles(self):
        net = self.net
        # OSM vertical tags help where a hop changes between viaduct and tunnel
        ways = []
        for wid, (t, p) in self.osm.ways.items():
            if t.get("railway") in ("subway", "light_rail", "monorail") and not t.get("service"):
                kind = "u" if (yes(t.get("tunnel")) or t.get("location") == "underground" or inum(t.get("layer")) < 0) else "e" if yes(t.get("bridge")) or inum(t.get("layer")) > 0 else "g"
                ways.append((LineString(p), kind))
        tree = STRtree([w for w, _ in ways]) if ways else None

        def kind_at(q):
            if tree is None:
                return None
            P_ = Point(q)
            i = int(tree.nearest(P_))
            return ways[i][1] if ways[i][0].distance(P_) < 15 else None

        self.knots = {}
        for d in net.dirs:
            kn = [(s, self.F[(c, d.index)]["y"]) for c, s in zip(d.codes, d.pos)]
            extra = []
            g0 = self.terrain.plain
            for i, ((s0, y0), (s1, y1)) in enumerate(zip(kn, kn[1:])):
                if s1 - s0 < 700 or not ((y0 - g0 > 5 and y1 - g0 < -5) or (y1 - g0 > 5 and y0 - g0 < -5)):
                    continue
                ss = np.arange(s0 + 100, s1 - 100, 40.0)
                ks = [kind_at(d.track.at(s)) for s in ss]
                under = [k == "u" for k in ks]
                # first sustained change
                cut = next((ss[j] for j in range(len(ss) - 3) if all(u == (y1 < g0) for u in under[j:j + 3])), None)
                if cut is None:
                    continue
                ramp = min(abs(y1 - y0) / 0.035 / 2, (s1 - s0) / 2 - 100)
                cut = min(max(cut, s0 + 80 + ramp), s1 - 80 - ramp)
                extra += [(cut - ramp, y0), (cut + ramp, y1)]
            self.knots[d.id] = sorted(kn + extra)
        region = self.cov.grow(300)
        main = [d for d in net.dirs if net.lines[d.line]["mode"] == "mrt" and "BRANCH" not in d.pattern]
        self.crossings = self._crossings(skip=region)
        above = lambda q, lo, hi: any(math.dist(q, o) < 150 for o in self._over(lo, hi))
        profile.solve(main, self.knots, region, lambda d: LINE_ORDER.index(d.line), lambda d: TRAIN_LEN.get(d.line, 80) / 2, above, self.terrain.at)
        self._follow(main, region)

    @staticmethod
    def yz(kn, s):
        a = np.asarray(kn)
        return float(np.interp(s, a[:, 0], a[:, 1]))

    def _over(self, lower, upper):
        return [to_xz(*o["lonlat"]) for o in self.cur.get("newerAbove", []) if o["below"] == lower and o["above"] == upper]

    def _follow(self, main, region):
        """Branches sharing track with a main direction take its heights."""
        owner = {(o.line, h): (o, i) for o in reversed(main) for i, h in enumerate(zip(o.codes, o.codes[1:]))}
        for d in self.net.dirs:
            if d in main or self.net.lines[d.line]["mode"] != "mrt":
                continue
            kn = self.knots[d.id]
            for i, h in enumerate(zip(d.codes, d.codes[1:])):
                o, j = owner.get((d.line, h), (None, 0))
                if o is None or not (region.contains(*d.track.at(d.pos[i])) or region.contains(*d.track.at(d.pos[i + 1]))):
                    continue
                a, b, c, e = d.pos[i], d.pos[i + 1], o.pos[j], o.pos[j + 1]
                new = [(a + (s - c) / (e - c) * (b - a), y) for s, y in self.knots[o.id] if c < s < e]
                kn = sorted([k for k in kn if not a < k[0] < b] + new)
            self.knots[d.id] = kn

    def _crossings(self, gap=8.0, skip=None):
        """Keep different lines vertically apart where their tunnels cross away from stations."""
        net, moved = self.net, 0
        rank = lambda d: LINE_ORDER.index(d.line)
        geo = {d.id: LineString(d.track.p) for d in net.dirs}
        primaries = [d for d in net.dirs if net.lines[d.line]["mode"] == "mrt" and "BRANCH" not in d.pattern]
        for a, b in combinations(primaries, 2):
            if a.line == b.line or not geo[a.id].intersects(geo[b.id]):
                continue
            over, under = (a, b) if rank(a) < rank(b) else (b, a)
            X = geo[a.id].intersection(geo[b.id])
            for p in getattr(X, "geoms", [X]):
                if p.geom_type != "Point":
                    continue
                q = (p.x, p.y)
                if skip and skip.contains(*q):
                    continue
                so, su = over.track.project(q)[0], under.track.project(q)[0]
                do, du = over.track.dir(so), under.track.dir(su)
                if abs(do[0] * du[0] + do[1] * du[1]) > 0.97:
                    continue
                yo, yu = self.yz(self.knots[over.id], so), self.yz(self.knots[under.id], su)
                ground = self.terrain.at(*q)
                if yo > ground - 3 or yu > ground - 3 or abs(yo - yu) >= gap:
                    continue
                for d in (x for x in net.dirs if x.line == under.line):
                    s, e = d.track.project(q)
                    if e > 60:
                        continue
                    kn = self.knots[d.id]
                    j = next((j for j in range(len(kn) - 1) if kn[j][0] < s < kn[j + 1][0]), None)
                    if j is None or min(s - kn[j][0], kn[j + 1][0] - s) < 90:
                        continue
                    # newer lines usually pass below older ones, except where curated otherwise
                    above = any(math.dist(q, o) < 150 for o in self._over(over.line, under.line)) or (yu > yo + 2 and yo + gap <= ground - 8)
                    target = yo + gap if above else yo - gap
                    here = self.yz(kn, s)
                    if abs(here - yo) >= gap - 0.5:
                        continue
                    lim = 0.05 * min(s - kn[j][0], kn[j + 1][0] - s)
                    self.knots[d.id] = sorted(kn + [(s, here + max(-lim, min(lim, target - here)))])
                moved += 1
        return moved

    def track_json(self, d):
        net, st = self.net, self.net.by_code
        P = d.track
        g = self.cov.grow(300)
        # tolerance: fine inside coverage, coarse elsewhere
        length_marks = sorted(set([round(s, 2) for s in d.pos] + [round(s, 2) for s, _ in self.knots[d.id] if not g.contains(*P.at(s))]))
        out = []
        kn = np.asarray(self.knots[d.id])
        for a, b in zip(length_marks, length_marks[1:]):
            if b - a < 0.05:
                continue
            seg = P.sub(a, b)
            inside = any(g.contains(*q) for q in seg[:: max(1, len(seg) // 20)] + [seg[-1]])
            simp = list(LineString(seg).simplify(0.5 if inside else 6.0).coords)
            if inside:
                probe = np.interp(np.linspace(a, b, 6), kn[:, 0], kn[:, 1])
                simp = list(shapely.segmentize(LineString(simp), 30 if np.ptp(probe) > 0.2 else 60).coords)
            out += simp[:-1]
        out.append(P.at(length_marks[-1]))
        Q = Path2(out)
        k = P.length / max(Q.length, 1e-6)
        pts = [pt(q) for q in Q.p]
        ys = np.interp(Q.s * k, kn[:, 0], kn[:, 1])
        idx = np.minimum(np.searchsorted(Q.s, np.asarray(d.pos) / k - 0.5), len(Q.s) - 1)
        stn_s = [float(Q.s[j]) if abs(Q.s[j] - s / k) < 1 else s / k for j, s in zip(idx, d.pos)]
        term = st[d.codes[-1]]
        dj = {"id": d.id, "direction": d.index, "name": d.name, "names": d.names, "pattern": d.pattern, "circular": d.circular,
              "headsign": f"{d.name} Loop" if d.circular and net.lines[d.line]["mode"] == "mrt" else (d.name if d.circular else term.name),
              "headsignStation": None if d.circular else term.id,
              "stops": [{"station": st[c].id, "code": c, "s": r2(s)} for c, s in zip(d.codes, stn_s)],
              "points": pts, "y": [round(float(v), 1) for v in ys], "length": r2(Q.length), "depthEstimated": True,
              "source": d.source, "osm": d.osm}
        # portions inside coverage
        spans, start = [], None
        for i, q in enumerate(pts):
            ins = self.cov.contains(*q)
            if ins and start is None:
                start = max(0, i - 1)
            if not ins and start is not None:
                spans.append([start, i]); start = None
        if start is not None:
            spans.append([start, len(pts) - 1])
        dj["inAreaSpans"] = spans
        return dj

    # ---------- platforms
    def platforms(self, st):
        net, out = self.net, []
        partner = {}
        for a, b in self.cur["crossPlatform"]:
            partner[a], partner[b] = b, a
        for c in st.codes:
            G, lid = self.G[c], net.info[c]["line"]
            if not G["faces"]:
                continue
            length = TRAIN_LEN.get(lid, 22 if self.lrt(c) else 80)
            groups = [G["faces"]] if G["layout"] == "island" else [[f] for f in G["faces"]]
            for n, fs in enumerate(groups):
                f0 = fs[0]
                u = f0["u"]
                cross = self.F.get(next(((partner[c], o["dir"].index) for o in self.G[partner[c]]["faces"] if o["level"] == f0["level"]), None)) \
                    if G["cross"] and partner.get(c) in self.G else None
                pair = fs if len(fs) == 2 else [f0, cross] if cross else None
                pid = f"{st.id}/{c}-{f0['dir'].index}"
                if cross and partner[c] < c:
                    u = cross["u"]
                deck, width, form = pid, 5.0, G["layout"]
                half = length / 2
                v = left_of(*u)
                item_sides = []
                if pair:
                    a, b = pair[0]["at"], pair[1]["at"]
                    ctr = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                    sep = abs((b[0] - a[0]) * v[0] + (b[1] - a[1]) * v[1])
                    width = min(max(sep - 3.2, 7.0), 16.0)
                    poly = rect(ctr, u, v, half, -width / 2, width / 2)
                    form = "island"
                    if cross:
                        deck = f"{st.id}/deck-{f0['level']}"
                else:
                    others = [o for o in G["faces"] if o is not f0]
                    side = f0["side"] if f0["side"] in ("left", "right") else None
                    other = None
                    if others:
                        other = (others[0]["at"][0] - f0["at"][0]) * v[0] + (others[0]["at"][1] - f0["at"][1]) * v[1]
                    if G["layout"] == "side":
                        sgn = (-1 if other > 0 else 1) if other is not None and abs(other) > 1 else (1 if side != "right" else -1)
                    elif G["layout"] == "stacked":
                        sgn = (1 if side == "left" else -1) if side else (1 if f0["dir"].index == 0 else -1)
                    else:
                        sgn = -1 if side != "left" else 1
                    width = 3.5 if self.lrt(c) else 6.0 if G["layout"] == "stacked" else 5.0
                    off = sgn * (1.6 + width / 2)
                    ctr = (f0["at"][0] + v[0] * off, f0["at"][1] + v[1] * off)
                    poly = rect(ctr, u, v, half, -width / 2, width / 2)
                    form = "side"
                for f in fs:
                    lf = left_of(*f["u"])
                    sgn = 1 if (ctr[0] - f["at"][0]) * lf[0] + (ctr[1] - f["at"][1]) * lf[1] > 0 else -1
                    item_sides.append({"code": f["code"], "codeSource": f["codeSource"], "direction": f["dir"].id,
                                       "next": net.by_code[f["next"]].id if f["next"] else None, "heading": heading(*f["u"]),
                                       "side": "left" if sgn > 0 else "right", "stop": pt(f["at"])})
                item = {"id": pid, "line": lid, "stationCode": c, "deck": deck, "crossPlatform": bool(cross),
                        "points": [pt((ctr[0] - u[0] * half, ctr[1] - u[1] * half)), pt((ctr[0] + u[0] * half, ctr[1] + u[1] * half))],
                        **shape(poly), "x": r2(ctr[0]), "z": r2(ctr[1]), "length": length, "width": r2(width),
                        "layout": G["layout"], "deckForm": form, "layoutSource": G["layoutSource"], "geometryEstimated": True,
                        "level": f0["level"], "levelIndex": level_num(f0["level"]), "levelEstimated": f0["levelEstimated"],
                        "depthY": r2(f0["y"]), "depth": r2(-f0["rel"]), "groundY": r2(f0["ground"]), "depthEstimated": f0["est"],
                        "depthSource": depth_source(f0["dsrc"], f0["est"]), "depthRef": f0["dsrc"],
                        "faces": item_sides}
                if self.cur["platforms"].get(c, {}).get("signLevel"):
                    item["signLevel"] = self.cur["platforms"][c]["signLevel"]
                out.append(item)
        return out

    # ---------- exits
    def _station_for(self, label):
        net = self.net
        for c in re.split(r"[/,]", label or ""):
            c = net.alias.get(c.strip(), c.strip())
            if c in net.by_code:
                return net.by_code[c]
        k = norm(label)
        if k in self.by_name:
            return self.by_name[k]
        return None

    def load_exits(self):
        net, raw = self.net, []
        if "dgs-exits.geojson" in self.paths:
            for f in read_json(self.paths["dgs-exits.geojson"])["features"]:
                p = f["properties"]
                raw.append((p.get("STATION_NA"), p.get("EXIT_CODE"), to_xz(*f["geometry"]["coordinates"][:2]), "data.gov.sg"))
        if not raw and "exit.zip" in self.paths:
            raw = [(a["stn_name"], a["exit_code"], parts[0][0], "lta-datamall") for a, parts in read_shp(self.paths["exit.zip"], ["stn_name", "exit_code"])]
        have = defaultdict(dict)
        clean = lambda s: re.sub(r"(?i)^exit\s*", "", (s or "").strip())
        for lab, code, q, src in raw:
            st = self._station_for(lab)
            if st and math.dist(q, (st.x, st.z)) < 900:
                have[st.id].setdefault(clean(code), (q, src))
        listed = set(have)
        for c, code, lon, lat in net.feed.exits:
            st = net.by_code.get(net.alias.get(c, c))
            if st and st.id not in listed:
                have[st.id].setdefault(clean(code), (to_xz(lon, lat), "lta-gtfs"))
        self.exit_src = have
        self.entr = [(i, (x, z), t) for i, (x, z, t) in self.osm.nodes.items() if t.get("railway") in ("subway_entrance", "train_station_entrance")]
        self.headings = ExitHeadings(self.base)

    def exits(self, st, around):
        cur = self.cur["exits"].get(st.id, {})
        items = [(code, q, src, None, "street") for code, (q, src) in self.exit_src.get(st.id, {}).items()]
        for code, x in cur.get("extra", {}).items():
            if code in self.exit_src.get(st.id, {}):
                continue
            if "osm" in x:
                n = self.osm.nodes.get(int(x["osm"][1:]))
                if n:
                    items.append((code, n[:2], "openstreetmap", x["osm"], x.get("kind", "street")))
            else:
                items.append((code, to_xz(*x["lonlat"]), "curated", None, x.get("kind", "street")))
        out = []
        for code, q, src, node, kind in sorted(items, key=lambda e: (len(e[0]) if e[0].isdigit() else 0, e[0])):
            tags, official = {}, q
            if node:
                tags = self.osm.nodes[int(node[1:])][2]
            elif src != "curated":
                near = [(math.dist(q, p), i, p, t) for i, p, t in self.entr if t.get("ref") == code and abs(p[0] - q[0]) < 90 and abs(p[1] - q[1]) < 90]
                near = [m for m in near if m[0] < 45 or (m[0] < 85 and self._nearest_station(m[2]) == st.id)]
                if near:
                    _, i, q, tags = min(near, key=lambda m: m[0])
                    node = f"n{i}"
            if tags.get("tunnel") == "yes" or tags.get("level", "0").startswith("-") or code in cur.get("links", []):
                kind = "underground-link"
            bearing = cur.get("bearings", {}).get(code)
            if bearing is None:
                h, hsrc = self.headings.estimate(q, node, around, kind != "street")
            else:  # curated compass bearing of the way out
                h, hsrc = heading(math.sin(math.radians(bearing)), -math.cos(math.radians(bearing))), "curated"
            w = tags.get("wheelchair")
            if code in cur.get("known", []):
                acc, asrc = code not in cur["inaccessible"], "curated"
            elif w in ("yes", "designated", "no", "limited"):
                acc, asrc = w in ("yes", "designated"), "openstreetmap"
            else:
                acc, asrc = None, None
            e = {"id": f"{st.id}/exit-{code}", "code": code, "x": r2(q[0]), "z": r2(q[1]), "y": r2(self.terrain.at(*q)), "heading": h, "headingSource": hsrc,
                 "accessible": acc, "accessibleSource": asrc, "kind": kind, "source": src, "osm": node, "inArea": self.cov.contains(*q)}
            if node and q is not official:
                e["official"] = pt(official)
            out.append(e)
        return out

    def _nearest_station(self, q):
        return min(self.net.stations.values(), key=lambda s: (s.x - q[0]) ** 2 + (s.z - q[1]) ** 2).id

    # ---------- transfers
    def transfers(self, st):
        net, out = self.net, []
        inset = lambda key, a, b: any({a, b} == set(p) for p in self.cur[key])
        core = [c for c in st.codes if c != "CG"]
        for a, b in combinations(core, 2):
            fa, fb = self.G[a]["faces"], self.G[b]["faces"]
            if not fa or not fb:
                continue
            cross = inset("crossPlatform", a, b)
            walk = 60 + math.dist(fa[0]["at"], fb[0]["at"]) / 1.4 + 2.5 * abs(fa[0]["y"] - fb[0]["y"])
            secs = 30 if cross else int(round(walk / 10) * 10)
            out.append({"id": f"{st.id}/{a}-{b}", "from": net.info[a]["line"], "to": net.info[b]["line"], "fromCode": a, "toCode": b,
                        "station": st.id, "kind": "cross-platform" if cross else "unpaid-link" if inset("unpaid", a, b) else "paid",
                        "seconds": secs, "estimated": True, "source": "estimate"})
        for a, b in self.cur["walkLinks"]:
            for x, y in ((a, b), (b, a)):
                if x in st.codes and y in net.by_code and self.G[x]["faces"] and self.G[y]["faces"]:
                    d = math.dist(self.G[x]["faces"][0]["at"], self.G[y]["faces"][0]["at"])
                    out.append({"id": f"{st.id}/{x}~{y}", "from": net.info[x]["line"], "to": net.info[y]["line"], "fromCode": x, "toCode": y,
                                "station": net.by_code[y].id, "kind": "walk", "seconds": int(round((d * 1.25 / 1.3 + 90) / 10) * 10),
                                "estimated": True, "source": "estimate"})
        return out

    # ---------- assembly
    def footprint(self, st, plats):
        gs, src, extra = [g for c in st.codes for g in self.foot.get(c, [])], "lta-datamall", []
        for p in plats:
            c, q = p["stationCode"], Point(p["x"], p["z"])
            if not self.foot.get(c) and not any(g.distance(q) < 25 for g in gs + extra):
                extra += [g for g, _ in self.ura.get((st.id, self.net.lines[p["line"]]["mode"]), []) if g.distance(q) < 40][:1]
        allg = gs + extra
        if extra:
            src = "lta-datamall+data.gov.sg" if gs else "data.gov.sg"
        if not allg:
            if not plats:
                return None, [], None
            allg, src = [unshape(p).buffer(8, join_style="mitre") for p in plats], "estimate"
        u = shapely.union_all([g.buffer(0.5) for g in allg]).buffer(-0.5)
        parts = sorted(polys(u, 50), key=lambda g: -g.area)
        if len(parts) > 1:  # join near-touching boxes of one interchange
            j = u.buffer(12, join_style="mitre").buffer(-12, join_style="mitre")
            parts = sorted(polys(j.buffer(0), 50), key=lambda g: -g.area)
        parts = [g.simplify(0.75) for g in parts]
        return (parts[0] if parts else None), parts[1:], src

    def station_json(self, st):
        net = self.net
        plats = self.platforms(st)
        centre = (sum(p["x"] for p in plats) / len(plats), sum(p["z"] for p in plats) / len(plats)) if plats else (st.x, st.z)
        inside = self.cov.contains(*centre)
        nm = dict(st.names)
        for _, q, t in self.osm_st.get(norm(st.name), []):
            if math.dist(q, centre) < 800:
                for k, v in osm_names(t).items():
                    nm.setdefault(k, v)
        zh = next((self.zh[c] for c in st.codes if c in self.zh), None)
        if zh:
            nm["zh"] = zh
        nm["en"] = st.name
        nm.setdefault("ms", st.name)
        lines = list(dict.fromkeys(net.info[c]["line"] for c in st.codes))
        around = {"centre": centre, "platforms": [LineString(p["points"]) for p in plats], "box": None}
        d = {"id": st.id, "codes": list(st.codes), "formerCodes": [o for c in st.codes for o in net.info[c]["former"]],
             "abbr": st.abbr, "name": st.name, "names": {k: nm[k].replace("\u0bcd\u0bcd", "\u0bcd") for k in ("en", "zh", "ms", "ta") if k in nm},
             "groundY": r2(self.terrain.at(*centre)),
             "x": r2(centre[0]), "z": r2(centre[1]), "tile": tile_id(*centre), "inArea": inside, "lines": lines,
             "interchange": len(lines) > 1, "structure": self.G[st.codes[0]]["structure"],
             "opened": min((net.info[c]["opened"] for c in st.codes if net.info[c]["opened"]), default=None),
             "featured": st.id in self.cur["featured"]}
        if self.cov.grow(300).contains(*centre):
            main, parts, src = self.footprint(st, plats)
            if main is not None:
                if src != "estimate":
                    around["box"] = shapely.union_all([main, *parts])
                d.update(shape(main), footprintSource=src, areaM2=round(main.area))
                if parts:
                    d["moreFootprints"] = [shape(g) for g in parts]
        ex = self.exits(st, around)
        cur = self.cur["stations"].get(st.id)
        if cur:
            d["opened"] = cur.get("opened", d["opened"])
            d["concourseLevel"] = cur["concourse"]
            d["levels"] = [{"level": a, "use": b} for a, b in cur["levels"]]
        notes = [self.G[c]["note"] for c in st.codes if self.G[c]["note"]]
        if notes:
            d["layoutNote"] = " ".join(notes)
        d.update(exits=ex, platforms=plats, transfers=self.transfers(st), source="mrtdown" if st.src else "lta-gtfs")
        return d

    def build(self):
        net = self.net
        self.load_static(); self.faces(); self.resolve(); self.profiles(); self.load_exits();
        sts = {s.id: self.station_json(s) for s in net.stations.values()}
        lines = []
        masters = {t.get("ref"): t for t, _ in self.osm.rels.values() if t.get("type") == "route_master" and t.get("route_master") != "bus"}
        for lid in sorted(net.lines, key=LINE_ORDER.index):
            L = net.lines[lid]
            ds = [d for d in net.dirs if d.line == lid]
            nm = {**osm_names(masters.get(lid, {})), **L["names"]}
            if lid in self.zh_line:
                nm["zh"] = self.zh_line[lid]
            pats, seen = [], []
            for d in ds:
                if any(p["id"] == d.pattern for p in pats):
                    continue
                members = [x for x in ds if x.pattern == d.pattern]
                own = [c for c in dict.fromkeys(d.codes) if c not in seen]
                codes = list(dict.fromkeys(d.codes))
                if own and pats and len(own) < len(codes):  # branch: the spur plus its junction
                    k = [i for i, c in enumerate(codes) if c in own or (0 < i and codes[i - 1] in own) or (i + 1 < len(codes) and codes[i + 1] in own)]
                    codes = codes[min(k):max(k) + 1]
                inner = len(set(d.codes[1:-1]))
                kind = "lasso" if inner < len(d.codes) - 2 else "loop" if d.circular else "branch" if pats else "main"
                pats.append({"id": d.pattern, "kind": kind, "loop": kind == "loop", "stations": [net.by_code[c].id for c in codes], "codes": codes,
                             "directions": [x.id for x in members]})
                seen += own
            seen.sort(key=lambda c: (pats and c not in pats[0]["codes"] and lid != "CCL", re.match(r"[A-Z]+", c).group(), code_num(c)))
            tracks = [self.track_json(d) for d in ds]
            L_out = {"id": lid, "code": lid[:-3] if lid.endswith("LRT") else lid[:2],
                     "name": nm["en"], "names": {k: nm[k] for k in ("en", "zh", "ms", "ta") if k in nm}, "colour": L["colour"], "mode": L["mode"],
                     "operator": L["operator"], "cars": L["cars"], "doors": L["doors"], "trainLength": TRAIN_LEN.get(lid, 22 if L["mode"] == "lrt" else 80),
                     "loop": any(p["loop"] for p in pats),
                     "stations": [{"id": net.by_code[c].id, "code": c, "x": sts[net.by_code[c].id]["x"], "z": sts[net.by_code[c].id]["z"],
                                   "inArea": sts[net.by_code[c].id]["inArea"]} for c in seen],
                     "patterns": pats, "directions": tracks, "source": "mrtdown" if ds[0].service else "lta-gtfs"}
            if lid == "CCL" and L_out["loop"]:
                L_out["history"] = {"loopClosed": "2026-07-12", "stage": "CCL6", "addedCodes": ["CC30", "CC31", "CC32"],
                                    "renamedCodes": {"CE1": "CC34", "CE2": "CC33"}}
            lines.append(L_out)
        return {"vertical": {"datum": "absolute", "groundY": self.terrain.plain, "groundSource": self.terrain.source}, "lines": lines, "stations": sorted(sts.values(), key=lambda s: s["id"])}
