// Night light for the tower lobbies and their feet, laid over the street-level lighting in the tower
// shader: a gold band of rooms at street level under quieter galleries, and cooler cladding outside.
import * as THREE from 'three';
import { FLOOR } from './forecourt';
import { ORIGIN } from './layout';

const BASE = { on: 1, gain: 1.0, contrast: 1.35, warm: 0.85, pier: 0.6, photo: 0.8, vary: 1.0, foot: 0.92, gold: 0.6, upper: 0.8, cool: 0.3, spare: 0 };
const KEYS = Object.keys(BASE) as (keyof typeof BASE)[];
const L = BASE;
export const rblUniforms = { uRbl: { value: [0, 1, 2].map((i) => new THREE.Vector4(L[KEYS[i * 4]], L[KEYS[i * 4 + 1]], L[KEYS[i * 4 + 2]], L[KEYS[i * 4 + 3]])) } };

const f = (n: number) => n.toFixed(3);

export const RBL_PARS = /* glsl */`
uniform vec4 uRbl[3];
${KEYS.map((k, i) => `#define RBL_${k.toUpperCase()} uRbl[${i >> 2}].${'xyzw'[i & 3]}`).join('\n')}
vec3 rblLamp(float k) { return rlTemp(RBL_WARM + 0.15 - 0.25 * smoothstep(0.3, 1.4, k)); }
// Pulls light toward the gold of the lobbies, more strongly on the ground storey.
vec3 rblGrade(vec3 c, float y, float yg) {
  float hi = smoothstep(yg - 0.6, yg + 0.4, y);
  vec3 g = rlN1(vec3(1.0, 0.62, 0.1)) * bayL(c);
  return mix(c, g, RBL_GOLD * (1.0 - 0.5 * hi)) * mix(1.0, RBL_UPPER, hi);
}
vec3 rblLit(float k) { return rblLamp(k) * k; }
vec3 rblDeep(vec3 c) { float l = max(bayL(c), 1e-4); return c * (pow(l / 0.45, RBL_CONTRAST) * 0.45 / l); }
float rblPlateId(float style, float r) {
  if (style < 0.5 || style > 4.5) return r < 0.4 ? 0.0 : r < 0.7 ? 4.0 : 3.0;
  if (style < 1.5) return r < 0.4 ? 1.0 : r < 0.75 ? 8.0 : 7.0;
  if (style < 2.5) return r < 0.5 ? 5.0 : r < 0.8 ? 0.0 : 6.0;
  if (style < 3.5) return r < 0.5 ? 2.0 : 9.0;
  return r < 0.35 ? 10.0 : r < 0.7 ? 11.0 : 6.0;
}
// Ground storey: lit openings between dark timber piers under a bright cove.
vec3 rblGround(vec2 p, float H, float w, float seed, float style) {
  float pitch = 6.0, id = floor(p.x / pitch), x = p.x - id * pitch;
  float r = lmH(vec2(id, seed + 11.0)), r2 = fract(r * 17.0);
  float sc = rlScallop(p.x, 1.5, H - p.y, 2.4);
  float slat = 1.0 - 0.4 * rlCov(p.x / 0.3, 0.0, 0.14, w / 0.3);
  vec3 c = rlN1(vec3(1.0, 0.7, 0.48)) * rblLit(0.12 + 1.5 * sc) * 0.75 * slat;
  float oh = H - 0.45, a = 0.7, b = pitch - 0.7;
  float open = rlBox(x, a, b, w) * rlBox(p.y, -1.0, oh, w);
  vec2 q = vec2((x - a) / (b - a), p.y / oh);
  if (r2 > 0.5) q.x = 1.0 - q.x;
  vec3 ph = rlPlate(rblPlateId(style, r), vec2(0.12 + 0.76 * clamp(q.x, 0.0, 1.0), 0.1 + 0.78 * clamp(q.y, 0.0, 1.0)), vec2((b - a) / 0.76, oh / 0.78), w, rblLamp(0.8), 0.6);
  ph *= mix(1.0, 0.7 + 0.7 * r2, RBL_VARY) * (0.85 + 0.3 * q.y);
  c = mix(c, ph * 1.05, open * RBL_PHOTO);
  c += rblLit(1.6) * rlBox(p.y, oh + 0.12, oh + 0.24, w) * rlBox(x, a, b, w);
  return c * (0.6 + 0.4 * smoothstep(0.0, 0.5, p.y));
}
// Upper storeys: white gallery fronts over warmly washed recesses, broken by columns.
vec3 rblUpper(vec2 p, float w, float seed) {
  float st = p.y / 3.6, fl = floor(st), y = p.y - fl * 3.6;
  float bayU = p.x / 6.0, id = floor(bayU), x = fract(bayU) * 6.0;
  float r = lmH(vec2(id + seed * 13.0, fl + 4.0));
  float par = rlBox(y, 0.0, 1.3, w);
  float sc = rlScallop(x, 1.5, 3.4 - y, 1.8);
  float rec = (0.15 + 1.7 * sc) * mix(1.0, 0.45 + 1.1 * r, RBL_VARY);
  vec3 back = rlN1(vec3(1.0, 0.72, 0.5)) * rblLit(rec) * 0.85;
  float door = rlBox(x, 3.9, 5.0, w) * rlBox(y, 1.0, 3.0, w);
  back = mix(back, r > 0.6 ? rblLit(1.1) : vec3(0.04, 0.035, 0.03), door);
  float pk = 0.45 + 0.5 * smoothstep(0.0, 1.3, y);
  vec3 c = mix(back, rblLit(pk), par);
  c += rblLit(1.4) * rlBox(y, 3.3, 3.42, w);
  c = mix(c, rblLit(0.55), rlCov(bayU, 0.0, 0.05, w / 6.0));
  return mix(c, rblLit(0.55), smoothstep(0.6, 1.6, w));
}
vec3 rblWall(vec2 p, float H, float w, float seed, float style) {
  float yg = min(4.4, H * 0.55) - 0.5;
  return p.y < yg ? rblGround(p, yg, w, seed, style) : rblUpper(vec2(p.x, p.y - yg), w, seed);
}
vec3 rblCeil(vec2 p, float w) {
  float e = (0.5 - abs(fract(p.x / 6.0) - 0.5)) * 6.0;
  float k = mix(0.3 + 1.4 * exp(-max(e - 0.4, 0.0) / 0.8), 0.18, 1.0 - rlBox(e, 0.4, 9.0, w));
  float strip = rlCov(p.y / 3.0, 0.5, 0.03, w / 3.0) * rlBox(e, 1.0, 9.0, w);
  return rblLit(k) + rlTemp(0.3) * (strip * 1.6 + rlDots(p, vec2(3.0, 3.0), 0.18, w) * 2.5);
}

