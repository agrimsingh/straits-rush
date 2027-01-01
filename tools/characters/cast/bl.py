"""Thin Blender helpers."""
import bpy, math, os
import numpy as np
from mathutils import Vector
from lib import chm, norm


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def to_obj(name, pos, tris, uv=None, nrm=None, mat=None):
    me = bpy.data.meshes.new(name)
    p = chm.to_blender(pos).astype(np.float32)
    t = np.asarray(tris, np.int32).reshape(-1, 3)
    me.vertices.add(len(p)); me.vertices.foreach_set('co', p.ravel())
    me.loops.add(t.size); me.loops.foreach_set('vertex_index', t.ravel())
    me.polygons.add(len(t)); me.polygons.foreach_set('loop_start', np.arange(0, t.size, 3, dtype=np.int32))
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.ones(len(t), bool))
    if uv is not None:
        l = me.uv_layers.new(name='uv')
        u = np.asarray(uv, np.float32)[t.ravel()].copy(); u[:, 1] = 1 - u[:, 1]
        l.data.foreach_set('uv', u.ravel())
    if nrm is not None:
        me.normals_split_custom_set_from_vertices(chm.to_blender(nrm).astype(np.float32).tolist())
    if mat is not None:
        me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def get_pos(ob, evaluated=True):
    o = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()) if evaluated else ob
    me = o.to_mesh() if evaluated else o.data
    a = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', a)
    if evaluated:
        o.to_mesh_clear()
    return chm.from_blender(a.reshape(-1, 3))


def save_img(path, a, quality=90):
    """a: (H, W, C) float 0..1, row 0 at top. Values written as-is."""
    a = np.asarray(a, np.float32)
    if a.ndim == 2:
        a = a[..., None].repeat(3, -1)
    if a.shape[-1] == 3:
        a = np.concatenate([a, np.ones(a.shape[:2] + (1,), np.float32)], -1)
    H, W, _ = a.shape
    im = bpy.data.images.new('tmp', W, H, alpha=True)
    im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(np.clip(a[::-1], 0, 1).ravel())
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.filepath_raw = path
    ext = path.rsplit('.', 1)[1]
    im.file_format = {'png': 'PNG', 'jpg': 'JPEG', 'webp': 'WEBP'}[ext]
    im.save(filepath=path, quality=quality)
    bpy.data.images.remove(im)


def load_img(path):
    im = bpy.data.images.load(path, check_existing=False)
    im.colorspace_settings.name = 'Non-Color'
    im.alpha_mode = 'CHANNEL_PACKED'
    W, H = im.size
    a = np.empty(W * H * 4, np.float32); im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(H, W, 4)[::-1].copy()


def clay(col=(0.6, 0.5, 0.45), rough=0.6):
    m = bpy.data.materials.new('clay'); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    return m


def studio(samples=24):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples; sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4; sc.cycles.transparent_max_bounces = 16
    # Cycles on the CPU: the Metal backend hung on the build machines
    sc.cycles.device = 'CPU'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.75, 0.8, 0.9, 1); bg.inputs[1].default_value = 0.7
    L = bpy.data.lights.new('sun', 'SUN'); L.energy = 2.6; L.angle = 0.15; L.color = (1, 0.96, 0.9)
    o = bpy.data.objects.new('sun', L); sc.collection.objects.link(o)
    d = Vector(chm.to_blender(norm(np.array([0.5, -0.7, 0.6]))))
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.view_settings.view_transform = 'AgX'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    return sc


def shot(path, eye, target, fov=30, res=(800, 800)):
    sc = bpy.context.scene
    e = Vector(chm.to_blender(np.array(eye, float))); t = Vector(chm.to_blender(np.array(target, float)))
    sc.camera.location = e
    sc.camera.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler()
    sc.camera.data.sensor_fit = 'VERTICAL'; sc.camera.data.angle_y = math.radians(fov)
    sc.camera.data.clip_start = 0.05
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 90
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
