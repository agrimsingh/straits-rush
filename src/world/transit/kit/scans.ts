/**
 * Scanned detail for transit surfaces. A handful of scans from the shared PBR library are copied once into
 * spare layers of the transit texture arrays, so they cost no extra samplers. Until (or unless) the scans
 * load, the same layers hold procedural stand-ins in the same encoding.
 *
 * Each layer holds two scans, one in uAlb and one in uNrm:
 *   r relative luminance (0.5 = mean), g roughness delta (0.5 = 0, ±0.25), ba tilt
 */
import type * as THREE from 'three';
import { layerDefs, type ScanName } from '../../../render/materials/pbr/catalog';
import { onPbrLoaded, pbrStats, pbrUniforms } from '../../../render/materials/pbr/store';
import { SCANS, SCAN_LAYERS } from '../../../render/materials/pbr/table';

export const SCAN_BASE = 16;

interface ScanLayer { key: string; scan: ScanName; /** metres per tile in transit */ metres: number; /** gain on luminance and roughness detail */ gain: number; rgain: number; /** procedural stand-in */ kind: number; rot: boolean }

export const SCAN_SET: ScanLayer[] = [
  { key: 'GRANITE', scan: 'granite-grain', metres: 0.6, gain: 1.0, rgain: 1.0, kind: 0, rot: true },
  { key: 'MARBLE', scan: 'marble-grain', metres: 1.6, gain: 0.4, rgain: 1.0, kind: 1, rot: true },
  { key: 'FLOOR', scan: 'concrete-floor', metres: 2.4, gain: 1.2, rgain: 1.0, kind: 2, rot: true },
  { key: 'CONCRETE', scan: 'concrete', metres: 2.7, gain: 1.2, rgain: 1.0, kind: 2, rot: false },
  { key: 'PLASTER', scan: 'plaster', metres: 2.0, gain: 0.6, rgain: 1.0, kind: 3, rot: true },
  { key: 'STEEL', scan: 'brushed-metal', metres: 1.0, gain: 0.3, rgain: 0.8, kind: 5, rot: false },
  { key: 'ALU', scan: 'aluminium', metres: 1.5, gain: 0.2, rgain: 0.7, kind: 3, rot: true },
  { key: 'WOOD', scan: 'timber-grain', metres: 1.5, gain: 1.2, rgain: 1.0, kind: 5, rot: false },
];
/** uAlb: r broad, g vertical streaks, b medium, a second broad; around 0.5.
 *  uNrm: r smudges, g scuff marks, b mop arcs, a fine grain. */
export const MACRO_LAYER = SCAN_BASE + SCAN_SET.length / 2;
/** Layers reserved for floor fields (see wear.ts). Each holds four, two channels apiece in each array. */
export const FIELD_BASE = MACRO_LAYER + 1;
export const FIELD_SLOTS = 3;
export const FIELDS_PER_LAYER = 4;
export const LAYER_COUNT = FIELD_BASE + FIELD_SLOTS;

export const scanDefines = SCAN_SET.map((s, i) => `#define TS_${s.key} ${i}`).join('\n')
  + `\n#define TS_PAINT TS_ALU\n#define TS_BASE ${SCAN_BASE}.0\n#define TS_MACRO ${MACRO_LAYER}.0\n#define TS_FIELD ${FIELD_BASE}.0\n`
  + `const vec2 tsInfo[${SCAN_SET.length}] = vec2[${SCAN_SET.length}](${SCAN_SET.map((s) => `vec2(${(1 / s.metres).toFixed(4)}, ${s.rot ? '1.0' : '0.0'})`).join(',')});\n`;

/** GLSL appended to the generator in surfaces.ts; relies on h1, vn, fbm, cells. */
export const scanGenGlsl = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray srcA; uniform sampler2DArray srcD;
uniform float useScan;
uniform vec4 srcInfo[2];  // layer, mean luminance, gain, rough gain
uniform vec2 srcKind[2];  // kind

