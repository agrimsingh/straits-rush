"""Per-direction track geometry assembled hop by hop from OSM route relations."""
import heapq, math, re
from collections import defaultdict

import numpy as np
from shapely.geometry import Point, shape as gshape
from shapely.strtree import STRtree

from ..common import lines as glines, read_json
from ..osm import lonlat_to_xz
from .util import Path2, chain, norm


def fit(path, pts, circular_hint=False, slack=600):
    """Greedily place an ordered list of points along a path. Returns [(s, err)] or None entries."""
    out, prev, prev_i = [], None, None
    for i, q in enumerate(pts):
        if prev is None:
            s, e = path.project(q)
            if circular_hint and i + 1 < len(pts):
                s2, e2 = path.project(q, 0, 1500)
                if e2 < 400:
                    s, e = s2, e2
        else:
            gap = sum(math.dist(pts[k], pts[k + 1]) for k in range(prev_i, i))
            if prev + 0.5 * gap >= path.length - 1:
                out.append(None); continue
            s, e = path.project(q, prev + 0.5 * gap, prev + 1.8 * gap + slack)
            if e > 350:  # maybe the run restarts further on
                s3, e3 = path.project(q, prev)
                if e3 < 250 and s3 - prev < 3 * gap + 2000:
                    s, e = s3, e3
        if e > 450:
            out.append(None)
        else:
            out.append((s, e)); prev, prev_i = s, i
    return out


class RailGraph:
    """Fallback router over the indicative URA rail alignment."""

    def __init__(self, path):
        self.adj, self.segs = defaultdict(list), []
        key = lambda p: (round(p[0] / 2), round(p[1] / 2))
        self.xy = {}
        for f in read_json(path)["features"]:
            if f["properties"].get("RAIL_TYPE") == "RAILWAY" or not f["geometry"]:
                continue
            for g in glines(lonlat_to_xz(gshape(f["geometry"]))):
                c = list(g.simplify(2).coords)
                a, b = key(c[0]), key(c[-1])
                self.xy[a], self.xy[b] = c[0], c[-1]
                i = len(self.segs)
                self.segs.append((c, g.length, a, b, g))
                self.adj[a].append((b, i, 1)); self.adj[b].append((a, i, -1))
        self.tree = STRtree([s[4] for s in self.segs])

    def route(self, p, q):
        i, j = int(self.tree.nearest(Point(p))), int(self.tree.nearest(Point(q)))
        A, B = self.segs[i], self.segs[j]
        if A[4].distance(Point(p)) > 200 or B[4].distance(Point(q)) > 200:
            return None
        pa, pb = Path2(A[0]), Path2(B[0])
        sa, sb = pa.project(p)[0], pb.project(q)[0]
        if i == j:
            return pa.sub(sa, sb) if sa < sb else pa.sub(sb, sa)[::-1]
        dist, prev, heap = {A[2]: sa, A[3]: pa.length - sa}, {}, [(sa, A[2]), (pa.length - sa, A[3])]
        heapq.heapify(heap)
        limit = 2.5 * math.dist(p, q) + 500
        while heap:
            d, n = heapq.heappop(heap)
            if d > dist[n] or d > limit:
                continue
            for m, k, sgn in self.adj[n]:
                nd = d + self.segs[k][1]
                if nd < dist.get(m, 1e18):
                    dist[m], prev[m] = nd, (n, k, sgn); heapq.heappush(heap, (nd, m))
        opts = [(dist[n] + extra, n, tail) for n, extra, tail in ((B[2], sb, 0), (B[3], pb.length - sb, 1)) if n in dist]
        if not opts:
            return None
        _, n, tail = min(opts)
        mids = []
        while n in prev:
            m, k, sgn = prev[n]
            mids.append(self.segs[k][0] if sgn > 0 else self.segs[k][0][::-1]); n = m
        head = pa.sub(0, sa)[::-1] if n == A[2] else pa.sub(sa, pa.length)
        end = pb.sub(0, sb) if not tail else pb.sub(sb, pb.length)[::-1]
        return head + [c for m in reversed(mids) for c in m] + end


def signed_area(pts):
    """Positive when clockwise seen from above (z points south)."""
    a = np.asarray(pts)
    return 0.5 * float((a[:-1, 0] * a[1:, 1] - a[1:, 0] * a[:-1, 1]).sum())


