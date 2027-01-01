"""How much of the facades and skyline each tree hides from the chase camera."""
import math
import numpy as np

NX, NY = 48, 20
VFOV, PITCH = math.radians(57), math.radians(-6)


def rays(f):
    """Unit directions over the upper part of a chase frame looking along f (x, z)."""
    ty = math.tan(VFOV / 2); tx = ty * 16 / 9
    u, v = np.meshgrid(np.linspace(-1, 1, NX) * tx, np.linspace(-0.25, 1, NY) * ty)
    fw = np.array([f[0] * math.cos(PITCH), math.sin(PITCH), f[1] * math.cos(PITCH)])
    rt = np.array([-f[1], 0, f[0]])
    up = np.cross(rt, fw)
    D = fw + u.reshape(-1, 1) * rt + v.reshape(-1, 1) * up
    return D / np.linalg.norm(D, axis=1, keepdims=True)


def wall(W, eye, D, far=260):
    """Distance along each ray to the first building, inf when none."""
    out = np.full(len(D), np.inf)
    for d in np.arange(4, far, 2.0):
        P = eye + D * d
        i, j = (P[:, 0] - W.x0).astype(int), (P[:, 2] - W.z0).astype(int)
        ok = (i >= 0) & (j >= 0) & (i < W.W) & (j < W.H)
        i, j = np.clip(i, 0, W.W - 1), np.clip(j, 0, W.H - 1)
        r = W.roof[j, i].astype(float)
        hit = ok & (r > 4) & (P[:, 1] < W.h[j, i] + r) & np.isinf(out)
        out[hit] = d
    return out


def crowns(eye, D, C):
    """C rows x, y, z, h, r, clear. Returns (rays, crowns) distance of entry or inf."""
    rel = C[:, [0, 2]] - eye[[0, 2]]
    L = np.hypot(D[:, 0], D[:, 2]) + 1e-9
    ux, uz = D[:, 0:1] / L[:, None], D[:, 2:3] / L[:, None]
    a = ux * rel[:, 0] + uz * rel[:, 1]
    lat = np.abs(ux * rel[:, 1] - uz * rel[:, 0])
    t = a / L[:, None]
    y = eye[1] + D[:, 1:2] * t - C[:, 1]
    H, R, K = C[:, 3], np.maximum(C[:, 4], 0.1), C[:, 5]
    mid, hh = (H + K) / 2, np.maximum((H - K) / 2, 0.3)
    hit = (a > 0) & ((lat / R) ** 2 + ((y - mid) / hh) ** 2 < 1)
    return np.where(hit, t, np.inf)


def views(W, step=20, skip=lambda s: False):
    R = W.route
    out = []
    for s in np.arange(0, R.L, step):
        if skip(s):
            continue
        p, f, _, _, y = R.frame(s)
        q = R.frame(s + 25)[0]
        g = q - p
        if np.hypot(*g) > 5:
            f = g / np.hypot(*g)
        eye = np.array([p[0] - f[0] * 6, y + 3.0, p[1] - f[1] * 6])
        D = rays(f)
        out.append((float(s), eye, f, D, wall(W, eye, D)))
    return out


def measure(V, C, sky=0.5):
    """Per-tree share of frame hidden in front of facades (and sky, weighted), and per-view totals."""
    per = np.zeros(len(C)); tot = []
    for s, eye, f, D, B in V:
        rel = C[:, [0, 2]] - eye[[0, 2]]
        idx = np.nonzero((rel @ f > 0) & (np.hypot(rel[:, 0], rel[:, 1]) < 160))[0]
        if not len(idx):
            tot.append((s, 0.0, 0.0)); continue
        T = crowns(eye, D, C[idx])
        hit = T < B[:, None]
        wgt = np.where(np.isinf(B), sky, 1.0)
        n = hit.sum(1)
        per[idx] += (hit * (wgt / np.maximum(n, 1))[:, None]).sum(0) / len(D)
        any_ = n > 0
        tot.append((s, float((any_ & ~np.isinf(B)).mean()), float((any_ & np.isinf(B)).mean())))
    return per, tot
