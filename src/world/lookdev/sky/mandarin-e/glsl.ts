import { BAND, BAYS, DEPTH, FLOOR, FLOORS, PIER } from './plan';
import { ATLAS } from './textures';

const f = (n: number) => n.toFixed(4);
const g7 = (n: number) => n.toFixed(7);
const region = (r: readonly number[]) => `vec4(${g7(r[0] / ATLAS.W)}, ${g7(r[1] / ATLAS.H)}, ${g7(r[2] / ATLAS.W)}, ${g7(r[3] / ATLAS.H)})`;

export const VERT_PARS = /* glsl */ `
attribute vec2 mUv; attribute vec4 mK; attribute vec4 mC;
varying vec2 vMUv; flat varying vec4 vMK; varying vec4 vMC; varying vec3 vMW; varying vec3 vMN;
`;
export const VERT_MAIN = /* glsl */ `
vMUv = mUv; vMK = mK; vMC = mC; vMW = (modelMatrix * vec4(transformed, 1.0)).xyz; vMN = normal;
`;

export const FRAG_PARS = /* glsl */ `
uniform sampler2D mAtlas;
uniform vec4 mDay;    // glass reflectance, interior seen by day, recess depth scale, shade lift
uniform vec4 mDay2;   // reveal brightness, frame brightness, lettering brightness, sun on glass
uniform vec4 mNight;  // room light, frame light, sign light, warmth
uniform vec4 mNight2; // side lights, light on reveals, scene light kept, saturation
uniform vec4 mMisc;   // ground y, unused, halo, haze kept at night
uniform vec4 mMisc2;  // unused, dark glass level, green cladding light, stair light
uniform vec4 mG1;     // grid by day: footprint, band growth, pier scale, pier fade
uniform vec4 mG2;     // grid by night: footprint, pane inset, pane shift, transom
uniform vec4 mG3;     // curtains seen by day, room variation, room structure, lettering gain
uniform vec4 mG4;     // loggia wall, ledge, pier light at night, green gain
uniform vec4 mG5;     // east stair light, peak knee, crown light, green in sun
uniform vec4 mG6;     // by day: neutral glass, deeper recess, darker soffit, darker jambs
uniform vec4 mG7;     // by day: crisper piers, even pane, darker transom, greyer sky in the glass
uniform vec4 mG8;     // by day: less reflectance, less interior light, shade inside bays, spread of room tones
uniform vec4 mFar;    // frame gain and room gain at distance, band growth at night, frame in shade
varying vec2 vMUv; flat varying vec4 vMK; varying vec4 vMC; varying vec3 vMW; varying vec3 vMN;

const vec4 M_SIGN = ${region(ATLAS.sign)}, M_MARK = ${region(ATLAS.mark)}, M_IMP = ${region(ATLAS.imp)}, M_NOISE = ${region(ATLAS.noise)};
// One region of the atlas; lim caps the footprint in texels so that coarse mips stay inside it.
vec4 mAt(vec4 r, vec2 uv, vec2 dx, vec2 dy, float lim) {
  dx *= r.zw; dy *= r.zw;
  vec2 k = vec2(${f(ATLAS.W)}, ${f(ATLAS.H)});
  float m = max(length(dx * k), length(dy * k)) / lim;
  if (m > 1.0) { dx /= m; dy /= m; }
  return textureGrad(mAtlas, r.xy + uv * r.zw, dx, dy);
}
vec4 mNz(vec2 uv, vec2 dx, vec2 dy) {
  vec2 t = abs(fract(uv * 0.5) * 2.0 - 1.0);
  return mAt(M_NOISE, 0.04 + t * 0.92, dx, dy, 6.0);
}

float mH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 mH3(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
float mLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float mBox(float x, float a, float b, float w) { return clamp((min(x + w, b) - max(x - w, a)) / (2.0 * w), 0.0, 1.0); }
float mOv(vec2 lo, vec2 hi, vec2 a, vec2 b) { vec2 o = max(min(hi, b) - max(lo, a), 0.0); return o.x * o.y; }
float mCum(float x, float a, float b) { return floor(x) * (b - a) + clamp(fract(x), a, b) - a; }
// Exact coverage of [a, b] in every unit cell over a footprint of full width w.
float mInt(float x, float a, float b, float w) { w = max(w, 1e-3); return clamp((mCum(x + 0.5 * w, a, b) - mCum(x - 0.5 * w, a, b)) / w, 0.0, 1.0); }
vec4 mCell(vec2 c) { return texelFetch(mAtlas, ivec2(${ATLAS.cells[0]}, ${ATLAS.cells[1]}) + ivec2(clamp(c, vec2(0.0), vec2(31.0))), 0); }
vec3 mTemp(float t) {
  t = clamp(mNight.w + (t - 0.5) * 0.4, 0.0, 1.0);
  vec3 c = mix(vec3(1.0, 0.96, 0.9), vec3(1.14, 0.86, 0.48), t);
  return max(mix(vec3(mLum(c)), c, mNight2.w), 0.0);
}

struct MOut { vec3 alb; float rough; float ao; float sun; vec3 emit; float glass; vec3 f0; vec2 tilt; float gvis; float lift; };

// Hotel room behind the glass. p entry in metres, d ray (+z inward), S size. Returns radiance before tint.
vec3 mRoom(vec2 p, vec3 d, vec3 S, float seed, float px) {
  vec3 o = vec3(clamp(p, vec2(0.01), S.xy - 0.01), 0.0);
  vec3 inv = 1.0 / ((step(0.0, d) * 2.0 - 1.0) * max(abs(d), vec3(1e-4)));
  vec3 tb = (step(0.0, d) * S - o) * inv;
  float t = max(min(min(tb.x, tb.y), tb.z), 0.0);
  vec3 h = o + d * t;
  float side = seed > 0.5 ? h.x : S.x - h.x;
  vec3 c;
  if (t == tb.y) {
    if (d.y > 0.0) {
      // ceiling with one long cove light running into the room
      float e = abs(side - 1.1);
      c = vec3(1.0, 0.97, 0.92) * (0.9 + 0.3 * exp(-e * 1.2)) + vec3(1.0, 1.05, 1.2) * 1.6 * (1.0 - smoothstep(0.08, 0.2 + px, e)) * step(0.4, h.z);
    } else c = vec3(0.4, 0.36, 0.32);
  } else if (t == tb.z) {
    c = vec3(0.9, 0.86, 0.8) * (0.6 + 0.5 * h.y / S.y);
    if (abs(side - S.x * 0.7) < 0.5 && h.y < 2.1) c = vec3(0.4, 0.36, 0.32);
  } else {
    c = vec3(0.95, 0.92, 0.86) * (0.65 + 0.5 * h.y / S.y);
    if (side < 0.1) c *= 1.1 + 0.4 * smoothstep(1.2, S.y, h.y);
    else if (h.y < 1.1 && abs(h.z - 3.2) < 1.1) c = vec3(0.5, 0.46, 0.42);
  }
  // furniture a little way in
  float zf = 1.6 + seed * 1.4;
  if (zf < h.z) {
    vec2 q = o.xy + d.xy * (zf / max(d.z, 1e-3));
    float u = seed > 0.5 ? q.x : S.x - q.x;
    if (q.y < 0.75 && u > 1.2 && u < 3.0) c = vec3(0.45, 0.42, 0.38);
  }
  return c * (1.15 - 0.35 * h.z / S.z);
}

vec3 mEnv(vec3 d, float r) {
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
  return textureLod(envMap, envMapRotation * d, roughnessToMip(r)).rgb * envMapIntensity;
#else
  return srSkyColor * (1.0 + 0.5 * (1.0 - max(d.y, 0.0)));
#endif
}

// Towers around the hotel as seen in its glass. Returns cover and a tone per tower.
vec2 mSkyline(vec3 P, vec3 R) {
  float az = atan(R.x, -R.z), el = R.y / max(length(R.xz), 0.05);
  float az2 = az < 0.0 ? az + 6.2832 : az;
  // shift the bearing with position so that reflections slide across the facade
  float a = az2 + dot(P.xz, vec2(0.7, 0.7)) * 0.0012;
  float cw = floor(a * 26.0), cf = fract(a * 26.0);
  vec3 r = mH3(vec2(cw, 3.0));
  float hmax = 40.0;
  hmax = mix(hmax, 230.0, step(3.4, az2) * step(az2, 4.6));          // downtown
  hmax = mix(hmax, 200.0, step(abs(az - 2.95), 0.25));                // across the bay
  hmax = mix(hmax, 160.0, 1.0 - step(0.9, az2) * step(az2, 5.2));     // behind
  hmax = mix(hmax, 140.0, step(abs(az - 1.5), 0.25));
  float dist = mix(700.0, 250.0, max(step(abs(az - 1.5), 0.25), 1.0 - step(0.9, az2) * step(az2, 5.2)));
  float top = (hmax * (0.35 + 0.65 * r.x) - P.y) / dist;
  float cov = (1.0 - smoothstep(top - 0.006, top + 0.006, el)) * step(abs(cf - 0.5), 0.25 + 0.2 * r.y) * step(0.25, r.z);
  float low = 1.0 - smoothstep(-0.006, 0.006, el - (18.0 - P.y) / 150.0);
  return vec2(max(cov, low), cov > low ? r.y : 0.2);
}
`;

