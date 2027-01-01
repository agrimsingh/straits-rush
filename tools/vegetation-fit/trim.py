"""Refit oversized trees beside each race route to the corridor survey and street photos.

python3 trim.py --survey corridor-planting.json --world DIR --live DIR --out DIR [--style fit|lean] [track ...]
"""
import argparse, collections, json, math, os
import numpy as np
from site_model import World, rng_of, mid, u01
import occl

HERE = os.path.dirname(os.path.abspath(__file__))
# Per model variant: height, crown, clear trunk, crown centre x, z. Bounds run about 12% past the leafy mass.
MODELS = json.load(open(os.path.join(HERE, 'models.json')))
BOUND = 1.12
# Stretches with hand-laid planting or no street.
OWNED = {
    'skyline-glide': [(960, 1320), (1580, 3760), (3925, 4115)],
    'river-run': [(240, 870)],
    'chinatown-sprint': [(390, 980), (1745, 2045)],
    'marina-night': [(0, 300), (480, 1600), (3935, 4350)],
}
NAMED = {'Hopea odorata': 'hopea', 'Sterculia parviflora': 'sterculia', 'Samanea saman': 'rain-tree', 'Pterocarpus indicus': 'angsana',
         'Peltophorum pterocarpum': 'yellow-flame', 'Tabebuia rosea': 'trumpet-tree', 'Khaya senegalensis': 'mahogany',
         'Xanthostemon chrysanthus': 'hopea', 'Planchonella obovata': 'hopea', 'Sindora wallichii': 'tembusu',
         'Dipterocarpus alatus': 'hopea', 'Agathis robusta': 'young-street-tree', 'Gnetum gnemon': 'young-street-tree',
         'Tristaniopsis merguensis': 'young-street-tree'}
BIAS = {'young-street-tree': 0.2, 'sea-almond': 0.1, 'gelam': 0.15}
TUNE = json.load(open(os.path.join(HERE, 'tune.json')))
# pick: place in the surveyed range. tol: oversize ignored. brush: metres a crown may reach into a facade.
# cap: widest crown for trees without evidence that hide facades. thin: least spacing as a share of the surveyed one.
STYLES = {
    'fit': dict(pick=(0.3, 0.8), tol=1.1, brush=4.0, cap=None, thin=0.6, k=1.0),
    'lean': dict(pick=(0.0, 0.5), tol=1.05, brush=2.5, cap=None, thin=0.8, k=0.9),
}


def cost(sp, h, c):
    H, C = MODELS[sp][0][:2]
    k = h / H
    return abs(math.log(k)) + abs(math.log(c * BOUND / (C * k))) * 1.6 + (2 if k < 0.6 or k > 1.5 else 0) + BIAS.get(sp, 0)


def choose(now, want, form, h, c):
    if want in MODELS and cost(want, h, c) < 0.9:
        return want
    if now in MODELS and cost(now, h, c) < 0.45:
        return now
    if 'spread' in form or 'broad' in form:
        pool = ['yellow-flame', 'angsana', 'sea-almond', 'tembusu']
    elif any(w in form for w in ('dense', 'oval', 'conical', 'narrow', 'upright')):
        pool = ['hopea', 'mahogany', 'young-street-tree', 'sterculia', 'tembusu', 'pulai']
    else:
        pool = ['tembusu', 'trumpet-tree', 'sterculia', 'yellow-flame', 'hopea', 'young-street-tree']
    return min(pool, key=lambda s: cost(s, h, c))


def heading(sp, v, d, jitter):
    """Turn the model so its crown centre leans along d."""
    cx, cz = MODELS[sp][v][3:5]
    return math.atan2(cz, cx) - math.atan2(d[1], d[0]) + jitter


