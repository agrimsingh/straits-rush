"""Grow a full-detail Hopea or Sterculia in Blender and derive game LODs for every tier.
blender -b --factory-startup -P build.py -- <workdir> <species> <variant> [tiers=medium,high] [--source]
Writes <workdir>/out/<species>-<tier>-<variant>.{json,bin} for pack.ts."""
import json, math, os, sys, time
import bpy
import numpy as np
from mathutils import Vector, kdtree
from mathutils.bvhtree import BVHTree
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from foliage import Geo, nrm, shoot, use
from skeleton import grow, noise

args = sys.argv[sys.argv.index('--') + 1:]
W, SP, VAR = os.path.abspath(args[0]), args[1], int(args[2])
use(SP)
WANT = (args[3] if len(args) > 3 and not args[3].startswith('-') else 'medium,high').split(',')
os.makedirs(f'{W}/out', exist_ok=True)
T0 = time.time()
MODS = json.load(open(f'{W}/bake/mods.json')); MASKS = np.load(f'{W}/bake/masks.npy')
CLS = {}
for i, m in enumerate(MODS):
    if m['sp'] == SP: CLS.setdefault(m['cls'], []).append(i)
RECT = np.array([m['rect'] for m in MODS]); QUAD = np.array([m['quad'] for m in MODS])
SIZE = np.array([m['sizeM'] for m in MODS]); OPAQ = np.array([m['opaque'] for m in MODS])

# Per species and tier: per LOD (total tris, wood tris, cluster class, share of folded clusters, leaf area / footprint).
# LOD1-3 cost no more than the cheapest mahogany on main (3496 / 1106 / 352). The runtime pads LOD2 and LOD3 to
# multiples of 128 triangles, so LOD2 sits just under such a multiple and LOD3 stays within the same three chunks.
TIERS = {
    'hopea': {
        'medium': dict(skin=800, lods=[(12000, 3000, 'fine', 0, 5.0), (3200, 700, 'mid', 0, 5.0), (1020, 220, 'far', 0, 5.4), (352, 56, 'vfar', 0, 6.0)]),
        'high': dict(skin=1200, lods=[(17000, 4200, 'fine', 0.25, 5.0), (3400, 760, 'mid', 0, 5.0), (1020, 220, 'far', 0, 5.4), (352, 56, 'vfar', 0, 6.0)]),
    },
    'sterculia': {
        'medium': dict(skin=700, lods=[(10000, 2600, 'fine', 0, 5.2), (2800, 640, 'mid', 0, 5.2), (1020, 220, 'far', 0, 5.6), (352, 56, 'vfar', 0, 6.0)]),
        'high': dict(skin=1100, lods=[(15000, 3800, 'fine', 0.25, 5.2), (3200, 720, 'mid', 0, 5.2), (1020, 220, 'far', 0, 5.6), (352, 56, 'vfar', 0, 6.0)]),
    },
}[SP]
LOOK = {
    'hopea': dict(grade=(1.14, 1.18, 1.24), bark=(0.58, 0.5, 0.45), gaps=7, inner=12),
    'sterculia': dict(grade=(1.02, 1.18, 1.18), bark=(0.78, 0.72, 0.7), gaps=4, inner=6),
}[SP]
VIS0, VIS1 = 0.55, 1.0
# Vertex tint for fine colour balance without rebaking the atlas.
GRADE = np.array(LOOK['grade'])
TILE = 1.4
# Share of LOD0 sprigs replaced by clumps: base, plus extra in the sheltered interior.
CLUMP = (0.3, 0.4)
GAPS = LOOK['gaps']

P, B, TWIGS, LP, LD, LB = grow(SP, VAR)
rng = np.random.default_rng(100 + VAR)

