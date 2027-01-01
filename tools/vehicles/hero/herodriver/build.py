"""Build one suited driver in Blender.
blender -b -P build.py -- --spec spec.json --work DIR --scans DIR --deps DIR --out FILE [--preview] [--res 2048]"""
import argparse, json, os, subprocess, sys, time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('--spec'); ap.add_argument('--work'); ap.add_argument('--scans'); ap.add_argument('--deps'); ap.add_argument('--out')
ap.add_argument('--preview', action='store_true'); ap.add_argument('--res', type=int, default=2048)
ap.add_argument('--blend'); ap.add_argument('--clay', action='store_true', help='render the bare suit mesh and stop')
A = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
sys.path.insert(0, HERE)
if A.deps:
    sys.path.append(A.deps)

from PIL import Image
from scipy import ndimage
from hd.core import *
from hd.body import Rig, Body
from hd.folds import SuitFolds
from hd.mesh import CLS, Skin, Geo, tangents, unwrap, pack, rasterize
from hd.tex import Texels, Scans
from hd.helmet import make_helmet
from hd.extremities import make_hands, make_boots
from hd.gear import make_gear, suit_skin
from hd.suit import suit_painter
from hd.jacket import Jacket
from hd.raceleather import RaceLeather
from hd import bl
import bpy

BUDGET = [70000, 29500, 5000, 1200]
NAMES = ['hero', 'medium', 'lod1', 'lod2']
t0 = time.time()
log = lambda *a: print(f'[{time.time() - t0:6.1f}]', *a, flush=True)
os.makedirs(A.work, exist_ok=True)
W = lambda f: os.path.join(A.work, f)

data = json.load(open(A.spec))
spec = data['spec']
rig = Rig(data)
body = Body(spec, rig)
shell, hparts = make_helmet(spec, rig)
gparts, strap_edge = make_gear(spec, rig, body)
folds = SuitFolds(body, int(spec['number']) + 1, body.straps)
painter = suit_painter(spec, rig, body, folds, strap_edge)
scans = Scans(A.scans)
parts = hparts + gparts + make_hands(spec, rig, data['grip']) + make_boots(spec, rig)
jacket = Jacket(spec, rig, body, folds, scans) if rig.T.get('layered') and spec['suit']['jacket'] else None
if rig.T.get('raceLeather'):
    jacket = RaceLeather(spec, rig, body, scans)
if jacket:
    parts = jacket.parts(parts, shell)
bl.reset()
log('parts', len(parts))

# ---- geometry budget ----
def count(lod, k):
    return sum(len(p.geo(rig, lod, k).f) * (2 if p.mirror else 1) for p in parts if lod in p.lods)

grids, suit_target = [], []
for lod in range(4):
    k = 1.0
    n = count(lod, k)
    share = (jacket.share if jacket else [0.4, 0.42, 0.5, 0.6])[lod]
    while n > BUDGET[lod] * share and k > 0.3:
        k *= 0.92
        n = count(lod, k)
    grids.append([(p, p.geo(rig, lod, k)) for p in parts if lod in p.lods])
    suit_target.append(BUDGET[lod] - n - (jacket.slack[lod] if jacket else 0))
log('suit targets', suit_target)

# ---- suit mesh: sculpt the relief into a dense surface, then reduce it ----
def reduce(v, f, n, target):
    v.astype(np.float32).tofile(W('s_pos'))
    f.astype(np.uint32).tofile(W('s_idx'))
    np.hstack([n, np.zeros((len(v), 2))]).astype(np.float32).tofile(W('s_attr'))
    json.dump({'targets': [target]}, open(W('simplify.json'), 'w'))
    subprocess.run(['node', os.path.join(HERE, 'meshopt.mjs'), 'simplify', A.work], check=True)
    return np.unique(np.fromfile(W('s_out0'), np.uint32), return_inverse=True)


if jacket:
    v, vd, f, n, nd = jacket.mesh(bl.decimate, reduce, suit_target[0])
else:
    v, f = isosurface(body.sdf, [-0.4, 0.2, -0.64], [0.4, 0.92, 0.48], 0.004)
    v, f = bl.decimate(v, f, len(f), 4)
    v = project(body.sdf, v, 0, 2)
    n = gradient(body.sdf, v, 0.003)
    c = body.coords(v)
    disp = painter.relief(Texels(v, n, np.zeros((len(v), 2)), (1, 1), 0.004, scans), c)
    disp = smooth_attr(disp[:, None], f, 2)[:, 0]
    vd = v + n * disp[:, None]
    # tilt the smooth body normal by what the displacement changed
    tilt = vertex_normals(vd, f) - vertex_normals(v, f)
    nd = norm(n + smooth_attr(tilt, f, 2))
    used, inv = reduce(vd, f, nd, suit_target[0])
    f = inv.reshape(-1, 3).astype(np.int64)
    v, vd, n, nd = v[used], vd[used], n[used], nd[used]
    c = {k: a[used] for k, a in c.items()}
