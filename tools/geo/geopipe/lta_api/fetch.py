"""Staged, resumable download of LTA DataMall datasets into a Cache."""
from datetime import datetime
import gzip
import json
import re
import tempfile
import time
import zipfile
from collections import Counter
from pathlib import Path

from . import cache as C
from .client import AuthError, FileClient, LtaError, full_url, link_name
from .select import cover_circles, select_stops, stop_weights

TRAIN_LINES = ["CCL", "CEL", "CGL", "DTL", "EWL", "NEL", "NSL", "BPL", "SLRT", "PLRT", "TEL"]
MARKERS = {"transit": "TRANSIT_READY", "bulk": "BULK_READY", "samples": "DONE"}
PHONE = re.compile(r"(?<!\d)(?:\+?65[\s-]*)?[3689]\d{3}[\s-]?\d{4}(?!\d)")

# (id, endpoint, title, kind)
TRANSIT = [
    ("gtfs-train", "GTFSScheduleTrain", "GTFS Schedule (Train)", "file"),
    ("bus-stops", "BusStops", "Bus Stops", "pages"),
    ("bus-services", "BusServices", "Bus Services", "pages"),
    ("bus-routes", "BusRoutes", "Bus Routes", "pages"),
    ("pv-train", "PV/Train", "Passenger Volume by Train Stations", "monthly"),
    ("pv-bus", "PV/Bus", "Passenger Volume by Bus Stops", "monthly"),
]
BULK = [
    ("pv-odtrain", "PV/ODTrain", "Passenger Volume by Origin Destination Train Stations", "monthly"),
    ("pv-odbus", "PV/ODBus", "Passenger Volume by Origin Destination Bus Stops", "monthly"),
    ("traffic-flow", "TrafficFlow", "Traffic Flow", "file"),
    ("road-works", "RoadWorks", "Approved Road Works", "contact"),
    ("road-openings", "RoadOpenings", "Planned Road Openings", "contact"),
    ("vms", "VMS", "VMS / EMAS", "pages"),
    ("planned-bus-routes", "PlannedBusRoutes", "Planned Bus Routes", "pages"),
    ("taxi-stands", "TaxiStands", "Taxi Stands", "pages"),
    ("bicycle-parking", "v3/BicycleParking", "Bicycle Parking", "circles"),
]
NOTES = {"planned-bus-routes": "LTA embargo: do not release any record before its EffectiveDate."}


def log(msg):
    print(f"[{C.now():%H:%M:%S}] {msg}", flush=True)


def months_back(t, n):
    y, m = t.year, t.month
    out = []
    for _ in range(n):
        y, m = (y, m - 1) if m > 1 else (y - 1, 12)
        out.append(f"{y}{m:02d}")
    return out


