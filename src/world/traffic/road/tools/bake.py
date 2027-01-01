"""Bake compact bus routes and traffic demand for the simulation.
usage: python3 bake.py <processed geo dir> <lta cache dir> <out.json>"""
import collections, glob, gzip, json, math, os, statistics, sys

geo, lta, out_f = sys.argv[1:4]
load = lambda n: json.load(open(os.path.join(geo, n + '.json')))


def mins(v):
    h, m = v.split(':')
    return int(h) * 60 + int(m)


deck = collections.defaultdict(collections.Counter)
for f in glob.glob(os.path.join(lta, 'samples', 'bus-arrival-*.json.gz')):
    with gzip.open(f) as fh:
        for resp in json.load(fh)['responses']:
            for s in resp['body'].get('Services', []):
                for k in ('NextBus', 'NextBus2', 'NextBus3'):
                    t = (s.get(k) or {}).get('Type')
                    if t:
                        deck[s['ServiceNo']][t] += 1

busy = {}
for r in load('ridership')['busStops']:
    w = r.get('weekday')
    if w:
        busy[r['id']] = round(100 * max(w['crowd']) * 0.8)

B = load('buses')
stops = {s['code']: s for s in B['stops']}
idx, out_stops, out_routes = {}, [], []


def stop_i(c):
    if c not in idx:
        s = stops[c]
        idx[c] = len(out_stops)
        k = s.get('kerb') or [s['x'], s['z']]
        h = s.get('heading')
        out_stops.append([c, round(k[0]), round(k[1]), s['name'], 999 if h is None else round(h * 100), busy.get(c, 20)])
    return idx[c]


def along(pts):
    acc = [0.0]
    for a, b in zip(pts, pts[1:]):
        acc.append(acc[-1] + math.dist(a, b))
    return acc


def sample(pts, acc, s):
    i = 0
    while i < len(acc) - 2 and acc[i + 1] < s:
        i += 1
    a, b = pts[i], pts[i + 1]
    l = (acc[i + 1] - acc[i]) or 1
    t = (s - acc[i]) / l
    return [round(a[0] + (b[0] - a[0]) * t), round(a[1] + (b[1] - a[1]) * t), round(math.atan2(a[0] - b[0], a[1] - b[1]) * 100)]


for r in B['routes']:
    fl = (r.get('firstLast') or {}).get('weekday')
    calls = [c for c in r['calls'] if c['stop'] in stops]
    if not fl or len(calls) < 2:
        continue
    fr = (r.get('frequency') or {}).get('weekday') or {}
    f = [round(fr[p]['headway']) if fr.get(p) else 0 for p in ('amPeak', 'amOffpeak', 'pmPeak', 'pmOffpeak')]
    if not any(f):
        continue
    # Sequence: stop indices interleaved with guide points [-1, x, z, heading].
    pts = r['points']
    acc = along(pts)
    last = max(0, calls[0]['s'] - 900) - 200 if calls[0]['s'] > 150 else calls[0]['s']
    seq = []
    for n, c in enumerate(calls):
        gap = c['s'] - last
        k = int(gap // 350) + (1 if n == 0 and gap > 150 else 0)
        for j in range(k):
            s = last + gap * (j + (1 if n else 0.6)) / (k + 1)
            if s > 5:
                seq += [-1] + sample(pts, acc, s)
        seq.append(stop_i(c['stop']))
        last = c['s']
    if acc[-1] - last > 200:
        seq += [-1] + sample(pts, acc, min(last + 500, acc[-1] - 20))
    dest = r['loopDesc'] if r.get('loop') and r.get('loopDesc') and calls[0]['seq'] < 40 else (r.get('destination') or '')
    d = deck.get(r['service'])
    dd = round(100 * d['DD'] / sum(d.values())) if d else -1
    out_routes.append([r['service'], r['operator'], dest, f, mins(fl['first']), mins(fl['last']), dd, seq])

roads = {e['id']: e for e in load('roads')['edges']}
flow, speed = collections.defaultdict(list), collections.defaultdict(list)
for it in load('traffic')['items']:
    e = roads.get(it['edge'])
    if not e:
        continue
    w = e['way'][1:]
    fl, sp = it.get('flow'), it.get('speed')
    if fl and fl.get('method') != 'class-per-lane':
        flow[w].append(fl['vehiclesPerHour'] / max(1, e['lanes']))
    if sp and sp.get('speedKmh'):
        speed[w].append(sp['speedKmh'] / (e['maxspeed'] or 50))
# Flat [delta of way number, flow per lane / 20 * 10 + speed code]; 0 = unknown.
ways, prev = [], 0
for w in sorted(set(flow) | set(speed), key=int):
    f = round(min(1400, max(60, statistics.median(flow[w]))) / 20) if w in flow else 0
    # Observed bands include queueing; only a gentle share reaches desired speeds.
    k = 1 + round((min(106, max(85, 95 + 30 * (statistics.median(speed[w]) - 0.6))) - 85) / 3) if w in speed else 0
    ways += [int(w) - prev, f * 10 + k]
    prev = int(w)

with open(out_f, 'w') as f:
    json.dump({'stops': out_stops, 'routes': out_routes, 'ways': ways}, f, separators=(',', ':'))
print(len(out_stops), 'stops', len(out_routes), 'routes', os.path.getsize(out_f), 'bytes')
