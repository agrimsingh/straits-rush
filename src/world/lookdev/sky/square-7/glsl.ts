import { roomInfo, type RoomId } from '../../../buildings/rooms/catalog';
import { ROOM_GRADE, ROOMS_PARS } from '../../../buildings/rooms/glsl';
import { ATLAS_H, ATLAS_W, ROW } from './atlas';
import { G, K } from './plan';

const f = (n: number) => n.toFixed(4);

export const SCANS = ['plaster', 'granite', 'concrete', 'foliage', 'roof', 'timber', 'paving'] as const;
export const ROOMS = ['shop', 'cafe', 'restaurant', 'lobby', 'office-open', 'plant'] as const;

/** Interiors of the shared room library behind each kind of glazing. */
const POOLS: Record<string, RoomId[]> = {
  SHOP: ['fashion-store', 'cafe-mall', 'bookshop', 'bakery-cafe', 'bag-store', 'sushi-counter', 'homeware', 'cafe-chain', 'jeweller-modern', 'diner-casual', 'optician', 'dessert-cafe', 'boutique-quiet', 'korean-grill', 'gift-shop', 'trattoria'],
  RIB: ['fashion-store', 'bag-store', 'boutique-quiet', 'homeware', 'bookshop', 'cafe-chain', 'pharmacy', 'optician'],
  LOB: ['lobby-cream', 'hotel-lobby-grand', 'lobby-sandstone', 'condo-lobby'],
  OFF: ['open-corporate', 'open-collab', 'open-loft', 'meeting-board'],
  WIN: ['chinese-formal', 'cafe-roastery', 'trattoria', 'lounge-heritage', 'homeware', 'diner-casual', 'cafe-mall', 'bookshop'],
};
const pools = Object.entries(POOLS).map(([k, v]) => `const int Q_${k}[${v.length}] = int[${v.length}](${v.map((id) => roomInfo(id).code - 1).join(',')});`).join('\n');
const pick = (k: string) => `Q_${k}[min(int(x * ${POOLS[k].length}.0), ${POOLS[k].length - 1})]`;
// Only the imaging half of the shared room code is needed here.
const SHARED_ROOMS = ROOMS_PARS.slice(0, ROOMS_PARS.indexOf('// Goods and boards drawn')) + '\n#endif\n';

export const VERT_PARS = /* glsl */ `
attribute vec2 qUv; attribute vec4 qK; attribute vec4 qC; attribute vec4 qL;
varying vec2 vQUv; flat varying vec4 vQK; varying vec4 vQC; varying vec4 vQL; varying vec3 vQW; varying vec3 vQN;
`;
export const VERT_MAIN = /* glsl */ `
vQUv = qUv; vQK = qK; vQC = qC; vQL = qL; vQW = (modelMatrix * vec4(transformed, 1.0)).xyz; vQN = normal;
`;

