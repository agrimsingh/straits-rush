"""Heads fitted to landmarks and silhouettes of AI-generated front and profile views, with the
de-lit views projected back onto the mesh."""
import numpy as np
from scipy.spatial import cKDTree
from core import *
import head as HD
from head import EX, to_game, to_loc
import photo as PH

# Landmarks in source pixels. Front: centre column, eye row, pupil distance, nose half width and base row,
# mouth half width and line row, chin row, half width of the temples. Side: eye row, chin row, ear box.
FACES = {
    'f1': dict(cx=513, ey=398, ipd=216, nose=(62, 538), mouth=(88, 610), chin=758, temple=230, side=(376, 686, (515, 350, 625, 515)),
               back=[(370, 805), (460, 775), (540, 735), (590, 712)]),
    'f5': dict(cx=514, ey=413, ipd=206, nose=(58, 562), mouth=(82, 635), chin=770, temple=224, side=(396, 719, (540, 355, 645, 525))),
    'f6': dict(cx=521, ey=400, ipd=190, nose=(56, 538), mouth=(80, 605), chin=738, temple=212, side=(400, 726, (565, 362, 672, 535))),
    'f4': dict(cx=516, ey=410, ipd=196, nose=(64, 551), mouth=(86, 628), chin=770, temple=222, side=(401, 727, (555, 365, 660, 555)), grey=True),
    'f3': dict(cx=515, ey=405, ipd=196, nose=(58, 548), mouth=(80, 619), chin=752, temple=216, side=(385, 694, (540, 352, 640, 512))),
    'f2': dict(cx=514, ey=394, ipd=214, nose=(66, 534), mouth=(90, 604), chin=766, temple=232, side=(375, 710, (555, 345, 665, 528))),
}


def profile(ys, vals, grid):
    """Largest value per height bin."""
    b = np.clip(np.round((ys - grid[0]) / (grid[1] - grid[0])).astype(int), 0, len(grid) - 1)
    out = np.full(len(grid), -1e9)
    np.maximum.at(out, b, vals)
    ok = out > -1e8
    return ndi.gaussian_filter1d(np.interp(grid, grid[ok], out[ok]), 1.5)


