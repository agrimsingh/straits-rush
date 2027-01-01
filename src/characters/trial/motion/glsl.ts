/** GLSL that animates r2 relief figures in the vertex shader. */

const VARY = 'varying vec4 vM0; // arm length, hand y, hand squeeze, nod\nvarying vec4 vM1; // profile, crown drop, other profile, other crown drop\n';

const PARS = /* glsl */ `
${VARY}uniform vec4 mKart[3];  // x, z, vx, vz
uniform vec4 mTune;     // gain, kart count
uniform vec4 mAct[19];  // looseness, lean, follow, aside
float mHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
// A value that holds, then moves briskly to the next.
float mSpell(float t, float len, float go, float seed) {
  float x = t / len + seed * 10.0, i = floor(x), u = (x - i) * len;
  return mix(mHash(i + seed * 91.0), mHash(i + 1.0 + seed * 91.0), smoothstep(len - go, len, u)) * 2.0 - 1.0;
}
// A quick drive up and a slower fall.
float mDrive(float u) { u = fract(u); return u < 0.35 ? smoothstep(0.0, 0.35, u) : 1.0 - smoothstep(0.35, 1.0, u); }
float mClap(float u) { u = fract(u); return u < 0.12 ? 0.0 : u < 0.7 ? smoothstep(0.12, 0.7, u) : 1.0 - (u - 0.7) * (u - 0.7) / 0.09; }
// A hop over one beat: crouch, flight, landing. It starts and ends on the ground.
float mFlight(float u) { float x = clamp((fract(u) - 0.3) / 0.45, 0.0, 1.0); return 4.0 * x * (1.0 - x); }
float mCrouch(float u) { u = fract(u); return u < 0.3 ? sin(3.14159 * u / 0.3) : u > 0.75 ? 0.7 * sin(3.14159 * (u - 0.75) / 0.25) : 0.0; }
float mRate(float s) { return s < 0.5 ? 1.7 : s < 1.5 ? 2.0 : s < 2.5 ? 1.8 : s < 3.5 ? 2.6 : 1.6; }
// Swing of both arms and their stretch.
vec3 mArms(float s, float b, float amp, float v) {
  float p = mDrive(b);
  if (s > 1.5) return vec3(vec2(0.2 * sin(6.2832 * b) * amp + 0.1 * amp), 0.03 * p * amp);
  float u = fract(v * 7.31);
  vec2 odd = vec2(0.7 + 0.6 * u, 1.3 - 0.6 * u) * amp, bias = vec2(0.1, -0.06) * (fract(v * 3.7) - 0.3) * amp;
  if (s > 0.5) { float q = v < 0.5 ? mDrive(b + 0.5) : mDrive(b - 0.12); return vec3(vec2(0.18 * (1.0 - p), 0.18 * (1.0 - q)) * odd - 0.04 * amp + bias, (0.13 * p - 0.08) * amp); }
  if (v < 0.3) { float w = sin(3.1416 * b); return vec3(vec2(w, -w) * 0.16 * odd + 0.08 * amp + bias, 0.04 * amp); }
  if (v < 0.45) { float q = mDrive(b + 0.5); return vec3(vec2(p, q) * 0.22 * odd + bias, (0.12 * p - 0.06) * amp); }
  return vec3(vec2(p, mDrive(b - 0.08 - 0.15 * u)) * 0.2 * odd - 0.04 * amp + bias, (0.11 * p - 0.06) * amp);
}
`;

