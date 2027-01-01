"""Flat sewing patterns for tops, skirts and trousers, placed and draped on a body."""
import numpy as np
from core import *
from body import SX, SY, SZ, HX
from drape import *


def place_wrap(uv, side, y0, rx, rz, zc=0.01, half=None):
    """Wrap a flat panel (x across, y down) around the front (side -1) or back (+1) of the torso."""
    pass
    th = uv[..., 0] / np.maximum(half, 1e-6) * (np.pi / 2) * 0.97
    return np.stack([rx * np.sin(th), y0 - uv[..., 1], zc + side * rz * np.cos(th)], -1)


def bodice(chest, waist, hemw, length, neckw, neckd, shw, drop, arm, ns=8, nn=16, na=12, nb=28, flare=None):
    """One bodice panel. Widths are half widths in metres; y runs down from the high point of the shoulder."""
    sh_l = curve([(-shw, drop), (-neckw, 0)], ns + 1)
    t = np.linspace(-1, 1, nn + 1)
    neck = np.stack([neckw * t, neckd * np.sqrt(np.maximum(1 - t ** 2, 0)) ** 1.3], 1)
    top = np.concatenate([sh_l, neck[1:], (sh_l * [-1, 1])[::-1][1:]])
    W = len(top)
    bot = curve([(-hemw, length), (hemw, length)], W)
    ah = curve([(-shw, drop), (-shw + 0.03, drop + (arm - drop) * 0.6), (-chest, arm)], na + 1)
    mid = [( -chest, arm), (-waist, arm + (length - arm) * 0.5), (-hemw, length)] if flare is None else [(-chest, arm)] + [(-w, y) for y, w in flare] + [(-hemw, length)]
    sd = curve(mid, nb + 1)
    left = np.concatenate([ah, sd[1:]])
    return coons(top, bot, left, left * [-1, 1])


def sleeve_pat(cap_len, caph, length, hemw, na, nl):
    """Sleeve panel: x across from underarm to underarm, y down."""
    # find the bicep width whose cap matches the armhole
    def cap(w):
        t = np.linspace(0, 1, 2 * na + 1)
        return np.stack([(t - 0.5) * 2 * w, caph * (0.5 + 0.5 * np.cos(2 * np.pi * t))], 1)
    w = 0.15
    for _ in range(8):
        c = cap(w); w *= cap_len / np.linalg.norm(np.diff(c, axis=0), axis=1).sum()
    top = cap(w)
    bot = curve([(-hemw, length), (hemw, length)], 2 * na + 1)
    left = curve([top[0], bot[0]], nl + 1); right = curve([top[-1], bot[-1]], nl + 1)
    return coons(top, bot, left, right)


def arclen(c):
    return float(np.linalg.norm(np.diff(c, axis=0), axis=1).sum())


APOSE = 0.6


