// Surfaces. One extended kit material draws book-matched marble, rooms behind glass, the disc roof and louvres.
import { extendUber, surface, type BakeSurface, type ScanId, type Surface, type SurfaceSpec } from '../_kit/kit';
import { CX, CZ, W } from './plan';

const [DX, , DZ] = W(CX, 0, CZ);

const PARS = /* glsl */`
float scCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  vec2 i = floor(s) * (hi - lo) + min(fract(s), hi - lo);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float scFbm(vec2 p) { return lmN(p) * 0.55 + lmN(p * 2.3 + 7.1) * 0.3 + lmN(p * 5.1 + 3.3) * 0.15; }
float scIn = 0.0, scGlass = 0.0;
// Book-matched marble. Returns veining 0..1.
float scVein(vec2 q, float seed) {
  vec2 o = vec2(seed * 37.0, seed * 11.0);
  vec2 w = vec2(scFbm(q * 0.7 + o), scFbm(q * 0.7 + o + 5.2));
  vec2 p = q * vec2(1.1, 1.8) + w * 1.6 + o;
  float n = scFbm(p) * 0.8 + lmN(p * 9.0) * 0.2;
  float v = 1.0 - abs(scFbm(p * 0.8 + 3.0) * 2.0 - 1.0);
  return clamp(n * 0.95 + smoothstep(0.82, 1.0, v) * 0.3 * (0.4 + w.y), 0.0, 1.2);
}
`;

