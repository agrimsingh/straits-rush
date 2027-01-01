"""The Creature container and the bake pipeline."""
import time
from dataclasses import dataclass
import numpy as np
import xatlas
from scipy.spatial import cKDTree
from scipy import ndimage

from . import kernel as K
from .mesh import Mesh, mesh_sculpt, simplify_zoned, merge, adjacency, smooth_field, vertex_normals, node_call
from .rig import Skeleton, mirror_name, auto_weights, chain_weights, top4
from .surface import Texels
from .sculpt import norm, v3
from .tex import raster_uv, tri_frames, ortho_frames, ambient_occlusion
from . import geo

BUDGET = (24000, 5000, 1200)


@dataclass
class Part:
    name: str
    paint: object
    sculpt: object = None
    make: object = None            # fn(lod) -> Mesh with 0..1 uv, or None to drop
    tris: tuple = (0, 0, 0)        # per-LOD budget for sculpts (0 = share automatically)
    step: float = 0.004
    share: float = 1.0             # weight in the automatic budget split
    texel: float = 1.0             # texel density multiplier
    tile: tuple = None             # (w,h) texels for explicit parts at 1024
    bone: object = None            # str, list (chain), callable(V)->dense W, or 'skin' (inherit from first sculpt)
    card: bool = False             # alpha-tested, double sided
    ao: float = 1.0
    occluder: bool = True
    lods: tuple = (0, 1, 2)
    relax: int = 3
    skin_iters: int = 14
    late: int = 0                  # explicit part built after sculpts, with this many triangles reserved


