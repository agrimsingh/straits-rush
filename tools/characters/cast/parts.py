"""Turn draped garments and accessories into bakeable surfaces."""
import numpy as np
from lib import *
from body import *
from bake import Surf, upsample
from look import fabric, plain, over, seam, limb_skin

PI = np.pi


def creases(X, Y, ang, per, seed, where):
    """Fine, broken creases running across direction `ang`. X, Y in metres."""
    rng = np.random.default_rng(seed)
    ca, sa = np.cos(ang), np.sin(ang)
    a = X * ca + Y * sa; b = -X * sa + Y * ca
    o = rng.uniform(0, 50)
    q = np.stack([a * 6, b * 6, np.full_like(a, o)], -1)
    warp = (fbm(q, 2) - 0.5) * 5
    ph = a / per * TAU + warp + o
    ridge = (0.5 + 0.5 * np.sin(ph)) ** 3 - 0.3
    brk = sm(0.42, 0.62, noise3(np.stack([a / per * 0.5, b * 9, np.full_like(a, o + 9)], -1)))
    return ridge * brk * where


def warp_(P, seed):
    return (fbm(P * 4 + seed, 2) - 0.5) * 6


def folds(P, N, kind, v, u, seed, amt, size=(0.5, 0.5)):
    """Fine compression creases at the waist, elbows and underarms, and soft vertical drape."""
    X, Y = u * size[0], v * size[1]
    x, y = P[..., 0], P[..., 1]
    h = np.zeros(v.shape)
    if kind == 'sleeve':
        t = (SH[1] - y) / ARMLEN
        h += 0.0022 * creases(X, Y, 1.2, 0.03, seed, g(t, 0.55, 0.1))
        h += 0.0018 * creases(X, Y, 1.9, 0.025, seed + 1, g(t, 0.84, 0.06) + g(t, 0.25, 0.08))
    elif kind == 'leg':
        t = (0.9 - y) / LEGLEN
        h += 0.0025 * creases(X, Y, 1.3, 0.035, seed, g(t, 0.52, 0.08) + g(t, 0.93, 0.06))
        h += 0.002 * creases(X, Y, 0.9, 0.04, seed + 1, g(t, 0.15, 0.08))
        h += 0.0015 * creases(X, Y, 0.1, 0.09, seed + 2, sm(0.2, 0.5, t))
    elif kind == 'hips':
        h += 0.0015 * creases(X, Y, 1.0, 0.035, seed, sm(0.4, 0.9, v))
    else:
        ax = np.abs(x)
        h += 0.0022 * creases(X, Y, 1.45, 0.035, seed, g(y, 1.04, 0.07))
        side = np.where(x > 0, 1, -1)
        pit = g(ax, 0.13, 0.05) * g(y, 1.22, 0.07)
        h += 0.0022 * creases(X * side, Y, 0.8, 0.03, seed + 1, pit)
        h += 0.003 * creases(X, Y, 0.05, 0.08, seed + 2, sm(1.15, 0.85, y))
        # hanging folds that deepen toward the hem of skirts and dresses
        an = np.arctan2(x, P[..., 2] - 0.01)
        h += 0.009 * (np.sin(an * 11 + warp_(P, seed)) * 0.7 + 0.3 * np.sin(an * 17 + seed)) * sm(0.9, 0.5, y)
    return h * amt


def garment_surfs(G, shade_for, seed=0, amt=1.0, f=2, rims=None):
    out = []
    for i, p in enumerate(G.panels):
        Gi = p['G'][p.get('cut', 0):]
        P = upsample(G.pos[Gi], f); W = upsample(G.W[Gi], f).clip(0, 1)
        skip = None
        if 'skip' in p and p['skip'].any():
            skip = []
            cols = np.nonzero(p['skip'].any(0))[0]; rows = np.nonzero(p['skip'].any(1))[0]
            for grp in np.split(cols, np.nonzero(np.diff(cols) > 1)[0] + 1):
                skip += [rows[0] * f, (rows[-1] + 1) * f, grp[0] * f, (grp[-1] + 1) * f]
        kind = p['kind']
        s = Surf(G.name + '_' + p['name'], P, W, None, 1, True, 1.0, skip=skip, rims=(rims or {}).get(kind, ()))
        v, u = s.uvgrid()
        edge = sm(0, 0.15 if kind in ('leg', 'sleeve') else 0.08, v) * (sm(1, 0.8, v) if kind in ('torso', 'hips') else 1)
        if kind == 'torso' and not s.rims:
            edge = sm(0, 0.1, v) * sm(1, 0.85, v)
        if kind == 'skirt':
            edge = sm(0, 0.1, v)
        s.displace(folds(s.P, s.N, kind, v, u, seed + i, amt, s.size) * edge)
        s.kind = kind; s.side = p.get('side', 0); s.tint = 3 if G.name == 'top' else 4
        s.shade = shade_for(s)
        out.append(s)
    return out


