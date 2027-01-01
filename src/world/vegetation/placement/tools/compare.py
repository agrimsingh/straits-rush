"""Before/after corridor maps and per-stretch numbers for evaluate.py --prev."""
import os
from collections import Counter

import cv2
import numpy as np
from scipy.spatial import cKDTree

from edits import frame
from encode import decode_plants
from maps import render
from planting import resample

# Views are 16:9 windows centred 60 m ahead of each reference camera, so the map shows what the photo shows.
FOCUS = {
    'mapillary-1697276268727652': (187.5, -813.4, 196.2), 'mapillary-1507776988121532': (33.6, -197.8, 204.3),
    'kartaview-1881310649': (838.6, -170.2, 19.2), 'mapillary-2902975723248761': (358.0, -799.3, 304.0),
    'mapillary-1184125217332105': (411.2, -1234.3, 209.8), 'kartaview-1881241609': (583.3, 279.5, 212.5),
    'mapillary-493604068498764': (-47.2, -587.0, 40.8), 'kartaview-1881616617': (68.9, -291.4, 203.2),
    'mapillary-2942495416037836': (247.9, -897.4, 303.1), 'mapillary-1101423859379720': (795.5, 244.7, 51.8),
    'kartaview-1877518697': (162.7, -979.3, 136.9), 'mapillary-463908678174175': (29.5, -1041.4, 33.8),
}
OWN = {
    'map-raffles-start': ('mapillary-920245798816672', 650, -734, 274),
    'map-raffles-bend': ('mapillary-322001899339434', 333, -816, 305),
    'map-esplanade-drive': ('mapillary-1212595474771323', 204, -866, 200),
    'map-fullerton-south': ('mapillary-1110855958668626', 47, -229, 203),
    'map-bayfront-link': ('kartaview-1881235305', 517, 156, 123),
    'map-bayfront-mid': ('kartaview-1881595769', 776, -54, 31),
    'map-bayfront-north': ('mapillary-509005964479987', 833, -155, 16),
    'map-olympic-walk': ('mapillary-452394823277841', 340, 292, 24),
    'map-sheares-link': ('kartaview-1881471113', 754, 80, 118),
}
EXTRA_VIEWS = ['mapillary-472645427316481', 'mapillary-908325939741891', 'mapillary-1440343481202100', 'mapillary-1614799753742227',
               'mapillary-3824089224377045', 'mapillary-2800655756793050-fwd', 'mapillary-611923273980751',
               'mapillary-2519821961762240', 'commons-128087161', 'mapillary-2028344664491658', 'mapillary-4731410660463689']


def ahead(x, z, b, w=240):
    r = np.radians(b); cx, cz = x + 60 * np.sin(r), z - 60 * np.cos(r); h = w * 9 / 16
    return [round(float(v), 1) for v in (cx - w / 2, cz - h / 2, cx + w / 2, cz + h / 2)]


def load(path, cat):
    head, Q = decode_plants(open(path, 'rb').read())
    Q['sp'] = np.array([cat[s].index for s in head['species']])[Q['sp']]
    return Q


def draw(img, X, Z, R):
    for a, b, r in zip(X.astype(int), Z.astype(int), R.astype(int)):
        cv2.circle(img, (int(a), int(b)), max(1, int(r)), 1, -1)


