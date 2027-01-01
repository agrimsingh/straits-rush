import * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared';
import { Buf, STRIDE, type V } from '../../stretch/dress/geo';
import { roadMaterial, type Kit } from '../../stretch/dress/material';
import type { LightField } from '../../stretch/dress/site';
import { A0, A1, CROSS, D0, D1, FX, FZ, LANE, RX, RZ, at } from './frame';

/** Ground covered by the resurfacing: [a0, a1, d0, d1]. */
export const PATCHES: [number, number, number, number][] = [
  [A0, A1, -1, 19],
  [-31, -9, D0, -1], [-31, -9, 19, D1], [-9, 0, -7, -1],
  [74, 79, -26, -1], [222, 228.5, -26, -1],
  [29, 39, 19, D1], [156, 165, 19, D1], [202, 222, 19, 34],
];
export const onPatch = (a: number, d: number, m = 0) => PATCHES.some((p) => a > p[0] + m && a < p[1] - m && d > p[2] + m && d < p[3] - m);

export function roadGeometry(height: (x: number, z: number) => number) {
  const b = new Buf();
  for (const [a0, a1, d0, d1] of PATCHES) {
    const na = Math.ceil((a1 - a0) / 4), nd = Math.ceil((d1 - d0) / 4), base = b.n;
    for (let i = 0; i <= na; i++) for (let j = 0; j <= nd; j++) {
      const a = a0 + ((a1 - a0) * i) / na, d = d0 + ((d1 - d0) * j) / nd, p = at(a, d);
      b.grow();
      b.a.set([p[0], height(p[0], p[2]) + 0.02, p[2], 0, 1, 0, d, a, 20, RX, RZ, 0, 0, 0, 0, 0], b.n * STRIDE); b.n++;
    }
    for (let i = 0; i < na; i++) for (let j = 0; j < nd; j++) { const k = base + i * (nd + 1) + j, n = k + nd + 1; b.tri(k, k + 1, n + 1); b.tri(k, n + 1, n); }
  }
  return b.geometry();
}

export interface Caster { a: number; d: number; r: number; h: number }

/** Baked light over the street frame. Casters throw soft shadows away from the street lamps. */
function bake(field: LightField, lamps: V[], casters: Caster[], height: (x: number, z: number) => number) {
  const W = 1024, H = 256, data = new Uint8Array(W * H * 4), o: V = [0, 0, 0];
  for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) {
    const a = A0 + ((i + 0.5) / W) * (A1 - A0), d = D0 + ((j + 0.5) / H) * (D1 - D0);
    if (!onPatch(a, d, -1.5)) continue;
    const p = at(a, d), y = height(p[0], p[2]);
    field.eval(p[0], y + 0.05, p[2], 0, 1, 0, o);
    let sh = 1;
    for (const c of casters) {
      if (Math.abs(c.a - a) > 6 || Math.abs(c.d - d) > 6) continue;
      for (const l of lamps) {
        const la = l[0] - c.a, ld = l[1] - c.d, len = Math.hypot(la, ld);
        if (len > 16 || len < 0.3) continue;
        const ua = -la / len, ud = -ld / len, qa = a - c.a, qd = d - c.d, t = qa * ua + qd * ud, reach = Math.min(5, (c.h * len) / Math.max(1, l[2] - c.h));
        if (t < -c.r || t > reach) continue;
        const off = Math.abs(qa * ud - qd * ua), w = c.r + t * 0.08;
        sh = Math.min(sh, 1 - 0.55 * (1 - THREE.MathUtils.smoothstep(off, w * 0.6, w * 1.3)) * (1 - Math.max(0, t) / reach));
      }
    }
    const k = (j * W + i) * 4;
    for (let c = 0; c < 3; c++) data[k + c] = Math.min(255, ((o[c] * sh) / 4) * 255);
    data[k + 3] = 0;
  }
  const t = new THREE.DataTexture(data, W, H); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const f = (n: number) => n.toFixed(3);
