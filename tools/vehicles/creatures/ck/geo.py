"""Parametric meshes with their own 0..1 UVs."""
import math
import numpy as np
from .mesh import Mesh, merge, vertex_normals
from .sculpt import norm, v3, basis, spline


def grid(G, closed=False, uv=None, flip=False):
    """Surface from a (rows, cols, 3) array. closed wraps columns (a seam column is duplicated)."""
    G = np.asarray(G, float)
    R, C = G.shape[:2]
    if closed:
        G = np.concatenate([G, G[:, :1]], 1)
        C += 1
    if uv is None:
        u, v = np.meshgrid(np.linspace(0, 1, C), np.linspace(0, 1, R))
        uv = np.stack([u, v], -1)
    i, j = np.meshgrid(np.arange(R - 1), np.arange(C - 1), indexing='ij')
    a = (i * C + j).ravel()
    f = np.concatenate([np.stack([a, a + 1, a + C], 1), np.stack([a + 1, a + C + 1, a + C], 1)])
    if flip:
        f = f[:, ::-1].copy()
    V = G.reshape(-1, 3)
    m = Mesh(V, f, None, np.asarray(uv, float).reshape(-1, 2))
    m.n = vertex_normals(V, f)
    if closed:
        N = m.n.reshape(R, C, 3)
        s = norm(N[:, 0] + N[:, -1])
        N[:, 0] = N[:, -1] = s
    return m


def orient_out(m, center):
    """Flip winding if normals mostly face `center`."""
    d = (m.normals() * (m.v - v3(center))).sum()
    if d < 0:
        m.f = m.f[:, ::-1].copy()
        m.n = -m.n
    return m


