"""OSM buildings and building parts."""
import re
import numpy as np
import shapely
from shapely.geometry import Polygon as SP
from shapely.strtree import STRtree

from .common import num, inum, r2, pt, polys, shape, names, yes, h01
from .frame import tile_id

LEVEL_H = {"residential": 3.0, "apartments": 3.1, "house": 3.3, "office": 4.0, "commercial": 4.0, "retail": 4.5,
           "hotel": 3.4, "church": 5.0, "temple": 5.0, "parking": 3.0, "industrial": 5.0, "warehouse": 6.0,
           "school": 3.8, "university": 4.0, "hospital": 4.0, "government": 4.2, "public": 4.2}


def level_height(tags):
    t = tags.get("building") or tags.get("building:part") or "yes"
    if t in ("yes",):
        t = "office" if "office" in tags else "retail" if "shop" in tags else "hotel" if tags.get("tourism") == "hotel" else t
    return LEVEL_H.get(t, 3.6)


def year_of(tags):
    m = re.search(r"(1[78]\d\d|20\d\d)", tags.get("start_date", ""))
    return int(m.group(1)) if m else None


def known_height(tags):
    """(height, source) or (None, None)."""
    h = num(tags.get("height"))
    lv = num(tags.get("building:levels"))
    if lv is not None and lv <= 0:
        lv = None
    if h is not None and h > 0:
        return h, "measured"
    if lv:
        roof_lv = num(tags.get("roof:levels"), 0) or 0
        roof_h = num(tags.get("roof:height"))
        lh = level_height(tags)
        extra = roof_h if roof_h is not None else roof_lv * lh * 0.7
        return lv * lh + extra, "osm-levels"
    return None, None


def min_height(tags, h):
    mh = num(tags.get("min_height"))
    if mh is None:
        ml = num(tags.get("building:min_level"))
        if ml is not None:
            lv = num(tags.get("building:levels"))
            lh = (h / lv) if (lv and h) else level_height(tags)
            mh = ml * lh
    return max(0.0, mh or 0.0)


def address(tags):
    hn, st, pc, house = (tags.get(k) for k in ("addr:housenumber", "addr:street", "addr:postcode", "addr:housename"))
    if not (hn or st or pc or house):
        return None
    text = " ".join(v for v in (hn, st) if v)
    if pc:
        text = f"{text}, Singapore {pc}" if text else f"Singapore {pc}"
    return {"houseNumber": hn, "street": st, "postcode": pc, "houseName": house, "text": text or house}


def roof(tags):
    s = tags.get("roof:shape")
    if not s:
        return None
    return {"shape": s, "height": num(tags.get("roof:height")), "levels": num(tags.get("roof:levels")),
            "orientation": tags.get("roof:orientation"), "direction": tags.get("roof:direction")}


def appearance(tags):
    keys = {"colour": "building:colour", "material": "building:material", "roofColour": "roof:colour", "roofMaterial": "roof:material"}
    return {k: tags[v] for k, v in keys.items() if v in tags}


SMALL = ("roof", "toilets", "service", "kiosk", "shed", "hut", "carport", "garage")


def cap_height(t):
    name = (t.get("name") or "").lower()
    b = t.get("building") or t.get("building:part")
    if b in SMALL:
        return 8.0 if b == "service" else 5.0
    if t.get("amenity") in ("fuel", "shelter", "toilets"):
        return 6.0
    if b == "train_station":
        return 6.0
    if b == "construction":
        return 6.0
    if b in ("church", "temple", "mosque", "chapel", "synagogue", "religious", "cathedral") or t.get("amenity") == "place_of_worship" \
            or re.search(r"church|temple|mosque|cathedral", name):
        return 18.0
    if t.get("amenity") in ("food_court", "marketplace", "school") or b == "school" or re.search(r"market|food centre|hawker", name):
        return 18.0
    if (year_of(t) or 3000) < 1950:
        return 20.0
    return 200.0


