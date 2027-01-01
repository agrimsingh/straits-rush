// Draws the rebuilt cross-section inside the kit's scanned road shader, so it shares the baked light,
// the depth of the race surface and the kart shadows. Layout texels are packed by packLayout().

export const STREET_HEAD = /* glsl */ `
// Rows, metres per row, and the first row of the layout inside the kit's decal bins.
uniform vec3 uStreetN;
vec4 stAt(int i, int r) { return texelFetch(uBins, ivec2(i, r + int(uStreetN.z)), 0); }
vec4 stRow; int stRn; bool stFull;
const vec3 ST_WHITE = vec3(0.52, 0.515, 0.5), ST_YELLOW = vec3(0.6, 0.33, 0.02), ST_RED = vec3(0.34, 0.025, 0.02);
float stBit(float f, float b) { return mod(floor(f / b), 2.0); }
float stCode(float f, float k) { return mod(floor(f / k), 8.0); }
// Shoulders only matter beside a kerb.
bool stKerbed(float f) { return stCode(f, 64.0) < 3.5 || stCode(f, 512.0) < 3.5; }
// Periodic dashes along s.
float stDash(float s, float period, float len, float aa) {
  float c = mod(s, period) - len * 0.5;
  c = mod(c + period * 0.5, period) - period * 0.5;
  return mix(tsBand(c, len * 0.5, aa), len / period, smoothstep(period * 0.2, period * 0.6, aa));
}
float stSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float stTri(vec2 p, vec2 a, vec2 b, vec2 c) {
  vec2 e0 = b - a, e1 = c - b, e2 = a - c, v0 = p - a, v1 = p - b, v2 = p - c;
  vec2 q0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0), q1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0), q2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  float sg = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(min(vec2(dot(q0, q0), sg * (v0.x * e0.y - v0.y * e0.x)), vec2(dot(q1, q1), sg * (v1.x * e1.y - v1.y * e1.x))), vec2(dot(q2, q2), sg * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}
// Road arrow in metres: x to the driver's right, y forward.
float stArrow(vec2 p, float code) {
  bool T = code == 1.0 || code == 4.0 || code == 5.0 || code == 7.0;
  bool L = code == 2.0 || code == 4.0 || code == 6.0 || code == 7.0;
  bool R = code == 3.0 || code == 5.0 || code == 6.0 || code == 7.0;
  float o = T || (L && R) ? 0.0 : L ? 0.3 : -0.3;
  vec2 q = p - vec2(o, 0.0);
  float d = stSeg(q, vec2(0.0, -2.6), vec2(0.0, T ? 1.2 : -0.6)) - 0.09;
  if (T) d = min(d, stTri(q, vec2(-0.3, 1.0), vec2(0.3, 1.0), vec2(0.0, 2.7)));
  vec2 m = vec2(abs(q.x) * 1.2, q.y + (T ? 0.6 : -0.6));
  if ((q.x < 0.0 && L) || (q.x >= 0.0 && R)) {
    d = min(d, stSeg(m, vec2(0.0, -1.0), vec2(0.45, 0.3)) - 0.1);
    d = min(d, stTri(m, vec2(0.15, 0.75), vec2(0.62, -0.25), vec2(0.95, 1.1)));
  }
  return d;
}
// Kerb-side paint at distance e inside the kerb. Returns coverage; white is set for white paint.
float stEdge(float code, float e, float s, vec2 aa, out float white) {
  white = 0.0;
  if (code < 0.5 || e > 1.3) return 0.0;
  if (code > 6.5) { white = 1.0; return tsBand((e - 0.55 - (abs(fract(s / 3.2) - 0.5) * 2.0 - 0.5) * 0.5) * 0.95, 0.075, aa.x + aa.y * 0.3); }
  if (code < 1.5) return tsBand(abs(e - 0.45) - 0.11, 0.06, aa.x);
  if (code < 2.5) { white = 1.0; return tsBand(e - 0.4, 0.1, aa.x); }
  if (code > 5.5) { white = 1.0; return tsBand(e - 0.45, 0.15, aa.x); }
  if (code > 4.5) return tsBand(e - 0.4, 0.075, aa.x);
  // Straight legs of 1.6 m with sharp corners; the stroke keeps its width across the slope.
  float z = (abs(fract(s / 3.2) - 0.5) * 2.0 - 0.5) * 0.5;
  float za = aa.x + aa.y * 0.3;
  return code < 3.5 ? tsBand((e - 0.55 - z) * 0.95, 0.065, za) : tsBand((abs(e - 0.65 - z) - 0.14) * 0.95, 0.065, za);
}
`;

