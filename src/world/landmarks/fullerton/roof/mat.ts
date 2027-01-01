// One extended kit material for the roof: painted render, stone, ribbed metal, windows with rooms behind them,
// skylights, foliage, gilt letters and fabric. Night light comes from the bake; an analytic stand-in covers the unbaked case.
import * as THREE from 'three';
import { extendUber, surface, type BakeSurface, type ScanId, type Surface, type SurfaceSpec } from '../../_kit/kit';
import { withAtlas } from '../fullerton-mat/atlas';
import { ORIGIN } from '../plan';
import { AT, RUNS, VENT_W, Y, lightsIn, openHalf, pierHalf } from './layout';

const f = (v: number) => v.toFixed(3);
const NR = RUNS.length;
const KIND = { bays: 0, end: 1, pavilion: 2, blank: 3, jog: 4 };

// Per run: A origin + direction, B s0 step n length, C pier half, opening half, lights, kind.
const rA = RUNS.map((r) => new THREE.Vector4(r.a[0], r.a[1], r.F.d[0], r.F.d[1]));
const rB = RUNS.map((r) => new THREE.Vector4(r.s0, r.step, r.n, r.L));
const rC = RUNS.map((r) => new THREE.Vector4(pierHalf(r), openHalf(r), lightsIn(r), KIND[r.kind]));

const PARS = /* glsl */`
flat varying vec2 rfK;
uniform vec4 rfA[${NR}], rfB[${NR}], rfC[${NR}];
#if LM_TIER >= 2
const float rfTier = 1.0;
#else
const float rfTier = 0.0;
#endif
const vec3 RF_WARM = vec3(1.0, 0.68, 0.42);
const vec3 RF_ROOM = vec3(1.0, 0.48, 0.16);

float rfCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = hi - lo;
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float rfIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
float rfBox(vec2 p, vec2 lo, vec2 hi, float w) { return rfIn(p.x, lo.x, hi.x, w) * rfIn(p.y, lo.y, hi.y, w); }
float rfFbm(vec2 p) { return lmN(p) * 0.55 + lmN(p * 2.17 + 5.3) * 0.3 + lmN(p * 4.9 + 1.7) * 0.15; }
float rfSq(float x) { return x * x; }
// Lamp colour of one room: mostly warm tungsten, some neutral and a few cool.
vec3 rfLamp(float r) {
  if (r < 0.7) return mix(vec3(1.0, 0.36, 0.08), vec3(1.0, 0.5, 0.18), r / 0.7);
  if (r < 0.96) return mix(vec3(1.0, 0.6, 0.3), vec3(1.0, 0.74, 0.5), (r - 0.7) / 0.26);
  return mix(vec3(0.95, 0.88, 0.78), vec3(0.8, 0.87, 1.0), (r - 0.96) / 0.04);
}
vec3 rfTone(float L) { L = max(L, 0.0); return mix(RF_WARM, vec3(1.0, 0.8, 0.58), smoothstep(0.6, 2.5, L) * 0.5) * (L / (1.0 + L * 0.45)); }

// Room seen through a pane. m: metres inside the opening, par: view parallax per metre of depth.
// Returns (daylight shading, night radiance, curtain coverage).
vec3 rfRoom(vec2 m, vec2 size, vec2 par, float id, float px, float curtK, float depth) {
  float r1 = lmH(vec2(id, 1.7)), r2 = lmH(vec2(id, 5.3)), r3 = lmH(vec2(id, 9.1));
  vec2 rs = vec2(max(size.x + 0.8, 2.6), max(size.y + 0.9, 2.9));
  vec3 ro = vec3(clamp((m - size * 0.5) / rs + vec2(0.5, 0.5), 0.01, 0.99), 0.0);
  vec3 rd = vec3(par, 1.0) / vec3(rs, depth);
  vec3 tw = max((step(0.0, rd) - ro) / (rd + 1e-4), 0.0);
  float tt = min(tw.x, min(tw.y, tw.z));
  vec3 hp = ro + rd * tt;
  float room;
  if (tw.y <= tt) {
    if (rd.y > 0.0) { vec2 c = (hp.xz - 0.5) * vec2(1.4, 1.0); room = 0.9 + 1.6 * exp(-dot(c, c) * 14.0); }
    else room = 0.28;
  } else if (tw.z <= tt) {
    vec2 l = hp.xy - vec2(0.2 + 0.6 * r3, 0.5);
    room = 0.4 + 1.4 * exp(-dot(l, l) * 10.0) + 0.2 * hp.y;
    room *= 1.0 - 0.55 * step(hp.y, 0.32) * step(0.35, lmH(vec2(floor(hp.x * 5.0), id)));
    room *= 1.0 - 0.3 * rfBox(hp.xy, vec2(0.62, 0.45), vec2(0.82, 0.7), 0.02) * step(0.4, r1);
  } else room = 0.45 + 0.35 * hp.y - 0.2 * hp.z;
  room = mix(0.7, room, 0.4 + 0.6 * (1.0 - smoothstep(0.2, 0.8, px)));
  // Sheers and drapes just behind the glass.
  vec2 g = (m + par * 0.12) / size;
  float draw = curtK * (r2 < 0.3 ? 1.2 : r2 < 0.8 ? 0.18 + 0.3 * fract(r2 * 7.0) : 0.06);
  float curt = draw > 0.95 ? 1.0 : 1.0 - rfIn(g.x, draw * (0.6 + 0.8 * r1), 1.0 - draw * (1.4 - 0.8 * r1), px / size.x);
  curt *= step(0.001, curtK);
  float fold = mix(0.82, 0.68 + 0.32 * sin(m.x * 30.0 + sin(m.x * 7.0) * 2.0), 1.0 - smoothstep(0.02, 0.08, px));
  return vec3(mix(room, fold, curt), mix(room, 0.7 * fold, curt), curt);
}
`;

