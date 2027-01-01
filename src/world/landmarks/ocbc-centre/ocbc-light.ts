// Physically motivated daylight on OCBC Centre. Sky light with a direction and ground bounce models the cores,
// each office pane mirrors a ring of neighbouring towers over an interior-mapped room, and the overhang above
// every pane decides how much of that reflection escapes.
import { slotIndex } from '../../../render/lighting/shared/state';
import { CORNER, DEPTH, FIN, GBAY, GW, PROF } from './ocbc-geo-look';
import { F, FLOORS, FRAME, GLAZE, HALL, TD, TIERS } from './plan';

const g = (v: number) => v.toFixed(4);
const C = Math.cos(-FRAME.rotationY).toFixed(5), S = Math.sin(-FRAME.rotationY).toFixed(5);
const TH = FLOORS * F;
const [T0, T1, T2] = TIERS;

export const LIGHT_VERT_PARS = /* glsl */`
const float L_D = 1.4; const float L_FD = 0.7; const float L_hw = 0.07; const float L_o0 = 0.85; const float L_o1 = 3.0; const float L_o2 = 3.3;
uniform vec4 uFitK[12];
uniform highp sampler2D uLmTable;
float lvY(float fy) {
  if (abs(fy - ${g(PROF[0])}) < 0.01) return L_o0;
  if (abs(fy - ${g(PROF[1])}) < 0.01) return L_o1;
  if (abs(fy - ${g(PROF[2])}) < 0.01) return L_o2;
  return fy;
}
`;
export const LIGHT_VERT = /* glsl */`
if (uFitK[0].x > 0.5 && uLmNight < 0.5) {
  vec3 p = position;
  float az = abs(p.z), ax = abs(p.x), sz = p.z < 0.0 ? -1.0 : 1.0, sx = p.x < 0.0 ? -1.0 : 1.0;
  if (az > ${g(TD - 4.0)} && az < ${g(TD + 0.01)} && ax < ${g(GW + 0.01)} && p.y > ${g(T0 - 0.01)}) {
    float y0 = p.y < ${g(T1 - 2)} ? ${g(T0)} : p.y < ${g(T2 - 2)} ? ${g(T1)} : ${g(T2)};
    float ty = p.y - y0;
    int kind = int(texelFetch(uLmTable, ivec2(10, int(lmInfo.x + 0.5)), 0).x + 0.5);
    if (ty > -0.01 && ty < ${g(TH + 0.01)} && kind >= 20 && kind <= 24) {
      float row = floor((ty + 0.01) / ${g(F)}), fy = ty - row * ${g(F)};
      transformed.y = y0 + row * ${g(F)} + lvY(fy);
      bool ret = lmInfo.z > 0.5;
      float sc = L_D / ${g(DEPTH)};
      float dF = ${g(TD)} - az, dS = ${g(GW)} - ax;
      if (kind == 22 || kind == 24 || kind == 21) {
        bool finF = !ret && (kind == 21 || abs(normal.x) > 0.5);
        bool finR = ret && (kind == 21 || (abs(normal.z) > 0.5 && lmInfo.y > 0.8));
        if (finF) {
          float u = p.x + ${g(GW - CORNER)}, c = floor(u / ${g(GBAY)} + 0.5) * ${g(GBAY)};
          transformed.x = c + (u - c) * (L_hw / ${g(FIN)}) - ${g(GW - CORNER)};
          if (dF > 0.5) transformed.z = sz * (${g(TD)} - L_FD);
        } else if (finR) {
          float c = ${g(TD - CORNER)};
          transformed.z = sz * (c + (az - c) * (L_hw / ${g(FIN)}));
          if (dS > 0.5) transformed.x = sx * (${g(GW)} - L_FD);
        } else if (kind != 21) {
          if (dF < ${g(DEPTH + 0.01)}) transformed.z = sz * (${g(TD)} - dF * sc);
          if (dS < ${g(DEPTH + 0.01)}) transformed.x = sx * (${g(GW)} - dS * sc);
        }
      }
    }
  }
}
`;

