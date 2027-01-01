"""The shared module library. Each module is modelled in frame coordinates: x along the wall, y up, z outward.
Surfaces in tint slot 1 or 2 are baked neutral and take the placement's colours. Openings stay empty:
the kit draws its own glazing and interior in each `pane`."""
import math
from contextlib import contextmanager
import numpy as np

NEUTRAL = .5          # linear albedo of tintable surfaces
N = '#bcbcbc'
NIGHT = 1.4
WHITE = '#fff4e8'
RELIEF = (.06, .16)   # one projection setting for all modules keeps the bake short
FAR = (.1, .4)


def materials(k):
    M = k.material
    # tintable
    M('render', N, .8, tex='painted_plaster_wall', size=2.5, con=.7, bump=.6, bevel=.015, wear=.35, slot=1)
    M('stone', N, .55, tex='Granite002A', size=1.6, con=.8, bump=.4, bevel=.01, wear=.2, slot=1)
    M('panel', N, .42, tex='Metal009', size=2., con=.25, bump=0, bevel=.01, wear=.15, slot=1)
    M('trim', N, .6, tex='painted_concrete_02', size=2., con=.5, bump=.4, bevel=.012, wear=.25, slot=2)
    M('trimstone', N, .5, tex='Granite002A', size=1.6, con=.8, bump=.4, bevel=.01, wear=.2, slot=2)
    M('board', N, .4, bevel=.01, slot=2)
    M('clad2', N, .42, tex='Metal009', size=2., con=.25, bump=0, bevel=.01, slot=2)
    M('blade', N, .45, metal=.3, slot=2)
    M('sheen', N, .45, metal=.25, tex='Metal011', size=3., con=.3, bump=0, bevel=.01, slot=1)
    M('plain', N, .75, tex='plastered_wall_04', size=3., con=.5, bump=.4, bevel=.015, wear=.2, slot=1)
    M('pave', N, .7, tex='concrete_floor_worn_001', size=3., con=.6, bump=.5, slot=1, dens=.5)
    # fixed
    M('frame', '#34383c', .4, metal=.4, dens=.6)
    M('alu', '#a8acae', .35, metal=.6, dens=.6)
    M('steel', '#a4a8aa', .36, metal=.55, tex='Metal009', size=1.5, con=.3, bump=0, dens=.7)
    M('dark', '#55585a', .5, metal=.3, dens=.7)
    M('slat', '#6c7480', .45, metal=.3, dens=.7)
    M('joint', '#3a3a3a', .9, dens=.4)
    M('void', '#1c1d1e', .9)
    M('deck', '#4a4a48', .9)
    M('decklamp', '#e8e8e4', .5, emit=WHITE, glow=2.5, day=.25)
    M('lamp', '#f0ece4', .4, emit=WHITE, glow=3.5, day=.2)
    M('strip', '#f0ece4', .4, emit=WHITE, glow=2., day=.1)
    M('glass', '#5a6c70', .14, metal=.5, dens=.4)
    M('red', '#a3262a', .45, dens=.6)
    M('yellow', '#c8a030', .6, dens=.6)
    # interiors of deep vestibules keep some of their light by day
    M('hallwall', '#a39c8c', .5, tex='painted_plaster_wall', size=2.5, con=.5, bump=.3, fill=.3, dens=.7)
    M('hallceil', '#a4a4a0', .6, fill=.3, dens=.5)
    M('hallfloor', '#6e6c68', .3, tex='Granite002A', size=1.6, con=.8, bump=.2, fill=.3, dens=.6)
    M('infloor', '#6a6662', .35, tex='Granite002A', size=1.6, con=.8, bump=.2, fill=.3, dens=.6)
    M('indark', '#4a403a', .6, tex='concrete_wall_008', size=2.5, con=.8, bump=.3, fill=.3, dens=.7)
    M('inceil2', '#3a3430', .7, fill=.3, dens=.5)
    M('wood', '#4c3a2e', .55, tex='teak_veneer', size=1.5, con=.8, bump=.2, fill=.3, dens=.8)
    M('bronze', '#4e3c30', .4, metal=.5, dens=.6)
    M('brass', '#b08c58', .35, metal=.6, dens=.6)
    M('course', N, .6, tex='painted_plaster_wall', size=2.5, con=.5, bump=.3, bevel=.01, wear=.35, slot=1)
    M('leaf', N, .38, tex='Metal009', size=2., con=.3, bump=0, bevel=.01, wear=.35, slot=2)
    M('weathered', N, .6, metal=.15, tex='concrete_wall_008', size=3., con=1.1, bump=.3, bevel=.01, wear=.35, slot=1)
    M('asphalt', N, .85, tex='concrete_floor_worn_001', size=2., con=1.2, bump=.6, slot=1, dens=.5)
    M('granite', '#7c7e80', .5, tex='Granite002A', size=1.2, con=1., bump=.3, dens=.8)
    M('nosing', '#2c2e30', .6, dens=.5)
    M('plinth', '#b4b2aa', .65, tex='painted_concrete_02', size=2., con=.5, bump=.3, wear=.4, dens=.7)
    M('edge', '#7c8888', .3, metal=.3, dens=.4)
    M('blue', '#1f4fa8', .45, dens=.6)
    M('amber', '#d8a020', .5, dens=.6)
    M('orange', '#c8782a', .5, dens=.6)
    M('paper', '#d8d8d4', .6, dens=.6)
    M('screen', '#30383c', .3, emit='#c8dcf0', glow=.5, day=.3, dens=.6)
    M('glowline', '#e8d8c0', .4, emit=WHITE, glow=1.2, day=.3, dens=.5)
    M('shade', '#3a3e44', .8, dens=.4)
    M('clear', '#a8c0c0', .05, clear=True)
    M('ctx', '#8a8884', .8)
    M('ctxglass', '#2a3034', .3)


MODULES = {}


class Mod:
    def __init__(self, id, kind, w, h, about, fn, around, dens, ground, back, roof=0.):
        self.id, self.kind, self.w, self.h, self.about, self.fn = id, kind, w, h, about, fn
        self.around, self.dens, self.ground, self.back, self.roof = around, dens, ground, back, roof

    def pane(self, x0, y0, x1, y1, z):
        """Opening for the kit's glazing."""
        if not self.k.ghost: self.panes.append((x0, y0, x1, y1, z))
        with self.k.context(), self.k.using('ctxglass'): self.k.rect(x0, y0, x1, y1, z - .01)

    def sign(self, x0, y0, x1, y1, z):
        if not self.k.ghost: self.signs.append((x0, y0, x1, y1, z))

    def surround(self):
        k, w, h = self.k, self.w, self.h
        with k.using('ctx'):
            if self.ground: k.quad((-8, -.01, 10), (w + 8, -.01, 10), (w + 8, -.01, -12), (-8, -.01, -12))
            if self.roof: k.quad((-8, h + .02, -8), (w + 8, h + .02, -8), (w + 8, h + .02, self.roof), (-8, h + .02, self.roof))
            if self.kind in ('column', 'canopy'):
                k.rect(-8, -6, w + 8, h + 8, -self.back)
            if self.kind == 'column': k.quad((-8, h, -8), (8, h, -8), (8, h, .6), (-8, h, .6))
            if self.kind == 'soffit':
                k.rect(-8, -5, w + 8, 0, -h); k.quad((-8, -4.8, 8), (w + 8, -4.8, 8), (w + 8, -4.8, -h), (-8, -4.8, -h))
            if self.kind == 'floor':
                k.rect(-8, 0, w + 8, 5, -h); k.quad((-8, 4.8, -h), (w + 8, 4.8, -h), (w + 8, 4.8, 0), (-8, 4.8, 0))


def module(id, kind, w, h, about, around=None, dens=1., ground=None, back=0., roof=0.):
    """`roof`: depth of the arcade this module is baked under."""
    def deco(fn):
        ar = around if around is not None else {'upper': [(-1, 0), (1, 0), (0, 1), (0, -1)], 'ground': [(-1, 0), (1, 0)] + ([] if roof else [(0, 1)])}.get(kind, [])
        MODULES[id] = Mod(id, kind, w, h, about, fn, ar, dens, kind in ('ground', 'column', 'floor') if ground is None else ground, back, roof)
        return fn
    return deco


# ---------- helpers ----------
@contextmanager
def stand(k, x=0, y=0, z=0):
    """Upright frame (z up) inside a facade frame."""
    with k.frame(np.array([[1, 0, 0, x], [0, 0, 1, y], [0, -1, 0, z], [0, 0, 0, 1.]])): yield


def cut(r, holes):
    """Rectangles left of r once the holes are removed."""
    out = [r]
    for h in holes:
        nxt = []
        for a, b, c, d in out:
            if h[0] >= c or h[2] <= a or h[1] >= d or h[3] <= b: nxt.append((a, b, c, d)); continue
            p, q = max(a, h[0]), min(c, h[2])
            nxt += [s for s in ((a, b, p, d), (q, b, c, d), (p, b, q, h[1]), (p, h[3], q, d)) if s[2] - s[0] > .004 and s[3] - s[1] > .004]
        out = nxt
    return out


def face(a, b, c, d, z): return ((a, b, z), (c, b, z), (c, d, z), (a, d, z))


