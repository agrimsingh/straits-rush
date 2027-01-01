"""Review renders: python -m geopipe.streets.render BASE OUT IMAGE cx cz size [title]"""
import math, os, sys
from PIL import Image, ImageDraw

from ..common import read_json
from ..render import font

PAINT = {"white": (245, 245, 240), "yellow": (255, 205, 40), "red": (235, 70, 60), "black": (30, 30, 30)}
POINTS = {"signal": (60, 230, 120), "sign": (90, 170, 255), "lamp_post": (255, 240, 150), "bollard": (180, 180, 180),
          "control_box": (200, 120, 255), "taxi_stand": (255, 150, 0), "bicycle_parking": (120, 255, 230), "bench": (230, 160, 110),
          "bin": (140, 200, 140), "hydrant": (255, 60, 60), "post_box": (255, 90, 160), "mirror": (200, 255, 255)}


def load(base, out):
    d = {n: read_json(os.path.join(base, f"{n}.json")) for n in ("roads", "walks", "buildings", "water", "green")}
    d.update({n: read_json(os.path.join(out, f"{n}.json")) for n in ("kerbs", "markings", "crossings", "furniture", "structures", "paths", "road-extras")})
    return d


def render(d, path, cx, cz, size, title="", width=1600, level=0):
    ss = 2
    x0, z0 = cx - size / 2, cz - size / 2
    s = width * ss / size
    W = width * ss
    px = lambda m: max(1, int(round(m * s)))
    img = Image.new("RGB", (W, W), (78, 80, 84))
    dr = ImageDraw.Draw(img, "RGBA")
    P = lambda pts: [((x - x0) * s, (z - z0) * s) for x, z in pts]
    vis = lambda x, z, m=0: abs(x - cx) < size / 2 + m and abs(z - cz) < size / 2 + m

    def near(pts, m=40):
        xs = [p[0] for p in pts]; zs = [p[1] for p in pts]
        return max(xs) > x0 - m and min(xs) < x0 + size + m and max(zs) > z0 - m and min(zs) < z0 + size + m

    def arrow(x, z, h, L, col, w=2):
        (a, b), = P([(x, z)])
        dx, dz = -math.sin(h), -math.cos(h)
        L *= s
        c, e = (a + dx * L, b + dz * L), L * 0.35
        dr.line([(a, b), c], fill=col, width=w * ss)
        dr.polygon([c, (c[0] - dx * e - dz * e * 0.6, c[1] - dz * e + dx * e * 0.6), (c[0] - dx * e + dz * e * 0.6, c[1] - dz * e - dx * e * 0.6)], fill=col)

    ok = lambda it: (it["level"] > 0) == (level > 0) and (it["level"] < 0) == (level < 0)
    for n, col in (("green", (74, 98, 70)), ("water", (60, 95, 125)), ("buildings", (120, 116, 112))):
        for it in d[n]["items"]:
            if near(it["footprint"]):
                dr.polygon(P(it["footprint"]), fill=col)
    for it in d["structures"]["items"]:
        if it["form"] == "area" and it["kind"] != "culvert" and near(it["footprint"]):
            col = {"linkway": (120, 200, 255, 90), "underpass": (200, 120, 255, 70), "vehicle_tunnel": (200, 120, 255, 25)}.get(it["kind"], (255, 160, 90, 90 if it["kind"] in ("overhead_bridge", "footbridge") else 30))
            dr.polygon(P(it["footprint"]), fill=col, outline=col[:3])
    for it in d["paths"]["items"]:
        if near(it["points"]):
            dr.line(P(it["points"]), fill=(190, 90, 80, 150) if it["kind"] == "cycling_path" else (170, 160, 140, 130), width=px(it["width"]))
    # v0 base reference
    for e in d["walks"]["edges"]:
        if not e["tunnel"] and near(e["points"]):
            dr.line(P(e["points"]), fill=(255, 120, 220, 150), width=ss)
    ext = {r["edge"]: r for r in d["road-extras"]["items"]}
    for e in d["roads"]["edges"]:
        if e["tunnel"] != (level < 0) or not near(e["points"]):
            continue
        dr.line(P(e["points"]), fill=(0, 220, 255, 130), width=3)
        r = ext.get(e["id"])
        pts = e["points"]
        if r and r["measuredWidth"] and e["length"] > 12:
            k = len(pts) // 2
            (ax, az), (bx, bz) = pts[k - 1], pts[k]
            L = math.hypot(bx - ax, bz - az) or 1
            ux, uz = (bx - ax) / L, (bz - az) / L
            mx, mz = (ax + bx) / 2, (az + bz) / 2
            dr.line(P([(mx + uz * r["kerbLeft"], mz - ux * r["kerbLeft"]), (mx - uz * r["kerbRight"], mz + ux * r["kerbRight"])]), fill=(0, 220, 255, 255), width=ss)
    styles = d["markings"]["styles"]
    for it in d["crossings"]["items"]:
        if near(it["points"]) and level == 0:
            col = (255, 255, 255, 70) if it["subtype"] == "zebra" else (80, 200, 120, 70) if it["subtype"] == "signalised" else (150, 150, 255, 70)
            dr.line(P(it["points"]), fill=col, width=px(it["width"]))
    for it in d["markings"]["items"]:
        if not ok(it):
            continue
        col = PAINT.get(it["colour"], PAINT["white"])
        if it["form"] == "line" and near(it["points"]):
            st = styles[it["code"]]
            pts = it["points"]
            if st.get("dash") and it["code"] != "A4":
                on, off = st["dash"]
                on2, phase = True, on
                for (ax, az), (bx, bz) in zip(pts, pts[1:]):
                    L, t = math.hypot(bx - ax, bz - az), 0.0
                    while t < L:
                        stp = min(phase, L - t)
                        if on2:
                            dr.line(P([(ax + (bx - ax) * t / L, az + (bz - az) * t / L), (ax + (bx - ax) * (t + stp) / L, az + (bz - az) * (t + stp) / L)]), fill=col, width=px(st["width"]) + (ss if st.get("double") else 0))
                        t += stp; phase -= stp
                        if phase <= 1e-6:
                            on2 = not on2; phase = on if on2 else off
            else:
                dr.line(P(pts), fill=col, width=px(st["width"] * (2.2 if st.get("double") else 1)))
        elif it["form"] == "area" and near(it["footprint"]):
            if it["kind"] == "yellow_box":
                dr.polygon(P(it["footprint"]), fill=(255, 205, 40, 40), outline=col, width=px(0.4))
                for st in it["strokes"]:
                    dr.line(P(st), fill=col, width=px(0.2))
            elif it["kind"] == "street_paint":
                dr.polygon(P(it["footprint"]), fill=(200, 60, 50, 140))
        elif it["form"] == "point" and vis(it["x"], it["z"]):
            if it["kind"] == "arrow":
                arrow(it["x"], it["z"], it["heading"], 5, col)
            else:
                (a, b), = P([(it["x"], it["z"])])
                dr.text((a, b), it["text"], fill=col, font=font(11 * ss), anchor="mm")
    for it in d["kerbs"]["items"]:
        if ok(it) and near(it["points"]):
            dr.line(P(it["points"]), fill=(255, 110, 30), width=2 * ss)
    for it in d["structures"]["items"]:
        if it["kind"] == "gantry" and near(it["points"]):
            dr.line(P(it["points"]), fill=(40, 120, 255), width=4 * ss)
    for it in d["furniture"]["items"]:
        if not ok(it):
            continue
        if it["form"] == "line":
            if near(it["points"]):
                col = {"hump": (255, 200, 0), "strips": (255, 230, 100), "guard_rail": (160, 160, 255), "pickup_bay": (255, 140, 0)}.get(it["kind"], (110, 210, 110))
                dr.line(P(it["points"]), fill=col, width=3 * ss)
        elif vis(it["x"], it["z"]):
            col = POINTS.get(it["kind"], (220, 220, 220))
            (a, b), = P([(it["x"], it["z"])])
            r = (3 if it["kind"] != "bollard" else 2) * ss
            if it["kind"] in ("signal", "sign", "lamp_post"):
                arrow(it["x"], it["z"], it["heading"], 2.2 if it["kind"] != "sign" else 1.6, col, 1)
            dr.ellipse((a - r, b - r, a + r, b + r), fill=col, outline=(20, 20, 20))
    for g in d["roads"]["signals"]:
        if g["kind"] == "vehicle" and vis(g["x"], g["z"]):
            (a, b), = P([(g["x"], g["z"])])
            r = 6 * ss
            dr.ellipse((a - r, b - r, a + r, b + r), outline=(0, 220, 255), width=2 * ss)
    top = img.resize((width, width), Image.LANCZOS)
    img = Image.new("RGB", (width, width + 170), (22, 23, 26)); img.paste(top, (0, 0))
    dr = ImageDraw.Draw(img)
    legend = [((0, 200, 235), "v0 OSM centrelines, signal nodes, measured width"), ((255, 120, 220), "v0 OSM footpaths"),
              ((255, 110, 30), "LTA kerbs"), ((245, 245, 240), "LTA lane markings and arrows"),
              ((255, 205, 40), "yellow boxes, bus lanes, no-parking lines"), ((60, 230, 120), "signal heads / signalised crossings"),
              ((150, 150, 150), "zebra crossings (grey tint)"), ((90, 170, 255), "traffic signs"), ((255, 240, 150), "lamp posts")]
    dr.text((20, width + 12), f"{title}   ({size:.0f} m across, north up)", fill="white", font=font(24))
    for k, (c, t) in enumerate(legend):
        x, y = 20 + (k % 3) * 530, width + 56 + (k // 3) * 28
        dr.rectangle((x, y + 6, x + 26, y + 14), fill=c); dr.text((x + 36, y), t, fill="white", font=font(18))
    dr.text((20, width + 142), "LTA DataMall, Singapore Open Data Licence 1.0. (c) OpenStreetMap contributors", fill=(170, 170, 170), font=font(16))
    img.save(path, quality=88)


def overview(d, path, width=1600):
    c = d["kerbs"]["coverage"]
    x0, z0, x1, z1 = c["minX"], c["minZ"], c["maxX"], c["maxZ"]
    ss = 2; s = width * ss / (x1 - x0); H = int((z1 - z0) * s)
    img = Image.new("RGB", (width * ss, H), (22, 24, 28)); dr = ImageDraw.Draw(img, "RGBA")
    P = lambda pts: [((x - x0) * s, (z - z0) * s) for x, z in pts]
    for w in d["water"]["items"]:
        dr.polygon(P(w["footprint"]), fill=(25, 45, 70))
    for b in d["buildings"]["items"]:
        dr.polygon(P(b["footprint"]), fill=(48, 50, 56))
    ext = {r["edge"]: r for r in d["road-extras"]["items"]}
    ramp = [(70, 90, 160), (60, 170, 170), (140, 210, 90), (250, 190, 50), (250, 80, 60)]
    for e in d["roads"]["edges"]:
        r = ext.get(e["id"], {})
        f = (r.get("trafficFlow") or {}).get("vehiclesPerHour")
        col = ramp[min(4, int(f / 600))] if f else (85, 85, 90)
        w = max(ss, int((r.get("measuredWidth") or e["width"]) * s * 2.2)) if f else ss
        dr.line(P(e["points"]), fill=col + ((110,) if e["tunnel"] else (255,)), width=w)
    for e in d["roads"]["edges"]:
        if ext.get(e["id"], {}).get("busLane"):
            dr.line(P(e["points"]), fill=(255, 255, 255, 170), width=max(2, ss))
    img = img.resize((width, H // ss), Image.LANCZOS); dr = ImageDraw.Draw(img, "RGBA")
    dr.rectangle((10, 10, 760, 100), fill=(10, 10, 12, 220))
    dr.text((22, 18), "Peak-hour traffic per road edge (thin white core = bus lane)", fill="white", font=font(22))
    for k, col in enumerate(ramp):
        dr.rectangle((22 + 140 * k, 66, 46 + 140 * k, 80), fill=col); dr.text((52 + 140 * k, 62), f"{'<600' if k == 0 else str(600 * k) + '+'}", fill="white", font=font(17))
    img.save(path, quality=88)


if __name__ == "__main__":
    a = sys.argv[1:]
    d = load(a[0], a[1])
    if a[3] == "overview":
        overview(d, a[2])
    else:
        render(d, a[2], *map(float, a[3:6]), *(a[6:7]), level=int(a[7]) if len(a) > 7 else 0)
