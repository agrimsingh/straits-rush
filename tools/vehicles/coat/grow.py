"""Geometry grown over an existing body: fur clumps, feathers, scale plates and shells."""
import numpy as np
from asset import Mesh, Surface, norm, ss, srgb, thin, mix

# kinds understood by src/vehicles/coat/material.ts
NONE, BASE_FUR, BASE_FEATHER, BASE_KERATIN, BASE_SKIN, FUR, FEATHER, SCALE, SHELL = range(9)


def enc(kind):
    return kind / 15


def mark(m, kind, amount, flow=None, rough=0.5, spec=0.5, extra=0.0):
    """Tag base vertices for the coat response. amount 0 leaves the original shading."""
    n = len(m)
    amount = np.broadcast_to(np.asarray(amount, float), (n,))
    i = amount > m.c1[:, 3]
    free = i | (m.c0[:, 0] == 0)
    m.c0[free, 0] = enc(kind)
    m.c0[free, 3] = 0.5
    if flow is not None:
        m.c1[free, :3] = norm(flow)[free] * 0.5 + 0.5
    m.c1[i, 3] = amount[i]
    for k, v in enumerate((rough, spec, extra)):
        m.c3[free, k] = np.broadcast_to(np.asarray(v, float), (n,))[free]


def flow_field(a, m, head_from=None, down=0.25):
    """Groom direction per vertex from the skeleton: back from the nose, down the trunk, out along limbs and tail."""
    D = np.zeros((len(a.bones), 3))
    kids = {}
    for n, p, q in a.bones:
        kids.setdefault(p, []).append(n)
    for i, (n, p, q) in enumerate(a.bones):
        k = [c for c in kids.get(n, []) if not c.startswith(('clavicle', 'thigh', 'cloth', 'eye', 'lid', 'ear', 'jaw', 'crest', 'tail0'))]
        if n.startswith('tail'):
            D[i] = a.J[k[0]] - q if k else q - a.J[p]
        elif n in ('root', 'hips', 'spine', 'chest', 'neck'):
            D[i] = (0, -1, 0.15)
        elif n.startswith(('upperArm', 'foreArm', 'thigh', 'shin', 'clavicle')):
            D[i] = a.J[k[0]] - q if k else q - a.J[p]
        elif n.startswith(('hand', 'fingers', 'foot')):
            D[i] = q - a.J[p]
        else:
            D[i] = (0, -0.3, 1)
    D = norm(D)
    F = (D[m.j] * m.w[..., None]).sum(1)
    if head_from is not None:
        hw = a.weight(m, lambda n: n in ('head', 'jaw', 'crest') or n.startswith(('ear', 'lid')))
        H = norm(m.v - np.asarray(head_from) + [0, -down * 0.1, 0])
        F = mix(F, H, hw)
    return norm(F)


def tangent(F, N):
    T = F - N * (F * N).sum(-1, keepdims=True)
    return norm(T)


def grid_faces(k, R, Cn, flip=False):
    i = np.arange(R * Cn).reshape(R, Cn)
    a, b, c, d = i[:-1, :-1], i[:-1, 1:], i[1:, :-1], i[1:, 1:]
    f = np.concatenate([np.stack([a, b, d], -1).reshape(-1, 3), np.stack([a, d, c], -1).reshape(-1, 3)])
    if flip:
        f = f[:, ::-1]
    return (f[None] + (np.arange(k) * R * Cn)[:, None, None]).reshape(-1, 3)


def grid_normals(G):
    du = np.gradient(G, axis=2); dv = np.gradient(G, axis=1)
    return norm(np.cross(du, dv))


