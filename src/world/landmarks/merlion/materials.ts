import { extendUber, surface, type Glow, type Surface, type SurfaceSpec } from '../_kit/kit';
import { CUB, JET_T, JET_V, JET_VY, ORIGIN, WATER } from './layout';
import { MASTS } from './site';
import type { WaveLook } from './waves';

// lmU0: x = weathering kind (1 paving, 2 stone, 3 metal, 4 mosaic, 5 polished stone), y = strength.
const f2 = (v: number) => v.toFixed(2);
const pars = /* glsl */`
float merF(vec2 p) { return lmN(p) * 0.55 + lmN(p * 2.3 + 7.1) * 0.3 + lmN(p * 5.1 + 3.7) * 0.15; }
// Thin runs of water staining, one per column, each with its own length.
float merRuns(float x, float below, float reach) {
  float c = x / 0.11, id = floor(c), h = lmH(vec2(id, 3.0)), h2 = lmH(vec2(id, 11.0));
  float across = 1.0 - smoothstep(0.1, 0.5, abs(fract(c) - 0.5 + (h2 - 0.5) * 0.3));
  float aa = 1.0 - smoothstep(0.3, 1.0, fwidth(c));
  float grp = smoothstep(0.3, 0.7, lmN(vec2(x * 0.7, 5.0)));
  return mix(0.3, across, aa) * (1.0 - smoothstep(0.0, reach * (0.2 + 0.8 * h * h), below)) * step(0.0, below) * grp;
}
`;
const code = /* glsl */`
float kind = lmU0.x, amt = lmU0.y;
if (kind > 0.5) {
  vec3 P = vLmWorld - vec3(${ORIGIN.map((v) => v.toFixed(2)).join(', ')});
  float wallF = 1.0 - smoothstep(0.5, 0.8, abs(lmWorldN.y));
  vec2 q = vec2(P.x * 0.83 + P.z * 0.56, P.y);
  vec2 g = mix(P.xz, q, step(0.5, wallF));
  float broad = merF(g * 0.3);
  vec3 c = diffuseColor.rgb;
  if (kind < 1.5) {
    // Paving: worn walking lines and slow tonal drift that hides the repeat.
    float worn = smoothstep(0.4, 0.75, merF(P.xz * vec2(0.18, 0.07) + 4.0));
    c *= 0.94 + 0.1 * merF(P.xz * 0.12 + 9.0);
    c = mix(c, c * vec3(1.04, 1.03, 1.01), worn * amt);
    roughnessFactor = clamp(roughnessFactor - worn * 0.14 * amt + (lmN(P.xz * 2.5) - 0.5) * 0.1, 0.45, 1.0);
#if LM_TIER >= 2
    // Each slab a slightly different tone and sheen.
    vec2 s = vLmUv / vec2(1.2, 0.6); s.x += 0.5 * mod(floor(s.y), 2.0);
    float h = lmH(floor(s) + 17.0), aa = 1.0 - smoothstep(0.1, 0.4, fwidth(s.y));
    c *= 1.0 + (h - 0.5) * 0.08 * aa;
    roughnessFactor = clamp(roughnessFactor + (h - 0.5) * 0.12 * aa, 0.45, 1.0);
#endif
#if LM_TIER >= 3
    float grit = lmN(P.xz * 90.0) - 0.5, nr = 1.0 - smoothstep(0.004, 0.015, fwidth(P.x));
    c *= 1.0 + grit * 0.18 * nr;
#endif
  } else if (kind < 2.5) {
    // Stone: damp band above the water, runs below the coping, dirt at the foot.
    float tide = (1.0 - smoothstep(0.1, 0.9 + 0.4 * broad, P.y - (${WATER.toFixed(1)}))) * amt;
    float runs = merRuns(q.x, 0.28 - P.y, 1.6) * wallF * amt;
    float foot = (1.0 - smoothstep(0.0, 0.18 + 0.1 * broad, P.y - 0.1)) * step(0.08, P.y) * wallF * amt;
    c *= 0.96 + 0.08 * broad;
    c = mix(c, c * vec3(0.72, 0.7, 0.66), clamp(runs * 0.6 + foot * 0.6, 0.0, 1.0));
    c = mix(c, c * vec3(0.62, 0.64, 0.58), tide * 0.7);
    roughnessFactor = clamp(roughnessFactor + (broad - 0.5) * 0.16 - tide * 0.3, 0.3, 1.0);
#if LM_TIER >= 2
    float sp = lmN(g * 120.0) - 0.5, nr = 1.0 - smoothstep(0.003, 0.012, fwidth(g.y));
    c *= 1.0 + sp * 0.35 * nr;
    roughnessFactor = clamp(roughnessFactor + sp * 0.1 * nr, 0.3, 1.0);
#endif
  } else if (kind < 3.5) {
    // Metal: handling marks and dust.
    float sm = merF(g * vec2(3.0, 2.0));
    roughnessFactor = clamp(roughnessFactor + (sm - 0.5) * 0.25 * amt + clamp(lmWorldN.y, 0.0, 1.0) * 0.06 * amt, 0.15, 1.0);
    c *= 0.95 + 0.1 * sm;
  } else if (kind < 4.5) {
    // Glazed mosaic: tile-to-tile sheen and a wet foot.
    vec2 t = vLmUv / 0.08;
    float h = lmH(floor(t)), aa = 1.0 - smoothstep(0.3, 1.0, fwidth(t.x));
    float base = distance(P.xz, vec2(${CUB[0].toFixed(2)}, ${CUB[2].toFixed(2)})) < 3.0 ? 0.5 : 0.34;
    float wetF = 1.0 - smoothstep(0.0, 0.25, P.y - base);
    c *= (1.0 + (h - 0.5) * 0.18 * aa) * (1.0 - 0.2 * wetF);
    roughnessFactor = clamp(roughnessFactor + (h - 0.5) * 0.16 * aa + (broad - 0.5) * 0.12 - wetF * 0.1, 0.12, 1.0);
#if LM_TIER >= 2
    // Hand-set tiles lean slightly, so highlights break up.
    vec2 j = (vec2(lmH(floor(t) + 3.1), lmH(floor(t) + 7.7)) - 0.5) * 0.16 * aa;
    normal = normalize(normal + vec3(j, 0.0));
#endif
  } else {
    // Polished black granite with water marks.
    float sm = merF(g * vec2(2.0, 0.8));
    roughnessFactor = clamp(roughnessFactor + (sm - 0.4) * 0.25 * amt, 0.12, 1.0);
    c *= 0.95 + 0.15 * sm;
  }
  diffuseColor.rgb = c;
}
`;
const uber = extendUber({ id: 'merlion-3', pars, code });

