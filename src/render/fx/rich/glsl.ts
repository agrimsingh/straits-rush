/** Lighting shared by the rich tier's participating media. Needs SCENE_GLSL, RICH_LIGHT_GLSL and fxLocal. */
export const MEDIA_GLSL = /* glsl */ `
uniform vec4 uMedia; // x air haze density, y 1 when rich lights are live, z wetness, w share of the headlight beam seen in the air
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5); }
// Light from kart lamps and effects scattered toward the eye at p. D is the view direction.
vec3 fxRichScatter(vec3 p, vec3 D, float g) {
  vec3 s = vec3(0.0);
  if (uMedia.y < 0.5 || !fxRichNear(p)) return s;
  int n = int(uFxRich[0].x);
  for (int i = 0; i < 12; i++) {
    if (i >= n) break;
    vec3 L;
    vec4 E = fxRichAt(i, p, L);
    if (E.w > 0.0) { float kind = uFxRich[3 + i * 3].w; s += E.rgb * mix(1.0, hg(dot(D, L), g), 0.6) * (kind > 1.5 ? 0.5 : kind > 0.5 ? 0.6 : 1.0); }
  }
  return s * 0.3183;
}
vec3 fxSoftCap(vec3 c, float k) { return c / (1.0 + max(c.r, max(c.g, c.b)) / (k * uFxParams.x)); }
vec3 fxNightFloor(float lift) {
  vec3 sky = uFxSky / max(dot(uFxSky, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  return mix(vec3(1.0, 0.97, 0.93), clamp(sky, 0.6, 1.4), 0.35) * lift * uFxParams.y * uFxParams.x;
}
`;

export const VOLUME_VERT = /* glsl */ `
attribute vec4 iPos;
attribute vec4 iVec;
attribute vec4 iCol;
attribute vec4 iMisc;
attribute vec4 iLook;
attribute vec4 iGlow;
uniform vec4 uFxView;
uniform vec4 uFxParams;
uniform vec3 uFxSunDir;
//FX_LOCAL
varying vec3 vWorld;
flat varying vec3 vC;
flat varying vec3 vAx;
flat varying vec3 vExt;
flat varying vec4 vCol;
flat varying vec4 vMisc;
flat varying vec4 vLook;
flat varying vec3 vGlow;
flat varying vec4 vAmb;
varying float vZ;
void main() {
  vec3 c = iPos.xyz;
  float R = iPos.w * 0.5;
  vec3 ax = iVec.xyz;
  float len = length(ax);
  vec3 A = len > 1e-3 ? ax / len : vec3(1.0, 0.0, 0.0);
  // Extents: along the stretch axis, across, and vertical.
  float squash = 1.0 / max(iMisc.w, 0.5);
  vec3 ext = vec3(R + len * 0.5, R, R * squash);
  vec3 toC = c - cameraPosition;
  float dist = max(length(toC), 1e-3);
  vec3 D = toC / dist;
  vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 camF = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  float B = max(ext.x, max(ext.y, ext.z));
  // Card on the near side of the bound, sized to cover its silhouette.
  float zc = dot(toC, camF);
  float z = max(zc - B, 0.15);
  vec3 mid = cameraPosition + toC * (z / max(zc, 1e-3));
  float k = B / sqrt(max(1.0 - (B * B) / (dist * dist), 0.15));
  float fz = max(dot(D, camF), 0.4);
  vec3 P = mid + (camR * position.x + camU * position.y) * (k * (z / max(zc, 1e-3)) / fz);
  if (zc < -B) P = cameraPosition - camF;
  vWorld = P; vZ = z; vC = c; vAx = A; vExt = ext;
  vMisc = iMisc; vLook = iLook; vGlow = iGlow.rgb;
  float fade = iGlow.w < 0.0 ? smoothstep(2.5, 7.0, dist) : 1.0;
  vCol = vec4(iCol.rgb, iCol.a * fade);
  vec3 L = fxLocal(c + vec3(0.0, 0.4, 0.0)) * mix(0.15, 1.0, uFxParams.y);
  vAmb = vec4(L / (1.0 + max(L.r, max(L.g, L.b)) / (0.6 * uFxParams.x)), fxSunVis(c + vec3(0.0, 0.3, 0.0)));
  gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
}
`;

export const VOLUME_FRAG = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uVol;
varying vec3 vWorld;
flat varying vec3 vC;
flat varying vec3 vAx;
flat varying vec3 vExt;
flat varying vec4 vCol;
flat varying vec4 vMisc;
flat varying vec4 vLook;
flat varying vec3 vGlow;
flat varying vec4 vAmb;
varying float vZ;

