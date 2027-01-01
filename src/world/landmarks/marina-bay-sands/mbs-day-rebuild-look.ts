// Surfaces of the rebuilt SkyPark deck. They run inside the deck's photographic program (deckphoto.ts) and reuse
// its textures; without them, and at a distance, the kit's own surfaces stand in.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { HULL_LIGHT_ON } from './hull-light';
import { CORES, POOL0, POOL1 } from './layout';
import { M } from './mats';
import { GROVES, HW, L, SOUTH_HALL, SW_HALL } from './mbs-day-rebuild-plan';

const blank = new THREE.DataTexture(new Uint8Array([60, 50, 40, 255]), 1, 1);
blank.needsUpdate = true;
export const mdrU = { uMdRooms: { value: blank as THREE.Texture } };

/** Interiors of the pavilions and lift lobbies, generated from text prompts. */
export async function loadDeckRooms() {
  try {
    const buf = await assetIO.tryRead('landmarks/marina-bay-sands/mbs-day-rebuild/rooms.webp');
    if (!buf) return;
    // Seen from the drive strip, 640 x 480 a room is plenty.
    const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { imageOrientation: 'flipY', resizeWidth: 1280, resizeHeight: 960, resizeQuality: 'high' });
    const t = new THREE.Texture(img);
    t.name = 'mbs-day-rebuild-rooms';
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    mdrU.uMdRooms.value = t;
  } catch (e) { console.warn('skypark interiors unavailable', e); }
}

const f = (v: number) => v.toFixed(2);
const MODE = { deck: 10, water: 11, glass: 12, clad: 13, slat: 14, stone: 15, paint: 16, solar: 17, soil: 18, pave: 19, room: 20, lamp: 21, cloth: 22, timber: 23 };

export const MDR_PARS = /* glsl */`
const vec3 MD_SEA = vec3(0.02, 0.15, 0.19);
const float MD_REFL = 0.5;
// 1 on the drive strip and 2 on the other decking of the rebuilt deck.
int mdDeck = 0;
// Distance over the deck to the nearest building and bed of the rebuilt plan.
vec2 mdNear(vec2 a, float c) {
  float s = a.x, d = a.y;
  float tall = min(dlBox(a, vec2(${f(CORES[0].s)}, ${f(CORES[0].d)}), vec2(9.0, 3.7)), dlBox(a, vec2(${f(CORES[1].s)}, ${f(CORES[1].d)}), vec2(9.0, 3.7)));
  tall = min(tall, max(dlSpan(s, ${f(L.hall[0])}, ${f(L.hall[1])}), c + ${f(HW + L.hallBack - 0.5)} - d));
  tall = min(tall, max(dlSpan(s, ${f(SOUTH_HALL[0])}, ${f(SOUTH_HALL[1])}), c + ${f(HW + 2.1)} - d));
  tall = min(tall, max(dlSpan(s, ${f(SW_HALL[0])}, ${f(SW_HALL[1])}), d - (c - ${f(HW + 1.9)})));
  float low = max(dlSpan(s, ${f(POOL0)}, ${f(POOL1)}), abs(d - (c - ${f(HW + 0.7)})));
${GROVES.map((g) => { const m = (g.s0 + g.s1) / 2; return `  low = min(low, max(dlSpan(s, ${f(g.s0)}, ${f(g.s1)}), ${g.side > 0 ? `${f(g.d0(m))} - d` : `d - ${f(g.d1(m))}`}));`; }).join('\n')}
  return vec2(max(tall, 0.0), max(low, 0.0));
}
uniform sampler2D uMdRooms;
// Interior k of the 2 x 2 atlas, p in 0..1.
vec3 mdIn(float k, vec2 p, vec2 dx, vec2 dy) {
  vec2 o = vec2(mod(k, 2.0), 1.0 - floor(k / 2.0));
  float lim = max(1.0, max(length(dx), length(dy)) / 0.03);
  return textureGrad(uMdRooms, (o + clamp(p, 0.01, 0.99)) * 0.5, dx * 0.5 / lim, dy * 0.5 / lim).rgb;
}
// Slope of small wind ripples.
vec2 mdWave(vec2 p, float t) {
  vec2 s = vec2(0.0);
  s += vec2(0.8, 0.6) * cos(dot(p, vec2(0.8, 0.6)) * 3.1 + t * 1.7);
  s += vec2(-0.5, 0.87) * cos(dot(p, vec2(-0.5, 0.87)) * 4.3 + t * 2.1) * 0.8;
  s += vec2(0.96, -0.28) * cos(dot(p, vec2(0.96, -0.28)) * 6.7 + t * 2.6 + sin(p.y * 1.3)) * 0.6;
  s += vec2(0.2, 0.98) * cos(dot(p, vec2(0.2, 0.98)) * 9.1 - t * 3.0 + sin(p.x * 2.1)) * 0.45;
  return s;
}
// x: 1 water, 2 glass, 3 other rebuilt surface. yzw: weights.
vec4 mdK = vec4(0.0);
vec3 mdAdd = vec3(0.0);
float mdL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float mdCov(float x, float c, float h, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - c + h) + vec2(-0.5, 0.5) * w;
  vec2 i = floor(s) * 2.0 * h + min(fract(s), 2.0 * h);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float mdBox(float x, float a, float b, float w) { w = max(w, 1e-4); return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0); }
vec3 mdSky(vec3 r) {
#ifdef SR_LIT
  if (srBound) return mix(srHorizonColor, srSkyColor, smoothstep(0.0, 0.55, r.y));
#endif
  return mix(vec3(0.75, 0.82, 0.9), vec3(0.35, 0.5, 0.8), smoothstep(0.0, 0.55, r.y));
}
`;