const HELPERS = /* glsl */ `
float sbIn(float v, float a, float b, float w) { return clamp(min(v - a, b - v) / w + 0.5, 0.0, 1.0); }
// Straight-ahead arrow; q.y runs forward from its tail.
float sbArrow(vec2 q, float fx, float fy) {
  float shaft = dLine(q.x, 0.1, fx) * sbIn(q.y, 0.0, 3.2, fy);
  float head = clamp(((4.8 - q.y) * 0.3 - abs(q.x)) / fx + 0.5, 0.0, 1.0) * step(3.0, q.y) * step(q.y, 4.8);
  return max(shaft, head);
}
// Yellow box junction: border and one diagonal cross.
float sbBox(vec2 q, vec2 h, float fx, float fy) {
  vec2 e = h - abs(q);
  if (min(e.x, e.y) < -0.2) return 0.0;
  float border = max(dLine(e.x - 0.12, 0.12, fx), dLine(e.y - 0.12, 0.12, fy));
  vec2 n = normalize(vec2(h.y, h.x));
  float w = max(fx, fy * 0.5);
  float x = max(dLine(dot(q, n), 0.1, w), dLine(dot(q, vec2(n.x, -n.y)), 0.1, w));
  return max(border, x) * sbIn(min(e.x, e.y), 0.0, 99.0, w);
}
`;

