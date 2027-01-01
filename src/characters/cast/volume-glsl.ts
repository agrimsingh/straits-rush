/** GLSL for closed-volume spectators. Varyings vT1..vT4 match the relief shader so its lighting applies unchanged. */

const VARY = /* glsl */ `
varying vec4 vT1; // view cos, sin, 1, sky visibility
varying vec4 vT2; // zone rgb, indoor
varying vec4 vT3; // 0, height, crown, occlusion
varying vec4 vT4; // recolour rgb, brightness
varying vec4 vC0; // uv, dither lo, hi
varying vec4 vC1; // normal, baked occlusion
varying vec4 vC2; // shirt base colour, pose blend
varying vec2 vC3; // body cos, sin
`;

export const SLOTS = 20;

export const VVERT = VARY + /* glsl */ `
attribute vec4 cPos;  // xyz metres, signed arm weight
attribute vec4 cNrm;  // normal, baked occlusion
attribute vec3 cUv;   // uv, slot
uniform vec4 cA[${SLOTS}]; // xyz, facing angle
uniform vec4 cB[${SLOTS}]; // scale, phase, energy, code
uniform vec4 cC[${SLOTS}]; // occlusion, zone, dither lo, hi
uniform vec4 cD[${SLOTS}]; // shoulder half width, height, depth, crown
uniform vec4 cE[${SLOTS}]; // swing left, right, upper body shift y, pose blend
uniform vec4 cF[${SLOTS}]; // recolour, brightness
uniform vec4 cG[${SLOTS}]; // shirt base, head turn
uniform vec4 tTime;
uniform vec4 tEye;
uniform vec4 tZoneA[16];
uniform vec4 tZoneB[16];
vec3 gP; vec3 gN;
vec2 cRot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }

void volumePose() {
  int i = int(cUv.z + 0.5);
  vec4 A = cA[i], B = cB[i], C = cC[i], D = cD[i], E = cE[i], G = cG[i];
  vec3 p = cPos.xyz, n = cNrm.xyz;
  float h = p.y, ph = B.y, en = B.z, code = B.w;
  float t = tTime.x * (0.85 + 0.3 * fract(ph * 7.13)) + ph * 40.0;
  float w = abs(cPos.w), sg = cPos.w < 0.0 ? -1.0 : 1.0;

  // Arms turn about their shoulders.
  float sw = (sg < 0.0 ? E.x : E.y) * w;
  vec3 piv = vec3(D.x * sg, D.y, D.z);
  p.xy = piv.xy + cRot(p.xy - piv.xy, -sg * sw);
  n.xy = cRot(n.xy, -sg * sw);
  if (code > 2.5 && code < 3.5) p.x += sg * w * w * 0.025 * sin(t * 15.0) * (0.4 + 0.6 * en);
  else if (code > 3.5 && code < 4.5) { p.x += w * 0.012 * sin(t * 1.3); p.y += w * 0.006 * sin(t * 2.1); }
  else if (code > 7.5) p.z += w * 0.01 * sin(t * 1.1 + sg);

  // The head leads toward what the person watches.
  float hd = smoothstep(D.y + 0.05, D.y + 0.16, h) * (1.0 - w) * (1.0 - smoothstep(0.12, 0.2, abs(p.x)));
  vec2 hc = vec2(0.0, D.z);
  p.xz = hc + cRot(p.xz - hc, -G.w * hd);
  n.xz = cRot(n.xz, -G.w * hd);

  float hip = 0.92;
  float up = clamp((h - hip) / max(0.3, D.y - hip), 0.0, 1.0);
  up = up * up * (3.0 - 2.0 * up);
  float low = clamp(h / hip, 0.0, 1.0);
  float lively = code < 3.5 ? 1.0 : 0.3;
  float pinned = (code > 5.5 && code < 7.5) ? 0.4 : 1.0;
  float sway = sin(t * 0.8) * 0.6 + sin(t * 1.9 + 2.0) * 0.4;
  p.x += (0.014 + 0.03 * en * lively) * sway * (low * 0.5 + up * 0.7) * pinned;
  p.x += 0.02 * en * lively * sin(t * 3.75) * up;
  float hop = max(0.0, sin(t * 7.5)) * en * (code < 2.5 ? 1.0 : code < 3.5 ? 0.4 : 0.08);
  p.y += low * 0.035 * hop;
  p.y += E.z * smoothstep(0.3, D.y, h);
  p.z += up * (0.006 * sin(t * 1.6) + 0.025 * en * lively * sin(t * 3.75 + 1.0));

  p *= B.x;
  float c = cos(A.w), s = sin(A.w);
  gP = A.xyz + vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  gN = normalize(vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c));
  int z = int(C.y + 0.5);
  // The key light of the shared lighting leans toward the viewer.
  vec2 e = normalize(tEye.xz - A.xz + vec2(1e-4));
  vT1 = vec4(e.y, e.x, 1.0, tZoneB[z].x);
  vT2 = tZoneA[z];
  vT3 = vec4(0.0, h, D.w, C.x);
  vT4 = cF[i];
  vC0 = vec4(cUv.xy, C.zw);
  vC1 = vec4(gN, cNrm.w);
  vC2 = vec4(G.rgb, E.w);
  vC3 = vec2(c, s);
}
`;

