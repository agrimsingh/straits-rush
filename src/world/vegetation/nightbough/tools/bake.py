"""bake.py BARK OUT [preview.jpg]: grow the bough trees and bake floodlight and occlusion into every vertex.

BARK is a tileable bark image. The floodlight stands toward +X in model space; instances turn that side to their lamps.
"""
import json, math, os, pickle, sys, zlib
from multiprocessing import Pool
import numpy as np, cv2
from PIL import Image
import atlas, tree
from common import Density, UP, unit, raster, sphere_dirs

VARIANTS = {'rain-tree': 3, 'angsana': 3, 'mahogany': 3, 'hopea': 3, 'tembusu': 2, 'sea-almond': 2, 'yellow-flame': 2, 'young-street-tree': 2, 'gelam': 1, 'street-tree': 3}
LODS = (0, 1, 3)
# A little more irregular than by day, so neighbouring crowns and their masses differ.
GROW = dict(lump=1.1, asym=0.2, local=0.5, vary=1.3)
# Toward the bank of lamps on the truss, which stands about level with the crowns.
LIGHT = unit(np.array([1.0, 0.45, 0.0]))
side = np.array([0, 0, 1.]); up = np.cross(side, LIGHT)
LAMPS = unit(np.array([LIGHT + side * a + up * b for a, b in ((0, 0), (0.25, 0), (-0.25, 0), (0.12, 0.15), (-0.12, 0.15), (0, -0.15))]))
SKY = sphere_dirs(32, -0.5)