def blocks(k, x0, y0, x1, y1, cells, z=0., mat='stone', gap=.04, depth=.03, holes=(), groove=.7, sides='', far=True):
    """Jointed cladding as real geometry. `cells` = [(x0, y0, x1, y1, tint, lift)] tile the area; each is a raised block
    whose sloped edges run down into a groove `depth` behind z. Edges on the outline stay flush unless named in `sides`."""
    if len(holes) == 1 and (holes[0][2] - holes[0][0]) * (holes[0][3] - holes[0][1]) > .4 * (x1 - x0) * (y1 - y0):
        # around one large opening each strip gets its own chart
        for p, q, r, s in cut((x0, y0, x1, y1), holes):
            sub = [(max(a, p), max(b, q), min(c, r), min(d, s), t, l) for a, b, c, d, t, l in cells if a < r and c > p and b < s and d > q]
            blocks(k, p, q, r, s, sub, z, mat, gap, depth, (), groove, '', far)
        return
    F, g, low = [], gap / 2, z - depth
    for a, b, c, d, t, lift in cells:
        for p, q, r, s in cut((a, b, c, d), holes):
            top = z + lift
            # no groove against an opening or the outline
            L = 0 if abs(p - a) > 1e-6 or (abs(p - x0) < 1e-6 and 'l' not in sides) else g
            R = 0 if abs(r - c) > 1e-6 or (abs(r - x1) < 1e-6 and 'r' not in sides) else g
            B = 0 if abs(q - b) > 1e-6 or (abs(q - y0) < 1e-6 and 'b' not in sides) else g
            T = 0 if abs(s - d) > 1e-6 or (abs(s - y1) < 1e-6 and 't' not in sides) else g
            if r - p < L + R + .04 or s - q < B + T + .04: F.append((face(p, q, r, s, z), t)); continue
            O = [(p, q), (r, q), (r, s), (p, s)]
            M = [(p + L * .4, q + B * .4), (r - R * .4, q + B * .4), (r - R * .4, s - T * .4), (p + L * .4, s - T * .4)]
            I = [(p + L, q + B), (r - R, q + B), (r - R, s - T), (p + L, s - T)]
            F.append((tuple((*v, top) for v in I), t))
            for i, on in enumerate((B, R, T, L)):
                if not on: continue
                j = (i + 1) % 4
                F.append((((*O[i], low), (*O[j], low), (*M[j], low), (*M[i], low)), groove))
                F.append((((*M[i], low), (*M[j], low), (*I[j], top), (*I[i], top)), (groove + t) / 2))
    with k.using(mat): k.sheet(F, x0, y0, x1, y1, [face(*r, z) for r in cut((x0, y0, x1, y1), holes)] if far else None)


def tiles(k, x0, y0, x1, y1, z, mat, tw, th, gap=.04, stagger=0., vary=.06, depth=.03, groove=.7, holes=(), lift=0., flat=False, back='joint', sides=''):
    """Jointed cladding. Near the camera every panel is geometry; `flat` keeps a projection for floors and ceilings."""
    nx, ny = max(1, round((x1 - x0) / tw)), max(1, round((y1 - y0) / th)); a, b = (x1 - x0) / nx, (y1 - y0) / ny
    cells = []
    for i in range(nx):
        y = y0 - (i * stagger % 1) * b
        while y < y1 - .01:
            cells.append((x0 + i * a, max(y0, y), x0 + (i + 1) * a, min(y1, y + b), 1 - k.rng.random() * vary, k.rng.random() * lift)); y += b
    if not flat: return blocks(k, x0, y0, x1, y1, cells, z, mat, gap, depth, holes, groove, sides)
    with k.relief(*RELIEF):
        with k.using(back): k.rect(x0, y0, x1, y1, z - .03)
        with k.using(mat):
            for p, q, r, s, t, _ in cells:
                with k.tinted(t): k.box(p + gap / 2, q + gap / 2, z - .03, r - gap / 2, s - gap / 2, z, skip='-z', bev=.006)
        with k.hull(), k.using(mat): k.rect(x0, y0, x1, y1, z)


