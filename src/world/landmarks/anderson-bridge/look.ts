import { extendUber, surface, type SurfaceSpec } from '../_kit/kit';
import { ARCH_C, CAMBER, CAMBER_HALF, END_RISE, GX, HALF, RISE, LANE, LANE_HALF, PANEL, PZ, RX, WATER } from './layout';

export const ROSE = 0xff4f9a, VIOLET = 0x6a62ff, WARM = 0xffb066;
const f = (v: number) => v.toFixed(3);

// Shared analytic night light, used when no bake is loaded and as a soft fill when one is.
const COMMON = /* glsl */`
varying vec3 vAbP;
varying vec3 vAbN;
const vec3 AB_ROSE = vec3(1.0, 0.12, 0.4);
const vec3 AB_VIOLET = vec3(0.2, 0.2, 1.0);
const vec3 AB_WARM = vec3(1.0, 0.56, 0.24);
float abSq(float x) { return x * x; }
float abDeck(float z) { float t = z / ${f(CAMBER_HALF)}; return ${f(CAMBER)} * max(0.0, 1.0 - t * t); }
float abLine(float x, float period, float hw, float w) {
  float d = abs(fract(x / period + 0.5) - 0.5) * period;
  return mix(clamp(0.5 - (d - hw) / max(w, 1e-4), 0.0, 1.0), 2.0 * hw / period, smoothstep(period * 0.08, period * 0.4, w));
}
// Uplights at the foot of each vertical, scallops from fittings on the chord, and a cooler fill.
vec3 abTruss(vec3 p, vec3 n) {
  float h = max(p.y - abDeck(p.z), 0.0);
  float s = (p.z + ${f(HALF)}) / ${f(PANEL)};
  float dz = (fract(s + 0.5) - 0.5) * ${f(PANEL)};
  float spread = 0.35 + 0.2 * h;
  float beam = exp(-dz * dz / (spread * spread)) * exp(-h / 2.8);
  float vary = 0.7 + 0.6 * lmH(vec2(floor(s + 0.5), floor(p.x / 4.0)));
  float down = 0.3 + 0.7 * (1.0 - smoothstep(-0.2, 0.8, n.y));
  float t = p.z / ${f(HALF)};
  float below = max(${f(END_RISE)} + ${f(RISE - END_RISE)} * (1.0 - t * t) - h, 0.0);
  float sp2 = 0.35 + 0.45 * below;
  float scallop = exp(-dz * dz / (sp2 * sp2)) * exp(-below / 1.8);
  float wash = 0.05 + 0.06 * exp(-h / 2.0);
  return (AB_ROSE * beam * 0.75 * vary + AB_VIOLET * (wash + 0.4 * scallop)) * down;
}
vec3 abRail(vec3 p, vec3 n) {
  float h = p.y - abDeck(p.z);
  float dz = (fract((p.z + ${f(HALF)}) / ${f(PANEL / 2)} + 0.5) - 0.5) * ${f(PANEL / 2)};
  float k = 0.6 + 0.6 * exp(-dz * dz / 0.35);
  return AB_ROSE * k * (0.55 + 1.0 * exp(-max(h - 0.2, 0.0) / 0.8)) * (1.0 - 0.6 * smoothstep(0.3, 0.9, n.y));
}
// Running-bond granite slabs: x tone, y joint.
vec2 abSlabs(vec2 q, vec2 size, float w) {
  vec2 g = q / size;
  float row = floor(g.y);
  g.x += lmH(vec2(row, 3.0)) ;
  vec2 id = vec2(floor(g.x), row), fr = fract(g) * size;
  vec2 d = min(fr, size - fr);
  float j = max(clamp(0.5 - (d.x - 0.006) / max(w, 1e-4), 0.0, 1.0), clamp(0.5 - (d.y - 0.006) / max(w, 1e-4), 0.0, 1.0));
  float k = 1.0 - smoothstep(0.05, 0.25, w);
  return vec2(mix(0.5, lmH(id + 11.0), k), mix(0.04, j, k));
}
`;
const VERT = { vertexPars: 'varying vec3 vAbP; varying vec3 vAbN;', vertex: 'vAbP = transformed; vAbN = objectNormal;', vertexStatic: true };

