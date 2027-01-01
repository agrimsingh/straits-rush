import { scanIndex } from '../../../render/materials/pbr/catalog';
import { pbrGlsl } from '../../../render/materials/pbr/glsl';
import { ROOM_SETS, SCANS, SCAN_OFF } from '../core/scans';
import { ROOMS_PARS, ROOMS_AUTO } from '../rooms/glsl';
import { MATERIALS } from '../core/types';
import type { Material } from '../core/types';

const R = (n: (typeof ROOM_SETS)[number]) => ROOM_SETS.indexOf(n);
const f = (v: number) => v.toFixed(3);

/**
 * Materials that take their detail from render's shared scans: [scan, gain, cols, rows, bond, joint].
 * With cols > 0 each unit of the kit's own joint layout is filled separately; otherwise the scan runs continuously.
 */
export const SHARED_SCANS: Partial<Record<Material, [string, number, number?, number?, number?, number?]>> = {
  concrete: ['concrete-white', 3.2, 2, 2, 0, 0.008],
  stone: ['cast-stone', 1.8, 3, 6, 0.5, 0.03],
  granite: ['granite-grain', 1.0, 3, 4, 0, 0.018],
  metal: ['aluminium', 1.4, 3, 2, 0, 0.012],
  paving: ['granite-grain', 1.0, 5, 5, 0.5, 0.025],
  rustic: ['cast-stone', 1.2, 1, 8, 0, 0.1],
  membrane: ['roof', 1.1],
  gravel: ['gravel', 1.0],
  grass: ['grass', 0.9],
  foliage: ['foliage', 0.8],
};
const shared = MATERIALS.map((m) => { const s = SHARED_SCANS[m]; return s && scanIndex(s[0]) >= 0 ? s : null; });
const sharedA = shared.map((s) => `vec4(${s ? scanIndex(s[0]) : -1}.0, ${f(s?.[1] ?? 0)}, 0.0, 0.0)`).join(',');
const sharedL = shared.map((s) => `vec4(${[2, 3, 4, 5].map((i) => f((s?.[i] as number | undefined) ?? 0)).join(', ')})`).join(',');

