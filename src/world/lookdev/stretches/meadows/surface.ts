// Local adjustments layered over the shared stretch materials.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared';
import { roadMaterial, type Kit, type RoadMaps } from '../../stretch/dress/material';
import { beamGain } from '../../stretch/light';

/** x direct gain, y fill gain, z share of the low sun's orange pulled back. */
export type Balance = { value: THREE.Vector4 };

/** Rebalances sun and fill on one of this stretch's own materials. */
export function balance<T extends THREE.Material>(m: T, b: Balance, beam?: string): T {
  return extendMaterial(m, {
    id: `meadows-balance${beam ?? ''}`, order: 10, uniforms: { mBal: b },
    apply(s) {
      let f = inject(s.fragmentShader, 'common', 'uniform vec4 mBal;');
      f = inject(f, 'aomap_fragment', `{
  vec3 dd = reflectedLight.directDiffuse; float l = dot(dd, vec3(0.2126, 0.7152, 0.0722));
  reflectedLight.directDiffuse = mix(dd, l * vec3(1.06, 1.0, 0.9), mBal.z) * mBal.x;
  reflectedLight.indirectDiffuse *= mBal.y;
}`, 'before');
      s.fragmentShader = beam ? beamGain(f, beam) : f;
    },
  });
}

/** Cooler leaves, darker bark and deeper shade inside the crowns. */
export function deepen(m: THREE.Material) {
  return extendMaterial(m, {
    id: 'meadows-crowns', order: 5,
    apply(s) {
      s.fragmentShader = s.fragmentShader
        .replace('diffuseColor.rgb = nAlb;', `if (nIsLeaf > 0.5) nAlb *= vec3(0.86, 1.0, 1.0) * mix(0.7, 1.05, smoothstep(0.2, 1.0, vInfo.x)); else nAlb *= 0.75;
diffuseColor.rgb = nAlb;`)
        .replace('float wrap = saturate((nl + 0.45) / 1.45);', 'float wrap = saturate((nl + 0.3) / 1.3);')
        .replace('mix(0.25, 1.0, smoothstep(-0.3, 0.8, nl)', 'mix(0.18, 1.0, smoothstep(-0.2, 0.8, nl)')
        .replace('vec3(1.2, 1.25, 0.7)', 'vec3(1.0, 1.2, 0.75)');
    },
  });
}

const FROM = '// Repair patches and sealed cracks.', TO = 'vec2 off = lft * bn.x';

const HEAD = /* glsl */ `
uniform vec4 mBend;   // start and end of the hairpin, start of the next bend, turn direction
uniform vec4 mOn;     // markings, albedo, contact shadow, 0
uniform vec4 mKart[4]; // x, z, heading, strength
float mContact = 0.0;
`;