class Fit:
    def __init__(self, key, base, gain=1.0):
        self.key, k = key, FACES[key]
        self.k = k
        # scale between pupil spacing and face length, so all heads stay near one size
        s = self.s = 0.5 * 2 * EX / k['ipd'] + 0.5 * 106 / (k['chin'] - k['ey'])
        Y = self.Y = lambda py: (k['ey'] - py) * s
        self.ex = k['ipd'] / 2 * s
        self.chin, self.my, self.nb = Y(k['chin']), Y(k['mouth'][1]), Y(k['nose'][1])
        self.mw, self.nw = k['mouth'][0] * s, k['nose'][0] * s
        self.f = dict(base, length=1.0, asym=0.0, nosew=self.nw / 17.5, noselen=1.0 - 1.5 * base['age'], mouthw=self.mw / 24.2)
        self.sey, self.sch, self.ebox = k['side']
        self.ss = -self.chin / (self.sch - self.sey)
        self.z0 = 86.0
        self.textures(gain)

    def fpx(self, x, y):
        return self.k['cx'] - x / self.s, self.k['ey'] - y / self.s

    def spx(self, z, y):
        return self.brow + (self.z0 - z) / self.ss, self.sey - y / self.ss

    def textures(self, gain):
        k, s = self.k, self.s
        F = PH.load(self.key + '_front'); S = PH.load(self.key + '_side')
        yy, xx = np.mgrid[:F.shape[0], :F.shape[1]].astype(float)
        X, Y = (k['cx'] - xx) * s, (k['ey'] - yy) * s
        ax = np.abs(X)
        self.fm = PH.matte(self.key + '_front')
        m = ndi.binary_erosion(self.fm, iterations=6)
        ref = np.median(F[np.hypot(ax - 38, Y + 30) < 8], 0)
        rl = float(PH.lum(ref))
        grey = k.get('grey')
        R = PH.raw(self.key + '_front')
        warm = (R[..., 0] - R[..., 2]) / np.maximum(R[..., 0], 0.05)
        wref = np.median(warm[np.hypot(ax - 38, Y + 30) < 8])
        hair = ((PH.lum(F) < 0.35 * rl) | (warm < 0.6 * wref)) & ((Y > 32) | (ax > 50))
        hair = ndi.binary_dilation(hair, iterations=10)
        eyes = np.hypot((ax - self.ex) / 24, (Y - 6) / 20) < 1
        lips = np.hypot(X / (self.mw + 4), (Y - self.my + 1) / 15) < 1
        nos = np.hypot(X / 22, (Y - self.nb - 2) / 7) < 1
        skin = m & ~hair & ~eyes & ~lips & ~nos
        # broad shading first, then the deeper shadows under the jaw and nose
        D = PH.delight(F, skin, rl, 55, 0.35, (0.75, 1.6))
        D2 = PH.delight(D, skin, rl, 16, 0.4 if grey else 0.3, (0.75, 1.9))
        jaw = ss(self.chin + 22, self.chin + 5, Y) + 0.6 * g2(X, Y, 0, self.nb - 4, 22, 8) + 0.9 * ss(36, 55, ax) * ss(0, -20, Y)
        D = mix(D, D2, np.clip(jaw, 0, 1)[..., None])
        L = PH.lum(D)
        hi = np.maximum(L / rl - 1.12, 0) * (skin | nos)
        D = D * ((1.12 + 0.35 * hi) / (1.12 + hi))[..., None]
        rch = ref / rl
        D = mix(D, PH.lum(D)[..., None] * rch, (0.6 * ss(self.chin + 10, self.chin - 10, Y))[..., None])
        self.F = PH.fill(D, m) * gain
        self.ref = ref * gain
        self.rl = rl * gain
        self.hairc = np.median(F[m & (Y > 88) & (ax < 20)], 0)

        sm = self.sm = PH.matte(self.key + '_side')
        self.brow = float(sm[self.sey - 60].argmax())
        e0, e1, e2, e3 = self.ebox
        S = S * (ref / np.median(S[e1 + 90:e1 + 150, e0 - 130:e0 - 80].reshape(-1, 3), 0))
        inner = ndi.binary_erosion(sm, iterations=6)
        RS = PH.raw(self.key + '_side')
        sw = (RS[..., 0] - RS[..., 2]) / np.maximum(RS[..., 0], 0.05)
        swr = np.median(sw[e1 + 90:e1 + 150, e0 - 130:e0 - 80])
        shair = ndi.binary_dilation(((PH.lum(S) < 0.35 * rl) | (sw < 0.6 * swr)) & (xx > self.brow + 110), iterations=8)
        seye = np.hypot((xx - self.brow - 50) / 70, (yy - self.sey + 20) / 65) < 1
        sear = (xx > e0 - 8) & (xx < e2 + 8) & (yy > e1 - 8) & (yy < e3 + 8)
        sskin = inner & ~shair & ~seye & ~sear
        Ds = PH.delight(S, sskin, rl, 40, 0.2)
        Ds = PH.delight(Ds, sskin, rl, 16, 0.4, (0.75, 1.9))
        Ds = mix(Ds, PH.lum(Ds)[..., None] * rch, (0.6 * ss(self.sch - 60, self.sch, yy))[..., None]) * gain
        self.Sfull = PH.fill(Ds, inner)
        # the ear is its own mesh and the front view owns eyes and mouth: paint skin over them here
        sear = ((xx - (e0 + e2) / 2) / ((e2 - e0) / 2 + 10)) ** 2 + ((yy - (e1 + e3) / 2) / ((e3 - e1) / 2 + 10)) ** 2 < 1
        smy = self.sey - self.my / self.ss
        feat = (np.hypot((xx - self.brow - 45) / 75, (yy - self.sey + 20) / 60) < 1) | (np.hypot((xx - self.brow - 10) / 60, (yy - smy) / 35) < 1)
        hole = sear | feat
        soft = ndi.gaussian_filter(PH.fill(Ds, sskin & ~hole), (25, 25, 0))
        grain = np.roll(Ds, -120, 1); grain = np.clip(grain - ndi.gaussian_filter(grain, (6, 6, 0)), -0.1 * rl, 0.1 * rl)
        self.S = PH.fill(mix(Ds, soft + grain, ndi.gaussian_filter(hole * 1.0, 10)[..., None]), inner)

    def shape(self, L):
        k, f = self.k, self.f
        grid = np.arange(-160, 110, 2.0)
        L = L.copy()
        # move the underside of the jaw to the measured chin
        cur = -111.0
        src = [-150, cur, -85, -30, 120.0]; dst = [-150, self.chin - 1, -85 + (self.chin - cur) * 0.5, -30, 120.0]
        L[..., 1] = mix(L[..., 1], np.interp(L[..., 1], src, dst), ss(-10, 40, L[..., 2]))
        # facial relief, stretched so nose and mouth fall on their landmarks
        x, y, z = L[..., 0], L[..., 1], L[..., 2]
        yc = np.interp(y, [-200, self.chin, self.my, self.nb, 0, 200], [-200, -110, -65, -44, 0, 200])
        fr = ss(20, 50, z) * ss(-122, -100, yc) * ss(80, 50, yc)
        d = (0.6 * HD.relief(f, x, yc) + HD.nose_relief(f, x, yc)) * fr
        # eyes: a shallow globe under the lids
        u = np.abs(x) - self.ex
        d += fr * (1.6 * g2(u, y, 0, -0.5, 8, 5) - 0.8 * g2(u, y, -13, -1, 4, 4) + 0.6 * g2(u, y, 0, 7, 12, 3))
        L[..., 2] = z + blur(d, 2.5, True)
        # soften small dents; the texture carries them
        keep = (g(x, 0, 20) * g(y, self.nb + 15, 25))[..., None]
        L = mix(blur(L, 10, True), L, 0.35 + 0.65 * keep)
        L0 = L.copy()

        # width from the front silhouette
        P = L.reshape(-1, 3)
        cw = profile(P[:, 1], np.abs(P[:, 0]), grid)
        ml, ch, t = k['mouth'][1], k['chin'], k['temple']
        wid = lambda r: (np.where(self.fm[int(r)])[0].max() - np.where(self.fm[int(r)])[0].min()) / 2
        w0 = wid(ml - 20)
        tab = [(k['ey'] - 100, t), (k['ey'], t), (k['nose'][1], (t + w0) / 2 + 6), (ml - 20, w0), (ml + 15, wid(ml + 15)), (ml + 50, wid(ml + 50))]
        tab.append((ch - 25, wid(ml + 50) * 0.62))
        wy = np.array([self.Y(r) for r, _ in tab[::-1]]); wv = np.array([w for _, w in tab[::-1]]) * self.s
        neck = min(wid(ch + 15), 175) * self.s
        tw = np.where(grid < wy[0], neck, np.interp(grid, wy, wv))
        kx = np.clip(tw / cw, 0.93, 1.08)
        kx = ndi.gaussian_filter1d(mix(1.0, kx, ss(60, 35, grid) * ss(self.chin, self.chin + 15, grid)), 6)
        x, y, z = L[..., 0], L[..., 1], L[..., 2]
        hold = np.maximum(ss(32, 52, np.abs(x)), np.maximum(ss(-100, -125, y), ss(20, -10, z)))
        L[..., 0] = x * mix(1.0, np.interp(y, grid, kx), hold)

        # depth from the side silhouette
        P = L.reshape(-1, 3)
        rows = np.arange(1024)
        front = self.sm.argmax(1).astype(float)
        back = (1023 - self.sm[:, ::-1].argmax(1)).astype(float)
        if 'back' in k:
            br, bx = np.array(k['back']).T
            sel = (rows > br[0]) & (rows < br[-1]); back[sel] = np.interp(rows[sel], br, bx)
        pr = self.sey - grid / self.ss
        mid = np.abs(P[:, 0]) < 4
        cz = profile(P[mid, 1], P[mid, 2], grid)
        cb = -profile(P[:, 1], -P[:, 2], grid)
        tz = self.z0 + (self.brow - np.interp(pr, rows, front)) * self.ss
        sel = (grid > self.chin + 12) & (grid < 40)
        self.z0 -= 0.7 * float(np.median((tz - cz)[sel]))
        tz = self.z0 + (self.brow - np.interp(pr, rows, front)) * self.ss
        tb = self.z0 + (self.brow - np.interp(pr, rows, back)) * self.ss
        dz = np.clip(tz - cz, -8, 8) * ss(self.chin + 6, self.chin + 18, grid) * ss(70, 50, grid)
        dz = mix(ndi.gaussian_filter1d(dz, 4), ndi.gaussian_filter1d(dz, 1.8), g(grid, self.nb + 12, 20))
        broad = ndi.gaussian_filter1d(dz, 10) * 0.7
        fine = dz - broad
        w = np.interp(grid, [self.chin, self.my - 18, self.my, self.nb - 6, self.nb + 2, self.nb + 14, -5, 15], [28, 28, 28, 24, 19, 14, 12, 30])
        x, y, z = L[..., 0], L[..., 1], L[..., 2]
        d = np.interp(y, grid, broad) * ss(10, 60, z) + np.interp(y, grid, fine) * np.exp(-(x / np.interp(y, grid, w)) ** 2) * ss(40, 65, z)
        db = np.clip(tb + 8 - cb, -8, 8) * ss(-70, -40, grid) * ss(90, 70, grid)
        d = d + np.interp(y, grid, ndi.gaussian_filter1d(db, 5)) * ss(-20, -80, z)
        L[..., 2] = z + d
        D_ = L - L0
        L = L0 + mix(blur(D_, 10, True), blur(D_, 3, True), keep)
        # round off the underside of the chin
        sm = blur(L, (22, 14), True)
        return mix(L, sm, (ss(self.chin + 30, self.chin + 5, y) * ss(self.chin - 40, self.chin - 15, y))[..., None])

    def colour(self, L, N):
        x, y, z = L[..., 0], L[..., 1], L[..., 2]
        cf = PH.sample(self.F, *self.fpx(x, y))
        cs = PH.sample(self.S, *self.spx(z, y))
        # the front view owns the face; temples and crown go to the side view
        wf = ss(0.3, 0.65, N[..., 2]) * ss(0, 25, z)
        wf = wf * mix(1.0, ss(0.6, 0.85, N[..., 2]), ss(15, 30, y) * ss(30, 45, np.abs(x)))
        wf = np.maximum(wf, ss(52, 44, np.abs(x)) * ss(30, 45, z) * ss(60, 45, y))
        wf = wf * ss(self.chin - 6, self.chin + 4, y)
        c = mix(cs, cf, wf[..., None])
        low = ss(-118, -150, y)
        n = noise(L, 25, 3, 5)
        # carry the neck's own fine detail down onto the chest
        det = PH.lum(cs) / np.maximum(ndi.gaussian_filter(PH.lum(cs), 12), 1e-3)
        return mix(c, self.ref * ((1 + 0.05 * n) * np.clip(det, 0.85, 1.15))[..., None], low[..., None])


