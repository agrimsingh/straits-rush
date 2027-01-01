"""Model the Guli and Tingkat pickups in Blender, bake scanned materials into one atlas and export.

  blender -b --factory-startup -P tools/vehicles/items/blender/build_pickups.py -- \
      --out public/__cursor/assets/vehicles/items --cache ~/scans [--res 2048] [--samples 48]

Scans are CC0 sets from ambientCG, downloaded into the cache on first use.
Output: pickups.bin (meshes for three detail levels); albedo.jpg, orm.jpg, normal.jpg for high and ultra;
albedo-m.jpg (half size) and data-m.jpg (quarter size: occlusion, roughness, brushed variation) for medium.
"""
import argparse, io, json, math, os, struct, sys, urllib.request, zipfile
import bpy
import numpy as np
from mathutils import Vector, Matrix, Euler

ap = argparse.ArgumentParser()
ap.add_argument('--out', required=True)
ap.add_argument('--cache', default='/tmp/pickup-scans')
ap.add_argument('--res', type=int, default=2048)
ap.add_argument('--samples', type=int, default=48)
ap.add_argument('--blend', default='')
ap.add_argument('--dry', action='store_true', help='count triangles only')
A = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
CACHE = os.path.expanduser(A.cache)
os.makedirs(A.out, exist_ok=True)
TAU = math.tau

# ---------------------------------------------------------------- scans
def scan(name, kind):
    d = os.path.join(CACHE, name)
    p = os.path.join(d, f'{name}_1K-JPG_{kind}.jpg')
    if not os.path.exists(p):
        os.makedirs(d, exist_ok=True)
        req = urllib.request.Request(f'https://ambientcg.com/get?file={name}_1K-JPG.zip', headers={'User-Agent': 'Mozilla/5.0'})
        zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(req, timeout=120).read())).extractall(d)
    return p

def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)

def new_image(name, arr, data=True):
    h, w = arr.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :3] = arr if arr.ndim == 3 else arr[..., None]
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img

def load(path):
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'Non-Color'
    a = pixels(img)[..., :3].copy()
    bpy.data.images.remove(img)
    return a

def norm(a):
    a = a.mean(-1) if a.ndim == 3 else a
    return np.clip(0.5 + (a - a.mean()) / (a.std() + 1e-5) * 0.18, 0, 1)

def blur(a, s):
    n = a.shape[0]; f = np.fft.fftfreq(n) * n
    g = np.exp(-2 * (np.pi * s) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
    return np.fft.ifft2(np.fft.fft2(a) * g).real

def prep(name):
    """Normalised scan: R colour variation, G roughness variation, B height."""
    c = load(scan(name, 'Color')).mean(-1)
    c = c - blur(c, 0.12) * 0.7
    return new_image(name, np.stack([norm(c), norm(load(scan(name, 'Roughness'))), norm(load(scan(name, 'Displacement')))], -1))

# ---------------------------------------------------------------- materials
def lin(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c) + (1,)

ENAMEL, METAL, WOOD, SEAM, VANE, GLASS, BAND = range(7)
MATS = {}

class Mat:
    def __init__(s, name, kind, col, rough, metal, tex, scale=1.0, var=0.1, rvar=0.08, bump=0.3, wear=0.0, emit=0.0, extra=None):
        s.name, s.kind, s.col, s.emit = name, kind, col, emit
        m = s.m = bpy.data.materials.new(name)
        nt = s.nt = m.node_tree; N = nt.nodes; L = nt.links.new
        N.clear()
        out = N.new('ShaderNodeOutputMaterial')
        uv = N.new('ShaderNodeUVMap'); uv.uv_map = 'src'
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale, scale, 1)
        L(uv.outputs[0], mp.inputs[0])
        def tex_node(img, vec=mp.outputs[0]):
            t = N.new('ShaderNodeTexImage'); t.image = img; L(vec, t.inputs[0]); return t
        def math_(op, a, b=0.0, c=0.0):
            n = N.new('ShaderNodeMath'); n.operation = op
            for i, v in enumerate((a, b, c)):
                if isinstance(v, (int, float)): n.inputs[i].default_value = v
                else: L(v, n.inputs[i])
            return n.outputs[0]
        def mix(f, a, b, mode='MIX'):
            n = N.new('ShaderNodeMix'); n.data_type = 'RGBA'; n.blend_type = mode
            for sock, v in ((n.inputs[0], f), (n.inputs[6], a), (n.inputs[7], b)):
                if isinstance(v, (int, float, tuple)): sock.default_value = v
                else: L(v, sock)
            return n.outputs[2]
        sep = N.new('ShaderNodeSeparateColor'); L(tex_node(tex).outputs[0], sep.inputs[0])
        R, G, B = sep.outputs[0], sep.outputs[1], sep.outputs[2]
        gain = math_('MULTIPLY_ADD', R, var * 2, 1 - var)
        base = lin(col)
        if extra: base = extra(N, L, math_, mix, tex_node, base)
        color = mix(1.0, base, gain, 'MULTIPLY')
        rgh = math_('MULTIPLY_ADD', G, rvar * 2, rough - rvar)
        met = math_('ADD', metal, 0.0)
        hgt = B
        if wear > 0:
            # Scuffs from a worn painted-metal scan, kept to exposed edges.
            w = tex_node(WEAR)
            att = N.new('ShaderNodeAttribute'); att.attribute_name = 'wear'
            f = math_('MULTIPLY', w.outputs[0], att.outputs['Fac'])
            # Only a few clusters along the rim.
            nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 2.5; L(uv.outputs[0], nz.inputs[0])
            f = math_('MULTIPLY', f, math_('GREATER_THAN', nz.outputs[0], 0.56))
            f = math_('GREATER_THAN', f, 1 - wear)
            color = mix(f, color, lin(0x3a3a3c))
            rgh = math_('ADD', rgh, math_('MULTIPLY', f, 0.35))
            hgt = math_('SUBTRACT', B, f)
        s.color, s.rgh, s.met = color, rgh, met
        comb = N.new('ShaderNodeCombineColor')
        comb.inputs[0].default_value = 1.0; L(rgh, comb.inputs[1]); L(met, comb.inputs[2])
        s.orm = comb.outputs[0]
        bev = N.new('ShaderNodeBevel'); bev.inputs['Radius'].default_value = 0.006; bev.samples = 8
        bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = 0.002
        L(hgt, bp.inputs['Height']); L(bev.outputs[0], bp.inputs['Normal'])
        s.bsdf = N.new('ShaderNodeBsdfPrincipled'); L(bp.outputs[0], s.bsdf.inputs['Normal'])
        s.em = N.new('ShaderNodeEmission')
        s.out = out
        s.target = N.new('ShaderNodeTexImage'); N.active = s.target
        MATS[name] = s
    def mode(s, mode, img):
        L = s.nt.links.new
        s.target.image = img; s.nt.nodes.active = s.target
        if mode in ('color', 'orm'):
            L(s.color if mode == 'color' else s.orm, s.em.inputs[0]); L(s.em.outputs[0], s.out.inputs[0])
        else:
            L(s.bsdf.outputs[0], s.out.inputs[0])

