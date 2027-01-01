"""Bakes fitted photographic pedestrians, rigged for the crowd's own animation.

python3 tools/characters/it/pedfit/bake.py <sheets dir> <out dir> [--tris 3600,1300,400] [--tpm 180] [--cache DIR] [--drop id,id]
node scripts/assets/pack.mjs create <out dir> pedfit.pack.bin

Writes pedfit.json, pedfit.bin, pedfit.webp and mask.webp (see src/characters/it/pedfit/format.ts).
Sheets without a recorded prompt, or of anyone under 18, are skipped.
Levels 0 and 1 share vertices; level 2 is a shell of its own with small front and back charts.
"""
import argparse, json, os, pickle, sys, traceback, zlib
from multiprocessing import Pool
import numpy as np, cv2
from PIL import Image
from scipy.spatial import cKDTree

sys.dont_write_bytecode = True
import sheets, body3d as B, raster3d as R, skin3d as S, limbs as L, lods, rig as G
from bake_volume import planes, occlusion, iou, u8

LUM = np.array([0.2126, 0.7152, 0.0722])


def joined(groups):
    ids, ch, uv, T, o = [], [], [], [], 0
    for c, i, q, t in groups:
        ids.append(i); ch.append(np.full(len(i), c)); uv.append(q); T.append(t + o); o += len(i)
    return np.concatenate(ids), np.concatenate(ch), np.concatenate(uv), np.concatenate(T)


def lab(c): return sheets.lab_of(np.asarray(c, np.float32).reshape(-1, 1, 3)).reshape(np.shape(c))


def hexs(c): return int(sum(int(v) << s for v, s in zip(u8(np.asarray(c)), (16, 8, 0))))


def albedo(b, C, P, N, part):
    """Holds back vivid dyes and keeps cloth inside the reflectance of real fabric."""
    lin = np.clip(C[:, :3], 0, 1) ** 2.2
    g = lin @ LUM
    # Hold back the most vivid dyes; skin keeps its colour.
    hi, lo = lin.max(1), lin.min(1); sat = (hi - lo) / np.maximum(hi, 1e-4)
    skin = (lin[:, 0] > lin[:, 1]) & (lin[:, 1] > lin[:, 2]) & (sat < 0.8)
    k = np.where(skin, 0.97, 0.9)[:, None]
    lin = np.maximum(g[:, None] + (lin - g[:, None]) * k, 0)
    # White cloth reflects about 0.75; black cloth about 0.03.
    g = lin @ LUM
    over = np.maximum(g - 0.55, 0)
    g2 = np.minimum(g, 0.55) + over / (1 + over * 2.0)
    lin = lin * (g2 / np.maximum(g, 1e-5))[:, None]
    lin = 0.018 + lin * 0.982
    return np.clip(lin, 0, 1) ** (1 / 2.2)