def prior_height(area, tags, landuse):
    t = tags.get("building") or tags.get("building:part")
    if t in SMALL:
        return 6.0 if t == "service" and area > 2000 else 4.0
    if area < 30:
        return 4.0
    if area < 250:
        return 10.0
    if landuse == "commercial" or t in ("office", "commercial", "hotel"):
        return 30.0 if area < 800 else 60.0
    if landuse == "residential" or t in ("residential", "apartments"):
        return 12.0 if area < 500 else 40.0
    return 12.0 if area < 800 else 20.0


def build_buildings(d, area):
    outlines, parts = {}, {}
    for a in d.areas:
        t = a.tags
        if t.get("location") in ("underground", "indoor") or yes(t.get("underground")) or (t.get("indoor") in ("room", "yes", "area") and "building" in t):
            continue
        ps = polys(a.geom, 1.0)
        if not ps:
            continue
        g = ps[0] if len(ps) == 1 else shapely.MultiPolygon(ps)
        rec = {"id": a.id, "tags": t, "geom": g}
        if yes(t.get("building:part")) and "building" not in t:
            parts[a.id] = rec
        elif yes(t.get("building")):
            outlines[a.id] = rec
    all_recs = {**outlines, **parts}

    parent, children = {}, {}

    def attach(pid, oid):
        if pid in parent or pid in children or pid == oid:
            return
        parent[pid] = oid
        children.setdefault(oid, []).append(pid)

    for rid, (t, members) in d.relations.items():
        if t.get("type") != "building":
            continue
        oid = next((f"{k}{r}" for k, r, role in members if role == "outline" and f"{k}{r}" in all_recs), None)
        mem = [f"{k}{r}" for k, r, role in members if role in ("part", "") and f"{k}{r}" in all_recs]
        if oid is None and not mem:
            continue
        if oid is None:
            mem = [m for m in mem if m not in parent]
            if not any(m in parts for m in mem):
                for m in mem:  # complex of standalone buildings: share the complex name
                    if "name" in t:
                        outlines[m]["tags"] = {**outlines[m]["tags"], "_site": t["name"]}
                        outlines[m]["tags"].setdefault("name", t["name"])
                        all_recs[m] = outlines[m]
                continue
            mem = [m for m in mem if m in parts or yes(outlines[m]["tags"].get("building:part"))]
            if not mem:
                continue
            g = shapely.union_all([all_recs[m]["geom"] for m in mem])
            oid = f"r{rid}"
            outlines[oid] = all_recs[oid] = {"id": oid, "tags": t, "geom": g, "group": True}
        elif oid in parts:
            outlines[oid] = parts.pop(oid)
        for k, v in t.items():
            if k != "type" and not (k == "height" and (num(v, 0) or 0) <= 0):
                outlines[oid]["tags"].setdefault(k, v)
        for m in mem:
            if not all_recs[oid].get("group") and m in outlines and outlines[oid]["geom"].intersection(outlines[m]["geom"]).area < 0.5 * outlines[m]["geom"].area:
                continue  # sibling of the outline building
            if m in outlines and not yes(outlines[m]["tags"].get("building:part")):
                continue  # standalone buildings grouped by a relation stay standalone
            attach(m, oid)
            if m in outlines and parent.get(m) == oid:
                parts[m] = outlines.pop(m)

    olist = [o for o in outlines.values() if not o.get("group")]
    # Nest building+building:part outlines into containing larger outlines.
    tree = STRtree([o["geom"] for o in olist])

    def find_parent(rec, bigger=False):
        best, score = None, 0.0
        for i in tree.query(rec["geom"]):
            o = olist[i]
            if o["id"] == rec["id"] or o["id"] in parent:
                continue
            if bigger and o["geom"].area <= rec["geom"].area:
                continue
            s = o["geom"].intersection(rec["geom"]).area / rec["geom"].area
            if s > 0.5 and s > score + 1e-6 or (s > 0.5 and abs(s - score) <= 1e-6 and o["geom"].area < best["geom"].area):
                best, score = o, s
        return best

    for o in sorted(olist, key=lambda o: o["geom"].area):
        if yes(o["tags"].get("building:part")) and o["id"] not in children:
            p = find_parent(o, bigger=True)
            if p:
                attach(o["id"], p["id"])
                parts[o["id"]] = outlines.pop(o["id"])
    for pid, rec in list(parts.items()):
        if pid in parent:
            continue
        p = find_parent(rec)
        if p:
            attach(pid, p["id"])
        else:
            outlines[pid] = parts.pop(pid)

    # context
    lu = [a for a in d.areas if "landuse" in a.tags and a.tags["landuse"] not in ("grass", "meadow", "forest", "flowerbed")]
    lu_tree = STRtree([a.geom for a in lu])
    addr_nodes = [(i, n) for i, n in d.nodes.items() if "addr:housenumber" in n[2]]
    addr_tree = STRtree([shapely.Point(n[0], n[1]) for _, n in addr_nodes]) if addr_nodes else None

    def landuse_of(g):
        c = g.representative_point()
        hits = [lu[i] for i in lu_tree.query(c, predicate="intersects")]
        return min(hits, key=lambda a: a.geom.area).tags if hits else {}

    # ---- heights for known outlines (including children)
    known = []
    for o in outlines.values():
        hs = [known_height(o["tags"])] if not children.get(o["id"]) else []
        hs += [known_height(parts[c]["tags"]) for c in children.get(o["id"], [])]
        hs = [h for h in hs if h[0]]
        o["top"] = max(hs) if hs else (None, None)
        o["lu"] = landuse_of(o["geom"])
        o["c"] = o["geom"].centroid
        if o["top"][0] and o["geom"].area > 30 and o["tags"].get("building") != "construction":
            known.append(o)
    kc = np.array([(o["c"].x, o["c"].y) for o in known]) if known else np.zeros((0, 2))
    kh = np.array([o["top"][0] for o in known])
    ka = np.array([o["geom"].area for o in known])

    def estimate(o):
        return min(estimate_raw(o), cap_height(o["tags"]))

    def estimate_raw(o):
        a, t, l = o["geom"].area, o["tags"], o["lu"].get("landuse")
        prior = prior_height(a, t, l)
        if t.get("building") in SMALL or a < 30 or not known:
            return prior
        dist = np.hypot(kc[:, 0] - o["c"].x, kc[:, 1] - o["c"].y)
        m = (dist < 150) & (ka > a / 4) & (ka < a * 4)
        if m.sum() < 3:
            return prior * (0.85 + 0.3 * h01(o["id"]))
        w = 1.0 / (dist[m] + 20)
        order = np.argsort(kh[m])
        cw = np.cumsum(w[order])
        return float(kh[m][order][np.searchsorted(cw, cw[-1] / 2)])

    def make_part(pid, tags, g, fallback, synth=False):
        h, src = known_height(tags)
        if h is None:
            h, src = fallback
        mh = min_height(tags, h)
        kind = tags.get("building") or tags.get("building:part")
        if kind == "roof" and mh == 0 and h >= 3:
            mh = max(2.5, h - 1.0)
        if mh >= h:
            h = mh + (4.0 if src == "estimated" else 0.5)
        out = []
        ps = sorted(polys(g, 1.0), key=lambda p: -p.area)
        for i, p in enumerate(ps):
            out.append({"id": pid if i == 0 else f"{pid}.{i}", **shape(p), "minHeight": r2(mh), "height": r2(h),
                        "heightSource": src, "levels": num(tags.get("building:levels")),
                        "minLevel": num(tags.get("building:min_level")), "name": None if synth else tags.get("name"),
                        "roof": roof(tags), "appearance": appearance(tags), "synthetic": synth})
        return out

    result = []
    for o in outlines.values():
        rp = o["geom"].representative_point()
        if not area.contains(rp.x, rp.y):
            continue
        t = o["tags"]
        kids = [parts[c] for c in children.get(o["id"], [])]
        h, src = known_height(t)
        est = None
        if h is None:
            est = estimate(o)
        plist = []
        if kids:
            kh_known = [known_height(k["tags"]) for k in kids if known_height(k["tags"])[0]]
            fb = (h, src) if h else ((min(kh_known)[0], "estimated") if kh_known and min(kh_known)[0] < 40 else (est, "estimated"))
            grounded = [k for k in kids if min_height(k["tags"], 30) < 1.0]
            if not o.get("group"):
                cover = shapely.union_all([k["geom"] for k in grounded]) if grounded else shapely.Polygon()
                cover_all = shapely.union_all([k["geom"] for k in kids])
                frac = cover_all.intersection(o["geom"]).area / o["geom"].area
                if frac < 0.7:
                    rest = polys(o["geom"].difference(cover.buffer(0.3)).buffer(0), 20.0)
                    rest = [p for p in rest if not p.buffer(-1.0).is_empty]
                    if rest:
                        # podium around a tower child: the child's or outline's tall height doesn't apply to it
                        top_k = max((x[0] for x in kh_known), default=0)
                        flat = {k: v for k, v in t.items() if k not in ("height", "building:levels", "roof:shape")}
                        if h and not (h > 40 and top_k and h >= top_k * 0.8):
                            plist += make_part(f"{o['id']}.base", t, shapely.MultiPolygon(rest), (h, src), synth=True)
                        else:
                            guess = min(est or 15.0, 20.0, top_k) if top_k > 30 else min(fb[0], est or fb[0])
                            plist += make_part(f"{o['id']}.base", flat, shapely.MultiPolygon(rest), (guess, "estimated"), synth=True)
            for k in kids:
                plist += make_part(k["id"], k["tags"], k["geom"], fb)
        else:
            plist = make_part(o["id"], t, o["geom"], (h, src) if h else (est, "estimated"), synth=True)
        if not plist:
            continue
        top = max(plist, key=lambda p: p["height"])
        levels = num(t.get("building:levels"))
        klv = [p["levels"] for p in plist if p["levels"]]
        if klv:
            levels = max(klv + ([levels] if levels else []))
        addr = address(t)
        if addr is None and addr_tree is not None:
            hits = addr_tree.query(o["geom"], predicate="intersects")
            if len(hits):
                addr = address(addr_nodes[min(hits)][1][2])
        btype = t.get("building") or t.get("building:part") or "yes"
        use = next((f"{k}:{t[k]}" for k in ("amenity", "tourism", "shop", "office", "leisure", "residential", "house", "historic") if k in t), None)
        pieces = sorted(polys(o["geom"], 1.0), key=lambda p: -p.area)
        owner = {q["id"]: min(range(len(pieces)), key=lambda j: pieces[j].distance(SP(q["footprint"]).representative_point())) for q in plist} if len(pieces) > 1 else {}
        for i, p in enumerate(pieces):
            mine = plist if not hasattr(o["geom"], "geoms") else [q for q in plist if owner[q["id"]] == i]
            if not mine:
                mine = make_part(f"{o['id']}.{i}", t, p, (top["height"], top["heightSource"]), synth=True)
            ptop = max(mine, key=lambda q: q["height"]) if mine else top
            c = p.centroid
            result.append({
                "id": o["id"] if i == 0 else f"{o['id']}.{i}", **shape(p),
                "centroid": pt((c.x, c.y)), "tile": tile_id(c.x, c.y), "areaM2": r2(p.area),
                "height": ptop["height"], "minHeight": min((q["minHeight"] for q in mine), default=0.0),
                "heightSource": ptop["heightSource"], "heightEstimated": ptop["heightSource"] == "estimated",
                "levels": levels, "name": t.get("name") or t.get("addr:housename"), "names": names(t),
                "type": btype, "use": use, "landuse": o["lu"].get("landuse"), "site": t.get("_site") or o["lu"].get("name"),
                "underConstruction": btype == "construction",
                "address": addr, "year": year_of(t), "layer": inum(t.get("layer")),
                "appearance": appearance(t), "wikidata": t.get("wikidata"),
                "parts": mine,
            })
    result.sort(key=lambda b: b["id"])
    return result
