"""Review images: python -m geopipe.buildings_v1.review BASE OUT DIR"""
import os, sys

from PIL import Image, ImageDraw

from ..common import read_json
from ..render import font

COL = {"glass-tower": (60, 130, 220), "brutalist": (120, 110, 100), "colonial": (240, 200, 60), "shophouse": (225, 90, 60),
       "condo": (70, 180, 120), "hdb": (170, 90, 200), "modern-midrise": (175, 175, 175), "mall": (240, 110, 180),
       "worship": (255, 150, 0), "hawker": (200, 40, 110), "industrial": (90, 70, 50), "landed": (160, 210, 90),
       "canopy": (120, 210, 220), "station": (20, 20, 20), "construction": (255, 230, 0), "utility": (100, 100, 140)}


def canvas(base, bounds, width):
    x0, z0, x1, z1 = bounds
    s = width / (x1 - x0)
    img = Image.new("RGB", (width, int((z1 - z0) * s)), (244, 242, 238))
    dr = ImageDraw.Draw(img)
    P = lambda pts: [((x - x0) * s, (z - z0) * s) for x, z in pts]
    for w in read_json(os.path.join(base, "water.json"))["items"]:
        dr.polygon(P(w["footprint"]), fill=(190, 215, 232))
    for e in read_json(os.path.join(base, "roads.json"))["edges"]:
        dr.line(P(e["points"]), fill=(255, 255, 255), width=max(1, int(e["width"] * s * 0.7)))
    return img, dr, P


def legend(dr, title, entries):
    dr.rectangle((8, 8, 290, 46 + 24 * len(entries)), fill=(255, 255, 255), outline=(150, 150, 150))
    dr.text((18, 14), title, fill=(0, 0, 0), font=font(20))
    for i, (k, c) in enumerate(entries):
        y = 44 + 24 * i
        dr.rectangle((18, y, 38, y + 18), fill=c, outline=(60, 60, 60))
        dr.text((46, y), k, fill=(20, 20, 20), font=font(17))


def credit(img):
    dr = ImageDraw.Draw(img)
    t = "(c) OpenStreetMap contributors; data.gov.sg (HDB, URA, NEA)"
    dr.text((img.width - 470, img.height - 22), t, fill=(60, 60, 60), font=font(15))


def change_col(d):
    if d is None:
        return (225, 225, 225)
    return (190, 30, 30) if d > 15 else (240, 140, 90) if d > 0 else (30, 70, 190) if d < -15 else (120, 170, 235)


def main(base, out, dst):
    L = read_json(os.path.join(out, "buildings.json"))
    B, c = L["items"], L["coverage"]
    bounds = (c["minX"], c["minZ"], c["maxX"], c["maxZ"])
    os.makedirs(dst, exist_ok=True)
    parts = sorted(((p, b) for b in B if not b.get("hidden") for p in b["parts"]), key=lambda t: t[0]["height"])
    cnt = {}
    for b in B:
        cnt[b["typology"]] = cnt.get(b["typology"], 0) + 1

    img, dr, P = canvas(base, bounds, 1600)
    for p, b in parts:
        dr.polygon(P(p["footprint"]), fill=COL[p.get("typology", b["typology"])])
    legend(dr, "v1 building typology", [(f"{k} ({cnt.get(k, 0)})", v) for k, v in COL.items()])
    credit(img)
    img.save(os.path.join(dst, "typology.jpg"), quality=88)

    img, dr, P = canvas(base, bounds, 1600)
    for b in B:
        dr.polygon(P(b["footprint"]), fill=change_col(b["height"] - b["heightV0"] if "heightV0" in b else None))
    legend(dr, "height change v0 to v1", [("unchanged", change_col(None)), ("+0..15 m", change_col(1)), ("> +15 m", change_col(20)),
                                          ("-0..15 m", change_col(-1)), ("< -15 m", change_col(-20))])
    credit(img)
    img.save(os.path.join(dst, "height-change.jpg"), quality=88)

    shops = [b["centroid"] for b in B if b["typology"] == "shophouse"]
    if shops:
        # densest 512 m window of shophouses
        cell = {}
        for x, z in shops:
            k = (int(x // 256), int(z // 256))
            cell[k] = cell.get(k, 0) + 1
        k = max(cell, key=cell.get)
        cx, cz = k[0] * 256 + 128, k[1] * 256 + 128
        img, dr, P = canvas(base, (cx - 300, cz - 220, cx + 300, cz + 220), 1600)
        for b in B:
            x, z = b["centroid"]
            if abs(x - cx) > 400 or abs(z - cz) > 320:
                continue
            dr.polygon(P(b["footprint"]), fill=COL[b["typology"]], outline=(255, 255, 255))
            f = b["footprint"]
            for i in b.get("frontEdges", []):
                dr.line(P([f[i], f[(i + 1) % len(f)]]), fill=(0, 0, 0), width=4)
        legend(dr, "front edges (black)", [(k, COL[k]) for k in ("shophouse", "colonial", "worship", "hdb", "modern-midrise")])
        credit(img)
        img.save(os.path.join(dst, "front-edges.jpg"), quality=88)


if __name__ == "__main__":
    main(*sys.argv[1:4])
