"""Grow the full-detail rain tree in Blender and derive game LODs for every tier.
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
for i, m in enumerate(MODS): CLS.setdefault(m['cls'], []).append(i)
RECT = np.array([m['rect'] for m in MODS]); QUAD = np.array([m['quad'] for m in MODS])
SIZE = np.array([m['sizeM'] for m in MODS]); OPAQ = np.array([m['opaque'] for m in MODS])

# tier: per LOD (total tris, wood tris, cluster class, share of folded clusters, leaf area / footprint)
TIERS = {
    'medium': dict(skin=2000, lods=[(28000, 7500, 'fine', 0.1, 3.0), (8000, 2200, 'mid', 0, 2.9), (3000, 800, 'far', 0, 2.6), (800, 160, 'vfar', 0, 2.5)]),
    'high': dict(skin=3000, lods=[(42000, 11000, 'fine', 0.15, 3.0), (11000, 2800, 'mid', 0.1, 2.9), (3500, 900, 'far', 0, 2.6), (800, 160, 'vfar', 0, 2.5)]),
}
VIS0, VIS1 = 0.64, 1.0
# Vertex tint for fine colour balance without rebaking the atlas.
GRADE = np.array([0.84, 0.9, 0.86])
TILE = 2.2

P, B, TWIGS, LP, LD, LB = grow(VAR)
rng = np.random.default_rng(100 + VAR)

# Fit to the variant's size.
lo, hi = np.percentile(LP, [0.3, 99.7], axis=0)
sx = (P['W'] - 2.2) / (hi[:2] - lo[:2]); sz = (P['H'] - 0.6 - P['fork']) / (hi[2] - P['fork'])
def fit(p):
    p = np.array(p, float); w = np.clip((p[..., 2] - P['fork']) / 8, 0, 1)
    p[..., :2] = (p[..., :2] - (hi[:2] + lo[:2]) / 2 * w[..., None]) * (1 + (sx - 1) * w[..., None])
    p[..., 2] = np.where(p[..., 2] > P['fork'], P['fork'] + (p[..., 2] - P['fork']) * sz, p[..., 2])
    return p
LP = fit(LP)
for b in B: b.pts = fit(b.pts)
TWIGS = [(fit(t), i, k) for t, i, k in TWIGS]
# Leaf centres sit a little out along each leaf.
LC = LP + LD * 0.14
CENTRE = np.array([0, 0, LC[:, 2].mean() - 2.5])
FOOT = math.pi * (P['W'] / 2) ** 2

# ------------------------------------------------------------------ sky visibility from the source leaves
VS = 0.5; O = np.array([-18, -18, -1.0]); DIM = np.array([72, 72, 48])
def vox(p): return np.clip(((p - O) / VS).astype(int), 0, DIM - 1)
D = np.zeros(DIM)
np.add.at(D, tuple(vox(LC).T), 0.05 / VS ** 3)
def blur(a):
    for ax in range(3): a = (np.roll(a, 1, ax) + 2 * a + np.roll(a, -1, ax)) / 4
    return a
D = blur(D)
k = np.arange(40) + 0.5
zz = 1 - 1.5 * k / 40; aa = k * 2.4; rr = np.sqrt(1 - zz ** 2)
DIRS = np.column_stack([rr * np.cos(aa), rr * np.sin(aa), zz]); WT = np.where(zz > 0, 1.0, 0.35)
# Precompute on a 1 m grid.
G = (np.indices(DIM // 2).reshape(3, -1).T + 0.5) * 1.0 + O
vis = np.zeros(len(G)); bent = np.zeros((len(G), 3))
act = np.nonzero((G[:, 2] > 6) & (np.hypot(G[:, 0], G[:, 1]) < 17))[0]
vis[:] = 1; bent[:] = [0, 0, 1]
va = np.zeros(len(act)); ba = np.zeros((len(act), 3))
for d, w in zip(DIRS, WT):
    tau = np.zeros(len(act))
    for s in np.arange(0.5, 14, 0.7):
        tau += D[tuple(vox(G[act] + d * s).T)] * 0.7
    t = np.exp(-tau * 0.6) * w
    va += t; ba += t[:, None] * d
vis[act] = va / WT.sum(); bent[act] = nrm(ba)
VG = vis.reshape(DIM // 2); BG = bent.reshape(*(DIM // 2), 3)
def sample(grid, p):
    f = np.clip(p - O - 0.5, 0, DIM // 2 - 1.001); i = f.astype(int); t = f - i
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
    osc = np.clip(reach * 0.8 * (h > 0.2) + extra, 0, 1)
    return np.column_stack([bend, np.broadcast_to(phase, len(p)), np.broadcast_to(flutter, len(p)), osc])

def bark_col(p, n, ao=1.0):
    e = np.clip(0.45 + sample(VG, p + n * 0.6) * 0.8, 0, 1)
    big = noise(p * [1, 1, 0.7], VAR, 0.6); fine = noise(p, 3, 2.0)
    k = (0.75 + 0.25 * np.clip(p[:, 2] / 1.8, 0, 1)) * (1 + big * 0.18 + fine * 0.08) * (0.6 + 0.4 * ao) * (0.9 + 0.15 * e) * 1.1
    mo = (np.clip((n[:, 2] - 0.3) * 1.5, 0, 1) * np.clip(0.5 + big, 0, 1) * np.clip((p[:, 2] - 3.5) / 2, 0, 1) * 0.8)[:, None]
    c = k[:, None] * (1 + mo * np.array([-0.3, 0.05, -0.45]))
    return np.column_stack([c, np.clip((0.75 + 0.25 * ao) * (0.85 + 0.15 * e), 0, 1)])

# Chains: the thickest child continues its parent.
chains, owner = [], {}
def chain(i):
    b = B[i]; pts, rad = [b.pts], [b.r.copy()]
    if b.parent >= 0 and b.order > 1: rad[0][0] *= 1.15
    ci = len(chains); off = 0; owner[i] = (ci, 0)
    while b.kids:
        kids = sorted(b.kids, key=lambda k: -B[k].load)
        nxt = B[kids[0]] if b.order > 0 and B[kids[0]].at == len(b.pts) - 1 else None
        for k in kids:
            if nxt is None or k != nxt.i: pending.append(k)
        if nxt is None: break
        off += len(b.pts) - 1; owner[nxt.i] = (ci, off)
        pts.append(nxt.pts[1:]); rad.append(nxt.r[1:]); b = nxt
    pts, rad = np.concatenate(pts), np.concatenate(rad)
    if len(rad) > 4:  # ease steps in radius
        sm = np.convolve(np.pad(rad, 2, mode='edge'), np.ones(5) / 5, 'valid'); rad = np.minimum.accumulate(sm) if B[i].order else rad
    chains.append(dict(p=pts, r=rad, b=i, phase=B[i].phase))
pending = [0]
while pending: chain(pending.pop(0))
chains_sorted = sorted(range(len(chains)), key=lambda c: -B[chains[c]['b']].load - (1e-3 if c == 0 else 0))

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
        z = pts[:, 2][:, None]; f = np.exp(-np.maximum(z, 0) / 0.7)
        r = r * (1 + f * (0.45 + 0.3 * np.sin(a * 6 + VAR)[None] * np.cos(a * 2 + 1)[None] + 0.15 * np.sin(a * 5)[None]))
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
SKIN_Z = P['fork'] + 3.2
cut = {}
sv, sf, sn = [], [], 0
def capped(p, f, sides):
    n = len(p) // (sides + 1); last = (n - 1) * (sides + 1)
    caps = [[0, k + 1, k] for k in range(1, sides - 1)] + [[last, last + k, last + k + 1] for k in range(1, sides - 1)]
    return np.concatenate([f, caps])
for ci, c in enumerate(chains):
    if c['r'][0] < 0.2 or c['p'][0, 2] > SKIN_Z - 1.0: continue
    if ci and owner[B[c['b']].parent][0] not in cut: continue
    if ci and owner[B[c['b']].parent][1] + B[c['b']].at >= cut[owner[B[c['b']].parent][0]]: continue
    e = 1
    while e < len(c['p']) - 1 and c['p'][e, 2] < SKIN_Z and c['r'][e] > 0.17: e += 1
    if e < 3: continue
    cut[ci] = e
    pts, rad = c['p'][:e + 1].copy(), c['r'][:e + 1].copy()
    if ci == 0:
        pts = np.vstack([pts[0] - [0, 0, 0.6], pts, pts[-1] + [0, 0, 0.5], pts[-1] + [0, 0, 1.0]]); rad = np.concatenate([[rad[0]], rad, rad[-1] * np.array([0.75, 0.3])])
    else: rad[-1] *= 0.7
    p, _, _, f = tube(pts, rad, 20, 0.08, ci == 0)
    sv.append(p); sf.append(capped(p, f, 20) + sn); sn += len(p)
skin = bmesh_obj('skin', np.concatenate(sv), np.concatenate(sf))
rm = skin.modifiers.new('r', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = 0.06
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
            if bvh.ray_cast(o, Vector(dd), 1.5)[0] is not None: hit += 1
        ao[i] = 1 - hit / 10
    col = bark_col(v, n, ao); wnd = wind_of(v, 0.0)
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

def wood(m, lod, cap, tier):
    if lod == 0: skin_mesh(m, TIERS[tier]['skin'])
    q = {'medium': 1, 'high': 1.2}[tier] if lod == 0 else 1
    rmin = [0.02, 0.035, 0.06, 0.16][lod]
    twig_share = 0.1 if lod == 0 else 0
    drawn = {}
    for ci in chains_sorted:
        c = chains[ci]; r0 = c['r'][0]
        if lod and r0 < rmin: continue
        b = B[c['b']]
        if ci:
            pc, off = owner[b.parent]
            if pc not in drawn or off + b.at > drawn[pc]: continue
        s0 = cut[ci] - 1 if lod == 0 and ci in cut else 0
        if s0 >= len(c['p']) - 1: drawn[ci] = len(c['p']); continue
        e = len(c['p']) - 1
        while lod and e > s0 + 1 and c['r'][e] < rmin * 0.6: e -= 1
        rr = r0 * q
        sides = [12, 10, 8, 6, 4, 3][np.searchsorted(-np.array([0.5, 0.35, 0.24, 0.14, 0.07]), -rr)]
        if lod == 1: sides = max(3, sides // 2)
        if lod >= 2: sides = 5 if ci == 0 else 3
        stride = (1 if rr > 0.3 else 2 if rr > 0.08 else 3) if lod == 0 else [0, 3, 4, 8][lod]
        ix = list(range(s0, e, stride)) + [e]
        cost = (len(ix) - 1) * sides * 2
        if lod == 0 and ci and (r0 < 0.16 / q or m.t + cost > cap * 0.55):
            # Thin branches: cheap tubes, so every limb continues into its foliage.
            sides = 4 if r0 > 0.2 else 3; ix = list(range(s0, e, max(2, int((3 if r0 > 0.15 else 4) / q)))) + [e]; cost = (len(ix) - 1) * sides * 2
        if lod in (1, 2) and ci and m.t + cost > cap * 0.5:
            # Keep the branching legible at mid distance with the cheapest tubes.
            sides = 3; ix = list(range(s0, e, 5 + lod)) + [e]; cost = (len(ix) - 1) * 6
        if m.t + cost > cap * (1 - twig_share) and (lod or r0 < 0.12): continue
        rad = c['r'][ix].copy()
        if lod == 1: rad = np.maximum(rad, 0.04)
        if lod >= 2: rad = np.maximum(rad, 0.06)
        if s0: rad[0] *= 0.9
        rad = rad * np.linspace(1, 0.75, len(rad)) if lod == 0 and ci else rad
        rad[-1] *= 0.5
        p, n, uv, f = tube(c['p'][ix], rad, sides, 0.07 if lod == 0 and sides >= 8 else 0, ci == 0 and lod < 2)
        m.add(p, n, uv + c['phase'], bark_col(p, n), wind_of(p, c['phase']), f)
        drawn[ci] = e
    if lod: return
    # Fine twigs, favouring those seen from the street.
    cand = [t for t in TWIGS if t[0][2, 2] > t[0][0, 2] - 0.2 and owner[t[1]][0] in drawn and owner[t[1]][1] + t[2] <= drawn[owner[t[1]][0]]]
    cand.sort(key=lambda t: t[0][0, 2] - 0.5 * np.hypot(*t[0][0, :2]))
    room = max(0, int((cap - m.t) // 12))
    cand = cand[:max(room, int(len(cand) * 0.5))]
    for j in np.linspace(0, len(cand) - 1, min(room, len(cand))).astype(int):
        pts, bi, _ = cand[j]
        pts = pts[0] + (pts - pts[0]) * 0.65  # ends stay inside the leaves
        p, n, uv, f = tube(pts, np.array([0.018, 0.012, 0.006]), 3)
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
    g = nrm((p - CENTRE) * [1, 1, 1.6] + [0, 0, 1.5])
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
    out = nrm((C - CENTRE) * [1, 1, 1.8])
    loc = nrm((C - LC_PAD[bi]) * [1, 1, 1.5] + [0, 0, 0.3])
    # Most sprigs lie within about 30 degrees of horizontal; a minority tilts to give depth from the street.
    rimness = np.clip((np.hypot(C[:, 0], C[:, 1]) / (P['W'] / 2) - 0.6) / 0.4, 0, 1)
    side = r.random(n) < 0.32 + 0.2 * rimness + (0.12 if lod else 0)
    elev = np.where(side, r.uniform(25, 48, n), r.uniform(56, 82, n)) * np.pi / 180
    face = out * 0.8 + loc * 0.6
    az = np.arctan2(face[:, 1], face[:, 0]) + r.normal(0, np.where(side, 1.1, 1.3), n)
    Z = np.column_stack([np.cos(az) * np.cos(elev), np.sin(az) * np.cos(elev), np.sin(elev)])
    Y = np.where(side[:, None], np.array([0, 0, 1.0]) + r.normal(0, 0.3, (n, 3)), Dg * [1, 1, 0.3] + r.normal(0, 0.6, (n, 3)))
    X = nrm(np.cross(Y, Z) + 1e-4); Y = np.cross(Z, X)
    mod = np.where(side, r.choice(CLS[cls + 'side'], n), r.choice(CLS[cls], n))
    if cls == 'fine': mod = np.where(~side & (r.random(n) < P['bloom']), r.choice(CLS['bloom'], n), mod)
    # Sprig size varies about twofold, partly shared across a pad.
    w = (cnt[:, 0] / cnt.mean()) ** 0.5 * r.uniform(0.72, 1.35, n) * (1 + 0.12 * noise(LC_PAD[bi], VAR + 5, 1.1))
    s = np.sqrt(area * P['dens'] * FOOT / (OPAQ[mod] * w * w).sum()) * w
    size = SIZE[mod] * s[:, None]
    flip = np.where(r.random(n) < 0.5, -1, 1)
    big = noise(C, VAR + 9, 0.3)
    # Whole limbs and pads differ in age and vigour, with finer scatter inside each.
    limb = noise(C, VAR + 31, 0.45); pad = noise(LC_PAD[bi], VAR + 17, 0.9)
    e0 = openn(sample(VG, C))
    tone = (1.0 + 0.3 * e0) * (1 + big * 0.1 + pad * 0.1 + r.normal(0, 0.09, n))
    hue = limb * 0.08 + pad * 0.07 + r.normal(0, 0.03, n)
    hue = hue - hue.mean()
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
    arch = r.uniform(0.14, 0.24, (k, 1)); roll = r.uniform(-0.08, 0.08, (k, 1))
    dz = arch * np.array([[-0.5, -0.5, 0.6, -0.7, -0.7, 0.6]]) + roll * np.array([[0, 0, 0, 1, -1, 0]])
    emit(sel, st, dz, [[0, 1, 2], [0, 2, 5], [5, 2, 3], [5, 3, 4]], [0.2, 0.2, 0.6, 1, 1, 0.6])
    return n, float(np.median(size.mean(1)))

def ferns(m, r):
    """Epiphytic ferns sitting on the upper side of the scaffold limbs."""
    spots = [(ci, i) for ci, c in enumerate(chains) if ci for i in range(2, len(c['p'])) if c['r'][i] > 0.16 and 4.5 < c['p'][i, 2] < 11]
    if not spots: return
    # Spread the clumps apart along the limbs.
    pick = []
    for j in r.permutation(len(spots)):
        ci, i = spots[j]
        if all(np.linalg.norm(chains[ci]['p'][i] - chains[c2]['p'][i2]) > 1.6 for c2, i2 in pick): pick.append((ci, i))
        if len(pick) >= P['ferns'] // 4: break
    for ci, i in pick:
        c = chains[ci]; t = nrm(c['p'][i] - c['p'][i - 1])
        across = nrm(np.cross(t, [0, 0, 1.0]) + 1e-3); upv = np.cross(across, t)
        for j in range(6):
            # Fronds sprout from the upper half of the limb and hang out to either side.
            sd = 1 if j % 2 else -1
            o = c['p'][i] + t * r.uniform(-0.3, 0.3) + nrm(upv + across * sd * 0.7) * c['r'][i] * 0.85
            Y = nrm(across * sd + t * r.uniform(-0.7, 0.7) + [0, 0, r.uniform(-0.2, 0.9)])
            X = nrm(np.cross(Y, [0, 0, 1]) + r.normal(0, 0.35, 3)); Z = nrm(np.cross(X, Y)); X = np.cross(Y, Z)
            mod = r.choice(CLS['fern']); sz = SIZE[mod] * r.uniform(1.4, 2.0); q = QUAD[mod]; R = RECT[mod]
            p = o + ((q[:, 0] - 0.5) * sz[0])[:, None] * X + ((q[:, 1] - q[0, 1]) * sz[1])[:, None] * Y
            p[2:] -= [0, 0, 0.3 * sz[1]]
            nn = nrm(np.tile(Z * 0.4 + [0, 0, 1], (4, 1)))
            col = np.tile([1.0, 1.05, 0.95, 0.85], (4, 1))
            m.add(p, nn, R[:2] + q * (R[2:] - R[:2]), col, wind_of(p, c['phase'], [0, 0, .6, .6]), np.array([[0, 1, 2], [0, 2, 3]]))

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
    co.location = (0, -42, 6); co.rotation_euler = (Vector((0, 0, 9.5)) - co.location).to_track_quat('-Z', 'Y').to_euler()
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
        if lod == 0: ferns(lm, r)
        count = int((total - wm.t - lm.t) / (2 + 2 * fold)) - 2
        n, med = clusters(lm, count, cls, fold, area, lod, r)
        parts = []
        for atlas, m in (('hero-d/bark', wm), ('hero-d/leaves', lm)):
            p, nn, uv, col, wnd, f = m.get()
            c8 = np.column_stack([col[:, :3] * 127.5, col[:, 3] * 255])
            parts.append(dict(atlas=atlas, n=len(p), ni=f.size, p=put(to_game(p), '<f4'), nrm=put(to_game(nrm(nn)), '<f4'), uv=put(uv, '<f4'),
                              tint=put(np.clip(np.round(c8 / 3) * 3, 0, 255), 'u1'), wind=put(np.clip(np.round(wnd * 255 / 5) * 5, 0, 255), 'u1'), i=put(f, '<u4')))
        head.append(parts)
        stats.append(dict(tris=wm.t + lm.t, wood=wm.t, clusters=n, clusterM=round(med, 2), leafArea=area, cover=[round(c) for c in projected(lm)]))
        print(tier, lod, stats[-1], round(time.time() - T0), flush=True)
    open(f'{W}/out/{tier}-{VAR}.bin', 'wb').write(b''.join(blob))
    json.dump(dict(variant=VAR, tier=tier, lods=head, stats=stats, source=dict(leaves=len(LP), branches=len(B), twigs=len(TWIGS), orders=max(b.order for b in B))),
              open(f'{W}/out/{tier}-{VAR}.json', 'w'))