def louvre(k, x0, y0, x1, y1, z, mat='blade', back='void', pitch=.12, frame='dark', d=.1):
    """Angled blades with a lip over a dark backing, modelled near the camera and projected onto one face far away."""
    n = max(2, int((y1 - y0) / pitch)); p = (y1 - y0) / n; f = min(.06, (y1 - y0) / 8); lip = min(.025, p * .2)
    with k.lod(1):
        with k.using(back): k.rect(x0, y0, x1, y1, z - d, dens=.4)
        with k.using(mat), k.reuse(f'blade{round(y0, 1)}{round(x1 - x0, 1)}'):
            for i in [n // 2] + [i for i in range(n) if i != n // 2]:
                y = y0 + i * p; a, b = x0 + f, x1 - f; zf, zb = z + .02, z - d + .01
                k.grid([[(a, y - lip, zf), (b, y - lip, zf)], [(a, y, zf), (b, y, zf)], [(a, y + p * .9, zb), (b, y + p * .9, zb)]], smooth=False, dens=.5)
                k.quad((a, y + p * .9, zb), (b, y + p * .9, zb), (b, y - lip, zf), (a, y - lip, zf), dens=.3)
        with k.using(frame):
            for a, b, c, e in ((x0, y0, x1, y0 + f), (x0, y1 - f, x1, y1), (x0, y0 + f, x0 + f, y1 - f), (x1 - f, y0 + f, x1, y1 - f)): k.box(a, b, z - d, c, e, z + .04, skip='-z', dens=.6)
            m = max(1, round((x1 - x0) / 1.6))
            for i in range(1, m): c = x0 + i * (x1 - x0) / m; k.box(c - .03, y0 + f, z - d, c + .03, y1 - f, z + .04, skip='-z -y +y', dens=.6)
    with k.distant(*FAR), k.using(mat): k.rect(x0, y0, x1, y1, z, dens=.6)


def bars(k, x0, y0, x1, y1, z, pitch=1.5, rows=(), mat='frame', t=.07, d=.1, edge=True):
    """Mullions and transoms in front of an opening."""
    n = max(1, round((x1 - x0) / pitch))
    with k.using(mat), k.lod(1), k.reuse('bar'):
        for i in range(0 if edge else 1, n + 1 if edge else n):
            c = min(max(x0 + i * (x1 - x0) / n, x0 + t / 2), x1 - t / 2); k.box(c - t / 2, y0, z - .02, c + t / 2, y1, z + d, skip='-z -y +y')
        for y in (*rows, *((y0 + t / 2, y1 - t / 2) if edge else ())):
            k.box(x0, y - t / 2, z - .02, x1, y + t / 2, z + d * .8, skip='-z -x +x')
    with k.using(mat), k.lod(2), k.reuse('bar2'):
        for i in range(1, n): c = x0 + i * (x1 - x0) / n; k.rect(c - t / 2, y0, c + t / 2, y1, z + d)
        for y in rows: k.rect(x0, y - t / 2, x1, y + t / 2, z + d)


def doors(k, c, y0, z, w=2., h=2.5, mat='alu'):
    """Pair of glazed doors with pull handles."""
    a, b = c - w / 2, c + w / 2
    with k.using(mat), k.lod(1):
        for x in (a, c, b): k.box(x - .05, y0, z - .02, x + .05, y0 + h, z + .1, skip='-z -y')
        k.box(a, y0 + h - .06, z - .02, b, y0 + h + .08, z + .12, skip='-z')
        k.box(a, y0, z - .02, b, y0 + .16, z + .08, skip='-z -y')
    with k.using('steel'), k.lod(1), k.reuse('handle'):
        for x in (c - .16, c + .16): k.box(x - .02, y0 + .8, z + .14, x + .02, y0 + 1.7, z + .18)


def lamp_down(k, x, y, z, power=60, r=.1):
    """Recessed downlight in a soffit at height y."""
    with k.using('lamp'), k.lod(1), k.reuse('lamp'): k.quad((x - r, y - .01, z - r), (x + r, y - .01, z - r), (x + r, y - .01, z + r), (x - r, y - .01, z + r))
    k.light((x, y - .08, z), power, WHITE, 'SPOT', to=(x, y - 2, z), cone=110, size=.08, blend=.8)


def spill(k, x0, y0, x1, y1, z, power=80):
    """Light leaving a glazed opening."""
    k.light(((x0 + x1) / 2, (y0 + y1) / 2, z + .05), power, WHITE, 'AREA', to=((x0 + x1) / 2, (y0 + y1) / 2, z + 2), dims=(x1 - x0, y1 - y0))


def wash(k, power=45):
    """Light from two ceiling fittings in front of the wall."""
    for x in (1.5, 4.5): k.light((x, GH - .1, 1.2), power, WHITE, 'SPOT', to=(x, 0, .9), cone=100, size=.15, blend=1.)


def sconce(k, x, y, z, power=25):
    """Up-and-down wall light."""
    with k.using('dark'), k.lod(1): k.box(x - .07, y - .18, z, x + .07, y + .18, z + .12, skip='-z')
    with k.using('lamp'), k.lod(1): k.rect(x - .05, y - .14, x + .05, y + .14, z + .125)
    for s in (1, -1): k.light((x, y + s * .25, z + .1), power, WHITE, 'SPOT', to=(x, y + s * 2, z), cone=70, size=.05, blend=.7)


# ---------- ground floor ----------
GW, GH = 6., 4.8


@module('lobby-glass', 'ground', GW, GH, 'Full-height lobby glazing 0.45 m behind clad piers, with deep mullions and a projecting fascia.')
def _(m):
    k = m.k; a, b, t, z = .35, GW - .35, 4.1, -.45
    tiles(k, 0, 0, a, GH, 0, 'stone', .35, 1.2); tiles(k, b, 0, GW, GH, 0, 'stone', .35, 1.2)
    tiles(k, a, t, b, GH, .12, 'trimstone', 1.3, .7)
    with k.using('stone'): k.reveal(a, 0, b, t, z, 0, 'b t')
    with k.using('trimstone'):
        k.reveal(a, 0, b, t, z, .12, 'b l r'); k.box(a, t, 0, b, GH, .12, skip='-z +z -y')
    m.pane(a, 0, b, t, z); bars(k, a, 0, b, t, z, 1.75, (2.9,), 'frame', .09, .2)
    spill(m.k, a, .3, b, t - .2, z, 120)


@module('lobby-entry', 'ground', GW, GH, 'Entrance portal with a pair of doors, side lights and a name band.')
def _(m):
    k = m.k; a, b, t, z = .7, GW - .7, 3.7, -.6
    tiles(k, 0, 0, a, GH, 0, 'stone', .7, 1.2); tiles(k, b, 0, GW, GH, 0, 'stone', .7, 1.2); tiles(k, a, t, b, GH, 0, 'stone', 1.15, 1.1)
    with k.using('trim'):
        k.box(a - .2, 0, 0, a, t + .2, .25, skip='-z -y'); k.box(b, 0, 0, b + .2, t + .2, .25, skip='-z -y'); k.box(a, t, 0, b, t + .2, .25, skip='-z -x +x')
        k.reveal(a, 0, b, t, z, 0, 'b')
    m.sign(a + .3, t + .35, b - .3, GH - .15, .02)
    m.pane(a, 0, b, t, z); bars(k, a, 0, b, t, z, 4.6, (2.75,), 'alu'); doors(k, GW / 2, 0, z, 2.2, 2.7)
    with k.using('alu'), k.lod(1):
        for x in (GW / 2 - 1.1, GW / 2 + 1.1): k.box(x - .04, 2.75, z, x + .04, t, z + .1, skip='-z -y +y')
    for x in (1.8, 4.2): lamp_down(k, x, t, -.3, 50)
    spill(k, a, .3, b, 3.4, z, 140)


@module('shop-front', 'ground', GW, GH, 'Shopfront with a fascia board, stall riser and an off-centre door.', dens=.45)
def _(m):
    k = m.k; a, b, t, z = .3, GW - .3, 3.4, -.25
    with k.using('render'):
        k.panel(0, 0, GW, GH, [(a, 0, b, t)]); k.reveal(a, 0, b, t, z, 0, 'b')
    with k.using('board'): k.box(a - .1, t + .12, 0, b + .1, t + 1.05, .14, skip='-z')
    m.sign(a + .15, t + .22, b - .15, t + .95, .16)
    with k.using('trimstone'): k.box(a, 0, z, 3.9, .45, z + .12, skip='-z -y -x')
    m.pane(a, 0, b, t, z); bars(k, a, .45, 3.9, t, z, 1.8, (2.7,)); bars(k, 3.9, 2.7, b, t, z, 2, (), edge=False)
    with k.using('frame'), k.lod(1): k.box(3.9, 2.66, z, b, 2.74, z + .08, skip='-z')
    doors(k, 4.8, 0, z, 1.7, 2.6, 'frame')
    for x in (1.3, 3, 4.7): lamp_down(k, x, t, -.12, 30, .06)
    spill(k, a, .5, b, 3.2, z, 110)


@module('wall-clad', 'ground', GW, GH, 'Jointed stone cladding between projecting piers, over a darker plinth and under a cornice.')
def _(m):
    k = m.k
    tiles(k, .3, .5, GW - .3, GH - .35, -.12, 'stone', 1.35, .8, gap=.04, depth=.035)
    with k.using('stone'):
        for x in (0, GW - .3): k.box(x, 0, -.12, x + .3, GH, .06, skip='-z -y +y')
    with k.using('trimstone'):
        k.box(.3, 0, -.12, GW - .3, .5, .0, skip='-z -y -x +x'); k.box(.3, GH - .35, -.12, GW - .3, GH, .14, skip='-z +y')
    sconce(k, GW / 2, 2.6, -.12)


@module('wall-plain', 'ground', GW, GH, 'Plain rendered wall with a skirting and one bulkhead light.', dens=.4)
def _(m):
    k = m.k
    tiles(k, 0, .25, GW, GH, 0, 'plain', 6, .65, gap=.035, vary=.03, depth=.02, groove=.8)
    with k.using('trimstone'): k.rect(0, 0, GW, .25)
    wash(k)


@module('wall-door', 'ground', GW, GH, 'Plain rendered wall with one flush door and a small plate beside it.', dens=.4)
def _(m):
    k = m.k
    tiles(k, 0, .25, GW, GH, 0, 'plain', 6, .65, gap=.035, vary=.03, depth=.02, groove=.8)
    with k.using('trimstone'): k.rect(0, 0, GW, .25)
    with k.using('dark'): k.box(1.9, 0, 0, 3.1, 2.4, .04, skip='-z -y')
    with k.using('trim'): k.rect(1.97, 0, 3.03, 2.33, .05)
    with k.using('steel'), k.lod(1): k.box(2.8, 1.05, .05, 2.95, 1.09, .11, skip='-z'); k.rect(3.4, 1.5, 3.8, 1.8, .02)
    wash(k)


@module('lobby-tall', 'ground', GW, 6.4, 'Double-height glazed front with deep mullion fins and a projecting transom band at mezzanine level.', dens=.8)
def _(m):
    k = m.k; a, b, z = .12, GW - .12, -.4
    with k.using('frame'):
        k.box(0, 0, z, a, 6.4, .1, skip='-z -y +y'); k.box(b, 0, z, GW, 6.4, .1, skip='-z -y +y'); k.box(a, 6.2, z, b, 6.4, .1, skip='-z -x +x +y')
    m.pane(a, 0, b, 3.5, z); m.pane(a, 3.8, b, 6.2, z)
    bars(k, a, 0, b, 3.5, z, 1.9, (2.7,), 'alu', .07, .26); bars(k, a, 3.8, b, 6.2, z, 1.9, (), 'alu', .07, .26)
    with k.using('clad2'): k.box(0, 3.5, z, GW, 3.8, .35, skip='-z -x +x')
    with k.using('dark'), k.lod(1): k.box(0, 3.62, .35, GW, 3.66, .37, skip='-z -x +x')
    spill(k, a, .3, b, 3.3, z, 110)


@module('wall-metal', 'ground', GW, GH, 'Large metal panels set at alternating depths between standing fins.', dens=.7)
def _(m):
    k = m.k
    cells = [(i * 1.5, j * 2.4, (i + 1) * 1.5, (j + 1) * 2.4, 1 - .1 * ((i * 3 + j) % 4) / 3, .025 if (i + j) % 2 else 0) for i in range(4) for j in range(2)]
    blocks(k, 0, 0, GW, GH, cells, 0, 'sheen', .05, .04, groove=.45)
    with k.using('dark'):
        for x in (1.5, 4.5): k.box(x - .03, 0, -.1, x + .03, GH, .1, skip='-z -y +y')


@module('entry-raised', 'ground', GW, GH, 'Raised entrance: steps up to glazing behind a low balustrade wall, with a name band.', dens=.6)
def _(m):
    k = m.k; a, b, t, z, y = .3, GW - .3, 3.8, -1.8, .75
    with k.using('stone'): k.panel(0, 0, GW, GH, [(a, 0, b, t)]); k.reveal(a, 0, b, t, z, 0, 'b')
    for i in range(5):
        with k.using('pave'): k.box(a, y * i / 5, z, 3.2, y * (i + 1) / 5, -.3 * i, skip='-z -y -x +x', dens=.8)
    with k.using('trimstone'): k.box(3.2, 0, z, b, y + .5, 0, skip='-z -y +x')
    with k.using('steel'), k.lod(1):
        k.box(3.2, y + 1.05, -.08, b, y + 1.1, -.03); k.box(3.2, y + 1.05, z, 3.25, y + 1.1, -.08)
        for x in (3.22, 4.4, 5.6): k.box(x - .02, y + .5, -.08, x + .02, y + 1.05, -.03, skip='-y +y')
    m.pane(a, y, b, t, z); bars(k, a, y, b, t, z, 1.3, (3.1,), 'alu')
    with k.using('board'): k.box(a, t + .1, 0, b, t + .75, .08, skip='-z')
    m.sign(a + .3, t + .18, b - .3, t + .67, .1)
    for x in (1.7, 4.3): lamp_down(k, x, t, -.9, 80)
    spill(k, a, 1, b, 3.6, z, 120)


@module('wall-service', 'ground', GW, GH, 'Clad wall with a recessed steel service door, a louvred vent and a hose-reel cabinet.', dens=.8)
def _(m):
    k = m.k; D, V = (1., 0, 2.8, 2.4), (3.5, 2.9, 5.3, 4.1)
    tiles(k, 0, 0, GW, GH, 0, 'stone', 1.5, .96, holes=[D, V])
    with k.using('trim'):
        k.reveal(*D, -.25, 0, 'b'); k.box(.85, 0, 0, 1., 2.55, .1, skip='-z -y'); k.box(2.8, 0, 0, 2.95, 2.55, .1, skip='-z -y'); k.box(1., 2.4, 0, 2.8, 2.55, .1, skip='-z -x +x')
    with k.using('joint'): k.rect(*D, -.26)
    with k.using('dark'): k.box(1.03, 0, -.26, 1.88, 2.37, -.22, skip='-z -y'); k.box(1.92, 0, -.26, 2.77, 2.37, -.22, skip='-z -y')
    with k.using('steel'), k.lod(1): k.box(1.95, 1.05, -.22, 2.1, 1.09, -.15, skip='-z'); k.box(1.7, 1.05, -.22, 1.85, 1.09, -.15, skip='-z')
    with k.using('stone'): k.reveal(*V, -.15, 0)
    louvre(k, *V, -.15, 'blade', pitch=.12)
    with k.using('red'), k.lod(1): k.box(4.0, .7, 0, 4.8, 1.6, .22, skip='-z')
    with k.using('glass'), k.lod(1): k.rect(4.15, .95, 4.65, 1.45, .225)
    with k.using('dark'), k.lod(1): k.box(1.75, 2.75, 0, 2.05, 2.9, .15, skip='-z')
    with k.using('lamp'), k.lod(1): k.rect(1.78, 2.78, 2.02, 2.87, .155)
    k.light((1.9, 2.7, .2), 40, WHITE, 'SPOT', to=(1.9, 0, .1), cone=120, blend=.8)


@module('wall-window', 'ground', GW, GH, 'Solid wall with one window 0.5 m deep, a projecting sill and a hood.')
def _(m):
    k = m.k; a, b, s, t, z = 1., GW - 1., .9, 3.5, -.5
    tiles(k, 0, 0, GW, GH, 0, 'render', 1.2, 1.2, holes=[(a, 0, b, t)])
    tiles(k, a, 0, b, s, 0, 'trimstone', 1.33, .9)
    with k.using('render'): k.reveal(a, s, b, t, z, 0)
    with k.using('trimstone'): k.box(a - .15, s - .12, -.1, b + .15, s, .18, skip='-z'); k.box(a - .25, t, 0, b + .25, t + .18, .4, skip='-z')
    m.pane(a, s, b, t, z); bars(k, a, s, b, t, z, 1.35, (2.8,), d=.14)
    spill(k, a, s, b, t, z, 70)


@module('deck-open', 'ground', GW, GH, 'Open car park entrance with a barrier arm and headroom bar.', dens=.45)
def _(m):
    k = m.k; a, b, t = .5, GW - .5, 3.6
    with k.using('render'): k.panel(0, 0, GW, GH, [(a, 0, b, t)]); k.reveal(a, 0, b, t, -3, 0, 'b')
    with k.using('deck'): k.rect(a, 0, b, t, -3)
    with k.using('pave'): k.quad((a, .02, 0), (b, .02, 0), (b, .02, -3), (a, .02, -3))
    with k.using('decklamp'):
        for x in (1.8, 4.2): k.quad((x - .6, t - .02, -2.2), (x + .6, t - .02, -2.2), (x + .6, t - .02, -2.05), (x - .6, t - .02, -2.05))
    k.light((3, t - .2, -2), 250, WHITE, 'AREA', to=(3, 0, -2), dims=(4, 1.5))
    with k.using('yellow'): k.box(a, 2.5, -.5, b, 2.65, -.4)
    with k.using('dark'), k.lod(1):
        for x in (1.5, 4.5): k.box(x - .02, 2.65, -.47, x + .02, t, -.43, skip='-y +y')
        k.box(a + .2, 0, -1.2, a + .55, 1.1, -.9, skip='-y')
    with k.using('red'), k.lod(1): k.box(a + .55, .9, -1.08, 3.8, .98, -1.02)


# ---------- structure ----------
@module('col-round', 'column', .8, GH, 'Round brushed-metal column with base ring and collar.', back=3.)
def _(m):
    k = m.k
    with stand(k):
        with k.using('steel'): k.cyl(0, 0, .4, -.3, GH, 16, cap=False, n1=8)
        with k.using('dark'), k.lod(1):
            k.cyl(0, 0, .43, -.3, .25, 16); k.cyl(0, 0, .44, GH - .2, GH, 16, cap=False, bottom=True)
            for y in (1.6, 3.2): k.cyl(0, 0, .405, y, y + .02, 16, cap=False, dens=.3)
    k.light((0, GH - .3, 1.2), 60, WHITE, 'SPOT', to=(0, 1.5, 0), cone=80, blend=.9)


def stack(k, r, y0, y1, n, mat, gap=.012, depth=.018, bev=.02):
    """Square column of n chamfered drums with recessed joints. Call inside `stand`."""
    o = lambda r, c: [(r - c, -r), (r, -r + c), (r, r - c), (r - c, r), (-r + c, r), (-r, r - c), (-r, -r + c), (-r + c, -r)]
    O, I = o(r, bev), o(r - depth, bev * .6); h = (y1 - y0) / n
    ring = lambda P, y: [(x, q, y) for x, q in P]
    with k.using(mat):
        G = []
        for i in range(n):
            a, b = y0 + i * h, y0 + (i + 1) * h
            if i: G += [ring(I, a - gap / 2), ring(I, a + gap / 2)]
            G += [ring(O, a + (gap / 2 + .012 if i else 0)), ring(O, b - (gap / 2 + .012 if i < n - 1 else 0))]
        k.grid(G, close=True, smooth=False, coarse=[ring(o(r, .001)[1::2], y0), ring(o(r, .001)[1::2], y1)])


@module('col-square', 'column', .8, GH, 'Square clad pier of jointed drums with plinth, capital and a wall light.', back=3.)
def _(m):
    k = m.k; r = .4
    with stand(k): stack(k, r, .5, GH - .3, 4, 'stone')
    with k.using('trimstone'): k.box(-r - .05, -.3, -r - .05, r + .05, .5, r + .05, skip='-y'); k.box(-r - .08, GH - .3, -r - .08, r + .08, GH, r + .08, skip='+y')
    sconce(k, 0, 2.8, r, 20)


@module('col-plain', 'column', .7, GH, 'Square rendered column of jointed drums.', back=3., dens=.4)
def _(m):
    k = m.k; r = .35
    with stand(k): stack(k, r, -.3, GH, 5, 'plain')
    with k.using('alu'), k.lod(1): k.box(-.07, 3.0, r, .07, 3.4, r + .1, skip='-z')
    k.light((0, 2.95, r + .12), 12, WHITE, 'SPOT', to=(0, 0, r), cone=80, size=.05, blend=.9)
    k.light((0, GH - .4, -1.2), 30, WHITE, 'AREA', to=(0, 1.5, 0), dims=(1.5, 1))


@module('bollard', 'column', .16, .9, 'Stainless bollard.', around=[], back=3.)
def _(m):
    with stand(m.k), m.k.using('steel'): m.k.cyl(0, 0, .08, -.1, .9, 10, n1=5)


@module('soffit-plain', 'soffit', GW, 3., 'Smooth ceiling without an edge beam, with small downlights.', around=[], dens=.6)
def _(m):
    k = m.k
    with k.using('panel'): k.quad((0, 0, -3), (GW, 0, -3), (GW, 0, 0), (0, 0, 0))
    for x in (1.5, 4.5): lamp_down(k, x, 0, -1.4, 120, .1)


@module('soffit', 'soffit', GW, 3., 'Panelled arcade ceiling with downlights. Spans from the outer edge back by its height.', around=[], dens=.45)
def _(m):
    k = m.k
    # build facing +z in a frame turned to look down
    with k.frame(np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1.]])):
        tiles(k, 0, -3, GW, 0, 0, 'panel', 1.5, 1.5, gap=.02, vary=.02, flat=True)
    with k.using('trim'): k.box(0, -.45, -.4, GW, 0, 0, skip='+y -x +x')
    for x in (1.5, 4.5): lamp_down(k, x, 0, -1.7, 220, .14)