def vane_extra(gold):
    def f(N, L, math_, mix, tex_node, base):
        uv = N.new('ShaderNodeUVMap'); uv.uv_map = 'decal'
        sp = N.new('ShaderNodeSeparateXYZ'); L(uv.outputs[0], sp.inputs[0])
        ramp = N.new('ShaderNodeValToRGB'); L(sp.outputs[0], ramp.inputs[0])
        e = ramp.color_ramp; e.interpolation = 'EASE'
        teal, deep, au = lin(0x00c8b4), lin(0x007c88), lin(0xffa000)
        stops = ([(0, lin(0xffb820)), (0.3, au), (0.5, lin(0xf07a00)), (0.62, au), (0.72, lin(0xffd060)), (0.8, au), (1, lin(0xd85a00))] if gold
                 else [(0, lin(0x30dcc8)), (0.2, teal), (0.45, lin(0x00a8b0)), (0.6, teal), (0.7, lin(0x80ecd8)), (0.78, teal), (1, deep)])
        # Let the streaks wander along the ribbon.
        nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.0; L(uv.outputs[0], nz.inputs[0])
        L(math_('ADD', sp.outputs[0], math_('MULTIPLY', math_('SUBTRACT', nz.outputs[0], 0.5), 0.4)), ramp.inputs[0])
        e.elements[0].position, e.elements[0].color = stops[0][0], stops[0][1]
        e.elements[1].position, e.elements[1].color = stops[-1][0], stops[-1][1]
        for p, c in stops[1:-1]: e.elements.new(p).color = c
        return ramp.outputs[0]
    return f

# ---------------------------------------------------------------- geometry
class Mesh:
    """Patches of quads in game space (Y up). Each patch owns a rectangle of the atlas."""
    def __init__(s, key):
        s.key = key; s.patches = []; s.parts = [(0, 0, 0, 0)]; s.part = 0; s.xf = Matrix.Identity(4)
    def add_part(s, lift, tilt):
        s.parts.append((0, lift, 0, tilt)); s.part = len(s.parts) - 1
    def grid(s, name, mat, nu, nv, fn, size, closed=False, flip=False, normals=None, weight=1.0):
        """fn(u, v) -> (pos, decal(u,v), wear). size in metres."""
        P, D, W, Nn = [], [], [], []
        for j in range(nv + 1):
            for i in range(nu + 1):
                u, v = i / nu, j / nv
                r = fn(u, v)
                P.append(Vector(r[0])); D.append(r[1] if len(r) > 1 else (u, v)); W.append(r[2] if len(r) > 2 else 0.0)
                if normals: Nn.append(Vector(r[3]))
        idx = lambda i, j: j * (nu + 1) + i
        if not normals:
            acc = [Vector() for _ in P]
            for j in range(nv):
                for i in range(nu):
                    a, b, c, d = idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1)
                    n = (P[c] - P[a]).cross(P[d] - P[b])
                    for k in (a, b, c, d): acc[k] += n
            if closed:
                for j in range(nv + 1):
                    t = acc[idx(0, j)] + acc[idx(nu, j)]; acc[idx(0, j)] = t.copy(); acc[idx(nu, j)] = t.copy()
            Nn = [(-n if flip else n).normalized() for n in acc]
        R = s.xf.to_3x3()
        s.patches.append(dict(name=f'{s.key}/{name}', mat=mat, nu=nu, nv=nv, size=size, weight=weight, flip=flip, part=s.part,
                              P=[s.xf @ p for p in P], N=[(R @ n).normalized() for n in Nn], D=D, W=W))

