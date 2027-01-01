"""Picnic blankets, food and bags laid on the grass, and a park bench on its paving. Blankets and food take their texture from one generated overhead sheet."""
import numpy as np, cv2
from PIL import Image
import shared  # noqa: F401
from limbs import tube
from poses import box, rx, ry
import raster3d as R


def cut(path):
    """Eight crops of the 4 x 2 sheet: four blankets, then four dishes."""
    im = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    H, W = im.shape[:2]; out = []
    for j in range(2):
        for i in range(4):
            c = im[j * H // 2:(j + 1) * H // 2, i * W // 4:(i + 1) * W // 4]
            m = (c[..., 1] - np.maximum(c[..., 0], c[..., 2])) < 40
            ys, xs = np.nonzero(cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)))
            c = c[ys.min() + 4:ys.max() - 4, xs.min() + 4:xs.max() - 4].copy()
            if j:
                # Outside the dish, repeat its rim.
                h, w = c.shape[:2]; yy, xx = np.mgrid[0:h, 0:w]
                u, v = (xx + 0.5) / w * 2 - 1, (yy + 0.5) / h * 2 - 1; d = np.hypot(u, v)
                if i:
                    s = np.minimum(1, 0.94 / np.maximum(d, 1e-3))
                    c = cv2.remap(c, ((u * s + 1) / 2 * w).astype(np.float32), ((v * s + 1) / 2 * h).astype(np.float32), cv2.INTER_LINEAR)
            g = c.mean(2, keepdims=True)
            c = (g + (c - g) * 0.68) * 0.72
            size = (256, 224) if j == 0 else (96, 96)
            out.append(cv2.resize(np.clip(c, 0, 255).astype(np.uint8), size, interpolation=cv2.INTER_AREA))
    return out + surfaces()


WICKER, CANVAS, WOOD, PAVE, DENIM, OLIVE, RUST = range(8, 15)


