"""Seated body, gripping hands and close-fitting garments on the shared skeleton."""
import numpy as np
from .rig import B, GRIP_R, WHEEL_AXIS, TAIL_PATH, TAIL_PORT, TAIL_PORT_Z
from .sculpt import norm, v3, smooth_path

RIM_R = 0.017
RIM_T = norm(np.cross([1.0, 0, 0], WHEEL_AXIS))   # rim tangent at the right grip (points up-forward)
if RIM_T[1] < 0:
    RIM_T = -RIM_T
AX = norm(WHEEL_AXIS)                              # toward the driver


def st(p, w, h=None, **kw):
    d = dict(p=tuple(p), w=w, **kw)
    if h is not None:
        d['h'] = h
    return d


def torso(sc, *, hip=(0.16, 0.12), waist=(0.145, 0.12), chest=(0.16, 0.125), shoulder=(0.15, 0.10), belly=0.01,
          lean=0.0, k=0.0, e=2.3, **kw):
    """Torso loft through the spine. Each measure is (half width, half depth)."""
    sp = [st((0, 0.36, 0.17), hip[0] * 0.8, hip[1] * 0.6, e=e),
          st((0, 0.43, 0.18), hip[0], hip[1], e=e),
          st((0, 0.54, 0.195 - lean * 0.3), waist[0], top=waist[1] + belly, bot=waist[1], e=e),
          st((0, 0.68, 0.2 - lean * 0.7), chest[0], chest[1], e=e),
          st((0, 0.775, 0.19 - lean), shoulder[0], shoulder[1], e=e)]
    # `up` points forward (-Z) so `top` is the belly side. Travel is upward.
    return sc.sweep(sp, up=(0, 0, -1), k=k, cap0=0.6, cap1=0.7, bone=['hips', 'spine', 'chest'], flow=(0, -1, 0), tag='torso', **kw)


def muscles(sc, *, chest=(0.158, 0.125), amount=1.0, lean=0.0, **kw):
    """Pectorals, shoulder blades and trapezius over a torso."""
    a = amount
    cw, cd = chest
    z = 0.2 - lean * 0.7
    with sc.using(mirror=True):
        sc.ell((cw * 0.45, 0.715, z - cd * 0.62), (cw * 0.48, 0.055, cd * 0.42 * (0.9 + 0.1 * a)), k=0.06, bone='chest', tag='torso', **kw)
        sc.ell((cw * 0.5, 0.72, z + cd * 0.62), (cw * 0.4, 0.075, cd * 0.44 * (0.9 + 0.1 * a)), k=0.06, bone='chest', tag='torso', **kw)
        sc.tube([(0.05, 0.83, 0.21), (0.11, 0.8, 0.2), (0.17, 0.785, 0.185)], [0.035, 0.036 * (0.8 + 0.2 * a), 0.03], k=0.06,
                bone=['chest', 'clavicleR'], tag='torso', **kw)


def arm(sc, r=(0.052, 0.043, 0.034), k=0.04, stop=1.0, **kw):
    """Both arms, with deltoid, biceps and forearm masses. stop<1 ends the sleeve early."""
    s, e, w = B['upperArmR'], B['foreArmR'], B['handR']
    end = e + (w - e) * stop
    r0, r1, r2 = r
    bones = ['upperArmR', 'foreArmR']
    sh = sc.sweep([st(s + [-0.035, 0.0, 0], r0 * 0.95), st(s + (e - s) * 0.2, r0), st(s + (e - s) * 0.6, (r0 + r1) / 2), st(e, r1),
                   st(e + (w - e) * 0.3, r1 * 1.06, r1 * 0.98), st(end, r2 * 1.05, r2 * 0.92)],
                  k=k, mirror=True, bone=bones, tag='arm', cap1=0.5, up=(1, 0, 0), **kw)
    du, dl = norm(e - s), norm(w - e)
    fwd = norm(dl - du * (dl @ du))
    with sc.using(mirror=True, tag='arm'):
        sc.ell(s + du * 0.03 + [0.004, 0, 0], (r0 * 1.02, r0 * 1.08, 0.07), dir=du, k=0.04, bone=['clavicleR', 'upperArmR'], flow=tuple(du), **kw)
        sc.ell(s + (e - s) * 0.58 + fwd * r1 * 0.25, (r1 * 0.9, r1 * 0.95, 0.07), dir=du, up=fwd, k=0.04, bone='upperArmR', flow=tuple(du), **kw)
        sc.ell(e - fwd * r1 * 0.25, r1 * 0.82, k=0.03, bone=bones, **kw)
        sc.ell(e + (w - e) * 0.3 + [0.004, 0.006, 0], (r1 * 1.02, r1, 0.07), dir=dl, k=0.04, bone='foreArmR', flow=tuple(dl), **kw)
    return sh


