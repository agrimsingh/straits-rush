"""Small Blender modelling kit for furnished interiors. Axes: x right, y into the room, z up; metres."""
import json, math, os, random
from contextlib import contextmanager
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector, Euler

import fetch, finish
from fetch import HIGH

A = json.load(open(os.path.join(fetch.WORK, 'roomassets/assets.json')))
_mats, _models, SPEC = {}, {}, {}  # SPEC: arguments each material was made with


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear(); _models.clear(); SPEC.clear()


def _new(name):
    m = bpy.data.materials.new(name)
    if m.node_tree is None: m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes['Principled BSDF']


def _img(nodes, path, data=False):
    t = nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path, check_existing=True)
    if data: t.image.colorspace_settings.name = 'Non-Color'
    return t


def mat(col, rough=.5, metal=0., tex=None, con=1., coat=0., scale=1., bump=.6):
    key = (tuple(round(c, 3) for c in col), rough, metal, tex, con, coat, scale, bump)
    if key in _mats: return _mats[key]
    SPEC[f'm{len(_mats)}'] = (col, rough, metal, tex, con, coat, scale, bump)
    m, N, L, b = _new(f'm{len(_mats)}')
    plain = tex is None
    if HIGH:
        rough = finish.gloss(rough, metal, coat)
        if coat: bump = 0
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    if HIGH:
        if tex: con = min(1, con * 1.15)
        elif metal: tex, con, bump = 'metal', .35, 0
        elif rough >= .85: tex, con, bump = 'plaster', 1, .3
        else: tex, con, bump = 'wear', .6, 0
    if tex:
        tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping')
        s = 1 / (A['tex'][tex] * scale); mp.inputs['Scale'].default_value = (s, s, s)
        L.new(tc.outputs['Object'], mp.inputs[0])

        def T(k, data):
            p = f'{A["dir"]}/{tex}_{k}.jpg'
            if not os.path.exists(p): return None
            t = _img(N, p, data); t.projection = 'BOX'; t.projection_blend = .1
            L.new(mp.outputs[0], t.inputs[0]); return t
        c = T('c', False)
        mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[0].default_value = con
        mx.inputs[6].default_value = (.4, .4, .4, 1); L.new(c.outputs[0], mx.inputs[7])
        vm = N.new('ShaderNodeVectorMath'); vm.operation = 'MULTIPLY'; vm.inputs[1].default_value = [v / .4 for v in col]
        L.new(mx.outputs[2], vm.inputs[0]); L.new(vm.outputs[0], b.inputs['Base Color'])
        r = T('r', True); mr = N.new('ShaderNodeMapRange')
        sp = (.04 if coat else .2) if HIGH else .15
        mr.inputs[3].default_value = max(.02, rough - sp); mr.inputs[4].default_value = min(1, rough + sp)
        L.new(r.outputs[0], mr.inputs[0]); L.new(mr.outputs[0], b.inputs['Roughness'])
        if HIGH and tex not in ('fabric', 'leather', 'leaves', 'check', 'jacquard') and not (plain and not metal and max(col) - min(col) > .08):
            finish.apply(N, L, b, vm.outputs[0], mr.outputs[0], rough, metal, tex, _img)
        if HIGH and tex == 'fabric': b.inputs['Sheen Weight'].default_value = .2
        if bump:
            bm = N.new('ShaderNodeBump'); bm.inputs['Strength'].default_value = bump * .3; bm.inputs['Distance'].default_value = .004
            L.new(((T('h', True) if HIGH else None) or c).outputs[0], bm.inputs['Height']); L.new(bm.outputs[0], b.inputs['Normal'])
    _mats[key] = m
    return m


def emit(strength, col=(1, 1, 1), image=None):
    key = ('e', strength, col, image)
    if key in _mats: return _mats[key]
    m, N, L, b = _new(f'e{len(_mats)}')
    b.inputs['Base Color'].default_value = (.02, .02, .02, 1); b.inputs['Roughness'].default_value = .2
    if HIGH and image and image.startswith('screen'): strength *= .6
    b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = strength
    if image:
        t = _img(N, f'{A["dir"]}/{image}.png'); L.new(t.outputs[0], b.inputs['Emission Color'])
    _mats[key] = m
    return m


def sky(strength, col=(1, 1, 1), image=None):
    """Daylight seen through a window. Tagged so the kit rooms can darken it at night."""
    key = ('sky', strength, col, image)
    if key not in _mats:
        m = emit(strength, col, image).copy(); m['sky'] = 1; _mats[key] = m
    return _mats[key]


