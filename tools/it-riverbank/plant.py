"""Bakes the authored riverside planting into shore.json: its trees replace the ones it drops, and `beds` holds its hedges and beds."""
import json, math
P = 'src/world/trackside/it/riverbank/shore.json'
D = json.load(open(P)); V = json.load(open('src/world/vegetation/riverside/plans/river-run.json'))
drop = list(zip(V['drop'][::2], V['drop'][1::2]))
trees = [t for t in D['trees'] if all(math.hypot(t[0] - x, t[1] - z) > 0.8 for x, z in drop)]
seen = {(round(x, 1), round(z, 1)) for x, z in trees}
beds, a = [], V['plants']
for i in range(0, len(a), 8):
    k, x, z = V['species'][a[i]], round(a[i + 2], 1), round(a[i + 4], 1)
    if k in ('hero-hedge', 'hero-bed', 'bougainvillea', 'hedge-tall'): beds += [x, z]
    elif (x, z) not in seen: trees.append([x, z])
D.pop('fest', None); D['trees'] = trees; D['beds'] = beds
json.dump(D, open(P, 'w'), separators=(',', ':'))
print(len(trees), len(beds) // 2)
