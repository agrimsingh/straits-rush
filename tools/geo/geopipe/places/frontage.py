"""Street-facing facade edges and side-by-side storefront layout."""
import math
from collections import defaultdict

import numpy as np
from shapely.geometry import LineString, Point
from shapely.strtree import STRtree

from ..common import pt, r2
from . import text as tx

# weight of the space in front of an edge (lower is better; added to distance cost)
ROAD_COST = {"primary": 0, "secondary": 0, "tertiary": 0, "residential": 0, "unclassified": 1, "living_street": 0,
             "primary_link": 10, "secondary_link": 10, "tertiary_link": 10, "trunk": 12, "trunk_link": 16, "pedestrian": 0}
MIN_W = 3.0
GAP = 0.3


def heading(nx, nz):
    return round(math.atan2(-nx, -nz), 4)


class Streets:
    def __init__(self, city):
        self.city = city
        self.lines, self.info = [], []
        for e, walk in [(e, False) for e in city.roads] + [(e, True) for e in city.walks]:
            c = e["class"]
            if e.get("tunnel") or e.get("bridge") or (e.get("layer") or 0) != 0 or len(e["points"]) < 2:
                continue
            name = e.get("name")
            if walk:
                if c == "corridor" or e.get("subtype") in ("crossing", "traffic_island"):
                    continue
                if c == "pedestrian":
                    cost = 0 if name else 10
                elif c in ("footway", "cycleway", "path"):
                    cost = 4 if name else 28
                elif c == "steps":
                    cost = 30
                else:
                    continue
            else:
                if c.startswith("motorway") or e.get("service") in ("parking_aisle",):
                    continue
                if c == "service":
                    cost = 6 if name else (30 if e.get("service") in ("driveway", "drive-through") else 22)
                elif c in ROAD_COST:
                    cost = ROAD_COST[c]
                else:
                    continue
            self.lines.append(LineString(e["points"]))
            self.info.append((name, tx.norm_street(name) if name else None, cost, cost < 14))
        self.tree = STRtree(self.lines)

    def nearest_name(self, x, z, reach=150):
        p = Point(x, z)
        near = [int(j) for j in self.tree.query(p, predicate="dwithin", distance=reach) if self.info[int(j)][0] and self.info[int(j)][3]]
        return self.info[min(near, key=lambda j: self.lines[j].distance(p))][0] if near else None


class Run:
    """Consecutive, nearly collinear footprint edges."""

    def __init__(self, pts, first):
        self.pts, self.first = pts, first
        seg = np.diff(np.array(pts), axis=0)
        self.seglen = np.hypot(seg[:, 0], seg[:, 1])
        self.cum = np.concatenate([[0], np.cumsum(self.seglen)])
        self.length = float(self.cum[-1])
        self.cost, self.street, self.nkey, self.public = 1e9, None, None, False
        self.free, self.options = False, {}
        dx, dz = pts[-1][0] - pts[0][0], pts[-1][1] - pts[0][1]
        n = math.hypot(dx, dz) or 1
        self.dx, self.dz = dx / n, dz / n

    def locate(self, s):
        i = min(int(np.searchsorted(self.cum, s, side="right")) - 1, len(self.seglen) - 1)
        i = max(i, 0)
        while i < len(self.seglen) - 1 and self.seglen[i] == 0:
            i += 1
        L = self.seglen[i] or 1
        t = min(1.0, max(0.0, (s - self.cum[i]) / L))
        (x0, z0), (x1, z1) = self.pts[i], self.pts[i + 1]
        dx, dz = (x1 - x0) / L, (z1 - z0) / L
        return i, float(t), x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, (-dz, dx)

    def project(self, x, z):
        x0, z0 = self.pts[0]
        s = (x - x0) * self.dx + (z - z0) * self.dz
        off = abs((x - x0) * -self.dz + (z - z0) * self.dx)
        return s, off