// lmU0.x selects the treatment; lmU0.y scales the hand-shaped light.
const look = extendUber({
  id: 'anderson-look', ...VERT, pars: COMMON,
  code: /* glsl */`
  int kind = int(lmU0.x + 0.5);
  vec3 p = vAbP, n = normalize(vAbN);
  vec2 q = vLmUv;
  float px = max(fwidth(q.x), fwidth(q.y));
  float h = p.y - abDeck(p.z);
  vec3 col = diffuseColor.rgb;
  vec3 e = vec3(0.0);
  float big = lmN(p.xz * 0.35 + p.y * 0.2) * 0.6 + lmN(p.zy * 1.3 + p.x) * 0.4;
  if (kind == 1 || kind == 2) { // riveted steel
    float wd = vLmInfo.z;
    float fade = 1.0 - smoothstep(0.006, 0.022, px);
    col *= 0.95 + 0.08 * big;
    // road grime low on the girders and rain streaks down the plates
    float streak = lmN(vec2((p.z + p.x) * 5.0, p.y * 0.6));
    col *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.9, h)) - 0.05 * smoothstep(0.6, 1.0, streak);
    if (abs(wd) > 0.01 && fade > 0.0) {
      float pitch = 0.13;
      vec2 r = vec2((fract(q.x / pitch) - 0.5) * pitch, 9.0);
      if (wd > 0.0) {
        float ed = min(q.y, wd - q.y);
        float sg = q.y < wd * 0.5 ? 1.0 : -1.0;
        if (ed > -0.005) {
          r.y = (ed - 0.075) * sg;
          if (wd > 0.7 && abs(ed - 0.21) < abs(ed - 0.075)) r.y = (ed - 0.21) * sg;
        }
        if (wd > 0.8 && ed > -0.005) {
          float sp = abs(fract(q.x / ${f(PANEL)} + 0.5) - 0.5) * ${f(PANEL)};
          if (sp < 0.45 && ed > 0.12) r = (fract(q / 0.13) - 0.5) * 0.13;
          col *= 1.0 - 0.3 * lmBand(sp, 0.5, 0.006, px);
        }
      } else {
        // Gussets: paired rows of rivets with plain plate between
        vec2 g = vec2(mod(q.x, 0.52), q.y);
        if (g.x < 2.0 * pitch) r = (fract(q / pitch) - 0.5) * pitch;
      }
      float d = length(r), R = 0.017;
      float head = 1.0 - smoothstep(R * 0.75, R + px, d);
      float ring = (1.0 - smoothstep(R, R * 1.5 + px, d)) * (1.0 - head);
      normal = normalize(normal + (lmTg * r.x + lmBt * r.y) / R * 0.8 * head * fade);
      col *= 1.0 - fade * ring * 0.22;
      lmOcc *= 1.0 - fade * ring * 0.4;
    }
    e = abTruss(p, n);
    if (kind == 2) e = e * 1.3 + AB_ROSE * 0.12 * (1.0 - smoothstep(0.0, 0.8, n.y));
  } else if (kind == 3) { // balustrade
    col *= 0.95 + 0.08 * big;
    e = abRail(p, n);
  } else if (kind == 4 || kind == 5) { // carriageway and footway paving
    float ax = abs(p.x);
    float edge = kind == 4 ? ${f(LANE_HALF)} - abs(ax - ${f(LANE)}) : min(ax - ${f(GX + 0.4)}, ${f(RX)} - ax);
    col *= mix(0.8, 1.0, smoothstep(0.0, 0.8, edge));
    vec2 sl = abSlabs(p.xz, kind == 4 ? vec2(0.9, 0.6) : vec2(0.6, 0.3), px);
    col *= (0.9 + 0.2 * sl.x) * (1.0 - 0.4 * sl.y);
    lmOcc *= 1.0 - 0.4 * sl.y;
    roughnessFactor = clamp(roughnessFactor + (sl.x - 0.5) * 0.15, 0.3, 1.0);
    if (kind == 4) {
      // darker transverse bands every few metres
      float band = lmBand(mod(p.z + 2.4, 4.8), 2.4, 0.6, px);
      col *= 1.0 - 0.3 * band;
      float wear = exp(-abSq((ax - ${f(LANE)}) / 1.8));
      roughnessFactor = clamp(roughnessFactor - 0.12 * wear, 0.3, 1.0);
    }
    e = kind == 4 ? AB_WARM * (0.05 + 0.10 * exp(-abSq((fract(p.z / 6.22 + 0.5) - 0.5) * 6.22 / 2.2)) * (1.0 - smoothstep(12.0, 20.0, abs(p.z)))) + AB_ROSE * 0.08 * exp(-max(edge, 0.0) / 0.8)
                  : AB_ROSE * 0.22 * exp(-max(${f(RX)} - ax, 0.0) / 1.2);
  } else if (kind == 6) { // asphalt
    float ax = abs(p.x), edge = ${f(LANE_HALF)} - abs(ax - ${f(LANE)});
    float patchy = lmN(p.xz * vec2(0.8, 0.25));
    float grain = mix(lmN(p.xz * 60.0), 0.5, smoothstep(0.004, 0.02, px));
    col *= (0.9 + 0.18 * big) * (0.96 + 0.07 * smoothstep(0.4, 0.7, patchy)) * (0.85 + 0.3 * grain);
    col *= mix(0.82, 1.0, smoothstep(0.0, 0.7, edge));
    roughnessFactor = clamp(roughnessFactor + (patchy - 0.5) * 0.12, 0.5, 1.0);
    // painted edge line inside the kerb
    float line = lmBand(edge, 0.32, 0.07, px) * (1.0 - smoothstep(${f(HALF)}, ${f(HALF + 0.5)}, abs(p.z)));
    col = mix(col, vec3(0.62) * (0.8 + 0.3 * grain), line * 0.9);
    e = AB_WARM * (0.06 + 0.14 * exp(-abSq((fract(p.z / 6.22 + 0.5) - 0.5) * 6.22 / 2.2)) * (1.0 - smoothstep(12.0, 20.0, abs(p.z)))) + AB_ROSE * 0.1 * exp(-max(edge, 0.0) / 0.8);
  } else if (kind == 7 || kind == 8 || kind == 9) { // painted masonry; 8 coursed, 9 fluted (distant)
    col *= 0.96 + 0.06 * big;
    float streak = lmN(vec2((p.x + p.z) * 3.0, p.y * 0.4));
    col *= 1.0 - 0.14 * (1.0 - smoothstep(0.0, 0.7, p.y)) - 0.05 * smoothstep(0.65, 1.0, streak);
    if (kind == 8) col *= 1.0 - 0.4 * abLine(p.y, 0.34, 0.02, px);
    if (kind == 9) col *= 1.0 - 0.25 * abLine(q.x, 0.27, 0.05, px);
    float ax = abs(p.x), dz = abs(abs(p.z) - ${f(PZ)});
    float face = 1.0 - 0.7 * smoothstep(0.3, 0.9, n.y);
    float up = 0.12 + 0.5 * exp(-max(p.y, 0.0) / 2.6);
    float lampD = length(vec3(ax - ${f(ARCH_C)}, p.y - 4.0, dz - 1.2));
    e = AB_WARM * (up * face + 0.5 * exp(-lampD / 1.3));
  } else if (kind == 10) { // abutment granite
    float tide = 1.0 - smoothstep(${f(WATER + 0.1)}, ${f(WATER + 0.9)} + 0.3 * lmN(p.xz * 1.5), p.y);
    col = mix(col, col * vec3(0.45, 0.46, 0.38), tide * 0.85);
    roughnessFactor = mix(roughnessFactor, 0.5, tide);
  } else if (kind == 11) { // understructure
    col *= 0.8 + 0.4 * big;
    e = AB_VIOLET * 0.25 * smoothstep(8.0, 9.6, abs(p.x));
  } else if (kind == 12) { // apron paving
    vec2 sl = abSlabs(p.xz, vec2(0.9, 0.6), px);
    col *= (0.94 + 0.1 * big) * (0.9 + 0.2 * sl.x) * (1.0 - 0.4 * sl.y);
    lmOcc *= 1.0 - 0.4 * sl.y;
    float dz = abs(abs(p.z) - ${f(PZ)});
    float d = min(length(vec2(p.x, dz)), length(vec2(abs(p.x) - ${f(ARCH_C)}, dz)));
    e = AB_WARM * (0.04 + 0.16 * exp(-d / 4.0));
  } else if (kind == 13) { // kerbs and pipes
    e = abTruss(p, n) * 0.6;
  } else if (kind == 14) { // drainage grating
    float g = abLine(p.x + p.z * 0.0, 0.06, 0.018, px);
    col *= 1.0 - 0.75 * g;
  }
  diffuseColor.rgb = col;
  lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
  totalEmissiveRadiance += e * col * lmU0.y * vLmInfo.y * uLmNight * uLmGlow;`,
});

