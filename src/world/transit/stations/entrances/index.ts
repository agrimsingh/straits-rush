import type { Dressing } from '../../runtime/dress';
import type { ExteriorBuilder } from '../types';
import { PAT_FILM, PAT_PAVE, PAT_SHAFT, PAT_WATER, buildMarinaBay2 } from './marina-bay';
import { MB2, WELL } from './site';

const f = (v: number) => v.toFixed(3);
const CX = (WELL[0] + WELL[2]) / 2, HW = (WELL[2] - WELL[0]) / 2, LEN = WELL[3] - WELL[1];

const mb2: Dressing = {
  id: 'marina-bay-2',
  head: /* glsl */ `
float mbN(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(tH(i),tH(i+vec2(1,0)),f.x), mix(tH(i+vec2(0,1)),tH(i+vec2(1,1)),f.x), f.y); }
float mbW(vec2 p){ return mbN(p*3.0+vec2(uTime*0.7,uTime*0.4)) + 0.6*mbN(p*7.0-vec2(uTime*0.9,-uTime*0.6)) + 0.3*mbN(p*15.0+uTime*1.3); }
// Escalator well traced behind a flat opening. q: x across, y down from the deck (negative), z along the descent.
vec3 mbShaft(vec3 o, vec3 d) {
  const float HW = ${f(HW)}, L = ${f(LEN)}, D = 5.0, K = 0.42;
  float t = 1e4; vec3 c = vec3(0.1);
  // side walls
  float tw = ((d.x > 0.0 ? HW : -HW) - o.x) / (abs(d.x) < 1e-4 ? 1e-4 : d.x);
  t = tw; vec3 h = o + d*t;
  vec2 pj = abs(fract(vec2(h.z/1.6, h.y/0.8))-0.5);
  c = vec3(0.45,0.46,0.47) * (0.85+0.15*step(0.02, 0.5-max(pj.x,pj.y)));
  // end wall above the opening and far wall
  float te = (d.z > 0.0 ? L : 0.0) - o.z; te /= abs(d.z) < 1e-4 ? 1e-4 : d.z;
  vec3 he = o + d*te;
  if (te < t && (d.z < 0.0 || he.y > -1.6)) { t = te; c = vec3(0.5); }
  else if (d.z > 0.0) { float tf = (L+6.0-o.z)/d.z; if (tf < t) { t = tf; c = vec3(0.5,0.48,0.45)*(0.8+0.2*step(0.5,fract((o+d*tf).x/2.0))); } float tc = (-1.6-o.y)/min(d.y,-1e-4); vec3 hc = o+d*tc; if (tc < t && hc.z > L) { t = tc; c = vec3(0.35) + vec3(0.8)*step(0.9, fract(hc.z/2.5)); } }
  // floor and soffit
  float tfl = (-D-o.y)/min(d.y,-1e-4); if (tfl < t) { t = tfl; c = vec3(0.5,0.49,0.47); }
  // slope plane y = -K*z
  float den = d.y + K*d.z;
  if (den < -1e-4) {
    float ts = (-K*o.z - o.y)/den; vec3 hs = o + d*ts;
    if (ts < t && hs.y > -D) {
      float lx = mod(hs.x+2.55, 1.7)-0.85, ax = abs(lx);
      if (ax < 0.5) {
        float st = fract(hs.z/0.4);
        c = vec3(0.2,0.21,0.22)*(0.7+0.5*step(0.5, fract(lx*30.0)))*(0.6+0.4*smoothstep(0.0,0.3,st));
        c = mix(c, vec3(0.6,0.45,0.05), step(0.9, st));
      } else c = vec3(0.55,0.56,0.57)*(ax > 0.8 ? 0.6 : 1.0);
      t = ts;
    }
    float td = (0.25-K*o.z - o.y)/den; vec3 hd = o + d*td;
    if (td > 0.0 && td < t && abs(mod(hd.x+2.55,1.7)-0.85) > 0.5 && abs(hd.x) < 2.55) { t = td; c = vec3(0.6,0.61,0.62); }
  }
  // balustrades
  for (int i = 0; i < 6; i++) {
    float bx = -2.55 + 1.7*floor(float(i)/2.0) + (mod(float(i),2.0) < 0.5 ? 0.2 : 1.5);
    float tb = (bx-o.x)/(abs(d.x) < 1e-4 ? 1e-4 : d.x);
    if (tb > 0.0 && tb < t) { vec3 hb = o+d*tb; float r = hb.y + K*hb.z;
      if (r > 0.0 && r < 1.03 && hb.z < D/K) { if (r < 0.25) { t = tb; c = vec3(0.42); } else if (r > 0.93) { t = tb; c = vec3(0.03); } else c *= vec3(0.8,0.88,0.86); } }
  }
  h = o + d*t;
  return c * mix(0.42, 0.2, clamp(-h.y/D, 0.0, 1.0));
}
`,
  patterns: /* glsl */ `
if (pat == ${PAT_WATER}) {
  vec2 p = vTPos.xz; float e = 0.04, h = mbW(p);
  float fade = 1.0 - smoothstep(0.03, 0.25, length(tdx) + length(tdy));
  tBump = vec2(mbW(p+vec2(e,0.))-h, mbW(p+vec2(0.,e))-h) * 0.45 * fade;
  tAlb *= 0.8 + 0.25*h; tR = mix(0.12, 0.04, fade);
} else if (pat == ${PAT_FILM}) {
  // printed frit and welded seams of the foil cushions
  float seam = 1.0 - smoothstep(0.0, 0.03, min(vTUv.x, 1.0-vTUv.x));
  float dots = 0.95 + 0.05*smoothstep(0.3, 0.7, fract(vTUv.y*18.0));
  tAlb *= dots*(1.0 - 0.3*seam);
  if (vTNrm.y < 0.0) { tE = 0.5; tAlb *= vec3(0.92,0.96,1.0); }
} else if (pat == ${PAT_SHAFT}) {
  vec3 w = vTW - cameraPosition;
  vec3 d = normalize(vec3(w.x*${f(Math.cos(MB2.h))} - w.z*(${f(Math.sin(MB2.h))}), w.y, w.x*(${f(Math.sin(MB2.h))}) + w.z*${f(Math.cos(MB2.h))}));
  tAlb = mbShaft(vec3(vTPos.x - (${f(CX)}), 0.0, vTPos.z - (${f(WELL[1])})), d); tE = 1.0; tR = 1.0;
} else if (pat == ${PAT_PAVE}) {
  vec2 g = vTUv / vec2(0.9, 0.6); g.x += mod(floor(g.y), 2.0)*0.5;
  vec2 q = (0.5-abs(fract(g)-0.5))*vec2(0.9,0.6); float id = tH(floor(g));
  float fw = max(length(tdx)+length(tdy), 0.002);
  float j = (1.0-smoothstep(0.004, 0.006+fw, min(q.x,q.y))) * clamp(0.02/(fw+0.01),0.,1.);
  vec4 A = textureGrad(uAlb, vec3(vTUv/1.2+id, 2.0), tdx/1.2, tdy/1.2);
  float stain = mbN(vTUv*0.35);
  tAlb *= (A.r/0.6)*(0.9+0.16*id)*(0.86+0.2*stain)*(1.0-0.45*j); tR += (id-0.5)*0.15; tCav = 1.0-0.4*j;
}`,
};

export const ENTRANCE_BUILDERS: Record<string, { exterior: ExteriorBuilder; dressExterior?: Dressing }> = {
  'marina-bay-2': { exterior: buildMarinaBay2, dressExterior: mb2 },
};
