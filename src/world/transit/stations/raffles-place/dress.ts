/** Shader finishes, artwork texture and first-generation door leaves. */
import * as THREE from 'three';
import { INDOOR_PLACES, addIndoorSpace, type IndoorLook } from '../../../../render/lighting/indoor';
import { toGeometry } from '../../kit/material';
import type { Dressing, FinishHint } from '../../runtime/dress';
import { STATION_LOOK } from '../../runtime/indoor';
import { canvasTexture } from '../../runtime/texture';
import type { Frame } from '../../walk';
import { paintArt } from './art';
import { Q } from './finish';
import { doorLeaf } from './fittings';
import { ESC_W } from './kit';
import { C1, DT, DZ, FX, GATE_Z, GLOWS, GX, HALF, MN, MS, MX, NZ, RUN_C, RUN_T, SE, SHOPS, SW, SZ, WEST, spill } from './layout';
import { B1, B2, B3, B4, LAND, PAV, PAVS, PLINTH, RUN_IN, SLOPE, pavZ } from './site';

const f = (v: number) => v.toFixed(2);
/** Worn landings: [x, z, level y, half width]. */
const LANDINGS: [number, number, number, number][] = [
  ...[-FX, FX].flatMap((x): [number, number, number, number][] => [[x, NZ + 2, B3, 0.8], [x, SZ - 2, B3, 0.8], [x, NZ - RUN_T - 2, B4, 0.8], [x, SZ + RUN_T + 2, B4, 0.8], [x, DZ + 2, B4, 0.8], [x, DT - 2, B2, 0.8]]),
  [0, NZ + 2, B3, 1.8], [0, SZ - 2, B3, 1.8], [0, NZ - RUN_C - 2, B2, 1.8], [0, SZ + RUN_C + 2, B2, 1.8], [MX, MN + 2, B2, 3.4], [MX, MS - 2, B2, 3.4],
];

const v3 = (c: readonly number[]) => `vec3(${c.map(f).join(', ')})`;
const rgb = (h: string) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
/** Lit fronts along the mall: [side, z, half width, light, fascia]. */
const FRONTS: [number, number, number, readonly number[], readonly number[]][] = [
  ...SHOPS.map((s): [number, number, number, readonly number[], readonly number[]] => [s.side, s.z, 3.1, spill(s), rgb(s.bg === '#f4f4f0' ? s.fg : s.bg)]),
  ...GLOWS.map(([sd, z, c]): [number, number, number, readonly number[], readonly number[]] => [sd, z, 0.4, c.map((v) => v * 0.9), c]),
];
const MC = (SW + SE) / 2;