def runs_of(ring, sign):
    n = len(ring)
    ang = [math.atan2(ring[(i + 1) % n][1] - ring[i][1], ring[(i + 1) % n][0] - ring[i][0]) for i in range(n)]
    turn = lambda i: abs((ang[i] - ang[i - 1] + math.pi) % (2 * math.pi) - math.pi)
    start = max(range(n), key=turn)
    out, cur = [], [start]
    for k in range(1, n + 1):
        i = (start + k) % n
        if k < n and abs((ang[i] - ang[cur[0]] + math.pi) % (2 * math.pi) - math.pi) < math.radians(6):
            cur.append(i)
            continue
        r = Run([tuple(ring[j]) for j in cur] + [tuple(ring[(cur[-1] + 1) % n])], cur[0])
        r.n, r.sign = n, sign
        out.append(r)
        cur = [i]
    return out


def place(run, s, w, key=None):
    i, t, x, z, (nx, nz) = run.locate(s)
    nx, nz = nx * run.sign, nz * run.sign
    lx, lz = -nz * w / 2, nx * w / 2   # left as seen from the street
    street = run.options[key][1] if key in run.options else run.street
    return {"x": r2(x), "z": r2(z), "a": pt((x + lx, z + lz)), "b": pt((x - lx, z - lz)), "edge": (run.first + i) % run.n,
            "t": round(t, 4), "width": r2(w), "heading": heading(nx, nz), "street": street}


def grounded(b, r, f):
    *_, x, z, (nx, nz) = r.locate(r.length * f)
    return b.ground.intersects(Point(x - nx * r.sign * 0.8, z - nz * r.sign * 0.8))


def analyse(city, streets, b, reach=45.0):
    """Scored facade runs of a building (cached)."""
    if b.edges is not None:
        return b.edges
    ring = b.d["footprint"]
    a = np.array(ring)
    area2 = np.sum(a[:, 0] * np.roll(a[:, 1], -1) - np.roll(a[:, 0], -1) * a[:, 1])
    runs = runs_of(ring, 1 if area2 < 0 else -1)
    near = [int(i) for i in city.tree.query(b.g, predicate="dwithin", distance=reach) if int(i) != b.i]
    blockers = [city.B[i].g for i in near if city.B[i].area > 25 and city.B[i].d["type"] not in ("roof", "shelter", "carport")
                and city.B[i].d.get("minHeight", 0) < 2.5]
    btree = STRtree(blockers) if blockers else None
    for r in runs:
        if r.length < 2.0:
            continue
        probes = [0.5] if r.length < 12 else [0.2, 0.5, 0.8]
        free, best = 0, {}
        for f in probes:
            *_, x, z, (nx, nz) = r.locate(r.length * f)
            nx, nz = nx * r.sign, nz * r.sign
            if b.ground is not None and not b.ground.intersects(Point(x - nx * 0.8, z - nz * 0.8)):
                free -= len(probes)  # raised part such as a link bridge
                break
            o = (x + nx * 0.4, z + nz * 0.4)
            ray = LineString([o, (x + nx * reach, z + nz * reach)])
            clear = reach
            if btree is not None:
                for j in btree.query(ray, predicate="intersects"):
                    clear = min(clear, blockers[j].distance(Point(o)))
            if clear < 1.0:
                continue
            free += 1
            hits = 0
            for ang in (0, 0.6, -0.6):
                if ang and hits:
                    break
                ca, sa = math.cos(ang), math.sin(ang)
                vx, vz = nx * ca - nz * sa, nx * sa + nz * ca
                lim = clear if not ang else reach * 0.7
                rr = ray if not ang else LineString([o, (o[0] + vx * lim, o[1] + vz * lim)])
                if not ang:
                    rr = LineString([o, (o[0] + vx * (clear + 1.5), o[1] + vz * (clear + 1.5))])
                else:
                    if btree is not None:
                        for j in btree.query(rr, predicate="intersects"):
                            lim = min(lim, blockers[j].distance(Point(o)))
                    rr = LineString([o, (o[0] + vx * (lim + 0.5), o[1] + vz * (lim + 0.5))])
                for j in streets.tree.query(rr, predicate="intersects"):
                    name, key, cost, public = streets.info[j]
                    c = streets.lines[j].distance(Point(o)) + cost + (8 if ang else 0)
                    if public:
                        hits += 1
                    k = key or f"_{cost}"
                    if k not in best or c < best[k][0]:
                        best[k] = (c, name, key, public)
        if free * 2 < len(probes) or (b.ground is not None and r.length >= 12 and not all(
                grounded(b, r, f / 8) for f in range(1, 8))):
            continue
        r.free = True
        r.options = best
        if best:
            c, name, key, public = min(best.values(), key=lambda v: v[0])
            # long facades are preferred over chamfers and jogs
            r.cost = c + max(0, 5 - r.length) * 4
            r.street, r.nkey, r.public = name, key, public
        else:
            r.cost = 80.0
    b.edges = [r for r in runs if r.free]
    b.edges.sort(key=lambda r: r.cost)
    return b.edges