const BODY = /* glsl */`
int mode = int(lmU0.x + 0.5);
vec3 P = vLmWorld - vec3(${ORIGIN.map(f).join(', ')});
vec3 N = lmWorldN;
vec2 T2 = normalize(vec2(N.z, -N.x) + vec2(1e-5, 0.0));
vec2 fw = max(fwidth(vLmUv), vec2(1e-4));
float px = max(max(length(dFdx(vLmWorld)), length(dFdy(vLmWorld))) * 0.8, 1e-3);
bool wall = abs(N.y) < 0.6;
vec2 Q = wall ? vec2(dot(P.xz, T2), P.y) : P.xz;
vec3 V = normalize(vViewPosition);
mat3 VM = mat3(viewMatrix);
vec3 tgV = VM * vec3(T2.x, 0.0, T2.y), btV = VM * vec3(0.0, 1.0, 0.0);
vec3 rv = vec3(dot(-V, tgV), dot(-V, btV), max(dot(V, lmN0), 0.2));
vec2 par = clamp(rv.xy / rv.z, vec2(-2.5), vec2(2.5));
float fres = pow(1.0 - clamp(dot(lmN0, V), 0.0, 1.0), 3.0);
float near = 1.0 - smoothstep(0.03, 0.12, px);

if (mode == 1 || mode == 9) {
  int skin = int(lmU0.y + 0.5);
  float wth = lmU0.z;
  vec3 alb = vLmColor.rgb;
  vec2 bump = vec2(0.0);
  float edgeD = 1.0;
  float occ = 1.0, cav = 1.0, rough = t0.x, metal = t0.y;
  vec2 q = (skin == 4 || skin == 5 || skin == 8) ? vLmUv : Q;
  float macro = rfFbm(q * vec2(0.12, 0.16)), mid = rfFbm(q * vec2(0.8, 0.7) + 3.0);
  alb *= 1.0 + ((macro - 0.5) * 0.14 + (mid - 0.5) * 0.1) * wth;
  rough += ((mid - 0.5) * 0.3 + (macro - 0.5) * 0.15) * max(wth, 0.3);

  // Facade run this vertex belongs to.
  int ri = int(rfK.y + 0.5) - 1;
  bool onRun = ri >= 0 && ri < ${NR};
  float s = 0.0, o = 0.0, facing = 0.0, sideK = 0.0;
  vec4 B = vec4(0.0, 5.0, 0.0, 5.0), C = vec4(0.7, 2.0, 5.0, 4.0);
  vec3 runT = tgV;
  if (onRun) {
    vec4 A = rfA[ri]; B = rfB[ri]; C = rfC[ri];
    vec2 d = P.xz - A.xy;
    s = dot(d, A.zw); o = dot(d, vec2(-A.w, A.z));
    facing = dot(N.xz, vec2(-A.w, A.z)); sideK = dot(N.xz, A.zw);
    runT = VM * vec3(A.z, 0.0, A.w);
  }
  float y = P.y;
  float k = clamp(floor((s - B.x) / B.y + 0.5), 0.0, B.z);
  float dx = s - B.x - k * B.y;                 // from the nearest pilaster
  float bk = clamp(floor((s - B.x) / B.y), 0.0, max(B.z - 1.0, 0.0));
  float bx = s - B.x - (bk + 0.5) * B.y;        // from the bay centre

  if ((skin == 1 || skin == 7) && wall) { // ashlar
    vec2 cs = vec2(1.3, 0.6);
    float cy = (y - ${f(AT.y0)}) / cs.y, row = floor(cy), fy = fract(cy);
    float cx = (onRun ? s : q.x) / cs.x + mod(row, 2.0) * 0.5;
    edgeD = min(min(fy, 1.0 - fy) * cs.y, min(fract(cx), 1.0 - fract(cx)) * cs.x);
    float id = lmH(vec2(floor(cx), row + 7.0));
    float aa = 1.0 - smoothstep(0.15, 0.7, px / cs.y);
    float j = max(rfCov(cy, -0.02, 0.02, px / cs.y), rfCov(cx, -0.009, 0.009, px / cs.x) * 0.8);
    alb *= (1.0 + (id - 0.5) * 0.14 * aa) * (1.0 - j * 0.38);
    cav *= 1.0 - j * 0.5; occ *= 1.0 - j * 0.4;
    float dy = (fy < 0.5 ? fy : fy - 1.0) * cs.y;
    bump.y = -sign(dy) * (1.0 - smoothstep(0.0, 0.035 + px, abs(dy))) * aa * 0.4;
  } else if (skin == 2 && wall) { // fine horizontal grooves of the parapet band
    float cy = (y - ${f(Y.b0)}) / 0.37;
    float j = rfCov(cy, 0.0, 0.07, px / 0.37);
    alb *= 1.0 - 0.22 * j; cav *= 1.0 - 0.4 * j;
    bump.y = 0.35 * j;
  } else if (skin == 3 && wall) { // dentil course
    float c = (onRun ? s : q.x) / 0.16;
    float gap = rfCov(c, 0.62, 1.0, px / 0.16);
    alb *= 1.0 - 0.25 * gap; cav *= 1.0 - 0.5 * gap; occ *= 1.0 - 0.4 * gap;
    bump.x = (fract(c) - 0.3) * 0.8 * near;
  } else if (skin == 4) { // standing-seam metal roof; v runs down the slope
    float c = vLmUv.x / 0.5, w = fw.x / 0.5;
    float seam = rfCov(c, 0.0, 0.08, w);
    float lap = rfCov(vLmUv.y / 5.7, 0.0, 0.012, fw.y / 5.7);
    float id = lmH(vec2(floor(c), floor(vLmUv.y / 5.7)));
    float aa = 1.0 - smoothstep(0.15, 0.6, w);
    float streak = lmN(vec2(vLmUv.x * 1.7, vLmUv.y * 0.18));
    alb *= (1.0 + (id - 0.5) * 0.08 * aa) * (1.0 - 0.28 * seam - 0.4 * lap) * (0.93 + 0.12 * streak);
    alb *= 1.0 - 0.12 * smoothstep(0.55, 0.8, rfFbm(vLmUv * 0.35));
    bump.x = (fract(c) < 0.04 ? -0.6 : fract(c) < 0.1 ? 0.6 : 0.0) * aa;
    rough += (streak - 0.5) * 0.2;
    occ *= 1.0 - 0.3 * seam;
  } else if (skin == 5) { // louvres
    float c = vLmUv.y / lmU1.x, w = fw.y / lmU1.x;
    float gap = rfCov(c, 0.0, 0.4, w);
    alb = mix(alb, t2.rgb, gap); cav *= 1.0 - 0.6 * gap; occ *= 1.0 - 0.5 * gap;
    bump.y = -0.5 * (1.0 - smoothstep(0.2, 0.7, w));
  } else if (skin == 6 && wall) { // vertical fins of the court screen
    float c = q.x / 1.2;
    float j = rfCov(c, 0.0, 0.025, px / 1.2);
    alb *= 1.0 - 0.1 * j;
  } else if (skin == 8) { // decking boards
    float c = vLmUv.y / 0.15, w = fw.y / 0.15, aa = 1.0 - smoothstep(0.2, 0.8, w);
    alb *= (1.0 + (lmH(vec2(floor(c), floor(vLmUv.x / 2.4 + lmH(vec2(floor(c), 2.0))))) - 0.5) * 0.3 * aa) * (1.0 - 0.4 * rfCov(c, 0.0, 0.08, w));
  }

  if (wall && wth > 0.0 && skin != 5) {
    float streak = smoothstep(0.45, 0.85, lmN(vec2(q.x * 3.0, q.y * 0.18)) * 0.6 + mix(0.5, lmN(vec2(q.x * 12.0, q.y * 0.7)), 0.3 + 0.7 * near) * 0.4);
    float below = y < ${f(AT.y0)} ? ${f(AT.y0)} - y : y < ${f(AT.y1)} ? ${f(AT.y1 - 0.7)} - y : y < ${f(Y.c0)} ? ${f(Y.c0)} - y : y < ${f(Y.b0)} ? ${f(Y.b0)} - y : ${f(Y.top)} - y;
    float src = 1.0;
    if (onRun && B.z > 0.5) {
      // Water leaves the sill ends and the hood of each bay.
      float ab = abs(bx), inBay = 1.0 - smoothstep(C.y - 0.1, C.y + 0.2, ab);
      if (y < ${f(Y.sill - 0.1)}) { below = mix(below, ${f(Y.sill - 0.1)} - y, step(0.5, inBay)); src += 1.2 * exp(-rfSq((ab - C.y + 0.15) / 0.2)); }
      else if (y < ${f(Y.t1)} && inBay > 0.5) below = ${f(Y.t1)} - y;
      else if (y > ${f(Y.c1)} && y < ${f(Y.v0)}) { float vp = B.y / max(1.0, floor(B.y / 1.9 + 0.5)); src += 1.0 - smoothstep(0.1, 0.3, abs(fract((s - B.x) / vp) - 0.5) * vp); below = mix(below, ${f(Y.v0)} - y, step(1.5, src)); }
      edgeD = min(edgeD, min(abs(abs(dx) - C.x), abs(dx)));
    } else if (skin == 7) {
      // Wall under an attic sill; uv in metres from the middle of the sill, shifted by 8.
      float ax = abs(vLmUv.x - 8.0), fade = 1.0 - smoothstep(0.95, 1.3, ax);
      below = mix(below, 8.0 - vLmUv.y, step(0.5, fade)); src = mix(1.0, 0.8 + 1.0 * smoothstep(0.5, 0.95, ax), fade);
    }
    below = max(below, 0.0);
    float len = 0.35 + 1.8 * rfSq(lmN(vec2(q.x * 1.6, 4.0)));
    float drip = src * exp(-below / len);
    float dirt = clamp((streak * (0.06 + 1.1 * drip) + 0.2 * exp(-below / 0.2)) * wth * (0.7 + 0.6 * mid), 0.0, 0.75);
    alb = mix(alb, alb * vec3(0.62, 0.6, 0.56), dirt);
    rough += dirt * 0.15;
    if (rfTier > 0.5 && near > 0.0) {
      // Fine grain, and slight wear along arrises and ledges.
      float g = (lmN(q * 110.0) - 0.5) * 0.6 + (lmN(q * 47.0 + 2.0) - 0.5) * 0.4;
      float e = min(edgeD, min(below, abs(y - ${f(Y.floor + 0.3)})));
      float wear = (1.0 - smoothstep(0.0, 0.05 + 0.05 * lmN(q * 9.0), e)) * (0.4 + 0.6 * lmN(q * 25.0));
      alb *= 1.0 + (g * 0.07 + wear * 0.06) * near * max(wth, 0.4);
      rough += wear * 0.12 * near;
      bump += vec2(g, lmN(q * 90.0 + 7.0) - 0.5) * 0.25 * near;
    }
  } else if (!wall && wth > 0.0 && skin == 0) {
    // Ponding stains on flat roofs.
    float pond = smoothstep(0.55, 0.7, rfFbm(P.xz * 0.4 + 9.0));
    alb *= 1.0 - 0.15 * pond * wth; rough -= 0.15 * pond;
  }

  // Analytic stand-in for the baked fixtures.
  float down = smoothstep(0.2, 0.8, -N.y), upK = 1.0 - smoothstep(0.45, 0.85, N.y);
  float L = lmU0.w * vLmInfo.y;
  vec3 extra = vec3(0.0);
  float glassK = 0.0;
  if (onRun && B.z > 0.5) {
    float h = y - ${f(Y.floor)};
    float vary = 0.7 + 0.6 * lmH(vec2(k, float(ri)));
    float onPier = 1.0 - smoothstep(C.x - 0.05, C.x + 0.25, abs(dx));
    float cone = exp(-rfSq(dx / (0.3 + max(h, 0.0) * 0.15)));
    float pier = onPier * (0.2 + 3.0 * exp(-max(h, 0.0) / 1.6)) * (0.6 + 0.4 * exp(-rfSq(dx / (0.35 + max(h, 0.0) * 0.3)))) * smoothstep(0.0, 0.35, h);
    float wash = cone * (0.01 + 0.15 * exp(-max(h, 0.0) / 1.4));
    float under = exp(-max(${f(Y.c0)} - y, 0.0) / 0.35) * 0.12 * cone;
    float spill = exp(-rfSq(bx / (C.y * 0.9)) - rfSq((y - 33.6) / 1.1)) * 0.05;
    float Lf = 0.02 + vary * (pier * mix(0.45, 1.0, clamp(facing, 0.0, 1.0)) + wash + under) + spill;
    Lf = mix(Lf, 0.03 + 0.6 * cone * vary, down);
    if (y > ${f(Y.c1)}) Lf = 0.015 + 0.04 * exp(-(y - ${f(Y.c1)}) / 0.5) * cone;
    L = Lf * lmU0.w * vLmInfo.y * (C.w > 0.5 ? 0.7 : 1.0) * (mode == 9 ? 0.4 : 1.0);
    if (y < ${f(Y.c0)}) occ *= 1.0 - 0.25 * exp(-(${f(Y.c0)} - y) / 0.5) * (1.0 - down);
    occ *= 1.0 - 0.3 * exp(-max(h, 0.0) / 0.4);
  } else if (onRun) L = 0.03 * lmU0.w * vLmInfo.y;
  L *= mix(upK, 1.0, 0.1);

  if (mode == 9 && onRun) {
    // Distant stand-in for the modelled bays.
    float w = max(px, 0.01);
    vec2 g = vec2(bx, y) + par * 0.25;
    if (B.z > 0.5) {
      float oh = C.y - 0.1, n = C.z, pitch = 2.0 * oh / n;
      float lx = (g.x + oh) / pitch;
      float win = rfBox(g, vec2(-oh, ${f(Y.sill)}), vec2(oh, ${f(Y.head)}), w) * rfCov(lx, 0.17, 0.83, w / pitch);
      float tr = rfBox(g, vec2(-oh, ${f(Y.t0)}), vec2(oh, ${f(Y.t1)}), w) * rfCov(g.y / 0.15, 0.0, 0.5, w / 0.15);
      float fr = rfBox(vec2(bx, y), vec2(-oh, ${f(Y.f0 + 0.1)}), vec2(oh, ${f(Y.f1 - 0.1)}), w) - rfBox(vec2(bx, y), vec2(-oh + 0.1, ${f(Y.f0 + 0.2)}), vec2(oh - 0.1, ${f(Y.f1 - 0.2)}), w);
      float edge = rfIn(abs(dx), C.x, C.x + 0.18, w) * step(y, ${f(Y.c0)});
      float headSh = rfBox(vec2(bx, y), vec2(-C.y, ${f(Y.c0 - 0.3)}), vec2(C.y, ${f(Y.c0)}), w);
      alb *= 1.0 - 0.25 * fr - 0.3 * edge - 0.25 * headSh;
      cav *= 1.0 - 0.5 * fr - 0.4 * edge;
      float id = bk + float(ri) * 20.0, rr = lmH(vec2(id, 3.3));
      float lvl = rr < 0.2 ? 0.0 : 0.35 + 1.1 * rfSq(lmH(vec2(id, 8.1)));
      vec3 rm = rfRoom(vec2(g.x + oh, g.y - ${f(Y.sill)}), vec2(2.0 * oh, ${f(Y.head - Y.sill)}), par, id, w, 0.9, 4.0);
      vec3 gc = mix(vec3(0.12, 0.14, 0.17) * (0.7 + 0.4 * rm.x), vec3(0.2, 0.2, 0.19) * rm.x, rm.z * 0.6);
      alb = mix(alb, gc, win); alb = mix(alb, vec3(0.06), tr);
      glassK = win * (1.0 - rm.z * 0.5);
      extra = rfLamp(lmH(vec2(id, 9.1))) * lvl * (rm.y * win * (0.6 + 0.6 * lmH(vec2(floor(lx), id))) + 0.2 * tr) * 0.6;
      L *= 1.0 - max(win, tr);
      // Groove between the paired pilasters.
      float gr = rfIn(dx, -0.04, 0.04, w) * step(y, ${f(Y.c0)});
      alb *= 1.0 - 0.3 * gr; cav *= 1.0 - 0.6 * gr;
      if (C.w < 0.5) {
        float vp = B.y / max(1.0, floor(B.y / 1.9 + 0.5)), vh = ${f(VENT_W / 2)} / vp;
        float vent = rfBox(vec2(s, y), vec2(B.x, ${f(Y.v0)}), vec2(B.x + B.y * B.z, ${f(Y.v1)}), w) * rfCov((s - B.x) / vp, 0.5 - vh, 0.5 + vh, w / vp);
        alb *= 1.0 - 0.4 * vent;
      }
    }
    float den = rfIn(y, ${f(Y.c1 + 0.05)}, ${f(Y.c1 + 0.3)}, w) * rfCov(s / 0.16, 0.55, 1.0, w / 0.16);
    float grv = rfCov((y - ${f(Y.b0)}) / 0.37, 0.0, 0.07, w / 0.37) * step(${f(Y.b0)}, y);
    float lip = rfIn(y, ${f(Y.b0 - 0.12)}, ${f(Y.b0)}, w);
    alb *= 1.0 - 0.35 * den - 0.22 * grv - 0.4 * lip;
  }

  vec3 em = alb * rfTone(L * cav) * mix(1.0, vLmColor.a, 0.3);
#ifndef SR_LIT
  alb *= 1.0 - 0.25 * uLmWetU * t7.y;
#endif
  diffuseColor.rgb = alb;
  roughnessFactor = clamp(mix(rough, 0.08, glassK), 0.05, 1.0);
  metalnessFactor = clamp(mix(metal, 0.55 + 0.3 * fres, glassK), 0.0, 1.0);
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metalnessFactor *= 0.35; roughnessFactor = max(roughnessFactor, 0.3);
#endif
  vec3 bT = skin == 4 || skin == 5 || skin == 8 ? lmTg : (onRun && abs(facing) > 0.9 ? runT : tgV);
  vec3 bB = skin == 4 || skin == 5 || skin == 8 ? lmBt : btV;
  normal = normalize(lmN0 + bT * bump.x + bB * bump.y);
  totalEmissiveRadiance = (em + extra) * uLmNight * uLmGlow;
  lmOcc = occ;
  lmAO = clamp(vLmColor.a * occ, 0.0, 1.0);
} else if (mode == 2) {
  // Window. uv in metres from the lower left; glow = level; phase packs size and id.
  float pk = floor(rfK.y + 0.5);
  vec2 size = vec2(mod(pk, 256.0), mod(floor(pk / 256.0), 128.0)) * 0.1;
  float id = floor(pk / 32768.0);
  float w = max(fw.x, fw.y);
  vec2 m = vLmUv;
  float bars = 0.0;
  if (lmU1.x > 0.0) { // drawn joinery for distant or small panes
    vec2 cnt = max(floor(size / lmU1.xy + 0.5), 1.0);
    vec2 pc = m / size * cnt, pw = w / size * cnt, bw = 0.04 / size * cnt;
    bars = max(rfCov(pc.x, -bw.x, bw.x, pw.x), rfCov(pc.y, -bw.y, bw.y, pw.y));
    bars = max(bars, 1.0 - rfBox(m, vec2(0.06), size - 0.06, w));
  }
  if (lmU1.z > 0.0) bars = max(bars, rfCov(m.y / lmU1.z, 0.5, 1.0, w / lmU1.z)); // louvred transom
  vec3 rm = rfRoom(m, size, par, id, w, lmU0.y, lmU0.z);
  float headSh = 1.0 - 0.45 * smoothstep(size.y - 0.4, size.y, m.y);
  float probe = 0.0;
#if defined(SR_BAKE_API) && defined(SR_LIT)
  probe = srProbeCover(vLmWorld);
#endif
  // A faint horizon in the reflection keeps the panes from reading as one flat tone.
  float hz = 0.65 + 0.75 * smoothstep(-0.2, 0.05, rv.y + (lmH(vec2(id, 2.2)) - 0.5) * 0.2 + 0.25 * (lmN(vec2(rv.x * 6.0 + P.x * 0.15 + P.z * 0.15, 3.0)) - 0.5));
  vec3 gc = mix(vLmColor.rgb * (0.75 + 0.35 * rm.x) * hz, vec3(0.36, 0.36, 0.34) * rm.x * mix(1.0, 0.9, probe), rm.z * 0.65);
  float gk = 1.0 - bars;
  float r3 = lmH(vec2(id, 9.1));
  vec3 lc = rfLamp(fract(r3 * 3.7 + 0.21));
  if (size.x > 6.0) rm.y *= (0.35 + 0.9 * lmH(vec2(floor(m.x / 1.5), id))) * (0.5 + 0.8 * (1.0 - m.y / size.y));
  vec3 em = lc * rfK.x * lmU0.w * rm.y * (0.7 + 0.3 * headSh) * gk + t2.rgb * RF_WARM * 0.08 * bars + lc * rfK.x * 0.05 * bars;
  diffuseColor.rgb = mix(t2.rgb, gc * headSh, gk);
  float pr = lmH(vec2(floor(m.x / 0.9) + id, 4.4));
  roughnessFactor = mix(0.55, 0.04 + 0.05 * pr + 0.05 * rm.z, gk);
  metalnessFactor = clamp((lmU1.w * (1.0 - rm.z * 0.45) + mix(0.3, 0.15, probe) * fres) * gk, 0.0, 1.0);
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metalnessFactor *= 0.35; roughnessFactor = max(roughnessFactor, 0.3);
#endif
  vec2 tilt = (vec2(pr, lmH(vec2(floor(m.x / 0.9) + id, 6.1))) - 0.5) * 0.025;
  if (rfTier > 0.5) tilt += (vec2(lmN(m * 3.0 + id), lmN(m * 3.0 + id + 5.0)) - 0.5) * 0.02;
  normal = normalize(lmN0 + (tgV * tilt.x + btV * tilt.y) * gk);
  totalEmissiveRadiance = em * 0.85 * uLmNight * uLmGlow;
  lmOcc = 0.85; lmAO = 0.85;
#ifdef SR_LIT
  srWetMask = 0.3; srPorosity = 0.0;
#endif
} else if (mode == 3) {
  // Skylight and clerestory glazing on a metric grid.
  vec2 cell = lmU1.xy;
  vec2 c = vLmUv / cell, w = fw / cell;
  float bw = lmU1.z;
  float bars = max(rfCov(c.x, -bw / cell.x, bw / cell.x, w.x), rfCov(c.y, -bw / cell.y, bw / cell.y, w.y));
  float gk = 1.0 - bars, r = lmH(floor(c));
  vec3 rv2 = vec3(dot(-V, lmTg), dot(-V, lmBt), max(dot(V, lmN0), 0.25));
  vec2 deep = vLmUv + clamp(rv2.xy / rv2.z, vec2(-2.0), vec2(2.0)) * lmU0.z;
  float inner = 0.55 + 0.5 * lmN(deep * 0.25) + 0.4 * rfCov(deep.x / 5.7, 0.0, 0.25, 0.05);
  float aa = 1.0 - smoothstep(0.2, 0.7, max(w.x, w.y));
  vec3 gc = vLmColor.rgb * inner * (1.0 + (r - 0.5) * 0.25 * aa);
  diffuseColor.rgb = mix(t2.rgb, gc, gk);
  roughnessFactor = mix(0.5, 0.1 + 0.06 * r, gk);
  metalnessFactor = mix(0.2, clamp(lmU1.w + 0.3 * fres, 0.0, 1.0), gk);
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metalnessFactor *= 0.35; roughnessFactor = max(roughnessFactor, 0.3);
#endif
  normal = normalize(lmN0 + (lmTg * (r - 0.5) + lmBt * (lmH(floor(c) + 3.0) - 0.5)) * 0.03 * gk * aa);
  totalEmissiveRadiance = RF_ROOM * lmU0.w * vLmInfo.y * inner * gk * uLmNight * uLmGlow;
#ifdef SR_LIT
  srWetMask = 0.4; srPorosity = 0.0;
#endif
} else if (mode == 4) {
  // Clipped foliage.
  vec2 q = vec2(P.x + P.z * 0.7 + P.y * 0.31, P.y + P.z * 0.8 - P.x * 0.45);
  float k1 = 1.0 - smoothstep(0.08, 0.4, px), k2 = 1.0 - smoothstep(0.015, 0.06, px);
  float n1 = lmN(q * 1.3), n2 = lmN(q * 7.0 + 3.0), n3 = lmN(mat2(0.8, 0.6, -0.6, 0.8) * q * 26.0 + 8.0);
  float leaf = mix(0.5, n2, k1) * 0.55 + mix(0.5, n3, k2) * 0.45;
  // Individual leaves: jittered cells with dark gaps between them.
  vec2 lc = mat2(0.6, 0.8, -0.8, 0.6) * q * 18.0 + (vec2(n2, n3) - 0.5) * 1.5, li = floor(lc), lf = fract(lc) - 0.5;
  float lr = lmH(li);
  lf += (vec2(lr, fract(lr * 13.0)) - 0.5) * 0.3;
  float blade = 1.0 - smoothstep(0.25, 0.5, length(lf * vec2(1.0, 1.5)));
  leaf = mix(leaf, leaf * 0.5 + blade * (0.25 + 0.45 * lr), k2 * 0.6);
  vec3 alb = vLmColor.rgb * mix(vec3(0.85, 0.92, 0.82), vec3(1.12, 1.1, 0.9), n1) * (0.45 + 1.1 * leaf);
  alb *= mix(0.8, 1.1, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
  if (lmU0.y > 0.0) {
    float fl = smoothstep(0.62, 0.75, lmN(q * 9.0 + 1.0) * 0.6 + lmN(q * 2.0) * 0.4);
    alb = mix(alb, t2.rgb * (0.6 + 0.8 * leaf), mix(0.3, fl, k1) * lmU0.y);
  }
  diffuseColor.rgb = alb;
  roughnessFactor = 0.6 + 0.2 * n3;
  normal = normalize(lmN0 + VM * (vec3(n2 - 0.5, n3 - 0.5, fract(n2 * 7.0) - 0.5) * 0.9 * k1 + vec3(lf, lr - 0.5) * 0.5 * k2));
  lmOcc = 0.65 + 0.45 * leaf; lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
  totalEmissiveRadiance = alb * rfTone(lmU0.w * vLmInfo.y) * uLmNight * uLmGlow;
} else if (mode == 5) {
  // Gilt letters: brushed gold faces, darker returns; lit warm white at night.
  float face = lmU0.y;
  float brush = lmN(vec2(vLmUv.x * 2.0, vLmUv.y * 40.0));
  vec3 g = vLmColor.rgb * (0.92 + 0.16 * brush);
  diffuseColor.rgb = g;
  roughnessFactor = t0.x + (brush - 0.5) * 0.1;
  // Gilding keeps its colour in shade: a share of sky bounce, stronger toward the top of each stroke.
  float lift = (0.1 + 0.08 * clamp((P.y - ${f(Y.b0)}) / ${f(Y.top - Y.b0)}, 0.0, 1.0)) * (0.4 + 0.6 * face);
#ifdef SR_LIT
  srLocalIrradiance = vec3(1.0, 0.95, 0.85) * lift * 5.0 * (1.0 - uLmNight);
  vec3 dayG = g * lift * 0.5;
#else
  vec3 dayG = g * lift;
#endif
  totalEmissiveRadiance = vec3(1.0, 0.6, 0.12) * lmU0.w * face * uLmNight * uLmGlow + dayG * (1.0 - uLmNight);
} else if (mode == 6) {
  totalEmissiveRadiance = t3.rgb * vLmInfo.y * uLmNight * uLmGlow;
} else if (mode == 7) {
  // Tensile fabric and curtains. glow carries light from beneath.
  float seam = lmU1.x > 0.0 ? rfCov(vLmUv.x / lmU1.x, 0.0, 0.03, fw.x / lmU1.x) : 0.0;
  float n = rfFbm(vLmUv * 0.8);
  vec3 alb = vLmColor.rgb * (0.95 + 0.08 * n) * (1.0 - 0.2 * seam);
  diffuseColor.rgb = alb;
  totalEmissiveRadiance = alb * RF_WARM * lmU0.w * vLmInfo.y * uLmNight * uLmGlow;
} else if (mode == 10) {
  // Enclosed interior: its own light by day and night.
  float n = 0.85 + 0.3 * lmN(Q * 1.5);
  vec3 irr = mix(vec3(0.9, 0.92, 1.0) * 0.12, RF_ROOM * 2.5, uLmNight) * lmU0.w * n;
  diffuseColor.rgb = vLmColor.rgb * n;
#ifdef SR_LIT
  srIndoorMix = 0.85; srLocalIrradiance = irr * 2.0; srWetMask = 0.0;
#else
  totalEmissiveRadiance = vLmColor.rgb * irr * 0.5;
#endif
} else if (mode == 8) {
  // Singapore flag; uv in 0..1.
  vec2 u = vLmUv * vec2(1.5, 1.0);
  float w = max(fw.y, 0.004);
  vec3 red = vec3(0.75, 0.02, 0.04), wht = vec3(0.85);
  vec3 alb = mix(wht, red, rfIn(u.y, 0.5, 2.0, w));
  vec2 c = u - vec2(0.27, 0.75);
  float cres = (1.0 - smoothstep(0.17 - w, 0.17 + w, length(c))) * smoothstep(0.16 - w, 0.16 + w, length(c - vec2(0.07, 0.0)));
  float stars = 0.0;
  for (int i = 0; i < 5; i++) { float a = 1.5708 + float(i) * 1.2566; stars = max(stars, 1.0 - smoothstep(0.03 - w, 0.03 + w, length(c - vec2(0.1, 0.0) - 0.085 * vec2(cos(a), sin(a))))); }
  alb = mix(alb, wht, max(cres, stars));
  diffuseColor.rgb = alb;
  totalEmissiveRadiance = alb * RF_WARM * lmU0.w * uLmNight * uLmGlow;
}
`;

