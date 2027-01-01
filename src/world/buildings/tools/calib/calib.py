#!/usr/bin/env python3
"""Fits per-building facade overrides from posed reference photos.

  npm run headless -- src/world/buildings/tools/calib/export.ts out/calib/city.json
  calib.py rank                 share of the chase frame each building fills, per track
  calib.py table OUT.csv        every unauthored building, ranked over all tracks
  calib.py crops DIR ids...     crop sheets with suggested colours, for fitting by eye
  calib.py hand                 write hand.json and reused groups as override files
  calib.py kit-priors OUT.json [list]  wall colours of kits without an owner, per district
  calib.py list [--extra N]     list the photos `measure` will read, for the optional segment.py
  calib.py measure [--extra N]  measure every usable view of buildings seen from the routes
  calib.py fit                  combine views and write src/world/buildings/overrides/calib-<track>.json
  calib.py sheet OUT.jpg [ids]  contact sheet of rectified facades and their fits
  calib.py priors OUT.json      per-district priors for buildings without photos
  calib.py score VIEWS.json OUT.json DIR...   colour and contrast error of calibrated facades in renders

Needs numpy and Pillow. Work files live in out/calib (--work). CALIB_INTERNAL points at the studio's internal folder.
"""
import argparse, glob, collections, json, math, multiprocessing, os, sys

import numpy as np
from PIL import Image, ImageDraw

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fit as F
import hand as H
import measure as M
import score as S
from scene import INTERNAL, REFS, City, chase_cams, dist_to_line, jlines, jload, load_refs, posed

HERE = os.path.dirname(os.path.abspath(__file__))
OVERRIDES = os.path.normpath(os.path.join(HERE, "..", "..", "overrides"))
G = {}
RANK_FAR = 3500.0  # far enough for the skyline across the bay


def save(path, d, indent=None):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path + ".tmp", "w") as f:
        json.dump(d, f, indent=indent, separators=(",", ":") if indent is None else None)
    os.replace(path + ".tmp", path)


def pool(fn, items, chunk=4):
    n = min(6, os.cpu_count() or 2)
    if n < 2 or len(items) < 8:
        return [fn(x) for x in items]
    with multiprocessing.get_context("fork").Pool(n) as p:
        return list(p.imap(fn, items, chunksize=chunk))


def _rank(cam):
    C = G["city"]
    hit, dep = C.cast(cam, 160, RANK_FAR)
    o = C.owners(hit)
    u, inv, n = np.unique(o[o >= 0], return_inverse=True, return_counts=True)
    d = np.bincount(inv, dep[o >= 0], len(u)) / np.maximum(n, 1)
    return {int(i): (float(k) / o.size, float(m)) for i, k, m in zip(u, n, d)}


def stretches():
    p = os.path.join(INTERNAL, "studio/guides/stretches.json")
    return jload(p) if os.path.exists(p) else []


def stretch_of(b, S):
    for s in S:
        if dist_to_line([b["c"]], s["line"])[0] < s.get("halfWidth", 60):
            return s["id"]
    return None


def rank(C, work):
    G["city"] = C
    out = {}
    for t in jload(os.path.join(INTERNAL, "studio/guides/tracks-centrelines.json"))["tracks"]:
        cams = chase_cams(t)
        acc, far, best = collections.Counter(), collections.Counter(), {}
        for (s, _), r in zip(cams, pool(_rank, [c for _, c in cams])):
            for i, (v, d) in r.items():
                acc[i] += v / len(cams); far[i] += v * d / len(cams)
                if v > best.get(i, (0, 0))[0]:
                    best[i] = (v, s)
        # [mean share of the chase frame, metres along at the peak, peak share, mean distance]
        out[t["id"]] = {C.b[i]["id"]: [round(v, 7), best[i][1], round(best[i][0], 4), round(far[i] / v)] for i, v in acc.most_common()}
        free = sum(v for i, v in acc.items() if not C.b[i].get("skip"))
        print(f"{t['id']}: buildings fill {sum(acc.values()):.0%} of the chase frame, {free / max(sum(acc.values()), 1e-9):.0%} of that unfitted")
    save(os.path.join(work, "rank.json"), out)


def usable(r):
    tags = r.get("tags") or []
    return posed(r) and "internal-only" not in tags and "construction" not in tags and "older" not in tags and r.get("kind") not in ("interior", "detail", "aerial")


