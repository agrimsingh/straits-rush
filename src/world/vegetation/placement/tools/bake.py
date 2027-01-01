#!/usr/bin/env python3
"""Bake city vegetation placement. See ../README.md."""
import argparse
import glob
import hashlib
import json
import os
import shutil
import subprocess
import time
from collections import Counter

import numpy as np

from adapters import load_city, load_footprints
from base import BASE, load_base, save_base
from canopy import CANOPY, JOINS, fit_canopy
from citywide import apply_citywide
from corridor import Corridor
from layout import LAYOUTS, apply_layouts, load_layouts
from live import Live, apply_live
from common import BAKE_AREA, HOME, REPO, SLICE_AREA, load_catalog
from encode import encode_plants
from ground import build_ground
from masks import Masks
from edits import apply_edits, keep_clear
from masses import Groves, fill_masses
from overrides import apply_overrides
from planting import Planter
from routes import Routes
from sightlines import measure
from verges import VERGES, fill_verges

DEFAULT_STORE = '.cache/studio'


def parse_rect(s):
    return tuple(float(v) for v in s.split(','))


def parser():
    ap = argparse.ArgumentParser(description=__doc__)
    store = os.environ.get('STORE', DEFAULT_STORE)
    ap.add_argument('--data', default=os.path.join(store, 'internal/data'), help='dir with processed/, staging/, raw/')
    ap.add_argument('--interim', default=None, help='interim greenery cache (default <data>/raw/vegetation)')
    ap.add_argument('--guides', default=os.path.join(store, 'internal/studio/guides'))
    ap.add_argument('--buildings', default='public/__cursor/assets/buildings/city.json',
                    help="buildings bake whose footprints are all kept clear; '' uses geo buildings only")
    ap.add_argument('--extra', action='append', default=[], help='extra layer dir overriding others')
    ap.add_argument('--no-staging', action='store_true')
    ap.add_argument('--live', default=os.path.join(REPO, 'out/placement/live'),
                    help="live roads and race clearance exported by export-live.ts (rerun when missing or stale); '' uses geo centrelines")
    ap.add_argument('--track', default='all', help="track whose race clearance is exported; 'all' takes every in-city track")
    ap.add_argument('--refresh', action='store_true', help='export live roads and race clearance again')
    ap.add_argument('--overrides', default=os.path.join(HOME, 'overrides.json'), help="hand corrections applied last; '' disables")
    ap.add_argument('--layouts', default=LAYOUTS, help="folder of hand-authored layouts replacing generated planting; '' disables")
    ap.add_argument('--corridor', default=os.path.join(HOME, 'corridor.json'), help="authored stretches; '' disables")
    ap.add_argument('--routes', default=os.path.join(HOME, 'routes.json'), help="corridor treatment along every race route; '' disables")
    ap.add_argument('--verges', default=VERGES, help="fill for photographed verges beside race routes; '' disables")
    ap.add_argument('--canopy', default=CANOPY, help="canopy fitted to measured cover and height on the most visible stretches; '' disables")
    ap.add_argument('--base', default=BASE, help="reviewed generated planting used in place of a fresh generation; '' generates afresh")
    ap.add_argument('--save-base', default=None, help='write the generated planting here, for use as --base')
    ap.add_argument('--rules', default=os.path.join(HOME, 'rules.json'))
    ap.add_argument('--area', type=parse_rect, default=BAKE_AREA, help='minX,minZ,maxX,maxZ')
    ap.add_argument('--out', default=os.path.join(REPO, 'public/__cursor/assets/vegetation/placement'))
    ap.add_argument('--work', default=os.path.join(REPO, 'out/placement'), help='scratch dir for metrics and maps')
    ap.add_argument('--stage', default=None, help='also copy the output here')
    ap.add_argument('--seed', type=int, default=1)
    return ap


def write(path, data):
    tmp = path + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(data)
    os.replace(tmp, path)


