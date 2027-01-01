"""Reusable anatomical features that operate on a Sculpt in its active frame."""
from dataclasses import dataclass, field
import math
import numpy as np
from .sculpt import norm, v3, Sculpt
from .mesh import Mesh, merge


def aim(yaw, pitch=0.0):
    """Anatomical direction: yaw degrees outward (+x) from forward, pitch up."""
    y, p = math.radians(yaw), math.radians(pitch)
    return np.array([math.sin(y) * math.cos(p), math.sin(p), math.cos(y) * math.cos(p)])


def eye_basis(gaze, roll=0.0):
    """Columns: lateral (toward +x side), up, gaze. roll lifts the outer corner."""
    z = norm(gaze)
    y = v3((0, 1, 0))
    x = norm(np.cross(y, z))
    y = np.cross(z, x)
    r = math.radians(roll)
    # in anatomical coords cross(up, fwd) = +x
    xr = x * math.cos(r) + y * math.sin(r)
    yr = y * math.cos(r) - x * math.sin(r)
    return np.stack([xr, yr, z], 1)


@dataclass
class Eye:
    center: np.ndarray      # kart space (right eye)
    R: np.ndarray           # kart-space basis, columns (lateral, up, gaze)
    radius: float
    open_w: float           # half extents of the opening, metres
    open_up: float
    open_dn: float
    mirror: bool = True
    look: dict = field(default_factory=dict)


def eye(sc, at, r, gaze, *, cast=None, depth=0.45, width=0.95, upper=0.55, lower=0.5, roll=8.0, lid=0.28,
        socket=0.5, brow=0.0, crease=0.12, sharp=0.22, region='fur', **look):
    """Seat an eyeball of radius r in a socket with upper and lower lids.

    at: approximate position on the face (active frame). The ray from well outside along -`cast`
    finds the skin. width/upper/lower are opening half-sizes as fractions of r. depth sinks the
    centre below the skin (fraction of r). look: iris, pupil, iris_size etc. for shading.
    """
    f = sc.frame
    g = norm(gaze)
    c_dir = norm(-g if cast is None else cast)
    skin = sc.hit(v3(at) - c_dir * 30 * max(r, 0.5), c_dir)
    nskin = norm(sc.grad(f.p(skin)[None], h=r * f.s * 0.5) @ f.M)[0]
    C = skin - norm(g + nskin) * r * depth
    B = eye_basis(g, roll)
    X, Y, Z = B[:, 0], B[:, 1], B[:, 2]
    kw = dict(mirror=True, bone='head', tag='lid', region=region)
    R2 = eye_basis(norm(g * 0.6 + nskin * 0.4), roll)
    Z2 = R2[:, 2]
    w, u, d = r * width, r * upper, r * lower
    # shallow orbital hollow following the face
    if socket:
        sc.ell(skin + Z2 * r * (1.3 - 0.45 * socket) + R2[:, 1] * r * 0.2, (r * 1.9, r * 1.4, r * 1.3), R=R2, k=r * 1.6, cut=True, **kw)
    if brow:
        sc.ell(C + Y * r * 1.3 - Z2 * r * (0.5 - brow), (r * 1.5, r * 0.6, r * 0.9), R=R2, k=r * 1.4, **kw)
    # flesh over the globe, kept inside the old skin envelope
    core = Sculpt('socket')
    core.include(sc)
    with sc.group(k=r * 1.2):
        sc.ell(C - Z * r * 0.1, (r * (1.25 + lid), r * (1.1 + lid), r * (1.05 + lid)), R=B, **kw)
        sc.include(core, inflate=lid * 0.6 * r, k=r * 0.5, cut='clip')
    # heavier upper lid
    sc.ell(C + Y * r * (upper + 0.45) + Z * r * 0.25, (r * 1.15, r * 0.5, r * 0.72), R=B, k=r * 0.8, **kw)
    if crease:
        pts = [C + X * r * q + Y * r * (upper + 0.75 - 0.35 * q * q) + Z * r * 0.5 for q in np.linspace(-1.0, 1.0, 7)]
        groove(sc, pts, [r * 0.04, r * crease, r * 0.04], k=r * 0.5, toward=-(Z + Y * 0.3), **kw)
    # almond opening cut through the lids; hidden where skin is too thick in front of the globe
    for hh, sgn in ((u, 1), (d, -1)):
        rad = (w * w + hh * hh) / (2 * hh)
        cc = C + Y * sgn * (hh - rad) + Z * r * 0.5
        with sc.group(k=r * sharp, cut=True):
            sc.ell(cc, (rad, rad, r * 1.25), R=B, **kw)
            sc.box(C + Z * r * 0.6 - Y * sgn * 0.04 * r + Y * sgn * r * 2, (w * 1.2, r * 2, r * 3), R=B, cut='clip', **kw)
    sc.ell(C, r * 0.98, k=r * 0.04, cut=True, **kw)
    Rw = f.M @ B
    return Eye(f.p(C), Rw, r * f.s, w * f.s, u * f.s, d * f.s, True, look)


