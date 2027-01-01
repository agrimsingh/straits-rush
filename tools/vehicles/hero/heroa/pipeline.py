"""Shared asset pipeline: parts -> UV atlas -> Cycles bakes -> material composite -> LODs -> packed file."""
import io, json, os, struct, subprocess, tempfile, time
from dataclasses import dataclass
import numpy as np
import xatlas
from PIL import Image
from scipy import ndimage
from geo import Mesh, merge, norm, A, smooth
import scans

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '../../../..'))
T0 = time.time()


def log(*a):
    print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)


def hexc(h):
    """sRGB hex to linear."""
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


# ---------------------------------------------------------------- scans
class Scan:
    """A scanned material reduced to zero-mean variation, so any base colour can carry it."""
    _cache = {}

    @classmethod
    def get(cls, role):
        if role not in cls._cache:
            cls._cache[role] = Scan(role)
        return cls._cache[role]

    def __init__(self, role):
        d = os.path.join(scans.SCANS, role)
        rd = lambda n: np.asarray(Image.open(os.path.join(d, n + '.jpg')).convert('L').resize((512, 512)), np.float32) / 255
        z = lambda a: np.clip((a - a.mean()) / (a.std() + 1e-4), -3, 3) / 3
        self.maps = np.stack([z(rd('diff')), z(rd('rough')), z(rd('disp'))], -1)
        self.size = scans.TABLE[role][1]

    def at(self, uv, scale=1.0):
        """Bilinear lookup; uv in metres. Returns (n, 3) of albedo, roughness and height variation in -1..1."""
        c = (uv / (self.size * scale) * 512).T[::-1]
        return np.stack([ndimage.map_coordinates(self.maps[..., i], c, order=1, mode='grid-wrap') for i in range(3)], 1)

    def tri(self, p, n, scale=1.0):
        w = np.abs(n) ** 4
        w /= w.sum(1, keepdims=True) + 1e-9
        out = np.zeros((len(p), 3), np.float32)
        for ax, (i, j) in enumerate([(2, 1), (0, 2), (0, 1)]):
            m = w[:, ax] > 0.05
            if m.any():
                out[m] += self.at(p[m][:, [i, j]] + ax * 0.37, scale) * w[m, ax:ax + 1]
        return out / np.maximum((w * (w > 0.05)).sum(1, keepdims=True), 1e-6)


_rng = np.random.default_rng(7)
_NOISE = _rng.random((32, 32, 32)).astype(np.float32)


def noise(p, freq, octaves=3):
    """3D value noise in roughly -1..1."""
    out, amp, tot = 0, 1.0, 0
    for o in range(octaves):
        out = out + amp * (ndimage.map_coordinates(_NOISE, (p * freq + o * 7.3).T, order=1, mode='grid-wrap') * 2 - 1)
        tot += amp; amp *= 0.5; freq = freq * 2.03
    return out / tot * 1.8


# ---------------------------------------------------------------- parts
@dataclass
class Mat:
    color: str = '#808080'
    rough: float = 0.5
    metal: float = 0.0
    coat: float = 0.0
    slot: int = 0            # 0 fixed, 1 primary, 2 secondary, 3 trim
    kind: int = 0            # shader class, see KINDS
    scan: str = None
    scale: float = 1.0
    var: float = 0.1         # albedo variation from the scan
    rvar: float = 0.1        # roughness variation
    bump: float = 0.0        # relief in metres
    wear: float = 0.0        # edge wear
    grime: float = 0.5
    gloss: float = 0.5       # racer specular level
    fuzz: float = 0.0
    fx: object = None        # fn(texels, surface) for bespoke detail
    split: object = None     # fn(points) -> signed metres; > 0 takes the secondary livery


# Kart shader classes.
PLAIN, PAINT, TYRE, HEAD, TAIL, BOOST, SOFT, CHROME = range(8)