class Creature:
    @staticmethod
    def scratch():
        """Throwaway container for helpers that add bones; leaves the current joints in `B` alone."""
        return Creature('scratch', keep_joints=True)

    def __init__(self, id, res=1024, keep_joints=False):
        self.id, self.res = id, res
        self.skel = Skeleton(keep_joints)
        self.parts = []
        self.refine = []      # (lo, hi, step)
        self.focus = []       # (center, radius, share, tex_share)
        self.rigopts = {}
        self.meta = {}
        self.weighers = []   # fn(part, V, W)->W
        self.splitters = []  # fn(mesh)->mesh applied to the first sculpt's LOD0
        self.tile_share = 0.2  # largest share of the atlas given to explicit parts
        self.material = dict(sheen=0.6, sheenColor='#fff4e8', wrap=0.5, catchlight=1.0)

    # ------------------------------------------------------------ authoring
    def bone(self, name, parent, pos, tip=None, mirror=False):
        return self.skel.add(name, parent, pos, tip, mirror)

    def joint(self, name, pos=None, offset=(0, 0, 0), mirror=True):
        """Move a standard joint modestly before sculpting. `ck.rig.B` and `ck.body` follow.
        Keep limbs long enough to reach the wheel."""
        p = self.skel.pos(name) if pos is None else v3(pos)
        self.skel.move(name, p + v3(offset), mirror)

    def chain(self, prefix, parent, points, tip=None, mirror=False):
        return self.skel.chain(prefix, parent, points, tip, mirror)

    def detail_zone(self, center, radius, step=0.0015, share=0.5, tex_share=0.4):
        """Spend `share` of the body triangles and `tex_share` of the atlas inside this sphere."""
        c = v3(center)
        self.refine.append((c - radius, c + radius, step))
        self.focus.append((c, radius, share, tex_share))

    def add_sculpt(self, name, sculpt, paint, **kw):
        p = Part(name, paint, sculpt=sculpt, **kw)
        self.parts.append(p)
        return p

    def add_mesh(self, name, make, paint, tile=(64, 64), bone='head', **kw):
        """make: Mesh or fn(lod)->Mesh|None."""
        if isinstance(make, Mesh):
            m0 = make
            make = lambda lod: m0
        p = Part(name, paint, make=make, tile=tile, bone=bone, **kw)
        p.occluder = kw.get('occluder', False)
        self.parts.append(p)
        return p

    def rig(self, name, mirror=False, **opts):
        """Animator options for an extra bone (see api/rig.md): axis, angle, move, scale, dir,
        stiffness, damping, amount, maxAngle, wind, rest. mirror also sets the L twin."""
        clean = lambda v: [round(float(c), 4) for c in v] if isinstance(v, (list, tuple, np.ndarray)) else v
        self.rigopts[name] = {k: clean(v) for k, v in opts.items()}
        if mirror:
            o = dict(self.rigopts[name])
            for k in ('move', 'dir'):
                if k in o:
                    o[k] = [-o[k][0], o[k][1], o[k][2]]
            if 'axis' in o and 'angle' in o:
                o['axis'] = [o['axis'][0], -o['axis'][1], -o['axis'][2]]
            self.rigopts[mirror_name(name)] = o

    # ------------------------------------------------------------ bake
    def log(self, *a):
        print(f'[{self.id} {time.time() - self._t:6.1f}s]', *a, flush=True)

    def build_meshes(self, budget=BUDGET, draft=False):
        self._t = time.time()
        self.budget = budget
        for p in self.parts:
            p.meshes = {}
            if p.make and not p.late:
                for l in p.lods:
                    m = p.make(l)
                    if m is not None and len(m.f):
                        m = m.copy(); m.normals()
                        p.meshes[l] = m
        sculpt_parts = [p for p in self.parts if p.sculpt is not None]
        for p in sculpt_parts:
            q = 1.6 if draft else 1.0
            ref = [(lo, hi, s * q) for lo, hi, s in self.refine if s < p.step]
            p.target = {}
            p.hi = mesh_sculpt(p.sculpt, p.step * q, ref, relax=p.relax)
            self.log(f'meshed {p.name}: {len(p.hi.f)} tris')
        for l in range(3):
            used = sum(len(p.meshes[l].f) * (2 if p.card else 1) for p in self.parts if p.make and l in p.meshes)
            used += sum(p.late for p in self.parts if l in p.lods)
            act = [p for p in sculpt_parts if l in p.lods]
            used += sum(p.tris[l] for p in act)
            free = max(budget[l] - used - 50, 200)
            auto = [p for p in act if not p.tris[l]]
            wsum = sum(p.share for p in auto) or 1
            for p in act:
                tgt = p.tris[l] or int(free * p.share / wsum)
                p.target[l] = tgt
                if l > 0:
                    p.meshes[l] = None   # derived from the unwrapped LOD0 in lower_lods()
                    continue
                m = simplify_zoned(p.hi, tgt, [(c, r, g) for c, r, g, _ in self.focus])
                p.lod0 = m
                m = m.copy()
                # normals from the field, blended with mesh normals for stability
                mn = vertex_normals(m.v, m.f)
                g = p.sculpt.grad(m.v, h=p.step * 0.4)
                ok = ((g * mn).sum(1) > 0.6)[:, None]
                m.n = np.where(ok, norm(g + 0.25 * mn), mn)
                if p is sculpt_parts[0]:
                    for fn in self.splitters:
                        m = fn(m)
                    p.lod0 = m
                p.meshes[l] = m
        for p in self.parts:
            if p.make and p.late:
                for l in p.lods:
                    m = p.make(l)
                    if m is not None and len(m.f):
                        m = m.copy(); m.normals()
                        p.meshes[l] = m
        self.parts = [p for p in self.parts if not (p.late and 0 not in p.meshes)]

    def unwrap(self):
        """Assign atlas UVs. Sculpts get xatlas charts; explicit parts get rectangles packed among them."""
        res = self.res
        k = res / 1024
        sc_parts = [p for p in self.parts if p.sculpt is not None]
        expl = [p for p in self.parts if p.make]
        zones = []
        for p in sc_parts:
            m = p.meshes[0]
            p.W0 = self.weights(p, m)
            tri = m.v[m.f]
            cen = tri.mean(1)
            ar = 0.5 * np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1)
            gain = np.full(len(m.f), p.texel)
            inside = [np.linalg.norm(cen - c, axis=1) < r for c, r, _, _ in self.focus]
            anyin = np.any(inside, 0) if inside else np.zeros(len(m.f), bool)
            rest_a = ar[~anyin].sum()
            rest_s = max(1 - sum(z[3] for z in self.focus), 0.05)
            for (c, r, _, ts), ins in zip(self.focus, inside):
                if rest_a > 0 and ar[ins].sum() > 0:
                    gain[ins] = p.texel * max(1.0, np.sqrt((ts / ar[ins].sum()) / (rest_s / rest_a)))
            for g in np.unique(gain):
                zones.append((p, np.nonzero(gain == g)[0], g))

        charts = []   # (verts_px, faces) in nominal pixels, plus mapping
        self.texel = 0.001
        zinfo = []
        tile_area = sum(p.tile[0] * p.tile[1] * k * k for p in expl)
        tscale = min(1.0, np.sqrt(self.tile_share * res * res / max(tile_area, 1))) if zones else 1.0
        if zones:
            atlas = xatlas.Atlas()
            area = 0
            for p, fi, g in zones:
                m = p.meshes[0]
                used, inv = np.unique(m.f[fi], return_inverse=True)
                sub = Mesh(m.v[used] * g, inv.reshape(-1, 3))
                area += sub.area()
                atlas.add_mesh(sub.v.astype(np.float32), sub.f.astype(np.uint32))
                zinfo.append((p, used))
            co = xatlas.ChartOptions(); co.max_iterations = 2; co.max_cost = 8.0
            po = xatlas.PackOptions(); po.padding = 4; po.bilinear = True
            po.texels_per_unit = float(np.sqrt((res * res * 0.7 - tile_area * tscale ** 2) / area))
            atlas.generate(co, po)
            self.texel = 1 / atlas.texels_per_unit
            for i, (p, used) in enumerate(zinfo):
                vmap, f, uv = atlas[i]
                charts.append([uv * [atlas.width, atlas.height], f.astype(np.int64), used[vmap]])
        quad = np.array([[0, 0], [1, 0], [1, 1], [0, 1]], float)
        qf = np.array([[0, 2, 1], [0, 3, 2]])
        pk = xatlas.Atlas()
        for pix, f, _ in charts:
            pk.add_uv_mesh(pix.astype(np.float32), f.astype(np.uint32))
        for p in expl:
            pk.add_uv_mesh((quad * np.maximum(np.array(p.tile) * k * tscale, 6)).astype(np.float32), qf.astype(np.uint32))
        po = xatlas.PackOptions(); po.padding = 4; po.bilinear = True; po.texels_per_unit = 1.0
        pk.generate(xatlas.ChartOptions(), po)
        s = (res - 2) / max(pk.width, pk.height)
        self.texel /= s
        full = np.array([pk.width, pk.height])
        pieces = {id(p): [] for p in sc_parts}
        for i, (p, _) in enumerate(zinfo):
            vmap, f, uv = pk[i]
            m = p.meshes[0].take(charts[i][2][vmap], f.astype(np.int64))
            m.uv = (uv * full * s + 1) / res
            m.attrs['src'] = charts[i][2][vmap]
            pieces[id(p)].append(m)
        for p in sc_parts:
            p.meshes[0] = merge(pieces[id(p)])
        self.log(f'atlas charts={pk.chart_count} use={pk.utilization:.2f} texel={self.texel * 1000:.2f}mm')
        for j, p in enumerate(expl):
            vmap, _, uv = pk[len(charts) + j]
            q = np.zeros((4, 2)); q[vmap] = uv * full * s + 1
            o, eu, ev = q[0], q[1] - q[0], q[3] - q[0]
            M = np.stack([eu, ev], 1)
            o = o + (eu / np.linalg.norm(eu) + ev / np.linalg.norm(ev)) * 1.0
            M = np.stack([M[:, c] * (1 - 2 / np.linalg.norm(M[:, c])) for c in range(2)], 1)
            p.tmap = (o, M, np.linalg.inv(M))
            for m in p.meshes.values():
                m.uv = (o + np.clip(m.uv, 0, 1) @ M.T) / res

    def lower_lods(self):
        """Re-target lower sculpt LODs onto the LOD0 atlas by UV-aware simplification."""
        for p in self.parts:
            if p.sculpt is None:
                continue
            m = p.meshes[0]
            for l in (1, 2):
                if l not in p.meshes:
                    continue
                tgt = p.target[l]
                base = m if l == 1 or 1 not in p.meshes else p.meshes[1]
                p.meshes[l] = simplify_uv(base, tgt, [(c, r, 1.6) for c, r, _, _ in self.focus])

    def skin_at(self, P):
        """Dense skin weights of the first sculpt at points P (after meshing, e.g. inside a bone fn)."""
        host = next(q for q in self.parts if q.sculpt is not None)
        if not hasattr(self, '_skin_tree'):
            self._skin_tree = cKDTree(host.lod0.v)
        return host.W0[self._skin_tree.query(P, k=4)[1]].mean(1)

    def weights(self, p, m):
        W = self._weights(p, m)
        for fn in self.weighers:
            W = fn(p, m.v, W)
        return W

    def _weights(self, p, m):
        nb = len(self.skel.bones)
        b = p.bone
        if callable(b):
            return b(m.v)
        if b == 'skin' or (b is None and p.make):
            host = next(q for q in self.parts if q.sculpt is not None)
            _, i = cKDTree(host.lod0.v).query(m.v, k=4)
            return host.W0[i].mean(1)
        if isinstance(b, str):
            W = np.zeros((len(m.v), nb)); W[:, self.skel.index(b)] = 1
            return W
        if isinstance(b, (list, tuple)):
            W = np.zeros((len(m.v), nb))
            cw = chain_weights(self.skel, m.v, list(b))
            for j, n in enumerate(b):
                W[:, self.skel.index(n)] = cw[:, j]
            return W
        return auto_weights(self.skel, p.sculpt, m, iters=p.skin_iters)

    def occlusion_volume(self, step=0.006):
        occ = [p for p in self.parts if p.sculpt is not None and p.occluder]
        lo = np.min([p.hi.v.min(0) for p in occ], 0) - 0.03
        hi = np.max([p.hi.v.max(0) for p in occ], 0) + 0.03
        ax = [np.arange(lo[i], hi[i] + step, step) for i in range(3)]
        vol = np.full([len(a) for a in ax], 1.0, np.float32)
        for p in occ:
            O, N = p.sculpt.compile()
            v = K.eval_grid(O, N, len(O), ax[0], ax[1], ax[2], 0.12, 4)
            np.minimum(vol, np.minimum(v, 0.12), out=vol)
        return vol, lo, step

    def bake(self):
        res = self.res
        occ = [p for p in self.parts if p.sculpt is not None and p.occluder]
        vol = self.occlusion_volume() if occ else None
        self.log('occlusion volume')
        A = np.zeros((res, res, 4), np.float32)
        Bm = np.zeros((res, res, 4), np.float32)
        filled = np.zeros((res, res), bool)
        for pi, p in enumerate(self.parts):
            m = p.meshes[0]
            tri, bary = raster_uv(m.uv * res, m.f.astype(np.int64), res)
            ys, xs = np.nonzero(tri >= 0)
            t = tri[ys, xs].astype(np.int64)
            b = bary[ys, xs].astype(float)
            F = m.f[t]
            at = lambda X: (X[F] * (b[..., None] if X.ndim == 2 else b)).sum(1)
            P, N = at(m.v), norm(at(m.n))
            if p.sculpt is not None:
                sc = p.sculpt
                # snap onto the high-detail surface for sampling
                Ph = P.copy()
                for _ in range(2):
                    d = sc.dist(Ph)
                    Ph -= sc.grad(Ph) * np.clip(d, -0.004, 0.004)[:, None]
                hstep = min([p.step] + [r[2] for r in self.refine]) * 0.6
                Nh = sc.grad(Ph, h=max(hstep, 0.0006), detail=True)
                bad = (Nh * N).sum(1) < 0.3
                Nh[bad] = N[bad]
                src = Source(m, F, b)
                src.flow = default_flow(sc, m)
                eps = max(p.step, 0.003) * 1.5
                cav = np.clip(1 - sc.dist(Ph + Nh * eps) / eps, -1, 1)
                tx = Texels(Ph, Nh, sculpt=sc, src=src, texel=self.texel / 1.5, seed=pi + 1)
                tx.flow = norm(at(src.flow))
                tx.cav = cav
                if vol is not None:
                    ao = ambient_occlusion(m.v, m.n, *vol, maxd=0.3)
                    tx.ao = at(ao) * (1 - 0.5 * np.clip(cav, 0, 1) * 0.6)
            else:
                Nh = N
                src = Source(m, F, b)
                src.flow = np.tile([0, -1.0, 0], (len(m.v), 1))
                tx = Texels(P, N, uv=np.clip((np.c_[xs, ys] + 0.5 - p.tmap[0]) @ p.tmap[2].T, 0, 1), src=src, texel=self.texel, seed=pi + 1)
                if vol is not None and p.ao > 0:
                    tx.ao = at(ambient_occlusion(m.v, m.n, *vol, maxd=0.2, rays=16))
            tx.ao = 1 + (tx.ao - 1) * p.ao
            src.tri, src.res = t, res
            p.paint(tx)
            T, Bt = tri_frames(m.v, m.uv, m.f)
            # height -> gradient in texture space
            H = np.zeros((res, res)); H[ys, xs] = tx.height
            inside = np.zeros((res, res), bool); inside[ys, xs] = True
            gx, gy = height_grad(H, inside)
            tlen = np.linalg.norm(T[t], axis=1) / res
            blen = np.linalg.norm(Bt[t], axis=1) / res
            To, Bo = ortho_frames(N, T[t], Bt[t])
            G = tx.grad + To * (gx[ys, xs] / np.maximum(tlen, 2e-4))[:, None] + Bo * (gy[ys, xs] / np.maximum(blen, 2e-4))[:, None]
            G -= Nh * (G * Nh).sum(1, keepdims=True)
            gl = np.linalg.norm(G, axis=1, keepdims=True)
            G = G * np.minimum(1, 1.2 / np.maximum(gl, 1e-9))
            Nf = norm(Nh - G)
            nx, ny = (Nf * To).sum(1), (Nf * Bo).sum(1)
            s = np.minimum(1, 0.92 / np.maximum(np.hypot(nx, ny), 1e-6))
            # fold some AO into albedo so direct light also gets contact shading
            ao = np.clip(tx.ao * tx.occl, 0, 1)
            alb = np.clip(tx.color * (0.72 + 0.28 * ao)[:, None], 0, 0.85)
            A[ys, xs, :3] = to_srgb(alb)
            A[ys, xs, 3] = np.clip(tx.alpha if p.card else tx.fuzz, 0, 1)
            Bm[ys, xs] = np.c_[nx * s * 0.5 + 0.5, ny * s * 0.5 + 0.5, np.clip(tx.rough, 0.03, 1), ao]
            filled[ys, xs] = True
            # per-vertex material params
            p.vsurf = src.vertex_from_texels(np.c_[tx.metal, tx.gloss, tx.detail, tx.fuzz], [0, 0.5, 0, 0])
            self.log(f'baked {p.name}: {len(P)} texels')
        _, (iy, ix) = ndimage.distance_transform_edt(~filled, return_indices=True)
        self.texA, self.texB = A[iy, ix], Bm[iy, ix]

    def assemble(self):
        out = []
        for l in range(3):
            ms = []
            for p in self.parts:
                if l not in p.meshes or 0 not in p.meshes:
                    continue
                m = p.meshes[l].copy()
                if p.sculpt is not None:
                    W = p.W0[m.attrs['src']]
                else:
                    W = self.weights(p, m)
                j, w = top4(W)
                if l == 0:
                    vs = p.vsurf
                else:
                    vs = p.vsurf[p.tree.query(m.v)[1]]
                n = len(m.v)
                # x metal, y gloss, z detail (fuzz on cards), w card flag
                surf = np.c_[vs[:, 0], vs[:, 1], vs[:, 3] if p.card else vs[:, 2], np.full(n, 1.0 if p.card else 0.0)]
                if not p.card and 'thin' in m.attrs:
                    surf[:, 3] = 0.4 * np.clip(m.attrs['thin'], 0, 1)   # translucency
                m.attrs = dict(j=j, w=w, surf=np.clip(surf, 0, 1))
                if p.card:
                    m = geo.two_sided(m)
                ms.append(m)
            out.append(merge(ms))
        return out

    def run(self, budget=BUDGET, draft=False):
        self.build_meshes(budget, draft)
        self.unwrap()
        self.lower_lods()
        self.bake()
        for p in self.parts:
            p.tree = cKDTree(p.meshes[0].v)
        lods = self.assemble()
        self.log('LODs', [len(m.f) for m in lods])
        return lods