/** The rebuilt decking takes the deck program's own timber, so the drive strip keeps its surface. */
export const MDR_PRE = /* glsl */`
if (mode == 10) { mdDeck = lmU0.y > 0.5 ? 2 : 1; mode = mdDeck; }
`;

/** Runs after the deck program's own modes and before its night lighting. */
export const MDR_CODE = /* glsl */`
if (mdDeck > 0 && dlK > 0.0) {
  float c0 = dlStrip(arc.x), a = abs(mdDeck == 1 ? uv.y : arc.y - c0);
  vec2 nr = mdNear(arc, c0);
  dlOcc = (1.0 - 0.4 * exp(-nr.x / 2.5)) * (1.0 - 0.4 * exp(-nr.y / 0.8)) * (1.0 - 0.25 * exp(-abs(a - ${f(HW)}) / 0.35));
}
if (mode >= 10) {
  int md = mode;
  vec3 V = normalize(cameraPosition - vLmWorld);
  float ndv = clamp(dot(V, N), 0.0, 1.0);
  vec2 fw = max(abs(dx) + abs(dy), vec2(1e-4));
  float px = max(fw.x, fw.y);
  float ao = vLmColor.a;
  vec3 base = vLmColor.rgb;
  float disp = lmDisplay();
  vec3 warm = vec3(1.0, 0.72, 0.45);
  col = base; emit = vec3(0.0); rough = 0.8; metal = 0.0;
  normal = lmN0;
  mdK = vec4(3.0, 0.4, 0.4, 0.0);
  mode = 0;
  if (md == 11) {
    // Pool water. uv = (s, d).
    float t = uLmTime;
    vec2 warp = vec2(lmN(uv * 0.7), lmN(uv * 0.7 + 9.0)) * 1.6;
    float fade = 1.0 - smoothstep(0.15, 1.2, px);
    vec2 tilt = mdWave(uv + warp, t) * 0.0455 * mix(0.3, 1.0, fade);
    float g1 = textureGrad(uSpPool, uv / 9.0 + warp * 0.03, dx / 9.0, dy / 9.0).g;
    float rip = clamp(g1 / 0.144, 0.5, 2.0);
    vec2 o = normalize(vLmWorld.xz - vec2(369.7, -288.9)), nn = vec2(o.y, -o.x);
    vec2 tw = nn * tilt.x + o * tilt.y;
    vec3 wn = normalize(vec3(tw.x, 1.0, tw.y));
    normal = normalize(mat3(viewMatrix) * wn);
    vec3 body = MD_SEA * (0.7 + 0.3 * rip) * mix(0.6, 1.0, ao);
    col = body * mix(0.4, 1.0, day);
    rough = 0.12;
    float fr = 0.03 + 0.97 * pow(1.0 - clamp(dot(V, wn), 0.0, 1.0), 5.0);
    mdK = vec4(1.0, clamp(fr * MD_REFL, 0.0, 1.0), mix(0.55, 1.0, ao), fr);
    mdAdd = mdSky(reflect(-V, wn)) * mdK.y;
    // After dusk the water is a muted sea green, brightest by the lamps in the near wall.
    float lampK = 0.75 + 0.5 * (1.0 - ao) + 0.15 * sin(uv.x * 0.9);
    emit = body * 0.3 * disp * day + vec3(0.016, 0.03, 0.024) * (0.85 + 0.2 * rip) * lampK * night;
#ifdef SR_LIT
    srWetMask = 0.0;
#endif
  } else if (md == 12) {
    // Glazing over a room. uv = (along, up from the sill); lmU0.yz = bay width and height, w = gain, lmU1.x = 1 for lobbies.
    vec2 sz = lmU0.yz;
    vec2 g = uv / sz, id = floor(g), f = fract(g);
    vec3 Vv = normalize(vViewPosition);
    vec3 rv = vec3(dot(-Vv, lmTg), dot(-Vv, lmBt), max(ndv, 0.2));
    float rr = lmH(vec2(id.x, 3.0));
    float k = lmU1.x > 0.5 ? 2.0 : (rr < 0.5 ? 0.0 : rr < 0.8 ? 3.0 : 1.0);
    // Shallow parallax into the photograph, mirrored in alternate bays.
    vec2 sh = rv.xy / rv.z * 0.06;
    vec2 p = vec2(0.5) + (f - 0.5) * vec2(0.8, 0.9) + clamp(sh, vec2(-0.1, -0.05), vec2(0.1, 0.05));
    if (fract(rr * 7.0) > 0.5) p.x = 1.0 - p.x;
    vec3 in_ = mdIn(k, p, dx / sz, dy / sz) * (k == 1.0 ? 1.8 : k == 2.0 ? 0.7 : 1.0);
    in_ *= (0.85 + 0.3 * fract(rr * 13.0)) * mix(1.0, 0.55, smoothstep(0.55, 1.0, f.y));
    float pw = sz.x / 3.0;
    float frame = max(mdCov(uv.x / pw, 0.0, 0.02, fw.x / pw), max(mdBox(f.y * sz.y, -1.0, 0.1, fw.y), mdBox(f.y * sz.y, sz.y - 0.1, sz.y + 1.0, fw.y)));
    float fr = 0.06 + 0.94 * pow(1.0 - ndv, 5.0);
    vec3 r = reflect(-V, N);
    // Reflected palms and parapet break up the sky.
    float az = atan(r.z, r.x);
    float trees = smoothstep(0.03, -0.03, r.y - 0.02 - 0.3 * lmN(vec2(az * 9.0, 1.0)) * lmN(vec2(az * 23.0, 4.0)));
    vec3 env = mix(mdSky(r), vec3(0.07, 0.08, 0.06) * disp, trees * 0.8);
    float kr = clamp(fr * 1.2 + 0.08, 0.0, 0.7);
    mdAdd = env * kr * (1.0 - frame) * mix(0.6, 1.0, ao);
    mdK = vec4(2.0, kr, 0.0, 0.0);
    emit = (in_ * 1.3 * lmU0.w * (1.0 - kr) * 0.6 * disp * day + in_ * vec3(1.2, 0.95, 0.7) * 0.8 * night) * (1.0 - frame);
    col = mix(vec3(0.02), vec3(0.05), frame);
    rough = mix(0.06, 0.5, frame);
    mode = 4;
#ifdef SR_LIT
    srWetMask = 0.0;
#endif
  } else if (md == 13) {
    // Metal cladding panels. uv in metres; lmU0.yz = panel size, w = core flag.
    vec2 sz = lmU0.yz, g = uv / sz, id = floor(g), f = fract(g);
    float r = lmH(id + 11.0);
    vec3 tex = textureGrad(uSpClad, uv / vec2(7.5, 6.4), dx / vec2(7.5, 6.4), dy / vec2(7.5, 6.4)).rgb / 0.43;
    col = base * mix(1.0, mdL(tex), 0.5) * (0.95 + 0.1 * r);
    float j = max(mdCov(g.x, 0.0, 0.012 / sz.x, fw.x / sz.x), mdCov(g.y, 0.0, 0.012 / sz.y, fw.y / sz.y));
    col *= 1.0 - 0.65 * j;
    // Faint run-off under each joint.
    col *= 1.0 - 0.06 * smoothstep(0.7, 1.0, f.y) * lmN(vec2(uv.x * 3.0, id.y));
    vec2 tl = (vec2(r, lmH(id + 5.0)) - 0.5) * 0.05;
    normal = normalize(lmN0 + lmTg * tl.x + lmBt * tl.y);
    rough = 0.42; metal = 0.15;
    mdK.yz = vec2(0.8, 0.6);
    emit = col * warm * 0.06 * night;
    mode = 5;
  } else if (md == 14) {
    // Vertical timber battens. uv in metres.
    float g = uv.x / 0.16, id = floor(g);
    float gap = mdCov(g, 0.0, 0.16, fw.x / 0.16);
    vec3 w = textureGrad(uSpWood, uv.yx / vec2(14.0, 9.6), dx.yx / vec2(14.0, 9.6), dy.yx / vec2(14.0, 9.6)).rgb;
    float res = 1.0 - smoothstep(0.05, 0.2, px);
    col = w * base * 4.0 * (1.0 + (lmH(vec2(id, 2.0)) - 0.5) * 0.3 * res);
    col = mix(col, vec3(0.015, 0.012, 0.01), gap);
    emit = col * warm * 0.2 * night;
    mode = 8;
  } else if (md == 15) {
    vec3 w = textureGrad(uSpWall, uv / 2.2, dx / 2.2, dy / 2.2).rgb / vec3(0.422, 0.344, 0.247);
    col = base * mix(vec3(mdL(w)), w, 0.6);
    emit = col * warm * 0.15 * night;
    rough = 0.9;
  } else if (md == 16) {
    // Painted steel, render and plain finishes. lmU0.y roughness, z metal.
    col = base * (0.96 + 0.08 * lmMacro);
    rough = lmU0.y; metal = lmU0.z;
    mdK.yz = vec2(0.7, 0.6);
    emit = col * warm * 0.05 * night;
  } else if (md == 17) {
    vec2 sz = vec2(1.7, 1.05), g = uv / sz;
    float fr = max(mdCov(g.x, 0.0, 0.02, fw.x / sz.x), mdCov(g.y, 0.0, 0.03, fw.y / sz.y));
    float cell = max(mdCov(g.x * 10.0, 0.0, 0.04, fw.x / sz.x * 10.0), mdCov(g.y * 6.0, 0.0, 0.04, fw.y / sz.y * 6.0));
    col = mix(vec3(0.03, 0.045, 0.08) + cell * 0.04, vec3(0.5), fr);
    rough = 0.2; metal = 0.3; mdK.yz = vec2(0.8, 0.6);
  } else if (md == 18) {
    vec3 w = textureGrad(uSpMulch, uv / 2.5, dx / 2.5, dy / 2.5).rgb;
    col = mix(w, vec3(0.05, 0.07, 0.025) * (0.6 + 0.8 * lmN(uv * 1.7)), 0.55);
    emit = col * 0.15 * night; rough = 0.95;
  } else if (md == 19) {
    // Stone paving.
    vec2 sz = vec2(1.2, 0.6), g = uv / sz;
    g.x += mod(floor(g.y), 2.0) * 0.5;
    float j = max(mdCov(g.x, 0.0, 0.006, fw.x / sz.x), mdCov(g.y, 0.0, 0.012, fw.y / sz.y));
    col = base * (0.93 + 0.14 * lmH(floor(g))) * (0.92 + 0.16 * lmFine) * (0.94 + 0.12 * lmMacro) * (1.0 - 0.45 * j);
    rough = 0.7;
    emit = col * warm * 0.15 * night;
  } else if (md == 20) {
    // Inside the pavilions: sheltered from the sky and lit warmly. lmU0.y = pattern, z = gain.
    int p = int(lmU0.y + 0.5);
    vec3 lit = vec3(1.0, 0.9, 0.78);
    if (p == 1) col = textureGrad(uSpWood, uv.yx / vec2(14.0, 9.6), dx.yx / vec2(14.0, 9.6), dy.yx / vec2(14.0, 9.6)).rgb * base * 5.0;
    else if (p == 3) {
      // Lift lobby. uv in metres over a 6 m bay.
      col = mdIn(2.0, vec2(uv.x / 6.0, 0.08 + uv.y / 4.0 * 0.84), dx / vec2(6.0, 4.8), dy / vec2(6.0, 4.8)) * 0.8;
      lit = vec3(1.0);
    } else if (p >= 2) {
      // Photographed interior on the back wall. uv in bays.
      float k = mod(floor(uv.x), 2.0);
      vec2 f = fract(uv);
      if (mod(floor(uv.x / 2.0), 2.0) > 0.5) f.x = 1.0 - f.x;
      col = mdIn(k, vec2(f.x, 0.14 + f.y * 0.62), dx, dy) * (k > 0.5 ? 2.4 : 1.0);
      lit = vec3(1.0);
    }
    emit = col * lit * (lmU0.z * 1.08 * disp * day + 0.5 * night) * ao;
    col *= p >= 2 ? 0.2 : 0.6;
    rough = 0.7; mdK.yz = vec2(0.2);
  } else if (md == 21) {
    emit = base * (0.8 * disp * day + 2.0 * night);
    col = base * 0.3;
  } else if (md == 22) {
    // Fabric. lmU0.y = weave strength.
    float wv = (lmN(uv * 40.0) - 0.5) * lmFineK;
    col = base * (1.0 + wv * 0.3 * lmU0.y) * (0.94 + 0.12 * lmN(uv * 3.0));
    rough = 0.95; mdK.yz = vec2(0.2);
    emit = col * warm * 0.12 * night;
  } else if (md == 23) {
    vec3 w = textureGrad(uSpWood, uv / vec2(14.0, 9.6), dx / vec2(14.0, 9.6), dy / vec2(14.0, 9.6)).rgb / vec3(0.157, 0.124, 0.105);
    col = base * mix(vec3(1.0), w, 0.8);
    rough = 0.7;
    emit = col * warm * 0.15 * night;
  }
  diffuseColor.rgb = col;
  roughnessFactor = rough; metalnessFactor = metal;
  totalEmissiveRadiance = emit;
${HULL_LIGHT_ON ? `  // The lift cores rise above the reach of the deck's night lighting.
  if (md == 13 && h >= 10.5) {
    float w = smoothstep(0.3, 0.9, uLmNight) * min(uLmGlow, 1.0);
    if (w > 0.0) hlSkin = vec4(hlDeckClad(hlArc(vLmWorld), hlN(vLmWorld, N), max(max(length(ax), length(ay)), 0.02)) * clamp(hlL(col) * 2.0, 0.7, 1.3), w);
  }` : ''}
}
`;

