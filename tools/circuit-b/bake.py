"""High-detail relief models and their capture in Blender Cycles.

Each chart is modelled lying in the XY plane, facing +Z. An orthographic camera looks down on it and
Cycles writes albedo, roughness, mask, shading normal and ambient occlusion in one render.
"""
import os, shutil, tempfile
import bpy
import numpy as np
from scipy import ndimage
from surf import Surf

SAMPLES = 48


def unit(v):
    v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


class Chart(Surf):
    def __init__(self, name, w, h, ppm, seed=1, ao=.25, ground=None):
        super().__init__(w, h, ppm, seed)
        self.name, self.ao, self.ground = name, ao, ground
        self.T, self.N, self.C, self.D = [], [], [], []
        self.occ = []

    # ----- relief geometry. mat=None projects the chart's layers; otherwise (rgb, rough, mask).
    def tris(self, T, mat=None, N=None):
        T = np.asarray(T, float).reshape(-1, 3, 3)
        fn = unit(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]))
        if N is None:
            flip = fn[:, 2] < 0; T = T.copy(); T[flip] = T[flip][:, ::-1]; fn[flip] *= -1
            N = np.repeat(fn[:, None], 3, 1)
        self.T.append(T); self.N.append(np.asarray(N, float))
        c = np.zeros((len(T), 4)); d = np.zeros((len(T), 4))
        if mat is not None:
            c[:, :3] = mat[0]; c[:, 3] = 1; d[:, 0] = mat[1]; d[:, 1] = mat[2] if len(mat) > 2 else 0
        self.C.append(c); self.D.append(d)

    def quad(self, a, b, c, d, mat=None):
        self.tris([[a, b, c], [a, c, d]], mat)

    def floor(self, z=0.0):
        self.quad((0, 0, z), (self.w, 0, z), (self.w, self.h, z), (0, self.h, z))

    def block(self, x0, y0, x1, y1, z, bev=.01, mat=None, z0=0.0, tilt=(0, 0)):
        """Raised slab with a chamfered rim."""
        bev = min(bev, (x1 - x0) / 3, (y1 - y0) / 3)
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        P = lambda x, y, h: (x, y, h + tilt[0] * (x - cx) + tilt[1] * (y - cy))
        O = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
        I = [(x0 + bev, y0 + bev), (x1 - bev, y0 + bev), (x1 - bev, y1 - bev), (x0 + bev, y1 - bev)]
        self.quad(*[P(x, y, z) for x, y in I], mat)
        for i in range(4):
            j = (i + 1) % 4
            self.quad(P(*O[i], z - bev), P(*O[j], z - bev), P(*I[j], z), P(*I[i], z), mat)
            if z - bev > z0: self.quad(P(*O[i], z0), P(*O[j], z0), P(*O[j], z - bev), P(*O[i], z - bev), mat)

    def bolt(self, x, y, z, r=.015, h=.01, mat=((.12, .12, .12), .5), n=8):
        a = np.linspace(0, 2 * np.pi, n + 1); ring = np.c_[np.cos(a), np.sin(a)]
        lo = np.c_[x + ring[:, 0] * r, y + ring[:, 1] * r, np.full(n + 1, z)]
        hi = np.c_[x + ring[:, 0] * r * .6, y + ring[:, 1] * r * .6, np.full(n + 1, z + h)]
        c = np.array([x, y, z + h])
        T = [[lo[i], lo[i + 1], hi[i + 1]] for i in range(n)] + [[lo[i], hi[i + 1], hi[i]] for i in range(n)] + [[hi[i], hi[i + 1], c] for i in range(n)]
        self.tris(T, mat)

    def tube(self, a, b, r, mat=None, n=10):
        a, b = np.asarray(a, float), np.asarray(b, float); t = unit(b - a)
        u = unit(np.cross(t, [0, 0, 1] if abs(t[2]) < .9 else [1, 0, 0])); v = np.cross(t, u)
        th = np.linspace(0, 2 * np.pi, n + 1); R = np.cos(th)[:, None] * u + np.sin(th)[:, None] * v
        T, N = [], []
        for i in range(n):
            p, q = R[i], R[i + 1]
            T += [[a + p * r, a + q * r, b + q * r], [a + p * r, b + q * r, b + p * r]]; N += [[p, q, q], [p, q, p]]
        self.tris(T, mat, N)

    def grid(self, height, step=2, mat=None):
        """Displaced sheet over the whole chart; height is a full-resolution field in metres."""
        hs = height[::step, ::step]; ny, nx = hs.shape
        X, Y = np.meshgrid(np.linspace(0, self.w, nx), np.linspace(0, self.h, ny))
        P = np.dstack([X, Y, hs])
        gy, gx = np.gradient(hs, self.h / (ny - 1), self.w / (nx - 1))
        N = unit(np.dstack([-gx, -gy, np.ones_like(hs)]))
        def cut(A):
            a, b, c, d = A[:-1, :-1], A[:-1, 1:], A[1:, 1:], A[1:, :-1]
            return np.concatenate([np.stack([a, b, c], 2), np.stack([a, c, d], 2)]).reshape(-1, 3, 3)
        self.tris(cut(P), mat, cut(N))

    def occluder(self, a, b, c, d):
        """Geometry that shades the chart without appearing in it."""
        self.occ += [[a, b, c], [a, c, d]]


def _image(name, a):
    h, w = a.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(np.ascontiguousarray(a, np.float32).ravel())
    return im