/** The corridor finished like the roads around the field: lanes, double yellow lines and a concrete channel. */
const CIRCUIT = /* glsl */ `
  // Finer, calmer aggregate than the shared street surface.
  vec4 gf = textureGrad(dGrain, uv / 0.9, dx / 0.9, dy / 0.9);
  float fine = (gf.r - 0.5) * 0.45 + (gb.r - 0.5) * 0.25;
  bn *= 0.6;
  alb = vec3(0.98, 1.0, 1.02) * mOn.y * (1.0 + fine) * (0.92 + 0.16 * n1.r) * (0.96 + 0.08 * n2.r);
  rough = 0.9 + (n2.a - 0.5) * 0.08;
  const float GUT = 0.6, LW = 3.5;
  float e0 = edge - GUT;
  float li = floor(uv.x / LW + 0.5), lf = uv.x - li * LW;
  float inLanes = step(abs(li), 2.0);
  float wq = (abs(lf) - 0.85) / 0.4, wheel = exp(-wq * wq) * inLanes;
  float inBend = max(smoothstep(mBend.x - 40.0, mBend.x + 10.0, s) * (1.0 - smoothstep(mBend.y - 10.0, mBend.y + 20.0, s)), smoothstep(mBend.z - 40.0, mBend.z, s));
  float fib = textureGrad(dNoise, vec2(uv.x * 0.5, s / 90.0), dx * vec2(0.5, 0.011), dy * vec2(0.5, 0.011)).g;
  float rub = clamp(wear * (0.2 + 0.8 * inBend) * (0.5 + fib), 0.0, 1.0);
  alb *= (1.0 - 0.1 * wheel) * (1.0 - 0.3 * rub); rough -= 0.05 * wheel + 0.06 * rub; bn *= 1.0 - 0.5 * rub;
  alb = mix(alb, vec3(0.16, 0.145, 0.125), 0.22 * (1.0 - smoothstep(0.0, 2.0, e0 + n2.r - 0.5)));

  float yellow = max(dLine(e0 - 0.3, 0.07, fx), dLine(e0 - 0.55, 0.07, fx));
  float bd = (fract(uv.x / LW) - 0.5) * LW;
  float white = dLine(bd, 0.07, fx) * dLine(mod(s, 9.0) - 4.5, 1.75, fy) * step(abs(uv.x), 2.0 * LW);
  // Straight-ahead arrows, only on the straight runs.
  vec2 a = vec2(lf, mod(s - 1185.0, 200.0));
  if (abs(li) < 1.5 && a.y < 5.0) white = max(white, clamp(((a.y < 3.2 ? 0.13 : (5.0 - a.y) * 0.3) - abs(a.x)) / fx + 0.5, 0.0, 1.0));
  float keep = mOn.x * (0.8 + 0.2 * smoothstep(0.25, 0.6, n2.a * 0.6 + hgt * 0.4));
  alb = mix(alb, vec3(0.55, 0.38, 0.08), yellow * keep);
  alb = mix(alb, vec3(0.6), white * keep); rough = mix(rough, 0.7, max(yellow, white) * mOn.x);
  float chan = 1.0 - smoothstep(-fx, fx, e0);
  vec3 con = vec3(0.2, 0.195, 0.185) * (1.0 + fine) * (0.94 + 0.12 * dH(vec2(floor(s / 3.0), sign(uv.x))));
  con *= 1.0 - 0.4 * dLine((0.5 - abs(fract(s / 3.0) - 0.5)) * 3.0, 0.012, fy);
  float gt = mod(s + (uv.x > 0.0 ? 0.0 : 9.0), 18.0) - 9.0;
  if (abs(gt) < 0.5 && abs(e0 + 0.3) < 0.2) con = vec3(0.06) * (0.4 + 0.8 * mix(step(0.5, fract(gt / 0.1)), 0.5, smoothstep(0.02, 0.07, fy)));
  alb = mix(alb, con, chan); bn *= 1.0 - 0.6 * chan;
  rAO *= mix(0.6, 1.0, smoothstep(0.0, 1.4, edge));
  for (int i = 0; i < 4; i++) {
    vec4 K = mKart[i];
    if (K.w <= 0.0) continue;
    vec2 o = vDW.xz - K.xy;
    if (dot(o, o) > 9.0) continue;
    vec2 f = vec2(-sin(K.z), -cos(K.z)), q = abs(vec2(dot(o, vec2(-f.y, f.x)), dot(o, f)));
    float e = length(q / vec2(1.0, 1.35));
    vec2 tq = (q - vec2(0.6, 0.625)) / vec2(0.28, 0.36);
    mContact = max(mContact, (1.0 - (1.0 - 0.92 * exp(-1.7 * e * e)) * (1.0 - 0.8 * exp(-1.6 * dot(tq, tq)))) * K.w * mOn.z);
  }
  rAO *= 1.0 - 0.9 * mContact;
`;

/** The shared asphalt with circuit markings in place of the Chinatown street layout. */
export function circuitMaterial(k: Kit, maps: RoadMaps, bend: THREE.Vector4, markings: boolean, lite: boolean) {
  const karts = [0, 1, 2, 3].map(() => new THREE.Vector4());
  const on = new THREE.Vector4(markings ? 1 : 0, 0.13, 1, 0);
  const m = roadMaterial(k, maps, lite);
  extendMaterial(m, {
    id: 'meadows-circuit', uniforms: { mBend: { value: bend }, mOn: { value: on }, mKart: { value: karts } },
    apply(s) {
      let f = s.fragmentShader;
      const a = f.indexOf(FROM), b = f.indexOf(TO);
      if (a < 0 || b < a) return;
      f = f.slice(0, a) + CIRCUIT + f.slice(b);
      f = inject(f, 'common', HEAD);
      f = f.replace('srAO = rAO;', 'srAO = rAO; srOwnFixtures = 1.0;');
      s.fragmentShader = inject(f, 'aomap_fragment', 'reflectedLight.directDiffuse *= 1.0 - 0.6 * mContact; reflectedLight.directSpecular *= 1.0 - mContact; reflectedLight.indirectSpecular *= 1.0 - mContact;', 'before');
    },
  });
  return { material: m, karts, on };
}