const head = /* glsl */ `
vec2 rpDx; vec2 rpDy;
float rpLine(float d, float w, float fw) { return (1.0 - smoothstep(w - fw, w + fw, abs(d))) * clamp(w * 2.0 / max(fw, 1e-4), 0.0, 1.0); }
float rpBand(float x, float a, float b, float fw) { return smoothstep(a - fw, a + fw, x) * (1.0 - smoothstep(b - fw, b + fw, x)); }
float rpJoint(vec2 q, vec2 s, float w, vec2 fw) { vec2 e = abs(fract(q / s + 0.5) - 0.5) * s; return max(rpLine(e.x, w, fw.x), rpLine(e.y, w, fw.y)); }
vec4 rpMac(vec2 q, float s) { return trMacro(q / s, rpDx / s, rpDy / s); }
vec4 rpWear(vec2 q, float s) { return trWear(q / s, rpDx / s, rpDy / s); }
// Relative luminance of a scan at a chosen scale.
vec3 rpScan(int id, vec2 q, float s, vec3 seed, float k) { return max(1.0 + (trScan(id, q * s, rpDx * s, rpDy * s, seed, true, 0.0).rel - 1.0) * k, vec3(0.3)); }
// Granite grain that survives at a distance: flecks over a fine crystal.
vec3 rpGrain(vec2 q, vec3 h, float k) {
  float a = textureGrad(uAlb, vec3(q / 0.9 + h.xy, 2.0), rpDx / 0.9, rpDy / 0.9).r / 0.6;
  float b = textureGrad(uAlb, vec3(q / 1.5 + h.yz, 1.0), rpDx / 1.5, rpDy / 1.5).r / 0.6;
  return rpScan(TS_GRANITE, q, 0.8, h, 0.8 * k) * max(1.0 + ((a - 1.0) * 1.3 + (b - 1.0) * 1.0) * k, 0.4);
}
// Stepped blocks of plain red tiles in the central band, on a 0.3 m module.
float rpBlocks(float x, float z, float fw) {
  float ax = abs(x), m = mod(z, 6.0);
  float b = rpBand(ax, 0.9, 1.5, fw) * rpBand(m, 0.6, 1.8, fw);
  b = max(b, rpBand(ax, 0.3, 0.9, fw) * rpBand(m, 1.2, 1.8, fw));
  b = max(b, rpBand(ax, 1.2, 1.8, fw) * rpBand(m, 3.0, 3.9, fw));
  b = max(b, rpBand(ax, 0.9, 1.2, fw) * rpBand(m, 3.6, 4.2, fw));
  b = max(b, rpBand(ax, -1.0, 0.45, fw) * rpBand(m, 2.7, 3.6, fw));
  b = max(b, rpBand(ax, -1.0, 0.3, fw) * rpBand(m, 4.8, 5.7, fw));
  return b;
}
float rpSpot(vec2 p, vec2 c, vec2 r) { vec2 d = abs(p - c) / r; return 1.0 - smoothstep(0.4, 1.2, length(d)); }
// Where feet polish and scuff the stone: platform edges, gate lines and landings.
float rpTraffic(vec3 P) {
  float t = 0.0;
  if (P.y < -14.0) t = rpBand(abs(P.x), 5.6, 7.7, 0.6) * 0.8 + rpBand(abs(P.x), -1.0, 1.2, 0.8) * 0.3;
  else {
    float g = 0.0;
    ${GATE_Z.map((z) => `g = max(g, rpBand(P.z, ${f(z - 4.5)}, ${f(z + 4.5)}, 0.8));`).join(' ')}
    t = g * rpBand(P.x, ${f(GX - 2.6)}, ${f(GX + 2.6)}, 1.0);
  }
  ${LANDINGS.map(([x, z, y, w]) => `if (abs(P.y - ${f(y)}) < 0.2 && abs(P.z - ${f(z)}) < 3.5) t = max(t, rpSpot(P.xz, vec2(${f(x)}, ${f(z)}), vec2(${f(w + 0.4)}, 2.6)));`).join('\n  ')}
  return t;
}
// View direction in station axes.
vec3 rpView(vec3 W) { vec3 v = normalize(cameraPosition - W); return vec3(v.x * uAxis.x - v.z * uAxis.y, v.y, v.x * uAxis.y + v.z * uAxis.x); }
// Light thrown by the shopfronts on one side of the mall at z.
vec3 rpFront(float side, float z, float y, float soft) {
  vec3 c = vec3(0.0);
  ${FRONTS.map(([sd, z, w, l, a]) => `if (side == ${f(sd)} && abs(z - ${f(z)}) < ${f(w + 4)}) { float k = rpBand(z, ${f(z - w)}, ${f(z + w)}, soft); c += k * mix(${v3(l)}, ${v3(a)} * 1.2, smoothstep(2.3, 2.9, y)); }`).join('\n  ')}
  return c;
}
// Coloured light pooling on the floor and ceiling beside those fronts.
vec3 rpSpill(vec2 P) {
  vec3 c = vec3(0.0);
  ${FRONTS.map(([sd, z, w, l]) => `{ float d = abs(P.x - ${f(sd < 0 ? SW : SE)}); if (abs(P.y - ${f(z)}) < ${f(w + 2.5)} && d < 4.0) c += ${v3(l)} * rpBand(P.y, ${f(z - w)}, ${f(z + w)}, 1.2) * exp(-d * 0.8); }`).join('\n  ')}
  return c;
}
// A fan of strap leaves rooted at (0.5, 0.35).
float rpFan(vec2 q, float seed, out float sh) {
  vec2 d = (q - vec2(0.5, 0.35)) * 2.0; sh = 0.0; float cov = 0.0;
  for (int i = 0; i < 26; i++) {
    vec3 h = trHash3(vec2(float(i), seed));
    float a = mix(-0.9, 4.04, (float(i) + h.x) / 26.0);
    vec2 dir = vec2(cos(a), sin(a));
    float L = (0.62 + 0.3 * h.y) * (a < 0.0 || a > 3.14 ? 0.75 : 1.0);
    float t = dot(d, dir) / L;
    if (t < 0.0 || t > 1.0) continue;
    float o = dot(d, vec2(-dir.y, dir.x)) + dir.x * t * t * 0.3;
    float w = 0.036 * (1.0 - t * t * 0.95) + 0.004;
    if (abs(o) < w) { cov = 1.0; sh = (0.5 + 0.8 * t) * (0.75 + 0.5 * h.z) * (o > 0.0 ? 1.1 : 0.9); }
  }
  return cov;
}
// A cluster of small leaves on a card; returns coverage and writes shade.
float rpLeaves(vec2 q, float n, float seed, out float sh, out float id) {
  float best = 0.0; sh = 0.0; id = 0.0;
  vec2 g = q * n, c = floor(g);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 k = c + vec2(float(i), float(j)); vec3 h = trHash3(k + seed);
    vec2 ctr = k + 0.2 + 0.6 * h.xy;
    vec2 cc = ctr / n - 0.5;
    if (dot(cc, cc) > 0.17) continue;
    float a = h.z * 6.283; vec2 d = vec2(cos(a), sin(a));
    vec2 l = g - ctr; l = vec2(dot(l, d), dot(l, vec2(-d.y, d.x)));
    float L = 0.75 + 0.35 * h.x, t = l.x / L;
    float w = 0.42 * (1.0 - t * t) * (1.0 - 0.25 * t);
    if (abs(t) < 1.0 && abs(l.y) < w) { best = 1.0; sh = 0.75 + 0.35 * (t * 0.5 + 0.5) + 0.12 * sign(l.y) - 0.15 * (1.0 - smoothstep(0.0, 0.05, abs(l.y))); id = h.y; }
  }
  return best;
}
`;