def stitch(o, d, col=None, dark=0.2, along=None):
    """A seam groove at d=0 with optional topstitching."""
    gr = seam(d, 0.0018)
    o['h'] = o['h'] - gr * 0.0007 + g(np.abs(d), 0.005, 0.004) * 0.0003
    o['col'] = o['col'] * (1 - dark * gr)[..., None]
    if col is not None and along is not None:
        st = seam(d - 0.006, 0.0009) * (np.sin(along * 900) > -0.3)
        o['col'] = over(o['col'], col, st * 0.8); o['mask'] = o.get('mask', 1.0) * (1 - 0.8 * st)


def button(o, dx, dy, r=0.0055, col=(0.85, 0.84, 0.8)):
    d = np.hypot(dx, dy)
    b = sm(r, r * 0.8, d)
    o['col'] = o['col'] * (1 - 0.3 * g(d, r * 1.1, r * 0.25))[..., None]
    o['col'] = over(o['col'], np.array(col) * (1 - 0.4 * g(d, r * 0.3, r * 0.15))[..., None], b)
    o['h'] = o['h'] + b * 0.0008; o['rough'] = mix(o['rough'], 0.35, b)
    o['mask'] = o.get('mask', 1.0) * (1 - b)


def rect_d(x, y, cx, cy, hw, hh):
    return np.maximum(np.abs(x - cx) - hw, np.abs(y - cy) - hh)


def pattern(spec, c, o, base):
    """All-over prints laid out in body space so they run on across panels."""
    pr = spec.get('print')
    if not pr: return
    kind, col = pr[0], hexc(pr[1]); sc = pr[2] if len(pr) > 2 else 0.05
    P = c.P
    # unfold around the body
    X = np.arctan2(P[..., 0], -(P[..., 2] - 0.01)) * 0.14; Y = P[..., 1]
    if kind == 'dots':
        r = np.floor(Y / sc); fx = ((X / sc + 0.5 * (r % 2)) % 1) - 0.5; fy = (Y / sc) % 1 - 0.5
        a = sm(0.2, 0.16, np.hypot(fx, fy))
    elif kind == 'floral':
        r = np.floor(Y / sc); gx = X / sc + 0.5 * (r % 2); ci = np.floor(gx)
        hsh = np.sin(ci * 12.9898 + r * 78.233) * 43758.5453; hsh = hsh - np.floor(hsh)
        h2 = (hsh * 97.13) % 1
        fx = gx % 1 - 0.5 + (hsh - 0.5) * 0.35; fy = (Y / sc) % 1 - 0.5 + (h2 - 0.5) * 0.35
        an = np.arctan2(fy, fx) + hsh * 6; d = np.hypot(fx, fy) / (0.7 + 0.5 * h2)
        a = sm(0.03, -0.03, d - (0.17 + 0.07 * np.cos(5 * an))) * (hsh > 0.15)
        leaf = sm(0.02, -0.02, np.hypot((fx - 0.25) * 1.0, (fy - 0.22) * 2.2) - 0.12)
        o['col'] = over(o['col'], base * [0.7, 0.85, 0.7], leaf * 0.8)
        a = a * (1 - 0.7 * sm(0.09, 0.06, d))
    elif kind == 'gingham':
        a = ((X / sc) % 1 < 0.5) * 0.5 + ((Y / sc) % 1 < 0.5) * 0.5
    else:  # fine horizontal stripes
        a = sm(0.2, 0.4, np.sin(Y / sc * TAU))
    o['col'] = over(o['col'], col, a * (0.7 if kind == 'floral' else 0.6))
    o['mask'] = o.get('mask', 1.0) * (1 - 0.6 * a)