def frames(P, up=(0, 1, 0), closed=False):
    P = np.asarray(P, float)
    T = norm(np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else norm(np.gradient(P, axis=0))
    U = np.broadcast_to(norm(np.asarray(up, float)), P.shape).copy()
    S = np.zeros_like(P)
    prev = None
    for i, t in enumerate(T):
        s = np.cross(U[i], t)
        if np.linalg.norm(s) < 1e-3:
            s = prev if prev is not None else basis(t)[:, 0]
        s = norm(s - t * (s @ t))
        S[i] = prev = s
    return T, S, norm(np.cross(T, S))


def tube(P, r, sides=8, flat=1.0, up=(0, 1, 0), closed=False, profile=None, caps=(False, False), e=2.0):
    """Sweep a circle (or a (k,2) profile in unit coords) along polyline P."""
    P = np.asarray(P, float)
    n = len(P)
    r = np.broadcast_to(np.asarray(r, float), (n,)) if np.ndim(r) <= 1 and np.size(r) in (1, n) else np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(r)), r)
    fl = np.broadcast_to(np.asarray(flat, float), (n,))
    T, S, U = frames(P, up, closed)
    if profile is None:
        th = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        c, s = np.cos(th), np.sin(th)
        profile = np.stack([np.sign(c) * np.abs(c) ** (2 / e), np.sign(s) * np.abs(s) ** (2 / e)], 1)
    profile = np.asarray(profile, float)
    G = P[:, None] + (profile[None, :, :1] * S[:, None] + profile[None, :, 1:] * fl[:, None, None] * U[:, None]) * r[:, None, None]
    arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    if closed:
        G = np.concatenate([G, G[:1]])
        arc = np.r_[arc, arc[-1] + np.linalg.norm(P[0] - P[-1])]
    for end, on in ((0, caps[0]), (-1, caps[1])):
        if on and not closed:
            tip = P[end] + T[end] * r[end] * (0.6 if end else -0.6)
            row = np.repeat(tip[None, None], len(profile), 1)
            G = np.concatenate([G, row]) if end else np.concatenate([row, G])
            arc = np.r_[arc, arc[-1] + r[end]] if end else np.r_[-r[0], arc]
    arc = (arc - arc[0]) / max(arc[-1] - arc[0], 1e-9)
    u = np.linspace(0, 1, len(profile) + 1)
    uv = np.stack(np.meshgrid(u, arc), -1)
    m = grid(G, True, uv)
    # outward test on first ring
    k = len(profile) + 1
    i = k * (len(G) // 2)
    c = P[min(len(P) - 1, len(G) // 2)]
    if (m.n[i] @ (m.v[i] - c)) < 0:
        m.f = m.f[:, ::-1].copy(); m.n = -m.n
    return m


def lathe(profile, sides=16, planar_uv=False):
    """Revolve (radius, y) pairs around +Y."""
    pr = np.asarray(profile, float)
    th = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    G = np.stack([pr[:, :1] * np.cos(th), np.repeat(pr[:, 1:], sides, 1), pr[:, :1] * np.sin(th)], -1)
    m = grid(G, True)
    if planar_uv:
        m.uv = m.v[:, [0, 2]] / (2 * np.abs(pr[:, 0]).max()) + 0.5
    return m


def sphere(r=1.0, seg=16, rings=10, t0=0.0, t1=math.pi, bulge=0.0, bulge_r=0.6, scale=(1, 1, 1)):
    """Sphere cap around +Z (t=0 at the +Z pole) with azimuthal UVs. bulge adds a cornea."""
    t = np.linspace(t0, t1, rings + 1)
    t = t0 + (t1 - t0) * (np.linspace(0, 1, rings + 1) ** (1.25 if t0 == 0 else 1))
    th = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    T, A = np.meshgrid(t, th, indexing='ij')
    D = np.stack([np.sin(T) * np.cos(A), np.sin(T) * np.sin(A), np.cos(T)], -1)
    rr = r * (1 + bulge * np.clip(1 - (T / bulge_r) ** 2, 0, 1) ** 2)
    G = D * rr[..., None] * np.asarray(scale)
    uvp = 0.5 + 0.5 * (T / t1)[..., None] * np.stack([np.cos(A), np.sin(A)], -1)
    m = grid(G, True, np.concatenate([uvp, uvp[:, :1]], 1), flip=True)
    orient_out(m, (0, 0, 0))
    N = m.n.reshape(len(t), seg + 1, 3)
    if t0 == 0:
        N[0] = (0, 0, 1)
    return m


def place(m, origin, R):
    """Transform with column basis R; a mirroring basis flips winding."""
    return m.transform(R, origin)


def slab(G, thickness, N=None, rim=True):
    """Give a (rows, cols, 3) sheet thickness. Front and back share UVs (stacked by the packer via
    a folded layout: front in v 0..0.5, back mirrored in 0.5..1)."""
    G = np.asarray(G, float)
    R, C = G.shape[:2]
    front = grid(G)
    N = front.n.reshape(R, C, 3) if N is None else N
    th = np.broadcast_to(np.asarray(thickness, float), (R, C))[..., None]
    front.uv = front.uv * [1, 0.48]
    back = grid(G - N * th, flip=True)
    back.uv = back.uv * [1, 0.48] + [0, 0.52]
    parts = [front, back]
    if rim:
        loop = [(0, j) for j in range(C)] + [(i, C - 1) for i in range(1, R)] + [(R - 1, j) for j in range(C - 2, -1, -1)] + [(i, 0) for i in range(R - 2, -1, -1)]
        A = np.array([G[i, j] for i, j in loop])
        Bk = np.array([(G - N * th)[i, j] for i, j in loop])
        L = np.zeros((2, len(loop), 3)); L[0] = A; L[1] = Bk
        rm = grid(L)
        cen = G.reshape(-1, 3).mean(0)
        # check outward per segment on average
        orient_out(rm, cen)
        rm.uv = np.array([[j / (C - 1), i / (R - 1) * 0.48] for i, j in loop] * 2)
        parts.append(rm)
    return merge(parts)


def two_sided(m):
    b = m.copy()
    b.f = b.f[:, ::-1].copy()
    return merge([m, b])


def blade(P, width, seg=6, across=2, up=(0, 1, 0), camber=0.1):
    """Tapered ribbon (feather, leaf, fur card). width: number or per-row."""
    P = np.asarray(P, float)
    P = spline(P, n=seg + 1) if len(P) >= 3 else np.linspace(P[0], P[1], seg + 1)
    w = np.broadcast_to(width, (seg + 1,)) if np.ndim(width) == 0 or len(width) == seg + 1 else np.interp(np.linspace(0, 1, seg + 1), np.linspace(0, 1, len(width)), width)
    _, S, U = frames(P, up)
    x = np.linspace(-1, 1, across + 1)
    G = P[:, None] + S[:, None] * (x[None, :, None] * w[:, None, None]) - U[:, None] * (camber * x[None, :, None] ** 2 * w[:, None, None])
    m = grid(G)
    if (m.n @ U.mean(0)).sum() < 0:
        m.f = m.f[:, ::-1].copy(); m.n = -m.n
    return m


def rrect(w, h, r, n=4):
    """Rounded rectangle profile centred on the origin, half extents w,h."""
    pts = []
    for cx, cy, a0 in ((w - r, h - r, 0), (-w + r, h - r, 90), (-w + r, -h + r, 180), (w - r, -h + r, 270)):
        for a in np.radians(np.linspace(a0, a0 + 90, n)):
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return np.array(pts)