const patterns = /* glsl */ `
rpDx = tdx; rpDy = tdy;
if (pat >= 64) {
  vec2 q = vTUv; vec2 fw = max(fwidth(q), vec2(0.0008)); float f1 = max(fw.x, fw.y);
  vec3 base = vTCol.rgb;
  vec3 an = abs(tGn); vec2 Mq = an.y >= an.x && an.y >= an.z ? vTPos.xz : an.x > an.z ? vTPos.zy : vTPos.xy;
  vec2 Mx = an.y >= an.x && an.y >= an.z ? tDp1.xz : an.x > an.z ? tDp1.zy : tDp1.xy, My = an.y >= an.x && an.y >= an.z ? tDp2.xz : an.x > an.z ? tDp2.zy : tDp2.xy;
  if (pat == ${Q.platFloor} || pat == ${Q.hallFloor}) {
    rpDx = Mx; rpDy = My;
    vec2 P2 = vTPos.xz; float x = P2.x, z = P2.y;
    float band = 0.0, stripe = 0.0, cx = 0.0;
    if (pat == ${Q.platFloor}) {
      float ax = abs(x);
      band = rpBand(ax, -1.0, 1.95, f1);
      stripe = max(rpBand(ax, 4.2, 4.35, f1), rpBand(ax, 4.95, 5.1, f1));
      stripe = max(stripe, rpLine(mod(z, 12.0) - 6.0, 0.075, f1) * step(ax, 5.1));
    } else {
      cx = x < -13.5 ? -22.5 : -8.6;
      float ax = abs(x - cx);
      band = rpBand(ax, -1.0, 1.8, f1);
      if (x < -13.5) band *= rpBand(z, -22.0, -14.0, f1) + rpBand(z, 16.0, 24.0, f1);
      stripe = max(rpBand(x, -16.6, -16.45, f1), rpBand(x, -15.85, -15.7, f1));
      stripe = max(stripe, rpBand(x, -11.4, -11.25, f1));
      stripe = max(stripe, rpLine(mod(z + 2.0, 12.0) - 6.0, 0.075, f1) * step(x, -4.5));
    }
    vec3 h = trHash3(floor(P2 / 0.6));
    vec3 c = base * rpGrain(P2, h, 0.75);
    if (band > 0.0) {
      vec3 rc = vec3(0.27, 0.175, 0.135) * rpGrain(P2, h.zxy, 1.5);
      float bl = rpBlocks(x - cx, z, f1);
      vec3 pc = vec3(0.25, 0.105, 0.075) * (0.94 + 0.12 * tH(floor(P2 / 0.3)));
      pc *= 1.0 - 0.2 * rpJoint(P2, vec2(0.3), 0.0025, fw);
      c = mix(c, mix(rc, pc, bl), band);
    }
    c = mix(c, vec3(0.18, 0.085, 0.07), stripe);
    float j = rpJoint(P2, vec2(0.6), 0.0025, fw);
    tAlb = c * (1.0 - 0.22 * j);
    vec4 mac = rpMac(P2, 5.0), w = rpWear(P2, 1.9);
    float tr = clamp(rpTraffic(vTPos) * (0.8 + mac.r * 1.2), 0.0, 1.0);
    tAlb *= 1.0 - tr * (0.06 + w.g * 0.25);
    tR = clamp(tR + tr * 0.08 + w.b * 0.05 * tr + j * 0.25, 0.05, 1.0);
    tBump = (h.xy - 0.5) * 0.012;
  } else if (pat == ${Q.red}) {
    vec3 h = trHash3(floor(q / vec2(1.2, 0.75)));
    rpDx = Mx; rpDy = My;
    tAlb = base * rpGrain(Mq * 1.5, h, 0.85) * (1.0 - 0.22 * rpJoint(q, vec2(1.2, 0.75), 0.0025, fw));
  } else if (pat == ${Q.enamel}) {
    vec2 s = vec2(1.2, 1.2); vec2 g2 = q / s; vec3 h = trHash3(floor(g2));
    float j = rpJoint(q, s, 0.004, fw);
    // Each pressed sheet bows slightly, which bends its reflection.
    vec2 l = fract(g2) - 0.5;
    vec4 mac = rpMac(q + h.xy * 7.0, 2.4);
    tAlb = base * (0.975 + 0.05 * h.x) * (1.0 + mac.r * 0.05) * (1.0 - 0.32 * j); tCav = 1.0 - 0.2 * j;
    tR += (h.z - 0.5) * 0.06;
    tBump = (h.xy - 0.5) * 0.04 + l * (h.z - 0.3) * 0.12 + mac.ra * 0.08;
  } else if (pat == ${Q.ceil}) {
    rpDx = Mx; rpDy = My;
    vec2 s = vec2(0.6, 1.2); vec2 P2 = vTPos.xz; vec3 h = trHash3(floor(P2 / s));
    float j = rpJoint(P2, s, 0.004, fw);
    vec2 l = fract(P2 / s) - 0.5;
    tAlb = base * (0.95 + 0.1 * h.x) * vec3(1.0 + (h.y - 0.5) * 0.04, 1.0, 1.0 - (h.y - 0.5) * 0.04) * (1.0 - 0.3 * j); tCav = 1.0 - 0.2 * j;
    tR += (h.z - 0.5) * 0.14;
    tBump = (h.xy - 0.5) * 0.1 + l * 0.06;
  } else if (pat == ${Q.mallCeil}) {
    // Smooth metal panels either side of a pale perforated strip down the middle of the spine.
    vec2 P2 = vTPos.xz; vec2 G2 = vec2(P2.x - ${f(MC)} + 0.6, P2.y); vec2 s = vec2(1.2, 1.8);
    vec3 h = trHash3(floor(G2 / s));
    float j = rpJoint(G2, s, 0.004, fw);
    float inSpine = step(abs(P2.x - ${f(MC)}), 3.8);
    float mid = inSpine * rpBand(P2.x - ${f(MC)}, -0.6, 0.6, f1);
    float rim = inSpine * rpLine(abs(P2.x - ${f(MC)}) - 0.6, 0.03, f1);
    vec2 pp = abs(fract(P2 / 0.025) - 0.5);
    float dots = mix(0.55 + 0.55 * smoothstep(0.18, 0.32, length(pp)), 0.92, clamp(f1 / 0.012, 0.0, 1.0));
    // Reflection of the corridor: the floor, then the shopfronts on either wall.
    vec3 V = rpView(vTW);
    vec2 l = fract(G2 / s) - 0.5;
    vec3 R = reflect(-V, normalize(vec3((h.x - 0.5) * 0.025 + l.x * 0.02, -1.0, (h.y - 0.5) * 0.025 + l.y * 0.02)));
    float ry = max(-R.y, 0.04), tf = 3.3 / ry;
    float side = R.x < 0.0 ? -1.0 : 1.0;
    float tw = (side < 0.0 ? P2.x - ${f(SW)} : ${f(SE)} - P2.x) / max(abs(R.x), 0.02);
    float soft = 0.5 + min(tf, tw) * 0.08;
    float wz = P2.y + R.z * tw, wy = 3.3 - ry * tw;
    vec2 hit = P2 + R.xz * tf;
    vec3 floorC = vec3(0.5, 0.5, 0.5) * (0.85 + 0.3 * smoothstep(0.2, 1.0, sin(hit.y * 0.87))) + rpSpill(hit) * 0.45;
    vec3 fr = rpFront(side, wz, wy, soft);
    float lit = clamp(max(fr.r, max(fr.g, fr.b)), 0.0, 1.0);
    vec3 wallC = mix(vec3(0.28, 0.28, 0.29), fr * (0.7 + 0.2 * sin(wz * 1.3 + wy * 2.0)), lit);
    // Brighter pools where the floor mirrors the lamps.
    float pool = exp(-pow(abs(fract(hit.y / 7.2 + 0.3) - 0.5) * 5.0, 2.0)) * exp(-pow((abs(hit.x - ${f(MC)}) - 1.6) * 1.2, 2.0));
    vec3 refl = mix(floorC + pool * 0.6, wallC, smoothstep(-soft, soft, wy));
    refl = mix(vec3(0.55), refl, inSpine);
    float graze = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.0);
    vec3 metal = base * mix(vec3(0.55), refl * 1.6, 0.5 + 0.3 * graze) * (0.95 + 0.1 * h.z);
    metal += rpSpill(P2) * 0.12;
    tAlb = mix(metal, base * 1.05 * dots, mid) * (1.0 - 0.4 * j) * (1.0 - 0.5 * rim);
    tE = mix(0.08 + 0.14 * graze, 0.05, mid);
    tM = mix(tM, 0.0, mid); tR = mix(tR, 0.6, mid);
  } else if (pat == ${Q.slot}) {
    // Linear slot diffuser; uv.x across 0..1, uv.y along in metres.
    float e = abs(q.x - 0.5) * 2.0;
    float bar = rpBand(e, 0.0, 0.12, fw.x * 2.0) + rpBand(e, 0.42, 0.54, fw.x * 2.0) + smoothstep(0.82, 0.86, e);
    bar = mix(clamp(bar, 0.0, 1.0), 0.4, clamp(fw.x * 6.0, 0.0, 1.0));
    tAlb = base * mix(0.06, 1.0, bar); tCav = mix(0.3, 1.0, bar);
  } else if (pat == ${Q.lamp}) {
    float e = abs(q.x - 0.5) * 2.0;
    tAlb *= mix(1.1, 0.6, smoothstep(0.5, 1.0, e)) * (1.0 - 0.7 * rpLine(abs(fract(q.y / 1.2 + 0.5) - 0.5) * 1.2, 0.01, f1));
  } else if (pat == ${Q.troffer}) {
    vec2 g2 = q / 0.15; vec2 e = abs(fract(g2) - 0.5);
    float lod = clamp(f1 / 0.08, 0.0, 1.0);
    float fin = max(smoothstep(0.36, 0.46, e.x), smoothstep(0.36, 0.46, e.y));
    float tube = 0.75 + 0.5 * (1.0 - 2.0 * e.x);
    float v = mix(tube * (1.0 - 0.75 * fin), 0.72, lod);
    float seg = rpLine(abs(fract(q.y / 1.5 + 0.5) - 0.5) * 1.5, 0.02, f1);
    tAlb *= v * (1.0 - 0.8 * seg);
  } else if (pat == ${Q.mallFloor}) {
    rpDx = Mx; rpDy = My;
    // Plain pale porcelain with scattered black inlays one and a half tiles long.
    vec2 P2 = vTPos.xz; vec2 cell = floor(P2 / 0.6); vec3 h = trHash3(cell);
    vec2 blk = floor(P2 / vec2(1.8, 3.0)); vec3 k = trHash3(blk + 7.0); vec2 o = P2 - blk * vec2(1.8, 3.0);
    float inlay = k.x < 0.3 ? rpBand(o.x, 0.6 + floor(k.y * 2.0) * 0.6 - 0.05, 0.7 + floor(k.y * 2.0) * 0.6 - 0.05, f1) * rpBand(o.y, 0.6, 1.8, f1)
      : k.x < 0.55 ? rpBand(o.y, 1.2 + floor(k.z * 2.0) * 0.6 - 0.05, 1.3 + floor(k.z * 2.0) * 0.6 - 0.05, f1) * rpBand(o.x, 0.3, 1.5, f1) : 0.0;
    float grain = textureGrad(uAlb, vec3(P2 / 1.3 + h.xy, 2.0), Mx / 1.3, My / 1.3).r / 0.6;
    vec3 c = base * (0.97 + 0.06 * h.z) * (1.0 + (grain - 1.0) * 0.25);
    c *= 1.0 + rpSpill(P2) * 0.35;
    c = mix(c, vec3(0.05, 0.05, 0.055), inlay);
    float j = rpJoint(P2, vec2(0.6), 0.0025, fw);
    tAlb = c * (1.0 - 0.25 * j); tR += j * 0.25;
  } else if (pat == ${Q.steel}) {
    // Brushed sheet with a faint grain and thin seams.
    float gr = trMacro(vec2(q.x * 3.0, q.y * 0.08), tdx * vec2(3.0, 0.08), tdy * vec2(3.0, 0.08)).g;
    float j = rpLine(abs(fract(q.x / 1.5 + 0.5) - 0.5) * 1.5, 0.003, fw.x);
    float h = tH(vec2(floor(q.x / 1.5), 3.0));
    tAlb = base * (1.0 + gr * 0.12) * (0.96 + 0.08 * h) * (1.0 - 0.4 * j);
    tBump = vec2(h - 0.5, 0.0) * 0.03;
  } else if (pat == ${Q.truss} || pat == ${Q.soffit}) {
    // Escalator cladding: broad panels, each bowed a little, carrying a soft uneven sheen of the hall.
    float u = vTPos.z / 1.4; vec3 h = trHash3(vec2(floor(u), floor(vTPos.x / 2.75 + 0.5)));
    float j = rpLine(abs(fract(u + 0.5) - 0.5) * 1.4, 0.004, f1);
    if (pat == ${Q.soffit}) j = max(j, rpLine(abs(fract((vTPos.x + 0.05) / 1.6 + 0.5) - 0.5) * 1.6, 0.004, f1));
    vec3 V = rpView(vTW);
    float bow = (fract(u) - 0.5) * 0.08 + (h.x - 0.5) * 0.06;
    vec3 R = reflect(-V, normalize(tGn + vec3((h.y - 0.5) * 0.06, bow * 0.5, bow)));
    vec2 hit = vTPos.xz + R.xz * 6.0;
    float sheen = 0.5 + 0.32 * sin(hit.y * 0.6 + hit.x * 0.3 + vTPos.y * 0.5) + 0.18 * sin(hit.y * 1.5 - vTPos.y * 0.9 + vTPos.x);
    float band = smoothstep(0.55, 1.0, sheen);
    float gr = trMacro(vec2(vTPos.z * 0.05, vTPos.y * 4.0 + vTPos.x * 4.0), vec2(f1 * 0.05, f1 * 4.0), vec2(f1 * 0.05, f1 * 4.0)).g;
    float v = (0.62 + 0.6 * sheen) * (0.95 + 0.1 * h.z) * (1.0 + gr * 0.1);
    tAlb = base * v * mix(vec3(1.03, 1.0, 0.95), vec3(1.1, 1.0, 0.86), band) * (1.0 - 0.5 * j);
    tE = 0.02 + 0.12 * band;
    tBump = vec2(bow, (h.y - 0.5) * 0.1) * 0.6;
  } else if (pat == ${Q.ribbed}) {
    // Vertically fluted stainless fascia.
    float u = vTPos.z / 0.075, a = fract(u), lod = clamp(f1 / 0.04, 0.0, 1.0);
    float s = sin(a * 6.283);
    float panel = tH(vec2(floor(vTPos.z / 1.9), 7.0));
    tAlb = base * (1.0 + s * 0.08 * (1.0 - lod)) * (0.95 + 0.1 * panel);
    tCav = 1.0 - 0.12 * smoothstep(0.6, 1.0, -s) * (1.0 - lod);
    tBump = vec2(cos(a * 6.283) * 0.3 * (1.0 - lod), (panel - 0.5) * 0.04);
  } else if (pat == ${Q.mark}) {
    rpDx = Mx; rpDy = My;
    vec4 w = rpWear(vTPos.xz, 1.3), mac = rpMac(vTPos.xz, 3.0);
    tAlb = base * (0.85 + mac.b * 0.5) * (1.0 - w.g * 0.5);
  } else if (pat == ${Q.goods}) {
    // Stocked shelf: runs of identical packs, each with a label and a shaded side.
    float row = floor(q.y), v = fract(q.y);
    float grp = floor(q.x / 0.5); vec3 G3 = trHash3(vec2(grp, row));
    float pw = 0.07 + 0.1 * G3.x; float u = q.x / pw, id = floor(u), a = fract(u);
    float ht = 0.16 + 0.11 * G3.y;
    int pick = int(G3.z * 8.0);
    vec3 c = pick == 0 ? vec3(0.6, 0.06, 0.05) : pick == 1 ? vec3(0.8, 0.78, 0.74) : pick == 2 ? vec3(0.06, 0.2, 0.55) : pick == 3 ? vec3(0.85, 0.5, 0.06)
      : pick == 4 ? vec3(0.1, 0.38, 0.16) : pick == 5 ? vec3(0.08, 0.08, 0.09) : pick == 6 ? vec3(0.75, 0.3, 0.4) : vec3(0.45, 0.3, 0.18);
    float t = v / ht;
    c = mix(c, pick == 1 ? vec3(0.7, 0.15, 0.1) : vec3(0.85), rpBand(t, 0.3, 0.6, 0.02) * rpBand(a, 0.15, 0.85, 0.03) * 0.85);
    c *= 0.55 + 0.55 * sin(a * 3.1416) + 0.1 * tH(vec2(id, row));
    float bottle = step(0.6, G3.x) * step(0.72, t);
    float on = step(v, ht) * rpBand(a, 0.05 + bottle * 0.27, 0.95 - bottle * 0.27, 0.03) * step(0.08, tH(vec2(id, row + 3.0)));
    on = mix(on, 0.7, clamp(f1 / 0.05, 0.0, 1.0));
    tAlb = mix(vec3(0.16), c * base * 0.85, on) * (1.0 - 0.4 * smoothstep(0.12, 0.3, v)); tE *= 0.5 + 0.5 * on;
  } else if (pat == ${Q.leaf}) {
    float k = tE * 10.0; tE = 0.0;
    float d = abs(q.x - 0.5) * 2.0;
    float rib = 1.0 - smoothstep(0.0, 0.06, d);
    float vv = (q.y * 14.0 - d * 3.0 - d * d * 1.5);
    float vein = (1.0 - smoothstep(0.0, 0.25, abs(fract(vv) - 0.5))) * (1.0 - clamp(f1 * 20.0, 0.0, 1.0));
    float n = trMacro(q * vec2(0.4, 1.0) + vTPos.xz, tdx, tdy).b;
    vec3 c = base * mix(0.45, 1.1, smoothstep(0.0, 0.7, q.y)) * (1.0 + n * 0.6);
    if (k > 1.5) c = mix(c, vec3(0.42, 0.48, 0.3), (1.0 - smoothstep(0.15, 0.75, d + n)) * (0.35 + 0.4 * vein));
    else if (k > 0.5) c = mix(c, vec3(0.45, 0.5, 0.12), vein * 0.35 * (1.0 - d * 0.6));
    else c *= 1.0 + vein * 0.12;
    tAlb = c * (1.0 + 0.25 * rib) * (1.0 - 0.15 * smoothstep(0.85, 1.0, d)); tCav = mix(0.5, 1.0, q.y);
    tBump = vec2((q.x - 0.5) * 0.6, vein * 0.15);
  } else if (pat == ${Q.spray}) {
    float sh, id; float seed = floor(vTCol.r * 255.0) * 0.37;
    float cov = rpLeaves(q, 8.0, seed, sh, id);
    if (f1 > 0.06) { cov = step(length(q - 0.5), 0.42); sh = 0.9; id = 0.5; }
    if (cov < 0.5) discard;
    tAlb = base * sh * mix(vec3(0.8, 0.95, 0.8), vec3(1.25, 1.15, 0.8), id); tCav = 0.6 + 0.4 * length(q - 0.5) * 2.0;
  } else if (pat == ${Q.frond}) {
    float sh; float cov = rpFan(q, floor(vTCol.g * 400.0), sh);
    if (f1 > 0.05) { vec2 d = (q - vec2(0.5, 0.35)) * 2.0; cov = step(length(d), 0.6) * step(-0.4, d.y); sh = 0.8; }
    if (cov < 0.5) discard;
    tAlb = base * sh; tCav = 0.6 + 0.4 * sh;
  } else if (pat == ${Q.strap}) {
    float d = abs(q.x - 0.5) * 2.0;
    tAlb = base * mix(0.5, 1.2, q.y) * (1.0 + 0.2 * (1.0 - smoothstep(0.0, 0.2, d))); tCav = mix(0.6, 1.0, q.y);
  } else if (pat == ${Q.hedge}) {
    // Shadowed foliage deep inside a bed.
    float sh, id; float cov = rpLeaves(fract((vTPos.xz + vTPos.y) * 0.9) * 0.6 + 0.2, 10.0, 3.0, sh, id);
    tAlb = base * (0.6 + cov * sh * 0.8); tCav = 0.5;
  } else if (pat == ${Q.art} || pat == ${Q.print}) {
#ifdef RP_ART
    tAlb = base * textureGrad(uRpArt, q, tdx, tdy).rgb;
#endif
    if (pat == ${Q.art}) {
      // Fired enamel panels, each catching the light a little differently.
      rpDx = Mx; rpDy = My;
      vec3 h = trHash3(floor(Mq / vec2(1.4, 1.25)));
      tAlb *= 0.96 + 0.08 * h.x; tBump = (h.yz - 0.5) * 0.05;
    }
  } else if (pat == ${Q.vent}) {
    float r = max(abs(q.x), abs(q.y));
    float s = smoothstep(0.35, 0.65, abs(fract(r * 4.0) - 0.5) * 2.0);
    float diag = 1.0 - smoothstep(0.02, 0.06, abs(abs(q.x) - abs(q.y)));
    s = max(s, max(diag, step(0.88, r)));
    tAlb = base * mix(0.18, 1.0, s); tCav = mix(0.4, 1.0, s);
  } else if (pat == ${Q.mallWall}) {
    // Polished stone slabs with pale horizontal bands.
    vec2 s = vec2(1.2, 0.6); vec3 h = trHash3(floor(q / s));
    float y = vTPos.y - ${f(B1)};
    float pale = rpBand(mod(y, 0.6), 0.0, 0.1, f1) * step(0.5, y);
    vec3 c = base * (0.94 + 0.12 * h.x) * rpScan(TS_GRANITE, q, 1.0, h, 0.5);
    c = mix(c, vec3(0.55, 0.53, 0.5), pale * 0.6);
    tAlb = c * (1.0 - 0.25 * rpJoint(q, s, 0.003, fw));
  } else if (pat == ${Q.polish}) {
    // Polished black granite mirroring the warm light of the passage.
    vec2 s = vec2(1.2, 0.9); vec3 h = trHash3(floor(Mq / s));
    vec3 V = rpView(vTW); vec3 R = reflect(-V, normalize(tGn + vec3(h.x - 0.5, h.y - 0.5, h.z - 0.5) * 0.02));
    float streak = smoothstep(0.75, 1.0, sin((Mq.x + R.x * 3.0 + R.z * 3.0) * 3.5)) * smoothstep(-0.1, 0.4, R.y);
    float graze = pow(1.0 - clamp(abs(dot(V, tGn)), 0.0, 1.0), 3.0);
    tAlb = base + vec3(1.0, 0.78, 0.5) * (0.01 + 0.05 * graze + 0.16 * streak);
    tAlb *= 1.0 - 0.5 * rpJoint(Mq, s, 0.003, fw);
    tE = 0.3;
  } else if (pat == ${Q.clad}) {
    // Coarse speckled granite of the exit portals.
    rpDx = Mx; rpDy = My;
    vec2 s = vec2(1.0, 0.8); vec3 h = trHash3(floor(Mq / s));
    vec3 g = rpGrain(Mq * 0.6, h, 1.3);
    tAlb = base * g * (0.92 + 0.16 * h.x) * (1.0 - 0.35 * rpJoint(Mq, s, 0.003, fw));
  } else if (pat == ${Q.wood}) {
    float id = floor(q.x / 0.15); vec3 h = trHash3(vec2(id, 1.0));
    tAlb = base * rpScan(TS_WOOD, q, 1.0, h, 0.8) * (0.85 + 0.3 * h.x);
  } else if (pat == ${Q.bronze}) {
    // Smooth cast metal: only the faintest patina.
    vec4 mac = trMacro((vTPos.xz + vTPos.y * 0.6) / 3.0, vec2(0.01), vec2(0.01));
    tAlb = base * (1.0 + mac.r * 0.15); tR += mac.b * 0.08;
  } else if (pat == ${Q.plinth}) {
    // Fluted stone drum.
    float u = q.x / 0.07, a = fract(u), lod = clamp(f1 / 0.04, 0.0, 1.0);
    float h = tH(vec2(floor(u), floor(q.y / 0.5 + tH(vec2(floor(u), 1.0)))));
    tAlb = base * (0.75 + 0.4 * sin(a * 3.1416) * (1.0 - lod) + 0.25 * lod) * (0.85 + 0.3 * h);
    tBump = vec2((a - 0.5) * 0.8 * (1.0 - lod), 0.0);
  } else if (pat == ${Q.plaster}) {
    rpDx = Mx; rpDy = My;
    vec4 mac = rpMac(Mq, 6.0);
    float c = 1.0 + mac.r * 0.04;
    if (an.y < 0.5) c *= 1.0 - 0.06 * (1.0 - smoothstep(0.0, 0.6, vTPos.y));
    tAlb = base * c;
  } else if (pat == ${Q.grass}) {
    rpDx = Mx; rpDy = My;
    vec2 P2 = vTPos.xz;
    vec4 mac = rpMac(P2, 11.0), m2 = rpMac(P2.yx, 2.3), w = rpWear(P2, 0.7), w2 = rpWear(P2.yx, 0.23);
    TScan s = trScan(TS_FLOOR, P2 * 1.6, Mx * 1.6, My * 1.6, vec3(0.2), true, 0.0);
    float dry = smoothstep(0.05, 0.35, mac.r + m2.b * 0.6);
    vec3 c = mix(base * vec3(0.88, 1.0, 0.88), base * vec3(1.25, 1.08, 0.85), dry * 0.7);
    c *= 1.0 + mac.a * 0.22 + m2.r * 0.18;
    float ga = textureGrad(uAlb, vec3(P2 / 0.7, 2.0), Mx / 0.7, My / 0.7).r / 0.6;
    c *= max(1.0 + (ga - 1.0) * 2.0, 0.4) * mix(vec3(1.0), s.rel, 0.6) * (0.8 + 0.4 * w.a) * (0.8 + 0.4 * w2.a);
    // Faint mowing stripes.
    c *= 1.0 + 0.05 * sin(P2.x * 4.0);
    tAlb = c; tBump = s.tilt * 2.5; tCav = 0.75 + 0.25 * w.a;
  } else if (pat == ${Q.pave}) {
    vec2 s = vec2(0.9, 0.6); vec2 g2 = q; g2.x += mod(floor(q.y / s.y), 2.0) * 0.45; vec3 h = trHash3(floor(g2 / s));
    float j = rpJoint(g2, s, 0.005, fw);
    tAlb = base * (0.93 + 0.14 * h.x) * rpScan(TS_GRANITE, q, 1.2, h, 0.5) * (1.0 - 0.35 * j); tCav = 1.0 - 0.3 * j;
  }
}
`;

