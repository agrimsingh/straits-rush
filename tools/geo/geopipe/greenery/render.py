"""Review maps: python -m geopipe.greenery.render BASE OUT PNG [--area=x0,z0,x1,z1] [--mode trees|canopy|green]"""
import argparse, os
import numpy as np
from PIL import Image, ImageDraw

from ..common import read_json
from ..render import font

KIND = {"rain-tree": (24, 100, 40), "angsana": (214, 160, 20), "broadleaf": (88, 160, 70), "palm": (20, 170, 170),
        "frangipani": (225, 70, 140), "shrub-tree": (170, 190, 50), "mangrove": (60, 70, 160)}
GREEN = {"osm": (190, 225, 165), "nparks": (235, 150, 60), "ura": (150, 120, 220), "ncs": (90, 180, 200), "canopy": (230, 200, 60)}
PLANT = {"strip": (200, 60, 120), "hedge": (30, 80, 30), "planter": (240, 120, 30), "shrub-bed": (150, 90, 200)}


def load_canopy(src):
    m = read_json(os.path.join(src, "canopy.json"))["raster"]
    raw = np.fromfile(os.path.join(src, m["file"]), np.uint8)
    return m, {b["name"]: raw[b["offset"]:b["offset"] + b["length"]].reshape(m["height"], m["width"]) * b["scale"] + b["bias"] for b in m["bands"]}


