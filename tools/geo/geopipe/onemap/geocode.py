"""Forward geocoding for address-only records that teammates could not place."""
import csv, glob, gzip, json, math, os, re, tarfile
from collections import defaultdict

from ..common import r2
from ..frame import to_xz
from . import addr
from .client import ApiError, Budget
from .points import from_search, pick

HDB_INFO = ("hdb_info", "hdb_property_information", "d_17f5382f26140b1fdae0ba2ef6239d2f")
HDB_FP = ("hdb_footprints", "hdb_existing_building", "d_16b157c52ed637edd6ba1232e026258d")


def find_raw(raw_root, names):
    """Bytes of a teammate's cached download, loose or inside a tar archive. Never downloads."""
    if not raw_root:
        return None
    for path in sorted(glob.glob(os.path.join(raw_root, "**", "*"), recursive=True)):
        base = os.path.basename(path)
        if ".meta." in base or not os.path.isfile(path):
            continue
        if base.startswith(names) and re.search(r"\.(csv|geojson|json)(\.gz)?$", base):
            raw = open(path, "rb").read()
            return gzip.decompress(raw) if base.endswith(".gz") else raw
        if re.search(r"\.tar(\.gz)?$", base):
            with tarfile.open(path) as t:
                for m in t.getmembers():
                    mb = os.path.basename(m.name)
                    if m.isfile() and mb.startswith(names) and ".meta." not in mb:
                        raw = t.extractfile(m).read()
                        return gzip.decompress(raw) if mb.endswith(".gz") else raw
    return None


def _hint(code, road):
    """HDB street codes usually start with the street's first two letters (HOA09 = Hougang Avenue 9)."""
    return code[:2] == road[:2]


def hdb_uncovered(raw_root, cov):
    """HDB Property Information rows near the area with no footprint. Returns [(query, ref, attrs)]."""
    info, fp = find_raw(raw_root, HDB_INFO), find_raw(raw_root, HDB_FP)
    if not info or not fp:
        return [], {"hdb": "not found in raw cache"}
    rows = list(csv.DictReader(info.decode("utf-8-sig").splitlines()))
    blocks, towns, pos, code_blocks = defaultdict(set), {}, {}, defaultdict(set)
    for r in rows:
        st = addr.street(r["street"])
        blocks[st].add(addr.block(r["blk_no"]))
        towns[st] = r["bldg_contract_town"]
    near = cov.grow(1000)
    for f in json.loads(fp)["features"]:
        p = f["properties"]
        code, b = p.get("ST_COD"), addr.block(p.get("BLK_NO"))
        if not code or not f.get("geometry"):
            continue
        code_blocks[code].add(b)
        c = f["geometry"]["coordinates"]
        while isinstance(c[0][0], list):
            c = c[0]
        pos.setdefault(code, []).append(to_xz(*c[0][:2]))
    # Assign every code to the street with the best block-set overlap.
    by_block = defaultdict(set)
    for st, bs in blocks.items():
        for b in bs:
            by_block[b].add(st)
    pairs = []
    for code, bs in code_blocks.items():
        votes = defaultdict(int)
        for b in bs:
            for st in by_block[b]:
                votes[st] += 1
        for st, v in votes.items():
            pairs.append((v / len(bs | blocks[st]) + (0.15 if _hint(code, st) else 0), v, code, st))
    mapping, taken = {}, {}
    for score, v, code, st in sorted(pairs, reverse=True):
        if score < 0.5:
            break
        if code not in mapping and st not in taken:
            mapping[code], taken[st] = st, code
    local = {st for code, st in mapping.items() if any(near.contains(*q) for q in pos[code])}
    local_towns = {towns[st] for st in local}
    unmatched = sum(1 for r in rows if addr.street(r["street"]) not in taken
                    or addr.block(r["blk_no"]) not in code_blocks[taken[addr.street(r["street"])]])
    out = []
    for r in rows:
        st, b = addr.street(r["street"]), addr.block(r["blk_no"])
        if st in taken:
            if st not in local or b in code_blocks[taken[st]]:
                continue
        elif towns[st] not in local_towns:
            continue
        out.append((f"{b} {st}", {"dataset": "hdb-property-information", "datasetId": "d_17f5382f26140b1fdae0ba2ef6239d2f",
                                  "key": f"{r['blk_no']} {r['street']}",
                                  "attrs": {"storeys": int(r["max_floor_lvl"]), "year": int(r["year_completed"])}}))
    return out, {"hdbRowsWithoutFootprintNationally": unmatched, "hdbStreetsNearArea": len(local), "hdbCandidates": len(out)}