def finish(b, C, P, N, part):
    """Albedo, with a mask of the top garment written into the last channel."""
    a = part > 0
    pack = 0.0
    if a.any() and b.plain > 0.9:
        q = lab(np.clip(C[a, :3], 0, 1)); d1, d2 = sheets.cdist(q, b.top_lab), sheets.cdist(q, b.skin_lab)
        along = np.zeros(a.sum()); A = P[a]
        for i, k in enumerate(B.SIDES):
            m = part[a] == i + 1; c = b.chain(k)
            e0, t0 = B.seg_dist(A[m], c[0], c[1]); e1, t1 = B.seg_dist(A[m], c[1], c[3])
            along[m] = np.where(e0 < e1, t0 * 0.5, 0.5 + t1 * 0.75)
        want = np.where((along < b.sleeve_len)[:, None], b.top_c, b.skin_c)
        odd = G.ss(16, 30, np.minimum(d1, d2)) * (np.abs(along - b.sleeve_len) > 0.06)
        C[a, :3] = C[a, :3] * (1 - odd[:, None]) + want * odd[:, None]
    if a.any():
        A = P[a]; along = np.zeros(a.sum()); across = np.zeros(a.sum())
        for i, k in enumerate(B.SIDES):
            m = part[a] == i + 1; c = b.chain(k)
            e0, t0 = B.seg_dist(A[m], c[0], c[1]); e1, t1 = B.seg_dist(A[m], c[1], c[3])
            along[m] = np.where(e0 < e1, t0 * 0.5, 0.5 + t1 * 0.75)
            d = (c[2] - c[1]) / max(np.linalg.norm(c[2] - c[1]), 1e-6); r = A[m] - c[2]
            along[m] = np.where(r @ d > 0, 1.0 + (r @ d) / (0.16 * b.k), along[m])
            across[m] = r[:, 2] / b.k
        Ca = C[a, :3]
        hand = G.ss(0.97, 1.06, along)[:, None]
        # Faint lines between the fingers.
        lines = 0.9 + 0.1 * np.cos(across / 0.019 * 2 * np.pi) * G.ss(1.5, 1.65, along)
        palm = b.hand_c * (lines * (1 - 0.08 * G.ss(1.6, 2.0, along)))[:, None]
        Ca = Ca * (1 - hand) + palm * hand
        if b.bare:
            fore = ((G.ss(b.sleeve_len + 0.03, b.sleeve_len + 0.1, along) if b.sleeve_len > 0.1 else 1.0) * (1 - hand[:, 0]))[:, None]
            q = lab(np.clip(Ca, 0, 1)); odd = (0.35 + 0.6 * G.ss(8, 20, sheets.cdist(q, lab(b.hand_c))))[:, None] * fore
            Ca = Ca * (1 - odd) + b.hand_c * odd
        C[a, :3] = Ca
    if b.bag == 'backpack':
        # Give the pack one clean colour all round, keeping the folds of the photograph.
        rr = lods.rows(P[:, 1]); back = b.zf[rr] - np.minimum(b.exp_d[rr], 0.21 * b.k)
        band = (part == 0) * G.ss(b.hipy + 0.02, b.hipy + 0.08, P[:, 1]) * G.ss(b.shy + 0.04, b.shy - 0.02, P[:, 1])
        w = G.ss(0.0, -0.04, P[:, 2] - back) * band
        pack = G.ss(0.02, -0.01, P[:, 2] - back) * band
        q = lab(np.clip(C[:, :3], 0, 1)); g = C[:, :3] @ LUM
        for col, k in ((b.bag_c, w), (b.top_c, band * (1 - w) * G.ss(0.3, -0.1, N[:, 2]))):
            gb = max(float(col @ LUM), 0.05)
            near = G.ss(22, 10, sheets.cdist(q, lab(col)))
            clean = col * np.clip(1 + 0.4 * (g / gb - 1) * near, 0.75, 1.25)[:, None]
            k = (k * (1 - 0.85 * near))[:, None]
            C[:, :3] = C[:, :3] * (1 - k) + clean * k
    if b.hem and sheets.cdist(b.bot_lab, b.skin_lab) > 14:
        # Hands that rested on the skirt leave skin behind on it.
        wr = max(b.seen[k][2][1] for k in B.SIDES)
        zone = (part == 0) * G.ss(b.hem + 0.01, b.hem + 0.04, P[:, 1]) * G.ss(wr + 0.08, wr + 0.02, P[:, 1]) * G.ss(0.08, 0.12, np.abs(P[:, 0] - b.cx_hip))
        if zone.any():
            q = lab(np.clip(C[:, :3], 0, 1))
            k = (zone * G.ss(0, 8, sheets.cdist(q, b.bot_lab) - sheets.cdist(q, b.skin_lab)))[:, None]
            C[:, :3] = C[:, :3] * (1 - k) + b.bot_c * k
    q = lab(np.clip(C[:, :3], 0, 1))
    dt = sheets.cdist(q, b.top_lab)
    m = G.ss(20, 11, dt)
    for other in (b.skin_lab, b.bot_lab):
        if sheets.cdist(other, b.top_lab) > 8: m = m * G.ss(-2, 5, sheets.cdist(q, other) - dt)
    low = b.hem - 0.03 if b.hem and sheets.cdist(b.bot_lab, b.top_lab) < 12 else b.hipy - 0.3
    m = m * G.ss(low, low + 0.04, P[:, 1]) * np.where(part == 0, G.ss(b.nose[1] - 0.1, b.nose[1] - 0.14, P[:, 1]), 1)
    C[:, 6] = m * (1 - pack)
    return albedo(b, C, P, N, part)


def level_views(views):
    """Matches the exposure of the four views of one sheet."""
    means = []
    for v, _, _ in views:
        m = v['A'] > 0.5; means.append(np.median((v['C'][m][:, :3] ** 2.2) @ LUM))
    ref = np.mean(means[:2])
    for (v, _, _), mu in zip(views, means):
        gain = float(np.clip((ref / max(mu, 1e-3)) ** 0.6, 0.85, 1.2))
        v['C'][..., :3] = np.clip((v['C'][..., :3] ** 2.2 * gain), 0, 1) ** (1 / 2.2)
        v['hi']['C'] = np.clip((v['hi']['C'] ** 2.2 * gain), 0, 1) ** (1 / 2.2)


