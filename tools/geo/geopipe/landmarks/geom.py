"""Orientation and footprint helpers."""
import numpy as np
import math
import shapely
from shapely.geometry import LineString, Polygon
from shapely.ops import linemerge

from ..common import lines, polys, r2


def heading_of(bearing):
    """Compass bearing (deg clockwise from north) -> contract heading in (-pi, pi]."""
    return wrap(-math.radians(bearing))


def bearing_of(h):
    return (-math.degrees(h)) % 360.0


def wrap(h):
    h = (h + math.pi) % (2 * math.pi) - math.pi
    return math.pi if h <= -math.pi else h


def dir_of(bearing):
    b = math.radians(bearing)
    return math.sin(b), -math.cos(b)


def bearing_between(a, b):
    return math.degrees(math.atan2(b[0] - a[0], -(b[1] - a[1]))) % 360.0


def adiff(a, b):
    return abs((a - b + 180) % 360 - 180)


def obb_frame(g):
    """Minimum rotated rectangle -> (cx, cz, length, width, long-axis bearing)."""
    c = list(shapely.minimum_rotated_rectangle(g).exterior.coords)[:4]
    e0, e1 = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    a, b, L, W = (c[0], c[1], e0, e1) if e0 >= e1 else (c[1], c[2], e1, e0)
    return sum(p[0] for p in c) / 4, sum(p[1] for p in c) / 4, L, W, bearing_between(a, b)


def fit_box(g, bearing):
    """Bounding box aligned with a given bearing; length measured along it."""
    fx, fz = dir_of(bearing)
    rx, rz = -fz, fx
    pts = shapely.get_coordinates(g)
    u = pts[:, 0] * fx + pts[:, 1] * fz
    v = pts[:, 0] * rx + pts[:, 1] * rz
    um, vm = (u.min() + u.max()) / 2, (v.min() + v.max()) / 2
    return um * fx + vm * rx, um * fz + vm * rz, float(u.max() - u.min()), float(v.max() - v.min()), bearing


def snap_bearing(target, axis, step=90.0):
    k = round(((target - axis + 180) % 360 - 180) / step)
    return (axis + k * step) % 360.0


def obb_json(cx, cz, L, W, axis, front):
    """obb.heading points along the long axis, in whichever sense is nearer the front."""
    if L < W:
        L, W, axis = W, L, axis + 90
    best = min((axis % 360, (axis + 180) % 360), key=lambda b: (round(adiff(b, front), 3), adiff(b, (front + 90) % 360)))
    return {"cx": r2(cx), "cz": r2(cz), "length": r2(L), "width": r2(W), "heading": round(wrap(heading_of(best)), 4)}


def merge(geoms, join=1.0, hull=False):
    """Union pieces, closing gaps up to `join` metres. Returns polygons, largest first."""
    u = shapely.union_all([g.buffer(0) if not g.is_valid else g for g in geoms])
    if hull:
        return [u.convex_hull]
    ps = polys(u)
    if len(ps) > 1 and join > 0:
        r = join / 2
        closed = u.buffer(r, join_style="mitre").buffer(-r, join_style="mitre")
        ps = polys(shapely.union_all([u, closed]).simplify(0.05))
    ps = [Polygon(p.exterior, [i for i in p.interiors if Polygon(i).area > 4]) for p in ps]
    return sorted(ps, key=lambda p: -p.area)


def chain(segs, toward=None):
    """Join line segments into one polyline running roughly toward the `toward` bearing."""
    out = [LineString(s) for s in segs]
    m = linemerge(out) if len(out) > 1 else out[0]
    best = max(lines(m), key=lambda l: l.length)
    pts = list(best.coords)
    if toward is not None and adiff(bearing_between(pts[0], pts[-1]), toward) > 90:
        return LineString(pts[::-1])
    return best


def principal_bearing(g):
    """Major axis of the area's second moments; steadier than the minimum rectangle on egg shapes."""
    x0, z0, x1, z1 = g.bounds
    st = max(x1 - x0, z1 - z0) / 80
    X, Z = np.meshgrid(np.arange(x0, x1, st), np.arange(z0, z1, st))
    m = shapely.contains_xy(g, X, Z)
    _, v = np.linalg.eigh(np.cov(np.vstack((X[m], Z[m]))))
    return bearing_between((0, 0), v[:, 1])


def centreline(g, toward):
    """Straight axis through the middle of an elongated outline."""
    cx, cz, L, _, b = obb_frame(g)
    if toward is not None and adiff(b, toward) > 90:
        b += 180
    fx, fz = dir_of(b)
    return LineString([(cx - fx * L / 2, cz - fz * L / 2), (cx + fx * L / 2, cz + fz * L / 2)])
