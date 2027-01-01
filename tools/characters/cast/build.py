"""blender -b --python tools/characters/cast/build.py -- <id> [<id> ...] [--out DIR] [--quick] [--bodies]"""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from lib import *
from body import *
from head import Head, to_game
from bake import Surf, Ctx, pack, Occluder, frames, encode, perturb, Atlas
import look, cloth, parts, groom, cast, bl

# budget: whole-character triangle ceiling; cards: triangles reserved for hair
LODS = {'hero': dict(S=2048, head=(56, 76, 6), q=0.5, budget=38000, cards=9000, segs=1.0, hand=1.0, eye=16, ear=(10, 14), wm=1.0),
        'near': dict(S=1024, head=(26, 34, 3), q=0.25, budget=7800, cards=1300, segs=0.6, hand=0.5, eye=10, ear=(6, 8), wm=1.7),
        'mid': dict(S=512, head=(12, 16, 2), q=0.12, budget=1950, cards=240, segs=0.45, hand=0.3, eye=6, ear=(4, 6), wm=2.8)}
QUICK = False
BODIES = False  # also write headless bodies for swapping in other heads


def log(*a):
    print('T', f'{time.time() - T0:6.1f}', *a, flush=True)


def head_maps(m, w, h):
    attr = np.c_[m.loc, m.nrm, m.feat]
    img, mask = raster(m.uv, m.tris, attr, w, h)
    return dilate(img, mask, 6)


def backface(m):
    b = Mesh(m.pos - m.nrm * 0.001, m.uv, m.tris[:, ::-1], m.mat, m.name, m.chart)
    b.nrm = -m.nrm; b.W = m.W; b.sway = m.sway; b.tint = m.tint; b.helper = m.helper
    return b


def gridW(fn, P, *a):
    return fn(P.reshape(-1, 3), *a).reshape(P.shape[:2] + (19,))