def osm_routes(osm):
    out = defaultdict(list)
    for rid, t, m in osm.routes("subway", "light_rail", "monorail", "train"):
        pts, _ = chain([osm.ways[r][1] for ty, r, ro in m if ty == "w" and r in osm.ways and not ro.startswith("platform")])
        if len(pts) < 2:
            continue
        stops = [osm.nodes[r] for ty, r, ro in m if ty == "n" and r in osm.nodes and ro.startswith("stop")]
        closed = math.dist(pts[0], pts[-1]) < 60
        label = (t.get("direction", "") + " " + t.get("name", "")).lower()
        if closed:
            # loop relations sometimes list stops backwards, so trust the stated winding where there is one
            want = -1 if re.search(r"anticlockwise|anti-clockwise|counter|↺", label) else 1 if re.search(r"clockwise|↻", label) else 0
            have = 1 if signed_area(pts) > 0 else -1
            if not want and len(stops) > 2:
                P = Path2(pts)
                fwd = (P.project(stops[2][:2])[0] - P.project(stops[1][:2])[0]) % P.length < P.length / 2
                want = have if fwd else -have
            if want != have:
                pts = pts[::-1]
        elif len(stops) >= 2:
            P = Path2(pts)
            k = max(1, len(stops) // 4)
            if P.project(stops[0][:2])[0] > P.project(stops[k][:2])[0]:
                pts = pts[::-1]
        out[t.get("ref", "")].append({"id": rid, "tags": t, "pts": pts, "stops": stops, "closed": closed})
    return out


def build_tracks(net, osm, fallback=None):
    routes = osm_routes(osm)
    stats = defaultdict(int)
    graph = None
    built = {}
    net.stopnodes = {}
    for d in net.dirs:
        q = []
        for c in d.codes:
            st = net.by_code[c]
            cand = [s for R in routes.get(d.line, []) for s in R["stops"]
                    if math.dist(s[:2], (st.x, st.z)) < 600 and norm(st.name) in norm(s[2].get("name"))]
            q.append((sum(s[0] for s in cand) / len(cand), sum(s[1] for s in cand) / len(cand)) if cand else net.xz(c))
        span = [math.dist(a, b) for a, b in zip(q, q[1:])]
        best = None
        cands = []
        for R in routes.get(d.line, []):
            for rev in (False, True):
                seq = R["pts"][::-1] if rev else R["pts"]
                P = Path2(seq + seq[1:] if R["closed"] else seq)
                f = fit(P, q, R["closed"])
                ok = {i for i in range(len(span)) if f[i] and f[i + 1] and 0.6 * span[i] <= f[i + 1][0] - f[i][0] <= 1.8 * span[i] + 500}
                if not ok:
                    continue
                # prefer each relation's own travel direction so both directions keep separate tracks
                score = -100 * len(ok) + (300 if rev else 0) + (0 if R["closed"] == d.circular else 200) + 0.2 * sum(x[1] for x in f if x)
                cands.append((score, R["id"], R, P, f, ok))
        cands.sort(key=lambda c: c[0])
        best = cands[0] if cands else None
        pts, pos, acc, srcs = [], [0.0], 0.0, set()
        for i in range(len(span)):
            hit = next((c for c in cands if i in c[5]), None)
            a, b = d.codes[i], d.codes[i + 1]
            if hit:
                seg = hit[3].sub(hit[4][i][0], hit[4][i + 1][0]); srcs.add("openstreetmap"); stats["osm"] += 1
            elif (b, a) in built:
                seg = built[(b, a)][::-1]; srcs.add("openstreetmap"); stats["reversed"] += 1
            else:
                if graph is None and fallback:
                    graph = RailGraph(fallback)
                seg = (graph.route(q[i], q[i + 1]) if graph else None) or None
                srcs.add("data.gov.sg" if seg else "straight"); stats["ura" if seg else "straight"] += 1
                seg = seg or [q[i], q[i + 1]]
            built[(a, b)] = seg
            seq = ([pts[-1]] if pts else []) + list(seg)
            acc += sum(math.dist(u, v) for u, v in zip(seq, seq[1:]))
            pts += list(seg)
            pos.append(acc)
        d.track, d.pos = Path2(pts), pos
        d.source = "+".join(sorted(srcs))
        d.osm = f"r{best[1]}" if best else None
        if best:
            for c, s in zip(d.codes, pos):
                here = d.track.at(s)
                near = min(best[2]["stops"], key=lambda n: math.dist(here, n[:2]), default=None)
                if near and math.dist(here, near[:2]) < 120:
                    net.stopnodes[(c, d.index)] = net.stopnodes.get((c, d.index)) or near[2]
    return dict(stats)