const finishes: Record<number, FinishHint> = {
  [Q.platFloor]: { kind: 'granite', detail: 0.25, cell: [0.6, 0.6], space: 'pos' },
  [Q.hallFloor]: { kind: 'granite', detail: 0.25, cell: [0.6, 0.6], space: 'pos' },
  [Q.mallFloor]: { kind: 'granite', detail: 0.08, wear: 0.15, cell: [0.6, 0.6], space: 'pos' },
  [Q.red]: { kind: 'granite', detail: 0.2, cell: [1.2, 0.75] },
  [Q.enamel]: { kind: 'paint', detail: 0.4, wear: 0.25, cell: [1.2, 1.2] },
  [Q.ceil]: { kind: 'alu', detail: 0.6, cell: [0.6, 1.2], space: 'pos' },
  [Q.mallCeil]: { kind: 'none' },
  [Q.steel]: { kind: 'steel', detail: 0.5 },
  [Q.soffit]: { kind: 'steel', detail: 0.2, wear: 0.1 },
  [Q.truss]: { kind: 'steel', detail: 0.2, wear: 0.1 },
  [Q.ribbed]: { kind: 'steel', detail: 0.3 },
  [Q.mallWall]: { kind: 'granite', detail: 0.15, wear: 0.15, cell: [1.2, 0.6] },
  [Q.clad]: { kind: 'granite', detail: 0.3, cell: [1.0, 0.8], space: 'pos' },
  [Q.wood]: { kind: 'wood', detail: 0.4 },
  [Q.plaster]: { kind: 'plaster', detail: 0.3, wear: 0.1 },
  [Q.pave]: { kind: 'granite', detail: 0.25, wear: 0.15, cell: [0.9, 0.6], stagger: 0.5 },
  [Q.bronze]: { kind: 'none' }, [Q.plinth]: { kind: 'none' }, [Q.polish]: { kind: 'none' }, [Q.strap]: { kind: 'none' },
  [Q.mark]: { kind: 'none' },
  [Q.art]: { kind: 'none' }, [Q.print]: { kind: 'none' }, [Q.goods]: { kind: 'none' },
  [Q.leaf]: { kind: 'none' }, [Q.spray]: { kind: 'none' }, [Q.frond]: { kind: 'none' }, [Q.hedge]: { kind: 'none' }, [Q.grass]: { kind: 'none' },
  [Q.vent]: { kind: 'none' }, [Q.slot]: { kind: 'none' },
};


