"""Path-trace the stretch's floodlight in Cycles.
blender -b -P bake.py -- EXPORT_DIR OUT_DIR [samples]

Writes light.npy (route-space lightmap), probe.npy (ambient-cube probes) and kart.npy (kart shadow ratios).
Lightmap columns: 0-127 road, 128-175 ground left, 176-223 ground right, 224-239 wall left, 240-255 wall right."""
import json, math, os, sys, time
import bpy
import numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
D, O = args[0], args[1]
SPP = int(args[2]) if len(args) > 2 else 64
os.makedirs(O, exist_ok=True)
J = json.load(open(f'{D}/scene.json'))
RT = np.array(J['route']); S0, S1 = J['s0'], J['s1']; LEN = S1 - S0
t0 = time.time()
log = lambda *a: print(f'[bake {time.time() - t0:5.0f}s]', *a, flush=True)


def col(s, k): return np.interp(s, RT[:, 0], RT[:, k])
def P(s, d, h=0.0):
    s, d, h = np.broadcast_arrays(np.asarray(s, float), np.asarray(d, float), np.asarray(h, float))
    return np.stack([col(s, 1) + col(s, 4) * d, col(s, 2) + col(s, 5) * d + h, col(s, 3) + col(s, 6) * d], -1)
def B(p): p = np.asarray(p, float); return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)
def rise(s):
    s = np.asarray(s, float); out = np.zeros(s.shape)
    for hop in J['hops']:
        u = (s - hop['s0']) / (hop['s1'] - hop['s0'])
        # The table holds whole metres; extend the last one to the lip.
        ss = np.clip(s, hop['s0'], math.floor(hop['s1']))
        out = np.where((u > 0) & (u <= 1), col(ss, 8), out)
    return out
def lips(e): return [q for h in J['hops'] for q in (h['s0'], h['s1'] - e, h['s1'] + e)]


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
cy = sc.cycles
cy.device = 'CPU'; cy.max_bounces = 4; cy.diffuse_bounces = 3; cy.glossy_bounces = 0; cy.transmission_bounces = 0
cy.sample_clamp_indirect = 4; cy.use_light_tree = True
sc.render.bake.margin = 4
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.5, .55, .8, 1); bg.inputs[1].default_value = .03


def mat(name, c):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    if c is None:
        a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'c'; n = nt.nodes.new('ShaderNodeBsdfDiffuse'); nt.links.new(a.outputs[0], n.inputs[0])
    else:
        n = nt.nodes.new('ShaderNodeBsdfDiffuse'); n.inputs[0].default_value = (*c, 1)
    nt.links.new(n.outputs[0], o.inputs[0])
    return m


def mesh(name, V, F, m, uv=None, colr=None):
    V = B(V); me = bpy.data.meshes.new(name); k = F.shape[1]
    me.vertices.add(len(V)); me.vertices.foreach_set('co', V.astype(np.float32).ravel())
    me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.astype(np.int32).ravel())
    me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(len(F), dtype=np.int32) * k)
    me.update(calc_edges=True)
    if uv is not None: me.uv_layers.new(name='uv').data.foreach_set('uv', uv[F.ravel()].astype(np.float32).ravel())
    if colr is not None:
        ca = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.c_[colr, np.ones(len(colr))].astype(np.float32).ravel())
    me.materials.append(m)
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    return ob


def grid(G, want, uv=None):
    """G[i, j] -> quads facing `want` (engine-space vector or array)."""
    n, m = G.shape[:2]; i = (np.arange(n - 1)[:, None] * m + np.arange(m - 1)[None]).ravel()
    F = np.stack([i, i + 1, i + m + 1, i + m], 1); V = G.reshape(-1, 3)
    nrm = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 3]] - V[F[:, 0]])
    W = np.broadcast_to(want, G.shape).reshape(-1, 3)[F[:, 0]]
    flip = (nrm * W).sum(1) < 0; F[flip] = F[flip][:, ::-1]
    return V, F, (uv.reshape(-1, 2) if uv is not None else None)


