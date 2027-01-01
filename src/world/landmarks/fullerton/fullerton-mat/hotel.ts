// The hotel: occlusion and grazing-light relief baked from the high-detail model, pre-rendered rooms behind
// the windows, and crisper separation of columns, loggia and cornice lines over the fitted night light.
import { BAY, ENT, FIT, TER, TUR } from '../body/layout';
import { col as cl } from '../fullerton-fit/scheme';
import { H, eastF } from '../plan';
import { RUNS, Y } from '../roof/layout';
import { P } from './atlas';

const f = (v: number) => v.toFixed(4);
/** A measured sRGB colour in the units of the fitted light. */
const rgb = (r: number, g: number, b: number) => `vec3(${[r, g, b].map((v) => f((v / 255) ** 2.2)).join(', ')})`;

export const HOTEL_PARS = /* glsl */ `
// Baked relief of the east front. Returns a multiplier around 1, or -1 where the bake does not reach.
float fmRelief(vec3 p, float fp) {
  vec2 d = p.xz - vec2(${f(eastF.o[0])}, ${f(eastF.o[1])});
  float s = dot(d, vec2(${f(eastF.d[0])}, ${f(eastF.d[1])})), o = dot(d, vec2(${f(eastF.n[0])}, ${f(eastF.n[1])}));
  if (abs(s) > 62.0 || o < -13.0 || o > 2.5 || p.y > 39.5) return -1.0;
  vec3 r; float mid = 0.8;
  bool back = o < -2.2 && abs(s) < 44.5;
  if (back && p.y > 8.0 && p.y < 19.0) r = fmTap(vec4(0.0, 1664.0, 1440.0, 176.0), vec2((s + 45.0) / 90.0, (19.0 - p.y) / 11.0), vec2(fp / 90.0, fp / 11.0));
  else if (back && p.y > 23.5 && p.y < 28.5) { r = fmTap(vec4(0.0, 1840.0, 1440.0, 80.0), vec2((s + 45.0) / 90.0, (28.5 - p.y) / 5.0), vec2(fp / 90.0, fp / 5.0)); mid = 0.86; }
  else {
    r = fmTap(vec4(0.0, 1024.0, 2048.0, 640.0), vec2((s + 64.0) / 128.0, (40.0 - p.y) / 40.0), vec2(fp / 128.0, fp / 40.0));
    // Surfaces hidden behind nearer relief in the bake take none of it.
    if (o < r.b * 16.0 - 14.0 - 1.2) return -1.0;
    mid = p.y > 32.0 ? 0.66 : 0.76;
  }
  float ao = clamp(mix(1.0, r.r / mid, ${P('hotel', 0)}), 0.55, 1.25);
  float rel = clamp(1.0 + (r.g - 0.5) * 3.0 * ${P('hotel', 1)}, 0.55, 1.6);
  return ao * rel;
}
// Contrast in the mid tones, saturation and warmth, and a shoulder on broad highlights.
// Level of the front for the current viewing angle.
float fmEase = 1.0;
vec3 fmGrade(vec3 c) {
  float l = max(fmLum(c), 1e-4);
  float l2 = mix(l, 0.14 * pow(l / 0.14, ${P('hotel', 2)}), smoothstep(0.02, 0.08, l)) * ${P('hotel2', 0)};
  c = fmSat(c * (l2 / l), ${P('hotel', 3)}) * mix(vec3(1.0), vec3(1.06, 1.0, 0.86), ${P('misc', 1)});
  c = fmRoll(c, 1.3 / max(${P('hotel4', 3)}, 0.1));
  // Ease the broad wash; faint stone keeps its level and stays readable.
  // From across the bay the front merges into one bright mass, so it is eased further.
  float far = mix(1.0, ${P('wash4', 0)}, smoothstep(130.0, 200.0, distance(vLmWorld, cameraPosition)));
  return c * mix(1.0, ${P('wash', 0)} * fmEase * far, smoothstep(0.03, 0.2, fmLum(c)));
}
// A thin line of light that keeps most of its strength when it shrinks below a pixel.
float fmLine(float y, float a, float b, float w) {
  float c = 0.5 * (a + b), hw = 0.5 * (b - a), hw2 = max(hw, w * 0.6);
  return ffIn(y, c - hw2, c + hw2, w) * sqrt(hw / hw2);
}
// Light through a window with a pre-rendered room behind it. Mean near 1.
vec3 fmWin(float k, vec2 g, vec2 size, vec2 sl, float seed, float sheer, float fp) {
  if (fract(seed * 7.31) > 0.5) { g.x = 1.0 - g.x; sl.x = -sl.x; }
  vec3 rc = fmRoom(k, g, size, sl, 2.5, vec2(fp));
  float l = max(fmLum(rc), 0.01);
  vec3 c = mix(vec3(1.0), clamp(rc / l, 0.6, 1.6), 0.4) * pow(l / 0.3, 0.8 * ${P('hotel3', 1)});
  float r2 = lmH(vec2(seed, 7.9));
  float draw = mix(0.15, 0.5, step(0.7, r2)) * sheer;
  float cur = 1.0 - ffIn(g.x, draw, 1.0 - draw, 0.03);
  if (draw > 0.45) cur = 1.0;
  float fold = 0.6 + 0.7 * fmTile(1.0, g * size / 2.5, fp / 2.5).r;
  c = mix(c, vec3(fold * (0.8 + 0.4 * g.y)), cur * min(sheer * 1.5, 1.0));
  c *= 0.7 + 0.3 * smoothstep(0.0, 0.12, min(min(g.x, 1.0 - g.x), 1.0 - g.y));
  return mix(c, vec3(1.0), smoothstep(0.5, 1.5, fp));
}
// Glow of an upper loggia window. g in 0..1 across the opening.
vec3 fmBayGlow(vec2 g, vec2 w) {
  vec2 pg = (g - vec2(0.5, 0.62)) / vec2(0.45, 0.4);
  float bar = max(ffCov(g.x * 3.0, -0.06, 0.06, w.x * 3.0), ffIn(g.y, 0.68, 0.75, w.y));
  bar = max(bar, 1.0 - ffIn(g.x, 0.04, 0.96, w.x) * ffIn(g.y, 0.05, 0.96, w.y));
  vec3 c = ${rgb(255, 222, 160)} * (0.95 + 0.7 * exp(-dot(pg, pg))) * ${P('hotel3', 0)} * ${P('wash3', 1)};
  return mix(c, ${rgb(170, 135, 95)}, bar * 0.75);
}
`;

