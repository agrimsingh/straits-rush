// Night light of the widened south atrium, the inner atria and the legs, laid over side-mat.ts in sidegeo-look.ts.
// Levels and hue follow night photographs from 2023 to 2026.

export const SIDE_WIDE_PARS = /* glsl */`
const float sw_lo = 1.5000;
const float sw_mid = 0.7500;
const float sw_lift = 32.0000;
const float sw_dep = 0.5000;
const float sw_er = 5.0000;
const float sw_wr = 4.2000;
const float sw_hk = 0.6600;
const float sw_mun = 0.6000;
const float sw_trn = 0.6000;
const float sw_lback = 0.4000;
const float sw_lad = 0.6000;
const float sw_lat = 0.8000;
const float sw_open = 0.3600;
const float sw_hsat = 1.1000;
const float sw_lean = -0.2000;
const float sw_cross = 0.4000;
const float sw_k = 0.7400;
const float sw_gk = 0.8000;
const float sw_tint = 0.6000;
const float sw_tan = 0.4000;
const float sw_tank = 0.9000;
const float sw_leg = 1.2000;
const float sw_hold = 0.1000;
const float sw_truss = 1.4000;
const float sw_sof = 0.7500;
const float sw_slot = 0.8500;
const float sw_slot2 = 0.8500;
const float sw_ik = 0.9500;
const float sw_icove = 0.2000;
const float sw_icool = 0.4000;
const float sw_tanw = 0.3000;
const float sw_wpool = 0.4000;
const float sw_dark = 0.1200;
const float sw_iwarm = 0.2500;
const float sw_hfar = 1.2500;
// Periwinkle flood of the end walls, measured off night photographs from 2023 to 2026.
vec3 swTint() { return tpN1(vec3(0.5, 0.58, 1.0)); }
vec3 swLat() { return mix(tpN1(vec3(0.95, 0.93, 1.0)), swTint(), sw_tint * 0.5) * sw_lat; }
// South atrium of the widened front. p = (metres east of the west wall, height), mx = plumb offset east.
vec3 swHall(vec2 p, vec3 d, float gw, vec2 fw, float mx) {
  float w = max(fw.x, fw.y);
  vec2 r = d.xy / d.z;
  r = r / (1.0 + abs(r) * vec2(1.6, 2.0)) * 0.5;
  float zb = 12.0;
  float zw = r.x < 0.0 ? p.x / max(-r.x, 1e-3) : 1e4;
  float de = r.x + 0.36 * r.y;
  float ze = de > 0.0 ? max(gw - p.x, 0.0) / de : 1e4;
  float zs = min(zw, ze), z = min(zs, zb);
  vec2 h = p + r * z;
  float ww = w * (1.0 + z * 0.04);
  float along = zs < zb ? z * 0.7 + (zw < ze ? 40.0 : 80.0) : h.x;
  float g = h.y / 3.0, i = floor(g), f = fract(g), gwf = ww / 3.0;
  float res = 1.0 - smoothstep(0.25, 0.8, gwf);
  float open = mbCov(g, 0.58, sw_open, gwf);
  float wash = mix(0.75 + 0.5 * smoothstep(0.2, 1.0, f), 1.0, 1.0 - res);
  float rail = 1.0 - 0.18 * mbCov(g, 0.32, 0.1, gwf);
  float run = 1.0 + (lmN(vec2(along / 7.0, i * 3.3)) - 0.5) * 0.3 * SM_VARY;
  float fig = 1.0 - 0.25 * SM_VARY * step(0.7, lmH(vec2(floor(along / 0.9), i))) * mbCov(g, 0.35, 0.15, gwf) * res;
  float gy = i * 3.0 + 1.5;
  // Bright lower galleries, quieter ones above.
  float lev = mix(sw_lo, sw_mid, smoothstep(sw_lift - 3.0, sw_lift + 3.0, gy));
  lev *= 1.0 + (lmH(vec2(i, 4.4)) - 0.5) * 0.3 * SM_VARY;
  float l = mix(sw_dark, lev * wash * rail * run * fig, open);
  // Depth: the hall dims toward its side walls.
  l *= mix(1.0, 0.7 + 0.4 * smoothstep(4.0, 11.0, min(p.x, gw - p.x)), sw_dep);
  // Inner bracing low in the hall.
  vec2 b = p + r * 4.0;
  float zone = (1.0 - smoothstep(3.0, 6.0, abs(b.x - 14.0))) * (1.0 - smoothstep(22.0, 28.0, b.y));
  vec2 q = vec2(b.x + b.y * 0.6, b.x - b.y * 0.6) / 2.6;
  l *= 1.0 - 0.35 * SM_VARY * zone * max(mbCov(q.x, 0.0, 0.05, w / 2.2), mbCov(q.y, 0.0, 0.05, w / 2.2));
  vec3 c = smGold(l);
  // Head of the hall: a warm wall under a white ceiling cut on a diagonal.
  float u = clamp(p.x / gw, 0.0, 1.0);
  float edge = 55.5 - (55.0 - SM_HEADY) * 0.9 * u;
  float head = smoothstep(SM_HEADY - 0.3, SM_HEADY + 0.3, p.y);
  float scallop = exp(-max(edge - p.y, 0.0) / 2.0) * (0.5 + 0.5 * mbCov(p.x / 1.2, 0.5, 0.25, fw.x / 1.2));
  float ceil = clamp(smoothstep(edge - 0.4, edge + 0.4, p.y) + 0.5 * scallop, 0.0, 1.0);
  float fins = 1.0 - 0.15 * mbCov(p.x / 1.2, 0.0, 0.12, fw.x / 1.2);
  vec3 hc = mix(smGold((0.7 + 0.4 * smoothstep(SM_HEADY, edge, p.y)) * fins), smWhite(SM_CEILK * (0.9 + 0.2 * u)), ceil);
  // A dark column at each back corner.
  float colm = max(tpBox(p.x, 5.6, 6.1, w), tpBox(gw - p.x, 6.4, 6.9, w)) * (1.0 - ceil) * (1.0 - smoothstep(SM_HEADY + 4.0, SM_HEADY + 5.0, p.y));
  c = mix(c, hc * (1.0 - 0.55 * colm), head);
  // Gallery ends just inside the glass, behind the ladder frames.
  vec2 e = p + r * 1.0;
  float eg = e.y / 3.0, ei = floor(eg), ef = fract(eg), ewf = w / 3.0;
  float gr = lmH(vec2(ei, 7.0));
  float slab = mbCov(eg, 0.0, 0.07, ewf);
  float xe = gw - 0.4 * (ei * 3.0 + 1.5 - p.y) - e.x;
  float below = 1.0 - smoothstep(SM_HEADY + 3.0, SM_HEADY + 4.0, e.y);
  float er = sw_er;
  float eastEnd = tpBox(xe, -5.0, er + 0.8 * (1.0 - ef), w) * below;
  c *= 1.0 - 0.3 * below * (1.0 - smoothstep(er, er + 2.5, xe)) * (1.0 - head);
  float winE = tpBox(xe, er - 1.8, er - 0.5, w) * mbCov(eg, 0.55, 0.3, ewf);
  vec3 ce = mix(mix(smWhite(1.0), smGold(1.0), 0.6) * (0.5 + 0.5 * ef) * (1.0 - 0.6 * slab), smGold(1.4 + 0.4 * gr), winE);
  float wr = sw_wr;
  float westEnd = tpBox(e.x, -5.0, wr, w) * below;
  float winW = tpBox(e.x, wr - 1.7, wr - 0.3, w) * mbCov(eg, 0.55, 0.33, ewf);
  vec3 cw = mix(smGold(0.3), smGold(0.9 + 0.7 * fract(gr * 7.0)), winW);
  c = mix(c, ce, eastEnd);
  c = mix(c, cw, westEnd);
  c = pow(max(c, 0.0) / 0.8, vec3(SM_ACON)) * 0.8 * SM_AGAIN * sw_hk;
  c = max(mix(vec3(tpLum(c)), c, sw_hsat), 0.0);
  // Glazing grid.
  float mun = mbCov((mx + 0.5) / 1.8, 0.0, 0.08 / 1.8, fw.x / 1.8) * sw_mun;
  float trn = mbCov(p.y / 3.0, 0.08, 0.16 / 3.0, fw.y / 3.0) * sw_trn * (1.0 - 0.6 * eastEnd);
  float post = tpBox(e.x, wr, wr + 0.4, w) * 0.7 * below;
  c *= 1.0 - max(max(mun, trn), post) * (1.0 - 0.8 * head);
  // Shade behind the ladder frames, and a drawn copy of them where the built members thin out.
  float lx = gw - p.x, lw = 2.6, wx = p.x, wwid = 2.0;
  float back = max(tpBox(lx, -1.0, lw, w), tpBox(wx, -1.0, wwid, w));
  c = mix(c, mix(smGold(0.3), smWhite(0.3), 0.5), back * sw_lback);
  float lad = max(max(tpBox(lx, 0.0, 0.45, w), tpBox(lx, lw - 0.45, lw, w)), mbCov(p.y / 2.2, 0.0, 0.08, w / 2.2) * tpBox(lx, 0.0, lw, w));
  lad = max(lad, max(max(tpBox(wx, 0.0, 0.45, w), tpBox(wx, wwid - 0.45, wwid, w)), mbCov(p.y / 3.0, 0.0, 0.06, w / 3.0) * tpBox(wx, 0.0, wwid, w)));
  return mix(c, swLat(), lad * sw_lad);
}
// Shaping of the flood on one leg, on top of smWash. a runs 0 at the outer edge to 1 at the slot.
vec3 swWash(vec3 c, float a, float y, float legE, float seed, float dist) {
  bool grand = seed < 0.5;
  float near = 1.0 - smoothstep(90.0, 220.0, dist);
  // A flood off to one side turns both legs from light to shade the same way.
  float e = mix(a, 1.0 - a, legE);
  float side = clamp((e - 0.5) * 1.3 + 0.5 + sw_lean * clamp((y - 30.0) / 25.0, -1.0, 1.0), 0.0, 1.0);
  float cr = sw_cross * mix(0.6, 1.0, near) * (grand ? 0.6 : 1.0);
  c *= mix(1.0 - cr, 1.0 + cr, side) * (grand ? sw_gk : sw_k);
  // Pull the hue toward the photographed periwinkle and keep the warm spill low down.
  float keep = (1.0 - smoothstep(8.0, 24.0, y)) * 0.6;
  c = mix(c, swTint() * tpLum(c), sw_tint * (1.0 - keep));
  if (grand) {
    // Warm forecourt light over the splayed foot of the east leg.
    float t = sw_tan * (legE > 0.5 ? 1.0 - smoothstep(45.0, 72.0, y) : (1.0 - smoothstep(12.0, 34.0, y)) * smoothstep(0.3, 1.0, a) * sw_tanw);
    c = mix(c, tpN1(vec3(1.0, 0.72, 0.58)) * tpLum(c) * sw_tank, clamp(t, 0.0, 1.0));
    // The west leg keeps a pool of light beside the atrium.
    if (legE < 0.5) c *= 1.0 + sw_wpool * mbBell((y - 35.0) / 18.0) * (1.0 - 0.7 * a);
  } else {
    c *= mix(1.0, sw_leg, legE);
    // Warm spill from the podium rises along a diagonal on the shaded side.
    float link = max(smLink(seed), 10.0);
    float t = sw_iwarm * (1.0 - smoothstep(link - 4.0, link + 22.0, y - (1.0 - side) * 14.0)) * mix(1.0, 0.4, side);
    c = mix(c, tpN1(vec3(1.0, 0.74, 0.6)) * tpLum(c) * sw_tank, clamp(t, 0.0, 1.0));
  }
  // Hold the wash further up the shaft.
  c *= 1.0 + sw_hold * smoothstep(30.0, 110.0, y);
  return c;
}
`;

