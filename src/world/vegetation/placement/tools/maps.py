"""Map overlays of baked placement over roads and buildings."""
import math

import cv2
import numpy as np

from masks import parts_of

# RGB per species.
PALETTE = {
    'rain-tree': (214, 58, 47), 'angsana': (240, 140, 30), 'tembusu': (120, 70, 160), 'yellow-flame': (245, 205, 30),
    'sea-almond': (60, 170, 90), 'mahogany': (40, 95, 210), 'trumpet-tree': (240, 110, 190), 'banyan': (120, 40, 20),
    'casuarina': (90, 90, 90), 'young-street-tree': (170, 200, 90), 'pulai': (0, 90, 60), 'gelam': (150, 120, 80),
    'royal-palm': (0, 200, 220), 'alexandra-palm': (110, 160, 255), 'coconut-palm': (160, 230, 40), 'foxtail-palm': (200, 60, 230),
    'red-sealing-wax-palm': (255, 0, 90), 'travellers-palm': (0, 130, 140), 'frangipani': (255, 190, 150),
    'golden-cane-palm': (220, 220, 120), 'macarthur-palm': (20, 60, 120), 'fan-palm': (130, 255, 200), 'bucida': (100, 110, 0), 'nikau-palm': (0, 255, 120),
    'bed-layered': (70, 120, 50), 'hedge-low': (150, 90, 40),
}
COVER_RGB = np.array([(236, 233, 226), (190, 218, 160), (200, 205, 150), (190, 165, 130), (170, 150, 120),
                      (150, 115, 90), (140, 190, 170), (150, 185, 135)], np.uint8)


