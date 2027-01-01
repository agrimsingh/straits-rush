#!/usr/bin/env python3
"""Bakes the two South Beach towers into one bundle.

Each facade is modelled in detail as a relief field (shingled panes, louvre blades, mullions, balcony
recesses, slab edges) with rooms behind the glass. Albedo, normals, occlusion, glass cover and night
light are baked from it into one atlas. A light shell per LOD carries the atlas; the exoskeleton and
roof lattice stay geometry so sky shows through.

  python3 tools/lookdev/sky-southbeach-b/bake.py [out.bin]
"""
import io, json, math, struct, sys, zlib
import numpy as np
from PIL import Image
from scipy import ndimage

OUT = sys.argv[1] if len(sys.argv) > 1 else 'public/__cursor/assets/lookdev/sky/southbeach-b/towers.bin'
AW, AH = 1024, 832
PPM = 3.6          # atlas texels per metre
SS = 3             # relief samples per texel
PAD = 4
rng = np.random.default_rng(2016)

def C(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)

# ------------------------------------------------------------------ relief model
class Face:
    """Relief of one facade. x right, y up, in metres; d outward."""
    def __init__(s, w, h, ppm=PPM):
        s.w, s.h, s.ppm = w, h, ppm
        s.W, s.H = max(4, round(w * ppm)), max(4, round(h * ppm))
        s.k = s.W * SS / w; s.ky = s.H * SS / h
        n, m = s.H * SS, s.W * SS
        s.x = ((np.arange(m) + .5) / s.k).astype(np.float32)[None, :]
        s.y = ((n - np.arange(n) - .5) / s.ky).astype(np.float32)[:, None]
        s.d = np.zeros((n, m), np.float32)
        s.alb = np.zeros((n, m, 3), np.float32)
        s.gl = np.zeros((n, m), np.float32)
        s.em = np.zeros((n, m, 3), np.float32)
        s.tx = np.zeros((n, m), np.float32); s.ty = np.zeros((n, m), np.float32)
        s.occ = np.ones((n, m), np.float32)

    def sl(s, x0, y0, x1, y1):
        n, m = s.d.shape
        a = int(np.clip(round(x0 * s.k), 0, m)); b = int(np.clip(round(x1 * s.k), 0, m))
        c = int(np.clip(round(n - y1 * s.ky), 0, n)); e = int(np.clip(round(n - y0 * s.ky), 0, n))
        return (slice(c, e), slice(a, b))

    def put(s, x0, y0, x1, y1, d, alb, gl=0., em=None, tx=0., ty=0.):
        q = s.sl(x0, y0, x1, y1)
        if q[0].stop <= q[0].start or q[1].stop <= q[1].start: return q
        s.d[q] = d; s.alb[q] = alb; s.gl[q] = gl; s.tx[q] = tx; s.ty[q] = ty
        s.em[q] = 0 if em is None else em
        return q

    def local(s, q, x0, y0, x1, y1):
        return (s.x[:, q[1]] - x0) / (x1 - x0), (s.y[q[0]] - y0) / (y1 - y0)

    def room(s, x0, y0, x1, y1, d, glass, gl, light, col, kind, tx=0., ty=0., blind=None):
        """A pane with the room behind it."""
        q = s.put(x0, y0, x1, y1, d, glass, gl, tx=tx, ty=ty)
        if q[0].stop <= q[0].start or q[1].stop <= q[1].start: return
        u, v = s.local(q, x0, y0, x1, y1)
        u, v = np.broadcast_arrays(u, v)
        if kind == 'office':
            # Ceiling with rows of fittings over a darker floor of desks.
            r = .35 + .65 * np.clip((v - .3) / .6, 0, 1)
            r = r + .5 * ((v > .72) & (v < .86)) * (np.sin(u * 9) > -.2)
            r = r * np.where(v < .28, .55, 1)
        else:
            # A lamp pool low in the room, dimmer toward the ceiling.
            cx = rng.uniform(.25, .75)
            r = .45 + .8 * np.exp(-((u - cx) ** 2 / .15 + (v - .45) ** 2 / .2)) + .2 * (v > .7)
            # Curtains and the spandrel trim the lit opening.
            a0, a1 = rng.uniform(0, .15), rng.uniform(.85, 1)
            r = r * ((u > a0) & (u < a1) & (v > .12) & (v < .9))
        r = r * (.75 + .25 * np.minimum(1, np.minimum(u, 1 - u) * 6))
        b = rng.random() if blind is None else blind
        if b < .3:
            cut = 1 - rng.uniform(.25, 1.0)
            m = v > cut
            r = np.where(m, .45, r)
            s.alb[q] = np.where(m[..., None], s.alb[q] * .6 + np.array([.16, .16, .15], np.float32), s.alb[q])
        if light > 0: s.em[q] = (r[..., None] * light * col).astype(np.float32)

    def bake(s):
        # Normals from the relief, plus the tilt of each facet.
        gy, gx = np.gradient(ndimage.gaussian_filter(s.d, .6))
        nx = np.clip(-gx * s.k, -1.2, 1.2) * .6 + s.tx
        ny = np.clip(gy * s.ky, -1.2, 1.2) * .6 + s.ty
        # Occlusion: horizon of the relief in eight directions, sky weighted.
        occ = np.zeros_like(s.d); tot = 0
        for a in range(8):
            dx, dy = math.cos(a * math.pi / 4), math.sin(a * math.pi / 4)
            wgt = 1 + .8 * max(dy, 0); tot += wgt
            hz = np.zeros_like(s.d)
            for r in (.25, .6, 1.2, 2.2):
                ox, oy = int(round(dx * r * s.k)), int(round(-dy * r * s.ky))
                sh = np.roll(s.d, (-oy, -ox), (0, 1))
                hz = np.maximum(hz, (sh - s.d) / r)
            occ += wgt * (hz / np.sqrt(1 + hz * hz))
        ao = np.clip(1 - .8 * occ / tot, .4, 1) * s.occ
        def down(a):
            sh = (s.H, SS, s.W, SS) + a.shape[2:]
            return a.reshape(sh).mean((1, 3))
        return dict(alb=down(s.alb), gl=down(s.gl), nx=down(nx), ny=down(ny), ao=down(ao), em=down(s.em))