export const FRAG_PARS = /* glsl */ `
uniform sampler2D qAtlas; uniform sampler2D qNoise; uniform mediump sampler2DArray qAlb; uniform mediump sampler2DArray qRooms;
uniform vec4 qU0; // ambient, truss spill, truss reach, authored light
uniform vec4 qU1; // shop, ribbon, lobby, car park
uniform vec4 qU2; // sign, lamp, accent, fixtures
uniform vec4 qU3; // scene light kept, knee, saturation, mesh glow
uniform vec4 qU4; // day gain, glass, lift, interior by day
uniform vec4 qU5; // gains: mall, east wing, powerhouse, warmth
uniform vec4 qU6; // wash, grain, slats, haze
uniform vec4 qU7; // ground y, room back
uniform vec4 qScan[${SCANS.length}]; // 1/avg lum, 1/size, layer
uniform vec4 qSet[${ROOMS.length}];  // first, count, aspect, depth
uniform vec4 qAvg[${ROOMS.length}];
varying vec2 vQUv; flat varying vec4 vQK; varying vec4 vQC; varying vec4 vQL; varying vec3 vQW; varying vec3 vQN;

float qH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 qH3(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
float qLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float qBox(float x, float a, float b, float w) { return clamp((min(x + w, b) - max(x - w, a)) / (2.0 * w), 0.0, 1.0); }
float qCum(float x, float a, float b) { return floor(x) * (b - a) + clamp(fract(x), a, b) - a; }
// Exact coverage of [a, b] in every unit cell over a footprint of full width w.
float qInt(float x, float a, float b, float w) { w = max(w, 1e-3); return clamp((qCum(x + 0.5 * w, a, b) - qCum(x - 0.5 * w, a, b)) / w, 0.0, 1.0); }
float qRes(float w) { return clamp(1.5 - w * 2.5, 0.0, 1.0); }
vec3 qSat(vec3 c) { return max(mix(vec3(qLum(c)), c, qU3.z), 0.0); }
vec3 qTemp(float t) {
  t = clamp(t, 0.0, 1.0);
  return qSat(t < 0.5 ? mix(vec3(0.86, 0.95, 1.1), vec3(1.05, 0.95, 0.82), t * 2.0) : mix(vec3(1.05, 0.95, 0.82), vec3(1.22, 0.86, 0.54), t * 2.0 - 1.0));
}
const vec3 Q_BLUE = vec3(0.22, 0.42, 1.5);

vec2 qGlyph(float row, vec2 uv, vec2 dx, vec2 dy) {
  vec2 sc = vec2(1.0, ${f(ROW / ATLAS_H)});
  vec2 o = vec2(0.0, 1.0 - (row + 1.0) * sc.y);
  dx *= sc; dy *= sc;
  float m = max(length(dx), length(dy)) * ${f(ATLAS_W)} / 16.0;
  if (m > 1.0) { dx /= m; dy /= m; }
  return textureGrad(qAtlas, o + clamp(uv, vec2(0.002, 0.03), vec2(0.998, 0.97)) * sc, dx, dy).rg;
}

float qGrain(int i, vec2 wp, vec2 gx, vec2 gy) {
  vec4 s = qScan[i];
  float g = qLum(textureGrad(qAlb, vec3(wp * s.y, s.z), gx * s.y, gy * s.y).rgb) * s.x;
  return mix(1.0, clamp(g, 0.45, 1.7), qU6.y);
}

// Interior behind an opening. p in metres inside a room of width rw and height rh.
vec3 qRoom(int i, vec2 p, vec2 size, vec3 rd, float seed, float pw) {
  vec4 S = qSet[i]; vec4 A = qAvg[i];
  vec3 R = vec3(size, S.w), o = vec3(clamp(p, vec2(0.01), size - 0.01), 0.0);
  vec3 inv = 1.0 / ((step(0.0, rd) * 2.0 - 1.0) * max(abs(rd), vec3(1e-3)));
  vec3 tb = (step(0.0, rd) * R - o) * inv;
  vec3 h = clamp((o + rd * max(min(min(tb.x, tb.y), tb.z), 0.0)) / R, 0.0, 1.0);
  vec2 iuv = 0.5 + (h.xy - 0.5) / (1.0 + qU7.y * h.z);
  if (fract(seed * 13.7) > 0.5) iuv.x = 1.0 - iuv.x;
  vec2 gd = vec2(pw / size.x, 0.0);
  return textureGrad(qRooms, vec3(iuv, S.x + min(S.y - 1.0, floor(fract(seed) * S.y))), gd, gd.yx).rgb * A.a;
}

// Bindings the shared room code expects.
#define bRooms qRooms
#define bScanOn vec4(1.0, qU7.z, qU7.y, 1.0)
#define bEnv vec4(srNight, 0.0, 0.8, 1.0)
#define bLum qLum
#define bH qH
float bH1(float p) { return qH(vec2(p, 1.7)); }
vec4 bNzLod(vec2 p, float l) { return textureLod(qNoise, p * 0.05, l); }
${SHARED_ROOMS}
${pools}
int qPick(int st, float x) {
  if (st == ${G.shop}) return ${pick('SHOP')};
  if (st == ${G.ribbon}) return ${pick('RIB')};
  if (st == ${G.curtain}) return ${pick('OFF')};
  if (st == ${G.window}) return ${pick('WIN')};
  return ${pick('LOB')};
}
// The library's own response, in scene units.
vec3 qRoomOut(vec3 c, float warm, float gain, float on, float nk) {
  c *= 1.0 + ${f(ROOM_GRADE.glow)} * smoothstep(1.3, 2.6, qLum(c)) * on * nk;
  c *= bPinLight(warm, 0.6 * mix(0.3, 1.0, on)) * vec3(1.0, 0.99, 1.08);
  c = pow(max(c, vec3(1e-4)), vec3(mix(${f(ROOM_GRADE.contrastDay)}, ${f(ROOM_GRADE.contrast)}, nk)));
  vec3 e = c * mix(${f(ROOM_GRADE.day * 2.5)}, ${f(ROOM_GRADE.night)}, nk) * 0.8 * 1.15 * mix(${f(ROOM_GRADE.closedNight)}, gain, on);
  return e / (1.0 + mix(1.2, ${f(ROOM_GRADE.shoulder)}, nk) * max(e.r, max(e.g, e.b)));
}

vec2 qSeg(vec2 p, vec2 a, vec2 b) { vec2 e = b - a; return a + e * clamp(dot(p - a, e) / dot(e, e), 0.0, 1.0); }
// Spill from the floodlight truss along Raffles Avenue.
float qTruss(vec3 P, vec3 N, float hag) {
  vec2 a = qSeg(P.xz, vec2(860.0, -733.0), vec2(440.0, -751.0)), b = qSeg(P.xz, vec2(440.0, -751.0), vec2(300.0, -880.0));
  vec2 q = dot(a - P.xz, a - P.xz) < dot(b - P.xz, b - P.xz) ? a : b;
  vec3 d = vec3(q.x - P.x, 8.5 - hag, q.y - P.z);
  float r = length(d);
  float ndl = clamp(dot(N, d / max(r, 1e-3)) * 0.8 + 0.2, 0.0, 1.0);
  float fall = 1.0 / (1.0 + (r * r) / (qU0.z * qU0.z));
  // banks of lamps every 28 m
  float bank = 0.82 + 0.18 * cos(q.x / 28.0 * 6.2832);
  return ndl * fall * bank;
}

// Cones thrown by wall fixtures spaced along the wall.
float qCones(vec2 uv, float pitch, float y, float dir) {
  float u = (fract(uv.x / pitch) - 0.5) * pitch, v = (uv.y - y) * dir;
  float w = 0.5 + max(v, 0.0) * 0.7;
  float c = exp(-u * u / (w * w)) * exp(-max(v, 0.0) / 4.0) * smoothstep(-0.2, 0.4, v);
  return c + 0.3 * exp(-(u * u + v * v) / 3.0);
}

// Fixtures differ in strength from bay to bay; keyed by place so wall and opening agree.
float qFix(vec3 P, vec3 T, float u, float pitch) {
  vec2 c = P.xz + T.xz * ((floor(u / pitch) + 0.5) * pitch - u);
  float k = 0.5 + 0.5 * sin(dot(c, vec2(0.41, 0.37)) + 1.3);
  return 0.2 + 1.3 * k;
}

vec3 qEnv(vec3 d, float r) {
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
  return textureLod(envMap, envMapRotation * d, roughnessToMip(r)).rgb * envMapIntensity;
#else
  return srSkyColor * (1.0 + 0.5 * (1.0 - max(d.y, 0.0)));
#endif
}

struct QOut { vec3 alb; float rough; float ao; float sun; vec3 emit; vec3 room; float glass; vec3 f0; vec2 tilt; float gvis; };
`;

