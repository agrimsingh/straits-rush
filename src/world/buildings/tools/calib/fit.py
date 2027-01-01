"""Combines measurements into overrides and district priors."""
import collections, glob, json, math, os, re

import numpy as np

from measure import fromhex, hexof, lab, unlab
from scene import INTERNAL, jload

HERE = os.path.dirname(os.path.abspath(__file__))
MIN_SHARE = 1e-5  # mean share of the chase frame over a lap
AGREE = 12        # colour distance within which two views agree

# Measured Lab -> albedo Lab, set against hand-fitted buildings. Lightness in street photos depends mostly on sun
# and shade, so it is pulled hard toward the typical value; hue carries over more faithfully.
#   mu: typical measurement, to: typical albedo, k: gain per axis, lo/hi: lightness range, cmax: chroma limit
MODEL = {
    "wall": dict(mu=[71, -0.3, -0.8], to=[81, -0.5, 2.5], k=[0.5, 1.5, 1.3], lo=45, hi=86, cmax=30),
    "glass": dict(mu=[31, -0.3, -2], to=[35, -1.5, -5], k=[0.25, 0.5, 0.5], lo=28, hi=42, cmax=12),
    "curtain": dict(mu=[46, -1, -4], to=[42, -5, -10], k=[0.4, 1.5, 0.8], lo=30, hi=55, cmax=24),
}
# Buildings that kits dress by name, or that one wall colour cannot describe.
LEAVE = re.compile(r"\bMRT\b|station|pit building|linkway|pinnacle", re.I)
MALL_KNOWN = re.compile(r"marina square|raffles city|convention|exhibition|suntec|millenia walk|funan|orchard central|cimb plaza|asia square|midtown|canninghill|capitagreen|capitaspring|central boulevard|robertson|new bahru|peninsula|people.s park|bras basah|chinatown complex|sgx|six battery|one raffles place|ocbc|hong leong|lippo|maxwell food|satay", re.I)


def review():
    return jload(os.path.join(HERE, "review.json"))


def held():
    """Buildings a kit owner has fitted on an unlanded branch or claimed in buildings/kits/*-claims.txt."""
    ids = {k for v in review().get("hold", {}).values() for k in v}
    for f in glob.glob(os.path.join(INTERNAL, "buildings/kits/*-claims.txt")):
        with open(f) as fh: ids |= set(re.findall(r"\b[wr]\d{6,}\b", fh.read()))
    return ids


def L_(c):
    return lab(np.asarray(c, np.float32)).astype(float)


def weight(m):
    w = math.sqrt(min(m["area"], 600)) * min(1.0, m["ppm"] / 10) * m["clean"] * (1.0 if m["ang"] < 50 else 0.6)
    w *= 1.5 if m["exact"] else 1.0
    w *= 1.0 if m["year"] >= "2021" else 0.8 if m["year"] >= "2017" else 0.6
    return w * (0.5 if m["clipped"] > 0.15 else 1.0)


def wmed(v, w):
    v, w = np.asarray(v, float), np.asarray(w, float)
    o = np.argsort(v)
    c = np.cumsum(w[o])
    return float(v[o][min(len(v) - 1, np.searchsorted(c, c[-1] / 2))])


def wcol(cs, w):
    cs = np.array(cs)
    return np.array([wmed(cs[:, k], w) for k in range(3)])


def dist(a, b):
    """Colour distance that forgives lightness more than hue, since sun and shade differ between views."""
    d = (np.asarray(a) - np.asarray(b)) * np.array([0.4, 1.5, 1.5])
    return float(np.sqrt((d ** 2).sum()))


def tone(m):
    """Wall colour of one view: lightness from the light class, hue shared with the whole facade."""
    c = L_(m["wall"])
    c[1:] = 0.5 * (c[1:] + L_(m["mean"])[1:])
    return c


def colour(m, curtain):
    return L_(m["body"]) if curtain else tone(m)


def consensus(ms, curtain):
    """The largest agreeing set of views."""
    cols = [colour(m, curtain) for m in ms]
    w = [weight(m) for m in ms]
    near = lambda i: [j for j in range(len(ms)) if dist(cols[i], cols[j]) < AGREE]
    keep = max((near(i) for i in range(len(ms))), key=lambda g: sum(w[j] for j in g))
    return [ms[j] for j in keep], sum(w[j] for j in keep) / max(sum(w), 1e-9)


def tame(o, lo, hi, cmax):
    o = np.array(o, float)
    o[0] = np.clip(o[0], lo, hi)
    ch = math.hypot(o[1], o[2])
    if ch > cmax: o[1:] *= cmax / ch
    return o


