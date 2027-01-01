"""Fits and textures one relaxed standing body per sheet, cached for posing.

python3 tools/characters/it/nightwalk/fit/fitall.py <sheets dir> <cache dir> [--tris 2600,900,300,100] [--tpm 170]
"""
import argparse, json, os, pickle, sys, traceback
from multiprocessing import Pool
import numpy as np

sys.dont_write_bytecode = True
import sheets, body3d as B, raster3d as R, skin3d as S, limbs as L, shape, lods
from bake_volume import occlusion, iou, u8


def skeleton(b):
    J = {n: v.copy() for n, v in b.J.items()}
    for k in B.SIDES:
        for n in ('kn', 'an'):
            r = B.row(max(J[n + k][1], 0.17)); J[n + k][2] = (b.zb[r] + b.zf[r]) / 2
        J['an' + k][1] = min(J['an' + k][1], 0.09 * b.k)
    pair = lambda n: np.array([J[n + k] for k in B.SIDES])
    chest = (J['shR'] + J['shL']) / 2
    head = np.array([b.nose[0], b.nose[1], b.hz])
    neck = np.array([(chest[0] + head[0]) / 2, chest[1] + 0.06, (chest[2] + head[2]) / 2])
    return dict(h=float(b.H), pelvis=(J['hipR'] + J['hipL']) / 2, neck=neck, head=head, sh=pair('sh'), el=pair('el'), hand=pair('wr'),
                hip=pair('hip'), knee=pair('kn'), ankle=pair('an'))


def joined(groups):
    ids, ch, uv, T, o = [], [], [], [], 0
    for c, i, q, t in groups:
        ids.append(i); ch.append(np.full(len(i), c)); uv.append(q); T.append(t + o); o += len(i)
    return np.concatenate(ids), np.concatenate(ch), np.concatenate(uv), np.concatenate(T)


def weighted(b, V, k=2.2):
    """Stretches the head before reduction, so the face keeps more triangles."""
    c = np.array([b.nose[0], b.shy + 0.04, b.hz])
    t = shape.ss(b.shy, b.shy + 0.1, V[:, 1])[:, None]
    return c + (V - c) * (1 + (k - 1) * t)


def one(job):
    p, views, opt = job
    try:
        b = B.Body([B.View(v, q, y) for v, q, y in views if not (opt.get('noq') and y == 45)], 'watch', p['sex'])
        S.CLOSE[0] = bool(p.get('close'))
        L.arrange(b)
        b.field(0.013)
        hv, hT = B.surface_nets(b.vol, b.lo, b.vox)
        hv = R.smooth(hv, hT, 6)
        av, aT, ap = L.build(b, 8)
        T = R.reduce(weighted(b, hv), hT, opt['tris'][0] - len(aT))
        used, inv = np.unique(T, return_inverse=True); v, T = hv[used], inv.reshape(-1, 3)
        part = np.r_[np.zeros(len(v), int), ap]
        T = np.vstack([T, aT + len(v)]); v = np.vstack([v, av])
        n = R.normals(v, T)
        srcs = S.build_sources(b, v, T, part)
        ch = S.bake(b, v, T, n, part, opt['tpm'], light=shape.albedo, srcs=srcs)
        fit = {str(x.yaw): round(iou(b, v, T, x), 3) for x in b.views if x.yaw <= 90}
        # A three-quarter view that disagrees with the others is left out.
        if fit.get('45', 1) < 0.55: return one((p, views, dict(opt, noq=True)))
        ids, cid, uv, T2 = joined([(i, c[1], c[2], c[3]) for i, c in enumerate(ch)])
        mid = R.reduce(weighted(b, v[ids], 1.6), T2, opt['tris'][1], 1.0)
        imgs = [c[4] for c in ch]
        far = [lods.shell(b, hv, hT, t, i, None) for i, t in enumerate(opt['tris'][2:])]
        fn = R.normals(far[0][0], far[0][1])
        C = lods.charts(b, *far[0], opt['far'])
        lods.paint(b, srcs, far[0][0], fn, C, shape.albedo)
        maps = [[(i, c['ids'], c['uv'], c['T']) for i, c in enumerate(C)]] + [lods.borrow(b, *f, C, opt['far']) for f in far[1:]]
        AO = [np.where(part > 0, np.maximum(occlusion(b, v, n), 0.85), occlusion(b, v, n))]
        V, P, shells, I, K, U, levels = [shape.slim(b, v, part)], [part], [(0, len(v), T)], [ids], [cid], [uv], [T2, mid]
        for (a, t, q), g in zip(far, maps):
            i2, c2, u2, t2 = joined(g); o = shells[-1][1]
            levels.append(t2 + sum(len(x) for x in I)); I.append(i2 + o); K.append(c2 + len(imgs)); U.append(u2)
            AO.append(np.where(q > 0, 0.9, occlusion(b, a, R.normals(a, t))))
            V.append(b.slimmer(a, q)); P.append(q); shells.append((o, o + len(a), t))
        out = dict(p=p, V=np.vstack(V), part=np.concatenate(P), shells=shells, ao=np.concatenate(AO),
                   ids=np.concatenate(I), cid=np.concatenate(K), uv=np.vstack(U),
                   levels=levels, imgs=[u8(c[..., :3]) for c in imgs + [c['img'] for c in C]], fit=fit, sk=skeleton(b))
        pickle.dump(out, open(os.path.join(opt['out'], p['id'] + '.pkl'), 'wb'))
        return p['id'], fit
    except Exception:
        print('skip', p['id']); traceback.print_exc()
        return p['id'], None


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('--only'); ap.add_argument('--max', type=int, default=40)
    ap.add_argument('--tris', default='2600,900,300,100'); ap.add_argument('--tpm', type=float, default=170); ap.add_argument('--far', type=float, default=64)
    ap.add_argument('--cache', default='/tmp/photo-day-pose.json'); ap.add_argument('--jobs', type=int, default=5)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    P = [p['id'] for p in json.load(open(os.path.join(a.src, 'people.json'))) if os.path.exists(os.path.join(a.src, p['file']))]
    P = (a.only.split(',') if a.only else P[:a.max])
    P = [i for i in P if not os.path.exists(os.path.join(a.out, i + '.pkl'))]
    opt = dict(tris=[int(t) for t in a.tris.split(',')], tpm=a.tpm, far=a.far, out=a.out)
    if P:
        loaded = sheets.load(a.src, a.cache, P)
        with Pool(a.jobs) as pool:
            for r in pool.imap_unordered(one, [(p, vs, opt) for p, vs in loaded]): print(*r, flush=True)