UP = np.array([0., 1, 0])
# ---- scene
ss = np.arange(S0 - 20, S1 + 19.01, 1.0)
ss = np.unique(np.r_[ss, lips(.01)])
fr = np.linspace(-1, 1, 13)
def road_grid(ss, fr):
    S, Fq = np.meshgrid(ss, fr, indexing='ij'); return P(S, Fq * col(S, 7), .05 + rise(S))
tar = mat('tar', (.11, .105, .1))
V, F, _ = grid(road_grid(ss, fr), UP); road = mesh('road', V, F, tar)
gnd = mat('gnd', (.16, .155, .15))
for side, k in ((1, 10), (-1, 11)):
    S, E = np.meshgrid(ss, np.array([0., 3, 6, 12, 40]), indexing='ij')
    G = P(S, side * (col(S, 7) + E)); G[..., 1] = col(S, k) - .03
    V, F, _ = grid(G, UP); mesh('g', V, F, gnd)
    # Skirt closing the gap under the barrier.
    S2 = np.stack([ss, ss], 1); G2 = P(S2, side * (col(S2, 7) + .3)); G2[:, 0, 1] -= 1.5; G2[:, 1, 1] += .5
    V, F, _ = grid(G2, UP); mesh('sk', V, F, gnd)

T = np.fromfile(f'{D}/solid.bin', np.float32).reshape(-1, 3, 7)
ids = T[:, 0, 6]
area = np.linalg.norm(np.cross(T[:, 1, :3] - T[:, 0, :3], T[:, 2, :3] - T[:, 0, :3]), axis=1) / 2
# Thin wires and lamp housings are left out so they add no noise.
keep = (ids != 24) & (area > .02) & (ids != 34)
T = T[keep]; C = T[..., 3:6].copy(); C[T[:, 0, 6] == 31] *= .6; C[T[:, 0, 6] == 22] *= .6
mesh('solid', T[..., :3].reshape(-1, 3), np.arange(len(T) * 3).reshape(-1, 3), mat('vc', None), colr=np.clip(C.reshape(-1, 3), 0, .8))

