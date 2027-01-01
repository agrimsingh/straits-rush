"""Adapted from tools/characters/cast/skin3d.py.

Project the turnaround views onto a fitted body and bake them into one texture."""
import numpy as np, cv2
from scipy import ndimage as ndi
from scipy.interpolate import RBFInterpolator
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from body3d import CW, CH, FOOT, PPM, SIDES, GRID, XX, mx, my, row, col, runs, seg_dist, chain_dist
from sheets import fill
from raster3d import raster, interp, ortho
import faces


def bleed(C, m):
    if not m.any(): return C
    o = fill(C, m); sm = cv2.GaussianBlur(o, (0, 0), 2)
    return np.where(m[..., None], C, sm)


def inpaint(C, ok, inside):
    """Fill covered parts of the figure from the surrounding cloth, then bleed outward."""
    hole = inside & ~ok
    if hole.any() and ok.any():
        base = fill(C, ok)
        extra = cv2.GaussianBlur(np.ascontiguousarray(base[..., 3:]), (0, 0), 3)
        extra[..., :2] = 0
        u8 = (np.clip(base[..., :3], 0, 1) * 255).astype(np.uint8)
        small = cv2.resize(u8, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
        hm = cv2.resize(dilate(hole, 2).astype(np.uint8), small.shape[1::-1], interpolation=cv2.INTER_NEAREST)
        fixed = cv2.resize(cv2.inpaint(small, hm, 4, cv2.INPAINT_TELEA), C.shape[1::-1]).astype(np.float32) / 255
        C = np.where(ok[..., None], C, np.dstack([fixed, extra]))
        return bleed(C, ok | hole)
    return bleed(C, ok)


def erode(m, n=1): return cv2.erode(m.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=n) > 0
def dilate(m, n=1): return cv2.dilate(m.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=n) > 0


def samp(img, u, v):
    """Bilinear lookup at pixel coords."""
    n = len(u); W = 1024; H = (n + W - 1) // W
    a = np.zeros(H * W, np.float32); b = a.copy(); a[:n] = u; b[:n] = v
    o = cv2.remap(img, a.reshape(H, W), b.reshape(H, W), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return o.reshape((H * W,) + img.shape[2:])[:n]


def to_px(u, y): return CW / 2 + u * PPM, CH - FOOT - y * PPM


class Src:
    """One projection: direction toward its camera, an image for the trunk and one per arm."""
    def __init__(s, ang, mirror=False):
        s.ang = -ang if mirror else ang
        s.c, s.s = np.cos(ang), np.sin(ang); s.mir = -1.0 if mirror else 1.0
        s.dir = np.array([-s.s * s.mir, 0, s.c])

    def uv(s, P):
        x = P[..., 0] * s.mir
        return x * s.c + P[..., 2] * s.s, P[..., 1], -x * s.s + P[..., 2] * s.c


def warp_field(dst, src, smooth=0.002):
    """Map from model-projection pixels to source pixels through control pairs given in metres."""
    dst, src = np.asarray(dst), np.asarray(src)
    off = np.clip(src - dst, -0.2, 0.2)
    # Anchors far away hold the mean shift.
    ring = np.array([[x, y] for x in (-0.9, 0.9) for y in (-0.3, 0.8, 1.6, 2.5)])
    D = np.vstack([dst, ring]); O = np.vstack([off, np.tile(np.median(off, 0), (len(ring), 1))])
    f = RBFInterpolator(D, O, kernel='thin_plate_spline', smoothing=smooth)
    g = GRID[::8, ::8].reshape(-1, 2)
    o = f(g).reshape(GRID[::8, ::8].shape).astype(np.float32)
    o = cv2.resize(o, (CW, CH), interpolation=cv2.INTER_LINEAR)
    yy, xx = np.mgrid[0:CH, 0:CW].astype(np.float32)
    return xx + o[..., 0] * PPM, yy - o[..., 1] * PPM


def remap(img, mp): return cv2.remap(img.astype(np.float32), mp[0], mp[1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def row_field(model, src, lo, hi):
    """Per-row horizontal stretch that lays the source outline over the model's. Rows stay level."""
    A = np.full((CH, 4), np.nan)
    for r in range(CH):
        y = my(r)
        if not lo < y < hi: continue
        a = np.nonzero(model[r])[0]; b = np.nonzero(src[r])[0]
        if len(a) < 6 or len(b) < 6: continue
        A[r] = [a[0], a[-1], b[0], b[-1]]
    ok = ~np.isnan(A[:, 0])
    if ok.sum() < 10: A[:] = [0, CW, 0, CW]; ok[:] = True
    idx = np.arange(CH)
    A = np.stack([np.interp(idx, idx[ok], A[ok, i]) for i in range(4)], 1)
    cm, cs = (A[:, 0] + A[:, 1]) / 2, (A[:, 2] + A[:, 3]) / 2
    k = np.clip((A[:, 3] - A[:, 2]) / np.maximum(A[:, 1] - A[:, 0], 1), 0.7, 1.4)
    sm = lambda q: ndi.gaussian_filter1d(ndi.median_filter(q, 15), 6)
    cm, cs, k = sm(cm), sm(cs), sm(k)
    yy, xx = np.mgrid[0:CH, 0:CW].astype(np.float32)
    return (cs[:, None] + (xx - cm[:, None]) * k[:, None]).astype(np.float32), yy


def edge_pairs(model, src, step=10, tol=0.12):
    """Pairs of outline edges on rows where both masks have the same number of spans."""
    A, B = [], []
    for r in range(0, CH, step):
        a = [o for o in runs(model[r], 4) if o[1] - o[0] > 5]; b = [o for o in runs(src[r], 4) if o[1] - o[0] > 5]
        if not a or len(a) != len(b) or len(a) > 2: continue
        for (a0, a1), (b0, b1) in zip(a, b):
            if abs((a1 - a0) - (b1 - b0)) / PPM > 0.15: continue
            for p, q in ((a0, b0), (a1, b1)):
                if abs(p - q) / PPM < tol: A.append([mx(p), my(r)]); B.append([mx(q), my(r)])
    return A, B


def arm_map(P, mc, oc):
    """Carry points near the model chain mc (2D) onto the observed chain oc."""
    best = np.full(len(P), 9.0); out = P.copy()
    for i in range(len(mc) - 1):
        d, t = seg_dist(P, mc[i], mc[i + 1])
        a = mc[i + 1] - mc[i]; la = max(np.linalg.norm(a), 1e-4); a = a / la
        b = oc[i + 1] - oc[i]; lb = max(np.linalg.norm(b), 1e-4); b = b / lb
        rel = P - (mc[i] + t[:, None] * (mc[i + 1] - mc[i]))
        along = rel @ a; across = rel @ np.array([-a[1], a[0]])
        if lb < 0.04: b = a
        q = oc[i] + t[:, None] * (oc[i + 1] - oc[i]) + along[:, None] * b + 0.6 * across[:, None] * np.array([-b[1], b[0]])
        m = d < best; best[m] = d[m]; out[m] = q[m]
    return out


def proj2(ang, P):
    P = np.asarray(P); return np.stack([P[..., 0] * np.cos(ang) + P[..., 2] * np.sin(ang), P[..., 1]], -1)


def observed_chain(b, v, k, match, ang):
    """The arm chain as drawn in view v, or None."""
    mc = proj2(ang, b.chain(k))
    if v.yaw == 0: return mc, proj2(ang, b.seen[k])
    if v.yaw == 135:
        # Detectors often swap or misplace arms seen from behind, so find each arm on the outline.
        oc = proj2(ang, b.seen[k]); sg = 1.0 if oc[2, 0] > 0 else -1.0
        for i in (1, 2):
            xs = np.nonzero(v.M[row(oc[i, 1])])[0]
            if len(xs): oc[i, 0] = mx(xs[-1] if sg > 0 else xs[0]) - sg * b.rad[k] * (1.0 if i == 1 else 0.7)
        oc[0, 0] += 0.5 * (oc[1, 0] - oc[0, 0])
        d = oc[2] - oc[1]; oc[3] = oc[2] + d / max(np.linalg.norm(d), 1e-6) * np.linalg.norm(mc[3] - mc[2])
        return mc, oc
    m = match.get(k)
    if m is None: return mc, None
    ch = m[1]
    oc = proj2(ang, b.seen[k])
    if 'sh' in ch and v.yaw != 90: oc[0] = ch['sh']
    for i, n in ((1, 'el'), (2, 'wr')):
        if n in ch: oc[i] = ch[n]
    if 'el' not in ch: oc[1] = mc[1] + 0.5 * (oc[2] - mc[2])
    if 'wr' not in ch: oc[2] = mc[2] + (oc[1] - mc[1])
    d = oc[2] - oc[1]; L = np.linalg.norm(mc[3] - mc[2])
    oc[3] = oc[2] + d / max(np.linalg.norm(d), 1e-6) * max(L, 0.05)
    if np.abs(oc - mc).max() > 0.3: return mc, None
    return mc, oc


def plain_back(b, f):
    """A stand-in back from the front view: hair over the face, and bags, straps and prints taken off the shirt."""
    C = f.Ct.copy(); ok = f.okt > 0.5
    # Hair colour from behind the head in profile.
    S = b.S; r = row(b.nose[1] + 0.02)
    back = S.M & (np.abs(GRID[..., 1] - b.nose[1] - 0.03) < 0.05) & (GRID[..., 0] < b.zb[r] + 0.06) & (GRID[..., 0] > b.zb[r] - 0.03)
    hair = np.median(S.C[back][:, :3], 0) if back.sum() > 10 else C[row(b.H - 0.03), col(b.nose[0]), :3]
    face = (GRID[..., 1] > b.nose[1] - 0.1) & (GRID[..., 1] < b.H + 0.05) & (np.abs(GRID[..., 0] - b.nose[0]) < 0.13)
    fm = cv2.GaussianBlur(face.astype(np.float32), (0, 0), 2.5)[..., None]
    C[..., :3] = C[..., :3] * (1 - fm) + hair * fm; C[..., 3:5] *= 1 - fm
    torso = ok & (GRID[..., 1] > b.hipy + 0.08) & (GRID[..., 1] < b.shy + 0.02) & (np.abs(GRID[..., 0] - b.cx_sh) < b.half_sh)
    if torso.sum() > 100:
        lab = cv2.cvtColor(np.ascontiguousarray(C[..., :3]), cv2.COLOR_RGB2Lab)
        px_ = lab[torso][::3]
        _, lb, cen = cv2.kmeans(px_, 3, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 10, 1.0), 2, cv2.KMEANS_PP_CENTERS)
        main = cen[np.bincount(lb.ravel()).argmax()]
        odd = torso & (np.linalg.norm((lab - main) * [0.6, 1, 1], axis=-1) > 16)
        odd = cv2.morphologyEx(odd.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
        if 0.02 < odd.sum() / torso.sum() < 0.45:
            odd = dilate(odd, 3) & torso
            good = torso & ~odd
            filled = fill(C, good)
            filled[..., :3] = cv2.GaussianBlur(np.ascontiguousarray(filled[..., :3]), (0, 0), 4)
            filled[..., 3:5] = 0
            om = cv2.GaussianBlur(odd.astype(np.float32), (0, 0), 1.5)[..., None]
            C = C * (1 - om) + filled * om
    return C.astype(np.float32)


def row_profile(C, m):
    w = m.sum(1).astype(np.float32)
    p = (C[..., :3] * m[..., None]).sum(1) / np.maximum(w, 1)[:, None]
    return p, w > 4


def level(b, ref, C, ok):
    """Shift rows of another view so hems and waistbands meet those of the front view."""
    pr, vr = ref; p, v = row_profile(C, ok > 0.5)
    r0, r1 = row(b.hipy + 0.3), row(0.1)
    D = 12; shifts = np.arange(-D, D + 1)
    cost = np.zeros((CH, len(shifts)), np.float32)
    for i, d in enumerate(shifts):
        q = np.roll(p, -d, 0); vq = np.roll(v, -d)
        cost[:, i] = np.where(vr & vq, np.abs(pr - q).sum(1), 0.3) + 0.004 * abs(d)
    cost = ndi.uniform_filter1d(cost, 31, axis=0)
    d = shifts[cost.argmin(1)].astype(np.float32)
    d[:r0] = 0; d[r1:] = 0
    d = ndi.gaussian_filter1d(ndi.median_filter(d, 21), 8)
    return d


def build_sources(b, V, T, part):
    """part per vertex: 0 trunk, 1 arm R, 2 arm L."""
    srcs = []
    ref = None
    tp = part[T].max(1)
    def depth(ang, sel=None):
        return raster(ortho(V, ang, CW, CH, PPM, FOOT), T if sel is None else T[sel], CW, CH)[2]
    views = [(b.F, {}, 1.6), (b.Q, b.mq, 0.5), (b.S, b.ms, 1.0), (b.B, b.mb, 1.2)]
    for v, match, gain in views:
        if v is None: continue
        # The rear view stands in for the whole back, so it is stretched onto a straight rear projection.
        ang = np.pi if v.yaw == 135 else b.ang[v.yaw]
        zall = depth(ang); zcore = depth(ang, tp == 0); zarm = depth(ang, tp > 0)
        core_m = zcore > -1e8
        valid = erode(v.M, 1)
        chains = {k: observed_chain(b, v, k, match, ang) for k in SIDES}
        cover = np.zeros_like(v.M)
        for k in SIDES:
            mc, oc = chains[k]
            if oc is None: continue
            r = b.rad[k] + (0.015 if v.yaw == 0 else 0.03)
            pts = np.vstack([oc[0] + (0.35 if v.yaw == 0 else 0.5) * (oc[1] - oc[0]), oc[1:]])
            cover |= chain_dist(GRID, pts) < r
            if v.yaw != 0:
                d = oc[3] - oc[2]; d = d / max(np.linalg.norm(d), 1e-6)
                cover |= seg_dist(GRID, oc[2], oc[2] + d * 0.17 * b.k)[0] < 0.07
        front = b.act in ('clap', 'film') and v.yaw in (0, 45)
        if front:
            # Hands held before the chest must not stay painted on it.
            for k in SIDES:
                oc = chains[k][1]
                if oc is None: continue
                cover |= chain_dist(GRID, oc[1:]) < b.rad[k] + 0.035
                cover |= np.linalg.norm(GRID - (oc[2] + [0, 0.05]), axis=-1) < 0.11 * b.k
            cover &= GRID[..., 1] < b.shy + 0.03
            if b.phone is not None:
                pc = proj2(ang, [*b.phone, b.seen['R'][2][2] + 0.05])
                cover |= (np.abs(GRID[..., 0] - pc[0]) < 0.055) & (GRID[..., 1] > pc[1] - 0.1) & (GRID[..., 1] < min(pc[1] + 0.08, b.nose[1] - 0.09 * b.k))
        if v.yaw == 0:
            if not front:
                cover &= dilate(zarm > zcore + 0.01, 2)
                # Arms held clear of the trunk must not bleed onto its edge.
                cover |= ~dilate(b.core, 1) & (GRID[..., 1] < b.shy - 0.04) & (GRID[..., 1] > 0.4)
            mp = None
        elif v.yaw != 135:
            low = GRID[..., 1] < b.hipy - 0.15
            A, B = edge_pairs(core_m & (low | ~dilate(zarm > -1e8, 3)), v.M & (low | ~cover))
            if v.yaw == 90:
                keep = [i for i, a in enumerate(A) if a[1] < b.hipy - 0.1 or a[1] > b.nose[1] - 0.05]
                A, B = [A[i] for i in keep], [B[i] for i in keep]
                for y in np.linspace(b.hipy, b.shy, 4):
                    r = row(y); c = (b.zb[r] + b.zf[r]) / 2; A.append([c, y]); B.append([c, y])
            else:
                for n in ('sh', 'hip', 'kn', 'an'):
                    for k in SIDES:
                        if n + k in v.j and v.conf[n + k] > 0.35:
                            A.append(proj2(ang, b.J[n + k])); B.append(v.j[n + k])
                if 'nose' in v.j:
                    r = row(b.nose[1]); A.append(proj2(ang, [b.nose[0], b.nose[1], b.zf[r] - 0.01])); B.append(v.j['nose'])
            if len(A) < 4: A, B = [[0, 0.5], [0, 1.2], [0.2, 1.0]], [[0, 0.5], [0, 1.2], [0.2, 1.0]]
            mp = warp_field(A, B, 0.004)
            if v.yaw == 90 and 'nose' in v.j:
                # One rigid shift for the head keeps the profile's features intact.
                du, dv = v.j['nose'] - [b.face_z - 0.005, b.nose[1]]
                if abs(du) < 0.08 and abs(dv) < 0.05:
                    t = np.clip((GRID[..., 1] - b.shy - 0.02) / 0.08, 0, 1).astype(np.float32)
                    yy, xx = np.mgrid[0:CH, 0:CW].astype(np.float32)
                    mp = ((mp[0] * (1 - t) + (xx + du * PPM) * t).astype(np.float32), (mp[1] * (1 - t) + (yy - dv * PPM) * t).astype(np.float32))
        else:
            # Keep to the trunk: drop spans that belong to arms.
            cxm = -b.cx_hip
            band = v.M[row(b.hipy + 0.25):row(b.hipy)]
            cxs = float(mx(np.nonzero(band)[1].mean())) if band.any() else cxm
            wide = b.half_sh + 0.08
            mm = core_m & (np.abs(GRID[..., 0] - cxm) < wide)
            ss = v.M & ~cover & (np.abs(GRID[..., 0] - cxs) < wide)
            mp = row_field(mm, ss, 0.12, b.shy)
            # The head gets one shift of its own, found on the crown.
            if True:
                e = np.array([cxs, 0.0])
                def crown(mask, c):
                    r = row(b.H - 0.06); o = [q for q in runs(mask[r], 3) if q[1] - q[0] > 6]
                    return mx(np.mean(min(o, key=lambda q: abs((q[0] + q[1]) / 2 - col(c))))) if o else c
                du = crown(v.M, e[0]) - crown(core_m, -b.nose[0])
                t = np.clip((GRID[..., 1] - b.shy) / 0.1, 0, 1).astype(np.float32)
                mp = (mp[0] * (1 - t) + (XX + du * PPM) * t).astype(np.float32), mp[1]
        trunk_ok = valid & ~cover
        if v.yaw == 135 and 'nose' in v.j and v.conf.get('nose', 0) > 0.6:
            # Hide the cheek that shows past the hair in an oblique rear view.
            trunk_ok &= ~(np.linalg.norm((GRID - v.j['nose'] - [0.01, -0.01]) * [1, 0.7], axis=-1) < 0.06)
        if v.yaw == 90:
            over = np.zeros_like(v.M)
            for k in SIDES:
                oc = chains[k][1]
                if oc is not None and b.seen[k][2][1] > b.shy: over |= chain_dist(GRID, np.vstack([oc[0] * 0.6 + oc[1] * 0.4, oc[1:]])) < b.rad[k] + 0.02
            trunk_ok = valid & ~(over & (GRID[..., 1] > b.shy + 0.08))
        if v.yaw == 135:
            # Fill behind arms from the trunk alone, so sleeve and skin colours stay off the back.
            inner = trunk_ok & (np.abs(GRID[..., 0] - cxs) < b.half_sh * 0.9)
            Ct = inpaint(v.C, trunk_ok, v.M)
            if inner.sum() > 200:
                band = (GRID[..., 1] > b.hipy - 0.3) & (GRID[..., 1] < b.shy)
                alt = inpaint(v.C, inner, v.M)
                Ct = np.where((band & ~inner)[..., None], alt, Ct)
        elif front:
            Ct = inpaint(v.C, trunk_ok, v.M)
            c0 = b.cx_sh if v.yaw == 0 else proj2(ang, [b.cx_sh, 0, 0])[0]
            low = trunk_ok & (GRID[..., 1] < b.shy - 0.15) & (np.abs(GRID[..., 0] - c0) < b.half_sh * 0.7)
            if low.sum() > 200: Ct = np.where((cover & valid)[..., None], inpaint(v.C, low, v.M), Ct)
        else: Ct = inpaint(v.C, trunk_ok, v.M)
        Ca = bleed(v.C, valid)
        if v.yaw == 90 and b.borrowed is not None: Ca = bleed(v.armC, erode(v.armM, 1))
        okt = trunk_ok.astype(np.float32); oka = valid.astype(np.float32)
        if v.yaw == 90 and b.borrowed is not None: oka = erode(v.armM, 1).astype(np.float32)
        if mp is not None:
            Ct = remap(Ct, mp); okt = remap(okt, mp)
            d = level(b, ref, Ct, okt * core_m)
            yy, xx = np.mgrid[0:CH, 0:CW].astype(np.float32)
            sh = (xx, (yy + d[:, None]).astype(np.float32))
            Ct = remap(Ct, sh); okt = remap(okt, sh)
        else: ref = row_profile(Ct, (okt > 0.5) & core_m)
        for mir in ((False, True) if v.yaw == 90 else (False,)):
            s = Src(ang, mir)
            s.Ct, s.Ca, s.okt, s.oka, s.chains, s.yaw = Ct, Ca, okt, oka, chains, v.yaw
            s.view, s.mp = v, mp
            s.gain = gain
            s.z = ndi.minimum_filter(depth(s.ang), 3) if mir else ndi.minimum_filter(zall, 3)
            srcs.append(s)
    if b.B is None:
        # No rear view: reuse the front with the face painted over in hair colour.
        f = srcs[0]; s = Src(0.0, True); s.__dict__.update({k: f.__dict__[k] for k in ('Ca', 'okt', 'oka', 'chains')})
        s.ang = np.pi; s.c, s.s, s.mir, s.dir = -1.0, 0.0, 1.0, np.array([0, 0, -1.0])
        C = plain_back(b, f)
        C[..., 3] *= -1
        s.Ct = C[:, ::-1].copy(); s.okt = f.okt[:, ::-1].copy(); s.Ca = f.Ca[:, ::-1].copy(); s.Ca[..., 3] *= -1; s.oka = f.oka[:, ::-1].copy()
        s.chains = {k: (proj2(np.pi, b.chain(k)),) * 2 for k in SIDES}
        s.yaw, s.gain, s.z = 135, 1.0, ndi.minimum_filter(depth(np.pi), 3)
        srcs.append(s)
    return srcs


def flank_spans(b):
    """Per row and side, the outer and inner edge of the trunk or leg in metres."""
    if not hasattr(b, 'spans'):
        E = np.full((CH, 4), np.nan)
        for r in range(row(b.shy + 0.02), row(0.2)):
            c = b.cx[r]; xs = mx(np.nonzero(b.core[r])[0])
            split = my(r) < (b.hem if b.hem else b.split_y)
            for j, sg in ((0, -1.0), (2, 1.0)):
                q = (xs - c) * sg; q = q[q > 0]
                if len(q) > 4: E[r, j:j + 2] = q.max(), q.min() if split else 0.0
        i = np.arange(CH)
        for j in range(4):
            ok = ~np.isnan(E[:, j])
            E[:, j] = ndi.gaussian_filter1d(ndi.median_filter(np.interp(i, i[ok], E[ok, j]), 9), 3)
        b.spans = E
    return b.spans


def arm_band(b, y):
    """1 over the heights where hanging arms hide the flank in profile."""
    low = min(b.seen[k][2][1] for k in SIDES) - 0.2 * b.k
    return np.clip((y - (low - 0.1)) / 0.08, 0, 1) * np.clip((b.shy - 0.02 - y) / 0.08, 0, 1)


def clean_flanks(b, srcs, P, N, part, out):
    """Carries the cloth of the front and back views around each flank, where the profile shows only the arm."""
    E = flank_spans(b)
    F = srcs[0]; Bk = next((s for s in srcs if s.yaw == 135), None)
    # Softened across, so a fold or stripe in the cloth doesn't smear along the flank.
    for s in (F, Bk):
        if s is not None and not hasattr(s, 'Cw'): s.Cw = cv2.GaussianBlur(s.Ct, (0, 0), sigmaX=4, sigmaY=0.8)
    band = arm_band(b, P[:, 1]) * (part == 0)
    m = band > 0
    if not m.any(): return out
    Q, M = P[m], N[m]
    rr = np.clip(np.round(CH - FOOT - Q[:, 1] * PPM).astype(int), 0, CH - 1)
    zb, zf = b.zb[rr], b.zf[rr]
    if hasattr(b, 'legb'): zb, zf = np.where(Q[:, 1] < b.hem, b.legb[rr], zb), np.where(Q[:, 1] < b.hem, b.legf[rr], zf)
    if b.bag == 'backpack': zb = np.where(Q[:, 1] > b.hipy, np.maximum(zb, zf - b.exp_d[rr]), zb)
    depth = np.clip((Q[:, 2] - (zb + zf) / 2) / np.maximum((zf - zb) / 2, 0.05), -1, 1)
    c = b.cx[rr]; sg = np.where(Q[:, 0] < c, -1.0, 1.0)
    j = np.where(sg < 0, 0, 2)
    outer, inner = E[rr, j], E[rr, j + 1]
    q = (Q[:, 0] - c) * sg
    half = np.maximum((outer - inner) / 2, 0.03)
    # Bearing around the trunk, or around each leg.
    cut = b.hem if b.hem else b.split_y
    split = np.clip((cut - Q[:, 1]) / 0.06, 0, 1) if not b.hem else (Q[:, 1] < cut) * 1.0
    mid = split * (outer + inner) / 2; rad = split * half + (1 - split) * np.maximum(outer, 0.06)
    bear = (q - mid) / rad / np.maximum(np.hypot((q - mid) / rad, depth), 1e-3)
    face = np.maximum(np.abs(bear), np.abs(M[:, 0]) * 0.95)
    w = np.clip((face - 0.72) / 0.18, 0, 1) * band[m]
    if b.bag == 'backpack': w *= np.clip((Q[:, 2] - zb + 0.01) / 0.03, 0, 1)
    # Fold the cloth just inside the edge around the side.
    fold = np.minimum(0.04, rad * 0.35)
    reach = np.minimum(0.05, rad * 0.4) * (1 - np.abs(depth))
    edge = np.where((bear >= 0) | (split < 0.5), outer - fold - reach, inner + fold * 0.6 + reach * 0.6)
    x = c + sg * edge
    soft = np.clip((0.8 - np.abs(depth)) / 0.5, 0, 0.85)[:, None]
    px_ = to_px(x, Q[:, 1])
    col_ = samp(F.Ct, *px_) * (1 - soft) + samp(F.Cw, *px_) * soft
    if Bk is not None:
        u, yy, _ = Bk.uv(np.stack([x, Q[:, 1], Q[:, 2]], 1))
        t = np.clip(0.5 - depth * 2.0, 0, 1)[:, None]
        px_ = to_px(u, yy)
        col_ = col_ * (1 - t) + (samp(Bk.Ct, *px_) * (1 - soft) + samp(Bk.Cw, *px_) * soft) * t
    col_ = np.c_[col_[:, :3], np.zeros((len(col_), 3)), col_[:, 5]]
    out[m] = out[m] * (1 - w[:, None]) + col_ * w[:, None]
    return out


def shade(b, srcs, P, N, part):
    N0 = N
    acc = np.zeros((len(P), 7)); ws = np.zeros(len(P)); fb = np.zeros((len(P), 7)); fw = np.zeros(len(P))
    # Around the head, pick views by bearing from its centre; mesh normals there are too uneven.
    hw = (np.clip((P[:, 1] - (b.nose[1] - 0.16)) / 0.05, 0, 1) * (part == 0))[:, None]
    rad = np.stack([P[:, 0] - b.nose[0], np.zeros(len(P)), (P[:, 2] - b.hz) * 0.8], 1)
    rad /= np.maximum(np.linalg.norm(rad, axis=1, keepdims=True), 1e-6)
    # On the trunk, lean on the bearing from the spine so small bumps don't switch views.
    rr = np.clip(np.round(CH - FOOT - P[:, 1] * PPM).astype(int), 0, CH - 1)
    zc = (b.zb[rr] + b.zf[rr]) / 2; hz_ = np.maximum((b.zf[rr] - b.zb[rr]) / 2, 0.05)
    tr = np.stack([(P[:, 0] - b.cx[rr]) / b.half_sh, np.zeros(len(P)), (P[:, 2] - zc) / hz_], 1)
    tr /= np.maximum(np.linalg.norm(tr, axis=1, keepdims=True), 1e-6)
    tw = (np.clip((P[:, 1] - b.hipy + 0.2) / 0.1, 0, 1) * (part == 0) * 0.7)[:, None]
    N = N * (1 - tw) + tr * tw
    N = N * (1 - 0.8 * hw) + rad * 0.8 * hw
    N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
    # Hair framing the face keeps the front view's colour even where it turns sideways.
    fc = samp(srcs[0].Ct, *to_px(P[:, 0], P[:, 1]))[:, :3]
    r_ = row(b.nose[1]); skin = srcs[0].Ct[r_ - 3:r_ + 4, col(b.nose[0]) - 5:col(b.nose[0]) + 6, :3].reshape(-1, 3).mean(0)
    beside = (np.abs(P[:, 0] - b.nose[0]) > 0.065 * b.k) & (hw[:, 0] > 0) & (P[:, 2] > b.hz - 0.06)
    hair = (beside & (b.sex == 'f') & (b.head_k > 1.08) & (np.linalg.norm(fc - skin, axis=1) > 0.3)).astype(float)
    # The front view owns the whole face, so eyes and mouth are never blended with another view.
    own = hw[:, 0] * np.clip((rad[:, 2] - 0.35) / 0.35, 0, 1)
    # Level the profile's exposure on the head against the front view where both see the cheek.
    cheek = (hw[:, 0] > 0.9) & (rad[:, 2] > 0.3) & (rad[:, 2] < 0.8) & (rad[:, 0] < 0)
    side_ = next((s for s in srcs if s.yaw == 90), None)
    lvl = np.ones(3)
    if side_ is not None and cheek.sum() > 50:
        sc = samp(side_.Ct, *to_px(*side_.uv(P[cheek])[:2]))[:, :3]
        lvl = np.clip((np.median(fc[cheek], 0) + 0.03) / (np.median(sc, 0) + 0.03), 0.8, 1.35)
    hidden = arm_band(b, P[:, 1]) * (part == 0)
    for s in srcs:
        u, y, d = s.uv(P)
        px_, py_ = to_px(u, y)
        # Visibility in this projection (depth was rendered in the true, unmirrored frame).
        tu = -u if s.mir < 0 else u
        tx, ty = to_px(tu, y)
        zb = s.z[np.clip(np.round(ty).astype(int), 0, CH - 1), np.clip(np.round(tx).astype(int), 0, CW - 1)]
        vis = np.clip(1 - (zb - d - 0.04) / 0.05, 0, 1)
        ndl = N @ s.dir
        C = samp(s.Ct, px_, py_); ok = samp(s.okt, px_, py_)
        hm = (hw[:, 0] > 0) & (ok > 0.9)
        if hm.any() and getattr(s, 'view', None) is not None and 'hi' in s.view.src:
            qx, qy = (px_[hm], py_[hm]) if s.mp is None else (samp(s.mp[0], px_[hm], py_[hm]), samp(s.mp[1], px_[hm], py_[hm]))
            hi, inside = faces.lookup(s.view, qx, qy, samp)
            t = (hw[hm, 0] * inside)[:, None]
            C[hm, :3] = C[hm, :3] * (1 - t) + hi * t
        if s.yaw == 90: C[:, :3] = np.clip(C[:, :3] * (1 + (lvl - 1) * hw), 0, 1)
        # A steep falloff keeps one view in charge of each texel, so features don't double.
        w = np.clip(ndl + (0.2 if s.yaw == 135 else 0), 0, 1) ** 6 * s.gain
        if s.yaw == 45: w = w * (1 - hw[:, 0])
        if s.yaw in (45, 90): w = w * (1 - 0.98 * hidden)
        if s.yaw == 0: w = w + hair * 2.0 + own * 4.0
        else: w = w * (1 - 0.95 * own)
        if s.yaw == 135:
            # On the head the profile views carry the flanks; the rear view keeps the crown's back.
            head = np.clip((P[:, 1] - b.shy - 0.05) / 0.06, 0, 1)
            w = w * (1 - head) + head * np.clip(-N[:, 2], 0, 1) ** 6 * 1.2
        for pi, k in ((1, 'R'), (2, 'L')):
            m = part == pi
            if not m.any(): continue
            kk = k if s.mir > 0 else ('L' if k == 'R' else 'R')
            mc, oc = s.chains[kk]
            if oc is None:
                w[m] = 0; continue
            if s.mir < 0 and abs(s.chains[k][0][2, 1] - mc[2, 1]) > 0.15:
                w[m] = 0; continue   # a mirrored arm only fits a symmetric pose
            q = np.stack([u[m], y[m]], 1)
            q = arm_map(q, mc, oc)
            qx, qy = to_px(q[:, 0], q[:, 1])
            C[m] = samp(s.Ca, qx, qy); ok[m] = samp(s.oka, qx, qy)
            if s.yaw == 45: w[m] *= 0.4
            if s.yaw == 135: w[m] *= 0.5
        # Detail tilt in this view's frame, turned into body space.
        du = C[:, 3]
        right = np.array([s.c * s.mir, 0, s.s])
        tilt = du[:, None] * right; tilt[:, 1] = C[:, 4]
        C = np.concatenate([C[:, :3], tilt, C[:, 5:6]], 1)
        acc += C * (w * vis * ok)[:, None]; ws += w * vis * ok
        f = (np.clip(ndl + 0.6, 0, 2) ** 2) * s.gain * (0.2 + vis) + 1e-4
        if s.yaw in (45,): f = f * 0.2
        if s.yaw in (45, 90): f = f * (1 - 0.95 * hidden)
        if s.yaw == 0: f = np.where(part > 0, f * 4 + 0.5, f)
        for pi, k in ((1, 'R'), (2, 'L')):
            kk = k if s.mir > 0 else ('L' if k == 'R' else 'R')
            if s.chains[kk][1] is None: f = np.where(part == pi, 0, f)
        fb += C * f[:, None]; fw += f
    col_ = acc / np.maximum(ws, 1e-6)[:, None]; fall = fb / np.maximum(fw, 1e-6)[:, None]
    a = np.clip(ws / 0.01, 0, 1)[:, None]
    out = col_ * a + fall * (1 - a)
    out[:, 3:6] *= a
    out = clean_flanks(b, srcs, P, N0, part, out)
    out[part == 3] = [0.05, 0.05, 0.06, 0, 0, 0, 0]
    return out


DIRS = np.array([[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]], float)
AX = [(0, 1), (0, 1), (2, 1), (2, 1), (0, 2), (0, 2)]


def charts(V, T, part, head=9.0):
    """Split faces into overlap-free charts, each flattened along one axis."""
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    # Face adjacency.
    e = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1)
    fi = np.tile(np.arange(len(T)), 3)
    key = e[:, 0] * len(V) + e[:, 1]; o = np.argsort(key, kind='stable')
    same = key[o][1:] == key[o][:-1]
    a, c = fi[o][:-1][same], fi[o][1:][same]
    A = coo_matrix((np.ones(2 * len(a)), (np.r_[a, c], np.r_[c, a])), shape=(len(T),) * 2).tocsr()
    score = fn @ DIRS.T * np.array([1.25, 1.25, 1, 1, 0.8, 0.8])
    lab = score.argmax(1)
    for _ in range(6):
        oh = np.eye(6)[lab]
        lab = (score + 0.35 * (A @ oh)).argmax(1)
    # The face is one chart, so no seam crosses it.
    lab[(V[T[:, 0], 1] > head) & (part[T].max(1) == 0) & (fn[:, 2] > 0.3)] = 0
    grp = lab + 6 * part[T].max(1) + 24 * (V[T[:, 0], 1] > head)
    keep = grp[a] == grp[c]
    G = coo_matrix((np.ones(keep.sum()), (a[keep], c[keep])), shape=(len(T),) * 2)
    n, comp = connected_components(G, directed=False)
    # Fold tiny islands into a neighbour.
    size = np.bincount(comp)
    nb = [[] for _ in range(len(T))]
    for i, j in zip(a.tolist(), c.tolist()): nb[i].append(j); nb[j].append(i)
    for i in np.nonzero(size[comp] < 6)[0]:
        for j in nb[i]:
            if size[comp[j]] >= 6 and fn[i] @ DIRS[lab[j]] > 0.15: lab[i] = lab[j]; comp[i] = comp[j]; break
    # Peel overlapping layers inside each component.
    cen = V[T].mean(1)
    out = -np.ones(len(T), int); nc = 0
    order = np.argsort(comp, kind='stable'); bounds = np.r_[0, np.cumsum(np.bincount(comp, minlength=n))]
    for ci in range(n):
        fs = order[bounds[ci]:bounds[ci + 1]]
        if not len(fs): continue
        d = lab[fs[0]]; ax = AX[d]
        cell = np.floor(cen[fs][:, ax] / 0.03).astype(int)
        dep = cen[fs] @ DIRS[d]
        top = {}
        for (i, j), z in zip(map(tuple, cell), dep): top[i, j] = max(top.get((i, j), -9), z)
        layer = np.array([min(3, int((top[tuple(q)] - z) / 0.08)) for q, z in zip(cell, dep)])
        for L in np.unique(layer):
            out[fs[layer == L]] = nc; nc += 1
    return out, lab


def unwrap(V, T, part, tpm=150, pad=3, head=9.0):
    comp, lab = charts(V, T, part, head)
    order = np.argsort(comp, kind='stable'); bounds = np.r_[0, np.cumsum(np.bincount(comp))]
    items = []
    for ci in range(len(bounds) - 1):
        fs = order[bounds[ci]:bounds[ci + 1]]
        ax = AX[lab[fs[0]]]
        d = lab[fs[0]]; hd = V[T[fs[0], 0], 1] > head and part[T[fs[0], 0]] == 0
        # Spend texels where cameras look: the face most, the back, flanks and undersides least.
        k = (faces.FACE if d == 0 else faces.SIDE if d in (2, 3) else tpm * 1.2) if hd else tpm * (1.0, 0.85, 0.8, 0.8, 0.6, 0.4)[d]
        q = V[T[fs]][..., ax] * k
        lo = q.reshape(-1, 2).min(0); q = q - lo
        wh = np.ceil(q.reshape(-1, 2).max(0)).astype(int) + 1 + 2 * pad
        items.append((fs, q, wh))
    return items


def pack(sizes, W):
    """Skyline packing; returns positions and height."""
    order = sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0]))
    pos = [None] * len(sizes); sky = np.zeros(W, int)
    for i in order:
        w, h = int(sizes[i][0]), int(sizes[i][1])
        # Height under the rectangle at every x.
        top = np.lib.stride_tricks.sliding_window_view(sky, w).max(1)
        x = int(top.argmin()); y = int(top[x])
        pos[i] = (x, y); sky[x:x + w] = y + h
    return pos, int(sky.max())