export const MDR_LIT = /* glsl */`
if (mdK.x > 0.0) {
  float mdDay = 1.0 - smoothstep(0.1, 0.8, uLmNight);
  if (mdK.x < 1.5) {
    // Water: keep the engine's reflection where it is plausible, lifted toward open sky.
    vec3 env = reflectedLight.indirectSpecular;
    vec3 refl = mix(env * MD_REFL, mdAdd, 0.35) * mdK.z;
    reflectedLight.indirectSpecular = mix(env * 0.45, refl, mdDay);
    reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(2.0)) * 0.6;
  } else if (mdK.x < 2.5) {
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular * 0.35, mix(reflectedLight.indirectSpecular * 1.5, mdAdd, 0.6), mdDay);
    reflectedLight.directSpecular *= 0.3;
  } else {
    reflectedLight.indirectSpecular *= mdK.y; reflectedLight.directSpecular *= mdK.z;
  }
}
${HULL_LIGHT_ON ? '// The long pavilion shows more glazing than the two it replaces.\nif (mdK.x > 1.5 && mdK.x < 2.5) hlSkin.rgb *= 0.7;' : ''}
`;

const wash = (color: number, intensity: number) => ({ mode: 'flood' as const, color, intensity, reach: 1e4 });
const fine = { density: 0 };