def assemble(S):
    rng = np.random.default_rng(S['seed'])
    body = Body(S.get('fem', 0), S.get('build', 0))
    H = Head(**S.get('face', {})).prepare()
    log('head sculpted')
    skin = hexc(S['skin']); hairc = hexc(cast.card_colour(S['hair'])[1])
    surfs = []
    pose = apose(0.6)
    top, bot = S['top'], S['bottom']
    tuck = top.get('tuck', False)
    hem = top.get('hem', 0.86)
    fr = 12 if QUICK else 30
    sk = bot.get('style') == 'skirt'
    if sk:
        tr = cloth.skirt(body, waist=bot.get('waist', 1.0), hem=bot.get('hem', 0.5), ease=bot.get('ease', 0.01), flare=bot.get('flare', 0.06), seed=S['seed'])
        cloth.drape_posed(tr, body, pose, frames=fr, grow=0.03, bend=1.0)
        bare = (0.9 - bot.get('hem', 0.5)) / LEGLEN - 0.22
    elif bot.get('style') == 'none':
        tr = None; bare = (0.9 - hem) / LEGLEN - 0.22
    else:
        ln = bot.get('length', 0.99)
        tr = cloth.trousers(body, waist=bot.get('waist', 1.0), length=ln, ease=bot.get('ease', 0.012), loose=bot.get('loose', 0.5), seed=S['seed'])
        cloth.drape_posed(tr, body, pose, frames=fr, grow=bot.get('grow', 0.04), bend=1.0)
        bare = ln - 0.12 if ln < 0.9 else None
    extra = []
    if not tuck and tr is not None:
        F = tr.faces(); extra = [(tr.posed, np.r_[F[:, [0, 1, 2]], F[:, [0, 2, 3]]])]
    sl = top.get('sleeve', 0.95)
    sh = cloth.shirt(body, hem=hem, sleeve=sl, ease=top.get('ease', 0.014), neck=top.get('neck', 0.03),
                     vneck=top.get('vneck', 0), tuck=tuck, flare=top.get('flare', 0), seed=S['seed'], hang_=top.get('hang', 0.4),
                     sl_ease=top.get('sl_ease', 1.0))
    cloth.drape_posed(sh, body, pose, extra, frames=fr + 5, grow=top.get('grow', 0.03), bend=top.get('bend', 1.5))
    if not tuck and tr is not None:
        cloth.layer_over(sh, tr, 0.018 if hem < 0.8 else 0.012)
        if hem < 0.8: cloth.hide_under(tr, sh)
    elif not tuck and hem < 0.85:
        ids = np.nonzero((sh.pos[:, 1] < 1.0) & (sh.arm == 0))[0]
        sh.W[ids] = w_skirt(sh.pos[ids]); cloth.smooth_w(sh, 4)
    log('cloth draped')
    ts = parts.garment_surfs(sh, parts.top_shader(top), S['seed'], top.get('folds', 1.0), rims={'sleeve': (1,), **({} if tuck else {'torso': (0,)})})
    if not tuck:
        t0 = ts[0]
        t0.lining = (0.45 if hem < 0.8 else 0.15, 0)
        if hem > 0.8 or top.get('sway'):
            t0.sway = sm(hem + 0.2, hem, t0.P[..., 1]) * top.get('sway', 0.35)
    for t in ts[1:]:
        if sl < 0.8: t.lining = (0.5, 1)
    surfs += ts
    if tr is not None:
        bs = parts.garment_surfs(tr, parts.bottom_shader(bot), S['seed'] + 10, bot.get('folds', 1.0), rims={'leg': (1,), 'skirt': (1,)})
        if sk:
            bs[0].lining = (0.5, 1); bs[0].sway = sm(0.8, bot.get('hem', 0.5), bs[0].P[..., 1]) * 0.3
        elif bare is not None:
            for b in bs[1:]: b.lining = (0.6, 1)
        if not tuck:
            bs[0].density = 0.4 if hem < 0.85 else 0.8
        surfs += bs
    if top.get('style') in ('shirt', 'polo'):
        surfs.append(parts.collar(sh, body, top))
        if top.get('placket'): surfs.append(parts.placket(sh, top))
    else:
        ring = sh.grid(sh.panels[0])[-1]; W = sh.W[sh.panels[0]['G'][-1]]
        out = norm((ring - [0, 0, 0.015]) * [1, 0, 1])
        surfs.append(parts.band('neckband', ring - [0, 0.01, 0] + out * 0.0015, np.array([0, 1.0, 0]), out, 0.014, W,
                                look.fabric(top['col'], 'knit', 0.9, 2), 0.003, lean=-0.3))
    if tuck and not top.get('nobelt'):
        surfs.append(parts.belt(tr, bot.get('belt', '#2a211c')))
    shoes = S['shoes']; opened = shoes.get('kind') in ('flat', 'sandal')
    lskin = look.limb_skin(skin, S['seed'])
    th = np.linspace(-np.pi, np.pi, 25)
    for s in (-1, 1):
        if opened: surfs += parts.open_shoe(s, shoes, skin)
        else: surfs.append(parts.shoe(s, shoes))
        t0_ = -0.06 if sl <= 0 else max(0.0, sl - 0.08)
        t = np.linspace(t0_, 1.03, max(8, int((1.1 - t0_) * 40)))
        P = body.arm(s, t[:, None], th[None], 0 if sl <= 0 else -0.008 * sm(sl + 0.02, sl - 0.06, t)[:, None])
        surfs.append(Surf(f'arm{s}', P, gridW(w_arm, P, s), lskin, 0, True, 1.0, chart='arm', share=s > 0))
        if bare is not None or opened:
            b0 = max(0.0, bare) if bare is not None else 0.85
            t = np.linspace(b0, 1.02, max(8, int((1.02 - b0) * 40)))
            P = body.leg(s, t[:, None], th[None], -0.012 * sm(b0 + 0.2, b0 + 0.05, t)[:, None])
            surfs.append(Surf(f'leg{s}', P, gridW(w_leg, P, s), lskin, 0, True, 0.9, chart='legskin', share=s > 0))
    if not S.get('noears'):
        # skin filling the gap between neck and neckline, kept inside the cloth
        th = np.linspace(-np.pi, np.pi, 33)
        yy = np.linspace(1.24 if sl <= 0 else 1.37, 1.49, 16 if sl <= 0 else 10)
        Y, T = np.meshgrid(yy, th, indexing='ij')
        P = body.torso(Y, T, -0.012 if sl > 0 else -0.004)
        if sl <= 0:
            # bare shoulders bridge the torso and the arms
            P[..., 0] *= 1 + 0.08 * g(Y, 1.38, 0.05)
        k = sm(1.43, 1.485, Y)[..., None]
        nk = 0.05 * H.neck
        P = mix(P, np.stack([nk * np.sin(T), Y, 0.012 - nk * np.cos(T)], -1), k)
        P[..., 1] = np.minimum(Y, 1.475)
        surfs.append(Surf('chest', P, gridW(w_head, P), lskin, 0, True, 0.5))
    gr = None
    if S.get('groom'):
        gs = S['groom']
        if gs['type'] == 'short': gr = groom.short(H, gs, rng)
        elif gs['type'] == 'long': gr = groom.long(H, body, gs, rng, groom.Envelope(sh.pos))
        else: gr = groom.tied(H, gs, rng)
        S['hairline'] = gr['line']; S.setdefault('fade', gs.get('fade', 0.0))
        if gs['type'] != 'short': S.setdefault('soft', 3)
        P = gr['shell']
        surfs.append(Surf('hairbase', P, np.broadcast_to(np.eye(19)[4], P.shape[:2] + (19,)).copy(), look.hair_base(hairc, S['seed']), 2, True, 0.8,
                          inside=groom.HC))
        if gr.get('long'):
            surfs.append(cast.hair_curtain(gr, hairc))
        if 'tie' in gr:
            surfs.append(cast.hair_core(gr, hairc))
        log('hair groomed')
    for fn in S.get('extra', []):
        surfs += fn(S, body, H, sh, tr, pose)
    for s in surfs:
        s.tint = {'collar': 3, 'neckband': 3, 'lanyard': 5, 'shoe': 0 if shoes.get('kind') == 'sandal' else 6}.get(
            s.chart, 5 if s.chart.startswith('scarf') else s.tint)
    return body, H, surfs, gr, pose


