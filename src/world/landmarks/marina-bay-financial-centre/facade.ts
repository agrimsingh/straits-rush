import * as THREE from 'three';
import { extendUber, surface, PRESETS, type BakeSurface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { BAY_LIT, BAY_PARS, BAY_UNIFORMS } from '../the-sail/baynight';
import { F1, F2, F3, ORIGIN, T1, T3 } from './layout';
import { mfWall } from './mbfc-fix';
import { RB_CODE, RB_LIT, RB_LIT_END, RB_PARS, RB_UNIFORMS, RB_VERT, RB_VERT_PARS } from './mbfc-rebuild-skin';
import { MN_COMMON, MN_KIND, MN_LIT, MN_PARS, MN_PRE, MN_TRIM, MN_UNIFORMS, MN_WALL } from './mbfc-night';
import { FF_CODE, FF_LIT, FF_PARS, FF_UNIFORMS, FF_VERT, FF_VERT_PARS } from './mbfc-front-fit';
import { FL_GLASS, FL_GLASS_CODE, FL_GLASS_LIT, FL_HALL, FL_INSIDE, FL_LIT, FL_OUT, FL_PARS, FL_PRE, FL_UNIFORMS, flTag, flThin } from './mbfc-front-light';
import { ML_COMMON, ML_DAY, ML_KIND, ML_LIT, ML_LOBBY, ML_METAL, ML_PARS, ML_SCREEN, ML_SCREEN_CODE, ML_SCREEN_LIT, ML_SIGN, ML_UNIFORMS } from './mbfc-light';

/**
 * Office curtain wall for the three towers. Each facade surface points at a block of parameters in `uMb`;
 * other surfaces keep the standard kit shading with scans and baked light, so the opaque model stays one draw call.
 */

const SLOTS = 24, STRIDE = 10;
const params = Array.from({ length: SLOTS * STRIDE }, () => new THREE.Vector4());
const w2 = (p: readonly number[]) => `vec2(${(p[0] + ORIGIN[0]).toFixed(2)}, ${(p[1] + ORIGIN[2]).toFixed(2)})`;
const ax = (s: number, t: number, F = F3) => `vec2(${F.at(s, t).map((v, i) => (v - F.at(0, 0)[i]).toFixed(4)).join(', ')})`;

const COMMON = BAY_PARS + MN_COMMON + /* glsl */`
// Light inside the Tower 1 crown: an even wash from below, with coloured bays.
vec3 mbBayCrown(vec3 p) {
  float h = max(p.y - ${(T1.soffit + ORIGIN[1]).toFixed(1)}, 0.0);
  vec2 d = p.xz - ${w2(F1.at(0, 0))};
  vec2 q = vec2(dot(d, ${ax(1, 0, F1)}), dot(d, ${ax(0, 1, F1)}));
  vec2 c = floor((q + vec2(0.0, h * 0.3)) / 6.0);
  float r = lmH(c + 12.0);
  vec3 hue = r < 0.3 ? vec3(0.15, 0.9, 0.45) : r < 0.55 ? vec3(0.2, 0.5, 1.0) : r < 0.7 ? vec3(1.0, 0.55, 0.2) : vec3(0.85, 0.9, 1.0);
  hue = mix(vec3(0.8, 0.88, 1.0), hue, mix(0.7, 1.0, uBayB.y));
  return hue * (0.25 + 1.0 * exp(-h / 7.0)) * (0.4 + 1.2 * lmH(c + 3.0)) * uBayB.x;
}
// Box-filtered coverage of the periodic interval [lo, hi).
float mbCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = max(hi - lo, 0.0);
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float mbIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
// 0 until dusk has passed, so golden-hour glass keeps its daylight response.
float mbDark() { return smoothstep(0.45, 1.0, uLmNight); }
// Pools of light around a few fittings low in the Tower 1 crown.
float mbCrownLight(vec3 p) {
  float h = max(p.y - ${(T1.soffit + ORIGIN[1]).toFixed(1)}, 0.0);
  vec2 d = p.xz - ${w2(F1.at(0, 0))};
  vec2 q = vec2(dot(d, ${ax(1, 0, F1)}), dot(d, ${ax(0, 1, F1)}));
  vec2 c = q / 11.0, o = (fract(c) - 0.5) * 11.0;
  float k = 0.35 + 0.9 * lmH(floor(c) + 4.0);
  return (0.04 + 1.3 * k * exp(-dot(o, o) / 12.0)) * exp(-h / 5.0) + 0.012;
}
`;

const PARS = COMMON + MN_PARS + ML_PARS + FL_PARS + /* glsl */`
uniform vec4 uMb[${SLOTS * STRIDE}];
vec3 mbF0 = vec3(0.04), mbDiffK = vec3(1.0);
float mbGlass = 0.0, mbOn = 0.0, mbSun = 0.5, mbCast = 1.0;
// Distance in metres from the leaning edges of Tower 3's wings, where its infill steps back.
float mbSlotDist(vec3 p) {
  vec2 d = p.xz - ${w2(F3.at(0, 0))};
  vec2 q = vec2(dot(d, ${ax(1, 0)}), dot(d, ${ax(0, 1)}));
  float k = clamp(p.y / 235.0, 0.0, 1.0);
  float eA = 50.0 - 8.5 * k - 1.0, eB = ${T3.size.toFixed(1)} - (50.0 - 9.0 * k) - 1.0;
  return min(abs(max(q.x, q.y) - eA), abs(min(q.x, q.y) - eB));
}
// Office light seen through one point of the curtain wall. g in panes and floors.
// L: x lit share, y fully lit floors, z scatter, w panes per circuit. near: 1 where the room behind resolves.
vec4 mbLight(vec2 g, float seed, vec4 L, float band, float near) {
  vec2 id = floor(g), f = fract(g);
  float row = lmH(vec2(id.y * 1.37, seed));
  float stack = lmH(vec2(floor((id.y + seed) / 3.0), seed * 3.3));
  float full = step(1.0 - L.y, lmH(vec2(id.y * 2.11, seed + 1.0)));
  // Busy floors alternate with dark ones.
  float p = mix(clamp(L.x * (0.25 + 2.4 * row * row) * (0.7 + 0.6 * stack), 0.0, 0.75), 0.75, full);
  // Runs of four to nine panes, each made of short circuits.
  float zl = 4.0 + floor(lmH(vec2(id.y, seed + 8.0)) * 6.0);
  float zx = (g.x + floor(row * 11.0)) / zl;
  vec2 zid = vec2(floor(zx), id.y);
  float cx = (g.x + floor(row * 7.0)) / L.w;
  vec2 cid = vec2(floor(cx), id.y);
  float zone = lmH(zid + seed * 2.3), circ = lmH(cid + seed + 41.0);
  // A few circuits leave their run: one drops out, or one lights alone in a gap.
  float flip = step(circ, L.z * 0.4);
  float on = step(zone, p);
  on = mix(on, (1.0 - on) * step(lmH(cid + 23.0 + seed), on > 0.5 ? 1.0 : 0.45), flip);
  if (on < 0.5) return vec4(0.0);
  float cb = lmH(cid + 63.0 + seed), zb = lmH(zid + 9.0 + seed);
  float bright = (0.45 + 0.5 * zb) * (0.75 + 0.35 * cb);
  // Some circuits are dimmed or half blinded.
  float pv = (f.y - band) / (1.0 - band);
  float blind = step(0.82, lmH(cid + 5.0 + seed)) * (0.2 + 0.4 * lmH(cid + 6.0 + seed));
  float body = smoothstep(0.12, 0.6, pv) * (1.0 - smoothstep(0.82, 0.98, pv) * 0.5);
  body = mix(body, 0.85, near * 0.7);
  body *= 1.0 - step(1.0 - blind, pv) * 0.6;
  float edge = min(fract(cx), 1.0 - fract(cx)) * L.w;
  float gap = mix(0.5, 1.0, smoothstep(0.04, 0.2, edge)) * (0.65 + 0.35 * smoothstep(0.0, 0.12, min(f.x, 1.0 - f.x)));
  float pane = 0.92 + 0.16 * lmH(id + seed + 3.0);
  float tone = lmH(zid + 13.0) < 0.15 ? lmH(cid + 77.0) : lmH(vec2(floor(id.y / 2.0), floor(g.x / 14.0)) + seed + 4.0);
  return vec4(bright * (0.15 + 0.85 * body) * step(0.0, pv) * gap * pane, tone, pv, 1.0);
}
`;

const CODE = MN_PRE + FL_PRE + /* glsl */`
if (t5.x > 9.5) {
  int k = int(t5.x - 10.0 + 0.5) * ${STRIDE};
  vec4 P0 = uMb[k], P1 = uMb[k + 1], P2 = uMb[k + 2], P3 = uMb[k + 3], P4 = uMb[k + 4], P5 = uMb[k + 5], P6 = uMb[k + 6], P7 = uMb[k + 7], P8 = uMb[k + 8], P9 = uMb[k + 9];
  int kind = int(P0.x + 0.5);
  float seed = P0.y + 0.37;
  vec2 cell = P0.zw;
  vec2 uv = vLmUv;
  vec2 fw = max(fwidth(uv), vec2(1e-4));
  vec2 g = uv / cell, gf = fw / cell;
  vec2 id = floor(g), f = fract(g);
  float det = uLmDetail > 0.5 ? 1.0 : 0.6;
  float floorAA = (1.0 - smoothstep(0.35, 0.95, gf.y)) * det;
  float paneAA = (1.0 - smoothstep(0.3, 0.9, gf.x)) * det;
  float night = uLmNight * uLmGlow;
  float dark = mbDark();
  vec3 Vg = normalize(vViewPosition);
  float facing = clamp(dot(Vg, lmN0), 0.0, 1.0);
  vec2 par = clamp(vec2(dot(-Vg, lmTg), dot(-Vg, lmBt)) / max(facing, 0.25), vec2(-4.0), vec2(4.0));
  vec3 tint = vLmColor.rgb, metalC = P1.rgb;
  float refl = P1.w;
  float r = lmH(id + seed);
  vec3 col = tint, emit = vec3(0.0), day = vec3(0.0), f0 = vec3(0.04);
  float rough = 0.5, glassK = 0.0;
  vec2 bump = vec2(0.0);
  float nightK = mix(1.0, 0.12, dark);

  if (kind == 8) {
    // Steel inside the Tower 1 crown.
    col = diffuseColor.rgb; rough = 0.5; f0 = metalC * refl;
    emit = P3.rgb * mbCrownLight(vLmWorld);
    bayE = mbBayCrown(vLmWorld) * (0.3 + 2.5 * P3.b);
  } else if (kind == 7) {
    // Compact lit patch on a crown, uv from -1 to 1.
${ML_SIGN}
  } else if (kind == 3) {
    // Distant stand-in for the see-through crown: fine grid over structure seen with parallax.
    float bars = 1.0 - (1.0 - mbCov(g.x, -0.04, 0.04, gf.x)) * (1.0 - mbCov(g.y, -0.06, 0.06, gf.y));
    vec2 bq = (uv + par * 1.5 - vec2(0.0, P5.x)) / vec2(7.5, 8.6);
    vec2 bw = fw / vec2(7.5, 8.6);
    float dw = bw.x + bw.y;
    float strut = max(max(mbCov(bq.x, -0.035, 0.035, bw.x), mbCov(bq.y, -0.035, 0.035, bw.y)),
                      max(mbCov(bq.x + bq.y, -0.03, 0.03, dw), mbCov(bq.x - bq.y, -0.03, 0.03, dw)));
    vec3 inside = mix(tint * 0.15, metalC * 0.5, strut);
    col = mix(inside, metalC * 0.5, bars);
    glassK = (1.0 - bars) * (1.0 - 0.3 * strut);
    f0 = mix(metalC * 0.12, min(tint * refl, vec3(0.6)) * nightK, glassK);
    rough = mix(0.45, 0.08, glassK);
    emit = P3.rgb * mbCrownLight(vLmWorld) * (0.2 + 1.2 * strut + 0.3 * bars);
    bayE = mbBayCrown(vLmWorld) * (0.3 + 1.2 * strut + 0.3 * bars);
  } else if (kind == 5) {
    // Tall glazing before a lit hall. P2: floor height, transom spacing, hall depth, ceiling light.
    float H = cell.y, y = mod(uv.y - P2.x + 0.5, H) - 0.5;
    float mull = mbCov(g.x, -0.025, 0.025, gf.x);
    float tran = P2.y > 0.0 ? mbCov(y / P2.y, -0.012, 0.012, fw.y / P2.y) : 0.0;
    float frameK = 1.0 - (1.0 - mull) * (1.0 - tran);
    float aa = 1.0 - smoothstep(0.2, 0.8, fw.y);
    float depth = P2.z;
    float tUp = par.y > 0.01 ? (H - y) / par.y : 1e3, tDn = par.y < -0.01 ? max(-y, 0.0) / par.y : 1e3;
    float t = clamp(min(min(tUp, tDn), depth), 0.0, 80.0);
    vec2 hp = vec2(uv.x + par.x * t, y + par.y * t);
    float bay = floor((uv.x + par.x * depth * 0.5) / 9.0);
    float rr = lmH(vec2(bay, seed));
    float inter;
    if (tUp < depth) {
      float cof = mbCov(hp.x / 3.0, 0.42, 0.58, fw.x / 3.0 + 0.04) * mbCov(t / 3.0, 0.42, 0.58, fw.y * 0.8 + 0.06);
      inter = 0.3 + P2.w * cof;
    } else if (tDn < depth) inter = 0.3;
    else {
      float pil = mbCov(hp.x / 9.0, 0.0, 0.22, fw.x / 9.0 + 0.01);
      float furn = (1.0 - smoothstep(0.8, 1.1, hp.y)) * mbCov(hp.x / 2.3, 0.0, 0.6, fw.x / 2.3 + 0.05);
      float e1 = (hp.y - H * 0.7) / (H * 0.3);
      float lamp = exp(-e1 * e1) * mbCov(hp.x / 3.0, 0.3, 0.7, fw.x / 3.0 + 0.2);
      inter = (0.3 + 0.3 * clamp(hp.y / H, 0.0, 1.0) + 0.6 * lamp) * (1.0 - 0.5 * pil) * (1.0 - 0.6 * furn);
    }
    inter *= mix(1.0, 0.4 + 1.1 * rr, P4.w);
    inter = mix(0.5, inter, aa);
    vec3 inside = P6.rgb * (0.35 + inter) * mix(1.0, 0.5, dark);
    col = mix(inside, metalC * 0.5, frameK);
    glassK = 1.0 - frameK;
    f0 = mix(metalC * 0.15, min(tint * refl, vec3(0.6)) * mix(1.0, 0.5, dark), glassK);
    rough = mix(0.45, 0.07, glassK);
    float onK = mix(0.2, 1.0, step(lmH(vec2(bay, seed + 5.0)), P3.w));
    vec3 lc = mix(P3.rgb, P4.rgb, lmH(vec2(bay, seed + 9.0)));
    emit = lc * inter * (0.5 + inter) * onK * glassK;
    bayE = emit * vec3(1.0, 0.82, 0.62) * (P2.x > 100.0 ? 3.0 : 1.0) * uBayA.z;
    day = inside * P6.w * glassK * (1.0 - uLmNight);
    if (P2.x <= 100.0) day *= ${ML_LOBBY};
    ${FL_HALL}
  ${mfWall(MN_WALL)}  } else {
    // Curtain wall. P2: shade cover, band height, shades per floor, shade position.
    // P6: interior level, band reflectance, band diffuse, flags. P8: blinds, transom, mullion, interior contrast.
    float shadeW = P2.x, bandH = P2.y, nl = P2.z, at = P2.w;
    bool crown = uv.y > P5.x;
    bool plant = abs(uv.y - P5.y) < cell.y * 0.5;
    float flags = P6.w;
    bool slots = mod(flags, 2.0) > 0.5, annex = mod(floor(flags / 2.0), 2.0) > 0.5, lines2 = flags > 3.5;
    // Heights below which shades and mullions are real geometry.
    float built = floor(vLmInfo.z / 1000.0), shadeTop = vLmInfo.z - built * 1000.0;
    float painted = step(shadeTop, uv.y), paintedM = step(built, uv.y);
    if (crown) { bandH = max(bandH, 0.3); }

    // A projecting shade hides more glass the steeper it is seen.
    float sy = (g.y - at) * nl;
    float grow = clamp(abs(par.y) * P9.x / cell.y, 0.0, 0.3) * nl;
    float sw = shadeW * nl;
    float lo = -sw * 0.5 - (par.y > 0.0 ? grow : 0.0), hi = sw * 0.5 + (par.y > 0.0 ? 0.0 : grow);
    float swF = gf.y * nl;
    float shade = shadeW > 0.0 ? mix(mbCov(sy, lo, hi, swF * 1.2), hi - lo, smoothstep(0.35, 0.8, swF)) : 0.0;
    float under = shadeW > 0.0 ? mbCov(sy, -sw * 0.5 - 0.1 * nl, -sw * 0.5, swF) : 0.0;
    // Shadow each shade and mullion throws on the glass, from the sun or, on shaded faces, from the sky.
    float mw = P8.z;
    float sunOn = 0.0; vec2 sunT = vec2(0.0, 1.0);
    #ifdef SR_LIT
    if (srBound) {
      vec3 sv = (viewMatrix * vec4(srSunDir, 0.0)).xyz;
      float sn = dot(sv, lmN0);
      sunOn = smoothstep(0.03, 0.3, sn) * (1.0 - 0.7 * srOvercast) * (1.0 - dark);
      sunT = clamp(vec2(dot(sv, lmTg), dot(sv, lmBt)) / max(sn, 0.25), vec2(-3.0), vec2(3.0));
    }
    #endif
    float drop = clamp(mix(0.9, max(sunT.y, 0.3), sunOn) * P9.x / cell.y, 0.0, 0.45 / nl) * nl;
    float thrown = shadeW > 0.0 ? mbCov(sy, -sw * 0.5 - drop, -sw * 0.5, max(swF, 0.02)) : 0.0;
    float side = -sunT.x * 0.16 / cell.x * sunOn;
    float thrownM = mbCov(g.x, min(side, 0.0) - mw, max(side, 0.0) + mw, gf.x) * paneAA * sunOn;
    float jamb = (1.0 - smoothstep(0.0, 0.16, min(f.x, 1.0 - f.x))) * paneAA;
    shade *= painted;
    float band = mbCov(g.y, 0.0, bandH, gf.y) * (1.0 - shade);
    float glaze = clamp(1.0 - shade - band, 0.0, 1.0);
    float mull = mix(mw * 2.0, mbCov(g.x, -mw, mw, gf.x), paneAA) * paintedM;
    float tran = P8.y > 0.0 ? mbCov(g.y, P8.y - 0.008, P8.y + 0.008, gf.y) : 0.0;
    tran = max(tran, mbCov(g.y, bandH - 0.008, bandH + 0.008, gf.y));
    float pv = clamp((f.y - bandH) / max(1.0 - bandH, 0.05), 0.0, 1.0);
    float row = lmH(vec2(id.y * 1.37, seed));

    // Open-plan office: ceiling, floor and a far wall, with desks in front.
    float inter = 0.55, lamps = 0.1, roomL = 1.0;
    vec2 roomId = vec2(floor(g.x / 6.0 + floor(row * 6.0) / 6.0), id.y);
    float room = lmH(roomId + seed + 17.0);
    if (floorAA > 0.0 && !crown) {
      float vh = cell.y * (1.0 - bandH);
      float yy = pv * vh;
      float D = 7.0 + 5.0 * room;
      float tc = par.y > 0.01 ? (vh - yy) / par.y : 1e3, tf = par.y < -0.01 ? max(yy + 0.4, 0.0) / -par.y : 1e3;
      float tt = min(min(tc, tf), D);
      float hx = uv.x + par.x * tt, hy = yy + par.y * tt;
      float i2, l2 = 0.0;
      if (tc < D) {
        i2 = 0.75 - 0.25 * tt / D;
        l2 = mbCov(hx / 3.0, 0.3, 0.7, fw.x / 3.0 + 0.03) * mbCov(tt / 3.0, 0.3, 0.55, fw.y * 1.5 + 0.06);
      } else if (tf < D) i2 = 0.3;
      else {
        float seg = lmH(vec2(floor(hx / 4.5), id.y + seed));
        i2 = (0.35 + 0.45 * seg) * (0.7 + 0.5 * clamp(hy / vh, 0.0, 1.0));
      }
      // desks and partitions a metre or two behind the glass
      vec2 dq = vec2(uv.x + par.x * 1.5, yy + par.y * 1.5);
      float dk = lmH(vec2(floor(dq.x / 1.8), id.y + seed * 2.0));
      float desk = step(dq.y, 0.2 + 0.4 * dk) * step(0.25, dk);
      i2 *= 1.0 - 0.25 * desk; l2 *= 1.0 - desk;
      // The same room after dark: pools under the fittings, broken by columns, cabinets and partitions.
      float n2;
      if (tc < D) {
        vec2 pq = (fract(vec2(hx, tt) / 3.0) - vec2(0.5, 0.42)) * 3.0;
        n2 = (0.55 + 0.7 * exp(-dot(pq, pq) / 1.3)) * (1.0 - 0.4 * tt / D) + 1.6 * l2;
      } else if (tf < D) n2 = 0.35;
      else {
        float seg = lmH(vec2(floor(hx / 3.0), id.y + seed + 3.0));
        float pool = 0.5 + 0.5 * cos(hx * 2.094);
        n2 = (0.3 + 0.8 * seg) * (0.55 + 0.75 * clamp(hy / vh, 0.0, 1.0)) * (0.75 + 0.5 * pool);
        n2 *= 1.0 - 0.6 * step(0.7, seg) * step(hy, 1.9);
      }
      vec2 mq = vec2(uv.x + par.x * 3.5, yy + par.y * 3.5);
      float mk = lmH(vec2(floor(mq.x / 2.4), id.y + seed + 51.0));
      float behind = step(3.5, tt);
      n2 *= 1.0 - 0.65 * behind * step(mq.y, 0.5 + 0.9 * mk) * step(0.35, mk);
      float pillar = step(fract((mq.x + row * 9.0) / 9.0), 0.1) * behind;
      n2 = mix(n2, 0.5, pillar);
      n2 *= 1.0 - 0.7 * desk;
      roomL = mix(1.0, min(n2 * n2, 2.5) * 0.28 + 0.05, floorAA);
      #if LM_TIER >= 2
      // columns and a second row of partitions deeper in
      vec2 cq = vec2(uv.x + par.x * 4.0, yy + par.y * 4.0);
      float colm = step(fract(cq.x / 9.0), 0.09) * step(4.0, tt);
      float part = step(cq.y, 1.0) * step(0.55, lmH(vec2(floor(cq.x / 3.0), id.y + 9.0))) * step(4.0, tt);
      i2 = mix(i2, 0.75, colm * 0.5) * (1.0 - 0.2 * part); l2 *= 1.0 - max(colm, part);
      #endif
      #if LM_TIER >= 3
      // ceiling grid and screens on the desks
      if (tc < D) i2 *= 1.0 - 0.2 * max(mbCov(hx / 1.5, 0.0, 0.04, fw.x / 1.5), mbCov(tt / 1.5, 0.0, 0.04, fw.y));
      float scr = step(0.7, dq.y) * step(dq.y, 1.05) * step(fract(dq.x / 1.8), 0.3) * step(0.25, dk);
      i2 *= 1.0 - 0.5 * scr;
      #endif
      inter = mix(inter, i2, floorAA);
      lamps = mix(lamps, l2, floorAA);
    }

    // Roller blinds, hung per two or three panes.
    vec2 bId = vec2(floor(g.x / 2.0 + floor(row * 2.0) * 0.5), id.y);
    float bRun = lmH(vec2(floor(g.x / 6.0 + row), id.y) + seed * 1.91);
    float bh = lmH(bId + seed + 2.0);
    float blindH = step(1.0 - P8.x, mix(bRun, bh, 0.45)) * (0.25 + 0.6 * lmH(bId + 7.0));
    float blind = crown ? 0.0 : mix(P8.x * 0.4, mbCov(g.y, 1.0 - blindH * (1.0 - bandH), 1.0, gf.y) * step(0.01, blindH), floorAA);

    vec3 inside = tint * P6.x * (1.0 + (inter - 0.55) * P8.w + (room - 0.5) * 0.35 * floorAA);
    inside = max(inside, vec3(0.0));
    inside = mix(inside, mix(tint, vec3(0.5), 0.5) * 0.55, blind * 0.75);
    if (crown) inside = tint * P6.x * 0.7;
    float wob = (r - 0.5) * 0.06 * paneAA + (room - 0.5) * 0.05 * floorAA;
    vec3 gF0 = min(tint * refl * (1.0 + wob), vec3(0.7)) * nightK;
    vec3 bandC = tint * P6.z * (1.0 + (r - 0.5) * 0.08 * paneAA);
    vec3 shadeC = metalC * P9.y;
    inside *= mix(1.0, 0.15, dark); bandC *= mix(1.0, 0.2, dark); shadeC *= mix(1.0, 0.3, dark);
    col = inside * glaze + bandC * band + shadeC * shade;
    f0 = gF0 * (glaze * (1.0 - 0.3 * blind) + band * P6.y) + metalC * 0.12 * shade;
    float frameK = max(mull, tran) * (1.0 - shade);
    col = mix(col, metalC * 0.35 * mix(1.0, 0.5, dark), frameK);
    f0 = mix(f0, metalC * mix(0.1, 0.05, dark), frameK);
    glassK = clamp(glaze + band * min(P6.y, 1.0), 0.0, 1.0) * (1.0 - frameK);
    // Faint film and dust along the foot of each pane.
    float dust = (1.0 - smoothstep(0.0, 0.12, pv)) * floorAA;
    float gR = 0.06 + 0.035 * r * paneAA + 0.06 * dust;
    #if LM_TIER >= 2
    gR += 0.05 * smoothstep(0.55, 0.9, lmN(vec2(uv.x * 2.5, uv.y * 0.4) + seed)) * paneAA;
    #endif
    rough = mix(0.45, gR, mix(glassK, max(glassK, smoothstep(0.2, 0.6, glassK)), lmProbe * (1.0 - floorAA)));
    vec2 wave = vec2(lmN(uv * vec2(0.03, 0.02) + seed), lmN(uv * vec2(0.025, 0.045) + 7.0 + seed)) - 0.5;
    bump = ((vec2(lmH(id + 1.3), lmH(id + 7.7)) - 0.5) * 0.007 * paneAA + wave * 0.012) * glassK;
    #if LM_TIER >= 2
    bump += (f - 0.5) * vec2(0.006, 0.01) * paneAA * glassK * (0.5 + r);
    #endif
    bump.y += (par.y > 0.0 ? -0.5 : 0.5) * shade * (1.0 - smoothstep(0.1, 0.3, swF));
    float occ = 1.0 - (0.45 * under + 0.12 * jamb) * floorAA;
    mbCast = 1.0 - max(thrown * mix(0.3, 0.6, sunOn), thrownM * 0.45) * (1.0 - shade) * (0.5 + 0.5 * floorAA) * (1.0 - dark);

    if (plant) {
      float lv = mbCov(g.y * 10.0, 0.0, 0.45, gf.y * 10.0);
      col = mix(tint * 0.08, metalC * 0.3, lv) * mix(1.0, 0.5, dark); f0 = mix(gF0 * 0.15, metalC * 0.15, lv);
      rough = 0.55; glassK = 0.0; bump = vec2(0.0);
    }
    if (lines2) {
      // Two broken rows of vents under the Tower 2 crown.
      float yy = uv.y - P5.x;
      float dl = max(mbIn(yy, 1.0, 1.9, fw.y), mbIn(yy, 2.8, 3.7, fw.y)) * mbCov(g.x, 0.12, 0.88, gf.x);
      col *= 1.0 - 0.75 * dl; f0 *= 1.0 - 0.85 * dl;
    }
    if (annex) {
      // Louvred band under the Tower 1 annex roof.
      vec2 d = vLmWorld.xz - ${w2(F1.at(50.3, 0))};
      float below = ${T1.annexRoof(50.3, 0).toFixed(1)} + 0.16 * dot(d, ${ax(1, 0, F1)}) + 0.14 * dot(d, ${ax(0, 1, F1)}) - uv.y;
      float bk = mbIn(below, 0.8, 3.6, fw.y);
      float lv = mbCov(below / 0.9, 0.0, 0.45, fw.y / 0.9);
      col = mix(col, mix(tint * 0.1, metalC * 0.45, lv) * mix(1.0, 0.5, dark), bk); f0 = mix(f0, gF0 * mix(0.25, 0.6, lv), bk);
    }
    float slot = slots ? (1.0 - smoothstep(0.5, 5.5, mbSlotDist(vLmWorld))) * (1.0 - smoothstep(208.0, 214.0, uv.y)) : 0.0;
    float occl = (1.0 - 0.72 * slot) * mix(0.72, 1.0, smoothstep(0.0, 80.0, uv.y)) * occ;
    col *= occl; f0 *= occl;

    ${ML_DAY}
    ${MN_WALL}
    if (bayOn() > 0.0 && mnK < 0.999) {
      float t3w = step(30.0, P0.y);
      if (crown) {
        float up = max(uv.y - P5.x, 0.0);
        float ln = bayCov(g.y, 0.0, 0.2, gf.y);
        if (t3w > 0.5) bayE = vec3(0.85, 0.9, 1.0) * ln * 0.5 * smoothstep(1.0, 6.0, up) * uBayB.x;
        else {
          vec2 d = vLmWorld.xz - ${w2(F2.at(50, 3))};
          float endK = 0.1 + 3.0 * exp(-dot(d, d) / 250.0);
          bayE = mix(vec3(0.8, 0.9, 1.0), vec3(0.3, 0.5, 1.0), uBayB.y) * ln * endK * smoothstep(3.0, 6.0, up) * uBayB.x;
        }
      } else if (!plant) {
        float occ = clamp(uBayA.y * mix(1.0, 0.85, t3w) * uLmOccupancy, 0.0, 1.0);
        float warm = clamp(uBayA.w + (P4.w - 0.25) * 0.6, 0.0, 1.0);
        bayE = bayOffice(g, gf, seed, occ, warm, bandH + 0.06, 0.94) * (1.0 - 0.5 * shade) * (1.0 - 0.7 * slot);
        bayE += vec3(0.003, 0.004, 0.006) * glaze;
      }
    }
    if (night > 0.0 && mnK < 0.999) {
      if (crown) {
        if (lines2) {
          float up = step(P5.x + 4.5, uv.y);
          float fine = mbCov(g.y * 2.0, 0.0, 0.07, gf.y * 2.0) * 2.0;
          float coarse = mbCov(g.y, 0.0, 0.14, gf.y) * 1.0;
          float lines = mix(fine, coarse, smoothstep(0.3, 0.9, gf.y * 2.0));
          vec2 d = vLmWorld.xz - ${w2(F2.at(50, 3))};
          float endK = 0.03 + 1.4 * exp(-dot(d, d) / 180.0);
          float seg = 0.6 + 0.8 * lmH(vec2(floor(g.x / 4.0), floor(g.y * 2.0)));
          emit = vec3(0.85, 0.93, 1.0) * lines * P5.w * endK * up * seg;
        } else emit = vec3(0.85, 0.92, 1.0) * band * P5.w;
      } else if (!plant) {
        vec4 L = vec4(clamp(P3.w * uLmOccupancy, 0.0, 1.0), P7.x, P7.y, P7.z);
        // Average several points over the pixel so distant windows stay small and steady.
        vec2 dx = dFdx(g), dy = dFdy(g);
        float spread = max(gf.y, gf.x / L.w);
        vec3 e = vec3(0.0);
        float near = floorAA * (1.0 - smoothstep(0.12, 0.3, gf.y));
        float shape = mix(mix(1.0, 0.3 + 0.8 * inter + 1.0 * lamps, floorAA), roomL, near);
        #if LM_TIER >= 2
        const int NS = 6;
        #else
        const int NS = 4;
        #endif
        int n = spread < 0.12 ? 1 : NS;
        for (int i = 0; i < NS; i++) {
          if (i >= n) break;
          float fi = float(i);
          vec2 o = n == 1 ? vec2(0.0) : vec2((fi + 0.5) / float(NS), fract(fi * 0.618 + 0.31)) - 0.5;
          vec4 s = mbLight(g + (dx * o.x + dy * o.y) * 0.9, seed, L, bandH, near);
          if (s.w > 0.0) e += mix(P3.rgb, P4.rgb, smoothstep(0.9 - P4.w, 1.1 - P4.w, s.y)) * s.x;
        }
        e /= float(n);
        // Beyond a few floors per pixel settle on the mean.
        vec3 mean = mix(P3.rgb, P4.rgb, P4.w) * L.x * 0.27 * (1.0 - bandH);
        e = mix(e, mean, smoothstep(1.2, 2.5, gf.y));
        emit = e * shape * (1.0 - shade) * (1.0 - 0.6 * blind) * (1.0 - frameK * 0.8) * (1.0 - 0.8 * slot);
      }
    }
  }
  // Carry reflectance and diffuse colour separately through the standard metalness inputs.
  vec3 F = clamp(f0, vec3(0.02), vec3(0.8));
  float m = 0.8;
  vec3 C = max((F - 0.04 * (1.0 - m)) / m, vec3(0.01));
  mbDiffK = col * (1.0 - 0.3 * glassK) / (C * (1.0 - m));
  diffuseColor.rgb = C;
  metalnessFactor = m;
  roughnessFactor = rough;
  normal = normalize(lmN0 + lmTg * bump.x + lmBt * bump.y);
  totalEmissiveRadiance = emit * night + day;
  mbF0 = F; mbGlass = glassK; mbOn = 1.0;
  bayK = bayOn(); bayBody = kind == 5 ? 1.0 : uBayB.z;
  ${MN_KIND}
  ${ML_KIND}
  lmGlass = 1.0;
  #ifdef SR_LIT
  srPorosity = 0.1; srWetMask = mix(1.0, 0.3, glassK);
  if (srBound) mbSun = clamp(dot(lmWorldN, srSunDir) * 1.6 + 0.2, 0.0, 1.0);
  #endif
} else if (lmU0.x > 0.5) {
  int kind = int(lmU0.x + 0.5);
  vec2 uv = vLmUv, fw = max(fwidth(uv), vec2(1e-4));
  if (kind == 1) {
    // Modelled interior, lit by its own fittings. lmU0: kind, day level, night level, finish.
    // vLmInfo.y light reaching the vertex, vLmInfo.z height of the room.
    int fin = int(lmU0.w + 0.5);
    vec3 c = diffuseColor.rgb, self = vec3(0.0), lamp = t3.rgb;
    float turn = 0.78 + 0.3 * lmWorldN.x + 0.12 * lmWorldN.z;
    float L = vLmInfo.y * (0.85 + 0.4 * lmWorldN.y) * turn;
    float H = max(vLmInfo.z, 3.0);
    float wy = vLmWorld.y - ${ORIGIN[1].toFixed(1)};
    if (fin == 1) {
      // stone wall washed from the ceiling, in coursed slabs
      float hy = clamp(wy / H, 0.0, 1.0), q = (fract(uv.x / 3.0) - 0.5) * 3.0, sp = 0.4 + (1.0 - hy) * 1.2;
      L = vLmInfo.y * turn * (0.22 + 0.35 * hy + 1.3 * exp(-q * q / (sp * sp)) * (0.35 + 0.65 * hy)) * (0.5 + 0.5 * smoothstep(0.0, 1.2, wy)) * (1.0 - 0.4 * smoothstep(H - 1.2, H - 0.3, wy));
      vec2 sc = vec2(uv.x / 1.8 + 0.5 * mod(floor(wy / 0.9), 2.0), wy / 0.9);
      float joint = max(mbCov(sc.x, -0.006, 0.006, fw.x / 1.8), mbCov(sc.y, -0.012, 0.012, fw.y / 0.9));
      c *= (0.88 + 0.24 * lmN(uv * vec2(0.8, 3.0))) * (0.9 + 0.2 * lmH(floor(sc))) * (1.0 - 0.45 * joint);
    } else if (fin == 2) {
      // ceiling with downlights
      vec2 q = (fract(uv / 3.0) - 0.5) * 3.0;
      float d = length(q);
      L = vLmInfo.y * (0.4 + 0.6 * exp(-d * d / 1.2));
      self = lamp * (1.0 - smoothstep(0.1, 0.14 + fw.x, d)) * 4.0 * (1.0 - smoothstep(0.3, 1.0, fw.x));
    } else if (fin == 3) {
      // polished floor
      vec2 q = (fract(uv / 3.0) - 0.5) * 3.0;
      float fr = pow(1.0 - clamp(dot(normalize(vViewPosition), lmN0), 0.0, 1.0), 4.0);
      L = vLmInfo.y * (0.7 + 0.3 * exp(-dot(q, q)));
      self = lamp * fr * 0.25 * vLmInfo.y * (0.6 + 0.8 * lmN(uv * vec2(1.2, 0.5)));
    } else if (fin == 4) {
      // timber slats
      c *= 1.0 - 0.5 * mbCov(uv.x / 0.2, 0.0, 0.3, fw.x / 0.2);
      L *= 0.7 + 0.7 * clamp(wy / H, 0.0, 1.0);
    } else if (fin == 5) { self = lamp * 3.0 * vLmInfo.y; L = 0.0; }
    vec3 I = c * lamp * L + self;
    // After dark the fittings even out the falloff with depth.
    float keep = fin == 5 ? 1.0 : mix(1.0, 1.0 / max(vLmInfo.y, 0.3) * 0.75, uLmNight * 0.8);
    if (fin != 5) L = mix(L, L * 0.8 + 0.3 * vLmInfo.y + 0.1, 1.0 - uLmNight), I = c * mix(lamp, vec3(1.0), 0.4 * (1.0 - uLmNight)) * L + self;
    totalEmissiveRadiance = I * mix(lmU0.y * ${ML_LOBBY} * lmDisplay() * 1.6, lmU0.z * uLmGlow * keep, uLmNight);
    diffuseColor.rgb = c * 0.08;
    #ifdef SR_LIT
    srWetMask = 0.0; srIndoorMix = 1.0; srLocalIrradiance = lamp * 0.2 * vLmInfo.y;
    #endif
    lmProbe = 0.0;
    ${FL_INSIDE}
  } else if (kind == 2) {
    // Modelled sunshade or mullion. Slight variation between lengths.
    float dark = mbDark();
    float seg = lmH(vec2(floor(uv.x / 3.0), floor(uv.y / 2.0)));
    diffuseColor.rgb *= (0.9 + 0.2 * seg) * mix(1.0, 0.3, dark);
    roughnessFactor = clamp(roughnessFactor + (seg - 0.5) * 0.16, 0.2, 1.0);
    metalnessFactor *= mix(1.0, 0.4, dark);
    // lmU0.y: facade slot + 1 of the wall this shade hangs on; lmU0.z: 1 for mullions. vLmInfo.z: the wall's u offset.
    ${ML_METAL}
    if (lmU0.y > 0.5) {
      int k = int(lmU0.y - 0.5) * ${STRIDE};
      vec4 P0 = uMb[k], P2 = uMb[k + 2];
      float hgt = vLmWorld.y - ${ORIGIN[1].toFixed(1)};
      if (lmU0.z > 0.5) {
        // Mullions darken where they meet the shades.
        float sy = fract((hgt / P0.w - P2.w) * P2.z) * P0.w / P2.z;
        lmOcc *= 0.55 + 0.45 * smoothstep(0.0, 0.9, P0.w / P2.z - sy);
      } else {
        float reach = clamp(uv.y / max(uMb[k + 9].x, 0.1), 0.0, 1.0);
        if (lmWorldN.y > 0.5) reach = 1.0 - reach;
        if (abs(lmWorldN.y) > 0.5) lmOcc *= 0.5 + 0.5 * reach;
        if (lmWorldN.y < -0.5 && uLmNight > 0.0 && mnOn() < 0.999) {
          // Office light from the floor below grazes the underside.
          vec4 P3 = uMb[k + 3], P4 = uMb[k + 4], P5 = uMb[k + 5], P7 = uMb[k + 7];
          float below = hgt - 0.3;
          if (below < P5.x && abs(below - P5.y) > P0.w * 0.5) {
            vec4 s = mbLight(vec2(uv.x + vLmInfo.z, below) / P0.zw, P0.y + 0.37, vec4(clamp(P3.w * uLmOccupancy, 0.0, 1.0), P7.x, P7.y, P7.z), P2.y, 0.0);
            totalEmissiveRadiance = mix(P3.rgb, P4.rgb, smoothstep(0.9 - P4.w, 1.1 - P4.w, s.y)) * s.x * s.w * 0.35 * (1.0 - 0.8 * reach) * uLmNight * uLmGlow;
          }
        }
      }
    }
  } else if (kind == 3) {
    // Weathered exterior: dirt at the foot of walls and faint runs below ledges.
    float h = vLmWorld.y - ${ORIGIN[1].toFixed(1)};
    float foot = (1.0 - smoothstep(0.0, 0.5 + 0.5 * lmN(vec2(uv.x * 1.3, 2.0)), h)) * lmVert;
    float runs = smoothstep(0.6, 0.95, lmN(vec2(uv.x * 5.0, uv.y * 0.25))) * lmVert * (1.0 - smoothstep(0.05, 0.3, fw.x));
    diffuseColor.rgb *= 1.0 - lmU0.y * (0.3 * foot + 0.12 * runs);
    roughnessFactor = clamp(roughnessFactor + 0.1 * foot + (lmN(uv * 0.7) - 0.5) * 0.12, 0.05, 1.0);
    if (lmU0.z > 0.0) {
      // broad bands of paler stone across the paving
      vec2 q = mat2(0.848, -0.53, 0.53, 0.848) * vLmWorld.xz;
      float b = mbCov(q.y / 9.0, 0.0, 0.07, max(fw.x, fw.y) / 9.0);
      float b2 = mbCov(q.x / 13.5, 0.0, 0.04, max(fw.x, fw.y) / 13.5);
      diffuseColor.rgb *= 1.0 + lmU0.z * max(b, b2);
    }
  }
}
${MN_TRIM}
${FL_OUT}`;

/** Restore diffuse light and, where no local probes apply, shade reflections with invented neighbours. */
const REFL = /* glsl */`
if (mbOn > 0.5) {
  reflectedLight.directDiffuse *= mbDiffK * mbCast;
  reflectedLight.indirectDiffuse *= mbDiffK * mix(1.0, mbCast, 0.7);
  reflectedLight.indirectSpecular *= mix(1.0, mbCast, 0.75) * mix(1.0, 0.6, mbDark() * mbGlass);
  reflectedLight.directSpecular *= mbCast;
} else if (lmU0.x > 0.5 && lmU0.x < 1.5) {
  // Interiors sit in the shade of the tower.
  reflectedLight.directSpecular *= 0.05;
  reflectedLight.directDiffuse *= 0.2;
  reflectedLight.indirectSpecular *= 0.3;
}
float fake = mbGlass * (1.0 - lmProbe);
if (mbOn > 0.5 && fake > 0.001 && mnK < 0.999 && mlSwap < 0.99) {
  vec3 rw = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
  // Two shells of neighbouring blocks, so reflections shift with the viewer.
  float inB = 0.0, tone = 0.5, win = 0.0;
  for (int i = 0; i < 2; i++) {
    float R = i == 0 ? 260.0 : 600.0;
    vec2 o = vLmWorld.xz - vec2(140.0, 380.0);
    vec2 dh = rw.xz / max(length(rw.xz), 1e-3);
    float bq = dot(o, dh), tq = -bq + sqrt(max(bq * bq - dot(o, o) + R * R, 0.0));
    vec2 hp = o + dh * tq;
    float hy = vLmWorld.y + rw.y / max(length(rw.xz), 0.05) * tq;
    float n = i == 0 ? 28.0 : 48.0;
    float az = (atan(hp.y, hp.x) / 6.2832 + 0.5) * n;
    float blk = floor(az) + float(i) * 100.0, fb = fract(az);
    float baySide = smoothstep(0.1, 0.7, dot(normalize(hp), vec2(0.62, -0.78)));
    float top = (90.0 + 170.0 * lmH(vec2(blk, 31.0))) * (1.0 - 0.85 * baySide);
    float hit = mbIn(fb, 0.05, 0.65 + 0.3 * lmH(vec2(blk, 7.0)), 0.015) * (1.0 - smoothstep(top - 1.5, top + 1.5, hy)) * step(0.25, lmH(vec2(blk, 11.0)));
    float face = step(0.45, fb);
    float fl = mix(0.9 + 0.2 * step(0.5, fract(hy / 8.0)), 1.0, smoothstep(300.0, 900.0, length(vViewPosition)));
    float t2 = (0.22 + 0.4 * lmH(vec2(blk, 3.0))) * (0.75 + 0.5 * face) * fl;
    tone = mix(tone, t2, hit * (1.0 - inB));
    win += hit * (1.0 - inB) * smoothstep(0.65, 1.0, lmN(vec2(az * 14.0, hy / 5.0)));
    inB = max(inB, hit);
  }
  float sky = smoothstep(-0.06, 0.03, rw.y) * (1.0 - inB);
  vec2 cp = (vLmWorld.xz + rw.xz * (1100.0 - vLmWorld.y) / max(rw.y, 0.15)) / 380.0;
  float cl = smoothstep(0.35, 0.75, lmN(cp) * 0.65 + lmN(cp * 2.3 + 5.0) * 0.35);
  float env = mix(tone * 1.1, 0.95 + 0.55 * cl, sky);
  // Sunlit faces read brighter than shaded ones.
  env *= mix(mix(0.68, 1.28, mbSun), 1.0, mbDark());
  // Lower floors mirror the darker street canyon.
  env *= mix(mix(0.88, 1.06, smoothstep(10.0, 160.0, vLmWorld.y)), 1.0, mbDark());
  vec3 spec = reflectedLight.indirectSpecular * env;
  spec += mbF0 * vec3(0.6, 0.52, 0.42) * win * 0.06 * mbDark() * uLmGlow;
  reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, spec, fake);
}
if (mbOn > 0.5 && mbGlass > 0.0) {
  vec3 ds = reflectedLight.directSpecular;
  reflectedLight.directSpecular = mix(ds, ds * 0.35 / (1.0 + max(ds.g, 0.0) * 1.5), mbGlass);
}
if (mbOn < 0.5 && bayOn() > 0.0) {
  float high = smoothstep(25.0, 45.0, vLmWorld.y - ${ORIGIN[1].toFixed(1)});
  bayK = bayOn() * high; bayBody = uBayB.z; bayKeep = 1.0;
  if (lmU0.x > 1.5 && lmU0.x < 2.5 && lmU0.y > 0.5) bayKeep = 1.5;
}
` + ML_LIT + FL_LIT + BAY_LIT + MN_LIT;

const uber = extendUber({ id: 'mbfc-facade-3', pars: PARS + RB_PARS + FF_PARS, code: FF_CODE + RB_CODE + `{${CODE}}`, lit: FF_LIT + RB_LIT + REFL + RB_LIT_END + RB_LIT_END, vertex: RB_VERT + FF_VERT, vertexPars: RB_VERT_PARS + FF_VERT_PARS, vertexStatic: true, uniforms: { uMb: { value: params }, ...BAY_UNIFORMS, ...MN_UNIFORMS, ...ML_UNIFORMS, ...RB_UNIFORMS, ...FL_UNIFORMS, ...FF_UNIFORMS } });

/** Transparent glazing: the Tower 1 crown screen (lmU0.x 0) and clear lobby glass (lmU0.x 1). */
const glassUber = extendUber({
  id: 'mbfc-glass-3', pass: 'glass', pars: COMMON + ML_COMMON + ML_SCREEN + FL_GLASS, uniforms: { ...BAY_UNIFORMS, ...MN_UNIFORMS, ...ML_UNIFORMS, ...FL_UNIFORMS },
  code: /* glsl */`
  vec3 cv = normalize(vViewPosition);
  float ndv = clamp(abs(dot(lmN0, cv)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 4.0);
  float dark = mbDark();
  if (lmU0.x < 0.5) {
    vec2 cg = vLmUv / vec2(1.5, 2.15);
    vec2 cw = fwidth(cg);
    float cr = lmH(floor(cg));
    float grid = max(mbCov(cg.x, -0.03, 0.03, cw.x), mbCov(cg.y, -0.03, 0.03, cw.y));
    float a = gl_FrontFacing ? mix(0.72, 0.92, fres) : mix(0.1, 0.25, fres);
    diffuseColor.rgb = vLmColor.rgb * mix(1.0, 0.25, dark) * (1.0 - 0.4 * grid);
    diffuseColor.a = clamp(a * (0.94 + 0.12 * cr) * mix(1.0, 0.85, dark) + grid * 0.1, 0.0, 1.0);
    metalnessFactor = (gl_FrontFacing ? 0.75 : 0.3) * mix(1.0, 0.4, dark); roughnessFactor = 0.08 + 0.04 * cr;
    normal = normalize(lmN0 + (lmTg * (cr - 0.5) + lmBt * (fract(cr * 7.3) - 0.5)) * 0.01);
    totalEmissiveRadiance = t3.rgb * mbCrownLight(vLmWorld) * (0.6 + 0.8 * cr) * uLmNight * uLmGlow;
    bayK = bayOn(); bayBody = uBayB.z; bayE = mbBayCrown(vLmWorld) * (0.02 + 0.05 * cr + 0.15 * grid);
    if (mnOn() > 0.0) bayE = mnCrown(vLmWorld) * (0.12 + 0.06 * cr + 0.2 * grid);
    ${ML_SCREEN_CODE}
  } else if (lmU0.y > 0.5) {
    // Lobby glazing: nearly clear head-on, mirroring more at grazing angles.
    float cr = lmH(vec2(floor(vLmUv.x / 1.5), 3.0));
    float dots = mbIn(vLmUv.y, 1.08, 1.11, fwidth(vLmUv.y)) * mbCov(vLmUv.x / 0.08, 0.0, 0.5, fwidth(vLmUv.x) / 0.08);
    float fr = pow(1.0 - ndv, 3.0);
    diffuseColor.rgb = mix(vLmColor.rgb, vec3(0.7), dots);
    diffuseColor.a = gl_FrontFacing ? max(t6.w + 0.22 * fr, dots * 0.5) : 0.0;
    metalnessFactor = 0.3 * (1.0 - dots); roughnessFactor = 0.05 + 0.3 * dots;
    normal = normalize(lmN0 + (lmTg * (cr - 0.5) + lmBt * (fract(cr * 7.3) - 0.5)) * 0.003);
    totalEmissiveRadiance = vec3(0.0);
  } else {
    vec2 cg = floor(vLmUv / vec2(1.5, 4.5));
    float cr = lmH(cg);
    // dotted manifestation band at waist height
    float dots = mbIn(vLmUv.y, 1.08, 1.11, fwidth(vLmUv.y)) * mbCov(vLmUv.x / 0.08, 0.0, 0.5, fwidth(vLmUv.x) / 0.08) * lmU0.y;
    bool seen = gl_FrontFacing || lmU0.y < 0.5;
    float a = seen ? t6.w + (lmU0.y < 0.5 ? 0.5 : 0.4) * fres : 0.0;
    diffuseColor.rgb = mix(vLmColor.rgb, vec3(0.7), dots);
    diffuseColor.a = seen ? max(a, dots * 0.5) : 0.0;
    metalnessFactor = 0.6 * (1.0 - dots); roughnessFactor = 0.06 + 0.03 * cr + 0.3 * dots;
    normal = normalize(lmN0 + (lmTg * (cr - 0.5) + lmBt * (fract(cr * 7.3) - 0.5)) * 0.004);
    totalEmissiveRadiance = vec3(0.0);
  }
  ${FL_GLASS_CODE}
  lmAO = 1.0; lmOcc = 1.0;
  `,
  lit: /* glsl */`
  // Blending scales reflections by opacity; give clear glass its share back.
  if (lmU0.x > 0.5 && lmU0.y > 0.5) {
    // Distinct reflections: bright openings between dark masses of the street opposite.
    vec3 rw = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
    float hl = max(length(rw.xz), 0.05);
    vec2 hp = vLmWorld.xz + rw.xz / hl * 45.0;
    float hy = vLmWorld.y + rw.y / hl * 45.0, along = hp.x + hp.y;
    float blk = floor(along / 22.0), top = 14.0 + 40.0 * lmH(vec2(blk, 5.0));
    float mass = mbIn(fract(along / 22.0), 0.08, 0.55 + 0.35 * lmH(vec2(blk, 9.0)), 0.01) * (1.0 - smoothstep(top - 0.4, top + 0.4, hy));
    float floors = 0.7 + 0.6 * mbCov(hy / 4.0, 0.0, 0.35, 0.04);
    float leaf = smoothstep(0.45, 0.6, lmN(vec2(along * 0.25, hy * 0.3))) * (1.0 - smoothstep(8.0, 14.0, hy));
    float env = mix(mix(1.6, 0.25 * floors, mass), 0.25, leaf) * mix(0.5, 1.0, smoothstep(-0.05, 0.02, rw.y));
    env = mix(env, 1.0, lmProbe * 0.5);
    reflectedLight.indirectSpecular *= min(0.26 / max(diffuseColor.a, 0.08), 2.4) * env * mix(1.0, 0.35, mbDark());
    vec3 ds = reflectedLight.directSpecular;
    reflectedLight.directSpecular = ds * 0.2 / (1.0 + max(ds.g, 0.0) * 2.0);
    reflectedLight.directDiffuse *= 0.15;
    reflectedLight.indirectDiffuse *= 0.25;
  } else if (lmU0.x > 0.5) {
    reflectedLight.indirectSpecular *= min(0.36 / max(diffuseColor.a, 0.08), 2.8) * mix(1.0, 0.4, mbDark());
    vec3 ds = reflectedLight.directSpecular;
    reflectedLight.directSpecular = ds * 0.2 / (1.0 + max(ds.g, 0.0) * 2.0);
    reflectedLight.directDiffuse *= 0.3;
  }
  ` + ML_SCREEN_LIT + FL_GLASS_LIT + BAY_LIT,
});
glassUber.userData.singlePass = true;

const lin = (hex: number, k = 1): [number, number, number] => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
type V4 = [number, number, number, number];
let used = 0;
function slot(color: number, cell: [number, number], rows: V4[], bake: BakeSurface | false = false): Surface {
  if (used >= SLOTS) throw new Error('mbfc facade slots full');
  const i = used++;
  rows.forEach((v, j) => params[i * STRIDE + j].set(...v));
  return surface({ color, cell, pattern: 'plain', variation: 0, grime: 0, shift: 10 + i, uber, bake });
}

const COOL = 0xd2e8f0, WARM = 0xffd6a4;

export interface FacadeOpts {
  glass: number; shade: number; floor: number;
  /** Cover of each shade as a share of the floor, shades per floor, their position in the floor and projection in metres. */
  cover?: number; per?: number; at?: number; depth?: number; shadeTone?: number;
  /** Height of the opaque band at the foot of each floor, its reflectance and diffuse level. */
  band?: number; bandRefl?: number; bandTone?: number;
  transom?: number; mullion?: number; blinds?: number; contrast?: number;
  lit?: number; warm?: number; glow?: number; light?: number; light2?: number;
  /** Share of fully lit floors, scatter of single circuits (0..1) and circuit width in panes. */
  full?: number; scatter?: number; circuit?: number;
  crown?: number; crownGlow?: number; crownLines?: boolean; plant?: number;
  reflect?: number; inside?: number;
  slots?: boolean; annex?: boolean; seed: number; pane?: number;
}
/** Layout of the modelled relief that matches a facade surface. */
export interface Relief { floor: number; pane: number; per: number; at: number; depth: number; band: number; plant: number; shade: Surface; fin: Surface }
export const relief = new Map<Surface, Relief>();

const S = (spec: SurfaceSpec) => surface({ ...spec, uber });
// Satin painted aluminium for the shades, darker brushed metal for the mullions.
const shadeSurf = (color: number, k: number) => S({ color, roughness: 0.5, metalness: 0.3, variation: 0.12, params: [2, k, 0], scan: 'metal-painted', scanStrength: 0.6, bake: false });
const finSurf = (color: number, k: number) => S({ color, roughness: 0.34, metalness: 0.6, variation: 0.1, params: [2, k, 1], scan: 'metal-brushed', scanStrength: 0.6, bake: false });

export function facade(o: FacadeOpts): Surface {
  const cell: [number, number] = [o.pane ?? 1.5, o.floor], glow = o.glow ?? 1.7;
  const per = o.per ?? 1, at = o.at ?? 0, depth = o.depth ?? 0.45, band = o.band ?? 0.22;
  const s = slot(o.glass, cell, [
    [1, o.seed, ...cell],
    [...lin(o.shade), o.reflect ?? 1.3],
    [o.cover ?? 0.035, band, per, at],
    [...lin(o.light ?? COOL, glow), o.lit ?? 0.45],
    [...lin(o.light2 ?? WARM, glow), o.warm ?? 0.2],
    [o.crown ?? 1000, o.plant ?? -100, 0, o.crownGlow ?? 0],
    [o.inside ?? 0.3, o.bandRefl ?? 0.9, o.bandTone ?? 0.3, (o.slots ? 1 : 0) + (o.annex ? 2 : 0) + (o.crownLines ? 4 : 0)],
    [o.full ?? 0.03, o.scatter ?? 0.3, o.circuit ?? 2, 0],
    [o.blinds ?? 0.14, o.transom ?? 0, o.mullion ?? 0.022, o.contrast ?? 1.2],
    [depth, o.shadeTone ?? 0.45, 0, 0],
  ]);
  const tone = (k: number) => new THREE.Color(o.shade).multiplyScalar(k).getHex();
  relief.set(s, { floor: o.floor, pane: cell[0], per, at, depth, band, plant: o.plant ?? -100, shade: shadeSurf(tone(Math.min(1.7, (o.shadeTone ?? 0.45) * 2.6)), used), fin: finSurf(tone(0.85), used) });
  return s;
}

export const crownFar = (glass: number, shade: number) => slot(glass, [1.5, 4.3], [[3, 13, 1.5, 4.3], [...lin(shade), 0.9], [0, 0, 0, 0], [...lin(0xd8e4f4, 1.2), 0], [0, 0, 0, 0], [T1.soffit, 0, 0, 0]]);

interface HallOpts { frame: number; glass?: number; base: number; height: number; depth?: number; transom?: number; inside: number; light: number; light2?: number; glow: number; lit?: number; vary?: number; reflect?: number; day?: number; ceil?: number; seed: number; bake?: false }
function hall(o: HallOpts): Surface {
  return slot(o.glass ?? 0x8aa0aa, [1.5, o.height], [
    [5, o.seed, 1.5, o.height], [...lin(o.frame), o.reflect ?? 0.45], [o.base, o.transom ?? 0, o.depth ?? 8, o.ceil ?? 1.6],
    [...lin(o.light, o.glow), o.lit ?? 1], [...lin(o.light2 ?? o.light, o.glow), o.vary ?? 0.5], [0, 0, 0, 0], [...lin(o.inside), o.day ?? 0.1],
  ], o.bake ?? { density: 0, emit: { color: o.light, intensity: o.glow * 1.5 } });
}

/** Lit sign stand-in, to be placed on a quad with uv from -1 to 1. */
export const signPatch = slot(0x5080a8, [1, 1], [[7, 1, 1, 1], [0, 0, 0, 1.0], [0, 0, 0, 0], [...lin(0xf2f6ff, 2.4), 0]]);
const crownSteel = (color: number, light: number, glow: number) => slot(color, [4, 4], [[8, 2, 4, 4], [...lin(color), 0.12], [0, 0, 0, 0], [...lin(light, glow), 0]]);

const LAMP = 0xffe6cc;
/** Interior finish: 0 plain, 1 washed wall, 2 ceiling, 3 floor, 4 slats, 5 lamp. */
const inside = (color: number, fin: number, spec: SurfaceSpec = {}, lamp = LAMP, day = 0.052) =>
  S({ color, roughness: 0.6, variation: 0.12, ...spec, glow: { mode: 'emit', color: lamp, intensity: 1 }, params: [1, day, 0.2, fin], bake: false, wet: 0 });
/** Exterior finish with light weathering; `fallback` emission stands in until the bake is live. */
const out = (spec: SurfaceSpec, wear = 1, fallback = 0, bands = 0) => S({
  ...spec, params: flTag(spec.color, [3, wear, bands]),
  ...(fallback ? { glow: { mode: 'flood', color: 0xffd8b0, intensity: fallback, base: 0, reach: 10, floor: 0.4 } } : {}),
  bake: { keep: 0, ...(spec.bake || {}) },
});
const thin = (spec: SurfaceSpec) => S({ ...spec, ...flThin(spec.color), bake: { inherit: true, keep: 0.3, ...(spec.bake || {}) } });

export const M = {
  trim: S({ color: 0x8e979e, roughness: 0.45, metalness: 0.4, params: [2], bake: false }),
  coping: S({ color: 0x8a9197, roughness: 0.5, metalness: 0.35, variation: 0.2, grime: 0.2, params: [2], scan: 'metal-painted', bake: false }),
  blade: S({ color: 0x9aa2a8, roughness: 0.42, metalness: 0.45, params: [2], bake: false }),
  dark: thin({ color: 0x3a3d40, roughness: 0.5, metalness: 0.4, scan: 'metal-painted' }),
  steel: thin({ color: 0x8a8e92, roughness: 0.45, metalness: 0.45, scan: 'metal-brushed' }),
  frame: thin({ color: 0x62686e, roughness: 0.45, metalness: 0.4 }),
  mullion: thin({ color: 0x3e4244, roughness: 0.38, metalness: 0.5 }),
  portal: thin({ color: 0x55585a, roughness: 0.4, metalness: 0.5 }),
  crownBar: crownSteel(0x4e5c68, 0xd0dcf0, 0.15),
  crownSteel: crownSteel(0x6c7680, 0xd8e2f4, 0.7),
  crownCore: crownSteel(0x4a5058, 0xc8d4e8, 0.08),
  crownGlass: surface({ color: 0x5a748c, variation: 0, grime: 0, opacity: 0.8, glow: { color: 0xc8d8f0, intensity: 0.05 }, uber: glassUber }),
  clear: surface({ color: 0x6a7674, variation: 0, grime: 0, opacity: 0.08, params: [1, 1], uber: glassUber }),
  canopyGlass: surface({ color: 0x8aa8a6, variation: 0, grime: 0, opacity: 0.5, params: [1, 0], uber: glassUber }),
  roof: S({ color: 0x6e6e6c, roughness: 0.85, variation: 0.2, scan: 'membrane', bake: false }),
  deck: out({ color: 0x85827c, pattern: 'tiles', cell: [1.2, 1.2], roughness: 0.7, scan: 'granite' }, 0.5),
  mark: S({ color: 0xcfc9b0, roughness: 0.6, glow: { mode: 'emit', color: 0xffe2a8, intensity: 0.5 }, bake: false }),
  plant: S({ color: 0x7a7f84, color2: 0x2a2d31, pattern: 'louvres', cell: [6, 0.35], fill: [0.45, 1], bake: false }),
  unit: S({ color: 0x8c8f90, pattern: 'panels', metalness: 0.25, roughness: 0.55, grime: 0.3, scan: 'metal-painted', bake: false }),
  beacon: S({ color: 0x6a2a24, glow: { mode: 'emit', color: 0xff2a18, intensity: 3 }, bake: false }),
  terrace: S({ color: 0x6f6a62, pattern: 'tiles', cell: [0.9, 0.9], glow: { mode: 'flood', color: 0xffd0a0, intensity: 0.05, base: 0, reach: 400, floor: 1 }, bake: false }),
  column: S({ color: 0x8c8e8c, roughness: 0.6, metalness: 0.1, scan: 'metal-painted', glow: { mode: 'emit', color: 0xffe0c0, intensity: 0.015 }, bake: false }),
  lantern: hall({ frame: 0x55595e, base: T1.deck, height: T1.soffit - T1.deck, depth: 5, transom: 3.4, inside: 0x3c3e40, day: 0.12, light: 0xffd6a8, light2: 0xffe8cc, glow: 0.2, lit: 0.6, vary: 1, reflect: 0.35, seed: 3, bake: false }),
  terraceSoffit: S({ color: 0x6a6a68, roughness: 0.6, glow: { mode: 'flood', color: 0xffd8b0, intensity: 0.06, base: 0, reach: 400, floor: 1 }, bake: false }),
  lobby: hall({ frame: 0x4a4e52, base: 0, height: 9, depth: 10, inside: 0x5c4c3a, day: 0.07, reflect: 0.3, light: 0xffdcb4, light2: 0xffeedc, glow: 0.6, vary: 0.6, seed: 4 }),
  lobbyCol: out({ color: 0x9c9e9e, pattern: 'panels', cell: [1.2, 3], roughness: 0.45, metalness: 0.25, variation: 0.12, scan: 'metal-painted' }, 1, 0.3),
  stone: out({ color: 0x7a766f, pattern: 'panels', cell: [1.8, 0.9], roughness: 0.6, variation: 0.18, relief: 0.4, scan: 'cast-stone' }, 1, 0.25),
  paleStone: out({ color: 0x8c877e, pattern: 'panels', cell: [1.5, 0.75], roughness: 0.6, variation: 0.15, relief: 0.4, scan: 'cast-stone' }, 1, 0.2),
  granite: out({ color: 0x77767a, roughness: 0.55, variation: 0.2, scan: 'granite' }, 1, 0.2),
  wood: S({ ...PRESETS.timber, color: 0x7c5e48, scan: 'timber' }),
  soil: S({ color: 0x4a4034, roughness: 0.95, scan: 'concrete' }),
  shop: hall({ frame: 0x5e6266, base: 0.6, height: 8.6, depth: 7, transom: 3, inside: 0x5e584e, day: 0.12, light: 0xffd0a0, light2: 0xfff0dc, glow: 0.65, lit: 0.8, vary: 1, seed: 5 }),
  shopUp: hall({ frame: 0x5e6266, base: 6.4, height: 4.4, depth: 6, inside: 0x5e584e, day: 0.12, light: 0xffdcb0, light2: 0xeef2f8, glow: 0.65, lit: 0.7, vary: 1, seed: 6 }),
  clubRibbon: hall({ frame: 0x5e6266, base: 9.4, height: 3.2, depth: 6, inside: 0x5e584e, day: 0.12, light: 0xffdcb0, light2: 0xeef2f8, glow: 0.6, lit: 0.7, vary: 1, seed: 9 }),
  clubGlass: hall({ frame: 0x8a8478, glass: 0x7090a0, reflect: 0.8, base: 14, height: 16, depth: 9, transom: 4, inside: 0x4a4844, light: 0xffd8a8, light2: 0xfff0dc, glow: 0.65, lit: 0.75, vary: 1, seed: 8 }),
  soffit: out({ color: 0xa4a29c, pattern: 'panels', cell: [1.5, 3], roughness: 0.55, metalness: 0.15, variation: 0.12, scan: 'metal-painted' }, 0, 0.5),
  canopyRoof: out({ color: 0x5e5d5a, pattern: 'panels', cell: [1.5, 3], roughness: 0.6, metalness: 0.15, variation: 0.2, grime: 0.3, scan: 'metal-painted' }, 0.5),
  fascia: out({ color: 0x8e9192, roughness: 0.45, metalness: 0.4, scan: 'metal-brushed' }, 0.5),
  membrane: out({ color: 0x9a9994, roughness: 0.7, variation: 0.12, scan: 'fabric' }, 0, 0.3),
  mast: out({ color: 0xbcbcb8, roughness: 0.45, metalness: 0.2, scan: 'metal-painted' }, 1, 0.3),
  paving: out({ color: 0x626160, roughness: 0.62, variation: 0.15, scan: 'paving', scanScale: 3.6 }, 0.6, 0.25, 0.35),
  paint: S({ color: 0xc8c8c2, roughness: 0.6, grime: 0.3, bake: { inherit: true } }),
  lawn: S({ ...PRESETS.lawn, color: 0x4f6634, bake: { density: 0.5 } }),
  pool: S({ ...PRESETS.poolWater, color: 0x3a8494, glow: { mode: 'emit', color: 0x50b8d0, intensity: 0.3 }, bake: false }),
  totem: out({ color: 0xc8702a, roughness: 0.45 }, 0.5, 0.6),
  totem2: out({ color: 0xd09a3a, roughness: 0.45 }, 0.5, 0.6),
  signFin: out({ color: 0xa8a8a4, roughness: 0.45, metalness: 0.3, scan: 'metal-painted' }, 0.8, 0.3),
  lamp: S({ color: 0x8a8478, glow: { mode: 'emit', color: 0xffe0b8, intensity: 3, day: 0.1 }, bake: false }),
  // interiors
  inWall: inside(0xa89a86, 1, { roughness: 0.55, scan: 'cast-stone', scanStrength: 0.6 }),
  inCeil: inside(0x7a6e60, 2, { roughness: 0.85 }),
  inFloor: inside(0x4e463e, 3, { pattern: 'tiles', cell: [1.2, 1.2], roughness: 0.25 }),
  inWood: inside(0x6e5040, 4, { roughness: 0.5 }),
  inDesk: inside(0xb8ac98, 0, { roughness: 0.3 }),
  inDark: inside(0x3a3836, 0),
  inSeat: inside(0x5a4636, 0, { roughness: 0.9 }),
  inMetal: inside(0x707274, 0, { metalness: 0.6, roughness: 0.3 }),
  inLamp: inside(0xffffff, 5, {}, LAMP, 0.16),
};
