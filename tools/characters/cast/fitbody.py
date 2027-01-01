"""Fit body proportions to generated views and project them per garment region.
python fitbody.py <id> <dump.npz> <sources dir> <out dir>"""
import sys, os
import numpy as np, cv2
from PIL import Image
from scipy import ndimage as ndi
from lib import *
from body import *
from head import to_game
from proj import *
from fits import FITS
from fithead import FitHead

POSE = apose(0.6)
LODS = {'hero': (2048, (80, 96)), 'near': (1024, (36, 40)), 'mid': (512, (14, 18))}
S = 2048
PPM = 800.0  # pixels per metre in the working frame


def pw(v, a, b):
    o = np.argsort(a); a, b = np.asarray(a, float)[o], np.asarray(b, float)[o]
    k = (b[-1] - b[0]) / (a[-1] - a[0])
    r = np.interp(v, a, b)
    return np.where(v < a[0], b[0] + (v - a[0]) * k, np.where(v > a[-1], b[-1] + (v - a[-1]) * k, r))


def group(n):
    if n.startswith(('top', 'collar', 'neckband')): return 'top'
    if n.startswith('bottom'): return 'bottom'
    if n.startswith('belt'): return 'belt'
    if n.startswith('shoe'): return 'shoe'
    if n in ('palm', 'finger'): return 'hand'
    return 'skin'


def region(n, x):
    sd = 'L' if x < 0 else 'R'
    if 'sleeve' in n or n.startswith('arm'): return 'arm' + sd
    if 'leg' in n: return 'leg' + sd
    if n.startswith('shoe'): return 'shoe' + sd
    if n in ('palm', 'finger'): return 'hand'
    if n == 'chest': return 'chest'
    return 'torso'


def load_lod(D, lod):
    G = {k[len(lod) + 1:]: D[k].copy() for k in D.files if k.startswith(lod + '/') and not k.split('/')[1].startswith('ear')}
    names = [str(n) for n in G['names']]
    G['grp'] = np.array([group(n) for n in names])[G['part']]
    cx = np.array([G['pos'][G['part'] == i, 0].mean() for i in range(len(names))])
    G['reg'] = np.array([region(n, c) for n, c in zip(names, cx)])[G['part']]
    G['inner'] = np.array([n.endswith(('_rim', '_in')) for n in names])[G['part']]
    G['chart'] = G['charts'][G['part']]
    return G


class Photo:
    """A generated body view resampled into the working frame of an orthographic View."""

    def __init__(self, path, az, spec, rows):
        img = load(path)
        self.v = View(az, [0, 0.9, 0], 2.0, 1280, 1600)
        r = np.array(spec['rows'], float)
        k = (r[-1] - r[0]) / (rows[0] - rows[-1])
        _, wy = self.v.world(0, np.arange(self.v.H) + 0.5)
        wx, _ = self.v.world(np.arange(self.v.W) + 0.5, 0)
        my, mx = np.meshgrid(pw(wy, rows, r), spec['cx'] + wx * k, indexing='ij')
        self.img = cv2.remap(img, mx.astype(np.float32), my.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).clip(0, 1)
        self.mask = cutout(self.img, 0.07)
        self.Y = np.broadcast_to(wy[:, None], self.mask.shape); self.X = np.broadcast_to(wx[None], self.mask.shape)

    def to_px(self, x, y):
        return np.stack([x * PPM + self.v.W / 2, self.v.H / 2 - (y - 0.9) * PPM], -1)


def classes(ph, F, belt):
    im = gauss(ph.img, 1.5); r, g_, b = im[..., 0], im[..., 1], im[..., 2]; L = luma(im)
    m = ph.mask
    top = m & (b - r > 0.025) & (L > 0.4)
    skin = m & (r - b > 0.1) & (L > 0.35)
    bot = m & (L < 0.4) & (r - b < 0.035) & (ph.Y < belt) & (ph.Y > 0.08)
    shoe = m & (ph.Y < 0.13) & ~bot
    bl = m & (np.abs(ph.Y - belt) < 0.03) & ~top & (np.abs(ph.X) < 0.2) & (L < 0.6)
    return {k: ndi.binary_opening(v, iterations=2) for k, v in dict(top=top, skin=skin, bottom=bot, shoe=shoe, belt=bl).items()}


