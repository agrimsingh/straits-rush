"""Garments: offset shells over the body tubes with ease, gravity drape, sculpted folds and turned hems."""
import numpy as np
from core import *
from body import Tube, cut, rows_for, recols, sweep, SX, SY, SZ, HX, ring_dirs

BASE = '#a8a8a8'   # neutral albedo baked under every cloth tint


def hang(t, fall=0.15, start=0):
    """Gravity drape: below a bulge the cloth falls nearly straight instead of following the body in."""
    R = t.R.copy()
    dy = np.r_[0, np.abs(np.diff(t.C[:, :, 1].mean(1)))]
    for i in range(max(start, 1), len(R)):
        R[i] = np.maximum(R[i], R[i - 1] - fall * dy[i])
    t.R = R
    return t


def bridge(t, s=6):
    """Cloth spans hollows: smooth around the ring but never sink inside."""
    R0 = t.R
    R = R0
    for _ in range(3):
        R = np.maximum(blur(R, s, True), R0)
    t.R = blur(R, 1.5, True)
    return t


def coords(t):
    """Metric coordinates on the tube: arc length around (from the front) and down."""
    P = t.P
    r = t.R.mean()
    a = (np.angle(np.exp(1j * t.th)))[None] * np.ones_like(t.R)
    u = (t.th - t.th[len(t.th) // 2])[None] * r * np.ones_like(t.R)
    v = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))][:, None] * np.ones_like(t.R)
    return u, v, a


class Folds:
    """Accumulates sculpted creases in tube coordinates (metres)."""

    def __init__(self, t, seed=0):
        self.t = t
        self.rng = np.random.default_rng(seed)
        self.u, self.v, self.a = coords(t)
        self.circ = 2 * np.pi * t.R.mean()
        self.h = np.zeros_like(t.R)
        self.wob = noise(t.P, 0.08, 2, seed)

    def du(self, u0):
        return (self.u - u0 + self.circ / 2) % self.circ - self.circ / 2

    def crease(self, u0, v0, ang, L, w, amp, bend=0.0):
        """One fold centred at (u0, v0), running along angle `ang` (0 = around, pi/2 = down)."""
        x, y = self.du(u0), self.v - v0
        c, s = np.cos(ang), np.sin(ang)
        al = x * c + y * s; ac = -x * s + y * c - bend * al * al / L + 0.004 * self.wob
        env = np.clip(1 - (al / (L / 2)) ** 2, 0, 1) ** 1.5
        # asymmetric profile: soft ridge with a tighter valley beside it
        self.h += amp * env * (g(ac, 0, w) - 0.5 * g(ac, w * 1.6, w * 1.0))

    def scatter(self, n, v0, v1, ang, L, w, amp, jit=0.3, u=None):
        r = self.rng
        for _ in range(n):
            uc = r.uniform(-self.circ / 2, self.circ / 2) if u is None else r.uniform(*u)
            self.crease(uc, r.uniform(v0, v1), ang + r.normal(0, jit), L * r.uniform(0.6, 1.3), w * r.uniform(0.7, 1.3),
                        amp * r.uniform(0.5, 1.2), r.normal(0, 0.3))

    def drape(self, n, v0, v1, amp, w=0.02):
        """Vertical hanging folds that grow toward the hem."""
        r = self.rng
        grow = ss(v0, v1, self.v)
        for k in range(n):
            uc = -self.circ / 2 + (k + r.uniform(-0.3, 1.3)) * self.circ / n
            x = self.du(uc) - r.normal(0, 0.12) * (self.v - v0) - 0.015 * self.wob
            ww = w * r.uniform(0.6, 1.8)
            gr = ss(v0 + r.uniform(0, 0.4) * (v1 - v0), v1, self.v)
            self.h += amp * r.uniform(0.3, 1.5) * gr * (g(x, 0, ww) - 0.5 * g(x, ww * 1.8 * r.choice([-1, 1]), ww * 1.2))

    def crinkle(self, amp, size=0.05, stretch=(1, 1, 1), seed=0):
        self.h += amp * noise(self.t.P * np.array(stretch), size, 3, seed + 17)


def hem(t, depth=0.03, thick=0.003, n=8, top=False):
    """Turn the open end inward so the edge has thickness. Returns tube and count of added rows."""
    C = np.broadcast_to(t.C, t.D.shape)
    if top:
        C, D, R = C[::-1], t.D[::-1], t.R[::-1]
    else:
        D, R = t.D, t.R
    seg = np.linalg.norm(np.diff(C[:, 0], axis=0), axis=1).mean() + 1e-9
    back = np.linspace(0, depth / seg, n)
    idx = np.clip(len(R) - 1 - back, 0, len(R) - 1).astype(int)
    k = np.array([0.3, 1.0] + [1.0] * (n - 2))[:, None]
    inset = thick * k + np.linspace(0, 0.004, n)[:, None]
    C2 = np.concatenate([C, C[idx]]); D2 = np.concatenate([D, D[idx]]); R2 = np.concatenate([R, R[idx] - inset])
    if top:
        C2, D2, R2 = C2[::-1], D2[::-1], R2[::-1]
    return Tube(C2, D2, R2, t.th)


