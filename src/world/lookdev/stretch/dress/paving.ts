// Paved pedestrian mall from Smith Street to Kreta Ayer Square.
import type * as THREE from 'three';
import { finishRoad } from '../realism';

const PARS = /* glsl */ `
float ctRim = 0.0; vec3 ctH = vec3(0.5); float ctK = 1.0;
// One laid unit. Returns tone; writes the joint mask and a tilt for the chamfered rim.
// Each axis fades on its own, so joints running away from the camera stay readable.
float ctUnit(vec2 p, vec2 size, float bond, vec2 dx, vec2 dy, out float joint, out vec2 tilt, out vec3 rel, out float dr) {
  float row = floor(p.y / size.y);
  // In running bond each course takes its own length and offset, so the field never settles into a grid.
  vec3 rc = pbrHash3(vec2(mod(row, 487.0), 3.7));
  if (bond > 0.0) size.x *= 0.75 + 0.5 * rc.x;
  vec2 g = p / size; g.x += row * bond + (bond > 0.0 ? rc.y : 0.0);
  vec2 cell = floor(g), f = fract(g);
  vec2 e = min(f, 1.0 - f) * size;
  vec2 fp = abs(dx) + abs(dy) + 0.0015;
  vec2 ka = 1.0 - smoothstep(0.15, 0.6, fp / size);
  float k = min(ka.x, ka.y);
  ctH = pbrHash3(mod(cell, 487.0) + 1.3);
  // Joints wander a little and widen where edges have chipped.
  float fine = 1.0 - smoothstep(0.01, 0.03, max(fp.x, fp.y));
  float chip = (dH(floor(p * 30.0)) - 0.5) * 0.005 * fine;
  float jw = 0.0055;
  vec2 j = min(vec2(1.0), 1.2 * vec2(dLine(e.x + chip, jw, fp.x), dLine(e.y + chip, jw, fp.y)));
  j = mix(vec2(2.0 * jw) / size, j, ka);
  joint = max(j.x, j.y);
  vec2 rim = (1.0 - smoothstep(vec2(0.0), 0.02 + fp * 0.5, e - jw)) * ka;
  ctRim = max(rim.x, rim.y); ctK = k;
  tilt = rim * sign(f - 0.5) * 0.4 + (ctH.xy - 0.5) * 0.07 * k;
  PbrSample c = pbrSampleCell(PBR_GRANITE_GRAIN, f, size, cell, dx, dy);
  rel = clamp(c.rel, 0.6, 1.5); dr = c.dRough;
  // Restrained tone from unit to unit, with the odd replaced or stained one.
  float odd = step(0.96, fract(ctH.x * 17.3)) * 0.14 - step(0.95, fract(ctH.y * 11.9)) * 0.14;
  return mix(1.0, 0.88 + 0.24 * ctH.z + odd, k);
}
vec3 ctSheen = vec3(0.0);
`;

