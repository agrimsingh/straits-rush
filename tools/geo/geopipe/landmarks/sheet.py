"""Contact sheet and overview images of landmark sites over the base layers."""
import math, os
import shapely
from shapely.geometry import LineString, box
from shapely.strtree import STRtree
from PIL import Image, ImageDraw

from ..common import read_json, unshape, polys
from ..render import font


class Canvas:
    def __init__(self, base):
        def load(n, key="items"):
            f = os.path.join(base, n + ".json")
            return read_json(f)[key] if os.path.exists(f) else []
        self.layers = []
        spec = [
            ([(unshape(g), (205, 222, 196)) for g in load("green")]),
            ([(unshape(g), (170, 204, 226)) for g in load("water")]),
            ([(LineString(e["points"]), ((250, 236, 205), e["width"])) for e in load("roads", "edges") if not e["tunnel"]]),
            ([(unshape(b), (200, 194, 186)) for b in load("buildings")]),
        ]
        for items in spec:
            self.layers.append((items, STRtree([g for g, _ in items])))

    def draw(self, cx, cz, half, W, H):
        s = min(W, H) / (2 * half)
        img = Image.new("RGB", (W, H), (238, 236, 232))
        dr = ImageDraw.Draw(img, "RGBA")
        P = lambda pts: [((x - cx) * s + W / 2, (z - cz) * s + H / 2) for x, z in pts]
        view = box(cx - W / 2 / s, cz - H / 2 / s, cx + W / 2 / s, cz + H / 2 / s)
        for li, (items, tree) in enumerate(self.layers):
            for j in sorted(tree.query(view)):
                g, st = items[j]
                if li == 2:
                    dr.line(P(g.coords), fill=st[0], width=max(1, int(st[1] * s)))
                elif g.interiors:
                    m = Image.new("L", (W, H), 0)
                    md = ImageDraw.Draw(m)
                    for p in polys((g if g.is_valid else shapely.make_valid(g)).intersection(view.buffer(5))):
                        md.polygon(P(p.exterior.coords), fill=255)
                        for h in p.interiors:
                            md.polygon(P(h.coords), fill=0)
                    img.paste(st, (0, 0), m)
                else:
                    dr.polygon(P(g.exterior.coords), fill=st, outline=(170, 164, 156) if li == 3 else None)
        return img, dr, P, s


def rings(site):
    return [site] + site.get("extraFootprints", [])


def arrow(dr, P, site, length, colour=(220, 30, 30), w=3):
    a, h = site["anchor"], site["heading"]
    (x, y), = P([(a["x"], a["z"])])
    dx, dy = -math.sin(h), -math.cos(h)
    ex, ey = x + dx * length, y + dy * length
    for col, ww in (((255, 255, 255), w + 3), (colour, w)):
        dr.line((x, y, ex, ey), fill=col, width=ww)
        k = 5 + 2 * w
        tri = [(ex + dx * k, ey + dy * k), (ex - dx * k - dy * k, ey - dy * k + dx * k), (ex - dx * k + dy * k, ey - dy * k - dx * k)]
        dr.polygon(tri, fill=col, outline="white")
    dr.ellipse((x - w - 2, y - w - 2, x + w + 2, y + w + 2), fill=(20, 20, 20), outline="white")


def corners(o):
    fx, fz = -math.sin(o["heading"]), -math.cos(o["heading"])
    rx, rz = -fz, fx
    L, W = o["length"] / 2, o["width"] / 2
    return [(o["cx"] + fx * a + rx * b, o["cz"] + fz * a + rz * b) for a, b in ((L, W), (L, -W), (-L, -W), (-L, W), (L, W))]


def fill(dr, P, site, col, edge):
    for r in rings(site):
        o = P(r["footprint"])
        if not r["holes"]:
            dr.polygon(o, fill=col, outline=edge)
            continue
        for t in polys(shapely.constrained_delaunay_triangles(unshape(r))):
            dr.polygon(P(t.exterior.coords), fill=col)
        for q in [o] + [P(h) for h in r["holes"]]:
            dr.line(q + q[:1], fill=edge, width=1)


SUB = [(30, 110, 220), (20, 150, 90), (150, 60, 190), (230, 120, 20)]