def leg(sc, r=(0.075, 0.058, 0.042), k=0.04, stop=1.0, **kw):
    h, kn, a = B['thighR'], B['shinR'], B['footR']
    end = kn + (a - kn) * stop
    bones = ['thighR', 'shinR']
    r0, r1, r2 = r
    sh = sc.sweep([st(h + [0, 0.005, 0.02], r0), st(h + (kn - h) * 0.45, (r0 + r1) / 2 * 1.08), st(kn, r1 * 0.97),
                   st(kn + (a - kn) * 0.3 + [0, -0.006, 0.006], r1 * 0.93), st(kn + (a - kn) * 0.7 * stop, (r1 + r2) / 2 * 0.95), st(end, r2)],
                  k=k, mirror=True, bone=bones, tag='leg', cap1=0.6, **kw)
    dt, ds = norm(kn - h), norm(a - kn)
    with sc.using(mirror=True, tag='leg'):
        sc.ell(h + (kn - h) * 0.5 + [0.004, r1 * 0.25, 0], (r0 * 0.8, r0 * 0.75, 0.13), dir=dt, k=0.05, bone='thighR', flow=tuple(dt), **kw)
        sc.ell(kn + [0, r1 * 0.3, -r1 * 0.35], (r1 * 0.6, r1 * 0.6, r1 * 0.65), k=0.035, bone=bones, **kw)
        sc.ell(kn + (a - kn) * 0.33 + [0.002, -r1 * 0.3, 0.012], (r1 * 0.85, r1 * 0.8, 0.09), dir=ds, k=0.045, bone='shinR', flow=tuple(ds), **kw)
    return sh


def hand(sc, *, size=1.0, fingers=4, k=0.012, cuff=0.0, curl=205, rigged=None, **kw):
    """Both hands closed around the steering rim. curl: degrees the fingers wrap (lower for stubbier
    paws). rigged=creature adds fingersR/L bones that open the hand when it leaves the wheel."""
    g, w = v3(GRIP_R), B['handR']
    out = v3((1, 0, 0))
    s = size
    kw = dict(mirror=True, bone='handR', **kw)
    # wrist and back of hand, outside and behind the rim
    back = g + out * (0.03 * s) + AX * 0.012
    with sc.group(k=k):
        sc.sweep([st(w + (B['foreArmR'] - w) * 0.05, 0.027 * s, 0.024 * s),
                  st(w + (back - w) * 0.55, 0.036 * s, 0.02 * s),
                  st(back - AX * 0.004, 0.04 * s, 0.016 * s)], up=out, tag='hand', **kw)
        pitch = 0.019 * s
        fr = 0.0105 * s
        for i in range(fingers):
            o = (i - (fingers - 1) / 2) * pitch * 4 / max(fingers, 4)
            pts = []
            end = curl - (8 if i == 0 else 0)
            for a in np.radians([10, 60, *np.linspace(60, end, 4)[1:]]):
                rr = RIM_R + fr * 0.75
                pts.append(g + RIM_T * o + (out * np.cos(a) - AX * np.sin(a)) * rr)
            sc.tube(pts, [fr * 1.1, fr, fr * 0.85], k=0.004 * s, tag='hand', **({**kw, 'bone': 'fingersR'} if rigged else kw))
        if rigged:
            a = np.radians(45)
            piv = g + (out * np.cos(a) - AX * np.sin(a)) * (RIM_R + fr * 0.6)
            rigged.bone('fingersR', 'handR', piv, tip=g - out * rr - AX * 0.01, mirror=True)
            # positive rotation about this axis uncurls the right fingers
            ax_ = RIM_T if np.cross(RIM_T, -AX) @ out > 0 else -RIM_T
            rigged.rig('fingersR', mirror=True, axis=tuple(ax_), angle=round(float(np.radians(min(70, curl * 0.4))), 3))
        # thumb wraps on the inside
        sc.tube([g + out * 0.015 + AX * 0.035 + RIM_T * 0.02, g - out * 0.018 + AX * 0.022 + RIM_T * 0.03,
                 g - out * 0.026 - AX * 0.006 + RIM_T * 0.022], [0.013 * s, 0.011 * s, 0.009 * s], k=0.008, tag='hand', **kw)
        if cuff:
            d = norm(B['foreArmR'] - w)
            sc.tube([w + d * 0.005, w + d * cuff * 1.0 + d * 0.03], [0.031 * s, 0.036 * s], k=0.006, cap1=0.15, tag='cuff', **kw)
        sc.tube([g - RIM_T * 0.07, g + RIM_T * 0.07], RIM_R * 0.9, cut=True, mirror=True)