def lathe(m, name, mat, prof, seg, weight=1.0, decal=None, a0=0.0):
    """prof: [(r, y[, wear])], bottom to top. Hard corners are the caller's job: split into patches."""
    L = [0.0]
    for (r0, y0, *_), (r1, y1, *_) in zip(prof, prof[1:]): L.append(L[-1] + math.hypot(r1 - r0, y1 - y0))
    n = len(prof) - 1
    segn = [Vector(((prof[i + 1][1] - prof[i][1]), -(prof[i + 1][0] - prof[i][0]))).normalized() for i in range(n)]
    vn = []
    for i in range(n + 1):
        a = segn[max(0, i - 1)]; b = segn[min(n - 1, i)]
        vn.append((a + b).normalized())
    rmax = max(p[0] for p in prof)
    def fn(u, v):
        i = round(v * n); p = prof[i]; a = a0 + u * TAU
        c, sn = math.cos(a), -math.sin(a)
        pos = (c * p[0], p[1], sn * p[0])
        return (pos, decal(pos, u, L[i] / L[-1]) if decal else (u, L[i] / L[-1]), p[2] if len(p) > 2 else 0.0, (c * vn[i].x, vn[i].y, sn * vn[i].x))
    m.grid(name, mat, seg, n, fn, (TAU * rmax, L[-1]), closed=True, normals=True, weight=weight)
    m.patches[-1]['vs'] = [l / L[-1] for l in L]

def sweep(m, name, mat, path, w, th, sides, weight=1.0, round_=False, caps=False):
    # Four sides would make a diamond, so turn them onto the corners of a flat strap.
    turn = 0.125 if sides == 4 else 0.0
    """Sweep a rounded-rectangle or elliptical section along a path in the XY plane."""
    path = [Vector(p) for p in path]
    L = [0.0]
    for a, b in zip(path, path[1:]): L.append(L[-1] + (b - a).length)
    n = len(path) - 1
    T = [(path[min(n, i + 1)] - path[max(0, i - 1)]).normalized() for i in range(n + 1)]
    Z = Vector((0, 0, 1))
    def fn(u, v):
        i = round(v * n); t = T[i]; nx = t.cross(Z).normalized()
        a = (u + turn) * TAU; ca, sa = math.cos(a), math.sin(a)
        if round_: x, z, gx, gz = ca, sa, ca / th, sa / w
        else:
            e = 0.45
            x = math.copysign(abs(ca) ** e, ca); z = math.copysign(abs(sa) ** e, sa)
            gx = math.copysign(abs(ca) ** (2 - e), ca) / th; gz = math.copysign(abs(sa) ** (2 - e), sa) / w
            if turn: x, z, gx, gz = math.copysign(1, ca), math.copysign(1, sa), ca * 1.6, sa
        pos = path[i] + nx * x * th / 2 + Z * z * w / 2
        return (pos, (L[i] / L[-1], u), 0.0, nx * gx + Z * gz)
    # Section runs nx -> Z; (nx x Z) = t, so outward winding is flipped.
    m.grid(name, mat, sides, n, fn, ((w + th) * 2, L[-1]), closed=True, normals=True, weight=weight, flip=True)
    pt = m.patches[-1]; pt['vs'] = [l / L[-1] for l in L]; pt['swap'] = True

def fillet(pts, r, n):
    pts = [Vector((x, y, 0)) for x, y in pts]; out = [pts[0]]
    for a, b, c in zip(pts, pts[1:], pts[2:]):
        d = min(r, (a - b).length / 2, (c - b).length / 2)
        p0, p1 = b + (a - b).normalized() * d, b + (c - b).normalized() * d
        for j in range(n + 1):
            t = j / n; out.append(p0 * (1 - t) ** 2 + b * 2 * t * (1 - t) + p1 * t * t)
    out.append(pts[-1]); return out

def box(m, name, mat, c, s, weight=0.6, skip=0):
    c = Vector(c); h = Vector(s) / 2
    for k, (ax, sg) in enumerate([(0, 1), (0, -1), (1, 1), (1, -1), (2, 1), (2, -1)]):
        if ax == 0 and sg == skip: continue
        n = Vector(); n[ax] = sg
        U = Vector(); U[(ax + 1) % 3] = 1; V = n.cross(U)
        def fn(u, v, n=n, U=U, V=V):
            q = n + U * (u * 2 - 1) + V * (v * 2 - 1)
            return (c + Vector((q.x * h.x, q.y * h.y, q.z * h.z)), (u, v), 0.3, n)
        du = abs(U.dot(Vector(s))); dv = abs(V.dot(Vector(s)))
        m.grid(f'{name}{k}', mat, 1, 1, fn, (du, dv), normals=True, weight=weight)

def pick(lod, hi, mid, lo): return (hi, mid, lo)[lod]

