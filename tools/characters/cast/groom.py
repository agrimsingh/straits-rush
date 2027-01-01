"""Hairstyles."""
import numpy as np
from lib import *
from head import to_game, to_local, u_of
from hair import Scalp, hairline, cards
from body import rigid, w_torso, dense

HC = np.array([0, 1.60, 0.005])
TAU_ = 2 * np.pi


def roots(sc, n, rng, k0=0.0, k1=0.97, pw=1.0):
    th = rng.uniform(-np.pi, np.pi, n)
    k = k0 + (k1 - k0) * rng.random(n) ** pw
    P, N = sc.pt(th, k)
    return th, k, P, N


def follow(H, root, flow, length, steps, height, rng, jitter=0.1):
    """Groom curves that stay inside a shell of `height(p, t)` mm above the skull."""
    n = len(root); ds = (length / steps)[:, None]
    jit = rng.normal(0, jitter, (n, 3))
    p = root.copy(); d = None; pts = []
    nrm = sdf_normal(H.base, p.astype(np.float32), 1.0)
    pts.append(p - nrm * 1.0)
    for i in range(steps):
        t = (i + 1) / steps
        w = flow(p, t) + jit
        w = norm(w - nrm * (w * nrm).sum(1, keepdims=True))
        d = w if d is None else norm(mix(d, w, 0.45))
        q = p + d * ds
        for _ in range(3):
            qf = q.astype(np.float32)
            dist = H.base(qf); nrm = sdf_normal(H.base, qf, 1.0)
            q = q + nrm * (height(q, t) - dist)[:, None]
        d = norm(q - p); p = q; pts.append(p)
    return np.stack(pts, 1)

def shorten(G, stop):
    """Resample each curve over its first `stop` steps."""
    n, K, _ = G.shape
    s = np.linspace(0, 1, K)[None] * stop[:, None]
    i0 = np.minimum(s.astype(int), K - 2); f = (s - i0)[..., None]
    rr = np.arange(n)[:, None]
    return G[rr, i0] * (1 - f) + G[rr, i0 + 1] * f


def ang_of(G):
    return np.abs(np.arctan2(G[..., 0], G[..., 2] + 5))


def short(H, spec, rng):
    line = hairline(**spec.get('line', {}))
    sc = Scalp(H, line)
    L = spec.get('len', 1.0); V = spec.get('vol', 1.0); sweep = spec.get('sweep', 1.0)
    fringe = spec.get('fringe', 0.0); fade = spec.get('fade', 0.0); back = spec.get('back', 0.0)

    def edge(p):
        """0 at the hairline .. 1 well inside."""
        return sm(-4, 30 + 40 * fade * sm(0.7, 1.3, ang_of(p)), p[..., 1] - line(ang_of(p)))

    def vol(p):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        return (3.0 - 1.5 * fade + 10 * sm(140, 205, y) + 4 * g(z, 55, 35) * sm(170, 200, y)) * V
    n = 1800
    th, k, P, N = roots(sc, n, rng, 0.06 + 0.1 * fade, 0.97, 1.3)
    k = np.where((np.abs(th) > 0.9) & (np.abs(th) < 2.0), np.maximum(k, 0.2), k); P, N = sc.pt(th, k)
    top = sm(140, 190, P[:, 1])
    length = (36 + 60 * top) * L * rng.uniform(0.75, 1.25, n) * (1 - 0.4 * fade * (1 - top))
    part = -30 * sweep
    lay = rng.uniform(0.6, 1.1, n)
    crown = np.array([10 * sweep, 205, -45.0])

    def flow(p, t):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        r = p - crown
        tp = sm(150, 190, y)[:, None]
        down = np.stack([r[:, 0] * 0.01, -np.ones_like(x), r[:, 2] * 0.012 - 0.25], -1)
        sd = (0.35 + 0.65 * np.tanh((x - part) * sweep / 15)) * sweep
        fwd = np.stack([1.0 * sd * (1 - 0.6 * fringe) * (1 - 0.6 * back), 0.1 - 0.9 * fringe * sm(50, 90, z) + 0 * x, 0.6 - 1.6 * back + 0 * x], -1)
        fwd = mix(norm(r * [1, 0, 1] + 1e-3), fwd, sm(-40, 10, z)[:, None])
        return norm(mix(down, fwd, tp))
    # strands rise from the root and settle back toward the scalp at the tip
    hgt = lambda q, t: 1.2 + vol(q) * lay * (0.35 + 0.65 * edge(q)) * (0.55 + 0.45 * np.sin(np.pi * min(1, 0.1 + 0.85 * t)) ** 0.8)
    G = follow(H, P, flow, length, 8, hgt, rng, 0.06)
    ang = ang_of(G)
    over_ = line(ang) + 12 + 14 * sm(0.8, 1.2, ang) * sm(2.2, 1.8, ang) - (30 * fringe * sm(1.0, 0.4, ang)) - rng.uniform(0, 12, (n, 1)) - G[..., 1]
    hit = (over_ > 0) & (np.arange(9)[None] > 1)
    stop = np.maximum(np.where(hit.any(1), hit.argmax(1), 8).astype(float), 3)
    G = shorten(G, stop)

    def shellv(th, k):
        Q, _ = sc.pt(th, k); return vol(Q) * 0.4
    # how close each strand's tip comes to the hairline
    tipd = G[:, -1, 1] - line(ang_of(G[:, -1]))
    return dict(line=line, shell=sc.shell(shellv, inset=0.14 + 0.12 * fade), G=to_game(G), width=0.017, segs=5, lay=lay, k=np.minimum(k * 1.5, (tipd - 5) / 120))


