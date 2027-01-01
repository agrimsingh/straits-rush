// Night light of The Sail's towers, fitted to night photographs from 2023 to 2026: about a fifth of the flats lit,
// mostly in ones and twos with short stacks and runs, mixed neutral and warm white, over dark glass whose frame
// stays faintly readable. It replaces only the light after dusk that sail-light.ts gathers in slE.
/*
 * A: share of lit flats, window gain, facade glow, window cap
 * B: vertical stacking, short runs, clustering, share of warm light
 * C: window width, window height, edge softness, share of dim flats
 * D: frame contrast, glow at the foot, terrace gain, edge line gain
 * E: facade tint rgb, seed
 * F: room width on open glass, far boost, window saturation, crown gain
 * G: extra facade glow far away, more glow and frame contrast seen across the bay
 */
export const SGN_PARS = /* glsl */`
const vec4 uSnA = vec4(0.220, 1.400, 0.450, 2.000);
const vec4 uSnB = vec4(0.900, 0.900, 0.600, 0.300);
const vec4 uSnC = vec4(1.050, 1.050, 0.600, 0.200);
const vec4 uSnD = vec4(1.300, 0.400, 0.900, 1.350);
const vec4 uSnE = vec4(0.920, 0.980, 1.080, 3.000);
const vec4 uSnF = vec4(2.800, 0.500, 1.000, 1.000);
const vec3 uSnG = vec3(2.600, 3.600, 1.100);
// One flat. rgb light, a 1 when it shares its light with the next room.
vec4 snHome(vec2 id, float occ) {
  vec2 k = id + uSnE.w * 7.31;
  float zone = lmN(vec2(k.x * 0.2, k.y * 0.14) + 3.0);
  float c2 = floor(k.x / 2.0);
  float colw = lmH(vec2(c2, floor((k.y + 3.0 * floor(lmH(vec2(c2, 1.3)) * 4.0)) / 12.0)) + 5.0);
  float p = occ * mix(1.0, (0.55 + 0.9 * zone) * (0.6 + 0.8 * colw), uSnB.z);
  p *= 0.8 + 0.4 * lmH(vec2(k.y, 8.3));
  vec2 fid = vec2(floor((k.x + floor(lmH(vec2(k.y, 4.1)) * 2.0)) / 2.0), k.y);
  float sl = 2.0 + floor(lmH(vec2(k.x, 2.7)) * 3.0);
  vec2 sid = vec2(k.x, floor((k.y + floor(lmH(vec2(k.x, 5.1)) * 5.0)) / sl));
  float own = lmH(k + 5.5);
  float pr = p * 0.5 * uSnB.y, pv = p * 0.35 * uSnB.x;
  float pair = step(lmH(fid + 2.2), pr) * step(0.1, own);
  float stk = step(lmH(sid + 21.3), pv) * step(0.15, fract(own * 9.7));
  float used = 1.0 - (1.0 - pr * 0.9) * (1.0 - pv * 0.85);
  float one = step(lmH(k + 31.0), clamp((p - used) / max(1.0 - used, 0.2), 0.0, 1.0));
  float on = max(pair, max(stk, one));
  float glow = (1.0 - on) * step(lmH(k + 71.0), occ * 0.6) * 0.08;
  if (on + glow <= 0.0) return vec4(0.0);
  vec2 src = pair > 0.5 ? fid + 40.0 : k;
  float b = lmH(src + 12.7), t = lmH(src + 6.6), d = lmH(src + 44.0);
  float lvl = (0.65 + 0.65 * b) * (0.88 + 0.24 * lmH(k + 3.9));
  lvl *= d < uSnC.w ? 0.4 + 0.2 * b : 1.0;
  float w = uSnB.w;
  vec3 tone = t < w ? mix(vec3(1.0, 0.68, 0.42), vec3(1.0, 0.77, 0.54), t / max(w, 1e-3))
    : t < 0.9 ? mix(vec3(1.0, 0.85, 0.68), vec3(1.0, 0.94, 0.86), (t - w) / max(0.9 - w, 1e-3)) : vec3(0.9, 0.95, 1.0);
  return vec4(slNorm(tone) * (on * lvl + glow), pair);
}
vec3 snHomes(vec2 g, vec2 w, float occ, vec4 box) {
  vec2 f = min(w, vec2(1.0)) * uSnC.z, i0 = floor(g - 0.5);
  float res = 1.0 - smoothstep(0.2, 0.6, max(w.x, w.y));
  vec2 c = (box.xy + box.zw) * 0.5, hs = (box.zw - box.xy) * 0.5 * uSnC.xy;
  vec3 e = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 id = i0 + vec2(float(i & 1), float(i >> 1));
    vec4 r = snHome(id, occ);
    if (r.g <= 0.0) continue;
    float q = lmH(id + uSnE.w * 7.31 + 15.0), q2 = fract(q * 13.7), q3 = fract(q * 31.3);
    float hw = min(hs.x * (r.a > 0.5 ? 1.1 : 0.92 + 0.12 * q3), 0.47), hh = hs.y * (0.92 + 0.16 * q2);
    float l = c.x - hw, rr = c.x + hw, bt = c.y - hh, tp = c.y + hh;
    if (q < 0.1) l += hw * 0.55; else if (q < 0.18) rr -= hw * 0.55;
    float m = slIn(g.x, id.x + l, id.x + rr, f.x) * slIn(g.y, id.y + bt, id.y + tp, f.y);
    if (m <= 0.0) continue;
    float pv = clamp((g.y - id.y - bt) / (tp - bt), 0.0, 1.0), pu = clamp((g.x - id.x - l) / (rr - l), 0.0, 1.0);
    // Ceiling light over a dimmer room, or an even curtain.
    float shape = q3 < 0.5 ? 0.7 + 0.6 * pv : 1.0;
    shape *= 1.0 - 0.5 * slIn(pu, 0.45, 0.55, f.x / (rr - l));
    e += r.rgb * m * mix(shape, 0.95, 1.0 - res);
  }
  return e;
}
`;

