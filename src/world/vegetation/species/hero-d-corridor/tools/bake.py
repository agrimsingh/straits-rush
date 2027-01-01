"""Model leaf clusters and bake them with Cycles into one atlas layout.
blender -b --factory-startup -P bake.py -- <workdir>
Writes <workdir>/bake/{albedo,normal,ao,trans}.npy (float, bottom-up) and cells.json."""
import json, math, os, sys, time
import bpy
import numpy as np
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import foliage
from foliage import Geo, frame, sprig, stem, tuft

W = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
OUT = f'{W}/bake'; os.makedirs(OUT, exist_ok=True)
GRID, CELL, PAD = 8, 256, 10
# Both species share one 2048 atlas. Per species: (class, count, cell span in grid units, clump radius m,
# plumes, shoots per plume, leaf scale, view elevation deg, droop, height ratio). 'fine' rows are sprigs:
# the radius and plume columns give the number of branchlets and side shoots.
CLASSES = {
    'hopea': [('fine', 2, 2, 2, 2, 0, 1.0, 45, 0, 1), ('mid', 3, 2, 0.34, 5, 7, 1.0, 10, 0.6, 1.05),
              ('far', 2, 2, 0.62, 9, 12, 1.25, 8, 0.55, 0.95), ('vfar', 4, 1, 1.3, 12, 22, 1.9, 8, 0.5, 1.0)],
    'sterculia': [('fine', 2, 2, 1, 2, 0, 1.0, 45, 0, 1), ('mid', 3, 2, 0.3, 5, 4, 1.0, 10, 0.35, 0.8),
                  ('far', 2, 2, 0.55, 9, 6, 1.15, 8, 0.35, 0.8), ('vfar', 4, 1, 1.2, 12, 12, 1.8, 8, 0.35, 0.85)],
}


def cluster(rng, n, per, scale, idx):
    # A few branchlets on one forking twig, overlapping a little with gaps between their tips.
    g = Geo()
    for i in range(n):
        s = Geo()
        sprig(s, per, foliage.SP['shoot'], rng, scale, young=0.4 if (idx + i) % 3 == 1 else 0)
        a = (i - (n - 1) / 2) * 0.7 + rng.uniform(-0.2, 0.2)
        B = frame([math.sin(a), math.cos(a), rng.uniform(-0.3, 0.5)], rng.normal(0, 0.25, 3) + [0, 0, 1])
        o = B[1] * rng.uniform(0.02, 0.06) + [0, 0, rng.normal(0, 0.06)]
        stem(g, [[0, 0, 0], o], 0.006, 0.0045, foliage.SP['twig'])
        v, f, uv, c = s.arrays()
        g.add(v @ B + o, f, uv, c); g.leaves += s.leaves; g.area += s.area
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
rows = sorted(((sp, *c) for sp, cs in CLASSES.items() for c in cs), key=lambda c: -c[3])
for sp, name, count, span, n, per, each, scale, elev, droop, tall in rows:
    foliage.use(sp)
    for i in range(count):
        # Camera looks from -Y side, raised by `elev`. Rotate so the view axis becomes +Z.
        e = math.radians(elev + rng.uniform(-6, 6))
        zc = np.array([0, -math.cos(e), math.sin(e)]); xc = np.array([1.0, 0, 0]); yc = np.cross(zc, xc)
        if name == 'fine': g = cluster(rng, n, per, scale, i)
        else: g = tuft(Geo(), n, per, each, rng, scale, zc, droop=droop + rng.uniform(-0.1, 0.1), tall=tall, coarse=2 if scale > 1.6 else 1)
        v, f, uv, col = g.arrays()
        v = v @ np.stack([xc, yc, zc], 1)
        # Frame everything, so no stalk is cut away from the leaves it carries.
        lo, hi = v[:, :2].min(0), v[:, :2].max(0)
        ext = (hi - lo) * 1.02; c = (hi + lo) / 2
        inner = (CELL * span - 2 * PAD) / (CELL * span)
        # Stretch to fill the cell; sizeM restores the aspect.
        q = (v[:, :2] - c) / ext
        q = np.clip(q, -0.5, 0.5) * inner * span
        s = inner * span / ext.mean()
        gx, gy = place(span)
        w = np.column_stack([q + [gx + span / 2, gy + span / 2], (v[:, 2] - v[:, 2].mean()) * s * 0.6])
        V.append(w); F.append(f + nv); UV.append(uv); COL.append(col); nv += len(v)
        cells.append({'id': f'{sp}-{name}{i}', 'sp': sp, 'cls': name, 'slot': [gx, gy], 'span': span, 'sizeM': [float(ext[0] / inner), float(ext[1] / inner)], 'leaves': g.leaves, 'area': g.area})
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