// lmU0: x mode, y night glow, z/w parameters. lmU1: x interior light, y fallback light, z wear, w lit fraction.
const CODE = /* glsl */`
int sm = int(lmU0.x + 0.5);
vec3 alb = diffuseColor.rgb;
vec2 uv = vLmUv;
vec2 fw = max(fwidth(uv), vec2(1e-4));
float px = max(fw.x, fw.y);
vec2 bump = vec2(0.0);
float occ = 1.0;
float wall = 1.0 - smoothstep(0.5, 0.8, abs(lmWorldN.y));
float hgt = vLmWorld.y - 4.0;
vec3 emit = totalEmissiveRadiance;
float night = uLmNight * uLmGlow;
// Cool white over the roof, warm white below. Holding the hue hides compression noise in dim areas.
vec3 hue = hgt > 36.0 ? vec3(0.86, 1.0, 1.22) : vec3(1.25, 0.95, 0.68);
lmBakeLight = hue * dot(lmBakeLight, vec3(0.2126, 0.7152, 0.0722));

if (sm == 1) {
  // Glazed stone: t1.xy panel size, lmU0.z joint half width, lmU0.w contrast.
  vec2 cs = t1.xy, c = uv / cs, id = floor(c), f = fract(c);
  float aa = 1.0 - smoothstep(0.15, 0.7, px / cs.y);
  vec2 pair = vec2(floor(c.x * 0.5), id.y);
  float r = lmH(pair + 3.0), r2 = lmH(id + 17.0);
  float vein = 0.45;
  if (aa > 0.01) {
    vec2 q = vec2(abs(fract(c.x * 0.5) - 0.5) * 2.0 * cs.x, f.y * cs.y);
    vein = mix(0.45, scVein(q * 1.3, r), aa);
  }
  float joint = max(scCov(c.x, -lmU0.z / cs.x, lmU0.z / cs.x, fw.x / cs.x), scCov(c.y, -lmU0.z / cs.y, lmU0.z / cs.y, fw.y / cs.y));
  vec3 tone = mix(vec3(1.0), mix(vec3(1.08, 0.97, 0.86), vec3(0.9, 0.95, 1.02), r), aa);
  tone *= 1.0 + (r2 - 0.5) * lmU0.w * aa;
  vec3 stone = alb * tone * mix(vec3(1.12, 1.1, 1.06), vec3(0.62, 0.52, 0.45), smoothstep(0.3, 1.0, vein));
  alb = mix(stone, t2.rgb, joint);
  roughnessFactor = mix(roughnessFactor + (r2 - 0.5) * 0.1, 0.5, joint);
  occ = 1.0 - joint * 0.3;
  bump = (vec2(r2, r) - 0.5) * 0.03 * aa;
  // Light behind the stone, in rooms of several panels.
  vec2 room = vec2(floor(c.x / 3.0), floor((hgt - 1.4) / 4.6));
  float on = step(lmH(room + vLmInfo.z * 7.0), lmU1.w);
  float lvl = on * (0.55 + 0.6 * lmH(room + 9.0)) * (0.8 + 0.4 * mix(0.5, r2, aa));
  float trans = mix(1.25, 0.35, smoothstep(0.25, 1.0, vein));
  emit = vec3(1.0, 0.5, 0.17) * trans * lvl * lmU0.y * (1.0 - joint) * (0.75 + 0.35 * mix(0.5, f.y, aa)) * night;
  lmScanMask = 0.5 * (1.0 - joint);
} else if (sm == 2) {
  // Laid units with joints.
  vec2 cs = t1.xy;
  float cy = uv.y / cs.y, row = floor(cy);
  float cx = uv.x / cs.x + mod(row, 2.0) * lmU1.w;
  vec2 id = vec2(floor(cx), row), f = vec2(fract(cx), fract(cy));
  float r = lmH(id + 11.0), aa = 1.0 - smoothstep(0.12, 0.6, px / min(cs.x, cs.y));
  float joint = max(scCov(cy, -lmU0.z / cs.y, lmU0.z / cs.y, fw.y / cs.y), scCov(cx, -lmU0.z / cs.x, lmU0.z / cs.x, fw.x / cs.x));
  alb *= (1.0 + (r - 0.5) * lmU0.w * aa) * (1.0 - joint * 0.45);
  occ = 1.0 - joint * 0.4;
  roughnessFactor = clamp(roughnessFactor + (r - 0.5) * 0.14 * aa, 0.05, 1.0);
  vec2 e = (f - step(0.5, f)) * cs;
  bump = -sign(e) * (1.0 - smoothstep(vec2(0.0), vec2(0.03 + px), abs(e))) * aa * 0.4;
} else if (sm == 3) {
  // Glazing over ray-traced rooms. t1.xy pane, lmU0.z room width, lmU0.w storey height; vLmInfo.z storey base.
  vec2 cs = t1.xy, c = uv / cs, id = floor(c);
  float aa = 1.0 - smoothstep(0.15, 0.7, px / min(cs.x, cs.y));
  float bars = max(scCov(c.x, -0.045 / cs.x, 0.045 / cs.x, fw.x / cs.x), scCov(c.y, -0.04 / cs.y, 0.04 / cs.y, fw.y / cs.y));
  vec3 V = -normalize(vViewPosition);
  vec3 rd = vec3(dot(V, lmTg), dot(V, lmBt), max(-dot(V, lmN0), 0.12));
  vec3 box = vec3(lmU0.z, lmU0.w, 7.0);
  vec2 g = vec2(uv.x, hgt - vLmInfo.z) / box.xy, rid = floor(g);
  float r = lmH(rid + 5.0), r2 = lmH(rid + 13.0);
  vec3 ro = vec3(fract(g) * box.xy, 0.0);
  rd.xy += 1e-4;
  vec3 tt = (step(0.0, rd) * box - ro) / rd;
  float t = min(min(tt.x, tt.y), tt.z);
  vec3 hp = ro + rd * t;
  float ceil = step(tt.y, min(tt.x, tt.z)) * step(0.0, rd.y), flr = step(tt.y, min(tt.x, tt.z)) * step(rd.y, 0.0);
  float lamp = ceil * scCov(hp.x / 2.4, 0.3, 0.7, 0.08) * scCov(hp.z / 2.4, 0.4, 0.6, 0.08);
  float furn = (1.0 - smoothstep(0.8, 1.0, hp.y)) * (1.0 - flr) * (1.0 - ceil);
  float depth = exp(-t * 0.16);
  float room = (0.55 + 0.5 * hp.y / box.y) * depth * (1.0 - 0.45 * furn) * (1.0 - 0.3 * flr) + ceil * 0.25;
  room = mix(0.42, room, max(aa, 0.35));
  float on = step(r, lmU1.w) * vLmInfo.y;
  vec3 lc = mix(vec3(1.0, 0.66, 0.38), vec3(1.0, 0.84, 0.64), r2);
  float slab = scCov(g.y, -0.35 / box.y, 0.25 / box.y, fw.y / box.y);
  float pane = lmH(id + 2.0);
  vec3 glass = vLmColor.rgb * (0.55 + 0.9 * room) * (0.95 + 0.1 * pane);
  glass = mix(glass, vLmColor.rgb * 0.6, slab);
  alb = mix(glass, t2.rgb, bars);
  float fr = pow(1.0 - clamp(rd.z, 0.0, 1.0), 3.0);
  roughnessFactor = mix(0.07 + 0.03 * pane, 0.45, bars);
  metalnessFactor = mix(clamp(t2.w + 0.3 * fr, 0.0, 1.0), 0.4, bars);
  bump = (vec2(pane, lmH(id + 8.0)) - 0.5) * 0.02 * aa;
  emit = lc * (room + lamp * 1.5 * aa) * on * (0.6 + 0.6 * r2) * lmU0.y * (1.0 - bars) * (1.0 - slab) * night;
  scGlass = 1.0 - bars;
  lmScanMask = 0.0;
} else if (sm == 4) {
  // Disc roof: radial seams, two dark rings and scattered skylights.
  vec2 d = vLmWorld.xz - vec2(${DX.toFixed(2)}, ${DZ.toFixed(2)});
  float rad = length(d), ang = atan(d.y, d.x) / 6.28318 + 0.5;
  float m = max(length(fwidth(vLmWorld.xz)), 1e-3);
  float n = rad < 8.6 ? 24.0 : 72.0;
  float arc = 6.28318 * max(rad, 1.0) / n, c = ang * n;
  float seam = scCov(c, -0.09 / arc, 0.09 / arc, m / arc);
  float ring = scCov(rad / 3.0, -0.015, 0.015, m / 3.0);
  float dark = max(lmBand(rad, 8.6, 0.22, m), lmBand(rad, 17.6, 0.25, m));
  float id = floor(c);
  float sky = step(0.62, lmH(vec2(id, 4.0))) * lmBand(fract(c), 0.5, 0.22, m / arc) * lmBand(rad, 19.6, 1.3, m);
  alb *= (0.93 + 0.12 * lmH(vec2(id, floor(rad / 3.0)))) * (0.9 + 0.16 * scFbm(vec2(c * 0.7, rad * 0.15)));
  alb *= 1.0 - 0.45 * seam - 0.2 * ring;
  alb = mix(alb, vec3(0.16, 0.19, 0.22), sky);
  alb = mix(alb, vec3(0.04), dark);
  roughnessFactor = mix(roughnessFactor, 0.15, sky);
  metalnessFactor = mix(metalnessFactor, 0.6, sky);
  occ = 1.0 - 0.5 * dark;
} else if (sm == 5) {
  // Louvre blades across v (lmU0.w = 0) or u.
  float a = lmU0.w > 0.5 ? uv.x : uv.y, w = (lmU0.w > 0.5 ? fw.x : fw.y) / lmU0.z, c = a / lmU0.z;
  float k = scCov(c, 0.0, 0.62, w);
  float aa = 1.0 - smoothstep(0.2, 0.6, w);
  alb = mix(t2.rgb, alb * mix(1.0, 0.8 + 0.5 * fract(c), aa), k);
  occ = mix(0.55, 1.0, k);
  bump = (lmU0.w > 0.5 ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) * 0.6 * aa * k;
  emit += hue * lmU0.y * vLmInfo.y * (0.3 + 0.7 * k) * night * (1.0 - 0.7 * lmBakeOn);
} else if (sm == 6) {
  // Fritted glass band.
  float c = uv.x / 2.4;
  float joint = scCov(c, -0.012, 0.012, fw.x / 2.4);
  alb = mix(alb * (0.96 + 0.08 * lmH(vec2(floor(c), 1.0))), alb * 0.35, joint);
  emit = vec3(1.0, 0.85, 0.68) * lmU0.y * (1.0 - joint) * night;
} else if (sm == 7) {
  // Radial cladding of the disc: t1.x panels around, t1.y ring pitch.
  vec2 d = vLmWorld.xz - vec2(${DX.toFixed(2)}, ${DZ.toFixed(2)});
  float rad = length(d), ang = atan(d.y, d.x) / 6.28318 + 0.5;
  float m = max(length(fwidth(vLmWorld)), 1e-3);
  float arc = 6.28318 * max(rad, 1.0) / t1.x, c = ang * t1.x, rr = (rad + hgt) / t1.y;
  float seam = max(scCov(c, -lmU0.z / arc, lmU0.z / arc, m / arc), scCov(rr, -lmU0.z / t1.y, lmU0.z / t1.y, m / t1.y));
  float r = lmH(vec2(floor(c), floor(rr)));
  alb *= (0.94 + 0.12 * r) * (1.0 - 0.5 * seam);
  roughnessFactor = clamp(roughnessFactor + (r - 0.5) * 0.08, 0.05, 1.0);
  // Shaped pools of uplight around the soffit.
  float pool = pow(0.5 + 0.5 * cos(ang * 6.28318 * 16.0), 2.0);
  emit += alb * hue * lmU0.y * (0.35 + 0.9 * pool) * (1.0 - 0.6 * seam) * night * (1.0 - 0.75 * lmBakeOn);
}

if (lmU1.z > 0.0 && wall > 0.0) {
  float damp = (1.0 - smoothstep(0.0, 0.6 + 0.6 * lmN(uv * 1.5), hgt)) * lmU1.z;
  float run = lmN(vec2(uv.x * 3.0, uv.y * 0.25)) * 0.6 + lmN(vec2(uv.x * 11.0, uv.y * 0.7)) * 0.4;
  float streak = smoothstep(0.55, 0.9, run) * lmU1.z;
  alb *= mix(vec3(1.0), vec3(0.74, 0.73, 0.7), clamp(damp, 0.0, 1.0) * wall);
  alb *= mix(vec3(1.0), vec3(0.84, 0.83, 0.8), streak * wall);
}
emit += alb * hue * lmU1.y * vLmInfo.y * (1.0 - lmBakeOn) * night;

if (lmU1.x > 0.0) {
  scIn = 1.0;
  float pool = vLmInfo.z, depth = vLmInfo.y;
  vec3 day = vec3(0.92, 0.95, 1.0) * depth * 0.3 + vec3(1.0, 0.8, 0.58) * pool * 0.45;
  vec3 nt = vec3(1.0, 0.8, 0.58) * (0.06 + pool * mix(1.0, 0.2, lmBakeOn));
  vec3 irr = mix(day, nt, uLmNight) * lmU1.x;
#ifdef SR_LIT
  srIndoorMix = 1.0; srWetMask = 0.0;
#ifdef SR_BAKE_API
  irr /= mix(1.0, max(lmBakeSky, 0.35), 0.8 * lmBakeOn);
#endif
  srLocalIrradiance += irr;
#else
  emit += alb * irr * 0.3;
#endif
}
diffuseColor.rgb = alb;
normal = normalize(normal + lmTg * bump.x + lmBt * bump.y);
lmOcc *= occ;
lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
totalEmissiveRadiance = emit;
`;