// LOD2 has no room for a third draw call, so its jet shares the opaque material: a camera-facing ribbon with dithered edges.
// Its vertices carry uv.x = 10000 + side and uv.y = progress along the arc.
const far = extendUber({
  id: 'merlion-3-far',
  pars: pars + /* glsl */`
float merPool(vec2 p, vec2 c, float r) { vec2 d = (p - c) / r; return exp(-dot(d, d)); }
`,
  vertex: /* glsl */`
if (lmUv.x > 9000.0) {
  float t = lmUv.y * ${JET_T.toFixed(4)};
  vec3 T = normalize(vec3(${f2(JET_V)}, ${f2(JET_VY)} - 9.81 * t, 0.0));
  vec3 V = normalize((inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - position);
  vec3 S = cross(T, V);
  S = length(S) > 1e-3 ? normalize(S) : vec3(0.0, 0.0, 1.0);
  transformed += S * (lmUv.x - 10000.0) * (0.22 + 0.6 * lmUv.y);
}`,
  code: /* glsl */`
if (lmU0.x > 5.5) {
  float x = vLmUv.x - 10000.0, s = vLmUv.y, flow = s - uLmTime / ${JET_T.toFixed(3)};
  float n = lmN(vec2(x * 2.5, flow * 16.0));
  float cov = (1.0 - smoothstep(0.1, 1.0, abs(x) + (n - 0.5) * 0.5)) * mix(1.15, 0.6, s) * (1.0 - smoothstep(0.85, 1.0, s));
  float dith = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (cov < dith) discard;
  vec3 tint = mix(vec3(0.9, 0.94, 0.97), vec3(1.0, 0.9, 0.78), uLmNight);
  diffuseColor.rgb = tint * mix(0.7, 0.12, uLmNight);
  roughnessFactor = 1.0;
  totalEmissiveRadiance = tint * (0.5 * (1.0 - uLmNight) + 0.8 * (0.05 + 0.95 * (1.0 - s) * (1.0 - s)) * uLmNight * uLmGlow);
} else if (lmU0.x > 0.5 && lmU0.x < 2.5) {
  // Pools under the masts and around the statue, dark ground between them.
  vec2 p = vLmWorld.xz - vec2(${f2(ORIGIN[0])}, ${f2(ORIGIN[2])});
  float k = merPool(p, vec2(0.0), 7.0) + 0.6 * merPool(p, vec2(${f2(CUB[0])}, ${f2(CUB[2])}), 4.0);
${MASTS.map(([x, z]) => `  k += merPool(p, vec2(${f2(x)}, ${f2(z)}), 8.0);`).join('\n')}
  float steps = 0.35 * smoothstep(0.3, 0.8, sin(p.y * 1.05)) * step(0.0, p.x);
  totalEmissiveRadiance *= 0.15 + 5.0 * min(k, 1.2) + 3.0 * steps;
}`,
});
const farOf = new Map<Surface, Surface>();
/** Moves every surface of the LOD2 build onto the distant material. */
export function farSurface(s: Surface): Surface {
  if (s.uber !== uber) return s;
  let f = farOf.get(s);
  if (!f) farOf.set(s, (f = surface({ ...s.spec, uber: far })));
  return f;
}
export const FAR_JET = surface({ color: 0xffffff, roughness: 1, variation: 0, wet: 0, params: [6, 0, 0, 0], uber: far, bake: false });