export const LIGHT_PARS = /* glsl */`
const float L_D = 1.4; const float L_FD = 0.7; const float L_band = 1.0; const float L_bayao = 0.3; const float L_beam = 0.97; const float L_bevel = 0.7;
const float L_canopy = 1.2; const float L_ceil = 0.09; const float L_ceilmix = 0.5; const float L_cheek = 0.4; const float L_con = 1.12; const float L_cool = 0.8;
const float L_cut = 0.65; const float L_disc = 1.0; const float L_edge = 0.2; const float L_eglass = 1.0; const float L_env = 0.35; const float L_erefl = 0.12;
const float L_eshop = 0.85; const float L_espan = 1.2; const float L_f0 = 0.45; const float L_farcore = 1.3; const float L_farfilt = 0.65; const float L_farfin = 1.0;
const float L_farg = 1.25; const float L_fargl = 0.75; const float L_farhw = 0.12; const float L_farmin = 0.3; const float L_farpar = 0.3; const float L_farrev = 0.3;
const float L_farround = 0.25; const float L_farsky = 0.2; const float L_farslot = 0.3; const float L_farsplit = 0.7; const float L_fartsof = 1.3; const float L_farvar = 0.2;
const float L_fin = 1.05; const float L_foot = 0.2; const float L_gap = 2.2; const float L_grad = 0.3; const float L_grain = 1.0; const float L_gran = 0.92;
const float L_graze = 1.2; const float L_hall = 1.0; const float L_hw = 0.07; const float L_joint = 0.12; const float L_knee = 1.0; const float L_lamp = 0.015;
const float L_link = 1.0; const float L_low = 1.25; const float L_midg = 0.85; const float L_minr = 0.12; const float L_mir = 0.15; const float L_mot = 0.35;
const float L_mul = 0.65; const float L_o0 = 0.85; const float L_o1 = 3.0; const float L_o2 = 3.3; const float L_o2f = 3.45; const float L_occ = 0.9;
const float L_occS = 0.06; const float L_photo = 0.45; const float L_pier = 0.2; const float L_pvar = 0.04; const float L_red = 1.0; const float L_redg = 0.8;
const float L_refl = 0.6; const float L_retk = 0.8; const float L_rev = 1.3; const float L_rfk = 0.5; const float L_rim = 0.4; const float L_rise = 0.2;
const float L_room = 0.14; const float L_round = 0.2; const float L_rv = 0.1; const float L_sat = 0.95; const float L_sky = 0.3; const float L_skyk = 1.0;
const float L_slot = 0.1; const float L_sof = 0.5; const float L_split = 0.5; const float L_steep = 0.4; const float L_tile = 1.2; const float L_tilt = 0.05;
const float L_trans = 1.0; const float L_tsof = 0.9; const float L_under = 0.25; const float L_var = 0.3; const float L_warm = 0.15;
vec3 lMul = vec3(1.0);
float lHold = 0.0;
bool lOn() { return uFitK[0].x > 0.5 && uLmNight < 0.5; }
vec3 lToL(vec3 d) { return vec3(d.x * ${C} + d.z * ${S}, d.y, -d.x * ${S} + d.z * ${C}); }
vec3 lSunL() {
#ifdef SR_LIT
  return srBound ? lToL(srLightDir) : vec3(0.78, 0.62, 0.06);
#else
  return vec3(0.78, 0.62, 0.06);
#endif
}
float lFar() { return smoothstep(200.0, 240.0, distance(vec3(${g(FRAME.origin[0])}, 60.0, ${g(FRAME.origin[2])}), cameraPosition)); }
// Sky light on a wall, leaning a little toward the sun; 1 on the flat front.
float lSky(vec2 n, float sz, float amt) {
  vec2 h = normalize(lSunL().xz + 1e-4);
  vec2 d = normalize(vec2(h.x * 0.6, sz));
  return clamp(1.0 + amt * (dot(n, d) - abs(d.y)), 0.6, 1.3);
}
const vec3 L_SKY = vec3(0.95, 0.99, 1.04), L_BOUNCE = vec3(1.05, 1.0, 0.94);
const vec3 L_LUM = vec3(0.2126, 0.7152, 0.0722);
// The street and skyline opposite, from the photographed panorama. u wraps by folding, v runs up.
vec3 lCity(vec2 t, vec2 dx, vec2 dy) {
  vec2 q = vec2(oFold(t.x), 1.0 - clamp(t.y, 0.0, 1.0));
  vec2 m = O_EDGE / O_REFL.zw;
  return textureGrad(uOPhoto, O_REFL.xy + clamp(q, m, 1.0 - m) * O_REFL.zw, dx * O_REFL.zw, dy * O_REFL.zw).rgb;
}

// One office pane. q: bays along the glass and metres up the tier; v: view ray (along, up, inward);
// o: 0..1 up the visible opening; w: filter in bays and in opening heights.
vec3 lPane(vec2 q, float B, vec3 v, float o, float tierI, float south, float seed, vec2 w, float gain, float split, float minr, float vary, out vec3 lamps) {
  float A1 = L_o1;
  float bx = q.x, row = floor(q.y / ${g(F)}), fy = q.y - row * ${g(F)};
  vec2 pid = vec2(floor(bx * 2.0), row) + seed * 23.0 + tierI * 31.0;
  float aa = 1.0 - smoothstep(0.12, 0.5, max(w.x, w.y));
  float grp = floor(bx / 3.0 + lmH(vec2(row, seed + tierI)) * 3.0);
  float rg = lmH(vec2(grp + seed + tierI * 13.0, row + 4.0)), rp = lmH(pid + 1.7), rp2 = lmH(pid + 6.1);

  // reflection of the skyline opposite, each pane set a little off true
  vec3 n = normalize(vec3((rp - 0.5) * L_tilt, (rp2 - 0.5) * L_tilt, -1.0));
  vec3 R = reflect(v, n);
  vec2 rt = vec2(R.x * 0.8 + bx * 0.025 + seed * 0.37 + tierI * 0.41, 0.4 + 0.55 * oFold(row / 14.0 * 0.8 + R.y * 0.3 + o * 0.05));
  vec3 city = lCity(rt, vec2(w.x * 0.03 + 0.004, 0.0), vec2(0.0, w.y * 0.06 + 0.01));
  float cl = dot(city, L_LUM);
  vec3 env = L_SKY * mix(1.0, clamp(cl / 0.3, 0.45, 1.5), L_env * mix(0.4, 1.0, aa));
  // the overhang hides the upper sky from the head of the pane
  float hw = max(w.y, L_occS);
  float vis = mix(1.0 - split, smoothstep(split - hw, split + hw, o), aa);
  vis = mix(1.0, minr, vis);
  float Fr = L_f0 + (1.0 - L_f0) * pow(1.0 - clamp(v.z, 0.0, 1.0), 5.0);

  // room behind the glass: ceiling, floor, back wall and partitions every two bays
  float RW = B * 2.0;
  vec3 ro = vec3((fract(bx * 0.5) - 0.5) * RW, fy, 0.0);
  vec3 rd = vec3(v.x + 1e-4, v.y + 1e-4, max(v.z, 0.15));
  vec3 lim = vec3(rd.x > 0.0 ? RW * 0.5 : -RW * 0.5, rd.y > 0.0 ? A1 + 0.15 : 0.0, 4.5);
  vec3 tt = (lim - ro) / rd;
  float t = max(min(min(tt.x, tt.y), tt.z), 0.0);
  vec3 hit = ro + rd * t;
  bool ceilH = t == tt.y && rd.y > 0.0;
  float inner = t == tt.y ? (rd.y > 0.0 ? 0.85 : 0.7) : t == tt.x ? 0.75 : 1.15;
  inner = mix(0.9, inner * (1.0 - 0.07 * hit.z), aa);
  // photographed interiors give the rooms their texture
  vec2 fq = vec2(clamp(bx / 11.0, 0.0, 0.999), (clamp(row, 0.0, 13.0) + clamp(o, 0.0, 0.999)) / ${g(FLOORS)});
  vec2 qs = w / vec2(11.0, ${g(FLOORS)});
  vec3 ph = clamp(fitGlass(fq, tierI, south, vec2(qs.x, 0.0), vec2(0.0, qs.y)) / vec3(0.101, 0.118, 0.141), vec3(0.5), vec3(1.7));
  float k = 1.0 + ((rg - 0.5) * 1.0 + (rp - 0.5) * 0.4) * vary * mix(0.4, 1.0, aa);
  vec3 room = mix(L_BOUNCE, L_SKY, 0.6) * L_room * inner * mix(vec3(1.0), ph, L_photo);
  vec3 c = (room * (1.0 - Fr) + env * L_refl * Fr) * k * mix(vec3(1.0), ph, L_photo * 0.5);
  c *= vis * (1.0 + L_grad * (0.5 - clamp(o / split, 0.0, 1.0)) * aa);
  float fx = fract(bx), ed = min(fx, 1.0 - fx) * B;
  c *= mix(1.0, 1.0 - L_bayao * (1.0 - smoothstep(0.0, 0.7, ed)), aa);
  float mul = fCov(bx, 0.485, 0.515, w.x) * L_mul;
  c *= (1.0 - mul) * gain;

  // ceiling lights in a few runs of offices
  float lon = step(0.85, lmH(vec2(grp + seed * 3.0 + tierI * 5.0, row + 12.0)));
  vec2 lc = fract(hit.xz / vec2(B * 0.5, 3.0)) - 0.5;
  float lw = w.x * 2.0;
  float ld = ceilH ? (1.0 - smoothstep(0.02, 0.05 + lw, abs(lc.x))) * (1.0 - smoothstep(0.12, 0.25, abs(lc.y))) : 0.0;
  lamps = vec3(1.0, 0.93, 0.84) * lon * ld * L_lamp * aa * (1.0 - mul) / (1.0 + lw * 4.0);
  return c;
}

// The hall photograph without the glass fins drawn into it, so the front reads as one frameless sheet.
vec3 lHall(vec2 t, vec2 dx, vec2 dy) {
  t.x = 0.015 + 0.97 * t.x;
  float x = t.x * 1024.0;
  vec2 seam = x < 290.0 ? vec2(165.0, 188.0) : x < 510.0 ? vec2(388.0, 403.0) : x < 730.0 ? vec2(617.0, 630.0) : vec2(832.0, 854.0);
  if (x > seam.x && x < seam.y) {
    float f = (x - seam.x) / (seam.y - seam.x);
    vec2 bx = vec2(max(abs(dx.x), 0.006), 0.0);
    return mix(fitAt(FIT_HALL, vec2(seam.x / 1024.0 - 0.004, t.y), bx, dy), fitAt(FIT_HALL, vec2(seam.y / 1024.0 + 0.004, t.y), bx, dy), f);
  }
  return fitAt(FIT_HALL, t, dx, dy);
}

// Granite in tall panels: the photographed grain, fine joints and gentle differences between panels.
vec3 lStone(vec2 p, vec2 dx, vec2 dy) {
  float sc = 7.2 / L_tile;
  vec3 a = fitTile(FIT_STONE, p / sc, dx / sc, dy / sc) * 2.0;
  vec2 ms = vec2(9.6, 57.6);
  float b = fitTile(FIT_MOT, p / ms, dx / ms, dy / ms).g * 2.0;
  vec2 cell = sc / vec2(12.0, 4.0);
  vec2 q = p / cell, w = max((abs(dx) + abs(dy)) / cell, vec2(1e-4));
  float aa = 1.0 - smoothstep(0.2, 0.7, max(w.x, w.y));
  float j = max(fCov(q.x, -0.015, 0.015, w.x), fCov(q.y, -0.005, 0.005, w.y));
  float r = lmH(floor(q) + 3.1) - 0.5, r2 = lmH(floor(q / vec2(4.0, 2.0)) + 8.3) - 0.5;
  vec3 base = mix(FIT_GRANITE * uFitK[3].rgb, vec3(dot(FIT_GRANITE, L_LUM)) * vec3(1.0, 1.0, 1.01), L_cool);
  float k = (1.0 - L_joint * j) * (1.0 + (r * 1.5 + r2) * L_pvar * aa);
  return base * uFitK[2].x * max(mix(vec3(1.0), a, L_grain), vec3(0.2)) * mix(1.0, b, L_mot) * k;
}
`;

