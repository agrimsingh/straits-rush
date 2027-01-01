// Night light of the Supertree canopies, fitted to night photographs from 2022 to 2026. Light leaves the core and
// dies away through the lattice: bright and pale beside and above the core, dimmer and deeper in colour at the tips.
// Each flood, each member and each tree takes its own share. Runs inside RB_CODE and replaces its emission at night.
import * as THREE from 'three';
import { SITES } from './sites';
import { FX_CORE, FX_FRONT, FX_LATTICE, FX_REACH, FX_TRIM } from './supertrees2-fix';
import { PROFILES } from './supertrees-rebuild-shape';

/** Per tree, in the order of SITES: lattice gain, reach of the light, cool core light, white point lamps. */
const TREES: readonly (readonly [number, number, number, number])[] = [
  [0.9, 1.0, 0, 0], // observatory
  [1.1, 1.15, 0, 0], [1.05, 1.1, 0, 0], [0.8, 0.8, 1, 0], [0.85, 0.75, 0, 0], [0.9, 0.85, 1, 0], [1.15, 1.2, 0, 0],
  [0.85, 0.8, 0, 0], [0.8, 0.8, 0, 1], [1.0, 1.0, 0, 0], [0.75, 0.7, 0, 1], [1.1, 1.1, 0, 0],
  [0.8, 0.7, 1, 0], [0.7, 0.6, 1, 0], [0.9, 0.8, 1, 0], // Golden Garden
  [1.0, 1.0, 0, 0], [0.8, 0.8, 0, 0], [0.7, 0.7, 0, 0], // Silver Garden
];

export const slUniforms = () => ({
  uSlG: { value: SITES.map((t) => { const p = PROFILES[t.h]; return new THREE.Vector4(p.canopy[p.canopy.length - 1][0], p.neck, p.cone[0][0], p.cone[p.cone.length - 1][0]); }) },
  uSlT: { value: TREES.map((t) => new THREE.Vector4(t[0], t[1], t[2], t[3])) },
});

export const SL_PARS = /* glsl */`
uniform vec4 uSlG[18]; // canopy radius, neck radius, cone foot radius, cone rim radius
uniform vec4 uSlT[18]; // lattice gain, reach, cool core light, point lamps
// Radius of the core funnel at fraction u of its height.
float slConeR(vec4 G, float u) { u = clamp(u, 0.0, 1.0); return G.z + (G.w - G.z) * (0.3 * u + 0.7 * u * u); }
// Height at which a ring of radius r and height h meets the upright plane through the axis, seen from the eye.
float slTop(float camY, float dist, float r, float h) {
  return max(camY + (h - camY) * dist / max(dist - r, 1.0), camY + (h - camY) * dist / (dist + r));
}
`;

/** Restores the light weight of a tagged lattice member. */
export const SL_WEIGHT = /* glsl */`
  float slTag = vLmInfo.y > 7.5 ? floor((vLmInfo.y - 8.0 + 0.5) / 4.0) : -1.0;
  if (slTag > -0.5) w = vLmInfo.y - 8.0 - 4.0 * slTag;
`;

/** A few trees keep a cooler core in the resting scenes. */
export const SL_SHOW = /* glsl */`
  vec4 slT = uSlT[ti];
  float slCool = slT.z * 0.8 * (1.0 - live) * (1.0 - uLmShow.a);
  A = mix(A, vec3(0.25, 0.5, 1.0), slCool);
`;

/** Share of point lamps lit on this tree. */
export const SL_LAMPS = 'slT.w * 0.7';

