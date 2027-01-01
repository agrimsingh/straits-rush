"""A sculpted head fitted to a close-up sheet of front, profile and back views.

Head space: x toward image right in the front view, y up, z forward; origin between the eyes' height over the ears.
"""
import numpy as np, cv2
from scipy import ndimage as ndi
from loft import Pic, fill, sample, ss, unit, lum, delight, Part, tris, bake, gcoords, gnorm

CHART = 20


def gauss(x, s): return np.exp(-0.5 * (x / s) ** 2)


def strands(o, m, curl=False):
    """Lift the local contrast of hair and add fine strands running down the chart."""
    H, W = o.shape[:2]; o = o.astype(np.float32)
    rng = np.random.default_rng(W + H)
    n = cv2.GaussianBlur(rng.standard_normal((H, W)).astype(np.float32), (0, 0), sigmaX=0.8 if not curl else 1.5, sigmaY=9 if not curl else 1.5)
    n = n / (n.std() + 1e-6)
    base = cv2.GaussianBlur(o, (0, 0), 6)
    k = (m if np.ndim(m) == 0 else m[..., None])
    return np.clip(o + k * (0.4 * (o - base) + (0.01 + 0.06 * base) * n[..., None]), 0, 1).astype(np.float32)


class Head:
    def __init__(s, work, marks, meta):
        s.meta = meta; i = meta['id']; fem = meta['sex'] == 'f'; s.style = st = meta['hair']
        Fv, Sv, Bv = [Pic(f'{work}/cut/{i}h_{k}.png', marks.get(f'{i}h_{k}')) for k in range(3)]
        L = Fv.face
        e0, e1 = sorted([L['eyeL'].mean(0), L['eyeR'].mean(0)], key=lambda p: p[0])
        s.cx, s.ey = (e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2
        chin = L['contour'][:, 1].max()
        # Scale from the eyes' spacing and the length of the face.
        ipd, ec = (0.061, 0.108) if fem else (0.064, 0.116)
        s.k = k = 0.5 * ipd / (e1[0] - e0[0]) + 0.5 * ec / (chin - s.ey)
        Y = lambda r: (s.ey - r) * k; X = lambda c: (c - s.cx) * k
        s.chin, s.ex = Y(chin), (e1[0] - e0[0]) / 2 * k
        s.mouth = Y(L['mouth'][:, 1].mean() if 'mouth' in L else L['lips'][:, 1].mean())
        s.mw = np.ptp(L['lips'][:, 0]) / 2 * k; s.lip = np.ptp(L['lips'][:, 1]) / 2 * k
        s.tip, s.sub = Y(L['nose'][:, 1].mean()), Y(L['nose'][:, 1].max()); s.nw = np.ptp(L['nose'][:, 0]) / 2 * k
        s.brow = Y(np.r_[L['browL'][:, 1], L['browR'][:, 1]].mean())
        s.top = Y(Fv.top)
        cont = np.c_[np.abs(X(L['contour'][:, 0])), Y(L['contour'][:, 1])]
        s.jaw = cont[np.argsort(cont[:, 1])]
        # Skin of the cheeks.
        ch = np.concatenate([Fv.rgb[int(s.ey + 0.3 * (chin - s.ey)):int(s.ey + 0.45 * (chin - s.ey)), int(c - 8):int(c + 8)].reshape(-1, 3) for c in (e0[0], e1[0])])
        s.skin = np.median(ch, 0)

        # Profile, facing +z.
        Q = Sv.face
        pe = np.r_[Q['eyeL'], Q['eyeR']].mean(0); pc = Q['contour'][:, 1].max()
        if Q['nose'][:, 0].mean() < Q['contour'][:, 0].mean(): Sv.flip(); Q = Sv.face; pe = np.r_[Q['eyeL'], Q['eyeR']].mean(0)
        s.Fv, s.Sv, s.Bv = Fv, Sv, Bv
        rows = np.arange(Sv.H)
        edge = np.array([np.where(Sv.M[r])[0][[0, -1]] if Sv.M[r].any() else [0, 0] for r in rows], float)
        D = pc - pe[1]
        # The nose tip is the foremost point of the middle face.
        r0, r1 = int(pe[1] + 0.2 * D), int(pe[1] + 0.55 * D)
        ptip = r0 + int(np.argmax(edge[r0:r1, 1]))
        # The chin ends where the front edge falls back under the jaw.
        r0, r1 = int(pe[1] + 0.8 * D), min(int(pe[1] + 1.3 * D), Sv.H - 2)
        seg = edge[r0:r1, 1]; ref = np.median(edge[int(pe[1] + 0.7 * D):int(pe[1] + 0.9 * D), 1])
        back_ = np.where(seg < ref - 0.16 * D)[0]
        pchin = r0 + back_[0] if len(back_) else pc
        pchin = float(np.clip(pchin, pc - 0.12 * D, pc + 0.12 * D))
        ks = (s.chin * -1) / (pchin - pe[1]); ks = float(np.clip(ks, k * 0.85, k * 1.15))
        s.ks = ks
        s.kn_y = np.array([s.chin - 0.3, s.chin, s.tip, 0.0, s.top, s.top + 0.2])
        s.kn_r = np.array([pchin + 0.3 / ks, pchin, ptip, pe[1], Sv.top, Sv.top - 0.2 / ks])
        # Depth origin: the middle of the skull above the brow.
        rr = int(np.interp(0.04, s.kn_y, s.kn_r)); f0 = edge[rr, 1]
        s.zc = f0 - 0.092 / ks
        # Back view.
        band = Bv.M[int(Bv.top + 0.03 / k):int(Bv.top + 0.1 / k)]
        s.bcx = np.where(band)[1].mean()
        s.measure(edge)
        s.prepare()

    def srow(s, y): return np.interp(y, s.kn_y, s.kn_r)

    def measure(s, edge):
        Fv, k, ks, st = s.Fv, s.k, s.ks, s.style
        s.low = s.chin - 0.075
        ys = s.ys = np.linspace(s.low, s.top, 160)
        W, Zf, Zb = [], [], []
        for y in ys:
            sp = Fv.span(s.ey - y / k, s.cx) or (s.cx - 5, s.cx + 5)
            W.append(((s.cx - sp[0]) + (sp[1] - s.cx)) / 2 * k)
            r = int(np.clip(s.srow(y), 0, len(edge) - 1)); Zb.append((edge[r, 0] - s.zc) * ks); Zf.append((edge[r, 1] - s.zc) * ks)
        W, Zf, Zb = map(np.array, (W, Zf, Zb))
        sm = lambda a, g=2.5: ndi.gaussian_filter1d(a, g, mode='nearest')
        fem = s.meta['sex'] == 'f'
        # Skull width above the ears.
        hi = (ys > 0.035) & (ys < 0.07)
        wmax = float(np.clip(np.median(W[hi]), 0.068, 0.095 if st in ('perm', 'bob') else 0.086))
        s.wmax = wmax
        jaw = np.interp(ys, s.jaw[:, 1], ndi.maximum_filter1d(s.jaw[:, 0], 3))
        jaw = np.where(ys > -0.01, wmax, jaw)
        neck = 0.05 if fem else 0.058
        s.neck = neck
        s.framed = st in ('bob', 'long')
        s.Wh, s.Zbh = sm(np.minimum(W, 0.105), 3), sm(np.maximum(Zb, -0.14), 3)
        if s.framed: wmax = s.wmax = min(wmax, 0.08)
        if st == 'scarf':
            w = np.minimum(np.minimum(W, wmax * 1.08), np.interp(ys, [s.low, s.chin, 0], [0.1, 0.085, wmax]))
        else:
            # Leave the ears out of the skull.
            lim = np.interp(ys, [s.low, s.chin, s.chin + 0.03, -0.04, 0.0, 0.03], [neck, neck, max(neck, 0.056), wmax * 0.9, wmax * 0.95, wmax * 1.02])
            w = np.minimum(W, lim)
            w = np.where(ys < s.chin + 0.02, np.minimum(np.maximum(w, neck * 0.95), lim), w)
        s.W = sm(w, 2.0)
        s.J = sm(np.minimum(jaw, s.W), 2.0)
        # Back of the skull, without buns and tails.
        zb = Zb.copy()
        if st in ('bun', 'pony'):
            zb = np.maximum(zb, np.interp(ys, [s.low, s.chin, -0.06, -0.02, 0.03, 0.08], [-0.05, -0.055, -0.075, -0.098, -0.105, -0.1]))
        zb = np.maximum(zb, -0.135)
        if s.framed: zb = np.maximum(zb, np.interp(ys, [s.low, s.chin, -0.06, -0.02, 0.03, 0.08], [-0.05, -0.055, -0.075, -0.095, -0.1, -0.1]))
        zb = np.where(ys < s.chin, np.maximum(zb, -0.07 if st not in ('scarf', 'long') else -0.1), zb)
        s.Zb = sm(zb, 2.0)
        # Front edge, and the face mass behind the nose.
        zf = Zf.copy()
        at = lambda y: np.interp(y, ys, zf)
        nas = at(0.008); lipz = at(s.mouth + 0.012)
        s.nose_h = float(np.clip(at(s.tip) - np.interp(s.tip, [s.mouth + 0.012, 0.008], [lipz, nas]), 0.012, 0.022))
        base = np.where((ys > s.mouth + 0.012) & (ys < 0.008), np.interp(ys, [s.mouth + 0.012, 0.008], [lipz, nas]), zf)
        # Under the chin the throat lies back.
        chinz = at(s.chin + 0.012)
        throat = min(chinz - 0.045, 0.05)
        base = np.where(ys < s.chin + 0.004, np.interp(ys, [s.low, s.chin - 0.012, s.chin + 0.004], [throat, throat + 0.004, at(s.chin + 0.004)]), base)
        if st == 'scarf': base = np.where(ys < s.chin + 0.01, np.interp(ys, [s.low, s.chin - 0.02, s.chin + 0.01], [0.06, 0.07, at(s.chin + 0.01)]), base)
        s.Zf = sm(np.minimum(base, 0.125), 1.6)
        if st == 'scarf': s.Zb = sm(s.Zb, 5)

    def at(s, a, y): return np.interp(y, s.ys, a)

    def surface(s, th, y):
        """Points on the head at azimuth th (0 forward) and height y."""
        th, y = np.broadcast_arrays(th, y)
        w, zf, zb = s.at(s.W, y), s.at(s.Zf, y), s.at(s.Zb, y)
        zc = zb + (zf - zb) * 0.5
        c, sn = np.cos(th), np.sin(th)
        face = ss(s.chin - 0.01, s.chin + 0.02, y) * ss(0.09, 0.04, y)
        e = np.where(c > 0, 2.1 + 0.25 * face, 2.1)
        f = lambda v: np.sign(v) * np.abs(v) ** (2 / e)
        x = w * f(sn); z = zc + np.where(c > 0, zf - zc, zc - zb) * f(c)
        # Narrow the jaw in front of the ears.
        j = s.at(s.J, y)
        taper = np.clip(j / np.maximum(w, 1e-3), 0.6, 1.0)
        if s.style != 'scarf': x = x * (1 + (taper - 1) * ss(0.0, 0.6, c) * 0.8)
        ax = np.abs(x); front = ss(0.2, 0.7, c)
        # Nose.
        t = np.clip((0.01 - y) / (0.01 - s.tip), 0, 1)
        prof = np.where(y > s.tip, t ** 1.3, ss(s.sub - 0.006, s.tip, y))
        nw = s.nw * (0.45 + 0.4 * t)
        d = s.nose_h * prof * gauss(ax, nw * 0.75)
        d += 0.004 * gauss(ax - s.nw * 0.8, 0.006) * gauss(y - s.sub - 0.006, 0.006)
        # Sockets, brow, cheeks, lips, chin.
        d -= 0.007 * gauss(ax - s.ex, 0.013) * gauss(y - 0.002, 0.009)
        d += 0.002 * gauss(ax - s.ex, 0.008) * gauss(y, 0.005)
        d += 0.003 * gauss(ax - s.ex, 0.02) * gauss(y - s.brow, 0.007)
        d += 0.004 * gauss(ax - 0.045, 0.016) * gauss(y + 0.025, 0.014)
        d += 0.003 * gauss(ax, s.mw * 0.7) * (gauss(y - s.mouth - s.lip * 0.5, 0.004) + gauss(y - s.mouth + s.lip * 0.5, 0.004))
        d -= 0.002 * gauss(ax, s.mw * 0.8) * gauss(y - s.mouth, 0.0018)
        d -= 0.003 * gauss(ax, 0.015) * gauss(y - (s.mouth + s.chin) / 2 - 0.004, 0.005)
        z = z + d * front
        return np.stack([x, y, z], -1)

    def prepare(s):
        Fv, Sv, Bv, k = s.Fv, s.Sv, s.Bv, s.k
        for v in (Fv, Sv, Bv):
            core = ndi.binary_erosion(v.M, iterations=6)
            v.tex = delight(fill(v.rgb, core, 4), core, 30, 0.35)
        # Hair colour from the back of the head.
        r0 = int(Bv.top + (s.top - 0.02) / k); c0 = int(s.bcx)
        s.hair = np.median(Bv.rgb[r0 - 15:r0 + 15, c0 - 25:c0 + 25].reshape(-1, 3), 0)
        s.bare = s.style not in ('bob', 'scarf', 'long', 'perm')

        # Where the ear sits in profile: the rearmost skin beside the cheek.
        y0 = s.ear_y = (s.sub + 0.004) / 2 - 0.006
        zz = np.linspace(-0.08, 0.06, 140)
        band = np.mean([sample(Sv.tex, s.zc + zz / s.ks, np.full_like(zz, s.srow(y))) for y in np.linspace(y0 - 0.015, y0 + 0.01, 8)], 0)
        skin = (band[:, 0] - band[:, 2] > 0.5 * (s.skin[0] - s.skin[2])) & (np.abs(lum(band) - lum(s.skin)) < 0.25)
        i0 = np.searchsorted(zz, 0.04); j = i0
        while j > 0 and skin[max(j - 4, 0):j + 1].any(): j -= 1
        s.ear_z = float(np.clip(zz[j] + 0.017, -0.03, -0.015)) if s.bare else -0.015
        # The profile's own eye, nose and lips would double those of the front view: paint cheek over them.
        rr, cc = np.mgrid[0:Sv.H, 0:Sv.W].astype(np.float32)
        py = np.interp(rr[:, 0], s.kn_r[::-1], s.kn_y[::-1])[:, None]; pz = (cc - s.zc) * s.ks
        cheek = np.median(sample(Sv.tex, s.zc + np.linspace(0.03, 0.045, 8) / s.ks, s.srow(np.full(8, -0.03))), 0)
        if np.abs(cheek - s.skin).max() > 0.2: cheek = s.skin
        # Bring the profile's skin to the tone of the front view.
        Sv.tex = np.clip(Sv.tex * np.clip(s.skin / (cheek + 1e-3), 0.85, 1.15), 0, 1).astype(np.float32); cheek = s.skin
        cut = np.interp(py, [s.chin, s.mouth, s.tip, 0.0, s.brow + 0.01], [0.05, 0.05, 0.048, 0.05, 0.06])
        if s.style == 'scarf': cut = cut + 0.012
        m = (ss(cut - 0.014, cut + 0.008, pz) * ss(s.chin - 0.01, s.chin + 0.005, py) * ss(s.brow + 0.03, s.brow + 0.012, py))[..., None]

        if s.style == 'scarf':
            m = m * ss(0.08, 0.16, np.abs(Sv.tex - s.hair).max(-1))[..., None]
            cheek = s.hair
        if s.style != 'scarf':
            # Carry each row's own cheek colour forward.
            col = sample(Sv.tex, np.full((Sv.H, 6), s.zc) + np.linspace(0.03, 0.04, 6)[None] / s.ks, rr[:, :6])
            col = np.median(col, 1)
            ok = (np.abs(col - s.skin).max(-1) < 0.15)[:, None]
            col = ndi.gaussian_filter1d(np.where(ok, col, s.skin), 8, axis=0)
            cheek = col[:, None] * np.ones_like(Sv.tex)
        s.side = (Sv.tex * (1 - m) + cheek * m).astype(np.float32)
        # Skin alone below the jaw.
        s.front, s.rear = s.necked(Fv, s.ey - s.chin / k), s.necked(Bv, Bv.top + (s.top - s.chin) / k)
        if s.framed: s.frame()
        if s.style != 'scarf':
            # Beside the jaw the front view shows hair and ears: carry the cheek out over them.
            rr, cc2 = np.mgrid[0:Fv.H, 0:Fv.W].astype(np.float32)
            fy, fx = (s.ey - rr) * k, (cc2 - s.cx) * k
            edge = np.maximum(s.at(s.J, fy) - 0.006, 0.02)
            inner = sample(s.front, s.cx + np.sign(fx) * edge / k, rr)
            inner = cv2.GaussianBlur(inner, (0, 0), 6)
            m3 = (ss(-0.006, 0.004, np.abs(fx) - edge) * ss(s.brow + 0.01, s.brow - 0.015, fy))[..., None]
            s.front = (s.front * (1 - m3) + (0.5 * inner + 0.5 * s.skin) * 0.97 * m3).astype(np.float32)
        s.side = s.necked(Sv, s.srow(s.chin), s.side)
        if s.framed:
            # Under the shell of hair the sides of the face are skin.
            m2 = (ss(-0.01, 0.02, s.brow - py) * ss(-0.03, 0.0, pz) * ss(s.chin - 0.04, s.chin - 0.01, py))[..., None]
            s.side = (s.side * (1 - m2) + s.skin * 0.95 * m2).astype(np.float32)

    def hairy(s, img):
        return (lum(img) < lum(s.hair) + s.meta.get('hcut', 0.35) * (lum(s.skin) - lum(s.hair))) & (np.abs(img - s.skin).max(-1) > 0.15)

    def frame(s):
        """Hair-only copies of the views, and how far the hair falls."""
        Fv, Sv, Bv, k = s.Fv, s.Sv, s.Bv, s.k
        s.hF, s.hS, s.hB = [fill(v.tex, ndi.binary_erosion(s.hairy(v.tex) & v.M, iterations=2), 5) for v in (Fv, Sv, Bv)]
        col = s.hairy(Bv.tex[:, int(s.bcx) - 30:int(s.bcx) + 30]).mean(1) > 0.5
        r = int(Bv.top + 0.05 / k)
        while r < Bv.H - 1 and col[r:r + 6].any(): r += 1
        s.fall = float(np.clip(s.top - (r - Bv.top) * k, s.chin - 0.06, -0.06))
        # Where the hair's front edge lies in profile.
        ys = np.linspace(s.fall, s.brow + 0.02, 12); edge = []
        for y in ys:
            zz = np.linspace(-0.1, 0.1, 100); h = s.hairy(sample(Sv.tex, s.zc + zz / s.ks, np.full_like(zz, s.srow(y))))
            h = ndi.uniform_filter1d(h.astype(float), 9) > 0.6
            j = 20
            while j < 99 and h[j:j + 8].any(): j += 1
            edge.append(zz[j])
        s.edge_y, s.edge_z = ys, ndi.gaussian_filter1d(np.clip(edge, 0.0, 0.05), 1.5)

    def shell_grid(s, R, C):
        """A shell of hair over the skull, open around the face."""
        u = np.linspace(0, 1, C + 1); v = np.linspace(0, 1, R)
        y = np.interp(v, [0, 0.15, 0.92, 1], [s.top + 0.004, s.top - 0.03, s.fall + 0.012, s.fall])[:, None]
        yy = np.minimum(y, s.top)
        w = s.at(s.Wh, yy) + 0.006; zb = s.at(s.Zbh, yy) - 0.006
        w = np.maximum(w, s.at(s.W, yy) + 0.006); zb = np.minimum(zb, s.at(s.Zb, yy) - 0.006)
        low = ss(s.fall + 0.03, s.fall, y); w = w * (1 - 0.1 * low); zb = zb + 0.012 * low
        zf = s.at(s.Zf, np.maximum(yy, 0.03)) + 0.008
        # Opening around the face.
        ez = np.interp(y, s.edge_y, s.edge_z)
        zc = (zb + zf) / 2
        a0 = np.arccos(np.clip((ez - zc) / (zf - zc), -0.9, 0.95))
        a0 = np.maximum(a0 * 0.9, np.arcsin(np.clip((s.at(s.J, np.maximum(yy, -0.05)) - 0.002) / w, 0, 0.95)))
        a0 = a0 * ss(s.brow + 0.05, s.brow + 0.01, y)
        th = a0 + (2 * np.pi - 2 * a0) * u[None]
        c, sn = np.cos(th), np.sin(th)
        f = lambda q: np.sign(q) * np.abs(q) ** 0.92
        # Locks.
        lock = 1 + (0.03 * np.sin(th * 13 + y * 12) + 0.015 * np.sin(th * 29 + 1.0)) * ss(0.08, 0.0, y)
        # Uneven ends.
        y = y + 0.008 * (0.5 + 0.5 * np.sin(th * 7 + 2 * np.sin(th * 3))) * ss(s.fall + 0.05, s.fall, y)
        rim = ss(0.0, 0.08, np.minimum(u, 1 - u))[None] * np.ones_like(y)
        tuck = 1 - (1 - np.minimum(1, s.at(s.W, yy) / w)) * (1 - rim) * (a0 > 0.05)
        x = w * f(sn) * lock * tuck; z = zc + np.where(c > 0, zf - zc, zc - zb) * f(c) * lock * tuck
        P = np.stack(np.broadcast_arrays(x, y, z), -1).copy()
        cap = 0.1 if R >= 6 else 0.6
        P[0, :, 0] *= cap; P[0, :, 2] = zc[0] + (P[0, :, 2] - zc[0]) * cap
        cen = np.c_[np.zeros(R), y[:, 0] - 0.01, zc[:, 0]]
        return P, gnorm(P, False, cen), gcoords(u, v)

    def shell_chart(s, W=384, H=256):
        P, N, G = s.shell_grid(50, 80)
        p, n = bake(G.reshape(-1, 2), tris(*P.shape[:2]), [P, N], W, H)
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        th = np.abs(np.arctan2(x, z))
        A = sample(s.hF, s.cx + x / s.k, s.ey - y / s.k); B = sample(s.hS, s.zc + z / s.ks, s.srow(y)); C = sample(s.hB, s.bcx - x / s.k, s.Bv.top + (s.top - y) / s.k)
        wf = 1 - ss(0.8, 1.15, th); wb = ss(1.9, 2.3, th); ws = np.clip(1 - wf - wb, 0, 1)
        o = A * wf[..., None] + B * ws[..., None] + C * wb[..., None]
        o = strands(o, 1.0)
        return (o * (0.75 + 0.25 * ss(0.0, 0.05, np.minimum(np.arange(W), W - 1 - np.arange(W)) / W))[None, :, None]).astype(np.float32)

    def necked(s, v, r, img=None):
        img = v.tex if img is None else img
        rr = np.arange(v.H)[:, None]
        chroma = lambda c: c / (c.mean(-1, keepdims=True) + 0.05)
        far = lambda c: np.abs(chroma(img) - chroma(c)).max(-1)
        if s.style == 'scarf':
            odd = ndi.binary_dilation((far(s.hair) > 0.25) & (rr > r), iterations=4); to = s.hair
        else:
            warm = img[..., 0] - img[..., 2]
            odd = ((far(s.skin) > 0.3) | (warm < 0.45 * (s.skin[0] - s.skin[2])) | (np.abs(lum(img) - lum(s.skin)) > 0.3)) & (rr > r - 0.005 / s.k)
            if s.style in ('bob', 'long', 'pony'): odd &= lum(img) > lum(s.hair) + 0.12
            if s.style == 'perm' or lum(s.hair) > 0.3: odd &= ~((np.abs(img - s.hair).max(-1) < 0.1) & (rr < r + 0.01 / s.k))
            odd |= (warm < 0.3 * (s.skin[0] - s.skin[2])) & (rr > r - 0.04 / s.k) & (np.abs(img - s.hair).max(-1) > 0.1) & (s.style not in ('bob', 'long', 'pony', 'perm'))
            odd = ndi.binary_dilation(odd, iterations=4) | (rr > r + 0.05 / s.k); to = s.skin * 0.93
        m = cv2.GaussianBlur(odd.astype(np.float32), (0, 0), 3)[..., None]
        return (img * (1 - m) + to * m).astype(np.float32)

    def colour(s, P, N):
        x, y, z = P[..., 0], P[..., 1], P[..., 2]
        k, ks = s.k, s.ks
        fc, fr = s.cx + x / k, s.ey - y / k
        sc, sr = s.zc + z / ks, s.srow(y)
        bc, br = s.bcx - x / k, s.Bv.top + (s.top - y) / k
        A, B, C = sample(s.front, fc, fr), sample(s.side, sc, sr), sample(s.rear, bc, br)
        th = np.abs(np.arctan2(x, z - 0.0))
        # The front view owns the face out to the cheeks; the profile owns the temples and ears.
        lim = np.interp(y, [s.chin - 0.03, s.chin + 0.02, -0.04, 0.0, 0.03, 0.06, 0.1], [0.7, 1.0, 1.12, 1.05, 0.95, 0.85, 0.75])
        wf = 1 - ss(lim - 0.15, lim + 0.2, th)
        if s.style != 'scarf':
            # Outside the jaw's outline the profile takes over.
            out = ss(-0.012, 0.008, np.abs(x) - s.at(s.J, y)) * ss(s.brow + 0.01, s.brow - 0.03, y) * ss(s.chin - 0.03, s.chin, y)
            wf = wf * (1 - 0.8 * out)
        if s.style == 'scarf':
            # Hair or cloth framing the face is seen from the front wherever it faces forward.
            wf = np.maximum(wf, ss(0.35, 0.7, N[..., 2]) * ss(1.6, 1.3, th))
        wb = ss(1.95, 2.3, th)
        # Over the crown blend toward the back view.
        cap = ss(s.top - 0.035, s.top - 0.01, y)
        wf = wf * (1 - 0.6 * cap)
        ws = np.clip(1 - wf - wb, 0, 1)
        o = A * wf[..., None] + B * ws[..., None] + C * wb[..., None]
        if s.style != 'scarf':
            # The throat is plain skin.
            m = (ss(s.chin + 0.002, s.chin - 0.02, y) * ss(2.4, 1.6, th) * (0.6 if s.style in ('bob', 'long', 'pony') else 0.9))[..., None]
            o = o * (1 - m) + s.skin * 0.94 * m
        return o

    def grid(s, R, C):
        u = np.linspace(-1, 1, C + 1)
        th = np.pi * np.sign(u) * (0.55 * np.abs(u) + 0.45 * np.abs(u) ** 2)
        v = np.linspace(0, 1, R)
        if R < 8: v = np.interp(v, [0, 1 / (R - 1), 1 - 1 / (R - 1), 1], [0, 0.1, 0.8, 0.95])
        # Rows from the crown down, closer together over the face.
        y = np.interp(v, [0, 0.12, 0.3, 0.82, 0.9, 1], [s.top, s.top - 0.03, 0.04, s.chin + 0.01, s.chin - 0.015, s.low])
        P = s.surface(th[None], y[:, None])
        cap = 0.15 if R >= 8 else 0.5
        P[0, :, 0] *= cap; P[0, :, 2] = P[0, :, 2] * cap + (1 - cap) * P[0, :, 2].mean()
        cen = np.c_[np.zeros(R), y - 0.01, (s.at(s.Zf, y) + s.at(s.Zb, y)) / 2]
        N = gnorm(P, True, cen)
        N[0] = [0, 1, 0]
        return P, N, gcoords((u + 1) / 2, v)

    def chart(s, W=512, H=320):
        P, N, G = s.grid(90, 128)
        p, n = bake(G.reshape(-1, 2), tris(*P.shape[:2]), [P, N], W, H)
        o = s.colour(p, unit(n)).astype(np.float32)
        if s.style in ('scarf', 'bald'): return o
        # Crisp the strands of the hair.
        d = np.abs(o - s.hair).max(-1) < np.abs(o - s.skin).max(-1)
        m = cv2.GaussianBlur((d & (p[..., 1] > s.chin - 0.02) & ((np.abs(np.arctan2(p[..., 0], p[..., 2])) > 1.2) | (p[..., 1] > s.brow + 0.02))).astype(np.float32), (0, 0), 3)
        return strands(o, m * (0.4 if s.style == 'perm' else 1.0), s.style == 'perm')

    def ears(s, n=8):
        """Small shells for the ears, textured from the profile."""
        out = []
        if not s.bare: return out
        y0, z0 = s.ear_y, s.ear_z
        w = float(s.at(s.W, y0))
        a = np.linspace(0, 2 * np.pi, n + 1); r = np.array([0.0, 0.6, 1.0, 0.9])
        for g in (-1, 1):
            A, R = np.meshgrid(a, r)
            lift = np.array([0.005, 0.008, 0.009, 0.0])[:, None]
            dz, dy = 0.014 * R * np.cos(A), 0.028 * R * np.sin(A)
            P = np.stack([g * (w - 0.004 + lift * (1 - 0.6 * np.cos(A))), y0 + dy, z0 + dz - 0.2 * dy], -1)
            # Sample the profile's ear through the head chart.
            th = np.arctan2(P[..., 0], P[..., 2]); q = np.abs(th) / np.pi
            u = (-0.55 + np.sqrt(0.55 ** 2 + 1.8 * q)) / 0.9 * np.sign(th)
            v = np.interp(P[..., 1], [s.low, s.chin - 0.015, s.chin + 0.01, 0.04, s.top - 0.03, s.top], [1, 0.9, 0.82, 0.3, 0.12, 0])
            N = unit(np.stack([g * np.ones_like(A), dy * 20, dz * 30], -1))
            out.append(Part(P, np.stack([(u + 1) / 2, v], -1), CHART, N=N))
        return out
