/** Shader for fitted diners: every body of one level in one draw, moved in the vertex stage and lit like the other photographed people. */
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../render/lighting/shared';
import { FLIGHT, FNORMAL, FPOST } from '../../trial/r2/shader';
import { VSHADOW } from '../../trial/shader';
import { LAMP_PARS, LAMP_PASS, LAMP_RAW, LAMP_VERT, lampGrade } from '../dinelamp/shader';

const VARY = /* glsl */ `
varying vec4 vT1; // view cos, sin, 1, sky visibility
varying vec4 vT2; // zone rgb, indoor
varying vec4 vT3; // 0, height, crown, occlusion
varying vec4 vD0; // uv, fade, brightness
varying vec4 vD1; // normal, baked occlusion
varying vec4 vD2; // shirt tint, material
varying float vD3; // 1 on tailored bodies
`;

const VERT = VARY + /* glsl */ `
attribute vec4 dA; // xyz, facing
attribute vec4 dB; // scale, first index, triangles, body
attribute vec4 dC; // phase, lift, head turn, fade
attribute vec4 dD; // zone, occlusion, motion + brightness, table shift
attribute vec4 dE; // dish in body space, directed pause
attribute vec4 dF; // shirt tint, girth
attribute vec4 dG; // directed: twist, lean, nod, gather
attribute vec4 dH; // directed: lift, sweep, stir, pose of the hand
attribute vec4 dI; // directed: target of the hand, hold
uniform highp sampler2D dVerts;
uniform highp sampler2D dIndex;
uniform highp sampler2D dRig;
uniform float dTime;
uniform vec4 dZoneA[16];
uniform vec4 dZoneB[16];
vec3 gP; vec3 gN;

vec4 dV(int i) { return texelFetch(dVerts, ivec2(i & 1023, i >> 10), 0); }
vec4 dR(int i, int k) { return texelFetch(dRig, ivec2(i, k), 0); }
vec2 dRot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
float dEase(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
float dSeg(float u, float a, float b) { return dEase((u - a) / (b - a)); }
// A slow cycle that rests at both ends.
float dBeat(float t) { return dEase(sin(t) * 1.3 + 0.5); }
float dHash(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
// Frame of a bone: z along it, y toward up.
mat3 dFrame(vec3 a, vec3 up) { vec3 x = normalize(cross(up, a)); return mat3(x, cross(a, x), a); }

void dinePose() {
  int id = min(gl_VertexID, int(dB.z) * 3 - 1) + int(dB.y);
  int v = int(texelFetch(dIndex, ivec2(id & 1023, id >> 10), 0).r) * 4;
  vec4 P = dV(v), N = dV(v + 1), W = dV(v + 2), Q = dV(v + 3);
  int k = int(dB.w), bone = int(Q.y + 0.5);
  vec3 p = P.xyz, n = N.xyz;
  float h = p.y, crown = 1.3;
  vD3 = 0.0;
  if (k < 0) {
    // Tableware.
    h = 0.95 + p.y; p *= dB.x;
  } else {
  vec4 neck = dR(0, k), hip = dR(1, k), r2 = dR(2, k), r3 = dR(3, k);
  vec3 e0 = r2.xyz, e1 = r3.xyz;
  float act = neck.w, ph = dC.x, amp = floor(dD.z) / 100.0;
  float t = dTime * (0.85 + 0.3 * fract(ph * 7.13)) + ph * 60.0;
  crown = hip.w; vD3 = dR(4, k).w;

  // lift of the leading forearm, its sweep, nod, lean, turn of the head, stir of the other hand, twist of the trunk
  float lift = 0.0, sweep = 0.0, nod = 0.0, lean = 0.0, look = 0.0, stir = 0.0, twist = 0.0;
  float glance = dBeat(t * 0.45) - dBeat(t * 0.29 + 2.0);
  bool moves = r2.w > 0.0;
  float raise = 0.0, gather = 0.0, carry = 0.0, hold = 0.0, chew = 0.0, cyc = 0.0, u = 0.0;
  if (moves) {
    bool sip = act > 1.5 && act < 2.5;
    float per = sip ? 6.5 : 3.8 + 1.6 * fract(ph * 3.71);
    cyc = floor(t / per); u = fract(t / per);
    float idle = sip ? 0.3 : 0.14, seed = ph * 91.0;
    float rest = step(dHash(cyc + seed), idle), go = 1.0 - rest;
    if (sip) {
      raise = (dSeg(u, 0.1, 0.3) - dSeg(u, 0.55, 0.75)) * go;
      hold = (dSeg(u, 0.28, 0.38) - dSeg(u, 0.5, 0.58)) * go;
      nod = -0.16 * hold + 0.08 * (dSeg(u, 0.0, 0.1) - dSeg(u, 0.1, 0.25)) * go;
      lean = 0.06 * raise; look = 0.45 * glance * (1.0 - raise);
      stir = 0.1 * sin(t * 2.0) * (1.0 - raise);
    } else {
      gather = (1.0 - dSeg(u, 0.24, 0.32)) * dSeg(u, 0.04, 0.12) * go;
      raise = (dSeg(u, 0.28, 0.52) - dSeg(u, 0.6, 0.84)) * go;
      carry = dSeg(u, 0.22, 0.28) * (1.0 - dSeg(u, 0.54, 0.58)) * go;
      // Every cycle starts and ends chewing, so nothing jumps between cycles.
      chew = max(1.0 - dSeg(u, 0.0, 0.14) + dSeg(u, 0.56, 0.72), rest);
      float dip = dSeg(u, 0.2, 0.5) - dSeg(u, 0.6, 0.9);
      dip *= go;
      // The head goes down to meet the food, then comes up to chew.
      nod = 0.16 - 0.04 * dip - 0.16 * chew + 0.035 * sin(t * 9.0) * chew;
      lean = 0.03 + 0.09 * dip - 0.07 * chew;
      look = 0.5 * glance * chew * chew;
      twist = 0.12 * glance * chew;
      stir = 0.12 * dip;
      hold = dBeat(t * 0.5);
    }
    raise *= min(amp, 1.0);
    // A directed pause settles into the resting state of the cycle.
    float pz = dE.w;
    if (pz > 0.0) {
      raise *= 1.0 - pz; gather *= 1.0 - pz; carry *= step(pz, 0.5);
      if (sip) { hold *= 1.0 - pz; nod *= 1.0 - pz; lean *= 1.0 - pz; }
      else { chew = mix(chew, 1.0, pz); nod = mix(nod, 0.02 * sin(t * 9.0), pz); lean = mix(lean, -0.04, pz); }
    }
  } else if (act < 3.5) {     // chat
    float g = dBeat(t * 0.7);
    lift = 0.3 * sin(t * 4.5) * g - 0.15 * (1.0 - g); sweep = 0.35 * sin(t * 2.9) * g; nod = 0.1 * sin(t * 3.4) * (1.0 - g); look = 0.5 * glance; lean = 0.08 * sin(t * 0.6); twist = 0.1 * glance;
    stir = 0.15 * sin(t * 3.3 + 1.0) * g;
  } else if (act < 4.5) {     // phone
    float b = dEase((sin(t * 0.6) - 0.4) * 2.5);
    nod = 0.1 - 0.3 * b; look = 0.55 * glance * b; lift = 0.05 * sin(t * 6.0); stir = 0.05 * sin(t * 6.0); lean = 0.05 - 0.08 * b;
  } else if (act < 5.5) {     // chin on hand
    nod = 0.07 * sin(t * 2.6) * dBeat(t * 0.6); look = 0.2 * glance; stir = 0.15 * sin(t * 2.1);
  } else {                    // folded arms or rest
    look = 0.55 * glance; lean = 0.07 * sin(t * 0.6); nod = 0.1 * sin(t * 3.0) * dBeat(t * 0.5); twist = 0.12 * glance;
  }
  look = look * amp + dC.z;
  // Each person sits their own way.
  float tailored = dR(4, k).w, own = fract(ph * 13.37) - 0.5, own2 = fract(ph * 29.71) - 0.5;
  float ln = (lean + 0.015 * sin(t * 1.7)) * amp + 0.14 * own * tailored + dG.y, tw = twist * amp + 0.2 * own2 * tailored - dG.x, hp = nod * amp - 0.08 * own * tailored + dG.z;
  float led = dI.w, up2 = min(fract(dH.w * 0.5) * 2.0, 1.0);
  if (led > 0.0) { gather = mix(gather, dG.w, led); carry = led > 0.5 ? step(2.0, dH.w) : carry; hold *= 1.0 - led; }

  if (bone == 0) {
    // Forearms turn about the elbows. Positive lift raises the hand.
    float a0 = -(lift * amp + dH.x) * W.y, a1 = -(stir * amp + dH.z) * W.z;
    p.yz = e0.yz + dRot(p.yz - e0.yz, a0); n.yz = dRot(n.yz, a0);
    p.xz = e0.xz + dRot(p.xz - e0.xz, (sweep * amp - dH.y) * W.y);
    p.yz = e1.yz + dRot(p.yz - e1.yz, a1); n.yz = dRot(n.yz, a1);
    float hy = -look * W.x;
    p.xz = neck.xz + dRot(p.xz - neck.xz, hy); n.xz = dRot(n.xz, hy);
    p.yz = neck.yz + dRot(p.yz - neck.yz, hp * W.x); n.yz = dRot(n.yz, hp * W.x);
    // Girth varies the trunk.
    float gw = smoothstep(hip.y, hip.y + 0.15, h) * (1.0 - smoothstep(0.12, 0.25, P.z - hip.z) * (1.0 - W.w)) * (1.0 - smoothstep(neck.y - 0.12, neck.y, h)) * (1.0 - max(W.y, W.z));
    p.x *= 1.0 + dF.w * gw; p.z += dF.w * gw * (p.z - hip.z - 0.02) * 0.8;
    // Trunk leans from the hips and breathes; hands on the table stay nearer it.
    float up = W.w * (1.0 - 0.7 * max(W.y, W.z));
    p.xz = hip.xz + dRot(p.xz - hip.xz, tw * up); n.xz = dRot(n.xz, tw * up);
    p.yz = hip.yz + dRot(p.yz - hip.yz, ln * up); n.yz = dRot(n.yz, ln * up);
    p.x += 0.015 * sin(t * 0.6) * up * amp;
    // Forearms settle onto the table in front.
    float onT = act > 6.5 && act < 8.5 ? 0.0 : smoothstep(0.1, 0.3, P.z) * smoothstep(0.64, 0.75, h) * (1.0 - smoothstep(0.86, 1.0, h)) * (1.0 - W.x);
    p.y += dD.w * onT;
  } else {
    vec3 mouth = dR(4, k).xyz; vec4 s0 = dR(5, k), s1 = dR(6, k);
    float L1 = r2.w, L2 = r3.w, R = s0.w;
    bool other = bone >= 4 && bone <= 6;
    float g = other ? 1.0 : -1.0;
    // Where the mouth and shoulder are now.
    mouth.xz = neck.xz + dRot(mouth.xz - neck.xz, -look);
    mouth.yz = neck.yz + dRot(mouth.yz - neck.yz, hp);
    mouth.xz = hip.xz + dRot(mouth.xz - hip.xz, tw); mouth.yz = hip.yz + dRot(mouth.yz - hip.yz, ln);
    vec3 S = other ? s1.xyz : s0.xyz;
    S.x *= 1.0 + dF.w * 0.8;
    S.xz = hip.xz + dRot(S.xz - hip.xz, tw); S.yz = hip.yz + dRot(S.yz - hip.yz, ln);
    S.x += 0.015 * sin(t * 0.6) * amp;
    vec3 dish = dE.xyz;
    bool bowl = act > 8.5, sip = act > 1.5 && act < 2.5;
    // A held bowl rises toward the chin for each mouthful.
    float near = bowl ? clamp(0.3 + 0.7 * max(raise, 0.4 * hold), 0.0, 1.0) * (1.0 - 0.8 * dE.w) : 0.0;
    vec3 bc = mix(vec3(0.04, dish.y - 0.03, min(dish.z, 0.42)), mouth + vec3(0.03, -0.2, 0.15), near);
    vec3 T; mat3 H;
    float arc = sin(3.14159 * raise);
    if (other) {
      H = dFrame(normalize(vec3(-0.35, 0.0, 1.0)), vec3(0.0, 1.0, 0.0));
      T = bc - H * vec3(-0.06, 0.0, 0.07);
    } else if (sip) {
      float tilt = 0.75 * hold;
      vec3 f = normalize(vec3(0.45, 0.0, 1.0));
      H = dFrame(f * cos(tilt) + vec3(0.0, sin(tilt), 0.0), vec3(0.0, 1.0, 0.0));
      vec3 low = vec3(-0.13, dish.y + 0.06, min(dish.z, 0.42) - 0.04);
      vec3 high = mouth + vec3(0.0, -0.005, 0.015) - H * vec3(0.045, 0.06, 0.02);
      T = mix(mix(low, high, raise) + vec3(0.0, 0.03, 0.03) * arc, dI.xyz, led);
    } else {
      float j = ph * 40.0 + t * 0.4;
      vec3 src = bowl ? bc + vec3(0.0, 0.075, 0.0) : dish;
      float w = t * 6.0;
      vec3 low = src + vec3(cos(j) * 0.03, 0.0, sin(j) * 0.03) + gather * vec3(0.03 * sin(w), 0.025 * abs(sin(w * 0.7)), 0.025 * cos(w * 1.3));
      low += vec3(-0.02, 0.04, -0.07) * chew * (1.0 - gather);
      vec3 dl = normalize(vec3(0.55, -0.6, 0.58)), dm = normalize(vec3(0.9, 0.3, 0.15)), dh = normalize(vec3(0.68, 0.55, -0.48));
      vec3 high = mouth + vec3(0.0, -0.015, 0.03) + 0.012 * vec3(0.0, sin(t * 14.0), 0.0);
      raise = mix(raise, up2, led);
      vec3 dir = normalize(raise < 0.5 ? mix(dl, dm, raise * 2.0) : mix(dm, dh, raise * 2.0 - 1.0));
      vec3 tip = mix(mix(low, high, raise) + vec3(0.0, 0.03, 0.0) * arc, dI.xyz + gather * vec3(0.03 * sin(w), 0.025 * abs(sin(w * 0.7)), 0.025 * cos(w * 1.3)), led);
      H = dFrame(dir, vec3(0.0, 1.0, 0.0));
      T = tip - dir * R;
    }
    // Two-bone reach from the shoulder, the elbow out to the side.
    vec3 d = T - S; float L = length(d); vec3 a = d / max(L, 1e-4);
    L = clamp(L, 0.1, (L1 + L2) * 0.97); T = S + a * L;
    float x = (L1 * L1 - L2 * L2 + L * L) / (2.0 * L), y = sqrt(max(L1 * L1 - x * x, 0.0));
    float o = other ? 0.0 : raise * (bowl ? 0.5 : 1.0);
    vec3 pole = vec3(g * (0.55 + 0.45 * o), -1.0 + 0.3 * o, -0.1);
    pole = normalize(pole - a * dot(pole, a));
    vec3 E = S + a * x + pole * y;
    E.y = mix(E.y, max(E.y, min(dE.y - 0.01, S.y - 0.12)), smoothstep(0.15, 0.3, E.z));
    vec3 ref = vec3(0.0, 0.3, 1.0);
    int seg = bone == 7 ? 3 : other ? bone - 3 : bone;
    mat3 F = seg == 1 ? dFrame(normalize(E - S), ref) : seg == 2 ? dFrame(normalize(T - E), vec3(0.0, 1.0, -0.3)) : H;
    vec3 O = seg == 1 ? S : seg == 2 ? E : T;
    if (bone == 7) p = mix(vec3(0.0, 0.0, R - 0.01), p, carry);
    p = O + F * p; n = F * n;
    h = p.y;
  }
  p *= dB.x;
  // Sit on higher seats with the feet kept near the floor.
  p.y += dC.y * clamp(h / 0.45, 0.0, 1.0);
  }
  float c = cos(dA.w), s = sin(dA.w);
  gP = dA.xyz + vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  gN = normalize(vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c));
  int z = int(dD.x);
  vec2 e = normalize(cameraPosition.xz - dA.xz + vec2(1e-4));
  vT1 = vec4(e.y, e.x, 1.0, dZoneB[z].x);
  vT2 = dZoneA[z];
  vT3 = vec4(0.0, h, crown, dD.y);
  vD0 = vec4(P.w, Q.x, dC.w, fract(dD.z) * 2.0);
  vD1 = vec4(gN, N.w);
  vD2 = vec4(mix(vec3(1.0), dF.rgb, Q.z), Q.w);
}
`;