export const SGN_CODE = /* glsl */`
if (slK >= 6 && slN > 0.0) {
  vec2 uv = vLmUv, fw = max(fwidth(uv), vec2(1e-3));
  float h = vLmWorld.y - 4.0;
  float dist = distance(vLmWorld, cameraPosition);
  vec3 V = (vLmWorld - cameraPosition) / dist;
  vec3 N = lmWorldN;
  float far = smoothstep(330.0, 560.0, dist);
  // Seen from Fullerton Road and across the bay the facade needs more glow to stay readable.
  float mid = far * (1.0 - smoothstep(700.0, 1100.0, dist));
  vec3 body = uSnE.rgb * 0.011 * uSnA.z * (1.0 + uSnG.x * far + uSnG.y * mid);
  vec3 foot = vec3(1.0, 0.82, 0.66) * 0.016 * uSnD.y * exp(-max(h, 0.0) / 30.0);
  vec3 e = vec3(0.0);
  if (slK == 7) {
    float seg = 0.88 + 0.12 * slCov(h / 3.2, 0.08, 1.0, fw.y / 3.2);
    e = body * vec3(1.08, 0.97, 0.92) * 2.5 * seg + foot * 1.25;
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
    float fl = y / 3.2, wy = fw.y / 3.2;
    float crown = cp ? 198.4 : 217.6;
    float top = side ? slTop(cp, s) : (cp ? 215.0 : 245.0);
    bool lattice = y > crown && (side ? s < (cp ? 11.0 : 25.5) : face == 4);
    if (lattice) {
      float cy = y - crown;
      float bars = max(slCov(s / 2.0, 0.0, 0.3, fw.x / 2.0), slCov(cy / 3.2, 0.0, 0.3, fw.y / 3.2));
      bars = max(bars, max(slCov(cy / 6.4, 0.0, 0.1, fw.y / 6.4), slIn(y, top - 0.9, top + 5.0, fw.y)));
      float panel = face == 4 ? slIn(s, 6.0, 19.5, fw.x) : slIn(s, 0.5, cp ? 8.0 : 13.0, fw.x);
      panel *= slIn(cy, cp ? 4.0 : 7.0, 60.0, fw.y);
      float fin = slCov(s / 1.4, 0.15, 0.8, fw.x / 1.4);
      float rows = slCov(cy / 3.2, 0.1, 1.0, fw.y / 3.2);
      e = vec3(0.78, 0.9, 1.0) * panel * (0.5 + 0.5 * fin) * (0.7 + 0.3 * rows) * 0.6 * uSnF.w;
      e += body * (0.6 + 1.0 * bars);
    } else {
      vec2 b; float nm;
      int bay = slBay(face, s, y, b, nm);
      bool inCrown = y > crown && face != 6;
      if (inCrown) { bay = 4; b = vec2(cp ? 11.0 : 0.0, cp ? 40.0 : 72.0); nm = cp ? 9.0 : 24.0; }
      float bw = b.y - b.x, bu = s - b.x, mw = bw / nm;
      bool west = face <= 1 && s > 27.0;
      float pitch = bay == 0 ? 1.5 : mw / max(1.0, floor(mw / 1.7 + 0.5));
      float slab = slCov(fl, 0.0, 0.1, wy), lowP = slCov(fl, 0.1, 0.4, wy), tran = slCov(fl, 0.4, 0.45, wy);
      float mull = slCov(bu / pitch, 0.0, 0.1, fw.x / pitch);
      float detail = slab * 1.3 + lowP * 0.35 + tran * 0.8 + mull * 1.1;
      float winK = 1.0, share = cp ? 0.9 : west ? 1.0 : 1.1;
      float roomW = bay == 0 ? uSnF.x : mw;
      vec4 box = vec4(0.14, 0.4, 0.86, 0.84);
      if (bay == 2) {
        float fx = bu / mw + 0.5, wfx = fw.x / mw;
        float front = 0.4 / mw, flank = min((0.1 + abs(par.x)) * 0.88 / mw, 0.3);
        float f0 = 0.5 - front * 0.5, f1 = 0.5 + front * 0.5;
        float cov = slCov(fx, par.x > 0.0 ? f0 - flank : f0, par.x > 0.0 ? f1 : f1 + flank, wfx);
        detail = mix(detail * 0.8, 0.9, cov);
        winK = 1.0 - cov;
      } else if (bay == 3) {
        float cov = max(slCov(bu / mw, 0.0, 0.28, fw.x / mw), slCov(fl, 0.0, 0.25, wy));
        detail = mix(0.15, 1.0, cov);
        winK = 1.0 - cov;
        box = vec4(0.38, 0.38, 0.9, 0.84);
      } else if (bay == 1) {
        float edge = slCov(fl, 0.0, 0.2, wy), rail = slCov(fl, 0.2, 0.5, wy);
        float jamb = max(max(slIn(bu, -1.0, 0.25, fw.x), slIn(bu, bw - 0.25, bw + 1.0, fw.x)), nm > 1.5 ? slIn(bu, mw - 0.3, mw + 0.3, fw.x) : 0.0);
        float solid = max(edge, jamb);
        detail = mix(0.1 + 0.2 * rail, 1.1, solid);
        winK = (1.0 - solid) * 0.8;
        share = 0.8;
        box = vec4(0.22, 0.36, 0.78, 0.8);
      } else if (bay == 5) { detail = 1.4; winK = 0.0; }

      float dark = 0.0, terr = 0.0;
      if (face <= 1) {
        if (!west) dark = slIn(fl, 57.0, 58.0, wy) + 0.45 * slIn(fl, 22.0, 23.0, wy);
        else if (bay == 2) terr = slIn(fl, 44.0, 45.0, wy);
        if (west && bay != 1) dark = 0.6 * slIn(fl, 66.0, 67.0, wy);
      } else if (cp) {
        if (bay == 0) dark = slIn(fl, 55.0, 56.0, wy) + 0.6 * slIn(fl, 46.0, 47.0, wy) + 0.6 * slIn(fl, 25.0, 26.0, wy);
        terr = slIn(fl, 35.0, 36.0, wy);
      }
      vec2 gg = vec2(bu / roomW, fl) + vec2(floor(b.x) * 2.0, 0.0) + seed;
      if (!inCrown && bay != 5) {
        vec3 r = snHomes(gg, vec2(fw.x / roomW, wy), uSnA.x * share, box) * winK * (1.0 - min(dark * 1.5, 1.0)) * (1.0 - terr);
        // The sky terrace: a dense row of small warm lights.
        float tq = lmH(vec2(floor(bu / 1.9), seed + b.x));
        float tl = terr * slCov(fl, 0.35, 0.8, wy * 0.7) * slCov(bu / 1.9, 0.2, 0.9, fw.x / 1.9 * 0.7) * step(0.12, tq) * (0.6 + 0.6 * fract(tq * 7.7));
        r += slNorm(vec3(1.0, 0.82, 0.62)) * tl * uSnD.z;
        float boost = 1.0 + uSnF.y * far;
        r = slSat(r, uSnF.z) * uSnA.y * boost;
        e = slCap(r, uSnA.w * boost);
      }
      // Unlit glass: frame lines and faint differences between rooms keep the body readable.
      float vary = 0.75 + 0.5 * lmN(vec2(s * 0.12, y * 0.06) + seed);
      float room = lmH(floor(gg) + 91.0) - 0.5;
      room *= 1.0 - smoothstep(0.4, 1.0, wy);
      float tex = 0.4 + uSnD.x * mix(1.0, uSnG.z, mid) * (detail * 1.4 * vary + 0.4 * max(room + 0.2, 0.0));
      tex *= cp ? 0.9 : west ? 0.9 : 1.1;
      float form = 1.0;
      if (face <= 1) { float q = (s - 12.0) / 13.0; form = 0.9 + 0.3 * exp(-q * q) - 0.12 * smoothstep(40.0, 71.0, s); }
      else if (face == 4) form = mix(1.1, 0.85, smoothstep(4.0, 16.0, s));
      e += body * tex * (0.85 + 0.4 * smoothstep(40.0, 220.0, h)) * form + foot * tex;
    }
    if (lmU0.z > -0.5) {
      float d = abs(s - lmU0.z), sw = max(0.4, fw.x * 1.1);
      float on = step(3.0, h) * step(h, lmU0.w);
      e += (vec3(0.84, 0.9, 1.0) * slIn(d, -1.0, sw, fw.x) + vec3(0.45, 0.55, 1.0) * exp(-d / 1.2) * 0.02) * uSnD.w * on * (1.0 + 0.3 * far);
    }
  }
  slE = e;
}
`;
