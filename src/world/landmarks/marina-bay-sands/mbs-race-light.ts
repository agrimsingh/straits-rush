// Night light at street level along Bayfront Avenue: the podium frontage, the link bridge, the tower feet,
// their forecourts and the modelled lobbies. Light gathers around fittings, cladding keeps its neutral
// grey and the rooms show their own geometry. Runs inside the two existing resort shaders.
import * as THREE from 'three';
import { bayLit } from './baylook';
import { CANOPY, FLOOR, FOOTS, LINK_FRONTS, LOBBIES, PORTE, SOUTH } from './forecourt';
import { LOBBY_PAV, ORIGIN, P2d } from './layout';
import { BAYS, CANOPY_Y, FLOOR as PFLOOR, hasRoom, LOW, UPPER } from './podium-front';
import { DROP, ENTRANCES, LINK_A, LINK_B, LINK_HW, LINK_ROOF, LINK_T0, LINK_T1, LINK_Y } from './podium-plan';

const BASE = {
  on: 1, gain: 1, warm: 0.65, spare: 0,
  amb: 0.15, wash: 1.2, spill: 1.2, room: 1.15,
  upper: 1.1, upon: 0.4, photo: 0.6, canopy: 1,
  bridge: 1, portal: 1.4, art: 1, keep: 0.25,
  lobby: 1.4, lphoto: 0.3, foot: 0.68, uplight: 1,
  lwarm: 0.7, knee: 1.0, seam: 1, other: 1,
  contrast: 1.25, side: 0.8, head: 1, board: 1,
};
type Look = typeof BASE;
const KEYS = Object.keys(BASE) as (keyof Look)[];
const u = Array.from({ length: KEYS.length / 4 }, () => new THREE.Vector4());
const apply = (l: Look) => u.forEach((v, i) => v.set(l[KEYS[i * 4]], l[KEYS[i * 4 + 1]], l[KEYS[i * 4 + 2]], l[KEYS[i * 4 + 3]]));
/** `?racelight=off` restores the earlier street-level lighting. */
const off = typeof location !== 'undefined' && new URLSearchParams(location.search).get('racelight') === 'off';
apply(off ? { ...BASE, on: 0 } : BASE);
export const rlUniforms = { uRl: { value: u } };

const f = (n: number) => n.toFixed(3);
const v2 = (c: readonly number[]) => `vec2(${c.map(f).join(', ')})`;
const v3 = (c: readonly number[]) => `vec3(${c.map(f).join(', ')})`;
const v4 = (c: readonly number[]) => `vec4(${c.map(f).join(', ')})`;
const arr = (name: string, xs: string[]) => `const vec4 ${name}[${xs.length}] = vec4[${xs.length}](${xs.join(', ')});`;

const COMMON = /* glsl */`
uniform vec4 uRl[${u.length}];
${KEYS.map((k, i) => `#define RL_${k.toUpperCase()} uRl[${i >> 2}].${'xyzw'[i & 3]}`).join('\n')}
vec4 rlU = vec4(0.0), rlV = vec4(0.0);
vec3 rlCol = vec3(0.0), rlRay = vec3(0.0, 0.0, 1.0);
// x baked light, y baked sky visibility, z metalness, w metres per pixel.
vec4 rlB = vec4(0.0, 1.0, 0.0, 0.0);
float rlSq(float x) { return x * x; }
float rlBell(float x) { return exp(-x * x); }
// Antialiased periodic band of half width h around c.
float rlCov(float x, float c, float h, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - c + h) + vec2(-0.5, 0.5) * w;
  vec2 i = floor(s) * 2.0 * h + min(fract(s), 2.0 * h);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float rlBox(float x, float a, float b, float w) { w = max(w, 1e-4); return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0); }
vec3 rlN1(vec3 c) { return c / max(bayL(c), 1e-4); }
// Lamp colour of unit luminance: 0 neutral white, 1 amber.
vec3 rlTemp(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 a = vec3(0.96, 0.98, 1.0), b = vec3(1.0, 0.78, 0.54), c = vec3(1.0, 0.58, 0.28);
  return rlN1(t < 0.5 ? mix(a, b, t * 2.0) : mix(b, c, t * 2.0 - 1.0));
}
vec3 rlAmb() { return rlN1(vec3(1.0, 0.95, 0.9)); }
vec3 rlOut(vec3 c) { return bayCap(c * RL_GAIN, RL_KNEE, RL_KNEE * 1.7); }
// Deepens the shadows inside rooms around a mid tone.
vec3 rlDeep(vec3 c) { float l = max(bayL(c), 1e-4); return c * (pow(l / 0.5, RL_CONTRAST) * 0.5 / l); }
// Jointed panels; a multiplier on albedo.
float rlPanels(vec2 p, vec2 cs, vec2 w, float vary) {
  vec2 g = p / cs, gw = w / cs;
  float s = max(rlCov(g.x, 0.0, 0.018 / cs.x, gw.x), rlCov(g.y, 0.0, 0.018 / cs.y, gw.y));
  float res = 1.0 - smoothstep(0.2, 0.7, max(gw.x, gw.y));
  return (1.0 + (lmH(floor(g) + 7.0) - 0.5) * vary * res) * (1.0 - 0.55 * RL_SEAM * s);
}
// Row of scalloped washes. u along, d metres from the fitting line.
float rlScallop(float u, float pitch, float d, float reach) {
  d = max(d, 0.0);
  float q = (fract(u / pitch) - 0.5) * pitch;
  return exp(-rlSq(q / (0.25 + d * 0.45))) * exp(-d / reach);
}
float rlDots(vec2 p, vec2 pitch, float r, float w) {
  vec2 q = (fract(p / pitch) - 0.5) * pitch;
  float avg = min(1.0, 3.14 * r * r / (pitch.x * pitch.y));
  return mix(1.0 - smoothstep(r - w, r + w, length(q)), avg, smoothstep(0.1, 0.5, w / min(pitch.x, pitch.y)));
}
float rlPool(vec2 p, vec2 pitch, float k) { vec2 q = (fract(p / pitch) - 0.5) * pitch; return exp(-dot(q, q) / k); }
// A photographed interior laid flat on a wall, at unit mean and pulled toward the lamp colour.
vec3 rlPlate(float id, vec2 p, vec2 size, float w, vec3 lamp, float tint) {
  if (phOn() < 0.5) return lamp * 0.8;
  vec3 c = phPlate(id, p, vec2(w / size.x, 0.0), vec2(0.0, w / size.y)) / 0.27;
  float l = max(bayL(c), 1e-3);
  return mix(min(c / l, vec3(3.0)), lamp, tint) * pow(l, 1.15);
}
// Virtual room behind glazing. o on the opening in metres, d ray (along, up, in). Face: 0 back, 1 ceiling, 2 floor, 3 side.
vec4 rlRoom(vec2 o, vec3 d, vec3 size) {
  vec3 p = vec3(clamp(o, vec2(0.0), size.xy), 0.0);
  vec3 r = vec3(abs(d.x) < 1e-3 ? 1e-3 : d.x, abs(d.y) < 1e-3 ? 1e-3 : d.y, max(d.z, 0.08));
  vec3 t = (vec3(r.x > 0.0 ? size.x : 0.0, r.y > 0.0 ? size.y : 0.0, size.z) - p) / r;
  float tm = min(t.x, min(t.y, t.z));
  return vec4(p + r * tm, tm == t.z ? 0.0 : tm == t.y ? (r.y > 0.0 ? 1.0 : 2.0) : 3.0);
}
vec3 rlEase(vec3 d, float k) { float z = max(d.z, 0.15); return vec3(d.x / (1.0 + abs(d.x / z) * k), d.y, max(d.z, 0.2)); }
// Faint reflection of the night street in glazing.
vec3 rlGlass(vec3 D, vec3 N, vec2 cell) {
  float ndv = clamp(-dot(D, N), 0.0, 1.0);
  float F = 0.04 + 0.6 * pow(1.0 - ndv, 4.0);
  float r = lmH(floor(cell) + 3.3);
  vec3 R = reflect(D, N);
  float band = 0.5 + lmN(vec2(atan(R.z, R.x) * 6.0 + r, R.y * 5.0));
  return vec3(0.012, 0.014, 0.02) + vec3(0.10, 0.10, 0.11) * F * band * (0.6 + 0.8 * r);
}
`;

const CAPTURE = /* glsl */`
  rlB = vec4(lmBakeOn * bayL(lmBakeLight), mix(1.0, lmBakeSky, lmBakeOn), t0.y, max(min(length(dFdx(vLmWorld)), length(dFdy(vLmWorld))), 2e-3));
