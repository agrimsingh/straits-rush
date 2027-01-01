"""Surface painting: the texel context handed to paint functions, masks, and generators."""
import math
import numpy as np
from scipy.spatial import cKDTree
from .tex import fbm, cells, sstep, stamp, sample_surface, MODE_FUR, MODE_FEATHER, MODE_SCALE
from .sculpt import norm, v3


def col(c):
    """Hex or sRGB triple -> linear RGB."""
    if isinstance(c, str):
        c = c.lstrip('#')
        c = [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def mix(a, b, t):
    t = np.asarray(t, float)
    if t.ndim == 1:
        t = t[:, None]
    return a * (1 - t) + b * t


class Texels:
    """One row per sample. Paint functions read geometry and edit the outputs.

    inputs:  P, N (kart space), uv (local, explicit parts), ao, cav (cavity >0 in dents)
    outputs: color (linear), rough, fuzz (sheen/fur), alpha (cards), metal, gloss, height (m)
    flow:    direction fur/feathers lie in.
    """

    def __init__(self, P, N, uv=None, sculpt=None, src=None, texel=0.001, seed=1):
        self.P, self.N = P, N
        self.n = len(P)
        self.uv = np.zeros((self.n, 2)) if uv is None else uv
        self.sculpt, self.src, self.texel = sculpt, src, texel
        self.rng = np.random.default_rng(seed)
        self.ao = np.ones(self.n)
        self.cav = np.zeros(self.n)
        self.color = np.full((self.n, 3), 0.3)
        self.rough = np.full(self.n, 0.6)
        self.fuzz = np.zeros(self.n)
        self.alpha = np.ones(self.n)
        self.metal = np.zeros(self.n)
        self.gloss = np.full(self.n, 0.5)
        self.detail = np.zeros(self.n)
        self.height = np.zeros(self.n)
        self.grad = np.zeros((self.n, 3))
        self.occl = np.ones(self.n)
        self.flow = np.tile([0.0, -1, 0], (self.n, 1))
        self._regions = None

    # ---------------------------------------------------------------- inputs
    def local(self, frame, sym=True):
        L = frame.local(self.P)
        if sym:
            L[:, 0] = np.abs(L[:, 0])
        return L

    def sym(self):
        return np.c_[np.abs(self.P[:, 0]), self.P[:, 1:]]

    def noise(self, size, octaves=3, seed=0, ridge=False):
        return fbm(self.P, size, octaves, seed, ridge)

    def _own(self):
        if self._regions is None:
            sh = [s for s in self.sculpt.shapes if s.additive]
            _, D, par = self.sculpt.owner_fields(self.P, sh, margin=0.06)
            if sh:
                D = D - D.min(1, keepdims=True)
            self._regions = (sh, D, par)
        return self._regions

    def region(self, name, soft=0.002):
        """1 where shapes with this `region` own the surface."""
        return self._mask(lambda s: s.region == name, soft)

    def tag(self, name, soft=0.004):
        return self._mask(lambda s: s.tag == name, soft)

    def region_dist(self, name):
        """Approximate signed distance (m) to the border of a region; negative inside."""
        sh, D, _ = self._own()
        ins = np.array([s.region == name for s in sh])
        if not ins.any():
            return np.full(self.n, 1.0)
        a = D[:, ins].min(1)
        b = D[:, ~ins].min(1) if (~ins).any() else np.full(self.n, 1.0)
        return (a - b) * 0.5

    def _mask(self, pred, soft):
        sh, D, _ = self._own()
        ins = np.array([pred(s) for s in sh])
        if not ins.any():
            return np.zeros(self.n)
        w = np.exp(-D / soft)
        return w[:, ins].sum(1) / w.sum(1)

    # ---------------------------------------------------------------- outputs
    def fill(self, c, rough=None, fuzz=None, metal=None, gloss=None, mask=None):
        m = np.ones(self.n) if mask is None else np.clip(mask, 0, 1)
        if c is not None:
            c = col(c) if isinstance(c, str) else np.asarray(c, float)
            self.color = mix(self.color, np.broadcast_to(c, self.color.shape), m)
        for k, v in (('rough', rough), ('fuzz', fuzz), ('metal', metal), ('gloss', gloss)):
            if v is not None:
                cur = getattr(self, k)
                setattr(self, k, cur * (1 - m) + v * m)

    def paint(self, c, mask, opacity=1.0):
        self.fill(c, mask=mask * opacity)

    def shade(self, f, mask=None):
        f = np.asarray(f, float)
        if mask is not None:
            f = 1 + (f - 1) * mask
        self.color = self.color * f.reshape(-1, 1)

    # ---------------------------------------------------------------- generators
    def _roots(self, mask, spacing):
        src = self.src
        vm = src.vertex_from_texels(mask)
        w = np.clip(vm[src.f].mean(1), 0, 1) * src.density
        a, b, c = (src.v[src.f[:, i]] for i in range(3))
        area = (0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1) * w).sum()
        count = int(min(area / (spacing ** 2), 400000))
        t, bb, _ = sample_surface(src.v, src.f, count, self.rng, w)
        F = src.f[t]
        lerp = lambda X: (X[F] * (bb[..., None] if X.ndim == 2 else bb)).sum(1)
        return lerp(src.v), norm(lerp(src.n)), lerp(src.flow), (lerp(src.vscale) if src.vscale is not None else np.ones(count))

    def _apply(self, out, idx):
        self.grad[idx] += out[:, 1:4] * self._m[idx][:, None]

    def coat(self, mask=None, *, length=0.012, width=None, density=1.0, depth=1.0, contrast=0.2,
             tip=0.1, clump=0.0, clump_len=None, rough_var=0.06, fuzz=0.8, jitter=0.08,
             scale=None, tint=None, gloss=0.35, feather_edges=True):
        """Strands laid along `flow`; call tx.fur instead. depth scales relief (1 = moderate).
        Each strand carries the colour at its root, which softens marking borders."""
        m = np.ones(self.n) if mask is None else np.clip(mask, 0, 1)
        idx = np.nonzero(m > 0.01)[0]
        if not len(idx):
            return
        mm = m[idx]
        self._m = m
        if 0 < depth < 0.02:
            depth /= 0.0006  # early builds took metres
        src = self.src
        src.vertex_flow(self.flow)
        src.vscale = None if scale is None else src.vertex_from_texels(scale, 1.0)
        src.density = np.ones(len(src.f)) if scale is None else 1 / np.clip(src.vscale[src.f].mean(1), 0.4, 3) ** 1.5
        tex_sz = src.texel_size(idx)
        width = width or max(tex_sz * 1.1, length * 0.035)
        width = max(width, tex_sz * 1.0)
        rng = self.rng
        tree = cKDTree(self.P[idx[::2]]) if feather_edges else None
        base = self.color[idx].copy()
        out_c = base.copy()
        fz = np.zeros(self.n)
        ctree = None
        layers = []
        if clump > 0:
            cl = clump_len or length * 1.6
            layers.append((cl, cl * 0.11, cl * 0.2, 0.3 * clump * depth, 0.2, 1.0 * clump, True))
        layers.append((length, width, math.sqrt(length * width * 2.0) / density ** 0.5, 0.2 * depth, 0.08, 1.0, False))
        for L0, W0, sp, H0, curl, con, is_clump in layers:
            P, N, Fl, sc = self._roots(m, sp)
            if not len(P):
                continue
            D = norm(Fl + rng.normal(0, jitter, Fl.shape))
            D = norm(D - N * (D * N).sum(1, keepdims=True))
            L = L0 * sc * rng.uniform(0.75, 1.25, len(P))
            W = np.minimum(W0 * np.sqrt(sc) * rng.uniform(0.8, 1.2, len(P)), L * 0.4)
            if is_clump:
                ctips, ctree = P + D * L[:, None] * 0.6, cKDTree(P)
            elif clump > 0 and ctree is not None:
                _, ci = ctree.query(P + D * L[:, None] * 0.3)
                pull = norm(ctips[ci] - P)
                pull = norm(pull - N * (pull * N).sum(1, keepdims=True))
                okp = ((pull * D).sum(1) > 0.8)[:, None]
                D = norm(np.where(okp, D + pull * clump * 0.8, D))
            ids = np.arange(1, len(P) + 1, dtype=float)
            cu = rng.normal(0, curl * 0.5, len(P))
            o = stamp(self.P[idx], self.N[idx], P - D * L[:, None] * 0.4, D, N, L, W, ids, H0, cu, MODE_FUR, rng.uniform(0, 1, len(P)))
            c = o[:, 6]
            rel = np.clip(c / max(c.mean(), 1e-6) - 1, -1, 2)
            sid = o[:, 4].astype(int)
            hit = sid > 0
            rnd = np.r_[0, rng.normal(0, 1, len(P))][sid]
            t = np.where(hit, o[:, 5], 0.3)
            self._apply(o, idx)
            if feather_edges and not is_clump:
                rc = np.vstack([[0, 0, 0], base[tree.query(P)[1] * 2]])[sid]
                # restrain the carry-over so borders fray without speckling
                rc = np.where(hit[:, None], rc, base)
                out_c = out_c + (rc - base) * 0.6
            f = 1 + contrast * con * (0.7 * rnd + 0.5 * np.clip(rel, -1, 1.2)) + tip * con * (sstep(0.2, 1.0, t) - 0.4) * 2
            out_c = out_c * np.clip(f, 0.4, 1.8)[:, None]
            fz[idx] += (rnd * 0.04 + (t - 0.5) * 0.12) * con
            self.occl[idx] *= 1 + (np.clip(0.15 * con * (rel + 1.5 * (t - 0.45)), -0.3, 0.1)) * mm
            self.rough[idx] += -rough_var * con * np.clip(rel + (t - 0.4), -1.5, 1.5) * mm * 0.6
            if tint is not None and not is_clump:
                out_c = mix(out_c, col(tint), np.clip(rnd - 1.2, 0, 1) * 0.4)
        self.color[idx] = mix(base, out_c, mm)
        self.fuzz = self.fuzz * (1 - m) + np.clip(fuzz + fz, 0, 1) * m
        self.gloss = self.gloss * (1 - m) + gloss * m
        self.detail = np.maximum(self.detail, m)

    def plumage(self, mask=None, *, length=0.03, width=0.011, spacing=0.012, depth=0.0015, contrast=0.12,
                edge='#000000', edge_amt=0.3, tip=None, tip_amt=0.0, kind='feather', jitter=0.1, fuzz=None,
                gloss=0.45, rough_var=0.08, scale=None, color_fn=None):
        """Overlapping feathers or scales (kind='scale'). color_fn(root_positions, rand) -> linear rgb
        gives each element its own colour."""
        m = np.ones(self.n) if mask is None else np.clip(mask, 0, 1)
        idx = np.nonzero(m > 0.01)[0]
        if not len(idx):
            return
        mm = m[idx]; self._m = m
        src = self.src
        src.vertex_flow(self.flow)
        src.vscale = None if scale is None else src.vertex_from_texels(scale, 1.0)
        src.density = np.ones(len(src.f)) if scale is None else 1 / np.clip(src.vscale[src.f].mean(1), 0.4, 3) ** 2
        rng = self.rng
        P, N, Fl, sc = self._roots(m, spacing)
        D = norm(Fl + rng.normal(0, jitter, Fl.shape))
        D = norm(D - N * (D * N).sum(1, keepdims=True))
        L = length * sc * rng.uniform(0.9, 1.1, len(P))
        W = width * sc * rng.uniform(0.9, 1.1, len(P))
        mode = MODE_SCALE if kind == 'scale' else MODE_FEATHER
        ids = np.arange(len(P), dtype=float)
        o = stamp(self.P[idx], self.N[idx], P - D * L[:, None] * 0.5, D, N, L, W, ids, depth * sc, 0.0, mode, rng.uniform(0, 0.03, len(P)))
        hit = o[:, 6] >= 0
        sid = o[:, 4].astype(int)
        rnd = rng.random(len(P) + 1)
        self._apply(o, idx)
        base = self.color[idx].copy()
        if color_fn is not None:
            cc = np.asarray(color_fn(P, rnd[:-1]))
            base = np.where(hit[:, None], cc[sid], base)
        base *= (1 + contrast * (rnd[sid] - 0.5) * 2)[:, None]
        t = o[:, 5]
        rim = 1 - sstep(0.0, 0.35, o[:, 6])
        if tip is not None:
            base = mix(base, col(tip), rim * tip_amt * sstep(0.3, 0.8, t))
        base = mix(base, col(edge), (rim * edge_amt) if kind != 'scale' else (1 - sstep(0.2, 0.6, t)) * edge_amt)
        if mode == MODE_FEATHER:
            shaft = 1 - sstep(0.02, 0.07, np.abs(o[:, 7]))
            base *= (1 + 0.06 * o[:, 8] + 0.25 * shaft)[:, None]
        cover = np.where(hit, 0.55 + 0.45 * sstep(0.1, 0.7, t), 0.45)
        base = np.where(hit[:, None], base, base * 0.5)
        self.color[idx] = mix(self.color[idx], base, mm)
        self.occl[idx] *= 1 + (cover - 1) * mm
        self.rough[idx] += rough_var * (rnd[sid] - 0.5) * 2 * mm + (0.5 - t) * 0.15 * mm
        fz = (0.0 if kind == 'scale' else 0.4) if fuzz is None else fuzz
        self.fuzz = self.fuzz * (1 - m) + fz * m
        self.gloss = self.gloss * (1 - m) + gloss * m

    def fur(self, mask=None, **kw):
        r = kw.pop('rough', 0.6)
        m = np.ones(self.n) if mask is None else np.clip(mask, 0, 1)
        self.fill(None, rough=r, mask=m)
        self.coat(m, **kw)

    def pores(self, mask=None, size=0.002, depth=0.0002, dark=0.25, seed=3):
        """Pebbled skin (nose leather, pads, reptile skin, cockerel comb)."""
        m = np.ones(self.n) if mask is None else np.clip(mask, 0, 1)
        idx = np.nonzero(m > 0.01)[0]
        if not len(idx):
            return
        c = cells(self.P[idx], size, seed)
        g = sstep(0.0, 0.25, c[:, 1] - c[:, 0])
        mm = m[idx]
        self.height[idx] += g * depth * mm
        self.color[idx] *= (1 - dark * (1 - g) * mm + (c[:, 2] - 0.5) * 0.1 * mm)[:, None]
        self.rough[idx] += (1 - g) * 0.15 * mm
        self.occl[idx] *= 1 - 0.3 * (1 - g) * mm

    def cloth(self, mask=None, *, weave=0.004, depth=0.00012, rough=0.75, fuzz=0.35, mottle=0.06, kind='plain', grime=0.0):
        """Woven or knit cloth. kind: plain, twill, knit, neoprene, quilted, leather."""
        m = np.ones(self.n) if mask is None else np.clip(mask, 0, 1)
        idx = np.nonzero(m > 0.01)[0]
        if not len(idx):
            return
        mm = m[idx]
        P, N = self.P[idx], np.abs(self.N[idx])
        self.fill(None, rough=rough, fuzz=fuzz, gloss=0.3, mask=m)
        f = 2 * np.pi / weave
        # triplanar-free 3D weave: mix axis waves weighted by normal
        q = P * f
        sx, sy, sz = np.sin(q[:, 0]), np.sin(q[:, 1]), np.sin(q[:, 2])
        w = N ** 4; w /= w.sum(1, keepdims=True) + 1e-9
        if kind == 'twill':
            h = np.sin(q[:, 0] + q[:, 1] + q[:, 2] * 0.7)
        elif kind == 'knit':
            h = np.cos(q[:, 0]) * w[:, 2] + np.cos(q[:, 2]) * w[:, 0] + np.cos(q[:, 0] + q[:, 2]) * w[:, 1]
            h = h * (0.7 + 0.3 * np.sin(q[:, 1] * 1.3))
        elif kind == 'neoprene':
            h = (fbm(P, weave * 0.6, 2, 11) - 0.5) * 2
        elif kind == 'leather':
            c = cells(P, weave, 5)
            h = sstep(0, 0.3, c[:, 1] - c[:, 0]) * 2 - 1
        elif kind == 'quilted':
            a = np.abs(np.sin((q[:, 0] + q[:, 2] + q[:, 1]) * 0.5)); b = np.abs(np.sin((q[:, 0] + q[:, 2] - q[:, 1]) * 0.5))
            h = np.minimum(a, b) ** 0.5 * 2 - 1
        else:
            h = sx * sy * w[:, 2] + sz * sy * w[:, 0] + sx * sz * w[:, 1]
        self.height[idx] += h * depth * mm
        mott = fbm(P, 0.06, 3, 21) - 0.5
        self.color[idx] *= (1 + (mottle * 2 * mott + 0.04 * h) * mm)[:, None]
        self.rough[idx] += (mott * 0.15) * mm
        if grime:
            g = sstep(0.55, 0.25, P[:, 1]) * grime * (0.5 + fbm(P, 0.03, 3, 8))
            self.color[idx] = mix(self.color[idx], col('#4a4034'), g * 0.4 * mm)

    def wrinkles(self, mask, axis, spacing=0.025, depth=0.0012, seed=4):
        """Folds running across `axis` (e.g. around elbows)."""
        idx = np.nonzero(mask > 0.01)[0]
        if not len(idx):
            return
        P = self.P[idx]
        s = P @ norm(axis) / spacing + (fbm(P, spacing * 3, 2, seed) - 0.5) * 4
        h = 1 - np.abs(np.sin(s * np.pi))
        self.height[idx] += h * depth * mask[idx]
        self.occl[idx] *= 1 - 0.2 * (1 - h) * mask[idx]

    def seam(self, d, width=0.003, depth=0.001, stitch='#d8d0c0', stitch_pitch=0.006, along=None, tape=None, mask=None):
        """A stitched or taped seam where the signed distance d (m) crosses zero.
        along: coordinate in metres running along the seam, for stitches."""
        m = np.ones(self.n) if mask is None else mask
        ad = np.abs(d)
        g = (1 - sstep(0, width, ad)) * m
        self.height -= g * depth
        self.height += (sstep(width * 0.5, width * 1.5, ad) - sstep(width * 1.5, width * 5, ad)) * depth * 0.4 * m
        self.occl *= 1 - 0.5 * g
        self.shade(1 - 0.35 * g)
        if tape is not None:
            self.paint(tape, (1 - sstep(width * 1.2, width * 1.8, ad)) * m)
        if stitch is not None:
            a = (self.P @ np.array([0.57, 0.61, 0.55])) if along is None else along
            dash = sstep(0.1, 0.5, np.sin(a / stitch_pitch * 2 * np.pi))
            line = 1 - sstep(width * 0.3, width * 0.7, np.abs(ad - width * 1.8))
            s = line * dash * m
            self.paint(stitch, s, 0.85)
            self.height += s * depth * 0.4

    def keratin(self, mask=None, rough=0.38, streak=0.08, along=(0, 0, 1), pitch=0.002):
        """Horn, bill, claw: low-frequency streaks along an axis."""
        m = np.ones(self.n) if mask is None else np.clip(mask, 0, 1)
        a = norm(along)
        s = self.P @ a
        Q = (self.P - s[:, None] * a) + s[:, None] * a * 0.06
        n = fbm(Q, pitch, 3, 31) - 0.5
        self.fill(None, rough=rough + n * 0.2, gloss=0.5, fuzz=0.0, mask=m)
        self.shade(1 + n * streak * 3, m)
        self.height += n * 0.0002 * m


