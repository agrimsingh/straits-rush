// Surfaces of the museum: one extended kit shader for everything opaque and one for clear glass.
import { extendUber, surface, type BakeSurface, type ScanId, type Surface, type SurfaceSpec } from '../_kit/kit';
import { FRAME, SKY, Y } from './plan';
import { RCM_CODE, RCM_GLASS, RCM_LIT, RCM_PARS } from './river-cluster-mat';

const c = Math.cos(FRAME.rotationY).toFixed(5), s = Math.sin(FRAME.rotationY).toFixed(5);
const f1 = (v: number) => v.toFixed(2);

const PARS = /* glsl */`
float acCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 q = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = hi - lo;
  vec2 i = floor(q) * d + min(fract(q), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float acIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
float acBox(vec2 p, vec2 a, vec2 b, float w) { return acIn(p.x, a.x, b.x, w) * acIn(p.y, a.y, b.y, w); }
float acFbm(vec2 p) { return lmN(p) * 0.55 + lmN(p * 2.13 + 5.3) * 0.3 + lmN(p * 4.7 + 1.7) * 0.15; }
float acK() {
#ifdef SR_LIT
  return 1.1 / max(srExposure, 0.8);
#else
  return 0.8;
#endif
}
float acProbe(vec3 p) {
#if defined(SR_BAKE_API) && defined(SR_LIT)
  return srProbeCover(p);
#else
  return 0.0;
#endif
}
vec3 acLocal(vec3 w) {
  vec3 p = w - vec3(${FRAME.origin.map(f1).join(', ')});
  return vec3(p.x * ${c} - p.z * ${s}, p.y, p.x * ${s} + p.z * ${c});
}
const vec3 AC_WARM = vec3(1.0, 0.97, 0.93);
const vec3 AC_LAMP = vec3(1.0, 0.94, 0.86);
const vec3 AC_ROOM = vec3(1.0, 0.86, 0.70);
// Bounce into recessed joinery, applied after lighting.
float acLift = 0.0;
vec3 acTone(float L) {
  L = max(L, 0.0);
  return mix(AC_LAMP, AC_WARM, smoothstep(0.05, 1.2, L)) * (L / (1.0 + L * 0.12));
}
// Crisp pool thrown upward from each window hood. m: metres from the bay centre.
float acHood(float m, float y) {
  float hh = y - ${f1(Y.win1 + 0.7)};
  if (hh < 0.0) return 0.0;
  // a wide, shallow fan over the hood
  vec2 e = vec2(m / 0.95, hh / 0.5);
  float r = dot(e, e);
  return ((1.0 - smoothstep(0.2, 1.3, r)) + 0.06 * exp(-r * 0.3)) * smoothstep(0.0, 0.05, hh);
}
// Short fan from each uplight beside a window. m: metres from the bay centre.
float acFan(float m, float y, float pitch) {
  float h = y - ${f1(Y.ledge)};
  if (h < 0.0 || y > ${f1(Y.cap)}) return 0.0;
  float o = pitch > 5.0 ? 1.65 : 1.4;
  // fans on the river faces climb further than those on the entrance front
  float tall = pitch > 5.0 ? 0.0 : 1.0;
  float e = (abs(m) - o) / (0.28 + h * mix(0.28, 0.2, tall));
  return exp(-e * e) * exp(-h * mix(0.8, 0.5, tall));
}
// Analytic stand-in for the fittings: uplights either side of each window, lanterns on alternate piers.
// bay: coordinate in bays, integers on the pilasters.
float acFit(float bay, float y, float pitch) {
  float k = floor(bay + 0.5), dx = abs(bay - k) * pitch, m = pitch * 0.5 - dx;
  float L = 0.0;
  if (y > ${f1(Y.ledge - 0.05)} && y < ${f1(Y.eave + 0.1)}) {
    L = 2.0 * acFan(m, y, pitch) + 0.1 + 2.6 * acHood(m, y);
    L += 0.45 * smoothstep(${f1(Y.cap - 0.2)}, ${f1(Y.cap + 0.4)}, y) * (1.0 - smoothstep(${f1(Y.soffit + 0.2)}, ${f1(Y.soffit + 0.6)}, y));
  } else if (y <= ${f1(Y.ledge)}) {
    float on = pitch > 5.0 ? 1.0 : step(mod(k, 2.0), 0.5);
    vec2 d = vec2(dx, (y - 3.3) * 0.8);
    L = on * 1.4 / (1.0 + dot(d, d) * 1.4) + 0.03;
  } else {
    float h = max(y - ${f1(Y.eave + 0.6)}, 0.0), e = (dx - 0.5) / (0.5 + h * 0.15);
    L = exp(-e * e) * 1.0 / (1.0 + h * h * 0.3);
  }
  return L;
}
// Gallery behind a window. q in metres from the opening's lower left.
vec3 acRoom(vec2 q, vec2 size, vec3 rd, float seed, float sill, float wide, out vec3 lamp) {
  lamp = vec3(0.0);
  float rw = wide > 0.5 ? 6.0 : max(size.x + 2.2, 4.2), rh = max(sill + size.y + 0.6, 4.4), dp = wide > 0.5 ? 8.0 : 5.0;
  vec3 ro = vec3(wide > 0.5 ? mod(q.x, rw) : q.x + (rw - size.x) * 0.5, q.y + sill, 0.0);
  if (wide > 0.5) seed += floor(q.x / rw) * 3.1;
  vec3 d = rd + 1e-4, box = vec3(rw, rh, dp);
  vec3 tw = max((step(0.0, d) * box - ro) / d, 0.0);
  float t = min(tw.x, min(tw.y, tw.z));
  vec3 h = ro + d * t;
  float tone = lmH(vec2(seed, 3.1));
  vec3 wall = mix(vec3(0.55, 0.50, 0.42), vec3(0.42, 0.30, 0.24), step(0.7, tone));
  vec3 col;
  if (tw.y <= t) {
    if (d.y > 0.0) { col = vec3(0.5); vec2 g = fract(h.xz / 1.6) - 0.5; lamp = AC_ROOM * 2.5 * smoothstep(0.1, 0.05, length(g)); }
    else col = vec3(0.26, 0.19, 0.13) * (0.85 + 0.3 * lmH(vec2(floor(h.x * 5.0), seed)));
  } else {
    float u = tw.z <= t ? h.x : h.z;
    col = wall * (tw.z <= t ? 1.0 : 0.7) * mix(0.7, 1.0, h.y / rh);
    col *= mix(0.65, 1.0, step(0.9, h.y));
    float px = mod(u, 2.6);
    float art = acBox(vec2(px, h.y), vec2(0.8, 1.3), vec2(1.8, 2.5), 0.02);
    col = mix(col, mix(vec3(0.45, 0.3, 0.15), vec3(0.2, 0.28, 0.3), lmH(vec2(floor(u / 2.6), seed))), art);
    lamp += AC_ROOM * 0.5 * exp(-length(vec2(px - 1.3, h.y - 2.0)) * 1.5);
#if LM_TIER >= 2
    // cornice shadow, skirting and a doorway on the side wall
    col *= 1.0 - 0.3 * smoothstep(rh - 0.5, rh, h.y) - 0.3 * step(h.y, 0.15);
    if (tw.z > t) col *= 1.0 - 0.6 * acBox(vec2(h.z, h.y), vec2(3.0, 0.0), vec2(4.2, 2.6), 0.02) * step(0.5, tone);
#endif
  }
#if LM_TIER >= 3
  // a second, deeper row of exhibits
  vec2 f2 = ro.xy + d.xy / d.z * 3.6;
  if (3.6 / d.z < t) {
    float c2 = floor(f2.x / 1.7 + 0.3), x2 = abs(fract(f2.x / 1.7 + 0.3) - 0.5) * 1.7;
    float o2 = step(x2, 0.25) * step(f2.y, 0.8 + 0.8 * lmH(vec2(c2, seed + 2.0)));
    col = mix(col, vec3(0.3, 0.26, 0.2), o2 * 0.8);
  }
#endif
  col *= 1.0 - 0.45 * h.z / dp;
  // display case or table in the middle of the room
  float fd = 2.2;
  vec2 f = ro.xy + d.xy / d.z * fd;
  if (fd / d.z < t) {
    float cell = floor(f.x / 2.4), fx = abs(fract(f.x / 2.4) - 0.5) * 2.4, r = lmH(vec2(cell, seed));
    float obj = wide > 0.5 ? max(step(fx, 0.55) * step(abs(f.y - 0.75), 0.05), step(abs(fx - 0.8), 0.2) * step(f.y, 0.9))
      : step(fx, 0.35) * step(f.y, 1.0) + step(fx, 0.15) * step(f.y, 1.5);
    col = mix(col, vec3(0.12, 0.10, 0.08), min(obj, 1.0) * step(0.3, r));
    if (wide > 0.5) lamp += AC_ROOM * 2.0 * smoothstep(0.18, 0.1, length(vec2(fx, f.y - 2.6)));
  }
  return col;
}
`;