# Fit to the variant's size. Leaf centres start a little above `clear`, leaving room for the cards.
lo, hi = np.percentile(LP, 0.5, 0), np.percentile(LP, 99.5, 0)
z0, z1 = P['clear'] + 0.35, P['H'] - 0.7
sx = (P['W'] - 1.4) / (hi[:2] - lo[:2])
def fit(p):
    p = np.array(p, float); w = np.clip((p[..., 2] - P['fork']) / 3, 0, 1)
    p[..., :2] = (p[..., :2] - (hi[:2] + lo[:2]) / 2 * w[..., None]) * (1 + (sx - 1) * w[..., None])
    p[..., 2] = np.interp(p[..., 2], [-5, P['fork'], lo[2], hi[2], 40], [-5, P['fork'], z0, z1, 40 + z1 - hi[2]])
    return p
LP = fit(LP)
for b in B: b.pts = fit(b.pts)
TWIGS = [(fit(t), i, k) for t, i, k in TWIGS]
# Leaf centres sit a little out along each leaf.
LC = LP + LD * 0.15
CENTRE = np.array([0, 0, LC[:, 2].mean() - 1.0])
# Deep crowns: outward direction is mostly sideways.
OUTW = np.array([1, 1, 0.7])
FOOT = math.pi * (P['W'] / 2) ** 2

# ------------------------------------------------------------------ sky visibility from the source leaves
VS = 0.4; O = np.array([-10.4, -10.4, -1.0]); DIM = np.array([52, 52, 52])
def vox(p): return np.clip(((p - O) / VS).astype(int), 0, DIM - 1)
D = np.zeros(DIM)
np.add.at(D, tuple(vox(LC).T), FOOT * 12 / len(LC) / VS ** 3)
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
    for s in np.arange(0.4, 11, 0.5):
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
v0, v1 = np.percentile(raw, [15, 88])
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
    # Wood inside the crown sits in shade.
    inside = np.clip((p[:, 2] - P['fork'] - 1.0) / 3, 0, 1) * (1 - 0.5 * openn(sample(VG, p)))
    k = (0.8 + 0.2 * np.clip(p[:, 2] / 1.8, 0, 1)) * (1 + big * 0.1 + fine * 0.05) * (0.6 + 0.4 * ao) * (0.9 + 0.15 * e) * 1.1 * (1 - 0.35 * inside)
    mo = (np.clip((n[:, 2] - 0.3) * 1.5, 0, 1) * np.clip(0.5 + big, 0, 1) * np.clip((p[:, 2] - 3.5) / 2, 0, 1) * 0.4)[:, None]
    c = k[:, None] * (1 + mo * np.array([-0.3, 0.05, -0.45]))
    c = c * LOOK['bark']
    return np.column_stack([c, np.clip((0.75 + 0.25 * ao) * (0.85 + 0.15 * e) * (1 - 0.35 * inside), 0, 1)])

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
    if len(rad) > 4:  # ease steps in radius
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
        # Buttresses: narrow ridges that run a short way up the trunk, stronger on Hopea.
        z = pts[:, 2][:, None]; f = np.exp(-np.maximum(z, 0) / (0.35 + 0.3 * P['flare']))
        ridge = np.maximum(np.cos(a * 5 + VAR * 2 + 0.5 * np.sin(a * 2 + 1)), 0) ** 2
        r = r * (1 + f * P['flare'] * (0.25 + 0.6 * ridge[None]))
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
SKIN_Z = P['fork'] + 2.6
cut = {}
sv, sf, sn = [], [], 0
def capped(p, f, sides):
    n = len(p) // (sides + 1); last = (n - 1) * (sides + 1)
    caps = [[0, k + 1, k] for k in range(1, sides - 1)] + [[last, last + k, last + k + 1] for k in range(1, sides - 1)]
    return np.concatenate([f, caps])