def top(b, extra=(), hem=0.88, ease=0.10, sleeve=0.15, neckd=0.075, neckw=0.085, tuck=None, flare=None, hem_ease=0.10, bend=0.12, seed=0,
        sl_ease=0.10, gap=0.008, waist_ease=None):
    """T-shirt or blouse block: front, back and two set-in sleeves, draped in an A-pose."""
    y0 = 1.45
    length = y0 - hem + 0.02
    ns, nn, na = 8, 16, 12
    arm = 0.20
    nb = int(round((length - arm) / 0.015))
    chest = (girth(b.torso_f, 1.25) + ease) / 4
    waist = (girth(b.torso_f, 1.10) + (waist_ease or ease * 1.8)) / 4
    hemw = (girth(b.torso_f, max(hem, 0.9)) + hem_ease) / 4
    shw, drop = min(0.17, chest - 0.04), 0.06
    G = Garment()
    G.ns, G.nn, G.na, G.nb = ns, nn, na, nb
    rng = np.random.default_rng(seed)
    P = {}
    for side, nd in ((-1, neckd), (1, 0.025)):
        uv = bodice(chest, waist, hemw, length, neckw, nd, shw, drop, arm, ns, nn, na, nb, flare)
        half = np.maximum(np.abs(uv[:, :1, 0]), chest * 0.9)
        # panels start as shallow arcs in front of and behind the body
        th = uv[..., 0] / half * 1.25
        rx = half / 1.25 * 0.95
        X = np.stack([rx * np.sin(th) * 1.05, y0 + 0.03 - uv[..., 1], 0.012 + side * (0.06 + 0.09 * np.cos(th) / 1.0)], -1)
        X[..., 2] += side * 0.006 * noise(X, 0.08, 2, seed + side)
        p = G.add(uv, X, 'front' if side < 0 else 'back')
        p.gap[:] = gap
        if tuck:
            th0, th1 = (-np.pi / 2, np.pi / 2) if side < 0 else (np.pi * 1.5, np.pi / 2)
            p.P0[-1] = even_ring(b.torso_f, tuck, uv.shape[1], th0, th1, 0.0)
            p.pin[-1] = 1
        P[side] = p
    F, Bk = P[-1], P[1]
    for sl in (slice(0, ns + 1), slice(-ns - 1, None)):
        G.sew(F.idx[0, sl], Bk.idx[0, sl], F.idx[1, sl], Bk.idx[1, sl])
    G.sew(F.idx[na:, 0], Bk.idx[na:, 0], F.idx[na + 1:, 1], Bk.idx[na + 1:, 1])
    G.sew(F.idx[na:, -1], Bk.idx[na:, -1], F.idx[na + 1:, -2], Bk.idx[na + 1:, -2])
    cap_len = 2 * arclen(F.uv[:na + 1, 0])
    nl = int(round(sleeve / 0.015))
    sw = (girth(b.arm_f, 1.25, (SX, SZ)) + sl_ease) / 4
    for s in (-1, 1):
        uv = sleeve_pat(cap_len, 0.11, sleeve + 0.05, sw, na, nl)
        t = np.linspace(0, 1, uv.shape[1])[None] + 0 * uv[..., 0]
        # t=0 underarm, 0.25 front, 0.5 outside, 0.75 back
        a = -np.pi / 2 + 2 * np.pi * t
        r = 0.07
        X = np.stack([s * (SX + 0.005 + r * np.sin(a)), 1.43 - uv[..., 1], SZ - r * np.cos(a)], -1)
        p = G.add(uv, swing(X, APOSE), 'sleeve')
        p.arm = s
        c = 0 if s < 0 else -1
        G.sew(p.idx[0], np.concatenate([F.idx[na::-1, c], Bk.idx[1:na + 1, c]]))
        G.sew(p.idx[1:, 0], p.idx[1:, -1], p.idx[1:, 1], p.idx[1:, -2])
    extra = [bridge_form(b), *extra]
    vol = apose_collider(b, APOSE, extra, lo=(-0.55, hem - 0.15, -0.35))
    G.run(vol, 1400, 400, bend)
    for p in G.panels:
        if p.name == 'sleeve':
            p.armw = mix(0.6, 1.0, ss(0, 6, np.arange(p.shape[0])))[:, None] * np.ones(p.shape)
        else:
            i, j = np.mgrid[:p.shape[0], :p.shape[1]]
            p.armw = 0.6 * ss(8, 0, np.hypot(np.maximum(i - na, 0), np.minimum(j, p.shape[1] - 1 - j)))
    # lower the arms in stages, letting the cloth settle at each
    K = 4
    for k in range(1, K + 1):
        for p in G.panels:
            p.P = swing(p.P, -APOSE / K, p.armw)
        v2 = apose_collider(b, APOSE * (1 - k / K), extra, lo=(-0.55, hem - 0.15, -0.35))
        G.run(v2, 160, 1, bend, start='P')
    return G


def bridge_form(b):
    """Fills the hollow between the bust points so draped cloth spans the chest."""
    F = Field()
    k = 0.03 * b.fat
    F.loft([(y, 0, z, w + k, f + k, bk, e) for y, _, z, w, f, bk, e in [(1.08, 0, 0.0, 0.10, 0.09, 0.06, 2.4), (1.16, 0, 0.0, 0.115, 0.106, 0.075, 2.6), (1.25, 0, 0.0, 0.12, 0.114, 0.09, 2.8),
            (1.31, 0, 0.01, 0.12, 0.09, 0.10, 2.6), (1.36, 0, 0.01, 0.10, 0.06, 0.08, 2.2)]])
    return F


def skirt(b, vol, waist=1.06, hem=0.36, hemc=1.8, bend=0.05, seed=0, n=56):
    """Two-panel A-line skirt; each panel is a sector of an annulus."""
    L = waist - hem
    wc = girth(b.torso_f, waist) + 0.03
    H = int(L / 0.014)
    ang = (hemc - wc) / 2 / L
    r0 = wc / 2 / ang
    G = Garment()
    v = np.linspace(0, 1, H)[:, None]; u = np.linspace(-0.5, 0.5, n)[None]
    for side in (-1, 1):
        a = u * ang; r = r0 + v * L
        uv = np.stack([r * np.sin(a), r * np.cos(a) - r0], -1)
        th = u * np.pi + 0 * v
        circ = mix(wc, hemc, v)
        R = circ / (2 * np.pi) * 1.05 + 0.03 * np.sin(np.pi * np.minimum(v * 2.5, 1))
        R = R * (1 + 0.06 * v * noise(np.stack([np.sin(th) * 0.2, v * 0.1 + 0 * th, side * np.cos(th) * 0.2], -1), 0.08, 2, seed))
        X = np.stack([R * np.sin(th), waist - v * L * 0.97 + 0 * u, 0.01 + side * R * np.cos(th)], -1)
        p = G.add(uv, X, 'front' if side < 0 else 'back')
        a0, a1 = (-np.pi / 2, np.pi / 2) if side < 0 else (np.pi * 1.5, np.pi / 2)
        p.P0[0] = even_ring(b.torso_f, waist, n, a0, a1, 0.014)
        p.pin[0] = 1; p.anchor = True
        p.gap[:] = 0.014
    A, B = G.panels
    G.sew(A.idx[1:, 0], B.idx[1:, 0], A.idx[1:, 1], B.idx[1:, 1])
    G.sew(A.idx[1:, -1], B.idx[1:, -1], A.idx[1:, -2], B.idx[1:, -2])
    G.run(vol, 1400, 200, bend)
    return G