if A.clay:
    ob = bl.make('clay', vd, f, n=nd)
    ob.data.materials.append(bl.material('clay', (0.45, 0.45, 0.45), 0.7))
    bl.preview(W('clay'), [(165, 12, 1.7, (0, 0.66, 0.15)), (35, 12, 1.7, (0, 0.64, 0.05)), (90, 8, 2.2, (0, 0.6, -0.08)), (60, 25, 1.2, (0.15, 0.52, -0.1))], 560, 12)
    sys.exit(0)
vm, fu, suv = unwrap(v, f)
log('suit', len(fu))

# ---- atlas ----
N = A.res
owners = [p for p in parts if p.share is None]
quad = np.array([[0, 1, 2], [0, 2, 3]])
islands = [(suv * 1.15, fu)] + [(np.array([[0, 0], [1, 0], [1, 1], [0, 1]], float) * np.array(p.size) * p.density, quad) for p in owners]
packed, tpu = pack(islands, N, max(4, N // 340))
log('texels per metre', round(tpu))
for p, q in zip(owners, packed[1:]):
    p.xf = (q[0], q[1] - q[0], q[3] - q[0])
for p in parts:
    if p.share is not None:
        p.xf = p.share.xf
to_atlas = lambda p, uv: p.xf[0] + uv[:, :1] * p.xf[1] + uv[:, 1:] * p.xf[2]

# suit LODs share the atlas
suv_a = packed[0]
vd[vm].astype(np.float32).tofile(W('s_pos'))
fu.astype(np.uint32).tofile(W('s_idx'))
np.hstack([nd[vm], suv_a]).astype(np.float32).tofile(W('s_attr'))
json.dump({'targets': suit_target[1:]}, open(W('simplify.json'), 'w'))
subprocess.run(['node', os.path.join(HERE, 'meshopt.mjs'), 'simplify', A.work], check=True)
suit_f = [fu] + [np.fromfile(W(f's_out{i}'), np.uint32).reshape(-1, 3).astype(np.int64) for i in range(3)]
suit_W = (jacket.W if jacket else smooth_attr(suit_skin(body, c), f, 8))[vm]
suit_cls = 'leather' if spec['suit']['fabric'] in ('leather', 'perforated') else 'cloth'


def assemble(lod, for_bake=False):
    """One merged mesh. for_bake keeps a single copy of shared islands and the undisplaced suit."""
    items = [(Geo((v if for_bake else vd)[vm], suit_f[lod], (n if for_bake else nd)[vm], suv_a, suv, suit_W), suit_cls, -1, 1.0)]
    src = [(p, p.geo(rig, 0, 1.0)) for p in owners] if for_bake else grids[lod]
    for p, g in src:
        pid = owners.index(p.share or p)
        G = Geo(g.v, g.f, g.n, to_atlas(p, g.uv), g.st, g.W)
        items.append((G, p.cls, pid, p.ao))
        if p.mirror and not for_bake:
            items.append((G.mirrored(rig), p.cls, pid, p.ao))
    out = {k: [] for k in ('v', 'f', 'n', 'uv', 'st', 'W', 'cls', 'pid', 'ao')}
    o = 0
    for g, cl, pid, ao in items:
        used, inv = np.unique(g.f, return_inverse=True)
        for k in ('v', 'n', 'uv', 'st', 'W'):
            out[k].append(getattr(g, k)[used])
        out['f'].append(inv.reshape(-1, 3) + o)
        if jacket and pid == -1:
            out['cls'].append(jacket.cls[vm][used])
            out['pid'].append(np.where(vm[g.f[:, 0]] >= jacket.nb, -2, -1))
        else:
            out['cls'].append(np.tile(CLS[cl], (len(used), 1)))
            out['pid'].append(np.full(len(g.f), pid))
        out['ao'].append(np.full(len(used), ao))
        o += len(used)
    M = {k: np.concatenate(a) for k, a in out.items()}
    M['t'] = tangents(M['v'], M['f'], M['n'], M['uv'])
    return M


# ---- textures ----
B = assemble(0, True)
tri, bc = rasterize(B['uv'], B['f'], N)
mask = tri >= 0
ys, xs = np.nonzero(mask)
T_i = tri[mask]
w1, w2 = bc[mask][:, 0:1].astype(float), bc[mask][:, 1:2].astype(float)
w0 = 1 - w1 - w2
F3 = B['f'][T_i]
interp = lambda a: a[F3[:, 0]] * w0 + a[F3[:, 1]] * w1 + a[F3[:, 2]] * w2
P, Nn, ST, AO = interp(B['v']), norm(interp(B['n'])), interp(B['st']), interp(B['ao'][:, None])[:, 0]
pid = B['pid'][T_i]
log('raster', mask.mean())

col = np.zeros((len(P), 3)); rgh = np.zeros(len(P)); met = np.zeros(len(P)); occ = np.ones(len(P)); hgt = np.zeros(len(P))
jobs = [(-1, jacket.paint_inner if jacket else painter, (1, 1), 1.15)] + ([(-2, jacket.paint, (1, 1), 1.15)] if jacket else []) + [(i, p.paint, p.size, p.density) for i, p in enumerate(owners)]
for i, fn, size, dens in jobs:
    m = np.nonzero(pid == i)[0]
    for s in range(0, len(m), 150000):
        j = m[s:s + 150000]
        T = Texels(P[j], Nn[j], ST[j], size, 1.2 / (tpu * dens), scans)
        fn(T)
        col[j], rgh[j], met[j], occ[j], hgt[j] = T.c, T.r, T.m, T.ao, T.h
pid = np.maximum(pid, -1)
log('painted')

# metres per texel along each image axis, per triangle
tv, tu = B['v'][B['f']], B['uv'][B['f']] * N
e1, e2, d1, d2 = tv[:, 1] - tv[:, 0], tv[:, 2] - tv[:, 0], tu[:, 1] - tu[:, 0], tu[:, 2] - tu[:, 0]
det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
inv = 1 / np.where(np.abs(det) < 1e-9, 1e-9, det)
mu = np.clip(length((e1 * d2[:, 1:] - e2 * d1[:, 1:]) * inv[:, None]), 2e-4, 0.02)
mv = np.clip(length((e2 * d1[:, :1] - e1 * d2[:, :1]) * inv[:, None]), 2e-4, 0.02)

_, (iy, ix) = ndimage.distance_transform_edt(~mask, return_indices=True)


def img(a):
    I = np.zeros((N, N) + a.shape[1:])
    I[ys, xs] = a
    return I[iy, ix]


H = img(hgt)
gy, gx = np.gradient(H)
nx = np.clip(-gx[ys, xs] / mu[T_i], -1.5, 1.5)
ny = np.clip(-gy[ys, xs] / mv[T_i], -1.5, 1.5)
nrm = norm(np.stack([nx, ny, np.ones_like(nx)], 1))

# ---- Cycles ambient occlusion with a stand-in seat ----
full = assemble(1)
hero = assemble(0)
bake_ob = bl.make('driver', hero['v'], hero['f'], hero['uv'] * np.array([1, -1]) + np.array([0, 1]), hero['n'])
occ_v, occ_f = isosurface(lambda p: np.minimum(sd_box(p, V(0, 0.27, 0.1), V(0.3, 0.03, 0.35), 0.01), sd_box(p, V(0, 0.45, 0.42), V(0.25, 0.15, 0.03), 0.01)),
                          [-0.4, 0.2, -0.3], [0.4, 0.7, 0.5], 0.02)
seat = bl.make('seat', occ_v, occ_f)
ao_img = bl.bake_ao(bake_ob, N // 2, 0.3, 64)
bake_ob.data.materials.clear()
near_img = bl.bake_ao(bake_ob, N // 2, 0.05, 48)  # contact shadows in folds and beside straps
bl.remove(seat)
log('ao baked')
ao_img = ndimage.zoom(ndimage.gaussian_filter(ao_img, 0.7), 2, order=1)
ao_t = ao_img[ys, xs]
# texels hidden inside overlaps can bake black; keep a floor
near_t = ndimage.zoom(ndimage.gaussian_filter(near_img, 0.8), 2, order=1)[ys, xs]
ao = mix(1.0, np.clip(0.2 + 0.8 * ao_t, 0, 1) * (0.45 + 0.55 * np.clip(near_t, 0, 1)), AO) * occ
# sky visibility: the cockpit walls shade the lower body and downward faces
sky = (0.78 + 0.22 * sm(-0.6, 0.6, Nn[:, 1])) * (0.75 + 0.25 * sm(0.4, 0.75, P[:, 1]))
ao = ao * np.where(pid == -1, sky, 1.0)
col = col * np.where(pid == -1, 0.9 + 0.15 * sky, 1.0)[:, None]


def save(name, a, q):
    I = (np.clip(img(a), 0, 1) * 255 + 0.5).astype(np.uint8)
    im = Image.fromarray(I)
    im.save(W(name + '.png'))
    im.save(W(name + '.webp'), quality=q, method=5)
    return im


save('albedo', np.clip(col, 0, 0.9), 88)
save('normal', nrm * 0.5 + 0.5, 85)
save('orm', np.stack([ao, np.clip(rgh, 0.05, 1), met], 1), 85)

# tiling detail grain from the suit scan: rg slope, b tone
sc = scans[getattr(jacket, 'grain', 'suit')]
hh = ndimage.gaussian_filter(sc.maps[1], 1.5, mode='wrap')
dy, dx = np.gradient(hh)
k = 0.12 / max(dx.std(), 1e-4)
det_img = np.stack([0.5 - dx * k, 0.5 - dy * k, 0.5 + 0.15 * np.clip(sc.maps[0], -3, 3)], -1)
Image.fromarray((np.clip(det_img, 0, 1) * 255).astype(np.uint8)).resize((256, 256), Image.LANCZOS).save(W('detail.webp'), quality=85)
log('textures saved')

# ---- pack ----
lods = [hero, full, assemble(2), assemble(3)]
for i, M in enumerate(lods):
    S = Skin(rig, len(M['v'])); S.W = M['W']
    si, sw = S.top4()
    q8 = lambda a: np.clip(np.round(a * 127), -127, 127).astype(np.int8)
    streams = {
        'pos': np.hstack([np.round(M['v'] / 2 * 32767), np.zeros((len(M['v']), 1))]).astype(np.int16),
        'nor': np.hstack([q8(M['n']), np.zeros((len(M['v']), 1), np.int8)]),
        'tan': q8(M['t']),
        'uv': np.round(np.clip(M['uv'], 0, 1) * 65535).astype(np.uint16),
        'si': si, 'sw': sw,
        'cls': np.round(M['cls'] * 255).astype(np.uint8),
    }
    for kk, a in streams.items():
        np.ascontiguousarray(a).tofile(W(f'l{i}_{kk}'))
    M['f'].astype(np.uint32).tofile(W(f'l{i}_idx'))
header = {'id': spec['id'], 'overrides': rig.overrides(), 'bones': rig.extras, 'boneOpts': rig.bone_opts,
          'iridescence': spec['helmet']['iridescence'], 'matte': spec['helmet']['matte'], 'detail': round(tpu / 0.06)}
json.dump({'lods': NAMES, 'streams': {'pos': 8, 'nor': 4, 'tan': 4, 'uv': 4, 'si': 4, 'sw': 4, 'cls': 4},
           'images': ['albedo.webp', 'normal.webp', 'orm.webp', 'detail.webp'], 'header': header}, open(W('pack.json'), 'w'))
subprocess.run(['node', os.path.join(HERE, 'meshopt.mjs'), 'pack', A.work, A.out], check=True)

if A.preview or A.blend:
    bl.remove(bake_ob)
    M = lods[0]
    ob = bl.make('driver', M['v'], M['f'], M['uv'] * np.array([1, -1]) + np.array([0, 1]), M['n'])
    mat = bl.material('driver')
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']

    def tex(name, data=False):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(W(name + '.png'))
        if data:
            t.image.colorspace_settings.name = 'Non-Color'
        return t
    nt.links.new(tex('albedo').outputs[0], bsdf.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex('orm', True).outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs[1], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs[2], bsdf.inputs['Metallic'])
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tex('normal', True).outputs[0], nm.inputs['Color'])
    nt.links.new(nm.outputs[0], bsdf.inputs['Normal'])
    ob.data.materials.append(mat)
    if A.blend:
        bpy.ops.wm.save_as_mainfile(filepath=A.blend)
    if A.preview:
        bl.preview(W('prev'), [(160, 12, 1.8, (0, 0.75, 0.15)), (35, 10, 1.8, (0, 0.75, 0.05)), (90, 6, 2.4, (0, 0.65, -0.1)), (-30, 6, 0.9, (0, 0.97, 0.17))])
log('done')
