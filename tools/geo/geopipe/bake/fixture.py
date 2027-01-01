"""Synthetic test layers exercising every encoding.

Regenerate the loader fixture: uv run python -m geopipe.bake.fixture ../../src/world/data/fixture
"""
import contextlib, io, os, shutil, sys, tempfile
import numpy as np

from ..build import envelope
from ..common import read_json, write_json
from ..frame import Area
from . import baker

COV = Area("fixture", -256, -256, 256, 256)


def rect(x0, z0, x1, z1, hole=False):
    r = [[x0, z0], [x0, z1], [x1, z1], [x1, z0]]
    return r[::-1] if hole else r


def building(i, fp, h, holes=(), parts=None, **kw):
    xs, zs = [p[0] for p in fp], [p[1] for p in fp]
    c = [round(sum(xs) / len(xs), 2), round(sum(zs) / len(zs), 2)]
    part = {"id": i, "footprint": fp, "holes": list(holes), "minHeight": 0.0, "height": h, "heightSource": "measured",
            "levels": 4.0, "minLevel": None, "name": None, "roof": None, "appearance": {}, "synthetic": True}
    return {"id": i, "footprint": fp, "holes": list(holes), "centroid": c,
            "tile": f"{int(np.floor(c[0] / 256))}_{int(np.floor(c[1] / 256))}", "areaM2": 100.0,
            "height": h, "minHeight": 0.0, "heightSource": "measured", "heightEstimated": False, "levels": 4.0,
            "name": None, "names": {}, "type": "yes", "use": None, "landuse": None, "site": None,
            "underConstruction": False, "address": None, "year": None, "layer": 0, "appearance": {}, "wikidata": None,
            "parts": parts or [part], **kw}


def height_fn(x, z):
    return 5 + 0.01 * x + 0.02 * z


def place(i):
    front = i < 18
    return {"id": f"pl{i}", "name": f"Shop {i}", "sign": f"S{i}" if i % 6 == 0 else f"Shop {i}", "category": "cafe",
            "x": -10.0 - i, "z": 100.0, "tile": "-1_0", "building": "w2", "storefront": front,
            "frontage": {"x": 5.0 + i * 4, "z": 80.0, "a": [3.0 + i * 4, 80], "b": [7.0 + i * 4, 80], "edge": 1, "t": i / 20,
                         "width": 4.0, "heading": 3.1416, "street": "Row St"} if front else None}


