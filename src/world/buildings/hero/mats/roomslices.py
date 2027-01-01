"""Splits each kit room into depth layers and renders what stands behind its free-standing furniture.
blender -b --python roomslices.py -- <outDir> <res> <samples> [name ...]
Writes <name>_back.hdr (the room without its furniture layers), <name>_l.hdr and <name>_r.hdr (each side wall seen
square on, front of the room at the left), <name>_mask.npy (coverage of the near and far furniture layers and the
window mask behind them), <name>_side.npy (window masks of both side walls) and <name>.json (layer depths and lamps).
Rooms whose layout roomfix.py changes also get <name>.hdr."""
import json, math, os, sys, time
from contextlib import contextmanager
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import kit, dress, trades, roomfix
from roomdefs import SHAPES

S = kit.Scene
_at, _add, _quad, _prop = S.at, S.add, S.quad, S.prop


class _New:
    """Catches the object kit creates."""
    def __init__(self, real): self.real = real
    def __getattr__(self, k): return getattr(self.real, k)
    def new(self, *a):
        global NEW
        NEW = self.real.new(*a); return NEW


class _Data:
    def __init__(self): self.objects = _New(bpy.data.objects)
    def __getattr__(self, k): return getattr(bpy.data, k)


class _Bpy:
    def __init__(self): self.data = _Data()
    def __getattr__(self, k): return getattr(bpy, k)


def call(fn, *a):
    kit.bpy = _Bpy()
    try: fn(*a)
    finally: kit.bpy = bpy
    return NEW


def track():
    """Record every primitive with the outermost frame it was placed in."""
    @contextmanager
    def at(s, *a, **k):
        top = s.nest == 0
        if top: s.gid += 1; s.cur = s.gid
        s.nest += 1
        try:
            with _at(s, *a, **k): yield
        finally:
            s.nest -= 1
            if top: s.cur = 0

    def add(s, m, v, f, smooth=False):
        M = np.array(s.xf)
        w = np.asarray(v, float) @ M[:3, :3].T + M[:3, 3]
        s.items.append([s.cur, w.min(0), w.max(0), (m.name, smooth, w, f)])

    def quad(s, x, y, z, w, h, m, rot=0):
        _quad(s, x, y, z, w, h, m, rot)
        o = bpy.context.scene.collection.objects[-1]
        p = np.array([(o.matrix_world @ v.co)[:] for v in o.data.vertices])
        s.items.append([s.cur, p.min(0), p.max(0), o])

    def prop(s, name, x, y, z=0, rot=0, h=None, k=1.):
        if name not in kit._models: kit._models[name] = kit._load(name)
        o = call(_prop, s, name, x, y, z, rot, h, k)
        size = kit._models[name][1]; kk = h / size.z if h else k
        c = np.array(o.matrix_world.translation[:]); r = max(size.x, size.y) * kk / 2
        s.items.append([s.cur, c - [r, r, 0], c + [r, r, size.z * kk], o])

    S.at, S.add, S.quad, S.prop = at, add, quad, prop


