"""Learned height estimator for buildings without evidence, evaluated against the v0 estimator."""
from pathlib import Path
import math, re

import numpy as np
from scipy.spatial import cKDTree
from sklearn.ensemble import HistGradientBoostingRegressor

from ..buildings import SMALL, cap_height, prior_height
from ..common import h01

FALLBACK = Path(__file__).parent / "train.csv"
CLASSES = ["shophouse", "colonial", "hdb", "condo", "hotel", "office", "retail", "civic", "brutalist", "worship", "hawker",
           "industrial", "landed", "canopy", "station", "utility", "modern-midrise"]
ZONES = ["COMMERCIAL", "RESIDENTIAL", "RESIDENTIAL WITH COMMERCIAL AT 1ST STOREY", "COMMERCIAL & RESIDENTIAL", "WHITE", "HOTEL",
         "PARK", "CIVIC & COMMUNITY INSTITUTION", "EDUCATIONAL INSTITUTION", "HEALTH & MEDICAL CARE", "PLACE OF WORSHIP", "UTILITY"]
CAPS = {"canopy": 7, "station": 8, "utility": 20, "shophouse": 20, "colonial": 26, "landed": 13, "worship": 24, "hawker": 14, "industrial": 35}
MIN_TRAIN = 800


def code(v, table):
    return table.index(v) if v in table else len(table)


def static(r):
    nan = math.nan
    y = r.year if r.year and not (r.year_src in ("hdb",)) else None
    if y is None and r.year_bulk and r.year_src is None and r.osm_year < 1880:
        y = r.osm_year  # still marks the district for the model
    ring = r.g.length or 1
    return [math.log(r.area), r.width, r.length / max(r.width, 0.5), 4 * math.pi * r.area / ring ** 2, min(1, r.shared / ring), r.n_touch,
            r.gpr or nan, {"EVA": 1, "LND": 2, "SDP": 3}.get(r.gpr_code, 0), code(r.zone, ZONES),
            (r.gpr / r.coverage_ratio) if r.gpr and r.coverage_ratio > 0 else nan,
            r.coverage_ratio, r.cons_frac, float(bool(r.monument)), r.ctl_storeys or nan, r.ctl_m or nan,
            y or nan, code(r.uc, CLASSES), r.ndsm, r.ndsm95, float(r.multi), float(bool(r.name))]


def neighbour(P, X, Y, Q, QX, self_idx=None):
    """Statistics of nearby known buildings (log heights). self_idx[n] is the row of P to exclude."""
    out = np.full((len(Q), 9), np.nan)
    if len(P) < 6:
        return out
    k = min(len(P), 40)
    D, I = cKDTree(P).query(Q, k=k, distance_upper_bound=400)
    for n in range(len(Q)):
        d, i = D[n], I[n]
        m = np.isfinite(d)
        if self_idx is not None:
            m &= i != self_idx[n]
        d, i = d[m], i[m]
        if len(d) == 0:
            continue
        h, w = Y[i], 1 / (d + 15)
        near = d < 80
        sim = np.abs(X[i, 0] - QX[n, 0]) < 1.0
        cls = X[i, 16] == QX[n, 16]
        out[n] = [h[0], np.average(h[:8], weights=w[:8]), np.median(h[near]) if near.any() else np.nan, h[:20].max(),
                  np.average(h[sim][:6], weights=w[sim][:6]) if sim.any() else np.nan, d[0], h[:10].std(), near.sum(),
                  np.average(h[cls][:6], weights=w[cls][:6]) if cls.any() else np.nan]
    return out


def model():
    return HistGradientBoostingRegressor(loss="absolute_error", max_iter=200, learning_rate=0.08, max_leaf_nodes=20,
                                         min_samples_leaf=12, l2_regularization=1.0, random_state=0,
                                         categorical_features=[7, 8, 16])


def trainable(r):
    return r.h is not None and not r.hidden and r.src != "estimated" and not r.construction and not r.keep_parts and r.b["minHeight"] < 3