const CODE = /* glsl */`
int role = int(lmU0.x + 0.5);
vec3 P = acLocal(vLmWorld);
vec2 fw = max(fwidth(vLmUv), vec2(1e-4));
float px = max(fw.x, fw.y);
float near = 1.0 - smoothstep(0.02, 0.12, px);
vec3 alb = vLmColor.rgb;
vec3 Vv = normalize(vViewPosition);
vec3 rd = vec3(dot(-Vv, lmTg), dot(-Vv, lmBt), max(dot(Vv, lmN0), 0.12));
float fres = pow(1.0 - clamp(dot(Vv, lmN0), 0.0, 1.0), 4.0);
float nk = uLmNight * uLmGlow * acK();
vec2 bump = vec2(0.0);
vec3 emit = vec3(0.0);
float rough = roughnessFactor;
totalEmissiveRadiance = vec3(0.0);
vec3 N = lmWorldN;
float wallK = 1.0 - smoothstep(0.4, 0.8, abs(N.y));
vec2 T2 = normalize(vec2(N.z, -N.x) + 1e-5);
vec2 wq = wallK > 0.5 ? vec2(dot(P.xz, T2), P.y) : P.xz;

if (role == 0) {
  // Exterior. lmU0.y skin, lmU0.z weathering, lmU0.w gain on night light.
  int skin = int(lmU0.y + 0.5);
  float wth = lmU0.z;
  vec2 q = vLmUv;
  float mid = lmN(wq * 0.45 + 3.0);
  if (skin == 1) {
    // channelled rustication
    float g = (P.y - ${f1(Y.plinth)}) / 0.45, w = px / 0.45;
    float groove = acCov(g, 0.0, 0.09, w);
    float fr = fract(g);
    float aa = 1.0 - smoothstep(0.15, 0.5, w);
    alb *= (1.0 - 0.26 * groove) * (1.0 + (lmH(vec2(floor(g), floor(wq.x / 6.0))) - 0.5) * 0.05 * aa);
    lmOcc *= 1.0 - 0.4 * groove;
    bump.y += ((1.0 - smoothstep(0.09, 0.15, fr)) * step(0.09, fr) - smoothstep(0.95, 1.0, fr)) * 0.25 * aa;
    rough += 0.08 * groove;
#if LM_TIER >= 2
    // staggered vertical joints between blocks
    float jx = wq.x / 1.3 + mod(floor(g), 2.0) * 0.5;
    float vj = acCov(jx, 0.0, 0.012, px / 1.3) * aa;
    alb *= (1.0 - 0.12 * vj) * (1.0 + (lmH(vec2(floor(g), floor(jx))) - 0.5) * 0.04 * aa);
#endif
  } else if (skin == 2) {
    // louvres
    float g = q.y / 0.065, w = fw.y / 0.065, gap = acCov(g, 0.0, 0.32, w), aa = 1.0 - smoothstep(0.2, 0.6, w);
    alb *= 1.0 - 0.25 * gap; lmOcc *= 1.0 - 0.15 * gap; bump.y += 0.25 * aa;
  } else if (skin == 3) {
    // clay tiles: broad weathering over the scan, drawn courses when it is absent
    float patchy = lmN(q * vec2(0.08, 0.15));
    alb *= mix(vec3(0.92, 0.92, 0.94), vec3(1.05, 1.02, 1.0), patchy);
    // rain runs down the slope and soot gathers toward the eaves
    float run = smoothstep(0.55, 0.95, lmN(vec2(q.x * 0.7, q.y * 0.08)) * 0.7 + lmN(vec2(q.x * 3.0, q.y * 0.3)) * 0.3);
    float soot = run * 0.45 + 0.25 * exp(-max(q.y, 0.0) / 1.5);
    alb = mix(alb, alb * vec3(0.62, 0.66, 0.68), soot);
    rough += (patchy - 0.5) * 0.2 + run * 0.12;
    vec2 tc = q / vec2(0.25, 0.33);
    float ta = 1.0 - smoothstep(0.05, 0.25, px);
    alb *= 1.0 + (lmH(floor(tc)) - 0.5) * 0.14 * ta;
    // courses stay legible from the river after the scan has faded
    float course = acCov(tc.y, 0.0, 0.25, fw.y / 0.33);
    alb *= 1.0 + (0.25 - course) * 0.35 * smoothstep(0.02, 0.08, px);
#if LM_TIER >= 2
    // occasional replaced tiles and lichen
    float swap = step(0.97, lmH(floor(tc / vec2(3.0, 2.0))));
    alb *= mix(vec3(1.0), vec3(1.12, 1.02, 0.95), swap * ta);
    alb = mix(alb, alb * vec3(0.8, 0.9, 0.75), smoothstep(0.7, 0.85, lmN(q * 1.3)) * 0.4 * ta);
#endif
  } else if (skin == 4) {
    // metal cladding panels
    vec2 cell = vec2(1.2, 3.7), g = q / cell;
    float j = max(acCov(g.x, 0.0, 0.02, fw.x / cell.x), acCov(g.y, 0.0, 0.006, fw.y / cell.y));
    float r = lmH(floor(g));
    alb *= (0.95 + 0.1 * r) * (1.0 - 0.6 * j);
    rough += (r - 0.5) * 0.08;
    bump += (vec2(r, lmH(floor(g) + 7.0)) - 0.5) * 0.05;
  } else if (skin == 5) {
    // soffit panels of the canopy
    vec2 cell = vec2(1.5, 3.0), g = P.xz / cell;
    float j = max(acCov(g.x, 0.0, 0.012, px / cell.x), acCov(g.y, 0.0, 0.006, px / cell.y));
    alb *= (0.96 + 0.08 * lmH(floor(g))) * (1.0 - 0.4 * j);
  } else if (skin == 6) {
    // large stone slabs
    vec2 cell = vec2(1.2, 0.6), g = q / cell;
    g.x += mod(floor(g.y), 2.0) * 0.5;
    float j = max(acCov(g.x, 0.0, 0.012, fw.x / cell.x), acCov(g.y, 0.0, 0.024, fw.y / cell.y));
    float r = lmH(floor(g));
    alb *= (0.93 + 0.14 * r) * (1.0 - 0.4 * j); rough += (r - 0.5) * 0.12;
  } else if (skin == 7) {
    // drawn modillions on the distant cornice
    float m = acCov(q.x / 0.7, 0.0, 0.45, fw.x / 0.7);
    alb *= 0.72 + 0.28 * m; lmOcc *= 0.75 + 0.25 * m;
  } else if (skin == 8) {
    // paving wear
    // broad bands of darker granite, polished walking lines and grime along the walls
    float wear = lmN(P.xz * 0.18);
    float band = max(acCov(P.x / 6.0, 0.0, 0.1, px / 6.0), acCov(P.z / 6.0, 0.0, 0.1, px / 6.0));
    alb *= (0.93 + 0.12 * wear) * (1.0 - 0.22 * band);
    rough += (wear - 0.5) * 0.3 - band * 0.15;
    float edge = 1.0 - smoothstep(0.55, 0.9, lmBakeSky);
    alb *= 1.0 - 0.2 * edge * lmBakeOn;
#if LM_TIER >= 2
    vec2 sc = floor(P.xz / 0.75);
    alb *= 1.0 + (lmH(sc) - 0.5) * 0.08 * near; rough += (lmH(sc + 3.0) - 0.5) * 0.15;
#endif
  } else if (skin == 9) {
    // soil and mulch
    alb *= 0.7 + 0.6 * lmN(P.xz * 6.0) * (0.6 + 0.8 * lmN(P.xz * 0.8));
  } else if (skin == 10) {
    // roller shutter
    float g = q.y / 0.1, w = fw.y / 0.1;
    alb *= 1.0 - 0.3 * acCov(g, 0.0, 0.2, w); bump.y += (fract(g) - 0.5) * 0.5 * (1.0 - smoothstep(0.2, 0.6, w));
  } else if (skin == 11) {
    // long horizontal titanium panels
    vec2 cell = vec2(3.6, 0.92), g = vec2(q.x, P.y - ${f1(Y.terrace)}) / cell;
    g.x += mod(floor(g.y), 2.0) * 0.5;
    float j = max(acCov(g.x, 0.0, 0.004, fw.x / cell.x), acCov(g.y, 0.0, 0.016, fw.y / cell.y));
    float r = lmH(floor(g));
    alb *= (0.95 + 0.1 * r) * (1.0 - 0.65 * j);
    rough += (r - 0.5) * 0.08 + (lmN(vec2(q.x * 0.8, q.y * 30.0)) - 0.5) * 0.06 * near;
    bump += (vec2(r, lmH(floor(g) + 7.0)) - 0.5) * 0.03;
  } else if (skin == 12) {
    // timber decking
    vec2 g = P.xz / vec2(0.14, 2.4);
    g.y += lmH(vec2(floor(g.x), 2.0));
    float aa = 1.0 - smoothstep(0.03, 0.12, px);
    alb *= 1.0 + (lmH(floor(g)) - 0.5) * 0.2 * aa - 0.3 * acCov(g.x, 0.0, 0.08, px / 0.14) * aa;
  } else if (skin == 13) {
    // pale granite slabs of the plaza
    vec2 cell = vec2(1.2, 0.6), g = P.xz / cell;
    g.x += mod(floor(g.y), 2.0) * 0.5;
    float j = max(acCov(g.x, 0.0, 0.008, px / cell.x), acCov(g.y, 0.0, 0.016, px / cell.y));
    float r = lmH(floor(g)), wear = lmN(P.xz * 0.25);
    alb *= (0.96 + 0.08 * r) * (0.95 + 0.1 * wear) * (1.0 - 0.25 * j);
    rough += (r - 0.5) * 0.1 + (wear - 0.5) * 0.15;
  } else if (skin == 14) {
    alb *= 0.75 + 0.5 * lmN(P.xz * 3.0);
  }
  if (wth > 0.0) {
    float y = P.y;
    if (wallK > 0.5) {
      float below = y < ${f1(Y.band)} ? ${f1(Y.band)} - y : y < ${f1(Y.soffit)} ? ${f1(Y.soffit)} - y : y < ${f1(Y.parapet + 0.1)} ? ${f1(Y.parapet)} - y : ${f1(Y.upSoffit)} - y;
      float st = lmN(vec2(wq.x * 2.2, y * 0.16)) * 0.65 + mix(0.5, lmN(vec2(wq.x * 9.0, y * 0.6)), near) * 0.35;
      float streak = smoothstep(0.5, 0.9, st);
      float drip = exp(-max(below, 0.0) / 1.6);
      float foot = exp(-max(y, 0.0) / 0.7);
      // runoff under each sill, located from the bay coordinate
      float sillRun = 0.0;
      if (vLmInfo.y > 0.0) {
        float bx_ = abs(fract(vLmInfo.z) - 0.5) * 4.3;
        float under = y < ${f1(Y.sill)} ? ${f1(Y.sill - 0.12)} - y : y > ${f1(Y.win1 + 0.7)} && y < ${f1(Y.top0 - 0.16)} ? ${f1(Y.top0 - 0.16)} - y : y > ${f1(Y.parapet)} && y < ${f1(Y.up0)} ? ${f1(Y.up0 - 0.15)} - y : 99.0;
        sillRun = (1.0 - smoothstep(0.7, 1.1, bx_)) * exp(-max(under, 0.0) / 0.6) * (0.5 + streak);
      }
      float crev = (1.0 - smoothstep(0.4, 0.8, lmBakeSky)) * lmBakeOn;
      float dirt = clamp((streak * (0.08 + 0.6 * drip) + foot * 0.8 + sillRun * 0.7 + crev * 0.25) * wth * (0.75 + 0.5 * mid), 0.0, 0.8);
      alb = mix(alb, alb * vec3(0.64, 0.62, 0.56), dirt);
      rough += dirt * 0.15 + (mid - 0.5) * 0.12 + (st - 0.5) * 0.1;
#if LM_TIER >= 2
      if (near > 0.0) {
        // fine plaster undulation and splash marks at the foot
        bump += (vec2(lmN(wq * 14.0), lmN(wq * 14.0 + 9.0)) - 0.5) * 0.04 * near;
        alb *= 1.0 - 0.2 * near * foot * step(0.72, lmN(wq * 18.0));
      }
#endif
#if LM_TIER >= 3
      if (near > 0.0) {
        // fine grain and small chips of paint
        float gr = lmN(wq * 40.0);
        alb *= 1.0 + (gr - 0.5) * 0.06 * near; rough += (gr - 0.5) * 0.15;
        float chip = smoothstep(0.8, 0.82, lmN(wq * 9.0 + 4.0)) * smoothstep(0.6, 0.8, lmN(wq * 0.7));
        alb = mix(alb, alb * 0.82, chip * near);
      }
#endif
    } else if (N.y > 0.5) {
      alb *= 1.0 - 0.16 * wth * mid;
    }
  }
  diffuseColor.rgb = alb;
  roughnessFactor = clamp(rough, 0.05, 1.0);
  acLift = lmU1.x;
  // Night light: traced where a lightmap exists, analytic on fine trim and before the bake loads.
  // the entrance front has wider bays than the rest
  float pitch = P.x > 68.0 && abs(P.z + 1.75) < 10.0 ? 6.17 : 4.3;
  float L = vLmInfo.y > 0.0 ? acFit(vLmInfo.z, P.y, pitch) * vLmInfo.y : -vLmInfo.y;
  L *= lmU0.w;
  if (lmBakeOn > 0.0) {
    float lb = dot(lmBakeLight, vec3(0.4, 0.45, 0.15)) * lmU0.w;
    // trim the faint tail so surfaces between fittings stay dark
    lb = max(lb - 0.05, 0.0) * 0.85;
    // keep the wall between fittings darker on the faces seen from the river
    if (pitch < 5.0 && vLmInfo.y > 0.0 && P.y > ${f1(Y.ledge)}) lb *= 0.8;
    lb *= clamp(1.0 - bump.y * 1.2, 0.6, 1.4);
    if (vLmInfo.y > 0.0) {
      // the lightmap is too coarse for the crisp fans of the fittings
      float m = (fract(vLmInfo.z) - 0.5) * pitch, k = vLmInfo.y * lmU0.w;
      if (wallK > 0.5) lb += (2.8 * acHood(m, P.y) + 1.8 * acFan(m, P.y, pitch)) * k * k;
      // joinery catches an even share of the spill
      if (lmU1.x > 0.7 && P.y > ${f1(Y.ledge)}) lb = 0.12 * k;
    }
    L = mix(L, lb, lmBakeOn * 0.92);
    lmBakeLight = vec3(0.0);
  }
  emit = alb * (1.0 - 0.5 * metalnessFactor) * acTone(L) * lmOcc;
#ifdef SR_LIT
  srOwnFixtures = 1.0;
#endif
} else if (role == 1) {
  // Window over an interior-mapped gallery. lmU0.yzw = w, h, sill; lmU1 = cols, rows, drawn joinery, louvred share.
  // vLmInfo.y night level, vLmInfo.z seed.
  vec2 size = lmU0.yz, q = vLmUv;
  float seed = floor(vLmInfo.z * 97.0) + 0.5;
  float drawn = lmU1.z, solid = 0.0, rev = 0.0, louv = 0.0;
  vec3 fc = t2.rgb;
  if (drawn > 0.0) {
    vec2 qq = q + rd.xy / rd.z * 0.3;
    rev = 1.0 - acBox(qq, vec2(0.0), size, px);
    q = clamp(qq, vec2(0.0), size);
    float lh = size.y * lmU1.w;
    louv = acIn(q.y, -1.0, lh, fw.y) * step(0.01, lh);
    vec2 pc = vec2(size.x, size.y - lh) / lmU1.xy;
    vec2 g = vec2(q.x, q.y - lh) / pc;
    solid = max(acCov(g.x / 1.0 + 0.03 / pc.x, 0.0, 0.06 / pc.x, fw.x / pc.x), acCov(g.y + 0.025 / pc.y, 0.0, 0.05 / pc.y, fw.y / pc.y));
    solid = max(solid, 1.0 - acBox(q, vec2(0.1), size - 0.1, px));
    solid = max(solid, acIn(q.x, size.x * 0.5 - 0.07, size.x * 0.5 + 0.07, fw.x));
    fc = mix(fc, fc * 0.82, louv * (1.0 - solid));
    solid = max(solid, louv);
  }
  vec2 pid = floor(q / (size / max(lmU1.xy, vec2(1.0))));
  vec3 lamp;
  vec3 room = acRoom(q, size, rd, seed, lmU0.w, 0.0, lamp);
  float r1 = lmH(vec2(seed, 8.0)), r2 = lmH(vec2(seed, 2.0));
  // most galleries keep their blinds down
  float drop = r1 < 0.6 ? 0.6 + 0.4 * r2 : 0.12 * r2;
  vec2 gq = q + rd.xy / rd.z * 0.1;
  float blind = acIn(gq.y, size.y * (1.0 - drop), size.y + 2.0, fw.y);
  vec3 cover = vec3(0.62, 0.60, 0.55) * (0.88 + 0.12 * acCov(gq.y / 0.08, 0.0, 0.7, fw.y / 0.08));
  float shade = 1.0 - 0.4 * smoothstep(size.y - 0.5, size.y, q.y);
  float trans = 1.0 - 0.7 * fres;
  float probe = acProbe(vLmWorld);
  // Without local probes, hint at the dark tree line opposite.
  vec3 rw = reflect(-inverseTransformDirection(Vv, viewMatrix), N);
  float sky = mix(smoothstep(0.05, 0.3, rw.y + (lmN(vec2(atan(rw.z, rw.x) * 6.0, 1.0)) - 0.5) * 0.4), 1.0, probe);
  vec3 gl = mix(alb * mix(0.55, 1.0, sky), cover * 0.38, blind * 0.78) * shade;
  acLift = 0.5 * solid;
  float lit = vLmInfo.y;
  vec3 ge = (mix(room, cover * 0.45, blind) * AC_ROOM * 0.9 + lamp * 0.4 * (1.0 - blind)) * lit * trans;
  vec3 day = room * 0.05 * (1.0 - blind) * (1.0 - uLmNight) * trans * acK();
  float all_ = max(solid, rev);
  diffuseColor.rgb = mix(gl, mix(fc, vec3(0.42, 0.40, 0.36), rev), all_);
  roughnessFactor = mix(0.06 + 0.04 * lmH(pid + seed) + 0.06 * blind, 0.6, all_);
  metalnessFactor = mix(0.5, 0.9, fres) * (1.0 - 0.4 * blind) * (1.0 - all_);
  bump = (vec2(lmH(pid + seed), lmH(pid + seed + 4.0)) - 0.5) * 0.05 * (1.0 - all_);
  emit = mix(ge, fc * acTone(0.18) + AC_ROOM * 0.05 * lit, all_);
  totalEmissiveRadiance = day * (1.0 - all_);
  lmOcc *= 1.0 - 0.35 * rev;
#ifdef SR_LIT
  srWetMask = 0.2; srPorosity = 0.0;
#endif
} else if (role == 2) {
  // Modelled interior. lmU0.y daylight, lmU0.z lamp gain, lmU0.w pattern. vLmInfo.y lamp level, vLmInfo.z daylight lost with depth.
  int pat = int(lmU0.w + 0.5);
  vec2 q = vLmUv;
  alb *= 0.96 + 0.08 * lmN(wq * 1.1);
  if (pat == 1) {
    float r = floor(q.y / 0.15);
    alb *= 0.82 + 0.32 * lmH(vec2(r, floor(q.x / 1.6 + lmH(vec2(r, 1.0)))));
  } else if (pat == 2) {
    vec2 g = q / 0.8;
    alb *= (0.9 + 0.15 * lmH(floor(g))) * (1.0 - 0.25 * max(acCov(g.x, 0.0, 0.015, fw.x / 0.8), acCov(g.y, 0.0, 0.015, fw.y / 0.8)));
  } else if (pat == 3) {
    // wainscot
    float lo = 1.0 - step(P.z > 6.9 && P.z < 26.0 && P.x > -28.0 && P.x < 1.0 ? ${f1(Y.terrace + 1.0)} : 1.5, P.y);
    alb = mix(alb, vec3(0.16, 0.09, 0.05) * (1.0 - 0.35 * acCov(wq.x / 0.9, 0.0, 0.07, px / 0.9)), lo);
  } else if (pat == 4) {
    // abstract hanging scroll
    vec2 f = q / vec2(0.9, 1.5);
    float m = acBox(f, vec2(0.12, 0.1), vec2(0.88, 0.9), 0.01);
    alb = mix(alb * 0.6, mix(vec3(0.6, 0.55, 0.45), vec3(0.2, 0.2, 0.2), smoothstep(0.5, 0.7, acFbm(f * vec2(3.0, 5.0) + P.xz))), m);
  } else if (pat == 5) {
    float g = acBox(fract(P.xz / 2.2), vec2(0.1), vec2(0.9), 0.03);
    alb *= 0.75 + 0.25 * g;
  } else if (pat == 6) {
    alb *= 0.8 + 0.2 * sin(q.x * 30.0);
  } else if (pat == 8) {
    // dark timber shelving and screens behind the restaurant
    float hy = P.y - ${f1(Y.terrace)}, u = wq.x / 2.4;
    float bay = lmH(vec2(floor(u), 5.0));
    vec2 f = vec2(fract(u), hy);
    float open = acBox(f, vec2(0.08, 0.9), vec2(0.92, 3.3), 0.02) * step(0.25, bay);
    float shelf = acCov(hy / 0.48, 0.0, 0.12, px / 0.48);
    float ware = step(0.55, lmH(floor(vec2(wq.x * 5.0, hy / 0.48)))) * step(fract(hy / 0.48), 0.6);
    vec3 back = mix(vec3(0.17, 0.13, 0.10), vec3(0.42, 0.38, 0.32), ware * 0.6) * (1.0 - 0.7 * shelf);
    alb = mix(alb * (0.8 + 0.3 * acCov(wq.x / 0.16, 0.0, 0.6, px / 0.16)), back, open);
  } else if (pat == 7) {
    vec2 g = P.xz / vec2(2.1, 4.1);
    alb *= 1.0 - 0.5 * max(acCov(g.x, 0.0, 0.012, px / 2.1), acCov(g.y, 0.0, 0.006, px / 4.1));
  }
  diffuseColor.rgb = alb;
  float form = 0.6 + 0.35 * N.y + 0.3 * dot(N, normalize(vec3(0.6, 0.2, 0.7)));
  float dayL = lmU0.y * (1.0 - vLmInfo.z) * form;
  // pools under the fittings with dimmer floor between
  vec2 pc = (fract(P.xz / 3.6 + 0.5) - 0.5) * 3.6;
  float pool = 0.55 + 0.9 * exp(-dot(pc, pc) * 0.6);
  if (lmU1.x > 0.5) {
    // daylight falling through the skylights onto the gallery floor
    vec2 sc = (P.xz - vec2(${f1(SKY.x)}, ${f1(SKY.z)})) / vec2(${f1(SKY.dx)}, ${f1(SKY.dz)});
    vec2 sd = (sc - clamp(floor(sc + 0.5), vec2(0.0), vec2(2.0, 4.0))) * vec2(${f1(SKY.dx)}, ${f1(SKY.dz)});
    float fall = exp(-dot(sd, sd) * 0.35) * step(0.5, N.y);
    dayL += 0.25 * fall; pool = 0.8 + 0.5 * fall;
  }
  vec3 nightL = AC_ROOM * lmU0.z * vLmInfo.y * form * pool;
  // the restaurant keeps its lamps low by day, so its glazing reads dark from the river
  float spill = lmU1.x > 0.5 ? 0.5 : P.z > 6.9 && P.z < 26.1 && P.x > -28.0 && P.x < 4.7 ? 0.12 : 0.5;
#ifdef SR_LIT
  srIndoorMix = 0.95; srWetMask = 0.0;
  srLocalIrradiance = (vec3(0.9, 0.93, 1.0) * dayL + nightL * spill) * (1.0 - uLmNight) * acK() * 0.8;
#else
  totalEmissiveRadiance = alb * (dayL + 0.2) * 0.3 * (1.0 - uLmNight);
#endif
  emit = alb * nightL;
} else if (role == 3) {
  // Lamp. lmU0.y day share, lmU0.z level.
  float core = clamp(dot(lmN0, Vv), 0.0, 1.0);
  vec3 e = t2.rgb * lmU0.z * vLmInfo.y * (0.6 + 0.5 * core);
  totalEmissiveRadiance = e * lmU0.y * (1.0 - uLmNight) * acK();
  emit = e;
} else if (role == 4) {
  // Opaque stand-in for the glazed wings. uv.y = height above floor. lmU0.y pane width, lmU0.z height, lmU0.w level.
  vec3 lamp;
  vec3 room = acRoom(vLmUv, vec2(6.0, lmU0.z), rd, 3.0, 0.0, 1.0, lamp);
  float seam = acCov(vLmUv.x / lmU0.y, 0.0, 0.06 / lmU0.y, fw.x / lmU0.y);
  float trans = (1.0 - 0.7 * fres) * (1.0 - seam);
  diffuseColor.rgb = mix(alb * 0.6 + room * 0.02 * trans, vec3(0.05), seam);
  roughnessFactor = mix(0.07, 0.5, seam); metalnessFactor = mix(0.6, 0.95, fres) * (1.0 - seam);
  vec2 id = floor(vLmUv / vec2(lmU0.y, 3.0));
  bump = (vec2(lmH(id), lmH(id + 2.0)) - 0.5) * 0.02;
  float seg = 0.3 + 0.6 * lmH(vec2(floor(vLmUv.x / 6.0), 4.0));
  emit = (room * AC_ROOM + lamp * 0.4) * lmU0.w * seg * trans;
  totalEmissiveRadiance = room * 0.02 * trans * (1.0 - uLmNight) * acK();
} else if (role == 5) {
  // Distant facade. uv.x in bays, uv.y in metres. lmU0.y pitch.
  float x = fract(vLmUv.x), w = fw.x, y = vLmUv.y;
  float col = acIn(x, 0.32, 0.68, w);
  float win = col * max(max(acIn(y, 1.2, 4.4, fw.y), acIn(y, ${f1(Y.win0)}, ${f1(Y.win1)}, fw.y)), max(acIn(y, ${f1(Y.top0)}, ${f1(Y.top1)}, fw.y), acIn(y, ${f1(Y.up0)}, ${f1(Y.up1)}, fw.y)));
  float upper = step(${f1(Y.ledge)}, y);
  float white = max(max(1.0 - upper, acCov(vLmUv.x + 0.1, 0.0, 0.2, w)), max(acIn(y, ${f1(Y.cap)}, ${f1(Y.parapet)}, fw.y), step(${f1(Y.upCap)}, y)));
  vec3 base = mix(alb, t2.rgb, white);
  diffuseColor.rgb = mix(base, vec3(0.16, 0.17, 0.17), win * 0.85);
  float lit = step(0.8, lmH(vec2(floor(vLmUv.x), floor(y / 6.0))));
  // averaged over the pixel so distant fittings do not break into blocks
  float fl = acFit(vLmUv.x, y, 4.3);
  fl = mix(fl, 0.25, smoothstep(0.08, 0.4, w));
  emit = base * acTone(fl * 0.3) * (1.0 - win) + AC_ROOM * 0.15 * win * lit;
} else if (role == 7) {
  // Rooflight. lmU0.y night level, lmU0.z day level, lmU0.w 1 for round skylights (uv from the centre).
  float r = lmU0.w > 0.5 ? length(vLmUv) / ${f1(SKY.r)} : 0.5;
  float core = 1.0 - 0.45 * smoothstep(0.3, 1.0, r);
  diffuseColor.rgb = alb;
  roughnessFactor = lmU0.w > 0.5 ? 0.35 : 0.12; metalnessFactor = lmU0.w > 0.5 ? 0.0 : 0.5;
  totalEmissiveRadiance = t2.rgb * lmU0.z * core * (1.0 - uLmNight) * acK();
  emit = t2.rgb * lmU0.y * core * vLmInfo.y;
} else if (role == 8) {
  // Mirror-polished steel. Without local probes, suggest the lawn and tree line it reflects.
  vec3 rw = reflect(-inverseTransformDirection(Vv, viewMatrix), N);
  float az = atan(rw.z, rw.x);
  float trees = 0.12 + 0.3 * acFbm(vec2(az * 3.0, 1.0));
  float open = smoothstep(trees - 0.03, trees + 0.03, rw.y);
  float leaf = 0.6 + 0.8 * acFbm(vec2(az * 14.0, rw.y * 14.0));
  vec3 below = (rw.y < 0.0 ? vec3(0.42, 0.50, 0.30) : vec3(0.22, 0.28, 0.20)) * leaf;
  diffuseColor.rgb = alb * mix(mix(below, vec3(1.0), open), vec3(1.0), lmProbe);
  roughnessFactor = 0.06 + 0.03 * lmN(vLmUv * 2.0);
  metalnessFactor = 1.0;
} else if (role == 6) {
  // Singapore flag, uv in metres over 1.8 x 1.2.
  vec2 q = vLmUv / vec2(1.8, 1.2);
  vec2 m = (q - vec2(0.2, 0.75)) * vec2(1.5, 1.0);
  float moon = step(length(m), 0.16) * step(0.15, length(m - vec2(0.06, 0.0)));
  diffuseColor.rgb = mix(q.y > 0.5 ? vec3(0.55, 0.05, 0.06) : vec3(0.7), vec3(0.75), moon);
}
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
metalnessFactor *= 0.5; roughnessFactor = max(roughnessFactor, 0.3);
#endif
totalEmissiveRadiance += emit * nk;
normal = normalize(normal + lmTg * bump.x + lmBt * bump.y);
#ifndef SR_LIT
lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
#endif
`;

