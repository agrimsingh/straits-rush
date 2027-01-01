import { extendUber, surface, type SurfaceSpec } from '../_kit/kit';
import { ORIGIN } from './layout';

// lmU0: x = weathering kind (1 render, 2 stone, 3 paint, 4 paving, 5 roof, 6 smooth), y = height of the ledge above, z = strength.
const uber = extendUber({
  id: 'smt-3',
  pars: /* glsl */`
float smtF(vec2 p) { return lmN(p) * 0.55 + lmN(p * 2.3 + 7.1) * 0.3 + lmN(p * 5.1 + 3.7) * 0.15; }
// Thin rain runs: one per 9 cm column, each with its own length.
float smtRuns(float x, float below, float reach) {
  float c = x / 0.09, id = floor(c), h = lmH(vec2(id, 3.0)), h2 = lmH(vec2(id, 11.0));
  float across = 1.0 - smoothstep(0.1, 0.5, abs(fract(c) - 0.5 + (h2 - 0.5) * 0.3));
  float len = reach * (0.15 + 0.85 * h * h);
  float aa = 1.0 - smoothstep(0.3, 1.0, fwidth(c));
  float group = smoothstep(0.35, 0.7, lmN(vec2(x * 0.8, 5.0)));
  return mix(0.3, across, aa) * (1.0 - smoothstep(0.0, len, below)) * step(0.0, below) * group;
}
`,
  code: /* glsl */`
float kind = lmU0.x, top = lmU0.y, amt = lmU0.z;
if (kind > 0.5) {
  float y = vLmWorld.y - ${ORIGIN[1].toFixed(1)};
  vec2 q = vec2(vLmWorld.x * 0.83 + vLmWorld.z * 0.56, y);
  float wallF = 1.0 - smoothstep(0.5, 0.8, abs(lmWorldN.y));
  float broad = smtF(q * 0.25);
  float fine = lmN(q * 14.0) * 0.5 + lmN(q * 41.0) * 0.5;
  float foot = (1.0 - smoothstep(0.0, 0.35 + 0.25 * broad + 0.08 * fine, y)) * wallF;
  float runs = top > 0.0 ? smtRuns(q.x, top - y, 1.5) * wallF : 0.0;
  float dirt = clamp(foot * 0.7 + runs * 0.8, 0.0, 1.0) * amt;
  vec3 c = diffuseColor.rgb * (0.97 + 0.06 * broad);
  if (kind < 1.5) {
    c = mix(c, c * vec3(0.7, 0.67, 0.62), dirt * 0.7);
    // grime rubbed in at shoulder height
    float ry = (y - 1.25) / 0.3; float rub = exp(-ry * ry) * smoothstep(0.4, 0.8, lmN(vec2(q.x * 0.6, 2.0)));
    c *= 1.0 - 0.06 * rub * wallF * amt;
    roughnessFactor = clamp(roughnessFactor + (broad - 0.5) * 0.15 + dirt * 0.1 - rub * 0.12, 0.3, 1.0);
#if LM_TIER >= 2
    // roller marks and repainted patches, each with a slightly different sheen
    vec2 pc = vec2(q.x / 2.6, y / 1.4); float ph = lmH(floor(pc) + 8.0);
    float roll = lmN(vec2(q.x * 5.0, q.y * 1.2)) - 0.5;
    c *= 0.985 + 0.03 * ph + roll * 0.02;
    roughnessFactor = clamp(roughnessFactor + (ph - 0.5) * 0.12 + roll * 0.1, 0.4, 1.0);
#endif
  } else if (kind < 2.5) {
    // dressed granite: each block its own tone and polish
    vec2 cell = vec2(q.x / 0.9, y / 0.45); cell.x += 0.5 * mod(floor(cell.y), 2.0);
    float h = lmH(floor(cell));
    vec2 e = abs(fract(cell) - 0.5); vec2 fw = fwidth(cell);
    float joint = max(smoothstep(0.5 - 0.008 - fw.x, 0.5, e.x), smoothstep(0.5 - 0.016 - fw.y, 0.5, e.y)) * (1.0 - smoothstep(0.05, 0.2, fw.y)) * wallF;
    c *= (0.93 + 0.14 * h) * (1.0 - 0.4 * joint);
    c = mix(c, c * 1.25 + 0.008, runs * 0.5 * amt);
    roughnessFactor = clamp(roughnessFactor + (h - 0.5) * 0.12 + joint * 0.4 + dirt * 0.2, 0.12, 1.0);
#if LM_TIER >= 2
    // crystalline speckle
    float sp = lmN(q * 160.0) - 0.5, near = 1.0 - smoothstep(0.003, 0.012, fwidth(q.y));
    c *= 1.0 + sp * 0.5 * near;
    roughnessFactor += sp * 0.12 * near;
#endif
  } else if (kind < 3.5) {
    // sun-faded paint, strongest on faces turned to the sky
    float fade = clamp(0.3 + 0.5 * lmWorldN.y + (smtF(q * 0.8 + 3.0) - 0.5) * 0.6, 0.0, 1.0);
    c = mix(c, mix(c, vec3(dot(c, vec3(0.33))), 0.4) * 1.12, fade * 0.4 * amt);
    c *= 1.0 - 0.25 * dirt;
    roughnessFactor = clamp(roughnessFactor + (broad - 0.5) * 0.2 + fade * 0.12, 0.2, 1.0);
#if LM_TIER >= 3
    // brush marks in the paint
    float brush = lmN(vec2(q.x * 3.0, q.y * 60.0)) - 0.5;
    roughnessFactor = clamp(roughnessFactor + brush * 0.12, 0.25, 1.0);
    c *= 1.0 + brush * 0.05;
#endif
  } else if (kind > 7.5) {
    // painted scales on the domes, in alternating coloured columns
    vec2 g = vLmUv / vec2(0.16, 0.13);
    float col = mod(floor(g.x), 4.0);
    vec3 pal = col < 1.0 ? vec3(0.55, 0.12, 0.10) : col < 2.0 ? vec3(0.62, 0.58, 0.52) : col < 3.0 ? vec3(0.10, 0.22, 0.50) : vec3(0.65, 0.42, 0.10);
    vec2 f = fract(g) - vec2(0.5, 0.6);
    float edge = smoothstep(0.3, 0.5, length(f));
    float aa = 1.0 - smoothstep(0.25, 0.8, fwidth(g.x));
    c = mix(vec3(0.36, 0.24, 0.26), pal * (1.0 - 0.45 * edge), aa) * diffuseColor.rgb;
  } else if (kind > 6.5) {
    // coated roof and tensile cloth: broad soft mottling and seams
    vec2 g = vLmWorld.xz;
    c *= 0.94 + 0.1 * smtF(g * 0.35);
    float seam = abs(fract((g.x * 0.99 + g.y * 0.12) / 3.0) - 0.5);
    c *= 1.0 - 0.08 * amt * smoothstep(0.48, 0.5, seam);
  } else if (kind > 5.5) {
    // smooth surfaces: smudges, dust and handling marks
    vec2 g = mix(q, vLmWorld.xz, 1.0 - wallF);
    float smudge = smtF(g * vec2(2.5, 1.6));
    float dust = clamp(lmWorldN.y, 0.0, 1.0) * 0.15 + (1.0 - smoothstep(0.0, 0.6, y)) * wallF * 0.12;
    roughnessFactor = clamp(roughnessFactor + (smudge - 0.5) * 0.3 * amt + dust * amt, 0.06, 1.0);
    c *= 0.94 + 0.12 * smudge;
#if LM_TIER >= 2
    roughnessFactor = clamp(roughnessFactor + (lmN(g * vec2(30.0, 4.0)) - 0.5) * 0.08, 0.06, 1.0);
#endif
  } else if (kind < 4.5) {
    vec2 g = vLmWorld.xz;
    float worn = smoothstep(0.35, 0.75, smtF(g * 0.4));
    c *= 0.93 + 0.12 * smtF(g * 0.22 + 9.0);
    roughnessFactor = clamp(roughnessFactor - worn * 0.15 * amt + (lmN(g * 3.0) - 0.5) * 0.1, 0.4, 1.0);
  } else {
    // roof membrane laps and ponding stains
    vec2 g = vLmWorld.xz;
    float lap = abs(fract((g.x * 0.92 + g.y * 0.39) / 1.0) - 0.5);
    float pond = smoothstep(0.5, 0.75, smtF(g * 0.18 + 4.0));
    c *= (1.0 - 0.12 * smoothstep(0.46, 0.5, lap)) * (1.0 - 0.22 * pond);
    roughnessFactor -= pond * 0.2;
  }
  diffuseColor.rgb = c;
}
`,
});