# -------------------------------------------------------------------- masks
def blob(L, c, r, soft=0.5, R=None):
    """Soft ellipsoid mask in the coordinates of L."""
    d = L - v3(c)
    if R is not None:
        d = d @ R
    q = np.linalg.norm(d / v3(r), axis=1)
    return 1 - sstep(1 - soft, 1 + soft * 0.2, q)


def line_dist(L, pts):
    """Distance from points L to a polyline, and the 0..1 parameter along it."""
    pts = np.asarray(pts, float)
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    acc = np.r_[0, np.cumsum(seg)]
    best = np.full(len(L), 1e9); par = np.zeros(len(L))
    for i in range(len(seg)):
        a, ab = pts[i], pts[i + 1] - pts[i]
        t = np.clip((L - a) @ ab / max(seg[i] ** 2, 1e-12), 0, 1)
        d = np.linalg.norm(L - (a + t[:, None] * ab), axis=1)
        u = d < best
        best[u] = d[u]; par[u] = (acc[i] + t[u] * seg[i]) / acc[-1]
    return best, par


def stroke(L, pts, r, soft=0.5):
    d, t = line_dist(L, pts)
    rr = r if np.isscalar(r) else np.interp(t, np.linspace(0, 1, len(r)), r)
    return 1 - sstep(rr * (1 - soft), rr, d)


def solid(c, rough=0.5, metal=0.0, gloss=0.5, fuzz=0.0, var=0.04):
    """Paint function for a plain material."""
    def f(tx):
        tx.fill(c, rough=rough, metal=metal, gloss=gloss, fuzz=fuzz)
        if var:
            n = tx.noise(0.01, 2, 7) - 0.5
            tx.shade(1 + n * var * 2)
            tx.rough += n * var * 2
    return f
