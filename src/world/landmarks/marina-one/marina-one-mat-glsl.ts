// Shading for Marina One's retuned materials: coated glass that mirrors the surrounding towers,
// smooth grey columns, anodised bronze metalwork and quiet interiors.
import { FRAME, MID, O, R } from './layout';

const f = (v: number) => v.toFixed(4);
const c = f(Math.cos(FRAME.rotationY)), s = f(Math.sin(FRAME.rotationY));

/** Gains fitted against photographs of Marina One. */
const LOOK: Record<string, number> = {
  amb: 0.8, bladeK: 1, canopy: 0.5, col: 0.15, contrast: 1.45, coreF: 0.5,
  coreK: 1.1, corePane: 1.5, edge: 1, f0: 0.25, fill: 0.15, form: 0.6,
  frame: 0.5, home: 1, homeFill: 2.0, homeInter: 0.6, homeRec: 0.15, homeWarm: 0.8,
  inter: 0.28, joint: 1.4, lights: 0.8, litShare: 0.5, lobby: 0.14, louvre: 0.85,
  lowK: 1.6, mast: 1, metal: 0.7, mirror: 0.3, paneVar: 0.12, recK: 0.4,
  refl: 0.9, sat: 1.0, shade: 0.7, sheen: 1, spand: 1.6, stair: 1,
  sun: 1.0, thin: 0.85, tintB: 1.3, tintG: 0.9, tintR: 0.66, warm: 0.45,
  wobble: 0.5,
};
/** Gains for the remodelled podium. */
const POD: Record<string, number> = {
  A: 1, B: 1, Cc: 1, D: 1, boxK: 1.3, voidK: 0.7, podCol: 1.0, sheetK: 0.85,
  sky: 0.35, sweep: 0.4, innerK: 1.0, slabK: 1.0, boxF: 0.4, lobK: 1.0, lobI: 1.2, farCol: 1.9,
  wallK: 0.6, lift: 0.4, farK: 1.5, farThin: 0.6, fascia: 0.8, stayK: 0.8, gapK: 0.6, stK: 0.6,
  grid: 1.2, farBlade: 1.0, tint: 0.8, voidSky: 0.1, linkK: 0.5, linkI: 1.4, boxI: 1.2, bladeK: 1.0,
  frost: 0.4, mir: 0.8, form: 0.9, coreK: 1.0, coreG: 0.5, offK: 1.0, offSweep: 0.8, noseK: 0.8,
  warmB: 0.5, lampK: 1.0, cladK: 0.65, cladW: 1.1, pierK: 0.9, drumK: 0.95, underK: 1.0, balK: 1.5,
  homeK: 1.0, hRecK: 1.3, hLobK: 0.8, hLobI: 1.0, paleK: 0.8, round: 0.6, lobA: 0.0, ao: 1.0,
  sunK: 0.6, ownK: 1.0, mastK: 1.0, con: 1.3, faceK: 1.0, lobC: 1.3, grille: 0.6, joint2: 0.8,
  coreC: 1.2, farVoid: 0.5, farDark: 1.2, farSky: 0.7, hDark: 0.5, offNear: 0.0, shad: 1.6, farMix: 0.85,
  farWall: 0.5, canC: 0.7, E: 1, barK: 0.65,
};
// A one-texel stand-in fills the sampler until the atlas has loaded.
const U = 'uniform highp sampler2D uMoTex;\n#define MO_ON (textureSize(uMoTex, 0).x > 1 ? 1.0 : 0.0)\n' + Object.entries(LOOK).map(([k, v]) => `#define MO_${k} ${v.toFixed(3)}`).join('\n') + '\n' + Object.entries(POD).map(([k, v]) => `#define P_${k} ${v.toFixed(3)}`).join('\n') + '\n';

