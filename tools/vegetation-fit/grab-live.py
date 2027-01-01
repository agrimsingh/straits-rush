"""Read the trees the running game draws along a route. Run from a folder holding world/<track>.json."""
import json, os, sys
from urllib import request


def call(**c):
    r = json.load(request.urlopen(request.Request('http://127.0.0.1:7788', json.dumps(c).encode())))
    if 'error' in r:
        raise RuntimeError(r['error'])
    return r


def ev(js):
    return call(eval=js).get('value')

tr=sys.argv[1]
w=json.load(open(f'world/{tr}.json'))
stops=[w['main'][i][1:4] for i in range(0,len(w['main']),120)]
call(setup={'teleport':100,'cam':None})
js="""
const {stops,rect}=ARG; const G=window, r=v=>Math.round(v*100)/100;
const { INFO } = await import('/src/world/vegetation/runtime/field.ts');
for (let i=0;i<100&&!(G.__crowds?.sim?.racing);i++){G.__game.render(1);await new Promise(q=>setTimeout(q,100));}
const C=G.__crowds, fans=[], signs=[];
try{ C.rewarm(); C.host.lineRoute?.(C.host.ctx.race,true,true); C.sim.fans.refresh(); C.sim.update(0);
const F=C.sim.fans; F.build?.();
for (const [id,g] of F.waiting){const set=g.s; if(set){for(let i=0;i<set.n;i++)fans.push([r(set.x[i]),r(set.y[i]),r(set.z[i])]);} else for(const p of g.def.spots??[])fans.push([r(p.pos.x),r(p.pos.y),r(p.pos.z)]);}
const boards=new Set(); for(const l of (F.signs?.grid?.values()??[]))for(const b of l)boards.add(b);
for(const b of boards)for(let t=-b.half;t<=b.half+0.01;t+=1)signs.push([r(b.x+b.ax*t),r(b.z+b.az*t),0.8]);
}catch(e){fans.push(['err',String(e)])}
const V=G.__veg,R=V.view,f=V.field,plants=new Map(),other=new Map(); const [x0,z0,W,H]=rect;
const grab=()=>{f.sync();const d=f.d;
for(let i=0;i<d.n;i++){ if(d.x[i]<x0||d.z[i]<z0||d.x[i]>x0+W||d.z[i]>z0+H)continue; if(!f.present(i)||d.indoor[i])continue;
 const k=`${d.sp[i]}:${Math.round(d.x[i]*10)}:${Math.round(d.z[i]*10)}`; if(plants.has(k))continue;
 const si=R.slotOf(i); if(si<0)continue; const m=R.slots[si].m, fit=R.fits.get(i);
 const sc=fit?fit[0]:d.scale[i]*R.fitS[d.sp[i]*2], sp=fit?fit[1]:d.spread[i]*R.fitS[d.sp[i]*2+1];
 plants.set(k,[d.sp[i],r(d.x[i]),r(d.y[i]),r(d.z[i]),r(m.height*sc),r(m.crown*sc*sp),d.flags[i],(d.custom[i]?1:0)+(d.hidden[i]?2:0)+(m.kept?4:0),d.variant[i]]);}
G.__game.ctx.scene.traverse(o=>{ if(o.name==='nature-plants'&&o.scatter) for(const g of o.scatter.groups){ if(!g.model.tall)continue; for(const it of g.items) other.set(Math.round(it.x)+':'+Math.round(it.z),[r(it.x),r(it.y),r(it.z),g.model.name]);}});
};
grab();
for(const [x,y,z] of stops){await G.__game.setCamera([x,y+3,z,x+10,y+2,z],true,57);G.__game.render(2);grab();}
const blocked=[]; const seen=new Uint8Array(W*H);
for(const [px,,pz] of LINE)for(let dz=-30;dz<=30;dz++)for(let dx=-30;dx<=30;dx++){const i=Math.floor(px+dx-x0),j=Math.floor(pz+dz-z0),c=j*W+i; if(i<0||j<0||i>=W||j>=H||seen[c])continue; seen[c]=1; const x=x0+i+.5,z=z0+j+.5,y=f.groundAt(x,z); if(f.clear.removes('tree',0,x,y,z,12,0.3))blocked.push(c);}
const models=R.slots.filter(s=>s.cls<2&&!s.m.kept).map(s=>({id:s.m.species,v:s.m.variant,h:r(s.m.height),c:r(s.m.crown),cl:r(s.m.clearHeight),min:s.m.min,max:s.m.max,grown:!!s.m.grown}));
return {fans,signs,plants:[...plants.values()],other:[...other.values()],blocked,models};
""".replace('ARG',json.dumps({'stops':stops,'rect':w['rect']})).replace('LINE',json.dumps([m[1:4] for m in w['main'][::8]]))
d=ev(js)
os.makedirs('live', exist_ok=True)
json.dump(d,open(f'live/{tr}.json','w'))
print(tr,{k:len(v) for k,v in d.items()},d['fans'][:1])
