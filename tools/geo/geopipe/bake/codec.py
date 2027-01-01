"""Binary container: pack files, chunks, typed arrays, geometry and record tables.

Mirrors src/world/data/decode.ts. See SCHEMA.md for the layout.
"""
import gzip, json, struct, zlib
import numpy as np

MAGIC = b"SRGB"
VERSION = 1
PACK_HEADER = struct.Struct("<4sHHII")
CHUNK_ENTRY = struct.Struct("<IIIB3x")
CODEC_RAW, CODEC_GZIP = 0, 1

DTYPES = {"u8": "<u1", "i8": "<i1", "u16": "<u2", "i16": "<i2", "u32": "<u4", "i32": "<i4", "f32": "<f4", "f64": "<f8"}
FORM_NONE, FORM_POINT, FORM_LINE, FORM_AREA = 0, 1, 2, 3
MISSING = object()


def jdump(o):
    return json.dumps(o, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def _pad(n):
    return (8 - n % 8) % 8


def smallest(a):
    """Narrowest integer dtype holding every value of `a`."""
    lo = int(a.min()) if a.size else 0
    hi = int(a.max()) if a.size else 0
    if lo >= 0:
        return "u8" if hi < 256 else "u16" if hi < 65536 else "u32"
    if lo >= -32768 and hi < 32768:
        return "i16"
    return "i32"


class ChunkWriter:
    def __init__(self):
        self.blob = bytearray()

    def arr(self, a, dtype=None):
        a = np.asarray(a).ravel()
        dtype = dtype or smallest(a)
        off = len(self.blob)
        self.blob += a.astype(DTYPES[dtype]).tobytes()
        self.blob += b"\0" * _pad(len(self.blob))
        return [dtype, off, int(a.size)]

    def finish(self, header):
        h = jdump(header).encode()
        h += b" " * ((4 - (len(h) + 4) % 4) % 4)
        pre = struct.pack("<I", len(h)) + h
        # keep the blob 8-aligned
        pre += b"\0" * _pad(len(pre))
        return pre + bytes(self.blob)

    def coords(self, xy, origin):
        """Delta-encode integer (n,2) coordinates."""
        xy = np.asarray(xy, dtype=np.int64).reshape(-1, 2)
        d = np.diff(xy, axis=0, prepend=np.asarray([origin], dtype=np.int64))
        big = d.size and (d.min() < -32768 or d.max() > 32767)
        return self.arr(d, "i32" if big else "i16")


class ChunkReader:
    def __init__(self, raw):
        (n,) = struct.unpack_from("<I", raw, 0)
        self.header = json.loads(raw[4:4 + n])
        start = 4 + n
        self.blob = raw[start + _pad(start):]

    def arr(self, ref):
        dtype, off, n = ref
        return np.frombuffer(self.blob, dtype=DTYPES[dtype], count=n, offset=off)

    def coords(self, ref, origin):
        d = self.arr(ref).astype(np.int64).reshape(-1, 2)
        return np.cumsum(d, axis=0) + np.asarray(origin, dtype=np.int64)


def compress(raw, use_gzip=True):
    if use_gzip:
        z = gzip.compress(raw, compresslevel=9, mtime=0)
        if len(z) < len(raw):
            return z, len(raw), CODEC_GZIP
    return raw, len(raw), CODEC_RAW


def write_pack(path, chunks):
    """chunks: list of compress() results. Returns byte size."""
    off = PACK_HEADER.size + CHUNK_ENTRY.size * len(chunks)
    out = [PACK_HEADER.pack(MAGIC, VERSION, 0, len(chunks), 0)]
    for data, rawlen, codec in chunks:
        out.append(CHUNK_ENTRY.pack(off, len(data), rawlen, codec))
        off += len(data)
    blob = b"".join(out) + b"".join(c[0] for c in chunks)
    with open(path, "wb") as f:
        f.write(blob)
    return len(blob)


def read_pack(path):
    with open(path, "rb") as f:
        b = f.read()
    magic, ver, _, n, _ = PACK_HEADER.unpack_from(b, 0)
    if magic != MAGIC or ver != VERSION:
        raise ValueError(f"bad pack {path}")
    out = []
    for i in range(n):
        off, ln, rawlen, codec = CHUNK_ENTRY.unpack_from(b, PACK_HEADER.size + i * CHUNK_ENTRY.size)
        data = b[off:off + ln]
        if codec == CODEC_GZIP:
            data = zlib.decompress(data, 31)
        assert len(data) == rawlen
        out.append(ChunkReader(data))
    return out


# ---------- geometry ----------

def encode_geom(w, shapes, origin):
    """shapes: list of (form, [rings or [line]], tris|None). Rings are int (n,2) arrays; tris index the shape's own vertices."""
    forms, nrings, lens, verts, tlens, tris = [], [], [], [], [], []
    for form, rings, t in shapes:
        forms.append(form)
        nrings.append(len(rings))
        for r in rings:
            lens.append(len(r))
            verts.append(r)
        tlens.append(0 if t is None else len(t))
        if t is not None and len(t):
            tris.append(t)
    g = {"form": w.arr(np.array(forms, np.uint8), "u8"), "rings": w.arr(np.array(nrings, np.int64)),
         "len": w.arr(np.array(lens, np.int64)),
         "xy": w.coords(np.concatenate(verts) if verts else np.zeros((0, 2)), origin)}
    if tris:
        g["triLen"] = w.arr(np.array(tlens, np.int64))
        g["tri"] = w.arr(np.concatenate(tris))
    return g


def decode_geom(r, g, origin, scale):
    forms, nr, ln = r.arr(g["form"]), r.arr(g["rings"]), r.arr(g["len"])
    xy = r.coords(g["xy"], origin) / scale
    tl = r.arr(g["triLen"]) if "triLen" in g else np.zeros(len(forms), int)
    tri = r.arr(g["tri"]) if "tri" in g else np.zeros(0, int)
    out, ri, vi, ti = [], 0, 0, 0
    for i, f in enumerate(forms):
        rings = []
        for _ in range(int(nr[i])):
            k = int(ln[ri]); ri += 1
            rings.append(xy[vi:vi + k]); vi += k
        k = int(tl[i])
        out.append((int(f), rings, tri[ti:ti + k])); ti += k
    return out


# ---------- records ----------

def key_order(records):
    keys = {}
    for rec in records:
        for k in rec:
            keys.setdefault(k, None)
    return list(keys)


def _cells(w, k, vals):
    n = len(vals)
    prim = all(not isinstance(v, (dict, list)) for v in vals)
    enc = ["\0missing" if v is MISSING else jdump(v) for v in vals]
    uniq = {}
    idx = np.fromiter((uniq.setdefault(e, len(uniq)) for e in enc), np.int64, n)
    has_missing = "\0missing" in uniq
    firsts = [None] * len(uniq)
    for i, v in zip(idx.tolist(), vals):
        firsts[i] = v
    if len(uniq) == 1:
        return None if vals[0] is MISSING else [k, "c", vals[0]]
    intcol = _numeric(w, k, vals) if prim and not has_missing else None
    if intcol is not None and len(uniq) * 4 > n:
        return intcol
    if (len(uniq) * 2 <= n and (prim or len(uniq) * 4 <= n)) or has_missing:
        miss = uniq.get("\0missing", -1)
        if miss >= 0:
            firsts[miss] = None
        return [k, "d", firsts, w.arr(idx)] + ([miss] if miss >= 0 else [])
    return intcol if intcol is not None else [k, "r", vals]


def _copy(w, k, of, records):
    """Column that often repeats an earlier string column."""
    vals = [r.get(k, MISSING) for r in records]
    if any(not isinstance(v, str) for v in vals):
        return None
    same = [r.get(of) == v for r, v in zip(records, vals)]
    if sum(same) * 3 < len(vals):
        return None
    return [k, "e", of, [None if s else v for s, v in zip(same, vals)]]


def _nested(w, k, vals):
    """Column of objects with a fixed key set, stored as a sub-table."""
    objs = [v for v in vals if isinstance(v, dict)]
    if len(objs) < 16 or any(v is not None and not isinstance(v, dict) for v in vals):
        return None
    ks = set(objs[0])
    if not all(set(o) == ks for o in objs):
        return None
    return [k, "o", w.arr(np.array([v is not None for v in vals], np.uint8), "u8"), encode_table(w, objs)]


def encode_table(w, records, keys=None, copies=None, nested=()):
    """Columnar JSON records. Each column: [key, mode, ...]."""
    keys = keys if keys is not None else key_order(records)
    copies = copies or {}
    for k, of in copies.items():
        if k in keys and of in keys:
            keys = [x for x in keys if x != k] + [k]
    cols = []
    for k in keys:
        vals = [rec.get(k, MISSING) for rec in records]
        c = None
        if k in copies:
            c = _copy(w, k, copies[k], records)
        elif k in nested:
            c = _nested(w, k, vals)
        if c is None:
            c = _cells(w, k, vals)
        if c is not None:
            cols.append(c)
    return {"n": len(records), "cols": cols}


def _numeric(w, k, vals):
    """Lossless fixed-point integer column for numbers, else None."""
    if not vals or any(isinstance(v, bool) or not isinstance(v, (int, float)) for v in vals):
        return None
    a = np.asarray(vals, dtype=np.float64)
    if np.abs(a).max() > 1e9:
        return None
    for div in (1, 10, 100, 1000):
        q = np.round(a * div)
        if np.all(q / div == a):
            q = q.astype(np.int64)
            if q.min() < -2**31 or q.max() >= 2**31:
                return None
            return [k, "n", w.arr(q), div]
    return None


def decode_table(r, t):
    recs = [{} for _ in range(t["n"])]
    for col in t["cols"]:
        k, mode = col[0], col[1]
        if mode == "c":
            for rec in recs:
                rec[k] = col[2]
        elif mode == "r":
            for rec, v in zip(recs, col[2]):
                rec[k] = v
        elif mode == "d":
            miss = col[4] if len(col) > 4 else -1
            for rec, i in zip(recs, r.arr(col[3]).tolist()):
                if i != miss:
                    rec[k] = col[2][i]
        elif mode == "e":
            for rec, v in zip(recs, col[3]):
                rec[k] = rec[col[2]] if v is None else v
        elif mode == "o":
            sub = iter(decode_table(r, col[3]))
            for rec, on in zip(recs, r.arr(col[2]).tolist()):
                rec[k] = next(sub) if on else None
        elif mode == "n":
            vals = r.arr(col[2]).astype(np.float64) / col[3] if col[3] != 1 else r.arr(col[2]).astype(np.int64)
            for rec, v in zip(recs, vals.tolist()):
                rec[k] = v
    return recs


# ---------- bulk point columns ----------

def encode_columns(w, records, keys):
    """Typed columns for bulk points. Numeric values go to arrays (null -> sentinel)."""
    cols = []
    for k in keys:
        vals = [rec.get(k) for rec in records]
        present = [v for v in vals if v is not None]
        if not present:
            continue
        if all(isinstance(v, bool) for v in present) and len(present) == len(vals):
            cols.append([k, "b", w.arr(np.array(vals, np.uint8), "u8")])
        elif all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in present):
            a = np.array([np.nan if v is None else v for v in vals], np.float64)
            ok = ~np.isnan(a)
            has_null = not ok.all()
            enc = None
            for div in (1, 10, 100, 1000):
                q = np.round(np.where(ok, a, 0) * div)
                if np.all(np.abs(q[ok] / div - a[ok]) < 1e-9) and np.abs(q).max() < 2**30:
                    q = q.astype(np.int64)
                    lo, hi = int(q[ok].min()), int(q[ok].max())
                    if hi - lo > 2**30:
                        break
                    if has_null:
                        cols.append([k, "n", w.arr(np.where(ok, q - lo + 1, 0)), div, lo, 1])  # 0 = null
                    else:
                        cols.append([k, "n", w.arr(q - lo), div, lo, 0])
                    enc = True
                    break
            if not enc:
                cols.append([k, "f", w.arr(a, "f32" if np.nanmax(np.abs(a)) < 1e6 else "f64")])
        elif all(isinstance(v, str) for v in present):
            uniq = {}
            idx = np.array([uniq.setdefault(v, len(uniq)) for v in vals], np.int64)
            if len(uniq) * 2 > len(vals):
                cols.append([k, "s", vals])
            else:
                cols.append([k, "d", list(uniq), w.arr(idx)])
        else:
            cols.append([k, "j", vals])
    return cols


