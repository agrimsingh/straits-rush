// Light on the SkyPark hull fitted to photographs. At night the maps baked for hullbake.ts are remixed: the wash
// sits on the belly of each span, ends at the tower ends and dies away as the skin turns up to a darker flank
// (commons-174873706, commons-194956272); the garden side takes the paler lilac of commons-58938637. By day the
// hull is shaded as one smooth silver shell with a raked transom, a parapet band and light bounced up under the
// spans (commons-58938662, commons-174871545). Also draws the lights and lit columns of hull-light-plan.ts.
// Hull values are in the display-referred units of hullbake.ts.
type Look = Record<'span' | 'soft' | 'sat' | 'rim' | 'eastSpan' | 'lip' | 'fill' | 'eastFill' | 'fall' | 'cool' | 'deep' | 'edgeK' | 'cobalt' | 'streak' | 'stripBlue' | 'eastFall' | 'dayTransomK' | 'dayLow' | 'dayCell' | 'dayPanel' | 'dayAo' | 'dayBounce' | 'dayGain', number>;

const LOOKS: Record<string, Look> = {
  calm: { span: 2.1, soft: 2.5, sat: 1.05, rim: 0.6, eastSpan: 3.1, lip: 0.3, fill: 0.6, eastFill: 0.6, fall: 5, cool: 0.4, deep: 0.6, edgeK: 0.7, cobalt: 0.0, streak: 0.15, stripBlue: 0.1, eastFall: 5, dayTransomK: 0.85, dayLow: 0.08, dayCell: 0.6, dayPanel: 0.7, dayAo: 0.55, dayBounce: 0.35, dayGain: 0.78 },
  form: { span: 2.3, soft: 1.8, sat: 1.3, rim: 0.5, eastSpan: 3.6, lip: 0.24, fill: 0.55, eastFill: 0.65, fall: 4.5, cool: 0.6, deep: 0.5, edgeK: 0.6, cobalt: 0.2, streak: 0.2, stripBlue: 0.2, eastFall: 5.5, dayTransomK: 1.0, dayLow: 0.1, dayCell: 0.7, dayPanel: 0.8, dayAo: 0.65, dayBounce: 0.3, dayGain: 0.85 },
};

/** `?hullfit=off` restores the plain baked hull light and the earlier daylight hull; `form` is the alternate. */
const pick = (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('hullfit') : null) ?? 'calm';
export const HULL_FIT_ON = pick !== 'off';
const L = LOOKS[pick] ?? LOOKS.calm;
const k = (n: keyof Look) => L[n].toFixed(3);

/** Opens the collapsed cards after dusk. lmInfo.z carries kind and half width, lmInfo.y the height. */
export const HULL_FIT_VERTEX = /* glsl */`
if (lmInfo.z < -199.0) {
  float code = -200.0 - lmInfo.z;
  float kind = floor(code / 100.0), pw = code - kind * 100.0 - 50.0;
  vec3 c = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vec3 toEye = cameraPosition - c;
  float d = max(length(toEye), 1.0);
  toEye /= d;
  vec3 n = normalize(mat3(modelMatrix) * normal);
  vec3 Y = vec3(0.0, 1.0, 0.0), T = normalize(cross(Y, n));
  float facing = smoothstep(-0.05, 0.12, dot(n, toEye));
  float k = smoothstep(0.4, 0.9, uLmNight) * smoothstep(150.0, 260.0, d) * (1.0 - smoothstep(2400.0, 3000.0, d)) * facing;
  float px = d * 2.0 / projectionMatrix[1][1] / 720.0;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 o; float pull = 1.0 + d * 0.004;
  if (kind < 0.5) { float r = max(lmInfo.y, px * 1.35 * 1.000); o = (right * lmUv.x * 1.3 + up * lmUv.y) * r; }
  else if (kind < 1.5) o = T * lmUv.x * pw + Y * lmUv.y * max(lmInfo.y, px * 1.3 * 1.000);
  else if (kind < 2.5) {
    o = right * lmUv.x * pw + Y * lmUv.y * lmInfo.y;
    // Fewer, smaller lit crowns on the garden side.
    if (lmInfo.y > 5.0) o *= 0.75 * step(0.55, fract(sin(dot(floor(c.xz), vec2(12.9898, 78.233))) * 43758.5453));
  }
  else {
    vec3 ax = Y * lmInfo.y + T * pw;
    vec3 sd = normalize(cross(ax, toEye));
    if (dot(cross(sd, ax), toEye) < 0.0) sd = -sd;
    o = ax * lmUv.y + sd * lmUv.x * max(0.750, px * 0.55);
    pull = 6.000;
  }
  vec3 w = c + (toEye * pull + o) * step(0.01, k) * mix(k, 1.0, step(2.5, kind));
  transformed = (inverse(modelMatrix) * vec4(w, 1.0)).xyz;
}
`;