const COMMON = /* glsl */`
${U}float moLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 moSat(vec3 c, float k) { return max(mix(vec3(moLum(c)), c, k), 0.0); }
// Display-linear colour to scene radiance, fitted to the daylight tone curve.
float moEx() {
#ifdef SR_LIT
  return srBound ? 1.0 / max(srExposure, 0.5) : 0.8;
#else
  return 0.8;
#endif
}
vec3 moScene(vec3 c) {
  vec3 y = max(c - 0.004, 0.0) / 0.996;
  y = mix(y, 0.72 + 0.2 * (1.0 - exp(-(y - 0.72) / 0.2)), step(0.72, y));
  return pow(y / (1.0 - y), vec3(0.641)) / 3.0 * moEx();
}
float moDay() { return MO_ON * (1.0 - smoothstep(0.02, 0.6, uLmNight)); }
// The atlas holds mid-afternoon light. Toward sunrise and sunset it follows the live sky.
vec3 moHour() {
#ifdef SR_LIT
  if (srBound) {
    vec3 r = (srSkyColor + srHorizonColor) * srExposure / vec3(0.778, 0.925, 1.228);
    float k = 1.0 - smoothstep(0.3, 0.55, srSunDir.y);
    return mix(vec3(1.0), clamp(pow(max(r, vec3(0.01)), vec3(0.8)), 0.3, 1.3), k);
  }
#endif
  return vec3(1.0);
}
vec3 moDir(vec3 d) { return vec3(d.x * ${c} - d.z * ${s}, d.y, d.x * ${s} + d.z * ${c}); }
vec3 moPos(vec3 w) { return moDir(w - vec3(${f(FRAME.origin[0])}, ${f(FRAME.origin[1])}, ${f(FRAME.origin[2])})); }
vec3 moSun() {
#ifdef SR_LIT
  return srBound ? moDir(srSunDir) : vec3(-0.36, 0.62, 0.7);
#else
  return vec3(-0.36, 0.62, 0.7);
#endif
}
float moCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 q = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = max(hi - lo, 0.0);
  vec2 i = floor(q) * d + min(fract(q), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float moIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
float moFold(float x) { return 1.0 - abs(1.0 - mod(x, 2.0)); }

// Atlas lookup. r = x, y, w, h in texels of 2048; p in 0..1 with y up.
vec3 moTex(vec4 r, vec2 p, float lod) {
  lod = clamp(lod, 0.0, 4.0);
  vec2 m = vec2(1.0 + exp2(lod)) / r.zw;
  p = clamp(vec2(p.x, 1.0 - p.y), m, 1.0 - m);
  return textureLod(uMoTex, (r.xy + p * r.zw) / 2048.0, lod).rgb;
}
// Neighbouring towers and sky on a cylinder around the site, with damped parallax so they stay upright.
vec3 moEnv(vec3 q, vec3 R, float lod) {
  const float RAD = 170.0;
  vec3 o = (q - vec3(-60.0, 0.0, 0.0)) * vec3(0.8, 0.35, 0.8);
  float hl = max(length(R.xz), 0.02);
  vec2 d = R.xz / hl;
  float b = dot(o.xz, d), t = -b + sqrt(max(b * b - dot(o.xz, o.xz) + RAD * RAD, 0.0));
  vec3 h = o + vec3(d.x, R.y / hl, d.y) * t;
  float el = degrees(atan(h.y, RAD));
  lod = clamp(lod, 0.0, 6.0);
  float m = (1.0 + exp2(lod)) / 1024.0;
  vec2 p = vec2(fract(atan(h.x, h.z) / 6.28319), clamp(1.0 - (el + 4.0) / 64.0, m, 1.0 - m));
  vec3 e = textureLod(uMoTex, vec2(p.x, p.y * 0.5), lod).rgb;
  float l = max(moLum(e), 1e-4);
  e *= 0.2 * pow(l / 0.2, MO_contrast) / l;
  e = moSat(e, MO_sat) * moHour();
#ifdef SR_LIT
  if (srBound && srOvercast > 0.0) e = mix(e, vec3(moLum(e)) * 0.7 + 0.02, clamp(srOvercast, 0.0, 1.0));
#endif
  return e;
}
float moF(float ndv, float f0) { return f0 + (1.0 - f0) * pow(1.0 - clamp(ndv, 0.0, 1.0), 5.0); }
vec3 moTint() { return vec3(MO_tintR, MO_tintG, MO_tintB); }
// How much of the sky a reflected ray keeps when it leaves a recess d deep under a ceiling h above.
float moOpen(vec3 R, vec3 n, float d, float h) {
  float out_ = max(dot(R, n), 0.08);
  float rise = R.y / out_ * d;
  return 1.0 - smoothstep(h - 0.5, h + 0.5, rise);
}
// Faces turned from the sun sit in a dimmer street.
float moSide(vec3 n) { return mix(MO_shade, 1.0, smoothstep(-0.25, 0.3, dot(n, moSun()))); }

// One storey of an interior elevation.
vec3 moStorey(float i, float u, float v, float lod) {
  i = mod(i, 8.0);
  return moTex(vec4(floor(i / 4.0) * 1024.0, 1024.0 + mod(i, 4.0) * 128.0, 1024.0, 128.0), vec2(moFold(u), v), lod);
}
vec3 moHomeStorey(float i, float u, float v, float lod) {
  i = mod(i, 4.0);
  return moTex(vec4(mod(i, 2.0) * 1024.0, 1536.0 + floor(i / 2.0) * 128.0, 1024.0, 128.0), vec2(moFold(u), v), lod);
}
vec3 moRoom(float i, vec2 p, float lod) { return moTex(vec4(i * 512.0, 1792.0, 512.0, 256.0), vec2(moFold(p.x), p.y), lod); }

// Bronze between neutral charcoal and warm anodised bronze.
vec3 moBronze(float l, float w) {
  vec3 hue = mix(vec3(1.0, 0.98, 0.98), vec3(1.4, 0.95, 0.78), clamp(w, 0.0, 1.6));
  return hue / moLum(hue) * l;
}

// Sign that turns the wall tangent toward rising u.
float moHand(vec3 n, vec3 tg) { return dot(moDir(inverseTransformDirection(tg, viewMatrix)), vec3(-n.z, 0.0, n.x)) < 0.0 ? -1.0 : 1.0; }

// 1 inside the flush glass box of the office colonnade.
float moZone(vec3 q) {
  float hz = abs(q.z - ${f(MID)});
  if (q.x > -1.0) return 0.0;
  if (q.x < -74.0 && hz < 65.0 && hz > 17.0) return step(36.48, hz) * step(q.y, 28.8);
  if (hz > 78.0 && q.x > -59.5) return step(-39.8, q.x) * step(q.y, 24.0);
  return 0.0;
}
float moPod = 0.0;
// 0 at the open end of the glass box, 1 at its inner end.
float moAlong(vec3 q) {
  float hz = abs(q.z - ${f(MID)});
  return q.x < -74.0 && hz < 65.0 ? clamp((64.5 - hz) / 28.0, 0.0, 1.0) : clamp((-1.8 - q.x) / 38.0, 0.0, 1.0);
}
bool moStraits(vec3 q) { return q.x < -74.0 && abs(q.z - ${f(MID)}) < 65.0; }
// The glass box mirrors open sky at one end and a neighbouring tower at the other.
vec3 moBoxSky(vec3 q, vec3 env) {
  float t = moAlong(q) + (q.y - 12.0) * 0.012;
  float dark = smoothstep(0.5, 0.62, t) * P_sweep;
  float l = moLum(env);
  // Lift what is mirrored while keeping its structure.
  vec3 e = env * (1.0 + P_lift * 1.5 * (1.0 - smoothstep(0.05, 0.5, l)));
  vec3 sky = vec3(0.5, 0.58, 0.7) * (0.8 + 0.4 * smoothstep(0.0, 26.0, q.y)) * moHour();
  e = mix(e, max(e, sky * (0.8 + 0.8 * l)), P_sky * (1.0 - dark));
  e *= mix(vec3(1.0), vec3(0.5, 0.62, 0.85), dark);
  float l2 = max(moLum(e), 1e-4);
  return e * min(0.16 * pow(l2 / 0.16, P_con) / l2, 3.0);
}

// Curtain wall. kind: 1 shaded office, 2 plain, 3 inner, 4 core, 5 recess, 6 ground, 7 home recess, 8 home ground, 9 home, 10 home inner.
// Returns display-linear colour.
vec3 moGlass(int kind, vec3 q, vec3 n, vec3 V, vec2 uv, vec2 fw, vec2 cell, float seed, float hand) {
  bool core = kind == 4, home = kind >= 7, rec = kind >= 5 && kind <= 8, gnd = kind == 6 || kind == 8, apt = kind >= 9;
  float ndv = clamp(dot(n, V), 0.0, 1.0);
  float px = max(fw.x, fw.y);
  float dist = distance(vLmWorld, cameraPosition);
  float far = smoothstep(100.0, 260.0, dist);
  vec2 g = uv / cell, w = fw / cell, id = floor(g), fr = fract(g);
  float aa = 1.0 - smoothstep(0.25, 0.8, w.x);
  float aaY = 1.0 - smoothstep(0.25, 0.8, w.y);
  float r1 = lmH(id + seed * 3.1), r2 = lmH(id + seed + 17.3);
  float floorK = lmH(vec2(id.y * 1.37, seed + 0.5));
  vec3 T = normalize(vec3(-n.z, 0.0, n.x) + vec3(1e-5, 0.0, 0.0)) * hand;
  vec3 rd = vec3(dot(-V, T), -V.y, max(ndv, 0.12));

  // Flush glazing with fine joints.
  float jw = (core ? 0.03 : apt ? 0.045 : 0.035) * MO_joint / cell.x;
  float jh = (core ? 0.04 : 0.05) * MO_joint / cell.y;
  float joint = max(moCov(g.x, -jw, jw, w.x), moCov(g.y, -jh, jh, w.y));
  float spand = 0.0;
  if (!core && !rec) spand = moCov(g.y, -0.07 * MO_spand, 0.1 * MO_spand, w.y);
  if (rec && !gnd) spand = moCov(g.y, -0.05 * MO_spand, 0.06 * MO_spand, w.y);
  if (apt) joint = max(joint, moCov(g.y, 0.78, 0.8, w.y));

  // Slight tilt and pillowing of each pane.
  vec2 tilt = ((vec2(r1, r2) - 0.5) * 0.014 + (fr - 0.5) * 0.014 * (r1 - 0.3)) * aa * MO_wobble;
  tilt += (vec2(lmN(uv * 0.04 + seed), lmN(uv * 0.06 + 7.0)) - 0.5) * 0.01 * MO_wobble;
  vec3 N = normalize(n + T * tilt.x + vec3(0.0, tilt.y, 0.0));
  bool on = P_A > 0.5;
  float hzq = abs(q.z - ${f(MID)});
  float bend = 0.0;
  if (on && core) {
    // The outer corner of the core reads as rounded.
    float sg = q.z > ${f(MID)} ? 1.0 : -1.0;
    vec2 dc = vec2(q.x - ${f(O.core[0])}, ${f(O.core[3])} - hzq);
    float dd = abs(n.x) > 0.5 ? dc.y : dc.x;
    bend = (1.0 - smoothstep(0.0, 3.5, dd)) * P_round;
    N = normalize(mix(N, normalize(vec3(-1.0, 0.0, sg)), 0.5 * bend));
  }
  vec3 R = reflect(-V, N);
  float elod = log2(max(min(fw.x, fw.y) / max(dist, 1.0) * 600.0, 1.0)) + 0.5 * far;
  vec3 env = moEnv(q, R, elod);

  // What stands over the glass.
  float open = 1.0;
  if (moPod > 0.5 && moPod < 1.5) {
    env = moBoxSky(q, env);
    float o_ = max(dot(R, n), 0.1);
    float by = (q.y + R.y / o_ * 2.5) / 4.8;
    open *= 1.0 - 0.5 * moCov(by, -0.03, 0.03, 0.03 + px / 4.8) * step(1.8, by);
    float bx = (uv.x + dot(R, T) / o_ * 1.4) / 9.4;
    open *= 1.0 - 0.3 * moCov(bx, 0.0, 0.2, 0.03 + px / 9.4);
  } else if (rec && q.y < 50.0) {
    float top = home ? ${f(R.base)} : ${f(O.lobby)};
    float dep = home ? 5.0 : 6.0;
    open = moOpen(R, n, dep, top - q.y);
    if (!home) {
      // Blades and columns crossing in front of the colonnade.
      float o_ = max(dot(R, n), 0.1);
      float by = (q.y + R.y / o_ * dep) / 4.8;
      open *= 1.0 - 0.55 * moCov(by, -0.04, 0.04, 0.05 + px / 4.8) * step(1.8, by);
      float bx = (uv.x + dot(R, T) / o_ * 4.5) / 9.4;
      open *= 1.0 - 0.35 * moCov(bx, 0.0, 0.18, 0.03 + px / 9.4);
    }
  } else if (kind == 1) open = moOpen(R, n, on && P_Cc > 0.5 && dist < 150.0 ? 1.5 * P_shad : 1.5, (1.0 - fr.y) * cell.y);
  else if (kind == 9) open = mix(1.0, moOpen(R, n, 3.0, (1.0 - fr.y) * cell.y), 0.5);
  else if (kind == 2 && q.y > 100.0 && q.y < 111.0) open = moOpen(R, n, 5.0, ${f(O.garden1)} - q.y);
  open = mix(0.45, open, aaY * 0.7 + 0.3);
  env = mix(vec3(0.02, 0.021, 0.024), env, open);

  // Interior.
  float ch = cell.y;
  float y0 = fr.y * ch;
  float zone = floor((uv.x + floorK * 20.0) / (apt ? 5.4 : 16.0));
  float z1 = lmH(vec2(zone, id.y) + seed + 3.3), z2 = lmH(vec2(zone, id.y) + seed + 8.8);
  float lit = step(mix(z1, floorK, 0.5), MO_litShare) * (0.7 + 0.5 * z2);
  if (gnd) lit = 0.7;
  vec3 inside = vec3(0.0); float lamp = 0.0;
  float keep = 1.0 - smoothstep(0.15, 0.6, max(w.y, w.x * 0.5));
  if (!core) {
    if (apt) {
      // Curtains and rooms right behind the glass.
      float W = ch * 9.0;
      inside = moHomeStorey(floor(z2 * 4.0), (uv.x + rd.x / rd.z * 0.8) / W + floorK * 5.0, fr.y, log2(max(px * 1024.0 / W, 1.0)));
      inside = mix(vec3(0.1), inside, keep) * MO_homeInter;
    } else if (gnd) {
      float H = 6.0, W = H * 1.75;
      float tt = 5.0 / rd.z;
      vec2 m = vec2(uv.x + rd.x * tt, q.y + rd.y * tt);
      inside = moRoom(home ? 2.0 : 0.0, vec2(m.x / W, clamp(m.y / H, 0.02, 0.98)), log2(max(px * 512.0 / W, 1.0))) * 0.8;
    } else {
      float ceilH = ch - 0.8, D = 8.0;
      float tc = rd.y > 0.0 ? max(ceilH - y0, 0.0) / max(rd.y, 1e-3) : y0 / max(-rd.y, 1e-3);
      float tb = D / rd.z;
      float tm = min(tc, tb);
      vec3 hp = vec3(uv.x + rd.x * tm, y0 + rd.y * tm, rd.z * tm);
      float iw = px * (1.0 + tm * 0.1);
      float W = ch * 8.0;
      // The back wall sits at half depth so the storey keeps its detail.
      float t3_ = 3.0 / rd.z;
      vec2 m = vec2(uv.x + rd.x * t3_, y0 + rd.y * t3_);
      float row = lit > 0.0 ? floor(z2 * 5.0) : 5.0 + floor(z2 * 3.0);
      inside = moStorey(row, m.x / W + floorK * 5.0, clamp(m.y / ch, 0.0, 1.0), log2(max(iw * 1024.0 / W, 1.0)));
      inside *= mix(0.6, 1.2, min(lit, 1.0));
      if (tc < tb && rd.y > 0.0) {
        float graze = iw / max(rd.y, 0.06);
        // Linear fittings running back from the glass.
        lamp = moCov(hp.x / 3.0, 0.47, 0.53, iw / 3.0 + 0.01) * moCov(hp.z / 3.0, 0.25, 0.75, graze / 3.0) * (1.0 - 0.6 * hp.z / D) * (home ? 0.3 : 1.0);
      }
      // Columns just inside.
      float colm = moCov((uv.x + rd.x * 2.0 / rd.z) / 9.4, 0.0, 0.07, iw / 9.4);
      inside *= 1.0 - 0.5 * colm;
      lamp *= 1.0 - colm;
      inside = mix(vec3(0.07), inside, keep);
      lamp = mix(0.04 * MO_litShare, lamp * lit, keep);
    }
    inside *= (1.0 - spand);
    lamp *= 1.0 - spand;
  }

  float F = moF(ndv, core ? MO_coreF : moPod > 0.5 && moPod < 1.5 ? P_boxF : MO_f0 * (apt ? 0.8 : 1.0));
  float side = moSide(n);
  float gain = MO_refl * (core ? MO_coreK : apt ? MO_home : rec ? (home ? MO_homeRec : MO_recK) : 1.0);
  // The lowest colonnade storeys catch more of the open sky.
  vec3 tint = moTint();
  float litK = 1.0, inK = 1.0;
  if (on) {
    if (kind == 2 && q.y < 100.0 && P_Cc > 0.5) gain *= P_gapK;
    if (core) {
      gain *= P_coreK;
      tint = mix(tint, vec3(0.78, 1.0, 1.02), P_coreG);
      env = mix(env, moSat(env, 0.6), P_coreG);
      float lc = max(moLum(env), 1e-4);
      env *= min(0.2 * pow(lc / 0.2, P_coreC) / lc, 2.5);
    }
    if (kind == 1 && q.y < 100.0) {
      // Open sky mirrored at one end of the face, a dark tower at the other.
      bool st = q.x < -74.0 && hzq < 65.0;
      float t = (st ? (64.5 - hzq) / 46.7 : (-1.8 - q.x) / 57.0) + (q.y - 50.0) * 0.006;
      float sw = smoothstep(0.35, 0.6, t);
      float k = mix(P_offNear, P_offSweep, smoothstep(70.0, 150.0, dist));
      vec3 sky = vec3(0.55, 0.62, 0.72) * moHour();
      env = mix(env, max(env, sky), k * (1.0 - sw));
      gain *= P_offK * mix(1.0, mix(2.2, 0.8, sw), k);
    }
    if (apt) gain *= P_homeK;
    if (kind == 7 || kind == 8) gain *= P_hRecK;
  }
  if (moPod > 1.5) { gain = MO_refl * 0.22 * P_voidK * (moPod > 2.2 ? P_farVoid : 1.0); env = mix(env, vec3(0.3, 0.36, 0.45) * moHour(), P_voidSky); }
  else if (moPod > 0.5) { gain = MO_refl * 0.85 * P_boxK * mix(1.0, P_farK, smoothstep(90.0, 160.0, dist)) * (moStraits(q) ? P_stK : 1.0) / max(side, 0.7) * mix(side, 1.0, 0.6); tint = moSat(tint, P_tint); inK = P_boxI; }
  else if (kind == 5 || kind == 6) gain *= mix(MO_lowK, 1.0, smoothstep(20.0, 32.0, q.y));
  vec3 refl = env * tint * F * gain * side * (1.0 + (r2 - 0.5) * MO_paneVar * aa) * (1.0 - 0.2 * spand);
  float reflL = moLum(refl);
  // Interiors show through where the reflection is dark.
  float thru = (1.0 - F) * (1.0 - 0.75 * smoothstep(0.06, 0.3, reflL));
  vec3 back = (inside * MO_inter * inK + vec3(1.0, 0.95, 0.88) * lamp * MO_lights * litK) * thru * mix(vec3(1.0), moTint(), 0.6);
  vec3 col = refl + back + vec3(0.004, 0.0045, 0.005);
  // A band of dark louvres across the upper colonnade.
  if (kind == 5 && moPod < 0.5) {
    float band = moIn(q.y, 33.6, 44.0, fw.y) * MO_louvre;
    float sl = moCov(q.y / 0.4, 0.0, 0.45, fw.y / 0.4);
    float fl = moCov(q.y / 4.8, 0.0, 0.08, fw.y / 4.8);
    col = mix(col, vec3(0.008, 0.008, 0.009) + vec3(0.022, 0.021, 0.021) * sl * side + 0.01 * fl, band);
  }
  if (moPod > 1.5 && moPod < 2.5) {
    float sl = moCov(q.y / 0.4, 0.0, 0.45, fw.y / 0.4);
    float fl = moCov(q.y / 4.8, 0.0, 0.1, fw.y / 4.8);
    col = col * 0.6 + (vec3(0.006, 0.006, 0.007) + vec3(0.016, 0.015, 0.015) * sl * side + 0.012 * fl) * P_voidK * (moPod > 2.2 ? P_farVoid : 1.0);
  }
  if (moPod > 2.2 && q.y > 14.0) {
    // Second row of columns and the bronze wall, painted where they are not modelled.
    float hz = abs(q.z - ${f(MID)});
    bool st = q.x < -74.0 && hz < 65.0;
    float u = st ? 64.5 - hz : -1.8 - q.x, bw = st ? 9.34 : 9.5;
    if (!st && u > 38.0 && q.y < 33.6) col = mix(col, moBronze(0.022 * P_wallK, 0.9) * side * moHour() * (0.6 + 0.6 * moCov(q.y / 4.8, 0.15, 1.0, fw.y / 4.8)) * (0.7 + 0.5 * moCov(u / 4.75, 0.08, 1.0, fw.x / 4.75)), 0.8 * P_farWall);
    float cu = (u + rd.x / rd.z * -1.2) / bw;
    float cm = moCov(cu, -0.085, 0.085, fw.x / bw);
    float sh = 0.6 + 0.6 * clamp(0.5 - (fract(cu + 0.5) - 0.5) * 5.0, 0.0, 1.0);
    col = mix(col, vec3(0.95, 1.0, 1.08) * 0.05 * sh * P_innerK * moHour(), cm);
  }
  if (on && core) {
    // Dark band up the core beside the mast.
    float bd = abs(n.x) > 0.5 ? hzq - ${f(O.core[1])} : ${f(O.core[2])} - q.x;
    col *= mix(1.0, 0.45, (1.0 - smoothstep(2.4, 2.5, bd)) * P_round * step(0.0, bd));
  }
  if (moPod > 0.5 && moPod < 1.5 && !moStraits(q)) {
    // From across the road the box shows a crisp split between open sky and a neighbouring tower.
    float kf = smoothstep(90.0, 160.0, dist) * P_farMix;
    if (kf > 0.0) {
      float t = moAlong(q) + (q.y - 10.0) * 0.008;
      float dk = smoothstep(0.46, 0.5, t);
      float tower = 0.75 + 0.5 * moCov((t * 38.0) / 3.2, 0.0, 0.5, fw.x / 3.2) ;
      float pv = 0.92 + 0.16 * r2;
      vec3 skyF = mix(vec3(0.62, 0.68, 0.78), vec3(0.42, 0.5, 0.64), smoothstep(0.0, 24.0, q.y)) * P_farSky;
      vec3 dkF = vec3(0.035, 0.07, 0.16) * tower * (0.7 + 0.8 * moLum(env)) * P_farDark;
      float mull = max(moCov(uv.x / 4.75, -0.02, 0.02, fw.x / 4.75), moCov(q.y / 4.8, -0.03, 0.03, fw.y / 4.8));
      vec3 fc = mix(skyF, dkF, dk) * pv * moHour() * (1.0 - 0.6 * mull) + back * dk * 0.8;
      col = mix(col, fc, kf);
    }
  }
  if (on && (kind == 7 || kind == 8) && q.y < 20.0) col *= mix(1.0, P_hDark, smoothstep(8.0, 15.0, q.y));
  vec3 jc = core ? vec3(0.015, 0.017, 0.02) : vec3(0.012, 0.012, 0.012);
  return mix(col, jc * (0.6 + 0.6 * side), joint * 0.85);
}
`;