def classify(s):
    """Layer of each item: 0 shell, 1 near furniture, 2 far furniture, 3 and 4 shell beside the left and right wall.
    Also the depth of both furniture layers."""
    W, H, D = s.W, s.H, s.D
    clear = {g.name for k, g in kit._mats.items() if k[0] == 'g'}
    k = H / 3.3
    groups = {}
    for i, (g, lo, hi, _) in enumerate(s.items):
        if g: groups.setdefault(g, []).append(i)
    # loose primitives: cluster those whose footprints overlap
    loose = [i for i, it in enumerate(s.items) if not it[0] and it[1][2] < H * .62 and it[2][2] > .06 and it[1][0] > .15 and it[2][0] < W - .15 and it[2][1] < D - .15 and it[1][1] > 0]
    clusters = []
    for i in sorted(loose, key=lambda i: -np.prod(s.items[i][2][:2] - s.items[i][1][:2])):
        lo, hi = s.items[i][1], s.items[i][2]
        for c in clusters:
            if (lo[:2] < c[1][:2] + .02).all() and (hi[:2] > c[0][:2] - .02).all():
                c[0] = np.minimum(c[0], lo); c[1] = np.maximum(c[1], hi); c[2].append(i); break
        else: clusters.append([lo.copy(), hi.copy(), [i]])
    for j, c in enumerate(clusters): groups[-1 - j] = c[2]

    def bounds(ids):
        solid = [i for i in ids if not (isinstance(s.items[i][3], tuple) and s.items[i][3][0] in clear)] or ids
        return np.min([s.items[i][1] for i in solid], 0), np.max([s.items[i][2] for i in solid], 0)

    free, layer = [], [0] * len(s.items)
    # round banquet tables are wide and stand close to the opening
    wide = s.kind == 'restaurant' and s.v == 3
    reach = min(1.3 * k, W * .3)

    def beside(ids, lo, hi):
        n = 3 if hi[0] < reach else 4 if lo[0] > W - reach else 0
        if not n and hi[0] - lo[0] < W * .4:
            c = (lo[0] + hi[0]) / 2; n = 3 if c < reach * .8 else 4 if c > W - reach * .8 else 0
        if n:
            for i in ids: layer[i] = n

    grouped = set()
    for g, ids in groups.items():
        lo, hi = bounds(ids); ext = hi - lo
        if g > 0: grouped.update(ids)
        if hi[2] > H * .8 and lo[2] < .3:
            # a hood or lamp hung over a table stays with the ceiling
            low = [i for i in ids if s.items[i][2][2] < 1.3 * k]
            if low and len(low) < len(ids) and all(s.items[i][1][2] > 1.2 * k for i in ids if s.items[i][2][2] >= 1.3 * k):
                ids = low; lo, hi = bounds(ids); ext = hi - lo
        cx = (lo[0] + hi[0]) / 2
        ok = not (hi[2] < .12 or lo[2] > 1.3 * k            # rugs, and things hung or mounted high
                  or cx < .6 * k or cx > W - .6 * k         # against a side wall
                  or hi[1] > D - .4 or lo[1] < (-.3 if wide else .15)       # against the back wall or in the opening
                  or hi[2] > H * .85 or ext[1] > (3.4 if wide else 2.8) * k)   # full height, or too deep for a card
        if ok: free.append([(lo[1] + hi[1]) / 2, ext[0] * ext[2] + 1e-3, ids])
        elif g > 0: beside(ids, lo, hi)
    for i, it in enumerate(s.items):
        if i not in grouped: beside([i], it[1], it[2])
    if not free: return layer, [0., 0.]
    free.sort(key=lambda q: q[0])
    ys, ws = np.array([q[0] for q in free]), np.array([q[1] for q in free])
    side = np.zeros(len(free), int)
    if len(free) > 1 and ys[-1] - ys[0] > 1.0:
        cost = [sum((ws[a:b] * (ys[a:b] - np.average(ys[a:b], weights=ws[a:b])) ** 2).sum() for a, b in ((0, c), (c, len(ys)))) for c in range(1, len(ys))]
        side[1 + int(np.argmin(cost)):] = 1
    depth = [0., 0.]
    for n in (0, 1):
        on = side == n
        if on.any(): depth[n] = float(np.average(ys[on], weights=ws[on]) / D)
    for q, n in zip(free, side):
        for i in q[2]: layer[i] = int(n) + 1
    return layer, depth


def build(s, layer):
    """Flush primitives into one set of objects per layer."""
    objs = [[] for _ in range(5)]
    for n in range(5):
        s.parts = {}
        for it, l in zip(s.items, layer):
            if l != n: continue
            if isinstance(it[3], tuple):
                mn, sm, w, f = it[3]
                p = s.parts.setdefault((mn, sm), [[], [], 0])
                p[0].append(w); p[1].extend(tuple(i + p[2] for i in q) for q in f); p[2] += len(w)
            else: objs[n].append(it[3])
        before = set(bpy.data.objects); s.flush(); objs[n] += [o for o in bpy.data.objects if o not in before]
    return objs


def show(objs, *on):
    for n, l in enumerate(objs):
        for o in l: o.visible_camera = n in on


def shoot(path, res):
    sc = bpy.context.scene
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def lamps(s):
    """Positions and power of the room's local lamps, without the broad fills."""
    out = []
    for o in bpy.context.scene.objects:
        if o.type != 'LIGHT': continue
        L = o.data
        if L.type == 'AREA' and L.size * L.size_y > 2.5 * (s.H / 3.3) ** 2: continue
        p = o.matrix_world.translation
        if p.y < 0: continue
        out.append([round(p.x, 2), round(p.y, 2), round(p.z, 2), round(L.energy, 1)])
    return out


def flat(col):
    m = bpy.data.materials.new('mask')
    if m.node_tree is None: m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links; N.clear()
    out = N.new('ShaderNodeOutputMaterial'); em = N.new('ShaderNodeEmission'); em.inputs[0].default_value = (*col, 1)
    L.new(em.outputs[0], out.inputs[0])
    return m


def cameras(s):
    """Square-on cameras for the left and right walls."""
    sc = bpy.context.scene; out = []
    for n, (x, rz) in enumerate(((s.W, 90), (0, -90))):
        cam = bpy.data.cameras.new(f'side{n}'); cam.type = 'ORTHO'; cam.sensor_fit = 'HORIZONTAL'; cam.ortho_scale = s.D
        cam.clip_start = .01; cam.clip_end = s.W + 5
        o = bpy.data.objects.new(f'side{n}', cam); sc.collection.objects.link(o)
        o.location = (x, s.D / 2, s.H / 2); o.rotation_euler = (math.pi / 2, 0, math.radians(rz))
        out.append(o)
    return out