const MARKS = /* glsl */ `
  float yellow = 0.0, white = 0.0;
  {
    float a = uv.y, d = uv.x, LN = ${f(LANE)};
    float kl = a < 6.0 ? mix(3.2, 2.0, clamp((a + 11.0) / 17.0, 0.0, 1.0)) : 2.0;
    float kr = a < 0.0 ? mix(17.2, 18.0, clamp((a + 12.0) / 12.0, 0.0, 1.0)) : a < 50.0 ? mix(18.0, 16.1, clamp((a - 22.0) / 28.0, 0.0, 1.0)) : mix(16.1, 15.4, clamp((a - 150.0) / 100.0, 0.0, 1.0));
    float m = a < 50.0 ? mix(10.2, 9.0, clamp((a + 62.0) / 112.0, 0.0, 1.0)) : mix(9.0, 8.7, clamp((a - 150.0) / 100.0, 0.0, 1.0));
    float u = d - m; // across the lanes, positive to the right
    float bus = -LN;
    float run = sbIn(a, -1.0, 400.0, fy) + sbIn(a, -400.0, -34.0, fy);
    float cross1 = sbIn(a, 194.0, 199.0, 0.1), cross2 = sbIn(a, -4.0, 0.5, 0.1);
    float box1 = sbIn(a, 155.5, 165.5, 0.1) + sbIn(a, 221.0, 230.0, 0.1);
    float onRoad = sbIn(d, kl, kr, fx);
    if (onRoad > 0.0) {
      // The kerbside bus lane is older, paler asphalt; wheel tracks polish each lane.
      float lane = (u + 2.0 * LN) / LN, lf = fract(lane) - 0.5;
      float inLanes = sbIn(lane, 0.0, 4.0, 0.05);
      alb *= mix(1.0, u < bus ? 1.22 : 0.94 + 0.1 * dH(vec2(floor(lane), floor(a / 47.0))), inLanes * run);
      float track = exp(-pow((abs(lf) * LN - 0.85) / 0.35, 2.0)) * inLanes;
      alb *= 1.0 - 0.1 * track * (0.6 + 0.6 * streak);
      alb *= 1.0 - 0.08 * exp(-pow(lf * LN / 0.4, 2.0)) * inLanes * n2.g;
      rough -= 0.12 * track;
      float e = min(d - kl, kr - d);
      // Concrete channel along the kerb.
      float chan = sbIn(e, -1.0, 0.3, fx) * run;
      alb = mix(alb, vec3(0.2, 0.195, 0.185) * (0.8 + 0.3 * n2.r), chan);
      float drain = sbIn(e, 0.02, 0.28, fx) * sbIn(mod(a, 14.0), 0.0, 0.8, fy) * run;
      alb = mix(alb, vec3(0.03), drain);

      float clear = run * (1.0 - cross1) * (1.0 - cross2);
      // Double yellow edge lines and the thick bus lane line.
      yellow = max(dLine(e - 0.45, 0.05, fx), dLine(e - 0.65, 0.05, fx)) * clear * (1.0 - box1 * step(0.0, u));
      float busGap = sbIn(mod(a, 6.0), 0.0, 3.0, fy);
      float broken = sbIn(a, 28.0, 40.0, 0.1) + sbIn(a, 150.0, 156.0, 0.1);
      yellow = max(yellow, dLine(u - bus, 0.13, fx) * clear * mix(1.0, busGap, broken));
      // Bus stop bay.
      if (a > 166.0 && a < 190.0) yellow = max(yellow, max(dLine(u - bus + 0.3, 0.06, fx), max(dLine(a - 166.2, 0.1, fy), dLine(a - 189.8, 0.1, fy)) * sbIn(u, -2.0 * LN + 0.6, bus, fx)));
      // Lane dashes, solid before the stop line.
      float dash = mix(sbIn(mod(a, 9.0), 0.0, 3.0, fy), 1.0, sbIn(a, 168.0, 192.5, 0.1) + sbIn(a, -60.0, -35.5, 0.1));
      float lanes = clear * (1.0 - box1) * (1.0 - sbIn(a, 192.5, 200.0, 0.1)) * (1.0 - sbIn(a, -35.5, 0.0, 0.1));
      white = max(dLine(u, 0.06, fx), dLine(u - LN, 0.06, fx)) * dash * lanes;
      // Arrows.
      float lc = (floor(lane) + 0.5 - 2.0) * LN;
      if (lane > 1.0 && lane < 4.0) for (int i = 0; i < 4; i++) { float s0 = i == 0 ? 12.0 : i == 1 ? 84.0 : i == 2 ? 138.0 : 178.0; if (a > s0 && a < s0 + 5.0) white = max(white, sbArrow(vec2(u - lc, a - s0), fx, fy)); }
      // Stop lines and signal crossings.
      white = max(white, max(dLine(a - 192.8, 0.15, fy), dLine(a + 35.2, 0.15, fy)) * sbIn(e, 0.3, 99.0, fx));
      float sq = sbIn(mod(d, 1.0), 0.0, 0.5, fx);
      float cr = max(max(dLine(a - 194.3, 0.2, fy), dLine(a - 198.7, 0.2, fy)), max(max(dLine(a + 3.6, 0.2, fy), dLine(a - 0.2, 0.2, fy)), max(dLine(a + 33.6, 0.2, fy), dLine(a + 30.4, 0.2, fy))));
      white = max(white, cr * sq);
      yellow = max(yellow, sbBox(vec2(u - LN * 0.5, a - 160.5), vec2(LN * 1.5 - 0.25, 4.6), fx, fy));
      yellow = max(yellow, sbBox(vec2(u - bus - LN * 0.5, a - 225.5), vec2(LN * 0.5 - 0.3, 4.0), fx, fy));
      rAO *= mix(0.65, 1.0, smoothstep(0.0, 0.7, e));
    }
    // Cross Street junction and approach.
    float c = a - ${f(CROSS)};
    if (abs(c) < 11.0) {
      yellow = max(yellow, sbBox(vec2(c, u), vec2(8.0, 6.4), fx, fy));
      if (d < -1.0 || d > 19.0) {
        float cl = (c + 9.0) / 3.6, ce = 9.3 - abs(c);
        float app = sbIn(d, -400.0, -6.5, fy) + sbIn(d, 24.0, 400.0, fy);
        float li = floor(cl + 0.5);
        if (li > 0.5 && li < 4.5) white = max(white, dLine((cl - li) * 3.6, 0.06, fx) * app);
        yellow = max(yellow, max(dLine(ce - 0.45, 0.05, fx), dLine(ce - 0.65, 0.05, fx)) * app);
        white = max(white, dLine(d + 6.0, 0.15, fy) * step(0.3, ce));
        white = max(white, max(max(dLine(d + 4.6, 0.2, fy), dLine(d + 1.2, 0.2, fy)), max(dLine(d - 19.6, 0.2, fy), dLine(d - 23.0, 0.2, fy))) * sbIn(mod(a, 1.0), 0.0, 0.5, fx) * step(0.3, ce));
        if (cl > 0.0 && cl < 5.0) white = max(white, sbArrow(vec2((fract(cl) - 0.5) * 3.6, d + 22.0), fx, fy));
        yellow = max(yellow, sbBox(vec2(c + 3.6, d + 44.0), vec2(3.0, 6.5), fx, fy));
      }
    }
    // Side streets.
    if (d > kr) {
      float z = sbIn(mod(a, 1.1), 0.0, 0.55, fx);
      white = max(white, z * max(sbIn(d, 18.5, 21.5, fy) * sbIn(a, 157.0, 164.0, fx), sbIn(d, 23.5, 26.5, fy) * sbIn(a, 210.0, 218.5, fx)));
      float mq = min(abs(a - 30.0), abs(a - 36.3));
      if (a > 29.0 && a < 39.0 && d > 19.0) { yellow = max(yellow, max(dLine(mq - 0.4, 0.05, fx), dLine(mq - 0.6, 0.05, fx))); white = max(white, dLine(a - 33.1, 0.06, fx) * sbIn(mod(d, 6.0), 0.0, 3.0, fy)); }
      if (a > 156.0 && a < 165.0 && d > 22.0) { float tq = abs(a - 160.5); yellow = max(yellow, max(dLine(tq - 3.6, 0.05, fx), dLine(tq - 3.4, 0.05, fx))); }
      if (d > 27.0 && a > 202.0) { float sq2 = abs(a - 214.3); yellow = max(yellow, max(dLine(sq2 - 4.3, 0.05, fx), dLine(sq2 - 4.5, 0.05, fx))); }
    }
  }
`;

