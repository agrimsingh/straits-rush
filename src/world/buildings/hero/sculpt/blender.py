"""Blender (bpy) helpers that bake high-poly models into hero atlas tiles and low-poly .mesh files.

Relief tiles are modelled in the XY plane with +Z outward. Free-standing meshes use Blender axes
(x right, -y front, z up) and are exported in hero LOCAL axes (x = s, y = h, z = d).
"""
import struct
import bpy
import numpy as np
from mathutils import Vector


def reset(samples=32):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples
    sc.world = bpy.data.worlds.new('w'); sc.render.bake.margin = 8
    return sc


def obj(name, verts, faces, smooth=False, color=(1, 1, 1)):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if smooth: me.shade_smooth()
    o.color = (*color, 1)
    return o


def from_bm(name, bm, smooth=False, color=(1, 1, 1)):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if smooth: me.shade_smooth()
    o.color = (*color, 1)
    return o


def activate(o, *others):
    bpy.ops.object.select_all(action='DESELECT')
    for q in others: q.select_set(True)
    o.select_set(True); bpy.context.view_layer.objects.active = o


def apply(o):
    activate(o)
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
    return o


def bevel(o, w, seg=3, angle=40):
    m = o.modifiers.new('b', 'BEVEL'); m.width = w; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = np.radians(angle)
    return apply(o)


def join(objs, name='hi'):
    activate(objs[0], *objs[1:]); bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = name
    return o


def paint(o, color):
    """Store a per-object colour as a vertex attribute so joined parts keep it."""
    a = o.data.color_attributes.get('col') or o.data.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.tile(np.array([*color, 1], np.float32), len(o.data.vertices)))
    return o


def _mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    return m, nt, nt.nodes.new('ShaderNodeOutputMaterial')


def _assign(o, m):
    o.data.materials.clear(); o.data.materials.append(m)


def _emit(kind, z0=0., z1=1.):
    m, nt, out = _mat(kind); N, L = nt.nodes, nt.links
    e = N.new('ShaderNodeEmission'); L.new(e.outputs[0], out.inputs[0])
    g = N.new('ShaderNodeNewGeometry')
    if kind == 'col':
        a = N.new('ShaderNodeVertexColor'); a.layer_name = 'col'; L.new(a.outputs[0], e.inputs[0])
    else:
        sn = N.new('ShaderNodeSeparateXYZ'); L.new(g.outputs['Normal'], sn.inputs[0])
        sp = N.new('ShaderNodeSeparateXYZ'); L.new(g.outputs['Position'], sp.inputs[0])
        c = N.new('ShaderNodeCombineXYZ')
        for i in range(2):
            r = N.new('ShaderNodeMapRange'); r.inputs[1].default_value = -1; L.new(sn.outputs[i], r.inputs[0]); L.new(r.outputs[0], c.inputs[i])
        r = N.new('ShaderNodeMapRange'); r.inputs[1].default_value = z0; r.inputs[2].default_value = z1
        L.new(sp.outputs[2], r.inputs[0]); L.new(r.outputs[0], c.inputs[2]); L.new(c.outputs[0], e.inputs[0])
    return m


def _target(o, w, h):
    m, nt, out = _mat('target')
    d = nt.nodes.new('ShaderNodeBsdfDiffuse'); nt.links.new(d.outputs[0], out.inputs[0])
    im = bpy.data.images.new('bake', w, h, alpha=False, float_buffer=True); im.colorspace_settings.name = 'Non-Color'
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; nt.nodes.active = t
    _assign(o, m)
    return im


def _read(im):
    w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[::-1, :, :3].copy()


def _bake(lo, hi, im, kind, samples, ext, ray):
    sc = bpy.context.scene; sc.cycles.samples = samples
    activate(lo, hi)
    bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=ext, max_ray_distance=ray, margin=8, normal_space='TANGENT')
    return _read(im)


def _diffuse(o):
    m, nt, out = _mat('d'); d = nt.nodes.new('ShaderNodeBsdfDiffuse'); nt.links.new(d.outputs[0], out.inputs[0]); _assign(o, m)