const BODY = /* glsl */ `
  float ph = tC.x, hot = tE.x, ez = hot * hot * (3.0 - 2.0 * hot);
  float mc = floor(tE.y + 0.5), d1 = floor(tG.z + 0.5), d2 = tH.z != 0.0 ? floor(tJ.w + 0.5) : 384.0;
  float act = mod(mc, 32.0), sty = mod(floor(mc / 32.0), 8.0), senior = mod(floor(mc / 256.0), 2.0);
  float rail = ez < 0.5 ? mod(floor(mc / 512.0), 2.0) : mod(floor(mc / 1024.0), 2.0);
  float rising = mod(floor(mc / 2048.0), 2.0), level = floor(mc / 4096.0) / 15.0;
  vec4 A = mAct[int(act)];
  float r1 = fract(ph * 7.13), r2 = fract(ph * 13.71), r3 = fract(ph * 29.37), r4 = fract(ph * 53.11);
  float mir0 = sign(tA.z);
  vec2 right = vec2(cos(tPos.w), -sin(tPos.w)), toEye2 = vec2(sin(tPos.w), cos(tPos.w));

  // Movement grows with distance so that it still reads from the chase camera.
  float dist = length(tEye.xz - tPos.xz);
  float far = smoothstep(8.0, 40.0, dist), g = mTune.x * mix(1.0, 2.0, far);
  float near = 1.0 - smoothstep(35.0, 50.0, dist);

  // Attention to the nearest kart, looked at a moment late.
  float attn = 0.0, side = 0.0, best = 0.0;
  for (int i = 0; i < 3; i++) {
    if (float(i) >= mTune.y) break;
    vec4 K = mKart[i];
    vec2 dk = K.xy - K.zw * 0.25 - tPos.xz;
    float pull = (1.0 - smoothstep(10.0, 80.0, length(dk))) * (i == 0 ? 1.5 : 1.0);
    if (pull > best) { best = pull; side = clamp(atan(dot(dk, right), max(dot(dk, toEye2), 0.5) + 4.0), -1.0, 1.0); }
  }
  attn = smoothstep(0.05, 0.6, best) * A.z;
  side *= attn * mir0;

  float tt = tTime.x * (0.8 + 0.4 * r1) * (1.0 - 0.2 * senior) + ph * 100.0;
  float shift = mSpell(tt, 2.6 + 2.4 * r2, 0.8, r1);
  float glance = mSpell(tt, 1.8 + 2.2 * r3, 0.35, r2);
  float fidget = mSpell(tt, 1.8 + 1.6 * r4, 0.5, r3);
  float loose = A.x * (1.0 - 0.7 * rail);

  float hipX = 0.04 * shift * loose, drop = 0.004 + 0.01 * abs(shift) + 0.003 * sin(tt * 1.7);
  float roll = (0.05 * shift + 0.025 * fidget) * loose - 0.04 * side * ez * loose;
  float lean = A.y + 0.02 * fidget + 0.05 * ez, hop = 0.0;
  float look = glance * 0.8 * (1.0 - attn) + side;
  if (A.w > 0.0) look = (r4 < 0.5 ? -1.0 : 1.0) * A.w * (0.7 + 0.3 * glance);
  float nod = 0.006 * max(0.0, mSpell(tt, 1.3, 0.3, r4));

  // Bursts of a few beats with short lulls.
  // Farther off, neighbours fall into step so that whole groups visibly surge.
  float along = dot(tPos.xz, vec2(0.11, 0.07));
  float b = tt * mRate(sty) + 0.4 * sin(tt * 0.7 + r2 * 6.0), bt = mDrive(b);
  float burst = 0.6 + 0.4 * smoothstep(-0.6, 0.2, mSpell(tt, 1.6, 0.4, fract(ph * 71.3)));
  burst = mix(burst, 0.75 + 0.45 * smoothstep(-0.5, 0.8, sin(tTime.x * 2.2 - along * 2.5)), far);
  // Body motion follows the pose weight, so nothing jumps when an act is requested.
  float amp = max(ez, level < 0.5 ? level : 0.0) * burst * tC.y;

  if (sty < 0.5) {
    if (r4 < 0.3) { float w = sin(3.1416 * b); roll += 0.07 * w * amp; hipX += 0.03 * w * amp; }
    float on = 0.0;
    if (senior < 0.5 && (r4 > 0.6 || tC.y > 1.4)) on = smoothstep(0.85, 1.0, hot) * smoothstep(-0.5, 0.1, mSpell(tt, 2.4, 0.6, r2)) * min(1.0, amp);
    hop = 0.07 * mFlight(b) * on;
    drop += 0.07 * mCrouch(b) * on + 0.05 * (1.0 - bt) * (amp - on);
    lean -= 0.05 * bt * amp; nod -= 0.006 * bt * amp;
  } else if (sty < 1.5) { drop += 0.045 * (1.0 - bt) * amp; lean += 0.05 * (1.0 - bt) * amp; roll += 0.03 * bt * amp; }
  else if (sty < 2.5) { roll += 0.045 * sin(6.2832 * b) * amp; drop += 0.02 * (1.0 - bt) * amp; }
  else if (sty < 3.5) { float o = mClap(b); drop += 0.015 * (1.0 - o) * amp; nod += 0.008 * (1.0 - o) * amp; roll += 0.02 * sin(3.1416 * b) * amp; }
  else { float k = sty < 4.5 ? 0.4 : 1.0; drop += 0.025 * (1.0 - bt) * amp * k; roll += 0.03 * sin(3.1416 * b) * amp; nod += 0.01 * bt * amp; }
  float surge = sin(tTime.x * 7.0 - along * 3.0 + r2) * far * amp;
  roll += 0.03 * surge; drop += 0.02 * (0.5 + 0.5 * surge) * far * amp;
  // A short dip before rising.
  float prep = rising * sin(3.14159 * clamp(hot / 0.45, 0.0, 1.0));
  drop += 0.05 * prep + 0.02 * sin(3.14159 * hot);
  lean += 0.05 * prep;

  if (seated > 0.5) { hipX = 0.0; drop *= 0.6 + 0.4 * far; hop = 0.0; roll *= 0.8 + 0.2 * far; lean *= 1.4; }
  if (rail > 0.5) { drop *= 0.3; hop = 0.0; lean *= 0.3; }
  hipX *= g; drop = min(drop * g, 0.14); roll = clamp(roll * g, -0.16, 0.16); hop = min(hop * g, 0.15);

  // Legs swing from planted feet and give at the knee; everything above moves as one piece.
  vec3 p = vec3(q, depth);
  float hip = seated > 0.5 ? 0.52 : tD.y * 0.66;
  vec2 H = vec2(tD.x * 0.5, hip), off = vec2(hipX, -drop);
  float low = clamp(q.y / hip, 0.0, 1.0);
  float up = clamp((q.y - hip) / max(0.3, tD.y - hip), 0.0, 1.0);
  if (q.y > hip) {
    vec2 d = q - H;
    p.xy = H + off + tRot(d, roll);
    p.z += d.y * lean * 1.6 * mTune.x;
  } else {
    p.xy += off * low;
    if (seated < 0.5) p.z += sin(low * 3.14159) * drop * 1.5;
  }
  p.xy += tE.zw * (seated > 0.5 ? up * up * (3.0 - 2.0 * up) : smoothstep(0.3, tD.y, q.y));
  p.y += hop;

  // Limbs of this image and of the one it blends into.
  float f1 = mod(d1, 16.0) / 15.0, s1 = mod(floor(d1 / 16.0), 2.0), h1 = mod(floor(d1 / 32.0), 2.0), y1 = mod(floor(d1 / 64.0), 8.0);
  float g1 = mod(d2, 16.0) / 15.0, s2 = mod(floor(d2 / 16.0), 2.0), h2 = mod(floor(d2 / 32.0), 2.0), y2 = mod(floor(d2 / 64.0), 8.0);
  vec3 arms = mArms(sty < 2.5 ? sty : (y1 < 2.5 ? y1 : y2), b, amp, r4);
  float ga = min(g, 1.8); arms.xy += 0.06 * surge;
  float k1 = (s1 > 0.5 ? 1.0 : 0.5 + 0.5 * f1) * ga, k2 = (s2 > 0.5 ? 1.0 : 0.5 + 0.5 * g1) * ga;
  // Arms come up from out and below, and sink the same way.
  float away1 = mix(ez, 1.0 - ez, h1), away2 = mix(ez, 1.0 - ez, h2);
  vec2 sw1 = clamp((arms.xy + 0.4 * away1 + 0.06 * s1 * amp) * k1, -0.3, 0.55);
  float sw2 = clamp((arms.x + 0.4 * away2 + 0.06 * s2 * amp) * k2, -0.3, 0.55);
  float len = (arms.z - 0.15 * (y1 < 2.5 ? away1 : away2)) * min(g, 1.4);
  if (dist > 130.0) { sw1 = vec2(0.0); sw2 = 0.0; len = 0.0; }

  vec3 hand = vec3(0.0);
  if (y1 > 2.5 && y1 < 3.5) { float o = mClap(b), k = max(amp, 0.3) * ga; hand = vec3(0.012 * o, 0.03 * o, (o - 0.4) * 0.4) * k; }
  else if (y1 > 3.5 && y1 < 4.5) hand.xy = vec2(0.03 * side + 0.008 * sin(tt * 1.1), 0.025 * attn - 0.02 * (1.0 - attn) * (0.5 + 0.5 * fidget)) * ga;
  else if (y1 > 4.5 && y1 < 5.5) { float w = mDrive(tt * 1.6) * (act > 13.5 && act < 14.5 ? 1.0 : smoothstep(0.0, 0.5, glance)); hand.xy = vec2(0.015, 0.04) * w * ga; }
  hand *= near;
  vM0 = vec4(len, hand.y, hand.z, nod * mTune.x * near);
  vM1 = vec4(s1, floor(d1 / 512.0) * 0.01, s2, floor(d2 / 512.0) * 0.01);
  float headX = clamp(look, -1.0, 1.0) * 0.024 * mTune.x * near;
`;