def skirt_form(waist, hem, depth=0.15, width=0.17):
    """Hidden form under a skirt that keeps its fall round, as the measured side view shows."""
    return Field().loft([(hem - 0.1, 0, 0.01, width, depth, depth, 2.0), (0.85, 0, 0.01, 0.15, 0.10, 0.115, 2.0), (waist, 0, 0.01, 0.10, 0.07, 0.06, 2.0)])


def trousers(b, vol, waist=1.0, hem=0.10, crotch=0.80, knee=0.40, cuff=0.37, ease=0.03, bend=0.12, seed=0):
    """Four-panel trousers. knee and cuff are leg circumferences."""
    rise = waist - crotch + 0.02
    ins = crotch - hem
    nc, nl, W = int(rise / 0.013), int(ins / 0.013), 16
    wc = girth(b.torso_f, waist) + 0.02
    hc = girth(b.torso_f, 0.9) + ease
    tc = girth(b.leg_f, 0.78, (HX, 0)) + ease + 0.02
    G = Garment()
    rng = np.random.default_rng(seed)
    P = {}
    ky = rise + (crotch - 0.5)
    for side, share in ((-1, 0.47), (1, 0.53)):
        ext = 0.045 if side < 0 else 0.09
        w0, wh, wt = wc / 2 * share, hc / 2 * share, tc * share
        wk, wf = knee * share, cuff * share
        # x = 0 at the centre line, growing toward the outseam
        inner = np.concatenate([curve([(0.01, 0), (0.0, rise * 0.6), (-ext * 0.3, rise * 0.9), (-ext, rise)], nc + 1),
                                curve([(-ext, rise), (wt / 2 - ext - wk / 2, ky), (wt / 2 - ext - wf / 2, rise + ins)], nl + 1)[1:]])
        outer = np.concatenate([curve([(0.01 + w0, 0), (wh, rise * 0.6), (wt - ext, rise)], nc + 1),
                                curve([(wt - ext, rise), (wt / 2 - ext + wk / 2, ky), (wt / 2 - ext + wf / 2, rise + ins)], nl + 1)[1:]])
        u = np.linspace(0, 1, W)[None, :, None]
        uv = mix(inner[:, None], outer[:, None], u)
        for s in (-1, 1):
            yy = waist - uv[..., 1] + 0.02 * 0
            uu = u[..., 0] + 0 * yy
            # above the crotch wrap the pelvis, below wrap the leg
            ah = uu * np.pi / 2
            hip = np.stack([s * 0.175 * np.sin(ah), yy, 0.01 + side * 0.125 * np.cos(ah)], -1)
            al = -np.pi / 2 + uu * np.pi
            r = (outer[:, 0:1] - inner[:, 0:1]) / np.pi * 1.15
            leg = np.stack([s * (HX + r * np.sin(al)), yy, side * r * np.cos(al)], -1)
            X = mix(hip, leg, ss(nc - 6, nc + 3, np.arange(len(uv)))[:, None, None])
            X[..., 2] += 0.002 * rng.standard_normal(X.shape[:2])
            p = G.add(uv, X, ('front' if side < 0 else 'back'))
            a0, a1 = (0, np.pi / 2) if side < 0 else (np.pi, np.pi / 2)
            p.P0[0] = even_ring(b.torso_f, waist, W, s * a0, s * a1, 0.007)
            p.pin[0] = 1; p.anchor = True
            p.gap[:] = 0.007
            p.side = s
            P[side, s] = p
    for s in (-1, 1):
        F, B = P[-1, s], P[1, s]
        G.sew(F.idx[1:, -1], B.idx[1:, -1], F.idx[1:, -2], B.idx[1:, -2])
        G.sew(F.idx[nc:, 0], B.idx[nc:, 0])
    for side in (-1, 1):
        A, B = P[side, -1], P[side, 1]
        G.sew(A.idx[1:nc + 1, 0], B.idx[1:nc + 1, 0], A.idx[1:nc, 1], B.idx[1:nc, 1])
    G.run(vol, 1200, 300, bend)
    G.nc = nc
    return G