export const SIDE_WIDE_CODE = /* glsl */`
    if (lit) {
      float farG = 1.0 + 0.15 * smoothstep(200.0, 700.0, dist);
      if (part <= 2 || part == 4) {
        sgC = swWash(sgC, part <= 2 ? a : 0.03, y, legE, seed, dist);
      } else if (part == 3) {
        sgC = swWash(sgC, 1.0, y, legE, seed, dist);
      } else if (part == 13) {
        float gw = max(vLmInfo.z, 2.0);
        sgC = swHall(vec2(a * gw, y), vec3(-Vl.x, -Vl.y, max(Vl.z, 0.2)), gw, max(fw, vec2(0.02)), uv.x) * farG * mix(1.0, sw_hfar, smoothstep(130.0, 260.0, dist));
      } else if (part == 11) {
        sgC = swLat() * key * farG;
      } else if (part == 8) {
        sgC *= sw_truss;
      } else if (part == 14) {
        sgC *= sw_sof;
      } else if (part == 5) {
        sgC *= grand ? sw_slot : sw_slot2;
      } else if (part == 7) {
        if (grand) sgC *= sw_hk * mix(1.0, sw_hfar, smoothstep(130.0, 260.0, dist));
      } else if (part == 6) {
        // Inner atria: calmer galleries, a touch less orange, with a thin cove line on each storey.
        float gw = max(vLmInfo.z, 2.0), x = a * gw;
        vec3 e = phEase(vec3(-Vl.x, -Vl.y, max(Vl.z, 0.15)));
        vec2 m = vec2(x, y) + e.xy * 4.0;
        float gg = m.y / 3.0, g3 = px / 3.0;
        float cove = mbCov(gg, 0.82, 0.05, g3) * mix(0.6, 1.0, smoothstep(0.0, 1.5, min(x, gw - x)));
        vec3 ic = mix(sgC, tpN1(vec3(1.0, 0.8, 0.58)) * tpLum(sgC), sw_icool) * sw_ik;
        sgC = ic + tpGlow(tpN1(vec3(1.0, 0.78, 0.55)), cove * sw_icove);
      }
    }
`;