def neck_ext(L, torso):
    Pg = to_game(L)
    n = 60
    last = Pg[-1]
    C0 = np.array([0, 1.40, 0.01])
    d0 = norm(last - C0)
    d1 = norm(d0 * [1, 0, 1] + [0, -0.7, 0])
    ext = []
    for k in np.linspace(0, 1, n + 1)[1:]:
        d = norm(mix(d0, d1, k))
        r = torso.cast(C0 + 0 * d, d, 0.3)
        r = r + 0.003 - 0.012 * ss(0.7, 0.95, np.abs(d[:, 0])) * ss(0.45, 0.9, k) - 0.015 * ss(0.0, 0.6, d[:, 2]) * ss(0.45, 0.8, k)
        ext.append(mix(last, C0 + d * r[:, None], ss(0, 0.4, k)))
    L = np.concatenate([L, to_loc(np.array(ext))])
    q = n + 70
    L[-q:] = mix(L[-q:], blur(L[-q:], (18, 6), True), ss(0, 40, np.arange(q))[:, None, None])
    return L


def grow_hair(fit, L, vol):
    """Lift the scalp where the views show hair, so tied hair needs no separate cap."""
    N = norm(L - [0, 10, -12])
    c = fit.colour(L, N)
    h = ss(0.6, 0.35, PH.lum(c) / fit.rl) * ss(-70, -50, L[..., 1])
    h = np.maximum(h, ss(75, 90, L[..., 1])) * (1 - ss(50, 40, L[..., 1]) * ss(40, 55, L[..., 2]))
    h = blur(h, 14, True)
    return L + N * (vol * ss(0.3, 0.95, h))[..., None]