@module('floor', 'floor', GW, 3., 'Paved arcade floor with a kerb. Spans from the outer edge back by its height.', around=[])
def _(m):
    k = m.k
    with k.frame(np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.]])):
        tiles(k, 0, 0, GW, 3, 0, 'pave', 1., 1., gap=.015, vary=.05, flat=True)
    k.light((3, 4.5, -1.7), 300, WHITE, 'AREA', to=(3, 0, -1.7), dims=(5, 1.5))


@module('canopy-glass', 'canopy', GW, 1.6, 'Glass canopy on steel outriggers with tie rods. Origin at the underside.', around=[(-1, 0), (1, 0)], dens=.45)
def _(m):
    k = m.k; D = 2.4
    with k.using('glass'):
        k.quad((0, .12, 0), (GW, .12, 0), (GW, .12, D), (0, .12, D)); k.quad((0, .16, D), (GW, .16, D), (GW, .16, 0), (0, .16, 0))
    with k.using('clad2'): k.box(0, 0, D - .12, GW, .25, D, skip='-x +x'); k.box(0, 0, 0, GW, .25, .15, skip='-z -x +x')
    with k.using('clad2'), k.lod(1), k.reuse('rib'):
        for i in range(4): x = .75 + i * 1.5; k.box(x - .04, 0, .15, x + .04, .12, D - .12, skip='+y -z +z')
    with k.using('steel'), k.lod(1), k.reuse('rod'):
        for x in (.75, 5.25): k.tube([(x, .2, D - .1), (x, 1.6, 0)], .025, 4)
    for x in (1.5, 4.5): k.light((x, -.1, 1.2), 90, WHITE, 'SPOT', to=(x, -3, 1.2), cone=120, blend=.9)
    with k.using('strip'): k.quad((.3, -.01, .3), (GW - .3, -.01, .3), (GW - .3, -.01, .4), (.3, -.01, .4))


@module('canopy-slab', 'canopy', GW, .5, 'Deep solid entrance canopy with a lit soffit and a name fascia. Origin at the underside.', dens=.45)
def _(m):
    k = m.k; D = 3.
    with k.using('clad2'): k.box(0, 0, 0, GW, .5, D, skip='-z -y')
    with k.frame(np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, D], [0, 0, 0, 1.]])):
        tiles(k, 0, -D, GW, 0, 0, 'panel', 1.5, 1.5, gap=.02, vary=.02, flat=True)
    for x in (1.2, 3, 4.8):
        for z in (1., 2.2): lamp_down(k, x, 0, z, 80)
    m.sign(.8, .08, GW - .8, .42, D + .02)


@module('canopy-flat', 'canopy', GW, .45, 'Cantilevered flat canopy with a slim fascia and downlights. Origin at the underside.', around=[(-1, 0), (1, 0)], dens=.3)
def _(m):
    k = m.k; D = 4.
    with k.using('clad2'): k.box(0, 0, 0, GW, .45, D, skip='-z -y -x +x')
    with k.using('panel'): k.quad((0, 0, 0), (GW, 0, 0), (GW, 0, D), (0, 0, D))
    with k.using('dark'), k.lod(1):
        for x in (1.5, 3, 4.5): k.box(x - .02, -.03, 0, x + .02, 0, D, skip='+y -z +z')
    for x in (1., 2.5, 4., 5.5): lamp_down(k, x, 0, 2.4 if x in (1., 4.) else 1.2, 50, .08)
    m.sign(.8, .08, GW - .8, .37, D + .02)


