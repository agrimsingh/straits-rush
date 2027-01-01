// One extended kit material for the hotel body. Every vertex knows its elevation, so fittings are
// evaluated per pixel in facade space and light the modelled relief directionally.
import * as THREE from 'three';
import { extendUber, surface, type BakeSurface, type ScanId, type Surface, type SurfaceSpec } from '../../_kit/kit';
import { withAtlas } from '../fullerton-mat/atlas';
import { H, ORIGIN } from '../plan';
import { ALL_ELEVS, BASE, BAY, ENT, FIT, PORTAL, TER, TUR } from './layout';

const f = (v: number) => v.toFixed(3);
const N = ALL_ELEVS.length;
const A = ALL_ELEVS.map((e) => new THREE.Vector4(e.F.o[0], e.F.o[1], e.F.d[0], e.F.d[1]));
const B = ALL_ELEVS.map((e) => new THREE.Vector4(e.L, e.s0, e.step, e.n));
const C = ALL_ELEVS.map((e) => new THREE.Vector4(e.zone, e.depth, e.w, e.r));

export const SKIN = { plain: 0, ashlar: 1, rustic: 2, drum: 3, fluted: 4, reed: 5, dentil: 6, louvre: 7, timber: 8, cross: 9, coffer: 10, seam: 11, slots: 12, leaf: 13, pave: 14, cloth: 15, course: 16, tile: 17, modil: 18, bay: 19, chan: 20 } as const;

