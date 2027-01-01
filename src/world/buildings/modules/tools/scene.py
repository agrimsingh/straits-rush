"""Blender side of the kit: materials from CC0 scans, mesh assembly, lights and Cycles setup."""
import os, sys, math
import bpy
import numpy as np
import cv2
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(HERE, '..', '..', 'hero', 'mats'))
os.environ.setdefault('HERO_MATS_CACHE', '/tmp/hero-mats-cache')
import fetch
from kit import atlas_uv

CACHE = fetch.CACHE
USED = set()
MAPS = ['diff', 'nor', 'arm', 'rough', 'alpha']


def reset(samples=32):
    bpy.ops.wm.read_factory_settings(use_empty=True); _models.clear()
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples
    sc.cycles.max_bounces = 4; sc.cycles.diffuse_bounces = 3; sc.cycles.glossy_bounces = 2; sc.cycles.transparent_max_bounces = 12
    sc.cycles.sample_clamp_indirect = 6; sc.cycles.use_adaptive_sampling = True
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    return sc


def to_lin(a): return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def to_srgb(a):
    a = np.clip(a, 0, 1); return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)


def scan(i):
    USED.add(i); return fetch.texture(i, '1k', MAPS)


def detail(i, flat=.6):
    """Neutral detail of a scan: luminance ratio around 1 stored at half scale, plus centred roughness."""
    out = f'{CACHE}/detail/{i}-{flat}.png'
    if os.path.exists(out): return out
    f = scan(i); a = to_lin(cv2.imread(f['diff'])[..., ::-1].astype(np.float32) / 255)
    l = a @ np.array([.2126, .7152, .0722], np.float32); n, w = l.shape
    big = cv2.GaussianBlur(np.tile(l, (3, 3)), (0, 0), n / 8)[n:2 * n, w:2 * w]
    l = l / (l.mean() * (1 - flat) + big * flat)
    r = cv2.imread(f.get('arm') or f['rough'], 0 if 'arm' not in f else 1)
    r = (r[..., 1] if r.ndim == 3 else r).astype(np.float32) / 255
    img = np.dstack([np.clip(l * .5, 0, 1), np.clip(.5 + (r - r.mean()) * 1.5, 0, 1), np.full_like(l, .5)])
    os.makedirs(os.path.dirname(out), exist_ok=True); cv2.imwrite(out, (img[..., ::-1] * 255 + .5).astype(np.uint8))
    return out


def image(path, data=False):
    im = bpy.data.images.load(path, check_existing=True)
    if data: im.colorspace_settings.name = 'Non-Color'
    return im


