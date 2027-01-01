// Surfaces of the moored fleet, spliced into the kit's prop shader so the fleet adds no program.
// Codes run from 1280 to 1311, clear of the kit and of the stunt patterns.
// vMat = (roughness, metalness, code, par). vExt = (height above water, wear 0..1, seed, cabin light).

export const BASE = 1280;
export const K = { paint: 0, hull: 1, wood: 2, deck: 3, steel: 4, rubber: 5, cloth: 6, glass: 7, lamp: 8, rust: 9, weave: 10, conc: 11, rope: 13, sheet: 14 } as const;

// Stroke glyphs on a 4 x 6 grid, each stroke a run of "xy" points.
const FONT: Record<string, string> = {
  0: '10 30 41 45 36 16 05 01 10', 1: '15 26 20', 2: '05 16 36 45 44 00 40', 3: '05 16 36 45 44 33 13|33 42 41 30 10 01',
  4: '30 36 02 42', 5: '46 06 03 13 33 42 41 30 10 01', 6: '45 36 16 05 01 10 30 41 42 33 13 02', 7: '06 46 10',
  8: '13 04 05 16 36 45 44 33 13 02 01 10 30 41 42 33', 9: '01 10 30 41 45 36 16 05 04 13 33 44', R: '00 06 36 45 44 33 03|23 40', C: '45 36 16 05 01 10 30 41',
};
const strokes: string[] = [], spans: string[] = [];
for (const g of Object.values(FONT)) {
  const from = strokes.length;
  for (const run of g.split('|')) {
    const pts = run.split(' ');
    for (let i = 1; i < pts.length; i++) strokes.push(`vec4(${[...pts[i - 1]!, ...pts[i]!].map((c) => `${c}.0`).join(', ')})`);
  }
  spans.push(`ivec2(${from}, ${strokes.length})`);
}

const HEAD = /* glsl */ `
float rbForm = 1.0, rbSpec = 1.0, rbGlow = 0.0;
struct RbS { vec3 rel; vec2 n; float r; };
vec3 rbLin(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
float rbL(float d, float w, float f) { return clamp((w - abs(d)) / f + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / f); }
float rbE(float x, float p) { return (0.5 - abs(fract(x / p) - 0.5)) * p; }
float rbIn(float d, float f) { return clamp(0.5 - d / f, 0.0, 1.0); }
const vec4 rbSeg[${strokes.length}] = vec4[${strokes.length}](${strokes.join(', ')});
const ivec2 rbSpan[${spans.length}] = ivec2[${spans.length}](${spans.join(', ')});
float rbD(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, e = b - a; return length(q - e * clamp(dot(q, e) / dot(e, e), 0.0, 1.0)); }
// Coverage of one glyph in a cell h metres tall and 0.8 h wide; f is the pixel size in metres.
float rbGlyph(int g, vec2 p, float h, float f) {
  float u = h / 7.6, k = f / u;
  vec2 q = p / u - vec2(1.0, 0.8);
  float d = 9.0;
  if (k < 5.0) for (int i = rbSpan[g].x; i < rbSpan[g].y; i++) d = min(d, rbD(q, rbSeg[i].xy, rbSeg[i].zw));
  float v = rbL(d, 0.62, max(k, 0.3));
  float box = step(0.0, q.x) * step(q.x, 4.0) * step(0.0, q.y) * step(q.y, 6.0);
  return mix(v, 0.42 * box, smoothstep(2.5, 5.0, k));
}
int rbDigit(float seed, float i) { return i < 0.5 ? 2 + int(tsH2(vec2(seed * 3.1, 0.5)) * 3.99) : int(tsH2(vec2(seed * 3.1, i + 0.5)) * 9.99); }
// Three digits from the origin, h tall.
float rbNum(vec2 p, float h, float f, float seed) {
  float w = h * 0.8, i = floor(p.x / w);
  if (i < 0.0 || i > 2.0 || p.y < 0.0 || p.y > h) return 0.0;
  return rbGlyph(rbDigit(seed, i), vec2(p.x - i * w, p.y), h, f);
}
`;