export const MO_VERT_PARS = /* glsl */`${U}
uniform highp sampler2D uLmTable;
`;
export const MO_VERT = /* glsl */`
float tm = texelFetch(uLmTable, ivec2(11, int(lmInfo.x + 0.5)), 0).w;
bool day = MO_ON > 0.5 && uLmNight < 0.3;
bool pA = day && P_A > 0.5, pB = pA && P_B > 0.5, pC = pA && P_Cc > 0.5, pD = pA && P_D > 0.5, pE = pA && P_E > 0.5;
int ti = int(tm + 0.5);
bool gone = (ti == 4 && !pA) || (ti == 6 && !pB) || (ti == 7 && !pC) || (ti == 10 && !pD) || (ti == 15 && !pE);
if (day && ti > 0) {
  if (ti == 1 || ((ti == 3 || ti == 8) && pA) || (ti == 11 && pC) || (ti == 14 && pE)) gone = true;
  else if (ti == 13 || ti == 9) { if (pA) transformed.xz += normal.xz * 0.2; }
  else if (ti == 12 || ti == 2 || ti == 8) {
    // Slim the colonnade blades about their floor line.
    float fl = floor(transformed.y / 4.8 + 0.5) * 4.8;
    if (ti == 12 || transformed.y > fl - 0.5) transformed.y = fl + (transformed.y - fl) * (ti == 12 && pA ? P_farThin : MO_thin);
  }
}
if (gone) transformed = vec3(0.0, -50.0, 0.0);
`;