def run_cost(r, key):
    if key and key in r.options:
        return r.options[key][0] - 25 + max(0, 5 - r.length) * 4
    return r.cost


def pick(city, streets, b, x, z, key, precise):
    runs = analyse(city, streets, b, 45.0 if b.area < 2000 else 70.0)
    if not runs:
        return None
    key = key or b.street

    def total(r):
        s, off = r.project(x, z)
        s = min(max(s, 0), r.length)
        *_, px, pz, _n = r.locate(s)
        d = math.hypot(px - x, pz - z)
        w = 1.5 if b.area > 600 else 0.5
        return run_cost(r, key) + d * (w if precise else w * 0.5)
    return min(runs, key=total)


def addr_frontage(city, streets, b, p):
    r = pick(city, streets, b, p.bx, p.bz, p.street, p.head.family == "osm")
    if r is None:
        return None
    key = p.street or b.street
    s = r.project(p.bx, p.bz)[0] if b.area > 600 or p.head.family == "osm" else r.length / 2
    w = min(r.length, p.width)
    s = min(max(s, w / 2), r.length - w / 2)
    return place(r, s, w, key)


def spread(want, widths, L):
    """Centres closest to `want` (sorted) without overlap inside [0, L]."""
    n, pos = len(want), []
    # isotonic layout: merge overlapping groups and centre each on the mean of its wishes
    groups = []
    for i in range(n):
        groups.append([i, i, want[i] - widths[i] / 2, widths[i] + GAP, 1])
        while True:
            g = groups[-1]
            g_start = min(max(g[2], 0.0), max(0.0, L - (g[3] - GAP)))
            if len(groups) > 1:
                h = groups[-2]
                h_start = min(max(h[2], 0.0), max(0.0, L - (h[3] - GAP)))
                if h_start + h[3] > g_start + 1e-9:
                    total = h[4] + g[4]
                    mean = (h[2] * h[4] + (g[2] - h[3]) * g[4]) / total
                    groups.pop()
                    groups[-1] = [h[0], g[1], mean, h[3] + g[3], total]
                    continue
            break
    for a, z, start, tot, _ in groups:
        s = min(max(start, 0.0), max(0.0, L - (tot - GAP)))
        for i in range(a, z + 1):
            pos.append(s + widths[i] / 2)
            s += widths[i] + GAP
    return pos


def ordered(items):
    """items: [(want, place)] -> list sorted along the run, unit numbers ascending or descending."""
    items = sorted(items, key=lambda it: (it[0], it[1].id))
    numbered = [it for it in items if it[1].order is not None]
    if len(numbered) < 2:
        return items
    ws = np.array([w for w, _ in numbered], float)
    os_ = np.array([p.order for _, p in numbered], float)
    corr = float(np.sum((ws - ws.mean()) * (os_ - os_.mean())))
    seq = sorted(numbered, key=lambda it: (it[1].order, it[1].unit or "", it[1].id), reverse=corr < -1e-6)
    slots = iter([(w, q[1]) for (w, _), q in zip(numbered, seq)])
    return [next(slots) if it[1].order is not None else it for it in items]


