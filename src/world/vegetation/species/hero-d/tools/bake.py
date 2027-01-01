"""Model leaf clusters and bake them with Cycles into one atlas layout.
blender -b --factory-startup -P bake.py -- <workdir>
Writes <workdir>/bake/{albedo,normal,ao,trans}.npy (float, bottom-up) and cells.json."""
import json, math, os, sys, time
import bpy
import numpy as np
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from foliage import Geo, fern, flower, frame, nrm, shoot, sprig, stem

W = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
OUT = f'{W}/bake'; os.makedirs(OUT, exist_ok=True)
GRID, CELL, PAD = 8, 256, 10
LEAF = 0.26

# class: (count, cell span in grid units, shoots, leaves per shoot, leaflet scale, view elevation deg, kind)
# Near sprigs get 512 px cells: every hero atlas shares one 2048 size, so texel density comes from cell size.
CLASSES = [
    ('fine', 6, 2, 1, 5, 1.15, 72, 'top'),
    ('fineside', 2, 2, 2, 4, 1.15, 38, 'side'),
    ('bloom', 1, 2, 1, 5, 1.15, 72, 'bloom'),
    ('mid', 2, 2, 4, 4, 1.4, 68, 'top'),
    ('midside', 1, 2, 5, 4, 1.4, 35, 'side'),
    ('far', 5, 1, 14, 4, 2.1, 65, 'top'),
    ('farside', 4, 1, 16, 4, 2.1, 32, 'side'),
    ('vfar', 3, 1, 70, 4, 2.8, 60, 'top'),
    ('vfarside', 2, 1, 70, 4, 2.8, 30, 'side'),
    ('fern', 2, 1, 1, 1, 1.0, 50, 'fern'),
]