const PARS = /* glsl */`
flat varying vec2 fbK;
uniform vec4 fbA[${N}], fbB[${N}], fbC[${N}];
#if LM_TIER >= 2
const float fbTier = 1.0;
#else
const float fbTier = 0.0;
#endif
const vec3 FB_WARM = vec3(1.0, 0.64, 0.37);
const vec3 FB_GOLD = vec3(1.0, 0.58, 0.32);
const vec3 FB_CREAM = vec3(1.0, 0.77, 0.54);

float fbCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = hi - lo;
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float fbIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
float fbBox(vec2 p, vec2 lo, vec2 hi, float w) { return fbIn(p.x, lo.x, hi.x, w) * fbIn(p.y, lo.y, hi.y, w); }
float fbFbm(vec2 p) { return lmN(p) * 0.55 + lmN(p * 2.17 + 5.3) * 0.3 + lmN(p * 4.9 + 1.7) * 0.15; }
float fbSq(float x) { return x * x; }

// Directional response with a little wrap for bounce.
float fbD(vec3 n, vec3 l, float wrap) { return max((dot(n, l) + wrap) / (1.0 + wrap), 0.0); }
// Point lamp.
float fbPt(vec3 p, vec3 n, vec3 c, float r) {
  vec3 d = c - p; float q = dot(d, d);
  return fbD(n, d * inversesqrt(q + 1e-4), 0.25) / (1.0 + q / (r * r)) * (1.0 - smoothstep(r * 3.0, r * 6.0, sqrt(q)));
}
// Uplight grazing a wall: the beam leaves c and leans toward the wall.
float fbUp(vec3 p, vec3 n, vec3 c, float w, float spread, float reach) {
  vec3 d = p - c; float h = d.y, up = max(h, 0.0);
  float sp = w + up * spread;
  float beam = exp(-fbSq(d.x / sp) * 1.6) * exp(-fbSq(max(-d.z - 0.9, 0.0)) * 0.8);
  float rise = smoothstep(-0.15, 0.5 + abs(d.x) * 0.5, h);
  vec3 l = normalize(vec3(-d.x, -max(up, 0.3), -d.z + 0.35 + up * 0.22));
  return rise * beam * fbD(n, l, 0.12) * (0.1 + 1.6 * exp(-up / reach));
}
// Lamp colour of one room: mostly warm tungsten, some neutral and a few cool.
vec3 fbLamp(float r) {
  if (r < 0.7) return mix(vec3(1.0, 0.38, 0.1), vec3(1.0, 0.54, 0.22), r / 0.7);
  if (r < 0.95) return mix(vec3(1.0, 0.6, 0.3), vec3(1.0, 0.78, 0.56), (r - 0.7) / 0.25);
  return mix(vec3(0.95, 0.88, 0.78), vec3(0.78, 0.86, 1.0), (r - 0.95) / 0.05);
}
vec3 fbTone(float L) {
  L = max(L - 0.04, 0.0); L = L * 0.7 * (0.4 + 0.6 * smoothstep(0.05, 0.8, L));
  vec3 c = mix(mix(FB_GOLD, FB_WARM, smoothstep(0.0, 0.5, L)), FB_CREAM, smoothstep(0.5, 2.6, L) * 0.75);
  return c * (L / (1.0 + L * 0.25));
}
// The same curve with the colour of the fitting: g > 0 is the golden light inside the loggias and under the eaves,
// g < 0 the cooler, greyer spill on the exposed entablature.
vec3 fbToneG(float L, float g) {
  L = max(L - 0.04, 0.0); L = L * 0.7 * (0.4 + 0.6 * smoothstep(0.05, 0.8, L));
  float hot = smoothstep(0.5, 2.6, L) * 0.75;
  vec3 c = mix(mix(FB_GOLD, FB_WARM, smoothstep(0.0, 0.5, L)), FB_CREAM, hot);
  c = mix(c, mix(vec3(1.0, 0.44, 0.1), vec3(1.0, 0.6, 0.24), hot), max(g, 0.0));
  c = mix(c, mix(vec3(1.0, 0.76, 0.58), vec3(1.0, 0.84, 0.7), hot), max(-g, 0.0));
  return c * (L / (1.0 + L * 0.25));
}
float fbGold(vec3 p, vec4 c) {
  int zone = int(c.x + 0.5);
  if (zone < 1 || zone > 5 || p.y < ${f(H.base - 0.03)}) return 0.0;
  bool loggia = zone <= 3;
  if (p.y < ${f(H.colTop - 0.04)} || (p.y < ${f(H.colTop + 0.6)} && p.z < -0.15 && loggia)) return loggia ? mix(0.45, 1.0, smoothstep(1.6, 2.8, -p.z)) : 0.3;
  if (p.y < ${f(H.deck - 0.03)}) return p.y > ${f(ENT.dentil)} && p.y < ${f(ENT.soffit + 0.03)} ? 0.5 : -0.8;
  return zone == 1 && p.z < -1.2 ? 0.65 : 0.0;
}

// Fittings of one elevation. p and n are in facade space (along, up, out). Returns light; occ is sky visibility.
float fbFit(vec3 p, vec3 n, vec4 b, vec4 c, float fid, bool lit, out float occ) {
  int zone = int(c.x + 0.5);
  float depth = c.y, y = p.y;
  float k = clamp(floor((p.x - b.y) / b.z + 0.5), 0.0, b.w - 1.0);
  float cx = b.y + k * b.z, dx = p.x - cx;
  float j = clamp(floor((p.x - b.y) / b.z), 0.0, max(b.w - 2.0, 0.0));
  float mx = b.y + (j + 0.5) * b.z, dm = p.x - mx;
  float vary = 0.75 + 0.5 * lmH(vec2(k + fid * 17.0, 3.1));
  float varyB = 0.8 + 0.4 * lmH(vec2(j + fid * 17.0, 8.7));
  float down = clamp(-n.y, 0.0, 1.0), upf = clamp(n.y, 0.0, 1.0);
  float L = 0.02 * (1.0 - upf * 0.8);
  occ = 1.0;

  if (zone == 6) {
    if (y < ${f(TUR.top + 0.05)}) {
      if (!lit) { occ = 1.0 - 0.4 * exp(-max(${f(TUR.top - 0.5)} - y, 0.0) / 0.8) * (1.0 - down); return 0.0; }
      L += vary * 1.5 * fbUp(p, n, vec3(cx, ${f(TUR.foot + 0.4)}, ${f(TUR.s + 0.5)}), 0.45, 0.12, 3.2);
      L += 0.5 * fbUp(p, n, vec3(0.0, 25.0, ${f(TUR.s + 0.4)}), 0.8, 0.15, 2.5);
      L += down * 1.3 * smoothstep(${f(TUR.top - 1.2)}, ${f(TUR.top - 0.6)}, y);
      occ = 1.0 - 0.4 * exp(-max(${f(TUR.top - 0.5)} - y, 0.0) / 0.8) * (1.0 - down);
    } else {
      if (!lit) return 0.0;
      // Strip at the foot of the lantern and the glowing cap soffit.
      float h = y - ${f(TUR.plinth)};
      float u = max(h, 0.0);
      L += (0.15 + 1.3 * exp(-u / 1.0)) * smoothstep(-0.3, 0.1, h) * fbD(n, normalize(vec3(0.0, -0.8, 0.6)), 0.2);
      L += 0.35 * exp(-max(y - ${f(TUR.top + 0.3)}, 0.0) / 0.5) * (1.0 - upf);
      L = mix(L, 1.3, down * step(${f(H.cap - 0.3)}, y));
    }
    return L;
  }

  bool loggia = zone >= 1 && zone <= 3;
  if (y < ${f(H.base - 0.03)}) {
    // Base: soft washes on the piers between openings, and spill from the rooms.
    float inside = clamp(-p.z, 0.0, 2.0);
    L = 0.03 * (1.0 - upf * 0.7);
    if (!lit) { occ = mix(0.62, 1.0, smoothstep(0.0, 2.2, y)) * (1.0 - 0.3 * exp(-max(${f(BASE.band)} - y, 0.0) / 0.35) * step(y, ${f(BASE.band)})) * (1.0 - 0.35 * smoothstep(0.0, 0.8, inside)); return 0.0; }
    if (zone >= 4) L += 0.9 * vary * fbUp(p, n, vec3(cx, 0.25, 0.75), 0.4, 0.16, 2.6);
    if (zone == 3) {
      float gx = b.x * 0.5 + (p.x < b.x * 0.5 ? -1.0 : 1.0) * ${f(PORTAL.globe)};
      L += 1.3 * fbPt(p, n, vec3(gx, 3.6, 0.7), 1.3);
    } else if (loggia) {
      float fx = zone == 2 && c.z > 3.5 ? b.x * 0.5 + (p.x < b.x * 0.5 ? -3.6 : 3.6) : cx;
      L += 1.1 * vary * smoothstep(${f(FIT.y - 0.05)}, ${f(FIT.y + 0.1)}, y) * fbUp(p, n, vec3(fx, ${f(FIT.y - 0.3)}, ${f(FIT.z + 0.2)}), 0.16, 0.14, 2.8);
    }
    if (loggia) {
      L += 0.14 * varyB * exp(-fbSq(dm / 2.0)) * exp(-fbSq((y - 2.8) / 3.0)) * (1.0 - upf);
      L += 0.5 * varyB * fbPt(p, n, vec3(mx, 3.6, -${f(BASE.reveal)}), 1.1);
    }
    L += inside * 0.25 * varyB;
    occ = mix(0.62, 1.0, smoothstep(0.0, 2.2, y)) * (1.0 - 0.3 * exp(-max(${f(BASE.band)} - y, 0.0) / 0.35) * step(y, ${f(BASE.band)}));
    occ *= 1.0 - 0.35 * smoothstep(0.0, 0.8, inside);
    return L;
  }

  if (y < ${f(H.colTop - 0.04)} || (y < ${f(H.colTop + 0.6)} && p.z < -0.15 && loggia)) {
    float h = y - ${f(H.base)}, top = max(${f(H.colTop)} - y, 0.0);
    if (loggia) {
      float r = c.w;
      float inset = clamp(-p.z / depth, 0.0, 1.2);
      float endK = smoothstep(0.0, 3.5, min(p.x, b.x - p.x));
      occ = mix(1.0, 0.5, smoothstep(0.15, 1.0, inset)) * mix(0.75, 1.0, endK);
      occ *= 1.0 - 0.35 * exp(-top / 1.6);
      if (!lit) return 0.0;
      // Two fittings at the flanks of each column.
      vec2 q = vec2(dx, p.z + 1.0);
      float col = 0.0;
      for (int s = -1; s <= 1; s += 2) {
        vec2 fp = vec2(float(s) * (r + 0.3), 1.05);
        vec2 d = fp - q; float dl = length(d);
        vec3 l = normalize(vec3(d.x / (dl + 1e-3), -0.7, d.y / (dl + 1e-3)));
        col += fbD(n, l, 0.1) * exp(-max(dl - 0.9, 0.0) * 0.8);
      }
      float onCol = 1.0 - smoothstep(r + 0.35, r + 0.9, length(q));
      L += onCol * vary * col * (0.1 + 3.2 * exp(-h / 2.6)) * smoothstep(0.0, 0.5, h);
      L += onCol * 0.12 * exp(-top / 1.0);
      // Low strip washing the parapet between columns.
      float seg = 1.0 - smoothstep(b.z * 0.5 - r - 0.5, b.z * 0.5 - r - 0.1, abs(dm));
      L += seg * 0.8 * exp(-fbSq((h - 0.35) / 0.3)) * (1.0 - smoothstep(0.5, 1.1, abs(p.z + 0.75))) * fbD(n, normalize(vec3(0.0, -0.5, 1.0)), 0.3);
      // Back wall: uplights on the responds, a wall lamp and the pendant.
      float back = smoothstep(1.6, 2.6, -p.z);
      L += back * vary * 0.6 * fbUp(p, n, vec3(cx, ${f(H.base + 0.1)}, -depth + 0.55), 0.5, 0.13, 4.0);
      L += vary * 1.5 * fbPt(p, n, vec3(cx, ${f(BAY.lamp)}, -depth + 0.5), 0.75);
      float pz = -depth + 1.45;
      L += varyB * 1.1 * fbPt(p, n, vec3(mx, ${f(BAY.pendant + 0.3)}, pz), 1.3);
      // Concealed wash on the ceiling of each bay, running the length of the colonnade.
      float ceilK = (0.35 + 0.65 * exp(-fbSq(dm / (b.z * 0.4)))) * smoothstep(0.3, 1.8, -p.z);
      L += varyB * 1.1 * ceilK * exp(-top / 0.9) * fbD(n, normalize(vec3(-dm * 0.25, -1.0, 0.3)), 0.25) * step(p.z, 0.05);
      // Spill from the lit upper room.
      L += back * varyB * 0.4 * exp(-fbSq(dm / 2.2) - fbSq((y - 16.2) / 1.8)) * (1.0 - upf);
      if (zone == 3 && p.z > -0.3) L += 1.6 * fbUp(p, n, vec3(p.x < b.x * 0.5 ? 1.5 : b.x - 1.5, ${f(H.base + 0.1)}, 0.5), 0.7, 0.14, 4.0);
      if (zone == 2 && (p.x < 0.6 || p.x > b.x - 0.6)) L += 0.8 * exp(-fbSq((p.z + depth * 0.6) / 1.6)) * exp(-h / 5.0);
    } else {
      occ = 1.0 - 0.25 * exp(-top / 0.8);
      if (!lit) return 0.0;
      if (zone >= 4) {
        L += vary * 2.1 * fbUp(p, n, vec3(cx, ${f(H.base + 0.1)}, 0.75), 0.5, 0.11, 4.2);
        L += 0.22 * exp(-top / 1.0) + down * 0.35;
        if (zone == 4) L += 0.6 * fbUp(p, n, vec3(b.x * 0.5, ${f(H.base + 0.3)}, 0.7), 0.9, 0.15, 2.2);
      } else L += 0.12 * exp(-h / 4.0) * (1.0 - upf);
    }
    return L;
  }

  if (y < ${f(H.deck - 0.03)}) {
    float over = exp(-fbSq(dx / 1.3));
    float mid = loggia ? exp(-fbSq(dm / (b.z * 0.35))) : 0.6;
    if (y < ${f(H.cornice + 0.03)}) {
      if (!lit) { occ = 1.0 - 0.4 * smoothstep(${f(ENT.frieze)}, ${f(ENT.soffit)}, y) * (1.0 - down) * step(y, ${f(ENT.soffit + 0.05)}); return 0.0; }
      L += (zone == 0 ? 0.08 : 0.4) * vary * exp(-(y - ${f(H.colTop)}) / 0.9) * (0.45 + 0.6 * over) * fbD(n, normalize(vec3(-dx * 0.3, -0.7, 0.7)), 0.2);
      // Concealed strip under the corona.
      float strip = exp(-max(${f(ENT.soffit)} - y, 0.0) / 0.3) * step(y, ${f(ENT.soffit + 0.02)});
      L += (zone == 0 ? 0.2 : 0.9) * (0.7 + 0.4 * mid) * strip * fbD(n, normalize(vec3(0.0, -0.6, 0.8)), 0.3);
      L += down * (0.45 + 0.5 * mid) * varyB;
      occ = 1.0 - 0.4 * smoothstep(${f(ENT.frieze)}, ${f(ENT.soffit)}, y) * (1.0 - down) * step(y, ${f(ENT.soffit + 0.05)});
    } else {
      float h = y - ${f(H.cornice)};
      if (!lit) { occ = 0.95; return 0.0; }
      L += (zone == 0 ? 0.1 : 0.4) * vary * exp(-h / 0.45) * (0.7 + 0.4 * over) * fbD(n, normalize(vec3(0.0, -0.6, 0.8)), 0.2);
      occ = 0.95;
    }
    return L;
  }

  if (zone == 1) {
    // Terrace storey.
    float under = max(${f(TER.soffit)} - y, 0.0), h = y - ${f(H.deck)};
    float inset = clamp(-p.z / ${f(-TER.wall)}, 0.0, 1.0);
    occ = mix(1.0, 0.62, inset) * (1.0 - 0.35 * exp(-under / 1.2));
    if (!lit) return 0.0;
    if (p.z > -1.2 && y < ${f(H.parapet + 0.4)}) {
      float seg = 1.0 - smoothstep(b.z * 0.5 - 0.6, b.z * 0.5 - 0.3, abs(dm));
      L += seg * 4.0 * exp(-max(h - 0.2, 0.0) / 0.45) * fbD(n, normalize(vec3(0.0, -0.5, 0.85)), 0.4) * varyB;
      L += 0.12 * (1.0 - upf);
    } else {
      L += vary * 0.6 * fbUp(p, n, vec3(cx, ${f(H.deck + 0.5)}, ${f(TER.wall + 0.6)}), 0.9, 0.25, 2.6);
      L += varyB * 0.9 * fbPt(p, n, vec3(cx, 26.3, ${f(TER.wall + 0.35)}), 0.8);
      // A continuous line of light under the eave, and two small scallops either side of each door.
      float below = step(y, ${f(H.eave)});
      L += varyB * 1.3 * exp(-under / 0.4) * (0.4 + 0.6 * (1.0 - smoothstep(${f(TER.wall + 0.3)}, ${f(TER.eave)}, p.z))) * fbD(n, normalize(vec3(0.0, -0.8, 0.6)), 0.3) * below;
      float sx = abs(abs(dm) - b.z * 0.32), sy = max(y - ${f(TER.soffit - 1.3)}, 0.0);
      L += varyB * 1.6 * exp(-fbSq(sx / (0.15 + sy * 0.35))) * exp(-sy / 0.8) * smoothstep(${f(TER.soffit - 1.4)}, ${f(TER.soffit - 1.25)}, y) * step(p.z, ${f(TER.wall + 0.4)}) * below;
      L += (0.2 + 0.15 * exp(-under / 2.0)) * (1.0 - upf) * below;
    }
  } else if (zone == 4) {
    if (!lit) return 0.0;
    L += 1.3 * exp(-max(y - 25.1, 0.0) / 0.9) * step(25.0, y) * fbD(n, normalize(vec3(0.0, -0.7, 0.7)), 0.2) * (1.0 - smoothstep(2.2, 3.4, abs(p.x - b.x * 0.5)));
    L += 0.5 * vary * fbUp(p, n, vec3(cx, ${f(H.deck)}, -0.6), 0.5, 0.15, 2.0);
  } else if (zone == 2) {
    if (!lit) return 0.0;
    L += 0.9 * vary * fbUp(p, n, vec3(cx, ${f(H.deck + 0.6)}, -depth - 0.6), 0.7, 0.18, 2.5);
    L += 0.7 * fbUp(p, n, vec3(p.x < b.x * 0.5 ? 0.8 : b.x - 0.8, ${f(H.deck + 0.5)}, 0.2), 0.6, 0.2, 1.8);
    L += down * 0.6;
  }
  return L;
}
`;

