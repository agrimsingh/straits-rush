"""Bake closed 3D bodies for the nearest spectators from the views in an r2 relief atlas.

python3 tools/characters/cast/bake_volume.py <r2 atlas dir> <out dir> [--only id,id] [--max N] [--stands]
    [--tris 2400] [--tpm 120] [--cache pose.json] [--debug dir] [--jobs 4]

Needs macOS (Apple Vision finds the joints) and the repository's node_modules.
Each pose of each standing person becomes one watertight mesh with the views projected into a shared atlas.
Further rosters of the atlas are baked into matching subfolders. Grandstand figures are skipped unless --stands.
"""
import argparse, hashlib, json, os, traceback, zlib
from multiprocessing import Pool
import numpy as np, cv2
from PIL import Image
import views3d, body3d as B, raster3d as R, skin3d as S



def planes(a):
    """Delta-code int16 columns and store them as byte planes, which deflate well."""
    d = np.diff(np.asarray(a, np.int64), axis=0, prepend=0).astype('<i2')
    return d.T.copy().view(np.uint8).reshape(-1, 2).T.tobytes()


def parts(b, v):
    c = b.sample(b.coref, v); r = b.sample(b.armf['R'], v); l = b.sample(b.armf['L'], v)
    p = np.where(np.maximum(r, l) > c, np.where(r > l, 1, 2), 0)
    w = np.zeros(len(v))
    for i, k in ((1, 'R'), (2, 'L')):
        ch = b.chain(k)
        d0, t0 = B.seg_dist(v, ch[0], ch[1]); d1, t1 = B.seg_dist(v, ch[1], ch[3])
        along = np.where(d1 < d0, 0.5 + 0.5 * t1, 0.5 * t0)
        m = p == i
        w[m] = B.SG[k] * np.clip((along[m] - 0.1) / 0.6, 0, 1)
        p[m & (np.linalg.norm(v - ch[0], axis=1) < 0.07)] = 0
    return p, w


def occlusion(b, v, n):
    o = np.zeros(len(v))
    for d, g in ((0.03, 0.4), (0.07, 0.35), (0.13, 0.25)):
        o += g * np.clip((b.sample(b.vol, v + n * d) + d) / d, 0, 1)
    return np.clip(1 - 0.8 * o, 0.45, 1)


def preview(v, T, n, uv, img, angs=(0, 45, 90, 135, 180, 270), W=200, H=360, ppm=165):
    out = []
    for a in np.radians(angs):
        tid, bc, _ = R.raster(R.ortho(v, a, W, H, ppm, 6), T, W, H); m = tid >= 0
        q = R.interp(uv, T, tid, bc)[m]
        tx = S.samp(img, q[:, 0], q[:, 1]); nn = R.interp(n, T, tid, bc)[m] + tx[:, 3:6] * 1.2
        nn /= np.linalg.norm(nn, axis=1, keepdims=True)
        c, s = np.cos(a), np.sin(a); L = np.array([0.4 * c - 0.7 * s, 0.6, 0.4 * s + 0.7 * c])
        im = np.full((H, W, 3), 0.25, np.float32)
        im[m] = tx[:, :3] * (0.7 + 0.6 * np.clip(nn @ L, 0, 1))[:, None]
        out.append(im)
    return np.hstack(out)


def iou(b, v, T, view):
    tid = R.raster(R.ortho(v, b.ang[view.yaw], B.CW, B.CH, B.PPM, B.FOOT), T, B.CW, B.CH)[0] >= 0
    return float((tid & view.M).sum() / max((tid | view.M).sum(), 1))


def watertight(T):
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    k = e[:, 0] * (T.max() + 1) + e[:, 1]; r = e[:, 1] * (T.max() + 1) + e[:, 0]
    return float(np.isin(k, r).mean())


