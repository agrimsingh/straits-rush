"""Fuse height evidence and fit heights to parts."""
import collections, math, re

import numpy as np

from ..common import num, r2, unshape
from . import typology as ty
from .context import CURATED, parse_year

# (metres per storey, fixed extra for ground floor / roof / plant)
STOREY = {"shophouse": (3.7, 1.6), "colonial": (4.6, 2.0), "hdb": (2.9, 3.0), "condo": (3.1, 3.0), "hotel": (3.3, 3.5),
          "office": (4.0, 3.0), "retail": (4.5, 1.5), "civic": (4.0, 2.0), "glass-tower": (4.1, 6.0), "brutalist": (3.5, 3.0),
          "worship": (5.5, 4.0), "hawker": (5.0, 2.0), "industrial": (5.0, 1.0), "landed": (3.3, 1.8), "canopy": (3.8, 0.5),
          "station": (5.0, 1.0), "utility": (3.0, 1.0), "construction": (3.4, 2.0), "modern-midrise": (3.7, 2.0)}


def use_class(r):
    p = ty.pre(r)
    if p and p[0] == "mall":
        return "retail"
    if p and p[0] != "brutalist" and not (p[0] == "colonial" and (r.b["levels"] or 0) > 8):
        return p[0]
    if ty.is_hotel(r):
        return "hotel"
    if ty.is_res(r):
        return "condo"
    t = r.tags.get("construction") if r.b["type"] == "construction" else r.b["type"]
    if t in ("residential", "apartments"):
        return "condo"
    if t == "hotel":
        return "hotel"
    if (t == "retail" or r.tags.get("shop") == "mall") and (r.b["levels"] or 0) < 12:
        return "retail"
    if t in ("office", "commercial") or "office" in r.tags or (r.gpr or 0) >= 4.2:
        return "office"
    if t in ("government", "public", "civic", "hospital", "university", "school") or "INSTITUTION" in (r.zone or "") or r.zone == "HEALTH & MEDICAL CARE":
        return "civic"
    return "modern-midrise"


class Storeys:
    """Typical height for a storey count and use class."""

    def height(self, n, uc):
        per, extra = STOREY[uc]
        if uc in ("worship", "hawker", "colonial", "station", "retail") and n > 4:
            per, extra = 3.8, 3.0 if uc != "worship" else 6.0
        elif uc == "worship":
            per, extra = 4.5, 4.0
        return n * per + extra

    def count(self, h, uc):
        per = STOREY[uc][0]
        n0 = max(1, int(h / (per * 1.8)))
        return min(range(n0, int(h / 2.5) + 2), key=lambda n: abs(self.height(n, uc) - h))


def set_h(r, h, src, ref, conf, storeys=None):
    r.h, r.src, r.ref, r.conf = float(h), src, ref, conf
    if storeys:
        r.storeys = max(1, int(round(storeys)))


def levels(r):
    lv = r.b["levels"]
    return lv if lv and lv >= 1 else None


def cluster_counts(recs, radius=300):
    idx = collections.defaultdict(list)
    for r in recs:
        if r.b["heightSource"] == "measured":
            idx[r.b["height"]].append(r)
    out = {}
    for h, rs in idx.items():
        P = np.array([r.b["centroid"] for r in rs])
        for r in rs:
            out[r.id] = int((np.hypot(*(P - r.b["centroid"]).T) < radius).sum()) - 1
    return out


def structure(r):
    """Non-building structures modelled as buildings; their OSM massing is kept."""
    t = r.tags
    return t.get("man_made") in ("tower", "bridge") or t.get("building:material") == "grass" or r.b["type"] == "bridge" \
        or t.get("historic") in ("memorial", "monument") or t.get("tourism") == "artwork" or "flyer" in r.name.lower() or \
        (re.search(r"sky ?bridge|sky ?park|linkway|lighthouse|clock tower|memorial|cenotaph", r.name, re.I) is not None and r.b["height"] > 2)


def ndsm_ok(r):
    return not math.isnan(r.ndsm95) and r.area > 250