def on_skin(sc, pts, origin=None, toward=None, reach=25.0):
    """Project points (active frame) to the surface by ray casting. Rays come from outside toward
    `origin`, or travel along `toward`. Returns (points, normals) in the active frame."""
    f = sc.frame
    P = np.asarray(pts, float).reshape(-1, 3)
    if toward is not None:
        D = np.broadcast_to(norm(toward), P.shape)
    elif origin is not None:
        D = norm(v3(origin) - P)
    else:
        W = sc.project(f.p(P))
        return f.local(W), norm(sc.grad(W) @ f.M)
    W, ok = sc.raycast(f.p(P - D * reach), norm(f.d(D)))
    if not ok.all():
        W[~ok] = sc.project(f.p(P[~ok]))
    return f.local(W), norm(sc.grad(W) @ f.M)


def _radii(r, n):
    r = [r * 0.35, r, r, r * 0.35] if np.isscalar(r) else list(r)
    return np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(r)), r)


def groove(sc, pts, r, k=None, lift=0.2, origin=None, toward=None, **kw):
    """Carve a line along the skin. lift (fraction of r) moves the cutter outward."""
    L, N = on_skin(sc, pts, origin, toward)
    rr = _radii(r, len(L))
    return sc.tube(L + N * rr[:, None] * lift, rr, k=rr.max() if k is None else k, cut=True, **kw)


def ridge(sc, pts, r, k=None, sink=0.4, origin=None, toward=None, **kw):
    """Raise a soft ridge along the skin."""
    L, N = on_skin(sc, pts, origin, toward)
    rr = _radii(r, len(L))
    return sc.tube(L - N * rr[:, None] * sink, rr, k=rr.max() * 1.5 if k is None else k, **kw)