/** A worker build does not see the query and still emits the cards; keep them shut. */
export const HULL_FIT_HIDE = 'if (lmInfo.z < -199.0) {}';

/** Needs TP_ALL, HULL_BAKE_PARS and HULL_LIGHT_PARS. */
export const HULL_FIT_PARS = /* glsl */`
// Authored in display values; this inverts the measured response of the night grade.
vec3 hfOut(vec3 c) {
  vec3 l = log(clamp(c, 0.03, 1.0) * 255.0);
  return bayScene(exp((-0.0315 * l + 1.492) * l - 7.182) * step(0.031, c));
}
vec3 hfSat(vec3 c, float k) { float l = hlL(c); return max(mix(vec3(l), c, k), vec3(0.3 * l)); }

vec3 hfCard(vec3 A) {
  float code = -200.0 - vLmInfo.z;
  float kind = floor(code / 100.0), pw = code - kind * 100.0 - 50.0;
  vec2 q = vLmUv; vec3 col = vLmColor.rgb; float k = vLmColor.a;
  float px = max(fwidth(A.x), 0.05);
  if (kind < 0.5) return col * k * 1.000 * (1.35 - 0.6 * (abs(q.x) + abs(q.y)));
  if (kind < 1.5) {
    // Glazed run under a bright eave, broken into rooms.
    float cell = floor(A.x / 2.6), r = lmH(vec2(cell, 7.0));
    float bay = hlCov(A.x / 2.6, 0.5, 0.34, px / 2.6);
    float room = 0.35 + 1.1 * lmN(vec2(A.x / 6.0, 3.0));
    float eave = smoothstep(0.62, 0.9, q.y);
    float v = mix((0.35 + 0.75 * bay * (0.4 + 1.0 * r)) * (0.75 + 0.5 * q.y), 1.1, eave) * room;
    return col * v * k * 1.000;
  }
  if (kind < 2.5 && A.y > 0.0) return col * k * 1.100 * 0.6 * (0.3 + 0.9 * (1.0 - q.y)) * (1.0 - 0.6 * abs(q.x)) * (0.5 + 1.0 * lmN(vec2(q.x * 3.0 + A.x, q.y * 4.0)));
  if (kind < 2.5) return col * k * 1.100 * (0.55 + 0.7 * (1.0 - q.y)) * (0.75 + 0.5 * lmN(vec2(A.x * 1.5, A.z * 1.5)));
  return col * 0.900 * (0.7 + 0.35 * (0.5 + 0.5 * q.x * sign(pw))) * (0.75 + 0.3 * q.y);
}

vec3 hfHull(vec3 A, vec3 N, vec2 uv, vec2 w, vec3 V) {
  vec3 L3 = hbL;
  float ao = pow(clamp(hbAO / 0.8, 0.0, 1.4), 1.100);
  float rel = clamp(1.0 + hbSheen.z * 1.600, 0.3, 2.0);

  float s = A.x;
  bool cap = uv.x > 390.0 || abs(s - uv.x) > 6.0;
  // The keel shows both halves from below, so the side follows the viewer.
  bool east = abs(V.y) > 0.25 || cap ? V.y > 0.0 : uv.y > 25.0;
  float around = cap ? clamp(25.0 - (190.8 - A.z) * 1.5, 8.0, 25.0) : abs(uv.y - 25.0);
  if (cap) w = vec2(0.6);
  w = clamp(w, 0.02, 6.0);
  int ti = tpTower(s);
  float t = s - tpPick(TP_TS, ti) - (east ? tpPick(TP_SH, ti) : 0.0);
  bool bow = ti == 2 && t > 0.0, stern = ti == 0 && t < 0.0;
  float o = abs(t) - 28.500;
  float soft = (east ? 3.000 : ${k('soft')}) + w.x * 0.6;
  float open = smoothstep(-soft, soft, o);
  float gap = max(o, 0.0);
  float top = east ? 24.000 : 24.000;
  float climb = 1.0 - smoothstep(top - 3.000, top + 3.000 * 0.5 + w.y, around);
  // Light thrown up from below dies away as the skin turns toward the rim.
  climb *= exp(-max(around - (east ? 12.000 : 14.000), 0.0) / (east ? ${k('eastFall')} : ${k('fall')}));
  float form = mix(1.0, 0.35 + 0.9 * clamp(-N.z * 1.1 + 0.1, 0.0, 1.0), 0.600);

  vec3 washC = vec3(0.1936, 0.3448, 0.7240), stripC = vec3(0.5538, 0.7708, 1.1219), fillC = vec3(0.2248, 0.2129, 0.2759);
  float wash, fillK = ${k('fill')}, stripK = 1.100;
  float along = bow ? 1.000 * mix(1.0, 0.500, smoothstep(0.0, 60.0, gap)) : stern ? 0.800 : 1.0 + 0.300 * (smoothstep(0.0, 22.0, gap) - 0.5);
  // Each floodlight leaves its own pool.
  along *= 1.0 + 0.150 * (cos(s / 11.0 * 6.2832) * 0.5 + (lmN(vec2(s / 20.0, 2.0)) - 0.5));
  if (!east) {
    washC = mix(hfSat(washC, ${k('sat')}), vec3(0.13, 0.17, 1.25), ${k('cobalt')});
    stripC = mix(stripC, vec3(0.22, 0.5, 1.6), ${k('stripBlue')});
    fillC = mix(fillC, vec3(0.17, 0.20, 0.36), ${k('cool')});
    wash = ${k('span')} * (mix(1.0, 1.050, 1.0 - smoothstep(6.0, 17.0, around)) + 0.100 * hlBell((around - 17.5) / 3.0));
  } else {
    washC = mix(washC, vec3(0.42, 0.33, 0.50), 0.750);
    stripC = mix(stripC, vec3(0.75, 0.62, 1.15), 0.750);
    float hot = hlBell((around - 17.5) / 4.5) * (bow ? exp(-gap / 30.0) : hlBell((gap - 20.0) / 16.0));
    wash = ${k('eastSpan')} * mix(1.0, 1.050 * 0.85, 1.0 - smoothstep(4.0, 17.0, around)) * (1.0 + 0.500 * hot) * mix(1.25, 0.6, smoothstep(6.0, 18.0, around));
    fillK = ${k('eastFill')}; stripK = 1.300;
  }
  // Keep some of the baked unevenness inside the fitted layout.
  float tex = mix(1.0, clamp(L3.r / 1.5, 0.6, 1.3), 0.400);
  // Streaks fanning up from each floodlight.
  float fx = s / 4.5 + 0.3 * lmN(vec2(s / 30.0, 5.0));
  float streak = mix(1.0, 0.55 + 0.9 * hlBell((fract(fx) - 0.5) * 3.0) * (0.6 + 0.8 * lmH(vec2(floor(fx), 3.0))), ${k('streak')} * (1.0 - smoothstep(0.4, 1.2, w.x / 4.5)));
  float W = wash * along * climb * open * tex * streak + 0.300 * L3.r * (1.0 - open);
  float run = 1.0 - smoothstep(-7.0, -2.0, o);
  float line = (east ? hlBell((around - 15.800) / (0.900 * 1.6)) : hlBox(around, 15.800 - 0.900, 15.800 + 0.900, w.y + 0.5)) + 0.300 * exp(-max(around - 15.800, 0.0) / 2.5) * step(15.800 - 1.0, around);
  float G = mix(L3.g, line * run * 1.4, 0.500) * stripK;
  float nz = east ? 13.000 : 14.000;
  float B = max(L3.b, 0.9 * smoothstep(nz - 1.0, nz + 2.0, around)) * fillK * mix(1.0, 0.300, open * climb) * form;
  B *= mix(1.0, ${k('deep')}, smoothstep(16.0, 24.0, around));
  B *= mix(mix(0.300, 1.0, smoothstep(nz - 1.0 - w.y, nz + 1.0, around)), 1.0, open);
  // Lozenge bays of the real cladding, 4.6 m by 2.3 m.
  vec2 cs = vec2(4.6, 2.3), g = vec2(s, around) / cs, dg = vec2(g.x + g.y, g.x - g.y);
  float pw = max(w.x / cs.x, w.y / cs.y) * 1.2, pres = 1.0 - smoothstep(0.35, 1.0, pw);
  W *= 1.0 + ((lmH(floor(dg) * 1.7 + 3.0) - 0.5) * 0.3 - 0.35 * max(hlCov(dg.x, 0.0, 0.06, pw), hlCov(dg.y, 0.0, 0.06, pw)) + 0.07) * pres * 1.000;
  vec3 k = (washC * W + stripC * G + fillC * B) * ao * rel;
  // Lengthwise strakes on the flank.
  float sx = around / 2.4, sw = w.y / 2.4, sres = 1.0 - smoothstep(0.35, 1.0, sw);
  k *= 1.0 + ((0.5 - fract(sx)) * 0.35 - 0.4 * hlCov(sx, 0.0, 0.08, sw) + 0.06) * sres * 0.800 * smoothstep(14.0, 18.0, around);
  k *= mix(1.0, ${k('edgeK')}, smoothstep(22.5, 25.0, around));
  k *= 1.0 - 0.200 * hlBox(o, 2.0, 2.7, w.x + 0.2) * open;
  k += k * 0.3 * (0.6 * hbSheen.x + 1.5 * hbSheen.y * max(hbSheen.z, 0.0));
  if (s < 12.0) {
    // The transom turns away from the floodlights; its lower lip stays bright.
    float face = cap ? 1.0 : smoothstep(0.25, 0.6, -N.x);
    float h = clamp((A.z - 181.0) / 9.0, 0.0, 1.0);
    vec3 tr = (washC * wash * ${k('lip')} * mix(1.7, 0.45, smoothstep(0.1, 0.7, h)) + fillC * 0.7) * mix(1.0, ao * rel, 0.8);
    k = mix(k, tr, face);
  }
  return k;
}
// ---- Daylight on the hull ----
vec3 hdScene(vec3 c) {
  vec3 y = max(c - 0.004, 0.0) / 0.996;
  y = mix(y, 0.72 + 0.2 * (1.0 - exp(-(y - 0.72) / 0.2)), step(0.72, y));
  vec3 x = pow(y / (1.0 - y), vec3(0.641)) / 3.0;
#ifdef SR_LIT
  return x * (srBound ? 1.0 / max(srExposure, 0.5) : 0.8);
#else
  return x * 0.8;
#endif
}
vec3 hdHour(out vec3 sun, out float sunK) {
  sun = normalize(vec3(-0.7, 0.6, 0.3)); sunK = 1.0;
#ifdef SR_LIT
  if (srBound) {
    sun = srSunDir; sunK = (1.0 - 0.8 * clamp(srOvercast, 0.0, 1.0)) * smoothstep(0.0, 0.25, srSunDir.y);
    vec3 r = (srSkyColor + srHorizonColor) * srExposure / vec3(0.778, 0.925, 1.228);
    return mix(vec3(1.0), clamp(pow(max(r, vec3(0.01)), vec3(0.8)), 0.3, 1.3), 1.0 - smoothstep(0.3, 0.55, srSunDir.y));
  }
#endif
  return vec3(1.0);
}
// Half width and depth of the hull at s, smoothed from layout.ts.
vec2 hdSec(float s) {
  float hw = 19.25, dep = 11.3;
  if (s < 12.0) {
    float u = clamp(s / 12.0, 0.0, 1.0);
    hw = 11.5 + 7.75 * (1.0 - pow(1.0 - u, 4.0));
    dep = 3.0 + 8.3 * (1.0 - pow(1.0 - u, 3.2));
  } else if (s > 260.0) {
    float u = clamp((s - 260.0) / 81.0, 0.0, 1.0);
    hw = 19.25 * sqrt(max(1.0 - u * u * u, 0.02));
    float v = clamp((s - 285.0) / 56.0, 0.0, 1.0);
    dep = 11.3 - 10.3 * smoothstep(0.0, 1.0, v);
  }
  return vec2(hw, dep);
}
// Smooth normal of the ideal rounded hull, in arc coordinates (along, across, up).
vec3 hdNormal(vec3 A) {
  vec2 sc = hdSec(A.x);
  float d = A.y - 0.25, h = clamp((A.z - (190.8 - sc.y)) / sc.y, 0.0, 1.0);
  // Superellipse through the point: flat keel rolling up into the flank.
  float a = clamp(abs(d) / sc.x, 0.0, 1.0);
  float ang = mix(a * 0.25, 1.5708, smoothstep(0.0, 1.0, pow(h, 0.8)));
  vec3 n = vec3(0.0, sign(d) * sin(ang), -cos(ang));
  vec2 s0 = hdSec(A.x - 1.5), s1 = hdSec(A.x + 1.5);
  float rake = (s1.y - s0.y) / 3.0, flare = (s1.x - s0.x) / 3.0;
  n.x = -mix(rake, flare, h) * mix(1.0, 0.8, h);
  return normalize(n);
}
vec3 hdWorld(vec3 n) {
  vec2 o = normalize(vLmWorld.xz - vec2(369.7, -288.9));
  vec2 xz = vec2(o.y, -o.x) * n.x + o * n.y;
  return vec3(xz.x, n.z, xz.y);
}
// Silver cladding lit by sky, sun and light bounced up from the city.
vec3 hdLight(vec3 n, vec3 V, vec3 sun, float sunK, float ao, float bounce) {
  float up = n.y;
  float sky = mix(${k('dayLow')}, 0.360, smoothstep(-1.0, 0.05, up));
  // Fill from the sunny side keeps form in the shade.
  vec3 fill = normalize(vec3(sun.x, -0.25, sun.z));
  sky *= mix(1.0, 0.7 + 0.5 * (0.5 + 0.5 * dot(n, fill)), 1.200);
  float ndl = max(dot(n, sun), 0.0);
  vec3 amb = vec3(0.86, 0.95, 1.1) * sky * ao;
  vec3 bnc = vec3(1.04, 1.0, 0.96) * bounce * clamp(-up, 0.0, 1.0) * mix(0.6, 1.0, sunK);
  vec3 dir = vec3(1.08, 1.0, 0.9) * 0.800 * ndl * sunK;
  vec3 R = reflect(-V, n);
  float fr = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0);
  float env = mix(0.5, 1.6, smoothstep(-0.35, 0.15, R.y)) * (0.75 + 0.5 * max(dot(R, sun), 0.0));
  vec3 sheen = vec3(0.9, 0.97, 1.08) * 0.060 * env * (0.35 + 0.9 * fr) * ao;
  return amb + bnc + dir + sheen;
}
// Cladding bays crossed by two diagonals. x = seam coverage, y = per-panel variation.
vec2 hdPanels(vec2 P, float px, out vec2 tilt) {
  vec2 cs = vec2(4.6, 2.3) * ${k('dayCell')}, g = P / cs;
  vec2 dg = vec2(g.x + g.y, g.x - g.y);
  float pw = max(px / cs.y * 1.1, 0.004), res = 1.0 - smoothstep(0.3, 0.9, pw);
  vec2 id = floor(dg), f = fract(dg) - 0.5;
  float tri = step(0.0, f.x - f.y);
  float r1 = lmH(id * 1.7 + 3.0), r2 = lmH(id + 4.0), r3 = lmH(id + 9.0 + tri * 0.37);
  float seam = max(max(hlCov(dg.x, 0.0, 0.018, pw), hlCov(dg.y, 0.0, 0.018, pw)), hlCov(g.y, 0.0, 0.016, pw));
  tilt = ((vec2(r1, r2) - 0.5) * 0.14 + (tri - 0.5) * 0.05 + f * 0.05) * res * ${k('dayPanel')};
  return vec2(seam, (r3 - 0.5) * res);
}
vec3 hdHull(vec3 A, float px, vec3 V) {
  vec3 sun; float sunK; vec3 hour = hdHour(sun, sunK);
  vec3 n = hdNormal(A);
  vec2 sc = hdSec(A.x);
  float h = clamp((A.z - (190.8 - sc.y)) / sc.y, 0.0, 1.0);
  float dd = A.y - 0.25, drop = 190.8 - A.z;
  vec2 P = vec2(A.x, dd + sign(dd) * h * sc.y * 0.55);
  vec2 tilt; vec2 pn = hdPanels(P, px, tilt);
  vec3 T = normalize(cross(n, vec3(1.0, 0.0, 0.0)) + vec3(0.0, 1e-3, 0.0)), B = cross(T, n);
  vec3 nb = normalize(n + B * tilt.x + T * tilt.y);

  int ti = tpTower(A.x);
  float t = A.x - tpPick(TP_TS, ti) - tpPick(TP_SH, ti) * 0.5;
  float o = abs(t) - 28.0;
  float open = smoothstep(-6.0, 10.0, o);
  float under = 1.0 - smoothstep(0.05, 0.5, h);
  float ao = mix(1.0, mix(${k('dayAo')}, 1.0, open), under);
  float bounce = ${k('dayBounce')} * mix(0.45, 1.0, open) * (0.8 + 0.4 * lmN(vec2(A.x / 25.0, A.y / 15.0)));
  vec3 c = hdLight(hdWorld(nb), V, sun, sunK, ao, bounce);
  float macro = lmN(P * vec2(0.05, 0.12));
  c *= (1.0 + pn.y * 0.12 * ${k('dayPanel')}) * (0.95 + 0.1 * macro) * (1.0 - 0.450 * pn.x);
  // Paired movement joints at both ends of each bridge.
  if (A.x > 20.0 && o > -5.0) c *= 1.0 - 0.4 * max(hlBox(o, 1.5, 1.85, px), hlBox(o, 3.0, 3.35, px)) * min(${k('dayPanel')}, 1.0);
  vec3 flat_ = normalize(vec3(n.x, n.y, -0.05) + vec3(1e-3, 0.0, 0.0));
  if (A.x < 14.0) {
    // Raked, gently bowed transom closing the south end behind a crisp chine.
    float q = dd / 19.0;
    float e = A.x - (3.200 + 0.450 * drop) + 1.500 * q * q * q * q + max(drop - 8.0, 0.0) * 1.5;
    float inside = 1.0 - smoothstep(-px, px, e);
    vec2 tt; vec2 tp = hdPanels(vec2(dd + 100.0, drop * 1.1), px, tt);
    vec3 tn = normalize(vec3(-1.0, q * 0.9 + tt.x, -0.05 - 1.3 * smoothstep(1.0, 11.0, drop) + tt.y));
    vec3 tc = hdLight(hdWorld(tn), V, sun, sunK, 1.0, bounce * 0.5) * ${k('dayTransomK')} * mix(1.15, 0.75, smoothstep(1.5, 11.0, drop));
    tc *= (1.0 + tp.y * 0.12 * ${k('dayPanel')}) * (0.96 + 0.08 * macro) * (1.0 - 0.450 * tp.x);
    c = mix(c, tc, inside);
    c *= 1.0 - 0.4 * hlBox(e, -0.1, 0.25, px * 1.5);
    flat_ = normalize(mix(flat_, vec3(-1.0, q * 0.5, -0.05), inside));
  }
  // Parapet band under the rim with a dark reveal below it.
  float band = hlBox(drop, -2.0, 1.600, px);
  vec3 bc = hdLight(hdWorld(flat_), V, sun, sunK, 1.0, 0.0) * 1.12;
  bc *= 1.0 - 0.2 * hlCov((A.x + A.y) / 2.3, 0.0, 0.02, px / 2.3);
  c = mix(c, bc, band);
  c *= 1.0 - 0.45 * hlBox(drop, 1.600, 1.600 + 0.25, px);
  return c * hour * ${k('dayGain')};
}
`;