const GLASS = /* glsl */`
// lmU0.xy pane size, lmU0.z seams, lmU0.w reflection compensation. Only the outer face is drawn.
if (!gl_FrontFacing) discard;
vec3 Vv = normalize(vViewPosition);
float fres = pow(1.0 - abs(dot(Vv, lmN0)), 4.0);
vec2 cell = lmU0.xy, g = vLmUv / cell, id = floor(g), fw = max(fwidth(g), vec2(1e-4));
float seam = lmU0.z * max(acCov(g.x, 0.0, 0.015 / cell.x, fw.x), acCov(g.y, 0.0, 0.015 / cell.y, fw.y));
vec2 wob = (vec2(lmH(id), lmH(id + 5.0)) - 0.5) * 0.03 + (vec2(lmN(vLmUv * 0.7), lmN(vLmUv * 0.7 + 7.0)) - 0.5) * 0.015;
normal = normalize(normal + lmTg * wob.x + lmBt * wob.y);
float smudge = lmH(id + 11.0) * 0.6;
#if LM_TIER >= 2
smudge += smoothstep(0.5, 0.9, lmN(vLmUv * vec2(4.0, 0.5))) * 1.5 + exp(-max(vLmUv.y, 0.0) * 3.0) * lmU0.z;
#endif
diffuseColor.rgb = mix(vLmColor.rgb, vec3(0.2, 0.24, 0.24), seam * 0.6);
// lmU1.x thins the grazing opacity of open balustrades.
diffuseColor.a = clamp(t6.w * mix(1.0, 0.45, uLmNight) + fres * 0.5 * (1.0 - lmU1.x) + seam * 0.35, 0.0, 0.95);
roughnessFactor = 0.05 + 0.05 * smudge;
totalEmissiveRadiance = vec3(0.0);
`;
// Alpha blending would fade the real reflection along with the tint; restore its weight.
// lmU1.y caps the sun's glint.
const GLASS_LIT = /* glsl */`
float k = lmU0.w * mix(1.0, 0.5, uLmNight) / max(diffuseColor.a, 0.1);
reflectedLight.indirectSpecular *= k;
vec3 ds = reflectedLight.directSpecular * min(k, 2.0);
float pk = max(ds.r, max(ds.g, ds.b)) / acK();
reflectedLight.directSpecular = ds / (1.0 + pk / lmU1.y);
`;
// Pale reveals bounce daylight onto recessed joinery.
const LIT = /* glsl */`
if (acLift > 0.0) {
  vec3 ind = reflectedLight.indirectDiffuse;
  float grey = dot(ind, vec3(0.3, 0.6, 0.1));
  reflectedLight.indirectDiffuse = mix(ind, vec3(grey), 0.3 * min(acLift, 1.0)) * (1.0 + acLift * (1.0 - uLmNight));
}
`;

