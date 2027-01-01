"""High-detail facade relief models, their bake to texture maps, and the mesh writer."""
import json, math, struct, zlib
import numpy as np
from scipy import ndimage as nd

F = np.float32


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def to_srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)


def lin(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], F)
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).astype(F)


def noise(shape, scale, rng, aniso=(1, 1)):
    """Smooth noise in roughly -1..1; `scale` in samples."""
    sy, sx = max(scale * aniso[0], .5), max(scale * aniso[1], .5)
    h, w = max(2, int(shape[0] / sy) + 2), max(2, int(shape[1] / sx) + 2)
    g = rng.standard_normal((h, w)).astype(F)
    z = nd.zoom(g, (shape[0] / (h - 1) + 1e-3, shape[1] / (w - 1) + 1e-3), order=3)[:shape[0], :shape[1]]
    return z / (z.std() + 1e-6) * .6


class Relief:
    """A facade modelled as solids on a grid: `d` is depth behind the outer plane in metres.
    Row 0 is the top. x runs right, y runs up, both in metres."""

    def __init__(self, w, h, ppm, y0=0.):
        self.w, self.h, self.ppm, self.y0 = w, h, ppm, y0
        self.W, self.H = max(4, int(round(w * ppm))), max(4, int(round(h * ppm)))
        self.px, self.py = w / self.W, h / self.H
        self.x = ((np.arange(self.W) + .5) * self.px).astype(F)[None, :]
        self.y = (y0 + h - (np.arange(self.H) + .5) * self.py).astype(F)[:, None]
        s = (self.H, self.W)
        self.d = np.zeros(s, F); self.col = np.zeros(s + (3,), F); self.rough = np.full(s, .6, F)
        self.emit = np.zeros(s + (3,), F); self.tilt = np.zeros(s + (2,), F)
        self.occ = np.ones(s, F)      # large-scale sky openness
        self.side = np.zeros(s + (3,), F)  # colour of the underside of each solid
        self.shape = s

    def put(self, m, d, col, rough=.6, emit=None, side=None):
        m = np.broadcast_to(m, self.shape)
        self.d[m] = np.broadcast_to(d, self.shape)[m] if np.ndim(d) else d
        col = np.asarray(col, F)
        self.col[m] = np.broadcast_to(col, self.shape + (3,))[m]
        self.side[m] = np.broadcast_to(col if side is None else np.asarray(side, F), self.shape + (3,))[m]
        self.rough[m] = np.broadcast_to(rough, self.shape)[m] if np.ndim(rough) else rough
        self.emit[m] = 0 if emit is None else np.broadcast_to(np.asarray(emit, F), self.shape + (3,))[m]

    def solid(self, m, d, col, rough=.6, emit=None, side=None):
        """Adds a solid only where it stands in front of what is there."""
        self.put(np.broadcast_to(m, self.shape) & (d <= self.d), d, col, rough, emit, side)


def shift(a, dy, dx, fill=None):
    """a shifted so that out[i, j] = a[i + dy, j + dx]."""
    p = max(abs(dy), abs(dx))
    if p == 0: return a
    pad = ((p, p), (p, p)) + ((0, 0),) * (a.ndim - 2)
    b = np.pad(a, pad, mode='edge') if fill is None else np.pad(a, pad, constant_values=fill)
    return b[p + dy:p + dy + a.shape[0], p + dx:p + dx + a.shape[1]]


def horizon(d, px, py, reach=3.0):
    """Ambient visibility and sky visibility of a depth field, by marching in eight directions."""
    steps = [s for s in (1, 2, 3, 5, 8, 12, 18, 26, 36, 50) if s * px <= reach] or [1]
    ao = np.zeros_like(d); sky = np.zeros_like(d); wsky = 0
    for dy, dx in ((-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1)):
        L = math.hypot(dy * py, dx * px); best = np.zeros_like(d)
        for s in steps:
            best = np.maximum(best, (d - shift(d, dy * s, dx * s)) / (s * L))
        vis = 1 - best / np.sqrt(1 + best * best)
        ao += vis / 8
        if dy <= 0:
            w = 1. if dy < 0 else .4
            sky += vis * w; wsky += w
    return ao, sky / wsky


