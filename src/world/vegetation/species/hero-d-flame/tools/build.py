"""Grow the full-detail yellow flame in Blender and derive game LODs for every tier.
blender -b --factory-startup -P build.py -- <workdir> <variant> [tiers=medium,high] [--source]
Writes <workdir>/out/<tier>-<variant>.{json,bin} for pack.ts."""
import json, math, os, sys, time
import bpy
import numpy as np
from mathutils import Vector, kdtree
from mathutils.bvhtree import BVHTree
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from foliage import Geo, compound, nrm
from skeleton import grow, noise

args = sys.argv[sys.argv.index('--') + 1:]
W, VAR = os.path.abspath(args[0]), int(args[1])
WANT = (args[2] if len(args) > 2 and not args[2].startswith('-') else 'medium,high').split(',')
os.makedirs(f'{W}/out', exist_ok=True)
T0 = time.time()
MODS = json.load(open(f'{W}/bake/mods.json')); MASKS = np.load(f'{W}/bake/masks.npy')
CLS = {}
for i, m in enumerate(MODS): CLS.setdefault(m['cls'].replace('2', ''), []).append(i)
RECT = np.array([m['rect'] for m in MODS]); QUAD = np.array([m['quad'] for m in MODS])
SIZE = np.array([m['sizeM'] for m in MODS]); OPAQ = np.array([m['opaque'] for m in MODS])

# tier: per LOD (total tris, wood tris, cluster class, share of folded clusters, leaf area / footprint)
TIERS = {
    'medium': dict(skin=1200, lods=[(20000, 4500, 'fine', 0.15, 4.4), (6000, 1300, 'mid', 0, 4.2), (2400, 480, 'far', 0, 4.0), (700, 130, 'vfar', 0, 4.2)]),
    'high': dict(skin=1800, lods=[(30000, 7000, 'fine', 0.4, 4.4), (8500, 1800, 'mid', 0.1, 4.2), (3000, 620, 'far', 0, 4.0), (700, 130, 'vfar', 0, 4.2)]),
}
VIS0, VIS1 = 0.55, 1.0
# Vertex tint for fine colour balance without rebaking the atlas.
GRADE = np.array([0.88, 0.92, 0.95])
TILE = 1.4
# Panicles on a tree in full flower. LOD1 and LOD2 keep fewer, larger ones, and LOD1-3 carry more inside their clusters.
PANICLES = 520
PAN_LOD = [(1.0, 1.0), (0.45, 1.45), (0.14, 2.1)]
BLOOM_SHARE = [0, 0.5, 0.5, 1.2]

P, B, TWIGS, LP, LD, LB = grow(VAR)
rng = np.random.default_rng(100 + VAR)

# Fit to the variant's size.
lo, hi = np.percentile(LP, [0.3, 99.7], axis=0)
sx = (P['W'] - 1.8) / (hi[:2] - lo[:2]); sz = (P['H'] - 0.5 - P['fork']) / (hi[2] - P['fork'])
def fit(p):
    p = np.array(p, float); w = np.clip((p[..., 2] - P['fork']) / 5, 0, 1)
    p[..., :2] = (p[..., :2] - (hi[:2] + lo[:2]) / 2 * w[..., None]) * (1 + (sx - 1) * w[..., None])
    p[..., 2] = np.where(p[..., 2] > P['fork'], P['fork'] + (p[..., 2] - P['fork']) * sz, p[..., 2])
    return p
LP = fit(LP)
for b in B: b.pts = fit(b.pts)
TWIGS = [(fit(t), i, k) for t, i, k in TWIGS]
# Leaf centres sit a little out along each leaf.
LC = LP + LD * 0.2
CENTRE = np.array([0, 0, LC[:, 2].mean() - 1.2])
FOOT = math.pi * (P['W'] / 2) ** 2

# ------------------------------------------------------------------ sky visibility from the source leaves
VS = 0.4; O = np.array([-10.4, -10.4, -1.0]); DIM = np.array([52, 52, 48])
def vox(p): return np.clip(((p - O) / VS).astype(int), 0, DIM - 1)
D = np.zeros(DIM)
np.add.at(D, tuple(vox(LC).T), 0.04 / VS ** 3)
def blur(a):
    for ax in range(3): a = (np.roll(a, 1, ax) + 2 * a + np.roll(a, -1, ax)) / 4
    return a