@module('steps', 'canopy', GW, .6, 'Flight of four entrance steps with a landing. Origin at the foot of the lowest riser line on the wall.', ground=True, dens=.45)
def _(m):
    k = m.k
    for i in range(4):
        with k.using('trimstone'): k.box(0, -.3, 0 if i == 3 else 2.2 - .35 * (i + 1), GW, .15 * (i + 1), 2.2 - .35 * i, skip='-z -y', dens=.6 if i == 3 else 1)
    with k.using('steel'), k.lod(1), k.reuse('rail'):
        for x in (.3, GW - .3):
            k.tube([(x, 1.05, 2.1), (x, 1.5, 1.1), (x, 1.5, .1)], .025, 4)
            for z, y in ((2.0, .15), (1.1, .6), (.2, .6)): k.tube([(x, y, z), (x, 1.5 if z < 1.2 else 1.08, z)], .02, 4)


# ---------- lower storeys ----------
@module('win-punched', 'upper', 3.2, 3.6, 'Punched window in render with a projecting sill and slim surround.', dens=.45)
def _(m):
    k = m.k; a, b, s, t, z = .7, 2.5, .9, 2.9, -.25
    with k.using('render'): k.panel(0, 0, 3.2, 3.6, [(a, s, b, t)]); k.reveal(a, s, b, t, z, 0)
    with k.using('trim'):
        k.box(a - .12, s - .12, 0, b + .12, s, .12, skip='-z')
        with k.lod(1):
            k.box(a - .1, t, 0, b + .1, t + .1, .05, skip='-z'); k.box(a - .1, s, 0, a, t, .05, skip='-z -y +y'); k.box(b, s, 0, b + .1, t, .05, skip='-z -y +y')
    m.pane(a, s, b, t, z); bars(k, a, s, b, t, z, .9, (2.4,), 'alu', .06, .06)
    spill(k, a, s, b, t, z, 15)


@module('win-ribbon', 'upper', 3.6, 3.8, 'Ribbon glazing set back behind a precast spandrel band.', dens=.45)
def _(m):
    k = m.k; s, t, z = 1.1, 3.1, -.4
    tiles(k, 0, 0, 3.6, s, .15, 'panel', 1.8, 1.1); tiles(k, 0, t, 3.6, 3.8, .15, 'panel', 1.8, .7)
    with k.using('trim'): k.reveal(0, s, 3.6, t, z, .15, 'l r')
    m.pane(0, s, 3.6, t, z); bars(k, 0, s, 3.6, t, z, 1.2, (), 'frame', .07, .08)
    spill(k, 0, s, 3.6, t, z, 20)


@module('win-coffer', 'upper', 3.6, 3.8, 'Deep precast coffer around a wide window.', dens=.45)
def _(m):
    k = m.k; a, b, s, t, z = .3, 3.3, .7, 3.3, -.6
    with k.using('render'): k.panel(0, 0, 3.6, 3.8, [(a, s, b, t)])
    with k.using('trim'): k.reveal(a, s, b, t, z, 0)
    m.pane(a, s, b, t, z); bars(k, a, s, b, t, z, 1., (2.7,), 'frame', .07, .08)
    spill(k, a, s, b, t, z, 20)


LB = (.4, 5.6, 1.15, 4.45)  # opening of louvre-bay and frame-open


def bay_frame(k, through=False):
    """Jointed piers standing 0.45 m proud of a recessed spandrel, under a head beam."""
    a, b, s, t = LB; D = -1.1
    for x0, x1 in ((0, a), (b, 6)):
        tiles(k, x0, 0, x1, 5, 0, 'panel', 1, 1., vary=.03, groove=.8, sides='t')
        with k.using('panel'): k.box(x0, 0, D if through else -.95, x1, 5, 0, skip='+z -y +y' + ('' if through else ' -z'), dens=.6)
    tiles(k, a, t, b, 5, -.12, 'panel', 2.6, 1, gap=.035, vary=.03)
    with k.using('panel'): k.box(a, t, D if through else -.95, b, 5, -.12, skip='+z -x +x +y' + ('' if through else ' -z'), dens=.5)
    tiles(k, a, 0, b, s - .1, -.45, 'trim', 1.3, 2, vary=.04, groove=.8)
    with k.using('alu'): k.box(a, s - .1, D if through else -.95, b, s, -.38, skip='-x +x' + ('' if through else ' -z'), dens=.6)
    with k.using('trim'):
        k.quad((a, .02, D if through else -.95), (b, .02, D if through else -.95), (b, .02, -.45), (a, .02, -.45), dens=.5)
        if through: k.rect(a, 0, b, s - .1, D, back=True, dens=.4)
    with k.using('panel'):
        for x in (0, b): k.quad((x, .02, D if through else -.95), (x + .4, .02, D if through else -.95), (x + .4, .02, 0), (x, .02, 0), dens=.4)


@module('louvre-bay', 'upper', 6., 5., 'Framed bay: piers 0.45 m proud of the spandrel, modelled louvres 0.95 m deep and an open slot under the head beam.')
def _(m):
    k = m.k; a, b, s, t = LB; z = -.95
    bay_frame(k)
    louvre(k, a, s, b, t - .5, z, 'slat', 'shade', .2, 'slat', .16)
    with k.using('deck'): k.rect(a, t - .5, b, t, -2.2)
    with k.using('trim'): k.reveal(a, t - .5, b, t, -2.2, z, 'b', dens=.5)
    with k.using('dark'):
        k.box(a, t - .56, z - .16, b, t - .48, z + .06, skip='-x +x')
        with k.lod(1):
            for x in (1.7, 3, 4.3): k.box(x - .04, t - .5, z - .1, x + .04, t, z - .02, skip='-y +y -z')


@module('clad-stagger', 'upper', 6., 7., 'Tall staggered metal panels with modelled shadow joints.', dens=.7)
def _(m):
    k = m.k; cells = []
    # each column's joints wrap around, so stacked copies continue the same panels
    for i, off in enumerate((.4, 2.1, 1.2, 2.9, .9, 2.5)):
        tone = [1 - k.rng.random() * .12 for _ in range(2)]
        for j, (p, q) in enumerate(((off - 3.5, off), (off, off + 3.5), (off + 3.5, off + 7))):
            cells.append((i, max(0, p), i + 1, min(7, q), tone[j % 2], 0))
    blocks(k, 0, 0, 6, 7, cells, 0, 'sheen', .05, .04, groove=.5, sides='lr')


@module('screen-grid', 'upper', 6., 7., 'Open grid screen standing in front of glazing.', dens=.8)
def _(m):
    k = m.k; z = -.45
    m.pane(0, 0, 6, 7, z); bars(k, 0, 0, 6, 7, z, 1.2, (3.5,), 'frame', .08, .08, edge=False)
    with k.using('sheen'):
        k.reveal(0, 0, 6, 7, z, 0, 't b')
        for i in range(5):
            x = i * 1.2; k.box(x, 0, -.25, x + .2, 7, 0, skip='-y +y')
        for j in range(5):
            y = j * 1.4
            with k.lod(1): k.box(0, y, -.23, 6, y + .14, -.02, skip='-x +x')
            with k.lod(2): k.rect(0, y, 6, y + .14, -.02)
    spill(k, 0, 0, 6, 7, z, 30)


@module('clad-band', 'upper', 6., 5., 'Horizontal banded cladding with deep shadow joints.', dens=.7)
def _(m):
    tiles(m.k, 0, 0, 6, 5, 0, 'panel', 3., .625, gap=.045, depth=.04, vary=.05, sides='t')


@module('louvre-band', 'upper', 6., 1.6, 'Continuous louvred plant band.', around=[(-1, 0), (1, 0)], dens=.45)
def _(m):
    k = m.k
    with k.using('trim'): k.box(0, 0, -.1, 6, .15, .1, skip='-z -x +x'); k.box(0, 1.45, -.1, 6, 1.6, .1, skip='-z -x +x')
    louvre(k, 0, .15, 6, 1.45, 0, 'blade', 'void', .13)


@module('transom-band', 'upper', 6., 1.4, 'Frameless glazed band between slim piers, hung under a deeper floor.', around=[(-1, 0), (1, 0)])
def _(m):
    k = m.k
    with k.using('panel'): k.rect(0, 0, .35, 1.4); k.rect(5.65, 0, 6, 1.4)
    with k.using('trim'): k.reveal(.35, 0, 5.65, 1.4, -.2, 0, 't b')
    m.pane(.35, 0, 5.65, 1.4, -.2)
    with k.using('frame'), k.lod(1):
        for x in (1.7, 3, 4.3): k.rect(x - .01, 0, x + .01, 1.4, -.19)


# ---------- sheltered service walls ----------
def courses(k, x0, y0, x1, y1, holes=(), mat='course', th=.6, z=0):
    """Horizontal cladding courses separated by modelled grooves 2.5 cm deep, cut around openings."""
    n = max(1, round((y1 - y0) / th)); b = (y1 - y0) / n
    blocks(k, x0, y0, x1, y1, [(x0, y0 + i * b, x1, y0 + (i + 1) * b, 1 - .05 * ((i * 7) % 5) / 4, 0) for i in range(n)], z, mat, .04, .025, holes, .8)


DOOR = -.28