def lanes(track, survey):
    """Surveyed rows as (s0, s1, side, band, trees or 'none', key, tune)."""
    out = []
    for sg in survey['tracks'][track]['segments']:
        med = isinstance(sg.get('median'), dict) and isinstance(sg['median'].get('trees'), dict)
        for lane in ('left', 'median', 'right'):
            key = f"{sg['id']}-{lane}"
            tu = TUNE.get(key, {})
            sd = sg.get(lane)
            if not isinstance(sd, dict) or (lane == 'median' and not med):
                continue
            if tu.get('skip'):
                out.append((sg['s0'], sg['s1'], 'left' if lane == 'left' else 'right', (0, 40), 'skip', key, tu))
                continue
            t = tu.get('trees', sd.get('trees'))
            if t != 'none' and not (isinstance(t, dict) and rng_of(t.get('heightM')) and rng_of(t.get('crownWidthM')) and 'palm' not in str(t.get('crown'))):
                continue
            band = tu.get('band', (0, 10) if lane == 'median' else (10, 28) if lane == 'right' and med else (0, 20))
            s0, s1 = tu.get('span', (sg['s0'], sg['s1']))
            out.append((s0, s1, 'left' if lane == 'left' else 'right', band, t, key, tu))
    return out


def build(track, a):
    st = STYLES[a.style]
    W = World(a.world, track, a.live)
    R = W.route
    owned = lambda s: any(s0 <= s < s1 for s0, s1 in OWNED.get(track, []))
    tab = W.w['species']
    trees = []
    for r in W.live['plants']:
        info = tab[int(r[0])]
        if info['kind'] == 'tree':
            trees.append(dict(sp=info['id'], x=r[1], y=r[2], z=r[3], h=r[4], c=r[5] / BOUND, custom=int(r[7]) & 1, hid=int(r[7]) & 2, v=int(r[8])))
    ps, pl, po = R.project(np.array([[t['x'], t['z']] for t in trees]))
    for i, t in enumerate(trees):
        g = float(W.get(W.h, t['x'], t['z']))
        t.update(i=i, s=float(ps[i]), side='left' if pl[i] else 'right', off=float(po[i]), nh=t['h'], nc=t['c'], gone=False, nsp=t['sp'],
                 free=not (t['sp'].startswith('hero') or t['hid'] or abs(t['y'] - g) > 2.5 or not W.get(W.valid, t['x'], t['z']) or owned(ps[i]) or po[i] > 40))
    arr = lambda: np.array([[t['x'], t['y'], t['z'], 0.1 if t['gone'] else t['nh'], 0.1 if t['gone'] else t['nc'] / 2, 0 if t['gone'] else t['nh'] * 0.3] for t in trees])
    V = occl.views(W, 15, owned)
    before, tot0 = occl.measure(V, arr())

    L = lanes(track, json.load(open(a.survey)))
    stats, log = collections.Counter(), collections.defaultdict(collections.Counter)

    def pick(r, key):
        u = st['pick'][0] + (st['pick'][1] - st['pick'][0]) * u01(key, 'u')
        return (r[0] + (r[1] - r[0]) * u) * st['k']

    rows = collections.defaultdict(list)
    for t in trees:
        if not t['free']:
            continue
        key = t['key'] = f"{t['x']:.1f},{t['z']:.1f}"
        hit = next((l for l in L if l[0] <= t['s'] < l[1] and l[2] == t['side'] and l[3][0] - (6 if l[3][0] == 0 else 0) <= t['off'] < l[3][1]), None)
        want, form, hr, cr, src, tu, spc = None, '', None, None, None, {}, None
        if hit:
            _, _, _, _, d, src, tu = hit
            if d == 'skip':
                continue
            if d == 'none':
                if t['off'] < tu.get('depth', 12) and not t['custom']:
                    t['gone'] = True; stats['removed'] += 1; log[src]['rm'] += 1
                continue
            hr, cr, spc = rng_of(d['heightM']), rng_of(d['crownWidthM']), rng_of(d.get('spacingM'))
            want = tu.get('sp') or NAMED.get(d.get('species')) or d.get('catalogId')
            form = str(d.get('crown', ''))
            t['over'] = d.get('overhangRoad') is True or str(d.get('overhangRoad')).startswith('yes')
        db = t['db'] = float(W.get(W.dbld, t['x'], t['z']))
        if hr:
            h, c = pick(hr, key) * tu.get('h', 1), pick(cr, key + 'c') * tu.get('c', 1)
            t['src'] = src
            if spc and not tu.get('nothin'):
                rows[src].append((t, mid(spc)))
            if t['c'] * t['h'] < h * c * st['tol'] and t['c'] < c * st['tol'] * 1.1:
                h, c = t['h'], t['c']
            else:
                h, c = min(h, t['h']), min(c, t['c'])
        elif st['cap'] and before[t['i']] > 0.02 and db < 14 and t['c'] > st['cap']:
            c = st['cap']; h = max(t['h'] * 0.8, min(t['h'], c / 0.8)); src = 'cap'
        else:
            continue
        # Crowns may brush a facade but not bury it.
        lim = max(4.0, 2 * db + st['brush'])
        if c > lim and before[t['i']] > 0.01:
            c = max(lim, c * 0.75)
        if c < t['c'] * 0.97 or h < t['h'] * 0.97:
            t.update(nh=h, nc=c, nsp=choose(t['sp'], want, form, h, c))
            stats['trimmed'] += 1; log[src]['trim'] += 1

    # Thin crowded rows to the surveyed spacing, keeping the trees nearest the road.
    for src, row in rows.items():
        kept = []
        for t, spc in sorted(row, key=lambda q: (round(q[0]['off'] / 5), q[0]['s'])):
            if any(math.hypot(t['x'] - o['x'], t['z'] - o['z']) < st['thin'] * spc for o in kept):
                t['gone'] = True; stats['thinned'] += 1; log[src]['thin'] += 1
            else:
                kept.append(t)
    for t in trees:
        keep = TUNE.get(t.get('src', ''), {}).get('keep')
        if keep is not None and not t['gone'] and u01(t['key'], 'keep') > keep:
            t['gone'] = True; stats['removed'] += 1; log[t['src']]['rm'] += 1

    drop, out, names = [], [], []
    for t in trees:
        if not t['gone'] and t['nh'] == t['h'] and t['nc'] == t['c']:
            continue
        drop += [round(t['x'], 2), round(t['z'], 2)]
        if t['gone']:
            continue
        sp = t['nsp']
        if sp not in names:
            names.append(sp)
        n = len(MODELS[sp])
        v = t['v'] % n if sp == t['sp'] else int(u01(t['key'], 'v') * n)
        f = R.frame(t['s'])[1]
        nrm = np.array([f[1], -f[0]]) * (1 if t['side'] == 'left' else -1)  # away from the road
        # Lean away from a close facade, otherwise away from the road unless the row overhangs it.
        d = -nrm if (t['db'] < t['nc'] / 2 + 2 or t.get('over')) else nrm
        hd = heading(sp, v, d, (u01(t['key'], 'j') - 0.5) * 1.2) % 6.2832
        out += [names.index(sp), v, round(t['x'], 2), round(t['z'], 2), round(t['nh'], 2), round(t['nc'], 2), round(hd, 2), len(drop) // 2 - 1]

    _, tot1 = occl.measure(V, arr())
    gain = [(b[1] + 0.5 * b[2] - c[1] - 0.5 * c[2], b[0], b[1], c[1], b[2], c[2]) for b, c in zip(tot0, tot1)]
    os.makedirs(a.out, exist_ok=True)
    json.dump(dict(species=names, drop=drop, trees=out), open(f'{a.out}/{track}.json', 'w'), separators=(',', ':'))
    f0, f1 = np.mean([b[1] for b in tot0]), np.mean([b[1] for b in tot1])
    print(track, a.style, dict(stats), f'facade hidden {f0:.3f} -> {f1:.3f}')
    if a.verbose:
        for k, v in log.items():
            print('  ', k, dict(v))
        print('  ', ' '.join(f'{int(g[1])}:{g[0] * 100:.0f}' for g in gain if g[0] > 0.02))


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    for k in ('survey', 'world', 'live', 'out'):
        p.add_argument('--' + k, required=True)
    p.add_argument('--style', default='fit'); p.add_argument('tracks', nargs='*'); p.add_argument('-v', '--verbose', action='store_true')
    a = p.parse_args()
    for tr in a.tracks or ['skyline-glide']:
        build(tr, a)
