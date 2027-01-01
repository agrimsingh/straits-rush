/** Extra shading for the focused kart on the high and ultra tiers: used, well-kept surfaces. */

/** Runs after the surface patterns, before decals. */
export const HERO_SURF = /* glsl */ `
float kCoatR = 0.0, kSheen = 0.0;
vec4 kFin = textureGrad(kDetail, vec3(gp * 1.1, 8.0), gx * 1.1, gy * 1.1);
vec4 kRoad = textureGrad(kDetail, vec3(gp * 1.4, 9.0), gx * 1.4, gy * 1.4);
vec4 kScr = textureGrad(kDetail, vec3(gp * 2.6 + 0.37, 8.0), gx * 2.6, gy * 2.6);
if (kCh == 0) {
  vec3 p = vKPos.xyz;
  float edge = vKN.w;
  if (kP == 1 || kP == 30 || kP == 19 || kP == 27 || kP == 32) {
    if (kFinish == 0) {
      // Polished lacquer: only the faintest waviness and polish marks.
      kNc = (kFin.rg - 0.5) * 0.012;
      kCoatR = kScr.a * 0.03;
    } else if (kFinish == 1) {
      // Even satin.
      kNc = (kFin.rg - 0.5) * 0.01;
    } else {
      // Used finish: broader highlights broken up by smudges, swirls and orange peel.
      vec4 peel = textureGrad(kDetail, vec3(gp * 14.0, 0.0), gx * 14.0, gy * 14.0);
      kNc = (kFin.rg - 0.5) * 0.04 + (peel.rg - 0.5) * 0.12;
      kCoatR = 0.03 + kFin.b * 0.12 + kScr.a * 0.2;
      kCoat *= 1.0 - 0.2 * kFin.b;
      kR += (kFin.b - 0.3) * 0.12;
      kC *= 0.98 + 0.06 * kRoad.b;
      float nose = (1.0 - smoothstep(-1.0, -0.82, p.z)) * (1.0 - smoothstep(0.3, 0.45, p.y));
      float pod = smoothstep(0.55, 0.72, abs(p.x)) * (1.0 - smoothstep(0.35, 0.5, p.y));
      if (kFinish == 3) {
        float rub = max(max(nose, pod), edge * 0.8) * (kBody ? 1.0 : 0.0);
        float scuff = rub * smoothstep(0.55, 0.9, kRoad.r * 0.5 + kRoad.b * 0.5 + kScr.a * 0.4);
        kC = mix(kC, mix(kC, vec3(0.32, 0.31, 0.3), 0.6), scuff * 0.5);
        kCoat *= 1.0 - scuff * 0.8; kR = mix(kR, 0.7, scuff); kCoatR += rub * 0.08;
      }
    }
  } else if (kP == 2 || kP == 3 || kP == 31 || kP == 34) {
    // Handled metal: smudges, hairlines and tarnish in recesses.
    float worn = kFinish >= 2 ? 1.0 : 0.35;
    kR += (0.05 + kFin.b * 0.14 + kScr.a * 0.15) * worn;
    float tarnish = (1.0 - smoothstep(0.35, 0.85, kAO)) * kM;
    kC *= mix(vec3(1.0), vec3(0.65, 0.6, 0.55), tarnish * 0.7);
    kR += tarnish * 0.15;
    if (kP == 34) {
      // Soot gathers toward the lip of the pipe.
      float soot = (1.0 - smoothstep(0.0, 0.35, kuv.y)) * (0.5 + 0.5 * kRoad.b);
      kC = mix(kC, vec3(0.05, 0.045, 0.04), soot * 0.7); kM *= 1.0 - soot * 0.6; kR += soot * 0.3;
    }
  } else if (kP == 4) {
    vec4 n = KT(2, 14.0);
    float f = 1.0 - smoothstep(0.004, 0.012, kfw);
    kC *= mix(1.0, 0.8 + 0.4 * n.a, f);
    kCoatR = 0.04 + kFin.b * (kFinish >= 2 ? 0.12 : 0.04); kCoat *= 0.9;
  } else if (kP == 5 || (kP >= 13 && kP <= 15)) {
    if (!kTyre) {
      float g = KT(9, vec2(2.0, 1.5)).a;
      kC *= 0.85 + 0.3 * g;
      kR += (g - 0.5) * 0.2;
    }
    kSheen = kM > 0.3 ? 0.0 : 0.2;
  } else if (kP >= 6 && kP <= 8) {
    // Creased leather with rubbed patches.
    kC *= 0.85 + 0.3 * kRoad.b;
    kN += (kFin.rg - 0.5) * 0.35;
    kR += (kFin.b - 0.3) * 0.25;
    kCoat *= 0.6; kCoatR = 0.1;
    kSheen = 0.3;
  } else if (kP == 9 || kP == 10) {
    kC *= 0.9 + 0.2 * kRoad.b;
    kCoatR = 0.08 + kFin.b * 0.15 + kScr.a * 0.15; kCoat *= 0.8;
  } else if (kP == 11 || kP == 12 || kP == 22 || kP == 23) {
    kSheen = 0.8;
    kC *= 0.9 + 0.2 * kRoad.b;
  }
}
`;