/** Inside the shading of the remodelled tower, before its gains are written. */
export const LIGHT_GEO = /* glsl */`
if (lOn()) {
  float lfar = lFar();
  if (gk <= 30) {
    float A0 = L_o0, A1 = L_o1, A2 = L_o2, OH = A1 - A0;
    bool inT = ty < ${g(TH - 0.005)};
    float row = floor((ty + 0.005) / G_F), fy = max(ty - row * G_F, 0.0);
    float bg = mix(L_band, L_farg, lfar) * (ret ? L_retk : 1.0);
    band = mix(band, vec3(dot(band, L_LUM)), 0.7);
    vec3 v = normalize(vec3(par, 1.0));
    float st = smoothstep(0.2, 1.0, par.y);
    float mid = smoothstep(90.0, 150.0, length(eye));
    float gainG = (1.0 - L_steep * st) * mix(1.0, L_midg, mid);
    vec3 lamps = vec3(0.0);
    if (gk == 20) {
      if (inT && !(ret && u > bay - 0.01)) {
        // rounded arrises: the top edge of each member catches sky, the lower edge falls off
        bool para = fy < A0 + 0.02;
        float lo = para ? 0.0 : A1, hi = para ? A0 : A2;
        float e = max(0.05, fw.y);
        float up = smoothstep(hi - e * 1.5, hi, fy), dn = 1.0 - smoothstep(lo, lo + e * 1.5, fy);
        float aa = 1.0 - smoothstep(0.15, 0.4, fw.y);
        k *= 1.0 + L_bevel * aa * (0.2 * up - 0.3 * dn + 0.12 * ((fy - lo) / (hi - lo) - 0.5));
        if (!para) k *= L_beam;
      }
      k *= bg * (1.0 + L_rise * (ty / ${g(TH)} - 0.5));
    } else if (gk == 21) {
      k = L_fin * bg;
    } else if (gk == 23) {
      k = L_slot * bg;
    } else if ((gk == 22 || gk == 24) && inT) {
      float d = max(into, 0.0);
      bool cheekF = gk == 22 && abs(lmWorldN.y) < 0.5 && vLmInfo.y > 0.8;
      float o = clamp((fy - par.y * d - A0) / OH, 0.0, 1.0);
      if (gk == 22 && lmWorldN.y < -0.5 && fy < 0.05) {
        k = L_slot * 1.3 * bg;   // ceiling of the slot
      } else if (cheekF) {
        float dd = clamp(d / max(L_FD, 0.1), 0.0, 1.0);
        float side = gDir(lmWorldN.xz).x;
        k = L_cheek * (1.0 + 0.2 * side) * mix(1.25, 0.65, dd) * mix(1.1, 0.75, clamp((fy - A0) / OH, 0.0, 1.0)) * bg;
      } else if (gk == 22 && lmWorldN.y > 0.5) {
        k = L_cheek * bg;
      } else if (gk == 22 && abs(lmWorldN.y) < 0.5) {
        k = L_pier * mix(1.1, 0.7, o) * bg;
      } else {
        vec2 q = vec2((u + par.x * (L_D - d)) / bay + cOff, row * G_F + clamp(fy + par.y * (L_D - d), A0, A1 - 0.01));
        vec3 col = lPane(q, bay, v, o, tierI, south, seed, fw / vec2(bay, OH), gainG, L_split * (1.0 - 0.25 * st), L_minr, L_var, lamps);
        if (gk == 22) {
          // ceiling of the recess, lit by bounce off the parapet below
          float dd = clamp(d / L_D, 0.0, 1.0);
          vec3 cc = L_BOUNCE * L_ceil * mix(1.4, 0.6, dd);
          float cm = L_ceilmix * (1.0 - smoothstep(0.6, 0.95, o));
          col = mix(cc, col, cm); lamps *= cm;
        }
        glc = col * bg; add = lamps; glassK = 1.0; k = 0.0; outN = faceN;
      }
    } else if (gk == 25) {
      vec2 w = fw * mix(1.0, L_farfilt, lfar);
      vec2 pr = clamp(par, vec2(-2.0), vec2(2.0)) * L_farpar;
      float gy = ty / G_F, wy = w.y / G_F;
      float a = A0 / G_F, b = A1 / G_F, cc = mix(A2, L_o2f, lfar) / G_F;
      float open = fCov(gy, a, b, wy);
      float slot = fCov(gy, cc, 1.0, wy);
      float bnd = max(1.0 - open - slot, 0.0);
      float gx = u / bay, wx = w.x / bay, hf = mix(L_hw, L_farhw, lfar) / bay;
      float span = ret ? fIn(gx, -hf, 1.0 + hf, wx) : fIn(gx, -hf, 11.0 + hf, wx);
      float fin = fCov(gx, -hf, hf, wx) * span;
      float sxp = clamp(pr.x * L_FD / bay, -0.5, 0.5);
      float cheek = max(fCov(gx, min(-hf, -hf - sxp), max(hf, hf - sxp), wx) * span - fin, 0.0);
      float syp = clamp(pr.y * L_D / G_F, -(b - a) * 0.6, (b - a) * 0.6);
      float lid = min(syp > 0.0 ? fCov(gy, b - syp, b, wy) : fCov(gy, a, a - syp, wy), open);
      float o = clamp((fy - A0) / OH, 0.0, 1.0);
      vec2 q = vec2(gx + cOff, row * G_F + clamp(fy, A0, A1 - 0.01));
      vec3 col = lPane(q, bay, v, o, tierI, south, seed, w / vec2(bay, OH), mix(gainG, L_fargl, lfar), mix(L_split, L_farsplit, lfar), mix(L_minr, L_farmin, lfar), mix(L_var, L_farvar, lfar), lamps);
      float cFin = open * fin, cCheek = open * cheek, rest = open - cFin - cCheek;
      float cLid = rest * (lid / max(open, 1e-3));
      float cGlass = max(rest - cLid, 0.0);
      k = bnd * grain + cFin * L_farfin + (cCheek + cLid) * L_farrev + slot * L_farslot;
      sunK = (bnd + cFin + 0.3 * (cCheek + cLid)) / max(k, 1e-3);
      weight = k; gain = bg * (1.0 + L_rise * (ty / ${g(TH)} - 0.5)); glassK = cGlass;
      glc = col * cGlass; add = lamps * cGlass;
    } else if (gk == 27) {
      // bounce from the street reaches the lip; the root of the cantilever stays in shade
      float d = clamp((G_D - fp.y) / 5.5, 0.0, 1.0);
      k *= mix(L_tsof, L_fartsof, lfar) * (1.0 + L_sof * (0.3 - d));
    }
  }
  if (gk >= 31) {
    k *= L_canopy;
    if (gk == 31) band = mix(band, vec3(dot(band, L_LUM)), 0.6);
  }
}
`;