def corridor_metrics(cor, cat, sets):
    spec = list(cat.values())
    T = np.array([s.is_tree for s in spec]); CR = np.array([s.crown for s in spec]); HT = np.array([s.height for s in spec])
    out = {'_doc': 'Plants inside each authored zone. canopyShare = share of the zone\'s non-building ground under crowns; raceTrees survive race clearance.'}
    open_ = (cor.dist['building'] > 0) & (cor.dist['water'] > 0)
    zi = cor.zone[::2, ::2]; op = open_[::2, ::2]
    table = {st['id']: {} for st in cor.stretches}
    for name, Q in sets.items():
        x, z = Q['x'], Q['z']; ins = cor.inside(x, z)
        zone = np.where(ins, cor.at(x, z, cor.zone), -1)
        t = T[Q['sp']]; rad = CR[Q['sp']] * Q['scale'] * Q['spread'] / 2; h = HT[Q['sp']] * Q['scale']
        kept = ~cor.at(x, z, cor.race)
        cover = np.zeros_like(zi, np.uint8)
        draw(cover, (x[ins & t] - cor.g.x0), (z[ins & t] - cor.g.z0), rad[ins & t])
        out[name] = {'trees': int((ins & t).sum()), 'understory': int((ins & ~t).sum()), 'raceTrees': int((ins & t & kept).sum()),
                     'raceUnderstory': int((ins & ~t & kept).sum()), 'canopyShare': round(float(cover[op & (zi >= 0)].mean()), 3),
                     'meanHeightM': round(float(h[ins & t].mean()), 1), 'rankOver1': int((ins & (Q['rank'] > 1)).sum())}
        for i, st in enumerate(cor.stretches):
            s = zone == i; st_ = s & t
            sp = Counter(spec[k].id for k in Q['sp'][st_]).most_common(3)
            pts = np.stack([x[st_], z[st_]], 1)
            gap = float(np.median(cKDTree(pts).query(pts, 2)[0][:, 1])) if len(pts) > 2 else None
            m = op & (zi == i)
            table[st['id']][name] = {'trees': int(st_.sum()), 'raceTrees': int((st_ & kept).sum()), 'understory': int((s & ~t).sum()),
                                     'heightM': round(float(np.median(h[st_])), 1) if len(pts) else None,
                                     'gapM': round(gap, 1) if gap else None, 'canopyShare': round(float(cover[m].mean()), 2) if m.any() else 0,
                                     'top': [k for k, _ in sp]}
    out['stretches'] = table
    return out


def maps(out, cor, M, cat, cover, grid, now, prev):
    views = [{'name': 'map-corridor', 'ref': None, 'rect': [-100, -1000, 1000, 380]},
             {'name': 'map-corridor-north', 'ref': 'mapillary-1440343481202100', 'rect': [60, -1000, 1000, -470]},
             {'name': 'map-corridor-south', 'ref': 'mapillary-3824089224377045', 'rect': [-50, -300, 1150, 375]},
             {'name': 'map-commons-74961369', 'ref': 'commons-74961369', 'rect': [-400, -1000, 400, -550]},
             {'name': 'map-commons-129336236', 'ref': 'commons-129336236', 'rect': [600, -400, 2000, 388]},
             {'name': 'map-gardens-aerial', 'ref': None, 'rect': [800, -150, 1700, 356]},
             {'name': 'map-padang-courts', 'ref': 'commons-74961369', 'rect': [-260, -800, 100, -597]},
             {'name': 'map-marina-east', 'ref': None, 'rect': [900, -1000, 2000, -381]}]
    views += [{'name': n, 'ref': r, 'rect': ahead(x, z, b)} for n, (r, x, z, b) in OWN.items()]
    views += [{'name': 'map-' + r, 'ref': r, 'rect': ahead(*v)} for r, v in FOCUS.items()]
    for d in ('shots', 'prev'):
        os.makedirs(os.path.join(out, d), exist_ok=True)
    rows = []
    for v in views:
        for d, Q in (('shots', now), ('prev', prev)):
            render(os.path.join(out, d, v['name'] + '.jpg'), v['rect'], M, Q, list(cat), cat, cover, grid, legend=False, outline=cor.L.race)
        rows.append({'name': v['name'], 'ref': v['ref'], 'camera': {'kind': 'top-down', 'north': 'up', 'rect': v['rect']}})
    own = {s: st['id'] for st in cor.stretches for s in st['refs']}
    for r in [o[0] for o in OWN.values()] + EXTRA_VIEWS:
        rows.append({'name': r, 'ref': r, 'stretch': own.get(r), 'camera': 'ref'})
    return rows


