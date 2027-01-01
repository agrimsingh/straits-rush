/** Shader extensions for riding: car-local reflections, tunnel bores and the lined track wall. */
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../render/lighting/shared';
import { makeMaterial, toGeometry, type Shared } from '../kit/material';
import type { CarEnv } from './cabin';
import { carWearPars } from './car-wear';
import { LAMP_AT, LAMP_GAP, PAT_BORE, PAT_WALL, RING, TUNNEL_PERIOD, boreGeometry, trackSpecs } from '../kit/tunnel';

const f1 = (v: number) => v.toFixed(3);
const SURFACE_END = 'diffuseColor.rgb = pat == 17';

/** Adds `code` after the stock surface patterns. */
function addPatterns(src: string, code: string) {
  return src.replace(SURFACE_END, `${code}\n${SURFACE_END}`);
}

const helpers = /* glsl */ `
// Anti-aliased line of half width w at distance d.
float rLine(float d, float w, float fw) { return (1.0 - smoothstep(w - fw, w + fw, abs(d))) * clamp(w * 2.0 / max(fw, 1e-4), 0.0, 1.0); }
float rNoise(vec2 p, float period) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = mod(i.x, period), b = mod(i.x + 1.0, period);
  return mix(mix(tH(vec2(a, i.y)), tH(vec2(b, i.y)), f.x), mix(tH(vec2(a, i.y + 1.0)), tH(vec2(b, i.y + 1.0)), f.x), f.y);
}
`;

// Lined track wall: enamelled panels over a dark dado, with a fine even grain.
const wallPattern = /* glsl */ `
if (pat == ${PAT_WALL}) {
  vec2 q = vTUv; vec2 fw = max(fwidth(q), vec2(0.001));
  float grain = textureGrad(uAlb, vec3(q / 2.4, 2.0), tdx / 2.4, tdy / 2.4).r / 0.6;
  vec2 cell = vec2(q.x / 1.2, (q.y - 0.9) / 1.4);
  vec2 e = abs(fract(cell + 0.5) - 0.5) * vec2(1.2, 1.4);
  float joint = max(rLine(e.x, 0.006, fw.x), rLine(e.y, 0.006, fw.y));
  float tone = 0.97 + 0.06 * tH(floor(cell));
  float dado = 1.0 - smoothstep(0.9 - fw.y, 0.9 + fw.y, q.y);
  float band = smoothstep(2.0 - fw.y, 2.0 + fw.y, q.y) * (1.0 - smoothstep(2.12 - fw.y, 2.12 + fw.y, q.y));
  vec3 c = tAlb * tone * mix(1.0, grain, 0.12);
  c = mix(c, vec3(0.07, 0.075, 0.08) * mix(1.0, grain, 0.2), dado);
  c = mix(c, vec3(0.12, 0.15, 0.19), band);
  tAlb = c * (1.0 - 0.65 * joint);
  tR = mix(0.42, 0.7, max(dado, joint));
  tCav = 1.0 - 0.3 * joint;
}
`;

const RINGS = Math.round(TUNNEL_PERIOD / RING);
const borePattern = /* glsl */ `
if (pat == ${PAT_BORE}) {
  vec2 q = vTUv; vec2 fw = max(fwidth(q), vec2(0.001));
  float u = q.x / ${f1(RING)}, ring = mod(floor(u), ${RINGS}.0);
  float v = q.y / 2.6 + fract(ring * 0.382);
  vec2 e = vec2(abs(fract(u + 0.5) - 0.5) * ${f1(RING)}, abs(fract(v + 0.5) - 0.5) * 2.6);
  float joint = max(rLine(e.x, 0.022, fw.x), rLine(e.y, 0.014, fw.y));
  float tone = 0.8 + 0.3 * tH(vec2(ring, floor(v)));
  // 28 repeats of a 3 m grain per period
  vec2 gq = q / 3.0;
  float grain = textureGrad(uAlb, vec3(gq, 2.0), tdx / 3.0, tdy / 3.0).r / 0.6;
  float grime = rNoise(vec2(q.x / 6.0, q.y / 1.5), ${(TUNNEL_PERIOD / 6).toFixed(1)});
  // bolt pockets
  vec2 pk = vec2((fract(u) - 0.5) * ${f1(RING)}, (fract(v * 2.0) - 0.5) * 1.3);
  float pocket = rLine(length(pk), 0.05, max(fw.x, fw.y));
  tAlb *= tone * mix(1.0, grain, 0.35) * (0.8 + 0.3 * grime) * (1.0 - 0.7 * joint) * (1.0 - 0.5 * pocket);
  tCav = 1.0 - 0.4 * joint;
}
`;