const WARP = /* glsl */ `
vec2 mWarp(vec2 p, vec2 sh, float crown, float flags, vec2 swing, float side) {
  if (flags < 0.5 || p.y < sh.y - 0.05) return p;
  if (side > 0.5) {
    // In profile the arm crosses the face, so only the part clear of the head moves.
    float w = max(smoothstep(crown + 0.01, crown + 0.2, p.y), smoothstep(0.17, 0.32, p.x - sh.x) * smoothstep(0.05, 0.25, p.y - sh.y));
    if (w <= 0.0) return p;
    vec2 piv = vec2(sh.x + 0.06, mix(sh.y, crown, 0.4));
    vec2 s = piv + tRot(p - piv, swing.x * 1.6);
    s = piv + (s - piv) / (1.0 + vM0.x * 1.8);
    return mix(p, s, w);
  }
  vec2 off = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    if ((i == 0 ? mod(flags, 2.0) : step(1.5, flags)) < 0.5) continue;
    float sg = i == 0 ? -1.0 : 1.0, dx = (p.x - sh.x) * sg;
    float w = max(smoothstep(0.1, 0.26, dx), smoothstep(0.0, 0.14, p.y - crown) * smoothstep(-0.12, 0.06, dx));
    w *= smoothstep(-0.04, 0.18, p.y - sh.y);
    if (w <= 0.0) continue;
    vec2 piv = sh + vec2(sg * 0.15, 0.0);
    vec2 s = tRot(p - piv, (i == 0 ? swing.x : swing.y) * sg) / (1.0 + vM0.x);
    off += (piv + s - p) * w;
  }
  return p + off;
}
vec2 tSrc() {
  float packed_ = floor(vT7.z + 0.5), code = mod(packed_, 16.0);
  vec2 p = mWarp(vT3.xy, vT5.xy, vT3.z - vM1.y, mod(floor(packed_ / 32.0), 4.0), vT5.zw, vM1.x);
  vec2 d = p - vT8.xy;
  float dd = dot(d, d);
  if (dd < 0.0484 && (vT8.z != 0.0 || vM0.y != 0.0)) {
    float w = 1.0 - smoothstep(0.05, 0.22, sqrt(dd));
    d -= vec2(vT8.z, vM0.y) * w;
    d.x /= 1.0 + vM0.z * w;
    p = vT8.xy + d;
  }
  // The head turns about the neck: the face slides across the skull while the outline mostly stays.
  if (vT8.w != 0.0) {
    vec2 h = p - vec2(vT5.x, vT5.y + 0.06);
    float hd = smoothstep(0.0, 0.08, h.y) * (1.0 - smoothstep(0.11, 0.18, abs(h.x))) * (1.0 - smoothstep(vT3.z, vT3.z + 0.06, p.y));
    p.x -= vT8.w * hd * (0.5 + 0.5 * max(0.0, 1.0 - h.x * h.x / 0.014));
    p.y += vM0.w * hd;
  }
  return p;
}
`;

