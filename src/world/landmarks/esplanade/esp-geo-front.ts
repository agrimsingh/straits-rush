/**
 * Night light of the Esplanade below the shells: the eave ring and Y columns, the foyer behind its glazing,
 * and the stone podium with its windows and covered lane. Runs inside the Esplanade skin shader.
 */
import { EL_CODE } from './esplanade-light';

const LOOK = {
  stone: 1.4, uplight: 2.0, win: 2.8, dense: 0.7, room: 3.5, soffit: 1.8, foyer: 2.5,
  eave: 1.1, column: 1.1, keep: 0.6, contrast: 1.15, sat: 0.85, near: 0.9, trim: 1.5, lamp: 1,
  gain: 0.88, cove: 1, ceil: 1, wood: 1.2, plinth: 1.3, apron: 1.5, mullion: 2.5, spill: 1.5,
  winc: 1.15, posts: 1.6,
};
const COLOURS: Record<string, [number, number, number]> = {
  warm: [1.0, 0.6, 0.3], pale: [1.0, 0.86, 0.68], lobby: [1.0, 0.8, 0.55], conc: [1.0, 0.87, 0.72],
};

/** Roles carried in lmU1.x. */
export const ROLE = { eave: 10, column: 11, pedestal: 12, sill: 13, apron: 14, mullion: 15, trim: 16, fascia: 19, wall: 20, timber: 21, ceil: 22, floor: 23, front: 24, stuff: 25, pillar: 26, stair: 27, sign: 28, cove: 29, rail: 30 } as const;