def v0_estimate(r, P, A, K):
    t, a = r.tags, r.area
    prior = prior_height(a, t, r.b["landuse"])
    if t.get("building") in SMALL or a < 30 or not len(P):
        est = prior
    else:
        d = np.hypot(P[:, 0] - r.g.centroid.x, P[:, 1] - r.g.centroid.y)
        m = (d < 150) & (A > a / 4) & (A < a * 4)
        if m.sum() < 3:
            est = prior * (0.85 + 0.3 * h01(r.id))
        else:
            w, kh = 1.0 / (d[m] + 20), K[m]
            o = np.argsort(kh)
            cw = np.cumsum(w[o])
            est = float(kh[o][np.searchsorted(cw, cw[-1] / 2)])
    return min(est, cap_height(t))


def post(r, h):
    cap = CAPS.get(r.uc, 180.0)
    if r.uc == "utility" and r.area > 800 and r.ndsm95 > 20:
        cap = min(80.0, r.ndsm95 + 5)
    if r.area < 30:
        cap = min(cap, 6)
    elif r.area < 250:
        cap = min(cap, 30 if r.area < 180 else 45)
    if r.ctl_storeys:
        cap = min(cap, r.ctl_storeys * 4.2 + 4)
    if r.ctl_m and r.ctl_m > 6:
        cap = min(cap, r.ctl_m)
    if r.landed:
        cap = min(cap, 14)
    lo = 3.0
    if r.uc == "shophouse" and r.cons_name is not None and r.area >= 30 and r.ctl_storeys != 1 and r.inner <= 0.15:
        lo = 11.0 if "CHINA SQUARE" in r.cons_name.upper() else 8.5  # conserved terraces have at least two storeys
    return float(np.clip(h, min(lo, max(cap, 4)), max(cap, 4)))


def metrics(y, p):
    e = np.abs(y - p)
    return {"n": int(len(y)), "mae": round(float(e.mean()), 2), "rmse": round(float(np.sqrt(((y - p) ** 2).mean())), 2),
            "medianAE": round(float(np.median(e)), 2), "within25pct": round(float((e / y <= 0.25).mean()), 3)}