def _mesh(name, T, N=None, attrs=None):
    n = len(T); me = bpy.data.meshes.new(name)
    me.vertices.add(n * 3); me.loops.add(n * 3); me.polygons.add(n)
    me.vertices.foreach_set('co', np.asarray(T, np.float32).ravel())
    me.loops.foreach_set('vertex_index', np.arange(n * 3, dtype=np.int32))
    me.polygons.foreach_set('loop_start', np.arange(0, n * 3, 3, dtype=np.int32))
    me.update(calc_edges=True)
    for k, v in (attrs or {}).items():
        me.attributes.new(k, 'FLOAT_COLOR', 'FACE').data.foreach_set('color', np.ascontiguousarray(v, np.float32).ravel())
    if N is not None:
        me.shade_smooth(); me.normals_split_custom_set(np.asarray(N).reshape(-1, 3).tolist())
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


def _material(ch):
    m = bpy.data.materials.new(ch.name); m.use_nodes = True
    t = m.node_tree; t.nodes.clear(); L = t.links.new
    def node(k, **kw):
        n = t.nodes.new(k)
        for a, v in kw.items(): setattr(n, a, v)
        return n
    def vec(op, a, b=None, scale=None):
        n = node('ShaderNodeVectorMath', operation=op)
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, tuple): n.inputs[i].default_value = v
            else: L(v, n.inputs[i])
        if scale is not None: n.inputs['Scale'].default_value = scale
        return n.outputs[0]
    def mixn(f, a, b):
        n = node('ShaderNodeMix', data_type='VECTOR'); L(f, n.inputs[0]); L(a, n.inputs[4]); L(b, n.inputs[5]); return n.outputs[1]
    one = np.ones((ch.H, ch.W), np.float32)
    geo = node('ShaderNodeNewGeometry')
    uv = vec('MULTIPLY', geo.outputs['Position'], (1 / ch.w, 1 / ch.h, 0))
    def tex(name, a):
        n = node('ShaderNodeTexImage', image=_image(name, a), extension='EXTEND'); L(uv, n.inputs[0]); return n.outputs[0]
    col = tex('c', np.dstack([ch.col, one]))
    dat = tex('d', np.dstack([ch.rough, ch.mask, one, one]))
    nrm = tex('n', np.dstack([ch.nrm, one * 0, one]))
    ac = node('ShaderNodeAttribute', attribute_name='c'); ad = node('ShaderNodeAttribute', attribute_name='d')
    col = mixn(ac.outputs['Alpha'], col, ac.outputs['Color'])
    dat = mixn(ac.outputs['Alpha'], dat, ad.outputs['Color'])
    N = vec('NORMALIZE', vec('ADD', geo.outputs['Normal'], nrm))
    for name, s in (('alb', col), ('dat', dat), ('nrm', N)):
        L(s, node('ShaderNodeOutputAOV', aov_name=name).inputs['Color'])
    ao = node('ShaderNodeAmbientOcclusion', samples=4); ao.inputs['Distance'].default_value = ch.ao
    em = node('ShaderNodeEmission'); L(ao.outputs['AO'], em.inputs['Color'])
    L(em.outputs[0], node('ShaderNodeOutputMaterial').inputs[0])
    return m


def capture(ch):
    """Trace one chart. Returns dict of arrays (row 0 at the bottom)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    if not ch.T: ch.floor()
    ob = _mesh(ch.name, np.concatenate(ch.T), np.concatenate(ch.N), {'c': np.concatenate(ch.C), 'd': np.concatenate(ch.D)})
    ob.data.materials.append(_material(ch))
    if ch.ground is not None:
        g, e = ch.ground, 2.0
        ch.occluder((-e, g, -1), (ch.w + e, g, -1), (ch.w + e, g, 3), (-e, g, 3))
    if ch.occ:
        o = _mesh('occ', np.array(ch.occ)); o.visible_camera = False
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = ch.w; cam.sensor_fit = 'HORIZONTAL'; sc.render.pixel_aspect_x = 1; sc.render.pixel_aspect_y = (ch.h / ch.H) / (ch.w / ch.W); cam.clip_start = .1; cam.clip_end = 40
    co = bpy.data.objects.new('cam', cam); co.location = (ch.w / 2, ch.h / 2, 10); sc.collection.objects.link(co); sc.camera = co
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SAMPLES; sc.cycles.use_adaptive_sampling = False
    sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0; sc.cycles.pixel_filter_type = 'BOX'; sc.cycles.filter_width = 1.0
    sc.render.resolution_x, sc.render.resolution_y = ch.W, ch.H; sc.render.resolution_percentage = 100
    vl = sc.view_layers[0]
    for k in ('alb', 'dat', 'nrm'):
        a = vl.aovs.add(); a.name = k; a.type = 'COLOR'
    sc.use_nodes = True; nt = sc.node_tree; nt.nodes.clear()
    rl = nt.nodes.new('CompositorNodeRLayers'); fo = nt.nodes.new('CompositorNodeOutputFile')
    tmp = tempfile.mkdtemp(); fo.base_path = tmp; fo.format.file_format = 'OPEN_EXR'; fo.format.color_depth = '32'
    fo.file_slots.clear()
    for k, src in (('ao', 'Image'), ('alb', 'alb'), ('dat', 'dat'), ('nrm', 'nrm')):
        fo.file_slots.new(k); nt.links.new(rl.outputs[src], fo.inputs[k])
    bpy.ops.render.render(write_still=False)
    def get(p):
        im = bpy.data.images.load(os.path.join(tmp, p + '0001.exr')); im.colorspace_settings.name = 'Non-Color'
        a = np.empty(ch.W * ch.H * 4, np.float32); im.pixels.foreach_get(a)
        return a.reshape(ch.H, ch.W, 4)[..., :3].copy()
    ao = ndimage.gaussian_filter(get('ao')[..., 0], .8)
    d = get('dat')
    out = dict(col=get('alb'), rough=d[..., 0], mask=d[..., 1], nrm=get('nrm')[..., :2], ao=ao)
    shutil.rmtree(tmp)
    return out