@dataclass
class Part:
    mesh: Mesh
    mat: str
    bone: str = 'chassis'
    high: Mesh = None
    density: float = 1.0
    group: str = 'body'
    inst: list = None        # [(4x4 matrix, bone)] placements sharing the texels
    keep: float = 1.0        # LOD retention weight
    minlod: int = 9          # last LOD that keeps this part
    skin: object = None      # (j, w) arrays or fn(v) -> (j, w)
    name: str = ''
    blend: tuple = None      # (x0, x1): weight moves from chassis to `bone` across |x|


def place(M=None, t=(0, 0, 0), s=1.0):
    X = np.eye(4)
    X[:3, :3] = (np.eye(3) if M is None else A(M)) * A(s)
    X[:3, 3] = t
    return X


def apply(m, X):
    return m.xform(X[:3, :3], X[:3, 3])


class Asset:
    def __init__(self, id, mats, res=2048):
        self.id, self.mats, self.res = id, mats, res
        self.parts, self.meta, self.bones = [], {}, ['chassis']
        self.groups = {'body': dict(extrude=0.006, reach=0.02)}
        self.ao_dist, self.ao_samples = 0.35, 24

    def add(self, mat, mesh, angle=50, **kw):
        assert mat in self.mats, mat
        p = Part(mesh.shade(angle), mat, **kw)
        if p.high and p.high.n is None:
            p.high = p.high.shade(angle)
        self.parts.append(p)
        return p

    def pair(self, mat, mesh, **kw):
        """Right-hand part mirrored to the left, sharing texels."""
        return self.add(mat, mesh, inst=[(place(), kw.get('bone', 'chassis')), (place(s=(-1, 1, 1)), kw.get('bone', 'chassis'))], **kw)


# ---------------------------------------------------------------- atlas
def unwrap(asset):
    at = xatlas.Atlas()
    area = 0
    for p in asset.parts:
        m = p.mesh
        area += np.linalg.norm(m.face_normals(), axis=1).sum() / 2 * p.density ** 2
        at.add_mesh((m.v * p.density).astype(np.float32), m.f.astype(np.uint32), m.n.astype(np.float32))
    co = xatlas.ChartOptions(); co.max_iterations = 1; co.max_cost = 6.0
    po = xatlas.PackOptions(); po.padding = 4 if asset.res >= 2048 else 2; po.bilinear = True
    po.texels_per_unit = float(np.sqrt(asset.res ** 2 * 0.7 / area))
    at.generate(co, po)
    log(f'atlas {at.width}x{at.height} x{at.atlas_count}, {po.texels_per_unit:.0f} texels/m')
    assert at.atlas_count == 1
    for i, p in enumerate(asset.parts):
        vm, f, uv = at[i]
        m = p.mesh
        p.mesh = Mesh(m.v[vm], f, m.n[vm], m.aux[vm])
        p.uv = uv.astype(np.float64) * [at.width, at.height] / max(at.width, at.height)
        if isinstance(p.skin, tuple):
            p.skin = (p.skin[0][vm], p.skin[1][vm])
        p.tan = tangents(p.mesh, p.uv)


def tangents(m, uv):
    """Per-vertex tangent along +u; w is the sign that puts the bitangent along +v."""
    a, b, c = m.f.T
    e1, e2 = m.v[b] - m.v[a], m.v[c] - m.v[a]
    d1, d2 = uv[b] - uv[a], uv[c] - uv[a]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    s = np.where(det < 0, -1.0, 1.0)[:, None]
    T = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) * s
    B = (e2 * d1[:, :1] - e1 * d2[:, :1]) * s
    t, bt = np.zeros_like(m.v), np.zeros_like(m.v)
    for k in (a, b, c):
        np.add.at(t, k, T); np.add.at(bt, k, B)
    t = t - m.n * (t * m.n).sum(1, keepdims=True)
    bad = np.linalg.norm(t, axis=1) < 1e-14
    if bad.any():
        t[bad] = np.cross(m.n[bad], [0.3, 0.5, 0.8])
    t = norm(t)
    w = np.where((np.cross(m.n, t) * bt).sum(1) < 0, -1.0, 1.0)
    return np.c_[t, w]


