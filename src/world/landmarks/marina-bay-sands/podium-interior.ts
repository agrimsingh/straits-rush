// Shading for the modelled rooms, lamps and clear glazing on the Bayfront frontage.

/** Interior finishes, passed in params[0]. */
export const IN = { plain: 0, slats: 1, shelves: 2, bar: 3, stone: 4, ceiling: 5, floor: 6, fabric: 7, art: 8, gallery: 9, blind: 10, deck: 11, strips: 12 };

/** Share of interior light that reads by day. */
const DAY = 0.24, NIGHT = 0.52;

export const INTERIOR_CODE = /* glsl */`
  } else if (kind == 16) {
    // Modelled interior. uv.y = height above the floor on walls; cell.y = room height.
    // gain = light level, phase = lamp temperature, lmU0.x = finish.
    int fin = int(lmU0.x + 0.5);
    float H = t1.y, seed = floor(vLmInfo.z * 10.0 + 0.5);
    vec3 lamp = pdTemp(fract(vLmInfo.z * 0.618 + 0.1) * lmU0.z + lmU0.w);
    float L = 1.0;
    vec3 self = vec3(0.0);
    float hy = clamp(uv.y / H, 0.0, 1.0);
    if (fin == 5 || fin == 11 || fin == 12) {
      vec2 pitch = fin == 11 ? vec2(5.0, 3.0) : vec2(2.2, 2.2);
      vec2 q = (fract(uv / pitch) - 0.5) * pitch;
      float pool = exp(-dot(q, q) / (0.22 * pitch.x * pitch.y));
      L = 0.45 + 0.6 * pool;
      if (fin == 5) {
        self = lamp * pdDots(uv, pitch, 0.11, px) * 3.0;
        col *= 1.0 - 0.35 * pdRep(uv.x / 4.4, 0.02, fw.x / 4.4);
      } else if (fin == 11) {
        self = lamp * pdBox(q, vec2(0.0), vec2(0.9, 0.09), fw) * 2.6;
        col *= 1.0 - 0.5 * pdRep(uv.x / 5.0, 0.05, fw.x / 5.0);
      } else {
        float st = pdRep(uv.x / 2.6, 0.035, fw.x / 2.6);
        float qq = (fract(uv.x / 2.6 + 0.5) - 0.5) * 2.6;
        L = 0.4 + 0.7 * exp(-qq * qq * 1.5);
        self = lamp * st * 2.4;
      }
    } else if (fin == 6) {
      vec2 g = uv / t1.xz;
      float seam = max(pdRep(g.x, 0.008, fw.x / t1.x), pdRep(g.y, 0.008, fw.y / t1.z));
      col *= (0.9 + 0.2 * lmH(floor(g))) * (1.0 - 0.4 * seam);
      vec2 q = (fract(uv / 2.2) - 0.5) * 2.2;
      L = 0.6 + 0.35 * exp(-dot(q, q) * 1.2) + 0.5 * pow(1.0 - ndv, 3.0) * lmN(uv * vec2(1.5, 0.4));
    } else {
      L = 0.62 + 0.45 * lmWorldN.y + 0.12 * lmWorldN.x;
      if (fin != 0 && fin != 7 && fin != 10 && fin != 8) {
        // wall wash from the ceiling cove
        float q = (fract(uv.x / 2.4) - 0.5) * 2.4;
        float spread = 0.35 + (1.0 - hy) * 1.1;
        L = 0.25 + 0.45 * hy + 0.95 * exp(-q * q / (spread * spread)) * (0.3 + 0.7 * hy);
        L *= 0.55 + 0.45 * smoothstep(0.0, 0.5, uv.y);
      }
      if (fin == 1) {
        float s = uv.x / 0.16;
        col *= (1.0 - 0.55 * pdRep(s, 0.14, fw.x / 0.16)) * (0.85 + 0.3 * lmH(vec2(floor(s), 1.0)) * fine + 0.15 * (1.0 - fine));
      } else if (fin == 2) {
        vec2 c = vec2(1.8, 0.55), g = uv / c, f = fract(g);
        float zone = lmBand(uv.y, 1.75, 1.25, fw.y) * lmBand(f.x, 0.5, 0.42, fw.x / c.x);
        float item = floor(uv.x / 0.36), ir = lmH(vec2(item, floor(g.y) + seed));
        float obj = lmBand(fract(uv.x / 0.36), 0.5, 0.2 + 0.2 * fract(ir * 7.0), fw.x / 0.36) * step(f.y, 0.35 + 0.4 * fract(ir * 3.0)) * step(0.25, ir);
        vec3 goods = mix(vec3(0.08, 0.06, 0.05), mix(vec3(0.7, 0.45, 0.25), vec3(0.35, 0.45, 0.6), fract(ir * 11.0)), step(0.4, fract(ir * 5.0)));
        vec3 sh = mix(vec3(0.8, 0.74, 0.66), goods, obj) * (0.55 + 0.8 * f.y);
        col = mix(col, sh, zone);
        L = mix(L, 1.1, zone);
      } else if (fin == 3) {
        float zone = lmBand(uv.y, 2.0, 1.0, fw.y);
        float row = uv.y / 0.5, b = uv.x / 0.13, br = lmH(vec2(floor(b), floor(row) + seed));
        float bottle = mix(0.45, lmBand(fract(b), 0.5, 0.32, fw.x / 0.13) * step(fract(row), 0.5 + 0.35 * br), fine);
        vec3 glass = mix(vec3(1.0, 0.55, 0.2), vec3(0.6, 0.8, 0.5), step(0.75, fract(br * 9.0)));
        self = zone * mix(lamp, glass, 0.5) * (0.25 + 0.9 * bottle) * (1.1 - 0.6 * fract(row));
        col *= 1.0 - 0.8 * zone;
      } else if (fin == 4) {
        vec2 g = uv / vec2(1.5, 3.0);
        float seam = max(pdRep(g.x, 0.01, fw.x / 1.5), pdRep(g.y, 0.005, fw.y / 3.0));
        col *= (1.0 - 0.5 * seam) * (0.9 + 0.2 * lmN(uv * vec2(1.2, 0.5) + lmH(floor(g)) * 9.0));
      } else if (fin == 7) {
        col *= 0.92 + 0.16 * lmN(uv * 18.0);
      } else if (fin == 8) {
        // abstract canvas, uv 0..1
        float s = seed * 1.7 + floor(vLmWorld.x / 6.0);
        float n1 = lmN(uv * vec2(2.4, 1.8) + s), n2 = lmN(uv * vec2(6.0, 1.2) + s * 3.0);
        vec3 a = mix(vec3(0.06, 0.10, 0.13), vec3(0.50, 0.26, 0.10), smoothstep(0.35, 0.65, n1));
        col = mix(a, vec3(0.62, 0.57, 0.48), smoothstep(0.55, 0.72, n2) * 0.75) * (0.88 + 0.24 * lmN(uv * 40.0));
        L = 0.7 + 0.5 * uv.y;
      } else if (fin == 9) {
        // back of a foyer: panelled wall with lit openings
        float s = uv.x / 6.0, f = fract(s), r = lmH(vec2(floor(s), seed));
        float open = lmBand(f, 0.5, 0.3, fw.x / 6.0) * lmBand(uv.y, 1.6, 1.6, fw.y);
        col *= 1.0 - 0.4 * pdRep(uv.x / 1.5, 0.01, fw.x / 1.5);
        vec3 o = pdTemp(r * 0.7) * (0.2 + 0.7 * r) * (0.5 + 0.7 * uv.y / 3.2) * (1.0 - 0.6 * pdRep(uv.x / 1.2, 0.04, fw.x / 1.2));
        self = o * open * step(0.3, r);
        col *= 1.0 - open * step(0.3, r);
      } else if (fin == 10) {
        L = 0.55 + 0.3 * lmN(uv * 0.8);
        col *= 1.0 - 0.2 * pdRep(uv.y / 0.5, 0.05, fw.y / 0.5);
      }
    }
    #if LM_TIER >= 2
    // slight differences between fittings and soft falloff along the room
    L *= 0.85 + 0.3 * lmN(vLmWorld.xz * 0.35 + vLmWorld.y * 0.2);
    if (fin == 0 || fin == 7) L *= 0.9 + 0.2 * lmWorldN.z;
    #endif
    vec3 I = (col * lamp * L + self) * gain * t3.r;
    inside = I;
    glassK = 2.0;
  } else if (kind == 17) {
    // Lamp or light box, visible by day too.
    inside = t3.rgb * gain;
    glassK = 2.0;
  } else if (kind == 18) {
    // Glazing behind modelled mullions. uv in metres from the bay corner; cell = bay size, relief = depth.
    // lmU0.x = storey height, lmU0.y = shader mullion pitch (0 = none, negative = horizontal transoms only).
    vec2 size = t1.xy;
    float st = lmU0.x;
    float lev = floor(uv.y / st);
    float seed = floor(vLmInfo.z * 10.0 + 0.5);
    float r = lmH(vec2(seed, lev)), r2 = lmH(vec2(seed + 7.0, lev));
    vec3 lamp = pdTemp(lmU0.w + r2 * lmU0.z);
    float br = mix(0.04, 0.2 + 1.1 * r2 * r2, step(r, t4.x));
    float aa = 1.0 - smoothstep(0.4, 1.4, px);
    vec3 I = lamp * 0.3;
    if (aa > 0.0) {
      vec3 sz = vec3(size.x, st - 0.4, t4.w);
      vec4 h = pdRoom(vec2(uv.x / size.x, fract(uv.y / st)), rv, sz);
      vec3 hm = h.xyz * sz;
      float n;
      if (h.w == 1.0) n = (0.3 + 1.6 * pdDots(hm.xz, vec2(2.4), 0.16, 0.06 + px)) * (1.0 - 0.4 * h.z);
      else if (h.w == 2.0) n = 0.3;
      else {
        float u = h.w == 0.0 ? hm.x : hm.z;
        float q = (fract(u / 3.0) - 0.5) * 3.0;
        n = (h.w == 0.0 ? 0.5 : 0.3) * (0.3 + 0.8 * h.y) * (0.5 + 0.9 * exp(-q * q * 1.2)) * (1.0 - 0.4 * h.z);
        float cu = lmH(vec2(floor(u / 3.0), seed + lev));
        n += 0.5 * step(0.6, cu) * lmBand(q, 0.0, 0.9, 0.05) * lmBand(hm.y, 1.7, 1.0, 0.06);
      }
      vec2 fq = vec2(uv.x, fract(uv.y / st) * st) + slope * 2.0;
      float fc = lmH(vec2(floor(fq.x / 1.6), seed + lev));
      n *= mix(1.0, 0.35, step(fq.y, 0.7 + fc * 0.7) * step(0.45, fc));
      I = mix(I, lamp * n, aa);
    }
    float blind = step(0.72, fract(r * 7.3)) * step(st * (0.3 + 0.5 * r2), fract(uv.y / st) * st);
    inside = mix(I, lamp * 0.3, blind) * br;
    float mun = lmU0.y < 0.0 ? pdRep(uv.y / (st / 4.0), 0.07 / (st / 4.0), fw.y * 4.0 / st) : lmU0.y > 0.0 ? max(pdRep(uv.x / lmU0.y, 0.06 / lmU0.y, fw.x / lmU0.y), pdRep(uv.y / (st / 3.0), 0.12 / st, fw.y * 3.0 / st)) : 0.0;
    glassK = 1.0 - mun;
    col = mix(t2.rgb, col * (1.0 + 0.6 * blind), glassK);
    rough = mix(0.5, 0.1, glassK);
    emit = t2.rgb * lamp * 0.06 * br * mun * gain;
    vec2 pg = floor(uv / vec2(2.0, 1.8));
    bump = (vec2(lmH(pg), lmH(pg + 4.0)) - 0.5) * 0.01 * mid;
`;

export const INTERIOR_OUT = /* glsl */`
  if (glassK > 1.5) {
    totalEmissiveRadiance = mix(inside * ${DAY.toFixed(2)} * lmU0.y, pdTone(inside * ${NIGHT.toFixed(2)}) * uLmGlow, uLmNight);
    col *= mix(0.35, 0.2, uLmNight);
    #ifdef SR_LIT
    srWetMask = 0.0;
    srSkyVis *= 0.5;
    #endif
    glassK = 0.0;
  } else`;