FABRIC = dict(cotton=(0.88, 0.0016, 0.00010), shirt=(0.78, 0.0012, 0.00008), twill=(0.85, 0.002, 0.00014),
              denim=(0.9, 0.0022, 0.00018), knit=(0.92, 0.003, 0.0002), drape=(0.8, 0.0015, 0.00006), wool=(0.86, 0.002, 0.0001))


def cloth_patch(t, w, tint, res, fabric='cotton', folds=None, hems=(0, 0), seed=0, col=BASE):
    rough, pitch, depth = FABRIC[fabric]
    P = t.P
    p = Patch(P, closed=True, inside=t.C, mat='cloth', tint=tint, w=w, res=res, col=srgb(col), rough=rough)
    H, W = t.R.shape
    u, v, a = coords(t)
    p.u, p.v, p.a, p.tube = u, v, a, t
    n1 = noise(P, 0.12, 3, seed); n2 = noise(P, 0.02, 2, seed + 1)
    # weave, kept above the texel size
    pitch = max(pitch, 0.004)
    if fabric in ('denim', 'twill'):
        wv = np.sin((u + v) * 2 * np.pi / pitch)
    else:
        wv = np.sin(u * 2 * np.pi / pitch) * np.sin(v * 2 * np.pi / pitch)
    slub = noise(np.stack([u * 0.15, v * 2.0, u * 0], -1), 0.01, 2, seed + 2)
    fine = noise(P, 0.006, 1, seed + 7)
    p.col *= (1 + 0.04 * n1 + 0.03 * n2 + 0.015 * wv + 0.03 * slub + 0.025 * fine)[..., None]
    p.rough = rough + 0.05 * n1 + 0.03 * n2
    # fine laundering creases, mostly across the cloth
    cr = noise(np.stack([u * 0.35 + v * 0.12, v * 1.3, u * 0 + 3.0], -1), 0.03, 3, seed + 5)
    cr = np.sign(cr) * np.abs(cr) ** 0.7 * np.clip(0.6 + noise(P, 0.15, 2, seed + 6), 0, 1.2)
    p.bump = depth * 0.7 * wv + depth * slub + 0.0005 * cr
    p.col *= (1 + 0.015 * cr)[..., None]
    if folds is not None:
        h = np.zeros_like(t.R); h[hems[0]:H - hems[1]] = folds
        cav = h - blur(h, 6, True)
        p.ao = np.clip(1 + 45 * np.minimum(cav, 0) + 12 * np.minimum(h, 0), 0.62, 1)
        p.col *= (1 + 6 * np.clip(h, -0.01, 0.01))[..., None]
    rows = []
    if hems[0]:
        p.ao[:hems[0]] = 0.85; rows += [hems[0] - 2, hems[0]]
    if hems[1]:
        p.ao[H - hems[1]:] = 0.4; p.col[H - hems[1] + 1:] *= 0.6; rows += [H - hems[1] - 1, H - hems[1] + 1]
    p.rows = rows
    p.soft = 1.5
    return p


def seam(p, d, along, width=0.0015, stitch=0.006, tone=1.0):
    """Stitched seam at signed distance d (m)."""
    groove = g(d, 0, width)
    p.bump = p.bump - 0.0006 * groove + 0.0003 * g(d, width * 2.5, width * 2)
    p.col *= (1 - 0.14 * groove + 0.04 * g(d, 0, 0.008))[..., None]
    if stitch:
        st = g(d, stitch, 0.0009) * (0.5 + 0.5 * np.sin(along * 2 * np.pi / 0.008))
        p.col *= (1 + (tone - 1 + 0.12) * st)[..., None]
        p.bump = p.bump + 0.0003 * st


def button(p, u0, v0, r=0.005):
    d = np.hypot(p.u - u0, p.v - v0)
    m = ss(r, r * 0.8, d)
    p.bump = p.bump + 0.003 * m - 0.0008 * g(d, r * 0.5, r * 0.2)
    p.col *= (1 + 0.3 * m - 0.4 * g(d, r * 1.15, r * 0.25))[..., None]
    p.ao = p.ao * (1 - 0.4 * g(d, r * 1.2, r * 0.35))
    p.rough = mix(p.rough, 0.35, m)


def rect_d(u, v, cu, cv, hu, hv):
    return np.maximum(np.abs(u - cu) - hu, np.abs(v - cv) - hv)
