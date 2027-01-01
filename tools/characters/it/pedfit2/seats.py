"""Finds seats on steps and ledges, and open paving to stand on, in the height fields probe.mjs measured.

python3 tools/characters/it/pedfit2/seats.py PROBE_DIR PACK_DIR [--show DIR]
Writes grounds.json and grounds.bin beside the baked bodies (see src/characters/it/pedfit/grounds.ts).
Each seat is x, y of the feet, z, heading, seat height, reach of the feet.
"""
import argparse, json, os, subprocess, zlib
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

S = 0.2
HERE = os.path.dirname(os.path.abspath(__file__))
AREAS = json.loads(subprocess.check_output(['node', '-e', f"import('{HERE}/areas.mjs').then(m=>console.log(JSON.stringify(m.AREAS)))"]))
# Waterfront steps drop below the quay; elsewhere only ledges above the pavement count.
STEPS = {'merlion', 'read', 'bayfront', 'plaza', 'esplanade'}
G = 0.5  # metres per cell of the paving grid


def box(x, z, x0, z0, x1, z1): return x0 <= x <= x1 and z0 <= z <= z1


# Which detections are places people really sit, per area: f(x, y, z, ground).
SIT = {
    'merlion': lambda x, y, z, g: y < g - 0.15 and y > 2.2,
    'raffles': lambda x, y, z, g: box(x, z, -185, -161, -155, -121),
    'read': lambda x, y, z, g: y < g - 0.15,
    'fullerton': lambda x, y, z, g: box(x, z, 38, -180, 46, -138) or box(x, z, 44, -162, 55, -152),
    'bayfront': lambda x, y, z, g: y < g - 0.15,
    'plaza': lambda x, y, z, g: y > 4.4 and box(x, z, 575, -160, 625, -100),
}
# Where standing parties may gather, per area: f(x, z) over arrays.
ONLY = {
    'merlion': lambda x, z: (x > 128) & (z < -397 + 0.1 * (x - 150)) & (z > -452) & ~((x > 160) & (x < 175) & (z > -424) & (z < -412)) & ~((x < 160) & (z < -438 - 0.3 * (x - 130))),
    'raffles': lambda x, z: (x > -198) & (x < -150) & ~((x > -178) & (x < -164) & (z > -120) & (z < -94)) & ~((x > -172) & (x < -158) & (z < -165)),
    'clarke': lambda x, z: (x > -785) & (x < -660) & (z > -815 - np.maximum(0, -760 - x) * 3),
    'read': lambda x, z: (z > -770) & ((z - (-668 - 0.43 * (x + 830)) < 0) | (z < -735)),
    'fullerton': lambda x, z: (x > 44) & (z < -138),
    'plaza': lambda x, z: (z > -180) & (z < -90) & (x < 600 + 0.6 * (-100 - z) + 25),
    'esplanade': lambda x, z: (z > -695) & (z < -648),
    'laupasat': lambda x, z: (np.hypot(x + 282, z - 264) > 38) & (np.hypot(x + 282, z - 264) < 52),
}
# Lower walks along the water that the crowd's map leaves out.
LOWER = {'boat'}


def load(d, a):
    x0, z0, x1, z1 = a['box']; W, D = round((x1 - x0) / S), round((z1 - z0) / S)
    raw = open(os.path.join(d, a['id'] + '.bin'), 'rb').read(); n = W * D
    H = np.frombuffer(raw, np.float32, n).reshape(D, W).copy()
    C = np.frombuffer(raw, np.uint8, n, n * 4).reshape(D, W).astype(int) - 1
    F = np.frombuffer(raw, np.uint8, n, n * 5).reshape(D, W)
    return H, C, F