def on_front(sh, x, y, lift=0.006):
    """Points on the front of the draped top."""
    P = sh.grid(sh.panels[0])
    C = P.shape[1]
    F = P[:, C // 4:3 * C // 4 + 1].reshape(-1, 3)
    q = np.stack([x, y], -1).reshape(-1, 2)
    d = ((q[:, None] - F[None, :, :2]) ** 2).sum(-1)
    i = np.argsort(d, 1)[:, :6]
    w = 1 / (np.take_along_axis(d, i, 1) + 1e-5)
    z = (F[i, 2] * w).sum(1) / w.sum(1)
    return np.c_[q, z - lift].reshape(np.shape(x) + (3,))


def placket(G, spec):
    """A raised button placket with real thickness."""
    polo = spec.get('style') == 'polo'
    top = G.grid(G.panels[0])[-1, 32, 1] - 0.004
    bot = top - 0.13 if polo else spec.get('hem', 0.9) + 0.01
    n = 12 if polo else 30
    v, u = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, 7), indexing='ij')
    x = (u - 0.5) * 0.032; y = mix(top, bot, v)
    P = on_front(G, x, y, 0.0)
    lift = np.array([-0.002, 0.003, 0.0035, 0.0035, 0.0035, 0.003, -0.002])
    P[..., 2] = P[..., 2].mean(1, keepdims=True) * 0.5 + P[..., 2] * 0.5 - lift[None]
    W = w_torso(P.reshape(-1, 3)).reshape(P.shape[:2] + (19,))

    def det(c, o):
        pattern(spec, c, o, hexc(spec['col']))
        cx = (c.u - 0.5) * 0.036; yy = c.v * c.size[1]
        for e in (-0.012, 0.012): stitch(o, cx - e, dark=0.2)
        per = 0.045 if polo else 0.09
        dy = (yy - 0.03 + per / 2) % per - per / 2
        dy = np.where((yy > 0.015) & (yy < c.size[1] - 0.015), dy, 1)
        button(o, cx, dy, 0.0055, col=spec.get('btn', (0.86, 0.85, 0.82)))
    s = Surf('placket', P, W, fabric(spec['col'], spec.get('kind', 'cotton'), 0.85, 6, det), 1, False, 2.0, inside=np.array([0, 1.3, 0.1]), prio=2.0)
    s.tint = 3; s.skip_lods = ('mid',)
    return s


