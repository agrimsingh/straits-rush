"""Python decoder for baked output (verification and debug renders)."""
import os
import numpy as np

from ..common import read_json
from . import codec, features


def decode_body(r, b):
    o, q = r.header["o"], r.header["q"]
    k = b["kind"]
    if k == "features":
        return features.decode(r, b, o, q)
    if k == "points":
        return features.decode_points(r, b, o, q)
    if k == "raster":
        return {**{a: v for a, v in b.items() if a not in ("a", "kind")}, "data": codec.decode_raster(r, b)}
    out = {**b.get("values", {}), **{n: features.decode(r, s, o, q) for n, s in b["sets"].items()},
           **{n: decode_body(r, m) for n, m in b.get("rasters", {}).items()}}
    if k == "graph":
        out["nodes"] = features.decode(r, b["nodes"], o, q)
        out["edges"] = features.decode(r, b["edges"], o, q)
        out["topo"] = r.arr(b["topo"]).astype(np.int64).reshape(-1, 2)
    return out


class Baked:
    def __init__(self, d):
        self.dir = d
        self.manifest = read_json(os.path.join(d, "manifest.json"))
        self._g = codec.read_pack(os.path.join(d, self.manifest["global"]["file"]))
        self._tiles = None

    def get(self, name):
        f = self.manifest["global"].get("files", {}).get(name)
        if f:
            r = codec.read_pack(os.path.join(self.dir, f["file"]))[0]
            return decode_body(r, r.header["body"])
        i = self.manifest["global"]["chunks"].get(name)
        return None if i is None else decode_body(self._g[i], self._g[i].header["body"])

    def terrain(self):
        t = self.manifest.get("terrain")
        if not t:
            return None
        r = codec.read_pack(os.path.join(self.dir, t["file"]))[0]
        return decode_body(r, r.header["body"])

    def tiles(self):
        if self._tiles is None:
            self._tiles = {}
            for p in self.manifest["packs"]:
                for r in codec.read_pack(os.path.join(self.dir, p["file"])):
                    h = r.header
                    self._tiles[h["id"]] = {
                        "id": h["id"], "t": tuple(map(int, h["id"].split("_"))),
                        "layers": {n: decode_body(r, b) for n, b in h["layers"].items()},
                        "refs": [tuple(x) for x in h.get("refs", [])],
                        "edges": {g: r.arr(a).astype(np.int64) for g, a in h.get("edges", {}).items()}}
        return self._tiles

    def all(self, name):
        return [f for t in self.tiles().values() for f in t["layers"].get(name, [])]