def spans(mask, ph, ys, x0, x1, seed=None):
    """Left and right edge (metres) of the run in each row nearest `seed`."""
    out = np.full((len(ys), 2), np.nan)
    for i, y in enumerate(ys):
        row = int(ph.v.H / 2 - (y - 0.9) * PPM)
        c = np.nonzero(mask[row])[0]
        if len(c) < 3: continue
        xs = (c + 0.5 - ph.v.W / 2) / PPM
        xs = xs[(xs > x0) & (xs < x1)]
        if len(xs) < 3: continue
        runs = np.split(xs, np.nonzero(np.diff(xs) > 0.012)[0] + 1)
        s = seed[i] if seed is not None else 0
        run = min(runs, key=lambda q: 0 if q[0] <= s <= q[-1] else min(abs(q[0] - s), abs(q[-1] - s)))
        out[i] = run[0], run[-1]
    return out


def clean(a, sig=3):
    a = a.copy(); i = np.arange(len(a))
    for j in range(a.shape[1]):
        ok = ~np.isnan(a[:, j])
        a[:, j] = np.interp(i, i[ok], a[ok, j]) if ok.any() else 0
        a[:, j] = ndi.gaussian_filter1d(ndi.median_filter(a[:, j], 7, mode='nearest'), sig, mode='nearest')
    return a


class Strip:
    """Maps a mesh cross-section onto the matching cross-section in a photo, row by row."""

    def __init__(self, ys, src, dst, sig=3, centre=False):
        self.ys, self.src, self.dst = ys, clean(src), clean(dst)
        # only a smooth correction, so straight seams stay straight
        d = ndi.gaussian_filter1d(self.dst - self.src, sig, axis=0, mode='nearest')
        self.src = clean(src, 1); self.dst = self.src + d
        if centre:
            c = np.median(self.dst.mean(1)); hw = (self.dst[:, 1] - self.dst[:, 0]) / 2
            self.dst = np.c_[c - hw, c + hw]

    def __call__(self, x, y):
        f = lambda a, j: np.interp(y, self.ys, a[:, j])
        a, b, c, d = f(self.src, 0), f(self.src, 1), f(self.dst, 0), f(self.dst, 1)
        t = np.clip((x - a) / np.maximum(b - a, 1e-3), 0, 1)
        return c + (0.03 + 0.94 * t) * (d - c)


def mesh_mask(ph, P, T, sel):
    i, _, z = ph.v.render(P, T[sel[T[:, 0]]])
    return ndi.binary_closing(i >= 0, iterations=2)


def arm_frame(side):
    """Origin, axis and outward perpendicular of the posed arm in world XY."""
    o = skin(np.array([[side * SH[0], SH[1], SH[2]], [side * SH[0], SH[1] - 0.5, SH[2]]]), rigid(np.zeros((2, 3)), 5 if side < 0 else 8), POSE)[:, :2]
    a = norm(o[1] - o[0]); n = np.array([-a[1], a[0]])
    if n[0] * side < 0: n = -n
    return o[0], a, n


class ArmStrip:
    def __init__(self, ph, side, mmask, pmask, ts):
        self.sg = ph.v.r[0]
        o, a, n = arm_frame(side)
        self.o, self.a, self.n = o * [self.sg, 1], a * [self.sg, 1], n * [self.sg, 1]
        off = np.arange(-0.12, 0.12, 0.002)

        def meas(M):
            out = np.full((len(ts), 2), np.nan); c0 = 0.0
            for i, t in enumerate(ts):
                q = self.o + self.a * t + self.n * off[:, None]
                px = ph.to_px(q[:, 0], q[:, 1]).astype(int)
                hit = np.nonzero(M[px[:, 1], px[:, 0]])[0]
                if len(hit) < 3: continue
                runs = np.split(hit, np.nonzero(np.diff(hit) > 4)[0] + 1)
                run = min(runs, key=lambda r: abs(off[r].mean() - c0))
                out[i] = off[run[0]], off[run[-1]]; c0 = off[run].mean()
            return out
        self.ts = ts
        self.raw_s, self.raw_d = meas(mmask), meas(pmask)
        self.st = Strip(ts, self.raw_s, self.raw_d, 5)

    def __call__(self, x, y):
        q = np.stack([x, y], -1) - self.o
        t, s = q @ self.a, q @ self.n
        return self.o + self.a * t[:, None] + self.n * self.st(s, t)[:, None]


def flatten(img, m, ref, s=40, amt=0.7):
    """Remove broad shading inside one garment and bring its mean to `ref`."""
    L = luma(img) + 0.02
    low, _ = mblur(L, m, s)
    mean = np.median(L[m])
    k = np.clip((mean / np.maximum(low, 0.02)) ** amt, 0.75, 1.4)
    out = img * k[..., None]
    cur = np.median(out[m], 0)
    return np.clip(out * np.clip(ref / np.maximum(cur, 0.02), 0.7, 1.4), 0, 1)


