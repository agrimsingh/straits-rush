"""Poses the fitted bodies and writes the set the promenade layer reads.

python3 tools/characters/it/promenade/fit/bake.py <cache dir> <out dir> [--max 40]

bodies.bin (raw deflate) holds, per posed body, int16 positions (2 mm), int8 normals and occlusion, and int8 motion weights.
topo.bin holds what every pose of one person shares: int16 uvs (quarter texels) and int16 indices.
"""
import argparse, glob, json, os, pickle, sys, zlib
import numpy as np, cv2
from PIL import Image

sys.dont_write_bytecode = True
import sheets  # noqa: F401
import raster3d as R, skin3d as S, poses

# Each person takes one pose from each group, so every group has many faces.
GROUPS = [['photo', 'photo1', 'photo', 'photo1'], ['pose', 'selfie', 'pose'], ['lean', 'rail', 'lean', 'rail'], ['talk', 'listen', 'talk', 'listen'], ['gaze', 'phone', 'gaze', 'listen', 'phone']]
BAGS = [None, 'pack', 'cross', None, None, 'cross', 'pack', None]


def deflate(b):
    z = zlib.compressobj(9, zlib.DEFLATED, -15); return z.compress(b) + z.flush()


def planar(a):
    """int16 columns, delta coded along the rows, as byte planes."""
    d = np.diff(np.asarray(a, np.int64), axis=0, prepend=0).astype('<i2')
    return d.T.copy().view(np.uint8).reshape(-1, 2).T.tobytes()


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('--max', type=int, default=40)
    ap.add_argument('--all', action='store_true', help='every pose for every person, for previews')
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    files = sorted(glob.glob(os.path.join(a.src, '*.pkl')), key=lambda f: (not os.path.basename(f).startswith('prom'), f))
    F = [pickle.load(open(f, 'rb')) for f in files]
    F = [f for f in F if f['fit']['0'] > 0.7 and f['fit'].get('45', 1) > 0.55][:a.max]

    # Swatches for props.
    sw = {}
    def swatch(c):
        key = 'glow' if isinstance(c, str) else tuple(int(q * 255) for q in c)
        if key not in sw: sw[key] = len(sw)
        return sw[key]
    swatch('glow')

    people = []
    for j, f in enumerate(F):
        r = np.random.default_rng(zlib.crc32(f['p']['id'].encode()))
        o, e, _ = f['shells'][0]
        rig = poses.Rig(f['sk'], f['V'][o:e], f['part'][o:e])
        rig.V, rig.part = f['V'], f['part']
        bag = poses.carry(rig, BAGS[j % len(BAGS)], r)
        names = [g for grp in GROUPS for g in dict.fromkeys(grp)] if a.all else [grp[(j + gi * 2) % len(grp)] for gi, grp in enumerate(GROUPS)]
        if f['p'].get('senior') and not a.all: names = ['photo', 'listen', 'rail', 'talk', 'gaze']
        names = names + ['walkphone' if j % 5 == 3 else 'walk']
        for nm in names:
            P = poses.spec(nm, r, rig)
            Q, W, sk, props = poses.apply(rig, P, bag)
            N = np.concatenate([R.normals(Q[s0:s1], t) for s0, s1, t in f['shells']])
            ids = f['ids']
            V, Nn, AO, WW = [Q[ids]], [N[ids]], [f['ao'][ids]], [W[ids]]
            extra, lv = [], [l.copy() for l in f['levels']]
            base = len(ids)
            for pi, (pv, pt, col, w) in enumerate(props):
                V.append(pv); Nn.append(R.normals(pv, pt)); AO.append(np.full(len(pv), -1.0 if isinstance(col, str) else 1.0)); WW.append(np.tile(w, (len(pv), 1)))
                extra.append(np.full(len(pv), swatch(col)))
                # The far level keeps phones and the main body of a bag.
                far = len(pt) <= 12 or pi == sum(1 for q in props if len(q[1]) <= 12)
                lv = [np.vstack([l, pt + base]) if (i < 2 or (i == 2 and far)) else l for i, l in enumerate(lv)]; base += len(pv)
            people.append(dict(f=j, name=nm, V=np.vstack(V), N=np.vstack(Nn), ao=np.concatenate(AO), W=np.vstack(WW), extra=np.concatenate(extra) if extra else np.zeros(0, int),
                               lv=lv, sk=sk, P=P))

    imgs = [c for f in F for c in f['imgs']]
    tile = np.zeros((8 * 8, 8 * 8, 3), np.uint8)
    for key, i in sw.items():
        tile[(i // 8) * 8:(i // 8) * 8 + 8, (i % 8) * 8:(i % 8) * 8 + 8] = (215, 225, 240) if key == 'glow' else key
    imgs.append(tile)
    sizes = [(c.shape[1], c.shape[0]) for c in imgs]
    area = sum(w * h for w, h in sizes); AW = 2048 if area > 1024 * 1024 else 1024
    pos, AH = S.pack(sizes, AW); AH = -(-AH // 16) * 16
    atlas = np.zeros((AH, AW, 3), np.uint8)
    for c, (x, y) in zip(imgs, pos): atlas[y:y + c.shape[0], x:x + c.shape[1]] = c
    tx, ty = pos[-1]

    r3 = lambda q: [round(float(c), 3) for c in q]
    geo, topo, blocks, man, off = [], [], [], [], 0
    uv0 = {}
    for j, f in enumerate(F):
        ps = np.array(pos[off:off + len(f['imgs'])]); off += len(f['imgs'])
        uv0[j] = f['uv'] + ps[f['cid']] + 0.5
    vo = io = to = 0
    shared = {}
    for q in people:
        f = F[q['f']]
        ex = np.c_[tx + (q['extra'] % 8) * 8 + 4, ty + (q['extra'] // 8) * 8 + 4]
        uv = np.round(np.vstack([uv0[q['f']], ex]) * 4).astype(np.int64)
        idx = np.concatenate([l.reshape(-1) for l in q['lv']])
        key = (q['f'], uv.tobytes(), idx.tobytes())
        if key not in shared:
            shared[key] = (to, io); topo.append((planar(uv), planar(idx[:, None]))); blocks.append([len(uv), int(idx.size)]); to += len(uv); io += idx.size
        t0, i0 = shared[key]
        spans, c = [], i0
        for l in q['lv']: spans.append([c, l.size]); c += l.size
        geo.append((planar(np.round(q['V'] * 500)), np.round(np.c_[q['N'], q['ao']] * 127).astype('i1').T.tobytes(), np.round(q['W'] * 127).astype('i1').T.tobytes()))
        P, sk = q['P'], q['sk']
        man.append(dict(person=f['p']['id'], sex=f['p']['sex'], senior=bool(f['p'].get('senior')), pose=q['name'], h=round(f['sk']['h'], 3), v=[vo, len(uv)], t=t0, lods=spans,
                        neck=r3(sk['neck']), sh=[r3(s) for s in sk['sh']], hip=r3(sk['pelvis']), look=P['look'], sway=P['sway']))
        vo += len(uv)
    open(os.path.join(a.out, 'bodies.bin'), 'wb').write(deflate(b''.join(g[0] + g[1] + g[2] for g in geo)))
    open(os.path.join(a.out, 'topo.bin'), 'wb').write(deflate(b''.join(t[0] + t[1] for t in topo)))
    col = atlas.astype(np.float32)
    atlas = np.clip(col + 0.25 * (col - cv2.GaussianBlur(col, (0, 0), 1.0)), 0, 255).astype(np.uint8)
    Image.fromarray(atlas).save(os.path.join(a.out, 'bodies.webp'), quality=90, method=5)
    json.dump(dict(v=1, size=[AW, AH], rail=dict(h=poses.RAIL, reach=poses.REACH), blocks=blocks, bodies=man), open(os.path.join(a.out, 'bodies.json'), 'w'), separators=(',', ':'))
    print(len(F), 'people,', len(man), 'bodies, atlas', AW, AH, 'verts', vo, 'tris', [round(np.mean([m['lods'][i][1] / 3 for m in man])) for i in range(4)],
          'max', [max(m['lods'][i][1] // 3 for m in man) for i in range(4)], {k: os.path.getsize(os.path.join(a.out, k)) // 1024 for k in os.listdir(a.out)})


if __name__ == '__main__':
    main()
