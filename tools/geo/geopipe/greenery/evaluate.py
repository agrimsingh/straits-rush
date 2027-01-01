"""Metrics for a built greenery layer set, including a held-back test against OSM-mapped trees.
python -m geopipe.greenery.evaluate --base DIR --out DIR --cache DIR --pbf FILE --json metrics.json"""
import argparse, os
from collections import Counter

import numpy as np
import shapely
from scipy.spatial import cKDTree

from ..common import read_json, write_json
from ..frame import to_xz
from ..osm import load_osm
from . import sources, verges, trees as T, canopy as C
from .__main__ import coverage
from .areas import Green
from .grid import Grid, blocks
from .render import load_canopy
from .site import Site, rank
from .species import Picker
from .streets import find as find_streets

# Heights published by NParks for Connaught Drive heritage trees; used only for checking.
HT_REF = dict(zip("248 249 250 251 253 254 255 256 257 258 259 261 263 264 265 266 267 269".split(),
                  [12.6, 15.8, 10, 10.4, 13, 14.2, 14.2, 13.2, 13.8, 13.2, 14, 12.2, 12.8, 13, 13, 11.8, 13, 10.4]))


# (west, south, east, north) boxes for reporting
DISTRICTS = {"CBD Raffles Place-Shenton Way": (103.846, 1.276, 103.853, 1.285), "Chinatown": (103.842, 1.280, 103.847, 1.285),
             "Bugis-Rochor": (103.853, 1.298, 103.860, 1.301), "Fort Canning": (103.844, 1.292, 103.848, 1.297),
             "Marina South": (103.856, 1.272, 103.862, 1.277), "Container port": (103.838, 1.266, 103.850, 1.271)}