const uber = extendUber({ id: 'acm', pars: PARS + RCM_PARS, code: CODE + RCM_CODE, lit: LIT + RCM_LIT });
const glassUber = extendUber({ id: 'acm-glass', pass: 'glass', pars: PARS + RCM_PARS, code: GLASS + RCM_GLASS, lit: GLASS_LIT });
const S = (params: number[], spec: SurfaceSpec): Surface => surface({ variation: 0, grime: 0, roughness: 0.75, seed: 1, ...spec, params, uber });

const SKIN = { plain: 0, rustic: 1, louvre: 2, tile: 3, clad: 4, soffit: 5, slab: 6, modil: 7, pave: 8, soil: 9, shutter: 10, titanium: 11, boards: 12, slabs: 13, turf: 14 };
interface Ext { skin?: keyof typeof SKIN; wth?: number; gain?: number; lift?: number; rough?: number; metal?: number; wet?: number; scan?: ScanId; str?: number; bake?: BakeSurface | false }
const ext = (color: number, o: Ext = {}) => S([0, SKIN[o.skin ?? 'plain'], o.wth ?? 0.6, o.gain ?? 1, o.lift ?? 0], {
  color, roughness: o.rough ?? 0.78, metalness: o.metal ?? 0, wet: o.wet ?? 1, scan: o.scan, scanStrength: o.str ?? 0.6, scanMacro: 0.4, bake: o.bake,
});
const inside = (color: number, pat = 0, o: { day?: number; gain?: number; rough?: number; sky?: number } = {}) =>
  S([2, o.day ?? 0.7, o.gain ?? 0.8, pat, o.sky ?? 0], { color, roughness: o.rough ?? 0.7, wet: 0, bake: { density: 0 } });