export const VPARS = VARY + /* glsl */ `
uniform sampler2D cTex;
uniform sampler2D cDetail;
uniform vec4 tTune;
vec3 tN; float tAO; float tSkin;
`;

export const VMAIN = /* glsl */ `
{
  float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (dn < vC0.z || dn >= vC0.w) discard;
  // Pose change travels up the body: positive for the arriving pose, negative for the leaving one.
  if (vC2.w != 0.0) {
    float k = clamp((abs(vC2.w) * 1.5 - 0.5 * clamp(vT3.y / 2.1, 0.0, 1.0) - 0.5) * 2.5 + 0.5, 0.0, 1.0);
    float d2 = fract(dn * 7.31 + 0.37);
    if (vC2.w > 0.0 ? d2 >= k : d2 < k) discard;
  }
  vec2 gx = dFdx(vC0.xy) * 0.7, gy = dFdy(vC0.xy) * 0.7;
  vec3 alb = textureGrad(cTex, vC0.xy, gx, gy).rgb;
  vec4 dt = textureGrad(cDetail, vC0.xy, gx, gy);
  tSkin = smoothstep(0.02, 0.08, alb.r - alb.b) * step(alb.b, alb.g) * step(alb.g, alb.r) * (1.0 - smoothstep(0.55, 0.8, (alb.r - alb.g) / max(alb.r, 1e-3))) * (1.0 - dt.a);
  float tLum = dot(alb, vec3(0.2126, 0.7152, 0.0722));
  if (vT4.r + vT4.g + vT4.b > 0.001 && dt.a > 0.01) {
    vec3 base = vC2.rgb;
    float bLum = max(dot(base, vec3(0.2126, 0.7152, 0.0722)), 0.004);
    vec3 c1 = alb / (alb.r + alb.g + alb.b + 0.03), c0 = base / (base.r + base.g + base.b + 0.03);
    float fit = 1.0 - smoothstep(0.07, 0.14, length(c1 - c0));
    fit *= 1.0 - smoothstep(0.9, 1.5, abs(log((tLum + 0.01) / (bLum + 0.01))));
    alb = mix(alb, min(vT4.rgb * tLum, vec3(0.9)), smoothstep(0.15, 0.6, dt.a) * fit);
  }
  alb *= vT4.w * tTune.x;
  if (tTune.y > 0.5) alb = vec3(0.3);
  diffuseColor.rgb = alb;
  vec3 o = (dt.rgb - 0.5) * 1.2 * 1.3;
  tN = normalize(normalize(vC1.xyz) + vec3(o.x * vC3.x + o.z * vC3.y, o.y, -o.x * vC3.y + o.z * vC3.x));
  tAO = mix(1.0, mix(0.4, 1.0, smoothstep(0.15, vT3.z * 0.95, vT3.y)), vT3.w);
  tAO *= mix(0.75, 1.0, smoothstep(0.0, 0.5, vT3.y)) * vC1.w;
}
`;