def bake(b, V, T, N, part, tpm=150, pad=2, light=None, srcs=None):
    """Charts of one body. Each is (size, vertex ids, local uv, local triangles, texels, values)."""
    srcs = srcs or build_sources(b, V, T, part)
    items = unwrap(V, T, part, tpm, pad, b.shy + 0.06)
    area = sum(w * h for _, _, (w, h) in items)
    W = int(max(max(i[2][0] for i in items), np.sqrt(area) * 1.1))
    pos, H = pack([i[2] for i in items], W)
    nv, uv, T2, charts_ = [], [], np.zeros_like(T), []
    for (fs, q, wh), (ox, oy) in zip(items, pos):
        ids, inv = np.unique(T[fs], return_inverse=True)
        loc = np.zeros((len(ids), 2)); loc[inv.ravel()] = q.reshape(-1, 2) + pad
        T2[fs] = inv.reshape(-1, 3) + len(nv)
        charts_.append([tuple(int(c) for c in wh), ids, loc, inv.reshape(-1, 3)])
        nv += ids.tolist(); uv.append(loc + [ox, oy])
    nv = np.array(nv); uv = np.concatenate(uv)
    tid, bc, _ = raster(np.c_[uv, np.zeros(len(uv))], T2, W, H)
    m = tid >= 0
    P = interp(V[nv], T2, tid, bc)[m]; Nn = interp(N[nv], T2, tid, bc)[m]
    Nn /= np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-9)
    pt = part[T].max(1)[tid[m]]
    val = shade(b, srcs, P, Nn, pt)
    if light: val[:, :3] = light(b, val, P, Nn, pt)
    img = np.zeros((H, W, 7), np.float32); img[m] = val
    for c, (ox, oy) in zip(charts_, pos):
        w, h = c[0]; mm = m[oy:oy + h, ox:ox + w]
        if mm.any(): c.append(fill(img[oy:oy + h, ox:ox + w], mm))
        else:
            i = c[1][:1]; e = shade(b, srcs, V[i], N[i], part[i])
            if light: e[:, :3] = light(b, e, V[i], N[i], part[i])
            e = e[0]
            c.append(np.tile(e.astype(np.float32), (h, w, 1)))
    return charts_


def assemble(charts_, pos):
    nv, uv, T, o = [], [], [], 0
    for (wh, ids, loc, tri, _), (x, y) in zip(charts_, pos):
        nv.append(ids); uv.append(loc + [x, y]); T.append(tri + o); o += len(ids)
    return np.concatenate(nv), np.concatenate(uv), np.concatenate(T)