`;

const bodyOf = (old: string) => {
  const k = 'vec3 c = bayShow(src);';
  return old.slice(old.indexOf(k) + k.length, old.indexOf('totalEmissiveRadiance = mix(src'));
};
/** Lays this lighting over the shared night look near the camera and hands back to it with distance. */
const layer = (call: string, old: string) => bayLit(/* glsl */`
    vec3 rlo = vec3(0.0);
    float rlK = RL_ON > 0.5 ? 1.0 - smoothstep(260.0, 420.0, distance(vLmWorld, cameraPosition)) : 0.0;
    bool rlHit = false;
    if (rlK > 0.0) rlHit = ${call};
    if (!rlHit || rlK < 1.0) { ${bodyOf(old)} }
    if (rlHit) { c = mix(c, rlo, rlK); }
`);

// ---------- tower feet and lobbies ----------
const STYLE = ['reception', 'cafe', 'gallery', 'garden', 'arcade', 'grand'];
const fronts = LOBBIES.map((L, i) => {
  const foot = FOOTS[i];
  const half = foot ? foot.half : i < 5 ? LINK_FRONTS[i - 3].half : SOUTH.half;
  const can = foot ? [L.door, CANOPY.half, foot.out, CANOPY.y] : i < 5 ? [L.door, 6.5, 6, CANOPY.y] : [(PORTE.x0 + PORTE.x1) / 2, (PORTE.x1 - PORTE.x0) / 2, PORTE.z1, PORTE.y];
  const piers = foot ? foot.piers : i === 5 ? [-half, -6.5, 6.5, half] : [];
  const pp = Array.from({ length: 8 }, (_, k) => piers[k] ?? 999);
  return {
    A: v4([L.F.o[0], L.F.o[2], L.F.ax[0], L.F.ax[2]]),
    B: v4([L.F.out[0], L.F.out[2], L.z0, L.depth]),
    C: v4([L.x0, L.x1, L.top, half]),
    D: v4(can),
    E: v4(pp.slice(0, 4)), F: v4(pp.slice(4)),
    G: v4([STYLE.indexOf(L.style), L.door, 0, 0]),
  };
});

export const RL_TOWER_PARS = /* glsl */`${COMMON}
${(['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const).map((k) => arr('rlL' + k, fronts.map((q) => q[k]))).join('\n')}
const vec2 RL_PAV = ${v2(LOBBY_PAV)};

// Nearest front and the point in its frame (x along, z outward).
int rlFront(vec3 P, out vec2 l) {
  int best = -1; float bd = 1e9; l = vec2(0.0);
  for (int i = 0; i < 6; i++) {
    vec4 A = rlLA[i], B = rlLB[i], C = rlLC[i];
    vec2 q = P.xz - A.xy;
    vec2 m = vec2(dot(q, A.zw), dot(q, B.xy));
    float reach = i == 5 ? 28.0 : 10.5, wide = i == 5 ? 21.0 : C.w + 2.0;
    if (abs(m.x) > wide || m.y > reach || m.y < B.z - B.w - 0.6 || P.y > max(C.z + 1.6, i == 5 ? 11.0 : 0.0)) continue;
    float d = abs(m.y - B.z) + max(abs(m.x) - C.w, 0.0) * 4.0;
    if (d < bd) { bd = d; best = i; l = m; }
  }
  return best;
}
float rlPierX(int i, float x) {
  float best = 999.0;
  for (int k = 0; k < 4; k++) {
    float a = x - rlLE[i][k], b = x - rlLF[i][k];
    if (abs(a) < abs(best)) best = a;
    if (abs(b) < abs(best)) best = b;
  }
  return best;
}
vec3 rlLobbyLamp(float k) { return rlTemp(RL_LWARM + 0.2 - 0.35 * smoothstep(0.3, 1.4, k)); }

// Stacked atrium galleries: white parapets over timber recesses washed by downlights.
vec3 rlGalleries(vec2 p, float w, float seed) {
  float st = p.y / 3.0, fl = floor(st), y = fract(st) * 3.0;
  float par = rlBox(y, 0.0, 1.75, w), soff = rlBox(y, 2.75, 3.0, w);
  float bayU = p.x / 5.5, id = floor(bayU), bx = fract(bayU) * 5.5;
  float r = lmH(vec2(id + seed * 13.0, fl));
  float door = rlBox(bx, 3.6, 4.7, w);
  float sc = rlScallop(bx + 0.4, 1.375, 2.75 - y, 1.3);
  float rec = (0.22 + 1.9 * sc) * (0.55 + 0.9 * r);
  vec3 timber = rlN1(vec3(1.0, 0.62, 0.36)) * 0.7;
  vec3 back = mix(timber * rlLobbyLamp(rec) * rec, vec3(0.05, 0.04, 0.035) + rlLobbyLamp(1.0) * 0.5 * step(0.7, r), door);
  float pk = 0.35 + 0.4 * smoothstep(0.0, 1.75, y) + 0.3 * rlScallop(bx + 0.4, 1.375, 2.75 - y, 2.5);
  vec3 white = rlLobbyLamp(pk) * pk * (0.94 + 0.12 * lmH(vec2(fl, seed)));
  vec3 c = mix(mix(back, white, par), rlLobbyLamp(0.8) * 0.75, soff);
  return mix(c, rlLobbyLamp(0.5) * 0.5, smoothstep(0.5, 1.5, w));
}
float rlLobbyId(float style) { return style < 0.5 ? 0.0 : style < 1.5 ? 1.0 : style < 2.5 ? 3.0 : style < 3.5 ? 2.0 : style < 4.5 ? 6.0 : 0.0; }

// Timber-lined ground storey under the first gallery.
vec3 rlTimber(vec2 p, float H, float w, float seed, float style) {
  float pitch = 7.5, id = floor(p.x / pitch), x = fract(p.x / pitch) * pitch;
  float r = lmH(vec2(id, seed + 3.0));
  float sc = rlScallop(p.x, 1.875, H - p.y, 2.6);
  float slat = 1.0 - 0.35 * rlCov(p.x / 0.3, 0.0, 0.1, w / 0.3);
  float k = 0.22 + 0.3 * smoothstep(0.0, H, p.y) + 1.8 * sc;
  vec3 c = rlN1(vec3(1.0, 0.66, 0.42)) * 0.6 * rlLobbyLamp(k) * k * slat;
  float oh = min(3.0, H - 0.5);
  if (r < 0.4) {
    float open = rlBox(x, 1.6, 5.9, w) * rlBox(p.y, -1.0, oh, w);
    vec2 q = vec2((x - 1.6) / 4.3, p.y / oh);
    float pid = style < 0.5 || style > 4.5 ? 0.0 : style < 1.5 ? 7.0 : style < 2.5 ? 6.0 : style < 3.5 ? 3.0 : 10.0;
    c = mix(c, rlPlate(pid, vec2(0.15 + q.x * 0.7, 0.12 + q.y * 0.7), vec2(6.0, 4.2), w, rlLobbyLamp(0.8), 0.55) * 1.1, open);
  } else if (r < 0.7) {
    float pan = rlBox(x, 2.0, 5.5, w) * rlBox(p.y, 0.9, oh, w);
    float vein = 0.7 + 0.6 * lmN(p * vec2(1.5, 2.5) + id);
    c = mix(c, rlLobbyLamp(1.0) * 1.05 * vein * rlPanels(p, vec2(0.875, 1.1), vec2(w), 0.2), pan);
  } else {
    c = mix(c, rlLobbyLamp(k) * k * 0.75 * rlPanels(p, vec2(1.5, 3.0), vec2(w), 0.1), rlBox(x, 1.0, 6.5, w) * 0.8);
  }
  return c * (0.6 + 0.4 * smoothstep(0.0, 0.6, p.y));
}
vec3 rlCeil(vec2 p, float w) {
  // Long bays between cross beams, each with a lit cove along the beams.
  float g = p.x / 7.5, e = (0.5 - abs(fract(g) - 0.5)) * 7.5;
  float beam = 1.0 - rlBox(e, 0.5, 9.0, w);
  float k = mix(0.22 + 1.1 * exp(-max(e - 0.5, 0.0) / 0.9) + 0.25 * rlPool(p, vec2(3.75, 3.0), 1.0), 0.2, beam);
  k *= 0.75 + 0.5 * smoothstep(0.0, 8.0, p.y);
  return rlLobbyLamp(k) * k + rlTemp(0.35) * rlDots(p, vec2(3.75, 3.0), 0.16, w) * 3.0;
}
// Polished stone with streaks of reflected light.
vec3 rlFloor(vec2 p, float ndv, float w) {
  float F = 0.1 + 0.7 * pow(1.0 - clamp(ndv, 0.0, 1.0), 3.0);
  float tile = rlPanels(p, vec2(1.2), vec2(w), 0.12);
  float k = (0.35 + 0.45 * rlPool(p, vec2(4.8), 4.0)) * tile;
  float streak = lmN(vec2(p.x * 1.3, p.y * 0.25)) * lmN(vec2(p.x * 0.4 + 5.0, p.y * 0.1));
  return rlLobbyLamp(k) * k * 0.8 + rlLobbyLamp(1.0) * F * (0.25 + 1.6 * streak) * tile;
}
vec3 rlWall(vec2 p, float H, float w, float seed, float style, bool end) {
  float yg = min(4.4, H * 0.55) - 0.5;
  if (p.y < yg) {
    vec3 c = rlTimber(p, yg, w, seed, style);
    float m = end ? max(RL_LPHOTO, 0.75) : RL_LPHOTO;
    if (m > 0.0) {
      float pw = yg * 2.2;
      vec2 q = vec2(phMir(p.x / pw + seed * 0.37), 0.08 + 0.72 * p.y / yg);
      c = mix(c, rlPlate(rlLobbyId(style), q, vec2(pw, yg / 0.72), w, rlLobbyLamp(0.7), 0.5), m);
    }
    return c;
  }
  vec2 g = vec2(p.x, p.y - yg);
  vec3 c = rlGalleries(g, w, seed);
  if (phOn() > 0.5 && RL_LPHOTO > 0.0) {
    vec2 sz = vec2(33.75, 45.0);
    vec3 a = phAtr(vec2(phMir(g.x / sz.x + seed * 0.21), phMir(g.y / sz.y + 0.1)), vec2(w / sz.x, 0.0), vec2(0.0, w / sz.y)) / 0.44;
    float l = pow(max(bayL(a), 1e-3), 1.5) * 0.55;
    c = mix(c, rlLobbyLamp(l) * l, RL_LPHOTO);
  }
  return c;
}
// Whole lobby seen through stand-in glazing.
vec3 rlLobbyBox(int i, vec2 l, float y, vec3 d, float w) {
  vec4 B = rlLB[i], C = rlLC[i], G = rlLG[i];
  float H = C.z - ${f(FLOOR)}, seed = float(i);
  vec4 h = rlRoom(vec2(l.x - C.x, y - ${f(FLOOR)}), rlEase(d, 0.6), vec3(C.y - C.x, H, B.w));
  vec3 c;
  if (h.w == 1.0) c = rlCeil(h.xz, w * 2.0);
  else if (h.w == 2.0) c = rlFloor(h.xz, -d.y, w * 2.0);
  else if (h.w == 0.0) c = rlWall(h.xy, H, w, seed, G.x, false);
  else c = rlWall(h.zy, H, w, seed + 1.0, G.x, true);
  return c * mix(1.0, 0.75, h.z / B.w);
}

bool rlTower(int kind, out vec3 o) {
  o = vec3(0.0);
  vec3 P = vLmWorld - ${v3(ORIGIN)};
  if (P.y > 22.0 || kind < 21 || kind > 25 || kind == 22) return false;
  if (kind == 21 && bayA.z < 0.5) return false;
  vec3 D = normalize(vLmWorld - cameraPosition), N = rlV.yzw;
  float w = rlB.w;
  vec3 alb = vLmColor.rgb;
  int pat = int(rlU.x + 0.5);
  // Round pavilion beside the bridge.
  if (length(P.xz - RL_PAV) < 6.4 && P.y < 10.5) {
    if (kind == 25) o = rlTemp(0.4) * 1.4;
    else if (kind == 24) {
      float k = pat == 4 ? 1.6 : 0.5 + 0.6 * rlBell((P.y - 5.0) / 2.5) + 0.3 * N.y;
      o = rlOut(alb * rlLobbyLamp(k) * k * 1.6 * RL_LOBBY);
    } else o = alb * rlTemp(RL_WARM * 0.6) * (N.y < -0.5 ? 0.5 : 0.25) * 1.6 * RL_FOOT;
    return true;
  }
  vec2 l;
  int i = rlFront(P, l);
  if (i < 0) return false;
  vec4 A = rlLA[i], B = rlLB[i], C = rlLC[i], Cn = rlLD[i], G = rlLG[i];
  vec3 n = vec3(dot(N.xz, A.zw), N.y, dot(N.xz, B.xy));
  vec3 d = vec3(dot(D.xz, A.zw), D.y, -dot(D.xz, B.xy));
  float H = C.z - ${f(FLOOR)}, y = P.y - ${f(FLOOR)}, dep = B.z - l.y, seed = float(i);
  // Brighter around the entrance.
  float zone = 0.8 + 0.35 * exp(-rlSq((l.x - G.y) / 12.0)) + 0.25 * (lmN(vec2(l.x / 14.0, seed * 3.0)) - 0.5);
  float trans = 1.0 - 0.3 * pow(1.0 - clamp(d.z, 0.0, 1.0), 4.0);
  vec3 refl = rlGlass(D, vec3(B.x, 0.0, B.y), vec2(l.x / 1.85, P.y / 2.2));
  bool inside = dep > 0.25 && l.x > C.x - 0.2 && l.x < C.y + 0.2 && y < H + 0.1;

  if (kind == 21) {
    float mun = max(rlCov(l.x / 1.85, 0.0, 0.03, w / 1.85), rlCov((P.y - 3.9) / 2.2, 0.0, 0.025, w / 2.2));
    o = rlOut(rlDeep(rlLobbyBox(i, l, P.y, d, w)) * zone * RL_LOBBY) * trans * (1.0 - 0.85 * mun) + refl;
    return true;
  }
  if (kind == 25) { o = rlTemp(inside ? RL_LWARM * 0.7 : 0.25) * (inside ? 1.5 : 1.6); return true; }
  if (kind == 24) {
    vec3 c;
    float yg = min(4.4, H * 0.55), zg = B.w - min(3.0, B.w * 0.35);
    float edge = min(l.x - C.x, C.y - l.x);
    bool shell = rlU.y < 1.05 && (pat == 0 || pat == 2) && (dep > B.w - 0.08 || edge < 0.05) && abs(n.y) < 0.5;
    if (shell) {
      bool end = abs(n.x) > 0.7;
      c = rlWall(end ? vec2(dep + 3.0, y) : vec2(l.x - C.x, y), H, w, seed + (end ? 1.0 : 0.0), G.x, end);
      c *= 0.55 + 0.45 * smoothstep(0.0, 2.0, end ? B.w - dep : edge);
      c *= 0.7 + 0.3 * smoothstep(0.0, 1.0, H - y);
    } else if (pat == 3) {
      c = rlFloor(vec2(l.x, dep), -D.y, w) * (0.6 + 0.4 * smoothstep(0.0, 1.5, min(B.w - dep, edge)));
    } else if (pat == 1) {
      if (dep > zg - 0.7 && y < H - 0.1) {
        float k = 0.45 + 0.8 * exp(-max(dep - zg, 0.0) / 1.2) + 1.5 * rlDots(vec2(l.x, dep), vec2(1.875, 1.5), 0.1, w);
        c = rlLobbyLamp(k) * k;
      } else c = rlCeil(vec2(l.x, dep), w);
    } else if (pat == 4) {
      c = rlLobbyLamp(1.2) * 1.3 * (0.7 + 0.6 * lmN(vec2(l.x, y) * 2.0));
    } else if (abs(rlU.y - 1.1) < 0.01) {
      // White gallery fronts and columns.
      float k;
      if (abs(n.y) < 0.5) {
        float gy = mod(y - yg + 0.5, 3.6);
        k = 0.4 + 0.45 * smoothstep(0.0, 1.2, gy) + 0.35 * rlScallop(l.x, 1.875, 1.2 - gy + 1.0, 2.5);
        if (y < yg - 0.55 || abs(n.z) < 0.95) k = 0.2 + 0.65 * clamp(0.5 + 0.5 * n.z - 0.5 * n.x, 0.0, 1.0) + 0.4 * exp(-abs(yg - 0.5 - y) / 1.5);
      } else k = n.y > 0.0 ? 0.7 : 0.35;
      c = rlLobbyLamp(k) * k;
    } else {
      float k = 0.45 + 0.45 * max(n.y, 0.0) + 0.2 * n.z + 0.3 * rlPool(vec2(l.x, dep), vec2(4.8), 5.0);
      k *= 0.6 + 0.4 * smoothstep(0.0, 0.5, y);
      c = max(alb, vec3(0.02)) * min(rlU.y, 1.4) * rlLobbyLamp(k) * k * 1.3;
    }
    c *= zone * mix(1.0, 0.85, clamp(dep / B.w, 0.0, 1.0));
    o = rlOut(rlDeep(c) * RL_LOBBY) * trans + refl * 0.4;
    return true;
  }

  // Exterior of the tower foot.
  float out_ = max(-dep, 0.0), metal = rlB.z;
  vec3 a = mix(vec3(bayL(alb)), alb, 0.6);
  vec2 s = abs(n.y) > 0.5 ? l : vec2(abs(n.z) > 0.7 ? l.x : l.y, P.y);
  float tex = 1.0;
  if (pat == 1 || pat == 3) tex = rlPanels(s, max(vec2(rlU.w, rlV.x), vec2(0.3)), vec2(w), 0.08);
  else if (n.y > 0.5 && P.y < 1.0) tex = rlPanels(vec2(l.x + 0.6 * mod(floor(l.y / 0.6), 2.0), l.y), vec2(1.2, 0.6), vec2(w), 0.14);
  else if (pat == 8) { vec2 q = abs(fract(l / 2.5) - 0.5) * 2.0; tex = mix(0.7, 1.1, smoothstep(0.75, 0.85, max(q.x, q.y))); }
  tex *= 0.93 + 0.14 * lmN(s * 0.6);
  float ao = rlB.y < 0.999 ? mix(0.5, 1.0, smoothstep(0.1, 0.9, rlB.y)) : 1.0;

  float under = (1.0 - smoothstep(-0.5, 1.5, max(abs(l.x - Cn.x) - Cn.y, l.y - Cn.z))) * step(P.y, Cn.w + 0.05);
  vec3 fix = rlTemp(RL_WARM * 0.7), spillC = rlLobbyLamp(0.6);
  float face = n.y > 0.5 ? 1.15 : n.y < -0.5 ? 0.5 : 0.55 + 0.6 * max(n.z, 0.0) + 0.15 * n.x;
  vec3 E = rlAmb() * RL_AMB * 1.3 * face * ao;
  // Spill from the glazing.
  float toward = n.y > 0.5 ? 0.8 : n.y < -0.5 ? 0.9 : 0.25 + 0.75 * max(abs(n.x), max(-n.z, 0.0));
  E += spillC * 0.55 * RL_SPILL * exp(-out_ / 3.0) * toward * zone * (1.0 - smoothstep(C.z - 0.5, C.z + 0.5, P.y));
  // Downlights under the canopy.
  float pool = i == 5 ? rlPool(l, vec2(6.0, 5.0), 8.0) : rlPool(vec2(l.x - Cn.x + Cn.y - 0.2, dep * -1.0 - 0.3), vec2(2.6, 2.4), 1.6);
  float below = max(Cn.w - P.y, 0.0);
  float down = n.y > 0.5 ? 0.5 + 0.9 * pool : n.y < -0.5 ? 0.55 + 0.9 * pool : (0.35 + 0.6 * exp(-below / 3.0)) * (0.85 + 0.25 * n.z);
  E += fix * under * down * 0.9 * RL_CANOPY;
  if (n.y < -0.5 && P.y > C.z - 0.2) E += spillC * (0.5 + 1.2 * exp(-abs(l.y + 0.45) / 0.8));
  if (abs(n.y) < 0.5) {
    float px = rlPierX(i, l.x);
    if (abs(px) < 0.9 && pat == 1) {
      float up = max(P.y - 1.0, 0.0);
      if (n.z > 0.7) E += fix * RL_UPLIGHT * 2.4 * exp(-rlSq(px / (0.14 + up * 0.11))) * exp(-up / 3.5) * step(0.95, P.y);
      E += fix * 0.25 * exp(-max(C.z - P.y, 0.0) / 1.5);
    }
    if (pat == 0 && P.y > 1.0 && metal < 0.3) E += fix * (0.15 + 0.45 * clamp(0.5 - 0.6 * n.x - 0.3 * n.z, 0.0, 1.0));
    if (pat == 1 && rlU.w > 2.0) E += fix * (0.2 + 0.35 * exp(-rlSq(rlPierX(i, l.x) / 3.0)) * exp(-max(P.y - C.z, 0.0) / 1.2)) * RL_HEAD + spillC * 0.12;
  }
  if (n.y > 0.5 && P.y < 1.0) E += fix * 0.35 * rlPool(vec2(l.x, l.y - 1.0), vec2(5.5, 6.0), 5.0);
  if (inside && metal > 0.3 && dep > 2.5) E = rlLobbyLamp(0.5) * 0.5;
  vec3 c = a * tex * E * 1.7 * RL_FOOT * (1.0 - 0.4 * metal);
  if (metal > 0.3) c += vec3(0.02, 0.02, 0.022) + fix * 0.06 * a * (0.5 + 0.5 * n.y);
  o = rlOut(c);
  return true;
}
`;

export const RL_TOWER_CODE = /* glsl */`
  rlU = lmU0; rlV = vec4(lmU1.x, lmWorldN);${CAPTURE}`;
export const rlTowerLit = (old: string) => layer('rlTower(bayKind, rlo)', old);

// ---------- podium ----------
const UPPER_ID: Record<string, number> = { grid: 0, corner: 1, portal: 2, clad: 3, bands: 4, solid: 5, board: 6, fins: 7, link: 7, decks: 8 };
const GROUND_ID: Record<string, number> = { foyer: 0, lobby: 1, louvre: 2, lightbox: 3 };
// The same runs that upperRooms furnishes.
const furnished = (q: { i: number; hall: number }, l: number) => (Math.sin(Math.floor((q.i + l) / 2) * 12.9 + q.hall * 7.1 + l * 3.3) * 0.5 + 0.5 > 0.35 ? 1 : 0);
const bays = BAYS.flat().map((q) => {
  const vary = (q.r * 7.7) % 1;
  const level = !hasRoom(q) ? 0 : q.ground === 'lobby' ? (q.hall === 1 ? 0.8 : 1.15) : 0.75 + 0.4 * vary;
  const canopy = q.upper !== 'portal' && q.upper !== 'corner' && q.upper !== 'decks' ? 1 : 0;
  return {
    A: v4([UPPER_ID[q.upper], GROUND_ID[q.ground] ?? 0, level, canopy]),
    B: v4([q.i === 0 ? 0.7 : 0, q.i === BAYS[q.hall].length - 1 ? q.w - 0.7 : q.w, q.ex, furnished(q, 0) + 2 * furnished(q, 1)]),
  };
});
const LU = (() => { const x = LINK_B[0] - LINK_A[0], z = LINK_B[1] - LINK_A[1], L = Math.hypot(x, z); return [x / L, z / L]; })();
const ENT = ENTRANCES[2];
const DROP_C = P2d((DROP.s0 + DROP.s1) / 2, (DROP.d0 + DROP.d1) / 2);

export const RL_PODIUM_PARS = /* glsl */`${COMMON}
${arr('rlP0', bays.map((b) => b.A))}
${arr('rlP1', bays.map((b) => b.B))}
const vec4 RL_BR = ${v4([LINK_A[0], LINK_A[1], LU[0], LU[1]])};
const vec4 RL_EN = ${v4([ENT.p[0], ENT.p[1], ENT.u[0], ENT.u[1]])};
const vec2 RL_ENX = ${v2([ENT.x0, ENT.x1])};
const vec2 RL_DROP = ${v2(DROP_C)};

vec3 rlRoomLamp(float r) { return rlTemp(RL_WARM + (r - 0.5) * 0.5 + 0.1); }
// Upper storeys sit behind tinted glass that takes nearly half their light.
// Furnished storeys are fully lit; the empty ones keep a lower light so the glazing stays readable.
float rlUpper(float i, float lv) {
  float r2 = lmH(vec2(i, lv + 5.0)), on = mod(floor(rlP1[int(i)].w / (lv + 1.0) + 0.01), 2.0);
  return RL_UPPER * mix(RL_UPON * (0.7 + 0.6 * r2), 0.7 + 0.6 * r2, on);
}
float rlPlateId(float g, float r, bool up) {
  if (up) return 12.0 + floor(r * 2.99);
  if (g > 0.5 && g < 1.5) return r < 0.5 ? 9.0 : 6.0;
  return r < 0.3 ? 9.0 : r < 0.55 ? 12.0 : r < 0.8 ? 13.0 : 14.0;
}
vec3 rlFoyerWall(vec2 p, float H, float W, float w, float id, vec3 lamp) {
  float sc = rlScallop(p.x, 2.4, H - p.y, 3.0);
  float k = (0.35 + 0.35 * smoothstep(0.0, H, p.y) + 0.9 * sc) * rlPanels(p, vec2(1.5, 3.0), vec2(w), 0.1);
  float n = max(1.0, floor(W / (H * 1.78) + 0.5)), pw = W / n;
  vec2 q = vec2(fract(p.x / pw), clamp(p.y / H, 0.0, 1.0));
  if (mod(floor(p.x / pw), 2.0) > 0.5) q.x = 1.0 - q.x;
  vec3 ph = rlPlate(id, vec2(0.1 + 0.8 * q.x, 0.1 + 0.78 * q.y), vec2(pw / 0.8, H / 0.78), w, lamp, 0.6);
  return mix(lamp * k * 0.8, ph, RL_PHOTO) * (0.65 + 0.35 * smoothstep(0.0, 0.5, p.y));
}
vec3 rlFoyerCeil(vec2 p, float w, vec3 lamp, float r) {
  if (r < 0.5) return lamp * (0.45 + 0.5 * rlCov(p.y / 2.2, 0.5, 0.15, 0.3)) + rlTemp(0.2) * rlCov(p.y / 2.2, 0.5, 0.04, w / 2.2) * 2.2;
  return lamp * (0.5 + 0.5 * rlPool(p, vec2(2.2), 0.8)) * rlPanels(p, vec2(4.4, 2.2), vec2(w), 0.06) + rlTemp(0.2) * rlDots(p, vec2(2.2), 0.13, w) * 3.0;
}
vec3 rlFoyerFloor(vec2 p, float ndv, float w, vec3 lamp) {
  float F = 0.1 + 0.6 * pow(1.0 - clamp(ndv, 0.0, 1.0), 3.0);
  return lamp * (0.45 + 0.3 * rlPool(p, vec2(2.2), 1.5) + F * lmN(vec2(p.x * 1.2, p.y * 0.2)) * 1.2) * rlPanels(p, vec2(1.2), vec2(w), 0.1);
}
// Tall glazed entrance hall: storeys of galleries between pale columns.
vec3 rlAtriumWall(vec2 p, float w, vec3 lamp, float seed) {
  float st = p.y / 5.6, fl = floor(st), y = fract(st) * 5.6;
  float slab = rlBox(y, -1.0, 0.9, w) * step(0.5, fl);
  float rail = rlBox(y, 0.9, 2.0, w) * step(0.5, fl) * 0.25;
  float colm = rlCov(p.x / 8.0, 0.0, 0.05, w / 8.0);
  float r = lmH(vec2(floor(p.x / 8.0), fl + seed));
  vec2 q = vec2(fract(p.x / 8.0), y / 5.6);
  vec3 ph = rlPlate(fl < 0.5 ? 9.0 : 12.0 + floor(r * 2.99), vec2(0.1 + 0.8 * q.x, 0.1 + 0.8 * q.y), vec2(10.0, 7.0), w, lamp, 0.6);
  vec3 c = mix(lamp * (0.4 + 0.8 * smoothstep(0.5, 5.6, y)), ph, max(RL_PHOTO, 0.5)) * (0.7 + 0.6 * r);
  return mix(mix(c, lamp * 0.9, slab), lamp * 0.75, colm) * (1.0 - rail);
}
vec3 rlBoxRoom(vec2 o, vec3 d, vec3 size, float w, float id, float r, vec3 lamp) {
  vec4 h = rlRoom(o, rlEase(d, 0.5), size);
  vec3 c;
  if (h.w == 1.0) c = rlFoyerCeil(h.xz, w * 2.0, lamp, r);
  else if (h.w == 2.0) c = rlFoyerFloor(h.xz, -d.y, w * 2.0, lamp);
  else if (h.w == 0.0) c = rlFoyerWall(h.xy, size.y, size.x, w, id, lamp);
  else c = rlFoyerWall(h.zy, size.y, size.z, w, id, lamp) * 0.8;
  return c * mix(1.0, 0.8, h.z / size.z);
}
vec3 rlBoxHall(vec2 o, vec3 d, vec3 size, float w, vec3 lamp, float seed) {
  vec4 h = rlRoom(o, rlEase(d, 0.5), size);
  vec3 c = h.w == 1.0 ? lamp * (0.6 + 1.2 * rlCov(h.z / 5.0, 0.5, 0.08, 0.05)) : h.w == 2.0 ? rlFoyerFloor(h.xz, -d.y, w, lamp) : rlAtriumWall(h.w == 0.0 ? h.xy : h.zy, w * 1.5, lamp, seed);
  return c * mix(1.0, 0.7, h.z / size.z);
}
float rlFacing(vec3 N) { return N.y > 0.5 ? 1.1 : N.y < -0.5 ? 0.55 : 0.7 + 0.35 * dot(N.xz, normalize(vec2(0.5, 0.85))); }

// Enclosed link bridge.
vec3 rlBridge(int kind, vec3 P, vec3 N, vec2 b, vec3 grey, vec4 t0, vec4 t1) {
  vec3 lamp = rlTemp(RL_WARM * 0.55);
  vec2 uv = vLmUv;
  if (kind == 8) {
    // A long walkway: a bright band low down, pale columns inside and the darker far glazing above.
    vec3 e = rlEase(rlRay, 0.8);
    float y = clamp((uv.y - 0.75) / 3.25, 0.0, 1.0), sl = e.x / e.z;
    float far = uv.x + sl * 5.0, mid = uv.x + sl * 2.5;
    float seg = lmH(vec2(floor(far / 4.0), 3.0));
    float k = 0.28 + 0.3 * seg + 0.9 * exp(-y * 4.0) + 0.35 * rlScallop(far, 4.0, (1.0 - y) * 3.25, 1.6);
    k *= 1.0 - 0.6 * rlCov(far / 2.0, 0.0, 0.04, 0.03);
    k += 1.3 * rlBox(y, 0.86, 0.93, 0.03) * rlCov(far / 4.0, 0.5, 0.35, 0.03);
    k = mix(k, 1.25, rlBox(y, -1.0, 0.1, 0.04));
    float colm = rlCov(mid / 6.0, 0.5, 0.045, 0.015);
    k = mix(k, 0.75 + 0.4 * (1.0 - y), colm);
    float pl = lmH(vec2(floor(mid / 6.0), 9.0));
    float pot = rlCov(mid / 6.0, 0.15, 0.03, 0.01) * rlBox(y, -1.0, 0.22 + 0.15 * pl, 0.03) * step(0.4, pl);
    k = mix(k, 0.08, pot);
    k *= 0.85 + 0.3 * lmN(vec2(uv.x / 14.0, 2.0));
    float fr = rlCov(uv.x / 2.0, 0.0, 0.03, bayA.x / 2.0);
    return rlOut(lamp * k * 1.05 * RL_BRIDGE) * (1.0 - 0.8 * fr) + vec3(0.02) * fr;
  }
  vec3 E = rlAmb() * RL_AMB * 1.2 * rlFacing(N);
  if (P.y < ${f(LINK_Y - 2.3)}) {
    float rnd = 0.35 + 0.9 * clamp(0.5 + 0.6 * dot(N.xz, normalize(vec2(-0.4, 0.9))), 0.0, 1.0);
    E = (rlAmb() * RL_AMB + lamp * (0.45 + 0.7 * exp(-max(P.y, 0.0) / 6.0) + 0.4 * exp(-max(${f(LINK_Y - 2)} - P.y, 0.0) / 2.0))) * rnd;
  } else if (N.y < -0.5) E += lamp * (0.2 + 0.6 * rlPool(b, vec2(6.0, 3.6), 3.0));
  else E += lamp * (P.y > ${f(LINK_Y + 3.9)} ? 0.25 * exp(-max(P.y - ${f(LINK_Y + 4)}, 0.0) / 1.2) + 0.06 : 0.3 * exp(-max(${f(LINK_Y + 0.75)} - P.y, 0.0) / 1.0) + 0.06);
  float tex = t1.x > 0.01 && kind == 1 ? rlPanels(uv, t1.xy, bayA.xy, 0.06) : 1.0;
  return rlOut(grey * tex * E * 1.7 * (t0.y > 0.5 ? 0.5 : 1.0));
}

// Arched entrance between the halls.
vec3 rlArch(int kind, vec3 D, vec3 N, vec2 el, vec3 grey, vec4 t0, vec4 t1, float w) {
  vec3 lamp = rlTemp(RL_WARM * 0.45);
  vec2 uv = vLmUv;
  if (kind == 4) {
    vec3 c = rlBoxHall(vec2(uv.x + t1.x, uv.y), rlRay, vec3(t1.x * 2.0, 26.0, 30.0), w, lamp, 3.0);
    float fr = max(rlCov(uv.x / 3.0, 0.0, 0.02, bayA.x / 3.0), rlCov(uv.y / 1.5, 0.0, 0.04, bayA.y / 1.5));
    return rlOut(c * RL_PORTAL) * (1.0 - 0.8 * fr) + rlGlass(D, N, uv / vec2(3.0, 1.5));
  }
  if (kind == 12) {
    vec2 g = uv / t1.xy, gw = bayA.xy / t1.xy;
    float fr = max(max(rlCov(g.x, 0.0, 0.05, gw.x), rlCov(g.y, 0.0, 0.04, gw.y)), rlCov(g.x / 3.0, 0.0, 0.04, gw.x / 3.0));
    float k = t1.z > 0.5 ? (0.12 + 0.9 * exp(-max(uv.x, 0.0) / 9.0)) * (0.7 + 0.6 * lmN(uv / 10.0)) : 0.1;
    float major = rlCov(g.x / 3.0, 0.0, 0.12, gw.x / 3.0 * 2.0);
    return rlOut(lamp * mix(k * (0.8 + 0.5 * major), k * 1.5 + 0.12, fr) * RL_PORTAL * 0.8);
  }
  float face = rlFacing(N);
  vec3 E = rlAmb() * RL_AMB * face + lamp * (0.1 + 0.9 * exp(-max(el.y, 0.0) / 9.0)) * face;
  if (abs(N.y) < 0.5 && kind == 1 && t0.y < 0.35) E += lamp * 0.7 * RL_UPLIGHT * exp(-max(vLmWorld.y - ${f(ORIGIN[1])}, 0.0) / 6.0) * face * (0.6 + 0.6 * rlScallop(uv.x, 4.0, max(vLmWorld.y - ${f(ORIGIN[1])}, 0.0), 12.0));
  if (N.y < -0.5) E += lamp * 0.6;
  float tex = kind == 15 ? rlPanels(el, vec2(1.2, 0.6), vec2(w), 0.12) : t1.x > 0.01 && kind == 1 ? rlPanels(uv, t1.xy, bayA.xy, 0.06) : 1.0;
  return rlOut(grey * tex * E * 1.7 * (t0.y > 0.35 ? 0.6 : 1.0));
}

// Casino Artwall.
vec3 rlArt(vec3 P, vec4 t1) {
  int part = int(rlU.x + 0.5);
  vec2 uv = vLmUv;
  vec3 blue = vec3(0.10, 0.20, 1.0), white = vec3(0.75, 0.82, 1.0);
  if (part == 0) {
    float g = uv.x / 0.9, fx = fract(g), gw = bayA.x / 0.9;
    float r = lmH(vec2(floor(g), 4.0)), drift = lmN(vec2(uv.x / 9.0, 1.0));
    float edge = 1.0 - smoothstep(0.0, 0.35 + 0.3 * drift, fx);
    float hy = clamp(uv.y / 5.04, 0.0, 1.0);
    vec3 c = mix(blue * (1.1 - 0.55 * fx) * (0.8 + 0.3 * r) * 1.5, white * 1.1, edge * 0.8) * (0.8 + 0.25 * (1.0 - hy));
    c *= 1.0 - 0.85 * rlCov(g, 0.0, 0.05, gw);
    return mix(c, mix(blue * 1.2, white, 0.25) * 0.9, smoothstep(0.4, 1.0, gw)) * RL_ART;
  }
  float hy = clamp((part == 1 ? uv.y : uv.y - 6.6) / 10.6, 0.0, 1.0);
  float wash = (0.25 + 1.2 * exp(-hy * 2.2)) * (0.6 + 0.8 * lmN(vec2(dot(P.xz, vec2(0.55, -0.83)) / 8.0, 3.0)));
  if (part == 1) return mix(blue * 1.6, white, 0.35 + 0.4 * hy) * wash * 0.5 * rlPanels(uv, t1.xy, bayA.xy, 0.7) * RL_ART;
  float seed = floor(uv.x / 2.0 + 0.01), k = clamp(uv.x - seed * 2.0, 0.0, 1.0);
  float r = lmH(vec2(seed, floor(uv.y / 5.0)));
  vec3 tint = part == 2 ? mix(blue * 1.5, white, 0.3 + 0.3 * r + 0.3 * hy) : mix(white, blue * 1.5, 0.5 - 0.3 * hy);
  return tint * wash * (0.5 + 0.8 * smoothstep(0.6, 1.0, k)) * (0.4 + 0.8 * r) * 0.85 * RL_ART;
}

// Backlit theatre poster: a stage glow behind curtains over a title band.
vec3 rlBoard() {
  vec2 uv = vLmUv, w = max(bayA.xy, vec2(1e-3));
  float s = floor(vLmInfo.z + 0.5), r = lmH(vec2(s, 1.0)), r2 = lmH(vec2(s, 2.0));
  float pick = mod(s, 3.0);
  vec3 deep = pick < 0.5 ? vec3(0.32, 0.07, 0.05) : pick < 1.5 ? vec3(0.05, 0.13, 0.24) : vec3(0.24, 0.14, 0.05);
  vec3 glow = mix(vec3(1.0, 0.72, 0.38), vec3(0.95, 0.88, 0.78), r * 0.7);
  vec2 q = (uv - vec2(0.5 + (r2 - 0.5) * 0.2, 0.6)) * vec2(0.8, 1.0);
  float spot = exp(-dot(q, q) * 14.0);
  float rays = 0.75 + 0.25 * sin(atan(q.x, q.y + 0.6) * 18.0 + s);
  vec3 c = deep * (0.5 + 0.8 * uv.y) + glow * spot * 0.75 * rays;
  float fold = 0.6 + 0.4 * sin(uv.x * 60.0 + s);
  float drape = smoothstep(0.22, 0.36, abs(uv.x - 0.5) + (uv.y - 0.6) * 0.25);
  c = mix(c, deep * 1.6 * fold, drape * 0.85);
  // crossing beams over the stage
  float beams = exp(-rlSq((q.x - (0.5 - q.y) * 0.35 + 0.12) / 0.05)) + exp(-rlSq((q.x + (0.5 - q.y) * 0.35 - 0.12) / 0.05));
  c += glow * beams * 0.18 * (1.0 - drape);
  float band = rlBox(uv.y, -1.0, 0.26, w.y);
  float glyph = mix(0.6, step(0.25, lmH(vec2(floor(uv.x * 34.0), s))), 1.0 - smoothstep(0.006, 0.02, w.x));
  float title = rlBox(uv.y, 0.14, 0.2, w.y) * rlBox(uv.x, 0.14, 0.86, w.x) * glyph + rlBox(uv.y, 0.07, 0.095, w.y) * rlBox(uv.x, 0.28, 0.72, w.x) * 0.6;
  c = mix(c, deep * 0.3 + glow * title * 0.8, band);
  float edge = 1.0 - rlBox(uv.x, 0.02, 0.98, w.x) * rlBox(uv.y, 0.015, 0.985, w.y);
  return mix(c, vec3(0.02), edge) * 0.9 * RL_BOARD;
}

// Cladding and screens away from the frontage.
bool rlOther(int kind, vec3 src, vec3 P, vec3 N, vec3 grey, vec4 t0, vec4 t1, out vec3 o) {
  o = vec3(0.0);
  if (RL_OTHER < 0.5 || P.y > 40.0) return false;
  vec2 uv = vLmUv;
  vec3 fix = rlTemp(RL_WARM * 0.7);
  float h = max(P.y, 0.0), old = bayL(src);
  if (kind == 9) {
    // Mesh screen with light glowing through from behind.
    vec2 g = uv / t1.xy;
    float rail = max(rlCov(g.y, 0.0, 0.03, bayA.y / t1.y), rlCov(g.x, 0.0, 0.05, bayA.x / t1.x));
    float wash = rlScallop(uv.x, 9.0, h - 0.5, 6.0);
    float r = lmH(floor(g) + 3.0), fy = fract(g.y);
    float glow = (0.05 + 0.3 * r * r) * (0.4 + 0.9 * fy) * (0.5 + 0.8 * exp(-h / 10.0)) * (0.6 + 0.8 * lmN(vec2(uv.x / 12.0, h / 10.0)));
    vec3 mesh = (rlAmb() * RL_AMB * 0.8 + fix * 0.9 * wash * RL_WASH) * (0.85 + 0.3 * lmH(floor(g)));
    o = rlOut(mix(mesh * 0.6 + rlTemp(RL_WARM) * glow, mesh * 1.1, rail) * (0.9 + 0.2 * lmN(uv * vec2(1.3, 4.0))));
    return true;
  }
  if (kind != 1 && kind != 10 && kind != 11) return false;
  vec3 E = rlAmb() * RL_AMB * rlFacing(N);
  float tex = kind != 10 && t1.x > 0.01 ? rlPanels(uv, t1.xy, bayA.xy, 0.08) : 1.0;
  bool drop = length(P.xz - RL_DROP) < 20.0 && P.y < ${f(DROP.y + 2.3)};
  if (drop) {
    // Open truss canopy over the drop-off.
    float below = max(${f(DROP.y + 1.6)} - P.y, 0.0);
    E += fix * (N.y < -0.5 ? 0.5 + 0.8 * rlPool(P.xz, vec2(5.0), 4.0) : (0.25 + 0.9 * exp(-below / 4.0) + 0.4 * exp(-h / 3.0)) * rlFacing(N)) * RL_CANOPY;
  } else if (N.y < -0.5) E += fix * (0.25 + 0.6 * rlPool(P.xz, vec2(5.0), 4.0));
  else if (N.y < 0.5) E += fix * (1.0 * rlScallop(uv.x, 9.0, h, 8.0) * RL_WASH + 0.1 + 0.15 * exp(-h / 6.0));
  else E += fix * 0.1;
  vec3 alb = max(grey, vec3(0.1));
  vec3 c = alb * tex * E * 1.7 * (t0.y > 0.35 ? 0.7 : 1.0);
  if (!drop) c = mix(c, fix * min(old, 0.5) * 1.1, 0.45);
  if (kind == 11) {
    vec2 cs = vec2(9.0, 4.2), g = uv / cs;
    g.x += lmH(vec2(floor(g.y), 5.0)) * 3.0;
    vec2 ff = fract(g) * cs;
    float r = lmH(floor(g) + 1.7);
    float slot = lmBand(ff.x, 4.5, 1.6 + 2.2 * fract(r * 7.0), bayA.x) * lmBand(ff.y, 2.2, 0.75, bayA.y) * step(0.55, r) * step(7.0, uv.y);
    c = mix(c, vec3(0.015) + fix * step(0.4, fract(r * 13.0)) * (0.3 + 0.6 * fract(r * 29.0)) * (0.6 + 0.8 * (ff.y - 1.45) / 1.5), slot);
  }
  o = rlOut(c);
  return true;
}

bool rlPodium(int kind, vec3 src, vec4 t0, vec4 t1, vec4 t8, out vec3 o) {
  o = vec3(0.0);
  vec3 P = vLmWorld - ${v3(ORIGIN)};
  vec3 D = normalize(vLmWorld - cameraPosition), N = rlV.yzw;
  float w = rlB.w;
  vec3 alb = vLmColor.rgb, grey = mix(vec3(bayL(alb)), alb, 0.5);
  vec2 uv = vLmUv;
  if (kind == 14) { o = rlArt(P, t1); return true; }
  if (kind == 13) { o = rlBoard(); return true; }

  vec2 bq = P.xz - RL_BR.xy, b = vec2(dot(bq, RL_BR.zw), dot(bq, vec2(-RL_BR.w, RL_BR.z)));
  bool span = b.x > 6.0 ? abs(b.y) < ${f(LINK_HW + 2.5)} && (P.y > ${f(LINK_Y - 2.5)} || b.x > 30.0)
    : kind == 8 || (abs(b.y) < ${f(LINK_HW + 0.6)} && P.y > ${f(LINK_Y - 1.55)} && P.y < ${f(LINK_ROOF + 0.05)} && (kind == 10 ? t1.x != 4.0 : kind == 15 || (kind == 1 && (t1.x == 3.0 && t1.y == 1.5 || t1.x < 0.01 && t8.x < 0.9))));
  if (span && b.x > ${f(LINK_T0 - 5.5)} && b.x < ${f(LINK_T1 + 4)} && abs(b.y) < ${f(LINK_HW + 2.5)} && P.y < ${f(LINK_ROOF + 0.5)} && (kind == 1 || kind == 8 || kind == 10 || kind == 15)) {
    o = rlBridge(kind, P, N, b, grey, t0, t1); return true;
  }
  vec2 l = vec2(0.0);
  int i = P.y < 23.0 ? phFind(P.xz, 4.0, l) : -1;
  vec2 eq = P.xz - RL_EN.xy, el = vec2(dot(eq, RL_EN.zw), dot(eq, vec2(-RL_EN.w, RL_EN.z)));
  if (i < 0 && el.x > RL_ENX.x - 12.0 && el.x < RL_ENX.y + 12.0 && el.y > -12.0 && el.y < 40.0 && P.y < 32.0 && (kind == 1 || kind == 4 || kind == 10 || kind == 12 || kind == 15)) {
    o = rlArch(kind, D, N, el, grey, t0, t1, w); return true;
  }
  if (i < 0) return rlOther(kind, src, P, N, grey, t0, t1, o);
  if (!(kind == 1 || kind == 10 || kind == 15 || kind == 16 || kind == 17 || kind == 18)) return false;

  vec4 A = phB0[i], B = phB1[i], Cc = phB2[i], E4 = phB3[i], Q = rlP0[i], R = rlP1[i];
  vec2 nn = vec2(-A.w, A.z);
  vec3 n = vec3(dot(N.xz, A.zw), N.y, dot(N.xz, nn));
  vec3 d = vec3(dot(D.xz, A.zw), D.y, -dot(D.xz, nn));
  int up = int(Q.x + 0.5), gr = int(Q.y + 0.5);
  float fi = float(i), top = Cc.w, W = B.y - B.x, bw = E4.x, r = E4.w;
  float y = P.y, dep = l.y - B.z, uh = (top - ${f(UPPER)}) * 0.5;
  bool portal = up == 2, art = gr == 3;
  vec3 fix = rlTemp(RL_WARM * 0.7);
  vec3 lamp = portal ? rlTemp(RL_WARM * 0.5) : rlRoomLamp(fract(r * 5.3));
  float glev = Q.z * RL_ROOM;
  float trans = 1.0 - 0.4 * pow(1.0 - clamp(d.z, 0.0, 1.0), 4.0);

  if (kind >= 16) {
    if (up == 8) {
      o = kind == 18 ? rlTemp(0.3) * 0.3 * (0.4 + 0.8 * fract(uv.y / rlU.x)) : rlTemp(0.25) * min(bayL(src), 0.8) * 0.8;
      return true;
    }
    bool upper = !portal && y > ${f(LOW + 0.6)};
    float lv = clamp(floor((y - ${f(UPPER)} + 0.45) / uh), 0.0, 1.0);
    float y0 = upper ? ${f(UPPER)} + lv * uh : ${f(PFLOOR)};
    float H = portal ? top - ${f(PFLOOR)} : upper ? uh - 0.3 : ${f(LOW - PFLOOR)};
    float lev = portal ? RL_PORTAL : upper ? rlUpper(fi, lv) : glev;
    float rr = upper ? lmH(vec2(fi, lv + 2.0)) : fract(r * 3.1);
    vec3 L = upper ? rlRoomLamp(rr) : lamp;
    float id = rlPlateId(Q.y, rr, upper), depth = B.z - B.w;
    vec3 refl = rlGlass(D, vec3(nn.x, 0.0, nn.y), vec2(l.x / 2.4, y / 1.4));
    vec2 p = vec2(l.x - B.x, y - y0);
    if (kind == 18) {
      float st = rlU.x;
      vec3 c;
      if (portal) c = rlBoxHall(p, d, vec3(W, H, 10.0), w, L, fi);
      else if (up == 3) {
        // Slot windows in the cladding.
        c = rlBoxRoom(vec2(mod(l.x, 8.0), 1.5 + (uv.y - 0.5) * 0.8), d, vec3(8.0, 5.0, 6.0), w, 13.0, r, L);
        lev = mix(0.25, 0.9, step(0.3, lmH(vec2(fi, floor((y - uv.y) / 2.0)))));
      } else {
        if (up == 4) p.y = uv.y * 1.1 + 1.0;
        c = rlBoxRoom(p, d, vec3(W, H, min(depth, 8.0)), w, id, rr, L);
      }
      float mun = rlU.y < 0.0 ? rlCov(uv.y / (st / 4.0), 0.0, 0.07 / (st / 4.0), bayA.y * 4.0 / st) : rlU.y > 0.0 ? rlCov(uv.x / rlU.y, 0.0, 0.06 / rlU.y, bayA.x / rlU.y) : 0.0;
      o = rlOut(rlDeep(c) * lev * (upper ? 0.75 : 1.0)) * trans * (1.0 - 0.8 * mun) + refl;
      return true;
    }
    if (kind == 17) {
      float g = clamp(vLmInfo.y, 0.0, 1.5);
      o = dep > -0.05 ? fix * 1.4 * max(g, 0.6) : rlOut(rlTemp(RL_WARM * 0.6) * (0.6 + 1.3 * g) * clamp(lev * 1.3, 0.1, 1.3)) * (upper ? 1.5 : 1.0);
      return true;
    }
    int fin = int(rlU.x + 0.5);
    float z = -dep, edge = min(p.x, W - p.x);
    vec3 c;
    if ((fin >= 1 && fin <= 4) || fin == 9) {
      bool side = abs(n.x) > 0.7;
      vec2 q = side ? vec2(z, p.y) : p;
      c = portal ? rlAtriumWall(q, w, L, fi) : rlFoyerWall(q, H, side ? depth : W, w, id, L);
      c *= (0.6 + 0.4 * smoothstep(0.0, 1.5, side ? depth - z : edge)) * (side ? 0.85 : 1.0);
    } else if (fin == 5 || fin == 12) c = rlFoyerCeil(vec2(p.x, z), w, L, rr);
    else if (fin == 6) c = rlFoyerFloor(vec2(p.x, z), -D.y, w, L) * (0.6 + 0.4 * smoothstep(0.0, 1.2, min(depth - z, edge)));
    else if (fin == 10) c = L * 0.55 * (0.9 + 0.1 * rlCov(p.y / 0.5, 0.0, 0.05, w * 2.0));
    else if (fin == 8) c = rlCol * L * 2.2;
    else {
      float k = 0.5 + 0.5 * max(n.y, 0.0) + 0.25 * n.z - 0.15 * max(-n.y, 0.0);
      c = alb * L * k * (0.7 + 0.5 * rlPool(vec2(p.x, z), vec2(2.4), 2.5)) * 1.3;
    }
    o = rlOut(rlDeep(c) * lev) * trans + refl * (upper ? 1.0 : 0.5);
    return true;
  }

  // Frame, cladding, soffits and paving.
  bool trim = kind == 1 && t8.x > 0.9;
  float ao = rlB.y < 0.999 ? mix(0.5, 1.0, smoothstep(0.1, 0.9, rlB.y)) : 1.0;
  float along = E4.y + l.x;
  vec2 s = abs(n.y) > 0.5 ? vec2(along, l.y) : vec2(abs(n.z) > 0.7 ? along : l.y, y);
  float tex = 1.0;
  if (kind == 1 && t1.x > 0.01) tex = rlPanels(s, t1.xy, vec2(w), t0.y > 0.2 ? 0.16 : 0.08);
  if (kind == 15) tex = rlPanels(vec2(s.x + 0.6 * mod(floor(s.y / 0.6), 2.0), s.y), vec2(1.2, 0.6), vec2(w), 0.14);
  tex *= 0.94 + 0.12 * lmN(s * 0.5);
  float face = n.y > 0.5 ? 1.15 : n.y < -0.5 ? 0.5 : 0.55 + 0.65 * max(n.z, 0.0) + 0.2 * n.x;
  vec3 E = rlAmb() * RL_AMB * face * ao;
  vec3 spillC = art ? vec3(0.25, 0.4, 1.6) : lamp;
  float out_ = max(dep, 0.0);
  float toward = n.y > 0.5 ? 0.9 : n.y < -0.5 ? 1.0 : 0.15 + 0.85 * max(abs(n.x), max(-n.z, 0.0));
  float recess = 1.0 - smoothstep(-6.0, 0.5, l.y);
  float gTop = portal ? top : ${f(LOW)};
  float sp = exp(-out_ / (portal ? 5.0 : 3.5)) * toward * (1.0 - smoothstep(gTop - 0.5, gTop + 2.5, y)) * (portal ? RL_PORTAL : art ? 0.8 : glev);
  E += spillC * 0.75 * sp * RL_SPILL;

  bool canopy = Q.w > 0.5, left = abs(l.x - R.x) < abs(l.x - R.y);
  float px = left ? l.x - R.x : l.x - R.y;
  bool pier = abs(px) < 0.85 && l.y > -1.7 && l.y < 0.5 && y < top + 0.2;
  if (canopy && y < ${f(CANOPY_Y + 0.4)}) {
    vec2 cp = vec2(along, l.y + 0.5), pitch = vec2(3.5, 3.0);
    float pool = rlPool(cp, pitch, 2.0), under = (1.0 - smoothstep(-2.0, 0.5, l.y)) * RL_CANOPY;
    if (n.y < -0.5) {
      E += fix * (0.35 + 0.8 * pool) * under;
      if (kind == 10) E += rlTemp(0.2) * rlDots(cp, pitch, 0.14, w) * 5.0 * under;
    } else if (n.y > 0.5) E += fix * (0.25 + 0.7 * pool) * under;
    else E += fix * (0.15 + 0.45 * exp(-max(${f(CANOPY_Y)} - y, 0.0) / 2.5)) * under * (0.5 + 0.5 * pool);
  }
  if (pier) {
    float h = max(y - 0.9, 0.0), on = 0.5 + 0.8 * lmH(vec2(left ? fi : fi + 1.0, 8.0));
    if (n.z > 0.7) E += fix * RL_UPLIGHT * on * 1.6 * exp(-rlSq(px / (0.2 + h * 0.12))) * exp(-h / 7.0) * step(0.9, y);
    else {
      E += fix * 0.12 * RL_WASH * (0.5 + recess);
      E += (art ? mix(fix, spillC, 0.5) : fix) * RL_SIDE * on * 1.1 * exp(-rlSq((l.y + 0.6) / (0.3 + h * 0.14))) * exp(-h / 8.0) * step(0.9, y);
      if (canopy) E += fix * 0.5 * exp(-abs(y - ${f(CANOPY_Y)}) / 2.0) * RL_CANOPY;
    }
    E *= 1.0 - 0.35 * smoothstep(top - 3.0, top, y);
  } else if (y > ${f(CANOPY_Y + 0.3)} && y < top + 0.05) {
    float h = max(y - ${f(UPPER)}, 0.0), vary = 0.6 + 0.8 * fract(r * 11.3);
    if (n.y > -0.5 && l.y < -1.6) {
      // Recessed wall washed up from the canopy and down from the head.
      bool solid = up >= 3 && up <= 5;
      float k = (solid ? 1.5 : 0.8) * rlScallop(l.x - B.x, W / 3.0, h, 4.5) + 0.6 * rlScallop(l.x - B.x, W / 2.0, top - y, 4.0) + 0.12 * exp(-h / 5.0);
      E += (up == 7 ? vec3(0.5, 0.6, 1.4) : fix) * k * vary * RL_WASH * (n.y > 0.5 ? 0.5 : 1.0);
      if (up <= 1) E += lamp * rlUpper(fi, step(${f(UPPER)} + uh, y)) * 0.5 * exp(-out_ / 3.0) * toward;
    }
    if (n.y < -0.5 && y > top - 1.6) {
      vec2 cp = vec2(l.x, l.y + 7.5), pitch = vec2(bw * 0.5, 6.0);
      E += fix * (0.12 + 0.7 * rlPool(cp, pitch, 5.0) * vary) * RL_WASH;
      if (kind == 10) E += rlTemp(0.2) * rlDots(cp, pitch, 0.18, w) * 5.0;
      if (portal) E += lamp * 0.8 * exp(-out_ / 5.0);
    }
  } else if (y >= top) {
    E += fix * (n.y < -0.5 ? 0.3 : (0.08 + 0.3 * exp(-rlSq(px / 3.5)) * exp(-(y - top) / 2.0)) * RL_HEAD);
  }
  if (up == 8 && !pier && y < top) E += rlTemp(0.3) * 0.15;
  if (kind == 15 || (n.y > 0.5 && y < 1.0)) E += fix * 0.12;

  vec3 c = grey * tex * E * 1.7 * (t0.y > 0.3 ? 0.75 : 1.0);
  // A little of the traced light keeps its bounce and contact shadows.
  float old = bayL(src);
  if (!trim) c = mix(c, c * 0.6 + rlN1(mix(vec3(1.0), src / max(old, 1e-3), 0.3)) * min(old, 0.6) * 0.8, RL_KEEP);
  o = rlOut(c);
  return true;
}
`;

export const RL_PODIUM_CODE = /* glsl */`
  rlU = lmU0; rlV = vec4(0.0, lmWorldN); rlCol = col; rlRay = rv;${CAPTURE}`;
export const rlPodiumLit = (old: string) => layer('rlPodium(bayKind, c, t0, t1, t8, rlo)', old);
