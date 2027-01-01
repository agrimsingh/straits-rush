import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared';
import { pbrGlsl, pbrUniforms } from '../../../../render/materials/pbr';
import { fallbackFront, WING_END, type Front } from './front';
import * as L from './layout';
import { CP } from './patterns';
import { SITE } from './site';

const f = (n: number) => n.toFixed(3);

const { HALL } = L;
const PW = HALL.x1 - HALL.x0, PD = HALL.z1 - HALL.z0;

export interface Blob { x: number; z: number; hw: number; hd: number; k?: number }

/** Level 2 light map: r tube light, g stall spill, b floor visibility, a daylight. */
export function* planMap(blobs: Blob[]): Generator<void, THREE.DataTexture> {
  const nx = 256, nz = 240, n = nx * nz, ch = [0, 1, 2, 3].map(() => new Float32Array(n));
  ch[2].fill(1);
  const X = (i: number) => HALL.x0 + ((i + 0.5) / nx) * PW, Z = (j: number) => HALL.z0 + ((j + 0.5) / nz) * PD;
  const each = (x0: number, z0: number, x1: number, z1: number, fn: (k: number, x: number, z: number) => void) => {
    const i0 = Math.max(0, Math.floor(((x0 - HALL.x0) / PW) * nx)), i1 = Math.min(nx - 1, Math.ceil(((x1 - HALL.x0) / PW) * nx));
    const j0 = Math.max(0, Math.floor(((z0 - HALL.z0) / PD) * nz)), j1 = Math.min(nz - 1, Math.ceil(((z1 - HALL.z0) / PD) * nz));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * nx + i, X(i), Z(j));
  };
  const boxD = (x: number, z: number, b: L.Box) => Math.hypot(Math.max(b.x0 - x, x - b.x1, 0), Math.max(b.z0 - z, z - b.z1, 0));
  let c = 0;
  // The last two light the passages beyond the west edge.
  for (const [tx, tz, ax] of [...L.TUBES, [26.2, 19.6, false], [26.2, 31.7, false]] as [number, number, boolean][]) {
    const gain = 0.55 + 0.8 * L.hash(tx * 3 + tz);
    each(tx - 5, tz - 5, tx + 5, tz + 5, (k, x, z) => {
      const dx = Math.max(0, Math.abs(x - tx) - (ax ? 0.5 : 0)), dz = Math.max(0, Math.abs(z - tz) - (ax ? 0 : 0.5)), d2 = dx * dx + dz * dz;
      ch[0][k] += ((gain * 0.9) / (1 + d2 / 1.3)) * Math.max(0, 1 - d2 / 25);
    });
    if (++c % 2 === 0) yield;
  }
  for (const s of L.stalls) {
    if (!s.open) continue;
    each(s.x - 6, s.z - 6, s.x + 6, s.z + 6, (k, x, z) => {
      const o = (z - s.z) * s.fz + (x - s.x) * s.fx; if (o < -0.3) return;
      const side = Math.max(0, Math.abs((x - s.x) * s.fz + (z - s.z) * s.fx) - 1.1);
      ch[1][k] += Math.exp(-Math.max(0, o) / 1.7) * Math.exp(-side * side * 1.5) * 0.9;
    });
    if (++c % 4 === 0) yield;
  }
  yield;
  const solids = [...L.BLOCKS, L.TOILET];
  for (let j = 0; j < nz; j++) {
    if (j % 4 === 3) yield;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = X(i), z = Z(j);
      let d = Math.min(x - HALL.x0, (z > 16.6 && z < 22.6) || (z > 29.2 && z < 34.2) ? 9 : HALL.x1 - x, z - HALL.z0, HALL.z1 - z);
      for (const b of solids) d = Math.min(d, boxD(x, z, b));
      ch[2][k] = 0.22 + 0.78 * (1 - Math.exp(-d / 0.8));
      ch[3][k] = 0.1;
    }
  }
  const all: Blob[] = [...blobs];
  for (const [x, z] of L.COLS) all.push({ x, z, hw: L.COL, hd: L.COL });
  for (const t of L.tables) { all.push({ x: t.x, z: t.z, hw: t.hw * 0.6, hd: t.hd * 0.6, k: 0.4 }); for (const [x, z] of t.seats) all.push({ x, z, hw: 0.08, hd: 0.08, k: 0.35 }); }
  // Counters shade the floor along each stall front.
  for (const s of L.stalls) if (s.open) all.push({ x: s.x + s.fx * 0.1, z: s.z + s.fz * 0.1, hw: s.fx ? 0.15 : s.w / 2 - 0.2, hd: s.fx ? s.w / 2 - 0.2 : 0.15, k: 0.5 });
  for (const b of all) {
    const R = 0.7;
    each(b.x - b.hw - R, b.z - b.hd - R, b.x + b.hw + R, b.z + b.hd + R, (k, x, z) => {
      const d = Math.hypot(Math.max(0, Math.abs(x - b.x) - b.hw), Math.max(0, Math.abs(z - b.z) - b.hd));
      ch[2][k] *= 1 - (b.k ?? 0.55) * Math.exp(-d / 0.22);
    });
    if (++c % 40 === 0) yield;
  }
  const out = new Uint8Array(n * 4);
  for (let k = 0; k < n; k++) for (let q = 0; q < 4; q++) out[k * 4 + q] = Math.max(0, Math.min(255, ch[q][k] * (q === 0 ? 127 : 255)));
  const t = new THREE.DataTexture(out, nx, nz);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** Nearest batten of the level 2 grid, for per-fitting light on the upper tiers. */