export const BODY = /* glsl */ `
if (uFmOn > 0.5 && ffK > 0.0) {
  int mode = int(lmU0.x + 0.5);
  float pk = floor(fbK.y + 0.5);
  int fi = int(mod(pk, 64.0));
  float rid = floor(pk / 64.0);
  vec4 fa = fbA[fi], fb = fbB[fi], fc = fbC[fi];
  vec2 fn = vec2(-fa.w, fa.z), rel = ffP.xz - fa.xy;
  vec3 p = vec3(dot(rel, fa.zw), ffP.y, dot(rel, fn));
  vec3 n = vec3(dot(ffN.xz, fa.zw), ffN.y, dot(ffN.xz, fn));
  vec3 v = vec3(dot(ffV.xz, fa.zw), ffV.y, dot(ffV.xz, fn));
  int zone = int(fc.x + 0.5);
  bool loggia = zone >= 1 && zone <= 3;
  float y = p.y, depth = fc.y;
  float kc = clamp(floor((p.x - fb.y) / fb.z + 0.5), 0.0, fb.w - 1.0), dx = p.x - fb.y - kc * fb.z;
  float j = clamp(floor((p.x - fb.y) / fb.z), 0.0, max(fb.w - 2.0, 0.0)), dm = p.x - fb.y - (j + 0.5) * fb.z;
  float h = max(y - ${f(H.base)}, 0.0);
  float w = max(ffPx, 0.02);
  float vary = 0.92 + 0.16 * lmH(vec2(kc + float(fi) * 17.0, 3.1));
  float varyB = lmH(vec2(j + float(fi) * 17.0, 8.7));
  // Seen head-on the whole front is in view, so its wash is held back; along the road only strips show.
  float graze = smoothstep(0.4, 1.2, abs(v.x) / max(-v.z, 0.2));
  float front = mix(${P('wash3', 0)}, 1.0, graze);
  fmEase = mix(${P('wash3', 2)}, 1.0, graze);

  if (mode == 1) {
    int skin = int(lmU0.y + 0.5);
    bool tiles = skin == 17 || (lmU0.w <= 0.0 && y > ${f(H.eave - 0.5)} && vLmColor.r > vLmColor.g * 2.0);
    if (!tiles) {
      float R = fmRelief(ffP, ffPx);
      if (R < 0.0) R = clamp(1.0 + (-n.y * 0.4 + n.x * 0.25) * ${P('hotel', 1)}, 0.6, 1.4) * mix(1.0, ffAO, 0.4 * ${P('hotel', 0)});
      float k = R;
      vec3 C = ffC;
      // Clean stone: most of the fine grime is dropped, dark fittings stay dark.
      float tex = ffTex > 0.6 ? mix(1.0, ffTex, 0.4) : ffTex;
      float face = clamp(n.z, 0.0, 1.0);
      float upLit = 0.72 + 0.28 * face + 0.5 * ffDown - 0.4 * ffUp;
      float mixK = ${P('hotel2', 1)};
      if (zone == 6) {
        if (y > ${f(TUR.top)}) C *= (1.0 + 0.4 * ${P('hotel4', 0)}) * ${P('wash2', 3)};
        else C *= 1.0 + 0.15 * ${P('hotel4', 0)};
      } else if (y < ${f(H.base - 0.03)}) {
        float tb = max(y - ${f(FIT.y)}, 0.0);
        float up = zone == 0 ? 0.0 : exp(-fmSq(dx / (0.45 + tb * 0.2))) * exp(-tb / 4.5) * smoothstep(${f(FIT.y - 0.1)}, ${f(FIT.y + 0.4)}, y);
        C = C * ${P('hotel4', 2)} + ${cl('colLow')} * up * vary * ${P('hotel4', 1)} * tex;
      } else if (y < ${f(H.colTop - 0.04)} || (y < ${f(H.colTop + 0.6)} && p.z < -0.15 && loggia)) {
        float top = max(${f(H.colTop)} - y, 0.0);
        if (loggia) {
          float r = fc.w;
          vec2 q = vec2(dx, p.z + 1.0);
          bool onCol = skin == 3 || skin == 4 || (length(q) < r * 1.75 && max(abs(q.x), abs(q.y)) < r * 1.25 && (h < 0.5 || top < 1.1) && !(ffDown > 0.7 && top < 0.02));
          if (onCol) {
            // A shaft seen from the road: a hot beam climbs the lower third, the upper shaft stands darker
            // than the wall behind, and the capital catches the light of the ceiling.
            vec2 e = normalize(-v.xz + vec2(0.0, 1e-3));
            float across = clamp(dot(q, vec2(e.y, -e.x)) / max(r, 0.3), -1.0, 1.0);
            float core = exp(-fmSq((across + 0.3) / 0.5));
            float flute = 1.0;
            if (skin == 3 || skin == 4) {
              float pxv = min(length(dFdx(vLmWorld)), length(dFdy(vLmWorld)));
              float nearF = 1.0 - smoothstep(0.05, 0.12, pxv);
              float farF = (1.0 - nearF) * (1.0 - smoothstep(0.35, 0.7, pxv));
              flute += 0.28 * nearF * cos(vLmUv.x / 0.24 * 6.2831);
              // Further off, fewer and broader flutes keep the shaft legible.
              flute += 0.5 * farF * cos(across * 7.5 + 0.6);
            }
            float climb = exp(-max(h - 0.6, 0.0) / (${P('hotel5', 0)} * (0.55 + 0.6 * core)));
            vec3 S = ${cl('colUp')} * ${P('hotel5', 1)} * mix(0.55, 1.35, core) * flute;
            S += ${cl('ceil')} * 0.25 * exp(-max(top - 1.0, 0.0) / 1.2) * (0.4 + 0.6 * core) * flute;
            vec3 hotC = ${rgb(255, 234, 200)} * 1.15 * ${P('wash2', 2)} * mix(1.0, flute, 0.8);
            S = mix(S, hotC, clamp(climb * (0.5 + 0.9 * core) * 1.15, 0.0, 1.0));
            if (top < 1.05) S = mix(${cl('colMid')}, ${cl('ceil')} * 1.05, clamp(0.35 + 0.8 * ffDown + 0.3 * core, 0.0, 1.0)) * (1.0 - 0.45 * ffIn(top, 0.8, 1.05, w));
            C = mix(C, S * vary * tex * front, mixK);
            k = mix(1.0, k, 0.2);
          } else if (top < 0.05 || (y > ${f(H.colTop - 0.02)} && p.z < -1.8)) {
            float mid = exp(-fmSq(dm / (fb.z * 0.4)));
            vec3 S = mix(${cl('wall')}, ${cl('ceil')} * 1.15, smoothstep(0.5, 2.5, -p.z) * (0.55 + 0.45 * mid)) * (ffDown < 0.5 ? 0.7 : 1.0);
            C = mix(C, S * tex * front, mixK);
            k = mix(1.0, k, 0.3);
          } else if (h < 1.0 && p.z > -1.3 && p.z < -0.6 && zone == 1) {
            C = mix(C, ${rgb(240, 225, 205)} * (0.75 + 0.35 * exp(-fmSq(dx / 2.0))) * mix(1.0, ${P('wash2', 2)}, 0.8) * tex, mixK);
            k = 1.0;
          } else if (p.z < -1.8) {
            float hw = fc.z * 0.5;
            vec2 bw = vec2(w * 1.5, w);
            // Smooth wash, strongest under the ceiling and around each lit window.
            float g = ${P('hotel2', 2)} * mix(${P('wash', 1)}, 1.0, graze);
            vec3 S = mix(${cl('wallLow')} * 0.62, ${cl('wall')} * 0.8, smoothstep(1.0, 7.0, h)) * mix(${P('wash3', 3)}, 1.0, 0.5 * smoothstep(3.0, 9.0, h));
            S = mix(S, ${cl('ceil')} * 1.15, 0.9 * exp(-max(top - 0.3, 0.0) / 0.9));
            // At grazing angles the columns hide the openings, so the pool of light each window throws
            // on the wall leans toward the strip that stays in view.
            float lean = clamp(v.x / max(-v.z, 0.3), -1.6, 1.6) * (depth - 1.0) * 0.6 * ${P('hotel7', 0)};
            float lx = p.x - lean - fb.y;
            float lj = clamp(floor(lx / fb.z), 0.0, max(fb.w - 2.0, 0.0)), lm = lx - (lj + 0.5) * fb.z;
            float lv = lmH(vec2(lj + float(fi) * 17.0, 8.7));
            vec2 od = max(abs(vec2(lm, y - ${f((BAY.upper + BAY.top) / 2)})) - vec2(hw * 0.7, ${f((BAY.top - BAY.upper) / 2)}), 0.0);
            float pool = exp(-length(od) / 0.45);
            S *= mix(0.8, 1.05, pool) + 0.2 * exp(-top / 1.5);
            S += ${cl('win')} * 0.2 * pool * ${P('hotel7', 1)};
            vec2 sd = vec2(dx, y - ${f(BAY.lamp)});
            S += ${cl('win')} * 0.5 * exp(-dot(sd, sd) / 0.7);
            S *= g * mix(1.0, 0.75 + 0.25 * face + 0.4 * ffDown - 0.3 * ffUp, 0.8) * (0.94 + 0.12 * varyB);
            S *= mix(1.0, R, 0.5);
            // Inside the openings the reveals, shutters and joinery carry the light of the room,
            // so each window still reads at a grazing angle.
            float inUp = ffIn(dm, -hw - 0.03, hw + 0.03, w) * ffIn(y, ${f(BAY.upper - 0.02)}, ${f(BAY.top + 0.02)}, w);
            float inLo = ffIn(dm, -hw - 0.03, hw + 0.03, w) * ffIn(y, ${f(BAY.sill)}, ${f(BAY.head + 0.02)}, w);
            float deep = smoothstep(-depth + 0.01, -depth - 0.06, p.z);
            if (skin == 19) deep = 1.0;
            vec2 gu = vec2((dm + hw) / (2.0 * hw), (y - ${f(BAY.upper)}) / ${f(BAY.top - BAY.upper)});
            vec3 G = fmBayGlow(gu, bw / vec2(2.0 * hw, ${f(BAY.top - BAY.upper)}));
            vec2 gl = vec2(gu.x, (y - ${f(BAY.sill)}) / ${f(BAY.head - BAY.sill)});
            float lb = max(ffCov(gl.x * 3.0, -0.06, 0.06, bw.x * 1.0), ffIn(y, ${f(BAY.transom)}, ${f(BAY.transom + 0.14)}, w));
            vec3 GL = mix(${cl('wallLow')} * 0.4, ${cl('winLow')} * 1.3 * ${P('hotel3', 0)}, step(0.55, varyB)) * (0.7 + 0.5 * gl.y) * (1.0 - 0.5 * lb);
            float lw = hw * 0.65;
            float lUp = ffIn(lm, -lw, lw, bw.x) * ffIn(y, ${f(BAY.upper)}, ${f(BAY.top)}, w);
            float lLo = ffIn(lm, -lw, lw, bw.x + 0.15) * ffIn(y, ${f(BAY.sill + 0.3)}, ${f(BAY.head)}, w + 0.1);
            vec3 LG = fmBayGlow(vec2((lm + lw) / (2.0 * lw), gu.y), bw / vec2(2.0 * lw, ${f(BAY.top - BAY.upper)}));
            vec3 LL = mix(${cl('wallLow')} * 0.4, ${cl('winLow')} * 1.3 * ${P('hotel3', 0)}, step(0.55, lv)) * (0.7 + 0.5 * gl.y) * (1.0 - 0.5 * max(ffCov((lm + lw) / (2.0 * lw) * 3.0, -0.06, 0.06, bw.x * 1.2), ffIn(y, ${f(BAY.transom)}, ${f(BAY.transom + 0.14)}, w)));
            float lk = ${P('hotel7', 2)} * smoothstep(0.3, 1.0, abs(lean));
            S = mix(S, LG, lUp * lk);
            S = mix(S, LL, lLo * lk * 0.7);
            S = mix(S, G, inUp * deep);
            S = mix(S, GL, inLo * deep);
            S *= mix(tex, 1.0, max(max(inUp, inLo) * deep, max(lUp, lLo) * lk));
            C = mix(C * k, S, mixK);
            k = 1.0;
          } else if (p.z > -0.1) C *= 1.05;
        } else if (zone != 0) {
          // End pavilions: uplights on the pilasters and a warm wash between them.
          float beam = exp(-fmSq(dx / (0.5 + h * 0.14)));
          float climb = exp(-max(h - 0.3, 0.0) / (${P('hotel5', 0)} * 1.2));
          vec3 S = mix(${cl('colUp')} * 0.8, ${cl('wing')} * 1.2, 0.3 + 0.7 * beam) * upLit;
          S *= ${P('wash2', 3)} * front;
          S = mix(S, ${rgb(255, 236, 205)} * 1.1 * ${P('wash2', 2)}, clamp(climb * (0.1 + 0.9 * beam) * 1.2, 0.0, 1.0));
          S = mix(S, ${cl('ceil')} * ${P('wash2', 3)}, 0.4 * exp(-top / 1.0));
          S *= mix(1.0, ${P('hotel2', 2)}, 0.5) * vary * tex * mix(1.0, ffOcc, 0.6);
          if (p.z < -0.05) S = mix(S, ${cl('win')} * 0.9 * ${P('hotel3', 0)}, 0.7);
          C = mix(C, S, mixK);
        }
      } else if (y < ${f(H.deck - 0.03)} && zone != 0) {
        // Crisp parallel lines along the architrave moulding, the dentils and the lip of the corona.
        float l1 = fmLine(y, ${f(ENT.arch - 0.05)}, ${f(ENT.frieze + 0.05)}, w);
        float l2 = fmLine(y, ${f(ENT.dentil)}, ${f(ENT.soffit + 0.1)}, w);
        float l3 = fmLine(y, 20.95, 21.35, w);
        float gap = ffIn(y, ${f(ENT.frieze + 0.15)}, ${f(ENT.dentil - 0.2)}, w) + ffIn(y, ${f(H.colTop + 0.2)}, ${f(ENT.arch - 0.12)}, w);
        float g = ${P('hotel2', 3)};
        C = C * ${P('wash', 3)} * max(1.0 - 0.22 * g * gap, 0.5) + ${cl('lip')} * g * (0.4 * l1 + 0.28 * l2 + 0.22 * l3) * (1.0 - 0.7 * ffUp);
        // Spill from the cornice washes up the attic.
        if (y > ${f(H.cornice + 0.1)}) {
          float t = y - ${f(H.cornice + 0.1)};
          C = C * ${P('hotel6', 0)} + ${cl('cornice')} * 0.12 * (${P('hotel6', 0)} - 1.0) * exp(-t / 0.6) * tex;
        }
      } else if (zone == 1 && y >= ${f(H.deck - 0.03)}) {
        float g = ${P('hotel4', 0)};
        if (p.z > -1.0 && p.z <= 0.3 && y < ${f(H.parapet + 0.4)}) C *= 1.0 + 0.7 * g;
        else if (y > ${f(H.eave + 0.03)}) C *= mix(1.0, ${P('hotel6', 1)}, 0.5);
        else if (y > ${f(TER.soffit - 0.03)}) C *= 1.0 + 0.6 * g;
        else {
          float under = max(${f(TER.soffit)} - y, 0.0);
          C *= ${P('hotel5', 2)} * ${P('wash', 2)} * (0.9 + 0.35 * exp(-under / 2.0));
          if (p.z < ${f(TER.wall - 0.05)} && y < ${f(H.deck + 3.5)} && abs(dm) < 1.4) C = mix(C, ${cl('terWin')} * 0.8 * ${P('hotel3', 0)}, step(varyB, ${P('wash2', 0)}) * 0.8);
        }
      } else if (zone != 0 && y < 28.6) {
        C *= (1.0 + 0.3 * ${P('hotel4', 0)}) * mix(1.0, ${P('wash', 2)}, 0.7);
        if (zone == 4 && p.z < -0.05 && y > 25.55 && y < 27.05) C = mix(C, ${cl('terWin')} * 0.9 * ${P('hotel3', 0)}, 0.8);
      }
      ffC = fmGrade(C * k);
    } else ffC = fmSat(ffC, ${P('hotel', 3)}) * ${P('hotel6', 1)} * (0.85 + 0.4 * exp(-max(y - ${f(H.eave)}, 0.0) / 1.5));
  } else if (mode == 2) {
    float sz = floor(fbK.x + 0.5);
    vec2 size = max(vec2(mod(sz, 256.0), mod(floor(sz / 256.0), 256.0)) * 0.05, vec2(0.3));
    float style = floor(sz / 65536.0);
    vec2 g = clamp(vLmUv / size, 0.0, 1.0);
    vec2 sl = v.xy / max(-v.z, 0.25);
    float r1 = lmH(vec2(rid, 1.7)), r2 = lmH(vec2(rid, 5.3)), r3 = lmH(vec2(rid, 9.1));
    float bars = 0.0;
    if (style > 0.5) {
      vec2 cnt = style < 1.5 ? vec2(3.0, 2.0) : style < 2.5 ? vec2(2.0, 3.0) : style < 3.5 ? vec2(3.0, 1.0) : vec2(1.0, 3.0);
      vec2 bw = min(0.06 / size * cnt, vec2(0.25)), bw2 = ffPx / size * cnt;
      bars = max(ffCov(g.x * cnt.x, -bw.x, bw.x, bw2.x), ffCov(g.y * cnt.y, -bw.y, bw.y, bw2.y));
      bars = max(bars, 1.0 - ffIn(vLmUv.x, 0.12, size.x - 0.12, ffPx) * ffIn(vLmUv.y, 0.12, size.y - 0.12, ffPx));
    }
    bool inLoggia = loggia && y > ${f(H.base)} && y < ${f(H.colTop)};
    bool hall = inLoggia && lmU1.x > 0.5;
    float rk = hall ? (r3 < 0.5 ? 14.0 : 4.0) : inLoggia || y < 8.0 ? (r3 < 0.5 ? 5.0 : 14.0) : 12.0 + floor(r3 * 2.0);
    vec3 rm = fmWin(rk, g, size, sl, rid, hall ? 0.3 : lmU0.y, ffPx);
    float gain = ${P('hotel3', 0)};
    vec3 C;
    if (hall) {
      C = fmBayGlow(g, vec2(w) / size) * mix(vec3(1.0), clamp(rm, 0.6, 1.4), 0.4);
      bars *= 0.3;
    } else if (inLoggia) C = mix(${cl('wallLow')} * 0.4, ${cl('winLow')} * 1.3 * gain, step(0.55, varyB)) * (0.7 + 0.5 * g.y) * mix(vec3(1.0), clamp(rm, 0.5, 1.5), 0.5);
    else if (y > ${f(H.eave)} && zone != 6) C = mix(${cl('dormer')} * 0.4, ${cl('terWin')} * (0.5 + 0.5 * r2) * gain, step(r1, 0.5)) * rm;
    else if (y > ${f(H.deck)} && zone != 6) C = mix(${cl('terrace')} * 0.4, ${cl('terWin')} * (0.6 + 0.5 * r2) * gain, step(r1, ${P('wash2', 0)})) * rm;
    else if (y < ${f(H.base)}) C = mix(${cl('base')} * 0.4, ${cl('winLow')} * (0.7 + 0.6 * r2) * gain, step(r1, 0.85)) * rm;
    else C = mix(${cl('frieze')} * 0.4, ${cl('win')} * (0.45 + 0.5 * r2) * gain, step(r1, min(lmU0.z * 1.5, 0.9))) * rm;
    ffC = mix(fmRoll(fmSat(C, ${P('hotel', 3)}), 1.1), fmGrade(ffC), bars);
  } else if (mode == 3) ffC = fmGrade(ffC);
}
`;