def pending_specs(d):
    """Copy track specs of routes still on their own wip/tracks-<id> branch, so their clearance is exact before they land."""
    out = os.path.join(d, 'specs')
    shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
    git = lambda *a: subprocess.run(['git', *a], cwd=REPO, capture_output=True, text=True)
    for ref in git('for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin/wip/tracks-*').stdout.split():
        tid = ref.split('wip/tracks-')[1]
        if os.path.exists(os.path.join(REPO, 'src/tracks', tid, 'track.ts')):
            continue
        r = git('show', f'{ref}:src/tracks/{tid}/track.json')
        if r.returncode == 0:
            open(os.path.join(out, tid + '.json'), 'w').write(r.stdout)
    return out


def live_stamp(track, specs=''):
    """Fingerprint of what the live export is built from."""
    h = hashlib.md5(track.encode())
    for f in sorted(glob.glob(os.path.join(specs, '*.json'))) if specs else []:
        h.update(open(f, 'rb').read())
    pats = ['src/tracks/**/*', 'src/sim/track/*.ts', 'src/world/roads/**/*.ts', 'src/world/trackside/**/*.ts', 'src/world/landmarks/**/*.ts',
            'src/world/vegetation/runtime/clearing.ts', 'src/world/vegetation/placement/tools/export-*.ts',
            'public/__cursor/assets/roads/**/*', 'public/__cursor/assets/geo/manifest.json']
    for pat in pats:
        for f in sorted(glob.glob(os.path.join(REPO, pat), recursive=True)):
            if os.path.isfile(f) and '.test.' not in f:
                h.update(os.path.relpath(f, REPO).encode())
                h.update(open(f, 'rb').read() if f.endswith(('.ts', '.json')) else str(os.path.getsize(f)).encode())
    return h.hexdigest()


def ensure_live(d, track='all', refresh=False):
    d = os.path.abspath(d)
    specs = pending_specs(d) if track == 'all' else ''
    stamp, mark = live_stamp(track, specs), os.path.join(d, 'stamp.txt')
    if refresh or not os.path.exists(os.path.join(d, 'live.json')) or not os.path.exists(mark) or open(mark).read() != stamp:
        subprocess.run(['npm', 'run', 'headless', '--', 'src/world/vegetation/placement/tools/export-live.ts', d, track, specs], cwd=REPO, check=True)
        open(mark, 'w').write(stamp)


def open_city(a):
    city = load_city(a['data'], a['interim'] or os.path.join(a['data'], 'raw/vegetation'), a['extra'], not a['no_staging'], a['guides'])
    rules = json.load(open(a['rules']))
    if city.canopy_calibrated:
        rules['areas'].update(rules['geoTrees']['canopy'])
    if a.get('buildings') and os.path.exists(a['buildings']):
        load_footprints(city, a['buildings'])
    if a.get('live'):
        ensure_live(a['live'], a.get('track', 'all'), a.pop('refresh', False))
        apply_live(city, Live(a['live']), rules)
    return city, rules


def furnish(city, M, rules, cat, a):
    pl = Planter(city, M, rules, cat, tuple(a['area']), a['seed'])
    cor = Corridor(pl, a['corridor']) if city.live and a.get('corridor') else None
    pl.groves = Groves(pl, cor.cfg.get('masses', [])) if cor else None
    pl.overrides = json.load(open(a['overrides'])) if a.get('overrides') else {}
    pl.layouts = load_layouts(a.get('layouts'))
    pl.verges_path = a.get('verges')
    pl.canopy_path, pl.guides = a.get('canopy'), a.get('guides')
    pl.base_path, pl.save_base = a.get('base'), a.get('save_base')
    pl.routes = Routes(pl, a['routes'], cor, os.path.join(a.get('guides') or '', 'tracks-centrelines.json')) if city.live and a.get('routes') else None
    return pl, cor