def albedo(k, c, trust=1.0):
    m = MODEL[k]
    return tame(np.array(m["to"]) + (np.asarray(c) - np.array(m["mu"])) * np.array(m["k"]) * trust, m["lo"], m["hi"], m["cmax"])


def hx(c):
    return hexof(unlab(c))


def check(C, by):
    """How well the measurements track the hand-fitted buildings."""
    pairs = collections.defaultdict(list)
    for (bid, g), ms in by.items():
        b = C.b[C.index[bid]]
        h = b.get("hand")
        if not h or g: continue
        cur = b["p"]["mat"] == "glass"
        ms, _ = consensus(ms, cur)
        w = [weight(m) for m in ms]
        if cur and h.get("glass"): pairs["curtain"].append((wcol([colour(m, 1) for m in ms], w), L_(fromhex(h["glass"]))))
        if not cur and h.get("wall"): pairs["wall"].append((wcol([tone(m) for m in ms], w), L_(fromhex(h["wall"]))))
    return {k: dict(n=len(P), r=[round(float(np.corrcoef(np.array(P)[:, 0, c], np.array(P)[:, 1, c])[0, 1]), 2) for c in range(3)]) for k, P in pairs.items() if len(P) > 5}


# ---------- structure ----------

def agree(ms, key, skey, tol=0.1, need=0.35):
    """A rhythm that at least two views share."""
    v = [(m[key], m[skey] * weight(m)) for m in ms if m.get(key) and m[skey] >= need]
    if len(v) < 2: return None, 0
    grp = max(([b for b in v if abs(b[0] / a[0] - 1) < tol] for a in v), key=lambda g: sum(b[1] for b in g))
    if len(grp) < 2 or sum(b[1] for b in grp) < 0.6 * sum(b[1] for b in v):
        return None, 0
    return wmed([b[0] for b in grp], [b[1] for b in grp]), len(grp)


def classify(m, p):
    """Window pattern of one view, or None."""
    if "rowVar" not in m or m["ppm"] < 5 or m["ang"] > 60 or m["span"][0] < 8 or m["span"][1] < 8:
        return None
    rv, cv, d = m["rowVar"], m["colVar"], m["dark"]
    body, wall = L_(m["body"]), L_(m["wall"])
    if p["kit"] == "concrete" and body[0] < 52 and body[2] < -4 and wall[2] < -3 and m["contrast"] < 0.5:
        return "mullion"
    if rv > 0.4 and rv > 3 * cv and m["aniso"] < 0.9: return "ribbon"
    if cv > 0.3 and cv > 2 * rv and m["aniso"] > 1.0: return "vertical"
    if rv < 0.28 and cv < 0.28 and 0.2 < d < 0.65 and (m["floorS"] > 0.25 or m["bayS"] > 0.25): return "grid" if d > 0.48 else "punched"
    return None


FAMILY = {"ribbon": "h", "bands": "h", "corridor": "h", "vertical": "v", "fins": "v", "grid": "g", "punched": "g", "balcony": "g", "arched": "g", "shutter": "g", "mullion": "m", "blank": "b", "louvre": "h", "diagrid": "m"}
# Only banding and glazing proved reliable against hand surveys; other patterns feed the priors alone.
LAYOUT = {"ribbon": dict(win=[0.97, 0.5], sill=0.27, bay=3.6)}


def vote(ms, fn, share=0.7, least=2):
    c, n = collections.Counter(), collections.Counter()
    for m in ms:
        v = fn(m)
        if v: c[v] += weight(m); n[v] += 1
    if not c: return None, 0
    v, s = c.most_common(1)[0]
    return (v, n[v]) if n[v] >= least and s >= share * sum(c.values()) else (None, n[v])


def material(c, p):
    """Only clear departures from the kit's choice."""
    L, a, b = c
    ch = math.hypot(a, b)
    if p["kit"] not in ("concrete", "mall"): return None
    if a > 10 and b > 10 and L < 62 and ch > 18: return "brick"
    if L < 60 and ch < 10 and p["mat"] in ("concrete", "plaster"): return "granite"
    if L > 78 and ch < 8 and p["mat"] == "granite": return "plaster"
    return None


def ground(m):
    g = m.get("ground")
    if not g or g["width"] < 10 or m["ang"] > 55: return None
    if g["sign"] > 0.25 and g["open"] > 0.3 and (g["vary"] or 0) > 12: return "shops"
    if g["open"] < 0.2 and g["sign"] < 0.04: return "blank"
    if g["open"] > 0.7 and g["sign"] < 0.06 and g["sat"] < 0.1: return "lobby"
    return None


