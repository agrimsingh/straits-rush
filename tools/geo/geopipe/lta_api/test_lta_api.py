"""Offline tests: uv run python -m unittest geopipe.lta_api.test_lta_api"""
from datetime import datetime
import io
import json
import math
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from ..frame import parse_area, to_lat, to_lon, to_xz
from . import __main__ as cli
from . import client
from .cache import Cache, count_records, now
from .client import ApiClient, AuthError, FileClient, LtaError, scrub
from .fetch import PHONE, Fetcher, months_back
from .select import cover_circles

KEY = "fake-key-123"
SIG = "X-" + "Amz-Sig" + "nature=abc"
LINK = f"https://bucket.example.com/202611/thing_202611.zip?{SIG}"


class Resp:
    will_close = False

    def __init__(self, status=200, body=b"", headers=None):
        self.status, self._b, self.h = status, io.BytesIO(body), headers or {}

    def read(self, n=-1):
        return self._b.read(n)

    def getheader(self, k, d=None):
        return self.h.get(k, d)


def fake_http(handler, calls):
    class Conn:
        def __init__(self, host, port, **kw):
            self.host = host

        def request(self, method, path, headers):
            calls.append((self.host, path, headers))
            self.r = handler(self.host, path)

        def getresponse(self):
            return self.r

        def close(self):
            pass
    return mock.patch.object(client.http.client, "HTTPSConnection", Conn)


def api():
    return ApiClient(KEY, interval=0, backoff=0, retries=2, log=lambda m: None)


class ClientTest(unittest.TestCase):
    def test_redirect_refused(self):
        calls = []
        with fake_http(lambda h, p: Resp(302, headers={"Location": "https://evil.example/"}), calls):
            with self.assertRaises(LtaError):
                api().get("BusStops")
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][0], "datamall2.mytransport.sg")
        self.assertEqual(calls[0][2]["AccountKey"], KEY)
        self.assertNotIn(KEY, calls[0][1])

    def test_bad_endpoint(self):
        for ep in ("https://evil.example/x", "../x", "a?b=c"):
            with self.assertRaises(LtaError):
                api().get(ep)

    def test_errors_scrubbed(self):
        def boom(h, p):
            raise ValueError(f"bad header {KEY}")
        with fake_http(boom, []):
            with self.assertRaises(LtaError) as cm:
                api().get("BusStops")
        self.assertNotIn(KEY, str(cm.exception))
        self.assertIsNone(cm.exception.__context__)
        with fake_http(lambda h, p: Resp(400, f"{KEY} {LINK}".encode()), []):
            with self.assertRaises(LtaError) as cm:
                api().get("BusStops")
        self.assertFalse(client.has_secret(str(cm.exception).encode(), KEY))
        self.assertFalse(client.has_secret(scrub(f"oops /x.zip?{SIG}").encode()))

    def test_retry_and_auth(self):
        seq = [Resp(503), Resp(200, b'{"value":[1]}')]
        with fake_http(lambda h, p: seq.pop(0), []):
            self.assertEqual(api().get("X")["value"], [1])
        with fake_http(lambda h, p: Resp(401), []):
            with self.assertRaises(AuthError):
                api().get("X")

    def test_paging(self):
        for total in (0, 499, 500, 1000, 2600):
            data = [{"i": i} for i in range(total)]

            def handler(h, p):
                skip = int(p.split("$skip=")[1]) if "$skip=" in p else 0
                return Resp(200, json.dumps({"value": data[skip:skip + 500]}).encode())
            with fake_http(handler, []):
                self.assertEqual(api().get_all("X")[0]["value"], data)

    def test_stale_pages_repaired(self):
        data, hits = [{"i": i} for i in range(2600)], []

        def handler(h, p):
            skip = int(p.split("$skip=")[1]) if "$skip=" in p else 0
            old = skip == 1000 and 1000 not in hits
            hits.append(skip)
            body = {"t": "1" if old or skip == 1500 else "2", "value": data[skip:skip + 500]}
            return Resp(200, json.dumps(body).encode())
        with fake_http(handler, []):
            body, pages = api().get_all("X", version_key="t", repair=(0,))
        self.assertEqual((body["t"], body["value"], pages), ("2", data, 6))
        self.assertEqual(body["_stalePages"], {"1": [1500]})

    def test_download_is_keyless(self):
        calls = []
        with tempfile.TemporaryDirectory() as d:
            with fake_http(lambda h, p: Resp(200, b"data"), calls):
                FileClient().fetch(LINK, Path(d) / "f")
            self.assertNotIn("AccountKey", calls[0][2])
            self.assertTrue(calls[0][1].endswith(SIG))
            with self.assertRaises(LtaError):
                FileClient().fetch(LINK.replace("https", "http"), Path(d) / "f")

            def boom(h, p):
                raise OSError(p)
            with fake_http(boom, []):
                with self.assertRaises(LtaError) as cm:
                    FileClient(retries=1, backoff=0, log=lambda m: None).fetch(LINK, Path(d) / "f")
            self.assertNotIn(SIG, str(cm.exception))


