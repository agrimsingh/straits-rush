"""Build a cabin in Blender, bake its light with Cycles and capture reflection probes.

blender -b --python bake.py -- [--stock c951] --out DIR [--size 2048] [--samples 256] [--preview]
"""
import argparse, json, math, os, pickle, sys, time
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import stock
from materials import MATS, NAMES, linear, LAMP, SCREEN, SEAT
from pack import pack, flatten, reduce

ap = argparse.ArgumentParser()
ap.add_argument('--stock', default='c951')
ap.add_argument('--out', required=True)
ap.add_argument('--size', type=int, default=2048)
ap.add_argument('--samples', type=int, default=256)
ap.add_argument('--preview', nargs='?', const='abcdef')
ap.add_argument('--gpu', action='store_true', help='use a GPU; virtualised Metal devices can hang compiling kernels')
ap.add_argument('--probe', type=int, default=2048)
ap.add_argument('--quick', action='store_true')
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
os.makedirs(args.out, exist_ok=True)
ST, model = stock.load(args.stock)

# game -> Blender
G2B = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)
B = lambda p: Vector((G2B @ np.asarray(p, float)).tolist())

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
for kind in ('METAL', 'OPTIX', 'CUDA', 'HIP') if args.gpu else ():
    try:
        prefs.compute_device_type = kind; prefs.refresh_devices()
    except TypeError:
        continue
    if any(d.type == kind for d in prefs.devices):
        for d in prefs.devices: d.use = d.type == kind
        scene.cycles.device = 'GPU'; break
cy = scene.cycles
cy.max_bounces = 8; cy.diffuse_bounces = 6; cy.glossy_bounces = 3; cy.transparent_max_bounces = 4
cy.sample_clamp_indirect = 8
world = bpy.data.worlds.new('w'); scene.world = world
bg = world.node_tree.nodes['Background']
bg.inputs[0].default_value = (1, 0.98, 0.95, 1); bg.inputs[1].default_value = 0.6

mods = model.build()
charts = {}
for b in mods.values():
    for p in b.m.patches:
        if p.chart is not None: charts[id(p.chart)] = p.chart
dens = pack(charts.values(), args.size)
print('texels per metre', dens, flush=True)

# ---------------------------------------------------------------- materials
img = bpy.data.images.new('light', args.size, args.size, alpha=True, float_buffer=True)
img.generated_color = (0, 0, 0, 0)
mats = {}
SEAT_BAKE = (0.42, 0.42, 0.42)


def make_mat(name):
    c, r, metal, kind, e = MATS[name]
    m = bpy.data.materials.new(name)
    nt = m.node_tree; bs = nt.nodes['Principled BSDF']
    col = SEAT_BAKE if c == 0xffffff and kind != SCREEN else linear(c)
    if kind == SCREEN: col = (0.02, 0.03, 0.06)
    bs.inputs['Base Color'].default_value = (*col, 1)
    bs.inputs['Roughness'].default_value = max(r, 0.25)
    bs.inputs['Metallic'].default_value = 0
    if kind == SCREEN:
        bs.inputs['Emission Color'].default_value = (0.25, 0.4, 0.8, 1); bs.inputs['Emission Strength'].default_value = 0.4
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.nodes.active = t
    m.pass_index = 1 if name in ST.tinted else 0
    return m


for n in NAMES: mats[n] = make_mat(n)


def make_obj(name, F, sel, M=np.eye(4)):
    """Blender object from the triangles of F whose first vertex is in mask `sel`."""
    tri = F['tri'][sel[F['tri'][:, 0]]]
    used, inv = np.unique(tri, return_inverse=True)
    tri = inv.reshape(-1, 3)
    P = (F['pos'][used] @ M[:3, :3].T + M[:3, 3]) @ G2B.T
    N = (F['nrm'][used] @ M[:3, :3].T) @ G2B.T
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(P)); me.vertices.foreach_set('co', P.astype(np.float32).ravel())
    me.loops.add(tri.size); me.loops.foreach_set('vertex_index', tri.astype(np.int32).ravel())
    me.polygons.add(len(tri)); me.polygons.foreach_set('loop_start', np.arange(0, tri.size, 3, dtype=np.int32))
    me.update()
    ids = F['info'][used, 0][tri[:, 0]]
    present = sorted(set(ids.tolist()))
    for i in present: me.materials.append(mats[NAMES[i]])
    remap = {i: k for k, i in enumerate(present)}
    me.polygons.foreach_set('material_index', np.array([remap[i] for i in ids.tolist()], np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(tri), bool))
    uvl = me.uv_layers.new(name='lm')
    uvl.data.foreach_set('uv', F['lm'][used][tri.ravel()].astype(np.float32).ravel())
    me.normals_split_custom_set_from_vertices([tuple(v) for v in N.tolist()])
    me.update()
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    return ob, used