def one(job):
    name, v, lib, opt = job
    S = tree.SPECIES[name]; keep = {}
    seed = zlib.crc32(name.encode()) % 100000 + v * 31
    levels, clear = tree.grow(name, seed, v, lib, {**GROW, **opt, 'lods': LODS, 'cast': 0, 'keep': keep})
    size, reach = keep['size'], max(S['w'], S['h'])
    R = np.random.default_rng(seed + 5)
    Q0 = levels[0][1][0].reshape(-1, 5, 3)[:, :4]; c0 = Q0.mean(1, keepdims=True)
    g2 = np.array([(a, b) for a in (-.3, 0, .3) for b in (-.3, 0, .3)])
    pts = (c0 + (Q0[:, 1:2] - Q0[:, :1]) * g2[:, :1] + (Q0[:, 3:] - Q0[:, :1]) * g2[:, 1:]).reshape(-1, 3)
    D = Density(pts, np.full(len(pts), size ** 2 * keep['cover'] / 9), max(0.3, reach / 48), 1.0)
    trans = lambda p, k: D.vis(p, k, LAMPS, reach)[0]
    # Extinction scaled so that the same share of every crown stays in shade.
    probe = c0[::3, 0]
    lo, hi = 0.01, 20.0
    for _ in range(14):
        K = math.sqrt(lo * hi)
        if np.median(trans(probe, K)) > math.exp(-opt.get('depth', 2.4)): lo = K
        else: hi = K
    gvar = R.normal(0, 1, keep['groups'][0].max() + 1); svar = R.normal(0, 1, keep['shelves'][0].max() + 1)
    cvar = R.normal(0, 1, len(Q0))
    out = []
    for lod, ((Pw, Nw, Uw, Cw, _, Iw), (Pl, Nl, Ul, Cl, _, Il)) in enumerate(levels):
        m = 5 if lod == 0 else 4
        T = Pl.reshape(-1, m, 3); TU = Ul.reshape(-1, m, 2); ctr = T[:, :4].mean(1, keepdims=True)
        Q = (ctr + (T - ctr) * 0.6).reshape(-1, 3)
        var = 0.7 * gvar[keep['groups'][lod]] + 0.5 * svar[keep['shelves'][lod]] + 0.4 * cvar[:len(T)]
        face = np.clip(Nl @ LIGHT * 0.8 + 0.4, 0.1, 1.2)
        fl = trans(Q, K) * face * np.exp(opt.get('flicker', 0.4) * np.repeat(var, m))
        ao = D.vis(Q, K * 0.8, SKY, reach * 0.6)[0]
        Qw = Pw + Nw * 0.3
        fw = (0.2 + 0.8 * trans(Qw, K * 0.5)) * np.clip(Nw @ unit(LIGHT * [1, 0.5, 1]) * 0.9 + 0.2, 0, 1) ** 1.3
        aw = D.vis(Qw, K * 0.5, SKY, reach * 0.6)[0]
        if lod == 0: f95 = np.percentile(fl, 96); a5, a95 = np.percentile(ao, [5, 95])
        # Light direction along each card's texture axes.
        right = unit(T[:, 1] - T[:, 0]) * np.sign(TU[:, 1, 0] - TU[:, 0, 0])[:, None]; upv = unit(T[:, 3] - T[:, 0])
        lt = np.repeat(np.stack([right @ LIGHT, upv @ LIGHT], 1), m, 0)
        # Bark: the light's direction around each limb.
        tang = unit(np.cross(UP, Nw) + 1e-4)
        lw = np.stack([tang @ LIGHT, np.full(len(Pw), LIGHT[1])], 1)
        ul = np.stack([Ul[:, 0], (1 - Ul[:, 1]) * 4 / atlas.ROWS], 1)
        uw = Uw / 32 + 0.25  # tiled in the shader
        nw, nl = len(Pw), len(Pl)
        out.append((np.concatenate([Pw, Pl]), np.concatenate([uw, ul]),
                    np.concatenate([fw, np.clip(fl / f95, 0, 1)]),
                    np.concatenate([aw, np.clip((ao - a5) / (a95 - a5), 0, 1)]),
                    np.concatenate([Cw[:, 1] / 0.95, Cl[:, 1] / 1.12]),
                    np.concatenate([np.zeros(nw), np.clip((Cl[:, 0] / Cl[:, 1] - 1) * 5, -1, 1)]),
                    np.concatenate([lw, lt]), np.concatenate([np.ones(nw), np.zeros(nl)]),
                    np.concatenate([Iw, Il + nw]).reshape(-1, 3)))
    Q = (c0 + (Q0 - c0) * 0.7).reshape(-1, 3)
    span = np.percentile(Q, 99.5, 0) - np.percentile(Q, 0.5, 0)
    return name, v, dict(h=float(np.percentile(Q[:, 1], 99.5)), w=float((span[0] + span[2]) / 2), clear=float(np.percentile(Q[:, 1], 3))), out


# Close to the runtime shader's default look.
LOOK = dict(amb=0.008, flood=0.4, falloff=2.0, bark_amb=0.011, bark_flood=0.12, detail=0.95, relief=1.8)
LO, HI, WOOD = np.array([0.66, 1.14, 0.5]), np.array([0.84, 1.14, 0.36]), np.array([1.2, 0.97, 0.78])


def render(G, tex, az, H, W, px=340, k=LOOK):
    P, U, fl, ao, tv, th, lt, wd, I = G
    right = np.array([math.cos(az), 0, -math.sin(az)]); toward = np.array([math.sin(az), 0, math.cos(az)])
    ppm = px / (max(H, W) * 1.2)
    U = np.where(wd[:, None] > 0.5, [0.1, 0.9], U)
    V = np.concatenate([np.stack([px / 2 + P @ right * ppm, px * 0.97 - P[:, 1] * ppm, -(P @ toward)], 1), U * [1, -1] + [0, 1],
                        np.stack([fl, ao, tv, lt[:, 0], lt[:, 1], wd], 1)], 1)
    Z, O = raster(V[I], px, px, tex)
    fl, ao, tv, lx, ly, wd = [O[..., i] for i in range(2, 8)]
    d = (O[..., 8] - 0.5) * 6; rel = np.exp2(((O[..., 9] * 2 - 1) * lx + (O[..., 10] * 2 - 1) * ly) * k['relief'])
    amb = k['amb'] * (0.25 + 1.2 * ao ** 1.5); lit = k['flood'] * fl ** k['falloff'] * rel
    col = (LO * amb[..., None] + HI * lit[..., None]) * np.exp2(d * k['detail'])[..., None]
    wood = WOOD * (k['bark_amb'] * (0.4 + 0.6 * ao) + k['bark_flood'] * fl)[..., None]
    col = np.where((wd > 0.5)[..., None], wood, col) * tv[..., None]; col = col / (1 + col * 1.5)
    img = np.where((Z < 1e8)[..., None], np.clip(col, 0, 1) ** (1 / 2.2), 0.06)
    return (img * 255).astype(np.uint8)