bool rblTower(int kind, inout vec3 o) {
  vec3 P = vLmWorld - vec3(${ORIGIN.map(f).join(', ')});
  if (length(P.xz - RL_PAV) < 6.4 && P.y < 10.5) return true;
  vec2 l;
  int i = rlFront(P, l);
  if (i < 0) return true;
  vec3 D = normalize(vLmWorld - cameraPosition), N = rlV.yzw;
  float w = rlB.w;
  int pat = int(rlU.x + 0.5);
  vec4 A = rlLA[i], B = rlLB[i], C = rlLC[i], Cn = rlLD[i], G = rlLG[i];
  vec3 n = vec3(dot(N.xz, A.zw), N.y, dot(N.xz, B.xy));
  vec3 d = vec3(dot(D.xz, A.zw), D.y, -dot(D.xz, B.xy));
  float H = C.z - ${f(FLOOR)}, y = P.y - ${f(FLOOR)}, dep = B.z - l.y, seed = float(i);
  float zone = 0.85 + 0.3 * exp(-rlSq((l.x - G.y) / 12.0)) + 0.3 * RBL_VARY * (lmN(vec2(l.x / 12.0, seed * 3.0)) - 0.5);
  float trans = 1.0 - 0.2 * pow(1.0 - clamp(d.z, 0.0, 1.0), 4.0);
  vec3 refl = rlGlass(D, vec3(B.x, 0.0, B.y), vec2(l.x / 1.85, P.y / 2.2));
  if (kind == 21) {
    vec3 size = vec3(C.y - C.x, H, B.w);
    vec4 h = rlRoom(vec2(l.x - C.x, y), rlEase(d, 0.9), size);
    vec3 c = h.w == 1.0 ? rblCeil(h.xz, w * 1.5) : h.w == 2.0 ? rlFloor(h.xz, -d.y, w * 2.0) : h.w == 0.0 ? rblWall(h.xy, H, w, seed, G.x) : rblWall(h.zy, H, w, seed + 1.0, G.x);
    float mun = max(rlCov(l.x / 1.85, 0.0, 0.035, w / 1.85), rlCov((P.y - 3.9) / 2.2, 0.0, 0.03, w / 2.2));
    o = rlOut(rblGrade(rblDeep(c * zone), h.y, min(4.4, H * 0.55)) * RL_LOBBY * RBL_GAIN) * trans * (1.0 - 0.85 * mun) + refl;
    return true;
  }
  if (kind == 25) { if (dep > 0.25) o = rblGrade(o, y, min(4.4, H * 0.55)); return true; }
  if (kind == 24) {
    float yg = min(4.4, H * 0.55), zg = B.w - min(3.0, B.w * 0.35);
    float edge = min(l.x - C.x, C.y - l.x);
    bool shell = rlU.y < 1.05 && (pat == 0 || pat == 2) && (dep > B.w - 0.08 || edge < 0.05) && abs(n.y) < 0.5;
    vec3 c;
    if (shell) {
      bool end = abs(n.x) > 0.7;
      c = rblWall(end ? vec2(dep + 1.0, y) : vec2(l.x - C.x, y), H, w, seed + (end ? 1.0 : 0.0), G.x);
      c *= 0.6 + 0.4 * smoothstep(0.0, 1.5, end ? B.w - dep : edge);
    } else if (pat == 1 && !(dep > zg - 0.7 && y < H - 0.1)) {
      c = rblCeil(vec2(l.x - C.x, dep), w);
    } else if (abs(rlU.y - 1.1) < 0.01 && abs(n.y) < 0.5) {
      float gy = mod(y - yg + 0.5, 3.6);
      float k = 0.45 + 0.6 * smoothstep(0.0, 1.2, gy);
      if (y < yg - 0.55 || abs(n.z) < 0.95) k = 0.2 + 0.8 * clamp(0.5 + 0.4 * n.z - 0.6 * n.x, 0.0, 1.0) + 0.5 * exp(-abs(yg - 0.5 - y) / 1.2);
      c = rblLit(k);
    } else {
      o = rlOut(rblGrade(o, y, yg) * RBL_GAIN);
      return true;
    }
    o = rlOut(rblGrade(rblDeep(c * zone), y, yg) * RL_LOBBY * RBL_GAIN) * trans + refl * 0.3;
    return true;
  }
  // Exterior: cooler cladding, a little grazing light up the piers and gold spill under the walkway canopy.
  vec3 fix = rlTemp(RL_WARM * 0.7);
  vec3 a = mix(vec3(bayL(vLmColor.rgb)), vLmColor.rgb, 0.6);
  vec3 add = vec3(0.0);
  float px = rlPierX(i, l.x);
  if (abs(n.y) < 0.5 && abs(px) < 0.9 && pat == 1 && P.y > 0.95 && P.y < C.z) {
    float up = max(P.y - 1.0, 0.0);
    float q = n.z > 0.7 ? px : l.y + 0.4;
    add += fix * 1.3 * exp(-rlSq(q / (0.18 + up * 0.13))) * exp(-up / 5.0) * RBL_PIER;
  }
  if (n.z > 0.7 && pat == 1 && rlU.w > 2.0 && P.y > C.z - 0.05 && dep < 0.0) add += fix * 0.35 * exp(-(P.y - C.z) / 0.6) * RBL_PIER;
  if (abs(n.y) < 0.5 && pat == 0 && rlB.z < 0.3 && P.y > 1.0) add += fix * 0.5 * exp(-max(Cn.w - P.y, 0.0) / 2.5) * clamp(0.6 - 0.5 * n.x, 0.0, 1.0) * RBL_PIER;
  vec3 base = o * RBL_FOOT;
  if (i != 3 && i != 5) {
    base = mix(base, rlN1(vec3(0.95, 0.97, 1.0)) * bayL(base), RBL_COOL * smoothstep(4.2, 5.2, P.y));
    if (abs(l.x - Cn.x) > Cn.y && P.y < 4.3 && abs(n.y) < 0.5) add += rlN1(vec3(1.0, 0.62, 0.14)) * 0.5 * exp(-max(4.3 - P.y, 0.0) / 1.8) * exp(-max(-dep, 0.0) / 3.0);
  }
  o = rlOut(base + a * add * 1.7 * RL_FOOT);
  return true;
}
bool rblTowerPass(int kind, out vec3 o) {
  bool hit = rlTower(kind, o);
  if (hit && RBL_ON > 0.5) rblTower(kind, o);
  return hit;
}
`;

/** Wraps the street-level tower lighting so the lobby pass runs after it. */
export const rblTowerLit = (lit: string) => lit.replace('rlTower(bayKind, rlo)', 'rblTowerPass(bayKind, rlo)');
