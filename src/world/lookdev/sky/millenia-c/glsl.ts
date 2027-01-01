import { FRAG_PARS as CITY_PARS } from '../../../buildings/render/glsl';
import { CELLS_H, CELLS_W, K, MILLENIA, OPEN } from './fit';

/** The city shader's filter and reflection helpers, so this glass sits with its neighbours. */
function borrow(from: string, last: string) {
  const a = CITY_PARS.indexOf(from), l = CITY_PARS.indexOf(last, a), b = CITY_PARS.indexOf('}\n', l);
  if (a < 0 || l < 0 || b < 0) throw new Error(`millenia-c shader: '${from}' not found`);
  return CITY_PARS.slice(a, b + 2);
}
const f = (n: number) => n.toFixed(4);
const v4 = (r: number[]) => `vec4(${r.map(f).join(', ')})`;
const open = (k: number, o: { r: number[]; depth: number }) => `if (k == ${k}) { O = ${v4(o.r)}; D = ${f(o.depth)}; }`;

export const VERT_PARS = /* glsl */ `
attribute vec2 mUv; attribute vec4 mKind; attribute vec4 mCol; attribute vec4 mLit;
varying vec2 vMUv; varying vec4 vMCol; varying vec4 vMLit; varying vec3 vMW; varying vec3 vMN; flat varying vec4 vMK;
`;
export const VERT_MAIN = /* glsl */ `
vMUv = mUv; vMCol = mCol; vMLit = mLit; vMK = mKind;
vMW = (modelMatrix * vec4(transformed, 1.0)).xyz; vMN = normalize(mat3(modelMatrix) * objectNormal);
`;

export const FRAG_PARS = /* glsl */ `
uniform sampler2D mCells; uniform sampler2D mNoise; uniform mediump sampler2DArray mRooms; uniform mediump sampler2DArray mAlb;
uniform vec4 bEnv; uniform vec3 bSun;
uniform vec4 mL0; // wash, window, crown, lamp
uniform vec4 mL1; // 1/exposure, day gain, glass gain, relief
uniform vec4 mL2; // accent, room back, centennial wash, distant grid
uniform vec4 mL3; // strength of the night fit
uniform vec4 mRoom; uniform vec4 mRoomAvg; uniform vec4 mScan;
varying vec2 vMUv; varying vec4 vMCol; varying vec4 vMLit; varying vec3 vMW; varying vec3 vMN; flat varying vec4 vMK;
${borrow('float bH(', 'vec3 bLightCol(')}
${borrow('vec3 bEnvAt(', 'vec4 bTowers(')}
float mGlass = 0.0; vec3 mF0 = vec3(0.04); vec2 mTilt = vec2(0.0); float mSun = 1.0; float mDeep = 1.0;

const vec2 MCELL = vec2(${f(CELLS_W)}, ${f(CELLS_H)});
vec2 mCellAt(vec2 id, float off) {
  float span = off > 63.5 ? 32.0 : 16.0;
  return vec2(off + mod(id.x, span), clamp(id.y, 0.0, ${f(CELLS_H - 1)}));
}
vec4 mCell(vec2 id, float off) { return texelFetch(mCells, ivec2(mCellAt(id, off)), 0); }
// Box-filtered coverage that stays crisp while a cell spans a few pixels.
float mPer(float x, float a, float b, float w) {
  float h = 0.5 * (b - a), d = abs(fract(x - a - h + 0.5) - 0.5);
  float v = clamp((min(d + w, h) - max(d - w, -h)) / (2.0 * w), 0.0, 1.0);
  return mix(v, b - a, smoothstep(0.3, 0.6, w));
}
vec3 mLamp(float warm) { return mix(mix(vec3(1.04, 0.97, 0.86), vec3(1.04, 0.98, 0.9), mL3.x), mix(vec3(1.28, 0.92, 0.52), vec3(1.25, 0.95, 0.6), mL3.x), smoothstep(0.1, 1.0, warm)); }
// Offices come on through dusk, a floor at a time.
float mDusk(vec2 id, float off) { return smoothstep(0.0, 0.12, (bEnv.x - 0.55) / 0.4 - 0.35 - bH(vec2(id.y, off + 7.0)) * 0.53); }
// Copper lamps under Centennial's sunshades, in short runs and densest above mid-height.
float mCopperDens(float y) { return 0.12 + 0.42 * smoothstep(0.0, 24.0, y); }
float mCopperK() { return mix(0.6, 1.0, mL3.x) * smoothstep(0.6, 1.0, bEnv.x); }
float mCopper(vec2 id, float off) {
  float grp = floor((id.x + floor(bH(vec2(id.y, off)) * 3.0)) / 3.0);
  float r = bH(vec2(grp + off * 3.0, id.y + 11.0)) * 0.65 + bH(id + vec2(off, 5.0)) * 0.35;
  r = clamp((r - 0.5) * 1.7 + 0.5, 0.0, 1.0);
  return step(r, mCopperDens(id.y)) * (0.55 + 0.45 * bH(id + 3.0)) * mCopperK();
}
const vec3 mCopperC = vec3(1.3, 0.66, 0.4);

// Interior mapping of one office room behind an opening of \`size\` metres.
vec3 mRoomAt(vec2 pm, vec2 size, vec3 rd, float seed, float pw) {
  float rh = max(size.y, 3.0), rw = max(size.x, rh * mRoom.z), sub = 0.0;
  if (size.x > rh * mRoom.z * 1.6) { rw = size.x / max(1.0, floor(size.x / (rh * mRoom.z) + 0.5)); sub = floor(pm.x / rw); pm.x -= sub * rw; }
  else pm.x += (rw - size.x) * (0.2 + 0.6 * fract(seed * 7.3));
  pm.y += (rh - size.y) * 0.7;
  vec3 R = vec3(rw, rh, 6.0), p = vec3(clamp(pm, vec2(0.01), R.xy - 0.01), 0.0);
  vec3 inv = 1.0 / (rd + vec3(equal(rd, vec3(0.0))) * 1e-4 + 1e-5);
  vec3 tw = max(-p * inv, (R - p) * inv);
  vec3 h = clamp((p + rd * min(min(tw.x, tw.y), tw.z)) / R, 0.0, 1.0);
  vec2 iuv = 0.5 + (h.xy - 0.5) / (1.0 + mL2.y * h.z);
  float pick = fract(seed + sub * 0.37);
  if (fract(pick * 13.7) > 0.5) iuv.x = 1.0 - iuv.x;
  vec2 gd = vec2(pw / rw, 0.0);
  return textureGrad(mRooms, vec3(iuv, mRoom.x + min(mRoom.y - 1.0, floor(pick * mRoom.y))), gd, gd.yx).rgb * mRoomAvg.a;
}
`;