const uber = extendUber(withAtlas({
  id: 'fullerton-roof', pars: PARS, code: BODY, vertexPars: 'flat varying vec2 rfK;', vertex: 'rfK = lmInfo.yz;', vertexStatic: true,
  uniforms: { rfA: { value: rA }, rfB: { value: rB }, rfC: { value: rC } },
}));


interface O { rough?: number; metal?: number; scan?: ScanId; ss?: number; macro?: number; wth?: number; c2?: number; p?: number; bake?: BakeSurface | false; wet?: number }
const SKIN = { plain: 0, ashlar: 1, groove: 2, dentil: 3, seam: 4, louvre: 5, fin: 6, apron: 7, boards: 8 };
/** Share of the analytic light kept over the bake. */
const KEEP = 0.25;
function solid(color: number, light: number, skin: keyof typeof SKIN = 'plain', o: O = {}, mode = 1): Surface {
  const spec: SurfaceSpec = {
    color, color2: o.c2 ?? 0x202224, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0, variation: 0, grime: 0, wet: o.wet ?? 1, uber,
    scan: o.scan, scanStrength: o.ss, scanMacro: o.macro,
    bake: o.bake === false ? false : { keep: KEEP, ...o.bake },
    params: [mode, SKIN[skin], o.wth ?? 0.4, light, o.p ?? 0.15, 0, 0, 0],
  };
  return surface(spec);
}
function custom(mode: number, color: number, a: number, b: number, c: number, u1: number[] = [0, 0, 0, 0], o: SurfaceSpec = {}): Surface {
  return surface({ color, roughness: 0.8, variation: 0, grime: 0, uber, params: [mode, a, b, c, ...u1], ...o });
}
interface Win { curt?: number; depth?: number; gain?: number; bars?: [number, number]; louvre?: number; refl?: number; glass?: number; frame?: number; spill?: number; dark?: boolean }
const win = (o: Win) => custom(2, o.glass ?? 0x6c7882, o.curt ?? 0.8, o.depth ?? 4, o.gain ?? 0.75, [o.bars?.[0] ?? 0, o.bars?.[1] ?? 9, o.louvre ?? 0, o.refl ?? 0.6],
  { color2: o.frame ?? (o.dark ? 0x6a6864 : 0xd4d2ca), wet: 0, bake: { light: o.dark ? 0 : 0.1, nightSky: o.dark ? 0.3 : 1, density: 0.25, ao: 0.5, emit: { color: 0xffb070, intensity: o.spill ?? 0 } } });