// Distant lattice infill: a filtered card that settles to its average coverage.
const lace = extendUber({
  id: 'anderson-lace', pass: 'glass', ...VERT, pars: COMMON,
  code: /* glsl */`
  vec2 q = vLmUv;
  float w = max(fwidth(q.y), 0.003);
  vec2 c = vec2(fract(q.x / 0.66) - 0.5, q.y - 0.5);
  float d = min(abs(abs(c.x) - abs(c.y)) * 0.7, abs(length(c * vec2(0.8, 1.0)) - 0.2));
  d = min(d, 0.5 - abs(c.x));
  float crisp = clamp((0.04 - d) / w + 0.5, 0.0, 1.0);
  float a = mix(crisp, 0.42, smoothstep(0.04, 0.2, w));
  float graze = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
  diffuseColor.a = clamp(a * (1.0 + 1.5 * graze * graze), 0.0, 0.9);
  vec3 e = lmU0.x > 0.5 ? abTruss(vAbP, vec3(1.0, 0.0, 0.0)) : abRail(vAbP, vec3(1.0, 0.0, 0.0));
  totalEmissiveRadiance = e * diffuseColor.rgb * lmU0.y * uLmNight * uLmGlow;`,
});

const S_ = (kind: number, gain: number, s: SurfaceSpec, keep = 0.3) =>
  surface({ variation: 0.1, grime: 0.05, ...s, params: [kind, gain], uber: look, bake: s.bake === false ? false : { keep, ...s.bake } });