export const FRAG_MAIN = /* glsl */ `
MOut mo;
mo.alb = vMC.rgb; mo.rough = 0.75; mo.ao = vMC.a; mo.sun = 1.0; mo.emit = vec3(0.0); mo.glass = 0.0; mo.f0 = vec3(0.1); mo.tilt = vec2(0.0); mo.gvis = 1.0; mo.lift = 0.0;
vec3 mN = normalize(vMN);
vec3 mT = abs(mN.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(mN.z, 0.0, -mN.x));
vec3 mToE = cameraPosition - vMW; float mDist = length(mToE); vec3 mV = mToE / mDist;
float mOn = smoothstep(0.15, 0.7, srNight);
float mEx = 1.0 / max(srExposure, 1.0);
{
  int kind = int(vMK.x + 0.5);
  vec2 uv = vMUv, dx = dFdx(uv), dy = dFdy(uv);
  vec2 px = max(vec2(length(vec2(dx.x, dy.x)), length(vec2(dx.y, dy.y))), vec2(1e-4));
  float fw = max(px.x, px.y);
  float hag = vMW.y - mMisc.x;
  vec3 L = srLightDir;
  vec3 lt = vec3(dot(L, mT), L.y, dot(L, mN));
  // ray into the wall, per metre of depth
  float vn = max(dot(mV, mN), 0.2);
  vec2 sl = -vec2(dot(mV, mT), mV.y) / vn;
  vec3 rd = normalize(vec3(sl, 1.0));
  vec2 wp = abs(mN.y) > 0.7 ? vMW.xz : vec2(dot(vMW, mT), vMW.y);
  vec3 wx = dFdx(vMW), wy = dFdy(vMW);
  vec2 gx = abs(mN.y) > 0.7 ? wx.xz : vec2(dot(wx, mT), wx.y), gy = abs(mN.y) > 0.7 ? wy.xz : vec2(dot(wy, mT), wy.y);
  vec4 n1 = mNz(wp / 37.0, gx / 37.0, gy / 37.0);
  vec4 n2 = mNz(wp / vec2(6.0, 14.0), gx / vec2(6.0, 14.0), gy / vec2(6.0, 14.0));
  float wear = 0.95 + 0.1 * n1.r - 0.06 * smoothstep(0.55, 0.9, n2.g) * n1.b;
  float night = mOn * mEx;
  // From race distance a storey spans a few pixels; lift the frame there so that the grid keeps reading.
  float away = smoothstep(150.0, 320.0, mDist);
  // city glow on pale walls after dark, a little stronger low down
  float glow = mNight.y * night * mix(1.0, mFar.x, away) * (0.85 + 0.3 * exp(-max(hag - 20.0, 0.0) / 25.0)) * (0.92 + 0.16 * n1.b);
  vec3 glowC = mix(vec3(0.96, 1.0, 1.05), vec3(1.04, 1.0, 0.94), exp(-max(hag - 20.0, 0.0) / 22.0));
  float up = mN.y > 0.7 ? 0.5 : mN.y < -0.7 ? 0.45 : 1.0;
  vec3 white = vec3(0.76, 0.74, 0.7);
  vec3 frameW = white * mDay2.y;

  if (kind == 2 || kind == 3 || kind == 8) {
    // Egg-crate: slab edges and piers in front of recessed glazing. Every term is the exact overlap of the
    // pixel footprint with the rectangles of the rooms under it, so the grid stays steady at any distance.
    bool grid = kind == 2, bay = kind == 3, pod = kind == 8;
    vec2 C = vec2(vMK.y, ${f(FLOOR)});
    float D = ${f(DEPTH)} * mDay.z;
    // By day the grid reads as thick slab edges over thin piers and recessed bays.
    float dk = grid ? 1.0 - mOn : 0.0;
    D *= 1.0 + mG6.y * dk;
    vec2 q = uv;
    float b0 = ${f(BAND)} + mFar.z * away * mOn + mG1.y * (1.0 - mOn), b1 = 1.0;
    float x0 = ${f(PIER)} * mix(mG1.z, 1.0 + 0.5 * away, mOn) / C.x;
    vec2 lim = vec2(${f(BAYS)}, ${f(FLOORS)});
    if (bay) { D = 2.4; x0 = 0.07; lim.x = 1.0; }
    if (pod) { C.y = 4.4; q = vec2(uv.x - vMK.w, uv.y - 0.4); D = 0.5; b0 = 0.36; b1 = 1.0; x0 = 0.3 / C.x; lim = vec2(13.0, 2.0); }
    vec2 g = q / C;
    vec2 fc = px / C;
    vec2 ext = clamp(fc * mix(mG1.x, mG2.x, mOn) * vec2(1.0 - mG7.x * dk, 1.0), vec2(0.004), vec2(1.9));
    float inv = 1.0 / (ext.x * ext.y);
    vec2 lo = g - 0.5 * ext, hi = g + 0.5 * ext;
    vec2 sh = sl * D / C;
    float nl = max(lt.z, 0.08);
    vec2 lsl = lt.xy / nl * D / C;
    float sunOn = step(0.02, lt.z);
    vec3 frameA = frameW * wear * mix(1.0, mFar.w, 1.0 - smoothstep(0.0, 0.3, lt.z));
    vec3 frameE = white * glowC * glow;
    float detail = 1.0 - smoothstep(0.12, 0.3, max(fc.x, fc.y));
    float near = 1.0 - smoothstep(0.05, 0.16, fw);
    // Thin piers soften before they break up.
    if (grid) x0 *= 1.0 - mG1.w * smoothstep(0.16, 0.4, fc.x) * (1.0 - mOn);
    vec2 o0 = vec2(x0, b0), o1 = vec2(1.0 - x0, b1);
    // Seen from above the top of each slab shows; seen from below, its soffit.
    vec2 shc = grid ? clamp(sh, vec2(-0.2), vec2(0.2)) : sh;
    vec2 k0 = max(o0, o0 - shc), k1 = min(o1, o1 - shc);
    k1 = max(k1, k0);
    vec2 ks = max(k1 - k0, vec2(1e-3));
    // Part of the back plane in sunlight.
    vec2 s0 = max(k0, o0 - shc - lsl), s1 = min(k1, o1 - shc - lsl);

    float cv = 0.0, bk = 0.0, rvTop = 0.0, sunB = 0.0, gl = 0.0;
    vec3 inA = vec3(0.0), inE = vec3(0.0), spill = vec3(0.0), f0a = vec3(0.0);
    vec2 tilt = vec2(0.0);
    vec2 c0 = floor(lo);
    int nx = int(min(floor(hi.x) - c0.x, 2.0)) + 1, ny = int(min(floor(hi.y) - c0.y, 2.0)) + 1;
    float gainN = mNight.x * mix(1.0, mFar.y, away) * night;
    for (int j = 0; j < 3; j++) {
      if (j >= ny) break;
      for (int i = 0; i < 3; i++) {
        if (i >= nx) break;
        vec2 si = c0 + vec2(float(i), float(j));
        if (si.x < 0.0 || si.y < 0.0 || si.x >= lim.x || si.y >= lim.y) continue;
        vec2 a = lo - si, b = hi - si;
        float w = mOv(a, b, o0, o1) * inv;
        vec4 S = bay ? vec4(0.0, 0.5, 0.0, 0.5) : mCell(vec2(si.x + vMK.z * 16.0, si.y + (pod ? 20.0 : 0.0)));
        vec3 temp = mTemp(S.g);
        if (w <= 0.0) { spill += temp * S.r * mOv(a, b, vec2(0.0), vec2(1.0)) * inv; continue; }
        float wb = mOv(a, b, k0, k1) * inv;
        spill += temp * S.r * max(mOv(a, b, vec2(0.0), vec2(1.0)) * inv - w, 0.0);
        cv += w; bk += wb;
        // horizontal reveal: ledge below or soffit above
        rvTop += (sh.y < 0.0 ? mOv(a, b, o0, vec2(o1.x, k0.y)) : mOv(a, b, vec2(o0.x, k1.y), o1)) * inv;
        if (wb <= 0.0) continue;
        sunB += mOv(a, b, s0, max(s1, s0)) * inv;
        vec2 m = (clamp(0.5 * (max(a, k0) + min(b, k1)), k0, k1) - k0) / ks;

        if (bay) {
          // open loggia: pale back wall with one narrow window
          float win = mOv(a, b, k0 + ks * vec2(0.38, 0.0), k0 + ks * vec2(0.62, 0.78)) * inv;
          float occ = mix(0.85, mix(1.0, 0.6, m.y), detail);
          inA += frameA * mG4.x * occ * (wb - win) + vec3(0.03, 0.035, 0.04) * win;
          inE += frameE * 0.62 * (wb - win) + vec3(0.01) * win * night;
          gl += win; f0a += vec3(0.06, 0.08, 0.1) * win;
          continue;
        }

        // One wide pane between two narrow lights, under a dark transom.
        float flip = S.a > 0.5 ? 1.0 : -1.0;
        float r1 = fract(S.a * 7.31), r2 = fract(S.a * 13.7 + S.g);
        float ins = pod ? 0.03 : mG2.y * (0.75 + 0.5 * r1) + S.b * 0.12;
        float off = pod ? 0.0 : (r2 - 0.5) * mG2.z;
        float top = pod ? 0.92 : 1.0 - mG2.w;
        vec2 p0 = k0 + ks * vec2(clamp(ins + off, 0.04, 0.45), 0.02), p1 = k0 + ks * vec2(clamp(1.0 - ins + off, 0.55, 0.96), top);
        float wp = mOv(a, b, p0, p1) * inv;
        float ws = max(mOv(a, b, k0, vec2(k1.x, p1.y)) * inv - wp, 0.0);
        float wt = max(wb - wp - ws, 0.0);
        // brighter band under the ceiling
        float wc = mOv(a, b, vec2(p0.x, mix(p0.y, p1.y, 0.62)), p1) * inv;
        vec2 pm = clamp((0.5 * (max(a, p0) + min(b, p1)) - p0) / max(p1 - p0, vec2(1e-3)), 0.0, 1.0);
        float u = flip > 0.0 ? pm.x : 1.0 - pm.x;
        vec2 pe = ext / max(p1 - p0, vec2(1e-3));
        // diagonal cove light running into the room
        float cove = mBox(u - 0.15 - pm.y * 0.6, -0.05, 0.05, max(pe.x * 0.6, 0.02)) * detail;

        // daylight inside
        float cur = S.b;
        float dayK = 1.0 - mOn, seeK = mDay.y * (1.0 - mG8.y * dayK), glK = mDay.x * (1.0 - mG8.x * dayK);
        vec3 dark = vec3(0.016, 0.024, 0.03) * seeK;
        vec3 sheer = vec3(0.2, 0.24, 0.25) * seeK * (0.7 + 0.6 * r2);
        float neu = mG6.x * dayK;
        dark = mix(dark, vec3(mLum(dark)), neu); sheer = mix(sheer, vec3(mLum(sheer)), neu);
        float ck = pod ? (si.y > 0.5 ? 0.3 + 0.3 * r1 : 0.1 * r1) : smoothstep(0.1, 0.6, cur) * mG3.x;
        float vary = mix(0.0, (r1 - 0.5), mG3.y);
        vec3 h3 = mH3(si + vec2(vMK.z * 17.0 + 5.0, 11.0));
        float rk = mG8.w * dk;
        // by day: a spread of room tones, with a few drawn curtains
        ck = mix(ck, h3.x < 0.7 ? 0.12 * h3.x : h3.x < 0.92 ? 0.3 : 0.6, rk);
        vary = mix(vary, h3.y - 0.5, rk);
        // shade under the slab above, open light toward the sill
        float gk = mG8.z * dk;
        float mid = mix(k0.y, k1.y, 0.5);
        float wlo = mOv(a, b, k0, vec2(k1.x, mid)) * inv;
        float lowF = clamp(wlo / max(wb, 1e-5), 0.0, 1.0);
        float grad = mix(1.0, mix(0.45, 1.55, lowF), gk);
        vec3 hue = mix(vec3(1.0), mix(vec3(0.92, 1.04, 1.0), vec3(1.08, 1.0, 0.9), h3.z), rk);
        vec3 pa = mix(dark * (1.0 + vary), sheer, ck) * grad * hue;
        vec3 sa = mix(dark * 0.8, sheer * 0.7, ck * 0.6) * grad * hue;
        sa = mix(sa, pa, mG7.y * dk);
        inA += pa * wp + sa * ws + dark * 0.6 * wt;
        float gw = (wp * (1.0 - 0.5 * ck) + ws * mix(0.8, 1.0 - 0.5 * ck, mG7.y * dk) + wt * 0.3 * (1.0 - mG7.z * dk));
        gl += gw;
        vec3 f0c = vec3(0.065, 0.1, 0.125) * glK;
        f0c = mix(f0c, vec3(mLum(f0c)) * vec3(1.0, 1.0, 0.97), neu);
        f0a += f0c * hue * grad * (1.0 + vary * 1.5) * gw;
        tilt += (vec2(r1, r2) - 0.5) * 0.05 * gw * detail;

        if (mOn > 0.0) {
          float lit = S.r;
          vec3 em = vec3(0.0);
          if (pod) {
            em = temp * lit * (wp * (si.y > 0.5 ? 0.55 : 0.5) + wc * 0.15);
          } else if (lit > 0.33) {
            // one side of the room falls off, as where a curtain is half drawn
            float wl = mOv(a, b, flip > 0.0 ? p0 : vec2(mix(p0.x, p1.x, 0.65), p0.y), flip > 0.0 ? vec2(mix(p0.x, p1.x, 0.35), p1.y) : p1) * inv;
            float body = wp * (0.8 + 0.45 * cove * mG3.z) + (wc * 0.4 - wl * (0.08 + 0.2 * r2)) * mG3.z;
            if (near > 0.0) {
              vec2 O = ks * C;
              vec3 room = mRoom(vec2(m * O + vec2(0.15, 0.25)), rd, vec3(O.x + 0.3, O.y + 0.35, 6.0), S.a, fw);
              body = mix(body, wp * mLum(room), near);
            }
            em = temp * lit * (body + ws * mNight2.x * (0.6 + 0.8 * r2) + wt * 0.06);
          } else if (lit > 0.04) {
            // a dim room: one line of light or a lamp behind the curtain
            em = temp * lit * 1.3 * (wp * 0.45 + wc * 0.6 + wp * cove * 0.8);
          } else {
            // unlit rooms: a few show a pale curtain
            float d = step(0.8, r2) * (0.6 + r1);
            em = vec3(0.85, 0.97, 1.08) * mMisc2.y * (wp * (0.35 + 2.2 * d) + ws * 0.25);
          }
          inE += em;
        }
      }
    }
    float fr0 = max(1.0 - cv, 0.0), rv = max(cv - bk, 0.0), rvS = max(rv - rvTop, 0.0);
    bool below = sh.y > 0.0;
    // reveals
    vec3 ledgeA = bay ? frameA * (below ? 0.4 : 0.9) : below ? white * mDay2.x * 0.45 * (1.0 - mG6.z * dk) : frameA * mG4.y;
    vec3 sideA = bay ? frameA * 0.62 : white * mDay2.x * (1.0 - mG6.w * dk);
    float ledgeSun = below ? 0.0 : 1.0;
    float sideSun = bay ? 0.5 : 0.25;
    vec3 alb = frameA * fr0 + ledgeA * rvTop + sideA * rvS + inA;
    float sunW = fr0 * mLum(frameA) + rvTop * ledgeSun * mLum(ledgeA) + rvS * sideSun * mLum(sideA);
    float inL = mLum(inA);
    sunW += inL * (bay ? 0.8 : mDay2.w * mix(1.0, 0.375, 1.0 - mOn)) * clamp(sunB / max(bk, 1e-4), 0.0, 1.0);
    // piers catch less light than slab edges after dark
    float bandC = mInt(g.y, 0.0, b0, ext.y);
    if (pod) bandC = fr0;
    vec3 fE = frameE * (min(bandC, fr0) + max(fr0 - bandC, 0.0) * mG4.z);
    vec3 rE = bay ? frameE * rv * 0.7 : frameE * rv * 0.12;
    vec3 emit = fE + rE + (inE + spill * mNight2.y) * gainN;
    if (bay) emit = fE + rE + inE;
    float ao = vMC.a * (fr0 + rv * 0.75 + bk * (bay ? 0.85 : 0.8));
    float glass = gl * 0.9;
    float sun = min(sunW / max(mLum(alb), 1e-3), 1.0);
    if (grid) {
      // Beyond about one and a half storeys a pixel, the prefiltered impostor takes over.
      float vfar = smoothstep(1.2, 1.8, max(fc.x, fc.y));
      if (vfar > 0.0) {
        vec2 sc = 1.0 / vec2(${f(BAYS * 2)}, ${f(FLOORS)});
        vec2 iu = (clamp(g, vec2(0.02), lim - 0.02) + vec2(vMK.z * ${f(BAYS)}, 0.0)) * sc;
        vec4 im = mAt(M_IMP, iu, dx / C * sc, dy / C * sc, 32.0);
        float op = 1.0 - im.r;
        vec3 imA = vec3(0.04, 0.05, 0.06) * mDay.y * (1.0 - mG8.y * (1.0 - mOn)); imA = mix(imA, vec3(mLum(imA)), mG6.x * (1.0 - mOn));
        alb = mix(alb, frameA * im.r + imA * op, vfar);
        emit = mix(emit, frameE * im.r + mTemp(0.5) * im.g * 1.275 * 0.8 * gainN, vfar);
        sun = mix(sun, 0.9, vfar); glass = mix(glass, im.a * 0.8, vfar);
        vec3 imF = vec3(0.07, 0.1, 0.12) * mDay.x * (1.0 - mG8.x * (1.0 - mOn)); imF = mix(imF, vec3(mLum(imF)), mG6.x * (1.0 - mOn));
        f0a = mix(f0a, imF * max(gl, 1e-3), vfar);
      }
    }
    if (pod) {
      // row of shallow vents in the broad band under the rooms
      float vent = mBox(uv.y, 10.3, 11.1, px.y * 0.5) * mInt(g.x, 0.08, 0.92, ext.x) * step(0.0, g.x) * step(g.x, 13.0);
      alb *= 1.0 - 0.35 * vent; emit *= 1.0 - 0.5 * vent; sun *= 1.0 - 0.5 * vent;
    }
    mo.alb = alb; mo.emit = emit; mo.ao = ao; mo.sun = mix(1.0, sun, sunOn);
    mo.glass = glass; mo.f0 = f0a / max(gl, 1e-4); mo.tilt = tilt / max(gl, 1e-4);
    mo.gvis = 0.85;
  } else if (kind == 1 || kind == 6 || kind == 7) {
    // green cladding in tall panels
    vec2 pg = wp / vec2(1.5, 3.3);
    vec2 pj = abs(fract(pg) - 0.5) * vec2(1.5, 3.3);
    float joint = max(mBox(0.75 - pj.x, -1.0, 0.015, fw * 0.6), mBox(1.65 - pj.y, -1.0, 0.015, fw * 0.6));
    float pv = (mH(floor(pg)) - 0.5) * 0.06 * (1.0 - smoothstep(0.3, 1.0, fw));
    float lit1 = smoothstep(0.0, 0.4, lt.z) * (1.0 - mOn);
    mo.alb *= wear * (1.0 + pv) * (1.0 - 0.3 * joint) * mG4.w * mix(1.0, mG5.w, lit1);
    mo.rough = 0.55 + 0.1 * n1.b;
    mo.emit = mo.alb / mG4.w * glowC * glow * mMisc2.z * up * (kind == 6 ? mG5.z : 1.0);
    vec2 su = vec2(-1.0); vec2 ss = vec2(1.0);
    if (kind == 6) { ss = 1.0 / vMK.yz; su = clamp(uv * ss, 0.0, 1.0); }
    if (kind == 7) {
      float mw = min(vMK.y * 0.74, 8.4); vec2 ms = vec2(mw, mw * 0.5), m0 = vec2((vMK.y - mw) * 0.5, vMK.z - 2.2 - ms.y);
      vec2 l = (uv - m0) / ms;
      ss = 1.0 / ms;
      if (l.x > 0.0 && l.x < 1.0 && l.y > 0.0 && l.y < 1.0) su = l;
    }
    if (su.x >= 0.0) {
      vec3 s = mAt(kind == 6 ? M_SIGN : M_MARK, su, dx * ss, dy * ss, 24.0).rgb;
      float glyph = clamp(s.r * mix(mG3.w, 1.25, mOn), 0.0, 1.0);
      mo.alb *= 1.0 - 0.7 * s.b;
      mo.alb = mix(mo.alb, vec3(0.95, 0.95, 0.93), glyph);
      mo.rough = mix(mo.rough, 0.4, glyph);
      mo.lift = glyph * mDay2.z;
      vec3 sc = vec3(0.94, 0.98, 1.06);
      mo.emit = mix(mo.emit, sc * mNight.z * night, glyph) + sc * s.g * mMisc.z * mNight.z * night * (1.0 - glyph);
    }
  } else if (kind == 4) {
    // stair behind vertical fins, lit on every landing
    float fy = uv.y / ${f(FLOOR)}, v = fract(fy), w = px.y / ${f(FLOOR)} * 0.5;
    float land = mInt(fy, 0.0, 0.12, w * 2.0);
    float fins = mInt(uv.x / 0.32, 0.0, 0.4, px.x / 0.32);
    float u = uv.x / vMK.y;
    float flight = 1.0 - 0.4 * mBox(v - 0.2 - u * 0.6, -0.06, 0.06, w + 0.02);
    float lamp = mix(0.8, (0.5 + 0.8 * smoothstep(0.1, 1.0, v)) * flight, 1.0 - smoothstep(0.15, 0.4, w));
    mo.alb = mix(vec3(0.025, 0.03, 0.035), vec3(0.07, 0.07, 0.075), max(fins, land));
    mo.emit = vec3(1.0, 0.93, 0.82) * lamp * (1.0 - 0.5 * fins) * (1.0 - land) * mNight.x * mMisc2.w * mix(1.0, mG5.x, vMK.z) * night * step(-14.0, uv.y);
    mo.rough = 0.5;
  } else if (kind == 5) {
    float fy = uv.y / ${f(FLOOR)}, w = px.y / ${f(FLOOR)} * 0.5;
    float strip = mInt(fy, 0.7, 0.8, w * 2.0) * mBox(uv.x / vMK.y, 0.2, 0.75, px.x / vMK.y);
    float pale = mInt(fy, 0.0, 0.25, w * 2.0) * step(${f(FLOOR * (FLOORS - 2))}, uv.y);
    mo.alb = mix(vec3(0.03, 0.035, 0.045), frameW * 0.8, pale);
    mo.emit = mTemp(0.6) * strip * 0.9 * mNight.x * night + mo.alb * glow * 0.6;
  } else if (kind == 9) {
    // rear rooms behind balconies
    vec2 C = vec2(4.4, 3.6), g = uv / C, w = px / C * 0.5, id = floor(g);
    float open = mInt(g.y, 0.36, 0.92, w.y * 2.0) * mInt(g.x, 0.08, 0.92, w.x * 2.0);
    vec3 r = mH3(id + floor(vMW.xz / 40.0));
    float lit = step(r.x, 0.55) * (0.5 + 0.5 * r.y);
    lit = mix(lit, 0.4, smoothstep(0.25, 0.6, w.y));
    mo.alb = mix(frameW * wear, vec3(0.05, 0.06, 0.07), open);
    mo.ao *= 1.0 - 0.3 * open; mo.sun = 1.0 - 0.6 * open;
    mo.glass = open * 0.6; mo.f0 = vec3(0.08, 0.1, 0.12) * mDay.x * (1.0 - mG8.x * (1.0 - mOn));
    mo.emit = mix(white * glowC * glow * 0.8, mTemp(r.z) * lit * 0.7 * mNight.x * night, open);
  } else if (kind == 10) {
    mo.alb *= 0.8 + 0.4 * n1.r; mo.rough = 0.9;
    float seam = mInt(uv.x / 6.0, 0.0, 0.03, fw / 6.0);
    mo.alb *= 1.0 - 0.2 * seam;
    mo.emit = mo.alb * glow * 0.4;
  } else if (kind == 11) {
    float bar = max(mInt(uv.x / 2.2, 0.0, 0.05, px.x / 2.2), mBox(uv.y, -5.0, 0.1, px.y));
    vec3 room = mRoom(vec2(mod(uv.x, 8.8), max(uv.y, 0.0)), rd, vec3(8.8, 5.0, 10.0), mH(vec2(floor(uv.x / 8.8), 1.0)), fw);
    mo.alb = mix(room * 0.08, vec3(0.06), bar);
    mo.glass = (1.0 - bar) * 0.7; mo.f0 = vec3(0.08) * mDay.x; mo.gvis = 0.5;
    mo.emit = room * mTemp(0.7) * (1.0 - bar) * (0.5 * mNight.x * night + 0.03 * (1.0 - mOn));
  } else if (kind == 12) {
    vec4 l = mNz(wp / 5.0, gx / 5.0, gy / 5.0);
    mo.alb *= 0.5 + 1.1 * l.a * (0.6 + 0.8 * n1.b); mo.rough = 0.85;
  } else if (kind == 13) {
    vec2 g = vec2(uv.x / vMK.y, uv.y / ${f(FLOOR)});
    float open = mBox(g.x, 0.35, 0.65, px.x / vMK.y) * mInt(g.y, ${f(BAND)}, 0.8, px.y / ${f(FLOOR)});
    mo.alb = mix(frameW * 0.85 * wear, vec3(0.06, 0.07, 0.08), open);
    mo.emit = mo.alb * glowC * glow * 0.6;
  } else {
    mo.alb *= wear * mDay2.y;
    float j = mInt(uv.y / 1.65, 0.0, 0.012, fw / 1.65);
    mo.alb *= 1.0 - 0.15 * j;
    mo.emit = vMC.rgb * glowC * glow * up * vMC.a;
  }
  // grime at the foot of walls
  mo.alb *= mix(0.75, 1.0, smoothstep(0.0, 1.5, hag));
}
diffuseColor.rgb = max(mo.alb, 0.0);
roughnessFactor = mix(mo.rough, 0.6, mo.glass);
metalnessFactor = 0.0;
totalEmissiveRadiance = mo.emit;
srAO = mo.ao;
srSkyVis = mix(0.7, 1.0, smoothstep(0.0, 40.0, vMW.y - mMisc.x));
srPuddleMask = 0.0;
srWetMask = 0.4;
`;

