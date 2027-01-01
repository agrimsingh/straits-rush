/**
 * Night light of the Esplanade below the shells, fitted to photographs from 2022 to 2026. It reshapes the light
 * that esp-geo-front chooses, in the same display-referred units: about half of the upper windows lit in runs,
 * most shopfronts open, a calm stone body, a seamed canopy and a foyer with lit and quieter stretches.
 */

// Reviewed strengths.
const LOOK = {
  foyer_zones: 1.1, cove: 1.0, timber: 1.0, cove_band: 1.15, soffit_fill: 1.4, soffit: 1.3,
  shops_open: 0.8, room_fill: 1.0, room_contrast: 0.25, room_variety: 0.8, shops_neutral: 0.35, room_sat: 1.5,
  shop_fill: 1.0, shops: 1.3, foyer: 0.66, foyer_contrast: 0.3, foyer_warmth: 0.15, foyer_sat: 1.4,
  eave: 1.7, column: 0.9, pedestal: 1.0, balcony: 1.0, signs: 0.8, uplights: 0.5,
  stone: 1.1, stone_sat: 0.8, windows: 1.2, windows_far: 1.1, canopy_seams: 1.15, canopy_wrap: 1.25,
  canopy_nose: 1.0, canopy: 1.4, keep_hue: 0.8, highlight: 0.8,
};
const COLOURS: Record<string, [number, number, number]> = {
  warm: [1.0, 0.56, 0.22], lobby: [1.0, 0.78, 0.5], pale: [1.0, 0.92, 0.8], white: [1.0, 0.93, 0.82], amber: [1.0, 0.58, 0.15], conc: [1.0, 0.9, 0.8],
};

/** Tags carried in lmU1.z, clear of the roles of esp-geo-front. */
export const EL_TAG = { post: 1, walk: 2, frame: 3, wall: 4 } as const;

