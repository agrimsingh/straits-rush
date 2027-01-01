"""Bake a compact MRT network and weekday timetable from geo v1 layers and the official GTFS feed.

usage: python3 bake_network.py --geo DIR_WITH_mrt.json_ridership.json --gtfs gtfs-train.zip --date 20261230 --out network.json
"""
import argparse, csv, io, json, math, statistics, zipfile, datetime
from collections import Counter, defaultdict

ap = argparse.ArgumentParser()
ap.add_argument('--geo', required=True); ap.add_argument('--gtfs', required=True)
ap.add_argument('--date', default='20261230'); ap.add_argument('--out', required=True)
a = ap.parse_args()

mrt = json.load(open(f'{a.geo}/mrt.json'))
ride = {s['id']: s for s in json.load(open(f'{a.geo}/ridership.json'))['stations']}
z = zipfile.ZipFile(a.gtfs)
rows = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n), 'utf-8-sig'))
def secs(t):
    h, m, s = map(int, t.split(':')); return h * 3600 + m * 60 + s

dow = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'][datetime.datetime.strptime(a.date, '%Y%m%d').weekday()]
active = {c['service_id'] for c in rows('calendar.txt') if c[dow] == '1' and c['start_date'] <= a.date <= c['end_date']}
for c in rows('calendar_dates.txt'):
    if c['date'] == a.date: (active.add if c['exception_type'] == '1' else active.discard)(c['service_id'])
stops = {s['stop_id']: s for s in rows('stops.txt')}
trips = {t['trip_id']: t for t in rows('trips.txt') if t['service_id'] in active and t['route_id'][:3] in ('NSL', 'EWL', 'NEL', 'CCL', 'DTL', 'TEL')}
times = defaultdict(list)
for r in rows('stop_times.txt'):
    if r['trip_id'] in trips:
        s = stops[r['stop_id']]
        times[r['trip_id']].append((int(r['stop_sequence']), s['stop_code'], secs(r['arrival_time']), secs(r['departure_time']), s['platform_code']))
for v in times.values(): v.sort()

inbox = lambda x, y, m=0: -2200 - m < x < 2000 + m and -1600 - m < y < 2200 + m
st = {s['id']: s for s in mrt['stations']}
core = {i for i, s in st.items() if inbox(s['x'], s['z'])} | {'dhoby-ghaut'}

def cum(p):
    c = [0.0]
    for (x0, z0), (x1, z1) in zip(p, p[1:]): c.append(c[-1] + math.hypot(x1 - x0, z1 - z0))
    return c
def at(p, c, s):
    s = max(0, min(c[-1], s)); i = max(0, min(len(p) - 2, next((k for k in range(len(c) - 1) if c[k + 1] >= s), len(p) - 2)))
    t = (s - c[i]) / ((c[i + 1] - c[i]) or 1); return [p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t]
def rdp(p, eps):
    if len(p) < 3: return p
    (x0, z0), (x1, z1) = p[0], p[-1]; dx, dz = x1 - x0, z1 - z0; L = math.hypot(dx, dz) or 1
    d = [abs((x - x0) * dz - (z - z0) * dx) / L for x, z in p[1:-1]]
    k = max(range(len(d)), key=d.__getitem__)
    return [p[0], p[-1]] if d[k] <= eps else rdp(p[:k + 2], eps)[:-1] + rdp(p[k + 1:], eps)