def cluster(rng, n, per, scale, kind):
    g = Geo(); coarse = scale > 2
    if kind == 'fern':
        for i in range(7):
            a = (i - 3) * 0.45
            fern(g, [0, 0, 0], [math.sin(a), math.cos(a), 0.3], 0.6 * rng.uniform(0.8, 1.1), rng)
        return g
    if n == 1:
        pts = sprig(g, per + int(rng.integers(-1, 2)), LEAF, rng, scale, young=0.6 if rng.random() < 0.4 else 0)
        if kind == 'bloom':
            for k in (3, 5): flower(g, pts[k] + [rng.normal(0, 0.06), 0.05, 0.12], rng, 0.035)
        return g
    if n <= 6:
        # A few sprigs on one forking twig, with gaps between them.
        side = kind == 'side'
        for i in range(n):
            s = Geo()
            sprig(s, per, LEAF, rng, scale, young=0.6 if rng.random() < 0.2 else 0)
            a = (i - (n - 1) / 2) * (2.4 / n) + rng.uniform(-0.25, 0.25)
            el = rng.uniform(-0.3, 0.5) if side else rng.uniform(-0.15, 0.2)
            B = frame([math.sin(a), math.cos(a), el], rng.normal(0, 0.25, 3) + [0, 0, 1])
            o = B[1] * rng.uniform(0.0, 0.25 if n > 2 else 0.08) + [0, 0, rng.normal(0, 0.12 if side else 0.05)]
            if n > 2: stem(g, [[0, -0.05, 0], o], 0.006, 0.004, (0.42, 0.4, 0.3, 0.1))
            v, f, uv, c = s.arrays()
            g.add(v @ B + o, f, uv, c); g.leaves += s.leaves; g.area += s.area
        return g
    R = 0.17 * math.sqrt(n)
    # Shoots gather into a few sub-clumps so large clusters keep an irregular outline.
    k = max(2, n // 6)
    sub = rng.normal(0, R * 0.42, (k, 3)) * [1, 1, 0.35]
    rs = R / math.sqrt(k) * 1.1
    for i in range(n):
        c = sub[i % k]
        a = rng.uniform(0, 6.283)
        r = rs * math.sqrt(rng.uniform(0.1, 1))
        p = c + np.array([math.cos(a) * r, math.sin(a) * r, (1 - (r / rs) ** 2) * rs * 0.4 + rng.normal(0, 0.04 + rs * 0.12)])
        d = nrm([math.cos(a) * r / rs, math.sin(a) * r / rs + 0.1, 0.3])
        shoot(g, p, d, per, LEAF, rng, scale, coarse, young=0.6 if rng.random() < 0.15 else 0, spread=1.5)
    return g


rng = np.random.default_rng(7)
V, F, UV, COL, cells, nv = [], [], [], [], [], 0
used = np.zeros((GRID, GRID), bool)
def place(s):
    for gy in range(GRID - s + 1):
        for gx in range(GRID - s + 1):
            if not used[gy:gy + s, gx:gx + s].any():
                used[gy:gy + s, gx:gx + s] = True; return gx, gy
    raise SystemExit('atlas full')
for name, count, span, n, per, scale, elev, kind in CLASSES:
    for i in range(count):
        g = cluster(rng, n, per, scale, kind)
        v, f, uv, col = g.arrays()
        # Camera looks from -Y side, raised by `elev`. Rotate so the view axis becomes +Z.
        e = math.radians(elev + rng.uniform(-6, 6))
        zc = np.array([0, -math.cos(e), math.sin(e)]); xc = np.array([1.0, 0, 0]); yc = np.cross(zc, xc)
        v = v @ np.stack([xc, yc, zc], 1)
        lo, hi = np.percentile(v[:, :2], [0.1, 99.9], axis=0)
        # Drop whole triangles outside the frame so nothing smears along the edge.
        inside = ((v[:, :2] >= lo) & (v[:, :2] <= hi)).all(1)
        f = f[inside[f].all(1)]
        ext = (hi - lo) * 1.02; c = (hi + lo) / 2
        inner = (CELL * span - 2 * PAD) / (CELL * span)
        # Stretch to fill the cell; sizeM restores the aspect.
        q = (v[:, :2] - c) / ext
        q = np.clip(q, -0.5, 0.5) * inner * span
        s = inner * span / ext.mean()
        gx, gy = place(span)
        w = np.column_stack([q + [gx + span / 2, gy + span / 2], (v[:, 2] - v[:, 2].mean()) * s * 0.6])
        V.append(w); F.append(f + nv); UV.append(uv); COL.append(col); nv += len(v)
        cells.append({'id': f'{name}{i}', 'cls': name, 'slot': [gx, gy], 'span': span, 'sizeM': [float(ext[0] / inner), float(ext[1] / inner)], 'leaves': g.leaves, 'area': g.area})
V, F, UV, COL = map(np.concatenate, (V, F, UV, COL))
print('bake tris', len(F), flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
me = bpy.data.meshes.new('atlas')
me.vertices.add(len(V)); me.vertices.foreach_set('co', V.astype(np.float32).ravel())
me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.astype(np.int32).ravel())
me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, 3, dtype=np.int32))
me.update(calc_edges=True)
me.uv_layers.new(name='uv').data.foreach_set('uv', UV[F.ravel()].astype(np.float32).ravel())
at = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', COL.astype(np.float32).ravel())
ob = bpy.data.objects.new('atlas', me); sc.collection.objects.link(ob)

mat = bpy.data.materials.new('leaf'); mat.use_nodes = True; me.materials.append(mat)
nt = mat.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
def math_(op, a, b=None, c=None):
    m = N('ShaderNodeMath'); m.operation = op
    for i, x in enumerate((a, b, c)):
        if x is None: continue
        if isinstance(x, (int, float)): m.inputs[i].default_value = x
        else: L(x, m.inputs[i])
    return m.outputs[0]