const BODY = /* glsl */`
int fbMode = int(lmU0.x + 0.5);
if (fbMode > 0) {
vec3 P = vLmWorld - vec3(${ORIGIN.map(f).join(', ')});
vec3 N0 = lmWorldN;
float pk = floor(fbK.y + 0.5);
int fi = int(mod(pk, 64.0));
float rid = floor(pk / 64.0);
vec4 fa = fbA[fi], fbb = fbB[fi], fc = fbC[fi];
vec2 fn2 = vec2(-fa.w, fa.z);
vec2 rel = P.xz - fa.xy;
vec3 lp = vec3(dot(rel, fa.zw), P.y, dot(rel, fn2));
float px = max(max(length(dFdx(vLmWorld)), length(dFdy(vLmWorld))) * 0.7, 1e-3);
vec2 fw = max(fwidth(vLmUv), vec2(1e-4));
vec2 T2 = normalize(vec2(N0.z, -N0.x) + vec2(1e-5, 0.0));
vec3 Tw = vec3(T2.x, 0.0, T2.y);
vec3 Bw = cross(N0, Tw);
vec3 Tv = mat3(viewMatrix) * Tw, Bv = mat3(viewMatrix) * Bw;
bool wall = abs(N0.y) < 0.7;
float night = uLmNight * uLmGlow;

if (fbMode == 1) {
  int skin = int(lmU0.y + 0.5);
  float wth = lmU0.z;
  vec3 alb = vLmColor.rgb;
  float rough = t0.x, cav = 1.0, ao = 1.0;
  vec2 bump = vec2(0.0);
  float edgeD = 1.0;
  float near = 1.0 - smoothstep(0.04, 0.16, px);
  float fine = uLmDetail > 0.5 ? 1.0 - smoothstep(0.006, 0.025, px) : 0.0;
  vec2 q = wall ? vec2(dot(P.xz, T2), P.y) : P.xz;
  if (skin == 3 || skin == 4) q = vec2(vLmUv.x + floor((lp.x - fbb.y) / fbb.z + 0.5) * 7.3, P.y);
  float macro = fbFbm(q * vec2(0.11, 0.15) + 2.0);
  float mid = fbFbm(q * vec2(0.8, 0.65) + 7.0);
  alb *= 1.0 + ((macro - 0.5) * 0.16 + (mid - 0.5) * 0.1) * wth;
  rough += ((mid - 0.5) * 0.3 + (macro - 0.5) * 0.15) * wth;
#ifdef LM_SCAN_RENDER
  float scanned = lmS0.x > 0.5 ? uLmScanOn : 0.0;
#else
  float scanned = 0.0;
#endif
  fine *= 1.0 - scanned;
  if (fine > 0.0 && wth > 0.3) {
    // Speckled aggregate of Shanghai plaster.
    float g = lmH(floor(q * 140.0)), g2 = lmN(q * 45.0);
    alb *= 1.0 + ((g - 0.5) * 0.14 + (g2 - 0.5) * 0.12) * fine * wth;
    bump += (vec2(g2, lmN(q * 45.0 + 3.7)) - 0.5) * 0.25 * fine * wth;
  }

  if (skin == 1 && wall) { // large ashlar blocks
    vec2 cs = vec2(1.25, 0.68);
    float cy = (P.y - 0.05) / cs.y, row = floor(cy);
    float cx = q.x / cs.x + mod(row, 2.0) * 0.5 + (lmH(vec2(row, 2.0)) - 0.5) * 0.25;
    vec2 id = vec2(floor(cx), row), fr = vec2(fract(cx), fract(cy));
    float r1 = lmH(id + 7.0), r2 = lmH(id + 19.0);
    float aa = 1.0 - smoothstep(0.12, 0.6, px / cs.y);
    float joint = max(fbCov(cy, -0.008 / cs.y, 0.008 / cs.y, px / cs.y), fbCov(cx, -0.008 / cs.x, 0.008 / cs.x, px / cs.x));
    alb *= 1.0 + (r1 - 0.5) * 0.1 * aa;
    alb *= mix(vec3(1.0), mix(vec3(0.97, 1.0, 1.03), vec3(1.04, 1.0, 0.95), r2), aa);
    alb *= 1.0 - joint * 0.22;
    cav *= 1.0 - joint * 0.3; ao *= 1.0 - joint * 0.25;
    rough += (r2 - 0.5) * 0.14;
    vec2 e = (fr - step(0.5, fr)) * cs;
    edgeD = min(abs(e.x), abs(e.y));
    vec2 bev = (1.0 - smoothstep(0.0, 0.025 + px, abs(e))) * near;
    bump += -sign(e) * bev * 0.35 + (vec2(r1, r2) - 0.5) * 0.03 * aa;
  } else if ((skin == 2 || skin == 16) && wall) { // rusticated courses
    float cy = (P.y - ${f(BASE.plinth)}) / ${f(BASE.course)}, row = floor(cy);
    float cx = q.x / 1.6 + mod(row, 2.0) * 0.5;
    float r1 = lmH(vec2(floor(cx), row));
    float aa = 1.0 - smoothstep(0.15, 0.7, px);
    alb *= 1.0 + (r1 - 0.5) * 0.14 * aa;
    alb *= 1.0 - 0.25 * fbCov(cx, -0.006, 0.006, px / 1.6);
    if (skin == 2) {
      float g = fbCov(cy, -0.06, 0.06, px / ${f(BASE.course)});
      alb *= 1.0 - 0.3 * g; cav *= 1.0 - 0.33 * g; ao *= 1.0 - 0.28 * g;
      float dy = fract(cy) - step(0.5, fract(cy));
      bump.y = -sign(dy) * (1.0 - smoothstep(0.04, 0.12, abs(dy))) * 0.35 * aa;
    } else {
      // Softened arrises and contact shade beside the modelled channels.
      float dy = (fract(cy) - step(0.5, fract(cy))) * ${f(BASE.course)};
      float e = max(abs(dy) - ${f(BASE.chan + 0.015)}, 0.0);
      float sh = exp(-e / (dy > 0.0 ? 0.03 : 0.02));
      alb *= 1.0 - 0.08 * sh; ao *= 1.0 - 0.1 * sh; cav *= 1.0 - 0.08 * sh;
      bump.y = -sign(dy) * (1.0 - smoothstep(0.0, 0.04 + px, e)) * 0.35 * near;
      edgeD = e;
    }
  } else if (skin == 20) { // inside of a rustication channel
    alb *= 0.85; ao *= 0.85;
  } else if (skin == 3 || skin == 4) { // column drums
    float cy = (P.y - 8.4) / 1.45;
    float j = fbCov(cy, -0.006, 0.006, px / 1.45);
    alb *= (1.0 - 0.22 * j) * (0.97 + 0.06 * lmH(vec2(floor(cy), floor(lp.x))));
    cav *= 1.0 - 0.3 * j;
    if (skin == 3) {
      // Cavity in the modelled flutes.
      float fl = (0.5 - 0.5 * cos(vLmUv.x / 0.24 * 6.2831)) * (1.0 - smoothstep(0.06, 0.2, px));
      alb *= 1.0 - 0.06 * fl; ao *= 1.0 - 0.18 * fl; cav *= 1.0 - 0.12 * fl;
    }
    if (skin == 4) {
      float c = vLmUv.x / 0.24, aa = 1.0 - smoothstep(0.05, 0.2, px);
      float fl = cos(c * 6.2831) * aa;
      alb *= 0.93 + 0.09 * fl; cav *= 1.0 + 0.35 * fl;
      bump.x = -0.6 * sin(c * 6.2831) * aa;
    }
  } else if (skin == 5 && wall) { // reeding
    float c = q.x / 0.16, aa = 1.0 - smoothstep(0.03, 0.12, px);
    float g = fbCov(c, 0.0, 0.3, px / 0.16);
    alb *= 1.0 - 0.3 * g; cav *= 1.0 - 0.45 * g; ao *= 1.0 - 0.4 * g;
    bump.x = (fract(c) - 0.6) * 1.4 * aa;
  } else if (skin == 6 && wall) { // dentils for distant LODs
    float g = fbCov(q.x / 0.24, 0.0, 0.4, px / 0.24);
    alb *= 1.0 - 0.45 * g; cav *= 1.0 - 0.6 * g; ao *= 1.0 - 0.5 * g;
  } else if (skin == 7) { // louvred shutter
    float c = P.y / 0.07, aa = 1.0 - smoothstep(0.015, 0.06, px);
    float g = fbCov(c, 0.0, 0.35, px / 0.07);
    alb *= 1.0 - 0.35 * g; cav *= 1.0 - 0.4 * g; ao *= 1.0 - 0.4 * g;
    bump.y = 0.5 * aa;
  } else if (skin == 8) { // timber boards
    vec2 w = wall ? q : vec2(lp.z, lp.x);
    float c = w.y / 0.14, row = floor(c), seg = floor(w.x / 2.4 + lmH(vec2(row, 1.0)) * 5.0);
    float aa = 1.0 - smoothstep(0.03, 0.12, px);
    alb *= 1.0 + (lmH(vec2(seg, row)) - 0.5) * 0.35 * aa - 0.4 * fbCov(c, 0.0, 0.08, px / 0.14);
    alb *= 0.92 + 0.16 * lmN(vec2(w.x * 1.5, w.y * 30.0));
  } else if (skin == 9) { // X relief in panels; uv in metres, lmU1.xy = panel size
    vec2 sz = lmU1.xy;
    vec2 m = fract(vLmUv / sz) * sz, c = m - sz * 0.5, hs = sz * 0.5 - 0.06;
    float w = max(fw.x, fw.y);
    float inner = fbBox(c, -hs, hs, w);
    vec2 dn = normalize(vec2(hs.y, hs.x));
    float d1 = dot(c, dn), d2 = dot(c, vec2(dn.x, -dn.y));
    float bw = min(hs.x, hs.y) * 0.22;
    float x = max(fbIn(d1, -bw, bw, w), fbIn(d2, -bw, bw, w));
    float hole = inner * (1.0 - x);
    alb *= 1.0 - 0.32 * hole; cav *= 1.0 - 0.55 * hole; ao *= 1.0 - 0.5 * hole;
    float edge = (1.0 - smoothstep(0.0, 0.03 + w, abs(min(abs(d1), abs(d2)) - bw))) * inner * near;
    bump += (abs(d1) < abs(d2) ? dn * sign(d1) : vec2(dn.x, -dn.y) * sign(d2)) * edge * 0.6;
  } else if (skin == 10) { // coffers
    vec2 c = vec2(lp.x, lp.z) / 1.4;
    float g = max(fbCov(c.x, 0.12, 0.88, px / 1.4) * fbCov(c.y, 0.12, 0.88, px / 1.4), 0.0);
    alb *= 1.0 - 0.15 * g; cav *= 1.0 - 0.25 * g;
  } else if (skin == 11) { // standing seams
    float c = dot(P.xz, T2) / 0.55;
    float g = fbCov(c, 0.0, 0.08, px / 0.55);
    alb *= 1.0 - 0.25 * g + (lmH(vec2(floor(c), 4.0)) - 0.5) * 0.1 * near;
    bump.x = g * 0.8 * near;
  } else if (skin == 12 && wall) { // pierced parapet; v in metres, lmU1.x = height
    float g = fbCov(vLmUv.x / 0.6, 0.28, 0.72, fw.x / 0.6) * fbIn(vLmUv.y / lmU1.x, 0.32, 0.72, fw.y / lmU1.x);
    alb *= 1.0 - 0.55 * g; cav *= 1.0 - 0.7 * g; ao *= 1.0 - 0.5 * g;
  } else if (skin == 18 && wall) { // distant entablature: roundels, paired modillions, dentils
    float k = clamp(floor((lp.x - fbb.y) / fbb.z + 0.5), 0.0, fbb.w - 1.0);
    float dx = lp.x - fbb.y - k * fbb.z;
    float on = step(0.5, fc.x);
    float band = fbIn(P.y, ${f(ENT.dentil)}, ${f(ENT.soffit)}, px);
    float pair = (1.0 - smoothstep(0.7, 0.8, abs(dx))) * on;
    float den = fbCov(lp.x / 0.24, 0.0, 0.42, px / 0.24);
    float mod_ = fbIn(abs(abs(dx) - 0.42), 0.0, 0.22, px);
    float g = band * mix(den, 1.0 - mod_, pair) * 0.9;
    float rd = length(vec2(dx, P.y - 19.85));
    g = max(g, on * fbIn(rd, 0.26, 0.34, px) * 0.6);
    g = max(g, fbIn(P.y, ${f(ENT.arch - 0.08)}, ${f(ENT.arch)}, px) * 0.7);
    g = max(g, fbIn(P.y, 18.62, 18.68, px) * 0.5);
    alb *= 1.0 - 0.5 * g; cav *= 1.0 - 0.65 * g; ao *= 1.0 - 0.5 * g;
    bump.y = (fbIn(P.y, ${f(ENT.arch)}, ${f(ENT.frieze)}, px) - 0.3) * 0.4 * near;
  } else if (skin == 19 && wall) { // distant loggia wall: bay surrounds, spandrel crosses, upper panels
    float j = clamp(floor((lp.x - fbb.y) / fbb.z), 0.0, max(fbb.w - 2.0, 0.0));
    float dm = lp.x - fbb.y - (j + 0.5) * fbb.z, hw = fc.z * 0.5;
    float inb = fbIn(dm, -hw, hw, px);
    float sur = fbBox(vec2(dm, P.y), vec2(-hw - 0.22, 8.0), vec2(hw + 0.22, ${f(BAY.top + 0.25)}), px) - inb * fbIn(P.y, 8.0, ${f(BAY.top)}, px);
    alb *= 1.0 + 0.12 * sur;
    vec2 c = vec2((dm + hw) / (fc.z / 4.0), (P.y - ${f(BAY.head + 0.25)}) / 0.8);
    float sp = inb * fbIn(c.y, 0.0, 1.0, px);
    vec2 u = fract(c) - 0.5;
    float xx = 1.0 - smoothstep(0.08, 0.16, abs(abs(u.x) - abs(u.y)));
    float g = sp * mix(0.5, 1.0 - xx, 1.0 - smoothstep(0.05, 0.2, px)) * 0.6;
    vec2 c2 = vec2((dm + hw) / (fc.z / 3.0), P.y);
    g = max(g, inb * fbCov(c2.x, 0.1, 0.9, px) * fbIn(P.y, ${f(BAY.frieze + 0.1)}, ${f(H.colTop - 0.1)}, px) * 0.8);
    g = max(g, fbIn(P.y, ${f(BAY.upper - 0.3)}, ${f(BAY.upper - 0.2)}, px) * inb);
    alb *= 1.0 - 0.45 * g; cav *= 1.0 - 0.55 * g; ao *= 1.0 - 0.4 * g;
  } else if (skin == 13) {
    vec2 w = (wall ? q : P.xz) * 6.0;
    float n1 = lmN(w), n2 = lmN(w * 2.7 + 4.0);
    alb *= mix(0.9, 0.45 + 1.0 * (n1 * 0.6 + n2 * 0.4), near);
    bump += (vec2(n1, n2) - 0.5) * 1.5 * near;
  } else if (skin == 14) {
    vec2 c = P.xz / vec2(0.9, 0.6); c.x += mod(floor(c.y), 2.0) * 0.5;
    float g = max(fbCov(c.x, 0.0, 0.02, px / 0.9), fbCov(c.y, 0.0, 0.03, px / 0.6));
    alb *= (1.0 - 0.35 * g) * (1.0 + (lmH(floor(c)) - 0.5) * 0.2 * near);
  } else if (skin == 17) { // clay tiles
    vec2 w = vec2(dot(P.xz, T2), dot(P, Bw));
    vec2 c = w / vec2(0.26, 0.34);
    c.x += mod(floor(c.y), 2.0) * 0.5;
    float aa = 1.0 - smoothstep(0.06, 0.25, px);
    vec2 fr = fract(c);
    float r = lmH(floor(c));
    float patchy = fbFbm(w * vec2(0.18, 0.35));
    alb *= mix(vec3(0.92, 0.9, 0.9), vec3(1.06, 1.04, 1.0), smoothstep(0.25, 0.75, patchy));
    // Lichen and soot gather toward the eave.
    float moss = smoothstep(0.55, 0.85, lmN(w * vec2(2.3, 0.9) + 4.0)) * (1.0 - smoothstep(${f(H.eave)}, ${f(H.eave + 2.0)}, P.y));
    alb = mix(alb, alb * vec3(0.72, 0.74, 0.7), moss * 0.35);
    alb = mix(alb, alb * vec3(0.66, 0.66, 0.68), smoothstep(0.55, 0.9, lmN(vec2(w.x * 1.1, w.y * 0.12))) * 0.25);
    vec3 tc = r > 0.96 ? vec3(1.12, 1.16, 1.1) : r < 0.05 ? vec3(0.8) : vec3(0.92 + 0.16 * r);
    aa *= 1.0 - scanned;
    float lap = fbCov(c.y, 0.0, 0.14, px / 0.34) * (1.0 - scanned), side = fbCov(c.x, 0.0, 0.06, px / 0.26) * (1.0 - scanned);
    alb *= mix(vec3(1.0), tc, aa) * (1.0 - 0.35 * lap - 0.2 * side);
    ao *= 1.0 - 0.4 * lap;
    bump += vec2((fr.x - 0.5) * 0.5, 0.25) * aa;
    rough += (r - 0.5) * 0.15;
  }

  if (wall && wth > 0.0 && skin != 17) {
    // Rain runs in narrow streaks of uneven length below each ledge.
    float col_ = lmN(vec2(q.x * 3.1, 0.5)), len_ = 0.4 + 2.6 * fbSq(lmN(vec2(q.x * 1.7, 9.0)));
    float thin_ = 0.5;
    if (near > 0.0) thin_ = mix(0.5, lmN(vec2(q.x * 11.0, q.y * 0.6)) * 0.6 + lmN(vec2(q.x * 27.0, q.y * 1.5)) * 0.4, near);
    float streak = smoothstep(0.45, 0.82, col_ * 0.6 + thin_ * 0.4 + (lmN(vec2(q.x * 2.4, q.y * 0.2)) - 0.5) * 0.3);
    float y = P.y;
    float below = y < 7.1 ? 7.05 - y : y < 18.2 ? 18.2 - y : y < 20.7 ? 20.6 - y : y < 23.0 ? 23.0 - y : y < 28.1 ? 28.0 - y : 30.2 - y;
    // Run-off from the ends of each window sill.
    int zone = int(fc.x + 0.5);
    float dm = abs(lp.x - fbb.x * 0.5), sill = -99.0, hw = 1.0;
    if (zone == 4) { if (y < 8.85) { sill = 8.84; hw = 0.95; } else if (y < 14.3) { sill = 14.3; hw = 1.05; } else if (y > 23.0 && y < 25.6) { sill = 25.6; hw = 2.2; } }
    else if (zone == 5) { hw = 0.7; if (y < 1.45) sill = 1.44; else if (y > 8.0 && y < 9.25) sill = 9.24; else if (y > 12.5 && y < 14.55) sill = 14.54; }
    else if (zone == 6) { dm = abs(lp.x); hw = 1.7; if (y < 23.7) sill = 23.7; }
    else if (zone >= 1 && zone <= 3 && lp.z < -2.0 && y > ${f(BAY.head)} && y < ${f(BAY.upper - 0.2)}) {
      float j = clamp(floor((lp.x - fbb.y) / fbb.z), 0.0, max(fbb.w - 2.0, 0.0));
      dm = abs(lp.x - fbb.y - (j + 0.5) * fbb.z); sill = ${f(BAY.upper - 0.22)}; hw = fc.z * 0.5 + 0.1;
    }
    float under = 1.0 - smoothstep(hw - 0.1, hw + 0.25, dm), src = 1.0;
    if (sill > 0.0 && under > 0.0) { below = mix(below, sill - y, under); src = 1.0 + under * (0.4 + 1.2 * exp(-fbSq((dm - hw + 0.15) / 0.25))); }
    below = max(below, 0.0);
    float drip = src * exp(-below / len_);
    float foot = exp(-max(y, 0.0) / (0.5 + 0.6 * lmN(vec2(q.x * 0.9, 3.0)))) * 0.75;
    float dirt = clamp((streak * ((skin == 3 || skin == 4 ? 0.03 : 0.04) + 0.95 * drip) + foot) * wth * (0.75 + 0.5 * mid), 0.0, 0.8);
    alb = mix(alb, alb * vec3(0.62, 0.6, 0.56), dirt);
    rough += dirt * 0.12;
    // Soot under projections and a faint, broad stain hanging from each ledge.
    alb *= 1.0 - 0.14 * exp(-below / 0.25) * wth;
    alb = mix(alb, alb * vec3(0.8, 0.78, 0.74), exp(-below / (1.2 + 2.0 * col_)) * smoothstep(0.3, 0.7, mid + (col_ - 0.5) * 0.5) * wth);
    if (fbTier > 0.5 && near > 0.0) {
      // Fine grain and slight wear along arrises, high tiers only.
      float grain = (lmN(q * 120.0) - 0.5) * 0.6 + (lmN(q * 50.0 + 2.0) - 0.5) * 0.4;
      float side = 1.0 - abs(dot(N0.xz, fn2));
      float e = min(edgeD, min(below, abs(y - ${f(BASE.plinth)})));
      float wear = max(1.0 - smoothstep(0.0, 0.04 + 0.05 * lmN(q * 9.0), e), side * step(0.5, abs(dot(N0.xz, fa.zw))) * 0.35) * (0.4 + 0.6 * lmN(q * 25.0)) * near * wth;
      alb *= 1.0 + grain * 0.08 * near + wear * 0.07;
      rough += wear * 0.1;
      bump += vec2(grain, lmN(q * 90.0 + 5.0) - 0.5) * 0.25 * near * wth;
    }
  } else if (wth > 0.0 && N0.y > 0.7 && skin != 17) {
    alb *= 0.9 + 0.12 * mid;
    // Worn, smoother paths across paving.
    rough -= 0.12 * smoothstep(0.4, 0.8, lmN(P.xz * 0.35));
  } else if (wth > 0.0 && N0.y < -0.7) alb *= 0.94 + 0.08 * mid;

  normal = normalize(lmN0 + Tv * bump.x + Bv * bump.y);
  vec3 Nw = inverseTransformDirection(normal, viewMatrix);
  vec3 ln = vec3(dot(Nw.xz, fa.zw), Nw.y, dot(Nw.xz, fn2));
  float occ;
  // By day only the occlusion term of the fittings is needed.
  float L = fbFit(lp, ln, fbb, fc, float(fi), night > 0.001 && !(FM_SKIP && fc.x > 0.5 && fc.x < 5.5 && lp.y >= ${f(H.base - 0.03)} && (lp.y < ${f(H.colTop - 0.04)} || (lp.y < ${f(H.colTop + 0.6)} && lp.z < -0.15 && fc.x < 3.5)) && (fc.x > 3.5 || lp.z < -1.8)), occ) * lmU0.w * vLmInfo.y;
  if (skin == 17) { L = 0.0; occ = 1.0; }
  // Distant columns: a fuller wash so each shaft stands clear of the bay behind it.
  float lift = 0.0;
  if (skin == 4) {
    float h = max(P.y - ${f(H.base)}, 0.0);
    lift = (0.12 + 1.3 * exp(-h / 3.5)) * (0.35 + 0.65 * clamp(ln.z * 0.8 + 0.3, 0.0, 1.0)) * smoothstep(0.0, 0.6, h);
    L += lift;
  }
  float vis = clamp(vLmColor.a * occ, 0.0, 1.0);
  float gold = fbGold(lp, fc);
  vec3 lit_ = fbToneG(L * cav * mix(1.0, vLmColor.a, 0.6), gold);
#ifdef LM_SCAN_RENDER
  if (lmBakeOn > 0.0) {
    // Traced occlusion and shadowed light, kept in the same units as the analytic fittings used on fine detail.
    float sky = clamp(lmBakeSky, 0.05, 1.0);
    float baked = dot(lmBakeLight, vec3(0.5, 0.4, 0.1)) * lmS1.x * 0.42;
    // Re-apply the directional response of shaded relief.
    float relief = clamp(1.0 + (bump.y * -0.8 + bump.x * 0.5), 0.4, 1.6);
    float Lb = (baked * relief + 0.02 * (1.0 - max(N0.y, 0.0) * 0.8)) * lmU0.w * vLmInfo.y;
    if (skin == 17) Lb = 0.0;
    Lb += lift;
    // The upper front follows the fittings laid out in fbFit, with the traced light supplying shadow and bounce.
    bool upper = fc.x > 0.5 && fc.x < 5.5 && lp.y > ${f(H.base - 0.03)};
    vec3 lb = fbToneG(mix(Lb, L * mix(1.0, sky, 0.3), skin == 3 || skin == 4 ? 0.9 : upper ? 0.75 : 0.35) * cav, gold);
    lit_ = mix(lit_, lb, lmBakeOn);
    vis = mix(vis, mix(occ, 1.0, 0.45) * mix(1.0, sky, 0.85), lmBakeOn);
    ao *= mix(1.0, mix(1.0, sky, 0.5), lmBakeOn);
    lmBakeOn = 0.0;
  }
  lmS1.y = 0.5;
  lmS0.w *= skin == 17 ? 0.25 : 0.45;
#endif
  diffuseColor.rgb = alb;
  roughnessFactor = clamp(rough, 0.05, 1.0);
  totalEmissiveRadiance = alb * (1.0 - metalnessFactor * 0.6) * lit_ * night;
  lmOcc = ao;
  lmAO = clamp(vis * ao, 0.0, 1.0);
#ifdef SR_LIT
  srSkyVis = vis;
  // Warm bounce from the sunlit ground into the loggias.
  srLocalIrradiance = vec3(0.5, 0.45, 0.38) * (1.0 - vis) * (1.0 - uLmNight) * (0.6 + 0.8 * max(-N0.y, 0.0));
#endif
}

if (fbMode == 2 && !FM_SKIP) {
  // Glass over a room. uv in metres from the opening's corner; fbK.x packs the size; rid is the room.
  float sz = floor(fbK.x + 0.5);
  vec2 size = vec2(mod(sz, 256.0), mod(floor(sz / 256.0), 256.0)) * 0.05;
  float style = floor(sz / 65536.0);
  vec2 m = vLmUv;
  float w = max(fw.x, fw.y);
  vec3 V = normalize(vViewPosition);
  vec3 rv = vec3(dot(-V, Tv), dot(-V, Bv), max(dot(V, lmN0), 0.15));
  float r1 = lmH(vec2(rid, 1.7)), r2 = lmH(vec2(rid, 5.3)), r3 = lmH(vec2(rid, 9.1)), r4 = lmH(vec2(rid, 13.7));

  // Joinery drawn only where it is not modelled.
  float bars = 0.0;
  if (style > 0.5) {
    vec2 cnt = style < 1.5 ? vec2(3.0, 2.0) : style < 2.5 ? vec2(2.0, 3.0) : style < 3.5 ? vec2(3.0, 1.0) : vec2(1.0, 3.0);
    vec2 pc = m / size * cnt, bw = min(0.06 / size * cnt, vec2(0.25));
    bars = max(fbCov(pc.x, -bw.x, bw.x, w / size.x * cnt.x), fbCov(pc.y, -bw.y, bw.y, w / size.y * cnt.y));
    bars = max(bars, 1.0 - fbBox(m, vec2(0.12), size - 0.12, w));
  }
  // Room box.
  vec3 rs = vec3(max(size.x + 1.6, 3.6), max(size.y + 0.9, 3.4), 5.0);
  vec3 ro = vec3(m.x + (rs.x - size.x) * 0.5, m.y + max(rs.y - size.y - 0.5, 0.1) * step(size.y, 2.6) + 0.1, 0.0);
  vec3 rd = vec3(rv.xy, rv.z) + 1e-4;
  vec3 tw = max((step(0.0, rd) * rs - ro) / rd, 0.0);
  float tt = min(tw.x, min(tw.y, tw.z));
  vec3 hp = ro + rd * tt;
  vec3 lamp = vec3(rs.x * (0.25 + 0.5 * r3), 1.5, rs.z * 0.75);
  float pool = 1.0 / (1.0 + dot(hp - lamp, hp - lamp) * 0.35);
  float room; vec3 rc = mix(vec3(0.9, 0.82, 0.7), vec3(0.8, 0.8, 0.78), r2);
  if (tw.y <= tt) { room = rd.y > 0.0 ? 0.95 : 0.28; if (rd.y < 0.0) rc = vec3(0.6, 0.42, 0.3); }
  else if (tw.z <= tt) {
    room = 0.5 + 1.6 * pool;
    float furn = step(hp.y, 0.85) * step(0.25, lmH(vec2(floor(hp.x / 1.3), rid)));
    float art = fbBox(hp.xy, vec2(rs.x * 0.5 - 0.6, 1.4), vec2(rs.x * 0.5 + 0.6, 2.3), w) * step(0.4, r4);
    room *= 1.0 - 0.55 * furn; rc = mix(rc, vec3(0.5, 0.35, 0.3), art);
    room += 3.0 * fbBox(hp.xy, lamp.xy - vec2(0.18, 0.15), lamp.xy + vec2(0.18, 0.15), w);
  } else room = 0.45 + 0.8 * pool + 0.1 * hp.y - 0.04 * hp.z;
  float far = smoothstep(0.25, 0.9, w);
  room = mix(room, 0.8, far);

  // Curtains and sheers just behind the glass.
  vec2 g = m + rv.xy / rv.z * 0.12;
  vec2 gf = clamp(g / size, 0.0, 1.0);
  float ck = lmU0.y;
  float draw = ck * (r4 < 0.22 ? 0.5 : r4 < 0.8 ? 0.1 + 0.22 * fract(r4 * 7.0) : 0.04);
  float curt = ck <= 0.0 ? 0.0 : 1.0 - fbIn(gf.x, draw * (0.7 + 0.6 * r2), 1.0 - draw * (1.3 - 0.6 * r2), w / size.x);
  if (draw >= 0.5) curt = 1.0;
  float sheer = ck * step(0.55, fract(r3 * 5.0)) * 0.55;
  float blind = ck * step(0.8, fract(r2 * 9.0)) * step(0.45 + 0.3 * r1, gf.y);
  float cover = clamp(max(max(curt, sheer), blind), 0.0, 1.0);
  float fold = mix(0.82, 0.68 + 0.32 * sin(g.x * 26.0 + sin(g.x * 7.0)), 1.0 - smoothstep(0.02, 0.08, w));

  float level = step(r1, lmU0.z * uLmOccupancy) * (0.3 + 1.2 * r2 * r2) * lmU0.w;
  vec3 lc = fbLamp(fract(r3 * 3.7 + 0.13));
  // The upper loggia bays are part of the floodlighting: every one glows warm, brightest around the pendant.
  float hall = lmU1.x;
  if (hall > 0.5) {
    vec2 pg = (m - vec2(size.x * 0.5, size.y * 0.68)) / vec2(1.1, 0.8);
    level = (0.8 + 0.4 * r2) * lmU0.w * (0.45 + 0.4 * smoothstep(0.0, 0.9, m.y / size.y) + 0.9 * exp(-dot(pg, pg)));
    room = 0.55 + 0.5 * room;
    lc = mix(vec3(1.0, 0.38, 0.08), vec3(1.0, 0.48, 0.14), r3);
  }
  float shade = 1.0 - 0.45 * smoothstep(size.y - 0.5, size.y, m.y);
  vec3 frameC = t2.rgb;
  vec3 inner = lmU1.w * mix(rc * room * 0.04, vec3(0.2, 0.19, 0.17) * fold * (curt > 0.5 || blind > 0.5 ? 1.0 : 0.6), cover);
  float fres = pow(1.0 - clamp(dot(lmN0, V), 0.0, 1.0), 4.0);
  float gk = 1.0 - bars;
  float probe = 0.0;
#if defined(SR_BAKE_API) && defined(SR_LIT)
  probe = srProbeCover(vLmWorld);
#endif
  // Without local probes the pane fakes a sky tint and a stronger grazing response.
  vec3 paneC = vLmColor.rgb * lmU1.w * (0.8 + 0.3 * room);
  paneC = mix(paneC, vec3(dot(paneC, vec3(0.3, 0.6, 0.1))) * 0.9, probe * 0.5);
  // A faint horizon in the reflected street, so panes do not read as one flat tone.
  paneC *= 0.65 + 0.7 * smoothstep(-0.15, 0.1, rv.y + (r2 - 0.5) * 0.15 + 0.25 * (lmN(vec2(rv.x * 6.0 + lp.x * 0.2, 3.0)) - 0.5));
  diffuseColor.rgb = mix(frameC * 0.85 * mix(0.6, 1.0, lmU1.w), mix(paneC, inner, 0.15 + 0.4 * cover) * shade, gk);
  vec2 cell = floor(m / vec2(1.0, 1.4));
  float pr = lmH(cell + rid), smudge = lmN(m * vec2(3.0, 1.2) + rid);
  roughnessFactor = mix(0.5, 0.04 + 0.05 * pr + 0.06 * smudge * smudge, gk);
  metalnessFactor = clamp((lmU1.y + mix(0.5, 0.2, probe) * fres) * (1.0 - cover * 0.4), 0.0, 1.0) * gk;
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metalnessFactor *= 0.35; roughnessFactor = max(roughnessFactor, 0.3);
#endif
  // Each pane sits slightly off true.
  vec2 tilt = (vec2(pr, lmH(cell + rid + 7.0)) - 0.5) * 0.025;
  if (fbTier > 0.5) tilt += (vec2(lmN(m * 2.5 + rid), lmN(m * 2.5 + rid + 3.0)) - 0.5) * 0.02;
  normal = normalize(lmN0 + (Tv * tilt.x + Bv * tilt.y) * gk);
  vec3 em = lc * level * 0.85 * mix(rc * room, vec3(mix(0.4, 0.9, hall) * fold), cover) * (0.6 + 0.4 * shade) + vec3(0.01, 0.008, 0.006);
  vec3 fe = frameC * fbTone(lmU1.z) + lc * level * 0.08;
  totalEmissiveRadiance = mix(fe, em, gk) * night;
  lmOcc = 0.85; lmAO = 0.85 * vLmColor.a;
#ifdef SR_LIT
  srWetMask = 0.2; srPorosity = 0.0; srSkyVis = max(vLmColor.a, 0.6);
#endif
}

if (fbMode == 3) {
  // Interior. vLmInfo.y is the authored lamp level; lmU0.y is the daylight share.
  vec2 q = wall ? vec2(dot(P.xz, T2), P.y) : P.xz;
  vec3 alb = vLmColor.rgb * (0.92 + 0.16 * lmN(q * 1.3));
  int skin = int(lmU0.z + 0.5);
  if (skin == 1) { // wainscot panelling
    float lo = 1.0 - step(1.15, P.y);
    float g = fbCov(q.x / 0.9, 0.0, 0.08, px / 0.9) * lo;
    alb = mix(alb, vec3(0.16, 0.09, 0.05) * (1.0 - 0.4 * g), lo);
    alb *= 1.0 - 0.3 * fbIn(P.y, 1.15, 1.22, px);
  } else if (skin == 2) { // marble floor
    vec2 c = P.xz / 0.8;
    float chk = mod(floor(c.x) + floor(c.y), 2.0);
    alb *= mix(0.85, mix(1.0, 0.7, chk), 1.0 - smoothstep(0.2, 0.6, px));
  } else if (skin == 3) { // coffered ceiling
    vec2 c = P.xz / 1.9;
    float g = fbCov(c.x, 0.1, 0.9, px / 1.9) * fbCov(c.y, 0.1, 0.9, px / 1.9);
    alb *= 0.8 + 0.25 * g;
  } else if (skin == 4) { // books or bottles on shelves
    vec2 c = vec2(q.x / 0.09, q.y / 0.42);
    float r = lmH(floor(c));
    float aa = 1.0 - smoothstep(0.03, 0.1, px);
    alb = mix(alb, mix(vec3(0.3, 0.12, 0.05), vec3(0.5, 0.4, 0.2), r) * step(fract(c.y), 0.5 + 0.4 * r), aa * 0.8);
  } else if (skin == 5) { // painted canvas; the seed rides in u
    float sd = floor(vLmUv.x * 0.5);
    vec2 u = vec2(vLmUv.x - sd * 2.0, vLmUv.y);
    float kind = lmH(vec2(sd, 1.0)), hue = lmH(vec2(sd, 2.0));
    vec2 o = vec2(sd * 3.7, sd * 1.3);
    float stroke = lmN(u * vec2(40.0, 70.0) + o) * 0.6 + lmN(u * 14.0 + o) * 0.4;
    vec3 c;
    if (kind < 0.45) { // seascape or harbour at dusk
      float hz = 0.38 + 0.1 * hue;
      vec3 skyA = mix(vec3(0.75, 0.45, 0.22), vec3(0.6, 0.6, 0.5), hue), skyB = mix(vec3(0.16, 0.24, 0.36), vec3(0.3, 0.36, 0.4), hue);
      float cl = fbFbm(u * vec2(3.0, 7.0) + o);
      c = mix(skyA, skyB, smoothstep(hz, 1.0, u.y)) * (0.7 + 0.6 * cl);
      float hill = hz + 0.12 * fbFbm(vec2(u.x * 2.5, 0.0) + o) * smoothstep(0.2, 0.9, abs(u.x - 0.5) * 2.0);
      c = mix(c, vec3(0.12, 0.13, 0.13), step(u.y, hill));
      vec3 sea = mix(vec3(0.06, 0.12, 0.14), skyA * 0.6, smoothstep(0.0, hz, u.y) * (0.4 + 0.8 * lmN(u * vec2(8.0, 60.0) + o)));
      c = mix(c, sea, step(u.y, hz));
      vec2 s = u - vec2(0.3 + 0.4 * fract(hue * 7.0), hz - 0.08);
      float sail = step(0.03, s.y) * step(abs(s.x), (0.26 - s.y) * 0.35);
      c = mix(c, vec3(0.7, 0.62, 0.5), sail);
      c = mix(c, vec3(0.08, 0.05, 0.03), fbBox(s, vec2(-0.1, 0.0), vec2(0.1, 0.03), 0.01));
    } else if (kind < 0.75) { // tropical landscape
      float n = fbFbm(u * 3.0 + o);
      c = mix(vec3(0.62, 0.58, 0.45), vec3(0.28, 0.38, 0.45), u.y);
      float far = 0.5 + 0.2 * fbFbm(vec2(u.x * 2.0, 1.0) + o);
      c = mix(c, vec3(0.25, 0.3, 0.32), step(u.y, far));
      float trees = smoothstep(0.48, 0.55, n + 0.35 * (1.0 - u.y) + 0.25 * abs(u.x - 0.5));
      c = mix(c, mix(vec3(0.04, 0.08, 0.03), vec3(0.22, 0.26, 0.08), fbFbm(u * 9.0 + o)), trees);
      c = mix(c, vec3(0.35, 0.38, 0.36), (1.0 - smoothstep(0.05, 0.12, abs(u.x - 0.5 - 0.1 * sin(u.y * 9.0)))) * step(u.y, 0.4) * 0.8);
    } else { // abstract colour fields
      vec3 a1 = mix(vec3(0.5, 0.16, 0.08), vec3(0.08, 0.2, 0.32), hue), a2 = mix(vec3(0.62, 0.45, 0.18), vec3(0.5, 0.55, 0.5), fract(hue * 5.0));
      c = vec3(0.55, 0.5, 0.42);
      float wob = (fbFbm(u * 5.0 + o) - 0.5) * 0.12;
      c = mix(c, a1, smoothstep(0.0, 0.04, min(min(u.x - 0.1, 0.62 - u.x), min(u.y - 0.15, 0.85 - u.y)) + wob));
      c = mix(c, a2, smoothstep(0.02, -0.02, length((u - vec2(0.62, 0.45)) * vec2(1.4, 1.0)) - 0.24 + wob));
      c = mix(c, vec3(0.06), fbBox(u, vec2(0.2, 0.3), vec2(0.9, 0.33), 0.01));
    }
    alb = c * (0.85 + 0.3 * stroke) * (0.75 + 0.25 * smoothstep(0.0, 0.25, min(min(u.x, 1.0 - u.x), min(u.y, 1.0 - u.y))));
  } else if (skin == 6) { // bordered rug
    vec2 u = vLmUv - 0.5, e = 0.5 - abs(u);
    float m = min(e.x, e.y);
    float border = fbIn(m, 0.04, 0.1, 0.01), line = fbIn(m, 0.13, 0.145, 0.01);
    float med = 1.0 - smoothstep(0.16, 0.18, abs(u.x) + abs(u.y));
    float pat = step(0.5, fract((abs(u.x) + abs(u.y)) * 12.0)) * 0.15;
    alb = mix(alb * (0.9 + pat), vec3(0.45, 0.36, 0.24), max(border * 0.8, line));
    alb = mix(alb, vec3(0.08, 0.1, 0.16), med * 0.8);
  } else if (skin == 7) { // banded amber onyx
    float wob = fbFbm(q * vec2(0.7, 2.0)) * 1.2;
    float band = lmN(vec2(q.x * 0.9, q.y * 7.0 + wob * 4.0)), fine2 = lmN(vec2(q.x * 2.5, q.y * 22.0 + wob * 8.0));
    alb = mix(alb * vec3(0.8, 0.6, 0.4), vec3(1.0, 0.66, 0.26), smoothstep(0.2, 0.85, band * 0.6 + fine2 * 0.4));
  } else if (skin == 8) { // dark veined marble
    float v1 = abs(sin((q.x * 0.8 + q.y) * 3.0 + lmN(q * 1.5) * 3.0 + lmN(q * 6.0) * 0.6));
    float v2 = abs(sin((q.x * 0.3 + q.y) * 5.0 + lmN(q * 2.5 + 4.0) * 3.0 + lmN(q * 9.0) * 0.5));
    alb = mix(alb, vec3(0.28, 0.28, 0.29), max(1.0 - smoothstep(0.0, 0.05, v1), 0.6 * (1.0 - smoothstep(0.0, 0.05, v2))) * 0.55);
  } else if (skin == 9) { // large pale stone slabs
    vec2 c = q / vec2(1.2, 0.8);
    float g = max(fbCov(c.x, 0.0, 0.01, px / 1.2), fbCov(c.y, 0.0, 0.015, px / 0.8));
    alb *= (0.95 + 0.1 * lmH(floor(c))) * (1.0 - 0.25 * g) * (0.94 + 0.12 * fbFbm(q * 2.5));
  }
  if (fbTier > 0.5 && skin == 2) alb *= 0.9 + 0.2 * smoothstep(0.45, 0.55, abs(sin((P.x + P.z) * 3.0 + fbFbm(P.xz * 2.0) * 6.0)));
  float tone = lmH(vec2(rid, 4.0));
  vec3 lc = mix(vec3(1.0, 0.62, 0.32), vec3(1.0, 0.74, 0.5), tone);
  float I = vLmInfo.y * lmU0.w;
  diffuseColor.rgb = alb;
  normal = lmN0;
  lmOcc = 1.0; lmAO = 1.0;
#ifdef SR_LIT
  srIndoorMix = 1.0; srWetMask = 0.0; srSkyVis = 0.0;
  // Daylight falls off with depth (vLmColor.a); lamps carry the room at night.
  float expo = 1.0 / max(srExposure, 0.7);
  srLocalIrradiance = (lc * I * 1.1 + vec3(0.85, 0.92, 1.0) * lmU0.y * vLmColor.a * vLmColor.a * 1.6) * expo * (1.0 - uLmNight);
#endif
  totalEmissiveRadiance = alb * lc * I * 0.52 * night;
#ifndef SR_LIT
  totalEmissiveRadiance += alb * lc * I * 0.25 * (1.0 - uLmNight);
#endif
}

if (fbMode == 4) {
  // Lamp glass and fittings.
  float core = lmU0.w > 4.0 ? 1.0 : clamp(dot(lmN0, normalize(vViewPosition)), 0.0, 1.0);
  diffuseColor.rgb = vLmColor.rgb;
  totalEmissiveRadiance = t2.rgb * lmU0.w * vLmInfo.y * (0.55 + 0.6 * core) * mix(lmU0.y, 1.0, uLmNight) * uLmGlow;
}
}
`;

