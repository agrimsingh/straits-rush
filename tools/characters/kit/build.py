"""Builds the whole kit: tools/characters/kit/run.sh build.py [out_dir]"""
import os, shutil, sys, time
import numpy as np
from core import *
import head as HD, body as BD, garments as GM, shoes as SH, hair as HR, acc as AC, cloth as CL
from cast import HEADS, CAST
import r3 as R3, photohair as PHR

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', '..', 'public', '__cursor', 'assets', 'characters', 'kit')
BASES = dict(skin=HD.SKIN, hair=HR.HBASE, top=CL.BASE, bottom=CL.BASE, accent=CL.BASE, shoe='#8a8a8a', bag=CL.BASE)


class Kit:
    def __init__(self):
        self.parts = {}      # id -> (slot, patches | Cards, group)
        self.bodies = {}
        self.bases = {}
        self.scalp = HR.Scalp()

    def body(self, n):
        if n not in self.bodies:
            self.bodies[n] = BD.Body(n)
        return self.bodies[n]

    def part(self, id, slot, group, make):
        if id not in self.parts:
            t = time.time()
            self.parts[id] = (slot, make(), group)
            print(f'{id:22s} {time.time() - t:.1f}s', flush=True)
        return id

    def hair(self, kind, b, hd=None):
        if kind == 'tudung':
            return self.part(f'tudung_{b.name}_{hd}', 'hair', 'cloth', lambda: AC.tudung(b, f=HEADS[hd]))
        if kind in ('long', 'wavy', 'bob'):
            ob = AC.obstacle(b)
            mk = dict(long=lambda: HR.long(self.scalp, -380, 2, 7, 0.15, ob, front=1), wavy=lambda: HR.long(self.scalp, -300, 5, 12, -0.2, ob),
                      bob=lambda: HR.long(self.scalp, -125, 6, 0, 0.2, ob, bob=True))[kind]
            return self.part(f'hair_{kind}', 'hair', 'hair', mk)
        if kind in ('pony', 'bun'):
            return self.part(f'hair_{kind}', 'hair', 'hair', lambda: HR.tied(self.scalp, kind))
        return self.part(f'hair_{kind}', 'hair', 'hair', lambda: HR.short(self.scalp, kind, 1, 0.8 if kind == 'thin' else 0))

    def character(self, c, plain=False):
        if not plain and R3.has(c):
            return R3.character(self, c)
        b = self.body(c['body'])
        fem = b.fem > 0.5
        covered = c['hair'] == 'tudung'
        T = GM.TOPS[c['top']]
        bare = not covered
        ids = [self.part(f"head_{c['head']}" + (f'_{b.name}' if bare else ''), 'head', 'skin',
                         lambda: HD.build_head(HEADS[c['head']], scalp=not covered, ears=not covered, torso=b.torso_f if bare else None)[0]),
               self.hair(c['hair'], b, c['head']),
               self.part(f"{c['top']}_{b.name}", 'top', 'cloth', lambda: GM.top(b, c['top'])),
               self.part('hands_f' if fem else 'hands_m', 'body', 'skin', lambda: BD.hand(0.9 if fem else 0.97))]
        # Only uncovered skin is included.
        if T['sl'] < 0.4:
            ids.append(self.part(f'arms_{b.name}', 'body', 'skin', lambda: both(BD.limb_skin(b.arm, BD.SY - 0.12, 0.835, arm_w, (16, 14), 0 if fem else 0.6))))
        if c['bottom']:
            ids.append(self.part(f"{c['bottom']}_{b.name}", 'bottom', 'cloth', lambda: GM.bottom(b, c['bottom'])))
            hem = (GM.BOTTOMS.get(c['bottom']) or GM.SKIRTS[c['bottom']])['hem']
        else:
            hem = T['hem']   # one-piece dress
        bare_legs = hem > 0.2
        ids.append(self.part(f"{c['shoes']}{'_f' if fem else ''}{'_b' if bare_legs else ''}", 'shoes', 'cloth', lambda: SH.shoes(c['shoes'], 0.93 if fem else 1.0, bare_legs)))
        if bare_legs:
            ids.append(self.part(f'legs_{b.name}', 'body', 'skin', lambda: both(BD.limb_skin(b.leg, 0.66, 0.05, leg_w, (16, 14), 0 if fem else 0.8))))
        for a in c['acc']:
            key = a if a == 'glasses' else f'{a}_{b.name}'
            ids.append(self.part(key, 'acc', 'cloth', lambda: getattr(AC, a)(b)))
        d = {k: c[k] for k in ('id', 'sex', 'age', 'years', 'group', 'outfits', 'build', 'colors') if k in c}
        d.update(parts=ids, tints=c['colors'], recolor=c.get('recolor', True), tags=c.get('tags', []) + ['kit'])
        return d