def bake_relief(hi, w, h, px, z0, z1, ao_dist=.3, samples=24, x0=0., y0=0.):
    """Bake a relief model onto the rectangle [x0, x0+w] x [y0, y0+h]. Returns normal, ao, height, color."""
    me = bpy.data.meshes.new('lo'); me.from_pydata([(x0, y0, z1), (x0 + w, y0, z1), (x0 + w, y0 + h, z1), (x0, y0 + h, z1)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new()
    for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]): uv.data[i].uv = c
    lo = bpy.data.objects.new('lo', me); bpy.context.scene.collection.objects.link(lo)
    lo.visible_diffuse = lo.visible_glossy = lo.visible_shadow = False
    if 'col' not in hi.data.color_attributes: paint(hi, (1, 1, 1))
    im = _target(lo, *px); ext, ray = .05, (z1 - z0) + .2
    _assign(hi, _emit('geo', z0, z1)); g = _bake(lo, hi, im, 'EMIT', 8, ext, ray)
    _assign(hi, _emit('col')); c = _bake(lo, hi, im, 'EMIT', 8, ext, ray)
    _diffuse(hi); bpy.context.scene.world.light_settings.distance = ao_dist
    a = _bake(lo, hi, im, 'AO', samples, ext, ray)
    bpy.data.objects.remove(lo)
    return dict(normal=g[..., :2] * 2 - 1, height=g[..., 2], ao=a[..., 0], color=c)


def decimate(hi, tris, name='lo'):
    lo = hi.copy(); lo.data = hi.data.copy(); lo.name = name; bpy.context.scene.collection.objects.link(lo)
    n = sum(len(p.vertices) - 2 for p in lo.data.polygons)
    m = lo.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tris / n); m.use_collapse_triangulate = True
    apply(lo); lo.data.shade_smooth()
    return lo


def unwrap(lo, margin=.01):
    activate(lo)
    while lo.data.uv_layers: lo.data.uv_layers.remove(lo.data.uv_layers[0])
    lo.data.uv_layers.new()
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=np.radians(80), island_margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')


def bake_mesh(hi, lo, px, ext=.03, ao_dist=.4, samples=32):
    """High-to-low tangent normal and AO bake."""
    if not lo.data.uv_layers: unwrap(lo)
    im = _target(lo, px, px); _diffuse(hi)
    n = _bake(lo, hi, im, 'NORMAL', 8, ext, ext * 3)
    bpy.context.scene.world.light_settings.distance = ao_dist
    lo.visible_diffuse = lo.visible_glossy = lo.visible_shadow = False
    a = _bake(lo, hi, im, 'AO', samples, ext, ext * 3)
    lo.visible_diffuse = lo.visible_glossy = lo.visible_shadow = True
    return dict(normal=n[..., :2] * 2 - 1, ao=a[..., 0])


def export_mesh(o, path):
    me = o.data; me.calc_loop_triangles()
    uv = me.uv_layers.active.data; cn = me.corner_normals; M = o.matrix_world; R = M.to_3x3()
    key, P, Nn, T, I = {}, [], [], [], []
    for t in me.loop_triangles:
        for li in t.loops:
            vi = me.loops[li].vertex_index; u = uv[li].uv; n = cn[li].vector
            k = (vi, round(u.x, 5), round(u.y, 5), round(n.x, 2), round(n.y, 2), round(n.z, 2))
            i = key.get(k)
            if i is None:
                i = key[k] = len(P); p = M @ me.vertices[vi].co; q = (R @ n).normalized()
                P.append((p.x, p.z, -p.y)); Nn.append((q.x, q.z, -q.y)); T.append((u.x, u.y))
            I.append(i)
    with open(path, 'wb') as f:
        f.write(struct.pack('<II', len(P), len(I)))
        for a in (P, Nn, T): f.write(np.asarray(a, np.float32).tobytes())
        f.write(np.asarray(I, np.uint32).tobytes())
    print(f'{path}: {len(I) // 3} tris')


def preview(objs, path, eye, at, res=700, lens=60):
    """Quick clay render for checking a model."""
    sc = bpy.context.scene
    for o in objs: _diffuse(o)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = eye; cam.data.lens = lens; cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
    sun.data.energy = 3; sun.rotation_euler = (np.radians(50), 0, np.radians(35))
    sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (.5, .55, .6, 1)
    sc.render.resolution_x = sc.render.resolution_y = res; sc.cycles.samples = 16; sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam); bpy.data.objects.remove(sun)
