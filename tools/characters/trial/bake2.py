"""Bake multi-view, two-pose turnaround sheets into a relief atlas.

python3 tools/characters/trial/bake2.py <out dir> <lib dir> [<lib dir> ...] [--ppm 160] [--max 0] [--debug dir]

Each lib dir holds lib.json and one sheet per person (columns = viewing angles, rows = calm and hot pose).
"""
import argparse, glob, json, os, re, sys
from multiprocessing import Pool
import numpy as np, cv2
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sheet import key, split, crop, head, skin_mask, facing, decide

MW, MH = 1.6, 2.4          # virtual cell, metres
DMIN, DMAX = -0.6, 0.8
RAISED = ('cheer', 'fist', 'wave', 'leanCheer')
FRONT = ('film', 'lean', 'leanFilm', 'clap', 'drink', 'talk', 'fold')
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)


def to_lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def blur(v, s): return cv2.GaussianBlur(v.astype(np.float32), (0, 0), max(0.3, s))
def mblur(v, w, s): return blur(v * w, s) / np.maximum(blur(w, s), 1e-3)
def disk(r): r = max(1, int(round(r))); return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
def erode(m, r): return cv2.erode(m.astype(np.uint8), disk(r)) > 0
def dilate(m, r): return cv2.dilate(m.astype(np.uint8), disk(r)) > 0
def clean(m, r, least):
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, disk(r))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, disk(r)) > 0
    lab, n = ndi.label(m)
    if n == 0: return m
    s = ndi.sum(m, lab, range(1, n + 1))
    return np.isin(lab, np.nonzero(s >= least)[0] + 1)


def bleed(img, mask, s=3):
    if not mask.any(): return img
    idx = ndi.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    out = img[idx[0], idx[1]]
    sm = blur(out, s)
    return np.where(mask[..., None] if img.ndim == 3 else mask, img, sm)


def lab_of(c): return cv2.cvtColor(c.astype(np.float32), cv2.COLOR_RGB2Lab)


