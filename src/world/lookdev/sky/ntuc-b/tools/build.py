"""Builds the detailed NTUC Centre model, bakes it to one atlas and writes three light LODs.
usage: python3 build.py OUT.bin [WORK_DIR] [key=value ...]
Local frame: +x toward the south-east (bay) face, +z toward the south-west (Marina Boulevard) face."""
import sys, os, math, json, time
import numpy as np
from PIL import Image
from baker import Chart, GBuf, Atlas, Mesh, pack, uv_of, write_pack, encode, lin, srgb, blur
import facade as fc
import nightfit
import crown
from facade import F, BASE, BAY, LOOK, temp

OUT = sys.argv[1]; WORK = sys.argv[2] if len(sys.argv) > 2 else '/tmp/ntuc-b'
for a in sys.argv[3:]:
    k, v = a.split('=')
    if k.startswith('n.'): nightfit.FIT[k[2:]] = float(v)
    elif k.startswith('s.'): crown.SIGN[k[2:]] = float(v)
    else: LOOK[k] = float(v)
os.makedirs(WORK, exist_ok=True)
SIZE = 2048; SS = 3; EMAX = 4.0

Y = lambda k: BASE + k * F
TOP_E, TOP_W, TOP_C, TERR_C = 33, 29, 32.6, 25
T0, T1 = 10, 14          # sky terraces
EX0, EX1, EZ0, EZ1 = 7.1, 29.4, -24.1, 17.5
WX0, WX1, WZ0, WZ1 = -32.9, -10.6, -16.2, 17.5
CZ0, CZ1 = -8.3, 14.8
# SE terrace and spine
TS0, TS1, TD = -16.4, 9.6, 6.0
SP_E = (-6.5, -0.1)
# NW terrace and spine
TW0, TW1 = -3.0, 15.0
SP_W = (5.0, 11.4)

# ---------------- massing as solids and cuts ----------------
solids = []   # (lo, hi, style or dict, op)
def add(x0, y0, z0, x1, y1, z1, st): solids.append(((x0, y0, z0), (x1, y1, z1), st, 1))
def cut(x0, y0, z0, x1, y1, z1, st='inner'): solids.append(((x0, y0, z0), (x1, y1, z1), st, 0))

# lobby, set back behind the colonnade
add(EX0 + 3, -2, EZ0 + 3, EX1 - 3, BASE, EZ1 - 3, 'lobby')
add(WX0 + 3, -2, WZ0 + 3, WX1 - 3, BASE, WZ1 - 3, 'lobby')
add(WX1 - 3, -2, CZ0 + 2, EX0 + 3, BASE, CZ1 - 1, 'lobby')
# east wing
add(EX0, BASE, EZ0, EX1, Y(TOP_E), EZ1, {'+x': 'front', '-x': 'side', '-z': 'side', '+z': 'fins', '+y': 'roof'})
add(8.4, BASE, -25.7, 24.1, Y(TOP_E), EZ0, {'*': 'side', '+y': 'roof'})
cut(25.2, BASE, EZ0 - 1, 28.2, Y(TOP_E) + 1, EZ0 + 2.2, 'slot')
cut(EX1 - TD, Y(T0), TS0, EX1 + 1, Y(T1), TS1, 'inner')
# middle
add(WX1, BASE, CZ0, EX0, Y(TERR_C), CZ1, {'*': 'side', '+z': 'recess', '+y': 'garden'})
add(WX1, Y(TERR_C), CZ0 + 5, EX0, Y(TOP_C), CZ1 - 3, {'*': 'core', '+y': 'roof'})
add(WX1, -2, CZ1 - 1, EX0 + 0.7, 28.8, 20.3, {'*': 'podium', '+y': 'garden'})
# west wing
add(WX0, BASE, WZ0, WX1, Y(TOP_W), WZ1, {'-x': 'back', '+x': 'side', '-z': 'side', '+z': 'fins', '+y': 'garden'})
cut(WX0 - 1, Y(T0), TW0, WX0 + TD, Y(T1), TW1, 'inner')
cut(WX0 - 1, Y(TOP_W - 13), WZ0 - 1, WX0 + 5, Y(TOP_W - 11), WZ0 + 9, 'inner')


