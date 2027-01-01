"""Bakes fitted photographic bodies for whole laps.

python3 tools/characters/it/tracknight/fit/bake.py <sheets dir> <out dir> [--tris 2000,800,300,100] [--tpm 130] [--seated 0]

The output is a cast-volume v2 set (volume.json, volume.bin, volume.webp). The first two levels share vertices; the far
levels have shells and charts of their own inside the same vertex range. Seated bodies reuse their standing body's texels. People marked `seatOnly` in people.json are baked seated only.
"""
import argparse, json, os, sys, traceback, zlib
from multiprocessing import Pool
import numpy as np, cv2
from PIL import Image

sys.dont_write_bytecode = True
import sheets, body3d as B, raster3d as R, skin3d as S, limbs as L, shape, lods, sit
from bake_volume import planes, occlusion, iou, watertight, u8


def skeleton(b, p):
    r3 = lambda a: [round(float(q), 3) for q in a]
    J = {n: v.copy() for n, v in b.J.items()}
    for k in B.SIDES:
        for n in ('kn', 'an'):
            r = B.row(max(J[n + k][1], 0.17)); J[n + k][2] = (b.zb[r] + b.zf[r]) / 2
        J['an' + k][1] = min(J['an' + k][1], 0.09 * b.k)
    pair = lambda n: [r3(J[n + k]) for k in B.SIDES]
    chest = (J['shR'] + J['shL']) / 2
    head = np.array([b.nose[0], b.nose[1], b.hz])
    neck = np.array([(chest[0] + head[0]) / 2, chest[1] + 0.06, (chest[2] + head[2]) / 2])
    return dict(pose=p['pose'], act=p.get('act', p['pose']), h=round(float(b.H), 3), pelvis=r3((J['hipR'] + J['hipL']) / 2),
                neck=r3(neck), head=r3(head), sh=pair('sh'), el=pair('el'), hand=pair('wr'), hip=pair('hip'), knee=pair('kn'),
                ankle=pair('an'), free={'film': [0.5, 0.5], 'clap': [0.75, 0.75]}.get(p['pose'], [1, 1]), seated=False, senior=bool(p.get('senior')))


def joined(groups):
    """groups: [(chart, ids, uv, T)] -> ids, chart per vertex, uv, T."""
    ids, ch, uv, T, o = [], [], [], [], 0
    for c, i, q, t in groups:
        ids.append(i); ch.append(np.full(len(i), c)); uv.append(q); T.append(t + o); o += len(i)
    return np.concatenate(ids), np.concatenate(ch), np.concatenate(uv), np.concatenate(T)