def drop_remnants(r):
    """Floating slivers left over from a tower that was never modelled (or was demolished)."""
    if not r.multi or r.hdb_near or r.cur or r.pub or structure(r):
        return
    thin = [p for p in r.b["parts"] if p["minHeight"] > 40 and unshape(p).area < 40]
    if not thin or max(p["height"] for p in thin) < r.b["height"]:
        return
    rest = [p for p in r.b["parts"] if p not in thin]
    hi = max((p["height"] for p in rest), default=0)
    if not rest or min(p["minHeight"] for p in thin) - hi < 15:
        return
    lo = max((p for p in rest), key=lambda p: p["height"])
    row = (r.hdb or {}).get("row")
    if row and lo["heightSource"] == "estimated" and int(row["max_floor_lvl"]) >= 10 and r.area < 1500:
        # the tower body is missing: raise its base instead
        floor = r.b["height"]
        rest.remove(lo)
        lo.update(height=floor, heightSource="osm-levels")
        thin = thin + rest
    else:
        floor = hi
    for p in thin:
        p["minHeight"], p["height"] = 0.0, floor
        p["roof"] = None
        p["levels"] = p["minLevel"] = None
    r.v0 = r.b["height"]
    r.b["height"], r.remnant = floor, True
    if floor == hi:
        r.b["levels"] = max((p["levels"] or 0 for p in rest), default=0) or None
        r.b["heightSource"] = lo["heightSource"]


def resolve(recs, S):
    clusters = cluster_counts(recs)
    for r in recs:
        drop_remnants(r)
        decide(r, S, clusters.get(r.id, 0))
        if r.remnant and r.ref:
            r.ref += "; unsupported sliver parts folded into the body"
        if r.src == "measured" and r.multi and not r.pub and not r.keep_parts and not r.cur:
            fix_squashed_part(r, S)
    refine(recs)


def step_estates(recs):
    """One height stamped on a whole estate whose blocks step through many storey counts: step the height too."""
    groups = collections.defaultdict(list)
    for r in recs:
        if r.site_id and r.b["heightSource"] == "measured" and levels(r) and not r.multi and not r.cur:
            groups[(r.site_id, r.b["height"])].append(r)
    for (_, top), rs in groups.items():
        lv = [r.b["levels"] for r in rs]
        if len(rs) < 8 or len(set(lv)) < 4 or max(lv) < 2 * min(lv) or top < 25:
            continue
        per = top / max(lv)
        for r in rs:
            yield r, max(r.b["levels"] * per, r.b["levels"] * 3.0 + 2), top


def refine(recs):
    """Corrections that compare a height with its outline tag or its estate."""
    for r, h, top in step_estates(recs):
        if top - h > 3:
            set_h(r, h, "osm-levels", f"{r.b['levels']:g} storeys; estate-wide OSM height stepped by storey count [v0 {top:g}]", 0.6, r.b["levels"])
    for r in recs:
        h0, lv, tag = r.b["height"], levels(r), num(r.tags.get("height"))
        if r.src == "measured" and r.ref == "OSM height" and r.multi and lv and tag and tag > h0 + 15 and h0 / lv < 3.0 and 3.3 <= tag / lv <= 5.5:
            set_h(r, tag, "measured", f"OSM outline height={tag:g} fits {lv:g} storeys better than its parts [v0 {h0:g}]", 0.7, lv)

def fix_squashed_part(r, S):
    """A tower part whose height tag describes only its own storeys leaves the whole building too low."""
    lv = levels(r)
    if not lv or lv < 8 or r.h / lv >= 2.2 or not r.ndsm95 > 1.6 * r.h:
        return
    for p in r.b["parts"]:
        if p["levels"] == lv and p["minLevel"] and ".base" not in p["id"]:
            base = next((q["height"] for q in r.b["parts"] if q["levels"] == p["minLevel"] and q["minHeight"] == 0), None)
            if base:
                p["minHeight"], p["height"], p["heightSource"] = r2(base), r2(S.height(lv, r.uc)), "osm-levels"
                set_h(r, p["height"], "osm-levels", f"tower part of {lv:g} storeys; OSM height tag squashed it [v0 {r.b['height']:g}]", 0.6, lv)
                return


