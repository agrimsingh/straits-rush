// One Fullerton over the fitted night light: furnished rooms with depth behind coated glazing, lit by tenancy, grey-green
// spandrels, broad fans of light from the eave fittings over neutral cladding, lit drop-off and passage.
import { col as cl } from '../fullerton-fit/scheme';
import { CLAD, DROP, DRUM, L, PORTAL_H, PORTALS, SHELLS, leadS, tailS, underY } from '../one/layout';
import { P } from './atlas';

const f = (v: number) => v.toFixed(3);
const rgb = (r: number, g: number, b: number) => `vec3(${[r, g, b].map((v) => f((v / 255) ** 2.2)).join(', ')})`;

// Underside of each shell along the road-side glazing, fitted as a + b t + c t^2.
const eaveRows = SHELLS.map((sh, i) => {
  const a = leadS(sh, L.glassW), b = tailS(sh, L.glassW);
  const y = (t: number) => underY(sh, a + (b - a) * t, L.glassW);
  const y0 = y(0.05), y1 = y(0.5), y2 = y(1);
  const d1 = (y1 - y0) / 0.45, d2 = (y2 - y1) / 0.5, c = (d2 - d1) / 0.95, k = d1 - c * 0.55, a0 = y0 - k * 0.05 - c * 0.0025;
  const next = SHELLS[i + 1]?.dir === sh.dir ? SHELLS[i + 1] : undefined;
  let s0 = sh.end ? -200 * sh.dir : a + 2.2, s1 = next ? leadS(next, L.glassW) + 2.2 : i === 2 ? -19 : i === 3 ? 21 : b;
  if (s0 > s1) [s0, s1] = [s1, s0];
  return `  if (s > ${f(s0)} && s < ${f(s1)}) { float t = clamp((s - ${f(a)}) / ${f(b - a)}, 0.0, 1.0); return ${f(a0)} + t * (${f(k)} + t * ${f(c)}); }`;
}).join('\n');

