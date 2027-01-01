import { CHANNELS, FRAMES, LEVELS, LOOP } from './clips';

/** Bodies side by side in the texture, and rows each takes. */
export const ACROSS = 16, ROWS = CHANNELS * LEVELS + 1, BLOCK = FRAMES + 1, KARTS = 3;

/** Texels per solved person and people per row. */
export const SOLVED = 14, PER_ROW = 64;

const COMMON = /* glsl */ `vec3 pmRot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`;
const SOLVE = /* glsl */ `uniform highp sampler2D pmTex;
uniform vec4 pmTime; // seconds, 1/width, 1/height, forced excitement or -1
uniform float pmLively;
uniform vec4 pmKart[${KARTS}]; // x, z, velocity x, z

vec2 pmBase; float pmE, pmW;
vec4 pmRaw(int ch) { return textureLod(pmTex, (pmBase + vec2(0.5, float(ch) + 0.5)) * pmTime.yz, 0.0); }
vec4 pmQ(int ch) {
  if (pmW <= 0.001) return normalize(pmRaw(ch));
  if (pmW >= 0.999) return normalize(pmRaw(ch + ${CHANNELS}));
  vec4 a = pmRaw(ch), b = pmRaw(ch + ${CHANNELS});
  return normalize(mix(a, dot(a, b) < 0.0 ? -b : b, pmW));
}
vec4 pmV(int ch) {
  if (pmW <= 0.001) return pmRaw(ch);
  if (pmW >= 0.999) return pmRaw(ch + ${CHANNELS});
  return mix(pmRaw(ch), pmRaw(ch + ${CHANNELS}), pmW);
}
vec4 pmMul(vec4 a, vec4 b) { return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
float pmHash(float n) { n = fract(n * 0.1031); n *= n + 33.33; n *= n + n; return fract(n); }

// How strongly passing karts stir someone at this spot, 0..1.
float pmHeat(vec2 at, float lag) {
  float best = 0.0;
  for (int i = 0; i < ${KARTS}; i++) {
    vec4 k = pmKart[i];
    vec2 d = at - k.xy;
    float sp = length(k.zw);
    float near = 0.8 * (1.0 - smoothstep(25.0, 70.0, length(d)));
    vec2 fw = k.zw / max(sp, 0.01);
    float ahead = dot(d, fw) + lag * 14.0, across = abs(d.x * fw.y - d.y * fw.x) - max(ahead, 0.0) * 0.2;
    float reach = 40.0 + min(sp, 26.0) * 3.0;
    // Ramps stretch with speed, so nobody snaps up or down as a fast kart passes.
    float ramp = max(35.0, sp * 2.2);
    float run = smoothstep(-12.0 - ramp, -12.0, ahead) * (1.0 - smoothstep(reach - ramp, reach, ahead)) * (1.0 - smoothstep(25.0, 50.0, across));
    best = max(best, max(near, run * smoothstep(2.0, 8.0, sp)) * (i == 0 ? 1.0 : 0.6));
  }
  return best;
}

float pmExcite(vec4 who, vec3 at, float bias) {
  if (pmTime.w >= 0.0) return pmTime.w;
  if (who.z >= 0.0) return smoothstep(0.0, 1.0, who.z);
  // Below -1 carries how keen the live simulation is for this person to cheer.
  float live = clamp(-1.0 - who.z, 0.0, 1.0);
  float keen = clamp(who.w + bias + (pmLively - 0.6), 0.0, 1.0);
  float r = pmHash(who.y * 97.0 + 3.1), len = 9.0 + 13.0 * r;
  // Neighbours tend to join in together, in a wave that travels along the crowd.
  float x = fract(pmTime.x / len + who.y * 0.6 + at.x * 0.013 + at.z * 0.011);
  float edge = 0.8 / len, on = smoothstep(0.0, 0.2, keen);
  float duty = min(0.85, (0.08 + 0.3 * keen) * on);
  float own = smoothstep(0.0, edge, x) * (1.0 - smoothstep(duty, duty + edge * 1.5, x)) * step(0.02, duty);
  float th = 1.5 * pmHash(who.y * 13.0 + 4.4) - 0.35 * keen;
  float heat = max(pmHeat(at.xz, r), live * 1.2);
  // Not everyone goes all out.
  float most = 0.85 + 0.15 * smoothstep(0.1, 0.6, pmHash(who.y * 19.0 + 6.1));
  // Arms are down or up; few hang halfway.
  return max(own, smoothstep(th + 0.2, th + 0.4, heat) * on) * most;
}

ivec2 pmRow; vec4 pmHip, pmInfo, pmQt, pmSh, pmVary; vec3 pmAt; vec2 pmGaze; float pmLift = 0.0; vec4 pmStep = vec4(0.0); bool pmChosen = false;
vec4 pmEul(float pitch, float yaw, float roll) {
  vec3 s = sin(vec3(pitch, yaw, roll) * 0.5), c = cos(vec3(pitch, yaw, roll) * 0.5);
  return pmMul(vec4(0.0, s.y, 0.0, c.y), pmMul(vec4(s.x, 0.0, 0.0, c.x), vec4(0.0, 0.0, s.z, c.z)));
}
vec4 pmPiv(int k) { return texelFetch(pmTex, ivec2(pmRow.x + k, pmRow.y), 0); }
void pmBegin(vec4 who, vec3 at) {
  int id = int(who.x + 0.5);
  ivec2 o = ivec2((id % ${ACROSS}) * ${BLOCK}, (id / ${ACROSS}) * ${ROWS});
  pmRow = ivec2(o.x, o.y + ${CHANNELS * LEVELS});
  // Each person takes one of the body's variants.
  vec4 more = pmPiv(7); // variants, freedom of stance, freedom to vary the arms, 0
  if (!pmChosen) id += int(pmHash(who.y * 43.0 + 1.3) * more.x * 0.999);
  o = ivec2((id % ${ACROSS}) * ${BLOCK}, (id / ${ACROSS}) * ${ROWS});
  pmRow = ivec2(o.x, o.y + ${CHANNELS * LEVELS});
  more = pmPiv(7);
  pmHip = pmPiv(0);  // pelvis, knee height
  pmInfo = pmPiv(1); // seated, excitement bias, gaze, 1 at a barrier
  float r = pmHash(who.y * 61.0 + 7.7), t = pmTime.x;
  pmE = pmExcite(who, at, pmInfo.y);
  float lv = pmE * ${LEVELS - 1}.0, l0 = min(floor(lv), ${LEVELS - 2}.0);
  pmW = lv - l0;
  pmBase = vec2(float(o.x) + fract(t * (0.82 + 0.36 * r) / ${LOOP.toFixed(2)} + who.y * 7.31) * ${FRAMES}.0, float(o.y) + l0 * ${CHANNELS}.0);
  pmQt = pmQ(0); pmSh = pmV(1);
  float stand = 1.0 - pmInfo.x;
  // A slow drift of its own keeps loops and twins apart.
  pmSh.x += 0.012 * sin(t * (0.5 + 0.4 * r) + who.y * 40.0) * stand * (1.0 - pmInfo.w);

  // This person's own way of holding raised arms: spread, reach, imbalance. It wanders slowly.
  float v1 = pmHash(who.y * 37.0 + 0.7) - 0.5, v2 = pmHash(who.y * 83.0 + 9.2) - 0.5, v3 = pmHash(who.y * 23.0 + 3.3) - 0.5;
  float wander = sin(t * (0.3 + 0.3 * r) + who.y * 70.0);
  pmVary = vec4(max(v1 * 0.4 + 0.06 * wander, -0.1), v2 * 0.3 + 0.05, v3 * 0.4 + 0.1 * wander, 0.0) * more.z * smoothstep(0.5, 1.0, pmE);

  // Stance: weight on one leg, leaning in toward the track, or turned to a neighbour.
  float kind = pmHash(who.y * 71.0 + 5.9), amt = 0.7 + 0.5 * pmHash(who.y * 29.0 + 8.1);
  float sg = pmHash(who.y * 53.0 + 2.7) < 0.5 ? -1.0 : 1.0;
  float calm = (1.0 - 0.4 * pmE) * more.y * amt;
  float wgt = 0.0, lean = 0.0, turn = 0.0;
  if (kind < 0.3) { wgt = 1.4 * sg; lean = 0.06; }
  else if (kind < 0.65) { lean = 0.2 + 0.12 * pmInfo.x; wgt = 0.6 * sg; }
  else if (kind < 0.85) {
    // Turn aside for a while, then back to the track.
    float cyc = sin(t * (0.25 + 0.2 * r) + who.y * 50.0);
    turn = sg * (0.35 + 0.65 * smoothstep(-0.5, 0.3, cyc)); wgt = 0.6 * sg;
  } else { lean = -0.04 - 0.08 * pmInfo.x; wgt = 0.3 * sg; }
  wgt *= calm; lean *= calm * (0.8 + 0.2 * stand); turn *= (1.0 - 0.8 * pmE) * more.y;
  pmSh.x += 0.05 * wgt * stand;
  pmSh.y -= 0.015 * abs(wgt) * stand;
  pmSh.z -= 0.25 * max(lean, 0.0) * stand;
  // The head stays nearer level and looks on past the shoulders.
  pmQt = pmMul(pmEul(lean, 0.4 * turn, 0.07 * wgt + 0.08 * pmVary.z), pmQt);
  pmGaze = vec2(-0.6 * lean, 0.4 * turn);
  pmAt = pmHip.xyz + pmSh.xyz - pmRot(pmQt, pmHip.xyz);
}
// Someone who stepped up to a barrier stands off their given spot: pmStep is x, z, turn, 1.
vec3 pmMoved(vec3 v) { float c = cos(pmStep.z), s = sin(pmStep.z); return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }
// Bones in body space as rotation q and offset o.
void pmHead(vec4 who, vec3 at, float face, out vec4 q, out vec3 o) {
  vec3 piv = pmPiv(2).xyz;
  float r = pmHash(who.y * 61.0 + 7.7);
  // The head follows the followed kart, or wanders.
  vec2 d = pmKart[0].xy - at.xz;
  float c = cos(face), s = sin(face), far = max(length(d), 0.01);
  vec2 l = vec2(d.x * c - d.y * s, d.x * s + d.y * c);
  float seen = (1.0 - smoothstep(40.0, 90.0, far)) * smoothstep(-0.5, 0.2, l.y / far) * (1.0 - min(1.0, abs(pmGaze.y) * 3.0));
  float g = mix(0.22 * sin(pmTime.x * (0.35 + 0.3 * r) + who.y * 90.0), clamp(atan(l.x, max(l.y, 0.01) + 1.0), -0.8, 0.8), seen) * pmInfo.z;
  q = pmMul(pmQt, pmMul(pmEul(pmGaze.x, g + pmGaze.y, 0.0), pmQ(2)));
  o = pmRot(pmQt, piv) + pmAt - pmRot(q, piv);
}
vec4 pmFromTo(vec3 a, vec3 b) { a = normalize(a); b = normalize(b); return normalize(vec4(cross(a, b), 1.0 + dot(a, b))); }
vec4 pmFq; vec3 pmFo;
// Solves both bones of an arm. An arm resting on a barrier is refitted to that barrier's own height.
void pmArm(int a, out vec4 q, out vec3 o) {
  vec4 s0 = pmPiv(3 + a * 2), e0 = pmPiv(4 + a * 2);
  vec3 sh = pmRot(pmQt, s0.xyz) + pmAt;
  vec4 qu = pmQ(3 + a * 2), qf = pmQ(4 + a * 2);
  vec4 w4 = pmPiv(8 + a); // wrist, how freely this arm varies
  if (w4.w > 0.0 && pmE > 0.5) {
    float sg = a == 0 ? -1.0 : 1.0, k = w4.w;
    // Outward spread, forward reach, and one arm lower than the other.
    float out_ = (pmVary.x + max(0.0, sg * pmVary.z)) * k;
    qu = pmMul(pmEul((pmVary.y + max(0.0, sg * pmVary.z) * 0.8) * k, 0.0, -sg * out_), qu);
  }
  q = pmMul(pmQt, qu);
  o = sh - pmRot(q, s0.xyz);
  vec3 el = pmRot(q, e0.xyz) + o;
  pmFq = pmMul(q, qf);
  pmFo = el - pmRot(pmFq, e0.xyz);
  // s0.w: 1 stays on the barrier, 2 leaves it to cheer. e0.w: how far the elbow follows.
  float w = s0.w > 1.5 ? 1.0 - pmE : s0.w;
  if (w > 0.0 && abs(pmLift) > 0.001) {
    vec3 w0 = w4.xyz, wr = pmRot(pmFq, w0) + pmFo;
    float lu = length(e0.xyz - s0.xyz), lf = length(w0 - e0.xyz);
    vec3 d = wr + vec3(0.0, pmLift * w, 0.0) - sh;
    float len = clamp(length(d), abs(lu - lf) + 0.02, (lu + lf) * 0.995);
    d = normalize(d);
    float k = (lu * lu - lf * lf + len * len) / (2.0 * len);
    vec3 pole = el + vec3(0.0, pmLift * w * e0.w, 0.0) - sh;
    pole = normalize(pole - d * dot(pole, d));
    vec3 el2 = sh + d * k + pole * sqrt(max(lu * lu - k * k, 0.0)), wr2 = sh + d * len;
    q = pmMul(pmFromTo(el - sh, el2 - sh), q); o = sh - pmRot(q, s0.xyz);
    pmFq = pmMul(pmFromTo(wr - el, wr2 - el2), pmFq); pmFo = el2 - pmRot(pmFq, e0.xyz);
  }
}
void pmUpper(int a, out vec4 q, out vec3 o) { pmArm(a, q, o); }
void pmFore(out vec4 q, out vec3 o) { q = pmFq; o = pmFo; }
`;

