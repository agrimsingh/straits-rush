"""Species assignment from context palettes."""
import math, re, zlib
import numpy as np

from .areas import PAL, anchored

KINDS = ["rain-tree", "angsana", "broadleaf", "palm", "frangipani", "shrub-tree", "mangrove"]
SP = PAL["species"]
GENERA = [("rain-tree", r"samanea saman|albizia saman|rain ?tree|pukul lima"),
          ("angsana", r"pterocarpus indicus|angsana"),
          ("frangipani", r"plumeria|frangipani"),
          ("mangrove", r"avicennia|rhizophora|bruguiera|sonneratia|xylocarpus|lumnitzera|mangrove"),
          ("palm", r"palm|roystonea|cocos|livistona|wodyetia|cyrtostachys|dypsis|ravenala|phoenix|licuala|ptychosperma|"
                   r"bismarckia|adonidia|veitchia|caryota|arenga|elaeis|areca|archontophoenix|washingtonia|corypha|cycas"),
          ("shrub-tree", r"cordia sebestena|garcinia subelliptica|callistemon|melaleuca citrina|bauhinia|jatropha|ixora")]


def u01(s):
    return zlib.crc32(s.encode()) / 2 ** 32


def kind_of(*texts):
    t = " ".join(x for x in texts if x).lower()
    if not t:
        return None
    for k, rx in GENERA:
        if re.search(rx, t):
            return k
    return "broadleaf"


def binomial(n):
    w = (n or "").split()
    if not w:
        return None
    k = 3 if len(w) > 2 and w[1] in ("x", "×") else 2
    s = " ".join(w[:k])
    return s[:1].upper() + s[1:]


def dims(sp):
    return SP.get(sp) or {"common": None, "kind": kind_of(sp), "h": 14, "ratio": {"rain-tree": 1.35, "palm": 0.55, "frangipani": 1.0}.get(kind_of(sp), 0.85), "maxH": 35}


class Picker:
    def __init__(self, cov):
        self.mix = {}
        for name, m in PAL["mixes"].items():
            ks = list(m)
            self.mix[name] = (np.array(ks), np.array([m[k] for k in ks], float),
                              np.array([SP[k]["h"] for k in ks]), np.array([SP[k]["maxH"] for k in ks]))
        self.themes = list(anchored(PAL["themes"], cov))
        self.road_themes = {t["road"]: t for t in self.themes if "road" in t}

    def _w(self, mix, h):
        ks, w, typ, mx = self.mix[mix]
        if h is None:
            return ks, w
        f = np.exp(-0.5 * (np.log(max(h, 3) / typ) / 0.55) ** 2) + 0.1
        f = np.where(h > mx * 1.2, f * 0.05, f)
        return ks, (w * np.where(h < typ * 0.5, f * 0.1, f))

    def pick(self, mix, key, h=None):
        ks, w = self._w(mix, h)
        c = np.cumsum(w)
        return str(ks[min(np.searchsorted(c, u01(key) * c[-1], "right"), len(ks) - 1)])

    def themed(self, x, z, key, road=None, area=None, small=False):
        """Returns (species or None, mix override or None)."""
        t = self.road_themes.get(road)
        if t and math.dist((x, z), (t["x"], t["z"])) < t["radius"] and not small and u01(key + "t") < t["share"]:
            return t["species"], None
        for t in self.themes:
            if ("site" in t or ("area" in t and area and t["area"] in area)) and math.dist((x, z), (t["x"], t["z"])) < t["radius"]:
                if "mix" in t:
                    return None, t["mix"]
                if u01(key + "s") < t["share"]:
                    return t["species"], None
        return None, None