def vmath(op, a, b):
    m = N('ShaderNodeVectorMath'); m.operation = op
    for i, x in enumerate((a, b)):
        if isinstance(x, tuple): m.inputs[i].default_value = x
        else: L(x, m.inputs[i])
    return m.outputs[0]
ta = N('ShaderNodeTexImage'); ta.image = bpy.data.images.load(f'{W}/leaflet.png')
tn = N('ShaderNodeTexImage'); tn.image = bpy.data.images.load(f'{W}/leaflet.n.png'); tn.image.colorspace_settings.name = 'Non-Color'
vc = N('ShaderNodeVertexColor'); vc.layer_name = 'tint'
sep = N('ShaderNodeSeparateColor'); L(tn.outputs[0], sep.inputs[0])
geo = N('ShaderNodeNewGeometry')
# Albedo: scan x per-leaflet tint.
alb = vmath('MULTIPLY', ta.outputs[0], vc.outputs[0])
# Normal: geometry normal (Cycles already faces it to the camera) perturbed by the scan.
pert = N('ShaderNodeCombineXYZ')
L(math_('MULTIPLY_ADD', sep.outputs[0], 0.8, -0.4), pert.inputs[0]); L(math_('MULTIPLY_ADD', sep.outputs[1], 0.8, -0.4), pert.inputs[1])
nn = N('ShaderNodeVectorMath'); nn.operation = 'NORMALIZE'; L(vmath('ADD', geo.outputs['Normal'], pert.outputs[0]), nn.inputs[0])
nor = vmath('MULTIPLY_ADD', nn.outputs[0], (0.5, 0.5, 0.5)); nor.node.inputs[2].default_value = (0.5, 0.5, 0.5)
# Occlusion at two radii.
ao1 = N('ShaderNodeAmbientOcclusion'); ao1.samples = 8; ao1.inputs['Distance'].default_value = 0.08
ao2 = N('ShaderNodeAmbientOcclusion'); ao2.samples = 8; ao2.inputs['Distance'].default_value = 0.3
aoc = N('ShaderNodeCombineXYZ'); L(ao1.outputs['AO'], aoc.inputs[0]); L(ao2.outputs['AO'], aoc.inputs[1])
gz = N('ShaderNodeSeparateXYZ'); L(geo.outputs['Position'], gz.inputs[0]); L(math_('MULTIPLY_ADD', gz.outputs[2], 1.0, 0.5), aoc.inputs[2])
# Translucency: scanned scattering x leaflet scale, reduced where leaves stack in front of the light.
tr = math_('MULTIPLY', sep.outputs[2], vc.outputs[1])
em = N('ShaderNodeEmission'); out = N('ShaderNodeOutputMaterial'); L(em.outputs[0], out.inputs[0])

cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = GRID
co = bpy.data.objects.new('c', cam); co.location = (GRID / 2, GRID / 2, 10); sc.collection.objects.link(co); sc.camera = co
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
sc.cycles.max_bounces = 0; sc.cycles.filter_width = 1.0; sc.render.film_transparent = True
R = GRID * CELL; sc.render.resolution_x = sc.render.resolution_y = R; sc.render.resolution_percentage = 100
sc.view_settings.view_transform = 'Raw'
sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '16'; sc.render.image_settings.color_mode = 'RGBA'
for name, sock, spp in (('albedo', alb, 16), ('normal', nor, 8), ('trans', tr, 6), ('ao', aoc.outputs[0], 8)):
    t = time.time()
    L(sock, em.inputs[0]); sc.cycles.samples = spp
    sc.render.filepath = f'{OUT}/{name}.exr'
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath)
    px = np.empty(R * R * 4, np.float32); im.pixels.foreach_get(px)
    np.save(f'{OUT}/{name}.npy', px.reshape(R, R, 4).astype(np.float16))
    print('pass', name, round(time.time() - t, 1), flush=True)
json.dump({'grid': GRID, 'cell': CELL, 'cells': cells}, open(f'{OUT}/cells.json', 'w'))