def style_of(st, side):
    if isinstance(st, str):
        if st == 'inner': return {'+y': 'deck', '-y': 'soffit'}.get(side, 'inner')
        return {'+y': 'roof', '-y': 'soffit'}.get(side, st)
    return st.get(side, st.get('*', 'soffit' if side == '-y' else 'side'))


axes = [np.unique(np.round([c[i] for lo, hi, _, _ in solids for c in (lo, hi)], 3)) for i in range(3)]
idx = lambda i, v: int(np.searchsorted(axes[i], round(v, 3) - 1e-4))
shape = tuple(len(a) - 1 for a in axes)
occ = np.full(shape, -1, int); cutter = np.full(shape, -1, int)
for n, (lo, hi, st, op) in enumerate(solids):
    sl = tuple(slice(idx(i, lo[i]), idx(i, hi[i])) for i in range(3))
    if op: occ[sl] = n; cutter[sl] = -1
    else: occ[sl] = -1; cutter[sl] = n

SIDES = {'+x': (0, 1), '-x': (0, -1), '+y': (1, 1), '-y': (1, -1), '+z': (2, 1), '-z': (2, -1)}
# (s axis, s sign, t axis, t sign) per side, matching T = (N.z, 0, -N.x)
FR = {'+x': (2, -1, 1, 1), '-x': (2, 1, 1, 1), '+z': (0, 1, 1, 1), '-z': (0, -1, 1, 1), '+y': (0, 1, 2, -1), '-y': (0, 1, 2, 1)}


def solid_at(P):
    """Occupancy of points (..., 3)."""
    ii = [np.searchsorted(axes[i], P[..., i]) - 1 for i in range(3)]
    ok = np.ones(P.shape[:-1], bool)
    for i in range(3): ok &= (ii[i] >= 0) & (ii[i] < shape[i])
    o = occ[tuple(np.clip(ii[i], 0, shape[i] - 1) for i in range(3))] >= 0
    return (o & ok) | (P[..., 1] < 0)


rng0 = np.random.default_rng(3)
DIRS = rng0.normal(size=(48, 3)); DIRS /= np.linalg.norm(DIRS, axis=1, keepdims=True)


def visibility(P, N, reach):
    """Share of the hemisphere over N that is open within `reach`."""
    vis = np.zeros(P.shape[:-1]); tot = 0
    steps = np.geomspace(0.4, reach, 10)
    for d in DIRS:
        w = d @ N
        if w < 0.1: continue
        hit = np.zeros(P.shape[:-1], bool)
        for s in steps: hit |= solid_at(P + d * s)
        vis += w * ~hit; tot += w
    return vis / tot


# exposed faces grouped by plane and style
groups = {}
for side, (ax, sg) in SIDES.items():
    nb = np.roll(occ, -sg, axis=ax); nc = np.roll(cutter, -sg, axis=ax)
    edge = [slice(None)] * 3; edge[ax] = -1 if sg > 0 else 0; nb[tuple(edge)] = -1; nc[tuple(edge)] = -1
    for c in zip(*np.nonzero((occ >= 0) & (nb < 0))):
        plane = axes[ax][c[ax] + (1 if sg > 0 else 0)]
        if side == '-y' and plane < 0: continue
        st = style_of(solids[nc[c]][2] if nc[c] >= 0 else solids[occ[c]][2], side)
        if side == '-y': st = 'soffit'
        groups.setdefault((side, float(plane), st), []).append(c)


def merge(cells, a, b):
    """Greedy rectangles over grid cells."""
    left = set((c[a], c[b]) for c in cells); out = []
    for i, j in sorted(left):
        if (i, j) not in left: continue
        i1 = i
        while (i1 + 1, j) in left: i1 += 1
        j1 = j
        while all((q, j1 + 1) in left for q in range(i, i1 + 1)): j1 += 1
        for q in range(i, i1 + 1):
            for r in range(j, j1 + 1): left.discard((q, r))
        out.append((axes[a][i], axes[a][i1 + 1], axes[b][j], axes[b][j1 + 1]))
    return out