def bake(r, k=2, lift=.22, lean=0., ao_gain=1., shade=.25):
    """Renders the relief onto its outer plane from a viewer `lift` below the horizontal
    (rise per metre of depth), so undersides show, then filters down by k."""
    d = r.d; H, W = d.shape
    idx = np.arange(H * W).reshape(H, W)
    hit = idx.copy(); under = np.zeros((H, W), bool)
    if lift or lean:
        maxd = float(d.max())
        n = int(math.ceil(maxd * max(abs(lift) / r.py, abs(lean) / r.px)))
        n = min(n, 40)
        done = d <= 1e-3
        for s in range(1, n + 1):
            t = maxd * s / n
            oy, ox = -int(round(t * lift / r.py)), int(round(t * lean / r.px))
            ds = shift(d, oy, ox)
            new = ~done & (ds <= t + 1e-4)
            if new.any():
                hit[new] = shift(idx, oy, ox)[new]
                # a ray that meets a solid well in front of its own depth struck that solid's side
                under[new] = (ds < t - maxd / n * 1.5)[new]
                done |= new
    g = lambda a: a.reshape((H * W,) + a.shape[2:])[hit]
    ao, sky = horizon(d, r.px, r.py)
    ao = 1 - (1 - ao) * ao_gain
    col = g(r.col); col = np.where(under[..., None], g(r.side), col)
    rough = g(r.rough); emit = g(r.emit)
    A = g(ao); S = g(sky) * g(r.occ)
    A = np.where(under, A * .8, A); S = np.where(under, S * .45, S)
    # normals of the seen surface
    sm = nd.gaussian_filter(d, .8)
    gy, gx = np.gradient(sm, r.py, r.px)
    nx, ny = np.clip(gx, -1.2, 1.2) * .6, np.clip(-gy, -1.2, 1.2) * .6
    t = g(r.tilt)
    nx = g(nx) + t[..., 0]; ny = g(ny) + t[..., 1]
    ny = np.where(under, -.75, ny); nx = np.where(under, nx * .3, nx)
    # contact shading kept in albedo so relief survives direct sun
    col = col * (1 - shade * (1 - A))[..., None]
    bounce = np.clip(.10 + .5 * (1 - ao), 0, 1) * r.occ
    out = dict(col=col, rough=rough, emit=emit, ao=A, sky=S, bnc=g(bounce), nx=nx, ny=ny)
    return {key: down(v, k) for key, v in out.items()}


