"""python -m unittest geopipe.landmarks.test_landmarks"""
import json, math, os, re, struct, tempfile, unittest
from pathlib import Path
from shapely.geometry import box

from ..common import read_json
from .build import Resolver, walk
from .sources import Base
from ..cli import DEFAULT_WORK
from . import terrain
from ..frame import to_xz
from .geom import heading_of, bearing_of, obb_frame, obb_json, snap_bearing, adiff

HERE = Path(__file__).parent
BASE = os.environ.get("GEO_BASE", os.path.join(DEFAULT_WORK, "out", "core"))
COMPASS = {"north": 0, "north-east": 45, "east": 90, "south-east": 135, "south": 180, "south-west": 225, "west": 270, "north-west": 315,
           "east-north-east": 67.5}
SQUARE = [1.28458, 103.85152]  # pedestrian square at Raffles Place, which has no single road


def towers():
    return [r for r in read_json(HERE / "catalogue.json")["sites"] if r["kind"] == "tower"]


def named(front):
    m = re.search(r"(?:toward|along) ([A-Z].*)$", front)
    return m and m.group(1)


class T(unittest.TestCase):
    def test_heading(self):
        h = heading_of(90)  # east
        self.assertAlmostEqual(-math.sin(h), 1.0)
        self.assertAlmostEqual(-math.cos(h), 0.0)
        for b in (0, 45, 179, 181, 300):
            self.assertAlmostEqual(bearing_of(heading_of(b)), b)

    def test_obb(self):
        g = box(0, 0, 100, 20)
        self.assertAlmostEqual(snap_bearing(10, obb_frame(g)[4]) % 360, 0, places=3)
        o = obb_json(*obb_frame(g), 260)
        self.assertAlmostEqual(bearing_of(o["heading"]), 270, places=1)
        self.assertEqual((o["length"], o["width"]), (100, 20))

    def test_catalogue(self):
        sites = read_json(Path(__file__).parent / "catalogue.json")["sites"]
        ids = [r["id"] for r in walk(sites)]
        self.assertEqual(len(ids), len(set(ids)))
        for i in ids:
            self.assertRegex(i, r"^[a-z0-9]+(-[a-z0-9]+)*$")
        for s in sites:
            self.assertTrue("lat" in s and "lon" in s and s["front"], s["id"])
            self.assertIn(s["tier"], (1, 2, 3))


    def test_pinned(self):
        sites = {r["id"]: r for r in read_json(Path(__file__).parent / "catalogue.json")["sites"]}
        x, z = to_xz(sites["merlion"]["pin"][1], sites["merlion"]["pin"][0])
        self.assertLess(math.dist((x, z), (167.3, -418.3)), 0.5)

    def test_terrain(self):
        with tempfile.TemporaryDirectory() as d:
            json.dump({"file": "t.bin", "encoding": "float32", "x0": 0, "z0": 0, "spacing": 10, "width": 2, "height": 2},
                      open(os.path.join(d, "terrain.json"), "w"))
            open(os.path.join(d, "t.bin"), "wb").write(struct.pack("<4f", 0, 2, 4, 6))
            g = terrain.load(d)
            self.assertAlmostEqual(g("a", 5, 5), 3)
            self.assertAlmostEqual(g("a", 10, 0), 2, places=2)
            self.assertIsNone(g("a", 50, 5))
            json.dump({"a": 7.0}, open(os.path.join(d, "m.json"), "w"))
            self.assertEqual(terrain.load(os.path.join(d, "m.json"))("a", 0, 0), 7.0)

    def test_front_fallback(self):
        """Every tower that names a street also resolves its heading from it."""
        known = {"samsung-hub": 51, "republic-plaza": 45, "18-robinson": 113}
        for r in towers():
            st, side = named(r["front"]), re.search(r"(?<=long )([a-z-]+)", r["front"])
            if st:
                self.assertTrue(r.get("faceStreet") == st or (st == "Raffles Place" and r.get("faceStreet")), r["id"])
            else:
                self.assertLess(adiff(r["facing"], COMPASS[side.group(1)]), 45, r["id"])
            if r["id"] in known:
                self.assertLess(adiff(r["facing"], known[r["id"]]), 30, r["id"])

    @unittest.skipUnless(os.path.exists(os.path.join(BASE, "roads.json")), "set GEO_BASE to a base layer dir")
    def test_heading_matches_front(self):
        res = Resolver(Base(BASE), {})
        known = {"samsung-hub": 51, "republic-plaza": 45, "18-robinson": 113}
        for r in towers():
            st = named(r["front"])
            out = res.site(r)
            at = (out["anchor"]["x"], out["anchor"]["z"])
            t = res.street_bearing(SQUARE if st == "Raffles Place" else st, at) if st else COMPASS[re.search(r"(?<=long )([a-z-]+)", r["front"]).group(1)]
            self.assertIsNotNone(t, r["id"])
            # the nearest of four facades is at most 45 deg off the target
            self.assertLess(adiff(bearing_of(out["heading"]), t), 45.5, r["id"])
            if r["id"] in known:
                self.assertLess(adiff(out["bearingDeg"], known[r["id"]]), 8, r["id"])


if __name__ == "__main__":
    unittest.main()
