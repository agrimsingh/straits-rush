"""Measures one facade in one photo: a rectified elevation, normalised colour, rhythm and pattern."""
import math, os

import numpy as np
from PIL import Image

from scene import REFS, Cam

LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)
LUT = np.where(np.arange(256) / 255 <= 0.04045, np.arange(256) / 255 / 12.92, ((np.arange(256) / 255 + 0.055) / 1.055) ** 2.4).astype(np.float32)
COLS = 200
SEG = None  # folder of labels from segment.py


def to_lin(a):
    a = np.asarray(a, np.float32)
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def to_srgb(a):
    a = np.clip(np.asarray(a, np.float32), 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def hexof(lin):
    return "#" + "".join(f"{int(round(float(v) * 255)):02x}" for v in to_srgb(lin))


def fromhex(h):
    return LUT[[int(h[i:i + 2], 16) for i in (1, 3, 5)]]


_M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]], np.float32)
_W = np.array([0.9505, 1.0, 1.089], np.float32)


def lab(lin):
    t = (np.asarray(lin, np.float32) @ _M.T) / _W
    f = np.where(t > 0.008856, np.cbrt(t), 7.787 * t + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def unlab(c):
    c = np.asarray(c, np.float32)
    fy = (c[..., 0] + 16) / 116
    f = np.stack([fy + c[..., 1] / 500, fy, fy - c[..., 2] / 200], -1)
    t = np.where(f > 0.2069, f ** 3, (f - 16 / 116) / 7.787) * _W
    return np.clip(t @ np.linalg.inv(_M).T, 0, 1)


def box(a, r):
    """Mean over a (2r+1) square."""
    r = max(1, int(r))
    p = np.pad(a.astype(np.float32), r, mode="edge")
    c = np.pad(p, ((1, 0), (1, 0))).cumsum(0, dtype=np.float64).cumsum(1)
    n = 2 * r + 1
    return ((c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]) / (n * n)).astype(np.float32)


def delight(lin, mask, r, strength=0.8):
    """Removes low-frequency illumination inside `mask` (after the traced solver)."""
    L, m = lin @ LUM, mask.astype(np.float32)
    low = box(box(L * m, r), r) / np.maximum(box(box(m, r), r), 1e-3)
    g = np.clip((np.median(L[mask]) / np.maximum(low, 1e-3)) ** strength, 0.5, 2.5)
    return lin * g[..., None]


def foliage(s):
    """s is sRGB 0..255."""
    r, g, b = s[..., 0], s[..., 1], s[..., 2]
    return (g > r + 4) & (g > b + 10) & (g - np.minimum(r, b) > 14)


def sky(s):
    r, g, b = s[..., 0], s[..., 1], s[..., 2]
    return ((b > 150) & (b > r + 25) & (g > r) & (b >= g)) | ((r > 225) & (g > 225) & (b > 225))