export const EL_PARS = /* glsl */`
${Object.entries(LOOK).map(([k, v]) => `const float EL_${k.toUpperCase()} = ${v.toFixed(3)};`).join('\n')}
${Object.entries(COLOURS).map(([k, v]) => `const vec3 EL_${k.toUpperCase()} = vec3(${v.map((x) => x.toFixed(3)).join(', ')});`).join('\n')}

float elOn() { return smoothstep(0.3, 0.9, uLmNight); }
float elL(vec3 c) { return dot(c, vec3(0.3, 0.6, 0.1)); }
vec3 elSat(vec3 c, float k) { return max(mix(vec3(elL(c)), c, k), 0.0); }
vec3 elCon(vec3 c, float mid, float k) { float l = max(elL(c), 1e-4); return c * clamp(pow(l / mid, k), 0.4, 2.2); }
// Lamp light of strength k; bright cores bleach toward white as in a photograph.
vec3 elLamp(vec3 c, float k) { return mix(c, vec3(1.0, 0.97, 0.92), 0.3 * smoothstep(1.0, 3.5, k)) * k; }
// Coverage of a line of half width w at distance d, keeping its weight when thinner than a pixel.
float elLine(float d, float w, float px) {
  float W = max(w, px * 0.5);
  return clamp((W - abs(d)) / max(px, 1e-4) + 0.5, 0.0, 1.0) * (w / W);
}
float elDot(float d, float r, float px) {
  float W = max(r, px * 0.7);
  return (1.0 - smoothstep(W - px * 0.5, W + px * 0.5, d)) * (r * r) / (W * W);
}
float elBell(float x, float w) { float q = x / w; return exp(-q * q); }
float elBox(vec2 p, vec2 c, vec2 h, float px) { return lmBand(p.x, c.x, h.x, px) * lmBand(p.y, c.y, h.y, px); }
// Scallops from fittings spaced sp apart; d runs away from the row.
float elScallop(float x, float d, float sp, float reach, float spread, float seed) {
  float id = floor(x / sp), c = (fract(x / sp) - 0.5) * sp, dd = max(d, 0.0);
  float r = lmH(vec2(id, seed));
  return elBell(c, sp * 0.08 + dd * spread) * exp(-dd / reach) * (0.7 + 0.6 * r) * smoothstep(-0.3, 0.2, d);
}
// Standing figure, about 1.7 m tall, centred on x = 0 with feet at y = 0.
float elFigure(vec2 p, float px) {
  float body = elBox(p, vec2(0.0, 0.75), vec2(0.2 - 0.06 * step(p.y, 0.8), 0.75), px);
  return max(body, 1.0 - smoothstep(0.1, 0.13 + px, length(p - vec2(0.0, 1.62))));
}
vec3 elOut = vec3(0.0);
float elW = 0.0;

// Brightness of a stretch of foyer: lit concourse between quieter lengths.
float elZone(float s, float fl) {
  float n = lmN(vec2(s / 13.0, fl * 3.7 + 1.3));
  return max(mix(1.0, 0.4 + 1.25 * smoothstep(0.28, 0.72, n), EL_FOYER_ZONES), 0.2);
}

// One storey of the foyer's back wall. s along, y above the floor, H storey height, sl ray slope.
vec3 elWall(float s, float y, float H, float seed, vec2 sl, float px, float timber) {
  const float bay = 7.5;
  float id = floor(s / bay), x = s - id * bay;
  float r = lmH(vec2(id, seed)), r2 = fract(r * 7.31), r3 = fract(r * 17.7);
  float dn = max(H - y, 0.0);
  float aa = 1.0 - smoothstep(0.15, 0.5, px);
  float lvl = 0.55 + 0.9 * r2;
  // washed wall under a concealed cove
  float k = 0.05 + 0.08 * y / H + 1.1 * elScallop(s, dn - 0.5, 2.5, 1.8, 0.45, seed + 5.0) + 0.7 * exp(-dn / 0.7) * EL_COVE;
  k *= 0.45 + 0.55 * smoothstep(0.0, 1.2, y);
  bool wood = timber > 0.5 || r < 0.6;
  float pan = mix(0.85, (0.72 + 0.4 * lmH(vec2(floor(s / 1.25), seed))) * (1.0 - 0.6 * elLine((0.5 - abs(fract(s / 1.25) - 0.5)) * 1.25, 0.03, px)), aa);
  vec3 c = wood ? elLamp(EL_WARM, k * pan * 1.2 * EL_TIMBER) : elLamp(EL_LOBBY, k * 0.8 * mix(1.0, pan, 0.4));
  vec2 q = vec2(x, y);
  if (r3 < 0.4) {
    // opening into a deeper room
    vec2 oc = vec2(bay * (0.4 + 0.2 * r2), 1.5), oh = vec2(1.8 + 0.8 * r, 1.5);
    float o = elBox(q, oc, oh, px);
    if (o > 0.0) {
      vec2 p = q + sl * 4.0;
      float rd = max(3.2 - p.y, 0.0);
      float rk = 0.25 + 1.0 * elScallop(p.x + id * 3.0, rd, 2.0, 1.6, 0.45, seed + 9.0);
      vec3 rc = elLamp(mix(EL_WARM, EL_LOBBY, r2), rk);
      if (p.y > 3.2) rc = elLamp(EL_LOBBY, 0.5 + 1.5 * elLine((fract(p.x / 1.5) - 0.5) * 1.5, 0.1, px));
      float inside = lmBand(p.x, oc.x, oh.x + 1.5, px);
      rc = mix(elLamp(EL_WARM, 0.12 + 0.1 * y / 3.0), rc, inside);
      rc *= 1.0 - 0.7 * lmBand(p.y, 0.5, 0.5, px) * step(0.4, lmH(vec2(floor(p.x / 1.5), id)));
      rc *= r < 0.15 ? 0.3 : 0.9 + 0.8 * r2;
      c = mix(c, rc, o);
    }
  } else if (r3 < 0.6) {
    // pair of hall doors with a lit transom
    float dx = x - bay * 0.5;
    float door = elBox(vec2(dx, y), vec2(0.0, 1.25), vec2(1.0, 1.25), px);
    c = mix(c, EL_WARM * (0.05 + 0.08 * y / 2.5) * (1.0 - elLine(dx, 0.03, px)), door);
    c += elLamp(EL_LOBBY, 1.2 * elBox(vec2(dx, y), vec2(0.0, 2.75), vec2(0.9, 0.08), px));
  } else if (r3 < 0.75) {
    // backlit poster case
    float pc = elBox(q, vec2(bay * 0.5, 1.7), vec2(0.7, 0.95), px);
    vec3 hue = mix(EL_PALE, 0.4 + 0.6 * lmHue(fract(r * 3.3)), 0.35);
    c = mix(c, elLamp(hue, 0.5 + 0.5 * lmN(q * 2.0 + id)), pc);
  }
  // pier between bays, in shade
  float pier = lmBand(min(x, bay - x), 0.0, 0.4, px);
  c = mix(c, elLamp(EL_LOBBY, 0.04 + 0.16 * y / H), pier * 0.9);
  // crisp line of the cove
  // bright band of the washed bulkhead under the slab
  c += elLamp(EL_LOBBY, (0.7 * lmBand(dn, 0.3, 0.22, px) * (0.5 + 0.7 * r) + 1.2 * elLine(dn - 0.2, 0.08, px)) * EL_COVE_BAND * EL_COVE);
  // people in front of the wall
  vec2 f = vec2(s, y) - sl * 1.5;
  float fid = floor(f.x / 2.2), fr = lmH(vec2(fid, seed + 21.0));
  float fig = elFigure(vec2((fract(f.x / 2.2) - 0.5) * 2.2 + (fr - 0.5) * 0.8, f.y + 0.3), px) * step(0.82, fract(fr * 9.1)) * aa;
  c *= 1.0 - 0.8 * fig;
  return c * lvl;
}

// Traced foyer for glazing without modelled rooms.
vec3 elFoyer(float s, float y, vec2 sl, float seed, float px) {
  const float H = 4.8;
  sl.x = clamp(sl.x, -2.0, 2.0);
  float y1 = y + sl.y * 2.5 - 0.6, f1 = floor(y1 / H), q1 = y1 - f1 * H, s1 = s + sl.x * 2.5;
  float zone = elZone(s1, f1 + seed);
  if ((f1 >= 1.0 && q1 < 0.6) || (f1 >= 0.0 && q1 > H - 0.6)) {
    float e = q1 < 1.0 ? q1 : q1 - H;
    return (EL_WARM * 0.05 + elLamp(EL_LOBBY, 2.2 * elLine(e + 0.45, 0.12, px) * EL_COVE)) * zone;
  }
  float t = 6.0; int kind = 0;
  if (sl.y > 1e-3) { float tc = (H - 0.6 - q1) / sl.y; if (tc < t) { t = max(tc, 0.0); kind = 1; } }
  else if (sl.y < -1e-3) { float tf = -q1 / sl.y; if (tf < t) { t = max(tf, 0.0); kind = 2; } }
  float ss = s1 + sl.x * t;
  vec3 col;
  if (kind == 1) {
    float d = (fract(t / 3.0) - 0.5) * 3.0;
    col = elLamp(EL_LOBBY, (0.15 * EL_SOFFIT_FILL + 0.25 * exp(-abs(d) / 0.6) + 0.5 * exp(-(6.0 - t) / 0.8)) * EL_SOFFIT + 2.2 * elLine(d, 0.12, px) * EL_COVE);
  } else if (kind == 2) col = EL_LOBBY * 0.1;
  else col = elWall(ss, q1 + sl.y * t, H - 0.6, seed + f1, sl, px, 0.0);
  col = mix(col, EL_LOBBY * 0.03, elLine(q1 - 1.1, 0.05, px) * step(1.0, f1));
  return col * zone;
}

// Upper windows are lit in runs of a few bays, about half of them, as in recent photographs.
float elLit(float lr, float was, bool low) {
  if (low) return max(was, step(fract(lr * 3.7 + 0.11), EL_SHOPS_OPEN));
  return was;
}

// Room behind a podium window. q in -0.5..0.5 across the opening.
vec3 elRoom(vec2 q, vec2 ws, vec2 sl, float seed, float px) {
  float a = fract(seed * 7.13), b = fract(seed * 13.7), c = fract(seed * 31.1), e = fract(seed * 53.9);
  vec3 lc = mix(EL_AMBER, EL_LOBBY, 0.5 * smoothstep(0.2, 1.0, a));
  if (c > 0.92) lc = EL_LOBBY;
  vec3 size = vec3(ws.x + 2.0, ws.y + 1.2, 5.0 + 3.0 * e);
  vec3 rr = vec3(clamp(sl.x, -1.6, 1.6) * 0.8, sl.y * 0.8, 1.0);
  rr.xy += vec2(equal(rr.xy, vec2(0.0))) * 1e-3;
  vec3 o = vec3(q.x * ws.x + size.x * 0.5, (q.y + 0.5) * ws.y + 0.8, 0.0);
  vec3 tb = vec3(((rr.x > 0.0 ? size.x : 0.0) - o.x) / rr.x, ((rr.y > 0.0 ? size.y : 0.0) - o.y) / rr.y, size.z);
  float t = min(min(tb.x, tb.y), tb.z);
  vec3 p = o + rr * t;
  float aa = 1.0 - smoothstep(0.12, 0.5, px);
  float dn = size.y - p.y;
  float kind = fract(seed * 3.77);
  vec3 col;
  float fall = exp(-p.z / 9.0);
  if (t == tb.y) {
    if (rr.y > 0.0) {
      // ceiling: linear fittings or downlights
      vec2 cs = vec2(1.8, 1.6), g = (fract(p.xz / cs) - 0.5) * cs;
      float lamp = kind < 0.5 ? elBox(g, vec2(0.0), vec2(0.6, 0.07), px) : elDot(length(g), 0.12, px) * 2.0;
      col = elLamp(lc, (0.4 * EL_ROOM_FILL + 0.25 * elBell(length(g), 0.7)) * (0.6 + 0.4 * fall) + 1.6 * lamp);
    } else col = lc * 0.12 * fall;
  } else {
    bool back = t == tb.z;
    float al = back ? p.x : p.z + 30.0;
    float k = (0.15 + 0.3 * p.y / size.y) * EL_ROOM_FILL + 1.0 * elScallop(al + seed * 10.0, dn - 0.1, 1.8, 1.8, 0.5, floor(seed * 50.0)) + 0.3 * exp(-dn / 0.5);
    vec3 wc = lc;
    if (kind > 0.65) { wc = mix(lc, EL_WARM, 0.7); k *= mix(0.9, 0.75 + 0.35 * step(0.5, fract(al / 0.5)), aa); }
    col = elLamp(wc, k) * (back ? 1.0 : 0.5 * fall + 0.35);
    if (back) {
      vec2 w = p.xy;
      float cx = size.x * (0.3 + 0.4 * e);
      if (kind < 0.35) {
        // shelving or a glazed partition
        float sh = elBox(w, vec2(cx, 1.4), vec2(1.3, 1.0), px);
        vec2 cell = floor(w / vec2(0.35, 0.45));
        float it = mix(0.5, lmH(cell + seed * 20.0), aa);
        col = mix(col, col * (0.3 + 1.2 * it) + lc * 0.08, sh);
      } else if (kind < 0.7) {
        // doorway and a framed picture
        col *= 1.0 - 0.85 * elBox(w, vec2(size.x - cx, 1.1), vec2(0.5, 1.1), px);
        col = mix(col, mix(lc, lmHue(e), 0.25) * 0.7, elBox(w, vec2(cx, 1.9), vec2(0.6, 0.4), px));
      } else {
        col += elLamp(EL_PALE, 1.5 * elLine(dn - 0.3, 0.05, px));
      }
    }
  }
  // furniture standing in the middle of the room
  float tm = size.z * 0.45;
  if (tm < t) {
    vec3 m = o + rr * tm;
    float fc = floor(m.x / 1.1), fh = lmH(vec2(fc, seed * 40.0));
    float hgt = 0.7 + 0.7 * fh * fh;
    float fu = lmBand(m.y, hgt * 0.5, hgt * 0.5, px) * step(0.35, fract(fh * 7.0));
    col = mix(col, lc * (0.08 + 0.12 * fh) + lc * 0.5 * elLine(m.y - hgt, 0.04, px), fu * 0.85);
    // a pendant or desk lamp
    vec2 lp = vec2(size.x * (0.25 + 0.5 * b), kind < 0.5 ? size.y - 0.9 : 1.5);
    float ld = length(m.xy - lp);
    col += elLamp(lc, (1.8 * elDot(ld, 0.16, px) + 0.3 * exp(-ld / 0.6)) * step(0.3, e));
  }
  float fy = q.y + 0.5;
  if (b < 0.25) {
    // roller blind, glowing from behind
    float h = 0.2 + 0.5 * fract(b * 17.0);
    float bl = lmBand(fy, 1.0 - h * 0.5 + 0.01, h * 0.5 + 0.01, px / ws.y);
    col = mix(col, elLamp(lc, 0.4 + 0.25 * fy) * (1.0 - 0.12 * step(0.5, fract(fy * 16.0)) * aa), bl);
  } else if (b < 0.4) {
    float cw = 0.1 + 0.12 * fract(b * 11.0);
    float cu = smoothstep(0.5 - cw, 0.5 - cw + 0.03, abs(q.x));
    col = mix(col, lc * (0.18 + 0.1 * sin(q.x * 60.0) * aa) * (0.6 + 0.6 * fy), cu);
  }
  // occlusion toward the frame
  vec2 ed = (0.5 - abs(q)) * ws;
  col *= 0.7 + 0.3 * smoothstep(0.0, 0.35, min(ed.x, ed.y));
  return elCon(col, 0.5, EL_ROOM_CONTRAST);
}

// Light inside a modelled shop. part: 0 room, 1 side wall, 2 fittings, 3 blind, 4 bulkhead.
vec3 elShop(int kind, float part, vec2 uv, vec3 n, vec3 a, float gy, float ce, float type, float r, float px) {
  float dn = max(ce - gy, 0.0);
  float r2 = fract(r * 7.31), r3 = fract(r * 17.9);
  float lvl = r < 1.0 - EL_SHOPS_OPEN ? 0.1 : mix(1.0, 0.6 + 0.8 * r2, EL_ROOM_VARIETY);
  if (type > 2.5) lvl = 1.15;
  vec3 tone = r3 < EL_SHOPS_NEUTRAL ? EL_WHITE : elSat(mix(EL_AMBER, EL_LOBBY, 0.3 + 0.7 * fract(r3 * 3.1)), mix(1.0, EL_ROOM_SAT, 0.6));
  float aa = 1.0 - smoothstep(0.1, 0.45, px);
  vec3 alb = clamp(a / 0.45, 0.1, 1.4);
  alb = elSat(alb, 0.7);
  float k, lamp = 0.0;
  if (part > 3.5) { k = 0.15; if (n.y < -0.5) k = 0.8; }
  else if (part > 2.5) { k = 0.4 + 0.3 * exp(-dn / 1.0); alb *= 1.0 - 0.12 * step(0.5, fract(gy * 6.0)) * aa; }
  else if (kind == 3 || (n.y < -0.7 && part < 1.5)) {
    vec2 g = (fract(uv / 1.6) - 0.5) * 1.6;
    k = 0.5 * EL_SHOP_FILL + 0.3 * exp(-length(g) / 0.6);
    lamp = r2 > 0.5 ? 2.0 * elLine(g.x, 0.08, px) : 3.5 * elDot(length(g), 0.14, px);
  } else if (kind == 2) k = 0.25 + 0.3 * lmN(uv * 0.6);
  else if (part > 1.5 && kind != 5) {
    k = n.y > 0.7 ? 1.0 : 0.2 + 0.25 * exp(-dn / 2.0);
  } else {
    k = 0.3 * EL_SHOP_FILL + 1.2 * elScallop(uv.x, dn - 0.2, 2.0, 2.2, 0.55, floor(r * 40.0)) + 0.3 * exp(-dn / 0.6);
    lamp = 1.4 * elLine(dn - 0.45, 0.06, px) * step(0.5, r3);
    if (kind == 5) {
      vec2 c = vec2(uv.x / 0.6, uv.y / 0.6), id = floor(c), f = fract(c);
      float h = lmH(id + r * 50.0), sa = 1.0 - smoothstep(0.05, 0.2, px);
      float item = step(f.y, 0.45 + 0.4 * fract(h * 7.0)) * step(0.12, f.x);
      vec3 goods = mix(vec3(0.45), mix(vec3(1.0), 0.5 + 0.7 * lmHue(h), 0.25) * (0.75 + 0.5 * fract(h * 11.0)), item);
      alb *= mix(vec3(0.8), goods, sa);
      k = (0.4 + 0.7 * mix(0.5, f.y, sa)) * (0.75 + 0.4 * exp(-dn / 2.5));
      // shelving stops below a washed band
      float top = smoothstep(1.3, 1.1, dn);
      alb = mix(alb, vec3(1.0), top);
      k = mix(k, 0.5 + 0.6 * exp(-dn / 0.8), top);
    } else if (kind == 1 || kind == 4) {
      float u = fract(uv.x / 5.0 + r) * 5.0;
      float board = elBox(vec2(u, dn), vec2(1.6, 1.6), vec2(0.8, 0.45), px) * step(0.3, r2);
      float door = elBox(vec2(u, dn), vec2(3.9, 3.2), vec2(0.55, 1.4), px) * step(r2, 0.75);
      k *= 1.0 - 0.85 * door;
      lamp += board * (0.6 + 0.4 * step(0.5, fract(dn * 5.0)) * aa);
      if (kind == 1) alb *= mix(1.0, 0.75 + 0.5 * lmH(vec2(floor(uv.x / 0.45), 3.0)), aa);
    } else k = 0.12;
    if (part > 0.5 && part < 1.5) k *= 0.75;
  }
  k = 0.6 * clamp(pow(max(k, 1e-3) / 0.6, 1.0 + EL_ROOM_CONTRAST), 0.0, 3.0);
  return (elLamp(tone, k) * alb + elLamp(tone, lamp)) * lvl * 1.6 * EL_SHOPS;
}
`;