/** One surface of the deck: its mode in the deck program and the kit surface that stands in for it. */
function make(uber: THREE.Material | undefined) {
  const S = (mode: number, color: number, p: number[], fb: Surface | SurfaceSpec) => {
    if (uber) return surface({ color, roughness: 0.7, variation: 0, grime: 0, realism: 0, params: [mode, ...p], uber });
    return 'index' in fb && 'key' in fb ? (fb as Surface) : surface({ bake: fine, ...(fb as SurfaceSpec) });
  };
  const paint = (color: number, rough = 0.5, metal = 0) => S(MODE.paint, color, [rough, metal], { color, roughness: rough, metalness: metal, glow: wash(0xffd8a8, 0.1) });
  const cloth = (color: number, weave = 1) => S(MODE.cloth, color, [weave], { color, roughness: 0.9, glow: wash(0xffc890, 0.1) });
  const room = (color: number, p: number, k = 1) => S(MODE.room, color, [p, k], { color, roughness: 0.8, glow: wash(0xffc890, 0.6) });
  const timber = (color: number) => S(MODE.timber, color, [], { color, roughness: 0.7, glow: wash(0xffc890, 0.12) });
  return {
    deck: S(MODE.deck, 0x808080, [0], M.strip),
    side: S(MODE.deck, 0x808080, [1], M.tDeckWood),
    boards: S(MODE.deck, 0x808080, [1], M.tDeckWood),
    water: S(MODE.water, 0x808080, [], M.pool),
    glass: S(MODE.glass, 0x808080, [6, 3.9, 1], M.cafe),
    lobby: S(MODE.glass, 0x808080, [6, 4.2, 1, 1], M.cafe),
    core: S(MODE.clad, 0xb9bcbd, [2.4, 1.5, 1], M.coreBox),
    clad: S(MODE.clad, 0xd2d2ce, [3, 1.2, 0], M.cladding),
    slat: S(MODE.slat, 0x8a7462, [], M.timber),
    stone: S(MODE.stone, 0x9c8f7c, [], M.curb),
    coping: paint(0xb4b0a8, 0.6),
    white: paint(0xdcdcd8, 0.45, 0.05),
    roof: paint(0xb8b8b4, 0.7),
    soffit: paint(0xc8c6c0, 0.7),
    dark: paint(0x2c2e30, 0.5, 0.3),
    steel: paint(0xa8acae, 0.3, 0.9),
    gutter: paint(0x24292a, 0.3),
    float: paint(0xe8e8e4, 0.4),
    solar: S(MODE.solar, 0x808080, [], M.solar),
    soil: S(MODE.soil, 0x808080, [], M.lawn),
    pave: S(MODE.pave, 0x9a968e, [], M.tDeckStone),
    floor: room(0x9a8c7a, 0, 0.8),
    bar: room(0x806040, 2, 1.0),
    ceil: room(0x7a6858, 1, 0.7),
    hall: room(0x806040, 3, 1.1),
    lamp: S(MODE.lamp, 0xffd8a0, [], M.tLed),
    frame: paint(0x2a2624, 0.6),
    pad: cloth(0x8f8b84),
    padLight: cloth(0xd6d2c8),
    towel: cloth(0xe6e6e4, 0.5),
    towel2: cloth(0xc9ccd0, 0.5),
    red: cloth(0x8e3a32, 0.4),
    cream: cloth(0xd8d0c0, 0.4),
    table: timber(0x6a4a34),
    wicker: timber(0x4a3a2e),
    seat: room(0xb8ae9c, 0, 0.7),
    seatDark: room(0x5a4a3c, 0, 0.8),
  };
}
export type DeckMats = ReturnType<typeof make>;
let near: DeckMats | undefined, far: DeckMats | undefined;
export function deckMats(uber?: THREE.Material): DeckMats {
  return uber ? (near ??= make(uber)) : (far ??= make(undefined));
}