// Tileable scratches: short strokes scattered one per cell.
float strokes(vec2 uv, float per, float chance, float len, float wid, float ang, float spread) {
  vec2 p = uv * per, i = floor(p); float acc = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = mod(i + vec2(x, y), per);
    if (h1(c + 3.7) > chance) continue;
    vec2 o = i + vec2(x, y) + vec2(h1(c + 1.3), h1(c + 9.1));
    float a = ang + (h1(c + 5.5) - 0.5) * spread;
    vec2 d = vec2(cos(a), sin(a)), q = p - o;
    float t = dot(q, d), s = dot(q, vec2(-d.y, d.x)) + 0.25 * t * t * (h1(c + 2.2) - 0.5) * 2.0;
    float L = len * (0.4 + 0.6 * h1(c + 7.7));
    acc = max(acc, (1.0 - smoothstep(0.0, wid, abs(s))) * (1.0 - smoothstep(L * 0.5, L, abs(t))) * (0.4 + 0.6 * h1(c + 4.4)));
  }
  return acc;
}
float vna(vec2 uv, vec2 per) {
  vec2 p = uv * per, i = floor(p), t = fract(p); t = t * t * (3.0 - 2.0 * t);
  return mix(mix(h1(mod(i, per)), h1(mod(i + vec2(1, 0), per)), t.x), mix(h1(mod(i + vec2(0, 1), per)), h1(mod(i + 1.0, per)), t.x), t.y);
}
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// Procedural stand-in: x luminance, y height.
vec2 stand(vec2 uv, int k) {
  float n1 = fbm(uv, 4.0), n2 = fbm(uv + 0.3, 24.0);
  if (k == 0) { vec2 c = cells(uv, 120.0); float v = 0.75 + 0.5 * fract(c.y * 7.0) - 0.35 * step(c.y, 0.12); return vec2(v * (0.92 + 0.16 * n1), c.y); }
  if (k == 1) { float w = fbm(uv + 0.15 * vec2(n1, n2), 3.0); float vein = 1.0 - smoothstep(0.0, 0.03, abs(w - 0.5)); return vec2(1.0 + (n1 - 0.5) * 0.3 - vein * 0.15, n2); }
  if (k == 2) { return vec2(1.0 + (n1 - 0.5) * 0.5 + (n2 - 0.5) * 0.3, n2); }
  if (k == 3) { return vec2(1.0 + (n1 - 0.5) * 0.2 + (n2 - 0.5) * 0.15, n2); }
  if (k == 4) { float s = vna(uv, vec2(24.0, 3.0)); return vec2(1.0 + (s - 0.5) * 0.08 + (n2 - 0.5) * 0.08, n2); }
  float s = vna(uv, vec2(4.0, 256.0)) * 0.6 + vna(uv, vec2(8.0, 96.0)) * 0.4;
  return vec2(1.0 + (s - 0.5) * 0.2, s);
}

vec4 genScan(vec2 uv, vec4 info, int k) {
  float rel, dr; vec2 tilt;
  if (useScan > 0.5) {
    vec3 q = vec3(uv, info.x);
    vec3 a = texture(srcA, q).rgb; vec4 d = texture(srcD, q);
    float m = info.y;
    // Normalise contrast so every scan responds alike to the same strength.
    float mu = 0.0, mu2 = 0.0, ru = 0.0, ru2 = 0.0;
    for (int i = 0; i < 16; i++) {
      vec3 t = vec3(fract(vec2(float(i) * 0.618, float(i) * 0.382) + 0.13), info.x);
      float v = lum(textureLod(srcA, t, 2.0).rgb) / m, q2 = textureLod(srcD, t, 2.0).z;
      mu += v; mu2 += v * v; ru += q2; ru2 += q2 * q2;
    }
    mu /= 16.0; ru /= 16.0;
    float sd = max(sqrt(max(mu2 / 16.0 - mu * mu, 0.0)), 0.01), rsd = max(sqrt(max(ru2 / 16.0 - ru * ru, 0.0)), 0.01);
    rel = (lum(a) / m - mu) * 0.12 / sd * info.z;
    tilt = d.xy * 2.0 - 1.0; dr = (d.z - ru) / rsd * 0.05 * info.w;
  } else {
    float e = 1.0 / size;
    vec2 s = stand(uv, k);
    rel = s.x - 1.0;
    tilt = vec2(s.y - stand(fract(uv + vec2(e, 0.0)), k).y, s.y - stand(fract(uv + vec2(0.0, e)), k).y) * 1.5;
    dr = (fbm(uv + 0.6, 8.0) - 0.5) * 0.25;
  }
  return clamp(vec4(0.5 + rel * 0.5, 0.5 + dr * 2.0, tilt * 0.5 + 0.5), 0.0, 1.0);
}