/** Finds the layout row before the kit shades the surface. */
export const STREET_PRE = /* glsl */ `
stRow = vec4(0.0); stRn = 0; stFull = false;
if (off <= 0.0 && fam == 0 && hw > 0.5) {
  int nRows = int(uStreetN.x);
  float fr = clamp(s / uStreetN.y, 0.0, float(nRows - 1));
  int r0 = int(floor(fr)), r1 = min(r0 + 1, nRows - 1);
  stRn = int(floor(fr + 0.5));
  stRow = stAt(0, stRn);
  if (stRow.w > 0.0) {
    vec4 A0 = stAt(0, r0), B0 = stAt(0, r1);
    if (A0.w > 0.0 && B0.w > 0.0 && abs(A0.x - B0.x) < 1.0 && A0.z == B0.z) stRow = mix(A0, B0, fract(fr));
    stFull = stRow.w > 0.999;
  }
}
`;

export const STREET_BODY = /* glsl */ `
if (stRow.w > 0.0) {
  {
    int rn = stRn;
    vec4 S0 = stRow;
    vec4 S1 = stAt(1, rn), S2 = stAt(2, rn), S4 = stAt(4, rn);
    vec4 S7 = stAt(7, rn);
    if (stKerbed(S1.w)) {
      float fr = clamp(s / uStreetN.y, 0.0, uStreetN.x - 1.0);
      int r0 = int(floor(fr)), r1 = min(r0 + 1, int(uStreetN.x) - 1);
      vec2 a7 = stAt(7, r0).xy, b7 = stAt(7, r1).xy;
      if (abs(a7.x - b7.x) < 1.0 && abs(a7.y - b7.y) < 1.0) S7.xy = mix(a7, b7, fract(fr));
    }
    float F = S1.z, lw = S0.y, med = S0.z, nA = S1.x, nB = S1.y;
    float open = stBit(F, 1.0);
    float wA = nA * lw, W = wA + med + nB * lw;
    float x = S0.x - d; // metres right of the left lane edge
    vec2 aa = max(aa2 * 0.75, vec2(0.004));
    float g = clamp(tsGrit, -0.5, 0.6);
    float mouthL = stBit(F, 128.0), mouthR = stBit(F, 256.0);

    // Even, well-kept street asphalt.
    float lum = dot(base, vec3(0.333));
    vec3 tar = mix(base, vec3(lum), 0.8) * mix(clamp(0.075 / max(lum, 0.01), 0.5, 1.0), 1.0, uNight);
    vec3 c = tar * (1.0 + g * 0.75) * (0.93 + 0.14 * broad) * (0.97 + 0.06 * mid);
    float ro = clamp(0.86 + (broad - 0.5) * 0.08 + (mid - 0.5) * 0.04, 0.75, 0.95);
    vec2 bm = (dat.rg * 2.0 - 1.0) * 0.7;
    float cv = dat.a, sh = 0.45, rt = 0.0;
    // Rubber laid by racing along the racing line.
    float race = clamp(rub * 0.6 + 0.35 * exp(-sq((d - vMat.z) / 1.8)) * (0.5 + 0.5 * vMat.w) * (0.8 + 0.4 * mid), 0.0, 1.0);
    c *= 1.0 - 0.32 * race;
    ro -= 0.07 * race;

    float gL = stCode(S1.w, 64.0), gR = stCode(S1.w, 512.0);
    float kL = -S7.x, kR = W + S7.y; // kerb lines
    float gnd = x < W * 0.5 ? gL : gR;
    float outside = x < W * 0.5 ? kL - x : x - kR;
    bool apron = gnd > 3.5;
    float pw = 0.0, py = 0.0, pr = 0.0;
    float kp = stBit(F, 512.0);

    if (outside > 0.0 && !apron && open < 0.5) {
      // Flush kerb, then a strip of verge or footway.
      const float KW = 0.22;
      float kc = 1.0 - smoothstep(KW - aa.x, KW + aa.x, outside);
      float o = outside - KW;
      vec3 gc; float gr = 0.9; vec2 gb = vec2(0.0);
      {
        vec2 sz = gnd < 1.5 ? vec2(0.6, 0.6) : gnd < 2.5 ? vec2(0.2, 0.1) : vec2(1.5, 3.0);
        vec2 cq = vec2(o, s) / sz; cq.y += mod(floor(cq.x), 2.0) * 0.5 * step(gnd, 2.5);
        vec2 cf = (0.5 - abs(fract(cq) - 0.5)) * sz;
        float kk = 1.0 - smoothstep(sz.y * 0.15, sz.y * 0.6, max(aa.x, aa.y));
        float hp = tsH2(floor(cq));
        float j = max(tsBand(cf.x, 0.008, aa.x), tsBand(cf.y, 0.008, aa.y)) * kk;
        vec3 tone = gnd < 1.5 ? vec3(0.19, 0.186, 0.178) : gnd < 2.5 ? vec3(0.19, 0.11, 0.088) : vec3(0.17, 0.167, 0.16);
        gc = tone * (1.0 + g * 0.4) * (0.94 + 0.12 * broad) * (1.0 + (hp - 0.5) * 0.12 * kk) * (1.0 - 0.35 * j);
        gr = 0.85;
#ifdef TS_HIGH
        gb = (fract(cq) - 0.5) * 1.6 * (1.0 - smoothstep(0.0, 0.03, min(cf.x, cf.y))) * kk;
        gr += (hp - 0.5) * 0.15;
#endif
      }
      float stone = floor(s), sj = tsBand(0.5 - abs(fract(s) - 0.5), 0.008, aa.y);
      float stripe = x < W * 0.5 ? stBit(F, 1024.0) : stBit(F, 2048.0);
      vec3 kcol = stripe > 0.5 ? mix(vec3(0.04), vec3(0.4, 0.4, 0.38), mix(mod(stone, 2.0), 0.5, smoothstep(0.3, 1.0, aa.y))) : vec3(0.25, 0.246, 0.238);
      kcol *= (1.0 + g * 0.3) * (1.0 - 0.35 * sj);
      c = mix(gc, kcol, kc); ro = mix(gr, 0.8, kc); bm = gb * (1.0 - kc); cv = 1.0;
      sh = 0.3;
    } else {
      bool second = nB > 0.0 && x > wA + med * 0.5;
      float n = second ? nB : nA, gx0 = second ? x - wA - med : x, gw = n * lw;
      float rev = second ? stBit(F, 64.0) : stBit(F, 32.0);
      float u = rev > 0.5 ? gw - gx0 : gx0; // from the group's own kerb
      float lane = clamp(floor(u / lw), 0.0, n - 1.0), lc = u - (lane + 0.5) * lw;
      float bus = second ? stCode(S1.w, 8.0) : stCode(S1.w, 1.0);
      // Where asphalt runs to the corridor edge, kerb paint and drains sit just inside the limit line.
      float inside = min(gL > 3.5 ? edgeD - 0.45 : x - kL, gR > 3.5 ? edgeD - 0.45 : kR - x);
      if (gL > 3.5 && gR < 3.5) inside = d > 0.0 ? edgeD - 0.45 : kR - x;
      if (gR > 3.5 && gL < 3.5) inside = d < 0.0 ? edgeD - 0.45 : x - kL;
      bool inLanes = u > 0.0 && u < gw;
      if (open < 0.5) {
        if (inLanes) {
          // Wheel paths polished by traffic.
          float wheel = exp(-sq((abs(lc) - 0.85) / 0.4));
          c *= 1.0 - 0.11 * wheel;
          ro -= 0.1 * wheel;
          // An occasional repair patch or manhole cover in a lane.
          float cellS = floor(s / 23.0), hs = tsH2(vec2(cellS, lane + (second ? 17.0 : 3.0)));
          if (hs < 0.16 && dist < 90.0) {
            vec2 o2 = vec2(lc - (hs * 40.0 - floor(hs * 40.0) - 0.5) * 0.8, s - cellS * 23.0 - 11.5);
            if (hs < 0.07) {
              float rr = length(o2), mh = 1.0 - smoothstep(0.32 - aa.x, 0.32 + aa.x, rr);
              c = mix(c, vec3(0.05, 0.048, 0.046) * (1.0 + g * 0.5) * (0.7 + 0.3 * step(rr, 0.27)), mh);
              ro = mix(ro, 0.6, mh);
            } else {
              vec2 pe = abs(o2) - vec2(0.7, 1.6 + hs * 8.0);
              float pm = 1.0 - smoothstep(-0.03, 0.03 + aa.x, max(pe.x, pe.y));
              c *= 1.0 - 0.13 * pm;
            }
          }
        }
        if (stBit(F, 16384.0) > 0.5) {
          float j = tsBand((0.5 - abs(fract(s / 4.5) - 0.5)) * 4.5, 0.012, aa.y);
          c = vec3(0.22, 0.216, 0.208) * (1.0 + g * 0.4) * (0.95 + 0.1 * broad) * (1.0 - 0.35 * j);
          ro = 0.8;
        }
        if (inside < 1.0 && S7.z != 1.0) {
          float gut = 1.0 - smoothstep(0.2 - aa.x, 0.2 + aa.x, inside);
          c = mix(c, vec3(0.16, 0.156, 0.15) * (1.0 + g * 0.4), gut * 0.45);
          float gs = mod(s + (d > 0.0 ? 0.0 : 11.0), 24.0) - 12.0;
          if (inside < 0.5 && abs(gs) < 0.6 && dist < 60.0) {
            float gr = tsBand(inside - 0.22, 0.16, aa.x) * tsBand(gs, 0.4, aa.y);
            c = mix(c, mix(vec3(0.015), vec3(0.07, 0.065, 0.06), stDash(gs, 0.08, 0.04, aa.y)), gr);
            ro = mix(ro, 0.6, gr);
          }
        }
        // Painted divider between carriageways.
        if (med > 0.0 && x > wA - 0.3 && x < wA + med + 0.3) {
          float m = x - wA, e = min(m, med - m);
          if (S7.z > 0.5) {
            // Narrow flush paved divider on a bridge.
            float pv = smoothstep(-aa.x, aa.x, e - 0.15);
            c = mix(c, vec3(0.13, 0.128, 0.124) * (1.0 + g * 0.4), pv);
            pw = tsBand(e, 0.06, aa.x) * kp;
          } else {
          float hatch = e > 0.0 ? tsBand((fract((s + m) / 6.0) - 0.5) * 6.0 * 0.707, 0.1, max(aa.x, aa.y) * 0.7) : 0.0;
          pw = max(tsBand(e - 0.08, 0.07, aa.x), S7.w > 0.5 ? 0.0 : hatch * 0.8) * kp * (S7.w == 1.0 ? 0.0 : 1.0);
          }
        }
        if (inLanes && (second ? stBit(F, 4.0) : stBit(F, 2.0)) > 0.5) {
          float k = clamp(floor(u / lw + 0.5), 1.0, max(n - 1.0, 1.0)), dl = u - k * lw;
          if (n > 1.5 && abs(dl) < 0.6 + aa.x) {
            float dv = floor(S1.w / 4096.0); dv = second ? floor(dv / 16.0) : mod(dv, 16.0);
            if (k < 1.5 && bus > 0.5) {
              float dsh = bus > 2.5 && bus < 4.5 ? stDash(s, 2.5, 1.5, aa.y) : 1.0;
              bool full = mod(bus, 2.0) > 0.5;
              // Red runs on the bus-lane side.
              py = max(py, tsBand(dl - (full ? 0.1 : 0.0), full ? 0.11 : 0.15, aa.x) * dsh);
              if (full) pr = max(pr, tsBand(dl + 0.17, 0.1, aa.x) * dsh);
            } else if (dv > 0.5 && abs(mod(dv, 8.0) - k) < 0.5) {
              pw = max(pw, dv > 7.5 ? tsBand(abs(dl) - 0.11, 0.055, aa.x) : tsBand(dl, 0.07, aa.x));
            } else {
              float dense = second ? stBit(F, 16.0) : stBit(F, 8.0);
              pw = max(pw, tsBand(dl, 0.065, aa.x) * stDash(s, dense > 0.5 ? 6.0 : 9.0, dense > 0.5 ? 4.0 : 3.0, aa.y));
            }
          }
          if (bus > 4.5 && lane < 0.5) py = max(py, stDash(s, 18.0, 0.2, aa.y) * tsBand(lc, 0.7, aa.x));
          vec4 S3 = stAt(3, rn);
          float as = second ? S3.z : S3.x, fwd = rev > 0.5 ? -1.0 : 1.0;
          if (abs(s - as) < 3.2 && abs(lc) < 1.4) {
            float code = stCode(second ? S3.w : S3.y, exp2(3.0 * lane));
            if (code > 0.5) pw = max(pw, 1.0 - smoothstep(-aa.x, aa.x + aa.y * 0.3, stArrow(vec2(lc, (s - as) * fwd), code)));
          }
        }
        if (nB > 0.0 && med <= 0.0 && stBit(F, 2.0) > 0.5) pw = max(pw, nA + nB > 2.5 ? tsBand(abs(x - wA) - 0.11, 0.06, aa.x) : tsBand(x - wA, 0.075, aa.x));
        if (kp > 0.5 && (inside < 1.8 || S7.z == 1.0)) {
          bool lft = apron ? d > 0.0 : x < W * 0.5;
          float e = inside, wh;
          float code = stCode(S2.x, lft ? 1.0 : 8.0);
          if (apron && (lft ? mouthL : mouthR) > 0.5) e = 9.0;
          if (apron && S7.z == 1.0) e = lft ? x : W - x;
          if ((lft ? stBit(F, 4096.0) : stBit(F, 8192.0)) > 0.5 && S7.w != 1.0 && e < 1.8) {
            // Hatched strip closed on both sides.
            float h0 = 0.3, h1 = 1.4;
            float hs2 = tsBand((fract((s + e) / 3.0) - 0.5) * 3.0 * 0.707, 0.1, max(aa.x, aa.y) * 0.7) * step(h0, e) * step(e, h1);
            pw = max(pw, max(max(tsBand(e - h0, 0.07, aa.x), tsBand(e - h1, 0.07, aa.x)), hs2));
          } else if (e < 1.3) {
            float e1 = stEdge(code, e, s, aa, wh);
            pw = max(pw, e1 * wh); py = max(py, e1 * (1.0 - wh));
          }
        }
      }
      float stp = second ? S2.z : S2.y;
      pw = max(pw, tsBand(s - stp, 0.18, aa.y) * step(0.3, u) * step(u, gw - 0.2));
      float zebra = stBit(F, 32768.0);
      if (S4.x > 0.0 && abs(s - S2.w) < S4.x + 1.0 && (zebra > 0.5 ? edgeD > 0.9 : x > 0.2 && x < W - 0.2)) {
        float cs = s - S2.w;
        // Lane lines stop short of a crossing.
        if (abs(cs) < S4.x + 0.8) { pw = 0.0; py = 0.0; pr = 0.0; }
        pw = max(pw, zebra > 0.5 ? tsBand(cs, S4.x, aa.y) * stDash(x, 1.2, 0.6, aa.x)
          : tsBand(abs(cs) - S4.x, 0.2, aa.y) * stDash(x, 0.8, 0.4, aa.x));
      }
      vec4 S6 = stAt(6, rn);
      if (S6.x > 0.0) {
        vec4 S5 = stAt(5, rn);
        vec2 rel = vW.xz - S5.xy, fw2 = S5.zw;
        vec2 b = vec2(dot(rel, vec2(-fw2.y, fw2.x)), dot(rel, fw2));
        vec2 e = abs(b) - S6.yx;
        float sd = max(e.x, e.y), ab = max(fp, 0.004);
        if (sd < 0.3) {
          float bx = tsBand(sd, S6.z > 0.5 ? 0.15 : 0.1, ab);
          if (sd < 0.0 && S6.z > 0.5) {
            vec2 nn = normalize(S6.xy);
            bx = max(bx, max(tsBand(dot(b, nn), 0.11, ab), tsBand(dot(b, vec2(nn.x, -nn.y)), 0.11, ab)));
          } else if (sd < 0.0) {
            vec2 r = vec2(b.x + b.y, b.x - b.y) * 0.7071;
            r = (fract(r / 3.0) - 0.5) * 3.0;
            bx = max(bx, max(tsBand(r.x, 0.08, ab), tsBand(r.y, 0.08, ab)));
          }
          pw = 0.0; pr = 0.0; py = bx;
        }
      }
      // Street paint gives way around ramps, pads and other race marks.
      float keep = (1.0 - stBit(S4.z, 1.0));
      if (max(pw, max(py, pr)) > 0.0) {
        vec4 S8 = stAt(8, rn);
        if (S8.y > 0.0) keep *= smoothstep(S8.y - 0.3, S8.y, abs(d - S8.x));
        if (S8.w > 0.0) keep *= smoothstep(S8.w - 0.3, S8.w, abs(d - S8.z));
      }
      float wear = (0.92 - 0.18 * smoothstep(0.55, 0.95, mid)) * (1.0 - 0.3 * rub);
      wear *= mix(1.0, smoothstep(-0.7, -0.2, g + 0.1), closeF);
      float pa = clamp(max(pw, max(py, pr)), 0.0, 1.0) * wear * keep;
      vec3 pc = pr > max(pw, py) ? ST_RED : py > pw ? ST_YELLOW : ST_WHITE;
      c = mix(c, pc * (0.95 + g * 0.25), pa);
      ro = mix(ro, 0.62, pa); bm *= 1.0 - 0.6 * pa; rt = pa * 0.25;
    }

    // The circuit's own limit line runs along the corridor edge.
    if (edgeD < 1.2) {
      float lim = d > 0.0 ? (1.0 - mouthL) * (1.0 - stBit(S4.z, 2.0)) : (1.0 - mouthR) * (1.0 - stBit(S4.z, 4.0));
      float edgeL = tsBand(edgeD - 0.22, 0.16 + aa.x * 0.3, aa.x) * lim * 0.92;
      c = mix(c, uLine * (0.95 + g * 0.3), edgeL);
      ro = mix(ro, 0.58, edgeL); rt = max(rt, edgeL * 0.55);
    }
    // Painted runoff on the shoulders of corners stays.
    if (vExt.y > 0.01) {
      float o = -edgeD;
      vec3 pc2 = mod(floor(o / 1.1), 2.0) < 1.0 ? uPaintA : uPaintB;
      float cover = step(0.0, o) * (1.0 - step(2.2, o)) * smoothstep(0.3, 0.6, vExt.y) * smoothstep(-0.6, -0.1, g + 0.2);
      c = mix(c, pc2 * (0.85 + g * 0.6), cover * 0.85); ro = mix(ro, 0.6, cover); rt = max(rt, cover * 0.2);
    }

    float w = S0.w;
    alb = mix(alb, c, w); rgh = mix(rgh, ro, w); bmp = mix(bmp, bm, w); cav = mix(cav, cv, w);
    retro = mix(retro, rt, w); tsSheen = mix(tsSheen, sh, w);
  }
}
`;

