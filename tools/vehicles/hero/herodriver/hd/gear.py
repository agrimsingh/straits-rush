"""Skinning for the suit and the gear worn on it: collar, balaclava, belt, harness, epaulettes."""
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d, maximum_filter1d
from .core import *
from .mesh import Grid, Skin, rbox
from .tex import grade, lum, text, box

TAU = 2 * np.pi
BELT_Y = 0.535


def torso_skin(S, body, p):
    D = body.rig.T['drop']
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    ax, side = np.abs(x), np.where(x < 0, -1, 1)
    a, b = sm(0.45, 0.56, y), sm(0.57 - D, 0.70 - D, y)
    S.add('hips', 1 - a).add('spine', a * (1 - b)).add('chest', b)
    S.to_sided('clavicle', sm(0.05, 0.16, ax) * sm(0.64 - D, 0.78 - D, y) * 0.8, side)
    sh = body.rig.S
    near = sm(0.11, 0.03, np.sqrt((ax - sh[0]) ** 2 + (y - sh[1] - 0.015) ** 2 + ((z - sh[2]) * 0.8) ** 2))
    S.to_sided('shoulderHelper', near * 0.6 * sm(sh[1] - 0.07, sh[1] - 0.01, y), side)
    leg = sm(0.03, 0.12, ax) * sm(0.47, 0.36, y) * sm(0.2, 0.1, z)
    S.to_sided('thigh', leg * 0.5, side)
    return S


def suit_skin(body, c):
    rig, p = body.rig, c['p']
    n = len(p)
    T = torso_skin(Skin(rig, n), body, p)
    side = c['side']

    def sided(S, name, w):
        S.add(name + 'L', np.where(side < 0, w, 0))
        S.add(name + 'R', np.where(side > 0, w, 0))
    # arm
    A = Skin(rig, n)
    dr, dj = c['sa'] - body.arm_s0, c['sa'] - body.arm_sj
    under = sm(0.3, -0.8, np.cos(c['aa']))
    e = mix(0.2, 0.0, under) + mix(0.8, 1.0, under) * sm(mix(-0.05, 0.0, under), mix(0.07, 0.16, under), dr)
    h = 1 - 2 * np.abs(e - 0.5)
    root = 1 - e - h * 0.42
    A.add('chest', root * 0.3)
    sided(A, 'clavicle', root * 0.7)
    sided(A, 'shoulderHelper', h * 0.84)
    sided(A, 'upperArm', e - h * 0.42)
    e2 = sm(-0.055, 0.06, dj)
    h2 = 1 - 2 * np.abs(e2 - 0.5)
    m = dj > -0.06
    A.W[m] = 0
    sided(A, 'upperArm', np.where(m, 1 - e2 - h2 * 0.4, 0))
    sided(A, 'foreArm', np.where(m, e2 - h2 * 0.4, 0))
    sided(A, 'elbowHelper', np.where(m, h2 * 0.8, 0))
    A.to_sided('twist', sm(0.07, body.arm_se - body.arm_sj, dj), side)
    # leg
    L = Skin(rig, n)
    L.add('hips', 1.0)
    L.to_sided('thigh', sm(-0.06, 0.12, c['sl'] - body.leg_s0), side)
    L.to_sided('shin', sm(-0.06, 0.06, c['sl'] - body.leg_sj), side)
    # broader blend than the paint regions
    # Below the armpit the flank stays with the torso; only the shoulder cap shares weight.
    F = c['F'].copy()
    D = rig.T['drop']
    low = sm(0.74 - D, 0.66 - D, p[:, 1])
    F[:, 1] += 0.006 * low
    w = np.exp(-(F - F.min(1, keepdims=True)) / mix(0.016, 0.006, low)[:, None])
    w /= w.sum(1, keepdims=True)
    return T.W * w[:, :1] + A.W * w[:, 1:2] + L.W * w[:, 2:]