export const SCAN_PARS = /* glsl */ `
#ifndef B_FAR
${pbrGlsl}
const vec4 B_SHARED[${MATERIALS.length}] = vec4[${MATERIALS.length}](${sharedA});
const vec4 B_LAYOUT[${MATERIALS.length}] = vec4[${MATERIALS.length}](${sharedL});
uniform mediump sampler2DArray bScanA;
uniform mediump sampler2DArray bScanN;
uniform mediump sampler2DArray bRooms;
uniform vec4 bScanOn;
uniform vec4 bScanM[${SCANS.length * 3}];
uniform vec4 bScanMap[${MATERIALS.length}];
uniform vec4 bRoomM[${ROOM_SETS.length * 2}];
float bCav = 0.5;

void bTap(vec2 uv, float l, vec2 dx, vec2 dy, out vec3 a, out vec2 n) {
  a = textureGrad(bScanA, vec3(uv, l), dx, dy).rgb;
  n = textureGrad(bScanN, vec3(uv, l), dx, dy).xy * 2.0 - 1.0;
}

// Shared scan on the kit's own layout. rel multiplies albedo, bn tilts the normal.
void bShared(int mat, vec4 sh, vec2 uv, vec2 dx, vec2 dy, float sk, float k, out vec3 rel, out vec2 bn, inout float rough, out float ao) {
  int id = int(sh.x + 0.5);
  vec4 L = B_LAYOUT[mat];
  float g = sh.y * k * pbrState.w;
  rel = vec3(1.0); bn = vec2(0.0); ao = 1.0;
  PbrSample s;
  if (L.x > 0.0) {
    vec2 size = B_SURF[mat].x / L.xy, q = uv / size;
    q.x += mod(floor(q.y), 2.0) * L.z;
    vec2 cid = floor(q), l = q - cid;
    vec3 h = pbrHash3(mod(cid, 499.0) + 23.0);
    s = pbrSampleCell(id, l, size, cid, dx, dy);
    vec2 f2 = max(sqrt(dx * dx + dy * dy), vec2(0.002));
    float lod = (1.0 - smoothstep(0.2, 0.6, sqrt(f2.x * f2.y) / size.y)) * sk;
    vec2 e = min(l, 1.0 - l) * size;
    if (L.x < 1.5) e.x = 9.0;
    float jw = max(L.w * size.y * 0.5, 0.005), fw = max(f2.x, f2.y) * 0.6;
    float j = max(bLine(e.x, jw, f2.x * 0.6), bLine(e.y, jw, f2.y * 0.6)) * lod;
    float jd = mat == 0 ? 0.16 : mat == 6 ? 0.25 : 0.35;
    rel = clamp(1.0 + (s.rel - 1.0) * g * sk, 0.5, 1.6) * (1.0 + (h.x - 0.5) * 0.13 * lod);
    rel *= mix(vec3(1.0), mix(vec3(0.98, 1.0, 1.02), vec3(1.02, 1.0, 0.98), h.y), lod);
    rel *= (1.0 - jd * j) * (1.0 + 2.0 * jd * jw * ((L.x < 1.5 ? 0.0 : 1.0 / size.x) + 1.0 / size.y) * lod);
    // softened arris and a slight tilt per unit
    vec2 dir = e.x < e.y ? vec2(sign(l.x - 0.5), 0.0) : vec2(0.0, sign(l.y - 0.5));
    bn = (s.normal * (mat == 0 ? 1.6 : 1.2) + dir * jd * (1.0 - smoothstep(0.0, jw * 3.0 + fw, min(e.x, e.y))) + (h.yz - 0.5) * 0.03) * lod;
    rough += (s.dRough + (h.z - 0.5) * 0.14) * lod + j * 0.2;
    ao = 1.0 - 0.6 * jd * j;
    bCav = mix(0.5, s.height * (1.0 - j), sk);
  } else {
    s = pbrSampleLod(id, uv, dx, dy, sk);
    rel = clamp(1.0 + (s.rel - 1.0) * g, 0.4, 1.8);
    bn = s.normal; rough += s.dRough; ao = mix(1.0, s.ao, 0.8); bCav = s.height;
  }
  rel = mix(vec3(bLum(rel)), rel, 0.5);
}

// Surface detail. Returns false when nothing applies. rel multiplies albedo, bn tilts the normal.
bool bSurface(int mat, int code, vec2 uv, vec2 dx, vec2 dy, float foot, float k, out vec3 rel, out vec2 bn, inout float rough, inout float metal, out float ao) {
  vec4 sf = B_SURF[mat];
  rel = vec3(1.0); bn = vec2(0.0); ao = 1.0;
  bool on = bScanOn.x > 0.5 && code != ${SCAN_OFF};
  vec3 mp = on ? bScanMap[mat].xyz : vec3(-1.0, 0.0, 1.0);
  bool own = on && code > 0 && code <= ${SCANS.length};
  if (own) {
    vec4 m1 = bScanM[(code - 1) * 3 + 1];
    if (m1.w < 0.0) own = false;
    else { rough = m1.x; metal = m1.y; mp = vec3(float(code - 1), 1.0, 0.0); }
  }
#if defined(B_ULTRA)
  const vec2 SR = vec2(0.07, 0.16);
  dx *= 0.8; dy *= 0.8;
#elif defined(B_HIGH)
  const vec2 SR = vec2(0.055, 0.12);
  dx *= 0.9; dy *= 0.9;
#else
  const vec2 SR = vec2(0.04, 0.09);
#endif
#ifndef B_NO_SHARED
  if (on && !own && B_SHARED[mat].x >= 0.0) {
    float pc = pbrCover(vBWorld);
    if (pc > 0.0) {
      float sk2 = (1.0 - smoothstep(SR.x, SR.y, foot)) * pc;
      if (sk2 <= 0.01) return false;
      bShared(mat, B_SHARED[mat], uv, dx, dy, sk2, k, rel, bn, rough, ao);
      return true;
    }
  }
#endif
  float sk = mp.x >= 0.0 ? 1.0 - smoothstep(SR.x, SR.y, foot) : 0.0;
  float keep = mix(1.0, mp.z, sk);
  if (keep > 0.0 && foot < min(sf.x * 0.06, SR.y * 2.5)) {
    vec4 tx = textureGrad(bDetail, vec3(uv / sf.x, float(mat)), dx / sf.x, dy / sf.x);
    // jointed and slatted patterns read crisper alongside scans
    float crisp = on && (mat == 4 || mat == 9 || mat == 10 || mat == 19 || mat == 20 || mat == 23) ? 1.35 : 1.0;
    bn = (tx.rg - 0.5) * 1.3 * keep * crisp;
    rel = vec3(max(mix(1.0, tx.b * 2.0, k * keep * crisp), 0.2));
    rough += (tx.a - 0.5) * keep;
  } else if (sk <= 0.0) return false;
  if (sk <= 0.0) return true;
  int i = int(mp.x + 0.5) * 3;
  vec4 m0 = bScanM[i], m1 = bScanM[i + 1], m2 = bScanM[i + 2];
  vec2 q = uv * m0.w, gx = dx * m0.w, gy = dy * m0.w;
  vec3 a; vec2 n;
#if defined(B_ULTRA)
  const float DT = 0.06;
#elif defined(B_HIGH)
  const float DT = 0.04;
#else
  float DT = own ? 0.03 : 0.02;
#endif
  if (m1.z > 0.5 && foot < DT) {
    float nz = bNz(q * 0.11, gx * 0.11, gy * 0.11).b * 8.0, c = floor(nz), w = smoothstep(own ? 0.3 : 0.42, own ? 0.7 : 0.58, fract(nz));
    vec2 o1 = sin(vec2(3.0, 7.0) * c), o2 = sin(vec2(3.0, 7.0) * (c + 1.0));
    bool rot = m1.z > 1.5 && (own || (i >= ${16 * 3} && i < ${24 * 3}));
    float t1 = rot ? c * 1.7 : 0.0, t2 = rot ? (c + 1.0) * 1.7 : 0.0;
    mat2 r1 = mat2(cos(t1), sin(t1), -sin(t1), cos(t1)), r2 = mat2(cos(t2), sin(t2), -sin(t2), cos(t2));
    if (w < 1.0) { bTap(r1 * q + o1, m1.w, r1 * gx, r1 * gy, a, n); n = n * r1; }
    if (w > 0.0) {
      vec3 a2; vec2 n2;
      bTap(r2 * q + o2, m1.w, r2 * gx, r2 * gy, a2, n2); n2 = n2 * r2;
      if (w < 1.0) { a = mix(a, a2, w); n = mix(n, n2, w); } else { a = a2; n = n2; }
    }
  } else bTap(q, m1.w, gx, gy, a, n);
  vec3 r = clamp(a * m0.rgb, 0.0, 4.0);
  float l = bLum(r);
  // keep most of the scan's value and some of its hue, so authored tints hold
  r = mix(vec3(l), r, own ? 0.7 : 0.4);
  float g = mp.y * sk * bScanOn.w * (own ? 1.0 : k);
  // the granite scan's dark speckle overwhelms small trims
  if (own && i == 6) g *= 0.55;
  rel *= clamp(1.0 + (r - 1.0) * g, own ? 0.2 : 0.5, own ? 2.6 : 1.6);
  // painted render is smooth; the scan's relief would read as stucco
  n *= m2.x * (own ? 1.3 : mat == 1 || mat == 16 ? 0.45 : 1.0) * sk;
  bn += n;
  // roughness and cavities follow the scan's value, which spares a third lookup and a sampler
  float dv = clamp(l - 1.0, -0.6, 0.6);
  rough -= dv * 0.25 * sk;
  ao = 1.0 - max(-dv - 0.15, 0.0) * 0.5 * sk;
  bCav = clamp(0.5 + dv * 0.8 * sk * m2.y, 0.0, 1.0);
  return true;
}

// Faint placed wear from the shared decals: splash at the wall foot and the odd run-off mark.
void bDecals(vec2 m, float hag, float top, float amt, float seed, vec2 dx, vec2 dy, inout vec3 alb, inout float rough) {
#ifndef PBR_NO_DECALS
  amt *= pbrState.w;
  if (hag > 0.0 && hag < 1.0) {
    float c = floor(m.x / 3.0); vec3 r = pbrHash3(vec2(mod(c, 487.0), seed));
    if (r.x < 0.7) { float u = m.x / 3.0 - c; pbrApplyDecal(pbrDecal(PBRD_BASE_GRIME, vec2(r.y > 0.5 ? 1.0 - u : u, hag), dx / vec2(3.0, 1.0), dy / vec2(3.0, 1.0)), amt * (0.5 + 0.7 * r.z), alb, rough); }
  } else if (top > 0.0 && top < 2.6) {
    float c = floor(m.x / 2.4); vec3 r = pbrHash3(vec2(mod(c, 487.0), seed + 7.0));
    if (r.x < 0.3) pbrApplyDecal(pbrDecal(r.y > 0.5 ? PBRD_LEAK : PBRD_LEAK_B, vec2(m.x / 2.4 - c, 1.0 - top / 2.6), dx / vec2(2.4, 2.6), dy / vec2(2.4, 2.6)), amt * (0.4 + 0.6 * r.z), alb, rough);
  }
#endif
}

${ROOMS_PARS}
bool bHasRoom(int s) { return bRoomM[s * 2 + 1].y > 0.5; }

// Interior image behind glazing. x runs along the wall in metres, y up from the floor; returns -1 when unavailable.
vec3 bRoomImg(float x, float y, float W, float H, vec3 d, float seed, int kind, int code, float px) {
  int s = -1;
  float pick = bH1(seed * 1.91 + 0.3);
  if (code > 0) { if (code > ${ROOM_SETS.length}) return vec3(-1.0); s = code - 1; }
  else if (H > (kind == 5 ? 14.0 : 6.5)) return vec3(-1.0); // the images are authored for single storeys
  else if (kind == 0) s = W > 6.0 ? 1 : pick < 0.15 ? 2 : 0;
  else if (kind == 1) s = bHasRoom(${R('home')}) ? ${R('home')} : -1;
  else if (kind == 2) s = 7;
  else if (kind == 3) s = 4;
  else if (kind == 4) s = bHasRoom(${R('kopitiam')}) && pick < 0.4 ? ${R('kopitiam')} : fract(pick * 3.7) < 0.5 ? 5 : 6;
  else if (kind == 5 || kind == 6) s = 3;
  if (s < 0) return vec3(-1.0);
  int autoL = bAutoPin(s, pick);
${ROOMS_AUTO}
  vec4 s0 = bRoomM[s * 2];
  // tall lobbies show a storey-and-a-half of interior under a plain upper zone
  float over = 0.0;
  if (H > 6.5 && code == 0) { over = smoothstep(5.5, 7.5, y); H = 6.5; }
  float rw = H * s0.z;
  rw = W / max(1.0, floor(W / rw + 0.5));
  float c = floor(x / rw), id = fract(pick + c * 0.618);
  // steer oblique rays inward so the image's side walls are not stretched across the pane
  float obl = 1.0 - smoothstep(0.25, 0.75, d.z);
  d = normalize(vec3(d.x * mix(1.0, 0.45, obl), d.y * mix(1.0, 0.7, obl), max(d.z, 0.2)));
  vec3 R = vec3(rw, H, s0.w), p = vec3(clamp(x - c * rw, 0.01, rw - 0.01), clamp(y, 0.01, H - 0.01), 0.0);
  vec3 inv = 1.0 / (step(0.0, d) * 2.0 - 1.0) / max(abs(d), vec3(1e-5));
  vec3 tb = (step(0.0, d) * R - p) * inv;
  float th = max(min(min(tb.x, tb.y), tb.z), 0.0);
  vec3 h = clamp((p + d * th) / R, 0.0, 1.0);
  vec2 iuv = 0.5 + (h.xy - 0.5) / (1.0 + bScanOn.z * h.z);
  if (fract(id * 13.7) > 0.5) iuv.x = 1.0 - iuv.x;
  float lay = s0.x + min(s0.y - 1.0, floor(id * s0.y));
  vec2 gd = vec2(px / rw, 0.0);
#ifdef B_HIGH
  gd *= 0.6;
  vec3 col = textureGrad(bRooms, vec3(iuv, lay), gd, gd.yx).rgb;
  // local contrast restores crispness in magnified interiors
  float sharp = 1.0 - smoothstep(0.004, 0.02, px);
  if (sharp > 0.0) {
    vec2 gb = vec2(3.0 / 512.0, 0.0);
    vec3 soft = textureGrad(bRooms, vec3(iuv, lay), gb, gb.yx).rgb;
    col = max(col + (col - soft) * 0.9 * sharp, col * 0.4);
  }
  col *= bRoomM[s * 2 + 1].x;
#else
  vec3 col = textureGrad(bRooms, vec3(iuv, lay), gd, gd.yx).rgb * bRoomM[s * 2 + 1].x;
#endif
  if (tb.x <= th + 1e-4 && h.z < 0.6) {
    // near side walls: give them their own unstretched cut of the back wall
    float su = h.z * R.z / rw;
    vec2 wuv = vec2(0.5 + (fract(su + 0.5) - 0.5) / (1.0 + bScanOn.z), 0.5 + (h.y - 0.5) / (1.0 + bScanOn.z));
    vec2 gs = max(gd, vec2(0.004, 0.0));
    vec3 side = textureGrad(bRooms, vec3(wuv, lay), gs, gs.yx).rgb * bRoomM[s * 2 + 1].x * 0.8;
    col = mix(col, side, (1.0 - smoothstep(0.2, 0.6, h.z)) * max(obl, 0.5));
  }
  col = bPinNightSky(int(lay + 0.5), col, iuv, bPinNight());
  col = mix(col, vec3(0.6), max(obl * (kind >= 3 && kind <= 5 ? 0.1 : 0.25), over * 0.7));
  // match the level of the procedural rooms and expand fixtures
  col = pow(max(col, vec3(0.0)), vec3(1.3)) * (1.1 - 0.3 * h.z);
  col = mix(vec3(bLum(col)), col, 0.75);
  return col * 0.42 * (1.0 + 2.0 * smoothstep(2.0, 3.2, bLum(col)));
}
#endif
`;
