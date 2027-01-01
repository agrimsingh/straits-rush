"""Metrics and review images: python -m geopipe.terrain.review --base B --out O --debug D --cache C --review R"""
import argparse, json, os, pickle
from collections import defaultdict
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import LightSource, LinearSegmentedColormap
from scipy import ndimage

from ..common import read_json, r2
from ..frame import TILE, to_xz
from . import io, sources
from .base import Base, road_class
from .clean import fraction
from .datum import egm_to_shd, shift_grid
from .profiles import rank

HERE = os.path.dirname(__file__)
CMAP = LinearSegmentedColormap.from_list("land", ["#5d8a5a", "#8fae63", "#c9bd78", "#b9875a", "#8c6a5a", "#e8e0d8"])
CREDIT = "GEM-15: This dataset is produced by Google (CC BY 4.0), modified. (c) OpenStreetMap contributors"


def shade(h, s, wet=None, vmax=60, exag=4):
    rgb = LightSource(315, 40).shade(h.astype(float), CMAP, vmin=-4, vmax=vmax, vert_exag=exag, dx=s, dy=s, blend_mode="soft")[..., :3]
    if wet is not None:
        depth = np.clip((2 - h) / 8, 0, 1)[..., None]
        rgb = np.where(wet[..., None], np.array([0.36, 0.6, 0.78]) * (1 - depth) + np.array([0.16, 0.33, 0.55]) * depth, rgb)
    return rgb


def disk(r):
    o = np.arange(-r, r + 1, 8.0)
    X, Z = np.meshgrid(o, o)
    m = np.hypot(X, Z) <= r
    return X[m], Z[m]


def spot_value(fn, sp):
    x, z = to_xz(sp["lon"], sp["lat"])
    dx, dz = disk(80 if sp["type"] == "peak" else 40)
    v = fn(x + dx, z + dz)
    v = v[np.isfinite(v)]
    if not len(v):
        return None
    return float(v.max() if sp["type"] == "peak" else np.median(v))


def stats(e):
    e = np.array([v for v in e if v is not None], float)
    if not len(e):
        return None
    return {"n": len(e), "bias": r2(e.mean()), "mae": r2(np.abs(e).mean()), "rmse": r2(np.sqrt((e ** 2).mean())), "maxAbs": r2(np.abs(e).max())}


def grades(net, use_raw=False):
    y = net.ground if use_raw else net.y
    gr = np.abs(y[net.b] - y[net.a]) / net.L
    ok = net.L >= 4
    return gr, ok


def wperc(v, w, q):
    o = np.argsort(v); c = np.cumsum(w[o]) / w.sum()
    return [round(float(np.interp(p / 100, c, v[o])), 4) for p in q]


