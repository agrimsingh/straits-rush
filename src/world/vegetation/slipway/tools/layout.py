"""Lay out the planting on the banks seen from the slipway into the Singapore River (river-run s 880-1080).

python3 layout.py site.json ../plan.json

site.json is a small extract of the live scene: a 1 m grid of open ground, water, walls and cleared verge,
lamp posts and benches, spectators, the standing trees and the shore line before The Central. Positions are authored by hand after the photos
named beside each group. A spot that meets a spectator or a post is nudged a little or left out.
"""
import json, math, random, sys

site = json.load(open(sys.argv[1]))
rng = random.Random(940)
U = rng.uniform
r2 = lambda v: round(float(v), 2)

# Angle of each grown model's crown centre from its trunk, in model space.
LEAN = {'yellow-flame': [0.65, -3.03], 'angsana': [2.71, 0.31, 2.33], 'sea-almond': [-1.5, -2.31], 'trumpet-tree': [-0.57, 1.22]}

Y = 3.95  # the quays lie level at 4 m

# The quay before The Central, as [x, z, nx, nz] stations from its upstream end; `u` runs downstream and `d` inland.
# On the stepped part the rail stands 2.9 m in and the rebuilt deck reaches 5 m. Past u 128 the quay is walled.
SHORE = [r[1:] for r in reversed(site['shore'])]
ACC = [0.0]
for a, b in zip(SHORE, SHORE[1:]): ACC.append(ACC[-1] + math.dist(a[:2], b[:2]))


def station(u):
    for i in range(len(SHORE) - 1):
        if u <= ACC[i + 1] or i == len(SHORE) - 2:
            k = (u - ACC[i]) / (ACC[i + 1] - ACC[i])
            return [SHORE[i][j] + (SHORE[i + 1][j] - SHORE[i][j]) * k for j in range(4)]


def quay(u, d):
    x, z, nx, nz = station(u)
    return (x + nx * d, z + nz * d)


def onquay(p):
    best = None
    for i in range(len(SHORE) - 1):
        a, b = SHORE[i], SHORE[i + 1]
        ex, ez = b[0] - a[0], b[1] - a[1]; L = ACC[i + 1] - ACC[i]
        k = max(0, min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / (L * L)))
        qx, qz = a[0] + ex * k, a[1] + ez * k
        r = math.hypot(p[0] - qx, p[1] - qz)
        if best is None or r < best[0]:
            _, _, nx, nz = station(ACC[i] + k * L)
            best = (r, ACC[i] + k * L, (p[0] - qx) * nx + (p[1] - qz) * nz)
    return best[1], best[2]


def cell(p):
    return site['rows'][int(p[1] - site['z0'])][int(p[0] - site['x0'])]


def near(pts, p): return min((math.hypot(q[0] - p[0], q[1] - p[1]) for q in pts), default=99)


def free(p, r=1.0, wall=1.0):
    if near(site['fans'], p) < r: return False
    if any(math.hypot(q[0] - p[0], q[1] - p[1]) < r + (0.8 if q[2] > 3 else 0.4) for q in site['furn']): return False
    return all(cell((p[0] + dx, p[1] + dz)) in '.=' for dx, dz in ((0, 0), (wall, 0), (-wall, 0), (0, wall), (0, -wall)))


species, plants, drop, taken = [], [], [], []


def put(sp, v, p, h, w, heading, give):
    if sp not in species: species.append(sp)
    plants.append([species.index(sp), v, r2(p[0]), Y, r2(p[1]), r2(h), r2(w), r2(heading % 6.2832), give])


def stock(x, z):
    q = min(site['trees'], key=lambda q: math.hypot(q[1] - x, q[2] - z))
    assert math.hypot(q[1] - x, q[2] - z) < 2, (x, z)
    return q


def gone(*pts):
    for x, z in pts:
        q = stock(x, z); drop.extend([q[1], q[2]])


def face(sp, v, d):
    """Heading that turns the crown's lean toward direction d."""
    return LEAN[sp][v] - math.atan2(d[1], d[0]) + U(-0.25, 0.25)


OFFS = sorted(((i * 0.5, j * 0.5) for i in range(-8, 9) for j in range(-8, 9)), key=lambda o: math.hypot(*o))


def tree(p, sp, v, h, w, lean, reach=3.0, gap=4.0, wall=0.8):
    for dx, dz in OFFS:
        if math.hypot(dx, dz) > reach: break
        q = (p[0] + dx, p[1] + dz)
        if free(q, 1.4, wall) and near(taken, q) > gap:
            put(sp, v, q, h, w, face(sp, v, lean), 1.5); taken.append(q); return q
    print('  no room for', sp, [round(c, 1) for c in p])