class Envelope:
    """Outer radius of the clothed torso per angle and height, for hair to rest on."""

    def __init__(self, pts):
        self.yb = np.linspace(1.1, 1.5, 41); self.na = 48
        pts = pts[(pts[:, 1] > 1.09) & (np.abs(pts[:, 0]) < 0.2)]
        a = np.arctan2(pts[:, 0], -(pts[:, 2] - 0.01)); r = np.hypot(pts[:, 0], pts[:, 2] - 0.01)
        E = np.zeros((41, self.na))
        np.maximum.at(E, (np.clip(np.round((pts[:, 1] - 1.1) / 0.01).astype(int), 0, 40), ((a + np.pi) / TAU_ * self.na).astype(int) % self.na), r)
        E = np.maximum.reduce([E, np.roll(E, 1, 1), np.roll(E, -1, 1), np.r_[E[1:], E[-1:]], np.r_[E[:1], E[:-1]]])
        E = np.maximum.accumulate(E[::-1], 0)[::-1]
        for _ in range(3):
            E = np.maximum(E, (E * 2 + np.roll(E, 1, 1) + np.roll(E, -1, 1)) / 4)
        self.E = E

    def r(self, y, a):
        i = np.clip(np.round((y - 1.1) / 0.01).astype(int), 0, 40)
        j = (((a + np.pi) % TAU_) / TAU_ * self.na).astype(int) % self.na
        return np.where(y > 1.5, 0, self.E[i, j])