/** Swaps r2's own motion for this one. The instance layout stays the same; swing, energy and head channels carry inputs. */
export function withMotion(vert: string, fpars: string, dpars: string, fmain: string) {
  const need = (s: string, a: string | RegExp, b: string) => { const r = s.replace(a, () => b); if (r === s) throw new Error('motion hook missing: ' + a); return r; };
  let v = need(vert, 'void trialPose() {', PARS + 'void trialPose() {');
  v = need(v, '0.12 : 0.03;', '0.24 : 0.04;');
  v = need(v, 'box.zw + vec2(margin, 0.06)', 'box.zw + vec2(margin, margin * 0.6)');
  v = need(v, /float ph = tC\.x[\s\S]*?vec3 p = vec3\(q, depth\);[\s\S]*?(?=float sc = abs)/, BODY + '  ');
  v = need(v, 'vT5 = vec4(tD.xy, tE.xy);', 'vT5 = vec4(tD.xy, sw1); vT11.w = sw2;');
  v = need(v, /float hm = [^\n]*\n\s*vT8 = vec4\(tG\.xy, hm, tG\.z\);/, 'vT8 = vec4(tG.xy, hand.x, headX);');
  const f = (s: string) => need(s, /vec2 tSrc\(\) \{[\s\S]*?\n\}\n/, WARP).replace('uniform sampler2D tAlbedo;', VARY + 'uniform sampler2D tAlbedo;');
  return { vert: v, fpars: f(fpars), dpars: f(dpars), fmain: need(fmain, 'tWarp(p, vT11.xy, vT11.z, floor(vT9.w + 0.5), vec2(vT11.w))', 'mWarp(p, vT11.xy, vT11.z - vM1.w, floor(vT9.w + 0.5), vec2(vT11.w), vM1.z)') };
}