const SCAN_LIB = /* glsl */ `
RbS rbTap(int id, vec2 m, vec2 dx, vec2 dy, float k) {
  vec4 t0 = PBR_T[id * 4], t2 = PBR_T[id * 4 + 2];
  float l = mod(t0.w, 64.0), sc = PBR_T[id * 4 + 1].w, on = pbrState.x;
  vec2 q = m * sc, gx = dx * sc, gy = dy * sc;
  RbS o;
  vec3 a = clamp(1.0 + (textureGrad(pbrAlbedo, vec3(q, l), gx, gy).rgb * t0.rgb - 1.0) * k, 0.3, 2.2);
  o.rel = mix(vec3(1.0), mix(vec3(dot(a, vec3(0.333))), a, 0.4), on);
  vec4 d = textureGrad(pbrData, vec3(q, l), gx, gy);
  o.n = (d.xy * 2.0 - 1.0) * on; o.r = (d.z - t2.y) * on;
  return o;
}
RbS rbWood(vec2 m, vec2 dx, vec2 dy) { return rbTap(PBR_TIMBER, m, dx, dy, 1.4); }
RbS rbGrain(vec2 m, vec2 dx, vec2 dy) { RbS o = rbTap(PBR_TIMBER_GRAIN, m.yx, dx.yx, dy.yx, 1.4); o.n = o.n.yx; return o; }
RbS rbPaint(vec2 m, vec2 dx, vec2 dy) { return rbTap(PBR_PAINT, m, dx, dy, 1.0); }
RbS rbMetal(vec2 m, vec2 dx, vec2 dy) { return rbTap(PBR_PAINTED_METAL, m, dx, dy, 1.3); }
RbS rbCloth(vec2 m, vec2 dx, vec2 dy) { return rbTap(PBR_FABRIC, m, dx, dy, 1.2); }
RbS rbConc(vec2 m, vec2 dx, vec2 dy) { return rbTap(PBR_CONCRETE, m, dx, dy, 1.2); }
RbS rbWorn(vec2 m, vec2 dx, vec2 dy) { return rbTap(PBR_PLASTER_WEATHERED, m, dx, dy, 1.2); }
`;
const SCAN_NONE = /* glsl */ `
RbS rbNone(vec2 m, vec2 dx, vec2 dy) { vec4 g = textureGrad(uGrain, m / 1.7, dx / 1.7, dy / 1.7); RbS o; o.rel = vec3(0.85 + 0.32 * g.r); o.n = (g.gb - 0.5) * 0.5; o.r = 0.0; return o; }
#define rbWood rbNone
#define rbGrain rbNone
#define rbPaint rbNone
#define rbMetal rbNone
#define rbCloth rbNone
#define rbConc rbNone
#define rbWorn rbNone
`;