def long(H, body, spec, rng, env=None):
    """Long hair: each guide runs over the scalp from the parting, then falls under gravity."""
    line = hairline(**{'front': 166, 'side': 105, 'nape': 45, 'recede': -6, **spec.get('line', {})})
    sc = Scalp(H, line)
    end = spec.get('end', 1.30); wave = spec.get('wave', 0.0); part = spec.get('part', 8.0)
    front = spec.get('front', 0.35)
    n, K, K1 = 640, 22, 9
    a_end = rng.uniform(1.15, TAU_ - 1.15, n)
    a_end = np.where(a_end > np.pi, a_end - TAU_, a_end)
    side = np.sign(a_end)
    lay = rng.uniform(0, 1, n)
    # locks: neighbouring guides share length and wave
    lock = np.floor((a_end + np.pi) * 7).astype(int)
    lr = rng.normal(0, 1, (60, 3))[lock]
    # roots along the parting, front to back
    q = np.clip((np.abs(a_end) - 1.15) / (np.pi - 1.15), 0, 1)
    el = mix(0.68, 2.3, q ** 0.8) + rng.normal(0, 0.05, n)
    xr = part + side * (1 + 10 * rng.random(n) ** 2)
    C0 = np.array([0, 125, -5.0])
    d0 = norm(np.stack([xr / 100, np.sin(el), np.cos(el)], -1))
    # some roots start lower on the side, under the top layer
    low = rng.random(n) < 0.2
    d1 = norm(np.stack([np.sin(a_end), np.full(n, -0.12) + 0.05 * lr[:, 2], np.cos(a_end)], -1))
    d0 = np.where(low[:, None], norm(mix(d0, d1, 0.5)), d0)
    lay = np.where(low, lay * 0.4, 0.3 + 0.7 * lay)
    G = np.zeros((n, K, 3))
    for i in range(K1):
        t = i / (K1 - 1)
        # swing sideways early so the front locks frame the face
        dm = norm(np.stack([side * 0.8, np.full(n, 0.75), mix(d0[:, 2], d1[:, 2], 0.5)], -1))
        dm = np.where((q > 0.6)[:, None] | low[:, None], norm(d0 + d1), dm)
        d = norm((1 - t) ** 2 * d0 + 2 * t * (1 - t) * dm + t * t * d1)
        P = march(H.base, C0, d, 0, 150, 40, 10).astype(float)
        N = sdf_normal(H.base, P.astype(np.float32), 1.5)
        lift = (5 + 5 * sm(0, 0.4, t) + 8 * lay * sm(0, 0.5, t) + 2 * lr[:, 1] * t)
        G[:, i] = P + N * lift[:, None]
    G = to_game(G)
    yend = end + 0.015 * lr[:, 0] + rng.normal(0, 0.012, n) + 0.03 * sm(1.5, 1.0, np.abs(a_end))
    p0 = G[:, K1 - 1].copy()
    yend = np.minimum(yend, p0[:, 1] - 0.06)
    infront = (np.abs(a_end) < 1.15 + front * 0.9)
    r0 = np.hypot(p0[:, 0], p0[:, 2] - 0.01)
    for i in range(K1, K):
        t = (i - K1 + 1) / (K - K1)
        y = mix(p0[:, 1], yend, t)
        tgt = np.where(infront, side * mix(0.95, 1.2, np.clip((np.abs(a_end) - 1.15) / 0.45, 0, 1)), side * np.maximum(np.abs(a_end), 2.1 + 0.3 * lay))
        a = mix(a_end, tgt, sm(1.57, 1.46, y)) if end < 1.45 else a_end
        # hair hugs in beside the neck, then rides over the shoulders
        hang = r0 * (1.04 - 0.12 * sm(1.57, 1.49, y) * (1 - lay * 0.6))
        need = np.minimum(env.r(y - 0.01, a), 0.16) + 0.01 + 0.014 * lay
        r = np.maximum(hang, need)
        r = r + wave * 0.006 * np.sin(t * 11 + lr[:, 2] * 3) * t
        a = a + wave * 0.05 * np.sin(t * 9 + lr[:, 1] * 3) * t
        G[:, i] = np.stack([r * np.sin(a), y, 0.01 - r * np.cos(a)], -1)
    for _ in range(4):
        G[:, 1:-1] = (G[:, :-2] + 2 * G[:, 1:-1] + G[:, 2:]) / 4
    return dict(line=line, shell=sc.shell(lambda th, k: 1.0 + 1.5 * k, inset=0.04), G=G, width=0.042, segs=12, long=True, lay=lay, k=np.ones(n), a=a_end, infront=infront)


