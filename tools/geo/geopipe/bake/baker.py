"""Bake processed layers into tile packs, a global pack and a manifest."""
import hashlib, json, math, os, zlib
from collections import defaultdict
import numpy as np

from ..common import write_json
from ..frame import TILE
from . import codec, features, layers as L, overview, raster as R
from .codec import ChunkWriter, FORM_AREA, FORM_LINE, FORM_NONE
from .geom import Grid, anchor, detect

Q = 100  # grid units per metre
GROUND_Y = 4.0
MAX_PACKS = 32


class Stats:
    def __init__(self):
        self.raw = defaultdict(int)
        self.gz = defaultdict(int)
        self.count = defaultdict(int)

    def measure(self, name, fn, count):
        """Encode `fn(writer)` on its own to attribute bytes to a layer."""
        w = ChunkWriter()
        raw = w.finish(fn(w))
        self.raw[name] += len(raw)
        self.gz[name] += len(zlib.compress(raw, 6))
        self.count[name] += count


def body_of(doc):
    return {k: v for k, v in doc.items() if k not in L.ENVELOPE}


def _bounds(c):
    return (c["minX"], c["minZ"], c["maxX"], c["maxZ"])


def chunk(w, origin, body, q=Q):
    return w.finish({"o": list(origin), "q": q, **body})


def _tid(t):
    return f"{t[0]}_{t[1]}"


def _global_body(body, compact=False):
    """Encode a global layer: record lists become feature sets, everything else stays JSON."""
    sets, vals = {}, {}
    for k, v in body.items():
        if L.is_records(v):
            sets[k] = [features.make(r, Q) for r in v]
        else:
            vals[k] = v

    def enc(w, origin):
        out = {"kind": "group", "sets": {k: features.encode(w, s, origin, tri=False, compact=compact) for k, s in sets.items()}}
        if vals:
            out["values"] = vals
        return out
    return enc, sum(len(s) for s in sets.values())


def _graph(body, grid, tile_index, name):
    nodes = [features.make(n, Q) for n in body["nodes"]]
    edges = [features.make(e, Q) for e in body["edges"]]
    index = {n.get("id"): i for i, n in enumerate(body["nodes"])}
    fr = np.array([index.get(e["from"], -1) for e in body["edges"]], np.int64)
    to = np.array([index.get(e["to"], -1) for e in body["edges"]], np.int64)
    for i, e in enumerate(edges):
        for t in grid.covered(FORM_LINE, e.rings):
            tile_index[t][name].append(i)
    rest_enc, _ = _global_body({k: v for k, v in body.items() if k not in ("nodes", "edges")})

    def enc(w, origin):
        out = rest_enc(w, origin)
        out.update(kind="graph", nodes=features.encode(w, nodes, origin), edges=features.encode(w, edges, origin),
                   topo=w.arr(np.stack([fr, to], 1)))
        return out
    return enc, len(edges)


def _inside(grid, f):
    """Whether any vertex of a feature is inside coverage."""
    (x0, z0), (x1, z1) = grid.origin((grid.tx0, grid.tz0)), grid.origin((grid.tx1, grid.tz1))
    v = np.concatenate([r for r in f.rings] + [r for ks in f.kids.values() for c in ks for r in c.rings[:1]])
    return not (v[:, 0].max() < x0 or v[:, 0].min() >= x1 or v[:, 1].max() < z0 or v[:, 1].min() >= z1)