def decode_columns(r, cols, n):
    out = {}
    for c in cols:
        k, m = c[0], c[1]
        if m == "b":
            out[k] = [bool(v) for v in r.arr(c[2])]
        elif m == "n":
            q = r.arr(c[2]).astype(np.int64)
            div, lo, nul = c[3], c[4], c[5]
            v = (q - nul + lo) / div
            out[k] = [None if (nul and qi == 0) else float(x) for qi, x in zip(q, v)]
        elif m == "f":
            out[k] = [None if np.isnan(x) else float(x) for x in r.arr(c[2])]
        elif m == "d":
            out[k] = [c[2][i] for i in r.arr(c[3]).tolist()]
        else:
            out[k] = list(c[2])
    return out


# ---------- rasters ----------

def encode_grid(w, a, x0, z0, step):
    """Heightfield in whole centimetres, predicted from the left and upper neighbours."""
    q = np.round(np.asarray(a, np.float64) * 100).astype(np.int64)
    lo = int(q.min())
    q = q - lo
    p = np.pad(q, ((1, 0), (1, 0)))
    left, up, ul = p[1:, :-1].copy(), p[:-1, 1:], p[:-1, :-1]
    pred = left + up - ul
    pred[0] = left[0]
    pred[1:, 0] = up[1:, 0]
    d = q - pred
    big = d.min() < -32768 or d.max() > 32767
    return {"x0": x0, "z0": z0, "step": step, "cols": a.shape[1], "rows": a.shape[0], "unit": 0.01, "base": lo,
            "pred": 1, "a": w.arr(d, "i32" if big else "i16")}


