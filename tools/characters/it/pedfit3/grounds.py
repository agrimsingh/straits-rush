"""Builds the measured ground for pedfit3 from what probe.mjs recorded.

python3 tools/characters/it/pedfit3/grounds.py PROBE_DIR PACK_DIR --kept KEPT_DIR [--show DIR]
KEPT_DIR holds grounds.json and grounds.bin from ../pedfit2/seats.py, whose seats and paving are carried over.
Writes grounds.json and grounds.bin (see src/characters/it/pedfit/grounds.ts and relief.ts).
"""
import argparse, json, os, re, subprocess, sys, zlib
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'pedfit2'))
sys.dont_write_bytecode = True
import seats as base  # noqa: E402

S, G = base.S, base.G
AREAS = json.loads(subprocess.check_output(['node', '-e', f"import('{HERE}/areas.mjs').then(m=>console.log(JSON.stringify(m.AREAS)))"]))
PARK, STOP, SOIL, FITTING, DECK, PATH, INSIDE, POND = 1, 2, 4, 8, 16, 32, 64, 128
AWAY = PARK | STOP | INSIDE | POND

# Per area: `paths` names the footpaths people gather along, within `reach` metres; `only(x, z)` bounds it;
# `sit` allows seats on ledges; `up` is how far above the mapped floor paving may lie; `clear` is the room kept around
# tables and other small things standing on it.
RULES = {
    'artscience': dict(reach=14, sit=True),
    'flyer': dict(only=lambda x, z: (x > 1055) & (z > -700) & (z < -645), reach=40),
    'jubilee': dict(reach=1e9),
    'waterfront': dict(paths='Fullerton Promenade', reach=22, only=lambda x, z: x > 100 + (-215 - z) * 0.2, sit=True),
    'clifford': dict(reach=12, clear=1.4, only=lambda x, z: (x > 50) | (z < -100), sit=True),
    'empress': dict(paths='Empress|Boat Quay|empress|r1246|r1270|r1835', reach=14, only=lambda x, z: x < -100, sit=True),
    'gallery': dict(only=lambda x, z: x > -185 + (-700 - z) * 0.55, reach=20, sit=True),
    'market': dict(paths='Market|Bonham|r3269', reach=10, only=lambda x, z: z > -300),
    'northboat': dict(paths='Boat Quay|Promenade', reach=10, sit=True),
    'robertson': dict(paths='Quay|Promenade', reach=10, sit=True),
    'espwest': dict(reach=14),
}
# Where feet follow the drawn ground, up to this z.
RELIEF = {'bayfront': 1e9, 'baysouth': 140}
SHUT, OUTSIDE = 255, 254


def load(d, a):
    x0, z0, x1, z1 = a['box']; W, D = round((x1 - x0) / S), round((z1 - z0) / S); n = W * D
    raw = open(os.path.join(d, a['id'] + '.bin'), 'rb').read()
    f = lambda k: np.frombuffer(raw, np.float32, n, k * n * 4).reshape(D, W).copy()
    u = lambda k: np.frombuffer(raw, np.uint8, n, n * (8 + k)).reshape(D, W).copy()
    return f(0), f(1), u(0).astype(int) - 1, u(1), u(2), json.load(open(os.path.join(d, a['id'] + '.json')))


def along(a, shape, paths, pat=None):
    """Distance in metres to the nearest footpath whose name matches."""
    I = Image.new('L', (shape[1], shape[0])); pen = ImageDraw.Draw(I); x0, z0 = a['box'][:2]
    for p in paths:
        if p['kind'] != 0 or (pat and not re.search(pat, p.get('name') or p.get('id') or '')): continue
        pen.line([((q[0] - x0) / S, (q[2] - z0) / S) for q in p['pts']], fill=255, width=2)
    m = np.asarray(I) > 0
    return ndi.distance_transform_edt(~m) * S if m.any() else np.full(shape, 1e9)


def grid_of(a, H, ok):
    x0, z0, x1, z1 = a['box']; w, d = round((x1 - x0) / G), round((z1 - z0) / G)
    out = np.full((d, w), np.nan, np.float32)
    for j in range(d):
        j0, j1 = int(j * G / S), int(np.ceil((j + 1) * G / S))
        if not ok[j0:j1].any(): continue
        for i in range(w):
            i0, i1 = int(i * G / S), int(np.ceil((i + 1) * G / S))
            if ok[j0:j1, i0:i1].mean() > 0.7: out[j, i] = np.median(H[j0:j1, i0:i1])
    return out