def _place(name, items, mode, grid, tiles, full):
    """Distribute records to tiles. Returns the records that have no geometry."""
    stray = []
    for rec in items:
        form = detect(rec)
        if form == FORM_NONE:
            stray.append(rec)
            continue
        if mode == "points":
            t = grid.cell(round(rec["x"] * Q), round(rec["z"] * Q)) if full else (
                math.floor(rec["x"] / TILE), math.floor(rec["z"] / TILE))
            if grid.has(t):
                tiles[t]["layers"][name].append(rec)
            continue
        f = features.make(rec, Q, form)
        if L.clip_this(mode, rec, form):
            if form == FORM_AREA:
                for t, rs in grid.clip_area(f.rings):
                    tiles[t]["layers"][name].append(features.Feat(FORM_AREA, rs, f.props))
            else:
                for t, r in grid.clip_line(f.rings[0]):
                    tiles[t]["layers"][name].append(features.Feat(FORM_LINE, [r], f.props))
            continue
        if not full and not _inside(grid, f):
            continue
        own = grid.cell(*anchor(form, f.rings, rec, Q))
        fr = rec.get("frontage")
        if name == "places" and isinstance(fr, dict):
            # storefronts belong where they are drawn
            own = grid.cell(round(fr["x"] * Q), round(fr["z"] * Q))
        if "tile" in f.props and isinstance(f.props["tile"], str):
            f.props["tile"] = _tid(own)
        tiles[own]["layers"][name].append(f)
        if form in (FORM_AREA, FORM_LINE):
            touched = set(grid.covered(form, f.rings))
            for ks in f.kids.values():
                for c in ks:
                    if c.form in (FORM_AREA, FORM_LINE):
                        touched.update(grid.covered(c.form, c.rings))
            for t in sorted(touched - {own}):
                tiles[t]["refs"].append([name, rec.get("id"), _tid(own)])
    return stray