def consensus(P, X, Y, Q, QX, self_idx=None):
    """Median of nearby similar buildings when they agree with each other, else nan."""
    out = np.full(len(Q), np.nan)
    if len(P) < 6:
        return out
    D, I = cKDTree(P).query(Q, k=min(len(P), 30), distance_upper_bound=120)
    for n in range(len(Q)):
        d, i = D[n], I[n]
        m = np.isfinite(d)
        if self_idx is not None:
            m &= i != self_idx[n]
        i = i[m]
        i = i[(np.abs(X[i, 0] - QX[n, 0]) < 1.2) & (X[i, 16] == QX[n, 16])][:7]
        if len(i) >= 3:
            h = np.sort(Y[i])
            med = h[len(h) // 2]
            if (np.abs(h - med) < 0.12).mean() >= 0.6:
                out[n] = med
    return out


def blend(pred, cons):
    """Snap to a local consensus when the model roughly agrees with it."""
    use = np.isfinite(cons) & (np.abs(np.nan_to_num(cons) - pred) < 0.3)
    return np.where(use, cons, pred)


def evaluate(T, X, Y, P):
    """5-fold cross-validation, random and by whole 256 m tiles."""
    rng = np.random.default_rng(7)
    v0h = np.exp(Y)  # both estimators see the same known heights
    A = np.array([r.area for r in T])
    C = np.array([(r.g.centroid.x, r.g.centroid.y) for r in T])
    res = {}
    tiles = np.array([f"{int(x // 256)}_{int(z // 256)}" for x, z in P])
    ut = rng.permutation(np.unique(tiles))
    fold = {t: i % 5 for i, t in enumerate(ut)}
    tf = np.array([fold[t] for t in tiles])
    rnd = rng.integers(0, 5, len(T))
    for name, folds in (("random", rnd), ("spatial", tf)):
        ps, bs, idx = [], [], []
        for f in range(5):
            te, tr = folds == f, folds != f
            arr = np.arange(tr.sum())
            mdl = model().fit(np.hstack([X[tr], neighbour(P[tr], X[tr], Y[tr], P[tr], X[tr], arr)]), Y[tr])
            pr = np.exp(blend(mdl.predict(np.hstack([X[te], neighbour(P[tr], X[tr], Y[tr], P[te], X[te])])),
                              consensus(P[tr], X[tr], Y[tr], P[te], X[te])))
            for j, n in enumerate(np.nonzero(te)[0]):
                ps.append(post(T[n], pr[j]))
                bs.append(v0_estimate(T[n], C[tr], A[tr], v0h[tr]))
                idx.append(n)
        ps, bs, idx = np.array(ps), np.array(bs), np.array(idx)
        ys = np.exp(Y[idx])
        other = np.array([T[n].src != "hdb" and T[n].uc != "shophouse" for n in idx])
        res[name] = {"v1": metrics(ys, ps), "v0": metrics(ys, bs)}
        if other.sum() > 10:
            res[name]["exclHdbShophouse"] = {"v1": metrics(ys[other], ps[other]), "v0": metrics(ys[other], bs[other])}
    return res


def fit_predict(recs, do_eval=True, save_fallback=False):
    T = [r for r in recs if trainable(r)]
    U = [r for r in recs if r.h is None]
    report = {"trainN": len(T), "predictN": len(U)}
    arr = lambda rs: np.array([static(r) for r in rs], float).reshape(len(rs), 21)
    pos = lambda rs: np.array([r.b["centroid"] for r in rs], float).reshape(len(rs), 2)
    X, P = arr(T), pos(T)
    Y = np.log(np.array([max(r.h, 2.5) for r in T]))
    F = np.hstack([X, neighbour(P, X, Y, P, X, np.arange(len(T)))])
    if len(T) >= 300 and do_eval:
        report["holdout"] = evaluate(T, X, Y, P)
    if save_fallback:
        pick = np.random.default_rng(1).choice(len(T), min(2500, len(T)), replace=False)
        np.savetxt(FALLBACK, np.column_stack([F[pick], Y[pick]]), fmt="%.3f", delimiter=",")
    if len(T) < MIN_TRAIN and FALLBACK.exists():
        Z = np.loadtxt(FALLBACK, delimiter=",")
        F, Yfit = np.vstack([F, Z[:, :-1]]), np.concatenate([Y, Z[:, -1]])
        report["fallbackRows"] = len(Z)
    else:
        Yfit = Y
    if not U:
        return report
    XU, PU = arr(U), pos(U)
    if len(Yfit) >= 50:
        mdl = model().fit(F, Yfit)
        raw = mdl.predict(np.hstack([XU, neighbour(P, X, Y, PU, XU)]))
        mix = blend(raw, consensus(P, X, Y, PU, XU))
        pr = np.exp(mix)
        refs = ["local consensus of similar neighbours" if a != b else "gradient-boosted estimate" for a, b in zip(mix, raw)]
    else:
        pr = np.array([r.b["height"] for r in U])
        refs = ["v0 estimate"] * len(U)
    estate = {}
    for r in T:
        if r.b["landuse"] == "residential" and r.site_id and r.h > getattr(estate.get(r.site_id), "h", 40):
            estate[r.site_id] = r
    for r, h, why in zip(U, pr, refs):
        lim, lim_why = 1e9, ""
        top = estate.get(r.site_id) if r.uc == "condo" else None
        if r.inner > 0.15 and r.uc != "canopy":
            h, why = min(h, 12.0), "podium around separately mapped buildings"
        elif r.tags.get("man_made") == "reservoir_covered":
            lim, lim_why = 5.0, "covered reservoir"
        elif top and r.b["type"] == "yes" and r.area < 0.6 * top.area and not r.ndsm95 > 50:
            lim, lim_why = 12.0, "ancillary building beside a taller block in the same estate"
        elif r.area >= 30 and r.area < 100 and r.ndsm95 < 5 and h > 18:
            lim, lim_why = 12.0, "small isolated structure, no height in nDSM"
        elif re.search(r"theatre|gallery|museum", r.name + " " + r.tags.get("tourism", ""), re.I) and h > 24:
            lim, lim_why = 24.0, "cultural venue, capped"
        if h > lim:
            h, why = lim, lim_why
        h = post(r, h)
        v0 = r.b["height"]
        if r.b["heightSource"] == "estimated" and not r.id.startswith("ov-") and abs(h - v0) <= max(1.0, 0.12 * v0) and post(r, v0) == v0 and v0 <= lim:
            h, why = v0, f"v0 estimate, agrees with {why}"
        else:
            h = round(h, 1)
        r.h = h
        r.src, r.conf = "estimated", 0.5 if "consensus" in why else 0.4 if r.uc in CAPS else 0.3
        r.ref = (r.ref or "") + why
    return report