const GRID = /* glsl */ `
vec4 fitting(vec2 p, vec2 o) {
  if (p.x > 4.6) {
    float row = p.y < 13.4 ? ${f(L.AISLES[0].line)} : p.y < 25.8 ? ${f(L.AISLES[1].line)} : ${f(L.AISLES[2].line)};
    vec2 two = p.y < 25.8 ? vec2(row - 1.5, row + 1.5) : vec2(row - 1.9, row + 0.6);
    float z = mod(step(0.5 * (two.x + two.y), p.y) + o.y, 2.0) > 0.5 ? two.y : two.x;
    float x = 5.6 + 2.6 * clamp(floor((p.x - 5.6) / 2.6 + 0.5) + o.x, 0.0, 6.0);
    return p.y < 25.8 ? vec4(x, z, 0.55, 0.0) : vec4(x, z, 0.0, 0.55);
  }
  float z = 3.0 + 2.8 * clamp(floor((p.y - 3.0) / 2.8 + 0.5) + o.y, 0.0, 9.0);
  float i = p.x < -7.6 ? 0.0 : p.x < -3.4 ? 1.0 : p.x < 0.4 ? 2.0 : 3.0;
  i = clamp(i + o.x, 0.0, 3.0);
  return vec4(i < 0.5 ? -10.0 : i < 1.5 ? -5.2 : i < 2.5 ? -1.6 : 2.4, z, 0.0, 0.55);
}
vec3 toFitting(vec3 p, vec4 F) { vec2 q = clamp(p.xz, F.xy - F.zw, F.xy + F.zw); return vec3(q.x, ${f(L.L2 + L.TUBE)}, q.y) - p; }
`;

const PARS = /* glsl */ `
varying vec4 vSurf; varying vec4 vLight; varying vec2 vTx; varying vec3 vLp; varying vec3 vLn;
uniform sampler2D tPlan;
uniform sampler2D tPhoto;
uniform vec4 uK; // x lamp gain, y daylight, z exposure compensation, w stall gain
uniform vec3 uDay;
uniform vec4 uDoor; // x0, x1, threshold z
uniform vec2 uLobby; // x0, x1
uniform vec3 uLink; // x0, x1, z0
float cH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cN(vec2 p) { vec2 i = floor(p), c = fract(p); c = c * c * (3.0 - 2.0 * c);
  return mix(mix(cH(i), cH(i + vec2(1, 0)), c.x), mix(cH(i + vec2(0, 1)), cH(i + vec2(1, 1)), c.x), c.y); }
float cF(vec2 p) { return cN(p) * 0.5 + cN(p * 2.07 + 7.1) * 0.3 + cN(p * 4.3 + 3.3) * 0.2; }
float lum(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }
vec3 cBump(vec3 v, vec3 n, float h, float fd) {
  vec3 px = dFdx(v), py = dFdy(v); float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(py, n), r2 = cross(n, px); float det = dot(px, r1) * fd;
  return normalize(max(abs(det), 1e-12) * n - sign(det) * (hx * r1 + hy * r2));
}
vec4 plan(vec2 p) { return textureLod(tPlan, (p - vec2(${f(HALL.x0)}, ${f(HALL.z0)})) / vec2(${f(PW)}, ${f(PD)}), 0.0); }
const float HC = ${Math.cos(SITE.heading).toFixed(6)}, HS = ${Math.sin(SITE.heading).toFixed(6)};
vec3 toLocal(vec3 w) { return vec3(w.x * HC - w.z * HS, w.y, w.x * HS + w.z * HC); }
vec3 toWorld(vec3 l) { return vec3(l.x * HC + l.z * HS, l.y, -l.x * HS + l.z * HC); }
`;

