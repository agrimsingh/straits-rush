// Light response of The Sail's towers, drawn per pixel on the smooth skin from sail-fit.ts: coated glass with a
// sheen that follows the curve, fins and balcony recesses that shift with the view, and the towers' own window,
// terrace, crown and edge light after dusk.
export const SL_PARS = /* glsl */`
const vec4 uSlA = vec4(0.980, 1.000, 0.750, 1.000); // x gain, y form shading, z pane variation, w floor rhythm
const vec4 uSlB = vec4(1.100, 1.000, 0.600, 0.500); // x fin depth, y saturation, z hue split, w mirrored city
const vec4 uSlC = vec4(0.300, 1.300, 0.400, 1.080); // x occupancy, y window gain, z warmth, w body
const vec4 uSlD = vec4(1.350, 1.000, 1.100, 0.950); // x strip gain, y crown gain, z night detail, w window size
const vec4 uSlE = vec4(1.000, 0.600, 1.200, 1.000); // x height gradient, y highlight cap, z recess depth, w trim gain
const vec4 uSlF = vec4(0.800, 0.500, 1.800, 0.600); // x stacking, y far boost, z window cap, w terrace
const vec4 uSlG = vec4(1.000, 0.900, 1.000, 0.850); // x sheen, y west gain, z cp gain, w night saturation
const vec4 uSlH = vec4(-0.400, 0.000, 0.000, 0.000); // x clustering of lit rooms

vec3 slCol = vec3(0.0), slE = vec3(0.0);
float slOn = 0.0, slN = 0.0;
float slL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 slSat(vec3 c, float k) { return max(mix(vec3(slL(c)), c, k), 0.0); }
vec3 slNorm(vec3 c) { return c / max(slL(c), 1e-3); }
float slI(float x, float lo, float hi) { return floor(x) * (hi - lo) + clamp(fract(x) - lo, 0.0, hi - lo); }
float slCov(float x, float lo, float hi, float w) { w = max(w, 1e-3); return clamp((slI(x + w * 0.5, lo, hi) - slI(x - w * 0.5, lo, hi)) / w, 0.0, 1.0); }
float slIn(float x, float lo, float hi, float w) { w = max(w, 1e-3); return clamp((min(x + 0.5 * w, hi) - max(x - 0.5 * w, lo)) / w, 0.0, 1.0); }
// Display-linear colour to scene radiance.
vec3 slScene(vec3 c) {
  vec3 y = max(c, 0.0), lo = min(y, 0.8);
  vec3 s = pow(0.3334 * lo / (1.0 - 0.9927 * lo), vec3(0.6897)) * 1.08 + max(y - 0.8, 0.0) * 2.5;
#ifdef SR_LIT
  return s * (srBound ? 1.0 / max(srExposure, 0.5) : 0.6);
#else
  return s * 0.6;
#endif
}
vec3 slCap(vec3 c, float cap) {
  float pk = max(c.r, max(c.g, c.b)), k = cap * 0.6;
  return pk > k ? c * (k + (cap - k) * (1.0 - exp(-(pk - k) / (cap - k)))) / pk : c;
}
// Roof line of each tower along its axis.
float slTop(bool cp, float s) {
  if (cp) return s < 11.0 ? mix(215.0, 213.0, s / 11.0) : max(198.6, mix(206.0, 198.0, pow(clamp((s - 11.0) / 27.0, 0.0, 1.2), 1.3)));
  return s < 26.0 ? 245.0 - 16.5 * pow(max(s, 0.0) / 26.0, 0.9) : s < 58.0 ? 227.5 - 3.0 * pow((s - 26.0) / 32.0, 1.5) : 224.5 - 7.0 * min(1.05, (s - 58.0) / 13.0);
}

// Bay at station s. 0 east glass, 1 balcony, 2 finned glass, 3 piers, 4 end glass, 5 mast, 6 plain wall. b = limits, n = modules.
int slBay(int face, float s, float y, out vec2 b, out float n) {
  n = 1.0;
  if (face <= 1) {
    bool hi = y > 192.0;
    if (s < 23.3) { b = vec2(0.0, 23.3); return 0; }
    if (s < 26.4) { b = vec2(23.3, 26.4); return 1; }
    if (s < 27.6) { b = vec2(26.4, 27.6); return 5; }
    if (s < 30.7) { b = vec2(27.6, 30.7); return 1; }
    if (s < 45.0) { b = vec2(30.7, 45.0); n = 4.0; return hi ? 4 : 2; }
    if (s < 52.6) { b = vec2(45.0, 52.6); n = 2.0; return 1; }
    if (s < 66.0) { b = vec2(52.6, 66.0); n = 4.0; return hi ? 4 : 2; }
    b = vec2(66.0, 72.0); n = 2.0; return 4;
  }
  if (face == 2 || face == 3) {
    if (s < 6.0) { b = vec2(0.0, 6.0); return 0; }
    if (y > 185.6) { b = vec2(6.0, 40.0); n = 12.0; return 4; }
    if (s < 8.6) { b = vec2(6.0, 8.6); return 1; }
    if (s < 17.6) { b = vec2(8.6, 17.6); n = 3.0; return 3; }
    if (s < 20.2) { b = vec2(17.6, 20.2); return 1; }
    if (s < 29.2) { b = vec2(20.2, 29.2); n = 3.0; return 3; }
    if (s < 31.8) { b = vec2(29.2, 31.8); return 1; }
    b = vec2(31.8, 40.0); n = 3.0; return 3;
  }
  if (face == 4) { b = vec2(0.0, 20.0); return 0; }
  if (face == 5) { b = vec2(0.0, 18.0); n = 6.0; return 4; }
  b = vec2(0.0, 3200.0); n = 1000.0; return 3;
}

// Brightness of what the glass mirrors, around 1. az in radians, y height.
float slEnv(vec3 R, float y, float s) {
  float az = atan(R.x, -R.z);
  // Broad banks of brighter and dimmer sky.
  // Brightest sky over the bay to the north-east, dimmer toward the city and the far east.
  float sky = 1.0 + 0.08 * sin(az * 2.0 + 0.8) + 0.04 * sin(az * 5.1 + y * 0.012 + 1.0);
  float cl = lmN(vec2(az * 2.0 + s * 0.015, y * 0.012 + R.y * 2.0));
  sky *= 0.93 + 0.14 * cl;
  // Neighbouring towers mirrored low on the face, with soft edges.
  float u = az * 1.2 + s * 0.045 + y * 0.0015;
  float id = floor(u), fu = fract(u);
  float h1 = lmH(vec2(id, 3.7)), h2 = lmH(vec2(id, 8.1));
  float top = 40.0 + 90.0 * h1;
  float w0 = 0.2 + 0.2 * h2, w1 = w0 + 0.25 + 0.2 * h1;
  float m = smoothstep(w0 - 0.04, w0 + 0.04, fu) * (1.0 - smoothstep(w1 - 0.04, w1 + 0.04, fu)) * (1.0 - smoothstep(top - 4.0, top + 4.0, y)) * step(0.35, h2);
  float floors = 0.95 + 0.1 * sin(y * 1.5);
  return sky * mix(1.0, 0.75 * floors, m * uSlB.w);
}

// One room of curtain wall. Returns multipliers for vision glass and the lower pane.
vec2 slPane(vec2 id, float seed) {
  float row = id.y;
  float sh = floor(lmH(vec2(row, seed + 1.0)) * 3.0);
  float span = 1.0 + floor(lmH(vec2(row, seed + 2.0)) * 2.2);
  vec2 rid = vec2(floor((id.x + sh) / span), row) + seed;
  float r1 = lmH(rid), r2 = lmH(rid + 7.3), r3 = lmH(id + seed + 3.1);
  float fr = lmH(vec2(row, seed + 5.0));
  float cl = lmN(vec2(id.x * 0.3, row * 0.35) + seed);
  float v = r1 * 0.65 + r3 * 0.35 + (fr - 0.5) * 0.12 + (cl - 0.5) * 0.06;
  float vis = v > 0.7 ? 0.36 : v < 0.3 ? -0.3 : (v - 0.5) * 0.5;
  float low = (r2 - 0.5) * 0.6 + (fr - 0.5) * 0.2 + vis * 0.4;
  return vec2(vis, low);
}

// Light of one room after dusk.
vec3 slRoom(vec2 id, float seed, float occ) {
  float col = lmH(vec2(id.x, seed + 3.0));
  float len = 2.0 + floor(col * 3.0);
  float stk = lmH(vec2(id.x, floor((id.y + col * 7.0) / len)) + seed + 11.0);
  float sh = floor(lmH(vec2(id.y, seed)) * 3.0);
  vec2 fid = vec2(floor((id.x + sh) / 2.0), id.y) + seed * 1.7;
  float zone = lmN(vec2(id.x * 0.3, id.y * 0.18) + seed);
  float flr = lmH(vec2(id.y, seed + 19.0));
  float p = occ * mix(1.0, (0.4 + 1.2 * zone) * (0.5 + 1.0 * flr), uSlH.x + 1.0);
  float own = lmH(id + seed + 9.0);
  float pair = step(lmH(fid), p * 0.85) * step(0.2, own);
  float stack = step(stk, p * 0.5 * uSlF.x) * step(0.2, own);
  float one = step(lmH(id + seed + 21.0), p * 0.4);
  float on = max(max(pair, stack), one);
  float dim = step(lmH(id + seed + 27.0), occ * 0.5) * (1.0 - on);
  if (on + dim < 0.5) return vec3(0.0);
  float b = lmH(id + seed + 4.0);
  float t = pair > 0.5 ? lmH(fid + 6.0) : lmH(id + seed + 6.0);
  t = clamp(t - (uSlC.z - 0.5) * 0.8, 0.0, 1.0);
  vec3 tone = t < 0.3 ? mix(vec3(1.0, 0.70, 0.44), vec3(1.0, 0.80, 0.58), t / 0.3)
    : t < 0.85 ? mix(vec3(1.0, 0.86, 0.70), vec3(1.0, 0.95, 0.88), (t - 0.3) / 0.55) : vec3(0.88, 0.94, 1.0);
  float lvl = 0.5 + 1.0 * b * b;
  return slNorm(tone) * (on > 0.5 ? lvl : 0.1);
}
// Filtered light of the four rooms nearest g.
vec3 slRooms(vec2 g, vec2 w, float seed, float occ, vec4 box) {
  vec2 f = min(w, vec2(1.0)) * 0.85;
  vec2 i0 = floor(g - 0.5);
  float res = 1.0 - smoothstep(0.25, 0.7, max(w.x, w.y));
  vec3 e = vec3(0.0);
  for (int k = 0; k < 4; k++) {
    vec2 id = i0 + vec2(float(k & 1), float(k >> 1));
    vec3 r = slRoom(id, seed, occ);
    if (r.g <= 0.0) continue;
    float q = lmH(id + seed + 15.0), q2 = fract(q * 13.7), q3 = fract(q * 31.3);
    vec2 c = (box.xy + box.zw) * 0.5, hs = (box.zw - box.xy) * 0.5 * uSlD.w;
    // Curtains half drawn narrow some windows.
    float l = c.x - hs.x, rr = c.x + hs.x, bt = c.y - hs.y * (0.6 + 0.6 * q3), tp = c.y + hs.y * (0.8 + 0.3 * q2);
    if (q < 0.2) l += hs.x * 0.7; else if (q < 0.3) rr -= hs.x * 0.6;
    float m = slIn(g.x, id.x + l, id.x + rr, f.x) * slIn(g.y, id.y + bt, id.y + tp, f.y);
    if (m <= 0.0) continue;
    float pv = clamp((g.y - id.y - bt) / max(tp - bt, 1e-3), 0.0, 1.0);
    float shape = q2 < 0.45 ? 0.45 + 1.1 * pv : q2 < 0.7 ? 1.3 - 0.6 * pv : 1.0;
    shape *= 0.8 + 0.4 * step(c.x, g.x - id.x) * step(0.5, q3) + 0.2 * step(q3, 0.5);
    // Mullion splitting the room into two panes.
    shape *= 1.0 - 0.6 * slIn(g.x - id.x, c.x - 0.04, c.x + 0.04, f.x);
    e += r * m * mix(shape, 0.92, 1.0 - res);
  }
  return e;
}
`;

