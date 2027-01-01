"""Tailored diners: each body is assembled from separately modelled parts, every part with one continuous unwrap.

The head comes from a close-up sheet (head.py); garments, limbs and shoes are measured and textured from a
standing A-pose sheet and then bent into a seated pose.
"""
import glob, os, pickle
import numpy as np, cv2
from scipy import ndimage as ndi
import head as Hd
from loft import Pic, fill, sample, ss, unit, lum, delight, Part, Body, tris, bake, gcoords, gnorm, sweep, raster, fill_nan
from mesh import blob, rod, lathe

TORSO, HIPS, LEG, ARM, HAND, SHOE, SWATCH, EXTRA = 22, 23, 24, 26, 28, 29, 7, 30
SEAT = 0.45
TABLE = 0.775  # height of a forearm resting on the table
# Acts whose leading arm is built apart and moved by the shader; 'bowl' moves both arms.
# Each vertex of such an arm is in the frame of its bone: +z along the bone, +y the top of the limb.
# Bones: 1, 2, 3 upper arm, forearm and hand of the leading arm; 4, 5, 6 the same for the other; 7 the morsel carried.
MOVING = ('scoop', 'sip', 'bowl')
# Wrist to the tip of the utensil, to the near rim of a cup, and to the middle of a held bowl.
REACH = {'sticks': 0.18, 'spoon': 0.16, 'cup': 0.1, 'bowl': 0.1}
# Material codes for the shader.
CLOTH, SKIN, HAIR = 0.0, 1.0, -1.0
NAMES = {'sh': 'shoulder_1_joint', 'el': 'forearm_joint', 'wr': 'hand_joint', 'hip': 'upLeg_joint', 'kn': 'leg_joint', 'an': 'foot_joint'}


def chroma(c): return c / (c.mean(-1, keepdims=True) + 0.06)


def cdist(img, c):
    return np.linalg.norm(chroma(img) - chroma(c), axis=-1) * 0.6 + np.abs(np.log((lum(img) + 0.06) / (lum(c) + 0.06))) * 0.5


def sm(a, g=2.0): return ndi.gaussian_filter1d(np.asarray(a, float), g, axis=0, mode='nearest')


def meta_hem(s): return s.meta.get('hem', 0.0)


_FOLDS = {}


def folds(work):
    """Panels of cloth wrinkles as relative shading, 0..3 torsos (front, back, front, back), 4 lap, 5 joint, 6 drape, 7 sleeve."""
    if work not in _FOLDS:
        out = []
        for f in sorted(glob.glob(work + '/folds*.jpg')):
            g = cv2.imread(f, 0).astype(np.float32) / 255; h, w = g.shape[0] // 2, g.shape[1] // 2
            for r in (0, 1):
                for c in (0, 1):
                    q = cv2.resize(g[r * h + 8:(r + 1) * h - 8, c * w + 8:(c + 1) * w - 8], (256, 256), interpolation=cv2.INTER_AREA)
                    q = q / cv2.GaussianBlur(q, (0, 0), 40, borderType=cv2.BORDER_REFLECT) - 1
                    q = cv2.GaussianBlur(q, (0, 0), 1.6)
                    out.append(np.clip(q / (q.std() + 1e-4), -2.5, 2.5).astype(np.float32))
        _FOLDS[work] = out or [np.zeros((256, 256), np.float32)] * 8
    return _FOLDS[work]


def wrinkle(panel, u, v, flip=False):
    """Shading of a panel at u, v in 0..1, mirrored beyond."""
    u = np.abs(np.asarray(u, float)); v = np.abs(np.asarray(v, float))
    u = 1 - np.abs(1 - u % 2); v = 1 - np.abs(1 - v % 2)
    if flip: u = 1 - u
    return sample(panel, u * 255, v * 255)


def rot(yaw, nod, roll):
    """Rotation of a head: roll about z, nod about x, then yaw about y."""
    c, s = np.cos(roll), np.sin(roll); Rz = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    c, s = np.cos(nod), np.sin(nod); Rx = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    c, s = np.cos(yaw), np.sin(yaw); Ry = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    return Ry @ Rx @ Rz


class Stand:
    """One standing view in metres: x across, h up from the floor."""
    def __init__(s, pic, H, flip=False):
        if flip: pic.flip()
        s.p = pic; s.k = H / (pic.bot - pic.top)
        J = {}
        for n, v in NAMES.items():
            q = sorted([pic.body[f'{sd}_{v}'][:2] for sd in ('left', 'right') if f'{sd}_{v}' in pic.body], key=lambda a: a[0])
            if len(q) == 2: J[n] = q
        s.cx = np.mean([q[0] for q in J.get('hip', J.get('sh', [[pic.W / 2]]))])
        s.J = {n: [s.m(a) for a in q] for n, q in J.items()}
        s.tex = delight(pic.tex, ndi.binary_erosion(pic.M, iterations=3), 18, 0.35)

    def m(s, a): return np.array([(a[0] - s.cx) * s.k, (s.p.bot - a[1]) * s.k])
    def px(s, x, h): return s.cx + np.asarray(x) / s.k, s.p.bot - np.asarray(h) / s.k
    def col(s, x, h, img=None): return sample(s.tex if img is None else img, *s.px(x, h))

    def span(s, h, x=0.0):
        c, r = s.px(x, h); q = s.p.span(r, c)
        return None if q is None else ((q[0] - s.cx) * s.k, (q[1] - s.cx) * s.k)

    def patch(s, x, h, r=0.03):
        g = np.linspace(-r, r, 9); X, Y = np.meshgrid(g + x, g + h)
        return np.median(s.col(X, Y).reshape(-1, 3), 0)