/** Runs inside the night block of esp-geo-front, over the light it chose for this surface. */
export const EL_CODE = /* glsl */`
    if (elOn() > 0.0) {
      int tag = em == 27 ? 0 : int(lmU1.z + 0.5);
      float s = vLmUv.x, y = vLmUv.y, g = efG;
      vec2 sl = slide / max(ndv, 0.35);
      vec3 C0 = C;
      float w = 0.0; // share of this light over that of esp-geo-front
      bool own = false;
      if (em == 40) {
        w = 1.0;
        float fres = pow(1.0 - ndv, 3.0);
        vec3 c = elFoyer(s, y, vec2(sl.x, sl.y * 0.8), lmU0.y, pxm) * g * 2.4 * EL_FOYER;
        c = elCon(c, 0.4, EL_FOYER_CONTRAST);
        c = elSat(mix(c, EL_AMBER / elL(EL_AMBER) * elL(c), EL_FOYER_WARMTH), EL_FOYER_SAT);
        C = mix(c * (1.0 - 0.45 * fres * lmU0.x), vec3(0.012), efFr);
      } else if (em == 20 && efRole >= 10 && efRole <= 15) {
        w = 1.0;
        float tx = mix(1.0, tex, 0.5);
        if (efRole == 10) {
          // Eave: broad, soft pools over each column head; the soffit takes foyer light.
          float hb = (fract(s + 0.5) - 0.5) * 12.0;
          float r = lmH(vec2(floor(s + 0.5), 7.0));
          float sof = 1.0 - smoothstep(0.38, 0.52, y);
          float fv = clamp((y - 0.45) / 0.42, 0.0, 1.0);
          float face = (1.0 - sof) * (1.0 - smoothstep(0.85, 0.95, y));
          float pool = mix(elBell(hb, 2.0 + fv * 3.0), 0.65, smoothstep(3.0, 5.0, 2.0 + fv * 3.0)) * (0.8 + 0.4 * r);
          float vary = 0.8 + 0.4 * lmN(vec2(s * 0.4, 3.0));
          float joint = 1.0 - 0.35 * elLine((fract(s * 2.0) - 0.5) * 6.0, 0.02, pxm);
          float ks = (0.55 - 0.3 * smoothstep(0.0, 0.45, y)) * vary + 0.3 * pool;
          float kf = (0.1 + 0.2 * exp(-fv * 2.2)) * vary + 0.75 * pool * exp(-fv * 1.8);
          C = (elLamp(mix(EL_CONC, EL_LOBBY, 0.6), ks) * sof + elLamp(EL_CONC, kf) * face) * joint * tx * EL_EAVE + EL_CONC * 0.02;
        } else if (efRole == 11) {
          // Y column: a fan from the fitting, the lit face clearly apart from the shaded one.
          float beam = elBell(s, 0.45 + y * 0.12);
          float k = g * (0.07 + 1.1 * exp(-y / 2.2) * (0.3 + 1.0 * beam) + 0.25 * exp(-y / 7.0));
          C = elLamp(EL_CONC, k * EL_COLUMN) * tx + EL_LOBBY * vLmInfo.z * 0.12 * EL_COLUMN + vec3(0.012, 0.013, 0.016);
        } else if (efRole == 12) {
          // Pedestal: matte coursed stone with a narrow fan of light.
          float up = max(y, 0.0);
          float k = g * (1.2 * elBell(s, 0.3 + up * 0.28) * exp(-up / 2.2) + 0.5 * elBell(s, 0.5) * exp(-max(y - vLmInfo.z, 0.0) / 0.9) * step(vLmInfo.z, y));
          vec2 bc = vec2(1.0, 0.5), bg = vec2(s + 0.5 * mod(floor(y / 0.5), 2.0), y) / bc;
          vec2 be = (0.5 - abs(fract(bg) - 0.5)) * bc;
          float crs = (1.0 - 0.45 * elLine(min(be.x, be.y), 0.012, pxm)) * (0.88 + 0.24 * lmH(floor(bg)));
          C = (elLamp(mix(EL_WARM, EL_CONC, 0.6), k * EL_PEDESTAL) + vec3(0.016, 0.014, 0.013) * (0.6 + 0.8 * g)) * crs * tx;
        } else if (efRole == 15) {
          C = vec3(0.5, 0.5, 0.48) * (0.01 + 0.03 * g);
        } else w = 0.0;
        if (efRole != 15) C *= nearK;
      } else if (em == 25 && efRole >= 20) {
        w = 1.0;
        vec3 a = clamp(vLmColor.rgb / 0.5, 0.05, 1.3);
        float fl = floor((efY - 0.5) / 4.8);
        float zone = elZone(s, fl);
        float wz = elZone(efP.x * 0.8 + efP.z * 0.6, fl);
        vec3 c;
        if (efRole == 20 || efRole == 21) {
          c = elWall(s, y, max(vLmInfo.z, 2.0), floor(efY - y + 0.5) + lmU1.y, sl, pxm, efRole == 21 ? 1.0 : 0.0) * zone;
        } else if (efRole == 22) {
          // Soffit in coffers, with light strips and a wash along the back wall.
          float D = max(vLmInfo.z, 1.0);
          float d = (fract((y + 0.6) / 3.0) - 0.5) * 3.0;
          float seg = lmH(vec2(floor(s / 9.0 + 0.5), floor(efY)));
          float k = 0.12 * EL_SOFFIT_FILL + 0.25 * exp(-abs(d) / 0.5) + 0.8 * exp(-max(D - y, 0.0) / 1.2) * EL_COVE + 0.5 * EL_COVE_BAND * exp(-max(y, 0.0) / 0.8);
          float beam = 1.0 - 0.7 * elLine((fract(s / 4.5) - 0.5) * 4.5, 0.15, pxm);
          float lamp = seg < 0.7 ? 2.4 * elLine(d, 0.13, pxm) * step(0.3, abs(fract(s / 4.5) - 0.5) * 4.5) : 4.0 * elDot(length(vec2((fract(s / 1.5) - 0.5) * 1.5, d)), 0.13, pxm);
          c = elLamp(EL_LOBBY, (k * EL_SOFFIT + lamp * EL_COVE) * beam) * zone;
        } else if (efRole == 23) c = EL_LOBBY * (0.08 + 0.1 * lmN(vLmUv / 3.0)) * a * wz;
        else if (efRole == 24) {
          float slat = mix(0.7 + 0.3 * step(0.5, fract(s / 0.6)), 0.85, smoothstep(0.1, 0.3, pxm));
          c = (elLamp(EL_WARM, (0.03 + 0.1 * y * y) * slat * EL_BALCONY) + elLamp(EL_LOBBY, 2.4 * elLine((y - 0.1) * 1.1, 0.1, pxm) * EL_COVE)) * zone;
        } else if (efRole == 25) c = elLamp(EL_LOBBY, 0.07 + 0.35 * clamp(efN.y, 0.0, 1.0) + 0.05 * efN.x) * max(a, vec3(0.4)) * wz;
        else if (efRole == 26) c = elLamp(EL_LOBBY, 0.04 + 0.6 * pow(clamp(mod(efY - 0.6, 4.8) / 4.2, 0.0, 1.0), 2.0)) * a * (0.5 + 0.7 * clamp(dot(efN, normalize(vec3(0.5, 0.2, 0.8))), -0.5, 1.0)) * wz;
        else if (efRole == 27) c = elLamp(EL_LOBBY, 0.06 + 0.3 * clamp(efN.y, 0.0, 1.0) + 0.1 * clamp(-efN.y, 0.0, 1.0)) * a;
        else if (efRole == 28) {
          float r = fract(vLmInfo.z * 7.7);
          vec3 hue = mix(EL_PALE, 0.5 + 0.5 * lmHue(r), 0.3);
          // lit lettering on a darker ground
          float row = lmBand(y, 0.5, 0.22, pxm * 2.0) * lmBand(s, 0.5, 0.4, pxm * 0.3);
          float gl = mix(step(0.35, lmH(vec2(floor(s * 14.0), r * 9.0))) * step(0.25, fract(s * 14.0)), 0.5, smoothstep(0.04, 0.15, pxm));
          c = elLamp(hue, (0.25 + 1.6 * row * gl) * EL_SIGNS);
        } else if (efRole == 29) c = elLamp(EL_LOBBY, 2.2 * EL_COVE);
        else c = EL_LOBBY * 0.03;
        c *= g * 2.4 * EL_FOYER * mix(1.0, vLmColor.a, 0.5);
        C = elCon(c, 0.4, EL_FOYER_CONTRAST);
        if (efRole != 28) C = elSat(mix(C, EL_AMBER / elL(EL_AMBER) * elL(C), EL_FOYER_WARMTH), EL_FOYER_SAT);
      } else if (tag > 0) {
        own = true; w = 1.0;
        vec3 a = clamp(A / 0.4, 0.1, 1.5);
        if (tag == 1) {
          // Columns under the lane canopy: lit from above and from the shops behind.
          w = 1.0;
          vec2 toShop = normalize(vec2(337.0, -750.0) - vLmWorld.xz);
          float inn = clamp(dot(efN.xz, toShop) * 0.6 + 0.4, 0.0, 1.0);
          float k = (0.03 + 0.6 * exp(-max(5.6 - efY, 0.0) / 1.8)) * (0.4 + 1.0 * inn) + 0.2 * inn * exp(-max(efY - 1.0, 0.0) / 2.0);
          C = elLamp(EL_LOBBY, k) * a; how = 1; mixK = 0.85;
        } else if (tag == 2) {
          C = elLamp(EL_LOBBY, (0.05 + 2.5 * g * g) * (0.5 + lmN(vLmWorld.xz / 4.0)) * EL_SHOPS) * a; how = 2; keep = 0.8;
        } else if (tag == 3) {
          C = vec3(0.012, 0.011, 0.01); how = 1; mixK = 0.8;
        } else if (tag == 4) {
          C = elLamp(EL_PALE, (0.04 + 0.3 * elScallop(s, efY - 4.8, 6.0, 2.2, 0.25, 5.0) * EL_UPLIGHTS) * EL_STONE) * a; how = 2; keep = 0.7;
        }
      } else if (how > 0 && efSite) {
        if (em == 23 || em == 27 || (em == 20 && efRole == 16)) {
          w = 1.0;
          // The stone body stays dim and even; light on it comes mostly from the openings and the street.
          vec3 c = elSat(C0, EL_STONE_SAT);
          float l0 = elL(c);
          c *= (min(l0, 0.07) + max(l0 - 0.07, 0.0) * EL_UPLIGHTS) / max(l0, 1e-4) * EL_STONE;
          if (em == 27 && lmU1.y > 0.0) {
            float bw = lmU1.y, y0 = lmU0.x + 0.2;
            float bi = floor(s / bw + 0.5), x = s - bi * bw;
            vec2 bc = max(t1.xy, vec2(0.3));
            float cy = fract(y / bc.y) * bc.y;
            float baa = 1.0 - smoothstep(0.08, 0.3, pxm);
            float crs = mix(1.0, (0.85 + 0.3 * (1.0 - cy / bc.y)) * (1.0 - 0.5 * elLine(min(cy, bc.y - cy), 0.015, pxm)), baa);
            c *= crs;
            if (y0 < 1.0) {
              // downlights on the piers between shops and bounce on the band above them
              float dn = max(4.4 - efY, 0.0);
              c += elLamp(EL_PALE, 0.4 * elBell(x, 0.15 + dn * 0.15) * exp(-dn / 2.0) * step(efY, 4.5));
              c += elLamp(EL_PALE, 0.06 * smoothstep(4.0, 6.0, efY) * crs);
            }
          } else if (em == 27) {
            // reveals of lit windows
            if (lmU0.z == 0.0 && g > 0.025 && g < 0.7) {
              bool low = efY < 4.5;
              float was = step(0.1, g);
              float depth = clamp((g - 0.03) / (was > 0.5 ? 0.3 : 0.01), 0.0, 1.0);
              c = elLamp(low ? EL_PALE : EL_WARM, max(was, low ? EL_SHOPS_OPEN : 0.0) * (0.02 + 0.16 * depth) * EL_WINDOWS) + EL_PALE * 0.02;
            }
          } else if (em == 23) {
            // grooves between courses
            float cy = fract((y - t1.w) / t1.z) * t1.z;
            float lip = elLine(cy - 0.12, 0.05, pxm), grv = elLine(min(cy, t1.z - cy), 0.05, pxm);
            c *= (1.0 - 0.6 * grv) * (1.0 + 0.8 * lip);
          }
          C = c;
        } else if (em == 30 || em == 31) {
          w = 1.0;
          vec2 cs = t1.xy, ws = t1.zw;
          vec2 uv = vLmUv - vec2(0.0, t5.y);
          vec2 id = floor(uv / cs), q = (uv / cs - id - 0.5) * cs;
          bool built = lmU0.x > 0.5;
          float grp = floor((id.x + id.y * 2.0) / t7.z);
          float present = built ? 1.0 : step(0.0, id.y) * step(id.y, t5.z - 0.5);
          float cov = built ? 1.0 : lmBand(q.x, 0.0, ws.x * 0.5, pxm) * lmBand(q.y, 0.0, ws.y * 0.5, pxm) * present;
          float lr = built ? vLmInfo.z : lmH(vec2(grp * 1.3 + 7.0, id.y + t4.y));
          float br = lmH(id + 17.0 + t4.y);
          float was = built ? step(0.01, g) : step(lr, t4.x);
          bool low = t5.y < 1.0 || em == 31;
          float lit = elLit(lr, was, low);
          float b = fract(lr * 41.7);
          float lvl = mix(1.0, 0.6 + 0.8 * b, EL_ROOM_VARIETY) * (0.9 + 0.2 * br);
          vec2 qq = clamp(q / ws, -0.5, 0.5);
          float nx = max(t7.w, 1.0), ny = max(t8.x, 1.0);
          vec2 pe = (0.5 - abs(fract((qq + 0.5) * vec2(nx, ny)) - 0.5)) * ws / vec2(nx, ny);
          float mull = built && lmU0.x < 1.5 ? 0.0 : max(elLine(pe.x, 0.05, pxm), elLine(pe.y, 0.05, pxm));
          vec3 room = elRoom(qq, ws, sl, lr + br * 0.37, pxm);
          float far = mix(1.0, EL_WINDOWS_FAR, smoothstep(80.0, 220.0, efD));
          if (low && fract(lr * 17.9) < EL_SHOPS_NEUTRAL) room = EL_WHITE / elL(EL_WHITE) * elL(room);
          else room = elSat(room, EL_ROOM_SAT);
          vec3 W = mix(vec3(0.8, 0.9, 1.0) * elL(room) * 0.07, room * lvl * 1.8 * (low ? EL_SHOPS : EL_WINDOWS) * far, lit) * (1.0 - mull);
          // unlit glass mirrors a little of the street
          W += vec3(0.02, 0.022, 0.026) * (0.5 + lmN(vec2(s * 0.3 + sl.x * 3.0, y * 0.5))) * (1.0 - lit);
          C = W * cov;
        } else if (em == 25 && vLmInfo.z > 0.5) {
          w = 1.0;
          float t = vLmInfo.z, id = floor(t + 0.001), r = clamp((t - id - 0.1) / 0.8, 0.0, 1.0);
          float type = mod(id, 4.0), part = mod(floor(id / 4.0 + 0.01), 5.0), ce = floor(id / 20.0 + 0.001) / 10.0;
          C = elShop(int(lmU0.x + 0.5), part, vLmUv, efN, vLmColor.rgb, efY, ce, type, r, pxm) * mix(0.7, 1.0, vLmColor.a);
          mixK = 0.95;
        } else if (em == 22 && t5.z > 5.5) {
          w = 1.0;
          // Lane canopy: curved metal cladding. uv = (along, 0 at the wall .. 14 at the lip).
          float v = y;
          float sp = 1.4286;
          float fx = fract(s / sp);
          float aa = 1.0 - smoothstep(0.25, 0.7, pxm);
          float seam = elLine(min(fx, 1.0 - fx) * sp, 0.05, pxm);
          float fine = elLine((fract(s / 0.7143) - 0.5) * 0.7143, 0.02, pxm);
          float panel = (0.88 + 0.24 * lmH(vec2(floor(s / sp), 2.0))) * (0.82 + 0.36 * sin(fx * 3.1416));
          float rib = mix(0.95, panel * (1.0 - 0.7 * seam) * (1.0 - 0.4 * fine), aa);
          float bayx = (0.5 - abs(fract(s / 4.2857) - 0.5)) * 4.2857;
          rib *= 1.0 - 0.5 * elLine(bayx, 0.08, pxm);
          rib *= 1.0 - 0.45 * elLine(v - 10.6, 0.07, pxm);
          rib = mix(1.0, rib, EL_CANOPY_SEAMS);
          float unit = 0.55 + 0.9 * lmN(vec2(s / 7.0, 4.0));
          vec2 cs = vec2(2.857, 4.0), gq = (fract(vec2(s, v - 2.0) / cs) - 0.5) * cs;
          float dd = length(gq), inb = step(v, 10.0);
          float k = 0.03 + 0.4 * exp(-v / 4.0) * unit + inb * 0.4 * exp(-dd / 0.9);
          // light from below wraps the lower curve and dies toward the lip
          float wrap = exp(-max(v - 10.4, 0.0) / 1.2) * smoothstep(8.5, 10.6, v);
          float nose = elBell(v - 12.8, 0.7) * (0.6 + 0.8 * lmN(vec2(s / 12.0, 8.0)));
          vec3 c = elLamp(mix(EL_PALE, EL_LOBBY, 0.4), k + 0.2 * wrap * unit * EL_CANOPY_WRAP) + mix(EL_PALE, vec3(0.9, 0.95, 1.0), 0.5) * nose * 0.08 * EL_CANOPY_NOSE;
          c = c * rib * clamp(tex, 0.85, 1.15) + elLamp(EL_PALE, 3.0 * elDot(dd, 0.16, pxm) * inb);
          C = c * EL_CANOPY; keep = 0.6;
        }
      }
      w *= elOn();
      if (w > 0.0) {
        if (!own) C = mix(C0, C, w);
        elW = w;
        if (own) { if (how == 1) mixK *= w; else C *= w; }
      } else C = C0;
    }
`;

