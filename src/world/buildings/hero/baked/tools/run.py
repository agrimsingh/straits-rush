"""Driver for a baked site.
  python run.py <site> count
  python run.py <site> render <views.json> <outdir> [--only=a,b] [--scale=.5] [--samples=32]
  python run.py <site> bake <workdir> [--size=2048] [--lsize=1024] [--q=1] [--fast]
  python run.py <site> export <workdir> [same sizes] [--fast]
The site module sites/<site>/build.py provides SITE, build(k) and optionally GAIN, TUNE, context(k), env().
BAKED_REUSE=1 resumes an interrupted bake."""
import sys, os, json, math, importlib, argparse, time
HERE = os.path.dirname(os.path.abspath(__file__))
import bpy
import numpy as np

ap = argparse.ArgumentParser(); ap.add_argument('site'); ap.add_argument('cmd'); ap.add_argument('args', nargs='*')
ap.add_argument('--only', default=''); ap.add_argument('--scale', type=float, default=.6); ap.add_argument('--samples', type=int, default=32)
ap.add_argument('--size', type=int, default=2048); ap.add_argument('--lsize', type=int, default=0); ap.add_argument('--q', type=float, default=1)
ap.add_argument('--fast', action='store_true'); ap.add_argument('--exposure', type=float, default=0)
ap.add_argument('--out', default=os.path.join(HERE, '../../../../../../public/__cursor/assets/buildings/hero'))
A = ap.parse_args()
sys.path[:0] = [HERE, os.path.join(HERE, '..', '..', 'sites', A.site)]
import scene as S, bake, export
from kit import Kit
B = importlib.import_module('build'); site = B.SITE


def local(p):
    (ox, oz), (ux, uz) = site['origin'], site['axis']; dx, dz = p[0] - ox, p[2] - oz
    return (dx * ux + dz * uz, -(-dx * uz + dz * ux), p[1] - site['ground'])


def ldir(d):
    ux, uz = site['axis']; return (d[0] * ux + d[2] * uz, -(-d[0] * uz + d[2] * ux), d[1])


def make():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k = Kit(site.get('seed', 1)); t = time.time(); B.build(k); k.attach_late()
    print(f'[baked] built in {time.time() - t:.0f}s: {sum(len(x[2]) for L in k.hi.values() for x in L)} source tris, lods {[k.tris(m) for m in (1, 2, 4)]}', flush=True)
    return k


def render(k):
    views, out = json.load(open(A.args[0])), A.args[1]; os.makedirs(out, exist_ok=True)
    sc = S.reset(); S._models.clear(); lib = S.Lib(k.mats)
    for g in k.groups: S.hi_object(k, lib, g); S.props(k, g)
    L = S.add_lights(k); sun = None
    if hasattr(B, 'context'):
        c = Kit(); B.context(c); cl = S.Lib(c.mats); S.hi_object(c, cl, 0)
    for v in views:
        if A.only and v['name'] not in A.only.split(','): continue
        night = v['time'] >= 19.3 or v['time'] < 7
        if sun: bpy.data.objects.remove(sun); sun = None
        bake.show(L, night); lib.lights(1 if night else .08)
        if night: S.sky((.25, .3, .45), .12)
        else:
            a = (v['time'] - 7.05) / 12.1 * math.pi; d = np.array([math.cos(a), math.sin(a), -.25]); d /= np.linalg.norm(d)
            if site.get('hdri'): S.sky(strength=.8, hdri=site['hdri'])
            else: S.sky((.75, .85, 1.), 1.0)
            sun = S.sun(ldir(d), 3.2)
        b, p = math.radians(v['b']), math.radians(v['p'])
        S.camera(local(v['pos']), ldir((math.sin(b) * math.cos(p), math.sin(p), -math.cos(b) * math.cos(p))), v['fov'], int(v['w'] * A.scale), int(v['h'] * A.scale))
        S.render(f"{out}/{v['name']}.jpg", A.samples, A.exposure + (1.5 if night else 0))


def main():
    k = make()
    if A.cmd == 'render': return render(k)
    if A.cmd == 'count':
        by = {}
        for c in k.charts:
            q = by.setdefault(c.mat.name, [0, 0, 0, 0]); q[0] += 1; q[1] += c.w * c.h * c.dens ** 2
            for p in c.parts: q[2] += len(p[4]) if p[0] & 1 else 0; q[3] += len(p[4]) if p[0] & 2 else 0
        for n, q in sorted(by.items(), key=lambda x: -x[1][1])[:40]: print(f'{n:12s} charts {q[0]:5d} area {q[1]:7.0f} tris {q[2]:6d} {q[3]:5d}')
        print('total charts', len(k.charts), 'area', round(sum(q[1] for q in by.values())), 'lights', len(k.lights)); return
    work = A.args[0]; ls = A.lsize or A.size // 2
    if A.cmd == 'export': os.environ['BAKED_REUSE'] = '1'
    bk = bake.Baker(k, A.size, ls, work, A.q); R = bk.all()
    maps = export.compose(k, R, A.size, ls, getattr(B, 'GAIN', None))
    export.write_site(k, site, maps, work, os.path.abspath(A.out), A.fast, getattr(B, 'TUNE', None), B.env() if hasattr(B, 'env') else None)
    json.dump([S.fetch.info(i) for i in sorted(S.USED | set(site.get('sources', ())))], open(f'{work}/sources.json', 'w'), indent=1)


main()
