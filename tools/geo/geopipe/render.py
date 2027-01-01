"""Top-down map renders of processed layers."""
import math, os
from PIL import Image, ImageDraw, ImageFont

from .common import read_json

GREEN = {"park": (150, 190, 130), "wood": (105, 155, 100), "pitch": (165, 205, 160), "playground": (200, 210, 160), "garden": (160, 195, 135)}
RANK = {"motorway": 6, "trunk": 5, "primary": 4, "secondary": 3, "tertiary": 2, "residential": 1, "unclassified": 1}
ROAD = {6: (232, 146, 120), 5: (240, 170, 130), 4: (248, 205, 140), 3: (250, 225, 160)}


def height_colour(h):
    t = min(1.0, math.log1p(max(h, 0)) / math.log1p(290))
    stops = [(215, 205, 190), (190, 150, 140), (140, 100, 150), (60, 60, 140)]
    f = t * (len(stops) - 1)
    i = min(int(f), len(stops) - 2)
    u = f - i
    return tuple(int(stops[i][k] + (stops[i + 1][k] - stops[i][k]) * u) for k in range(3))


def font(size):
    try:
        return ImageFont.load_default(size)
    except TypeError:
        return ImageFont.load_default()


def render_map(src, out, bounds=None, width=1600, title=None, ss=2):
    L = lambda n: read_json(os.path.join(src, f"{n}.json"))
    man = L("manifest")
    c = man["coverage"]
    x0, z0, x1, z1 = bounds or (c["minX"], c["minZ"], c["maxX"], c["maxZ"])
    s = width * ss / (x1 - x0)
    W, H = width * ss, int((z1 - z0) * s)
    img = Image.new("RGB", (W, H), (236, 233, 226))
    dr = ImageDraw.Draw(img, "RGBA")
    P = lambda pts: [((x - x0) * s, (z - z0) * s) for x, z in pts]

    def poly(it, fill, outline=None):
        o = P(it["footprint"])
        if it.get("holes"):
            m = Image.new("L", (W, H), 0)
            md = ImageDraw.Draw(m)
            md.polygon(o, fill=255)
            for h in it["holes"]:
                md.polygon(P(h), fill=0)
            img.paste(fill[:3], (0, 0), m)
            if outline:
                dr.line(o + o[:1], fill=outline, width=ss)
        else:
            dr.polygon(o, fill=fill, outline=outline)

    def pl(pts, fill, w):
        dr.line(P(pts), fill=fill, width=max(1, int(w)), joint="curve")

    for g in sorted(L("green")["items"], key=lambda g: -g["areaM2"]):
        poly(g, GREEN.get(g["kind"], (180, 210, 155)))
    for g in L("ground")["items"]:
        poly(g, {"construction": (225, 215, 185), "parking": (215, 215, 215)}.get(g["kind"], (245, 242, 236)))
    for w in L("water")["items"]:
        poly(w, (140, 190, 220))
    for w in L("walks")["edges"]:
        if not w["tunnel"]:
            pl(w["points"], (190, 160, 150), 0.6 * max(ss, w["width"] * s * 0.6))
    for p in L("piers")["items"]:
        poly(p, (200, 185, 160)) if p["form"] == "area" else pl(p["points"], (200, 185, 160), 3 * s)
    for b in L("bridges")["items"]:
        if b["form"] == "area":
            poly(b, (225, 220, 210), (150, 140, 130))
    R = L("roads")
    rank = lambda e: RANK.get(e["class"].replace("_link", ""), 0)
    for e in sorted(R["edges"], key=lambda e: (e["layer"], rank(e))):
        if e["tunnel"]:
            pl(e["points"], (170, 160, 160), e["width"] * s * 0.5)
            continue
        col = ROAD.get(rank(e), (255, 255, 255))
        if e["bridge"]:
            pl(e["points"], (90, 80, 80), e["width"] * s + 2 * ss)
        pl(e["points"], col, max(ss, e["width"] * s))
    parts = [p for b in L("buildings")["items"] for p in b["parts"]]
    for p in sorted(parts, key=lambda p: p["height"]):
        col = height_colour(p["height"])
        poly(p, col, tuple(int(v * 0.8) for v in col))
    for t in L("trees")["items"]:
        (x, y), = P([(t["x"], t["z"])])
        r = max(1.5 * ss, t["crown"] * s / 2.5)
        dr.ellipse((x - r, y - r, x + r, y + r), fill=(50, 120, 60, 200))
    for r in L("rail")["items"]:
        if r["form"] == "line" and r["kind"] != "disused":
            pl(r["points"], (r.get("colour") or "#c04040") if len(r.get("colour") or "") == 7 else "#c04040", 1.5 * ss)
    for r in L("rail")["items"]:
        if r["form"] == "point" and r["kind"] in ("station", "entrance"):
            (x, y), = P([(r["x"], r["z"])])
            rr = (4 if r["kind"] == "station" else 1.8) * ss
            dr.rectangle((x - rr, y - rr, x + rr, y + rr), fill=(30, 30, 30), outline="white")
    for g in R["signals"]:
        if g["kind"] == "vehicle":
            (x, y), = P([(g["x"], g["z"])])
            rr = 2 * ss
            dr.ellipse((x - rr, y - rr, x + rr, y + rr), fill=(230, 40, 40), outline="white")
    img = img.resize((width, H // ss), Image.LANCZOS)
    dr = ImageDraw.Draw(img, "RGBA")
    f = font(22)
    label = title or f"{man['release']} {man['area']['name']}"
    tw = max(dr.textlength(label, font=f), 420)
    dr.rectangle((10, 10, 30 + tw, 92), fill=(255, 255, 255, 220))
    dr.text((20, 16), label, fill=(20, 20, 20), font=f)
    for i in range(300):
        dr.line((20 + i, 52, 20 + i, 66), fill=height_colour(math.expm1(i / 299 * math.log1p(290))))
    dr.text((20, 68), "0 m", fill=(40, 40, 40), font=font(16))
    dr.text((272, 68), "290 m", fill=(40, 40, 40), font=font(16))
    dr.text((335, 50), "building height", fill=(40, 40, 40), font=font(16))
    credit = "(c) OpenStreetMap contributors"
    cw = dr.textlength(credit, font=font(16))
    dr.rectangle((img.width - cw - 20, img.height - 30, img.width, img.height), fill=(255, 255, 255, 200))
    dr.text((img.width - cw - 10, img.height - 25), credit, fill=(40, 40, 40), font=font(16))
    img.save(out, quality=88)