export const MO_PARS = COMMON + /* glsl */`
// Carried from the surface pass to the lighting pass.
vec3 moAdd = vec3(0.0);   // display-linear light added
vec3 moAlb = vec3(0.0);
float moSwap = 0.0;       // share of the engine's light replaced
float moFill = 0.0;       // fill added to solids
float moSolid = 0.0;
float moCap = 0.0;
float moOwn = 0.0;
float moRound = 0.0;   // share of authored cylindrical shading
float moAo = 1.0;
`;

/** Runs before the earlier surface pass, which is skipped in full daylight. */
export const MO_PRE = /* glsl */`
int moC = int(lmU1.z + 0.5);
float moD = moC > 0 && (moC < 50 || moC >= 60) ? moDay() : 0.0;
bool moFar = moC == 34;
if (moFar) moC = 1;
bool moDone = moD > 0.999;
`;
/** Replaces the surface pass for tagged surfaces, or blends over it at dusk. */
export const MO_CODE = /* glsl */`
if (moD > 0.0) {
  vec3 q = moPos(vLmWorld);
  vec3 n = moDir(lmWorldN);
  vec3 V = moDir(normalize(cameraPosition - vLmWorld));
  float ndv = clamp(dot(n, V), 0.0, 1.0);
  vec2 uv = vLmUv;
  vec2 fw = max(fwidth(uv), vec2(1e-4));
  float px = max(fw.x, fw.y);
  float along = abs(n.x) > abs(n.z) ? q.z : q.x;
  float hz = abs(q.z - ${f(MID)});
  lmScanMask *= 1.0 - moD;
  totalEmissiveRadiance *= 1.0 - moD;

  int moP = moC;
  if (moC == 60) { moPod = 1.0; moC = 5; }
  else if (moC == 61) { moPod = 2.0; moC = 5; }
  else if (moC == 62) moC = 9;
  else if (moC == 73) moC = 25;
  else if (moC >= 70) moC = 11;
  else if ((moC == 5 || moC == 6) && P_A > 0.5 && q.x < -1.0 && hz > 17.0 && (q.x < -74.0 || hz > 78.0)) moPod = moZone(q) > 0.5 ? 1.0 : 2.4;
  bool on = P_A > 0.5;
  float dist = distance(vLmWorld, cameraPosition);
  if (moP == 63) {
    // Frosted glass balustrade with a pale handrail.
    float v = fract(q.y / 3.6) * 3.6;
    vec3 e = moEnv(q, reflect(-V, n), 2.0);
    vec3 c = mix(vec3(0.13, 0.14, 0.15) * moHour(), e * 0.5, 0.55) * mix(0.8, 1.1, smoothstep(0.2, 1.3, v));
    float post = moCov(along / 1.8, -0.015, 0.015, px / 1.8);
    c = mix(c, c * 0.5, post);
    c = mix(c, vec3(0.22) * moHour(), smoothstep(1.24, 1.28, v));
    moAdd = c * P_balK * mix(moSide(n), 1.0, 0.5);
    moSwap = moD;
    if (moDone) { diffuseColor.rgb = vec3(0.5); metalnessFactor = 1.0; roughnessFactor = 0.1; lmOcc = 1.0; }
  } else if (moC <= 10) {
    vec2 cell = t1.xy;
    if (moC >= 9) cell.x /= 3.0;
    if (moC == 4) cell.x *= MO_corePane;
    float seed = t4.y + vLmInfo.z;
    vec3 col = moGlass(moC, q, n, V, uv, fw, cell, seed, moHand(n, lmTg));
    if (moC == 1 && moFar) {
      // Sunshades painted on the farthest LOD.
      float sb = moCov(uv.y / cell.y, -0.12, 0.14, fw.y / cell.y);
      col = mix(col, moBronze(0.07 * MO_metal, 0.7 * MO_warm) * (0.5 + 1.6 * max(dot(n, moSun()), 0.0)) * moHour(), sb);
    }
    if (moC >= 9 && t5.x > 0.5) {
      // Frames painted on far LODs.
      vec2 bg = uv / t1.xy;
      float st = floor(lmH(vec2(floor(bg.x), seed)) * 3.0);
      float by = (bg.y + st) / 3.0;
      float boxed = step(lmH(vec2(floor(bg.x), floor(by)) + seed * 1.7), t1.w);
      float frm = max(moCov(bg.x, -0.05, 0.05, fw.x / t1.x), moCov(by, -0.025, 0.025, fw.y / t1.y / 3.0)) * boxed;
      col = mix(col, moBronze(0.1, MO_homeWarm) * moSide(n) * MO_frame, frm);
    }
    moAdd = col;
    moSwap = moD;
    if (moDone) { diffuseColor.rgb = vec3(0.5); metalnessFactor = 1.0; roughnessFactor = 0.1; lmOcc = 1.0; }
  } else if (moC == 25) {
    // Glazed canopy: panes in a slim dark grid, lit through from above.
    vec2 cp = q.xz / vec2(2.4, 2.4);
    float cw = max(fwidth(q.x), fwidth(q.z)) / 2.4;
    float grid = max(moCov(cp.x, -0.025, 0.025, cw), moCov(cp.y, -0.025, 0.025, cw));
    float pr = lmH(floor(cp));
    vec3 R = reflect(-V, n);
    // Sky seen through the sheet, with the street mirrored on its underside.
    vec3 thruC = moEnv(q, normalize(vec3(-V.x, 0.5 + 0.5 * -V.y, -V.z)), 3.0);
    vec3 pane = (thruC * vec3(0.8, 0.97, 1.05) * (0.32 + 0.06 * pr) + moEnv(q, normalize(vec3(R.x, 0.12, R.z)), 2.0) * 0.12) * MO_canopy;
    vec3 bar = vec3(0.012, 0.012, 0.013);
    if (moP == 73) {
      // Clear panes in a crisp grid, brighter toward the open edge.
      vec2 sz = vec2(2.35, 1.5);
      bool coreC = q.x < -60.0 && hz > 65.2 && q.y < 5.5;
      bool xs = coreC ? q.x < -78.3 : q.x < -70.0 || (q.x > 20.0 && q.x < 29.5);
      vec2 cc = (xs ? q.zx : q.xz) / sz;
      vec2 ww = max(xs ? fwidth(q.zx) : fwidth(q.xz), vec2(1e-4)) / sz;
      vec2 bw = 0.06 * P_grid / sz;
      grid = max(moCov(cc.x, -bw.x, bw.x, ww.x), moCov(cc.y, -bw.y, bw.y, ww.y));
      float edge = q.x > 20.0 ? (xs ? smoothstep(34.0, 27.0, q.x) : smoothstep(81.5, 89.0, hz)) : xs ? (q.x < -76.0 || hz > 17.8 ? smoothstep(-76.4, -85.0, q.x) : 0.3) : smoothstep(80.0, 89.0, hz);
      if (coreC) edge = 0.3 + 0.7 * max(smoothstep(-78.4, -83.0, q.x), smoothstep(82.0, 86.6, hz));
      float pr2 = lmH(floor(cc) + 3.0);
      vec3 skyC = mix(vec3(moLum(thruC)), thruC, 0.7) * vec3(0.75, 0.98, 1.05) * 0.36 + vec3(0.03, 0.042, 0.048) * moHour();
      vec3 mir = moEnv(q, normalize(vec3(R.x, 0.1 + 0.08 * pr2, R.z)), 1.0);
      vec2 cf = fract(cc);
      float grad = mix(1.0, 0.8 + 0.4 * cf.y, P_canC);
      pane = (skyC * (0.35 + 1.0 * edge) * mix(1.0, 0.85 + 0.3 * pr2, P_canC) * grad * P_frost + mir * vec3(0.75, 1.0, 1.08) * 0.22 * P_mir) * P_sheetK;
      bar = vec3(0.02, 0.022, 0.025) * moHour();
    }
    moAdd = mix(pane, bar, grid);
    moSwap = moD;
    if (moDone) { diffuseColor.rgb = vec3(0.05); metalnessFactor = 0.0; roughnessFactor = 0.5; }
  } else if (moC < 40) {
    vec3 alb = vLmColor.rgb;
    float sheen = 0.0, fill = 1.0, bump = 0.0;
    float W = MO_warm, K = MO_metal;
    if (moP >= 70) {
      moOwn = 1.0;
      if (moP == 71) { alb = vec3(0.97, 0.99, 1.03) * MO_col * 0.7 * P_innerK; moCap = 1.0; moRound = 1.0; moAo = 0.55; }
      else if (moP == 72) { alb = moBronze(0.07 * P_slabK, 0.6 * MO_warm); sheen = 0.5; moAo = 0.7; }
      else if (moP == 75) { alb = vec3(0.3) * P_stayK; fill = 2.0; }
      else if (moP == 76) { alb = vec3(0.07, 0.072, 0.078) * P_fascia; sheen = 1.0; }
      else if (moP == 74) {
        vec2 pc = vec2(along / 1.5, q.y / 4.8);
        float pj = max(moCov(pc.x, -0.012, 0.012, px / 1.5), moCov(pc.y, -0.006, 0.006, px / 4.8));
        alb = moBronze(0.06 * P_wallK, 1.2) * (1.0 - 0.45 * pj);
        sheen = 0.4;
      }
      else if (moP == 77) {
        // Bronze cladding in tall panels.
        vec2 sz = vec2(1.8, 3.6);
        vec2 pc = vec2(along, q.y) / sz;
        float pj = max(moCov(pc.x, -0.025, 0.025, fw.x / sz.x), moCov(pc.y, -0.012, 0.012, fw.y / sz.y));
        float pr = lmH(floor(pc)) - 0.5;
        float big = lmN(vec2(along * 0.15, q.y * 0.06)) - 0.5;
        alb = moBronze(0.07 * P_cladK, P_cladW) * (1.0 + 0.1 * pr * P_joint2 + 0.3 * big) * (1.0 - 0.3 * pj * P_joint2);
        // Each face of a mass takes its own share of light.
        moAo = mix(1.0, abs(n.x) > 0.5 ? (n.x < 0.0 ? 1.2 : 0.6) : 0.85, P_faceK);
        sheen = 0.8;
      }
      else if (moP == 78 || moP == 79) {
        bool dr = moP == 79;
        alb = vec3(0.97, 0.99, 1.03) * MO_col * (dr ? P_drumK : P_pierK);
        float j = moCov(q.y / 3.6, -0.006, 0.006, px / 3.6);
        alb *= 1.0 - 0.3 * j;
        moCap = 1.0; moRound = dr ? 0.0 : 1.0;
        moAo = mix(0.75, 1.0, smoothstep(0.0, 2.0, q.y)) * mix(1.0, 0.6, smoothstep(9.0, 15.0, q.y));
        if (dr) moAo *= mix(1.0, abs(n.x) > 0.5 ? (n.x < 0.0 ? 1.2 : 0.5) : 0.65, P_faceK);
      }
      else if (moP == 84) {
        // Curved metal panels on the drum.
        vec2 rel = vec2(q.x - 51.0, hz - 83.7);
        float arc = atan(rel.x, rel.y) * 3.2;
        vec2 pc = vec2(arc / 2.5, q.y / 3.6);
        float pj = max(moCov(pc.x, -0.015, 0.015, px / 1.6), moCov(pc.y, -0.01, 0.01, px / 3.2));
        alb = vec3(0.97, 0.99, 1.03) * MO_col * P_barK * (1.0 - 0.25 * pj) * (0.97 + 0.06 * lmH(floor(pc)));
        moCap = 1.0; moRound = 1.0;
        moAo = mix(0.7, 1.0, smoothstep(0.0, 2.5, q.y)) * mix(1.0, 0.6, smoothstep(12.0, 18.0, q.y));
      }
      else if (moP == 80) {
        alb = vec3(0.06, 0.058, 0.056) * P_underK;
        float sl = moCov(along / 0.6, 0.0, 0.2, px / 0.6);
        alb *= 1.0 - 0.25 * sl;
      }
      else if (moP == 81) {
        alb = moBronze(0.03 * P_bladeK, P_warmB) * (n.y < -0.5 ? 0.7 : 1.0); sheen = 0.25; moAo = 0.7;
        if (abs(n.y) > 0.5) {
          // Open grille of slats.
          float g = (abs(q.x + 82.4) < 6.0 && hz < 70.0 ? q.x : q.z) / 0.45;
          float gw = max(fwidth(q.x), fwidth(q.z)) / 0.45;
          alb *= mix(1.0, 0.45 + 1.3 * moCov(g, 0.0, 0.4, gw), P_grille);
        }
      }
      else if (moP == 82) { alb = moBronze(0.05 * P_noseK, P_warmB); sheen = 0.5; }
      else if (moP == 83) { alb = vec3(0.16) * P_paleK; }
    } else if (moC == 11 || moC == 12) {
      // Smooth painted columns.
      float grain = lmN(vec2(along * 0.7, q.y * 0.2)) - 0.5;
      alb = vec3(0.95, 0.99, 1.06) * MO_col * (1.0 + grain * 0.04);
      if (on && moC == 11) {
        alb *= mix(P_podCol, P_farCol, smoothstep(90.0, 160.0, dist));
        moRound = 1.0;
        if (q.y < 44.0) moAo = mix(1.0, 0.6, smoothstep(26.0, 42.0, q.y));
      }
      float j = moCov(q.y / 4.8, -0.003, 0.003, px / 4.8);
      alb *= 1.0 - 0.3 * j;
      alb *= mix(0.8, 1.0, smoothstep(0.0, 1.2, q.y));
      moCap = 1.0; fill = 1.2;
    } else if (moC == 13) { alb = moBronze(0.05 * K * MO_bladeK * (P_A > 0.5 ? mix(P_bladeK, P_farBlade, smoothstep(90.0, 160.0, distance(vLmWorld, cameraPosition))) : 1.0), 0.8 * W); sheen = 1.0; }
    else if (moC == 14) { alb = on ? moBronze(0.07 * K * P_bladeK, P_warmB) : moBronze(0.07 * K, 0.7 * W); sheen = 1.0; }
    else if (moC == 15) {
      alb = moBronze(0.04 * K, 0.7 * W); sheen = 0.3;
      float sl = moCov(along / 0.3, 0.0, 0.4, px / 0.3);
      alb *= 0.8 + 0.4 * sl;
    }
    else if (moC == 16) { alb = moBronze(0.04 * K, 0.5 * W); sheen = 0.4; }
    else if (moC == 17) { alb = moBronze(0.035 * K, 0.5 * W); sheen = 0.4; }
    else if (moC == 18 || moC == 19 || moC == 31) {
      // Finely fluted shafts.
      bool mast = moC == 18;
      vec2 ctr = mast ? vec2(${f(O.mast[0])}, ${f(O.mast[1])}) : vec2(${f(O.stair[0])}, ${f(O.stair[1])});
      vec2 rel = vec2(q.x, hz) - ctr;
      float half_ = mast ? 2.2 : 3.2;
      vec2 rr = vec2(rel.x, rel.y - clamp(rel.y, -half_, half_));
      float arc = atan(rr.x, rr.y) * 2.2 + rel.y * sign(rel.x + 1e-4);
      bool shaft = length(rr) < 3.2;
      float fx = (shaft ? arc : along) / 0.3;
      float fl = moCov(fx, 0.0, 0.4, px / 0.3);
      float band = moCov(q.y / 4.8, 0.0, 0.02, px / 4.8);
      alb = mast ? moBronze(0.03 * MO_mast * (on ? P_mastK : 1.0), on ? 1.2 * P_warmB : 0.9 * W) : moBronze(0.12 * MO_stair, 1.3 * W);
      alb *= (1.0 - 0.5 * fl) * (1.0 - 0.5 * band);
      bump = (fract(fx) - 0.5) * 0.6 * (1.0 - smoothstep(0.3, 1.0, px / 0.3));
      sheen = 1.0;
    }
    else if (moC >= 20 && moC <= 22) {
      // Residential frames in bronze cladding panels.
      float l = moC == 20 ? 0.11 : moC == 21 ? 0.08 : 0.09;
      vec2 pc = vec2(along / 1.8, q.y / 1.2);
      float pj = max(moCov(pc.x, -0.01, 0.01, px / 1.8), moCov(pc.y, -0.012, 0.012, px / 1.2)) * step(abs(n.y), 0.5);
      float pr = lmH(floor(pc)) - 0.5;
      alb = moBronze(l * MO_frame, MO_homeWarm) * (1.0 + 0.12 * pr) * (1.0 - 0.4 * pj);
      sheen = moC == 22 ? 0.4 : 0.8; fill = MO_homeFill;
    }
    else if (moC == 23) { alb = moBronze(0.08 * K, 1.0 * W); sheen = 0.8; }
    else if (moC == 24) { alb = vec3(0.05, 0.052, 0.056) * K; sheen = 0.8; }
    else if (moC == 26) { alb = vec3(0.12); sheen = 0.8; }
    else if (moC == 27) {
      alb = vec3(0.07, 0.07, 0.072);
      float sl = moCov(q.x / 0.4, 0.0, 0.3, px / 0.4);
      alb *= 1.0 - 0.3 * sl;
    }
    else if (moC == 28) { alb = vec3(0.04, 0.041, 0.043); sheen = 0.5; }
    else if (moC == 29) { alb = moBronze(0.06 * K, 0.4 * W); sheen = 0.3; }
    else if (moC == 30) {
      // Dark fluted cladding in the notch beside the core.
      float fx = along / 0.3;
      float fl = moCov(fx, 0.0, 0.45, px / 0.3);
      float band = moCov(q.y / 4.8, 0.0, 0.03, px / 4.8);
      alb = moBronze(0.03 * MO_mast, 0.8 * W) * (1.0 - 0.5 * fl) * (1.0 - 0.5 * band);
      sheen = 0.7;
    }
    else if (moC == 32) {
      float sl = moCov(uv.y / max(t1.y, 0.3), 0.0, t1.z, fw.y / max(t1.y, 0.3));
      alb = mix(vec3(0.015), moBronze(0.08 * K, 0.8 * W), sl);
    }
    else if (moC == 33) { alb = vec3(0.12, 0.118, 0.115); }
    moSolid = moD;
    moFill = fill;
    moAlb = alb;
    if (sheen > 0.0) {
      vec3 R = reflect(-V, normalize(n + vec3(-n.z, 0.0, n.x) * bump));
      R = normalize(vec3(R.x, abs(R.y) * 0.5 + 0.2, R.z));
      float graze = pow(1.0 - ndv, 3.0);
      vec3 e = moSat(moEnv(q, R, 5.0), 0.3);
      float vis = mix(1.0, 0.4 + 0.6 * lmBakeSky, lmBakeOn);
      moAdd = alb * e * sheen * MO_sheen * (0.6 + 1.4 * graze * MO_edge) * (n.y < -0.5 ? 0.5 : 1.0) * vis;
    }
    // The engine lights a neutral probe; the finish is applied after lighting.
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5), moD);
    roughnessFactor = mix(roughnessFactor, 0.7, moD); metalnessFactor *= 1.0 - moD;
    normal = normalize(mix(normal, normalize(lmN0 + lmTg * bump), moD));
    lmOcc = mix(lmOcc, 1.0, moD);
    lmS1.z = mix(lmS1.z, 0.7, moD);
  } else {
    // Interiors behind clear glass.
    float lvl = q.y - vLmInfo.z;
    float bay = lmN(vec2((q.x + q.z) / 11.0, 3.0));
    vec3 col;
    if (moC == 46) col = t2.rgb * 1.2 * min(lmU0.y, 2.0);
    else if (moC <= 42 && abs(n.y) < 0.5) {
      float H = 6.4, W = H * 1.75;
      float st = floor(lvl / H);
      float img = st > 0.5 ? 1.0 : moC == 42 ? (q.x > 20.0 ? 2.0 : 3.0) : 0.0;
      col = moRoom(img, vec2(along / W + st * 0.37, 0.03 + 0.94 * fract(lvl / H)), log2(max(px * 512.0 / W, 1.0)));
      if (moC == 41) col *= vec3(1.1, 1.0, 0.9);
    } else if (n.y < -0.5) {
      float line = moCov(q.x / 3.0, 0.47, 0.53, px / 3.0) * moCov(q.z / 6.0, 0.2, 0.8, px / 6.0);
      col = vec3(0.04, 0.04, 0.04) + vec3(1.0, 0.92, 0.82) * line * 1.6;
    } else if (n.y > 0.5) col = vLmColor.rgb * 0.12;
    else col = vLmColor.rgb * 0.25 * (0.7 + 0.5 * smoothstep(0.0, 4.0, lvl));
    col *= (0.6 + 0.8 * bay) * vLmInfo.y;
    moAdd = col * MO_lobby * (on ? (q.x < 0.0 ? (hz < 18.0 ? P_linkI : P_lobI) : P_hLobI) : 1.0) + vec3(0.006, 0.006, 0.0065);
    if (on && moC == 46) moAdd *= P_lampK;
    if (on && q.x < 0.0) { float li = max(moLum(moAdd), 1e-4); moAdd *= min(0.04 * pow(li / 0.04, P_lobC) / li, 3.0); }
    moSwap = moD;
    if (moDone) {
      diffuseColor.rgb = vec3(0.02); metalnessFactor = 0.0; roughnessFactor = 0.8;
      totalEmissiveRadiance = vec3(0.0);
#ifdef SR_LIT
      srIndoorMix = 1.0; srLocalIrradiance = vec3(0.0); srWetMask = 0.0;
#endif
    }
  }
}
`;

