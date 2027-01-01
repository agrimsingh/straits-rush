// How the glass of the three towers takes daylight: mirrored sky and neighbours under a blue coating, each face and
// volume in its own tone, with shade in the steps between volumes. Runs inside the landmark's existing facade shaders
// and leaves the night look alone apart from the invented crown sign.
import * as THREE from 'three';
import { F1, F2, F3, ORIGIN, T1, T3, type TowerFrame } from './layout';
import { ENV_R, ENV_Y0, ENV_Y1, envMap } from './mbfc-light-maps';

export const ML_UNIFORMS = { uMlEnv: { value: envMap() as THREE.Texture } };
/** Lift of lobby interiors by day. */
export const ML_LOBBY = '1.6';

const f = (v: number) => v.toFixed(3);
const w2 = (p: readonly number[]) => `vec2(${f(p[0] + ORIGIN[0])}, ${f(p[1] + ORIGIN[2])})`;
const ax = (F: TowerFrame) => { const o = F.at(0, 0), p = F.at(1, 0); return `vec2(${(p[0] - o[0]).toFixed(5)}, ${(p[1] - o[1]).toFixed(5)})`; };
/** The towers the glass mirrors, as turned boxes. */
const box = (F: TowerFrame, s0: number, t0: number, s1: number, t1: number, h: number) => {
  const c = F.at((s0 + s1) / 2, (t0 + t1) / 2);
  return { c: w2(c), a: ax(F), e: `vec2(${f((s1 - s0) / 2)}, ${f((t1 - t0) / 2)})`, h };
};
const BOXES = [box(F1, 0, 2, 46, 50, 165), box(F2, -2, -2, 52, 42, 238), box(F3, 1, 1, 59, 59, 232)];

const g4 = (v: number) => v.toFixed(4);
const fr = (F: TowerFrame) => { const o = F.at(0, 0), p = F.at(1, 0); return `vec4(${g4(o[0] + ORIGIN[0])}, ${g4(o[1] + ORIGIN[2])}, ${g4(p[0] - o[0])}, ${g4(p[1] - o[1])})`; };