def pack(G, N, uv, kind, cell, seed, col, ao, j, w, rough, spec, extra, flow, s=None):
    """G (k,R,C,3). Per-vertex or per-item arrays."""
    k, R, Cn, _ = G.shape
    n = k * R * Cn

    def full(x, c=None):
        x = np.asarray(x, float)
        tail = () if c is None else (c,)
        if x.ndim == len(tail) + 1 and x.shape[0] == k:
            x = x.reshape((k, 1, 1) + tail)
        return np.broadcast_to(x, (k, R, Cn) + tail).reshape((n,) + tail).copy()
    uv = full(uv, 2)
    c0 = np.c_[np.full(n, enc(kind)), uv, full(seed)]
    c1 = np.c_[full(flow, 3) * 0.5 + 0.5, np.ones(n)]
    c2 = np.c_[srgb(full(col, 3)), full(ao)]
    c3 = np.c_[full(rough), full(spec), full(extra), full(cell) / 15]
    return Mesh(v=G.reshape(n, 3), n=N.reshape(n, 3), uv=np.zeros((n, 2)), j=full(j, 4).astype(int), w=full(w, 4),
                s=np.tile([0, 0.5, 0, 0], (n, 1)) if s is None else full(s, 4), c0=c0, c1=c1, c2=c2, c3=c3, f=grid_faces(k, R, Cn))


def blades(surf, P, N, D, L, W, lift, *, kind, cells, col, ao=1.0, rough=0.5, spec=0.5, extra=0.0, rows=3, cols=2,
           camber=0.0, sink=0.15, curl=0.6, roll=0.0, shade_mix=0.8, root_ao=0.6, rng=None, follow=True, taper=None, jw=None, twist=0.0):
    """Cards lying along the surface. L length, W half width, lift as a fraction of L."""
    rng = rng or np.random.default_rng(0)
    k = len(P)
    bc = lambda x: np.broadcast_to(np.asarray(x, float), (k,))
    L, W, lift, ao = bc(L), bc(W), bc(lift), bc(ao)
    D = tangent(D, N)
    t = np.linspace(0, 1, rows)
    u = np.linspace(-1, 1, cols)
    # spine
    S = P[:, None] - D[:, None] * (L * 0.12)[:, None, None] + D[:, None] * (L[:, None] * t)[..., None]
    SN = np.repeat(N[:, None], rows, 1)
    if follow:
        q, n, _ = surf.snap(S.reshape(-1, 3))
        q, n = q.reshape(S.shape), n.reshape(S.shape)
        ok = ((n * N[:, None]).sum(-1) > 0.5)[..., None]
        S = np.where(ok, q, S); SN = np.where(ok, n, SN)
    h = lift[:, None] * (np.sin(np.minimum(t / 0.55, 1) * np.pi / 2) * (1 - curl * ss(0.55, 1, t))) - sink * (1 - t) ** 5
    S = S + SN * (h * L[:, None])[..., None]
    T = norm(np.gradient(S, axis=1))
    B = norm(np.cross(T, SN))
    if roll:
        ang = rng.uniform(-roll, roll, k)[:, None, None]
        B = norm(B * np.cos(ang) + SN * np.sin(ang))
    if twist:
        ang = (rng.uniform(-twist, twist, k)[:, None] * t)[..., None]
        B = norm(B * np.cos(ang) + SN * np.sin(ang))
    up = norm(np.cross(B, T))
    prof = np.ones(rows) if taper is None else np.interp(t, np.linspace(0, 1, len(taper)), taper)
    ww = (W[:, None] * prof)[..., None, None]
    G = S[:, :, None] + B[:, :, None] * (u[None, None, :, None] * ww) - up[:, :, None] * ((u ** 2)[None, None, :, None] * ww * camber)
    gn = grid_normals(G)
    gn = np.where((gn * SN[:, :, None]).sum(-1, keepdims=True) < 0, -gn, gn)
    NN = norm(gn * (1 - shade_mix) + SN[:, :, None] * shade_mix)
    uv = np.stack(np.broadcast_arrays((u * 0.5 + 0.5)[None, :], t[:, None]), -1)
    vi = surf.vert(surf.near(P))
    j, w = (surf.m.j[vi], surf.m.w[vi]) if jw is None else jw
    A = ao[:, None, None] * (root_ao + (1 - root_ao) * ss(0.0, 0.6, t))[None, :, None]
    return pack(G, NN, uv, kind, rng.choice(cells, k), rng.random(k), col, A, j, w, rough, spec, extra, T[:, :, None])