def service_door(k, x, w=1.1, h=2.35, kind='plain', z=DOOR):
    """Door 0.28 m behind the wall face in a pressed-steel frame. kind: plain, double, vent, steel. Returns its opening."""
    leaf = 'steel' if kind == 'steel' else 'leaf'; f = .07
    with k.using('course'): k.reveal(x, 0, x + w, h, z, 0, 'b')
    with k.using('granite'): k.box(x, 0, z, x + w, .03, .02, skip='-z -y -x +x', dens=.6)
    with k.using('joint'): k.rect(x, 0, x + w, h, z - (.12 if kind == 'vent' else .04))
    with k.using(leaf):
        k.box(x, 0, z - .04, x + f, h, z + .05, skip='-z -y -x'); k.box(x + w - f, 0, z - .04, x + w, h, z + .05, skip='-z -y +x')
        k.box(x + f, h - f, z - .04, x + w - f, h, z + .05, skip='-z -x +x +y')
    a, b, t = x + f + .015, x + w - f - .015, h - f - .015
    if kind == 'vent':
        V = [(a + .12, .25, b - .12, 1.1), (a + .12, 1.3, b - .12, t - .15)]
        with k.using(leaf): k.panel(a, 0, b, t, V, z)
        for v in V: louvre(k, *v, z - .02, leaf, pitch=.1, frame=leaf, d=.08)
    else:
        mid = (a + b) / 2; L = [(a, mid - .012), (mid + .012, b)] if kind in ('double', 'steel') else [(a, b)]
        for p, q in L:
            with k.using(leaf): k.box(p, 0, z - .04, q, t, z, skip='-z -y')
            c = (p + q) / 2
            if kind == 'steel':
                with k.using('dark'), k.lod(1): k.rect(p + .08, .2, q - .08, .8, z + .006)
            else:
                with k.using('steel'), k.lod(1): k.box(c - .16, 1.51, z, c + .16, 1.77, z + .02, skip='-z')
                with k.using('glass'): k.rect(c - .14, 1.53, c + .14, 1.75, z + .025)
        with k.using('paper'), k.lod(1): k.rect(a + .1, 1.15, a + .28, 1.35, z + .008)
    hx = (a + b) / 2 + .1 if kind in ('double', 'steel') else b - .1
    with k.using('steel'), k.lod(1):
        k.box(hx - .14, 1.02, z + .06, hx + .02, 1.06, z + .1); k.box(hx - .02, 1.02, z, hx + .02, 1.06, z + .06, skip='-z +z')
        for y in (.3, 1.1, 1.9): k.box(a - .015, y, z, a + .015, y + .12, z + .03, skip='-z')
    with k.using('steel'), k.lod(1): k.box(x - .3, 1.22, 0, x - .18, 1.42, .04, skip='-z')
    return (x, 0, x + w, h)


def vent(k, x, y, w=.7, h=.4):
    with k.using('course'): k.reveal(x, y, x + w, y + h, -.12, 0)
    louvre(k, x, y, x + w, y + h, -.12, 'leaf', pitch=.1, frame='leaf')
    return (x, y, x + w, y + h)


def wall_light(k, x, y, z=0., power=14):
    """Cylindrical wall light on a bracket, throwing light down the wall."""
    with k.lod(1):
        with k.using('alu'):
            k.box(x - .05, y + .12, z, x + .05, y + .28, z + .1, skip='-z +z')
            with stand(k, x, y, z + .17), k.reuse('wl'): k.cyl(0, 0, .09, 0, .42, 10)
        with stand(k, x, y, z + .17), k.using('strip'), k.reuse('wl2'): k.poly([(.07 * math.cos(a), .07 * math.sin(a), .005) for a in np.linspace(0, -2 * math.pi, 8, endpoint=False)])
    if power: k.light((x, y - .06, z + .18), power, WHITE, 'SPOT', to=(x, y - 3, z + .05), cone=80, size=.05, blend=.8)


def camera(k, x, y, z=0.):
    """Dome camera on a short arm."""
    with k.lod(1), k.reuse('cam'):
        with k.using('alu'): k.box(x - .03, y - .03, z, x + .03, y + .03, z + .22, skip='-z'); k.box(x - .1, y - .08, z + .18, x + .1, y + .06, z + .38)
        with k.using('nosing'): k.box(x - .07, y - .16, z + .21, x + .07, y - .08, z + .35, skip='+y')


def pool(k, x=3., power=70):
    """One downlight in front of the wall, leaving the rest in shade."""
    k.light((x, GH - .5, 1.3), power, WHITE, 'SPOT', to=(x, 0, .7), cone=75, size=.1, blend=.8)


def head(k, w=GW, h=GH, drop=.35, out=.25):
    """Downstand beam along the top of the wall."""
    with k.using('course'): k.box(0, h - drop, 0, w, h, out, skip='-z +y -x +x', dens=.7)
    return h - drop


@module('wall-jointed', 'ground', GW, GH, 'Blank wall of modelled courses under an arcade, lit by one downlight.', roof=5., dens=.8)
def _(m):
    k = m.k
    courses(k, 0, 0, GW, GH)
    with k.using('granite'): k.box(0, 0, 0, GW, .12, .03, skip='-z -y -x +x', dens=.6)
    pool(k)


@module('wall-doors', 'ground', GW, GH, 'Coursed arcade wall under a downstand beam, with two doors recessed 0.28 m and a wall light.', roof=3.)
def _(m):
    k = m.k; top = head(k)
    courses(k, 0, 0, GW, top, [service_door(k, 1.3), service_door(k, 3.3, 1.2)])
    with k.using('granite'):
        for p, q in ((0, 1.3), (2.4, 3.3), (4.5, GW)): k.box(p, 0, 0, q, .12, .03, skip='-z -y', dens=.6)
    wall_light(k, 5.2, 3.0); camera(k, .6, 3.3)
    pool(k, 3, 100)


@module('wall-vent-door', 'ground', GW, GH, 'Coursed arcade wall under a downstand beam, with a louvred door, a plain door and recessed vents.', roof=3.)
def _(m):
    k = m.k; top = head(k)
    courses(k, 0, 0, GW, top, [service_door(k, .9, 1.3, kind='vent'), service_door(k, 3.9), vent(k, 2.7, 2.8), vent(k, 4.0, 2.8)])
    with k.using('granite'):
        for p, q in ((0, .9), (2.2, 3.9), (5., GW)): k.box(p, 0, 0, q, .12, .03, skip='-z -y', dens=.6)
    camera(k, 5.4, 3.4); wall_light(k, 1.55, 3.1)
    pool(k, 3, 100)


@module('wall-plant', 'ground', GW, GH, 'Coursed wall with plant doors in a 0.4 m recess under a 0.7 m ledge, with vents and wall lights above.', roof=0., dens=.8)
def _(m):
    k = m.k; a, b, t, z = .6, 5.4, 2.5, -.4
    holes = [(a, 0, b, t), vent(k, 3.6, 3.0, .5, .35), vent(k, 4.3, 3.0, .5, .35)]
    courses(k, 0, 0, GW, GH, holes)
    with k.using('course'): k.reveal(a, 0, b, t, z, 0, 'b')
    with k.at(z=z):
        D = [service_door(k, .9, 1.6, 2.3, 'double', -.12), service_door(k, 2.9, 1.0, 2.3, z=-.12), service_door(k, 4.2, 1.0, 2.3, z=-.12)]
        with k.using('course'): k.panel(a, 0, b, t, D)
    with k.using('granite'): k.quad((a, .02, 0), (b, .02, 0), (b, .02, z), (a, .02, z))
    with k.using('course'): k.box(.4, t, 0, 5.6, t + .22, .7, skip='-z')
    for x in (1.2, 3.0): wall_light(k, x, 3.3, power=15)
    k.light((3, t - .05, .4), 40, WHITE, 'AREA', to=(3, 0, -.2), dims=(4, .3))


@module('wall-service-course', 'ground', GW, GH, 'Exposed coursed wall with a double door, a stainless plant door, cameras and wall lights.', dens=.8)
def _(m):
    k = m.k
    courses(k, 0, 0, GW, GH, [service_door(k, .8, 1.7, 2.4, 'double', -.2), service_door(k, 3.4, 1.8, 2.4, 'steel', -.2)])
    camera(k, .5, 3.1); camera(k, 3.0, 3.1); wall_light(k, 4.3, 3.3, power=18)


@module('col-jointed', 'column', .7, GH, 'Column of chamfered drums with recessed joints, a pair of wall lights and a small plate.', back=4., dens=.8)
def _(m):
    k = m.k; r = .35
    with stand(k):
        stack(k, r, -.3, GH, 6, 'course')
        for i in (1, 3):
            with k.at(rot=i * 90), k.wall((0, -r), (1, -r)): wall_light(k, 0, 2.95)
    with k.using('dark'), k.lod(1): k.box(-.07, 1.2, r, .07, 1.34, r + .02, skip='-z')
    k.light((0, GH - .4, -1.6), 25, WHITE, 'AREA', to=(0, 1.5, 0), dims=(1.5, 1))


@module('drive', 'floor', GW, 6., 'Asphalt drive-through beside a raised walkway with a kerb and yellow edge lines.', around=[], dens=.9)
def _(m):
    k = m.k; D = 6.
    with k.frame(np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.]])):
        with k.relief(*RELIEF):
            with k.using('asphalt'): k.rect(0, 0, GW, 4.3, -.01)
            with k.using('yellow'): k.rect(0, .35, GW, .5, 0)
            with k.using('joint'): k.rect(3, .5, 3.03, 4.3, 0)
            with k.hull(), k.using('asphalt'): k.rect(0, 0, GW, 4.3, 0)
        with k.using('granite'): k.box(0, 4.3, 0, GW, 4.45, .12, skip='-z -x +x +y')
        with k.using('yellow'): k.rect(0, 4.45, GW, 4.6, .12)
        with k.using('asphalt'), k.tinted(.7): k.rect(0, 4.6, GW, D, .12)
    for x in (1.5, 4.5): k.light((x, 4.5, -2.6), 160, WHITE, 'SPOT', to=(x, 0, -2.6), cone=80, size=.15, blend=.9)


@module('soffit-deep', 'soffit', GW, 6., 'Deep ceiling with an edge downstand and sparse downlights.', around=[], dens=.5)
def _(m):
    k = m.k
    with k.using('panel'): k.quad((0, 0, -6), (GW, 0, -6), (GW, 0, 0), (0, 0, 0))
    with k.using('trim'): k.box(0, -.18, -.5, GW, 0, -.12, skip='+y -x +x')
    for x, z in ((1.5, -2.2), (4.5, -4.4)): lamp_down(k, x, 0, z, 110, .09)


@module('transom-clear', 'upper', 6., 1.4, 'Hanging frameless glass screen.', around=[])
def _(m):
    k = m.k
    with k.using('clear'): k.rect(0, 0, 6, 1.4, -.02)
    with k.using('edge'):
        for x in (1.5, 3, 4.5): k.box(x - .008, 0, -.03, x + .008, 1.4, -.01, skip='-y +y')
        k.box(0, 0, -.03, 6, .02, -.01, skip='-x +x')
    with k.using('alu'): k.box(0, 1.33, -.06, 6, 1.4, .02, skip='-x +x +y')