def decide(r, S, ncl):
    b, c, uc = r.b, r.cur, r.uc
    h0, src0, lv = b["height"], b["heightSource"], levels(r)
    row = (r.hdb or {}).get("row")
    r.storeys = int(round(lv)) if lv else None
    tag = num(r.tags.get("height"))
    why0 = "osm height=0 placeholder ignored; " if tag is not None and tag <= 0 else ""
    approx = f" [v0 {h0:g}]" if not r.id.startswith("ov-") else ""

    if c.get("height"):
        if c.get("estimated"):
            set_h(r, c["height"], "estimated", c["ref"] + approx, 0.6, c.get("storeys"))
        else:
            set_h(r, c["height"], "published", c["ref"] + approx, 0.9 if "wing of" not in c["ref"] else 0.6, c.get("storeys"))
        return
    if r.pub:
        t = r.pub[0]
        # MBS towers stop under the SkyPark deck, which carries the published top
        if re.match(r"marina bay sands tower", r.name, re.I) and src0 == "measured" and abs(h0 - t["height"]) < 20:
            set_h(r, h0, "measured", f"OSM tower below SkyPark; list gives {t['height']:g} m incl. deck", 0.85, t.get("floors"))
            return
        est = "estimated" in (t.get("note") or "").lower()
        if src0 == "measured" and abs(h0 - t["height"]) <= 2:
            set_h(r, h0, "measured", f"OSM height agrees with wikipedia #{t['name']} ({t['height']:g} m)", 0.95, t.get("floors"))
            return
        set_h(r, t["height"], "estimated" if est else "published",
              f"wikipedia:List_of_tallest_buildings_in_Singapore#{t['name']}" + approx, 0.75 if est else 0.95, t.get("floors"))
        return
    if (structure(r) or c.get("keep")) and src0 != "estimated":
        r.keep_parts = structure(r)
        set_h(r, h0, src0, "OSM structure massing kept" if r.keep_parts else "OSM massing kept (curated)", 0.6)
        return

    if row and row.get("max_floor_lvl"):
        n = int(row["max_floor_lvl"])
        if n > 0:
            huc = "hdb" if uc == "hdb" else uc if uc in ("hawker", "utility", "canopy") else "brutalist" if uc == "brutalist" else "hdb"
            expect = S.height(n, huc)
            ref = f"hdb:{r.hdb['block']} {r.hdb['street']} max_floor_lvl={n}"
            if src0 != "estimated" and h0 > expect * 1.6 and (r.multi or not lv) and n < 10:
                set_h(r, h0, src0, f"OSM tower above HDB podium ({ref})", 0.65)
                return
            if src0 != "estimated" and 0.88 <= h0 / expect <= 1.15:
                set_h(r, h0, "hdb", ref + " (OSM height agrees)", 0.9, n)
            else:
                set_h(r, expect, "hdb", ref + (approx if abs(h0 - expect) > 3 else ""), 0.85, n)
            return

    w = r.wd or {}
    linked = w.get("id") is not None and w.get("id") == b.get("wikidata")
    wf = w.get("floors")
    if w.get("h") and src0 == "measured" and abs(w["h"] - h0) <= 3:
        set_h(r, h0, "measured", f"OSM height agrees with wikidata:{w['id']}", 0.9, lv or wf)
        r.storeys = int(lv or wf) if (lv or wf) and 2.5 < h0 / (lv or wf) < 8 else None
        return
    if w.get("h") and linked and abs(w["h"] - h0) < max(15, 0.3 * h0) or (w.get("h") and src0 == "estimated" and r.inner < 0.1 and (wf or not linked) and r.area > 300):
        set_h(r, w["h"], "published", f"wikidata:{w['id']} P2048" + approx, 0.85, wf)
        return

    single = not r.multi and b["minHeight"] == 0

    if src0 == "measured":
        bulk = ncl >= 6 and h0 <= 45 and float(h0).is_integer()
        exp = S.height(lv, uc) if lv else None
        if wf and linked and not lv and single and h0 < 2.2 * wf and r.area > 250:
            set_h(r, S.height(wf, uc), "published", f"wikidata:{w['id']} {wf:g} storeys; OSM height inconsistent" + approx, 0.7, wf)
            return
        if h0 < 2.5 and single:
            if lv:
                set_h(r, exp, "osm-levels", f"{lv:g} storeys; OSM height={h0:g} placeholder ignored", 0.65)
            else:
                r.ref = f"OSM height={h0:g} placeholder ignored; "
            return
        if exp and single:
            hall = uc in ("worship", "hawker", "industrial", "canopy", "station", "utility") or (lv <= 2 and r.area > 1200) or r.area > 2500 or \
                r.tags.get("amenity") in ("theatre", "arts_centre") and r.area > 1500
            per = h0 / lv
            too_high = (per > 10 and h0 - exp > 20) if hall else (h0 > 6.5 * lv + 7 or (bulk and h0 > 6 * lv + 6)) and h0 - exp >= 10
            near_h = ndsm_ok(r) and abs(r.ndsm95 - h0) < abs(r.ndsm95 - exp)
            if too_high and uc in ("colonial", "worship") and b["type"] != "yes" and h0 < 40 and not bulk:
                too_high = False
            if too_high and not near_h:
                fixed = max(exp, min(r.ndsm95, 1.3 * exp)) if ndsm_ok(r) else exp
                if lv == 1 and uc in ("shophouse", "colonial", "landed"):
                    set_h(r, S.height(2, uc), "estimated", f"OSM levels=1 and height both doubtful for {uc}" + approx, 0.45, 2)
                else:
                    set_h(r, fixed, "osm-levels" if fixed <= exp else "estimated",
                          f"{lv:g} storeys x {uc} storey height; OSM height implausible" + approx, 0.6)
                return
            if per < 2.3 and exp - h0 >= 5:
                if near_h or (uc == "shophouse" and lv >= 5) or abs(h0 - lv) < 0.01:
                    r.storeys = None
                    set_h(r, h0, "measured", f"OSM height; levels={lv:g} inconsistent, ignored", 0.55)
                else:
                    set_h(r, exp, "osm-levels", f"{lv:g} storeys x {uc} storey height; OSM height too low" + approx, 0.6)
                return
            if lv == 1 and uc == "shophouse" and h0 >= 8:
                r.storeys = None
        elif not exp and single and bulk and ndsm_ok(r) and 30 <= h0 <= 80 and h0 > 2.6 * max(r.ndsm95, 8):
            r.ref = f"bulk OSM height={h0:g} contradicted by nDSM {r.ndsm95:.0f} m; "
            return
        elif not exp and single and uc == "shophouse" and h0 > 26 and r.cons_frac > 0.8:
            r.ref = f"OSM height={h0:g} implausible for a shophouse; "
            return
        if wf and not lv and 2.6 <= h0 / wf <= 7:
            r.storeys = int(wf)
        if r.multi and lv and h0 / lv > 8:
            r.storeys = int(wf) if wf and h0 / wf <= 8 else None
        set_h(r, h0, "measured", f"OSM height (shared by {ncl} neighbours)" if bulk else "OSM height", 0.55 if bulk else 0.8 if lv else 0.7)
        return

    if src0 == "osm-levels" and lv:
        if uc == "shophouse" and lv >= 8 and r.cons_frac > 0.85 and r.width < 10:
            r.storeys, r.ref = None, f"OSM levels={lv:g} implausible for a shophouse; "
            return
        if uc == "shophouse" and lv == 1 and single and r.area > 80 and r.cons_frac > 0.7:
            set_h(r, S.height(2, uc), "estimated", "OSM levels=1 raised to 2 for a shophouse", 0.5, 2)
            return
        if uc == "worship" and lv <= 2 and single and r.area > 300:
            # v0 gave single-hall temples a residential storey
            h = max(h0, min(S.height(lv, uc), r.ndsm95 if ndsm_ok(r) else 99))
            if h - h0 >= 3:
                set_h(r, h, "osm-levels", f"{lv:g}-storey worship hall" + approx, 0.55)
                return
        set_h(r, h0, "osm-levels", f"{why0}OSM {lv:g} storeys", 0.7)
        return

    if wf and (linked or published_close(r, w)) and r.inner < 0.1 and r.area > 150 and not r.multi:
        h = S.height(wf, uc)
        if h > 80 and not (r.ndsm95 > 25) or (r.ndsm95 < 0.4 * h and h > 30):
            r.ref = f"wikidata:{w['id']} {wf:g} storeys doubtful; "
            r.storeys = None
            return
        set_h(r, S.height(wf, uc), "published", f"wikidata:{w['id']} {wf:g} storeys", 0.75, wf)
        return
    if r.ov:
        o = r.ov
        ds = next(s["dataset"] for s in o["sources"] if s["dataset"] != "OpenStreetMap")
        if o.get("height"):
            set_h(r, o["height"], "overture", f"overture:{ds} height", 0.6, o.get("num_floors"))
        else:
            set_h(r, S.height(o["num_floors"], uc), "overture", f"overture:{ds} {o['num_floors']} storeys", 0.6, o["num_floors"])
        return
    r.ref = why0
    if lv and b["height"] / lv > 8:
        r.storeys = None


