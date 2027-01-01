"""Bridge between numpy meshes and Blender: modifiers, queries and Cycles baking."""
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from geo import Mesh, norm

# game (x, y, z) -> blender (x, -z, y)
to_b = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
to_g = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.world = bpy.data.worlds.new('w')
    return sc


def obj(name, m, uv=None, quads=None, weld=False):
    me = bpy.data.meshes.new(name)
    v = to_b(m.v).astype(np.float32)
    faces = m.f if quads is None else quads
    k = faces.shape[1]
    me.vertices.add(len(v))
    me.vertices.foreach_set('co', v.ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set('vertex_index', faces.astype(np.int32).ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set('loop_start', np.arange(0, faces.size, k, dtype=np.int32))
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.ones(len(faces), bool))
    if uv is not None:
        me.uv_layers.new(name='uv').data.foreach_set('uv', uv[faces.ravel()].astype(np.float32).ravel())
    if m.n is not None and quads is None:
        me.normals_split_custom_set_from_vertices(to_b(m.n).tolist())
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if weld:
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
    return o


def remove(o):
    me = o.data
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(me)


def read(o, keep_normals=True):
    """Evaluated mesh of an object."""
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg)
    me = e.to_mesh()
    me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', v)
    f = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', f)
    n = None
    if keep_normals:
        n = np.empty(len(me.vertices) * 3, np.float32); me.vertex_normals.foreach_get('vector', n)
        n = norm(to_g(n.reshape(-1, 3).astype(float)))
    e.to_mesh_clear()
    return Mesh(to_g(v.reshape(-1, 3).astype(float)), f.reshape(-1, 3), n)


def grid_quads(nu, nv, wrap_v=True):
    i, j = np.meshgrid(np.arange(nu - 1), np.arange(nv if wrap_v else nv - 1), indexing='ij')
    j2 = (j + 1) % nv
    return np.stack([i * nv + j, (i + 1) * nv + j, (i + 1) * nv + j2, i * nv + j2], -1).reshape(-1, 4)


def subsurf(P, levels=2, wrap_v=True, caps=True):
    """Catmull-Clark subdivision of a (nu, nv, 3) control cage."""
    nu, nv = P.shape[:2]
    v = P.reshape(-1, 3)
    q = grid_quads(nu, nv, wrap_v).tolist()
    if caps and wrap_v:
        q += [list(range(nv))[::-1], [(nu - 1) * nv + j for j in range(nv)]]
    me = bpy.data.meshes.new('cage')
    me.from_pydata(to_b(v).tolist(), [], q)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('cage', me)
    bpy.context.scene.collection.objects.link(o)
    md = o.modifiers.new('s', 'SUBSURF'); md.levels = levels
    m = read(o)
    remove(o)
    return m


def modify(m, *mods, weld=True):
    """Apply Blender modifiers: ('BEVEL', dict(...)), ('DECIMATE', ...), ('REMESH', ...)."""
    o = obj('tmp', Mesh(m.v, m.f), weld=weld)
    for kind, kw in mods:
        md = o.modifiers.new(kind, kind)
        for k, val in kw.items():
            setattr(md, k, val)
    r = read(o, keep_normals=False)
    remove(o)
    return r


def decimate(m, target):
    if m.tris <= target:
        return m
    return modify(m, ('DECIMATE', dict(ratio=target / m.tris, use_collapse_triangulate=True)), weld=False)


def boolean(m, cutter):
    o = obj('a', Mesh(m.v, m.f), weld=True)
    c = obj('c', Mesh(cutter.v, cutter.f), weld=True)
    md = o.modifiers.new('b', 'BOOLEAN'); md.object = c; md.operation = 'DIFFERENCE'; md.solver = 'EXACT'
    r = read(o, keep_normals=False)
    remove(o); remove(c)
    return r


class Probe:
    """Ray queries against a mesh, in the game frame."""

    def __init__(self, m):
        self.t = BVHTree.FromPolygons(m.v.tolist(), m.f.tolist())

    def hit(self, o, d, far=10.0):
        p, n, _, _ = self.t.ray_cast(Vector(o), Vector(d), far)
        return (None, None) if p is None else (np.array(p), np.array(n))

    def near(self, p):
        q, n, _, _ = self.t.find_nearest(Vector(p))
        return np.array(q), np.array(n)

    def top(self, x, z):
        return self.hit((x, 3, z), (0, -1, 0))[0][1]

    def drape(self, pts, d, lift=0.0):
        """Project points along -d onto the surface."""
        d = norm(d)
        out, ns = [], []
        for p in pts:
            q, n = self.hit(np.asarray(p) + d * 2, -d)
            if q is None:
                q, n = self.near(p)
            if n @ d < 0:
                n = -n
            out.append(q + n * lift); ns.append(n)
        return np.array(out), np.array(ns)


# ---------------- baking ----------------

def _target(res, name):
    img = bpy.data.images.new(name, res, res, alpha=True, float_buffer=True, is_data=True)
    img.generated_color = (0, 0, 0, 0)
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
    nt.nodes.active = t
    return img, mat


def _emit(attr):
    mat = bpy.data.materials.new('emit_' + attr)
    nt = mat.node_tree; nt.nodes.clear()
    a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = attr
    e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(a.outputs['Vector'], e.inputs['Color']); nt.links.new(e.outputs[0], o.inputs[0])
    return mat


def set_attr(o, name, val):
    val = np.asarray(val, np.float32)
    if val.ndim == 1:
        val = np.repeat(val[:, None], 3, 1)
    a = o.data.attributes.new(name, 'FLOAT_VECTOR', 'POINT')
    a.data.foreach_set('vector', val.ravel())


def pixels(img):
    w, h = img.size
    a = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def select(active, others=()):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in others:
        o.select_set(True)
    active.select_set(True)
    bpy.context.view_layer.objects.active = active


def bake(kind, low, high, res, samples=1, extrude=0.01, reach=0.03, attr=None, clear=True, img=None):
    """Bake from `high` (or from `low` itself) into low's UVs. Returns (image, pixels) bottom row first."""
    sc = bpy.context.scene
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    if img is None:
        img, mat = _target(res, kind + (attr or ''))
    else:
        mat = low.data.materials[0]
    low.data.materials.clear(); low.data.materials.append(mat)
    if attr:
        src = high or low
        em = _emit(attr)
        if high is None:
            t = em.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img; em.node_tree.nodes.active = t
        src.data.materials.clear(); src.data.materials.append(em)
    elif high is not None:
        high.data.materials.clear()
    select(low, [high] if high else [])
    kw = dict(type=kind, margin=6, margin_type='EXTEND', use_clear=clear)
    if high:
        kw.update(use_selected_to_active=True, cage_extrusion=extrude, max_ray_distance=reach)
    if kind == 'NORMAL':
        kw.update(normal_space='OBJECT')
    bpy.ops.object.bake(**kw)
    return img, pixels(img)


def ground_ao(m, half=(1.6, 1.8), res=256, samples=96, dist=1.2):
    """Ambient occlusion the model casts on the ground plane beneath it."""
    sc = bpy.context.scene
    sc.world.light_settings.distance = dist
    occ = obj('occ', m)
    hx, hz = half
    g = Mesh([[-hx, 0, -hz], [-hx, 0, hz], [hx, 0, hz], [hx, 0, -hz]], [[0, 1, 2], [0, 2, 3]], [[0, 1, 0]] * 4)
    uv = np.array([[0, 0], [0, 1], [1, 1], [1, 0]], float)
    o = obj('ground', g, uv)
    _, px = bake('AO', o, None, res, samples)
    remove(o); remove(occ)
    return px[..., 0]
