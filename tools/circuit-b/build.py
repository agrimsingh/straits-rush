"""Bake the circuit hardware and pack them for the game.

python tools/circuit-b/build.py SCANS WORK OUT [--only a,b] [--rebake]
Writes one archive, OUT/circuit-b3.pack.bin, to be served as /__cursor/assets/tracks/circuit-b3.pack.bin.
Needs bpy (Blender as a module) or `blender -b --python tools/circuit-b/build.py -- ...`, numpy, scipy, Pillow.
"""
import argparse, io, json, os, struct, sys, time, zlib
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import surf, bake, kit
from fetch_scans import SCANS
from model import ROLES

SIZE, PAD = 2048, 8


def pack(charts):
    """Bottom-left fill over a coarse occupancy grid, largest first."""
    G = 8; occ = np.zeros((SIZE // G, SIZE // G), bool); at = {}
    for c in sorted(charts, key=lambda c: -max(c.W, c.H) * min(c.W, c.H) ** .5):
        w, h = -(-(c.W + 2 * PAD) // G), -(-(c.H + 2 * PAD) // G)
        S = np.pad(occ.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        free = (S[h:, w:] - S[:-h, w:] - S[h:, :-w] + S[:-h, :-w]) == 0
        if not free.any(): raise SystemExit(f'atlas full at {c.name}')
        y, x = np.argwhere(free)[0]; occ[y:y + h, x:x + w] = True
        at[c.name] = (int(x) * G + PAD, int(y) * G + PAD)
    return at


def archive(files):
    """One .pack.bin in the layout of scripts/assets/pack.mjs, so hosting stores a single file."""
    recs = []
    for name, raw in files.items():
        z = None if name.endswith('.webp') else zlib.compress(raw, 9)[2:-4]
        recs.append((name, raw, z or raw, 1 if z else 0))
    base = 4096
    while True:
        at, entries = base, {}
        for name, raw, data, codec in recs:
            entries[name] = [at, len(data), len(raw), codec, zlib.crc32(raw)]
            at = (at + len(data) + 7) & ~7
        toc = json.dumps(dict(mount=None, mode='whole', entries=entries), separators=(',', ':')).encode()
        if 16 + len(toc) <= base: break
        base *= 2
    out = bytearray(at)
    out[:16 + len(toc)] = struct.pack('<4sHHII', b'SRPK', 1, 0, len(toc), len(toc)) + toc
    for name, _, data, _ in recs:
        o = entries[name][0]; out[o:o + len(data)] = data
    return bytes(out)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser(); ap.add_argument('scans'); ap.add_argument('work'); ap.add_argument('out')
    ap.add_argument('--only', default=''); ap.add_argument('--rebake', action='store_true'); ap.add_argument('--samples', type=int, default=32)
    A = ap.parse_args(argv); bake.SAMPLES = A.samples
    os.makedirs(A.work, exist_ok=True); os.makedirs(A.out, exist_ok=True)
    surf.load(A.scans)
    charts, models = kit.build()
    only = set(filter(None, A.only.split(',')))
    at = pack(charts.values())
    alb = np.zeros((SIZE, SIZE, 3), np.float32); dat = np.zeros_like(alb); msk = np.zeros_like(alb)
    dat[...] = (.5, .5, .7); msk[..., 1] = 1
    meta = {}
    for c in charts.values():
        f = os.path.join(A.work, c.name + '.npz')
        if A.rebake or c.name in only or not os.path.exists(f):
            t = time.time(); np.savez(f, **bake.capture(c)); print(f'{c.name}: {c.W}x{c.H} in {time.time() - t:.1f}s', flush=True)
        r = np.load(f); x, y = at[c.name]
        def put(dst, a):
            dst[y - PAD:y + c.H + PAD, x - PAD:x + c.W + PAD] = np.pad(a, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')
        put(alb, np.sqrt(np.clip(r['col'], 0, 1)))
        put(dat, np.dstack([np.clip(r['nrm'], -1, 1) * .5 + .5, r['rough']]))
        put(msk, np.dstack([r['mask'], r['ao'], np.zeros_like(r['ao'])]))
        meta[c.name] = [x / SIZE, y / SIZE, c.W / SIZE, c.H / SIZE, c.w, c.h]
    # Row 0 of each file is v = 0.
    img = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    def webp(a, q):
        b = io.BytesIO(); img(a).save(b, 'WEBP', quality=q, method=5); return b.getvalue()
    maps = {'boards.webp': webp(kit.prints(), 92), 'albedo.webp': webp(alb, 92), 'surface.webp': webp(dat, 92), 'mask.webp': webp(msk, 90)}
    img((alb * (.4 + .6 * msk[..., 1:2]))[::-1]).save(os.path.join(A.work, 'preview.jpg'), quality=88)

    # Meshes: per vertex x y z nx ny nz u v role ao, then indices.
    V, I, mm = [], [], {}
    for m in models.values():
        v0, i0 = len(V), len(I)
        for p, n, (u, v), ch, role, ao in m.v:
            X, Y, W, H = (0, 0, 1, 1) if ch == '@' else meta[ch][:4]
            V.append((*p, *n, X + u * W, Y + v * H, role, ao))
        I += [i for i in m.i]
        mm[m.name] = dict(v=v0, nv=len(m.v), i=i0, ni=len(m.i), size=list(m.size))
    mesh = struct.pack('<4sII', b'TPB1', len(V), len(I)) + np.asarray(V, '<f4').tobytes() + np.asarray(I, '<u4').tobytes()
    scans = {k: {q: s['rec'][q] for q in ('asset', 'url', 'license')} for k, s in surf.SC.items() if k in SCANS}
    size = len(mesh) + sum(map(len, maps.values()))
    man = json.dumps(dict(version=1, size=SIZE, bytes=size, roles=ROLES, charts=meta, models=mm, scans=scans)).encode()
    blob = archive({'props.json': man, 'meshes.bin': mesh, **maps})
    with open(os.path.join(A.out, 'circuit-b3.pack.bin'), 'wb') as f: f.write(blob)
    print(f'{len(charts)} charts, {len(models)} models, {len(blob) / 1e6:.2f} MB in one file')


main()
