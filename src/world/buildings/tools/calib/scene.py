"""City massing, pinhole cameras and ray casting for facade calibration."""
import glob, json, math, os

import numpy as np

INTERNAL = os.environ.get("CALIB_INTERNAL", ".cache/studio/internal")
REFS = os.path.join(INTERNAL, "refs")
FAR = 1200.0


def jload(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def jlines(path):
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                try:
                    yield json.loads(line)
                except ValueError:
                    pass  # a line another writer has not finished


def load_refs():
    """Every library record by id; a posed record wins over an unposed duplicate."""
    out = {}
    for p in sorted(glob.glob(os.path.join(REFS, "index", "*.jsonl"))):
        for r in jlines(p):
            if "id" not in r or not r.get("file"):
                continue
            old = out.get(r["id"])
            if old is None or (not posed(old) and posed(r)):
                out[r["id"]] = r
    return out


def posed(r):
    return (r.get("poseConfidence") in ("exact", "approx") and r.get("x") is not None and r.get("bearingDeg") is not None
            and r.get("eyeHeightM") is not None and r.get("width") and 5 <= (r.get("fovDeg") or 0) <= 130)


class Cam:
    """Pinhole camera. Pixels are continuous, (0, 0) at the top-left corner."""

    def __init__(self, x, y, z, bearing, pitch, fov, w, h, roll=0.0, sx=0.0, sy=0.0):
        self.o = np.array([x, y, z], float)
        self.bearing, self.pitch, self.fov, self.w, self.h, self.roll = bearing, pitch, fov, w, h, roll
        b, p, rl = math.radians(bearing), math.radians(pitch), math.radians(roll)
        f = np.array([math.sin(b) * math.cos(p), math.sin(p), -math.cos(b) * math.cos(p)])
        r = np.array([math.cos(b), 0.0, math.sin(b)])
        up = np.cross(r, f)
        self.f, self.r, self.up = f, r * math.cos(rl) - up * math.sin(rl), up * math.cos(rl) + r * math.sin(rl)
        self.focal = w / 2 / math.tan(math.radians(fov) / 2)
        self.cx, self.cy = w * (0.5 - sx), h * (0.5 + sy)

    @classmethod
    def of(cls, r, w=None):
        k = (w or r["width"]) / r["width"]
        roll = r.get("rollDeg") or 0.0
        if "rolldeg positive = counter-clockwise" in (r.get("poseNotes") or "").lower():
            roll = -roll
        return cls(r["x"], r["eyeHeightM"], r["z"], r["bearingDeg"], r.get("pitchDeg") or 0.0, r["fovDeg"],
                   r["width"] * k, r["height"] * k, roll, r.get("lensShiftX") or 0.0, r.get("lensShiftY") or 0.0)

    def rays(self, px, py):
        u = (np.asarray(px) - self.cx) / self.focal
        v = (self.cy - np.asarray(py)) / self.focal
        return self.f + u[..., None] * self.r + v[..., None] * self.up

    def project(self, P):
        d = np.asarray(P, float) - self.o
        z = d @ self.f
        zz = np.where(z > 1e-3, z, 1e-3)
        return self.cx + (d @ self.r) / zz * self.focal, self.cy - (d @ self.up) / zz * self.focal, z


class City:
    def __init__(self, path):
        d = jload(path)
        self.kits, self.b = d["kits"], d["buildings"]
        self.index = {b["id"]: i for i, b in enumerate(self.b)}
        seg, own, part, lo, hi = [], [], [], [], []
        for i, b in enumerate(self.b):
            if b.get("skip") == "hidden":
                continue
            for j, p in enumerate(b["parts"]):
                f = np.asarray(p["poly"], float)
                e = np.hstack([f, np.roll(f, -1, 0)])
                keep = np.hypot(e[:, 2] - e[:, 0], e[:, 3] - e[:, 1]) > 0.3
                n = int(keep.sum())
                seg.append(e[keep]); own += [i] * n; part += [j] * n
                lo += [b["g"] + p["y0"]] * n; hi += [b["g"] + p["y1"]] * n
        self.seg, self.own, self.part = np.vstack(seg), np.array(own), np.array(part)
        self.lo, self.hi = np.array(lo), np.array(hi)
        self.mid = (self.seg[:, :2] + self.seg[:, 2:]) / 2
        d = self.seg[:, 2:] - self.seg[:, :2]
        self.len = np.hypot(d[:, 0], d[:, 1])
        self.dir = d / self.len[:, None]
        self.nrm = np.stack([-self.dir[:, 1], self.dir[:, 0]], 1)
        self.c = np.array([b["c"] for b in self.b], float)

    def cast(self, cam, cols=160, far=FAR):
        """Segment index hit by each cell (-1 for none) and its horizontal distance."""
        rows = max(8, round(cols * cam.h / cam.w))
        px, py = np.meshgrid((np.arange(cols) + 0.5) * cam.w / cols, (np.arange(rows) + 0.5) * cam.h / rows)
        D = cam.rays(px, py)
        hit = np.full((rows, cols), -1, np.int32)
        dep = np.zeros((rows, cols), np.float32)
        mid = D[rows // 2][:, [0, 2]]
        mid = mid / np.maximum(np.hypot(mid[:, 0], mid[:, 1]), 1e-9)[:, None]
        slope = D[:, :, 1] / np.maximum(np.hypot(D[:, :, 0], D[:, :, 2]), 1e-9)
        o, y0 = cam.o[[0, 2]], cam.o[1]
        rel = self.mid - o
        dist = np.hypot(rel[:, 0], rel[:, 1]) - self.len / 2
        keep = (dist < far) & (self.hi - y0 > dist * slope.min() - 1)
        k = np.nonzero(keep)[0]
        if not len(k):
            return hit, dep
        A, E = self.seg[k, :2] - o, self.seg[k, 2:] - self.seg[k, :2]
        num = A[:, 0] * E[:, 1] - A[:, 1] * E[:, 0]
        for c0 in range(0, cols, 32):
            M = mid[c0:c0 + 32]
            den = M[:, 0:1] * E[:, 1] - M[:, 1:2] * E[:, 0]
            den = np.where(np.abs(den) < 1e-9, 1e-9, den)
            tt = num / den
            ss = (A[:, 0] * M[:, 1:2] - A[:, 1] * M[:, 0:1]) / den
            ci, si = np.nonzero((tt > 1.0) & (tt < far) & (ss >= 0) & (ss <= 1))
            order = np.lexsort((tt[ci, si], ci))
            ci, si = ci[order], si[order]
            bounds = np.searchsorted(ci, np.arange(len(M) + 1))
            for j in range(len(M)):
                S_ = si[bounds[j]:bounds[j + 1]]
                if not len(S_):
                    continue
                c, T_, g = c0 + j, tt[j, S_], k[S_]
                Y = y0 + slope[:, c][None, :] * T_[:, None]
                m = (Y >= self.lo[g][:, None]) & (Y <= self.hi[g][:, None])
                any_ = m.any(0)
                if any_.any():
                    first = m.argmax(0)[any_]
                    hit[any_, c] = g[first]
                    dep[any_, c] = T_[first]
        return hit, dep

    def owners(self, hit):
        return np.where(hit >= 0, self.own[np.maximum(hit, 0)], -1)


def chase_cams(track, step=30.0, w=160, h=90):
    """Chase-like cameras along a centreline: [(metres along, Cam)]."""
    P = np.array(track["centreline"], float)
    Y = np.array(track["approxY"], float)
    if track.get("closed"):
        P, Y = np.vstack([P, P[:1]]), np.append(Y, Y[0])
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
    at = lambda q: np.array([np.interp(q, s, P[:, 0]), np.interp(q, s, Y), np.interp(q, s, P[:, 1])])
    out = []
    for q in np.arange(0, s[-1] - 20, step):
        a, b = at(q), at(q + 20)
        d = b - a
        bearing = math.degrees(math.atan2(d[0], -d[2])) % 360
        pitch = max(-15, min(15, math.degrees(math.atan2(d[1], math.hypot(d[0], d[2]))))) + 4
        out.append((float(q), Cam(a[0], a[1] + 3.0, a[2], bearing, pitch, 95, w, h)))
    return out


def dist_to_line(pts, line):
    """Distance from each point to a polyline."""
    pts, line = np.asarray(pts, float).reshape(-1, 2), np.asarray(line, float)
    A, E = line[:-1], np.diff(line, axis=0)
    L2 = np.maximum((E ** 2).sum(1), 1e-9)
    d = pts[:, None, :] - A[None]
    t = np.clip((d * E).sum(2) / L2, 0, 1)
    q = d - t[..., None] * E
    return np.sqrt((q ** 2).sum(2)).min(1)