def top_shader(spec):
    base = hexc(spec['col']); kind = spec.get('kind', 'cotton'); style = spec.get('style', 'tee')

    def make(s):
        W_, H_ = s.size

        def det(c, o):
            X, Y = o['X'], o['Y']
            pattern(spec, c, o, base)
            if 'vest' in spec and s.kind == 'torso':
                # high-visibility vest with reflective bands
                yy = c.P[..., 1]; ax = np.abs(c.P[..., 0])
                vm = sm(0.87, 0.875, yy) * sm(1.43, 1.42, yy) * np.where(c.P[..., 2] < 0, sm(0.0, 0.005, ax - 0.012 - 0.3 * np.maximum(yy - 1.25, 0)), 1)
                vm = vm * sm(0.0, 0.01, 0.2 - ax - 0.6 * np.maximum(yy - 1.28, 0))
                refl = np.maximum(g(yy, 1.0, 0.012), g(yy, 1.1, 0.012)); refl = np.maximum(refl, g(ax, 0.09, 0.012) * (yy > 1.1))
                refl = sm(0.4, 0.6, refl)
                o['col'] = over(o['col'], over(np.broadcast_to(hexc(spec['vest']), vm.shape + (3,)), [0.7, 0.7, 0.7], refl), vm)
                o['mask'] = o.get('mask', 1.0) * (1 - vm); o['h'] = o['h'] + vm * 0.002
            if 'check' in spec:
                a = (np.sin(X * 260) > 0.5) * 0.5 + (np.sin(Y * 260) > 0.5) * 0.5
                o['col'] = over(o['col'], hexc(spec['check']), a * 0.35)
            if 'band' in spec:
                # stripes follow height so they stay level over the shoulders
                Yb = c.P[..., 1] if s.kind != 'torso' else c.P[..., 1] + 0.8 * np.maximum(0.16 - np.hypot(c.P[..., 0], c.P[..., 2] - 0.01), 0) * sm(1.38, 1.42, c.P[..., 1])
                a = sm(0.3, 0.5, np.sin(Yb * 160)) * 0.8 + sm(0.8, 0.9, np.sin(Yb * 160 + 2.6)) * 0.6
                o['col'] = over(o['col'], hexc(spec['band']), a * 0.75)
            if 'stripe' in spec:
                o['col'] = over(o['col'], hexc(spec['stripe']), sm(0.5, 0.8, np.sin(X * 500)) * 0.5)
            if s.kind == 'torso':
                cx = c.P[..., 0]; y3 = c.P[..., 1]; fr = c.P[..., 2] < 0.0
                cx = np.where(fr, cx, 9.0)
                stitch(o, np.abs(X - W_ / 2) - W_ / 4, dark=0.15)
                if style in ('shirt', 'polo') and not spec.get('placket'):
                    lim = 1.0 if style == 'shirt' else sm(1.30, 1.305, y3)
                    pl = sm(0.016, 0.014, np.abs(cx)) * lim
                    o['h'] = o['h'] + pl * 0.0006
                    for e in (-0.015, 0.015):
                        gr = seam(cx - e, 0.0014) * lim
                        o['col'] = o['col'] * (1 - 0.2 * gr)[..., None]; o['h'] = o['h'] - gr * 0.0008
                    per = 0.09 if style == 'shirt' else 0.045
                    yy = 1.385 - y3
                    dy = (yy + per / 2) % per - per / 2
                    dy = np.where((yy > -0.01) & ((yy < 0.08) | (style == 'shirt')), dy, 1)
                    button(o, cx, dy, 0.005, col=spec.get('btn', (0.86, 0.85, 0.82)))
                    if spec.get('pocket', True) and style == 'shirt':
                        d = rect_d(cx, y3, -0.095, 1.27, 0.048, 0.055)
                        stitch(o, d, dark=0.12); o['h'] = o['h'] + sm(0, -0.004, d) * 0.0004
                    stitch(o, np.where(~fr & (np.abs(c.P[..., 0]) < 0.15), y3 - 1.35, 1), dark=0.12)
                elif style not in ('shirt', 'polo'):
                    stitch(o, Y - (H_ - 0.015), dark=0.15)
                if s.rims:
                    stitch(o, Y - 0.02, dark=0.12)
            else:
                stitch(o, Y - 0.004, dark=0.15); stitch(o, np.minimum(X, W_ - X), dark=0.15)
                e = 0.055 if (style == 'shirt' and H_ > 0.4) else 0.022
                stitch(o, Y - (H_ - e), dark=0.25)
                o['h'] = o['h'] + sm(H_ - e, H_ - e + 0.004, Y) * 0.0006
        return fabric(base, kind, spec.get('rough', 0.85), spec.get('seed', 0), det)
    return make


def bottom_shader(spec):
    base = hexc(spec['col']); kind = spec.get('kind', 'twill')
    den = kind == 'denim'; tc = hexc('#b08a55') if den else None

    def make(s):
        W_, H_ = s.size

        def det(c, o):
            X, Y = o['X'], o['Y']
            pattern(spec, c, o, base)
            if s.kind == 'skirt':
                stitch(o, Y - 0.04, dark=0.2); stitch(o, Y - (H_ - 0.02), dark=0.12)
                stitch(o, np.abs(X - W_ / 2) - W_ / 4, dark=0.12)
            elif s.kind == 'hips':
                cx = np.where(X > W_ / 2, X - W_, X)
                stitch(o, Y - 0.04, tc, 0.3, X)
                stitch(o, cx, tc, 0.3, Y)
                stitch(o, np.where((Y > 0.04) & (Y < 0.17), cx + 0.035, 1), tc, 0.15, Y)
                for sg in (-1, 1):
                    d = np.hypot((cx - sg * 0.24) / 1.0, (Y - 0.04) * 0.9) - 0.1
                    stitch(o, np.where(Y > 0.04, d, 1), tc, 0.3, Y)
                lp = (np.abs(((cx + 0.1) % 0.2) - 0.1) < 0.006) & (Y < 0.05) & (np.abs(cx) > 0.05)
                o['h'] = o['h'] + lp * 0.0015; o['col'] = o['col'] * (1 - 0.1 * lp)[..., None]
                if den:
                    button(o, cx, Y - 0.02, 0.008, (0.6, 0.5, 0.35))
            else:
                # u: 0 inner, 0.25 front, 0.5 outer, 0.75 back
                stitch(o, X - W_ / 2, tc, 0.25, Y); stitch(o, np.minimum(X, W_ - X), tc, 0.25, Y)
                stitch(o, Y - (H_ - 0.025), tc, 0.2, X)
                if den:
                    fade = g(c.u, 0.25, 0.13) * (g(c.v, 0.2, 0.18) + 0.6 * g(c.v, 0.47, 0.07)) + 0.5 * g(c.u, 0.75, 0.12) * g(c.v, 0.1, 0.1)
                    fade = fade * (0.6 + 0.8 * fbm(c.P * 12, 3))
                    o['col'] = over(o['col'], np.minimum(base * 1.35 + 0.04, 1), fade * 0.45)
                    wh = g(np.sin((Y + np.abs(c.u - 0.25) * 0.8) * 220), 1, 0.3) * g(c.v, 0.06, 0.05) * g(c.u, 0.22, 0.1)
                    o['col'] = o['col'] * (1 + 0.25 * wh)[..., None]
                elif spec.get('crease', True):
                    cr = seam(X - W_ / 4, 0.002) + seam(X - 3 * W_ / 4, 0.002)
                    o['h'] = o['h'] + cr * 0.001; o['col'] = o['col'] * (1 + 0.06 * cr)[..., None]
        return fabric(base, kind, 0.88, spec.get('seed', 3), det)
    return make


