"""Poses the fitted bodies that rest on grass and writes the set src/characters/it/parks reads.

python3 tools/characters/it/parks/build.py <fit dir> <picnic.jpg> <out dir>

The binary layout is the one tools/characters/it/promenade/fit/bake.py writes. Motion weights hold a channel and a weight.
"""
import argparse, glob, json, os, pickle, zlib
import numpy as np, cv2
from PIL import Image
import shared  # noqa: F401
import raster3d as R, skin3d as S
from bake import deflate, planar
import leisure as Lz, props as Pr

GROUND = ['cross:chat', 'knees:rest', 'cross:eat', 'recline', 'cross:phone', 'knees:chat', 'side:chat', 'lie', 'cross:rest', 'knees:phone', 'recline:chat', 'lie:phone', 'knees:drink', 'cross:drink', 'side:drink', 'side:rest']
def plan(j, senior):
    g = [GROUND[j % len(GROUND)], GROUND[(j + 6) % len(GROUND)]]
    return ['cross:rest'] if senior else g + [GROUND[(j + 11) % len(GROUND)]]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('picnic'); ap.add_argument('out')
    ap.add_argument('--drop', default='')
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    F = [pickle.load(open(f, 'rb')) for f in sorted(glob.glob(os.path.join(a.src, '*.pkl')))]
    F = [f for f in F if f['fit']['0'] > 0.7 and f['fit'].get('45', 1) > 0.55 and f['p']['id'] not in a.drop.split(',') and f['p']['role'] == 'rest']

    sw = {}
    def swatch(c):
        key = tuple(int(q * 255) for q in c)
        return sw.setdefault(key, len(sw))

    items = []
    r3 = lambda q: [round(float(c), 3) for c in q]
    bodies = [Lz.Body(f) for f in F]
    for j, b in enumerate(bodies):
        f, p = b.f, b.f['p']
        for nm in plan(j, p.get('senior')):
            P = Lz.spec(nm, np.random.default_rng(zlib.crc32((p['id'] + nm).encode())), b)
            Q, ch, w, sk, props = b.pose(P)
            N = np.concatenate([R.normals(Q[s0:s1], t) for s0, s1, t in f['shells']])
            ids = f['ids']
            # Contact with the ground darkens what rests on it.
            ao = f['ao'] * (0.62 + 0.38 * np.clip(Q[:, 1] / 0.35, 0, 1))
            V, NN, AO, C, W = [Q[ids]], [N[ids]], [ao[ids]], [ch[ids]], [w[ids]]
            extra, lv, at = [], [l.copy() for l in f['levels']], len(ids)
            for pv, pt, col, c in props:
                V.append(pv); NN.append(R.normals(pv, pt)); AO.append(np.ones(len(pv))); C.append(np.full(len(pv), c)); W.append(np.ones(len(pv)))
                extra.append(np.full(len(pv), swatch(col)))
                lv = [np.vstack([l, pt + at]) if i < 2 else l for i, l in enumerate(lv)]; at += len(pv)
            core = Q[:f['shells'][0][1]]
            lo, hi = core.min(0), core.max(0)
            man = dict(person=p['id'], sex=p['sex'], senior=bool(p.get('senior')), role=p['role'], pose=nm, act=Lz.ACTS.index(P['act']), h=round(float(hi[1]), 3),
                       neck=r3(sk['neck']), hip=r3(sk['pelvis']), sh=[r3(q) for q in sk['sh']], el=[r3(q) for q in sk['el']], knee=r3((sk['knee'][0] + sk['knee'][1]) / 2),
                       move=[round(float(m), 2) for m in P['move']], look=round(float(P['look']), 2), sway=round(float(P['sway']), 2),
                       box=[round(float(v), 2) for v in (lo[0], lo[2], hi[0], hi[2])])
            items.append(dict(f=j, V=np.vstack(V), N=np.vstack(NN), ao=np.concatenate(AO), ch=np.concatenate(C), w=np.concatenate(W),
                              extra=np.concatenate(extra) if extra else np.zeros(0, int), lv=lv, man=man))

    crops, kits = Pr.build(a.picnic)
    for name, kind, K in kits:
        V, NN, AO, U, W, near, far, at = [], [], [], [], [], [], [], 0
        for q in K.parts:
            V.append(q['V']); NN.append(q['N']); AO.append(q['ao']); W.append(np.full(len(q['V']), float(q.get('cloth', 0))))
            U.append(('img', q['col'][1], q['uv']) if q['uv'] is not None else ('sw', swatch(q['col']), len(q['V'])))
            if q['near']: near.append(q['T'] + at)
            if q['far']: far.append(q['T'] + at)
            at += len(q['V'])
        near = np.vstack(near); far = np.vstack(far) if far else near
        z = [0, 0, 0]
        man = dict(person=name, sex='', senior=False, role='prop', pose=kind, act=Lz.ACTS.index('prop'), h=0.3, neck=z, hip=z, sh=[z, z], el=[z, z], knee=z, move=[0, 0], look=0, sway=0, box=[-0.9, -0.4, 0.9, 0.2] if kind == 'seat' else [0, 0, 0, 0])
        items.append(dict(f=-1, V=np.vstack(V), N=np.vstack(NN), ao=np.concatenate(AO), ch=np.full(at, 4), w=np.concatenate(W), U=U, lv=[near, near, far, far], man=man))

    imgs = [c for b in bodies for c in b.f['imgs']]
    c0 = len(imgs)
    imgs += [cv2.copyMakeBorder(c, 4, 4, 4, 4, cv2.BORDER_REPLICATE) for c in crops]
    tile = np.zeros((128, 128, 3), np.uint8); assert len(sw) <= 256
    for key, i in sw.items(): tile[(i // 16) * 8:(i // 16) * 8 + 8, (i % 16) * 8:(i % 16) * 8 + 8] = key
    imgs.append(tile)
    sizes = [(c.shape[1], c.shape[0]) for c in imgs]
    AW = 2048
    pos, AH = S.pack(sizes, AW); AH = -(-AH // 16) * 16
    atlas = np.zeros((AH, AW, 3), np.uint8)
    for c, (x, y) in zip(imgs, pos): atlas[y:y + c.shape[0], x:x + c.shape[1]] = c
    tx, ty = pos[-1]
    swuv = lambda e: np.c_[tx + (np.asarray(e) % 16) * 8 + 4, ty + (np.asarray(e) // 16) * 8 + 4]
    uv0, off = [], 0
    for b in bodies:
        f = b.f; ps = np.array(pos[off:off + len(f['imgs'])]); off += len(f['imgs'])
        uv0.append(f['uv'] + ps[f['cid']] + 0.5)

    geo, topo, blocks, man, shared_ = [], [], [], [], {}
    vo = io = to = 0
    for q in items:
        if q['f'] >= 0: uv = np.vstack([uv0[q['f']], swuv(q['extra']).reshape(-1, 2)])
        else:
            parts = []
            for kind, i, d in q['U']:
                if kind == 'sw': parts.append(swuv(np.full(d, i)))
                else:
                    h, w = crops[i].shape[:2]; parts.append(np.array(pos[c0 + i]) + 4.5 + d * [w - 1, h - 1])
            uv = np.vstack(parts)
        uv = np.round(uv * 4).astype(np.int64)
        idx = np.concatenate([l.reshape(-1) for l in q['lv']])
        key = (q['f'], uv.tobytes(), idx.tobytes())
        if key not in shared_:
            shared_[key] = (to, io); topo.append(planar(uv) + planar(idx[:, None])); blocks.append([len(uv), int(idx.size)]); to += len(uv); io += idx.size
        t0, i0 = shared_[key]
        spans, c = [], i0
        for l in q['lv']: spans.append([c, l.size]); c += l.size
        n = len(uv)
        W = np.c_[q['ch'], np.round(q['w'] * 127), np.zeros((n, 2))].astype('i1')
        geo.append(planar(np.round(q['V'] * 500)) + np.round(np.c_[q['N'], q['ao']] * 127).astype('i1').T.tobytes() + W.T.tobytes())
        man.append(dict(q['man'], v=[vo, n], t=t0, lods=spans)); vo += n
    open(os.path.join(a.out, 'bodies.bin'), 'wb').write(deflate(b''.join(geo)))
    open(os.path.join(a.out, 'topo.bin'), 'wb').write(deflate(b''.join(topo)))
    col = atlas.astype(np.float32)
    atlas = np.clip(col + 0.25 * (col - cv2.GaussianBlur(col, (0, 0), 1.0)), 0, 255).astype(np.uint8)
    Image.fromarray(atlas).save(os.path.join(a.out, 'bodies.webp'), quality=88, method=5)
    out = dict(v=1, size=[AW, AH], seat=Pr.SEAT, cloth=Pr.TOP, apron=Pr.APRON, blocks=blocks, bodies=man)
    json.dump(out, open(os.path.join(a.out, 'bodies.json'), 'w'), separators=(',', ':'))
    ppl = [m for m in man if m['role'] != 'prop']
    print(len(F), 'people,', len(ppl), 'bodies, atlas', AW, AH, 'verts', vo, 'tris', [round(np.mean([m['lods'][i][1] / 3 for m in ppl])) for i in range(4)],
          {k: os.path.getsize(os.path.join(a.out, k)) // 1024 for k in os.listdir(a.out)})


if __name__ == '__main__':
    main()