def layout(city, streets, b, cands):
    """Assign non-overlapping slots to candidates (best first). Returns those left without a slot."""
    runs = [r for r in analyse(city, streets, b, 45.0 if b.area < 2000 else 70.0) if r.length >= MIN_W - 0.5]
    if not runs:
        runs = [r for r in analyse(city, streets, b) if r.length >= 2.0][:1]
        if not runs:
            return list(cands)
    small = b.kind == "shop" or b.area <= 450
    usable = [r for r in runs if r.public] or runs[:1]
    front = pick(city, streets, b, cands[0].bx, cands[0].bz, cands[0].street, cands[0].head.family == "osm")
    if front not in usable:
        usable = [front, *usable] if front in runs else usable
    if small:
        f0 = front if front in usable else usable[0]
        # a shophouse exposes its front, plus a second face at corners or for through-lots
        extra = [r for r in usable if r is not f0 and r.public and r.street and r.nkey != f0.nkey]
        usable = [f0] + ([extra[0]] if extra else [])
    elif b.kind in ("mall", "tower", "hotel", "block"):
        top = min(r.cost for r in usable)
        usable = [r for r in usable if r.cost <= top + 25 or r is front] or usable[:1]
    load = defaultdict(list)
    cap = {id(r): (2 if r.length >= 9 else 1) if small and r is usable[0] else max(1, int(r.length / (MIN_W + GAP))) for r in usable}
    if small and len(usable) > 1:
        cap[id(usable[1])] = 2 if usable[1].length >= 14 else 1
    left = []
    for p in cands:
        key = p.street or b.street
        precise = p.head.family == "osm"

        def total(r):
            s = min(max(r.project(p.bx, p.bz)[0], 0), r.length)
            *_, px, pz, _n = r.locate(s)
            d = math.hypot(px - p.bx, pz - p.bz)
            c = run_cost(r, key) + (d * (0.6 if small else 1.5 if precise else 0.7))
            if small and r is not usable[0]:
                c += 6
            if not small:
                c += len(load[id(r)]) * 6.0 / max(r.length, 6) * 20
            return c
        free = [r for r in usable if len(load[id(r)]) < cap[id(r)] and
                ((small and (r is usable[0] or p.street and p.street == r.nkey)) or
                 (not small and sum(min(q.width, 5.0) + GAP for q in load[id(r)]) + min(p.width, 4) <= max(r.length, 4.5)))]
        if not free:
            left.append(p)
            continue
        load[id(min(free, key=total))].append(p)
    for r in usable:
        ps = load.get(id(r))
        if not ps:
            continue
        L = r.length
        if len(ps) == 1:
            p = ps[0]
            w = min(L, max(p.width, L * 0.9) if small else max(p.width, 6.0) if b.kind in ("mall", "tower") else p.width)
            if p.anchor and not small and b.area < 5000:
                w = min(L, max(w, min(L * 0.6, 30)))
            s = L / 2 if small or (p.anchor and b.area < 5000) else min(max(r.project(p.bx, p.bz)[0], w / 2), L - w / 2)
            p.frontage = place(r, s, w, p.street or b.street)
            continue
        room = L - GAP * (len(ps) - 1)
        widths = {p.id: p.width for p in ps}
        tot = sum(widths.values())
        if tot > room:
            share = room / len(ps)
            # shrink wide slots first
            floor_w = min(MIN_W, share)
            excess = sum(max(0, w - floor_w) for w in widths.values()) or 1
            k = max(0.0, (room - floor_w * len(ps)) / excess)
            widths = {i: floor_w + max(0, w - floor_w) * min(k, 1) for i, w in widths.items()}
        elif small:
            f = min(room * 0.95 / tot, 1.5)
            widths = {i: w * max(f, 1) for i, w in widths.items()}
        want = [(r.project(p.bx, p.bz)[0], p) for p in ps]
        seq = ordered(want)
        ws = [widths[p.id] for _, p in seq]
        cs = spread([w for w, _ in seq], ws, L)
        for c, w, (_, p) in zip(cs, ws, seq):
            p.frontage = place(r, c, w, p.street or b.street)
    return left
