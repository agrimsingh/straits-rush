// One analytic shader for the whole group: traced garages and suites, and light worked out per fixture.
import { FRAG_PARS as CITY_PARS } from '../../../buildings/render/glsl';
import { AXIS_U, K, SCANS } from './mesh';
import { MAIN, MASTS, ROW, TEAMS, WORDS } from './plan';

function borrow(from: string, last: string) {
  const a = CITY_PARS.indexOf(from), l = CITY_PARS.indexOf(last, a), b = CITY_PARS.indexOf('}\n', l);
  if (a < 0 || l < 0 || b < 0) throw new Error(`pits-6 shader: '${from}' not found`);
  return CITY_PARS.slice(a, b + 2);
}
const f = (n: number) => n.toFixed(4);
const v3 = (c: number[]) => `vec3(${c.map(f).join(', ')})`;

export const ROOMS = ['restaurant', 'cafe', 'office-open', 'meeting', 'lobby', 'shop'] as const;

export const VERT_PARS = /* glsl */ `
attribute vec2 pUv; attribute vec4 pA; attribute vec4 pB; attribute vec4 pC;
varying vec2 vUv2; varying vec3 vW; varying vec3 vN; varying vec4 vB; varying vec4 vC; varying vec3 vL;
flat varying vec4 vA;
`;
export const VERT_MAIN = /* glsl */ `
vUv2 = pUv; vA = pA; vB = pB; vC = pC;
vW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vN = normalize(mat3(modelMatrix) * objectNormal);
vL = vec3(dot(transformed.xz, vec2(${f(AXIS_U[0])}, ${f(AXIS_U[1])})), transformed.y, dot(transformed.xz, vec2(${f(-AXIS_U[1])}, ${f(AXIS_U[0])})));
`;