def _apply_patches(graphs, sources):
    """Attach road-heights / road-extras style records to graph edges."""
    meta = {}
    for name in [n for n in sources if n in L.GRAPH_PATCH]:
        body = body_of(sources[name].doc)
        pairs = L.patch_records(body)
        if not pairs:
            continue
        key = "elevation" if "height" in name else "extras"
        hit = 0
        targets = ["walks", "roads"] if "walk" in name else ["roads", "walks"]
        index = [(g, {e.get("id"): e for e in graphs[g]["edges"]}) for g in targets if g in graphs]
        for i, attrs in pairs:
            for g, idx in index:
                if i in idx:
                    idx[i][key] = attrs
                    hit += 1
                    break
        if hit >= max(1, len(pairs) // 2):
            ids = {i for i, _ in pairs}
            meta[name] = {k: v for k, v in body.items() if k not in ("items", "edges", "byEdge", "heights") and k not in ids}
            print(f"  {name}: attached to {hit}/{len(pairs)} graph edges as `{key}`")
            del sources[name]
        else:
            for i, attrs in pairs:
                for g, idx in index:
                    if i in idx and idx[i].get(key) is attrs:
                        del idx[i][key]
    return meta


def bake(dirs, out, bounds=None, overrides=None, use_gzip=True, report=True, strict=False):
    overrides = overrides or {}
    src_manifest, sources = L.discover(dirs)
    if not sources:
        raise SystemExit("no layers found")
    declared = {n: {"release": s.doc.get("release"), "sources": s.doc.get("sources", [])} for n, s in sources.items()}
    src_bytes = {n: s.nbytes for n, s in sources.items()}
    cov = src_manifest.get("coverage") or next((s.doc["coverage"] for s in sources.values() if s.doc.get("coverage")), None)
    if cov is None and bounds is None:
        raise SystemExit("no coverage in inputs; pass --area")
    full = _bounds(cov) if cov else bounds
    keep_outside = bounds is None or tuple(bounds) == tuple(full)
    grid = Grid(bounds or full, Q)
    extent = (grid.tx0 * TILE, grid.tz0 * TILE, grid.tx1 * TILE, grid.tz1 * TILE)
    gorigin = grid.origin((grid.tx0, grid.tz0))
    water_y = src_manifest.get("waterY", 1.0)

    tiles = defaultdict(lambda: {"layers": defaultdict(list), "refs": [], "edges": defaultdict(list), "rasters": {}})
    st = Stats()
    globals_ = {}         # name -> (encoder, count, q)
    modes = {}
    fields = {}
    rasters = []
    terrain = bed = None
    refs_bands = {}
    levels = sources["water-levels"].doc if "water-levels" in sources else {}
    level_of = {r.get("water") or r.get("id"): r for r in levels.get("items") or [] if isinstance(r, dict)}

    graphs = {n: {**b, "edges": [dict(e) for e in b["edges"]]} for n, s in sources.items()
              for b in [body_of(s.doc)] if L.is_graph(b) and overrides.get(n, "graph") == "graph"}
    patch_meta = _apply_patches(graphs, sources)
    overview_src = {}

    def add_global(name, body, origin_name, compact=False):
        enc, n = _global_body(body, compact)
        globals_[name] = (enc, n, Q)
        modes[name] = ("global", origin_name)
        if isinstance(body.get("items"), list):
            overview_src[name] = body["items"]

    def add_items(name, items, origin_name, rest=None):
        mode = L.policy(name, items, overrides)
        if mode == "global":
            return add_global(name, {"items": items, **(rest or {})}, origin_name)
        if mode == "points":
            fields[name] = [k for k in codec.key_order(items) if k not in ("x", "z", "form")]
        print(f"  {name}: {len(items)} -> {mode}")
        stray = _place(name, items, mode, grid, tiles, keep_outside)
        modes[name] = (mode, origin_name)
        if rest:
            add_global(f"{name}.meta", rest, origin_name)
        overview_src[name] = items
        if stray:
            add_global(f"{name}.unplaced", {"items": stray}, origin_name)

    for name, s in sources.items():
        body = body_of(s.doc)
        try:
            if name == "buildings":
                hidden = [b for b in body["items"] if b.get("hidden") is True]
                if hidden:
                    body["items"] = [b for b in body["items"] if b.get("hidden") is not True]
                    add_global("hidden-buildings", {"items": hidden}, name)
            if name == "places" and name not in overrides:
                items = body["items"]
                rest = [p for p in items if not (p.get("storefront") or p.get("frontage"))]
                if rest:
                    body["items"] = [p for p in items if p.get("storefront") or p.get("frontage")]
                    add_global("places-directory", {"items": rest}, name, compact=True)
            if name == "water" and level_of:
                body["items"] = [_level(r, level_of.get(r.get("id"))) for r in body["items"]]
            if name in graphs:
                tidx = _EdgeIndex(tiles)
                enc, n = _graph(graphs[name], grid, tidx, name)
                print(f"  {name}: {n} edges -> graph")
                globals_[name] = (enc, n, Q)
                modes[name] = ("graph", name)
                overview_src[name] = graphs[name]["edges"]
            elif name == "terrain":
                terrain, bed = R.read_terrain(s.doc, s.folder)
            elif name not in overrides and R.is_cells(s.doc):
                side = {k: v for k, v in body.items() if k != "raster"}
                for c in R.read_cells(name, s.doc, s.folder):
                    print(f"  {c.name}: cells {c.raw.shape[1]}x{c.raw.shape[0]} @ {c.step} m")
                    if name == "canopy" and c.band in L.REFERENCE_BANDS:
                        refs_bands[c.name] = c
                    else:
                        rasters.append((c, name))
                        modes[c.name] = ("raster", name)
                if refs_bands and name == "canopy":
                    bands = {k.split(".", 1)[1]: c for k, c in refs_bands.items()}
                    globals_[f"{name}-reference"] = (lambda w, o, bands=bands: {"kind": "group", "sets": {}, "values": {
                        "bands": {k: c.meta for k, c in bands.items()}}, "rasters": {
                        k: c.encoded(codec.encode_cells, w, c.raw, 0, 0) for k, c in bands.items()}}, len(bands), Q)
                    modes[f"{name}-reference"] = ("grid", name)
                if side:
                    add_global(f"{name}.meta", side, name)
            elif name not in overrides and R.looks_like_raster(s.doc):
                unit = 0.01 if name == "terrain" else 0.1
                rs = R.read_rasters(name, s.doc, s.folder, unit)
                for r in rs:
                    r.meta = {k: v for k, v in r.meta.items() if k not in L.ENVELOPE}
                    if name != "terrain" and np.all(r.a == np.round(r.a)):
                        r.unit = 1.0
                    rasters.append((r, name))
                    modes[r.name] = ("raster", name)
                    print(f"  {r.name}: raster {r.a.shape[1]}x{r.a.shape[0]} @ {r.step} m")
            elif isinstance(body.get("items"), list):
                add_items(name, body["items"], name, {k: v for k, v in body.items() if k != "items"})
            elif name in L.GLOBAL or overrides.get(name) == "global":
                add_global(name, body, name)
            else:
                subs = {k: v for k, v in body.items() if L.is_records(v)}
                if not any(L.policy(f"{name}.{L.norm(k)}", v, overrides) != "global" for k, v in subs.items()):
                    add_global(name, body, name)
                    continue
                for k, v in subs.items():
                    sub = L.norm(k) if name in L.GROUPS and L.norm(k) not in sources else f"{name}.{L.norm(k)}"
                    add_items(sub, v, name)
                rest = {k: v for k, v in body.items() if k not in subs}
                if rest:
                    add_global(f"{name}.meta", rest, name)
        except Exception as e:
            if strict or name in ("buildings", "roads", "walks", "trees", "terrain", *L.CLIP):
                raise
            print(f"warning: layer {name} kept as raw JSON ({e!r})")
            for n in [n for n, (_, src) in modes.items() if src == name]:
                modes.pop(n); globals_.pop(n, None)
                for tile in tiles.values():
                    tile["layers"].pop(n, None)
                    tile["refs"] = [r for r in tile["refs"] if r[0] != n]
            rasters = [(r, n) for r, n in rasters if n != name]
            globals_[name] = ((lambda b: lambda w, o: {"kind": "group", "sets": {}, "values": b})(body), 0, Q)
            modes[name] = ("global", name)

    for n in patch_meta:
        modes[n] = ("attached", n)
        key = "elevation" if "height" in n else "extras"
        st.count[n] = sum(key in e for g in graphs.values() for e in g["edges"])
    if patch_meta and any(patch_meta.values()):
        add_global("graph-meta", {k: v for k, v in patch_meta.items() if v}, next(iter(patch_meta)))
    globals_.setdefault("landmarks", (*_global_body({"items": []}), Q))
    modes.setdefault("landmarks", ("global", None))

    ov = overview.build(overview_src, extent)
    o_origin = (grid.tx0 * TILE * overview.Q, grid.tz0 * TILE * overview.Q)
    globals_["overview"] = (lambda w, o: {"kind": "group", "sets": {k: features.encode(w, v, o) for k, v in ov.items()}},
                            sum(map(len, ov.values())), overview.Q)
    modes["overview"] = ("overview", None)

    ground_y = GROUND_Y
    tchunks = []
    if terrain is not None:
        if isinstance(terrain.meta.get("groundY"), (int, float)):
            ground_y = float(terrain.meta["groundY"])
        if isinstance(terrain.meta.get("waterY"), (int, float)):
            water_y = terrain.meta["waterY"]
        a, step = R.whole(terrain, extent)
        w = ChunkWriter()
        raw = chunk(w, gorigin, {"layer": "terrain", "body": {"kind": "raster", **codec.encode_grid(w, a, extent[0], extent[1], step)}})
        tchunks.append(codec.compress(raw, use_gzip))
        st.raw["terrain"] += len(raw); st.gz["terrain"] += len(zlib.compress(raw, 6)); st.count["terrain"] = a.size
        modes["terrain"] = ("grid", "terrain")
        terrain.step = step
        terrain.meta = {k: v for k, v in terrain.meta.items() if k not in L.ENVELOPE}
        if bed is not None:
            b, bstep = R.whole(bed, extent)
            globals_["terrain-bed"] = (lambda w, o: {"kind": "raster", **codec.encode_grid(w, b, extent[0], extent[1], bstep)}, b.size, Q)
            modes["terrain-bed"] = ("grid", "terrain")
    quay_y = next((v for v in ((terrain.meta.get("quayY") if terrain else None), levels.get("quayY")) if isinstance(v, (int, float))), ground_y)
    for r, _ in rasters:
        for t in grid.cells():
            cut = r.tile(t)
            if cut is not None:
                tiles[t]["rasters"][r.name] = (r, cut)

    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.endswith(".bin") and (f.startswith(("pack_", "global", "terrain"))):
            os.remove(os.path.join(out, f))

    # ---- global pack
    gchunks, gindex, gfiles = [], {}, {}
    first = ["overview", "landmarks", "roads"]
    for name in [n for n in first if n in globals_] + [n for n in globals_ if n not in first]:
        enc, n, q = globals_[name]
        o = o_origin if q == overview.Q else gorigin
        w = ChunkWriter()
        raw = chunk(w, o, {"layer": name, "body": enc(w, o)}, q)
        c = codec.compress(raw, use_gzip)
        if name in L.SEPARATE or name.endswith("-reference"):
            gfiles[name] = _emit(out, "global_" + name, [c])
        else:
            gindex[name] = len(gchunks)
            gchunks.append(c)
        st.raw[name] += len(raw); st.gz[name] += len(zlib.compress(raw, 6)); st.count[name] += n
    gsize = _emit(out, "global", gchunks)
    tinfo = _emit(out, "terrain", tchunks) if tchunks else None

    # ---- tiles, grouped into square blocks
    span = max(grid.tx1 - grid.tx0, grid.tz1 - grid.tz0)
    block = max(1, math.ceil(span / 5))
    while math.ceil((grid.tx1 - grid.tx0) / block) * math.ceil((grid.tz1 - grid.tz0) / block) > MAX_PACKS:
        block += 1
    groups = defaultdict(list)
    for t in sorted(tiles, key=lambda t: (t[1], t[0])):
        groups[((t[0] - grid.tx0) // block, (t[1] - grid.tz0) // block)].append(t)
    packs, tindex = [], {}
    for (bx, bz), ts in sorted(groups.items(), key=lambda kv: (kv[0][1], kv[0][0])):
        chunks = []
        for t in ts:
            o = grid.origin(t)
            w = ChunkWriter()
            tile = tiles[t]
            body = {"id": _tid(t), "layers": {}}
            for name, items in sorted(tile["layers"].items()):
                mode = modes[name][0]
                enc = ((lambda w, i=items, n=name: features.encode_points(w, i, fields[n], o, Q)) if mode == "points" else
                       (lambda w, i=items, c=name == "places": features.encode(w, i, o, child_tri_only=True, compact=c)))
                body["layers"][name] = enc(w)
                if report:
                    st.measure(name, enc, len(items))
                else:
                    st.count[name] += len(items)
            for name, (r, cut) in tile["rasters"].items():
                a = cut[0]
                enc = ((lambda w, r=r, c=cut: r.encoded(codec.encode_cells, w, *c)) if isinstance(r, R.Cells) else
                       (lambda w, r=r, c=cut: {"kind": "raster", **codec.encode_raster(w, *c, r.unit)}))
                body["layers"][name] = enc(w)
                if report:
                    st.measure(name, enc, a.size)
                else:
                    st.count[name] += a.size
            if tile["refs"]:
                body["refs"] = tile["refs"]
            if tile["edges"]:
                body["edges"] = {g: w.arr(np.array(ix, np.int64)) for g, ix in tile["edges"].items()}
            tindex[_tid(t)] = [len(packs), len(chunks)]
            chunks.append(codec.compress(chunk(w, o, body), use_gzip))
        packs.append(_emit(out, f"pack_{bx}_{bz}", chunks))

    layer_meta = {}
    rmeta = {r.name: r for r, _ in rasters}
    for name, (mode, src) in modes.items():
        m = {"mode": "clip-auto" if mode == "auto" else mode, "count": st.count.get(name, 0)}
        if src:
            m.update(declared[src])
        if mode == "points":
            m["fields"] = fields[name]
        if mode == "attached":
            m["field"] = "elevation" if "height" in name else "extras"
        if name == "terrain":
            m["step"] = terrain.step
            m["meta"] = terrain.meta
        if name in rmeta:
            m["step"] = rmeta[name].step
            if rmeta[name].meta:
                m["meta"] = rmeta[name].meta
        layer_meta[name] = m

    man = {
        "format": "straits-geo", "version": codec.VERSION, "frame": "world-xz",
        "release": src_manifest.get("release") or next(iter(declared.values()))["release"],
        "tileSize": TILE, "quantum": 1 / Q,
        "coverage": {"name": (cov or {}).get("name", "custom"), "minX": extent[0], "minZ": extent[1], "maxX": extent[2], "maxZ": extent[3]},
        "waterY": water_y, "groundY": ground_y, "quayY": quay_y, "hasTerrain": terrain is not None,
        **({"terrain": tinfo} if tinfo else {}),
        "sources": sorted({s for d in declared.values() for s in d["sources"] if isinstance(s, str)}),
        "layers": layer_meta,
        "global": {**gsize, "chunks": gindex, "files": gfiles},
        "packs": packs, "tiles": tindex,
    }
    if any(not isinstance(s, str) for d in declared.values() for s in d["sources"]):
        man["sourceDetails"] = list({json.dumps(s, sort_keys=True): s for d in declared.values() for s in d["sources"]
                                     if not isinstance(s, str)}.values())
    write_json(os.path.join(out, "manifest.json"), man)

    rows = []
    seen = set()
    for name, (mode, src) in sorted(modes.items(), key=lambda kv: kv[0] != kv[1][1]):
        sb = src_bytes.get(src, 0) if src not in seen else 0
        seen.add(src)
        rows.append({"layer": name, "mode": layer_meta[name]["mode"], "count": st.count.get(name, 0), "sourceBytes": sb,
                     "rawBytes": st.raw.get(name, 0), "gzipBytes": st.gz.get(name, 0)})
    total = gsize["bytes"] + sum(f["bytes"] for f in gfiles.values()) + (tinfo["bytes"] if tinfo else 0) + sum(p["bytes"] for p in packs) + os.path.getsize(os.path.join(out, "manifest.json"))
    return man, {"layers": rows, "sourceBytes": sum(src_bytes.values()), "outputBytes": total,
                 "compressed": use_gzip, "files": len(packs) + len(gfiles) + 2 + bool(tinfo), "tiles": len(tindex)}


class _EdgeIndex:
    def __init__(self, tiles):
        self.tiles = tiles

    def __getitem__(self, t):
        return self.tiles[t]["edges"]


def _emit(out, stem, chunks):
    """Content-hashed file names keep a cached manifest consistent with its packs."""
    tmp = os.path.join(out, f"{stem}.tmp")
    n = codec.write_pack(tmp, chunks)
    with open(tmp, "rb") as f:
        h = hashlib.sha1(f.read()).hexdigest()[:12]
    name = f"{stem}-{h}.bin"
    os.replace(tmp, os.path.join(out, name))
    return {"file": name, "bytes": n, "hash": h}


def _level(r, lv):
    if not lv or not isinstance(lv.get("surfaceY"), (int, float)):
        return r
    return {**r, **{k: lv[k] for k in ("surfaceY", "shoreY", "levelSource") if k in lv}}