def build(key, base, torso=None, ears=True, res=(720, 880), gain=1.0, vol=0.0):
    fit = Fit(key, base, gain)
    sc, L, th = HD.head_grid(fit.f, *res)
    L = fit.shape(L)
    skull = L
    if vol:
        L = grow_hair(fit, L, vol)
    fit.L = L
    if torso is not None:
        L = neck_ext(L, torso)
    x, y, z = L[..., 0], L[..., 1], L[..., 2]
    ax = np.abs(x)
    p = Patch(to_game(L), closed=True, inside=(0, 1.58, 0), mat='skin', tint='skin', w=head_w, res=(68, 84) if res[0] > 650 else (60, 76))
    p.N = norm(blur(p.N, (9, 7), True))
    col = fit.colour(L, norm(blur(p.N, 8, True)) * [1, 1, -1])
    W = col.shape[1]
    j = np.minimum(np.arange(W), W - 1 - np.arange(W))[None]
    col = mix(blur(col, (4, 16), True), col, ss(0, 40, j)[..., None])
    # even out tone where the views meet on the cheeks
    skm = (PH.lum(col) > 0.6 * fit.rl) * 1.0
    lo_, wd_ = PH.mblur(col, skm, 20), PH.mblur(col, skm, 90)
    zone = ss(25, 45, ax) * ss(fit.chin, fit.chin + 20, y) * ss(30, 10, y) * blur(skm, 3)
    col = col * mix(1.0, np.clip(wd_ / np.maximum(lo_, 1e-3), 0.8, 1.3), (0.8 * zone)[..., None])
    front = ss(40, 55, z)
    eye = ss(1.1, 0.8, np.hypot((ax - fit.ex) / 13, (y + 0.5) / 4.5)) * front
    lip = ss(1.1, 0.8, np.hypot(x / fit.mw, (y - fit.my + 1.5) / 9)) * front
    Lm = PH.lum(col) / float(PH.lum(fit.ref))
    dark = ss(0.6, 0.3, Lm) * (1 - eye)
    det = Lm - blur(Lm, 4, True)
    p.col = col
    p.rough = 0.62 + 0.25 * np.clip(det, -0.2, 0.2) - 0.08 * g2(ax, y, 0, -25, 12, 22) * front - 0.05 * g(y, 40, 15) * front
    p.rough = mix(mix(mix(p.rough, 0.46, lip), 0.75, dark), 0.2, eye)
    p.bump = 0.00025 * np.clip(det, -0.3, 0.3) * (1 - dark) * (1 - eye)
    vol = sc.volume((-0.14, 1.38, -0.16), (0.14, 1.75, 0.16), 0.004)
    ao = ao_from(to_game(L), p.N, vol, 0.08, 8, 16)
    p.ao = (0.7 + 0.3 * ao) * (1 - 0.15 * ss(-170, -220, y))
    p.lod = (1, 0.45, 0.19)
    parts = [p]
    if ears:
        parts += both(ear(fit, skull))
    return parts, fit