export const SL_CODE = /* glsl */`
  if (night) {
    vec4 G = uSlG[ti];
    bool obs = tree.z > 45.0;
    float dist = max(length(cameraPosition.xz - tree.xy), 1.0);
    vec2 toEye = (cameraPosition.xz - tree.xy) / dist;
    float sx = dot(rel, vec2(-toEye.y, toEye.x)), toward = dot(rel, toEye);
    float camY = cameraPosition.y - (vLmWorld.y - y);
    float H = rb.z - rb.y;
    // This point carried along the sight line to the upright plane through the axis.
    float bk = dist / max(dist - toward, 1.0);
    float xb = abs(sx) * bk, yb = camY + (y - camY) * bk;

    if (role == 24 || role == 26) {
      bool strip = vLmUv.x > 2990.0;
      float across = strip ? abs(vLmUv.x - 3000.0) : 0.3;
      float rnd = 1.2 * (1.0 - 0.3 * across * across);
      // Distance out through the lattice: 0 at the rim of the core, 1 at the tips.
      float o = clamp((rad - G.w) / (G.x - G.w), 0.0, 1.0);
      float gap = max(rad - slConeR(G, (y - rb.y) / H), 0.0) / (G.x - G.w);
      // The same measure around the core as the eye sees it.
      float yc = rb.y + H * 0.7;
      float rv = max(slTop(camY, dist, G.w, rb.z + 0.4) - yc, H * 0.4);
      float tv = max(slTop(camY, dist, G.x, rb.z + G.x * 0.12) - yc, rv * 1.3);
      vec2 q = vec2(xb, yb - yc);
      float ql = max(length(q), 1e-3);
      vec2 qd = q / ql;
      float rc = 1.0 / length(vec2(qd.x / G.w, qd.y / (q.y > 0.0 ? rv : H * 0.6)));
      float rt = 1.0 / length(vec2(qd.x / G.x, qd.y / (q.y > 0.0 ? tv : H * 1.2)));
      o = max(mix(o, clamp((ql - rc) / max(rt - rc, 0.5), 0.0, 1.0), 0.8), gap * (silver ? 0.8 : 0.3));

      // Light gathers nearer the core in the show scenes, in Silver Garden and from afar.
      float farT = smoothstep(50.0, 160.0, dist);
      float fall = 0.35 * slT.y * mix(1.0, 0.6, live) * (silver ? 0.6 : 1.0) * mix(1.0, 0.7, farT);
      ${FX_REACH}
      // Floods around the core each reach a different way out.
      float nF = big ? 8.0 : 6.0;
      float ph = fract(ang / 6.2831853 + 1.0) * nF + id * 0.37;
      float fi = mod(floor(ph), nF), fj = mod(fi + 1.0, nF);
      float fh = mix(lmH(vec2(fi, id * 3.7)), lmH(vec2(fj, id * 3.7)), smoothstep(0.0, 1.0, fract(ph)));
      float beam = 0.5 + 0.5 * cos(ang * nF + id * 2.0);
      float seed = slTag > -0.5 ? (mod(slTag, 64.0) + 0.5) / 64.0 : 0.5;
      float seedK = mix(1.0, 0.5 + seed, 0.9);
      // Light carries further above the core than out along the flanks.
      float reach = (0.55 + 0.9 * fh) * (0.8 + 0.4 * beam) * mix(1.0, 0.6 + 0.8 * seed, 0.9) * mix(0.6, 1.4, smoothstep(-0.1, 0.8, qd.y));
      float inner = exp(-o / (fall * reach));

      // Steel crossing in front of the lit core reads dark against it.
      float cr = G.w, ub = 0.0, xf = 0.0;
      for (int i = 0; i < 2; i++) {
        float zc = sqrt(max(cr * cr - sx * sx * 0.8, cr * cr * 0.1));
        float f = (dist - zc) / max(dist - toward, 1.0);
        xf = abs(sx) * f; ub = (camY + (y - camY) * f - rb.y) / H; cr = slConeR(G, ub);
      }
      float inFront = step(0.0, toward) * (1.0 - smoothstep(0.85, 1.08, xf / cr));
      inFront *= obs ? smoothstep(38.5, 40.0, yb) * (1.0 - smoothstep(43.0, 44.0, yb)) : smoothstep(0.1, 0.35, ub) * (1.0 - smoothstep(1.02, 1.12, ub));
${FX_FRONT}      if (uLmNight > 0.35 && role == 24 && lmU0.y < 0.5 && strip) {
        float trim = mix(0.15 * smoothstep(0.0, 0.6, o), 0.45, inFront) * (1.0 - smoothstep(0.2, 0.45, px));
${FX_TRIM}        if (across > 1.0 - trim) discard;
      }

      // The far half is seen from underneath, where the floods strike.
      float shade = (0.75 + 0.5 * beam) * rnd * mix(0.8, 1.3, smoothstep(-0.8, 0.8, -facing)) * mix(1.0, 0.3, inFront);
      float low = mix(0.3, 1.0, smoothstep(0.0, 0.9, clamp((y - rb.y) / H, 0.0, 1.0)));
      float k; vec3 col;
      if (silver) {
        col = mix(A, mix(A, vec3(0.6), 0.3), 1.0 - inner);
        k = (0.04 * seedK + 0.45 * inner * slT.x) * shade * low;
      } else {
        float ring = stWave(tt * 0.4 - pr * 1.2 - id * 0.21) * live;
        k = (0.04 * mix(1.0, 0.6, live) * seedK + 0.55 * inner * slT.x * mix(1.0, 0.8, live) + 0.1 * ring) * shade * breathe;
        k *= mix(1.0, 0.7 + 0.6 * fract(seed * 7.13), 0.9) * (slTag > 63.5 ? 0.9 : 1.0);
        k *= mix(0.6, 1.0, smoothstep(-0.2, 0.6, qd.y)) * mix(1.0, 0.9, farT);
        k *= obs ? mix(0.35, 1.0, smoothstep(31.0, 41.0, y)) * 0.9 : low;
        vec3 tint = mix(vec3(2.2, 0.45, 1.15), nA, clamp(0.15 + 0.3 * inner + 0.4 * live + 0.3 * slCool, 0.0, 1.0));
        col = mix(vec3(1.0), tint, 0.75);
        col = mix(col, vec3(1.0, 0.97, 1.0), 0.65 * inner * inner * (1.0 - 0.5 * live) * (1.0 - inFront));
      }
      if (lmU0.y > 1.5) col = mix(col, vec3(1.0, 0.95, 1.0), 0.6) * 0.5;
      else if (lmU0.y > 0.5) col = vec3(1.0, 0.95, 1.0) * 0.6;
      e = col * k * w;
      rbBoost = 1.0 + 0.3 * inner;
      if (role == 26) e = e * 0.9 + nB * 0.05 * (0.1 + 0.6 * live) * step(0.3, pr);
${FX_LATTICE}    } else if (role == 22) {
      vec3 fxPre = e;
      // The core burns as a rounded dome; its edge keeps the show colour.
      float topY = slTop(camY, dist, G.w, rb.z + 0.4);
      float loY = min(camY + (rb.y - camY) * dist / max(dist - G.z, 1.0), rb.y);
      float cv = (yb - loY) / max(topY - loY, 1.0);
      float dome = 1.0 - smoothstep(0.45, 1.05, length(vec2(xb / (G.w * 0.95), (cv - 0.55) / 0.6)));
      float det = mix(1.0, clamp(dot(e, ST_LUM) / 0.7, 0.0, 1.6), 0.7);
      float k = 1.3 * mix(0.45, 1.0, dome) * mix(0.7, 1.0, smoothstep(0.0, 0.35, cv)) * det * breathe * mix(1.0, slT.x, 0.3);
      if (silver) e = mix(sfNorm(mix(A, vec3(0.4, 0.5, 1.0), 0.35)), vec3(1.0), 0.5 * dome) * k * 0.8;
      else {
        e = mix(nA, vec3(1.0, 0.98, 1.0), clamp(0.8 * dome + 0.2 - 0.3 * live - 0.3 * slCool, 0.0, 1.0)) * k;
        rbBoost = 1.0 + 0.7 * dome;
      }
${FX_CORE}    } else if (role == 27 || role == 28) {
      e = mix(e, vec3(1.35, 0.92, 0.62) * dot(e, ST_LUM), 0.25) * (role == 27 ? 1.15 : 1.0);
    } else if (role == 30) {
      float r = length(mod(vLmUv + 5.0, 10.0) - 5.0);
      e = mix(e, vec3(1.0, 0.95, 1.0) * 1.4 * w * (1.0 - 0.7 * r), slT.w * 0.7 * (1.0 - live));
    } else if (role == 20 || role == 21) {
      // Planting: uplight from the foot, pools between darker gaps, edges catching the floods.
      float yy = max(y, 0.0), hy = clamp(yy / rb.x, 0.0, 1.0);
      float xc = clamp(sx / rad, -1.0, 1.0);
      float closeK = smoothstep(4.0, 14.0, dist / G.y);
      float form = mix(0.7, 1.6, smoothstep(0.3, 1.0, abs(xc))) * max(0.2, 1.0 + 0.35 * xc * (mod(id, 2.0) * 2.0 - 1.0));
      form = mix(1.0, form, mix(0.3, 1.0, closeK));
      vec2 rg = vec2(cos(ang), sin(ang)) * G.y;
      float dr = lmN(vec2(rg.x * 0.5 + rg.y * 0.3 + id * 5.0, yy * 0.22 + rg.y * 0.2));
      float drift = mix(1.0, 0.5 + 1.1 * smoothstep(0.3, 0.7, dr), 0.9);
      vec3 c = e * form * mix(1.3, 0.7, smoothstep(0.0, 0.8, hy)) * drift * mix(1.0, 1.15, closeK);
      float l = dot(c, ST_LUM);
      c *= min(0.15 * pow(max(l, 1e-4) / 0.15, 1.2) / max(l, 1e-4), 3.0); l = dot(c, ST_LUM);
      if (!silver) {
        c = max(mix(vec3(l), c, 1.1), 0.0) * vec3(1.1, 1.0, 0.88);
        c = mix(c, vec3(1.2, 1.0, 0.7) * l, 0.25 * smoothstep(0.2, 0.8, l));
      }
      e = c;
    } else if (role == 25) {
      e *= mix(1.3, 0.7, smoothstep(0.0, 0.8, clamp(y / rb.x, 0.0, 1.0)));
    }
  }
`;