const BODY = /* glsl */ `
  int id = int(code) - ${BASE}; emode = 0; pid = 10;
  alb = rbLin(vColor.rgb);
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  vec2 fa = abs(dx) + abs(dy) + 1e-4;
  float fp = sqrt(length(dx) * length(dy)) + 1e-4;
  // The seed is hashed, so it must not drift across a triangle.
  float hW = vExt.x, wear = vExt.y, seed = floor(vExt.z * 4.0 + 0.5) * 0.25, cabin = vExt.w, par = vMat.w;
  vec3 nV = normalize(vNormal), nW = (vec4(nV, 0.0) * viewMatrix).xyz;
  float up = nW.y, side = 1.0 - smoothstep(0.5, 0.8, abs(up));
  float close = 1.0 - smoothstep(0.008, 0.035, fp), mid1 = 1.0 - smoothstep(0.03, 0.12, fp);
  vec2 wq = uv + seed * 5.17;
  vec4 M1 = textureGrad(uMacro, wq / 9.0, dx / 9.0, dy / 9.0);
  vec4 M2 = textureGrad(uMacro, wq / 2.3 + 0.37, dx / 2.3, dy / 2.3);
  float form = 1.0, wetK = 1.0;
  // Paint in the open fades toward grey.
  float lum = dot(alb, vec3(0.3, 0.59, 0.11));
  vec3 dirt = vec3(0.11, 0.095, 0.075);

  if (id == 0) {
    // Painted joinery and fittings.
    RbS s = rbPaint(wq, dx, dy);
    alb = mix(alb, vec3(lum), 0.06 + 0.14 * wear * M1.r) * mix(vec3(1.0), s.rel, 0.7) * (0.92 + 0.14 * M1.r);
    rgh = clamp(rgh + s.r * 0.5 + (M2.a - 0.5) * 0.15, 0.35, 1.0); bmp = s.n * 0.5;
    if (par > 0.5 && par < 1.5) {
      // Roof: panel seams and pooled grime.
      float j = max(rbL(rbE(uv.x, 1.3), 0.008, fa.x), rbL(rbE(uv.y, 1.25), 0.006, fa.y));
      alb *= 1.0 - 0.35 * j;
      float gr = smoothstep(0.45, 0.85, M1.a * 0.6 + M2.a * 0.5);
      alb = mix(alb, alb * vec3(0.62, 0.6, 0.55), gr * (0.35 + 0.4 * wear));
      rgh = max(rgh, 0.6); rbSpec = 0.6;
    } else if (par > 1.5 && par < 2.5) {
      // Anti-slip deck paint.
      alb *= (1.0 + grain * 0.35 * close) * (0.85 + 0.3 * M2.a); rgh = 0.85; rbSpec = 0.4;
    } else {
      float st = smoothstep(0.55, 0.9, textureGrad(uMacro, vec2(wq.x / 3.0, wq.y / 7.0), dx / 4.0, dy / 4.0).g) * side;
      float heavy = par > 2.5 ? 1.0 : 0.0;
      alb = mix(alb, alb * vec3(0.6, 0.55, 0.48), st * (0.2 + 0.35 * wear + 0.35 * heavy));
      if (heavy > 0.5) {
        float rust = smoothstep(0.7, 0.9, M2.a + M1.g * 0.25);
        alb = mix(alb, vec3(0.16, 0.07, 0.03), rust * 0.6);
      }
    }
  } else if (id == 1) {
    // Hull. par 0 painted planks, 1 smooth, 2 weathered timber, 3 worn steel. 4 to 8 carry the bumboat livery laid out in tools/fleet.py.
    float reg = 0.0, ink = 0.0, f = max(fp, 0.002);
    if (par > 5.5) {
      // Lower hull: the vertex colour is the bow panel's.
      vec3 panel = alb, white = vec3(0.68, 0.66, 0.6), red = panel.g > panel.r ? vec3(0.4, 0.03, 0.022) : vec3(0.55, 0.32, 0.03);
      alb = vec3(0.03, 0.027, 0.028);
      if (par < 7.5) {
        // Distance aft of the bow; the panel ends in a notch with a long lower sweep.
        float a = par < 6.5 ? uv.x + 7.0 : -1.0, y = uv.y;
        float edge = y < 0.36 ? mix(3.1, 2.5, clamp((y - 0.06) / 0.3, 0.0, 1.0)) : mix(2.5, 2.78, clamp((y - 0.36) / 0.2, 0.0, 1.0));
        float d = max(a - edge, max(0.05 - y, y - 0.56));
        alb = mix(alb, white, rbIn(d, f));
        alb = mix(alb, red, rbIn(max(a - edge + 0.07, max(0.07 - y, y - 0.54)), f));
        alb = mix(alb, white, rbIn(max(a - edge + 0.15, max(0.1 - y, y - 0.47)), f));
        alb = mix(alb, panel, rbIn(max(a - edge + 0.2, max(0.12 - y, y - 0.45)), f));
        if (par < 6.5) {
          vec2 e = (vec2(a, y) - vec2(1.55, 0.285)) / vec2(0.36, 0.145);
          float o = (length(e) - 1.0) * 0.15;
          alb = mix(alb, vec3(0.01), rbIn(o - 0.025, f));
          alb = mix(alb, vec3(0.8, 0.78, 0.72), rbIn(o, f));
          alb = mix(alb, vec3(0.008), rbIn((length(e + vec2(0.1, 0.0)) - 0.58) * 0.15, f));
        } else alb = mix(alb, vec3(0.025, 0.04, 0.18), rbIn(abs(uv.x) - 0.1, f));
      }
      if (par < 6.5) {
        // Draught marks and a load-line triangle.
        float mx = uv.x - (uv.x < 1.4 ? -0.6 : 3.4);
        ink = rbL(mx, 0.018, f) * step(0.12, uv.y) * step(uv.y, 0.48);
        ink = max(ink, rbL(rbE(uv.y - 0.14, 0.15), 0.016, f) * step(0.0, mx) * step(mx, 0.12) * step(0.1, uv.y) * step(uv.y, 0.5));
        vec2 t = uv - vec2(0.9, 0.14);
        ink = max(ink, rbL(min(rbD(t, vec2(-0.13, 0.0), vec2(0.13, 0.0)), min(rbD(t, vec2(-0.13, 0.0), vec2(0.0, 0.14)), rbD(t, vec2(0.13, 0.0), vec2(0.0, 0.14)))), 0.015, f));
      } else if (par > 7.5) ink = rbNum(uv - vec2(-0.36, 0.24), 0.3, f, seed);
      lum = dot(alb, vec3(0.3, 0.59, 0.11));
      par = 0.0;
    } else if (par > 3.5) {
      float h = 0.22, w = h * 0.8;
      vec2 q = vec2(par > 4.5 ? -2.3 - uv.x : uv.x + 2.3 + w * 5.6, uv.y - 0.09);
      if (q.y > 0.0 && q.y < h && q.x > 0.0) {
        if (q.x < 2.0 * w) { float i = floor(q.x / w); reg = rbGlyph(10 + int(i), vec2(q.x - i * w, q.y), h, f); }
        else reg = rbNum(q - vec2(2.6 * w, 0.0), h, f, seed);
      }
      par = 0.0;
    }
    float old = par > 1.5 ? 1.0 : 0.0, w = clamp(wear + old * 0.45, 0.0, 1.2);
    alb = mix(alb, vec3(lum) * 1.05, (0.05 + 0.1 * old) * w * M1.r) * (0.95 + 0.12 * M1.r);
    // Fresh livery keeps its saturation.
    alb = max(mix(vec3(lum), alb, 1.0 + 0.15 * (1.0 - old)), 0.0);
    if (par < 0.5 || (par > 1.5 && par < 2.5)) {
      float bw = par > 1.5 ? 0.2 : 0.16, row = floor(uv.y / bw), cy = uv.y / bw - row, rh = tsH2(vec2(row, seed));
      float k = 1.0 - smoothstep(bw * 0.2, bw * 0.8, fa.y);
      RbS s = rbGrain(vec2(uv.x + rh * 4.0, uv.y), dx, dy);
      float gap = mix(0.06, rbL(min(cy, 1.0 - cy) * bw, 0.006, fa.y), k);
      alb *= mix(vec3(1.0), s.rel, 0.2 + 0.6 * old) * mix(1.0, 0.93 + 0.14 * rh, k * (0.6 + 0.9 * old));
      alb *= 1.0 - (0.26 + 0.4 * old) * gap;
      bmp = s.n * (0.25 + 0.75 * old) + vec2(0.0, (cy - 0.5) * (0.25 + 0.25 * old) * k);
      if (old > 0.5) alb = mix(alb, vec3(0.09, 0.065, 0.045) * s.rel, smoothstep(0.62, 0.8, M2.a * 0.7 + M1.a * 0.4) * 0.75);
    } else {
      RbS s; if (old > 0.5) s = rbWorn(wq, dx, dy); else s = rbPaint(wq, dx, dy);
      alb *= mix(vec3(1.0), s.rel, 0.5 + 0.5 * old); bmp = s.n * 0.4;
      if (old > 0.5) {
        float st = smoothstep(0.5, 0.85, textureGrad(uMacro, vec2(wq.x / 2.5, wq.y / 6.0), dx / 3.0, dy / 3.0).g);
        alb = mix(alb, vec3(0.17, 0.075, 0.03), st * 0.5 + smoothstep(0.7, 0.85, M2.a) * 0.4);
      }
    }
    // Rub marks from fenders and quay walls, and silt rising from the waterline.
    float rub = tsScuff(uv + seed, 2.2, 0.3, 0.4, 0.05, 0.5 + 0.3 * w, seed) * mid1;
    alb = mix(alb, lum > 0.15 ? alb * 0.5 : vec3(0.16, 0.15, 0.14), rub * (0.22 + 0.25 * old));
    alb = mix(alb, vec3(0.015, 0.013, 0.012), reg);
    alb = mix(alb, vec3(0.62, 0.6, 0.55), ink * 0.85);
    float silt = 1.0 - smoothstep(0.05, 0.25 + 0.2 * M1.a + 0.1 * w, hW + (M2.a - 0.5) * 0.15);
    alb = mix(alb, mix(alb, dirt, 0.5), silt * 0.45);
    rgh = clamp(rgh + (M2.a - 0.5) * 0.25 + silt * 0.2 + old * 0.15, 0.4, 1.0);
  } else if (id == 2) {
    // Varnished or bare timber members.
    RbS s = rbGrain(wq, dx, dy);
    alb *= s.rel * (0.88 + 0.24 * M1.r);
    alb = mix(alb, vec3(lum) * vec3(1.1, 1.05, 1.0) * 1.2, wear * 0.2 * M2.a);
    bmp = s.n * 0.7; rgh = clamp(rgh + s.r * 0.5 + (M1.a - 0.5) * 0.15, 0.32, 1.0);
  } else if (id == 3) {
    // Boarded decks and cladding.
    float bw = 0.15, row = floor(uv.y / bw), cy = uv.y / bw - row, rh = tsH2(vec2(row, seed + 2.0));
    float bl = 2.6 + 1.8 * rh, al = uv.x / bl + rh * 7.0, seg = floor(al), cx = al - seg, bh = tsH2(vec2(seg, row + seed));
    float k = 1.0 - smoothstep(bw * 0.25, bw * 0.9, fa.y);
    RbS s = rbGrain(vec2(uv.x + bh * 5.0, uv.y * 0.8 + bh), dx, dy);
    vec3 tone = mix(alb, vec3(lum) * 1.1, 0.1 + 0.35 * fract(bh * 13.7) * (0.5 + wear)) * (0.82 + 0.34 * bh);
    alb = mix(alb, tone, k) * s.rel * (0.88 + 0.22 * M1.r);
    float gap = mix(0.1, max(rbL(min(cy, 1.0 - cy) * bw, 0.007, fa.y), rbL(min(cx, 1.0 - cx) * bl, 0.006, fa.x)), k);
    alb *= 1.0 - 0.65 * gap; ao *= 1.0 - 0.5 * gap;
    bmp = s.n + vec2(0.0, (cy - 0.5) * 0.4 * k); rgh = clamp(rgh + s.r * 0.5, 0.6, 1.0); rbSpec = 0.6;
  } else if (id == 4) {
    RbS s = rbMetal(wq, dx, dy);
    alb *= mix(vec3(1.0), s.rel, 0.6) * (0.9 + 0.2 * M1.r); rgh = clamp(rgh + s.r + 0.05, 0.3, 1.0); bmp = s.n * 0.4;
  } else if (id == 5) {
    // Tyres and fenders, chalked by the sun.
    alb = alb * (0.85 + 0.4 * M2.a) + vec3(0.025, 0.024, 0.022) * smoothstep(0.3, 0.9, M1.a * 0.6 + up * 0.4);
    alb *= 1.0 + grain * 0.4 * close; rgh = 0.65; rbSpec = 0.9;
  } else if (id == 6) {
    // Canvas with stitched seams, creases and mildew.
    RbS s = rbCloth(wq, dx, dy);
    float seam = rbL(rbE(uv.x, 1.2), 0.012, fa.x);
    float cr = sin(uv.x * 7.0 + uv.y * 4.0 + M2.r * 9.0) * 0.5 + sin(uv.x * 3.1 - uv.y * 5.3 + M1.r * 8.0) * 0.5;
    bmp = s.n * 0.6 + vec2(cr, -cr) * 0.18 * mid1; rgh = 0.88; rbSpec = 0.4; form = 0.6;
    if (par > 0.5) {
      // Nylon life jackets with dark webbing.
      alb *= mix(vec3(1.0), s.rel, 0.5) * (1.0 - 0.6 * rbL(rbE(uv.y, 0.2), 0.012, fa.y));
      rbGlow = 0.05; form = 0.5;
    } else {
      alb = mix(alb, vec3(lum), 0.1 + 0.15 * wear) * s.rel * (0.9 + 0.18 * M1.r) * (1.0 - 0.2 * seam) * (1.0 + cr * 0.06 * mid1);
      alb = mix(alb, alb * vec3(0.66, 0.66, 0.62), smoothstep(0.55, 0.9, M2.a * 0.6 + M1.a * 0.5) * (0.25 + 0.4 * wear));
      rbGlow = up < -0.2 ? 0.12 : 0.0;
    }
  } else if (id == 7) {
    // Glazing with a dim interior and dust at the foot.
    float pane = tsH2(floor(uv / vec2(0.65, 1.0)) + seed);
    alb = alb * (0.8 + 0.4 * pane) * mix(0.7, 1.3, fract(uv.y)) + vec3(0.02) * smoothstep(0.5, 0.9, M2.a);
    rgh = 0.15 + 0.15 * M2.a; met = 0.2; form = 0.3;
    em = vec3(1.0, 0.7, 0.4) * (0.15 + 0.35 * pane) * uNight * cabin;
  } else if (id == 8) {
    vec3 c = alb;
    alb = c; rgh = 0.6;
    em = c * par * mix(0.08, 1.1, uNight); form = 0.6;
  } else if (id == 9) {
    // Working steel: plate seams, rust runs and flaking.
    RbS s = rbMetal(wq, dx, dy);
    vec2 cs = vec2(2.4, 1.2), c = uv / cs, ci = floor(c), cf = (c - ci) * cs;
    float ph = tsH2(ci + seed);
    float j = max(rbL(min(cf.x, cs.x - cf.x), 0.01, fa.x), rbL(min(cf.y, cs.y - cf.y), 0.01, fa.y)) * mid1;
    float st = smoothstep(0.45, 0.85, textureGrad(uMacro, vec2(wq.x / 3.0, wq.y / 7.0), dx / 4.0, dy / 4.0).g) * side;
    float flake = smoothstep(0.62, 0.8, M2.a * 0.65 + M1.a * 0.45 + wear * 0.1);
    alb = mix(alb, vec3(lum), 0.2) * s.rel * (0.88 + 0.22 * ph) * (1.0 - 0.3 * j);
    alb = mix(alb, vec3(0.16, 0.07, 0.03) * s.rel, clamp(st * 0.45 + flake * 0.7, 0.0, 0.85));
    rgh = clamp(rgh + s.r + flake * 0.2, 0.5, 1.0); met *= 1.0 - flake; bmp = s.n * 0.7;
  } else if (id == 10) {
    // Woven matting.
    vec2 c = uv / 0.06, ci = floor(c), cf = fract(c);
    float k = 1.0 - smoothstep(0.015, 0.05, fp), o = mod(ci.x + ci.y, 2.0);
    float strand = o > 0.5 ? sin(cf.x * 3.1416) : sin(cf.y * 3.1416);
    float panel = tsH2(floor(uv / vec2(1.0, 1.5)) + seed);
    RbS s = rbCloth(wq * 0.7, dx * 0.7, dy * 0.7);
    alb *= s.rel * (0.85 + 0.25 * panel) * (0.85 + 0.28 * M1.r) * mix(1.0, 0.75 + 0.4 * strand, k);
    alb *= 1.0 - 0.3 * rbL(rbE(uv.x, 1.0), 0.012, fa.x);
    alb = mix(alb, alb * 0.55, smoothstep(0.55, 0.9, M1.a) * 0.6);
    bmp = s.n + (cf - 0.5) * k; rgh = 0.9; rbSpec = 0.3;
  } else if (id == 11) {
    RbS s = rbConc(wq, dx, dy);
    alb *= s.rel * (0.88 + 0.22 * M1.r) * (1.0 - 0.5 * rbL(rbE(uv.x, 4.0), 0.012, fa.x));
    alb = mix(alb, alb * vec3(0.62, 0.6, 0.55), smoothstep(0.5, 0.9, M1.g) * side * 0.6);
    bmp = s.n; rgh = 0.9;
  } else if (id == 13) {
    alb *= 0.85 + 0.3 * M2.a; rgh = 0.9; form = 0.5;
  } else {
    // Corrugated sheet.
    float ph = uv.x / 0.12 * 6.2832, k = 1.0 - smoothstep(0.03, 0.1, fa.x);
    RbS s = rbMetal(wq, dx, dy);
    alb *= s.rel * (1.0 + 0.15 * sin(ph) * k) * (0.85 + 0.3 * M1.r);
    alb = mix(alb, vec3(0.15, 0.07, 0.035), smoothstep(0.6, 0.85, M1.g * 0.6 + M2.a * 0.5) * 0.6);
    bmp = vec2(cos(ph) * 0.8 * k, 0.0);
  }
  if (id != 8 && id != 7) {
    float wet = (1.0 - smoothstep(0.02, 0.14 + 0.1 * M1.r, hW + (M2.a - 0.5) * 0.1)) * wetK;
    float weed = 1.0 - smoothstep(0.0, 0.07, hW + (M2.a - 0.5) * 0.08);
    alb = mix(alb, alb * 0.7, wet);
    alb = mix(alb, vec3(0.045, 0.05, 0.03), weed * 0.6);
    rgh = mix(rgh, 0.4, wet);
    // Warm cabin light after dark.
    em += alb * vec3(1.0, 0.72, 0.42) * cabin * uNight * 0.5;
  }
  // Form from the normal and baked occlusion, so hulls and cabins keep depth in flat light.
  float rim = smoothstep(0.0, 0.7, abs(dot(nV, normalize(vViewPosition))));
  rbForm = mix(1.0, mix(0.9, 1.08, smoothstep(-0.8, 0.7, up)) * mix(0.94, 1.0, rim), form) * mix(1.0, ao, 0.2);
  // Daylight bounced off the water onto hull sides and into cabins.
  rbGlow = (rbGlow + 0.05 * min(cabin, 1.0) * (1.0 - ao) + (id == 1 ? 0.13 : id == 5 ? 0.1 : 0.07) * side) * (1.0 - uNight);
  ao = mix(0.52, 1.0, ao);
#ifdef SR_LIT
  srPuddleMask = 0.0;
#endif
`;