export const ONE_PARS = /* glsl */ `
// Registered elevation of the road front: tone, occlusion, lamp light.
vec3 fmFront(vec2 p, vec2 fp) {
  float x = (p.x + 84.0) / 66.0, row = clamp(floor(x), 0.0, 1.0);
  return fmTap(vec4(0.0, 768.0 + row * 128.0, 2048.0, 128.0), vec2(x - row, (8.25 - p.y) / 8.25), fp / vec2(66.0, 8.25));
}
// Height of the eave over the road-side glazing.
float fmRoof(float s) {
${eaveRows}
  return 11.0;
}
float fmSill(float s) {
${CLAD.map(([a, b, y]) => `  if (s > ${f(a)} && s < ${f(b)}) return ${f(y)};`).join('\n')}
  return 3.6;
}
// Light seen through coated glazing: dim light keeps the grey-green of the coating, bright light goes pale.
vec3 fmCoat(float l, float warm) {
  vec3 fit = ${cl('glass')} / fmLum(${cl('glass')});
  vec3 c = max(mix(vec3(1.0), fit, ${P('glass2', 1)} * (1.0 - 0.55 * smoothstep(0.15, 0.7, l))), 0.0);
  c = mix(c, vec3(1.22, 0.98, 0.74), warm);
  return c / fmLum(c) * l;
}
vec3 fmRefl(vec3 r, float blur) {
  vec3 e = fmEnv(r, blur);
  return fmSat(e, 0.6) * vec3(0.85, 1.02, 1.08);
}
// A room behind the glazing, traced as a box. p: position in the opening (metres), size: width, height, depth.
// d: travel per metre of depth. k: pre-rendered room on the back wall. Returns light with a mean near 1.
vec3 fmBox(vec2 p, vec3 size, vec2 d, float k, float seed, vec2 fp, float hueK) {
  float W = size.x, H = size.y, D = size.z;
  p = clamp(p, vec2(0.01), size.xy - 0.01);
  float tx = d.x > 0.0 ? (W - p.x) / max(d.x, 1e-3) : p.x / max(-d.x, 1e-3);
  float ty = d.y > 0.0 ? (H - p.y) / max(d.y, 1e-3) : p.y / max(-d.y, 1e-3);
  float t = min(min(tx, ty), D);
  vec2 h = p + d * t;
  float w = max(max(fp.x, fp.y), 0.02);
  float r1 = lmH(vec2(seed, 1.9)), r2 = lmH(vec2(seed, 6.1));
  vec3 c;
  if (ty <= tx && ty < D) {
    if (d.y > 0.0) {
      // Ceiling with rows of linear fittings and a dark beam.
      float pitch = 1.7, cx = (fract(h.x / 2.7 + r1) - 0.5) * 2.7, cz = (fract(t / pitch + 0.2) - 0.5) * pitch;
      float wz = max(fp.y / max(abs(d.y), 0.15), 0.03);
      float fit = ffIn(cx, -0.85, 0.85, w) * ffIn(cz, -0.13, 0.13, wz);
      float halo = exp(-fmSq(cz / 0.6)) * (1.0 - smoothstep(0.6, 1.4, abs(cx)));
      float v = 0.95 + 0.55 * halo + 2.4 * fit;
      v *= 1.0 - 0.45 * ffCov(h.x / 5.4 + r2, 0.0, 0.07, w / 5.4);
      c = vec3(v * (1.15 - 0.3 * t / D));
    } else c = vec3(1.08, 0.98, 0.88) * (0.22 + 0.2 * t / D);
  } else if (tx < D) {
    // Side wall, washed from above.
    float g = h.y / H, sc = (fract(t / 2.2) - 0.5) * 2.2, drop = H - h.y;
    vec3 rc = fmRoomTap(k, vec2(0.15 + 0.7 * t / D, 0.1 + 0.72 * g), vec2(fp.x / D, fp.y / H));
    float l = max(fmLum(rc), 0.01);
    float v = (0.5 + 0.6 * g + 0.8 * exp(-fmSq(sc / (0.3 + drop * 0.45))) * exp(-drop / (H * 0.7))) * mix(1.0, clamp(l / 0.32, 0.35, 1.9), 0.4);
    v *= mix(0.5, 1.0, smoothstep(0.8, 0.95, h.y * 3.2 / H));
    c = mix(vec3(1.0), clamp(rc / l, 0.5, 1.8), hueK * 0.6) * v * (r1 > 0.5 ? 0.8 : 1.0);
  } else {
    // Back wall carrying a pre-rendered room under a lit cove.
    vec2 u = h / size.xy;
    if (r2 > 0.5) u.x = 1.0 - u.x;
    float n = max(1.0, floor(W / (H * 1.6) + 0.5)), ti = floor(u.x * n);
    vec2 tt = vec2(fract(u.x * n), u.y);
    float k0 = k < 7.5 ? 0.0 : 8.0, kn = k < 7.5 ? 8.0 : 4.0;
    vec3 rc = fmRoomTap(k0 + mod(k - k0 + ti * 3.0, kn), vec2(0.2, 0.14) + tt * vec2(0.6, 0.66), fp / vec2(W / n, H) * 0.7);
    float l = max(fmLum(rc), 0.01);
    float drop = H - h.y, sc = (fract(h.x / 2.7 + r1) - 0.5) * 2.7;
    float wash = 0.45 + 0.6 * u.y + 0.8 * exp(-fmSq(sc / (0.35 + drop * 0.45))) * exp(-drop / (H * 0.8));
    float v = wash * mix(1.0, clamp(l / 0.32, 0.3, 2.2), 0.75) + 0.7 * exp(-drop / 0.4);
    // A dark doorway or shelving run in some rooms.
    float door = ffIn(h.x, W * (0.15 + 0.5 * r1), W * (0.15 + 0.5 * r1) + 1.3, w) * ffIn(u.y, -1.0, 0.7, w / H) * step(0.4, fract(r2 * 3.0));
    v *= 1.0 - 0.55 * door;
    c = mix(vec3(1.0), clamp(rc / l, 0.5, 1.8), hueK) * min(v, 3.0);
  }
  // Furnishings on a nearer plane: tables, seated figures, pendants and a column.
  float tn = min(1.6, D * 0.4);
  if (tn < t) {
    vec2 m = p + d * tn;
    float yy = m.y * 3.3 / H;
    float ci = floor(m.x / 2.4), fx = (fract(m.x / 2.4) - 0.5) * 2.4, ax = abs(fx);
    float rr = lmH(vec2(ci, seed + 3.0));
    float on = step(0.25, rr);
    float furn = max(ffIn(ax, -1.0, 0.55, w) * ffIn(yy, 0.68, 0.82, w), ffIn(ax, -1.0, 0.4, w) * ffIn(yy, -1.0, 0.7, w) * 0.6);
    vec2 hd = vec2(ax - 0.85, yy - 1.15);
    furn = max(furn, max(1.0 - smoothstep(0.12, 0.14 + w, length(hd)), ffIn(abs(hd.x), -1.0, 0.22, w) * ffIn(yy, 0.3, 1.02, w)) * step(0.5, rr));
    furn = max(furn * on, ffIn(yy, -1.0, 1.0, w) * (1.0 - on) * step(0.5, r2));
    c = mix(c, vec3(0.16, 0.15, 0.14), furn * 0.9);
    vec2 pd = vec2(fx, yy - 2.25);
    float pend = step(0.45, fract(rr * 7.0));
    c += pend * (vec3(1.15, 1.0, 0.8) * 2.5 * ffDot(pd, 0.14, w) + 0.35 * exp(-dot(pd, pd) * 2.5));
    float post = ffIn(abs(m.x - W * (0.3 + 0.4 * r1)), -1.0, 0.25, w) * step(0.55, fract(r2 * 5.0));
    c = mix(c, vec3(0.3 + 0.3 * yy / 3.3), post);
  }
  return mix(c, vec3(0.95), smoothstep(0.35, 1.2, w));
}
// Tenancy at a point of the upper glazing: x is its rank (lit while under the occupancy), y is 1 for warm dining light.
vec2 fmTenant(vec3 q, bool drum, bool west) {
  float s = q.x, y = q.y;
  bool top = y > 7.8;
  if (drum) {
    // The drum is mostly dark; one stretch on each side keeps its lights on.
    if (west) return s > -26.0 && s < -11.0 && y < 8.3 ? vec2(0.3, 0.0) : s > 13.0 && s < 24.0 && y < 8.3 ? vec2(0.4, 0.0) : s > -26.0 && s < -17.0 ? vec2(0.45, 0.0) : s > 13.0 && s < 24.0 ? vec2(0.65, 0.0) : vec2(0.95, 0.0);
    return s > 8.0 && s < 20.0 ? vec2(0.3, 0.0) : vec2(0.95, 0.0);
  }
  if (abs(s) < ${f(L.pass + 0.6)} && y < 10.8) return vec2(s < 0.0 && !top && q.z > -2.0 ? 0.45 : 0.95, 0.0);
  // South end: bright cool halls. North end: a warm dining floor under a dark top storey.
  if (s < -82.5) return vec2(y > 10.4 ? 0.6 : 0.1, 0.0);
  if (s > 55.6) return y < 5.7 ? vec2(q.z < 1.8 ? 0.4 : 0.6, 1.0) : y < 10.4 ? vec2(q.z > 11.6 ? 0.6 : 0.1, 1.0) : vec2(q.z > 1.8 && q.z < 11.6 ? 0.7 : 0.95, 0.0);
  if (west) {
    if (s < -69.0) return top ? vec2(0.65, 0.0) : vec2(0.2, 0.0);
    if (s < -60.0) return top ? vec2(0.7, 0.0) : vec2(0.2, 0.0);
    if (s < -52.0) return top ? vec2(0.65, 0.0) : vec2(0.3, 0.0);
    if (s < -44.0) return vec2(0.9, 0.0);
    if (s < -36.0) return top ? vec2(0.2, 0.0) : vec2(0.2, 0.0);
    if (s < 0.0) return vec2(top ? 0.9 : s < -30.0 ? 0.4 : 0.6, 0.0);
    if (s < 44.0) return top ? vec2(0.7, 0.0) : vec2(0.3, 1.0);
    return top ? vec2(0.7, 0.0) : vec2(0.1, 1.0);
  }
  if (s < -66.0) return vec2(0.1, 0.0);
  if (s < -44.0) return top ? vec2(0.7, 0.0) : vec2(0.3, 0.0);
  if (s < 0.0) return vec2(0.8, 0.0);
  if (s < 34.0) return vec2(0.8, 1.0);
  return top ? vec2(0.8, 0.0) : vec2(0.3, 1.0);
}
// The far side of the road mirrored in dark glazing: lit blocks behind trees and the track floods.
vec3 fmMirror(vec3 p, vec3 r, float e) {
  float rz = max(abs(r.z), 0.3);
  float t = 40.0 / rz;
  vec2 h = vec2(p.x + r.x * t, p.y + r.y * t);
  float blk = floor(h.x / 30.0), hb = lmH(vec2(blk, 3.7)), bx = h.x - blk * 30.0;
  float top = 22.0 + 30.0 * hb;
  float inB = ffIn(bx, 2.0, 27.0, e) * ffIn(h.y, -5.0, top, e);
  float pier = ffCov(bx / 5.0, 0.1, 0.5, e / 5.0), storey = ffCov(h.y / 4.0, 0.3, 0.75, e / 4.0);
  float lit = step(0.45, lmH(vec2(floor(bx / 5.0) + blk * 9.0, floor(h.y / 4.0))));
  float facade = hb > 0.5 ? pier * (0.8 - 0.6 * smoothstep(6.0, top, h.y)) : storey * (1.0 - pier) * lit;
  vec3 c = mix(vec3(1.0, 0.85, 0.68), vec3(0.85, 0.95, 1.1), step(0.5, fract(hb * 5.0))) * (0.03 + 0.35 * facade) * inB;
  float tt = 18.0 / rz;
  vec2 g = vec2(p.x + r.x * tt, p.y + r.y * tt);
  float crown = 8.0 + 4.0 * sin(g.x * 0.31) * sin(g.x * 0.17 + 2.0) + 1.0 * sin(g.x * 1.3);
  c *= mix(0.2, 1.0, smoothstep(crown - 1.0 - e, crown + 1.0 + e, g.y));
  float tl = 12.0 / rz;
  vec2 f2 = vec2(p.x + r.x * tl, p.y + r.y * tl);
  vec2 fd = vec2((fract(f2.x / 6.0) - 0.5) * 6.0, f2.y - 13.0);
  c += vec3(1.0, 0.98, 0.95) * (1.2 * ffDot(fd * vec2(0.6, 1.0), 0.3, e) + 0.04 * exp(-dot(fd, fd) / 5.0));
  return c;
}
// Fan of light thrown down the wall by an eave fitting.
float fmFan(float eave, float drop) {
  drop = max(drop, 0.0);
  return exp(-fmSq(eave / (1.2 + drop * 0.4))) * exp(-drop / 8.0) * smoothstep(-0.2, 1.2, drop);
}
`;