const STEEL = 0xc4c8c8, STONE = 0xcfcdc6;
const paint = { scan: 'metal-painted' as const, scanStrength: 0.7, roughness: 0.5 };

export const S = {
  steel: S_(1, 1, { color: STEEL, ...paint, bake: { light: 0.8 } }, 0.25),
  web: S_(2, 1, { color: 0xc0c4c5, ...paint }, 0.45),
  lacing: S_(2, 1.1, { color: 0xbfc3c4, roughness: 0.5, bake: { opacity: 0.4 } }),
  rivet: S_(1, 0.8, { color: STEEL, roughness: 0.45, bake: false }),
  rail: S_(3, 1, { color: 0xc2c6c6, roughness: 0.45, bake: { opacity: 0.3 } }),
  under: S_(11, 1, { color: 0x3b3c3e, roughness: 0.7, scan: 'metal-painted', wet: 0, bake: { density: 0.4 } }),
  fascia: S_(3, 0.4, { color: 0x6f7272, ...paint }),
  pave: S_(4, 1, { color: 0x8f8e8a, roughness: 0.72, scan: 'granite', scanScale: 1.6 }, 0.2),
  asphalt: S_(6, 1, { color: 0x5a5a5c, roughness: 0.9, scan: 'shanghai-plaster', scanScale: 1.4, scanStrength: 1.2, scanMacro: 0.5 }, 0.2),
  walk: S_(5, 1, { color: 0x8a8884, roughness: 0.72, scan: 'granite', scanScale: 1.4 }, 0.2),
  apron: S_(12, 1, { color: 0x918f8a, roughness: 0.72, scan: 'granite', scanScale: 1.6 }, 0.2),
  kerb: S_(13, 0.6, { color: 0xb9b8b2, roughness: 0.8, scan: 'concrete', scanStrength: 0.5, scanMacro: 0.5 }),
  kerbDark: S_(13, 0.6, { color: 0x34363a, roughness: 0.8, scan: 'concrete', scanStrength: 0.5, scanMacro: 0.5 }),
  pipe: S_(13, 0.8, { color: 0xc0c3c3, roughness: 0.4, bake: { opacity: 0.2 } }),
  stone: S_(7, 1, { color: STONE, roughness: 0.8, scan: 'cast-stone', scanStrength: 0.45, scanMacro: 0.6, bake: { density: 1.4 } }, 0.2),
  trim: S_(7, 1, { color: 0xd3d1ca, roughness: 0.75, scan: 'cast-stone', scanStrength: 0.4, scanMacro: 0.6, bake: { density: 1.2 } }, 0.2),
  groove: S_(7, 0.8, { color: 0xa9a7a0, roughness: 0.9, scan: 'cast-stone', scanStrength: 0.4 }, 0.2),
  coursed: S_(8, 1, { color: STONE, roughness: 0.8, scan: 'cast-stone' }, 0.2),
  fluted: S_(9, 1, { color: STONE, roughness: 0.8, scan: 'cast-stone' }, 0.2),
  quay: S_(10, 0, { color: 0x7d7a73, pattern: 'stone', cell: [1.1, 0.45], roughness: 0.85, variation: 0.5, grime: 0.6, relief: 0.6, scan: 'granite', bake: { density: 0.5 } }),
  iron: S_(0, 0, { color: 0x23282a, roughness: 0.45, metalness: 0.3, bake: { opacity: 0 } }),
  lamp: S_(0, 0, { color: 0x9a9282, roughness: 0.25, glow: { mode: 'emit', color: 0xffc27a, intensity: 3 }, bake: { light: 0, opacity: 0, emit: { color: 0, intensity: 0 } } }, 1),
  led: S_(0, 0, { color: 0x8a8c8e, roughness: 0.4, glow: { mode: 'emit', color: ROSE, intensity: 2.2 }, bake: { light: 0, opacity: 0, emit: { color: 0, intensity: 0 } } }, 1),
  plaque: S_(0, 0, { color: 0x5a3530, roughness: 0.35, scan: 'granite' }, 1),
  board: S_(0, 0, { color: 0xd6d5d0, roughness: 0.6 }, 1),
  drain: S_(14, 0, { color: 0x55575a, roughness: 0.6, metalness: 0.4 }),
  soil: S_(0, 0, { color: 0x4a3d31, roughness: 1, scan: 'concrete', variation: 0.5 }),
  edging: S_(13, 0.5, { color: 0x77756f, roughness: 0.75, scan: 'granite' }),
  farRail: S_(3, 1.2, { color: 0x9fa3a4, roughness: 0.6 }),
  laceRail: surface({ color: 0xc2c6c6, roughness: 0.5, opacity: 0.4, params: [0, 1.3], uber: lace, bake: false }),
  laceWeb: surface({ color: STEEL, roughness: 0.5, opacity: 0.4, params: [1, 1.6], uber: lace, bake: false }),
};