def picture(image, rough=.5):
    key = ('p', image)
    if key in _mats: return _mats[key]
    m, N, L, b = _new(f'p{len(_mats)}')
    t = _img(N, f'{A["dir"]}/{image}.png'); L.new(t.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    _mats[key] = m
    return m


def glass(tint=(.9, .95, .95)):
    key = ('g', tint)
    if key in _mats: return _mats[key]
    m, N, L, b = _new('glass')
    # thin architectural glazing: transparent plus a fresnel reflection, lets light through
    out = N['Material Output']
    tr = N.new('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value = (*tint, 1)
    gl = N.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = .03
    fr = N.new('ShaderNodeLayerWeight'); fr.inputs[0].default_value = .15
    mx = N.new('ShaderNodeMixShader')
    L.new(fr.outputs['Fresnel'], mx.inputs[0]); L.new(tr.outputs[0], mx.inputs[1]); L.new(gl.outputs[0], mx.inputs[2])
    L.new(mx.outputs[0], out.inputs[0])
    _mats[key] = m
    return m


def _bevel_box(sx, sy, sz, r):
    """Unit-centred box with one chamfer, as (verts, faces)."""
    h = np.array([sx, sy, sz]) / 2
    r = min(r, h.min() * .8)
    if r < .002:
        v = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]) * h
        return v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return _round_box(h, r)


_cache = {}


def _round_box(h, r):
    key = (round(h[0], 3), round(h[1], 3), round(h[2], 3), round(r, 3))
    if key in _cache: return _cache[key]
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2)
    bmesh.ops.scale(bm, vec=Vector(h), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=(5 if HIGH else 3) if r > .03 else (2 if HIGH else 1), profile=.5, affect='EDGES')
    v = np.array([p.co[:] for p in bm.verts]); f = [tuple(p.index for p in q.verts) for q in bm.faces]
    bm.free(); _cache[key] = (v, f)
    return v, f


class Scene:
    def __init__(s, W, H, D, seed):
        s.W, s.H, s.D = W, H, D
        s.rng = random.Random(seed); s.extra = random.Random(seed + '+')
        s.parts = {}; s.xf = Matrix.Identity(4); s.objs = []

    def u(s, a, b): return s.rng.uniform(a, b)
    def pick(s, l): return s.rng.choice(l)
    def chance(s, p): return s.rng.random() < p

    @contextmanager
    def at(s, x, y, z=0, rot=0, tilt=0, roll=0):
        """Local frame. rot in degrees about z; local -y is the front of an object."""
        old = s.xf
        s.xf = old @ Matrix.Translation((x, y, z)) @ Euler((math.radians(tilt), math.radians(roll), math.radians(rot)), 'XYZ').to_matrix().to_4x4()
        try: yield
        finally: s.xf = old

    def add(s, m, v, f, smooth=False):
        M = np.array(s.xf)
        v = np.asarray(v, float) @ M[:3, :3].T + M[:3, 3]
        p = s.parts.setdefault((m.name, smooth), [[], [], 0])
        p[0].append(v); p[1].extend(tuple(i + p[2] for i in q) for q in f); p[2] += len(v)

    def box(s, x, y, z, sx, sy, sz, m, r=.008):
        """Box centred at x, y with its base at z."""
        if HIGH and r < .004 and min(sx, sy, sz) > .025 and max(sx, sy, sz) > .15: r = .004  # no razor edges
        v, f = _bevel_box(sx, sy, sz, r)
        s.add(m, v + [x, y, z + sz / 2], f, r > .03)

    def span(s, x0, y0, z0, x1, y1, z1, m, r=.006):
        s.box((x0 + x1) / 2, (y0 + y1) / 2, z0, abs(x1 - x0), abs(y1 - y0), abs(z1 - z0), m, r)

    def lathe(s, x, y, z, prof, m, n=20, cap=True):
        """Revolved profile [(radius, height), ...]."""
        if HIGH: n = max(n, 12) * 3 // 2
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        v = np.concatenate([np.stack([x + r * np.cos(a), y + r * np.sin(a), np.full(n, z + h)], 1) for r, h in prof])
        f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(prof) - 1) for i in range(n)]
        s.add(m, v, f, True)
        if cap:
            k = (len(prof) - 1) * n
            s.add(m, v, [tuple(range(n - 1, -1, -1)), tuple(range(k, k + n))])

    def cyl(s, x, y, z, r, h, m, r2=None, n=20):
        s.lathe(x, y, z, [(r, 0), (r if r2 is None else r2, h)], m, n)

    def ball(s, x, y, z, r, m, sq=1.):
        t = np.linspace(-1.5, 1.5, 16 if HIGH else 10)
        s.lathe(x, y, z, [(r * math.cos(q), r * sq * math.sin(q)) for q in t], m, 16)

    def blob(s, x, y, z, rx, ry, rz, m, n=14):
        """Ellipsoid centred at x, y, z."""
        old = s.xf
        s.xf = old @ Matrix.Translation((x, y, z)) @ Matrix.Diagonal((rx, ry, rz, 1))
        s.lathe(0, 0, 0, [(math.cos(q), math.sin(q)) for q in np.linspace(-1.52, 1.52, 14 if HIGH else 9)], m, n); s.xf = old

    def rod(s, p, q, r, m, n=8):
        p, q = Vector(p), Vector(q); d = q - p
        old = s.xf
        s.xf = old @ Matrix.Translation(p) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        s.cyl(0, 0, 0, r, d.length, m, n=n); s.xf = old

    def quad(s, x, y, z, w, h, m, rot=0):
        """Textured rectangle facing -y, centred at x, y, z."""
        me = bpy.data.meshes.new('q')
        me.from_pydata([(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)], [], [(0, 1, 2, 3)])
        uv = me.uv_layers.new()
        for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]): uv.data[i].uv = c
        me.materials.append(m)
        o = bpy.data.objects.new('q', me); bpy.context.scene.collection.objects.link(o)
        o.matrix_world = s.xf @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')

    def prop(s, name, x, y, z=0, rot=0, h=None, k=1.):
        """Instance a CC0 model with its base centred at x, y, z."""
        if name not in _models: _models[name] = _load(name)
        col, size = _models[name]
        if h: k = h / size.z
        o = bpy.data.objects.new(name, None); o.instance_type = 'COLLECTION'; o.instance_collection = col
        bpy.context.scene.collection.objects.link(o)
        o.matrix_world = s.xf @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z') @ Matrix.Scale(k, 4)

    def light(s, x, y, z, power, sx=.5, sy=None, col=(1, 1, 1), aim=(0, 0, -1), spot=None):
        L = bpy.data.lights.new('l', 'SPOT' if spot else 'AREA'); L.energy = power; L.color = col
        if spot: L.spot_size = math.radians(spot); L.spot_blend = .6; L.shadow_soft_size = sx
        else: L.shape = 'RECTANGLE'; L.size = sx; L.size_y = sy or sx
        o = bpy.data.objects.new('l', L); bpy.context.scene.collection.objects.link(o)
        o.matrix_world = s.xf @ Matrix.Translation((x, y, z)) @ Vector(aim).to_track_quat('-Z', 'Y').to_matrix().to_4x4()
        o.visible_camera = False
        return o

    def flush(s):
        for (mn, sm), (vs, fs, _) in s.parts.items():
            me = bpy.data.meshes.new(mn); me.from_pydata(np.concatenate(vs).tolist(), [], fs)
            me.materials.append(bpy.data.materials[mn])
            if sm:
                me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(50))
            o = bpy.data.objects.new(mn, me); bpy.context.scene.collection.objects.link(o)
        s.parts = {}