def place(x=0, z=0, turn=False):
    s = -1 if turn else 1
    return np.array([[s, 0, 0, x], [0, 1, 0, 0], [0, 0, s, z], [0, 0, 0, 1.]])


# Where each module sits while baking.
WHERE = {k: place(*ST.at(k)) for k in mods}

flat, objs = {}, {}
for k, b in mods.items():
    ps = b.m.patches
    F = flat[k] = flatten(ps, args.size)
    n = len(F['pos'])
    cast = np.zeros(n, bool)
    for p, (a, c) in zip(ps, F['spans']): cast[a:c] = p.cast
    mapped = F['info'][:, 3] == 0
    F['cast'] = cast
    if k in ST.far: F['far'] = reduce(ps, F['spans'])
    o = {}
    if (cast & mapped).any(): o['map'] = make_obj(k + '_map', F, cast & mapped, WHERE[k])
    if (cast & ~mapped).any(): o['vert'] = make_obj(k + '_vert', F, cast & ~mapped, WHERE[k])
    objs[k] = o


def twin(src, M, name):
    ob = src.copy(); ob.name = name; scene.collection.objects.link(ob)
    C = np.eye(4); C[:3, :3] = G2B
    ob.matrix_world = Matrix((C @ M @ np.linalg.inv(C)).tolist()) @ src.matrix_world
    return ob


# Fill the other doorways with copies of the leaves.
extra = []
for d in model.DOORS:
    for s in (1, -1):
        for k, o in (('leaf0', 1), ('leaf1', -1)):
            if s == 1 and d == 2.85: continue
            W0 = WHERE[k]; W1 = place(s * 1.52, d + s * o * 0.375, s < 0)
            for ob, _ in objs[k].values(): extra.append(twin(ob, W1 @ np.linalg.inv(W0), 'leafx'))


def blocker(name, c, size, col=(0.6, 0.6, 0.6)):
    bpy.ops.mesh.primitive_cube_add(location=B(c))
    ob = bpy.context.object; ob.name = name
    ob.scale = (size[0] / 2, size[2] / 2, size[1] / 2)
    m = bpy.data.materials.new(name)
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*col, 1)
    ob.data.materials.append(m)
    return ob


# Stand-in for the procedural cab front, and a lit continuation beyond the gangway.
blocker('cabfront', (0, 1.2, -model.CABF - 0.25), (3.2, 2.6, 0.1))
blocker('beyond', (0, 1.1, 16), (3.2, 2.6, 0.1), (0.5, 0.5, 0.5))
for s in (-1, 1):
    blocker('bw', (s * 1.5, 1.1, 13.7), (0.1, 2.4, 4.6))
blocker('bf', (0, -0.05, 13.7), (3, 0.1, 4.6), (0.3, 0.3, 0.3)); blocker('bc', (0, 2.33, 13.7), (3, 0.1, 4.6))


def light(c, half, power, M):
    L = bpy.data.lights.new('lamp', 'AREA'); L.shape = 'RECTANGLE'
    L.size, L.size_y = half[0] * 2, half[1] * 2
    L.energy = 260 * half[0] * half[1] * 4 * power
    L.color = ST.light
    ob = bpy.data.objects.new('lamp', L); scene.collection.objects.link(ob)
    ob.location = B(M[:3, :3] @ np.array(c) + M[:3, 3])
    return ob


for k, b in mods.items():
    for c, half, pw in b.lamps: light(c, half, pw, WHERE[k])
for s in (-1, 1): light((s * ST.lamp[0], ST.lamp[1], 13.5), (0.07, 1.8), 1.0, np.eye(4))


def show(k, on):
    for ob, _ in objs[k].values(): ob.hide_render = not on


for k in ST.hidden: show(k, False)
if args.preview and ST.swap: show(ST.swap[0], True)


