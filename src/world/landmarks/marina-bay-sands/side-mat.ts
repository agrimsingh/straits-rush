// Night light and cladding of the tower end walls built in sidegeo.ts, spliced into sidegeo-look.ts.
// Each leg gets its own flood with falloff up and across the slab, warm spill low down and shade at the link roofs.
// The layout and levels of the south atrium follow a night photograph of the south front (credited in meta.ts).

export const SIDE_MAT_PARS = /* glsl */`
const float SM_AMB = 0.0700;
const float SM_BEAM = 0.3600;
const float SM_PEAK = 28.0000;
const float SM_REACH = 60.0000;
const float SM_ACROSS = 0.9500;
const float SM_BX = 0.3500;
const float SM_SCAL = 0.2000;
const float SM_SAT = 0.5500;
const float SM_WARM = 0.1000;
const float SM_SPILL = 0.1200;
const float SM_OCC = 0.6000;
const float SM_LEGS = 0.8000;
const float SM_JOINT = 0.1800;
const float SM_RELIEF = 0.1200;
const float SM_GRAIN = 0.1500;
const float SM_FAR = 0.6000;
const float SM_GRANDK = 1.0000;
const float SM_TAN = 0.4500;
const float SM_RIM = 0.1500;
const float SM_AGAIN = 1.1000;
const float SM_ACON = 1.3500;
const float SM_GOLD = 0.5500;
const float SM_MID = 0.7000;
const float SM_DARK = 0.1400;
const float SM_LIFT = 33.0000;
const float SM_HEADY = 46.0000;
const float SM_CEILK = 1.2000;
const float SM_SLAB = 1.1500;
const float SM_AMULL = 0.6000;
const float SM_RIB = 0.4500;
const float SM_SOF = 0.8000;
const float SM_LAT = 1.1000;
const float SM_TRUSS = 0.6000;
const float SM_VARY = 0.5000;
const float SM_CALM = 0.3500;
vec3 smGold(float k) {
  vec3 lo = mix(vec3(1.0, 0.62, 0.3), vec3(1.0, 0.52, 0.16), SM_GOLD), hi = mix(vec3(1.0, 0.8, 0.58), vec3(1.0, 0.74, 0.44), SM_GOLD);
  return tpN1(mix(lo, hi, smoothstep(0.4, 1.6, k))) * k;
}
vec3 smWhite(float k) { return tpN1(vec3(0.95, 0.93, 1.0)) * k; }
// Level of each gallery, measured up the photographed hall: bright low down, quieter above, bright again under the ceiling.
float smLevel(float i) {
  float y = i * 3.0 + 1.5;
  float l = y < SM_LIFT + 6.0 ? 1.25 : (y < SM_HEADY + 3.0 ? SM_MID : 1.0);
  l *= 1.0 + (lmH(vec2(i, 4.4)) - 0.5) * 0.3 * SM_VARY;
  return l;
}
vec3 smHall(vec2 p, vec3 d, float gw, vec2 fw) {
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
  float open = mbCov(g, 0.58, 0.5 - 0.1 * SM_SLAB, gwf);
  float wash = mix(0.75 + 0.5 * smoothstep(0.2, 1.0, f), 1.0, 1.0 - res);
  float rail = 1.0 - 0.18 * mbCov(g, 0.32, 0.1, gwf);
  float run = 1.0 + (lmN(vec2(along / 7.0, i * 3.3)) - 0.5) * 0.3 * SM_VARY;
  float fig = 1.0 - 0.25 * SM_VARY * step(0.7, lmH(vec2(floor(along / 0.9), i))) * mbCov(g, 0.35, 0.15, gwf) * res;
  float lev = smLevel(i);
  float l = mix(SM_DARK, lev * wash * rail * run * fig, open);
  // Inner bracing low in the hall.
  vec2 b = p + r * 4.0;
  float zone = (1.0 - smoothstep(2.5, 5.0, abs(b.x - 11.0))) * (1.0 - smoothstep(22.0, 28.0, b.y));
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
  c = mix(c, hc, head);
  // Gallery ends just inside the glass.
  vec2 e = p + r * 1.0;
  float eg = e.y / 3.0, ei = floor(eg), ef = fract(eg), ewf = w / 3.0;
  float gr = lmH(vec2(ei, 7.0));
  float slab = mbCov(eg, 0.0, 0.07, ewf);
  float xe = gw - 0.36 * (ei * 3.0 + 1.5 - p.y) - e.x;
  float below = (1.0 - smoothstep(SM_HEADY + 3.0, SM_HEADY + 4.0, e.y));
  float eastEnd = tpBox(xe, -5.0, 3.4 + 0.8 * ef, w) * below;
  float winE = tpBox(xe, 2.0, 3.0, w) * mbCov(eg, 0.55, 0.25, ewf);
  vec3 ce = mix(mix(smWhite(1.0), smGold(1.0), 0.45) * (0.6 + 0.4 * ef) * (1.0 - 0.5 * slab), smGold(1.3 + 0.4 * gr), winE);
  float westEnd = tpBox(e.x, -5.0, 3.2, w) * below;
  float winW = tpBox(e.x, 1.7, 2.9, w) * mbCov(eg, 0.55, 0.33, ewf);
  vec3 cw = mix(smGold(0.3), smGold(0.9 + 0.7 * fract(gr * 7.0)), winW);
  c = mix(c, ce, eastEnd);
  c = mix(c, cw, westEnd);
  c = pow(max(c, 0.0) / 0.8, vec3(SM_ACON)) * 0.8 * SM_AGAIN;
  float mun = max(mbCov((p.x - 2.0) / 1.6, 0.0, 0.06 / 1.6, fw.x / 1.6), 0.0);
  return c * (1.0 - SM_AMULL * mun * (1.0 - 0.7 * head));
}

vec3 smCool() { return tpN1(mix(vec3(1.0), tpN1(vec3(0.42, 0.5, 1.0)), SM_SAT)); }
vec3 smWarmL() { return tpN1(vec3(1.0, 0.66, 0.38)); }
// Height of the link roof in front of an inner end.
float smLink(float seed) { return seed < 0.5 || seed > 4.5 ? 0.0 : (seed < 1.5 ? 47.0 : (seed < 2.5 ? 40.0 : (seed < 3.5 ? 33.0 : 27.0))); }
// Light on one point of a leg. a runs 0 at the outer edge to 1 at the slot.
vec3 smWash(float a, float y, float wid, float legE, float seed, float dist) {
  bool grand = seed < 0.5;
  float v1 = lmH(vec2(wid, 3.1)), v2 = lmH(vec2(wid, 8.7));
  float foot = 9.0;
  float h = max(y - foot, 0.0);
  // Long-throw flood: rises off the foot to its aim point and dies away up the shaft.
  float pk = SM_PEAK * (0.8 + 0.4 * v1);
  float up = y < pk ? mix(0.35, 1.0, smoothstep(foot - 6.0, pk, y)) : exp(-(y - pk) / SM_REACH);
  // The beam leans across the slab and widens with height.
  float c0 = SM_BX + (v2 - 0.5) * 0.3 + (h / 100.0) * 0.25;
  float wd = 0.32 + h / 110.0;
  float across = mix(1.0, 0.25 + 1.1 * exp(-(a - c0) * (a - c0) / (wd * wd)), SM_ACROSS);
  // Scallops of the washers at the foot.
  float sc = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float cx = 0.18 + 0.32 * fi + (lmH(vec2(wid, fi)) - 0.5) * 0.12;
    float sw = 0.05 + h * 0.006;
    float dx = (a - cx) / sw;
    sc += exp(-dx * dx) * exp(-h / (14.0 + 8.0 * lmH(vec2(fi, wid)))) * smoothstep(-2.0, 5.0, y - foot) * (0.6 + 0.6 * lmH(vec2(wid + 3.0, fi)));
  }
  float legK = grand ? SM_GRANDK : (legE > 0.5 ? SM_LEGS : 1.0) * (0.85 + 0.3 * v2);
  float farK = 1.0 + SM_FAR * smoothstep(150.0, 600.0, dist);
  vec3 cool = smCool();
  float L = (SM_BEAM * up * across + SM_SCAL * sc * 0.5) * legK;
  // The south front keeps its wash up the shaft and turns warm low on the east leg.
  if (grand) {
    float gu = y < 55.0 ? mix(0.5, 1.15, smoothstep(8.0, 55.0, y)) : mix(1.15, 0.6, smoothstep(55.0, 160.0, y));
    L = SM_BEAM * SM_GRANDK * gu * mix(1.0, across, 0.8) * (legE > 0.5 ? mix(1.0, SM_LEGS, 0.4) : 1.0) + SM_SCAL * sc * 0.3;
  }
  vec3 C = cool * (L + SM_AMB * (0.7 + 0.3 * smoothstep(0.0, 60.0, y))) * farK;
  if (grand) {
    float t = SM_TAN * (legE > 0.5 ? 1.0 - smoothstep(45.0, 70.0, y) : (1.0 - smoothstep(15.0, 38.0, y)) * smoothstep(0.2, 0.8, a));
    C = mix(C, tpN1(vec3(1.0, 0.72, 0.6)) * tpLum(C) * 0.8, clamp(t, 0.0, 1.0));
  }
  // Warm bounce off the podium and spill out of the atrium.
  float link = smLink(seed);
  float bounce = exp(-h / 10.0) * (0.7 + 0.6 * lmN(vec2(a * 3.0 + wid * 5.0, 1.0)));
  float inner = exp(-(1.0 - a) * 15.0 / 3.0);
  float roof = link > 0.0 ? exp(-max(y - link, 0.0) / 8.0) * step(link - 2.0, y) : 0.0;
  float spill = inner * (1.0 - smoothstep(40.0, 68.0, y)) * (0.75 + 0.5 * lmN(vec2(y / 6.0, wid)));
  C += smWarmL() * (SM_WARM * bounce + SM_SPILL * (spill + 0.5 * roof * (0.3 + 0.7 * a))) * mix(1.0, farK, 0.5);
  // Shade where the leg meets the link roof, toward the slot and under the hull.
  float o = 1.0;
  if (link > 0.0) o *= mix(1.0, mix(0.55, 1.0, smoothstep(link, link + 14.0, y) + (1.0 - smoothstep(link - 6.0, link, y))), SM_OCC * smoothstep(0.1, 0.7, a));
  o *= mix(1.0, 0.7, SM_OCC * smoothstep(0.6, 1.0, a) * smoothstep(60.0, 90.0, y));
  o *= mix(1.0, 0.55, SM_OCC * smoothstep(150.0, 174.0, y));
  o *= mix(1.0, 0.6, SM_OCC * (1.0 - smoothstep(foot - 4.0, foot + 4.0, y)));
  return C * o;
}
`;