const PARS = VARY + /* glsl */ `
uniform sampler2D dTex;
uniform vec4 tTune;
uniform vec4 dLook;  // contrast, saturation, lamp fill, radiance of display white
uniform vec4 dLook2; // shaping, key, occlusion, 0
uniform vec4 dLook3; // sheen, relief, softness, 0
float dHair; float dNear; float dLum;
vec3 tN; float tAO; float tSkin; float tDepth = 0.0;
`;

const MAIN = /* glsl */ `
{
  if (vD0.z < 0.99 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= vD0.z) discard;
  vec2 gx = dFdx(vD0.xy) * 0.75, gy = dFdy(vD0.xy) * 0.75;
  vec3 alb = min(textureGrad(dTex, vD0.xy, gx, gy).rgb * vD2.rgb, vec3(0.9));
  tSkin = smoothstep(0.02, 0.08, alb.r - alb.b) * step(alb.b, alb.g) * step(alb.g, alb.r) * (1.0 - smoothstep(0.55, 0.8, (alb.r - alb.g) / max(alb.r, 1e-3)));
  dNear = vD3 * (1.0 - smoothstep(6.0, 14.0, length(vViewPosition)));
  dHair = clamp(-vD2.w, 0.0, 1.0);
  tSkin = mix(tSkin, clamp(vD2.w, 0.0, 1.0), vD3);
  dLum = dot(alb, vec3(0.2126, 0.7152, 0.0722));
  // Dark cloth keeps some tone.
  alb += vec3(0.016) * (1.0 - smoothstep(0.0, 0.1, dot(alb, vec3(0.2126, 0.7152, 0.0722))));
  diffuseColor.rgb = tTune.y > 0.5 ? vec3(0.3) : alb * vD0.w;
  tN = normalize(vD1.xyz);
  // Folds and strands in the texture tilt the normal.
  vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
  float dh = sqrt(dLum), hx = dFdx(dh), hy = dFdy(dh);
  if (dNear > 0.0) {
    vec3 vn = normalize((viewMatrix * vec4(tN, 0.0)).xyz);
    vec3 r1 = cross(dpy, vn), r2 = cross(vn, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (hx * r1 + hy * r2);
    float amt = 0.008 * dLook3.y * dNear * mix(1.0, 0.2, tSkin);
    vec3 bn = normalize(abs(det) * vn - amt * grad + 1e-12);
    tN = normalize(mix(tN, (vec4(bn, 0.0) * viewMatrix).xyz, 0.8));
  }
  tAO = mix(1.0, mix(0.5, 1.0, smoothstep(0.1, 1.0, vT3.y)), vT3.w) * mix(1.0, vD1.w, dLook2.z);
}
`;