export const LIGHT_POST = /* glsl */`
if (lOn() && fTag > 0.5 && fTag < 1.5) {
  vec2 lp = oLocal();
  float y = vLmWorld.y - 4.0, far = lFar(), sz = lp.y > 0.0 ? 1.0 : -1.0;
  vec3 n = lToL(lmWorldN);
  float ax = abs(fPhase), un = oUnder(y), ov = oOver(y);
  float inside = 1.0 - smoothstep(18.5, 22.0, ax);
  vec2 sp = vec2(fPhase + (lp.y > 0.0 ? 50.0 : 0.0), y);
  diffuseColor.rgb = lStone(sp, dFdx(sp), dFdy(sp));
  // sky visibility: the cantilever overhead and the tier beside each core hide part of the dome
  float turn = smoothstep(19.5, 36.0, ax);
  float beside = (un > 50.0 && ov > 50.0) ? exp(-max(ax - 19.5, 0.0) / 2.2) : 0.0;
  float nearK = (1.0 - L_under * inside * exp(-max(un - 1.1, 0.0) / 5.0)) * (1.0 - L_edge * beside) * (1.0 - L_round * turn * turn);
  nearK *= (1.0 - L_foot * exp(-max(y - 0.9, 0.0) / 1.5)) * lSky(n.xz, sz, L_sky) * L_gran;
  // contact shade where the wall meets the jambs of the portal
  if (sz < 0.0 && y < ${g(HALL.top + 2)}) nearK *= 1.0 - 0.5 * L_foot * exp(-max(max(ax - ${g(HALL.hw)}, y - ${g(HALL.top)}), 0.0) / 0.8);
  nearK *= mix(1.0, dot(fitAmb, vec3(0.333)), L_occ * 0.5);
  float gapK = (ov < 50.0 && un < 50.0) ? mix(1.0, L_gap, inside) : 1.0;
  float farK = L_farcore * gapK * (1.0 - L_farround * turn * turn) * (1.0 - L_edge * beside) * lSky(n.xz, sz, L_farsky);
  farK *= 1.0 + L_rise * (clamp(y / 150.0, 0.0, 1.0) - 0.5);
  fitAmb = vec3(mix(nearK, dot(fitAmb, vec3(0.333)) * farK, far));
  fitDir *= mix(L_gran, 1.0, far);
  lHold = 1.0 - far;
}
if (lOn() && uOOn > 0.5) {
  if (fTag > 5.5 && fTag < 6.5) {
    // Centre East: cooler coated glass that mirrors the skyline, shaded under each spandrel
    vec2 lp = oLocal();
    float bow = oBow(lp);
    vec3 e = normalize(vLmWorld - cameraPosition);
    vec3 R = reflect(e, lmWorldN);
    vec2 cid = vec2(floor(bow / 1.3), id.y);
    float jit = (lmH(cid + 2.0) - 0.5) * 0.04;
    vec3 rf = lCity(vec2(atan(R.x, R.z) * 0.8 + bow / 60.0 + jit, 0.45 + 0.5 * oFold(vLmWorld.y / 70.0 + R.y * 0.3 + jit)), vec2(0.004 + fw.x / 60.0, 0.0), vec2(0.0, 0.01 + fw.y / 70.0));
    float Fr = L_erefl + 0.3 * pow(1.0 - clamp(dot(-e, lmWorldN), 0.0, 1.0), 3.0);
    float sh = mix(1.0, 0.6, smoothstep(0.7, 1.0, pf.y));
    oAdd = mix(oAdd, rf * 0.3 * glassK * lmDisplay(), Fr) * L_eglass * sh;
  } else if (fTag > 6.5) {
    oAdd *= L_eshop;
  }
}
`;

