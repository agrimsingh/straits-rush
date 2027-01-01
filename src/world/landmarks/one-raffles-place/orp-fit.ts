// Facade surfaces of One Raffles Place and Republic Plaza fitted to photographs: measured bays, storeys and colours,
// drawn from one atlas of licensed and generated imagery and lit by the scene.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { RCM_LIT, RCM_PARS, rcmCode } from './river-cluster-mat';
import { palette, type Facade, type Palette } from '../uob-plaza/shared-facade';

const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
blank.needsUpdate = true;

const uniforms = { uFitTex: { value: blank as THREE.Texture }, uFitOn: { value: 0 } };

let loading: Promise<void> | undefined;
/** Load the atlas once before the first build. Without it the drawn facades stay. */
export function loadFit(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/one-raffles-place/orp-fit.webp');
      if (!buf) return;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
      // A canvas crosses from the build worker and lets the kit block-compress the atlas.
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      img.close();
      const t = new THREE.CanvasTexture(c);
      t.name = 'orp-fit';
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = 8; t.needsUpdate = true;
      uniforms.uFitTex.value = t; uniforms.uFitOn.value = 1;
    } catch (e) { console.warn('orp-fit atlas unavailable', e); }
  })());
}

const AW = 1024, AH = 1152;
const R = (x: number, y: number, w: number, h: number) => `vec4(${(x / AW).toFixed(6)}, ${(y / AH).toFixed(6)}, ${(w / AW).toFixed(6)}, ${(h / AH).toFixed(6)})`;

/** Window grids of Tower 1 per face: [start, columns, pitch]. */
export const FIT_GRIDS: [number, number, number][] = [[12.8, 6, 2.95], [12.5, 6, 2.95], [14, 9, 2.9], [7.8, 7, 2.8], [10, 5, 2.8]];
const f1 = (v: number) => v.toFixed(2);

const PARS = /* glsl */`
uniform sampler2D uFitTex;
uniform float uFitOn;
const vec4 FT_T1 = ${R(8, 8, 384, 528)}, FT_T2 = ${R(408, 8, 384, 640)}, FT_RPS = ${R(808, 8, 128, 480)}, FT_RPP = ${R(808, 504, 128, 480)},
  FT_RPG = ${R(8, 664, 256, 480)}, FT_CLAD = ${R(280, 664, 320, 352)}, FT_RF = ${R(616, 1000, 400, 144)};
// Atlas colours are display-linear; Tower 1 aluminium sits at 0.575.
const vec3 FT_WALL = vec3(0.578, 0.578, 0.558);
// Daylight shaping: light on the aluminium measured at FT_PIVOT is shown at FT_TARGET, compressed by a gamma.
const float FT_PIVOT = 0.27, FT_TARGET = 0.35, FT_GAMMA = 0.6, FT_GGAMMA = 0.5;
// Night wash on the aluminium, lit window gain and density.
const float FT_WASH = 0.19, FT_WIN = 1.5, FT_DENS = 0.4;
float ftK = 0.0, ftGlass = 0.0, ftLift = 1.0;
vec3 ftDay = vec3(0.0), ftNight = vec3(0.0);
float ftL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// c in cells, n cells per tile; v up.
vec3 ftTile(vec4 r, vec2 c, vec2 n, vec2 w) {
  vec2 t = fract(vec2(c.x, -c.y) / n);
  vec2 d = min(w / n * r.zw, vec2(0.012));
  return textureGrad(uFitTex, r.xy + t * r.zw, vec2(d.x, 0.0), vec2(0.0, d.y)).rgb;
}
// Broad reflected sky and skyline, shared by neighbouring panes.
vec3 ftRefl(vec2 p, vec3 ray, vec2 fw) {
  vec2 uv = vec2(p.x / 160.0 + atan(ray.z, ray.x) * 0.7, 0.62 - p.y / 420.0 - ray.y * 0.4);
  uv = 1.0 - abs(1.0 - mod(uv, 2.0));
  vec2 d = min(fw / 160.0 * FT_RF.zw + 0.002, vec2(0.01));
  return clamp(textureGrad(uFitTex, FT_RF.xy + clamp(uv, 0.01, 0.99) * FT_RF.zw, vec2(d.x, 0.0), vec2(0.0, d.y)).rgb / 0.233, 0.4, 2.2);
}
// Lit offices in horizontal runs. c in cells; run length in cells; box = opening within the cell.
vec3 ftRuns(vec2 c, vec2 w, float run, float dens, vec4 box, float seed) {
  float row = floor(c.y);
  float rk = lmH(vec2(row, seed + 1.7));
  float zone = lmN(vec2(row / 6.0, seed));
  float p = dens * (0.3 + 1.6 * rk * rk + 0.2 * rk) * (0.6 + 0.8 * zone);
  float gx = c.x / run + lmH(vec2(row, seed + 5.1));
  vec2 gid = vec2(floor(gx), row + seed * 7.0);
  float on = step(lmH(gid + 0.31), p);
  float b = 0.55 + 0.6 * lmH(gid + 4.7);
  float tone = lmH(gid + 9.2);
  vec3 tint = mix(vec3(0.9, 1.02, 1.04), vec3(1.1, 0.98, 0.72), clamp(0.35 + (tone - 0.5) * 0.7, 0.0, 1.0));
  float cov = fCov(c.x, box.x, box.y, w.x) * fCov(c.y, box.z, box.w, w.y);
  // soften across run ends only as far as a pixel needs
  float e = fract(gx), ew = clamp(w.x / run, 0.01, 0.5);
  float edge = smoothstep(0.0, ew, e) * smoothstep(0.0, ew, 1.0 - e);
  float far = smoothstep(0.7, 1.6, w.y);
  vec3 near = tint * on * b * mix(1.0, edge, 0.5);
  vec3 avg = vec3(1.0, 0.95, 0.88) * dens * 0.6;
  return mix(near, avg, far) * cov * FT_WIN;
}
float ftLine(float d, float hw, float w) { w = max(w, 1e-3); return clamp((hw - abs(d)) / w + 0.5, 0.0, 1.0) * min(1.0, 2.0 * hw / w + 0.4); }
${RCM_PARS}`;

