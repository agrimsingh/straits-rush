"""Footwear built on one last."""
import numpy as np
from core import *
from body import HX, sweep

# f (forward of ankle), half width, top height, centre offset
LAST = [(-0.068, 0.008, 0.050, 0), (-0.062, 0.022, 0.070, 0), (-0.045, 0.032, 0.078, 0), (-0.01, 0.036, 0.085, 0),
        (0.03, 0.039, 0.098, 0.002), (0.07, 0.044, 0.082, 0.004), (0.12, 0.049, 0.062, 0.006), (0.16, 0.046, 0.052, 0.006),
        (0.19, 0.036, 0.045, 0.004), (0.205, 0.022, 0.038, 0.002), (0.212, 0.006, 0.030, 0.0)]

SHOES = {'sneaker': dict(sole=0.028, solecol='#cfcbc2', h=1.0, lace=True, rough=0.7, mat='cloth'),
         'derby': dict(sole=0.016, solecol='#1e1a18', h=0.92, lace=True, rough=0.45, mat='leather'),
         'flat': dict(sole=0.012, solecol='#3a302a', h=0.8, lace=False, rough=0.55, mat='leather', low=True)}


def last_grid(f, th, grow, y0, y1f, e=2.6):
    hw, top, cx = np.moveaxis(table(LAST, f), -1, 0)
    c, s = np.cos(th)[None], np.sin(th)[None]
    c = np.sign(c) * np.abs(c) ** (2 / e); s = np.sign(s) * np.abs(s) ** (2 / e)
    top = y1f(f, top)[:, None]
    spring = 0.012 * ss(0.14, 0.21, f)[:, None]
    # close both ends to a point
    k = (ss(0, 0.006, f - f[0]) * ss(0, 0.006, f[-1] - f))[:, None]
    x = HX + cx[:, None] + (hw[:, None] + grow) * c * (0.05 + 0.95 * k)
    y = y0 + (top - y0) * (0.5 + 0.5 * s * (0.05 + 0.95 * k)) + spring
    return np.stack([x, y, -f[:, None] * np.ones_like(x)], -1)


def shoes(kind, scale=1.0, bare=False):
    o = SHOES[kind]
    f = np.r_[-0.071, np.linspace(-0.068, 0.212, 118), 0.215]
    th = np.linspace(-np.pi / 2, 1.5 * np.pi, 80)
    sole = o['sole']
    hfun = (lambda f, t: sole + (t - 0.02) * o['h'] * (1 - 0.25 * g(f, 0.0, 0.05) if o.get('low') else 1))
    P = last_grid(f, th, 0.0, sole * 0.6, hfun)
    C = np.stack([np.full_like(f, HX), np.full_like(f, 0.04), -f], 1)[:, None]
    up = Patch(P, True, C, mat=o['mat'], tint='shoe', w=foot_w, res=(14, 14), col=srgb('#8a8a8a'), rough=o['rough'])
    F = f[:, None] * np.ones(80); T = np.sin(th)[None] * np.ones_like(F); S = np.cos(th)[None] * np.ones_like(F)
    n = noise(P, 0.02, 3, 2)
    up.col *= (1 + 0.06 * n)[..., None]; up.rough = up.rough + 0.1 * n
    up.bump = 0.0002 * noise(P, 0.004, 2, 3) - 0.0008 * g(F, 0.13, 0.02) * np.sin(F * 500 + 3 * n) * (T > 0)
    # opening
    op = ss(1.0, 0.85, np.hypot((F + 0.005) / (0.075 if o.get('low') else 0.045), S / 0.6)) * (T > 0)
    up.paint(srgb('#2a2624') if not o.get('low') else srgb('#6a5040'), op)
    up.ao = 1 - 0.5 * op - 0.15 * ss(-0.2, -1, T)
    # panel seams
    for d in (F - 0.165 + 0.02 * np.abs(S), F + 0.03 - 0.03 * T):
        up.bump = up.bump - 0.0008 * g(d, 0, 0.002); up.col *= (1 - 0.2 * g(d, 0, 0.002))[..., None]
    if o['lace']:
        lm = ss(0.5, 0.4, np.abs(S)) * (T > 0) * ss(0.035, 0.045, F) * ss(0.125, 0.115, F)
        lace = lm * ss(0.2, 0.6, np.sin((F + 0.01 * S) * 2 * np.pi / 0.014))
        up.col *= (1 - 0.2 * lm)[..., None]
        up.paint(srgb('#b0b0b0') if kind == 'sneaker' else srgb('#555555'), lace)
        up.bump = up.bump + 0.0015 * lace
    S2 = last_grid(f, th, 0.003, 0.0, lambda f, t: np.full_like(f, sole + (0.008 * (f < 0.0) if kind == 'derby' else 0)), e=5)
    so = Patch(S2, True, C * [1, 0.3, 1], mat='hard', tint='none', w=foot_w, res=(10, 10), col=srgb(o['solecol']), rough=0.8)
    dirt = noise(S2, 0.03, 3, 5)
    so.col *= (1 - 0.15 * np.clip(dirt + 0.3, 0, 1) - 0.2 * ss(0.012, 0.0, S2[..., 1]))[..., None]
    so.ao = 0.75 + 0.25 * ss(0, sole, S2[..., 1])
    up.rows = [4, 115]; so.rows = [4, 115]
    parts = [up, so]
    # ankle / sock
    A, Ac = sweep([[HX, 0.16, 0.004], [HX, 0.10, 0.004], [HX, 0.05, 0.0]], [0.034, 0.033, 0.034], [0.039, 0.038, 0.04], 12, 24, ref=(0, 0, 1), cap=False)
    sock = Patch(A, True, Ac, mat='cloth', tint='none', w=ankle_w, res=(2, 10), col=srgb('#3a3a3c'), rough=0.9)
    sock.ao = np.full(A.shape[:2], 0.6)
    if not bare:
        parts.append(sock)
    for p in parts:
        p.lod = (1, 0.55, 0.35)
        if scale != 1:
            c = np.array([HX, 0, 0]); p.P = c + (p.P - c) * [scale, 1, scale]
    return [q for p in parts for q in both(p)]


def ankle_w(P):
    W = foot_w(P); t = ss(0.07, 0.14, P[:, 1])
    W = blend(W, 12, t * (P[:, 0] < 0)); return blend(W, 16, t * (P[:, 0] > 0))