WEIGHT = {'front': 1.0, 'side': 1.15, 'back': 0.8, 'fins': 0.7, 'recess': 0.5, 'inner': 0.7, 'slot': 0.6, 'core': 1.2, 'lobby': 0.4, 'roof': 0.3, 'garden': 0.4, 'deck': 0.3, 'soffit': 0.35, 'podium': 0.5}
charts, walls = [], []
def islands(R):
    """Split rectangles that do not touch, so no atlas space is spent between them."""
    left = list(R); out = []
    touch = lambda a, b: a[0] <= b[1] + 1e-6 and b[0] <= a[1] + 1e-6 and a[2] <= b[3] + 1e-6 and b[2] <= a[3] + 1e-6
    while left:
        cur = [left.pop()]; grow = True
        while grow:
            grow = False
            for r in left[:]:
                if any(touch(r, q) for q in cur): cur.append(r); left.remove(r); grow = True
        out.append(cur)
    return out


for (side, plane, st), cells in groups.items():
  sa, ss, ta, ts = FR[side]; ax, sg = SIDES[side]
  for R in islands(merge(cells, sa, ta)):
    s0 = min(min(r[0] * ss, r[1] * ss) for r in R); s1 = max(max(r[0] * ss, r[1] * ss) for r in R)
    t0 = min(min(r[2] * ts, r[3] * ts) for r in R); t1 = max(max(r[2] * ts, r[3] * ts) for r in R)
    # the faces the race cameras see get the texels
    wgt = WEIGHT[st] * (1.25 if side == '-z' and st in ('side', 'core') else 0.75 if side == '+x' and st == 'side' else 1)
    ch = Chart(f'{st}{side}{plane}', s1 - s0, t1 - t0, st, wgt, side=side, plane=plane, s0=s0, t0=t0)
    charts.append(ch); walls.append((ch, R))

SW = {}
def swatch(name, w, h, st, weight=1.5, **kw):
    SW[name] = Chart(name, w, h, st, weight, **kw); charts.append(SW[name])
swatch('spineE', 6.4, Y(TOP_E) + 5 - Y(TOP_E - 5), 'spine', 1.6, mark=True)
swatch('spineW', 6.4, 30, 'spine', 1.2, mark=True)
swatch('spineS', 1.5, 28, 'spine', 0.8, mark=False)
swatch('steel', 4, 4, 'steel')
swatch('trim', 4, 4, 'trim')
swatch('column', 4, 18, 'column', 1.0)
swatch('pier', 2, 10, 'pier', 1.0)
swatch('leaf', 8, 8, 'leaf', 1.5)
swatch('leaf2', 8, 8, 'leaf2', 1.5)
swatch('trunk', 2, 4, 'trunk')
swatch('fin', 2, 8, 'fin')
swatch('rail', 6, 1.2, 'rail')
swatch('word', 14, 3.4, 'word', 2.0)
swatch('plant', 8, 4, 'plant', 1.0)
swatch('canopy', 6, 6, 'canopy', 1.0)

K = pack(charts, SIZE)
print(f'{len(charts)} charts at {K:.1f} px/m')


def world(ch, s, t, d=0.0):
    side, plane, s0, t0 = (ch.kw[k] for k in ('side', 'plane', 's0', 't0'))
    sa, ss, ta, ts = FR[side]; ax, sg = SIDES[side]
    s, t = np.broadcast_arrays(np.asarray(s, float), np.asarray(t, float))
    P = np.zeros(s.shape + (3,)); P[..., ax] = plane + sg * d; P[..., sa] = (s + s0) * ss; P[..., ta] = (t + t0) * ts
    return P


def normal(side):
    ax, sg = SIDES[side]; n = np.zeros(3); n[ax] = sg; return n