export const FRONT_PARS = /* glsl */`
${Object.entries(LOOK).map(([k, v]) => `const float F_${k.toUpperCase()} = ${v.toFixed(3)};`).join('\n')}
${Object.entries(COLOURS).map(([k, v]) => `const vec3 C_${k.toUpperCase()} = vec3(${v.map((x) => x.toFixed(3)).join(', ')});`).join('\n')}

float efL(vec3 c) { return dot(c, vec3(0.3, 0.6, 0.1)); }
// Lamp light of luminance k: bright cores bleach toward white.
vec3 efLamp(vec3 c, float k) { return mix(c, vec3(1.0, 0.97, 0.93), smoothstep(0.8, 3.0, k) * 0.35) * k; }
float efLine(float x, float w, float px) {
  float W = max(w, px * 0.6);
  return (1.0 - smoothstep(W - px * 0.5, W + px * 0.5, abs(x))) * (w / W);
}
float efDot(float d, float r, float px) {
  float W = max(r, px * 0.7);
  return (1.0 - smoothstep(W - px * 0.5, W + px * 0.5, d)) * (r * r) / (W * W);
}
// Scallop thrown along a wall from fittings spaced sp apart. d = distance from the row of fittings.
float efWash(float x, float d, float sp, float reach, float seed, float px) {
  float id = floor(x / sp), c = (fract(x / sp) - 0.5) * sp, dd = max(d, 0.0);
  float r = lmH(vec2(id, seed));
  float w = sp * 0.1 + dd * 0.3;
  float k = exp(-c * c / (w * w)) * (0.7 + 0.6 * r);
  k = mix(k, 0.45, smoothstep(sp * 0.25, sp * 0.8, px));
  return k * exp(-dd / reach) * smoothstep(-0.4, 0.3, d);
}
// Keep 'keep' of the light already on the surface and add c, after the shared shore wash.
void efAdd(vec3 c, float keep) {
  const float k = 0.5;
  ebMul *= mix(1.0, keep / (1.0 - k), uLmNight);
  ebC = c / k; ebK = k * uLmNight;
}
void efSet(vec3 c, float k) { ebC = c; ebK = k * uLmNight; ebMul = vec3(1.0); }

// One storey of a foyer wall. s along, y above its floor, H storey height.
vec3 efWall(float s, float y, float H, float seed, float px) {
  float bay = 9.0, id = floor(s / bay), x = s - id * bay;
  float r = lmH(vec2(id, seed));
  float zone = (0.5 + 0.9 * lmN(vec2(s / 18.0, seed * 3.0))) * (0.65 + 0.7 * fract(r * 3.1));
  float dn = max(H - y, 0.0);
  float wash = efWash(s, dn - 0.2, 3.0, 2.2, seed + 5.0, px);
  float cove = exp(-dn / 0.6);
  float k = 0.08 + 0.12 * y / H + 1.0 * wash + 0.7 * cove * F_COVE;
  k *= 0.5 + 0.5 * smoothstep(0.0, 1.0, y);
  vec3 c = efLamp(C_LOBBY, k * 0.7);
  if (r < 0.55) {
    // timber panelling
    float slat = mix(0.75 + 0.25 * step(0.5, fract(s / 0.75)), 0.88, smoothstep(0.12, 0.35, px));
    c = efLamp(C_WARM, k * 0.75 * slat) * F_WOOD;
  }
  // doorway or a lit opening into the hall
  float dx = x - (2.5 + 4.0 * fract(r * 7.0));
  float door = lmBand(dx, 0.0, 1.1, px) * lmBand(y, 1.4, 1.4, px) * step(0.25, fract(r * 13.0));
  vec3 dc = fract(r * 29.0) < 0.55 ? C_WARM * 0.04 : efLamp(C_WARM, 0.4 + 0.6 * y / 2.8);
  c = mix(c, dc, door);
  // pier between bays
  float pier = lmBand(min(x, bay - x), 0.0, 0.45, px);
  c = mix(c, efLamp(C_LOBBY, 0.08 + 0.25 * y / H), pier * 0.85);
  return c * zone;
}

// Foyer seen through glazing where it is not modelled: stacked storeys with dark slab fronts and lit soffits.
// r = ray in (along, up, inward).
vec3 efFoyer(float s, float y, vec3 r, float seed, float px) {
  const float H = 4.8;
  r.z = max(r.z, 0.35);
  vec2 sl = r.xy / r.z;
  sl.x = clamp(sl.x, -2.5, 2.5);
  // slab fronts 3 m in
  float y1 = y + sl.y * 3.0 - 0.6, f1 = floor(y1 / H), q1 = y1 - f1 * H;
  vec3 col;
  float s1 = s + sl.x * 3.0;
  if (f1 >= 1.0 && q1 < 1.0 || f1 >= 0.0 && q1 > H - 0.6) {
    float e = q1 < 1.0 ? q1 : q1 - H;
    col = efLamp(C_WARM, 0.06 + 0.06 * (e + 0.6)) * F_WOOD + efLamp(C_LOBBY, 1.4 * efLine(e + 0.45, 0.1, px) * F_COVE);
    return col;
  }
  // soffit or floor of this storey, else the back wall
  float f = floor((y1) / H), base = f * H;
  float depth = 6.0;
  float t = depth;
  int kind = 0;
  if (sl.y > 1e-3) { float tc = (base + H - 0.6 - y1) / sl.y; if (tc < t) { t = max(tc, 0.0); kind = 1; } }
  else if (sl.y < -1e-3) { float tf = (base - y1) / sl.y; if (tf < t) { t = max(tf, 0.0); kind = 2; } }
  float ss = s1 + sl.x * t;
  float zone = 0.6 + 0.7 * lmN(vec2(ss / 18.0, (seed + f) * 3.0));
  if (kind == 1) {
    float d = (fract(t / 3.0) - 0.5) * 3.0;
    col = efLamp(C_LOBBY, (0.3 + 0.3 * exp(-abs(d) / 0.6) + 0.4 * exp(-(depth - t) / 0.8)) * F_CEIL + 1.4 * efLine(d, 0.15, px) * F_LAMP) * zone;
  } else if (kind == 2) col = efLamp(C_LOBBY, 0.14 + 0.1 * t / depth) * zone;
  else col = efWall(ss, y1 + sl.y * t - base, H - 0.6, seed + f, px);
  // balustrade rail
  col = mix(col, C_LOBBY * 0.04, efLine(q1 - 1.5, 0.05, px) * step(1.0, f1));
  return col;
}

// Room behind one window. q in -0.5..0.5 across the opening, ws its size, r ray.
vec3 efRoom(vec2 q, vec2 ws, vec3 r, float seed, float px) {
  r.z = max(r.z, 0.3);
  vec3 size = vec3(ws.x + 1.4, ws.y + 1.3, 6.0);
  vec3 o = vec3(q.x * ws.x + size.x * 0.5, q.y * ws.y + ws.y * 0.5 + 0.8, 0.0);
  vec3 rr = vec3(abs(r.x) < 1e-3 ? 1e-3 : r.x, abs(r.y) < 1e-3 ? 1e-3 : r.y, r.z);
  vec3 tb = vec3(((rr.x > 0.0 ? size.x : 0.0) - o.x) / rr.x, ((rr.y > 0.0 ? size.y : 0.0) - o.y) / rr.y, size.z / rr.z);
  float t = min(min(tb.x, tb.y), tb.z);
  vec3 p = o + rr * t;
  float a = fract(seed * 7.13), b = fract(seed * 13.7), c = fract(seed * 31.1);
  vec3 lc = mix(C_WARM, C_LOBBY, smoothstep(0.2, 0.9, a));
  if (c > 0.88) lc = C_PALE;
  float dk = exp(-p.z / 7.0);
  float k;
  if (t == tb.y) {
    if (rr.y > 0.0) {
      vec2 g = (fract(p.xz / vec2(2.2, 2.0)) - 0.5) * vec2(2.2, 2.0);
      k = 0.5 * dk + 0.15 + 1.6 * lmBand(g.x, 0.0, 0.5, px) * lmBand(g.y, 0.0, 0.12, px);
    } else k = 0.15 * dk;
  } else {
    float al = t == tb.z ? p.x : p.z + 20.0;
    float fy = p.y / size.y;
    k = (0.2 + 0.7 * fy * fy) * (0.7 + 0.5 * pow(0.5 + 0.5 * cos(al * 2.6), 2.0)) * (t == tb.z ? 0.9 : 0.7 * dk + 0.1);
    float fu = step(p.y, 0.9 + 0.9 * lmH(vec2(floor(al / 1.3), seed * 40.0))) * step(0.4, lmH(vec2(floor(al / 2.6), seed * 9.0)));
    k *= 1.0 - 0.6 * fu;
  }
  vec3 col = efLamp(lc, k);
  // blinds and curtains
  float fy = q.y + 0.5;
  if (b < 0.4) {
    float h = 0.25 + 0.6 * fract(b * 17.0);
    float bl = smoothstep(1.0 - h - 0.02, 1.0 - h + 0.02, fy);
    col = mix(col, efLamp(lc, 0.3 + 0.2 * fy) * (0.92 + 0.08 * sin(fy * 60.0) * (1.0 - smoothstep(0.03, 0.1, px))), bl);
  } else if (b < 0.6) {
    float cw = 0.12 + 0.15 * fract(b * 11.0);
    float cu = smoothstep(0.5 - cw, 0.5 - cw + 0.03, abs(q.x));
    col = mix(col, efLamp(lc, 0.22 + 0.08 * sin(q.x * 70.0)), cu);
  }
  return col;
}
`;