def camera(loc, target, fov):
    cam = bpy.data.cameras.new('cam'); cam.sensor_fit = 'VERTICAL'; cam.angle_y = math.radians(fov); cam.clip_start = 0.02
    ob = bpy.data.objects.new('cam', cam); scene.collection.objects.link(ob)
    ob.location = B(loc)
    ob.rotation_euler = (B(target) - B(loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = ob
    return ob


def glow(on):
    for n in ST.glow:
        bs = mats[n].node_tree.nodes['Principled BSDF']
        bs.inputs['Emission Color'].default_value = (*ST.light, 1)
        bs.inputs['Emission Strength'].default_value = 12 if on else 0
        mats[n].cycles.emission_sampling = 'NONE'


def look(on):
    """Shaded appearance for previews and probes."""
    glow(on)
    for n, (c, r, metal, kind, e) in MATS.items():
        bs = mats[n].node_tree.nodes['Principled BSDF']
        bs.inputs['Metallic'].default_value = metal * 0.8 if on else 0
        bs.inputs['Roughness'].default_value = max(r, 0.3) if on else max(r, 0.25)


if args.preview:
    look(True)
    for n, t in ST.tinted.items():
        mats[n].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*ST.preview.get(t, ST.preview[1]), 1)
    cy.samples = 24; cy.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 800, 600
    scene.render.image_settings.file_format = 'JPEG'
    for k, (p, t, f) in ST.views.items():
        if k not in args.preview: continue
        camera(p, t, f)
        scene.render.filepath = os.path.join(args.out, f'prev_{k}.jpg')
        bpy.ops.render.render(write_still=True)
    sys.exit(0)


def select(obs):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in obs: ob.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def read_img():
    a = np.empty(args.size * args.size * 4, np.float32); img.pixels.foreach_get(a)
    return a.reshape(args.size, args.size, 4)


def clear_img():
    img.pixels.foreach_set(np.zeros(args.size * args.size * 4, np.float32))


bk = scene.render.bake
bk.margin = 0; bk.use_clear = False
main = [k for k in mods if k not in ST.hidden]
# The wall of the first insert closes the shell during the main bake.
plug = None
if ST.swap:
    F = flat[ST.swap[0]]
    plug, _ = make_obj('plug', F, F['cast'] & (F['info'][:, 3] == 0) & np.isin(F['info'][:, 0], [NAMES.index(n) for n in ('wall', 'brush')]))
maps = [objs[k]['map'][0] for k in main if 'map' in objs[k]]
# One object bakes far faster than many.
joined = [twin(o, np.eye(4), 'j') for o in maps]
for o in joined: o.data = o.data.copy()
for o in maps: o.hide_render = True; o.hide_set(True)
select(joined); bpy.ops.object.join(); J = bpy.context.object

t0 = time.time()
cy.samples = args.samples; cy.use_adaptive_sampling = False
bk.target = 'IMAGE_TEXTURES'
clear_img(); select([J])
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=0, use_clear=False)
light_img = read_img()
print('baked light', time.time() - t0, flush=True)
world.light_settings.distance = 0.6
cy.samples = max(8, args.samples // 4)
clear_img()
bpy.ops.object.bake(type='AO', margin=0, use_clear=False)
ao_img = read_img()
print('baked ao', time.time() - t0, flush=True)


def bake_verts(keys):
    bk.target = 'VERTEX_COLORS'
    for k in keys:
        if 'vert' not in objs[k]: continue
        ob, used = objs[k]['vert']
        me = ob.data
        ca = me.color_attributes.new('L', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = ca
        select([ob])
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, use_clear=True)
        a = np.empty(len(me.vertices) * 4, np.float32); me.color_attributes['L'].data.foreach_get('color', a)
        flat[k]['vl'] = np.zeros((len(flat[k]['pos']), 3), np.float32)
        flat[k]['vl'][used] = a.reshape(-1, 4)[:, :3]


cy.samples = max(16, args.samples)
bake_verts(main)
print('baked vertices', time.time() - t0, flush=True)

# Alternative inserts carry the surfaces they shade. Each is baked alone in the shell, so none leaves a shadow on the shared walls.
if ST.swap:
    bpy.data.objects.remove(J); bpy.data.objects.remove(plug)
    J = None
    for o in maps: o.hide_render = False; o.hide_set(False)


def present(k, on):
    """Baking ignores some visibility flags, so take modules out of the scene altogether."""
    for ob, _ in objs[k].values():
        ob.hide_render = False
        if on != (ob.name in scene.collection.objects):
            (scene.collection.objects.link if on else scene.collection.objects.unlink)(ob)


for k in ST.swap:
    present(k, True)
    if 'map' in objs[k]:
        bk.target = 'IMAGE_TEXTURES'; cy.samples = args.samples
        select([objs[k]['map'][0]])
        clear_img(); bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=0, use_clear=False)
        a = read_img(); light_img = np.where(a[..., 3:] > 0.5, a, light_img)
        cy.samples = max(8, args.samples // 4)
        clear_img(); bpy.ops.object.bake(type='AO', margin=0, use_clear=False)
        a = read_img(); ao_img = np.where(a[..., 3:] > 0.5, a, ao_img)
    cy.samples = max(16, args.samples)
    bake_verts([k])
    present(k, False)
    print('baked', k, time.time() - t0, flush=True)
for k in ST.swap:
    present(k, True); show(k, k == ST.swap[0])

# ---------------------------------------------------------------- reflection probes
look(True)
if J: J.hide_render = True
for o in maps: o.hide_render = False; o.hide_set(False)
# Continue the car past the cab end so probes see a full middle car.
for k in ST.mirror:
    for ob, _ in objs[k].values(): twin(ob, place(turn=True), 'endx')
    for c, half, pw in mods[k].lamps: light(c, half, pw, place(turn=True))
F = flat['core']
make_obj('screens', F, np.isin(F['info'][:, 0], [NAMES.index('screen')]))
show('cab', False)
bpy.data.objects['cabfront'].hide_render = True
for o in [o for o in scene.objects if o.name.split('.')[0] in ('beyond', 'bw', 'bf', 'bc')]: twin(o, place(turn=True), 'x')
for s in (-1, 1): light((s * ST.lamp[0], ST.lamp[1], -13.5), (0.07, 1.8), 1.0, np.eye(4))

PROBES = list(ST.probes)
# Fittings right beside a probe would smear across every reflection, so leave them out.
for k in ('core', 'end'):
    ob, used = objs[k]['vert']; ob.hide_render = True
    F = flat[k]; P = F['pos']
    near = np.zeros(len(P), bool)
    for p in PROBES:
        near |= (np.abs(P[:, 2] - p[2]) < 0.75) & (np.abs(P[:, 0]) < 0.95) & (P[:, 1] < 2.2)
    make_obj(k + '_far', F, F['cast'] & (F['info'][:, 3] > 0) & ~near, WHERE[k])
# Hanging displays would otherwise repeat in every bay.
ob, _ = objs['core']['map']; ob.hide_render = True
F = flat['core']; P = F['pos']
hung = stock.hung_mask(ST, P, F['info'][:, 0])
make_obj('core_far_map', F, F['cast'] & (F['info'][:, 3] == 0) & ~hung)
cam = camera((0, 0, 0), (0, 0, -1), 60)
cam.data.type = 'PANO'; cam.data.panorama_type = 'EQUIRECTANGULAR'
scene.render.resolution_x, scene.render.resolution_y = args.probe, args.probe // 2
scene.render.image_settings.file_format = 'OPEN_EXR'; scene.render.image_settings.color_depth = '32'
cy.samples = 16 if args.quick else 40; cy.use_denoising = True; cy.max_bounces = 4; cy.diffuse_bounces = 3; cy.glossy_bounces = 2


def render_to(path):
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path)
    w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)