def one(job):
    p, views, opt = job
    try:
        b = B.Body([B.View(v, q, y) for v, q, y in views], p['pose'], p['sex'])
        L.arrange(b)
        b.field(0.013)
        hv, hT = B.surface_nets(b.vol, b.lo, b.vox)
        hv = R.smooth(hv, hT, 6)
        av, aT, ap = L.build(b, 8)
        v, T = R.simplify(hv, hT, opt['tris'][0] - len(aT))
        part = np.r_[np.zeros(len(v), int), ap]
        T = np.vstack([T, aT + len(v)]); v = np.vstack([v, av])
        n = R.normals(v, T)
        light = shape.soft if p.get('grade') == 'soft' else (shape.garden if p.get('grade') == 'garden' else shape.dusk if p.get('light') == 'dusk' else shape.floodlight) if opt['lit'] else None
        srcs = S.build_sources(b, v, T, part)
        ch = S.bake(b, v, T, n, part, opt['tpm'], light=light, srcs=srcs)
        fit = {str(x.yaw): round(iou(b, v, T, x), 3) for x in b.views if x.yaw <= 90}
        ids, cid, uv, T2 = joined([(i, c[1], c[2], c[3]) for i, c in enumerate(ch)])
        mid = R.reduce(v[ids], T2, opt['tris'][1], 1.0)
        imgs = [c[4] for c in ch]

        # Far levels, with a second set for the seated body.
        only = bool(p.get('seatOnly'))
        pre = sit.Seat(skeleton(b, p), v, part) if opt['sit'] else None
        far = [lods.shell(b, hv, hT, t, i, pre.legs if only else None) for i, t in enumerate(opt['tris'][2:])]
        nfar = len(far)
        if opt['sit'] and not only:
            far += [lods.shell(b, hv, hT, t, i, pre.legs) for i, t in enumerate(opt['tris'][2:])]
        fn = [R.normals(a, t) for a, t, _ in far]
        C = lods.charts(b, *far[0], opt['far'])
        lods.paint(b, srcs, far[0][0], fn[0], C, light)
        maps = [[(i, c['ids'], c['uv'], c['T']) for i, c in enumerate(C)]] + [lods.borrow(b, *f, C, opt['far']) for f in far[1:]]

        shells = [(v, T, part)] + far
        W = np.concatenate([L.weights(b, a, q) for a, _, q in shells])
        AO = np.concatenate([np.where(q > 0, np.maximum(occlusion(b, a, nn), 0.8), occlusion(b, a, nn)) for (a, _, q), nn in zip(shells, [n] + fn)])
        # All shells in one vertex list.
        V = [shape.slim(b, v, part)] + [b.slimmer(a, q) for a, _, q in far]
        off = np.cumsum([0] + [len(a) for a in V])
        levels = [T2, mid]; I, K, U = [ids], [cid], [uv]
        for j, g in enumerate(maps):
            i2, c2, u2, t2 = joined(g)
            levels.append(t2 + sum(len(x) for x in I)); I.append(i2 + off[j + 1]); K.append(c2 + len(imgs)); U.append(u2)
        imgs += [c['img'] for c in C]
        V, part = np.concatenate(V), np.concatenate([q for _, _, q in shells])
        nrm = lambda X: np.concatenate([R.normals(X[off[j]:off[j + 1]], t) for j, (_, t, _) in enumerate(shells)])
        sk = skeleton(b, p)
        px = np.concatenate([c.reshape(-1, 7) for c in imgs[:len(ch)]]); px = px[px[:, 6] > 0.8][:, :3]
        top = [round(float(q), 4) for q in np.median(px, 0) ** 2.2] if len(px) > 300 else None
        out = dict(ids=np.concatenate(I), cid=np.concatenate(K), uv=np.concatenate(U), levels=[levels[:2 + nfar], levels[:2] + levels[2 + nfar:] if not only else levels[:2 + nfar]],
                   w=W, ao=AO, imgs=[u8(c[..., :3]) for c in imgs], fit=fit, closed=round(watertight(T), 4), top=top, bodies=[(V, nrm(V), sk)])
        if opt['sit']:
            seat = sit.Seat(sk, V[:off[1]], part[:off[1]]); Q = seat(V, part)
            out['bodies'].append((Q, nrm(Q), seat.skeleton()))
            if only: out['bodies'][0] = None
        return p['id'], out
    except Exception:
        print('skip', p['id']); traceback.print_exc()
        return p['id'], None


WEIGHT = {'cheer': 0.7, 'fist': 0.8, 'wave': 0.9, 'clap': 1.0, 'film': 1.1, 'watch': 1.3}