def usable(m, kit):
    if m["area"] < (12 if kit == "shophouse" else 20) or m["ppm"] < 3: return False
    if m["clean"] < (0.3 if m["area"] > 150 else 0.45): return False
    if m.get("align") is not None and m["align"] < 0.65: return False
    return m.get("skyIn", 0) < 0.4 and m.get("spread", 0) < (22 if kit in ("shophouse", "hdb") else 16)


def fit_one(b, p, ms):
    """Returns (override, info)."""
    kit = p["kit"]
    good = [m for m in ms if usable(m, kit)]
    if not good: return None, dict(why="too little clear facade", refs=[m["ref"] for m in ms])
    # one paint era: prefer recent photos when there are enough of them
    recent = [m for m in good if m["year"] >= "2021"]
    if len(recent) >= 3: good = recent
    curtain = p["mat"] == "glass"
    keep, share = consensus(good, curtain)
    keep.sort(key=lambda m: -weight(m))
    w = [weight(m) for m in keep]
    top = keep[0]
    info = dict(refs=[m["ref"] for m in keep], share=round(share, 2), n=len(keep))
    if len(good) >= 2 and share < 0.6: return None, dict(info, why="views disagree")
    drives = len({m.get("seq", m["ref"]) for m in keep})
    if kit == "shophouse":
        # loose poses slip by a unit along a terrace
        if not (any(m["exact"] for m in keep) or (drives >= 2 and share > 0.75 and top["dist"] < 45 and top["ang"] < 55)):
            return None, dict(info, why="terrace unit uncertain")
    elif len(keep) < 2 and not (top["exact"] or (top["area"] > 150 and top["ang"] < 62 and top["clean"] > 0.6 and top["ppm"] > 6 and (top.get("align") or (0.8 if top.get("seg") else 0)) >= 0.8)):
        return None, dict(info, why="single weak view")
    conf = 3 if drives >= 3 and share > 0.8 and top["ang"] < 50 else 2
    trust = 1.0 if len(keep) >= 2 else 0.7
    o = {}
    raw = wcol([colour(m, curtain) for m in keep], w)
    pat, _ = vote(good, lambda m: classify(m, p))
    if curtain or pat == "mullion":
        g = albedo("curtain", raw if curtain else wcol([colour(m, 1) for m in keep], w), trust)
        o["glass"] = hx(g)
        if not curtain: o.update(wall=hx(tame(g * [0.85, 0.8, 0.8], 22, 55, 18)), mat="glass", pattern="mullion", win=[0.97, 0.9], sill=0.05, bay=1.5)
        info["albedo"] = g.round(1).tolist()
    else:
        wall = albedo("wall", raw, trust)
        if kit == "mall": wall = wall + [-6, 0, 0]
        tr = wcol([L_(m["trim"]) - L_(m["wall"]) for m in keep], w)
        trim = tame(wall + [min(5, max(2, tr[0] * 0.4)), *np.clip(tr[1:] * 0.3, -2, 2)], 40, 87, 26)
        o["wall"], o["trim"] = hx(wall), hx(trim)
        if kit in ("concrete", "condo", "hdb", "mall"):
            o["glass"] = hx(albedo("glass", wcol([L_(m["glass"]) for m in keep], w)))
        mat = material(wall, p)
        if mat and mat != p["mat"]: o["mat"] = mat
        info["albedo"] = wall.round(1).tolist()
    info["raw"] = raw.round(1).tolist()
    info["curtain"] = bool(curtain or pat == "mullion")

    fl, _ = agree(good, "floor", "floorS")
    bay, _ = agree(good, "bay", "bayS")
    # rhythm from loose poses is about 10% off, so only clear, plausible differences are written
    if fl and kit in ("concrete", "glass") and not b.get("levels") and 0.12 < abs(fl / p["floor"] - 1) < 0.3 and 3.0 <= fl <= 4.6:
        o["floor"] = round(fl, 1)
    if kit == "concrete" and not curtain and pat in LAYOUT and p["style"] not in ("carpark", "hotel") and p["pattern"] != "blank":
        if FAMILY[pat] != FAMILY.get(p["pattern"]):
            o.update(pattern=pat, **LAYOUT[pat])
        fam = FAMILY[o.get("pattern", p["pattern"])] if o.get("pattern", p["pattern"]) in FAMILY else None
        if bay and fam in ("g", "v") and 1.5 <= bay <= 6 and abs(bay / o.get("bay", p["bay"]) - 1) > 0.15 and p.get("group", 1) == 1:
            o["bay"] = round(bay, 1)
        hs = [m["winH"] for m in good if m.get("winH") and m["floorS"] > 0.35]
        ww, wh = o.get("win", p["win"])
        if fam in ("h", "g") and len(hs) >= 2 and max(hs) - min(hs) < 0.15:
            nh = round(float(np.clip(np.median(hs), 0.4, 0.75)), 2)
            if abs(nh - wh) > 0.08: o["win"] = [ww, nh]
    base, _ = vote(good, ground)
    if kit == "concrete" and p["style"] in ("ribbon", "brutalist", "fins", "clad"):
        now = (b.get("plan") or {}).get("kind")
        if base == "shops" and now == "lobby": o["base"] = "shops"
        elif base == "lobby" and now == "shop" and not b["places"] and b["h"] > 25: o["base"] = "lobby"
    info.update(pattern=pat, base=base, floor=fl, bay=bay, conf=conf, mat=o.get("mat"))
    # looser single-view readings, pooled for district priors only
    top1 = lambda vs: collections.Counter(v for v in vs if v).most_common(1)[0][0] if any(vs) else None
    info["seen"] = dict(pattern=top1([classify(m, p) for m in good]), base=top1([ground(m) for m in good]),
                        **{k: next((m[k] for m in sorted(good, key=lambda m: -m[k + "S"]) if m.get(k) and m[k + "S"] > 0.35), None) for k in ("floor", "bay")})
    info["note"] = f"raw L{raw[0]:.0f} a{raw[1]:.0f} b{raw[2]:.0f} pat {pat} fl {fl and round(fl, 1)} bay {bay and round(bay, 1)} {base}"
    return o, info


