"""Blender side: objects, modifiers, Cycles baking and preview renders."""
import math
import bpy
import numpy as np
from mathutils import Vector


def to_b(v):
    v = np.asarray(v)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def from_b(v):
    v = np.asarray(v)
    return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    return sc


def make(name, v, f, uv=None, n=None, attrs=None):
    me = bpy.data.meshes.new(name)
    v = to_b(v).astype(np.float32)
    f = np.asarray(f, np.int32)
    me.vertices.add(len(v))
    me.vertices.foreach_set('co', v.ravel())
    me.loops.add(f.size)
    me.loops.foreach_set('vertex_index', f.ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set('loop_start', np.arange(0, f.size, 3, dtype=np.int32))
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    if uv is not None:
        lay = me.uv_layers.new(name='uv')
        lay.data.foreach_set('uv', np.asarray(uv, np.float32)[f.ravel()].ravel())
    if n is not None:
        me.normals_split_custom_set_from_vertices(to_b(n).tolist())
    for k, a in (attrs or {}).items():
        at = me.color_attributes.new(k, 'FLOAT_COLOR', 'POINT')
        a = np.asarray(a, np.float32)
        if a.shape[1] == 3:
            a = np.hstack([a, np.ones((len(a), 1), np.float32)])
        at.data.foreach_set('color', a.ravel())
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def select(*obs):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[-1]


def read(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', v)
    f = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', f)
    ev.to_mesh_clear()
    return from_b(v.reshape(-1, 3)).astype(np.float64), f.reshape(-1, 3).astype(np.int64)


def remove(ob):
    me = ob.data
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)


def decimate(v, f, target, smooth=0):
    """Relax and collapse a dense isosurface with Blender modifiers."""
    ob = make('tmp', v, f)
    if smooth:
        m = ob.modifiers.new('s', 'SMOOTH')
        m.factor, m.iterations = 0.5, smooth
    if target < len(f):
        m = ob.modifiers.new('d', 'DECIMATE')
        m.ratio = target / len(f)
        m.use_collapse_triangulate = True
    out = read(ob)
    remove(ob)
    return out


def material(name, color=(0.5, 0.5, 0.5), rough=0.6):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    return m


def _bake_target(ob, size, name):
    img = bpy.data.images.new(name, size, size, alpha=False, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    m = material(name)
    nt = m.node_tree
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    nt.nodes.active = t
    ob.data.materials.clear()
    ob.data.materials.append(m)
    return img, nt


def _pixels(img):
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[::-1, :, :3].copy()  # top row first


def bake_ao(ob, size, dist=0.25, samples=48):
    sc = bpy.context.scene
    if sc.world is None:
        sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = dist
    img, _ = _bake_target(ob, size, 'ao')
    sc.cycles.samples = samples
    select(ob)
    bpy.ops.object.bake(type='AO', margin=8, use_clear=True)
    return _pixels(img)[..., 0]


def preview(path, views, res=640, samples=16):
    sc = bpy.context.scene
    w = bpy.data.worlds.new('pw')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.62, 0.75, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    sc.world = w
    L = bpy.data.lights.new('sun', 'SUN')
    L.energy, L.angle = 3.0, 0.1
    lo = bpy.data.objects.new('sun', L)
    lo.rotation_euler = (math.radians(50), 0, math.radians(140))
    sc.collection.objects.link(lo)
    cam = bpy.data.cameras.new('c')
    co = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.image_settings.file_format = 'JPEG'
    for i, (az, el, dist, tgt) in enumerate(views):
        a, e = math.radians(az), math.radians(el)
        t = np.array(tgt, float)
        eye = t + dist * np.array([math.sin(a) * math.cos(e), math.sin(e), -math.cos(a) * math.cos(e)])
        co.location = Vector(to_b(eye))
        co.rotation_euler = (Vector(to_b(t)) - co.location).to_track_quat('-Z', 'Y').to_euler()
        cam.lens = 60
        sc.render.filepath = f'{path}{i}.jpg'
        bpy.ops.render.render(write_still=True)