export const ONE = /* glsl */ `
if (uFmOn > 0.5 && ffK > 0.0) {
  int role = int(lmU0.x + 0.5);
  vec3 q = ofQ(vLmWorld), n0 = ofN(lmWorldN), v = ofN(ffV);
  float s = q.x, y = q.y, o = q.z;
  vec3 dq = max(fwidth(q), vec3(1e-3));
  float du = max(fwidth(vLmUv.x), 1e-3);
  bool west = o < 2.0;
  bool inPass = abs(s) < ${f(L.pass + 0.6)} && y < 10.8;
  bool inDrop = s > ${f(DROP.s0 - 0.1)} && s < ${f(DROP.s1 + 0.1)} && o > ${f(L.clad + 0.3)} && o < ${f(DROP.back + 0.3)} && y < ${f(PORTAL_H + 0.1)};
  bool indoor = lmU1.x > 0.5 || (role == 12 && abs(s) > ${f(L.pass)} && o > ${f(L.glassW)} && o < (y > 3.9 ? ${f(L.glassE)} : ${f(L.shopE)}) && y < 11.0);
  vec2 T = normalize(vec2(n0.z, -n0.x) + vec2(1e-5, 0.0));
  float uSign = dot(vec2(dFdx(vLmUv.x), dFdy(vLmUv.x)), vec2(dot(dFdx(q).xz, T), dot(dFdy(q).xz, T))) < 0.0 ? -1.0 : 1.0;
  float ndv = clamp(-dot(v, n0), 0.0, 1.0);
  vec2 sl = vec2(dot(v.xz, T), v.y) / max(ndv, 0.3);
  float fr = 0.2 + 0.6 * pow(1.0 - ndv, 3.0);
  bool front = abs(o - ${f(L.clad)}) < 0.4 && s > -84.0 && s < 48.0 && y < 8.2 && y > -0.1;
  float along = abs(n0.x) > 0.6 ? o : s;
  vec3 shopT = ${cl('shop')} / fmLum(${cl('shop')}) * vec3(1.06, 1.0, 0.92);
  shopT /= fmLum(shopT);
  vec3 spanC = ${rgb(62, 80, 80)} * ${P('clad', 0)};

  if (role == 4) {
    vec2 pn = floor(vec2(vLmUv.x / 2.7, y / 1.2));
    float a1 = lmH(pn + 3.3), a2 = lmH(pn + 7.9);
    vec3 rw = normalize(reflect(ffV, lmWorldN) + vec3(a1 - 0.5, a2 - 0.5, fract(a1 * 9.0) - 0.5) * 0.05);
    rw.y = abs(rw.y) * 0.7 + 0.01;
    bool upper = lmU0.y > 1.0, drum = abs(lmU0.y - ${f(DRUM.base - 3.5)}) < 0.1;
    bool side = abs(o - ${f(L.glassW)}) < 0.5 && s > -82.5 && s < 56.0;
    bool endW = s > 55.6 || s < -82.5;
    // Rooms run along the building on the long sides.
    float ax = side ? s : vLmUv.x;
    vec2 d = sl;
    d.x = side ? v.x / max(ndv, 0.3) : d.x * uSign;
    d.x = clamp(d.x, -1.6, 1.6) * 0.6;
    d.y = clamp(d.y, -0.8, 0.8) * 1.3;

    float W = 10.8, g0 = 0.0, gh = ${f(L.ceil)}, D = 4.5, lift = 0.0;
    float bay = floor(ax / W);
    if (drum) {
      W = 9.0; bay = floor(ax / W); D = 6.0;
      g0 = y > 8.3 ? 8.6 : 5.2; gh = y > 8.3 ? 2.4 : 3.6;
    } else if (upper) {
      if (endW) {
        // End facets: storeys between the spandrel rows.
        if (y < 5.7) { g0 = 3.6; gh = 2.1; }
        else if (y < 10.4) { g0 = 6.6; gh = 3.4; }
        else { g0 = 10.8; gh = 2.8; }
        W = 6.0; bay = floor(ax / W);
      } else if (inPass) { g0 = 4.6; gh = 3.2; if (y > 8.0) { g0 = 7.8; gh = 2.8; } }
      else {
        float sill = side ? fmSill(s) : ${f(L.slab)};
        float roof = side ? fmRoof(clamp((bay + 0.5) * W, -82.0, 55.0)) : 11.2;
        if (side && abs(roof - fmRoof(s)) > 1.5) roof = fmRoof(s);
        if (y > 7.8) {
          g0 = 8.3; gh = clamp(roof - 8.3, 1.6, 3.6);
          if (gh < 2.6) { lift = 2.6 - gh; gh = 2.6; }
        } else {
          g0 = min(sill, 4.6); gh = 7.3 - g0;
          if (sill > 5.5) { g0 = 5.0; gh = 2.5; D = 3.5; }
        }
      }
    }
    vec2 key = vec2(bay + (west ? 0.0 : 40.0), floor(g0) + 0.5);
    float h1 = lmH(key + 1.3), h2 = lmH(key + 8.1);
    vec2 p = vec2(ax - bay * W, y - g0 + lift);
    vec2 fp = vec2(side ? dq.x : du, dq.y);
    vec3 refl = fmRefl(rw, 0.01 + ffPx * 0.04) * fr * ${P('glass', 3)};
    vec3 G;
    if (upper) {
      float k = floor(h1 * 8.0);
      vec3 room = fmBox(p, vec3(W, gh, D), d, k, bay * 3.1 + g0, fp, 0.5);
      float l = pow(max(fmLum(room), 0.0) / 1.1, ${P('glass2', 0)}) * 1.1;
      // Tenancies switch as a whole: some stand fully lit, the rest are dark behind coated glass.
      vec2 tn = fmTenant(lmU0.w > 1.0 ? vec3(s, 5.0, o) : q, drum, west);
      float on = step(tn.x, ${P('occ', 0)});
      float lvl = 0.8 + 0.4 * h1;
      // Light gathers toward one end of each lit room.
      float gx = p.x / W - (0.3 + 0.4 * h2);
      lvl *= mix(1.0, 0.72 + 0.5 * exp(-fmSq(gx / 0.45)), ${P('occ2', 2)});
      if (g0 > 7.5 && !drum) lvl *= ${P('one3', 0)};
      if (drum) lvl *= ${P('one3', 3)};
      float warm = tn.y * ${P('occ2', 0)};
      float gl = fmLum(${cl('glass')}) * ${P('glass', 0)};
      G = fmCoat(gl * l * lvl, warm) * mix(vec3(1.0), room / max(fmLum(room), 0.02), 0.6);
      G = mix(G, G * vec3(0.86, 1.02, 1.1), (1.0 - tn.y) * ${P('occ', 3)});
      G += fmSat(${cl('glassDark')}, 0.8) * 0.5 + refl * 0.4;
      if (on < 0.5) {
        // Unlit: a faint trace of the room and the street mirrored in dark coated glass.
        vec3 rr = normalize(reflect(v, n0) + vec3(a1 - 0.5, a2 - 0.5, 0.0) * 0.03);
        float fres = 0.35 + 0.65 * pow(1.0 - ndv, 2.0);
        vec3 sky = mix(vec3(0.020, 0.030, 0.045), vec3(0.008, 0.012, 0.020), smoothstep(0.0, 0.5, rr.y));
        G = fmSat(${cl('glassDark')}, 0.8) * 0.5 + fmCoat(gl * l * ${P('occ', 1)}, 0.0) * vec3(0.85, 1.0, 1.12);
        G += (sky + fmMirror(q, rr, 0.15 + ffPx * 1.5) * 0.5 + refl * 0.5) * fres * ${P('occ', 2)} * vec3(0.8, 1.0, 1.15);
      }
    } else {
      vec3 room = fmBox(p, vec3(W, gh, D), d, 8.0 + floor(h1 * 4.0), bay * 3.1, fp, 0.8);
      G = shopT * fmLum(${cl('shop')}) * room * (0.75 + 0.5 * h1) * ${P('glass2', 3)} + refl * 0.3;
    }
    G = fmRoll(G * (0.93 + 0.14 * a1), 0.7);
    vec3 F = ${cl('frame')} * 0.8 * ${P('trim', 2)};
    ffC = mix(F, G, ofGlass);
    if (lmU1.y > 0.5 && lmU1.z > 0.1 && abs(y - lmU1.z - 0.6) < 0.6) ffC = spanC;
  } else if (indoor) {
    bool upper = y > 3.9 && y < 11.0;
    float rid = floor((s + 200.0) / 11.0) + step(0.0, o) * 31.0 + step(3.9, y) * 7.0;
    float hr = lmH(vec2(rid, 2.0));
    float fl = role != 12 && vLmInfo.z > 0.5 ? vLmInfo.z : y > 3.9 ? ${f(L.slab)} : 0.0;
    float lvl = y - fl;
    float gain = upper ? ${P('clad', 1)} : ${P('glass2', 3)};
    float l = fmLum(ffC);
    vec3 hue = mix(vec3(1.0), ffHue, upper ? 0.5 : 0.9);
    float base = fmLum(upper ? ${cl('glass')} * ${P('glass', 0)} : ${cl('shop')});
    if (role == 0 && abs(n0.y) < 0.5 && lmU1.y > 0.9 && t0.x > 0.65 && fmLum(vLmColor.rgb) > 0.15) {
      // Back walls carry pre-rendered depth.
      vec3 rc = fmRoom(upper ? floor(hr * 8.0) : 8.0 + floor(hr * 4.0), vec2(fract(along / 6.0), lvl / 3.4), vec2(6.0, 3.4), sl, 2.0, vec2(ffPx));
      float rl = pow(max(fmLum(rc), 0.01) / 0.32, 1.1);
      l = base * (0.15 + 0.85 * min(rl, 3.0)) * (0.6 + 0.6 * clamp(lvl / 3.4, 0.0, 1.0));
      hue = mix(vec3(1.0), clamp(rc / max(fmLum(rc), 0.02), 0.5, 1.8), upper ? 0.4 : 0.8);
    } else if (ffDown > 0.5 && lvl > 2.0) {
      vec2 g = (fract(q.xz / vec2(2.7, 1.7)) - 0.5) * vec2(2.7, 1.7);
      l = base * (0.7 + 0.5 * exp(-dot(g, g)) + 2.2 * ffIn(g.x, -0.8, 0.8, ffPx) * ffIn(g.y, -0.12, 0.12, ffPx * 2.0));
    } else l = max(l, base * 0.5 * clamp(ffAlb / 0.3, 0.2, 1.3));
    l *= gain;
    float warm = 0.0;
    if (upper) {
      vec2 tn = fmTenant(vec3(s, 5.0, o), false, west);
      if (s > 55.0) tn = vec2(0.1, 1.0);
      if (s < -84.0) tn = vec2(0.1, 0.0);
      if (tn.x > ${P('occ', 0)}) l *= ${P('occ', 1)};
      warm = tn.y * ${P('occ2', 0)};
      hue *= mix(vec3(1.0), vec3(0.86, 1.02, 1.1), (1.0 - tn.y) * ${P('occ', 3)});
    }
    ffC = fmRoll((upper ? fmCoat(l, warm) : shopT * l) * hue, 0.85);
  } else if (role == 0 && t0.y > 0.75 && t0.x < 0.2) {
    // Back-painted spandrel glass: opaque grey-green with a soft reflection.
    vec2 pn = floor(vec2(vLmUv.x / 2.7, y / 1.2));
    float a1 = lmH(pn + 3.3), a2 = lmH(pn + 7.9);
    vec3 rw = normalize(reflect(ffV, lmWorldN) + vec3(a1 - 0.5, a2 - 0.5, fract(a1 * 9.0) - 0.5) * 0.04);
    rw.y = abs(rw.y) * 0.7 + 0.02;
    ffC = spanC * (0.85 + 0.3 * a1) * (0.85 + 0.3 * fract(y / 1.2)) + fmRefl(rw, 0.03) * fr * 0.4 * ${P('glass', 3)};
  } else if (inDrop && role != 5) {
    // Drop-off: bright ceiling with fittings, scalloped walls, light pooled on the floor.
    vec2 g = vec2((fract((s - ${f(DROP.s0 + 2.5)}) / 4.2 + 0.5) - 0.5) * 4.2, o - (o < -5.4 ? -7.0 : -3.8));
    float d2 = dot(g, g), tex = clamp(ffAlb / 0.25, 0.3, 1.3);
    vec3 C;
    if (ffDown > 0.5) C = ${cl('drop')} * (0.9 + 0.9 * exp(-d2 / 2.5)) * tex + vec3(1.0, 0.97, 0.92) * 2.5 * ffDot(g, 0.2, ffPx);
    else if (ffUp > 0.5) C = ${cl('drop')} * (0.35 + 0.7 * exp(-d2 / 5.0)) * tex;
    else {
      float drop = ${f(PORTAL_H)} - y, sc = abs(n0.x) > 0.5 ? g.y : g.x;
      float fan = exp(-fmSq(sc / (0.7 + drop * 0.5))) * exp(-drop / 4.0);
      C = ${cl('drop')} * (0.45 + 1.3 * fan) * tex * (0.7 + 0.3 * smoothstep(0.0, 1.0, y));
    }
    ffC = fmRoll(C * ${P('one2', 3)}, 0.9);
  } else if (role == 1 || (role == 0 && t0.y > 0.15 && t0.y < 0.25 && t0.x > 0.55 && t0.x < 0.65 && abs(o - ${f(L.clad)}) < 0.4)) {
    vec3 fe = front ? fmFront(q.xy, dq.xy) : vec3(0.5, 1.0, 0.0);
    float eave = ffEave(s, west);
    float roof = west ? fmRoof(s) : 10.5;
    float drop = roof - y;
    // Neutral ambient from the street, warm fans under the eave fittings, spill beside the portals.
    float amb = (0.8 + 0.35 * smoothstep(0.0, 6.0, y)) * ${P('trim', 3)};
    amb *= 0.88 + 0.24 * (0.5 + 0.5 * sin(s * 0.21 + 1.0));
    float fan = fmFan(eave, drop) * ${P('trim', 0)};
    float pd = min(max(max(${f(PORTALS[0][0])} - s, s - ${f(PORTALS[0][1])}), 0.0), max(max(${f(PORTALS[1][0])} - s, s - ${f(PORTALS[1][1])}), 0.0));
    float spillL = exp(-length(vec2(pd, max(y - ${f(PORTAL_H)}, 0.0))) / 1.6) * ${P('one2', 2)} * step(o, ${f(L.glassW)});
    vec3 grey = vec3(fmLum(${cl('clad')})) * vec3(0.97, 1.01, 0.98);
    vec3 warmL = vec3(1.25, 1.0, 0.78);
    warmL /= fmLum(warmL);
    vec3 L0 = grey * amb + warmL * fmLum(grey) * 1.5 * fan + vec3(1.0, 1.0, 0.97) * fmLum(grey) * 0.9 * spillL + warmL * 0.05 * fe.b * fe.b;
    float occ = mix(1.0, fe.g, ${P('clad', 3)});
    if (role == 1) {
      float course = floor(y / 1.2), fy = fract(y / 1.2);
      float cas = floor(along / 1.75), fx = fract(along / 1.75);
      float cr = lmH(vec2(cas, course) + 4.4), cr2 = lmH(vec2(cas, course) + 9.2);
      float tone = clamp(1.0 + (fe.r - 0.5) * 1.2 * ${P('clad', 2)}, 0.85, 1.15);
      float g = ${P('one2', 1)};
      float panelK = 1.0 + g * ((cr - 0.5) * 0.16 + (fy - 0.5) * 0.2 + (fx - 0.5) * (cr2 - 0.5) * 0.25);
      float e = max(dq.y, 0.01) / 1.2;
      panelK *= 1.0 + g * (0.25 * ffIn(fy, 0.9, 0.96, e) - 0.2 * ffIn(fy, 0.04, 0.1, e));
      panelK *= 1.0 - 0.4 * min(g, 1.2) * ffCov(along / 1.75, -0.008, 0.008, max(dq.x, 0.01) / 1.75);
      float tex = lmU0.z > 0.5 ? clamp(ffAlb / 0.4, 0.3, 1.4) : mix(1.05, clamp(ffAlb / 0.4, 0.5, 1.4), 0.35);
      float faceK = (0.72 + 0.28 * abs(n0.z)) * (1.0 - 0.3 * ffDown) + 0.15 * ffUp;
      vec3 C = L0 * tex * faceK * tone * occ * panelK;
      if (lmU0.z > 0.5 && ffAlb < 0.08) C = max(C, L0 * (0.25 + 4.0 * ffAlb) * ${P('trim', 1)});
      ffC = fmRoll(C, 0.8);
    } else ffC = mix(ffC, L0 * 0.4 * occ, 0.85);
  } else if (role == 5) {
    if (abs(lmU0.y - 1.6) < 0.05) ffC *= ${P('one4', 1)};
  } else if (role == 2) {
    ffC *= ${P('one2', 0)};
  } else if (((role == 0 && t0.y > 0.2 && t0.y < 0.3 && t0.x > 0.45 && t0.x < 0.6) || role == 6) && y < 6.5 && o < ${f(L.glassW)}) {
    // Louvre blades are brushed aluminium over a dark void.
    float per = 0.135, eave = ffEave(s, west);
    float slat = ffCov(y / per, 0.1, 0.6, dq.y / per);
    float sheen = 0.8 + 0.6 * fmFan(eave, fmRoof(s) - y);
    ffC = max(ffC, vec3(0.95, 1.0, 1.05) * fmLum(${cl('clad')}) * (0.1 + 0.8 * slat) * sheen * ${P('trim', 1)});
  } else if (role == 0 && t0.y > 0.45 && t0.x < 0.4) {
    ffC *= ${P('trim', 2)};
  } else if (inPass && ffDown > 0.3) {
    // Passage soffit: pale panels around a grid of downlights.
    ffC = fmRoll(fmSat(ffC, 0.6) * ${P('one3', 1)}, 1.0);
  } else if (!inPass && ffDown > 0.5 && y > 6.0 && y < 14.0) {
    float across = west ? o - ${f(L.glassW - 1.3)} : o - ${f(L.glassE + 0.9)};
    vec2 g = vec2(ffEave(s, west), across);
    float d2 = dot(g, g);
    vec3 C = mix(${cl('soffit')} * 0.75, ${cl('eaveGlow')} * 1.25, exp(-d2 * ${P('occ2', 1)} / 8.0)) * ${P('one3', 2)} * clamp(ffAlb / 0.4, 0.5, 1.3);
    ffC = fmRoll(C, 0.9) + vec3(1.0, 0.9, 0.75) * 2.5 * ffDot(g, 0.2, ffPx);
  } else if (role == 3) {
    if (lmU1.z > 0.0) ffC = fmSat(ffC, 0.5) * ${P('one4', 0)} * (0.8 + 0.6 * exp(-max(vLmUv.y, 0.0) / 0.3));
    else if (ffDown > 0.5 && y < 4.5) ffC *= ${P('one4', 2)};
    else ffC = fmSat(ffC, 0.5) * ${P('one4', 3)};
  }
}
`;