export const MO_LIT = /* glsl */`
if (moSwap > 0.0) {
  float k = 1.0 - moSwap;
  reflectedLight.directDiffuse *= k; reflectedLight.indirectDiffuse *= k;
  reflectedLight.directSpecular *= k; reflectedLight.indirectSpecular *= k;
  totalEmissiveRadiance += moScene(moAdd) * moSwap;
}
if (moSolid > 0.0) {
  vec3 probe = max(material.diffuseContribution, vec3(1e-3));
  vec3 dir = reflectedLight.directDiffuse / probe, ind = reflectedLight.indirectDiffuse / probe;
  vec3 n = moDir(lmWorldN);
  if (moOwn > 0.5) {
    // Added pieces carry no baked light of their own.
    ind = vec3(0.2, 0.21, 0.23) * (0.85 + 0.3 * n.y + 0.25 * dot(n, normalize(vec3(-0.7, 0.0, 0.7)))) * P_ownK;
    dir = min(dir, vec3(0.8)) * P_sunK;
  }
  // Soft fill from the street and sky, so shaded faces keep their form.
  vec3 fillDir = normalize(vec3(-0.7, 0.35, -0.6));
  float wrap = max(0.6 + MO_form * dot(n, fillDir), 0.1);
  float skyv = mix(vLmColor.a, 0.45 + 0.55 * lmBakeSky, lmBakeOn);
  vec3 fill = vec3(0.94, 0.98, 1.05) * MO_fill * moFill * wrap * skyv * (n.y < -0.5 ? 0.75 : 1.0);
  vec3 tot = moSat(ind, 0.6) * MO_amb + dir * MO_sun + fill * moHour();
  if (moRound > 0.0) {
    // Light from the open street wraps round each column.
    vec3 V = moDir(normalize(cameraPosition - vLmWorld));
    vec3 L = normalize(vec3(V.x, 0.0, V.z) + vec3(-V.z, 0.0, V.x) * 0.9 + 1e-4);
    float w = 0.5 + 0.5 * dot(n, L);
    tot *= mix(1.0, 0.45 + 1.1 * w * w, P_form);
  }
  tot *= mix(1.0, moAo, P_ao);
  vec3 o = moAlb * tot;
  if (moCap > 0.0) {
    // Hold sunlit columns below chalk white.
    float l = max(moLum(o), 1e-4);
    o *= 1.0 / (1.0 + l * 1.6) * 1.15;
  }
  o += moAdd;
  vec3 res = moScene(o);
  float k = 1.0 - moSolid;
  reflectedLight.directDiffuse *= k; reflectedLight.indirectDiffuse *= k;
  reflectedLight.directSpecular *= k; reflectedLight.indirectSpecular *= k;
  totalEmissiveRadiance += res * moSolid;
}
`;