export const FRONT_CODE = /* glsl */`
{
  int efRole = int(lmU1.x + 0.5);
  vec3 efP = vLmWorld - vec3(0.0, 4.0, 0.0);
  float efY = efP.y;
  vec3 efN = lmWorldN;
  float efG = vLmInfo.y;
  float efD = length(vViewPosition);
  // Traced foyer glazing: lmU0.x = 1 where the outer frame is painted on.
  float efFr = 0.0;
  vec3 efIn = vec3(0.0);
  if (em == 40) {
    vec3 r = vec3(slide / max(ndv, 0.3), 1.0);
    r.y *= 0.8;
    efIn = efFoyer(vLmUv.x, vLmUv.y, r, lmU0.y, pxm);
    if (lmU0.x > 0.5) {
      vec2 cs = vec2(3.0, 2.4);
      vec2 e = (0.5 - abs(fract((vLmUv - vec2(0.0, 0.6)) / cs) - 0.5)) * cs;
      efFr = max(efLine(e.x, 0.05, pxm), efLine(e.y, 0.05, pxm));
      efFr = max(efFr, 0.15 * smoothstep(0.5, 1.5, pxm));
    }
    float l = efL(efIn);
    alb = mix(vec3(0.05, 0.075, 0.07) * (0.5 + 1.2 * l), vec3(0.12), efFr);
    rough = mix(0.15, 0.5, efFr); metal = mix(0.4, 0.2, efFr); occ = 0.6;
    eDay = mix(vec3(0.9, 0.95, 0.95), C_LOBBY, 0.5) * l * 0.05 * eK() * (1.0 - efFr);
    emit = efIn * 0.6 * (1.0 - efFr) * efG;
  }

  bool efSite = efP.x < 400.0 && efP.z < -664.0 && efP.x > 190.0;
  if (uLmNight > 0.0) {
    float nearK = mix(F_NEAR, 1.0, smoothstep(40.0, 140.0, efD));
    vec3 A = custom ? alb : diffuseColor.rgb;
    float tex = clamp(efL(A) / max(efL(vLmColor.rgb), 0.02), 0.55, 1.4);
    vec3 C = vec3(0.0);
    int how = 0; // 1 replace, 2 add
    float keep = F_KEEP, mixK = 1.0;

    if (em == 40) {
      float fres = pow(1.0 - ndv, 3.0);
      C = mix(efIn * efG * F_FOYER * (1.0 - 0.45 * fres * lmU0.x), vec3(0.012) * F_MULLION, efFr);
      how = 1;
    } else if (em == 20 && efRole >= 10) {
      how = 1; mixK = 0.85;
      float g = efG;
      if (efRole == 10) {
        // Eave ring. uv = (bays, 0 at the inner soffit .. 1 at the top lip). Column heads sit on whole bays.
        float b = vLmUv.x, v = vLmUv.y;
        float hb = (fract(b + 0.5) - 0.5) * 12.0;
        float r = lmH(vec2(floor(b + 0.5), 7.0));
        float vary = 0.75 + 0.5 * lmN(vec2(b * 0.5, 3.0));
        // The soffit catches foyer light. A fitting over each column head throws a pool up the rounded face.
        float sof = 1.0 - smoothstep(0.4, 0.5, v);
        float fv = clamp((v - 0.42) / 0.46, 0.0, 1.0);
        float face = (1.0 - sof) * (1.0 - smoothstep(0.86, 0.93, v));
        float w = 1.8 + fv * 2.4;
        float pool = mix(exp(-hb * hb / (w * w)), 0.6, smoothstep(2.5, 4.5, w)) * (0.75 + 0.5 * r);
        float ks = (0.5 - 0.3 * smoothstep(0.0, 0.4, v)) * vary + 0.35 * pool;
        float kf = (0.06 + 0.22 * exp(-fv * 2.0)) * vary + 0.6 * pool * exp(-fv * 1.5);
        C = efLamp(mix(C_CONC, C_LOBBY, 0.6), ks) * sof + efLamp(C_CONC, kf) * face + C_CONC * 0.025;
        C *= F_EAVE * mix(1.0, tex, 0.6);
        mixK = 0.9;
      } else if (efRole == 11) {
        // Y column. uv = (across the face -1..1, metres from the fitting). glow = how squarely the face meets the light.
        float x = vLmUv.x, d = vLmUv.y;
        float beam = exp(-x * x * 2.0 / (0.4 + d * 0.2));
        float k = g * (0.06 + 1.1 * exp(-d / 3.0) * (0.5 + 0.7 * beam) + 0.22 * exp(-d / 7.0));
        C = efLamp(C_CONC, k * F_COLUMN) * mix(1.0, tex, 0.6) + C_LOBBY * vLmInfo.z * 0.1 * F_COLUMN;
        C += vec3(0.01, 0.011, 0.014);
        mixK = 0.9;
      } else if (efRole == 12) {
        // Stone pedestal. uv = (metres across from the fitting, height). phase = height of the bracket.
        float x = vLmUv.x, y = vLmUv.y;
        float up = max(y, 0.0), w = 0.45 + up * 0.3;
        float k = g * (1.1 * exp(-x * x / (w * w)) * exp(-up / 2.4) + 0.6 * exp(-x * x / 0.35) * exp(-max(y - vLmInfo.z, 0.0) / 1.0) * step(vLmInfo.z, y));
        float crs = 1.0 - 0.3 * efLine((fract(y / 0.6) - 0.5) * 0.6, 0.012, pxm);
        C = (efLamp(mix(C_WARM, C_CONC, 0.6), k * F_PLINTH) + vec3(0.014, 0.012, 0.011) * (0.6 + 0.8 * g)) * crs * mix(1.0, tex, 0.5);
        mixK = 0.85;
      } else if (efRole == 13) {
        // Low wall under the glazing, with louvred vents.
        float s = vLmUv.x;
        float vent = lmBand(fract(s / 12.0) * 12.0, 6.0, 2.5, pxm) * step(efN.y, 0.5);
        C = efLamp(C_WARM, 0.03 + 0.1 * efWash(s, efY + 0.5, 12.0, 1.5, 4.0, pxm)) * (1.0 - 0.6 * vent) * F_PLINTH * tex;
        mixK = 0.7;
      } else if (efRole == 14) {
        // Paving that catches spill. glow carries the amount.
        float s = vLmUv.x;
        float k = g * (0.7 + 0.6 * lmN(vec2(s / 9.0, 1.0)));
        C = efLamp(C_LOBBY, 0.22 * k * F_APRON) * tex;
        how = 2; keep = 0.8;
      } else if (efRole == 15) {
        // Glazing bars stand dark against the foyer.
        C = mix(C_LOBBY, vec3(0.6, 0.65, 0.65), 0.5) * (0.012 + 0.03 * g) * F_MULLION;
      } else if (efRole == 16) {
        // Stone trim on the podium.
        float dirk = efN.y > 0.5 ? 1.3 : efN.y < -0.5 ? 0.5 : 1.0;
        C = efLamp(mix(C_PALE, C_WARM, 0.4), (0.035 * F_STONE + 0.12 * g * F_UPLIGHT) * dirk * F_TRIM) * clamp(A / 0.4, 0.2, 1.4);
        how = 2;
      } else if (efRole == 19) {
        C = efLamp(C_PALE, (0.03 + 0.15 * g) * F_TRIM) * clamp(A / 0.4, 0.3, 1.4);
        how = 2; keep = 0.7;
      }
      if (how == 1 && efRole != 15) C *= nearK;
    } else if (em == 25 && efRole >= 20) {
      how = 1;
      float s = vLmUv.x, y = vLmUv.y;
      vec3 a = clamp(vLmColor.rgb / 0.5, 0.05, 1.3);
      float L = efG;
      if (efRole == 20) {
        // uv = (along, height above the floor); phase = storey height
        C = efWall(s, y, max(vLmInfo.z, 2.0), floor(efY - y + 0.5) + lmU1.y, pxm);
      } else if (efRole == 21) {
        float H = max(vLmInfo.z, 2.0);
        float w = efWash(s, H - y - 0.3, 3.0, 2.4, 8.0, pxm);
        float slat = mix(0.7 + 0.3 * step(0.5, fract(s / 0.75)), 0.85, smoothstep(0.12, 0.35, pxm));
        float zone = 0.6 + 0.8 * lmN(vec2(s / 14.0, floor(efY - y)));
        C = efLamp(C_WARM, (0.08 + 0.9 * w + 0.5 * exp(-max(H - y, 0.0) / 0.6)) * slat * zone) * F_WOOD;
      } else if (efRole == 22) {
        // Soffit. uv = (along, depth from its front edge); phase = its depth.
        float D = max(vLmInfo.z, 1.0);
        float d = (fract((y + 0.6) / 3.0) - 0.5) * 3.0;
        float zone = 0.65 + 0.6 * lmN(vec2(s / 18.0, floor(efY)));
        float k = 0.22 + 0.3 * exp(-abs(d) / 0.6) + 0.5 * exp(-max(D - y, 0.0) / 0.9) * F_COVE + 0.25 * exp(-max(y, 0.0) / 0.5) * F_COVE;
        // beams across the soffit
        float beam = 1.0 - 0.6 * efLine((fract(s / 9.0) - 0.5) * 9.0, 0.25, pxm);
        C = efLamp(C_LOBBY, (k * F_CEIL * zone + 1.5 * efLine(d, 0.14, pxm) * F_LAMP) * beam);
      } else if (efRole == 23) {
        C = efLamp(C_LOBBY, 0.12 + 0.12 * lmN(vLmUv / 3.0)) * a;
      } else if (efRole == 24) {
        // Balcony front. v = 0 at its foot .. 1 at its head.
        float slat = mix(0.75 + 0.25 * step(0.5, fract(s / 0.6)), 0.88, smoothstep(0.1, 0.3, pxm));
        float zone = 0.7 + 0.6 * lmN(vec2(s / 16.0, floor(efY)));
        C = efLamp(C_WARM, (0.06 + 0.1 * y) * slat * zone) * F_WOOD;
        C += efLamp(C_LOBBY, 1.6 * efLine((y - 0.1) * 1.2, 0.08, pxm) * F_COVE * zone);
      } else if (efRole == 25) {
        C = efLamp(C_LOBBY, 0.12 + 0.3 * clamp(efN.y, 0.0, 1.0) + 0.06 * efN.x) * max(a, vec3(0.5));
      } else if (efRole == 26) {
        C = efLamp(C_LOBBY, 0.08 + 0.45 * smoothstep(0.0, 4.5, mod(efY - 0.6, 4.8))) * a * (0.55 + 0.6 * clamp(dot(efN, normalize(vec3(0.5, 0.2, 0.8))), -0.5, 1.0));
      } else if (efRole == 27) {
        C = efLamp(C_LOBBY, 0.1 + 0.25 * clamp(efN.y, 0.0, 1.0) + 0.15 * clamp(-efN.y, 0.0, 1.0)) * a;
      } else if (efRole == 28) {
        // Lit sign or poster. uv 0..1.
        float r = fract(vLmInfo.z * 7.7);
        vec3 hue = mix(C_PALE, 0.55 + 0.45 * lmHue(r), 0.3);
        float bars = mix(0.6 + 0.4 * step(0.5, fract(y * 4.0)) * step(0.3, lmH(floor(vec2(s * 8.0, y * 4.0)) + r * 9.0)), 0.75, smoothstep(0.05, 0.2, pxm));
        C = efLamp(hue, 0.7 * bars * F_LAMP);
      } else if (efRole == 29) {
        C = efLamp(C_LOBBY, 1.4 * F_COVE);
      } else {
        C = C_LOBBY * 0.04;
      }
      C *= L * F_FOYER * mix(1.0, vLmColor.a, 0.5);
    } else if (efSite) {
      float s = vLmUv.x;
      // Street light reaches faces turned toward Raffles Avenue more than the others.
      float dirk = 0.65 + 0.5 * clamp(dot(efN.xz, normalize(vec2(0.75, -0.65))), -0.6, 1.0);
      float swell = 0.6 + 0.8 * lmN(vec2((efP.x + efP.z) / 25.0, efY / 12.0));
      if (em == 23 || em == 27) {
        how = 2;
        vec2 bc = max(t1.xy, vec2(0.3));
        vec2 bg = vLmUv / bc; bg.x += mod(floor(bg.y), 2.0) * 0.5;
        vec2 be = (0.5 - abs(fract(bg) - 0.5)) * bc;
        float baa = 1.0 - smoothstep(0.1, 0.35, pxm);
        float relief = clamp(1.0 + (tex - 0.95) * 2.0, 0.5, 1.4);
        relief *= mix(1.0, (0.88 + 0.24 * lmH(floor(bg) + t4.y)) * (1.0 - 0.45 * efLine(min(be.x, be.y), 0.015, pxm)), baa);
        vec3 a = mix(vec3(efL(vLmColor.rgb)), vLmColor.rgb, 0.45) / 0.36 * relief;
        a = clamp(a, 0.15, 1.5);
        float amb = 0.03 * dirk * swell * (0.7 + 0.5 * exp(-max(efY, 0.0) / 8.0));
        float up = 0.0;
        vec3 spill = vec3(0.0);
        if (em == 27 && lmU1.y > 0.0) {
          // Wall with openings: lmU1.yzw = bay width, bay height, rows. Grazers stand on the piers.
          float bw = lmU1.y, bh = lmU1.z, y0 = lmU0.x + 0.2;
          float bi = floor(s / bw + 0.5), x = s - bi * bw;
          float r = lmH(vec2(bi, t4.y));
          float foot = y0 < 6.0 ? max(y0 - 1.0, 0.0) : y0 - 0.6;
          if (y0 > 10.0) foot = 10.6;
          float d = efY - foot;
          float w = 0.35 + max(d, 0.0) * 0.2;
          float on = step(0.3, r) * (0.6 + 0.7 * fract(r * 7.0));
          up = on * mix(exp(-x * x / (w * w)), 0.5, smoothstep(1.2, 2.4, w)) * exp(-max(d, 0.0) / 4.5) * smoothstep(-0.3, 0.4, d);
          // light thrown back onto the wall around lit openings
          float row = clamp(floor((efY - y0) / bh), 0.0, max(lmU1.w - 1.0, 0.0));
          vec2 q = vec2((fract(s / bw) - 0.5) * bw, efY - y0 - (row + 0.5) * bh);
          vec2 e = max(abs(q) - vec2(bw, bh) * vec2(0.33, 0.33), 0.0);
          float wr = lmH(vec2(floor(floor(s / bw) / 2.0), row + t4.y));
          spill = C_WARM * 0.05 * exp(-length(e) / 0.7) * step(0.5, lmU1.w) * step(1.0 - F_DENSE, wr) * F_SPILL;
          // shade under the coping
          amb *= 1.0 - 0.3 * smoothstep(y0 + bh * lmU1.w + 1.0, y0 + bh * lmU1.w + 2.5, efY);
        } else if (em == 27) {
          // reveals
          spill = C_WARM * 0.35 * efG * F_SPILL;
          amb *= 0.6;
        } else {
          // Banded cladding: a few broad uplights from the foot.
          float sp = 6.0, id = floor(s / sp), x = (fract(s / sp) - 0.5) * sp;
          float r = lmH(vec2(id, t4.y));
          float d = max(efY - 0.3, 0.0), w = 0.7 + d * 0.3;
          up = (0.35 + 0.8 * r) * mix(exp(-x * x / (w * w)), 0.55, smoothstep(1.5, 3.0, w)) * exp(-d / 6.0);
          up += 0.2 * exp(-d / 6.0) * (0.5 + lmN(vec2(s / 10.0, 2.0)));
          // a second row of grazers on the ledge above the canopy
          float d2 = efY - 9.0, x2 = (fract(s / sp + 0.5) - 0.5) * sp, w2 = 0.5 + max(d2, 0.0) * 0.25;
          float r2 = lmH(vec2(floor(s / sp + 0.5), t4.y + 5.0));
          up += step(0.35, r2) * (0.4 + 0.6 * r2) * exp(-x2 * x2 / (w2 * w2)) * exp(-max(d2, 0.0) / 3.5) * smoothstep(-0.2, 0.4, d2);
          if (t3.r <= 0.0) up *= 0.5;
        }
        if (abs(efN.y) > 0.7 && em == 23) { amb *= 0.3; up = 0.0; }
        C = (efLamp(mix(C_PALE, C_WARM, 0.35), amb * F_STONE) + efLamp(mix(C_WARM, C_PALE, 0.55), 0.22 * up * F_UPLIGHT) + spill) * a * mix(1.0, vLmColor.a, 0.6);
      } else if (em == 30 || em == 31) {
        vec2 cs = t1.xy, ws = t1.zw;
        vec2 uv = vLmUv - vec2(0.0, t5.y);
        vec2 id = floor(uv / cs), q = (uv / cs - id - 0.5) * cs;
        bool built = lmU0.x > 0.5;
        float grp = floor((id.x + id.y * 2.0) / t7.z);
        float present = built ? 1.0 : step(0.0, id.y) * step(id.y, t5.z - 0.5);
        float cov = built ? 1.0 : lmBand(q.x, 0.0, ws.x * 0.5, pxm) * lmBand(q.y, 0.0, ws.y * 0.5, pxm) * present;
        float lr = built ? vLmInfo.z : lmH(vec2(grp * 1.3 + 7.0, id.y + t4.y));
        float br = lmH(id + 17.0 + t4.y);
        float was = built ? step(0.01, efG) : step(lr, t4.x);
        float pick = fract(lr * 3.7 + 0.11) * 0.65 + br * 0.35;
        float lit = max(was * step(0.08, br), step(pick, F_DENSE * (em == 31 ? 1.1 : 1.0)));
        float lvl = (0.45 + 0.8 * fract(lr * 41.7)) * (0.8 + 0.4 * br);
        vec2 qq = clamp(q / ws, -0.5, 0.5);
        float nx = max(t7.w, 1.0), ny = max(t8.x, 1.0);
        vec2 pe = (0.5 - abs(fract((qq + 0.5) * vec2(nx, ny)) - 0.5)) * ws / vec2(nx, ny);
        float mull = built && lmU0.x < 1.5 ? 0.0 : max(efLine(pe.x, 0.05, pxm), efLine(pe.y, 0.05, pxm));
        vec3 room = efRoom(qq, ws, vec3(slide / max(ndv, 0.3), 1.0), lr + br * 0.37, pxm);
        room = max(room * pow(max(efL(room), 1e-3) / 0.3, F_WINC - 1.0), 0.0);
        vec3 W = room * lit * lvl * 0.75 * F_WIN * (1.0 - mull) + vec3(0.008, 0.009, 0.012) * (1.0 - lit);
        if (built) { C = W; how = 1; mixK = 0.92; }
        else if (cov > 0.01) { C = W * cov; how = 1; mixK = 0.85 * cov; }
      } else if (em == 25) {
        // Modelled rooms behind shopfronts and lobbies.
        int kind = int(lmU0.x + 0.5);
        vec3 a = clamp(vLmColor.rgb / 0.45, 0.08, 1.4);
        float was = smoothstep(0.08, 0.3, efG);
        vec2 cell = floor(efP.xz / 6.0);
        float r = lmH(cell + 3.0);
        float L = mix(0.55 * step(1.0 - F_DENSE, r) + 0.06, clamp(0.6 + 0.6 * efG, 0.6, 1.3), was);
        float k;
        float fy = clamp(efY / 4.2, 0.0, 1.0);
        if (efY > 4.8) fy = clamp((efY - 5.0) / 3.6, 0.0, 1.0);
        if (kind == 3) {
          vec2 g = (fract(vLmUv / 2.0) - 0.5) * 2.0;
          float d = length(g);
          C = efLamp(C_LOBBY, 0.4 + 0.2 * exp(-d / 0.6) + 1.8 * efDot(d, 0.13, pxm) * F_LAMP);
        } else if (kind == 2) C = efLamp(C_LOBBY, 0.16) * a;
        else if (kind == 1 || kind == 4 || kind == 5) {
          float w = efWash(s, (1.0 - fy) * 4.0, 2.6, 2.2, 6.0, pxm);
          k = 0.22 + 0.6 * w + 0.3 * fy * fy;
          vec3 lc = mix(C_WARM, C_LOBBY, kind == 1 ? 0.2 : 0.4 + 0.6 * r);
          C = efLamp(lc, k * 0.8) * mix(vec3(1.0), a, 0.6) * tex;
        } else C = efLamp(mix(C_WARM, C_LOBBY, 0.6), 0.2 + 0.25 * clamp(efN.y, 0.0, 1.0) + 0.1 * fy) * a;
        C *= L * F_ROOM * mix(1.0, vLmColor.a, 0.4);
        how = 1; mixK = 0.9;
      } else if (em == 22) {
        // Canopy soffits: rows of downlights and spill from the shopfronts.
        how = 2; keep = 0.75;
        vec3 a = clamp(mix(vec3(efL(A)), A, 0.6) / 0.45, 0.2, 1.4);
        bool lane = t5.z > 5.5;
        if (lane) {
          // uv = (along, 0 at the wall .. 14 at the edge)
          float v = vLmUv.y;
          vec2 cs = vec2(4.2857, 4.2);
          vec2 g = (fract(vec2(s, v - 0.6) / cs) - 0.5) * cs;
          float d = length(g);
          float inb = step(v, 9.0);
          float rib = 1.0 - 0.35 * efLine((fract(s / 2.1429 + 0.5) - 0.5) * 2.1429, 0.06, pxm);
          float k = 0.015 + 0.2 * exp(-v / 4.0) * F_SPILL + inb * 0.3 * exp(-d / 1.0);
          // light from the lane grazes the lower curve of the nose and dies away toward its lip
          float nose = smoothstep(9.5, 11.5, v) * (1.0 - smoothstep(11.8, 13.8, v));
          k += nose * 0.1;
          k *= 0.65 + 0.7 * lmN(vec2(s / 10.0, 4.0));
          C = efLamp(mix(C_LOBBY, C_PALE, 0.4), k * rib) * a + efLamp(C_LOBBY, 2.5 * efDot(d, 0.18, pxm) * inb * F_LAMP);
        } else {
          float sp = max(t5.z, 2.0);
          vec2 g = (fract(vLmUv / sp) - 0.5) * sp;
          float d = length(g);
          C = efLamp(C_LOBBY, 0.03 + 0.18 * exp(-d / (sp * 0.25))) * a + efLamp(C_LOBBY, 1.5 * efDot(d, 0.14, pxm) * F_LAMP);
        }
        C *= F_SOFFIT;
      } else if (em == 21) {
        how = 2;
        C = efLamp(C_WARM, 0.03 * F_STONE + 0.12 * efWash(s, efY - 13.0, 6.0, 3.0, 2.0, pxm) * F_UPLIGHT) * clamp(A / 0.36, 0.2, 1.4);
      } else if (em == 20 && efRole == 0) {
        how = 2; keep = 0.85;
        vec3 a = clamp(A / 0.4, 0.1, 1.5);
        if (efN.y > 0.7) C = efLamp(C_LOBBY, 0.1 * efG * F_APRON) * a;
        else C = efLamp(mix(C_PALE, C_WARM, 0.4), (0.02 * dirk * F_STONE + 0.08 * efG * F_POSTS)) * a;
      }
    }
${EL_CODE}    if (how > 0) {
      C *= F_GAIN;
      float l = max(efL(C), 1e-5);
      C = mix(vec3(l), C, F_SAT);
      if (how == 1) {
        C *= clamp(pow(l / 0.4, F_CONTRAST - 1.0), 0.6, 1.6);
        efSet(C, mixK);
      } else efAdd(C, keep);
    }
  }
}
`;
