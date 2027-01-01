"""blender -b --factory-startup -P build.py -- <out.bin> [previewDir]

Builds every hero model at two LODs, bakes self-occlusion per vertex with Blender's BVH ray caster
and writes the packed geometry read by ../format.ts.
"""
import json, math, os, struct, sys
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from kit import Model, LAYERS
from models import MODELS

args = sys.argv[sys.argv.index('--') + 1:]
OUT = args[0]
PREVIEW = args[1] if len(args) > 1 else None
RAYS, REACH = 40, 1.6
DIRS = []
for i in range(RAYS):
    r = math.sqrt((i + 0.5) / RAYS); a = i * 2.399963
    DIRS.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r))))


def occlusion(M):
    tris = [M.I[i:i + 3] for i in range(0, len(M.I), 3)]
    bvh = BVHTree.FromPolygons(M.P, tris)
    cache, out = {}, []
    leaf = LAYERS.index('leaf')
    for p, n, m in zip(M.P, M.N, M.M):
        key = (round(p.x, 2), round(p.y, 2), round(p.z, 2), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        v = cache.get(key)
        if v is None:
            t = n.orthogonal().normalized(); b = n.cross(t)
            o = p + n * 0.012
            if o.y < 0.01: o = Vector((o.x, 0.01, o.z))
            occ = 0.0
            for d in DIRS:
                w = t * d.x + b * d.y + n * d.z
                hit = bvh.ray_cast(o, w, REACH)
                dist = hit[3] if hit[0] is not None else None
                if w.y < -1e-3:
                    g = -o.y / w.y
                    if g < REACH and (dist is None or g < dist): dist = g * 1.3
                if dist is not None and dist < REACH: occ += 1 - (dist / REACH) ** 2 * 0.7
            v = 1 - occ / RAYS
            cache[key] = v
        if m.layer == leaf: v = 0.45 + 0.55 * v
        if m.glow >= 0.5: v = 1.0
        out.append(max(0.12, v))
    return out


def u8(v): return max(0, min(255, round(v * 255)))
def enc(c): return c * 12.92 if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055


blob = bytearray(); index = {}
built = {}
for name, fn in MODELS.items():
    index[name] = []
    for lod in (0, 1):
        M = Model(lod); fn(M)
        ao = occlusion(M)
        nv = len(M.P)
        assert nv < 65536, name
        off = len(blob)
        for p in M.P: blob += struct.pack('<3f', *p)
        for uv in M.UV: blob += struct.pack('<2f', *uv)
        for n, m in zip(M.N, M.M): blob += struct.pack('<4b', *(round(c * 127) for c in n), m.layer)
        for m, a in zip(M.M, ao): blob += bytes([*(u8(enc(c)) for c in m.color), u8(a)])
        for m in M.M: blob += bytes([u8(0.5 + m.rough), u8(m.metal), u8(m.glow / 2), 0])
        blob += struct.pack(f'<{len(M.I)}H', *M.I)
        while len(blob) % 4: blob += b'\0'
        index[name].append({'v': nv, 'i': len(M.I), 'o': off})
        print(f'HERO {name} lod{lod} {len(M.I) // 3} tris')
        if lod == 0: built[name] = (M, ao)

head = json.dumps(index).encode()
head += b' ' * (-len(head) % 4)
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
with open(OUT, 'wb') as f: f.write(struct.pack('<I', len(head)) + head + blob)

if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'VERTEX'; sc.display.shading.show_cavity = True
    sc.render.resolution_x, sc.render.resolution_y = 480, 400
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    for name, (M, ao) in built.items():
        me = bpy.data.meshes.new(name)
        me.from_pydata([(p.x, -p.z, p.y) for p in M.P], [], [M.I[i:i + 3] for i in range(0, len(M.I), 3)])
        col = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
        for i, (m, a) in enumerate(zip(M.M, ao)): col.data[i].color = (*(c * (0.3 + 0.7 * a) for c in m.color), 1)
        ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
        lo = Vector([min(v.co[k] for v in me.vertices) for k in range(3)]); hi = Vector([max(v.co[k] for v in me.vertices) for k in range(3)])
        c = (lo + hi) / 2; r = (hi - lo).length / 2
        cam.location = c + Vector((0.6, 1.0, 0.45)).normalized() * r * 3.0
        cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{PREVIEW}/{name}.png'
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(ob)
