// Shading of the night frontage built by flyer-light-skin.ts: overlapping downlight cones on panelled cladding,
// a recessed two-row printed wrap with round pictures and lettering, and a few runs of glazing.
// Vertices carry their storey, part and inset in lmInfo.z; lmInfo.z = -50 marks old fittings it replaces.
import { FRAME } from './wheel';

export const FRONT_ROLE = 21;
export const FRONT_SPAN = [10, 160];
export const FRONT_BOT = [0.3, 0.5, 0.6];
/** Depth of the overhang on each storey. */
export const FRONT_DEPTH = [1.6, 1.2, 1.2];
export const FRONT_TOP = [5.7, 3.15, 3.4];

export const FF_VPARS = /* glsl */`
uniform vec4 uFxOn;
uniform float uFpOn;
`;
export const FF_VERT = /* glsl */`
bool ffOn = uFxOn.x > 0.0 && uLmNight > 0.35 && uFpOn > 0.5;
if (lmInfo.z > 40.0 && lmInfo.z < 3000.0) {
  float code = floor(lmInfo.z / 100.0 + 0.001);
  float t = floor(code / 10.0 + 0.01), e = lmInfo.z - code * 100.0 - 50.0;
  float D = t < 0.5 ? ${FRONT_DEPTH[0].toFixed(2)} : t < 1.5 ? ${FRONT_DEPTH[1].toFixed(2)} : ${FRONT_DEPTH[2].toFixed(2)};
  vec2 rad = normalize(position.xz - vec2(8.0, 6.0));
  transformed.xz -= rad * (lmInfo.y * D + e);
  if (!ffOn) transformed = vec3(8.0, -20.0, 6.0);
} else if (lmInfo.z < -40.0 && ffOn) {
  transformed = vec3(8.0, -20.0, 6.0);
}
`;
export const FF_PARS = /* glsl */`
float ffCov(float d, float px) { return clamp(0.5 + d / px, 0.0, 1.0); }
float ffFbm(vec2 p) { return lmN(p) * 0.55 + lmN(p * 2.13 + 7.1) * 0.3 + lmN(p * 4.7 + 3.3) * 0.15; }

const float FF_P = 3.6; // downlight spacing
// Light from the row of downlights on the wall, dep metres below the soffit.
float ffWash(float u, float dep, float t, float px) {
  float id = floor(u / FF_P + 0.5), d = u - id * FF_P;
  float h = fxH(vec2(id, t + 11.0));
  float w = 0.55 + dep * 0.6;
  float blur = smoothstep(0.7, 2.0, px);
  // Neighbouring cones overlap.
  float d2 = FF_P - abs(d);
  float cone = exp(-d * d / (2.0 * w * w)) * (0.85 + 0.3 * h) + exp(-d2 * d2 / (2.0 * w * w));
  cone = mix(cone, min(1.0, 2.5 * w / FF_P), blur);
  float sec = 0.88 + 0.24 * lmN(vec2(u / 14.0, t * 5.0));
  float fall = 0.16 + 1.1 * exp(-dep / 3.5);
  float v = mix(0.75, 0.3 + 0.85 * cone, 0.9) * fall;
  return v * sec * mix(0.55, 1.0, smoothstep(0.0, 0.45, dep)) * 0.85;
}

// Round pictures inside the atlas: cell, centre, radius in cell widths.
const vec4 ffMed[16] = vec4[16](
  vec4(0.0, 0.120, 0.704, 0.067),
  vec4(0.0, 0.500, 0.685, 0.084),
  vec4(0.0, 0.728, 0.794, 0.063),
  vec4(0.0, 0.130, 0.256, 0.069),
  vec4(0.0, 0.767, 0.240, 0.055),
  vec4(1.0, 0.443, 0.790, 0.059),
  vec4(1.0, 0.662, 0.800, 0.059),
  vec4(1.0, 0.873, 0.770, 0.059),
  vec4(1.0, 0.333, 0.485, 0.063),
  vec4(1.0, 0.460, 0.250, 0.061),
  vec4(1.0, 0.670, 0.246, 0.059),
  vec4(1.0, 0.873, 0.251, 0.063),
  vec4(2.0, 0.145, 0.725, 0.063),
  vec4(2.0, 0.562, 0.740, 0.060),
  vec4(2.0, 0.320, 0.410, 0.103),
  vec4(2.0, 0.665, 0.455, 0.071));
const float ffMedG[16] = float[16](0.92, 0.71, 1.32, 0.86, 1.44, 0.72, 1.74, 0.94, 0.95, 1.13, 1.50, 1.00, 1.10, 1.05, 1.12, 1.13);

// Centre (arc m) and cap height of the nearest title.
vec2 ffTitleAt(float u, float t) {
  if (t < 0.5) return u < 66.0 ? vec2(46.0, 0.95) : u < 99.0 ? vec2(84.0, 0.95) : vec2(106.5, 0.9);
  return u < 70.0 ? vec2(52.0, 0.75) : vec2(90.0, 0.75);
}

// Printed wrap: two rows of deep violet panels, most holding one round picture.
vec3 ffWrap(float u, float y, float hh, float t, float wash, vec2 gx, vec2 gy, float px, float py) {
  bool g0 = t < 0.5;
  float rh = hh * 0.5, W = g0 ? 2.4 : 1.8;
  float col = floor(u / W), row = clamp(floor(y / rh), 0.0, 1.0);
  vec2 id = vec2(col, row + t * 7.0);
  vec2 q = vec2(u - (col + 0.5) * W, y - (row + 0.5) * rh);
  float r = fxH(id + 0.37), r2 = fxH(id + 11.1), r3 = fxH(id + 23.7);
  vec2 at = ffTitleAt(u, t);
  float cap = at.y, ty = rh;
  vec2 tq = vec2(u - at.x, y - ty) / cap + vec2(5.41, 0.5);
  vec2 bx = abs(tq - vec2(5.41, 0.35)) - vec2(5.7, 0.95);
  float clear = 1.0 - smoothstep(-0.2, 1.2, max(bx.x, bx.y));
  float aa = max(px, py);

  // Nebula: indigo ground with drifting magenta clouds.
  vec2 np = vec2(u, y) * (g0 ? 0.32 : 0.45) + t * 17.0;
  vec2 wq = vec2(lmN(np * 0.7), lmN(np * 0.7 + 5.2));
  float n1 = ffFbm(np + wq * 1.6);
  float n2 = ffFbm(np * 1.7 - wq + 11.0);
  float cloud = smoothstep(0.42, 0.78, n1);
  vec3 m = vec3(0.012, 0.007, 0.03) * (0.7 + 0.6 * n2);
  m += mix(vec3(0.075, 0.025, 0.075), vec3(0.035, 0.03, 0.09), smoothstep(0.4, 0.65, n2)) * cloud * cloud * 1.6 * 1.1;
  m += vec3(0.09, 0.03, 0.06) * smoothstep(0.62, 0.8, n1 * 0.6 + n2 * 0.5) * 1.1;
  // Stars.
  vec2 sp = vec2(u, y) / 0.45, si = floor(sp);
  float sh = fxH(si + t);
  vec2 so = (fract(sp) - 0.2 - 0.6 * vec2(fract(sh * 7.1), fract(sh * 13.3))) * 0.45;
  m += vec3(0.5, 0.45, 0.6) * step(0.8, sh) * fpLine(length(so), 0.025, aa) * (1.0 - smoothstep(0.1, 0.3, aa));
  m *= 0.8;

  // Pictures, kept off the lettering.
  vec2 cq = abs(vec2((col + 0.5) * W - at.x, (row + 0.5) * rh - ty)) - vec2(5.5 * cap + W * 0.1, 0.6 * cap + rh * 0.3);
  float busy = step(max(cq.x, cq.y), 0.0);
  float pick = fract(col * 0.618 + row * 0.5 + t * 0.31 + 0.25 * r);
  float d;
  float R = min(rh, W) * mix(0.22, 0.37, r2 * r2 * 0.6 + r2 * 0.4);
  vec2 o = q - (vec2(r3, fract(r3 * 7.3)) - 0.5) * max(vec2(W, rh) - 2.4 * R, 0.0) * 0.7;
  // Beside the lettering, pictures move out to the free half of the panel.
  if (busy > 0.5) {
    R = min(R, rh * 0.24);
    float fy = (row < 0.5 ? -1.0 : 1.0) * (rh * 0.5 - R * 1.25);
    o = q - vec2((r3 - 0.5) * (W - 2.6 * R) * 0.7, fy);
    busy = step(abs((row + 0.5) * rh + fy - ty), 0.75 * cap + R + 0.1);
  }
  d = length(o);
  if (pick < 0.6 && busy < 0.5 && d < R * 1.6 + aa) {
    int k = min(int(fract(r2 * 13.7 + r3 * 3.1) * 16.0), 16 - 1);
    vec4 M = ffMed[k];
    vec2 sc = vec2(M.w, M.w * 1.7778) / R;
    vec3 pic = fpCell(M.x, M.yz + clamp(o, -R, R) * sc, gx * sc, gy * sc) * ffMedG[k];
    float tone = fract(r3 * 3.7 + r * 1.3);
    vec3 ring = tone < 0.45 ? vec3(0.5, 0.33, 0.15) : tone < 0.7 ? vec3(0.48, 0.2, 0.1) : vec3(0.3, 0.33, 0.42);
    ring *= 0.6 + 0.6 * fract(r * 5.7);
    m += ring * 0.06 * exp(-max(d - R, 0.0) / (R * 0.2)) * 0.9;
    float disc = ffCov(R - d, aa);
    m = mix(m, pic * 0.9 * (0.75 + 0.5 * fract(r3 * 9.1)) * (1.0 - 0.35 * smoothstep(0.6, 1.0, d / R)), disc);
    m = mix(m, ring * 1.2 * 0.9, fpLine(d - R, R * 0.07, aa));
  }
  m = mix(vec3(dot(m, vec3(0.3, 0.5, 0.2))), m, 1.0);
  vec3 L = mix(vec3(1.0), vec3(1.0, 0.78, 0.32), 0.35);
  vec3 lit = 0.75 + 0.9 * wash * L;
  m *= lit * (1.0 - 0.4 * clear);

  // Panel grid.
  float fr = max(fpGrid(u, W, 0.045, px), fpLine(y - rh, 0.045, py) * (1.0 - 0.85 * clear));
  fr = max(fr, max(fpLine(y - hh + 0.03, 0.04, py), fpLine(y - 0.03, 0.04, py)));
  m = mix(m, vec3(0.42, 0.38, 0.36) * (0.35 + wash) * 0.6, fr);

  float ta = aa / cap;
  if (max(bx.x, bx.y) < ta) {
    float sw = max(0.085, ta * 0.5);
    float title = clamp(0.5 - (fxTitle(tq) - sw) / ta, 0.0, 1.0) * mix(1.0, 0.085 / sw, 0.5);
    // A line of small print under the title.
    float sub = fpLine(tq.y + 0.38, 0.07, ta) * step(abs(tq.x - 5.41), 4.2);
    sub *= mix(step(0.3, fxH(vec2(floor(tq.x * 6.0), 3.0))) * step(0.12, fract(tq.x * 0.8)), 0.6, smoothstep(0.05, 0.2, ta));
    m = mix(m, vec3(0.95, 0.9, 0.82) * (0.6 + 0.4 * wash) * 0.85, max(title, sub * 0.35));
  }
  return m;
}

// Cladding: tall metal panels, each catching the light a little differently.
vec3 ffClad(float u, float h, float dep, float t, float wash, vec2 gx, vec2 gy, float px, float py) {
  vec2 cs = vec2(1.8, t < 0.5 ? 2.6 : 1.5);
  vec2 cp = vec2(u / cs.x, dep / cs.y), ci = floor(cp), cf = fract(cp);
  float cr = fxH(ci + t * 13.0);
  float jt = max(fpGrid(u, cs.x, 0.035, px), fpGrid(dep, cs.y, 0.03, py) * 0.7);
  float tex = dot(fpClad(vec2(u, h), gx, gy), vec3(0.33));
  float sheen = (0.88 + 0.24 * cr) * (1.06 - 0.12 * cf.y) * mix(1.0, tex / 0.6, 0.5);
  vec3 c = vec3(1.0, 0.78, 0.32) * wash * sheen * (1.0 - 0.5 * jt);
  return c + vec3(0.012, 0.014, 0.02);
}

// Room behind glazing.
vec3 ffRoom(float img, float u, float W, float v, float hh, vec3 ray, vec2 gx, vec2 gy, float flip) {
  vec2 s = vec2(W, hh), p = vec2(fract(u / W), clamp(v, 0.0, 1.0));
  vec2 e = ray.xy / max(ray.z, 0.15);
  vec2 q = fpBox(p, vec3(e / (1.0 + abs(e) * vec2(2.2, 3.0)), 1.0), vec3(s, 4.0));
  if (flip > 0.5) q.x = 1.0 - q.x;
  return fpCell(img, q, gx / s, gy / s);
}

// Kind of the lower band: 0 clad, 1 glass, 2 wrap.
float ffKind(float u, float t) {
  if (t < 0.5) {
    if (u < 14.4) return 0.0;
    if (u < 28.8) return 1.0;
    if (u < 129.6) return 2.0;
    if (u < 144.0) return 1.0;
    return 0.0;
  }
  if (t < 1.5) {
    if (u < 14.4) return 0.0;
    if (u < 25.2) return 1.0;
    if (u < 118.8) return 2.0;
    if (u < 129.6) return 1.0;
    return 0.0;
  }
  if ((u > 21.6 && u < 32.4) || (u > 48.6 && u < 64.8) || (u > 86.4 && u < 102.6)) return 1.0;
  return 0.0;
}

vec3 ffWall(float u, float h, float t, vec3 ray, vec2 gx, vec2 gy) {
  float H = t < 0.5 ? 7.67 : 4.17, dep = max(H - h, 0.0);
  float px = max(length(vec2(gx.x, gy.x)), 0.002), py = max(length(vec2(gx.y, gy.y)), 0.002);
  float wash = ffWash(u, dep, t, px);
  vec3 clad = ffClad(u, h, dep, t, wash, gx, gy, px, py);
  float bot = t < 0.5 ? 0.30 : t < 1.5 ? 0.50 : 0.60, top = t < 0.5 ? 5.70 : t < 1.5 ? 3.15 : 3.40;
  float hh = top - bot, y = h - bot, v = y / hh;
  float kind = ffKind(u, t);
  // Contact shade under the soffit and at the floor.
  clad *= (0.8 + 0.2 * smoothstep(0.0, 0.3, dep)) * (0.6 + 0.4 * smoothstep(0.0, 0.9, h));
  if (h < bot) return t > 1.5 ? clad : clad * 0.35 + vec3(0.01, 0.011, 0.014);
  // Vents high on the cladding.
  float vc = floor(u / 1.8);
  if (fxH(vec2(vc, t + 71.0)) > 0.9) {
    vec2 vq = abs(vec2(u - (vc + 0.5) * 1.8, dep - (t < 0.5 ? 0.9 : 0.75))) - vec2(0.4, 0.18);
    clad *= 1.0 - 0.55 * ffCov(-max(vq.x, vq.y), max(px, py)) * (0.7 + 0.3 * fpGrid(dep, 0.08, 0.02, py));
  }
  if (t < 0.5) {
    // Dark backing under the shop signs.
    float su = min(min(abs(u - 22.9), abs(u - 59.9)), abs(u - 120.7));
    vec2 sq = vec2(su - 2.5, abs(h - 6.68) - 0.36);
    clad = mix(clad, vec3(0.03, 0.028, 0.03) + clad * 0.08, ffCov(-max(sq.x, sq.y), max(px, py)));
  }
  if (h > top || kind < 0.5) return clad;
  // Shade cast by the lip over the recessed band.
  float lip = 0.7 + 0.3 * smoothstep(0.0, 0.35, top - h);
  if (kind > 1.5) return ffWrap(u, y, hh, t, wash, gx, gy, px, py) * lip;

  float W = t < 0.5 ? 7.2 : 5.4, rid = floor(u / W), r = fxH(vec2(rid, t + 21.0));
  float tr = t < 0.5 ? 0.55 : t < 1.5 ? 0.72 : 0.8;
  float fr = max(fpGrid(u, 1.8, 0.045, px), fpLine(y - hh * tr, 0.045, py));
  fr = max(fr, max(fpLine(y - hh, 0.08, py), fpLine(y, 0.08, py)));
  vec3 c;
  if (t > 1.5) {
    // Cool office light low in the panes under a dim transom.
    vec3 room = ffRoom(5.0 + step(0.5, r), u, W, v / 0.8, hh * 0.8, ray, gx, gy, fract(r * 7.0));
    float l = dot(room, vec3(0.3, 0.5, 0.2));
    float on = step(mod(rid, 3.0), 1.5);
    c = (mix(room, vec3(l), 0.8) + 0.03 * smoothstep(0.1, 0.7, v)) * vec3(0.55, 1.0, 0.95) * 2.4 * mix(0.15, 0.8 + 0.5 * fract(r * 11.0), on);
    c += vec3(0.7, 0.95, 1.0) * on * 0.5 * 2.4 * fpLine(v - 0.7, 0.015, py / hh) * step(0.3, fract(u / 2.7));
    c = mix(c, vec3(1.0, 0.78, 0.32) * wash * 0.3, step(0.8, v));
  } else {
    vec3 room = ffRoom(t < 0.5 ? 3.0 + mod(rid, 2.0) : 5.0 + step(0.5, r), u, W, v, hh, ray, gx, gy, fract(r * 7.0));
    float l = dot(room, vec3(0.3, 0.5, 0.2));
    float on = step(mod(rid, 2.0), 0.5);
    // Frosted, softly lit panes.
    vec3 frost = vec3(0.98, 1.0, 0.72) * (0.07 + 0.06 * v) * (0.85 + 0.3 * fxH(vec2(floor(u / 1.8), floor(v * 2.0))));
    c = mix(mix(room, vec3(l), 0.3) * vec3(1.0, 1.05, 1.0), frost, 0.3) * 1.4 * mix(0.15, 1.0, on);
  }
  c += vec3(0.008, 0.01, 0.016) + vec3(1.0, 0.78, 0.32) * wash * 0.04 * smoothstep(0.5, 1.0, v);
  c = mix(c, vec3(0.025) + vec3(1.0, 0.78, 0.32) * wash * 0.06, fr);
  return c * lip;
}

vec3 ffSkin(vec3 L, vec3 V) {
  float code = floor(vLmInfo.z / 100.0 + 0.001);
  float t = floor(code / 10.0 + 0.01), part = code - t * 10.0;
  vec3 dLx = dFdx(L), dLy = dFdy(L);
  vec2 rad = normalize(L.xz - vec2(8.0, 6.0)), tg = vec2(rad.y, -rad.x);
  vec2 gx = vec2(dot(dLx.xz, tg), dLx.y), gy = vec2(dot(dLy.xz, tg), dLy.y);
  float px = max(length(vec2(gx.x, gy.x)), 0.002), py = max(length(vec2(gx.y, gy.y)), 0.002);
  float u = vLmUv.x, h = vLmUv.y;
  float H = t < 0.5 ? 7.67 : 4.17;
  vec3 ray = vec3(-dot(V.xz, tg), -V.y, dot(V.xz, rad));
  vec3 tint = vec3(1.0, 0.78, 0.32);
  if (part < 0.5) return ffWall(u, h, t, ray, gx, gy);
  if (part < 1.5) {
    // Soffit: bounce off the wall and a crisp downlight over each pool.
    float D = t < 0.5 ? ${FRONT_DEPTH[0].toFixed(2)} : t < 1.5 ? ${FRONT_DEPTH[1].toFixed(2)} : ${FRONT_DEPTH[2].toFixed(2)};
    float e = (1.0 - h) * D;
    float d = (fract(u / FF_P + 0.5) - 0.5) * FF_P;
    float dd = length(vec2(d, e - min(0.8, D * 0.5)));
    float ap = max(px, 0.01);
    float lamp = ffCov(0.16 - dd, ap);
    float halo = exp(-dd / 0.7);
    float sec = 0.88 + 0.24 * lmN(vec2(u / 14.0, t * 5.0));
    vec3 c = tint * (0.06 + 0.3 * h * h + 0.35 * halo) * sec * 1.3;
    c *= 1.0 - 0.3 * fpGrid(u + 1.8, 1.8, 0.02, px);
    return c + vec3(0.01, 0.012, 0.018) + mix(tint, vec3(1.0), 0.5) * lamp * 2.0;
  }
  if (part < 2.5) {
    // Cool blue-grey fascia.
    float e = clamp((h - H) / 1.33, 0.0, 1.0);
    float jt = fpGrid(u, 2.4, 0.03, px);
    float tex = dot(fpClad(vec2(u, L.y), gx, gy), vec3(0.33));
    vec3 sl = vec3(0.55, 0.68, 1.0) * (0.03 + 0.015 * e) * (0.7 + 0.5 * tex) * (1.0 - 0.5 * jt) * 1.0;
    sl += tint * 0.03 * (1.0 - smoothstep(0.0, 0.3, e));
    sl += vec3(0.6, 0.7, 1.0) * 0.03 * fpLine(e - 0.93, 0.03, py / 1.33);
    return sl;
  }
  if (part < 3.5) return tint * ffWash(u, H - 5.0, t, px) * 0.25;
  if (part < 4.5) return vec3(0.02, 0.022, 0.03) + tint * 0.03;
  return tint * ffWash(u, max(H - h, 0.0), t, px) * 0.35 + vec3(0.01, 0.012, 0.018);
}
`;
export const FF_CODE = /* glsl */`
if (role == 21) {
  fpC = ffSkin(fxL(vLmWorld - vec3(${FRAME.origin.map((v) => v.toFixed(5)).join(', ')})), fxL(normalize(cameraPosition - vLmWorld)));
  fpK = 1.0; fpSpec = 0.0; fxOn = 1.0; role = 0; fxRole = -1;
  totalEmissiveRadiance = vec3(0.0);
}
`;

/** Whether a fitting at (x, z) stands in front of the night frontage. */
export const frontCovers = (x: number, z: number) => {
  const a = ((Math.atan2(-(z - 6), x - 8) * 180) / Math.PI + 360) % 360;
  return a > FRONT_SPAN[0] - 0.5 && a < FRONT_SPAN[1] + 0.5;
};
/** Phase that marks such fittings. */
export const FRONT_HIDE = -50;