/** Directions of the slanted returns of Tower 3's wings, wound as their walls are. */
const RETURNS = [T3.wingA(0), T3.wingB(0)].flatMap((r) => {
  const area = r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
  const w = area < 0 ? r.slice().reverse() : r;
  return w.map((p, i) => { const q = w[(i + 1) % w.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; })
    .filter(([x, y]) => Math.abs(x) > 0.01 && Math.abs(y) > 0.01);
});

/** Shared by the opaque and glass materials. */
export const ML_COMMON = /* glsl */`
float mlL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Display-linear colour to scene radiance.
vec3 mlScene(vec3 c) {
  vec3 y = max(c, 0.0), lo = min(y, 0.85);
  vec3 s = pow(0.3334 * lo / (1.0 - 0.9927 * lo), vec3(0.6897)) * 1.08 + max(y - 0.85, 0.0) * 3.0;
#ifdef SR_LIT
  return s * (srBound ? 1.0 / max(srExposure, 0.5) : 0.6);
#else
  return s * 0.6;
#endif
}
float mlCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = max(hi - lo, 0.0);
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float mlIn(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  return clamp((min(x + 0.5 * w, hi) - max(x - 0.5 * w, lo)) / w, 0.0, 1.0);
}
// Separation of faces, shade in steps, shade between towers, gain.
const vec4 uMfA = vec4(1.4, 1.3, 1.4, 1.1);
// Floor lines, interior, cyan, mirrored neighbours.
const vec4 uMfB = vec4(1.2, 1.0, 0.85, 1.0);
// Pane breakup, vertical gradient, crown screen, sheen.
const vec4 uMfC = vec4(1.0, 1.4, 1.0, 1.0);
vec4 mfFrame(int tw) { return tw == 0 ? ${fr(F1)} : tw == 1 ? ${fr(F2)} : ${fr(F3)}; }
vec2 mfLoc(vec4 F, vec2 d) { return vec2(d.x * F.z + d.y * F.w, -d.x * F.w + d.y * F.z); }
vec2 mfWorld(vec4 F, vec2 d) { return vec2(d.x * F.z - d.y * F.w, d.x * F.w + d.y * F.z); }
vec3 mfCoat(float l, float cool) {
  float k = clamp(uMfB.z - cool, 0.0, 1.0);
  vec3 deep = mix(vec3(0.2, 0.95, 3.4), vec3(0.14, 1.05, 2.6), k), pale = mix(vec3(0.26, 1.02, 2.7), vec3(0.25, 1.22, 1.6), k);
  vec3 h = mix(deep, pale, smoothstep(0.05, 0.32, l));
  vec3 c = h / mlL(h) * l;
  float pk = max(c.b, c.g);
  return pk > 0.8 ? mix(c, vec3(l), clamp((pk - 0.8) / pk, 0.0, 0.5)) : c;
}
float mfRoll(float l) { return l < 0.3 ? l : 0.3 + (l - 0.3) / (1.0 + (l - 0.3) * 2.5); }
// Tone of a face by the way it turns in its tower's plan: north, east, south, west.
float mfTurn(int tw, vec2 ln) {
  vec4 t = tw == 0 ? vec4(1.22, 0.66, 0.62, 0.52) : tw == 1 ? vec4(1.05, 0.8, 0.66, 0.6) : vec4(1.0, 0.78, 0.5, 0.72);
  float x = ln.x > 0.0 ? t.y : t.w, y = ln.y < 0.0 ? t.x : t.z;
  vec2 w = ln * ln;
  return (x * w.x + y * w.y) / max(w.x + w.y, 1e-4);
}
`;

export const ML_PARS = ML_COMMON + /* glsl */`
uniform sampler2D uMlEnv;
vec3 mlDay = vec3(0.0);
float mlSwap = 0.0, mlSpec = 0.3;
// Distance along a ray to a turned box, or -1. side returns which face was hit and where.
float mlBox(vec3 o, vec3 r, vec2 c, vec2 a, vec2 e, float h, out vec2 hit) {
  vec2 b = vec2(-a.y, a.x), d = o.xz - c;
  vec2 lo = vec2(dot(d, a), dot(d, b)), lr = vec2(dot(r.xz, a), dot(r.xz, b));
  lr = vec2(abs(lr.x) < 1e-4 ? 1e-4 : lr.x, abs(lr.y) < 1e-4 ? 1e-4 : lr.y);
  vec2 t0 = (-e - lo) / lr, t1 = (e - lo) / lr;
  vec2 tn = min(t0, t1), tf = max(t0, t1);
  float t = max(tn.x, tn.y), tt = min(tf.x, tf.y);
  hit = vec2(0.0);
  if (t > tt || t < 6.0) return -1.0;
  float y = o.y + r.y * t;
  if (y > h || y < 0.0) return -1.0;
  vec2 q = lo + lr * t;
  hit = vec2(tn.x > tn.y ? q.y : q.x, tn.x > tn.y ? 1.0 : 0.0);
  return t;
}
// Brightness of what the glass mirrors: about 1 for open sky, less for neighbouring towers.
float mlEnv(vec3 p, vec3 r, float lod) {
  vec2 o = p.xz - vec2(130.0, 380.0);
  float hl = max(length(r.xz), 0.05);
  vec2 d = r.xz / hl;
  float b = dot(o, d), t = -b + sqrt(max(b * b - dot(o, o) + ${f(ENV_R * ENV_R)}, 0.0));
  vec2 hp = o + d * t;
  float y = p.y + r.y / hl * t;
  float u = atan(hp.x, -hp.y) / 6.28318;
  float v = (y - ${f(ENV_Y0)}) / ${f(ENV_Y1 - ENV_Y0)};
  vec4 c = textureLod(uMlEnv, vec2(u, clamp(v, 0.002, 0.998)), lod);
  float e = mlL(c.rgb * 2.0) / 0.72;
  // The other towers of the complex.
  float best = 1e4; vec2 bh = vec2(0.0);
  ${BOXES.map((B) => `{ vec2 hh; float tb = mlBox(p, r, ${B.c}, ${B.a}, ${B.e}, ${f(B.h)}, hh); if (tb > 0.0 && tb < best) { best = tb; bh = hh; } }`).join('\n  ')}
  if (best < 1e3) {
    float yy = p.y + r.y * best;
    float fl = mlCov(yy / 4.3, 0.0, 0.3, 0.2 + best * 0.002);
    e = (bh.y > 0.5 ? 0.55 : 0.36) * (0.88 + 0.4 * fl) * (0.8 + 0.4 * yy / 240.0);
  }
  return e;
}
// Invented stand-in for the crown signs of Tower 3: x a row of blocks, y a ring to their right.
// uv runs from -1 to 1 over a 20 x 6.6 m patch.
vec2 mlSign(vec2 uv, vec2 fw) {
  float bx = (uv.x + 0.9) / 1.3 * 6.0, bw = max(fw.x / 1.3 * 6.0, 0.04);
  float blk = mlIn(bx, 0.0, 6.0, bw) * mlIn(uv.y, -0.4, 0.4, fw.y) * mlCov(bx, 0.12, 0.88, bw);
  float rr = length((uv - vec2(0.7, 0.0)) * vec2(3.03, 1.0));
  return vec2(blk, mlIn(rr, 0.3, 0.75, max(fw.y, 0.03)));
}
// Tone of the volume at q and the shade its neighbours throw on it. x tone, y openness.
vec2 mfForm(int tw, vec2 q, vec2 ln, float y, float w) {
  float tone = 1.0, open = 1.0;
  bool N = ln.y < -0.7, S = ln.y > 0.7, E = ln.x > 0.7, W = ln.x < -0.7;
  float near = 1e3;
  if (tw == 0) {
    float k = clamp(y / 125.0, 0.0, 1.0);
    bool annex = q.y < 4.3 || q.x > 42.7;
    tone = annex ? 0.98 : 1.0;
    if (annex && !N && !E) open = 0.4;
    if (!annex && y < 128.0) {
      if (N) near = (8.0 + 5.5 * k) - q.x;
      if (E) near = q.y - (39.5 - 4.5 * k);
    }
  } else if (tw == 1) {
    bool upper = (q.y < -0.2 || q.x < -0.2) && q.x > -3.3 && q.y < 30.3;
    bool lower = !upper && (q.x < -3.3 || q.y > 40.9 || (q.x < 0.0 && q.y > 30.3));
    tone = upper ? 1.08 : lower ? 0.9 : 0.94;
    if (upper && (E || S)) open = 0.5;
    if (lower && (E || (N && q.y > 2.0))) open = 0.5;
    if (!upper && !lower && N && y < 200.0) near = q.x - (47.0 - 10.0 * clamp(y / 200.0, 0.0, 1.0));
    if (upper && W && y < 165.0) near = (5.0 + 6.0 * clamp(y / 160.0, 0.0, 1.0)) - q.y;
    if (!upper && !lower && S && y < 170.0) near = q.x - (46.0 - 9.0 * clamp(y / 165.0, 0.0, 1.0));
  } else {
    float k = clamp(y / 232.0, 0.0, 1.0);
    float eA = 50.0 - 8.5 * k, eB = ${g4(T3.size)} - (50.0 - 9.0 * k);
    bool inside = q.x > 1.0 && q.y > 1.0 && q.x < ${g4(T3.size - 1)} && q.y < ${g4(T3.size - 1)};
    if (inside && y < 213.0) {
      vec2 m = q.x > q.y ? q : q.yx;
      if (abs(ln.x) > 0.99 || abs(ln.y) > 0.99) { tone = 0.72; near = min(abs(m.x - eA), abs(m.y - eB)); }
      else open = 0.6;
    } else tone = q.x + q.y < ${g4(T3.size)} ? 1.04 : 0.92;
  }
  // A crisp dark joint, then a softer falloff.
  float d = max(near, 0.0);
  open *= 1.0 - 0.75 * (1.0 - smoothstep(0.6, 1.4 + w, d));
  open *= mix(0.62, 1.0, smoothstep(0.0, 9.0, d));
  return vec2(tone, open);
}
// How much open sky a wall sees past the other towers of the complex.
float mfSky(vec3 p, vec3 n) {
  float o = 1.0;
  ${[[F1, 24, 26, 180], [F2, 25, 20, 240], [F3, 30, 30, 235]].map(([F, s, t, h]) => {
    const c = (F as TowerFrame).at(s as number, t as number);
    return `{ vec2 d = vec2(${g4(c[0] + ORIGIN[0])}, ${g4(c[1] + ORIGIN[2])}) - p.xz; float r = length(d);
    if (r > 48.0) { float face = max(dot(n.xz, d / r), 0.0); float up = smoothstep(${g4((h as number) + 10)}, ${g4((h as number) - 60)}, p.y);
      o *= 1.0 - 0.45 * face * face * up * (1.0 - smoothstep(60.0, 170.0, r)); } }`;
  }).join('\n  ')}
  return o;
}
// Daylight leaving a glazed face.
float mfMirror(int tw, vec3 p, vec3 n, vec3 V, vec2 tilt, float lod, float w, out float cool) {
  vec4 F = mfFrame(tw);
  vec2 q = mfLoc(F, p.xz - F.xy), ln = mfLoc(F, normalize(n.xz + 1e-5));
  float y = p.y - ${g4(ORIGIN[1])};
  vec3 t = normalize(vec3(-n.z, 0.0, n.x) + 1e-5);
  vec3 R = reflect(-V, normalize(n + t * tilt.x + vec3(0.0, tilt.y, 0.0)));
  float over = 0.0;
  #ifdef SR_LIT
  if (srBound) over = clamp(srOvercast, 0.0, 1.0);
  #endif
  vec2 fm = mfForm(tw, q, ln, y, w);
  float turn = mfTurn(tw, ln) * fm.x;
  float light = max(mix(0.85, turn, uMfA.x), 0.2);
  float e = mix(1.0, mlEnv(p, R, lod), uMfB.w * mix(0.55, 0.8, smoothstep(0.5, 1.0, turn)));
  e = mix(e, 0.85, over * 0.6);
  float along = dot(q, vec2(-ln.y, ln.x));
  float g = mix(0.72, 1.22, smoothstep(10.0, 210.0, y)) * (1.0 + 0.12 * sin(along / 22.0 + float(tw) * 2.0 + ln.x * 3.0));
  g = mix(1.0, g, uMfC.y);
  g *= 1.0 + uMfC.w * 0.3 * (lmN(vec2(along / 60.0 + R.x * 2.0 + float(tw) * 7.0, y / 90.0 + R.z * 2.0)) - 0.5);
  float open = max(mix(1.0, fm.y, uMfA.y), 0.15) * max(mix(1.0, mfSky(p, n), uMfA.z), 0.3);
  cool = (1.0 - smoothstep(0.5, 1.1, turn)) * 0.35 + (tw == 2 ? 0.1 : 0.0);
  // The south return of the Tower 1 annex stays in shade but keeps its detail.
  if (tw == 0 && q.x > 42.2 && ln.y > 0.7) {
    float into = smoothstep(42.5, 49.0, q.x);
    return 0.034 * mix(0.8, 1.1, into) * mix(0.9, 1.15, smoothstep(10.0, 130.0, y)) * mix(1.0, e, 0.3);
  }
  return 0.27 * e * light * g * open * uMfA.w;
}
// Outward normal of the wall a modelled member hangs on, from its position along that wall.
vec3 mfMemberN(int tw, float seed, vec3 p, float u, vec3 n) {
  vec4 F = mfFrame(tw);
  vec2 q = mfLoc(F, p.xz - F.xy), ln = mfLoc(F, n.xz);
  float best = 1e9; vec2 dir = vec2(1.0, 0.0);
  for (int i = 0; i < 8; i++) {
    vec2 d = i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(-1.0, 0.0) : i == 2 ? vec2(0.0, 1.0) : i == 3 ? vec2(0.0, -1.0)
      : i == 4 ? vec2(-0.9767, -0.2143) : i == 5 ? vec2(0.9767, 0.2143) : i == 6 ? vec2(0.7071, -0.7071) : vec2(-0.7071, 0.7071);
    float e = abs(dot(q, d) - u);
    if (e < best) { best = e; dir = d; }
  }
  if (seed > 33.5) {
    // The slanted returns of Tower 3.
    ${RETURNS.map(([x, y]) => `{ vec2 d = vec2(${g4(x)}, ${g4(y)}); float e = abs(dot(q, d) - u); if (e < best) { best = e; dir = d; } }`).join('\n    ')}
  }
  if (best < 1.5) ln = vec2(-dir.y, dir.x);
  else if (dot(ln, ln) < 0.25) ln = normalize(mfLoc(F, cameraPosition.xz - p.xz));
  vec2 o = normalize(mfWorld(F, ln));
  return vec3(o.x, 0.0, o.y);
}
`;

/** Daylight on the curtain wall. */
export const ML_DAY = /* glsl */`
float mlOn = 1.0 - smoothstep(0.1, 0.6, uLmNight);
if (mlOn > 0.0) {
  int tw = P0.y < 20.0 ? 0 : P0.y < 30.0 ? 1 : 2;
  float r2 = lmH(id + seed + 21.7), r3 = lmH(id + seed + 33.1);
  vec2 tilt = ((vec2(r2, r3) - 0.5) * 0.016 + (f - 0.5) * vec2(0.004, 0.01)) * paneAA * uMfC.x + wave * 0.025;
  vec3 toEye = cameraPosition - vLmWorld;
  float dist = max(length(toEye), 1.0), px = max(fw.x, fw.y);
  float lod = clamp(log2(max(px / dist * 700.0, 1.0)), 0.0, 6.0);
  float cool;
  float M = mfMirror(tw, vLmWorld, lmWorldN, toEye / dist, tilt, lod, px, cool);
  float lc = uMfB.x;
  // Rooms and blinds behind the glass, in runs of a few panes.
  float run = lmH(vec2(floor(g.x / 3.0 + row * 3.0), id.y) + seed + 3.3);
  float seen = 1.0 - smoothstep(0.15, 0.4, gf.y);
  float gl = M * (1.0 + (r3 - 0.5) * 0.12 * paneAA * uMfC.x + (run - 0.5) * 0.1 * seen * uMfB.y);
  float ins = (inter - 0.55) * 0.04 + 0.02 * blind;
  if (!crown) gl += ins * uMfB.y * (0.5 + M * 2.0);
  // One crisp line per floor, two on louvred faces; Tower 3 keeps a paler slab band.
  float lw = max(gf.y * 0.8, 0.01);
  float per = nl > 1.5 ? 2.0 : 1.0;
  float ly = (g.y - at) * per;
  float ln1 = mlCov(ly, -0.05 * per, 0.07 * per, lw * per);
  float l;
  if (tw == 2 && P6.y > 1.2) {
    float sb = mlCov(g.y, 0.04, 0.26, lw);
    l = gl * (0.94 + 0.3 * lc * sb) * (1.0 - 0.4 * min(lc, 1.5) * mlCov(g.y, 0.26, 0.38, lw));
  } else {
    float sb = mlCov(g.y, 0.0, 0.2, lw);
    l = gl * 1.06 * (1.0 - (tw == 1 ? 0.22 : 0.14) * lc * sb) * (1.0 - 0.45 * min(lc, 1.5) * ln1);
  }
  l *= 1.0 - 0.35 * max(mull, mlCov(g.x, -0.04, 0.04, gf.x) * 0.7);
  if (plant) l = M * 0.62 * (0.8 + 0.4 * mlCov(g.y * 6.0, 0.0, 0.45, gf.y * 6.0));
  if (lines2) {
    float yy = uv.y - P5.x;
    l *= 1.0 - 0.6 * max(mlIn(yy, 1.0, 1.9, fw.y), mlIn(yy, 2.8, 3.7, fw.y)) * mlCov(g.x, 0.12, 0.88, gf.x);
  }
  if (annex) {
    vec2 q = mfLoc(mfFrame(0), vLmWorld.xz - mfFrame(0).xy);
    float below = ${g4(T1.annexRoof(50.3, 0))} + 0.16 * (q.x - 50.3) + 0.14 * q.y - uv.y;
    l *= 1.0 - 0.35 * mlIn(below, 0.8, 3.6, fw.y) * (0.6 + 0.4 * mlCov(below / 0.9, 0.0, 0.5, fw.y / 0.9));
  }
  mlDay = mfCoat(mfRoll(max(l, 0.0)), cool);
  mlSwap = mlOn;
}
`;

/** Daylight on the modelled shades, mullions and blades, drawn toward the glass behind them. */
export const ML_METAL = /* glsl */`
float mlOnM = 1.0 - smoothstep(0.1, 0.6, uLmNight);
if (mlOnM > 0.0) {
  vec3 toEye = cameraPosition - vLmWorld;
  float dist = max(length(toEye), 1.0);
  if (lmU0.y > 0.5) {
    int mk = int(lmU0.y - 0.5) * 10;
    float sd = uMb[mk].y;
    int tw = sd < 20.0 ? 0 : sd < 30.0 ? 1 : 2;
    vec3 wn = mfMemberN(tw, sd, vLmWorld, vLmUv.x, lmWorldN);
    float cool;
    float M = mfMirror(tw, vLmWorld, wn, toEye / dist, vec2(0.0), 1.5, dist * 0.0015, cool);
    float far = smoothstep(25.0, 110.0, dist);
    float k = lmU0.z > 0.5 ? 0.82 : 1.0 - 0.42 * min(uMfB.x, 1.5);
    k *= lmWorldN.y < -0.5 ? 0.9 : 1.0;
    mlDay = mfCoat(mfRoll(M * k), cool);
    mlSwap = mlOnM * mix(0.6, 1.0, far);
    // Thin members glint in dashes from afar.
    mlSpec = 0.3 * (1.0 - far);
  } else if (vLmWorld.y > ${g4(ORIGIN[1] + 12)}) {
    // Blades on the leaning edges read as dark joints.
    int tw = mnTower(vLmWorld);
    if (tw >= 0) {
      vec3 wn = normalize(vec3(toEye.x, 0.0, toEye.z));
      float cool;
      float M = mfMirror(tw, vLmWorld, wn, toEye / dist, vec2(0.0), 2.0, 0.5, cool);
      mlDay = mfCoat(mfRoll(M * 0.55), cool);
      mlSwap = mlOnM * 0.85;
    }
  }
}
`;

/** The crown sign's surface and its light after dark. */
export const ML_SIGN = /* glsl */`
    vec2 sg = mlSign(uv, fw);
    float ink = max(sg.x, sg.y);
    float sub = 0.6 + 0.4 * max(mlCov(uv.y * 1.5 + 0.2, 0.0, 0.4, max(fw.y * 1.5, 0.08)), mlCov(uv.x * 14.0, 0.3, 0.7, max(fw.x * 14.0, 0.1)));
    col = tint * 0.25 + vec3(0.12) * sg.x + vec3(0.07, 0.01, 0.0) * sg.y;
    f0 = tint * refl * (1.0 - ink) * nightK + 0.03;
    glassK = 1.0 - ink; rough = mix(0.4, 0.07, glassK);
    emit = P3.rgb * sg.x * sub + vec3(1.4, 0.16, 0.05) * sg.y;
    float halo = exp(-max(abs(uv.y) - 0.4, 0.0) * 4.0) * (1.0 - smoothstep(0.8, 1.0, abs(uv.x)));
    bayE = (vec3(1.0, 0.97, 0.95) * sg.x * sub * 3.5 + vec3(1.0, 0.1, 0.04) * sg.y * 7.0 + mix(vec3(0.9, 0.9, 1.0), vec3(1.0, 0.2, 0.1), smoothstep(0.35, 0.6, uv.x)) * halo * 0.15) * uBayB.x;
`;

/** Sign patches, the far crown and the terrace under the Tower 1 crown. */
export const ML_KIND = /* glsl */`
{
  float on = 1.0 - smoothstep(0.1, 0.6, uLmNight);
  if (on > 0.0 && (kind == 7 || kind == 3 || kind == 8 || (kind == 5 && P2.x > 100.0))) {
    vec3 toEye = cameraPosition - vLmWorld;
    float dist = max(length(toEye), 1.0), cool;
    int tw = kind == 7 ? 2 : 0;
    vec3 wn = kind == 8 || abs(lmWorldN.y) > 0.7 ? normalize(vec3(toEye.x, 0.0, toEye.z)) : lmWorldN;
    float M = mfMirror(tw, vLmWorld, wn, toEye / dist, vec2(0.0), 1.5, 0.5, cool);
    vec3 c = mfCoat(mfRoll(M), cool);
    if (kind == 7) {
      vec2 sg = mlSign(uv, fw);
      c = mix(c * 0.95, vec3(0.78, 0.8, 0.82), sg.x * 0.9);
      c = mix(c, vec3(0.8, 0.1, 0.04), sg.y);
    } else if (kind == 5) {
      // Pale soffit and back wall of the open terrace.
      float hy = clamp((uv.y - P2.x) / cell.y, 0.0, 1.0);
      c = mix(vec3(0.08, 0.1, 0.12), vec3(0.3, 0.32, 0.34), smoothstep(0.2, 0.9, hy)) * (0.8 + 0.3 * lmH(vec2(floor(uv.x / 6.7), 2.0)));
    } else if (kind == 8) c *= 0.6;
    else c *= 0.85 * (0.8 + 0.3 * glassK);
    mlDay = c; mlSwap = on;
  }
}
`;

/** The glazed screen of the Tower 1 crown by day. */
export const ML_SCREEN = /* glsl */`
vec3 mfDay = vec3(0.0); float mfSwap = 0.0;
`;
export const ML_SCREEN_CODE = /* glsl */`
if (dark < 1.0) {
  vec4 F = mfFrame(0);
  vec2 q = mfLoc(F, vLmWorld.xz - F.xy);
  vec2 ln = mfLoc(F, normalize(lmWorldN.xz + 1e-5));
  if (dot(ln, q - vec2(21.0, 27.0)) < 0.0) ln = -ln;
  vec2 wn = mfWorld(F, ln);
  bool outside = dot(wn, cameraPosition.xz - vLmWorld.xz) > 0.0;
  float turn = max(mix(0.85, mfTurn(0, ln), uMfA.x), 0.2);
  vec2 bg = vLmUv / vec2(3.0, 4.3), bw = fwidth(bg);
  float grid = max(mlCov(bg.x, -0.07, 0.07, bw.x), mlCov(bg.y, -0.08, 0.08, bw.y));
  float h = vLmWorld.y - ${g4(T1.soffit + ORIGIN[1])};
  vec2 d = vec2(vLmUv.x, h) / vec2(8.0, 8.6); float dw = (fwidth(vLmUv.x) + fwidth(vLmUv.y)) / 8.0;
  float brace = max(mlCov(d.x + d.y, -0.03, 0.03, dw), mlCov(d.x, -0.03, 0.03, dw));
  float cellv = mix(0.8 + 0.4 * lmH(floor(bg)), 1.0, smoothstep(0.6, 1.5, bw.x));
  float l = 0.27 * turn * 0.85 * uMfA.w * cellv * (1.0 - 0.6 * grid) * (1.0 - 0.25 * brace);
  mfDay = mfCoat(mfRoll(l), (1.0 - smoothstep(0.5, 1.1, turn)) * 0.35);
  mfSwap = (1.0 - smoothstep(0.1, 0.6, uLmNight)) * uMfC.z;
  if (outside) diffuseColor.a = mix(diffuseColor.a, 0.93, mfSwap);
  else mfSwap = 0.0;
}
`;
export const ML_SCREEN_LIT = /* glsl */`
if (mfSwap > 0.0) {
  float keep = 1.0 - mfSwap;
  reflectedLight.directDiffuse *= keep; reflectedLight.indirectDiffuse *= keep;
  reflectedLight.directSpecular *= mix(1.0, 0.3, mfSwap); reflectedLight.indirectSpecular *= keep;
  totalEmissiveRadiance = totalEmissiveRadiance * keep + mlScene(mfDay) * mfSwap;
}
`;

/** Closes the lit pass. */
export const ML_LIT = /* glsl */`
if (mlSwap > 0.0) {
  // Keep a trace of the scene's own light so cast shadows still read.
  float keep = 1.0 - mlSwap;
  reflectedLight.indirectSpecular *= keep;
  reflectedLight.indirectDiffuse *= keep;
  reflectedLight.directDiffuse *= mix(1.0, 0.12, mlSwap);
  reflectedLight.directSpecular *= mix(1.0, mlSpec, mlSwap);
  totalEmissiveRadiance = totalEmissiveRadiance * keep + mlScene(mlDay) * mlSwap;
}
`;