const SURFACE = /* glsl */ `
float ctGloss = 0.0;
if (s < 906.0) {
  yellow = 0.0; white = 0.0;
  float joint; vec2 tilt; vec3 rel; float dr;
  vec3 col;
  if (s < 856.0) {
    // Warm grey granite setts in running bond, framed by red-brown brick and crossed by pale bands.
    vec2 p = vec2(uv.x, s);
    float band = abs(mod(s, 9.0) - 4.5);
    if (edge < 1.3) {
      float t = ctUnit(p, vec2(0.24, 0.12), 0.5, dx, dy, joint, tilt, rel, dr);
      col = vec3(0.19, 0.115, 0.09) * t;
    } else if (edge < 1.6 || band < 0.3) {
      float t = ctUnit(p, vec2(0.6, 0.3), 0.0, dx, dy, joint, tilt, rel, dr);
      col = vec3(0.235, 0.222, 0.204) * t;
    } else {
      float t = ctUnit(p, vec2(0.44, 0.22), 0.5, dx, dy, joint, tilt, rel, dr);
      col = mix(vec3(0.186, 0.173, 0.158), vec3(0.17, 0.165, 0.16), mix(0.5, ctH.x, ctK)) * t;
      // Patches relaid with a newer batch of stone, snapped to the bond.
      vec2 rc = floor(vec2(uv.x, s) / vec2(3.2, 9.0)); vec3 rh = pbrHash3(rc + 7.1);
      vec2 ro = floor((rc + 0.15 + 0.4 * rh.xy) * vec2(3.2, 9.0) / vec2(0.44, 0.22)) * vec2(0.44, 0.22);
      vec2 rq = p - ro, rs = vec2(0.44, 0.22) * floor(vec2(2.0, 4.0) + rh.zx * vec2(2.0, 5.0));
      if (rh.z > 0.55 && rq.x > 0.0 && rq.y > 0.0 && rq.x < rs.x && rq.y < rs.y) col *= rh.x > 0.5 ? vec3(1.14, 1.15, 1.17) : vec3(0.86, 0.85, 0.85);
    }
  } else {
    vec2 ax = vec2(0.87, 0.493), ay = vec2(-0.493, 0.87);
    vec2 w = vec2(dot(vDW.xz, ax), dot(vDW.xz, ay));
    vec2 wx = lft * dx.x + fwd * dx.y, wy = lft * dy.x + fwd * dy.y;
    vec2 gq = abs(fract(w / 3.6 + 0.5) - 0.5) * 3.6;
    float t = ctUnit(w, vec2(0.6), 0.0, vec2(dot(wx, ax), dot(wx, ay)), vec2(dot(wy, ax), dot(wy, ay)), joint, tilt, rel, dr);
    vec2 tw = ax * tilt.x + ay * tilt.y; tilt = vec2(dot(tw, lft), dot(tw, fwd));
    col = mix(vec3(0.25, 0.243, 0.232), vec3(0.16), max(dLine(gq.x, 0.12, fw), dLine(gq.y, 0.12, fw))) * t;
  }
  col *= rel * (0.86 + 0.28 * n1.r) * (0.92 + 0.16 * n2.r);
  // Traffic polishes and darkens the line; grime collects toward the kerbs and in the joints.
  float polish = wear * (0.6 + 0.4 * n2.g);
  float grime = (1.0 - smoothstep(0.0, 1.2 + 1.2 * n2.r, edge)) * 0.5 + smoothstep(0.62, 0.85, n2.b * 0.7 + n1.b * 0.4) * 0.6;
  col *= 1.0 - polish * 0.14;
  // Grit fills the joints unevenly.
  joint *= 0.65 + 0.5 * n2.g;
  col = mix(col, col * vec3(0.74, 0.7, 0.64), clamp(grime, 0.0, 1.0) * 0.7);
  alb = col * (1.0 - 0.08 * ctRim) * (1.0 - 0.45 * min(joint, 1.0));
  rough = clamp(0.74 + dr + 0.15 * joint - 0.14 * polish + (ctH.y - 0.5) * 0.1 * ctK, 0.5, 1.0);
  vec3 rr; vec2 du = pbrScatter(uv, vec2(3.0, 6.0), vec2(1.8, 2.4), 0.55, 21.0, rr);
  pbrApplyDecal(pbrDecal(PBRD_STAIN, du, dx / 1.8, dy / 2.2), 0.8, alb, rough);
  du = pbrScatter(uv + 3.1, vec2(2.5, 5.0), vec2(1.4, 1.4), 0.25, 8.0, rr);
  pbrApplyDecal(pbrDecal(PBRD_OIL, du, dx / 1.4, dy / 1.4), 0.3, alb, rough);
  bn = tilt; hgt = 0.6 - 0.5 * joint - 0.2 * ctRim;
  rAO *= 1.0 - 0.25 * joint - 0.06 * ctRim;
  ctGloss = (0.5 + 0.5 * polish) * (1.0 - joint) * (1.0 - 0.5 * clamp(grime, 0.0, 1.0)) * (0.7 + 0.6 * mix(0.5, ctH.z, ctK));
}
`;

// After dark the worn stone picks up streaks of the light further down the street.
const LIGHT = /* glsl */ `if (on > 0.0 && ctGloss > 0.0) {
  vec3 cv = vDW - cameraPosition; float cl = length(cv); vec3 cd = cv / cl;
  vec2 rd = vec2(dot(cd.xz, lft), dot(cd.xz, fwd));
  rd = rd / max(length(rd), 1e-3) + bn * 1.5;
  float reach = clamp(0.35 / max(-cd.y, 0.04), 1.0, 9.0);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec2 q = uv + rd * reach * (0.6 + 0.9 * float(i));
    acc += textureLod(dLightMap, vec2((q.y - dSpan.x) * dSpan.y, clamp(q.x, -hw - 3.0, hw + 3.0) / dSpan.z * 0.5 + 0.5), 0.0).rgb;
  }
  float fres = 0.04 + 0.5 * pow(1.0 - clamp(-cd.y, 0.0, 1.0), 4.0);
  ctSheen = dShape(acc * (4.0 / 3.0)) * fres * ctGloss * on * inv * dTune.x * 0.9;
}`;
const AFTER = /* glsl */ `totalEmissiveRadiance += ctSheen;`;

export const pavedRoad = <T extends THREE.Material>(m: T) => finishRoad(m, { id: 'chinatown-paving', pars: PARS, surface: SURFACE, light: LIGHT, after: AFTER, beam: 0.12, fill: 0.85, sun: 1.2 });
