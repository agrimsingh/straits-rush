"""Find footprint edges that face a street."""
import numpy as np
import shapely
from shapely.geometry import LineString
from shapely.strtree import STRtree


PENALTY = {"motorway": None, "motorway_link": None, "trunk_link": None, "primary": 0, "secondary": 0, "tertiary": 0,
           "trunk": 6, "unclassified": 2, "residential": 2, "living_street": 2, "pedestrian": 0, "service": 14, "road": 4}


class Streets:
    def __init__(self, roads, walks, geoms):
        segs, pen, names = [], [], []
        for e in roads:
            if e.get("tunnel") or (e.get("bridge") and e.get("layer", 0) > 0) or e.get("passage"):
                continue
            cls = e["class"]
            p = PENALTY.get(cls, 10 if cls.endswith("_link") else 8)
            if p is None or e.get("service") in ("parking_aisle", "drive-through"):
                continue
            if cls == "service":
                p = 4 if e.get("name") else 8 if e.get("service") == "alley" else 14
            segs.append(LineString(e["points"]))
            pen.append(p - e.get("width", 6) / 2)
            names.append((e.get("name") or "").lower())
        for e in walks:
            if (e.get("class") == "pedestrian" or (e.get("class") == "footway" and e.get("name") and not e.get("subtype"))) \
                    and not e.get("tunnel") and not e.get("bridge") and not e.get("passage"):
                segs.append(LineString(e["points"]))
                pen.append(1 if e["class"] == "pedestrian" else 6)
                names.append((e.get("name") or "").lower())
        self.segs, self.pen, self.names = np.array(segs, dtype=object), np.array(pen, float), names
        self.tree = STRtree(segs) if segs else None
        self.geoms = np.array(geoms, dtype=object)
        self.btree = STRtree(geoms)

    def front(self, i, ring, street=None, reach=45.0, single=False):
        if self.tree is None or len(ring) < 3:
            return []
        V = np.array(ring, float)
        E = np.roll(V, -1, axis=0) - V
        L = np.hypot(E[:, 0], E[:, 1])
        D = E / np.maximum(L, 1e-9)[:, None]
        sgn = 1 if np.sum(V[:, 0] * np.roll(V[:, 1], -1) - np.roll(V[:, 0], -1) * V[:, 1]) < 0 else -1
        N = np.column_stack([-D[:, 1], D[:, 0]]) * sgn  # outward
        M = V + E / 2
        street = (street or "").lower()
        cand = [k for k in range(len(V)) if L[k] >= 1.5]
        if len(cand) > 40:
            cand = sorted(cand, key=lambda k: -L[k])[:40]
        score = {}
        for k in cand:
            ray = shapely.LineString([M[k] + N[k] * 0.3, M[k] + N[k] * reach])
            probe = shapely.Point(M[k] + N[k] * 0.8)
            if any(j != i for j in self.btree.query(probe, predicate="intersects")):
                continue
            hits = self.tree.query(ray, predicate="intersects")
            if not len(hits):
                continue
            o = shapely.Point(M[k])
            best = None
            for h in hits:
                ip = ray.intersection(self.segs[h])
                d = ip.distance(o)
                s = d + self.pen[h] - (12 if street and self.names[h] == street else 0)
                if best is None or s < best[0]:
                    best = (s, d)
            s, d = best
            clear = shapely.LineString([M[k] + N[k] * 0.5, M[k] + N[k] * max(1.0, d)])
            if any(j != i and clear.intersection(self.geoms[j]).length > 2 for j in self.btree.query(clear, predicate="intersects")):
                continue
            score[k] = s
        if not score:
            return []
        top = min(score, key=lambda k: score[k] - 0.15 * min(L[k], 40))
        slack = 10 if single else 14
        out = set()
        for k, s in score.items():
            same = D[k] @ D[top] > 0.8 and abs((M[k] - M[top]) @ N[top]) < 6
            if same or (s <= score[top] + slack and L[k] >= 2.5 and D[k] @ D[top] < 0.5):
                if single and D[k] @ D[top] < -0.5:
                    continue
                out.add(k)
        # pull in short collinear fragments
        n = len(V)
        for k in list(out):
            for step in (1, -1):
                j = (k + step) % n
                while j not in out and L[j] < 2.5 and D[j] @ D[k] > 0.85:
                    out.add(j)
                    j = (j + step) % n
        return sorted(int(k) for k in out)