def shells(m, length, flow, layers, lean=1.5, rough=0.5, spec=0.5):
    keep = length[m.f].max(1) > 1e-4
    idx = np.unique(m.f[keep])
    base = m.sub(keep)
    ln, fl = length[idx], tangent(flow[idx], base.n)
    out = []
    for i in range(1, layers + 1):
        h = i / layers
        s = base.copy()
        s.v = s.v + s.n * (ln * h)[:, None] + fl * (ln * h * h * lean)[:, None]
        s.c0[:] = [enc(SHELL), 0, h, 0]
        s.c0[:, 1] = np.clip(ln / 0.03, 0, 1)
        s.c1[:, :3] = fl * 0.5 + 0.5; s.c1[:, 3] = 1
        s.c3[:] = [rough, spec, 0, 0]
        out.append(s)
    return out


def sample_col(a, surf, P, blur=6):
    """Smoothed base colour, occlusion and fuzz under points P."""
    from scipy import ndimage
    if not hasattr(a, '_blur') or a._blur[0] != blur:
        a._blur = (blur, ndimage.gaussian_filter(a.col, (blur, blur, 0)), ndimage.gaussian_filter(a.ao, blur))
    _, C, O = a._blur
    i = surf.near(P)
    uv = surf.at(surf.m.uv, surf.t[i], surf.b[i])
    return a.tex(C, uv), a.tex(O, uv), uv


def scatter(surf, weight, spacing, rng, over=6):
    """Evenly spaced points on faces weighted by `weight` (per vertex). spacing scalar or fn(P)."""
    fw = weight[surf.m.f].mean(1)
    area = (surf.area * fw).sum()
    sp0 = spacing if np.isscalar(spacing) else 0.012
    k = int(area / sp0 ** 2 * over) + 10
    t, b = surf.scatter(k, rng, fw)
    P, N = surf.at(surf.m.v, t, b), norm(surf.at(surf.m.n, t, b))
    r = np.full(k, spacing) if np.isscalar(spacing) else spacing(P)
    i = thin(P, r, rng)
    return P[i], N[i], t[i], b[i]


def ribbons(S, SN, W, *, kind, cells, col, ao, jw, rough=0.5, spec=0.5, extra=0.0, cols=3, camber=0.2, shade_mix=0.6, root_ao=0.6, rng=None, taper=None):
    """Cards along explicit spines S (k,R,3) with surface normals SN."""
    rng = rng or np.random.default_rng(0)
    k, rows, _ = S.shape
    W = np.broadcast_to(np.asarray(W, float), (k,)); ao = np.broadcast_to(np.asarray(ao, float), (k,))
    t = np.linspace(0, 1, rows); u = np.linspace(-1, 1, cols)
    T = norm(np.gradient(S, axis=1))
    B = norm(np.cross(T, SN)); up = norm(np.cross(B, T))
    prof = np.ones(rows) if taper is None else np.interp(t, np.linspace(0, 1, len(taper)), taper)
    ww = (W[:, None] * prof)[..., None, None]
    G = S[:, :, None] + B[:, :, None] * (u[None, None, :, None] * ww) - up[:, :, None] * ((u ** 2)[None, None, :, None] * ww * camber)
    gn = grid_normals(G)
    gn = np.where((gn * SN[:, :, None]).sum(-1, keepdims=True) < 0, -gn, gn)
    NN = norm(gn * (1 - shade_mix) + SN[:, :, None] * shade_mix)
    uv = np.stack(np.broadcast_arrays((u * 0.5 + 0.5)[None, :], t[:, None]), -1)
    A = ao[:, None, None] * (root_ao + (1 - root_ao) * ss(0.0, 0.6, t))[None, :, None]
    return pack(G, NN, uv, kind, rng.choice(cells, k), rng.random(k), col, A, jw[0], jw[1], rough, spec, extra, T[:, :, None])


def follow_skin(surf, mesh):
    """Bind every vertex of a grown mesh to the skin beneath it."""
    vi = surf.vert(surf.near(mesh.v))
    mesh.j, mesh.w = surf.m.j[vi].copy(), surf.m.w[vi].copy()
    return mesh
