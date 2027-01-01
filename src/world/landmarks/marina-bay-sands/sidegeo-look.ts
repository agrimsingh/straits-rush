// Materials and night light of the remodelled tower end walls. Spliced into the shared facade shader after
// towers-phys.ts, whose floods and lamps light these surfaces in the same scene-referred units.
import { SIDE_MAT_CODE, SIDE_MAT_PARS } from './side-mat';
import { SIDE_WIDE_CODE, SIDE_WIDE_PARS } from './sidegeo-wide';

export const SIDE_KIND = 40;

/** Parts of an end wall, carried in lmU0.x. */
export const SP = { panel: 1, trim: 2, reveal: 3, ret: 4, slot: 5, atrium: 6, rib: 7, truss: 8, gap: 9, lattice: 11, tooth: 12, grand: 13, soffit: 14, fascia: 15 };

// Tuned against night photographs from the race camera.
const DEFS = 'const float sg_gain = 1.3000;\nconst float sg_lift = 0.7000;\nconst float sg_sat = 0.6000;\nconst float sg_warmE = 0.3000;\nconst float sg_warmF = 0.2000;\nconst float sg_legs = 0.9700;\nconst float sg_joint = 0.3000;\nconst float sg_vjoint = 0.3000;\nconst float sg_grain = 0.3000;\nconst float sg_relief = 1.0000;\nconst float sg_reveal = 0.5000;\nconst float sg_ret = 0.8500;\nconst float sg_tooth = 0.7000;\nconst float sg_truss = 1.0000;\nconst float sg_bay = 0.1400;\nconst float sg_lamp = 1.5000;\nconst float sg_share = 0.9500;\nconst float sg_bead = 0.9000;\nconst float sg_hall = 0.2000;\nconst float sg_far = 0.4500;\nconst float sg_upto = 200.0000;\nconst float sg_cool = 0.5000;\nconst float sg_other = 0.8000;\nconst float sg_atrium = 0.8000;\nconst float sg_spill = 0.6000;\nconst float sg_grand = 1.4000;\nconst float sg_band = 0.9000;\nconst float sg_ceil = 1.1500;\nconst float sg_ceilD = 13.0000;\nconst float sg_brace = 0.7000;\nconst float sg_mull = 0.7500;\nconst float sg_photo = 0.4000;\nconst float sg_warm = 0.2000;\nconst float sg_depth = 1.0000;\nconst float sg_gal = 1.0000;\nconst float sg_lat = 1.8000;\nconst float sg_sof = 1.0000;\nconst float sg_fas = 0.5000;\nconst float sg_vary = 0.6000;\n';