def foot(sc, *, length=0.16, width=0.045, thick=0.035, toes=0, k=0.02, **kw):
    """Both feet (or webbed paws). Returns toe tip positions and direction on the right foot."""
    a = B['footR']
    d = norm((0, 0.25, -1))
    up = norm((0, 1, 0.25))
    heel = a + [0, -0.03, 0.025]
    ball = a + d * length * 0.7 + [0, -0.01, 0]
    kw = dict(mirror=True, bone='footR', **kw)
    sc.sweep([st(a + [0, 0.02, 0.02], thick), st(heel, width * 0.7, thick * 0.9)], k=k, tag='foot', **kw)
    sc.sweep([st(heel, width * 0.7, thick), st(a + d * length * 0.35, width * 0.9, thick), st(ball, width * 1.15, thick * 0.65)],
             k=k, up=up, tag='foot', **kw)
    tips = []
    for i in range(toes):
        o = (i - (toes - 1) / 2) / max((toes - 1) / 2, 1)
        base = ball + [o * width * 0.9, 0, 0]
        dd = norm(d + [o * 0.3, -0.15, 0])
        L = length * (0.42 - 0.1 * abs(o))
        sc.tube([base, base + dd * L], [width * 0.27, width * 0.22], k=0.008, tag='foot', **kw)
        tips.append((base + dd * (L + width * 0.12), dd))
    if toes:
        sc.sweep([st(ball, width, thick * 0.4), st(ball + d * length * 0.25 + [0, -0.008, 0], width * 1.2, thick * 0.2)], k=0.006, up=up, tag='foot', **kw)
    return tips


def port_fit(p, T, w, h, margin=0.014, fade=0.1):
    """Clamp a tail section (centre p, direction T, half width w, half height h) into FIT.tailPort."""
    hw, lo, hi = TAIL_PORT
    z0, z1 = TAIL_PORT_Z
    out = max(z0 - p[2], p[2] - z1, 0.0)
    free = max(out - h * 0.3, 0.0) / fade * 0.2
    # a tilted section is taller in a vertical slice
    stretch = 1 / max(abs(T[2]), 0.75)
    room_h = (min(p[1] - lo, hi - p[1]) - margin) / stretch
    room_w = hw - abs(p[0]) - margin
    return max(min(w, room_w + free), 0.01), max(min(h, room_h + free), 0.01)