def night(ms, p):
    if len(ms) < 2 or p["kit"] not in ("concrete", "glass"): return {}
    l = [m["lit"] for m in ms]
    if max(l) > 2 * min(l) + 0.05: return {}
    cover = max(0.3, p["win"][0] * p["win"][1])
    lit = float(np.clip(np.mean(l) / cover * 1.5, 0.1, 0.7))
    return {"lit": round(0.5 * (lit + p["lit"]), 2)}


def leave(b, p):
    """Why a building should keep its kit look whatever the photos say."""
    name = b.get("name") or ""
    if b["h"] < 9: return "too low to measure"
    if p["kit"] == "utility" or LEAVE.search(name) or b.get("type") in ("worship", "utility"): return "special building"
    if p["kit"] == "mall" and (MALL_KNOWN.search(name) or p["style"] == "hawker"): return "kit dresses it by name"
    return None


def load(work):
    by, nt = collections.defaultdict(list), collections.defaultdict(list)
    for m in jload(os.path.join(work, "measure.json")):
        if m.get("night"): nt[m["id"]].append(m)
        else: by[(m["id"], m.get("group"))].append(m)
    return by, nt


def write(path, group, recs):
    body = ",\n".join(f"{json.dumps(k)}:{json.dumps(v, separators=(',', ':'))}" for k, v in recs.items())
    with open(path, "w") as f:
        f.write(f'{{"group":"{group}","version":1,"buildings":{{\n{body}\n}}}}\n')


def queued():
    f = os.path.join(INTERNAL, "buildings/hero/queue.json")
    return {i for e in jload(f) for i in e.get("ids", [])} if os.path.exists(f) else set()