const uber = extendUber(withAtlas({ id: 'fullerton-body', pars: PARS, code: BODY, vertexPars: 'flat varying vec2 fbK;', // Distant panes lie on their walls: pull them toward the eye along the view ray so they never fight for depth.
  vertex: 'fbK = lmInfo.yz; if (lmInfo.y > 60000.0) { vec3 toEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - transformed; float dist = length(toEye); transformed += toEye / max(dist, 1e-3) * min(dist * 0.002, 2.5); }', vertexStatic: true, uniforms: { fbA: { value: A }, fbB: { value: B }, fbC: { value: C } } }));

export const S = (spec: SurfaceSpec): Surface => {
  return surface({ variation: 0, grime: 0, seed: 1, ...spec, uber });
};

export interface Ext { skin?: keyof typeof SKIN; weather?: number; gain?: number; rough?: number; metal?: number; wet?: number; scan?: ScanId; strength?: number; extra?: number[]; bake?: BakeSurface | false }
export const ext = (color: number, o: Ext = {}) => S({
  color, roughness: o.rough ?? 0.8, metalness: o.metal ?? 0, wet: o.wet ?? 1, scan: o.scan, scanStrength: o.strength ?? 0.6, bake: o.bake,
  params: [1, SKIN[o.skin ?? 'plain'], o.weather ?? 0.8, o.gain ?? 1, ...(o.extra ?? [])],
});

export const glass = (o: { hall?: boolean; curtains?: number; share: number; gain: number; reflect?: number; spill?: number; frame?: number; day?: number; color?: number }) => S({
  color: o.color ?? 0x5c666c, color2: o.frame ?? 0xd6d2c8, wet: 0, bake: { density: 0, emit: { color: 0xffb070, intensity: o.gain * o.share * 0.4 } },
  params: [2, o.curtains ?? 1, o.share, o.gain, o.hall ? 1 : 0, o.reflect ?? 0.55, o.spill ?? 0.4, o.day ?? 1],
});
export const inside = (color: number, o: { skin?: number; day?: number; gain?: number; rough?: number; metal?: number; scan?: ScanId } = {}) => S({
  color, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0, wet: 0, scan: o.scan, bake: false, params: [3, o.day ?? 0.5, o.skin ?? 0, o.gain ?? 1],
});
export const lamp = (color: number, glow: number, k: number, day = 0) => S({ color, color2: glow, roughness: 0.35, bake: { density: 0, opacity: 0 }, params: [4, day, 0, k] });