# ---------------- bake ----------------
NF = {k: nightfit.val(k) for k in nightfit.FIT}
ten = fc.Tenancy(int(LOOK.get('seed', 11)), lit=LOOK['lit'])
atlas = Atlas(SIZE); nsolids = 0; t_start = time.time()
for n, ch in enumerate(charts):
    rng = np.random.default_rng(100 + n)
    mark = None
    g = GBuf(ch, SS); st = ch.style; y0 = ch.kw.get('t0', 0); side = ch.kw.get('side')
    if st == 'front':
        fc.curtain(g, rng, ten, y0, weight=1.15)
        s = -SP_E[0] - ch.kw['s0'] + 1.0
        fc.sign(g, fc.wordmark, s, Y(TOP_E) - y0 - 9.2, s + 15, Y(TOP_E) - y0 - 5.4, fc.RED, fc.RED_E * LOOK['sign'])
    elif st == 'back':
        fc.curtain(g, rng, ten, y0)
    elif st == 'side':
        fc.curtain(g, rng, ten, y0, bands=4 if side == '-z' else 0, weight=1.1)
    elif st == 'fins':
        fc.curtain(g, rng, ten, y0, fins=True, lit=0.8)
    elif st == 'recess':
        fc.curtain(g, rng, ten, y0, lit=1.1, dark=0.8)
    elif st == 'slot':
        fc.curtain(g, rng, ten, y0, lit=0.5, dark=0.6, edge=False)
    elif st == 'inner':
        fc.curtain(g, rng, ten, y0, lit=1.3, dark=0.6, weight=0.6)
    elif st == 'podium':
        fc.curtain(g, rng, ten, y0, lit=1.2, bands=0)
    elif st == 'core':
        fc.panels(g, rng, crown.CORE, 3.0, 1.5, 0.55, joint=0.06, var=0.035, grime=0.05, emit=np.array([0.035, 0.03, 0.027], np.float32))
        mark = crown.on_core(g, side)
        g.occlude(0.8, 0.6)
    elif st == 'lobby': fc.lobby(g, rng)
    elif st == 'soffit':
        fc.soffit(g, rng, lin('#b8a88e') if ch.kw['plane'] > BASE + 1 else lin('#a89c88'), 0.55 * NF['terrace'] if ch.kw['plane'] > BASE + 1 else 0.7)
    elif st == 'roof': fc.roof(g, rng)
    elif st == 'garden': fc.roof(g, rng, True)
    elif st == 'deck': fc.panels(g, rng, lin('#8a847a'), 1.2, 1.2, 0.8, emit=temp(0.8) * 0.06 * NF['terrace'])
    elif st == 'spine':
        fc.panels(g, rng, lin('#a9c2bf'), 1.6, 2.25, 0.3, glass=0.35, emit=np.array([1.0, 0.95, 0.95], np.float32) * NF['spine'], joint=0.08, var=0.04)
        g.emit *= (0.75 + 0.35 * (g.t / ch.h))[..., None]
        if ch.kw['mark']:
            mark = crown.place(g, 0.5, ch.h - 7.4, 5.9, ch.h - 1.2, 0.8, crown.RED)
    elif st == 'word':
        g.fill(fc.RED * 0.6, 0.4, 0, 0, fc.RED_E * 0.0)
        fc.sign(g, fc.wordmark, 0, 0, ch.w, ch.h, fc.RED, fc.RED_E * LOOK['sign'])
    elif st == 'steel': fc.metal(g, rng, lin('#b8bec2'), 0.4, glow=(0.07, 0.075, 0.085))
    elif st == 'trim': fc.metal(g, rng, lin('#c4cccc'), 0.35, glow=(0.04, 0.045, 0.05))
    elif st == 'fin': fc.metal(g, rng, lin('#b8bcbc'), 0.35)
    elif st == 'column': fc.metal(g, rng, lin('#b8bec4'), 0.3, glow=temp(0.6) * 0.35 * NF['terrace'], grad=lambda t: 0.25 + 0.9 * t ** 3 + 0.6 * (1 - t) ** 6)
    elif st == 'pier': fc.metal(g, rng, lin('#8e8c88'), 0.6, glow=temp(0.85) * 0.4, grad=lambda t: 0.3 + t ** 2)
    elif st == 'leaf': fc.foliage(g, rng, 0.0)
    elif st == 'leaf2': fc.foliage(g, rng, 0.5 * NF['terrace'])
    elif st == 'trunk': fc.metal(g, rng, lin('#4a3e32'), 0.9)
    elif st == 'rail': fc.metal(g, rng, lin('#5a7070'), 0.2); g.glass[:] = 0.6; g.box(0, ch.h - 0.12, ch.w, ch.h, 0.05, fc.MULLION, 0.4)
    elif st == 'plant':
        g.fill(lin('#5c6062'), 0.6)
        for t in np.arange(0, ch.h, 0.4): g.box(0, t, ch.w, t + 0.22, 0.1, lin('#8a8e90'), 0.5, bevel=0.08)
        g.occlude(0.3)
    elif st == 'canopy': fc.panels(g, rng, lin('#9aa4a4'), 1.5, 1.5, 0.3, glass=0.5, emit=temp(0.8) * 0.15)
    nsolids += g.solids
    m = g.down()
    if side:
        # large-scale occlusion from the massing, traced at 1.5 m and filtered up
        _, _, pw, ph = ch.rect
        nx, ny = max(2, int(ch.w / 1.5) + 1), max(2, int(ch.h / 1.5) + 1)
        S, T = np.meshgrid((np.arange(nx) + 0.5) / nx * ch.w, ch.h - (np.arange(ny) + 0.5) / ny * ch.h)
        P = world(ch, S, T, 0.3); N = normal(side)
        v = 0.5 * visibility(P, N, 6) + 0.5 * visibility(P, N, 30)
        up = np.asarray(Image.fromarray(v.astype(np.float32)).resize((pw, ph), Image.BILINEAR))
        m['ao'] = m['ao'] * (0.25 + 0.75 * up)
    if mark is not None: m['ao'] = crown.lift(mark, m['ao'])
    atlas.put(ch, m)