class Photo:
    def __init__(self, city, rec, path=None, width=1280):
        im = Image.open(path or os.path.join(REFS, rec["file"]))
        im.draft("RGB", (width, width))
        im = im.convert("RGB")
        if im.width > width:
            im = im.resize((width, round(width * im.height / im.width)), Image.BILINEAR)
        self.img = np.asarray(im)
        self.seg = None
        sp = SEG and os.path.join(SEG, f"{rec.get('id')}.png")
        if sp and os.path.exists(sp):
            self.seg = np.asarray(Image.open(sp))
        self.rec, self.city = rec, city
        self.cam = Cam.of(rec, im.width)
        self.hit, self.dep = city.cast(self.cam, COLS)
        self.align, self.yaw = None, 0.0
        if self.seg is not None and rec.get("poseConfidence") != "exact":
            self.realign()
        self.own = city.owners(self.hit)
        small = np.asarray(im.resize((self.hit.shape[1], self.hit.shape[0]), Image.BILINEAR), np.float32)
        self.small = small
        self.gain = self.normalise(small)

    def realign(self):
        """Scores how well the projected massing matches the labelled skyline, and turns the camera a little when that clearly helps."""
        rows, cols = self.hit.shape
        sg = np.asarray(Image.fromarray(self.seg).resize((cols, rows), Image.NEAREST))
        sky_, bld = sg == 3, (sg == 1) | (sg == 5)
        if sky_.mean() < 0.03 or bld.mean() < 0.05:
            return
        proj = self.hit >= 0
        known = sky_ | bld
        reach = int(round(math.radians(6) * self.cam.focal / self.cam.w * cols))
        def score(s):
            a, b = max(0, s), min(cols, cols + s)
            P, K, B = proj[:, a - s:b - s], known[:, a:b], bld[:, a:b]
            return float(((P == B) & K).sum() / max(K.sum(), 1))
        s0 = score(0)
        s, best = max(((s, score(s)) for s in range(-reach, reach + 1)), key=lambda q: q[1])
        self.align = s0
        if best > s0 + 0.04 and abs(s) < reach:
            c = self.cam
            self.yaw = -math.degrees(math.atan(s * c.w / cols / c.focal))
            c2 = Cam(c.o[0], c.o[1], c.o[2], c.bearing + self.yaw, c.pitch, c.fov, c.w, c.h, c.roll)
            c2.cx, c2.cy = c.cx, c.cy
            self.cam, self.align = c2, best
            self.hit, self.dep = self.city.cast(self.cam, COLS)

    def normalise(self, small):
        """Per-channel gain from the whole frame: partial white balance off near-neutral surfaces and partial exposure."""
        lin = to_lin(small / 255)
        L = lin @ LUM
        built = (self.hit >= 0) & ~foliage(small)
        ground = np.zeros_like(built); ground[int(len(ground) * 0.75):] = True
        use = (built | (ground & ~foliage(small))) & (L > 0.03) & (small.max(-1) < 250)
        if self.seg is not None:
            sg = np.asarray(Image.fromarray(self.seg).resize((small.shape[1], small.shape[0]), Image.NEAREST))
            built = sg == 1
            use = (built | (sg == 4)) & (L > 0.03) & (small.max(-1) < 250)
        if use.sum() < 100:
            use = (L > 0.03) & (small.max(-1) < 250)
        if use.sum() < 50:
            return np.ones(3, np.float32)
        px, l = lin[use], L[use]
        chroma = (px.max(1) - px.min(1)) / np.maximum(px.max(1), 1e-4)
        near = chroma <= np.percentile(chroma, 50)
        cast = px[near].mean(0)
        wb = np.clip((cast @ LUM / np.maximum(cast, 1e-4)) ** 0.6, 0.8, 1.25)
        # the bright end of the built scene stands in for pale cladding
        ref = np.percentile(lin[built] @ LUM, 92) if built.sum() > 200 else np.percentile(l, 92)
        ex = float(np.clip((0.6 / max(ref, 0.02)) ** 0.6, 0.6, 2.2))
        return (wb * ex).astype(np.float32)

    def sample(self, px, py):
        H, W = self.img.shape[:2]
        x, y = np.clip(px - 0.5, 0, W - 1.001), np.clip(py - 0.5, 0, H - 1.001)
        x0, y0 = x.astype(int), y.astype(int)
        fx, fy = (x - x0)[..., None].astype(np.float32), (y - y0)[..., None].astype(np.float32)
        I = self.img
        return (I[y0, x0] * (1 - fx) + I[y0, x0 + 1] * fx) * (1 - fy) + (I[y0 + 1, x0] * (1 - fx) + I[y0 + 1, x0 + 1] * fx) * fy