def main():
    ap = argparse.ArgumentParser()
    for k in ("base", "out", "debug", "cache", "review"):
        ap.add_argument("--" + k, required=True)
    ap.add_argument("--compare", default="gem15,gedtm30,deltadtm,cop30,fabdem")
    a = ap.parse_args()
    os.makedirs(a.review, exist_ok=True)
    D = pickle.load(open(a.debug, "rb"))
    meta, g, h = io.load(a.out)
    base = Base(a.base)
    cg, net, wet = D["cg"], D["net"], D["wet"]
    M = {"coverage": meta["coverage"], "samples": int(h.size), "min": meta["min"], "max": meta["max"]}

    # integrity
    X1, Z1 = g.bounds[2:]
    M["integrity"] = {
        "nanSamples": int((~np.isfinite(h)).sum()),
        "coversBoundsExactly": abs(X1 - base.coverage.max_x) < 1e-6 and abs(Z1 - base.coverage.max_z) < 1e-6
        and g.x0 == base.coverage.min_x and g.z0 == base.coverage.min_z,
        "fileBytes": os.path.getsize(os.path.join(a.out, "terrain.bin")),
    }
    n = int(TILE / g.spacing)
    tiles = {(i, j): h[j * n:j * n + n + 1, i * n:i * n + n + 1].copy() for j in range((g.height - 1) // n) for i in range((g.width - 1) // n)}
    seam = max([np.abs(t[:, -1] - tiles[i + 1, j][:, 0]).max() for (i, j), t in tiles.items() if (i + 1, j) in tiles]
               + [np.abs(t[-1] - tiles[i, j + 1][0]).max() for (i, j), t in tiles.items() if (i, j + 1) in tiles] + [0.0])
    M["integrity"].update(tiles=len(tiles), maxTileSeamGap=float(seam))
    dry2 = ~wet[:, 1:] & ~wet[:, :-1]
    M["integrity"]["landStepP999"] = r2(np.percentile(np.abs(np.diff(h, axis=1))[dry2], 99.9))
    M["land"] = {"min": r2(h[~wet].min()), "p50": r2(np.median(h[~wet])), "flatFraction": r2((h[~wet] == meta["groundY"]).mean())}
    shore = (~wet) & ndimage.binary_dilation(wet)
    M["land"]["shoreP10P50P90"] = [r2(v) for v in np.percentile(h[shore], [10, 50, 90])] if shore.any() else None
    for nm, (lat, lon) in {"gardensByTheBay": (1.2816, 103.8640), "marinaSouth": (1.2755, 103.8560), "marinaCentre": (1.2935, 103.8575)}.items():
        x, z = to_xz(lon, lat)
        if base.coverage.contains(x, z):
            M["land"][nm] = r2(g.sample(h, x, z))

    # spot heights
    spots = read_json(os.path.join(HERE, "spots.json"))["spots"]
    xs, zs = (np.array(v) for v in zip(*[to_xz(s["lon"], s["lat"]) for s in spots]))
    allbox = (min(s["lon"] for s in spots) - .005, min(s["lat"] for s in spots) - .005, max(s["lon"] for s in spots) + .005, max(s["lat"] for s in spots) + .005)
    comp = {}
    for sname in filter(None, a.compare.split(",")):
        try:
            comp[sname] = sources.load(sname, allbox, a.cache)
        except Exception as ex:
            print("skip", sname, ex)
    rows = []
    for s, x, z in zip(spots, xs, zs):
        off = float(egm_to_shd([s["lon"]], [s["lat"]])[0])
        row = {"name": s["name"], "type": s["type"], "x": round(x), "z": round(z), "ref": s["y"], "note": s["note"], "url": s["url"]}
        row["cleaned"] = spot_value(lambda X, Z: cg.sample(D["clean"], X, Z, mode="constant"), s) if cg.area().contains(x, z) else None
        inb = base.coverage.grow(-10).contains(x, z)
        row["final"] = spot_value(lambda X, Z: np.where(g.sample(wet.astype(float), X, Z) < .5, g.sample(h, X, Z), np.nan), s) if inb else None
        for k, parts in comp.items():
            row[k] = spot_value(lambda X, Z: sources.sample(parts, X, Z) + off, s)
        rows.append(row)
    M["spots"] = rows
    M["accuracy"] = {}
    for k in ["final", "cleaned", *comp]:
        for t in ("all", "peak", "spot"):
            st = stats([r[k] - r["ref"] for r in rows if r[k] is not None and t in ("all", r["type"])])
            if st:
                M["accuracy"].setdefault(k, {})[t] = st

    # building imprint: mean local residual under tall buildings minus surroundings on low ground
    Xg, Zg = cg.mesh()
    inner = (Xg > g.x0) & (Xg < X1) & (Zg > g.z0) & (Zg < Z1)
    bf = fraction(cg, [b["geom"] for b in base.buildings if b["height"] > 40])
    landc = g.sample((~wet).astype(float), Xg, Zg) > .99
    low = inner & landc & (D["clean"] < 8)

    def imprint(v):
        f = np.where(np.isfinite(v), v, 0)
        w = np.isfinite(v).astype(float)
        res = f - ndimage.gaussian_filter(f, 6) / np.maximum(ndimage.gaussian_filter(w, 6), 1e-3)
        m = low & (w > 0)
        return {"residualRms": r2(np.sqrt((res[m] ** 2).mean())), "tallMinusOpen": r2(res[m & (bf > .5)].mean() - res[m & (bf < .05)].mean())}
    shift = shift_grid(cg)
    bbox = cg.area().grow(60).lonlat_bbox()
    grids = {k: sources.sample_grid(sources.load(k, bbox, a.cache), cg) + shift for k in comp}
    final_c = g.sample(np.where(wet, D["land"], h), Xg, Zg)
    M["buildingImprint"] = {k: imprint(v) for k, v in grids.items()} | {"final": imprint(final_c)}
    if "gem15" in grids:
        M["gem15LandCoverage"] = round(float(np.isfinite(grids["gem15"])[inner & landc].mean()), 3)

    # roads
    gr, ok = grades(net); gr0, _ = grades(net, True)
    gm = ok & (net.seg_kind == "ground")
    cls = np.array([road_class(e) for e in net.edges])[net.owner]
    Q = [50, 90, 95, 99, 100]
    M["roads"] = {"edges": len(net.edges), "percentiles": Q, "gradeAll": wperc(gr[ok], net.L[ok], Q),
                  "gradeGround": wperc(gr[gm], net.L[gm], Q), "gradeTerrainOnly": wperc(gr0[gm], net.L[gm], Q),
                  "segmentsOverLimit": int((gr[ok] > net.lim[ok] + 1e-3).sum()),
                  "byClass": {c: wperc(gr[ok & (cls == c)], net.L[ok & (cls == c)], Q) for c in sorted(set(cls)) if (ok & (cls == c)).any()}}
    recs = read_json(os.path.join(a.out, "road-heights.json"))["items"]
    ends = defaultdict(list); gaps = []; cross = []
    for e, r in zip(base.edges, recs):
        assert len(r["y"]) == len(e["points"])
        ends[e["from"]].append(r["y"][0]); ends[e["to"]].append(r["y"][-1])
        if r["kind"] == "ground" and rank(e) >= 1 and not r.get("ramp"):
            p = np.asarray(e["points"]); y = np.asarray(r["y"])
            mid = (p[1:] + p[:-1]) / 2
            if "profile" in r:
                continue
            d = np.diff(p, axis=0); L = np.hypot(*d.T); k = (L > 8) & (mid[:, 0] > g.x0) & (mid[:, 0] < X1) & (mid[:, 1] > g.z0) & (mid[:, 1] < Z1)
            if not k.any():
                continue
            m = mid[k]; nrm = np.column_stack((-d[k, 1], d[k, 0])) / L[k, None] * e["width"] * 0.4
            hc = g.sample(h, *m.T)
            gaps.append(np.abs(hc - ((y[1:] + y[:-1]) / 2)[k]))
            cross.append(np.abs(g.sample(h, *(m + nrm).T) - g.sample(h, *(m - nrm).T)) / (e["width"] * 0.8))
    gaps, cross = np.concatenate(gaps), np.concatenate(cross)
    M["roads"].update(maxJunctionGap=max(max(v) - min(v) for v in ends.values()),
                      terrainGapMedianP90P99=[r2(v) for v in np.percentile(gaps, [50, 90, 99])],
                      crossSlopeMedianP90P99=[round(float(v), 4) for v in np.percentile(cross, [50, 90, 99])],
                      kinds={k: sum(r["kind"] == k for r in recs) for k in ("ground", "bridge", "tunnel")} | {"ramp": sum(bool(r.get("ramp")) for r in recs)},
                      edgesWithProfile=sum("profile" in r for r in recs), clearanceConstraints=len(net.cons),
                      flatGroundSamples=int(net.pin.sum()), flatGroundSamplesOffLevel=int((net.y[net.pin] != meta["groundY"]).sum()))
    st = defaultdict(list)
    for e, r, prof in zip(base.edges, recs, net.final):
        if r["kind"] in ("bridge", "tunnel") and road_class(e) != "service":
            st[f"{r['kind']}: {base.bridge_names.get(e['id']) or e['name'] or e['class']}"].extend(prof[:, 2].tolist())
    M["roads"]["structures"] = {k: [min(v), max(v)] for k, v in sorted(st.items())}
    json.dump(M, open(os.path.join(a.review, "metrics.json"), "w"), indent=1, default=float)

    ext = (g.x0, X1, Z1, g.z0)
    vmax = max(40, float(h.max()) + 5)
    # 1 overview
    fig, ax = plt.subplots(figsize=(12, 11.6), dpi=135)
    ax.imshow(shade(h, g.spacing, wet, vmax), extent=ext)
    for e, r in zip(base.edges, recs):
        p = np.asarray(e["points"])
        if r["kind"] == "bridge":
            ax.plot(*p.T, color="#d0402a", lw=1.6)
        elif r["kind"] in ("tunnel", "trench") and rank(e) >= 3:
            ax.plot(*p.T, color="#3b2a6b", lw=1.2, ls=":")
        elif rank(e) >= 3:
            ax.plot(*p.T, color="white", lw=.4, alpha=.6)
    for r in rows:
        if r["final"] is not None:
            ax.plot(r["x"], r["z"], "^k" if r["type"] == "peak" else "ok", ms=6, mec="w")
            ax.annotate(f"{r['name']} {r['final']:.0f} m (ref {r['ref']:g})" if r["type"] == "peak" else f"{r['final']:.1f} ({r['ref']:g})",
                        (r["x"], r["z"]), (6, 4), textcoords="offset points", fontsize=8, bbox=dict(fc="w", alpha=.75, lw=0, pad=1))
    ax.set_xlim(g.x0, X1); ax.set_ylim(Z1, g.z0); ax.axis("off")
    ax.set_title(f"Terrain ({base.coverage.name}): hillshade x4. Red: bridges, dotted: tunnels, labels: ours (reference)")
    ax.text(1, -.012, CREDIT, transform=ax.transAxes, ha="right", va="top", fontsize=7)
    fig.savefig(os.path.join(a.review, "overview.jpg"), bbox_inches="tight", dpi=135, pil_kwargs={"quality": 88}); plt.close(fig)

    # 2 comparison
    cext = (cg.bounds[0], cg.bounds[2], cg.bounds[3], cg.bounds[1])
    panels = [(sources.SOURCES[k].title + (" (compare only)" if not sources.SOURCES[k].shippable else ""), v) for k, v in grids.items()]
    panels.append(("Final terrain", final_c))
    cols = 3; nr = int(np.ceil(len(panels) / cols))
    fig, axs = plt.subplots(nr, cols, figsize=(15, 5 * nr), squeeze=False)
    for ax in axs.ravel():
        ax.axis("off")
    for ax, (t, v) in zip(axs.ravel(), panels):
        img = shade(np.nan_to_num(v), cg.spacing, None, vmax)
        mask = ~np.isfinite(v) | ((t == "Final terrain") & ~inner)
        img = np.where((~landc & (t == "Final terrain"))[..., None] | mask[..., None], np.array([.55, .7, .85]), img)
        ax.imshow(img, extent=cext); ax.set_xlim(g.x0, X1); ax.set_ylim(Z1, g.z0); ax.set_title(t)
    fig.tight_layout(); fig.savefig(os.path.join(a.review, "dem-comparison.jpg"), dpi=105, pil_kwargs={"quality": 88}); plt.close(fig)

    # 3 grades
    fig, (ax, bx) = plt.subplots(1, 2, figsize=(16, 7.5), gridspec_kw={"width_ratios": [1.6, 1]})
    base_img = shade(h, g.spacing, wet, vmax)
    ax.imshow(.55 + .45 * base_img.mean(-1), cmap="gray", vmin=0, vmax=1, extent=ext)
    for i in np.argsort([rank(e) for e in base.edges]):
        e = base.edges[i]
        if rank(e) < 1:
            continue
        c = net.chains[i]; p = net.pos[c]
        gg = np.abs(np.diff(net.y[c])) / np.maximum(np.diff(net.param[i]), 1)
        col = "#2c6fd0" if net.ekind[i] == "bridge" else "#7a3fb0" if net.ekind[i] == "tunnel" else plt.cm.RdYlGn_r(min(gg.max() / .1, 1))
        ax.plot(*p.T, color=col, lw=1.5 if net.ekind[i] != "ground" else .9)
    ax.set_xlim(g.x0, X1); ax.set_ylim(Z1, g.z0); ax.axis("off"); ax.set_title("Road grade (green 0% to red 10%; blue bridge, purple tunnel)")
    bins = np.linspace(0, 12, 49)
    bx.hist(gr0[gm] * 100, bins, weights=net.L[gm] / 1000, histtype="step", label="straight off terrain", color="gray", lw=2)
    bx.hist(gr[gm] * 100, bins, weights=net.L[gm] / 1000, histtype="stepfilled", alpha=.6, label="solved profiles", color="#2a8a50")
    bx.set_yscale("log"); bx.set_xlabel("grade %"); bx.set_ylabel("km"); bx.legend(); bx.set_title("Ground road grades")
    fig.tight_layout(); fig.savefig(os.path.join(a.review, "road-grades.jpg"), dpi=100, pil_kwargs={"quality": 88}); plt.close(fig)

    # 4 close-ups around the two reference peaks or highest points
    centres = [(r["name"], r["x"], r["z"]) for r in rows if r["final"] is not None and r["type"] == "peak"][:2]
    centres += [("Waterfront", *to_xz(103.8555, 1.2875))] if base.coverage.contains(*to_xz(103.8555, 1.2875)) else []
    centres += [("CBD", *to_xz(103.8495, 1.281))] if base.coverage.contains(*to_xz(103.8495, 1.281)) else []
    fig, axs = plt.subplots(1, max(len(centres), 1), figsize=(5 * max(len(centres), 1), 5.3), squeeze=False)
    full = shade(h, g.spacing, wet, vmax, 3)
    for ax, (t, x, z) in zip(axs[0], centres):
        R = 450
        ax.imshow(full, extent=ext, interpolation="bilinear")
        ax.contour(g.xs, g.zs, np.where(wet, np.nan, ndimage.gaussian_filter(h, 2)), levels=np.arange(4, 400, 4), colors="k", linewidths=.3, alpha=.5)
        for b in base.buildings:
            if abs(b["centroid"][0] - x) < R + 100 and abs(b["centroid"][1] - z) < R + 100:
                ax.fill(*np.asarray(b["footprint"]).T, fc=(0, 0, 0, .12), ec=(0, 0, 0, .35), lw=.3)
        for e in base.edges:
            p = np.asarray(e["points"])
            if np.abs(p[0] - (x, z)).max() < R + 200 and not e["tunnel"]:
                ax.plot(*p.T, color="white" if not e["bridge"] else "red", lw=.5, alpha=.7)
        ax.set_xlim(x - R, x + R); ax.set_ylim(z + R, z - R); ax.set_title(f"{t} (4 m contours)"); ax.axis("off")
    fig.tight_layout(); fig.savefig(os.path.join(a.review, "closeups.jpg"), dpi=90, pil_kwargs={"quality": 88}); plt.close(fig)
    print(json.dumps({k: v for k, v in M.items() if k != "spots"}, indent=0, default=float))
    for r in rows:
        print(f"{r['name']:28s} {r['ref']:6.1f} final={r['final']} clean={r['cleaned']}")


if __name__ == "__main__":
    main()