def surfaces():
    """Woven, grained and paved surfaces for the props, drawn from noise."""
    r = np.random.default_rng(5)

    def noise(h, w, sy, sx=None):
        n = cv2.GaussianBlur(r.standard_normal((h, w)).astype(np.float32), (0, 0), sigmaX=sx or sy, sigmaY=sy, borderType=cv2.BORDER_REFLECT)
        return n / (n.std() + 1e-6)

    def tint(v, col): return np.clip(v[..., None] * np.array(col, np.float32), 0, 255).astype(np.uint8)
    yy, xx = np.mgrid[0:128, 0:128].astype(np.float32)
    # Wicker: strands over and under upright stakes.
    row, colm = (yy // 8).astype(int), (xx // 16).astype(int)
    over = (row + colm) % 2
    strand = np.sin((yy % 8) / 8 * np.pi) ** 0.7
    along = 0.75 + 0.25 * np.sin((xx % 16) / 16 * np.pi)
    wicker = (0.45 + 0.55 * strand) * np.where(over, along * 1.1, 0.72) * (1 + 0.06 * noise(128, 128, 3))
    weave = 1 + 0.05 * noise(128, 128, 0.8) + 0.04 * noise(128, 128, 6) + 0.03 * np.sin(xx * 1.6) * np.sin(yy * 1.6)
    seam = np.where((np.abs(yy - 20) < 1.5) | (np.abs(xx - 64) < 1.2), 0.78, 1.0)
    cloth_ = weave * seam
    # Timber: long grain with a few darker streaks.
    gy, gx = np.mgrid[0:64, 0:256].astype(np.float32)
    grain = 1 + 0.1 * noise(64, 256, 0.8, 24) + 0.08 * noise(64, 256, 4, 40) + 0.04 * noise(64, 256, 1)
    grain *= 0.82 + 0.18 * np.minimum(1, np.minimum(gy, 63 - gy) / 6)
    # Paving: worn concrete slabs.
    py, px = np.mgrid[0:192, 0:256].astype(np.float32)
    slab = r.uniform(0.94, 1.05, (4, 6))[(py // 48).astype(int), (px // 48).astype(int)]
    joint = np.where(((py % 48) < 2) | ((px % 48) < 2), 0.75, 1.0)
    pave = slab * joint * (1 + 0.05 * noise(192, 256, 0.8) + 0.06 * noise(192, 256, 10))
    return [tint(wicker, (150, 112, 72)), tint(cloth_, (160, 150, 132)), tint(grain, (128, 96, 68)), tint(pave, (104, 101, 96)),
            tint(cloth_, (62, 76, 98)), tint(cloth_, (92, 98, 72)), tint(cloth_, (112, 76, 62))]


class Kit:
    """Collects meshes whose colour is an (r, g, b) swatch or ('img', index) with uvs in 0..1."""
    def __init__(s): s.parts = []

    def add(s, V, T, col, uv=None, N=None, far=True, ao=1.0, near=True):
        V = np.asarray(V, float); T = np.asarray(T)
        s.parts.append(dict(V=V, T=T, col=col, uv=uv, N=R.normals(V, T) if N is None else N, far=far, near=near, ao=np.broadcast_to(ao, len(V))))

    def solid(s, mesh, col, far=False, near=True): s.add(*mesh, col, far=far, near=near)

    def skin(s, mesh, img, far=False, near=True, ao=1.0):
        V, T, uv = mesh; s.add(V, T, ('img', img), uv, far=far, near=near, ao=ao)


def outward(V, T):
    o = V.mean(0)
    return T[:, ::-1] if np.einsum('ij,ij->i', V[T[:, 0]] - o, np.cross(V[T[:, 1]] - o, V[T[:, 2]] - o)).sum() < 0 else T


def loft(rings, c, Rm=np.eye(3), n=12, boxy=2.0, sag=0.0):
    """A closed, textured body through rings (y, half x, half z[, z shift]). `boxy` squares its section."""
    a = np.linspace(0, 2 * np.pi, n + 1)
    ca, sa = np.cos(a), np.sin(a); e = 2 / boxy
    sx, sz = np.sign(ca) * np.abs(ca) ** e, np.sign(sa) * np.abs(sa) ** e
    V, uv, T = [], [], []
    m = len(rings)
    for j, q in enumerate(rings):
        y, hx, hz = q[:3]; dz = q[3] if len(q) > 3 else 0
        wob = 1 + sag * np.sin(a * 3 + j * 1.3)
        for i in range(n + 1):
            V.append([sx[i] * hx * wob[i], y, sz[i] * hz * wob[i] + dz]); uv.append([abs(i / n * 2 - 1), 1 - j / (m - 1)])
    for j in range(m - 1):
        for i in range(n):
            p = j * (n + 1) + i; T += [[p, p + 1, p + n + 2], [p, p + n + 2, p + n + 1]]
    for j in (0, m - 1):
        q = rings[j]; k = len(V); V.append([0, q[0], q[3] if len(q) > 3 else 0]); uv.append([0.5, 0.5])
        for i in range(n): T.append([k, j * (n + 1) + i, j * (n + 1) + i + 1])
    V = np.array(V, float); T = outward(V, np.array(T))
    return V @ Rm.T + c, T, np.array(uv, float)


def plank(c, half, Rm=np.eye(3), shift=0.0):
    """A board whose grain runs along x."""
    V, T = crate(np.zeros(3), half)
    h = np.array(half)
    uv = np.c_[(V[:, 0] / h[0] * 0.4 + 0.5 + shift * 0.1), np.clip(0.5 + 0.45 * (V[:, 1] / h[1] * 0.5 + V[:, 2] / h[2] * 0.5), 0, 1)]
    return V @ Rm.T + c, T, uv


def up(V, T):
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    return np.where((fn[:, 1] < 0)[:, None], T[:, ::-1], T)


# Height of the cloth; the shader keeps the lawn's blades from poking through it.
TOP = 0.025


def cloth(K, w, d, img, r, n=8):
    rim = 0.08 / max(w, d)
    q = np.r_[0, np.linspace(rim, 1 - rim, n), 1]; n += 2
    u, v = np.meshgrid(q, q)
    ph = r.uniform(0, 6, 3)
    h = TOP + 0.006 * np.sin(u * 9 + ph[0]) * np.sin(v * 7 + ph[1]) + 0.005 * np.sin((u + v) * 5 + ph[2])
    edge = np.minimum.reduce([u, 1 - u, v, 1 - v]) < 1e-6
    h = np.where(edge, 0.004, h)
    # Cloth lies unevenly, with a few creases and one corner turned in.
    h = h + np.where(edge, 0, 0.012 * np.maximum(0, np.sin(u * 13 + v * 5 + ph[1])) ** 4)
    wx = 0.03 * np.sin(v * 7 + ph[0]) * (np.abs(u - 0.5) * 2) ** 3; wz = 0.03 * np.sin(u * 6 + ph[2]) * (np.abs(v - 0.5) * 2) ** 3
    fold = np.maximum(0, u + v - 1.82) * 0.5
    u2, v2 = u - fold, v - fold
    V = np.c_[((u2 - 0.5) * w + wx).ravel(), h.ravel(), ((v2 - 0.5) * d + wz).ravel()]
    T = []
    for j in range(n - 1):
        for i in range(n - 1):
            a = j * n + i; T += [[a, a + 1, a + n + 1], [a, a + n + 1, a + n]]
    T = up(V, np.array(T))
    K.add(V, T, ('img', img), np.c_[u.ravel(), v.ravel()], ao=np.where(edge.ravel(), 0.7, 1.0))
    K.parts[-1]['cloth'] = 0.8


def dish(K, c, rad, img, h=0.03, n=12, rim=(0.72, 0.7, 0.66)):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False); ring = np.c_[np.cos(a), np.sin(a)]
    P = np.vstack([[0, 0], ring * 0.6, ring])
    y = np.r_[h + 0.02, np.full(n, h + 0.012), np.full(n, h)]
    V = np.c_[P[:, 0] * rad, y, P[:, 1] * rad] + c
    T = [[0, 1 + i, 1 + (i + 1) % n] for i in range(n)]
    for i in range(n):
        p, q = 1 + i, 1 + (i + 1) % n; T += [[p, p + n, q + n], [p, q + n, q]]
    K.add(V, up(V, np.array(T)), ('img', img), P * 0.48 + 0.5)
    K.solid(tube([c, c + [0, h, 0]], [rad * 0.85, rad], [rad * 0.85, rad], np.array([1.0, 0, 0]), n), rim)


def can(K, c, col, h=0.2, r=0.033):
    """A bottle with a shoulder, a neck and a cap."""
    ax = np.array([1.0, 0, 0])
    K.solid(tube([c, c + [0, h * 0.62, 0], c + [0, h * 0.8, 0], c + [0, h * 0.92, 0]], [r, r, r * 0.45, r * 0.42], [r, r, r * 0.45, r * 0.42], ax, 7), col)
    K.solid(tube([c + [0, h * 0.92, 0], c + [0, h, 0]], [r * 0.48] * 2, [r * 0.48] * 2, ax, 6), (0.25, 0.3, 0.4))


def crate(c, half, R=np.eye(3)):
    """A box with a vertex per face corner, so its faces shade flat."""
    V, T = box(np.zeros(3), half)
    V = V[T.reshape(-1)]
    return V @ R.T + c, np.arange(len(V)).reshape(-1, 3)


def strap(K, pts, across, col, w=0.014, t=0.005):
    K.solid(tube(pts, [w] * len(pts), [t] * len(pts), np.asarray(across, float), 4), col)


def bag(K, c, col, yaw, s=1.0, kind=0):
    """A slouched canvas tote, a soft cooler bag or a rucksack."""
    Rm = ry(yaw); at = lambda x, y, z: c + Rm @ (np.array([x, y, z]) * s)
    L = lambda rings, **kw: loft([(q[0] * s, q[1] * s, q[2] * s, *([q[3] * s] if len(q) > 3 else [])) for q in rings], c, Rm, **kw)
    img = [DENIM, OLIVE, RUST][int(sum(col) * 10) % 3]
    dark = (0.16, 0.16, 0.17)
    if kind == 0:
        body = [(0, 0.15, 0.07), (0.03, 0.17, 0.09), (0.14, 0.175, 0.085), (0.26, 0.18, 0.05, 0.01), (0.29, 0.17, 0.03, 0.015)]
        K.skin(L(body, boxy=3.5, sag=0.06), CANVAS)
        K.solid(L(body[::2], n=6, boxy=3)[:2], (0.62, 0.58, 0.5), True, False)
        for z in (-1, 1):
            strap(K, [at(0.09 * np.cos(t), 0.25 + 0.13 * np.sin(t), z * (0.06 - 0.03 * np.sin(t))) for t in np.linspace(0, np.pi, 6)], Rm @ [0, 0, 1.0], (0.3, 0.24, 0.18))
    elif kind == 1:
        body = [(0, 0.16, 0.1), (0.03, 0.18, 0.12), (0.16, 0.18, 0.12), (0.21, 0.16, 0.1), (0.23, 0.1, 0.06)]
        K.skin(L(body, boxy=4, sag=0.03), img)
        K.solid(L(body[::2], n=6, boxy=3)[:2], (0.3, 0.34, 0.36), True, False)
        K.solid(L([(0.155, 0.184, 0.124), (0.17, 0.182, 0.122)], boxy=4)[:2], dark)
        strap(K, [at(0.17 * np.cos(t), 0.12 + 0.2 * np.sin(t), 0) for t in np.linspace(0, np.pi, 7)], Rm @ [0, 0, 1.0], dark, 0.016)
    else:
        # A rucksack standing upright, leaning back a little.
        s *= 0.85; Rm = Rm @ rx(-0.18)
        body = [(0, 0.11, 0.07), (0.04, 0.15, 0.1), (0.2, 0.155, 0.1), (0.32, 0.135, 0.085, -0.01), (0.4, 0.09, 0.06, -0.02), (0.43, 0.04, 0.03, -0.02)]
        K.skin(L(body, boxy=2.8), img)
        K.solid(L(body[::2] + [body[-1]], n=6)[:2], (0.3, 0.32, 0.32), True, False)
        K.skin(L([(0.04, 0.08, 0.02, 0.09), (0.07, 0.1, 0.045, 0.1), (0.17, 0.1, 0.045, 0.1), (0.21, 0.07, 0.02, 0.09)], n=8, boxy=3), img, ao=0.85)
        for x in (-0.07, 0.07):
            strap(K, [at(x, y, z) for y, z in ((0.36, -0.07), (0.28, -0.14), (0.14, -0.14), (0.05, -0.09))], Rm @ [1.0, 0, 0], dark, 0.022, 0.008)


def basket(K, c, yaw):
    """A round wicker basket with a cloth over its rim."""
    Rm = ry(yaw)
    body = [(0, 0.15, 0.11), (0.02, 0.17, 0.125), (0.18, 0.2, 0.15), (0.2, 0.205, 0.155), (0.205, 0.18, 0.13), (0.17, 0.17, 0.12)]
    K.skin(loft(body, c, Rm, n=14, boxy=2.6), WICKER)
    K.solid(loft(body[:4:3], c, Rm, n=8, boxy=2.6)[:2], (0.5, 0.38, 0.25), True, False)
    K.skin(loft([(0.17, 0.18, 0.13), (0.22, 0.15, 0.1), (0.25, 0.07, 0.05)], c, Rm, n=10, sag=0.12), CANVAS)
    pts = [c + Rm @ [0.19 * np.cos(t), 0.19 + 0.17 * np.sin(t), 0] for t in np.linspace(0, np.pi, 8)]
    K.solid(tube(pts, [0.012] * 8, [0.012] * 8, Rm @ np.array([0, 0, 1.0]), 4), (0.42, 0.31, 0.2))


SEAT = 0.42
# How far the paving under a bench reaches toward the path.
APRON = 1.3


def seat(K, seat_y=SEAT):
    """A slatted timber park bench facing +Z, on paving that meets the path."""
    iron = (0.13, 0.14, 0.14)
    x0, z0, z1 = 1.15, -0.55, APRON
    rows = [(z0, 0.025, 0.8), (0.1, 0.025, 0.85), (0.75, 0.025, 1.0), (z1, 0.025, 1.0)]
    V = np.array([[x, y, z] for z, y, _ in rows for x in (-x0, x0)])
    T = np.array([t for i in range(0, 6, 2) for t in ([i, i + 1, i + 3], [i, i + 3, i + 2])])
    K.add(V, up(V, T), ('img', PAVE), np.c_[(V[:, 0] + x0) / (2 * x0), (V[:, 2] - z0) / (z1 - z0)], ao=np.repeat([q[2] for q in rows], 2))
    K.parts[-1]['cloth'] = 0.3
    # A kerb around the slab.
    for a, b in ((0, 1), (1, 7), (6, 0), (7, 6)):
        W = np.array([V[a], V[b], V[b] - [0, 0.2, 0], V[a] - [0, 0.2, 0]])
        mid = W.mean(0) - [0, 0, (z0 + z1) / 2]; T = np.array([[0, 1, 2], [0, 2, 3]])
        if np.cross(W[1] - W[0], W[2] - W[0]) @ mid < 0: T = T[:, ::-1]
        K.add(W, T, (0.33, 0.32, 0.3), far=False)
    for i in range(4): K.skin(plank(np.array([0, seat_y - 0.02, 0.13 - i * 0.11]), (0.9, 0.02, 0.045), shift=i % 3 - 1), WOOD)
    lean = rx(-0.25)
    for i in range(3): K.skin(plank(np.array([0, seat_y + 0.14 + i * 0.12, -0.3 - i * 0.03]), (0.9, 0.045, 0.018), lean, i - 1), WOOD, ao=0.92)
    K.solid(crate(np.array([0, seat_y - 0.02, -0.035]), (0.9, 0.02, 0.2), np.eye(3)), (0.45, 0.34, 0.24), True, False)
    K.solid(crate(np.array([0, seat_y + 0.26, -0.33]), (0.9, 0.17, 0.02), lean), (0.42, 0.32, 0.23), True, False)
    for x in (-0.75, 0.75):
        # A cast frame: front leg rising to an armrest, back leg carrying the backrest.
        side = np.array([1.0, 0, 0])
        bar = lambda pts, w=0.022, far=False: K.solid(tube([[x, y, z] for y, z in pts], [w] * len(pts), [w] * len(pts), side, 4), iron, far)
        bar([(0.02, 0.17), (0.3, 0.14), (seat_y + 0.2, 0.15)], far=True)
        bar([(0.02, -0.3), (seat_y - 0.06, -0.22), (seat_y + 0.12, -0.33), (seat_y + 0.42, -0.4)], far=True)
        bar([(seat_y - 0.06, 0.16), (seat_y - 0.06, -0.24)], 0.02)
        bar([(seat_y + 0.2, 0.2), (seat_y + 0.21, 0.0), (seat_y + 0.19, -0.34)], 0.02)


BAGS = [(0.8, 0.75, 0.64), (0.3, 0.4, 0.55), (0.62, 0.48, 0.34), (0.5, 0.5, 0.52), (0.66, 0.36, 0.3)]
DRINKS = [(0.55, 0.64, 0.7), (0.55, 0.28, 0.2), (0.7, 0.58, 0.32), (0.36, 0.48, 0.36)]


def build(path):
    """Returns the crops and [(name, kind, Kit)]."""
    imgs = cut(path); out = []
    r = np.random.default_rng(7)
    pick = lambda l: l[int(r.integers(len(l)))]
    top = TOP + 0.005
    for i in range(6):
        K = Kit(); cloth(K, 2.3, 2.0, i % 4, r)
        n = 2 + i % 2
        for j in range(n):
            a = j * 2 * np.pi / n + r.uniform(0, 1)
            dish(K, np.array([0.2 * np.cos(a), top, 0.17 * np.sin(a)]), 0.14, 4 + (i + j) % 4)
        for j in range(3):
            a = r.uniform(0, 6.3); can(K, np.array([0.42 * np.cos(a), top, 0.36 * np.sin(a)]), pick(DRINKS), r.uniform(0.12, 0.22))
        # Belongings sit close by, on or beside the cloth.
        corner = np.array([1.3, 0.01, -0.6 if i % 2 else 0.55])
        if i % 3 == 1: basket(K, corner, r.uniform(0, 3))
        else: bag(K, corner, pick(BAGS), r.uniform(0, 3), 1.0, (i // 3) * 2 % 3)
        if i % 2 == 0: bag(K, np.array([-1.32, 0.02, 0.5 * (1 if i % 4 else -1)]), pick(BAGS), r.uniform(0, 3), 1.0, 1 + (i // 2) % 2)
        out.append((f'picnic{i}', 'picnic', K))
    for i in range(3):
        # A mat for one or two, its long side along z.
        K = Kit(); cloth(K, 1.5, 2.0, (i + 1) % 4, r, 5)
        bag(K, np.array([1.0, 0.02, -0.3]), pick(BAGS), r.uniform(0, 3), 0.9, i % 3)
        can(K, np.array([-0.62, top, 0.1]), pick(DRINKS))
        out.append((f'mat{i}', 'mat', K))
    for i in range(3):
        K = Kit(); bag(K, np.array([0, 0.02, 0]), BAGS[i * 2], 0.4, 1.0, i); can(K, np.array([0.3, 0.02, 0.05]), DRINKS[i])
        out.append((f'bag{i}', 'bag', K))
    K = Kit(); seat(K); out.append(('seat0', 'seat', K))
    return imgs, out