export const FRAG_PARS = /* glsl */ `
uniform mediump sampler2DArray hNoise;
uniform float pWordW[${WORDS.length}];
 uniform mediump sampler2DArray hRooms; uniform mediump sampler2DArray hAlb;
uniform vec4 bEnv; uniform vec3 bSun;
uniform vec4 pRoom[${ROOMS.length * 2}];
uniform vec4 pScan[${SCANS.length}]; // 1/avg luminance, layer, 1/size
uniform vec4 pL[3]; // [gain, garage, suite, flood] [tent, fill, open, knee] [room depth k, 0, 0, 0]
varying vec2 vUv2; varying vec3 vW; varying vec3 vN; varying vec4 vB; varying vec4 vC; varying vec3 vL;
flat varying vec4 vA;
${borrow('float bH(', 'float bRes(')}
${borrow('vec3 bEnvAt(', 'float bFill(')}
struct PO { float glass; float ao; float f0; float sky; };
PO po;
const vec3 COOL = vec3(0.98, 1.0, 1.02), WARM = vec3(1.1, 0.93, 0.74);
const vec3 MAST[${MASTS.length}] = vec3[${MASTS.length}](${MASTS.map(([u, v, h]) => v3([u, h, v])).join(', ')});
const vec3 TEAM[${TEAMS.length}] = vec3[${TEAMS.length}](${TEAMS.map(v3).join(', ')});
${Object.entries(K).map(([k, v]) => `const int K_${k} = ${v};`).join(' ')}

vec3 pTeam(float i) { return TEAM[int(mod(floor(i) + 0.5, ${f(TEAMS.length)}))]; }
float pBox(vec2 p, vec2 h) { vec2 d = abs(p) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float pCov(float d, float w) { return clamp(0.5 - d / max(w, 1e-3), 0.0, 1.0); }

vec4 pNoise(vec2 p, vec2 dx, vec2 dy) { return textureGrad(hNoise, vec3(p * 0.25, 0.0), dx * 0.25, dy * 0.25); }

// Grain of a shared hero scan around 1.
float pGrain(int i, vec2 p, vec2 dx, vec2 dy) {
  vec4 s = pScan[i];
  return clamp(bLum(textureGrad(hAlb, vec3(p * s.z, s.y), dx * s.z, dy * s.z).rgb) * s.x, 0.55, 1.5);
}

// Light from the yard masts. Each head throws a pool downward and a little spill sideways.
float pFlood(vec3 P, vec3 N) {
  float e = 0.0;
  for (int i = 0; i < ${MASTS.length}; i++) {
    vec3 d = MAST[i] - P; float r2 = dot(d, d); vec3 l = d * inversesqrt(r2);
    float cone = 0.12 + 0.88 * smoothstep(0.35, 0.8, l.y);
    e += max(dot(N, l) * 0.85 + 0.15, 0.0) * cone * 420.0 / (r2 + 80.0) * (1.0 - smoothstep(1200.0, 3600.0, r2));
  }
  return e;
}

// Ray through a room box. Returns the hit point; face: 0 back, 1 side, 2 ceiling, 3 floor.
vec3 pTrace(vec3 p, vec3 rd, vec3 R, out float face) {
  vec3 inv = 1.0 / (rd + vec3(equal(rd, vec3(0.0))) * 1e-4 + 1e-5);
  vec3 t = max(-p * inv, (R - p) * inv);
  float m = min(min(t.x, t.y), t.z);
  face = m == t.z ? 0.0 : m == t.x ? 1.0 : rd.y > 0.0 ? 2.0 : 3.0;
  return clamp(p + rd * m, vec3(0.0), R);
}

vec3 pRoomAt(int r, vec3 h, vec3 R, float pick, float pw) {
  vec4 s0 = pRoom[r * 2], s1 = pRoom[r * 2 + 1];
  vec3 q = h / R;
  vec2 uv = 0.5 + (q.xy - 0.5) / (1.0 + pL[2].x * q.z);
  if (fract(pick * 13.7) > 0.5) uv.x = 1.0 - uv.x;
  vec2 g = vec2(pw / R.x, 0.0);
  vec3 c = textureGrad(hRooms, vec3(uv, s0.x + min(s0.y - 1.0, floor(pick * s0.y))), g, g.yx).rgb / max(bLum(s1.rgb), 0.03);
  return clamp(mix(vec3(bLum(c)), c, 0.7), 0.0, 4.0);
}

// Standing figures on a plane: returns coverage.
float pPeople(vec2 p, float pitch, float seed, float share, float w) {
  float i = floor(p.x / pitch); vec3 r = bH3(vec2(i, seed));
  if (r.x > share) return 0.0;
  float x = (fract(p.x / pitch) - 0.5) * pitch - (r.y - 0.5) * (pitch - 0.7), ht = 1.6 + 0.25 * r.z;
  float body = pBox(vec2(x, p.y - ht * 0.42), vec2(0.2 + 0.04 * r.z, ht * 0.42)) - 0.04;
  float head = length(vec2(x, p.y - ht + 0.1)) - 0.13;
  return pCov(min(body, head), w);
}

// Garage interior lit by rows of ceiling strips. Returns radiance.
vec3 pGarage(vec2 pm, vec2 size, vec3 rd, float seed, vec3 team, float pw) {
  vec3 R = vec3(size, 14.0), p = vec3(clamp(pm, vec2(0.01), size - 0.01), 0.0);
  float face; vec3 h = pTrace(p, rd, R, face);
  float w = pw * (1.0 + h.z * 0.08);
  // Ceiling strips every 2.4 m in depth.
  float sz = (fract(h.z / 2.4) - 0.5) * 2.4;
  float fall = 0.55 + 0.45 * exp(-abs(sz) * 1.2);
  vec3 c;
  if (face == 2.0) {
    float strip = bPer(h.z / 2.4, 0.42, 0.58, bFW(w / 2.4 * 2.0)) * bPulse(h.x, 0.5, size.x - 0.5, w);
    c = vec3(0.55) + vec3(3.2) * strip;
  } else if (face == 3.0) {
    float lane = bLine(abs(h.x - size.x * 0.5) - 1.6, 0.06, w);
    c = mix(vec3(0.32), team * 0.8, lane) * (0.6 + 0.5 * fall);
  } else {
    float s = face == 0.0 ? h.x : h.z;
    float cab = step(h.y, 1.1), upper = step(2.3, h.y) * step(h.y, 3.0);
    float cell = bH(vec2(floor(s / 1.2), seed + face));
    vec3 wallc = vec3(0.75);
    wallc = mix(wallc, mix(team, vec3(0.1), step(0.6, cell)) * 0.9, cab * step(0.15, cell));
    wallc = mix(wallc, team, upper * 0.85);
    float rack = step(1.2, h.y) * step(h.y, 2.1) * step(0.55, bH(vec2(floor(s / 2.0), seed + 9.0)));
    wallc *= 1.0 - 0.6 * rack * (0.6 + 0.4 * bPer(s / 0.5, 0.1, 0.8, bFW(w / 0.5)));
    float lit = 0.45 + 0.75 * smoothstep(0.0, size.y, h.y);
    c = wallc * lit * (face == 0.0 ? 0.95 : fall);
  }
  // Kit and crew standing in the bay.
  for (int i = 0; i < 2; i++) {
    float z = i == 0 ? 7.0 : 3.0, t = z / rd.z;
    vec2 q = p.xy + rd.xy * t;
    if (t * rd.z < h.z) {
      vec3 r = bH3(vec2(seed, float(i) + 3.0));
      float cx = 1.2 + r.x * (size.x - 2.4);
      float kit = pCov(pBox(q - vec2(cx, 0.6 + 0.3 * r.y), vec2(0.7 + 0.6 * r.z, 0.6 + 0.3 * r.y)), w);
      c = mix(c, mix(vec3(0.06), team * 0.6, step(0.5, r.y)) * (0.7 + 0.6 * q.y * 0.5), kit * step(0.3, r.z));
      c = mix(c, mix(vec3(0.05), team * 0.5, 0.4), pPeople(q, 1.7, seed + float(i) * 7.0, 0.45, w));
    }
  }
  return c;
}

// Lettering from the generated atlas. q is centred on the word, h is the row height.
float pWord(int i, vec2 q, float h, vec2 dx, vec2 dy) {
  vec2 t = vec2(q.x / (h * ${f(ROW)}), -q.y / h);
  if (abs(t.x) > 0.5 || abs(t.y) > 0.5) return 0.0;
  vec2 sc = vec2(1.0 / (h * ${f(ROW)}), 1.0 / (h * ${f(WORDS.length)}));
  vec2 uv = vec2(0.5 + t.x, (float(i) + 0.5 + clamp(t.y, -0.46, 0.46)) / ${f(WORDS.length)});
  return textureGrad(hNoise, vec3(uv, 1.0), dx * sc, dy * sc).r;
}
// Row height that fits word i into a box.
float pFit(int i, float w, float h) { return min(h, w / (pWordW[i] * ${f(ROW)})); }
`;