const sky = (glass: number, frame: number, cell: [number, number], gain: number, depth = 3, refl = 0.55, bar = 0.05) =>
  custom(3, glass, 0, depth, gain, [cell[0], cell[1], bar, refl], { color2: frame, bake: { light: 0.1, nightSky: 0.5, density: 0.3, emit: { color: 0, intensity: 0 } } });
const glow = (color: number, k: number, day = 0xcfc8b8) => custom(6, day, 0, 0, 0, undefined, { glow: { mode: 'emit', color, intensity: k }, bake: { density: 0, emit: { color: 0, intensity: 0 }, opacity: 0 } });

const WHITE = 0xd3d1ca, WHITE2 = 0xcac8c1, STONE = 0xb3a693, TRIM = 0xbcaf9b;
const paint: O = { scan: 'render', ss: 0.35, macro: 0.35, wth: 0.45, rough: 0.62 };
const fac: O = { ...paint, bake: { density: 2.2, light: 1, nightSky: 0.6 } };
const dim: O = { ...paint, bake: { density: 0.4, nightSky: 0.5, light: 0.6 } };
const thin: BakeSurface = { density: 0.3, opacity: 0 };

export const R = {
  // Facade of the upper storey (light 1 = full stand-in).
  wall: solid(WHITE2, 1, 'plain', { ...fac, bake: { density: 2.2, light: 0.55, nightSky: 0.5 } }),
  pier: solid(WHITE, 1, 'plain', fac),
  trim: solid(WHITE, 1, 'plain', { ...fac, rough: 0.55 }),
  joinery: solid(0xd6d4cc, 0.8, 'plain', { rough: 0.45, wth: 0.1, bake: { density: 1.0, light: 0.6, keep: 0.3, nightSky: 0.6 } }),
  dentil: solid(WHITE, 1, 'dentil', { ...paint, bake: { density: 0.6, light: 0.5 } }),
  band: solid(WHITE, 1, 'groove', { ...paint, bake: { density: 0.6, nightSky: 0.4, light: 0.35 } }),
  far: solid(WHITE, 0.8, 'plain', { ...paint, ss: 0.4, macro: 0.4, bake: { density: 1.2, keep: 1, light: 0.6, nightSky: 0.45 } }, 9),
  vent: solid(0x3a3d40, 0.2, 'louvre', { c2: 0x15171a, p: 0.09, rough: 0.5, bake: { density: 0.2 } }),
  slot: solid(0xa9a8a2, 0.6, 'louvre', { c2: 0x8c8b86, p: 0.07, rough: 0.6, wth: 0.2, bake: { density: 0.2, light: 0.5, nightSky: 0.6 } }),
  // Free-standing white.
  white: solid(WHITE, 0.06, 'plain', { ...paint, bake: { keep: 0.4 } }),
  whiteDim: solid(WHITE2, 0.03, 'plain', dim),
  screen: solid(WHITE, 0.03, 'fin', { ...dim, wth: 0.12, macro: 0.15, bake: { density: 0.4, nightSky: 0.3, light: 0.1 } }),
  louvre: solid(0xc0c2c2, 0.03, 'louvre', { c2: 0x9a9c9c, p: 0.25, rough: 0.5, bake: { density: 0.5, nightSky: 0.6 } }),
  // Stone attic.
  stone: solid(STONE, 0.3, 'ashlar', { scan: 'shanghai-plaster', wth: 0.8, rough: 0.82, bake: { keep: 0.2, density: 1.2, light: 0.7 } }),
  apron: solid(STONE, 0.3, 'apron', { scan: 'shanghai-plaster', wth: 0.8, rough: 0.82, bake: { keep: 0.2, density: 1.2, light: 0.7 } }),
  stoneTrim: solid(TRIM, 0.4, 'plain', { scan: 'cast-stone', wth: 0.6, rough: 0.75, bake: { keep: 0.2, light: 0.7 } }),
  plinth: solid(0xa89c8a, 0.15, 'ashlar', { scan: 'shanghai-plaster', wth: 0.8, rough: 0.85, bake: { density: 0.2 } }),
  // Roofs and decks.
  seam: solid(0xb4b7b8, 0, 'seam', { scan: 'metal-painted', ss: 0.6, rough: 0.48, metal: 0.35, wth: 0.5, bake: { density: 0.35, nightSky: 0.45, light: 0.6 } }),
  membrane: solid(0x9a9a97, 0, 'plain', { scan: 'membrane', rough: 0.85, wth: 0.8, bake: { density: 0.3, nightSky: 0.5, light: 0.6 } }),
  concrete: solid(0x8d8a84, 0, 'plain', { scan: 'concrete', rough: 0.85, wth: 0.8, bake: { density: 0.3 } }),
  pave: solid(0xa59c8e, 0.05, 'plain', { scan: 'paving', rough: 0.75, wth: 0.5, bake: { density: 0.7 } }),
  decking: solid(0x8a6a50, 0.1, 'boards', { scan: 'timber', rough: 0.7, bake: { density: 0.8 } }),
  // Metals and fittings.
  steel: solid(0xb8bbbc, 0.1, 'plain', { scan: 'metal-brushed', rough: 0.3, metal: 0.7, wth: 0, bake: thin }),
  iron: solid(0x2c2e30, 0.1, 'plain', { rough: 0.45, metal: 0.5, wth: 0, bake: thin }),
  post: solid(0xd6d4cc, 0.12, 'plain', { rough: 0.45, wth: 0.1, bake: { density: 0.5, opacity: 0.5, keep: 0.5 } }),
  plant: solid(0xa7a9a6, 0.02, 'plain', { scan: 'metal-painted', rough: 0.5, metal: 0.3, wth: 0.5, bake: { density: 0.4, nightSky: 0.6 } }),
  dark: solid(0x2a2b2c, 0.05, 'plain', { rough: 0.6, wth: 0.2, bake: { density: 0.3 } }),
  wood: solid(0x8a6446, 0.1, 'plain', { scan: 'timber', rough: 0.65, wth: 0.3, bake: { density: 0.5 } }),
  cushion: solid(0xcfc6b4, 0.12, 'plain', { scan: 'fabric', rough: 0.9, wth: 0.1, bake: { density: 0.5 } }),
  navy: solid(0x3f5f8c, 0.12, 'plain', { scan: 'fabric', rough: 0.9, wth: 0.1, bake: { density: 0.5 } }),
  planter: solid(0x9a958c, 0.1, 'plain', { scan: 'concrete', rough: 0.8, bake: { density: 0.5 } }),
  // Glazing.
  room: win({}),
  transom: win({ curt: 0, louvre: 0.15, gain: 0.45, depth: 3, glass: 0x3a3e40 }),
  atticWin: win({ curt: 0.6, bars: [0.8, 0.7], gain: 1.0 }),
  hallFar: win({ curt: 0.2, depth: 7, gain: 0.22, glass: 0x4a545e, refl: 0.6, bars: [1.5, 9], spill: 0.5, dark: true }),
  skylight: sky(0x8c7a5c, 0x3a352e, [1.0, 2.0], 0.008, 6, 0.25, 0.08),
  clere: sky(0x444a50, 0x9a9c9c, [0.9, 6], 0.012, 3, 0.4),
  // Foliage.
  hedge: custom(4, 0x4f612f, 0, 0, 0.06, undefined, { bake: { opacity: 0.7, density: 0.5, keep: 0.5 } }),
  bloom: custom(4, 0x4f612f, 1, 0, 0.06, undefined, { color2: 0x9c4c64, bake: { opacity: 0.7, density: 0.5, keep: 0.5 } }),
  sprig: custom(4, 0x56682f, 0, 0, 0.08, undefined, { bake: { density: 0, opacity: 0 } }),
  sprigB: custom(4, 0x56682f, 1, 0, 0.08, undefined, { color2: 0xa8486a, bake: { density: 0, opacity: 0 } }),
  // Lettering.
  gold: custom(5, 0xd8a845, 1, 0, 0.8, undefined, { roughness: 0.3, metalness: 0.55, bake: { density: 0, opacity: 0.6 } }),
  goldSide: custom(5, 0x9a7430, 0.12, 0, 1.3, undefined, { roughness: 0.32, metalness: 0.6, bake: { density: 0, opacity: 0 } }),
  // Fabric.
  canvas: custom(7, 0xdcdad4, 0, 0, 0.16, [1.6, 0, 0, 0], { roughness: 0.85, scan: 'fabric', scanStrength: 0.6, bake: { keep: 0.4, density: 0.8, light: 0.6 } }),
  drape: custom(7, 0xd8d4ca, 0, 0, 0.2, undefined, { roughness: 0.9, scan: 'fabric', scanStrength: 0.5, bake: { keep: 0.4, density: 0.5, opacity: 0.4, light: 0.7 } }),
  flag: custom(8, 0xffffff, 0, 0, 0.35, undefined, { roughness: 0.9, bake: { density: 0, opacity: 0 } }),
  blind: custom(7, 0xa8a59e, 0, 0, 0.22, undefined, { roughness: 0.9, bake: { density: 0, opacity: 0.5 } }),
  // Hall interior, lit day and night.
  floorIn: custom(10, 0x6e5440, 0, 0, 0.7, undefined, { roughness: 0.4, bake: { density: 0.3 } }),
  ceilIn: custom(10, 0xcfc4b0, 0, 0, 1.0, undefined, { bake: { density: 0.3 } }),
  wallIn: custom(10, 0xa08060, 0, 0, 1.0, undefined, { bake: { density: 0.3, emit: { color: 0xffb070, intensity: 0.6 } } }),
  // Lamps.
  led: glow(0xffd8a8, 1.7),
  lamp: glow(0xffc080, 2.4),
};
