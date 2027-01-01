import { defineBuild, extendUber, SignAtlas, surface, type MeshBuilder, type Surf, type SurfaceSpec } from '../_kit/kit';
import { bx, face, hexa, rod, skin, type P2, type P3 } from '../_river-bridges/shape';
import { at, BED, CLEAR, deckY, depth, EDGE, heading, LEN, LINK, LINK_HALF, linkReach, linkY, MID, PIER_HALF, PIER_R, PIERS, RAIL, RAIL_H, WATER } from './layout';

const f1 = (v: number) => v.toFixed(2);
const POST = 2.0;
/** Girder cross-section coordinate in metres: cove 0, soffit edge WEB, centreline WEB + 1. */
const WEB = 4;
/** Transverse drainage grates and movement joints on the deck. */
const GRATES = [9.5, LEN - 9.5], JOINTS = [2.2, MID, LEN - 2.2];

// One shared extension for every opaque part. `fill[1]` selects the treatment.
// Light colours follow night photographs from 2019 to 2026: cool cyan-white under the girder, warm white on the deck.
const look = extendUber({
  id: 'jubilee-look',
  pars: `
  float jbLine(float x, float period, float half_, float w) {
    float d = abs(fract(x / period + 0.5) - 0.5) * period;
    float avg = 2.0 * half_ / period;
    return mix(clamp(0.5 - (d - half_) / max(w, 1e-4), 0.0, 1.0), avg, smoothstep(period * 0.08, period * 0.4, w));
  }
  // Distance from the nearer pier.
  float jbPier(float s) { return min(abs(s - ${f1(PIERS[0])}), abs(s - ${f1(PIERS[1])})); }
  // Strength of the cove lighting along the span: bright runs beside each pier, falling away to mid-span.
  float jbRun(float s) {
    float dp = jbPier(s), de = max(min(s, ${f1(LEN)} - s), 0.0);
    float run = mix(0.6, 1.0, smoothstep(0.0, 5.0, dp)) * (1.0 - smoothstep(10.0, 24.0, dp));
    return 0.52 + 0.7 * run + 0.3 * exp(-dp / 20.0) + 0.4 * exp(-de / 12.0);
  }`,
  code: `
  int kind = int(t1.w + 0.5);
  vec2 q = vLmUv;
  vec2 fw = max(fwidth(q), vec2(1e-4));
  float night = uLmNight * uLmGlow * vLmInfo.y * lmDisplay();
  vec3 warm = vec3(1.0, 0.84, 0.66), cool = vec3(0.50, 0.80, 1.0);
  float big = lmN(q * vec2(0.09, 0.4) + 3.7) * 0.6 + lmN(q * 0.6) * 0.4;
  vec3 col = diffuseColor.rgb;
  vec3 e = vec3(0.0);
  vec2 bump = vec2(0.0);
  if (kind == 1) { // granite slabs laid across the deck in staggered courses
    float o = abs(q.y);
    float edge = ${f1(CLEAR)} - o;
    vec2 cell = vec2(0.6, 1.5);
    float row = floor(q.x / cell.x);
    float across = (q.y + 3.0) / cell.y + lmH(vec2(row, 3.0));
    vec2 id = vec2(row, floor(across));
    float k = 1.0 - smoothstep(0.08, 0.35, max(fw.x / cell.x, fw.y / cell.y));
    float r1 = lmH(id + 11.0), r2 = lmH(id + 29.0);
    float seam = max(jbLine(q.x, cell.x, 0.004, fw.x), jbLine(across * cell.y, cell.y, 0.004, fw.y));
    float wear = lmN(vec2(q.x * 0.06, q.y * 0.9 + 2.0));
    col *= (0.9 + 0.18 * big) * (1.0 + (r1 - 0.5) * 0.14 * k);
    col *= mix(vec3(1.0), vec3(1.03, 1.0, 0.97), r2 * k);
    col *= 1.0 - 0.32 * seam;
    // foot-polished middle, grime toward the kerbs
    float trodden = (1.0 - smoothstep(0.6, 2.6, o)) * (0.6 + 0.4 * wear);
    col *= mix(0.78, 1.0, smoothstep(0.0, 0.9, edge + (wear - 0.5) * 0.4));
    roughnessFactor = clamp(roughnessFactor + (r2 - 0.5) * 0.16 * k - 0.12 * trodden + (big - 0.5) * 0.2 + 0.1 * seam, 0.4, 1.0);
    bump = (vec2(r1, r2) - 0.5) * 0.03 * k;
    #if LM_TIER >= 2
      float fine = 1.0 - smoothstep(0.004, 0.02, max(fw.x, fw.y));
      float grain = lmN(q * 90.0);
      col *= 1.0 + (grain - 0.5) * 0.16 * fine;
      float stain = smoothstep(0.72, 0.9, lmN(q * 1.7 + 8.0)) * k;
      col *= 1.0 - 0.08 * stain;
      roughnessFactor -= 0.08 * stain;
    #endif
    float pool = exp(-max(edge, 0.0) * 1.15);
    float scallop = mix(0.8 + 0.2 * cos(q.x * 6.2832 / ${f1(POST)}), 0.8, smoothstep(0.25, 0.9, fw.x));
    float vary = 0.85 + 0.3 * lmN(vec2(q.x * 0.11, sign(q.y) * 5.0));
    e = warm * (0.45 + 8.0 * pool * scallop * vary);
  } else if (kind == 2) { // box girder underside; q.y in metres from the cove
    float v = q.y / ${f1(WEB)};
    float seg = floor(q.x / 3.0);
    float segK = 1.0 - smoothstep(0.4, 1.5, fw.x);
    col *= (0.92 + 0.14 * big) * (1.0 + (lmH(vec2(seg, 7.0)) - 0.5) * 0.08 * segK);
    col *= 1.0 - 0.4 * jbLine(q.x, 3.0, 0.014, fw.x);
    float streak = lmN(vec2(q.x * 2.6, q.y * 0.35)) * 0.7 + lmN(vec2(q.x * 7.0, q.y * 0.8)) * 0.3;
    float stain = smoothstep(0.5, 0.85, streak) * (1.0 - smoothstep(0.0, 0.9, v));
    col *= mix(vec3(1.0), vec3(0.84, 0.83, 0.80), stain);
    roughnessFactor = clamp(roughnessFactor + (big - 0.5) * 0.25 - 0.1 * stain, 0.5, 1.0);
    #if LM_TIER >= 2
      float tie = 1.0 - smoothstep(0.01, 0.05, max(fw.x, fw.y));
      vec2 tc = (fract(vec2(q.x, q.y) / vec2(1.5, 1.0)) - 0.5) * vec2(1.5, 1.0);
      col *= 1.0 - 0.25 * tie * (1.0 - smoothstep(0.02, 0.035, length(tc)));
    #endif
    // From afar the whole web should carry the light.
    float far = smoothstep(60.0, 220.0, length(vViewPosition));
    float run = jbRun(q.x);
    run *= mix(mix(0.75, 1.35, smoothstep(0.6, 1.4, run)), 1.0, far);
    float wash = mix(0.3, 0.6, far) + 0.7 * exp(-q.y * 0.8);
    float soffit = mix(1.0, 0.7, smoothstep(0.95, 1.1, v));
    float scallop = mix(0.82 + 0.18 * cos(q.x * 6.2832 / 1.5), 0.82, smoothstep(0.2, 0.7, fw.x));
    scallop = mix(scallop, 0.85, smoothstep(0.0, 1.5, q.y));
    e = mix(cool, cool * vec3(0.75, 0.95, 1.0), far) * ((1.6 + 0.6 * far) * run * wash * scallop * soffit);
  } else if (kind == 3 || kind == 7) { // piers (3) and abutments (7); q.y = height above water
    float tide = 1.0 - smoothstep(0.05, 0.45 + 0.3 * lmN(vec2(q.x * 2.3 + q.y, 1.0)), q.y);
    col = mix(col * (0.92 + 0.14 * big), col * vec3(0.50, 0.48, 0.40), tide * 0.85);
    float joints = jbLine(q.y - 0.2, 1.05, 0.012, fw.y);
    if (kind == 3) joints = max(joints, lmBand(q.x, 0.0, 0.016, fw.x));
    else joints = max(joints, jbLine(q.x, 2.2, 0.012, fw.x));
    col *= 1.0 - 0.4 * joints;
    float drip = smoothstep(0.55, 0.9, lmN(vec2(q.x * 4.0, q.y * 0.4)));
    col *= 1.0 - 0.1 * drip;
    roughnessFactor = mix(clamp(roughnessFactor + (big - 0.5) * 0.2, 0.5, 1.0), 0.5, tide);
    float lift = (0.45 + 0.8 * exp(-max(3.8 - q.y, 0.0) * 0.5)) * (1.0 + 0.6 * smoothstep(60.0, 220.0, length(vViewPosition)));
    e = cool * lift * (kind == 3 ? 1.1 : 1.0) * (1.0 - 0.55 * tide);
  } else if (kind == 4) { // stainless steel
    float n = lmN(vLmWorld.xz * 1.3 + vLmWorld.y * 2.0);
    roughnessFactor = clamp(roughnessFactor + (n - 0.5) * 0.2, 0.3, 0.9);
    e = warm * 1.8;
  } else if (kind == 5) { // fascia
    col *= (0.9 + 0.18 * big) * (1.0 - 0.5 * jbLine(q.x, 3.0, 0.012, fw.x));
    roughnessFactor = clamp(roughnessFactor + (big - 0.5) * 0.2, 0.4, 1.0);
    e = mix(warm, cool, 0.6) * (0.3 + 0.5 * jbRun(q.x) * smoothstep(0.2, 0.5, q.y));
  } else if (kind == 6) { // slotted drainage grate; bars run across q.x
    float slot = jbLine(q.x, 0.05, 0.012, fw.x);
    col *= 1.0 - 0.7 * slot;
    roughnessFactor = mix(roughnessFactor, 0.95, slot);
    e = warm * 0.6;
  } else if (kind == 8) { // cove luminaire
    e = cool * 3.0 * smoothstep(1.0, 1.3, jbRun(q.x)) / max(col, vec3(0.05));
  }
  normal = normalize(normal + lmTg * bump.x + lmBt * bump.y);
  diffuseColor.rgb = col;
  totalEmissiveRadiance += e * col * night;`,
});
const S_ = (kind: number, s: SurfaceSpec) => surface({ ...s, fill: [0.5, kind], uber: look, ...(s.scan ? { bake: { keep: 0.99 } } : {}) });
const S = {
  pave: S_(1, { color: 0x62615f, roughness: 0.78, variation: 0.15, scan: 'granite', scanStrength: 0.9 }),
  girder: S_(2, { color: 0xb4b4b0, roughness: 0.85, variation: 0.1, wet: 0, scan: 'cast-stone', scanStrength: 0.8 }),
  pier: S_(3, { color: 0xb2b2ad, roughness: 0.88, variation: 0.15, scan: 'cast-stone', scanStrength: 0.9 }),
  quay: S_(7, { color: 0xa9a8a2, roughness: 0.88, variation: 0.15, scan: 'concrete', scanStrength: 0.8 }),
  post: S_(4, { color: 0x666768, roughness: 0.5, metalness: 0.6, variation: 0.05, scan: 'metal-brushed', scanStrength: 0.6 }),
  steel: S_(4, { color: 0xa8aaaa, roughness: 0.42, metalness: 0.75, variation: 0.05 }),
  fascia: S_(5, { color: 0x6c6e6f, roughness: 0.6, metalness: 0.35, scan: 'metal-painted', scanStrength: 0.7 }),
  kerb: S_(4, { color: 0x4c4c4b, roughness: 0.7, metalness: 0.2 }),
  grate: S_(6, { color: 0x55534f, roughness: 0.6, metalness: 0.4 }),
  seal: S_(4, { color: 0x2e2d2c, roughness: 0.9 }),
  lamp: S_(8, { color: 0x8c8e8e, roughness: 0.5 }),
  led: surface({ color: 0x6a645c, roughness: 0.5, glow: { mode: 'emit', color: 0xffdcb4, intensity: 1.4 }, uber: look }),
  plaque: surface({ color: 0x2c2a28, roughness: 0.55, metalness: 0.5, uber: look }),
};