def published_close(r, w):
    a, n = (w.get("label") or "").lower(), r.name.lower()
    return bool(n) and (n in a or a in n) and len(n) > 6


# ---------- construction

def construction(r, S, now):
    """Decide whether a building is an active site and how far it has risen."""
    b, c = r.b, r.cur
    site = CURATED["sites"].get(r.site_id or "", {})
    if c.get("done") or site.get("done") or r.pub:
        return None
    if r.cons_name is not None or r.monument or (r.hdb and r.hdb["row"]):
        return None
    exp = c.get("expect") or site.get("expect") or (r.uc_pub or {}).get("year") or parse_year(r.site.get("opening_date")) or parse_year(r.tags.get("opening_date"))
    if not exp and r.osm_year and r.osm_year > now:
        exp = r.osm_year
    tagged = b["type"] == "construction"
    in_site = b.get("landuse") == "construction" and b["type"] not in ("train_station", "transportation")
    on_site = in_site and (site or r.uc_pub or exp or "proposed" in r.site)
    if not (tagged or on_site or c.get("expect") or (r.hdb_uc and not r.hdb)):
        return None
    known = r.h is not None or c.get("plannedStoreys")
    planned = r.h
    if c.get("plannedHeight") and (b["levels"] or 0) >= 20:
        planned = c["plannedHeight"]
    elif site.get("plannedHeight") and (b["levels"] or 0) >= 30:
        planned = site["plannedHeight"]
    elif r.uc_pub and r.uc_pub.get("height") and abs((b["levels"] or 0) - r.uc_pub["floors"]) <= 3:
        planned = r.uc_pub["height"]
    elif c.get("plannedStoreys"):
        planned = S.height(c["plannedStoreys"], r.uc)
    prog = c.get("progress", site.get("progress"))
    if prog is None:
        if not known:
            prog = 0.0
        elif exp:
            # public housing rises over a longer build than private projects
            span = 4.0 if r.hdb_uc else 2.8
            prog = float(np.clip(1 - (exp + 0.5 - now) / span, 0.05, 1.0))
        else:
            prog = 1.0 if (planned or 0) < 20 else 0.4  # unknown small jobs are usually renovations
    why = c.get("ref") or site.get("ref") or (f"wikipedia under-construction list: {r.uc_pub['name']}" if r.uc_pub else None) \
        or ("HDB building under construction" if r.hdb_uc else "OSM building=construction")
    return {"why": f"under construction ({why})", "planned": r2(planned) if known and planned else None, "progress": round(prog, 2),
            "expect": exp, "storeys": c.get("plannedStoreys") or r.storeys}