D = blur(D)
k = np.arange(40) + 0.5
zz = 1 - 1.5 * k / 40; aa = k * 2.4; rr = np.sqrt(1 - zz ** 2)
DIRS = np.column_stack([rr * np.cos(aa), rr * np.sin(aa), zz]); WT = np.where(zz > 0, 1.0, 0.35)
# Precompute on a coarser grid.
GS = VS * 2
G = (np.indices(DIM // 2).reshape(3, -1).T + 0.5) * GS + O
vis = np.zeros(len(G)); bent = np.zeros((len(G), 3))
act = np.nonzero((G[:, 2] > 3) & (np.hypot(G[:, 0], G[:, 1]) < 10))[0]
vis[:] = 1; bent[:] = [0, 0, 1]
va = np.zeros(len(act)); ba = np.zeros((len(act), 3))
for d, w in zip(DIRS, WT):
    tau = np.zeros(len(act))
    for s in np.arange(0.4, 10, 0.5):
        tau += D[tuple(vox(G[act] + d * s).T)] * 0.5
    t = np.exp(-tau * 0.6) * w
    va += t; ba += t[:, None] * d
vis[act] = va / WT.sum(); bent[act] = nrm(ba)
VG = vis.reshape(DIM // 2); BG = bent.reshape(*(DIM // 2), 3)
def sample(grid, p):
    f = np.clip((p - O) / GS - 0.5, 0, DIM // 2 - 1.001); i = f.astype(int); t = f - i
    if grid.ndim == 4: t = t[:, :, None]
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (t[:, 0] if dx else 1 - t[:, 0]) * (t[:, 1] if dy else 1 - t[:, 1]) * (t[:, 2] if dz else 1 - t[:, 2])
                out = out + grid[i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz] * w
    return out
raw = sample(VG, LC)
v0, v1 = np.percentile(raw, [12, 80])
openn = lambda x: np.clip((x - v0) / (v1 - v0), 0, 1)

# ------------------------------------------------------------------ mesh helpers
def to_game(p): return np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)

class Mesh:
    def __init__(s): s.parts = []; s.n = 0; s.t = 0
    def add(s, p, n, uv, tint, wind, f):
        s.parts.append((p, n, uv, tint, wind, f + s.n)); s.n += len(p); s.t += len(f)
    def get(s): return [np.concatenate([q[i] for q in s.parts]) for i in range(6)]

def wind_of(p, phase, flutter=0.0, extra=0.0):
    r = np.hypot(p[:, 0], p[:, 1]); h = np.clip((p[:, 2] - P['fork']) / (P['H'] - P['fork']), 0, 1)
    reach = np.clip(r / (P['W'] / 2), 0, 1)
    bend = np.clip(0.6 * h + 0.5 * reach * h, 0, 1)
    osc = np.clip(reach * 0.8 * np.clip((h - 0.1) / 0.25, 0, 1) + extra, 0, 1)
    return np.column_stack([bend, np.broadcast_to(phase, len(p)), np.broadcast_to(flutter, len(p)), osc])

def bark_col(p, n, ao=1.0):
    e = np.clip(0.45 + sample(VG, p + n * 0.4) * 0.8, 0, 1)
    big = noise(p * [1, 1, 0.7], VAR, 0.6); fine = noise(p, 3, 2.0)
    k = (0.75 + 0.25 * np.clip(p[:, 2] / 1.8, 0, 1)) * (1 + big * 0.18 + fine * 0.08) * (0.6 + 0.4 * ao) * (0.9 + 0.15 * e) * 1.1
    mo = (np.clip((n[:, 2] - 0.3) * 1.5, 0, 1) * np.clip(0.5 + big, 0, 1) * np.clip((p[:, 2] - 3.5) / 2, 0, 1) * 0.4)[:, None]
    c = k[:, None] * (1 + mo * np.array([-0.3, 0.05, -0.45]))
    c = c * [1.0, 0.95, 0.9]
    return np.column_stack([c, np.clip((0.75 + 0.25 * ao) * (0.85 + 0.15 * e), 0, 1)])

# Chains: the first child, chosen as leader when grown, continues its parent.
chains, owner = [], {}
def chain(i):
    b = B[i]; pts, rad = [b.pts], [b.r.copy()]
    ci = len(chains); off = 0; owner[i] = (ci, 0)
    while b.kids:
        kids = list(b.kids)
        nxt = B[kids[0]] if b.order > 0 and B[kids[0]].at == len(b.pts) - 1 else None
        for k in kids:
            if nxt is None or k != nxt.i: pending.append(k)
        if nxt is None: break
        off += len(b.pts) - 1; owner[nxt.i] = (ci, off)
        pts.append(nxt.pts[1:]); rad.append(nxt.r[1:]); b = nxt
    pts, rad = np.concatenate(pts), np.concatenate(rad)
    if len(rad) > 4 and B[i].order:  # ease steps in radius
        rad = np.minimum.accumulate(rad)
        for _ in range(8): rad = np.convolve(np.pad(rad, 2, mode='edge'), np.ones(5) / 5, 'valid')
        rad = np.minimum.accumulate(rad)
    chains.append(dict(p=pts, r=rad, b=i, phase=B[i].phase))
pending = [0]
while pending: chain(pending.pop(0))
chains_sorted = sorted(range(len(chains)), key=lambda c: -B[chains[c]['b']].load - (1e-3 if c == 0 else 0))
# Where each chain leaves its parent chain.
ROOT = {ci: (owner[B[c['b']].parent][0], owner[B[c['b']].parent][1] + B[c['b']].at) for ci, c in enumerate(chains) if ci}
for ci, (pc, j) in ROOT.items():
    assert np.linalg.norm(chains[pc]['p'][j] - chains[ci]['p'][0]) < 1e-6
    chains[ci]['r'] = np.minimum(chains[ci]['r'], chains[pc]['r'][j] * 0.92)

def tube(pts, rad, sides, rough=0.0, flare=False):
    t = nrm(np.gradient(pts, axis=0))
    n = nrm(np.cross(t[0], [0.31, 0.17, 0.93])); N = []
    for d in t:
        n = nrm(n - d * (n @ d)); N.append(n)
    N = np.array(N); Bn = np.cross(t, N)
    a = np.linspace(0, 2 * np.pi, sides + 1)
    d = np.cos(a)[None, :, None] * N[:, None] + np.sin(a)[None, :, None] * Bn[:, None]
    r = rad[:, None] * np.ones(sides + 1)
    if rough: r = r * (1 + rough * noise(pts[:, None] + d * 1.2, 1, 1.6))
    if flare:
        z = pts[:, 2][:, None]; f = np.exp(-np.maximum(z, 0) / 0.45)
        r = r * (1 + f * (0.3 + 0.15 * np.sin(a * 6 + VAR)[None] * np.cos(a * 2 + 1)[None] + 0.15 * np.sin(a * 5)[None]))
    p = pts[:, None] + d * r[..., None]
    circ = 2 * np.pi * rad[0] / TILE; us = max(1, round(circ)) if circ > 0.7 else max(0.12, circ)
    vv = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]) / TILE
    uv = np.stack(np.broadcast_arrays(a[None] / (2 * np.pi) * us, vv[:, None]), -1)
    i = (np.arange(len(pts) - 1)[:, None] * (sides + 1) + np.arange(sides)).ravel()
    f = np.concatenate([np.stack([i, i + 1, i + sides + 2], 1), np.stack([i, i + sides + 2, i + sides + 1], 1)])
    return p.reshape(-1, 3), d.reshape(-1, 3), uv.reshape(-1, 2), f

def bmesh_obj(name, v, f):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v)); me.vertices.foreach_set('co', np.asarray(v, np.float32).ravel())
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', np.asarray(f, np.int32).ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 3, dtype=np.int32))
    me.update(calc_edges=True)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob

def evaluated(ob):
    dg = bpy.context.evaluated_depsgraph_get(); e = ob.evaluated_get(dg); me = e.to_mesh(); me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', v)
    n = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('normal', n)
    f = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', f)
    e.to_mesh_clear()
    return v.reshape(-1, 3).astype(float), n.reshape(-1, 3).astype(float), f.reshape(-1, 3)

bpy.ops.wm.read_factory_settings(use_empty=True)

# ------------------------------------------------------------------ smooth forks: voxel-remeshed trunk and limb bases
SKIN_Z = P['fork'] + 2.2
cut = {}
sv, sf, sn = [], [], 0
def capped(p, f, sides):
    n = len(p) // (sides + 1); last = (n - 1) * (sides + 1)
    caps = [[0, k + 1, k] for k in range(1, sides - 1)] + [[last, last + k, last + k + 1] for k in range(1, sides - 1)]
    return np.concatenate([f, caps])
for ci, c in enumerate(chains):
    if c['r'][0] < 0.09 or c['p'][0, 2] > SKIN_Z - 0.8: continue
    if ci and owner[B[c['b']].parent][0] not in cut: continue
    if ci and owner[B[c['b']].parent][1] + B[c['b']].at >= cut[owner[B[c['b']].parent][0]]: continue
    e = 1
    while e < len(c['p']) - 1 and c['p'][e, 2] < SKIN_Z and c['r'][e] > 0.075: e += 1
    if e < 3: continue
    cut[ci] = e
    pts, rad = c['p'][:e + 1].copy(), c['r'][:e + 1].copy()
    if ci == 0:
        pts = np.vstack([pts[0] - [0, 0, 0.6], pts, pts[-1] + [0, 0, 0.25], pts[-1] + [0, 0, 0.5]]); rad = np.concatenate([[rad[0]], rad, rad[-1] * np.array([0.85, 0.4])])
    else: rad[-1] *= 0.75; rad[-2] *= 0.95
    p, _, _, f = tube(pts, rad, 20, 0.08, ci == 0)
    sv.append(p); sf.append(capped(p, f, 20) + sn); sn += len(p)