STEEL = C('d4d6d8'); LOUVRE = C('d0d2d4'); DARKF = C('3a3f46'); CONC = C('8d8a86'); SOFFIT = C('7a5a40')
WARM = np.array([1.0, .62, .30], np.float32); NEUT = np.array([1.0, .88, .72], np.float32); COOL = np.array([.82, .92, 1.0], np.float32)

def temp(t): return COOL * (1 - t) + WARM * t

def occupancy(kind, floors, bays):
    """Lit level and colour per room."""
    L = np.zeros((floors, bays), np.float32); T = np.zeros((floors, bays, 3), np.float32)
    f = 0
    while f < floors:
        if kind == 'office':
            run = int(rng.integers(1, 3)); on = rng.random() < .5
            t = rng.uniform(.2, .45); lvl = rng.uniform(.45, .75)
            for g in range(f, min(floors, f + run)):
                b = 0
                while b < bays:
                    z = int(rng.integers(3, 9)); lit = rng.random() < (.85 if on else .15)
                    for c in range(b, min(bays, b + z)):
                        L[g, c] = lvl * rng.uniform(.6, 1.1) if lit else (.1 if rng.random() < .5 else .03); T[g, c] = temp(t)
                    b += z
            f += run
        else:
            p = (.42 if kind == 'hotel' else .36) * rng.uniform(.7, 1.3)
            for b in range(bays):
                L[f, b] = .4 + .9 * rng.random() ** 1.5 if rng.random() < p else rng.uniform(.02, .08)
                T[f, b] = temp(rng.uniform(.5, .9) if rng.random() < .8 else .1)
            f += 1
    return L, T

