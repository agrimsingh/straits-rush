"""Review maps: python -m geopipe.places.review BASE OUT IMG mode [x0,z0,x1,z1] [title]."""
import math, os, sys
from PIL import Image, ImageDraw

from ..common import read_json
from ..render import font, render_map

GROUP_COL = {}
for col, cats in (((230, 90, 30), "restaurant fast_food cafe bakery hawker"), ((170, 40, 200), "bar nightlife"),
                  ((30, 110, 220), "retail fashion convenience supermarket pharmacy"), ((20, 150, 90), "hotel"),
                  ((210, 160, 0), "worship museum culture civic education bank"), ((220, 60, 130), "beauty clinic fitness services finance entertainment office mall")):
    for c in cats.split():
        GROUP_COL[c] = col
LEGEND = [("food", (230, 90, 30)), ("bars", (170, 40, 200)), ("retail", (30, 110, 220)), ("hotels", (20, 150, 90)),
          ("worship/culture/civic", (210, 160, 0)), ("services", (220, 60, 130))]
HS_COL = {"hawker": (230, 90, 30), "mall": (30, 110, 220), "attraction": (220, 170, 0), "museum": (150, 110, 40), "worship": (200, 0, 60),
          "park": (40, 150, 50), "nightlife": (170, 40, 200), "dining": (240, 140, 60), "shopping": (60, 170, 230), "office": (90, 90, 90),
          "station": (10, 10, 10), "venue": (0, 160, 160)}


def draw(base, out, img_path, mode="fronts", bounds=None, title="Places"):
    L = read_json(os.path.join(out, "places.json"))
    c = L["coverage"]
    x0, z0, x1, z1 = b = bounds or (c["minX"], c["minZ"], c["maxX"], c["maxZ"])
    buf_path = img_path + ".base.jpg"
    render_map(base, buf_path, b, 1600, title)
    bg = Image.open(buf_path).convert("RGB")
    os.remove(buf_path)
    img = Image.blend(bg, Image.new("RGB", bg.size, (250, 250, 250)), 0.45)
    d = ImageDraw.Draw(img, "RGBA")
    s = 1600 / (x1 - x0)
    P = lambda x, z: ((x - x0) * s, (z - z0) * s)
    inside = lambda x, z: x0 - 50 < x < x1 + 50 and z0 - 50 < z < z1 + 50
    leg = LEGEND
    if mode == "fronts":
        B = {i["id"]: i for i in read_json(os.path.join(base, "buildings.json"))["items"]}
        tinted = set()
        for p in L["items"]:
            if p["storefront"] and p["building"] not in tinted and inside(p["frontage"]["x"], p["frontage"]["z"]):
                tinted.add(p["building"])
                col = GROUP_COL.get(p["category"], (120, 120, 120))
                d.polygon([P(*q) for q in B[p["building"]]["footprint"]], fill=col + (70,))
        labels = s > 4
        for p in L["items"]:
            f = p["frontage"]
            if not p["storefront"] or not inside(f["x"], f["z"]):
                continue
            col = GROUP_COL.get(p["category"], (120, 120, 120))
            d.line([P(*f["a"]), P(*f["b"])], fill=col, width=max(3, int(1.2 * s)))
            nx, nz = -math.sin(f["heading"]), -math.cos(f["heading"])
            k = max(2.0, 8 / s)
            d.line([P(f["x"], f["z"]), P(f["x"] + nx * k, f["z"] + nz * k)], fill=col, width=1 if s > 3 else 2)
            if labels:
                txt = (p["names"].get("en") if not p["sign"].isascii() else p["sign"]) or p["sign"]
                txt = txt.encode("latin-1", "ignore").decode("latin-1").strip()[:18]
                tx, ty = P(f["x"] - nx * 6, f["z"] - nz * 6)
                d.text((tx, ty), txt, fill=(20, 20, 20), font=font(11), anchor="mm", stroke_width=2, stroke_fill=(255, 255, 255))
    elif mode == "hotspots":
        H = read_json(os.path.join(out, "hotspots.json"))["items"]
        hour, day = 19, "weekend"
        for h in sorted(H, key=lambda h: -h["radius"]):
            col = HS_COL[h["kind"]]
            x, y = P(h["x"], h["z"])
            r = max(5, h["radius"] * s * 1.2)
            a = int(40 + 110 * h[day][hour] * h["intensity"])
            d.ellipse((x - r, y - r, x + r, y + r), fill=col + (a,), outline=col + (220,), width=1)
        used = []
        for h in sorted(H, key=lambda h: -(h["intensity"] * h["peakPeople"])):
            x, y = P(h["x"], h["z"])
            if h["kind"] != "station" and len(used) < 40 and all(abs(x - u) > 170 or abs(y - v) > 30 for u, v in used):
                used.append((x, y))
                d.text((x, y), h["name"][:24], fill=(10, 10, 10), font=font(14), anchor="mm", stroke_width=2, stroke_fill="white")
        leg = list(HS_COL.items())
    else:
        for p in sorted(L["items"], key=lambda p: p["prominence"]):
            x, y = P(p["x"], p["z"])
            r = 1.5 + 3 * p["prominence"] ** 2
            d.ellipse((x - r, y - r, x + r, y + r), fill=GROUP_COL.get(p["category"], (120, 120, 120)) + (200,))
    d.rectangle((0, 0, 520, 96), fill=(250, 250, 250))
    hh = 40 + 22 * ((len(leg) + 2) // 3)
    d.rectangle((8, 8, 700, 8 + hh), fill=(255, 255, 255, 230))
    d.text((18, 14), title, fill=(20, 20, 20), font=font(20))
    for i, (n, col) in enumerate(leg):
        x, y = 18 + (i % 3) * 225, 44 + (i // 3) * 22
        d.rectangle((x, y + 3, x + 16, y + 15), fill=col)
        d.text((x + 22, y), n, fill=(30, 30, 30), font=font(15))
    credit = "(c) OpenStreetMap contributors, Overture Maps Foundation, data.gov.sg"
    w = d.textlength(credit, font=font(15))
    d.rectangle((img.width - w - 16, img.height - 30, img.width, img.height), fill=(255, 255, 255, 220))
    d.text((img.width - w - 8, img.height - 24), credit, fill=(40, 40, 40), font=font(15))
    img.save(img_path, quality=86)


if __name__ == "__main__":
    a = sys.argv[1:]
    draw(a[0], a[1], a[2], a[3] if len(a) > 3 else "fronts",
         tuple(map(float, a[4].split(","))) if len(a) > 4 and a[4] else None, a[5] if len(a) > 5 else "Places")
