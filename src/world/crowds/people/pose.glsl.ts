import { GRIP } from './clips';
import { BIND } from './rig';

export const v3 = (a: readonly number[]) => `vec3(${a.map((x) => x.toFixed(4)).join(',')})`;

/**
 * Per-instance pose inputs:
 * iS0 (frame, row, rowsPerBone, blend)   iS1 (frame, row, rowsPerBone, dy)
 * iM  (lookYaw, lean, slope, stoop)
 * iO  (right overlay: +phone / -umbrella, left overlay, headPitch, shoulder)
 * iC  (zone, wet, headScale, detail)
 */
export const POSE_GLSL = /* glsl */ `
uniform highp sampler2D uAnim;
uniform vec2 uAnimSize;
uniform vec4 uOvQ[9]; uniform vec3 uOvT[9];
const vec3 BIND[19] = vec3[19](${BIND.map(v3).join(',')});
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec4 qmul(vec4 a, vec4 b) { return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
vec4 qax(vec3 a, float r) { return vec4(a * sin(r * 0.5), cos(r * 0.5)); }
vec4 pS0, pS1, pM, pO, pC; vec3 pF0, pF1;
float pTuck = 0.0, fTuck;
struct BX { vec4 q; vec3 t; };
BX fetchB(vec4 s, int b) {
  vec2 uv = vec2(s.x + 0.5, s.y + float(b) * s.z + 0.5) * uAnimSize;
  vec4 t = textureLod(uAnim, uv + vec2(0.5, 0.0), 0.0);
  fTuck = 1.0 - t.w;
  return BX(normalize(textureLod(uAnim, uv, 0.0)), t.xyz);
}
vec3 piv(BX x, vec3 v) { return qrot(x.q, v) + x.t; }
BX bmix(BX a, BX b, float w, vec3 c) {
  // Blend about a pivot so limbs don't swim.
  vec3 p = mix(piv(a, c), piv(b, c), w);
  if (dot(a.q, b.q) < 0.0) b.q = -b.q;
  vec4 q = normalize(mix(a.q, b.q, w));
  return BX(q, p - qrot(q, c));
}
BX rawB(int b) {
  BX a = fetchB(pS0, b);
  pTuck = fTuck;
  if (pS0.w < 0.999) { BX o = fetchB(pS1, b); pTuck = mix(fTuck, pTuck, pS0.w); a = bmix(o, a, pS0.w, BIND[b]); }
  return a;
}
BX rotAbout(BX x, vec4 r, vec3 c) { return BX(qmul(r, x.q), qrot(r, x.t - c) + c); }

// Trunk lean, stoop and ground slope displace the posed body; planted feet keep their height on the slope.
vec3 bodyWarp(vec3 p, float anchorZ, float h) {
  p.x -= pM.y * max(h - 0.3, 0.0);
  p.z -= pM.w * max(h - 1.0, 0.0) * 0.9;
  p.y += mix(-pM.z * anchorZ, pS1.w, smoothstep(0.2, 0.9, h));
  return p;
}

vec4 qfrom(vec3 a, vec3 b) { a = normalize(a); b = normalize(b); return normalize(vec4(cross(a, b), 1.0 + dot(a, b))); }
// Two-bone correction that moves the ankle by o and keeps the hip in place.
BX lockLeg(BX x, int b, int t0, vec3 o) {
  if (b >= t0 + 2) { x.t += o; return x; }
  BX th = x, sh = x; if (b == t0) sh = rawB(t0 + 1); else th = rawB(t0);
  vec3 H = piv(th, BIND[t0]), K = piv(sh, BIND[t0 + 1]), A = piv(sh, BIND[t0 + 2]);
  float l1 = length(K - H), l2 = length(A - K);
  vec3 d = A + o - H; float L = clamp(length(d), 0.2, (l1 + l2) * 0.999); vec3 n = normalize(d);
  vec3 pole = (K - H) - n * dot(K - H, n) + qrot(th.q, vec3(0, 0, -0.02));
  pole = normalize(pole - n * dot(pole, n));
  float al = (l1 * l1 - l2 * l2 + L * L) / (2.0 * L);
  vec3 K2 = H + n * al + pole * sqrt(max(l1 * l1 - al * al, 0.0));
  if (b == t0) return rotAbout(x, qfrom(K - H, K2 - H), H);
  BX r = rotAbout(x, qfrom(A - K, H + n * L - K2), K);
  r.t += K2 - K; return r;
}
BX innerB(int b) {
  BX x = rawB(b);
  if (b >= 11) { vec3 o = b < 15 ? pF0 : pF1; if (dot(o, o) > 1e-7) return lockLeg(x, b, b < 15 ? 11 : 15, o); }
  if (b >= 5 && b <= 10) {
    bool right = b >= 8;
    int a = right ? 8 : 5;
    float sx = right ? 1.0 : -1.0;
    float w = right ? abs(pO.x) : pO.y;
    float tk = pTuck;
    if (w > 0.001) {
      tk *= 1.0 - w;
      BX ch = rawB(2);
        int k = (right ? (pO.x > 0.0 ? 0 : 3) : 6) + (b - a);
        BX o = BX(qmul(ch.q, uOvQ[k]), qrot(ch.q, uOvT[k]) + ch.t);
        if (w > 0.999) x = o; else x = bmix(x, o, w, BIND[b]);
    }
    pTuck = tk;
    x.t.x += sx * pO.w * (1.0 - 0.8 * smoothstep(0.3, 1.0, tk));
  } else if ((b == 3 || b == 4) && (pM.x != 0.0 || pO.z != 0.0 || pC.z != 1.0)) {
    float k = b == 4 ? 1.0 : 0.45;
    vec3 c = piv(x, mix(BIND[3], BIND[4], 0.4));
    vec4 r = qmul(qax(vec3(0, 1, 0), pM.x * k), qax(vec3(1, 0, 0), -pO.z * k));
    x = rotAbout(x, r, c);
    if (b == 4) { vec3 hp = BIND[4] * (1.0 - pC.z); x.t += qrot(x.q, hp); }
  }
  return x;
}

vec4 qbasis(vec3 x, vec3 y, vec3 z) {
  float t = x.x + y.y + z.z;
  if (t > 0.0) { float s = sqrt(t + 1.0) * 2.0; return vec4((y.z - z.y) / s, (z.x - x.z) / s, (x.y - y.x) / s, 0.25 * s); }
  if (x.x > y.y && x.x > z.z) { float s = sqrt(1.0 + x.x - y.y - z.z) * 2.0; return vec4(0.25 * s, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s); }
  if (y.y > z.z) { float s = sqrt(1.0 + y.y - x.x - z.z) * 2.0; return vec4((y.x + x.y) / s, 0.25 * s, (z.y + y.z) / s, (z.x - x.z) / s); }
  float s = sqrt(1.0 + z.z - x.x - y.y) * 2.0; return vec4((z.x + x.z) / s, (z.y + y.z) / s, 0.25 * s, (x.y - y.x) / s);
}
BX poseBone(int b) {
  if (b < 19) return innerB(b);
  if (b == 21) {
    // The screen always faces the holder's eyes.
    vec3 g = piv(innerB(10), BIND[10] + vec3(-0.03, -0.08, 0.0));
    vec3 z = normalize(piv(rawB(4), vec3(0.0, 1.6, 0.0)) - g);
    vec3 x = normalize(cross(vec3(0, 1, 0), z)), y = cross(z, x);
    return BX(qbasis(x, y, z), g + z * 0.02 - y * 0.03);
  }
  int h = b == 19 ? 10 : 7;
  // Held handles sit in the hollow of the curled fingers, on the palm side.
  vec3 g = piv(innerB(h), BIND[h] + vec3(b == 19 ? -0.026 : 0.026, -${GRIP.toFixed(3)} - 0.012, 0.0));
  return BX(b == 19 ? qmul(qax(vec3(0, 0, 1), 0.1 + pM.y), qax(vec3(1, 0, 0), -0.04)) : qax(vec3(0, 0, 1), -0.1), g);
}
vec3 skinV(BX x, int b, vec3 v) {
  vec3 p = qrot(x.q, b == 4 ? v * pC.z : v) + x.t;
  // Legs follow the slope under their own foot; everything above shares the body offset.
  if (b >= 11 && b <= 18) {
    float az = (b == 13 || b == 14 || b >= 17) ? piv(x, vec3(0.0, 0.0, -0.12)).z : p.z;
    return bodyWarp(p, az, v.y);
  }
  return bodyWarp(p, p.z, max(p.y, 0.9));
}
`;