/** Fragment pass that solves every person's bones once per frame. Bone 0 is the ground under the feet. */
export const PM_SOLVE_GLSL = COMMON + SOLVE + /* glsl */ `uniform highp sampler2D pmWho;
void main() {
  ivec2 f = ivec2(gl_FragCoord.xy);
  int k = f.x % ${SOLVED}, i = f.y * ${PER_ROW} + f.x / ${SOLVED};
  ivec2 wi = ivec2((i % ${PER_ROW}) * 3, i / ${PER_ROW});
  vec4 who = texelFetch(pmWho, wi, 0), at = texelFetch(pmWho, wi + ivec2(1, 0), 0);
  vec4 st = texelFetch(pmWho, wi + ivec2(2, 0), 0); // lift, step x, step z, turn
  pmLift = st.x; pmChosen = true;
  pmBegin(who, at.xyz);
  if (pmInfo.w > 0.5) pmStep = vec4(st.yzw, 1.0);
  int b = k / 2; vec4 q = pmQt; vec3 o = pmAt; float w = pmE;
  if (b == 0) { q = vec4(0.0, 0.0, 0.0, 1.0); o = vec3(0.0, pmInfo.x > 0.5 ? 0.0 : max(pmSh.y, 0.0), 0.0); w = pmInfo.x; }
  else if (b == 1) w = pmSh.w;
  else if (b == 2) pmHead(who, at.xyz, at.w + pmStep.z, q, o);
  else {
    int a = (b - 3) / 2;
    pmUpper(a, q, o);
    if (b == 4 || b == 6) pmFore(q, o);
  }
  if (pmStep.w > 0.5) { q = pmMul(vec4(0.0, sin(pmStep.z * 0.5), 0.0, cos(pmStep.z * 0.5)), q); o = pmMoved(o) + vec3(pmStep.x, 0.0, pmStep.y); }
  gl_FragColor = k % 2 == 0 ? q : vec4(o, w);
}
`;