export const FRAG_MAIN = /* glsl */ `
{
  int k = int(vMK.x + 0.5);
  vec3 N = normalize(vMN), toE = cameraPosition - vMW; float dist = length(toE); vec3 V = toE / max(dist, 1e-3);
  vec3 T = abs(N.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N.z, 0.0, -N.x)), B = cross(N, T);
  vec2 uv = vMUv, dx = dFdx(uv), dy = dFdy(uv);
  vec3 dpx = dFdx(vMW), dpy = dFdy(vMW);
  float night = bEnv.x, on = smoothstep(0.1, 0.5, night), es = mL1.x;
  bool cells = (k >= 1 && k <= 4) || (k >= 6 && k <= 9) || k == ${K.pane} || k == ${K.centPane};
  vec2 cs = cells ? max(vMK.yz, vec2(0.1)) : k == ${K.hoodSolid} && vMLit.a > 0.5 ? vec2(2.8, 4.0) : vec2(1.0);
  vec2 um = uv * cs, gx = dx * cs, gy = dy * cs;
  float pw = max(length(gx), length(gy)) + 1e-4;
  vec2 fw = abs(dx) + abs(dy) + 1e-5;
  bool horiz = abs(N.y) > 0.7;
  vec2 wp = horiz ? vMW.xz : vec2(dot(vMW, T), vMW.y);
  vec2 wx = horiz ? dpx.xz : vec2(dot(dpx, T), dpx.y), wy = horiz ? dpy.xz : vec2(dot(dpy, T), dpy.y);
  vec4 n1 = textureGrad(mNoise, wp / 41.0, wx / 41.0, wy / 41.0), n2 = textureGrad(mNoise, wp / 7.0, wx / 7.0, wy / 7.0);

  vec3 alb = vMCol.rgb; float rough = 0.72, ao = vMCol.a, metal = 0.0; vec3 nrm = N; vec3 emit = vec3(0.0);
  bool cent = k == ${K.hood} || k == ${K.screen} || k == ${K.hoodSolid} || k == ${K.centPane} || ((k == ${K.slot} || k == ${K.plain}) && vMLit.a > 0.5);
  float washK = cent ? mL2.z : mL0.x;

  // Cladding: scanned stone grain, panel joints and weathering.
  if (k != ${K.crown}) {
    float sc = 1.0 / mScan.w;
    if (pw < 0.3) {
      vec3 a = textureGrad(mAlb, vec3(wp * sc, mScan.z), wx * sc, wy * sc).rgb;
      alb *= mix(clamp(bLum(a) / mScan.x, 0.6, 1.5), 1.0, 0.4 + 0.6 * smoothstep(0.12, 0.3, pw));
    }
    alb *= 0.92 + 0.16 * n1.r;
    if (k == ${K.plain} || k == ${K.grid} || k == ${K.wide} || k == ${K.ribbon}) {
      vec2 tile = vec2(1.25, 0.7), tq = wp / tile;
      float res = bRes(pw / 0.7 * 2.0);
      float joint = max(bBar(tq.x, 0.012, bFW(pw / tile.x)), bBar(tq.y, 0.02, bFW(pw / tile.y)));
      alb *= (1.0 + (bH(floor(tq)) - 0.5) * 0.09 * res) * (1.0 - 0.18 * joint * res);
      alb *= 1.0 - 0.1 * smoothstep(0.55, 0.9, n1.g);
    }
    if (k == ${K.metal} || k == ${K.hoodSolid} || k == ${K.corner} || k == ${K.hood} || k == ${K.screen}) rough = 0.45 + 0.15 * n2.a;
  }
  vec3 wall = alb;
  // Each face catches a different share of the surrounding city light.
  float fit = mL3.x, late = smoothstep(0.5, 1.0, night);
  float faceK = mix(0.68, 0.8, fit) + mix(0.5, 0.3, fit) * max(dot(N.xz, normalize(vec2(-0.75, 0.65))), 0.0) + 0.15 * max(N.y, 0.0);
  vec3 wash = vMLit.rgb * washK * (0.8 + 0.4 * n1.b) * faceK;
  // Warm uplight from the street fades with height; spill from the crown lights the top floors.
  float up = exp(-max(vMW.y - 17.0, 0.0) / 55.0);
  float scallop = 0.8 + 0.4 * (0.5 + 0.5 * cos(wp.x / 10.0 * 6.2832));
  wash *= mix(0.85, 0.95, fit) + mix(0.3, 0.15, fit) * smoothstep(130.0, 185.0, vMW.y) * (cent ? 0.0 : 1.0);
  wash += vMLit.rgb * washK * faceK * mix(vec3(1.0, 0.72, 0.45), vec3(1.0, 0.78, 0.55), fit) * up * scallop * (cent ? 0.3 : mix(0.75, 0.55, fit));
  // Across the bay the stone stays readable against the sky.
  float farW = smoothstep(600.0, 1100.0, dist) * fit;
  wash *= cent ? vec3(mix(1.0, 2.6, smoothstep(400.0, 900.0, dist) * fit)) : mix(vec3(1.0), vec3(1.45, 1.35, 1.2), farW);
  // At dusk the sky still lights the stone.
  wash *= mix(1.0, 0.35 + 0.65 * late, fit);

  if (k == ${K.crown}) {
    float Hc = vMK.y, tier = Hc / ${f(MILLENIA.crownBands + 0.6)};
    float ty = uv.y / tier, ti = floor(ty), tf = fract(ty);
    float band = bPer(ty, 0.0, 0.12, bFW(pw / tier));
    float rib = bBar(uv.x / 1.5, 0.06, bFW(pw / 1.5));
    float post = bBar(uv.x / 6.0, 0.025, bFW(pw / 6.0));
    float slat = bPer(uv.y / 1.25, 0.0, 0.22, bFW(pw / 1.25));
    float panel = bH(vec2(floor(uv.x / 1.5), ti + vMLit.a * 7.0));
    float res = bRes(pw / 1.5);
    // Diagonal bracing behind the mesh.
    vec2 bq = vec2(uv.x / 6.0, ty);
    float brace = bLine((fract(bq.x) - bq.y) * 4.0, 0.18, pw) + bLine((1.0 - fract(bq.x) - bq.y) * 4.0, 0.18, pw);
    brace = min(brace, 1.0) * bRes(pw / 3.0);
    float tone = 0.9 + 0.2 * mix(0.5, panel, res) + 0.12 * (n1.r - 0.5);
    alb = wall * tone * (1.0 - 0.3 * slat) * (1.0 - 0.12 * brace) * (1.0 - 0.4 * bPer(ty, 0.8, 1.0, bFW(pw / tier)));
    alb = mix(alb, wall * 1.6, max(band, rib * 0.7));
    alb *= 1.0 - 0.4 * post;
    rough = 0.6; metal = 0.0; mSun = 0.85;
    ao *= 1.0 - 0.3 * bPer(ty, 0.9, 1.0, bFW(pw / tier)) * mL1.w;
    nrm = normalize(N + B * (slat - 0.22) * 0.5 * mL1.w + T * (rib - 0.12) * 0.3);
    // Floodlights sit on each tier and throw light up the mesh.
    float flood = mix(0.6, 0.8, fit) + mix(0.7, 0.5, fit) * exp(-tf * 2.0);
    float scal = 0.85 + 0.3 * (0.5 + 0.5 * cos(uv.x / 6.0 * 6.2832));
    float glow = flood * scal * (1.0 - 0.45 * slat) * (1.0 - 0.55 * max(rib, post)) * (1.0 - 0.35 * brace) * (1.0 - 0.75 * band) * (mix(0.75, 0.9, fit) + mix(0.35, 0.2, fit) * max(dot(N.xz, normalize(vec2(-0.75, 0.65))), 0.0));
    glow *= 0.85 + 0.3 * mix(0.5, panel, res);
    vec3 fc = mix(vec3(1.0, 0.98, 0.96), vec3(0.9, 0.94, 1.08), 0.5 * mod(vMLit.a, 2.0));
    emit = fc * glow * mL0.z * on * es;
    wash = vec3(0.0);
  } else if (k == ${K.screen}) {
    vec2 id = floor(uv);
    float hole = bPer(uv.y, 0.0, 0.25, bFW(fw.y));
    alb = mix(wall * (0.9 + 0.2 * bH(id)), vec3(0.05), hole * 0.8);
    // A restrained cool accent on the screen.
    vec2 aq = vec2((mod(uv.x, 24.0) - 12.0) / 3.0, (uv.y - 1.6) / 0.9); float acc = exp(-dot(aq, aq));
    float dia = 1.0 - smoothstep(0.7, 1.0, abs(aq.x) + abs(aq.y));
    wash = vMLit.rgb * washK * (1.0 - hole) + vec3(0.25, 0.35, 1.8) * (acc * 0.5 + dia * 3.0) * mL2.x * (1.0 - hole * 0.5);
  } else if (cells) {
    vec4 O = ${v4(OPEN.grid.r)}; float D = ${f(OPEN.grid.depth)};
    ${open(K.wide, OPEN.wide)} ${open(K.corner, OPEN.corner)} ${open(K.ribbon, OPEN.ribbon)} ${open(K.hood, OPEN.hood)}
    ${open(K.centPane, OPEN.hood)} ${open(K.slot, OPEN.slot)} ${open(K.lobby, OPEN.lobby)}
    if (k == ${K.pane} && cs.x > 4.0) O = ${v4(OPEN.wide.r)};
    bool bare = k == ${K.pane} || k == ${K.centPane};
    vec2 id = floor(uv), q = uv - id;
    vec2 w2 = clamp(fw * 0.5, vec2(1e-4), vec2(1.0));
    float farK = smoothstep(0.35, 0.9, max(fw.x, fw.y));
    float cov = bare ? 1.0 : mPer(uv.x, O.x, O.z, w2.x) * mPer(uv.y, O.y, O.w, w2.y);
    if (k == ${K.centPane}) { cov = bPer(uv.x, O.x, O.z, w2.x) * bPer(uv.y, O.y, O.w, w2.y); wall = vec3(0.13, 0.125, 0.12); }
    vec2 cid = id;
    if (k == ${K.ribbon}) cid.x = floor(id.x / 1.6);
    if (k == ${K.corner}) cid = vec2(floor(id.x / 4.0) * 3.0 + 1.0, id.y + ${f(MILLENIA.lower)});
    vec4 C = mCell(cid, vMK.w);
    vec4 Cf = textureGrad(mCells, (mCellAt(id, vMK.w) + q) / MCELL, dx / MCELL, dy / MCELL);
    if (k == ${K.corner}) Cf = vec4(0.12, 0.4, 0.2, 0.5);
    float lit = mix(C.r, Cf.r, farK), warm = mix(C.g, Cf.g, farK), blind = mix(C.b, Cf.b, farK);
    float gain = 1.0;
    lit *= mDusk(cid, vMK.w);
    if (k == ${K.ribbon}) { lit *= 0.5; blind *= 0.3; }
    if (k == ${K.corner}) lit *= 0.6;
    if (k == ${K.slot}) { lit *= step(0.8, C.a) * 0.8; blind = 0.0; }
    if (k == ${K.lobby}) { lit = 0.4; warm = 0.8; blind = 0.0; gain = 0.15; }

    vec3 rd = normalize(vec3(-dot(V, T), -dot(V, B), max(dot(V, N), 0.08)));
    vec2 os = (O.zw - O.xy) * cs, oq = clamp((q - O.xy) / (O.zw - O.xy), 0.0, 1.0);
    float detail = 1.0 - smoothstep(0.08, 0.3, pw / min(os.x, os.y));
    vec3 avg = mRoomAvg.rgb * mRoomAvg.a, room = avg;
    float reveal = 0.0; vec2 gq = oq;
    vec3 L = normalize(vec3(dot(bSun, T), dot(bSun, B), dot(bSun, N)));
    float shade = 1.0;
    if (!bare || k == ${K.centPane}) {
      // Parallax into the reveal.
      vec2 sh = rd.xy / rd.z * D / os;
      gq = oq + sh;
      vec2 e = max(fw / (O.zw - O.xy), vec2(1e-3));
      reveal = 1.0 - clamp(min(gq.x, 1.0 - gq.x) / e.x + 0.5, 0.0, 1.0) * clamp(min(gq.y, 1.0 - gq.y) / e.y + 0.5, 0.0, 1.0);
      reveal = mix(reveal, clamp((abs(sh.x) + abs(sh.y)) * 0.5, 0.0, 0.4), 1.0 - detail);
      gq = clamp(gq, 0.0, 1.0);
    }
    if (L.z > 0.0) {
      vec2 ls = L.xy / max(L.z, 0.15) * D / os, lq = gq + ls;
      float s = clamp(min(min(lq.x, 1.0 - lq.x), min(lq.y, 1.0 - lq.y)) * 8.0, 0.0, 1.0);
      shade = mix(clamp(1.0 - (abs(ls.x) + abs(ls.y)), 0.2, 1.0), s, detail);
    }
    if (detail > 0.0 && cov > 0.01) room = mix(avg, mRoomAt(gq * os, os, rd, C.a, pw), detail);
    room = pow(max(room, vec3(0.0)) / 0.3, vec3(1.2)) * 0.3;
    // Seen from below, lit rooms show their bright ceiling.
    float ceil = mix(1.0, 0.6 + 0.8 * smoothstep(0.1, 1.0, gq.y), detail);
    float bc = blind > 0.02 ? mix(blind, clamp((gq.y - (1.0 - blind)) / max(pw / os.y, 1e-3) + 0.5, 0.0, 1.0), detail) : 0.0;
    vec3 bcol = vec3(0.6, 0.58, 0.54);
    vec3 tint = cent ? vec3(0.85, 0.9, 0.98) : vec3(0.8, 0.92, 1.08);
    vec3 gAlb = mix(min(room, vec3(1.0)) * tint * 0.1 + vec3(0.008, 0.011, 0.014), bcol * tint * 0.1, bc) + (k == ${K.corner} ? vec3(0.025, 0.045, 0.07) : k == ${K.ribbon} ? vec3(0.015, 0.025, 0.04) : k == ${K.slot} && cent ? vec3(0.05, 0.06, 0.075) : vec3(0.004, 0.008, 0.014));
    vec3 gEmit = mix(min(room, vec3(0.8)) * ceil * 3.6 + 0.5, bcol * 1.8, bc) * mLamp(warm) * lit * gain * mL0.y;
    if (max(fw.x, fw.y) > 0.15 && !bare && k != ${K.lobby} && k != ${K.corner}) {
      // Exact overlap of the pixel with nearby openings keeps separate windows at distance.
      vec2 ext = clamp(fw * mix(vec2(0.7), vec2(1.0), smoothstep(0.6, 1.0, fw)), vec2(0.05), vec2(1.0)), lo = uv - 0.5 * ext, hi = uv + 0.5 * ext, c0 = floor(lo);
      vec3 acc = vec3(0.0); float cv = 0.0;
      for (int i = 0; i < 4; i++) {
        vec2 si = c0 + vec2(float(i & 1), float(i >> 1));
        vec2 ov = max(min(hi, si + O.zw) - max(lo, si + O.xy), 0.0);
        float wgt = ov.x * ov.y / (ext.x * ext.y);
        if (wgt <= 0.0) continue;
        vec4 S = mCell(k == ${K.ribbon} ? vec2(floor(si.x / 1.6), si.y) : si, vMK.w);
        float l = S.r * mDusk(si, vMK.w) * (k == ${K.slot} ? step(0.8, S.a) * 0.8 : k == ${K.ribbon} ? 0.5 : 1.0);
        acc += mLamp(S.g) * l * wgt; cv += wgt;
      }
      float ss = smoothstep(0.15, 0.3, max(fw.x, fw.y));
      gEmit = mix(gEmit, acc / max(cv, 1e-3) * (1.3 + 0.7 * farW) * mL0.y, ss);
      cov = mix(cov, cv, ss);
      // Once bays fall below about two pixels, a coarser stand-in grid keeps the punched rhythm readable.
      float pk = smoothstep(0.25, 0.45, fw.x) * mL2.w * (1.0 - on);
      if (pk > 0.0 && k == ${K.grid}) {
        vec2 sc2 = vec2(1.75, 1.0), pu = uv / sc2, pf = fw / sc2 * 0.35;
        float pc = mPer(pu.x, 0.22, 0.78, pf.x) * mPer(pu.y, 0.26, 0.74, pf.y);
        cov = mix(cov, pc, pk);
        reveal *= 1.0 - pk;
      }
    }
    // Unlit rooms keep a trace of spill.
    gEmit += room * mix(0.03, 0.015, fit) * mL0.y * (1.0 - lit);

    vec3 wAlb = wall; float wAO = ao; vec3 wN = N; float wSun = 1.0; vec3 wEmit = vec3(0.0);
    float rel = mL1.w;
    if (k == ${K.grid} || k == ${K.wide} || k == ${K.ribbon}) {
      // Projecting sill and the shadow it casts.
      float sx = bPer(uv.x, O.x - 0.02, O.z + 0.02, w2.x);
      float sill = sx * bPer(uv.y, O.y - 0.035, O.y, w2.y);
      float under = sx * bPer(uv.y, O.y - 0.1, O.y - 0.035, w2.y);
      wAlb = mix(wAlb, wAlb * 1.1, sill) * (1.0 - 0.2 * under * rel);
      wSun = 1.0 - 0.5 * under * rel;
      // Broad tonal drift across the cladding.
      wAlb *= 0.94 + 0.12 * n1.g;
      wN = normalize(N + B * sill * 0.5);
      // Rain streaks below each sill.
      wAlb *= 1.0 - 0.05 * sx * bPer(uv.y, 0.0, O.y - 0.1, w2.y) * n2.g;
    } else if (k == ${K.corner}) {
      float bandM = bPer(uv.y, 0.0, O.y, w2.y);
      wAlb = mix(vec3(0.3, 0.3, 0.3), wall, bandM);
      wN = normalize(N + B * (bPer(uv.y, O.y - 0.04, O.y, w2.y) - bPer(uv.y, 0.0, 0.04, w2.y)) * 0.6 * rel);
      // Lamps wash each spandrel as a thin stripe; floods mark one floor at the top and bottom.
      float spot = 0.7 + 0.3 * cos((q.x - 0.5) * 3.1416);
      float farS = smoothstep(300.0, 1000.0, dist);
      spot = mix(spot, 1.0, farS);
      float fl = id.y, fw1 = clamp(fw.y * 0.5, 0.02, 1.0);
      float flood = max(bPulse(uv.y, 0.0, 0.9, fw1), bPulse(uv.y, ${f(MILLENIA.upper - 1)}, ${f(MILLENIA.upper - 0.2)}, fw1));
      float stripe = mPer(uv.y, 0.06, mix(0.26, 0.36, farS), max(fw.y * 0.4, 1e-3));
      wEmit = vec3(0.97, 0.96, 1.04) * min(stripe / max(1.0 - cov, 0.2), 1.5) * spot * mL0.w * (1.0 + 0.5 * flood);
      gEmit += vec3(1.0, 0.97, 0.95) * flood * mL0.w * 0.5 * (0.6 + room * 1.5);
      if (fl > 4.5 && fl < 5.5 && bH(vec2(vMK.w, fl)) > 0.55) gEmit += room * 2.0 * mLamp(0.8) * mL0.y * late;
    } else if (k == ${K.hood}) {
      // Shaped sunshade: a sloped band with a fin dropping on its right.
      float lift = 0.08 * (1.0 - q.x);
      float hy = uv.y - lift * (1.0 - farK);
      float hx = bPer(uv.x, 0.05, 0.95, w2.x);
      float hood = hx * bPer(hy, 0.06, 0.4, w2.y);
      float fin = bPer(uv.x, 0.88, 0.97, w2.x) * bPer(uv.y + 0.25, 0.0, 0.8, w2.y);
      float under = hx * bPer(hy, -0.12, 0.06, w2.y);
      float topE = hx * bPer(hy, 0.36, 0.42, w2.y);
      vec3 back = vec3(0.12, 0.118, 0.115);
      wAlb = mix(back, wall * (0.92 + 0.16 * mix(C.a, 0.5, farK)), max(hood, fin));
      wAlb *= 1.0 - 0.45 * under * (1.0 - fin) * rel;
      wN = normalize(N + B * (topE * 0.8 - hood * 0.15) * rel + T * (fin - 0.07) * 0.6 * rel);
      wSun = 1.0 - 0.7 * max(under, 1.0 - max(hood, fin)) * 0.8 * rel;
      wAO *= mix(0.6, 1.0, max(hood, fin));
      shade *= 0.6;
      float res = 1.0 - smoothstep(0.35, 0.9, max(fw.x, fw.y));
      float cu = mix(mCopperDens(uv.y) * 0.8 * mCopperK(), mCopper(id, vMK.w), res);
      vec2 hw = max(fw * 0.4, vec2(1e-3));
      float lip = mPer(uv.x, 0.1, 0.9, hw.x) * mPer(hy, 0.06, 0.3, hw.y) * mix(0.8, 1.3 - 2.5 * clamp(fract(hy) - 0.06, 0.0, 0.3), res);
      wEmit = mCopperC * cu * lip * 1.6;
      // Light from the lamp below spills into the glass above it.
      gEmit += mCopperC * cu * 0.25 * (1.0 - smoothstep(0.0, 0.5, oq.y));
    } else if (k == ${K.centPane}) {
      gEmit += mCopperC * mCopper(id, vMK.w) * 0.5 * (1.0 - smoothstep(0.0, 0.7, oq.y));
    } else if (k == ${K.slot}) wAlb = vec3(0.06, 0.065, 0.07);
    else if (k == ${K.lobby}) wAlb = vec3(0.08);

    // Reveal faces inside the opening.
    vec3 rAlb = wAlb * 0.7;
    float glass = cov * (1.0 - reveal);
    vec3 rEmit = gEmit * 0.12;
    alb = mix(wAlb, mix(gAlb, rAlb, reveal), cov);
    emit = (gEmit * glass + rEmit * cov * reveal + wEmit * (1.0 - cov)) * on * es;
    wash *= (1.0 - cov) * (k == ${K.corner} ? 0.3 : 1.0);
    // Piers between windows catch more of the uplight than the spandrels.
    if (k == ${K.grid} || k == ${K.wide}) { float colm = mPer(uv.x, O.x, O.z, w2.x); wash *= mix(1.05, 0.92, colm); wAO *= 1.0 - 0.06 * colm; }
    wash += vMLit.rgb * washK * faceK * 0.25 * cov * reveal;
    // Spill from lit windows onto the surrounding wall.
    wash += mLamp(Cf.g) * Cf.r * 0.03 * (1.0 - cov);
    rough = mix(rough, mix(0.06, 0.2, smoothstep(60.0, 600.0, dist)), glass);
    mGlass = glass;
    float f0 = k == ${K.corner} ? 0.22 : k == ${K.slot} ? 0.07 : k == ${K.ribbon} ? 0.1 : cent ? 0.07 : 0.07;
    mF0 = tint * f0 * mL1.z;
    mDeep = k == ${K.corner} || k == ${K.slot} ? 0.95 : 0.7;
    vec2 pid = cid + vMK.w;
    mTilt = (vec2(bH(pid), bH(pid + 4.0)) - 0.5) * 0.02 * (1.0 - farK) + sin(vec2(vMW.y * 0.043 + wp.x * 0.021, vMW.y * 0.031 - wp.x * 0.017)) * 0.012;
    nrm = normalize(mix(wN, normalize(N + T * mTilt.x + B * mTilt.y), cov));
    mSun = mix(wSun, shade, cov);
    ao = mix(wAO, ao * 0.85, cov);
  }
  if (k == ${K.hoodSolid}) {
    wash = vMLit.rgb * washK * mix(1.0, 0.35 + 0.65 * late, fit);
    if (vMLit.a > 0.5 && on > 0.0) {
      vec2 hid = vec2(floor(vMLit.a > 1.5 ? vMK.y : uv.x), floor(vMK.z));
      float hx = vMLit.a > 1.5 ? uv.x : fract(uv.x);
      float edge = smoothstep(0.05, 0.2, hx) * (1.0 - smoothstep(0.8, 0.95, hx));
      float face = N.y < -0.5 ? 1.8 : abs(N.y) > 0.5 ? 0.0 : 1.6 * exp(-max(uv.y - 0.06, 0.0) * 7.0) + 0.15;
      emit += mCopperC * mCopper(hid, vMK.w) * edge * face * 1.1 * on * es;
    }
  }

  diffuseColor.rgb = alb * mix(0.85, 1.0, ao) * mix(mL1.y, 1.0, on);
  roughnessFactor = rough; metalnessFactor = metal;
  normal = normalize((viewMatrix * vec4(nrm, 0.0)).xyz);
  // Authored floodlight on the cladding, in display units.
  totalEmissiveRadiance = emit + alb * wash * ao * on * es;
  #ifdef SR_LIT
  srAO = ao; srPuddleMask = 0.0; srWetMask = mGlass > 0.5 ? 0.3 : 0.8;
  srOwnFixtures = mGlass > 0.5 ? 0.0 : 1.0;
  #endif
}
`;

