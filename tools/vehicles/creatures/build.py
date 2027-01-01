"""Build a creature.

  tools/vehicles/creatures/run.sh <id> [--draft] [--clay out.jpg]
"""
import argparse, importlib, json, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))

from ck import pack, preview
from ck.mesh import merge
from ck.rig import MAX_Y, TAIL_PORT, TAIL_PORT_Z


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('id')
    ap.add_argument('--draft', action='store_true', help='coarser grid and 512 texture')
    ap.add_argument('--clay', help='only write a quick clay turnaround to this path')
    ap.add_argument('--out')
    a = ap.parse_args()
    mod = importlib.import_module(f'creatures.{a.id}')
    cr = mod.build()
    if a.draft:
        cr.res = 512
    if a.clay:
        cr.build_meshes(draft=a.draft)
        ms = [p.meshes[0] for p in cr.parts if 0 in p.meshes and not p.card]
        m = merge(ms)
        lo, hi = m.v.min(0), m.v.max(0)
        preview.sheet(m, (lo + hi) / 2, (hi - lo).max() * 1.05, a.clay, views=((0, 0), (35, 12), (90, 0), (160, 20)), px=600, cols=2)
        return
    lods = cr.run(draft=a.draft)
    out = a.out or os.path.join(ROOT, 'public/__cursor/assets/vehicles/racers', cr.id, cr.id + '.bin')
    dbg = os.path.join(ROOT, 'out/creatures', cr.id)
    stats = pack.write(cr, lods, out, dbg)
    stats['parts'] = {p.name: [len(p.meshes[l].f) * (2 if p.card else 1) if l in p.meshes else 0 for l in range(3)] for p in cr.parts}
    if stats['boundsMax'][1] > MAX_Y:
        print(f'WARNING: top {stats["boundsMax"][1]} exceeds FIT.maxRacerY {MAX_Y}')
    v = lods[0].v
    hw, lo, hi = TAIL_PORT
    j = [i for i, n in enumerate(cr.skel.names) if n.startswith('tail')]
    if j:
        own = (lods[0].attrs['w'] * np.isin(lods[0].attrs['j'], j)).sum(1)
        m = (v[:, 2] > TAIL_PORT_Z[0]) & (v[:, 2] < TAIL_PORT_Z[1]) & (own > 0.8)
        if m.any():
            q = v[m]
            stats['tailPort'] = [round(float(abs(q[:, 0]).max()), 3), round(float(q[:, 1].min()), 3), round(float(q[:, 1].max()), 3)]
            x_, a_, b_ = stats['tailPort']
            if x_ > hw or a_ < lo or b_ > hi:
                print(f'WARNING: tail section {stats["tailPort"]} exceeds FIT.tailPort {TAIL_PORT}')
    for got, lim in zip(stats['triangles'], cr.budget):
        if got > lim:
            print(f'WARNING: {got} triangles exceeds budget {lim}')
    json.dump(stats, open(os.path.join(dbg, 'stats.json'), 'w'), indent=1)
    print(json.dumps(stats))


if __name__ == '__main__':
    main()