def pack_groups(kit, size=2048):
    """Shelf-pack patches into as few shared atlases as needed."""
    atlases, owner = {}, {}
    for group in ('skin', 'cloth', 'sewn'):
        ids = [i for i, (_, _, g) in kit.parts.items() if g == group]
        bins = []
        for i in ids:
            ps = kit.parts[i][1]
            area = sum((p.P.shape[0] + 12) * (p.P.shape[1] + 12) for p in ps if p.share is None)
            for bn in bins:
                if bn[0] + area < size * size * 0.8:
                    bn[0] += area; bn[1].append(i); break
            else:
                bins.append([area, [i]])
        k = 0
        while bins:
            area, members = bins.pop(0)
            A = Atlas(size)
            for i in members:
                A.add(kit.parts[i][1])
            try:
                A.pack()
            except RuntimeError:
                for p in A.items:
                    p.uvrect = None
                if len(members) == 1:
                    raise
                bins[:0] = [[0, members[:-1]], [0, members[-1:]]]
                continue
            name = f'{group}{k}'; k += 1
            atlases[name] = A
            for i in members:
                owner[i] = name
    if any(g == 'hair' for _, _, g in kit.parts.values()):
        atlases['hair'] = HR.hair_atlas()
    if any(g == 'hair2' for _, _, g in kit.parts.values()):
        atlases['hair2'] = PHR.atlas()
    return atlases, owner


def main():
    kit = Kit()
    only = os.environ.get('KIT_ONLY')
    cast = [c for c in CAST if not only or c['id'] in only.split(',')]
    chars = [kit.character(c) for c in cast]
    atlases, owner = pack_groups(kit)
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    tex = {n: A.save(OUT, n, *((0.4, True) if n.startswith('hair') else ())) for n, A in atlases.items()}
    parts = []
    for i, (slot, src, g) in kit.parts.items():
        lods, used = {}, set()
        for l, ln in enumerate(LODS):
            if g.startswith('hair'):
                m = src.mesh(l, HR.hang_w if i.endswith(('hair_long', 'hair_wavy')) else None); t = g
            else:
                m = build_mesh(src, l); t = owner[i]
            used |= set(np.unique(m.tint).tolist())
            fn = f'{i}.{ln}.bin'
            lods[ln] = dict(mesh=fn, tex=t, tris=chm.write_mesh(os.path.join(OUT, fn), m.P, m.N, m.UV, m.F, m.J, m.W, m.mat, m.tint, m.sway))
        bs = kit.bases.get(i, BASES)
        tb = {n: bs[n] for n, v in TINT.items() if v in used and n in bs}
        parts.append(dict(id=i, slot=slot, lods=lods, tintBase=tb))
    chm.write_set(OUT, 'kit', tex, parts, chars)
    by = {p['id']: p for p in parts}
    for c in chars:
        print(c['id'], {ln: sum(by[i]['lods'][ln]['tris'] for i in c['parts']) for ln in LODS})
    print('atlases', list(atlases), 'MB', round(sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) / 1e6, 1))


if __name__ == '__main__':
    main()
