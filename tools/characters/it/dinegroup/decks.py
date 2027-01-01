"""decks.py HARVEST_DIR diners.json OUT.ts
Measures where a waiter can stand on each terrace: on its floor, clear of rails, posts, planters and furniture.
Harvest with tools/characters/it/dinefit/harvest.ts."""
import base64, json, sys
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

src, man, out = sys.argv[1:4]
C = 0.2
rows = []
for T in json.load(open(man))['terraces']:
    tri = np.fromfile(f"{src}/{T['id']}.bin", np.float32).reshape(-1, 3, 3).astype(float)
    S = np.array(T['seats']).reshape(-1, 12)
    y0 = float(np.median(S[:, 1]))
    x0, z0 = np.floor(S[:, [0, 2]].min(0)) - 3
    x1, z1 = np.ceil(S[:, [0, 2]].max(0)) + 3
    n, m = int((x1 - x0) / C), int((z1 - z0) / C)
    lo, hi = tri.min(1), tri.max(1)
    keep = (hi[:, 0] > x0) & (lo[:, 0] < x1) & (hi[:, 2] > z0) & (lo[:, 2] < z1) & (hi[:, 1] > y0 - 0.4) & (lo[:, 1] < y0 + 1.9)
    tri = tri[keep]
    # Clip to the area, then sample every triangle densely along its own edges.
    tri = np.clip(tri, [x0 - 1, y0 - 1, z0 - 1], [x1 + 1, y0 + 2.5, z1 + 1])
    A, B, Cc = tri[:, 0], tri[:, 1], tri[:, 2]
    # Make the longest edge the base.
    L = np.stack([np.linalg.norm(B - A, axis=1), np.linalg.norm(Cc - B, axis=1), np.linalg.norm(A - Cc, axis=1)], 1)
    r = L.argmax(1); idx = np.arange(len(tri))
    A, B, Cc = tri[idx, r], tri[idx, (r + 1) % 3], tri[idx, (r + 2) % 3]
    base_l = L.max(1); hgt = np.linalg.norm(np.cross(B - A, Cc - A), axis=1) / np.maximum(base_l, 1e-6)
    ku = np.ceil(base_l / 0.08).astype(int) + 1; kv = np.ceil(hgt / 0.08).astype(int) + 1
    pts = []
    for key in np.unique(ku * 1000 + kv):
        a, b = key // 1000, key % 1000
        u, v = np.meshgrid(np.linspace(0, 1, a + 1), np.linspace(0, 1, b + 1)); u = u.ravel()[None, :, None]; v = v.ravel()[None, :, None]
        sel = np.where(ku * 1000 + kv == key)[0]
        step = max(1, 300000 // u.shape[1])
        for s0 in range(0, len(sel), step):
            q = sel[s0:s0 + step]
            e0 = A[q, None] + (B[q, None] - A[q, None]) * u
            pts.append((e0 + (Cc[q, None] - e0) * v).reshape(-1, 3))
    P = np.concatenate(pts)
    i = ((P[:, 0] - x0) / C).astype(int); j = ((P[:, 2] - z0) / C).astype(int)
    ok = (i >= 0) & (i < n) & (j >= 0) & (j < m)
    P, i, j = P[ok], i[ok], j[ok]
    # Floor height near each cell follows the nearest seat.
    J, I = np.mgrid[0:m, 0:n]
    cx, cz = x0 + (I + 0.5) * C, z0 + (J + 0.5) * C
    d, w = cKDTree(S[:, [0, 2]]).query(np.c_[cx.ravel(), cz.ravel()])
    base = S[w, 1].reshape(m, n); d = d.reshape(m, n)
    h = P[:, 1] - base[j, i]
    floor = np.zeros((m, n), bool); solid = np.zeros((m, n), bool)
    f = np.abs(h) < 0.07; floor[j[f], i[f]] = True
    s = (h > 0.15) & (h < 1.8); solid[j[s], i[s]] = True
    floor = ndi.binary_closing(floor, iterations=1)
    free = (ndi.distance_transform_edt(~solid) * C > 0.3) & (ndi.distance_transform_edt(floor) * C > 0.3) & (d < 2.5)
    bits = np.packbits(free.ravel())
    rows.append(f"  {{ x: {x0:g}, z: {z0:g}, n: {n}, m: {m}, bits: '{base64.b64encode(bits.tobytes()).decode()}' }},")
    print(T['id'], n, m, free.sum(), len(bits))
open(out, 'w').write("""/** Where staff can stand on the terraces, measured by tools/characters/it/dinegroup/decks.py. One bit per 0.2 m cell. */
const DECKS = [
""" + '\n'.join(rows) + """
].map((D) => ({ ...D, b: Uint8Array.from(atob(D.bits), (c) => c.charCodeAt(0)) }));

/** Whether the terrace around (x, z) was measured. */
export const measured = (x: number, z: number) => DECKS.some((D) => x > D.x && z > D.z && x < D.x + D.n * 0.2 && z < D.z + D.m * 0.2);

export function onDeck(x: number, z: number) {
  for (const D of DECKS) {
    const i = Math.floor((x - D.x) / 0.2), j = Math.floor((z - D.z) / 0.2);
    if (i < 0 || j < 0 || i >= D.n || j >= D.m) continue;
    const o = j * D.n + i;
    if (D.b[o >> 3]! & (128 >> (o & 7))) return true;
  }
  return false;
}
""")
