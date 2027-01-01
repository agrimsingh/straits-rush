"""Third source sheet: Cordyline cultivars, variegated straps and ferns, cut from the same CC0 scans.
Usage: python leaves3.py <workdir>"""
import os, sys

here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, 'leaves2.py')).read()
# Reuse the cutting helpers and scans of leaves2.py without rewriting its sheet.
L = {'__name__': 'leaves2'}
exec(compile(src[:src.index('S = 2048')], 'leaves2.py', 'exec'), L)
np, ndi, Image, json = L['np'], L['ndi'], L['Image'], L['json']
oblong, fit, lum = L['oblong'], L['fit'], L['lum']
W = sys.argv[1]

# (base, margin, streak strength). Stored as a ratio to the base colour.
TI = [((0.062, 0.014, 0.022), (0.24, 0.05, 0.075), 0.25),
      ((0.07, 0.045, 0.03), (0.2, 0.085, 0.1), 0.7),
      ((0.048, 0.095, 0.03), (0.15, 0.18, 0.055), 0.7)]


def cordyline(leaf, v, seed):
    base, edge, k = TI[v]
    return L['cordyline'](leaf, np.array(edge) / np.array(base), k, seed, 0.22 if v == 0 else 0.16)


def strap(leaf, ratio=None, fade=None):
    c, a, nm = oblong(leaf, 60, 400)
    h, w = a.shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    t = 1 - y / h; s = np.abs(x - w / 2) / (w / 2)
    c = lum(c)[..., None] * np.ones(3, np.float32) * (0.7 + 0.45 * t)[..., None]
    if ratio is not None:
        m = np.clip((s - 0.35) * 5, 0, 1)[..., None]
        c = c * (1 + m * (np.array(ratio, np.float32) - 1))
    if fade is not None:
        c = c * (1 + t[..., None] * (np.array(fade, np.float32) - 1))
    return [c, a, nm]


S = 1024
alb = np.zeros((S, S, 4), np.float32); nor = np.zeros((S, S, 3), np.float32); nor[..., :2] = 0.5
alb[..., :3] = 0.537  # sRGB of 0.25
meta = {}
enc = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)


def put(g, leaf, x, y, w, h):
    c, a, nm = fit(leaf, w - 8, h - 8)
    sl = (slice(y + 4, y + h - 4), slice(x + 4, x + w - 4))
    alb[sl + (slice(0, 3),)] = enc(np.clip(c, 0.25, 3.9) * 0.25); alb[sl + (3,)] = np.clip(a, 0, 1)
    nor[sl + (slice(0, 2),)] = np.clip(nm, -1, 1) * 0.5 + 0.5
    meta.setdefault(g, []).append({'uv': [(x + 4) / S, 1 - (y + h - 4) / S, (x + w - 4) / S, 1 - (y + 4) / S], 'aspect': (w - 8) / (h - 8)})


for v in range(3):
    put(f'ti{v}', cordyline(L['p3'], v, v), v * 300, 0, 150, 480)
    put(f'ti{v}', cordyline(L['p2'], v, v + 9), v * 300 + 150, 0, 150, 480)
put('fern', L['frond'](L['p1'], 1), 0, 480, 130, 544)
put('fern', L['frond'](L['p2'], 2), 130, 480, 130, 544)
put('strap', strap(L['p3']), 260, 480, 60, 400)
put('variegated', strap(L['p3'], (3.6, 2.4, 3.6)), 320, 480, 60, 400)
put('lime', strap(L['p3'], (2.6, 1.7, 1.6)), 380, 480, 60, 400)
put('wine', strap(L['p3'], fade=(1.8, 1.6, 1.7)), 440, 480, 60, 400)
# Round floret.
y, x = np.mgrid[-1:1:64j, -1:1:64j]
r = np.hypot(x, y) / (0.8 + 0.15 * np.cos(5 * np.arctan2(y, x)))
put('floret', [np.ones((64, 64, 3)) * (1.15 - 0.4 * r[..., None]), (r < 1).astype(np.float32), np.stack([x * 0.5, -y * 0.5], -1)], 500, 480, 72, 72)
put('star', L['star'](0), 700, 480, 136, 136)
put('star', L['star'](1), 840, 480, 136, 136)
put('papery', L['papery'](), 700, 640, 104, 136)
put('bark', [np.ones((64, 64, 3)), np.ones((64, 64)), np.zeros((64, 64, 2))], 600, 480, 72, 72)
q = lambda x: Image.fromarray(np.clip(np.round(x * 255), 0, 255).astype(np.uint8))
q(alb).save(f'{W}/sheet3.png'); q(nor).save(f'{W}/sheet3n.png')
json.dump(meta, open(f'{W}/sheet3.json', 'w'))