def one(job):
    key, views, meta, opt = job
    spare = meta.get('spare')
    try:
        b = B.Body([B.View(v, p, y) for v, p, y in views], meta['act'], meta['sex'], B.View(*spare) if spare else None)
        b.field(0.016)
        v, T = B.surface_nets(b.vol, b.lo, b.vox)
        v = R.smooth(v, T, 14)
        v, T = R.simplify(v, T, opt['tris'])
        n = R.normals(v, T)
        pt, w = parts(b, v)
        ao = occlusion(b, v, n)
        ch = S.bake(b, v, T, n, pt, opt['tpm'])
        fit = {str(x.yaw): round(iou(b, v, T, x), 3) for x in b.views if x.yaw <= 90}
        if opt.get('debug'):
            pos, H = S.pack([c[0] for c in ch], 512)
            img = np.zeros((H, 512, 7), np.float32)
            for c, (x, y) in zip(ch, pos): img[y:y + c[0][1], x:x + c[0][0]] = c[4]
            nv, uv, T2 = S.assemble(ch, pos)
            Image.fromarray(u8(preview(v[nv], T2, n[nv], uv, img))).save(os.path.join(opt['debug'], key + '.jpg'), quality=88)
        # Stand the body on the atlas's ground point.
        off = np.array([b.F.origin(), 0, b.S.origin()])
        r3 = lambda a: [round(float(q), 3) for q in a - off]
        info = dict(sh=[r3(b.J['shR']), r3(b.J['shL'])], hand=[r3(b.J['wrR']), r3(b.J['wrL'])], h=round(float(b.H), 3),
                    fit=fit, closed=round(watertight(T), 4))
        for c in ch: c[4] = encode(c[4])
        return key, dict(v=v - off, n=n, w=w, ao=ao, ch=ch, info=info)
    except Exception:
        print('skip', key); traceback.print_exc()
        return key, None