def sitters(people, n):
    """A spread of poses and sexes for the seated bodies. People marked `seatOnly` always sit."""
    only = {p['id'] for p in people if p.get('seatOnly')}
    if only: return only | sitters([p for p in people if p['id'] not in only], max(0, n - len(only)))
    if n >= len(people): return {p['id'] for p in people}
    # Watchers first: arms resting on the thighs give motion the most variety.
    out = [p['id'] for p in people if p['pose'] == 'watch'][:n * 3 // 5]
    by = {}
    for p in people:
        if p['id'] not in out: by.setdefault((p['pose'], p['sex']), []).append(p['id'])
    r = 0
    while len(out) < n:
        for k in sorted(by):
            if r < len(by[k]) and len(out) < n: out.append(by[k][r])
        r += 1
    return set(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('--only')
    ap.add_argument('--tris', default='2000,800,300,100'); ap.add_argument('--tpm', type=float, default=130); ap.add_argument('--far', type=float, default=64)
    ap.add_argument('--seated', type=int, default=0); ap.add_argument('--min-fit', type=float, default=0.65)
    ap.add_argument('--encoding', choices=['lit', 'albedo'], help='default: lit at night and dusk, albedo by day')
    ap.add_argument('--cache', default='/tmp/photo-day-pose.json'); ap.add_argument('--jobs', type=int, default=5)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    loaded = [q for d in a.src.split(',') for q in sheets.load(d, a.cache, a.only.split(',') if a.only else None)]
    people = [p for p, _ in loaded]; first = people[0]
    enc = a.encoding or first.get('encoding') or ('albedo' if first.get('light', 'night') == 'day' else 'lit')
    opt = dict(tris=[int(t) for t in a.tris.split(',')], tpm=a.tpm, far=a.far, lit=enc == 'lit')
    sat = sitters(people, a.seated)
    with Pool(a.jobs) as pool: res = dict(pool.imap(one, [(p, vs, dict(opt, sit=p['id'] in sat)) for p, vs in loaded]))
    keep = [p for p in people if res[p['id']] and res[p['id']]['fit']['0'] >= a.min_fit]
    for p in people:
        if p not in keep: print('dropped', p['id'], res[p['id']] and res[p['id']]['fit'])
    imgs = [c for p in keep for c in res[p['id']]['imgs']]
    sizes = [(c.shape[1], c.shape[0]) for c in imgs]
    area = sum(w * h for w, h in sizes); AW = 2048 if area > 1024 * 1024 else 1024
    pos, AH = S.pack(sizes, AW); AH = -(-AH // 16) * 16
    atlas = np.zeros((AH, AW, 3), np.uint8)
    for c, (x, y) in zip(imgs, pos): atlas[y:y + c.shape[0], x:x + c.shape[1]] = c
    P, N, UV, idx, meshes, who = [], [], [], [], [], []
    vo = io = ci = 0
    for p in keep:
        m = res[p['id']]; ps = np.array(pos[ci:ci + len(m['imgs'])]); ci += len(ps)
        ids = m['ids']; uv = np.round((m['uv'] + ps[m['cid']] + 0.5) * 4)
        done = {}
        for k, body in enumerate(m['bodies']):
            if body is None: continue
            V, Nn, sk = body
            spans = []
            for t in m['levels'][k]:
                if id(t) not in done: idx.append(t.reshape(-1, 1)); done[id(t)] = [io, t.size]; io += t.size
                spans.append(done[id(t)])
            P.append(np.c_[np.round(V[ids] * 500), np.round(m['w'][ids] * 100)])
            N.append(np.c_[np.round(Nn[ids] * 31), np.round(m['ao'][ids] * 31)]); UV.append(uv)
            e = dict(v=[vo, len(ids)], i=spans[0], lods=spans, sh=sk['sh'], hand=sk['hand'], h=sk['h'], fit=m['fit'], closed=m['closed'], skeleton=sk)
            q = dict(id=p['id'] + ('-sit' if k else ''), person=p['id'], calm=p['pose'], hot=p['pose'], m=len(meshes), sex=p['sex'],
                     senior=bool(p.get('senior')), weight=p.get('weight', WEIGHT.get(p['pose'], 1.0)))
            if k: q.update(seated=True, seat=sit.SEAT); e['seat'] = sit.SEAT
            if m['top']: q['top'] = m['top']
            if p.get('zone'): q['zone'] = p['zone']
            who.append(q); meshes += [e, e]; vo += len(ids)
    raw = planes(np.concatenate(P)) + planes(np.concatenate(UV)) + planes(np.concatenate(idx)) + np.concatenate(N).astype('i1').T.tobytes()
    z = zlib.compressobj(9, zlib.DEFLATED, -15)
    open(os.path.join(a.out, 'volume.bin'), 'wb').write(z.compress(raw) + z.flush())
    col = atlas.astype(np.float32)
    atlas = np.clip(col + 0.3 * (col - cv2.GaussianBlur(col, (0, 0), 1.0)), 0, 255).astype(np.uint8)
    Image.fromarray(atlas).save(os.path.join(a.out, 'volume.webp'), quality=90, method=5)
    ms = meshes[::2]; nl = len(ms[0]['lods'])
    tris = [round(np.mean([m['lods'][i][1] / 3 for m in ms])) for i in range(nl)]
    man = dict(version=2, size=[AW, AH], vertices=vo, indices=io, light=keep[0].get('light', 'night'), single=True, encoding=enc,
               lods={'tris': tris, 'from': [0, 14, 32, 70][:nl]}, people=who, meshes=meshes)
    json.dump(man, open(os.path.join(a.out, 'volume.json'), 'w'), separators=(',', ':'))
    print(sum(1 for q in who if not q.get('seated')), 'standing,', sum(1 for q in who if q.get('seated')), 'seated, atlas', AW, AH, f'{area / (AW * AH):.0%} filled,',
          {k: round(float(np.mean([m['fit'][k] for m in ms])), 3) for k in ('0', '45', '90')}, 'tris', tris,
          'max', [max(m['lods'][i][1] // 3 for m in ms) for i in range(nl)], 'closed', min(m['closed'] for m in ms))


if __name__ == '__main__':
    main()
