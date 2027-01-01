"""On-disk cache of raw LTA DataMall downloads, with `index.json` and stage markers.

Helpers that consume the cache only need `Cache`: `Cache(dir).load("bus-stops")`.
"""
import csv
import datetime
import gzip
import hashlib
import io
import json
import os
import shutil
import zipfile
from pathlib import Path

from ..common import read_json

SGT = datetime.timezone(datetime.timedelta(hours=8), "SGT")
SCHEMA = "geo.lta-api-cache"
SCHEMA_VERSION = 1
GUIDE_URL = "https://datamall.lta.gov.sg/content/dam/datamall/datasets/LTA_DataMall_API_User_Guide.pdf"
GUIDE_VERSION = "6.11"
LICENCE = "Singapore Open Data Licence version 1.0"
LICENCE_URL = "https://data.gov.sg/open-data-licence"


def now():
    return datetime.datetime.now(SGT)


def stamp(t=None):
    return (t or now()).astimezone(SGT).isoformat(timespec="seconds")


def credit(date, what="LTA DataMall transport datasets"):
    return (f"Contains information from {what} accessed on {date} from LTA DataMall (Land Transport Authority) "
            f"which is made available under the terms of the {LICENCE} {LICENCE_URL}")


def gzip_json(obj):
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", mtime=0) as f:
        f.write(raw)
    return raw, buf.getvalue()


def count_records(body):
    """Number of leaf records in one API response body."""
    if isinstance(body, list):
        return len(body)
    if not isinstance(body, dict):
        return 0
    if "Services" in body:
        return len(body["Services"] or [])
    v = body.get("value", body)
    if isinstance(v, dict):
        lists = [x for x in v.values() if isinstance(x, list)]
        return len(max(lists, key=len)) if lists else (1 if v else 0)
    if not isinstance(v, list):
        return 0
    v = [r for r in v if r is not None]
    if v and isinstance(v[0], dict) and "Stations" in v[0]:  # PCDForecast
        return sum(len(s.get("Interval") or []) for d in v for s in d.get("Stations") or [])
    return len(v)


def inspect_zip(path, leaks):
    """Validate a zip without extracting it. Returns per-member row counts."""
    members = {}
    with zipfile.ZipFile(path) as z:
        for info in z.infolist():
            if info.is_dir():
                continue
            with z.open(info) as f:
                rows, tail, last = 0, b"", b"\n"
                while chunk := f.read(4 << 20):
                    if leaks(tail + chunk):
                        raise ValueError("archive member contains secret-like content")
                    tail, last = chunk[-256:], chunk[-1:]
                    rows += chunk.count(b"\n")
            if last != b"\n":
                rows += 1
            tabular = info.filename.lower().endswith((".csv", ".txt"))
            members[info.filename] = {"bytes": info.file_size, "records": max(rows - 1, 0) if tabular else None}
    if not members:
        raise ValueError("empty archive")
    return members


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(1 << 20):
            h.update(chunk)
    return h.hexdigest()


def put_bytes(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def put_file(path, src):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.tmp")
    shutil.copyfile(src, tmp)
    os.replace(tmp, path)


class Cache:
    def __init__(self, root):
        self.root = Path(root)
        self.index_path = self.root / "index.json"
        if self.index_path.exists():
            self.index = read_json(self.index_path)
        else:
            self.index = {"schema": SCHEMA, "schemaVersion": SCHEMA_VERSION, "source": "LTA DataMall",
                          "guide": {"version": GUIDE_VERSION, "url": GUIDE_URL},
                          "licence": LICENCE, "licenceUrl": LICENCE_URL, "attribution": None,
                          "updatedAt": None, "stages": {}, "entries": {}}

    @property
    def entries(self):
        return self.index["entries"]

    # ---- reading ----
    def ok(self, dataset=None):
        return [e for e in self.entries.values()
                if e.get("status") == "ok" and (dataset is None or e["dataset"] == dataset)
                and (self.root / e["file"]).exists()]

    def entry(self, key):
        """Entry by id, or the latest good entry of a dataset."""
        e = self.entries.get(key)
        if e and e.get("status") == "ok" and (self.root / e["file"]).exists():
            return e
        found = sorted(self.ok(key), key=lambda e: e["capturedAt"])
        if not found:
            raise KeyError(f"{key} is not cached")
        return found[-1]

    def path(self, key):
        return self.root / self.entry(key)["file"]

    def load(self, key):
        with gzip.open(self.path(key), "rt", encoding="utf-8-sig") as f:
            return json.load(f)

    def records(self, key):
        """Record list of a `json.gz` entry (`traffic-flow` spells it `Value`)."""
        body = self.load(key)
        if isinstance(body, list):
            return body
        return body["value"] if "value" in body else body["Value"]

    def rows(self, key, member=None):
        """Stream CSV rows (dicts) from a cached zip, e.g. rows('gtfs-train', 'stops.txt')."""
        with zipfile.ZipFile(self.path(key)) as z:
            names = [n for n in z.namelist() if not n.endswith("/")
                     and (member is None or os.path.basename(n) == member)]
            if not names:
                raise KeyError(f"{member} not in {key}")
            for n in names:
                with z.open(n) as f:
                    for r in csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig", newline=""), skipinitialspace=True):
                        yield {k.strip(): (v.strip() if isinstance(v, str) else v) for k, v in r.items() if k}

    # ---- writing ----
    def save(self):
        self.index["updatedAt"] = stamp()
        dates = sorted({e["capturedAt"][:10] for e in self.ok()})
        if dates:
            self.index["attribution"] = credit(dates[0] if len(dates) == 1 else f"{dates[0]} to {dates[-1]}")
        put_bytes(self.index_path, json.dumps(self.index, ensure_ascii=False, indent=1).encode() + b"\n")

    def add(self, entry):
        old = self.entries.get(entry["id"])
        self.entries[entry["id"]] = entry
        self.save()
        if old and old.get("file") and old["file"] != entry.get("file"):
            (self.root / old["file"]).unlink(missing_ok=True)

    def drop(self, entry_id):
        old = self.entries.pop(entry_id, None)
        if old:
            self.save()
            if old.get("file"):
                (self.root / old["file"]).unlink(missing_ok=True)

    def mark(self, name, stage, ids):
        missing = [i for i in ids if self.entries.get(i, {}).get("status") != "ok"]
        info = {"marker": name, "readyAt": stamp(), "entries": ids, "missing": missing}
        self.index["stages"][stage] = info
        self.save()
        put_bytes(self.root / name, json.dumps({**info, "stage": stage}, indent=1).encode() + b"\n")
        return info
