"""Project de-lit generated photographs onto the sculpt and pack the result.

    python build.py        (in the creature virtualenv, after model.py and bake.py)
"""
import os, pickle, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shape import *
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree
import pipeline as pl
from photo import LUM, Tile, View, blend, blur, delight, fill, look, read

BROWN, CREAM = pl.hexc('#5a4231'), pl.hexc('#c2b096')
TEAL, SAND, DEEP = pl.hexc('#176b69'), pl.hexc('#ab9d82'), pl.hexc('#0f4a4a')
HEAD = ['front', 'q34', 'side', 'back', 'top']
BODY = ['rear', 'flank', 'chest']
MIRRORED = {'q34', 'side', 'flank', 'chest'}
LM = {}


def flip(a):
    return a * [-1, 1, 1]


def dist(tree, p, far=0.06):
    return np.minimum(tree.query(p, distance_upper_bound=far, workers=-1)[0], far)


def tree(asset, mats):
    return cKDTree(np.concatenate([p.mesh.v for p in asset.parts if p.mat in mats]))


def base_col(pale):
    return mix(BROWN[None] * np.ones(3), CREAM[None] * np.ones(3), (pale * 0.92)[:, None])


def on_image(v, fn, fillv=0.0):
    o = np.full(v.cov.shape, float(fillv)); o[v.cov] = fn(v.P[v.cov].astype(float)); return o


def prep_head(v):
    pale = on_image(v, pale_at)
    de = on_image(v, lambda P: np.linalg.norm(sym(P) - LM['eye'], axis=1), 1)
    dn = on_image(v, lambda P: np.linalg.norm((P - LM['shot_nose']) / [1.3, 1, 1], axis=1), 1)
    feat = (de < 0.019) | (dn < 0.024)
    brown = v.fg & (pale < 0.05) & ~feat
    c = delight(v.c, v.N, brown)
    # One gain per view, so brown agrees between views without stretching contrast.
    c = c * (BROWN / c[brown].mean(0))
    light = v.fg & (pale > 0.8) & ~feat
    if light.sum() > 2000:
        # Lift the pale fur to a shared level with a curve that leaves the brown alone.
        lb, ll = BROWN @ LUM, (c[light] @ LUM).mean()
        gain = np.clip((base_col(pale[light]) @ LUM).mean() / ll, 0.8, 1.8)
        l0 = blur(c @ LUM, v.fg, 10)
        c = c * (1 + (gain - 1) * smooth(lb, ll, l0))[..., None]
    l = c @ LUM
    c = c * np.where(l > 0.5, (0.5 + (l - 0.5) * 0.3) / np.maximum(l, 1e-4), 1)[..., None]
    fur = v.fg & ~ndimage.binary_dilation(feat, iterations=6)
    img = fill(c, fur)
    lo = np.stack([ndimage.gaussian_filter(img[..., i], 40) for i in range(3)], -1)
    near = ndimage.gaussian_filter(img @ LUM, 8)
    v.img = np.dstack([img, lo, np.clip((img @ LUM) / (near + 1e-3), 0.4, 2.0)])
    v.valid = ndimage.gaussian_filter(v.fg.astype(np.float32), 8)
    v.img = np.dstack([v.img, ndimage.gaussian_filter(fur.astype(np.float32), 6)])


def prep_body(v):
    suit = on_image(v, suit_mask)
    s = pl.srgb(v.c); r, g, b = s[..., 0], s[..., 1], s[..., 2]
    rel = np.ones(suit.shape); known = np.zeros(suit.shape, bool)
    for k in ((g - r > 0.07) & (b - r > 0.05), (r > b + 0.03) & (s.mean(-1) > 0.5) & (r - b < 0.25)):
        k = ndimage.binary_erosion(k & v.fg & (suit > 0.5), iterations=5)
        if k.sum() < 500:
            continue
        d = delight(v.c, v.N, k, 0.9) @ LUM
        # Keep creases and grain; drop broad shading.
        rel[k] = (d / (blur(d, k, 40) + 1e-3))[k]
        known |= k
    rel = np.clip(fill(rel, known), 0.45, 1.8)
    v.img = np.dstack([rel, ndimage.gaussian_filter(rel, 4)])
    v.valid = ndimage.gaussian_filter((ndimage.binary_closing(known, iterations=8) & v.fg).astype(np.float32), 6)