const LIT = /* glsl */`
float occN = mix(1.0, lmBakeSky * lmBakeSky, lmBakeOn);
float keep = scIn > 0.5 ? 0.15 : mix(0.45, 0.75, smoothstep(0.3, 0.8, lmWorldN.y)) * occN;
keep = mix(1.0, keep, uLmNight);
reflectedLight.directDiffuse *= keep;
reflectedLight.directSpecular *= mix(keep, 1.0, scGlass * 0.5);
`;
const uber = extendUber({ id: 'supreme-court', pars: PARS, code: CODE, lit: LIT });

interface O { scan?: ScanId; r?: number; m?: number; mode?: number; cell?: [number, number]; c2?: number; glow?: number; a?: number; b?: number; inside?: number; fb?: number; wear?: number; lit?: number; str?: number; refl?: number; bake?: BakeSurface | false }
function g(color: number, o: O = {}): Surface {
  const spec: SurfaceSpec = {
    color, color2: o.c2 ?? 0x2a2a2a, roughness: o.r ?? 0.7, metalness: o.m ?? 0, cell: o.cell ?? [1, 1], variation: o.mode === 3 ? 0 : 0.12, grime: 0, seed: 5, uber, reflect: o.refl,
    scan: o.scan, scanStrength: o.str, wet: o.inside ? 0 : 1,
    bake: o.inside ? { ao: 0.4, light: 0.9, ...(o.bake || {}) } : o.bake ?? {}, scanMacro: o.inside ? 0.3 : undefined,
    params: [o.mode ?? 0, o.glow ?? 0, o.a ?? 0, o.b ?? 0, o.inside ?? 0, o.fb ?? 0, o.wear ?? 0, o.lit ?? 0],
  };
  return surface(spec);
}
const lamp = (glow: number, i: number, day = 0) => surface({ color: 0xd8d4cc, roughness: 0.3, variation: 0, uber, glow: { mode: 'emit', color: glow, intensity: i, day }, bake: { density: 0, opacity: 0, emit: { color: 0, intensity: 0 }, light: 0 } });
const thin: BakeSurface = { density: 0.3 };
const glz = (i: number): BakeSurface => ({ light: 0.15, density: 0.25, emit: { color: 0xffc890, intensity: i } });