export const FRAG_MAIN = /* glsl */ `
QOut qo;
qo.alb = vQC.rgb; qo.rough = 0.8; qo.ao = vQC.a; qo.sun = 1.0; qo.emit = vec3(0.0); qo.room = vec3(0.0); qo.glass = 0.0; qo.f0 = vec3(0.08); qo.tilt = vec2(0.0); qo.gvis = 1.0;
vec3 qN = normalize(vQN);
vec3 qT = abs(qN.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(qN.z, 0.0, -qN.x));
vec3 qB = cross(qN, qT);
vec3 qToE = cameraPosition - vQW; float qDist = length(qToE); vec3 qV = qToE / qDist;
float qOn = smoothstep(0.15, 0.7, srNight);
float qEx = 1.0 / max(srExposure, 1.0);
vec3 qPert = vec3(0.0);
{
  int kind = int(vQK.x + 0.5);
  vec2 uv = vQUv, dx = dFdx(uv), dy = dFdy(uv);
  vec2 px = max(vec2(length(vec2(dx.x, dy.x)), length(vec2(dx.y, dy.y))), vec2(1e-4));
  float fw = max(px.x, px.y), foot = max(min(px.x, px.y), 0.25 * fw);
  float hag = vQW.y - qU7.x;
  float vn = max(dot(qV, qN), 0.15);
  vec2 sl = -vec2(dot(qV, qT), dot(qV, qB)) / vn;
  vec3 rd = normalize(vec3(sl, 1.0));
  bool horiz = abs(qN.y) > 0.7;
  vec2 wp = horiz ? vQW.xz : vec2(dot(vQW, qT), vQW.y);
  vec3 wx = dFdx(vQW), wy = dFdy(vQW);
  vec2 gx = horiz ? wx.xz : vec2(dot(wx, qT), wx.y), gy = horiz ? wy.xz : vec2(dot(wy, qT), wy.y);
  vec4 n1 = textureGrad(qNoise, wp / 29.0, gx / 29.0, gy / 29.0);
  vec4 n2 = textureGrad(qNoise, wp / vec2(7.0, 16.0), gx / vec2(7.0, 16.0), gy / vec2(7.0, 16.0));
  float wear = 0.93 + 0.14 * n1.r - 0.08 * smoothstep(0.55, 0.9, n2.g) * n1.b;
  float zone = vQL.a < 0.5 ? qU5.x : vQL.a < 1.5 ? qU5.y : qU5.z;
  bool plant = vQL.a > 1.5;

  // Irradiance after dark: city glow, truss spill and authored light.
  float upK = qN.y > 0.7 ? 0.7 : qN.y < -0.7 ? 0.5 : 0.85 + 0.3 * max(dot(qN.xz, normalize(vec2(-0.6, 0.8))), 0.0);
  vec3 irr = vec3(0.95, 0.98, 1.05) * qU0.x * upK * (0.9 + 0.2 * n1.b);
  float spillK = 1.0;
  if (plant) {
    // Floodlight spill gathers under each bank of lamps and fades up the wall and away from the road.
    float bankK = 0.5 + 0.5 * cos((vQW.x - 474.0) / 13.0 * 6.2832);
    float away = exp(-max(vQW.z + 733.0, 0.0) / 16.0);
    spillK = (0.6 + 0.75 * bankK * bankK) * mix(0.55, 1.0, away) * mix(1.1, 0.6, smoothstep(6.0, 19.0, hag));
  }
  irr += (plant ? vec3(1.02, 0.98, 0.97) : vec3(0.93, 0.98, 1.08)) * qU0.y * qTruss(vQW, qN, hag) * zone * spillK;
  // Authored light leans one way, so that relief keeps a lit and a shaded side.
  float lean = horiz ? 1.0 : 0.55 + 0.8 * (0.5 + 0.5 * dot(normalize(qN.xz), normalize(vec2(0.2, 0.98))));
  irr += vQL.rgb * qU0.w * zone * lean;
  vec3 emit = vec3(0.0);
  float lit = 1.0; // share of the surface that takes irradiance
  vec2 S = max(vQK.yz, vec2(0.01));

  if (kind == ${K.render} || kind == ${K.stone}) {
    bool stone = kind == ${K.stone};
    float g = foot < 0.25 ? mix(qGrain(stone ? 1 : 0, wp, gx, gy), 1.0, stone ? 0.35 : 0.5) : 1.0;
    vec2 tile = stone ? vec2(1.2, 0.6) : vec2(3.0, 1.5);
    vec2 tq = wp / tile; tq.x += stone ? 0.5 * mod(floor(tq.y), 2.0) : 0.0;
    float joint = max(qInt(tq.x, 0.0, 0.012 / tile.x * 1.5, px.x / tile.x), qInt(tq.y, 0.0, 0.018 / tile.y, px.y / tile.y));
    float pv = (qH(floor(tq)) - 0.5) * (stone ? 0.16 : 0.03) * qRes(fw / tile.y);
    qo.alb *= wear * g * (1.0 + pv) * (1.0 - (stone ? 0.3 : 0.12) * joint);
    qo.rough = stone ? 0.7 : 0.85;
    if (vQK.y > 0.0) {
      float dir = vQK.w > 1.5 ? 1.0 : -1.0;
      irr += qTemp(plant ? 0.75 : 0.55) * qCones(uv, vQK.y, vQK.z, dir) * qU2.w * zone * (plant ? qFix(vQW, qT, uv.x, vQK.y) : 1.0);
    }
    if (!horiz) qo.alb *= mix(0.72, 1.0, smoothstep(0.0, 1.2, hag));
  } else if (kind == ${K.metal}) {
    qo.alb *= 0.95 + 0.1 * n1.r; qo.rough = vQK.y > 0.0 ? vQK.y : 0.5;
    float j = vQK.z > 0.5 ? 0.0 : qInt(uv.x / 1.5, 0.0, 0.012, px.x / 1.5);
    qo.alb *= 1.0 - 0.2 * j;
  } else if (kind == ${K.timber}) {
    float g = qGrain(5, wp, gx, gy);
    float pl = qInt(uv.x / 0.25, 0.0, 0.08, px.x / 0.25);
    qo.alb *= g * (0.9 + 0.2 * mix(0.5, qH(vec2(floor(uv.x / 0.25), 3.0)), qRes(px.x / 0.25))) * (1.0 - 0.4 * pl) * wear;
  } else if (kind == ${K.slats}) {
    // Staggered bronze slats over a dark backing.
    float P = 0.62, ry = uv.y / P, row = floor(ry), w = px.y / P;
    float len = 5.0 + 4.0 * qH(vec2(row, 1.0));
    float rx = (uv.x + qH(vec2(row, 2.0)) * 9.0) / len;
    float res = qRes(w);
    float tone = mix(0.5, qH(vec2(floor(rx), row)), res);
    float broad = qH(vec2(floor(uv.x / 9.0), floor(uv.y / 2.5)));
    float gap = qInt(ry, 0.0, 0.24, w);
    float lip = qInt(ry, 0.24, 0.36, w);
    float cut = qInt(rx, 0.0, 0.012, px.x / len);
    vec3 a = qo.alb * (0.62 + 0.8 * tone) * (0.9 + 0.2 * broad) * wear;
    a = mix(a, a * vec3(1.12, 1.0, 0.88), tone);
    a *= 1.0 + 0.35 * lip * res;
    qo.alb = mix(a, a * 0.25, max(gap, cut) * 0.85);
    qo.rough = 0.5;
    qPert = qB * (0.35 - 0.5 * fract(ry)) * res * 0.6;
    qo.sun = 1.0 - 0.5 * gap;
    irr *= (1.0 - 0.5 * gap) * (1.0 + 0.4 * lip * res);
    irr += qTemp(0.7) * vQK.y * qU6.x * zone * exp(-max(hag - vQK.z, 0.0) / 3.5) * (1.0 - 0.6 * gap);
  } else if (kind == ${K.glass}) {
    float force = floor(vQK.w / 1000.0 + 0.0005), code = vQK.w - force * 1000.0;
    int st = int(mod(code, 10.0) + 0.5); float seed = floor(code / 10.0 + 0.01);
    bool shop = st == ${G.shop}, rib = st == ${G.ribbon}, lob = st == ${G.lobby}, cur = st == ${G.curtain}, win = st == ${G.window};
    float unitW = shop ? 8.0 : rib ? 8.0 : lob ? 10.0 : cur ? 9.0 : win ? 7.0 : 12.0;
    float nu = max(1.0, floor(S.x / unitW + 0.5)), uw = S.x / nu;
    float flH = cur ? 4.4 : lob ? 5.2 : S.y;
    float nf = max(1.0, floor(S.y / flH + 0.5)), fh = S.y / nf;
    vec2 id = min(floor(vec2(uv.x / uw, uv.y / fh)), vec2(nu, nf) - 1.0); vec2 q = uv - id * vec2(uw, fh);
    vec3 r = qH3(id + seed * 7.13 + float(st) * 3.1);
    // lit rooms gather into runs of two or three
    float run = qH(vec2(floor((id.x + floor(seed * 0.37)) / 2.5), id.y) + seed * 1.91);
    float pick = mix(r.y, run, rib || cur ? 0.7 : 0.3);
    float on = shop ? step(0.1, pick) : rib ? step(0.32, pick) : lob ? 1.0 : cur ? step(0.55, pick) : win ? step(0.4, pick) : step(0.4, pick);
    if (force > 0.5) on = force > 1.5 ? 1.0 : 0.0;
    int room = shop ? int(r.x * 2.99) : rib ? 0 : lob ? 3 : cur ? 4 : win ? 2 : 3;
    int L = qPick(st, r.x);
    float lvl = shop ? qU1.x : rib ? qU1.y : lob ? qU1.z : cur ? qU1.y * 0.6 : win ? qU1.y * 0.85 : qU1.y * 0.6;
    lvl *= 0.8 + 0.4 * r.z;
    float warm = rib ? 0.15 + 0.2 * r.z : lob ? 0.65 : cur ? 0.3 : clamp(mix(B_PIN[L].z, qU5.w, 0.3) + (r.z - 0.5) * 0.4, 0.0, 1.0);
    // Mullions.
    float mp = shop ? 2.4 : rib ? 1.6 : lob ? 2.2 : win ? 2.2 : 1.5;
    float nm = max(1.0, floor(uw / mp + 0.5)), mw = uw / nm;
    float bar = qInt(q.x / mw, 0.0, 0.06 / mw, px.x / mw);
    float pier = nu > 1.0 ? qInt(uv.x / uw, 0.0, (shop ? 0.4 : 0.14) / uw, px.x / uw) : 0.0;
    float tr = 0.0;
    if (shop || lob) tr = qBox(q.y, fh - 0.8, fh - 0.74, px.y * 0.5);
    if (cur) tr = max(qInt(q.y / (fh / 2.0), 0.0, 0.04, px.y / (fh / 2.0)), qInt(uv.y / fh, 0.0, 0.16, px.y / fh));
    if (win) tr = qBox(q.y, fh * 0.78, fh * 0.78 + 0.06, px.y * 0.5);
    float edge = max(1.0 - qBox(uv.y, 0.07, S.y - 0.07, px.y * 0.5), 1.0 - qBox(uv.x, 0.07, S.x - 0.07, px.x * 0.5));
    float frameC = clamp(max(max(bar, pier), max(tr, edge)), 0.0, 1.0);
    // Upper windows sit above a spandrel, so the room behind them reaches lower.
    float below = win ? 0.7 : rib ? max(3.2 - fh, 0.0) * 0.6 : 0.0;
    vec2 RS = vec2(uw, max(fh + below, 2.8));
    float far = smoothstep(0.25, 0.8, foot);
    vec3 avg = qAvg[room].rgb * qAvg[room].a / 0.3;
    vec3 rc = avg;
    vec3 ray = normalize(vec3(-dot(qV, qT), -dot(qV, qB), max(dot(qV, qN), 0.06)));
    if (far < 1.0) {
      vec3 img = bPinsOn() ? bPinImg(L, q + vec2(0.0, below), RS, ray, fract(r.z * 7.3) > 0.5, max(min(px.x, px.y), 1e-3), 1.0 - smoothstep(45.0, 70.0, qDist), false)
        : qRoom(room, q + vec2(0.0, below), RS, rd, r.x * 0.73 + r.z, foot) / 0.3;
      rc = mix(img, avg, far);
    }
    float occ = mix(0.7, 1.0, smoothstep(0.0, 0.25, 1.0 - q.y / fh)) * mix(0.8, 1.0, smoothstep(0.0, 0.4, min(q.x, uw - q.x)));
    float onF = mix(on, 0.7, smoothstep(0.3, 1.0, px.x / uw));
    vec3 inE = qRoomOut(rc * occ * mix(0.8, 1.0, smoothstep(0.05, 0.6, ray.z)), warm, lvl, onF, qOn);
    if (rib) {
      // blue strip along the head of the ribbon
      float strip = qBox(uv.y, S.y - 0.42, S.y - 0.14, px.y * 0.5);
      emit += (qSat(Q_BLUE) * 1.3 * strip + qSat(Q_BLUE) * 0.1 * exp(-(S.y - uv.y) / 0.8)) * qU2.z * (1.0 - frameC);
      inE *= 1.0 - strip;
    }
    vec3 fc = cur ? vec3(0.05, 0.055, 0.06) : vec3(0.07, 0.07, 0.07);
    qo.alb = mix(vec3(0.006), fc, frameC);
    qo.glass = 1.0 - frameC;
    qo.f0 = vQC.rgb * (cur ? 0.25 : rib ? 0.16 : 0.07) * qU4.y;
    vec2 pid = floor(vec2(uv.x / mw, uv.y / 2.2)) + seed;
    qo.tilt = (vec2(qH(pid), qH(pid + 4.0)) - 0.5) * 0.02;
    qo.gvis = shop || lob ? 0.6 : 1.0;
    qo.room = inE * (1.0 - frameC);
    lit = frameC * 0.6;
    qo.ao *= 0.9;
  } else if (kind == ${K.grid}) {
    // Whole elevations for rear faces and distance.
    int st = int(vQK.w + 0.5);
    vec2 g = uv / S, w = px / S, id = floor(g);
    vec4 O = st == 0 ? vec4(0.14, 0.3, 0.86, 0.82) : st == 1 ? vec4(0.0, 0.38, 1.0, 0.72) : st == 2 ? vec4(0.02, 0.3, 0.98, 0.75) : vec4(0.03, 0.12, 0.97, 0.95);
    float open = qInt(g.x, O.x, O.z, w.x) * qInt(g.y, O.y, O.w, w.y);
    if (st == 1) open *= qInt(g.x / 3.0, 0.0, 0.67, w.x / 3.0);
    float mull = qInt(g.x * 4.0, 0.0, 0.06, w.x * 4.0);
    vec3 r = qH3(id + floor(vQW.xz / 60.0) * 1.7);
    float run = qH(vec2(floor(id.x / 2.0), id.y) + 5.0);
    float on = step(st == 0 ? 0.4 : 0.45, mix(r.x, run, 0.5));
    on = mix(on, 0.55, smoothstep(0.3, 0.8, max(w.x, w.y)));
    vec2 q = clamp((fract(g) - O.xy) / (O.zw - O.xy), 0.0, 1.0);
    float far = smoothstep(0.1, 0.4, foot);
    int room = st == 0 ? 3 : st == 3 ? 4 : 0;
    vec3 rc = qAvg[room].rgb * qAvg[room].a / 0.3 * mix(0.8, 1.2, q.y);
    if (far < 1.0 && open > 0.01) {
      vec2 RS = (O.zw - O.xy) * S + vec2(0.0, 0.6);
      vec3 img = bPinsOn() ? bPinImg(qPick(st == 3 ? ${G.curtain} : st == 0 ? ${G.window} : ${G.ribbon}, r.z), q * (RS - vec2(0.0, 0.6)) + vec2(0.0, 0.6), RS, rd, r.y > 0.5, max(min(px.x, px.y), 1e-3), 0.0, false)
        : qRoom(room, q * RS, RS, rd, r.z, foot) / 0.3;
      rc = mix(img, rc, far);
    }
    vec3 wall = qo.alb * wear;
    if (st == 1) wall *= 0.75 + 0.5 * mix(0.5, qH(vec2(floor(uv.x / 6.0), floor(uv.y / 0.62))), qRes(px.y / 0.62));
    else if (foot < 0.25) wall *= mix(qGrain(0, wp, gx, gy), 1.0, 0.5);
    float gl = open * (1.0 - mull);
    qo.alb = mix(wall, vec3(0.006), gl);
    qo.glass = gl; qo.f0 = vec3(0.1, 0.12, 0.14) * qU4.y; qo.gvis = 0.8;
    qo.sun = 1.0 - 0.4 * open * (st == 0 ? 1.0 : 0.4);
    qo.ao *= 1.0 - 0.2 * open;
    qo.room = qRoomOut(rc, st == 1 ? 0.3 : 0.5 + 0.3 * r.z, qU1.y * (0.6 + 0.4 * r.y), on, qOn) * gl;
    lit = 1.0 - gl;
  } else if (kind == ${K.louvre}) {
    float P = 0.16, w = px.y / P, res = qRes(w);
    float gap = qInt(uv.y / P, 0.0, 0.4, w);
    float edge = 1.0 - qBox(uv.x, 0.08, S.x - 0.08, px.x * 0.5) * qBox(uv.y, 0.08, S.y - 0.08, px.y * 0.5);
    float post = S.x > 3.0 ? qInt(uv.x / (S.x / floor(S.x / 1.8 + 0.5)), 0.0, 0.03, px.x / 1.8) : 0.0;
    gap *= 1.0 - max(edge, post);
    qo.alb *= (1.0 - 0.6 * gap) * wear;
    qo.rough = 0.55; qPert = qB * -0.5 * res * (1.0 - gap);
    irr *= 1.0 - 0.55 * gap;
    emit = qTemp(0.5) * gap * vQK.w * (0.5 + 0.5 * n2.r);
    if (plant) irr += qTemp(0.75) * qCones(vec2(uv.x, uv.y - S.y), S.x, -0.1, -1.0) * qU2.w * zone * qFix(vQW, qT, uv.x, S.x);
  } else if (kind == ${K.shutter} || kind == ${K.door}) {
    bool sh = kind == ${K.shutter};
    float edge = 1.0 - qBox(uv.x, 0.1, S.x - 0.1, px.x * 0.5) * qBox(uv.y, -1.0, S.y - 0.1, px.y * 0.5);
    float rib = sh ? qInt(uv.y / 0.12, 0.0, 0.25, px.y / 0.12) : qBox(uv.x, S.x * 0.5 - 0.015, S.x * 0.5 + 0.015, px.x * 0.5);
    float vent = sh ? 0.0 : qBox(uv.y, 0.3, 0.9, px.y * 0.5) * qInt(uv.x / (S.x * 0.5), 0.2, 0.8, px.x / S.x * 2.0);
    qo.alb *= (1.0 - 0.3 * rib) * (1.0 - 0.5 * vent) * (1.0 - 0.5 * edge) * wear * mix(0.8, 1.0, smoothstep(0.0, 1.0, uv.y));
    qo.rough = 0.5;
    if (plant) irr += qTemp(0.75) * qCones(vec2(uv.x, uv.y - S.y), S.x, sh ? -0.1 : 1.6, -1.0) * qU2.w * zone * qFix(vQW, qT, uv.x, S.x) + qTemp(0.8) * (sh ? 0.0 : 0.35 * exp(-(S.y - uv.y) / 1.5));
  } else if (kind == ${K.mesh}) {
    // Framed mesh screen standing off the plant hall.
    float nl = max(1.0, vQK.w), lw = S.x / nl;
    float fr = 1.0 - qBox(uv.x, 0.14, S.x - 0.14, px.x * 0.5) * qBox(uv.y, 0.14, S.y - 0.14, px.y * 0.5);
    float mu = qInt((uv.x + 0.05) / lw, 0.0, 0.1 / lw, px.x / lw);
    float frameC = max(fr, mu);
    float weave = max(qInt(uv.x / 0.12, 0.0, 0.45, px.x / 0.12), qInt(uv.y / 0.12, 0.0, 0.45, px.y / 0.12));
    // What stands behind: roof trusses above, a pale beam and dark plant below.
    vec2 b = uv + sl * 2.5;
    float seed = floor(vQW.x / 7.0 + vQW.z / 7.0);
    float v = b.y / S.y;
    float upper = smoothstep(0.5, 0.56, v);
    float truss = qInt((b.y + b.x * 0.08) / 0.8, 0.0, 0.4, px.y / 0.8) * upper;
    float brace = qInt(b.x / 3.0, 0.0, 0.1, px.x / 3.0) * upper;
    float beam = qBox(v, 0.16, 0.24, 0.01);
    float col = qInt(b.x / 4.5, 0.0, 0.08, px.x / 4.5);
    float back = 0.35 + 0.5 * max(truss, brace * 0.7) + 0.6 * beam + 0.3 * col + 0.25 * smoothstep(0.6, 1.0, v);
    vec3 meshC = qo.alb * 0.8;
    vec3 inner = mix(vec3(0.2, 0.19, 0.16) * back * 1.6, meshC, 0.5 + 0.3 * weave);
    qo.alb = mix(inner * wear, qo.alb, frameC);
    qo.rough = 0.6; qo.sun = mix(0.8, 1.0, frameC); qo.ao *= mix(0.85, 1.0, frameC);
    // A few work lights inside the hall show through the mesh.
    float lampX = fract((b.x + seed * 3.0) / 9.0) - 0.5;
    float hall = (0.25 + 0.75 * exp(-lampX * lampX * 10.0)) * (0.4 + 0.6 * smoothstep(0.0, 0.8, v)) * (0.5 + back);
    emit = qTemp(0.35) * hall * qU3.w * 0.25 * (1.0 - frameC) * (1.0 - 0.5 * weave);
    lit = mix(0.65, 1.0, frameC);
  } else if (kind == ${K.soffit}) {
    float P = max(vQK.y, 1.0);
    vec2 q = (fract(uv / P) - 0.5) * P;
    float d = length(q);
    float spot = (1.0 - smoothstep(0.06, 0.09 + fw, d)) * min(1.0, 0.09 / max(fw, 0.01));
    spot = mix(spot, 0.03 / (P * P), smoothstep(0.15, 0.6, fw));
    float halo = exp(-d / (P * 0.3));
    if (vQK.w > 0.5) { spot = 0.0; halo = 0.3; }
    float joint = qInt(uv.x / 1.2, 0.0, 0.02, px.x / 1.2);
    qo.alb *= (1.0 - 0.2 * joint) * wear;
    irr += qTemp(qU5.w) * (0.2 + 0.35 * halo) * vQK.z * zone;
    emit = qTemp(qU5.w) * spot * qU2.y * 1.4 * min(vQK.z, 1.0);
  } else if (kind == ${K.park}) {
    // Car park seen through its mouth: rows of strip lights running inward.
    vec3 R = vec3(S.x, S.y, 22.0), o = vec3(clamp(uv, vec2(0.01), S - 0.01), 0.0);
    vec3 inv = 1.0 / ((step(0.0, rd) * 2.0 - 1.0) * max(abs(rd), vec3(1e-3)));
    vec3 tb = (step(0.0, rd) * R - o) * inv;
    float t = max(min(min(tb.x, tb.y), tb.z), 0.0);
    vec3 h = o + rd * t;
    float w = foot * (1.0 + h.z * 0.1);
    vec2 cq = vec2(h.x / 6.0, h.z / 5.0);
    float pool = exp(-dot(fract(cq) - 0.5, fract(cq) - 0.5) * 6.0);
    vec3 c;
    if (t == tb.y && rd.y > 0.0) {
      float strip = qInt(cq.x, 0.47, 0.53, w / 6.0) * qInt(cq.y, 0.3, 0.7, w / 5.0);
      float beam = qInt(h.z / 8.0, 0.0, 0.08, w / 8.0);
      c = vec3(0.35 + 0.5 * pool) * (1.0 - 0.4 * beam) + strip * 6.0;
    } else if (t == tb.y) {
      float ln = qInt(h.x / 2.6, 0.0, 0.04, w / 2.6);
      c = vec3(0.18 + 0.2 * pool + 0.2 * ln);
    } else {
      c = vec3(0.3 + 0.3 * h.y / S.y) * (0.7 + 0.5 * pool);
      if (t == tb.z) c += vec3(0.2, 0.5, 1.4) * qBox(h.y, 2.4, 2.9, w) * qInt(h.x / 12.0, 0.3, 0.7, w / 12.0);
    }
    // columns and parked cars on planes inside
    for (int i = 0; i < 3; i++) {
      float z = 5.0 + float(i) * 6.0;
      if (z < h.z) {
        vec2 q = o.xy + rd.xy * (z / max(rd.z, 0.05));
        float cx = (q.x + float(i) * 2.0) / 8.0;
        if (fract(cx) < 0.08) { c = vec3(0.55) * (0.6 + 0.5 * q.y / S.y) * (1.0 - 0.15 * float(i)); if (q.y < 1.0) c *= vec3(1.0, 0.85, 0.4); break; }
        float car = floor(q.x / 2.7), cu = fract(q.x / 2.7);
        float rr = qH(vec2(car, float(i) + 3.0));
        float top = abs(cu - 0.5) < 0.25 ? 1.45 : 0.95;
        if (i > 0 && rr > 0.35 && abs(cu - 0.5) < 0.36 && q.y < top) { c = vec3(0.12 + 0.4 * fract(rr * 7.0)) * (q.y > 0.95 ? 0.5 : 1.0); break; }
      }
    }
    c *= 1.0 - 0.45 * clamp(h.z / 22.0, 0.0, 1.0);
    qo.alb = min(c, vec3(1.0)) * 0.12;
    qo.sun = 0.0; qo.ao = 0.5;
    emit = c * qTemp(0.3) * qU1.w;
    lit = 0.0;
  } else if (kind == ${K.sign}) {
    float row = mod(vQK.w, 16.0); int st = int(floor(vQK.w / 16.0 + 0.01));
    vec2 sc = 1.0 / S;
    vec2 gl = qGlyph(row, uv * sc, dx * sc, dy * sc);
    float g = clamp(gl.r * 1.15, 0.0, 1.0);
    float edge = 1.0 - qBox(uv.x, 0.06, S.x - 0.06, px.x * 0.5) * qBox(uv.y, 0.06, S.y - 0.06, px.y * 0.5);
    if (st == 0) {
      // white board, dark blue letters that glow blue after dark
      qo.alb = mix(vec3(0.72), vec3(0.03, 0.06, 0.2), g);
      emit = mix(vec3(0.75, 0.82, 1.0) * 0.5 * qU2.x, qSat(vec3(0.1, 0.2, 0.9)) * 0.5 * qU2.x, g);
    } else if (st == 1) {
      qo.alb = mix(vec3(0.02, 0.05, 0.22), vec3(0.8), g);
      float red = qBox(uv.x / S.x, 0.2, 0.24, px.x / S.x) + qBox(uv.x / S.x, 0.76, 0.8, px.x / S.x);
      emit = (mix(qSat(vec3(0.08, 0.2, 0.9)) * 0.45, vec3(1.0), g) + vec3(1.2, 0.15, 0.1) * red * qBox(uv.y / S.y, 0.3, 0.7, 0.05)) * qU2.x * 0.8;
    } else if (st == 2) {
      qo.alb = mix(qo.alb, vec3(0.04, 0.08, 0.3), g);
      emit = qSat(vec3(0.35, 0.55, 1.5)) * (g * 1.4 + gl.g * 0.25) * qU2.x;
      lit = 1.0 - g;
    } else if (st == 4) {
      // letters fixed straight to the wall
      qo.alb = mix(qo.alb, vec3(0.04, 0.08, 0.3), g);
      emit = qSat(vec3(0.2, 0.42, 1.6)) * (g * 1.5 + gl.g * 0.35) * qU2.x;
      lit = 1.0 - g;
    } else {
      vec3 r = qH3(vec2(row, 9.0));
      vec3 tc = r.x < 0.4 ? vec3(1.0, 0.95, 0.88) : r.x < 0.6 ? vec3(1.2, 0.75, 0.4) : r.x < 0.8 ? vec3(1.2, 0.4, 0.3) : vec3(0.5, 1.0, 0.9);
      qo.alb = mix(qo.alb, tc * 0.6, g);
      emit = qSat(tc) * (g * 1.1 + gl.g * 0.12) * qU2.x * 0.8;
      lit = 1.0 - g;
    }
    if (st < 2) { qo.alb *= 1.0 - 0.6 * edge; emit *= 1.0 - 0.8 * edge; lit = 0.3; }
    qo.rough = 0.4;
  } else if (kind == ${K.lamp}) {
    emit = qSat(vQC.rgb) * vQK.y * qU2.y;
    qo.alb = vec3(0.6); lit = 0.2;
  } else if (kind == ${K.leaf}) {
    vec4 l = textureGrad(qNoise, wp / 3.0 + hag * 0.1, gx / 3.0, gy / 3.0);
    float g = foot < 0.2 ? qGrain(3, wp, gx, gy) : 1.0;
    qo.alb *= (0.55 + 0.9 * l.r) * mix(1.0, g, 0.7) * (0.8 + 0.4 * n1.b);
    qo.alb = mix(qo.alb, qo.alb * vec3(1.3, 1.1, 0.7), smoothstep(0.6, 0.9, l.b) * 0.5);
    qo.rough = 0.8;
  } else if (kind == ${K.roof} || kind == ${K.floor}) {
    float g = foot < 0.3 ? qGrain(kind == ${K.roof} ? 4 : 6, wp, gx, gy) : 1.0;
    qo.alb *= g * (0.8 + 0.4 * n1.r); qo.rough = 0.9;
    qo.alb *= 1.0 - 0.15 * qInt(wp.x / 6.0, 0.0, 0.02, fw / 6.0);
  } else if (kind == ${K.solar}) {
    float gr = max(qInt(uv.x / 1.1, 0.0, 0.06, px.x / 1.1), qInt(uv.y / 1.8, 0.0, 0.04, px.y / 1.8));
    qo.alb = mix(vec3(0.03, 0.035, 0.05), vec3(0.4), gr);
    qo.glass = (1.0 - gr) * 0.6; qo.f0 = vec3(0.06); qo.rough = 0.3;
  }

  qo.emit = (qo.alb * irr * qo.ao * lit + emit) * qOn * qEx;
}
diffuseColor.rgb = max(qo.alb, 0.0) * mix(qU4.x, 1.0, qOn);
roughnessFactor = mix(qo.rough, 0.6, qo.glass);
metalnessFactor = 0.0;
normal = normalize((viewMatrix * vec4(normalize(qN + qPert), 0.0)).xyz);
totalEmissiveRadiance = qo.emit + qo.room;
srAO = qo.ao;
srPuddleMask = 0.0;
srWetMask = 0.4;
srOwnFixtures = 1.0;
`;