def describe(b, srcs, rig, p):
    """Colours and cut of the outfit, for the stand-in drawn at a distance and for recolouring."""
    F = srcs[0]; Bk = next(s for s in srcs if s.yaw == 135)
    def grab(s, x, y0, y1, w=0.05):
        r0, r1 = B.row(y1), B.row(y0); c0, c1 = B.col(x - w), B.col(x + w)
        return s.Ct[r0:r1, c0:c1, :3].reshape(-1, 3)
    dom = lambda px: cv2.cvtColor(sheets.dominant(lab(px)).reshape(1, 1, 3).astype(np.float32), cv2.COLOR_Lab2RGB).ravel()
    mid = (b.hipy + b.shy) / 2
    top = dom(np.concatenate([grab(F, b.cx_sh, mid - 0.08, b.shy - 0.12, 0.1)] + ([] if b.bag else [grab(Bk, -b.cx_sh, mid - 0.08, b.shy - 0.1, 0.1)])))
    lx = b.J['knL'][0]
    bot = dom(grab(F, b.J['hipL'][0] * 0.8 + lx * 0.2 if not b.hem else b.cx_hip, b.hipy - 0.17, b.hipy - 0.07, 0.04))
    skin = np.median(grab(F, b.nose[0], b.nose[1] - 0.03, b.nose[1] + 0.01, 0.035), 0)
    hair = np.median(grab(Bk, -b.nose[0], b.nose[1] - 0.02, b.nose[1] + 0.08, 0.04), 0)
    shoe = np.median(grab(F, b.J['anL'][0], 0.02, 0.06, 0.03), 0)
    bag = dom(grab(Bk, -b.cx_sh, mid - 0.05, b.shy - 0.15, 0.08)) if b.bag else top
    ls = lab(skin)
    def is_skin(c, ref):
        q = lab(c); return sheets.cdist(q, ls) < sheets.cdist(q, lab(ref))
    # Where cloth ends on the arm and the leg.
    c = b.seen['L']; t = np.linspace(0.15, 1.95, 19)
    pts = np.array([c[int(q)] + (c[int(q) + 1] - c[int(q)]) * (q % 1) for q in t])
    ac = S.samp(F.Ca, *S.to_px(pts[:, 0], pts[:, 1]))[:, :3]
    sleeve = 0.33
    if sheets.cdist(lab(top), ls) > 8:
        sk = is_skin(ac, top); sleeve = 1.0
        for i in range(len(t) - 2):
            if sk[i:i + 3].all(): sleeve = t[i] / 2; break
    ys = np.linspace(b.hipy - 0.1, 0.14, 24)
    xs = np.interp(ys, [b.J['anL'][1], b.J['knL'][1], b.J['hipL'][1]], [b.J['anL'][0], lx, b.J['hipL'][0]])
    lc = S.samp(F.Ct, *S.to_px(xs, ys))[:, :3]
    legs = 1.0
    if sheets.cdist(lab(bot), ls) > 8:
        sk = is_skin(lc, bot)
        for i in range(len(ys) - 2):
            if sk[i:i + 3].all(): legs = float(np.clip((b.hipy - ys[i]) / (b.hipy - 0.08), 0, 1)); break
    if b.hem: legs = float(np.clip((b.hipy - b.hem) / (b.hipy - 0.08), 0, 1))
    # How plain the top is: only plain tops take another dye.
    px = lab(grab(F, b.cx_sh, mid - 0.08, b.shy - 0.12, 0.1))
    plain = float((sheets.cdist(px, lab(top)) < 14).mean())
    b.top_lab, b.skin_lab, b.bot_lab = lab(top), ls, lab(bot)
    b.top_c, b.bag_c, b.skin_c, b.bot_c = np.asarray(top), np.asarray(bag), np.asarray(skin), np.asarray(bot)
    b.sleeve_len, b.plain = (1.2 if sleeve >= 1 else sleeve), plain
    b.bare = sheets.cdist(lab(top), ls) > 8 and sleeve < 0.9
    # Skin of the forearms, which is often lighter or darker than the face.
    fore = ac[13:18]
    fc = np.median(fore, 0)
    b.hand_c = 0.6 * fc + 0.4 * b.skin_c if b.bare and sheets.cdist(lab(fc), ls) < 22 else b.skin_c
    return dict(top=hexs(top), bottom=hexs(bot), skin=hexs(skin), hair=hexs(hair), shoe=hexs(shoe), bag=hexs(bag),
                sleeve=round(float(sleeve), 2), legs=round(legs, 2), plain=round(plain, 2),
                _top=[round(float(q), 4) for q in (albedo(b, np.asarray(top)[None], None, None, None)[0] ** 2.2)])