class Fetcher:
    def __init__(self, cache, api, area, files=None, refresh=False, rounds=3, span=600, stops=40,
                 month=None, lookback=6, log=log, sleep=time.sleep, clock=time.monotonic):
        self.cache, self.api, self.area = cache, api, area
        self.files = files or FileClient(log=log)
        self.refresh, self.rounds, self.span, self.nstops = refresh, rounds, span, stops
        self.month, self.lookback = month, lookback
        self.log, self.sleep, self.clock = log, sleep, clock
        self._authed = False

    # ---- plumbing ----
    def _have(self, eid):
        e = self.cache.entries.get(eid)
        return (not self.refresh and e is not None and e.get("status") == "ok"
                and (self.cache.root / e["file"]).exists())

    def _store(self, e, rel, t0, records, **extra):
        path = self.cache.root / rel
        e = {**e, "params": e.get("params", {}), **extra, "status": "ok", "file": rel,
             "capturedAt": C.stamp(t0), "finishedAt": C.stamp(), "weekday": f"{t0:%A}",
             "bytes": path.stat().st_size, "sha256": C.sha256(path), "records": records}
        if e["dataset"] in NOTES:
            e["note"] = NOTES[e["dataset"]]
        if self.api.leaks(json.dumps(e).encode()):
            path.unlink(missing_ok=True)
            raise LtaError("refused to index secret-like content")
        self.cache.add(e)
        self.log(f"ok   {e['id']}: {records} records, {e['bytes'] / 1e6:.2f} MB -> {rel}")
        return e

    def _store_json(self, e, rel, t0, obj, records, **extra):
        raw, gz = C.gzip_json(obj)
        if self.api.leaks(raw):
            raise LtaError("refused to cache secret-like content")
        C.put_bytes(self.cache.root / rel, gz)
        return self._store(e, rel, t0, records, rawBytes=len(raw), **extra)

    def _guard(self, e, fn):
        if self._have(e["id"]):
            self.log(f"kept {e['id']}")
            return e["id"]
        try:
            fn(e)
            self._authed = True
            return e["id"]
        except AuthError:
            if not self._authed:
                raise
            reason = "HTTP 401 for this endpoint"
        except LtaError as err:
            reason = self.api.scrub(err)
        except (ValueError, KeyError, TypeError, OSError, zipfile.BadZipFile, EOFError) as err:
            reason = f"{type(err).__name__}: {self.api.scrub(err)}"
        self.log(f"SKIP {e['id']}: {reason}")
        old = self.cache.entries.get(e["id"])
        if old and old.get("status") == "ok":
            self.cache.add({**old, "lastError": reason, "lastErrorAt": C.stamp()})
        else:
            self.cache.add({**e, "params": e.get("params", {}), "status": "skipped",
                            "attemptedAt": C.stamp(), "reason": reason})
        return e["id"]

    @staticmethod
    def _entry(stage, dataset, ep, title, fmt, eid=None, **extra):
        return {"id": eid or dataset, "dataset": dataset, "title": title, "stage": stage,
                "endpoint": full_url(ep), "format": fmt, **extra}

    # ---- static fetchers ----
    def _pages(self, ep, scrub_contacts=False):
        def run(e):
            t0 = C.now()
            body, pages = self.api.get_all(ep)
            extra = {"pages": pages}
            if scrub_contacts:
                hits = 0
                for r in body["value"]:
                    if isinstance(r.get("Other"), str):
                        r["Other"], n = PHONE.subn("[redacted]", r["Other"])
                        hits += n
                extra.update(redacted="phone numbers in `Other` replaced", redactedCount=hits)
            self._store_json(e, f"{e['id']}.json.gz", t0, body, C.count_records(body), **extra)
        return run

    def _download(self, e, links, params, t0, infix="", **extra):
        if len(links) > 1:
            raise LtaError(f"expected one download link, got {len(links)}")
        url, meta = links[0]
        name = link_name(url)
        with tempfile.TemporaryDirectory(prefix="lta-api-") as work:
            tmp = self.files.fetch(url, Path(work) / "download.part")
            extra = {**extra, "params": params, "sourceName": name}
            if meta:
                extra["sourceMeta"] = meta
            if zipfile.is_zipfile(tmp):
                members = C.inspect_zip(tmp, self.api.leaks)
                e = {**e, "format": "zip"}
                rel = f"{e['id']}{infix}.zip"
                C.put_file(self.cache.root / rel, tmp)
                total = sum(m["records"] or 0 for m in members.values())
                return self._store(e, rel, t0, total, members=members, rawBytes=sum(m["bytes"] for m in members.values()), **extra)
            raw = tmp.read_bytes()
            if raw[:2] == b"\x1f\x8b":
                gz, raw = raw, gzip.decompress(raw)
            else:
                gz = gzip.compress(raw, mtime=0)
            if self.api.leaks(raw):
                raise LtaError("refused to cache secret-like content")
            body = json.loads(raw.decode("utf-8-sig"))
            if isinstance(body, dict):
                extra["sourceMeta"] = {**meta, **{k: v for k, v in body.items()
                                                  if k != "value" and not isinstance(v, (list, dict))}}
            rel = f"{e['id']}{infix}.json.gz"
            C.put_bytes(self.cache.root / rel, gz)
            return self._store({**e, "format": "json.gz"}, rel, t0, C.count_records(body), rawBytes=len(raw), **extra)

    def _file(self, ep):
        def run(e):
            t0 = C.now()
            links = self.api.links(ep)
            if not links:
                raise LtaError(f"{ep}: no download link returned")
            self._download(e, links, {}, t0)
        return run

    def _monthly(self, ep):
        def run(e):
            t0 = C.now()
            months = [self.month] if self.month else [None, *months_back(t0, self.lookback)]
            tried, last = [], "no month tried"
            for m in months:
                params = {"Date": m} if m else {}
                try:
                    links = self.api.links(ep, params, retries=1 if m else None)
                    if not links:
                        raise LtaError(f"{ep}: no download link returned")
                    found = re.search(r"(20\d{2}(?:0[1-9]|1[0-2]))", link_name(links[0][0]))
                    month = m or (found.group(1) if found else None)
                    self._download(e, links, params, t0, infix=f"-{month}" if month else "",
                                   month=month, triedMonths=tried)
                    return
                except AuthError:
                    raise
                except LtaError as err:
                    tried.append(m or "default")
                    last = self.api.scrub(err)
            raise LtaError(f"no month available (tried {', '.join(tried)}); last error: {last}")
        return run

    def _bundle(self, e, ep, queries, rel, min_ok=1, **extra):
        """Several single-call queries stored side by side, each with its own capture time."""
        t0 = C.now()
        out, failed, streak = [], [], 0
        for q in queries:
            at = C.stamp()
            try:
                body = self.api.get(ep, q, retries=3)
            except AuthError:
                raise
            except LtaError as err:
                failed.append({"params": q, "reason": self.api.scrub(err)})
                streak += 1
                if streak >= 5:
                    raise LtaError(f"{ep}: five consecutive failures; last: {err}") from None
                continue
            streak = 0
            out.append({"params": q, "capturedAt": at, "body": body})
        if len(out) < min_ok:
            raise LtaError(f"{ep}: only {len(out)} of {len(queries)} queries succeeded")
        if failed:
            extra["failedQueries"] = failed
        return self._store_json(e, rel, t0, {"responses": out}, sum(C.count_records(r["body"]) for r in out),
                                params={"queries": [r["params"] for r in out]}, responses=len(out), **extra)

    def _circles(self, ep):
        def run(e):
            cov = self.area.grow(200).snap()
            qs = [{"Lat": la, "Long": lo, "Dist": r} for la, lo, r in cover_circles(cov)]
            self._bundle(e, ep, qs, f"{e['id']}.json.gz", min_ok=len(qs), coverage=cov.to_json(),
                         note="Circles overlap and reach beyond `coverage`; deduplicate when there are several.")
        return run

    def _static(self, stage, table):
        ids = []
        for dataset, ep, title, kind in table:
            if kind == "contact":
                fn, fmt = self._pages(ep, True), "json.gz"
            else:
                fn = {"file": self._file, "monthly": self._monthly, "pages": self._pages, "circles": self._circles}[kind](ep)
                fmt = {"file": "zip", "monthly": "zip", "pages": "json.gz", "circles": "bundle.json.gz"}[kind]
            ids.append(self._guard(self._entry(stage, dataset, ep, title, fmt), fn))
        return self.cache.mark(MARKERS[stage], stage, ids)

    def transit(self):
        return self._static("transit", TRANSIT)

    def bulk(self):
        return self._static("bulk", BULK)

    # ---- samples ----
    def _pick_stops(self):
        prev = [e for e in self.cache.ok("bus-arrival") if e.get("area") == self.area.to_json() and e.get("stops")]
        if prev and not self.refresh:
            return prev[0]["stops"]
        stops = self.cache.records("bus-stops")
        routes = self.cache.records("bus-routes") if self.cache.ok("bus-routes") else []
        volume = Counter()
        for e in self.cache.ok("pv-bus"):
            for r in self.cache.rows(e["id"]):
                volume[r.get("PT_CODE")] += int(r.get("TOTAL_TAP_IN_VOLUME") or 0)
        w = stop_weights(stops, routes, volume)
        return [{"code": c, "name": w[c][4].get("Description"), "road": w[c][3],
                 "x": round(w[c][0], 1), "z": round(w[c][1], 1)} for c in select_stops(w, self.area, self.nstops)]

    @staticmethod
    def _sample_rel(dataset):
        return f"samples/{dataset}-{C.now():%Y%m%dT%H%M%S}.json.gz"

    def _snap(self, ep):
        def run(e):
            t0, rel = C.now(), self._sample_rel(e["dataset"])
            body, pages = self.api.get_all(ep, version_key="lastUpdatedTime")
            if not body.get("value"):
                raise LtaError(f"{ep}: empty snapshot")
            extra = {}
            if body.get("lastUpdatedTime"):
                extra["sourceMeta"] = {"lastUpdatedTime": body["lastUpdatedTime"]}
            if "_stalePages" in body:
                extra["stalePages"] = {v: len(sk) for v, sk in body["_stalePages"].items()}
            self._store_json(e, rel, t0, body, len(body["value"]), pages=pages, **extra)
        return run

    def _lines(self, ep):
        def run(e):
            qs = [{"TrainLine": l} for l in TRAIN_LINES]
            self._bundle(e, ep, qs, self._sample_rel(e["dataset"]))
        return run

    def _arrivals(self, ep):
        def run(e):
            stops = self._pick_stops()
            if not stops:
                raise LtaError("no bus stops inside the area")
            self._bundle(e, ep, [{"BusStopCode": s["code"]} for s in stops], self._sample_rel(e["dataset"]),
                         area=self.area.to_json(), stops=stops)
        return run

    def _wait_newer(self, prev, ep="v4/TrafficSpeedBands", key="lastUpdatedTime", limit=420, step=20):
        """Wait until several backends agree on a version newer than `prev`.

        A 290-page walk takes about two minutes. Starting it while backends disagree
        around the five-minute refresh mixes two versions.
        """
        end, target, agreed, said = self.clock() + limit, prev, 0, None
        while self.clock() < end:
            try:
                seen = [v for v in self.api.versions(ep, key) if v]
            except LtaError:
                return
            if not seen:
                return
            if not prev:
                # With no reference, skip a version that is about to be replaced. Versions
                # surface ~150 s after their timestamp and live 300 s.
                age = (C.now() - datetime.fromisoformat(max(seen)).replace(tzinfo=C.SGT)).total_seconds()
                prev = max(seen) if 320 < age < 600 else "-"
                target = prev
            target = max([target, *seen])
            agreed = agreed + 1 if target > prev and set(seen) == {target} else 0
            if agreed >= 2:
                self.log(f"{ep} settled on {target}")
                return
            if said != (target, bool(agreed)):
                said = (target, bool(agreed))
                self.log(f"waiting for {ep} to settle (newest {target})")
            self.sleep(step)

    def samples(self, align=True):
        every = [("traffic-speed-bands", "v4/TrafficSpeedBands", "Traffic Speed Bands", "json.gz", self._snap),
                 ("taxi-availability", "Taxi-Availability", "Taxi Availability", "json.gz", self._snap),
                 ("bus-arrival", "v3/BusArrival", "Bus Arrival", "bundle.json.gz", self._arrivals)]
        crowd = ("pcd-realtime", "PCDRealTime", "Station Crowd Density Real Time", "bundle.json.gz", self._lines)
        plan = []
        for r in range(1, self.rounds + 1):
            items = list(every)
            if r in (1, self.rounds):  # crowd density refreshes every 10 minutes
                items.append(crowd)
            batch = [(self._entry("samples", d, ep, t, f, eid=f"{d}-{r}", round=r), mk(ep)) for d, ep, t, f, mk in items]
            if r == 1:
                batch.append((self._entry("samples", "pcd-forecast", "PCDForecast",
                                          "Station Crowd Density Forecast", "bundle.json.gz"), self._lines("PCDForecast")))
            plan.append(batch)
        ids = [e["id"] for b in plan for e, _ in b]
        pending = [b for b in plan if not all(self._have(e["id"]) for e, _ in b)]
        gap = self.span / (self.rounds - 1) if self.rounds > 1 else 0
        last = None
        for i, batch in enumerate(pending):
            if last is not None:
                wait = last + gap - (40 if align and gap >= 300 else 0) - self.clock()
                if wait > 0:
                    self.log(f"next round in {wait:.0f}s")
                    self.sleep(wait)
            speed = batch[0][0]
            if align and not self._have(speed["id"]):
                before = self.cache.entries.get(f"{speed['dataset']}-{speed['round'] - 1}", {})
                prev = (before.get("sourceMeta") or {}).get("lastUpdatedTime", "")
                if speed["round"] == 1 or (self.refresh and i == 0):
                    prev = ""
                self._wait_newer(prev)
            last = self.clock() if last is None else last + gap
            for e, fn in batch:
                self._guard(e, fn)
        for eid, e in list(self.cache.entries.items()):
            if e.get("stage") == "samples" and eid not in ids and self.refresh:
                self.cache.drop(eid)
        return self.cache.mark(MARKERS["samples"], "samples", ids)