const POST = /* glsl */`
if (ftOn) {
  int kind = int(lmU0.x + 0.5);
  float x = vLmUv.x, y = vLmUv.y, px = max(fw.x, fw.y);
  vec3 ray = normalize(vLmWorld - cameraPosition);
  float sd = floor(lmH(vec2(side, 3.7)) * 24.0);
  bool night = uLmNight > 0.001;
  vec3 day = vec3(0.0), em = vec3(0.0);
  float gk = 0.0;
  if (kind == 7) {
    // projecting fins around the openings of Tower 1
    day = FT_WALL;
    if (night) em = vec3(0.95, 1.04, 0.893) * FT_WASH * (0.92 + 0.25 * exp(-max(vLmWorld.y, 0.0) / 90.0));
  } else if (kind <= 6) {
    // Tower 1: blocks of twelve storeys every 58 m
    float g0 = -200.0, ncol = 6.0, cw = 3.0, topY = 280.0;
    ${FIT_GRIDS.map(([g0, n, cw], i) => `${i ? 'else ' : ''}if (kind == ${i + 1}) { g0 = ${f1(g0)}; ncol = ${f1(n)}; cw = ${f1(cw)}; topY = ${i < 3 ? '280.0' : '215.0'}; }`).join('\n    ')}
    float g1 = g0 + ncol * cw;
    float k = clamp(floor((y - 31.0) / 58.0), 0.0, topY > 250.0 ? 3.0 : 2.0);
    float by0 = 36.0 + k * 58.0, by1 = min(by0 + 48.0, topY - 8.0);
    vec2 c = vec2((x - g0) / cw, (y - by0) / 4.0), w = fw / vec2(cw, 4.0);
    float inX = fIn(x, g0, g1, fw.x), inB = inX * fIn(y, by0, by1, fw.y);
    vec3 wall = ftTile(FT_CLAD, vec2(x - g0, y) / vec2(cw * 0.5, 4.0), vec2(10.0, 8.0), fw / vec2(cw * 0.5, 4.0));
    wall = mix(FT_WALL, wall, 0.7);
    vec2 cc = vec2(c.x + mod(k * 5.0 + sd, 12.0), c.y);
    vec3 grid = inB > 0.0 ? ftTile(FT_T1, cc, vec2(12.0), w) : wall;
    day = mix(wall, grid, inB);
    float open = inB * fCov(c.x, 0.125, 0.875, w.x) * fCov(c.y, 0.18, 0.82, w.y);
    vec3 win = vec3(0.0);
    if (night && inB > 0.0) win = ftRuns(vec2(c.x, y / 4.0), w, 3.0, FT_DENS, vec4(0.1, 0.9, 0.16, 0.84), sd + float(kind)) * inB;
    float hole = 0.0;
    // vent rows framing each block
    float vy = min(abs(y - (by0 - 2.0)), abs(y - (by1 + 2.0)));
    if (vy < 2.0) hole = inX * fCov(c.x, 0.4, 0.6, w.x) * fIn(vy, -1.0, 0.32, fw.y);
    if (topY > 250.0 && y > 262.0) {
      float n = kind == 3 ? 8.0 : 6.0, sw = (g1 - g0) / n;
      hole = inX * fCov((x - g0) / sw, 0.12, 0.88, fw.x / sw) * fIn(y, 264.5, 271.0, fw.y);
      day = mix(day, FT_WALL * 0.42, hole);
    } else {
      if (kind == 3 && x > 44.0) {
        float s = fCov((x - 46.4) / 2.4, 0.3, 0.7, fw.x / 2.4) * fIn(x, 46.4, 51.2, fw.x) * fCov(y / 4.0, 0.14, 0.86, fw.y / 4.0);
        s *= y < 33.0 ? fIn(y, 8.0, 32.0, fw.y) : fIn(y, by0, by1, fw.y);
        hole = max(hole, s);
        if (night && s > 0.0) win += ftRuns(vec2((x - 46.4) / 2.4, y / 4.0), fw / vec2(2.4, 4.0), 2.0, FT_DENS, vec4(0.0, 1.0, 0.0, 1.0), 9.0) * s * 0.6;
      }
      if (kind == 2 && x < 9.0) hole = max(hole, fIn(x, 4.4, 6.6, fw.x) * fCov(y / 9.0, 0.2, 0.8, fw.y / 9.0) * fIn(y, 36.0, 270.0, fw.y));
      day = mix(day, vec3(0.05, 0.055, 0.06), hole);
    }
    gk = open * 0.3;
    if (night) {
      // even neutral wash, a little stronger at the foot and a cool lift under the sign
      float wash = FT_WASH * (0.92 + 0.25 * exp(-max(y, 0.0) / 90.0));
      float crown = topY > 250.0 ? exp(-max(277.0 - y, 0.0) / 16.0) : 0.0;
      vec3 wc = vec3(0.95, 1.04, 0.893) * wash + vec3(0.82, 1.0, 1.12) * crown * FT_WASH * 2.2;
      float rel = ftL(day) / 0.575;
      em = wc * pow(max(rel, 0.0), 1.2) + win;
    }
  } else if (kind <= 13) {
    // Tower 2 curtain wall
    vec2 cs = vec2(1.5, 4.125), c = vec2(x, y - 14.0) / cs, w = fw / cs;
    vec3 t = ftTile(FT_T2, c + vec2(sd, floor(sd * 0.5)), vec2(24.0, 16.0), w);
    day = t * mix(vec3(1.0), ftRefl(vec2(x, y), ray, fw), 0.2) * vec3(1.045, 1.1, 1.188);
    day *= 0.9 + 0.2 * smoothstep(30.0, 170.0, y);
    day *= 1.0 + 0.3 * (lmN(vec2(x / 30.0 + sd, y / 45.0)) - 0.5);
    gk = 1.0;
    float brace = 0.0, dots = 0.0;
    if (kind == 10) {
      // zigzag bracing: nodes on the left every 55 m below the low roof corner
      float L = abs(lmWorldN.z) > 0.7 ? 46.0 : 43.0;
      float z = (148.0 - y) / 27.5;
      float tri = 1.0 - abs(1.0 - mod(z, 2.0));
      float slope = 27.5 / L;
      float d = (fPhase - tri) * L * slope / sqrt(1.0 + slope * slope);
      float lim = step(14.0, y) * step(y, 148.5);
      brace = ftLine(d, 0.25, px * 0.8) * lim;
      float edge = ftLine(d - 0.55, 0.25, px * 0.8) * lim;
      day = mix(day, day * 1.7 + 0.015, brace * 0.5);
      day *= 1.0 - 0.25 * edge;
      float ny = (fract(z / 2.0 + 0.5) - 0.5) * 55.0;
      float dx = (fPhase - 0.3) / 0.42 * 6.0;
      vec2 dq = vec2((fract(dx) - 0.5) * 0.07 * L, abs(ny) - 2.6);
      dots = ftLine(length(dq), 0.35, px) * step(0.0, dx) * step(dx, 6.0) * step(y, 155.0);
      day = mix(day, FT_WALL * 0.8, dots * 0.55);
      // west face carries projecting floor fins
      if (lmWorldN.x < -0.7) day *= 1.0 - 0.45 * fCov(c.y, 0.0, 0.3, w.y);
    } else if (kind == 13) {
      day = mix(vec3(ftL(day)), day, 0.8) * 1.4;
    } else {
      day = mix(vec3(ftL(day)), day, 0.5) * 1.5; gk = 0.5;
    }
    if (night) {
      float rel = ftL(t) / 0.18;
      em = vec3(0.85, 0.95, 1.15) * 0.028 * (0.3 + 0.7 * rel);
      if (kind != 12) em += ftRuns(c, w, 4.0, FT_DENS * 0.85, vec4(0.1, 0.9, 0.4, 0.86), sd) * (kind == 13 ? 0.4 : 0.6);
      em += vec3(0.8, 0.88, 1.0) * brace * 0.03 + vec3(1.0, 0.95, 0.85) * dots * 0.5;
    }
  } else {
    // Republic Plaza
    ftLift = 1.12;
    vec2 cs = vec2(1.5, 4.0), c = vec2(x, y) / cs, w = fw / cs;
    vec2 co = c + vec2(sd, floor(sd * 0.5));
    float open = 0.0;
    if (kind <= 22 || kind >= 30) {
      float m = kind >= 30 ? 1.0 : 0.0;
      if (kind <= 21) {
        // solid granite margins, and the portal cut into the north face
        float mg = kind == 20 ? mix(1.9, 2.8, smoothstep(4.0, 8.0, fPhase)) : 1.3;
        m = fIn(fPhase - abs(x), mg, 100.0, max(fw.x, 0.05)) * fIn(y, 4.0, 261.0, fw.y);
        if (kind == 20 && y < 85.0) {
          if (vLmInfo.y > 0.5) m = max(m, fIn(abs(x), -1.0, 5.2, fw.x) * fIn(y, 0.0, 76.0, fw.y));
          else m *= 1.0 - fIn(abs(x), -1.0, 7.6, fw.x) * fIn(y, -10.0, 78.0, fw.y);
        }
      }
      vec3 stone = ftTile(FT_RPP, co, vec2(8.0, 12.0), w);
      vec3 rib = stone;
      if (m > 0.0) {
        rib = ftTile(FT_RPS, co, vec2(8.0, 12.0), w);
        if (kind == 31) rib = mix(rib, ftTile(FT_RPG, co, vec2(16.0, 12.0), w), 0.4);
      }
      day = mix(stone, rib, m) * vec3(1.12, 1.06, 1.0);
      open = m * fCov(c.y, 0.275, 0.725, w.y);
      gk = open * 0.4;
    } else {
      vec3 t = ftTile(FT_RPG, co, vec2(16.0, 12.0), w);
      day = t * mix(vec3(1.0), ftRefl(vec2(x, y), ray, fw), 0.14) * 1.15;
      gk = 1.0; open = fCov(c.y, 0.2, 0.8, w.y);
      if (kind == 24) day *= 0.97;
      if (kind == 25) {
        float ny = mod(y - 112.0, 80.0);
        float band = fIn(ny, 3.0, 10.0, fw.y) * step(y, 230.0);
        day = mix(day * 0.85, vec3(0.2, 0.2, 0.21) * (0.8 + 0.4 * fCov(y / 0.8, 0.0, 0.5, fw.y / 0.8)), band);
        open *= 1.0 - band;
      }
      if (kind == 26) { day = mix(day, vec3(ftL(day)), 0.25) * 1.6; open = 0.0; }
      if (kind == 27) day *= 0.6;
      if (kind == 29) day *= 1.0 - 0.15 * fIn(abs(x), -1.0, 5.5, fw.x);
      if (kind == 28) {
        float rib = fCov(x / 1.2, 0.25, 0.75, fw.x / 1.2);
        day = mix(day, vec3(ftL(day)), 0.3) * 1.45 * (0.9 + 0.2 * rib);
        open = 0.0;
        if (night) {
          float y0s = y < 268.0 ? 264.0 : y < 271.5 ? 268.0 : y < 275.0 ? 271.5 : 275.0;
          float hgt = y < 268.0 ? 4.0 : y < 275.0 ? 3.5 : 5.0;
          float gg = clamp((y - y0s) / hgt, 0.0, 1.0);
          em += vec3(0.95, 0.97, 1.0) * (y > 268.0 ? 0.5 : 0.1) * (0.6 + 0.8 * rib) * mix(1.0, 0.55, gg) * fIn(gg, 0.24, 0.76, fw.y / hgt);
        }
      }
    }
    if (night) {
      float rel = ftL(day);
      em += vec3(0.9, 0.95, 1.1) * 0.04 * (0.6 + 2.5 * rel);
      if (open > 0.0) em += ftRuns(c, w, 4.0, FT_DENS * 0.8, vec4(0.08, 0.92, 0.0, 1.0), sd) * open * 0.75;
    }
  }
  ${rcmCode(FIT_GRIDS.map(([g0, n, cw], i) => `${i ? 'else ' : ''}if (kind == ${i + 1}) { g0 = ${f1(g0)}; ncol = ${f1(n)}; cw = ${f1(cw)}; topY = ${i < 3 ? '280.0' : '215.0'}; }`).join('\n    '))}
  ftDay = day; ftNight = em; ftGlass = gk; ftK = 1.0;
  // neutral probe that measures the light reaching this point
  diffuseColor.rgb = vec3(0.5);
  roughnessFactor = 0.9; metalnessFactor = 0.0;
  normal = lmN0;
  totalEmissiveRadiance = vec3(0.0);
  lmOcc = 1.0; lmAO = clamp(vLmColor.a, 0.0, 1.0);
}
`;