@module('frame-open', 'upper', 6., 5., 'Empty structural frame matching louvre-bay, open right through.', around=[], dens=.6)
def _(m):
    bay_frame(m.k, True)


# ---------- deep entrances ----------
def rail(k, pts, r=.028, mat='steel'):
    with k.using(mat), k.lod(1): k.tube(pts, r, 6)


@contextmanager
def side(k, x, z, facing):
    """Facade frame on a side wall at x, running from z toward -z when facing +1 and toward +z when facing -1."""
    with k.frame(np.array([[0, 0, facing, x], [0, 1, 0, 0], [-facing, 0, 0, z], [0, 0, 0, 1.]])): yield


def balustrade(k, x0, x1, y, z, h=1.):
    """Glass balustrade in a steel shoe, with posts and a handrail."""
    with k.using('clear'): k.rect(x0, y, x1, y + h, z)
    with k.using('steel'), k.lod(1), k.reuse('bal'):
        n = max(1, round((x1 - x0) / 1.4))
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n; k.box(x - .03, y, z - .03, x + .03, y + h, z + .03, skip='-y +y')
    with k.using('steel'): k.box(x0, y + h, z - .04, x1, y + h + .06, z + .04, skip='-x +x'); k.box(x0, y, z - .04, x1, y + .1, z + .04, skip='-x +x -y')


def hall(m, a, b, y, t, z):
    """Shell of an open hall: beamed ceiling, panelled side walls, floor and a glazed back."""
    k = m.k; L = -z
    with side(k, a, 0, 1): tiles(k, 0, y, L, t, 0, 'hallwall', 1.3, 3.4, vary=.06)
    with side(k, b, z, -1): tiles(k, 0, y, L, t, 0, 'hallwall', 1.3, 3.4, vary=.06)
    with k.using('hallceil'):
        k.quad((a, t, z), (b, t, z), (b, t, 0), (a, t, 0))
        for d in (-.1, -2.4, -4.6):
            if d - .35 > z: k.box(a, t - .28, d - .35, b, t, d, skip='+y -x +x', dens=.7)
    with k.using('hallfloor'): k.quad((a, y, -1.8), (b, y, -1.8), (b, y, z), (a, y, z))
    with k.using('nosing'), k.lod(1):
        k.quad((a, y + .005, -1.9), (b, y + .005, -1.9), (b, y + .005, -2.1), (a, y + .005, -2.1))
    n = max(1, int((b - a) / 2.4))
    for i in range(n):
        x = a + (i + .5) * (b - a) / n
        for d in (-1.4, -3.6, -5.7):
            if d > z: lamp_down(k, x, t, d, 30, .09)
    # back wall: solid band over recessed glazing
    with k.using('hallwall'): k.box(a, t - .7, z, b, t, z + .3, skip='-z +y -x +x')
    m.pane(a, y, b, t - .7, z); bars(k, a, y, b, t - .7, z, 1.5, (y + 2.3,), 'alu', .07, .12)


def inner_pier(k, x, y, t, z, w=.55, mat='hallwall'):
    with k.using(mat): k.box(x - w / 2, y, z - w / 2, x + w / 2, t, z + w / 2, skip='-y +y -z')
    with k.using('steel'), k.lod(1): k.box(x - w / 2 - .02, y, z - w / 2, x + w / 2 + .02, y + .15, z + w / 2 + .02, skip='-y -z')


def hung_board(k, x0, x1, y, t, z, mat='board'):
    with k.using(mat): k.box(x0, y, z - .1, x1, y + .42, z)
    with k.using('paper'), k.lod(1):
        for i in range(3):
            c = x0 + .2 + i * (x1 - x0) / 3; k.rect(c, y + .16, c + (x1 - x0) / 3 - .5, y + .26, z + .01)
    with k.using('steel'), k.lod(1), k.reuse('hang'):
        for x in (x0 + .3, x1 - .3): k.box(x, y + .42, z - .06, x + .03, t, z - .03, skip='-y +y -z')


def gates(k, x, n, y, z):
    """Row of fare gates."""
    for i in range(n + 1):
        c = x + i * 1.05
        with k.using('steel'), k.reuse('gate'): k.box(c, y, z - 1.2, c + .22, y + 1., z, skip='-y -z')
        with k.using('screen'), k.lod(1), k.reuse('gate2'): k.quad((c + .03, y + 1.005, z - .05), (c + .19, y + 1.005, z - .05), (c + .19, y + 1.005, z - .3), (c + .03, y + 1.005, z - .3))
        if i < n:
            with k.using('red'), k.lod(1), k.reuse('gate3'):
                k.box(c + .22, y + .75, z - .62, c + .6, y + .95, z - .58); k.box(c + .67, y + .75, z - .62, c + 1.05, y + .95, z - .58)


def kiosk(k, x, y, z):
    """Ticket machine with a hood over its screen."""
    with k.using('dark'): k.box(x, y, z - .6, x + 1.1, y + 1.9, z, skip='-y -z'); k.box(x, y + 1.7, z, x + 1.1, y + 1.9, z + .25, skip='-z')
    with k.using('screen'): k.rect(x + .2, y + 1.05, x + .9, y + 1.6, z + .01)
    with k.using('steel'), k.lod(1): k.box(x + .15, y + .9, z, x + .95, y + .95, z + .15, skip='-z')


@module('sign-hung', 'canopy', 6., .7, 'Hanging station name board with an exit marker at its right end. Origin at its lower left.', around=[], back=.5, dens=.6)
def _(m):
    k = m.k
    with k.using('board'): k.box(0, 0, -.08, 5.3, .7, .08, skip='+x')
    with k.using('amber'): k.box(5.3, 0, -.08, 6, .7, .08, skip='-x')
    with k.using('nosing'), k.lod(1):
        c = 5.65
        for p, q, r_, s_ in ((c - .2, .15, c + .2, .19), (c - .2, .51, c + .2, .55), (c - .2, .15, c - .16, .55), (c + .16, .15, c + .2, .55)): k.rect(p, q, r_, s_, .09)
    with k.using('amber'), k.lod(1): k.poly([(.25, .35, .09), (.5, .2, .09), (.75, .35, .09), (.5, .5, .09)])
    with k.using('steel'), k.lod(1):
        for x in (.8, 5.2): k.box(x, .7, -.03, x + .05, 1.0, .02, skip='-y +y')
    m.sign(.9, .1, 5.15, .6, .1)


HW, HH = 12., 5.2


@module('hall-steps', 'ground', HW, HH, 'Open raised concourse: wide steps and handrails lead 6.5 m into a beamed hall behind a glazed screen.', around=[], roof=3., dens=.8)
def _(m):
    k = m.k; a, b, y, t, z, s = .6, HW - .6, .9, 4.5, -6.5, 5.4
    courses(k, 0, 0, HW, HH, [(a, 0, b, t)])
    hall(m, a, b, y, t, z)
    with k.using('hallwall'): k.quad((a, 0, 0), (a, 0, -1.8), (a, y, -1.8), (a, y, 0))
    for i in range(6):
        f = -.3 * i; top = .15 * (i + 1)
        with k.using('granite'): k.rect(a, top - .15, s, top, f); k.quad((a, top, f - .08), (s, top, f - .08), (s, top, f - .3), (a, top, f - .3))
        with k.using('nosing'), k.reuse('nos'): k.box(a, top - .03, f - .08, s, top, f + .01, skip='-z -y -x +x')
    for x in (a + .1, 2.2, 3.8, s - .1):
        rail(k, [(x, 1.0, .2), (x, 1.05, -.05), (x, 1.85, -1.6), (x, 1.85, -2.0)])
        for d, h0, h1 in ((-.1, .15, 1.07), (-1.6, .9, 1.85)): rail(k, [(x, h0, d), (x, h1, d)], .022)
    # plinth and ramp along the front
    with k.using('plinth'):
        k.box(s, 0, -1.8, s + .3, y + .35, 0, skip='-y')
        k.quad((s + .3, 0, 0), (b, 0, 0), (b, .45, 0), (s + .3, y + .35, 0))
        k.quad((s + .3, y + .35, 0), (b, .45, 0), (b, .45, -.25), (s + .3, y + .35, -.25))
    with k.using('granite'): k.quad((s + .3, y, -.25), (b, .1, -.25), (b, .1, -1.6), (s + .3, y, -1.6))
    with k.using('plinth'): k.quad((s + .3, y, -1.6), (b, .1, -1.6), (b, y + .1, -1.6), (s + .3, y + .1, -1.6)); k.quad((s + .3, y + .1, -1.6), (b, y + .1, -1.6), (b, y + .1, -1.8), (s + .3, y + .1, -1.8))
    with k.using('blue'), k.lod(1): k.rect(s + .04, .6, s + .26, 1.0, .01)
    rail(k, [(s + .3, y + 1.1, -.12), (b, 1.2, -.12)], .03)
    for i in range(5):
        u = i / 4; x = s + .3 + u * (b - s - .3); rail(k, [(x, y + .35 - u * .8, -.12), (x, y + 1.1 - u * .8, -.12)], .022)
    balustrade(k, s + .3, b, y + .1, -1.7, .9)
    screen(k, s + .3, b, y + 1.06, t, -1.75)
    with k.using('steel'): k.box(s + .1, y + .35, -1.8, s + .2, t, -1.7, skip='-y +y')
    # inside the hall
    inner_pier(k, 6., y, t, -3.8); inner_pier(k, 9.6, y, t, -3.8)
    hung_board(k, 1.6, 4.8, 3.5, t, -3.4); hung_board(k, 6.8, 9.0, 3.5, t, -5.3, 'amber')
    with k.using('orange'), k.lod(1):
        for d in (-2.2, -3.6): k.box(a, 3.2, d - 1.1, a + .05, 3.7, d, skip='-x')
    gates(k, 1.4, 3, y, -4.4); kiosk(k, 7.0, y, -5.6); kiosk(k, 8.3, y, -5.6)
    k.light((6, t - .4, -3), 380, WHITE, 'AREA', to=(6, 0, -3), dims=(9, 4))
    spill(k, a, 1.2, b, 3.6, z, 220)