def drape(fn, pts, n=120, closed=False):
    """Lay a path over a distance field. Returns centres, normals, tangents, binormals."""
    pts = np.asarray(pts, float)
    if closed:
        pts = np.vstack([pts[-1], pts, pts[0], pts[1]])
    P = Path(pts, V(0, 1, 0.1), 400)
    c = P.c
    if closed:
        d = length(c - pts[1])
        h = len(c) // 2
        c = c[np.argmin(d[:h]):h + np.argmin(d[h:])]
    seg = np.concatenate([[0], np.cumsum(length(np.diff(c, axis=0)))])
    s = np.linspace(0, seg[-1], n, endpoint=not closed)
    c = np.stack([np.interp(s, seg, c[:, i]) for i in range(3)], 1)
    mode = 'wrap' if closed else 'nearest'
    for _ in range(6):
        c = project(fn, c, 0, 6)
        c = gaussian_filter1d(c, 5, axis=0, mode=mode)
    c = project(fn, c, 0, 4)
    c = gaussian_filter1d(c, 2, axis=0, mode=mode)
    nn = gaussian_filter1d(gradient(fn, c, 0.006), 8, axis=0, mode=mode)
    t = np.roll(c, -1, 0) - np.roll(c, 1, 0) if closed else np.gradient(c, axis=0)
    t = norm(t)
    b = norm(np.cross(t, nn))
    return c, norm(np.cross(b, t)), t, b


def ribbon(fn, fr, width, thick, lift=0.002, closed=False, swell=None):
    """Webbing with bevelled edges that follows the surface under both edges."""
    c, n, t, b = fr
    mode = 'wrap' if closed else 'nearest'
    offs = []
    for k in (-0.5, 0, 0.5):
        q = c + b * k * width
        d = ((project(fn, q, 0, 6) - q) * n).sum(1)
        d = gaussian_filter1d(maximum_filter1d(np.clip(d, -0.008, 0.01), 11, mode=mode), 5, mode=mode)
        offs.append(d)
    offs = np.array(offs)
    prof = np.array([[-0.5, -2.0], [-0.52, 0.6], [-0.45, 1.0], [0.0, 1.1], [0.45, 1.0], [0.52, 0.6], [0.5, -2.0]])
    N = len(c)
    idx = np.arange(N + (1 if closed else 0))

    def samp(A, v):
        f = v * (len(idx) - 1)
        i = np.minimum(f.astype(int), len(idx) - 2)
        k = (f - i)[..., None]
        return A[idx[i] % N] * (1 - k) + A[idx[i + 1] % N] * k

    def surf(u, v):
        pu = np.interp(u, np.linspace(0, 1, len(prof)), prof[:, 0])
        pv = np.interp(u, np.linspace(0, 1, len(prof)), prof[:, 1])
        O = samp(offs.T, v)
        o = np.where(pu < 0, mix(O[..., 1], O[..., 0], -pu * 2), mix(O[..., 1], O[..., 2], pu * 2))
        tuck = 0.0 if closed else 0.014 * (1 - sm(0.0, 0.04, np.minimum(v, 1 - v)))
        th = thick if swell is None else thick + swell(v)
        return samp(c, v) + samp(b, v) * (pu * width)[..., None] + samp(n, v) * (o + lift + np.where(pv > 0, pv * th, pv * thick) - tuck)[..., None]
    L = length(np.diff(c, axis=0)).sum()
    return surf, L, samp


