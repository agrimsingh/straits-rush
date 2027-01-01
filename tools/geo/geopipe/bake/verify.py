"""Check baked output against its sources: uv run python -m geopipe.bake.verify --baked DIR --base DIR"""
import argparse, sys
from collections import defaultdict
import numpy as np
from shapely.geometry import LineString, Point, Polygon, box

from ..common import write_json
from ..frame import TILE
from . import layers as L
from .__main__ import subdirs
from .codec import FORM_AREA, FORM_LINE, FORM_POINT
from .geom import GEOM_KEYS, detect
from .reader import Baked


def poly(f):
    return Polygon(f["footprint"], list(f.get("holes") or []))


def tri_area(f):
    v = np.concatenate([f["footprint"], *f["holes"]])
    t = v[np.asarray(f["triangles"], np.int64)].reshape(-1, 3, 2)
    s = ((t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 2, 0] - t[:, 0, 0]) * (t[:, 1, 1] - t[:, 0, 1])) / 2
    return float(-s.sum()), int((s > 0).sum())


class Acc:
    def __init__(self):
        self.err, self.bad, self.checked = 0.0, [], 0

    def dist(self, a, b):
        a, b = np.asarray(a, float).reshape(-1, 2), np.asarray(b, float).reshape(-1, 2)
        if a.shape != b.shape:
            self.bad.append("vertex count")
            return
        if a.size:
            self.err = max(self.err, float(np.abs(a - b).max()))

    def cmp(self, s, d, tol=1e-9):
        self.checked += 1
        form = detect(s)
        if form == FORM_AREA:
            self.dist(s["footprint"], d["footprint"])
            for x, y in zip(s.get("holes") or [], d["holes"]):
                self.dist(x, y)
        elif form == FORM_LINE:
            self.dist(s["points"], d["points"])
        elif form == FORM_POINT:
            self.dist([s["x"], s["z"]], [d["x"], d["z"]])
        for k, v in s.items():
            if k in GEOM_KEYS[form] or k in ("form", "tile") or (k == "holes" and not d.get("holes")):
                continue
            w = d.get(k)
            if k == "parts" and isinstance(v, list):
                if len(v) != len(w or []):
                    self.bad.append(f"{s.get('id')}.parts")
                for x, y in zip(v, w or []):
                    self.cmp(x, y)
            elif isinstance(v, float) and isinstance(w, (int, float)) and abs(v - w) <= tol:
                continue
            elif v != w:
                self.bad.append(f"{s.get('id')}.{k}: {v!r} != {w!r}")


def border_edges(items):
    """Source edges lying on a tile line; traced rasters often have them."""
    out = defaultdict(list)
    for it in items:
        if detect(it) != FORM_AREA:
            continue
        for r in [it["footprint"], *(it.get("holes") or [])]:
            for p, q in _on_lines(r):
                out[(it["id"], p[0], p[1])].append(q)
    return out


def _on_lines(r):
    r = np.round(np.asarray(r) * 100).astype(np.int64)
    n = np.roll(r, -1, 0)
    for ax in (0, 1):
        m = (r[:, ax] == n[:, ax]) & (r[:, ax] % (TILE * 100) == 0)
        for p, u, v in zip(r[m, ax].tolist(), r[m, 1 - ax].tolist(), n[m, 1 - ax].tolist()):
            yield (ax, p), (min(u, v), max(u, v))


def _xor(a, b, skip):
    """Length in cm where exactly one side has an edge not explained by the source."""
    ev = defaultdict(lambda: defaultdict(int))
    for sign, segs in ((1, a), (-1, b)):
        for i, _, u, v in _merge(segs):
            ev[i][u] += sign; ev[i][v] -= sign
    bad = 0
    for i, e in ev.items():
        real = skip(i)
        for u, v in real:
            e[u] += 0; e[v] += 0
        xs = sorted(e)
        acc = 0
        for u, v in zip(xs, xs[1:]):
            acc += e[u]
            if acc and not any(s <= u and v <= t for s, t in real):
                bad += v - u
    return bad


def seams(tiles, name, extent, real=None):
    """Count internal tile borders where the cut edges of both sides disagree."""
    side = defaultdict(lambda: [[], []])
    for t in tiles.values():
        tx, tz = t["t"]
        for f in t["layers"].get(name, []):
            if f["form"] != "area":
                continue
            r = np.round(f["footprint"] * 100).astype(np.int64)
            for (ax, a), (bx, b) in zip(r.tolist(), np.roll(r, -1, 0).tolist()):
                for axis, (p, q, u, v) in enumerate(((ax, bx, a, b), (a, b, ax, bx))):
                    if p == q and p % (TILE * 100) == 0:
                        lo = (tx, tz)[axis] * TILE * 100
                        seg = (f.get("id"), (tz, tx)[axis], min(u, v), max(u, v))
                        side[(axis, p)][1 if p == lo else 0].append(seg)
    total = bad = 0
    for (axis, p), (a, b) in side.items():
        if p in (extent[axis] * 100, extent[axis + 2] * 100):
            continue
        total += len(a)
        if _merge(a) != _merge(b) and _xor(a, b, lambda i: (real or {}).get((i, axis, p), [])) > 2:
            bad += 1
    return total, bad