vec3 gOff; float gT, gErode, gMist, gDust, gTyre;
// Density in the unit sphere of the puff.
float density(vec3 q, bool fine) {
  float r2 = dot(q, q);
  if (r2 >= 1.0) return 0.0;
  vec3 s = q * (0.5 + 0.12 * gTyre) + gOff + vec3(0.0, -gT * 0.15, gT * 0.06);
  vec4 n = textureLod(uVol, s, 0.0);
  vec3 w = q + (n.gbr - 0.5) * (1.1 + gT * 0.6);
  float body = clamp(1.0 - dot(w, w) * 1.3, 0.0, 1.0) * (1.0 - smoothstep(0.55, 1.0, r2));
  // Tyre smoke gathers into rounder lobes.
  float nz = mix(n.r, smoothstep(0.27, 0.76, n.r), gTyre * 0.75);
  float d = body * (0.3 + nz * 1.7) - gErode * (1.1 - n.r);
  if (fine && d > -0.1) {
    vec4 f = textureLod(uVol, s * 2.3 + (n.gba - 0.5) * 0.35 + gT * 0.12, 0.0);
    d -= (0.6 - f.a * 0.6 - f.g * 0.6) * (mix(0.7, 0.4, gMist) + 0.05 * gTyre);
  }
  float veil = gTyre * max(d + 0.2, 0.0) * 0.3 * (1.0 - smoothstep(0.5, 1.0, r2));
  d = max(d, 0.0);
  return veil + mix(d * (0.9 + d * 0.4), smoothstep(0.0, 1.1, d) * 0.9, 0.25 + gDust * 0.3 + gMist * 0.5) + gTyre * smoothstep(0.2, 0.9, d) * 0.15;
}

