"""Bakes a kit scene down to one atlas: albedo, normals, roughness, occlusion, sky bounce and night light."""
import os, time, json, math
import bpy
import numpy as np
import cv2
from scipy import ndimage
import scene as S
from kit import pack, atlas_uv


def coll(name):
    c = bpy.data.collections.new(name); bpy.context.scene.collection.children.link(c); return c


def show(objs, on):
    for o in objs:
        if o is not None: o.hide_render = not on


class Baker:
    def __init__(self, k, size=2048, lsize=1024, work='/tmp/baked', q=1.):
        self.k, self.size, self.lsize, self.work, self.q = k, size, lsize, work, q
        os.makedirs(work, exist_ok=True)
        r = size // lsize; self.density = pack(k.charts, size, pad=max(4, 2 * r, size // 1024 * 2), minpx=2 * r)
        print(f'[baked] {len(k.charts)} charts, {self.density:.1f} px/m, tris {[k.tris(m) for m in (1, 2, 4)]}', flush=True)
        self.sc = S.reset(); S._models.clear(); self.lib = S.Lib(k.mats)
        b = self.sc.render.bake; b.margin = 0; b.use_clear = False
        self.sc.cycles.use_adaptive_sampling = False
        # full-detail sources per group
        self.src = {}
        for g in k.groups:
            o = S.hi_object(k, self.lib, g, clear=False)
            self.src[g] = ([o] if o else []) + S.props(k, g)
        self.lo = {}; self.far = {}
        for g in k.groups:
            o = S.lo_object(k, self.lib, size, f'lo{g}', 1, lambda c: c.group == g)
            if o: self.lo[g] = o
            o = S.lo_object(k, self.lib, size, f'far{g}', 6, lambda c: c.group == g and not any(p[0] & 1 for p in c.parts))
            if o: self.far[g] = o
        show(self.far.values(), False)
        # copies that reuse texels still shade their neighbours
        self.copies = [S.lo_object(k, self.lib, size, 'copies', 1, copies=True)]; show(self.copies, False)
        self.lamps = S.add_lights(k)
        self.ground = self._ground()

    def _ground(self):
        g = self.k.ground if hasattr(self.k, 'ground') else None
        m = bpy.data.materials.new('ground'); m.use_nodes = True
        p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (.32, .31, .29, 1); p.inputs['Roughness'].default_value = .9
        P = np.array(g if g else [(-200, -200), (200, -200), (200, 200), (-200, 200)], float)
        P = np.hstack([P, np.full((len(P), 1), -.02)]); T = [(0, i, i + 1) for i in range(1, len(P) - 1)]
        return S.mesh('ground', P, np.tile([0, 0, 1.], (len(P), 1)), T, [0] * len(T), [m])

    def img(self, name, n):
        im = bpy.data.images.get(name)
        if im: bpy.data.images.remove(im)
        im = bpy.data.images.new(name, n, n, alpha=True, float_buffer=True); im.generated_color = (0, 0, 0, 0); im.colorspace_settings.name = 'Non-Color'
        return im

    def _bake(self, kind, target, sources=(), g=0, samples=4, **kw):
        sc = self.sc; sc.cycles.samples = max(1, int(samples * self.q)) if samples > 4 else samples
        for o in bpy.context.view_layer.objects: o.select_set(False)
        b = sc.render.bake
        if sources:
            out, depth, _ = self.k.groups[g]
            for o in sources: o.select_set(True)
            b.use_selected_to_active = True; b.cage_extrusion = out; b.max_ray_distance = out + depth
        else: b.use_selected_to_active = False
        target.select_set(True); bpy.context.view_layer.objects.active = target
        bpy.ops.object.bake(type=kind, **kw)

    def run(self, name, n, kind, samples, mode='shade', view=None, **kw):
        """One pass over every group. `view` = (kind, kw) overrides the pass for 'view' groups."""
        t = time.time(); f = f'{self.work}/{name}.npy'
        if os.path.exists(f) and os.environ.get('BAKED_REUSE'): return np.load(f)
        im = self.img(name, n); self.lib.target(im); self.lib.mode(mode)
        allsrc = [o for L in self.src.values() for o in L]; alldst = list(self.lo.values())
        # direct faces: the game mesh stands in for the shared surfaces
        show(self.src[0], False); show(alldst, True); show(self.copies, mode == 'shade')
        if 0 in self.lo:
            self._bake(kind, self.lo[0], samples=samples, **kw)
        if 0 in self.far:
            show([self.far[0]], True); self._bake(kind, self.far[0], samples=samples, **kw); show([self.far[0]], False)
        # projected faces
        show(self.src[0], True); show(alldst, False); show(self.copies, False)
        for g, key in self.k.groups.items():
            if not g or not (self.src[g] or key[2] == 'far'): continue
            src = [o for o in self.src[g] if o.type == 'MESH'] if key[2] != 'far' else [o for o in allsrc if o.type == 'MESH']
            kk, kwa = (view if view and key[2] == 'view' else (kind, kw))
            for d in (self.lo.get(g), self.far.get(g)):
                if d is None: continue
                show([d], True); self._bake(kk, d, src, g, samples, **kwa); show([d], False)
        show(alldst, True); self.lib.mode('shade')
        a = np.empty(n * n * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(n, n, 4)[::-1].copy()
        bpy.data.images.remove(im); np.save(f, a)
        print(f'[baked] {name} {time.time() - t:.0f}s', flush=True)
        return a

    def all(self, ao_dist=1.5):
        n, l = self.size, self.lsize; R = {}
        show(self.lamps, False); self.lib.lights(0); S.sky((0, 0, 0), 0)
        R['col'] = self.run('col', n, 'EMIT', 4, 'col')
        R['rough'] = self.run('rough', n, 'EMIT', 2, 'rough')
        R['nrm'] = self.run('nrm', n, 'NORMAL', 8)
        if any(m.kw.get('alpha') for m in self.k.mats.values()): R['alpha'] = self.run('alpha', n, 'EMIT', 4, 'alpha')
        self.sc.world.light_settings.distance = ao_dist; self.lib.flat()
        R['ao'] = self.run('ao', l, 'AO', 32)
        # sky light with and without interreflection
        self.lib.diffuse(True)
        S.sky((1, 1, 1), 1)
        R['sky'] = self.run('sky', l, 'DIFFUSE', 48, pass_filter={'DIRECT'})
        R['bounce'] = self.run('bounce', l, 'DIFFUSE', 64, pass_filter={'INDIRECT'})
        S.sky((0, 0, 0), 0); show(self.lamps, True); self.lib.lights(1)
        R['night'] = self.run('night', l, 'DIFFUSE', 96, pass_filter={'DIRECT', 'INDIRECT'})
        show(self.lamps, False)
        R['emit'] = self.run('emit', l, 'EMIT', 4, 'emit')
        return R


def fill(a, mask):
    """Extend covered texels outward."""
    idx = ndimage.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return a[idx[0], idx[1]]


def denoise(a, mask, r=2):
    """Edge-aware smoothing inside coverage."""
    x = fill(a, mask).astype(np.float32); s = np.sqrt(np.maximum(x, 0))
    y = cv2.bilateralFilter(s, 2 * r + 3, .25, r)
    return y * y


def chart_map(k, size, fn, ch=1, default=0., packed=None):
    """Rasterise a per-chart constant at `size`; charts were packed at `packed`."""
    r = (packed or size) // size
    out = np.full((size, size, ch), default, np.float32); m = np.zeros((size, size), bool)
    for c in k.charts:
        x0, y0 = c.x // r, size - (c.y + c.ph) // r; sl = np.s_[y0:max(y0 + 1, size - c.y // r), x0:max(x0 + 1, (c.x + c.pw) // r)]
        out[sl] = fn(c); m[sl] = True
    return fill(out, m)