def surf_meshes(surfs, lod, q):
    meshes, lows = [], {}
    for s in surfs:
        if lod in getattr(s, 'skip_lods', ()): continue
        m = s.low(min(1, q * s.prio)); meshes.append(m)
        if getattr(s, 'two', False):
            if s.mat == 2: m.tris = np.concatenate([m.tris, m.tris[:, ::-1]])
            else: meshes.append(backface(m))
        ln = getattr(s, 'lining', None)
        if ln:
            frac, end = ln if isinstance(ln, tuple) else (ln, 1)
            meshes.append(s.lining_mesh(m, frac, end))
        if lod != 'mid': meshes += s.rim_meshes(m)
        if not s.share: lows[s.chart] = m
    return meshes, lows


def build(cid, out):
    S = dict(cast.CAST[cid])
    os.makedirs(out, exist_ok=True)
    bl.reset()
    body, H, surfs, gr, pose = assemble(S)
    skin = hexc(S['skin'])
    occ_p, occ_t, n0 = [], [], 0

    def addocc(m):
        nonlocal n0
        occ_p.append(skin_fn(m.pos, m.W, pose)); occ_t.append(m.tris + n0); n0 += len(m.pos)
    for s in surfs:
        addocc(s.low(0.5))
    hm = H.build(40, 56, 3); hm.W = w_head(hm.pos); addocc(hm)
    occ = Occluder(np.concatenate(occ_p), np.concatenate(occ_t))

    charts = {'head': (1.5, 1.3), 'eye': (0.12, 0.12), 'ear': (0.14, 0.1), 'hand': (0.3, 0.3)}
    for s in surfs:
        if not s.share:
            charts[s.chart] = (s.size[0] * s.density, s.size[1] * s.density)
    A = 1024 if QUICK else 2048
    rects = pack(charts, A)
    hi_head = H.build(110, 150, 8) if QUICK else H.build(150, 200, 10)
    _, _, hw, hh = rects['head']
    hmap = head_maps(hi_head, hw, hh)
    log('head rasterized')
    data = {}

    def ao_for(P, N, W, k=48):
        r, c = P.shape[:2]
        rr, cc = max(4, min(k, r // 4)), max(4, min(k, c // 4))
        p = resample(P, rr, cc).reshape(-1, 3); n = norm(resample(N, rr, cc).reshape(-1, 3))
        w = W(p) if callable(W) else resample(W, rr, cc).reshape(-1, 19)
        p, n = skin_fn(p, w, pose, n)
        a = occ.ao(p, n).reshape(rr, cc, 1)
        return resample(blur(a, 1), r, c)[..., 0]

    def uvg(w, h):
        return np.meshgrid((np.arange(h) + 0.5) / h, (np.arange(w) + 0.5) / w, indexing='ij')

    for s in surfs:
        if s.share: continue
        _, _, w, h = rects[s.chart]
        v, u = uvg(w, h)
        P = s.tex(s.P, v, u); N = norm(s.tex(s.N, v, u))
        o = s.shade(Ctx(u=u, v=v, P=P, N=N, size=s.size))
        o['ao'] = ao_for(P, N, s.tex(s.W, v, u)) if s.mat != 2 else np.full((h, w), 0.8)
        if s.mat == 0: o['ao'] = 0.5 + 0.5 * o['ao']
        data[s.chart] = (o, P, N, s)
    v, u = uvg(hw, hh)
    L = hmap[..., :3]; N = norm(hmap[..., 3:6]); P = to_game(L)
    o = look.face_skin(H, S)(Ctx(u=u, v=v, P=P, N=N, loc=L, feat=hmap[..., 6:9]))
    o['ao'] = 0.7 + 0.3 * ao_for(P, N, w_head, 64)
    data['head'] = (o, P, N, None)
    log('shaded')

    def flat(name, fn, size=(0.1, 0.1)):
        _, _, w, h = rects[name]; v, u = uvg(w, h)
        P = np.stack([u * size[0], v * size[1], 0 * u], -1)
        o = fn(Ctx(u=u, v=v, P=P, size=size)); o.setdefault('ao', 1.0)
        data[name] = (o, None, None, None)
    flat('eye', look.eye_tex(hexc(S.get('iris', '#3a2416'))))
    flat('ear', look.ear_skin(skin, S['seed']))
    flat('hand', look.hand_skin(skin, S['seed']), (0.15, 0.2))
    card = None
    if gr:
        key, cc = cast.card_colour(S['hair'])
        card = f'cards_{key}_{"l" if gr.get("long") else "s"}'
        if not os.path.exists(f'{out}/cards_o.png'):
            bl.save_img(f'{out}/.{cid}o.png', np.broadcast_to(np.array([0.85, 0.8, 0.0], np.float32), (8, 8, 3)).copy())
            os.replace(f'{out}/.{cid}o.png', f'{out}/cards_o.png')
        for px in (1024, 512):
            fn = f'{out}/{card}{px}.webp'
            if not os.path.exists(fn):
                tmp = f'{out}/.{cid}{px}.webp'
                bl.save_img(tmp, look.hair_card(hexc(cc), px, px, 7, bool(gr.get('long'))), 88)
                os.replace(tmp, fn)

    res = {}; hres = {}; bres = {}
    for lod, cfg in LODS.items():
        if QUICK and lod != 'hero': continue
        Sz = min(cfg['S'], A); f = A // Sz
        at = Atlas(Sz)
        meshes = []
        head = H.build(*cfg['head']); head.W = w_head(head.pos); head.tint = 1; meshes.append(head)
        if S.get('noears'):
            # drop the scalp hidden under the head covering
            L_ = head.loc
            vis = (L_[:, 2] > 20) & (np.hypot(L_[:, 0] / 64, (L_[:, 1] - 84) / 78) < 1)
            head.tris = head.tris[vis[head.tris].any(1)]
        if lod != 'mid': head.helper = H.lid_weights(head)
        lx, ly = np.abs(head.loc[:, 0]), head.loc[:, 1]
        head.aux = 40 + 150 * np.maximum(g(lx, 14, 8) * g(ly, 76, 8), g(lx, 31.5, 14) * g(ly, 113, 8) * 0.6) * (head.loc[:, 2] > 50)
        for sd in (-1, 1):
            e = H.eyeball(sd, cfg['eye']); e.W = rigid(e.pos, 4); meshes.append(e)
            if lod != 'mid': e.helper = (31 if sd < 0 else 32, 1.0)
            if not S.get('noears'):
                e = H.ear(sd, *cfg['ear']); e.W = rigid(e.pos, 4); e.tint = 1; e.aux = 220; meshes.append(e)
            for e in body.hand(sd, cfg['hand']):
                e.W = rigid(e.pos, 7 if sd < 0 else 10); e.normals(); e.tint = 1; e.aux = 60; meshes.append(e)
                if lod == 'mid': e.helper = None
        # fit the garments into what is left of the budget
        room = cfg['budget'] - sum(len(m.tris) for m in meshes) - (cfg['cards'] if gr else 0)
        q = cfg['q']
        for _ in range(8):
            sm_, lows = surf_meshes(surfs, lod, q)
            n = sum(len(m.tris) for m in sm_)
            if n <= room: break
            q *= max(0.6, np.sqrt(room / n) * 0.97)
        meshes += sm_
        if gr:
            segs = max(3, int(gr['segs'] * cfg['segs']))
            per = 2 * (segs - 1) * (2 if gr.get('long') else 1)
            hm_ = groom.hair_cards(gr, int(cfg['cards'] / per), segs, np.random.default_rng(1), cfg['wm'])
            J, Wt = with_helpers(hm_.W, hm_.helper)
            hres[lod] = chm.write_mesh(f'{out}/{cid}_hair_{lod}.bin', hm_.pos, hm_.nrm, hm_.uv, hm_.tris, J, Wt, 2, 2, hm_.sway, hm_.aux)
        down = lambda a: a if np.ndim(a) == 0 else (lambda b: b.reshape(b.shape[0] // f, f, b.shape[1] // f, f, *b.shape[2:]).mean((1, 3)))(np.asarray(a))
        for name, (o, P, N, s) in data.items():
            x, y, w, h = rects[name]
            col = down(np.broadcast_to(o['col'], (h, w, 3))); hgt = down(np.broadcast_to(o['h'], (h, w)))
            ao = down(np.broadcast_to(o['ao'], (h, w))); ro = down(np.broadcast_to(o['rough'], (h, w)))
            me = down(np.broadcast_to(o.get('metal', 0.0), (h, w))); mk_ = down(np.broadcast_to(o.get('mask', 1.0), (h, w)))
            hh_, ww_ = hgt.shape
            if P is None:
                gy, gx = np.gradient(hgt)
                nm = norm(np.stack([-gx / 0.0006 / f, gy / 0.0006 / f, np.ones_like(gx)], -1)) * 0.5 + 0.5
            else:
                Pd, Nd = down(P), norm(down(N))
                if s is None:
                    # the head keeps its smooth vertex normals; the map carries only fine relief
                    Nl = Nd; size = (0.4, 0.3)
                elif name not in lows:
                    nm = np.ones((hh_, ww_, 3)) * [0.5, 0.5, 1]
                else:
                    lp, lv, lu = lows[name].lowgrid
                    ln = lows[name].nrm.reshape(lp.shape)
                    v, u = uvg(ww_, hh_)
                    vv = np.interp(v, lv[:, 0], np.linspace(0, 1, len(lv))); uu = np.interp(u, lu[0], np.linspace(0, 1, lu.shape[1]))
                    Nl = norm(sample(ln, vv, uu)); size = s.size
                if s is None or name in lows:
                    T, Bv = frames(Pd, Nl)
                    Nh = perturb(Nd, T, Bv, hgt, size[0] / ww_, size[1] / hh_)
                    nm = encode(Nh, Nl, T, Bv)
            ao = 0.25 + 0.75 * ao
            col = col * (0.72 + 0.28 * ao)[..., None]
            at.put((x // f, y // f, ww_, hh_), col, nm, ao, ro, me, 1.0, pad=8 // f, mask=mk_)
        for m in meshes:
            if m.chart == 'head': m.pos = H.warp(m.pos)
        cat = lambda k: np.concatenate([getattr(m, k) for m in meshes])
        off = np.cumsum([0] + [len(m.pos) for m in meshes])
        uv = []
        for m in meshes:
            x, y, w, h = rects[m.chart]
            uv.append((np.array([x, y]) + np.clip(m.uv, 0.002, 0.998) * [w, h]) / A)
        jw = [with_helpers(m.W, m.helper) for m in meshes]
        J, Wt = np.concatenate([a for a, _ in jw]), np.concatenate([b for _, b in jw])
        per = lambda k: np.concatenate([np.broadcast_to(getattr(m, k), (len(m.pos),)) for m in meshes])
        tris = np.concatenate([m.tris + o for m, o in zip(meshes, off)])
        stem = f'{cid}_{lod}'
        n = chm.write_mesh(f'{out}/{stem}.bin', cat('pos'), cat('nrm'), np.concatenate(uv), tris, J, Wt, per('mat'), per('tint'), cat('sway'), per('aux'))
        bl.save_img(f'{out}/{stem}_a.webp', at.col, 86)
        bl.save_img(f'{out}/{stem}_n.webp', at.nrm, 85)
        orm = at.orm.reshape(Sz // 2, 2, Sz // 2, 2, 4).mean((1, 3))
        bl.save_img(f'{out}/{stem}_o.webp', orm, 82)
        res[lod] = n
        if BODIES:
            keep = [i for i, m in enumerate(meshes) if m.chart not in ('head', 'eye', 'ear', 'hairbase', 'curtain', 'core', 'glasses') and not m.chart.startswith('scarf')]
            sel = np.concatenate([np.arange(off[i], off[i + 1]) for i in keep])
            remap = np.full(off[-1], -1); remap[sel] = np.arange(len(sel))
            bt = remap[tris]; bt = bt[(bt >= 0).all(1)]
            bres[lod] = chm.write_mesh(f'{out}/{cid}_body_{lod}.bin', cat('pos')[sel], cat('nrm')[sel], np.concatenate(uv)[sel], bt, J[sel], Wt[sel],
                                       per('mat')[sel], per('tint')[sel], cat('sway')[sel], per('aux')[sel])
        log(lod, n, '+', hres.get(lod, 0), 'tris')
    json.dump(dict(body=res, hair=hres, headless=bres, card=card, pivots=H.pivots()), open(f'{out}/{cid}.json', 'w'))


skin_fn = skin
T0 = time.time()
if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    out = os.path.abspath('public/__cursor/assets/characters/cast')
    if '--bodies' in args:
        args.remove('--bodies'); BODIES = True
    if '--quick' in args:
        args.remove('--quick'); QUICK = True
    if '--out' in args:
        i = args.index('--out'); out = os.path.abspath(args[i + 1]); del args[i:i + 2]
    for cid in (list(cast.CAST) if args == ['all'] else args):
        build(cid, out)