def complete(pl, cor):
    if cor:
        fill_masses(pl, pl.groves)
    if pl.routes:
        pl.routes.plant()
    apply_citywide(pl)
    if cor:
        apply_edits(pl, cor.cfg)
    keep_clear(pl)
    P = pl.finish()
    if cor:
        P = cor.calm_beds(P)
    if pl.save_base and pl.city.live:
        save_base(pl, pl.save_base, P)
    if pl.base_path and pl.city.live and os.path.exists(pl.base_path) and not getattr(pl, 'held', None):
        P = load_base(pl, pl.base_path, P)
    views = pl.overrides.get('sightlines')
    before = measure(views, pl.cat, P) if views else {}
    P = apply_overrides(pl, P, pl.overrides)
    # Corrections marked late "after" edit the finished fill, so the fill itself ignores them.
    every = pl.overrides
    pl.overrides = dict(every, zones=[e for e in every.get('zones', []) if e.get('late') not in ('after', 'canopy')])
    P = fill_verges(pl, cor, P, pl.verges_path)
    pl.overrides = every
    P = apply_overrides(pl, P, pl.overrides, late=True)
    P = fit_canopy(pl, cor, P, pl.canopy_path, pl.guides)
    P = apply_layouts(P, pl.layouts, pl.cat, pl.city.ground_y, pl.area, pl.stats)
    pl.sightlines = {k: {'before': before[k], 'after': v} for k, v in measure(views, pl.cat, P).items()} if views else {}
    return P


def main(argv=None):
    a = parser().parse_args(argv)
    if a.live:
        ensure_live(a.live, a.track, a.refresh)
        a.refresh = False
    t0 = time.time()
    log = lambda m: print(f'[{time.time() - t0:6.1f}s] {m}', flush=True)
    cat = load_catalog()
    city, rules = open_city(vars(a))
    log(json.dumps(city.report))
    M = Masks(city, rules)
    log('masks built')
    pl, cor = furnish(city, M, rules, cat, vars(a))
    pl.survey(); log(f'surveyed {len(pl.rows)}')
    if cor:
        cor.plant(); log(f'+ corridor {len(pl.rows)}')
    pl.streets(); log(f'+ streets {len(pl.rows)}')
    pl.accents()
    pl.geo_planting()
    pl.areas(); log(f'+ areas {len(pl.rows)}')
    P = complete(pl, cor); log(f'+ canopy masses and corrections {len(P["x"])}')
    source = 'vegetation-placement baker; ' + '; '.join(f'{k}={v}' for k, v in city.sources.items())
    plants = encode_plants(P, list(cat), source)
    ground, g, cells = build_ground(city, M, pl, P, cat, rules, a.area)
    os.makedirs(a.out, exist_ok=True)
    write(os.path.join(a.out, 'ground.bin'), ground)
    write(os.path.join(a.out, 'plants.bin'), plants)
    files = ['ground.bin', 'plants.bin']
    if pl.canopy_joins is not None:
        write(os.path.join(a.out, JOINS), json.dumps(pl.canopy_joins, separators=(',', ':')).encode())
        files.append(JOINS)
    if a.stage:
        os.makedirs(a.stage, exist_ok=True)
        for n in files:
            shutil.copyfile(os.path.join(a.out, n), os.path.join(a.stage, n))
    ids = list(cat)
    is_t = np.array([c.is_tree for c in cat.values()])[P['sp']]
    sl = (P['x'] >= SLICE_AREA[0]) & (P['x'] < SLICE_AREA[2]) & (P['z'] >= SLICE_AREA[1]) & (P['z'] < SLICE_AREA[3])
    log(f'{len(P["x"])} plants, {int(is_t.sum())} trees ({int((sl & is_t).sum())} in slice), '
        f'{(len(plants) + len(ground)) / 1e6:.2f} MB')
    print(dict(pl.stats))
    print('by src', Counter(P['src'].tolist()))
    print(Counter(ids[i] for i in P['sp']).most_common())
    os.makedirs(a.work, exist_ok=True)
    np.savez_compressed(os.path.join(a.work, 'plants.npz'), **P)
    np.save(os.path.join(a.work, 'cover.npy'), cells)
    json.dump(dict(grid=[g.x0, g.z0, g.step], report=city.report, stats=dict(pl.stats), survey=pl.survey_log,
                   unmapped=dict(pl.unmapped), corridor=cor.summary if cor else {}, routes=pl.routes.summary if pl.routes else {}, verges=pl.verges, vergeCover=pl.verge_cover, canopy=pl.canopy, sightlines=pl.sightlines,
                    area=a.area, seconds=round(time.time() - t0, 1), data=a.data, out=a.out, args=vars(a)),
              open(os.path.join(a.work, 'bake.json'), 'w'))


if __name__ == '__main__':
    main()
