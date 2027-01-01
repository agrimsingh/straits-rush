"""sprays.py OUT [json]: bake the near-leaf atlas from modelled leaf sprays.

Each cell holds one spray about 2 m across: a woody shoot that forks into side shoots and twigs
carrying individual leaves. Foliage is full toward the root and frays into separate shoots at the
tip. Leaves are drawn back to front and shaded by the foliage above and around them.
The layout matches hero-grown: one row per family (dense, drooping, open, fine) and four cells whose
shoot points -10, 22, 52 or 82 degrees (0 right, 90 up).
"""
import json, math, os, sys
import numpy as np, cv2
from PIL import Image
from scipy import ndimage as ndi

CELL, COLS, SS = 512, 4, 2
ANG = [-10, 22, 52, 82]
LW = np.array([0.2126, 0.7152, 0.0722], np.float32)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - 0.055)

OPT = dict(seed=21, fill=1.1, leaf=1.0, shade=1.15, spread=1.0, gain=1.0, twig=0.7, jitter=1.0, tuft=1.0, mid=0.4, cover=0.34, fray=1.0, even=0.25, hue=1.0)
# Mean linear albedo of each hero-grown row.
TARGET = [(0.069, 0.088, 0.041), (0.078, 0.097, 0.042), (0.074, 0.093, 0.042), (0.076, 0.095, 0.043)]
# shoots off the main axis, tuft radius, twigs per tuft, leaves per twig, leaf length, leaf width share,
# droop, flatness of tufts, how far shoots fan out, share of leaves on the outer fringe.
FAM = [
    dict(shoots=8, r=0.24, m=8, n=20, L=0.075, w=0.48, droop=0.05, flat=0.9, fan=1.0, fray=0.8),
    dict(shoots=8, r=0.25, m=8, n=22, L=0.065, w=0.5, droop=0.3, flat=0.9, fan=1.0, fray=1.0),
    dict(shoots=7, r=0.22, m=7, n=18, L=0.075, w=0.5, droop=0.1, flat=0.85, fan=1.05, fray=1.2),
    dict(shoots=8, r=0.25, m=11, n=26, L=0.052, w=0.48, droop=0.15, flat=0.75, fan=1.1, fray=1.1),
]
UP = np.array([0, 1.0, 0])


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


def curve(a, b, bend, n=8):
    t = np.linspace(0, 1, n)[:, None]
    c = (a + b) / 2 + bend
    return (1 - t) ** 2 * a + 2 * (1 - t) * t * c + t ** 2 * b


