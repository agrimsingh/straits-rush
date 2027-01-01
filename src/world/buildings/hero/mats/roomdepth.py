"""Geometry passes for every kit room, from the same camera as the colour renders.
blender -b --python roomdepth.py -- <outDir> <res> [name ...]
Writes <name>.npy with channels: depth into the room (0 at the opening, 1 at its nominal back), daylight window mask,
ambient occlusion, gloss (1 polished, 0 matte) and a per-material value in 0..1."""
import math, os, sys, time, zlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import kit, dress, trades, roomfix
from roomdefs import SHAPES


def flat(name, g, b, D=0., ao=0.):
    """Emission carrying depth (D), occlusion (ao) or 1 in red, and constants in green and blue."""
    m = bpy.data.materials.new(name)
    if m.node_tree is None: m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial'); em = N.new('ShaderNodeEmission')
    comb = N.new('ShaderNodeCombineXYZ')
    comb.inputs[0].default_value = 1.; comb.inputs[1].default_value = g; comb.inputs[2].default_value = b
    if ao:
        o = N.new('ShaderNodeAmbientOcclusion'); o.samples = 8; o.inputs['Distance'].default_value = ao
        L.new(o.outputs['AO'], comb.inputs[0])
    elif D:
        geo = N.new('ShaderNodeNewGeometry'); sep = N.new('ShaderNodeSeparateXYZ')
        mul = N.new('ShaderNodeMath'); mul.operation = 'MULTIPLY_ADD'; mul.inputs[1].default_value = 1 / D; mul.inputs[2].default_value = .1
        L.new(geo.outputs['Position'], sep.inputs[0]); L.new(sep.outputs[1], mul.inputs[0]); L.new(mul.outputs[0], comb.inputs[0])
    L.new(comb.outputs[0], em.inputs[0]); L.new(em.outputs[0], out.inputs[0])
    return m


def grab(tmp, res):
    bpy.context.scene.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(tmp); px = np.empty(res * res * 4, np.float32); im.pixels.foreach_get(px)
    bpy.data.images.remove(im); os.remove(tmp)
    return px.reshape(res, res, 4)[::-1, :, :3].copy()


def shoot(s, path, res):
    s.flush()
    sc = bpy.context.scene
    solid, sky = flat('depth', 0., 0., D=s.D), flat('depth-sky', 1., 0., D=s.D)
    clear = {g.name for k, g in kit._mats.items() if k[0] == 'g'}
    lit = {g.name for k, g in kit._mats.items() if k[0] in ('e', 'sky')}
    reach = .7 if s.H < 4 else 1.1
    surf, plain, glow = {}, flat('surf', .1, .5, ao=reach), flat('sglow', 0., .5)
    for name, (col, rough, metal, tex, con, coat, scale, bump) in kit.SPEC.items():
        gloss = 1. if coat else .8 if metal > .5 else max(0., 1 - rough / .8) * .7
        surf[name] = flat('s' + name, gloss, (zlib.crc32(repr((col, tex, rough)).encode()) % 997) / 997, ao=reach)
    meshes = {}
    for o in list(bpy.data.objects):
        if o.type == 'LIGHT': o.hide_render = True
        if o.type != 'MESH': continue
        ms = o.data.materials
        if any(m and m.name in clear for m in ms):
            o.hide_render = True; continue
        if o.data.name in meshes: continue
        if not len(ms): ms.append(None)
        meshes[o.data.name] = (o.data, [m.name if m else '' for m in ms])
        for i, m in enumerate(ms): ms[i] = sky if m and m.get('sky') else solid
    cam = bpy.data.cameras.new('c'); cam.sensor_fit = 'HORIZONTAL'; cam.sensor_width = 36
    cam.lens = 36 * s.D / s.W; cam.clip_start = s.D * .98; cam.clip_end = 200
    o = bpy.data.objects.new('c', cam); sc.collection.objects.link(o); sc.camera = o
    o.location = (s.W / 2, -s.D, s.H / 2); o.rotation_euler = (math.pi / 2, 0, 0)
    w = bpy.data.worlds.new('w'); sc.world = w
    if w.node_tree is None: w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[1].default_value = 0
    sc.render.engine = 'CYCLES'; c = sc.cycles
    c.samples = 4; c.use_adaptive_sampling = False; c.use_denoising = False; c.max_bounces = 0; c.filter_width = .5
    sc.render.resolution_x = sc.render.resolution_y = res; sc.render.resolution_percentage = 100
    sc.render.pixel_aspect_x = s.W / s.H; sc.render.pixel_aspect_y = 1
    sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '32'
    a = grab(path + '.exr', res)
    a[..., 0] = np.where(a[..., 0] <= 0, 2., a[..., 0] - .1)
    for me, own in meshes.values():
        for i, n in enumerate(own): me.materials[i] = glow if n in lit else surf.get(n, plain)
    b = grab(path + '.exr', res)
    np.save(path, np.concatenate([a[..., :2], b], -1).astype(np.float16))


if __name__ == '__main__':
    dress.install(); roomfix.install()
    args = sys.argv[sys.argv.index('--') + 1:]
    out, res = args[0], int(args[1]); os.makedirs(out, exist_ok=True)
    S = trades.sizes(); ids = list(S)
    for i, name in enumerate(ids):
        p = f'{out}/{name}.npy'
        if (args[2:] and name not in args[2:]) or (not args[2:] and os.path.exists(p)): continue
        t0 = time.time(); kit.reset()
        if i < 48:
            kind, v = list(SHAPES)[i // 4], i % 4
            s = kit.Scene(*SHAPES[kind], f'{kind}{v}'); s.kind, s.v = kind, v; roomfix.build(s, i, name)
        else:
            s = kit.Scene(*S[name], name); s.kind, s.v = name, 0; roomfix.build(s, i, name)
        shoot(s, p, res)
        print(f'ROOM {name} {time.time() - t0:.1f}s', flush=True)
