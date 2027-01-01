import { extendUber, surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { CM_GLASS_CODE, CM_GLASS_PARS, CM_GLASS_U, CM_LIT, CM_STEEL_CODE, CM_STEEL_PARS, CM_STEEL_U } from './conservatories-mat';

/** 1 while the Flower Dome gate is open. */
export const doorOpen = { value: 0 };

// Transparent surfaces. lmU0.x selects the role: 0 shell glazing, 1 clear glazing, 2 falling water, 3 mist,
// 4 plain pane in modelled frames, 5 the same on the doors that open with the gate.
// Shell: vLmInfo.y = night glow, vLmInfo.z = warmth. vLmUv.x is offset in 500 m steps:
// step % 200 = metres along the arc where shade sails end, +200 for dense sails.
const glassUber = extendUber({
  id: 'fdcf-glass', pass: 'glass', probes: false,
  uniforms: { uFdOpen: doorOpen, ...CM_GLASS_U },
  pars: 'uniform float uFdOpen;\n' + CM_GLASS_PARS,
  code: /* glsl */`
  vec3 gV = normalize(vViewPosition);
  float ndv = clamp(dot(lmN0, gV), 0.0, 1.0);
  float night = uLmNight;
  int role = int(lmU0.x + 0.5);
  lmAO = 1.0;
  // lmU0.w marks glazing the night layer replaces.
  if (role == 2 || role == 3 || (role == 1 && lmU0.w > 0.5)) { if (cmOn()) discard; }
  if (role == 2) {
    // Falling water: uv.x across the stream in metres, uv.y 0..1 down the fall. vLmInfo.y = across 0..1.
    float t = vLmUv.y, x = vLmUv.x;
    float fallT = sqrt(t + 0.04) * 14.0 - uLmTime * 2.4;
    float a = lmN(vec2(x * 4.0, fallT)) * 0.45 + lmN(vec2(x * 11.0, fallT * 2.3 + 4.0)) * 0.3 + lmN(vec2(x * 1.3 + 7.0, fallT * 0.4)) * 0.25;
    float across = abs(vLmInfo.y * 2.0 - 1.0);
    float body = 1.0 - smoothstep(0.1, 0.95, across + (lmN(vec2(x * 1.5, fallT * 0.5)) - 0.5) * 0.8);
    float strands = smoothstep(0.38, 0.72, a + 0.12 * (1.0 - t));
    diffuseColor.rgb = vec3(0.6, 0.65, 0.67);
    diffuseColor.a = body * (0.1 + 0.6 * strands) * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.93, 1.0, t)) * lmU0.y * smoothstep(0.05, 0.4, abs(dot(lmN0, gV)));
    roughnessFactor = 0.6; metalnessFactor = 0.0;
    totalEmissiveRadiance = vec3(0.85, 0.92, 1.0) * (0.1 + night * (0.08 + 0.3 * t * t)) * (0.3 + strands) * uLmGlow;
  } else if (role == 3) {
    vec2 c = vLmUv * 2.0 - 1.0;
    float n = lmN(c * 2.5 + vec2(uLmTime * 0.25, -uLmTime * 0.4) + vLmInfo.z * 9.0) * 0.6 + lmN(c * 6.0 - uLmTime * 0.3) * 0.4;
    diffuseColor.rgb = vec3(0.7, 0.74, 0.76);
    diffuseColor.a = (1.0 - smoothstep(0.1, 1.0, length(c) + (n - 0.5) * 0.6)) * 0.4 * lmU0.y * smoothstep(0.1, 0.5, ndv);
    roughnessFactor = 1.0; metalnessFactor = 0.0;
    totalEmissiveRadiance = vec3(0.8, 0.88, 1.0) * (0.1 + 0.12 * night) * uLmGlow;
  } else if (role >= 4) {
    if (role == 5 && uFdOpen > 0.5) discard;
    // Hand marks around handle height and dust along the sill.
    float smudge = lmN(vLmUv * vec2(2.2, 3.0)) * (1.0 - smoothstep(0.2, 0.7, abs(vLmUv.y - 1.2)));
    float dust = 1.0 - smoothstep(0.0, 0.35, vLmUv.y);
    float fr = pow(1.0 - ndv, 3.0);
    diffuseColor.rgb = vLmColor.rgb; metalnessFactor = 0.3;
    roughnessFactor = 0.1 + 0.12 * smudge + 0.2 * dust;
    diffuseColor.a = (0.14 + 0.5 * fr) * mix(1.0, 0.6, night) + 0.04 * smudge + 0.12 * dust;
    totalEmissiveRadiance = vec3(0.0);
  } else {
  float reach = floor((vLmUv.x + 100.0) / 500.0);
  float fres = pow(1.0 - ndv, 3.0);
  float cmBay = role == 1 ? 0.0 : floor((vLmUv.y + 200.0) / 1000.0);
  vec2 gu = vec2(vLmUv.x - reach * 500.0, vLmUv.y - cmBay * 1000.0);
  bool clear = role == 1;
  vec2 cellS = clear ? lmU0.yz : vec2(2.5, 1.75);
  vec2 gg = gu / cellS, gw = max(fwidth(gg), vec2(1e-4)), gf = abs(fract(gg) - 0.5);
  float gaa = 1.0 - smoothstep(0.25, 0.8, max(gw.x, gw.y));
  vec2 half_ = clear ? vec2(0.485, 0.49) : vec2(0.47, 0.455);
  vec2 gl = clamp((half_ - gf) / gw + 0.5, 0.0, 1.0);
  float glassK = mix(4.0 * half_.x * half_.y, gl.x * gl.y, gaa);
  float gr = lmH(floor(gg));
  // Broad, slow variation keeps reflections coherent.
  float broad = lmN(vLmWorld.xz * 0.045 + vLmWorld.y * 0.03);
  // Neighbouring panes differ slightly in tint and sit a little out of plane.
  float gr2 = lmH(floor(gg) + 7.3);
  vec3 tintC = vLmColor.rgb * (0.93 + 0.14 * broad + 0.1 * (gr - 0.5) * gaa) * mix(vec3(1.0), vec3(0.97, 1.0, 1.04), gr2 * gaa);
  if (clear) {
    diffuseColor.rgb = mix(vec3(0.2, 0.22, 0.22), tintC, glassK);
    diffuseColor.a = mix(0.7, (0.07 + 0.38 * fres) * mix(1.0, 0.7, night), glassK);
    metalnessFactor = 0.35; roughnessFactor = mix(0.5, 0.1, glassK);
    totalEmissiveRadiance = vec3(0.0);
  } else {
  float pane = gl_FrontFacing ? mix(0.68, 0.94, smoothstep(0.0, 0.7, fres + 0.1)) : mix(0.06, 0.28, fres);
  pane *= mix(1.0, 0.27, night);
  // Rain leaves faint run-off streaks and a film of dust on the lowest panes.
  float streak = lmN(vec2(gu.x * 1.7, gu.y * 0.12)) * lmN(vec2(gu.x * 0.21 + 3.0, gu.y * 0.05));
  float film = (1.0 - smoothstep(0.0, 5.0, gu.y)) * 0.6 + streak * 0.5;
  // Each sail is one triangle spanning the bay between two arches; gu.x runs 0..10 across a bay.
  vec2 sg = vec2(gu.x / 10.0, gu.y / 9.0);
  float row = floor(sg.y);
  vec2 sf = fract(sg);
  if (mod(row, 2.0) > 0.5) sf.x = 1.0 - sf.x;
  float tri = step(sf.x, sf.y);
  float edge = min(min(min(sf.x, sf.y), min(1.0 - sf.x, 1.0 - sf.y)), abs(sf.x - sf.y) * 0.7);
  float cover = (reach > 199.5 ? 0.75 : 0.35) * mix(1.0, 0.0, step(0.5, night));
  float lim = mod(reach, 200.0);
  float zone = step(9.0, gu.y) * step(gu.y, floor(lim / 9.0) * 9.0) * step(1.0, reach);
  // Sails open in runs of neighbouring bays; lim carries a little per-bay variation.
  float on = step(lmH(vec2(row, tri * 17.0 + floor(mod(lim, 3.0)) * 5.0)), cover) * zone;
  float saa = 1.0 - smoothstep(0.6, 1.6, max(gw.x, gw.y));
  float sail = mix(cover * zone * 0.85, on * smoothstep(0.02, 0.035, edge), saa);
  // Dark capping outside, pale gridshell inside.
  vec3 frameC = gl_FrontFacing ? vec3(0.05, 0.065, 0.075) : vec3(0.36, 0.38, 0.38);
  tintC = mix(tintC, vec3(0.3, 0.3, 0.28), film * 0.18 * (1.0 - night));
  diffuseColor.rgb = mix(mix(frameC, tintC, glassK), vec3(0.4, 0.42, 0.42) * (0.92 + 0.12 * lmH(vec2(row, tri))), sail * 0.75);
  diffuseColor.a = mix(mix(gl_FrontFacing ? mix(0.9, 0.6, night) : 0.7, pane + film * 0.05 * (1.0 - night), glassK), 0.85, sail * (gl_FrontFacing ? 0.7 : 0.5));
  metalnessFactor = mix(0.2, gl_FrontFacing ? mix(0.55, 0.8, fres) : 0.25, glassK) * (1.0 - sail * 0.8);
  float pr = 0.13 + 0.1 * gr * gaa + 0.05 * (1.0 - gaa) + 0.14 * film;
  vec2 tilt = (vec2(gr, gr2) - 0.5) * 0.022 * gaa + vec2(broad - 0.5, 0.0) * 0.01;
#if LM_TIER >= 2
  // Roller waves in toughened glass.
  vec2 pw = fract(gg) - 0.5;
  tilt += vec2(sin(pw.x * 9.0 + gr * 6.0) * 0.004, pw.y * 0.012) * gaa;
  pr += 0.05 * lmN(gu * 3.0) * gaa;
#endif
  roughnessFactor = mix(0.55, pr, glassK) + sail * 0.25;
  normal = normalize(lmN0 + lmTg * tilt.x + lmBt * tilt.y);
  vec3 lamp = mix(vec3(1.0, 0.94, 0.86), vec3(1.0, 0.72, 0.46), vLmInfo.z);
  vec3 g = lamp * vLmInfo.y * (0.85 + 0.3 * gr * gaa) * glassK;
  totalEmissiveRadiance = g * night * uLmGlow * (gl_FrontFacing ? 1.0 : 0.15);
  if (!gl_FrontFacing) totalEmissiveRadiance += frameC * lamp * (1.0 - glassK) * 0.03 * night * uLmGlow;
  ${CM_GLASS_CODE}
  }
  }`,
  lit: /* glsl */`
  // Soften the sun glint on the curved shell.
  reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(1.5)) * 0.6;` + CM_LIT,
});

// Surfaces sheltered by The Canopy. lmU0.x = daylight bounced in from the open sides, lmU0.y = 1 for setts.
const shelterUber = extendUber({
  id: 'fdcf-shelter', bounce: 0.3,
  uniforms: CM_STEEL_U, pars: CM_STEEL_PARS,
  code: /* glsl */`
  if (lmU0.y > 0.5 && lmU0.y < 1.5) {
    // Small granite setts in staggered courses.
    vec2 q = vLmWorld.xz / vec2(0.16, 0.11);
    q.x += lmH(vec2(floor(q.y), 1.7));
    vec2 e = min(fract(q), 1.0 - fract(q)) * vec2(0.16, 0.11);
    float aa = 1.0 - smoothstep(0.006, 0.03, lmMetre);
    diffuseColor.rgb *= mix(0.97, (0.86 + 0.28 * lmH(floor(q))) * mix(0.78, 1.0, smoothstep(0.002, 0.008, min(e.x, e.y))), aa);
  }` + CM_STEEL_CODE,
  lit: /* glsl */`
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.95, 0.88) * lmU0.x * (1.0 - uLmNight) * mix(0.6, 1.0, lmBakeSky) * lmDisplay();` + CM_LIT,
});
const sheltered = (fill: number, spec: SurfaceSpec, setts = 0) => surface({ ...spec, uber: shelterUber, params: [fill, setts] });

const flood = (intensity: number, color = 0xeef2ff, reach = 30, floor = 0.12) => ({ mode: 'flood' as const, color, intensity, base: 0, reach, floor });
/** Interior surface whose night light comes entirely from the per-vertex glow. */
const inner = (spec: SurfaceSpec, k = 1, color = 0xffdcb0) => surface({ wet: 0, ...spec, glow: { mode: 'flood', color, intensity: k, base: -1e4, reach: 1, floor: 1 } });

export const M = {
  glass: surface({ color: 0x52767a, color2: 0x30383a, pattern: 'curtain', cell: [2.5, 1.75], fill: [0.94, 0.91], relief: 0.2, variation: 0.1, coated: true, uber: glassUber, params: [0] }),
  clear: surface({ color: 0x8aa09a, wet: 0, uber: glassUber, params: [1, 2.5, 2.6] }),
  pane: surface({ color: 0x7d8c88, wet: 0, uber: glassUber, params: [4] }),
  doorPane: surface({ color: 0x7d8c88, wet: 0, uber: glassUber, params: [5] }),
  rail: surface({ color: 0x8aa09a, wet: 0, uber: glassUber, params: [1, 2.0, 40] }),
  fall: surface({ color: 0xffffff, wet: 0, uber: glassUber, params: [2, 1] }),
  fallThin: surface({ color: 0xffffff, wet: 0, uber: glassUber, params: [2, 0.4] }),
  mist: surface({ color: 0xffffff, wet: 0, uber: glassUber, params: [3, 1] }),
  glassFar: surface({ color: 0x547074, color2: 0x5e7078, pattern: 'curtain', cell: [5, 3.5], fill: [0.92, 0.9], reflect: 0.45, coated: true, variation: 0.3, glow: { mode: 'windows', lit: 0.45, cluster: 3, intensity: 0.14, color: 0xffdcb0, color2: 0xfff0dc } }),

  rib: surface({ color: 0xd2d3cf, roughness: 0.55, metalness: 0.0, variation: 0.1, grime: 0.12, scan: 'metal-painted', scanScale: 4, scanStrength: 0.7, scanMacro: 1.1, glow: flood(0.5, 0xf2f0ea, 14, 0.08), bake: { keep: 0.6, density: 0.35, nightSky: 0.6 } }),
  // Dark slot in the open southern section, where the shade sails are stowed.
  slot: surface({ color: 0x4a4c4c, roughness: 0.7, glow: flood(0.1, 0xf2f0ea, 16, 0.1), bake: false }),
  asphalt: surface({ color: 0x7c776f, roughness: 0.9, variation: 0.2, scan: 'shanghai-plaster', scanScale: 2, scanStrength: 1.1, scanMacro: 1.0, glow: { mode: 'flood', color: 0xffe6c8, intensity: 0.3, base: -1e4, reach: 1, floor: 1 }, bake: { density: 0.25 } }),
  paint: surface({ color: 0xc49a3c, roughness: 0.75, variation: 0.2, glow: { mode: 'flood', color: 0xffe6c8, intensity: 0.3, base: -1e4, reach: 1, floor: 1 }, bake: false }),
  strip: surface({ color: 0xa39a8a, roughness: 0.85, variation: 0.25, scan: 'concrete', glow: { mode: 'flood', color: 0xffe6c8, intensity: 0.25, base: -1e4, reach: 1, floor: 1 }, bake: { density: 0.25 } }),
  sill: surface({ color: 0x3a3d3e, roughness: 0.6, metalness: 0.3, bake: { density: 0 } }),
  truss: surface({ color: 0xc0c3c0, roughness: 0.5, metalness: 0.15, variation: 0.05, glow: flood(0.18, 0xf4f0e8, 24, 0.08), bake: { density: 0, opacity: 0.3 } }),
  grid: surface({ color: 0x7f8785, roughness: 0.5, metalness: 0.2, variation: 0.1, wet: 0, glow: { mode: 'flood', color: 0xffe0b8, intensity: 0.3, base: -1e4, reach: 1, floor: 1 }, bake: { density: 0, opacity: 0.25 } }),
  steel: surface({ color: 0x8a8d8e, roughness: 0.48, metalness: 0.6, variation: 0.2, scan: 'metal-brushed', glow: flood(0.3, 0xfff0dc, 8), bake: { density: 0.5 } }),
  concrete: surface({ color: 0x9a978f, pattern: 'concrete', grime: 0.35, variation: 0.3, scan: 'concrete', glow: flood(0.18, 0xffe6c8, 6, 0.05) }),
  plinth: surface({ color: 0x77756f, pattern: 'concrete', cell: [2.4, 1.2], grime: 0.4, variation: 0.35, scan: 'concrete', glow: flood(0.12, 0xffe6c8, 4, 0.05), bake: { density: 0.3 } }),
  edging: surface({ color: 0x6c6a66, roughness: 0.7, scan: 'cast-stone', glow: flood(0.15, 0xffe6c8, 4, 0.1), bake: { density: 0.5 } }),
  mulch: surface({ color: 0x3c4a2a, pattern: 'foliage', cell: [0.4, 0.4], roughness: 1, variation: 0.5, grime: 0, glow: { mode: 'flood', color: 0xffe6c8, intensity: 0.3, base: -1e4, reach: 1, floor: 1 }, bake: { density: 0.2 } }),
  road: surface({ color: 0x6a6864, roughness: 0.7, variation: 0.15, wet: 0.3, scan: 'paving', scanScale: 4, glow: { mode: 'flood', color: 0xffe2c0, intensity: 0.25, base: -1e4, reach: 1, floor: 1 }, bake: { density: 0.6, keep: 0.5 } }),
  kerb: surface({ color: 0x96948e, roughness: 0.6, wet: 0.3, scan: 'cast-stone', glow: { mode: 'flood', color: 0xffe8d0, intensity: 0.25, base: -1e4, reach: 1, floor: 1 }, bake: { keep: 0.5 } }),
  hoop: surface({ color: 0xc6c7c2, roughness: 0.52, metalness: 0.0, variation: 0.12, wet: 0.3, scan: 'metal-painted', scanScale: 3, scanStrength: 0.5, glow: { mode: 'flood', color: 0xfff0dc, intensity: 0.32, base: -1e4, reach: 1, floor: 1 }, bake: { keep: 0.5, density: 0.8 } }),
  // Quieter grey steel for the unused passage.
  frame: surface({ color: 0x8d918e, roughness: 0.55, metalness: 0.1, variation: 0.12, wet: 0.3, scan: 'metal-painted', scanScale: 3, scanStrength: 0.6, glow: { mode: 'flood', color: 0xfff0dc, intensity: 0.3, base: -1e4, reach: 1, floor: 1 }, bake: { keep: 0.6, density: 0.5 } }),
  led: surface({ color: 0xb0aca4, glow: { mode: 'emit', color: 0xffe6c4, intensity: 1.1, day: 0.12 }, bake: { density: 0, emit: { color: 0xffe6c4, intensity: 1 } } }),
  ledCool: surface({ color: 0xa8b0b0, glow: { mode: 'emit', color: 0xd8ecff, intensity: 1.4, day: 0.15 }, bake: { density: 0, emit: { color: 0xd8ecff, intensity: 2 } } }),
  ledWarm: surface({ color: 0x9a8c78, glow: { mode: 'emit', color: 0xffc88a, intensity: 2.4, day: 0.2 }, bake: { density: 0 } }),
  canopy: surface({ color: 0x8c8d90, pattern: 'panels', cell: [1.2, 4], metalness: 0.3, roughness: 0.55, variation: 0.3, scan: 'metal-painted', scanScale: 4, bake: { density: 0 } }),
  // Dark timber-look slats under The Canopy; the coloured roof bands show through them.
  soffit: sheltered(0.35, { color: 0x6c5e52, color2: 0x1c1814, pattern: 'louvres', cell: [4, 0.22], fill: [0.5, 1], relief: 1.2, roughness: 0.7, variation: 0.3, wet: 0, glow: { mode: 'flood', color: 0xffd8b0, intensity: 0.22, base: -1e4, reach: 1, floor: 1 }, bake: { density: 0 } }),
  soffitY: surface({ color: 0x8a7a34, color2: 0x2a2410, pattern: 'louvres', cell: [4, 0.22], fill: [0.5, 1], roughness: 0.7, wet: 0, glow: flood(0.15, 0xffd870, 40, 0.5), bake: false }),
  soffitR: surface({ color: 0x8a3a2c, color2: 0x2a100c, pattern: 'louvres', cell: [4, 0.22], fill: [0.5, 1], roughness: 0.7, wet: 0, glow: flood(0.15, 0xff6a50, 40, 0.5), bake: false }),
  soffitP: surface({ color: 0x5a3048, color2: 0x1a0c14, pattern: 'louvres', cell: [4, 0.22], fill: [0.5, 1], roughness: 0.7, wet: 0, glow: flood(0.15, 0xc04070, 40, 0.5), bake: false }),
  cobble: sheltered(0.36, { color: 0xa8a298, roughness: 0.8, variation: 0.2, wet: 0.4, scan: 'granite', scanStrength: 0.5, scanMacro: 1.3, glow: { mode: 'flood', color: 0xffe4c4, intensity: 0.3, base: -1e4, reach: 1, floor: 1 }, bake: { density: 0.3 } }, 1),
  column: sheltered(0.3, { color: 0xb9b8b2, roughness: 0.6, variation: 0.15, grime: 0.15, wet: 0.3, scan: 'concrete', scanStrength: 0.6, glow: { ...flood(0.25, 0xffe4c4, 5, 0.5) }, bake: { density: 0.5 } }),
  fascia: surface({ color: 0x221c28, roughness: 0.55, variation: 0.1, wet: 0.3, glow: { mode: 'flood', color: 0xb090d0, intensity: 0.25, base: -1e4, reach: 1, floor: 1 }, bake: { density: 0 } }),
  ceiling: sheltered(0.4, { color: 0xc4b8a6, roughness: 0.7, wet: 0, glow: { mode: 'flood', color: 0xffc890, intensity: 0.7, base: -1e4, reach: 1, floor: 1 }, bake: { density: 0 } }),
  // Warm lit lining inside the Flower Dome portal.
  lining: sheltered(0.45, { color: 0xa8845f, roughness: 0.7, wet: 0, glow: { mode: 'flood', color: 0xffc898, intensity: 0.4, base: -1e4, reach: 1, floor: 1 }, bake: { density: 0 } }),
  cladding: sheltered(0.35, { color: 0xb4b2ac, pattern: 'panels', cell: [1.4, 0.7], roughness: 0.6, variation: 0.35, wet: 0.3, scan: 'cast-stone', scanStrength: 0.5, glow: { mode: 'flood', color: 0xffe4c4, intensity: 0.35, base: -1e4, reach: 1, floor: 1 }, bake: { density: 0.5 } }),
  barrier: sheltered(0.4, { color: 0x4e4462, roughness: 0.6, variation: 0.15, wet: 0, glow: { mode: 'flood', color: 0xffe0c0, intensity: 0.3, base: -1e4, reach: 1, floor: 1 }, bake: { density: 0 } }),
  bandY: surface({ color: 0x8f8c5c, roughness: 0.6, glow: { mode: 'emit', color: 0xffd870, intensity: 0.03 }, bake: false }),
  bandR: surface({ color: 0x7c5650, roughness: 0.6, glow: { mode: 'emit', color: 0xff6a50, intensity: 0.03 }, bake: false }),
  bandP: surface({ color: 0x5a4a52, roughness: 0.6, glow: { mode: 'emit', color: 0xc04070, intensity: 0.03 }, bake: false }),
  shop: surface({ color: 0x56645f, color2: 0x3a3c3e, pattern: 'curtain', cell: [2, 3.5], fill: [0.93, 0.86], reflect: 0.45, coated: true, panes: 3, wet: 0, glow: { mode: 'windows', lit: 0.7, cluster: 6, intensity: 0.5 }, bake: { density: 0 } }),
  dark: surface({ color: 0x3c3f41, roughness: 0.55, metalness: 0.4, variation: 0.2, scan: 'metal-painted', bake: { density: 0 } }),
  alu: surface({ color: 0xa2a5a6, roughness: 0.45, metalness: 0.55, variation: 0.2, scan: 'metal-brushed', bake: { density: 0 } }),
  mat: surface({ color: 0x3e3d3a, roughness: 1, wet: 0, scan: 'fabric', scanScale: 0.6, bake: { density: 0 } }),
  downlight: surface({ color: 0xb8b4aa, glow: { mode: 'emit', color: 0xffe2bc, intensity: 1.6, day: 0.5 }, bake: { density: 0 } }),

  floor: inner({ color: 0x5e5b54, roughness: 0.85, variation: 0.3, scan: 'paving', bake: { density: 0 } }, 0.15),
  rock: inner({ color: 0x5e5a50, pattern: 'concrete', variation: 0.8, relief: 2, scan: 'concrete', scanStrength: 1.6, bake: { density: 0 } }, 0.5, 0xc8dcf0),
  moss: inner({ color: 0x34482a, pattern: 'foliage', cell: [0.6, 0.6], bake: { density: 0 } }, 0.5),
  water: inner({ color: 0x2c4446, pattern: 'water', bake: false }, 0.5, 0xc0d8f0),
  deckGlow: inner({ color: 0x6e6a64, bake: false }, 0.15, 0xffc890),
  deck: inner({ color: 0x5a5e62, pattern: 'panels', cell: [1, 1], metalness: 0.5, roughness: 0.45, scan: 'metal-painted', bake: { density: 0 } }, 0.5),
};

const glassSpec = { color: 0x52767a, color2: 0x30383a, pattern: 'curtain', cell: [2.5, 1.75], fill: [0.94, 0.91], relief: 0.2, variation: 0.1, coated: true, uber: glassUber } as const;
const steel = (role: number, s: Surface) => surface({ ...s.spec, uber: shelterUber, params: [0, role] });
/** Surfaces the night layer lights or replaces. */
export const CM = {
  glassCF: surface({ ...glassSpec, params: [0, 1] }),
  clear: surface({ ...M.clear.spec, params: [1, 2.5, 2.6, 1] }),
  rail: surface({ ...M.rail.spec, params: [1, 2.0, 40, 1] }),
  truss: steel(3, M.truss),
  grid: steel(4, M.grid),
  moss: steel(5, M.moss), rock: steel(5, M.rock), water: steel(5, M.water), deck: steel(5, M.deck), deckGlow: steel(5, M.deckGlow),
  ledWarm: steel(5, M.ledWarm), alu: steel(5, M.alu), frame: steel(5, M.frame), kerb: steel(5, M.kerb), road: steel(5, M.road),
  edging: steel(5, M.edging), concrete: steel(5, M.concrete),
};
/** Arch steel; `len` is the length of the arch from foot to foot. */
export const cmRib = (len: number) => surface({ ...M.rib.spec, uber: shelterUber, params: [0, 2, 0, 0, Math.round(len * 10) / 10] });
