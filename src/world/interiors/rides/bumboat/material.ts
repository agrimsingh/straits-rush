import * as THREE from 'three';
import { interiorMaterial, venueLight } from '../../kit/material';

// Patterns in metres. The hull pattern reads tx = (metres aft of the stem, height above water).
const PARS = /* glsl */ `
varying float vWy;
float bEdge(float d, float w) { return clamp(0.5 - d / w, 0.0, 1.0); }
`;
const EXTRA = /* glsl */ `
float w = max(fw, 0.0008);
float fine = 1.0 - smoothstep(0.0015, 0.012, fw);
if (pat == 16 || pat == 17) {
  vec2 q = tx; float seam = 0.0, rnd = 0.37;
  if (pat == 17) {
    float bw = 0.14, row = floor(q.y / bw), off = iHash(vec2(row, 3.0)) * 2.4;
    vec2 c = vec2((q.x + off) / 2.4, q.y / bw), id = floor(c), f = fract(c);
    rnd = iHash(id + 1.7);
    float e = min(min(f.x, 1.0 - f.x) * 2.4, min(f.y, 1.0 - f.y) * bw);
    seam = bEdge(e - 0.0035, w) * (1.0 - smoothstep(0.02, 0.08, fw));
    q += id * 7.3;
  }
  float warp = iNoise(vec2(q.x * 1.2, q.y * 7.0));
  float g = iNoise(vec2(q.x * 2.2, q.y * 55.0 + warp * 5.0));
  float pores = iNoise(vec2(q.x * 14.0, q.y * 420.0));
  float rng = sin((q.y * 70.0 + warp * 6.0) * 3.1416) * 0.5 + 0.5;
  float wear = iFbm(tx * 2.3 + 11.0);
  alb *= (0.78 + 0.32 * g) * (0.92 + 0.1 * rng * fine) * (0.9 + 0.2 * rnd) * mix(1.0, 0.9 + 0.18 * pores, fine);
  alb = mix(alb, alb * 0.35, seam);
  roughnessFactor = roughnessFactor * (0.8 + 0.4 * g) + (wear - 0.5) * 0.25 + (pores - 0.5) * 0.1 * fine;
  roughnessFactor = mix(roughnessFactor, 0.9, seam);
  hgt = -seam * 0.004 + (g * 0.0004 + pores * 0.00015) * fine;
  hgt *= 1.0 - smoothstep(0.01, 0.05, fw);
} else if (pat == 18) {
  bool nose = tx.x < -5.0;
  vec2 q = nose ? vec2(abs(tx.x + 10.0), tx.y) : tx;
  float seam = bEdge((0.5 - abs(fract(q.y / 0.16) - 0.5)) * 0.16 - 0.004, w) * (1.0 - smoothstep(0.02, 0.08, fw));
  float n = iFbm(vec2(q.x * 1.5, q.y * 18.0));
  alb *= 0.8 + 0.4 * n;
  // Painted bow: green field edged in red and white, a zigzag flash and one eye.
  float zig = nose ? -1.0 : q.x - (q.y < 0.4 ? 2.0 + q.y * 1.2 : 1.95 + (q.y - 0.4) * 1.8);
  alb = mix(alb, vec3(0.78), bEdge(zig - 0.2, w));
  alb = mix(alb, vec3(0.52, 0.03, 0.02), bEdge(zig - 0.11, w));
  vec3 green = vec3(0.015, 0.22, 0.09) * (0.85 + 0.3 * n);
  alb = mix(alb, green, bEdge(zig, w));
  float rim = 0.64 - q.y;
  alb = mix(alb, vec3(0.52, 0.03, 0.02) * 0.9, bEdge(rim, w) * bEdge(zig, w));
  // flash above the eye
  // Blue chevron on the nose.
  if (nose) {
    float ch = abs(q.x - (q.y - 0.1) * 0.9) - 0.12;
    alb = mix(alb, vec3(0.8), bEdge(ch - 0.05, w));
    alb = mix(alb, vec3(0.03, 0.1, 0.45), bEdge(ch, w));
  }
  vec2 fq = nose ? vec2(40.0, 0.0) : q;
  vec2 fl = fq - vec2(1.05, 0.56);
  fl = vec2(fl.x * 0.96 + fl.y * 0.28, fl.y * 0.96 - fl.x * 0.28);
  float step_ = fl.x > 0.0 ? 0.05 : -0.03;
  float flash = max(abs(fl.y - step_ - fl.x * 0.04) - 0.045 * (1.0 - abs(fl.x) / 0.55), abs(fl.x) - 0.55);
  alb = mix(alb, vec3(0.8), bEdge(flash - 0.018, w));
  alb = mix(alb, vec3(0.6, 0.04, 0.02), bEdge(flash, w));
  // eye
  vec2 e = fq - vec2(1.3, 0.3);
  float eye = length(e / vec2(0.25, 0.135)) - 1.0;
  alb = mix(alb, vec3(0.01), bEdge(eye * 0.14 - 0.02, w));
  alb = mix(alb, vec3(0.82, 0.8, 0.76), bEdge(eye * 0.14, w));
  alb = mix(alb, vec3(0.008), bEdge(length(e - vec2(-0.05, 0.0)) - 0.098, w));
  // scuffs and the wet tide line
  float streak = iFbm(vec2(q.x * 5.0, q.y * 0.8));
  alb *= 0.86 + 0.25 * streak;
  alb *= 1.0 - seam * 0.35;
  float tide = 1.0 - smoothstep(0.02, 0.16 + 0.06 * iNoise(vec2(q.x * 3.0, 1.0)), q.y);
  alb = mix(alb, alb * vec3(0.45, 0.5, 0.42), tide);
  roughnessFactor = mix(roughnessFactor + (streak - 0.5) * 0.3, 0.25, tide);
  hgt = (-seam * 0.003 + n * 0.0015) * (1.0 - smoothstep(0.01, 0.06, fw));
} else if (pat == 19) {
  float n = iFbm(tx * 3.0), s = iFbm(vec2(tx.x * 9.0, tx.y * 1.2));
  alb *= (0.93 + 0.1 * n) * (0.92 + 0.12 * s);
  roughnessFactor += (n - 0.5) * 0.25;
  hgt = iNoise(tx * 90.0) * 0.0002 * fine;
} else if (pat == 20) {
  float weave = (sin(tx.x * 900.0) * sin(tx.y * 900.0)) * (1.0 - smoothstep(0.001, 0.004, fw));
  float n = iFbm(tx * 4.0);
  alb *= (0.84 + 0.28 * n) * (1.0 + weave * 0.1); roughnessFactor += (n - 0.5) * 0.15;
  hgt = weave * 0.0003 + n * 0.002 * (1.0 - smoothstep(0.02, 0.1, fw));
} else if (pat == 21) {
  float tw = sin((tx.x + tx.y) * 260.0) * fine;
  alb *= 0.85 + 0.15 * tw; hgt = tw * 0.002;
} else if (pat == 22) {
  // Painted render: mottling, rain streaks and splash-back near the ground.
  float n = iFbm(tx * 1.7), st = iFbm(vec2(tx.x * 7.0, tx.y * 0.6)), sp = iNoise(tx * 70.0);
  float low = 1.0 - smoothstep(0.0, 0.45 + 0.2 * n, vWy);
  float patchy = smoothstep(0.55, 0.7, iFbm(tx * 0.9 + 5.0));
  alb *= (0.88 + 0.18 * n) * (0.9 + 0.14 * st) * mix(1.0, 0.93 + 0.12 * sp, fine);
  alb = mix(alb, alb * vec3(1.04, 1.0, 0.94), patchy);
  alb = mix(alb, alb * vec3(0.62, 0.58, 0.52), low * 0.6);
  roughnessFactor += (n - 0.5) * 0.3 - patchy * 0.12;
  hgt = (sp * 0.0012 + n * 0.002) * fine;
} else if (pat == 23) {
  // Outdoor stainless: smudges and water spots.
  float n = iFbm(tx * 5.0), br = iNoise(vec2(tx.x * 4.0, tx.y * 260.0)), spot = smoothstep(0.72, 0.8, iNoise(tx * 45.0));
  alb *= 0.9 + 0.14 * n;
  roughnessFactor = roughnessFactor * (0.75 + 0.6 * n) + (br - 0.5) * 0.08 * fine + spot * 0.15 * fine;
} else if (pat == 24) {
  // Enamel: sun fade, small chips and grime low down.
  float n = iFbm(tx * 4.0), chip = smoothstep(0.80, 0.83, iNoise(tx * 38.0) * 0.7 + n * 0.35) * fine;
  float low = 1.0 - smoothstep(0.0, 0.5, vWy);
  alb = mix(alb, vec3(dot(alb, vec3(0.33))), 0.08 + 0.1 * n) * (0.92 + 0.12 * n);
  alb = mix(alb, vec3(0.16, 0.14, 0.12), chip * 0.6);
  alb *= 1.0 - 0.3 * low;
  roughnessFactor += (n - 0.5) * 0.3 + chip * 0.3;
  hgt = -chip * 0.0004;
} else if (pat == 25) {
  float n = iFbm(tx * 9.0), rib = sin(tx.x * 160.0) * fine;
  alb *= 0.75 + 0.6 * n; roughnessFactor += (n - 0.5) * 0.2; hgt = rib * 0.0006;
} else if (pat == 26) {
  // Honed granite: speckle and veining.
  float n = iFbm(tx * 6.0), sp = iNoise(tx * 160.0), v = smoothstep(0.02, 0.0, abs(iFbm(tx * 3.0 + n) - 0.5));
  alb *= (0.82 + 0.3 * n) * mix(1.0, 0.8 + 0.4 * sp, fine) * (1.0 - 0.15 * v);
  roughnessFactor += (n - 0.5) * 0.25; hgt = sp * 0.0004 * fine;
} else if (pat == 27) {
  // Lacquer and plastic: broad sheen with fine scratches.
  float n = iFbm(tx * 5.0), sc = smoothstep(0.9, 1.0, iNoise(vec2(tx.x * 20.0, tx.y * 300.0))) * fine;
  alb *= 0.94 + 0.1 * n; roughnessFactor += (n - 0.5) * 0.2 + sc * 0.2;
}
// Occlusion also dims direct light a little, and relief keeps its form in shade.
vec3 bN = inverseTransformDirection(normal, viewMatrix);
alb *= mix(0.45, 1.0, vLight.y) * (1.0 + (1.0 - vLight.x * vLight.y) * 0.35 * (bN.y * 0.8 + bN.x * 0.5 - bN.z * 0.3));`;