x0, z0, CW, CH = J['city']; hf = np.fromfile(f'{D}/city.bin', np.float32).reshape(CH, CW)
def boxes(cs, hs):
    c = np.array([[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], float)
    f = np.array([[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]])
    return (cs[:, None] + c[None] * hs[:, None]).reshape(-1, 3), (f[None] + 8 * np.arange(len(cs))[:, None, None]).reshape(-1, 4)
jj, ii = np.where(hf > 0)
V, F = boxes(np.c_[x0 + ii * 2 + 1, np.full(len(ii), 2.), z0 + jj * 2 + 1], np.c_[np.ones(len(ii)), hf[jj, ii] + 3, np.ones(len(ii))])
mesh('city', V, F, mat('city', (.25, .24, .23)))
fans = np.array(J['fans']).reshape(-1, 3)
V, F = boxes(fans, np.tile([.2, 1.65, .2], (len(fans), 1)))
crowd = mesh('crowd', V, F, mat('crowd', (.2, .2, .2)))
for r in J.get('rails', []):
    r = np.array(r); seg = []
    for a, b in zip(r[:-1], r[1:]): seg += [a + (b - a) * k for k in np.arange(0, 1, .1)]
    V, F = boxes(np.array(seg) - [0, .12, 0], np.tile([.13, .25, .13], (len(seg), 1))); mesh('rail', V, F, mat('rail', (.3, .3, .3)))
log('scene', len(T))

# ---- lamps, repeated 20 m beyond each end so the ends stay lit
lamps = list(J['lamps'])
def loc(p):
    i = np.argmin(np.hypot(RT[:, 1] - p[0], RT[:, 3] - p[2])); r = RT[i]
    return r[0], (p[0] - r[1]) * r[4] + (p[2] - r[3]) * r[6], p[1] - r[2]
for l in J['lamps']:
    s, d, h = loc(l['p'])
    for sh, ok in ((-16, s < S0 + 16), (16, s > S1 - 16)):
        if ok: lamps.append(dict(p=P(s + sh, d, h).tolist(), dir=l['dir'], w=l['w']))
POWER = 9000.
def spot(p, d, e, ang=1.9, blend=.8, r=.6):
    L = bpy.data.lights.new('l', 'SPOT'); L.energy = e; L.spot_size = ang; L.spot_blend = blend; L.shadow_soft_size = r; L.color = (1, .98, .95)
    o = bpy.data.objects.new('l', L); sc.collection.objects.link(o); o.location = B(p).tolist()
    o.rotation_euler = Vector(B(d).tolist()).to_track_quat('-Z', 'Y').to_euler()
for l in lamps: spot(l['p'], l['dir'], POWER * l['w'])
# A little spill from every third head reaches the ground and trees behind the walls.
for l in lamps[::3]: spot(l['p'], l['dir'], POWER * .5, 3.1, 1., 1.)
for l in J['lights']: spot(l['p'], l['dir'], POWER * l['k'] / 150, 2.0, .8, .2)


def bake(V, F, uv, w, h, spp, passes=('DIRECT', 'INDIRECT')):
    m = mat('bk', (1, 1, 1)); nt = m.node_tree
    im = bpy.data.images.new('bk', w, h, alpha=False, float_buffer=True)
    n = nt.nodes.new('ShaderNodeTexImage'); n.image = im; nt.nodes.active = n
    ob = mesh('bk', V, F, m, uv)
    ob.visible_diffuse = False; ob.visible_shadow = False; ob.visible_glossy = False
    for o in bpy.context.view_layer.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    cy.samples = spp
    bpy.ops.object.bake(type='DIFFUSE', pass_filter=set(passes))
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
    bpy.data.objects.remove(ob); bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[..., :3].copy()


def join(parts):
    Vs, Fs, Us, n = [], [], [], 0
    for V, F, U in parts: Vs.append(V); Fs.append(F + n); Us.append(U); n += len(V)
    return np.concatenate(Vs), np.concatenate(Fs), np.concatenate(Us)


# ---- lightmap
LW, LH = 256, int(round(LEN * 4))
ls = np.unique(np.r_[np.arange(S0, S1 + .01, 1.0), S1, lips(.02)])
def strip(c0, c1, n):
    S, U = np.meshgrid(ls, np.linspace(0, 1, n), indexing='ij')
    return S, U, np.stack([(c0 + U * (c1 - c0)) / LW, (S - S0) / LEN], -1)
parts = []
S, U, uv = strip(0, 128, 19); parts.append(grid(P(S, (U * 2 - 1) * (col(S, 7) - .03), .07 + rise(S)), UP, uv))
for side, k, c0 in ((1, 10, 128), (-1, 11, 176)):
    S, U, uv = strip(c0, c0 + 48, 13); G = P(S, side * (col(S, 7) + .7 + U * 11.3)); G[..., 1] = col(S, k) + .03
    parts.append(grid(G, UP, uv))
for side, c0 in ((1, 224), (-1, 240)):
    S, U, uv = strip(c0, c0 + 16, 7); h = .02 + U * 1.0
    off = np.interp(h, [0, .12, .3, 1], [0, 0, .1, .13]) - .06
    for c in J['corners']:
        if -c['dir'] == side: off = np.where((S > c['s0'] - 8) & (S < c['s1'] + 2), off - .65, off)
    parts.append(grid(P(S, side * (col(S, 7) + off), h), -np.stack([col(S, 4), 0 * S, col(S, 6)], -1) * side, uv))
L = bake(*join(parts), LW, LH, SPP)
np.save(f'{O}/light.npy', L); log('light', L[:, :128].mean())

# ---- probes
REACH = J.get('reach', 30)
NS, ND, HS = max(8, int(round(LEN / 4))), 16, np.array([.4, 1.6, 3.5, 6.5, 11, 18])
ps = S0 + (np.arange(NS) + .5) * LEN / NS; pd = -REACH + (np.arange(ND) + .5) * 2 * REACH / ND
S, Dd, Hh = np.meshgrid(ps, pd, HS, indexing='ij')
C = P(S, Dd, Hh).reshape(-1, 3)
left = np.stack([col(S, 4), 0 * S, col(S, 6)], -1).reshape(-1, 3); left /= np.linalg.norm(left, axis=1, keepdims=True)
fwd = np.stack([-left[:, 2], 0 * left[:, 0], left[:, 0]], 1)
# forward = up x left ? check against the route
if (fwd[0] @ (P(S0 + 5, 0) - P(S0, 0))) < 0: fwd = -fwd
up = np.tile(UP, (len(C), 1))
dirs = [left, -left, up, -up, fwd, -fwd]
PW, PH = ND * 6, NS * len(HS)
idx = np.arange(len(C)); i_s, i_d, i_h = idx // (ND * len(HS)), (idx // len(HS)) % ND, idx % len(HS)
Vs, Fs, Us = [], [], []
for f, n in enumerate(dirs):
    a = np.cross(n, np.where(np.abs(n[:, 1:2]) > .9, [[1, 0, 0]], [[0, 1, 0]])); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(n, a)
    q = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1]], float)
    Vs.append(C[:, None] + (a[:, None] * q[None, :, :1] + b[:, None] * q[None, :, 1:]) * .05)
    px = (f * ND + i_d)[:, None, None] + (q[None, :, :1] + 1) / 2; py = (i_h * NS + i_s)[:, None, None] + (q[None, :, 1:] + 1) / 2
    Us.append(np.concatenate([px / PW, py / PH], -1)); Fs.append(np.arange(len(C) * 4).reshape(-1, 4) + f * len(C) * 4)