def encode_cells(w, raw, x0, z0, step, scale, bias, nodata=None):
    """uint8 cells kept verbatim: value = byte*scale + bias."""
    m = {"x0": x0, "z0": z0, "step": step, "cols": raw.shape[1], "rows": raw.shape[0], "unit": scale, "base": 0, "bias": bias,
         "cells": 1, "a": w.arr(raw, "u8")}
    if nodata is not None:
        m["nodata"] = nodata
    return m


def encode_raster(w, a, x0, z0, step, qstep):
    """a: float (rows, cols). Stored as integers of `qstep`, row-delta predicted."""
    a = np.asarray(a, np.float64)
    q = np.round(a / qstep).astype(np.int64)
    lo = int(q.min())
    q = q - lo
    span = int(q.max())
    d = np.diff(q, axis=1, prepend=0)
    meta = {"x0": x0, "z0": z0, "step": step, "cols": a.shape[1], "rows": a.shape[0], "unit": qstep, "base": lo}
    if span < 32768:
        meta["a"] = w.arr(d, "i16")
    elif span < 2**31:
        meta["a"] = w.arr(d, "i32")
    else:
        meta["a"] = w.arr(a, "f32")
        meta["unit"], meta["base"] = 0, 0
    return meta


def decode_raster(r, m):
    a = r.arr(m["a"]).reshape(m["rows"], m["cols"])
    if m.get("cells"):
        v = a.astype(np.float64) * m["unit"] + m["bias"]
        return np.where(a == m["nodata"], np.nan, v) if "nodata" in m else v
    if m["unit"] == 0:
        return a.astype(np.float64)
    if m.get("pred"):
        return (np.cumsum(np.cumsum(a.astype(np.int64), axis=0), axis=1) + m["base"]) / 100.0
    return (np.cumsum(a.astype(np.int64), axis=1) + m["base"]) * m["unit"]