def u8(a): return (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
def encode(a): return u8(np.concatenate([a[..., :3], a[..., 3:6] / 1.2 + 0.5, a[..., 6:]], -1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('out')
    ap.add_argument('--only'); ap.add_argument('--max', type=int, default=0)
    ap.add_argument('--tris', type=int, default=2400); ap.add_argument('--tpm', type=float, default=120)
    ap.add_argument('--stands', action='store_true')
    ap.add_argument('--min-fit', type=float, default=0.7, help='drop people whose front outline fits worse than this')
    ap.add_argument('--cache', default='/tmp/cast-volume-pose.json'); ap.add_argument('--debug')
    ap.add_argument('--jobs', type=int, default=4)
    a = ap.parse_args()
    for sub in [''] + json.load(open(os.path.join(a.src, 'figures.json'))).get('rosters', []):
        bake(a, os.path.join(a.src, sub), os.path.join(a.out, sub))


def bake(a, src, out):
    people = views3d.from_atlas(src, a.stands)
    if a.only: people = [q for q in people if q[0]['id'] in a.only.split(',')]
    if a.max: people = people[:a.max]
    if not people: return
    os.makedirs(out, exist_ok=True)
    if a.debug: os.makedirs(a.debug, exist_ok=True)
    name = lambda p, k, v: f"{p['id']}-{k[0]}-{k[1]}-" + hashlib.md5((v['A'] * 255).astype(np.uint8).tobytes()).hexdigest()[:8]
    poses = views3d.detect({name(p, k, v): v for p, cs in people for k, v in cs.items()}, a.cache)
    opt = dict(tris=a.tris, tpm=a.tpm, debug=a.debug)
    jobs = []
    for p, cs in people:
        for r, pose in ((0, 'calm'), (1, 'hot')):
            vs = [(cs[r, c], poses[name(p, (r, c), cs[r, c])], y) for c, y in enumerate(p['yaws'])]
            c = p['yaws'].index(90); o = cs[1 - r, c]
            jobs.append((f"{p['id']}_{pose}", vs, dict(act=p[pose], sex=p['sex'], spare=(o, poses[name(p, (1 - r, c), o)], 90)), opt))
    with Pool(a.jobs) as pool:
        res = dict(pool.imap(one, jobs))
    good = lambda k: res.get(k) and res[k]['info']['fit']['0'] >= a.min_fit
    keep = [p for p, _ in people if good(p['id'] + '_calm') and good(p['id'] + '_hot')]
    for p, _ in people:
        if p not in keep: print('dropped', p['id'])
    if not keep: return
    keys = [p['id'] + s for p in keep for s in ('_calm', '_hot')]
    sizes = [c[0] for k in keys for c in res[k]['ch']]
    area = sum(w * h for w, h in sizes)
    AW = 1024
    while AW * AW < area * 1.05 and AW < 4096: AW *= 2
    pos, AH = S.pack(sizes, AW); AH = -(-AH // 16) * 16
    atlas = np.zeros((AH, AW, 7), np.uint8); atlas[..., 3:6] = 128
    P, N, UV, idx, meshes = [], [], [], [], []
    vo = io = ci = 0
    for k in keys:
        m = res[k]; ps = pos[ci:ci + len(m['ch'])]; ci += len(ps)
        for c, (x, y) in zip(m['ch'], ps): atlas[y:y + c[0][1], x:x + c[0][0]] = c[4]
        nv, uv, T = S.assemble(m['ch'], ps)
        # Number vertices in the order the indices meet them.
        _, first = np.unique(T, return_index=True)
        order = T.ravel()[np.sort(first)]; remap = np.empty(len(nv), int); remap[order] = np.arange(len(nv))
        nv, uv, T = nv[order], uv[order], remap[T]
        P.append(np.c_[np.round(m['v'][nv] * 500), np.round(m['w'][nv] * 100)])
        N.append(np.c_[np.round(m['n'][nv] * 31), np.round(m['ao'][nv] * 31)])
        UV.append(np.round((uv + 0.5) * 4))
        idx.append(T.reshape(-1, 1))
        meshes.append(dict(v=[vo, len(nv)], i=[io, T.size], **m['info']))
        vo += len(nv); io += T.size
    raw = planes(np.concatenate(P)) + planes(np.concatenate(UV)) + planes(np.concatenate(idx)) + np.concatenate(N).astype('i1').T.tobytes()
    z = zlib.compressobj(9, zlib.DEFLATED, -15)
    open(os.path.join(out, 'volume.bin'), 'wb').write(z.compress(raw) + z.flush())
    # A light unsharp pass offsets the resampling in projection.
    col = atlas[..., :3].astype(np.float32)
    atlas[..., :3] = np.clip(col + 0.5 * (col - cv2.GaussianBlur(col, (0, 0), 1.0)), 0, 255).astype(np.uint8)
    Image.fromarray(atlas[..., :3]).save(os.path.join(out, 'volume.webp'), quality=90, method=5)
    # Normal offsets in body space (rgb, +-0.6) and the shirt mask in alpha, at half size.
    half = cv2.resize(np.ascontiguousarray(atlas[..., 3:]), (AW // 2, AH // 2), interpolation=cv2.INTER_AREA)
    Image.fromarray(half).save(os.path.join(out, 'detail.webp'), quality=80, alpha_quality=70, exact=True, method=4)
    man = dict(version=2, size=[AW, AH], vertices=vo, indices=io,
               people=[dict(id=p['id'], calm=p['calm'], hot=p['hot'], m=2 * i) for i, p in enumerate(keep)], meshes=meshes)
    json.dump(man, open(os.path.join(out, 'volume.json'), 'w'), separators=(',', ':'))
    fits = [m['fit'] for m in meshes]
    print(len(keep), 'people', AW, AH, {k: round(float(np.mean([f[k] for f in fits if k in f])), 3) for k in ('0', '45', '90')},
          'closed', min(m['closed'] for m in meshes))


if __name__ == '__main__':
    main()
