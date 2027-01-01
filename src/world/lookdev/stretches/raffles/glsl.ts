// GLSL added to the trackside kit's scanned shaders.
import { MARKS_GLSL } from './marks';

export const HEAD = (karts: number, casts: number) => /* glsl */ `
#define TM_KARTS ${karts}
#define TM_CASTS ${casts}
uniform vec4 tmSurf;   // albedo gain, grain contrast, relief, roughness
uniform vec4 tmWear;   // racing-line wear, daylight albedo, daylight fill, paint albedo
uniform vec4 tmBeam;   // gain, width, reach, compensation for the lowered source
uniform vec4 tmFlood;  // ambient, level, rhythm, sheen
uniform vec4 tmShade;  // occlusion, contact, cast, share taken from direct light
uniform vec4 tmKartN;  // count, bound radius, bound centre xz
uniform vec4 tmKart[${karts * (3 + casts)}];
float tmOcc = 1.0, tmTouch = 1.0, tmCast = 1.0, tmK = 0.0;
${MARKS_GLSL}

float tmLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// Signed distance to the chassis footprint: a narrow nose, wide side pods, a tapered tail.
float tmBody(vec2 q, vec4 W) {
  float zf = W.y - 0.25, zr = W.w + 0.22;
  float u = clamp((q.y - zf) / (zr - zf), 0.0, 1.0);
  float half_ = mix(W.x * 0.5, W.z * 0.8, smoothstep(0.05, 0.5, u)) * mix(1.0, 0.55, smoothstep(0.7, 1.0, u));
  vec2 e = vec2(abs(q.x) - half_, abs(q.y - 0.5 * (zf + zr)) - 0.5 * (zr - zf));
  return length(max(e, 0.0)) + min(max(e.x, e.y), 0.0);
}
// Offset from the nearest tyre centre, x across and y along.
vec2 tmTyre(vec2 q, vec4 W) {
  bool rear = q.y > 0.5 * (W.y + W.w);
  return vec2(abs(q.x) - (rear ? W.z : W.x), q.y - (rear ? W.w : W.y));
}
float tmEll(vec2 q, vec2 r) { vec2 k = q / r; return (length(k) - 1.0) * min(r.x, r.y); }

// Point in the kart's frame nearest the ray that leaves q toward a lamp. o is the ground shift per metre.
vec2 tmRay(vec2 q, vec2 c, vec2 o, float h0, float h1, out float h) {
  h = clamp(dot(q - c, o) / max(dot(o, o), 1e-4), h0, h1);
  return q - o * h;
}
// Soft shadow of the kart thrown by one bank of lamps.
float tmThrown(vec2 q, vec2 o, float air, float R, vec4 W) {
  float L = 1.0 + length(o), h;
  // Chassis and tyres as one low mass.
  vec2 c = tmRay(q, vec2(0.0), o, 0.1 + air, 0.4 + air, h);
  float pen = 0.07 + 0.14 * h * L;
  float v = 1.0 - smoothstep(-pen, pen, min(tmBody(c, W), tmEll(tmTyre(c, W), vec2(0.16, R))));
  // Driver, fainter and softer.
  c = tmRay(q, vec2(0.0, 0.15), o, 0.4 + air, 0.85 + air, h) - vec2(0.0, 0.15);
  pen = 0.12 + 0.16 * h * L;
  return max(v, 0.6 * (1.0 - smoothstep(-pen, pen, length(c) - 0.28)));
}

void tmGround(vec3 P) {
  vec2 b = P.xz - tmKartN.zw;
  if (tmKartN.x < 0.5 || dot(b, b) > tmKartN.y * tmKartN.y) return;
  for (int i = 0; i < TM_KARTS; i++) {
    if (float(i) >= tmKartN.x) break;
    int o = i * (3 + TM_CASTS);
    vec4 A = tmKart[o];
    vec3 d = P - A.xyz;
    if (dot(d.xz, d.xz) > 12.0 || abs(d.y) > 0.8) continue;
    vec4 B = tmKart[o + 1], W = tmKart[o + 2];
    vec2 X = B.xy, Z = vec2(-B.y, B.x);
    vec2 q = vec2(dot(d.xz, X), dot(d.xz, Z));
    float air = B.z, R = B.w, k = A.w * (1.0 - smoothstep(0.4, 0.8, abs(d.y)));
    // Sky hidden by the undertray: deepest at the middle, fading smoothly past the outline.
    float h = 0.14 + air;
    float sd = tmBody(q, W);
    float body = 1.0 / (1.0 + exp(sd / (0.55 * h + 0.02)));
    float halo = exp(-max(sd, 0.0) / (1.2 * h + 0.04)) * 0.4;
    // Tyres.
    vec2 w = tmTyre(q, W);
    float tw = q.y > 0.0 ? 0.15 : 0.12;
    vec2 c = vec2(max(abs(w.x) - tw * 0.8, 0.0), w.y) / vec2(0.1, 0.2);
    float touch = exp(-dot(c, c)) * (1.0 - smoothstep(0.0, 0.25, air));
    float near_ = 1.0 - smoothstep(-0.08, 0.26 + air, tmEll(w, vec2(tw, R)));
    float occ = 1.0 - (1.0 - body * 0.85) * (1.0 - halo) * (1.0 - near_ * 0.6);
    tmOcc *= 1.0 - clamp(occ * tmShade.x, 0.0, 0.95) * k;
    tmTouch *= 1.0 - clamp(touch * tmShade.y, 0.0, 0.95) * k;
    float lit = 1.0;
    for (int j = 0; j < TM_CASTS; j++) {
      vec4 C = tmKart[o + 3 + j];
      if (C.z <= 0.0) continue;
      vec2 sh = vec2(dot(C.xy, X), dot(C.xy, Z));
      lit -= C.z * tmThrown(q, sh, air, R, W);
    }
    tmCast *= mix(1.0, clamp(lit, 0.0, 1.0), clamp(tmShade.z, 0.0, 1.0) * k);
  }
}

// Wash from the truss on the left: strongest under the banks, easing off across the road.
float tmWash(float d, float s, float hw) {
  float x = hw - 1.0 - d;
  // Less falloff through the bend, where the racing line runs along the far side.
  float across = mix(1.2, mix(0.55, 1.0, smoothstep(225.0, 255.0, s)), smoothstep(0.0, 18.0, x));
  // Banks every 14 m, each a little different.
  float u = (s - 6.0 - x * 0.35) / 14.0, i = floor(u), f = u - i;
  float k = mix(0.82 + 0.36 * tsH2(vec2(i, 7.0)), 0.82 + 0.36 * tsH2(vec2(i + 1.0, 7.0)), f * f * (3.0 - 2.0 * f));
  float beat = 0.5 + 0.5 * cos(u * 6.2832);
  float ends = mix(0.55, 1.0, smoothstep(0.0, 10.0, s));
  return tmFlood.y * across * mix(1.0, k * (0.62 + 0.62 * beat), tmFlood.z) * ends;
}

// A wide, low pool ahead of the nose with no visible edge. rel runs from lamp to ground.
float tmPool(vec3 rel, vec3 D) {
  vec2 F = normalize(D.xz + vec2(1e-5, 0.0));
  float f = dot(rel.xz, F), x = abs(dot(rel.xz, vec2(-F.y, F.x)));
  if (f <= 0.0) return 0.0;
  float u = x / ((1.1 + f * 0.42) * tmBeam.y);
  float along = smoothstep(0.0, 5.0, f) * exp(-f / tmBeam.z);
  return exp(-u * u * 1.6) * along * (1.0 - smoothstep(2.5, 5.0, abs(rel.y)));
}
`;