void genExtra(vec2 uv, int L) {
  if (L == ${MACRO_LAYER}) {
    vec4 m;
    if (useScan > 0.5) {
      vec4 mu = vec4(0.0), mu2 = vec4(0.0);
      for (int i = 0; i < 16; i++) { vec4 v = textureLod(srcD, vec3(fract(vec2(float(i) * 0.618, float(i) * 0.382) + 0.13), ${SCAN_LAYERS}.0), 3.0); mu += v; mu2 += v * v; }
      mu /= 16.0;
      m = 0.5 + (textureLod(srcD, vec3(uv, ${SCAN_LAYERS}.0), 0.0) - mu) / max(sqrt(max(mu2 / 16.0 - mu * mu, 0.0)), vec4(0.02)) * 0.14;
    }
    else m = vec4(fbm(uv, 3.0), vna(uv, vec2(32.0, 3.0)) * 0.6 + vna(uv, vec2(64.0, 6.0)) * 0.4, fbm(uv + 0.5, 12.0), fbm(uv + 0.21, 4.0));
    o0 = clamp(m, 0.0, 1.0);
    float warp = fbm(uv, 4.0);
    float blob = fbm(uv + 0.08 * vec2(warp, fbm(uv + 0.4, 4.0)), 6.0);
    float smudge = smoothstep(0.5, 0.68, blob) * (0.55 + 0.45 * fbm(uv + 0.1, 32.0));
    float scuff = max(strokes(uv, 10.0, 0.35, 0.7, 0.035, 1.57, 1.4), 0.6 * strokes(uv + 0.37, 22.0, 0.3, 0.6, 0.06, 0.3, 6.0));
    float arcs = strokes(uv + 0.11, 5.0, 0.9, 1.0, 0.22, 1.57, 2.5) * (0.5 + 0.5 * vna(uv, vec2(96.0, 12.0)));
    float grain = vn(uv * 256.0, 256.0) * 0.5 + fbm(uv + 0.8, 32.0) * 0.5;
    o1 = vec4(smudge, scuff, arcs, grain);
    return;
  }
  if (L >= ${FIELD_BASE}) { o0 = vec4(1.0, 0.0, 1.0, 0.0); o1 = o0; return; }
  o0 = genScan(uv, srcInfo[0], int(srcKind[0].x + 0.5));
  o1 = genScan(uv, srcInfo[1], int(srcKind[1].x + 0.5));
}
`;

export function scanUniforms(): Record<string, THREE.IUniform> {
  return { srcA: pbrUniforms.pbrAlbedo, srcD: pbrUniforms.pbrData, useScan: { value: 0 }, srcInfo: { value: new Float32Array(8) }, srcKind: { value: new Float32Array(4) } };
}

export function setScanLayer(u: Record<string, THREE.IUniform>, layer: number, scanned: boolean) {
  u.useScan.value = scanned ? 1 : 0;
  for (let i = 0; i < 2; i++) {
    const s = SCAN_SET[(layer - SCAN_BASE) * 2 + i];
    if (!s) return;
    const b = layerDefs[SCANS[s.scan].layer]!, [r, g, bl] = b.albedo;
    (u.srcInfo.value as Float32Array).set([b.layer, 0.2126 * r + 0.7152 * g + 0.0722 * bl, s.gain, s.rgain], i * 4);
    (u.srcKind.value as Float32Array)[i * 2] = s.kind;
  }
}

/** Calls `fill` once the shared scans are resident. Never calls it when they are missing or disabled. */
export function whenScanned(fill: () => void): () => void {
  let live = true;
  const go = () => {
    if (!live || pbrUniforms.pbrState.value.x <= 0) return;
    fill();
  };
  if (pbrStats.state === 'low' || pbrStats.state === 'high') { go(); return () => { live = false; }; }
  const off = onPbrLoaded(go);
  return () => { live = false; off(); };
}