class Graph:
    def __init__(self, mat):
        mat.use_nodes = True; self.t = mat.node_tree; self.t.nodes.clear(); self.m = mat
        self.out = self.n('ShaderNodeOutputMaterial')

    def n(self, kind, **kw):
        n = self.t.nodes.new(kind)
        for k, v in kw.items(): setattr(n, k, v)
        return n

    def put(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, sock)
        elif v is not None:
            if sock.type == 'RGBA' and len(v) == 3: v = (*v, 1)
            sock.default_value = v

    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.n('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            if v is not None: self.put(n.inputs[i], v)
        return n.outputs[0]

    def mix(self, f, a, b, blend='MIX'):
        n = self.n('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        self.put(n.inputs[0], f); self.put(n.inputs[6], a); self.put(n.inputs[7], b); return n.outputs[2]

    def tex(self, path, vec, data=False, box=False, ext='REPEAT'):
        n = self.n('ShaderNodeTexImage', image=image(path, data), extension=ext)
        if box: n.projection = 'BOX'; n.projection_blend = .2
        self.put(n.inputs[0], vec); return n

    def noise(self, vec, scale, detail=3, stretch=None):
        if stretch:
            m = self.n('ShaderNodeVectorMath', operation='MULTIPLY'); self.put(m.inputs[0], vec); m.inputs[1].default_value = stretch; vec = m.outputs[0]
        n = self.n('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; self.put(n.inputs[0], vec)
        return n.outputs[0]

    def ramp(self, v, a, b, c=0., d=1.):
        n = self.n('ShaderNodeMapRange'); self.put(n.inputs[0], v)
        for i, x in enumerate((a, b, c, d)): n.inputs[i + 1].default_value = x
        return n.outputs[0]


class Lib:
    """Blender materials for kit materials, switchable between shading and bake passes."""
    def __init__(self, mats):
        self.g = {}
        for m in mats.values(): self.g[m.name] = self.make(m)

    def make(self, m):
        g = Graph(bpy.data.materials.new(m.name)); g.src = m
        geo = g.n('ShaderNodeNewGeometry'); pos = geo.outputs['Position']
        tuv = g.n('ShaderNodeUVMap', uv_map='tuv').outputs[0]
        tint = g.n('ShaderNodeVertexColor', layer_name='tint').outputs[0]
        g.alpha = None; g.emit = None; nrm = None
        if m.clear is not None:
            tr = g.n('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value = (*[c * .9 for c in m.color], 1)
            gl = g.n('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = .03
            fr = g.n('ShaderNodeLayerWeight'); fr.inputs[0].default_value = .25
            mx = g.n('ShaderNodeMixShader'); g.put(mx.inputs[0], g.math('MULTIPLY_ADD', fr.outputs['Fresnel'], .8, .06))
            g.put(mx.inputs[1], tr.outputs[0]); g.put(mx.inputs[2], gl.outputs[0])
            lp = g.n('ShaderNodeLightPath'); m2 = g.n('ShaderNodeMixShader'); g.put(m2.inputs[0], lp.outputs['Is Camera Ray'])
            g.put(m2.inputs[1], g.n('ShaderNodeBsdfTransparent').outputs[0]); g.put(m2.inputs[2], mx.outputs[0])
            g.shader = m2.outputs[0]; g.col = m.color; g.rough = .05; g.put(g.out.inputs[0], g.shader); return g
        col, rough = m.color, m.rough
        if m.bevel > 0:
            b = g.n('ShaderNodeBevel', samples=4); b.inputs[0].default_value = m.bevel; nrm = b.outputs[0]
        if m.tex:
            mp = g.n('ShaderNodeMapping'); s = 1 / m.size; mp.inputs['Scale'].default_value = (s, s, s)
            if m.kw.get('rot'): mp.inputs['Rotation'].default_value = (0, 0, math.pi / 2)
            g.put(mp.inputs[0], pos)
            f = scan(m.tex)
            if m.kw.get('raw'):
                t = g.tex(f['diff'], mp.outputs[0], box=True); col = g.mix(1, t.outputs[0], m.color, 'MULTIPLY')
            d = g.tex(detail(m.tex, m.kw.get('flat', .6)), mp.outputs[0], True, True)
            sp = g.n('ShaderNodeSeparateColor'); g.put(sp.inputs[0], d.outputs[0])
            if not m.kw.get('raw'):
                k = g.math('MULTIPLY_ADD', sp.outputs[0], 2 * m.con, 1 - m.con)
                col = g.mix(1, col, k, 'MULTIPLY')
            rough = g.math('MULTIPLY_ADD', sp.outputs[1], .5, m.rough - .25, clamp=True)
            if m.bump > 0:
                bp = g.n('ShaderNodeBump'); bp.inputs['Strength'].default_value = min(1, m.bump); bp.inputs['Distance'].default_value = .004 * m.bump
                g.put(bp.inputs['Height'], sp.outputs[0]); g.put(bp.inputs['Normal'], nrm); nrm = bp.outputs[0]
        if m.image:
            t = g.tex(m.image, tuv, ext=m.kw.get('ext', 'EXTEND')); col = g.mix(1, t.outputs[0], m.color, 'MULTIPLY')
            if m.kw.get('alpha'): g.alpha = t.outputs[1]
            if m.kw.get('nmap'):
                nm = g.n('ShaderNodeNormalMap', uv_map='tuv'); g.put(nm.inputs[1], g.tex(m.kw['nmap'], tuv, True, ext='EXTEND').outputs[0]); nrm = nm.outputs[0]
        if m.wear > 0:
            # broad mottling, vertical run-off and splash at the foot of walls
            broad = g.noise(pos, .35, 4); streak = g.noise(pos, 1., 5, (2.2, 2.2, .18)); gate = g.noise(pos, .22, 2)
            sep = g.n('ShaderNodeSeparateXYZ'); g.put(sep.inputs[0], pos)
            st = g.math('MULTIPLY', g.ramp(streak, .5, .72), g.ramp(gate, .42, .62))
            foot = g.math('MULTIPLY', g.ramp(sep.outputs[2], 0, .7, 1, 0), g.ramp(broad, .3, .7, .4, 1))
            dirt = g.math('MULTIPLY', g.math('MAXIMUM', g.math('MULTIPLY', st, .8), foot), m.wear, clamp=True)
            col = g.mix(1, col, g.ramp(broad, .3, .7, 1 - .06 * m.wear, 1 + .02 * m.wear), 'MULTIPLY')
            col = g.mix(dirt, col, g.mix(1, col, (.62, .6, .55), 'MULTIPLY'))
            rough = g.math('ADD', rough, g.ramp(broad, .3, .7, -.06, .06), clamp=True)
        col = g.mix(1, col, tint, 'MULTIPLY')
        g.col, g.rough = col, rough
        p = g.n('ShaderNodeBsdfPrincipled'); g.p = p
        g.put(p.inputs['Base Color'], col); g.put(p.inputs['Roughness'], rough); p.inputs['Metallic'].default_value = m.metal
        g.put(p.inputs['Normal'], nrm)
        if g.alpha is not None: g.put(p.inputs['Alpha'], g.alpha)
        if m.kw.get('spec') is not None: p.inputs['Specular IOR Level'].default_value = m.kw['spec']
        if m.kw.get('sheen'): p.inputs['Sheen Weight'].default_value = m.kw['sheen']
        g.glow = g.n('ShaderNodeValue'); g.glow.outputs[0].default_value = 1
        if m.kw.get('eimage'):
            e = g.tex(m.kw['eimage'], tuv, ext='EXTEND').outputs[0]; g.emit = g.mix(1, e, m.emit if m.glow else (1, 1, 1), 'MULTIPLY')
        elif m.glow > 0: g.emit = m.emit
        if g.emit is not None:
            g.put(p.inputs['Emission Color'], g.emit); g.put(p.inputs['Emission Strength'], g.math('MULTIPLY', g.glow.outputs[0], m.glow))
        g.shader = p.outputs[0]
        if m.kw.get('leaf'):
            tl = g.n('ShaderNodeBsdfTranslucent'); g.put(tl.inputs[0], g.mix(1, col, (.8, 1, .4), 'MULTIPLY'))
            mx = g.n('ShaderNodeMixShader'); mx.inputs[0].default_value = m.kw['leaf']; g.put(mx.inputs[1], g.shader); g.put(mx.inputs[2], tl.outputs[0]); g.shader = mx.outputs[0]
            if g.alpha is not None:
                ma = g.n('ShaderNodeMixShader'); g.put(ma.inputs[0], g.alpha); g.put(ma.inputs[1], g.n('ShaderNodeBsdfTransparent').outputs[0]); g.put(ma.inputs[2], g.shader); g.shader = ma.outputs[0]
        g.em = g.n('ShaderNodeEmission')
        g.put(g.out.inputs[0], g.shader)
        return g

    def target(self, img):
        for g in self.g.values():
            if not hasattr(g, 'tgt'): g.tgt = g.n('ShaderNodeTexImage')
            g.tgt.image = img; g.t.nodes.active = g.tgt

    def flat(self):
        """Drop bevel and bump: irradiance passes are too coarse to need them."""
        for g in self.g.values():
            if hasattr(g, 'p'):
                for l in list(g.p.inputs['Normal'].links): g.t.links.remove(l)

    def diffuse(self, on):
        """Irradiance passes need every surface to have a diffuse lobe."""
        for g in self.g.values():
            if hasattr(g, 'p'): g.p.inputs['Metallic'].default_value = 0 if on else g.src.metal

    def lights(self, k):
        for g in self.g.values():
            if hasattr(g, 'glow'): g.glow.outputs[0].default_value = k

    def mode(self, mode):
        """'shade' | 'col' | 'rough' | 'emit' | 'alpha' | 'white' (diffuse white, emission kept) | 'mask'"""
        for g in self.g.values():
            if g.src.clear is not None: continue
            o = g.out.inputs[0]
            for l in list(g.em.inputs[0].links): g.t.links.remove(l)
            g.em.inputs[1].default_value = 1
            if mode == 'shade': g.put(o, g.shader); continue
            if mode == 'white':
                if not hasattr(g, 'wh'):
                    d = g.n('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = (1, 1, 1, 1); g.put(d.inputs['Normal'], g.p.inputs['Normal'].links[0].from_socket if g.p.inputs['Normal'].links else None); g.wh = d.outputs[0]
                g.put(o, g.wh); continue
            if mode == 'col': g.put(g.em.inputs[0], g.col)
            elif mode == 'rough':
                c = g.n('ShaderNodeCombineColor'); g.put(c.inputs[0], g.rough); c.inputs[1].default_value = g.src.metal; c.inputs[2].default_value = g.src.kw.get('slot', 0) / 2; g.put(g.em.inputs[0], c.outputs[0])
            elif mode == 'emit':
                g.put(g.em.inputs[0], g.emit if g.emit is not None else (0, 0, 0)); g.em.inputs[1].default_value = g.src.glow
            elif mode == 'alpha': g.put(g.em.inputs[0], g.alpha if g.alpha is not None else (1, 1, 1))
            elif mode == 'mask': g.em.inputs[0].default_value = (1, 1, 1, 1)
            g.put(o, g.em.outputs[0])


def mesh(name, P, N, T, mi, mats, tuv=None, uv=None, col=None, coll=None):
    me = bpy.data.meshes.new(name); nv, nt = len(P), len(T)
    me.vertices.add(nv); me.vertices.foreach_set('co', np.asarray(P, np.float32).ravel())
    me.loops.add(nt * 3); me.loops.foreach_set('vertex_index', np.asarray(T, np.int32).ravel())
    me.polygons.add(nt); me.polygons.foreach_set('loop_start', np.arange(0, nt * 3, 3, dtype=np.int32))
    me.polygons.foreach_set('material_index', np.asarray(mi, np.int32)); me.polygons.foreach_set('use_smooth', np.ones(nt, bool))
    me.update(calc_edges=True)
    for m in mats: me.materials.append(m)
    L = np.asarray(T).ravel()
    for nm, a in (('uv', uv), ('tuv', tuv)):
        if a is not None: me.uv_layers.new(name=nm).data.foreach_set('uv', np.asarray(a, np.float32)[L].ravel())
    if uv is not None: me.uv_layers.active = me.uv_layers['uv']; me.uv_layers['uv'].active_render = True
    if col is not None:
        ca = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.hstack([col, np.ones((nv, 1))]).astype(np.float32).ravel())
    me.normals_split_custom_set_from_vertices(np.asarray(N, np.float32))
    o = bpy.data.objects.new(name, me); (coll or bpy.context.scene.collection).objects.link(o)
    return o


def gather(items):
    """items: (P, N, T, TUV, C, UV, mat) -> arrays"""
    names, P, N, T, TU, C, U, I = [], [], [], [], [], [], [], []; o = 0
    for p, n, t, tu, c, u, m in items:
        if m not in names: names.append(m)
        P.append(p); N.append(n); T.append(np.asarray(t) + o); TU.append(tu); C.append(c); U.append(u); I.append(np.full(len(t), names.index(m))); o += len(p)
    cat = np.concatenate
    return cat(P), cat(N), cat(T), cat(TU), cat(C), (cat(U) if U[0] is not None else None), cat(I), names


def hi_object(k, lib, group, coll=None, clear=True):
    items = [(p, n, t, tu, c, None, m) for (g, m), L in k.hi.items() if g == group and (clear or k.mats[m].clear is None) for p, n, t, tu, c in L]
    if not items: return None
    P, N, T, TU, C, _, I, names = gather(items)
    return mesh(f'hi{group}', P, N, T, I, [lib.g[m].m for m in names], TU, None, C, coll)


def lo_items(k, size, mask=1, pick=lambda c: True):
    return [(p, n, t, tu, c.tints if c.tints is not None and i == 0 else np.tile(c.tint, (len(p), 1)), atlas_uv(c, uv, size), c.mat.name)
            for c in k.charts if pick(c) for i, (lm, p, n, uv, t, tu) in enumerate(c.parts[:c.own]) if lm & mask]


def lo_object(k, lib, size, name, mask=1, pick=lambda c: True, coll=None, copies=False):
    items = lo_items(k, size, mask, pick)
    if copies: items = [(p, n, t, tu, np.tile(c.tint, (len(p), 1)), None, c.mat.name) for c in k.charts for lm, p, n, uv, t, tu in c.parts[c.own:] if lm & mask]
    if copies: items += [(p, n, t, tu, np.ones((len(p), 3)), None, m) for p, n, t, tu, m in k.ctx]
    if not items: return None
    P, N, T, TU, C, U, I, names = gather(items)
    return mesh(name, P, N, T, I, [lib.g[m].m for m in names], TU, U, C, coll)


_models = {}
def model(name):
    """Collection holding one CC0 model; 'id:part' keeps only nodes whose name contains `part`."""
    if name in _models: return _models[name]
    i, _, part = name.partition(':'); USED.add(i)
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=fetch.model(i))
    new = [o for o in bpy.data.objects if o not in before]; coll = bpy.data.collections.new(name)
    keep = [o for o in new if o.type == 'MESH' and (part in o.name if part else 'rust' not in o.name)]
    for o in keep:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
        for c in o.users_collection: c.objects.unlink(o)
        coll.objects.link(o)
    pts = np.array([o.matrix_world @ Vector(b) for o in keep for b in o.bound_box]); lo, hi = pts.min(0), pts.max(0)
    coll.instance_offset = ((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2])
    for o in new:
        if o not in keep: bpy.data.objects.remove(o)
    _models[name] = coll; return coll


def props(k, group, coll=None):
    out = []
    for name, M, g in k.inst:
        if g != group: continue
        o = bpy.data.objects.new(name, None); o.instance_type = 'COLLECTION'; o.instance_collection = model(name); o.matrix_world = Matrix(M.tolist())
        (coll or bpy.context.scene.collection).objects.link(o); out.append(o)
    return out


def add_lights(k, coll=None, scale=1.):
    out = []
    for i, L in enumerate(k.lights):
        d = bpy.data.lights.new(f'L{i}', L['kind']); d.energy = L['power'] * scale; d.color = L['color']
        if L['kind'] == 'AREA':
            w, h = L['dims'] or (L['size'], L['size']); d.shape = 'RECTANGLE'; d.size, d.size_y = w, h
        else: d.shadow_soft_size = L['size']
        if L['kind'] == 'SPOT': d.spot_size = math.radians(L['cone']); d.spot_blend = L['blend']
        o = bpy.data.objects.new(f'L{i}', d); o.location = L['p']
        if L['d'] is not None:
            z = -Vector(L['d']); x = Vector(L['x']); x = (x - z * x.dot(z)); x = x.normalized() if x.length > 1e-3 else z.orthogonal().normalized(); y = z.cross(x)
            o.rotation_euler = Matrix((x, y, z)).transposed().to_euler()
        o.visible_camera = False; o.visible_glossy = L['kind'] != 'AREA'
        (coll or bpy.context.scene.collection).objects.link(o); out.append(o)
    return out


def sky(color=(1, 1, 1), strength=1., hdri=None, rot=0.):
    w = bpy.context.scene.world; t = w.node_tree; t.nodes.clear()
    o = t.nodes.new('ShaderNodeOutputWorld'); b = t.nodes.new('ShaderNodeBackground'); t.links.new(b.outputs[0], o.inputs[0])
    b.inputs[0].default_value = (*color, 1); b.inputs[1].default_value = strength
    if hdri:
        e = t.nodes.new('ShaderNodeTexEnvironment'); e.image = image(fetch.hdri(hdri, '2k'))
        tc = t.nodes.new('ShaderNodeTexCoord'); mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value[2] = math.radians(rot)
        t.links.new(tc.outputs[0], mp.inputs[0]); t.links.new(mp.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], b.inputs[0])
    return b


def sun(direction, energy=3., color=(1, .96, .9), angle=1.5):
    d = bpy.data.lights.new('sun', 'SUN'); d.energy = energy; d.color = color; d.angle = math.radians(angle)
    o = bpy.data.objects.new('sun', d); o.rotation_euler = Vector(direction).to_track_quat('Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o); return o


def camera(pos, fwd, fov, w, h, ortho=None):
    sc = bpy.context.scene; c = bpy.data.cameras.new('cam'); c.sensor_fit = 'HORIZONTAL'; c.angle_x = math.radians(fov); c.clip_start = .1; c.clip_end = 3000
    if ortho: c.type = 'ORTHO'; c.ortho_scale = ortho
    o = bpy.data.objects.new('cam', c); o.location = pos; o.rotation_euler = Vector(fwd).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(o); sc.camera = o; sc.render.resolution_x, sc.render.resolution_y = w, h; sc.render.resolution_percentage = 100
    return o


def render(path, samples=32, exposure=0.):
    sc = bpy.context.scene; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.view_settings.exposure = exposure
    sc.render.filepath = path; sc.render.image_settings.file_format = 'PNG' if path.endswith('png') else 'JPEG'
    if path.endswith('jpg'): sc.render.image_settings.quality = 90
    bpy.ops.render.render(write_still=True)