def band(name, ring, up, out, height, W, shade, thick=0.004, closed=True, lean=0.0, mat=1, **kw):
    """A strip standing on a ring of points: collars, belts, cuffs."""
    hgt = np.broadcast_to(height, (len(ring),))[None, :, None]
    # outer face up, over the top, and a little down inside
    prof = np.array([(0, 0), (0.5, 0.3), (0.95, 0.2), (1.0, -0.4), (0.9, -1.0), (0.3, -1.0)])
    a = prof[:, 0, None, None]; b = prof[:, 1, None, None] * thick
    P = ring[None] + up * (a * hgt) + out * (b + lean * a * hgt)
    return Surf(name, P, np.repeat(W[None], len(prof), 0), shade, mat, closed, **kw)


def collar(G, body, spec):
    """Shirt collar: a stand around the neck and a leaf folded down over it, ending in points."""
    p = G.panels[0]
    ring = G.grid(p)[-1][:-1]; W = G.W[p['G'][-1][:-1]]
    C = len(ring)
    idx = (np.arange(C + 1) + C // 2) % C  # start and end at centre front
    R = ring[idx].copy(); Wr = W[idx]
    s = np.linspace(0, 1, C + 1) * 2 - 1
    e = np.abs(s)  # 1 at the front ends
    cen = np.array([0, 0, 0.014])
    out = norm((R - cen) * [1, 0, 1])
    polo = spec.get('style') == 'polo'
    hs = (0.024 if polo else 0.028) * (1 - 0.4 * sm(0.6, 1, e))
    # cross-section samples: (height fraction, outward offset)
    sec = np.array([(-0.3, 0.002), (0.5, -0.001), (0.95, 0.0), (1.05, 0.003), (0.95, 0.006), (0.6, 0.010), (0.25, 0.016), (-0.05, 0.022)])
    k = np.linspace(0, 1, len(sec))[:, None]
    leaf = sm(0.5, 1.0, k)
    tip = sm(0.8, 1.0, e)[None] ** 1.5
    hgt = sec[:, :1] * hs[None] - leaf * tip * 0.028
    off = sec[:, 1:] * (1 + 0.2 * (1 - e))[None] + leaf * tip * 0.022
    P = R[None] + np.array([0, 1.0, 0]) * hgt[..., None] + out[None] * off[..., None]
    P[..., 0] += -np.sign(s)[None] * (0.003 + 0.014 * leaf) * tip ** 2
    def det(c, o):
        stitch(o, (1 - c.v) * c.size[1] - 0.005, dark=0.12)
    return Surf('collar', P, np.repeat(Wr[None], len(sec), 0), fabric(spec['col'], spec.get('kind', 'cotton'), 0.85, 5, det, 0.6), 1, False, 1.5,
                inside=np.array([0, 1.40, 0.014]), prio=2.0)


def belt(G, col='#2a211c'):
    p = G.panels[0]; P = G.grid(p); W = G.W[p['G'][1]]
    ring = P[2]; out = norm((ring - [0, 0, 0.01]) * [1, 0, 1])
    def sh(c):
        o = plain(col, 0.45)(c)
        d = rect_d(np.minimum(c.u, 1 - c.u) * c.size[0], (c.v - 0.2) * 0.08, 0, 0, 0.022, 0.014)
        b = sm(0.001, -0.001, d)
        o['col'] = over(o['col'], [0.55, 0.55, 0.55], b); o['metal'] = b; o['rough'] = mix(o['rough'], 0.35, b)
        return o
    return band('belt', ring + out * 0.005, np.array([0, 1.0, 0]), out, 0.032, W, sh, 0.005, mat=4, prio=2.0)


SHOE = [(-0.078, 0.0, 0.03), (-0.075, 0.014, 0.05), (-0.068, 0.028, 0.075), (-0.04, 0.036, 0.085), (0.0, 0.038, 0.1), (0.05, 0.043, 0.085),
        (0.11, 0.049, 0.064), (0.16, 0.047, 0.052), (0.195, 0.036, 0.043), (0.21, 0.022, 0.034), (0.216, 0.0, 0.027)]


def shoe(side, spec):
    R, C = 28, 28
    v, u = np.meshgrid(np.linspace(0, 1, R), np.linspace(0, 1, C + 1), indexing='ij')
    f = mix(-0.078, 0.216, v)
    r = spline(SHOE, f); w, top = r[..., 0], r[..., 1] * spec.get('h', 1.0)
    a = (u - 0.5) * TAU  # 0 top
    ca, sa = np.cos(a), np.sin(a)
    x = w * sq(sa, 0.75) * np.where(ca < -0.3, 1.04, 1)
    y = np.where(ca > 0, 0.022 + (top - 0.022) * np.maximum(ca, 0) ** 0.8, 0.022 * (1 + sq(ca, 0.5)))
    y = np.maximum(y, 0.002) + 0.008 * sm(0.15, 0.21, f)
    cl = sm(0.0, 0.06, np.minimum(v, 1 - v))
    x = x * cl; y = mix(0.02, y, cl)
    P = np.stack([side * (0.09 + x + 0.004), y, -f], -1)
    o = 13 if side < 0 else 17
    W = np.zeros((R, C + 1, 19)); k = sm(0.10, 0.16, f); W[..., o] = 1 - k; W[..., o + 1] = k
    base = hexc(spec['col']); sole = hexc(spec.get('sole', '#d8d6d0'))
    sneaker = spec.get('kind', 'sneaker') == 'sneaker'

    def sh(c):
        o_ = plain(base, 0.75 if sneaker else 0.55, var=0.06)(c)
        yy = c.P[..., 1]; ff = -c.P[..., 2]; xx = np.abs(c.u - 0.5)
        so = sm(0.026, 0.022, yy - 0.008 * sm(0.15, 0.21, ff)) if sneaker else sm(0.016, 0.013, yy - 0.008 * sm(0.15, 0.21, ff))
        lace = sm(0.09, 0.08, xx) * sm(0.03, 0.04, ff) * sm(0.13, 0.12, ff)
        bars = lace * (np.sin(ff * 520 + xx * 30) > 0)
        o_['col'] = o_['col'] * (1 - 0.25 * lace)[..., None]
        o_['col'] = over(o_['col'], base * 0.8 + 0.03 if sneaker else base * 1.25, bars)
        o_['h'] = o_['h'] + bars * 0.0015
        opening = sm(1.0, 0.9, np.hypot(xx / 0.16, (ff + 0.015) / 0.05))
        o_['col'] = o_['col'] * (1 - 0.7 * opening)[..., None]
        o_['col'] = o_['col'] * (1 - 0.2 * seam(ff - 0.15 + xx, 0.002))[..., None]
        dirt = fbm(c.P * 40, 2)
        o_['col'] = over(o_['col'], sole * (0.85 + 0.2 * dirt)[..., None], so * sm(0.2, 0.25, xx))
        o_['rough'] = mix(o_['rough'], 0.8, so); o_['mask'] = 1 - so * sm(0.2, 0.25, xx)
        return o_
    s = Surf('shoe' + ('L' if side < 0 else 'R'), P, W, sh, 4, True, 1.2, chart='shoe', share=side > 0)
    s.N = norm(smooth_grid(s.N, 3, closed=True, keep_ends=False))
    s.N[-1] = [0, 0, -1]; s.N[0] = [0, 0, 1]
    return s


def foot_w(side, f):
    o = 13 if side < 0 else 17
    W = np.zeros(f.shape + (19,)); k = sm(0.10, 0.16, f); W[..., o] = 1 - k; W[..., o + 1] = k
    return W


def open_shoe(side, spec, skin):
    """Flats and sandals: a bare foot over a sole, with a low upper or straps."""
    kind = spec['kind']; base = hexc(spec['col']); sole = hexc(spec.get('sole', '#4a4038'))
    R, C = 24, 24
    v, u = np.meshgrid(np.linspace(0, 1, R), np.linspace(0, 1, C + 1), indexing='ij')
    f = mix(-0.07, 0.2, v)
    r = spline(SHOE, f * 1.07); w = r[..., 0] * 0.92
    top = np.interp(f, [-0.07, -0.05, 0.0, 0.06, 0.12, 0.2], [0.06, 0.08, 0.1, 0.075, 0.05, 0.036])
    a = (u - 0.5) * TAU; ca, sa = np.cos(a), np.sin(a)
    cl = sm(0.0, 0.07, np.minimum(v, 1 - v))
    sh_ = 0.014 if kind == 'sandal' else 0.01

    def shell(grow, lo, hi, ww):
        x = (ww + grow) * sq(sa, 0.8) * cl
        y = np.where(ca > 0, lo + 0.006 + (hi - lo - 0.006) * np.maximum(ca, 0) ** 0.8, lo + 0.006 * (1 + sq(ca, 0.5)))
        y = mix(lo + 0.008, y, cl)
        return np.stack([side * (0.094 + x), y, -f], -1)
    W = foot_w(side, f)
    out = []
    P = shell(0, sh_ * 0.6, top, w)
    sk = limb_skin(skin, 4)

    def fsh(c):
        o = sk(c)
        ff = -c.P[..., 2]; xx = (c.u - 0.5)
        toes = sm(0.165, 0.175, ff) * g((xx * 28) % 1, 0.5, 0.08) * (np.abs(xx) < 0.2)
        o['col'] = o['col'] * (1 - 0.3 * toes)[..., None]
        return o
    out.append(Surf(f'foot{side}', P, W, fsh, 0, True, 0.8, chart='foot', share=side > 0))

    def upper(c):
        return plain(base, 0.55, var=0.06)(c)
    if kind == 'flat':
        hi = np.interp(f, [-0.07, 0.0, 0.08, 0.12, 0.2], [0.06, 0.045, 0.045, 0.056, 0.042])
        Q = shell(0.004, 0.002, hi, w)
    else:
        Q = shell(0.005, 0.002, sh_ + 0.006 + 0 * f, w)
    s = Surf(f'shoe{side}', Q, W, upper if kind == 'flat' else plain(sole, 0.8), 4, True, 0.8, chart='shoe', share=side > 0)
    s.tint = 6 if kind == 'flat' else 0
    out.append(s)
    if kind == 'sandal':
        for i, (f0, wd) in enumerate(((0.12, 0.035), (0.05, 0.018))):
            vv, uu = np.meshgrid(np.linspace(0, 1, 4), np.linspace(0, 1, 13), indexing='ij')
            ff = f0 + (vv - 0.5) * wd; rr = spline(SHOE, ff * 1.07)[..., 0] * 0.92 + 0.004
            tt = np.interp(ff, [-0.07, -0.05, 0.0, 0.06, 0.12, 0.2], [0.06, 0.08, 0.1, 0.075, 0.05, 0.036]) + 0.004
            an = (uu - 0.5) * PI
            Q = np.stack([side * (0.094 + rr * sq(np.sin(an), 0.8)), sh_ + (tt - sh_) * np.maximum(np.cos(an), 0) ** 0.8, -ff], -1)
            s = Surf(f'strap{i}{side}', Q, foot_w(side, ff), upper, 4, False, 0.8, inside=np.array([side * 0.094, 0, -f0]), chart='strap', share=(side > 0 or i > 0), prio=1.5)
            s.tint = 6; out.append(s)
    return out
