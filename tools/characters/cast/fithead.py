"""Fit the head surface to generated front, side and back views and project them onto it.
Local frame as in head.py: millimetres, x lateral, y up, f forward."""
import numpy as np, cv2
from scipy import ndimage as ndi
from lib import *
from head import th_of, vmap, to_game
from proj import *

EYE = 113.0


def gnorm(G):
    N = grid_normals(G, True)
    R, C, _ = G.shape
    return -N if N[R // 2, C // 2, 2] < 0 else N


def gsm(G, s):
    """Gaussian smoothing of a closed grid."""
    Q = ndi.gaussian_filter(G[:, :-1], (s, s * 1.3, 0) if G.ndim == 3 else (s, s * 1.3), mode=('nearest', 'wrap') + (('nearest',) if G.ndim == 3 else ()))
    return np.concatenate([Q, Q[:, :1]], 1)


def profile(vals, ys, bins, fn=np.max):
    k = np.digitize(ys, bins) - 1
    out = np.full(len(bins), np.nan)
    o = np.argsort(k); ks = k[o]; vs = vals[o]
    cuts = np.searchsorted(ks, np.arange(len(bins) + 1))
    for i in range(len(bins)):
        if cuts[i + 1] > cuts[i]: out[i] = fn(vs[cuts[i]:cuts[i + 1]])
    ok = ~np.isnan(out)
    return np.interp(np.arange(len(bins)), np.nonzero(ok)[0], out[ok])


def head_mask(img):
    m = cutout(img, 0.07)
    return m


def shirt_mask(img, kind):
    r, g_, b = img[..., 0], img[..., 1], img[..., 2]
    m = (b - r > 0.03) if kind == 'cool' else (g_ - r > 0.03)
    m[:img.shape[0] // 2] = False
    return ndi.binary_dilation(ndi.binary_opening(m, iterations=2), iterations=6)


def delight(img, skin, s, amt=0.6):
    """Flatten broad lighting over skin while keeping features."""
    L = luma(img)
    low, w = mblur(L, skin, s)
    ref = np.median(L[skin])
    k = np.clip((ref / np.maximum(low, 0.05)) ** amt, 0.8, 1.35)
    k = mix(1.0, k, sm(0.02, 0.3, w))
    return np.clip(img * k[..., None], 0, 1)


class FitHead:
    def __init__(self, lut, F, src):
        self.F = F
        self.img = {k: load(f"{src}/{F['src']}_head_{n}.jpg") for k, n in (('f', 'front'), ('s', 'side'), ('b', 'back'))}
        self.mask = {k: head_mask(v) for k, v in self.img.items()}
        hf, hs, hb = F['hf'], F['hs'], F['hb']
        (ax, ay), (bx, by) = hf['eyes']
        self.cf, self.ef, self.sf = (ax + bx) / 2, (ay + by) / 2, (bx - ax) / F['ipd']
        my = (hf['mouth'][0][1] + hf['mouth'][1][1]) / 2
        self.mouth = EYE - (my - self.ef) / self.sf
        self.chin = EYE - (hf['chin'] - self.ef) / self.sf
        self.nose = EYE - (hf['nose'][0] - self.ef) / self.sf
        self.mw = (hf['mouth'][1][0] - hf['mouth'][0][0]) / 2 / self.sf
        self.nw = hf['nose'][1] / self.sf
        # side rows map piecewise onto the front's rows
        self.srows = np.array([hs['eye'][1], hs['nose'], hs['mouth'][1], hs['chin']], float)
        self.rows = np.array([EYE, self.nose, self.mouth, self.chin])
        self.ss = (hs['chin'] - hs['eye'][1]) / (EYE - self.chin)
        self.G = lut.astype(float).copy()
        self.fit()
        self.prepare_images()

    # ---- mappings
    def pf(self, p):
        return np.stack([self.cf - p[..., 0] * self.sf, self.ef - (p[..., 1] - EYE) * self.sf], -1)

    def _pw(self, v, a, b, k):
        o = np.argsort(a); a, b = np.asarray(a)[o], np.asarray(b)[o]
        r = np.interp(v, a, b)
        return np.where(v < a[0], b[0] + (v - a[0]) * k, np.where(v > a[-1], b[-1] + (v - a[-1]) * k, r))

    def s_y(self, row):
        return self._pw(row, self.srows, self.rows, -1 / self.ss)

    def ps(self, p):
        return np.stack([self.cs + p[..., 2] * self.ss, self._pw(p[..., 1], self.rows, self.srows, -self.ss)], -1)

    def pb(self, p):
        return np.stack([self.cb + p[..., 0] * self.sb, self.eb - (p[..., 1] - EYE) * self.sb], -1)

    def side_edges(self, ys):
        rows = np.clip(self._pw(ys, self.rows, self.srows, -self.ss).astype(int), 0, 1023)
        m = self.mask['s']
        fr, bk = [], []
        for r in rows:
            c = np.nonzero(m[r])[0]
            fr.append((c.max() - self.cs) / self.ss if len(c) else np.nan); bk.append((c.min() - self.cs) / self.ss if len(c) else np.nan)
        return np.array(fr), np.array(bk)

    def front_half(self, ys):
        rows = np.clip((self.ef - (ys - EYE) * self.sf).astype(int), 0, 1023)
        out = []
        for r in rows:
            c = np.nonzero(self.mask['f'][r])[0]
            out.append((c.max() - c.min()) / 2 / self.sf if len(c) else 0)
        return np.array(out, float)

    # ---- geometry
    def fit(self):
        F = self.F; hf, hs, hb = F['hf'], F['hs'], F['hb']
        G = self.G; R, C, _ = G.shape
        mid = G[:, C // 2]
        # base landmarks
        seg = (mid[:, 1] > 55) & (mid[:, 1] < 100)
        tip = mid[seg][mid[seg, 2].argmax()]
        b_chin = mid[(mid[:, 2] > 75)][:, 1].min()
        b_nose, b_mouth = 67.0, 48.0
        src = np.array([-80, -45, b_chin, b_mouth, b_nose, 105, 300.])
        dst = np.array([-80, -45, self.chin, self.mouth, self.nose, 105, 300.])
        self.vmapy = lambda y: np.interp(y, src, dst)
        wfront = sm(-10, 45, G[..., 2])
        G[..., 1] = mix(G[..., 1], self.vmapy(G[..., 1]), wfront)
        # soften the sculpt's small dents; the photograph carries them
        S = gsm(G, 9); S2 = gsm(G, 3)
        keep = (g(G[..., 0], 0, 20) * g(G[..., 1], self.nose + 15, 25))[..., None]
        jaw = (sm(self.chin + 30, self.chin + 5, G[..., 1]) * sm(-20, 20, G[..., 2]))[..., None]
        G = mix(mix(S, S2, 0.3 + 0.5 * jaw), G, 0.1 + 0.8 * keep)
        # round off the boxy cross-section: cheeks recede from the midline
        rec = (np.abs(G[..., 0]) / 70) ** 2.2 * 16 * sm(0, 70, G[..., 2]) * sm(-10, 30, G[..., 1]) * sm(200, 150, G[..., 1])
        rec *= 1 - 0.5 * g(G[..., 1], EYE, 15) * g(np.abs(G[..., 0]), 32, 15)
        G[..., 2] -= rec
        G0 = G.copy()
        # nose width
        nx = self.nw / 19.5
        k = g(G[..., 0], 0, 30) * g(G[..., 1], self.nose + 8, 14) * sm(70, 90, G[..., 2])
        G[..., 0] *= 1 + (nx - 1) * k
        # eye spacing
        G[..., 0] *= 1 + (F['ipd'] / 63 - 1) * g(G[..., 1], EYE, 20) * sm(40, 70, G[..., 2])
        # width of the face
        bins = np.arange(-80, 260, 2.0)
        cy = np.array([EYE - (r - self.ef) / self.sf for r, _ in hf['contour']]); cw = np.array([w / self.sf for _, w in hf['contour']])
        Q = G.reshape(-1, 3); face = Q[:, 2] > 5
        cur = profile(np.abs(Q[face, 0]), Q[face, 1], bins)
        tgt = np.interp(bins, cy[::-1], cw[::-1])
        sc = np.clip(tgt / np.maximum(cur, 10), 0.9, 1.06)
        sc = mix(1.0, sc, sm(cy.min() - 6, cy.min() + 8, bins) * sm(cy.max() + 25, cy.max(), bins))
        sc = ndi.gaussian_filter1d(sc, 6)
        G[..., 0] *= mix(1.0, np.interp(G[..., 1], bins, sc), sm(-50, 30, G[..., 2]))
        # depth anchor: put the photographed nose tip near ours
        self.cs = hs['tip'][0] - (tip[2] + 2) * self.ss
        Q = G.reshape(-1, 3)
        cur = profile(Q[:, 2], Q[:, 1], bins)
        fr, bk = self.side_edges(bins + 1)
        band = (bins > self.chin + 10) & (bins < 150)
        self.cs += 0.7 * np.nanmedian((fr - cur)[band]) * self.ss
        fr, bk = self.side_edges(bins + 1)
        d = np.nan_to_num(fr - cur)
        d = np.clip(d, -8, 8) * sm(self.chin + 2, self.chin + 14, bins) * sm(175, 160, bins)
        d = mix(ndi.gaussian_filter1d(d, 5), ndi.gaussian_filter1d(d, 1.5), g(bins, self.nose + 12, 20))
        dd = np.interp(G[..., 1], bins + 1, d)
        # near the nose the correction stays narrow
        nz = g(G[..., 1], self.nose + 14, 22)
        wide = sm(30, 90, G[..., 2]) * g(G[..., 0], 0, 40); narrow = sm(75, 100, G[..., 2]) * g(G[..., 0], 0, 24)
        G[..., 2] += dd * mix(wide, narrow, nz)
        # lips
        G[..., 2] += 2.0 * g(G[..., 0], 0, 22) * g(G[..., 1], self.chin + 14, 10) * sm(60, 85, G[..., 2])
        lm = g(G[..., 0], 0, self.mw * 0.8) * sm(60, 80, G[..., 2])
        G[..., 2] += lm * (1.2 * g(G[..., 1], self.mouth + 4, 3) + 1.6 * g(G[..., 1], self.mouth - 5, 3.5) - 0.8 * g(G[..., 1], self.mouth, 1.5))
        # ear placement
        x0, y0, x1, y1 = hs['ear']
        self.ear = dict(f=((x0 + x1) / 2 - self.cs) / self.ss, y=float(self.s_y((y0 + y1) / 2)), w=(x1 - x0) / self.ss, h=(y1 - y0) / self.ss)
        # back view registered on the ears
        self.cb = hb['cx']; self.sb = self.sf * 0.93
        self.eb = (hb['ear'][0] + hb['ear'][1]) / 2 + (self.ear['y'] - EYE) * self.sb
        # skull depth behind
        Q = G.reshape(-1, 3)
        curb = profile(Q[:, 2], Q[:, 1], bins, np.min)
        db = np.clip(np.nan_to_num(bk + 8 - curb), -15, 8) * sm(40, 90, bins) * sm(215, 190, bins)
        db = ndi.gaussian_filter1d(db, 8)
        G[..., 2] += np.interp(G[..., 1], bins, db) * sm(10, -70, G[..., 2])
        Dl = G - G0
        nzm = (g(G[..., 0], 0, 22) * g(G[..., 1], self.nose + 12, 22) * sm(80, 95, G[..., 2]))[..., None]
        G = gsm(G0 + mix(gsm(Dl, 10), Dl, nzm), 1.5)
        self.skull = G.copy()
        self.grow_hair(G)

    def hairness(self, img, mask):
        L = luma(gauss(img, 3))
        return (sm(0.42, 0.28, L) * mask).astype(np.float32)

    def grow_hair(self, G):
        hf = self.hairness(self.img['f'], self.mask['f']); hs = self.hairness(self.img['s'], self.mask['s'])
        N = gnorm(G)
        a = lookup(hf, self.pf(G).reshape(-1, 2)).reshape(G.shape[:2])
        b = lookup(hs, self.ps(G).reshape(-1, 2)).reshape(G.shape[:2])
        wf = sm(0.2, 0.7, N[..., 2])
        h = mix(b, a, wf)
        h = np.maximum(h, sm(185, 200, G[..., 1]))
        h *= sm(40, 70, G[..., 1])
        # keep the brows clear
        h *= 1 - sm(150, 140, G[..., 1]) * sm(45, 60, G[..., 2])
        h = gsm(h, 10)
        self.hair = h
        # fit the hair volume to both silhouettes by radial scaling about the skull centre
        c = np.array([0, 140, -5.0])
        top_f = EYE + (self.ef - np.nonzero(self.mask['f'].any(1))[0][0]) / self.sf
        top_s = float(self.s_y(np.nonzero(self.mask['s'].any(1))[0][0]))
        top = 0.5 * (top_f + top_s) - 3
        self.top = top
        H = G.copy()
        bins = np.arange(-80, 280, 2.0)
        for _ in range(4):
            Q = H.reshape(-1, 3)
            cw = profile(np.abs(Q[:, 0]), Q[:, 1], bins)
            cf = profile(Q[:, 2], Q[:, 1], bins); cb = profile(Q[:, 2], Q[:, 1], bins, np.min)
            tw = self.front_half(bins + 1) - 2
            tf, tb = self.side_edges(bins + 1)
            lim = sm(top - 4, top - 20, bins)
            kx = np.clip(tw / np.maximum(cw, 20), 0.95, 1.2); kx = mix(1, kx, lim * sm(125, 145, bins))
            kf = np.clip((np.nan_to_num(tf) - 3 - c[2]) / np.maximum(cf - c[2], 20), 0.95, 1.15); kf = mix(1, kf, lim * sm(170, 200, bins))
            kb = np.clip((np.nan_to_num(tb) + 2 - c[2]) / np.minimum(cb - c[2], -20), 0.9, 1.4); kb = mix(1, kb, lim * sm(60, 100, bins))
            kx, kf, kb = (np.interp(H[..., 1], bins, ndi.gaussian_filter1d(k, 8)) for k in (kx, kf, kb))
            ky = (top - c[1]) / (H[..., 1].max() - c[1])
            w = sm(0.2, 0.9, h)
            H[..., 0] *= mix(1, kx, w)
            H[..., 2] = c[2] + (H[..., 2] - c[2]) * mix(1, np.where(H[..., 2] > c[2], kf, kb), w)
            H[..., 1] = np.where(H[..., 1] > c[1], c[1] + (H[..., 1] - c[1]) * mix(1, ky, w * sm(150, 200, H[..., 1])), H[..., 1])
            H = mix(H, gsm(H, 6), w[..., None])
        self.G = H
        self.N = norm(gsm(gnorm(H), 3.5))

    # ---- textures
    def prepare_images(self):
        kind = self.F['top']
        self.valid, self.tex = {}, {}
        ref = None
        for k in 'fsb':
            img, m = self.img[k], self.mask[k]
            v = ndi.binary_erosion(m, iterations=5) & ~shirt_mask(img, kind)
            L = luma(img)
            skin = v & (L > 0.4) & (img[..., 0] - img[..., 2] > 0.08)
            out = delight(img, skin, 60, 0.6)
            mean = np.median(out[skin], 0)
            if ref is None: ref = mean; self.skin = mean
            else:
                sk = gauss(sm(0.3, 0.45, L), 4)[..., None]
                out = np.clip(out * mix(1.0, np.clip(ref / mean, 0.85, 1.2), sk), 0, 1)
            self.valid[k] = v; self.tex[k] = out
        # the ear is its own mesh: paint skin over it in the side view
        x0, y0, x1, y1 = self.F['hs']['ear']
        yy, xx = np.mgrid[:1024, :1024]
        e = (((xx - (x0 + x1) / 2) / ((x1 - x0) / 2 + 8)) ** 2 + ((yy - (y0 + y1) / 2) / ((y1 - y0) / 2 + 8)) ** 2) < 1
        self.ear_tex = fill(self.tex['s'], self.valid['s'])
        keep = self.valid['s'] & ~e
        ex, ey = self.F['hs']['eye']; mx, my = self.F['hs']['mouth']
        e2 = ((((xx - ex + 5) / 70.0) ** 2 + ((yy - ey + 25) / 70.0) ** 2) < 1) | ((((xx - mx - 20) / 50.0) ** 2 + ((yy - my) / 35.0) ** 2) < 1)
        sk = keep & ~e2 & (luma(self.tex['s']) > 0.42)
        soft = gauss(pushpull(self.tex['s'], sk), 25)
        grain = np.roll(self.tex['s'], -110, 1); grain = np.clip(grain - gauss(grain, 6), -0.04, 0.04)
        self.tex['s'] = mix(self.tex['s'], soft + grain, gauss((e | e2).astype(np.float32), 10)[..., None])
        # carry the side hair forward over the temple corner
        hx, hy = self.F['hs']['temple']
        tm = (0.8 * np.exp(-(((xx - hx) / 50.0) ** 2 + ((yy - hy) / 70.0) ** 2)))[..., None]
        self.tex['s'] = mix(self.tex['s'], np.minimum(self.tex['s'], np.roll(self.tex['s'], 60, 1)), tm)
        for k in 'fsb':
            self.tex[k] = fill(self.tex[k], ndi.binary_erosion(self.valid[k], iterations=2))
            self.soft = getattr(self, 'soft', {}); self.soft[k] = gauss(self.valid[k].astype(np.float32), 6)

    def at(self, A, v, u):
        return sample(A, v, u)

    def texture(self, W, H):
        vv, uu = np.meshgrid((np.arange(H) + 0.5) / H, (np.arange(W) + 0.5) / W, indexing='ij')
        s = np.interp(1 - vv, [0, 0.08, 0.2, 0.9, 1.0], [0, 0.2, 0.3, 0.78, 1.0])
        P = sample(self.G, s, uu).reshape(-1, 3); N = norm(sample(self.N, s, uu)).reshape(-1, 3)
        hair = sample(self.hair[..., None], s, uu).ravel()
        # visibility in the front view
        R, C, _ = self.G.shape
        T = grid_tris(R, C); Q = self.G.reshape(-1, 3)
        _, _, zb = rast(np.c_[self.pf(Q), -Q[:, 2]], T, 1024, 1024)
        zb = ndi.maximum_filter(np.where(zb > 1e8, 1e3, zb), 5)
        qf, qs, qb = self.pf(P), self.ps(P), self.pb(P)
        vis = sm(8, 3, -P[:, 2] - lookup(zb, qf))
        # the front view owns the whole face
        face = sm(0.25, 0.65, N[:, 2]) * vis * mix(1.0, sm(0.6, 0.85, N[:, 2]), sm(135, 150, P[:, 1]) * sm(30, 45, np.abs(P[:, 0])))
        core = sm(0.15, 0.6, N[:, 2]) * sm(0.5, 0.15, hair) * (1 - sm(120, 140, P[:, 1]) * sm(45, 55, np.abs(P[:, 0]))) * sm(30, 55, P[:, 2] + 0.3 * np.abs(P[:, 0])) * sm(self.chin - 5, self.chin + 10, P[:, 1]) * sm(165, 150, P[:, 1])
        wf = np.maximum(face, core) * 3 + 1e-3 * (N[:, 2] > 0)
        wb = sm(0.3, 0.75, -N[:, 2]) * 3
        ws = sm(0.15, 0.6, np.abs(N[:, 0])) + 0.02
        # under the chin prefer the side
        under = sm(-0.3, -0.7, N[:, 1])
        wf = wf * (1 - 0.9 * under); wb = wb * (1 - 0.9 * under)
        acc = 0; tot = 0
        for k, q, w in (('f', qf, wf), ('s', qs, ws), ('b', qb, wb)):
            w = w * lookup(self.soft[k], q)
            acc = acc + lookup(self.tex[k], q) * w[:, None]; tot = tot + w
        col = (acc / np.maximum(tot, 1e-6)[:, None]).reshape(H, W, 3)
        # even out tone across the cheeks where the views meet
        Lc = luma(col); skm = (Lc > 0.42).astype(np.float32)
        low, _ = mblur(col, skm, W / 40); wide, _ = mblur(col, skm, W / 8)
        zone = (sm(25, 45, np.abs(P[:, 0])) * sm(self.chin, self.chin + 20, P[:, 1]) * sm(140, 120, P[:, 1])).reshape(H, W)
        col = col * mix(1.0, np.clip(wide / np.maximum(low, 0.05), 0.85, 1.2), (0.8 * zone * gauss(skm, 3))[..., None])
        ok = (tot > 0.05).reshape(H, W)
        col = pushpull(col, ok)
        # crown: borrow strands from the back of the head
        cap_ = (sm(0.55, 0.85, N[:, 1]) * sm(0.3, 0.7, hair)).reshape(H, W)[..., None]
        qc = np.stack([self.cb + P[:, 0] * self.sb * 0.8, self.eb - 150 + P[:, 2] * self.sb * 0.8], -1)
        col = mix(col, lookup(self.tex['b'], qc).reshape(H, W, 3), cap_ * 0.8)
        self.tP = P.reshape(H, W, 3)
        return col.astype(np.float32), hair.reshape(H, W)

    def mesh(self, R, C):
        v, u = np.meshgrid(np.linspace(0, 1, R), np.linspace(0, 1, C), indexing='ij')
        P = sample(self.G, v, u)
        m = grid_mesh(to_game(P), np.stack([u, vmap(v)], -1), 0, 'head', 'head', center=[0, 1.58, 0])
        m.nrm = norm(sample(self.N, v, u).reshape(-1, 3) * [1, 1, -1])
        m.loc = P.reshape(-1, 3); m.hair = sample(self.hair[..., None], v, u).ravel()
        return m

    def ear_mesh(self, E, T, side):
        """Move the base ear onto the photographed one. Returns local points and uv into the ear patch."""
        lo, hi = E.min(0), E.max(0); c = (lo + hi) / 2
        e = self.ear
        Q = E.copy()
        Q[:, 1] = e['y'] + (E[:, 1] - c[1]) * e['h'] / (hi[1] - lo[1])
        Q[:, 2] = e['f'] + (E[:, 2] - c[2]) * e['w'] / (hi[2] - lo[2])
        S = self.G.reshape(-1, 3)
        near = S[(np.abs(S[:, 1] - e['y']) < 8) & (np.abs(S[:, 2] - e['f']) < 8) & (S[:, 0] > 0)]
        root = near[:, 0].mean() - 8
        Q[:, 0] = side * ((np.abs(E[:, 0]) - np.abs(E[:, 0]).min()) * 0.95 + root)
        x0, y0, x1, y1 = self.ear_box()
        q = self.ps(Q)
        return Q, (q - [x0, y0]) / [x1 - x0, y1 - y0]

    def ear_box(self):
        x0, y0, x1, y1 = self.F['hs']['ear']
        return x0 - 6, y0 - 6, x1 + 6, y1 + 6
