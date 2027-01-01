"""Bevelled solid pieces modelled in Blender: raised lettering, the coin emblem, brackets and urns.
Each is built in the XY plane with +Z outward, then stood up so it faces the street.
usage: python pieces.py <fontDir> <outDir>"""
import math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../../../sculpt'))
import bpy, bmesh, cv2
import numpy as np
from mathutils import Matrix
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
import blender as B

FONTS, OUT = sys.argv[-2], sys.argv[-1]


def stand(o, name):
    """Turn a piece lying in XY to face -Y and export it."""
    o.data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
    if not o.data.uv_layers: o.data.uv_layers.new()
    B.export_mesh(o, f'{OUT}/{name}.mesh')


def solid(o, angle=35):
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free()
    o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(angle))
    return o


def drop_back(o, z=0.):
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -.9 and f.calc_center_median().z < z + 1e-3], context='FACES')
    bm.to_mesh(o.data); bm.free()


def curve_obj(loops, depth, bev):
    cu = bpy.data.curves.new('c', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    cu.extrude = depth / 2; cu.bevel_depth = bev; cu.bevel_resolution = 0; cu.offset = -bev if bev else 0
    for l in loops:
        s = cu.splines.new('POLY'); s.points.add(len(l) - 1); s.use_cyclic_u = True
        for p, (x, y) in zip(s.points, l): p.co = (x, y, 0, 1)
    o = bpy.data.objects.new('c', cu); bpy.context.scene.collection.objects.link(o)
    B.activate(o); bpy.ops.object.convert(target='MESH'); o = bpy.context.view_layer.objects.active
    o.data.transform(Matrix.Translation((0, 0, depth / 2 + bev)))
    return o


def mask_loops(m, eps=1.6):
    cs, _ = cv2.findContours((m > 127).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in cs:
        if cv2.contourArea(c) < 30: continue
        a = cv2.approxPolyDP(c, eps, True)[:, 0, :].astype(float)
        if len(a) >= 3: out.append(a)
    return out


def letters(name, text, font, w, h, depth, track=0., bold=0, eps=2.):
    """Raised letters filling a w x h box whose origin is the bottom centre."""
    B.reset()
    f = ImageFont.truetype(font, 300)
    im = Image.new('L', (400 * len(text) + 300, 600), 0); d = ImageDraw.Draw(im); x = 80
    for ch in text: d.text((x, 80), ch, font=f, fill=255, stroke_width=bold, stroke_fill=255); x += f.getlength(ch) + track * 300
    im = im.crop(im.getbbox()); im = im.resize((int(im.height * w / h), im.height), Image.LANCZOS)
    m = np.pad(np.asarray(im), 10)
    L = [[((px - 10) / im.width * w - w / 2, (1 - (py - 10) / im.height) * h) for px, py in l] for l in mask_loops(m, eps)]
    o = solid(curve_obj(L, depth, 0)); drop_back(o); stand(o, name)


def emblem(name, n=64):
    """Unit-radius coin emblem."""
    B.reset(); S = 1000; c = S / 2; R = 480
    im = Image.new('L', (S, S), 0); d = ImageDraw.Draw(im)
    C = lambda r, v: d.ellipse((c - r * R, c - r * R, c + r * R, c + r * R), fill=v)
    Q = lambda x0, y0, x1, y1, v, r=0: d.rounded_rectangle((c + x0 * R, c + y0 * R, c + x1 * R, c + y1 * R), r * R, fill=v)
    C(1, 255); C(.76, 0); Q(-.12, -.9, .12, .9, 255); Q(-.44, -.44, .44, .44, 255, .1); Q(-.2, -.2, .2, .2, 0, .03)
    L = [[((x - c) / R, (c - y) / R) for x, y in l] for l in mask_loops(np.asarray(im), 480 * 6 / n / 6)]
    o = solid(curve_obj(L, .14, .015), 30); drop_back(o); stand(o, name)


def prism(pts, z0, z1, name='p'):
    bm = bmesh.new()
    a = [bm.verts.new((x, y, z0)) for x, y in pts]; b = [bm.verts.new((x, y, z1)) for x, y in pts]
    bm.faces.new(a[::-1]); bm.faces.new(b)
    for i in range(len(a)):
        j = (i + 1) % len(a); bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return B.from_bm(name, bm)


def corbel():
    """Scroll bracket in the upper left corner of an opening; origin at that corner, 1 m deep."""
    B.reset()
    arc = [(.36 - .26 * math.sin(t), -.22 - .34 * (1 - math.cos(t))) for t in np.linspace(0, math.pi / 2, 7)]
    o = prism([(0, 0), (0, -.8), (.08, -.8), (.1, -.7), (.1, -.56)] + arc[::-1][1:] + [(.4, -.2), (.4, 0)], 0, .4)
    B.bevel(o, .02, 2); solid(o); stand(o, 'corbel')


def bracket():
    """Console under the strip heads and cornice; origin at the top centre on the wall."""
    B.reset()
    prof = [(0, 0), (.5, 0), (.5, -.12), (.42, -.16)] + [(.42 - .3 * math.sin(t), -.16 - .4 * (1 - math.cos(t))) for t in np.linspace(.3, 1.57, 5)] + [(.12, -.66), (0, -.7)]
    o = prism(prof, -.15, .15); B.bevel(o, .025, 1)
    o.data.transform(Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 0, 1))))
    k = prism([(-.17, -.2), (.17, -.2), (.17, .02), (-.17, .02)], .3, .54); B.bevel(k, .03, 1)
    o = solid(B.join([o, k])); stand(o, 'bracket')