def views_for(C, refs, ids, per=6):
    by = collections.defaultdict(list)
    for e in jlines(os.path.join(REFS, "building-views.jsonl")):
        r = refs.get(e["id"])
        if e["buildingId"] in ids and r and usable(r) and e["angleDeg"] <= 68 and e["share"] >= 0.03:
            by[e["buildingId"]].append(e)
    jobs = collections.defaultdict(list)
    for bid, es in by.items():
        day = [e for e in es if "night" not in e["views"] and refs[e["id"]].get("timeOfDay") not in ("night", "dusk", "dawn")]
        night = [e for e in es if refs[e["id"]].get("timeOfDay") == "night"]
        # at most two frames from one drive, so that views are independent
        seq, n = collections.Counter(), 0
        for e in sorted(day, key=lambda e: -e["score"]):
            q = refs[e["id"]].get("sequenceId") or e["id"]
            if seq[q] >= 2 or n >= per: continue
            seq[q] += 1; n += 1
            jobs[e["id"]].append((bid, False))
        for e in sorted(night, key=lambda e: -e["score"])[:2]:
            jobs[e["id"]].append((bid, True))
    return sorted(jobs.items())


def groups(b):
    """Part groups measured apart: the main kit, and a podium handed to another kit."""
    if not any("p" in q for q in b["parts"]):
        return [(None, None, b["p"])]
    own = [j for j, q in enumerate(b["parts"]) if "p" not in q]
    other = collections.defaultdict(list)
    for j, q in enumerate(b["parts"]):
        if "p" in q:
            other[q["p"]["kit"]].append(j)
    out = [(None, own, b["p"])] if own else []
    for kit, js in other.items():
        out.append((kit, js, b["parts"][js[0]]["p"]))
    return out


def _measure(job):
    C, refs = G["city"], G["refs"]
    rid, todo = job
    try:
        ph = M.Photo(C, refs[rid])
    except OSError:
        return []
    res = []
    for bid, night in todo:
        i = C.index[bid]
        if night:
            m = M.measure_night(ph, i)
            if m: res.append(dict(m, id=bid, night=True))
            continue
        for kit, want, p in groups(C.b[i]):
            m = M.measure(ph, i, p, want)
            if m:
                r = refs[rid]
                res.append(dict(m, id=bid, group=kit, exact=r.get("poseConfidence") == "exact", year=str(r.get("date") or "")[:4], seq=str(r.get("sequenceId") or rid)))
    return res


def run_measure(C, work, extra, only_list=False):
    refs = load_refs()
    G["city"], G["refs"] = C, refs
    R = jload(os.path.join(work, "rank.json"))
    held = F.held()
    ids = {k for r in R.values() for k, (v, *_) in r.items() if v > F.MIN_SHARE and not C.b[C.index[k]].get("skip") and k not in held}
    jobs = dict(views_for(C, refs, ids))
    # hand-fitted buildings teach the colour mapping and feed the priors
    for rid, todo in views_for(C, refs, {b["id"] for b in C.b if b.get("skip") == "fitted"} | (held & set(C.index)), 3):
        jobs.setdefault(rid, []).extend(t for t in todo if not t[1])
    if extra:
        # more buildings elsewhere, spread over districts and kits, to learn priors from
        cover = collections.Counter(e["buildingId"] for e in jlines(os.path.join(REFS, "building-views.jsonl")) if e["share"] > 0.05 and "night" not in e["views"])
        cells = collections.defaultdict(list)
        for k, n in cover.most_common():
            b = C.b[C.index[k]] if k in C.index else None
            if b and n >= 2 and k not in ids and k not in held and not b.get("skip"): cells[(b["district"], b["p"]["kit"])].append(k)
        more = [c[i] for i in range(50) for c in cells.values() if i < len(c)][:extra]
        for rid, todo in views_for(C, refs, set(more), 3):
            jobs.setdefault(rid, []).extend(t for t in todo if not t[1])
    jobs = sorted(jobs.items())
    print(f"{len(jobs)} photos", flush=True)
    save(os.path.join(work, "photos.json"), {rid: os.path.abspath(os.path.join(REFS, refs[rid]["file"])) for rid, todo in jobs if not all(n for _, n in todo)})
    if only_list: return
    res = [m for r in pool(_measure, jobs) for m in r]
    save(os.path.join(work, "measure.json"), res)
    print(f"{len(res)} measurements of {len({m['id'] for m in res})} buildings")


def _tile(a):
    C, refs = G["city"], G["refs"]
    bid, m = a
    i = C.index[bid]
    for kit, want, p in groups(C.b[i]):
        if kit == m.get("group"):
            return M.measure(M.Photo(C, refs[m["ref"]]), i, p, want, keep=True)


