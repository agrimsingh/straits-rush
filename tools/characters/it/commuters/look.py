"""Draws commuter acts with what they carry: python3 look.py <set dir> acts.json out.jpg [--only a,b] [--seat 0|1] [--yaws 30,90]"""
import sys, json, argparse
sys.dont_write_bytecode=True
import os; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'pedfit'))
import numpy as np, look as L
from PIL import Image, ImageDraw
ap=argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('j'); ap.add_argument('out'); ap.add_argument('--only'); ap.add_argument('--seat',type=int,default=-1); ap.add_argument('--yaws',default='30'); ap.add_argument('--ppm',type=float,default=150); ap.add_argument('--cols',type=int,default=10)
a=ap.parse_args()
M,P,UV,I,N,K,img=L.load(a.dir); D=json.load(open(a.j))
H,W=img.shape[:2]
pal=np.zeros((64,W,3),np.float32); cols={}
def uv(c):
    if c not in cols:
        k=len(cols); cols[c]=k; pal[:, k*8:k*8+8]=[(c>>16&255)/255,(c>>8&255)/255,(c&255)/255]
    return [cols[c]*8+4,H+32]
cells=[]; names=[]
for o in D['out']:
    if a.only and o['n'] not in a.only.split(','): continue
    if a.seat>=0 and o['seat']!=bool(a.seat): continue
    p=[q for q in M['people'] if q['id']==o['id']][0]
    s,n=p['v']; f,c=p['lods'][0]; T=I[f:f+c].reshape(-1,3); sl=slice(s,s+n)
    V,m3=L.pose(P[sl],N[sl][:,:3],K[sl],o['F'],0,p['hem']); Nn=np.c_[m3,N[sl][:,3]]; U=UV[sl]
    F=np.array(o['F'])
    for q in o['props']:
        m=D['meshes'][q]; v=np.array(m['pos']).reshape(-1,3); nn=np.array(m['nrm']).reshape(-1,3); b=np.array(m['bone'])
        v=L.qrot(F[b,:4],v)+F[b,4:7]; nn=L.qrot(F[b,:4],nn)
        u=np.array([uv(o['l'] if md==2 else o['r'] if md==3 else cc) for cc,md in zip(m['col'],m['mode'])],float)
        T=np.r_[T,np.array(m['index']).reshape(-1,3)+len(V)]; V=np.r_[V,v]; Nn=np.r_[Nn,np.c_[nn,m['ao']]]; U=np.r_[U,u]
    for y in map(float,a.yaws.split(',')):
        cells.append((V,Nn,T,U,y)); names.append(o['n'])
big=np.r_[img,pal]
w=int(a.ppm*1.2); h=int(a.ppm*(1.6 if a.seat==1 else 1.9))
ims=[L.draw(V,Nn,T,U,big,y,w,h,a.ppm) for V,Nn,T,U,y in cells]
ims+=[np.full_like(ims[0],0.3)]*(-len(ims)%a.cols)
out=Image.fromarray((np.clip(np.vstack([np.hstack(ims[i:i+a.cols]) for i in range(0,len(ims),a.cols)]),0,1)*255).astype(np.uint8))
d=ImageDraw.Draw(out)
for i,n in enumerate(names): d.text(((i%a.cols)*w+3,(i//a.cols)*h+3),n,fill='white')
out.save(a.out,quality=90)