def main():
    bark, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    opt = json.loads(os.environ.get('NB_OPT', '{}'))
    cache = os.environ.get('NB_CELLS')
    if cache and os.path.exists(cache): cells = pickle.load(open(cache, 'rb'))
    else:
        cells = atlas.build(opt)
        if cache: pickle.dump(cells, open(cache, 'wb'))
    tex, lib = atlas.finish(cells, bark)
    only = os.environ.get('NB_ONLY')
    jobs = [(n, v, lib[tree.SPECIES[n]['fam']], opt) for n, c in VARIANTS.items() for v in range(1 if only else c)]
    with Pool(5) as pool: res = pool.map(one, jobs)
    buf, man = bytearray(), []

    def put(a):
        while len(buf) % 4: buf.append(0)
        o = len(buf); buf.extend(a.tobytes()); return o
    for name, v, dim, levels in res:
        lods = []
        ext = float(max(np.abs(l[0]).max() for l in levels) * 1.01)
        for P, U, fl, ao, tv, th, lt, wd, I in levels:
            assert len(P) < 65536 and U.min() >= 0 and U.max() <= 1, (len(P), U.min(), U.max())
            # Position i16x4, uv u16x2, light u8x4 (flood, sky, tone / 2, wood), i8x4 (light along u and v, hue).
            p16 = np.zeros((len(P), 4), '<i2'); p16[:, :3] = np.round(P / ext * 32767)
            r8 = np.zeros((len(P), 4), 'i1'); r8[:, :2] = np.round(lt * 127); r8[:, 2] = np.round(th * 127)
            l8 = np.round(np.clip(np.stack([fl, ao, tv / 2, wd], 1), 0, 1) * 255).astype('u1')
            lods.append(dict(p=put(p16), u=put(np.round(U * 65535).astype('<u2')), l=put(l8), r=put(r8), n=len(P), i=put(I.astype('<u2')), ni=I.size))
        man.append(dict(form=name, v=v, **{a: round(b, 2) for a, b in dim.items()}, ext=ext, lods=lods))
        if v == 0: print(name, {a: round(b, 1) for a, b in dim.items()}, [l['ni'] // 3 for l in lods])
    open(f'{out}/trees.bin', 'wb').write(buf)
    json.dump(dict(models=man), open(f'{out}/trees.json', 'w'))
    Image.fromarray(tex).save(f'{out}/atlas.webp', quality=92, exact=True, method=4)
    if len(sys.argv) > 3:
        small = cv2.resize(tex.astype(np.float32) / 255, (1024, 1280), interpolation=cv2.INTER_AREA)
        small[..., 3] = np.clip(small[..., 3] * 1.4, 0, 1)
        rows = [np.hstack([render(l[0], small, a, d['h'], d['w']) for a in (0.4, 1.1)]) for n, v, d, l in res if v == 0]
        if len(rows) % 2: rows.append(rows[0] * 0)
        Image.fromarray(np.vstack([np.hstack(rows[i:i + 2]) for i in range(0, len(rows), 2)])).save(sys.argv[3], quality=90)


if __name__ == '__main__':
    main()