export const ASPHALT = /* glsl */ `if (fam == 0 && tmK > 0.0) {
  // Fine, even aggregate. The coarser scale only keeps the grain readable at chase distance.
  const float s2 = 0.62;
  float g2 = dot(textureGrad(uScanA, vec2(q.y, -q.x) * s2 + 0.31, vec2(qx.y, -qx.x) * s2, vec2(qy.y, -qy.x) * s2).rgb / uMean, vec3(0.333)) - 1.0;
  float g = grit + g2 * mix(0.3, 0.55, smoothstep(0.004, 0.03, fp));
  float drift = 0.0;
#ifdef TM_RICH
  // A blurred mip of the same scan, stretched along the paving direction.
  drift = clamp(dot(textureLod(uScanA, p / vec2(11.0, 40.0) + 0.2, 6.0).rgb / uMean, vec3(0.333)) - 1.0, -0.15, 0.15);
#endif
  g = clamp(g, -0.6, 0.8) * tmSurf.y;
  tsGrit = g;
  vec3 tar = mix(base, vec3(tmLum(base)), 0.6) * tmSurf.x * mix(tmWear.y, 1.0, uNight);
  alb = tar * (1.0 + g) * (0.95 + 0.1 * broad) * (0.98 + 0.04 * mid) * (1.0 + drift * 0.8);
  rgh = tmSurf.w + (dat.b - 0.8) * 0.3 + (broad - 0.5) * 0.04;
  bmp = (dat.rg * 2.0 - 1.0) * tmSurf.z;
  cav = mix(1.0, cav, 0.5);
  tsSheen = tmFlood.w;

  float wheel;
  vec3 c = tmMarks(d, t, hw, aa2 - 0.003, wheel);
  // Each lane was laid in its own pass.
  float pass = floor((TM_L - d) / TM_W);
  alb *= 0.97 + 0.06 * tsH2(vec2(pass, floor((t + pass * 37.0) / 120.0)));
  // Faint rubber along the racing line and in each lane's wheel paths.
  float load = vMat.w, dl = d - vMat.z;
  float band = exp(-sq(dl / mix(2.6, 1.7, load)));
  rub = clamp((band * (0.4 + 0.6 * load) * 0.8 + wheel * 0.45) * (0.7 + 0.6 * fib), 0.0, 1.0);
  alb *= 1.0 - tmWear.x * rub * (1.0 - g * 0.8);
  rgh -= 0.06 * rub;
  bmp *= 1.0 - 0.4 * rub;

  // Concrete channel at the foot of each kerb, with drain gratings.
  float gut = tsBand(edgeD - 0.1, 0.22, aa2.x * 0.6);
  if (gut > 0.0) {
    vec3 con = vec3(0.2, 0.197, 0.19) * (1.0 + g * 0.6) * (1.0 - 0.4 * tsBand((fract(t / 3.0) - 0.5) * 3.0, 0.01, aa2.y));
    vec2 ge = vec2(abs(edgeD - 0.16) - 0.13, abs((fract((t + (d > 0.0 ? 0.0 : 9.0)) / 18.0) - 0.5) * 18.0) - 0.45);
    float gm = max(ge.x, ge.y), grate = 1.0 - smoothstep(-fp, fp, gm);
    float slot = mix(step(0.45, fract(t / 0.09)), 0.55, smoothstep(0.02, 0.07, aa2.y)) * step(gm, -0.03);
    alb = mix(alb, mix(con, mix(vec3(0.06), vec3(0.01), slot), grate), gut);
    rgh = mix(rgh, 0.85, gut);
  }

  // Road paint.
  float cover = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
  if (cover > 0.0) {
    vec3 pc = (c.r * vec3(0.62, 0.615, 0.6) + c.g * vec3(0.62, 0.4, 0.06) + c.b * vec3(0.45, 0.08, 0.06)) / max(c.r + c.g + c.b, 1e-3);
    float chip = mix(1.0, smoothstep(-0.7, -0.2, 0.1 - g * 1.5 - rub * 0.5), closeF);
    cover *= mix(0.75, 1.0, chip) * (1.0 - 0.2 * rub);
    alb = mix(alb, pc * tmWear.w * (1.0 + g * 0.4), cover);
    rgh = mix(rgh, 0.72, cover); retro = max(retro, cover * 0.4); bmp *= 1.0 - 0.7 * cover;
  }
} else `;