def tied(H, spec, rng):
    """Hair drawn back to a ponytail or bun."""
    line = hairline(**{'front': 168, 'side': 112, 'nape': 50, 'recede': -4, **spec.get('line', {})})
    sc = Scalp(H, line)
    tie = np.array([0, spec.get('tie', 150.0), -100.0])
    n = 1200
    th, k, P, N = roots(sc, n, rng, 0.0, 0.97, 1.4)
    lay = rng.uniform(0.6, 1.1, n)
    dist = np.linalg.norm(P - tie, axis=1)
    G = follow(H, P, lambda p, t: norm(tie - p), np.minimum(dist * 1.1, 110) + 10, 8, lambda q, t: 1.0 + 4 * lay * sm(0, 0.3, t), rng, 0.04)
    G = to_game(G)
    c = to_game(tie + [0, 0, -8])
    m = 260
    bun = spec['type'] == 'bun'
    a = rng.uniform(0, TAU_, m); rr = np.sqrt(rng.random(m))
    t = np.linspace(0, 1, 9)[None]
    if bun:
        # strands wind around a knot
        ph = a[:, None] + t * 3.5; pol = 0.3 + t * 2.5
        R_ = 0.036 + 0.006 * rr[:, None]
        T = c + [0, 0, 0.022] + R_[..., None] * np.stack([np.sin(pol) * np.cos(ph), np.sin(pol) * np.sin(ph), -np.cos(pol) * 0.8 + 0 * ph], -1)
        T = T[:, ::-1]
    else:
        L = spec.get('tail', 0.22) * rng.uniform(0.8, 1.05, (m, 1))
        spread = 0.012 + 0.022 * np.sin(np.pi * np.minimum(t * 1.3, 1) * 0.85) 
        rad = spread * rr[:, None]
        T = np.stack([c[0] + rad * np.cos(a[:, None]), c[1] + 0.02 * np.sin(t * 3) - L * t ** 1.3,
                      c[2] + 0.05 * (1 - np.exp(-t * 5)) + rad * np.sin(a[:, None])], -1)
    return dict(line=line, shell=sc.shell(lambda th, k: 3 + 0 * k, inset=0.05), G=np.concatenate([G, T]), width=0.02, segs=6,
                lay=np.r_[lay, 0.6 + 0.5 * rr], k=np.r_[k, np.ones(m)], tail=np.r_[np.zeros(n), np.ones(m)], tie=c + [0, 0, 0.022], bun=bun)


def hair_weights(p):
    W = rigid(p, 4)
    k = sm(1.52, 1.40, p[:, 1])[:, None]
    T = np.zeros_like(W); T[:, 2] = 1
    return W * (1 - k) + T * k


def hair_cards(gr, n, segs, rng, wmul=1.0):
    G = gr['G']
    idx = rng.choice(len(G), min(n, len(G)), replace=False)
    idx = idx[np.argsort(gr['lay'][idx])]
    G = G[idx]
    lay = (gr['lay'][idx] - gr['lay'].min()) / np.ptp(gr['lay'])
    # dense clumps underneath, sparse wisps on top and along the hairline
    var = np.clip((lay * (2.2 if gr.get('long') else 3.2) + rng.normal(0, 0.6, len(G))).astype(int), 0, 3)
    var = np.where(gr['k'][idx] < 0.12, 3, np.where(gr['k'][idx] < 0.25, np.maximum(var, 2), var))
    width = gr['width'] * wmul * rng.uniform(0.8, 1.25, len(G))
    if gr.get('long'):
        # a few loose strands
        loose = rng.random(len(G)) < 0.05
        var[loose] = 3; width[loose] *= 0.6
        G = G.copy(); G[loose] += norm((G[loose] - [0, 0, 0.01]) * [1, 0, 1]) * (0.006 * np.linspace(0, 1, G.shape[1]))[None, :, None]
    if wmul > 1.5:
        var = np.minimum(var, 2 if wmul < 2 else 1)

    def outward(Q):
        c = np.where((Q[..., 1] < 1.52)[..., None], np.stack([0 * Q[..., 0], Q[..., 1], 0.01 + 0 * Q[..., 0]], -1), HC)
        if 'tail' in gr:
            tc = gr['tie'] if gr['bun'] else np.stack([0 * Q[..., 0], Q[..., 1], gr['tie'][2] + 0.03 + 0 * Q[..., 0]], -1)
            c = np.where((gr['tail'][idx] > 0)[:, None, None], tc, c)
        return Q - c
    m = cards(G, width, rng, outward, segs=segs, twist=0.05, var=var, taper=0.4 if gr.get('long') else 0.1)
    m.W = hair_weights(m.pos)
    if not gr.get('long') and 'tail' not in gr:
        m.nrm = norm(m.pos - HC)
    if 'tail' in gr and not gr['bun']:
        m.sway = sm(gr['tie'][1], gr['tie'][1] - 0.2, m.pos[:, 1]) * (m.pos[:, 2] > 0.1) * 0.6
    elif gr.get("long"):
        m.sway = sm(1.55, 1.3, m.pos[:, 1]) * 0.7
        m.helper = (35, sm(1.6, 1.5, m.pos[:, 1]) * 0.8)
        # both faces of the hanging locks can be seen
        T = m.tris
        m.tris = np.concatenate([m.tris, T[:, ::-1]])
    return m