crowd.hide_render = True
sc.render.bake.margin = 0
pr = bake(np.concatenate(Vs).reshape(-1, 3), np.concatenate(Fs), np.concatenate(Us).reshape(-1, 2), PW, PH, SPP * 2)
np.save(f'{O}/probe.npy', pr.reshape(len(HS), NS, 6, ND, 3)); log('probes')

# ---- kart shadow at three places across the road
K = np.fromfile(f'{D}/kart.bin', np.float32).reshape(-1, 3)
# The exported kart is thinned, so cast from a 5 cm voxel hull of it.
vx = np.unique(np.floor(K / .05).astype(int), axis=0)
KV, KF = boxes(vx * .05 + [.025, 0, .025], np.tile([.025, .05, .025], (len(vx), 1)))
KF = np.r_[KF, KF[:, [0, 3, 2, 1]][4::5] - 4]
km = mat('kart', (.1, .1, .1)); out = []
for d in (-5., 0., 5.):
    s = J.get('site', {}).get('kartAt', S0 + LEN * .35); c = P(s, d, .05); lf = P(s, d + 1) - P(s, d); lf[1] = 0; lf /= np.linalg.norm(lf)
    fw = P(s + 1, d) - P(s, d); fw[1] = 0; fw /= np.linalg.norm(fw)
    X, Z = np.meshgrid(np.linspace(-3, 3, 2), np.linspace(-3, 3, 2), indexing='ij')
    G = c + (-lf) * X[..., None] + fw * Z[..., None] + [0, .03, 0]
    V, F, uv = grid(G, UP, np.stack([(X + 3) / 6, (Z + 3) / 6], -1))
    base = bake(V, F, uv, 128, 128, 256)
    ob = mesh('kart', c + (-lf) * KV[:, :1] + UP * KV[:, 1:2] + fw * KV[:, 2:], KF, km)
    sh = bake(V, F, uv, 128, 128, 256)
    bpy.data.objects.remove(ob)
    out.append(sh.mean(-1) / np.maximum(base.mean(-1), 1e-4))
np.save(f'{O}/kart.npy', np.array(out)); log('kart')
