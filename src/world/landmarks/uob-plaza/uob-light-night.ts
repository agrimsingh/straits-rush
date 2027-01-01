// Night lighting of UOB Plaza, fitted to commons-204008707, commons-204006938, commons-204008691 (November 2026),
// commons-194956273 (June 2026) and commons-148494684 (May 2024).
// A pale gold wash stands on the ledges of the stepped tops only. The shafts below keep a dim grey grid and a
// measured share of lit offices, gathered on a few busy floors in short runs.
import { H1, H2, T2 } from './plan';
import { F1, F2, G1, G2, Q1, Q2 } from './uob-geo-plan';

const f = (v: number) => v.toFixed(3);

export const UN_PARS = /* glsl */`
const float UN_SHARE = 0.150; // share of lit offices on Plaza One
const float UN_SHARE2 = 0.180; // share of lit offices on Plaza Two
const float UN_BUSY = 0.340; // share of floors that carry most of the light
const float UN_BUSY2 = 0.340; // the same on Plaza Two
const float UN_QUIET = 0.100; // part of the light left on quiet floors
const float UN_RUN = 7.000; // longest run of lit offices
const float UN_RUN2 = 9.000; // the same on Plaza Two
const float UN_LOOSE = 0.120; // offices left dark inside a run
const float UN_WVAR = 0.350; // spread of brightness between rooms
const float UN_WARMW = 0.200; // share of warm rooms
const float UN_SLITS = 0.450; // share of rooms that show only their ceiling
const float UN_SHRINK = 0.120; // inset of the lit part of an opening
const float UN_GLOW = 1.550; // brightness of lit offices
const float UN_UPPER = 0.600; // gain on the lit share in the stepped tops
const float UN_HIDE = 0.800; // offices lost in the wash
const float UN_TALL = 0.500; // gain on the lit share of the double-height row
const float UN_SEED = 11.000; // arrangement of lit offices
const float UN_AMB = 0.092; // city light on the granite
const float UN_AMB2 = 0.850; // gain on that light on Plaza Two
const float UN_FORM = 0.400; // separation of facets
const float UN_KEYX = 0.900; // direction of the city light
const float UN_KEYZ = -0.300; // direction of the city light
const float UN_GLASSA = 0.300; // city light in unlit openings
const float UN_STRIP = 0.350; // city light on the glazed chamfers
const float UN_STRIPW = 0.400; // lit offices in the glazed chamfers
const float UN_KEEP = 0.300; // share of scene light kept above the base
const float UN_FILT = 0.900; // filter width of the grid
const float UN_FLOOD = 1.900; // overall gain on the wash
const float UN_KNEE = 2.800; // where the wash rolls off
const float UN_GOLDG = 0.730; // green in the wash
const float UN_GOLDB = 0.300; // blue in the wash
const float UN_HOTG = 0.850; // green near the fittings
const float UN_HOTB = 0.300; // blue near the fittings
const float UN_PALE2 = 0.200; // paler wash on Plaza Two
const float UN_WID = 1.300; // width of each beam
const float UN_EVEN = 0.350; // evenness across a face
const float UN_EVEN2 = 0.500; // evenness on the fully lit tiers
const float UN_FITV = 0.300; // variation between fittings
const float UN_FOLD = 0.250; // shade in inside corners
const float UN_T1D = 1.200; // first tier, diagonal faces
const float UN_T1A = 0.650; // first tier, axis faces
const float UN_T1R = 19.000; // first tier, reach in metres
const float UN_T1AT = 0.600; // first tier, fitting position from corner to tip
const float UN_T2D = 0.500; // second tier, diagonal faces
const float UN_T2A = 1.600; // second tier, axis faces
const float UN_T2R = 25.000; // second tier, reach in metres
const float UN_T3D = 0.800; // third tier, diagonal faces
const float UN_T3A = 0.200; // third tier, axis faces
const float UN_T3R = 10.000; // third tier, reach in metres
const float UN_CARRY = 0.400; // light carried from the second tier to the third
const float UN_P1D = 0.900; // Plaza Two first tier, diagonal faces
const float UN_P1A = 0.800; // Plaza Two first tier, axis faces
const float UN_P2D = 0.800; // Plaza Two second tier, diagonal faces
const float UN_P2A = 0.700; // Plaza Two second tier, axis faces
const float UN_PR = 18.000; // Plaza Two reach in metres
const float UN_SPILL = 0.030; // wash returned by openings
const float UN_LIPW = 0.250; // wash on the head of openings
const float UN_SHADE = 0.200; // shadow over each opening
const float UN_LIP = 0.350; // light caught by parapets
const float UN_PIER = 0.060; // wash on the crown piers
const float UN_ARCH = 1.100; // glow inside the crown arches
const float UN_RAKE = 0.350; // glow on the raked glazing
const float UN_BAND = 1.300; // glow in the band under the rim
const float UN_SHELL = 0.060; // wash on the shell over the arches
const float UN_WFILT = 0.700; // filter width of lit offices
const float UN_HOT = 0.700; // extra light at the foot of a beam
const float UN_AMBW = 0.500; // warmth of the city light
const float UN_SIDE = 0.200; // difference in wash between sides
const float UN_DUSK = 0.500; // warmth where the wash fades
const float UN_FILTU = 0.600; // filter width in the stepped tops
const float UN_GROWU = 1.150; // growth of openings in the stepped tops
const float UN_ALT = 0.300; // difference between the two halves at a corner
const float UN_CPALE = 0.400; // paler light in the crown
const float UN_CAMB = 0.500; // city light on the crown
const float UN_GLOWU = 0.600; // gain on lit offices in the stepped tops
const float UN_UNEVEN = 0.250; // unevenness of the city light
const float UN_MINRUN = 3.000; // usual shortest run
const float UN_LOGO = 2.000; // gain on the red emblem
vec3 unC = vec3(0.0); // authored night radiance, in display units
float unW = 0.0;      // 1 where this shading applies
float unKeep = 1.0;   // share of the scene's own light kept

float unL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// One uplight. h metres above the fitting, x metres off its axis.
float unBeam(float h, float x, float reach, float w0, float w1, float even) {
  h = max(h, 0.0);
  float t = h / reach;
  float w = mix(w0, w1, sqrt(min(t, 1.5) / 1.5));
  float across = exp(-(x * x) / (w * w));
  float fall = exp(-t * 1.6) * (0.8 + UN_HOT * exp(-t * 5.0));
  return fall * mix(even, 1.0, across);
}
float unRoll(float e) { float k = UN_KNEE; return e < k ? e : k + (e - k) / (1.0 + (e - k) / k); }
// Pale gold, a little whiter where the fittings are close.
vec3 unGold(float e, float pale) {
  vec3 c = mix(vec3(1.0, UN_GOLDG, UN_GOLDB), vec3(1.0, UN_HOTG, UN_HOTB), smoothstep(0.6, 2.4, e));
  c = mix(c * vec3(1.0, 1.0 - 0.12 * UN_DUSK, 1.0 - 0.1 * UN_DUSK), c, smoothstep(0.1, 1.0, e));
  return mix(c, vec3(unL(c)) * vec3(1.04, 1.0, 0.94), pale);
}
// Light of the city on the granite, stronger on one side so facets separate.
vec3 unAmb(vec2 n) {
  float k = 1.0 + UN_FORM * dot(n, normalize(vec2(UN_KEYX, UN_KEYZ)));
  return vec3(1.0, 0.97 - 0.05 * UN_AMBW, 0.94 - 0.15 * UN_AMBW) * UN_AMB * max(k, 0.2);
}

// Position on a tier of the stepped top.
// s: metres from the inside corner. len: length of the half face. diag: 1 on diagonal faces. fid: face index.
struct UnF { float tier; float diag; float s; float len; float foot; float fid; float two; vec2 n; float alt; };
UnF unFace(vec2 r, vec2 n, float y, float two) {
  UnF F; F.two = two; F.n = n; F.alt = (abs(r.x) > abs(r.y)) == (r.x * r.y > 0.0) ? 1.0 : -1.0; F.tier = 0.0; F.diag = 0.0; F.s = 0.0; F.len = 1.0; F.foot = 0.0;
  vec2 q = abs(r);
  float b = min(q.x, q.y);
  F.fid = floor(atan(n.y, n.x) * 1.2732 + 8.5) + (r.x > 0.0 ? 20.0 : 0.0) + (r.y > 0.0 ? 40.0 : 0.0);
  float S = 1.0, D = 1.0;
  if (two < 0.5) {
    if (y < ${f(G1.bay - 0.01)}) return F;
    if (y < ${f(G1.s1)}) { S = ${f(Q1.s1)}; D = ${f(Q1.d1)}; F.tier = 1.0; F.foot = ${f(G1.bay)}; }
    else if (y < ${f(G1.d1)}) { S = ${f(Q1.s2)}; D = ${f(Q1.d1)}; F.tier = 2.0; F.foot = ${f(G1.s1)}; }
    else { S = ${f(Q1.s2)}; D = ${f(Q1.d3)}; F.tier = y < ${f(G1.s2)} ? 3.0 : 4.0; F.foot = ${f(G1.d1)}; }
  } else {
    if (y < ${f(G2.oct - 0.01)}) return F;
    S = ${f(Q2.s3)};
    if (y < ${f(G2.d)}) { D = ${f(Q2.d2)}; F.tier = 1.0; F.foot = ${f(G2.oct)}; }
    else { D = ${f(Q2.d4)}; F.tier = 2.0; F.foot = ${f(G2.d)}; }
  }
  float c = D - S;
  if (max(abs(n.x), abs(n.y)) > 0.97) { F.s = b - c; F.len = S - c; }
  else { F.diag = 1.0; F.s = (c - b) * 1.4142; F.len = c * 1.4142; }
  F.s = clamp(F.s, 0.0, F.len);
  return F;
}

// Wash on the stepped tops. Fittings stand where a ledge exists: on the bay roofs before the diagonal faces of the
// first tier, before the axis faces of the second and before the diagonal faces of the third.
float unWash(UnF F, float y) {
  if (F.tier < 0.5) return 0.0;
  float h = y - F.foot, u = F.s / F.len;
  bool dg = F.diag > 0.5;
  float fit = 1.0 + UN_FITV * (lmH(vec2(F.fid, F.tier * 3.0 + F.two * 17.0)) - 0.5) * 2.0;
  fit *= 1.0 + UN_SIDE * dot(F.n, normalize(vec2(UN_KEYX, UN_KEYZ)));
  float k, reach, at, even;
  if (F.two < 0.5) {
    if (F.tier < 1.5) { k = dg ? UN_T1D : UN_T1A; reach = UN_T1R; at = dg ? UN_T1AT : 0.1; even = dg ? UN_EVEN : 0.25; }
    else if (F.tier < 2.5) { k = dg ? UN_T2D : UN_T2A; reach = UN_T2R; at = dg ? 0.3 : 0.6; even = UN_EVEN2; }
    else { k = dg ? UN_T3D : UN_T3A; reach = UN_T3R; at = dg ? 0.4 : 0.3; even = UN_EVEN; }
  } else {
    if (F.tier < 1.5) { k = dg ? UN_P1D : UN_P1A; reach = UN_PR; at = 0.45; even = UN_EVEN2; }
    else { k = dg ? UN_P2D : UN_P2A; reach = UN_PR * 0.8; at = 0.45; even = UN_EVEN2; }
  }
  float x = (u - at) * F.len;
  float e = k * fit * unBeam(h, x, reach, 0.45 * F.len * UN_WID, 1.1 * F.len * UN_WID, even);
  // light carried on from the tier below
  if (F.two < 0.5 && F.tier > 2.5 && !dg) e += UN_T2A * UN_CARRY * exp(-(y - ${f(G1.s1)}) / UN_T2R * 1.6);
  // the two halves that meet at a corner take different light
  e *= 1.0 + UN_ALT * F.alt * (F.tier > 1.5 ? 1.0 : 0.5);
  e *= 1.0 - UN_FOLD * exp(-F.s / 1.5);
  return unRoll(e * UN_FLOOD);
}

// Radiance of one office. c: (column around the tower, floor). Most light sits on a few busy floors in short runs.
// Each block of floors and each stretch of a floor gets its quota, so every side shows close to the share S.
vec3 unRoom(vec2 c, float S, float seed, float busy, float runMax, out float slit) {
  slit = 1.0;
  // floors: rank within a block of six
  float blk = floor(c.y / 6.0), inb = c.y - blk * 6.0;
  float ph = floor(lmH(vec2(blk, seed)) * 6.0);
  float stp = lmH(vec2(blk, seed + 4.0)) < 0.5 ? 5.0 : 1.0;
  float rank = (mod(inb * stp + ph, 6.0) + lmH(vec2(c.y * 1.37, seed + 2.0))) / 6.0;
  float B = clamp(busy, S * (1.0 - UN_QUIET) / 0.8, 0.95);
  float p = rank < B ? S * (1.0 - UN_QUIET) / B * (0.7 + 0.6 * lmH(vec2(c.y * 0.71 + 9.0, seed + 3.0))) : S * UN_QUIET / (1.0 - B);
  // stretches of twelve bays, each holding one run placed at random
  float seg = 12.0;
  float x = c.x + floor(lmH(vec2(c.y, seed + 1.0)) * seg);
  float si = floor(x / seg), sx = x - si * seg;
  vec2 rid = vec2(si, c.y) + seed * 13.0;
  vec2 wid = c + seed * 29.0;
  float want = p * seg / (1.0 - UN_LOOSE);
  // short quotas gather into fewer, longer runs
  float grp = max(1.0, UN_MINRUN / max(want, 0.05));
  float len = lmH(rid + 7.9) * grp < 1.0 ? floor(want * grp + lmH(rid + 0.31)) : 0.0;
  len = min(len, seg - 1.0);
  float on = 0.0;
  if (len > 0.0) {
    float l1 = min(len, runMax);
    float st = floor(lmH(rid + 2.7) * (seg - l1 + 1.0));
    float d = mod(sx - st + seg, seg);
    on = d < l1 ? 1.0 : 0.0;
    // what the first run cannot hold goes to a second run in the gap
    float l2 = len - l1;
    if (l2 > 0.0 && d >= l1 + 1.0 && d < l1 + 1.0 + l2) { on = 1.0; rid += 0.5; }
  }
  if (on < 0.5 || lmH(wid + 5.7) < UN_LOOSE) return vec3(0.0);
  float br = mix(1.0 - UN_WVAR, 1.0 + UN_WVAR, lmH(rid + 3.3)) * (0.8 + 0.4 * lmH(wid + 1.1));
  float tone = lmH(rid + 8.8);
  vec3 col3 = tone < UN_WARMW ? vec3(1.0, 0.82, 0.6) : mix(vec3(1.0, 0.98, 0.95), vec3(0.84, 0.94, 1.1), tone);
  float sl = lmH(rid + 6.1);
  slit = sl < UN_SLITS ? 0.45 + 0.25 * lmH(wid + 4.2) : 1.0;
  return col3 * br;
}
`;