export const MO_GLASS_PARS = COMMON + 'vec3 moAdd = vec3(0.0); float moA = 0.0; float moK = 0.0;\n';
export const MO_GLASS = /* glsl */`
int moC = int(lmU1.z + 0.5);
moK = moC > 0 ? moDay() : 0.0;
if (P_A > 0.5 && moK > 0.5 && abs(lmU1.w - 3.0) < 0.5) discard;
if (moK > 0.0) {
  vec3 q = moPos(vLmWorld);
  vec3 V = moDir(normalize(cameraPosition - vLmWorld));
  vec3 n = moDir(lmWorldN);
  if (dot(n, V) < 0.0) n = -n;
  float ndv = clamp(dot(n, V), 0.0, 1.0);
  vec2 uv = vLmUv, fw = max(fwidth(uv), vec2(1e-4));
  if (moC == 52 || abs(n.y) > 0.5) {
    vec3 env = moEnv(q, reflect(-V, n), 2.0);
    float F = moF(ndv, 0.08);
    moAdd = env * F * MO_refl * 0.5;
    moA = clamp(0.12 + F * 0.8, 0.0, 0.8);
  } else {
    bool home = q.x > 20.0;
    bool up = moC == 51;
    if (up && P_A > 0.5 && !home && q.x < -1.0 && abs(q.z - ${f(MID)}) > 17.0 && (q.x < -74.0 || abs(q.z - ${f(MID)}) > 78.0)) moPod = moZone(q) > 0.5 ? 1.0 : 2.0;
    if (up) {
      // Upper panes read as the same curtain wall as the storeys above them.
      moAdd = moGlass(5, q, n, V, uv, fw, vec2(2.0, 4.8), q.z > 0.0 ? 7.0 : 20.0, moHand(n, lmTg)); moA = 0.96;
    } else {
      float F = moF(ndv, MO_f0 * 0.7);
      vec3 R = reflect(-V, n);
      float hz = abs(q.z - ${f(MID)});
      float open = hz < 18.0 && !home ? 1.0 : moOpen(R, n, home ? 5.0 : 6.0, (home ? ${f(R.base)} : ${f(O.lobby)}) - q.y);
      vec3 refl = moEnv(q, R, 1.0) * moTint() * F * MO_refl * moSide(n) * MO_mirror * (P_A > 0.5 ? (home ? P_hLobK : hz < 18.0 ? P_linkK : P_lobK) : 1.0) * open;
      vec2 g = uv / vec2(2.0, 3.8), w = fw / vec2(2.0, 3.8);
      float joint = max(moCov(g.x, -0.018 * MO_joint, 0.018 * MO_joint, w.x), moCov(g.y, -0.012 * MO_joint, 0.012 * MO_joint, w.y));
      moA = clamp(0.3 + F * 0.6 + moLum(refl) * 2.0 + (P_A > 0.5 ? P_lobA : 0.0), 0.0, 0.92);
      moAdd = mix(refl + vec3(0.004, 0.0045, 0.005), vec3(0.012), joint);
      moA = mix(moA, 1.0, joint);
    }
  }
}
`;
export const MO_GLASS_LIT = /* glsl */`
if (moK > 0.0) {
  float a2 = clamp(mix(diffuseColor.a, moA, moK), 0.04, 0.98);
  vec3 o = mix(reflectedLight.indirectSpecular * diffuseColor.a, moScene(moAdd), moK);
  reflectedLight.indirectSpecular = o / a2;
  diffuseColor.a = a2;
}
`;

