"""Read and write baked creature files (CRT1) with extra per-vertex coat streams."""
import io, json, os, struct, subprocess, sys, tempfile
import numpy as np
from numba import njit
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.append(os.path.join(HERE, "..", "creatures"))
from ck.mesh import node_call  # noqa: E402
from ck.rig import SKELETON  # noqa: E402

LUM = np.array([0.2126, 0.7152, 0.0722])


def lin(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def hexc(h):
    h = h.lstrip('#')
    return lin([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def norm(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t, float)
    if t.ndim == 1 and (np.ndim(a) == 2 or np.ndim(b) == 2 or np.shape(a) == (3,) or np.shape(b) == (3,)):
        t = t[:, None]
    return a + (b - a) * t


class Mesh:
    KEYS = ('v', 'n', 'uv', 'j', 'w', 's', 'c0', 'c1', 'c2', 'c3')

    def __init__(self, **k):
        self.__dict__.update(k)
        n = len(self.v)
        for key in ('c0', 'c1', 'c2', 'c3'):
            if key not in k:
                setattr(self, key, np.zeros((n, 4)))

    def __len__(self):
        return len(self.v)

    def sub(self, keep):
        f = self.f[keep]
        used, inv = np.unique(f, return_inverse=True)
        return Mesh(f=inv.reshape(-1, 3), **{k: getattr(self, k)[used].copy() for k in self.KEYS})

    def copy(self):
        return Mesh(f=self.f.copy(), **{k: getattr(self, k).copy() for k in self.KEYS})


def merge(ms):
    ms = [m for m in ms if m is not None and len(m)]
    off = np.cumsum([0] + [len(m) for m in ms[:-1]])
    return Mesh(f=np.concatenate([m.f + o for m, o in zip(ms, off)]), **{k: np.concatenate([getattr(m, k) for m in ms]) for k in Mesh.KEYS})


class Asset:
    def __init__(self, path):
        with tempfile.TemporaryDirectory() as d:
            subprocess.run(['node', os.path.join(HERE, 'decode.mjs'), path, d], check=True)
            self.h = h = json.load(open(os.path.join(d, 'head.json')))
            self.lods = []
            for i, l in enumerate(h['lods']):
                r = lambda k, t, c: np.fromfile(os.path.join(d, f'{i}_{k}'), t).reshape(-1, c)
                self.lods.append(Mesh(
                    v=np.array(h['origin']) + r('pos', np.uint16, 4)[:, :3] * h['scale'],
                    n=norm(r('nrm', np.int8, 4)[:, :3] / 127),
                    uv=r('uv', np.uint16, 2) / 65535, j=r('jnt', np.uint8, 4).astype(int),
                    w=r('wgt', np.uint8, 4) / 255, s=r('surf', np.uint8, 4) / 255, f=r('idx', np.uint32, 3).astype(np.int64)))
            self.raw = [open(os.path.join(d, f'tex{i}.webp'), 'rb').read() for i in (0, 1)]
        A, B = (np.asarray(Image.open(io.BytesIO(t)).convert('RGBA'), float) / 255 for t in self.raw)
        self.res = A.shape[0]
        self.col, self.fuzz = lin(A[..., :3]), A[..., 3].copy()
        self.nrm, self.rough, self.ao = B[..., :2] * 2 - 1, B[..., 2].copy(), B[..., 3].copy()
        ov = h.get('overrides', {})
        self.bones = [(n, p, np.array(ov.get(n, q), float)) for n, p, q in SKELETON] + [(b['name'], b['parent'], np.array(b['pos'], float)) for b in h['bones']]
        self.names = [b[0] for b in self.bones]
        self.J = {n: q for n, _, q in self.bones}

    def weight(self, m, pred):
        """Skin weight per vertex on bones whose name satisfies pred."""
        sel = np.array([bool(pred(n)) if callable(pred) else n.startswith(pred) for n in self.names])
        return (m.w * sel[m.j]).sum(1)

    def tex(self, img, uv):
        i = np.clip((uv * self.res).astype(int), 0, self.res - 1)
        return img[i[:, 1], i[:, 0]]

    def write(self, path, extra=None, q=(88, 84)):
        import atlas
        used = set()
        for m in self.lods:
            kind = np.round(m.c0[:, 0] * 15)
            used |= set(np.round(m.c3[(kind >= 5) & (kind <= 7), 3] * 15).astype(int).tolist())
            if (kind == 8).any():
                used.add(atlas.SHELL)
        strip, slots = atlas.strip(used)
        for m in self.lods:
            kind = np.round(m.c0[:, 0] * 15)
            g = (kind >= 5) & (kind <= 7)
            m.c3[g, 3] = np.array([slots[i] for i in np.round(m.c3[g, 3] * 15).astype(int)], float) / 15
            m.c3[kind == 8, 3] = slots.get(atlas.SHELL, 0) / 15
        blob = bytearray()

        def add(b):
            blob.extend(b'\0' * (-len(blob) % 4))
            o = len(blob); blob.extend(bytes(b))
            return [o, len(b)]
        allv = np.concatenate([m.v for m in self.lods])
        lo = allv.min(0) - 1e-3; ext = float((allv.max(0) + 1e-3 - lo).max())
        u8 = lambda a: np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)
        L = []
        for m in self.lods:
            n = len(m)
            assert n < 65535, n
            pos = np.zeros((n, 4), np.uint16); pos[:, :3] = np.round((m.v - lo) / ext * 32767)
            nrm = np.zeros((n, 4), np.int8); nrm[:, :3] = np.round(norm(m.n) * 127)
            w = np.round(m.w * 255).astype(int); w[:, 0] += 255 - w.sum(1)
            st = dict(pos=pos, nrm=nrm, uv=np.round(np.clip(m.uv, 0, 1) * 65535).astype(np.uint16), jnt=m.j.astype(np.uint8),
                      wgt=w.astype(np.uint8), surf=u8(m.s), c0=u8(m.c0), c1=u8(m.c1), c2=u8(m.c2), c3=u8(m.c3))
            st = {k: np.ascontiguousarray(v) for k, v in st.items()}
            o = node_call('encode', dict(st, idx=m.f.astype(np.uint32).ravel()), streams={k: v.shape[1] * v.itemsize for k, v in st.items()})
            L.append(dict(count=int(o['count'][0]), indices=int(m.f.size), idx=add(o['idx'].tobytes()), **{k: add(o[k].tobytes()) for k in st}))
        geo = len(blob)
        A = np.dstack([srgb(self.col), self.fuzz]); B = np.vstack([np.dstack([self.nrm * 0.5 + 0.5, self.rough, self.ao]), strip])
        head = dict(self.h, origin=lo.tolist(), scale=ext / 32767, lods=L, tex=[add(webp(A, q[0])), add(webp(B, q[1]))], res=self.res, coat=extra or {})
        js = json.dumps(head, separators=(',', ':'), default=float).encode(); js += b' ' * (-len(js) % 4)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, 'wb').write(b'CRT1' + struct.pack('<I', len(js)) + js + bytes(blob))
        st = dict(path=os.path.relpath(path, ROOT), triangles=[len(m.f) for m in self.lods], vertices=[l['count'] for l in L], geoKB=geo // 1024, totalKB=os.path.getsize(path) // 1024)
        print(json.dumps(st))
        return st


def webp(a, q=88):
    b = io.BytesIO()
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(b, 'WEBP', quality=q, alpha_quality=70, method=4, exact=True)
    return b.getvalue()


@njit(cache=True)
def _raster(uv, F, A, out, cov, tid):
    R = out.shape[0]
    for t in range(F.shape[0]):
        a, b, c = F[t, 0], F[t, 1], F[t, 2]
        x0, y0, x1, y1, x2, y2 = uv[a, 0] * R, uv[a, 1] * R, uv[b, 0] * R, uv[b, 1] * R, uv[c, 0] * R, uv[c, 1] * R
        d = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(d) < 1e-9:
            continue
        for y in range(max(int(min(y0, y1, y2)) - 1, 0), min(int(max(y0, y1, y2)) + 2, R)):
            for x in range(max(int(min(x0, x1, x2)) - 1, 0), min(int(max(x0, x1, x2)) + 2, R)):
                px, py = x + 0.5, y + 0.5
                w1 = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / d
                w2 = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / d
                w0 = 1 - w1 - w2
                m = min(w0, w1, w2)
                inside = m >= 0
                if m < -0.25 or (not inside and cov[y, x] > 0):
                    continue
                if not inside:
                    # only texels within about a pixel of the edge
                    e = np.sqrt(abs(d))
                    if m * e < -1.2:
                        continue
                cov[y, x] = 2 if inside else 1
                tid[y, x] = t
                for k in range(A.shape[1]):
                    out[y, x, k] = A[a, k] * w0 + A[b, k] * w1 + A[c, k] * w2


class GBuf:
    """Per-texel surface data of a mesh."""

    def __init__(self, asset, m, extra=None, protect=None):
        self.a = asset
        R = asset.res
        A = np.c_[m.v, m.n, m.s] if extra is None else np.c_[m.v, m.n, m.s, extra]
        out = np.zeros((R, R, A.shape[1])); cov = np.zeros((R, R), np.int8); tid = np.full((R, R), -1, np.int64)
        _raster(m.uv, m.f, A, out, cov, tid)
        self.cov = cov > 0
        self.tid = tid
        g = out[self.cov]
        self.P, self.N, self.S, self.X = g[:, :3], norm(g[:, 3:6]), g[:, 6:10], g[:, 10:]
        self.T = tid[self.cov]
        other = np.zeros((R, R), bool)
        if protect is not None and len(protect):
            o2 = np.zeros((R, R, 1)); c2 = np.zeros((R, R), np.int8)
            _raster(protect.uv, protect.f, np.zeros((len(protect), 1)), o2, c2, np.zeros((R, R), np.int64))
            other = c2 > 0
        d, self.idx = ndimage.distance_transform_edt(~self.cov, return_indices=True)
        # pad only the gutters next to this mesh; texels of other parts stay as they were
        self.free = (d < 12) & ~ndimage.binary_dilation(other, iterations=3) | self.cov
        # tangent frame per triangle, matching the runtime derivative frame
        p = m.v[m.f]; t = m.uv[m.f]
        e1, e2 = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
        d1, d2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
        det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
        sg = np.sign(det)[:, None]
        T = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) * sg
        Bt = (e2 * d1[:, :1] - e1 * d2[:, :1]) * sg
        T, Bt = T[self.T], Bt[self.T]
        T = norm(T - self.N * (T * self.N).sum(1, keepdims=True))
        B2 = np.cross(self.N, T)
        B2 *= np.where((B2 * Bt).sum(1, keepdims=True) < 0, -1, 1)
        self.tg, self.bt = T, B2
        self.Pm = out[..., :3]

    def get(self, img):
        return img[self.cov].copy()

    def put(self, img, val, mask=None):
        """Write values back and pad the gutters."""
        o = img.copy()
        o[self.cov] = val if mask is None else mix(o[self.cov], val, mask)
        o[self.free] = o[self.idx[0], self.idx[1]][self.free]
        return o

    def img(self, val, fill=0.0):
        o = np.full(self.cov.shape + val.shape[1:], fill, float)
        o[self.cov] = val
        return o

    def world_normal(self, nt):
        z = np.sqrt(np.maximum(1 - (nt ** 2).sum(1), 0.05))
        return norm(self.tg * nt[:, :1] + self.bt * nt[:, 1:] + self.N * z[:, None])

    def height_grad(self, h):
        """World-space gradient of a per-texel height field."""
        H = self.img(h)
        g = []
        for ax in (1, 0):
            o = []
            for s in (1, -1):
                dd = np.linalg.norm(np.roll(self.Pm, -s, ax) - self.Pm, axis=-1)
                ok = np.roll(self.cov, -s, ax) & (dd > 1e-6) & (dd < 0.03)
                o.append(np.where(ok, (np.roll(H, -s, ax) - H) / np.maximum(dd, 1e-6) * s, np.nan)[self.cov])
            a, b = o
            g.append(np.clip(np.nan_to_num(np.where(np.isnan(a), b, np.where(np.isnan(b), a, (a + b) / 2))), -1.5, 1.5))
        return g[0], g[1]

    def bump(self, nt, h):
        gu, gv = self.height_grad(h)
        z = np.sqrt(np.maximum(1 - (nt ** 2).sum(1), 0.05))
        return norm(np.c_[nt[:, 0] / z - gu, nt[:, 1] / z - gv, np.ones_like(z)])[:, :2]


def components(m):
    """Connected component id per vertex, welding by position."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    _, w = np.unique(np.round(m.v * 5000).astype(np.int64), axis=0, return_inverse=True)
    w = w.ravel()
    f = w[m.f]
    n = w.max() + 1
    g = coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), shape=(n, n))
    _, lab = connected_components(g, directed=False)
    lab = lab[w]
    # largest first
    cnt = np.bincount(lab); order = np.argsort(-cnt); rank = np.empty_like(order); rank[order] = np.arange(len(order))
    return rank[lab]


class Surface:
    """Dense samples of a mesh for scattering and snapping."""

    def __init__(self, m, density=0.004, seed=1):
        self.m = m
        p = m.v[m.f]
        cr = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        self.area = np.linalg.norm(cr, axis=1) / 2
        self.fn = norm(cr)
        rng = np.random.default_rng(seed)
        k = max(int(self.area.sum() / density ** 2), 100)
        self.t, self.b = self.scatter(k, rng)
        self.P, self.N = self.at(m.v, self.t, self.b), norm(self.at(m.n, self.t, self.b))
        self.tree = cKDTree(self.P)

    def scatter(self, k, rng, weight=None):
        w = self.area if weight is None else self.area * weight
        t = rng.choice(len(w), k, p=w / w.sum())
        r = rng.random((k, 2)); s = np.sqrt(r[:, 0])
        return t, np.c_[1 - s, s * (1 - r[:, 1]), s * r[:, 1]]

    def at(self, A, t, b):
        x = A[self.m.f[t]]
        return (x * (b[..., None] if x.ndim == 3 else b)).sum(1)

    def near(self, P):
        return self.tree.query(P, workers=-1)[1]

    def snap(self, P):
        i = self.near(P)
        q, n = self.P[i], self.N[i]
        return P - n * ((P - q) * n).sum(1, keepdims=True), n, i

    def vert(self, i):
        """Nearest source vertex of samples i."""
        return self.m.f[self.t[i], self.b[i].argmax(1)]


def thin(P, r, rng=None):
    """Greedy Poisson thinning. r scalar or per point."""
    r = np.broadcast_to(np.asarray(r, float), (len(P),))
    tree = cKDTree(P)
    nb = tree.query_ball_point(P, r.max())
    alive = np.ones(len(P), bool); keep = []
    order = np.arange(len(P)) if rng is None else rng.permutation(len(P))
    for i in order:
        if not alive[i]:
            continue
        keep.append(i)
        j = np.array(nb[i])
        d = np.linalg.norm(P[j] - P[i], axis=1)
        alive[j[d < 0.5 * (r[i] + r[j])]] = False
    return np.array(keep, int)


def _grad(self, g):
    """Tangent-space normal from a world-space height gradient."""
    return norm(np.c_[-(g * self.tg).sum(1), -(g * self.bt).sum(1), np.ones(len(g))])[:, :2]


GBuf.grad = _grad


def lowpass(g, val, mask, sigma=10):
    """Masked blur of per-texel values."""
    from scipy import ndimage as nd
    w = g.img(mask.astype(float))
    im = g.img(val * (mask[:, None] if val.ndim == 2 else mask))
    s = (sigma, sigma, 0) if val.ndim == 2 else sigma
    den = nd.gaussian_filter(w, sigma)[g.cov]
    num = nd.gaussian_filter(im, s)[g.cov]
    out = num / np.maximum(den[:, None] if val.ndim == 2 else den, 1e-4)
    return np.where((den > 1e-3)[:, None] if val.ndim == 2 else den > 1e-3, out, val)