const SURF = /* glsl */ `
int pat = int(vSurf.w * 31.875 + 0.5);
float R = vSurf.x, M = vSurf.y, E = vSurf.z * 7.97;
vec3 alb = diffuseColor.rgb; float hgt = 0.0; float occ = 1.0;
vec2 tx = vTx, gx = dFdx(tx), gy = dFdy(tx); float fw = max(length(gx), length(gy)) + 1e-5;
float fade = 1.0 - smoothstep(0.004, 0.03, fw);
vec3 lp = vLp, ln = normalize(vLn);
bool inWell = lp.x > ${f(L.WELL.x0 - 0.15)} && lp.x < ${f(L.WELL.x1 + 0.15)} && lp.z > ${f(L.ESC.z0)} && lp.z < ${f(L.TOP + 0.02)};
bool stairwell = inWell && lp.x < ${f(L.STAIR.x1 + 0.4)} && lp.z < ${f(L.STAIR_END - 0.01)} && lp.y < ${f(L.L2 + 1.3)};
bool upper = !stairwell && (lp.y > ${f(L.L2 - 0.05)} || (inWell && lp.z > ${f(L.WELL.z0)} && lp.y > ${f(L.SOFFIT - 0.3)}));
float hy = upper ? lp.y - ${f(L.L2)} : lp.y;
if (inWell && !upper) hy = max(lp.y - clamp((lp.z - 6.0) * 0.55, 0.0, ${f(L.L2)}), 0.0);
float heel = smoothstep(0.0, 0.5, hy);
vec3 V = toLocal(transpose(mat3(viewMatrix)) * normalize(vViewPosition));
vec3 emitAdd = vec3(0.0);
float keep = -1.0;
#ifndef CC_SIGN
// Metre coordinates in the surface plane.
vec3 T, B; vec2 m = pbrFrame(lp, ln, T, B);
vec3 lpx = dFdx(lp), lpy = dFdy(lp);
vec2 mx = vec2(dot(lpx, T), dot(lpx, B)), my = vec2(dot(lpy, T), dot(lpy, B));
// Curved bands carry unwrapped coordinates (UNWRAPPED in geo.ts).
if (tx.x > 500.0) { m = vec2(tx.x - 1000.0, tx.y); mx = gx; my = gy; }
vec2 tilt = vec2(0.0);
if (pat == ${CP.photo}) {
  // Generated photographs carry their own shading; M sets how much of it is kept.
  alb *= textureGrad(tPhoto, tx, gx, gy).rgb;
  keep = M; M = 0.0;
} else {
vec4 mac = mix(vec4(0.5), pbrMacro(m / 11.0, mx / 11.0, my / 11.0), pbrReady());
vec4 mac2 = mix(vec4(0.5), pbrMacro(m / 2.3 + 0.37, mx / 2.3, my / 2.3), pbrReady());
#define SCAN(id, k, ks) { PbrSample s = pbrSample(id, m * (k), mx * (k), my * (k)); alb *= mix(vec3(1.0), clamp(s.rel, 0.4, 1.8), ks); R += s.dRough * (ks); tilt += s.normal * (ks); occ *= mix(1.0, s.ao, ks); }
float vert = 1.0 - smoothstep(0.5, 0.8, abs(ln.y));
// Scuffs at trolley and hand height.
float hand = smoothstep(0.7, 0.95, hy) * (1.0 - smoothstep(1.3, 1.6, hy)) * vert;
float kick = (1.0 - smoothstep(0.05, 0.45 + mac2.b * 0.3, hy)) * vert;
if (pat == ${CP.floor}) {
  float sz = 0.3; vec2 g = m / sz, id = floor(g), lc = fract(g), c = abs(lc - 0.5);
  float e = (0.5 - max(c.x, c.y)) * sz, aa = max(fw * 0.7, 0.0008);
  float grout = (1.0 - smoothstep(0.002 - aa, 0.0032 + aa, e)) * mix(1.0, 0.35, smoothstep(0.01, 0.07, fw));
  vec3 h3 = pbrHash3(mod(id, 499.0) + 3.0);
  PbrSample s = pbrSampleCell(PBR_GRANITE_HONED, lc, vec2(sz), id, mx, my);
  vec4 P = upper ? plan(lp.xz) : vec4(0.5, 0.0, 1.0, 0.0);
  // Traffic polishes and greys the walking lines; edges collect a little grime.
  float traffic = smoothstep(0.75, 0.98, P.b) * (0.6 + 0.8 * mac.r);
  float edge = 1.0 - smoothstep(0.45, 0.85, P.b);
  // Pale blue tiles scattered through the green zone; a blue key border on the ground floor.
  bool gz = upper && lp.x > 6.0 && lp.z > 28.8;
  vec2 cell = abs(mod(id, 14.0) - 6.5);
  float band = gz ? step(0.72, h3.z) : upper ? 0.0 : step(abs(max(cell.x, cell.y) - 4.5), 0.1);
  alb = mix(alb, alb * (gz ? vec3(0.8, 0.92, 1.0) : vec3(0.62, 0.74, 0.9)), band * 0.8);
  alb *= (0.94 + 0.1 * h3.x) * mix(vec3(1.0), vec3(lum(s.rel)), 0.3) * (0.9 + 0.18 * mac.a) * (1.0 - 0.06 * traffic);
  alb *= mix(vec3(1.0), vec3(0.82, 0.79, 0.74), edge * (0.5 + mac2.b));
  alb = mix(alb, alb * vec3(0.5, 0.48, 0.45), grout * 0.8);
  R = mix(0.66 - 0.08 * traffic + 0.1 * (h3.y - 0.5) + s.dRough * 1.5 + (mac2.r - 0.5) * 0.25 + edge * 0.2, 0.9, grout);
  tilt = (h3.yz - 0.5) * 0.012 * fade + s.normal * 0.3;
  // Slightly eased tile edges.
  vec2 bev = (1.0 - smoothstep(0.0, 0.008, 0.5 * sz - c * sz)) * sign(lc - 0.5);
  tilt += bev * 0.25 * fade;
  vec3 rr; vec2 du = pbrScatter(m, vec2(2.2), vec2(0.9), 0.35, 7.0, rr);
  pbrApplyDecal(pbrDecal(rr.y < 0.5 ? PBRD_SCUFF : PBRD_STAIN, du, mx / 0.9, my / 0.9), 0.35, alb, R);
}
else if (pat == 2 || pat == 3 || pat == ${CP.key}) {
  vec2 sz = pat == 2 ? vec2(0.3) : vec2(0.2, 0.2);
  if (pat == ${CP.key}) {
    // Greek key laid in 0.2 m tiles between 0.4 and 1.2 m.
    vec2 q = floor(vec2(m.x, hy - 0.4) / 0.2); float i = mod(q.x, 6.0), j = q.y;
    float on = j < 0.5 ? 1.0 : j < 1.5 ? step(i, 0.5) + step(1.5, i) * step(i, 3.5) : j < 2.5 ? step(i, 0.5) + step(abs(i - 3.0), 0.5) : step(i, 3.5);
    alb = mix(alb, vec3(0.05, 0.25, 0.15), on);
  } vec2 g = m / sz, id = floor(g), lc = fract(g), c = abs(lc - 0.5);
  float e = min((0.5 - c.x) * sz.x, (0.5 - c.y) * sz.y), aa = max(fw * 0.7, 0.0008);
  float grout = (1.0 - smoothstep(0.0018 - aa, 0.003 + aa, e)) * mix(1.0, 0.3, smoothstep(0.008, 0.06, fw));
  vec3 h3 = pbrHash3(mod(id, 499.0) + 9.0);
  PbrSample s = pbrSampleCell(PBR_TILE, lc, sz, id, mx, my);
  alb *= (0.95 + 0.08 * h3.x) * mix(vec3(1.0), vec3(lum(s.rel)), 0.4) * (0.93 + 0.12 * mac.b);
  alb *= mix(vec3(1.0), vec3(0.8, 0.77, 0.72), kick * 0.8);
  alb = mix(alb, alb * 0.55, grout * 0.8);
  R = mix(max(R, 0.3) + (mac2.b - 0.5) * 0.3 + hand * 0.1 * mac2.r + s.dRough, 0.9, grout);
  tilt = (h3.yz - 0.5) * 0.03 * fade + (1.0 - smoothstep(0.0, 0.006, (0.5 - c) * sz)) * sign(lc - 0.5) * 0.3 * fade;
}
else if (pat == 5) {
  float c = 1.0 - smoothstep(0.012, 0.05, fw), ph = fract(m.y / 0.075);
  float w = smoothstep(0.0, 0.25, ph) * (1.0 - smoothstep(0.75, 1.0, ph));
  hgt = w * 0.004 * c;
  SCAN(PBR_PAINTED_METAL, 1.0, 0.7)
  alb *= (0.9 + 0.16 * mac.b) * (0.88 + 0.12 * mix(0.7, w, c)) * (1.0 - 0.18 * kick);
}
else if (pat == 6 || pat == ${CP.duct}) {
  bool d = pat == ${CP.duct};
  SCAN(d && M < 0.3 ? PBR_PAINTED_METAL : PBR_STEEL_BRUSHED, d ? 0.6 : 1.0, d ? 0.4 : 0.6)
  float smudge = smoothstep(0.45, 0.75, mac2.b * 0.6 + mac.r * 0.4);
  R += smudge * 0.15 + (mac2.a - 0.5) * 0.15;
  alb *= (0.92 + 0.14 * mac.a) * (1.0 - 0.15 * kick);
  if (d) {
    // Each duct section sits a little differently and is cross-broken.
    vec2 q = vec2(m.x / 1.5, m.y / 1.2); vec3 h3 = pbrHash3(floor(q) + 40.0); vec2 l = fract(q) - 0.5;
    tilt += (h3.xy - 0.5) * 0.06 + (abs(l.x) > abs(l.y) ? vec2(sign(l.x), 0.0) : vec2(0.0, sign(l.y))) * 0.03;
    alb *= 0.93 + 0.12 * h3.z;
    alb *= mix(vec3(1.0), vec3(0.9, 0.87, 0.82), smudge * 0.4);
  }
}
else if (pat == 8 || pat == ${CP.concrete}) {
  bool cc = pat == ${CP.concrete};
  SCAN(cc ? PBR_CONCRETE_WHITE : PBR_PLASTER, 1.0, cc ? 0.55 : 0.5)
  alb *= (0.92 + 0.14 * mac.r) * (0.96 + 0.08 * mac2.b);
  alb *= mix(vec3(1.0), vec3(0.84, 0.81, 0.76), clamp(kick * 0.7 + hand * mac2.r * 0.5, 0.0, 1.0));
  if (cc && ln.y < -0.5) {
    // Faint formwork seams on the slab.
    vec2 fm = abs(fract(m / vec2(2.4, 1.2)) - 0.5);
    alb *= (1.0 - 0.05 * smoothstep(0.49, 0.5, max(fm.x, fm.y))) * (0.97 + 0.06 * cH(floor(m / vec2(2.4, 1.2))));
  }
  if (vert > 0.5 && hy < 1.6) { vec3 rr; vec2 du = pbrScatter(m, vec2(3.0, 1.6), vec2(0.8, 0.5), 0.3, 3.0, rr); pbrApplyDecal(pbrDecal(PBRD_SCUFF, du, mx / 0.8, my / 0.5), 0.3, alb, R); }
}
else if (pat == 9) { float w = smoothstep(0.0, 0.3, fract(tx.y / 0.06)); alb *= 0.45 + 0.55 * w; hgt = w * 0.008 * fade; }
else if (pat == 7) { SCAN(PBR_TIMBER_GRAIN, 1.0, 1.0) }
else if (pat == ${CP.studs}) {
  // Tactile studs and grit strips.
  vec2 c = fract(m / 0.04) - 0.5; float k = 1.0 - smoothstep(0.006, 0.03, fw), s = (1.0 - smoothstep(0.22, 0.34, length(c))) * k;
  alb *= (0.92 + 0.15 * s + 0.15 * (cN(m * 200.0) - 0.5) * k) * (0.9 + 0.15 * mac2.b); hgt = s * 0.004;
}
else if (pat == ${CP.food}) {
  float n = cF(tx * 38.0 + lp.xz * 3.0), q = cN(tx * 260.0 + lp.x);
  alb *= 0.5 + 0.9 * n + 0.2 * (q - 0.5) * fade; R = 0.35 + 0.3 * n; hgt = n * 0.01 + q * 0.003;
}
else if (pat == ${CP.crate}) {
  vec2 c = abs(fract(tx / vec2(0.08, 0.06)) - 0.5); float hole = (1.0 - smoothstep(0.28, 0.34, max(c.x, c.y))) * (1.0 - smoothstep(0.01, 0.04, fw));
  alb *= (1.0 - 0.6 * hole) * (0.92 + 0.16 * mac2.b); hgt = -hole * 0.006;
}
else if (pat == ${CP.card}) { alb *= 0.88 + 0.2 * cF(tx * 8.0) + 0.06 * cN(tx * 90.0); }
else if (pat == ${CP.cloth} || pat == ${CP.print}) {
  if (pat == ${CP.print}) {
    vec2 q = tx * 14.0; float k = cH(floor(lp.xz * 4.0) + floor(diffuseColor.rg * 20.0));
    float pm = k < 0.4 ? step(0.5, fract(q.y * 0.5)) : k < 0.75 ? smoothstep(0.55, 0.6, cN(q * 0.9)) : step(0.5, fract(q.x * 0.6 + q.y * 0.6));
    alb = mix(alb, alb * 0.4 + vec3(0.22, 0.2, 0.17) * k, pm * 0.55);
  }
  SCAN(PBR_FABRIC, 1.0, 0.8)
  float fold = cN(vec2(m.x * 22.0, m.y * 2.5)); alb *= 0.82 + 0.32 * fold; hgt = fold * 0.01;
}
else if (pat == ${CP.gloss}) { R = max(R, 0.28) + (mac2.b - 0.5) * 0.2; alb *= 0.95 + 0.1 * mac2.r; }
else if (pat == ${CP.laminate}) {
  // Wiped laminate: mottled sheen, fine scratches, paler worn patches.
  SCAN(PBR_PAINT, 1.5, 0.6)
  float wipe = cF(m * 5.0), scr = smoothstep(0.93, 1.0, cN(vec2(m.x * 8.0, m.y * 300.0))) * fade;
  R = 0.38 + 0.25 * wipe + (mac2.a - 0.5) * 0.2 + scr * 0.2;
  alb *= 0.94 + 0.12 * wipe + scr * 0.15;
}
else if (pat == ${CP.paint}) { SCAN(PBR_PAINTED_METAL, 1.0, 0.8) alb *= 0.94 + 0.1 * mac2.r; }
else if (pat == ${CP.granite}) {
  SCAN(PBR_GRANITE_GRAIN, 1.0, 0.8)
  R += (mac2.r - 0.5) * 0.2; alb *= 0.92 + 0.14 * mac.b;
}
else if (pat == ${CP.grate}) { float g = mix(0.8, 0.55 + 0.45 * step(0.45, fract(tx.x / 0.02)), 1.0 - smoothstep(0.004, 0.015, fw)); alb *= g * (0.9 + 0.2 * mac2.b); R += (mac2.r - 0.5) * 0.2; }
else if (pat != 0) {
  SCAN(M > 0.3 ? PBR_STEEL_DARK : PBR_PAINT, 1.2, 0.6)
  alb *= (0.92 + 0.16 * mac2.b) * (0.85 + 0.15 * heel); R += (mac2.r - 0.5) * 0.2;
}
}
// Keep paint and plastics in a photographic range.
if (E < 0.01) alb = max(mix(vec3(lum(alb)), alb, 1.05), 0.0);
vec3 wnT = normalize(ln + T * tilt.x + B * tilt.y);
normal = normalize((viewMatrix * vec4(toWorld(wnT), 0.0)).xyz);
#else
alb *= 0.93 + 0.1 * cN(lp.xy * 1.7 + lp.z);
R = 0.5 + 0.2 * cN(lp.zy * 6.0);
#endif
diffuseColor.rgb = alb;
roughnessFactor = clamp(R, 0.06, 1.0); metalnessFactor = M;
#ifndef CC_SIGN
normal = cBump(-vViewPosition, normal, hgt, faceDirection);
#endif

bool outside = vLight.x > 0.5;
bool fixedL = vLight.z > 0.01;
float comp = uK.z;
float ao = vLight.y * occ;
vec3 irr = vec3(0.0);
float stallK = uK.w;
if (!outside) {
  vec3 sn = ln;
  #ifndef CC_SIGN
  sn = wnT;
  #endif
  vec3 warm = vec3(1.0, 0.9, 0.8), cool = vec3(0.99, 0.97, 0.98), bounce = vec3(1.0, 0.93, 0.87);
  // Undersides take warm bounce off the floor; tops take the fittings.
  float up = sn.y * 0.5 + 0.5;
  if (fixedL) {
    float dirK = 0.25 + 0.95 * up * up + 0.12 + 0.1 * sn.z;
    float low = 0.45 + 0.65 * smoothstep(0.0, 1.3, hy);
    irr = mix(warm, cool, vLight.w * 0.7) * vLight.z * 2.55 * dirK * 0.95 * low * stallK;
  } else if (upper) {
    vec2 sp = lp.xz + ln.xz * 0.4;
    vec4 P = plan(sp);
    // Lean the key light toward the brighter fittings nearby.
    vec2 gr = vec2(plan(sp + vec2(1.2, 0.0)).r - plan(sp - vec2(1.2, 0.0)).r, plan(sp + vec2(0.0, 1.2)).r - plan(sp - vec2(0.0, 1.2)).r);
    vec2 gs = vec2(plan(sp + vec2(0.8, 0.0)).g - plan(sp - vec2(0.8, 0.0)).g, plan(sp + vec2(0.0, 0.8)).g - plan(sp - vec2(0.0, 0.8)).g);
    float dy = ${f(L.TUBE)} - hy;
    vec3 Ld = normalize(vec3(gr.x * 3.0, clamp(dy, -1.0, 3.0) * 0.5 + 0.35, gr.y * 3.0));
    float above = smoothstep(${f(L.TUBE - 0.3)}, ${f(L.H)}, hy);
    float key = max(dot(sn, Ld), 0.0) * 1.25 + 0.1;
#ifdef CC_HIGH
    // Direct light from the four nearest battens.
    float acc = 0.0, wsum = 0.0;
    vec4 F0 = fitting(lp.xz, vec2(0.0));
    vec2 nb = sign(lp.xz - F0.xy + 1e-3);
    for (int i = 0; i < 4; i++) {
      vec3 dl = toFitting(lp, fitting(lp.xz, nb * vec2(float(i & 1), float(i >> 1))));
      float w = 1.0 / (0.6 + dot(dl, dl));
      acc += w * max(dot(sn, normalize(dl)), 0.0); wsum += w;
    }
    key = mix(key, acc / wsum * 1.25 + 0.08, 0.7);
#endif
    key = mix(key, 0.5 - 0.25 * max(-sn.y, 0.0), above);
    float tube = P.r * 2.0;
    float fall = 0.75 + 0.35 * smoothstep(0.0, 2.5, hy);
    vec3 Sd = normalize(vec3(gs.x * 4.0, 0.3, gs.y * 4.0));
    if (lp.z > 28.0 && lp.x > 6.0 && hy > 3.0) key += 0.25;
    float spill = P.g * (1.0 - smoothstep(2.8, 3.8, hy)) * (0.35 + 0.9 * max(dot(sn, Sd), 0.0));
    // Fill light around the stairwell and in the quieter second aisle.
    float fillK = max(1.0 - smoothstep(2.0, 9.0, length(max(abs(lp.xz - vec2(0.0, 10.0)) - vec2(4.0, 8.0), 0.0))), lp.x > 4.0 && lp.z > 16.0 && lp.z < 23.2 ? 0.8 : 0.0);
    float amb = 0.14 + 0.19 * min(tube, 1.2) + 0.45 * fillK;
    irr = (cool * tube * 1.3 * key * fall + bounce * amb * (1.15 - 0.5 * up)) * uK.x + warm * spill * 1.4 * stallK;
    vec3 Dd = normalize(vec3(-1.0, 0.5, -0.3));
    irr += uDay * vec3(1.0, 0.97, 0.92) * P.a * 1.3 * uK.y * (0.45 + 0.8 * max(dot(sn, Dd), 0.0));
    float fl = plan(lp.xz + ln.xz * 0.15).b;
#ifdef CC_HIGH
    // Wider soft occlusion gathered around the point.
    float wide = plan(lp.xz + vec2(0.9, 0.5)).b + plan(lp.xz + vec2(-0.9, -0.5)).b + plan(lp.xz + vec2(-0.5, 0.9)).b + plan(lp.xz + vec2(0.5, -0.9)).b;
    ao *= mix(0.7 + 0.3 * wide * 0.25, 1.0, smoothstep(0.5, 2.5, hy));
#endif
    ao *= mix(mix(fl, 1.0, fillK * 0.6), 1.0, smoothstep(0.0, 0.9, hy) * (abs(ln.y) > 0.7 && hy > 0.3 ? 1.0 : 0.85));
    if (lp.x > 6.0 && lp.z > 26.0) irr *= 0.9;
    else if (lp.x < -3.0) irr *= 1.12;
    ao *= 1.0 - (lp.z > 28.0 && lp.x > 6.0 ? 0.0 : 0.35) * smoothstep(${f(L.H - 1.0)}, ${f(L.H)}, hy);
    // Occlusion in the pockets between beams.
    if (hy > ${f(L.BEAM)}) {
      float bx = min(min(abs(lp.x + 6.6), abs(lp.x + 1.0)), min(abs(lp.x - 4.8), min(abs(lp.x - 12.8), abs(lp.x - 19.0))));
      float bz = abs(mod(lp.z - 5.0, 6.0) - 3.0);
      ao *= 0.6 + 0.4 * smoothstep(0.2, 1.3, min(bx, lp.z > 5.0 ? bz : 9.0) + (ln.y > -0.7 ? 0.5 : 0.0));
    }
    // Soffits of beams and the slab darken toward the walls.
    if (hy > 2.5) ao *= 0.85 + 0.15 * smoothstep(0.0, 2.0, min(min(lp.x - ${f(HALL.x0)}, ${f(HALL.x1)} - lp.x), min(lp.z - ${f(HALL.z0)}, ${f(HALL.z1)} - lp.z)));
  } else {
    vec2 cell = vec2(3.0, 2.6), q = (fract(lp.xz / cell + vec2(0.5, 0.0)) - 0.5) * cell;
    vec3 Ld = normalize(vec3(-q.x, max(3.3 - lp.y, 0.4), -q.y));
    float tube = 0.8 + 2.1 / (1.0 + dot(q, q) * 0.6);
    float key = (inWell ? 0.5 + 0.55 * up : lp.y > 3.2 ? 0.45 : max(dot(sn, Ld), 0.0) * 0.95 + 0.25);
    irr = (mix(warm, cool, 0.9) * tube * key + (inWell ? cool : bounce) * (inWell ? 1.2 : 0.3) * (1.15 - 0.5 * up)) * uK.x * (inWell ? 1.5 : 1.0);
    float door = exp(-max(lp.z - uDoor.z, 0.0) / 2.5) * exp(-max(max(uDoor.x - lp.x, lp.x - uDoor.y), 0.0) * 0.6);
    irr += uDay * door * 1.1 * uK.y;
    float wd = lp.z < uLink.z ? min(lp.x - uLobby.x, uLobby.y - lp.x) : lp.z < ${f(L.MARKET.z0)} ? min(lp.x - uLink.x, uLink.y - lp.x) : lp.x < ${f(L.MARKET.x0)} ? min(lp.x - uLobby.x, ${f(WING_END)} - lp.z) : min(min(${f(L.MARKET.x1)} - lp.x, lp.z < ${f(WING_END)} ? lp.x - min(uLobby.x, ${f(L.MARKET.x0)}) : lp.x - ${f(L.MARKET.x0)}), min(lp.x > uLink.y ? lp.z - ${f(L.MARKET.z0)} : 9.0, inWell ? 9.0 : min(${f(L.SIDE.z1)} - lp.z, lp.z > ${f(L.TOP)} ? lp.x - ${f(L.SIDE.x0)} : 9.0)));
    ao *= mix(0.5 + 0.5 * smoothstep(0.0, 1.2, wd), 1.0, smoothstep(0.0, 1.0, hy));
    ao *= 0.7 + 0.3 * smoothstep(0.0, 0.6, hy + step(0.7, ln.y));
    if (!inWell) ao *= 1.0 - 0.35 * smoothstep(3.6, ${f(L.SOFFIT)}, lp.y);
    // Contact shade around the foot of the stair and escalators.
    if (lp.y < 0.05) ao *= 0.5 + 0.5 * smoothstep(0.0, 0.8, length(max(vec2(abs(lp.x) - ${f(L.WELL.x1)}, max(${f(L.ESC.z0 + 0.4)} - lp.z, lp.z - ${f(L.TOP)})), 0.0)));
  }
}
if (keep >= 0.0) {
  // Photographs are lit more evenly than plain surfaces, so their baked shading is not doubled.
  float l0 = lum(irr * ao);
  float even = fixedL ? vLight.z * 2.55 * 0.62 * stallK * vLight.y : 0.95 * uK.x;
  irr = mix(irr * ao, (irr / max(lum(irr), 0.05)) * mix(l0, even, 0.75), keep);
  ao = 1.0;
}
totalEmissiveRadiance += (alb * E * 1.0 * (fixedL ? mix(0.15, 1.0, stallK) : 1.0) + emitAdd) * (outside ? mix(0.5, 1.0, srNight) * comp : comp);
srIndoorMix = outside ? 0.0 : 1.0;
srSkyVis = outside ? 0.7 : 0.0;
// A gentle camera-like curve: deeper shade, brighter pools under fittings.
vec3 li = irr * ao;
float ll = lum(li);
srLocalIrradiance = li * clamp(pow(max(ll, 0.02) / 0.8, stairwell ? 0.1 : 0.35), 0.55, 1.15) * 1.05 * comp;
srWetMask = 0.0; srPuddleMask = 0.0;
`;

