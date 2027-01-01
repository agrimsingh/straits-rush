"""Support for fitting by eye: a combined ranking, crop sheets with suggested colours, and writing hand fits."""
import collections, csv, json, os, re

import numpy as np
from PIL import Image, ImageDraw

import fit as F
import measure as M
from scene import INTERNAL, REFS, Cam, jlines, jload, load_refs, posed

HERE = os.path.dirname(os.path.abspath(__file__))


def started():
    """Queued hero sites somebody has begun."""
    f = os.path.join(INTERNAL, "buildings/hero/queue.json")
    push = os.path.join(INTERNAL, "buildings/hero/push")
    if not os.path.exists(f): return set()
    return {i for e in jload(f) if os.path.isdir(os.path.join(push, e["site"])) for i in e.get("ids", [])}


def band(d):
    return "near" if d < 150 else "mid" if d < 600 else "skyline"


def table(C, work, stretch_of):
    """Every unauthored building seen from any route, largest total share first."""
    R = jload(os.path.join(work, "rank.json"))
    skip = F.held() | started()
    rows = {}
    for t, r in R.items():
        for k, (v, s, peak, d) in r.items():
            b = C.b[C.index[k]]
            if b.get("skip") or k in skip or v <= 0: continue
            e = rows.setdefault(k, dict(id=k, total=0.0, tracks={}, best=-1))
            e["total"] += v; e["tracks"][t] = v
            if v > e["best"]: e.update(best=v, track=t, s=s, peak=peak, dist=d)
    views = collections.Counter(e["buildingId"] for e in jlines(os.path.join(REFS, "building-views.jsonl")))
    out = sorted(rows.values(), key=lambda e: -e["total"])
    for n, e in enumerate(out, 1):
        b = C.b[C.index[e["id"]]]
        e.update(rank=n, name=b.get("name") or "", addr=re.sub(r",? Singapore \d+$", "", b.get("addr") or ""), kit=b["p"]["kit"], style=b["p"]["style"],
                 h=b["h"], band=band(e["dist"]), stretch=stretch_of(b) or "", views=views[e["id"]])
    return out, list(R)


def write_table(C, work, out, stretch_of):
    rows, T = table(C, work, stretch_of)
    with open(out, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["rank", "id", "name", "address", "kit", "style", "h", "total_pct", *[t + "_pct" for t in T], "peak_pct", "peak_at_m", "dist_m", "band", "stretch", "views"])
        for e in rows:
            w.writerow([e["rank"], e["id"], e["name"], e["addr"], e["kit"], e["style"], e["h"], f"{e['total'] * 100:.4f}", *[f"{e['tracks'].get(t, 0) * 100:.4f}" for t in T],
                        f"{e['peak'] * 100:.1f}", int(e["s"]), e["dist"], e["band"], e["stretch"], e["views"]])
    print(f"{len(rows)} buildings -> {out}")
    return rows


# ---------- crops ----------

def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")


def find(C, refs, ids, per=3):
    """Up to `per` photos per building: curated ones first, then the best automatic matches from different drives."""
    want = set(ids)
    names = {slug(C.b[C.index[k]].get("name")): k for k in ids if len(slug(C.b[C.index[k]].get("name"))) > 5}
    cur, auto = collections.defaultdict(list), collections.defaultdict(list)
    for r in refs.values():
        if r.get("timeOfDay") in ("night", "dusk") or r.get("kind") in ("interior", "detail") or "internal-only" in (r.get("tags") or []): continue
        bid = r.get("buildingId")
        hit = [i for i in (bid if isinstance(bid, list) else [bid]) if i in want]
        if not hit and r.get("subject") in names: hit = [names[r["subject"]]]
        if len(hit) == 1 and "facade-sweep" not in (r.get("tags") or []): cur[hit[0]].append(r)
    for e in jlines(os.path.join(REFS, "building-views.jsonl")):
        r = refs.get(e["id"])
        if e["buildingId"] in want and r and posed(r) and "night" not in e["views"] and r.get("timeOfDay") not in ("night", "dusk"):
            auto[e["buildingId"]].append(e)
    out = {}
    for k in ids:
        got, seqs = [], set()
        for r in sorted(cur[k], key=lambda r: (r.get("source") != "wikimedia-commons", str(r.get("date"))))[:1 if auto[k] else per]:
            got.append((r["id"], None)); seqs.add(r.get("sequenceId") or r["id"])
        for e in sorted(auto[k], key=lambda e: -e["score"]):
            q = refs[e["id"]].get("sequenceId") or e["id"]
            if len(got) >= per: break
            if q in seqs: continue
            seqs.add(q); got.append((e["id"], e["box"]))
        out[k] = got
    return out