/**
 * The flight heads stand on the raised plinth, above the stock portal plane. Give each portal the silhouette of
 * that part of the shaft so the escalator heads show from the porch.
 */
function raisePortals(parent: THREE.Object3D, chunk: (n: string) => THREE.Object3D) {
  const undo: (() => void)[] = [];
  const portals = parent.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh && (c.material as THREE.Material).type === 'ShaderMaterial');
  for (const m of portals) {
    const old = m.geometry; old.computeBoundingBox();
    const bb = old.boundingBox!, y0 = bb.min.y, p = PAVS.find((q) => (q.front > 0) === (bb.min.z > 0))!;
    const src = chunk('shaft' + p.id).children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh && !(c instanceof THREE.InstancedMesh));
    if (!src) continue;
    const pos = src.geometry.getAttribute('position'), idx = src.geometry.getIndex()!, out: number[] = [];
    const tri = (...v: number[][]) => { for (const q of v) out.push(q[0], q[1], q[2]); };
    const quad = (x0: number, x1: number, za: number, ya: number, zb: number, yb: number) => {
      if (za > zb) [za, ya, zb, yb] = [zb, yb, za, ya];
      tri([x0, ya, za], [x0, yb, zb], [x1, yb, zb], [x0, ya, za], [x1, yb, zb], [x1, ya, za]);
    };
    quad(bb.min.x, bb.max.x, bb.min.z, y0, bb.max.z, y0);
    for (let i = 0; i < idx.count; i += 3) {
      const v = [0, 1, 2].map((k) => { const j = idx.getX(i + k); return [pos.getX(j), pos.getY(j), pos.getZ(j)]; });
      if (v.some((q) => q[1] > y0)) tri(...v);
    }
    // cover for the moving steps
    for (const s of [-1, 1]) {
      const x = p.x + s * (1.5 + ESC_W / 2), d = (PLINTH - y0) / SLOPE;
      quad(x - 0.5, x + 0.5, pavZ(p, PAV.top - 1.3), PLINTH + 0.03, pavZ(p, PAV.top), PLINTH + 0.03);
      quad(x - 0.5, x + 0.5, pavZ(p, PAV.top), PLINTH + 0.03, pavZ(p, PAV.top + d), y0 + 0.03);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.computeBoundingSphere();
    m.geometry = g;
    // The mall is not part of the shaft chunk; stand in for it while the portal draws.
    const x1 = p.x - PAV.shaft, za = pavZ(p, PAV.top + RUN_IN), zb = pavZ(p, LAND);
    const back = new THREE.Mesh(new THREE.BoxGeometry(x1 - SW, C1 - B1, Math.abs(zb - za)).translate((x1 + SW) / 2, (B1 + C1) / 2, (za + zb) / 2), new THREE.MeshBasicMaterial({ color: 0x4a4844, side: THREE.BackSide }));
    back.visible = false; chunk('shaft' + p.id).add(back); back.updateMatrixWorld(true);
    const draw = m.onBeforeRender;
    m.onBeforeRender = function (...a) { back.visible = true; draw.apply(this, a); back.visible = false; };
    undo.push(() => { m.onBeforeRender = draw; back.removeFromParent(); back.geometry.dispose(); back.material.dispose(); g.dispose(); old.dispose(); });
  }
  return () => undo.forEach((u) => u());
}