def elevation(ph, i, want=None):
    """Rectified view of the best-seen wall of building i. Returns None when too little shows."""
    C = ph.city
    cells = ph.own == i
    if want is not None:
        cells &= np.isin(C.part[np.maximum(ph.hit, 0)], want)
    if cells.sum() < 40:
        return None
    segs, n = np.unique(ph.hit[cells], return_counts=True)
    # favour walls seen squarely
    to = C.mid[segs] - ph.cam.o[[0, 2]]
    cosang = np.abs((to * C.nrm[segs]).sum(1)) / np.maximum(np.hypot(to[:, 0], to[:, 1]), 1e-6)
    s = int(segs[np.argmax(n * (0.3 + cosang ** 2))])
    # merge coplanar neighbours of the same building
    same = [q for q in segs if C.nrm[q] @ C.nrm[s] > 0.985 and abs((C.mid[q] - C.mid[s]) @ C.nrm[s]) < 1.0]
    a, t = C.seg[s, :2], C.dir[s]
    ends = np.concatenate([(C.seg[same, :2] - a) @ t, (C.seg[same, 2:] - a) @ t])
    u0, u1 = ends.min(), ends.max()
    y0, y1 = C.lo[same].min(), C.hi[same].max()
    rr, cc = np.nonzero(np.isin(ph.hit, same))
    rows, cols = ph.hit.shape
    D = ph.cam.rays((cc + 0.5) * ph.cam.w / cols, (rr + 0.5) * ph.cam.h / rows)
    k = ph.dep[rr, cc] / np.maximum(np.hypot(D[:, 0], D[:, 2]), 1e-9)
    P = ph.cam.o + D * k[:, None]
    us = (P[:, [0, 2]] - a) @ t
    u0, u1 = max(u0, np.percentile(us, 1)), min(u1, np.percentile(us, 99))
    y0, y1 = max(y0, np.percentile(P[:, 1], 1)), min(y1, np.percentile(P[:, 1], 99))
    # keep a margin against loose poses
    mu = min(1.5, (u1 - u0) * 0.08)
    u0, u1 = u0 + mu, u1 - mu
    if u1 - u0 > 60:
        m = (u0 + u1) / 2; u0, u1 = m - 30, m + 30
    y1 = min(y1, y0 + 70)
    if u1 - u0 < 2.5 or y1 - y0 < 3:
        return None
    d = float(np.median(ph.dep[rr, cc]))
    ang = math.degrees(math.acos(min(1.0, float(abs(to[list(segs).index(s)] @ C.nrm[s]) / max(np.hypot(*to[list(segs).index(s)]), 1e-6)))))
    native = ph.cam.focal / d
    ppm = float(np.clip(native, 6, 16))
    ppm = min(ppm, 640 / max(u1 - u0, y1 - y0))
    W, H = int((u1 - u0) * ppm), int((y1 - y0) * ppm)
    U, Y = np.meshgrid(u0 + (np.arange(W) + 0.5) / ppm, y1 - (np.arange(H) + 0.5) / ppm)
    X, Z = a[0] + U * t[0], a[1] + U * t[1]
    px, py, z = ph.cam.project(np.stack([X, Y, Z], -1))
    ok = (z > 0.5) & (px > 2) & (px < ph.cam.w - 2) & (py > 2) & (py < ph.cam.h - 2)
    ci = np.clip((px / ph.cam.w * cols).astype(int), 0, cols - 1)
    ri = np.clip((py / ph.cam.h * rows).astype(int), 0, rows - 1)
    ok &= ph.own[ri, ci] == i
    # drop the bottom of the frame, where dashboards and traffic sit
    ok &= py < ph.cam.h * 0.93
    g = C.b[i]["g"]
    seg = None
    if ph.seg is not None:
        sh, sw = ph.seg.shape
        seg = ph.seg[np.clip((py / ph.cam.h * sh).astype(int), 0, sh - 1), np.clip((px / ph.cam.w * sw).astype(int), 0, sw - 1)]
    return dict(seg=seg, img=ph.sample(px, py).astype(np.float32), ok=ok, ppm=ppm, native=native, top=y1 - g, dist=d, ang=ang, part=int(C.part[s]),
                bearing=math.degrees(math.atan2(C.nrm[s][0], -C.nrm[s][1])) % 360)