def find(a, H, C, F):
    x0, z0 = a['box'][:2]; D, W = H.shape
    walk = np.isin(C, [0, 2, 3, 7]) & (F & 12 == 0)
    ground = np.median(H[walk & (H > 0)]) if (walk & (H > 0)).any() else 4.0
    bad = (F & 45) > 0
    out = []
    dirs = [(np.cos(t), np.sin(t)) for t in np.arange(16) * np.pi / 8]
    def at(i, j, dx, dz, m):
        ii, jj = int(round(i + dx * m / S)), int(round(j + dz * m / S))
        return (jj, ii) if 0 <= ii < W and 0 <= jj < D else None
    def h(i, j, dx, dz, m):
        q = at(i, j, dx, dz, m); return H[q] if q else 99.0
    cand = np.argwhere((ndi.minimum_filter(H, 5) < H - 0.22) & (H > 1.5) & (H < ground + 3.5))
    for j, i in cand[::1]:
        if (i + j) % 2: continue
        y = H[j, i]
        if bad[j, i]: continue
        best = None
        for dx, dz in dirs:
            lo = h(i, j, dx, dz, 0.6); drop = y - lo
            if not 0.26 <= drop <= 0.62: continue
            # The edge lies just ahead; the seat runs back and to both sides.
            if abs(h(i, j, dx, dz, -0.25) - y) > 0.04 or abs(h(i, j, dx, dz, 0.0) - y) > 0.04: continue
            if any(abs(h(i + -dz * s / S, j + dx * s / S, dx, dz, -0.1) - y) > 0.04 for s in (-0.5, 0.5)): continue
            if any(abs(h(i + -dz * s / S, j + dx * s / S, dx, dz, 0.6) - lo) > 0.08 for s in (-0.5, 0.5)): continue
            e = next((m for m in np.arange(0.1, 0.6, 0.1) if h(i, j, dx, dz, m) < y - 0.1), None)
            if e is None or e > 0.35: continue
            q = at(i, j, dx, dz, 0.6)
            if bad[q]: continue
            if h(i, j, dx, dz, 1.0) > lo + 0.08 or h(i, j, dx, dz, 1.4) > lo + 0.1: continue
            if h(i, j, dx, dz, -0.6) > y + 1.2 and h(i, j, dx, dz, -0.4) > y + 0.5: continue
            below = y < ground - 0.15
            if below and a['id'] not in STEPS: continue
            if not below and not walk[q] and a['id'] != 'plaza': continue
            if not below and lo > ground + 0.3 and a['id'] not in STEPS: continue
            # Prefer the square-on direction.
            sc = abs(e - 0.2)
            if best is None or sc < best[0]: best = (sc, dx, dz, lo, drop, e)
        if best:
            _, dx, dz, lo, drop, e = best
            # The hips sit 0.15 m behind the edge.
            k = e - 0.25
            reach = 0.45
            for m in (0.5, 0.6, 0.7, 0.8):
                if h(i, j, dx, dz, m) < lo - 0.1: reach = min(0.45, m - k - 0.25); break
            if reach < 0.28: continue
            out.append((x0 + (i + 0.5) * S + dx * k, float(lo), z0 + (j + 0.5) * S + dz * k, float(np.arctan2(-dx, -dz)), float(drop), reach))
    return out, ground


def thin(seats, gap=0.85):
    keep = []
    for s in sorted(seats, key=lambda s: (round(s[3], 1), s[0], s[2])):
        if all((s[0] - k[0]) ** 2 + (s[2] - k[2]) ** 2 > gap * gap for k in keep): keep.append(s)
    return keep


def lawn(top):
    r, g, b = [top[..., k].astype(float) + 4 for k in range(3)]
    m = (g > r * 1.06) & (g > b * 1.25) & (g - b > 10)
    return ndi.binary_opening(ndi.binary_closing(m, iterations=2), iterations=1)


def paving(a, H, C, F, top, ground):
    """Open, level paving per G cell: height, or NaN."""
    x0, z0, x1, z1 = a['box']
    soft = ndi.binary_closing((F & 128) > 0, iterations=3)
    if top is not None: soft |= lawn(top)
    # Planting spreads wider than its listed crown.
    soft |= ndi.binary_dilation((F & 1) > 0, iterations=1)
    ok = np.isin(C, [0, 1, 2, 3, 7]) & (H > ground - 0.6) & (H < ground + 1.0)
    if a['id'] in LOWER: ok |= (C == 8) & (H > 2.2) & (H < ground + 0.4) & ((F & 2) == 0)
    ok &= ((F & 45) == 0) & ~soft
    if a['id'] in ONLY:
        zz, xx = np.mgrid[0:H.shape[0], 0:H.shape[1]]
        ok &= ONLY[a['id']](x0 + (xx + .5) * S, z0 + (zz + .5) * S)
    # Keep off steps, kerbs and anything standing on the paving.
    ok &= ndi.maximum_filter(H, 5) - ndi.minimum_filter(H, 5) < 0.13
    lab, n = ndi.label(ok)
    if n:
        size = ndi.sum(ok, lab, range(1, n + 1))
        ok &= np.isin(lab, 1 + np.nonzero(size * S * S > 12)[0])
    w, d = round((x1 - x0) / G), round((z1 - z0) / G)
    out = np.full((d, w), np.nan, np.float32)
    for j in range(d):
        j0, j1 = int(j * G / S), int(np.ceil((j + 1) * G / S))
        for i in range(w):
            i0, i1 = int(i * G / S), int(np.ceil((i + 1) * G / S))
            if ok[j0:j1, i0:i1].mean() > 0.7:
                out[j, i] = np.median(H[j0:j1, i0:i1])
    return out