/** After esp-geo-front has written its result: roll bright light off as a whole, so that it keeps its hue,
 * and let small bright sources pass the shoulder of the output curve. */
export const EL_POST = /* glsl */`
if (elW > 0.0 && ebK > 0.8) {
  float pk = max(ebC.r, max(ebC.g, ebC.b));
  if (pk > 0.7) {
    float kept = 0.7 + 0.25 * (1.0 - exp(-(pk - 0.7) / 0.25));
    vec3 whole = ebC * (kept / pk);
    vec3 tint = mix(vec3(1.0), ebC / pk, EL_KEEP_HUE);
    tint *= tint;
    elOut = tint * max(pk - 0.85, 0.0) * EL_HIGHLIGHT * elW;
    ebC = mix(ebC, whole, EL_KEEP_HUE * elW);
  }
}
`;
export const EL_LIT = /* glsl */`
if (elOut.r + elOut.g + elOut.b > 0.0) {
  // Carry the excess through the kept share of the surface's own light.
  vec3 ex = elOut / (1.0 + elOut * 0.5) * 2.0;
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  totalEmissiveRadiance = vec3(1.0);
  vec3 P = vLmWorld, N = lmWorldN;
  vec3 was = vec3(1.0);
  float k = uBay[0].w * smoothstep(-300.0, -150.0, P.x) * (1.0 - smoothstep(1250.0, 1400.0, P.x)) * smoothstep(-1000.0, -900.0, P.z) * (1.0 - smoothstep(450.0, 550.0, P.z));
  if (k > 0.0) {
    float along = P.x * 0.62 - P.z * 0.78;
    float swell = 0.6 + 0.8 * lmN(vec2(along / 22.0, P.x / 60.0));
    float face = N.y < -0.5 ? 1.3 : N.y > 0.5 ? 0.45 : 0.8;
    float sp = exp(-max(P.y - 4.0, 0.0) / 9.0) * face * swell * uBay[3].z;
    vec3 c = bbWarm(bbShow(was) * uBay[3].x, uBay[3].y, uBay[3].w) + BB_GOLD * 0.09 * sp * clamp(bbLum(diffuseColor.rgb) * 1.8, 0.2, 1.2) * clamp(lmAO * bbSky, 0.15, 1.0);
    float dist = distance(P, cameraPosition);
    if (N.y < 0.6) c *= mix(0.6, 1.0, smoothstep(10.0, 60.0, dist));
    else k *= smoothstep(15.0, 60.0, dist);
    k *= uBay[6].x;
    if (k > 0.0) was = mix(was, bbScene(c) * uLmGlow, k);
  }
  ebK = 0.5;
  ebMul = (bbScene(ebC) + ex * bbEx() * 2.0) * uLmGlow / max(was, vec3(1e-3));
}
`;