@dataclass
class Jaw:
    frame: object
    hinge: np.ndarray
    corner: np.ndarray      # local, x > 0
    tip: np.ndarray
    lip: np.ndarray         # corner to front
    reach: float
    name: str = 'jaw'
    parent: str = 'head'
    seam: np.ndarray = field(default=None, repr=False)
    loose: np.ndarray = field(default=None, repr=False)
    seam_v: np.ndarray = field(default=None, repr=False)
    _fixed: np.ndarray = field(default=None, repr=False)
    _side: np.ndarray = field(default=None, repr=False)
    _w: np.ndarray = field(default=None, repr=False)

    def plane(self, L):
        """Signed height (local units) above the mouth plane."""
        t = (L[..., 2] - self.corner[2]) / (self.tip[2] - self.corner[2])
        return L[..., 1] - (self.corner[1] + (self.tip[1] - self.corner[1]) * t)

    def _near(self, L):
        return (np.abs(L[:, 0]) < self.corner[0] * 1.6 + self.reach * 0.3) & (self.plane(L) > -self.reach * 1.5) & (self.plane(L) < self.reach)

    def weight(self, P):
        """0..1 share of the jaw bone for kart-space points."""
        L = self.frame.local(np.reshape(P, (-1, 3)))
        h = self.plane(L)
        span = max(self.corner[2] - self.hinge[2], 1e-6)
        fwd = np.clip((L[:, 2] - self.hinge[2]) / span, 0, 1)
        fwd = fwd * fwd * (3 - 2 * fwd)
        # the split is crisp ahead of the corner and soft through the cheek
        soft = self.reach * (0.02 + 0.5 * (1 - fwd))
        below = np.clip(0.5 - h / (2 * soft), 0, 1)
        under = np.clip((h + self.reach * 1.5) / (self.reach * 0.6), 0, 1)
        lat = np.clip(1 - (np.abs(L[:, 0]) - self.corner[0] * 1.6) / (self.reach * 0.5), 0, 1)
        return below * fwd * under * lat

    def lip_mask(self, tx, width):
        """Soft line along the mouth, `width` in local units."""
        L = tx.local(self.frame)
        ahead = np.clip((L[:, 2] - self.corner[2]) / (width * 3), 0, 1)
        return np.clip(1 - np.abs(self.plane(L)) / width, 0, 1) * ahead * self._near(L)

    def split(self, m):
        """Open the lip seam of a mesh: snap the boundary onto the mouth plane and part it."""
        L = self.frame.local(m.v)
        near = self._near(L)
        C = L[m.f].mean(1)
        low = near[m.f].all(1) & (self.plane(C) < 0) & (C[:, 2] > self.hinge[2])
        F, U = m.f[low], m.f[~low]
        on_low = np.zeros(len(L), bool); on_low[F] = True
        on_up = np.zeros(len(L), bool); on_up[U] = True
        seam = np.nonzero(on_low & on_up & near & (L[:, 2] > self.corner[2]))[0]
        if not len(seam):
            return m
        out = m.copy()
        Ls = L[seam].copy(); Ls[:, 1] -= self.plane(Ls)
        out.v[seam] = self.frame.p(Ls)
        is_seam = np.zeros(len(L), bool); is_seam[seam] = True
        E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
        upper = set(map(tuple, np.concatenate([U[:, [1, 0]], U[:, [2, 1]], U[:, [0, 2]]])))
        self.seam = np.array([e for e in E if (is_seam[e[0]] or is_seam[e[1]]) and tuple(e) in upper]).reshape(-1, 2)
        self.loose = is_seam[self.seam].ravel().astype(float)
        self.seam_v = out.v.copy()
        dup = np.full(len(L), -1); dup[seam] = len(L) + np.arange(len(seam))
        out.v = np.vstack([out.v, out.v[seam]])
        out.n = np.vstack([out.n, out.n[seam]])
        out.attrs = {k: np.vstack([a, a[seam]]) for k, a in out.attrs.items()}
        out.f[low] = np.where(is_seam[F], dup[F], F)
        # side of every vertex ahead of the corner, so weights follow the cut exactly
        side = np.r_[np.where(on_low & ~on_up, 1.0, 0.0), np.ones(len(seam))]
        Lo = self.frame.local(out.v)
        self._fixed = (Lo[:, 2] > self.corner[2]) & self._near(Lo)
        self._side = side
        return out

    def add(self, cr, color='#4a2624', tongue='#8e5452', name='mouth', budget=400):
        """Line the inside of the mouth with an upper and a lower web."""
        def make(l):
            E = self.seam
            if E is None or not len(E):
                return None
            V = self.seam_v[E].reshape(-1, 3)
            L = self.frame.local(V)
            mid = L.copy(); mid[:, 0] *= -0.05
            rim = L.copy(); rim[:, 0] *= 0.97
            P = np.vstack([self.frame.p(rim), self.frame.p(mid)])
            n, k = len(E), 2 * len(E)
            i = np.arange(n) * 2
            q = np.concatenate([np.c_[i + 1, i, i + k], np.c_[i + 1, i + k, i + 1 + k]])
            up = self.frame.d((0, 1, 0))
            ms = []
            for side, sgn in ((0, 1), (1, -1)):
                uv = np.c_[np.r_[np.full(k, 0.05), np.full(k, 0.95)], 0.25 + 0.5 * side + np.tile([-0.2, 0.2], k)]
                ms.append(Mesh(P.copy(), q if side == 0 else q[:, ::-1].copy(), np.tile(up * sgn, (2 * k, 1)), uv))
            # back wall of the throat, stretched between the jaws
            back = L[np.argsort(L[:, 2])[:1]][0]
            w = np.interp(back[2], self.lip[:, 2], self.lip[:, 0]) * 0.9
            z0 = back[2]
            Q = self.frame.p([[-w, back[1], z0], [w, back[1], z0], [-w, back[1], z0], [w, back[1], z0]])
            ms.append(Mesh(Q, np.array([[0, 2, 1], [1, 2, 3], [0, 1, 2], [1, 3, 2]]), np.tile(self.frame.d((0, 0, 1)), (4, 1)),
                           np.array([[0.1, 0.6], [0.3, 0.6], [0.1, 0.9], [0.3, 0.9]])))
            lo = np.tile(self.loose, 2)
            self._w = np.r_[lo, lo * 0, 0, 0, 1, 1]
            return merge(ms)

        def weights(V):
            W = np.zeros((len(V), len(cr.skel.bones)))
            W[:, cr.skel.index(self.name)] = self._w; W[:, cr.skel.index(self.parent)] = 1 - self._w
            return W

        def paint(tx):
            tx.fill(color, rough=0.4, gloss=0.5)
            tx.paint(tongue, ((tx.uv[:, 1] < 0.5) & (tx.uv[:, 0] > 0.4)).astype(float))
            tx.occl[:] = 0.6 - 0.3 * tx.uv[:, 0]
        return cr.add_mesh(name, make, paint, tile=(16, 16), bone=weights, lods=(0,), ao=0, late=budget)


def jaw(cr, sc, hinge, lip, *, open=0.25, reach=None, front=None, name='jaw', parent='head'):
    """Give the head in sculpt `sc` (active anatomical frame) a hinged lower jaw.

    hinge: pivot. lip: right-side mouth line from front to corner, as returned by on_skin.
    open: radians at full drive. reach: depth of the jaw below the mouth line.
    The first sculpt's mesh is parted along the lips and weighted to bone `jaw`.
    Call `jaw.add(cr)` afterwards to line the mouth.
    """
    f = sc.frame
    hinge, lip = v3(hinge), np.asarray(lip, float)
    corner, tip = lip[-1], lip[0] if front is None else v3(front)
    J = Jaw(f, hinge, corner, tip, lip[::-1], reach or (tip[2] - hinge[2]) * 0.4, name, parent)
    cr.bone(name, parent, f.p(hinge * [0, 1, 1]), tip=f.p(tip * [0, 1, 1]))
    cr.rig(name, axis=tuple(norm(f.d((1, 0, 0)))), angle=-float(open))

    def weigh(part, V, W):
        if part is not cr.parts[0]:
            return W
        pi, ji = cr.skel.index(parent), cr.skel.index(name)
        w = J.weight(V)
        if J._fixed is not None and len(J._fixed) == len(V):
            w = np.where(J._fixed, J._side, w)
        moved = W[:, pi] * w
        W = W.copy(); W[:, pi] -= moved; W[:, ji] += moved
        return W
    cr.weighers.append(weigh)
    cr.splitters.append(J.split)
    return J