def qtree(u, d, sp, v, h, w, lean):
    """A tree on the quay, slid along it to keep clear of lamps and spectators."""
    for du, dd in sorted(((i * 0.5, j * 0.4) for i in range(-7, 8) for j in (-1, 0, 1, 2)), key=lambda o: abs(o[0]) + 2 * abs(o[1])):
        q = quay(u + du, d + dd)
        if free(q, 1.4, 0.5):
            put(sp, v, q, h, w, face(sp, v, lean), 1.0); taken.append(q); return u + du, d + dd
    print('  no room on the quay at', round(u, 1))


def hedge(u0, u1, d, h=1.2, step=2.6):
    """Hedge pieces along the quay, broken wherever a spectator or a post stands."""
    ok = lambda u: free(quay(u, d), 1.0, 0.3)
    n = int((u1 - u0) / 0.25); run = None
    for i in range(n + 2):
        u = u0 + i * 0.25
        if i <= n and ok(u):
            if run is None: run = u
            continue
        if run is not None and u - run >= 2.0:
            L = u - run - 0.25; m = max(1, round(L / step)); st = L / m
            for k in range(m):
                a, b, p = quay(run + st * k, d), quay(run + st * (k + 1), d), quay(run + st * (k + 0.5), d)
                put('hero-hedge', 0, p, h * U(0.97, 1.03), st * 1.04, math.atan2(-(b[1] - a[1]), b[0] - a[0]), 0)
        run = None


# ---- Left bank: the shophouse fronts of Clarke Quay stand open to the river (commons-140769754, -149761273,
# -140769748). The oversized trees before them go.
FRONT = [(-847.1, -723.7), (-832.8, -729.8), (-814.2, -738.2), (-804.2, -743.6), (-796.3, -760.1), (-782.3, -768.8), (-771.6, -776.9), (-759.5, -777.2)]
gone(*FRONT)

# One tall, open tree in the mouth of the lane between the blocks (commons-109954194, mapillary-1221790841605423).
tree((-764, -784), 'trumpet-tree', 1, 17, 13, (0.9, 0.4))

# ---- Right bank before The Central: an even row of modest trees with clear trunks over clipped hedges,
# two to each 20 m bay between the lamps (commons-109954226, -140772243, -140772230, mapillary-467404477808011).
# It ends where the `riverside` trees begin.
ROW = [(-805, -681), (-786.4, -692), (-770.4, -697.8), (-759.4, -702.7), (-748.5, -707.6), (-737.5, -712.5), (-726.5, -717.4),
       (-709.2, -726.8), (-701.7, -731.6), (-695.3, -733.1), (-687, -736.5), (-677.8, -739.6), (-663.6, -740.7)]
gone(*ROW)
lamps = sorted(onquay(q)[0] for q in site['furn'] if q[2] > 3 and 1 < onquay(q)[1] < 8 and 5 < onquay(q)[0] < 180)
H, W = 10.5, 11
MIX = [('angsana', 1), ('yellow-flame', 0), ('angsana', 0), ('sea-almond', 1)]
# Upright trunks only where the kart passes close.
FAR = [('angsana', 1), ('yellow-flame', 0), ('angsana', 0), ('angsana', 0)]


def depth(u):
    """Distance of the row from the shore line, which moves in to the wall where the steps end."""
    return 5.6 - 1.4 * max(0, min(1, (u - 126) / 10))


spots = [lamps[0] - 6]
for a, b in zip(lamps, lamps[1:]): spots += [a + (b - a) * 0.25, a + (b - a) * 0.75]
placed = []
for k, u in enumerate(spots):
    sp, v = (MIX if u < 115 else FAR)[k % 4]
    _, _, nx, nz = station(u)
    a, b = quay(u, 0), quay(u + 1, 0)
    lean = (-nx * 0.8 - (b[0] - a[0]) * 0.6, -nz * 0.8 - (b[1] - a[1]) * 0.6)
    # Rise gently toward the taller trees that stay downstream.
    up = max(0, (u - 150) / 20) * 1.5
    r = qtree(u, depth(u), sp, v, H * U(0.96, 1.05) + up, W * U(0.96, 1.05) + up, lean)
    if r: placed.append(r[0])
for a, b in zip(placed, placed[1:]):
    cuts = [a] + [l for l in lamps if a < l < b] + [b]
    for c0, c1 in zip(cuts, cuts[1:]): hedge(c0 + 1.2, c1 - 1.2, depth((c0 + c1) / 2))

with open(sys.argv[2], 'w') as f:
    j = lambda v: json.dumps(v, separators=(',', ':'))
    f.write('{"species":%s,\n"drop":%s,\n"plants":[\n%s]}\n' % (j(species), j(drop), ',\n'.join(j(p)[1:-1] for p in plants)))
print(len(taken), 'trees', len(plants) - len(taken), 'low', len(drop) // 2, 'dropped')
