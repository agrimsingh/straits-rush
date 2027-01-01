"""Debug renders decoded from baked tiles.
uv run python -m geopipe.bake.render BAKED OUT.jpg [--bounds=x0,z0,x1,z1] [--wire] [--overview]"""
import argparse
import numpy as np
from PIL import Image, ImageDraw

from ..frame import TILE
from ..render import GREEN, ROAD, font, height_colour
from .overview import rank
from .reader import Baked


class Canvas:
    def __init__(self, b, width, bg):
        self.x0, self.z0 = b[0], b[1]
        self.s = width * 2 / (b[2] - b[0])
        self.size = (width * 2, int((b[3] - b[1]) * self.s))
        self.img = Image.new("RGB", self.size, bg)
        self.d = ImageDraw.Draw(self.img, "RGBA")

    def P(self, pts):
        return [tuple(p) for p in ((np.asarray(pts) - (self.x0, self.z0)) * self.s).tolist()]

    def fill(self, f, col, wire=None):
        v = self.P(np.concatenate([f["footprint"], *f["holes"]]))
        t = np.asarray(f["triangles"]).reshape(-1, 3).tolist()
        for a, b, c in t:
            self.d.polygon([v[a], v[b], v[c]], fill=col, outline=wire or col)

    def ring(self, f, col, w=2):
        for r in [f["footprint"], *f["holes"]]:
            p = self.P(r)
            self.d.line(p + p[:1], fill=col, width=w)

    def line(self, pts, col, w):
        self.d.line(self.P(pts), fill=col, width=max(1, int(w)), joint="curve")

    def dot(self, x, z, r, col, outline=None):
        (px, py), = self.P([(x, z)])
        self.d.ellipse((px - r, py - r, px + r, py + r), fill=col, outline=outline)

    def done(self, out, title):
        img = self.img.resize((self.size[0] // 2, self.size[1] // 2), Image.LANCZOS)
        d = ImageDraw.Draw(img, "RGBA")
        f = font(22)
        d.rectangle((10, 10, 30 + d.textlength(title, font=f), 46), fill=(255, 255, 255, 225))
        d.text((20, 15), title, fill=(20, 20, 20), font=f)
        c = "(c) OpenStreetMap contributors"
        d.rectangle((img.width - 270, img.height - 30, img.width, img.height), fill=(255, 255, 255, 200))
        d.text((img.width - 260, img.height - 25), c, fill=(40, 40, 40), font=font(16))
        img.save(out, quality=88)


def render_tiles(bk, out, b, width=1600, wire=False):
    cv = Canvas(b, width, (255, 0, 255))  # magenta shows through any hole in the mesh
    m = 600
    ts = [t for t in bk.tiles().values() if b[0] - m < t["t"][0] * TILE < b[2] + m and b[1] - m < t["t"][1] * TILE < b[3] + m]
    L = lambda n: [f for t in ts for f in t["layers"].get(n, [])]
    w = (0, 0, 0, 70) if wire else None
    fl = lambda f, c: cv.fill(f, c, w)
    for f in L("land"): fl(f, (236, 233, 226))
    for f in sorted(L("green"), key=lambda f: -f["areaM2"]): fl(f, GREEN.get(f["kind"], (180, 210, 155)))
    for f in L("ground"): fl(f, (222, 214, 190) if f["kind"] == "construction" else (245, 242, 236))
    for f in L("water"): fl(f, (140, 190, 220))
    for f in L("coast"): cv.line(f["points"], (30, 90, 150), 4)
    for f in L("piers") + L("bridges"):
        if f["form"] == "area": fl(f, (205, 195, 180))
    g = bk.get("roads")
    if g:
        idx = {int(i) for t in ts for i in t["edges"].get("roads", [])}
        for e in sorted((g["edges"][i] for i in idx), key=lambda e: (e["layer"], rank(e["class"]))):
            if not e["tunnel"]:
                cv.line(e["points"], ROAD.get(rank(e["class"]), (255, 255, 255)), e["width"] * cv.s)
    for p in sorted((p for x in L("buildings") for p in x["parts"]), key=lambda p: p["height"]):
        c = height_colour(p["height"])
        fl(p, c); cv.ring(p, tuple(int(v * 0.75) for v in c))
    for t in L("trees"):
        cv.dot(t["x"], t["z"], max(2, (t.get("crown") or 6) * cv.s / 2.5), (50, 120, 60, 200))
    owned = {(n, f["id"]): f for n in ("buildings", "bridges", "piers") for f in L(n)}
    if wire:
        for t in ts:
            for n, i, _ in t["refs"]:
                if (n, i) in owned and owned[(n, i)]["form"] == "area":
                    cv.ring(owned[(n, i)], (255, 60, 200), 4)
    for t in bk.tiles().values():
        x, z = t["t"][0] * TILE, t["t"][1] * TILE
        p = cv.P([(x, z), (x + TILE, z + TILE)])
        cv.d.rectangle(p, outline=(220, 30, 30, 200 if wire else 70), width=4 if wire else 2)
        if wire:
            cv.d.text((p[0][0] + 12, p[0][1] + 8), t["id"], fill=(200, 0, 0), font=font(36), stroke_width=4, stroke_fill="white")
    cv.done(out, "Decoded tiles: triangles, tile borders" + (", cross-tile refs in pink" if wire else ""))


def render_overview(bk, out, b, width=1600):
    cv = Canvas(b, width, (140, 190, 220))
    o = bk.get("overview")
    for f in o.get("land", []): cv.fill(f, (240, 238, 232))
    for f in o.get("green", []): cv.fill(f, (185, 215, 170))
    for f in o.get("water", []): cv.fill(f, (140, 190, 220))
    for f in o.get("buildings", []): cv.fill(f, (215, 210, 200))
    for f in o.get("roads", []): cv.line(f["points"], ROAD.get(f["rank"], (255, 255, 255)), max(2, f["rank"]))
    labels = []
    for f in o.get("landmarks", []):
        cv.dot(f["x"], f["z"], 10, (200, 40, 60), "white")
        labels.append((cv.P([(f["x"], f["z"])])[0], f.get("name", f["id"])))
    for (x, y), n in labels:
        cv.d.text((x + 14, y - 14), n, fill="black", font=font(28), stroke_width=4, stroke_fill="white")
    cv.done(out, "Global overview layer for the city map")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("baked"); ap.add_argument("out"); ap.add_argument("--bounds")
    ap.add_argument("--width", type=int, default=1600); ap.add_argument("--wire", action="store_true")
    ap.add_argument("--overview", action="store_true")
    a = ap.parse_args()
    bk = Baked(a.baked)
    c = bk.manifest["coverage"]
    b = tuple(map(float, a.bounds.split(","))) if a.bounds else (c["minX"], c["minZ"], c["maxX"], c["maxZ"])
    render_overview(bk, a.out, b, a.width) if a.overview else render_tiles(bk, a.out, b, a.width, a.wire)