def one(job):
    p, views, opt = job
    cf = os.path.join(opt['cache'], p['id'] + '.pkl') if opt['cache'] else None
    if cf and os.path.exists(cf): return p['id'], pickle.load(open(cf, 'rb'))
    try:
        ex = p.get('extras', [])
        level_views(views)
        b = B.Body([B.View(v, q, y) for v, q, y in views], 'watch', p['sex'], 'backpack' if 'pack' in ex else None, 'skirt' in ex)
        L.arrange(b)
        b.field(0.010)
        hv, hT = B.surface_nets(b.vol, b.lo, b.vox)
        hv = R.smooth(hv, hT, 8)
        av, aT, ap = L.build(b, 14)
        v, T = R.simplify(hv, hT, opt['tris'][0] - len(aT))
        part = np.r_[np.zeros(len(v), int), ap]
        T = np.vstack([T, aT + len(v)]); v = np.vstack([v, av])
        n = R.normals(v, T)
        # Shade with the normals of the dense surface, which stay even across long triangles.
        hn = R.smooth(R.normals(hv, hT), hT, 3, 0.5, 0.0)
        near = cKDTree(hv).query(v[:len(v) - len(av)])[1]
        n[:len(near)] = hn[near] / np.maximum(np.linalg.norm(hn[near], axis=1, keepdims=True), 1e-9)
        srcs = S.build_sources(b, v, T, part)
        rig = G.Rig(b, v, part)
        info = describe(b, srcs, rig, p)
        ch = S.bake(b, v, T, n, part, opt['tpm'], light=finish, srcs=srcs)
        fit = {str(x.yaw): round(iou(b, v, T, x), 3) for x in b.views if x.yaw <= 90}
        ids, cid, uv, T2 = joined([(i, c[1], c[2], c[3]) for i, c in enumerate(ch)])
        T2 = rig.unbridge(v[ids], T2, part[ids])
        mid = R.reduce(v[ids], T2, opt['tris'][1], 1.0)
        imgs = [c[4] for c in ch]

        far = lods.shell(b, hv, hT, opt['tris'][2], 0)
        far = (far[0], rig.unbridge(*far), far[2])
        fn = R.normals(far[0], far[1])
        C = lods.charts(b, *far, opt['far'])
        lods.paint(b, srcs, far[0], fn, C, finish)
        i2, c2, u2, t2 = joined([(i, c['ids'], c['uv'], c['T']) for i, c in enumerate(C)])

        out = dict(V=[], N=[], K=[], A=[])
        for (a, t, q), nn in (((v, T, part), n), (far, fn)):
            Q, M, K = rig(a, nn, t, q)
            ao = occlusion(b, a, nn)
            ao = np.where(a[:, 1] > b.shy, np.maximum(ao, 0.8), ao)
            # Arms shade the flank they hang beside.
            for k in B.SIDES:
                d = B.chain_dist(a, b.chain(k)[0:3])
                ao = ao * np.where(q == 0, 0.82 + 0.18 * G.ss(0.04, 0.11, d), 1)
            ao = np.where(q > 0, np.maximum(ao, 0.8), ao)
            out['V'].append(Q); out['N'].append(M); out['K'].append(K); out['A'].append(ao)
        I = np.concatenate([ids, i2 + len(v)])
        res = {k: np.concatenate(out[k])[I] for k in out}
        res.update(cid=np.concatenate([cid, c2 + len(imgs)]), uv=np.concatenate([uv, u2]), levels=[T2, mid, t2 + len(ids)],
                   imgs=[u8(c[..., [0, 1, 2, 6]]) for c in imgs + [c['img'] for c in C]], fit=fit,
                   info=dict(info, height=round(rig.height, 3), shoulder=round(rig.shoulder, 3), hem=round(rig.hem, 3)))
        if cf: pickle.dump(res, open(cf, 'wb'))
        return p['id'], res
    except Exception:
        print('skip', p['id']); traceback.print_exc()
        return p['id'], None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('--only'); ap.add_argument('--drop', default='')
    ap.add_argument('--tris', default='3600,1300,400'); ap.add_argument('--tpm', type=float, default=180); ap.add_argument('--far', type=float, default=60)
    ap.add_argument('--min-fit', type=float, default=0.65)
    ap.add_argument('--poses', default='/tmp/pedfit-pose.json'); ap.add_argument('--cache'); ap.add_argument('--jobs', type=int, default=5)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    if a.cache: os.makedirs(a.cache, exist_ok=True)
    loaded = [q for d in a.src.split(',') for q in sheets.load(d, a.poses, a.only.split(',') if a.only else None) if q[0]['id'] not in a.drop.split(',')]
    opt = dict(tris=[int(t) for t in a.tris.split(',')], tpm=a.tpm, far=a.far, cache=a.cache)
    with Pool(a.jobs) as pool: res = dict(pool.imap(one, [(p, vs, opt) for p, vs in loaded]))
    keep = []
    for p, _ in loaded:
        r = res[p['id']]
        if r and r['fit']['0'] >= a.min_fit: keep.append(p)
        else: print('dropped', p['id'], r and r['fit'])
    imgs = [c for p in keep for c in res[p['id']]['imgs']]
    sizes = [(c.shape[1], c.shape[0]) for c in imgs]
    area = sum(w * h for w, h in sizes); AW = 4096 if area > 2048 * 3000 else 2048 if area > 1024 * 1024 else 1024
    pos, AH = S.pack(sizes, AW); AH = -(-AH // 16) * 16
    atlas = np.zeros((AH, AW, 4), np.uint8)
    for c, (x, y) in zip(imgs, pos): atlas[y:y + c.shape[0], x:x + c.shape[1]] = c
    P, UV, idx, N8, K8, who = [], [], [], [], [], []
    vo = io = ci = 0
    for p in keep:
        m = res[p['id']]; ps = np.array(pos[ci:ci + len(m['imgs'])]); ci += len(ps)
        P.append(np.round(m['V'] * 2000)); UV.append(np.round((m['uv'] + ps[m['cid']] + 0.5) * 4))
        N8.append(np.c_[np.round(m['N'] * 127), np.round(m['A'] * 127)])
        K8.append(np.c_[m['K'][:, :2], np.round(m['K'][:, 2] * 255)])
        spans = []
        for t in m['levels']: idx.append(t.reshape(-1, 1)); spans.append([io, t.size]); io += t.size
        info = dict(m['info']); tl = info.pop('_top')
        who.append(dict(id=p['id'], sex=p['sex'], group=p['group'], kind=p['kind'], extras=p.get('extras', []), h=p['h'],
                        v=[vo, len(m['V'])], lods=spans, fit=m['fit'], topLin=tl, **info))
        vo += len(m['V'])
    raw = planes(np.concatenate(P)) + planes(np.concatenate(UV)) + planes(np.concatenate(idx)) + np.concatenate(N8).astype('i1').T.tobytes() + np.concatenate(K8).astype('u1').T.tobytes()
    z = zlib.compressobj(9, zlib.DEFLATED, -15)
    open(os.path.join(a.out, 'pedfit.bin'), 'wb').write(z.compress(raw) + z.flush())
    col = atlas[..., :3].astype(np.float32)
    col = np.clip(col + 0.25 * (col - cv2.GaussianBlur(col, (0, 0), 1.0)), 0, 255).astype(np.uint8)
    Image.fromarray(col).save(os.path.join(a.out, 'pedfit.webp'), quality=90, method=5)
    mask = cv2.resize(atlas[..., 3], (AW // 2, AH // 2), interpolation=cv2.INTER_AREA)
    Image.fromarray(mask).save(os.path.join(a.out, 'mask.webp'), quality=70, method=5)
    tris = [max(q['lods'][i][1] // 3 for q in who) for i in range(3)]
    json.dump(dict(v=1, size=[AW, AH], vertices=vo, indices=io, tris=tris, people=who), open(os.path.join(a.out, 'pedfit.json'), 'w'), separators=(',', ':'))
    print(len(who), 'bodies, atlas', AW, AH, f'{area / (AW * AH):.0%} filled,', {k: round(float(np.mean([q['fit'][k] for q in who])), 3) for k in ('0', '45', '90')}, 'tris', tris)


if __name__ == '__main__':
    main()
