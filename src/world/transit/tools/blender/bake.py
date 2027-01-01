"""Builds a transit hall in Blender and bakes its lighting with Cycles.

blender -b --factory-startup -P bake.py -- <workDir> [--size 2048] [--samples 128] [--preview] [--nobake]
"""
import argparse
import importlib
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import atlas  # noqa: E402
from denoise import denoise  # noqa: E402
from geom import GLOW, MATS, Mesh, lin  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('work')
ap.add_argument('--size', type=int, default=2048)
ap.add_argument('--samples', type=int, default=128)
ap.add_argument('--preview', action='store_true')
ap.add_argument('--nobake', action='store_true')
ap.add_argument('--save', action='store_true')
ap.add_argument('--gain', default='{}')
A = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
W = A.work
L = json.load(open(os.path.join(W, 'layout.json')))
hall = importlib.import_module(L.get('model', 'hall'))
GAIN = json.loads(A.gain)

t0 = time.time()
log = lambda *a: print(f'[{time.time() - t0:7.1f}]', *a, flush=True)

M, G = Mesh(), Mesh()
hall.build(M, G, L)
log('model', len(M.tris), 'tris', len(M.lights), 'lights')

names = list(MATS)
mats = [MATS[n] for n in names]
P = np.array(M.pos)
N = np.array(M.nrm)
T = np.array(M.tris, np.int32)
MID = np.array(M.mid, np.int32)
BAKE = np.array(M.bake)

# ---------------------------------------------------------------- volume probes
VX, VY, VZ = np.arange(*hall.VOLUME[0]), np.array(hall.VOLUME[1]), np.arange(*hall.VOLUME[2])
Y0 = hall.level(L)
DIRS = np.array([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], float)
NV = len(VX) * len(VY) * len(VZ)
CELL = 2
per_row = A.size // CELL
rows = math.ceil(NV * 6 / per_row) * CELL

k = atlas.pack(M.charts, A.size, 3, rows + 4)
log('atlas', round(k, 1), 'texels/m', len(M.charts), 'charts')
UV = np.full((len(P), 2), -1.0)
for i, c in enumerate(M.vchart):
    if c is not None and c.rect:
        UV[i] = np.array(atlas.uv_of(c, P[i])) / A.size

# ---------------------------------------------------------------- scene
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
cy = sc.cycles
cy.device = 'CPU'
cy.samples = A.samples
cy.max_bounces = 6
cy.diffuse_bounces = 5
cy.glossy_bounces = 2
cy.transparent_max_bounces = 4
cy.sample_clamp_indirect = 2.0
cy.use_adaptive_sampling = False
world = bpy.data.worlds.new('w')
sc.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[1].default_value = 0.0

toB = lambda p: np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)


def obj(name, pos, tris, nrm=None, uv=None, mi=None, materials=()):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(pos))
    me.vertices.foreach_set('co', toB(pos).astype(np.float32).ravel())
    me.loops.add(tris.size)
    me.loops.foreach_set('vertex_index', tris.astype(np.int32).ravel())
    me.polygons.add(len(tris))
    me.polygons.foreach_set('loop_start', np.arange(0, tris.size, 3, dtype=np.int32))
    if mi is not None:
        me.polygons.foreach_set('material_index', mi.astype(np.int32))
    me.update()
    if uv is not None:
        me.uv_layers.new(name='lm').data.foreach_set('uv', uv[tris.ravel()].astype(np.float32).ravel())
    if nrm is not None:
        me.polygons.foreach_set('use_smooth', np.ones(len(tris), bool))
        me.normals_split_custom_set_from_vertices(toB(nrm).tolist())
    for m in materials:
        me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    sc.collection.objects.link(o)
    return o


img = bpy.data.images.new('lightmap', A.size, A.size, alpha=False, float_buffer=True)