export const UN_POST = /* glsl */`
if (uLmNight > 0.0 && gFam > 10.5 && abs(gFam - 15.0) > 0.5) {
  unW = 1.0;
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  float y = vLmWorld.y - 4.0;
  float two = lp.x > 60.0 ? 1.0 : 0.0;
  vec2 r = lp - two * vec2(${f(T2[0])}, ${f(T2[1])});
  bool strip = abs(gFam - 18.0) < 0.5, drum = abs(gFam - 19.0) < 0.5, pier = gFam > 15.5 && gFam < 17.5;
  bool jamb = lmU0.y > 0.5, deep = lmU0.x > 1.5;
  float fh = two < 0.5 ? ${f(F1)} : ${f(F2)};
  float deck = two < 0.5 ? ${f(G1.deck)} : ${f(G2.s)}, top = two < 0.5 ? ${f(H1)} : ${f(H2)};
  float pale = two * UN_PALE2;
  vec3 amb = unAmb(n) * mix(1.0, UN_AMB2, two);
  float ao = mix(1.0, clamp(vLmColor.a, 0.3, 1.0), 0.7);
  vec3 c = vec3(0.0);
  unKeep = mix(1.0, UN_KEEP, smoothstep(14.0, 34.0, y));

  if (drum) {
    // crown loggia: the core glows behind the arch, the band under the rim is bright
    float h = y - deck, H = top - deck, rad = length(r);
    float inner = two < 0.5 ? 11.0 : 9.2;
    float ang = atan(r.y, r.x);
    float vary = 0.8 + 0.4 * lmN(vec2(ang * 6.0, 3.0 + two));
    float e;
    if (h > H * 0.55) e = UN_BAND;
    else if (rad < inner + 0.6) e = UN_ARCH * (0.5 + 0.8 * smoothstep(0.0, H * 0.45, h));
    else e = UN_ARCH * UN_RAKE * (0.6 + 0.6 * exp(-h / 3.0));
    float mu = 1.0 - 0.35 * fCov(ang * rad / 1.5, -0.06, 0.06, fw.x / 1.5);
    c = unGold(e, pale + UN_CPALE) * e * vary * mu + amb * 0.3;
  } else if (pier) {
    float h = y - deck, H = top - deck;
    vec2 rh = normalize(r + 1e-4);
    float e;
    if (lmWorldN.y < -0.5) e = UN_ARCH * 1.1;
    else if (dot(rh, n) < 0.75) e = UN_ARCH * (0.35 + 0.8 * exp(-h / (H * 0.4)));
    else if (two > 0.5 && length(r) < 12.6) e = UN_SHELL * (h > H * 0.75 ? 0.6 : 1.2);
    else {
      vec2 q = abs(r); float across = clamp(min(q.x, q.y) / (two < 0.5 ? 6.1 : 3.6), 0.0, 1.0);
      e = UN_PIER * (0.55 + 0.9 * exp(-h / (H * 0.35))) * mix(0.85, 1.2, across) * (1.0 + 0.3 * dot(n, normalize(vec2(UN_KEYX, UN_KEYZ))));
    }
    c = unGold(e, pale + UN_CPALE) * e + amb * UN_CAMB;
  } else if (fill.y < 0.1) {
    // parapets and plain bands
    UnF F = unFace(r, n, y + 0.6, two);
    float e = 0.0;
    if (F.tier > 0.5) e = UN_LIP * (0.3 + 0.5 * unWash(F, F.foot + 2.0));
    else if (y > 100.0) e = UN_LIP * 0.25;
    if (abs(lmWorldN.y) > 0.6) e *= 0.3;
    c = unGold(e, pale) * e + amb * ao;
  } else {
    UnF F = unFace(r, n, y, two);
    float e = unWash(F, y);
    vec3 fl = unGold(e, pale) * e;
    vec2 fw2 = fw / 0.75 * mix(UN_FILT, UN_FILTU, step(0.5, F.tier));
    vec2 w2 = fw2 / cell;
    float res = 1.0 - smoothstep(0.25, 0.7, max(w2.x, w2.y));
    float S = (two < 0.5 ? UN_SHARE : UN_SHARE2) * uLmOccupancy;
    float busy = two < 0.5 ? UN_BUSY : UN_BUSY2, runMax = two < 0.5 ? UN_RUN : UN_RUN2;
    float seed = 3.0 + two * 7.0 + UN_SEED;
    float inWash = 1.0 - UN_HIDE * smoothstep(0.08, 0.5, e);
    if (F.tier > 0.5) S *= UN_UPPER;
    // perimeter of the tower in bays, so runs of offices cross facets
    float N = two < 0.5 ? 60.0 : 48.0;
    vec2 tg = vec2(n.y, -n.x);
    float dir = sign(dot(tg, vec2(-r.y, r.x)) + 1e-5);

    if (strip) {
      float gy2 = y / fh;
      float row = floor(gy2);
      float colI = floor((atan(r.y, r.x) / 6.2832 + 0.5) * N);
      float slit;
      vec3 rm = unRoom(vec2(colI, row), S, seed, busy, runMax, slit);
      float open = fCov(gy2, 0.75 - 0.4 * slit, 0.75, fw2.y / fh) * fCov(g.x, 0.2, 0.8, w2.x);
      c = amb * UN_STRIP + rm * open * UN_GLOW * UN_STRIPW;
    } else {
      bool tall = cell.y > 6.0;
      vec2 gr = fill * (mix(1.0, UN_GROWU, step(0.5, F.tier)) - 1.0) * 0.5;
      float cv = fCov(g.x, lo.x - gr.x, lo.x + fill.x + gr.x, w2.x) * fCov(g.y, lo.y - gr.y, lo.y + fill.y + gr.y, w2.y) * mask;
      if (deep) cv = 1.0;
      // the uplight catches the head of each opening and leaves a short shadow over the sill
      float lip = mix(0.12, 1.0 - smoothstep(0.0, 0.3, 1.0 - pf.y), res);
      float over = fract(g.y - (lo.y + fill.y)) * cell.y;
      float shade = mix(0.93, 1.0 - UN_SHADE * exp(-over / 0.7) * gx, res);
      // broad unevenness of the city light over the shaft
      amb *= 1.0 + UN_UNEVEN * (lmN(vec2(atan(r.y, r.x) * 2.5, y / 45.0) + two * 9.0) - 0.5) * 2.0;
      vec3 stone = (fl * shade + amb * ao);
      vec3 glass = fl * (UN_SPILL + UN_LIPW * lip) + amb * UN_GLASSA * (0.8 + 0.4 * mix(0.5, r1, res));
      if (jamb) { stone *= 0.6; cv = 0.0; }

      // lit offices, filtered over the four nearest cells
      vec3 win = vec3(0.0);
      float far = smoothstep(0.8, 1.6, max(w2.x, w2.y));
      vec2 wl = max(w2 * UN_WFILT, vec2(0.02));
      float y0r = floor((y - f.y * cell.y) / fh + 0.5);
      vec2 cc = r + tg * ((0.5 - f.x) * cell.x);
      float col0 = floor((atan(cc.y, cc.x) / 6.2832 + 0.5) * N);
      if (far < 1.0 && mask > 0.0) {
        vec2 b0 = floor(g - 0.5);
        for (int i = 0; i < 4; i++) {
          vec2 o = b0 + vec2(float(i & 1), float(i >> 1));
          vec2 d = o - id;
          float slit;
          vec3 rm = unRoom(vec2(mod(col0 + d.x * dir, N), y0r + d.y * (tall ? 2.0 : 1.0)), S * (tall ? UN_TALL : 1.0), seed, busy, runMax, slit);
          if (rm.r <= 0.0) continue;
          float sh = UN_SHRINK * 0.5;
          float hgt2 = fill.y * slit * (tall ? 0.5 : 1.0);
          float top2 = lo.y + fill.y - (tall ? fill.y * 0.45 : 0.0);
          vec2 a0 = o + vec2(lo.x + fill.x * sh, top2 - hgt2), a1 = o + vec2(lo.x + fill.x * (1.0 - sh), top2);
          vec2 ov = clamp(min(a1, g + wl * 0.5) - max(a0, g - wl * 0.5), vec2(0.0), wl) / wl;
          float k = ov.x * ov.y;
          // ceilings read brighter than the floor of the room
          k *= mix(1.0, 0.8 + 0.4 * clamp((g.y - a0.y) / hgt2, 0.0, 1.0), res);
          win += rm * k * mix(1.0, 1.0 / max(slit, 0.5), 0.6);
        }
      }
      vec3 mean = vec3(0.95, 0.96, 0.98) * S * fill.x * fill.y * (1.0 - UN_SHRINK) * (1.0 - 0.15 * UN_SLITS) * mask;
      win = mix(win, mean, far) * UN_GLOW * (F.tier > 0.5 ? UN_GLOWU : 1.0) * inWash;
      c = mix(stone, glass, cv) + win;
    }
  }
  unC = c;
  totalEmissiveRadiance = vec3(0.0);
  gAmb = vec3(0.0);
}
`;