// Cable infill as one filtered card: crisp strands up close, an even veil at distance.
const cables = extendUber({
  id: 'jubilee-cables', pass: 'glass',
  code: `
  float pitch = 0.115;
  float g = vLmUv.y / pitch, w = max(fwidth(g), 1e-3);
  float d = abs(fract(g + 0.5) - 0.5);
  float cov = 0.11;
  float strand = clamp((max(cov * 0.5, w * 0.5) - d) / w + 0.5, 0.0, 1.0) * min(1.0, cov / w);
  float a = mix(strand, cov, smoothstep(0.25, 0.6, w));
  float graze = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
  diffuseColor.a = clamp(a * (1.0 + 2.2 * graze * graze), 0.0, 0.85);
  totalEmissiveRadiance = vec3(1.0, 0.70, 0.44) * (0.015 + 0.08 * exp(-abs(vLmUv.y - 0.95) * 4.0)) * uLmNight * uLmGlow;`,
});
const cableSurf = surface({ color: 0xa4a6a6, roughness: 0.45, metalness: 0.6, opacity: 0.2, uber: cables });

const span = (a: number, b: number, step: number) => { const n = Math.max(1, Math.ceil((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const toPier = (s: number) => Math.min(Math.abs(s - PIERS[0]), Math.abs(s - PIERS[1]));

/** Stations, denser around the haunches. */
function stations(step: number, fine: number) {
  const K = [0, 0.8, 1.6, 2.4, 3.2, 4.2, 5.5, 7.5, 10, 14, 19, 25, 32, 41];
  const out = new Set<number>(span(0, LEN, step).map((s) => +s.toFixed(2)));
  for (const p of PIERS) K.forEach((k, i) => { if (i % fine === 0 || i === K.length - 1 || (fine === 4 && i === 5)) for (const sg of [-1, 1]) out.add(+(p + sg * k).toFixed(2)); });
  const l = [...out].sort((a, b) => a - b);
  return l.filter((s, i) => i === 0 || i === l.length - 1 || (s - l[i - 1] > 0.6 && LEN - s > 0.6));
}

const FASCIA = 0.34, COVE = EDGE - 0.24, COVE_D = FASCIA + 0.03;
/** Visual drop of the soffit: the published envelope with a tighter fillet where it meets the pier. */
function drop(s: number) {
  const d = toPier(s), D = depth(s);
  if (D <= 1.5) return D;
  const t = clamp01(1 - Math.max(0, d - 0.8) / 40);
  const u = Math.max(0, d - 0.8);
  return 1.5 + 0.7 * t ** 2.5 + 1.3 * Math.exp(-((u / 2.3) ** 1.4));
}
const soffitHalf = (s: number) => lerp(1.0, PIER_R - 0.1, clamp01(1 - (toPier(s) - PIER_HALF) / 12));

/** Point on the underside from the cove (t 0) to the soffit edge (t 1): [offset, drop]. */
function webAt(s: number, t: number): P2 {
  const D = drop(s), o1 = soffitHalf(s), k = clamp01((D - 1.5) / 1.4);
  // Quadratic sweep: shallow under the wing, turning down into the pier wall at the haunch.
  const co = lerp(lerp(COVE, o1, 0.62), o1, k), cd = lerp(lerp(COVE_D, D, 0.3), lerp(COVE_D, D, 0.4), k);
  const a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t;
  return [a * COVE + b * co + c * o1, a * COVE_D + b * cd + c * D];
}

function girder(b: MeshBuilder, lod: number) {
  const ss = stations([6, 12, 24][lod], [1, 2, 4][lod]);
  const n = [8, 4, 2][lod];
  // Travelling +s with +o on the right, a row ordered from +o to -o faces up.
  const cols = lod === 0 ? [EDGE, CLEAR, 2, 0, -2, -CLEAR, -EDGE] : [EDGE, -EDGE];
  skin(b, S.pave, ss.map((s) => cols.map((o) => at(s, o))), { uv: (i, j) => [ss[i], cols[j]] });
  for (const sg of [1, -1]) {
    const row = (s: number, pts: P2[]) => (sg > 0 ? pts : [...pts].reverse()).map(([o, d]) => at(s, sg * o, -d));
    const vs = (v: number[]) => (sg > 0 ? v : [...v].reverse());
    const fv = vs([0, FASCIA, FASCIA + 0.24]);
    skin(b, S.fascia, ss.map((s) => row(s, [[EDGE, 0], [EDGE - 0.05, FASCIA], [COVE, COVE_D]])), { flip: true, hard: true, uv: (i, j) => [ss[i], fv[j]] });
    const ts = Array.from({ length: n + 1 }, (_, i) => i / n), uv = vs(ts.map((t) => t * WEB));
    b.shade({ ao: 0.85 }, () => skin(b, S.girder, ss.map((s) => row(s, ts.map((t) => webAt(s, t)))), { flip: true, uv: (i, j) => [ss[i], uv[j]] }));
    if (lod === 0) for (const p of PIERS) for (const dir of [-1, 1]) {
      // Luminaire housing in the cove beside each pier.
      const run = span(p + dir * 2.5, p + dir * 12.5, 2.5).sort((x, y) => x - y);
      const [o, d] = webAt(p + dir * 7, 0.06);
      skin(b, S.lamp, run.map((s) => row(s, [[o + 0.02, d + 0.03], [o - 0.1, d + 0.07]])), { flip: true, uv: (i, j) => [run[i], j * 0.1] });
    }
  }
  b.shade({ ao: 0.7 }, () => skin(b, S.girder, ss.map((s) => { const [o, d] = webAt(s, 1); return [at(s, o, -d), at(s, 0, -d), at(s, -o, -d)]; }), { flip: true, uv: (i, j) => [ss[i], j === 1 ? WEB + 1 : WEB] }));
}

/** Rounded pier wall along the span; its sides run up into the webs and its noses rise into the soffit. */
function pier(b: MeshBuilder, lod: number, p: number) {
  const seg = [6, 3, 1][lod];
  const y = deckY(p), knee = y - 3.5, top = y - 1.3;
  const ys: [number, number][] = lod === 2 ? [[BED, 1], [top, 0.8]] : [[BED, 1], [WATER - 0.5, 1], [WATER + 0.5, 1], [WATER + 1.2, 1], [knee + 0.9, 1], [knee + 1.5, 0.95], [top, 0.8]];
  // The cove lights wash the long sides; the noses stay in shade.
  const c0 = at(p), c1 = at(p, 1), nx = c1[0] - c0[0], nz = c1[2] - c0[2];
  const side = (x: number, _y: number, z: number) => 0.3 + 0.7 * clamp01((Math.abs((x - c0[0]) * nx + (z - c0[2]) * nz) - 0.3) / (PIER_R * 0.75 - 0.3));
  // Two halves of a capsule, each running from nose to nose with its joint at mid-wall.
  for (const sg of [1, -1]) {
    const half: [number, number, number][] = [];
    for (let i = seg; i >= 0; i--) { const a = (i / seg) * Math.PI / 2; half.push([-PIER_HALF - PIER_R * Math.sin(a), PIER_R * Math.cos(a), -PIER_HALF - PIER_R * a]); }
    half.push([0, PIER_R, 0]);
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI / 2; half.push([PIER_HALF + PIER_R * Math.sin(a), PIER_R * Math.cos(a), PIER_HALF + PIER_R * a]); }
    const grid = ys.map(([h, k]) => half.map(([a, o]): P3 => { const [x, , z] = at(p + a * sg, o * k * sg); return [x, h, z]; }));
    // Rows climb; going toward +s on the +o side, cross(up, along) faces inward.
    b.shade({ glow: side }, () => skin(b, S.pier, grid, { flip: true, uv: (i, j) => [half[j][2], ys[i][0] - WATER] }));
  }
}

/** Concrete abutment under each landing; local +z points inland. */
function abutment(b: MeshBuilder, lod: number, s: number, inland: number) {
  const [x, , z] = at(s);
  const h = heading(s) + (inland > 0 ? Math.PI : 0);
  b.at(x, 0, z, h, () => {
    const hw = EDGE - 0.1, z0 = -3.2, z1 = 1.5, top = deckY(s) - 0.75;
    const ring: P2[] = [[-hw, z0], [hw, z0], [hw, z1], [-hw, z1]];
    const ys = lod === 2 ? [BED, top] : [BED, WATER - 0.5, WATER + 1, top];
    const acc = [0, 2 * hw, 2 * hw + z1 - z0, 4 * hw + z1 - z0, 4 * hw + 2 * (z1 - z0)];
    b.shade({ glow: 0.45 }, () => skin(b, S.quay, ys.map((y) => ring.map(([a, d]): P3 => [a, y, d])), { closed: true, hard: true, uv: (i, j) => [acc[j], ys[i] - WATER] }));
    b.shade({ glow: 0.3 }, () => { b.begin(S.quay); face(b, ring.map(([a, d]): P3 => [a, top, d]), [0, 1, 0]); });
  });
}

/** Strip lying on the deck between two stations and offsets, lifted by `h`. */
function strip(b: MeshBuilder, s: Surf, s0: number, s1: number, o0: number, o1: number, h: number, step = 6, across = false) {
  const ss = span(s0, s1, step);
  skin(b, s, ss.map((t) => [at(t, o1, h), at(t, o0, h)]), { uv: (i, j) => (across ? [j ? o0 : o1, ss[i]] : [ss[i], j ? o0 : o1]) });
}

/** Drainage grates and sealed movement joints set into the paving. */
function deckFittings(b: MeshBuilder) {
  for (const g of GRATES) {
    strip(b, S.grate, g - 0.16, g + 0.16, -CLEAR + 0.05, CLEAR - 0.05, 0.012, 6, true);
    for (const k of [-1, 1]) strip(b, S.steel, g + k * 0.18 - 0.02, g + k * 0.18 + 0.02, -CLEAR + 0.05, CLEAR - 0.05, 0.016);
  }
  for (const j of JOINTS) {
    strip(b, S.seal, j - 0.05, j + 0.05, -CLEAR, CLEAR, 0.012);
    for (const k of [-1, 1]) strip(b, S.kerb, j + k * 0.09 - 0.04, j + k * 0.09 + 0.04, -CLEAR, CLEAR, 0.016);
  }
}

type Path = (t: number, out: number, up: number) => P3;
const LEAN = 0.16;
const lean = (h: number) => LEAN * (h / RAIL_H);
const PITCH = 0.115;

/** Box in path coordinates. */
function pbox(b: MeshBuilder, s: Surf, P: Path, t0: number, t1: number, o0: number, o1: number, h0: number, h1: number, skip = 'b') {
  hexa(b, s, [P(t0, o0, h0), P(t1, o0, h0), P(t1, o1, h0), P(t0, o1, h0), P(t0, o0, h1), P(t1, o0, h1), P(t1, o1, h1), P(t0, o1, h1)], skip);
}

/** Tapered blade post leaning outward, with a raked head. */
function post(b: MeshBuilder, P: Path, t: number, w: number) {
  const c = (dt: number, o: number, h: number) => P(t + dt, o, h);
  hexa(b, S.post, [
    c(-w, -0.13, 0), c(w, -0.13, 0), c(w, 0.13, 0), c(-w, 0.13, 0),
    c(-w * 0.8, LEAN - 0.07, RAIL_H - 0.02), c(w * 0.8, LEAN - 0.07, RAIL_H - 0.02), c(w * 0.8, LEAN + 0.08, RAIL_H + 0.06), c(-w * 0.8, LEAN + 0.08, RAIL_H + 0.06)], 'b');
}

/** Balustrade along a path of length `len`; `out` grows away from the walkway. */
function balustrade(b: MeshBuilder, lod: number, P: Path, len: number, step: number) {
  const ts = span(0, len, step);
  const run = (out: number, up: number) => ts.map((t) => P(t, out, up));
  const n = Math.max(1, Math.round(len / POST));
  if (lod === 2) {
    b.shade({ glow: 1.6 }, () => b.sweep(S.steel, run(lean(1.1), 1.05), [[-0.08, -0.12], [0.08, -0.12], [0, 0.1]]));
    return;
  }
  // A second, slightly offset layer thickens each strand of the shared cable shader.
  const h0 = 0.12, h1 = RAIL_H - 0.03;
  for (const k of [0, 0.1]) skin(b, cableSurf, ts.map((t) => [P(t, lean(h0) + k * 0.01, h0), P(t, lean(h1) + k * 0.01, h1)]), { uv: (i, j) => [ts[i], (j ? h1 : h0) + k * PITCH] });
  for (let i = 0; i <= n; i++) {
    const t = (len * i) / n;
    b.shade({ glow: 0.8 }, () => post(b, P, t, lod === 0 ? 0.04 : 0.06));
  }
  // handrail with the LED strip beneath it
  const hr = run(-0.12, 1.0);
  b.sweep(S.steel, hr, lod === 0 ? Array.from({ length: 6 }, (_, i): P2 => [0.035 * Math.cos((i * Math.PI) / 3), 0.035 * Math.sin((i * Math.PI) / 3)]) : [[-0.05, -0.04], [0.05, -0.04], [0, 0.05]], { round: lod === 0 });
  b.sweep(S.led, run(-0.12, 0.955), lod === 0 ? [[-0.022, -0.012], [0.022, -0.012], [0, 0.015]] : [[-0.05, -0.03], [0.05, -0.03], [0, 0.04]]);
  if (lod > 0) return;
  b.shade({ glow: 0.7 }, () => b.sweep(S.kerb, run(0.0, 0.03), [[-0.16, -0.05], [0.16, -0.05], [0.16, 0.03], [-0.16, 0.03]]));

  // Handrail brackets and base plates.
  b.shade({ glow: 0.8 }, () => {
    for (let i = 0; i <= n; i++) {
      const t = (len * i) / n;
      pbox(b, S.post, P, t - 0.015, t + 0.015, -0.12, 0.08, 0.94, 0.975, '');
      pbox(b, S.post, P, t - 0.09, t + 0.09, -0.15, 0.15, 0.06, 0.085);
    }
  });

  b.detail('high', (d) => {
    // Modelled cables over the filtered infill.
    for (let k = 2; k <= 10; k++) {
      const h = k * PITCH;
      d.shade({ glow: 0.25 + 0.6 * Math.exp(-Math.abs(h - 0.95) * 4) }, () => d.sweep(S.steel, run(lean(h), h), [[-0.008, -0.006], [0.008, -0.006], [0, 0.009]]));
    }
  });
  b.detail('ultra', (d) => d.shade({ glow: 0.6 }, () => {
    // Cable ferrules on both faces of each post and anchor bolts.
    for (let i = 0; i <= n; i++) {
      const t = (len * i) / n;
      for (let k = 2; k <= 10; k++) for (const sg of [-1, 1]) {
        const h = k * PITCH;
        rod(d, S.post, P(t + sg * 0.03, lean(h), h), P(t + sg * 0.1, lean(h), h), 0.016, 3);
      }
      for (const sg of [-1, 1]) for (const o of [-0.1, 0.1]) pbox(d, S.steel, P, t + sg * 0.065 - 0.012, t + sg * 0.065 + 0.012, o - 0.012, o + 0.012, 0.085, 0.105);
    }
  }));
}

function rails(b: MeshBuilder, lod: number) {
  const step = [6, 12, 24][lod];
  const side = (sg: number, a: number, c: number) => balustrade(b, lod, (t, out, up) => at(a + t, sg * (RAIL + out), up), c - a, step);
  side(1, 0.3, LEN - 0.3);
  side(-1, 0.3, LINK - LINK_HALF);
  side(-1, LINK + LINK_HALF, LEN - 0.3);
}

function link(b: MeshBuilder, lod: number) {
  const L0 = LINK - LINK_HALF - 0.2, L1 = LINK + LINK_HALF + 0.2;
  const Q = (s: number, t: number, dy = 0): P3 => { const o = -EDGE + 0.05 + (linkReach(s) - 0.4 + EDGE - 0.05) * t; const [x, , z] = at(s, o); return [x, linkY(s, o) + dy, z]; };
  const ss = span(L0, L1, 3);
  skin(b, S.pave, ss.map((s) => [Q(s, 0), Q(s, 1)]), { uv: (i, j) => [LINK + j * 4, ss[i] - LINK] });
  b.shade({ glow: 0.5 }, () => {
    skin(b, S.girder, ss.map((s) => [Q(s, 1, -0.6), Q(s, 0, -0.6)]), { uv: (i, j) => [ss[i], 2 - 1.2 * j] });
    for (const [s, k] of [[L0, -1], [L1, 1]]) {
      const a = at(s), c = at(s + k);
      b.begin(S.fascia);
      face(b, [Q(s, 0), Q(s, 1), Q(s, 1, -0.6), Q(s, 0, -0.6)], [c[0] - a[0], 0, c[2] - a[2]]);
    }
  });
  if (lod < 2) for (const [s, k] of [[LINK - LINK_HALF, -1], [LINK + LINK_HALF, 1]]) {
    const len = -linkReach(s) - RAIL;
    balustrade(b, lod, (t, out, up) => { const o = -RAIL - t, [x, , z] = at(s + k * out, o); return [x, linkY(s, o) + up, z]; }, len, 4);
  }
}

/** Round service covers in the paving and recessed segment joints under the haunches. */
function extras(b: MeshBuilder) {
  b.detail('high', (d) => {
    for (let s = 18; s < LEN - 15; s += 24) {
      const [x, y, z] = at(s, (s / 6) % 8 < 4 ? 1.6 : -1.6);
      d.begin(S.kerb);
      face(d, Array.from({ length: 10 }, (_, i): P3 => [x + 0.07 * Math.cos((i * Math.PI) / 5), y + 0.014, z + 0.07 * Math.sin((i * Math.PI) / 5)]), [0, 1, 0]);
    }
    // Raised nosing along the top of the fascia.
    const ss = span(0.3, LEN - 0.3, 6);
    for (const sg of [1, -1]) d.sweep(S.fascia, ss.map((s) => at(s, sg * (EDGE - 0.01), -0.03)), [[-0.02, -0.03], [0.02, -0.03], [0.02, 0.035], [-0.02, 0.035]]);
    // Movement joints across the haunch webs.
    for (const p of PIERS) for (const dir of [-1, 1]) {
      const s = p + dir * 6;
      for (const sg of [1, -1]) {
        const ts = span(0, 1, 0.125);
        const rows = [s - 0.04, s + 0.04].map((q) => { const r = ts.map((t): P3 => { const [o, dd] = webAt(q, t); return at(q, sg * (o + 0.015), -dd - 0.015); }); return sg > 0 ? r : r.reverse(); });
        skin(d, S.seal, rows, { flip: true });
      }
    }
  });
}

export default defineBuild({
  build(b, lod) {
    girder(b, lod);
    for (const p of PIERS) pier(b, lod, p);
    abutment(b, lod, 0, -1);
    abutment(b, lod, LEN, 1);
    rails(b, lod);
    link(b, lod);
    if (lod === 0) {
      deckFittings(b);
      extras(b);
      // Name plate let into the paving at the Merlion end.
      const s = 7, [x, y, z] = at(s), g = Math.atan((deckY(s + 1) - deckY(s - 1)) / 2);
      b.save().translate(x, y, z).rotateY(heading(s)).rotateX(g);
      bx(b, S.plaque, -2.2, -0.05, -0.4, 2.2, 0.025, 0.4, 'b');
      const signs = SignAtlas.create([{ text: 'JUBILEE BRIDGE', color: '#b89a62', heightM: 0.42, font: 'Georgia, serif', weight: 700, glow: 0.25, glowColor: '#8a6a3a' }]);
      if (signs) {
        b.translate(0, 0.04, 0).rotateX(-Math.PI / 2);
        signs.place(0, 0, 0, 0, Math.PI, 3.9);
        b.add(signs.mesh());
      }
      b.restore();
    }
  },
});
