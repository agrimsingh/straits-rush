#!/usr/bin/env python3
"""Captures views without and with the fitted passengers through drive.ts.
  capture.py OUT [--views views.json] [--pick a,b] [--looks '{"fit":{}}' | looks.json] [--cost N] [--clip ID] [--secs 5] [--port 5299]
Writes OUT/main/<view>.jpg and OUT/<look>/<view>.jpg, with counts in OUT/stats.json."""
import argparse, json, os, sys
from urllib import request, error

ap = argparse.ArgumentParser()
ap.add_argument('out'); ap.add_argument('--views', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'views.json'))
ap.add_argument('--pick'); ap.add_argument('--looks', default='{"fit":{}}'); ap.add_argument('--cost', type=int, default=0)
ap.add_argument('--clip'); ap.add_argument('--secs', type=float, default=5); ap.add_argument('--port', type=int, default=5299)
a = ap.parse_args()

def d(**k):
    try: return json.load(request.urlopen(request.Request(f'http://127.0.0.1:{a.port}/', json.dumps(k).encode()), timeout=900))
    except error.HTTPError as e: sys.exit(e.read().decode())
def js(s): return d(js=s)

out = os.path.abspath(a.out); V = json.load(open(a.views))['shots']
looks = json.loads(a.looks) if a.looks.startswith('{') else json.load(open(a.looks))
sides = [('main', None)] + list(looks.items())
pick = a.pick.split(',') if a.pick else None
COST = '''const R=window.R,g=R.g,gl=g.ctx.renderer.getContext(),px=new Uint8Array(4),S=%s,o=S.map(()=>[]);
const sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
for(let k=0;k<%d;k++) for(let j=0;j<S.length;j++){const i=(k+j)%%S.length; R.side(S[i]); g.render(2); sync(); const t0=performance.now(); for(let n=0;n<15;n++) g.render(1); sync(); o[i].push((performance.now()-t0)/15);}
const med=x=>[...x].sort((p,q)=>p-q)[x.length>>1];
R.side(S[1]); const t1=performance.now(); for(let n=0;n<200;n++) window.__riders.setEnabled(true);
return {main:+med(o[0]).toFixed(2),delta:+med(o[1].map((x,i)=>x-o[0][i])).toFixed(2),cpu:+((performance.now()-t1)/200).toFixed(3)};'''
stats = {}
if a.clip:
    # The camera stays put and turns with the boat as it passes.
    v = next(v for v in V if v['id'] == a.clip); v = dict(v, fov=min(60, v.get('fov', 45) + 6))
    r = js(f'const r = await window.R.view({json.dumps(v)}); window.R.hold({v["at"] - a.secs / 2}); window.R.release(); return r;')
    print(d(clip=f'{out}/motion', name=sides[1][0], look=sides[1][1], seconds=a.secs, follow=[v['boat'], r['eye'], v['fov']]), flush=True)
else:
    for v in V:
        if pick and v['id'] not in pick: continue
        st = stats[v['id']] = {'cam': js(f'return await window.R.view({json.dumps(v)})')}
        for n, l in sides:
            st[n] = js(f'return window.R.side({json.dumps(l)})')
            d(shot=f"{out}/{n}/{v['id']}.jpg")
        if a.cost: st['ms'] = js(COST % (json.dumps([None, sides[1][1]]), a.cost))
        print(v['id'], json.dumps(st), flush=True)
    for n, _ in sides:
        json.dump({'shots': [dict(id=v['id'], title=v.get('title', 'River boat'), time=v.get('time', 15), weather='clear', kind='view') for v in V]}, open(f'{out}/{n}/shots.json', 'w'))
    json.dump(stats, open(f'{out}/stats.json', 'w'))
print(js('return window.__log'))