print(f'baked {nsolids} solids in {time.time() - t_start:.0f}s')

# ---------------- light meshes ----------------

def word_cells():
    """Coarse occupancy of the wordmark, for the free-standing letters on the frame."""
    a = fc.wordmark((56, 16)); return a > 0.45


WORD = word_cells()


def build(lod):
    M = Mesh(SIZE); rng = np.random.default_rng(7)
    A = (1, 1, 0, 0); MET = (1, 1, 0.2, 0)
    for ch, R in walls:
        sa, ss, ta, ts = FR[ch.kw['side']]
        for r in R:
            a0, a1 = sorted((r[0] * ss - ch.kw['s0'], r[1] * ss - ch.kw['s0'])); b0, b1 = sorted((r[2] * ts - ch.kw['t0'], r[3] * ts - ch.kw['t0']))
            st = [(a0, b0), (a1, b0), (a1, b1), (a0, b1)]
            M.face([world(ch, s, t) for s, t in st], ch, st, A)
    seg = (16, 8, 5)[lod]

    def tree(x, y, z, r, h, lit=False):
        c = SW['leaf2' if lit else 'leaf']
        if lod == 0:
            M.cyl(x, z, y, y + h - r, 0.18, SW['trunk'], 6)
            for _ in range(4):
                o = rng.normal(0, r * 0.4, 3)
                M.blob((x + o[0], y + h - r + o[1] * 0.5, z + o[2]), (r * 0.75, r * 0.7, r * 0.75), c, rng, 1)
        elif lod == 1:
            M.blob((x, y + h - r, z), (r, r * 1.05, r), c, rng, 1)
            if h - r * 2 > 0.5: M.box((x - 0.2, y, z - 0.2), (x + 0.2, y + h - r, z + 0.2), SW['trunk'], skip=('+y', '-y'))
        else:
            M.blob((x, y + h - r, z), (r * 1.1, r * 1.1, r * 1.1), c, rng, 0)

    # spines
    e0, e1 = Y(TOP_E - 5), Y(TOP_E) + 5
    M.box((EX1, e0, SP_E[0]), (EX1 + 1.0, e1, SP_E[1]), SW['spineS'], A, skip=('-x',), sides={'+x': SW['spineE']}, top=SW['trim'], bottom=SW['trim'])
    w1 = Y(TOP_W) + 14
    M.box((WX0 - 1.0, w1 - 30, SP_W[0]), (WX0 + 4, w1, SP_W[1]), SW['spineS'], A, sides={'-x': SW['spineW']}, top=SW['trim'], bottom=SW['trim'])

    # sky terraces: columns, frame trim, balustrade, planting
    def terrace(xf, sg, z0, z1, ncol):
        y0, y1 = Y(T0), Y(T1); xc = xf - sg * 1.2
        for i in range(ncol):
            z = z0 + 1.3 + (z1 - z0 - 2.6) * i / (ncol - 1)
            M.cyl(xc, z, y0, y1, 0.6, SW['column'], seg, MET)
        xa, xb = sorted((xf, xf + sg * 0.35)); t = 0.4
        M.box((xa, y1, z0 - t), (xb, y1 + t, z1 + t), SW['trim']); M.box((xa, y0 - t, z0 - t), (xb, y0, z1 + t), SW['trim'])
        M.box((xa, y0, z0 - t), (xb, y1, z0), SW['trim'], skip=('+y', '-y')); M.box((xa, y0, z1), (xb, y1, z1 + t), SW['trim'], skip=('+y', '-y'))
        if lod < 2:
            ra, rb = sorted((xf - sg * 0.2, xf - sg * 0.3)); M.box((ra, y0, z0), (rb, y0 + 1.1, z1), SW['rail'], skip=('-y',))
        for i in range(ncol - 1):
            for f in ((0.3, 0.7) if lod < 2 else (0.5,)):
                z = z0 + 1.3 + (z1 - z0 - 2.6) * (i + f) / (ncol - 1)
                tree(xf - sg * 3.0, y0, z, 1.6 if lod < 2 else 2.2, 4.6, True)
    terrace(EX1, 1, TS0, TS1, 4)
    terrace(WX0, -1, TW0, TW1, 3)
    M.cyl(WX0 + 1, WZ0 + 1, Y(TOP_W - 13), Y(TOP_W - 11), 0.55, SW['column'], seg, MET)

    # open steel frame around the west roof, with stacked rails on the face toward the bay
    fy0, fy1 = Y(TOP_W), Y(TOP_W) + 9.5; fx0, fx1 = WX0 + 0.3, WX1 - 0.3; fz0, fz1 = WZ0 + 0.8, WZ1 - 1.5
    b = 0.9 if lod < 2 else 1.3
    posts = [fz0, fz0 + 8, fz0 + 16, fz0 + 24, fz1]
    for z in posts:
        M.box((fx0, fy0, z - b / 2), (fx0 + b, fy1, z + b / 2), SW['steel'], MET, skip=('-y',))
    for x in (fx0 + 7.2, fx0 + 14.4, fx1 - b):
        M.box((x, fy0, fz0 - b / 2), (x + b, fy1, fz0 + b / 2), SW['steel'], MET, skip=('-y',))
    M.box((fx0, fy1 - b, fz0 - b / 2), (fx0 + b, fy1, fz1), SW['steel'], MET)
    M.box((fx0, fy1 - b, fz0 - b / 2), (fx1, fy1, fz0 + b / 2), SW['steel'], MET)
    M.box((fx0, fy1 - b, fz1 - b / 2), (fx0 + 7, fy1, fz1 + b / 2), SW['steel'], MET)
    M.box((fx0 + 7 - b, fy0, fz1 - b / 2), (fx0 + 7, fy1, fz1 + b / 2), SW['steel'], MET, skip=('-y',))
    r = 0.6 if lod < 2 else 0.9
    for k in ((1, 2, 3) if lod < 2 else (1.5, 3)):
        yy = fy1 - b - k * 1.7
        M.box((fx0, yy, fz0 - 0.3), (fx1, yy + r, fz0 + 0.3), SW['steel'], MET)
        M.box((fx0 + 0.15, yy, fz0), (fx0 + 0.75, yy + r, fz1), SW['steel'], MET)
    # free-standing letters hung on the frame
    wc = SW['word']; wz0 = fz0 + 2.5; wy1 = fy1 - 2.5; ww, wh = 14, 3.4
    cells = WORD if lod < 2 else WORD.reshape(8, 2, 28, 2).mean((1, 3)) > 0.35
    R_, C_ = cells.shape
    for j in range(R_):
        i = 0
        while i < C_:
            if not cells[j, i]: i += 1; continue
            k = i
            while k < C_ and cells[j, k]: k += 1
            s0, s1 = i / C_ * ww, k / C_ * ww; t1 = wh - j / R_ * wh; t0 = t1 - wh / R_
            x = fx0 - 0.15; yy = wy1 - wh
            st = [(s0, t0), (s1, t0), (s1, t1), (s0, t1)]
            M.face([(x, yy + t, wz0 + s) for s, t in st], wc, st, A)
            i = k
    if lod < 2:
        for t in (0.7, 2.4): M.box((fx0 - 0.1, wy1 - wh + t, wz0), (fx0, wy1 - wh + t + 0.12, wz0 + ww), SW['steel'], MET)

    # roof gardens
    step = (3.2, 4.0, 7.0)[lod]
    for z in np.arange(WZ0 + 3.5, WZ1 - 2, step):
        for x in ((WX0 + 3.5, WX1 - 3) if lod < 2 else (WX0 + 4,)):
            if SP_W[0] - 2 < z < SP_W[1] + 2 and x < WX0 + 6: continue
            tree(x + rng.uniform(-0.8, 0.8), fy0, z, rng.uniform(1.8, 2.4) * (1.3 if lod == 2 else 1), rng.uniform(3.5, 5))
    for x in np.arange(WX1 + 2.2, EX0 - 1.5, step * 0.85):
        tree(x, Y(TERR_C), CZ0 + 2.6 + rng.uniform(-0.4, 0.4), rng.uniform(2.2, 2.9), rng.uniform(4.5, 7))
    if lod < 2:
        M.box((WX1, Y(TERR_C), CZ0), (EX0, Y(TERR_C) + 1.2, CZ0 + 0.15), SW['rail'], skip=('-y',))
        for x in np.arange(WX1 + 3, EX0 - 1, 5): tree(x, 28.8, 18.5, 1.5, 3.5)

    # plant on the east roof and a maintenance rail over the core
    M.box((12, Y(TOP_E), -8), (24, Y(TOP_E) + 3, 8), SW['plant'], skip=('-y',))
    if lod < 2: M.box((WX1 + 2, Y(TOP_C) + 1.5, CZ0 + 7), (EX0 - 2, Y(TOP_C) + 2.3, CZ0 + 7.8), SW['steel'], MET)

    # lobby colonnade
    def piers(x0, z0, x1, z1):
        L = math.hypot(x1 - x0, z1 - z0); n = max(1, round(L / 9))
        for i in range(n + 1):
            x, z = x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n
            M.box((x - 0.6, -2, z - 0.6), (x + 0.6, BASE, z + 0.6), SW['pier'], skip=('+y', '-y'))
    piers(EX1 - 1, EZ0 + 1, EX1 - 1, EZ1 - 1); piers(EX0 + 1, EZ0 + 1, EX1 - 10, EZ0 + 1); piers(EX0 + 1, EZ1 - 1, EX1 - 10, EZ1 - 1)
    piers(WX0 + 1, WZ0 + 1, WX0 + 1, WZ1 - 1); piers(WX0 + 10, WZ0 + 1, WX1 - 1, WZ0 + 1); piers(WX0 + 10, WZ1 - 1, WX1 - 1, WZ1 - 1)
    M.box((EX1, 6.0, -12), (EX1 + 5, 6.6, 6), SW['steel'], top=SW['canopy'])

    # corner trims give the silhouette a crisp edge
    if lod < 2:
        t = 0.45
        for x, z, top in ((EX1, EZ0, TOP_E), (EX1, EZ1, TOP_E), (EX0, EZ0, TOP_E), (EX0, EZ1, TOP_E), (24.1, -25.7, TOP_E), (8.4, -25.7, TOP_E),
                          (WX1, WZ0, TOP_W), (WX0, WZ1, TOP_W), (WX1, WZ1, TOP_W), (WX0, WZ0, TOP_W - 13)):
            M.box((x - t / 2, BASE, z - t / 2), (x + t / 2, Y(top), z + t / 2), SW['trim'], skip=('-y',))

    # relief that is geometry up close and texture further out
    def relief(ch, R, every, depth, width, transoms):
        sa, ss, ta, ts = FR[ch.kw['side']]
        n, bw = fc.bays(ch.w)
        for r in R:
            a0, a1 = sorted((r[0] * ss - ch.kw['s0'], r[1] * ss - ch.kw['s0'])); b0, b1 = sorted((r[2] * ts - ch.kw['t0'], r[3] * ts - ch.kw['t0']))
            def prism(s0, s1, t0, t1, d):
                P = [world(ch, s, t, q) for q in (0, d) for s, t in ((s0, t0), (s1, t1))]
                lo = np.minimum.reduce(P); hi = np.maximum.reduce(P)
                back = ('-' if ch.kw['side'][0] == '+' else '+') + ch.kw['side'][1]
                M.box(lo, hi, SW['fin'], A, skip=(back, '+y', '-y') if t1 - t0 > s1 - s0 else (back, '-y'))
            for i in range(every, n, every):
                s = i * bw
                if a0 + 0.3 < s < a1 - 0.3: prism(s - width / 2, s + width / 2, b0, b1, depth)
            if transoms:
                for k in range(40):
                    t = Y(k) + 1.45 - ch.kw['t0']
                    if b0 + 0.5 < t < b1 - 0.5: prism(a0, a1, t - 0.05, t + 0.05, 0.16)
    for ch, R in walls:
        if ch.style == 'fins':
            if lod == 0: relief(ch, R, 1, 0.6, 0.3, False)
            elif lod == 1: relief(ch, R, 2, 0.6, 0.4, False)
        elif ch.style in ('front', 'side', 'back') and ch.w > 6:
            if lod == 0: relief(ch, R, 2, 0.22, 0.12, True)
    return M