const LOOK: Partial<IndoorLook> = { ...INDOOR_PLACES['raffles-place'], ...STATION_LOOK['raffles-place'] };
/** Camera response per level, fitted to photographs of each. */
const LEVEL_LOOKS: [number, Partial<IndoorLook>][] = [
  [B1 - 0.3, { ...LOOK, key: 0.148, lift: 0, white: [-0.3, 2.8], balance: 0.7, balanceLimit: 0.25, saturation: 1.2, shadows: [0.85, 1.05] }],
  [B2 - 0.3, { ...LOOK, key: 0.165, lift: -0.15, white: [0.7, 2.5], saturation: 1.2 }],
  [B3 - 0.3, { ...LOOK, key: 0.185, lift: -0.15, white: [0.3, 3.2], saturation: 1.25, tame: 0.2 }],
  [-Infinity, { ...LOOK, key: 0.19, lift: -0.1, white: [0.0, 4.0], saturation: 1.3 }],
];
/** Sits above the runtime's single station look and below its train cabins. */
function levelLooks(frame: Frame) {
  const l = { x: 0, y: 0, z: 0 };
  const space = addIndoorSpace({
    kind: 'station', priority: 0.5, look: LOOK,
    contains(p) {
      frame.toLocal(p, l);
      if (l.y > -2.5 || l.y < B4 - 2 || l.x < WEST - 8 || l.x > 14 || Math.abs(l.z) > HALF + 4) return 0;
      space.look = LEVEL_LOOKS.find(([y]) => l.y > y)![1];
      return 1;
    },
  });
  return () => space.release();
}