def allowed(a, H, U, paths):
    r = RULES[a['id']]; x0, z0 = a['box'][:2]
    ok = ((U & AWAY) == 0) & (along(a, H.shape, paths, r.get('paths')) <= r['reach'])
    if 'only' in r:
        zz, xx = np.mgrid[0:H.shape[0], 0:H.shape[1]]
        ok &= r['only'](x0 + (xx + .5) * S, z0 + (zz + .5) * S)
    return ok


def paving(a, H, R, C, F, U, top, ok):
    r = RULES[a['id']]
    soft = ndi.binary_closing((F & 128) > 0, iterations=3) | base.lawn(top) | ndi.binary_dilation(((F & 1) > 0) | ((U & SOIL) > 0), iterations=1)
    d = H - R
    if a.get('deck'): ok = ok & ((U & DECK) > 0) & (np.abs(d) < 0.3) & ((F & 36) == 0)
    else: ok = ok & np.isin(C, [0, 2, 3, 7]) & (d > -0.6) & (d < r.get('up', 1.0)) & ((F & 45) == 0) & ~soft
    ok &= ndi.maximum_filter(H, 5) - ndi.minimum_filter(H, 5) < 0.13
    if not a.get('deck'):
        # Keep a little way off tables, chairs and planters.
        up = ((d > 0.3) & (d < 1.6)) | ((F & 32) > 0)
        lab, n = ndi.label(ndi.binary_closing(up, iterations=2))
        if n:
            size = ndi.sum(up, lab, range(1, n + 1))
            small = np.isin(lab, 1 + np.nonzero(size * S * S < 12)[0])
            if small.any(): ok &= ndi.distance_transform_edt(~small) * S > r.get('clear', 0.6)
    lab, n = ndi.label(ok)
    if n:
        size = ndi.sum(ok, lab, range(1, n + 1))
        ok &= np.isin(lab, 1 + np.nonzero(size * S * S > 12)[0])
    return grid_of(a, H, ok)


def ledges(a, H, R, C, F, U, ok):
    """Seats on ledges that run on for a few metres beside open paving."""
    if not RULES[a['id']].get('sit'): return []
    near = ndi.binary_dilation(ok[::4, ::4], iterations=4).repeat(4, 0).repeat(4, 1)[:H.shape[0], :H.shape[1]]
    F2 = F.copy(); F2[~near | ((U & (AWAY | FITTING)) > 0)] |= 4
    found, _ = base.find(a, H, C, F2)
    x0, z0 = a['box'][:2]; keep = []
    for s in base.thin(found):
        x, y, z, h, drop, _ = s; fx, fz = -np.sin(h), -np.cos(h)
        cell = lambda m: (int((z + fz * m - z0) / S), int((x + fx * m - x0) / S))
        q, b = cell(1.2), cell(-0.4)
        if not all(0 <= c[0] < H.shape[0] and 0 <= c[1] < H.shape[1] for c in (q, b)): continue
        if not ok[q] or abs(H[q] - y) > 0.1 or abs(y - R[q]) > 0.6 or U[b] & (SOIL | FITTING) or F[b] & 35 or abs(H[b] - y - drop) > 0.06: continue
        keep.append(s)
    # Lone seats are usually a plinth or a kerb.
    return [s for s in keep if sum((s[0] - o[0]) ** 2 + (s[2] - o[2]) ** 2 < 9 and abs(s[1] - o[1]) < 0.1 for o in keep) >= 4]


