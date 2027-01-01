/** GPU-generated tileable surface detail, one array layer per pattern in kit/mesh.ts `P`. */
import * as THREE from 'three';
import { env } from '../../../render/lighting/shared/state';
import { FIELDS_PER_LAYER, FIELD_BASE, FIELD_SLOTS, LAYER_COUNT, MACRO_LAYER, SCAN_BASE, scanGenGlsl, scanUniforms, setScanLayer, whenScanned } from './scans';

/** Metres covered by one tile of each layer. */
export const TILE_M = [4, 2.4, 1.2, 2.4, 4.8, 2, 4, 1.2, 1.2, 0.4, 1.5, 0.6, 1.2, 2.4, 4.8, 2.4];

const frag = /* glsl */ `
precision highp float;
uniform float layer; uniform float size;
layout(location=0) out highp vec4 o0;
layout(location=1) out highp vec4 o1;
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p, float per){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h1(mod(i,per)),h1(mod(i+vec2(1,0),per)),f.x), mix(h1(mod(i+vec2(0,1),per)),h1(mod(i+1.,per)),f.x), f.y); }
float fbm(vec2 uv, float per){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vn(uv*per,per); per*=2.; a*=.5; } return s; }
// x distance to cell edge, y cell random
vec2 cells(vec2 uv, float per){ vec2 p=uv*per, i=floor(p), f=fract(p); float d1=9., d2=9., id=0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 c=mod(i+g,per); vec2 o=vec2(h1(c),h1(c+17.3));
    float d=length(g+o*.8+.1-f); if(d<d1){d2=d1;d1=d;id=h1(c+5.1);} else if(d<d2) d2=d; }
  return vec2(d2-d1,id); }
float joint(vec2 g, float w){ vec2 f=abs(fract(g)-.5); vec2 d=.5-f; return 1.-smoothstep(w*.5,w*1.5,min(d.x,d.y)); }

// returns albedo mult, height, roughness delta, cavity
vec4 pat(vec2 uv){
  int L=int(layer+.5); float a=1., h=.5, r=0., c=1.;
  float n1=fbm(uv,4.), n2=fbm(uv+.37,16.), gr=h1(floor(uv*size));
  if(L==0){ a=.97+.06*n1; h=.5+.1*n2; r=(n1-.5)*.12; }
  else if(L==1){ // terrazzo
    vec2 k=cells(uv,150.), k2=cells(uv+.3,240.), k3=cells(uv+.6,70.);
    float chip=smoothstep(.04,.16,k.x)*step(.35,k.y);
    a=mix(1.0,.66+ .62*fract(k.y*7.3),chip);
    float c2=smoothstep(.1,.3,k2.x)*step(.5,k2.y); a=mix(a, .6+.8*fract(k2.y*3.1), c2*.7);
    float c3=smoothstep(.35,.5,k3.x)*step(.8,k3.y); a=mix(a,.62+.7*fract(k3.y*11.),c3);
    a*=.97+.06*n1; float j=joint(uv*vec2(2.,2.),.002); a*=1.-j*.12; h=.6-j*.2+ .02*n2;
    r=(n1-.5)*.08+(n2-.5)*.05+j*.2; c=1.-j*.4; }
  else if(L==2){ vec2 k=cells(uv,110.); vec2 k2=cells(uv,200.);
    a=.94+.3*fract(k.y*5.)*(.6)-.09 + (k.y<.1?-.3:0.)+(k2.y>.88?.2:0.); a*=.95+.1*n1; h=.5+.3*k.y+.1*gr; r=(k.y-.5)*.2; c=.85+.15*smoothstep(0.,.2,k.x); }
  else if(L==3){ // perforated ceiling panels 0.6 x 1.2
    vec2 g=uv*vec2(2.,2.); float j=joint(g,.006); float id=h1(floor(g));
    vec2 q=fract(uv*128.)-.5; vec2 e=abs(fract(g)-.5); float hole=(1.-smoothstep(.14,.28,length(q)))*step(max(e.x,e.y*.98),.47);
    a=(.95+.08*id)*(1.-.28*hole)*(1.-.5*j); h=.6-j*.6-hole*.2; r=(id-.5)*.1+(n1-.5)*.06; c=1.-j*.5; }
  else if(L==4){ // wall panels 1.6 x 0.8
    vec2 g=uv*vec2(3.,3.); float id=h1(floor(g)); vec2 f=abs(fract(g)-.5); float d=min((.5-f.x)*1.6,(.5-f.y)*1.6);
    float j=1.-smoothstep(.004,.012,d); float st=vn(uv*vec2(32.,4.),32.)*.0+fbm(vec2(uv.x,uv.y),8.);
    a=(.96+.07*id)*(1.-.65*j)*(.97+.06*st); h=1.-j - .15*(1.-smoothstep(0.,.03,d)) + .05*vn(uv*6.+id,6.); r=(id-.5)*.08+(n1-.5)*.08+j*.3; c=1.-.6*j; }
  else if(L==5){ float s=vn(vec2(uv.x*4.,uv.y*256.),256.)*.5+vn(vec2(uv.x*8.,uv.y*512.),512.)*.5; s=mix(s, .5+0., smoothstep(.96,1.,uv.x));
    a=.94+.12*s; r=(s-.5)*.14+(n1-.5)*.16; h=.5+.1*s; }
  else if(L==6){ vec2 k=cells(uv,70.); float pit=step(.93,k.y)*smoothstep(.3,.5,k.x);
    float streak=vn(vec2(uv.x*16.,uv.y*2.),16.); a=(.72+.4*n1+.2*n2)*(.85+.25*streak)*(1.-.4*pit)+ (gr-.5)*.08;
    h=.5+.4*n2-pit*.5+.1*gr; r=(n1-.5)*.2; c=1.-.4*pit-.2*(1.-n1); }
  else if(L==7){ vec2 g=uv*vec2(4.,4.); float id=h1(floor(g)); float j=joint(g,.015); a=(.92+.14*id)*(1.-.4*j)*(.95+.1*n1); h=1.-j; r=(id-.5)*.1+j*.4+(n2-.5)*.1; c=1.-.5*j; }
  else if(L==8){ float f=fract(uv.x*24.); float s=smoothstep(.0,.12,f)*smoothstep(.75,.63,f); a=mix(.18,1.,s)*(.93+.1*n1); h=s; c=mix(.3,1.,s); r=.1*(1.-s); }
  else if(L==9){ float f=fract(uv.x*40.); float s=step(.45,f); s=smoothstep(.35,.5,f)*smoothstep(1.,.85,f); a=mix(.35,1.05,s); h=s; r=(1.-s)*.3; c=mix(.4,1.,s); }
  else if(L==10){ vec2 k=cells(uv,160.); a=(.86+.24*k.y)*(.97+.06*n1); r=(n1-.5)*.1+(n2-.5)*.06; h=.5+.1*k.y; }
  else if(L==11){ float f=fract(uv.x*8.); float s=smoothstep(.25,.4,f)*smoothstep(.75,.6,f); float j=joint(uv*2.,.01); a=(.85+.2*s)*(1.-.3*j)*(.9+.2*n2); h=s*(1.-j); r=(n1-.5)*.2; c=.7+.3*s; }
  else if(L==12){ float f=fract(uv.y*12.); a=.35+.7*f; h=f; c=.4+.6*f; }
  else if(L==13){ vec2 k=cells(uv,140.); float id=h1(floor(uv*4.)); a=(.9+.2*k.y)*(.95+.08*id); float j=joint(uv*4.,.006); a*=1.-.2*j; h=1.-j; r=(n1-.5)*.15+(id-.5)*.1; c=1.-j*.4; }
  else if(L==14){ vec2 g=uv*vec2(4.,8.); g.x+=mod(floor(g.y),2.)*.5; float id=h1(mod(floor(g),vec2(4.,8.))); float j=joint(g,.012);
    float stain=vn(vec2(uv.x*24.,uv.y*3.),24.)*(1.-step(23.5,floor(uv.x*24.))*.0); a=(.88+.2*id)*(.8+.3*n1)*(.9+.15*stain)*(1.-.55*j)+(gr-.5)*.06; h=1.-j+.2*n2; r=(n1-.5)*.2; c=1.-.6*j; }
  else { vec2 k=cells(uv,9.); float j=1.-smoothstep(.02,.06,k.x); a=(.75+.4*k.y)*(.85+.3*n2)*(1.-.5*j)+(gr-.5)*.1; h=1.-j+.3*n2; r=(k.y-.5)*.25; c=1.-.6*j; }
  return vec4(a,h,r,c);
}
${scanGenGlsl}
void main(){
  vec2 uv=gl_FragCoord.xy/size; float e=1./size;
  if (layer > 15.5) { genExtra(uv, int(layer + .5)); return; }
  vec4 p=pat(uv); float hx=pat(fract(uv+vec2(e,0))).y, hy=pat(fract(uv+vec2(0,e))).y;
  int L=int(layer+.5); float k = L==8||L==12||L==9 ? 2.5 : L==1||L==5||L==0||L==10 ? 0.35 : 1.2; k*=size/512.;
  o0=vec4(clamp(p.x*.6,0.,1.), clamp(p.z*2.+.5,0.,1.), p.w, 1.);
  o1=vec4(clamp(vec2(p.y-hx,p.y-hy)*k*.5+.5,0.,1.), clamp(p.y,0.,1.), clamp(fbm(uv+.71,4.),0.,1.));
}`;