def make_gear(spec, rig, body):
    S = spec['suit']
    k = rig.T['saturation']
    G = lambda c: grade(c, k)
    base, dark, thread, prt = G(S['base']), G(S['dark']), G(S['stitch']), G(S['print'])
    D = rig.T['drop']
    parts = []
    nr = body.neck_r
    neck, head = rig.P['neck'], rig.P['head']
    tskin = lambda Sk, u, v, p: torso_skin(Sk, body, p)

    # ---- balaclava ----
    def neckf(u, v):
        a = u * TAU
        y = mix(neck[1] - 0.03, head[1] + 0.05, v)
        zc = mix(neck[2] + 0.005, head[2] + 0.005, sm(neck[1], head[1], y))
        r = nr * (1.12 + 0.3 * sm(neck[1] + 0.04, neck[1] - 0.02, y) + 0.25 * sm(head[1] - 0.04, head[1] + 0.02, y)) + 0.0015 * np.sin(v * 28 + np.sin(a * 3))
        return np.stack([np.sin(a) * r, y, zc - np.cos(a) * r * 1.08], -1)

    def paint_neck(T):
        T.base(mix(base, dark, 0.55) * 0.85, 0.95)
        T.scan('stretch', scale=0.8, col=0.06, hgt=0.0004)
        T.h += 0.0006 * np.sin(T.x * 900)
    parts.append(Grid('neck', neckf, 20, 10, (0.38, 0.17), paint_neck,
                      lambda Sk, u, v, p: Sk.add('chest', 1).to('neck', sm(0.1, 0.45, v)).to('head', sm(0.45, 0.9, v) * 0.9),
                      wrap=True, density=0.6))

    # ---- collar ----
    cc = G(S['collarColor'])
    kind = S['collar']
    ch = {'stand': 0.075, 'high': 0.088, 'roll': 0.05}[kind]
    cy = body.collar_y
    zc = neck[2] + 0.006

    def collar(u, v):
        a = (u - 0.5) * TAU  # 0 = back
        front = sm(1.5, np.pi, np.abs(a))
        if kind == 'roll':
            ang = mix(-1.2, 3.6, v)
            rr, yy = 0.03 + np.cos(ang) * 0.024, 0.012 + np.sin(ang) * 0.024
        else:
            # padded stand collar with a rolled top edge
            pr = np.array([[0, 0.022, -0.03], [0.2, 0.034, -0.004], [0.45, 0.032, 0.5], [0.74, 0.031, 0.92], [0.82, 0.028, 0.99], [0.88, 0.02, 1.0], [0.94, 0.012, 0.95], [1, 0.006, 0.5]])
            rr = np.interp(v, pr[:, 0], pr[:, 1])
            yy = np.interp(v, pr[:, 0], pr[:, 2])
            yy = np.where(yy > 0, yy * ch * (1 - 0.18 * front), yy)
        r = nr + rr
        return np.stack([-np.sin(a) * r * 1.06, cy + yy, zc + np.cos(a) * r * 1.1], -1)

    def paint_collar(T):
        T.base(cc, 0.88)
        ink = (0.78, 0.78, 0.76) if lum(cc) < 0.5 else dark
        T.stitch((T.v - 0.6) * T.H, T.x, thread * 0.8, 0.0, 0.7)
        T.put(base if abs(lum(cc) - lum(base)) > 0.1 else G(S['panel']), T.line((T.v - 0.68) * T.H, 0.005))
        if spec['sponsor']:
            T.put(ink, text(spec['sponsor'], T.W / 2 - T.x, (T.v - 0.43) * T.H * 1.3, 0.011, 0.085, 'bold'))
        # hook-and-loop tab at the front
        tab = box(T.x - 0.02, (T.v - 0.45) * T.H, 0.03, 0.018, 0.005)
        T.put(cc * 1.25, T.fill(tab))
        T.h += T.fill(tab) * 0.0015
        T.put(dark, T.fill(0.9 - T.v))
        T.scan('suit', col=0.05, hgt=0.0002)
    parts.append(Grid('collar', collar, 40, 10, (0.5, 0.1), paint_collar,
                      lambda Sk, u, v, p: Sk.add('chest', 1).to('neck', sm(cy, cy + 0.08, p[:, 1]) * 0.4), wrap=True, flip=True, density=1.0))

    # ---- epaulettes ----
    fn = body.torso_only
    if S['pattern'] in ('yoke', 'chevron', 'blocks') and not S['jacket']:
        zc = rig.S[2] + 0.012
        fr = drape(fn, [V(0.1, 0.835 - D, zc), V(0.135, 0.822 - D, zc), V(0.165, 0.81 - D, zc)], 24)
        surf, L, _ = ribbon(fn, fr, 0.036, 0.003, 0.001)
        ec = G(S['panel']) if S['pattern'] in ('yoke', 'chevron', 'blocks') else base

        def paint_ep(T):
            T.base(ec * 0.95, 0.88)
            T.stitch(np.minimum(T.x, T.W - T.x), T.y, thread, 0.012, 0.7)
            T.scan('suit', col=0.05)
        parts.append(Grid('epaulette', surf, 6, 12, (0.05, L), paint_ep, tskin, fixed_u=True, flip=False, mirror=True, lods=(0, 1), density=0.8))

    # ---- straps ----
    straps = []  # (centres, half width)
    hw_c = G(S['hardware'])

    def hardware(name, fr, i, w, l, h=0.005, lift=0.006):
        c, n, t, b = (A[i] for A in fr)
        R = np.stack([b, t, n], 1)

        o = c + n * (lift + h * 0.6)

        def paint(T):
            q = (T.p - o) @ R
            T.base(hw_c * 0.85, 0.38, 0.85)
            face = sm(0.3, 0.7, q[:, 2] / h)
            # webbing slots through a crisp metal frame
            for k in ((-0.5, 0.5) if l > 0.03 else (0.0,)):
                sl = box(q[:, 0], q[:, 1] - k * l / 2, w / 2 - 0.011, max(0.003, l * 0.09), 0.0015)
                T.put((0.07, 0.07, 0.075), T.fill(sl) * face, 0.7, 0)
                T.h -= 0.002 * T.fill(sl) * face
            T.shade(0.75 + 0.25 * face)
            T.scan('scuff', scale=0.3, col=0.05, hgt=0.00005, rgh=0.08)
        parts.append(Grid(name, rbox(o, R, (w / 2, l / 2, h), 0.002), 20, 10, (0.1, 0.06), paint, tskin, wrap=True, cls='metal', lods=(0, 1, 2), density=1.0))

    def web(color, rough=0.68, pad=None):
        def paint(T):
            T.base(color * 0.85, rough)
            edge = np.minimum(T.u, 1 - T.u)
            T.shade(0.7 + 0.3 * sm(0.1, 0.2, edge))
            # ribbed weave
            rib = np.sin(T.y * TAU / 0.0055)
            T.h += 0.0006 * rib
            T.shade(1.05 + 0.16 * rib)
            T.scan('webbing', scale=0.6, col=0.08, hgt=0.0003, rgh=0.06)
            ink = color * 0.6 if lum(color) > 0.5 else mix(color, (0.75, 0.75, 0.75), 0.5)
            T.stitch((edge - 0.24) * T.W, T.y, ink, 0.0, 0.85)
            if pad:
                # padded shoulder sleeve over the webbing
                pd = (np.abs(T.v - pad) - 0.07) * T.H
                k = T.panel(pd, T.x, color * 1.35, ink, 0.9, 0.002)
                T.scan('suit', scale=0.8, col=0.08, hgt=0.0004, mask=k)
                T.stitch((edge - 0.3) * T.W, T.y, ink, 0.0, 0.8 * k)
        return paint

    tfn = lambda p: body.torso(np.abs(p) * V(1, 0, 0) + p * V(0, 1, 1))
    if S['belt']:
        zc = body.tprof(np.array([BELT_Y]))[0, 0]
        ang = np.linspace(0, TAU, 16, endpoint=False)
        fr = drape(tfn, np.stack([np.sin(ang) * 0.14, np.full(16, BELT_Y), zc - np.cos(ang) * 0.11], 1), 96, closed=True)
        surf, L, _ = ribbon(tfn, fr, 0.042, 0.008, -0.002, closed=True)
        straps.append((fr[0], 0.021))
        parts.append(Grid('belt', surf, 6, 64, (0.055, L), web(dark, 0.8), tskin, fixed_u=True, flip=False, lods=(0, 1, 2), density=0.8))
        hardware('buckle', fr, 0, 0.054, 0.05, 0.007, 0.006)

    hc = G(S['harnessColor'])

    def on(x, y, front):
        zc = body.tprof(np.array([y]))[0, 0]
        return V(x, y, zc + (-0.11 if front else 0.12))

    def over(x):
        zc = rig.S[2] + 0.01
        y = 0.74 - D
        return [V(x, y + np.cos(a) * 0.1, zc - np.sin(a) * 0.11) for a in np.linspace(1.2, -1.2, 7)]

    def strap(pts, width=0.048, lift=-0.003, closed=False, buckle=0.3, rear=0.72):
        fr = drape(fn, pts, 140, closed)
        top = np.argmax(fr[0][:, 1]) / (len(fr[0]) - 1)
        surf, L, _ = ribbon(fn, fr, width, 0.008, lift, closed, lambda v: 0.006 * sm(0.075, 0.06, np.abs(v - top)))
        straps.append((fr[0], width / 2))
        body.straps.append(fr[0])
        parts.append(Grid(f'strap{len(straps)}', surf, 6, 110, (width * 1.3, L), web(hc, pad=top), tskin, fixed_u=True, flip=False, cls='webbing', density=1.0))
        i = int(buckle * len(fr[0]))
        hardware('hbuckle', fr, i, width + 0.01, 0.052, 0.007, lift + 0.008)
        hardware('adjuster', fr, i + int(0.09 / L * len(fr[0])), width + 0.008, 0.022, 0.006, lift + 0.008)
        hardware('rearadj', fr, int(rear * len(fr[0])), width + 0.012, 0.034, 0.007, lift + 0.008)
    if S['harness'] == 'diagonal':
        strap([on(-0.1, 0.515, 1), on(-0.075, 0.56, 1), on(0.0, 0.63, 1), on(0.075, 0.70 - D, 1), *over(0.122),
               on(0.115, 0.69 - D, 0), on(0.082, 0.585, 0), on(-0.06, 0.525, 0), on(-0.1, 0.51, 0)], buckle=0.2, rear=0.74)
    elif S['harness'] == 'twin':
        for s in (-1, 1):
            strap([on(s * 0.08, 0.47, 1), on(s * 0.085, 0.6, 1), *over(s * 0.115), on(s * 0.06, 0.6, 0), on(s * 0.05, 0.48, 0)], buckle=0.25)
    elif S['harness'] == 'cross':
        for s in (-1, 1):
            strap([on(-s * 0.12, 0.5, 1), on(0, 0.62, 1), on(s * 0.08, 0.7, 1), *over(s * 0.118), on(0, 0.62, 0), on(-s * 0.12, 0.5, 0)], lift=-0.003 if s < 0 else 0.003, buckle=0.3)

    if S['harness'] in ('diagonal', 'twin', 'cross'):
        # lap strap over each hip, lying on the outside of the thigh
        def lfn(p):
            q = p.copy()
            q[:, 0] = np.abs(q[:, 0])
            return smin(body.torso(q), body.legf(q), 0.025)

        def lskin(Sk, u, v, p):
            Sk.W = suit_skin(body, body.coords(p))
        pts = [on(0.0, 0.455, 1), on(0.05, 0.47, 1)]
        for ds, a in ((0.0, -0.2), (-0.03, 0.5), (-0.06, 1.1), (-0.08, 1.6), (-0.1, 2.1)):
            c, _, n, bb = body.leg.at(body.leg_s0 + 0.06 + ds)
            pts.append(c + 0.09 * (np.cos(a) * n + np.sin(a) * body.leg_out * bb))
        fr = drape(lfn, pts, 60)
        surf, L, _ = ribbon(lfn, fr, 0.044, 0.008, -0.002)
        straps += [(fr[0], 0.022), (fr[0] * V(-1, 1, 1), 0.022)]
        parts.append(Grid('lap', surf, 6, 40, (0.057, L), web(hc), lskin, fixed_u=True, flip=False, mirror=True, cls='webbing', lods=(0, 1, 2), density=0.8))

    trees = [(cKDTree(c), hw) for c, hw in straps]

    def edge(p):
        """Distance in metres outside the nearest strap edge."""
        out = np.full(len(p), 0.1)
        for tr, hw in trees:
            d, _ = tr.query(p, distance_upper_bound=0.13)
            out = np.minimum(out, d - hw)
        return out

    return parts, edge