export const SIDE_MAT_CODE = /* glsl */`
    if (lit) {
      float farG = 1.0 + 0.15 * smoothstep(200.0, 700.0, dist);
      if (part <= 2 || part == 4 || part == 12) {
        float aa = part <= 2 ? a : 0.03;
        vec3 c = smWash(aa, y, wid, legE, seed, dist);
        // Precast panels one storey high.
        vec2 g = vec2((part <= 2 ? a * 15.0 : uv.x) / 7.5, y / 3.0), w = max(fw / vec2(7.5, 3.0), vec2(1e-3));
        float pres = 1.0 - smoothstep(0.15, 0.6, w.y);
        float r1 = lmH(vec2(floor(g.y), wid * 13.0)), r2 = lmH(floor(g) + wid * 7.0 + 3.3);
        float seamH = mbCov(g.y, 0.0, 0.014, w.y);
        float lip = mbCov(g.y, 0.06, 0.03, w.y);
        float fy2 = fract(g.y);
        float tilt = (1.0 + ((r1 - 0.5) * 0.16 + (r2 - 0.5) * 0.08) * pres * SM_RELIEF) * mix(1.0, 1.08 - 0.16 * fy2, pres * min(SM_RELIEF, 1.5));
        float grain = phOn() > 0.0 ? clamp(tpLum(phWall(vec2(a, phMir(y / 30.0)), vec2(fw.x / 15.0, 0.0), vec2(0.0, fw.y / 30.0))) / 0.51, 0.6, 1.4) : 1.0;
        float macro = lmN(vec2(a * 4.0 + wid * 9.0, y * 0.05));
        c *= tilt * mix(1.0, grain, SM_GRAIN) * (1.0 + (macro - 0.5) * 0.3 * SM_GRAIN);
        c *= (1.0 - SM_JOINT * seamH) * (1.0 + 0.35 * SM_JOINT * lip);
        c *= mix(0.8, 1.0, smoothstep(0.7, 3.0, lmU1.w - y)) * mix(1.0, ao, 0.6);
        // Crisp arris on the outer edge.
        if (part <= 2) c *= 1.0 + SM_RIM * (1.0 - smoothstep(0.0, 0.04 + fw.x / 15.0, a));
        if (part == 2) c *= n.z < 0.5 ? 0.7 : 1.0;
        if (part == 4) c *= 0.75;
        if (part == 12) c *= 0.8 * mix(1.0, key, 0.5);
        sgC = c;
      } else if (part == 13) {
        float gw = max(vLmInfo.z, 2.0), x = a * gw;
        sgC = smHall(vec2(x, y), vec3(-Vl.x, -Vl.y, max(Vl.z, 0.2)), gw, max(fw, vec2(0.02))) * farG;
      } else if (part == 7) {
        if (grand && y < 57.0) sgC = mix(smGold(0.5) * SM_RIB, smWhite(SM_CEILK * 0.8), smoothstep(SM_HEADY, SM_HEADY + 6.0, y)) * SM_AGAIN * farG;
      } else if (part == 8) {
        vec3 tb = mix(tpN1(vec3(0.08, 0.165, 0.51)), smCool(), SM_CALM);
        sgC = (grand ? tb * 0.42 * farG : mix(smWash(0.6, y, wid, 0.0, seed, dist), tb * 0.3, 0.4)) * key * ao * SM_TRUSS;
      } else if (part == 9) {
        sgC = tpN1(vec3(0.012, 0.028, 0.09)) * (grand ? 0.1 : 0.05) * farG;
      } else if (part == 11) {
        sgC *= SM_LAT;
      } else if (part == 14) {
        sgC *= SM_SOF;
      } else if (part == 3) {
        vec3 c = smWash(1.0, y, wid, legE, seed, dist) * mix(0.6, 0.3, a) * ao;
        c += smWarmL() * 0.12 * spillL * (0.3 + 0.7 * a) * (0.6 + 0.8 * mix(0.6, smoothstep(0.1, 0.9, fy), res));
        if (grand && y < 58.0) c = c * 0.6 + smGold(0.25 * (0.5 + 0.5 * a));
        sgC = c;
      }
    }
`;
