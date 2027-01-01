// Curtain wall, residential, louvre, cladding, paving and interior shading for Marina One in one draw call, plus clear glass.
import { extendUber, surface, type BakeSurface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { FRAME } from './layout';
import { LIGHT_LIT, LIGHT_PARS, LIGHT_POST, LIGHT_PRE, LIGHT_VERT } from './marina-one-light-glsl';
import { moUniforms } from './marina-one-mat';
import { MO_CODE, MO_GLASS, MO_GLASS_LIT, MO_GLASS_PARS, MO_LIT, MO_PARS, MO_PRE, MO_VERT, MO_VERT_PARS } from './marina-one-mat-glsl';

const glf = (v: number) => v.toFixed(5);

const COMMON = /* glsl */`
const float qT = float(LM_TIER);
// Authored light in display units, so it holds under the game's exposure.
float qK() {
#ifdef SR_LIT
  return srBound ? 1.25 / max(srExposure, 0.4) : 1.0;
#else
  return 0.8;
#endif
}
float qProbe(vec3 p) {
#if defined(SR_BAKE_API) && defined(SR_LIT)
  return srProbeCover(p);
#else
  return 0.0;
#endif
}
vec3 qLocal(vec3 w) {
  vec3 d = w - vec3(${glf(FRAME.origin[0])}, ${glf(FRAME.origin[1])}, ${glf(FRAME.origin[2])});
  const float c = ${glf(Math.cos(FRAME.rotationY))}, s = ${glf(Math.sin(FRAME.rotationY))};
  return vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c);
}
const vec3 Q_WARM = vec3(1.0, 0.72, 0.46);
`;


const PARS = COMMON + /* glsl */`
// Box-filtered coverage of the periodic interval [lo, hi) (in periods).
float qCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = max(hi - lo, 0.0);
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float qIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
// Distance to the exit of an axis-aligned box from a point inside it.
vec3 qExit(vec3 o, vec3 d, vec3 lo, vec3 hi) {
  vec3 s = vec3(d.x >= 0.0 ? 1.0 : -1.0, d.y >= 0.0 ? 1.0 : -1.0, d.z >= 0.0 ? 1.0 : -1.0);
  vec3 inv = s / max(abs(d), vec3(1e-4));
  vec3 t = mix((lo - o), (hi - o), step(0.0, d)) * inv;
  return max(t, vec3(0.0));
}
`;

const CODE = /* glsl */`
if (lmU0.x > 0.5) {
  int role = int(lmU0.x + 0.5);
  vec3 q = qLocal(vLmWorld);
  vec3 n = lmWorldN;
  float K = qK();
  float px = max(lmMetre, 1e-4);
  if (role == 1) {
    // Interior behind clear glass. vLmInfo.y light level, vLmInfo.z floor height. lmU0: role, gain, pool spacing, warmth.
    float lvl = q.y - vLmInfo.z;
    float sp = lmU0.z;
    vec2 c = (fract(q.xz / sp) - 0.5) * sp;
    float pool = exp(-dot(c, c) / (sp * sp * 0.12));
    float k;
    if (n.y > 0.5) k = 0.55 + 0.6 * pool;
    else if (n.y < -0.5) k = 0.3 + 0.9 * exp(-dot(c, c) / (sp * sp * 0.05));
    else {
      float along = q.x + q.z;
      float sc = (fract(along / 3.0) - 0.5) * 3.0;
      float drop = max(4.2 - mod(lvl, 4.8), 0.0);
      k = 0.42 + 0.75 * exp(-sc * sc / (0.15 + drop * drop * 0.35)) * exp(-drop * 0.3);
      k *= mix(0.75, 1.0, smoothstep(0.0, 0.8, lvl));
    }
    k *= lmU0.y * vLmInfo.y;
    vec3 warm = mix(vec3(1.0, 0.88, 0.74), Q_WARM, lmU0.w);
    vec3 li = mix(vec3(0.96, 0.97, 1.0) * 0.48, warm * 1.4, uLmNight) * k * K;
#ifdef SR_LIT
    srIndoorMix = 1.0; srLocalIrradiance = li; srWetMask = 0.0;
#else
    totalEmissiveRadiance += diffuseColor.rgb * li * 0.32;
    diffuseColor.rgb *= 0.15;
#endif
  } else if (role == 2) {
    // Lamp lens. lmU0: role, intensity, day share.
    totalEmissiveRadiance = t2.rgb * lmU0.y * mix(lmU0.z, 1.0, uLmNight) * vLmInfo.y * K * uLmGlow;
  } else if (role == 3) {
    // Paving laid in the landmark frame. lmU0: role, slab x, slab z, bond (0 stack, 0.5 running). t2: band colour.
    vec2 cell = lmU0.yz;
    vec2 g = q.xz / cell;
    g.x += mod(floor(g.y), 2.0) * lmU0.w;
    vec2 id = floor(g), f = fract(g);
    vec2 e = min(f, 1.0 - f) * cell;
    float aa = 1.0 - smoothstep(0.02, 0.12, px);
    float seam = (1.0 - smoothstep(0.004, 0.008 + px, min(e.x, e.y))) * aa;
    float r = lmH(id + 3.7);
    float wear = lmN(q.xz * 0.08) * 0.6 + lmN(q.xz * 0.45) * 0.4;
    vec3 col = diffuseColor.rgb * (1.0 + (r - 0.5) * 0.22 * aa) * (0.86 + 0.28 * wear);
    // Darker banding every lmU1.x metres.
    if (lmU1.x > 0.0) {
      float bnd = qCov(q.z / lmU1.x, 0.0, 0.6 / lmU1.x, px / lmU1.x);
      bnd = max(bnd, qCov(q.x / (lmU1.x * 1.5), 0.0, 0.6 / (lmU1.x * 1.5), px / (lmU1.x * 1.5)) * lmU1.y);
      col = mix(col, t2.rgb * (0.9 + 0.2 * wear), bnd);
    }
    col *= 1.0 - 0.45 * seam;
    diffuseColor.rgb = col;
    roughnessFactor = clamp(roughnessFactor + (r - 0.5) * 0.16 + (wear - 0.5) * 0.25, 0.12, 1.0);
    if (qT > 1.5) {
      // Each slab sits a little off true, and foot traffic polishes patches.
      vec2 tilt = (vec2(r, lmH(id + 9.1)) - 0.5) * 0.05 * aa;
      normal = normalize(normal + lmTg * tilt.x + lmBt * tilt.y);
      float stain = smoothstep(0.62, 0.8, lmN(q.xz * 0.9 + 4.0)) * lmN(q.xz * 5.0);
      diffuseColor.rgb *= 1.0 - 0.25 * stain;
    }
  } else if (role == 4) {
    // Outdoor cladding and metal. lmU0: role, fallback light, weathering, joint pitch in y.
    // lmU1: x slat pitch (0 none), y panel width for per-panel tone.
    vec2 uv = vLmUv;
    float w = lmU0.z;
    float streak = lmN(vec2((q.x + q.z) * 0.9, q.y * 0.06));
    float blot = lmN(vec2((q.x - q.z) * 0.07, q.y * 0.05));
    float dirt = w * (smoothstep(0.5, 0.95, streak) * 0.5 * lmVert + (blot - 0.5) * 0.5);
    dirt += w * (1.0 - smoothstep(0.0, 1.6, q.y)) * 0.6 * lmVert;
    // Rain marks running down from each floor line.
    float below = 1.0 - fract(q.y / 4.8);
    dirt += w * lmVert * smoothstep(0.45, 0.9, lmN(vec2((q.x + q.z) * 2.2, floor(q.y / 4.8) * 3.1))) * exp(-below * 5.0) * 0.5;
    diffuseColor.rgb *= 1.0 - 0.4 * dirt;
    roughnessFactor = clamp(roughnessFactor + dirt * 0.25 + (blot - 0.5) * 0.12, 0.05, 1.0);
    // Undersides and reveals sit in their own shade; upward faces catch a little sky.
    float faceK = n.y < -0.5 ? 0.68 : n.y > 0.5 ? 1.1 : 1.0;
    diffuseColor.rgb *= faceK;
    lmOcc *= n.y < -0.5 ? 0.75 : 1.0;
    if (lmU0.w > 0.0 && lmVert > 0.5) {
      float j = qCov(q.y / lmU0.w, -0.012 / lmU0.w, 0.012 / lmU0.w, px / lmU0.w);
      diffuseColor.rgb *= 1.0 - 0.6 * j;
    }
    if (lmU1.y > 0.0) {
      vec2 pid = floor(vec2(uv.x / lmU1.y, q.y / max(lmU0.w, 2.4)));
      float r = lmH(pid) - 0.5;
      diffuseColor.rgb *= 1.0 + r * 0.16;
      roughnessFactor = clamp(roughnessFactor + r * 0.18, 0.05, 1.0);
      if (qT > 1.5) normal = normalize(normal + lmTg * r * 0.03 + lmBt * (lmH(pid + 4.0) - 0.5) * 0.03);
    }
    if (lmU1.x > 0.0) {
      // Slatted underside of a shade or soffit.
      float s = (abs(n.y) > 0.5 ? uv.y : uv.x) / lmU1.x;
      float gap = qCov(s, 0.0, 0.28, px / lmU1.x);
      diffuseColor.rgb *= 1.0 - 0.4 * gap;
      lmOcc *= 1.0 - 0.4 * gap;
    }
    if (qT > 1.5) {
      float fine = lmN(vec2((q.x + q.z) * 6.0, q.y * 0.5)) * (1.0 - smoothstep(0.01, 0.05, px));
      roughnessFactor = clamp(roughnessFactor + (fine - 0.3) * 0.12 * lmVert, 0.05, 1.0);
    }
    // Stand-in for baked light on unbaked pieces near the ground.
    float fb = lmU0.y * (1.0 - lmBakeOn) * exp(-max(q.y, 0.0) / 9.0) * vLmInfo.y;
    totalEmissiveRadiance = diffuseColor.rgb * (1.0 - 0.5 * metalnessFactor) * Q_WARM * fb * uLmNight * uLmGlow;
  } else if (role == 5) {
    // Planted ground: mulch and low cover.
    float a = lmN(q.xz * 0.35), b2 = lmN(q.xz * 2.3), c2 = lmN(q.xz * 11.0);
    vec3 col = mix(t2.rgb, vLmColor.rgb, smoothstep(0.25, 0.6, a * 0.6 + b2 * 0.4)) * (0.7 + 0.6 * mix(0.5, c2, 1.0 - smoothstep(0.03, 0.1, px)));
    diffuseColor.rgb = col;
    totalEmissiveRadiance = col * Q_WARM * 0.12 * (1.0 - lmBakeOn) * uLmNight * uLmGlow;
  } else if (role == 6) {
    // Soffit with recessed downlights. lmU0: role, spacing, fallback light.
    vec2 c = (fract(q.xz / lmU0.y) - 0.5) * lmU0.y;
    float r = length(c), fw_ = max(fwidth(q.x), 1e-3);
    float aa = 1.0 - smoothstep(0.2, 1.0, fw_);
    float lens = clamp((0.13 - r) / fw_ + 0.5, 0.0, 1.0) * min(1.0, 0.26 / fw_);
    float halo = exp(-r * r / 1.2);
    float on = uLmNight * uLmGlow * vLmInfo.y;
    totalEmissiveRadiance = Q_WARM * (mix(0.03, lens * 5.0, aa) + diffuseColor.rgb * (halo * 0.12 + lmU0.z * (1.0 - lmBakeOn))) * on;
  }
} else if (t7.x < 0.0) {
  int kind = int(-t7.x + 0.5);
  vec2 uv = vLmUv;
  vec2 fw = max(fwidth(uv), vec2(1e-4));
  float seed = t4.y + vLmInfo.z;
  vec3 V = normalize(vViewPosition);
  float ndv = clamp(dot(V, lmN0), 0.0, 1.0);
  vec3 Tg = lmTg / max(length(lmTg), 1e-6), Bt = lmBt / max(length(lmBt), 1e-6);
  if (abs(lmWorldN.y) < 0.3) {
    // Stable wall frame; derivatives only choose the handedness.
    vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    vec3 side = normalize(cross(up, lmN0));
    Tg = dot(side, Tg) < 0.0 ? -side : side;
    Bt = up;
  }
  vec3 rd = vec3(dot(-V, Tg), dot(-V, Bt), max(dot(V, lmN0), 0.12));
  vec3 col = vLmColor.rgb, em = vec3(0.0);
  float rough = t0.x, metal = t0.y, occ = 1.0, glassK = 0.0;
  vec2 bump = vec2(0.0);
  float glow = vLmInfo.y;
  float fres = pow(1.0 - ndv, 4.0);

  if (kind == 1) {
    // ---- office curtain wall. t1: cell, mullion half width (m), spandrel share. t5.x: slab shading; t5.y: major fin every N panes.
    vec2 cell = t1.xy;
    vec2 g = uv / cell, w = fw / cell;
    vec2 id = floor(g), f = fract(g);
    float aa = 1.0 - smoothstep(0.2, 0.65, w.x);
    float aaY = 1.0 - smoothstep(0.3, 0.9, w.y);
    float mh = t1.z / cell.x, sp = t1.w;
    float mull = qCov(g.x, -mh, mh, w.x);
    if (t5.y > 0.5) mull = max(mull, qCov(g.x / t5.y, -mh * 1.9 / t5.y, mh * 1.9 / t5.y, w.x / t5.y));
    float spand = qCov(g.y, -sp * 0.5, sp * 0.5, w.y);
    float transom = qCov(g.y, sp * 0.5 - 0.005, sp * 0.5 + 0.005, w.y) + qCov(g.y, -sp * 0.5 - 0.005, -sp * 0.5 + 0.005, w.y);
    transom = min(transom, 1.0);
    float slab = t5.x * qCov(g.y, -0.045, 0.045, w.y);
    glassK = (1.0 - spand) * (1.0 - mull);

    // rooms and floors
    float rp = t7.w, rw = rp * cell.x;
    float off = floor(lmH(vec2(id.y, seed)) * rp) * cell.x;
    float rx = (uv.x + off) / rw;
    vec2 rid = vec2(floor(rx), id.y) + seed;
    float zoneW = max(t7.z, 2.0) * cell.x;
    float zx = (uv.x + lmH(vec2(id.y, seed + 2.0)) * zoneW) / zoneW;
    vec2 zid = vec2(floor(zx), id.y) + seed * 1.7;
    float r1 = lmH(id + seed * 3.1), r2 = lmH(rid + 5.3), r3 = lmH(zid + 1.9);
    float floorK = lmH(vec2(id.y * 1.37, seed + 0.5));
    float blockK = lmH(vec2(floor(id.y / 5.0), seed + 8.0));
    // t8.x = 1 lights nearly every room (lobbies, link storey).
    float always = t8.x;
    float litP = clamp(t4.x * uLmOccupancy, 0.0, 1.0);
    float prob = litP * (0.15 + 2.2 * floorK * floorK) * (0.5 + 1.0 * blockK);
    // Small clusters of rooms, broken up pane group by pane group.
    float on = always > 0.5 ? step(0.12, r3 * 0.7 + litP * 0.3) : max(step(mix(r3, r2, 0.4), prob * 1.1) * step(0.18, lmH(rid + 41.0)), step(0.95, r2) * step(0.05, litP));

    // interior box behind the glass
    float ch = cell.y * (1.0 - sp);
    float dep = t5.z;
    vec3 o = vec3(fract(rx) * rw, clamp((f.y - sp * 0.5) * cell.y, 0.0, ch), 0.0);
    vec3 rr = vec3(rd.x * 0.6, rd.y, rd.z);
    vec3 tt = qExit(o, rr, vec3(0.0), vec3(rw, ch, dep));
    float tm = min(tt.x, min(tt.y, tt.z));
    vec3 h = o + rr * tm;
    float iw = max(fw.x, fw.y) * 2.0 + 0.03;
    float inter, lamp = 0.0;
    if (tm == tt.y && rd.y > 0.0) {
      inter = 0.75 - 0.4 * h.z / dep;
      float graze = iw * (1.0 + tm * 0.3) / max(abs(rd.y), 0.08);
      float lx = qCov(h.x / 2.4, 0.3, 0.7, iw / 2.4 + graze * 0.2), lz = qCov(h.z / 2.6, 0.4, 0.55, graze / 2.6);
      lamp = lx * lz * (1.0 - 0.6 * h.z / dep);
    } else if (tm == tt.y) {
      inter = 0.32;
    } else if (tm == tt.x) {
      inter = (0.4 + 0.25 * h.y / ch) * (1.0 - 0.5 * h.z / dep);
    } else {
      inter = 0.3 + 0.3 * h.y / ch + 0.2 * lmN(vec2(h.x * 0.6, rid.x * 3.0));
    }
    // desks, columns and partitions just inside
    {
      float t2_ = 1.6 / rd.z;
      vec3 m = o + rd * t2_;
      float row = lmH(vec2(floor(m.x / 1.8), rid.y));
      inter *= mix(1.0, 0.4, qIn(m.y, -1.0, 0.65 + 0.6 * row, iw) * step(t2_, tm) * step(0.25, row));
      float colm = qCov((uv.x + rd.x * 4.0 / rd.z) / 9.0, 0.0, 0.09, iw / 9.0);
      inter *= 1.0 - 0.45 * colm * step(4.0 / rd.z, tm);
      if (qT > 1.5) {
        // Deeper rows of furniture and a lit screen here and there.
        for (int i = 0; i < 2; i++) {
          float dz = 3.6 + 2.6 * float(i), ti = dz / rd.z;
          vec3 m2 = o + rd * ti;
          float h2 = lmH(vec2(floor(m2.x / 1.4), rid.y + float(i) * 7.0));
          float hit = qIn(m2.y, -1.0, 0.7 + 0.7 * h2, iw) * step(ti, tm) * step(0.35, h2);
          inter *= 1.0 - 0.4 * hit;
          lamp += hit * step(0.85, h2) * qIn(m2.y, 0.9, 1.2, iw) * 0.25;
        }
        if (qT > 2.5) {
          // Corner shading inside the room and a soft falloff from the ceiling.
          vec3 e3 = min(h, vec3(rw, ch, dep) - h);
          float edge = min(max(e3.x, e3.y), max(min(e3.x, e3.y), e3.z));
          inter *= mix(0.6, 1.0, smoothstep(0.0, 1.2, edge));
        }
      }
    }
    float pf = (f.y - sp * 0.5) / (1.0 - sp);
    float graded = mix(0.25, 1.0, smoothstep(0.1, 0.9, pf)) * (0.6 + 0.7 * (0.5 + 0.5 * cos(uv.x * 2.1 + rid.x)));
    float detail = 1.0 - smoothstep(0.06, 0.16, max(w.y, w.x * 0.6));
    float shape = mix(0.62, mix(graded, inter + lamp * 1.5, detail), aaY);
    float blindH = smoothstep(0.72, 1.0, lmH(rid + 11.0)) * 0.6;
    float blind = qCov(g.y, 1.0 - sp * 0.5 - blindH * (1.0 - sp), 1.0 - sp * 0.5, w.y) * step(0.02, blindH) * (1.0 - always);
    blind = mix(0.03 * (1.0 - always), blind, aaY);

    // daylight response
    float tone = 1.0 + (r1 - 0.5) * 0.1 * aa + (lmH(zid + 3.0) - 0.5) * 0.1;
    vec3 glass = vLmColor.rgb * tone * mix(1.0, 0.82 + 0.3 * shape, aaY);
    float probe = qProbe(vLmWorld);
    glass = mix(glass, vLmColor.rgb * 1.15 + vec3(0.03), blind * 0.3);
    vec3 spC = vLmColor.rgb * 0.72;
    vec3 frC = t2.rgb;
    vec3 outer = mix(spC, glass, 1.0 - spand);
    float frK = clamp(mull + transom * 0.5, 0.0, 1.0);
    col = mix(outer, frC, frK);
    col = mix(col, frC * 1.15, slab);
    col *= 1.0 - 0.5 * always * uLmNight;
    float coat = clamp(t2.w + (1.0 - t2.w) * fres, 0.0, 1.0);
    rough = mix(mix(0.14, 0.05 + 0.025 * r1 * aa + blind * 0.08, 1.0 - spand), 0.38, max(frK, slab));
    // Where real reflections exist, let a little more of the room show through face-on.
    coat *= 1.0 - 0.15 * probe * (1.0 - fres);
    metal = mix(mix(coat * 0.85, coat * (1.0 - blind * 0.3), 1.0 - spand), 0.45, max(frK, slab));
    vec2 wave = vec2(lmN(uv * 0.04 + seed), lmN(uv * 0.06 + 7.0 + seed)) - 0.5;
    bump = (wave * 0.018 + (vec2(r1, lmH(id + 9.1)) - 0.5) * 0.012 * aa) * t4.w * (1.0 - frK);
    if (qT > 1.5) {
      // Pillow distortion of each insulated pane and faint roller waves.
      vec2 pc = (f - 0.5) * 2.0;
      bump += pc * (0.006 + 0.01 * r1) * aa * (1.0 - frK) * t4.w;
      if (qT > 2.5) bump.y += sin(uv.y * 9.0 + r1 * 6.0) * 0.0025 * aa * (1.0 - frK);
      rough += 0.03 * smoothstep(0.6, 0.9, lmN(vec2(uv.x * 3.0, uv.y * 0.4))) * (1.0 - frK);
    }
    // shadow under the shading ledge
    float under = mix(0.3, smoothstep(0.35, 1.0, pf), aaY) * t5.x * (1.0 - slab);
    occ = 1.0 - 0.65 * under;
    col *= 1.0 - 0.5 * under;
    metal *= 1.0 - 0.35 * under;
    // Contact shade where glass meets the slab and the major fins.
    float contact = (1.0 - smoothstep(0.0, 0.12, pf)) * aaY * glassK;
    col *= 1.0 - 0.3 * contact;
    occ *= 1.0 - 0.3 * contact;

    // night
    float warm = lmH(zid + 17.0);
    float dim = lmH(rid + 23.0);
    vec3 lc = mix(t3.rgb, t6.rgb, smoothstep(0.7, 1.0, warm) * 0.7) * (0.25 + 0.6 * dim * dim + 0.35 * lmH(zid + 29.0));
    lc *= mix(1.0, 0.7 + 0.55 * r1, aa);
    vec3 nearE = lc * on * mix(min(shape, 1.4) * 1.1, 0.4, blind);
    nearE += t3.rgb * 0.002 * (1.0 - on) * shape;
    vec3 mean = mix(t3.rgb, t6.rgb, 0.12) * 0.75;
    float farP = always > 0.5 ? 1.0 : litP;
    // Coarser per-floor runs when single floors are still resolved horizontally.
    float farOn = mix(step(mix(r3, lmH(vec2(zid.x * 0.77, floor(id.y))), 0.2), prob), farP, smoothstep(0.3, 1.0, w.x * cell.x / zoneW * 2.0));
    farOn *= 0.6 + 0.8 * dim;
    vec3 farE = mix(mean * farP * 0.6, lc * farOn * 0.75, 1.0 - smoothstep(0.5, 1.6, w.y));
    float keep = 1.0 - smoothstep(0.25, 0.8, max(w.y, w.x * cell.x / rw));
    em = mix(farE, nearE, keep) * glassK * (1.0 - transom) * (1.0 - slab) * (1.0 - 0.35 * under) * glow * max(uLmNight, t5.w);
  } else if (kind == 2) {
    // ---- residential facade. t1: bay, storey, slab share, share of framed balcony boxes.
    // t5.x: 1 paints the frames into the wall (far LODs), 0 leaves the bare front behind real frames. t5.z depth.
    vec2 cell = t1.xy, g = uv / cell, w = fw / cell;
    vec2 id = floor(g), f = fract(g);
    float aa = 1.0 - smoothstep(0.2, 0.75, max(w.x, w.y));
    float aaY = 1.0 - smoothstep(0.3, 0.9, w.y);
    float paint = t5.x;
    float stagger = floor(lmH(vec2(id.x, seed)) * 3.0);
    float by = (g.y + stagger) / 3.0;
    vec2 box = vec2(id.x, floor(by));
    float b1 = lmH(box + seed * 1.7), b2 = lmH(box + 4.1 + seed);
    float boxed = step(b1, t1.w) * paint;
    float frame = max(qCov(g.x, -0.05, 0.05, w.x), qCov(by, -0.025, 0.025, w.y / 3.0)) * boxed;
    float slab = qCov(g.y, -t1.z * 0.5, t1.z * 0.5, w.y);
    float rail = qCov(g.y, t1.z * 0.5, t1.z * 0.5 + 0.3, w.y) * boxed;
    float mull = qCov(g.x * 4.0, -0.015, 0.015, w.x * 4.0) + qCov(g.y, 0.78, 0.795, w.y) * (1.0 - paint);
    mull = min(mull, 1.0);
    vec2 rid = id + seed;
    float r1 = lmH(rid + 5.3), r2 = lmH(rid + 11.0), r3 = lmH(rid + 17.0);
    float ch = cell.y * (1.0 - t1.z), dep = t5.z;
    vec3 o = vec3(f.x * cell.x, clamp((f.y - t1.z * 0.5) * cell.y, 0.0, ch), 0.0);
    vec3 rr = vec3(rd.x * 0.7, rd.y, rd.z);
    vec3 tt = qExit(o, rr, vec3(0.0), vec3(cell.x, ch, dep));
    float tm = min(tt.x, min(tt.y, tt.z));
    vec3 h = o + rr * tm;
    float inter;
    if (tm == tt.y && rr.y > 0.0) { vec2 q = h.xz - vec2(cell.x * (0.3 + 0.4 * r2), dep * 0.45); inter = 0.5 + 1.1 * exp(-dot(q, q) / 1.8); }
    else if (tm == tt.y) inter = 0.3;
    else if (tm == tt.x) inter = (0.4 + 0.3 * h.y / ch) * (1.0 - 0.45 * h.z / dep);
    else inter = 0.35 + 0.35 * h.y / ch + 0.2 * lmN(vec2(h.x, rid.x * 3.0 + rid.y));
    inter *= mix(1.0, 0.45, (1.0 - smoothstep(0.7, 0.9, h.y)) * step(0.3, r3));
    if (qT > 1.5) {
      float ti = 2.2 / rd.z;
      vec3 m2 = o + rd * ti;
      float sofa = qIn(m2.x, cell.x * (0.1 + 0.3 * r3), cell.x * (0.55 + 0.3 * r3), 0.05) * qIn(m2.y, -1.0, 0.8, 0.05) * step(ti, tm);
      inter *= 1.0 - 0.55 * sofa;
      vec2 lq = vec2(m2.x - cell.x * (0.2 + 0.6 * r1), m2.y - 1.5);
      inter += 0.8 * exp(-dot(lq, lq) * 3.0) * step(ti, tm) * step(0.4, r2);
    }
    float detail = 1.0 - smoothstep(0.05, 0.16, max(w.y, w.x * 1.5));
    float shape = mix(0.7, mix(mix(0.45, 1.0, smoothstep(0.1, 0.85, f.y)), inter, detail), aaY);
    float cw = r2 > 0.45 ? (r2 - 0.45) * 0.6 : 0.0;
    float curt = mix(0.15, max(qIn(f.x, -1.0, cw, w.x), qIn(f.x, 1.0 - cw * 0.8, 2.0, w.x)) * step(0.01, cw), aa);
    float fold = qT > 1.5 ? 0.8 + 0.2 * sin(uv.x * 40.0) * (1.0 - smoothstep(0.02, 0.06, fw.x)) : 0.9;
    float under = mix(0.3, smoothstep(0.5, 1.0, f.y), aaY) * mix(0.8, 0.35 + 0.65 * boxed, paint);
    float pane = lmH(vec2(floor(g.x * 4.0), id.y) + seed);
    vec3 glass = vLmColor.rgb * (1.0 + (r1 - 0.5) * 0.12 * aa + (pane - 0.5) * 0.08 * aa) * mix(1.0, 0.86 + 0.25 * shape, aaY);
    glass = mix(glass, (vLmColor.rgb * 1.2 + vec3(0.03, 0.028, 0.026)) * fold, curt * 0.3);
    glass = mix(glass, vec3(0.3, 0.32, 0.33), rail * 0.5);
    glass *= 1.0 - 0.55 * under;
    vec3 bronze = t2.rgb * mix(1.0, 0.8 + 0.4 * b2, aa);
    float solidK = clamp(max(max(slab, frame), mull), 0.0, 1.0);
    glassK = 1.0 - solidK;
    vec3 solidC = mix(vLmColor.rgb * 0.6, mix(vec3(0.09, 0.095, 0.1), vec3(0.2, 0.2, 0.2), boxed), slab);
    solidC = mix(solidC, bronze, frame);
    col = mix(glass, solidC, solidK);
    float coat = clamp(t2.w + (1.0 - t2.w) * fres, 0.0, 1.0) * (1.0 - 0.35 * under);
    rough = mix(0.07 + 0.03 * pane * aa + rail * 0.15, 0.5, solidK);
    metal = mix(coat * (1.0 - rail * 0.5), 0.4 * frame + 0.1, solidK);
    occ = 1.0 - 0.65 * under * (1.0 - solidK);
    bump = (vec2(r1, pane) - 0.5) * 0.012 * aa * (1.0 - solidK);
    float litP = clamp(t4.x * uLmOccupancy, 0.0, 1.0);
    float grp = lmH(vec2(floor(id.x / 2.0), floor(id.y / 3.0)) + seed + 2.0);
    float on = step(mix(r1, grp, 0.4), litP);
    vec3 lc = mix(t3.rgb, t6.rgb, smoothstep(0.6, 0.95, r3)) * (0.25 + 0.9 * pow(lmH(rid + 23.0), 1.5));
    vec3 nearE = lc * on * mix(shape * 1.2, 0.5 * fold, curt * 0.8);
    vec2 fs = exp2(max(ceil(log2(max(w * 1.5, vec2(1e-3)))), 0.0));
    vec2 fg = g / fs;
    float fk = step(lmH(floor(fg) + seed * 3.1), litP * 1.1) * (0.5 + 0.8 * lmH(floor(fg) + 7.0));
    em = mix(mix(t3.rgb, t6.rgb, 0.2) * fk * 0.6, nearE, 1.0 - smoothstep(0.6, 1.2, max(w.x, w.y))) * glassK * (1.0 - rail * 0.4) * glow * uLmNight;
  } else if (kind == 3) {
    // ---- lattice crown of the glass cores, seen from afar.
    vec2 g = uv / t1.xy, w = fw / t1.xy;
    float fr = max(qCov(g.x, -0.06, 0.06, w.x), qCov(g.y, -0.06, 0.06, w.y));
    float diag = max(qCov(g.x + g.y, -0.05, 0.05, w.x + w.y), qCov(g.x - g.y, -0.05, 0.05, w.x + w.y));
    float k = max(fr, diag);
    col = mix(t2.rgb, vLmColor.rgb, k);
    rough = mix(0.15, 0.45, k); metal = 0.5; occ = mix(0.8, 1.0, k);
  } else if (kind == 4) {
    // ---- deep louvres. t1.x blade length, t1.y pitch, t1.z blade share. t5.z > 0: lit rooms behind on that storey height.
    float q = uv.y / t1.y, w = fw.y / t1.y;
    float row = floor(q), f = fract(q);
    float aa = 1.0 - smoothstep(0.2, 0.7, w);
    float sh = lmH(vec2(row, seed));
    float len = t1.x * (1.0 + floor(sh * 2.0));
    float bx = uv.x / len + sh;
    float seg = lmH(vec2(floor(bx), row) + seed);
    float cover = t1.z + (seg - 0.5) * t4.w;
    float blade = qCov(q, 0.0, cover, w);
    float back = qCov(uv.x / 1.5, -0.012, 0.012, fw.x / 1.5);
    vec3 backC = t2.rgb * (0.9 + 0.2 * lmN(uv * 0.3)) * (1.0 - 0.35 * back);
    backC *= mix(0.85, 0.6 + 0.5 * (1.0 - f), aa);
    float vary = (seg - 0.5) * t0.w * mix(0.25, 1.0, aa);
    // Occasional shadowed gaps where blades stop.
    float gap = mix(1.0, 0.35 + 0.65 * step(t8.x, seg), aa * step(0.001, t8.x));
    gap = mix(1.0 - t8.x * 0.65, gap, aa);
    blade *= gap;
    col = mix(backC, vLmColor.rgb * (1.0 + vary), blade);
    rough = mix(0.6, t0.x + vary * 0.2, blade);
    metal = mix(0.4, t0.y, blade);
    occ = mix(0.7, 1.0, blade);
    bump.y = 0.35 * blade * aa - 0.1 * blade;
    em = t3.rgb * (1.0 - blade) * (0.4 + 1.2 * smoothstep(0.4, 0.9, lmN(uv * vec2(0.15, 0.3) + seed))) * glow * uLmNight;
    if (t5.z > 0.0) {
      vec2 rc = vec2(7.0, t5.z), g = uv / rc, rw = fw / rc;
      vec2 fs = exp2(max(ceil(log2(max(rw * 2.0, vec2(1e-3)))), 0.0));
      vec2 rid = floor(g / fs) + seed;
      float fk = 0.3 + 1.4 * lmH(vec2(rid.y, seed));
      float on = step(lmH(rid), t4.x * uLmOccupancy * fk);
      em = t3.rgb * on * qCov(g.y, 0.15, 0.85, rw.y) * (1.0 - blade) * (0.5 + 0.7 * lmH(rid + 3.0)) * glow * uLmNight;
    }
  }

  if (kind < 5) {
    lmScanMask = 1.0 - clamp(glassK, 0.0, 1.0);
#ifndef SR_LIT
    col *= 1.0 - 0.2 * uLmWetU * (1.0 - glassK);
#endif
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
    metal *= 0.35; rough = max(rough, 0.3);
#endif
  }
  diffuseColor.rgb = col;
  roughnessFactor = clamp(rough, 0.04, 1.0);
  metalnessFactor = clamp(metal, 0.0, 1.0);
  normal = normalize(lmN0 + lmTg * bump.x + lmBt * bump.y);
  totalEmissiveRadiance = em * uLmGlow;
  lmOcc = occ;
  lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
#ifdef SR_LIT
  srPorosity = (1.0 - clamp(metal, 0.0, 1.0)) * smoothstep(0.2, 0.9, rough);
#endif
}
`;

const uber = extendUber({ id: 'marina-one-facade-2', pars: PARS + MO_PARS + LIGHT_PARS, code: MO_PRE + LIGHT_PRE + `if (!moDone && !mlDone) {\n${CODE}\n}` + LIGHT_POST + MO_CODE, lit: LIGHT_LIT + MO_LIT, vertex: MO_VERT + LIGHT_VERT, vertexPars: MO_VERT_PARS, vertexStatic: true, uniforms: moUniforms });

const GLASS = /* glsl */`
vec3 V = normalize(vViewPosition);
float ndv = clamp(abs(dot(lmN0, V)), 0.0, 1.0);
float fres = lmU0.x + (1.0 - lmU0.x) * pow(1.0 - ndv, 4.0);
vec2 pane = floor(vLmUv / vec2(2.0, 3.2));
float pr = lmH(pane + 1.7);
vec2 tilt = (vec2(pr, lmH(pane + 5.3)) - 0.5) * 0.012;
float smudge = lmN(vLmUv * 1.5);
if (qT > 1.5) {
  vec2 pc = (fract(vLmUv / vec2(2.0, 3.2)) - 0.5) * 2.0;
  tilt += pc * 0.008;
  smudge = smudge * 0.6 + 0.4 * lmN(vec2(vLmUv.x * 8.0, vLmUv.y * 0.7));
}
normal = normalize(lmN0 + (lmTg * tilt.x + lmBt * tilt.y));
diffuseColor.rgb = vLmColor.rgb;
metalnessFactor = 1.0;
roughnessFactor = 0.05 + 0.03 * pr + 0.04 * smudge;
qFres = fres * mix(1.0, 0.65, uLmNight);
qBody = lmU0.y * mix(1.0, 0.5, uLmNight);
`;
// Keep reflections at full strength while the pane stays see-through.
const GLASS_LIT = /* glsl */`
vec3 refl = (reflectedLight.indirectSpecular + min(reflectedLight.directSpecular, vec3(6.0))) * qFres * 1.25;
float lum = dot(refl, vec3(0.3, 0.6, 0.1)) / qK();
float a = clamp(max(qBody + qFres * 0.6, lum / (lum + 1.0)), 0.04, 0.9);
reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = refl / a;
totalEmissiveRadiance = vec3(0.0);
diffuseColor.a = a;
`;
const glassUber = extendUber({ id: 'marina-one-glass-1', pass: 'glass', pars: COMMON + MO_GLASS_PARS + 'float qFres = 0.0; float qBody = 0.0;', code: GLASS + MO_GLASS, lit: GLASS_LIT + MO_GLASS_LIT, uniforms: moUniforms });
/** See-through glass: reflectance face-on and body opacity. */
export const clear = (color: number, f0: number, body: number): Surface =>
  surface({ color, opacity: 0.3, variation: 0, grime: 0, wet: 0, params: [f0, body], uber: glassUber });

/** Kit surface in the shared Marina One draw call. */
export const surf = (s: SurfaceSpec): Surface => surface({ ...s, uber });

const WARM = 0xffc890;
/** Light a custom-shaded surface casts into the bake. */
const casts = (k: number, o: BakeSurface = {}): BakeSurface => ({ density: 0.25, light: 0.25, emit: { color: WARM, intensity: k }, ...o });

export const room = (color: number, s: SurfaceSpec = {}, k = 1, warm = 0.65): Surface =>
  surf({ color, roughness: 0.6, wet: 0, variation: 0.15, grime: 0, bake: false, ...s, params: [1, k, 3.2, warm] });
export const lamp = (color: number, k: number, day = 0): Surface =>
  surf({ color: 0xcfcac0, color2: color, roughness: 0.4, variation: 0, grime: 0, bake: false, params: [2, k, day] });
export const pave = (color: number, band: number, cell: readonly [number, number], s: SurfaceSpec = {}, every = 0, cross = 0, bond = 0.5): Surface =>
  surf({ color, color2: band, roughness: 0.55, scan: 'granite', scanStrength: 1.1, scanMacro: 1.4, variation: 0.2, ...s, params: [3, cell[0], cell[1], bond, every, cross] });
interface Clad { fb?: number; wear?: number; joint?: number; slat?: number; panel?: number }
export const clad = (s: SurfaceSpec, o: Clad = {}): Surface =>
  surf({ variation: 0.12, grime: 0.1, ...s, params: [4, o.fb ?? 0.1, o.wear ?? 0.5, o.joint ?? 0, o.slat ?? 0, o.panel ?? 0] });
export const soil = (color: number, mulch: number): Surface =>
  surf({ color, color2: mulch, roughness: 0.95, scan: 'concrete', scanScale: 1.5, scanStrength: 1.3, bake: { density: 0.7 }, params: [5] });
export const soffitM = (color: number, spacing: number, s: SurfaceSpec = {}): Surface =>
  surf({ color, roughness: 0.55, pattern: 'panels', cell: [1.5, 3], wet: 0.1, variation: 0.15, scan: 'metal-painted', scanStrength: 0.4, scanMacro: 0.5, ...s, params: [6, spacing, 0.25] });

interface Curtain {
  glass: number; frame: number; cell?: readonly [number, number];
  mullion?: number; spandrel?: number; reflect?: number; ledge?: number; major?: number;
  lit?: number; panes?: number; zone?: number; depth?: number; glow?: number; warm?: number; cool?: number;
  always?: boolean; day?: number; seed?: number; wobble?: number; spill?: number; bake?: BakeSurface | false;
}
export const curtain = (o: Curtain): Surface => surf({
  color: o.glass, color2: o.frame, cell: o.cell ?? [1.5, 4.8], fill: [o.mullion ?? 0.04, o.spandrel ?? 0.24], reflect: o.reflect ?? 0.8,
  bake: o.bake ?? casts(o.spill ?? (o.glow ?? 1) * (o.lit ?? 0.3) * 0.4), shift: o.ledge ?? 0, panes: o.panes ?? 6, seed: o.seed ?? 1, relief: o.wobble ?? 1, variation: 0, grime: 0,
  glow: { mode: 'emit', speed: -1, color: o.warm ?? 0xffd29a, color2: o.cool ?? 0xd8e6f5, intensity: o.glow ?? 1, lit: o.lit ?? 0.3, cluster: o.zone ?? 12,
    base: o.major ?? 0, reach: o.depth ?? 8, day: o.day ?? 0, floor: o.always ? 1 : 0 },
});

interface Homes { glass: number; bronze: number; cell: readonly [number, number]; boxes?: number; painted?: boolean; reflect?: number; lit?: number; glow?: number; seed?: number }
/** Residential glazing. `painted` draws the staggered balcony frames that nearer LODs model. */
export const homes = (o: Homes): Surface => surf({
  color: o.glass, color2: o.bronze, cell: o.cell, bake: casts((o.glow ?? 0.9) * (o.lit ?? 0.3) * 0.4), fill: [0.16, o.boxes ?? 0.6], reflect: o.reflect ?? 0.7, shift: o.painted ? 1 : 0, seed: o.seed ?? 5,
  glow: { mode: 'emit', speed: -2, color: 0xffc890, color2: 0xffe8cc, intensity: o.glow ?? 0.9, lit: o.lit ?? 0.3, reach: 5 },
});

export const lattice = (color: number, back: number, cell: number): Surface => surf({
  color, color2: back, cell: [cell, cell], bake: false, glow: { mode: 'emit', speed: -3, intensity: 0 },
});

interface Louvre { pitch?: number; len?: number; cover?: number; jitter?: number; gaps?: number; vary?: number; metal?: number; glow?: number; seed?: number; storey?: number; lit?: number }
export const louvres = (color: number, back: number, o: Louvre = {}): Surface => surf({
  color, color2: back, cell: [o.len ?? 6, o.pitch ?? 0.6], fill: [o.cover ?? 0.3, 1], relief: o.jitter ?? 0, variation: o.vary ?? 0.25,
  metalness: o.metal ?? 0.7, roughness: 0.38, seed: o.seed ?? 3, bake: casts(o.storey ? (o.glow ?? 0) * 0.1 : 0, { density: 0.3, light: 0.6 }),
  glow: { mode: 'emit', speed: -4, color: 0xffb870, intensity: o.glow ?? 0, floor: o.gaps ?? 0, reach: o.storey ?? 0, lit: o.lit ?? 0.3 },
});