def prep_tail(v):
    s = pl.srgb(v.c)
    fur = ndimage.binary_erosion(ndimage.binary_opening((s[..., 0] - s[..., 2] > 0.04) & (s.mean(-1) < 0.6), iterations=2), iterations=10)
    l = delight(v.c, v.N, fur) @ LUM
    l = fill(l, fur)
    r = np.clip(l / (ndimage.gaussian_filter(l, 30) + 1e-3), 0.3, 2.5)
    # A second, coarser photograph of the same tail gives clumps that survive at chase distance.
    c = fill(read('tail-clumps') @ LUM, fur)
    c = ndimage.gaussian_filter(c, (5, 2))
    v.img = np.dstack([r, np.clip(c / (ndimage.gaussian_filter(c, 30) + 1e-3), 0.4, 2.0)])
    v.valid = ndimage.gaussian_filter(fur.astype(np.float32), 6)


def gather(views, P, N, tol=0.006, bias=None):
    out = []
    for v in views:
        g = (bias or {}).get(v.name, 1.0)
        img = v.img
        for f in ((False, True) if v.name in MIRRORED else (False,)):
            q, n = (flip(P), flip(N)) if f else (P, N)
            xy, w = v.weight(q, n, tol)
            val = np.zeros((len(P), img.shape[2]))
            i = w > 0
            if i.any():
                val[i] = look(img, xy[i])
            out.append((val, w * g * (0.93 if f else 1)))
    return blend(out)


def onto_shot(P, N):
    """Carry points of the reshaped body onto the body the photographs show."""
    sh = J['upperArmR']
    w = np.exp(-(np.linalg.norm(sym(P) - sh, axis=1) / 0.1) ** 2)[:, None]
    q = P + w * (J0['upperArmR'] - sh) * np.c_[np.sign(P[:, 0]), np.ones((len(P), 2))]
    m, T = LM['shot'][0], LM['shot_tree']
    d, i = T.query(q, k=6, workers=-1)
    wt = 1 / (d + 0.002) ** 2; wt /= wt.sum(1, keepdims=True)
    n = norm((m.n[i] * wt[..., None]).sum(1))
    c = (m.v[i] * wt[..., None]).sum(1)
    return q - n * ((q - c) * n).sum(1)[:, None], norm(n + 0.2 * N)


def pebbles(p, size=0.0018):
    """Domed cells of pebbled leather in 0..1."""
    lo = p.min(0) - size
    g = np.stack(np.meshgrid(*[np.arange(a, b + size, size) for a, b in zip(lo, p.max(0))], indexing='ij'), -1).reshape(-1, 3)
    g += np.random.default_rng(2).uniform(-0.4, 0.4, g.shape) * size
    d = cKDTree(g).query(p, k=2)[0]
    return np.sqrt(smooth(0.0, 0.7 * size, d[:, 1] - d[:, 0]))