def screen(k, x0, x1, y0, y1, z):
    """Frameless glass screen with patch fittings."""
    with k.using('clear'): k.rect(x0, y0, x1, y1, z)
    n = max(1, round((x1 - x0) / 1.4))
    with k.using('steel'), k.lod(1), k.reuse('patch'):
        for i in range(1, n):
            x = x0 + i * (x1 - x0) / n
            for y in (y0 + .15, y1 - .4): k.box(x - .06, y, z - .02, x + .06, y + .08, z + .02)


@module('hall-side', 'ground', GW, HH, 'Continuation of hall-steps: raised floor behind a balustrade and glass screen.', around=[], roof=3., dens=.7)
def _(m):
    k = m.k; a, b, y, t, z = .3, GW - .3, .9, 4.5, -6.5
    courses(k, 0, 0, GW, HH, [(a, 0, b, t)])
    hall(m, a, b, y, t, z)
    with k.using('plinth'): k.box(a, 0, -.3, b, y + .2, 0, skip='-y -x +x -z')
    with k.using('hallfloor'): k.quad((a, y, -.3), (b, y, -.3), (b, y, -1.8), (a, y, -1.8))
    balustrade(k, a + .05, b - .05, y + .2, -.15, .85)
    screen(k, a, b, y + 1.11, t, -.6)
    inner_pier(k, 3., y, t, -3.6); hung_board(k, 1.2, 4.8, 3.5, t, -5.2); kiosk(k, 3.9, y, -5.6)
    with k.using('steel'), k.lod(1):
        k.box(.9, y + .42, -4.6, 2.3, y + .48, -4.2)
        for x in (1.1, 2.05): k.box(x, y, -4.5, x + .05, y + .42, -4.3, skip='-y +y')
    k.light((3, t - .4, -3), 190, WHITE, 'AREA', to=(3, 0, -3), dims=(4.5, 4))
    spill(k, a, 1.2, b, 3.6, z, 110)


def weathered(k, x0, y0, x1, y1, holes=(), tw=1.3, th=2.6):
    """Large weathered metal panels with open joints, each set at its own depth."""
    tiles(k, x0, y0, x1, y1, 0, 'weathered', tw, th, gap=.05, depth=.04, vary=.14, holes=holes, lift=.02, groove=.5)


@module('entry-deep', 'ground', 8., 5.2, 'Hotel entrance at the back of a 3.2 m timber-lined vestibule framed by a bronze portal.', around=[], roof=4., dens=.9)
def _(m):
    k = m.k; a, b, t, z = 1.2, 6.8, 4.4, -3.2
    weathered(k, 0, 0, 8, 5.2, [(a - .2, 0, b + .2, t + .2)], 1.33)
    with k.using('bronze'):
        k.box(a - .2, 0, -.1, a, t + .2, .25, skip='-z -y'); k.box(b, 0, -.1, b + .2, t + .2, .25, skip='-z -y'); k.box(a, t, -.1, b, t + .2, .25, skip='-z -x +x')
    with k.using('indark'): k.reveal(a, 0, b, t, z, 0, 'b t')
    with k.using('inceil2'): k.quad((a, t, z), (b, t, z), (b, t, 0), (a, t, 0))
    with k.using('infloor'): k.quad((a, .02, .25), (b, .02, .25), (b, .02, z), (a, .02, z))
    with k.using('nosing'): k.box(2.8, 0, z + .1, 5.2, .04, -.6, skip='-y')
    with k.using('wood'), k.reuse('fin'):
        for i in range(9):
            d = -.3 - i * .3
            k.box(a, 0, d - .1, a + .18, t, d, skip='-x -y +y -z'); k.box(b - .18, 0, d - .1, b, t, d, skip='+x -y +y -z')
            k.box(a + .18, t - .15, d - .1, b - .18, t, d, skip='-x +x +y -z')
    with k.using('glowline'):
        for x in (a + .5, b - .56): k.quad((x, t - .16, z + .2), (x + .06, t - .16, z + .2), (x + .06, t - .16, -.3), (x, t - .16, -.3))
    for x in (3., 5.):
        for d in (-1., -2.2): lamp_down(k, x, t - .15, d, 40, .07)
    # inner portal
    with k.using('wood'):
        k.box(a, 3.4, z, b, 3.7, z + .6, skip='-z -x +x')
        for x in (2.5, 5.3): k.box(x, 0, z, x + .2, 3.4, z + .5, skip='-z -y +y')
    m.pane(a, 0, b, t, z); bars(k, a, 0, b, t, z, 1.4, (3.55,), 'frame', .07, .12); doors(k, 4., 0, z, 2.4, 2.9, 'brass')
    # valet desk and a luggage trolley
    with k.using('wood'): k.box(1.7, 0, -1.3, 2.5, 1.1, -.8, skip='-y')
    with k.using('brass'), k.lod(1):
        k.box(1.67, 1.1, -1.33, 2.53, 1.14, -.77, skip='-y')
        k.tube([(5.7, .2, -1.6), (5.7, 1.8, -1.6), (6.3, 1.8, -1.6), (6.3, .2, -1.6)], .025, 4)
    with k.using('red'), k.lod(1): k.box(5.65, .12, -1.9, 6.35, .2, -1.3)
    m.sign(a + .8, t + .28, b - .8, 5.1, .04)
    k.light((4, t - .4, -1.6), 120, WHITE, 'AREA', to=(4, 0, -1.6), dims=(4, 2.4))
    spill(k, a, .3, b, 3.3, z, 160)


@module('wall-weathered', 'ground', GW, 5.2, 'Weathered metal panels beside a 0.4 m recessed louvre strip, with a small lit mark.', roof=4., dens=.8)
def _(m):
    k = m.k
    weathered(k, 0, 0, 4.8, 5.2, tw=1.6)
    with k.using('indark'): k.reveal(4.8, 0, 6, 5.2, -.4, 0, 'b')
    louvre(k, 4.8, 0, 6, 5.2, -.4, 'bronze', pitch=.16, frame='bronze', d=.12)
    with k.using('brass'):
        c, y = 2.4, 2.3; P = [(c - .3, y - .2, .08), (c + .3, y - .2, .08), (c, y + .3, .08)]
        for i in range(3): k.beam(P[i], P[(i + 1) % 3], .06, .08, up=(0, 0, 1))
    with k.using('glowline'), k.lod(1): k.rect(c - .25, y - .38, c + .25, y - .32, .03)
    k.light((2.4, 5., 1.2), 50, WHITE, 'SPOT', to=(2.4, 0, .5), cone=60, size=.1, blend=.8)


@module('lobby-deep', 'ground', GW, 5.2, 'Lobby glazing 1.2 m behind weathered metal piers, with deep mullions and a bench in front.', roof=4., dens=.8)
def _(m):
    k = m.k; a, b, t, z = .5, GW - .5, 4.6, -1.2
    weathered(k, 0, 0, GW, 5.2, [(a, 0, b, t)], 1.5)
    with k.using('indark'): k.reveal(a, 0, b, t, z, 0, 'b')
    with k.using('infloor'): k.quad((a, .02, 0), (b, .02, 0), (b, .02, z), (a, .02, z))
    m.pane(a, 0, b, t, z); bars(k, a, 0, b, t, z, 1.25, (3.4,), 'bronze', .08, .25)
    with k.using('wood'):
        k.box(1.5, .4, -.8, 4.5, .5, -.35)
        with k.lod(1):
            for x in (a, b - .1): k.box(x, 0, -.7, x + .1, t, -.55, skip='-y +y')
    with k.using('frame'), k.lod(1):
        for x in (1.8, 4.1): k.box(x, 0, -.75, x + .1, .4, -.4, skip='-y +y')
    for x in (1.8, 4.2): lamp_down(k, x, t, -.6, 35, .07)
    spill(k, a, .3, b, 4, z, 100)


@module('canopy-ribbed', 'canopy', GW, .6, 'Cantilevered canopy with a coffered, ribbed underside and a glazed top. Origin at the underside.', around=[(-1, 0), (1, 0)], dens=.6)
def _(m):
    k = m.k; D = 5.
    with k.using('clad2'): k.box(0, 0, D - .3, GW, .45, D, skip='-x +x')
    with k.using('panel'):
        k.quad((0, .3, 0), (GW, .3, 0), (GW, .3, D - .3), (0, .3, D - .3))
        for x in (0, 2, 4): k.box(x, .05, 0, x + .25, .3, D - .3, skip='+y -z +z')
        for d in (1.5, 3.1): k.box(0, .08, d, GW, .3, d + .2, skip='+y -x +x')
    with k.using('glass'): k.quad((0, .6, D + .2), (GW, .6, D + .2), (GW, .6, 0), (0, .6, 0))
    with k.using('edge'): k.box(0, .57, D + .15, GW, .6, D + .2, skip='-x +x +y')
    for x in (1.1, 3.1, 5.1):
        for d in (2.4, 4.): lamp_down(k, x, .3, d, 30, .07)


@module('col-smooth', 'column', 1., 8., 'Tall smooth brushed-metal column with fine joints.', back=4., dens=.7)
def _(m):
    k = m.k
    with stand(k):
        with k.using('steel'): k.cyl(0, 0, .5, -.3, 8, 24, cap=False, n1=10)
        with k.using('dark'), k.lod(1):
            for y in (2., 4., 6.): k.cyl(0, 0, .504, y, y + .02, 24, cap=False, dens=.3)
    k.light((0, 5., 1.5), 50, WHITE, 'SPOT', to=(0, 1.5, 0), cone=70, blend=.9)