const GRADE = /* glsl */ `
{
  vec3 o = outgoingLight * tTune.x / dLook.w;
  vec3 L = normalize(vec3(vT1.x * 0.5 + vT1.y * 0.35, 0.85, -vT1.y * 0.5 + vT1.x * 0.35));
  float soft = tSkin * vD3 * dLook3.z;
  float k = mix(1.0, 0.25 + 1.1 * clamp(dot(tN, L) * 0.7 + 0.3, 0.0, 1.0), dLook2.x * (1.0 - 0.2 * soft)) * mix(0.3, 1.0, smoothstep(0.3, 1.1, vT3.y));
  o *= mix(1.0, 0.55 + 0.75 * clamp(dot(tN, L) * 0.6 + 0.45, 0.0, 1.0), dLook2.y * (1.0 - 0.15 * soft));
  if (vD3 > 0.5) {
    vec3 V = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz);
    vec3 Lk = normalize(vec3(L.x * 0.6, 1.0, L.z * 0.6));
    vec3 Hh = normalize(Lk + V);
    float nv = clamp(dot(tN, V), 0.0, 1.0);
    vec3 lit = o / max(dLum, 0.03);
    // Hair: a band of sheen across the strands, which run down the head.
    vec3 T = normalize(vec3(0.0, -1.0, 0.0) + tN * tN.y + 1e-4);
    float th = dot(T, Hh) - 0.15;
    float band = pow(max(1.0 - th * th, 0.0), 40.0) * smoothstep(-0.2, 0.5, dot(tN, Lk));
    o += dHair * band * 0.035 * dLook3.x * min(lit, vec3(3.0)) * (0.4 + 2.0 * sqrt(dLum)) * tAO;
    // Skin: warm light wrapping past the terminator and a faint sheen.
    o += tSkin * diffuseColor.rgb * vec3(0.06, 0.02, 0.008) * min(lit, vec3(3.0)) * dLook3.z;
    o += tSkin * pow(max(dot(tN, Hh), 0.0), 18.0) * 0.012 * dLook3.x * min(lit, vec3(3.0));
    // Cloth: soft fuzz at grazing angles.
    float cl = (1.0 - tSkin) * (1.0 - dHair);
    o += cl * pow(1.0 - nv, 3.0) * 0.2 * o * dLook3.x;
  }
  o += diffuseColor.rgb * vec3(1.0, 0.84, 0.66) * dLook.z * k * tAO;
  o = 0.18 * pow(max(o, vec3(0.0)) / 0.18, vec3(dLook.x));
  o = max(mix(vec3(dot(o, vec3(0.2126, 0.7152, 0.0722))), o, dLook.y), 0.0);
  outgoingLight = o * dLook.w;
  reflectedLight.directDiffuse = outgoingLight; reflectedLight.indirectDiffuse = vec3(0.0);
}
`;

