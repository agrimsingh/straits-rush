"""Cached downloads: Overture places, data.gov.sg, Wikidata, optional LTA passenger volumes."""
import csv, gzip, hashlib, io, json, os, re, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

import duckdb

from ..frame import AREAS

UA = {"User-Agent": "geopipe-places/1.0 (offline city data pipeline)"}
DGS_OPEN = "https://api-open.data.gov.sg/v1/public/api/datasets"
DGS_META = "https://api-production.data.gov.sg/v2/public/api/datasets"
OVT_BUCKET = "overturemaps-us-west-2"


def http(url, data=None, headers=None, tries=6, timeout=120):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            code = getattr(e, "code", None)
            if code in (400, 401, 403, 404) or i == tries - 1:
                raise
            time.sleep(4 * (i + 1) * (2 if code == 429 else 1))


def cache_box(cov, pad=300):
    """One shared download box for anything inside `wide`, otherwise the coverage itself."""
    w = AREAS["wide"].grow(200).snap().grow(pad)
    c = cov.grow(pad)
    if w.contains(c.min_x, c.min_z) and w.contains(c.max_x, c.max_z):
        return "wide", w.lonlat_bbox()
    return f"{cov.name}_{int(c.min_x)}_{int(c.min_z)}", c.lonlat_bbox()


# ---------------- Overture
def latest_overture():
    xml = http(f"https://{OVT_BUCKET}.s3.us-west-2.amazonaws.com/?list-type=2&prefix=release/&delimiter=/").decode()
    return sorted(re.findall(r"release/(\d{4}-\d\d-\d\d\.\d+)/", xml))[-1]