def emblem(m, y_at, S, lod, mat='badge'):
    """Raised league badge on the lid: two banks either side of an S channel, inside a ring."""
    n = pick(lod, 16, 7, 5); h = 0.008
    def edge(y): return 0.26 * math.sin(y * 3.6)
    for s in (-1, 1):
        # Each bank is a strip between the channel edge and the circle.
        rows = []
        for j in range(n + 1):
            y = -0.76 + 1.52 * j / n
            xo = s * math.sqrt(max(0.0, 0.78 ** 2 - y * y)); xi = edge(y) + s * 0.2
            if s * (xo - xi) < 0.01: xi = xo - s * 0.01
            rows.append((xi, xo, y))
        def P(x, y, up): return (x * S, y_at(math.hypot(x, y) * S) + up, -y * S)
        def top(u, v, rows=rows):
            xi, xo, y = rows[round(v * n)]; return (P(xi + (xo - xi) * u, y, h), (u, v), 0.0, (0, 1, 0))
        m.grid(f'bank{s}', mat, pick(lod, 2, 1, 1), n, top, (0.6 * S, 1.5 * S), normals=True, weight=0.8)
        if lod < 2:
            for k in (0, 1):
                def wall(u, v, rows=rows, k=k):
                    r = rows[round(v * n)]; return (P(r[k], r[2], -0.004 + (h + 0.004) * u), (u, v), 0.0, ((-s if k == 0 else s), 0, 0))
                m.grid(f'bankw{s}{k}', mat, 1, n, wall, (0.02, 1.5 * S), normals=True, weight=0.4)
    seg = pick(lod, 40, 20, 12); y0 = y_at(0.92 * S)
    lathe(m, 'badgering', mat, [(0.97 * S, y0 - 0.004), (0.95 * S, y0 + h), (0.89 * S, y0 + h), (0.87 * S, y0 - 0.004)] if lod == 0 else [(0.97 * S, y0 + h), (0.87 * S, y0 + h)], seg, 0.4)