probes = []
bg.inputs[1].default_value = 0.0
for i, p in enumerate(PROBES):
    cam.location = B(p)
    probes.append(render_to(os.path.join(args.out, f'probe{i}.exr')))
# Masks: red where seats take the car colour, green where the outside shows through.
for n, m in mats.items():
    nt = m.node_tree; out = nt.nodes['Material Output']
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs[0].default_value = (1, 0, 0, 1) if m.pass_index == 1 else (0, 0, 0, 1)
    nt.links.new(em.outputs[0], out.inputs[0])
for m in bpy.data.materials:
    if m.name not in mats:
        nt = m.node_tree; nt.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0, 0, 0, 1)
for o in scene.objects:
    if o.type == 'LIGHT': o.hide_render = True
bg.inputs[0].default_value = (0, 1, 0, 1); bg.inputs[1].default_value = 1
cy.samples = 16; cy.use_denoising = False; cy.max_bounces = 0
masks = []
for i, p in enumerate(PROBES):
    cam.location = B(p)
    masks.append(render_to(os.path.join(args.out, f'mask{i}.exr')))
print('probes', time.time() - t0, flush=True)

np.savez(os.path.join(args.out, 'bake.npz'), light=light_img, ao=ao_img[..., 0], probes=np.array(probes), masks=np.array(masks))
with open(os.path.join(args.out, 'mesh.pkl'), 'wb') as f:
    pickle.dump(dict(stock=ST.id, flat=flat, rects=[c.at for c in charts.values()], dens=dens, probes=PROBES,
                     glass={k: b.glass for k, b in mods.items()}), f)
print('done', flush=True)
