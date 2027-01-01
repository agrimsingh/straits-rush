"""Spatial selection for area-bound queries."""
import math
from collections import defaultdict

from ..frame import to_lat, to_lon, to_xz


def stop_weights(stops, routes=(), volume=None):
    """code -> (x, z, weight, road, record) for stops that have a location."""
    services = defaultdict(set)
    for r in routes:
        services[r["BusStopCode"]].add(r["ServiceNo"])
    out = {}
    for s in stops:
        lat, lon = float(s.get("Latitude") or 0), float(s.get("Longitude") or 0)
        if not lat or not lon:
            continue
        code = s["BusStopCode"]
        n = len(services[code])
        if services and n == 0:
            continue
        w = max(n, 1) + (math.sqrt(volume.get(code, 0)) / 20 if volume else 0)
        x, z = to_xz(lon, lat)
        out[code] = (x, z, w, s.get("RoadName") or "", s)
    return out


def select_stops(weighted, area, k=40):
    """Pick k busy, well-spread stops inside `area` (deterministic greedy selection)."""
    cands = sorted((c, v) for c, v in weighted.items() if area.contains(v[0], v[1]))
    if len(cands) <= k:
        return [c for c, _ in cands]
    top = max(v[2] for _, v in cands)
    # Typical spacing if k stops tile the served part of the area.
    xs, zs = [v[0] for _, v in cands], [v[1] for _, v in cands]
    spacing = math.sqrt(max((max(xs) - min(xs)) * (max(zs) - min(zs)), 1.0) / k)
    near = {c: math.inf for c, _ in cands}
    roads, chosen = defaultdict(int), []
    left = dict(cands)
    while len(chosen) < k:
        def score(c):
            _, _, w, road, _ = left[c]
            spread = min(near[c] / (1.5 * spacing), 1.0)
            return (0.35 + w / top) * spread ** 1.5 / (1 + 0.5 * roads[road])
        best = max(left, key=lambda c: (score(c), c))
        x, z, _, road, _ = left.pop(best)
        chosen.append(best)
        roads[road] += 1
        for c, v in left.items():
            near[c] = min(near[c], math.hypot(v[0] - x, v[1] - z))
    return sorted(chosen)


def cover_circles(area, max_km=4.0):
    """Grid of (lat, lon, radius_km) circles that together cover the whole area."""
    w, h = area.max_x - area.min_x, area.max_z - area.min_z
    cell = max_km * 1000 * math.sqrt(2) * 0.98
    nx, nz = max(1, math.ceil(w / cell)), max(1, math.ceil(h / cell))
    cw, ch = w / nx, h / nz
    r = math.ceil(math.hypot(cw, ch) / 2 / 100 + 0.5) / 10
    return [(round(to_lat(area.min_z + (j + 0.5) * ch), 5), round(to_lon(area.min_x + (i + 0.5) * cw), 5), r)
            for j in range(nz) for i in range(nx)]