class Tailor:
    def __init__(s, work, marks, meta):
        s.meta = meta; s.id = i = meta['id']; s.var = int(i[1:]); s.rng = np.random.default_rng(s.var + 7)
        s.fem = fem = meta['sex'] == 'f'; s.act = meta['act']
        s.H = H = (1.60 if fem else 1.72) - (0.04 if meta['senior'] else 0)
        s.K = K = H / 1.70
        s.heavy = meta.get('heavy', 1.0)
        s.head = Hd.Head(work, marks, meta)
        s.folds = folds(work)
        s.F = Stand(Pic(f'{work}/cut/{i}b_0.png', marks[f'{i}b_0']), H)
        s.B = Stand(Pic(f'{work}/cut/{i}b_1.png', marks[f'{i}b_1']), H, True)
        for n, v in s.F.J.items(): s.B.J.setdefault(n, v)
        s.measure(); s.dress(); s.pose(); s.el = [None, None]

    # ---------- measuring the standing figure
    def measure(s):
        Fv, Bv, K = s.F, s.B, s.K
        avg = lambda n: (Fv.J[n][0][1] + Fv.J[n][1][1]) / 2
        s.sh, s.hip, s.kn, s.an = avg('sh'), avg('hip'), avg('kn'), avg('an')
        # Detected hips wander; hold them near their usual share of the height.
        s.hip = float(np.clip(s.hip, 0.5 * s.H, 0.53 * s.H)); s.sh = float(np.clip(s.sh, 0.79 * s.H, 0.82 * s.H))
        s.kn = float(np.clip(s.kn, 0.26 * s.H, 0.3 * s.H)); s.an = float(np.clip(s.an, 0.05, 0.1))
        s.shw = float(np.clip((Fv.J['sh'][1][0] - Fv.J['sh'][0][0]) / 2, 0.14, 0.21))
        s.skin = s.head.skin
        # Crotch: first row going down where the middle is empty.
        h = s.hip
        while h > s.hip - 0.3:
            c, r = Fv.px(0, h)
            if not Fv.p.M[int(r), int(c)]: break
            h -= 0.005
        s.crotch = float(np.clip(h, s.hip - 0.16, s.hip - 0.05))
        lx = Fv.J['kn'][1][0]
        s.legs = Fv.patch((Fv.J['hip'][1][0] + lx) / 2, s.crotch - 0.06, 0.025)
        if meta_hem(s) < -0.08: s.legs = Fv.patch(lx, s.kn, 0.025)
        # Centre each view on the neck.
        for V in (Fv, Bv):
            q = V.span(s.sh + 0.085 * K)
            if q and q[1] - q[0] < 0.2 and abs(sum(q) / 2) < 0.05:
                o = sum(q) / 2; V.cx += o / V.k
                V.J = {n: [j - [o, 0] for j in js] for n, js in V.J.items()}
        lx = Fv.J['kn'][1][0]
        s.shirt = Bv.patch(0, s.sh - 0.25, 0.06)
        if s.meta['hair'] in ('pony', 'scarf', 'long'): s.shirt = Bv.patch(0, s.hip + 0.15, 0.05)
        s.front = Fv.patch(0.07, s.sh - 0.22, 0.04)
        # Hem: where the trousers begin going up the leg.
        hs = np.arange(s.crotch - 0.12, s.hip + 0.25, 0.005)
        def hem_of(V):
            xs = np.linspace(0.04, 0.11, 8)
            c = V.col(xs[None].repeat(len(hs), 0), hs[:, None].repeat(8, 1))
            ref = V.patch(0.08, s.crotch - 0.08, 0.02)
            d = sm(np.median(cdist(c, ref), 1), 1.5)
            j = np.where((d > 0.22) & (hs > s.crotch - 0.05))[0]
            return hs[j[0]] if len(j) else None
        hf, hb = hem_of(Fv), hem_of(Bv)
        s.hem = float(np.clip(hf if hf is not None else s.hip, max(s.crotch - 0.02, s.hip - 0.08), s.hip + 0.14))
        s.hemb = float(np.clip(hb if hb is not None else s.hem, s.hem - 0.06, s.hem + 0.06))
        if 'hem' in s.meta: s.hem = s.hemb = s.hip + s.meta['hem']
        s.tucked = s.hem > s.hip + 0.03
        # A seated body's top rides up: keep the sampled hem and model a shorter one.
        s.ride = 0.0 if 'hem' in s.meta else max(0.0, s.hip - 0.02 - s.hem)
        if s.tucked: s.ride = s.hip + 0.01 - s.hem
        # Torso half widths.
        s.neckh = s.sh + 0.085 * K
        hs = s.hs = np.linspace(s.crotch, s.neckh, 80)
        def widths(V):
            w = np.array([(lambda q: (q[1] - q[0]) / 2 if q else np.nan)(V.span(h)) for h in hs])
            w = np.clip(fill_nan(w), 0.11, 0.24)
            # Above the armpit the arms join the outline.
            pit = s.sh - 0.16 * K
            most = s.shw + 0.025 * s.heavy
            w = np.where(hs > s.hip + 0.1, np.minimum(w, most), w)
            w0 = float(np.interp(pit, hs, w))
            nk = s.head.neck * s.meta.get('hk', 0.98) + 0.008
            prior = np.interp(hs, [pit, s.sh - 0.03, s.sh + 0.02, s.sh + 0.05, s.neckh - 0.012, s.neckh], [w0, max(w0, s.shw + 0.02), s.shw + 0.02, s.shw * 0.92, nk + 0.03, nk])
            m = ss(pit - 0.06, pit + 0.02, hs)
            w = sm(w * (1 - m) + np.where(hs > s.sh, prior, np.minimum(w, prior)) * m, 2.5)
            # The collar closes around the neck.
            return np.minimum(w, nk + (s.neckh - hs) * 3.5)
        s.wf, s.wb = widths(Fv), widths(Bv)
        # Texture is read with a steadier width so the chest does not swirl.
        steady = lambda w: np.where(hs > s.sh - 0.3 * K, np.minimum(w, np.interp(s.sh - 0.3 * K, hs, w)), w)
        s.tf, s.tb = steady(s.wf), steady(s.wb)
        s.w = (s.wf + s.wb) / 2
        # Loose tops hang from the chest.
        s.loose = s.meta.get('loose', 0.4 if s.hem < s.hip + 0.02 else 0.0)
        chest = float(np.interp(s.sh - 0.17 * K, hs, s.w))
        hang = np.where(hs < s.sh - 0.17 * K, np.maximum(s.w, chest * 0.97), s.w)
        s.w = sm(s.w + (hang - s.w) * s.loose, 2) * 0.98
        # Arms.
        s.arms = []
        for V in (Fv, Bv):
            for j in (0, 1):
                a, b, c = V.J['sh'][j], V.J['el'][j], V.J['wr'][j]
                s.arms.append((V, a, b, c))
        s.L1, s.L2 = 0.28 * K, 0.25 * K
        # Sleeve end along the arm.
        t = np.linspace(0, 1, 60); line = np.mean([s.along(*s.arms[q], t, np.zeros_like(t)) for q in (0, 1)], 0)
        fore = np.median(line[46:56], 0)
        s.armskin = fore if cdist(fore, s.skin) < 0.5 else s.skin
        if s.meta['sleeve'] == 'none': s.cuff = 0.0
        else:
            top = np.median(line[6:12], 0)
            d = sm(cdist(line, s.armskin) - cdist(line, top), 2)
            j = [q for q in range(10, 56) if (d[q:q + 4] < 0).all()]
            s.cuff = float(t[j[0]]) if j else (0.97 if s.meta['sleeve'] == 'long' else 0.32)
            s.cuff = float(np.clip(s.cuff, 0.6, 0.97) if s.meta['sleeve'] == 'long' else np.clip(s.cuff, 0.22, 0.45))
        if 'cuff' in s.meta: s.cuff = s.meta['cuff']
        # Shorts.
        s.cut = 1.0
        if s.meta['legs'] == 'shorts':
            t = np.linspace(0.2, 0.8, 60); line = s.legcol(Fv, 1, t, np.zeros_like(t))
            d = sm(cdist(line, s.legs), 2); j = [q for q in range(55) if (d[q:q + 5] > 0.3).all()]
            s.cut = float(np.clip(t[j[0]] if j else 0.45, 0.3, 0.6))
            s.legskin = np.median(line[min((j[0] if j else 25) + 8, 50):][:10], 0)
        s.shoe = Fv.patch(Fv.J['an'][1][0], 0.035, 0.015)

    def along(s, V, a, b, c, t, o, img=None):
        """Colour at fraction t along an arm and offset o across it (metres)."""
        t = np.asarray(t, float); o = np.asarray(o, float)
        u = np.clip(t * 2, 0, 1)[..., None]; v = np.clip(t * 2 - 1, 0, 1)[..., None]
        p = np.where((t < 0.5)[..., None], a + (b - a) * u, b + (c - b) * v)
        d = np.where((t < 0.5)[..., None], unit(b - a), unit(c - b))
        n = np.stack([-d[..., 1], d[..., 0]], -1)
        if n.reshape(-1, 2)[0, 1] < 0: n = -n
        q = p + n * o[..., None]
        return V.col(q[..., 0], q[..., 1], img)

    def legx(s, V, j, h):
        a, b, c = V.J['hip'][j], V.J['kn'][j], V.J['an'][j]
        return np.interp(h, [c[1], b[1], a[1]], [c[0], b[0], a[0]])

    def legcol(s, V, j, t, o, img=None):
        h = s.hip - np.asarray(t) * (s.hip - s.an)
        return V.col(s.legx(V, j, h) + o, h, img)

    def legw(s, V, j):
        """Measured centre and half width down a leg."""
        t = np.linspace(0, 1, 50); hs = s.hip - t * (s.hip - s.an); C, W = [], []
        for h in hs:
            x = float(s.legx(V, j, h)); q = V.span(min(h, s.crotch - 0.02), x)
            if q is None or q[1] - q[0] > 0.3: q = (x - 0.08, x + 0.08)
            C.append((q[0] + q[1]) / 2); W.append((q[1] - q[0]) / 2)
        return t, sm(C, 2), sm(np.clip(W, 0.03, 0.11), 2)

    # ---------- garments
    def dress(s):
        plain = not s.meta.get('print')
        s.plain = plain
        Fv, Bv = s.F, s.B
        if 'crisp' in s.meta:
            # Fine prints shimmer at a distance: ease their contrast.
            for V in (Fv, Bv):
                soft = cv2.GaussianBlur(V.tex, (0, 0), 0.012 / V.k)
                V.tex = (soft + (cv2.GaussianBlur(V.tex, (0, 0), 0.0025 / V.k) - soft) * s.meta['crisp']).astype(np.float32)
        # Clean the back of hair and scarves that the model carries separately.
        if s.meta['hair'] in ('pony', 'long', 'scarf', 'bob'):
            for V, ref in ((Bv, s.shirt), (Fv, s.front)):
                if V is Fv and s.meta['hair'] != 'scarf': continue
                rr, cc = np.mgrid[0:V.p.H, 0:V.p.W]; h = (V.p.bot - rr) * V.k; x = (cc - V.cx) * V.k
                if not plain:
                    # Carry the print up from below the hair.
                    r0, r1 = int(V.px(0, s.sh + 0.06)[1]), int(V.px(0, s.sh - 0.2)[1]); c0, c1 = int(V.px(-0.13, 0)[0]), int(V.px(0.13, 0)[0])
                    V.tex[r0:r1, c0:c1] = V.tex[r1:2 * r1 - r0, c0:c1][::-1]
                    continue
                bad = (cdist(V.tex, s.head.hair) < 0.35) & (h > s.sh - 0.4) & (np.abs(x) < 0.16)
                bad = ndi.binary_dilation(bad, iterations=5)
                good = V.p.M & ~bad & (h < s.sh) & (h > s.hem) & (np.abs(x) < 0.14)
                V.tex = fill(V.tex, good | (~bad & V.p.M), 6)
                V.tex = np.where(bad[..., None], fill(V.tex, good, 8), V.tex)

    def torso_dims(s, t):
        """Standing height, half width and half depth at t from hem (0) to neck (1)."""
        h0 = s.hem + s.ride
        h = h0 + t * (s.neckh - h0)
        tuck = ss(0.16, 0.0, t)
        w = np.interp(h, s.hs, s.w) * (1 - (0.1 if s.tucked else 0.08) * tuck)
        u = (h - s.hip) / (s.sh - s.hip)
        d = np.interp(u, [-0.3, 0.0, 0.3, 0.6, 0.8, 0.95, 1.05, 1.15], [0.122, 0.122, 0.116, 0.12, 0.12, 0.102, 0.08, 0.064]) * s.K
        d = d * (1 + (s.heavy - 1) * 1.6 * np.interp(u, [0, 0.35, 0.8, 1.1], [0.8, 1.2, 0.5, 0.2]))
        d = d + 0.006 * s.loose * ss(0.6, 0.1, u) - 0.016 * tuck
        if s.fem: d = d * 0.95
        return h, w, d

    def torso_fold(s, th, t):
        """Wrinkles of the seated top around 0."""
        v = np.clip(0.95 - t * 1.3, 0, 1.0)
        x = 0.5 + 0.45 * np.sin(th); fl = s.var % 2 == 1
        a = wrinkle(s.folds[2 * ((s.var // 2) % 2)], x, v, fl); b = wrinkle(s.folds[1 + 2 * ((s.var // 3) % 2)], x, v * 0.85, not fl) * 0.8
        m = ss(-0.3, 0.3, np.cos(th))
        return (a * m + b * (1 - m)) * ss(0.85, 0.6, t)

    def torso_grid(s, R, C, relief=1.0):
        """The torso standing, in (x, h, z)."""
        v = np.linspace(0, 1, R)
        t = np.interp(v, [0, 0.25, 1], [1, 0.8, 0]) if R > 4 else np.interp(v, [0, 1 / (R - 1), 1], [0.97, 0.8, 0])
        u = np.linspace(0, 1, C + 1); th = (u - 0.5) * 2 * np.pi
        h, w, d = s.torso_dims(t)
        c, sn = np.cos(th)[None], np.sin(th)[None]
        f = lambda q: np.sign(q) * np.abs(q) ** 0.85
        x = w[:, None] * f(sn); z = d[:, None] * f(c)
        hh = h[:, None] + 0 * x
        uu = (hh - s.hip) / (s.sh - s.hip)
        if s.fem: z = z + 0.018 * np.exp(-((np.abs(x) - 0.085) / 0.05) ** 2 - ((uu - 0.68) / 0.1) ** 2) * (c > 0)
        # Spine groove and shoulder blades.
        back = (c < 0) * np.sin(np.pi * np.clip(uu, 0, 1))
        z = z + 0.01 * np.exp(-(x / 0.03) ** 2) * back - 0.01 * np.exp(-((np.abs(x) - 0.09) / 0.05) ** 2 - ((uu - 0.78) / 0.12) ** 2) * (c < 0)
        # Shoulders roll forward toward the table.
        z = z + s.roll * ss(0.05, 0.18, np.abs(x)) * ss(0.5, 0.95, uu)
        TH, TT = np.broadcast_to(th[None], hh.shape), np.broadcast_to(t[:, None], hh.shape)
        ph = s.var * 1.7
        # Cloth hangs in a few broad flutes toward the hem.
        flute = (np.sin(TH * 5 + ph + hh * 6) * 0.6 + np.sin(TH * 8 + ph * 2 - hh * 10) * 0.4) * ss(0.55, 0.0, TT) * (0.3 + s.loose)
        k = 1 + 0.02 * flute
        if relief: k = k + 0.015 * relief * s.torso_fold(TH, TT)
        hh = hh + 0.012 * s.loose * np.sin(TH * 2 + ph) * ss(0.2, 0, TT)
        P = np.stack([x * k, hh, z * k], -1)
        return P, gcoords(u, v), TH, TT

    def wrap_col(s, th, h, wf, wb, hf=0.0, hb=0.0, src=None):
        """Colour around a trunk at azimuth th: front view ahead, back view behind."""
        x = np.sin(th) * 0.9
        A = s.F.col(x * wf, h + hf, None if src is None else src[0]); B = s.B.col(x * wb, h + hb, None if src is None else src[1])
        m = ss(-0.25, 0.25, np.cos(th))
        if A.ndim == 3: m = m[..., None]
        return A * m + B * (1 - m)

    def torso_chart(s, W=384, H=256):
        P, Gc, th, t = s.torso_grid(60, 96, 0)
        # Bake in unwrapped angle so the seam interpolates.
        tt, = bake(Gc.reshape(-1, 2), tris(*P.shape[:2]), [t], W, H)
        u = np.clip((np.arange(W) + 0.5 - 4) / (W - 8), 0, 1); th = np.broadcast_to((u - 0.5) * 2 * np.pi, tt.shape)
        h, _, _ = s.torso_dims(tt)
        lo = 1 - ss(0, 0.4, tt)
        # Stay inside the garment: above its hem and below the bare neck behind.
        hs = h + (0.03 - s.ride) * lo
        # Over the shoulders follow the narrowing of the mesh, so the neckline keeps its size.
        tf = np.interp(hs, s.hs, s.tf); up = ss(s.sh - 0.06, s.sh, hs)
        nar = 1 + (np.interp(hs, s.hs, s.w) / 0.9 / tf - 1) * up
        img = s.wrap_col(th, hs, tf * nar, np.interp(hs, s.hs, s.tb), 0, (s.hemb - s.hem) * lo)
        rear = s.B.col(np.sin(th) * 0.9 * np.interp(hs, s.hs, s.tb), np.minimum(hs, s.sh + 0.01) + (s.hemb - s.hem) * lo)
        m = (ss(0.1, -0.3, np.cos(th)) * ss(s.sh - 0.02, s.sh + 0.02, hs))[..., None]
        img = img * (1 - m) + rear * m
        if s.plain and cdist(s.shirt, s.legs) > 0.2:
            bad = (cdist(img, s.legs) < cdist(img, s.shirt)) & (tt < 0.3)
            bad = ndi.binary_dilation(bad, iterations=3)
            if bad.any() and bad.mean() < 0.3: img = fill(img.astype(np.float32), ~bad, 4)
        s.cloth0 = np.median(img[(tt > 0.3) & (tt < 0.7)].reshape(-1, 3), 0)
        if s.meta['sleeve'] != 'none':
            # Bare skin belongs only inside a modest neckline: outside it, read the cloth from lower down.
            _, w, _ = s.torso_dims(tt); x = np.abs(np.sin(th)) * w
            inside = (x < 0.012 + 0.6 * np.maximum(hs - s.sh - 0.01, 0)) & (hs > s.sh + 0.01) & (np.cos(th) > 0.5)
            warm = (img[..., 0] - img[..., 2]) - (s.cloth0[0] - s.cloth0[2])
            bare = ((cdist(img, s.armskin) < cdist(img, s.cloth0)) | (warm > 0.5 * (s.armskin[0] - s.armskin[2] - s.cloth0[0] + s.cloth0[2]))) & (hs > s.sh - 0.12) & ~inside
            if cdist(s.cloth0, s.armskin) < 0.18: bare = (np.cos(th) < 0.5) & (hs > s.sh + 0.02)
            bare = ndi.binary_dilation(bare, iterations=4) & ~inside
            if bare.any():
                low = s.sh - 0.1 - np.abs((hs - s.sh + 0.1) % 0.2 - 0.1)
                cl = s.wrap_col(th, low, np.interp(low, s.hs, s.tf) * 0.8, np.interp(low, s.hs, s.tb) * 0.8)
                m = cv2.GaussianBlur(bare.astype(np.float32), (0, 0), 1.5)[..., None]
                img = img * (1 - m) + cl * m
        # Shade of the folds of a seated body and of the hem.
        amp = 0.05 if s.plain else 0.045
        img = img * (1 + amp * s.torso_fold(th, tt))[..., None] * (0.84 + 0.16 * ss(0, 0.04, tt))[..., None]
        return np.clip(img, 0, 1).astype(np.float32)

    # ---------- seated pose
    def pose(s):
        K, r = s.K, s.rng
        s.hipy = SEAT + 0.085 * K
        lean = {'scoop': 0.3, 'bowl': 0.28, 'phone': 0.3, 'chat': 0.2, 'sip': 0.16}[s.act] + r.uniform(-0.08, 0.1)
        s.lean = lean
        hunch = r.uniform(0.8, 1.3)
        s.roll = r.uniform(0.015, 0.035) * (1.2 if s.act in ('scoop', 'phone', 'bowl') else 0.7)
        # Spine: from the hips up, rounding forward over the shoulders.
        L = s.neckh - s.hip
        q = np.linspace(-0.3, 1.1, 90)
        ang = lean * (0.55 + 1.0 * ss(0.0, 1.0, q)) + 0.26 * hunch * ss(0.6, 1.1, q)
        ds = (q[1] - q[0]) * (0.5 * L + 0.5 * 0.6 * K) * 0.95
        y = np.cumsum(np.cos(ang)) * ds; z = np.cumsum(np.sin(ang)) * ds
        i0 = np.searchsorted(q, 0)
        s.sq, s.sy, s.sz, s.sa = q, y - y[i0] + s.hipy, z - z[i0], ang
        s.side = r.uniform(-0.035, 0.035)
        s.twist = r.uniform(-0.1, 0.1) + (0.06 if s.act in MOVING else 0)
        s.tilt = r.uniform(-0.06, 0.06)
        top = s.bend(np.array([[0, s.sh, 0.0]]))[0]
        s.shy, s.shz = top[1], top[2]
        s.neckp = s.bend(np.array([[0, s.neckh, 0.0]]))[0]
        # Head.
        nod = {'scoop': 0.2, 'bowl': 0.22, 'phone': 0.3, 'chat': 0.06, 'sip': 0.1}[s.act] + r.uniform(-0.05, 0.06)
        s.nod = nod
        s.hk = s.meta.get('hk', 0.98)
        free = s.act not in MOVING
        s.HR = rot(r.uniform(-0.25, 0.25) if free else r.uniform(-0.08, 0.08), nod, r.uniform(-0.1, 0.1) if free else r.uniform(-0.06, 0.06))
        # The base of the skull sits over the top of the neck.
        base = np.array([0, s.head.chin + 0.01, -0.01])
        s.ho = s.neckp + [0, -0.004 * K, 0.012] - base @ s.HR.T * s.hk
        s.mouth = s.place(np.array([0, s.head.mouth, float(s.head.at(s.head.Zf, s.head.mouth))]))
        s.crown = float(s.place(np.array([0, s.head.top, 0]))[1])
        # Legs: one foot ahead and the other tucked, both tucked, or knees apart.
        kind = s.var % 4
        splay = r.uniform(0.02, 0.08) if not s.fem else r.uniform(-0.02, 0.03)
        if kind == 2: splay += 0.03
        lead = r.choice([-1, 1])
        s.legj = []
        for g in (-1, 1):
            step = [(0.02 if g == lead else -0.16), -0.15 + r.uniform(-0.03, 0.03), r.uniform(-0.14, 0.0), (0.06 if g == lead else -0.1)][kind]
            sp = splay * (r.uniform(0.6, 1.3))
            hip = np.array([g * 0.09 * K, s.hipy, 0.0])
            kn = np.array([g * (0.11 * K + sp), s.hipy + r.uniform(-0.01, 0.015), 0.41 * K + step * 0.3])
            an = np.array([g * max(0.09, 0.14 * K + sp * 1.2 + r.uniform(-0.01, 0.03)), 0.085, kn[2] + step])
            s.legj.append((hip, kn, an))
        w = float(np.interp(s.sh - 0.03, s.hs, s.w))
        s.roots = [s.bend(np.array([[g * (w - 0.045), s.sh - 0.05, s.roll * 0.8]]))[0] for g in (-1, 1)]

    def bend(s, P):
        """Standing trunk coordinates to the seated pose."""
        P = np.asarray(P, float); q = (P[..., 1] - s.hip) / (s.neckh - s.hip)
        y, z, a = (np.interp(q, s.sq, v) for v in (s.sy, s.sz, s.sa))
        # The collar stays nearer level than the spine.
        a = a * (1 - 0.45 * ss(0.8, 1.0, q))
        d = P[..., 2]; x = P[..., 0]
        # The belly folds in over the lap.
        d = np.where(d > 0, d * (1 - 0.25 * ss(0.25, -0.05, q)), d)
        up = np.clip(q, 0, 1.1); tw = s.twist * up
        x2, d2 = x * np.cos(tw) + d * np.sin(tw), d * np.cos(tw) - x * np.sin(tw)
        return np.stack([x2 + s.side * up, y - d2 * np.sin(a) + x * s.tilt * up, z + d2 * np.cos(a)], -1)

    def place(s, P): return np.asarray(P) @ s.HR.T * s.hk + s.ho

    def up(s, y):
        u = np.clip((y - s.hipy) / (s.shy - s.hipy), 0, 1); return u * u * (3 - 2 * u)

    def weights(s, P, head=0.0, lead=0.0, other=0.0):
        sh = P.shape[:-1]; W = np.zeros(sh + (4,))
        W[..., 0] = head; W[..., 1] = lead; W[..., 2] = other; W[..., 3] = s.up(P[..., 1])
        return W

    def is_cloth(s, cid, Gc):
        if not s.plain or np.ptp(s.shirt) > 0.3 or s.shirt.mean() < 0.25: return 0.0
        im = s.charts[cid]; h, w = im.shape[:2]
        c = sample(im, Gc[..., 0] * (w - 8) + 4, Gc[..., 1] * (h - 8) + 4)
        return np.clip(1.5 - cdist(c, s.cloth0) / 0.3, 0, 1)

    # ---------- charts
    def charts_(s):
        ch = s.charts = {}
        ch[Hd.CHART] = s.head.chart(384, 256)
        if s.head.framed: ch[21] = s.head.shell_chart(256, 192)
        ch[TORSO] = s.torso_chart()
        ch[HIPS] = s.hips_chart()
        ch[LEG] = s.leg_chart(1)
        ch[ARM] = s.arm_chart()
        ch[HAND] = s.hand_chart()
        ch[SHOE] = s.shoe_chart()
        v = s.var
        sw = [[0.8, 0.78, 0.74], [[0.45, 0.3, 0.2], [0.72, 0.52, 0.26], [0.25, 0.12, 0.07]][v % 3],
              [0.8, 0.8, 0.78] if s.meta.get('spoon') else ([0.62, 0.46, 0.3] if v % 2 else [0.5, 0.16, 0.12]),
              [[0.85, 0.7, 0.4], [0.6, 0.32, 0.15], [0.35, 0.5, 0.2], [0.85, 0.82, 0.72]][v % 4],
              [[0.8, 0.78, 0.74], [0.5, 0.24, 0.2], [0.6, 0.66, 0.72]][v % 3], [0.86, 0.83, 0.74], [0.07, 0.07, 0.08], [0.3, 0.36, 0.45]]
        ch[SWATCH] = np.repeat(np.repeat(np.array(sw, np.float32)[None], 8, 0), 8, 1)
        if s.meta['hair'] in ('pony', 'bun', 'scarf', 'long'): ch[EXTRA] = s.extra_chart()
        return ch

    def hips_chart(s, W=128, H=64):
        u, v = np.meshgrid(np.linspace(0, 1, W), np.linspace(0, 1, H)); th = (u - 0.5) * 2 * np.pi
        h = s.hem + 0.02 - v * (s.hem + 0.02 - s.crotch + 0.02)
        hh = np.maximum(h, s.crotch + 0.03)
        img = s.wrap_col(th, np.minimum(hh, s.hem - 0.05), np.interp(hh, s.hs, s.wf) * 0.8, np.interp(hh, s.hs, s.wb) * 0.8, 0, min(0, s.hemb - s.hem))
        bad = ndi.binary_dilation(cdist(img, s.legs) > 0.25, iterations=3)
        img = fill(img.astype(np.float32), ~bad, 6) if (~bad).mean() > 0.4 else np.broadcast_to(s.legs, img.shape).copy()
        img = 0.6 * img + 0.4 * s.legs
        img = img * (1 + 0.06 * wrinkle(s.folds[4], u * 2, v))[..., None]
        return np.clip(img * (0.8 + 0.2 * ss(0.0, 0.3, v))[..., None], 0, 1).astype(np.float32)

    def leg_fold(s, th, t):
        tk = (s.hip - s.kn) / (s.hip - s.an); x = 0.5 + 0.6 * np.sin(th); fl = s.var % 2 == 0
        lap = wrinkle(s.folds[4], x, (t - 0.05) * 2.5, fl) * ss(tk, tk - 0.15, t)
        knee = wrinkle(s.folds[5], x, (t - tk + 0.12) * 3, fl) * np.exp(-((t - tk - 0.03) / 0.08) ** 2) * (0.4 + 0.6 * ss(0.5, -0.5, np.cos(th)))
        drape = wrinkle(s.folds[6], x, (t - tk) / (1 - tk), fl) * ss(tk, tk + 0.12, t)
        return (0.8 * lap + 0.6 * knee + 0.8 * drape) * (t < s.cut)

    def leg_chart(s, j, W=128, H=256):
        u, v = np.meshgrid(np.linspace(0, 1, W), np.linspace(0, 1, H))
        th = (u - 0.5) * 2 * np.pi; t = 0.08 + v * 0.92
        out = 0
        for V, m in ((s.F, ss(-0.3, 0.3, np.cos(th))), (s.B, 1 - ss(-0.3, 0.3, np.cos(th)))):
            tt, C, Wd = s.legw(V, j)
            h = s.hip - t * (s.hip - s.an)
            x = np.interp(t, tt, C) + np.sin(th) * 0.85 * np.interp(t, tt, Wd)
            top = min(s.crotch - 0.01, s.hem - (0.14 if meta_hem(s) < -0.08 else 0.03))
            out = out + V.col(x, np.minimum(h, top)) * m[..., None]
        out = out * (1 + 0.055 * s.leg_fold(th, t))[..., None]
        # Dark trousers keep some tone in shade.
        out = out + 0.06 * (1 - ss(0.1, 0.35, lum(out)))[..., None]
        if s.cut < 1: out = out * (1 - 0.2 * np.exp(-((t - s.cut) / 0.012) ** 2))[..., None]
        return np.clip(out, 0, 1).astype(np.float32)

    def arm_fold(s, th, v):
        x = 0.5 + 0.6 * np.sin(th)
        return wrinkle(s.folds[4], x, v * 1.2, s.var % 2 == 0) * (0.7 + 0.6 * np.exp(-((v - 0.5) / 0.12) ** 2))

    def arm_chart(s, W=96, H=192):
        u, v = np.meshgrid(np.linspace(0, 1, W), np.linspace(0, 1, H))
        th = (u - 0.5) * 2 * np.pi
        t = np.clip(v, 0.08, 0.97)
        o = np.sin(th) * np.where(t < s.cuff, 0.025, 0.018) * (1 - 0.4 * t)
        m = ss(-0.3, 0.3, np.cos(th))[..., None]
        tc = np.where(v < s.cuff, np.minimum(t, s.cuff - 0.04), t)
        A = s.along(*s.arms[1], tc, o); B = s.along(*s.arms[3], tc, o)
        img = A * m + B * (1 - m)
        cloth = (v < s.cuff)[..., None]
        # Keep skin clean and the sleeve's edge crisp.
        rel = np.clip(lum(img) / (cv2.GaussianBlur(lum(img).astype(np.float32), (0, 0), 8) + 1e-3), 0.9, 1.1)[..., None]
        # The arm chart is muted with the clothes: make up for it on the skin.
        l0 = lum(s.armskin); sk = np.clip(l0 + (s.armskin - l0) * 0.95 / s.meta.get('mute', 0.8), 0, 1)
        skin = sk * (1 + (rel - 1) * 0.5) * (0.97 + 0.05 * np.cos(th))[..., None]
        if cloth.any():
            bad = (cdist(img, s.shirt) > 0.4 if s.plain else cdist(img, s.armskin) < 0.25) & cloth[..., 0]
            ok = cloth[..., 0] & ~bad
            if s.plain or ok.mean() > 0.05:
                img = fill(img.astype(np.float32), ok, 5) if ok.mean() > 0.05 else np.broadcast_to(s.shirt, img.shape) * rel
        if s.plain and cloth.any():
            # Sleeves match the body of the top.
            img = img * np.clip(s.cloth0 / (np.median(img[cloth[..., 0]], 0) + 1e-3), 0.7, 1.4)
        img = img * (1 + 0.045 * s.arm_fold(th, v))[..., None] * (0.85 + 0.15 * ss(0, 0.03, s.cuff - v))[..., None]
        skin = skin * (0.78 + 0.22 * ss(0, 0.07, v - s.cuff if s.cuff > 0 else v + 1))[..., None]
        return np.clip(np.where(cloth, img, skin), 0, 1).astype(np.float32)

    def hand_chart(s, W=32, H=32):
        u, v = np.meshgrid(np.linspace(0, 1, W), np.linspace(0, 1, H))
        k = 1 - 0.1 * np.exp(-((v - 0.5) / 0.04) ** 2) - 0.06 * ss(0.5, 1, v)
        c = s.armskin * k[..., None] * np.array([1.02, 0.98, 0.97])
        return np.clip(c, 0, 1).astype(np.float32)

    def shoe_chart(s, W=64, H=64):
        """u around the shoe (0.5 on top), v from heel to toe."""
        u, v = np.meshgrid(np.linspace(0, 1, W), np.linspace(0, 1, H))
        th = (u - 0.5) * 2 * np.pi
        x0 = s.F.J['an'][1][0]; q = s.F.span(0.03, x0) or (x0 - 0.05, x0 + 0.05)
        cx, hw = (q[0] + q[1]) / 2, min((q[1] - q[0]) / 2, 0.06)
        h = 0.012 + 0.07 * np.clip(np.cos(th), 0, 1) * (1 - 0.5 * v)
        img = s.F.col(cx + np.sin(th) * hw * 0.8, h)
        img = np.where((cdist(img, s.shoe) < 0.35)[..., None], 0.5 * img + 0.5 * s.shoe, s.shoe)
        sole = ss(2.0, 2.3, np.abs(th))[..., None]
        sc = np.array([0.75, 0.74, 0.72]) if lum(s.shoe) > 0.5 else s.shoe * 0.6
        return np.clip(img * (1 - sole) + sc * sole, 0, 1).astype(np.float32)

    def extra_chart(s, W=96, H=128):
        """Hair or scarf hanging from the head, from the back view."""
        hd = s.head; Bv = hd.Bv
        u, v = np.meshgrid(np.linspace(0, 1, W), np.linspace(0, 1, H))
        st = s.meta['hair']
        y0, y1, hw = {'pony': (0.07, -0.03, 0.04), 'bun': (0.03, -0.04, 0.035), 'scarf': (0.06, hd.chin - 0.12, 0.07), 'long': (0.05, hd.chin, 0.06)}[st]
        y = y0 + (y1 - y0) * v; x = (u - 0.5) * 2 * hw
        img = sample(Bv.tex, hd.bcx + x / hd.k, Bv.top + (hd.top - y) / hd.k)
        ok = cdist(img, hd.hair) < 0.45
        img = fill(img, ok, 4) if ok.mean() > 0.1 else np.broadcast_to(hd.hair, img.shape).copy()
        if st == 'scarf':
            img = np.broadcast_to(hd.hair, img.shape) * (1 + 0.06 * np.sin(u * 30 + v * 4 + np.sin(u * 9)) * v)[..., None]
            return np.clip(img * (1 + 0.04 * wrinkle(s.folds[6], u, v))[..., None], 0, 1).astype(np.float32)
        # Locks of hair running down.
        img = (0.7 if st == 'long' else 0.5) * cv2.GaussianBlur(img.astype(np.float32), (0, 0), sigmaX=1.2, sigmaY=6 if st == 'long' else 12) + (0.3 if st == 'long' else 0.5) * hd.hair
        rng = np.random.default_rng(s.var)
        lock = ndi.gaussian_filter1d(rng.standard_normal(W), 2.5, mode='wrap'); lock /= lock.std()
        img = img * (1 + 0.1 * lock[None] + 0.06 * np.sin(u * 2 * np.pi * 9 + np.sin(v * 4 + s.var)))[..., None] * (1 - 0.05 * v)[..., None]
        return Hd.strands(img, 1.6)

    # ---------- parts
    def build(s, lod):
        B = Body(s.charts); K = s.K
        n = lambda a, b, c, d: (a, b, c, d)[lod]
        # Head.
        P, N, Gc = s.head.grid(n(24, 11, 5, 4), n(28, 14, 7, 4))
        Q = s.place(P)
        # The foot of the neck goes down inside the collar.
        foot = ss(s.head.chin - 0.01, s.head.low, P[..., 1])[..., None]
        cen = Q[-1].mean(0); into = s.bend(np.array([[0, s.neckh - 0.06, 0.0]]))[0]
        Q = Q + foot * (into + (Q - cen) * [0.7, 0.5, 0.7] - Q)
        hw = ss(s.head.low + 0.01, s.head.chin + 0.01, P[..., 1])
        ao = 0.85 + 0.15 * ss(s.head.chin - 0.03, s.head.chin + 0.01, P[..., 1])
        im = s.charts[Hd.CHART]; c = sample(im, Gc[..., 0] * (im.shape[1] - 8) + 4, Gc[..., 1] * (im.shape[0] - 8) + 4)
        hair = (cdist(c, s.head.hair) < cdist(c, s.skin)) & (s.meta['hair'] != 'scarf')
        mat = np.where(hair, HAIR, SKIN) if s.meta['hair'] != 'scarf' else np.where(cdist(c, s.skin) < 0.3, SKIN, CLOTH)
        B.add(Part(Q, Gc, Hd.CHART, N=N @ s.HR.T, W=s.weights(Q, hw), ao=ao, mat=mat))
        if lod == 0:
            for e in s.head.ears(6):
                Q = s.place(e.P); B.add(e.moved(Q, e.N @ s.HR.T), W=s.weights(Q, 1.0), mat=SKIN)
        if s.head.framed:
            P, N, Gc = s.head.shell_grid(n(11, 6, 3, 3), n(20, 12, 6, 4))
            Q = s.place(P); hw = 0.4 + 0.6 * ss(s.head.chin - 0.04, s.head.chin + 0.04, P[..., 1])
            B.add(Part(Q, Gc, 21, N=N @ s.HR.T, W=s.weights(Q, hw), mat=HAIR))
            if lod == 0: B.add(Part(Q - (N @ s.HR.T) * 0.004, Gc, 21, N=-(N @ s.HR.T), W=s.weights(Q, hw), mat=HAIR, ao=0.5))
        s.torso(B, lod); s.hips(B, lod); s.extra(B, lod)
        for j in (0, 1): s.leg(B, j, lod); s.foot(B, j, lod); s.arm(B, j, lod)
        return B.done()

    def torso(s, B, lod):
        R, C = ((22, 26), (10, 12), (5, 6), (3, 5))[lod]
        P, Gc, th, t = s.torso_grid(R, C, 1.0 if lod == 0 else 0.0)
        if lod >= 2: P[..., [0, 2]] *= 1.08
        Q = s.bend(P)
        # An untucked hem rests on the lap in front and on the seat behind.
        Q[..., 1] = np.maximum(Q[..., 1], SEAT + 0.05)
        # The seat rounds under behind.
        Q[..., 2] = Q[..., 2] + 0.03 * ss(0.0, -0.1, Q[..., 2]) * ss(s.hipy + 0.06, SEAT + 0.04, Q[..., 1])
        lap = ss(0.04, 0.16, Q[..., 2]) * ss(s.hipy + 0.2, s.hipy + 0.1, Q[..., 1])
        Q[..., 1] = Q[..., 1] + lap * np.maximum(0, s.hipy + 0.085 * s.K - Q[..., 1]) * 0.9
        cen = s.bend(np.c_[np.zeros(R), P[:, 0, 1], np.zeros(R)])
        N = gnorm(Q, True, cen)
        B.add(Part(Q, Gc, TORSO, N=N, W=s.weights(Q), ao=0.9 + 0.1 * ss(0, 0.2, t), cloth=s.is_cloth(TORSO, Gc)))
        if lod < 2:
            # The hem's thickness.
            L = np.stack([Q[-1], Q[-1] + (cen[-1] - Q[-1]) * 0.12 + [0, 0.01, 0]])
            G2 = np.stack([Gc[-1], Gc[-1]])
            B.add(Part(L, G2, TORSO, N=np.broadcast_to([0, -1.0, 0], L.shape), ao=0.6, cloth=s.is_cloth(TORSO, G2)))
            # Close the neckline.
            L = np.stack([Q[0] + (cen[0] - Q[0]) * 0.5 - [0, 0.01, 0], Q[0]])
            B.add(Part(L, np.stack([Gc[0], Gc[0]]), TORSO, N=np.broadcast_to([0, 1.0, 0], L.shape), W=s.weights(L), ao=0.8))

    def hips(s, B, lod):
        if lod == 3: return
        R, C = ((9, 14), (5, 8), (3, 5))[lod]
        w = float(np.interp(s.hip, s.hs, s.w)); K = s.K
        v = np.linspace(0, 1, R); u = np.linspace(0, 1, C + 1)
        # Rings run from the waist down and round under the seat toward the thighs.
        top = max(s.hem + s.ride + 0.05, s.hip + 0.06)
        a0 = s.bend(np.array([[0, top, 0.0]]))[0]
        path = np.array([a0 + [0, 0.02, 0], [0, s.hipy + 0.03, 0.015], [0, s.hipy, 0.06], [0, s.hipy - 0.005, 0.13 * K], [0, s.hipy - 0.01, 0.2 * K]])
        q = np.linspace(0, 4, R); path = np.stack([np.interp(q, range(5), path[:, i]) for i in range(3)], 1)
        if R > 5: path = np.r_[path[:1], sm(path, 1.0)[1:-1], path[-1:]]
        _, _, d0 = s.torso_dims(np.array(0.1)); g = 1.0 if s.tucked else 0.84
        rx = np.interp(q, range(5), [w * 0.9 * g, w * 0.97 * g, w * 0.97 * g, w * 0.9, w * 0.7]); ry = np.interp(q, range(5), [0.9 * g, 0.84 * g, 0.76, 0.68, 0.5]) * float(d0)
        P, _ = sweep(path, rx, ry, C, [1, 0, 0], 2.3, a0=-np.pi / 2)
        P[..., 1] = np.maximum(P[..., 1], SEAT - 0.005)
        B.add(Part(P, gcoords(u, v), HIPS, centre=path, ao=0.9))

    def leg(s, B, j, lod):
        R, C = ((18, 12), (8, 7), (4, 4), (3, 3))[lod]
        hip, kn, an = s.legj[j]; K = s.K
        tt, _, Wd = s.legw(s.F, j)
        v = np.linspace(0, 1, R); t = 0.08 + v * 0.92
        tk = (s.hip - s.kn) / (s.hip - s.an)
        if lod >= 2:
            t = np.array([0.08, tk - 0.12, tk, 1.0] if lod == 2 else [0.0, tk, 1.0]); v = (t - 0.08) / 0.92
        elif s.cut < 1 and lod == 0:
            t = np.unique(np.r_[t, s.cut - 0.004, s.cut + 0.004]); v = (t - 0.08) / 0.92
        path = np.where((t < tk)[:, None], hip + (kn - hip) * (t / tk)[:, None], kn + (an - kn) * ((t - tk) / (1 - tk))[:, None])
        # A rounded knee.
        if lod < 2: path = np.r_[path[:1], sm(path, 1.0 if lod == 0 else 0.6)[1:-1], path[-1:]]
        prior = np.interp(t, [0, 0.1, 0.3, tk, tk + 0.12, 0.85, 1], [0.095, 0.095, 0.082, 0.064, 0.062, 0.052, 0.05]) * K * (1 + (s.heavy - 1) * 0.6)
        r = 0.5 * prior + 0.5 * np.clip(np.interp(t, tt, Wd) * 1.08, prior * 0.85, prior * 1.35)
        # Thighs grow out of the hips.
        if lod < 2: r = r * (0.65 + 0.35 * ss(0.08, 0.32, t))
        if s.cut < 1: r = r * np.where(t < s.cut, 1.06, 0.9)
        if lod >= 2: r = r * 1.12
        # side axis: u=0.5 is the front of the leg, which faces up on the thigh.
        thigh = ss(tk + 0.05, tk - 0.1, t)
        u = np.linspace(0, 1, C + 1); th = (u - 0.5) * 2 * np.pi
        P, ang = sweep(path, r * (1 + 0.08 * thigh), r * (1 - 0.12 * thigh), C, [1, 0, 0], 2.3, a0=-np.pi / 2)
        if lod < 2:
            TH, TT = np.meshgrid(th, t)
            k = 1 + (0.035 if lod == 0 else 0.0) * s.leg_fold(TH, TT) + 0.03 * np.sin(TH * 4 + s.var + j) * (TT < s.cut) * ss(tk, 1, TT)
            P = path[:, None] + (P - path[:, None]) * k[..., None]
            # Cloth sags under the thigh and behind the knee.
            sag = np.clip(-np.cos(TH), 0, 1) * np.exp(-((TT - tk - 0.02) / 0.1) ** 2) * (TT < s.cut)
            P = P + (P - path[:, None]) * 0.15 * sag[..., None]
        P[..., 1] = np.where(P[..., 2] < 0.25, np.maximum(P[..., 1], SEAT), P[..., 1])
        mat = np.where(t < s.cut, CLOTH, SKIN)[:, None] + 0 * ang[None]
        B.add(Part(P, gcoords(u if j else 1 - u, v), LEG, centre=path, mat=mat))

    def foot(s, B, j, lod):
        if lod == 3: return
        R, C = ((8, 8), (4, 6), (3, 4))[lod]
        an = s.legj[j][2]; K = s.K * (0.95 if s.fem else 1)
        v = np.linspace(0, 1, R)
        z = -0.06 + v * 0.25 * K
        w = np.interp(v, [0, 0.08, 0.3, 0.65, 0.85, 0.96, 1], [0.015, 0.034, 0.038, 0.048, 0.045, 0.034, 0.015]) * K
        hgt = np.interp(v, [0, 0.08, 0.3, 0.5, 0.7, 0.9, 1], [0.05, 0.08, 0.1, 0.08, 0.062, 0.052, 0.035]) * K
        if lod >= 2: w = np.maximum(w, 0.03); hgt = np.maximum(hgt, 0.05)
        u = np.linspace(0, 1, C + 1); th = (u - 0.5) * 2 * np.pi
        x = w[:, None] * np.sin(th)[None]; y = hgt[:, None] * (0.5 + 0.5 * np.sign(np.cos(th)) * np.abs(np.cos(th)) ** 0.8)[None]
        y = np.maximum(y, 0.004)
        g = -1 if j == 0 else 1; yaw = g * (0.1 + 0.15 * ((s.var * 7 + j * 3) % 5) / 4)
        X = x * np.cos(yaw) + z[:, None] * np.sin(yaw); Z = -x * np.sin(yaw) + z[:, None] * np.cos(yaw)
        P = np.stack([an[0] + X, y, an[2] + Z], -1)
        cen = np.c_[an[0] + z * np.sin(yaw), hgt / 2, an[2] + z * np.cos(yaw)]
        B.add(Part(P, gcoords(u, v), SHOE, centre=cen))

    def extra(s, B, lod):
        st = s.meta['hair']; hd = s.head
        if lod == 3 and st != 'scarf': return
        C = (12, 6, 4, 3)[lod]; R = (10, 5, 3, 2)[lod]
        v = np.linspace(0, 1, R); u = np.linspace(0, 1, C + 1)
        h0 = s.hem + s.ride
        back = lambda y, o=0.0: s.bend(np.array([[0, y, -float(s.torso_dims(np.array((y - h0) / (s.neckh - h0)))[2]) - o]]))[0]
        if st == 'bun':
            c = np.array([0, -0.02, float(hd.at(hd.Zb, 0.0)) - 0.01])
            R = max(R, 3); v = np.linspace(0, 1, R)
            a = np.linspace(-1.5, 1.5, R); path = c + np.c_[0 * a, np.sin(a) * 0.038, 0 * a]
            r = 0.038 * np.cos(a) + 0.004
            P, _ = sweep(path, r, r * 0.85, C, [1, 0, 0]); Q = s.place(P)
            B.add(Part(Q, gcoords(u, v), EXTRA, centre=s.place(path), W=s.weights(Q, 1.0), mat=HAIR))
        elif st == 'pony':
            hi = s.meta.get('high', 0)
            y0 = 0.03 if hi else -0.05
            root = s.place(np.array([0, y0, float(hd.at(hd.Zb, y0)) + 0.012]))
            nape = s.place(np.array([0, hd.chin - 0.01, float(hd.at(hd.Zb, hd.chin)) - 0.025]))
            mid = root + [0, -0.03, -0.03 if hi else -0.018]
            k = np.array([root, mid, nape, back(s.sh + 0.02, 0.03), back(s.sh - 0.12, 0.022)])
            q = np.linspace(0, 4, R); path = np.stack([np.interp(q, range(5), k[:, i]) for i in range(3)], 1)
            if R > 5: path = np.r_[path[:1], sm(path, 1.2)[1:-1], path[-1:]]
            r = np.interp(v, [0, 0.08, 0.3, 0.6, 0.85, 1], [0.012, 0.015, 0.027, 0.028, 0.022, 0.006])
            P, a = sweep(path, r * 1.2, r * 0.7, C, [1, 0, 0])
            B.add(Part(P, gcoords(u, v), EXTRA, centre=path, W=s.weights(P, ss(0.6, 0.1, v)[:, None]), mat=HAIR))
        elif st == 'long':
            top = s.place(np.array([0, hd.fall + 0.06, float(hd.at(hd.Zbh, hd.fall + 0.06)) + 0.035])); k = np.array([top, back(s.sh + 0.05, 0.0), back(s.sh - 0.02, 0.012), back(s.sh - 0.1, 0.012)])
            q = np.linspace(0, 3, R); path = np.stack([np.interp(q, range(4), k[:, i]) for i in range(3)], 1)
            r = np.interp(v, [0, 0.5, 0.8, 1], [0.075, 0.088, 0.085, 0.07])
            P, a = sweep(path, r, 0.02 * (1 - 0.6 * v), C, [1, 0, 0])
            # The ends round off and part into locks.
            P[..., 1] += (0.035 * np.abs(np.cos(a)) ** 2 + (0.02 * np.sin(a * 6) if lod == 0 else 0))[None] * (v ** 2)[:, None]
            # Wrap around the back.
            P[..., 2] += 3.0 * (P[..., 0] - path[:, :1]) ** 2
            B.add(Part(P, gcoords(u, v), EXTRA, centre=path, W=s.weights(P, ss(0.7, 0.0, v)[:, None]), mat=HAIR))
        elif st == 'scarf':
            # The drape over shoulders and chest.
            C = (22, 12, 6, 5)[lod]; R = (9, 5, 3, 2)[lod]; u = np.linspace(0, 1, C + 1); v = np.linspace(0, 1, R); th = (u - 0.5) * 2 * np.pi
            c, sn = np.cos(th)[None], np.sin(th)[None]
            drop = 0.15 + 0.13 * np.abs(c) ** 1.5
            h = s.neckh + 0.02 - v[:, None] * drop
            t = np.clip((h - h0) / (s.neckh - h0), 0, 1)
            _, w, d = s.torso_dims(t)
            # Fall smoothly from the neck over the shoulders.
            g = np.sin(np.clip(v / 0.7, 0, 1) * np.pi / 2)[:, None]
            w = np.maximum(0.078 + 0.1 * g, np.minimum(w + 0.012, 0.078 + 0.14 * g)); d = np.maximum(0.078 + 0.06 * g, d + 0.016)
            ripple = 1 + 0.025 * np.sin(th[None] * 7 + 1) * v[:, None]
            f = lambda q: np.sign(q) * np.abs(q) ** 0.85
            x = w * f(sn) * ripple
            P = np.stack([x, h + 0 * c, d * f(c) * ripple + s.roll * ss(0.05, 0.18, np.abs(x))], -1)
            Q = s.bend(P)
            cen = s.bend(np.c_[np.zeros(R), h.mean(1), np.zeros(R)])
            B.add(Part(Q, gcoords(u, v), EXTRA, centre=cen, W=s.weights(Q, 0.5 * (1 - ss(0, 0.4, v))[:, None])))

    # ---------- arms and hands
    def arm_r(s, t):
        K = s.K * (0.88 if s.fem else 1.0) * (1 + (s.heavy - 1) * 0.7)
        r = np.interp(t, [0, 0.1, 0.3, 0.5, 0.62, 0.85, 1], [0.042, 0.049, 0.044, 0.04, 0.041, 0.032, 0.027]) * K
        # Short sleeves flare toward their opening.
        ease = 0.006 + 0.012 * ss(0.05, max(s.cuff, 0.2), t) if s.cuff < 0.5 else 0.008 + 0 * t
        return r + np.where(t < s.cuff, ease, 0) * ss(0.0, 0.1, t)

    def arm_t(s, t0, t1, R):
        t = np.linspace(t0, t1, R)
        if t0 + 0.05 < s.cuff < t1 - 0.05 and R > 5: t = np.unique(np.r_[t, s.cuff - 0.004, s.cuff + 0.004])
        return t

    def hand(s, B, lod, M, o, grip, g, **kw):
        """A hand with its wrist at o. M rows: across (toward the thumb), back of the hand, along the fingers."""
        k = (0.86 if s.fem else 0.95) * s.K
        put = lambda P: o + (P * k) @ M
        def seg(path, rx, ry, C, side=(1, 0, 0), v0=0.0, v1=1.0, e=2.2):
            path = np.asarray(path, float); P, _ = sweep(path, np.asarray(rx), np.asarray(ry), C, side, e)
            B.add(Part(put(P), gcoords(np.linspace(0, 1, C + 1), np.linspace(v0, v1, len(path))), HAND, centre=put(path), mat=SKIN, **kw))
        if lod >= 2:
            L = 0.11 if grip in ('grip', 'cup') else 0.16
            if lod == 2: seg([[0, 0, -0.01], [0, 0, 0.06], [0, -0.01, L]], [0.025, 0.04, 0.02], [0.018, 0.016, 0.01], 4)
            return
        curl = {'open': (0.45, 0.6), 'rest': (0.35, 0.6), 'grip': (1.0, 1.2), 'cup': (0.5, 0.9), 'hold': (0.15, 0.3)}[grip]
        if lod == 1:
            seg([[0, 0, -0.015], [0, 0, 0.05], [0, -0.002, 0.095]], [0.026, 0.042, 0.036], [0.019, 0.016, 0.01], 5, v1=0.5, e=2.6)
            F_, fr, n = [(0.0, 0.075)], 0.036, 4
        else:
            seg([[0, 0, -0.015], [0, 0, 0.03], [0, 0, 0.07], [0, -0.003, 0.098]], [0.026, 0.038, 0.042, 0.032], [0.019, 0.017, 0.014, 0.007], 7, v1=0.5, e=2.6)
            F_, fr, n = [(0.03, 0.07), (0.01, 0.078), (-0.01, 0.074), (-0.029, 0.06)], 0.0105, 4
        for i, (x, L) in enumerate(F_):
            c1, c2 = curl[0] + 0.08 * i, curl[1] + 0.1 * i
            p0 = np.array([x, -0.002, 0.088]); d1 = np.array([x * 0.3 * (grip == 'open'), -np.sin(c1), np.cos(c1)]); d2 = np.array([0, -np.sin(c1 + c2), np.cos(c1 + c2)])
            p1 = p0 + d1 * L * 0.5; p2 = p1 + d2 * L * 0.5
            seg([p0, p1, p2], [fr, fr * 0.95, fr * 0.6], [0.01, 0.009, 0.006], n, v0=0.5)
        if grip in ('grip', 'cup'): tp = [[0.025, -0.005, 0.02], [0.048, -0.02, 0.05], [0.034, -0.037, 0.095]]
        else: tp = [[0.025, -0.005, 0.02], [0.05, -0.012, 0.05], [0.064, -0.02, 0.09]]
        seg(tp, [0.016, 0.013, 0.007], [0.014, 0.012, 0.006], 4, side=(0, 1, 0), v0=0.3)

    def limb(s, B, path, t, C, side, cap0=True, cap1=True, **kw):
        r = s.arm_r(t); path = np.asarray(path, float); d = unit(path[-1] - path[0])
        if C <= 4:
            if cap0 and C == 4: path = np.r_[[path[0] - d * r[0] * 0.6], path]; r = np.r_[r[0] * 0.8, r]; t = np.r_[t[0], t]
        else:
            if cap0: path = np.r_[[path[0] - d * r[0] * 0.95, path[0] - d * r[0] * 0.6], path]; r = np.r_[r[0] * 0.25, r[0] * 0.8, r]; t = np.r_[t[0], t[0], t]
            if cap1: path = np.r_[path, [path[-1] + d * r[-1] * 0.6, path[-1] + d * r[-1] * 0.95]]; r = np.r_[r, r[-1] * 0.8, r[-1] * 0.25]; t = np.r_[t, t[-1], t[-1]]
        u = np.linspace(0, 1, C + 1)
        # The forearm flattens toward the wrist.
        P, _ = sweep(path, r, r * (1 - 0.15 * ss(0.65, 1, t)), C, side, 2.0, a0=-np.pi / 2)
        if C >= 10:
            TH, TT = np.meshgrid((u - 0.5) * 2 * np.pi, t)
            P = path[:, None] + (P - path[:, None]) * (1 + 0.05 * s.arm_fold(TH, TT) * (TT < s.cuff))[..., None]
        Gc = gcoords(u, t)
        mat = np.where(t < s.cuff, CLOTH, SKIN)[:, None] * np.ones(C + 1)
        cl = s.is_cloth(ARM, Gc)
        if np.ndim(cl): cl = cl * (t < s.cuff)[:, None]
        if callable(kw.get('W')): kw['W'] = kw['W'](P, t)
        B.add(Part(P, Gc, ARM, centre=path, mat=mat, cloth=cl, ao=np.interp(t, [0, 0.25, 1], [0.85, 0.97, 1.0])[:, None] * np.ones(C + 1), **kw))

    def frame(s, along, back, g):
        """Rows for hand(): across toward the thumb, back of hand, along."""
        a = unit(np.asarray(along, float)); b = np.asarray(back, float); b = unit(b - a * (a @ b))
        x = np.cross(b, a)
        # The right thumb lies toward +x of a hand pointing forward with its back up.
        return np.array([x * (-g), b, a])

    def ik(s, S, T, pole):
        d = T - S; L = np.linalg.norm(d); a = d / L; L1, L2 = s.L1, s.L2
        L = np.clip(L, 0.1, (L1 + L2) * 0.97); T = S + a * L
        x = (L1 * L1 - L2 * L2 + L * L) / (2 * L); y = np.sqrt(max(L1 * L1 - x * x, 0))
        p = unit(pole - a * (pole @ a))
        return S + a * x + p * y, T

    def arm(s, B, j, lod):
        g = -1 if j == 0 else 1
        C = (10, 6, 4, 3)[lod]; R = (7, 3, 2, 2)[lod]
        moving = s.act in MOVING and (j == 0 or s.act == 'bowl')
        if moving: return s.rigged(B, j, lod, C, R)
        S = s.roots[j]; table = TABLE
        r = np.random.default_rng(s.var * 3 + j)
        grip, back = 'rest', np.array([g * 0.3, 1.0, 0])
        if s.act == 'phone':
            T = np.array([g * 0.07, table + 0.04, 0.36]); grip, back = 'hold', np.array([g * 0.6, -0.8, 0.0])
        elif s.act == 'chat' and j == 0:
            T = np.array([g * 0.13, table + 0.13, 0.36]); grip, back = 'open', np.array([g * 1.0, -0.2, 0])
        elif r.random() < 0.2 and s.act != 'chat':
            T = np.array([g * 0.11, s.hipy + 0.11, 0.24]); grip = 'rest'
        elif r.random() < 0.5:
            # Forearm laid across the edge of the table.
            T = np.array([g * r.uniform(0.04, 0.1), table + 0.005, r.uniform(0.3, 0.36)])
        else:
            T = np.array([g * r.uniform(0.12, 0.2), table + 0.005, r.uniform(0.32, 0.42)])
        E, T = s.ik(S, T, np.array([g * r.uniform(0.5, 1.0), -1.0, -0.2]))
        s.el[j] = E
        t = s.arm_t(0, 1, R * 2)
        if lod >= 2: t = np.array([0, 0.5, 1.0])
        path = np.where((t < 0.5)[:, None], S + (E - S) * (t * 2)[:, None], E + (T - E) * (t * 2 - 1)[:, None])
        if lod == 0: path = np.r_[path[:1], sm(path, 0.7)[1:-1], path[-1:]]
        lead = j == 0
        def W(P, tt):
            f = ss(0.45, 0.7, tt)[:, None] * np.ones(P.shape[1])
            return s.weights(P, 0, f if lead else 0, 0 if lead else f)
        s.limb(B, path, t, C, [g, 0.2, 0], cap1=False, W=W)
        d = unit(T - E)
        if grip == 'rest': d = unit(d * [1, 0.3, 1] + [-g * 0.3, -0.1, 0])
        if grip == 'open': d = unit(d + [0, 0.4, 0])
        if grip == 'hold': d = unit(np.array([-g * 0.5, 0.25, 0.8]))
        w = np.array([0, 1.0 if lead else 0, 0 if lead else 1.0, 1.0])
        s.hand(B, lod, s.frame(d, back, g), T, grip, g, W=w)
        if s.act == 'phone' and j == 0 and lod < 3:
            c = np.array([0, table + 0.085, 0.43]); ax = unit(np.array([0, 0.5, 0.85])); nr = np.cross([1, 0, 0], ax)
            V, Tr, N = blob([0, 0, 0], [0.036, 0.072, 0.005], 8 if lod == 0 else 4, 3 if lod == 0 else 2, 0.3)
            M = np.array([[1, 0, 0], ax, nr])
            B.raw(c + V @ M, Tr, N @ M, (52, 4), SWATCH, W=np.array([0, 0.5, 0.5, 1.0]))

    def rigged(s, B, j, lod, C, R):
        g = -1 if j == 0 else 1; base = 1 + 3 * j
        what = ('spoon' if s.meta.get('spoon') else 'sticks') if s.act != 'sip' else 'cup'
        if j == 1: what = 'bowl'
        reach = REACH[what]
        for (t0, t1, L, bone) in ((0, 0.5, s.L1, base), (0.5, 1, s.L2, base + 1)):
            t = s.arm_t(t0, t1, R); z = (t - t0) * 2 * L
            if lod == 3: z = z + [-0.02, 0.02 if bone == base else 0.08]
            s.limb(B, np.c_[0 * z, 0 * z, z], t, C, [1, 0, 0], cap1=bone == base, bone=bone)
        bone = base + 2; o = np.zeros(3)
        sw = lambda i: (4 + 8 * i, 4)
        add = lambda m, i, b=bone: B.raw(m[0], m[1], m[2], sw(i), SWATCH, bone=b)
        hn = (8, 6, 4, 3)[lod]
        if what in ('sticks', 'spoon'):
            # Back of the hand up and out, fingers curled round the utensil.
            M = s.frame([0.1, -0.35, 1.0], [-0.5, 1.0, 0.2], g)
            s.hand(B, lod, M, o + [0, 0.012, -0.01], 'grip', g, bone=bone)
            if lod < 2:
                if what == 'sticks':
                    for q in (-1, 1): add(rod((q * 0.012, 0.012, -0.03), (q * 0.004, 0, reach), 0.0045 if lod == 0 else 0.007, 0.003 if lod == 0 else 0.005, 3), 2)
                else:
                    add(rod((0, 0.01, 0.0), (0, 0, reach - 0.03), 0.007, 0.006, 3), 2); add(blob((0, 0, reach - 0.015), (0.022, 0.01, 0.03), hn, 2), 2)
                add(blob((0, 0.006 if what == 'spoon' else 0, reach - 0.008), (0.016, 0.013, 0.018), 6 if lod == 0 else 4, 3 if lod == 0 else 2), 3, 7)
        elif what == 'cup':
            c = np.array([-g * 0.045, -0.04, 0.06])
            M = s.frame([0.15, 0, 1.0], [-1.0, 0.1, 0.1], g)
            s.hand(B, lod, M, o + [-0.004, 0.01, -0.01], 'cup', g, bone=bone)
            if lod == 3: return
            k = (10, 7, 4)[lod]
            add(lathe([(0.0, 0), (0.03, 0), (0.04, 0.1)] if lod < 2 else [(0.03, 0), (0.04, 0.1)], k, c), 0); add(lathe([(0.04, 0.1), (0.0, 0.092)], k, c), 1)
        else:
            c = np.array([-g * 0.06, 0.0, 0.07])
            M = s.frame([-g * 0.5, 0.15, 1.0], [g * 0.8, -0.6, 0], g)
            s.hand(B, lod, M, o + [0, 0.0, -0.01], 'rest', g, bone=bone)
            k = (10, 7, 4, 3)[lod]
            add(lathe([(0.0, 0), (0.035, 0), (0.06, 0.025), (0.072, 0.058)] if lod < 2 else [(0.035, 0), (0.072, 0.058)], k, c), 4)
            add(lathe([(0.072, 0.058), (0.04, 0.07), (0.0, 0.075)] if lod < 2 else [(0.072, 0.058), (0.0, 0.072)], k, c), 5)

    def info(s):
        r3 = lambda p: [round(float(c), 3) for c in p]
        neck = s.neckp + [0, -0.01, 0]
        el = [r3(e if e is not None else s.roots[j] + [0, -0.25, 0.1]) for j, e in enumerate(s.el)]
        o = dict(id=s.id, sex=s.meta['sex'], senior=s.meta['senior'], act=s.act, h=round(s.crown, 3), neck=r3(neck), hip=r3([0, s.hipy, 0]), el=el,
                 reach=0.5, mouth=r3(s.mouth), shirt=r3(tone(s.cloth0, s.meta.get('mute', 0.8))), near=1)
        if s.meta.get('rare'): o['rare'] = s.meta['rare']
        if s.act in MOVING:
            what = 'cup' if s.act == 'sip' else 'spoon' if s.meta.get('spoon') else 'sticks'
            o['arms'] = [r3(p) for p in s.roots]; o['len'] = [round(s.L1, 3), round(s.L2, 3), REACH[what]]
        return o


def tone(img, sat=0.85):
    """Mute the colours and keep whites below paper white and blacks off pure black."""
    l = lum(img)[..., None]; img = l + (img - l) * sat
    img = np.where(img > 0.66, 0.66 + (img - 0.66) * 0.5, img)
    return np.clip(0.05 + img * 0.95, 0, 1).astype(np.float32)


def occlude(b, levels, cell=0.02):
    """Darken each vertex of the still body by how much of the body, seat and table lies around it."""
    L = levels[0]; V, T = L['V'], L['T']
    T = T[L['bone'][T[:, 0]] == 0]
    o = np.array([-0.6, -0.1, -0.5]); n = np.array([60, 85, 70])
    vol = np.zeros(n, np.float32)
    # Fill the volume from the surface, seen along each axis.
    pts = np.concatenate([V[T].mean(1), V[np.unique(T)]])
    for ax in range(3):
        a, c = [i for i in range(3) if i != ax]
        for sg in (1, -1):
            P = np.c_[(V[:, a] - o[a]) / cell, (V[:, c] - o[c]) / cell, sg * (V[:, ax] - o[ax])]
            tid, _, zb = raster(P, T, int(n[a]), int(n[c]))
            ia, ic = np.where(tid.T >= 0)
            d = sg * zb[ic, ia]
            idx = [None] * 3; idx[a], idx[c] = ia, ic
            for k in range(4):
                idx[ax] = np.clip((d / cell).astype(int) - sg * k, 0, n[ax] - 1); vol[tuple(idx)] = 1
    idx = np.clip(((pts - o) / cell).astype(int), 0, n - 1); vol[tuple(idx.T)] = 1
    # Arms that move still shade the flanks.
    for j, g in ((0, -1), (1, 1)):
        if b.el[j] is None:
            S = b.roots[j]; E, W = b.ik(S, np.array([g * 0.1, 0.84, 0.36]), np.array([g * 0.6, -1, -0.1]))
            q = np.r_[S + (E - S) * np.linspace(0, 1, 20)[:, None], E + (W - E) * np.linspace(0, 1, 20)[:, None]]
            for off in ((0.02, 0, 0), (-0.02, 0, 0), (0, 0.02, 0), (0, -0.02, 0), (0, 0, 0)):
                vol[tuple(np.clip(((q + off - o) / cell).astype(int), 0, n - 1).T)] = 1
    X, Y, Z = np.meshgrid(*[o[i] + (np.arange(n[i]) + 0.5) * cell for i in range(3)], indexing='ij')
    vol[(np.abs(Y - SEAT + 0.03) < 0.03) & (np.hypot(X, Z) < 0.17)] = 1
    vol[Y < 0] = 1
    near, wide = ndi.gaussian_filter(vol, 2.5), ndi.gaussian_filter(vol, 6)
    at = lambda f, P: ndi.map_coordinates(f, ((P - o) / cell - 0.5).T, order=1, mode='nearest')
    for L in levels:
        m = L['bone'] == 0; V, N = L['V'][m], L['N'][m]
        a = at(near, V + N * 0.04); c = at(wide, V + N * 0.1)
        occ = 1 - 0.7 * np.clip(a - 0.12, 0, 1) - 0.7 * np.clip(c - 0.15, 0, 1)
        # Under the table.
        under = ss(0.15, 0.35, V[:, 2]) * ss(0.74, 0.62, V[:, 1])
        L['ao'][m] = np.clip(L['ao'][m] * occ * (1 - 0.15 * under), 0.55, 1)
        L['ao'][~m] *= 0.93


def one(job):
    work, marks, meta = job
    b = Tailor(work, marks, meta)
    sat = meta.get('mute', 0.8)
    ch = {k: (v if k == SWATCH else tone(v, 0.97 if k in (Hd.CHART, HAND) else sat)) for k, v in b.charts_().items()}
    levels = [b.build(l) for l in range(4)]
    occlude(b, levels)
    os.makedirs(work + '/fit', exist_ok=True)
    pickle.dump(dict(info=b.info(), levels=levels, crops=ch), open(f"{work}/fit/{meta['id']}.pkl", 'wb'))
    print(meta['id'], b.act, [len(l['T']) for l in levels], 'h', round(b.crown, 2), 'hem', round(b.hem - b.hip, 3), 'cuff', round(b.cuff, 2), flush=True)
    return meta['id']
