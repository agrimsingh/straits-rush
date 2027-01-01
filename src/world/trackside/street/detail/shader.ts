// Draws the extra markings inside the street shader. The data rides in extra columns of the
// street's own layout texture (see packDetail), because the road shader has no texture unit to spare.
import { FH, FW, PAD, RANGE } from './atlas';
import { TEXELS } from '../layout';
import { EXTRA, SLOTS, STORE } from './items';

export const DETAIL_HEAD = /* glsl */ `
const int sdBase = ${TEXELS};
float sdTexel(int k, ivec2 p) {
  int i = k * ${FW * FH} + p.y * ${FW} + p.x, t = i >> 2;
  return stAt(sdBase + ${EXTRA - STORE} + t % ${STORE}, t / ${STORE})[i & 3];
}
float sdField(int k, vec2 p) {
  p = clamp(p, vec2(0.0), vec2(${FW - 2}.0, ${FH - 2}.0));
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p);
  return mix(mix(sdTexel(k, i), sdTexel(k, i + ivec2(1, 0)), f.x), mix(sdTexel(k, i + ivec2(0, 1)), sdTexel(k, i + ivec2(1, 1)), f.x), f.y);
}
float sdDash(float s, float period, float len, float aa) {
  float c = mod(s, period) - period * 0.5;
  return mix(tsBand(c, len * 0.5, aa), len / period, smoothstep(period * 0.2, period * 0.6, aa));
}
// Returns coverage of white, yellow and red paint, and in w how much of the paint beneath to clear.
vec4 sdPaint(int count, float nA, float d, float s, vec2 gx, vec2 gy) {
  vec4 o = vec4(0.0);
  int o0 = sdBase, rn = stRn;
  vec4 R0 = stRow;
  vec2 aa = max((abs(gx) + abs(gy) + 0.003) * 0.75, vec2(0.004));
  float lw = R0.y, x = R0.x - d;
  for (int i = 0; i < ${SLOTS}; i++) {
    if (i >= count) break;
    vec4 A = stAt(o0 + 3 + i * 2, rn);
    if (s < A.y - 0.5 || s > A.z + 0.5) continue;
    vec4 B = stAt(o0 + 4 + i * 2, rn);
    int code = int(A.x + 0.5), kind = code & 15, ink = (code >> 4) & 3;
    bool clear = (code & 64) != 0, rev = (code & 128) != 0;
    float gx0 = x - ((code & 256) != 0 ? nA * lw + R0.z : 0.0), gw = B.w * lw;
    float u = rev ? gw - gx0 : gx0;
    float u0 = B.x * lw, u1 = B.y * lw, uc = (u0 + u1) * 0.5, hu = (u1 - u0) * 0.5;
    float sc = (A.y + A.z) * 0.5, hs = (A.z - A.y) * 0.5, w = B.z;
    if (abs(u - uc) > hu + (kind == 6 ? 1.3 : 0.35) + aa.x) continue;
    float dir = rev ? -1.0 : 1.0;
    vec2 q = vec2(u - uc, (s - sc) * dir); // x right, y forward for traffic
    float c = 0.0, k = 0.0;
    if (kind == 1) {
      vec2 t = q / vec2(hu, hs) * 0.5 + 0.5;
      if (t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) {
        vec2 inner = vec2(${FW - 2 * PAD}.0, ${FH - 2 * PAD}.0), per = inner / vec2(2.0 * hu, 2.0 * hs);
        float f = sdField(int(A.w), vec2(t.x, 1.0 - t.y) * inner + ${PAD}.0 - 0.5);
        float e = clamp(length(aa * per) * 0.8, 0.5, ${RANGE - 1}.0);
        c = smoothstep(-e, e, f) * mix(1.0, 0.6, smoothstep(${RANGE}.0, ${RANGE * 3}.0, length(aa * per)));
      }
    } else if (kind == 2) {
      c = tsBand(q.y, w, aa.y) * tsBand(q.x, hu, aa.x);
      if (A.w > 0.5) c = tsBand(abs(q.y) - 0.25, w, aa.y) * tsBand(q.x, hu, aa.x) * sdDash(q.x, 2.0, 1.0, aa.x);
    } else if (kind == 3) {
      float along = tsBand(q.y, hs, aa.y);
      if (A.w < 0.5) c = tsBand(q.x, w, aa.x);
      else if (A.w < 1.5) c = tsBand(abs(q.x) - 0.12, w, aa.x);
      else if (A.w < 2.5) c = tsBand(q.x, w, aa.x) * sdDash(s, 2.0, 1.0, aa.y);
      else c = tsBand(q.x, w, aa.x) * sdDash(s, 3.0, 1.5, aa.y);
      c *= along;
      k = along * step(abs(q.x), 0.3);
    } else if (kind == 4 || kind == 5) {
      vec2 e = abs(q) - vec2(hu, hs);
      float inside = tsBand(q.x, hu + w, aa.x) * tsBand(q.y, hs + w, aa.y);
      c = max(tsBand(e.x, w, aa.x), tsBand(e.y, w, aa.y)) * inside;
      if (kind == 5 && max(e.x, e.y) < 0.0) {
        vec2 nn = normalize(vec2(hs, hu));
        float ab = max(length(aa * nn), 0.004);
        c = max(c, max(tsBand(dot(q, nn), w * 0.7, ab), tsBand(dot(q, vec2(nn.x, -nn.y)), w * 0.7, ab)));
      }
      k = step(max(e.x, e.y), w + 0.1);
    } else if (kind == 6) {
      // Hatched wedge centred on u, widening from w at s0 to p at s1.
      float h = mix(w, A.w, clamp((s - A.y) / (A.z - A.y), 0.0, 1.0)) * 0.5, along = tsBand(q.y, hs, aa.y);
      float edge = tsBand(abs(q.x) - h, 0.1, aa.x);
      float hatch = sdDash(q.y + abs(q.x) * 1.2, 4.0, 0.55, max(aa.x, aa.y)) * step(abs(q.x), h) * step(0.25, h);
      c = max(edge, hatch) * along;
      k = along * step(abs(q.x), h + 0.25);
    } else if (kind == 7) {
      c = sdDash(q.y + q.x * 0.8, A.w, 0.5, max(aa.x, aa.y)) * tsBand(q.x, hu, aa.x) * tsBand(q.y, hs, aa.y);
      k = step(abs(q.x), hu) * step(abs(q.y), hs);
    } else if (kind == 8) {
      // Row of teeth pointing forward.
      float tx = (fract(q.x / 1.5) - 0.5) * 1.5, ty = clamp((q.y + hs) / (2.0 * hs), 0.0, 1.0);
      c = tsBand(tx, 0.4 * (1.0 - ty), aa.x) * tsBand(q.y, hs, aa.y) * tsBand(q.x, hu, aa.x);
    }
    if (clear && k > 0.0) { o.xyz *= 1.0 - k; o.w = max(o.w, k); }
    if (ink == 0) o.x = max(o.x, c); else if (ink == 1) o.y = max(o.y, c); else o.z = max(o.z, c);
  }
  return o;
}
`;

const HEAD_AT = '// One or two paving seams';
const JOIN = /float\s+\w+\s*=\s*clamp\(\s*max\(pw,\s*max\(py,\s*pr\)\)/;

/** Joins the street's own paint just before it is weathered, composited and masked by cuts. */
export function injectDetail(src: string): string {
  if (!src.includes(HEAD_AT) || !JOIN.test(src)) return src;
  return src.replace(HEAD_AT, () => DETAIL_HEAD + HEAD_AT)
    .replace(JOIN, (m) => `if (S4.y > 0.5) { vec4 sd = sdPaint(int(S4.y), nA, d, s, gx, gy); pw = max(pw * (1.0 - sd.w), sd.x); py = max(py * (1.0 - sd.w), sd.y); pr = max(pr * (1.0 - sd.w), sd.z); }\n${m}`);
}