def _merge(segs):
    out = []
    for i, c, u, v in sorted(segs, key=lambda s: (str(s[0]), *s[1:])):
        if out and out[-1][:2] == [i, c] and out[-1][3] >= u:
            out[-1][3] = max(out[-1][3], v)
        else:
            out.append([i, c, u, v])
    return [tuple(s) for s in out]


def verify(baked, dirs):
    _, sources = L.discover(dirs)
    m = baked.manifest
    c = m["coverage"]
    ext = (c["minX"], c["minZ"], c["maxX"], c["maxZ"])
    tiles = baked.tiles()
    res = {}
    for name, meta in m["layers"].items():
        src = sources.get(name)
        if not src:
            continue
        mode = meta["mode"]
        items = src.doc.get("items")
        if mode == "graph":
            g, a = baked.get(name), Acc()
            for k in ("nodes", "edges", *(k for k in src.doc if k in ("signals", "restrictions"))):
                for s, d in zip(src.doc[k], g[k]):
                    a.cmp(s, d)
            mism = sum(g["nodes"][i]["id"] != e["from"] or g["nodes"][j]["id"] != e["to"] for e, (i, j) in zip(g["edges"], g["topo"]))
            if a.bad:
                print(name, a.bad[:3])
            res[name] = {"checked": a.checked, "maxErrM": a.err, "mismatches": len(a.bad) + mism}
        elif not isinstance(items, list):
            if mode == "global":
                g, a = baked.get(name), Acc()
                for k, v in src.doc.items():
                    if L.is_records(v):
                        for x, y in zip(v, g[k], strict=True):
                            a.cmp(x, y)
                res[name] = {"checked": a.checked, "maxErrM": a.err, "mismatches": len(a.bad)}
            continue
        elif mode in ("own", "global", "points"):
            a = Acc()
            dec = baked.get(name).get("items", []) if mode == "global" else baked.all(name)
            split = {"buildings": "hidden-buildings", "places": "places-directory"}.get(name)
            if split:
                dec = dec + (baked.get(split) or {}).get("items", [])
            stray = len((baked.get(f"{name}.unplaced") or {}).get("items", []))
            by = {d.get("id"): d for d in dec}
            missing = 0
            for s in items:
                d = by.get(s.get("id"))
                if d is None:
                    missing += 1
                else:
                    a.cmp(s, d, 2e-3 if mode == "points" else 1e-9)
            res[name] = {"checked": len(dec), "missing": missing - stray, "maxErrM": a.err, "mismatches": len(a.bad)}
            if a.bad:
                print(name, a.bad[:3])
            if mode == "own" and name == "buildings":
                ta = pa = wrong = 0
                for b in dec:
                    if b.get("hidden"):
                        continue
                    for p in b.get("parts", []):
                        x, w = tri_area(p); ta += x; wrong += w; pa += poly(p).area
                idx = {(name, b["id"]): t["id"] for t in tiles.values() for b in t["layers"].get(name, [])}
                dangling = sum(idx.get((ln, i)) != o for t in tiles.values() for ln, i, o in t["refs"] if ln == name)
                refs = sum(ln == name for t in tiles.values() for ln, _, _ in t["refs"])
                res[name].update(refs=refs, danglingRefs=dangling, triAreaRatio=round(ta / max(pa, 1e-9), 5), flippedTris=wrong)
        elif mode == "clip":
            dec = baked.all(name)
            reg = box(*ext)
            sa = sum(poly(s).buffer(0).intersection(reg).area for s in items if detect(s) == FORM_AREA)
            da = sum(poly(d).area for d in dec if d["form"] == "area")
            sl = sum(LineString(s["points"]).intersection(reg).length for s in items if detect(s) == FORM_LINE)
            dl = sum(LineString(d["points"]).length for d in dec if d["form"] == "line")
            tris = [tri_area(d) for d in dec if d["form"] == "area"]
            n, bad = seams(tiles, name, ext, border_edges(items))
            r = {"pieces": len(dec)}
            if sa:
                r.update(areaRatio=round(da / sa, 6), triAreaRatio=round(sum(t[0] for t in tris) / da, 6),
                         flippedTris=sum(t[1] for t in tris), seamEdges=n, seamMismatches=bad)
            if sl:
                r.update(lengthRatio=round(dl / sl, 6))
                if name == "coast":  # direction must survive clipping
                    by = {s["id"]: LineString(s["points"]) for s in items}
                    r["reversed"] = sum(by[d["id"]].project(Point(d["points"][1])) < by[d["id"]].project(Point(d["points"][0])) for d in dec)
            res[name] = r
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--baked", required=True); ap.add_argument("--base", required=True)
    ap.add_argument("--staging"); ap.add_argument("--overlay", action="append", default=[]); ap.add_argument("--out")
    a = ap.parse_args()
    res = verify(Baked(a.baked), [a.base, *subdirs(a.staging), *a.overlay])
    for k, v in res.items():
        print(k, v)
    if a.out:
        write_json(a.out, res)
    return 1 if any(v.get("mismatches") or v.get("seamMismatches") or v.get("maxErrM", 0) > 0.0051 for v in res.values()) else 0


if __name__ == "__main__":
    sys.exit(main())