export interface BoatLook { mat: THREE.MeshStandardMaterial; setNight(night: number): void }

/** One opaque material for the boat and the jetty furniture. */
export function boatLook(): BoatLook {
  const light = venueLight([1.0, 0.72, 0.42], [1, 0.9, 0.8], [1.0, 0.9, 0.78], [0.9, 0, 0.8, 1]);
  const mat = interiorMaterial(light, { id: 'bumboat', extra: EXTRA, pars: PARS, vertexPars: 'varying float vWy;', vertex: 'vWy = position.y;' });
  mat.name = 'bumboat';
  return {
    mat,
    setNight(night) {
      const lamps = THREE.MathUtils.smoothstep(night, 0.1, 0.6);
      light.uGain.value.y = 0.55 * lamps;
      light.uLamp.value.set(1.0, 0.7, 0.4).multiplyScalar(0.42 * lamps);
    },
  };
}

/** Signage: printed panels with faint scuffs and uneven sheen. */
export function signLook(map: THREE.Texture) {
  const light = venueLight([1.0, 0.8, 0.6], [1, 0.9, 0.8], [1.0, 0.9, 0.78], [0.9, 0, 0.8, 0]);
  const mat = interiorMaterial(light, { id: 'bumboat-sign', map, extra: 'float sn = iFbm(tx * 60.0); alb *= 0.95 + 0.07 * sn; roughnessFactor += (sn - 0.5) * 0.35;' });
  mat.name = 'bumboat-sign';
  return { mat, setNight(night: number) { const k = THREE.MathUtils.smoothstep(night, 0.1, 0.6); light.uGain.value.y = 0.12 + 0.75 * k; light.uLamp.value.set(1.0, 0.8, 0.6).multiplyScalar(0.42 * k); } };
}

/** Faint glazing over the modelled kiosk interiors. */
export function glassLook() {
  const m = new THREE.MeshStandardMaterial({ color: 0x8fa3ad, roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.16, depthWrite: false });
  m.name = 'bumboat-glass';
  return m;
}