def tile(cv, site, size=400, arrows_sub=True):
    pts = corners(site["obb"])
    xs, zs = [p[0] for p in pts], [p[1] for p in pts]
    half = max(max(max(xs) - min(xs), max(zs) - min(zs)) * 0.7, 60 if site["kind"] == "tower" else 40)
    img, dr, P, s = cv.draw((max(xs) + min(xs)) / 2, (max(zs) + min(zs)) / 2 - 15 / size * 2 * half, half, size, size)
    fill(dr, P, site, (240, 150, 40, 110), (190, 90, 0, 255))
    subs = site.get("subsites", [])
    for i, sb in enumerate(subs):
        c = SUB[i % 4]
        fill(dr, P, sb, c + (70,), c + (255,))
        if sb.get("axis"):
            dr.line(P(sb["axis"]), fill=c + (255,), width=3)
    dr.line(P(corners(site["obb"])), fill=(60, 60, 60, 150), width=1)
    if site.get("axis"):
        dr.line(P(site["axis"]), fill=(20, 80, 200, 255), width=3)
    if arrows_sub and len(subs) <= 8:
        for i, sb in enumerate(subs):
            arrow(dr, P, sb, size * 0.07, SUB[i % 4], 2)
    arrow(dr, P, site, size * 0.17)
    if len(subs) > 8:
        for sb in subs:
            h = sb["dimensions"].get("height")
            if h and not sb.get("axis"):
                (x, y), = P([(sb["anchor"]["x"], sb["anchor"]["z"])])
                dr.text((x + 5, y - 7), f"{h:g}", fill="black", font=font(13), stroke_width=2, stroke_fill="white")
    dr.rectangle((0, 0, size, 40), fill=(255, 255, 255, 230))
    dr.text((8, 3), site["id"], fill="black", font=font(16))
    d = site["dimensions"]
    fmt = lambda v: "-" if v is None else f"{v:g}"
    dr.text((8, 22), f"{site['bearingDeg']:.0f} deg  h={fmt(d['height'])}  {fmt(d['length'])}x{fmt(d['width'])}  [{half * 2:.0f} m view]", fill=(60, 60, 60), font=font(13))
    dr.text((size - 22, 46), "N", fill="black", font=font(15), stroke_width=2, stroke_fill="white")
    return img


def contact_sheet(base, sites, out, cols=4, size=400):
    rows = math.ceil(len(sites) / cols)
    cv = Canvas(base) if isinstance(base, str) else base
    img = Image.new("RGB", (cols * size + (cols - 1) * 4, rows * (size + 4) + 24), (60, 60, 60))
    for i, st in enumerate(sites):
        img.paste(tile(cv, st, size), ((i % cols) * (size + 4), (i // cols) * (size + 4)))
    ImageDraw.Draw(img).text((8, img.height - 20), "Red arrow = front. North up. (c) OpenStreetMap contributors", fill="white", font=font(14))
    img.save(out, quality=88)


def overview(base, sites, out, bounds, width=1600):
    cv = Canvas(base) if isinstance(base, str) else base
    x0, z0, x1, z1 = bounds
    H = int(width * (z1 - z0) / (x1 - x0))
    img, dr, P, s = cv.draw((x0 + x1) / 2, (z0 + z1) / 2, min(x1 - x0, z1 - z0) / 2, width, H)
    col = {1: (220, 60, 30), 2: (235, 140, 20), 3: (70, 100, 210)}
    for st in sites:
        c = col[st["tier"]]
        fill(dr, P, st, c + (190,), c + (255,))
        if st.get("axis"):
            dr.line(P(st["axis"]), fill=c + (255,), width=5)
    for st in sites:
        arrow(dr, P, st, 16, (150, 0, 0), 2)
        (x, y), = P([(st["anchor"]["x"], st["anchor"]["z"])])
        dr.text((x + 8, y + 4), st["id"], fill="black", font=font(15), stroke_width=3, stroke_fill="white")
    dr.text((10, H - 24), "Landmark sites by tier (red 1, orange 2, blue 3). (c) OpenStreetMap contributors", fill="black", font=font(16), stroke_width=3, stroke_fill="white")
    img.save(out, quality=88)
