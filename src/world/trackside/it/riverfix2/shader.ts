// Surfaces of the river course floats, the jetty deck and the quay, added inside the stunt patterns
// so they share its scans and add no program. Codes 280–284 lie in the unused end of the stunt range.

const B = 280;
export const R = { float: B, deck: B + 1, rubble: B + 2, granite: B + 3, fit: B + 4 } as const;

const LIB = /* glsl */ `
// Nearest and second nearest stone centres. Returns (edge distance, hash, offset from centre).
vec4 rfStones(vec2 p) {
  vec2 c = floor(p), f = p - c, best = vec2(0.0), bc = vec2(0.0);
  float d1 = 9.0, d2 = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j)), k = c + o;
    vec2 r = o + 0.15 + 0.7 * vec2(tsH2(k), tsH2(k + 17.3)) - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; best = r; bc = k; } else if (d < d2) d2 = d;
  }
  return vec4(sqrt(d2) - sqrt(d1), tsH2(bc + 5.1), best);
}
`;

/** Goes ahead of the last branch of the stunt patterns and reads its locals. */
const BODY = /* glsl */ `} else if (id >= 24 && id <= 28) {
    float x = uv.x, y = uv.y;
    float afar = smoothstep(25.0, 110.0, dist);
    if (id == 24 || id == 28) {
      // Moulded course float. The tide stain stays at the waterline and the colour firms up with distance.
      float lum = dot(alb, vec3(0.3, 0.59, 0.11));
      alb = max(mix(vec3(lum), alb, 0.95 + 0.18 * afar), vec3(0.0)) * (0.92 + 0.14 * M2.a) * (1.0 + grain * 0.12 * close);
      float damp = 1.0 - smoothstep(0.03, 0.16, hW + (M2.a - 0.5) * 0.08);
      alb *= 1.0 - 0.4 * damp * (1.0 - afar);
      rgh = mix(0.55, 0.35, damp);
      em = alb * par * mix(0.15, 1.0, afar) * mix(1.0, 0.5, uNight);
      wet = 0.0; afloat = false; form = mix(1.0, 0.4, afar); snSpec = 0.7;
    } else if (id == 25) {
      // Jetty deck. uv = (across from the centre, along), sz = (half width, distance from the open mouth). par 0 boards, 1 granite.
      float hw = sz.x, mouth = sz.y, e = hw - abs(x), gap = 0.0, tone = 1.0;
      vec3 base = alb;
      if (par < 0.5) {
        // Boards laid across the walkway, in bays between steel bearers.
        float bay = floor(y / 4.0), bh = tsH2(vec2(bay, 3.0));
        gap = snBoards(vec2(x + bh * 3.0, y), dx.yx, dy.yx, 0.3, bay, alb, rgh, bmp, ao);
        bmp = bmp.yx;
        tone = clamp(dot(alb, vec3(0.333)) / max(dot(base, vec3(0.333)), 1e-3), 0.4, 1.6);
        alb *= 0.8 + 0.4 * bh;
        // Weathered grey patches and a worn track down the middle.
        alb = mix(alb, vec3(dot(alb, vec3(0.333))) * vec3(1.04, 1.0, 0.95), 0.45 * smoothstep(0.4, 0.75, M1.g));
        float joint = snL(snE(y, 4.0), 0.1, fa.y);
        alb = mix(alb, vec3(0.03, 0.031, 0.033), joint * 0.92); gap = max(gap, joint);
      } else {
        // Granite slabs in a running bond, banded with darker stone every few metres.
        vec2 cs = vec2(1.5, 0.75);
        float row = floor(y / cs.y);
        vec2 c = vec2(x / cs.x + mod(row, 2.0) * 0.5, y / cs.y), ci = floor(c), f = c - ci;
        float h = tsH2(ci + 7.0);
        SnS s = snConc(uv + h * 7.0, dx, dy);
        vec2 e2 = min(f, 1.0 - f) * cs;
        gap = max(snL(e2.x, 0.02, fa.x), snL(e2.y, 0.02, fa.y));
        tone = mix(1.0, dot(s.rel, vec3(0.333)), 1.0) * (0.74 + 0.5 * h);
        float band = snIn(mod(y, 4.5), 0.0, 1.5, fa.y);
        float spine = snL(x, 0.3, fa.x);
        alb *= tone * mix(1.0, 0.55, max(band, spine * 0.8)) * (1.0 - 0.65 * gap);
        ao *= 1.0 - 0.4 * gap;
        bmp = s.n * 0.8 + (1.0 - smoothstep(vec2(0.0), vec2(0.03), e2)) * sign(f - 0.5) * 0.6 * mid1;
      }
      alb *= 0.86 + 0.28 * M1.r;
      // Darker margin boards and a worn safety line.
      float margin = 1.0 - smoothstep(0.55 - fa.x, 0.55 + fa.x, e);
      alb *= mix(1.0, 0.55, margin);
      // A dark nosing board follows the open mouth.
      float nose = 1.0 - smoothstep(0.7 - fa.x - 0.05, 0.7 + fa.x + 0.05, mouth);
      alb *= mix(1.0, 0.5, nose);
      float wearN = smoothstep(0.55, 0.9, M2.a * 0.7 + M1.r * 0.4 + grain * 0.4);
      float line = snL(e - 0.72, 0.09, fa.x) * (1.0 - gap * 0.7) * (1.0 - 0.4 * wearN);
      alb = mix(alb, vec3(0.62, 0.42, 0.08) * mix(1.0, tone, 0.5), line * 0.85);
      // Damp where the river laps over the open ends.
      float wetK = 1.0 - smoothstep(0.2, 1.6 + 1.2 * M1.r, mouth + (M2.g - 0.5) * 1.2);
      float patchy = smoothstep(0.62, 0.85, M1.a * 0.6 + M2.r * 0.5) * 0.5;
      float dk = max(wetK, patchy);
      alb *= 1.0 - 0.35 * dk;
      rgh = mix(0.9, 0.7, dk); snSpec = mix(0.2, 0.4, dk); bmp *= 0.6; form = 0.5;
      wet = 0.0; afloat = false;
    } else if (id == 26) {
      // Random rubble quay wall with a tidal band. uv in metres.
      vec2 sc = vec2(2.4, 3.4);
      vec2 warp = (textureGrad(uMacro, uv / 1.3, dx / 1.3, dy / 1.3).rg - 0.5) * 0.5;
      vec4 st = rfStones(uv * sc + seed + warp);
      float k = 1.0 - smoothstep(0.06, 0.25, fp);
      SnS s = snConc(uv * 1.3 + st.y * 5.0, dx * 1.3, dy * 1.3);
      float mortar = (1.0 - smoothstep(0.03, 0.1 + fp * 2.5, st.x)) * k;
      vec3 tone = mix(vec3(1.1, 1.0, 0.88), vec3(0.9, 0.98, 1.08), fract(st.y * 7.7)) * (0.62 + 0.75 * st.y);
      alb *= mix(vec3(1.0), tone, k) * mix(vec3(1.0), s.rel, 0.8) * (0.85 + 0.3 * M1.r);
      alb = mix(alb, alb * 0.4, mortar * 0.8);
      float runs = smoothstep(0.55, 0.9, textureGrad(uMacro, vec2(wq.x / 5.0, wq.y / 12.0), dx / 8.0, dy / 8.0).g);
      alb *= 1.0 - 0.2 * runs;
      float t = hW + (M1.r - 0.5) * 0.5 + (M2.a - 0.5) * 0.25;
      float tide = (1.0 - smoothstep(0.5, 1.1, t)) * side;
      alb = mix(alb, alb * vec3(0.42, 0.45, 0.34), tide * 0.85);
      ao *= 1.0 - 0.25 * mortar;
      bmp = s.n + (-st.zw) * 0.6 * k;
      rgh = mix(0.9, 0.6, tide); snSpec = 0.5; form = 0.7;
      wet = 0.0; afloat = false;
    } else {
      // Dressed granite in courses. par is the course height; below zero it is the riser height of a flight of steps.
      if (par < 0.0) {
        float rh = -par, r = fract(y / rh), k = floor(y / rh);
        float bx = x / 1.4 + tsH2(vec2(k, 4.0)), h = tsH2(vec2(floor(bx), k));
        SnS s = snConc(uv + h * 7.0, dx, dy);
        float j = snL(snE(bx * 1.4, 1.4), 0.012, fa.x);
        alb *= mix(vec3(1.0), s.rel, 0.7) * (0.85 + 0.3 * h) * (0.9 + 0.2 * M1.r) * (1.0 - 0.5 * j);
        // Each riser darkens toward its foot under a worn, paler nosing, so the flight reads from the water.
        float fr = clamp(fa.y / rh, 0.02, 0.5);
        float nose = smoothstep(0.68 - fr, 0.68 + fr, r);
        alb *= mix(1.0, mix(mix(0.62, 0.88, r / 0.68), 1.4, nose), side);
        ao *= mix(1.0, mix(0.7, 1.0, r), side);
        if (afloat) alb = mix(alb, alb * vec3(0.5, 0.52, 0.42), (1.0 - smoothstep(0.2, 0.7, hW + (M1.r - 0.5) * 0.3)) * 0.8);
        bmp = s.n * 0.6; rgh = 0.85; snSpec = 0.4; form = 0.4;
      } else {
      float ch = par > 0.05 ? par : 0.45;
      vec2 cs = vec2(ch * 2.4, ch);
      float row = floor(y / cs.y);
      vec2 c = vec2(x / cs.x + tsH2(vec2(row, 2.0)), y / cs.y), ci = floor(c), f = c - ci;
      float h = tsH2(ci + seed);
      SnS s = snConc(uv + h * 7.0, dx, dy);
      vec2 e2 = min(f, 1.0 - f) * cs;
      float j = max(snL(e2.x, 0.01, fa.x), snL(e2.y, 0.01, fa.y));
      alb *= mix(vec3(1.0), s.rel, 0.7) * (0.86 + 0.26 * h) * (0.9 + 0.2 * M1.r) * (1.0 - 0.55 * j);
      if (afloat) {
        float t = hW + (M1.r - 0.5) * 0.4 + (M2.a - 0.5) * 0.2;
        float tide = 1.0 - smoothstep(0.3, 0.9, t);
        alb = mix(alb, alb * vec3(0.45, 0.47, 0.36), tide * 0.8);
      }
      ao *= 1.0 - 0.4 * j;
      bmp = s.n * 0.8 + (1.0 - smoothstep(vec2(0.0), vec2(0.03), e2)) * sign(f - 0.5) * 0.6 * mid1;
      rgh = 0.85; snSpec = 0.45; form = 0.7;
      }
      wet = 0.0; afloat = false;
    }
`;

/** Inserts these surfaces into a shader that already carries the stunt patterns. */
export function riverShader(src: string): string {
  const at = '} else {\n    // Chevron board with arrows along +u.', lib = '// Sawn boards running along x.';
  if (src.includes('rfStones') || !src.includes(at) || !src.includes(lib)) return src;
  return src.replace(lib, () => LIB + lib).replace(at, () => BODY + '  ' + at);
}