const FROM = 'vec4 mac2f = vec4(0.5);', TO = 'if (emode > 0) {', LIT = 'vec3 Vv = normalize(vViewPosition);';

/** Adds the fleet's surfaces ahead of every other pattern in the kit's prop shader. */
export function fleetShader(src: string): string {
  const a = src.indexOf(FROM), b = src.indexOf(TO), main = src.search(/void main\s*\(\s*\)/);
  if (a < 0 || b < a || main < 0 || main > a) return src;
  const lib = src.includes('PbrSample pbrSample(') && !src.includes('#define PBR_ONE_SAMPLER');
  const i = a + FROM.length;
  const out = src.slice(0, main) + HEAD + (lib ? SCAN_LIB : SCAN_NONE) + src.slice(main, i) + `\nif (code > ${BASE - 0.5} && code < ${BASE + 31.5}) {${BODY}} else {\n` + src.slice(i, b) + '\n}\n' + src.slice(b);
  return out.replace(LIT, () => `reflectedLight.directDiffuse *= rbForm; reflectedLight.indirectDiffuse *= rbForm; reflectedLight.directSpecular *= rbForm * rbSpec; reflectedLight.indirectSpecular *= rbForm * rbSpec; reflectedLight.indirectDiffuse += reflectedLight.indirectDiffuse * rbGlow * 6.0;\n  ${LIT}`);
}