def otsu(v):
    h, e = np.histogram(v, 64)
    c = (e[:-1] + e[1:]) / 2
    w = np.cumsum(h).astype(float); m = np.cumsum(h * c)
    w1 = w[-1] - w
    with np.errstate(all="ignore"):
        s = w * w1 * (m / w - (m[-1] - m) / w1) ** 2
    s = np.nan_to_num(s)
    j = int(s.argmax())
    return float(c[j]), float(s[j] / len(v) ** 2 / max(float(v.var()), 1e-9))


def period(v, m, ppm, lo, hi, prior=None):
    """Dominant repeat along axis 0 of an image, in metres, and its strength 0..1.
    Autocorrelation is summed over narrow strips, so a slight tilt or a partial occlusion does not wash it out."""
    n, w = v.shape
    if n < lo * ppm * 2.2:
        return None, 0.0
    sw = max(2, int(1.0 * ppm))
    k = w // sw
    if k < 1:
        return None, 0.0
    mf = m[:, :k * sw].astype(np.float32).reshape(n, k, sw).sum(2)
    x = (v[:, :k * sw] * m[:, :k * sw]).reshape(n, k, sw).sum(2) / np.maximum(mf, 1)
    ok = (mf > sw * 0.5).astype(np.float32)
    r = max(2, int(min(hi * 0.6, lo * 1.5) * ppm))
    ker = np.ones(2 * r + 1)
    sm = lambda q: np.apply_along_axis(lambda c: np.convolve(c, ker, "same")[:n], 0, q)
    x = (x - sm(x * ok) / np.maximum(sm(ok), 1e-3)) * ok
    N = 2 * n
    F, O = np.fft.rfft(x, N, axis=0), np.fft.rfft(ok, N, axis=0)
    num = np.fft.irfft((F * np.conj(F)).sum(1), N)[:n]
    cnt = np.fft.irfft((O * np.conj(O)).sum(1), N)[:n]
    if num[0] <= 1e-9:
        return None, 0.0
    ac = num / np.maximum(cnt, 1) / (num[0] / cnt[0])
    a, b = max(2, int(lo * ppm)), min(int(hi * ppm), int(n / 2.2))
    if b <= a + 1:
        return None, 0.0
    zero = np.nonzero(ac[:b] < 0.05)[0]
    if not len(zero):
        return None, 0.0
    a = max(a, int(zero[0]))
    peaks = [j for j in range(a, b) if ac[j] >= ac[j - 1] and ac[j] > ac[j + 1] and ac[j] > 0.12 and cnt[j] > cnt[0] * 0.2]
    if not peaks:
        return None, 0.0
    best = max(ac[j] for j in peaks)
    score = lambda j: ac[j] - (0.2 * abs(math.log(j / ppm / prior)) if prior else 0.08 * math.log2(j / ppm / lo))
    j = max((j for j in peaks if ac[j] > best * 0.7), key=score)
    l, c, r_ = ac[j - 1], ac[j], ac[j + 1]
    off = 0.5 * (l - r_) / (l - 2 * c + r_) if l - 2 * c + r_ < 0 else 0
    return float((j + off) / ppm), float(min(1.0, c))


def profile(v, m, axis):
    s, w = (v * m).sum(axis), m.sum(axis)
    good = w > max(3, 0.3 * w.max())
    if good.sum() < 8:
        return None
    idx = np.nonzero(good)[0]
    return np.interp(np.arange(idx[0], idx[-1] + 1), idx, s[idx] / w[idx])


def duty(sig, per, ppm):
    """Share of one period that the folded profile spends on its high side."""
    n = max(8, int(round(per * ppm)))
    ph = ((np.arange(len(sig)) / (per * ppm)) % 1 * n).astype(int) % n
    f = np.bincount(ph, sig, n) / np.maximum(np.bincount(ph, None, n), 1)
    lo, hi = np.percentile(f, [10, 90])
    return float((f > (lo + hi) / 2).mean()) if hi > lo else 0.5


