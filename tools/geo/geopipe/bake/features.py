"""Turn source records into encoded feature sets and point columns, and back."""
from dataclasses import dataclass, field
import numpy as np

from . import codec
from .codec import FORM_AREA, FORM_LINE, FORM_NONE, FORM_POINT
from .geom import GEOM_KEYS, detect, quant, triangulate

# Lossless table hints keyed by a column both records and hints share.
COPIES = {"sign": "name"}
NESTED = ("frontage",)
FORM_NAMES = {FORM_AREA: "area", FORM_LINE: "line", FORM_POINT: "point"}


@dataclass
class Feat:
    form: int
    rings: list
    props: dict
    kids: dict = field(default_factory=dict)   # key -> [Feat]


def _child_list(v):
    return isinstance(v, list) and bool(v) and all(isinstance(x, dict) and detect(x) != FORM_NONE for x in v)


def make(rec, q, form=None):
    form = detect(rec) if form is None else form
    if form == FORM_AREA:
        rings = [quant(rec["footprint"], q)] + [quant(h, q) for h in rec.get("holes") or []]
    elif form == FORM_LINE:
        rings = [quant(rec["points"], q)]
    elif form == FORM_POINT:
        rings = [quant([[rec["x"], rec["z"]]], q)]
    else:
        rings = []
    drop = set(GEOM_KEYS[form])
    if form in FORM_NAMES:
        drop.add("form")
    props, kids = {}, {}
    for k, v in rec.items():
        if k in drop:
            continue
        if k == "form":
            props["sourceForm"] = v
            continue
        if form != FORM_NONE and k == "parts" and _child_list(v):
            kids[k] = [make(x, q) for x in v]
        else:
            props[k] = v
    return Feat(form, rings, props, kids)


def encode(w, feats, origin, tri=True, child_tri_only=False, compact=False):
    """child_tri_only: skip triangulating parents that carry `parts` (buildings draw their parts)."""
    shapes = []
    for f in feats:
        t = triangulate(f.rings) if tri and f.form == FORM_AREA and not (child_tri_only and "parts" in f.kids) else None
        shapes.append((f.form, f.rings, t))
    out = {"kind": "features", "geom": codec.encode_geom(w, shapes, origin),
           "table": codec.encode_table(w, [f.props for f in feats], **({"copies": COPIES, "nested": NESTED} if compact else {}))}
    keys = list(dict.fromkeys(k for f in feats for k in f.kids))
    if keys:
        out["kids"] = {k: {"count": w.arr(np.array([len(f.kids.get(k, ())) for f in feats], np.int64)),
                           "set": encode(w, [c for f in feats for c in f.kids.get(k, ())], origin, tri)} for k in keys}
    return out


def decode(r, s, origin, q):
    recs = codec.decode_table(r, s["table"])
    for rec, (form, rings, tri) in zip(recs, codec.decode_geom(r, s["geom"], origin, q)):
        if form == FORM_AREA:
            rec.update(form="area", footprint=rings[0], holes=rings[1:], triangles=tri)
        elif form == FORM_LINE:
            rec.update(form="line", points=rings[0])
        elif form == FORM_POINT:
            rec.update(form="point", x=float(rings[0][0, 0]), z=float(rings[0][0, 1]))
        else:
            rec["form"] = "none"
    for k, c in s.get("kids", {}).items():
        kids, i = decode(r, c["set"], origin, q), 0
        for rec, n in zip(recs, r.arr(c["count"]).tolist()):
            if n:
                rec[k] = kids[i:i + n]
            i += n
    return recs


def encode_points(w, recs, keys, origin, q):
    xy = quant([[p["x"], p["z"]] for p in recs], q)
    return {"kind": "points", "n": len(recs), "xy": w.coords(xy, origin),
            "cols": codec.encode_columns(w, recs, keys)}


def decode_points(r, s, origin, q):
    xy = r.coords(s["xy"], origin) / q
    cols = codec.decode_columns(r, s["cols"], s["n"])
    return [{"x": x, "z": z, **{k: v[i] for k, v in cols.items()}} for i, (x, z) in enumerate(xy.tolist())]