def tingkat(tiers, lod):
    big = tiers == 3
    m = Mesh('tingkat3' if big else 'tingkat')
    seg = pick(lod, 44 if big else 56, 24 if big else 28, 14)
    body, band = ('ivory', 'jadeband') if big else ('jade', 'cream')
    R, H, gap, foot = 0.4, (0.25 if big else 0.32), 0.03, 0.014
    for i in range(tiers):
        if i: m.add_part(i * 0.08, 0.06 if i % 2 else -0.06)
        m.xf = Matrix.Translation((0, foot + i * (H + gap), 0))
        b0, b1 = H * 0.6, H * 0.8
        a0 = i * 2.1
        if lod == 0: base = [(R - 0.04, 0), (R - 0.016, 0.004, 0.4), (R - 0.002, 0.014, 1.0), (R + 0.007, 0.026, 1.0), (R, 0.045), (R, b0)]
        elif lod == 1: base = [(R - 0.03, 0), (R + 0.006, 0.024, 1.0), (R, 0.045), (R, b0)] if not big else [(R - 0.03, 0), (R + 0.004, 0.026, 1.0), (R, b0)]
        else: base = [(R - 0.015, 0), (R, b0)]
        if i == 0 or lod < 2: lathe(m, f'under{i}', body, [(0, 0.004), (base[0][0], 0)], seg, 0.15)
        lathe(m, f'w{i}a', body, base, seg, a0=a0)
        # The cream band stands slightly proud of the wall.
        lathe(m, f'w{i}b', band, [(R, b0), (R + 0.005, b0 + 0.006), (R + 0.005, b1 - 0.006), (R, b1)] if lod == 0 else [(R + 0.002, b0), (R + 0.002, b1)] if lod == 1 else [(R, b0), (R, b1)], seg, a0=a0)
        if lod == 0: top = [(R, b1), (R, H - 0.032), (R + 0.012, H - 0.026, 0.8), (R + 0.017, H - 0.014, 1), (R + 0.008, H, 1)]
        elif lod == 1: top = [(R, b1), (R + 0.016, H - 0.015, 1), (R + 0.008, H, 1)]
        else: top = [(R, b1), (R + 0.012, H)]
        lathe(m, f'w{i}c', body, top, seg, a0=a0)
        # Inner wall, seen when the tiers part, and the lit seam above it.
        lathe(m, f'in{i}', 'inner', [(R + 0.008, H), (R - 0.04, H - 0.004), (R - 0.045, H - 0.14)] if lod < 2 else [(R + 0.012, H), (R - 0.03, H - 0.01)], seg, 0.3)
        # Only the gaps between tiers glow; the lid closes onto the top tier.
        if i < tiers - 1: lathe(m, f'seam{i}', 'seam', [(R - 0.022, H - 0.01), (R - 0.022, H + gap + 0.004)], seg, 0.2)
        if lod < 2:
            for s in (-1, 1): box(m, f'lug{i}{s}', body, (s * (R + 0.018), H - 0.07, 0), (0.055, 0.04, 0.11), skip=-s)
    m.xf = Matrix.Identity(4)
    top = foot + tiers * (H + gap) - gap + 0.004
    m.add_part(tiers * 0.08 + 0.1, 0.16)
    m.xf = Matrix.Translation((0, top, 0))
    lathe(m, 'lidrim', 'brass' if big else 'cream', [(R - 0.02, -0.006), (R + 0.022, -0.004, 1), (R + 0.024, 0.016, 1), (R + 0.004, 0.03)] if lod < 2 else [(R + 0.022, 0), (R, 0.03)], seg)
    dome = [(R + 0.004, 0.03), (R - 0.008, 0.06), (R - 0.03, 0.082), (R - 0.07, 0.096), (R - 0.14, 0.104), (0.2, 0.112), (0, 0.114)]
    def y_at(r):
        for (r0, y0), (r1, y1) in zip(dome, dome[1:]):
            if r1 <= r <= r0: return y0 + (y1 - y0) * (r0 - r) / (r0 - r1)
        return 0.114
    lathe(m, 'lid', body, dome if lod == 0 else [dome[0], dome[1], dome[3], dome[5], dome[6]] if lod == 1 else [dome[0], dome[3], dome[6]], seg)
    m.patches[-1]['planar'] = R + 0.01
    emblem(m, y_at, 0.17, lod, 'jadeband' if big else 'badge')
    m.part = 0; m.xf = Matrix.Identity(4)
    # Flat brass strap under the base and up both sides.
    fx = R + 0.045; sides = pick(lod, 12, 8, 4); nb = pick(lod, 4, 2, 1)
    th = 0.02 if lod < 2 else 0.03
    hy = top - 0.02
    right = fillet([(0, 0), (fx, 0), (fx, hy + 0.03)], 0.05, nb)
    sweep(m, 'frame', 'brass', [Vector((-p.x, p.y, 0)) for p in reversed(right[1:])] + right, 0.08, th, pick(lod, 12, 6, 4))
    # Spring clips reach in from the uprights and press the lid down.
    if lod < 2:
        for s in (-1, 1):
            c = [(fx, top - 0.03), (fx, top + 0.02), (R + 0.03, top + 0.05)] + [(R - d, top + y_at(R - d) + 0.016) for d in ((0.0, 0.02, 0.045, 0.08, 0.12, 0.16) if lod == 0 else (0.0, 0.03, 0.08, 0.16))]
            c.append((R - 0.185, top + y_at(R - 0.185) + 0.006))
            sweep(m, f'clip{s}', 'brass', [Vector((s * x, y, 0)) for x, y in c], 0.075, 0.02, pick(lod, 8, 4, 4))
    # Second strap pivots on the outside and rises into the arched handle, wider on the double.
    ox = fx + 0.024
    hh = top + (0.4 if big else 0.33)
    k = pick(lod, 40, 26, 10)
    arch = [(-ox, hy - 0.08, 0)]
    y0 = hy + 0.02
    if big:
        # One continuous curve leaves the pivot upright, bows outward and levels off into the grip.
        P0, P1, P2, P3 = Vector((ox, y0)), Vector((ox + 0.01, y0 + 0.2)), Vector((ox + 0.2, hh)), Vector((0.0, hh))
        half = [P0 * (1 - t) ** 3 + P1 * 3 * t * (1 - t) ** 2 + P2 * 3 * t * t * (1 - t) + P3 * t ** 3 for t in (j / (k // 2) for j in range(k // 2 + 1))]
        arch += [(-p.x, p.y, 0) for p in half] + [(p.x, p.y, 0) for p in reversed(half[:-1])]
    else:
        for j in range(k + 1):
            a = math.pi * (1 - j / k); e = 0.8
            ca, sa = math.cos(a), max(0.0, math.sin(a))
            arch.append((ox * math.copysign(abs(ca) ** e, ca), y0 + (hh - y0) * sa ** e, 0))
    arch.append((ox, hy - 0.08, 0))
    sweep(m, 'handle', 'brass', arch, 0.085 if big else 0.065, (0.026 if big else 0.02) + (0.01 if lod == 2 else 0), sides)
    if lod < 2:
        for s in (-1, 1):
            m.xf = Matrix.Translation((s * (ox + 0.008), hy, 0)) @ Matrix.Rotation(-s * math.pi / 2, 4, 'Z')
            lathe(m, f'rivet{s}', 'brass', [(0.026, 0), (0.022, 0.012), (0, 0.018)], pick(lod, 12, 8, 6), 0.8)
    gl = 0.2 if big else 0.17; steps = pick(lod, 16, 12, 1)
    def gr(t):
        e = abs(t * 2 - 1)
        return 0.05 if lod == 2 else 0.028 if e > 0.99 else 0.034 + 0.018 * (1 - e ** 2.4) ** 0.7
    gp = [(0, -gl)] + [(gr(j / steps), -gl + 2 * gl * j / steps) for j in range(steps + 1)] + [(0, gl)]
    m.xf = Matrix.Translation((0, hh, 0)) @ Matrix.Rotation(-math.pi / 2, 4, 'Z')
    lathe(m, 'grip', 'redwood' if big else 'wood', gp, pick(lod, 16, 14, 6))
    m.patches[-1]['swap'] = True
    m.xf = Matrix.Identity(4)
    m.body = (R, top + 0.11)
    return m

def guli(lod):
    m = Mesh('guli')
    R = 0.27
    ws, hs = pick(lod, (48, 32), (28, 16), (14, 10))
    prof = [(R * math.sin(math.pi * j / hs), -R * math.cos(math.pi * j / hs)) for j in range(hs + 1)]
    prof[0] = (0, -R); prof[-1] = (0, R)
    lathe(m, 'glass', 'glass', prof, ws)
    # Four curved ribbons of coloured glass. Each leaves the axis in an S, rounds off at the ends and twists gently.
    VR, VY, TW = 0.175, 0.185, 5.0
    nu, nv = pick(lod, (10, 28), (5, 14), (2, 7))
    m.xf = Euler((0.35, 0.3, 0.3), 'YXZ').to_matrix().to_4x4()
    for b in range(4):
        mat = 'vane_gold' if b % 2 else 'vane'
        def pt(u, v, b=b):
            yn = math.sin((v - 0.5) * math.pi * 0.97); y = yn * VY
            ext = VR * (1 - yn * yn) ** 0.5 * (1 + 0.05 * math.sin(yn * 4 + b * 1.7))
            r = u * ext
            a = b * TAU / 4 + y * TW + 0.9 * math.sin(u * 2.6) * u + 0.25 * math.sin(yn * 3)
            return (math.cos(a) * r, y, math.sin(a) * r)
        m.grid(f'vane{b}', mat, nu, nv, lambda u, v: (pt(u, v), (u, v)), (0.3, 0.6))
    # Brass band hugging the glass, held by three small claws.
    m.xf = Euler((0.42, 0.0, 0.25), 'YXZ').to_matrix().to_4x4()
    rr = R + 0.012; ts, rs = pick(lod, (72, 10), (44, 6), (20, 4))
    def ring(u, v):
        a, c = u * TAU, v * TAU
        rad = rr + 0.007 * math.cos(c)
        return ((math.cos(a) * rad, 0.013 * math.sin(c), -math.sin(a) * rad), (u, v), 0.0,
                (math.cos(a) * math.cos(c) * 1.8, math.sin(c), -math.sin(a) * math.cos(c) * 1.8))
    m.grid('ring', 'brass', ts, rs, ring, (1.8, 0.07), closed=True, normals=True)
    if lod < 2:
        base = m.xf.copy()
        for k in range(3):
            a = k * TAU / 3 + 0.4
            m.xf = base @ Matrix.Rotation(a, 4, 'Y') @ Matrix.Translation((rr - 0.004, 0, 0))
            n = pick(lod, 8, 4, 4)
            bead = [(0.016 * math.sin(math.pi * j / n) if 0 < j < n else 0, -0.026 * math.cos(math.pi * j / n)) for j in range(n + 1)]
            lathe(m, f'claw{k}', 'brass', bead, pick(lod, 12, 8, 6), 1.5)
    m.xf = Matrix.Identity(4)
    m.body = (R, 2 * R)
    return m

# ---------------------------------------------------------------- atlas
def pack(meshes):
    items = []
    for m in meshes:
        for p in m.patches:
            if p['mat'] == 'glass': continue
            w, h = (2 * p['planar'],) * 2 if 'planar' in p else p['size']
            w, h = max(w, 0.01) * p['weight'], max(h, 0.01) * p['weight']
            rot = h > w * 2
            items.append((p['name'], h if rot else w, w if rot else h, rot))
    items.sort(key=lambda t: -t[2])
    pad = 10 / A.res
    def attempt(k):
        x = y = pad; row = 0; out = {}
        for n, w, h, rot in items:
            w, h = max(w * k, 6 / A.res), max(h * k, 6 / A.res)
            if w > 1 - 2 * pad: return None
            if x + w + pad > 1: x = pad; y += row + pad; row = 0
            if y + h + pad > 1: return None
            out[n] = (x, y, w, h, rot); x += w + pad; row = max(row, h)
        return out
    lo, hi = 0.01, 2.0
    for _ in range(30):
        mid = (lo + hi) / 2
        if attempt(mid): lo = mid
        else: hi = mid
    print('atlas px per metre', lo * A.res)
    return attempt(lo)

def patch_uv(p, rects):
    nu, nv = p['nu'], p['nv']; vs = p.get('vs') or [j / nv for j in range(nv + 1)]
    x, y, w, h, rot = rects.get(p['name'], (0, 0, 0, 0, False))
    uv, src = [], []
    off = (sum(map(ord, p['name'])) % 97) / 97
    for j in range(nv + 1):
        for i in range(nu + 1):
            if 'planar' in p:
                q = p['P'][j * (nu + 1) + i]; s = p['planar']
                u, v = q.x / s / 2 + 0.5, -q.z / s / 2 + 0.5
                su, sv = q.x, q.z
            else:
                u, v = i / nu, vs[j]
                su, sv = u * p['size'][0], v * p['size'][1]
                if p.get('swap'): su, sv = sv, su
            if rot: u, v = v, 1 - u
            uv.append((x + u * w, y + v * h)); src.append((su + off, sv + off * 0.7))
    return uv, src

def tris(p):
    nu, nv, P = p['nu'], p['nv'], p['P']; out = []
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i; b = a + 1; d = a + nu + 1; c = d + 1
            for t in ((a, b, c), (a, c, d)):
                if (P[t[1]] - P[t[0]]).cross(P[t[2]] - P[t[0]]).length < 1e-10: continue
                out.append((t[0], t[2], t[1]) if p['flip'] else t)
    return out

def fix_winding(p):
    """Make winding agree with the authored normals."""
    p['flip'] = False
    s = 0.0
    for a, b, c in tris(p):
        s += (p['P'][b] - p['P'][a]).cross(p['P'][c] - p['P'][a]).dot(p['N'][a])
    p['flip'] = s < 0

def normalise(m, size):
    pts = [q for p in m.patches for q in p['P']]
    lo = Vector([min(q[i] for q in pts) for i in range(3)]); hi = Vector([max(q[i] for q in pts) for i in range(3)])
    c = (lo + hi) / 2
    if m.key == 'guli': c = Vector()  # the glass stays centred
    ext = hi - lo; k = size / max(ext)
    for p in m.patches:
        p['P'] = [(q - c) * k for q in p['P']]
        if 'planar' in p: p['planar'] *= k
    m.parts = [(x * k, y * k, z * k, t) for x, y, z, t in m.parts]
    m.size = list(ext * k); m.body = [m.body[0] * k, m.body[1] * k]
    m.half = -min((q.y - c.y) * k for q in pts)

# ---------------------------------------------------------------- blender objects
B = lambda v: (v.x, -v.z, v.y)

def to_object(m, rects):
    verts, faces, fm, uvs, srcs, decs, nrm, wear = [], [], [], [], [], [], [], []
    names = []
    for p in m.patches:
        if p['mat'] == 'glass': continue
        if p['mat'] not in names: names.append(p['mat'])
        uv, src = patch_uv(p, rects); base = len(verts)
        verts += [B(q) for q in p['P']]; nrm += [B(n) for n in p['N']]; wear += p['W']
        uvs += uv; srcs += src; decs += p['D']
        for t in tris(p): faces.append(tuple(base + i for i in t)); fm.append(names.index(p['mat']))
    me = bpy.data.meshes.new(m.key); me.from_pydata(verts, [], faces)
    for n in names: me.materials.append(MATS[n].m)
    me.polygons.foreach_set('material_index', fm)
    me.polygons.foreach_set('use_smooth', [True] * len(faces))
    li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li)
    for n, d in (('atlas', uvs), ('src', srcs), ('decal', decs)):
        l = me.uv_layers.new(name=n); l.data.foreach_set('uv', np.array(d, np.float32)[li].ravel())
    me.uv_layers.active = me.uv_layers['atlas']; me.uv_layers['atlas'].active_render = True
    me.attributes.new('wear', 'FLOAT', 'POINT').data.foreach_set('value', wear)
    me.normals_split_custom_set_from_vertices(nrm)
    o = bpy.data.objects.new(m.key, me); bpy.context.scene.collection.objects.link(o)
    return o

def tangents(P, N, UV, T):
    P, N, UV, T = map(np.asarray, (P, N, UV, T))
    e1, e2 = P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]
    d1, d2 = UV[T[:, 1]] - UV[T[:, 0]], UV[T[:, 2]] - UV[T[:, 0]]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; r = 1 / np.where(abs(det) < 1e-12, 1e-12, det)
    t = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) * r[:, None]; b = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) * r[:, None]
    ta, ba = np.zeros_like(P), np.zeros_like(P)
    for k in range(3): np.add.at(ta, T[:, k], t); np.add.at(ba, T[:, k], b)
    ta -= N * (ta * N).sum(1, keepdims=True)
    ta /= np.maximum(np.linalg.norm(ta, axis=1, keepdims=True), 1e-12)
    sg = np.where((np.cross(N, ta) * ba).sum(1) < 0, -1.0, 1.0)
    return np.concatenate([ta, sg[:, None]], 1)