used_pairs = set(); routes = []; lines = []; touched = set(core)
colors = {r['route_short_name']: '#' + r['route_color'].lower() for r in rows('routes.txt')}
for L in mrt['lines']:
    if L.get('mode') != 'mrt': continue
    dirs = sorted(L['directions'], key=lambda d: 'BRANCH' in d['id'])
    for d in dirs:
        codes = [s['code'] for s in d['stops']]; ids = [s['station'] for s in d['stops']]; ss = [s['s'] for s in d['stops']]
        pts = d['points']; c = cum(pts)
        if d['circular']:
            # unwrap so the in-area run is contiguous
            codes, ids, ss = codes[:-1], ids[:-1], ss[:-1]
            k = next(i for i in range(len(ids)) if ids[i] in core and ids[i - 1] not in core)
            k2 = (k - 1) % len(ids); TL = c[-1]; off = ss[k2]
            order = [(k2 + j) % len(ids) for j in range(len(ids))]
            pts2 = [p for p, q in zip(pts, c) if q >= off] + [p for p, q in zip(pts, c) if q < off]
            codes = [codes[i] for i in order]; ids = [ids[i] for i in order]; ss = [(ss[i] - off) % TL for i in order]
            pts, c = pts2, cum(pts2)
        inside = [i for i, s in enumerate(ids) if s in core]
        if not inside: continue
        if 'BRANCH' in d['id']: inside = [i for i in inside if codes[i] in ('CC1', 'CC2', 'CC3')]
        i0, i1 = max(0, inside[0] - 1), min(len(ids) - 1, inside[-1] + 1)
        if 'BRANCH' in d['id'] and i1 - i0 > 6: continue
        win = codes[i0:i1 + 1]; hops = defaultdict(list); dwell = defaultdict(list); plat = {}; found = []
        for tid, tt in times.items():
            seq = [t[1] for t in tt]
            j = -1
            while j < len(seq) - 2:  # loop trips can cross the window twice
                j += 1
                pair = (seq[j], seq[j + 1])
                if pair in used_pairs or pair[0] not in win or pair[1] not in win or win.index(pair[1]) != win.index(pair[0]) + 1: continue
                a0 = win.index(pair[0]); j1 = j + 1
                while j1 + 1 < len(seq) and a0 + j1 - j + 1 < len(win) and seq[j1 + 1] == win[a0 + j1 - j + 1]: j1 += 1
                for m in range(j, j1 + 1):
                    dwell[seq[m]].append(tt[m][3] - tt[m][2]); plat[seq[m]] = tt[m][4].split(' ')[0]
                    if m < j1: hops[seq[m]].append(tt[m + 1][2] - tt[m][3])
                found.append((tt[j][2], a0, a0 + j1 - j, trips[tid]['trip_headsign'] or d['headsign']))
                j = j1
        if not found: print('no trips', d['id']); continue
        for p, q in zip(win, win[1:]): used_pairs.add((p, q))
        s0 = ss[i0]; s1 = ss[i1]
        sub = [at(pts, c, s0)] + [p for p, q in zip(pts, c) if s0 < q < s1] + [at(pts, c, s1)]
        sub = [[round(x, 1), round(y, 1)] for x, y in rdp(sub, 0.6)]
        sc = cum(sub)
        def proj(pt):
            best = (1e18, 0)
            for (p, q), q0 in zip(zip(sub, sub[1:]), sc):
                dx, dz = q[0] - p[0], q[1] - p[1]; l2 = dx * dx + dz * dz or 1
                t = max(0, min(1, ((pt[0] - p[0]) * dx + (pt[1] - p[1]) * dz) / l2))
                e = math.hypot(pt[0] - p[0] - dx * t, pt[1] - p[1] - dz * t)
                if e < best[0]: best = (e, q0 + t * math.sqrt(l2))
            return round(best[1], 1)
        dw = [int(statistics.median(dwell[k])) if dwell[k] else 30 for k in win]
        run = [int(statistics.median(hops[k])) if hops[k] else 90 for k in win[:-1]]
        arr = [0]
        for dwk, r in zip(dw, run): arr.append(arr[-1] + dwk + r)
        heads = [h for h, _ in Counter(f[3] for f in found).most_common()]; groups = defaultdict(list); last = -1e9
        for t, a0, a1, h in sorted((t - arr[a0], a0, a1, h) for t, a0, a1, h in found):
            if t - last < 60: continue
            last = t
            groups[(a0, a1, heads.index(h))].append(t)
        out = []
        for (a0, a1, h), ts in sorted(groups.items()):
            out.append([a0, a1, h] + [ts[0]] + [y - x for x, y in zip(ts, ts[1:])])
        routes.append({'id': d['id'], 'line': L['id'], 'head': heads,
            'stops': [[ids[i], codes[i], proj(at(pts, c, ss[i])), dw[i - i0], arr[i - i0], plat.get(codes[i], '')] for i in range(i0, i1 + 1)],
            'before': [codes[i] for i in range(max(0, i0 - 4), i0)], 'after': [codes[i] for i in range(i1 + 1, min(len(codes), i1 + 6))],
            'path': [v for p in sub for v in p], 'trips': out})
        touched.update(ids[i0:i1 + 1])
        print(d['id'], codes[i0], '->', codes[i1], len(found), heads[:4], 'dwell', dw, 'run', run, len(sub))
    if any(r['line'] == L['id'] for r in routes):
        pat = sorted(L['patterns'], key=lambda p: p['kind'] == 'branch')
        seq = []
        for p in pat:
            items = list(zip(p['stations'], p['codes']))
            if p['kind'] == 'branch' and L['id'] == 'CCL': seq = items[:-1] + seq
            elif p['kind'] != 'branch': seq += items
            else: seq += items[1:]
        lines.append({'id': L['id'], 'name': L['name'], 'color': colors.get(L['code'], L['colour']), 'loop': bool(L['loop']), 'cars': L['cars'],
                      'stations': [[i, k] for i, k in seq]})
        touched.update(i for i, _ in seq)

stations = []
for i in sorted(touched):
    s = st[i]; n = s.get('names') or {}
    o = {'id': i, 'name': s['name'], 'codes': s['codes']}
    if n.get('zh'): o['zh'] = n['zh']
    if inbox(s['x'], s['z'], 1500):
        o['x'], o['z'] = round(s['x'], 1), round(s['z'], 1)
        if s['platforms']: o['depth'] = round(s['platforms'][0]['depth'], 1)
        if n.get('ta'): o['ta'] = n['ta']
    if i in core:
        o['exits'] = [[e['code'], round(e['x'], 1), round(e['z'], 1), round(e['heading'], 2), 1 if e['kind'] == 'street' else 0] for e in s['exits']]
        r = ride.get(i)
        if r: o['crowd'] = ''.join('0123456789abcdefghijklmnopqrstuvwxyz'[min(35, round(v * 35))] for v in r['weekday']['crowd'])
    stations.append(o)
json.dump({'service': a.date, 'lines': lines, 'stations': stations, 'routes': routes}, open(a.out, 'w'), separators=(',', ':'), ensure_ascii=False)