def apply_construction(r):
    k = r.construction
    if not k:
        return
    if k["planned"]:
        h = max(3.0, k["planned"] * k["progress"])
        ref = f"construction at ~{k['progress']:.0%} of planned {k['planned']:g} m"
    else:
        h, ref = 3.0, "construction site with no structure above hoarding height"
    set_h(r, h, "estimated", ref, 0.4 if k["planned"] else 0.3)
    r.storeys = k["storeys"]


# ---------- parts

def remap(parts, old, new, src):
    """Move the tallest part to `new`, keeping every part boundary consistent."""
    if abs(old - new) < 0.05:
        return
    low = [p["height"] for p in parts if p["height"] <= 0.35 * old and p["heightSource"] != "estimated"]
    uniform = new < old or len(parts) == 1
    a = min(max(low, default=0.0), 30.0) if not uniform else 0.0
    if a >= 0.6 * min(old, new):
        a = 0.0
    f = lambda v: v if v <= a else a + (v - a) * (new - a) / (old - a)
    for p in parts:
        nh, nm = f(p["height"]), f(p["minHeight"])
        if abs(nh - p["height"]) > 0.02 or p["height"] >= old - 0.01:
            p["heightSource"] = src
            roof = p.get("roof")
            if roof and roof.get("height"):
                roof["height"] = r2(min(roof["height"] * (nh - nm) / max(0.1, p["height"] - p["minHeight"]), nh - nm))
        p["height"] = r2(new if p["height"] >= old - 0.01 else nh)
        p["minHeight"] = r2(min(nm, p["height"] - 0.3)) if nm > 0 else 0.0