def run(C, work, out, in_stretch, groups, stretch_of, save):
    by, nt = load(work)
    R = jload(os.path.join(work, "rank.json"))
    chk = check(C, by)
    print("agreement with hand fits (r for L, a, b):", chk)
    manual = review()
    reject, reuse, hold = manual.get("reject", {}), {}, held() | queued()
    for g in manual.get("reuse", []):
        f = os.path.join(INTERNAL, "buildings/fit/out", g["group"], "overrides.json")
        if not os.path.exists(f): raise SystemExit(f"missing {f}")
        for k, v in jload(f)["buildings"].items():
            if k in C.index and k not in g.get("drop", []) and v.get("conf", 2) >= 2: reuse[k] = (g["track"], v)
    best = {}
    for t, r in R.items():
        for k, (v, *_) in r.items():
            if v > best.get(k, ("", 0))[1]: best[k] = (t, v)
    fits, files, why = {}, collections.defaultdict(dict), collections.Counter()
    order = sorted({k for k, _ in by} | set(reuse), key=lambda k: (-best.get(k, ("", 0))[1], k))
    for bid in order:
        b = C.b[C.index[bid]]
        t, v = best.get(bid, (None, 0))
        rec, info = {}, None
        for kit, want, p in groups(b):
            ms = by.get((bid, kit))
            if not ms: continue
            no = leave(b, p)
            o, inf = (None, dict(why=no, refs=[m["ref"] for m in ms])) if no else fit_one(b, p, ms)
            inf.update(group=kit, kit=p["kit"], o=o or {})
            if info is None or (o and not info["o"]): info = inf
            if not o: continue
            if kit is None:
                rec.update(o); rec.update(night(nt.get(bid, []), p))
            elif not rec:
                # a podium handed to another kit takes its own record
                rec.setdefault("parts", {}).update({b["parts"][j]["id"]: o for j in want if b["parts"][j]["area"] > 40})
        if info: fits[bid] = info
        if b.get("skip") or bid in hold:
            if info: info["held"] = b.get("skip") or "held"
            continue
        st = stretch_of(b)
        if st and not in_stretch:
            if info: info["stretch"] = st
            continue
        if bid in reject:
            if info: info["why"] = "rejected: " + reject[bid]
            why["rejected by eye"] += 1
            continue
        if bid in reuse:
            files[reuse[bid][0]][bid] = reuse[bid][1]
            if info: info["why"] = "hand fit reused"
            why["hand fit reused"] += 1
            continue
        if v < MIN_SHARE: continue
        if not rec:
            why[info["why"] if info else "none"] += 1; continue
        conf = info.get("conf", 2)
        files[t][bid] = {"at": [round(b["c"][0]), round(b["c"][1])], "conf": conf, **rec}
        info["track"] = t; info["o"] = dict(info["o"], conf=conf)
        why["fitted"] += 1
    os.makedirs(out, exist_ok=True)
    for t in R:
        path = os.path.join(out, f"calib-{t}.json")
        if files[t]: write(path, f"calib-{t}", files[t])
        elif os.path.exists(path): os.remove(path)
        print(f"{t}: {len(files[t])} overrides")
    save(os.path.join(work, "fits.json"), fits)
    save(os.path.join(work, "model.json"), dict(model=MODEL, check=chk, outcome=why), 1)
    print(dict(why))


def priors(C, work):
    """Per district and kit: palette, rhythm and mix of patterns, materials and ground floors."""
    fits = jload(os.path.join(work, "fits.json"))
    G = collections.defaultdict(list)
    for bid, f in fits.items():
        if "albedo" not in f or f.get("why", "").startswith("rejected"): continue
        b = C.b[C.index[bid]]
        G[(f["kit"], b["district"])].append((f, b)); G[(f["kit"], "all")].append((f, b))
    out = {}
    mix = lambda xs: {k: round(n / len(xs), 2) for k, n in collections.Counter(xs).most_common(5)}
    for (kit, d), L in sorted(G.items()):
        if len(L) < 5: continue
        cur = kit == "glass"
        S = [(f, b) for f, b in L if f["curtain"] == cur]
        if len(S) < 4: continue
        A = np.array([f["albedo"] for f, _ in S])
        A = A[np.argsort(A[:, 0])]
        key = "glass" if cur else "wall"
        D = np.array([L_(fromhex(b["p"][key])) for _, b in S if not b.get("hand")] or [L_(fromhex(b["p"][key])) for _, b in S])
        e = dict(n=len(L), colour=key, median=hx(np.median(A, 0)), kitMedian=hx(np.median(D, 0)), palette=[hx(np.median(q, 0)) for q in np.array_split(A, min(5, len(A)))],
                 lightness=[round(float(x)) for x in np.percentile(A[:, 0], [10, 50, 90])], kitLightness=round(float(np.median(D[:, 0]))),
                 chroma=round(float(np.median(np.hypot(A[:, 1], A[:, 2]))), 1), kitChroma=round(float(np.median(np.hypot(D[:, 1], D[:, 2]))), 1),
                 warmth=round(float(np.median(A[:, 2])), 1), kitWarmth=round(float(np.median(D[:, 2])), 1))
        for k in ("floor", "bay"):
            v = [f["seen"][k] for f, _ in L if f["seen"].get(k)]
            if len(v) >= 4: e[k] = dict(n=len(v), iqr=[round(float(x), 1) for x in np.percentile(v, [25, 50, 75])])
        for k in ("pattern", "base") if not cur else ("base",):
            v = [f["seen"][k] for f, _ in L if f["seen"].get(k)]
            if len(v) >= 4: e[k] = dict(n=len(v), mix=mix(v))
        v = [f["mat"] for f, _ in L if f.get("mat")]
        if v: e["mat"] = {k: round(n / len(L), 2) for k, n in collections.Counter(v).most_common()}
        out.setdefault(kit, {})[d] = e
    return out