blob = bytearray()
def put(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o

def export(m, rects, glass):
    P, N, UV, C, K, T = [], [], [], [], [], []
    for p in m.patches:
        if (p['mat'] == 'glass') != glass: continue
        base = len(P); uv, _ = patch_uv(p, rects)
        mt = MATS.get(p['mat'])
        col = mt.col if mt else 0xffffff
        P += [tuple(q) for q in p['P']]; N += [tuple(n) for n in p['N']]; UV += uv
        C += [((col >> 16) & 255, (col >> 8) & 255, col & 255, 255)] * len(uv)
        K += [(mt.kind if mt else GLASS, int((mt.emit if mt else 0) * 100), p['part'], round(255 * p['D'][i][0]) if mt and mt.kind == VANE else 0) for i in range(len(uv))]
        T += [tuple(base + i for i in t) for t in tris(p)]
    if not P: return None
    P, N, UV = np.array(P, np.float32), np.array(N, np.float32), np.array(UV, np.float32)
    T = np.array(T, np.int32)
    q8 = lambda a: np.round(np.clip(a, -1, 1) * 127).astype(np.int8)
    return dict(verts=len(P), tris=len(T), pos=put(P), nrm=put(q8(np.concatenate([N, np.zeros((len(N), 1))], 1))),
                tan=put(q8(tangents(P, N, UV, T))), uv=put(np.round(UV * 65535).astype(np.uint16)),
                col=put(np.array(C, np.uint8)), kind=put(np.array(K, np.uint8)), idx=put(T.astype(np.uint16)))

# ---------------------------------------------------------------- run
bpy.ops.wm.read_factory_settings(use_empty=True)
SMUDGE, BRUSH, GRAIN = prep('Metal032'), prep('Metal009'), prep('Wood049')
WEAR = new_image('wear', load(scan('PaintedMetal004', 'Metalness')))
JADE = 0x1e9470
Mat('jade', ENAMEL, JADE, 0.13, 0, SMUDGE, 0.8, var=0.16, rvar=0.2, bump=0.35, wear=0.4)
Mat('ivory', ENAMEL, 0xe4d6b4, 0.13, 0, SMUDGE, 0.8, var=0.12, rvar=0.2, bump=0.35, wear=0.25)
Mat('jadeband', BAND, JADE, 0.16, 0, SMUDGE, 0.8, var=0.14, rvar=0.2, bump=0.3)
Mat('badge', BAND, 0xe6dcc2, 0.25, 0, SMUDGE, 1.2)
Mat('cream', BAND, 0xe2d6b8, 0.16, 0, SMUDGE, 0.8, var=0.12, rvar=0.2, bump=0.3)
Mat('inner', ENAMEL, 0xd8d4c8, 0.25, 0, SMUDGE, 1.2)
Mat('brass', METAL, 0xdcb070, 0.32, 1, BRUSH, 1.5, var=0.25, rvar=0.3, bump=0.4)
Mat('wood', WOOD, 0x7a4424, 0.42, 0, GRAIN, 2.0, var=0.6, rvar=0.3, bump=0.5)
Mat('redwood', WOOD, 0x8e2a1e, 0.4, 0, GRAIN, 2.0, var=0.45, rvar=0.3, bump=0.5)
Mat('seam', SEAM, 0xffa040, 0.4, 0, SMUDGE, 1.0, var=0.05, emit=1.8)
Mat('vane', VANE, 0x00c8b4, 0.3, 0, SMUDGE, 1.0, var=0.5, emit=1.0, extra=vane_extra(False))
Mat('vane_gold', VANE, 0xffa000, 0.3, 0, SMUDGE, 1.0, var=0.5, emit=1.0, extra=vane_extra(True))

SIZES = {'guli': 0.6, 'tingkat': 1.2, 'tingkat3': 1.45}
levels = [[guli(l), tingkat(2, l), tingkat(3, l)] for l in range(3)]
for lv in levels:
    for m in lv:
        normalise(m, SIZES[m.key])
        for p in m.patches: fix_winding(p)
rects = pack(levels[0])
if A.dry:
    for l, lv in enumerate(levels): print('count', l, [(m.key, sum(len(tris(p)) for p in m.patches)) for m in lv])
    sys.exit(0)

sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
sc.render.bake.margin = 8; sc.render.bake.use_clear = True
sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = 0.35
objs = []
for i, m in enumerate(levels[0]):
    o = to_object(m, rects); o.location.x = i * 4; objs.append(o)
bpy.ops.object.select_all(action='DESELECT')
for o in objs: o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
bpy.ops.object.join()

def bake(mode, kind, samples, data=True):
    img = bpy.data.images.new(mode, A.res, A.res, alpha=False)
    img.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    for mt in MATS.values(): mt.mode(mode, img)
    sc.cycles.samples = samples
    bpy.ops.object.bake(type=kind)
    print('baked', mode, flush=True)
    return img

def save(img, name):
    img.filepath_raw = os.path.abspath(os.path.join(A.out, name)); img.file_format = 'JPEG'
    img.save(filepath=img.filepath_raw, quality=90)

def down(a, n):
    k = a.shape[0] // n
    return a.reshape(n, k, n, k, -1).mean((1, 3))
col = bake('color', 'EMIT', 4, False)
save(col, 'albedo.jpg')
orm = pixels(bake('orm', 'EMIT', 4))
ao = pixels(bake('ao', 'AO', A.samples))
save(new_image('orm2', np.stack([ao[..., 0], orm[..., 1], orm[..., 2]], -1)), 'orm.jpg')
nrm = bake('normal', 'NORMAL', 8)
save(nrm, 'normal.jpg')
# Medium set: metalness comes from the vertex kind, so two smaller maps suffice.
col.scale(A.res // 2, A.res // 2); save(col, 'albedo-m.jpg')
save(new_image('datam', down(np.stack([ao[..., 0], orm[..., 1], pixels(nrm)[..., 0]], -1), A.res // 4)), 'data-m.jpg')
if A.blend: bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(A.blend))

head = {}
for lname, lv in zip(('rich', 'lod0', 'lod1'), levels):
    for m in lv:
        head.setdefault(m.key, {})[lname] = dict(size=m.size, body=m.body, half=m.half, parts=m.parts,
                                                 solid=export(m, rects, False), glass=export(m, rects, True))
        print(m.key, lname, head[m.key][lname]['solid']['tris'], (head[m.key][lname]['glass'] or {}).get('tris', 0))
js = json.dumps(head).encode(); js += b' ' * (-len(js) % 4)
open(os.path.join(A.out, 'pickups.bin'), 'wb').write(struct.pack('<4sI', b'PICK', len(js)) + js + bytes(blob))
