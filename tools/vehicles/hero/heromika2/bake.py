"""Blender stage: render guide views for the image generator, or bake normals and occlusion.

    blender -b --factory-startup --python bake.py -- guide [view ...]
    blender -b --factory-startup --python bake.py -- bake
"""
import os, pickle, sys
sys.dont_write_bytecode = True
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shape import *
from mathutils import Matrix
import bl, pipeline as pl
from geo import subset

asset, _ = pickle.load(open(os.path.join(WORK, 'model.pkl'), 'rb'))
args = sys.argv[sys.argv.index('--') + 1:]
sc = bl.reset()

if args[0] == 'bake':
    pickle.dump(pl.bake_all(asset), open(os.path.join(WORK, 'bake.pkl'), 'wb'), protocol=4)
    sys.exit(0)

sc.cycles.samples = 16
sc.render.resolution_x = sc.render.resolution_y = PX
sc.view_settings.view_transform = 'Standard'
w = sc.world; w.use_nodes = True
bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.5, 0.5, 0.5, 1); bg.inputs[1].default_value = 1.6
mat = bpy.data.materials.new('g'); mat.use_nodes = True
nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']; bsdf.inputs['Roughness'].default_value = 0.7
vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'c'
nt.links.new(vc.outputs[0], bsdf.inputs['Base Color'])
one = np.ones(3)
sets = {'head': [], 'body': []}
for kind, p in [(k, p) for k in sets for p in asset.parts]:
    if p.mat not in KEEP + ('cuff',) or p.high is False:
        continue
    m = p.high if p.high is not None else p.mesh
    if kind == 'head':
        m = subset(m, shown('front', m.v[m.f].mean(1)))
        if not len(m.f):
            continue
    if p.mat == 'skin':
        col = mix(pl.hexc('#5a4533')[None] * one, pl.hexc('#bba98f')[None] * one, pale_at(np.c_[m.v[:, 0], np.maximum(m.v[:, 1], 0.86) if kind == 'head' else m.v[:, 1], m.v[:, 2]])[:, None])
        col *= (0.45 + 0.55 * smooth(0.08, 0.35, line_dist(local(m.v), asset.meta['mouth'])))[:, None]
        suit = mix(pl.hexc('#176c6b')[None] * one, pl.hexc('#a89a80')[None] * one, smooth(-0.001, 0.001, panel_d(m.v))[:, None])
        if kind == 'body':
            col = mix(col, suit, suit_mask(m.v)[:, None])
    else:
        col = np.tile(pl.hexc({'eye': '#120a06', 'lid': '#4a372a', 'nose': '#3a2c2a', 'cuff': '#17403f'}[p.mat]), (len(m.v), 1))
    o = bl.obj(p.mat, m)
    at = o.data.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.c_[col, np.ones(len(col))].astype(np.float32).ravel())
    o.data.materials.append(mat); sets[kind].append(o)

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun); sun.data.energy = 1.2
for name, az, el in VIEWS:
    if args[1:] and name not in args[1:]:
        continue
    for kind, os_ in sets.items():
        for o in os_:
            o.hide_render = (kind == 'body') != (name in FRAMES)
    c, half = frame_of(name)
    cam.data.ortho_scale = half * 2
    r, u, b = (bl.to_b(v[None])[0] for v in camera(az, el))
    pos = bl.to_b(c[None])[0] + b * 2
    M = Matrix([[r[i], u[i], b[i], pos[i]] for i in range(3)] + [[0, 0, 0, 1]])
    cam.matrix_world = M; sun.matrix_world = M @ Matrix.Rotation(-0.5, 4, 'X')
    sc.render.filepath = os.path.join(WORK, f'guide-{name}.png')
    bpy.ops.render.render(write_still=True)
