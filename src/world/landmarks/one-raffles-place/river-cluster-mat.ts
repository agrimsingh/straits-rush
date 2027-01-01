// Daylight surfaces of One Raffles Place over orp-fit.ts, which also serves Republic Plaza (left alone): crisp window blocks in pale
// aluminium, and a curtain wall that mirrors the sky and the darker tower beside it.
import { RC_PARS } from './river-cluster-mat-shared';

export const RCM_PARS = RC_PARS + /* glsl */`
// A line that keeps its weight when thinner than a pixel.
float rcLine(float d, float hw, float w) { w = max(w, 1e-3); float h = max(hw, w * 0.5); return clamp((h - abs(d)) / w + 0.5, 0.0, 1.0) * min(1.0, hw / h + 0.35); }
// Tone of one office run, mean 1.
float rcTone(vec2 c, float run, float seed, float w) {
  float row = floor(c.y);
  float gx = floor(c.x / run + lmH(vec2(row, seed)) * 2.0);
  float r = lmH(vec2(gx, row + seed * 3.0)) - 0.5, r2 = lmH(floor(c) + seed) - 0.5;
  return 1.0 + (r * 0.5 + r2 * 0.2) * (1.0 - smoothstep(0.5, 1.4, w));
}
`;

/** Runs inside orp-fit's surface code and adjusts day and gk. */
export const rcmCode = (grids: string) => /* glsl */`
rcK = kind <= 13 ? rcDay() : 0.0;
if (rcK > 0.0) {
  vec2 ew = fw * 0.8;
  vec3 nd = day;
  float ng = gk;
  // 0 on the near stretch of river-run, 1 across the basin
  float farR = smoothstep(165.0, 215.0, length(cameraPosition.xz - vec2(-257.0, -271.0)));
  vec3 wall0 = FT_WALL * mix(vec3(1.0 + 0.08, 1.0, 1.0 - 0.08 * 1.4), vec3(0.98, 1.0, 1.02), farR) * mix(0.2, 1.1, farR);
  if (kind == 7) {
    nd = wall0;
  } else if (kind <= 6) {
    float g0 = -200.0, ncol = 6.0, cw = 3.0, topY = 280.0;
    ${grids}
    float g1 = g0 + ncol * cw;
    float k = clamp(floor((y - 31.0) / 58.0), 0.0, topY > 250.0 ? 3.0 : 2.0);
    float by0 = 36.0 + k * 58.0, rows = min(12.0, floor((topY - 8.0 - by0) / 4.0)), by1 = by0 + rows * 4.0;
    vec2 c = vec2((x - g0) / cw, (y - by0) / 4.0), w = ew / vec2(cw, 4.0);
    float inX = fIn(x, g0, g1, ew.x), inB = inX * fIn(y, by0, by1, ew.y);
    float joint = max(fCov(c.x * 2.0, -0.05, 0.05, w.x * 2.0), fCov(y / 2.0, -0.04, 0.04, w.y * 2.0));
    float jn = 1.0 - smoothstep(0.3, 0.8, max(w.x, w.y) * 1.5);
    float pv = lmH(floor(vec2(c.x * 2.0, y / 4.0)) + float(kind) * 7.0) - 0.5;
    vec3 wall = wall0 * (1.0 - 0.35 * joint * jn) * (1.0 + pv * 0.4 * 0.35 * jn) * (0.92 + 0.16 * smoothstep(20.0, 200.0, y));
    // the wall beside each window block sits a little in its shade
    wall *= 1.0 - 0.12 * fIn(y, by0 - 3.0, by1 + 3.0, 4.0) * exp(-max(max(g0 - x, x - g1), 0.0) / 2.0) * (1.0 - inX);
    float open = 0.0; nd = wall;
    if (inB > 0.0) {
      float farx = smoothstep(0.3, 0.55, fw.x / cw);
      float gx = mix(fCov(c.x, 0.1, 0.9, w.x * mix(1.0, 4.0, farx)), 1.0, 0.5 * farx);
      float gy = fCov(c.y, 0.19, 0.81, w.y), inv = 1.0 / max(gy, 0.05);
      open = inB * gx * gy;
      float head = clamp(fCov(c.y, 0.67, 0.81, w.y) * inv, 0.0, 1.0);
      float bar = clamp(fCov(c.y, 0.33, 0.39, w.y) * inv, 0.0, 1.0);
      float low = clamp(fCov(c.y, 0.19, 0.33, w.y) * inv, 0.0, 1.0);
      vec3 gl = vec3(0.06, 0.068, 0.078) * 0.6 * rcTone(c, 3.0, float(kind) + k * 7.0, w.y);
      gl *= (1.0 - 0.55 * head) * (1.0 + 0.3 * low);
      gl = mix(gl, wall * 0.6, bar * 0.6);
      nd = mix(wall, gl, open);
    }
    float hole = 0.0;
    float vy = min(abs(y - (by0 - 2.0)), abs(y - (by1 + 2.0)));
    if (vy < 2.0) hole = inX * fCov(c.x, 0.38, 0.62, w.x) * fIn(vy, -1.0, 0.4, ew.y);
    if (topY > 250.0 && y > 262.0) {
      float n = kind == 3 ? 8.0 : 6.0, sw = (g1 - g0) / n;
      nd = mix(nd, wall * 0.3, inX * fCov((x - g0) / sw, 0.1, 0.9, ew.x / sw) * fIn(y, 264.5, 271.0, ew.y));
    } else {
      if (kind == 3 && x > 44.0) {
        float s = fCov((x - 46.4) / 2.4, 0.3, 0.7, ew.x / 2.4) * fIn(x, 46.4, 51.2, ew.x) * fCov(y / 4.0, 0.14, 0.86, ew.y / 4.0);
        s *= y < 33.0 ? fIn(y, 8.0, 32.0, ew.y) : fIn(y, by0, by1, ew.y);
        hole = max(hole, s);
      }
      if (kind == 2 && x < 9.0) hole = max(hole, fIn(x, 4.4, 6.6, ew.x) * fCov(y / 9.0, 0.2, 0.8, ew.y / 9.0) * fIn(y, 36.0, 270.0, ew.y));
      nd = mix(nd, vec3(0.05, 0.055, 0.06), hole);
    }
    ng = open * 0.3;
  } else if (kind <= 13) {
    float L = abs(lmWorldN.z) > 0.7 ? 46.0 : 43.0;
    float face = abs(lmWorldN.z) > 0.7 ? (lmWorldN.z < 0.0 ? 0.0 : 2.0) : (lmWorldN.x < 0.0 ? 1.0 : 3.0);
    float u = kind == 10 ? fPhase * L : x;
    vec2 cs = vec2(1.5, 4.125), c = vec2(u, y - 14.0) / cs, w = ew / cs;
    float slab = fCov(c.y, 0.0, 0.1, w.y), span = fCov(c.y, 0.1, 0.36, w.y), tr = fCov(c.y, 0.36, 0.4, w.y);
    float mul = fCov(c.x, -0.05, 0.05, w.x);
    vec3 base = mix(vec3(0.18, 0.2, 0.225) * 0.16, vec3(0.165, 0.21, 0.235) * 1.4, farR);
    float sheen = (smoothstep(20.0, 170.0, y) - 0.5) + (kind == 10 ? (fPhase - 0.5) * 0.6 : 0.0);
    // soft diagonal sweep of sky across the near face
    sheen += (1.0 - farR) * 0.4 * (lmN(vec2((u + y * 0.6) / 22.0, y / 60.0 + face)) - 0.5) * 2.0;
    nd = base * mix(1.0, rcTone(c, 4.0, face + 20.0, w.y), 0.6) * (1.0 + 0.4 * sheen) * mix(vec3(1.0), ftRefl(vec2(u, y), ray, fw), 0.3);
    float refl = 0.0;
    if (kind == 10 && face == 0.0) {
      // neighbouring tower mirrored in the left of the north face
      vec3 rr = reflect(ray, lmWorldN);
      float az = atan(rr.x, -rr.z);
      float edge = 13.0 + clamp((az - 0.36) * 12.0, -4.0, 4.0) - (y - 80.0) * 0.04;
      refl = fIn(u, -40.0, edge, 3.5) * fIn(y, -40.0, 140.0 - max(u - edge + 5.0, 0.0) * 1.2, 3.0) * 0.95 * farR;
      nd = mix(nd, nd * vec3(0.18, 0.26, 0.37) * (0.75 + 0.6 * fCov(y / 8.25, 0.2, 0.6, ew.y / 8.25)), refl);
    }
    float fy = fract(c.y);
    float grad = mix(1.0, mix(0.8, 1.15, fy), 1.0 - smoothstep(0.2, 0.5, w.y));
    nd *= grad * max(1.0 + 1.1 * (-0.45 * slab + 0.5 * span - 0.2 * tr - mix(0.2, 0.3, farR) * mul), 0.1);
    ng = 1.0;
    if (kind == 10) {
      float z = (148.0 - y) / 27.5;
      float tri = 1.0 - abs(1.0 - mod(z, 2.0));
      float slope = 27.5 / L;
      float dd = (fPhase - tri) * L * slope / sqrt(1.0 + slope * slope);
      float lim = step(14.0, y) * step(y, 148.5);
      float brace = rcLine(dd, 0.3, px * 0.8) * lim * 0.6, edge = rcLine(dd - 0.7, 0.2, px * 0.8) * lim * 0.6;
      nd = mix(nd * (1.0 - 0.5 * brace), nd * 2.0 + 0.02, brace * smoothstep(0.3, 0.7, refl) * 0.8);
      nd = mix(nd, nd * 1.7 + 0.005, edge * mix(0.6, 0.35, farR));
      if (lmWorldN.x < -0.7) nd *= 1.0 - 0.45 * fCov(c.y, 0.0, 0.3, w.y);
      if (face == 0.0) {
        float gap = fIn(u, -10.0, 2.2, ew.x);
        nd *= mix(1.0, 0.35 + 0.25 * span, gap * 0.7) * (1.0 - 0.21 * exp(-max(u - 2.2, 0.0) / 5.0));
        nd = mix(nd, FT_WALL * 0.9, fIn(150.0 + 11.74 * fPhase - y, -5.0, 0.7, ew.y) * 0.6);
      }
    } else if (kind == 13) {
      nd = mix(vec3(ftL(nd)), nd, 0.75) * 1.25 * (1.0 + 0.4 * (span - 0.26));
      nd = mix(nd, FT_WALL * 0.9, fIn(209.0 - 37.0 * fPhase - y, -5.0, 0.9, ew.y) * 0.6);
    } else {
      nd = mix(vec3(ftL(nd)), nd, 0.5) * 1.5; ng = 0.5;
    }
  }
  day = mix(day, nd, rcK); gk = mix(gk, ng, rcK);
}
`;

/** Runs inside orp-fit's lighting code. */
export const RCM_LIT = /* glsl */`
{
  // faces turned to the key used on UOB Plaza read lighter
  vec2 sh = normalize(rcSun().xz + 1e-4), nh = normalize(lmWorldN.xz + 1e-4);
  float form = dot(nh, vec2(sh.x * 0.6216 + sh.y * 0.7833, sh.y * 0.6216 - sh.x * 0.7833));
  L2 *= mix(1.0, 1.0 + 0.2 * form * (1.0 - ftGlass), rcK * (1.0 - smoothstep(0.5, 0.8, abs(lmWorldN.y))));
}
`;