def grow(F, ang, R):
    """Return twigs [(points, radius)] and leaves (pos, dir, normal, length, tone, exposure)."""
    d = np.array([math.cos(ang), math.sin(ang), 0])
    side = np.array([-d[1], d[0], 0])
    z = np.array([0, 0, 1.0])
    dr = F['droop']
    sag = -UP * dr * 0.5
    root = -d * 0.55 + side * R.uniform(-0.1, 0.1)
    tip = d * 0.55 + side * R.uniform(-0.2, 0.2)
    main = curve(root, tip + sag, UP * (0.08 + dr * 0.35) + side * R.uniform(-0.12, 0.12), 14)
    twigs = [(main[3:], 0.008)]
    # (centre, direction, size, fringe share)
    tufts = [(main[-1], unit(main[-1] - main[-3]), 0.9, 1.0), (main[9], d, 1.1, 0.3), (main[5], d, 1.15, 0.0), (main[2], d, 1.0, 0.0)]
    ns = F['shoots']
    ph = R.uniform(0, 6.28)
    for i in range(ns):
        t = 0.08 + 0.75 * i / ns + R.uniform(-0.04, 0.04)
        a = main[int(max(t, 0) * 13)]
        az = ph + i * 2.4 + R.uniform(-0.4, 0.4)
        rad = side * math.cos(az) * 1.2 + z * math.sin(az) * 0.8
        ln = (0.7 - 0.35 * t) * R.uniform(0.7, 1.25) * OPT['spread']
        e = unit(d * R.uniform(0.3, 1.0) + rad * F['fan'] + UP * 0.2)
        b = a + e * ln + sag * 0.6
        q = curve(a, b, UP * (0.05 + dr * 0.3) + R.normal(0, 0.04, 3), 9)
        twigs.append((q[2:], 0.006))
        tufts.append((q[-1], unit(q[-1] - q[-3]), R.uniform(0.75, 1.1), 1.0))
        tufts.append((q[4], e, R.uniform(0.8, 1.1), 0.0))
        for _ in range(2):
            j = R.integers(3, 7)
            e2 = unit(e + R.normal(0, 0.7, 3) + UP * 0.2)
            b2 = q[j] + e2 * R.uniform(0.2, 0.4) * OPT['spread'] + sag * 0.3
            q2 = curve(q[j], b2, UP * 0.04, 5)
            twigs.append((q2, 0.004))
            tufts.append((q2[-1], e2, R.uniform(0.6, 0.95), 0.7))
    P, D, N, L, T, O = [], [], [], [], [], []
    for c, e, s, fr in tufts:
        r = F['r'] * s * OPT['tuft']
        fr = fr * F['fray'] * OPT['fray']
        m = F['m']; k = max(4, int(F['n'] * OPT['fill'] * s))
        # Twigs radiate from the tuft's heart; on the fringe a few reach far past the rest.
        sub = unit(R.normal(0, 1, (m, 3)) * np.array([1, 0.75, 1]) + e * (0.6 + 0.6 * fr) + UP * (0.35 - dr * 1.6))
        sl = R.uniform(0.7, 1.25, m) * (1 + fr * R.uniform(0, 0.8, m))
        which = np.repeat(np.arange(m), k); n = len(which)
        ax = sub[which]
        u = 0.1 + 1.0 * np.sqrt(R.uniform(0, 1, n))
        along = (u * sl[which])[:, None]
        across = unit(np.cross(ax, UP + R.normal(0, 0.5, (n, 3))))
        sgn = np.where(np.arange(n) % 2, 1.0, -1.0)[:, None]
        loc = (ax * along + R.normal(0, 0.16, (n, 3)) * (1.2 - 0.7 * u)[:, None]) * r
        loc[:, 1] *= F['flat']
        loc[:, 1] -= dr * r * along[:, 0] ** 2 * 1.0
        p = c - e * r * 0.35 + loc
        ld = unit(ax * 0.8 + across * sgn + R.normal(0, 0.35, (n, 3)) - UP * (0.15 + dr))
        ln_ = unit(UP * 0.8 + unit(loc) * 0.8 + R.normal(0, 0.45, (n, 3)))
        ln_ = unit(ln_ - ld * (ln_ * ld).sum(1, keepdims=True))
        tone = R.normal(0, 1, 2) * 0.8 + R.normal(0, 1, (m, 2))[which] * 0.7 + R.normal(0, 1, (n, 2)) * 0.5
        own = np.clip(0.5 + 0.5 * loc[:, 1] / (r * F['flat']) + 0.4 * (u - 0.7) + 0.25 * loc[:, 2] / r + 0.15 * fr, 0, 1)
        P.append(p); D.append(ld); N.append(ln_); L.append(F['L'] * OPT['leaf'] * R.uniform(0.75, 1.25, n) * (1.2 - 0.4 * u)); T.append(tone); O.append(own)
    P, D, N, L, T, O = map(np.concatenate, (P, D, N, L, T, O))
    lo, hi = np.percentile(P, 0.7, 0), np.percentile(P, 99.3, 0)
    ctr = (lo + hi) / 2
    k = min(0.9 / max(hi[0] - lo[0], hi[1] - lo[1]) * 2, 1.6)
    P = (P - ctr) * k
    twigs = [((q - ctr) * k, r * k) for q, r in twigs]
    return twigs, P, D, N, L * min(k, 1.25), T, O


def occlusion(P):
    G = 40
    g = np.zeros((G, G, G), np.float32)
    idx = np.clip(((P + 1.3) / 2.6 * G).astype(int), 0, G - 1)
    np.add.at(g, tuple(idx.T), 1.0)
    g = ndi.gaussian_filter(g, 1.3)
    g /= np.percentile(g[g > 1e-3], 90)
    dirs = unit(np.array([[0, 1, 0], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7], [0.9, 0.2, 0.3], [-0.9, 0.2, 0.3], [0, 0.2, 1], [0, -0.5, 0.8]], float))
    wts = np.array([2, 1.3, 1.3, 1.5, 1, 0.8, 0.8, 1.0, 0.4])
    f = (P + 1.3) / 2.6 * G - 0.5
    acc = np.zeros(len(P))
    for dd, w in zip(dirs, wts):
        o = sum(ndi.map_coordinates(g, (f + dd * s).T, order=1, mode='constant') for s in (1.5, 3, 5, 8))
        acc += w * np.exp(-o * 0.7)
    acc /= wts.sum()
    a, b = np.percentile(acc, [5, 97])
    return np.clip((acc - a) / (b - a + 1e-6), 0, 1)


LEAF = np.array([(0, 0), (0.25, 0.8), (0.5, 1), (0.75, 0.65), (1, 0), (0.75, -0.65), (0.5, -1), (0.25, -0.8)])