export const FRAG_MAIN = /* glsl */ `
{
vec3 N = normalize(vN);
vec3 toEye = cameraPosition - vW; float dist = length(toEye); vec3 V = toEye / max(dist, 1e-3);
vec3 T = abs(N.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N.z, 0.0, -N.x));
vec3 B = cross(N, T);
vec2 uv = vUv2, dx = dFdx(uv), dy = dFdy(uv), fw = max(abs(dx) + abs(dy), vec2(1e-4));
float pw = max(fw.x, fw.y);
float night = bEnv.x, on = smoothstep(0.15, 0.6, night);
#ifdef SR_LIT
float ex = 1.0 / max(srExposure, 1.0);
#else
float ex = 0.8;
#endif
int k = int(vA.x + 0.5);
vec3 alb = vB.rgb, lit = vC.rgb, emit = vec3(0.0), nrm = N;
float rough = 0.6, metal = 0.0, ao = clamp(vB.a, 0.0, 1.0), dayGlow = 0.0;
po.glass = 0.0; po.ao = ao; po.f0 = 0.06; po.sky = 0.85;
vec3 rd = normalize(vec3(-dot(V, T), -dot(V, B), max(dot(V, N), 0.06)));
vec2 AU = vec2(${f(AXIS_U[0])}, ${f(AXIS_U[1])});
vec3 NL = vec3(dot(N.xz, AU), N.y, dot(N.xz, vec2(-AU.y, AU.x)));
float flood = on > 0.0 ? pFlood(vL, NL) * vC.a * pL[0].w : 0.0;
// Bounce off the floodlit pit lane on the far side.
flood += max(-NL.z, 0.0) * (1.0 - smoothstep(2.0, 12.0, vL.z)) * 0.9 * pL[0].w * vC.a * (1.0 - smoothstep(14.0, 22.0, vL.y));
vec3 amb = vec3(0.97, 0.98, 1.02) * 0.05 * pL[1].y * (0.7 + 0.3 * N.y);
vec3 irr = COOL * flood * 0.5 + amb;
float det = 1.0 - smoothstep(0.25, 0.9, pw);
bool surface = true;

if (k == K_solid) {
  alb *= pGrain(int(vA.y + 0.5), uv, dx, dy);
  rough = vA.z;
  irr += lit;
} else if (k == K_clad) {
  vec2 g = uv / vA.yz, gw = fw / vA.yz;
  float j = max(bBar(g.x, 0.02, bFW(gw.x)), bBar(g.y, 0.025, bFW(gw.y)));
  float pv = mix(0.5, bH(floor(g)), bRes(max(gw.x, gw.y)));
  vec4 nz = pNoise(uv / vec2(14.0, 30.0), dx / vec2(14.0, 30.0), dy / vec2(14.0, 30.0));
  alb *= pGrain(1, uv, dx, dy) * (0.92 + 0.16 * pv) * (1.0 - 0.35 * j) * (0.85 + 0.3 * nz.g);
  rough = 0.5;
  irr += lit;
  if (vA.w > 0.0) {
    // Wall packs throw scallops down the cladding.
    float x = (fract(uv.x / vA.w) - 0.5) * vA.w, d = 4.6 - vL.y;
    float sc = d > 0.0 ? exp(-abs(x) / (0.35 + d * 0.45)) * exp(-d / 3.0) * smoothstep(0.0, 0.3, d) : exp(-length(vec2(x, d)) * 3.0) * 0.6;
    irr += COOL * sc * 1.6;
    emit += COOL * 3.0 * pCov(pBox(vec2(x, d), vec2(0.18, 0.08)), pw);
  }
} else if (k == K_roof) {
  float seam = bBar(uv.x / 0.9, 0.04, bFW(fw.x / 0.9));
  vec4 nz = pNoise(uv / 40.0, dx / 40.0, dy / 40.0);
  alb *= (0.85 + 0.3 * nz.r) * (1.0 - 0.2 * seam) * mix(1.0, pGrain(7, uv, dx, dy), 0.5);
  rough = 0.45; metal = 0.2;
  irr = irr * 0.6 + lit;
  if (vA.y > 0.5) {
    // Rows of marker lamps across the roof, as seen from the air.
    vec2 g = vec2(uv.x / 13.0, uv.y / 2.6), c = (fract(g) - 0.5) * vec2(13.0, 2.6);
    float row = bPulse(uv.y, 5.0, 24.0, 0.5);
    float dotc = pCov(length(c) - 0.35, max(pw, 0.1)) * row;
    vec3 lc = mod(vA.y, 2.0) > 0.5 ? vec3(1.0, 0.35, 0.2) : vec3(0.3, 0.4, 1.0);
    emit += lc * dotc * 2.5;
  }
} else if (k == K_garage) {
  surface = false;
  float bay = vA.y, H = vA.z, id = floor(uv.x / bay), x = uv.x - id * bay;
  vec3 r = bH3(vec2(id, vA.w));
  vec3 team = pTeam(floor(id / 3.0) + vA.w);
  float pier = 0.45, head = H - 0.35;
  float hole = bPulse(x, pier, bay - pier, fw.x * 0.6) * bPulse(uv.y, -1.0, head, fw.y * 0.6);
  // Each door stands open, half open or shut.
  float isOpen = step(r.x, pL[1].z);
  float drop = isOpen > 0.5 ? (r.y < 0.25 ? 0.35 + r.z : 0.0) : head;
  float door = hole * bPulse(uv.y, head - drop, head + 1.0, fw.y * 0.6) * step(0.01, drop);
  float gap = hole - door;
  vec3 inside = vec3(0.75);
  if (gap > 0.0 && det > 0.0) inside = mix(inside, pGarage(vec2(x - pier, uv.y), vec2(bay - 2.0 * pier, head), rd, id + vA.w * 3.1, team, pw), det);
  float level = (0.65 + 0.6 * r.z) * pL[0].y;
  float slat = 1.0 - 0.18 * bBar(uv.y / 0.3, 0.08, bFW(fw.y / 0.3));
  float vent = bPer(x / 0.6, 0.3, 0.7, bFW(fw.x / 0.6)) * bLine(uv.y - 1.8, 0.12, fw.y * 0.6);
  vec3 doorC = vec3(0.62) * slat * (1.0 - 0.7 * vent);
  vec3 wallC = alb * pGrain(0, uv, dx, dy);
  alb = mix(mix(wallC, doorC, door), inside * 0.12, gap);
  // Light spilling from the opening onto its reveals.
  float spill = isOpen * exp(-max(max(pier - x, x - bay + pier), max(uv.y - head, 0.0)) * 2.5) * 0.5;
  emit = (inside * lit * level) * gap + alb * (irr * 0.8 + lit * (0.25 + spill)) * (1.0 - gap);
  dayGlow = gap * 0.06;
  rough = 0.5; po.sky = 0.5;
} else if (k == K_suite) {
  surface = false;
  float bay = vA.y, H = vA.z, style = floor(vA.w / 1000.0 + 0.0005), seed = vA.w - style * 1000.0;
  float id = floor(uv.x / bay), fl = floor(uv.y / H + 0.001), x = uv.x - id * bay, y = uv.y - fl * H;
  bool tinted = vB.r + vB.g + vB.b < 2.9;
  // Suites run two or three bays.
  float grp = floor(id / 2.0);
  vec3 r = bH3(vec2(grp + fl * 31.0, seed));
  vec3 team = tinted ? vB.rgb : pTeam(grp + seed);
  float mull = style == 1.0 ? 0.0 : bBar(x / (bay / 4.0), 0.035, bFW(fw.x / (bay / 4.0)));
  float post = bBar(uv.x / bay, style == 1.0 ? 0.05 : style == 2.0 ? 0.045 : 0.03, bFW(fw.x / bay));
  float tran = bLine(y - H * 0.78, 0.04, fw.y * 0.6) * (style == 1.0 ? 0.0 : 1.0);
  float frame = max(max(mull, post), tran);
  float level = style == 3.0 ? 0.6 + 0.5 * r.x : r.x < 0.16 ? 0.1 : r.x < 0.4 ? 0.45 + r.x : 0.8 + 0.7 * r.x;
  vec3 lc = style == 3.0 ? COOL : mix(COOL, WARM, 0.3 + 0.7 * r.y);
  vec3 R = vec3(bay, H + 0.4, style == 1.0 ? 9.0 : 7.0);
  vec3 room = vec3(0.4 + 0.8 * smoothstep(0.2, 1.0, y / H));
  if (det > 0.0) {
    float face; vec3 p = vec3(clamp(x, 0.01, bay - 0.01), clamp(y + 0.3, 0.01, R.y - 0.01), 0.0);
    vec3 h = pTrace(p, rd, R, face);
    int ri = style == 3.0 ? 2 + int(step(0.5, r.z)) : style == 2.0 ? (r.z < 0.5 ? 0 : 4) : r.z < 0.4 ? 0 : r.z < 0.7 ? 1 : 5;
    vec3 c = pRoomAt(ri, h, R, fract(r.z * 7.3 + id * 0.37), pw);
    // Ceiling downlights on a grid, with their pools on the walls.
    vec2 cg = vec2(h.x / (bay / 3.0), h.z / 2.2), cc = (fract(cg) - 0.5) * vec2(bay / 3.0, 2.2);
    float w = pw * (1.0 + h.z * 0.1);
    if (face == 2.0) c = vec3(0.5) + vec3(4.0) * pCov(length(cc) - 0.16, max(w * 1.5, 0.05)) + 0.5 * exp(-length(cc) * 1.5);
    else if (face < 1.5) {
      float s = face == 0.0 ? cc.x : cc.y;
      c *= 0.75 + 0.6 * exp(-abs(s) * 1.5) * smoothstep(0.5, R.y, h.y);
      if (face == 0.0 && style != 3.0) c = mix(c, team * 1.3 + 0.05, bPulse(h.y, 1.6, 2.9, w) * bPulse(h.x, bay * 0.2, bay * 0.8, w) * 0.7 * step(0.35, r.y));
    }
    // Guests near the glass.
    float t = 1.2 / rd.z; vec2 q = p.xy + rd.xy * t;
    if (style != 3.0 && 1.2 < h.z) c = mix(c, vec3(0.07, 0.065, 0.06), pPeople(q, 1.1, id * 3.0 + seed, style == 1.0 ? 0.6 : 0.4, w));
    // A little more contrast than the shared room photos carry.
    c = pow(max(c, 0.0), vec3(1.25)) * 1.1;
    room = mix(room, c, det);
  }
  // Blinds drawn partway in some bays.
  float bl = bH(vec2(id, seed + 5.0));
  float blind = style == 0.0 && bl > 0.72 ? bPulse(y, H * (1.0 - (bl - 0.72) * 2.5), H + 1.0, fw.y) : 0.0;
  room = mix(room, vec3(0.4), blind);
  vec3 frameC = style == 1.0 ? vec3(0.16, 0.42, 0.36) : style == 2.0 ? vec3(0.04) : vec3(0.3, 0.31, 0.32);
  vec3 e = lc * room * level * lit * 0.75 * pL[0].z;
  emit = mix(e, frameC * (irr + lc * 0.12 * level), frame);
  alb = mix(room * (style == 1.0 ? 0.1 : 0.06) + vec3(0.02, 0.025, 0.028), frameC, frame);
  dayGlow = (1.0 - frame) * 0.05;
  po.glass = style == 1.0 ? 0.0 : (1.0 - frame); po.f0 = 0.08;
  rough = mix(0.1, 0.5, frame); po.sky = style == 1.0 ? 0.45 : 0.7;
} else if (k == K_soffit) {
  float pitch = vA.y, D = vA.z;
  vec2 c = vec2((fract(uv.x / pitch) - 0.5) * pitch, uv.y - min(D * 0.5, 1.2));
  float d = length(c), res = bRes(pw / pitch);
  float pool = mix(0.4, 0.15 + 1.1 * exp(-d * 1.3), res);
  float lampc = pCov(d - 0.16, max(pw, 0.04));
  irr = irr * 0.5 + lit * pool * 0.9;
  emit += lit * lampc * 5.0;
  po.sky = 0.4;
} else if (k == K_ground) {
  vec4 nz = pNoise(uv / 23.0, dx / 23.0, dy / 23.0);
  alb *= mix(1.0, pGrain(vA.y == 1.0 ? 4 : 0, uv, dx, dy), 0.7) * (0.8 + 0.4 * nz.r);
  rough = 0.75;
  irr = COOL * flood * 1.1 + amb;
  if (vA.y == 1.0) {
    // Spill from the garage row and the downlights over it.
    float d = max(uv.y - ${f(MAIN.depth)}, 0.0), g = uv.x / ${f(MAIN.bay)};
    float on1 = mix(0.7, 0.3 + 0.9 * bH1(floor(g) + 3.0), bRes(fw.x / ${f(MAIN.bay)}));
    float across = mix(0.75, 0.5 + 0.5 * sin(fract(g) * 3.1416), exp(-d / 5.0));
    irr += lit * on1 * across * (1.5 * exp(-d / 7.0) + 0.25) * pL[0].y;
    float kerb = bPulse(uv.y, 39.5, 42.0, fw.y);
    alb = mix(alb, vec3(0.08, 0.13, 0.05), kerb * step(0.3, bH1(floor(uv.x / 20.0))));
  } else if (vA.y == 2.0) {
    irr += lit * 1.6;
    alb = mix(alb, vec3(0.7), bLine(uv.y + 9.0, 0.1, fw.y));
  } else if (vA.y == 3.0) {
    // Forecourt spill in front of the club.
    irr = irr * 1.3 + lit * 1.2 * exp(-max(uv.y - 8.0, 0.0) / 4.0) * (1.0 - smoothstep(20.0, 28.0, abs(uv.x)));
  } else {
    irr = COOL * flood * 1.5 + amb;
  }
} else if (k == K_tent) {
  float pitch = vA.z < 0.0 ? 2.4 : vA.y, span = vA.z, g = uv.x / pitch;
  float across = span > 0.0 ? uv.y / span : 0.5;
  float rib = bBar(g, 0.04, bFW(fw.x / pitch));
  float sag = mix(0.64, sin(fract(g) * 3.1416), bRes(fw.x / pitch));
  alb *= mix(1.0, pGrain(3, uv, dx, dy), 0.5) * (0.86 + 0.14 * sag) * (1.0 - 0.4 * rib);
  rough = 0.7;
  vec3 glow;
  if (span > 0.0) {
    // Lamps hung inside glow through the fabric, strongest over each shoulder; some bays are dimmer.
    float side = min(across, 1.0 - across) * span;
    float x1 = (fract(g) - 0.5) * pitch;
    float bayk = bH(vec2(floor(g), vA.w + 3.0));
    float lampd = length(vec2(x1 * 1.1, (side - span * 0.2) * 0.9));
    float e = (0.06 + 1.5 * exp(-lampd / 2.6)) * (bayk < 0.3 ? 0.3 : 0.6 + 0.8 * bayk);
    e *= smoothstep(0.0, 1.6, side) * 0.8 + 0.2;
    float seam = bBar(g, 0.07, bFW(fw.x / pitch));
    glow = lit * e * (1.0 - 0.85 * seam) * (0.6 + 0.5 * sag);
    alb *= 1.0 - 0.5 * seam;
    irr *= 0.25;
  } else {
    // Gable: shaded fabric around a framed, glazed arch that follows the roof line.
    float rise = -span, yy = uv.y - vA.y, t = clamp(yy / rise, 0.0, 1.0);
    float e = 0.06 + 0.4 * exp(-max(yy, 0.0) / (rise * 0.35)) * exp(-abs(uv.x) / (rise * 2.2));
    glow = lit * e * (1.0 - 0.7 * rib) * (0.7 + 0.4 * sag);
    irr *= 0.35;
    if (vA.y > 0.0) {
      float hw = floor(vA.w / 1000.0 + 0.0005) * 0.1, q = abs(uv.x) / hw;
      float arch = rise * pow(max(sin(3.1416 * clamp(0.5 + 0.5 * q, 0.0, 1.0)), 0.0), 0.75);
      float gl = pCov(max(max(yy - (arch - 0.9), 0.5 - yy), (q - 0.8) * hw), pw);
      float fr = max(bBar(uv.x / 1.8, 0.05, bFW(fw.x / 1.8)), bLine(yy - 0.5 - rise * 0.3, 0.06, fw.y * 0.6));
      float pane = bH(vec2(floor(uv.x / 1.8), mod(vA.w, 1000.0) + 8.0));
      vec2 cp = vec2((fract(uv.x / 3.6) - 0.5) * 3.6, yy - rise * 0.55);
      vec3 ins = mix(vec3(1.0), WARM, 0.7) * (0.6 + 1.0 * pane) * (0.6 + 0.8 * t) + WARM * 1.6 * exp(-length(cp) * 2.2);
      glow = mix(glow, ins * 1.6 * (1.0 - 0.9 * fr) * bLum(lit), gl);
      alb *= 1.0 - 0.88 * gl;
    }
  }
  emit = glow * 0.6 * pL[1].x;
  alb *= mix(1.0, 0.45, on);
} else if (k == K_tentWall) {
  float pitch = vA.y, H = vA.z, g = uv.x / pitch, id = floor(g), x = uv.x - id * pitch;
  vec3 r = bH3(vec2(id, vA.w));
  float win = bPulse(x, 0.45, pitch - 0.45, fw.x * 0.6) * bPulse(uv.y, r.x < 0.35 ? -1.0 : 0.9, H - 0.9, fw.y * 0.6) * step(0.15, r.y);
  vec3 inside = vec3(0.5 + 0.6 * smoothstep(0.5, H, uv.y));
  if (det > 0.0 && win > 0.0) {
    float face; vec3 R = vec3(pitch, H + 1.0, 10.0), p = vec3(clamp(x, 0.01, pitch - 0.01), uv.y, 0.0);
    vec3 h = pTrace(p, rd, R, face);
    vec3 c = pRoomAt(r.z < 0.5 ? 0 : 1, h, R, r.z, pw);
    vec2 q = p.xy + rd.xy * (1.5 / rd.z);
    c = mix(c, vec3(0.07), pPeople(q, 1.2, id + vA.w * 5.0, 0.5, pw));
    inside = mix(inside, c, det);
  }
  float rib = bBar(g, 0.03, bFW(fw.x / pitch));
  float skirt = max(bPulse(uv.y, -1.0, 0.7, fw.y * 0.6), bPulse(uv.y, H - 0.6, H + 1.0, fw.y * 0.6));
  float mullw = max(bBar(x / (pitch / 3.0), 0.025, bFW(fw.x / (pitch / 3.0))), bLine(uv.y - (H - 1.6), 0.04, fw.y * 0.6));
  inside *= 1.0 - 0.85 * mullw;
  float fab = (0.06 + 0.24 * smoothstep(0.5, H, uv.y)) * (1.0 - 0.7 * rib) * (0.6 + 0.8 * r.z) * (1.0 - 0.92 * skirt);
  float lvl = r.z < 0.2 ? 0.35 : 0.6 + 1.0 * r.z;
  emit = lit * mix(vec3(fab), mix(vec3(1.0), WARM, 0.6) * inside * lvl * 1.1, win) * pL[1].x;
  alb = mix(alb * (1.0 - 0.4 * rib) * (1.0 - 0.9 * skirt), inside * 0.08, win);
  irr *= 0.5;
  rough = 0.7;
} else if (k == K_lamp) {
  surface = false;
  emit = lit;
  alb = vec3(0.5);
} else if (k == K_louvre) {
  float s = bPer(uv.y / 0.35, 0.0, 0.55, bFW(fw.y / 0.35));
  float fr = bBar(uv.x / 2.5, 0.03, bFW(fw.x / 2.5));
  alb *= mix(0.35, 1.2, max(s, fr));
  nrm = normalize(N + B * (s - 0.5) * 0.6 * det);
  rough = 0.5; metal = 0.3;
  irr += lit;
  emit = WARM * 0.12 * (1.0 - s) * step(0.6, bH1(floor(uv.x / 2.5) + 1.0));
} else if (k == K_band) {
  float pitch = vA.y, H = vA.z, mode = vA.w, y = uv.y / H;
  float x = (fract(uv.x / pitch) - 0.5) * pitch;
  alb *= mix(1.0, pGrain(6, uv, dx, dy), 0.6) * (1.0 - 0.2 * bBar(uv.x / pitch, 0.01, bFW(fw.x / pitch)));
  rough = 0.45;
  if (mode < 0.5) irr += lit;
  else if (mode < 1.5) {
    float ln = bLine(uv.y - H * 0.5, 0.07, fw.y * 0.6);
    emit = lit * ln * 3.0;
    irr += lit * (0.12 + 0.5 * exp(-abs(uv.y - H * 0.5) * 5.0));
  } else if (mode < 2.5) irr += lit * exp(-abs(x) * 1.2) * (0.4 + y);
  else irr += lit * (0.15 + 1.1 * (1.0 - y) * (1.0 - y)) * (0.55 + 0.45 * cos(x / pitch * 6.283));
} else if (k == K_leaf) {
  vec4 lf = pNoise(uv / 2.0 + vL.xz * 0.1, dx / 2.0, dy / 2.0);
  alb *= 0.5 + 1.1 * lf.a;
  nrm = normalize(N + (lf.rgb - 0.5) * 1.2);
  rough = 0.9;
  irr += lit * (0.4 + lf.r);
} else if (k == K_rail) {
  surface = false;
  float bar = max(bBar(uv.x / vA.y, 0.015, bFW(fw.x / vA.y)), bPulse(uv.y, vA.z - 0.08, vA.z + 1.0, fw.y * 0.6));
  float vary = 0.6 + 0.8 * bH1(floor(uv.x / (vA.y * 3.0)) + 2.0);
  emit = mix(lit * 0.22 * vary * (1.2 - 0.6 * uv.y / vA.z), vec3(0.5) * (irr + lit * 0.3), bar);
  alb = mix(alb * 0.3, vec3(0.5), bar);
  po.glass = 1.0 - bar; po.f0 = 0.1; rough = 0.15;
} else if (k == K_sign) {
  float len = vA.y, H = vA.z, code = floor(vA.w + 0.5);
  float style = floor(code / 100.0); int wi = int(mod(code, 10.0)); float ti = mod(floor(code / 10.0), 10.0);
  float cell = floor(uv.x / len);
  vec2 q = vec2(uv.x - (cell + 0.5) * len, uv.y - H * 0.5);
  vec3 team = pTeam(ti + (style == 3.0 ? cell * 3.0 : 0.0));
  vec3 acc = mix(team, vec3(1.0), 0.15) / max(bLum(team), 0.12) * 0.35;
  if (style == 3.0) {
    // Repeating hoarding boards.
    float pick = mod(cell, 4.0);
    if (H > 1.5) wi = pick < 1.5 ? 1 : 7;
    vec3 bg = pick < 0.5 ? vec3(0.6) : pick < 1.5 ? vec3(0.03, 0.035, 0.05) : pick < 2.5 ? vec3(0.4, 0.04, 0.04) : vec3(0.03, 0.06, 0.18);
    if (H < 1.5) bg = team;
    float gl = pWord(wi, q, pFit(wi, len * 0.6, H * 0.8), dx, dy);
    vec3 ink = bLum(bg) > 0.35 ? vec3(0.05) : vec3(0.75);
    float seam = bBar(uv.x / len, 0.004, bFW(fw.x / len));
    alb = mix(bg, ink, gl) * (1.0 - 0.6 * seam);
    irr += lit * (0.3 + 0.6 * uv.y / H);
  } else {
    float rh = pFit(wi, len * (style == 2.0 ? 0.7 : 0.62), H * (style == 0.0 ? 1.05 : style == 4.0 ? 0.95 : 1.25));
    vec2 tq = style == 4.0 ? q + vec2(len > 30.0 ? len * 0.2 : 0.0, H * 0.04) : q + vec2(0.0, style == 0.0 ? H * 0.06 : 0.0);
    if (style == 4.0 && len > 30.0) rh = pFit(wi, len * 0.42, H * 0.95);
    float gl = pWord(wi, tq, rh, dx, dy);
    float half_ = pWordW[wi] * rh * ${f(ROW)} * 0.5;
    if (style == 4.0) {
      float l1 = bLine(tq.y - H * 0.2, 0.09, fw.y * 0.6) * bPulse(tq.x, half_ + 0.8, len * 2.0, pw);
      float l2 = bLine(tq.y + H * 0.36, 0.06, fw.y * 0.6);
      float l3 = bLine(tq.y + H * 0.1, 0.06, fw.y * 0.6) * bPulse(tq.x, -len * 2.0, -half_ - 0.8, pw);
      vec3 red = vec3(1.0, 0.16, 0.1);
      alb = mix(mix(alb, vec3(0.7), max(gl, max(l2, l3))), vec3(0.7, 0.08, 0.05), l1);
      emit = lit * (vec3(1.0, 0.82, 0.7) * gl * 1.6 + red * l1 * 3.0 + vec3(1.0, 0.96, 0.92) * max(l2, l3) * 1.8);
      irr += lit * 0.6;
    } else if (style == 0.0) {
      // Dark crown: lit letters between two fine lines.
      float side = bPulse(abs(q.x), half_ + 0.8, len, pw);
      float l1 = bLine(q.y - H * 0.12, 0.07, fw.y * 0.6) * side;
      float l2 = bLine(q.y + H * 0.34, 0.05, fw.y * 0.6);
      vec3 ink = mix(vec3(1.0, 0.8, 0.62), acc * 2.0, 0.35);
      alb = mix(alb, vec3(0.7), max(gl, l2));
      emit = lit * (ink * gl * 1.5 + acc * l1 * 3.0 + vec3(1.0, 0.95, 0.9) * l2 * 1.6);
      irr += lit * 0.6;
    } else if (style == 1.0) {
      bool pale = bLum(alb) > 0.35;
      vec3 ink = pale ? vec3(0.05) : vec3(0.85);
      float stripe = bPulse(uv.y, H * 0.08, H * 0.16, fw.y * 0.6);
      alb = mix(alb, ink, max(gl, stripe * 0.8));
      irr += lit * (pale ? 0.6 : 0.9) * (0.7 + 0.5 * (1.0 - uv.y / H));
      if (!pale) emit = lit * gl * 0.7;
    } else {
      float stripe = bPulse(uv.y, H * 0.1, H * 0.18, fw.y * 0.6);
      alb = mix(mix(alb, vec3(0.04, 0.05, 0.08), gl), vec3(0.55, 0.05, 0.04), stripe);
      irr += lit * (0.6 + 0.6 * (1.0 - uv.y / H));
    }
  }
  rough = 0.4;
}

if (surface) emit += alb * irr * mix(0.6, 1.0, ao);
emit *= pL[0].x;
if (k != K_lamp) { float pk = max(max(emit.r, emit.g), emit.b); emit = mix(emit / (1.0 + pL[1].w * pk), emit / (1.0 + pL[1].w * emit), 0.5); }
vec3 dayE = emit * dayGlow * 2.0;
diffuseColor.rgb = alb * mix(0.85, 1.0, ao);
roughnessFactor = rough; metalnessFactor = metal;
normal = normalize((viewMatrix * vec4(nrm, 0.0)).xyz);
totalEmissiveRadiance = emit * on * ex + dayE * (1.0 - on);
#ifdef SR_LIT
srWetMask = po.glass > 0.5 ? 0.3 : 1.0;
srPorosity = 0.3; srPuddleMask = k == K_ground ? 0.6 : 0.1;
srSkyVis = po.sky * mix(0.7, 1.0, ao);
#ifdef SR_BAKE_API
srAO = mix(0.4, 1.0, ao);
srOwnFixtures = 1.0;
#endif
#endif
}
`;