def write_source(d):
    os.makedirs(d, exist_ok=True)
    a = rect(-120.123, -110.456, -80.789, -70.004)
    hole = rect(-110, -100, -95, -85, True)
    l_shape = [[-20, 20.5], [-20, 80], [40, 80], [40, 50], [10, 50], [10, 20.5]]
    blds = [building("w1", a, 24.5, [hole], name="Courtyard", names={"zh": "庭院", "en": "Courtyard"},
                     typology="colonial", kit="colonial", heightConfidence=0.8, frontEdges=[0, 2]),
            building("w999", a, 24.5, hidden=True, hiddenReason="duplicate"),
            building("w2", l_shape, 120.0, type="office", use="office:commercial",
                     parts=[{"id": "w2.base", "footprint": l_shape, "holes": [], "minHeight": 0.0, "height": 12.0,
                             "heightSource": "estimated", "levels": None, "minLevel": None, "name": None, "roof": None,
                             "appearance": {"colour": "grey"}, "synthetic": True},
                            {"id": "w3", "footprint": rect(15, 55, 35, 75), "holes": [], "minHeight": 12.0, "height": 120.0,
                             "heightSource": "measured", "levels": 30.0, "minLevel": 3.0, "name": "Tower",
                             "roof": {"shape": "flat", "height": None, "levels": None, "orientation": None, "direction": None},
                             "appearance": {}, "synthetic": False}])]
    for i in range(12):
        x = -230 + i * 12
        blds.append(building(f"w{10 + i}", rect(x, 150, x + 8, 170), 9.0 + (i % 3), type="residential",
                             address={"houseNumber": str(i), "street": "Row St", "postcode": "000000", "houseName": None, "text": f"{i} Row St"},
                             **({"odd": 1 / 3} if i % 2 else {})))

    node = lambda i, x, z, deg, sig=False: {"id": i, "x": x, "z": z, "signal": sig, "kind": "signal" if sig else None,
                                              "degree": deg, "boundary": False}

    def edge(i, f, t, pts, **kw):
        ln = float(np.hypot(*np.diff(np.array(pts), axis=0).T).sum())
        return {"id": i, "way": i.split(":")[0], "from": f, "to": t, "points": pts, "length": round(ln, 2),
                "class": "primary", "link": False, "service": None, "name": "Main Rd", "names": {"en": "Main Rd"}, "ref": None,
                "lanes": 2, "lanesForward": 1, "lanesBackward": 1, "lanesEstimated": False, "width": 7.4, "widthSource": "measured",
                "oneway": 0, "layer": 0, "bridge": False, "tunnel": False, "passage": False, "covered": False, "maxspeed": 50.0,
                "restricted": False, "access": None, "roundabout": False, "surface": "asphalt", "lit": True, "sidewalk": None,
                "busLanes": 0, "busLanesConditional": None, "turnLanes": None, "turnLanesBackward": None, **kw}
    roads = {"nodes": [node("n1", -200, -20, 1), node("n2", -50, -20, 3, True), node("n3", 200, -20.25, 1), node("n4", -50, 200, 1)],
             "edges": [edge("w100:0", "n1", "n2", [[-200, -20], [-50, -20]]),
                       edge("w100:1", "n2", "n3", [[-50, -20], [100, -10.127], [200, -20.25]], bridge=True, layer=1, oneway=1),
                       edge("w101:0", "n2", "n4", [[-50, -20], [-50, 200]], **{"class": "service", "name": None})],
             "signals": [{"id": "n2", "x": -50, "z": -20, "onRoad": True, "kind": "vehicle", "direction": None}],
             "restrictions": [{"id": "r1", "from": "w100", "via": "n2", "to": "w101", "type": "no_right_turn"}]}
    trees = [{"id": f"t{i}", "x": round(-240 + (i * 37) % 480 + 0.123, 3), "z": -240 + (i * 91) % 480 + 0.4, "species": ["rain", "angsana", None][i % 3],
              "height": round(8 + i * 0.37, 2), "crown": None if i % 5 == 0 else 6.5, "sizeEstimated": i % 2 == 0,
              "tilt": round((i % 7) / 7, 7), "source": "test"} for i in range(30)]

    shore = [[140, -256], [120.33, -10], [150.71, 120], [100, 256]]
    land = [[-256, -256], [-256, 256], *shore[::-1]]
    sea = [*shore, [256, 256], [256, -256]]
    layers = {
        "buildings": blds,
        "roads": roads,
        "walks": {"nodes": [node("n2", -50, -20, 1), node("n9", -60, 30, 1)],
                  "edges": [{"id": "w200:0", "way": "w200", "from": "n2", "to": "n9", "points": [[-50, -20], [-60, 30]], "length": 51.0,
                             "class": "footway", "subtype": "sidewalk", "name": None, "width": 2.5, "widthSource": "estimated", "layer": 0,
                             "bridge": False, "tunnel": False, "passage": False, "covered": False}]},
        "land": [{"id": "land", "footprint": land, "holes": [], "areaM2": 1.0, "kind": "land"}],
        "water": [{"id": "sea", "footprint": sea, "holes": [], "areaM2": 1.0, "kind": "sea", "name": "Bay", "names": {},
                   "surfaceY": 1.0, "cutsLand": True, "navigable": True, "layer": 0}],
        "coast": [{"id": "coast0", "points": shore, "kind": "coast", "landSide": "left"}],
        "green": [{"id": "w300", "footprint": [[-200, -230], [-230, 60], [60, 100], [90, -200]],
                   "holes": [rect(-20, -30, 20, 10, True)], "areaM2": 80000.0, "kind": "park", "name": "Park", "names": {},
                   "layer": 0, "sport": None, "surface": None}],
        "trees": trees,
        "rail": [{"id": "w400", "form": "line", "kind": "subway", "points": [[-400, 100], [0, 0.5], [400, -100]], "length": 800.0,
                  "name": "Line", "names": {}, "ref": "XX", "colour": "#ff0000", "service": None, "layer": -2, "tunnel": True},
                 {"id": "n400", "form": "point", "kind": "station", "x": 10, "z": -2, "name": "Stop", "names": {}, "ref": "XX1", "layer": 0, "level": None}],
        "mystery": [{"id": "m1", "points": [[-10, 200], [10, 210]], "weight": 3, "tags": ["a", "b"]},
                    {"id": "m2", "footprint": rect(50, 150, 70, 160), "holes": [], "nested": {"k": [1, {"z": 2}]}},
                    {"id": "m3", "note": "no geometry"}],
        "landmarks": [{"id": "lm1", "name": "Tower", "x": 25, "z": 65, "heading": 0.5, "replaces": ["w2"], "kind": "tower"}],
        "mrt": {"lines": [{"id": "XX", "colour": "#ff0000", "stations": ["s1"]}],
                "stations": [{"id": "s1", "x": 10, "z": -2, "name": "Stop"}], "version": 3},
        "road-heights": {"gradeLimits": {"primary": 0.09}, "items": [
            {"id": "w100:1", "edge": "w100:1", "y": [5.0, 9.0, 6.0], "kind": "bridge", "profile": [[-50, 5, -20], [200, 6, -20.25]],
             "maxGrade": 0.03, "offset": 4.0, "heightSource": "estimated", "estimated": True}]},
        "water-levels": {"waterY": 1.0, "quayY": 3.5, "items": [
            {"id": "sea", "water": "sea", "kind": "sea", "name": "Bay", "surfaceY": 1.25, "baseSurfaceY": 1.0,
             "levelSource": "estimated", "estimated": True, "edgeDepth": 1.0, "maxDepth": 6.0}]},
        "schedules": {"byLine": {"XX": [300, 420]}},
        "hotspots": [{"id": "h1", "kind": "hawker", "name": "Food", "x": 5, "z": 5, "tile": "0_0", "radius": 50, "weekday": [0.5] * 24}],
        "places": {"categories": ["cafe"], "items": [place(i) for i in range(20)]},
    }
    xs = np.arange(-256, 257, 16.0)
    X, Z = np.meshgrid(xs, xs)
    H = height_fn(X, Z) + 3 * np.sin(X / 40) * (X < 0)
    H.astype("<f4").tofile(os.path.join(d, "terrain.bin"))
    np.round((H - 3 + 100) / 0.01).astype("<u2").tofile(os.path.join(d, "terrain-bed.bin"))
    cells = ((np.arange(3 * 1024) // 3) % 8).astype(np.uint8)
    cells.tofile(os.path.join(d, "canopy.bin"))
    layers["canopy"] = {"raster": {"file": "canopy.bin", "encoding": "uint8", "layout": "planar", "cellSize": 16, "width": 32, "height": 32,
                                   "originX": -256, "originZ": -256, "bands": [
        {"name": n, "offset": i * 1024, "scale": sc, "bias": bi} for i, (n, sc, bi) in enumerate([("cover", 1 / 255, 0), ("height", 0.25, 0), ("ndvi", 1 / 127, -1)])]},
        "items": [{"id": "0_0", "canopyCover": 0.5}]}
    layers["terrain"] = {"cols": 33, "rows": 33, "cellSize": 16, "minX": -256, "minZ": -256, "dtype": "float32", "file": "terrain.bin", "groundY": 4.0, "quayY": 3.5, "waterY": 1.0,
                         "flatZones": [{"id": "z1", "y": 4.0}], "bed": {"file": "terrain-bed.bin", "encoding": "uint16", "offset": -100, "scale": 0.01}}
    for name, body in layers.items():
        write_json(os.path.join(d, f"{name}.json"), envelope(name, body, COV, "test", sources=["synthetic"]))
    write_json(os.path.join(d, "manifest.json"), {"schemaVersion": 1, "release": "test", "area": COV.to_json(), "coverage": COV.to_json(),
                                                   "waterY": 1.0, "layers": {n: {"file": f"{n}.json"} for n in layers}})


def main():
    out = sys.argv[1]
    shutil.rmtree(out, ignore_errors=True)
    with tempfile.TemporaryDirectory() as src, contextlib.redirect_stdout(io.StringIO()):
        write_source(src)
        baker.bake([src], os.path.join(out, "baked"), strict=True, report=False)
        names = read_json(os.path.join(src, "manifest.json"))["layers"]
        write_json(os.path.join(out, "source.json"), {n: read_json(os.path.join(src, f"{n}.json")) for n in names})


if __name__ == "__main__":
    main()