const REFL = /* glsl */ `
#if defined(RE_IndirectSpecular)
if (!outside && material.roughness < 0.8) {
  vec3 wn = toLocal(transpose(mat3(viewMatrix)) * normal);
  vec3 r = reflect(-V, wn);
  float blur = 0.05 + material.roughness * 2.2;
  float base = upper ? ${f(L.L2)} : 0.0, ceil = upper ? ${f(L.TUBE)} : 3.4;
  vec3 lit = vec3(comp * uK.x);
  vec3 col;
  if (fixedL) {
    col = vec3(comp * stallK) * mix(vec3(0.1, 0.1, 0.1), vec3(0.48, 0.48, 0.5), smoothstep(-0.2, 0.15, r.y)) * (0.4 + 1.0 * cN(r.xz * 4.0 / (abs(r.y) + 0.6) + lp.xz * 0.5));
    col += comp * stallK * 1.4 * smoothstep(0.6, 0.9, r.y);
  } else if (r.y > 0.02) {
    float t = max(base + ceil - lp.y, 0.2) / r.y;
    vec2 h = lp.xz + r.xz * min(t, 30.0);
    vec2 q; float glow;
    if (upper) {
      vec4 P = plan(h);
      bool east = h.x > 5.0;
      q = east ? vec2(fract((h.x - 5.6) / 2.6 + 0.5) - 0.5, fract((h.y - 5.7) / 3.0 + 0.5) - 0.5) * vec2(2.6, 3.0)
               : vec2(fract((h.y - 3.0) / 2.8 + 0.5) - 0.5, fract((h.x + 10.0) / 4.2 + 0.5) - 0.5) * vec2(2.8, 4.2);
      glow = P.r * 2.0;
      col = lit * vec3(0.2, 0.19, 0.18) * (0.5 + glow * 0.6);
      col += comp * stallK * vec3(1.0, 0.85, 0.65) * P.g * 0.5;
      col += uDay * P.a * uK.y * 0.5 * comp;
    } else {
      q = (fract(h / vec2(3.0, 2.6) + vec2(0.5, 0.0)) - 0.5) * vec2(3.0, 2.6); glow = 1.0;
      col = lit * vec3(0.4, 0.39, 0.37);
    }
    vec2 e = max(abs(q) - vec2(0.6, 0.04), 0.0);
    float s = 0.03 + blur * 0.12 * (1.0 + t * 0.15);
    col += lit * vec3(1.0, 0.97, 0.92) * 1.2 * exp(-dot(e, e) / (s * s)) * clamp(0.12 / s, 0.15, 1.0) * min(glow * 1.5, 1.0);
    // Low angles pick up the stall fronts.
    float low = 1.0 - smoothstep(0.05, 0.3, r.y);
    float az2 = atan(r.z, r.x);
    col = mix(col, lit * mix(vec3(0.2, 0.19, 0.18), vec3(0.55, 0.47, 0.38), smoothstep(0.4, 0.8, cN(vec2(az2 * 5.0 + lp.x * 0.2, r.y * 8.0)))), low * 0.7);
  } else col = lit * vec3(0.26, 0.25, 0.23) * (upper ? 1.0 : 1.6);
#ifdef CC_HIGH
  if (upper && !fixedL) {
    vec3 dl = toFitting(lp, fitting(lp.xz + r.xz * min(max(${f(L.L2 + L.TUBE)} - lp.y, 0.2) / max(r.y, 0.1), 6.0), vec2(0.0)));
    float gl = pow(max(dot(r, normalize(dl)), 0.0), mix(300.0, 12.0, material.roughness));
    col += lit * vec3(1.0, 0.98, 0.95) * gl * 1.5 * (1.0 - material.roughness);
  }
#endif
  radiance = mix(radiance, col * ao, clamp(1.2 - material.roughness * 1.5, 0.0, 1.0));
}
#endif`;