def fix_metrics(cor, groves, cat, sets):
    """Numbers behind the open-street, garden and clearance corrections."""
    spec = list(cat.values())
    T = np.array([s.is_tree for s in spec]); CR = np.array([s.crown for s in spec]); HT = np.array([s.height for s in spec])
    M = cor.M
    out = {'_doc': 'open: trees inside each corrected band; midRoadClear = share of the middle half of the carriageway along the line without crown cover. '
                   'groves: crown cover of non-building, non-water ground, overall and where measured cover is above 0.5 or below 0.2.', 'open': {}, 'groves': {}}
    prep = {}
    for name, Q in sets.items():
        t = T[Q['sp']]
        prep[name] = (Q['x'][t], Q['z'][t], CR[Q['sp'][t]] * Q['scale'][t] * Q['spread'][t], HT[Q['sp'][t]] * Q['scale'][t])
    for e in cor.cfg.get('open', []):
        row = out['open'][e['id']] = {}
        P, D, _, _ = resample(e['line'], 4.0)
        N = np.stack([D[:, 1], -D[:, 0]], 1)
        offs = np.arange(-30, 30.1, 0.5)
        mid = []
        for p, n in zip(P, N):
            on = M.dist('road', p[0] + n[0] * offs, p[1] + n[1] * offs, 5) <= 0
            edges = np.flatnonzero(np.diff(np.concatenate([[0], on.astype(int), [0]])))
            for a, b in zip(edges[::2], edges[1::2]):
                if b - a >= 12:
                    q = (b - a) // 4
                    mid += [p + n * o for o in offs[a + q:b - q:2]]
        mid = np.array(mid).reshape(-1, 2)
        for name, (x, z, w, h) in prep.items():
            along, left, _, _, _, total = frame(e['line'], x, z)
            s = (along >= 0) & (along <= total) & (np.abs(left) <= e['reach'])
            s &= {'left': left > 0, 'right': left < 0}.get(e.get('side'), True)
            near = np.flatnonzero((along > -40) & (along < total + 40) & (np.abs(left) < 80))
            clear = None
            if e.get('sky') and len(mid):
                covered = np.zeros(len(mid), bool)
                for i in near:
                    covered |= np.hypot(mid[:, 0] - x[i], mid[:, 1] - z[i]) < w[i] / 2
                clear = round(1 - float(covered.mean()), 2)
            row[name] = {'trees': int(s.sum()), 'crownM': round(float(np.median(w[s])), 1) if s.any() else None,
                         'heightM': round(float(np.median(h[s])), 1) if s.any() else None, 'midRoadClear': clear}
    c = M.cgrid
    xs, zs = c.centers()
    for n, (m, g) in enumerate(groves.regs, 1):
        x0, z0, x1, z1 = g.bounds
        (r0, c0), (r1, c1) = c.idx(x0, z0), c.idx(x1, z1)
        X, Z = np.meshgrid(xs[c0:c1 + 1], zs[r0:r1 + 1])
        reg = (groves.idx[r0:r1 + 1, c0:c1 + 1] == n) & (M.grid.at(M.bmask, X, Z) == 0) & (M.dist('water', X.ravel(), Z.ravel(), 5).reshape(X.shape) > 0)
        meas = M.measured[r0:r1 + 1, c0:c1 + 1]
        row = out['groves'][m['id']] = {'measured': round(float(meas[reg].mean()), 3)}
        for name, (x, z, w, h) in prep.items():
            s = (x > x0 - 30) & (x < x1 + 30) & (z > z0 - 30) & (z < z1 + 30)
            img = np.zeros(reg.shape, np.uint8)
            draw(img, (x[s] - c.x0) / c.step - c0, (z[s] - c.z0) / c.step - r0, np.round(w[s] / 2 / c.step))
            ins = s & (groves.at(x, z) == n)
            dp = M.dist('path', x[ins], z[ins], 20)
            row[name] = {'cover': round(float(img[reg].mean()), 3), 'onMeasured': round(float(img[reg & (meas > .5)].mean()), 2),
                         'offMeasured': round(float(img[reg & (meas < .2)].mean()), 2),
                         'trunksWithin3mOfPath': round(float((dp < 3).mean()), 2) if ins.any() else 0}
    out['clearance'] = {}
    for name, (x, z, w, h) in prep.items():
        de, dc = M.exit_dist(x, z), M.court_dist(x, z)
        Q = sets[name]
        inside = M.violations(Q['x'], Q['z'], 'tree')
        out['clearance'][name] = {'plantsInBuildings': inside['building']['inside'] + inside['deck']['inside'], 'plantsInMrt': inside['mrt']['inside'],
                                  'crownsOverExits': int((de < w * 0.35).sum()), 'crownsOverCourts': int((dc < w * 0.25).sum())}
    return out