def simplify_uv(m, target, focus=()):
    """Simplify an unwrapped mesh, keeping UVs. Seams are respected first, then relaxed if needed."""
    P = m.v.copy()
    for c, r, gain in focus:
        d = P - c
        dist = np.linalg.norm(d, axis=1)
        P = c + d * (np.where(dist < r, gain, (r * gain + dist - r) / np.maximum(dist, 1e-9)))[:, None]
    attr = np.c_[m.uv * 4, m.n * 0.02].astype(np.float32)
    arrs = dict(idx=m.f.astype(np.uint32).ravel(), pos=P.astype(np.float32), attr=attr)
    for flags in ([], ['Permissive'], ['Permissive', 'Prune']):
        f = node_call('simplify', arrs, target=int(target) * 3, attrWeights=[1, 1, 0.5, 0.5, 0.5], flags=flags)['idx'].astype(np.int64).reshape(-1, 3)
        if len(f) <= target * 1.08:
            break
    used, inv = np.unique(f, return_inverse=True)
    return m.take(used, inv.reshape(-1, 3))


class Source:
    """Link between a part's mesh and its texels, so generators can scatter in 3D."""

    def __init__(self, m, F, b):
        self.v, self.f, self.n = m.v, m.f, m.n
        self.F, self.b, self.uv = F, b, m.uv
        self.density = np.ones(len(m.f))
        self.vscale = None
        key = np.round(m.v * 1e5).astype(np.int64)
        _, self.weld = np.unique(key, axis=0, return_inverse=True)
        self.weld = self.weld.ravel()
        self.nw = self.weld.max() + 1

    def vertex_from_texels(self, X, default=0.0):
        X1 = X.reshape(len(X), -1)
        cnt = np.zeros(self.nw)
        acc = np.zeros((self.nw, X1.shape[1]))
        for i in range(3):
            w = self.weld[self.F[:, i]]
            cnt += np.bincount(w, self.b[:, i], self.nw)
            for c in range(X1.shape[1]):
                acc[:, c] += np.bincount(w, self.b[:, i] * X1[:, c], self.nw)
        out = np.where(cnt[:, None] > 1e-6, acc / np.maximum(cnt, 1e-9)[:, None], default)[self.weld]
        return out[:, 0] if X.ndim == 1 else out

    def texel_size(self, idx):
        a, b, c = (self.v[self.f[:, i]] for i in range(3))
        A3 = np.linalg.norm(np.cross(b - a, c - a), axis=1)
        a, b, c = (self.uv[self.f[:, i]] for i in range(3))
        A2 = np.abs((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])) * self.res ** 2
        sz = np.sqrt(A3 / np.maximum(A2, 1e-9))
        return float(np.percentile(sz[self.tri[idx[::5]]], 30))

    def vertex_flow(self, flow):
        self.flow = norm(self.vertex_from_texels(flow, [0, -1, 0]))