def down(a, k):
    if k == 1: return a
    H, W = a.shape[0] // k * k, a.shape[1] // k * k
    a = a[:H, :W]
    return a.reshape((H // k, k, W // k, k) + a.shape[2:]).mean((1, 3))


class Atlas:
    def __init__(self, size, pad=4):
        self.size, self.pad, self.items = size, pad, []

    def add(self, maps):
        it = dict(m=maps, h=maps['ao'].shape[0], w=maps['ao'].shape[1]); self.items.append(it); return it

    def pack(self):
        p = self.pad; x = y = row = 0
        for it in sorted(self.items, key=lambda i: -i['h']):
            w, h = it['w'] + 2 * p, it['h'] + 2 * p
            if x + w > self.size: x, y, row = 0, y + row, 0
            if y + h > self.size: raise RuntimeError(f'atlas overflow at {y + h}')
            it['x'], it['y'] = x + p, y + p; x += w; row = max(row, h)
        self.used = (y + row) / self.size

    def uv(self, it, s, t):
        """s right 0..1, t up 0..1 -> atlas uv with v down."""
        return np.stack([(it['x'] + np.asarray(s) * it['w']) / self.size, (it['y'] + (1 - np.asarray(t)) * it['h']) / self.size], -1)

    def compose(self, light_max, small=2):
        n, p = self.size, self.pad
        A = {k: np.zeros((n, n) + s, F) for k, s in (('col', (3,)), ('emit', (3,)), ('rough', ()), ('ao', ()), ('sky', ()), ('bnc', ()), ('nx', ()), ('ny', ()))}
        A['ao'][:] = 1; A['sky'][:] = 1; A['rough'][:] = .6; A['col'][:] = .5
        for it in self.items:
            for k, a in A.items():
                m = it['m'][k]; pad = ((p, p), (p, p)) + ((0, 0),) * (m.ndim - 2)
                a[it['y'] - p:it['y'] + it['h'] + p, it['x'] - p:it['x'] + it['w'] + p] = np.pad(m, pad, mode='edge')
        enc = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
        return dict(albedo=enc(to_srgb(A['col'])), surface=enc(np.dstack([A['nx'] * .5 + .5, A['ny'] * .5 + .5, A['rough']])),
                    light=enc(np.sqrt(np.clip(A['emit'] / light_max, 0, 1))),
                    ambient=enc(down(np.dstack([A['ao'], A['sky'], A['bnc']]), small)))


class Mesh:
    def __init__(self):
        self.P, self.N, self.U, self.A, self.I, self.n = [], [], [], [], [], 0

    def add(self, P, N, U, T, aux):
        P = np.asarray(P, float).reshape(-1, 3); T = np.asarray(T, int).reshape(-1, 3)
        if not len(T): return
        N = np.broadcast_to(np.asarray(N, float), P.shape)
        # wind every triangle to face along its normal
        fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        area = np.linalg.norm(fn, axis=1); vn = N[T].sum(1)
        flip = (fn * vn).sum(1) < 0
        T = np.where(flip[:, None], T[:, ::-1], T)[area > 1e-5]
        self.P.append(P); self.N.append(N.copy()); self.U.append(np.asarray(U, float).reshape(-1, 2))
        self.A.append(np.tile(np.asarray(aux, float), (len(P), 1))); self.I.append(T + self.n); self.n += len(P)

    def grid(self, P, U, aux, N=None, mask=None, toward=None):
        """P[i, j] surface. Quads where mask[i, j] is false are dropped."""
        P = np.asarray(P, float); a, b = P.shape[:2]
        if a < 2 or b < 2: return
        if N is None:
            di = np.gradient(P, axis=0); dj = np.gradient(P, axis=1)
            N = np.cross(dj, di); N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
            if toward is not None:
                s = (N * np.asarray(toward)).sum(-1, keepdims=True); N = np.where(s < 0, -N, N)
        N = np.broadcast_to(N, P.shape)
        i, j = np.meshgrid(np.arange(a - 1), np.arange(b - 1), indexing='ij')
        if mask is not None: i, j = i[mask], j[mask]
        q = i * b + j
        T = np.concatenate([np.stack([q, q + 1, q + b + 1], -1), np.stack([q, q + b + 1, q + b], -1)]).reshape(-1, 3)
        if not len(T): return
        used, inv = np.unique(T, return_inverse=True)
        self.add(P.reshape(-1, 3)[used], N.reshape(-1, 3)[used], np.asarray(U).reshape(-1, 2)[used], inv.reshape(-1, 3), aux)

    def quad(self, a, b, c, d, uv, aux, n=None):
        P = np.array([a, b, c, d], float)
        if n is None:
            n = np.cross(P[1] - P[0], P[3] - P[0]); n = n / (np.linalg.norm(n) + 1e-12)
        self.add(P, n, uv, [[0, 1, 2], [0, 2, 3]], aux)

    @property
    def tris(self): return sum(len(t) for t in self.I)

    def arrays(self):
        return [np.concatenate(x) for x in (self.P, self.N, self.U, self.A, self.I)]


def pack_lod(m, origin):
    """The container read by src/world/buildings/hero/baked/runtime.ts."""
    P, N, U, A, I = m.arrays(); P = P - origin
    N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    lo, ext = P.min(0), np.maximum(P.max(0) - P.min(0), 1e-3)
    nv = len(P); v = np.zeros(nv, [('p', '<u2', 4), ('n', 'i1', 4), ('uv', '<u2', 2), ('a', 'u1', 4)])
    v['p'][:, :3] = np.round((P - lo) / ext * 65535); v['n'][:, :3] = np.round(N * 127)
    v['uv'] = np.round(np.clip(U, 0, 1) * 65535); v['a'] = np.round(np.clip(A, 0, 1) * 255)
    wide = nv > 65535; idx = I.ravel().astype('<u4' if wide else '<u2')
    tail = idx.tobytes(); tail += b'\0' * (-len(tail) % 4)
    h = json.dumps(dict(nv=nv, counts=[len(idx), 0, 0], lo=lo.tolist(), ext=ext.tolist(), wide=wide, shadow=[0, 0])).encode()
    h += b' ' * (-len(h) % 4)
    return zlib.compress(b'BAKE' + struct.pack('<I', len(h)) + h + v.tobytes() + tail, 9)