def look(s, cam, side=False):
    sc = bpy.context.scene; sc.camera = cam
    a = (s.D if side else s.W) / s.H
    sc.render.pixel_aspect_x, sc.render.pixel_aspect_y = (a, 1) if a >= 1 else (1, 1 / a)


def masks(s, objs, front, sides, path, res):
    sc = bpy.context.scene
    clear = {g.name for k, g in kit._mats.items() if k[0] == 'g'}
    black, red, green, blue = flat((0, 0, 0)), flat((1, 0, 0)), flat((0, 1, 0)), flat((0, 0, 1))
    own = {1: red, 2: green}
    for o in bpy.data.objects:
        if o.type == 'LIGHT': o.hide_render = True
    # instanced props share their meshes, so each layer gets its own copy
    for n, l in enumerate(objs):
        for o in l:
            if o.instance_type == 'COLLECTION':
                src = o.instance_collection; key = f'{src.name}/{n}'
                col = bpy.data.collections.get(key)
                if not col:
                    col = bpy.data.collections.new(key); col.instance_offset = src.instance_offset
                    for c in src.objects:
                        if c.type != 'MESH' or c.hide_render: continue
                        d = c.copy(); d.data = c.data.copy(); d.parent = None; d.matrix_world = c.matrix_world
                        for i in range(len(d.data.materials)): d.data.materials[i] = own.get(n, black)
                        col.objects.link(d)
                o.instance_collection = col; continue
            ms = o.data.materials
            if any(m and m.name in clear for m in ms): o.hide_render = True; continue
            for i, m in enumerate(ms): ms[i] = own.get(n) or (blue if m and m.get('sky') else black)
    c = sc.cycles; c.samples = 8; c.use_adaptive_sampling = False; c.use_denoising = False; c.max_bounces = 0
    sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '16'

    def grab(r):
        shoot(path + '.exr', r)
        im = bpy.data.images.load(path + '.exr'); px = np.empty(r * r * 4, np.float32); im.pixels.foreach_get(px)
        bpy.data.images.remove(im); os.remove(path + '.exr')
        return px.reshape(r, r, 4)[::-1, :, :3].copy()
    look(s, front); show(objs, 0, 1, 2, 3, 4); a = grab(res)
    show(objs, 0, 3, 4); b = grab(res)
    np.save(path + '_mask.npy', np.stack([a[..., 0], a[..., 1], b[..., 2]], -1).astype(np.float16))
    w = []
    for n, cam in enumerate(sides):
        look(s, cam, True); show(objs, 3 + n); w.append(grab(128)[..., 2])
    np.save(path + '_side.npy', np.stack(w, -1).astype(np.float16))


def scene(i, name, S_):
    kit.reset()
    if i < 48:
        kind, v = list(SHAPES)[i // 4], i % 4
        s = S(*SHAPES[kind], f'{kind}{v}'); s.kind, s.v = kind, v
    else: s = S(*S_[name], name); s.kind, s.v = name, 0
    s.nest, s.gid, s.cur, s.items = 0, 0, 0, []
    roomfix.build(s, i, name)
    return s


if __name__ == '__main__':
    dress.install(); roomfix.install(); track()
    args = sys.argv[sys.argv.index('--') + 1:]
    out, res, spp = args[0], int(args[1]), int(args[2]); os.makedirs(out, exist_ok=True)
    sizes = trades.sizes(); preview = int(os.environ.get('SLICE_PREVIEW', 0))
    for i, name in enumerate(sizes):
        if args[3:] and name not in args[3:]: continue
        if not args[3:] and (os.path.exists(f'{out}/{name}.json') or name.startswith(roomfix.SKIP)): continue
        t0 = time.time(); s = scene(i, name, sizes)
        layer, depth = classify(s); objs = build(s, layer)
        p = f'{out}/{name}'
        if preview: kit.render(s, p + '.hdr', preview, spp); print(f'ROOM {name}', flush=True); continue
        light = lamps(s)
        if name in roomfix.CHANGED:
            kit.render(s, p + '.hdr', 768, int(os.environ.get('HERO_SAMPLES', 24)))
            show(objs, 0, 3, 4); bpy.context.scene.cycles.samples = spp; shoot(p + '_back.hdr', res)
        else:
            show(objs, 0, 3, 4); kit.render(s, p + '_back.hdr', res, spp)
        front, sides = bpy.context.scene.camera, cameras(s)
        for n, cam in enumerate(sides):
            look(s, cam, True); show(objs, 3 + n); shoot(f'{p}_{"lr"[n]}.hdr', res // 2)
        masks(s, objs, front, sides, p, 512)
        json.dump(dict(depth=depth, lamps=light), open(p + '.json', 'w'))
        print(f'ROOM {name} {time.time() - t0:.1f}s {depth}', flush=True)