def fit_parts(r):
    b = r.b
    parts = b["parts"]
    new, src = r2(r.h), r.src
    mode = r.cur.get("mode")
    if r.construction and not r.keep_parts and r.multi:
        # clip at the current build level; all part ids stay
        for p in parts:
            if p["height"] > new:
                p["height"] = r2(new)
                p["minHeight"] = r2(min(p["minHeight"], max(0.0, new - 1.0)))
            p["heightSource"] = src
        top = max(parts, key=lambda p: p["height"])
        if top["height"] < new - 0.05:
            remap(parts, top["height"], new, src)
    elif mode == "petals" and r.multi:
        fit_petals(r, new, src)
    elif not r.keep_parts:
        if len(parts) == 1:
            p = parts[0]
            if p["minHeight"] > 0 and (r.cur.get("typology") == "canopy" or b["type"] == "roof"):
                p["minHeight"] = r2(max(2.2, new - min(1.5, p["height"] - p["minHeight"])))
                p["height"] = r2(new)
            elif p["minHeight"] > 0 and r.construction:
                p["minHeight"], p["height"] = 0.0, r2(new)
        top = max(p["height"] for p in parts)
        remap(parts, top, new, src)
    if r.cur.get("roof"):
        p = max(parts, key=lambda p: p["height"])
        p["roof"] = {"shape": r.cur["roof"], "height": r2(p["height"] - p["minHeight"]), "levels": None, "orientation": None, "direction": None}
    for p in parts:
        if p["minHeight"] >= p["height"]:
            p["minHeight"] = r2(max(0.0, p["height"] - 0.5))
        roof = p.get("roof")
        if roof and roof.get("height") and roof["height"] > p["height"] - p["minHeight"] + 0.01:
            roof["height"] = None
        if len(parts) == 1 and (src in ("hdb", "published", "overture") or r.pub) and r.storeys and not r.construction:
            p["levels"] = float(r.storeys)


def fit_petals(r, new, src):
    """Open a compressed petal model into a bowl: low at the core, rising outward to `new` at the furthest tip."""
    parts = r.b["parts"]
    G = {p["id"]: unshape(p) for p in parts}
    core = max(parts, key=lambda p: G[p["id"]].area)
    c = G[core["id"]].centroid
    far = max(G[p["id"]].centroid.distance(c) for p in parts) or 1
    tops = max(p["height"] for p in parts)
    for p in parts:
        u = G[p["id"]].centroid.distance(c) / far
        top = 14 + (new - 14) * min(1.0, u ** 1.3 * (0.8 + 0.25 * p["height"] / tops))
        p["minHeight"] = 0.0 if p is core else r2(max(4.0, top * 0.75 * u ** 1.5))
        p["_t"] = top
    hi = max(p["_t"] for p in parts)
    for p in parts:
        p["height"] = r2(14 + (p.pop("_t") - 14) * (new - 14) / (hi - 14))
        p["minHeight"] = r2(min(p["minHeight"], p["height"] - 3))
        p["heightSource"] = src