export const FRAG_PHYS = /* glsl */ `
if (po.glass > 0.0) {
  material.specularColor = mix(material.specularColor, vec3(0.0), po.glass);
  material.specularColorBlended = mix(material.specularColorBlended, vec3(0.0), po.glass);
  material.specularF90 *= 1.0 - po.glass;
}
`;

export const FRAG_AO = /* glsl */ `
{
#if !defined(SR_LIT) || !defined(SR_BAKE_API)
  reflectedLight.indirectDiffuse *= po.ao;
  reflectedLight.indirectSpecular *= po.ao;
#endif
  float night = bEnv.x;
  vec3 dsp = reflectedLight.directSpecular * (1.0 - night * 0.8);
  reflectedLight.directSpecular = dsp / (1.0 + max(max(dsp.r, dsp.g), dsp.b) * 0.5);
  if (po.glass > 0.0) {
    vec3 N0 = normalize(vN), Vv = normalize(cameraPosition - vW);
    float c1 = 1.0 - clamp(dot(N0, Vv), 0.0, 1.0), c2 = c1 * c1;
    float F = po.f0 + (0.6 - po.f0) * c2 * c2 * c1;
    vec3 R = reflect(-Vv, N0);
    vec3 amb = irradiance * RECIPROCAL_PI;
    vec3 sky = bEnvAt(normalize(vec3(R.x, max(R.y, 0.05), R.z)), 0.08);
    // Trees and low roofs fill the lower half of the reflection.
    vec3 low = amb * vec3(0.3, 0.34, 0.28) + bSunCol() * 0.03;
    vec3 env = mix(low, sky, smoothstep(0.0, 0.25, R.y));
    reflectedLight.indirectSpecular += env * F * po.glass * po.sky * mix(1.0, 0.5, night);
    reflectedLight.directDiffuse *= 1.0 - 0.5 * po.glass;
  }
}
`;