void main() {
  vec3 D = normalize(vWorld - cameraPosition);
  // Local frame: x along the stretch axis, y up.
  vec3 X = vAx, Z = normalize(cross(X, abs(X.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0))), Y = cross(Z, X);
  mat3 M = transpose(mat3(X / vExt.x, Y / vExt.z, Z / vExt.y));
  vec3 o = M * (cameraPosition - vC), d = M * D;
  float a = dot(d, d), b = dot(o, d), disc = b * b - a * (dot(o, o) - 1.0);
  if (disc <= 0.0) discard;
  disc = sqrt(disc);
  float t0 = max((-b - disc) / a, 0.0), t1 = (-b + disc) / a;
  // Stop at scene geometry.
  float zk = vZ / max(length(vWorld - cameraPosition), 1e-3);
  float scene = fxSceneDepth(fxScreenUv()) / max(zk, 0.05);
  t1 = min(t1, scene);
  float fl = vLook.z;
  if (fl > -9e3 && D.y < -1e-4) t1 = min(t1, (fl - 0.05 - cameraPosition.y) / D.y);
  if (t1 <= t0) discard;

  float sd = vMisc.y;
  gT = vMisc.z;
  gTyre = step(3.5, vLook.w);
  gMist = step(1.5, vLook.w) * (1.0 - gTyre); gDust = clamp(vLook.w, 0.0, 1.0) * (1.0 - gMist) * (1.0 - gTyre);
  gOff = vec3(sd * 7.13, sd * 3.71, sd * 5.17);
  gErode = 0.08 + vLook.y * gT * 0.45;
  float cs = cos(vMisc.x), sn = sin(vMisc.x);
  mat2 spin = mat2(cs, sn, -sn, cs);
  vec3 Ls = normalize(M * uFxSunDir);

  float R = vExt.y;
  float sigma = clamp(vCol.a, 0.0, 2.0) * mix(3.6, 3.2, gMist) / max(R, 0.15);
  float ds = (t1 - t0) / float(STEPS);
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + sd);
  float cosT = dot(D, uFxSunDir);
  float phase = mix(hg(cosT, -0.2), hg(cosT, mix(0.55, 0.7, gMist)), 0.6);
  phase = min(phase, 4.0);
  vec3 sun = uFxSun * vAmb.a;
  vec3 sky = uFxSky;
  float T = 1.0, wsum = 0.0;
  vec3 acc = vec3(0.0), cen = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    float t = t0 + (float(i) + jit) * ds;
    vec3 q = o + d * t, qs = vec3(spin * q.xz, q.y).xzy;
    float den = density(qs, true);
    if (den <= 0.002) continue;
    vec3 P = cameraPosition + D * t;
    den *= smoothstep(0.0, 0.25 * min(R, vExt.z * 1.3) + 0.05, scene - t) * smoothstep(0.6, 2.6, t);
    if (fl > -9e3) den *= smoothstep(0.0, 0.3, P.y - fl);
    float al = 1.0 - exp(-den * sigma * ds);
    // Optical depth toward the sun.
    vec3 l1 = q + Ls * mix(0.3, 0.2, gTyre), l2 = q + Ls * mix(0.7, 0.6, gTyre);
    float od = density(vec3(spin * l1.xz, l1.y).xzy, false) * 0.35 + density(vec3(spin * l2.xz, l2.y).xzy, false) * 0.5;
    od *= sigma * R * mix(1.4, 2.6, gTyre);
    // Multiple scattering approximation.
    float ms = exp(-od) * phase + 0.35 * exp(-od * 0.35) * mix(1.0, phase, 0.4) + 0.12 * exp(-od * 0.12);
    float powder = mix(1.0, 1.0 - exp(-den * 4.0 - 0.3), 0.35);
    float up = clamp(dot(normalize(P - vC + 1e-4), vec3(0.0, 1.0, 0.0)) * 0.5 + 0.5, 0.0, 1.0);
    vec3 amb = sky * mix(0.35, 1.0, up) * mix(1.0, 0.6, clamp(den, 0.0, 1.0)) * mix(1.0, 0.72 + 0.5 * exp(-od * 0.8), gTyre);
    float w = T * al;
    acc += (amb + sun * ms * powder * mix(0.7, 0.85, gTyre)) * w;
    cen += P * w; wsum += w;
    T *= 1.0 - al;
    if (T < 0.03) break;
  }
  float alpha = 1.0 - T;
  if (alpha < 0.004) discard;
  vec3 P = cen / wsum;
  vec3 alb = vCol.rgb;
  vec3 col = acc / wsum;
  col += vAmb.rgb * 1.8 + fxNightFloor(mix(0.07, 0.06, gMist));
  col += fxSoftCap(fxRichScatter(P, D, 0.45) * 1.1, 0.55);
  // Fine droplets scatter most of the sky light they receive.
  col += sky * 0.3 * step(2.5, vLook.w) * (1.0 - gTyre);
  col = col * alb + vGlow * uFxGain;
  fxOut(col * alpha, alpha, P);
  //FX_END
}
`;

/** In-scattering of the kart lights in humid air, integrated in closed form along each view ray. */
export const AIR_VERT = /* glsl */ `
varying vec3 vRay;
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
void main() {
  vec4 v = uInvProj * vec4(position.xy, 0.5, 1.0);
  vRay = mat3(uCamWorld) * (v.xyz / -v.z);
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;
export const AIR_FRAG = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uVol;
varying vec3 vRay;
void main() {
  if (uSceneOn.x < 0.5 || uFxRich[0].x < 0.5) discard;
  float rl = length(vRay);
  vec3 D = vRay / rl;
  float tmax = min(fxSceneDepth(fxScreenUv()), 120.0) * rl;
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 sum = vec3(0.0);
  int n = int(uFxRich[0].x);
  for (int i = 0; i < 12; i++) {
    if (i >= n) break;
    int o = 2 + i * 3;
    vec4 A = uFxRich[o], B = uFxRich[o + 1];
    vec3 w = A.xyz - cameraPosition;
    float tc = dot(w, D), h2 = max(dot(w, w) - tc * tc, 0.0);
    if (B.w > 0.5 && B.w < 1.5) {
      // Clear air shows no beam; only rain and haze catch a faint glow.
      if (uMedia.w < 0.02) continue;
      float R = min(A.w, 18.0);
      if (h2 > R * R) continue;
      float half_ = sqrt(R * R - h2), t0 = max(tc - half_, 0.0), t1 = min(tc + half_, tmax);
      if (t1 <= t0) continue;
      float ds = (t1 - t0) / float(AIR_STEPS);
      vec3 acc = vec3(0.0);
      for (int k = 0; k < AIR_STEPS; k++) {
        vec3 P = cameraPosition + D * (t0 + (float(k) + jit) * ds), L;
        vec4 E = fxRichAt(i, P, L);
        if (E.w <= 0.0) continue;
        float nz = 0.6 + 0.8 * textureLod(uVol, P * 0.06 + vec3(uFxParams.w * 0.02, 0.0, 0.0), 0.0).r;
        acc += E.rgb * (mix(1.0, min(hg(dot(D, L), 0.5), 5.0), 0.7) * nz / (1.0 + E.w * 0.15));
      }
      sum += acc * ds * 0.12 * uMedia.w;
    } else {
      float R = A.w;
      if (h2 > R * R) continue;
      float h = sqrt(h2 + 0.4);
      float half_ = sqrt(R * R - h2), t0 = max(tc - half_, 0.0), t1 = min(tc + half_, tmax);
      if (t1 <= t0) continue;
      float I = (atan((t1 - tc) / h) - atan((t0 - tc) / h)) / h;
      float edge = 1.0 - h2 / (R * R);
      sum += B.rgb * I * edge * edge * (B.w > 1.5 ? 0.35 : 0.25);
    }
  }
  vec3 c = fxSoftCap(sum * uMedia.x, 0.5);
  if (c.r + c.g + c.b < 1e-4) discard;
  gl_FragColor = vec4(c, 0.0);
}
`;

/** Depth-aware upsample of the reduced-resolution media buffer. */
export const COMPOSE_VERT = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const COMPOSE_FRAG = /* glsl */ `
uniform sampler2D uLow;
uniform vec2 uFull;
void main() {
  if (uSceneOn.x < 0.5) discard;
  vec2 uv = gl_FragCoord.xy * uFull, low = 1.0 / uScene.xy;
  float z = fxSceneDepth(uv);
  vec2 st = uv * low - 0.5, f = fract(st), base = (floor(st) + 0.5) * uScene.xy;
  vec4 acc = vec4(0.0); float ws = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(float(i & 1), float(i >> 1)), q = base + o * uScene.xy;
    float w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y);
    float dz = abs(fxSceneDepth(q) - z) / max(z, 0.1);
    w = w / (0.02 + dz * 8.0) + 1e-5;
    acc += textureLod(uLow, q, 0.0) * w; ws += w;
  }
  gl_FragColor = acc / ws;
}
`;