def main():
    ap = argparse.ArgumentParser()
    for k in ("base", "out", "cache", "pbf", "json"):
        ap.add_argument(f"--{k}", required=True)
    ap.add_argument("--streets")
    a = ap.parse_args()
    cov = coverage(None, a.base)
    g = Grid.over(cov, 1)
    site = Site(a.base, cov, load_osm(a.pbf, cov, 100), find_streets(a.streets, a.base))
    chm, _ = sources.chm(a.cache, g)
    can = C.Canopy(site, chm, sources.ncs(a.cache, g.coarse(2)), sources.eth(a.cache, g.coarse(8)), sources.ndvi(a.cache, g.coarse(8)))
    dgs = {k: sources.load_dgs(k, a.cache, cov) for k in sources.DGS}
    green = Green(site, can, dgs)
    V = verges.sample_verges(site, rank)
    V["keep"] = verges.median_owner(V)
    ctx, obs, pick = T.Context(site, can, green, V), T.Obs(can), Picker(cov)

    out = read_json(os.path.join(a.out, "trees.json"))["items"]
    G = read_json(os.path.join(a.out, "green.json"))
    gen = [t for t in out if t["estimated"]]
    P = np.array([(t["x"], t["z"]) for t in gen])
    pts = shapely.points(P)
    M = {"trees": len(out), "violations": {k: int(site.idx[k].hit(pts).sum()) for k in ("building", "road", "water", "kerb")}}
    M["violations"]["offLand"] = int((~site.idx["land"].hit(pts)).sum())
    ids0 = {t["id"] for t in site.trees0}
    M["v0TreesKept"] = f"{len(ids0 & {t['id'] for t in out})}/{len(ids0)}"
    M["v0GreenKept"] = f"{len({i['id'] for i in site.green0} & {i['id'] for i in G['items']})}/{len(site.green0)}"
    M["uniqueIds"] = len({t["id"] for t in out}) == len(out)

    # holdback: generate with no surveyed trees at all
    sp_ = T.Spacer()
    st, _ = T.street_trees(site, can, ctx, obs, pick, V, sp_, 1.0, [])
    sim = st + T.ground_trees(site, can, ctx, obs, pick, sp_, 1.0, 10 ** 9)
    S = np.array([(t["x"], t["z"]) for t in sim])
    kd = cKDTree(S)
    H = np.array([(t["x"], t["z"]) for t in site.trees0] + [(p.x, p.y) for _, p in dgs["heritage"] if cov.contains(p.x, p.y)])
    d, j = kd.query(H)
    cr = np.array([t["crown"] for t in sim])
    rng = np.random.default_rng(0)
    rr, cc = np.nonzero(site.free[::7, ::7])
    pickr = rng.choice(len(rr), 20000, replace=False)
    Rp = np.column_stack(g.xz(rr[pickr] * 7, cc[pickr] * 7))
    dr, jr = kd.query(Rp)
    M["holdback"] = {"samples": len(H),
                     "recallWithin8m": round(float((d <= 8).mean()), 3), "recallWithin12m": round(float((d <= 12).mean()), 3),
                     "randomPointWithin8m": round(float((dr <= 8).mean()), 3), "randomPointWithin12m": round(float((dr <= 12).mean()), 3),
                     "medianDistM": round(float(np.median(d)), 1),
                     "underSimulatedCrown": round(float((d <= cr[j] / 2 + 2).mean()), 3),
                     "randomUnderSimulatedCrown": round(float((dr <= cr[jr] / 2 + 2).mean()), 3)}
    grp = np.array([t["source"] for t in site.trees0] + ["nparks-heritage"] * (len(H) - len(site.trees0)))
    M["holdback"]["recallWithin10mBySource"] = {k: round(float((d[grp == k] <= 10).mean()), 3) for k in sorted(set(grp.tolist()))}
    M["holdback"]["samplesOnCarriageway"] = int(site.idx["road"].hit(shapely.points(H)).sum())
    street_ctx = [i for i, (x, z) in enumerate(H) if ctx.of(x, z) in ("street", "median")]
    if street_ctx and st:
        ks = cKDTree([(t["x"], t["z"]) for t in st])
        ds, _ = ks.query(H[street_ctx])
        M["holdback"]["roadsideSamples"] = len(street_ctx)
        M["holdback"]["roadsideRecallWithin10m"] = round(float((ds <= 10).mean()), 3)

    ref = [(t["height"], HT_REF[t["heritageRef"].split("-")[1]]) for t in out
           if (t.get("heritageRef") or "").startswith("HT 2015-") and t["heritageRef"].split("-")[1] in HT_REF]
    if ref:
        e = np.array(ref)
        M["heritageHeights"] = {"n": len(e), "maeM": round(float(np.abs(e[:, 0] - e[:, 1]).mean()), 2), "biasM": round(float((e[:, 0] - e[:, 1]).mean()), 2)}

    # verge geometry
    rd = [t for t in gen if "road" in t]
    ei = {e["id"]: i for i, e in enumerate(site.roads)}
    ii = np.array([ei[t["road"]] for t in rd])
    Q = np.array([(t["x"], t["z"]) for t in rd])
    off = shapely.distance(site.road_lines[ii], shapely.points(Q)) - site.road_half[ii]
    nn = cKDTree(Q).query(Q, 2)[0][:, 1]
    side = np.array([t["context"] != "median" for t in rd])
    q = lambda v: [round(float(x), 1) for x in np.percentile(v, [10, 50, 90])]
    M["verge"] = {"kerbOffsetM_p10_50_90": q(off[side]), "spacingM_p10_50_90": q(nn)}

    m, B = load_canopy(a.out)
    cvr = B["cover"]
    g4 = g.coarse(4)
    land4 = blocks(site.m_land, 4).mean((1, 3)) > 0.5
    M["coverByDistrict"] = {}
    for name, (lo0, la0, lo1, la1) in DISTRICTS.items():
        (xa, za), (xb, zb) = to_xz(lo0, la1), to_xz(lo1, la0)
        if cov.contains(xa, za) and cov.contains(xb, zb):
            (r0, c0), (r1, c1) = g4.rc(xa, za), g4.rc(xb, zb)
            M["coverByDistrict"][name] = round(float(cvr[r0:r1, c0:c1][land4[r0:r1, c0:c1]].mean()), 3)
    M["coverParks"] = {i["name"]: i["canopyCover"] for i in sorted(G["items"], key=lambda i: -i["areaM2"])[:25] if i["name"]}
    M["canopy"] = read_json(os.path.join(a.out, "canopy.json"))["stats"]
    M["kind"] = dict(Counter(t["kind"] for t in out).most_common())
    M["context"] = dict(Counter(t["context"] for t in out).most_common())
    M["source"] = dict(Counter(t["source"] for t in out).most_common())
    M["topSpecies"] = dict(Counter(t["species"] for t in gen).most_common(12))
    M["byContextKind"] = {c: dict(Counter(t["kind"] for t in out if t["context"] == c).most_common()) for c in T.CONTEXTS}
    M["medianHeight"] = float(np.median([t["height"] for t in out]))
    M["meanHeight"] = round(float(np.mean([t["height"] for t in out])), 1)
    M["green"] = {"count": len(G["items"]), "source": dict(Counter(i["source"] for i in G["items"])), "access": dict(Counter(i["access"] for i in G["items"])),
                  "zones": len(G["zones"]), "routes": len(G["routes"])}
    Pl = read_json(os.path.join(a.out, "planting.json"))["items"]
    M["planting"] = {"count": len(Pl), "kind": dict(Counter(i["kind"] for i in Pl)), "stripKm": round(sum(i.get("length", 0) for i in Pl) / 1000, 1)}
    write_json(a.json, M)
    print(M)


if __name__ == "__main__":
    main()