const art: THREE.IUniform<THREE.Texture | null> = { value: null };
export const dressing: Dressing = {
  id: 'raffles-place', head: '#define RP_ART\nuniform sampler2D uRpArt;\n' + head, patterns, finishes, uniforms: { uRpArt: art },
  attach({ parent, chunk, frame }) {
    const lower = raisePortals(parent, chunk), unlook = levelLooks(frame);
    const tex = canvasTexture(paintArt());
    art.value = tex;
    // Swap the stock door leaves for the stainless first-generation pattern.
    const L = doorLeaf(), geos = [toGeometry(L.o), toGeometry(L.g)];
    const leaves = chunk('core').children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh && (c.material as THREE.Material).name.startsWith('transit-'));
    const glass = leaves.find((m) => (m.material as THREE.Material).name === 'transit-glass');
    const swapped: [THREE.InstancedMesh, THREE.BufferGeometry][] = [];
    for (const m of leaves) {
      if (!glass || m.count !== glass.count) continue;
      const bb = m.geometry.boundingBox;
      if (m !== glass && (!bb || Math.abs(bb.max.y - 2.25) > 0.05 || bb.max.x > 0.1)) continue;
      swapped.push([m, m.geometry]); m.geometry = geos[m === glass ? 1 : 0];
    }
    return { dispose() { lower(); unlook(); for (const [m, g] of swapped) m.geometry = g; for (const g of geos) g.dispose(); tex.dispose(); if (art.value === tex) art.value = null; } };
  },
};
export const dressingExterior: Dressing = { id: 'raffles-place-ext', head, patterns, finishes };