/** `lamps` adds evening lamplight, read from two more instance attributes. */
export function dineMaterial(U: Record<string, THREE.IUniform>, lamps = false) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.name = 'dinefit';
  const lit = lamps ? lampGrade(GRADE) : null;
  extendMaterial(m, {
    id: lit ? 'characters-dinefit-v3l' : 'characters-dinefit-v3g', uniforms: U,
    apply(s) {
      let v = inject(s.vertexShader, 'common', lit ? VERT + LAMP_VERT : VERT);
      v = inject(v, 'beginnormal_vertex', `dinePose(); objectNormal = gN;${lit ? LAMP_PASS : ''}`);
      v = inject(v, 'begin_vertex', 'transformed = gP;');
      s.vertexShader = inject(v, 'shadowmap_vertex', VSHADOW);
      let f = inject(s.fragmentShader, 'common', lit ? PARS + LAMP_PARS : PARS);
      f = inject(f, 'map_fragment', MAIN);
      f = inject(f, 'normal_fragment_maps', FNORMAL);
      f = inject(f, 'lights_fragment_begin', FLIGHT, 'before');
      s.fragmentShader = inject(f, 'aomap_fragment', lit ? LAMP_RAW + FPOST : FPOST);
    },
  });
  return extendMaterial(m, { id: lit ? 'characters-dinefit-grade3l' : 'characters-dinefit-grade3', order: 1100, apply(s) { s.fragmentShader = inject(s.fragmentShader, 'opaque_fragment', lit ?? GRADE, 'before'); } });
}

export function dineDepth(U: Record<string, THREE.IUniform>) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = inject(inject(s.vertexShader, 'common', VERT), 'begin_vertex', 'dinePose(); transformed = gP;');
  };
  m.customProgramCacheKey = () => 'characters-dinefit-depth-v3g';
  return m;
}
