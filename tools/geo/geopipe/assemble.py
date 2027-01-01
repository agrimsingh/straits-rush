"""Assemble a release from a base layer dir plus per-topic override dirs."""
import argparse, datetime, re, shutil
from pathlib import Path
import numpy as np

from .common import read_json, write_json


def strip_front(text):
    return re.sub(r"\A---\n.*?\n---\n", "", text, flags=re.S).strip()


def demote(text):
    return re.sub(r"^(#+) ", lambda m: "#" + m.group(1) + " ", text, flags=re.M)


def count(body):
    if isinstance(body.get("items"), list):
        return len(body["items"])
    c = {k: len(v) for k, v in body.items() if isinstance(v, list) and k not in ("sources", "licences")}
    return c


class Grid:
    def __init__(self, d):
        m = read_json(d / "terrain.json")
        self.m = m
        dt = "<u2" if "16" in m["encoding"] else "<f4"
        a = np.fromfile(d / m.get("file", "terrain.bin"), dt).reshape(m["height"], m["width"]).astype("f8")
        if dt == "<u2":
            a = m.get("offset", 0) + m.get("scale", 1) * a
        self.a = a

    def at(self, x, z):
        m = self.m
        fx = min(max((x - m["x0"]) / m["spacing"], 0), m["width"] - 1.0001)
        fz = min(max((z - m["z0"]) / m["spacing"], 0), m["height"] - 1.0001)
        i, j = int(fx), int(fz)
        u, v = fx - i, fz - j
        a = self.a
        return float((a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v)


def seat(items, g, inherit=None):
    """Refresh landmark anchor heights the same way geopipe.landmarks does."""
    for it in items:
        an = it.get("anchor")
        if not isinstance(an, dict):
            continue
        axis = it.get("axis")
        if inherit is not None:
            y = inherit
        elif axis and it.get("kind") == "bridge":
            y = (g.at(*axis[0][:2]) + g.at(*axis[-1][:2])) / 2
        else:
            y = g.at(an["x"], an["z"])
        an["y"] = round(y, 2)
        it["anchorYSource"] = "terrain"
        seat(it.get("subsites") or [], g, y)


SKIP = {"policy", "geocoded"}


def fill_addresses(B, fill, min_conf=0.6):
    """Merge OneMap fills into buildings, recording provenance per building in `enriched`."""
    if not fill.get("policy", {}).get("ship"):
        return 0
    by = {b["id"]: b for b in B["items"]}
    n = 0

    def note(b, src, fields):
        e = b.setdefault("enriched", {"source": src["source"], "licence": src["licence"], "fields": []})
        e["fields"] += [f for f in fields if f not in e["fields"]]

    for c in fill.get("conflicts", []):
        b, new = by.get(c["id"]), c["onemap"].get("address")
        if b and new and c["match"].get("method") != "nearest-fallback" and b.get("address") == c["osm"].get("address"):
            b["address"] = dict(new)
            note(b, c, ["address"])
            n += 1
    for it in fill["items"]:
        b = by.get(it["id"])
        if not b or it["match"]["confidence"] < min_conf:
            continue
        got = []
        if it.get("name") and not b.get("name"):
            b["name"] = it["name"]
            got.append("name")
        if it.get("address"):
            cur = dict(b.get("address") or {k: None for k in it["address"]})
            same = all(not cur.get(k) or cur.get(k) == it["address"].get(k) for k in ("houseNumber", "street", "postcode"))
            add = [k for k in ("houseNumber", "street", "postcode") if not cur.get(k) and it["address"].get(k)]
            if same and add:
                for k in add:
                    cur[k] = it["address"][k]
                cur["text"] = it["address"]["text"]
                b["address"] = cur
                got += [f"address.{k}" for k in add]
        if got:
            note(b, it, got)
            n += 1
    if n and "onemap" not in B.get("sources", []):
        B.setdefault("sources", []).append("onemap")
        B["attribution"] = fill["policy"].get("attribution")
    return n


def assemble(base, topics, out, release="v1", schema=None):
    base, out = Path(base), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for f in out.iterdir():
        if f.is_file():
            f.unlink()
    man = read_json(base / "manifest.json")
    for f in base.iterdir():
        if f.suffix in (".json", ".bin"):
            shutil.copy(f, out / f.name)
    docs, credits, fill = [], [], None
    for t in map(Path, topics):
        for f in sorted(t.iterdir()):
            if f.suffix == ".json" and f.stem in SKIP:
                continue
            if f.name == "address-fill.json":
                fill = read_json(f)
                continue
            if f.suffix in (".json", ".bin", ".png"):
                body = read_json(f) if f.suffix == ".json" else None
                if body is not None and not (isinstance(body, dict) and str(body.get("schema", "")).startswith("geo.")):
                    continue  # side files such as stats
                shutil.copy(f, out / f.name)
                if body is not None:
                    man["layers"][f.stem] = {"file": f.name, "count": count(body), "release": release, "topic": t.name,
                                             "sources": body.get("sources", [])}
        if (t / "SCHEMA.md").exists():
            docs.append(demote(strip_front((t / "SCHEMA.md").read_text())))
        if (t / "ATTRIBUTION.md").exists():
            credits.append(demote(strip_front((t / "ATTRIBUTION.md").read_text())))
    if fill:
        B = read_json(out / "buildings.json")
        man["layers"]["buildings"]["enriched"] = fill_addresses(B, fill)
        write_json(out / "buildings.json", B)
        docs.append("## Merged OneMap data\n\n`address-fill.json` is merged into `buildings.json` at publish time (matches with confidence >= 0.6, "
                    "plus corrections of clear OSM address errors). Affected buildings carry `enriched: {source, licence, fields}`.")
    if (out / "terrain.json").exists():
        g = Grid(out)
        man["groundY"] = g.m.get("groundY", 4.0)
        if (out / "landmarks.json").exists():
            L = read_json(out / "landmarks.json")
            if any(it.get("anchorYSource") != "terrain" for it in L["items"]):
                seat(L["items"], g)  # otherwise the landmark builder already sampled this terrain
            write_json(out / "landmarks.json", L)
    man["release"] = release
    man["generated"] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    write_json(out / "manifest.json", man)
    if schema:
        (out / "SCHEMA.md").write_text(Path(schema).read_text().rstrip() + "\n\n# v1 layers\n\n" + "\n\n".join(docs) + "\n")
    (out / "ATTRIBUTION.part").write_text("\n\n".join(credits) + "\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--topics", required=True, help="dir of per-topic layer dirs")
    ap.add_argument("--out", required=True)
    ap.add_argument("--release", default="v1")
    a = ap.parse_args()
    assemble(a.base, sorted(p for p in Path(a.topics).iterdir() if p.is_dir()), a.out, a.release,
             Path(__file__).resolve().parent.parent / "SCHEMA.md")


if __name__ == "__main__":
    main()