export const FRAG_PHYS = /* glsl */ `
if (mGlass > 0.0) {
  material.diffuseContribution = material.diffuseContribution * (1.0 - mGlass * 0.3) + vec3(0.02);
  material.specularColor *= 1.0 - mGlass; material.specularColorBlended *= 1.0 - mGlass; material.specularF90 *= 1.0 - mGlass;
}
`;

export const FRAG_AO = /* glsl */ `
{
  vec3 dd = reflectedLight.directDiffuse;
  float sunK = (1.0 - 0.85 * mGlass) * mSun * mix(0.8, 1.0, bEnv.x);
  reflectedLight.directDiffuse = dd * sunK;
  reflectedLight.directSpecular *= 1.0 - bEnv.x * 0.8;
  // Bounce off the pale surroundings keeps the shaded faces readable.
  reflectedLight.indirectDiffuse *= mix(1.7, 1.0, max(bEnv.x, mGlass));
  if (mGlass > 0.0) {
    vec3 idc = 1.0 / max(material.diffuseContribution, vec3(1e-3));
    vec3 E = dd * idc;
    reflectedLight.directDiffuse = max(reflectedLight.directDiffuse - E * 0.02 * sunK, 0.0);
    reflectedLight.indirectDiffuse *= max(1.0 - 0.02 * idc, 0.0);
    float night = bEnv.x;
    vec3 N0 = normalize(vMN), toE = cameraPosition - vMW; float dist = length(toE); vec3 Vv = toE / dist;
    float c1 = 1.0 - clamp(dot(N0, Vv), 0.0, 1.0), c2 = c1 * c1;
    vec3 F = mF0 + max(vec3(0.9) - mF0, 0.0) * (c2 * c2 * c1) * mix(0.25, 0.5, mDeep);
    vec3 amb = irradiance * RECIPROCAL_PI / max(bFill(), 0.2);
    vec3 T0 = abs(N0.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N0.z, 0.0, -N0.x));
    vec3 off = T0 * mTilt.x + cross(N0, T0) * mTilt.y;
    vec3 R = reflect(-Vv, normalize(N0 + off));
    float el = R.y; vec2 rh = R.xz + vec2(1e-5, 0.0);
    vec3 sc = bSunCol();
    vec3 sky = bEnvAt(normalize(vec3(rh.x, max(el, 0.0) * 0.9 + 0.13 * length(rh), rh.y)), 0.05);
    sky = max(mix(vec3(bLum(sky)), sky, 0.75), 0.0) * mix(1.2, 0.75, smoothstep(0.02, 0.5, el));
    vec3 Rs = reflect(-Vv, normalize(N0 + off * 0.4));
    float lod = max(dist * 0.0013, 0.12) * (1.0 + 80.0 / max(dist, 30.0));
    vec4 tw = bTowers(vMW, Rs, 180.0, 60.0, 190.0, 0.6, lod, 13.0, amb * bFill(), sc);
    sky = sky * (1.0 + 0.4 * night) + vec3(0.012, 0.011, 0.012) * exp(-max(el, 0.0) * 4.0) * night;
    float below = 1.0 - smoothstep(-0.03, 0.07, el);
    sky = mix(sky, amb * bFill() * vec3(0.36, 0.35, 0.34) + sc * 0.04, below);
    vec3 refl = mix(amb * 0.45, mix(sky, tw.rgb, tw.a), smoothstep(0.3, 0.8, mDeep)) * F;
    float ndl = dot(N0, bSun), sd = dot(R, bSun), sv = (1.0 - tw.a) * (1.0 - below);
    if (sd > 0.9 && ndl > 0.0 && sv > 0.0) {
      float vis = clamp(E.g / max(sc.g * max(ndl, 0.05), 1e-3), 0.0, 1.0) * smoothstep(0.0, 0.15, ndl);
      refl += mix(sc, vec3(bLum(sc)), 0.5) * (pow(sd, 40.0) * 1.5 + pow(sd, 400.0) * 3.0) * vis * sv * (0.3 + F);
    }
    refl /= 1.0 + max(refl.g - 1.5, 0.0) * 0.6;
    reflectedLight.indirectSpecular += refl * mGlass;
    totalEmissiveRadiance *= mix(vec3(1.0), 1.0 - F * 0.6, mGlass);
  }
}
`;