def ear(fit, Lh):
    e0, e1, e2, e3 = fit.ebox
    ez = fit.z0 + (fit.brow - (e0 + e2) / 2) * fit.ss; ey = (fit.sey - (e1 + e3) / 2) * fit.ss
    hh, hd = (e3 - e1) / 2 * fit.ss, (e2 - e0) / 2 * fit.ss
    m = (np.abs(Lh[..., 1] - ey) < 6) & (np.abs(Lh[..., 2] - ez) < 8)
    hx = float(np.abs(Lh[..., 0][m]).max())
    e = HD.make_ear(fit.f, 1, hx)
    L = to_loc(e.P)
    lo, hi = L.reshape(-1, 3).min(0), L.reshape(-1, 3).max(0)
    L[..., 1] = ey + (L[..., 1] - (lo[1] + hi[1]) / 2) / ((hi[1] - lo[1]) / 2) * hh
    L[..., 2] = ez + (L[..., 2] - (lo[2] + hi[2]) / 2) / ((hi[2] - lo[2]) / 2) * hd
    # stand the ear off the skull toward its back edge
    s_ = np.linspace(0, 1, len(L))[:, None]
    L[..., 0] = hx - 13 + (L[..., 0] - lo[0]) * 0.85 + 5 * ss(ez + hd, ez - hd, L[..., 2]) * ss(0, 0.2, s_) - 5 * ss(ey - 0.3 * hh, ey - hh, L[..., 1])
    p = Patch(to_game(L), closed=True, flip=e.flip, mat='skin', tint='skin', w=rigid('head'), res=(12, 18), rough=0.6)
    c = PH.sample(fit.Sfull, *fit.spx(ez + (L[..., 2] - ez) * 0.92, ey + (L[..., 1] - ey) * 0.94))
    bad = ss(0.5, 0.3, PH.lum(c) / float(PH.lum(fit.ref)))
    p.col = mix(c, fit.ref * [1, 0.9, 0.88], bad[..., None])
    p.ao = 0.4 + 0.6 * e.ao
    p.lod = e.lod
    return p


class MeshScalp:
    """Scalp lookup on a fitted head, with the interface hair.py expects."""
    def __init__(self, L, C):
        self.C = C
        d = L[::3, ::3].reshape(-1, 3) - C
        self.r = np.linalg.norm(d, axis=1)
        self.t = cKDTree(d / self.r[:, None])

    def surf(self, D, off=0.0):
        D = norm(D)
        dist, i = self.t.query(D.reshape(-1, 3), 8)
        w = 1 / (dist + 0.01)
        r = ((self.r[i] * w).sum(1) / w.sum(1)).reshape(D.shape[:-1])
        return self.C + D * (r + off)[..., None]