export interface SurfaceSet {
  albedo: THREE.Texture; normal: THREE.Texture;
  /** Edge length of the floor fields, in texels. */
  fieldSize?: number;
  /** Stores two-channel floor fields in spare layers. Returns the index of the first, or -1 when none are free. */
  putFields?(fields: Uint8Array[]): number;
  freeFields?(first: number, n: number): void;
  /** True once scanned detail replaced the procedural stand-ins. */
  scanned?(): boolean;
  dispose(): void;
}

const VERT = 'in vec3 position; void main(){gl_Position=vec4(position,1.);}';

export function makeSurfaces(renderer: THREE.WebGLRenderer, size = 512): SurfaceSet {
  const rich = env.quality === 'high' || env.quality === 'ultra';
  const rt = new THREE.WebGLArrayRenderTarget(size, size, LAYER_COUNT, { count: 2, depthBuffer: false, generateMipmaps: true });
  const aniso = Math.min(rich ? 8 : 4, renderer.capabilities.getMaxAnisotropy());
  for (const t of rt.textures) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso;
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const opts = { glslVersion: THREE.GLSL3, vertexShader: VERT, depthTest: false, depthWrite: false, blending: THREE.NoBlending };
  const mat = new THREE.RawShaderMaterial({ ...opts, fragmentShader: frag, uniforms: { layer: { value: 0 }, size: { value: size }, ...scanUniforms() } });
  const copy = new THREE.RawShaderMaterial({ ...opts, uniforms: { s0: { value: null }, s1: { value: null }, size: { value: size } },
    fragmentShader: 'precision highp float; uniform sampler2D s0; uniform sampler2D s1; uniform float size; layout(location=0) out highp vec4 o0; layout(location=1) out highp vec4 o1; void main(){ vec2 uv=gl_FragCoord.xy/size; o0=texture(s0, uv); o1=texture(s1, uv); }' });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
  const cam = new THREE.Camera();
  const draw = (m: THREE.RawShaderMaterial, layers: number[], each: (l: number) => void) => {
    const prev = renderer.getRenderTarget();
    mesh.material = m;
    layers.forEach((l, i) => {
      each(l);
      for (const t of rt.textures) t.generateMipmaps = i === layers.length - 1;
      renderer.setRenderTarget(rt, l); renderer.render(mesh, cam);
    });
    renderer.setRenderTarget(prev);
  };
  let scanned = false;
  const gen = (from: number, to: number) => draw(mat, Array.from({ length: to - from }, (_, i) => from + i), (l) => { mat.uniforms.layer.value = l; setScanLayer(mat.uniforms, l, scanned); });
  gen(0, LAYER_COUNT);
  const stop = whenScanned(() => { scanned = true; gen(SCAN_BASE, MACRO_LAYER + 1); });

  const fieldSize = Math.min(size, 512);
  const used = new Array<boolean>(FIELD_SLOTS * FIELDS_PER_LAYER).fill(false);
  // CPU copy, so fields of different owners can share a layer.
  const mirror: (Uint8Array | undefined)[] = [];
  const upload = (layers: number[]) => {
    const texs = layers.flatMap((l) => [0, 1].map((h) => {
      const d = new Uint8Array(fieldSize * fieldSize * 4);
      for (let c = 0; c < 2; c++) {
        const f = mirror[l * 4 + h * 2 + c];
        for (let i = 0; i < fieldSize * fieldSize; i++) { d[i * 4 + c * 2] = f ? f[i * 2] : 255; d[i * 4 + c * 2 + 1] = f ? f[i * 2 + 1] : 0; }
      }
      const t = new THREE.DataTexture(d, fieldSize, fieldSize); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
    }));
    draw(copy, layers.map((l) => FIELD_BASE + l), (l) => { const i = layers.indexOf(l - FIELD_BASE) * 2; copy.uniforms.s0.value = texs[i]; copy.uniforms.s1.value = texs[i + 1]; });
    for (const t of texs) t.dispose();
    copy.uniforms.s0.value = copy.uniforms.s1.value = null;
  };
  return {
    albedo: rt.textures[0], normal: rt.textures[1], fieldSize,
    scanned: () => scanned,
    putFields(fields) {
      const n = fields.length;
      let at = -1;
      for (let i = 0; i + n <= used.length && at < 0; i++) if (used.slice(i, i + n).every((u) => !u)) at = i;
      if (at < 0 || !n) return -1;
      const layers = new Set<number>();
      fields.forEach((f, i) => { used[at + i] = true; mirror[at + i] = f; layers.add(Math.floor((at + i) / FIELDS_PER_LAYER)); });
      upload([...layers]);
      return at;
    },
    freeFields(first, n) { for (let i = 0; i < n; i++) { used[first + i] = false; mirror[first + i] = undefined; } },
    dispose: () => { stop(); geo.dispose(); mat.dispose(); copy.dispose(); rt.dispose(); },
  };
}