export const SL_CODE = /* glsl */`
// lmU0: kind, left edge of the face, edge light position (-1 none), edge light top.
int slK = int(lmU0.x + 0.5);
if (slK >= 6) {
  vec2 uv = vLmUv, fw = max(fwidth(uv), vec2(1e-3));
  float h = vLmWorld.y - 4.0;
  slN = smoothstep(0.35, 0.9, uLmNight);
  slOn = 1.0;
  float dist = distance(vLmWorld, cameraPosition);
  vec3 V = (vLmWorld - cameraPosition) / dist;
  vec3 N = lmWorldN;
  float far = smoothstep(330.0, 560.0, dist);
  vec3 L = normalize(vec3(-0.67, 0.62, 0.41));
#ifdef SR_LIT
  if (srBound) L = srSunDir;
#endif
  vec3 body = vec3(0.97, 0.98, 1.02) * 0.011 * uSlC.w * (1.0 + 0.8 * far);
  vec3 trimC = vec3(0.29, 0.335, 0.355) * uSlE.w;
  float key = smoothstep(-0.6, 0.8, dot(N, L));
  float grad = mix(1.0, mix(0.93, 1.05, smoothstep(10.0, 220.0, h)), uSlE.x);
  vec3 day = vec3(0.0), e = vec3(0.0);
  if (slK == 7) {
    float seg = 0.88 + 0.12 * slCov(h / 3.2, 0.08, 1.0, fw.y / 3.2);
    float up = N.y;
    day = trimC * seg * (up < -0.5 ? 0.45 : up > 0.5 ? 1.2 : 0.85 + 0.5 * key) * mix(1.0, grad, 0.6);
    e = body * vec3(1.08, 0.97, 0.92) * 2.4 * seg * (0.6 + 0.4 * uSlD.z);
    e += vec3(1.0, 0.82, 0.64) * 0.02 * exp(-max(h, 0.0) / 30.0);
  } else {
    float u0 = lmU0.y;
    int face = slK == 8 ? 6 : u0 < 10.0 ? 0 : u0 < 100.0 ? 1 : u0 < 170.0 ? 2 : u0 < 210.0 ? 3 : u0 < 240.0 ? 4 : 5;
    bool cp = face >= 2 && face <= 4;
    bool side = face <= 3;
    float s = face == 6 ? uv.x : uv.x - u0, y = uv.y;
    vec3 T = inverseTransformDirection(normalize(lmTg + 1e-7), viewMatrix);
    T = normalize(vec3(T.x, 0.0, T.z) + 1e-6);
    float ndv = max(-dot(V, N), 0.2);
    vec2 par = vec2(dot(V, T), V.y) / ndv;
    float seed = float(face) * 37.0 + 5.0;
    float fl = y / 3.2, wy = fw.y / 3.2, row = floor(fl), fy = fract(fl);
    float aa = 1.0 - smoothstep(0.4, 1.0, wy);
    float crown = cp ? 198.4 : 217.6;
    float top = side ? slTop(cp, s) : (cp ? 215.0 : 245.0);

    // Shading around the curved plan.
    float form = 1.0;
    // The sheen slides along the curve as the viewer moves round the tower.
    float slide = clamp(dot(V, vec3(-0.897, 0.0, -0.442)) / max(-dot(V, vec3(0.442, 0.0, -0.897)), 0.3), -1.0, 1.0);
    float sc = 13.0 - 10.0 * slide, sd = (s - sc) / 13.0;
    if (face <= 1) form = 0.95 + 0.2 * exp(-sd * sd) - 0.06 * smoothstep(35.0, 71.0, s);
    else if (face == 4) form = mix(1.15, 0.8, smoothstep(4.0, 16.0, s));
    else if (side) form = mix(1.1, 0.85, smoothstep(0.0, 38.0, s));
    form = mix(1.0, form * (0.95 + 0.3 * key), uSlA.y);
    if (face == 1 || face == 3) form *= 0.9;

    bool lattice = y > crown && (side ? s < (cp ? 11.0 : 25.5) : face == 4);
    if (lattice) {
      float cy = y - crown;
      float see = cp ? smoothstep(2.8, 3.6, cy) : smoothstep(6.0, 6.8, cy);
      vec2 gw = fw / 1.5;
      float bars = max(slCov(s / 2.0, 0.0, 0.3, gw.x * 0.75), slCov(cy / 3.2, 0.0, 0.3, fw.y / 3.2));
      bars = max(bars, max(slCov(cy / 6.4, 0.0, 0.1, fw.y / 6.4), slIn(y, top - 0.9, top + 5.0, fw.y)));
      vec2 bk = vec2(s, cy) + par * 6.0;
      float back = max(slCov((bk.x + bk.y) / 8.0, 0.0, 0.12, fw.x / 5.6), slCov((bk.x - bk.y) / 8.0, 0.0, 0.12, fw.x / 5.6));
      vec3 frame = vec3(0.13, 0.19, 0.25);
      vec3 thru = mix(vec3(0.36, 0.44, 0.52), frame * 1.2, back);
      vec3 under = vec3(0.15, 0.24, 0.30) * (0.85 + 0.3 * slCov(fl, 0.1, 0.4, wy));
      day = mix(mix(under, thru, see), frame, bars * mix(0.4, 1.0, see));
      // Lit panel of fins below the tip.
      float panel = face == 4 ? slIn(s, 6.0, 19.5, fw.x) : slIn(s, 0.5, cp ? 8.0 : 13.0, fw.x);
      panel *= slIn(cy, cp ? 4.0 : 7.0, 60.0, fw.y);
      float fin = slCov(s / 1.4, 0.15, 0.8, fw.x / 1.4);
      float rows = slCov(cy / 3.2, 0.1, 1.0, fw.y / 3.2);
      e = vec3(0.78, 0.9, 1.0) * panel * (0.5 + 0.5 * fin) * (0.7 + 0.3 * rows) * 0.6 * uSlD.y;
      e += body * (0.6 + 1.0 * bars);
    } else {
      vec2 b; float nm;
      int bay = slBay(face, s, y, b, nm);
      bool inCrown = y > crown && face != 6;
      if (inCrown) { bay = 4; b = vec2(cp ? 11.0 : 0.0, cp ? 40.0 : 72.0); nm = cp ? 9.0 : 24.0; }
      float bw = b.y - b.x, bu = s - b.x;
      bool west = face <= 1 && s > 27.0;
      float mw = bw / nm;

      // Glass colour of each part.
      vec3 eastC = vec3(0.136, 0.236, 0.300), westC = vec3(0.074, 0.142, 0.166), cpC = vec3(0.052, 0.115, 0.180), cpsC = vec3(0.120, 0.200, 0.230);
      vec3 midC = west ? vec3(0.080, 0.140, 0.172) : vec3(0.148, 0.238, 0.292);
      vec3 G = cp ? (bay == 0 ? cpC * uSlG.z : cpsC) : mix(midC, west ? westC : eastC, uSlB.z);
      if (west) G *= uSlG.y;
      if (face == 5 || face == 6) G = midC * 0.85;

      // Reflection.
      vec3 R = reflect(V, N);
      float env = slEnv(R, y, s);
      float fres = pow(1.0 - ndv, 3.0);
      float refl = mix(1.0, env, uSlG.x) * (1.0 + 0.15 * fres);

      // Pane grid.
      float pitch = bay == 0 ? 1.5 : mw / max(1.0, floor(mw / 1.7 + 0.5));
      float cx = bu / pitch, wx = fw.x / pitch;
      float ax = 1.0 - smoothstep(0.6, 1.6, wx);
      vec2 pid = vec2(floor(cx), row) + floor(b.x) * 3.0;
      // Filter across the nearest pane edge.
      float nb = fract(cx) < 0.5 ? -1.0 : 1.0;
      float edgeD = min(fract(cx), 1.0 - fract(cx));
      vec2 pv = slPane(pid, seed);
      if (edgeD < wx * 0.5) pv = mix(pv, slPane(pid + vec2(nb, 0.0), seed), 0.5 - edgeD / wx);
      pv *= uSlA.z * mix(0.3, 1.0, ax * aa) * mix(1.0, 0.75, far) * (inCrown ? 0.3 : 1.0);
      if (west && bay == 2) {
        float mr = lmH(vec2(floor(bu / mw) + b.x, row) + seed + 77.0);
        pv.y = (mr > 0.6 ? 0.4 : -0.15) * uSlA.z * mix(0.6, 1.0, aa);
        pv.x *= 0.7;
      }

      // Floor rhythm: slab line, frosted lower pane, transom, vision glass.
      float rh = uSlA.w * (cp && bay == 0 ? 1.2 : west ? 1.15 : 1.0);
      float slab = slCov(fl, 0.0, 0.1, wy);
      float lowP = slCov(fl, 0.1, 0.4, wy);
      float tran = slCov(fl, 0.4, 0.45, wy);
      float vis = slCov(fl, 0.45, 1.0, wy);
      float mull = slCov(cx, 0.0, 0.1, wx);
      float lowK = west ? 1.3 : cp ? 1.4 : 1.25;
      float visK = 1.0 - (lowK - 1.0) * 0.55 + 0.12;
      float g = slab * 0.6 + lowP * lowK * (1.0 + pv.y * (west ? 1.0 : 0.8)) + tran * 0.65 + vis * visK * (1.0 + pv.x);
      g = mix(1.0 + pv.x * 0.6, g, rh);
      g *= 1.0 - 0.35 * mull + 0.03;
      // Pale blinds read less saturated than open glass.
      vec3 Gc = mix(G, vec3(slL(G)), clamp(pv.x * vis, 0.0, 1.0) * 0.35);
      Gc = mix(Gc, Gc * vec3(0.97, 1.05, 1.0), lowP * (west ? 1.0 : 0.4));
      vec3 c = Gc * max(g, 0.1) * refl;
      // Occasional open awning catching the sky.
      if (bay == 0 && !cp) {
        float aw = step(0.975, lmH(pid + seed + 41.0)) * ax * aa;
        c = mix(c, G * 2.0 * refl, aw * slCov(fl, 0.75, 0.95, wy));
      }
      vec3 solidC = trimC * vec3(0.88, 0.95, 1.0);
      float detail = slab * 1.3 + lowP * 0.35 + tran * 0.8 + mull * 1.1; // frame seen at night
      float winK = 1.0, share = cp ? 0.85 : west ? 1.0 : 1.25;
      float roomW = bay == 0 ? (cp ? 3.4 : 3.0) : mw;
      vec4 box = vec4(0.1, 0.34, 0.9, 0.9);

      if (bay == 2) {
        // Paired slim fins: edge-on they nearly vanish, seen obliquely their flanks show.
        float fx = bu / mw + 0.5, wfx = fw.x / mw;
        float front = 0.4 / mw;
        float flank = min((0.1 + abs(par.x)) * 0.8 * uSlB.x / mw, 0.3);
        float f0 = 0.5 - front * 0.5, f1 = 0.5 + front * 0.5;
        float a0 = par.x > 0.0 ? f0 - flank : f0, a1 = par.x > 0.0 ? f1 : f1 + flank;
        float cov = slCov(fx, a0, a1, wfx);
        float gap = slCov(fx, 0.5 - front * 0.2, 0.5 + front * 0.2, wfx) * (1.0 - smoothstep(0.02, 0.1, flank));
        cov = max(cov - gap, 0.0);
        // Shade the fins throw on the glass beside them.
        float shd = max(slCov(fx, a0 - 0.12, a1 + 0.12, wfx) - cov, 0.0) * (0.4 + flank * 3.0);
        c *= 1.0 - 0.4 * min(shd, 1.0);
        vec3 fc = mix(G * 1.8, solidC, 0.7) * (0.8 + 0.25 * slCov(fl, 0.05, 1.0, wy)) * mix(0.8, 0.95, smoothstep(0.0, 1.0, abs(par.x)));
        c = mix(c, fc, cov * mix(0.6, 0.95, smoothstep(0.1, 0.5, abs(par.x))));
        c *= 1.0 - 0.25 * slCov(fx, -0.03, 0.03, wfx);
        detail = mix(detail * 0.8, 0.9, cov);
        winK = 1.0 - cov;
        box = vec4(0.12, 0.34, 0.88, 0.9);
      } else if (bay == 3) {
        float fx = bu / mw, wfx = fw.x / mw;
        float pier = slCov(fx, 0.0, 0.28, wfx);
        float sl2 = slCov(fl, 0.0, 0.25, wy);
        float cov = max(pier, sl2);
        float rev = slCov(fl, 0.82, 1.0, wy) + slCov(fx, 0.28, 0.4, wfx);
        float rr = mix(0.0, lmH(vec2(floor(fx), row) + seed) - 0.45, aa);
        c = mix(c * (0.8 + 0.8 * rr) * (1.0 - 0.4 * min(rev, 1.0)), solidC * 0.85, cov);
        detail = mix(0.15, 1.0, cov);
        winK = 1.0 - cov;
        box = vec4(0.34, 0.32, 0.94, 0.9);
      } else if (bay == 1) {
        // Recessed balconies with parallax.
        float fx = bu / mw, mu = fract(fx) * mw;
        vec2 o = clamp(par, -1.2, 1.2) * 1.4 * uSlE.z;
        float by = fy + o.y / 3.2;
        float soff = mix(clamp(o.y / 3.2, 0.0, 0.7), clamp((by - 0.98) / max(wy, 0.02), 0.0, 1.0), aa);
        float cheek = mix(clamp(abs(o.x) / mw, 0.0, 0.8), 1.0 - slIn(mu + o.x, 0.0, mw, fw.x), 1.0 - smoothstep(0.5, 1.5, fw.x));
        float rr = lmH(vec2(floor(fx) + b.x, row) + seed);
        vec3 rec = G * (0.18 + 0.25 * step(0.8, rr) * aa);
        rec = mix(rec, G * 0.4, soff);
        rec = mix(rec, G * 0.5, cheek * 0.8);
        float edge = slCov(fl, 0.0, 0.2, wy);
        float rail = slCov(fl, 0.2, 0.5, wy);
        float jamb = max(max(slIn(bu, -1.0, 0.25, fw.x), slIn(bu, bw - 0.25, bw + 1.0, fw.x)), nm > 1.5 ? slIn(bu, mw - 0.3, mw + 0.3, fw.x) : 0.0);
        float solid = max(edge, jamb);
        rec = mix(rec, G * 0.7 * refl, rail * 0.45);
        c = mix(rec, mix(G * 2.0, solidC, 0.9), solid);
        detail = mix(0.1 + 0.2 * rail, 1.1, solid);
        winK = (1.0 - solid) * 0.8;
        share = 0.9;
        box = vec4(0.2, 0.3, 0.8, 0.85);
      } else if (bay == 5) {
        c = solidC; detail = 1.4; winK = 0.0;
      } else if (bay == 4 && face <= 1 && s > 66.0 && !inCrown) {
        // Ledges every ten floors on the end strip.
        float lf = fl - 2.5;
        float led = slCov(lf / 10.0, 0.0, 0.03, wy / 10.0);
        float lsh = slCov(lf / 10.0, 0.96, 1.0, wy / 10.0);
        c = mix(c * (1.0 - 0.5 * lsh) * 0.92, solidC, led);
      }

      // Service floors.
      float dark = 0.0, terr = 0.0;
      if (face <= 1) {
        if (!west) dark = slIn(fl, 57.0, 58.0, wy) + 0.45 * slIn(fl, 22.0, 23.0, wy);
        else if (bay == 2) terr = slIn(fl, 44.0, 45.0, wy);
        if (west && bay != 1) dark = 0.6 * slIn(fl, 66.0, 67.0, wy);
      } else if (cp) {
        if (bay == 0) dark = slIn(fl, 55.0, 56.0, wy) + 0.6 * slIn(fl, 46.0, 47.0, wy) + 0.6 * slIn(fl, 25.0, 26.0, wy);
        terr = slIn(fl, 35.0, 36.0, wy);
      }
      c = mix(c, c * vec3(0.4, 0.48, 0.72), dark);
      float post = slCov(bu / 1.9, 0.0, 0.22, fw.x / 1.9);
      float vent = terr * slCov(fl, 0.2, 0.9, wy) * (1.0 - post);
      c = mix(c, G * 0.1, vent);

      // Occlusion beside the mast and under the crossbar.
      float occ = 1.0;
      if (face <= 1) {
        occ *= mix(0.75, 1.0, smoothstep(0.6, 2.5, abs(s - 27.0)));
        if (face == 0) occ *= 1.0 - 0.35 * slIn(s, 23.0, 42.0, fw.x) * slIn(y, 191.2, 193.2, fw.y);
      }
      day = c * form * grad * occ;

      if (slN > 0.0) {
        if (!inCrown && bay != 5) {
          vec2 gg = vec2(bu / roomW, fl) + vec2(floor(b.x) * 2.0, 0.0);
          vec2 w = vec2(fw.x / roomW, wy);
          vec3 r = slRooms(gg, w, seed, uSlC.x * share, box) * winK * (1.0 - min(dark * 1.5, 1.0)) * (1.0 - terr);
          // The sky terrace: a dense row of small lights.
          float tp2 = slCov(bu / 1.9, 0.0, 0.35, fw.x / 1.9);
          float tl = terr * slCov(fl, 0.3, 0.8, wy) * (1.0 - tp2) * (0.4 + 0.8 * lmH(vec2(floor(bu / 1.9), seed + b.x)));
          r += slNorm(vec3(1.0, 0.88, 0.74)) * tl * uSlF.w;
          r = slSat(r, uSlG.w) * uSlC.y * (1.0 + uSlF.y * far);
          e = slCap(r, uSlF.z * (1.0 + uSlF.y * far));
        }
        float vary = 0.75 + 0.5 * lmN(vec2(s * 0.12, y * 0.06) + seed);
        float tex = 0.4 + uSlD.z * (detail * 1.4 * vary + 0.4 * max(pv.x + 0.2, 0.0)) ;
        tex *= cp ? 0.9 : west ? 0.85 : 1.1;
        e += body * tex * (0.85 + 0.4 * smoothstep(40.0, 220.0, h)) * mix(1.0, form, 0.7);
        e += vec3(1.0, 0.82, 0.66) * 0.016 * exp(-max(h, 0.0) / 30.0) * tex;
      }
    }
    if (slN > 0.0 && lmU0.z > -0.5) {
      float d = abs(s - lmU0.z), sw = max(0.4, fw.x * 1.1);
      float on = step(3.0, h) * step(h, lmU0.w);
      e += (vec3(0.84, 0.9, 1.0) * slIn(d, -1.0, sw, fw.x) + vec3(0.45, 0.55, 1.0) * exp(-d / 1.2) * 0.02) * uSlD.x * on * (1.0 + 0.3 * far);
    }
  }
  slCol = slSat(day, uSlB.y) * uSlA.x * mix(1.0, 0.9, smoothstep(380.0, 650.0, dist));
  // Soft shoulder keeps bright panes from washing out.
  slCol = slCap(slCol, uSlE.y);
  slE = e;
  diffuseColor.rgb = vec3(0.5); metalnessFactor = 0.0; roughnessFactor = 0.9; lmOcc = 1.0;
  totalEmissiveRadiance = vec3(0.0);
}
`;

export const SL_LIT = /* glsl */`
if (slOn > 0.0) {
  float E = slL(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * 2.0 / lmDisplay();
  vec3 d = slCol * mix(1.0, clamp(0.55 + 0.6 * E, 0.5, 1.6), 0.2);
  vec3 o = slScene(1.2 * pow(max(d, 0.0), vec3(0.94))) * (1.0 - slN) + slE * lmDisplay() * slN * uLmGlow;
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  reflectedLight.indirectDiffuse = o;
}
`;
