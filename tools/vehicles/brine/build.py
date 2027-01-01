"""Bake Brine.

  tools/vehicles/brine/build.sh [--draft] [--clay out.jpg]
"""
import argparse, json, os, struct
from ck import pack, preview
from ck.mesh import merge
from ck.rig import MAX_Y
import brine as mod

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))


def add_extra(path, extra):
    """Record the adapted joint positions and claw axes in the asset header."""
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[4:8])[0]
    head = json.loads(b[8:8 + n])
    head.update(extra)
    js = json.dumps(head, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    open(path, 'wb').write(b[:4] + struct.pack('<I', len(js)) + js + b[8 + n:])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--draft', action='store_true', help='coarser grid and 512 texture')
    ap.add_argument('--clay', help='only write a quick clay turnaround to this path')
    ap.add_argument('--out')
    a = ap.parse_args()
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
    add_extra(out, cr.extra)
    stats['parts'] = {p.name: [len(p.meshes[l].f) * (2 if p.card else 1) if l in p.meshes else 0 for l in range(3)] for p in cr.parts}
    if stats['boundsMax'][1] > MAX_Y:
        print(f'WARNING: top {stats["boundsMax"][1]} exceeds FIT.maxRacerY {MAX_Y}')
    for got, lim in zip(stats['triangles'], cr.budget):
        if got > lim:
            print(f'WARNING: {got} triangles exceeds budget {lim}')
    json.dump(stats, open(os.path.join(dbg, 'stats.json'), 'w'), indent=1)
    print(json.dumps(stats))


if __name__ == '__main__':
    main()