def bmat(name, col, emit=0.0, rough=0.6, metal=0.0, target=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if not A.preview:
        b.inputs['Specular IOR Level'].default_value = 0.0
    if emit:
        b.inputs['Emission Color'].default_value = (*col, 1)
        b.inputs['Emission Strength'].default_value = emit
    if target:
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = img
        nt.nodes.active = n
    return m


def scene_mats(target):
    out = []
    for n, m in zip(names, mats):
        c = np.array(lin(m['c']))
        if A.preview:
            out.append(bmat(n, c, m['e'] * (1.5 if m['p'] == GLOW else 0), m['r'], m['m']))
            continue
        if m['bake'] is not None:
            c = c / max(c.mean(), 1e-3) * m['bake']
        # fittings are lit by their lamps; the visible emitters stay dark in the bake
        out.append(bmat(n, (0.02,) * 3 if m['p'] == GLOW else c, 0.0, target=target))
    return out


def subset(name, sel, materials):
    t = T[sel]
    used, inv = np.unique(t, return_inverse=True)
    return obj(name, P[used], inv.reshape(-1, 3), N[used], UV[used], MID[t[:, 0]], materials)


if A.preview:
    subset('hall', np.ones(len(T), bool), scene_mats(False))
else:
    target = subset('target', BAKE, scene_mats(True))
    subset('occluders', ~BAKE, scene_mats(False))

# context from the procedural station
C = np.fromfile(os.path.join(W, 'context.bin'), np.float32).reshape(-1, 13)
# drop context lying in the plane of the end walls, which would shadow them
cz = C[:, [2, 5, 8]]
C = C[~((np.abs(np.abs(cz) - L['D']) < 0.01).all(1) & (C[:, [1, 4, 7]].max(1) < Y0 + L['LOW'] + 0.2) & (C[:, [1, 4, 7]].min(1) > Y0 - 2))]
cm = bmat('context', (0.3, 0.3, 0.3))
nt = cm.node_tree
at = nt.nodes.new('ShaderNodeVertexColor')
at.layer_name = 'c'
bs = nt.nodes['Principled BSDF']
nt.links.new(at.outputs[0], bs.inputs['Base Color'])
co = obj('context', C[:, :9].reshape(-1, 3), np.arange(len(C) * 3).reshape(-1, 3), materials=[cm])
for nm, val in (('c', C[:, 9:12]),):
    ca = co.data.color_attributes.new(nm, 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', np.repeat(np.hstack([val, np.ones((len(C), 1))]), 3, 0).astype(np.float32).ravel())

# close the shell so light cannot leak
shell = bmat('shell', (0.45, 0.45, 0.45))
S = Mesh()
S.auto = 1e9
for (x0, y0, z0, x1, y1, z1) in (hall.SHELL,):
    S.hrect('gap', x0, z0, x1, z1, y0)
    S.hrect('gap', x0, z0, x1, z1, y1, False)
    S.xrect('gap', x0, z0, z1, y0, y1, 1)
    S.xrect('gap', x1, z0, z1, y0, y1, -1)
    S.zrect('gap', z0, x0, x1, y0, y1, 1)
    S.zrect('gap', z1, x0, x1, y0, y1, -1)
obj('shell', np.array(S.pos), np.array(S.tris), materials=[shell])

# lamps
for i, l in enumerate(M.lights):
    e = l['power'] * 0.2 * hall.GAIN.get(l['group'], 1.0) * GAIN.get(l['group'], 1.0)
    if l['spread']:  # downlights as spots: far less noise than narrow-spread area lamps
        d = bpy.data.lights.new(f'l{i}', 'SPOT')
        d.energy = e * 4
        d.spot_size = math.radians(l['spread'])
        d.spot_blend = 0.6
        d.shadow_soft_size = l['size'] / 2
    else:
        d = bpy.data.lights.new(f'l{i}', 'AREA')
        d.energy = e
        d.shape = 'RECTANGLE' if l['size2'] != l['size'] else 'DISK'
        d.size, d.size_y = l['size'], l['size2']
    d.color = l['color']
    o = bpy.data.objects.new(f'l{i}', d)
    sc.collection.objects.link(o)
    zax = -Vector(toB(np.array(l['d']))).normalized()
    xax = Vector(toB(np.array(l['along']))) if l['along'] else zax.orthogonal()
    xax = (xax - zax * xax.dot(zax)).normalized()
    yax = zax.cross(xax)
    mx = Matrix((xax, yax, zax)).transposed().to_4x4()
    mx.translation = Vector(toB(np.array(l['p'])))
    o.matrix_world = mx

# ---------------------------------------------------------------- preview
if A.preview:
    gm = bpy.data.materials.new('g')
    gm.use_nodes = True
    gb = gm.node_tree.nodes['Principled BSDF']
    gb.inputs['Transmission Weight'].default_value = 1.0
    gb.inputs['Roughness'].default_value = 0.0
    obj('glass', np.array(G.pos), np.array(G.tris), materials=[gm])
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 800, 450
    cy.use_denoising = True
    cy.use_adaptive_sampling = True
    sc.view_settings.exposure = GAIN.get('exposure', 0)
    views = json.load(open(os.path.join(W, 'views.json')))
    for name, v in views.items():
        p, t = Vector(toB(np.array(v[:3]))), Vector(toB(np.array(v[3:6])))
        cam.location = p
        cam.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler()
        cam.data.sensor_fit = 'VERTICAL'
        cam.data.angle_y = math.radians(v[6])
        sc.render.filepath = os.path.abspath(os.path.join(W, f'prev-{name}.png'))
        bpy.ops.render.render(write_still=True)
        log('preview', name)
    sys.exit(0)

# ---------------------------------------------------------------- bake
bvh = BVHTree.FromPolygons(P.tolist(), T.tolist())


def bake(o, kind='DIFFUSE'):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    if kind == 'AO':
        bpy.ops.object.bake(type='AO', margin=0, use_clear=True)
    else:
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=0, use_clear=False)
    a = np.empty(A.size * A.size * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(A.size, A.size, 4)[..., :3].copy()


raw_path = os.path.join(W, 'raw.npy')
ao_path = os.path.join(W, 'ao.npy')
if A.nobake:
    raw = np.load(raw_path)
    ao = np.load(ao_path)
else:
    # short-range occlusion for contact shading under furniture and in corners
    world.light_settings.distance = 1.2
    cy.samples = 32
    ao = bake(target, 'AO')[..., :1].repeat(3, -1)
    np.save(ao_path, ao)
    img.pixels.foreach_set(np.zeros(A.size * A.size * 4, np.float32))
    cy.samples = A.samples
    log('baked occlusion')
    raw = bake(target)
    log('baked lightmap')
    # volume: one small card per probe and direction
    g = np.stack(np.meshgrid(VX, VY, VZ, indexing='ij'), -1).reshape(-1, 3)
    vp, vt, vu = [], [], []
    base = A.size - rows
    for i, c in enumerate(g):
        for j, d in enumerate(DIRS):
            u = np.roll(d, 1) * 0.03
            v = np.cross(d, u)
            q = i * 6 + j
            x, y = (q % per_row) * CELL, base + (q // per_row) * CELL
            n = len(vp)
            vp += [c - u - v, c + u - v, c + u + v, c - u + v]
            vu += [(x, y), (x + CELL, y), (x + CELL, y + CELL), (x, y + CELL)]
            vt += [(n, n + 1, n + 2), (n, n + 2, n + 3)]
    vo = obj('volume', np.array(vp), np.array(vt), uv=np.array(vu) / A.size, materials=[bmat('vol', (0.8, 0.8, 0.8), target=True)])
    vo.visible_shadow = False
    vo.visible_diffuse = False
    vo.visible_glossy = False
    cy.samples = max(32, A.samples // 2)
    raw = bake(vo)
    bpy.data.objects.remove(vo)
    np.save(raw_path, raw)
    log('baked volume')

if A.save:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(W, 'hall.blend')))

# ---------------------------------------------------------------- post
lm, valid = atlas.prepare(raw, M.charts)
lm = atlas.fill(lm, valid) if valid.any() else lm
dn = denoise(lm)
lm = atlas.finish(atlas.soften(dn, M.charts, 4 if A.size >= 2048 else 3) if dn is not None else lm, M.charts, smooth=dn is None)
log('denoised' if dn is not None else 'smoothed')
ao = atlas.finish(atlas.prepare(ao, M.charts)[0], M.charts, smooth=True)[..., 0]
np.save(os.path.join(W, 'occlusion.npy'), ao.astype(np.float32))
base = A.size - rows
cells = raw[base:].reshape(rows // CELL, CELL, per_row, CELL, 3).mean((1, 3)).reshape(-1, 3)[:NV * 6]
vol = cells.reshape(len(VX), len(VY), len(VZ), 6, 3)
ok = vol.mean((3, 4)) > 1e-4
# fill probes buried in slabs from their neighbours
for _ in range(6):
    if ok.all():
        break
    acc, cnt = np.zeros_like(vol), np.zeros(ok.shape)
    for ax in range(3):
        for s in (1, -1):
            o2 = np.roll(ok, s, ax)
            acc += np.roll(vol, s, ax) * o2[..., None, None]
            cnt += o2
    new = ~ok & (cnt > 0)
    vol[new] = acc[new] / cnt[new][:, None, None]
    ok |= new


def sample(p, n):
    idx, fr = [], []
    for ax, grid in enumerate((VX, VY, VZ)):
        i = np.clip(np.searchsorted(grid, p[:, ax]) - 1, 0, len(grid) - 2)
        idx.append(i)
        fr.append(np.clip((p[:, ax] - grid[i]) / (grid[i + 1] - grid[i]), 0, 1))
    out = np.zeros((len(p), 6, 3))
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (fr[0] if a else 1 - fr[0]) * (fr[1] if b else 1 - fr[1]) * (fr[2] if c else 1 - fr[2])
                out += vol[idx[0] + a, idx[1] + b, idx[2] + c] * w[:, None, None]
    wts = np.maximum(n @ DIRS.T, 0) ** 2
    return (out * wts[..., None]).sum(1)


det = np.where(UV[:, 0] < 0)[0]
VL = np.zeros((len(P), 3))
VL[det] = sample(P[det] + N[det] * 0.15, N[det])

# local occlusion for vertex-lit detail, cached on a 10 cm lattice
rng = np.random.default_rng(3)
hemi = rng.normal(size=(48, 3))
hemi /= np.linalg.norm(hemi, axis=1, keepdims=True)
cache = {}
AO = np.ones(len(P))
keys = np.round(np.hstack([P[det] * 8, N[det] * 1.5])).astype(int)
for i, key in zip(det, map(tuple, keys)):
    a = cache.get(key)
    if a is None:
        n = N[i]
        o = Vector(P[i] + n * 0.01)
        occ = tot = 0.0
        for d in hemi[::3]:
            c = d @ n
            if c < 0:
                d, c = -d, -c
            hit = bvh.ray_cast(o, Vector(d), 0.6)
            tot += c
            if hit[0] is not None:
                occ += c * (1 - hit[3] / 0.6)
        a = cache[key] = 1 - 0.75 * occ / tot
    AO[i] = a
log('occlusion', len(cache))

np.savez(os.path.join(W, 'mesh.npz'), P=P.astype(np.float32), N=N.astype(np.float32), T=T, MID=MID, UV=UV.astype(np.float32),
         SEED=np.array(M.seed, np.float32), VL=VL.astype(np.float32), AO=AO.astype(np.float32),
         GP=np.array(G.pos, np.float32), GN=np.array(G.nrm, np.float32), GT=np.array(G.tris, np.int32), GM=np.array(G.mid, np.int32),
         GL=sample(np.array(G.pos), np.array(G.nrm)).astype(np.float32))
np.save(os.path.join(W, 'lightmap.npy'), lm.astype(np.float32))
np.save(os.path.join(W, 'volume.npy'), vol.astype(np.float32))
json.dump(dict(mats=[dict(name=n, **MATS[n]) for n in names], lights=M.lights, density=k, size=A.size, samples=A.samples,
               volume=dict(x=VX.tolist(), y=VY.tolist(), z=VZ.tolist()), seconds=time.time() - t0), open(os.path.join(W, 'scene.json'), 'w'))
log('done')