def extra_queries(paths):
    """Teammate request files: JSON list or CSV with a `query` (or `address`) field."""
    out = []
    for path in paths:
        if path.endswith(".csv"):
            rows = list(csv.DictReader(open(path, encoding="utf-8-sig")))
        else:
            rows = json.load(open(path, encoding="utf-8"))
            rows = rows.get("items", []) if isinstance(rows, dict) else rows
        for r in rows:
            r = {"query": r} if isinstance(r, str) else r
            q = r.get("query") or r.get("postcode") or r.get("address")
            if q:
                out.append((str(q), {"dataset": r.get("dataset") or os.path.basename(path), "key": str(r.get("id") or q)}))
    return out


def discover(raw_root):
    return sorted(glob.glob(os.path.join(raw_root, "*", "geocode-requests*.csv")) +
                  glob.glob(os.path.join(raw_root, "*", "geocode-requests*.json"))) if raw_root else []


def resolve(client, pool, key):
    """(rec, confidence, method) or None."""
    is_pc = bool(re.fullmatch(r"\d{6}", key))
    b, st = ("", "") if is_pc else addr.split_key(key)
    if not is_pc and not b:
        return None
    hits = pool.by_pc.get(key) if is_pc else pool.by_addr.get((b, st))
    if not hits:
        try:
            recs = [r for r in map(from_search, client.search(key)["r"]) if r]
        except ApiError:
            return None
        hits = [r for r in recs if (r.pc == key if is_pc else (r.block, r.road) == (b, st))]
        if not hits:
            return None
        for r in hits:
            pool.add(r)
    r = pick(hits)
    spread = max(math.dist(r.xz, q.xz) for q in hits)
    return r, (0.97 if spread < 50 else 0.8), f"onemap-{r.method}-{'postcode' if is_pc else 'address'}"


def geocode(client, pool, queries, cov, index):
    grouped = {}
    for q, ref in queries:
        grouped.setdefault(q if ref["dataset"] == "hdb-property-information" else addr.normalize(q), []).append(ref)
    items, stats = {}, {"queries": len(grouped), "unresolved": [], "outside": 0, "skipped": 0}
    dead = set()
    for key in sorted(grouped):
        refs = sorted(grouped[key], key=lambda r: (r["dataset"], r["key"]))
        st = addr.split_key(key)[1]
        if st in dead and all(r["dataset"].startswith("hdb") for r in refs):
            stats["outside"] += 1
            continue
        try:
            res = resolve(client, pool, key)
        except Budget:
            stats["skipped"] += 1
            continue
        if not res:
            stats["unresolved"].append(key)
            continue
        r, conf, method = res
        if not cov.contains(r.x, r.z):
            stats["outside"] += 1
            if st and not cov.grow(1500).contains(r.x, r.z):
                dead.add(st)
            continue
        items[key] = {"id": "geo-" + re.sub(r"[^a-z0-9]+", "-", key.lower()), "query": key, "x": r2(r.x), "z": r2(r.z),
                      "postcode": r.pc, "confidence": conf, "method": method,
                      "address": addr.v0_address(r.block or None, addr.street_title(r.road), r.pc),
                      "name": addr.title(r.name), "buildingId": index.locate(r.x, r.z)[0],
                      "refs": refs, "source": "onemap"}
    return items, stats