export const PROPS = /* glsl */ `if (pid == 26) {
  // Footway slabs.
  vec2 sz = vec2(0.6, 0.4);
  float row = floor(uv.y / sz.y);
  vec2 cq = vec2(uv.x / sz.x + mod(row, 2.0) * 0.5, uv.y / sz.y), cf = (0.5 - abs(fract(cq) - 0.5)) * sz;
  float k = 1.0 - smoothstep(0.03, 0.12, fw), hp = tsH2(floor(cq));
  alb *= (0.9 + 0.2 * mac.r) * (1.0 + (hp - 0.5) * 0.22 * k) * (1.0 + grain * 0.8 * nearF);
  alb *= 1.0 - 0.45 * tsLine(min(cf.x, cf.y), 0.006, fw) * k;
  bmp = (g1.gb - 0.5) * 0.4 * nearF;
  alb *= 1.0 - 0.4 * uNight;
} else if (pid == 27) {
  alb *= (0.92 + 0.16 * tsH2(vec2(floor(uv.x), 3.0))) * (1.0 + grain * 0.7 * nearF) * (1.0 - 0.5 * tsLine((fract(uv.x) - 0.5), 0.006, fw) * nearF);
  alb *= 1.0 - 0.45 * uNight; fillK = 0.5;
} else if (pid == 28) {
  alb *= (0.7 + 0.6 * mac.a) * (1.0 + grain * 1.8);
  alb = mix(alb, alb * vec3(1.3, 1.15, 0.7), smoothstep(0.55, 0.9, mac.r) * 0.5);
  bmp = (g1.gb - 0.5) * 1.2 * nearF;
} else if (pid == 29) {
  alb *= 0.9 + 0.2 * mac.r; retro = 0.3; em = alb * 0.05 * uNight;
} else if (pid == 30) {
  // Truss steel catching spill from its own lamps.
  alb *= 0.9 + 0.2 * mac.r; em = alb * vec3(1.0, 0.96, 0.9) * 0.3 * uNight;
} else if (pid == 31) {
  // Painted precast barrier, 3 m units, lit by bounce off the road.
  float u = floor(uv.x / 3.0);
  alb *= (0.93 + 0.12 * tsH2(vec2(u, 5.0))) * (0.92 + 0.16 * mac.r) * (1.0 + grain * 0.5 * nearF);
  alb *= 1.0 - 0.6 * tsLine((fract(uv.x / 3.0 + 0.5) - 0.5) * 3.0, 0.012, fw) * (1.0 - smoothstep(0.05, 0.2, fw));
  alb *= 1.0 - 0.3 * uNight; em = alb * 0.07 * uNight;
} else `;