def relief(H, R, C, F, U):
    """Centimetres the drawn ground stands above the mapped floor, SHUT where nobody fits, OUTSIDE off the walkway."""
    d = H - R
    walk = np.isin(C, [0, 1, 2, 3, 7])
    soil = ((U & SOIL) > 0) & (d > 0.08)
    # Planters with their coping.
    near = ndi.maximum_filter(np.where(soil, d, -9), 7)
    shut = soil | ((near > -9) & (d > near - 0.08)) | ((U & FITTING) > 0) | (d > 1.1)
    lift = np.where(shut, 0, np.maximum(d, 0))
    # Small raised things are furniture.
    lab, n = ndi.label(lift > 0.2)
    if n:
        size = ndi.sum(lift > 0.2, lab, range(1, n + 1))
        small = np.isin(lab, 1 + np.nonzero(size * S * S < 6)[0]); shut |= small; lift[small] = 0
    # The brink of a sheer drop.
    low = ndi.minimum_filter(np.where(shut, 9, lift), 3)
    shut |= lift - low > 0.3
    shut = ndi.binary_dilation(shut, iterations=1)
    q = np.clip(np.round(lift * 100), 0, 250).astype(np.uint8)
    q[q < 4] = 0
    q[shut] = SHUT
    # Off the walkway, and well away from it, nothing is recorded.
    # Small holes in the map are still walkway.
    holes, n = ndi.label(~walk)
    if n:
        size = ndi.sum(~walk, holes, range(1, n + 1))
        walk = walk | np.isin(holes, 1 + np.nonzero(size * S * S < 8)[0])
    q[~walk & ~shut] = OUTSIDE
    q[~ndi.binary_dilation(walk, iterations=6)] = OUTSIDE
    return q


def pack(blob, path):
    z = zlib.compressobj(9, zlib.DEFLATED, -15)
    open(path, 'wb').write(z.compress(blob) + z.flush())


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('out'); ap.add_argument('--kept', required=True); ap.add_argument('--show'); ap.add_argument('--only'); a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    if a.show: os.makedirs(a.show, exist_ok=True)
    M = json.load(open(os.path.join(a.kept, 'grounds.json')))
    blob = zlib.decompress(open(os.path.join(a.kept, 'grounds.bin'), 'rb').read(), -15)
    M['relief'] = []
    for A in AREAS:
        if a.only and A['id'] not in a.only.split(','): continue
        if A.get('kept') and A['id'] not in RELIEF: continue
        H, R, C, F, U, paths = load(a.dir, A)
        x0, z0 = A['box'][:2]
        if A['id'] in RELIEF:
            q = relief(H, R, C, F, U)[:int(min(H.shape[0], (RELIEF[A['id']] - z0) / S))]
            M['relief'].append(dict(id=A['id'], x=x0, z=z0, w=q.shape[1], d=q.shape[0], cell=S, floor=float(np.median(R)), at=len(blob)))
            blob += q.tobytes()
            print(A['id'], 'relief:', int(((q > 8) & (q < 250)).sum() * S * S), 'm2 raised,', int((q == SHUT).sum() * S * S), 'm2 shut', flush=True)
            if a.show:
                im = np.repeat((np.minimum(q, 120) * 2).astype(np.uint8)[..., None], 3, -1); im[q == SHUT] = [220, 40, 40]; im[q == OUTSIDE] = [20, 30, 80]
                Image.fromarray(im).save(os.path.join(a.show, A['id'] + '-relief.png'))
        if A.get('kept') or A.get('relief'): continue
        top = np.asarray(Image.open(os.path.join(a.dir, A['id'] + '-top.png')).convert('RGB'))
        ok = allowed(A, H, U, paths)
        grid = paving(A, H, R, C, F, U, top, ok)
        seats = ledges(A, H, R, C, F, U, ok)
        ground = float(np.nanmedian(grid)) if np.isfinite(grid).any() else 4.0
        print(A['id'], len(seats), 'seats,', int(np.isfinite(grid).sum() * G * G), 'm2 paving, ground', round(ground, 2), flush=True)
        if a.show: base.show(os.path.join(a.show, A['id'] + '.png'), A, H, top, seats, ground, grid)
        if not np.isfinite(grid).any(): continue
        lo = float(np.floor(np.nanmin(grid))) - 0.5
        q = np.where(np.isfinite(grid), np.clip(np.round((np.nan_to_num(grid) - lo) / M['step']), 1, 255), 0).astype(np.uint8)
        M['areas'].append(dict(id=A['id'], x=x0, z=z0, w=q.shape[1], d=q.shape[0], base=lo, at=len(blob)))
        blob += q.tobytes()
        M['seats'] += [round(float(v), 2) for s in seats for v in s]
    json.dump(M, open(os.path.join(a.out, 'grounds.json'), 'w'), separators=(',', ':'))
    pack(blob, os.path.join(a.out, 'grounds.bin'))


if __name__ == '__main__':
    main()