class FakeApi:
    def __init__(self, good_months=()):
        self.good, self.calls = set(good_months), []

    def scrub(self, t):
        return scrub(t, KEY)

    def leaks(self, b):
        return client.has_secret(b, KEY)

    def links(self, ep, params=None, retries=None):
        self.calls.append(ep)
        m = (params or {}).get("Date")
        if ep.startswith("PV/") and m not in self.good:
            raise LtaError("HTTP 404", 404)
        return [(LINK, {})]

    def get_all(self, ep, params=None, **kw):
        self.calls.append(ep)
        if ep == "BusServices":
            raise LtaError("HTTP 503", 503)
        recs = [{"BusStopCode": f"{i:05d}", "ServiceNo": "1", "RoadName": f"R{i}", "Description": "d",
                 "Latitude": to_lat(-1000 + i * 100), "Longitude": to_lon(0), "Other": "call 91234567"} for i in range(5)]
        return {"value": recs}, 1

    def get(self, ep, params=None, retries=None):
        self.calls.append(ep)
        return {"value": [{"Station": "X"}]}


class FakeFiles:
    def fetch(self, url, dest):
        with zipfile.ZipFile(dest, "w") as z:
            z.writestr("a.csv", "PT_CODE,TOTAL_TAP_IN_VOLUME\n00001,5\n")
        return dest


class FetchTest(unittest.TestCase):
    def test_flow(self):
        self.assertEqual(months_back(datetime(2027, 2, 1), 2), ["202701", "202612"])
        with tempfile.TemporaryDirectory() as d:
            m = months_back(now(), 3)[2]
            fa = FakeApi([m])
            mk = lambda **kw: Fetcher(Cache(d), fa, parse_area("core"), files=FakeFiles(), span=0,
                                      log=lambda x: None, sleep=lambda s: None, **kw)
            f = mk()
            info = f.transit()
            self.assertEqual(info["missing"], ["bus-services"])
            self.assertTrue((Path(d) / "TRANSIT_READY").exists())
            e = Cache(d).entry("pv-train")
            self.assertEqual((e["month"], e["records"], e["file"]), (m, 1, f"pv-train-{m}.zip"))
            self.assertEqual(len(e["triedMonths"]), 3)
            f.bulk()
            self.assertEqual(mk().samples(align=False)["missing"], [])
            c = Cache(d)
            self.assertEqual(c.records("road-works")[0]["Other"], "call [redacted]")
            self.assertEqual(len(c.ok("traffic-speed-bands")), 3)
            self.assertEqual(len(c.load("bus-arrival-1")["responses"]), 5)
            self.assertEqual(cli.check(d, KEY), [])
            cli.write_readme(c)
            n = len(fa.calls)
            mk().samples()
            self.assertEqual(len(fa.calls), n)  # resumed without refetching
            (Path(d) / "oops").write_text(LINK)
            self.assertEqual(len(cli.check(d, KEY)), 1)


class MiscTest(unittest.TestCase):
    def test_cover(self):
        for name in ("core", "wide"):
            a = parse_area(name)
            cs = [(*to_xz(lo, la), r * 1000) for la, lo, r in cover_circles(a)]
            for i in range(11):
                for j in range(11):
                    x = a.min_x + (a.max_x - a.min_x) * i / 10
                    z = a.min_z + (a.max_z - a.min_z) * j / 10
                    self.assertTrue(any(math.hypot(x - cx, z - cz) <= r for cx, cz, r in cs))

    def test_misc(self):
        self.assertEqual(PHONE.sub("#", "please call 61234567."), "please call #.")
        self.assertEqual(count_records({"value": [{"Stations": [{"Interval": [1, 2]}]}]}), 2)
        self.assertEqual(count_records({"value": [None]}), 0)


if __name__ == "__main__":
    unittest.main()