def tail(cr, sc, widths, heights=None, *, path=None, bones=5, k=0.04, root=None, e=2.2, ridge=0.0, prefix='tail',
         fit=True, sway=0.0, **kw):
    """Tail along FIT.tailPath with `bones` chain bones. widths: half widths from base to tip.
    `fit` keeps the section inside FIT.tailPort; `sway` sweeps the tip sideways (metres)."""
    P = np.array(path if path is not None else TAIL_PATH, float)
    if sway:
        P[:, 0] += sway * np.clip((P[:, 2] - TAIL_PORT_Z[1]) / (P[-1, 2] - TAIL_PORT_Z[1]), 0, 1) ** 1.5
    curve = smooth_path(P, 80)
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(curve, axis=0), axis=1))]
    at = lambda t: np.array([np.interp(t * arc[-1], arc, curve[:, i]) for i in range(3)])
    names = cr.chain(prefix, 'hips', [at(i / bones) for i in range(bones)], tip=at(1.0))
    heights = heights or widths
    n = len(widths)
    ts = np.linspace(0, 1, n)
    W, H = np.array(widths, float), np.array(heights, float)
    if fit:
        # densify through the port so the fitted section holds between stations
        ts2 = np.union1d(ts, np.linspace(0, min(1, (np.searchsorted(curve[:, 2], TAIL_PORT_Z[1] + 0.12)) / 79), 7))
        W, H, ts = np.interp(ts2, ts, W), np.interp(ts2, ts, H), ts2
        keep = np.ones(len(ts), bool)
        for i, t in enumerate(ts):
            T = norm(at(min(t + 0.02, 1)) - at(max(t - 0.02, 0)))
            W[i], hh = port_fit(at(t), T, W[i], H[i] + ridge * W[i])
            H[i] = hh - ridge * W[i]
        keep[1:] = np.diff(ts) > 0.012
        keep[-1] = True
        W, H, ts = W[keep], H[keep], ts[keep]
    stns = [st(at(t), w, h, e=e, ridge=ridge * w) for t, w, h in zip(ts, W, H)]
    if root is not None:
        stns.insert(0, st(root, W[0] * 0.95, H[0] * 0.95, e=e))
    sc.sweep(stns, k=k, bone=names, tag='tail', cap1=1.0, **kw)
    return names


def garment(sc, body, thickness=0.006, cutters=(), k=0.0):
    """Inside sculpt `sc`, add a shell inflated from `body` and limited by cutter functions.
    Each cutter(sc) should add clip operations."""
    with sc.group(k=k):
        sc.include(body, inflate=thickness)
        for c in cutters:
            c(sc)


def limb(sc, root, mid, end, r, *, bones, k=0.05, flat=0.92, bulge=0.12, into=(-0.04, 0.03, 0.0), stop=1.0,
         up=(0, 1, 0), tag='arm', **kw):
    """A pair of thick animal limbs without human muscle landmarks. r: radius at root, joint, end."""
    a, b, c = v3(root), v3(mid), v3(end)
    c = b + (c - b) * stop
    r0, r1, r2 = r
    pts = [(a + v3(into), r0 * 0.95), (a + (b - a) * 0.15, r0), (a + (b - a) * 0.55, (r0 + r1) / 2 * (1 + bulge * 0.5)),
           (b, r1), (b + (c - b) * 0.35, (r1 * 0.65 + r2 * 0.35) * (1 + bulge)), (c, r2)]
    return sc.sweep([st(p, q, q * flat) for p, q in pts], k=k, mirror=True, bone=list(bones), tag=tag, cap1=0.6, up=up, **kw)


def shoulders(sc, neck_base, width, *, drop=0.06, k=0.06, tag='torso', **kw):
    """Sloping mass from a thick neck out to both shoulders, instead of square human shoulders."""
    s = B['upperArmR']
    n = v3(neck_base)
    return sc.tube([n + [width * 0.45, drop, 0.01], (n * 0.5 + s * 0.5) + [0.01, drop * 0.5, 0.01], s + [-0.015, -0.01, 0]],
                   [0.06, 0.055, 0.045], k=k, mirror=True, bone=['chest', 'clavicleR'], tag=tag, flow=(0.4, -1, 0.1), **kw)