def main():
    asset, rig = pickle.load(open(os.path.join(WORK, 'model.pkl'), 'rb'))
    Ng, _, AOi = pickle.load(open(os.path.join(WORK, 'bake.pkl'), 'rb'))
    LM.update(asset.meta)
    res = asset.res
    G, cov, names = pl.gbuffer(asset)
    g = G[cov].astype(float); del G
    P, N, aux, tg, bt = g[:, 0:3], norm(g[:, 3:6]), g[:, 9:12], norm(g[:, 12:15]), norm(g[:, 15:18])
    mid, part = np.round(g[:, 18]).astype(int), np.round(g[:, 19]).astype(int)
    nb = Ng[cov].astype(float)
    nb = np.where(((nb * N).sum(1) > 0.35)[:, None], norm(nb), N)
    AO = ndimage.uniform_filter(AOi, 3)[cov].astype(float)
    n_ = len(P)
    col, rough, fuzz = np.zeros((n_, 3)), np.zeros(n_), np.zeros(n_)
    h, ao = np.zeros(n_), AO.copy()
    is_ = lambda m: np.flatnonzero(mid == names.index(m))
    for i, name in enumerate(names):
        mt = asset.mats[name]; k = mid == i
        col[k], rough[k], fuzz[k] = pl.hexc(mt.color), mt.rough, mt.fuzz
    gear = tree(asset, ('cloth', 'strap', 'goggle', 'cuff'))
    cloth = cKDTree(LM['cloth'])

    meshes = [m.smooth_normals() for m in LM['shot']]
    LM['shot_tree'] = cKDTree(meshes[0].v)
    views = {}
    for name, _, _ in VIEWS:
        v = views[name] = View(name, meshes)
        (prep_head if name in HEAD else prep_tail if name == 'tail' else prep_body)(v)
    pl.log('views ready')
    body = [views[k] for k in BODY]

    # Swatches cut from the same photographs, so unseen fur matches.
    fur = Tile('head-top', 0.13, (340, 330, 690, 680), 40)
    neo = Tile('neoprene-tile', 0.3, flat=80)
    cot = Tile('cotton-tile', 0.16, flat=80)

    # ------------------------------------------------------------ fur
    suit = np.zeros(n_); sk = is_('skin'); suit[sk] = suit_mask(P[sk])
    i = sk[suit[sk] < 0.999]
    p, n = P[i], N[i]
    hd, tl = is_head(p), is_tail(p); paw = ~hd & ~tl
    r = np.ones(len(p))
    ang, along = tail_frame(p[tl])
    r[tl] = 1 + (fur.at(ang * 0.11, along, 1.8) - 1) * 0.8
    r[hd] = 1 + (fur.tri(p[hd], n[hd], 0.7) - 1) * 0.8
    t = sym(p[paw])
    r[paw] = 1 + (fur.at(t[:, 0] + t[:, 1], -t[:, 2], 0.6) - 1) * 0.6   # along the wrist
    pale = pale_at(p, (r - 1) * 1.5)
    fc = base_col(pale) * r[:, None]
    # Paws darken toward the tips.
    reach = np.where(t[:, 1] > 0.5, outfit.cuff_d(t), (t - J['footR']) @ norm((0, 0.2, -1)))
    fc[paw] *= (0.8 - 0.4 * smooth(0.0, 0.12, reach))[:, None]

    val, cv = gather([views[k] for k in HEAD], p[hd], n[hd], tol=0.012, bias={'q34': 1.1, 'top': 0.95})
    k = smooth(0.2, 0.45, cv) * smooth(0.3, 0.9, val[:, 7])
    # The smaller ears take the surrounding tone only.
    k *= smooth(0.02, 0.035, np.linalg.norm(sym(p[hd]) - LM['ear'], axis=1))
    # Hold the broad colour near the intended mask; the photograph supplies the rest.
    det = np.clip((val[:, :3] @ LUM) / np.maximum(val[:, 3:6] @ LUM, 0.01), 0.55, 1.7)
    pw = pale_at(p[hd], (det - 1) * 2.0)
    low = mix(val[:, 3:6], base_col(pw), (0.35 + 0.25 * pw)[:, None])
    # Beside the eyes and nose keep the surrounding tone with quieter detail.
    seen = smooth(0.2, 0.45, cv)
    fc[hd] = mix(fc[hd], low * r[hd][:, None], seen[:, None])
    fc[hd] = mix(fc[hd], low * det[:, None], k[:, None]); r[hd] = mix(r[hd], val[:, 6], k)
    val, cv = gather([views['tail']], to_shot(p[tl]), n[tl], tol=0.2)
    k = smooth(0.25, 0.5, cv)
    r[tl] = mix(r[tl], 1 + (val[:, 0] - 1) * 0.6 + (val[:, 1] - 1) * 0.15, k)
    under = smooth(-0.2, -0.8, n[tl][:, 1])
    fc[tl] = mix(BROWN[None] * np.ones(3), pl.hexc('#7a624d')[None] * np.ones(3), (0.6 * under)[:, None]) * r[tl][:, None]

    q, L3 = sym(p), local(p)
    de = np.linalg.norm(q - LM['eye'], axis=1)
    rim = smooth(0.0165, 0.014, de)
    fc *= (0.85 + 0.15 * smooth(0.015, 0.024, de))[:, None]
    fc = mix(fc, pl.hexc('#1c1410')[None], rim[:, None])
    lip = smooth(0.35, 0.1, line_dist(L3, LM['mouth'])) * hd
    fc = mix(fc, pl.hexc('#3e2c25')[None], (lip * 0.6)[:, None])
    fc *= (1 - 0.3 * smooth(0.018, 0.009, np.linalg.norm(q - LM['earin'], axis=1)))[:, None]
    # Lengthwise clumps of damp fur, large enough to read from the chase camera.
    (ch, ct, cg), cw = clumps(p)
    cw = cw * smooth(0.02, 0.04, np.linalg.norm(q - LM['ear'], axis=1))
    ch, ct, cg = ch * cw, ct * cw, cg * cw
    d = np.clip(r - 1, -0.6, 0.8)
    calm = smooth(0.016, 0.03, de)
    d = d * (0.3 + 0.7 * calm)
    short = np.where(hd, 1 - 0.5 * smooth(5, 9, L3[:, 2]), 1.0)
    # Damp patches break up the sheen.
    damp = smooth(-0.2, 0.5, pl.noise(p, 14, 2))
    crown = hd * (1 - pale) * smooth(-1.0, 2.5, L3[:, 1]) * smooth(8, 4, L3[:, 2])
    g = np.where(tl, 0.8, 0.65)
    fc = fc * np.clip(1 + g * (0.3 * ch + 0.22 * ct), 0.55, 1.6)[:, None]
    # Wet tips catch a little neutral light.
    glint = smooth(0.1, 0.9, cg) * (0.4 + 0.6 * damp)
    fc = fc * (1 - 0.1 * damp)[:, None] + (glint * g * 0.03)[:, None] * [1, 0.96, 0.92]
    col[i] = fc
    rough[i] = np.clip(0.62 - 0.12 * d - 0.1 * damp - 0.1 * g * ch - 0.14 * glint - 0.08 * crown, 0.4, 0.85)
    h[i] = np.where(tl, 0.0016, np.where(hd, 0.0009, 0.0005)) * d * short + np.where(tl, 0.004, 0.001) * ch
    fuzz[i] = (0.75 - 0.3 * glint - 0.15 * crown) * (1 - rim)
    ao[i] = np.where(hd, 0.35 + 0.65 * AO[i], AO[i]) * np.clip(0.97 + 0.2 * d + 0.25 * g * ch, 0.75, 1)
    pl.log('fur')

    # ------------------------------------------------------------ suit
    i = sk[suit[sk] > 0.001]
    p, n, m = P[i], N[i], suit[i]
    q = sym(p)
    val, cv = gather(body, *onto_shot(p, n), tol=0.015, bias={'rear': 1.1})
    k = smooth(0.2, 0.45, cv)
    sw = neo.tri(p, n)
    fold = mix(np.ones(len(p)), val[:, 1], k)
    r = mix(sw, val[:, 0], k)
    pm = panel_d(p)
    pk = smooth(-0.001, 0.001, pm)
    # Darker forearm panels, as on a wetsuit.
    el, wr = J['foreArmR'], J['handR']
    fa = (q - mix(el, wr, 0.45)) @ norm(wr - el)
    fa = np.where((q[:, 0] > 0.12) & (q[:, 1] > 0.5) & (q[:, 2] < 0.05), fa, -1)
    c = mix(TEAL[None] * np.ones(3), DEEP[None] * np.ones(3), smooth(-0.001, 0.001, fa)[:, None])
    c = mix(c, SAND[None] * np.ones(3), pk[:, None])
    fade = smooth(0.2, 1.0, n[:, 1]) * (0.5 + 0.5 * pl.noise(p, 8, 2)) * (1 - pk)
    c = mix(c, (c @ LUM)[:, None] * 1.25 * np.ones(3), (0.2 * fade)[:, None])
    c = c * np.clip(1 + (r - 1) * 0.9, 0.5, 1.6)[:, None]
    sd = np.minimum(np.abs(pm), np.where(pk < 0.5, np.abs(fa), 1))
    groove = 1 - smooth(0.0008, 0.0025, sd)
    tape = (1 - smooth(0.005, 0.008, sd)) * (1 - groove)
    c *= (1 - 0.5 * groove - 0.15 * tape)[:, None]
    zd = np.where((q[:, 2] > 0.2) & (q[:, 1] > 0.66), q[:, 0], 1.0)
    zp = 1 - smooth(0.004, 0.0055, zd)
    teeth = (1 - smooth(0.0012, 0.002, zd)) * ((p[:, 1] * 250) % 1 < 0.55)
    c = mix(c, pl.hexc('#1d2224')[None] * (1 + 1.5 * teeth)[:, None], zp[:, None])
    band = (1 - smooth(0.012, 0.016, np.abs(COLLAR(p)))) * (q[:, 1] > 0.8)
    c *= (1 - 0.45 * band)[:, None]
    fd = np.clip(fold - 1, -0.4, 0.4) * (1 - 0.5 * smooth(0.22, 0.28, q[:, 2]))
    rel = relief(p)
    c = c * (1 + 0.2 * rel)[:, None]
    a2 = AO[i] * np.clip(1 + fd * 0.9 - 0.25 * np.clip(-rel, 0, 1), 0.65, 1)
    near = (q[:, 1] > 0.65) & (q[:, 2] < 0.4)
    sh = 0.5 * (1 - smooth(0.006, 0.035, dist(cloth, p[near] - [0, -0.004, 0])))
    a2[near] *= 1 - sh; c[near] *= (1 - 0.5 * sh)[:, None]
    col[i] = mix(col[i], c, m[:, None])
    rough[i] = mix(rough[i], np.clip(0.97 - 0.06 * (r - 1), 0.9, 1.0) * (1 - zp) + 0.7 * zp, m)
    h[i] = mix(h[i], 0.01 * fd + 0.0015 * (r - fold) * k + 0.001 * (sw - 1) * (1 - k) - 0.0012 * groove + 0.001 * tape + 0.001 * zp + 0.0005 * teeth, m)
    fuzz[i] = mix(fuzz[i], 0.04, m)
    ao[i] = mix(ao[i], a2, m)
    pl.log('suit')

    # ------------------------------------------------------------ face and gear
    i = is_('eye')
    dd = norm(sym(P[i]) - LM['eye']) @ LM['eyeM']
    a_ = np.arccos(np.clip(dd[:, 2], -1, 1))
    iris = mix(pl.hexc('#4a2b18')[None] * np.ones(3), pl.hexc('#1a0e08')[None] * np.ones(3), smooth(0.45, 0.85, a_)[:, None])
    iris *= (1 + 0.6 * smooth(0.2, -0.6, dd[:, 1]))[:, None]
    c = mix(pl.hexc('#030202')[None] * np.ones(3), iris, smooth(0.42, 0.5, a_)[:, None])
    shade = 1 - 0.8 * smooth(0.0, 0.5, dd[:, 1])
    col[i] = c * shade[:, None]; ao[i] = 0.35 + 0.55 * shade

    i = is_('nose')
    # Pebbled wet leather and deep nostrils.
    peb = pebbles(P[i])
    dn = np.linalg.norm((sym(P[i]) - LM['nostril']) / [1.5, 1, 1.3], axis=1)
    cav = np.maximum(smooth(0.0045, 0.002, dn), smooth(0.6, 0.3, AO[i]) * smooth(0.008, 0.005, dn))
    c = mix(col[i], pl.hexc('#5a433e')[None], (0.5 * smooth(0.2, 0.9, N[i][:, 1]) + 0.2 * peb)[:, None])
    col[i] = c * ((0.7 + 0.35 * peb) * (1 - 0.9 * cav))[:, None]
    h[i] = 0.00035 * peb * (1 - cav); rough[i] = 0.24 + 0.2 * (1 - peb) + 0.4 * cav; ao[i] = (0.5 + 0.5 * AO[i]) * (0.75 + 0.25 * peb) * (1 - 0.7 * cav)

    i = is_('tuft')
    s_ = aux[i, 2]
    r = fur.at(aux[i, 1] * 0.05, aux[i, 0], 1.0)
    col[i] = BROWN * (r * (0.85 + 0.25 * s_))[:, None]; rough[i] = 0.6 - 0.15 * s_; ao[i] = 0.75 + 0.25 * s_

    i = is_('lid')
    r = fur.tri(P[i], N[i], 0.5)
    col[i] = BROWN * (r * (0.4 + 0.6 * smooth(0, 0.12, aux[i, 1])))[:, None]; ao[i] = np.maximum(AO[i], 0.75)

    i = is_('cloth')
    r = cot.tri(P[i], N[i]); fo = aux[i, 2]
    edge = 1 - smooth(0.0, 0.08, np.minimum(aux[i, 0], 1 - aux[i, 0]))
    col[i] = col[i] * (np.clip(1 + (r - 1) * 0.7, 0.85, 1.08) * (1 + 0.08 * fo) * (1 - 0.12 * edge) * 0.95)[:, None]
    h[i] = 0.0015 * (r - 1); ao[i] = np.maximum(AO[i], 0.45) * (0.88 + 0.12 * fo)

    i = is_('cuff')
    r = neo.tri(P[i], N[i], 0.6)
    col[i] = pl.hexc('#1b2f31') * (r[:, None] ** 1.2); h[i] = 0.002 * (r - 1)

    i = is_('strap')
    rib = np.sin(P[i][:, 1] * 2600)
    col[i] = col[i] * (1 + 0.15 * rib)[:, None]; h[i] = 0.0003 * rib

    i = is_('lens')
    # Tinted lens, warm below and cooler above.
    u = np.clip((P[i][:, 1] - LM['goggle'][1]) / 0.018, -1, 1)
    c = mix(pl.hexc('#8a5424')[None] * np.ones(3), pl.hexc('#2b4a52')[None] * np.ones(3), smooth(-0.7, 0.7, u)[:, None])
    col[i] = c; ao[i] = 1
    ao[is_('whisker')] = 1.0

    # ------------------------------------------------------------ maps
    H = np.zeros((res, res), np.float32); H[cov] = h
    Pm = np.zeros((res, res, 3), np.float32); Pm[cov] = P
    Im = np.full((res, res), -1, np.int32); Im[cov] = part

    def grad(ax):
        o = []
        for s in (1, -1):
            dd = np.linalg.norm(np.roll(Pm, -s, ax) - Pm, axis=-1)
            ok = (np.roll(Im, -s, ax) == Im) & (dd > 1e-6) & (dd < 0.05)
            o.append(np.where(ok, (np.roll(H, -s, ax) - H) / np.maximum(dd, 1e-6) * s, np.nan))
        a, b = o
        return np.clip(np.nan_to_num(np.where(np.isnan(a), b, np.where(np.isnan(b), a, (a + b) / 2)))[cov], -1.2, 1.2)
    ts = norm(np.c_[(nb * tg).sum(1) - grad(1), (nb * bt).sum(1) - grad(0), np.maximum((nb * N).sum(1), 0.2)])
    idx = ndimage.distance_transform_edt(~cov, return_distances=False, return_indices=True)

    def img(v):
        o = np.zeros((res, res, v.shape[1]), np.float32); o[cov] = v
        return o[idx[0], idx[1]]
    c4 = img(np.c_[pl.srgb(col), fuzz])
    d4 = img(np.c_[ts[:, :2] * 0.5 + 0.5, np.clip(rough, 0.03, 1), np.clip(ao, 0, 1)])
    Image.fromarray((c4[..., :3] * 255).astype(np.uint8)).save(os.path.join(WORK, 'col.png'))
    pl.log('maps')

    # ------------------------------------------------------------ geometry
    for pt in asset.parts:
        if pt.mat != 'skin':
            continue
        v, n = pt.mesh.v, pt.mesh.n
        val, cv = gather(body, *onto_shot(v, n), tol=0.015, bias={'rear': 1.1})
        fd = np.clip(val[:, 1] - 1, -0.35, 0.35) * smooth(0.2, 0.45, cv) * suit_mask(v)
        pt.fold = fd * 0.01 * smooth(0.004, 0.02, dist(gear, v))
    lods = []
    for lv, target in ((1, 22500), (2, 4800), (3, 1150), (0, 49500)):
        faces = pl.lod_faces(asset, lv, target)
        L = pl.assemble(asset, faces, lambda pt, mt: [mt.metal, mt.gloss, 0.0, 0.0])
        off = 0
        for pt, f in faces:
            used = np.unique(f)
            if pt.mat == 'skin':
                sl = slice(off, off + len(used))
                L['v'][sl] += L['n'][sl] * pt.fold[used][:, None]
                # Damp fur reflects; neoprene stays matte.
                L['s'][sl, 1] = mix(np.where(is_tail(L['v'][sl]) | is_head(L['v'][sl]), 0.38, 0.25), 0.08, suit_mask(pt.mesh.v[used]))
            off += len(used)
        lods.append(L)
    hdr = dict(id='mika', bones=rig.extras, boneCount=len(rig.names), rig=rig.opts, overrides=LM['overrides'],
               material=dict(sheen=0.6, sheenColor='#f6e8d8', wrap=0.45, catchlight=0.9))
    out = os.environ.get('TRIAL_OUT') or os.path.join(pl.ROOT, 'public/__cursor/assets/vehicles/hero/heromika2')
    # Medium: standard racer budget and 1024 px maps. Ultra: the dense mesh and 2048 px maps.
    pl.write(os.path.join(out, 'mika-medium.bin'), b'CRT1', dict(hdr, res=1024), lods[:3], [pl.webp(c4, 86, 50, 1024), pl.webp(d4, 82, 50, 1024)], tangents_on=False)
    pl.write(os.path.join(out, 'mika-ultra.bin'), b'CRT1', dict(hdr, res=res), [lods[3], lods[1], lods[2]], [pl.webp(c4, 90, 60), pl.webp(d4, 86, 60)], tangents_on=False)

if __name__ == '__main__':
    main()