def lathe(prof, seg=16, flute=0):
    V, F = [], []
    for i, (r, z) in enumerate(prof):
        for k in range(seg):
            a = k / seg * 2 * math.pi; rr = r * (1 + (flute if k % 2 and 2 < i < len(prof) - 4 else 0))
            V.append((rr * math.cos(a), rr * math.sin(a), z))
    for i in range(len(prof) - 1):
        for k in range(seg):
            a, b = i * seg + k, i * seg + (k + 1) % seg; F.append((a, b, b + seg, a + seg))
    return B.obj('l', V, F, True)


def urn():
    """Ding-like tripod urn."""
    B.reset()
    o = lathe([(.001, .22), (.14, .23), (.24, .3), (.3, .42), (.3, .55), (.27, .64), (.31, .68), (.31, .72), (.26, .72), (.2, .76), (.1, .8), (.06, .86), (.001, .9)], 16)
    parts = [o]
    for i in range(3):
        a = i * 2.094 + .5; l = lathe([(.06, 0), (.05, .1), (.07, .3)], 6); l.data.transform(Matrix.Translation((.17 * math.cos(a), .17 * math.sin(a), 0))); parts.append(l)
    for g in (-1, 1):
        h = prism([(g * .22, .66), (g * .3, .66), (g * .3, .86), (g * .22, .86)], -.03, .03); h.data.transform(Matrix.Rotation(math.pi / 2, 4, 'X')); parts.append(h)
    o = solid(B.join(parts), 50); o.data.uv_layers.new(); B.export_mesh(o, f'{OUT}/urn.mesh')


def finial():
    B.reset()
    o = lathe([(.16, 0), (.16, .12), (.11, .16), (.13, .3), (.15, .42), (.12, .55), (.06, .64), (.07, .7), (.001, .8)], 10, .08)
    solid(o, 60); o.data.uv_layers.new(); B.export_mesh(o, f'{OUT}/finial.mesh')


def pedestal():
    """Moulded pedestal with notched corners; origin at ground centre."""
    B.reset()
    def outline(a, b, n=.14):
        q = [(a - n, -b), (a - n, -b + n), (a, -b + n), (a, b - n), (a - n, b - n), (a - n, b)]
        return q + [(-x, y) for x, y in q[::-1]]
    prof = [(.08, -.2), (.08, .18), (.03, .22), (.03, .3), (0, .34), (0, .82), (.04, .86), (.08, .9), (.08, 1.02), (.02, 1.06), (.02, 1.18)]
    V, F = [], []; K = 12
    for e, z in prof: V += [(x, y, z) for x, y in outline(.5 + e, .64 + e)]
    for i in range(len(prof) - 1):
        for k in range(K): a, b = i * K + k, i * K + (k + 1) % K; F.append((a, b, b + K, a + K))
    F.append(tuple(range((len(prof) - 1) * K, len(prof) * K)))
    o = solid(B.obj('ped', V, F)); o.data.uv_layers.new(); B.export_mesh(o, f'{OUT}/pedestal.mesh')


def cartouche():
    """Shallow shaped cartouche: a raised lobed rim around a sunken field. Origin at its centre on the wall."""
    B.reset()
    q = [(1, 0), (.92, .3), (1, .66), (.8, 1), (.3, .74), (0, 1)]
    def bow(a, b):
        pts = []
        for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
            pts += [(sx * u * a, sy * v * b) for u, v in (q[:-1] if sx * sy > 0 else q[:0:-1])]
        return pts
    rings = [(bow(.38, .21), 0), (bow(.37, .2), .06), (bow(.31, .15), .06), (bow(.29, .13), .01)]
    K = len(rings[0][0]); V = [(x, y, z) for r, z in rings for x, y in r]; F = []
    for i in range(len(rings) - 1):
        for k in range(K): a, b = i * K + k, i * K + (k + 1) % K; F.append((a, b, b + K, a + K))
    F.append(tuple(range(3 * K, 4 * K)))
    o = B.obj('cart', V, F); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    o.data.update(); print('cartouche normal', o.data.polygons[-1].normal.z)
    stand(o, 'cartouche')


serif = '/tmp/boc-serif.ttf'
instantiateVariableFont(TTFont(f'{FONTS}/libre.ttf'), {'wght': 700}).save(serif)
letters('zh', '中國銀行', f'{FONTS}/bakudai.ttf', 3.4, 1.0, .12, .06, 1, 1.1)
letters('en', 'BANK OF CHINA', serif, 3.2, .38, .08, .05, 4, 1.6)
letters('zh-far', '中國銀行', f'{FONTS}/bakudai.ttf', 3.4, 1.0, .12, .06, 4, 2.4)
letters('en-far', 'BANK OF CHINA', serif, 3.2, .38, .08, .05, 7, 3.)
cartouche()
emblem('emblem')
corbel(); bracket(); urn(); finial(); pedestal()