def shingle(w, h, storey, kind, style, seed):
    """End faces: shingled panes tilted up and down in diagonal runs."""
    F = Face(w, h)
    F.put(0, 0, w, h, -.1, DARKF)
    fl = max(1, round(h / storey)); fh = h / fl
    pw = 2.2 if kind != 'office' else 1.8
    n = max(2, round(w / pw)); pw = w / n
    per = 2 if kind != 'office' else 3
    L, T = occupancy(kind, fl, n // per + 1)
    # Recessed balconies in two wandering columns.
    rec = np.zeros((fl, n), bool)
    if kind != 'office' and fl >= 8:
        for c0 in (.28, .7):
            c = int(n * c0)
            for f in range(1, fl - 1):
                c = int(np.clip(c + rng.integers(-1, 2), 1, n - 4))
                if rng.random() < .85: rec[f, c:c + int(rng.integers(2, 4))] = True
    ph = rng.integers(0, 6)
    for f in range(fl):
        for i in range(n):
            x0, y0 = i * pw, f * fh; x1, y1 = x0 + pw, y0 + fh
            l, col = L[f, i // per], T[f, i // per]
            if rec[f, i]:
                F.room(x0, y0, x1, y1, -1.8, C('1c2430'), .25, l * .8, col, kind)
                F.put(x0, y0, x1, y0 + .25, 0, DARKF)
                F.put(x0, y0 + 1.0, x1, y0 + 1.12, -.05, STEEL * .7)
                continue
            j = rng.normal(0, .02, 2)
            if style == 'check':
                k = (i - f + ph) % 4
                up = k < 2
                if rng.random() < .12: up = not up
                g = (C('7a889a') if k == 0 else C('66758a')) if up else (C('3a485a') if k == 2 else C('46556a'))
                F.room(x0 + .04, y0 + .04, x1 - .04, y1 - .04, .1 if up else 0, g * rng.uniform(.9, 1.08), .8 if up else 1.0,
                       l * (.55 if up else 1), col, kind, tx=j[0], ty=(.16 if up else -.1) + j[1], blind=.9)
            elif style == 'calm':
                up = rng.random() < .3
                g = C('66758a') if up else C('526178')
                F.room(x0 + .04, y0 + .04, x1 - .04, y1 - .04, .05 if up else 0, g * rng.uniform(.93, 1.07), 1.0, l, col, kind,
                       tx=j[0], ty=(.1 if up else -.04) + j[1])
            else:
                # Office curtain wall: darker, with scattered tilted panes.
                r = rng.random(); up = r < .22 or ((i + f + ph) % 7 == 0)
                g = C('66788f') if up else C('33425a')
                F.room(x0 + .04, y0 + .5, x1 - .04, y1 - .04, .08 if up else 0, g * rng.uniform(.92, 1.08), 1.0, l * (.6 if up else 1), col, kind,
                       tx=j[0] * 1.5, ty=(.16 if up else -.05) + j[1])
                F.put(x0 + .04, y0 + .04, x1 - .04, y0 + .5, 0, C('232b37'), .6)
    # Edge frame.
    F.put(0, 0, .35, h, .2, STEEL); F.put(w - .35, 0, w, h, .2, STEEL)
    F.put(0, h - .4, w, h, .2, STEEL * .8); F.put(0, 0, w, .5, .2, DARKF)
    return F

def louvred(w, h, storey, kind, seed, side):
    """Long faces: bands of horizontal louvres over recessed glazing."""
    F = Face(w, h)
    F.put(0, 0, w, h, -1.0, DARKF)
    fl = max(1, round(h / storey)); fh = h / fl
    n = max(2, round(w / 1.5)); pw = w / n
    per = 2
    L, T = occupancy(kind, fl, n // per + 1)
    for f in range(fl):
        y0 = f * fh
        for i in range(n):
            x0 = i * pw; l, col = L[f, i // per], T[f, i // per]
            j = rng.normal(0, .015, 2)
            off = kind == 'office'
            F.room(x0 + .05, y0 + .3, x0 + pw - .05, y0 + fh - .1, -.9, (C('22324c') if off else C('2c3a4e')) * rng.uniform(.9, 1.1), .9, l, col, kind, tx=j[0], ty=j[1])
        # Slab edge and three blades, each tilted.
        lv = C('8e98a6') if kind == 'office' else LOUVRE
        F.put(0, y0, w, y0 + .45, .1, lv * .85)
        for b in range(2 if kind == 'office' else 3):
            yb = y0 + .6 + b * .36
            F.put(0, yb, w, yb + .24, .35, lv * .92, ty=.35)
        if kind == 'home' and rng.random() < .5:
            # Open balcony bays interrupt the bands on the residential floors.
            x = rng.uniform(2, w - 10); F.put(x, y0 + .5, x + rng.uniform(4, 8), y0 + 1.8, -.3, C('3a4c64'), .6, em=(WARM * .3 if rng.random() < .3 else None))
        # Light spilling onto the blades from lit rooms.
        q = F.sl(0, y0, w, y0 + 1.6)
        spill = np.repeat(L[f][:, None] * T[f], per, 0)[:n]
        xs = np.clip((F.x[0] / pw).astype(int), 0, n - 1)
        m = (F.gl[q] == 0)[..., None]
        F.em[q] += m * spill[xs][None] * .06
    # Hangers between bays.
    F.put(0, 0, .45, h, .5, STEEL); F.put(w - .45, 0, w, h, .5, STEEL)
    return F

def screened(w, h, storey, seed):
    """The raked screen of the office tower seen against its facade: louvres, with lit ribs at night."""
    F = louvred(w, h, storey, 'office', seed, 1)
    F.em *= .5
    for x in np.linspace(0, w, 6)[1:-1]:
        q = F.sl(x - .4, 0, x + .4, h)
        F.alb[q] = F.alb[q] * .6 + STEEL * .3
        F.em[q] = np.array([.6, .6, .58], np.float32)
    return F

def garden(w, h, accent):
    """Back wall of a sky garden: glazing, planting and warm uplight."""
    F = Face(w, h, 2.5)
    F.put(0, 0, w, h, -1, C('4a4744'))
    n = max(2, round(w / 3)); pw = w / n
    for i in range(n):
        F.room(i * pw + .1, .2, (i + 1) * pw - .1, h - .5, -.8, C('2a2f35'), .5, .12, WARM, 'hotel', blind=.9)
    F.em = ndimage.uniform_filter(F.em, (9, 25, 1))
    # Warm wash under the soffit, seen from afar as a glowing band.
    F.em += (np.clip((F.y / h - .4) / .55, 0, 1) ** 1.5 * (.9 + .1 * np.sin(F.x * .3)))[..., None] * WARM * .4
    # Planting along the edge.
    nz = ndimage.gaussian_filter(rng.random(F.d.shape).astype(np.float32), 2)
    nz = (nz - nz.mean()) / (nz.std() + 1e-6)
    top = 2.2 + 1.6 * np.sin(F.x * .9 + rng.uniform(0, 6)) * np.sin(F.x * .37) + .5 * nz
    m = F.y < top
    leaf = C('3d5a2c')[None, None] * (1 + .3 * nz[..., None])
    F.alb = np.where(m[..., None], leaf, F.alb); F.d = np.where(m, .5 + .3 * nz, F.d); F.gl = np.where(m, 0, F.gl)
    F.em = np.where(m[..., None], leaf * WARM * .8 * (np.exp(-F.y / 2.5) * (.5 + .5 * np.sin(F.x * 1.3)))[..., None], F.em)
    F.put(0, 0, w, .9, .8, accent)
    F.occ *= (.6 + .3 * (1 - F.y / h)).astype(np.float32)
    return F

def plain(col, gl=0., em=None, noise=.06, size=8):
    F = Face(size, size, 3)
    nz = ndimage.gaussian_filter(rng.random(F.d.shape).astype(np.float32), 1.5, mode='wrap')
    nz = (nz - nz.mean()) / (nz.std() + 1e-6)
    F.put(0, 0, size, size, 0, col, gl, em=em)
    F.alb *= (1 + noise * nz[..., None])
    return F

def inner(w, h, storey):
    F = Face(w, h, 1.5)
    F.put(0, 0, w, h, 0, C('262c34'), .5)
    for y in np.arange(0, h, storey): F.put(0, y, w, y + .5, .2, C('55585c'))
    F.occ *= .45
    return F

def canopy(w, h):
    F = Face(w, h, 2.5)
    F.put(0, 0, w, h, 0, C('6d6258'), .3)
    for x in np.arange(0, w, 1.2): F.put(x, 0, x + .7, h, .3, C('a89880'), ty=.2)
    for y in np.arange(0, h, 6): F.put(0, y, w, y + .6, .5, STEEL)
    return F

# ------------------------------------------------------------------ atlas
tiles = {}
def tile(name, F):
    if name not in tiles: tiles[name] = F.bake() if callable(getattr(F, 'bake', None)) else F().bake()
    return name

def pack():
    order = sorted(tiles, key=lambda k: -tiles[k]['gl'].shape[0])
    x = y = rowh = 0; rect = {}
    for k in order:
        h, w = tiles[k]['gl'].shape
        if x + w + 2 * PAD > AW: x = 0; y += rowh; rowh = 0
        rect[k] = (x + PAD, y + PAD, w, h); x += w + 2 * PAD; rowh = max(rowh, h + 2 * PAD)
    if y + rowh > AH: raise SystemExit(f'atlas overflow {y + rowh}')
    A = np.zeros((AH, AW, 4), np.float32); S = np.zeros((AH, AW, 3), np.float32); E = np.zeros((AH, AW, 3), np.float32)
    S[..., :2] = .5; S[..., 2] = 1
    for k, (x, y, w, h) in rect.items():
        t = tiles[k]
        def blit(dst, a):
            dst[y - PAD:y + h + PAD, x - PAD:x + w + PAD] = np.pad(a, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')
        blit(A, np.dstack([t['alb'], t['gl']]))
        blit(S, np.dstack([np.clip(t['nx'], -1, 1) * .5 + .5, np.clip(t['ny'], -1, 1) * .5 + .5, t['ao']]))
        blit(E, t['em'])
    print('atlas rows used', y + rowh)
    return rect, A, S, E

# ------------------------------------------------------------------ towers
ORIGIN = np.array([350., 4., -1310.])

def frame(p0, p1, p3):
    """Origin at the south-west corner, u toward north-north-east, v toward east-south-east."""
    p0, p1, p3 = map(np.array, (p0, p1, p3))
    v = p1 - p0; W = np.linalg.norm(v); v /= W
    u = p3 - p0; u = u - v * (u @ v); u /= np.linalg.norm(u)
    return dict(o=p0 + v * W / 2, u=u, v=v)

# Halves run from south to north: (u0, u1, top). `lean` is the side carrying the raked screen.
SOUTH = dict(name='s', kind='hotel', storey=3.7, W=40., lean=-1, fr=frame((312.4, -1236.7), (333.4, -1225.0), (323.6, -1256.6)),
             halves=[(-3, 23, 180), (29, 63, 192)], gardens=[(58, 68), (84, 94), (134, 144)], crown=218, rake=9., bow=6.,
             styles=['check', 'check', 'check', 'calm'], podium=58)
NORTH = dict(name='n', kind='office', storey=4.6, W=36., lean=1, fr=frame((350.7, -1371.4), (375.2, -1357.1), (362.8, -1391.8)),
             halves=[(-2, 24, 170), (29, 55, 194)], gardens=[(48, 59), (104, 115)], crown=218, rake=9., bow=5.,
             styles=['office'] * 3, podium=0)

def blocks(T, top):
    out, y = [], 0.
    for a, b in T['gardens']:
        out.append((y, a)); y = b
    out.append((y, top)); return out

def inset(T, y):
    """How far the raked face has drawn in at height y."""
    t = np.clip((y - 40) / 160, 0, 1)
    return T['rake'] * t ** 1.2

def screen(T, y):
    """Offset of the raked screen outside the mapped edge."""
    return 3.5 + T['bow'] * math.exp(-((y - 55) / 30) ** 2) - float(inset(T, y))

def endkey(n, hi, bi):
    # The office tower's two end faces share their lower blocks.
    return f'{n}{0 if n == "n" and bi < 2 else hi}e{bi}'

def prepare(T):
    n, W = T['name'], T['W']
    for hi, (u0, u1, top) in enumerate(T['halves']):
        for bi, (a, b) in enumerate(blocks(T, top)):
            kind = T['kind'] if T['kind'] == 'office' or bi < 3 else 'home'
            tile(endkey(n, hi, bi), lambda: shingle(W, b - a, T['storey'], kind, T['styles'][bi], bi))
            # One louvred elevation per block serves both halves and both sides, mirrored.
            key = f'{n}l{bi}' if bi < len(T['gardens']) else f'{n}l{bi}{hi}'
            lw = max(h[1] - h[0] for h in T['halves'])
            tile(key, lambda: louvred(lw, b - a, T['storey'], kind, bi, 0))
            if n == 'n': tile(key + 'r', lambda: screened(lw, b - a, T['storey'], bi))
    tile(f'{n}g', lambda: garden(W, 10, C('a8402c') if n == 's' else C('6a6a60')))
    tile(f'{n}i', lambda: inner(W, 60, T['storey']))

for T in (SOUTH, NORTH): prepare(T)
tile('steel', plain(STEEL, em=np.array([.05, .05, .055], np.float32)))
tile('band', plain(LOUVRE, em=np.array([.012, .01, .008], np.float32)))
tile('line', plain(C('a4a8ae'), em=np.array([.6, .6, .58], np.float32)))
tile('tip', plain(STEEL, em=np.array([.35, .35, .36], np.float32)))
tile('steelw', plain(C('a8acb2'), em=np.array([.12, .12, .13], np.float32)))
tile('conc', plain(C('8a8783'), em=WARM * .03))
tile('soffit', plain(SOFFIT, em=WARM * .45))
tile('roof', plain(C('5a5c5e'), noise=.15))
tile('lawn', plain(C('4a6a34'), noise=.25, em=np.array([.05, .06, .02], np.float32)))
tile('leaf', plain(C('3a5528'), noise=.3, em=np.array([.08, .09, .03], np.float32)))
tile('plant', plain(C('a4a6a8'), noise=.1, em=np.array([.03, .03, .035], np.float32)))
tile('canopy', canopy(30, 30))
tile('under', plain(C('8a7050'), em=WARM * .5))
tile('podium', lambda: louvred(30, 14, 4.6, 'office', 0, 0))
RECT, ALB, SRF, EMI = pack()

# ------------------------------------------------------------------ shell
class Mesh:
    def __init__(s): s.P, s.N, s.UV, s.I = [], [], [], []
    def uv(s, t, a, b):
        x, y, w, h = RECT[t]
        return ((x + .5 + a * (w - 1)) / AW, (y + .5 + (1 - b) * (h - 1)) / AH)
    def quad(s, p, t, uv=((0, 0), (1, 0), (1, 1), (0, 1)), n=None):
        """p: bottom-left, bottom-right, top-right, top-left seen from outside."""
        p = [np.asarray(q, float) for q in p]
        if n is None:
            n = np.cross(p[1] - p[0], p[3] - p[0]); l = np.linalg.norm(n)
            if l < 1e-9: return
            n = n / l
        i = len(s.P)
        for q, (a, b) in zip(p, uv): s.P.append(q); s.N.append(n); s.UV.append(s.uv(t, a, b))
        s.I += [i, i + 1, i + 2, i, i + 2, i + 3]

class Builder:
    def __init__(s, M, T, lod): s.M, s.T, s.lod = M, T, lod
    def w(s, u, v, y):
        f = s.T['fr']; q = f['o'] + f['u'] * u + f['v'] * v
        return np.array([q[0] - ORIGIN[0], y, q[1] - ORIGIN[2]])
    def face(s, pts, t, out, uv=((0, 0), (1, 0), (1, 1), (0, 1))):
        """Quad in local coordinates, wound to face `out` (local direction)."""
        p = [s.w(*q) for q in pts]
        f = s.T['fr']; o = f['u'] * out[0] + f['v'] * out[1]; o = np.array([o[0], out[2], o[1]])
        n = np.cross(p[1] - p[0], p[3] - p[0])
        uv = list(uv)
        if n @ o < 0: p = [p[1], p[0], p[3], p[2]]; uv = [uv[1], uv[0], uv[3], uv[2]]
        s.M.quad(p, t, uv)
    def box(s, u0, u1, v0, v1, y0, y1, t, top=None, bot=None, skip=''):
        if 's' not in skip: s.face([(u0, v0, y0), (u0, v1, y0), (u0, v1, y1), (u0, v0, y1)], t, (-1, 0, 0))
        if 'n' not in skip: s.face([(u1, v1, y0), (u1, v0, y0), (u1, v0, y1), (u1, v1, y1)], t, (1, 0, 0))
        if 'w' not in skip: s.face([(u1, v0, y0), (u0, v0, y0), (u0, v0, y1), (u1, v0, y1)], t, (0, -1, 0))
        if 'e' not in skip: s.face([(u0, v1, y0), (u1, v1, y0), (u1, v1, y1), (u0, v1, y1)], t, (0, 1, 0))
        if 't' not in skip: s.face([(u0, v0, y1), (u1, v0, y1), (u1, v1, y1), (u0, v1, y1)], top or t, (0, 0, 1))
        if 'b' not in skip: s.face([(u0, v0, y0), (u1, v0, y0), (u1, v1, y0), (u0, v1, y0)], bot or t, (0, 0, -1))
    def beam(s, a, b, r, t='steel', sides=4):
        a, b = s.w(*a), s.w(*b); d = b - a; l = np.linalg.norm(d)
        if l < 1e-6: return
        d /= l
        ref = np.array([0, 1., 0]) if abs(d[1]) < .9 else np.array([1., 0, 0])
        e1 = np.cross(d, ref); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1)
        if sides == 2:
            for e in (e1, e2):
                q = [a - e * r, a + e * r, b + e * r, b - e * r]
                s.M.quad(q, t); s.M.quad([q[1], q[0], q[3], q[2]], t)
            return
        c = [(e1 + e2) * r, (e2 - e1) * r, (-e1 - e2) * r, (e1 - e2) * r]
        for i in range(4):
            p, q = c[i], c[(i + 1) % 4]
            s.M.quad([a + p, a + q, b + q, b + p], t)

def tower(M, T, lod):
    B = Builder(M, T, lod); n = T['name']; hw = T['W'] / 2; ln = T['lean']
    # v of the raked and the upright face.
    vr = lambda y: ln * (hw - float(inset(T, y)))
    vf = lambda y: -ln * hw
    vs = lambda y: ln * (hw + screen(T, y))
    segs = [4, 2, 1][lod]
    for hi, (u0, u1, top) in enumerate(T['halves']):
        bl = blocks(T, top)
        for bi, (a, b) in enumerate(bl):
            lk = f'{n}l{bi}' if bi < len(T['gardens']) else f'{n}l{bi}{hi}'
            lw = max(h[1] - h[0] for h in T['halves']); fu = (u1 - u0) / lw
            ys = np.linspace(a, b, segs + 1)
            for k in range(segs):
                y0, y1 = ys[k], ys[k + 1]; t0, t1 = k / segs, (k + 1) / segs
                # End faces, seen from outside.
                for u, sgn, outer in ((u0, -1, hi == 0), (u1, 1, hi == 1)):
                    # Seen from the south (-u) east is on the right; from the north west is.
                    L, R = ((lambda y: min(vr(y), vf(y))), (lambda y: max(vr(y), vf(y)))) if sgn < 0 else ((lambda y: max(vr(y), vf(y))), (lambda y: min(vr(y), vf(y))))
                    t = endkey(n, hi, bi) if outer else f'{n}i'
                    B.face([(u, L(y0), y0), (u, R(y0), y0), (u, R(y1), y1), (u, L(y1), y1)], t, (sgn, 0, 0), ((0, t0), (1, t0), (1, t1), (0, t1)))
                for side, f in ((ln, vr), (-ln, vf)):
                    ua, ub = (u0, u1) if side > 0 else (u1, u0)
                    s0, s1 = (0, 1 if n == 'n' else fu) if side > 0 else (1, 1 - fu)
                    B.face([(ua, f(y0), y0), (ub, f(y0), y0), (ub, f(y1), y1), (ua, f(y1), y1)], lk + 'r' if n == 'n' and side == ln else lk, (0, side, 0), ((s0, t0), (s1, t0), (s1, t1), (s0, t1)))
                    if lod == 0 and not (n == 'n' and side == ln):
                        # Projecting louvre bands.
                        fl = max(1, round((b - a) / T['storey'])); fh = (b - a) / fl
                        for i in range(fl):
                            y = a + i * fh
                            if y0 <= y < y1:
                                v = f(y); B.box(u0, u1, min(v, v + side * .7), max(v, v + side * .7), y + .3, y + 1.6, 'band', skip='w' if side > 0 else 'e')
            lo, hi_ = sorted((vr(a), vf(a))); lo2, hi2 = sorted((vr(b), vf(b)))
            B.face([(u0, lo2, b), (u1, lo2, b), (u1, hi2, b), (u0, hi2, b)], 'lawn' if bi < len(bl) - 1 else 'roof', (0, 0, 1))
            if a > 0: B.face([(u0, lo, a), (u1, lo, a), (u1, hi_, a), (u0, hi_, a)], 'soffit', (0, 0, -1))
        for gi, (a, b) in enumerate(T['gardens']):
            lo, hi_ = sorted((vr(b), vf(b))); ins = 7
            B.box(u0 + ins, u1 - ins, lo + ins, hi_ - ins, a, b, f'{n}g', skip='tb')
            cols = 4 if lod < 2 else 3
            for i in range(cols):
                for j in range(cols):
                    if 0 < i < cols - 1 and 0 < j < cols - 1: continue
                    cu = u0 + 3 + (u1 - u0 - 6) * i / (cols - 1); cv = lo + 3 + (hi_ - lo - 6) * j / (cols - 1)
                    B.box(cu - .6, cu + .6, cv - .6, cv + .6, a, b, 'conc', skip='tb')
            if lod < 2:
                r = np.random.default_rng(gi * 7 + hi)
                for i in range(8 if lod == 0 else 5):
                    cu = r.uniform(u0 + 2, u1 - 2); cv = (lo + 1.5) if i % 2 else (hi_ - 1.5); s_ = r.uniform(1.2, 2.2)
                    B.box(cu - s_, cu + s_, cv - 1.2, cv + 1.2, a, a + r.uniform(2, 4.5), 'leaf', skip='b')
        # Roof plant.
        lo, hi_ = sorted((vr(top), vf(top)))
        B.box(u0 + 6, u1 - 6, lo + 6, hi_ - 6, top, top + 4, 'plant', top='roof', skip='b')
        if n == 's': B.box(u0 + 9, u1 - 9, lo + 12, hi_ - 12, top + 4, top + 10, 'plant', top='roof', skip='b')
    # Bridges across the slot.
    g0, g1 = T['halves'][0][1], T['halves'][1][0]
    for a, b in T['gardens']:
        lo, hi_ = sorted((vr(a), vf(a)))
        B.box(g0, g1, lo + 6, hi_ - 6, a - 1.5, a, 'conc', top='lawn', bot='soffit', skip='sn')

    # Exoskeleton.
    r = [.3, .4, .6][lod]; sides = 4
    rc = [.35, .5, .85][lod]  # Crown members stay over a pixel wide so they hold together.
    steps = [14, 8, 4][lod] if n == 's' else [14, 8, 4][lod]
    for hi, (u0, u1, top) in enumerate(T['halves']):
        peak = T['crown'] - (max(h[2] for h in T['halves']) - top)
        low = top + (8 if n == 's' else 4)
        a0, a1 = u0 - .6, u1 + .6
        ribs = ([6, 6, 6] if n == 'n' else [6, 5, 3])[lod]
        ys = np.linspace(8, top, steps)
        for i in range(ribs):
            u = a0 + (a1 - a0) * i / (ribs - 1)
            edge = i in (0, ribs - 1)
            rr = r * 1.2 if edge else [.25, .28, .36][lod]
            lit = 'line' if n == 'n' else 'steel'
            if n == 'n' and not edge:
                # Interior ribs cross only the open gardens; elsewhere they are baked on the facade.
                for g0_, g1_ in T['gardens']: B.beam((u, vr(g0_), g0_), (u, vr(g1_), g1_), rr, lit, sides)
                B.beam((u, vr(top), top), (u, vs(peak), peak), max(rr, rc * .7), lit, sides); continue
            for y0, y1 in zip(ys, ys[1:]): B.beam((u, vs(y0), y0), (u, vs(y1), y1), rr, lit, sides)
            B.beam((u, vs(top), top), (u, vs(peak), peak), max(rr, rc), 'line' if n == 'n' else 'tip', sides)
        # Rungs of the screen, seen edge-on from the ends.
        gap = T['storey'] * [1, 2, 4][lod]
        for y in np.arange(12, peak - 1, gap):
            for u in (a0, a1): B.beam((u, vs(y), y), (u, vr(min(y, top)), y), r * .8, sides=sides)
            if lod == 0: B.beam((a0, vs(y), y), (a1, vs(y), y), r * .7, sides=sides)
        # Upright posts on the other side.
        vo = vf(0) - ln * 1.6
        posts = [5, 4, 3][lod]
        for i in range(posts):
            u = a0 + (a1 - a0) * i / (posts - 1)
            B.beam((u, vo, 0 if i in (0, posts - 1) else top), (u, vo, low), r * 1.1 if i in (0, posts - 1) else rc, sides=sides)
        # Sloping roof lattice.
        ytop = peak - 4
        P = lambda u, t: (u, vs(ytop) + (vo - vs(ytop)) * t, ytop + (low - ytop) * t)
        for i in range(posts):
            u = a0 + (a1 - a0) * i / (posts - 1); B.beam(P(u, 0), P(u, 1), rc, 'steelw', sides)
        cross = [12, 8, 4][lod]
        for i in range(cross):
            t = i / (cross - 1); B.beam(P(a0, t), P(a1, t), rc * .9, 'steelw', sides)
        # Posts under the lattice on both ends close the frame.
        for u in (a0, a1):
            for i in range(1, [5, 4, 3][lod]):
                _, v, y = P(u, i / [5, 4, 3][lod]); B.beam((u, v, top), (u, v, y), rc * .8, 'steelw', sides)
    # Podium under a wave of canopy.
    if T['podium']:
        L = T['podium']
        B.box(-L + 6, -2, -hw + 8, hw - 8, 0, 12, 'podium', top='roof', skip='b')
        nu, nv = [(12, 6), (8, 4), (4, 3)][lod]
        def cp(i, j):
            u = -L + L * i / nu; v = -hw - 4 + (2 * hw + 6) * j / nv
            return (u, v, 8 + 14 * math.sin(math.pi * j / nv) ** .8 + 4 * math.sin(i / nu * 5) + 6 * (i / nu) ** 3)
        for i in range(nu):
            for j in range(nv):
                q = [cp(i, j), cp(i + 1, j), cp(i + 1, j + 1), cp(i, j + 1)]
                B.face(q, 'canopy', (0, 0, 1), ((i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)))
                B.face(q, 'under', (0, 0, -1))

def encode(M):
    P = np.array(M.P, np.float32); N = np.array(M.N); UV = np.array(M.UV); I = np.array(M.I, np.uint32)
    rec = np.zeros(len(P), dtype=[('p', '<f4', 3), ('n', 'i1', 4), ('t', '<u2', 2)])
    rec['p'] = P; rec['n'][:, :3] = np.round(N * 127); rec['t'] = np.round(UV * 65535)
    return rec.tobytes() + I.tobytes(), dict(nv=len(P), ni=len(I))

def img(a, fmt, **kw):
    b = io.BytesIO(); Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(b, fmt, **kw); return b.getvalue()

blobs, head = [], dict(origin=ORIGIN.tolist(), lods=[], maps={}, size=[AW, AH])
def add(b):
    o = sum(len(x) for x in blobs); blobs.append(b + b'\0' * (-len(b) % 4)); return [o, len(b)]
for lod in range(3):
    M = Mesh()
    for T in (SOUTH, NORTH): tower(M, T, lod)
    b, h = encode(M); h['at'] = add(zlib.compress(b, 9)); head['lods'].append(h)
    print(f'LOD{lod}: {h["ni"] // 3} tris, {h["at"][1] // 1024} KB')
# Glass cover travels in its own channel-safe map so the colour stays clean.
EMAX = 2.0
head['emax'] = EMAX
head['maps']['albedo'] = add(img(ALB[..., :3], 'JPEG', quality=90))
head['maps']['surface'] = add(img(SRF, 'WEBP', quality=90))
G = np.dstack([ALB[..., 3]] * 3)
# Emission and glass cover share one map: light level, warmth, glass.
lum = EMI.max(-1); warm = np.where(lum > 1e-3, np.clip((EMI[..., 0] - EMI[..., 2]) / np.maximum(lum, 1e-3) * 1.4 + .3, 0, 1), .5)
warm = np.where(lum > 1e-3, warm, ndimage.maximum_filter(np.where(lum > 1e-3, warm, 0), 5))
head['maps']['light'] = add(img(np.dstack([np.sqrt(lum / EMAX), warm, ALB[..., 3]]), 'WEBP', quality=92))
for k, v in head['maps'].items(): print(k, v[1] // 1024, 'KB')
hj = json.dumps(head).encode(); hj += b' ' * (-len(hj) % 4)
open(OUT, 'wb').write(struct.pack('<I', len(hj)) + hj + b''.join(blobs))
if len(sys.argv) > 2:
    Image.fromarray((np.clip(ALB[..., :3], 0, 1) * 255).astype(np.uint8)).save(sys.argv[2] + '-a.jpg')
    Image.fromarray((np.clip(EMI, 0, 1) ** .5 * 255).astype(np.uint8)).save(sys.argv[2] + '-e.jpg')
    Image.fromarray((np.clip(SRF, 0, 1) * 255).astype(np.uint8)).save(sys.argv[2] + '-s.jpg')