/** `pmApply(skin, slot, p, n)` moves a vertex with the pose solved for that person. `skin` comes from `bind()`. */
export const PM_APPLY_GLSL = /* glsl */ `vec3 pmRot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
uniform highp sampler2D pmSolved;
vec4 pmS(ivec2 b, int k) { return texelFetch(pmSolved, ivec2(b.x + k, b.y), 0); }
ivec2 pmSlot(float slot) { int i = int(slot + 0.5); return ivec2((i % ${PER_ROW}) * ${SOLVED}, i / ${PER_ROW}); }
// Rigged bodies share one skin standing or seated, so their legs are weighed here.
vec4 pmBound(vec4 s, ivec2 b, float h) {
  if (s.w >= 0.0) return s;
  bool sit = pmS(b, 1).w > 0.5;
  float w = sit ? smoothstep(0.55, 0.85, h) : 0.5 * (clamp((h - 0.08) / 0.87, 0.0, 1.0) + smoothstep(0.06, 1.03, h));
  return vec4(0.0, 1.0, w, sit ? 0.0 : clamp(1.0 - abs(h - 0.5) / 0.45, 0.0, 1.0));
}
void pmApply(vec4 skin, float slot, inout vec3 p, inout vec3 n) {
  ivec2 b = pmSlot(slot);
  vec4 s = pmBound(skin, b, p.y);
  int ka = int(s.x + 0.5) * 2;
  vec4 q = pmS(b, ka), o = pmS(b, ka + 1);
  vec3 P = pmRot(q, p) + o.xyz, N = pmRot(q, n);
  if (s.z > 0.0) {
    int kb = int(s.y + 0.5) * 2;
    vec4 q2 = pmS(b, kb); o = pmS(b, kb + 1);
    P = mix(P, pmRot(q2, p) + o.xyz, s.z); N = mix(N, pmRot(q2, n), s.z); q = q2;
    if (s.w > 0.0) P += pmRot(q, vec3(0.0, 0.0, 1.0)) * (s.w * o.w);
  }
  p = P; n = N;
}
// For distant bodies: one bone per vertex, legs eased into the ground.
void pmApplyFar(vec4 skin, float slot, inout vec3 p, inout vec3 n) {
  ivec2 b = pmSlot(slot);
  vec4 s = skin;
  if (s.w < 0.0) s = vec4(0.0, 1.0, clamp(p.y / 0.9, 0.0, 1.0), 0.0);
  bool legs = s.x < 0.5 && s.z > 0.0;
  int k = int((legs || s.z > 0.5 ? s.y : s.x) + 0.5) * 2;
  vec4 q = pmS(b, k);
  vec3 P = pmRot(q, p) + pmS(b, k + 1).xyz;
  if (legs) {
    vec3 d = P - p;
    // Bodies that stepped up to a barrier need their feet carried along.
    P = dot(d.xz, d.xz) > 0.04 ? mix(pmRot(pmS(b, 0), p) + pmS(b, 1).xyz, P, s.z) : p + d * s.z;
  }
  p = P; n = pmRot(q, n);
}
`;