def render(F, ang, target, R):
    twigs, P, D, N, L, T, O = grow(F, ang, R)
    occ = np.clip(0.55 * occlusion(P) + 0.6 * O - 0.07, 0, 1)
    S = CELL * SS
    px = lambda p: np.stack([(p[..., 0] * 0.5 + 0.5) * S, (0.5 - p[..., 1] * 0.5) * S], -1)
    col = np.zeros((S, S, 3), np.float32); A = np.zeros((S, S), np.float32)
    light = unit(np.array([0.3, 1.0, 0.5]))
    lam = np.clip(N @ light, -0.3, 1)
    sh = OPT['shade']
    val = np.exp(sh * (occ - 0.5) * 2.0) * np.exp(sh * 0.6 * (lam - 0.5))
    val = np.maximum(val, 0.15) * np.exp(0.2 * T[:, 0] * OPT['jitter'])
    hue = (T[:, 1] * 0.08 + (occ - 0.5) * 0.12) * OPT['hue']
    base = np.array(target, np.float32)
    C = base * val[:, None] * np.stack([1 + hue, np.ones_like(hue), 1 - hue * 1.3], 1)
    W = unit(np.cross(D, N))
    items = []
    for q, r in twigs:
        for i in range(len(q) - 1):
            items.append((q[i, 2] - 0.05, 0, (q[i], q[i + 1], r * (1 - 0.6 * i / len(q)) * OPT['twig'])))
    items += [(P[i, 2], 1, i) for i in range(len(P))]
    items.sort(key=lambda t: t[0])
    bark = (0.035, 0.03, 0.024)
    pts = P[:, None] + (LEAF[None, :, :1] * D[:, None] + LEAF[None, :, 1:] * W[:, None] * F['w'] * 0.5) * L[:, None, None]
    Q = np.round(px(pts) * 4).astype(np.int32)
    C1 = [tuple(c) for c in C.tolist()]; C2 = [tuple(c) for c in (C * 0.82).tolist()]
    for _, kind, it in items:
        if kind == 0:
            a, b, r = it
            pa, pb = tuple(px(a).astype(int).tolist()), tuple(px(b).astype(int).tolist())
            th = max(1, int(r * S))
            cv2.line(col, pa, pb, bark, th); cv2.line(A, pa, pb, 1.0, th)
            continue
        q = Q[it]
        cv2.fillConvexPoly(col, q, C1[it], cv2.LINE_8, 2)
        # One half of each leaf turns a little away from the light.
        cv2.fillConvexPoly(col, q[:5], C2[it], cv2.LINE_8, 2)
        cv2.fillConvexPoly(A, q, 1.0, cv2.LINE_8, 2)
    down = lambda x: cv2.resize(x, (CELL, CELL), interpolation=cv2.INTER_AREA)
    a = down(A)
    c = down(col) / np.maximum(a, 1e-3)[..., None]
    gy, gx = (np.mgrid[0:CELL, 0:CELL] / CELL - 0.5) * 2
    a = a * np.clip((0.98 - np.maximum(abs(gx), abs(gy))) * 40, 0, 1)
    m = a > 0.5
    idx = ndi.distance_transform_edt(a < 0.3, return_distances=False, return_indices=True)
    c = c[idx[0], idx[1]].astype(np.float32)
    # Strengthen the contrast between tufts, which is what reads from the road, and ease the broad falloff.
    l = c @ LW; w = m.astype(np.float32)
    nb = lambda sg: cv2.GaussianBlur(l * w, (0, 0), sg) / (cv2.GaussianBlur(w, (0, 0), sg) + 1e-3)
    low = nb(50)
    c = c * (np.clip((nb(6) + 3e-3) / (low + 3e-3), 0.4, 2.5) ** OPT['mid'] * np.clip((l[m].mean() / (low + 3e-3)) ** OPT['even'], 0.6, 1.6))[..., None]
    c = c * (base / c[m].mean(0)) * OPT['gain']
    c = np.clip(srgb(np.clip(c, 0, 1)), 0, 1).astype(np.float32)
    l = c @ LW
    rel = np.clip(l / l[m].mean() - 1, -0.8, 1.2)
    h = cv2.GaussianBlur(rel, (0, 0), 2.5)
    sx, sy = cv2.Sobel(h, cv2.CV_32F, 1, 0), cv2.Sobel(h, cv2.CV_32F, 0, 1)
    k = 0.17 / (sx.std() + 1e-6)
    s = np.dstack([0.5 - sx * k, 0.5 + sy * k, np.clip(0.78 + rel * 0.35, 0.3, 1), np.clip(0.62 + rel * 0.4, 0.15, 1)])
    return c, a, s


def main(out):
    R = np.random.default_rng(OPT['seed'])
    n = CELL * COLS
    ALB = np.zeros((n, n, 4), np.float32); SRF = np.zeros((n, n, 4), np.float32)
    cover = []
    for r, F in enumerate(FAM):
        F = dict(F, **OPT.get('fam', {}).get(str(r), {}))
        for i in range(COLS):
            for _ in range(6):
                c, a, s = render(F, math.radians(ANG[i] + R.uniform(-8, 8)), TARGET[r], R)
                if (a > 0.5).mean() > OPT['cover']: break
            y, x = r * CELL, i * CELL
            ALB[y:y + CELL, x:x + CELL] = np.dstack([c, a])
            SRF[y:y + CELL, x:x + CELL] = s
            cover.append(round(float((a > 0.5).mean()), 3))
    os.makedirs(out, exist_ok=True)
    u8 = lambda v: (np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(u8(ALB)).save(f'{out}/albedo.webp', quality=92, exact=True, method=4)
    Image.fromarray(cv2.resize(u8(SRF), (n // 2, n // 2), interpolation=cv2.INTER_AREA)).save(f'{out}/surface.webp', quality=90, exact=True, method=4)
    print(out, cover, round(sum(cover) / len(cover), 3))


if __name__ == '__main__':
    if len(sys.argv) > 2: OPT.update(json.loads(sys.argv[2]))
    main(sys.argv[1])