skin = bmesh_obj('skin', np.concatenate(sv), np.concatenate(sf))
rm = skin.modifiers.new('r', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = 0.03
sm = skin.modifiers.new('s', 'SMOOTH'); sm.factor = 1.0; sm.iterations = 12
hv, hn, hf = evaluated(skin)
skin.modifiers.clear()
bpy.data.objects.remove(skin)
# Keep only what is above the buried base.
hf = hf[(hv[hf][:, :, 2] > -0.7).any(1)]
skin = bmesh_obj('skin', hv, hf)
bvh = BVHTree.FromPolygons(hv.tolist(), hf.tolist())

# Segment lookup for UVs.
seg_p, seg_c, seg_t, seg_n, seg_d = [], [], [], [], []
for ci, e in cut.items():
    c = chains[ci]; pts = c['p'][:e + 1]; t = nrm(np.gradient(pts, axis=0)); n = nrm(np.cross(t[0], [0.31, 0.17, 0.93]))
    dist = 0
    for i in range(len(pts) - 1):
        n = nrm(n - t[i] * (n @ t[i])); L = np.linalg.norm(pts[i + 1] - pts[i])
        for u in np.linspace(0, 1, 6, endpoint=False):
            seg_p.append(pts[i] + (pts[i + 1] - pts[i]) * u); seg_c.append(ci); seg_t.append(t[i]); seg_n.append(n); seg_d.append((dist + u * L, c['r'][i]))
        dist += L
seg_p, seg_c, seg_t, seg_n, seg_d = map(np.array, (seg_p, seg_c, seg_t, seg_n, seg_d))
kd = kdtree.KDTree(len(seg_p))
for i, p in enumerate(seg_p): kd.insert(p, i)
kd.balance()
reps = {ci: max(1, round(2 * np.pi * chains[ci]['r'][0] / TILE)) for ci in cut}

def skin_mesh(m, target):
    skin.modifiers.clear()
    dm = skin.modifiers.new('d', 'DECIMATE'); dm.ratio = min(1, target / len(hf))
    v, n, f = evaluated(skin)
    # Nearest surface among the candidate segments.
    seg = np.zeros(len(v), int)
    for i, p in enumerate(v):
        near = np.array([j for _, j, _ in kd.find_n(p, 24)])
        seg[i] = near[np.argmin(np.linalg.norm(seg_p[near] - p, axis=1) - seg_d[near, 1])]
    ao = np.ones(len(v))
    for i in range(len(v)):
        o = Vector(v[i] + n[i] * 0.03); hit = 0
        for d in DIRS[::4]:
            dd = d if d @ n[i] > 0 else -d
            if bvh.ray_cast(o, Vector(dd), 0.8)[0] is not None: hit += 1
        ao[i] = 1 - hit / 10
    col = bark_col(v, n, ao); wnd = wind_of(v, 0.0); wnd[:, 3] = 0
    grp = seg_c[seg[f[:, 0]]]
    # UVs per face corner, then weld identical corners.
    cv = f.ravel(); cg = np.repeat(grp, 3); cs = seg[cv].copy()
    wrong = np.nonzero(seg_c[cs] != cg)[0]
    for g in np.unique(cg[wrong]):
        idx = np.nonzero(seg_c == g)[0]; w = wrong[cg[wrong] == g]
        cs[w] = idx[np.argmin(((v[cv[w]][:, None] - seg_p[idx][None]) ** 2).sum(-1), 1)]
    q = v[cv] - seg_p[cs]; bb = np.cross(seg_t[cs], seg_n[cs])
    u = (np.arctan2((q * bb).sum(1), (q * seg_n[cs]).sum(1)) / (2 * np.pi)).reshape(-1, 3)
    u = (u - np.round(u - u[:, :1])).ravel()
    rp = np.array([reps[g] for g in cg])
    vv = np.where(cg == 0, v[cv, 2], seg_d[cs, 0]) / TILE
    uv = np.column_stack([u * rp + cg * 0.37, vv])
    key = np.column_stack([cv, cg, np.round(uv[:, 0] * 50)])
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    s = cv[first]
    m.add(v[s], n[s], uv[first], col[s], wnd[s], inv.reshape(-1, 3))

def simplify(p, tol, keep=()):
    """Indices of the fewest points that hold the polyline within `tol`, always including `keep`."""
    fixed = sorted({0, len(p) - 1, *keep}); out = set(fixed)
    stack = list(zip(fixed[:-1], fixed[1:]))
    while stack:
        i, j = stack.pop()
        if j - i < 2: continue
        d = p[j] - p[i]; q = p[i + 1:j] - p[i]
        t = np.clip(q @ d / max(d @ d, 1e-9), 0, 1)
        err = np.linalg.norm(q - t[:, None] * d, axis=1); k = int(err.argmax())
        if err[k] > tol: out.add(i + 1 + k); stack += [(i, i + 1 + k), (i + 1 + k, j)]
    return sorted(out)


def on_line(p, ix, j):
    """Point and radius blend on the drawn polyline (indices ix into p) at source index j."""
    k = min(max(np.searchsorted(ix, j, 'right') - 1, 0), len(ix) - 2)
    a, b = ix[k], ix[k + 1]
    return k, (j - a) / (b - a)


def wood(m, lod, cap, tier):
    """Draws the frame. Every branch root is seated on the centre line of the tube actually drawn for its parent."""
    if lod == 0: skin_mesh(m, TIERS[tier]['skin'])
    q = {'medium': 1, 'high': 1.2}[tier] if lod == 0 else 1
    rmin = [0.0, 0.022, 0.035, 0.08][lod]
    floor = [0.009, 0.03, 0.045, 0.05][lod]
    twig_share = 0.04 if lod == 0 else 0
    room = cap * (1 - twig_share) - m.t

    def plan(ci, loose):
        c = chains[ci]; r0 = c['r'][0]
        s0 = max(0, cut[ci] - 2) if lod == 0 and ci in cut else 0
        e = len(c['p']) - 1
        if lod:
            while e > s0 + 1 and c['r'][e] < rmin * 0.7: e -= 1
        rr = r0 * q * 1.6
        sides = [10, 8, 7, 6, 5, 4, 3][np.searchsorted(-np.array([0.5, 0.35, 0.24, 0.15, 0.1, 0.06]), -rr)]
        tol = np.clip(r0 * 0.4, 0.04, 0.07) / q
        if lod == 1: sides = max(3, sides // 2 + 1) if ci == 0 or r0 > 0.1 else 3; tol = 0.12
        if lod >= 2: sides = 5 if ci == 0 else 3; tol = 0.25 if lod == 2 else 0.6
        if loose > 1 and ci: sides = max(3, sides - 1)
        return s0, e, sides, tol * loose

    # Choose the branches first, thickest first, so each parent knows where its children attach.
    chosen, used = {}, 0
    for ci in chains_sorted:
        c = chains[ci]; r0 = c['r'][0]
        if ci and (r0 < rmin or ROOT[ci][0] not in chosen or ROOT[ci][1] > chosen[ROOT[ci][0]][1]): continue
        loose = 1.0 if used < room * 0.5 else 1.8
        s0, e, sides, tol = plan(ci, loose)
        cost = (len(simplify(c['p'][s0:e + 1], tol)) - (1 if s0 or not ci else 0)) * sides * 2
        if ci and used + cost > room * 0.92 and (lod or r0 < 0.07): continue
        chosen[ci] = (s0, e, sides, tol); used += cost

    drawn = {}
    for ci, (s0, e, sides, tol) in chosen.items():
        c = chains[ci]
        # Thick children get a ring of their own on the parent.
        keep = [ROOT[k][1] - s0 for k in chosen if k and ROOT[k][0] == ci and s0 < ROOT[k][1] < e and chains[k]['r'][0] > (0.1 if lod == 0 else 9)]
        ix = [s0 + i for i in simplify(c['p'][s0:e + 1], tol, keep)]
        pts = c['p'][ix].copy(); rad = np.maximum(c['r'][ix], floor)
        if ci:
            pc, j = ROOT[ci]; pp, pr, pix = drawn[pc]
            if j < pix[0]: root, prad = c['p'][0], chains[pc]['r'][j]  # inside the remeshed fork
            else:
                k, t = on_line(c['p'], pix, j); root = pp[k] * (1 - t) + pp[k + 1] * t; prad = pr[k] * (1 - t) + pr[k + 1] * t
            rad = np.minimum(rad, max(prad * 0.95, floor * 0.8))
            if not s0:
                # Ease the root onto the drawn parent.
                L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
                pts = pts + (root - pts[0]) * np.clip(1 - L / 1.5, 0, 1)[:, None]
        if s0: rad[0] *= 0.85
        # Ease the tip down over the last stretch.
        if len(rad) > 3: rad[-2] *= 0.8
        rad[-1] *= 0.5
        drawn[ci] = (pts, rad, ix)
        dp, dr = pts, rad
        if ci and not s0:
            # Sink the open end back inside the parent so no rim shows at the joint.
            back = nrm(dp[1] - dp[0]) * min(prad * 0.6, 0.15)
            dp = np.vstack([dp[0] - back, dp]); dr = np.concatenate([[dr[0] * 0.8], dr])
        p, n, uv, f = tube(dp, dr, sides, 0.05 if lod == 0 and sides >= 8 else 0, ci == 0 and lod < 2)
        wnd = wind_of(p, c['phase'])
        if lod == 0 and ci:
            # Match the remeshed fork, which does not oscillate, where tubes leave it.
            wnd[:, 3] *= np.clip((p[:, 2] - SKIN_Z) / 1.5, 0, 1)
        m.add(p, n, uv + c['phase'], bark_col(p, n), wnd, f)
    if lod: return
    # Fine twigs, favouring those seen from the street, rooted on the drawn end of their branch.
    cand = [t for t in TWIGS if owner[t[1]][0] in drawn and t[0][2, 2] > t[0][0, 2] - 0.3]
    cand.sort(key=lambda t: t[0][0, 2] - 0.5 * np.hypot(*t[0][0, :2]))
    room = max(0, int((cap - m.t) // 12))
    cand = cand[:max(room, int(len(cand) * 0.5))]
    for j in np.linspace(0, len(cand) - 1, min(room, len(cand))).astype(int):
        pts, bi, _ = cand[j]
        pp, pr, _ = drawn[owner[bi][0]]
        pts = pp[-1] + (pts - pts[0]) * 0.55  # ends stay inside the leaves
        r0 = min(0.009, pr[-1] * 1.4)
        pts[0] = pp[-1] + (pp[-2] - pp[-1]) * 0.15
        p, n, uv, f = tube(pts, np.array([r0, r0 * 0.7, 0.004]), 3)
        m.add(p, n, uv, bark_col(p, n) * [0.8, 0.8, 0.8, 1], wind_of(p, B[bi].phase), f)

# ------------------------------------------------------------------ clusters
def partition(idx, n):
    """Split points into n groups of similar size by recursive median cuts."""
    out, stack = [], [(idx, n)]
    while stack:
        idx, n = stack.pop()
        if n <= 1 or len(idx) < 2: out.append(idx); continue
        ax = np.argmax(np.ptp(LC[idx], 0) * [1, 1, 1.4])
        a = n // 2; k = min(len(idx) - 1, max(1, len(idx) * a // n))
        o = idx[np.argpartition(LC[idx, ax], k)]
        stack += [(o[:k], a), (o[k:], n - a)]
    return out

PHASE = np.array([b.phase for b in B])
LC_PAD = np.array([b.pts[-1] for b in B])
# Hidden interior leaves are dropped.
keep = np.nonzero(raw > np.percentile(raw, 10))[0]

def leaf_shade(p, face, tone, hue):
    e = openn(sample(VG, p)); bn = sample(BG, p)
    g = nrm((p - CENTRE) * [1, 1, 1.2] + [0, 0, 1.0])
    n = nrm(bn * 0.8 + g * 1.0 + face * 0.8 + [0, 0, 0.4])
    t0, t1, t2 = np.array(P['tone']) * GRADE
    # Shade holds the colour; exposed leaves are a little paler, as in photographs.
    c = np.column_stack([tone * t0 * (1 + hue), tone * t1, tone * t2 * (1 - hue + 0.12 * (e - 0.5)), VIS0 + (VIS1 - VIS0) * e])
    return n, c

def clusters(m, count, cls, fold, area, lod, r):
    groups = partition(keep, count)
    gid = np.concatenate([np.full(len(g), i) for i, g in enumerate(groups)]); idx = np.concatenate(groups)
    n = len(groups); cnt = np.bincount(gid, minlength=n)[:, None]
    mean = lambda X: np.column_stack([np.bincount(gid, X[idx, j], n) for j in range(X.shape[1])]) / cnt
    C = mean(LC); Dg = mean(LD); bi = LB[[g[0] for g in groups]]; ph = PHASE[bi]
    out = nrm((C - CENTRE) * [1, 1, 1.2])
    loc = nrm((C - LC_PAD[bi]) * [1, 1, 1.2] + [0, 0, 0.25])
    # Sprigs on top of the dome lie flatter; those on its flanks tilt outward.
    rimness = np.clip(1 - out[:, 2] * 1.4, 0, 1)
    side = r.random(n) < 0.3 + 0.3 * rimness + (0.1 if lod else 0)
    elev = np.where(side, r.uniform(28, 50, n), r.uniform(55, 80, n)) * np.pi / 180
    face = out * 0.8 + loc * 0.6
    az = np.arctan2(face[:, 1], face[:, 0]) + r.normal(0, np.where(side, 1.1, 1.3), n)
    Z = np.column_stack([np.cos(az) * np.cos(elev), np.sin(az) * np.cos(elev), np.sin(elev)])
    Y = np.where(side[:, None], np.array([0, 0, 1.0]) + r.normal(0, 0.3, (n, 3)), Dg * [1, 1, 0.3] + r.normal(0, 0.6, (n, 3)))
    X = nrm(np.cross(Y, Z) + 1e-4); Y = np.cross(Z, X)
    mod = np.where(side, r.choice(CLS[cls + 'side'], n), r.choice(CLS[cls], n))
    bloom = np.zeros(n, bool)
    if BLOOM_SHARE[lod]:
        # The same flowering patches as LOD0, carried inside the coarser clusters.
        bloom = r.random(n) < np.clip(bloom_at(C) * BLOOM_SHARE[lod] * 1.6, 0, 0.95)
        mod = np.where(bloom, r.choice(CLS[cls + 'bloom'], n), mod)
        Z = np.where(bloom[:, None], nrm(Z * [1, 1, 0.6]), Z)
        Y = np.where(bloom[:, None], np.array([0, 0, 1.0]) + r.normal(0, 0.25, (n, 3)), Y)
        X = nrm(np.cross(Y, Z) + 1e-4); Y = np.cross(Z, X)
    # Sprig size varies about twofold, partly shared across a pad.
    w = (cnt[:, 0] / cnt.mean()) ** 0.5 * r.uniform(0.8, 1.25, n) * (1 + 0.1 * noise(LC_PAD[bi], VAR + 5, 1.1))
    s = np.sqrt(area * P['dens'] * FOOT / (OPAQ[mod] * w * w).sum()) * w
    size = SIZE[mod] * s[:, None]
    flip = np.where(r.random(n) < 0.5, -1, 1)
    big = noise(C, VAR + 9, 0.5)
    # Whole limbs and pads differ in age and vigour, with finer scatter inside each.
    limb = noise(C, VAR + 31, 0.7); pad = noise(LC_PAD[bi], VAR + 17, 0.9)
    e0 = openn(sample(VG, C))
    tone = (0.86 + 0.4 * e0) * (1 + big * 0.12 + pad * 0.12 + r.normal(0, 0.09, n))
    hue = limb * 0.08 + pad * 0.07 + r.normal(0, 0.03, n)
    hue = hue - hue.mean()
    hue = np.where(bloom, hue * 0.3, hue)
    tone = np.where(bloom, tone * 0.95, tone)
    nf = int(n * fold)
    folded = np.zeros(n, bool); folded[np.argsort(-(e0 + r.random(n) * 0.5))[:nf]] = True
    q = QUAD[mod]
    def emit(sel, st, dz, tris, fl):
        k = sel.sum()
        if not k: return
        nv = st.shape[1]
        lx = (st[..., 0] - 0.5) * size[sel, 0, None] * flip[sel, None]; ly = (st[..., 1] - 0.5) * size[sel, 1, None]
        lz = dz * size[sel].mean(1)[:, None]
        p = (C[sel, None] + lx[..., None] * X[sel, None] + ly[..., None] * Y[sel, None] + lz[..., None] * Z[sel, None]).reshape(-1, 3)
        R = RECT[mod[sel]]
        uv = (R[:, None, :2] + st * (R[:, None, 2:] - R[:, None, :2])).reshape(-1, 2)
        rep = lambda a: np.repeat(a, nv, 0)
        # Shade runs across each spray, darker toward its base, so no spray reads as one flat tone.
        g_ = 0.85 + 0.3 * st[..., 1].ravel()
        nn, col = leaf_shade(p, rep(loc[sel] + Z[sel] * 0.3) + (p - rep(C[sel])) * 1.5, rep(tone[sel]) * g_, rep(hue[sel]))
        f = (np.array(tris)[None] + (np.arange(k) * nv)[:, None, None]).reshape(-1, 3)
        m.add(p, nn, uv, col, wind_of(p, rep(ph[sel]), np.tile(fl, k) * (1 if lod == 0 else 0.3), 0.1), f)
    # Plain clusters: a quad creased along its diagonal.
    sel = ~folded; k = sel.sum()
    tw = (r.uniform(0.1, 0.2, (k, 1)) * (1 if lod < 2 else 0.6)) * np.array([[1, -1, 1, -1]])
    emit(sel, q[sel], tw, [[0, 1, 2], [0, 2, 3]], [0.3, 0.3, 1, 1])
    # Bent clusters: the sprig arches along its length, so it has depth from the side.
    sel = folded; k = sel.sum()
    qq = q[sel]
    st = np.stack([qq[:, 0], qq[:, 1], (qq[:, 1] + qq[:, 2]) / 2, qq[:, 2], qq[:, 3], (qq[:, 0] + qq[:, 3]) / 2], 1)
    arch = r.uniform(0.16, 0.28, (k, 1)); roll = r.uniform(-0.08, 0.08, (k, 1))
    dz = arch * np.array([[-0.5, -0.5, 0.6, -0.7, -0.7, 0.6]]) + roll * np.array([[0, 0, 0, 1, -1, 0]])
    emit(sel, st, dz, [[0, 1, 2], [0, 2, 5], [5, 2, 3], [5, 3, 4]], [0.2, 0.2, 0.6, 1, 1, 0.6])
    return n, float(np.median(size.mean(1)))

# Flowering is patchy: whole limbs carry more panicles than others, on the upper and outer crown only.
def bloom_at(p):
    e = openn(sample(VG, p)); up = nrm(p - CENTRE)[:, 2]
    patch = np.clip(0.8 + 1.1 * noise(p, VAR + 41, 0.55), 0.1, 1.6)
    return np.clip(e * 1.6 - 0.5, 0, 1) * np.clip(0.65 + 1.2 * up, 0.1, 1.3) * patch * P['bloom']

NPAN = int(PANICLES * P['bloom'])

def panicles(m, r, lod):
    """Erect panicles standing clear of exposed twig tips, rooted inside the leaves. Each is one piece
    turned toward the outside of the crown and leaning back, so it keeps its shape from the street and from above."""
    # Candidates among the kept source leaves, so every stalk rises out of foliage.
    src = keep[::4]
    cand = LC[src]; tb = LB[src]
    w = bloom_at(cand)
    # Weighted order without replacement, then keep panicles apart so each stands on its own.
    order = np.argsort(-r.random(len(cand)) ** (1 / np.maximum(w, 1e-6)))
    order = order[w[order] > 0.02 * P['bloom']]
    share, grow_ = PAN_LOD[lod]; want = int(NPAN * share)
    gap = (0.42 if P['bloom'] > 0.5 else 0.6) / share ** 0.5
    taken, pick = {}, []
    cell = np.floor(cand / gap).astype(int)
    near = [(i, j, k) for i in (-1, 0, 1) for j in (-1, 0, 1) for k in (-1, 0, 1)]
    for i in order:
        x, y, z = cell[i]
        if any(np.linalg.norm(cand[q] - cand[i]) < gap for a, b, c in near for q in taken.get((x + a, y + b, z + c), ())): continue
        taken.setdefault((x, y, z), []).append(i); pick.append(i)
        if len(pick) == want: break
    pick = np.array(pick); n = len(pick)
    o = cand[pick]
    out = nrm(o - CENTRE)
    az = np.arctan2(out[:, 1], out[:, 0]) + r.normal(0, 0.6, n)
    face = np.column_stack([np.cos(az), np.sin(az), np.zeros(n)])
    up = nrm(np.array([0, 0, 1.0]) + out * [0.3, 0.3, 0] - face * r.uniform(0.15, 0.5, (n, 1)) + r.normal(0, 0.1, (n, 3)))
    o = o + out * (0.12 + 0.3 * (grow_ - 1)) - up * 0.08 * grow_ ** 2
    h = r.uniform(0.5, 0.66, n) * grow_
    mod = r.choice(CLS['pan'], n)
    e = openn(sample(VG, o))
    vary = r.normal(1, 0.08, n); warm = r.normal(0, 0.04, n)
    X = nrm(np.cross(up, face))
    q = QUAD[mod]; R = RECT[mod]
    asp = SIZE[mod, 0] / SIZE[mod, 1]
    hh = h / (q[:, 2, 1] - q[:, 0, 1])
    lx = (q[..., 0] - 0.5) * (hh * asp)[:, None] * r.choice([-1, 1], n)[:, None]; ly = (q[..., 1] - q[:, :1, 1]) * hh[:, None]
    p = (o[:, None] + lx[..., None] * X[:, None] + ly[..., None] * up[:, None]).reshape(-1, 3)
    uv = (R[:, None, :2] + q * (R[:, None, 2:] - R[:, None, :2])).reshape(-1, 2)
    nn = nrm(np.repeat(out * 0.7 + [0, 0, 1.0], 4, 0) + (p - np.repeat(o, 4, 0)) * 1.0)
    t = np.repeat((0.58 + 0.2 * e) * vary, 4) * np.tile([0.9, 0.9, 1.05, 1.05], n)
    col = np.column_stack([t, t * (1 + np.repeat(warm, 4)), t * 0.3, np.ones(len(t))])
    f = (np.array([[0, 1, 2], [0, 2, 3]])[None] + (np.arange(n) * 4)[:, None, None]).reshape(-1, 3)
    m.add(p, nn, uv, col, wind_of(p, np.repeat(PHASE[tb[pick]], 4), np.tile([0.2, 0.2, 0.8, 0.8], n) * (1 if lod == 0 else 0.3), 0.1), f)
    return n

def projected(m):
    """Opaque coverage (m2) seen from the front and from above."""
    p, _, uv, _, _, f = m.get()
    tri = p[f]; tuv = uv[f]
    # Sample points inside each triangle and test the coarse mask.
    bc = np.random.default_rng(0).dirichlet([1, 1, 1], 12)
    S = np.einsum('sk,tkj->tsj', bc, tri).reshape(-1, 3); U = np.einsum('sk,tkj->tsj', bc, tuv).reshape(-1, 2)
    g = 8; cell = np.clip((U * g).astype(int), 0, g - 1)
    lut = np.zeros((g, g), int); org = np.zeros((len(MODS), 2)); span = np.zeros(len(MODS))
    for i, md in enumerate(MODS):
        (x0, y0), k = md['slot'], md['span']; lut[x0:x0 + k, y0:y0 + k] = i; org[i] = (x0, y0); span[i] = k
    mi = lut[cell[:, 0], cell[:, 1]]
    loc = np.clip(((U * g - org[mi]) / span[mi, None] * 32).astype(int), 0, 31)
    a = MASKS[mi, loc[:, 1], loc[:, 0]]
    S = S[np.random.default_rng(1).random(len(a)) < a]
    res = []
    for i, j in ((0, 2), (0, 1)):
        ij = ((S[:, [i, j]] + 30) / 0.25).astype(int); res.append(len(np.unique(ij[:, 0] * 1000 + ij[:, 1])) * 0.0625)
    return res

# ------------------------------------------------------------------ source tree in Blender
if '--source' in args:
    g = Geo()
    for i in range(3):
        g = Geo(); compound(g, [0, 0, 0], np.eye(3), 0.3, rng, 1.6, True)
        v, f, _, _ = g.arrays(); src = bmesh_obj(f'leaf{i}', v, f); src.hide_render = True
        sel = np.arange(i, len(LP), 3)
        pts = bpy.data.meshes.new('pts'); pts.vertices.add(len(sel)); pts.vertices.foreach_set('co', LP[sel].astype(np.float32).ravel()); pts.update()
        ob = bpy.data.objects.new(f'leaves{i}', pts); bpy.context.scene.collection.objects.link(ob)
        ng = bpy.data.node_groups.new(f'inst{i}', 'GeometryNodeTree')
        ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
        gi, go, io, oi, rv = (ng.nodes.new(t) for t in ('NodeGroupInput', 'NodeGroupOutput', 'GeometryNodeInstanceOnPoints', 'GeometryNodeObjectInfo', 'FunctionNodeRandomValue'))
        oi.inputs[0].default_value = src; rv.data_type = 'FLOAT_VECTOR'
        rv.inputs['Min'].default_value = (-0.5, -0.5, 0); rv.inputs['Max'].default_value = (0.5, 0.5, 6.28)
        ng.links.new(gi.outputs[0], io.inputs['Points']); ng.links.new(oi.outputs['Geometry'], io.inputs['Instance'])
        ng.links.new(rv.outputs[0], io.inputs['Rotation']); ng.links.new(io.outputs[0], go.inputs[0])
        ob.modifiers.new('i', 'NODES').node_group = ng
        mat = bpy.data.materials.new('g'); mat.diffuse_color = (0.12, 0.25, 0.05, 1); src.data.materials.append(mat)
    vv, ff, o = [], [], 0
    for pts, rad in [(c['p'], c['r']) for c in chains] + [(t, np.array([0.02, 0.014, 0.008])) for t, _, _ in TWIGS]:
        p, _, _, f = tube(pts, rad, 8 if rad[0] > 0.1 else 4); vv.append(p); ff.append(f + o); o += len(p)
    wob = bmesh_obj('wood', np.concatenate(vv), np.concatenate(ff))
    mat = bpy.data.materials.new('b'); mat.diffuse_color = (0.25, 0.2, 0.15, 1); wob.data.materials.append(mat)
    skin.hide_render = True
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.color_type = 'MATERIAL'
    sc.display.shading.show_cavity = True; sc.display.shading.show_shadows = True
    sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.6, 0.7, 0.85)
    cam = bpy.data.cameras.new('c'); cam.lens = 40; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    co.location = (0, -30, 5); co.rotation_euler = (Vector((0, 0, 7.5)) - co.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.resolution_x, sc.render.resolution_y = 1600, 900; sc.render.image_settings.file_format = 'JPEG'
    sc.render.filepath = f'{W}/out/source-{VAR}.jpg'; bpy.ops.render.render(write_still=True)
    bpy.ops.wm.save_as_mainfile(filepath=f'{W}/out/source-{VAR}.blend')
    skin.hide_render = False

for tier in [t for t in WANT if t in TIERS]:
    T = TIERS[tier]; blob = []; head = []; off = 0; stats = []
    def put(a, dt):
        global off
        b = np.ascontiguousarray(a, dt).tobytes(); blob.append(b); o = off; off += len(b); return o
    for lod, (total, wcap, cls, fold, area) in enumerate(T['lods']):
        wm, lm = Mesh(), Mesh()
        wood(wm, lod, wcap, tier)
        r = np.random.default_rng(VAR * 10 + lod + (0 if lod == 3 else 50 * list(TIERS).index(tier)))
        npan = panicles(lm, r, lod) if lod < len(PAN_LOD) else 0
        count = int((total - wm.t - lm.t) / (2 + 2 * fold)) - 2
        n, med = clusters(lm, count, cls, fold, area, lod, r)
        parts = []
        for atlas, m in (('hero-d-flame/bark', wm), ('hero-d-flame/leaves', lm)):
            p, nn, uv, col, wnd, f = m.get()
            c8 = np.column_stack([col[:, :3] * 127.5, col[:, 3] * 255])
            parts.append(dict(atlas=atlas, n=len(p), ni=f.size, p=put(to_game(p), '<f4'), nrm=put(to_game(nrm(nn)), '<f4'), uv=put(uv, '<f4'),
                              tint=put(np.clip(np.round(c8 / 3) * 3, 0, 255), 'u1'), wind=put(np.clip(np.round(wnd * 255 / 5) * 5, 0, 255), 'u1'), i=put(f, '<u4')))
        head.append(parts)
        stats.append(dict(tris=wm.t + lm.t, wood=wm.t, clusters=n, clusterM=round(med, 2), leafArea=area, panicles=npan, cover=[round(c) for c in projected(lm)]))
        print(tier, lod, stats[-1], round(time.time() - T0), flush=True)
    open(f'{W}/out/{tier}-{VAR}.bin', 'wb').write(b''.join(blob))
    json.dump(dict(variant=VAR, tier=tier, lods=head, stats=stats, source=dict(leaves=len(LP), branches=len(B), twigs=len(TWIGS), orders=max(b.order for b in B))),
              open(f'{W}/out/{tier}-{VAR}.json', 'w'))