def pack(charts, A, pad=8):
    area = sum(w * h for w, h in charts.values()); sc = np.sqrt(A * A * 0.85 / area)
    for _ in range(60):
        items = sorted(((max(16, int(w * sc) // 8 * 8), max(16, int(h * sc) // 8 * 8), n) for n, (w, h) in charts.items()), key=lambda t: -t[1])
        x = y = rh = 0; out = {}; ok = True
        for w, h, n in items:
            if x + w + 2 * pad > A: x = 0; y += rh; rh = 0
            if y + h + 2 * pad > A: ok = False; break
            out[n] = (x + pad, y + pad, w, h); x += w + 2 * pad; rh = max(rh, h + 2 * pad)
        if ok: return out
        sc *= 0.97
    raise RuntimeError('pack')


def normal_map(h, k):
    gy, gx = np.gradient(h)
    return norm(np.stack([-gx * k, gy * k, np.ones_like(h)], -1)) * 0.5 + 0.5


def main(cid, dump, src, out):
    F = FITS[cid]; D = np.load(dump)
    os.makedirs(out, exist_ok=True)
    H = FitHead(D['lut'], F, src)
    G = load_lod(D, 'hero')
    pos = G['pos']
    belt = pos[G['grp'] == 'belt'][:, 1].mean()
    hem = pos[G['reg'] == 'legL'][:, 1].min()
    rows = [1.588, belt, F['crotch'], hem, 0.0]
    ph = {k: Photo(f"{src}/{F['src']}_{n}.jpg", az, F['b' + k], rows) for k, n, az in (('f', 'front', 0), ('b', 'back', 180), ('s', 'side', 90))}
    cl = {k: classes(p, F, belt) for k, p in ph.items()}

    # ---------- fit proportions
    ys = np.arange(0.1, 1.45, 0.01)
    P0 = skin(pos, G['W'], POSE)
    core = np.isin(G['reg'], ['torso', 'legL', 'legR'])
    f = ph['f']; s_ = ph['s']
    fm = mesh_mask(f, P0, G['tris'], core)
    fpm = ndi.binary_closing(cl['f']['top'] | cl['f']['bottom'] | cl['f']['belt'], iterations=4)
    # torso and legs, front: per side half-width scale and centre shift
    fit = {}
    for sd in (-1, 1):  # world side
        sg = f.v.r[0] * sd  # image side
        sel = (G['reg'] == ('legL' if sd < 0 else 'legR'))
        lm = mesh_mask(f, P0, G['tris'], sel)
        yl = np.arange(0.14, 0.74, 0.01); seed = np.full(len(yl), sg * 0.09)
        lo, hi = (0.0, 0.25) if sg > 0 else (-0.25, 0.0)
        a = clean(spans(lm, f, yl, -0.3, 0.3, seed)); b = clean(spans(fpm, f, yl, lo, hi, seed), 5)
        k = np.clip((b[:, 1] - b[:, 0]) / (a[:, 1] - a[:, 0]), 0.85, 1.2)
        sh = np.clip((b.mean(1) - a.mean(1)) * f.v.r[0], -0.02, 0.02)
        fit[sd] = (yl, a.mean(1) * f.v.r[0], k, sh)
    yt = np.arange(0.86, 1.24, 0.01)
    a = clean(spans(fm, f, yt, -0.25, 0.25)); b = clean(spans(fpm, f, yt, -0.2, 0.2), 5)
    kt = np.clip((b[:, 1] - b[:, 0]) / (a[:, 1] - a[:, 0]), 0.92, 1.12)
    # depth from the side view (bind pose)
    yd = np.arange(0.14, 1.40, 0.01)
    sm_ = mesh_mask(s_, pos, G['tris'], core)
    spm = ndi.binary_fill_holes(ndi.binary_closing(s_.mask, iterations=3))
    a = clean(spans(sm_, s_, yd, -0.3, 0.3)); b = clean(spans(spm, s_, yd, -0.3, 0.3), 5)
    # remove the overall offset between the two
    off = np.median((b.mean(1) - a.mean(1))[yd > 0.9]); b = b - off
    kd = np.clip((b[:, 1] - b[:, 0]) / (a[:, 1] - a[:, 0]), 0.88, 1.15)
    cd = a.mean(1); shd = np.clip(b.mean(1) - cd, -0.025, 0.025)
    # arms
    ts = np.arange(0.12, 0.52, 0.01)
    afit = {}
    for sd, n in ((-1, 'armL'), (1, 'armR')):
        A = ArmStrip(f, sd, mesh_mask(f, P0, G['tris'], G['reg'] == n), cl['f']['top'], ts)
        w0 = A.st.src[:, 1] - A.st.src[:, 0]; w1 = A.st.dst[:, 1] - A.st.dst[:, 0]
        afit[sd] = ndi.gaussian_filter1d(np.clip(w1 / w0, 0.9, 1.2), 6)

    def deform(p, W):
        q = p.copy(); x, y, z = p.T
        arm = W[:, 5:11].sum(1); hand = W[:, [7, 10]].sum(1)
        # depth (image x = -z)
        w = sm(0.1, 0.18, y) * sm(1.46, 1.38, y) * (1 - arm)
        c = -np.interp(y, yd, cd)
        q[:, 2] = z + w * ((z - c) * (np.interp(y, yd, kd) - 1) - np.interp(y, yd, shd))
        # torso width
        wt = sm(0.74, 0.88, y) * sm(1.34, 1.22, y) * (1 - arm)
        q[:, 0] = x * (1 + wt * (np.interp(y, yt, kt) - 1))
        for sd in (-1, 1):
            yl, c0, k, sh = fit[sd]
            m = (x * sd > 0)
            wl = sm(0.86, 0.72, y) * sm(0.04, 0.14, y) * (1 - arm) * m
            c0_, k_, sh_ = (np.interp(y, yl, v) for v in (c0, k, sh))
            q[:, 0] += wl * ((x - c0_) * (k_ - 1) + sh_)
            t = SH[1] - y
            ka = 1 + (np.interp(t, ts, afit[sd]) - 1) * arm * (1 - hand) * sm(0.05, 0.2, t) * m
            q[:, 0] += (x - sd * SH[0]) * (ka - 1); q[:, 2] += (z - SH[2]) * (ka - 1)
        return q

    def prep(G):
        G['pos'] = deform(G['pos'], G['W'])
        # overlap the legs at the crotch so no gap opens
        for sd, n in ((-1, 'legL'), (1, 'legR')):
            m = G['reg'] == n; q = G['pos'][m]
            k = sm(0.06, 0.0, q[:, 0] * sd) * sm(0.70, 0.82, q[:, 1])
            G['pos'][m, 0] -= sd * 0.012 * k
        G['P'], G['N'] = skin(G['pos'], G['W'], POSE, G['nrm'])
        return G
    G = prep(G)

    # ---------- registration strips
    strips = {}
    ytop = np.arange(belt + 0.02, 1.44, 0.01); yhip = np.arange(0.80, belt, 0.01); yleg = np.arange(hem + 0.01, 0.80, 0.01)
    yshoe = np.arange(0.01, 0.09, 0.005)
    for k in 'fb':
        p = ph[k]; c = cl[k]
        tm = mesh_mask(p, G['P'], G['tris'], G['reg'] == 'torso')
        a = spans(tm, p, ytop, -0.3, 0.3)
        b = spans(c['top'], p, ytop, -0.3, 0.3)
        # above the armpit the photo's torso merges with the sleeves
        hi = ytop > 1.24
        b[hi] = a[hi] * np.nanmedian(((b[:, 1] - b[:, 0]) / (a[:, 1] - a[:, 0]))[~hi])
        strips[k, 'torso', 'top'] = Strip(ytop, a, b, 8, True)
        strips[k, 'torso', 'bottom'] = Strip(yhip, spans(tm, p, yhip, -0.3, 0.3), spans(c['bottom'], p, yhip, -0.25, 0.25), 5, True)
        for sd, n in ((-1, 'L'), (1, 'R')):
            sg = p.v.r[0] * sd; lo, hi_ = (-0.02, 0.3) if sg > 0 else (-0.3, 0.02)
            lm = mesh_mask(p, G['P'], G['tris'], G['reg'] == 'leg' + n)
            seed = np.full(len(yleg), sg * 0.09)
            a = spans(lm, p, yleg, -0.3, 0.3, seed)
            b = spans(c['bottom'], p, yleg, max(lo, 0) if sg > 0 else lo, hi_ if sg > 0 else 0, seed)
            strips[k, 'leg' + n, 'bottom'] = Strip(yleg, a, b, 6)
            strips[k, 'arm' + n, 'top'] = ArmStrip(p, sd, mesh_mask(p, G['P'], G['tris'], (G['reg'] == 'arm' + n) & (G['grp'] == 'top')), c['top'], np.arange(0.04, 0.50, 0.01))
            shm = mesh_mask(p, G['P'], G['tris'], G['reg'] == 'shoe' + n)
            seed = np.full(len(yshoe), sg * 0.1)
            strips[k, 'shoe' + n, 'shoe'] = Strip(yshoe, spans(shm, p, yshoe, -0.3, 0.3, seed), spans(c['shoe'], p, yshoe, lo, hi_, seed))
    # side: blend the measured offset back in
    c = cl['s']; p = s_
    sm_ = mesh_mask(p, G['pos'], G['tris'], core)
    for grp, yy, M in (('top', ytop, c['top']), ('bottom', np.r_[yleg, yhip], c['bottom'])):
        b = spans(M, p, yy, -0.3, 0.3)
        if grp == 'bottom':
            b[yy > 0.68] = spans(spm, p, yy[yy > 0.68], -0.3, 0.3)
        strips['s', grp] = Strip(yy, spans(sm_, p, yy, -0.3, 0.3), b, 8)
    shm = mesh_mask(p, G['pos'], G['tris'], G['grp'] == 'shoe')
    strips['s', 'shoe'] = Strip(yshoe, spans(shm, p, yshoe, -0.4, 0.4), spans(c['shoe'], p, yshoe, -0.4, 0.4))

    # ---------- de-lit, per-garment layers
    ref = {g_: np.median(f.img[cl['f'][g_]], 0) for g_ in ('top', 'bottom', 'shoe', 'belt', 'skin')}
    ref['shoe'] = np.median(s_.img[cl['s']['shoe']], 0)
    ref['top'] = ref['top'] * 0.9
    lay = {}
    for k, p in ph.items():
        for g_ in ('top', 'bottom', 'shoe'):
            m = ndi.binary_erosion(cl[k][g_], iterations=3)
            if g_ == 'top' and k == 'f':
                # the modelled collar replaces the photographed one
                m &= ~((np.abs(p.X) < 0.1) & (p.Y > 1.40))
            img = flatten(p.img, m, ref[g_], 30, 0.6) if g_ != 'shoe' else flatten(p.img, m, ref[g_], 30, 0.3)
            img = fill(img, m) if g_ == 'shoe' else pushpull(img, m)
            if g_ != 'shoe':
                low = gauss(img, 14)
                img = np.clip(low + (img - low) * (1.9 if g_ == 'top' else 1.4), 0, 1)
            lay[k, g_] = img
    sk = H.skin * np.array([0.97, 1.0, 1.03])  # ease the orange cast
    sk = mix(sk, luma(sk[None])[0], 0.08)

    # ---------- atlas
    charts = {str(n): (w, h) for n, (w, h) in zip(D['snames'], D['sizes'])}
    charts['chest'] = (0.1, 0.05); charts['collar'] = (0.3, 0.06)
    for n in list(charts):
        if n.startswith('arm'): charts[n] = (0.05, 0.05)
    charts.update(head=(1.25, 1.15), ear=(0.1, 0.15), hand=(0.2, 0.2))
    rects = pack(charts, S)
    col = np.zeros((S, S, 3), np.float32); nrm = np.zeros((S, S, 3), np.float32); nrm[:] = (0.5, 0.5, 1)
    orm = np.zeros((S, S, 4), np.float32); orm[:] = (1, 0.8, 0, 1)

    def put(n, c, nm=None, ao=1.0, ro=0.8, mk=1.0):
        x, y, w, h = rects[n]
        o = np.stack([np.broadcast_to(v, (h, w)) for v in (ao, ro, 0.0, mk)], -1)
        for dst, a in ((col, c), (nrm, nm), (orm, o)):
            if a is None: continue
            dst[y - 8:y + h + 8, x - 8:x + w + 8] = np.pad(np.asarray(a, np.float32), ((8, 8), (8, 8), (0, 0)), mode='edge')

    # head
    _, _, w, h = rects['head']
    hc, hair = H.texture(w, h)
    L = luma(hc)
    hairm = np.maximum(sm(0.36, 0.22, gauss(L, 2)) * sm(0.1, 0.5, hair), sm(0.6, 0.9, hair))
    hc = hc * mix(np.array([0.97, 1.0, 1.03]), 1.0, hairm[..., None])
    hc = mix(hc, luma(hc)[..., None], 0.08 * (1 - hairm[..., None]))
    tP = H.tP
    eyed = np.hypot((np.abs(tP[..., 0]) - F['ipd'] / 2) / 13, (tP[..., 1] - 113) / 4.5)
    eyem = sm(1.0, 0.7, eyed) * (tP[..., 2] > 50)
    lipm = sm(1.0, 0.7, np.hypot(tP[..., 0] / H.mw, (tP[..., 1] - H.mouth) / 9)) * (tP[..., 2] > 50)
    det = L - gauss(L, 6)
    put('head', hc, normal_map(gauss(det, 1.0) * (0.4 + 0.6 * hairm), 6.0), mix(1.0, 0.9, hairm), mix(mix(0.6, 0.5, lipm), 0.75, hairm),
        (1 - np.maximum(eyem, 0.5 * lipm)) * (1 - hairm))
    x0, y0, x1, y1 = H.ear_box(); _, _, w, h = rects['ear']
    put('ear', cv2.resize(H.ear_tex[y0:y1, x0:x1], (w, h)) * [0.97, 1.0, 1.03], ro=0.58)

    # hands: plain skin with detail borrowed from the cheek
    _, _, w, h = rects['hand']
    vv, uu = np.meshgrid(np.linspace(0, 1, h), np.linspace(0, 1, w), indexing='ij')
    cx, cy = H.pf(np.array([42.0, 80, 0]))
    patch = H.tex['f'][int(cy) - 40:int(cy) + 40, int(cx) - 40:int(cx) + 40]
    pd = cv2.resize(np.pad(patch, ((0, 80), (0, 80), (0, 0)), mode="symmetric"), (w, h))
    pd = pd / pd.mean((0, 1))
    fu = (uu * 5) % 1; fv = (vv - 0.5) * 2
    fing = vv > 0.5
    knuck = g(fv, 0.45, 0.06) * fing
    nail = sm(0.16, 0.12, np.abs(fu - 0.5)) * sm(0.72, 0.76, fv) * sm(0.95, 0.92, fv)
    hcol = sk * pd * (1 - 0.06 * knuck)[..., None] * np.array([0.98, 0.95, 0.95])
    put('hand', mix(hcol, sk * [1.08, 1.05, 1.08], nail[..., None] * 0.7), ro=0.58)

    # garments
    outer = ~G['inner']
    for n in charts:
        if n in ('head', 'ear', 'hand'): continue
        _, _, w, h = rects[n]
        sel = (G['chart'] == n) & outer
        vi = np.nonzero(sel)[0][0]; grp, reg = str(G['grp'][vi]), str(G['reg'][vi])
        if grp == 'skin':
            put(n, np.ones((h, w, 3)) * sk * cv2.resize(pd, (w, h)), ao=0.9, ro=0.6); continue
        T = G['tris'][sel[G['tris'][:, 0]]]
        i, bc, _ = rast(np.c_[G['uv'] * [w, h], np.zeros(len(G['uv']))], T, w, h, 0.05)
        m = i >= 0
        A = interp(np.c_[G['P'], G['N'], G['pos'], G['nrm']], T, i[m], bc[m])
        Pp, Np, Pb, Nb = A[:, :3], norm(A[:, 3:6]), A[:, 6:9], norm(A[:, 9:])
        if grp == 'belt':
            vv, uu = np.meshgrid(np.linspace(0, 1, h), np.linspace(0, 1, w), indexing='ij')
            Q = np.zeros((h, w, 3)); Q[m] = Pb; Q = fill(Q, m)
            bc_ = np.array([0.27, 0.17, 0.12]) * (0.9 + 0.2 * fbm(Q * 80, 2))[..., None]
            d = np.maximum(np.abs(Q[..., 0]) / 0.024, np.abs(Q[..., 1] - belt) / 0.019)
            fr = (Q[..., 2] < 0)
            ring = sm(1.05, 0.95, d) * sm(0.72, 0.8, d) * fr
            put(n, mix(bc_, [0.5, 0.5, 0.5], ring[..., None]), normal_map(ring, 1.0), ro=mix(0.5, 0.35, ring), mk=0.0); continue
        if n == 'collar':
            vv, uu = np.meshgrid(np.linspace(0, 1, h), np.linspace(0, 1, w), indexing='ij')
            nz = fbm(np.stack([uu * 40, vv * 8, uu * 0], -1), 3)
            c = ref['top'] * (0.98 + 0.06 * nz - 0.1 * g(vv, 0.9, 0.03) - 0.2 * sm(0.45, 0.1, vv))[..., None]
            put(n, c, ro=0.85); continue
        acc = np.zeros((len(A), 3)); tot = np.zeros(len(A))
        isarm = reg.startswith('arm')
        for k in 'fb':
            p = ph[k]; st = strips[k, reg, grp]
            x, _ = p.v.world(p.v.px(Pp)[:, 0], 0)
            if isarm:
                q = st(x, Pp[:, 1]); q = p.to_px(q[:, 0], q[:, 1])
            else:
                q = p.to_px(st(x, Pp[:, 1]), np.clip(Pp[:, 1], st.ys[0], st.ys[-1]))
            wgt = np.clip(Np @ p.v.d + (0.35 if isarm else 0.15), 0.01, 2) ** 4
            acc += lookup(lay[k, grp], q) * wgt[:, None]; tot += wgt
        if not isarm and grp != 'top':
            st = strips['s', grp]
            x, _ = s_.v.world(s_.v.px(Pb)[:, 0], 0)
            yy = np.clip(Pb[:, 1], st.ys[0], st.ys[-1])
            if grp == 'bottom':
                # above the hand, sample mirrored cloth from the thigh
                yy = np.where(yy > 0.66, 0.66 - (yy - 0.66), yy)
            wgt = np.clip(np.abs(Nb[:, 0]) - 0.3, 0, 1) ** 3 * (3 if grp == 'shoe' else 1.5)
            acc += lookup(lay['s', grp], s_.to_px(st(x, yy), yy)) * wgt[:, None]; tot += wgt
        c = np.zeros((h, w, 3), np.float32); c[m] = acc / tot[:, None]; c = fill(c, m)
        Q = np.zeros((h, w, 3), np.float32); Q[m] = Pb; Q = fill(Q, m)
        L = luma(c); rel = L / max(np.median(L), 0.05)
        det = rel - gauss(rel, 12)
        fine = fbm(Q * 300, 2) - 0.5
        if grp == 'shoe':
            put(n, c, normal_map(gauss(det, 1.5), 1.5), ro=0.5, mk=1.0)
        else:
            c = c * (1 + 0.04 * fine)[..., None]
            ao = 1 - 0.25 * g(np.abs(Q[..., 0]), 0.17, 0.04) * g(Q[..., 1], 1.25, 0.06) - 0.2 * g(Q[..., 0], 0, 0.04) * g(Q[..., 1], 0.78, 0.08)
            put(n, c, normal_map(gauss(det, 1.2) + 0.03 * fine, 5.0 if grp == 'top' else 3.0), ao, np.clip(0.85 + 0.2 * det + 0.1 * fine, 0.7, 0.95))

    res = export(cid, D, H, G, prep, rects, col, nrm, orm, out)
    hcol = np.median(hc[hairm > 0.8], 0)
    colors = dict(skin=tohex(sk), hair=tohex(hcol), top=tohex(ref['top']), bottom=tohex(ref['bottom']), shoe=tohex(ref['shoe']))
    return res, colors


def make_collar(G, n):
    """A clean shirt collar standing on the neckline: stand, fold and a leaf ending in points."""
    T = G['pos'][G['chart'] == 'top_torso']; Tw = G['W'][G['chart'] == 'top_torso']
    near = (np.hypot(T[:, 0], T[:, 2] - 0.015) < 0.11) & (T[:, 1] > 1.36)
    ang = np.arctan2(T[:, 0], -(T[:, 2] - 0.015)); rad = np.hypot(T[:, 0], T[:, 2] - 0.015)
    A = np.linspace(0, np.pi, 13); rr, yy = [], []
    for a in A:
        m = near & (np.abs(np.abs(ang) - a) < 0.2)
        i = np.nonzero(m)[0]; i = i[np.argsort(rad[i])[:6]]
        rr.append(rad[i].mean()); yy.append(T[i, 1].max())
    rr = ndi.gaussian_filter1d(np.array(rr), 1.5, mode='nearest'); yy = ndi.gaussian_filter1d(np.array(yy), 2.0, mode='nearest')
    s = np.linspace(-1, 1, n); e = np.abs(s)
    sg = np.where(s < 0, -1.0, 1.0); th = sg * (np.pi - e * (np.pi - 0.2))
    r0 = np.interp(np.abs(th), A, rr) + 0.002; y0 = np.interp(np.abs(th), A, yy)
    sec = np.array([(-0.014, -0.002), (0.008, -0.004), (0.022, -0.004), (0.025, 0.0), (0.018, 0.006), (0.004, 0.014), (-0.012, 0.024)])
    k = np.linspace(0, 1, len(sec))[:, None]
    leaf = sm(0.45, 1.0, k); tip = sm(0.72, 1.0, e)[None]
    hs = 1 - 0.5 * tip
    dy = sec[:, :1] * np.where(sec[:, :1] > 0, hs, 1) - leaf * tip ** 1.5 * 0.022
    dr = sec[:, 1:] + leaf * tip * 0.012
    th2 = th[None] + sg[None] * leaf * tip * 0.3
    R_ = r0 + dr
    P = np.stack([R_ * np.sin(th2), y0 + dy, 0.015 - R_ * np.cos(th2)], -1)
    # keep the leaf outside the shirt
    front = P.reshape(-1, 3)
    for i in np.nonzero(np.repeat(leaf[:, 0] > 0, n))[0]:
        d = np.linalg.norm(T - front[i], axis=1); j = np.argsort(d)[:4]
        q = T[j].mean(0); o = norm((front[i] - [0, front[i, 1], 0.015]))
        gap = (front[i] - q) @ o + 0.5 * (front[i, 1] - q[1])
        if d[j[0]] < 0.03 and gap < 0.008: front[i] += o * (0.008 - gap) * 0.7 + [0, (0.008 - gap) * 0.6, 0]
    P = smooth_grid(front.reshape(P.shape), 3, keep_ends=False)
    m = grid_mesh(P, None, 1, 'collar', 'collar', center=[0, 1.40, 0.015])
    m.normals()
    # the stand's inner face and the leaf face opposite ways; draw both sides
    m.tris = np.concatenate([m.tris, m.tris[:, ::-1]])
    idx = [np.argmin(np.linalg.norm(T - q, axis=1)) for q in m.pos]
    return m, Tw[idx]


def export(cid, D, H, G0, prep, rects, col, nrm, orm, out):
    res = {}
    auv = lambda n, uv: (np.array(rects[n][:2]) + np.clip(uv, 0.002, 0.998) * rects[n][2:]) / S
    for lod, (sz, (R, C)) in LODS.items():
        G = G0 if lod == 'hero' else prep(load_lod(D, lod))
        uv = np.zeros_like(G['uv'])
        for n in np.unique(G['chart']):
            m = G['chart'] == n; uv[m] = auv(str(n), G['uv'][m])
        cm, cw = make_collar(G0, {'hero': 41, 'near': 21, 'mid': 11}[lod])
        G['tris'] = G['tris'][G['chart'][G['tris'][:, 0]] != 'collar']
        parts = [dict(pos=G['pos'], nrm=G['nrm'], uv=uv, tris=G['tris'], J=G['J'], W=G['Wt'], mat=G['mat'], tint=G['tint'], sway=G['sway'], aux=G['aux'])]

        def add(m, chart, W, mat, tint, aux):
            J, Wt = top4(W); k = len(m.pos); b = lambda a: np.broadcast_to(a, (k,))
            parts.append(dict(pos=m.pos, nrm=m.nrm, uv=auv(chart, m.uv), tris=m.tris, J=J, W=Wt, mat=b(mat), tint=b(tint), sway=b(0.0), aux=b(aux)))
        add(cm, 'collar', cw, 1, 3, 0)
        hm = H.mesh(R, C)
        ish = hm.hair > 0.6
        add(hm, 'head', w_head(hm.pos), np.where(ish, 2, 0), np.where(ish, 0, 1), np.where(ish, 0, 50))
        for sd, k in ((-1, 'earL'), (1, 'earR')):
            Q, euv = H.ear_mesh(D[f'{lod}/{k}'], D[f'{lod}/{k}t'], sd)
            e = Mesh(to_game(Q), euv, D[f'{lod}/{k}t']); e.normals()
            add(e, 'ear', rigid(e.pos, 4), 0, 1, 200)
        off = np.cumsum([0] + [len(p['pos']) for p in parts])
        cat = lambda k: np.concatenate([p[k] for p in parts])
        tris = np.concatenate([p['tris'] + o for p, o in zip(parts, off)])
        stem = f'{out}/{cid}_{lod}'
        res[lod] = chm.write_mesh(stem + '.bin', cat('pos'), cat('nrm'), cat('uv'), tris, cat('J'), cat('W'), cat('mat'), cat('tint'), cat('sway'), cat('aux'))
        im = lambda a: Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8))
        im(col).resize((sz, sz), Image.LANCZOS).save(stem + '_a.webp', quality=90)
        im(nrm).resize((sz, sz), Image.LANCZOS).save(stem + '_n.webp', quality=85)
        im(orm).resize((sz // 2, sz // 2), Image.BILINEAR).save(stem + '_o.webp', quality=85, exact=True)
        print(lod, res[lod])
    return res


if __name__ == '__main__':
    cid, dump, src, out = sys.argv[1:5]
    res, colors = main(cid, dump, src, out)
    meta = FITS[cid]['meta']
    tex = {f'{cid}_{l}': dict(albedo=f'{cid}_{l}_a.webp', normal=f'{cid}_{l}_n.webp', orm=f'{cid}_{l}_o.webp') for l in res}
    part = dict(id=cid, slot='full', lods={l: dict(mesh=f'{cid}_{l}.bin', tex=f'{cid}_{l}', tris=n) for l, n in res.items()},
                tintBase={k: v for k, v in colors.items() if k != 'hair'})
    chm.write_set(out, 'cast', tex, [part], [dict(id=cid, parts=[cid], colors=colors, recolor=True, **meta)])