def dominant(px):
    """Most common colour among Lab samples."""
    if len(px) < 10: return None
    px = px[:: max(1, len(px) // 1500)].astype(np.float32)
    cv2.setRNGSeed(3)
    _, lab, cen = cv2.kmeans(px, 3, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 0.5), 2, cv2.KMEANS_PP_CENTERS)
    n = np.bincount(lab.ravel(), minlength=3)
    return cen[n.argmax()], n.max() / n.sum()


def cdist(L, c):
    d = L - c
    return np.sqrt((d[..., 0] * 0.45) ** 2 + d[..., 1] ** 2 + d[..., 2] ** 2)


def inflate(mask, ppm, step=2):
    """Round cross-sections from a Poisson solve: smooth tubes without the lumps of distance fields."""
    H, W = mask.shape
    small = cv2.resize(mask.astype(np.float32), (W // step, H // step), interpolation=cv2.INTER_AREA) > 0.4
    small[0] = small[-1] = False; small[:, 0] = small[:, -1] = False
    n = int(small.sum())
    if n < 4: return np.zeros((H, W), np.float32)
    idx = -np.ones(small.shape, np.int64); idx[small] = np.arange(n)
    ys, xs = np.nonzero(small)
    R, C, V = [np.arange(n)], [np.arange(n)], [np.full(n, 4.0)]
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        j = idx[ys + dy, xs + dx]; ok = j >= 0
        R.append(np.arange(n)[ok]); C.append(j[ok]); V.append(-np.ones(ok.sum()))
    A = coo_matrix((np.concatenate(V), (np.concatenate(R), np.concatenate(C))), shape=(n, n)).tocsc()
    u = np.zeros(small.shape, np.float32)
    u[small] = spsolve(A, np.ones(n))
    u = cv2.resize(u, (W, H), interpolation=cv2.INTER_CUBIC)
    h = np.sqrt(2 * np.maximum(u, 0)) * step / ppm
    return h * mask


def normals(h, ppm, k=1.0):
    gy, gx = np.gradient(h * ppm * k)
    N = np.dstack([-gx, gy, np.ones_like(gx)])
    return N / np.linalg.norm(N, axis=2, keepdims=True)


class View:
    pass


def load(args):
    d, p, ppm = args
    img = np.array(Image.open(os.path.join(d, p['file'])).convert('RGB'))
    rgb, alpha = key(img)
    yaws = p.get('yaws', [0, 45, 90, 135])
    slot, slots = p.get('slot', [0, 1])
    grid = split(alpha, len(yaws) * slots)
    if grid is None: return None
    kind, poses = p['kind'], (p['calm'], p['hot'])
    cells = [[crop(rgb, alpha, grid[r][slot * len(yaws) + k]) for k in range(len(yaws))] for r in range(2)]
    given = p.get('faces', [])
    checked = len(given) == 2 and all(len(g) == len(yaws) and all(ch in 'lr' or y == 0 for ch, y in zip(g, yaws)) for g in given)
    faces = [[1] * len(yaws) for _ in range(2)] if checked else decide([[facing(c, a, kind, poses[r]) if y > 0 else 0 for (c, a), y in zip(cells[r], yaws)] for r in range(2)], yaws)
    for r, s in enumerate(p.get('faces', [])):
        for k, ch in enumerate(s):
            if ch in 'lr': faces[r][k] = 1 if ch == 'r' else -1
    stature = p.get('height') or ((1.71 if p.get('sex') == 'm' else 1.60) - (0.05 if p.get('senior') else 0))
    body = stature if kind == 'stand' else stature * 0.77
    frac = 0.04 if kind == 'stand' else 0.05
    heads = [[head(a > 0.5, frac) for _, a in row] for row in cells]
    # One scale for the whole sheet keeps the person the same size in every view.
    tall = [cells[r][k][1].shape[0] - heads[r][k][0] for r in range(2) for k in range(len(yaws)) if not poses[r].startswith('lean')]
    if not tall: tall = [(cells[0][0][1].shape[0] - heads[0][0][0]) * 1.08]
    ref = np.percentile(tall, 75)
    s = body * ppm / ref
    CW, CH, FOOT = int(MW * ppm) // 4 * 4, int(MH * ppm) // 4 * 4, int(0.06 * ppm)
    s = min(s, (CH - FOOT - 8) / max(a.shape[0] for row in cells for _, a in row), (CW - 16) / max(a.shape[1] for row in cells for _, a in row))
    views = []
    for r in range(2):
        row = []
        for k, yaw in enumerate(yaws):
            c, a = cells[r][k]
            top, hx = heads[r][k]
            if faces[r][k] < 0: c, a, hx = c[:, ::-1].copy(), a[:, ::-1].copy(), a.shape[1] - 1 - hx
            m = a > 0.5; H, W = m.shape; B = H - top
            yy, xx = np.mgrid[0:H, 0:W]; t = (yy - top) / B
            sy = np.sin(np.radians(yaw))
            if kind == 'stand':
                # Under the hips, so both poses of a person stand on the same spot.
                ax = xx[m & (t > 0.5) & (t < 0.62)].mean()
                ax = 0.6 * ax + 0.4 * xx[m & (t > 0.9)].mean()
            else:
                band = m & (t > 0.3) & (t < 0.5)
                back = np.percentile(xx[band], 5) if band.any() else hx
                ax = (1 - sy) * hx + sy * (back + 0.13 * ppm / s)
            c = bleed(c, erode(a > 0.9, 1))
            w, h = round(W * s), round(H * s)
            interp = cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC
            ox = int(np.clip(CW / 2 - ax * s, 8, CW - 8 - w)); oy = CH - FOOT - h
            v = View()
            v.C = np.zeros((CH, CW, 3), np.float32); v.A = np.zeros((CH, CW), np.float32)
            v.C[oy:oy + h, ox:ox + w] = np.clip(cv2.resize(c, (w, h), interpolation=interp), 0, 1)
            v.A[oy:oy + h, ox:ox + w] = np.clip(cv2.resize(a, (w, h), interpolation=interp), 0, 1)
            v.M = v.A > 0.5
            v.C = bleed(v.C, erode(v.M, 1))
            v.ax, v.hy, v.hx, v.B = ox + ax * s, oy + top * s, ox + hx * s, B * s
            v.yaw, v.pose, v.kind, v.ppm, v.foot = yaw, poses[r], kind, ppm, FOOT
            v.yy, v.xx = np.mgrid[0:CH, 0:CW].astype(np.float32)
            v.t = (v.yy - v.hy) / v.B
            v.up = (CH - FOOT - v.yy) / ppm
            v.side = (v.xx - v.ax) / ppm
            v.L = lab_of(v.C)
            row.append(v)
        views.append(row)
    return views


def palette(views, kind):
    """Colours of the top, the legs and the skin, read from the frontal views."""
    tt, bt = ((0.24, 0.36), (0.6, 0.7)) if kind == 'stand' else ((0.3, 0.45), (0.62, 0.75))
    def grab(a, b, half):
        return np.concatenate([row[0].L[row[0].M & (row[0].t > a) & (row[0].t < b) & (np.abs(row[0].xx - row[0].hx) < half * row[0].ppm)] for row in views])
    sk = np.concatenate([v.L[v.M & skin_mask(v.C) & (v.t > 0.04) & (v.t < 0.14) & (np.abs(v.xx - v.hx) < 0.06 * v.ppm)] for row in views for v in row[:2]])
    skin = np.median(sk, 0) if len(sk) > 30 else None
    # Arms often cross the chest, so read the shirt from the whole torso and from behind.
    px = np.concatenate([v.L[v.M & (v.t > tt[0] - 0.02) & (v.t < tt[1] + 0.1) & (np.abs(v.xx - v.hx) < 0.14 * v.ppm)] for row in views for v in (row[0], row[-1])])
    if skin is not None:
        rest = px[cdist(px, skin) > 12]
        if len(rest) > 0.3 * len(px): px = rest
    return dominant(px), dominant(grab(*bt, 0.16)), skin


def segment(v, pal):
    top, bot, skin = pal
    ppm = v.ppm
    L = cv2.bilateralFilter(v.L, 5, 12, 3)
    dt = cdist(L, top[0]) if top else np.full(v.M.shape, 99, np.float32)
    db = cdist(L, bot[0]) if bot else np.full(v.M.shape, 99, np.float32)
    ds = cdist(L, skin) if skin is not None else np.full(v.M.shape, 99, np.float32)
    lim = 0.62 if v.kind == 'stand' else 0.7
    same = top and bot and cdist(top[0], bot[0]) < 10
    T = v.M & (dt < 16) & (dt <= ds) & (v.t > -0.4) & (v.t < lim)
    waist = 0.53 if v.kind == 'stand' else 0.6
    if not same: T &= (dt <= db) | (v.t < 0.4)
    if same or (top and bot and cdist(top[0], bot[0]) < 22): T &= v.t < waist
    S = v.M & (ds < 14) & (ds < dt) & ((ds < db) | (skin is not None and bot and cdist(skin, bot[0]) < 12 and v.t < 0.5))
    least = (0.04 * ppm) ** 2
    T = clean(T, 0.01 * ppm, least * 4)
    holes = ndi.binary_fill_holes(T) & ~T
    lab, n = ndi.label(holes)
    if n: T |= np.isin(lab, np.nonzero(ndi.sum(holes, lab, range(1, n + 1)) < least * 2)[0] + 1)
    # Grow into shaded folds next to the sure region.
    if top:
        near = v.M & (dt < 26) & (dt < ds) & ((dt < db) | same | (v.t < 0.4)) & (v.t < (waist if (same or (bot and cdist(top[0], bot[0]) < 22)) else lim))
        T |= near & dilate(T, 0.03 * ppm)
    # Never the face or hair; the collar below the chin stays in.
    neck = 0.125 if v.kind == 'stand' else 0.165
    T &= ~((v.t < neck) & (np.abs(v.xx - v.hx) < 0.11 * ppm))
    v.top = T & v.M
    v.skin = clean(S, 0.006 * ppm, least) & v.M & ~v.top
    v.bot = clean(v.M & (db < 16) & ~v.top & ~v.skin & (v.t > 0.4), 0.008 * ppm, least * 3) & v.M


def hull(row):
    """Carve a coarse body volume from the silhouettes of all views and read back each view's depth."""
    ppm = row[0].ppm
    if len(row) < 3: return
    CH, CW = row[0].M.shape
    cell = 0.025
    n = 56
    g = (np.arange(n) - n / 2 + 0.5) * cell
    X, Z = np.meshgrid(g, g, indexing='ij')          # X across the body, Z forward
    rows = np.arange(0, CH, max(1, int(cell * ppm)))
    vol = np.ones((len(rows), n, n), bool)
    for v in row:
        c, s_ = np.cos(np.radians(v.yaw)), np.sin(np.radians(v.yaw))
        # Generated views disagree a little, so carve loosely.
        loose = dilate(v.M, 0.05 * ppm)[rows]
        col = np.clip(((X * c + Z * s_) * ppm + v.ax).astype(int), 0, CW - 1)
        vol &= loose[:, col]
    # Round off the prism corners the few views leave.
    occ = ndi.gaussian_filter(vol.astype(np.float32), (1.5, 1.8, 1.8))
    solid = occ > 0.5
    for v in row:
        c, s_ = np.cos(np.radians(v.yaw)), np.sin(np.radians(v.yaw))
        u = (X * c + Z * s_).ravel(); d = (-X * s_ + Z * c).ravel()
        nb = 64
        bi = np.clip(((u + 0.8) / cell).astype(int), 0, nb - 1)
        front = np.full((len(rows), nb), np.nan, np.float32); back = front.copy()
        S = solid.reshape(len(rows), -1)
        for r in range(len(rows)):
            k = S[r]
            if not k.any(): continue
            f = np.full(nb, -9.0); b_ = np.full(nb, 9.0)
            np.maximum.at(f, bi[k], d[k]); np.minimum.at(b_, bi[k], d[k])
            ok = f > -9
            front[r, ok] = f[ok]; back[r, ok] = b_[ok]
        ok = ~np.isnan(front)
        if ok.sum() < 10: continue
        idx = ndi.distance_transform_edt(~ok, return_distances=False, return_indices=True)
        mid = ((front + back) / 2)[idx[0], idx[1]]
        half = ((front - back) / 2)[idx[0], idx[1]]
        mid = ndi.gaussian_filter(mid, (3.0, 2.5)); half = ndi.gaussian_filter(half, 3.0)
        # Resample onto the view.
        yy = (np.arange(CH) / (rows[1] - rows[0]))[:, None] * np.ones((1, CW))
        xx = np.ones((CH, 1)) * (((np.arange(CW) - v.ax) / ppm + 0.8) / cell - 0.5)[None]
        v.mid = ndi.map_coordinates(mid, [yy, xx], order=1, mode='nearest').astype(np.float32)
        v.half = ndi.map_coordinates(half, [yy, xx], order=1, mode='nearest').astype(np.float32)


def profile(row):
    hull(row)
    return None


def relief(v, prof):
    ppm, M, t = v.ppm, v.M, v.t
    sy, cy = np.sin(np.radians(v.yaw)), np.cos(np.radians(v.yaw))
    # Smooth body volume, flattened a little across the torso.
    # Narrow gaps between arm and body shouldn't pinch the volume.
    solid = cv2.morphologyEx(M.astype(np.uint8), cv2.MORPH_CLOSE, disk(0.02 * ppm)) > 0
    h = inflate(solid, ppm)
    h = 0.24 * np.tanh(h / 0.24)
    h = blur(h, 0.008 * ppm)
    form = h.copy()

    # Limbs and garments that cross the body stand on it with their own roundness.
    sh = 0.2 if v.kind == 'stand' else 0.26
    hip = 0.55 if v.kind == 'stand' else 0.62
    torso = M & (t > sh - 0.02) & (t < hip + 0.05)
    arms = clean(v.skin & torso, 0.008 * ppm, (0.05 * ppm) ** 2)
    if arms.any() and v.pose in FRONT and cy > 0.3:
        arms = ndi.binary_fill_holes(cv2.morphologyEx(arms.astype(np.uint8), cv2.MORPH_CLOSE, disk(0.02 * ppm)) > 0) & M
        ha = np.minimum(inflate(arms, ppm), 0.045)
        # Only where the limb lies over cloth.
        over = blur(erode(M, 0.02 * ppm) & dilate(v.top, 0.08 * ppm), 0.02 * ppm)
        form = form + blur(ha * 0.6 + 0.005 * arms, 0.008 * ppm) * over * cy
    # Cloth sits a few millimetres proud of skin, and the top overlaps the waistband.
    form = form + 0.007 * blur(v.top, 0.007 * ppm) + 0.005 * blur(v.bot, 0.007 * ppm)

    # Place each limb at the depth the other views measured, and give it that thickness.
    base = np.zeros_like(h)
    if hasattr(v, 'mid'):
        base = np.clip(v.mid, -0.4, 0.5).astype(np.float32)
        thick = np.clip(v.half, 0.05, 0.3)
        # Scale the round form toward the measured half depth.
        peak = ndi.maximum_filter(h, size=int(0.2 * ppm))
        k = np.clip(thick / np.maximum(blur(peak, 0.05 * ppm), 0.04), 0.8, 1.6)
        form = h * blur(k, 0.03 * ppm) + (form - h)
    if v.kind == 'stand': base = base + 0.03 * np.clip((t - 0.94) / 0.06, 0, 1) * max(cy, 0)

    # Folds: edge-preserving, thresholded so flat cloth stays flat.
    L = to_lin(v.C)
    lum = L @ LUM
    ll = np.log(lum + 0.03).astype(np.float32)
    w = M.astype(np.float32)
    sm = cv2.bilateralFilter(ll, 7, 0.35, 0.02 * ppm)
    soft = lambda f, th: np.sign(f) * np.maximum(np.abs(f) - th, 0)
    inner = blur(erode(M, 0.015 * ppm), 0.008 * ppm)
    # Colour boundaries between garments are not folds.
    # Measure folds inside each garment so hems and skin edges don't read as creases.
    f1 = np.zeros_like(ll); f2 = np.zeros_like(ll); gate = np.zeros_like(ll)
    for part, k in ((v.top, 1.0), (v.bot, 1.0), (M & ~v.top & ~v.bot & ~v.skin, 0.6), (v.skin, 0.6)):
        if part.sum() < 50: continue
        pw = part.astype(np.float32)
        f1 = np.where(part, mblur(sm, pw, 0.006 * ppm) - mblur(sm, pw, 0.03 * ppm), f1)
        f2 = np.where(part, mblur(sm, pw, 0.015 * ppm) - mblur(sm, pw, 0.07 * ppm), f2)
        gate = np.where(part, blur(erode(part, 0.01 * ppm), 0.008 * ppm) * k, gate)
    gate = gate * inner
    fold = (0.25 * np.tanh(soft(f1, 0.02) / 0.25) * 0.03 + 0.25 * np.tanh(soft(f2, 0.03) / 0.25) * 0.045) * gate
    return h, form, base, fold.astype(np.float32), ll


def landmarks(v):
    ppm, M = v.ppm, v.M
    hx = (v.hx - v.ax) / ppm
    crown = (v.M.shape[0] - v.foot - v.hy) / ppm
    sh = crown - (0.2 if v.kind == 'stand' else 0.26) * v.B / ppm
    # Outermost reach of each arm: [x, y] left and right of the head.
    rest = lambda sg: [hx + sg * 0.2 * max(0.4, abs(np.cos(np.radians(v.yaw)))), sh - 0.5, 0]
    out = [rest(-1), rest(1)]
    if v.pose in RAISED:
        sel = M & (((v.up > crown + 0.03) & ((np.abs(v.side - hx) > 0.1) | (v.up > crown + 0.1))) | ((v.up > sh + 0.15) & (np.abs(v.side - hx) > 0.2)))
        sel = clean(sel, 1, (0.03 * ppm) ** 2)
        if sel.any():
            def tip(q):
                top = v.up[q].max(); q = q & (v.up > top - 0.1)
                return [float(v.side[q].mean()), float(v.up[q].mean()), 1]
            l, r = sel & (v.side < hx), sel & (v.side >= hx)
            if v.pose == 'cheer' and l.sum() > 20 and r.sum() > 20 and np.ptp(v.side[sel]) > 0.3: out = [tip(l), tip(r)]
            else:
                q = tip(sel); out[0 if q[0] < hx else 1] = q
    # Where the hands work in front of the body.
    hand = [hx + 0.25 * np.sin(np.radians(v.yaw)), sh + (0.15 if v.pose in ('film', 'leanFilm') else -0.2)]
    if v.pose in ('lean', 'leanCheer'):
        band = M & (v.up > 0.9) & (v.up < 1.4)
        if band.any() and v.yaw > 60:
            fx = np.percentile(v.side[band], 97)
            tipm = band & (v.side > fx - 0.12)
            hand = [float(fx), float(np.percentile(v.up[tipm], 25))]
        else: hand = [hx + 0.3 * np.sin(np.radians(v.yaw)), sh - 0.22]
    return [hx, sh], crown, out, hand


def finish(v, prof, recolor):
    ppm, M = v.ppm, v.M
    h, form, base, fold, ll = relief(v, prof)
    w = M.astype(np.float32)
    L = to_lin(v.C)
    N0 = normals(blur(h, 0.01 * ppm), ppm)
    resid = ll - mblur(ll, w, 0.09 * ppm)
    X = np.stack([N0[..., 0][M], N0[..., 1][M], N0[..., 2][M] - 0.8], 1)
    coef = np.linalg.lstsq(X, np.clip(resid[M], -0.5, 0.5), rcond=None)[0]
    shade = np.exp(-(N0[..., 0] * coef[0] + N0[..., 1] * coef[1] + (N0[..., 2] - 0.8) * coef[2]) * 0.7)
    L = L * np.clip(shade, 0.82, 1.22)[..., None]
    lum = (L @ LUM)[..., None]
    L = (lum + (L - lum) * 0.82) * 0.8
    L = np.where(L > 0.5, 0.5 + (L - 0.5) * 0.45, L)
    # Lift the darkest cloth so its folds survive night lighting.
    L = L + 0.012 * (1 - np.clip(lum / 0.1, 0, 1)) * np.clip(1 + resid[..., None] * 3, 0.3, 2)

    depth = base + form
    cav = np.clip((blur(form, 0.04 * ppm) - form) * 10, 0, 0.4)
    ao = np.clip(1 - cav - np.clip(-fold, 0, 0.01) * 12, 0.55, 1)
    C = to_srgb(L * (0.4 + 0.6 * ao)[..., None]).astype(np.float32)
    # Restore the crispness lost in resampling.
    C = np.clip(C + 0.6 * (C - blur(C, 1.0)), 0, 1)

    N = normals(blur(form, 0.004 * ppm) + fold, ppm, 1.4)
    core = erode(M, 1)
    N = bleed(N, core)
    N /= np.linalg.norm(N, axis=2, keepdims=True)
    D = blur(bleed(depth, core), 0.015 * ppm)
    # The mask is stored at half size, so it runs a little wide and the shader trims it by colour.
    G = blur(bleed(dilate(v.top, 0.012 * ppm).astype(np.float32), core, 1), 0.7) if recolor else np.zeros_like(D)
    sh, crown, arms, hand = landmarks(v)
    return C, v.A, N, D, G, dict(yaw=v.yaw, sh=[round(float(q), 3) for q in sh], h=round(float(crown), 3),
                                 arms=[[round(float(q), 3) for q in a] for a in arms], hand=[round(float(q), 3) for q in hand])


u8 = lambda v: (np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)


def person(args):
    """Bake one person, or the seated and standing sheets of one person with a shared palette."""
    d, group, ppm, dbg = args
    loaded = []
    for p in group:
        try:
            views = load((d, p, ppm))
        except Exception as e:
            print('skip', p['id'], e); continue
        if views is None: print('skip', p['id'], 'grid'); continue
        loaded.append((p, views))
    if not loaded: return []
    lead = max(loaded, key=lambda e: e[0]['kind'] == 'stand')
    pal = palette(lead[1], lead[0]['kind'])
    ok = all([prepare(p, views, pal, ppm) for p, views in loaded])
    out = [finish_person(p, views, ok, dbg) for p, views in loaded]
    tones = [m['top'] for m, _ in out if 'top' in m]
    for m, _ in out:
        m['ppm'] = ppm
        if tones: m['top'] = [round(float(q), 4) for q in np.mean(tones, 0)]
    return out


def prepare(p, views, pal, ppm):
    for row in views:
        for v in row: segment(v, pal)
    covers = []
    for row in views:
        f = row[0]
        chest = f.M & (f.t > 0.22) & (f.t < 0.45) & (np.abs(f.xx - f.hx) < 0.14 * ppm) & ~f.skin
        covers.append((f.top & chest).sum() / max(1, chest.sum()))
        # A patchy mask would recolour badly.
        hull = cv2.morphologyEx(f.top.astype(np.uint8), cv2.MORPH_CLOSE, disk(0.05 * ppm)) > 0
        covers.append(f.top.sum() / max(1, (hull & f.M).sum()) - 0.3)
    # The same shirt must be found from every side.
    areas = [v.top.sum() / max(1, v.M.sum()) for row in views for v in row]
    steady = min(areas) > 0.4 * np.median(areas)
    apart = pal[0] is not None and (pal[2] is None or cdist(pal[0][0], pal[2]) > 14)
    return bool(p.get('recolor', True) and apart and steady and max(covers[::2]) > 0.6 and min(covers[::2]) > 0.4 and min(covers[1::2]) > 0.5)


def finish_person(p, views, recolor, dbg):
    items, tone = [], []
    for row in views:
        prof = profile(row)
        for v in row:
            C, A, N, D, G, meta = finish(v, prof, recolor)
            if recolor and v.top.any(): tone.append(np.median(to_lin(C[v.top]), 0))
            ys, xs = np.nonzero(A > 0.04)
            g = 6
            x0, x1 = max(0, (xs.min() - g) // 4 * 4), min(A.shape[1], -(-(xs.max() + g) // 4) * 4)
            y0, y1 = max(0, (ys.min() - g) // 4 * 4), min(A.shape[0], -(-(ys.max() + g) // 4) * 4)
            alb = u8(np.dstack([C, A]))[y0:y1, x0:x1]
            rel = u8(np.dstack([N[..., 0] * 0.5 + 0.5, N[..., 1] * 0.5 + 0.5, (D - DMIN) / (DMAX - DMIN), G]))[y0:y1, x0:x1]
            # Pixel in the crop that sits on the ground under the anchor.
            meta['o'] = [round(float(v.ax - x0), 1), float(A.shape[0] - v.foot - y0)]
            items.append((meta, alb, rel))
    if dbg:
        strip = []
        for meta, alb, rel in items:
            n = rel[..., :2].astype(np.float32) / 127.5 - 1
            nz = np.sqrt(np.maximum(0.04, 1 - (n ** 2).sum(-1)))
            l = np.clip(n[..., 0] * 0.5 + n[..., 1] * 0.5 + nz * 0.7, 0, 1)
            a = alb[..., 3:] / 255
            col = alb[..., :3] * a
            tint = col * (1 - rel[..., 3:] / 255 * 0.6) + np.array([0, 255, 0]) * rel[..., 3:] / 255 * 0.6 * a
            strip.append(np.vstack([tint, (np.dstack([l] * 3) * 230 * a)]).astype(np.uint8))
        Hm = max(s.shape[0] for s in strip)
        Image.fromarray(np.hstack([np.pad(s, ((0, Hm - s.shape[0]), (0, 0), (0, 0))) for s in strip])).save(os.path.join(dbg, p['id'] + '.jpg'), quality=88)
    meta = dict(id=p['id'], kind=p['kind'], senior=bool(p.get('senior')), sex=p.get('sex', 'm'), calm=p['calm'], hot=p['hot'], n=len(views[0]))
    # `person` ties the seated and standing entries of one individual together.
    if p.get('person'): meta['person'] = p['person']
    if p.get('stands'): meta['stands'] = True
    if p['calm'] == 'lean':
        k = min(range(len(views[0])), key=lambda k: abs(views[0][k].yaw - 90))
        meta['reach'] = items[k][0]['hand']
    if recolor and tone: meta['top'] = [round(float(q), 4) for q in np.median(tone, 0)]
    return meta, items


def pack(items, W):
    """Skyline-free shelf packing with a second chance in leftover gaps."""
    order = sorted(range(len(items)), key=lambda i: -items[i][1].shape[0])
    shelves, place, y = [], {}, 0
    for i in order:
        h, w = items[i][1].shape[:2]
        for s in shelves:
            if s[2] + w <= W: place[i] = (s[2], s[0]); s[2] += w; break
        else:
            shelves.append([y, h, w]); place[i] = (0, y); y += h
    return place, -(-y // 16) * 16


def recorded(d):
    """Sheets whose generation prompt is written down under a markdown heading in prompts*.md."""
    out = set()
    for f in glob.glob(os.path.join(d, 'prompts*.md')):
        for line in open(f):
            m = re.match(r'#+\s+`?([\w.-]+?)(?:\.(?:png|jpe?g|webp))?`?(?:\s|$)', line)
            if m: out.add(m.group(1))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('out'); ap.add_argument('libs', nargs='+')
    ap.add_argument('--ppm', type=int, default=160); ap.add_argument('--max', type=int, default=0)
    ap.add_argument('--width', type=int, default=4096); ap.add_argument('--debug')
    ap.add_argument('--rosters', type=int, default=1, help='split the trackside cast over this many atlases; each keeps every grandstand figure')
    ap.add_argument('--only'); ap.add_argument('--stands', type=float, default=0.75, help='resolution share for grandstand figures')
    ap.add_argument('--relief', type=float, default=0.5)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    if a.debug: os.makedirs(a.debug, exist_ok=True)
    jobs = []
    for d in a.libs:
        groups = {}
        rec = recorded(d)
        for p in json.load(open(os.path.join(d, 'lib.json')))['people']:
            if a.only and p['id'] not in a.only.split(','): continue
            stem = os.path.splitext(os.path.basename(p['file']))[0]
            if not (p.get('prompt') or stem in rec or p['id'] in rec):
                print('skip', p['id'], 'no recorded prompt'); continue
            groups.setdefault(p.get('person') or p['id'], []).append(p)
        for g in groups.values():
            jobs.append((d, g, int(round(a.ppm * a.stands)) if g[0].get('stands') else a.ppm, a.debug))
    if a.max: jobs = jobs[:a.max]
    with Pool(max(1, (os.cpu_count() or 2) - 1)) as pool: res = [r for rs in pool.map(person, jobs) for r in rs]
    if a.rosters <= 1: return write(res, a, a.out, [])
    # Deal people out in turn within each pose and age group so every roster has the same mix.
    shared = [r for r in res if r[0].get('stands') or r[0]['kind'] == 'sit']
    rest = sorted((r for r in res if not (r[0].get('stands') or r[0]['kind'] == 'sit')), key=lambda r: (r[0]['calm'], r[0]['senior'], r[0]['sex'], r[0]['hot']))
    dirs = [f'roster{k}/' for k in range(1, a.rosters)]
    for k in range(a.rosters):
        part = [(dict(m), [(dict(v), A, R) for v, A, R in its]) for m, its in rest[k::a.rosters] + shared]
        write(part, a, os.path.join(a.out, dirs[k - 1]) if k else a.out, [] if k else dirs)


def write(res, a, out, rosters):
    os.makedirs(out, exist_ok=True)
    items = [it for _, its in res for it in its]
    W = a.width
    place, H = pack(items, W)
    alb = np.zeros((H, W, 4), np.uint8); alb[..., :3] = 110
    rel = np.zeros((H, W, 4), np.uint8); rel[...] = (128, 128, 109, 0)
    for i, (meta, A, R) in enumerate(items):
        x, y = place[i]; h, w = A.shape[:2]
        alb[y:y + h, x:x + w] = A; rel[y:y + h, x:x + w] = R
        meta['r'] = [x, y, w, h]
    people, k = [], 0
    for meta, its in res:
        meta['v'] = k; k += len(its); people.append(meta)
    Image.fromarray(alb).save(os.path.join(out, 'albedo.webp'), quality=88, alpha_quality=90, exact=True, method=4)
    # The garment mask rides in alpha.
    k = a.relief
    small = rel if k == 1 else cv2.resize(rel, (int(W * k) // 4 * 4, int(H * k) // 4 * 4), interpolation=cv2.INTER_AREA)
    Image.fromarray(small).save(os.path.join(out, 'relief.webp'), quality=92, alpha_quality=80, exact=True, method=4)
    man = dict(version=2, size=[W, H], ppm=a.ppm, depth=[DMIN, DMAX], people=people, views=[it[0] for it in items])
    if rosters: man['rosters'] = rosters
    json.dump(man, open(os.path.join(out, 'figures.json'), 'w'), separators=(',', ':'))
    print(out, len(people), 'people', len(items), 'views', W, H)


if __name__ == '__main__':
    main()