export const ROOF = /* glsl */ `
if (uFmOn > 0.5 && ffK > 0.0) {
  int mode = int(lmU0.x + 0.5);
  float y = ffP.y;
  int ri = int(rfK.y + 0.5) - 1;
  bool onRun = (mode == 1 || mode == 9) && ri >= 0 && ri < ${RUNS.length};
  if (onRun && lmU0.w > 0.5) {
    vec4 A = rfA[ri], B = rfB[ri], Q = rfC[ri];
    vec2 d = ffP.xz - A.xy;
    float s = dot(d, A.zw);
    float kc = clamp(floor((s - B.x) / B.y + 0.5), 0.0, B.z), dx = s - B.x - kc * B.y;
    float bk = clamp(floor((s - B.x) / B.y), 0.0, max(B.z - 1.0, 0.0)), bx = s - B.x - (bk + 0.5) * B.y;
    float R = fmRelief(ffP, ffPx);
    if (R < 0.0) R = 1.0;
    vec3 C = ffC * R;
    fmEase = mix(${P('wash3', 2)}, 1.0, smoothstep(0.4, 1.2, abs(dot(ffV.xz, A.zw)) / max(abs(dot(ffV.xz, vec2(-A.w, A.z))), 0.2)));
    if (B.z > 0.5 && y < ${f(Y.c0)}) {
      float onPier = 1.0 - smoothstep(Q.x + 0.02, Q.x + 0.12, abs(dx));
      float face = clamp(dot(ffN.xz, vec2(-A.w, A.z)), 0.0, 1.0);
      vec3 pier = mix(${cl('pier')}, ${cl('pierFoot')}, exp(-max(y - ${f(Y.floor)}, 0.0) / 1.2)) * mix(0.4, 1.0, face) * clamp(ffAlb / 0.5, 0.3, 1.2);
      C = mix(C * ${P('hotel6', 2)}, max(C, pier), onPier * min(${P('hotel3', 2)}, 1.0));
      // Pier uplights fade toward the cornice.
      C *= mix(1.0, ${P('wash4', 1)} * mix(1.0, 0.6, smoothstep(0.5, 3.5, y - ${f(Y.floor)})), onPier);
      if (mode == 9) {
        float oh = Q.y - 0.1, pitch = 2.0 * oh / Q.z;
        float win = ffIn(bx, -oh, oh, ffPx) * ffIn(y, ${f(Y.sill)}, ${f(Y.head)}, ffPx) * ffCov((bx + oh) / pitch, 0.17, 0.83, ffPx / pitch);
        float id = bk + float(ri) * 20.0;
        vec3 W = mix(${cl('upFrieze')} * 0.4, ${cl('upWin')} * (0.7 + 0.8 * lmH(vec2(id, 8.1))) * ${P('hotel3', 3)}, step(lmH(vec2(id, 3.3)), ${P('wash2', 1)}));
        C = mix(C, W, win);
      }
    }
    if (y >= ${f(Y.c0)} || B.z < 0.5) C *= ${P('hotel6', 3)} * mix(1.0, ${P('wash4', 1)}, 0.7);
    if (B.z > 0.5) C += ${cl('pier')} * 0.4 * ${P('hotel5', 3)} * fmLine(y, ${f(Y.c0)}, ${f(Y.c0 + 0.3)}, max(ffPx, 0.02));
    ffC = fmGrade(C);
  } else if (mode == 2) {
    float pk = floor(rfK.y + 0.5);
    vec2 size = max(vec2(mod(pk, 256.0), mod(floor(pk / 256.0), 128.0)) * 0.1, vec2(0.3));
    float id = floor(pk / 32768.0);
    vec2 g = clamp(vLmUv / size, 0.0, 1.0);
    vec2 T = normalize(vec2(lmWorldN.z, -lmWorldN.x) + vec2(1e-5, 0.0));
    vec2 sl = vec2(dot(ffV.xz, T), ffV.y) / max(-dot(ffV, lmWorldN), 0.25);
    vec3 rm = fmWin(12.0 + floor(lmH(vec2(id, 3.9)) * 4.0), g, size, sl, id, lmU0.y, ffPx);
    vec3 C = mix(${cl('upFrieze')} * 0.4, ${cl('upWin')} * (0.7 + 0.8 * lmH(vec2(id, 8.1))) * ${P('hotel3', 3)}, step(lmH(vec2(id, 3.3)), ${P('wash2', 1)})) * rm;
    if (lmU1.z > 0.0) C *= 0.5 * (1.0 - ffCov(vLmUv.y / lmU1.z, 0.5, 1.0, ffPx / lmU1.z)) + 0.1;
    ffC = fmSat(C, ${P('hotel', 3)});
  }
}
`;