export const SIDE_PARS = /* glsl */`
${DEFS}
vec3 sgC = vec3(0.0);
// The south front shows a lamp on every storey; the other ends show fewer.
float sgShare(float y, float seed) { return sg_share * (seed < 0.5 ? 1.0 : sg_other) * mix(1.0, 0.25, smoothstep(sg_upto - 15.0, sg_upto + 25.0, y)); }
// Strength of the lamp behind one storey of the slot.
float sgLamp(float fl, float seed) {
  float r = lmH(vec2(fl, seed * 7.0 + 1.3));
  return step(r, sgShare(fl * 3.0, seed)) * (0.8 + 0.4 * fract(r * 13.7));
}
vec3 sgWarm(float k, float t) { return tpGlow(tpN1(mix(vec3(1.0, 0.5, 0.18), vec3(1.0, 0.7, 0.4), clamp(t * 0.5 + sg_warm - 0.25, 0.0, 1.0))), k); }
// Flood colour of the walls, calmer than the landed blue and warmer low on the east leg.
vec3 sgFlood(vec3 c, float y, float legE) {
  float l = tpLum(c);
  c = mix(vec3(l), c, sg_sat);
  float w = sg_warmF * exp(-max(y - 5.0, 0.0) / 14.0) + sg_warmE * legE * (1.0 - smoothstep(25.0, 75.0, y));
  return mix(c, tpN1(vec3(1.0, 0.72, 0.55)) * l * 0.85, clamp(w, 0.0, 1.0));
}
// One storey of gallery seen from the void: dark slab edge, lit wall under a bright cove.
float sgStorey(float y, float x, float w, float seed, float vary) {
  float g = y / 3.0, i = floor(g), f = fract(g), fw = w / 3.0;
  float open = mbCov(g, 0.56, 0.4, fw);
  float wash = mix(0.55 + 0.9 * smoothstep(0.15, 0.95, f), 1.0, smoothstep(0.25, 0.8, fw));
  float cove = mbCov(g, 0.88, 0.05, fw) * 1.2;
  float c = x / 2.8, r = lmH(vec2(floor(c) + seed * 7.0, i));
  float cell = mix(1.0, 0.55 + 0.9 * r, vary * (1.0 - smoothstep(0.3, 1.0, w / 2.8)));
  float pier = 1.0 - 0.45 * vary * mbCov(c, 0.0, 0.07, w / 2.8);
  return mix(0.12, (wash + cove) * cell * pier, open);
}
// Interior of the south atrium seen through its glazing. p = (metres east of the west wall, height),
// d = ray (east, up, in), gw = width at this height. Returns (radiance, whiteness).
vec2 sgHall(vec2 p, vec3 d, float gw, float w) {
  vec2 r = d.xy / d.z;
  r = r / (1.0 + abs(r) * vec2(1.6, 2.0));
  float top = 58.0;
  float zb = 14.0 * sg_depth;
  // Galleries along the side walls of the void.
  float zw = r.x < 0.0 ? p.x / max(-r.x, 1e-3) : 1e4;
  float de = r.x + 0.36 * r.y;
  float ze = de > 0.0 ? max(gw - p.x, 0.0) / de : 1e4;
  float zs = min(zw, ze);
  float z = min(zs, zb);
  vec2 h = p + r * z;
  float ww = w * (1.0 + z * 0.05);
  // Broad horizontal bands of galleries and bridges, brightest in the lower third.
  float i = floor(h.y / 3.0);
  float along = zs < zb ? z * 0.7 + (zw < ze ? 40.0 : 80.0) : h.x;
  float s = sgStorey(h.y, along, ww, 5.0, sg_vary);
  float row = 0.8 + 0.4 * lmH(vec2(i, 2.0));
  float big = (0.85 + 0.55 * mbBell((h.y - 22.0) / 9.0) + 0.2 * mbBell((h.y - 12.0) / 4.0)) * (0.8 + 0.4 * lmN(vec2(along / 10.0, h.y / 9.0)));
  float mid = mix(0.85, 1.1, smoothstep(2.0, 9.0, min(p.x, gw - p.x)));
  float l = mix(0.85, s * row, sg_band) * big * mid * (zs < zb ? mix(1.0, 0.85, z / zb) : 0.95);
  if (phOn() > 0.0) {
    vec2 sz = vec2(36.0, 48.0);
    float ph = tpLum(phAtr(vec2(phMir(along / sz.x), phMir(h.y / sz.y)), vec2(ww / sz.x, 0.0), vec2(0.0, ww / sz.y))) / 0.44;
    l *= mix(1.0, clamp(ph, 0.4, 1.8), sg_photo);
  }
  vec2 o = vec2(l, 0.15 * smoothstep(1.3, 2.2, l));
  // Diagonal bracing of the inner frame, low in the middle of the hall.
  vec2 b = p + r * 5.0;
  float zone = (1.0 - smoothstep(3.0, 6.0, abs(b.x - 12.0))) * (1.0 - smoothstep(22.0, 30.0, b.y));
  if (zone > 0.0) {
    vec2 q = vec2(b.x + b.y * 0.6, b.x - b.y * 0.6) / 3.2;
    float br = max(max(mbCov(q.x, 0.0, 0.05, w / 2.6), mbCov(q.y, 0.0, 0.05, w / 2.6)), mbCov(b.x / 3.2, 0.0, 0.04, w / 3.2));
    o = mix(o, vec2(1.6, 0.5), br * zone * sg_brace);
  }
  // Ends of the galleries just inside the glass: lit bays on the west, pale stepped ends on the east.
  vec2 e = p + r * 1.2;
  float gi = floor(e.y / 3.0), gf = fract(e.y / 3.0), gwf = w / 3.0;
  float yc = gi * 3.0 + 1.5;
  float gwc = gw - 0.36 * (yc - p.y);
  float gr = lmH(vec2(gi, 7.0));
  float slab = mbCov(e.y / 3.0, 0.0, 0.08, gwf);
  float xe = gwc - e.x;
  float eastEnd = tpBox(xe, -5.0, 3.6, w);
  float winE = tpBox(xe, 2.3, 3.3, w) * mbCov(e.y / 3.0, 0.5, 0.3, gwf);
  vec2 ce = mix(vec2((0.75 + 0.45 * gf) * (0.9 + 0.2 * gr) * (1.0 - 0.55 * slab), 0.6), vec2(1.3 + 0.5 * gr, 0.0), winE);
  float westEnd = tpBox(e.x, -5.0, 2.8, w);
  float winW = tpBox(e.x, 1.2, 2.5, w) * mbCov(e.y / 3.0, 0.5, 0.32, gwf);
  vec2 cw = mix(vec2(0.5 * (1.0 - 0.5 * slab), 0.4), vec2(0.9 + 0.8 * fract(gr * 7.0), 0.0), winW);
  o = mix(o, vec2(ce.x * sg_gal, ce.y), eastEnd);
  o = mix(o, vec2(cw.x * sg_gal, cw.y), westEnd);
  // Pale ceiling under the canopy, receding into the hall and warming toward its back.
  float cd = sg_ceilD * (0.75 + 1.0 * clamp(r.y, 0.0, 0.5));
  float k = (top - p.y + (p.x - gw * 0.5) * 0.25) / cd;
  float cov = 1.0 - smoothstep(0.9, 1.05, k);
  float zz = clamp(k, 0.0, 1.2);
  float cx = (p.x - gw * 0.5) * (1.0 + 0.8 * zz) + r.x * zz * 10.0;
  float beam = mbCov(cx / 2.4, 0.0, 0.08, w / 2.4) * smoothstep(0.35, 0.9, k);
  vec2 cc = vec2(sg_ceil * mix(1.4, 1.05, clamp(k, 0.0, 1.0)) * (1.0 - 0.25 * beam), 1.0 - smoothstep(0.2, 0.8, k));
  return mix(o, cc, cov);
}
${SIDE_MAT_PARS}${SIDE_WIDE_PARS}`;