const LIT = /* glsl */`
if (ftK > 0.0) {
  vec3 E = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(material.diffuseContribution, vec3(0.05));
  vec3 D = bbShow(E * 0.575);
  float L = max(ftL(D), 1e-4);
  float gam = mix(FT_GAMMA, FT_GGAMMA, ftGlass);
  // dim light at dusk keeps following the scene
  gam = mix(1.0, gam, smoothstep(0.02, 0.07, L));
  float L2 = FT_TARGET * ftLift * pow(L / FT_PIVOT, gam) * mix(0.3, 1.0, smoothstep(0.0, 0.07, L));
  ${RCM_LIT}
  L2 = min(L2, 0.85);
  vec3 tint = mix(vec3(1.0), clamp(D / L, 0.6, 1.5), 0.5);
  vec3 o = mix(ftDay / 0.575 * L2 * tint, ftNight, uLmNight);
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  totalEmissiveRadiance = bbScene(o) * mix(1.0, uLmGlow, uLmNight);
}
`;

/** The tower's palette with fitted surfaces on every facade that `kind` maps to a nonzero kind. */
export function fitPalette(id: string, layout: string, slots: number, kind: (f: Facade) => number): Palette {
  const pre = `bool ftOn = uFitOn > 0.5 && lmU0.x > 0.5;\nif (ftOn) { lit = 0.0; flood = 0.0; } else {\n${layout}\n}`;
  const P = palette(id, pre, slots, PARS, { post: POST, lit: LIT, uniforms });
  return { ...P, f: (o) => { const k = kind(o); return P.f(k ? { ...o, surface: { ...o.surface, params: [k] } } : o); } };
}
