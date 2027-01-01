// Surface finishes for the street edges, added to the kit's prop shader. Only one pattern id is
// free (the Raffles stretch owns 26-31), so the finish itself travels in vExt.y. vExt.x is the
// height above the foot of the edge. Without the patch these fall back to a plain finish.

/** Placeholder patterns while an edge is built; `encodeFinish` folds them into the shared id. */
export const FINISH = { steel: 125, enamel: 126, block: 127 } as const;
export const FINISH_ID = 25;

/** Move a placeholder pattern of vertex `i` into the shared id. */
export function encodeFinish(m4: Float32Array, e4: Float32Array, i: number) {
  const k = m4[i * 4 + 2]! - FINISH.steel;
  if (k < 0 || k > 2) return;
  m4[i * 4 + 2] = FINISH_ID; e4[i * 4 + 1] = k;
}

const BODY = /* glsl */ `stForm = 1.0;
if (pid == ${FINISH_ID}) {
if (vExt.y < 1.5) {
  // Rails and posts. The form comes from the normal: sky on top, shade underneath. It scales the
  // lit result, so tubes keep their roundness in shade and under flat fill light.
  vec3 nV = normalize(vNormal);
  float up = (vec4(nV, 0.0) * viewMatrix).y;
  float form = smoothstep(-0.75, 0.8, up);
  // Uprights darken toward their silhouette.
  float rim = smoothstep(0.0, 0.85, abs(dot(nV, normalize(vViewPosition))));
  vec2 w = vec2(vW.x + vW.z, vW.y * 1.3 + vW.z * 0.5);
  float age = texture(uMacro, w / 7.0).r;
  float fine = g1.r - 0.47, h = vExt.x;
  float grime = (1.0 - smoothstep(0.1, 0.5 + age * 0.2, h)) * 0.7;
  if (vExt.y < 0.5) {
    // Galvanised steel with a faint, fine mottle.
    float mottle = 0.0;
#ifdef TS_HIGH
    if (dist < 30.0) mottle = (tsN(vec2(vW.x + vW.z, vW.y + vW.x * 0.5) * 24.0) - 0.5) * (1.0 - smoothstep(10.0, 30.0, dist));
#endif
    alb *= (0.94 + 0.12 * age) * (1.0 + fine * 0.12 * nearF + mottle * 0.1);
    stForm = mix(0.38, 1.35, form) * mix(0.7, 1.0, rim);
    met *= 0.6;
    rgh = clamp(rgh + 0.08 + (age - 0.5) * 0.1 + mottle * 0.08, 0.3, 0.8);
  } else {
    // Enamelled steel, a little sun-faded on top.
    alb *= (0.94 + 0.12 * age) * (1.0 + fine * 0.15 * nearF);
    stForm = mix(0.5, 1.25, form) * mix(0.8, 1.0, rim);
    rgh = clamp(rgh + (age - 0.5) * 0.12, 0.3, 0.9);
#ifdef TS_HIGH
    if (dist < 40.0) {
      float chip = smoothstep(0.86, 0.95, tsN(w * 14.0) * 0.75 + age * 0.2 + grime * 0.2) * nearF;
      alb = mix(alb, vec3(0.16, 0.16, 0.165), chip * 0.6);
    }
#endif
  }
  alb = mix(alb, vec3(0.09, 0.08, 0.068), grime * 0.45);
  met *= 1.0 - grime * 0.6; rgh = mix(rgh, 0.8, grime * 0.6);
} else {
  // Painted precast blocks: concrete grain under the paint, worn arrises and rubber smears.
  vec2 gx = dFdx(uv), gy = dFdy(uv);
  float tile = uPropTile.x;
  vec2 q = uv / tile;
  vec3 scan = tsProp(uPropA, q, 0.0, gx / tile, gy / tile).rgb / uMean;
  vec4 dat = tsProp(uPropD, q, 0.0, gx / tile, gy / tile);
  float grit = dot(scan, vec3(0.333)) - 1.0, h = vExt.x;
  vec2 w = vec2(vW.x + vW.z, h);
  float age = tsN(w / vec2(3.0, 1.5));
  float chip = smoothstep(0.7, 0.95, tsN(w * 6.0) * 0.5 + grit * 0.8 + (1.0 - dat.a) * 0.9 + (1.0 - smoothstep(0.0, 0.3, h)) * 0.2);
  alb *= mix(vec3(1.0), scan, 0.75) * (0.9 + 0.16 * age);
  alb = mix(alb, vec3(0.22, 0.21, 0.195) * scan, chip * 0.7);
  float smear = dist < 70.0 ? tsScuff(w, 6.0, 0.3, 0.3, 0.07, 0.45, 5.0) * smoothstep(0.2, 0.7, tsN(w * vec2(3.0, 14.0)) + 0.15) : 0.0;
  alb = mix(alb, vec3(0.035), smear * 0.55);
  alb = mix(alb * vec3(0.62, 0.59, 0.54), alb, smoothstep(0.0, 0.35 + age * 0.2, h));
  rgh = clamp(mix(rgh, dat.b, 0.6) - smear * 0.15, 0.45, 1.0);
  bmp = (dat.rg * 2.0 - 1.0) * 0.9; ao *= dat.a;
#ifndef TS_LOCAL
  alb *= 1.0 - 0.45 * uNight;
#endif
}
} else `;

const AT = 'if (pid == 20) {';

const LIT = 'vec3 Vv = normalize(vViewPosition);';
const AFTER = `reflectedLight.directDiffuse *= stForm; reflectedLight.indirectDiffuse *= stForm;
  reflectedLight.directSpecular *= stForm; reflectedLight.indirectSpecular *= stForm;
  `;

export function patchFinish(src: string): string {
  const i = src.indexOf(AT), main = src.search(/void main\s*\(\s*\)/);
  if (i < 0 || main < 0 || main > i) return src;
  const out = src.slice(0, main) + 'float stForm = 1.0;\n' + src.slice(main, i) + BODY + src.slice(i);
  return out.replace(LIT, () => AFTER + LIT);
}