export interface Shading { mat: THREE.MeshStandardMaterial; sign: THREE.MeshStandardMaterial; k: THREE.Vector4; day: THREE.Vector3 }

export function makeShading(atlas: THREE.Texture | null, plan: THREE.Texture, high = false, F: Front = fallbackFront(), photo: THREE.Texture | null = null): Shading {
  const k = new THREE.Vector4(1, 1, 1, 1), day = new THREE.Vector3(1, 1, 1);
  const u: Record<string, THREE.IUniform> = { uK: { value: k }, uDay: { value: day }, tPlan: { value: plan }, tPhoto: { value: photo }, uDoor: { value: new THREE.Vector4(F.gaps[0][0], F.gaps[F.gaps.length - 1][1], F.z, 0) }, uLobby: { value: new THREE.Vector2(F.v0, F.v1) }, uLink: { value: new THREE.Vector3(F.l0, F.l1, F.link) } };
  Object.assign(u, pbrUniforms);
  const make = (map: THREE.Texture | null) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 1, metalness: 0 });
    m.defines = { ...(m.defines ?? {}), SR_LOCAL_ENV: '', SR_NO_GI: '' };
    m.userData.pbr = 'own';
    return extendMaterial(m, {
      id: (map ? 'chinatown-sign' : 'chinatown-base') + (high ? '-high' : ''), uniforms: u, order: 50,
      apply(sh) {
        sh.vertexShader = 'attribute vec4 aSurf; attribute vec4 aLight; varying vec4 vSurf; varying vec4 vLight; varying vec2 vTx; varying vec3 vLp; varying vec3 vLn;\n' +
          inject(sh.vertexShader, 'begin_vertex', `vSurf = aSurf; vLight = aLight; vTx = uv; vLp = position; vLn = normal;
#ifdef USE_INSTANCING
vLp = (instanceMatrix * vec4(position, 1.0)).xyz; vLn = mat3(instanceMatrix) * normal;
#endif`);
        sh.fragmentShader = inject(sh.fragmentShader, 'common', (map ? '#define CC_SIGN\n' : pbrGlsl) + (high ? '#define CC_HIGH\n' + GRID : '') + PARS);
        sh.fragmentShader = inject(sh.fragmentShader, 'lights_physical_fragment', SURF, 'before');
        sh.fragmentShader = inject(sh.fragmentShader, 'lights_fragment_maps', `#if defined(RE_IndirectSpecular)\nradiance = outside ? radiance * srSkyVis : srLocalIrradiance * RECIPROCAL_PI;\n#endif\n${REFL}`);
      },
    });
  };
  return { mat: make(null), sign: make(atlas), k, day };
}