for ci, c in enumerate(chains):
    if c['r'][0] < 0.065 or c['p'][0, 2] > SKIN_Z - 0.8: continue
    if ci and owner[B[c['b']].parent][0] not in cut: continue
    if ci and owner[B[c['b']].parent][1] + B[c['b']].at >= cut[owner[B[c['b']].parent][0]]: continue
    e = 1
    while e < len(c['p']) - 1 and c['p'][e, 2] < SKIN_Z and c['r'][e] > 0.055: e += 1
    if e < 3: continue
    cut[ci] = e
    pts, rad = c['p'][:e + 1].copy(), c['r'][:e + 1].copy()
    if ci == 0: pts = np.vstack([pts[0] - [0, 0, 0.6], pts]); rad = np.concatenate([[rad[0]], rad])
    rad[-1] *= 0.75; rad[-2] *= 0.95
    p, _, _, f = tube(pts, rad, 30, 0.08, ci == 0)
    sv.append(p); sf.append(capped(p, f, 30) + sn); sn += len(p)
skin = bmesh_obj('skin', np.concatenate(sv), np.concatenate(sf))
rm = skin.modifiers.new('r', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = 0.025
sm = skin.modifiers.new('s', 'SMOOTH'); sm.factor = 1.0; sm.iterations = 8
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
    rmin = [0.0, 0.02, 0.03, 0.06][lod]
    floor = [0.009, 0.028, 0.04, 0.05][lod]
    twig_share = 0.03 if lod == 0 else 0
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
        if lod >= 2: sides = 5 if ci == 0 else 4 if r0 > 0.12 and lod == 2 else 3; tol = (0.12 if r0 > 0.1 else 0.25) if lod == 2 else 0.3 if r0 > 0.12 else 0.6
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
        if ci and used + cost > room * 0.92: continue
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
    # Fine twigs, favouring those seen from the street, rooted on the drawn tube of their branch.
    cand = [t for t in TWIGS if owner[t[1]][0] in drawn and t[0][2, 2] > t[0][0, 2] - 0.3 and t[2] > drawn[owner[t[1]][0]][2][0]]
    cand.sort(key=lambda t: t[0][0, 2] - 0.5 * np.hypot(*t[0][0, :2]))
    room = max(0, int((cap - m.t) // 12))
    cand = cand[:max(room, int(len(cand) * 0.5))]
    for j in np.linspace(0, len(cand) - 1, min(room, len(cand))).astype(int):
        pts, bi, at = cand[j]
        pp, pr, pix = drawn[owner[bi][0]]
        k, t = on_line(None, pix, at); root = pp[k] * (1 - t) + pp[k + 1] * t
        pts = root + (pts - pts[0]) * 0.6  # ends stay inside the leaves
        r0 = min(0.009, (pr[k] * (1 - t) + pr[k + 1] * t) * 0.9)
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
# Each branch's foliage is shaded around the middle of its leafy stretch.
LC_PAD = np.array([b.pts[int(len(b.pts) * (0.5 + b.leafy / 2) * 0.95)] for b in B])
# Hidden interior leaves are dropped, and so are those in a few pockets, which open sky gaps through the crown.
gap = noise(LC, P['seed'] + 41, 1.4)
inner = np.hypot(LC[:, 0], LC[:, 1]) / (P['W'] / 2) + 0.6 * (LC[:, 2] - CENTRE[2]) / (P['H'] / 2)
keep = np.nonzero((raw > np.percentile(raw, 12)) & (gap > np.percentile(gap, GAPS)) & (inner > np.percentile(inner, LOOK['inner'])))[0]

def leaf_shade(p, face, tone, hue):
    e = openn(sample(VG, p)); bn = sample(BG, p)
    g = nrm((p - CENTRE) * OUTW + [0, 0, 0.8])
    n = nrm(bn * 0.6 + g * 0.9 + face * 1.3 + [0, 0, 0.6])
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
    out = nrm((C - CENTRE) * OUTW)
    loc = nrm(Dg * [1, 1, 1.2] + [0, 0, 0.3])
    # Sprays on top of the crown lie flatter; those on its flanks tilt outward.
    rimness = np.clip(1 - loc[:, 2] * 1.2, 0, 1)
    face = out * 0.6 + loc * 1.0
    if cls == 'fine':
        # Sprigs inside the crown and on its flanks are whole clumps, which read better from the road.
        clump = r.random(n) < CLUMP[0] + CLUMP[1] * (1 - openn(sample(VG, C)))
        side = r.random(n) < 0.55 + 0.35 * rimness
        elev = np.where(side, r.uniform(15, 40, n), r.uniform(50, 72, n))
        mod = r.choice(CLS['fine'], n)
    else:
        clump = np.ones(n, bool); side = np.ones(n, bool); elev = np.zeros(n); mod = np.zeros(n, int)
    # Clumps stand nearly upright and face many ways, so some always face the road.
    # One in six leans back so crowns stay covered from above, and some low ones tip down toward the chase camera.
    low = C[:, 2] < P['clear'] + 2.5
    pick = r.random(n)
    ce = np.where(pick < 0.16, r.uniform(45, 65, n), np.where(low & (pick > 0.6), r.uniform(-40, -15, n), r.uniform(0, 22, n)))
    elev = np.where(clump, ce, elev) * np.pi / 180
    side = side | clump
    mod = np.where(clump, r.choice(CLS['mid' if cls == 'fine' else cls], n), mod)
    az = np.arctan2(face[:, 1], face[:, 0]) + r.normal(0, np.where(clump, 1.1, np.where(side, 0.8, 1.2)), n)
    Z = np.column_stack([np.cos(az) * np.cos(elev), np.sin(az) * np.cos(elev), np.sin(elev)])
    Y = np.where(side[:, None], np.array([0, 0, 1.0]) + r.normal(0, 0.15, (n, 3)), Dg * [1, 1, 0.3] + r.normal(0, 0.4, (n, 3)))
    X = nrm(np.cross(Y, Z) + 1e-4); Y = np.cross(Z, X)
    # Sprig size varies about twofold, partly shared across a pad.
    w = (cnt[:, 0] / cnt.mean()) ** 0.5 * r.uniform(0.8, 1.25, n) * (1 + 0.1 * noise(LC_PAD[bi], VAR + 5, 1.1))
    w = w * np.where(clump & (cls == 'fine'), 0.8, 1.0)
    s = np.sqrt(area * P['dens'] * FOOT / (OPAQ[mod] * w * w).sum()) * w
    size = SIZE[mod] * s[:, None]
    # Keep the underside clear: no card reaches below `clear`.
    drop = 0.5 * size[:, 1] * np.abs(Y[:, 2]) + 0.5 * size[:, 0] * np.abs(X[:, 2]) + 0.08 * size.mean(1)
    C[:, 2] = np.maximum(C[:, 2], P['clear'] + drop)
    flip = np.where(r.random(n) < 0.5, -1, 1)
    big = noise(C, VAR + 9, 0.5)
    # Whole limbs and pads differ in age and vigour, with finer scatter inside each.
    limb = noise(C, VAR + 31, 0.7); pad = noise(LC_PAD[bi], VAR + 17, 0.9)
    e0 = openn(sample(VG, C))
    tone = (0.78 + 0.6 * e0) * (1 + 0.2 * (loc[:, 2] - 0.3)) * (1 + big * 0.12 + pad * 0.18 + r.normal(0, 0.12, n))
    hue = limb * 0.08 + pad * 0.07 + r.normal(0, 0.03, n)
    hue = hue - hue.mean()
    nf = int(n * fold)
    folded = np.zeros(n, bool); folded[np.argsort(-(e0 + r.random(n) * 0.5 - 9 * clump))[:nf]] = True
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
        amp = [0.3, 0.36, 0.5, 0.55][lod]; g_ = 1 - amp / 2 + amp * st[..., 1].ravel()
        # Each clump is lit as a small ball of its own, so neighbouring clumps separate.
        ball = (p - rep(C[sel])) / rep(size[sel].mean(1))[:, None]
        nn, col = leaf_shade(p, rep(loc[sel] * 0.6 + out[sel] * 0.5) + ball * 2.2, rep(tone[sel]) * g_, rep(hue[sel]))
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
        g = Geo(); shoot(g, [0, 0, 0], np.eye(3), 0.4, rng, 1.8, 2)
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
    co.location = (0, -34, 6); co.rotation_euler = (Vector((0, 0, 7.2)) - co.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.resolution_x, sc.render.resolution_y = 1600, 900; sc.render.image_settings.file_format = 'JPEG'
    sc.render.filepath = f'{W}/out/source-{SP}-{VAR}.jpg'; bpy.ops.render.render(write_still=True)
    bpy.ops.wm.save_as_mainfile(filepath=f'{W}/out/source-{SP}-{VAR}.blend')
    skin.hide_render = False

for tier in [t for t in WANT if t in TIERS]:
    T = TIERS[tier]; blob = []; head = []; off = 0; stats = []
    def put(a, dt):
        global off
        b = np.ascontiguousarray(a, dt).tobytes(); blob.append(b); o = off; off += len(b); return o
    for lod, (total, wcap, cls, fold, area) in enumerate(T['lods']):
        wm, lm = Mesh(), Mesh()
        wood(wm, lod, wcap, tier)
        r = np.random.default_rng(VAR * 10 + lod + (0 if lod >= 2 else 50 * list(TIERS).index(tier)))
        count = int((total - wm.t - lm.t) / (2 + 2 * fold)) - 1
        n, med = clusters(lm, count, cls, fold, area, lod, r)
        if lod == 0:
            # Trim the finished crown to the exact size; coarser levels take the same trim.
            allp = np.concatenate([wm.get()[0], lm.get()[0]])
            ext = np.ptp(allp[:, :2], 0); kx = P['W'] / ext.mean(); kz_ = (P['H'] - P['clear']) / (allp[:, 2].max() - P['clear'])
        parts = []
        for atlas, m in (('hero-d-corridor/bark', wm), ('hero-d-corridor/leaves', lm)):
            p, nn, uv, col, wnd, f = m.get()
            p = p.copy(); w = np.clip((p[:, 2] - P['fork']) / 2, 0, 1)[:, None]
            p[:, :2] *= 1 + (kx - 1) * w
            p[:, 2] = np.where(p[:, 2] > P['clear'], P['clear'] + (p[:, 2] - P['clear']) * kz_, p[:, 2])
            c8 = np.column_stack([col[:, :3] * 127.5, col[:, 3] * 255])
            parts.append(dict(atlas=atlas, n=len(p), ni=f.size, p=put(to_game(p), '<f4'), nrm=put(to_game(nrm(nn)), '<f4'), uv=put(uv, '<f4'),
                              tint=put(np.clip(np.round(c8 / 3) * 3, 0, 255), 'u1'), wind=put(np.clip(np.round(wnd * 255 / 5) * 5, 0, 255), 'u1'), i=put(f, '<u4')))
        head.append(parts)
        stats.append(dict(tris=wm.t + lm.t, wood=wm.t, clusters=n, clusterM=round(med, 2), leafArea=area, cover=[round(c) for c in projected(lm)]))
        print(tier, lod, stats[-1], round(time.time() - T0), flush=True)
    open(f'{W}/out/{SP}-{tier}-{VAR}.bin', 'wb').write(b''.join(blob))
    json.dump(dict(species=SP, clear=P['clear'], variant=VAR, tier=tier, lods=head, stats=stats, source=dict(leaves=len(LP), branches=len(B), twigs=len(TWIGS), orders=max(b.order for b in B))),
              open(f'{W}/out/{SP}-{tier}-{VAR}.json', 'w'))