// Faint fallback for LOD2 and for when the bake is missing.
const wash: Glow = { mode: 'emit', color: 0xffe2bc, intensity: 0.008 };
const none = { color: 0, intensity: 0 };
const S = (s: SurfaceSpec, kind = 0, amt = 1) => surface({ ...s, params: [kind, amt, 0, 0], uber });
const lit = (s: SurfaceSpec, kind: number, density = 1, amt = 1) => S({ glow: wash, ...s, bake: { keep: 0, emit: none, density, ...(s.bake || {}) } }, kind, amt);

export const M = {
  paving: lit({ color: 0x918c84, roughness: 0.82, scan: 'paving', scanScale: 2.4, scanMacro: 0.6 }, 1),
  band: lit({ color: 0x6e6a64, roughness: 0.65, scan: 'granite' }, 1),
  pale: lit({ color: 0xb4afa5, roughness: 0.68, scan: 'granite' }, 1, 1, 0.6),
  tread: lit({ color: 0xa09c94, pattern: 'stone', cell: [1.2, 0.48], roughness: 0.78, variation: 0.3, grime: 0.35, scan: 'granite' }, 2),
  riser: lit({ color: 0x8c887f, pattern: 'stone', cell: [1.2, 0.36], roughness: 0.82, variation: 0.3, grime: 0.5, scan: 'granite' }, 2),
  granite: lit({ color: 0x918a7c, roughness: 0.85, scan: 'granite', scanStrength: 1.2 }, 2, 1.3),
  graniteFar: lit({ color: 0x8a8376, pattern: 'stone', cell: [0.75, 0.38], roughness: 0.85, variation: 0.5, relief: 1.3, grime: 0.6, scan: 'granite' }, 2),
  block: S({ color: 0x918a7c, roughness: 0.85, scan: 'granite', scanStrength: 1.2, glow: { mode: 'flood', color: 0xffe2bc, intensity: 0.025, base: -1, reach: 3, floor: 0.3 }, bake: { density: 0, opacity: 0 } }, 2),
  joint: S({ color: 0x4a463f, roughness: 0.9, bake: { density: 0, opacity: 0 } }),
  quay: S({ color: 0x7d786e, pattern: 'stone', cell: [1.4, 0.6], roughness: 0.85, variation: 0.5, grime: 0.7, scan: 'granite', bake: { density: 0.4 } }, 2),
  coping: lit({ color: 0x85817a, pattern: 'stone', cell: [1.0, 0.5], roughness: 0.62, variation: 0.3, scan: 'granite' }, 2, 1, 0.5),
  kerb: lit({ color: 0x8e8b85, pattern: 'panels', cell: [0.6, 0.6], roughness: 0.72, variation: 0.3, scan: 'granite' }, 2),
  concrete: S({ color: 0x8a867f, roughness: 0.85, scan: 'concrete', bake: { density: 0.6 } }, 2),
  under: S({ color: 0x3c3a37, roughness: 0.9, scan: 'concrete', bake: { density: 0.3 } }),
  steel: S({ color: 0xb8bcc0, metalness: 0.9, roughness: 0.36, scan: 'metal-brushed', glow: { mode: 'emit', color: 0xffe8cc, intensity: 0.03 }, bake: { density: 0, opacity: 0.4, emit: none } }, 3),
  wire: S({ color: 0xa8acb0, metalness: 0.9, roughness: 0.38, glow: { mode: 'emit', color: 0xffe8cc, intensity: 0.025 }, bake: { density: 0, opacity: 0.1, emit: none } }, 3),
  mast: S({ color: 0xb9bcbc, metalness: 0.3, roughness: 0.5, scan: 'metal-painted', bake: { density: 0, opacity: 0.6 } }, 3),
  darkMetal: S({ color: 0x3a3c3e, roughness: 0.5, metalness: 0.6, scan: 'metal-painted', bake: { density: 0, opacity: 0.5 } }, 3),
  grate: S({ color: 0x4b4a47, pattern: 'louvres', cell: [0.05, 0.3], metalness: 0.6, roughness: 0.55, bake: { density: 0.5 } }),
  timber: S({ color: 0x8a5a38, roughness: 0.62, scan: 'timber', scanScale: 1, glow: { mode: 'flood', color: 0xffe2bc, intensity: 0.08, floor: 1, reach: 0.1 }, bake: { density: 0 } }, 3, 0.6),
  soil: S({ color: 0x3d3226, roughness: 1, scan: 'concrete', scanScale: 0.8, bake: { density: 0.5 } }),
  clay: S({ color: 0x8e4e36, roughness: 0.8, scan: 'render', scanScale: 1, bake: { density: 0 } }),
  panel: S({ color: 0x2c3034, roughness: 0.4, metalness: 0.4, bake: { density: 0 } }, 3),
  signRed: S({ color: 0x9c2f33, roughness: 0.5, metalness: 0.1, bake: { density: 0 } }, 3),
  spotGlow: S({ color: 0xbfbcb4, roughness: 0.2, glow: { mode: 'emit', color: 0xfff0d8, intensity: 2.2 }, bake: { emit: none, density: 0, opacity: 0 } }),
  led: S({ color: 0x8a8680, glow: { mode: 'emit', color: 0xffe2c0, intensity: 1.8 }, bake: { density: 0, opacity: 0 } }),
  pool: S({ color: 0x1e2c30, pattern: 'water', bake: { light: 0.4 } }),
  blackStone: S({ color: 0x3b3b3c, pattern: 'stone', cell: [0.8, 0.4], roughness: 0.3, scan: 'granite', scanStrength: 0.5 }, 5),
};

