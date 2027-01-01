"""Ground cover raster."""
import math

import cv2
import numpy as np

from common import COVER, TILE
from encode import encode_ground
from masks import GREEN_KINDS, Grid
from planting import LAWN, SRC_BED

SOFT = {GREEN_KINDS.index(k) for k in ('garden', 'wood', 'scrub')}

KIND_COVER = {'grass': ('lawn', 13), 'meadow': ('rough', 12), 'park': ('lawn', 13), 'garden': ('lawn', 12), 'wood': ('litter', 11),
              'scrub': ('rough', 12), 'flowerbed': ('mulch', 10), 'wetland': ('wet', 12), 'cemetery': ('lawn', 11), 'golf': ('lawn', 15)}


def build_ground(city, M, pl, P, cat, rules, area):
    G = rules['ground']; res, hres = G['res'], G['hres']
    step = TILE / res
    tx0, tz0 = math.floor(area[0] / TILE), math.floor(area[1] / TILE)
    tx1, tz1 = math.ceil(area[2] / TILE), math.ceil(area[3] / TILE)
    g = Grid((tx0 * TILE, tz0 * TILE, tx1 * TILE, tz1 * TILE), step)
    xs, zs = g.centers()

    def remap(src, sg, interp=cv2.INTER_NEAREST):
        # Sample src-grid image at our cell centres (axis-aligned affine).
        s = step / sg.step
        A = np.array([[s, 0, (xs[0] - sg.x0) / sg.step - 0.5], [0, s, (zs[0] - sg.z0) / sg.step - 0.5]])
        return cv2.warpAffine(src, A, (g.w, g.h), flags=interp | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_CONSTANT)

    kind = remap(M.kind, M.grid)
    # Exact-enough hard mask at target resolution: average of the 1 m cells covered.
    k = max(1, int(round(step / M.grid.step)))
    blur = cv2.blur(M.hard.astype(np.float32), (k, k), anchor=(0, 0))
    A = np.array([[step / M.grid.step, 0, (g.x0 - M.grid.x0) / M.grid.step], [0, step / M.grid.step, (g.z0 - M.grid.z0) / M.grid.step]])
    hard = cv2.warpAffine(blur, A, (g.w, g.h), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP) > 0.45


    rng = np.random.default_rng(11)
    noise = cv2.GaussianBlur(rng.standard_normal((g.h, g.w)).astype(np.float32), (0, 0), 8 / step)
    noise /= noise.std() + 1e-6
    broad = cv2.GaussianBlur(rng.standard_normal((g.h, g.w)).astype(np.float32), (0, 0), 22 / step)
    broad /= broad.std() + 1e-6

    cls = np.zeros((g.h, g.w), np.uint8); den = np.zeros((g.h, g.w), np.float32)
    # The roads layer paints grass only over geo green polygons, so cover stays inside them.
    for name, (c, d) in KIND_COVER.items():
        m = kind == GREEN_KINDS.index(name)
        cls[m] = COVER[c]; den[m] = d
    lm = kind == LAWN
    cls[lm] = COVER['lawn']; den[lm] = 15

    # Canopy of what we actually planted.
    can = np.zeros((g.h, g.w), np.uint8); bed = np.zeros_like(can)
    ids = list(cat.values())
    px = ((P['x'] - g.x0) / step).astype(int); pz = ((P['z'] - g.z0) / step).astype(int)
    for i in range(len(px)):
        s = ids[P['sp'][i]]
        r = s.crown * P['scale'][i] * P['spread'][i] / 2
        if s.kind == 'tree' and r > 3:
            cv2.circle(can, (int(px[i]), int(pz[i])), int(r * 0.7 / step) + 1, 1, -1)
        elif P['src'][i] == SRC_BED:
            cv2.circle(bed, (int(px[i]), int(pz[i])), 1, 1, -1)
        elif s.kind == 'shrub' and P['rank'][i] <= 2 and kind[min(pz[i], g.h - 1), min(px[i], g.w - 1)] in SOFT:
            bed[min(pz[i], g.h - 1), min(px[i], g.w - 1)] = 1
    lawn = cls == COVER['lawn']
    cls[lawn & (can > 0) & ~lm & (noise > -0.8)] = COVER['shade']
    # Patches of longer grass break up wide mown turf away from its trimmed edges.
    inner = cv2.distanceTransform((lawn & ~hard).astype(np.uint8), cv2.DIST_L2, 3) * step > 6
    cls[(cls == COVER['lawn']) & ~lm & inner & (0.7 * broad + 0.7 * noise > G.get('rough', 9))] = COVER['rough']
    shore = remap(M.dwater, M.grid) <= G['shoreWet']
    cls[shore & ((kind == GREEN_KINDS.index('wood')) | (kind == GREEN_KINDS.index('meadow')))] = COVER['wet']
    bm = (bed > 0) & (kind > 0) & ~lm
    cls[bm] = COVER['mulch']; den[bm] = 9
    den = np.clip(np.round(den + np.where(lm, 0, (0.6 * noise + 0.8 * broad) * G.get('vary', 1.3))), 1, 15).astype(np.uint8)
    X, Z = np.meshgrid(xs, zs)
    out = (X < area[0]) | (X > area[2]) | (Z < area[1]) | (Z > area[3])
    cells = ((cls << 4) | den).astype(np.uint8)
    cells[(cls == 0) | hard | out] = 0

    tiles = []
    has = set(zip(np.floor(P['x'] / TILE).astype(int).tolist(), np.floor(P['z'] / TILE).astype(int).tolist()))
    lin = np.linspace(0, TILE, hres)
    for tz in range(tz0, tz1):
        for tx in range(tx0, tx1):
            c = cells[(tz - tz0) * res:(tz - tz0 + 1) * res, (tx - tx0) * res:(tx - tx0 + 1) * res]
            if not c.any() and (tx, tz) not in has:
                continue
            hx, hz = np.meshgrid(tx * TILE + lin, tz * TILE + lin)
            tiles.append((tx, tz, c, city.ground_y(hx, hz)))
    return encode_ground(res, hres, tiles), g, cells