class Canvas:
    def __init__(self, rect, W=1600, H=900):
        cx, cz = (rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2
        self.s = max((rect[2] - rect[0]) / W, (rect[3] - rect[1]) / H)
        self.x0, self.z0 = cx - W * self.s / 2, cz - H * self.s / 2
        self.W, self.H = W, H
        self.img = np.full((H, W, 3), COVER_RGB[0], np.uint8)

    def px(self, c):
        return np.round((np.asarray(c)[:, :2] - (self.x0, self.z0)) / self.s * 4).astype(np.int32)

    def vis(self, g):
        a, b, c, d = g.bounds
        return c > self.x0 and a < self.x0 + self.W * self.s and d > self.z0 and b < self.z0 + self.H * self.s

    def fill(self, geoms, col, img=None):
        img = self.img if img is None else img
        for g in geoms:
            if self.vis(g):
                for p in parts_of(g):
                    cv2.fillPoly(img, [self.px(p.exterior.coords)] + [self.px(r.coords) for r in p.interiors], col, cv2.LINE_AA, 2)


def render(path, rect, M, P, ids, cat, cover=None, grid=None, legend=True, points=None, clip=None, outline=None):
    C = Canvas(rect)
    live = getattr(M.city, 'live', None)
    if cover is not None:
        gx, gz, gs = grid
        k = C.s / gs
        A = np.array([[k, 0, (C.x0 - gx) / gs + k / 2 - .5], [0, k, (C.z0 - gz) / gs + k / 2 - .5]])
        cv_ = cv2.warpAffine(cover >> 4, A, (C.W, C.H), flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP)
        C.img[:] = COVER_RGB[cv_]
    if live is not None:  # verges and medians drawn by the roads layer
        gx0, gz0, gs = live.rect[0], live.rect[1], live.step
        k = C.s / gs
        A = np.array([[k, 0, (C.x0 - gx0) / gs + k / 2 - .5], [0, k, (C.z0 - gz0) / gs + k / 2 - .5]])
        v = cv2.warpAffine(live.surf, A, (C.W, C.H), flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP)
        for names, col in ((('verge', 'median'), (205, 222, 180)), (('sidewalk', 'hardmedian'), (247, 240, 222)), (('path',), (250, 248, 240)),
                           (('water',), (150, 185, 215))):
            C.img[np.isin(v, [live.cls[n] for n in names])] = col
    for k, col in (('water', (150, 185, 215)), ('construction', (225, 205, 185)), ('parking', (205, 205, 210)), ('plaza', (222, 215, 200)),
                   ('pitch', (210, 190, 200)), ('path', (250, 248, 240)), ('road', (110, 112, 118)), ('deck', (160, 160, 170)),
                   ('mrt', (255, 255, 255)), ('building', (185, 180, 175)), ('landmark', (170, 160, 150)), ('conflict', (200, 120, 120))):
        C.fill(M.geoms[k], col)
    if live is not None and cover is not None:
        C.img[v == live.cls['road']] = (110, 112, 118)
    X = (P['x'] - C.x0) / C.s; Z = (P['z'] - C.z0) / C.s
    vis = np.flatnonzero((X > -20) & (X < C.W + 20) & (Z > -20) & (Z < C.H + 20))
    over = C.img.copy()
    counts = {}
    small = C.s > 1.5
    order = sorted(vis, key=lambda i: cat[ids[P['sp'][i]]].is_tree)
    for i in order:
        s = cat[ids[P['sp'][i]]]
        ctr = (int(X[i] * 4), int(Z[i] * 4))
        r = s.crown * P['scale'][i] * P['spread'][i] / 2 / C.s
        if s.is_tree:
            col = PALETTE.get(s.id, (255, 0, 255)); counts[s.id] = counts.get(s.id, 0) + 1
            cv2.circle(over, ctr, int(max(r, 1.2 if small else 2) * 4), col, -1, cv2.LINE_AA, 2)
            if not small:
                cv2.circle(over, ctr, int(max(r, 2) * 4), tuple(int(c * .6) for c in col), 1, cv2.LINE_AA, 2)
        elif not small:
            col = PALETTE.get(s.id, (95, 140, 40) if s.id not in ('bougainvillea', 'ixora', 'flower-bed') else (220, 120, 170))
            if s.length:
                h = P['heading'][i]; ax, az = math.cos(h), -math.sin(h)
                L = s.length * P['scale'][i] / 2 / C.s
                # Draw back half and a lighter front edge so facing is visible.
                a = (int((X[i] - ax * L) * 4), int((Z[i] - az * L) * 4)); b = (int((X[i] + ax * L) * 4), int((Z[i] + az * L) * 4))
                cv2.line(over, a, b, col, max(1, int(2 * r)), cv2.LINE_AA, 2)
                fx, fz = -math.sin(h) * r * .8, -math.cos(h) * r * .8
                cv2.line(over, (int(a[0] + fx * 4), int(a[1] + fz * 4)), (int(b[0] + fx * 4), int(b[1] + fz * 4)), (200, 240, 120), 1, cv2.LINE_AA, 2)
            else:
                cv2.circle(over, ctr, int(max(r, 1.3) * 4), col, -1, cv2.LINE_AA, 2)
    img = cv2.addWeighted(over, 0.78 if not small else 0.9, C.img, 0.22 if not small else 0.1, 0)
    if not small:
        for i in vis:
            if cat[ids[P['sp'][i]]].is_tree:
                ctr = (int(X[i] * 4), int(Z[i] * 4))
                cv2.circle(img, ctr, 7, (20, 20, 20), -1, cv2.LINE_AA, 2)
                if P['flags'][i] & 1:
                    cv2.circle(img, ctr, 14, (255, 255, 255), 1, cv2.LINE_AA, 2)
    if outline is not None:  # race clearance edge
        oi = np.zeros((C.H, C.W), np.uint8)
        ix = np.clip(((C.x0 + (np.arange(C.W) + .5) * C.s - live.rect[0]) / live.track['step']).astype(int), 0, outline.shape[1] - 1)
        iz = np.clip(((C.z0 + (np.arange(C.H) + .5) * C.s - live.rect[1]) / live.track['step']).astype(int), 0, outline.shape[0] - 1)
        oi[:] = outline[np.ix_(iz, ix)] > 0
        cs, _ = cv2.findContours(oi, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
        cv2.drawContours(img, cs, -1, (255, 255, 255), 2, cv2.LINE_AA)
    if points is not None:
        for x, z in points:
            cv2.drawMarker(img, (int((x - C.x0) / C.s), int((z - C.z0) / C.s)), (0, 0, 0), cv2.MARKER_CROSS, 10, 1)
    if clip is not None:  # dim everything outside the baked area
        c0, r0 = int((clip[0] - C.x0) / C.s), int((clip[1] - C.z0) / C.s)
        c1, r1 = int((clip[2] - C.x0) / C.s), int((clip[3] - C.z0) / C.s)
        outside = np.ones(img.shape[:2], bool)
        outside[max(r0, 0):max(r1, 0), max(c0, 0):max(c1, 0)] = False
        img[outside] = (img[outside] * 0.35 + 160).astype(np.uint8)
    if legend:
        top = sorted(counts.items(), key=lambda q: -q[1])[:14]
        h = 22 * len(top) + 12
        cv2.rectangle(img, (10, 10), (270, 10 + h), (255, 255, 255), -1)
        for n, (sid, c) in enumerate(top):
            y = 28 + 22 * n
            cv2.circle(img, (26, y - 5), 7, PALETTE.get(sid, (0, 0, 0)), -1, cv2.LINE_AA)
            cv2.putText(img, f'{sid}  {c}', (42, y), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (30, 30, 30), 1, cv2.LINE_AA)
        bar = 500 if small else 100 if C.s > .3 else 50 if C.s > .15 else 20
        L = int(bar / C.s)
        cv2.rectangle(img, (C.W - max(L, 90) - 50, C.H - 55), (C.W - 10, C.H - 10), (255, 255, 255), -1)
        cv2.line(img, (C.W - L - 30, C.H - 22), (C.W - 30, C.H - 22), (0, 0, 0), 3)
        cv2.putText(img, f'{bar} m  N^', (C.W - max(L, 90) - 30, C.H - 32), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1, cv2.LINE_AA)
    cv2.imwrite(path, img[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 90])