// Glazed mosaic; the per-vertex glow shapes grazing light along the crests where no bake applies.
const tiles = (light: number) => (color: number) => S({
  color, pattern: 'tiles', cell: [0.08, 0.08], roughness: 0.3, variation: 0.4, relief: 0.3,
  glow: { mode: 'flood', color: light, intensity: 0.26, floor: 1, reach: 0.1 }, bake: { keep: 0.25, density: 2.5 },
}, 4);
const t = tiles(0xf0e4d4);
const cobalt = t(0x4a5e9c), royal = t(0x5674ac), azure = t(0x6896b8), teal = t(0x5e98a0), deep = t(0x48588e), pale = t(0xa8acae), mist = t(0x8a9cae);
export const WAVES: WaveLook = {
  sets: [
    { top: cobalt, bands: [[royal, 0.1], [pale, 0.07], [azure, 0.12], [mist, 0.06], [cobalt, 0]] },
    { top: teal, bands: [[azure, 0.1], [mist, 0.06], [cobalt, 0.14], [royal, 0]] },
    { top: royal, bands: [[pale, 0.07], [teal, 0.12], [azure, 0.1], [pale, 0.05], [cobalt, 0]] },
    { top: azure, bands: [[cobalt, 0.12], [pale, 0.06], [royal, 0.12], [teal, 0]] },
    { top: mist, bands: [[royal, 0.1], [azure, 0.1], [pale, 0.07], [deep, 0]] },
  ],
};
const u = tiles(0xffe0c0), navy = u(0x2a3478), slate = u(0x6f7488), indigo = u(0x232c6a);
export const CUB_WAVES: WaveLook = {
  sets: [
    { top: navy, bands: [[slate, 0.1], [indigo, 0]] },
    { top: slate, bands: [[navy, 0.12], [indigo, 0]] },
  ],
};