export const LIGHT_REST = /* glsl */`
if (lOn()) {
  vec2 lp = oLocal();
  vec3 p = vec3(lp.x, vLmWorld.y - 4.0, lp.y);
  vec3 n = lToL(lmWorldN);
  if (kind > 6.5 && kind < 7.5) {
    vec2 wq = abs(n.y) > 0.5 ? p.xz : vec2(p.z + p.x, p.y);
    diffuseColor.rgb = lStone(wq, dFdx(wq), dFdy(wq)) * (1.0 - 0.3 * smoothstep(10.5, 7.0, -p.z));
    lMul = vec3(L_rev * (n.y < -0.5 ? 1.2 : 1.0)); lHold = 1.0;
  }
  if (kind > 9.5 && kind < 10.5) {
    // pale split spandrels on Centre East
    float fy = mod(p.y - 10.8 + 0.5, 3.6);
    float split = fCov(fy / 3.6, 0.68 / 3.6, 0.76 / 3.6, max(fwidth(p.y), 0.01) / 3.6);
    float k = n.y < -0.5 ? 0.6 : L_espan * (1.0 - 0.45 * split) * mix(0.9, 1.05, clamp(fy / 1.36, 0.0, 1.0));
    lMul = vec3(k) * vec3(0.98, 1.0, 1.03); lHold = 0.7;
  }
  {
    if (kind > 7.5 && kind < 8.5) {
      // glossy red lacquer: faces toward the street lead, returns fall off
      float face = n.z < -0.5 ? 1.0 : n.y < -0.5 ? 0.6 : 0.75;
      fitAmb *= vec3(1.0, L_redg, L_redg) * L_red * face; fitDir *= L_red * face;
      lHold = 0.5;
    } else if (kind > 1.5 && kind < 3.5 && lmU0.w < 50.0 && abs(p.x) < 18.0 && p.z > -7.0 && p.z < 10.0 && (kind < 2.5 || p.z > -6.5)) {
      float gz = -${g(HALL.glass)};
      vec2 q0 = oCross(gz), q1 = oCross(gz + 2.0);
      vec2 e = oTo(cameraPosition.xz);
      vec2 slope = vec2(q0.x - e.x, q0.y - (cameraPosition.y - 4.0)) / max(gz - e.y, 1.0);
      vec2 huv = vec2(0.5 - (q1.x - slope.x * 0.8) / 27.0, (q1.y - slope.y * 0.8 - 0.8) / 9.6);
      huv.x = oFold(huv.x);
      vec2 t = vec2(huv.x, 1.0 - huv.y);
      vec2 dx = clamp(dFdx(t), -0.02, 0.02), dy = clamp(dFdy(t), -0.02, 0.02);
      vec3 ph = lHall(t, dx, dy);
      float lum = dot(ph, L_LUM);
      // warm pixels are the lit interior, cool ones the street mirrored in the glass
      float inside = smoothstep(0.05, 0.45, (ph.r - ph.b) / max(ph.r, 1e-3));
      vec3 room = max(mix(vec3(lum), ph, L_sat), vec3(0.0));
      room = 0.08 * pow(max(room, vec3(1e-4)) / 0.08, vec3(L_con));
      room *= mix(vec3(1.0), vec3(1.12, 0.98, 0.84), L_warm) * L_hall;
      room *= mix(1.0, L_low, 1.0 - smoothstep(0.3, 0.42, huv.y));
      float over = max(lum - L_knee, 0.0);
      vec3 mirror = ph * ((L_knee + over * 0.5) / max(lum, L_knee)) * L_skyk;
      ph = mix(mirror, room, inside);
      // trees and sky opposite, mirrored most above the mezzanine and at grazing angles
      float h = clamp((q0.y - 0.9) / 10.0, 0.0, 1.0);
      vec2 rt = vec2(0.5 + slope.x * 0.35 + q0.x / 60.0, L_rv + 0.55 * h);
      vec3 rf = lCity(rt, dx, dy);
      float rl = dot(rf, L_LUM);
      rf = mix(vec3(rl), rf, 0.55);
      rf = 0.3 * pow(max(rf, vec3(1e-4)) / 0.3, vec3(1.25)) * L_rfk;
      float graze = 1.0 - 1.0 / sqrt(1.0 + dot(slope, slope));
      float mk = clamp(L_mir * (0.7 + L_graze * graze) * mix(0.25, 1.0, smoothstep(0.3, 0.65, h)), 0.0, 0.85);
      vec3 c = ph * (1.0 - mk) + rf * mk;
      // the portal shades the head and jambs of the glass
      float rim = min(min(${g(GLAZE.hw)} - abs(q0.x), ${g(GLAZE.top)} - q0.y), 9.0);
      c *= 1.0 - L_rim * exp(-max(rim, 0.0) / 0.8);
      oAdd = c * uFitK[4].x * lmDisplay();
    } else if (kind > 1.5 && kind < 3.5 && lmU0.w < 50.0 && p.x > 26.5 && p.x < 42.5 && p.z > -6.3 && p.z < 3.5 && p.y < 11.0) {
      oAdd *= L_link;
    } else if (kind > 0.5 && kind < 1.5 && lmU0.y < 0.01 && abs(p.x) < 13.3 && abs(p.z + 6.63) < 0.01 && p.y > 10.0) {
      lMul = vec3(L_trans);
    } else if (kind < 0.5 && vLmColor.r > 0.3 && vLmColor.g < 0.05 && abs(p.x) < 32.0 && abs(p.z) < 12.0 && p.y < 30.0) {
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5), L_disc);
      fitK = L_disc; fitAmb = vec3(0.6, 0.02, 0.03); fitDir = fitAmb; fitSpec = 0.15;
      fitAdd = vec3(1.0, 0.005, 0.02) * 0.02 * L_disc * lmDisplay();
      lHold = 0.6;
    }
  }
}
`;