def _load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=A['models'][name])
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    meshes = [o for o in new if o.type == 'MESH']
    if name in ('pachira_aquatica_01', 'calathea_orbifolia_01'):  # a row of variants; keep the tallest
        keep = max(meshes, key=lambda o: o.dimensions.z)
        for o in meshes:
            if o is not keep and abs(o.matrix_world.translation.x - keep.matrix_world.translation.x) > .3: o.hide_render = True
        meshes = [o for o in meshes if not o.hide_render]
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
    col = bpy.data.collections.new(name)
    for o in new:
        for c in list(o.users_collection): c.objects.unlink(o)
        col.objects.link(o)
    col.instance_offset = ((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)
    return col, hi - lo


def render(s, path, res=512, samples=64):
    s.flush()
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('c'); cam.sensor_fit = 'HORIZONTAL'; cam.sensor_width = 36
    cam.lens = 36 * s.D / s.W; cam.clip_start = s.D * .98; cam.clip_end = 200
    o = bpy.data.objects.new('c', cam); sc.collection.objects.link(o); sc.camera = o
    o.location = (s.W / 2, -s.D, s.H / 2); o.rotation_euler = (math.pi / 2, 0, 0)
    w = bpy.data.worlds.new('w'); sc.world = w
    if w.node_tree is None: w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[1].default_value = 0
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for t in filter(None, os.environ.get('HERO_GPU', '').split(',')):  # Metal stalls on virtual GPUs
        try:
            prefs.compute_device_type = t; prefs.refresh_devices()
        except TypeError: continue
        g = [d for d in prefs.devices if d.type == t]
        if g:
            for d in g: d.use = True
            sc.cycles.device = 'GPU'; break
    c = sc.cycles
    c.samples = samples; c.use_adaptive_sampling = True; c.adaptive_threshold = .03; c.use_denoising = True
    c.max_bounces = 6; c.diffuse_bounces = 4; c.glossy_bounces = 3; c.transparent_max_bounces = 8
    c.sample_clamp_indirect = 6; c.caustics_reflective = c.caustics_refractive = False
    sc.render.resolution_x = int(res * s.W / s.H) // 2 * 2; sc.render.resolution_y = res; sc.render.resolution_percentage = 100
    if HIGH:  # render straight into the square layer, stretching pixels to the room's aspect
        sc.render.resolution_x = res; sc.render.pixel_aspect_x = s.W / s.H; sc.render.pixel_aspect_y = 1
        c.adaptive_threshold = .04; c.diffuse_bounces = 5; c.glossy_bounces = 4
    sc.render.image_settings.file_format = 'HDR'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