def sheet(C, work, out, ids):
    fits = jload(os.path.join(work, "fits.json"))
    meas = {}
    for m in jload(os.path.join(work, "measure.json")):
        if not m.get("night"): meas[(m["id"], m["ref"], m.get("group"))] = m
    ids = ids or [k for k, f in fits.items() if f.get("track")][:24]
    todo = []
    for k in ids:
        f = fits[k]
        for ref in f["refs"][:2]:
            todo.append((k, meas[(k, ref, f.get("group"))]))
    G["city"], G["refs"] = C, load_refs()
    tiles = dict(zip([(k, m["ref"]) for k, m in todo], pool(_tile, todo, 1)))
    TW, TH, N = 400, 250, 3
    S = Image.new("RGB", (TW * N, TH * math.ceil(len(ids) / N)), (30, 30, 30))
    d = ImageDraw.Draw(S)
    for n, k in enumerate(ids):
        f, b = fits[k], C.b[C.index[k]]
        x, y = n % N * TW, n // N * TH
        for j, ref in enumerate(f["refs"][:2]):
            t = tiles.get((k, ref))
            if not t: continue
            im = t["_img"].copy(); im[~t["_mask"]] *= 0.35
            im = Image.fromarray(im.astype(np.uint8)); im.thumbnail((196, 170))
            S.paste(im, (x + 2 + j * 198, y + 2))
        o, p = f["o"], b["p"]
        for j, key in enumerate(("wall", "trim", "glass")):
            d.rectangle([x + 4 + j * 70, y + 176, x + 34 + j * 70, y + 200], fill=p[key])
            if key in o: d.rectangle([x + 36 + j * 70, y + 176, x + 66 + j * 70, y + 200], fill=o[key])
        d.text((x + 216, y + 176), f"{k} c{o.get('conf', '-')} n{len(f['refs'])}", fill="white")
        d.text((x + 216, y + 190), f"{p['kit']}/{p['style']} {(b.get('name') or '')[:12]}", fill="white")
        d.text((x + 4, y + 204), f"{p['pattern']}>{o.get('pattern', '=')} {p['mat']}>{o.get('mat', '=')} bay {p['bay']}>{o.get('bay', '=')} fl {p['floor']}>{o.get('floor', '=')}", fill="white")
        d.text((x + 4, y + 218), f"win {p['win']}>{o.get('win', '=')} base {o.get('base', '=')} {f.get('why', '')}", fill="white")
        d.text((x + 4, y + 232), f.get("note", "")[:64], fill=(180, 180, 180))
    S.save(out, quality=85)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["rank", "table", "crops", "hand", "list", "measure", "fit", "sheet", "priors", "kit-priors", "score"])
    ap.add_argument("args", nargs="*")
    ap.add_argument("--work", default="out/calib")
    ap.add_argument("--extra", type=int, default=0, help="also measure this many buildings away from the routes, for priors")
    ap.add_argument("--stretches", action="store_true", help="also fit buildings inside lookdev stretches")
    ap.add_argument("--out", default=OVERRIDES)
    a = ap.parse_args()
    C = City(os.path.join(a.work, "city.json"))
    if os.path.isdir(os.path.join(a.work, "seg")): M.SEG = os.path.join(a.work, "seg")
    if a.cmd == "rank": rank(C, a.work)
    elif a.cmd in ("list", "measure"): run_measure(C, a.work, a.extra, a.cmd == "list")
    elif a.cmd == "fit" and a.out == OVERRIDES and os.path.exists(os.path.join(HERE, "hand.json")): sys.exit("hand.json is in use: pass --out DIR to write automatic fits elsewhere")
    elif a.cmd == "fit": F.run(C, a.work, a.out, a.stretches, groups, lambda b, S=stretches(): stretch_of(b, S), save)
    elif a.cmd == "sheet": sheet(C, a.work, a.args[0], a.args[1:])
    elif a.cmd == "table": H.write_table(C, a.work, a.args[0], lambda b, S=stretches(): stretch_of(b, S))
    elif a.cmd == "crops": H.crops(C, a.args[0], a.args[1:], pool)
    elif a.cmd == "hand": H.write_hand(C, a.work, a.out, lambda b, S=stretches(): stretch_of(b, S))
    elif a.cmd == "kit-priors":
        refs = load_refs(); G["city"], G["refs"] = C, refs
        jobs = [(rid, [t for t in todo if not t[1]]) for rid, todo in views_for(C, refs, H.prior_sample(C), 4)]
        jobs = [j for j in jobs if j[1]]
        ph = os.path.join(a.work, "photos.json")
        save(ph, {**(jload(ph) if os.path.exists(ph) else {}), **{rid: os.path.abspath(os.path.join(REFS, refs[rid]["file"])) for rid, _ in jobs}})
        print(f"{len(jobs)} photos", flush=True)
        if "list" in a.args: return
        save(os.path.join(a.work, "measure-priors.json"), [m for r in pool(_measure, jobs) for m in r])
        save(a.args[0], H.kit_priors(C, a.work), 1)
    elif a.cmd == "priors": save(a.args[0], F.priors(C, a.work), 1)
    elif a.cmd == "score":
        ids = [k for f in sorted(glob.glob(os.path.join(a.out, "calib-*.json"))) for k in jload(f)["buildings"]]
        S.run(C, a.args[0], ids, a.args[2:], a.args[1])


if __name__ == "__main__":
    main()