// lmU0 = (part, wall id, side, inward sign). lmU1 = (truss foot, truss head, built relief, top of the leg).
// vLmInfo.y: 0 at the outer edge .. 1 at the inner edge (reveals: 0 at the face .. 1 at the glass; glazing: 0 west .. 1 east).
// vLmInfo.z: gap width on glazing.
export const SIDE_CODE = /* glsl */`
  if (kind == ${SIDE_KIND}) {
    int part = int(lmU0.x + 0.5);
    float wid = lmU0.y, side = lmU0.z, inward = lmU0.w;
    float y = max(vLmWorld.y - 4.0, 0.0);
    float a = clamp(vLmInfo.y, 0.0, 1.0);
    float ao = vLmColor.a;
    vec2 q = normalize(vLmWorld.xz - vec2(369.7, -288.9));
    vec2 nth = vec2(q.y, -q.x) * side;
    vec3 Vw = normalize(cameraPosition - vLmWorld);
    // Wall frame: x toward the slot (eastward on glazing), y up, z out of the end.
    vec3 n = vec3(dot(lmWorldN.xz, q) * inward, lmWorldN.y, dot(lmWorldN.xz, nth));
    vec3 Vl = vec3(dot(Vw.xz, q) * inward, Vw.y, dot(Vw.xz, nth));
    float seed = floor(wid / 2.0 + 0.01);
    float legE = mod(wid, 2.0);
    bool grand = seed < 0.5;
    float truss = step(lmU1.x, y) * step(y, lmU1.y);
    float fl = floor(y / 3.0), fy = fract(y / 3.0);
    float res = 1.0 - smoothstep(0.8, 2.2, fw.y);
    float lampHere = sgLamp(fl, seed) * (1.0 - truss);
    float lampAvg = sgShare(y, seed);
    float below = 1.0 - smoothstep(lmU1.x - 4.0, lmU1.x, y);
    float dist = distance(vLmWorld, cameraPosition);
    float farK = mix(1.0, 1.6, smoothstep(250.0, 600.0, dist));
    bool lit = bayOn() > 0.0;
    vec3 flood = tpN1(TP_FLOOD);
    // Stand-in for the wall wash on small parts.
    vec3 wash = sgFlood(flood * (0.11 + 0.13 * exp(-max(y - 15.0, 0.0) / 55.0)) * farK * sg_gain, y, 0.0);
    float key = clamp(1.0 + 0.9 * sg_relief * (dot(n, normalize(vec3(-0.4, -0.75, 0.5))) - 0.5), 0.45, 1.5);
    float spillL = mix(mix(lampAvg, lampHere, res * 0.8), 1.1, below) * (1.0 - truss * 0.8);
    vec3 dark = vec3(0.004, 0.0045, 0.007);

    if (part <= ${SP.trim} || part == ${SP.ret} || part == ${SP.tooth}) {
      // Precast cladding, one panel per storey.
      bool isP = part == ${SP.panel};
      float ax = part <= ${SP.trim} ? a * 15.0 : 0.0;
      vec2 cs = vec2(7.5, 3.0), g = vec2(part <= ${SP.trim} ? ax : uv.x, y) / cs, w = max(fw / cs, vec2(1e-3));
      float pres = 1.0 - smoothstep(0.15, 0.6, w.y);
      float r1 = lmH(vec2(floor(g.y), wid * 13.0)), r2 = lmH(floor(g) + wid * 7.0 + 3.3);
      float seamH = mbCov(g.y, 0.0, 0.014, w.y);
      float seamV = isP ? mbCov(g.x, 0.0, 0.004, w.x) * sg_vjoint : 0.0;
      float seam = max(seamH, seamV);
      float macro = lmN(vec2(ax * 0.2 + wid * 9.0, y * 0.03));
      float grain = phOn() > 0.0 ? clamp(tpLum(phWall(vec2(ax / 15.0, phMir(y / 30.0)), vec2(fw.x / 15.0, 0.0), vec2(0.0, fw.y / 30.0))) / 0.51, 0.7, 1.3) : 1.0;
      float tone = (1.0 + (r1 - 0.5) * 0.05 * pres) * (0.96 + 0.08 * macro) * mix(1.0, grain, sg_grain);
      col *= tone * (1.0 - 0.28 * seam) * mix(0.9, 1.0, smoothstep(0.0, 8.0, y));
      if (lit) {
        TpM m = TpM(vec3(0.62, 0.62, 0.63) * tone, 0.6, TP_METAL);
        vec3 E = tpAmb(lmWorldN, y, clamp(0.5 - 0.5 * dot(lmWorldN.xz, q), 0.0, 1.0));
        float k = sg_gain * mix(1.0, 1.0 + sg_lift, smoothstep(15.0, 80.0, y)) * mix(1.0, sg_legs, legE);
        vec3 L;
        float occ2 = mix(0.75, 1.0, smoothstep(0.0, 25.0, y));
        if (part <= ${SP.trim}) {
          vec2 tilt = (vec2(r1, r2) - 0.5) * 0.02 * pres * sg_relief;
          tilt.y -= mbCov(g.y, 0.05, 0.03, w.y) * 0.12 * sg_relief;
          float edge = min(ax, 15.0 - ax);
          tilt.x += (ax < 7.5 ? -1.0 : 1.0) * 0.45 * (1.0 - smoothstep(0.0, 0.5 + fw.x, edge));
          vec3 Nl = normalize(vec3(tilt, 1.0));
          L = tpWallLight(m, vec3(ax, y, 0.0), Nl, vec3(Vl.xy, abs(Vl.z)), wid, k);
          occ2 *= 1.0 - 0.12 * smoothstep(8.0, 15.0, ax);
        } else {
          L = tpWallLight(m, vec3(0.0, y, 0.0), vec3(0.0, 0.0, 1.0), vec3(0.0, 0.3, 0.95), wid, k) * (part == ${SP.ret} ? sg_ret : sg_tooth * key);
        }
        L = sgFlood(L, y, legE) * (1.0 - sg_joint * seam) * occ2 * ao;
        // Shade under the coping.
        L *= mix(0.8, 1.0, smoothstep(0.7, 3.0, lmU1.w - y));
        vec3 c = L + tpIbl(m, lmWorldN, Vw, E, y, occ2 * (1.0 - 0.5 * smoothstep(150.0, 176.0, y)));
        if (part <= ${SP.trim}) c += m.alb * tpLamp(0.4) * 0.12 * sg_spill * exp(-(15.0 - ax) / 2.5) * exp(-max(y - 10.0, 0.0) / 20.0) * 1.6;
        sgC = c;
      }
      emit = col * flood * 0.3;
    } else if (part == ${SP.reveal}) {
      // Inner face of a leg, between its end and the glazing.
      float seamH = mbCov(y / 3.0, 0.0, 0.015, fw.y / 3.0);
      col *= 1.0 - 0.3 * seamH;
      float band = mix(0.6, smoothstep(0.1, 0.9, fy), res);
      vec3 c = wash * sg_reveal * mix(1.2, 0.6, a) * (1.0 - 0.35 * seamH) * ao;
      c += sgWarm(sg_spill * 0.16 * spillL * (0.25 + 0.75 * a) * (0.5 + band), 0.4);
      if (grand && y < 58.0) c = wash * 0.4 + sgWarm(0.3 * sg_gal * (0.5 + 0.5 * a), 0.8);
      sgC = c;
      emit = col * flood * 0.15;
      occ = 0.85;
    } else if (part == ${SP.slot}) {
      // Slot glazing: one warm lamp per storey beside the west leg and a cooler corridor band beyond.
      float gw = max(vLmInfo.z, 1.0), x = a * gw;
      float r = lmH(vec2(fl, seed * 11.0 + 4.0));
      float bw = min(0.6 * sg_bead, gw * 0.32), bx = min(gw * 0.5, 1.1);
      float bead = tpBox(x, bx - bw, bx + bw, max(fw.x, 0.01)) * mbCov(y / 3.0, 0.55, 0.26 * sg_bead, fw.y / 3.0);
      float open = mbCov(y / 3.0, 0.53, 0.38, fw.y / 3.0);
      float cw = 1.6, ci = floor(x / cw);
      float r2 = lmH(vec2(ci + seed * 11.0, fl));
      float mun = mbCov(x / cw, 0.0, 0.06 / cw, fw.x / cw);
      float hall = sg_hall * (grand ? 1.0 : 0.6) * (0.6 + 0.8 * r2) * (0.6 + 0.8 * smoothstep(0.1, 0.9, fy)) * mix(1.0, 0.5, smoothstep(1.5, 6.0, x)) * (1.0 - 0.6 * mun);
      vec3 hallC = mix(sgWarm(1.0, 0.7), tpN1(mix(TP_FLOOD, vec3(1.0), 0.35)), sg_cool * smoothstep(1.2, 3.5, x));
      vec3 nearC = (sgWarm(lampHere * 1.6 * bead, 0.2 + 0.5 * r) + hallC * hall * mix(0.35, 1.0, min(lampHere, 1.0))) * open;
      vec3 farC = sgWarm(lampAvg * sg_far * mix(0.8, 1.2, lmH(vec2(floor(y / 6.0), seed))) * mix(1.0, 0.55, smoothstep(2.0, 7.0, gw)), 0.4);
      vec3 c = mix(farC, nearC, res) * sg_lamp;
      float fres = pow(1.0 - ndv, 3.0);
      float frame = max(mun, 1.0 - open);
      col = mix(col * (0.85 + 0.3 * r), t2.rgb, frame);
      metal = mix(clamp(0.6 + 0.3 * fres, 0.0, 1.0), 0.3, frame); rough = mix(0.1, 0.45, frame);
      scanK = 0.0;
      sgC = dark + wash * 0.08 + c;
      emit = c;
      dayEmit = c * 0.03;
    } else if (part == ${SP.atrium}) {
      // Atrium glazing of the inner ends: galleries picked out by cove lines behind dark mullions.
      float gw = max(vLmInfo.z, 2.0), x = a * gw;
      vec3 e = phEase(vec3(-Vl.x, -Vl.y, max(Vl.z, 0.15)));
      vec2 m = vec2(x, y) + e.xy * 4.0;
      float s = sgStorey(m.y, m.x, px, seed, 0.9);
      float zone = 0.75 + 0.5 * lmN(vec2(m.x / 12.0 + seed * 7.0, m.y / 14.0));
      float k = s * zone * sg_atrium * 0.6 * (0.75 + 0.5 * exp(-max(y - 12.0, 0.0) / 30.0));
      k *= mix(0.6, 1.0, smoothstep(0.0, 1.5, min(x, gw - x))) * mix(0.6, 1.0, smoothstep(0.0, 8.0, lmU1.x - y));
      float gx = x - gw * 0.5;
      float frame = max(mbCov(gx / 2.2, 0.0, 0.07 / 2.2, fw.x / 2.2), mbCov(y / 3.0, 0.0, 0.12 / 3.0, fw.y / 3.0));
      float fres = pow(1.0 - ndv, 3.0);
      col = mix(col * (0.8 + 0.4 * s * res), t2.rgb, frame);
      metal = mix(clamp(0.65 + 0.3 * fres, 0.0, 1.0), 0.3, frame); rough = mix(0.08, 0.4, frame);
      scanK = 0.0;
      vec3 c = sgWarm(k, 0.8) * (1.0 - 0.8 * frame);
      sgC = dark + c + wash * 0.05;
      emit = c;
      dayEmit = c * 0.06 * (1.0 - fres);
    } else if (part == ${SP.grand}) {
      // South atrium of tower 1.
      float gw = max(vLmInfo.z, 2.0), x = a * gw;
      vec2 h = sgHall(vec2(x, y), vec3(-Vl.x, -Vl.y, max(Vl.z, 0.2)), gw, max(px, 0.03));
      float mun = max(mbCov((x - 2.0) / 2.0, 0.0, 0.12 / 2.0, fw.x / 2.0) * 0.8, mbCov((x - 2.0) / 6.0, 0.0, 0.2 / 6.0, fw.x / 6.0));
      float trn = mbCov(y / 3.0, 0.0, 0.14 / 3.0, fw.y / 3.0);
      float frame = max(mun, trn);
      vec3 white = tpN1(mix(vec3(1.0, 0.95, 0.95), TP_FLOOD, 0.25));
      vec3 c = mix(sgWarm(h.x * 0.62, 0.55), white * h.x * 0.62, h.y) * sg_grand;
      float fres = pow(1.0 - ndv, 3.0);
      col = mix(col * (0.85 + 0.25 * min(h.x, 1.6)), t2.rgb, frame * 0.7);
      metal = mix(clamp(0.6 + 0.3 * fres, 0.0, 1.0), 0.3, frame); rough = mix(0.08, 0.4, frame);
      scanK = 0.0;
      // Mullions fade against the bright ceiling.
      float fk = frame * sg_mull * (1.0 - 0.7 * h.y);
      sgC = dark + c * (1.0 - fk) + wash * 0.04;
      emit = c;
      dayEmit = mix(vec3(tpLum(c)), c, 0.4) * 0.04 * (1.0 - fres) * (1.0 - frame);
    } else if (part == ${SP.soffit}) {
      // Pale soffit of the entrance canopy.
      float seam = mbCov(uv.x / 2.5, 0.0, 0.015, fw.x / 2.5);
      col *= 1.0 - 0.2 * seam;
      sgC = tpN1(mix(vec3(1.0), TP_FLOOD, 0.3)) * sg_sof * mix(1.0, 0.85, a) * (1.0 - 0.15 * seam);
      emit = sgC;
      dayEmit = col * 0.12;
      scanK = 0.0;
    } else if (part == ${SP.fascia}) {
      float seam = mbCov(uv.x / 2.5, 0.0, 0.015, fw.x / 2.5);
      col *= 1.0 - 0.25 * seam;
      sgC = (tpN1(mix(TP_FLOOD, vec3(1.0, 0.8, 0.7), 0.6)) * 0.5 * sg_fas * (1.0 - 0.3 * a) + sgWarm(0.08, 0.6) * (1.0 - a)) * (1.0 - 0.3 * seam) * (n.y > 0.5 ? 0.4 : 1.0);
      emit = sgC;
      scanK = 0.0;
    } else if (part == ${SP.rib}) {
      // Transoms in front of the glazing.
      float under = clamp(-n.y, 0.0, 1.0);
      sgC = dark + wash * 0.1 * ao + sgWarm((0.015 + 0.12 * under + 0.06 * below) * spillL * ao, 0.4);
      if (grand && y < 57.0) sgC = mix(sgWarm(0.3 * sg_grand * (1.0 + under), 0.4), vec3(0.7) * sg_grand, smoothstep(58.0 - sg_ceilD, 58.0 - sg_ceilD * 0.4, y));
      emit = sgC;
      scanK = 0.0;
    } else if (part == ${SP.truss}) {
      // Painted steel of the transfer truss.
      sgC = mix(wash, flood * tpLum(wash), 0.6) * sg_truss * key * ao;
      emit = sgC;
      scanK = 0.0;
    } else if (part == ${SP.lattice}) {
      sgC = (mix(wash, vec3(tpLum(wash)), 0.5) * sg_lat * key + sgWarm(0.06, 0.8)) * ao;
      emit = sgC;
      scanK = 0.0;
    } else {
      // Louvred back of the truss bay.
      float grid = max(mbCov(uv.x / 1.5, 0.0, 0.06, fw.x / 1.5), mbCov(y / 1.5, 0.0, 0.06, fw.y / 1.5));
      col *= 0.8 + 0.6 * grid;
      sgC = dark + flood * tpLum(wash) * sg_bay * (0.7 + 0.8 * grid) * ao;
      emit = sgC;
      scanK = 0.0;
    }
${SIDE_MAT_CODE}${SIDE_WIDE_CODE}  }
`;

export const SIDE_LIT = /* glsl */`
  if (bayKind == ${SIDE_KIND} && bayOn() > 0.0) {
    totalEmissiveRadiance = mix(baySum(), sgC / bayExp(), bayOn());
    reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
    reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  } else
`;