export const LIGHT_LIT = /* glsl */`
#ifdef SR_LIT
if (srBound && lOn()) {
  reflectedLight.indirectDiffuse *= lMul; reflectedLight.directDiffuse *= lMul;
#if defined(SR_SHADE_FILL) && defined(USE_ENVMAP) && defined(RE_IndirectDiffuse) && !defined(SR_LOCAL_ENV) && !defined(SR_OWN_LIGHTMAP) && !defined(SR_NO_SHADE_FILL)
  // A tall front in its own shade still sees open sky: give back part of the fill the near-shade cut removes.
  vec4 isK = srEnv[${slotIndex('lighting', 1)}];
  float isObj = (1.0 - smoothstep(60.0, 90.0, distance(srWorld, srMainCam))) * (1.0 - srIndoorMix);
  if (lHold > 0.0 && isK.x > 0.0 && isObj > 0.0 && srSecondary < 0.5 && receiveShadow) {
    float sun = dot(reflectedLight.directDiffuse, vec3(0.333)) / max(dot(reflectedLight.indirectDiffuse, vec3(0.333)), 1e-4);
    float isS = isObj * (1.0 - smoothstep(0.3, 1.5, sun));
    float cut = 1.0 - isK.x * isS, keep = 1.0 - isK.x * isS * L_cut;
    reflectedLight.indirectDiffuse *= mix(1.0, keep / max(cut, 0.2), lHold);
  }
#endif
}
#endif
`;


/** Puts LIGHT_GEO inside the shading of the remodelled tower. */
export function lightGeo(rest: string): string {
  const at = '  if (weight < 0.0)';
  if (!rest.includes(at)) throw new Error('ocbc-light: insertion point missing in GEO_REST');
  return rest.replace(at, () => LIGHT_GEO + at);
}