meshes = [build(l) for l in range(3)]
print('tris', [m.tris for m in meshes])

ang = math.atan2(99, 155); c, s = math.cos(ang), math.sin(ang)
xf = lambda P: np.stack([P[:, 0] * c - P[:, 2] * s, P[:, 1], P[:, 0] * s + P[:, 2] * c], 1)
alb = srgb(atlas.alb); em = srgb(atlas.emit / EMAX); nrm = atlas.nrm * 0.5 + 0.5; nrm[..., 2] = 1
for k, a in (('albedo', alb), ('emit', em), ('normal', nrm), ('data', atlas.dat)):
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(f'{WORK}/{k}.png')
maps = dict(albedo=encode(alb, quality=88, method=5), emit=encode(em, quality=85, method=5),
            normal=encode(nrm, quality=90, method=5), data=encode(atlas.dat, quality=90, method=5))
meta = dict(origin=[-36.4, 4.0, 79.4], rot=[c, s], emax=EMAX, solids=nsolids, density=round(K, 2))
os.makedirs(os.path.dirname(OUT), exist_ok=True)
write_pack(OUT, meshes, maps, meta, xf)
json.dump({ch.name: ch.rect for ch in charts}, open(f'{WORK}/charts.json', 'w'))
print({k: len(v) // 1024 for k, v in maps.items()}, 'total KB', os.path.getsize(OUT) // 1024)