const HEAD_AT = '// One or two paving seams';
const PRE_AT = 'if (fam == 0) {\n  // A coarser second scale';
const END_AT = '#ifdef TS_LOCAL\n// Streets between towers keep their bounce light by day.';

/** Insert the street into the kit's road shader and skip the kit shading it would overwrite. */
export function patchStreet(src: string): string {
  const a = src.indexOf(PRE_AT), b = src.indexOf(END_AT);
  if (a < 0 || b < a || !src.includes(HEAD_AT)) return src;
  const kit = src.slice(a, b);
  // The second scan scale still feeds the grain.
  const spec = src.includes('float chSpec') ? '  chSpec = clamp(0.75 + (broad - 0.5) * 0.5 + 0.3 * rub, 0.4, 1.2);\n' : '';
  const grain = 'if (stFull) {\n' + spec + '  vec3 scan2 = textureGrad(uScanA, vec2(q.y, -q.x) * 0.5 + 0.31, vec2(qx.y, -qx.x) * 0.5, vec2(qy.y, -qy.x) * 0.5).rgb / uMean;\n  tsGrit = dot(scan * mix(vec3(1.0), scan2, 0.55), vec3(0.333)) - 1.0;\n} else {\n';
  const out = src.slice(0, a) + STREET_PRE + grain + kit + '\n}\n' + STREET_BODY + src.slice(b);
  return out.replace(HEAD_AT, () => STREET_HEAD + HEAD_AT);
}