def med(px):
    return np.median(px, 0)


def measure(ph, i, p, want=None, keep=False):
    """Raw measurements of building i in this photo. Colours are linear and normalised, before the albedo mapping."""
    e = elevation(ph, i, want)
    if e is None:
        return None
    img, ok, ppm = e["img"], e["ok"], e["ppm"]
    H, W = ok.shape
    hgt = e["top"] - (np.arange(H) + 0.5) / ppm
    curtain = p["mat"] == "glass"
    leaf = box(foliage(img), max(1, ppm * 0.4)) > 0.35
    clip = img.min(-1) > 248
    bad = leaf.copy()
    if e["seg"] is not None:
        leaf = box((e["seg"] != 1) & (e["seg"] != 5), max(1, ppm * 0.3)) > 0.3
        bad = leaf | (e["seg"] == 5) | (box(foliage(img), max(1, ppm * 0.3)) > 0.5)
    elif not curtain:
        # sky showing through where the massing is off, only near the top of the wall
        sm = box(img.mean(-1), 2); tex = box(np.abs(img.mean(-1) - sm), 2)
        bad |= sky(img) & (tex < 2.5) & (hgt[:, None] > e["top"] - max(4, (e["top"] - hgt[-1]) * 0.4))
    gf = max(3.2, min(p["gf"], 6))
    upper = (hgt > gf + 0.6)[:, None] & ok
    if upper.sum() < ok.sum() * 0.25:
        upper = (hgt > 1.5)[:, None] & ok
    seen = upper.sum()
    m = upper & ~bad
    if m.sum() < 300:
        return None
    lin = to_lin(img / 255) * ph.gain
    out = dict(ref=ph.rec.get("id"), part=e["part"], dist=round(e["dist"], 1), ang=round(e["ang"], 1), ppm=round(e["native"], 1),
               area=round(float(m.sum() / ppm / ppm), 1), clean=round(float(m.sum() / max(seen, 1)), 3), bearing=round(e["bearing"]),
               span=[round(W / ppm, 1), round(H / ppm, 1)], clipped=round(float(clip[m].mean()), 3))
    flat = delight(lin, m, max(4, 5 * ppm), 0.6)
    L = np.sqrt(np.maximum(flat @ LUM, 0))
    px, fl = lin[m], flat[m]
    out["mean"] = px.mean(0).tolist()
    out["align"] = None if ph.align is None else round(ph.align, 3)
    if e["seg"] is not None and ok.any():
        out["skyIn"] = round(float((e["seg"][ok] == 3).mean()), 3)
    out["seg"] = e["seg"] is not None
    out["contrast"] = float(np.percentile(L[m], 90) - np.percentile(L[m], 10))
    thr, sep = otsu(L[m])
    dark = (L < thr) & m
    lite = (L >= thr) & m
    share = float(dark.sum() / m.sum())
    out["dark"], out["sep"] = round(share, 3), round(sep, 3)
    wallpx = px[lite[m]] if lite.sum() > 50 else px
    darkpx = px[dark[m]] if dark.sum() > 50 else px
    # sample the middle of each class, away from edges and glare
    def core(q, a=25, b=75):
        l = q @ LUM; lo, hi = np.percentile(l, [a, b]); s = q[(l >= lo) & (l <= hi)]
        return med(s if len(s) else q)
    out["wall"], out["glass"], out["body"] = core(wallpx).tolist(), core(darkpx).tolist(), core(px, 20, 80).tolist()
    out["trim"] = core(wallpx, 80, 95).tolist()
    # how uniform the wall class is across the facade; a patchwork means occlusion or a slipped pose
    sub = px[::max(1, len(px) // 4000)]
    cl = lab(sub)
    out["spread"] = round(float(np.sqrt(((cl[:, 1:] - np.median(cl[:, 1:], 0)) ** 2).sum(1)).mean()), 2)

    # rhythm
    rr = np.nonzero(m.any(1))[0]; cc = np.nonzero(m.any(0))[0]
    sl = (slice(rr[0], rr[-1] + 1), slice(cc[0], cc[-1] + 1))
    fl_m, fl_s = period(L[sl], m[sl], ppm, 2.6, 5.2, p["floor"])
    bay_m, bay_s = period(L[sl].T, m[sl].T, ppm, 1.2, 7.0)
    out.update(floor=fl_m and round(fl_m, 2), floorS=round(fl_s, 2), bay=bay_m and round(bay_m, 2), bayS=round(bay_s, 2))
    dm, mf = dark.astype(np.float32), m.astype(np.float32)
    rp, cp = profile(dm, mf, 1), profile(dm, mf, 0)
    if rp is not None and cp is not None:
        tot = max(share * (1 - share), 1e-3)
        out["rowVar"], out["colVar"] = round(float(rp.var() / tot), 3), round(float(cp.var() / tot), 3)
        if fl_m: out["winH"] = round(duty(rp, fl_m, ppm), 2)
    gx = np.abs(np.diff(L, axis=1))[m[:, 1:] & m[:, :-1]].mean() if (m[:, 1:] & m[:, :-1]).any() else 0
    gy = np.abs(np.diff(L, axis=0))[m[1:] & m[:-1]].mean() if (m[1:] & m[:-1]).any() else 0
    out["aniso"] = round(float(gx / max(gy, 1e-4)), 2)

    # ground floor
    low = (hgt > 0.8)[:, None] & (hgt < min(gf, 4.5))[:, None] & ok & ~leaf
    if low.sum() > 200 and (low.any(1).sum() / ppm) > 1.8 and e["dist"] < 90:
        g = flat[low] @ LUM
        wl = float(np.median(fl[L[m] >= thr] @ LUM)) if lite.sum() > 50 else float(np.median(fl @ LUM))
        s = img[low]; sat = (s.max(1) - s.min(1)) / np.maximum(s.max(1), 1)
        band = (hgt > 2.6)[:, None] & (hgt < gf + 0.8)[:, None] & ok & ~leaf
        sb = img[band] if band.sum() > 50 else s
        satb = (sb.max(1) - sb.min(1)) / np.maximum(sb.max(1), 1)
        # how much the frontage changes from one 5 m stretch to the next
        step = max(4, int(5 * ppm)); chunks = []
        for c0 in range(0, W - step + 1, step):
            q = low[:, c0:c0 + step]
            if q.mean() > 0.02 and q.sum() > 60: chunks.append(lab(lin[:, c0:c0 + step][q].mean(0)))
        if e["seg"] is not None:
            sg = e["seg"][band] if band.sum() > 50 else e["seg"][low]
            satb = np.where(sg == 5, 1.0, satb * 0.8)
        out["ground"] = dict(open=round(float((g < wl * 0.45).mean()), 2), rel=round(float(np.median(g) / max(wl, 1e-3)), 2),
                             sign=round(float((satb > 0.45).mean()), 2), sat=round(float((sat > 0.45).mean()), 2),
                             vary=round(float(np.std(chunks, 0).sum()), 1) if len(chunks) > 2 else None, width=round(float(low.any(0).sum() / ppm), 1))
    if keep:
        out["_img"], out["_mask"] = img, m
    return out


def measure_night(ph, i):
    e = elevation(ph, i)
    if e is None:
        return None
    hgt = e["top"] - (np.arange(len(e["ok"])) + 0.5) / e["ppm"]
    m = e["ok"] & (hgt > 6)[:, None]
    if m.sum() < 400:
        return None
    s = e["img"][m]; l = s.mean(1)
    lit = l > max(110, np.percentile(l, 50) + 60)
    out = dict(ref=ph.rec.get("id"), lit=round(float(lit.mean()), 3), area=round(float(m.sum() / e["ppm"] ** 2), 1))
    if lit.sum() > 40:
        c = s[lit].mean(0); out["warmth"] = round(float((c[0] - c[2]) / max(c.mean(), 1)), 3)
    return out