// Per-pixel light from the lamp row, plus spill from the car windows around the viewer.
const boreLight = /* glsl */ `
{
  vec3 n = normalize(cross(dFdx(vTPos), dFdy(vTPos)));
  float k0 = floor(vTPos.z / ${f1(LAMP_GAP)});
  float e = 0.0;
  for (int i = -1; i <= 1; i++) {
    float lz = (k0 + float(i) + 0.5) * ${f1(LAMP_GAP)};
    vec3 d = vec3(${f1(LAMP_AT[0] - 0.3)}, ${f1(LAMP_AT[1] - 0.2)}, clamp(vTPos.z, lz - 0.6, lz + 0.6)) - vTPos;
    float d2 = dot(d, d);
    float lam = max(dot(n, d) * inversesqrt(d2 + 1e-4), 0.0);
    e += 7.0 * (0.3 + 0.7 * lam) / (1.0 + d2 * 0.7) * (1.0 - smoothstep(40.0, 110.0, d2));
  }
  {
    float lz = floor(vTPos.z / ${f1(LAMP_GAP)} + 0.5) * ${f1(LAMP_GAP)};
    vec3 d = vec3(-2.2, 1.6, lz) - vTPos; float d2 = dot(d, d);
    e += 3.0 * (0.3 + 0.7 * max(dot(n, d) * inversesqrt(d2 + 1e-4), 0.0)) / (1.0 + d2 * 0.7) * (1.0 - smoothstep(20.0, 49.0, d2));
  }
  float dist = length(vTW - cameraPosition);
  float spill = 0.3 * exp(-dist * 0.1) * (1.0 - smoothstep(1.0, 3.2, abs(vTPos.y - 1.4)));
  float fade = 1.0 - smoothstep(45.0, 110.0, dist);
  tIrr = (vec3(0.10, 0.105, 0.12) + vec3(1.0, 0.84, 0.64) * e + vec3(0.95, 0.97, 1.0) * spill) * uGain.x * fade;
  tE *= fade;
}
`;