export const UN_REST = /* glsl */`
if (uLmNight > 0.0 && hgt > 140.0 && kind < 0.5) {
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  float two = lp.x > 60.0 ? 1.0 : 0.0;
  vec2 r = lp - two * vec2(${f(T2[0])}, ${f(T2[1])});
  float deck = two < 0.5 ? ${f(G1.deck)} : ${f(G2.s)}, top = two < 0.5 ? ${f(H1)} : ${f(H2)};
  if (t5.w < 0.0 && two < 0.5 && hgt > deck) {
    // shell over the arches of Plaza One
    float t = (hgt - deck) / (top - deck);
    float e = UN_SHELL * (t < 0.62 ? 1.3 : t < 0.9 ? 0.6 : 0.2);
    unC = unGold(e, UN_CPALE) * e + unAmb(n) * UN_CAMB * (lmWorldN.y > 0.5 ? 0.6 : 1.0);
    unW = 1.0; unKeep = UN_KEEP;
    totalEmissiveRadiance = vec3(0.0);
  } else if (t3.r > 0.5 && t3.g < 0.1 && hgt > deck) {
    totalEmissiveRadiance *= vec3(1.0, 0.8, 1.6) * UN_LOGO;
  }
}
`;

export const UN_LIT = /* glsl */`
if (unW > 0.0) {
  float k = mix(1.0, unKeep, uLmNight);
  reflectedLight.directDiffuse *= k; reflectedLight.indirectDiffuse *= k;
  reflectedLight.directSpecular *= k; reflectedLight.indirectSpecular *= k;
  totalEmissiveRadiance += unC * uLmNight * uLmGlow * lmDisplay() * lmCalmGain();
}
`;