const LIGHT = /* glsl */ `
  vec2 off = vec2(${f(RX)}, ${f(RZ)}) * bn.x + vec2(${f(FX)}, ${f(FZ)}) * bn.y;
  vec3 N = normalize(vec3(off.x, 1.0, off.y));
  vec4 L = textureLod(dLightMap, vec2((s - ${f(A0)}) / ${f(A1 - A0)}, (uv.x - ${f(D0)}) / ${f(D1 - D0)}), 0.0);
  diffuseColor.rgb = alb; roughnessFactor = clamp(rough, 0.06, 1.0); metalnessFactor = 0.0;
  normal = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  #ifdef SR_LIT
  srAO = rAO; srSkyVis = 0.85; srWetMask = 0.5; srPuddleMask = 0.0; srSurfaceHeight = hgt;
  srLocalIrradiance = dShape(L.rgb * 4.0) * sbGain.x * on * inv * dTune.x;
  #endif
`;

export function streetMaterial(kit: Kit, field: LightField, lamps: V[], casters: Caster[], height: (x: number, z: number) => number, lite: boolean) {
  const light = bake(field, lamps, casters, height), gain = { value: new THREE.Vector4(1.6, 1, 1, 1) };
  const m = roadMaterial(kit, { light, span: new THREE.Vector4(A0, 1 / (A1 - A0), 40, 0), end: A1 }, lite);
  m.name = 'southbridge-road';
  extendMaterial(m, {
    id: 'southbridge-road', order: 10, uniforms: { sbGain: gain },
    apply(s) {
      let src = s.fragmentShader;
      const i0 = src.indexOf('float yellow = 0.0, white = 0.0;'), i1 = src.indexOf('// Cast-iron covers.'), i2 = src.indexOf('vec2 off = lft * bn.x'), i3 = src.indexOf('#endif\n}', i2) + 7;
      if (i0 < 0 || i1 < 0 || i2 < 0 || i3 < 7) { console.warn('[lookdev-stretch-southbridge] road shader changed'); return; }
      src = src.slice(0, i0) + MARKS + src.slice(i1, i2) + LIGHT + src.slice(i3);
      src = src.replace('uniform float dEnd;', 'uniform float dEnd; uniform vec4 sbGain;' + HELPERS)
        .replace('vec3(0.5, 0.36, 0.1), yellow * keep', 'vec3(0.62, 0.4, 0.04), yellow * keep')
        .replace('float keep = 0.7 + 0.3 *', 'float keep = 0.82 + 0.18 *')
        .replace('vec3 alb = vec3(0.098, 0.098, 0.098)', 'vec3 alb = vec3(0.105, 0.104, 0.102)');
      s.fragmentShader = src;
    },
  });
  return { material: m, gain, dispose() { light.dispose(); m.dispose(); } };
}