/** Builds the bores for every recorded track and teaches `wall` the lined track wall. */
export function addTunnels(owner: object, chunks: Map<string, THREE.Group>, sh: Shared, wall: THREE.Material) {
  extendMaterial(wall, {
    id: 'transit-trackwall',
    apply(s) { s.fragmentShader = addPatterns(inject(s.fragmentShader, 'clipping_planes_pars_fragment', helpers), wallPattern); },
  });
  const owned: { dispose(): void }[] = [];
  const mat = makeMaterial(sh);
  mat.name = 'transit-bore';
  mat.defines = { ...mat.defines, SR_NO_DIRECT: '' };
  extendMaterial(mat, {
    id: 'transit-bore',
    apply(s) {
      let f = addPatterns(inject(s.fragmentShader, 'clipping_planes_pars_fragment', helpers), borePattern);
      f = f.replace('float tEm = tE * uGain.y;', `${boreLight}\nfloat tEm = tE * uGain.y;`);
      s.fragmentShader = f.replace(/vec3 env = tEnv\([^;]*;/, 'vec3 env = tIrr * 0.25;').replace('if (uProbeAt.w > 0.5', 'if (false');
    },
  });
  owned.push(mat);
  const geos = new Map<string, THREE.BufferGeometry>();
  for (const t of trackSpecs(owner)) {
    const key = `${t.half}|${t.len}`;
    let g = geos.get(key);
    if (!g) { geos.set(key, (g = toGeometry(boreGeometry(t.half, t.len)))); owned.push(g); }
    const m = new THREE.Mesh(g, mat);
    m.name = 'transit-bore';
    m.position.set(t.x, t.y, 0); m.rotation.y = t.side > 0 ? 0 : Math.PI;
    m.updateMatrix(); m.matrixAutoUpdate = false;
    chunks.get(t.chunk)?.add(m);
  }
  return { dispose() { for (const o of owned) o.dispose(); } };
}

const carPars = /* glsl */ `
// 0..1 where a tunnel lamp passes this point of the train.
float carPulse(float z, float width) {
  float ph = abs(fract((z + uInst.y) / ${f1(LAMP_GAP)}) - 0.5) * ${f1(LAMP_GAP)};
  return exp(-ph * ph / (width * width));
}
// What lies outside the windows.
vec3 carOutside(vec3 R, float z) {
  float station = 0.75 + 0.5 * smoothstep(0.1, 0.5, R.y) - 0.3 * (1.0 - smoothstep(0.05, 0.15, abs(R.y - 0.05)));
  vec3 tunnel = vec3(0.04) + vec3(1.0, 0.8, 0.55) * 1.6 * carPulse(z, 1.5) * step(R.x * uCarState.y, 0.0);
  return mix(tunnel, vec3(station), uCarState.x);
}
// Reflection inside the saloon: the ray is traced to the walls, floor and ceiling of the car.
vec3 carEnv(vec3 R, vec3 P, float rough, vec3 irr) {
  float top = clamp(P.y + 0.04, 2.26, CW_TOP);
  vec3 p = clamp(P, vec3(-1.44, 0.02, -1e4), vec3(1.44, top - 0.02, 1e4));
  vec3 r = R + vec3(1e-4);
  float tx = ((r.x > 0.0 ? 1.46 : -1.46) - p.x) / r.x;
  float ty = ((r.y > 0.0 ? top : 0.0) - p.y) / r.y;
  float t = min(tx, ty);
  float base = dot(irr, vec3(0.3333)) * 0.36;
  vec3 tintc = irr / max(dot(irr, vec3(0.3333)), 1e-3);
  // horizontal surfaces: ceiling with two lamp strips, or floor
  vec3 hc = p + r * ty;
  float bc = 0.03 + rough * (0.3 + min(ty, 10.0) * 0.5);
  float lamp = (1.0 - smoothstep(0.07 - bc * 0.5, 0.07 + bc, abs(abs(hc.x) - 0.88))) * 0.14 / (0.14 + bc);
  vec3 horiz = r.y > 0.0 ? vec3(0.8 + lamp * 3.0) : vec3(0.55);
  // side walls with window bands
  vec3 hw = p + r * tx;
  float bw = 0.04 + rough * (0.3 + min(tx, 10.0) * 0.5);
  float dz = abs(mod(hw.z + 2.85, 5.7) - 2.85); // distance from the middle of a bay
  float win = (1.0 - smoothstep(1.25 - bw, 1.25 + bw, dz)) * smoothstep(0.97 - bw, 0.97 + bw, hw.y) * (1.0 - smoothstep(1.86 - bw, 1.86 + bw, hw.y));
  float door = smoothstep(2.4 - bw, 2.4 + bw, dz) * smoothstep(0.8 - bw, 0.8 + bw, hw.y) * (1.0 - smoothstep(1.85 - bw, 1.85 + bw, hw.y));
  float wallv = mix(0.6, 0.85, smoothstep(0.9 - bw, 0.95 + bw, hw.y));
  vec3 side = mix(vec3(wallv), carOutside(R, hw.z), max(win, door) * 0.8);
  float edge = 0.05 + rough * 1.5;
  vec3 v = mix(side, horiz, smoothstep(-edge, edge, tx - ty));
  // rough surfaces and long rays settle toward a smooth gradient
  float avg = mix(0.68, 0.9, smoothstep(-0.7, 0.8, R.y));
  v = mix(v, vec3(avg), clamp(smoothstep(0.25, 0.5, rough) * 0.85 + smoothstep(6.0, 16.0, t), 0.0, 1.0));
  return tintc * base * v * 1.25;
}
// Reflection on the body shell: a soft station hall, or passing lamps in the tunnel.
vec3 shellEnv(vec3 R, vec3 P, float rough, vec3 irr) {
  float base = dot(irr, vec3(0.3333)) * 0.4;
  float blur = 0.1 + rough;
  float hall = mix(0.6, 1.0, smoothstep(-0.3 - blur, 0.6 + blur, R.y));
  hall += 0.8 * (1.0 - smoothstep(0.05, 0.05 + blur * 0.6, abs(R.y - 0.45)));
  hall *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.15 + blur, abs(R.y - 0.05)));
  vec3 tunnel = vec3(0.25) + vec3(1.0, 0.8, 0.55) * 2.5 * carPulse(P.z, 2.0);
  return base * mix(tunnel, vec3(hall), uCarState.x);
}
`;

/** Strength of the planar reflection in a mirror ceiling. */
const CAR_MIRROR = 0.62;

const carReflect = /* glsl */ `vec3 cR = carLocal(Rw); vec3 cI = mix(tIrr, vec3(dot(tIrr, vec3(.333))), 0.3);
  vec3 env;
  if (carShell > 0.5) env = shellEnv(cR, carP, ro, cI) * mix(0.35, 1.0, vTCol.a);
  else {
    bool flr = pat == 10;
    float steel = smoothstep(0.3, 0.7, tM), fg = uCarTurn.w;
    // Vinyl spreads reflections along the view, so its lookup stays sharper than its roughness.
    float pr = flr ? mix(0.45, 0.24, fg) : ro;
    env = carEnv(cR, carP, pr, cI);
    if (uCarAt.w > 0.5) {
      vec3 pc = cwProbe(cR, carP, pr);
      if (flr) pc = trSoft(0.5 * pc + 0.5 * cwProbe(normalize(cR + vec3(0.0, 0.1, 0.0)), carP, pr), 0.8);
      env = mix(env, pc, flr ? 0.6 : 0.85);
    }
    float glint = cwGlint(cR, carP, flr ? mix(0.5, 0.3, fg) : ro, flr ? 0.7 : 1.0);
    env += vec3(1.0, 0.98, 0.95) * glint * uCarRows.w * (flr ? 1.1 * mix(0.5, 1.0, fg) : 1.2) * (uCarAt.w > 0.5 && !flr ? 0.6 : 1.0);
#if TR_TIER >= 2
    if (flr && uMirror.y > 0.5 && uMirror.z < 0.5 && uMirror.w < 1.5) {
      vec4 cp = uReflM * vec4(srWorld, 1.0);
      vec2 ruv = cp.xy / cp.w + trJit * 0.6;
      float len = 0.012 + 0.03 * (1.0 - clamp(Vw.y, 0.0, 1.0));
      vec3 mr = vec3(0.0);
      for (int i = 0; i < 7; i++) mr += textureLod(uRefl, ruv + vec2(0.0, (float(i) / 3.0 - 1.0) * len), 2.5 + (1.0 - fg)).rgb;
      mr = trSoft(mr / 7.0, 0.3) + vec3(1.0, 0.98, 0.95) * glint * uCarRows.w * 0.9;
      env = mix(env, mr, 0.7);
    }
#endif
    float gloss = flr ? mix(0.75, 1.5, fg) : carN.y < -0.5 ? mix(0.9, 2.0, uCarTurn.z) : mix(carP.y < 1.0 && pat == 0 ? 1.4 : 0.9, 1.15, steel);
    env *= mix(0.4, 1.0, vTCol.a) * uCabin.z * gloss;
    if (carMirror > 0.0 && uMirror.y > 0.5 && uMirror.z < 0.5) {
      vec4 cp = uReflM * vec4(srWorld, 1.0);
      vec4 mr = textureLod(uRefl, cp.xy / cp.w, 0.5);
      vec3 seen = mr.rgb + cwProbe(cR, carP, 0.15) * (1.0 - clamp(mr.a, 0.0, 1.0));
      // Lacquered panels: part of the diffuse light gives way to a clear image of the car.
      float share = ${f1(CAR_MIRROR)} * carMirror * uCabin.z;
      srLocalIrradiance *= 1.0 - share;
      totalEmissiveRadiance += trSoft(seen, 0.25) * share * 1.15;
      env *= 1.0 - carMirror * 0.7;
    }
  }`;

const glassReflect = /* glsl */ `vec3 cR = carLocal(Rw);
  bool fromIn = abs(carLocal(cameraPosition - uCarPose.xyz).x) < 1.5;
  vec3 env = shellEnv(cR, carP, ro, tIrr);
  if (fromIn) {
    vec3 gp = carP - vec3(sign(carP.x) * 0.1, 0.0, 0.0);
    env = carEnv(cR, gp, ro, tIrr);
    // Tinted glazing mirrors the cabin, most of all against the dark track side.
    if (uCarAt.w > 0.5) env = cwProbe(cR, gp, 0.03);
    float dark = max(1.0 - uCarState.x, step(carP.x * uCarState.y, 0.0));
    env += vec3(cwGlint(cR, gp, 0.05, 1.0)) * uCarRows.w * 0.8;
    env *= mix(3.5, 7.0, dark) * uCabin.z;
  }`;

/** Replaces the station reflection and tunnel pulse on a train material. */
export function carMaterial<M extends THREE.Material>(m: M, env: CarEnv, glass: boolean): M {
  m.defines = { ...m.defines, TR_CAR: '' };
  extendMaterial(m, {
    id: glass ? 'transit-car-glass' : 'transit-car',
    uniforms: {
      uCarPose: { value: env.pose }, uCarState: { value: env.state }, uCarLamp: { value: env.lamp }, uCarRows: { value: env.rows },
      uCarAt: { value: env.probeAt }, uCarTurn: { value: env.probeTurn },
      uProbe: env.probe, uRefl: env.refl, uReflM: { value: env.reflM }, uMirror: { value: env.mirror },
    },
    apply(s) {
      let f = inject(s.fragmentShader, 'clipping_planes_pars_fragment', carWearPars + carPars);
      f = f.replace('float tIn = vTLight.a;', `float tIn = vTLight.a;
vec3 carP = carLocal(vTW - uCarPose.xyz);
vec3 carN = carLocal(transpose(mat3(viewMatrix)) * normal);
float carShell = cwShell(carP, carN) ? 1.0 : 0.0;
float carMirror = 0.0;
if (uMirror.w > 1.5 && uCarAt.w > 0.5) {
  // The ceiling pass keeps only what hangs below the vault.
  if (uMirror.z > 0.5 && (vTW.y > uMirror.x - 0.07 || carShell > 0.5)) discard;
  if (pat == 0 && tM < 0.5 && carN.y < -0.8 && carP.y > 2.2 && abs(carP.x) < 0.8) carMirror = 1.0 - smoothstep(0.7, 0.8, abs(carP.x));
}`);
      f = f.replace(/if \(uInst\.y != 0\.0\) \{[^\n]*\}/, glass ? 'carShell = 0.0;' : `
if (uInst.w > 0.0) {
  float sideK = smoothstep(-1.2, 1.4, -carP.x * uCarState.y);
  tIrr += vec3(1.0, 0.8, 0.55) * uInst.w * carPulse(carP.z, 1.8) * mix(0.45 * (0.3 + 0.7 * sideK), 1.2, carShell);
  tIrr *= mix(1.0, 0.55, carShell * (1.0 - uCarState.x));
}
if (carShell < 0.5) {
  tIrr = trCarLight(tIrr, vec3(carP.xy, mod(carP.z + uCarState.w, 22.8) - 11.4), carN) * uCabin.x;
  if (pat == 17) tE *= 2.5 * uCabin.w;
}`);
      f = f.replace(/vec3 env = tEnv\([^;]*;/, glass ? glassReflect : carReflect);
      // Seen from inside, the glazing darkens what lies behind it.
      if (glass) f = f.replace('diffuseColor.a = clamp(op +', 'if (abs(carLocal(cameraPosition - uCarPose.xyz).x) < 1.5 && abs(carP.x) > 1.45) op = max(op, mix(0.35, 0.65, max(1.0 - uCarState.x, step(carP.x * uCarState.y, 0.0))));\ndiffuseColor.a = clamp(op +');
      s.fragmentShader = f;
    },
  });
  return m;
}