def show(path, a, H, top, seats, ground, grid):
    from_h = np.repeat(np.clip((H - ground + 2.5) / 5, 0, 1)[..., None], 3, -1) * 255
    im = (top[..., :3] if top is not None else from_h).astype(float)
    k = np.isfinite(grid)
    jj, ii = (np.arange(H.shape[0]) * S / G).astype(int), (np.arange(H.shape[1]) * S / G).astype(int)
    m = k[np.minimum(jj, k.shape[0] - 1)][:, np.minimum(ii, k.shape[1] - 1)]
    im[m] = im[m] * 0.6 + np.array([40, 120, 255]) * 0.4
    I = Image.fromarray(im.astype(np.uint8)); d = ImageDraw.Draw(I)
    x0, z0 = a['box'][:2]
    for g in range(int(x0 // 20 + 1) * 20, int(a['box'][2]), 20): d.line([((g - x0) / S, 0), ((g - x0) / S, 8)], fill='yellow'); d.text(((g - x0) / S, 10), str(g), fill='yellow')
    for g in range(int(z0 // 20 + 1) * 20, int(a['box'][3]), 20): d.line([(0, (g - z0) / S), (8, (g - z0) / S)], fill='yellow'); d.text((10, (g - z0) / S), str(g), fill='yellow')
    for x, y, z, hd, *_ in seats:
        px, pz = (x - x0) / S, (z - z0) / S
        d.line([(px, pz), (px - np.sin(hd) * 6, pz - np.cos(hd) * 6)], fill=(255, 60, 0), width=2)
    I.save(path)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('out'); ap.add_argument('--show'); a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    areas, seats_all, blob = [], [], b''
    for A in AREAS:
        if not os.path.exists(os.path.join(a.dir, A['id'] + '.bin')): continue
        H, C, F = load(a.dir, A)
        tp = os.path.join(a.dir, A['id'] + '-top.png'); top = np.asarray(Image.open(tp).convert('RGB')) if os.path.exists(tp) else None
        seats, ground = find(A, H, C, F)
        keep = SIT.get(A['id'])
        seats = thin([s for s in seats if keep and keep(s[0], s[1], s[2], ground)])
        grid = paving(A, H, C, F, top, ground)
        print(A['id'], len(seats), 'seats,', int(np.isfinite(grid).sum() * G * G), 'm2 paving, ground', round(float(ground), 2), flush=True)
        if a.show: show(os.path.join(a.show, A['id'] + '.png'), A, H, top, seats, ground, grid)
        base = float(np.floor(ground)) - 2
        q = np.where(np.isfinite(grid), np.clip(np.round((np.nan_to_num(grid) - base) / 0.02), 1, 255), 0).astype(np.uint8)
        areas.append(dict(id=A['id'], x=A['box'][0], z=A['box'][1], w=q.shape[1], d=q.shape[0], base=base, at=len(blob)))
        blob += q.tobytes()
        seats_all += [round(float(v), 2) for s in seats for v in s]
    json.dump(dict(cell=G, step=0.02, areas=areas, seats=seats_all), open(os.path.join(a.out, 'grounds.json'), 'w'), separators=(',', ':'))
    z = zlib.compressobj(9, zlib.DEFLATED, -15)
    open(os.path.join(a.out, 'grounds.bin'), 'wb').write(z.compress(blob) + z.flush())


if __name__ == '__main__':
    main()