/** Replaces HULL_BAKE_LIT and leaves hbMine set where it shaded the fragment at night. */
export const HULL_FIT_LIT = /* glsl */`
if (bayKind == 3 && uLmNight > 0.2 && textureSize(uHb, 0).x > 1) {
    vec2 uv = vLmUv;
    vec2 hu = uv;
    float al = bayAlong();
    // Stern facets and end caps borrow the nearest hull.
    if (uv.x > 390.0) hu = vec2(5.0 + (uv.x - 400.0) * 0.6, uv.y);
    else if (abs(al - uv.x) > 6.0 || uv.x < 4.4) hu = vec2(al > 170.0 ? 334.0 : 6.0, 25.0 + uv.x * 1.6);
    float half_ = step(171.0, hu.x);
    vec2 hp_ = vec2(hu.x - 166.0 * half_, hu.y / 50.0);
    vec2 gx = clamp(lmDu1 / vec2(1.0, 50.0), vec2(-6.0, -0.1), vec2(6.0, 0.1)), gy = clamp(lmDu2 / vec2(1.0, 50.0), vec2(-6.0, -0.1), vec2(6.0, 0.1));
    vec3 nm = hbMap(hp_, 2.0 + half_, gx, gy);
    hbN = vec3(nm.xy * 2.0 - 1.0, 0.0);
    hbAO = nm.z; hbOn = 1.0;
    hbL = hbMap(hp_, half_, gx, gy); hbL *= hbL * 4.0;
    vec3 wn = normalize((vec4(normalize(lmN0 + (lmTg * hbN.x + lmBt * hbN.y) * 0.8000), 0.0) * viewMatrix).xyz);
    vec3 wv = normalize(cameraPosition - vLmWorld);
    vec3 rf = reflect(-wv, wn);
    float fr = pow(1.0 - clamp(dot(wn, wv), 0.0, 1.0), 3.0);
    float sidev = hp_.y < 0.5 ? 1.0 : -1.0;
    hbSheen = vec3(fr, smoothstep(0.3, -0.6, rf.y), dot(hbN.xy, vec2(0.5, 0.85 * sidev)));
  }
bool hbMine = false;
float hfH = vLmWorld.y - 4.0;
float hdOn = (1.0 - smoothstep(0.1, 0.6, uLmNight));
if (hdOn > 0.0 && hfH > 173.0 && hfH < 191.5 && (bayKind == 3 || bayKind == 22)) {
  vec3 hdW = fwidth(vLmWorld);
  float px = clamp(max(max(hdW.x, hdW.y), hdW.z), 0.01, 6.0);
  vec3 V = normalize(cameraPosition - vLmWorld);
  vec3 c = vec3(-1.0);
  if (bayKind == 3) c = hdHull(hlArc(vLmWorld), px, V);
  else if (bayKind == 22 && hfH < 183.0 && abs(t1.x - 3.0) < 0.01 && abs(t1.y - 1.5) < 0.01) {
    vec3 sun; float sunK; vec3 hour = hdHour(sun, sunK);
    c = hdLight(lmWorldN, V, sun, sunK, mix(1.0, 0.7, smoothstep(176.0, 180.0, hfH)), 0.0) * 0.750 * hour * ${k('dayGain')};
  }
  if (c.x >= 0.0) {
    float keep = 1.0 - hdOn;
    reflectedLight.directDiffuse *= keep; reflectedLight.indirectDiffuse *= keep;
    reflectedLight.directSpecular *= keep; reflectedLight.indirectSpecular *= keep;
    totalEmissiveRadiance = totalEmissiveRadiance * keep + hdScene(c) * hdOn;
  }
}
if (hfH > 171.5 && uTp[0].x > 0.5 && bayOn() > 0.0 && (vLmInfo.z < -199.0 || textureSize(uHb, 0).x > 1)) {
  vec3 A = hlArc(vLmWorld), N = hlN(vLmWorld, lmWorldN), V = hlN(vLmWorld, normalize(cameraPosition - vLmWorld));
  if (vLmInfo.z < -199.0) {
    hbMine = true;
    totalEmissiveRadiance = mix(baySum(), hfOut(hfCard(A)), bayOn());
  } else if (vLmInfo.z < -99.0) {
    hbMine = true; vec2 q = vLmUv;
    totalEmissiveRadiance = mix(baySum(), hlLamp(max(vLmColor.rgb, 0.02), vLmColor.a * mix(2.0 - (abs(q.x) + abs(q.y)), 3.0 * exp(-dot(q, q) * 5.0), 0.6) * HL_LAMPS * 0.8 * 1.000) / bayExp(), bayOn());
  } else if (bayKind == 3) {
    hbMine = true;
    totalEmissiveRadiance = mix(baySum(), bayScene(bayCap(hfHull(A, N, vLmUv, tpFw, V) + BAY_DARK * 0.6, 0.800, 0.800 + 0.4)), bayOn());
  } else if (bayKind == 22 && hfH > 173.0 && hfH < 188.0 && abs(t1.x - 3.0) < 0.01 && abs(t1.y - 1.5) < 0.01) {
    hbMine = true;
    totalEmissiveRadiance = mix(baySum(), hfOut(vec3(0.82, 0.86, 0.97) * 0.350), bayOn());
  } else if (bayKind == 21 && bayA.z < 0.5 && hfH < 177.0) {
    hbMine = true;
    totalEmissiveRadiance = mix(baySum(), tpShade(bayKind, vLmUv, t0, t1, lmWorldN) * TP_GAIN * 0.500 / bayExp(), bayOn());
  } else if (bayKind == 22 && hfH > 188.0) {
    hbMine = true;
    totalEmissiveRadiance = mix(baySum(), hlShade(bayKind, t0, t1, lmWorldN) * (hfH < 191.7 ? ${k('rim')} : 0.800) / bayExp(), bayOn());
  }
}
`;
