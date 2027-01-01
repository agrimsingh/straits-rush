import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import { extendMaterial } from '../../../../render/lighting/shared';
import { softenBeam } from '../../stretch/realism';
import type { Track } from '../../../../sim/track';
import { ASSETS, AT, AXIS_S, HOKIEN, LANE, LANE_END, MID, NEW_BRIDGE, S0, S1, SOUTH_BRIDGE, type Axis } from './plan';

/** Below the kart contact shadows (2 cm) and the boost pad. */
export const LIFT = 0.008;
/** Height of the footway beside the corridor. */
export const WALK = 0.17;

const LAYERS = 5;
export async function loadScans(size: 512 | 1024, aniso: number) {
  const buf = await assetIO.read(`${ASSETS}scan-${size}.jpg`);
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/jpeg' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
  const g = cv.getContext('2d', { willReadFrequently: true })!; g.drawImage(bmp, 0, 0); bmp.close();
  const px = new Uint8Array(g.getImageData(0, 0, cv.width, cv.height).data.buffer);
  const t = new THREE.DataArrayTexture(px, cv.width, cv.width, LAYERS);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return { tex: t, bytes: px.byteLength * 1.33 };
}

/** Painted words and arrows, one per row. Row 0 is the top of the canvas. */
export const GLYPHS = ['HUMP', 'X-ING', 'AHEAD', 'ahead', 'left'] as const;
function glyphAtlas() {
  const W = 512, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H * GLYPHS.length;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#fff';
  GLYPHS.forEach((w, i) => {
    g.save(); g.translate(W / 2, i * H + H / 2);
    if (i < 3) {
      g.font = 'bold 200px "Arial Narrow", "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const m = g.measureText(w).width; g.scale((W - 40) / m, 1.25); g.fillText(w, 0, 8);
    } else {
      // Arrow in a 2.4 m x 5 m box; canvas y runs backward.
      const X = (m: number) => (m / 2.4) * W, Y = (m: number) => (-m / 5) * H;
      const poly = (p: number[][]) => { g.beginPath(); p.forEach(([x, y], k) => (k ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.fill(); };
      if (w === 'ahead') poly([[-0.1, -2.4], [0.1, -2.4], [0.1, 0.6], [0.4, 0.6], [0, 2.4], [-0.4, 0.6], [-0.1, 0.6]]);
      else poly([[-0.6, -2.4], [-0.4, -2.4], [-0.4, -0.2], [-0.1, 0.5], [0.3, 0.7], [0.3, 0.0], [1.1, 1.0], [0.3, 2.0], [0.3, 1.3], [-0.2, 1.1], [-0.6, 0.1]].map(([x, y]) => [-x, y]));
    }
    g.restore();
  });
  const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export interface Section {
  /** Depth of raised footway outside the corridor, 0 for none. */
  walk(s: number, side: number): number;
  /** Surface code of the footway: 0 concrete, 1 grass verge, 2 red pavers, 3 asphalt, 4 grey slabs. */
  kind(s: number, side: number): number;
  /** 1 where the kerb is painted black and white. */
  painted(s: number, side: number): number;
}

/**
 * One mesh for carriageway and footways. Attributes: hUv (d, s); hK (footway left, footway right, half width, raised);
 * hM (footway kind left/right, painted left/right).
 */
export function roadGeometry(t: Track, sec: Section, step: number, A0 = S0, A1 = S1) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], K: number[] = [], M: number[] = [], idx: number[] = [];
  const n = Math.ceil((A1 - A0) / step);
  type Row = { s: number; x: number; y: number; z: number; fx: number; fz: number; hw: number; k: number[]; m: number[]; w: number[] };
  const rows: Row[] = [];
  for (let i = 0; i <= n; i++) {
    const s = A0 + ((A1 - A0) * i) / n, f = t.frameAt(0, s), q = t.sampleAt(0, s);
    const hw = f.hw + Math.max(0, q.shoulderL, q.shoulderR);
    rows.push({ s, x: f.x, y: f.y, z: f.z, fx: f.fx, fz: f.fz, hw, k: [sec.walk(s, 1) > 0 ? 1 : 0, sec.walk(s, -1) > 0 ? 1 : 0], m: [sec.kind(s, 1), sec.kind(s, -1), sec.painted(s, 1), sec.painted(s, -1)], w: s < S0 || s > S1 ? [0, 0] : [sec.walk(s, 1), sec.walk(s, -1)] });
  }
  const vert = (r: Row, d: number, h: number, nx: number, ny: number, nz: number, raised: number) => {
    pos.push(r.x + r.fz * d, r.y + h, r.z - r.fx * d); nor.push(nx, ny, nz); uv.push(d, r.s); K.push(r.k[0], r.k[1], r.hw, raised); M.push(...r.m);
    return pos.length / 3 - 1;
  };
  const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, a, c, d);
  // Carriageway.
  const C = 8;
  let prev = -1;
  for (const r of rows) {
    const base = pos.length / 3;
    for (let c = 0; c <= C; c++) vert(r, r.hw + 0.05 - ((2 * r.hw + 0.1) * c) / C, LIFT, 0, 1, 0, 0);
    if (prev >= 0) for (let c = 0; c < C; c++) quad(prev + c, prev + c + 1, base + c + 1, base + c);
    prev = base;
  }
  // Raised footways.
  for (const side of [1, -1]) {
    const j = side > 0 ? 0 : 1;
    for (let i = 0; i < n; i++) {
      const a = rows[i], b = rows[i + 1];
      if (a.w[j] <= 0 || b.w[j] <= 0) continue;
      const strip = (p: [number, number, number, number], q: [number, number, number, number], inward: number, up: number, code: number) => {
        // p, q: [offset at a, offset at b, height, unused]; offsets outward from the edge.
        const V = (r: Row, o: number, h: number) => vert(r, side * (r.hw + o), h, -side * r.fz * inward, up, side * r.fx * inward, code);
        const A = V(a, p[0], p[2]), B = V(b, p[1], p[2]), Cc = V(b, q[1], q[2]), D = V(a, q[0], q[2]);
        if (side > 0) quad(A, B, Cc, D); else quad(B, A, D, Cc);
      };
      const e0 = -0.02, top = WALK;
      strip([e0, e0, -0.1, 0], [e0, e0, top - 0.015, 0], 1, 0, 2);
      strip([e0, e0, top - 0.015, 0], [e0 + 0.015, e0 + 0.015, top, 0], 0.707, 0.707, 1);
      strip([e0 + 0.015, e0 + 0.015, top, 0], [a.w[j], b.w[j], top, 0], 0, 1, 1);
      // Skirt and end caps.
      strip([a.w[j], b.w[j], top, 0], [a.w[j], b.w[j], -0.2, 0], -1, 0, 2);
      const cap = (r: Row, dir: number) => {
        const V = (o: number, h: number) => vert(r, side * (r.hw + o), h, r.fx * dir, 0, r.fz * dir, 2);
        const A = V(e0, -0.1), B = V(r.w[j], -0.1), Cc = V(r.w[j], top), D = V(e0, top);
        if (side * dir > 0) quad(A, B, Cc, D); else quad(B, A, D, Cc);
      };
      if (i === 0 || rows[i - 1].w[j] <= 0) cap(a, -1);
      if (i === n - 1 || rows[i + 2].w[j] <= 0) cap(b, 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('hUv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('hK', new THREE.Float32BufferAttribute(K, 4)); g.setAttribute('hM', new THREE.Float32BufferAttribute(M, 4));
  g.setIndex(idx); g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

const f = (v: number) => v.toFixed(3);
const ax = (a: Axis) => `vec4(${f(a.x)}, ${f(a.z)}, ${a.fx.toFixed(5)}, ${a.fz.toFixed(5)})`;

/** [glyph, route s of centre, lateral centre, width, length] */
const WORDS: [number, number, number, number, number][] = [];
for (const sd of [1, -1]) {
  const c = MID + sd * LANE * 0.5, c2 = sd * LANE_END * 0.5;
  // Lettering fills about three quarters of its cell.
  WORDS.push([3, 307, c, 2.2, 5], [0, AT.humpWord, c, 2.6, 2.8]);
  WORDS.push([1, AT.xing, c2, 3.6, 3.7], [2, AT.ahead, c2, 3.6, 3.7], [4, AT.arrow, c2, 2.6, 6]);
}

const HEAD = /* glsl */ `
uniform highp sampler2DArray hScan; uniform sampler2D hGlyph; uniform sampler2D hNoise; uniform sampler2D hField;
uniform vec4 hTune; uniform vec4 hSpan;
varying vec2 vH; varying vec4 vK; varying vec4 vM; varying vec3 vW; varying vec3 vN;
const vec4 AX_H = ${ax(HOKIEN)}, AX_B = ${ax(SOUTH_BRIDGE)}, AX_N = ${ax(NEW_BRIDGE)};
const float MID = ${f(MID)}, LANE = ${f(LANE)};
vec2 hAx(vec4 a, vec2 w) { vec2 e = w - a.xy; return vec2(e.x * a.w - e.y * a.z, dot(e, a.zw)); }
vec2 hAa(vec4 a, vec2 x, vec2 y) { mat2 r = mat2(a.w, a.z, -a.z, a.w); return (abs(r * x) + abs(r * y)) * 0.6 + 0.003; }
float hH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float hBand(float d, float hw, float aa) { return clamp((min(d + aa, hw) - max(d - aa, -hw)) / (2.0 * aa), 0.0, 1.0); }
float hIn(float x, float a, float b, float aa) { return hBand(x - 0.5 * (a + b), 0.5 * (b - a), aa); }
float hDash(float x, float per, float len, float aa) { return hBand(mod(x, per) - per * 0.5, len * 0.5, aa); }
vec3 hS(float l, vec2 p, float T, vec2 gx, vec2 gy) { vec3 t = textureGrad(hScan, vec3(p / T, l), gx / T, gy / T).rgb; return vec3(t.r * 2.0 - 1.0, t.gb * 2.0 - 1.0); }
float hGlyphAt(float i, vec2 q, vec2 c, vec2 sz, vec2 gx, vec2 gy) {
  vec2 u = (q - c) / sz;
  if (abs(u.x) > 0.5 || abs(u.y) > 0.5) return 0.0;
  vec2 k = vec2(1.0, 1.0 / ${GLYPHS.length}.0);
  vec2 t = vec2(0.5 - u.x, (1.0 - (i + 0.5) / ${GLYPHS.length}.0) + u.y * k.y);
  return textureGrad(hGlyph, t, gx / sz * k, gy / sz * k).r;
}
float hYellow2(float e, float aa) { return max(hBand(e - 0.3, 0.05, aa), hBand(e - 0.5, 0.05, aa)); }
// Parking bays: T marks every 5.4 m at the bay edge.
float hBays(float e, float s, float depth, vec2 aa) {
  float q = mod(s, 5.4) - 2.7;
  float stem = hBand(q, 0.06, aa.y) * hIn(e, depth - 0.9, depth, aa.x);
  float bar = hBand(e - depth, 0.06, aa.x) * hBand(q, 0.45, aa.y);
  return max(stem, bar);
}
float hZebra(vec2 q, float s0, float len, float half_, vec2 aa) {
  return hDash(q.x + 0.3, 1.2, 0.6, aa.x) * hIn(q.y, s0, s0 + len, aa.y) * hBand(q.x, half_, aa.x);
}
`;

const BODY = /* glsl */ `
float hOcc = 1.0; vec2 hBmp = vec2(0.0); float hSky = 1.0; vec3 hLamp = vec3(0.0);
{
  float d = vH.x, s = vH.y, side = d > 0.0 ? 1.0 : -1.0;
  float hasK = side > 0.0 ? vK.x : vK.y, hw = vK.z, raised = vK.w;
  float kind = side > 0.0 ? vM.x : vM.y, painted = side > 0.0 ? vM.z : vM.w;
  // Street coordinates: straight along Upper Hokien Street, so markings never bend with the racing line.
  vec2 q = hAx(AX_H, vW.xz); q.y += ${f(AXIS_S)};
  vec2 gx = dFdx(q), gy = dFdy(q);
  vec2 aa = abs(gx) * 0.6 + abs(gy) * 0.6 + 0.003;
  vec2 rgx = dFdx(vH), rgy = dFdy(vH);
  vec2 raa = abs(rgx) * 0.6 + abs(rgy) * 0.6 + 0.003;
  vec2 wgx = dFdx(vW.xz), wgy = dFdy(vW.xz);
  float aam = max(min(aa.x, aa.y), 0.5 * sqrt(aa.x * aa.y));
  float nearK = 1.0 - smoothstep(0.02, 0.12, aam);

  vec3 g0 = hS(0.0, q, 1.1, gx, gy);
  // A second, turned reading of the aggregate hides the repeat.
  const mat2 RT = mat2(0.8, 0.6, -0.6, 0.8);
  vec3 g1 = hS(2.0, RT * q + 0.3, 1.9, RT * gx, RT * gy);
  vec4 nz = textureGrad(hNoise, q / 23.0, gx / 23.0, gy / 23.0);
  vec4 nz2 = textureGrad(hNoise, q / 3.7 + 0.4, gx / 3.7, gy / 3.7);
  float grit = clamp(g0.x, -0.6, 0.9);

  // e: metres inside the kerb.
  float e = hw - abs(d);
  vec4 F = textureLod(hField, vec2((s - hSpan.x) * hSpan.y, d / hSpan.z * 0.5 + 0.5), 0.0);
  hSky = F.a; hLamp = F.rgb * 4.0;

  // ---- asphalt
  // Coarser aggregate that still reads at chase distance, and faint streaks left by the paver.
  vec3 g2 = hS(1.0, q * RT + 1.7, 3.1, gx * RT, gy * RT);
  vec2 sv = vec2(6.0, 40.0), sv2 = vec2(8.0, 70.0);
  float lay = textureGrad(hNoise, vH / sv, rgx / sv, rgy / sv).g - 0.5;
  float lay2 = textureGrad(hNoise, vH / sv2 + 0.3, rgx / sv2, rgy / sv2).r - 0.5;
  vec3 alb = vec3(0.97, 1.0, 1.04) * hTune.x * max(0.45, 1.0 + (grit * 0.85 + g1.x * 0.6 + g2.x * 0.28) * hTune.y + (nz.r - 0.5) * 0.14 + lay * 0.07 + lay2 * 0.1);
  float rgh = 0.88 + (nz2.a - 0.5) * 0.08;
  hBmp = (g0.yz + g1.yz * 0.6) * 0.3;
  // Rubber laid down along the racing line, which runs left of centre on this street.
  float line = exp(-pow((d - mix(1.0, 3.6, smoothstep(300.0, 400.0, s) * (1.0 - smoothstep(450.0, 490.0, s)))) / 1.8, 2.0));
  float rub = line * (0.55 + 0.45 * textureGrad(hNoise, vec2(d / 2.5, s / 60.0), rgx / vec2(2.5, 60.0), rgy / vec2(2.5, 60.0)).g);
  alb *= 1.0 - 0.07 * rub; rgh -= 0.06 * rub;
  // Repair patches of fresher asphalt with a sealed edge.
  {
    vec2 pc = vec2(4.0, 17.0), pq = (q + vec2(1.3, 0.0)) / pc, pi = floor(pq), pf = (pq - pi) * pc;
    float ph = hH(pi + 4.1), ph2 = hH(pi + 9.7);
    vec2 lo = vec2(0.3 + ph2 * 0.8, 1.0 + ph * 6.0), hi2 = lo + vec2(1.2 + ph2 * 1.6, 2.5 + fract(ph * 7.0) * 6.0);
    vec2 wob = (nz2.rg - 0.5) * 0.06;
    vec2 o2 = abs(pf + wob - 0.5 * (lo + hi2)) - 0.5 * (hi2 - lo);
    float sd = max(o2.x, o2.y), on2 = step(0.55, ph);
    float pm = on2 * (1.0 - smoothstep(-aam, aam, sd));
    alb *= 1.0 - 0.1 * pm - 0.1 * on2 * hBand(sd, 0.025, aam); rgh -= 0.12 * pm;
  }
  float white = 0.0, yellow = 0.0, red = 0.0;
  float onStreet = step(${f(290)}, q.y) * step(q.y, 500.0) * step(abs(q.x), 9.0);
  float lane = q.x - MID;

  if (raised < 0.5) {
    if (onStreet > 0.5) {
      float t = q.y;
      // Wheel paths and a slightly fresher resurfaced lane.
      float lc = abs(lane) - LANE * 0.5;
      float wheel = exp(-pow((abs(lc) - 0.85) / 0.35, 2.0)) * (0.8 + 0.4 * nz.g);
      alb *= 1.0 - 0.12 * wheel; rgh -= 0.06 * wheel;
      alb *= lane > 0.0 ? 1.0 : 0.94;
      // Oil drips down the middle of each lane and a sealed seam between paving passes.
      alb *= 1.0 - 0.12 * exp(-pow(lc / 0.35, 2.0)) * smoothstep(0.4, 0.7, nz2.b * 0.6 + nz.g * 0.4);
      alb *= 1.0 - 0.15 * hBand(lane + 0.35 + (nz.r - 0.5) * 0.1, 0.02, aa.x);
      // Faint oil in the bays.
      float bay = smoothstep(LANE, LANE + 0.6, abs(lane)) * step(${f(AT.park0)}, t) * step(t, ${f(AT.park1)});
      alb *= 1.0 - bay * 0.14 * smoothstep(0.5, 0.75, nz2.b * 0.5 + nz.b * 0.5) * exp(-pow((abs(lane) - LANE - 1.2) / 0.6, 2.0));

      // Centre line: dashed through the parking, solid from the crossing on.
      float l2 = q.x - MID * (1.0 - smoothstep(${f(AT.park1)}, ${f(AT.hump - 4)}, t));
      float cl = hBand(l2, 0.065, aa.x);
      white = max(white, cl * hDash(t, 9.0, 3.0, aa.y) * hIn(t, 304.0, ${f(AT.hump - 4.5)}, aa.y));
      white = max(white, cl * hIn(t, ${f(AT.hump + 4.5)}, ${f(AT.zebra - 2.2)}, aa.y));
      white = max(white, cl * hIn(t, ${f(AT.zebra + AT.zebraLen + 1)}, 498.0, aa.y));
      // Zebra crossings at both ends.
      white = max(white, hZebra(vec2(lane, t), ${f(AT.entryZebra - 1.5)}, 3.0, 6.0, aa));
      white = max(white, hZebra(vec2(l2, t), ${f(AT.zebra)}, ${f(AT.zebraLen)}, 6.9, aa));
      // Give-way line before the zebra.
      white = max(white, hBand(t - ${f(AT.zebra - 1.6)}, 0.1, aa.y) * hBand(l2, 6.6, aa.x));
      ${WORDS.map(([i, ws, c, w, l]) => `white = max(white, hGlyphAt(${i}.0, q, vec2(${f(c)}, ${f(ws)}), vec2(${f(w)}, ${f(l)}), gx, gy));`).join('\n      ')}

      // Diagonal yellow bars over the speed hump.
      float hm = hIn(t, ${f(AT.hump - 3.5)}, ${f(AT.hump + 3.5)}, aa.y) * hIn(e, 0.9, 20.0, raa.x);
      if (hm > 0.0) {
        yellow = max(yellow, hm * hDash(t + q.x * 0.8, 1.6, 0.65, max(aa.x, aa.y)));
        alb *= 1.0 - 0.1 * hm;
        hBmp.y += (t - ${f(AT.hump)}) * 0.035 * hm;
      }
      // Kerbside parking with double yellow lines at the openings.
      float depth = hw - side * MID - LANE;
      float park = hIn(t, ${f(AT.park0)}, ${f(AT.park1)}, aa.y);
      float gap = side > 0.0 ? max(hIn(t, ${f(AT.sideL[0] - 2)}, ${f(AT.sideL[1] + 2)}, aa.y), hIn(t, 386.0, 394.0, aa.y)) : hIn(t, ${f(AT.loadR[0] - 3)}, ${f(AT.loadR[1] + 3)}, aa.y);
      yellow = max(yellow, hBays(e, t, depth, vec2(raa.x, aa.y)) * park * (1.0 - gap));
      yellow = max(yellow, hYellow2(e, raa.x) * max(max(gap * park, hIn(t, 302.0, ${f(AT.park0)}, aa.y)), hIn(t, ${f(AT.park1)}, ${f(AT.zig)}, aa.y)));
      // Iron covers.
      float mc = floor(t / 19.0); vec2 mp = vec2(MID + (hH(vec2(mc, 1.0)) - 0.5) * 5.0, (mc + 0.5) * 19.0);
      vec2 mq = abs(q - mp);
      if (hH(vec2(mc, 7.0)) < 0.45 && max(mq.x, mq.y) < 0.32 && white < 0.1 && yellow < 0.1) {
        float rim = step(0.28, max(mq.x, mq.y));
        alb = vec3(0.05) * (1.0 + rim * 0.4 + 0.25 * step(0.5, fract(mq.x * 14.0)) * nearK); rgh = 0.7;
      }
    }
    if (s < 300.0) {
      // South Bridge Road: four lanes, a bus lane on the left, crossing dashes and a yellow box at the turn.
      vec2 b = hAx(AX_B, vW.xz);
      vec2 ba = hAa(AX_B, wgx, wgy);
      const float W = 3.28;
      float inR = hBand(b.x, 6.9, ba.x);
      float k = floor((b.x + 6.56) / W + 0.5), off = b.x - (k * W - 6.56);
      float run = hIn(b.y, 22.0, 44.0, ba.y);
      if (k > 1.5 && k < 3.5) white = max(white, hBand(off, 0.06, ba.x) * hDash(b.y, 9.0, 3.0, ba.y) * run);
      float bus = b.x - (6.56 - W);
      yellow = max(yellow, hBand(bus - 0.1, 0.1, ba.x) * hDash(b.y, 4.0, 2.0, ba.y) * run);
      red = max(red, hBand(bus + 0.08, 0.06, ba.x) * hDash(b.y, 4.0, 2.0, ba.y) * run);
      // Crossing dashes.
      float cx = hDash(b.x, 1.0, 0.5, ba.x) * inR;
      white = max(white, cx * max(hBand(b.y - 16.5, 0.2, ba.y), hBand(b.y - 20.0, 0.2, ba.y)));
      // Yellow box across the two left lanes at the junction.
      vec2 o = b - vec2(3.28, 50.0), hs = vec2(3.1, 5.0);
      vec2 ob = abs(o) - hs;
      float box = hBand(max(ob.x, ob.y), 0.15, max(ba.x, ba.y));
      float inside = step(max(ob.x, ob.y), 0.0);
      float dg = min(abs(o.x * hs.y - o.y * hs.x), abs(o.x * hs.y + o.y * hs.x)) / length(hs);
      yellow = max(yellow, max(box, inside * hBand(dg, 0.12, max(ba.x, ba.y))));
      white = max(white, hBand(b.x, 0.06, ba.x) * hIn(b.y, 44.0, 56.0, ba.y));
    }
    if (s > 496.0) {
      // New Bridge Road: four lanes running against the route.
      vec2 b = hAx(AX_N, vW.xz);
      vec2 ba = hAa(AX_N, wgx, wgy);
      const float W = 3.4;
      float k = floor((b.x + 6.8) / W + 0.5), off = b.x - (k * W - 6.8);
      float run = hIn(b.y, 10.0, 46.0, ba.y);
      if (k > 1.5 && k < 3.5) white = max(white, hBand(off, 0.06, ba.x) * hDash(b.y, 9.0, 3.0, ba.y) * run);
      if (abs(k - 3.0) < 0.5) { yellow = max(yellow, hBand(off - 0.1, 0.1, ba.x) * hDash(b.y, 4.0, 2.0, ba.y) * run); red = max(red, hBand(off + 0.08, 0.06, ba.x) * hDash(b.y, 4.0, 2.0, ba.y) * run); }
      white = max(white, hBand(b.x - 6.6, 0.06, ba.x) * run);
    }
    if (s > ${f(AT.zig - 1)} && s < ${f(AT.stop + 1)}) {
      // White zigzags either side of the zebra, and the stop line at New Bridge Road.
      float z = (abs(fract(s / 3.2) - 0.5) * 2.0 - 0.5) * 0.5;
      float run = max(hIn(s, ${f(AT.zig)}, ${f(AT.zebra - 0.4)}, raa.y), hIn(s, ${f(AT.zebra + AT.zebraLen + 0.4)}, ${f(AT.stop - 0.2)}, raa.y));
      white = max(white, run * hBand((e - 0.6 - z) * 0.95, 0.07, raa.x + raa.y * 0.3));
      white = max(white, hBand(s - ${f(AT.stop)}, 0.2, raa.y) * hIn(e, 0.3, 20.0, raa.x));
    }
    // Dashed guide lines lead through both corners.
    float guide = max(hIn(s, 270.0, 296.0, raa.y), hIn(s, ${f(AT.stop + 1)}, 534.0, raa.y)) * hDash(s, 3.0, 1.8, raa.y);
    white = max(white, guide * max(hBand(d, 0.08, raa.x), hBand(abs(d) - 5.0, 0.08, raa.x)));
    // Flush red and white kerb paint on the apex and the outside exit of each corner.
    float apex = side < 0.0 ? max(hIn(s, 272.0, 298.0, raa.y), hIn(s, 496.0, 524.0, raa.y)) : max(hIn(s, 288.0, 302.0, raa.y), hIn(s, 518.0, 538.0, raa.y));
    float kerb = apex * hBand(e - 0.55, 0.55, raa.x), stripe = hDash(s + e * 0.6, 3.0, 1.5, raa.y);
    red = max(red, kerb * stripe); white = mix(white, kerb * (1.0 - stripe), kerb); yellow *= 1.0 - kerb;
    // Gutter along the kerb.
    float gut = (1.0 - smoothstep(0.15, 0.6, e + (nz2.r - 0.5) * 0.2)) * hasK;
    alb = mix(alb, alb * vec3(0.85, 0.82, 0.78), gut * 0.7);
    alb *= 1.0 - 0.12 * hasK * (1.0 - smoothstep(0.3, 1.6, e + (nz.g - 0.5)));
    hOcc = mix(1.0, mix(0.55, 1.0, smoothstep(0.0, 0.9, e)), hasK);
    // Fallen leaves gathered toward the kerbs under the trees.
    if (e < 3.0 && s > 298.0 && s < 480.0 && nearK > 0.0) {
      vec2 lq = q / 0.35, li = floor(lq), lf = lq - li - 0.5;
      float lh = hH(li + 2.3), dens = 0.22 * (1.0 - smoothstep(0.2, 3.0, e)) * smoothstep(0.3, 0.6, nz.b);
      if (lh < dens) {
        float an = lh * 90.0; vec2 o3 = lf - (vec2(hH(li + 5.0), hH(li + 8.0)) - 0.5) * 0.4;
        o3 = mat2(cos(an), sin(an), -sin(an), cos(an)) * o3;
        float lm = (1.0 - smoothstep(0.8, 1.0, length(o3 / vec2(0.2, 0.09)))) * nearK;
        alb = mix(alb, mix(vec3(0.16, 0.1, 0.04), vec3(0.1, 0.09, 0.04), hH(li + 1.0)), lm);
      }
    }
  }

  // ---- paint
  // Paint wears through on the high points of the aggregate, most where wheels cross it.
  float chip = smoothstep(0.0, 0.5, 0.55 - grit * 0.9 - g1.x * 0.8 - (nz2.g - 0.5) * 0.9 - rub * 0.35);
  float cover = (0.68 + 0.3 * mix(0.8 - rub * 0.25, chip, nearK)) * (0.92 + 0.08 * nz.a);
  white = clamp(white, 0.0, 1.0); yellow = clamp(yellow, 0.0, 1.0);
  float pk = max(max(white, yellow), red) * cover;
  alb = mix(alb, vec3(0.5, 0.5, 0.48) * (1.0 + grit * 0.25), white * cover);
  alb = mix(alb, vec3(0.52, 0.36, 0.08) * (1.0 + grit * 0.3), yellow * cover);
  alb = mix(alb, vec3(0.4, 0.09, 0.08), red * cover);
  rgh = mix(rgh, 0.75, pk); hBmp *= 1.0 - 0.6 * pk;

  // ---- kerb and footway
  float o = max(abs(d) - hw, 0.0);
  if (raised > 0.5) {
    vec2 p = vec2(o, s);
    float face = step(1.5, raised);
    vec2 fp = face > 0.5 ? vec2(s, vW.y) : p;
    vec2 fx = rgx, fy = rgy;
    vec3 c0 = hS(3.0, fp + 0.37, 3.0, fx, fy);
    vec3 w; float wr = 0.88; vec2 wb = c0.yz * 0.15;
    float kd = floor(kind + 0.5);
    if (kd == 1.0) {
      vec3 gr = hS(4.0, q, 1.8, gx, gy);
      w = mix(vec3(0.075, 0.1, 0.035), vec3(0.13, 0.1, 0.07), smoothstep(0.45, 0.7, nz2.r * 0.6 + nz.g * 0.4)) * (1.0 + gr.x * 0.8); wb = gr.yz * 0.3; wr = 0.95;
    } else if (kd == 2.0) {
      vec2 bq = p / vec2(0.1, 0.2); bq.y += mod(floor(bq.x), 2.0) * 0.5;
      vec2 bf = abs(fract(bq) - 0.5);
      w = vec3(0.2, 0.085, 0.06) * mix(1.0, 0.8 + 0.4 * hH(floor(bq)), nearK) * (1.0 + c0.x * 0.6) * (1.0 - 0.35 * nearK * step(0.45, max(bf.x, bf.y)));
    } else if (kd == 3.0) { w = vec3(hTune.x) * (1.0 + grit * 0.5 + g1.x * 0.4); wb = g0.yz * 0.2; }
    else if (kd == 4.0) {
      vec2 bq = q / vec2(0.6, 0.6); vec2 bf = (0.5 - abs(fract(bq) - 0.5)) * 0.6;
      w = vec3(0.2, 0.2, 0.2) * (0.9 + 0.2 * hH(floor(bq))) * (1.0 + c0.x * 0.5) * (1.0 - 0.4 * max(hBand(bf.x, 0.006, aa.x), hBand(bf.y, 0.006, aa.y)));
    } else {
      vec2 bq = p / vec2(1.5, 2.4); vec2 bf = (0.5 - abs(fract(bq) - 0.5)) * vec2(1.5, 2.4);
      w = vec3(0.22, 0.215, 0.205) * (0.92 + 0.16 * hH(floor(bq))) * (1.0 + c0.x * 0.6 + (nz.g - 0.5) * 0.1) * (1.0 - 0.45 * max(hBand(bf.x, 0.008, raa.x), hBand(bf.y, 0.008, raa.y)));
    }
    w *= 0.9 + 0.2 * nz.b;
    // Kerb stone.
    float seg = floor(s / 1.0);
    vec3 kc = mix(vec3(0.3, 0.295, 0.285) * (0.9 + 0.2 * hH(vec2(seg, side))), mod(seg, 2.0) < 0.5 ? vec3(0.035) : vec3(0.55, 0.545, 0.53), step(0.5, painted));
    kc *= (1.0 + c0.x * 0.5) * (1.0 - 0.5 * hDash(s + 0.5, 1.0, 0.012, raa.y));
    float kw = kd == 3.0 ? 0.0 : 1.0;
    float km = face > 0.5 ? 1.0 : (1.0 - smoothstep(0.2 - raa.x, 0.2 + raa.x, o)) * kw;
    if (face > 0.5) kc *= mix(0.6, 1.0, smoothstep(4.0, 4.15, vW.y));
    alb = mix(w, kc, km); rgh = wr; hBmp = wb;
    hOcc = mix(0.7, 1.0, smoothstep(0.0, 0.5, o));
  }

  diffuseColor.rgb = alb; roughnessFactor = clamp(rgh, 0.6, 1.0); metalnessFactor = 0.0;
  if (raised < 1.5) {
    vec2 off = vec2(AX_H.w, -AX_H.z) * hBmp.x + AX_H.zw * hBmp.y;
    normal = normalize((viewMatrix * vec4(normalize(vN + vec3(off.x, 0.0, off.y)), 0.0)).xyz);
  }
  #ifdef SR_LIT
  srAO = hOcc; srSkyVis = hSky; srWetMask = 0.5; srPuddleMask = 0.0; srSurfaceHeight = clamp(0.5 + grit, 0.0, 1.0);
  srLocalIrradiance = hLamp * hTune.z;
  #endif
}
`;

/** tune: albedo, grain, lamp gain, fill. */
export interface RoadLook { mat: THREE.MeshStandardMaterial; tune: THREE.Vector4; dispose(): void }

export function roadMaterial(scan: THREE.Texture, noise: THREE.Texture, field: THREE.Texture, span: THREE.Vector4): RoadLook {
  const glyph = glyphAtlas(), tune = new THREE.Vector4(0.13, 1.15, 0, 1);
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.name = 'hokien-road'; m.userData.pbr = 'own';
  extendMaterial(m, {
    id: 'hokien-road', uniforms: { hScan: { value: scan }, hGlyph: { value: glyph }, hNoise: { value: noise }, hField: { value: field }, hTune: { value: tune }, hSpan: { value: span } },
    apply(s) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 hUv; attribute vec4 hK; attribute vec4 hM; varying vec2 vH; varying vec4 vK; varying vec4 vM; varying vec3 vW; varying vec3 vN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = hUv; vK = hK; vM = hM; vW = transformed; vN = objectNormal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD)
        .replace('#include <lights_physical_fragment>', BODY + '\n#include <lights_physical_fragment>')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= 0.5; reflectedLight.directSpecular *= 0.5; reflectedLight.indirectDiffuse *= hTune.w;\n#include <aomap_fragment>');
      s.fragmentShader = softenBeam(s.fragmentShader, '0.4');
    },
  });
  return { mat: m, tune, dispose() { m.dispose(); glyph.dispose(); } };
}