const rooflight = (color: number, glow: number, night: number, day: number, round: number) =>
  S([7, night, day, round], { color, color2: glow, roughness: 0.3, bake: { density: 0, opacity: 0 } });
const lamp = (glow: number, k: number, day = 0) => S([3, day, k], { color: 0xd8d2c4, color2: glow, roughness: 0.3, bake: { density: 0, opacity: 0 } });
const glass = (color: number, opacity: number, cell: [number, number], seam: number, boost: number, thinEdge = 0, glint = 4) =>
  surface({ color, opacity, roughness: 0.05, variation: 0, grime: 0, params: [cell[0], cell[1], seam, boost, thinEdge, glint], uber: glassUber });

export const CREAM = 0xd6be88, WHITE = 0xd2cec3, BASE = 0xd0cabb;
const fine = { density: 0, opacity: 0.7 }, thin = { density: 0, opacity: 0 };
const tr: Ext = { scan: 'cast-stone', str: 0.3, wth: 0.5, rough: 0.74 };

export const M = {
  wall: ext(CREAM, { scan: 'render', str: 0.35, wth: 0.8, rough: 0.8 }),
  base: ext(BASE, { skin: 'rustic', scan: 'render', str: 0.35, wth: 0.95, rough: 0.78 }),
  baseTrim: ext(BASE, { ...tr, wth: 0.8 }),
  inner: ext(0xcfc6b2, { ...tr, scan: 'render', wth: 0.25, wet: 0, lift: 0.5 }),
  trim: ext(WHITE, tr),
  bit: ext(WHITE, { ...tr, bake: fine }),
  modil: ext(WHITE, { ...tr, skin: 'modil' }),
  reveal: ext(0xd0ccc0, { ...tr, wth: 0.2, wet: 0.2, gain: 1, lift: 0.4, bake: { ao: 0.5 } }),
  frame: ext(0xdedcd6, { wth: 0, rough: 0.5, wet: 0.3, gain: 0.9, lift: 0.9, bake: thin }),
  louvre: ext(0xe2e0da, { skin: 'louvre', wth: 0, rough: 0.55, wet: 0.3, gain: 0.9, lift: 1.2, bake: thin }),
  shutter: ext(0xb4b4ae, { skin: 'shutter', wth: 0.3, rough: 0.5, metal: 0.3, bake: fine }),
  vent: ext(0x3a3834, { wth: 0, gain: 0.3, bake: thin }),
  roof: ext(0x8e5c4a, { skin: 'tile', scan: 'clay-tile', str: 1, wth: 0, rough: 0.72, gain: 0, bake: { density: 0.35 } }),
  ridge: ext(0x7e5244, { scan: 'cast-stone', wth: 0.5, gain: 0, bake: fine }),
  copper: ext(0x8d9a8c, { scan: 'metal-painted', wth: 0.3, rough: 0.5, metal: 0.3, gain: 0.2, bake: fine }),
  deck: ext(0x7c7a75, { scan: 'membrane', wth: 0.6, gain: 0, bake: { density: 0.25 } }),
  plant: ext(0xa9aaa6, { scan: 'metal-painted', wth: 0.3, rough: 0.5, gain: 0, bake: fine }),
  grille: ext(0x7d807f, { skin: 'louvre', wth: 0, gain: 0, rough: 0.5, bake: fine }),
  // modern wings
  clad: ext(0x8e8a84, { skin: 'clad', scan: 'metal-brushed', str: 0.5, wth: 0.2, rough: 0.3, metal: 0.85, gain: 0.6 }),
  slot: ext(0x1e2428, { wth: 0, rough: 0.08, metal: 0.6, gain: 0.2, bake: thin }),
  canopy: ext(0x8f8d88, { skin: 'soffit', scan: 'metal-painted', str: 0.4, wth: 0, rough: 0.5, metal: 0.2, wet: 0, gain: 1 }),
  fascia: ext(0x55585a, { scan: 'metal-painted', wth: 0.2, rough: 0.4, metal: 0.5, gain: 0.5 }),
  post: ext(0x3a3c3e, { scan: 'metal-painted', wth: 0, rough: 0.4, metal: 0.5, gain: 0.8, bake: fine }),
  titanium: ext(0x9c8e7a, { skin: 'titanium', scan: 'metal-brushed', str: 0.3, wth: 0.1, rough: 0.42, metal: 0.55, wet: 0.2, gain: 1.0, lift: 0.4 }),
  mirror: S([8], { color: 0xd4d6d8, roughness: 0.06, metalness: 1, wet: 0.2, bake: { density: 0, opacity: 0.8 } }),
  boards: ext(0x6e5c4c, { skin: 'boards', scan: 'timber', wth: 0.3, rough: 0.7, bake: { density: 0.4 } }),
  skylight: rooflight(0x8a8e90, 0xfff4e6, 2.2, 0, 1),
  roofGlass: rooflight(0x2a3236, 0xffe8cc, 0.25, 0, 0),
  inSky: rooflight(0x6a6864, 0xfff0dc, 0.9, 0.3, 1),
  inRoof: rooflight(0x3a3a38, 0xfff0dc, 0.3, 0.08, 0),
  dark: ext(0x4a4a4a, { scan: 'granite', wth: 0.4, rough: 0.55, bake: { density: 0.6 } }),
  steel: ext(0xa4a8aa, { scan: 'metal-brushed', wth: 0, rough: 0.38, metal: 1, gain: 0.6, bake: thin }),
  iron: ext(0x2a2b2c, { wth: 0, rough: 0.45, metal: 0.5, gain: 0.6, bake: thin }),
  bronze: ext(0x4a3c2c, { wth: 0, rough: 0.4, metal: 0.7, bake: thin }),
  door: ext(0x4e3322, { scan: 'timber', wth: 0, rough: 0.45, wet: 0, bake: fine }),
  // ground
  pave: ext(0x8f8a82, { skin: 'pave', scan: 'paving', str: 1, wth: 0.3, rough: 0.7, bake: { density: 0.4 } }),
  paveIn: ext(0xa59c8c, { skin: 'slab', scan: 'granite', wth: 0.2, rough: 0.32, wet: 0, bake: { density: 0.6 } }),
  plaza: ext(0x9e9a92, { skin: 'slabs', scan: 'granite', str: 0.5, wth: 0.2, rough: 0.62, bake: { density: 0.5 } }),
  retain: ext(0x6c6a66, { skin: 'slab', scan: 'granite', wth: 0.5, rough: 0.6, bake: { density: 0.5 } }),
  tread: ext(0x8a8780, { scan: 'granite', wth: 0.4, rough: 0.65, bake: { density: 0.4 } }),
  turf: ext(0x56603e, { skin: 'turf', wth: 0, rough: 0.95, gain: 0.5, bake: { density: 0.3 } }),

  kerb: ext(0x8e8a83, { scan: 'granite', wth: 0.6, rough: 0.65, bake: { density: 0.5 } }),
  soil: ext(0x4a3e30, { skin: 'soil', wth: 0, rough: 0.95, gain: 0.5, bake: { density: 0.3 } }),

  pot: ext(0x8a5640, { scan: 'concrete', wth: 0.3, bake: fine }),
  bulb: lamp(0xfff0dc, 2.6),
  down: lamp(0xffd6aa, 1.8, 0.05),
  pendant: lamp(0xffc080, 1.8, 0.12),
  globe: lamp(0xffc890, 3.2, 0.6),
  // interiors
  inWall: inside(0xa39a8a),
  inPanel: inside(0xa39a8a, 3),
  inShelf: inside(0x4a4038, 8, { gain: 2.2 }),
  inRed: inside(0x5e3a32),
  inCeil: inside(0xa8a398, 5),
  inFloor: inside(0x6e4c34, 1, { rough: 0.35 }),
  inTile: inside(0x9a948a, 2, { rough: 0.3 }),
  inWood: inside(0x553622),
  inCloth: inside(0xd6d0c4),
  inSeat: inside(0x6a3a30),
  inArt: inside(0x8a7a60, 4, { gain: 1.6 }),
  inCase: inside(0xc8c4bc),
  inGold: inside(0xb08a40, 0, { gain: 1.6 }),
  inJade: inside(0x5f8a78, 0, { gain: 1.6 }),
  inDark: inside(0x2a2826),
  inBlind: inside(0x9a968c, 6),
  inStone: inside(0x8c8882, 2, { rough: 0.3, sky: 1 }),
  inGallery: inside(0xb4b0a8, 0, { sky: 1 }),
  inSoffit: inside(0x8a8782, 7, { sky: 1 }),
  inScreen: inside(0x2c2c2e, 0, { sky: 1, rough: 0.6 }),
  clear: glass(0x0a0e10, 0.3, [0.5, 0.6], 0, 1.3),
  wing: glass(0x080c0e, 0.62, [1.6, 6], 0, 1.5, 0, 1.5),
  rail: glass(0x3a4c4e, 0.16, [1.8, 9], 0.8, 0.4, 0.6, 0.15),
  railCap: ext(0x6e7274, { wth: 0, rough: 0.6, metal: 0.4, wet: 0.3, gain: 0.4, bake: thin }),
  wingFar: S([4, 1.6, 4.5, 0.55], { color: 0x2c363a, roughness: 0.1, bake: { density: 0, emit: { color: 0xffc890, intensity: 0.5 } } }),
  far: S([5, 4.3], { color: CREAM, color2: WHITE }),
  flag: S([6], { color: 0xffffff, roughness: 0.9, bake: { density: 0, opacity: 0 } }),
};

/** Interior-mapped window of a fixed size. */
export function pane(w: number, h: number, sill: number, cols: number, rows: number, drawn: boolean, louvred = 0): Surface {
  const r = (v: number) => Math.round(v * 20) / 20;
  return S([1, r(w), r(h), r(sill), cols, rows, drawn ? 1 : 0, r(louvred)], {
    color: 0x3a444a, color2: 0xe0ded8, roughness: 0.08, wet: 0, bake: { density: 0, emit: { color: 0xffb870, intensity: 0.08 } },
  });
}