export const FRAG_PHYS = /* glsl */ `
material.specularColor *= 1.0 - qo.glass; material.specularColorBlended *= 1.0 - qo.glass; material.specularF90 *= 1.0 - qo.glass;
material.diffuseContribution += vec3(0.02) * qo.glass;
`;

export const FRAG_LIGHT = /* glsl */ `
{
  vec3 dd = reflectedLight.directDiffuse;
  vec3 E = dd / max(material.diffuseContribution, vec3(1e-3));
  reflectedLight.directDiffuse = max(dd - E * 0.02 * qo.glass, 0.0) * qo.sun;
  reflectedLight.indirectDiffuse *= 1.0 - 0.02 * qo.glass / max(material.diffuseContribution, vec3(0.02));
  reflectedLight.directSpecular *= min(qo.sun, 1.0) * (1.0 - qo.glass);
  reflectedLight.indirectSpecular *= 1.0 - 0.7 * qo.glass;
  vec3 sc = srLightColor * srLightIntensity * 0.318;
  float day = 1.0 - srNight;
  float wallK = clamp(0.5 - qN.y * 0.5, 0.0, 1.0);
  float shaded = 1.0 - smoothstep(0.0, 0.4, dot(qN, srLightDir));
  vec3 bounce = mix(vec3(qLum(sc)), sc, 0.6) * max(srLightDir.y, 0.0) * day;
  reflectedLight.indirectDiffuse += qo.alb * bounce * qU4.z * wallK * qo.ao * mix(0.3, 1.0, shaded);
  if (qo.glass > 0.001) {
    vec3 gn = normalize(qN + qT * qo.tilt.x + qB * qo.tilt.y);
    vec3 R = reflect(-qV, gn);
    float fill = srEnv[16].w > 0.5 ? srEnv[16].x : 1.0;
    vec3 amb = irradiance * 0.318 / max(fill * qo.ao, 0.25) * fill;
    vec2 rh = R.xz + vec2(1e-5, 0.0);
    float el = R.y / max(length(rh), 0.05);
    vec3 Rs = normalize(vec3(rh.x, max(R.y, 0.0) * 0.9 + 0.12 * length(rh), rh.y));
    vec3 sky = qEnv(Rs, 0.1);
    sky = max(mix(vec3(qLum(sky)), sky, 0.85), 0.0);
    // Trees and towers around the site, as the glass returns them.
    float az = atan(R.x, -R.z) + dot(vQW.xz, vec2(0.7, 0.7)) * 0.004;
    float cw = floor(az * 9.0); vec3 r = qH3(vec2(cw, 3.0));
    float tower = (1.0 - smoothstep(-0.01, 0.01, el - (0.1 + 0.6 * r.x) * step(0.45, r.z))) * step(abs(fract(az * 9.0) - 0.5), 0.35);
    float treeTop = 0.06 + 0.08 * sin(az * 23.0) * sin(az * 7.0 + 1.0) + 0.05;
    float tree = 1.0 - smoothstep(treeTop - 0.02, treeTop + 0.02, el);
    vec3 envc = mix(sky, amb * (0.35 + 0.6 * r.y) + sc * 0.08 * day * r.y, tower * 0.8);
    envc = mix(envc, amb * vec3(0.22, 0.27, 0.2) + sc * 0.02 * day, tree);
    float c1 = 1.0 - clamp(dot(gn, qV), 0.0, 1.0), c5 = c1 * c1 * c1 * c1 * c1;
    vec3 F = qo.f0 + max(0.9 - qo.f0, 0.0) * c5 * 0.5;
    vec3 refl = envc * F;
    refl /= 1.0 + max(refl.g - 1.5, 0.0) * 0.6;
    reflectedLight.indirectSpecular += refl * qo.glass * qo.gvis * mix(1.0, 0.35, qOn);
  }
}
`;

/** After dark the authored light carries the facades; a soft knee holds peaks under the bloom threshold. */
export const FRAG_OUT = /* glsl */ `
if (qOn > 0.0) {
  vec3 qRefl = max(outgoingLight - totalEmissiveRadiance, 0.0);
  vec3 qE = qo.emit / qEx;
  float qPk = max(qE.r, max(qE.g, qE.b)), qKn = qU3.y;
  if (qPk > qKn) qE *= (qKn + (qPk - qKn) / (1.0 + (qPk - qKn) * 1.5)) / qPk;
  outgoingLight = qRefl * mix(1.0, qU3.x, qOn) + qE * qEx + qo.room;
}
`;
export const FRAG_FOG_PRE = `vec3 qClear = gl_FragColor.rgb;`;
export const FRAG_FOG_POST = `gl_FragColor.rgb = mix(qClear, gl_FragColor.rgb, mix(1.0, qU6.w, qOn));`;