def raster(uv, f, attr, res):
    """Rasterise per-vertex attributes into texture space. Returns (res, res, k) and a coverage mask."""
    k = attr.shape[1]
    out = np.zeros((res * res, k), np.float32)
    cov = np.zeros(res * res, bool)
    P = uv[f] * res - 0.5
    lo = np.maximum(np.ceil(P.min(1)).astype(int), 0)
    hi = np.minimum(np.floor(P.max(1)).astype(int), res - 1)
    ext = (hi - lo + 1).max(1)
    e1, e2 = P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]
    det = e1[:, 0] * e2[:, 1] - e2[:, 0] * e1[:, 1]
    prev = 0
    for size in (2, 4, 8, 16, 32, 64, 128, 256, 512, 4096):
        sel = np.flatnonzero((ext > prev) & (ext <= size) & (np.abs(det) > 1e-9))
        prev = size
        if not len(sel):
            continue
        size = min(size, ext[sel].max())
        oy, ox = np.mgrid[0:size, 0:size].reshape(2, -1)
        step = max(1, 2_000_000 // len(ox))
        for s0 in range(0, len(sel), step):
            S = sel[s0:s0 + step]
            x, y = lo[S, 0:1] + ox, lo[S, 1:2] + oy
            dx, dy = x - P[S, 0, 0:1], y - P[S, 0, 1:2]
            w1 = (dx * e2[S, 1:2] - dy * e2[S, 0:1]) / det[S, None]
            w2 = (dy * e1[S, 0:1] - dx * e1[S, 1:2]) / det[S, None]
            w0 = 1 - w1 - w2
            ok = (w0 > -1e-4) & (w1 > -1e-4) & (w2 > -1e-4) & (x < res) & (y < res)
            ti, _ = np.nonzero(ok)
            F = f[S[ti]]
            val = attr[F[:, 0]] * w0[ok][:, None] + attr[F[:, 1]] * w1[ok][:, None] + attr[F[:, 2]] * w2[ok][:, None]
            ix = y[ok] * res + x[ok]
            out[ix] = val; cov[ix] = True
    return out.reshape(res, res, k), cov.reshape(res, res)


def curvature(m):
    """Signed per-vertex curvature, positive on convex edges."""
    if m.n is None:
        m = m.copy().smooth_normals()
    e = np.concatenate([m.f[:, [0, 1]], m.f[:, [1, 2]], m.f[:, [2, 0]]])
    d = m.v[e[:, 1]] - m.v[e[:, 0]]
    L2 = (d * d).sum(1) + 1e-12
    c = ((m.n[e[:, 1]] - m.n[e[:, 0]]) * d).sum(1) / np.sqrt(L2)
    acc, cnt = np.zeros(len(m.v)), np.zeros(len(m.v))
    for i in (0, 1):
        np.add.at(acc, e[:, i], c); np.add.at(cnt, e[:, i], 1)
    return acc / np.maximum(cnt, 1)


def welded_curvature(m):
    key = np.round(m.v * 2e4).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    w = Mesh(m.v[first], inv[m.f]).smooth_normals()
    return curvature(w)[inv]


# ---------------------------------------------------------------- bake
def first_place(p):
    return p.inst[0][0] if p.inst else np.eye(4)


def bake_all(asset):
    import bl, bpy
    sc = bpy.context.scene
    sc.world.light_settings.distance = asset.ao_dist
    res = asset.res
    N = np.zeros((res, res, 3), np.float32)
    C = np.zeros((res, res), np.float32)
    AO = np.ones((res, res), np.float32)

    def build(parts, high=False, name='m'):
        ms, uvs, cs = [], [], []
        for p in parts:
            X = first_place(p)
            if high and p.high is False:
                continue  # covered by another part's high mesh
            src = (p.high if p.high is not None else p.mesh) if high else p.mesh
            ms.append(apply(src, X))
            uvs.append(p.uv)
            if high:
                cs.append(welded_curvature(src))
        M = merge(*ms)
        o = bl.obj(name, M, None if high else np.concatenate(uvs))
        if high:
            bl.set_attr(o, 'curv', np.clip(np.concatenate(cs) * 2 + 0.5, 0, 1))
        return o

    everything = []
    for g, opt in asset.groups.items():
        parts = [p for p in asset.parts if p.group == g]
        if not parts:
            continue
        low, high = build(parts, name='low_' + g), build(parts, True, 'high_' + g)
        everything.append((g, opt, parts, low, high))
    for g, opt, parts, low, high in everything:
        for _, _, _, l2, h2 in everything:
            l2.hide_render = True; h2.hide_render = h2 is not high
        low.hide_render = False
        kw = dict(extrude=opt.get('extrude', 0.006), reach=opt.get('reach', 0.02))
        _, n = bl.bake('NORMAL', low, high, res, 1, **kw)
        _, c = bl.bake('EMIT', low, high, res, 1, attr='curv', **kw)
        hit = n[..., 3] > 0.5
        N[hit] = n[hit, :3] * 2 - 1; C[hit] = c[hit, 0] - 0.5
        log('baked normals', g)
        # Occlusion: the group's own high mesh plus whatever else the group asks to see.
        for g2, _, _, l2, h2 in everything:
            h2.hide_render = not (h2 is high or g2 in opt.get('sees', ()))
        extra = []
        for p in asset.parts:
            if p.inst and (p.group == g or p.group in opt.get('sees', ())):
                extra += [apply(p.mesh, X) for X, _ in p.inst[1:]]
        if opt.get('ground', True):
            extra.append(Mesh([[-4, 0, -4], [-4, 0, 4], [4, 0, 4], [4, 0, -4]], [[0, 1, 2], [0, 2, 3]]).smooth_normals())
        ex = bl.obj('extra', merge(*extra)) if extra else None
        ares = opt.get('ao_res', res)
        _, ao = bl.bake('AO', low, high, ares, asset.ao_samples, **kw)
        a = ao[..., 0]
        if ares != res:
            a = ndimage.zoom(a, res / ares, order=1)
        AO[hit] = a[hit]
        if ex:
            bl.remove(ex)
        log('baked ao', g)
    for _, _, _, l2, h2 in everything:
        bl.remove(l2); bl.remove(h2)
    # Object-space normals come back in Blender axes.
    Ng = np.stack([N[..., 0], N[..., 2], -N[..., 1]], -1)
    return Ng, C, AO


# ---------------------------------------------------------------- composite
class Texels:
    def __init__(self, **kw):
        self.__dict__.update(kw)

    def sub(self, m):
        return Texels(**{k: v[m] for k, v in self.__dict__.items()})


def gbuffer(asset):
    names = list(asset.mats)
    ms, uvs, attrs = [], [], []
    off = 0
    F = []
    for i, p in enumerate(asset.parts):
        X = first_place(p)
        w = apply(p.mesh, X)
        t = norm(p.tan[:, :3] @ X[:3, :3].T)
        b = np.cross(w.n, t) * p.tan[:, 3:]
        n = len(w.v)
        attrs.append(np.c_[w.v, w.n, p.mesh.v, p.mesh.aux, t, b, np.full(n, names.index(p.mat)), np.full(n, i)].astype(np.float32))
        uvs.append(p.uv); F.append(p.mesh.f + off); off += n
    G, cov = raster(np.concatenate(uvs), np.concatenate(F), np.concatenate(attrs), asset.res)
    return G, cov, names


def composite(asset, baked, post=None):
    """Turn baked geometry into PBR maps using each material's scan and wear settings."""
    Ng, C, AO = baked
    res = asset.res
    G, cov, names = gbuffer(asset)
    g = G[cov]
    n0 = norm(g[:, 3:6])
    nb = Ng[cov]
    good = (nb * n0).sum(1) > 0.35
    nb = np.where(good[:, None], norm(nb), n0)
    ao = ndimage.uniform_filter(AO, 3)[cov]
    T = Texels(p=g[:, 0:3], n=n0, lp=g[:, 6:9], aux=g[:, 9:12], ao=ao, curv=C[cov] * 2, part=np.round(g[:, 19]).astype(int))
    mid = np.round(g[:, 18]).astype(int)
    S = Texels(col=np.zeros((len(g), 3), np.float32), rough=np.zeros(len(g), np.float32), h=np.zeros(len(g), np.float32),
               tint=np.zeros(len(g), np.float32), coat=np.zeros(len(g), np.float32), emit=np.zeros(len(g), np.float32),
               fuzz=np.zeros(len(g), np.float32), alt=np.zeros(len(g), np.float32), ao=ao.copy(), grime=np.zeros(len(g), np.float32))
    for i, name in enumerate(names):
        m = mid == i
        if not m.any():
            continue
        M, t = asset.mats[name], T.sub(m)
        k = m.sum()
        base = np.full(3, 0.5) if M.slot else hexc(M.color)
        s = Texels(col=np.tile(base, (k, 1)).astype(np.float32), rough=np.full(k, M.rough, np.float32), h=np.zeros(k, np.float32),
                   tint=np.full(k, 1.0 if M.slot else 0.0, np.float32), coat=np.full(k, M.coat, np.float32),
                   emit=np.zeros(k, np.float32), fuzz=np.full(k, M.fuzz, np.float32), alt=np.zeros(k, np.float32), ao=t.ao.copy(), grime=np.full(k, M.grime, np.float32))
        if M.scan:
            sc = Scan.get(M.scan).tri(t.lp, t.n, M.scale)
            s.col *= (1 + M.var * sc[:, :1])
            s.rough += M.rvar * sc[:, 1]
            s.h += M.bump * sc[:, 2]
        if M.wear:
            e = smooth(0.25, 0.8, t.curv + 0.5 * noise(t.p, 40)) * M.wear
            s.col = s.col * (1 - e[:, None]) + e[:, None] * (0.32 if M.metal < 0.5 else 0.6)
            s.tint *= 1 - e
            s.rough = s.rough * (1 - e) + 0.35 * e
        if M.fx:
            M.fx(t, s)
        for key in S.__dict__:
            getattr(S, key)[m] = getattr(s, key)
    if post:
        post(T, S, mid, names)
    log('composited')

    # Relief from the height field, in tangent space.
    H = np.zeros((res, res), np.float32); H[cov] = S.h
    Pm = np.zeros((res, res, 3), np.float32); Pm[cov] = T.lp
    Im = np.full((res, res), -1, np.int32); Im[cov] = T.part

    def grad(ax):
        out = []
        for sh in (1, -1):
            q = np.roll(Pm, -sh, ax); ok = np.roll(Im, -sh, ax) == Im
            d = np.linalg.norm(q - Pm, axis=-1)
            ok &= (d > 1e-6) & (d < 0.05)
            out.append(np.where(ok, (np.roll(H, -sh, ax) - H) / np.maximum(d, 1e-6) * sh, np.nan))
        a, b = out
        return np.nan_to_num(np.where(np.isnan(a), b, np.where(np.isnan(b), a, (a + b) / 2)))[cov]

    du, dv = np.clip(grad(1), -1.5, 1.5), np.clip(grad(0), -1.5, 1.5)
    tg, bt = norm(g[:, 12:15]), norm(g[:, 15:18])
    ts = np.c_[(nb * tg).sum(1) - du, (nb * bt).sum(1) - dv, np.maximum((nb * n0).sum(1), 0.2)]
    ts = norm(ts)

    idx = ndimage.distance_transform_edt(~cov, return_distances=False, return_indices=True)

    def img(*ch):
        ch = [c if c.ndim == 2 else c[:, None] for c in ch]
        v = np.concatenate(ch, 1)
        o = np.zeros((res, res, v.shape[1]), np.float32); o[cov] = v
        return o[idx[0], idx[1]]

    return dict(col=img(srgb(S.col)), nrm=img(ts[:, :2] * 0.5 + 0.5), rough=img(np.clip(S.rough, 0.03, 1)), ao=img(np.clip(S.ao, 0, 1)),
                tint=img(S.tint), alt=img(S.alt), coat=img(S.coat), emit=img(S.emit), fuzz=img(S.fuzz))


# ---------------------------------------------------------------- LODs and packing
def node(job, arrays):
    with tempfile.TemporaryDirectory() as d:
        for k, a in arrays.items():
            np.ascontiguousarray(a).tofile(os.path.join(d, k))
        json.dump(job, open(os.path.join(d, 'in.json'), 'w'))
        subprocess.run(['node', os.path.join(HERE, 'meshopt.mjs'), d], check=True)
        return {f[2:]: open(os.path.join(d, f), 'rb').read() for f in os.listdir(d) if f.startswith('o_')}


def count(p):
    return p.mesh.tris * (len(p.inst) if p.inst else 1)


def lod_faces(asset, level, target):
    live = [p for p in asset.parts if p.minlod >= level]
    total = sum(count(p) for p in live)
    if total <= target:
        return [(p, p.mesh.f) for p in live]
    ratio = target / total
    for _ in range(3):
        parts = [(p.mesh.f.size, len(p.mesh.v), max(12, int(p.mesh.tris * min(1, ratio * p.keep))) * 3) for p in live]
        o = node(dict(cmd='simplify', parts=parts, weights=[0.3, 0.3, 0.3, 2.0, 2.0], flags=[], loose=level >= 2),
                 dict(idx=np.concatenate([p.mesh.f.ravel() for p in live]).astype(np.uint32),
                      pos=np.concatenate([p.mesh.v for p in live]).astype(np.float32),
                      attr=np.concatenate([np.c_[p.mesh.n, p.uv] for p in live]).astype(np.float32)))
        idx, cnt = np.frombuffer(o['idx'], np.uint32), np.frombuffer(o['counts'], np.uint32)
        out, got = [], 0
        for p, f in zip(live, np.split(idx, np.cumsum(cnt)[:-1])):
            if len(f):
                out.append((p, f.reshape(-1, 3).astype(np.int64))); got += len(f) // 3 * (len(p.inst) if p.inst else 1)
        if got <= target * 1.03:
            break
        ratio *= target / got * 0.97
    return out


def assemble(asset, faces, surf):
    """One vertex stream set for a LOD. `surf(part, mat)` gives 4 bytes per vertex."""
    V, N, UV, TG, J, W, SF, F, SP = [], [], [], [], [], [], [], [], []
    off = 0
    for p, f in faces:
        used, inv = np.unique(f, return_inverse=True)
        f = inv.reshape(-1, 3)
        m = Mesh(p.mesh.v[used], f, p.mesh.n[used])
        M = asset.mats[p.mat]
        if p.skin is not None:
            j, w = (p.skin[0][used], p.skin[1][used]) if isinstance(p.skin, tuple) else p.skin(m.v)
        for X, bone in (p.inst or [(np.eye(4), p.bone)]):
            w_ = apply(m, X)
            n = len(w_.v)
            if p.skin is None:
                if bone not in asset.bones:
                    asset.bones.append(bone)
                j = np.zeros((n, 4), np.uint8); j[:, 0] = asset.bones.index(bone)
                w = np.zeros((n, 4)); w[:, 0] = 1
                if p.blend:
                    k = np.clip((np.abs(w_.v[:, 0]) - p.blend[0]) / (p.blend[1] - p.blend[0]), 0, 1)
                    j[:, 1] = asset.bones.index('chassis'); w[:, 0] = k; w[:, 1] = 1 - k
            t = p.tan[used].copy()
            t[:, :3] = norm(t[:, :3] @ X[:3, :3].T)
            if np.linalg.det(X[:3, :3]) < 0:
                t[:, 3] *= -1
            V.append(w_.v); N.append(w_.n); UV.append(p.uv[used]); TG.append(t); J.append(j); W.append(w)
            SF.append(np.tile(np.asarray(surf(p, M), np.float32), (n, 1))); F.append(w_.f + off); off += n
            SP.append(M.split(w_.v) if M.split else np.full(n, -1.0))
    c = np.concatenate
    return dict(v=c(V), n=c(N), uv=c(UV), t=c(TG), j=c(J), w=c(W), s=c(SF), f=c(F), sp=c(SP))


def webp(a, q=85, aq=60, size=None):
    a = (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    im = Image.fromarray(a, 'RGBA' if a.shape[2] == 4 else 'RGB')
    if size and size != im.width:
        # Resize channels apart so alpha never premultiplies colour.
        im = Image.merge(im.mode, [ch.resize((size, size), Image.LANCZOS) for ch in im.split()])
    b = io.BytesIO()
    im.save(b, 'WEBP', quality=q, alpha_quality=aq, method=4, exact=True)
    return b.getvalue()


def write(path, magic, head, lods, tex, tangents_on=True):
    blob = bytearray()

    def add(b):
        blob.extend(b'\0' * (-len(blob) % 4))
        o = len(blob); blob.extend(b)
        return [o, len(b)]

    allv = np.concatenate([l['v'] for l in lods])
    lo = allv.min(0) - 1e-3; ext = float((allv.max(0) + 1e-3 - lo).max())
    L = []
    for l in lods:
        n = len(l['v'])
        pos = np.zeros((n, 4), np.uint16); pos[:, :3] = np.round((l['v'] - lo) / ext * 32767)
        if tangents_on:
            pos[:, 3] = np.round(np.clip(l['sp'] / 0.1, -1, 1) * 16000 + 16000)
        nrm = np.zeros((n, 4), np.int8); nrm[:, :3] = np.round(l['n'] * 127)
        if tangents_on:  # gloss paint shows 8-bit banding
            nrm = np.zeros((n, 4), np.int16); nrm[:, :3] = np.round(l['n'] * 2047) * 16
        w = np.round(l['w'] * 255).astype(int); w[:, 0] += 255 - w.sum(1)
        st = dict(pos=pos, nrm=nrm, uv=np.round(np.clip(l['uv'], 0, 1) * 65535).astype(np.uint16), jnt=l['j'].astype(np.uint8),
                  wgt=w.astype(np.uint8), surf=np.round(np.clip(l['s'], 0, 1) * 255).astype(np.uint8))
        if tangents_on:
            st['tan'] = np.round(l['t'] * 127).astype(np.int8)
        o = node(dict(cmd='encode', streams={k: v.shape[1] * v.itemsize for k, v in st.items()}), dict(st, idx=l['f'].astype(np.uint32).ravel()))
        L.append(dict(count=int(np.frombuffer(o['count'], np.uint32)[0]), indices=int(l['f'].size), idx=add(o['idx']), **{k: add(o[k]) for k in st}))
    geo = len(blob)
    head = dict(head, version=1, origin=lo.tolist(), scale=ext / 32767, lods=L, tex=[add(t) for t in tex])
    js = json.dumps(head, separators=(',', ':'), default=float).encode(); js += b' ' * (-len(js) % 4)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'wb').write(magic + struct.pack('<I', len(js)) + js + bytes(blob))
    stats = dict(triangles=[l['f'].shape[0] for l in lods], geoKB=geo // 1024, texKB=[len(t) // 1024 for t in tex], totalKB=os.path.getsize(path) // 1024)
    log(path, stats)
    return stats