export const FRAG_PHYS = /* glsl */ `
material.specularColor *= 1.0 - mo.glass; material.specularColorBlended *= 1.0 - mo.glass; material.specularF90 *= 1.0 - mo.glass;
material.diffuseContribution += vec3(0.02) * mo.glass;
`;

export const FRAG_LIGHT = /* glsl */ `
{
  vec3 dd = reflectedLight.directDiffuse;
  vec3 E = dd / max(material.diffuseContribution, vec3(1e-3));
  reflectedLight.directDiffuse = max(dd - E * 0.02 * mo.glass, 0.0) * mo.sun;
  reflectedLight.indirectDiffuse *= 1.0 - 0.02 * mo.glass / max(material.diffuseContribution, vec3(0.02));
  reflectedLight.directSpecular *= min(mo.sun, 1.0) * (1.0 - mo.glass);
  reflectedLight.indirectSpecular *= 1.0 - 0.7 * mo.glass;
  vec3 sc = srLightColor * srLightIntensity * 0.318;
  float day = 1.0 - srNight;
  // daylight thrown back from the ground and facing walls
  float wallK = clamp(0.5 - mN.y * 0.5, 0.0, 1.0);
  float shaded = 1.0 - smoothstep(0.0, 0.4, dot(mN, srLightDir));
  vec3 bounce = mix(vec3(mLum(sc)), sc, 0.6) * max(srLightDir.y, 0.0) * day;
  reflectedLight.indirectDiffuse += mo.alb * bounce * (mDay.w * wallK * mo.ao * mix(0.3, 1.0, shaded) + mo.lift * mix(0.3, 1.0, shaded));
  if (mo.glass > 0.001) {
    vec3 gn = normalize(mN + mT * mo.tilt.x + vec3(0.0, mo.tilt.y, 0.0));
    vec3 R = reflect(-mV, gn);
    float fill = srEnv[16].w > 0.5 ? srEnv[16].x : 1.0;
    vec3 amb = irradiance * 0.318 / max(fill * mo.ao, 0.25);
    vec2 rh = R.xz + vec2(1e-5, 0.0);
    // Seen from above, panes still return some of the bright horizon.
    vec3 Rs = normalize(vec3(rh.x, max(R.y, 0.0) * 0.9 + (0.12 + 0.5 * max(-R.y, 0.0)) * length(rh), rh.y));
    vec3 sky = mEnv(Rs, 0.1);
    sky = max(mix(vec3(mLum(sky)), sky, 0.9), 0.0) * mix(1.2, 0.8, smoothstep(0.0, 0.5, R.y));
    vec2 city = mSkyline(vMW, vec3(R.x, R.y * 0.6 + 0.04, R.z));
    float below = (1.0 - smoothstep(-0.1, 0.05, R.y)) * 0.6;
    vec3 ambN = amb * fill;
    vec3 ground = ambN * vec3(0.4, 0.44, 0.46) + sc * 0.03 * day;
    vec3 towers = (ambN * (0.25 + 0.5 * city.y) + sc * 0.1 * day * max(-dot(mN, srLightDir) + 0.3, 0.0) * city.y) * vec3(0.92, 1.0, 1.08);
    vec3 envc = mix(mix(sky, towers, city.x * 0.8), ground, below);
    float c1 = 1.0 - clamp(dot(gn, mV), 0.0, 1.0), c5 = c1 * c1 * c1 * c1 * c1;
    vec3 F = mo.f0 + max(0.9 - mo.f0, 0.0) * c5 * 0.5;
    // kinds from 20 up belong to extensions of this material and keep their own tint
    envc = mix(envc, vec3(mLum(envc)), mG7.w * (1.0 - mOn) * step(vMK.x, 19.5));
    vec3 refl = envc * F;
    float sd = dot(R, srLightDir);
    if (sd > 0.95 && day > 0.5) refl += sc * pow(sd, 200.0) * 1.5 * (1.0 - city.x) * clamp(E.g / max(sc.g * 0.3, 1e-3), 0.0, 1.0);
    refl /= 1.0 + max(refl.g - 1.5, 0.0) * 0.6;
    reflectedLight.indirectSpecular += refl * mo.glass * mo.gvis * mix(1.0, 0.4, mOn);
  }
}
`;

/** After dark the authored light carries the facade; scene light on it is held back. */
export const FRAG_OUT = /* glsl */ `
if (mOn > 0.0) {
  vec3 mRefl = max(outgoingLight - totalEmissiveRadiance, 0.0);
  // A soft knee holds the brightest rooms under the bloom threshold.
  vec3 mE = totalEmissiveRadiance / mEx;
  float mPk = max(mE.r, max(mE.g, mE.b)), mK = mG5.y;
  if (mPk > mK) mE *= (mK + (mPk - mK) / (1.0 + (mPk - mK) * 1.5)) / mPk;
  outgoingLight = mRefl * mix(1.0, mNight2.z, mOn) + mE * mEx;
}
`;

/** Less haze over this facade at night, so that the grid stays crisp. */
export const FRAG_FOG_PRE = `vec3 mClear = gl_FragColor.rgb;`;
export const FRAG_FOG_POST = `gl_FragColor.rgb = mix(mClear, gl_FragColor.rgb, mix(1.0, mMisc.w, mOn * (1.0 - smoothstep(800.0, 1600.0, mDist))));`;