const none = { color: 0, intensity: 0 };
const S = (s: SurfaceSpec, p: number[] = [0, 0, 0]) => surface({ variation: 0.15, realism: 0, ...s, params: p, uber });
/** Fine trim stays out of the lightmap. */
const fine = (s: SurfaceSpec, p?: number[]) => S({ ...s, bake: { density: 0, opacity: 0.5, ...(s.bake || {}) } }, p);
const dim = (i: number) => ({ mode: 'flood' as const, color: 0xffd8a8, intensity: i, floor: 1, reach: 0.1 });

export const M = {
  wall: S({ color: 0xd2c9b6, roughness: 0.82, scan: 'render', scanStrength: 0.4, glow: dim(0.03), bake: { keep: 0, density: 1.4 } }, [1, 2.3, 1]),
  wallTall: S({ color: 0xd2c9b6, roughness: 0.82, scan: 'render', scanStrength: 0.4, glow: dim(0.03), bake: { keep: 0, density: 0.8 } }, [1, 0, 0.8]),
  flank: S({ color: 0xd4cbb8, roughness: 0.8, scan: 'render', scanStrength: 0.4, glow: dim(0.05), bake: { keep: 0, density: 1.6 } }, [1, 3.1, 0.7]),
  trim: S({ color: 0xc8c0ac, roughness: 0.75, scan: 'cast-stone', scanStrength: 0.7, glow: dim(0.03), bake: { keep: 0, density: 0.7 } }, [1, 0, 0.6]),
  trimFine: fine({ color: 0xc8c0ac, roughness: 0.75, scan: 'cast-stone', glow: dim(0.03) }),
  red: S({ color: 0xa84a36, roughness: 0.68, scan: 'render', scanScale: 2, scanStrength: 0.6, glow: dim(0.04), bake: { keep: 0 } }, [3, 0, 1]),
  redFine: fine({ color: 0xa84a36, roughness: 0.65, scan: 'metal-painted', glow: dim(0.05) }, [3, 0, 0.8]),
  niche: S({ color: 0x6e2c24, roughness: 0.68, scan: 'render', scanScale: 1.5, bake: { density: 1.2, ao: 0.4 } }, [3, 0, 0.8]),
  stone: S({ color: 0x5c6066, roughness: 0.55, scan: 'granite', scanStrength: 0.8, glow: dim(0.08), bake: { keep: 0, density: 1.8 } }, [2, 4.8, 0.8]),
  stoneTrim: S({ color: 0x62666c, roughness: 0.5, scan: 'granite', scanStrength: 0.6, glow: dim(0.08), bake: { keep: 0, density: 1.2 } }, [3, 0, 0.5]),
  door: S({ color: 0x4a2418, roughness: 0.48, scan: 'timber', scanScale: 1, glow: dim(0.12), bake: { keep: 0.3, density: 1.5 } }, [6, 0, 1]),
  doorFine: fine({ color: 0x55291a, roughness: 0.46, scan: 'timber', glow: dim(0.12) }, [6, 0, 1]),
  brass: fine({ color: 0xb49458, metalness: 1, roughness: 0.36, glow: { mode: 'emit', color: 0xffc070, intensity: 0.04 }, bake: { emit: none } }, [6, 0, 1]),
  gold: fine({ color: 0xb89a58, metalness: 1, roughness: 0.36 }, [6, 0, 1]),
  dark: S({ color: 0x2a2624, roughness: 0.8, bake: { density: 0.5 } }),
  pave: S({ color: 0x9a6a58, pattern: 'tiles', cell: [0.3, 0.3], roughness: 0.7, variation: 0.35, relief: 0.6, scan: 'concrete', scanStrength: 0.6, bake: { density: 0.8 } }, [4, 0, 1]),
  court: S({ color: 0xa09a8e, roughness: 0.75, scan: 'paving', bake: { density: 0.35 } }, [4, 0, 1]),
  roof: S({ color: 0x9a9a96, roughness: 0.85, scan: 'membrane', bake: { density: 0.25 } }, [5, 0, 1]),
  green: S({ color: 0x74886e, roughness: 0.8, scan: 'render', scanStrength: 0.4, bake: { density: 0.4 } }, [7, 0, 0.5]),
  cloth: S({ color: 0xcfcac2, roughness: 0.85, glow: dim(0.04), bake: { keep: 0, density: 0.3 } }, [7, 0, 1]),
  metal: fine({ color: 0x8a8c8c, metalness: 0.8, roughness: 0.42, scan: 'metal-brushed' }, [6, 0, 1]),
  iron: fine({ color: 0x3a3c3c, metalness: 0.6, roughness: 0.45, scan: 'metal-painted' }),
  glass: S({ color: 0x2c3236, roughness: 0.14, metalness: 0.6, bake: { density: 0.5 } }, [6, 0, 0.5]),
  shutter: S({ color: 0x6e2e28, color2: 0x3a1c18, pattern: 'louvres', cell: [1, 0.08], fill: [0.7, 1], roughness: 0.5, bake: { density: 0.8 } }),
  inside: S({ color: 0xc8b898, roughness: 0.7, wet: 0, indoor: 0.7, ambient: 0xffd8a8, ambientIntensity: 0.35, bake: { density: 0.6 } }),
  insideRed: fine({ color: 0x9a4030, roughness: 0.6, wet: 0, indoor: 0.7, ambient: 0xffd8a8, ambientIntensity: 0.5 }),
  ceiling: S({ color: 0x6a7a90, color2: 0xb08850, pattern: 'panels', cell: [1.2, 1.2], roughness: 0.7, wet: 0, indoor: 0.7, ambient: 0xffd8a8, ambientIntensity: 0.4, bake: { density: 0.5 } }),
  floorIn: S({ color: 0x8a8478, roughness: 0.32, scan: 'granite', wet: 0, indoor: 0.6, ambient: 0xffd8a8, ambientIntensity: 0.4, bake: { density: 0.6 } }, [6, 0, 0.6]),
  lamp: fine({ color: 0xd8d4c8, roughness: 0.3, glow: { mode: 'emit', color: 0xffe6c8, intensity: 1.6, day: 0.05 }, bake: { opacity: 0, emit: none } }),
  lampIn: fine({ color: 0xd8d4c8, glow: { mode: 'emit', color: 0xffd8a0, intensity: 2, day: 0.6 }, bake: { opacity: 0, emit: none } }),
  festoonA: fine({ color: 0xb8b0a4, glow: { mode: 'emit', color: 0xc070c8, intensity: 2.4 }, bake: { opacity: 0, emit: none } }),
  festoonB: fine({ color: 0xb8b0a4, glow: { mode: 'emit', color: 0x6888d8, intensity: 2.4 }, bake: { opacity: 0, emit: none } }),
  dome: S({ color: 0xe0d8d0, roughness: 0.7, bake: { density: 0.6 } }, [8, 0, 0]),
  accent: [0x3a5e96, 0x3f8468, 0xb85a68, 0xc09038].map((color) => fine({ color, roughness: 0.6, scan: 'render', scanScale: 1 })),
  plinth: S({ color: 0x4a4c50, roughness: 0.5, scan: 'granite', bake: { density: 0.5 } }),
  soil: S({ color: 0x3e3428, roughness: 1, scan: 'concrete', bake: { density: 0.3 } }),
  plaque: fine({ color: 0x8a6a40, metalness: 0.7, roughness: 0.45 }, [6, 0, 1]),
  board: fine({ color: 0x8e8c84, roughness: 0.4 }),
  marigold: fine({ color: 0xc88a28, roughness: 0.8 }),
  jasmine: fine({ color: 0xcfcabb, roughness: 0.8 }),
  bin: fine({ color: 0x2f5a40, roughness: 0.6, scan: 'metal-painted' }, [3, 0, 0.6]),
  cable: fine({ color: 0x4a3a34, roughness: 0.7 }),
  pipe: fine({ color: 0xb4aea2, roughness: 0.6 }),
  rubber: fine({ color: 0x2e2c2a, roughness: 0.8 }),
  canopy: fine({ color: 0x4a5050, roughness: 0.5, metalness: 0.3 }, [6, 0, 1]),
  far: S({ color: 0x8a7a70, color2: 0x5a6070, pattern: 'tiles', cell: [0.5, 0.7], variation: 0.8, glow: dim(0.15) }),
};