def suggest(px):
    """Suggested albedo for wall, trim and glass from normalised pixels."""
    L = np.sqrt(np.maximum(px @ M.LUM, 0))
    thr, _ = M.otsu(L)
    lite, dark = px[L >= thr], px[L < thr]
    if len(lite) < 20 or len(dark) < 20: lite = dark = px
    w = F.L_(np.median(lite, 0)); g = F.L_(np.median(dark, 0)); b = F.L_(np.median(px, 0))
    wall = F.albedo("wall", w)
    return dict(wall=F.hx(wall), trim=F.hx(F.tame(wall + [4, 0, 0], 40, 88, 26)), glass=F.hx(F.albedo("glass", g)), curtain=F.hx(F.albedo("curtain", b)), raw=F.hx(w))


def crop_one(C, refs, job):
    k, rid, box = job
    r, i = refs[rid], C.index[k]
    try:
        im = Image.open(os.path.join(REFS, r["file"])).convert("RGB")
    except OSError:
        return None
    im.thumbnail((1400, 1400))
    W, H = im.size
    ctx = im.copy()
    mask = None
    if posed(r):
        cam = Cam.of(r, W)
        own = C.owners(C.cast(cam, 160, 3000)[0]) == i
        if own.sum() > 12:
            mask = np.asarray(Image.fromarray(own.astype(np.uint8) * 255).resize((W, H), Image.NEAREST)) > 0
            rr, cc = np.nonzero(own)
            box = [cc.min() / 160, rr.min() / len(own), (cc.max() + 1) / 160, (rr.max() + 1) / len(own)]
    a = np.asarray(im)
    if box:
        x0, y0, x1, y1 = box[0] * W, box[1] * H, box[2] * W, box[3] * H
        px_, py_ = (x1 - x0) * 0.25 + 30, (y1 - y0) * 0.15 + 20
        cut = (int(max(0, x0 - px_)), int(max(0, y0 - py_)), int(min(W, x1 + px_)), int(min(H, y1 + py_)))
    else:
        cut = (0, 0, W, H)
    sel = a[mask] if mask is not None else a[int(H * .2):int(H * .7), int(W * .3):int(W * .7)].reshape(-1, 3)
    sel = sel[~M.foliage(sel.astype(np.float32))]
    sug = suggest(M.LUT[sel[::max(1, len(sel) // 6000)]]) if len(sel) > 100 else None
    if mask is not None:
        e = mask & ~(np.roll(mask, 6, 0) & np.roll(mask, -6, 0) & np.roll(mask, 6, 1) & np.roll(mask, -6, 1))
        c = a.copy(); c[e] = (255, 40, 40); ctx = Image.fromarray(c)
    return im.crop(cut), ctx, sug


G = {}


def crops(C, out, ids, pool):
    refs = load_refs()
    G["city"], G["refs"] = C, refs
    found = find(C, refs, ids)
    jobs = [(k, rid, box) for k in ids for rid, box in found[k]]
    res = dict(zip([(k, rid) for k, rid, _ in jobs], pool(_crop, jobs, 1)))
    os.makedirs(out, exist_ok=True)
    index = {}
    RH, PER = 330, 3
    for s0 in range(0, len(ids), PER):
        S = Image.new("RGB", (1500, RH * PER), (28, 28, 28)); d = ImageDraw.Draw(S)
        for n, k in enumerate(ids[s0:s0 + PER]):
            b, y = C.b[C.index[k]], n * RH
            p = b["p"]; x = 0; sugs = []
            for rid, _ in found[k]:
                t = res.get((k, rid))
                if not t: continue
                cut, ctx, sug = t
                if sug: sugs.append(sug)
                for im, lim in ((cut, (330, 290)), (ctx, (160, 290))):
                    im = im.copy(); im.thumbnail(lim); S.paste(im, (x, y + 36)); x += im.width + 2
                d.text((x - 160 if x > 160 else 0, y + 22), f"{rid[-18:]} {str(refs[rid].get('date'))[:4]}", fill=(200, 200, 120))
            d.text((4, y + 4), f"#{s0 + n} {k}  {b.get('name') or ''} | {b.get('addr') or ''} | {p['kit']}/{p['style']} {p['pattern']} h{b['h']} fl{p['floors']} bay{p['bay']} area{b['area']} {b.get('type')} {b.get('use') or ''} base {(b.get('plan') or {}).get('kind')}", fill="white")
            cols = [p["wall"], p["glass"]] + ([sugs[0][q] for q in ("wall", "trim", "glass", "curtain")] if sugs else [])
            for j, c in enumerate(cols):
                d.rectangle([1200 + j * 48, y + 2, 1244 + j * 48, y + 20], fill=c)
            index[k] = dict(n=s0 + n, refs=[rid for rid, _ in found[k]], suggest=sugs[0] if sugs else None)
        S.save(os.path.join(out, f"crops-{s0 // PER:02d}.jpg"), quality=85)
    with open(os.path.join(out, "index.json"), "w") as f: json.dump(index, f, indent=1)


def _crop(job):
    return crop_one(G["city"], G["refs"], job)


# ---------- hand fits ----------

def write_hand(C, work, out, stretch_of):
    """Writes hand.json and the reused groups as override files. hand.json: {id: {"refs": [...], "note": str, "o": {...}}}"""
    manual = F.review()
    R = jload(os.path.join(work, "rank.json"))
    skip = F.held() | started()
    owned = set(manual.get("ownedKits", []))
    files = collections.defaultdict(dict)
    def ok(k, o):
        b = C.b[C.index[k]] if k in C.index else None
        return b is not None and not b.get("skip") and k not in skip and not stretch_of(b) and b["p"]["kit"] not in owned and o.get("kit") not in owned
    for g in manual.get("reuse", []):
        f = os.path.join(INTERNAL, "buildings/fit/out", g["group"], "overrides.json")
        for k, v in jload(f)["buildings"].items():
            if ok(k, v) and k not in g.get("drop", []) and v.get("conf", 2) >= 2: files[g["track"]][k] = v
    for k, e in jload(os.path.join(HERE, "hand.json")).items():
        if not ok(k, e["o"]):
            print(f"skipped {k}: owned elsewhere or inside a stretch"); continue
        b = C.b[C.index[k]]
        t = e.get("track") or max(R, key=lambda t: R[t].get(k, [0])[0])
        files[t][k] = {"at": [round(b["c"][0]), round(b["c"][1])], "conf": 3, **e["o"]}
    os.makedirs(out, exist_ok=True)
    for t in R:
        path = os.path.join(out, f"calib-{t}.json")
        if files[t]: F.write(path, f"calib-{t}", files[t])
        elif os.path.exists(path): os.remove(path)
        print(f"{t}: {len(files[t])} overrides, {sum(R[t].get(k, [0])[0] for f in files.values() for k in f) * 100:.2f}% of the chase frame")


# ---------- priors for kits without an owner ----------

UNOWNED = ("condo", "hdb", "utility")


def prior_sample(C, per=120):
    """The best-photographed buildings of each unowned kit, spread over districts."""
    cover = collections.Counter(e["buildingId"] for e in jlines(os.path.join(REFS, "building-views.jsonl")) if e["share"] >= 0.03 and "night" not in e["views"])
    out = set()
    for kit in UNOWNED:
        cells = collections.defaultdict(list)
        for k, n in cover.most_common():
            b = C.b[C.index[k]] if k in C.index else None
            if not b or n < 2 or b["p"]["kit"] != kit or b["p"]["mat"] == "glass" or b.get("skip") in ("landmark", "hero", "hidden"): continue
            if kit == "utility" and b["p"]["style"] not in ("shed", "kiosk"): continue
            cells[b["district"]].append(k)
        out |= set([c[i] for i in range(per) for c in cells.values() if i < len(c)][:per])
    return out


def kit_priors(C, work):
    """Wall colour per unowned kit and district, beside what the kit draws now."""
    seen = {}
    for name in ("measure.json", "measure-priors.json"):
        f = os.path.join(work, name)
        for m in jload(f) if os.path.exists(f) else []:
            if not m.get("group") and not m.get("night") and m["id"] in C.index: seen[(m["id"], m["ref"])] = m
    by = collections.defaultdict(list)
    for (k, _), m in seen.items(): by[k].append(m)
    G = collections.defaultdict(list)
    for k, ms in by.items():
        b = C.b[C.index[k]]; p = b["p"]
        if p["kit"] not in UNOWNED or p["mat"] == "glass" or b.get("skip") in ("landmark", "hero", "hidden"): continue
        if p["kit"] == "utility" and p["style"] not in ("shed", "kiosk"): continue
        good = [m for m in ms if F.usable(m, p["kit"])] if p["kit"] != "utility" else [m for m in ms if m["area"] >= 8 and m["clean"] > 0.4 and m["ppm"] >= 4]
        if not good: continue
        keep, share = F.consensus(good, False)
        # one large, clear view is enough to count toward a district
        if share < 0.6 or (len(keep) < 2 and (keep[0]["area"] < 60 or keep[0]["clean"] <= 0.5)): continue
        w = [F.weight(m) for m in keep]
        raw = F.wcol([F.tone(m) for m in keep], w)
        row = (F.albedo("wall", raw), F.L_(F.fromhex(p["wall"])), raw)
        for d in ("all", b["district"], "style:" + p["style"]): G[(p["kit"], d)].append(row)
    out = {}
    med = lambda v: round(float(np.median(v)), 1)
    for (kit, d), L in sorted(G.items()):
        if len(L) < 5: continue
        A, D, R = (np.array(v) for v in zip(*L))
        A = A[np.argsort(A[:, 0])]
        out.setdefault(kit, {})[d] = dict(n=len(L), median=F.hx(np.median(A, 0)), kitMedian=F.hx(np.median(D, 0)),
            palette=[F.hx(np.median(q, 0)) for q in np.array_split(A, min(5, len(A)))], lightness=med(A[:, 0]), kitLightness=med(D[:, 0]),
            chroma=med(np.hypot(A[:, 1], A[:, 2])), kitChroma=med(np.hypot(D[:, 1], D[:, 2])), warmth=med(A[:, 2]), kitWarmth=med(D[:, 2]),
            measured=[med(R[:, i]) for i in range(3)])
    return out