def render(base, src, out, bounds=None, mode="trees", width=1600, title=None):
    B = lambda n: read_json(os.path.join(base, f"{n}.json"))
    O = lambda n: read_json(os.path.join(src, f"{n}.json"))
    c = B("manifest")["coverage"]
    x0, z0, x1, z1 = bounds or (c["minX"], c["minZ"], c["maxX"], c["maxZ"])
    ss = 2
    s = width * ss / (x1 - x0)
    W, H = width * ss, int((z1 - z0) * s)
    img = Image.new("RGB", (W, H), (150, 190, 215))
    dr = ImageDraw.Draw(img, "RGBA")
    P = lambda pts: [((x - x0) * s, (z - z0) * s) for x, z in pts]
    vis = lambda it: (lambda a: a[:, 0].max() > x0 and a[:, 0].min() < x1 and a[:, 1].max() > z0 and a[:, 1].min() < z1)(np.array(it.get("footprint") or it["points"]))

    def poly(it, fill, outline=None):
        if not vis(it):
            return
        o = P(it["footprint"])
        if it.get("holes"):
            a = np.array(o)
            bx, by = max(int(a[:, 0].min()), 0), max(int(a[:, 1].min()), 0)
            ex, ey = min(int(a[:, 0].max()) + 1, W), min(int(a[:, 1].max()) + 1, H)
            if ex > bx and ey > by:
                m = Image.new("L", (ex - bx, ey - by), 0)
                md = ImageDraw.Draw(m)
                md.polygon([(x - bx, y - by) for x, y in o], fill=fill[3] if len(fill) == 4 else 255)
                for h in it["holes"]:
                    md.polygon([(x - bx, y - by) for x, y in P(h)], fill=0)
                img.paste(tuple(fill[:3]), (bx, by), m)
        else:
            dr.polygon(o, fill=fill, outline=outline)

    def pl(pts, fill, w):
        dr.line(P(pts), fill=fill, width=max(ss, int(w * s)), joint="curve")

    for l in B("land")["items"]:
        poly(l, (238, 235, 228))
    G = O("green")
    if mode == "green":
        for it in sorted(G["items"], key=lambda i: -i["areaM2"]):
            poly(it, GREEN[it["source"]])
    elif mode == "trees":
        for it in sorted(G["items"], key=lambda i: -i["areaM2"]):
            poly(it, (205, 210, 180) if it["kind"] == "pitch" else (205, 222, 185))
    for g in B("ground")["items"]:
        poly(g, (225, 210, 190) if g["kind"] == "construction" else (228, 226, 222))
    for w in B("water")["items"]:
        poly(w, (150, 190, 215))
    for w in B("walks")["edges"]:
        if not w["tunnel"] and vis(w) and s > 1.5:
            pl(w["points"], (200, 175, 165), min(w["width"], 6))
    for e in B("roads")["edges"]:
        if not e["tunnel"] and vis(e):
            pl(e["points"], (255, 255, 255) if mode != "canopy" else (250, 250, 250), e["width"])
    for b in B("buildings")["items"]:
        poly(b, (190, 182, 178))
    legend = []
    if mode == "canopy":
        m, bands = load_canopy(src)
        hv, cv = bands["height"], bands["cover"]
        t = np.clip((hv - 3) / 18, 0, 1)[..., None]
        lo, hi = np.array([170, 210, 90]), np.array([10, 70, 40])
        rgba = np.concatenate([lo + (hi - lo) * t, (cv * 255)[..., None]], -1).astype(np.uint8)
        ov = Image.fromarray(rgba, "RGBA")
        k = s * m["cellSize"]
        ov = ov.transform((W, H), Image.AFFINE, (1 / k, 0, (x0 - m["originX"]) / m["cellSize"], 0, 1 / k, (z0 - m["originZ"]) / m["cellSize"]))
        img.paste(ov, (0, 0), ov)
        dr = ImageDraw.Draw(img, "RGBA")
        legend = [(f"{h} m", tuple(int(v) for v in lo + (hi - lo) * ((h - 3) / 18))) for h in (3, 9, 15, 21)]
    elif mode == "green":
        for zn in G["zones"]:
            o = P(zn["footprint"])
            dr.line(o + o[:1], fill=(200, 30, 30), width=3 * ss)
        for r in G["routes"]:
            dr.line(P(r["points"]), fill=(20, 60, 200) if r["kind"] == "park-connector" else (220, 0, 160), width=3 * ss)
        legend = [(k, v) for k, v in GREEN.items()] + [("designation zone", (200, 30, 30)), ("park connector", (20, 60, 200)), ("nature way", (220, 0, 160))]
    else:
        if s > 1.5:
            for it in O("planting")["items"]:
                if vis(it):
                    poly({**it, "holes": []}, PLANT[it["kind"]]) if it["form"] == "area" else pl(it["points"], PLANT[it["kind"]], it["width"])
        T = [t for t in O("trees")["items"] if x0 - 15 < t["x"] < x1 + 15 and z0 - 15 < t["z"] < z1 + 15]
        for t in sorted(T, key=lambda t: t["height"]):
            (x, y), = P([(t["x"], t["z"])])
            r = max(1.3 * ss, t["crown"] / 2 * s)
            col = KIND[t["kind"]]
            dr.ellipse((x - r, y - r, x + r, y + r), fill=col + (170 if s > 1.5 else 230,),
                       outline=((0, 0, 0) if not t["estimated"] else tuple(int(v * 0.6) for v in col)) if s > 1.5 else None, width=ss * (1 if t["estimated"] else 2))
            if s > 3:
                dr.ellipse((x - 2 * ss, y - 2 * ss, x + 2 * ss, y + 2 * ss), fill=(60, 30, 10))
            if t.get("heritage"):
                q = max(r, 4 * ss)
                dr.ellipse((x - q, y - q, x + q, y + q), outline=(255, 0, 0), width=2 * ss)
        legend = list(KIND.items()) + [("heritage tree", (255, 0, 0))] + ([(f"{k}", v) for k, v in PLANT.items()] if s > 1.5 else [])
    img = img.resize((width, H // ss), Image.LANCZOS)
    dr = ImageDraw.Draw(img, "RGBA")
    f, f2 = font(22), font(16)
    tw = max(dr.textlength(title or mode, font=f), 260)
    dr.rectangle((10, 10, 30 + tw, 54 + 22 * len(legend)), fill=(255, 255, 255, 225))
    dr.text((20, 16), title or mode, fill=(20, 20, 20), font=f)
    for i, (k, col) in enumerate(legend):
        dr.rectangle((20, 52 + 22 * i, 36, 68 + 22 * i), fill=col)
        dr.text((44, 51 + 22 * i), k, fill=(30, 30, 30), font=f2)
    credit = "(c) OpenStreetMap contributors; NParks/URA via data.gov.sg; Meta & WRI CHMv2; Gaw, Yee & Richards 2019; Copernicus Sentinel data"
    cw = dr.textlength(credit, font=font(13))
    dr.rectangle((img.width - cw - 16, img.height - 24, img.width, img.height), fill=(255, 255, 255, 210))
    dr.text((img.width - cw - 8, img.height - 20), credit, fill=(40, 40, 40), font=font(13))
    img.save(out, quality=88)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("base"); ap.add_argument("src"); ap.add_argument("out")
    ap.add_argument("--area"); ap.add_argument("--mode", default="trees"); ap.add_argument("--title")
    ap.add_argument("--width", type=int, default=1600)
    a = ap.parse_args()
    render(a.base, a.src, a.out, [float(v) for v in a.area.split(",")] if a.area else None, a.mode, a.width, a.title)