def overture(cache, cov):
    key, (w, s, e, n) = cache_box(cov)
    found = sorted(Path(cache).glob(f"overture-places-{key}-*.parquet"))
    if found:
        path = found[-1]
    else:
        rel = latest_overture()
        path = Path(cache) / f"overture-places-{key}-{rel}.parquet"
        print("fetching Overture places", rel)
        c = duckdb.connect()
        c.sql("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
        # Contact columns are reduced to presence flags at download time.
        c.sql(f"""copy (select id, bbox.xmin as lon, bbox.ymin as lat, confidence,
            names."primary" as name, to_json(names.common)::varchar as common, to_json(names.rules)::varchar as rules,
            brand.names."primary" as brand, brand.wikidata as brand_wd,
            addresses[1].freeform as addr, addresses[1].postcode as postcode, addresses[1].country as country,
            operating_status as status, taxonomy."primary" as tax, taxonomy.hierarchy as hier,
            list_distinct([x.dataset for x in sources if x.dataset <> 'Overture']) as datasets,
            coalesce(websites is not null and len(websites) > 0, false) as has_web
            from read_parquet('s3://{OVT_BUCKET}/release/{rel}/theme=places/*/*', hive_partitioning=1)
            where bbox.xmin between {w} and {e} and bbox.ymin between {s} and {n} order by id) to '{path}.part' (format parquet)""")
        os.replace(f"{path}.part", path)
    w, s, e, n = cov.grow(150).lonlat_bbox()
    c = duckdb.connect()
    cur = c.execute(f"select * from read_parquet('{path}') where lon between ? and ? and lat between ? and ? order by id", [w, e, s, n])
    cols = [d[0] for d in cur.description]
    rel = re.search(r"(\d{4}-\d\d-\d\d\.\d+)", path.name).group(1)
    return rel, [dict(zip(cols, r)) for r in cur.fetchall()]


# ---------------- data.gov.sg


def dgs_meta(cache, ds):
    p = Path(cache) / "dgs" / f"{ds}.meta.json"
    if not p.exists():
        p.parent.mkdir(parents=True, exist_ok=True)
        m = json.loads(http(f"{DGS_META}/{ds}/metadata"))["data"]
        m.pop("contactEmails", None)
        p.write_text(json.dumps(m))
    return json.loads(p.read_text())


def dgs_download(ds):
    http(f"{DGS_OPEN}/{ds}/initiate-download")
    for _ in range(20):
        r = json.loads(http(f"{DGS_OPEN}/{ds}/poll-download"))
        url = (r.get("data") or {}).get("url")
        if url:
            return http(url, timeout=300)
        time.sleep(3)
    raise RuntimeError(f"data.gov.sg download not ready: {ds}")


def _parse_description(desc):
    return {k.strip(): v.strip() for k, v in re.findall(r"<th>(.*?)</th>\s*<td>(.*?)</td>", desc or "", re.S)}


def dgs(cache, ds, keep=None, reduce=None):
    """Features [[properties, [lon, lat]]] or CSV rows. Only whitelisted fields reach the cache."""
    p = Path(cache) / "dgs" / f"{ds}.json.gz"
    if p.exists():
        return json.loads(gzip.decompress(p.read_bytes()))
    meta = dgs_meta(cache, ds)
    print("fetching data.gov.sg", meta["name"])
    raw = dgs_download(ds)
    clean = lambda d: {k: d[k] for k in keep if d.get(k) not in (None, "", "na")}
    if meta["format"].upper() == "GEOJSON":
        out = []
        for f in json.loads(raw)["features"]:
            props = dict(f.get("properties") or {})
            if "<th>" in str(props.get("Description", "")):
                props = _parse_description(props["Description"])
            g = f.get("geometry")
            if g and g.get("coordinates"):
                c = g["coordinates"]
                while isinstance(c[0], list):
                    c = c[0]
                out.append([clean(props), [round(c[0], 6), round(c[1], 6)]])
    else:
        out = reduce(list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig", "replace")))))
    tmp = f"{p}.part"
    Path(tmp).write_bytes(gzip.compress(json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode()))
    os.replace(tmp, p)
    time.sleep(5)
    return out


# ---------------- Wikidata
WD_LANGS = ("en", "zh", "zh-hans", "zh-sg", "zh-hant", "ms", "ta")


def wikidata(cache, qids):
    p = Path(cache) / "wikidata.json"
    have = json.loads(p.read_text()) if p.exists() else {}
    need = sorted(q for q in set(qids) if re.fullmatch(r"Q\d+", q or "") and q not in have)
    langs = ", ".join(f'"{l}"' for l in WD_LANGS)
    for i in range(0, len(need), 200):
        chunk = need[i:i + 200]
        vals = " ".join(f"wd:{q}" for q in chunk)
        q = (f"SELECT ?i ?n ?l WHERE {{ VALUES ?i {{ {vals} }} OPTIONAL {{ ?i wikibase:sitelinks ?n }} "
             f"OPTIONAL {{ ?i rdfs:label ?l FILTER(lang(?l) IN ({langs})) }} }}")
        try:
            res = json.loads(http("https://query.wikidata.org/sparql", data=urllib.parse.urlencode({"query": q}).encode(),
                                  headers={"Accept": "application/sparql-results+json"}, tries=3, timeout=60))
        except Exception as e:
            print("wikidata unavailable:", e)
            break
        for qid in chunk:
            have[qid] = {"labels": {}, "sitelinks": 0}
        for b in res["results"]["bindings"]:
            e = have.setdefault(b["i"]["value"].rsplit("/", 1)[1], {"labels": {}, "sitelinks": 0})
            e["sitelinks"] = int(b.get("n", {}).get("value", 0))
            if "l" in b:
                e["labels"][b["l"]["xml:lang"]] = b["l"]["value"]
        p.write_text(json.dumps(have, ensure_ascii=False))
    return have


# ---------------- optional LTA hourly station volumes
def lta_station_volume(cache):
    shared = sorted((Path(cache).resolve().parent / "lta-api").glob("pv-train-*.zip"))
    if shared:
        return shared[-1]
    p = Path(cache) / "lta-pv-train.zip"
    key = os.environ.get("LTA_ACCOUNT_KEY")
    if not p.exists():
        if not key:
            return None
        try:
            r = json.loads(http("https://datamall2.mytransport.sg/ltaodataservice/PV/Train", headers={"AccountKey": key}, tries=2))
            p.write_bytes(http(r["value"][0]["Link"], tries=2))
        except Exception as e:
            print("LTA passenger volume unavailable:", type(e).__name__)
            return None
    return p


def short_hash(s, n=12):
    return hashlib.sha1(s.encode()).hexdigest()[:n]