const FRAME = 0xcfccc2, ALU = 0xa9abad, DARK = 0x3a3b3c;
export const M = {
  frame: g(FRAME, { scan: 'cast-stone', r: 0.6, str: 0.6, wear: 0.5, fb: 0.03 }),
  frameJ: g(FRAME, { scan: 'cast-stone', mode: 2, cell: [2.4, 1.2], a: 0.008, b: 0.06, r: 0.6, str: 0.6, wear: 0.5, fb: 0.03 }),
  column: g(0xc4c4c0, { scan: 'metal-painted', r: 0.45, m: 0.15, str: 0.5, wear: 0.6, fb: 0.1, bake: { density: 0.6 } }),
  // Upper court blocks: golden stone, mostly dark at night.
  marbleUp: g(0xb08a5c, { scan: 'cast-stone', mode: 1, cell: [1.75, 1.25], a: 0.03, b: 0.3, c2: 0x6e665c, r: 0.35, glow: 0.16, lit: 0.3, bake: { light: 0.5, density: 0.6 } }),
  marble: g(0xb89a78, { scan: 'cast-stone', mode: 1, cell: [1.6, 1.15], a: 0.035, b: 0.25, c2: 0x3a3632, r: 0.3, glow: 0.32, lit: 0.65, bake: { light: 0.4, density: 0.5, emit: { color: 0xffb070, intensity: 0.25 } } }),
  marbleG: g(0xb39a80, { scan: 'cast-stone', mode: 1, cell: [1.5, 1.05], a: 0.04, b: 0.25, c2: 0x2e2c2a, r: 0.28, glow: 0.3, lit: 0.75, bake: { light: 0.4, density: 1.2, emit: { color: 0xffb070, intensity: 0.4 } } }),
  spandrel: g(0xbdb8ae, { scan: 'metal-painted', mode: 2, cell: [1.6, 1.15], a: 0.02, b: 0.06, r: 0.5, str: 0.5, bake: { density: 0.5 } }),
  frit: g(0xaab4b6, { mode: 6, r: 0.25, m: 0.2, glow: 0.02, bake: { density: 0.5, light: 0.5 } }),
  win: g(0x46525c, { mode: 3, cell: [1.6, 4.6], a: 6.4, b: 4.6, c2: 0x34373a, refl: 0.55, glow: 0.42, lit: 0.5, bake: glz(0.3) }),
  atrium: g(0x3c4650, { mode: 3, cell: [1.55, 2.3], a: 12.4, b: 9.2, c2: 0x2c2f33, refl: 0.6, glow: 0.42, lit: 0.8, bake: glz(0.3) }),
  slot: g(0x36404a, { mode: 3, cell: [1.4, 3.05], a: 5.6, b: 6.1, c2: 0x2c2f33, refl: 0.6, glow: 0.45, lit: 0.4, bake: glz(0.2) }),
  discGlass: g(0x3a3c40, { mode: 3, cell: [2.61, 4.2], a: 13.07, b: 8, c2: 0x2a2b2d, refl: 0.65, glow: 0.9, lit: 0.6, bake: glz(0.4) }),
  skylight: g(0x4a565e, { mode: 2, cell: [1.5, 3], a: 0.05, b: 0.1, r: 0.15, m: 0.6, bake: { density: 0.3, light: 0.3 } }),
  discRoof: g(0xa6a6a0, { scan: 'metal-painted', mode: 4, r: 0.5, m: 0.3, str: 0.5, bake: { density: 0.4 } }),
  rim: g(0xb8bbbd, { scan: 'metal-brushed', mode: 7, cell: [80, 6], a: 0.025, r: 0.35, m: 0.6, str: 0.4, bake: { density: 0.4 } }),
  gutter: g(0x26282a, { r: 0.6, bake: { density: 0.2 } }),
  soffit: g(0x5c5e62, { scan: 'metal-painted', mode: 7, cell: [48, 3], a: 0.04, r: 0.35, m: 0.45, str: 0.4, glow: 0.6 }),
  louvDisc: g(0xa4a7aa, { mode: 5, a: 0.42, c2: 0x2a2c2e, r: 0.45, m: 0.3, glow: 0.1 }),
  louv: g(0x55575a, { mode: 5, a: 0.16, c2: 0x1c1d1e, r: 0.5, m: 0.3, bake: { density: 0.4 } }),
  slats: g(0x8e9092, { mode: 5, a: 0.5, c2: 0x3c3e40, r: 0.5, m: 0.3, bake: { opacity: 0.6, density: 0.4 } }),
  slatsU: g(0x8e9092, { mode: 5, a: 0.5, b: 1, c2: 0x3c3e40, r: 0.5, m: 0.3, bake: { opacity: 0.6, density: 0.4 } }),
  alu: g(ALU, { scan: 'metal-painted', r: 0.45, m: 0.35, str: 0.5, bake: thin }),
  steel: g(0x8a8d90, { scan: 'metal-painted', r: 0.45, m: 0.3, str: 0.5, fb: 0.08, bake: { density: 0.5 } }),
  dark: g(DARK, { scan: 'metal-painted', r: 0.5, m: 0.4, str: 0.5, bake: thin }),
  under: g(0x6e6e6c, { scan: 'metal-painted', mode: 2, cell: [1.6, 1.6], a: 0.012, b: 0.08, r: 0.55, m: 0.2, str: 0.5, fb: 0.1 }),
  roof: g(0xa3a29c, { scan: 'membrane', r: 0.8, bake: { density: 0.3 } }),
  deck: g(0xb2b0aa, { scan: 'granite', mode: 2, cell: [1.2, 1.2], a: 0.012, b: 0.1, r: 0.7, bake: { density: 0.4 } }),
  plant: g(0x8c8e8e, { scan: 'metal-painted', r: 0.55, m: 0.3, bake: thin }),
  pave: g(0x9a948c, { scan: 'granite', mode: 2, cell: [0.9, 0.6], a: 0.007, b: 0.14, lit: 0.5, r: 0.7, str: 1.3, bake: { density: 0.8 } }),
  band: g(0x66625e, { scan: 'granite', mode: 2, cell: [0.6, 0.3], a: 0.006, b: 0.1, r: 0.6, bake: { density: 0.6 } }),
  kerb: g(0xa69a90, { scan: 'granite', mode: 2, cell: [1.5, 3], a: 0.006, b: 0.08, r: 0.6, wear: 0.8, str: 1.2 }),
  soil: g(0x3e3a2a, { scan: 'concrete', r: 0.95, str: 1.4, bake: { density: 0.3 } }),
  bollard: g(0x55575a, { scan: 'concrete', r: 0.6, bake: thin }),
  glass: surface({ color: 0x5c6c74, roughness: 0.05, metalness: 0.8, opacity: 0.28, variation: 0 }),
  bulb: lamp(0xffd6a8, 2.6),
  bulbIn: lamp(0xffd0a0, 2.4, 0.8),
  bulbCool: lamp(0xd8e6ff, 2.6),
  inFloor: g(0xa8a094, { scan: 'granite', mode: 2, cell: [1.2, 1.2], a: 0.006, b: 0.1, r: 0.3, inside: 1 }),
  inWall: g(0xb8aa94, { scan: 'cast-stone', mode: 2, cell: [1.5, 1.2], a: 0.008, b: 0.1, r: 0.6, inside: 1, str: 0.5 }),
  inCeil: g(0xcfc8bc, { r: 0.9, inside: 1 }),
  inWood: g(0x7a5234, { scan: 'timber', r: 0.5, inside: 1.1, bake: thin }),
  inDark: g(0x3a3a3c, { r: 0.5, inside: 1.2, bake: thin }),
  inSteel: g(0x9a9c9e, { r: 0.4, m: 0.5, inside: 1.1, bake: thin }),
};
