"""python -m unittest geopipe.onemap.test_onemap (no network)."""
import json, os, tempfile, unittest
from unittest import mock

from ..frame import Area, to_lat, to_lon
from . import addr, fill, geocode
from .__main__ import main
from .client import Cache, Client, Stop
from .points import Pool, Rec


def bldg(i, x, a=None, name=None):
    return {"id": i, "footprint": [[x, 0], [x + 20, 0], [x + 20, 20], [x, 20]], "holes": [], "centroid": [x + 10, 10],
            "address": a, "name": name, "type": "yes", "use": None}


class T(unittest.TestCase):
    cov = Area("t", -100, -100, 500, 500)

    def test_addr(self):
        self.assertEqual(addr.normalize("UPPER CROSS ST BLK 531A Stall No 02-44"), "531A UPPER CROSS STREET")
        self.assertEqual(addr.normalize("Blk 1, Tg Pagar Plaza"), "1 TANJONG PAGAR PLAZA")
        self.assertEqual(addr.normalize("2, Adam Road, S(289876)"), "289876")
        self.assertEqual(addr.title("THE UOB PLAZA (TOWER 2B)"), "The UOB Plaza (Tower 2B)")

    def test_fill_and_conflict(self):
        ix = fill.Index([bldg("a", 0), bldg("b", 100, addr.v0_address("5", "Foo Road", "111111")),
                         bldg("c", 200, addr.v0_address("7", "Bar Road", None), "Kept")])
        p = Pool()
        p.add_cover(100, 0, 400)
        for x, b in ((0, "3"), (100, "9"), (200, "7")):
            p.add(Rec(b, "BAR ROAD", "BAR HOUSE", f"22222{b}", x + 10, 10))
        f, c, _, _ = fill.match_all(ix, p, self.cov, {})
        f = {i["id"]: i for i in f}
        self.assertEqual(f["a"]["name"], "Bar House")
        self.assertNotIn("b", f)
        self.assertEqual((f["c"]["address"]["postcode"], f["c"]["name"]), ("222227", None))
        self.assertEqual([(i["id"], i["severity"]) for i in c], [("b", "error")])

    def _client(self, d, replies):
        def send(url, headers, body):
            if body:
                return 200, {}, b'{"access_token": "tok", "expiry_timestamp": "9999999999"}'
            return replies.pop(0)
        return Client(Cache(d), transport=send, sleep=lambda s: None)

    @mock.patch.dict(os.environ, {"ONEMAP_API_EMAIL": "e", "ONEMAP_API_PASSWORD": "p"})
    def test_backoff_and_geocode(self):
        r = {"BLK_NO": "1", "ROAD_NAME": "BAR ROAD", "BUILDING": "NIL", "POSTAL": "123456",
             "LATITUDE": to_lat(10), "LONGITUDE": to_lon(10)}
        with tempfile.TemporaryDirectory() as d:
            c = self._client(d, [(429, {}, b""), (200, {}, json.dumps({"found": 1, "results": [r]}).encode())])
            found, _ = geocode.geocode(c, Pool(), [("1 Bar Rd", {"dataset": "x", "key": "1"})], self.cov, fill.Index([bldg("a", 0)]))
            self.assertEqual((c.throttled, found["1 BAR ROAD"]["buildingId"]), (1, "a"))
            c.search("1 BAR ROAD")
            self.assertEqual(c.hits, 1)
            with self.assertRaises(Stop):
                self._client(d, [(403, {}, b"")]).search("nope")

    @mock.patch.dict(os.environ, {"ONEMAP_API_EMAIL": "", "ONEMAP_API_PASSWORD": ""})
    def test_skip(self):
        with tempfile.TemporaryDirectory() as d:
            out = os.path.join(d, "o")
            self.assertEqual(main(["--base", d, "--out", out, "--cache", d]), 0)
            self.assertFalse(os.path.exists(out))


if __name__ == "__main__":
    unittest.main()