def default_flow(sc, m):
    sh = [s for s in sc.shapes if s.additive]
    if not sh:
        return np.tile([0.0, -1, 0], (len(m.v), 1))
    _, D, par = sc.owner_fields(m.v, sh, margin=0.08)
    W = np.exp(-(D - D.min(1, keepdims=True)) / 0.01)
    out = np.zeros_like(m.v)
    for j, s in enumerate(sh):
        w = W[:, j:j + 1]
        if s.flow is not None:
            d = np.broadcast_to(norm(s.flow), m.v.shape).copy()
            if s.mirror:
                d[m.v[:, 0] < 0, 0] *= -1
        elif s.nodes is not None:
            i = np.clip(par[:, j].astype(int), 0, len(s.nodes) - 1)
            d = s.nodes[i, 18:21].copy()
            if s.mirror:
                d[m.v[:, 0] < 0, 0] *= -1
        else:
            continue
        out += d * w
    out += np.array([0, -0.02, 0.01])
    return norm(smooth_field(norm(out), adjacency(len(m.v), m.f), 6))


def height_grad(H, inside):
    gx = np.zeros_like(H); gy = np.zeros_like(H)
    ok = inside[:, 2:] & inside[:, :-2]
    gx[:, 1:-1] = np.where(ok, (H[:, 2:] - H[:, :-2]) * 0.5, 0)
    ok = inside[2:] & inside[:-2]
    gy[1:-1] = np.where(ok, (H[2:] - H[:-2]) * 0.5, 0)
    return gx, gy


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
