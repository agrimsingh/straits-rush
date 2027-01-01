// Marina One after dark: long runs of office light stacked in tenant blocks, apartment windows lit in grouped rows,
// a readable facade body and light spilling onto shades and frames.
// Runs inside the landmark's existing facade material and reads the finish classes in lmU1.z.
// Full daylight is left untouched.
import { MID, O } from './layout';
import { C } from './marina-one-mat-tags';

const f = (v: number) => v.toFixed(3);

/** Gains of the night look. share and homeShare: lit share of offices and apartments. len: width of the cell that holds one row of lit rooms.
 * slant, cheek, front: extra lit rooms where a face is seen at a slant, and spill on frame side walls and fronts.
 * far, fshare, fbody, ofar, obody, ospill: lift of windows and body at race distance. edge, pane, roof: tone of
 * frames, unlit glass and the roof portals. lo: foot of a lit window at race distance.
 * hold, holdB, holdO, holdS: compensation for auto exposure on lit rooms, their body, offices and lit share.
 * farOff: light taken off the offices beyond about 800 m. */
const LOOK: Record<string, number> = {
  gain: 1.2, share: 0.63, body: 1, homeShare: 0.28, sat: 0.78,
  hgain: 1.8, win: 1.2, hbody: 1, metal: 0.75, warm: 0.6,
  col: 0.8, frame: 0.7, hkeep: 0.8, slant: 0.4, cheek: 0.65,
  far: 0.7, fbody: 1.3, top: 0.7, band: 1, len: 5,
  ofar: 0.3, fshare: 0.1, obody: 0.7, ospill: 0.4, front: 0.2,
  lo: 0.3, edge: 1.1, pane: 0.75, roof: 0.6, hold: 0.5,
  holdB: 0.6, holdO: 0.35, holdS: 0.2, farOff: 0.4,
};
const DEFS = Object.entries(LOOK).map(([k, v]) => `#define ML_${k} ${f(v)}`).join('\n') + '\n';

// How far the night look has taken over.
const TAKE = /* glsl */`
float mlTake() { return smoothstep(0.2, 0.8, uLmNight); }
`;

/** Spandrel bands and heavy mullions that the daytime pass hides stay hidden after dark too. */
export const LIGHT_VERT = /* glsl */`
if (uLmNight > 0.5) {
  vec4 mlT = texelFetch(uLmTable, ivec2(11, int(lmInfo.x + 0.5)), 0);
  if (mlT.w > 0.5 && mlT.w < 1.5 && abs(mlT.z - ${f(C.trim)}) < 0.5) transformed = vec3(0.0, -50.0, 0.0);
}
`;

export const LIGHT_PARS = DEFS + TAKE + /* glsl */`
float mlKeep = 1.0;   // share of the engine's light kept
float mlAo = 0.0;     // 1 where occlusion dims the added light
vec3 mlAdd = vec3(0.0);
// Stops the frame's auto exposure has moved. It closes over the floodlit track and opens over dark water.
uniform float uLmEv;
// Partial compensation: the look is set for the floodlit track, and eases off as the exposure opens.
float mlOpen() { return clamp(uLmEv + 0.9, 0.0, 2.0); }
float mlHold(float k) { return exp2(-k * mlOpen()); }
// Share of lit apartments. Fewer are needed where the exposure is open.
float mlHomes() { return ML_homeShare * (1.0 - ML_holdS * mlOpen() / 1.8); }
// Metres covered by one pixel at this point, from the distance so that soffits and walls agree.
float mlMpp(vec3 w) { return length(cameraPosition - w) * 0.0016; }
// Weight of the lift at race distance: full around 500 m, eased beyond 800 m where haze already lifts the towers.
float mlDist(float mpp) { return smoothstep(0.4, 0.8, mpp) * (1.0 - 0.6 * smoothstep(1.1, 1.6, mpp)); }
// Beyond about 800 m the offices need less of the added light.
float mlFarOff(float mpp) { return 1.0 - ML_farOff * smoothstep(1.15, 1.55, mpp); }

// Office light: long runs along whole floors, stacked in tenant blocks with dark floors between. x brightness, y tone.
vec2 mlOffice(float along, float fl, float seed, float share) {
  float blk = lmH(vec2(floor((fl + seed) / 3.0), seed + 1.3));
  float row = lmH(vec2(fl * 1.31, seed + 4.1));
  float lvl = share * (0.6 + 0.8 * blk) * (0.45 + 1.1 * row);
  float zl = 12.0 + 8.0 * floor(row * 4.0);
  vec2 zid = vec2(floor((along + row * 40.0) / zl), fl) + seed;
  float cc = lmH(vec2(floor((along + row * 7.0) / 4.0), fl) + seed + 19.0);
  float on = step(lmH(zid), lvl);
  on = mix(on, 1.0 - on, step(cc, on > 0.5 ? 0.08 : 0.04));
  float fb = lmH(vec2(fl * 2.17, seed + 6.0));
  float lvlB = (0.5 + 0.6 * lmH(zid + 3.3)) * (0.75 + 0.5 * fb) * (0.75 + 0.45 * cc);
  return vec2(on * lvlB, mix(lmH(vec2(floor((fl + seed) / 3.0), seed + 9.0)), lmH(zid + 8.0), 0.35));
}
vec3 mlLamp(float tone) {
  vec3 c = mix(vec3(1.0, 0.72, 0.43), vec3(1.0, 0.89, 0.72), smoothstep(0.2, 0.8, tone));
  c = mix(c, vec3(0.95, 0.98, 0.96), step(0.88, tone));
  return mix(vec3(lmLum(c)), c, ML_sat);
}
// Light of one apartment room. Lit rooms gather in short rows along a floor, in loose groups of floors,
// with the odd single window between them.
vec3 mlHome(vec2 rid, float share) {
  // Each floor is cut into cells of ML_len rooms, and at most one row of two to ML_len - 1 rooms lights up in each cell.
  float row = lmH(vec2(rid.y * 1.7, 3.0));
  float u = rid.x + floor(row * 11.0);
  vec2 pair = vec2(floor(u / ML_len), rid.y);
  float grp = lmH(vec2(floor((rid.x + 3.0 * floor(rid.y / 3.0)) / 8.0), floor(rid.y / 3.0)) + 61.0);
  float p = share * (0.7 + 0.6 * grp) * (0.8 + 0.4 * fract(row * 7.3));
  float len = floor(2.0 + lmH(pair + 3.1) * (ML_len - 2.0));
  float st = floor(lmH(pair + 9.4) * (ML_len - len + 1.0));
  float k = u - pair.x * ML_len - st;
  // A low-discrepancy sequence spreads the rows, so no stretch of the facade is left empty.
  float both = fract(lmH(vec2(pair.x, floor(rid.y / 6.0)) + 5.3) + rid.y * 0.381966 + 0.2 * lmH(pair + 7.7));
  float own = lmH(rid + 31.0);
  float inRow = step(both, p * 0.85 * ML_len / ((ML_len + 1.0) * 0.5)) * step(0.0, k) * step(k, len - 0.5);
  // Single rooms light up between rows.
  float on = max(inRow, step(own, p * 0.2));
  float tone = lmH(pair + 17.0);
  vec3 c = mix(vec3(1.0, 0.67, 0.38), vec3(1.0, 0.85, 0.67), smoothstep(0.15, 0.9, tone));
  c = mix(c, vec3(0.93, 0.97, 1.0), step(0.9, tone));
  c = mix(vec3(lmLum(c)), c, ML_sat);
  float b = mix(lmH(rid + 23.0), lmH(pair + 29.0), 0.5);
  return c * on * (0.6 + 0.8 * b);
}
// Plan position along the outer residential faces, shared by the glazing and the frames in front of it.
// x: metres along the face, y: seed of the face, z: 1 on a face normal to X.
vec3 mlFace(vec3 q) {
  float hz = abs(q.z - ${f(MID)}), half_ = q.z > ${f(MID)} ? 0.0 : 300.0;
  float dE = abs(q.x - 81.0), dS = abs(hz - 86.5), dW = abs(q.x - 29.0) + (hz < 58.0 ? 99.0 : 0.0), dG = abs(hz - 11.0) + (q.x < 55.0 ? 99.0 : 0.0);
  float m = min(min(dE, dS), min(dW, dG));
  if (m > 7.0) return vec3(q.x - hz, half_ + 200.0, 0.0);
  if (m == dE) return vec3(hz, half_, 1.0);
  if (m == dS) return vec3(q.x, half_ + 50.0, 0.0);
  if (m == dW) return vec3(hz, half_ + 100.0, 1.0);
  return vec3(q.x, half_ + 150.0, 0.0);
}
// One tone per orientation, so the mass of each tower reads after dark.
float mlSide(vec3 n) {
  return n.y < -0.5 ? 0.6 : n.y > 0.5 ? 1.2 : 0.7 + 0.5 * smoothstep(-0.3, 1.0, -n.z) + 0.1 * n.x;
}
`;

/** Glazing. Runs before the earlier surface pass, which is skipped once night has fully taken over. */
export const LIGHT_PRE = /* glsl */`
float mlK = mlTake();
bool mlDone = false;
if (mlK > 0.0 && moC > 0 && moC <= 10) {
  mlDone = mlK > 0.999;
  int cls = moC;
  vec3 q = qLocal(vLmWorld);
  vec3 n = normalize(moDir(lmWorldN));
  vec3 V = moDir(normalize(cameraPosition - vLmWorld));
  float half_ = q.z > ${f(MID)} ? 0.0 : 17.0;
  vec2 uv = vLmUv, fw = max(fwidth(uv), vec2(1e-4)), cell = t1.xy;
  float mpp = mlMpp(vLmWorld);
  bool home = cls >= ${C.home}, core = cls == ${C.core}, low = cls >= ${C.recess} && cls <= ${C.homeGround};
  bool ground = cls == ${C.ground} || cls == ${C.homeGround};
  // The bridge shares the office class; its own lit share tells it apart.
  bool bridge = cls == ${C.office} && t4.x > 0.5;
  bool garden = cls == ${C.plain} && q.y > 100.0 && q.y < 111.0 && abs(q.z - ${f(MID)}) > 20.0;
  bool res = q.x > 20.0;
  vec3 Tg = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-5, 0.0, 0.0));
  float ndv = clamp(dot(V, n), 0.0, 1.0);
  vec3 rd = vec3(-dot(V, Tg) * moHand(n, lmTg), -V.y, max(ndv, 0.12));
  vec2 g = uv / cell, w = fw / cell, id = floor(g), fr = fract(g);
  float aa = 1.0 - smoothstep(0.25, 0.8, w.x), aaY = 1.0 - smoothstep(0.3, 0.9, w.y);
  float r1 = lmH(id + 3.7 + half_);
  // Flat faces share plan coordinates with their shades. Curved walls follow their own UVs, so runs stay upright.
  bool curved = cls == ${C.inner} || cls == ${C.homeInner} || (ground && min(abs(n.x), abs(n.z)) > 0.02);
  bool ax = abs(n.x) > abs(n.z);
  float seed = half_ + (curved ? 13.0 : ax ? (n.x > 0.0 ? 3.0 : 7.0) : 11.0);
  float along = curved ? uv.x : ax ? q.z : q.x;

  float sp = core ? 0.0 : home ? 0.16 : cls == ${C.office} && !bridge ? 0.22 : low ? (res ? 0.16 : 0.12) : 0.18;
  float mh = (core ? 0.016 : res && low ? 0.04 : low ? 0.022 : 0.03) / cell.x;
  float mull = home ? qCov(g.x * 2.0, -0.03, 0.03, w.x * 2.0) : qCov(g.x, -mh, mh, w.x);
  float spand0 = core ? min(qCov(g.y, -0.008, 0.008, w.y) + qCov(g.y, 0.495, 0.505, w.y) * 0.5, 1.0) : qCov(g.y, -sp * 0.5, sp * 0.5, w.y);
  float spand = res && low ? max(spand0, qCov(g.y, 0.48, 0.52, w.y)) : spand0;
  float glassK = (1.0 - spand) * (1.0 - mull);
  float pf = clamp((fr.y - sp * 0.5) / (1.0 - sp), 0.0, 1.0);

  vec3 lit = vec3(0.0);
  float ch = cell.y * (1.0 - sp);
  float det = 1.0 - smoothstep(0.04, 0.14, max(w.y, w.x * (home ? 1.5 : 0.5)));
  if (core) {
    lit = mlLamp(0.3) * step(0.93, r1) * step(110.0, q.y) * qIn(fr.y, 0.3, 0.6, w.y) * 0.3;
  } else if (!home) {
    float share = ground ? 0.8 : bridge ? 0.6 : garden ? 0.05 : cls == ${C.recess} ? ML_share * 0.55 : cls == ${C.homeRecess} ? ML_homeShare * 1.5 : ML_share;
    // The topmost floors under the roof stay mostly dark.
    if (q.y > 190.0) share *= ML_top;
    float far = 1.0 - smoothstep(0.7, 1.6, w.y);
    vec2 L = mlOffice(along, id.y, seed, share);
    L.x = mix(share * 0.7, L.x, far);
    float bl = lmH(vec2(floor(along / 6.0), id.y) + seed);
    float blind = qCov(g.y, 1.0 - sp * 0.5 - max(bl - 0.85, 0.0) * 2.5, 1.0 - sp * 0.5, w.y) * step(0.85, bl) * aaY;
    // From afar a lit floor is a crisp band under the ceiling, broken by mullions.
    float strip_ = (qCov(g.y, 0.46 - 0.16 * ML_band, 0.82, w.y) * 1.5 + qCov(g.y, 0.22, 0.46 - 0.16 * ML_band, w.y) * (0.35 + 0.7 * lmH(vec2(floor(along / 2.5), id.y) + seed + 3.0)))
      * (1.0 - 0.5 * qCov(along / 3.0, 0.0, 0.15, fw.x / 3.0));
    float near_ = strip_;
    if (det > 0.0) {
      vec3 o = vec3(mod(along, 12.0), pf * ch, 0.0);
      vec3 rr = vec3(rd.x * 0.75, rd.y, rd.z);
      vec3 tt = qExit(o, rr, vec3(-40.0, 0.0, 0.0), vec3(52.0, ch, 10.0));
      float tm = min(tt.x, min(tt.y, tt.z));
      vec3 h = o + rr * tm;
      float iw = max(fw.x, fw.y) * 1.5 + 0.02, fall = exp(-h.z / 7.0), body, lamp = 0.0;
      if (tm == tt.y && rr.y > 0.0) {
        body = 0.35 + 0.5 * fall;
        lamp = qCov(h.x / 3.0, 0.47, 0.52, iw / 3.0) * qCov(h.z / 4.0, 0.2, 0.8, iw / max(abs(rr.y), 0.08) / 4.0) * (0.3 + 0.7 * fall) * step(0.3, lmH(floor(h.xz / vec2(3.0, 4.0)) + id.y));
      } else if (tm == tt.y) body = 0.22;
      else body = (0.3 + 0.25 * h.y / ch) * (0.6 + 0.4 * fall) * (0.8 + 0.4 * lmN(vec2(h.x * 0.5 + h.z, id.y * 3.0)));
      float td = 1.6 / rd.z;
      vec2 m = vec2(along + rd.x * td, o.y + rd.y * td);
      float dk = qIn(m.y, -1.0, 0.7 + 0.5 * lmH(vec2(floor(m.x / 2.0), id.y)), iw) * step(td, tm);
      float colm = qCov((along + rd.x * 3.5 / rd.z) / 9.0, 0.0, 0.1, iw / 9.0) * step(3.5 / rd.z, tm);
      near_ = body * (1.0 - 0.5 * colm) * (1.0 - 0.5 * dk) + lamp * (1.0 - colm) * 2.0;
    }
    float shapeN = mix(0.58, mix(strip_, near_ * 1.2, det), aaY);
    lit = mlLamp(L.y) * L.x * mix(shapeN, 0.35, blind) * (res && low ? 0.6 : 1.0) * (1.0 + ML_ofar * mlDist(mpp)) * mlFarOff(mpp);
  } else {
    // Two rooms to a bay. Each lit room shows as one crisp window.
    // Seen at a slant, the deep balcony frames hide much of the glazing, so more of what shows is lit.
    float slant = 1.0 - smoothstep(0.3, 0.65, ndv / max(length(vec2(ndv, rd.x)), 1e-3));
    float dist = mlDist(mpp);
    float share = mlHomes() * (cls == ${C.homeInner} ? 1.15 : 1.0 + ML_slant * slant) * (1.0 + ML_fshare * dist);
    vec3 fc = mlFace(q);
    bool outer = cls == ${C.home};
    vec2 hg = vec2(outer ? fc.x / 2.7 : g.x * 2.0, outer ? q.y / 3.6 : g.y), hw = vec2(w.x * 2.0, w.y);
    vec2 rid = floor(hg) + (outer ? fc.y : seed * 7.0 + 700.0);
    vec2 hf = fract(hg);
    // Rows are several rooms wide, so the pattern holds well past the point where one room is a pixel.
    float far = 1.0 - smoothstep(0.7, 1.5, max(hw.x * 0.4, hw.y));
    vec3 L = mlHome(rid, share);
    float k1 = lmH(rid + 11.0), k2 = lmH(rid + 41.0);
    float wid = min(mix(0.55, 0.9, k1) * ML_win * (1.0 + 0.3 * slant) + 0.15 * dist, 0.92), x0 = 0.5 - wid * 0.5 + (k2 - 0.5) * (0.94 - wid) * 0.8;
    // Balustrades hide the foot of the window; some blinds are half drawn.
    float top = 0.9 - 0.18 * step(0.75, k2) * (1.0 - dist);
    float win = mix(qIn(hf.x, x0, x0 + wid, min(hw.x, 0.5)), 0.9, smoothstep(0.35, 0.7, hw.x)) * qCov(hg.y, mix(0.26 - 0.12 * slant, ML_lo, dist), mix(top, 0.92, dist), w.y);
    win = mix(0.6, win, far);
    float shape = mix(1.0, 0.8 + 0.4 * smoothstep(0.3, 0.85, hf.y), aaY);
    if (det > 0.0) {
      float rw = cell.x * 0.5;
      vec3 o = vec3(hf.x * rw, pf * ch, 0.0);
      vec3 rr = vec3(rd.x * 0.6, rd.y, rd.z);
      vec3 tt = qExit(o, rr, vec3(0.0), vec3(rw, ch, 4.5));
      float tm = min(tt.x, min(tt.y, tt.z));
      vec3 h = o + rr * tm;
      float fall = exp(-h.z / 4.0), body;
      if (tm == tt.y && rr.y > 0.0) { vec2 lq = h.xz - vec2(rw * 0.5, 2.0); body = 0.7 + 0.4 * fall + 0.6 * exp(-dot(lq, lq) / 1.5); }
      else if (tm == tt.y) body = 0.45;
      else body = (0.6 + 0.3 * h.y / ch) * (0.7 + 0.3 * fall);
      float fold = 0.9 + 0.1 * sin(uv.x * 30.0) * (1.0 - smoothstep(0.02, 0.08, fw.x));
      shape = mix(shape, k2 > 0.55 ? 0.85 * fold : body, det);
    }
    vec3 mean = mix(vec3(0.8), vec3(1.0, 0.8, 0.6), ML_sat) * share * 0.7;
    // At race distance each window covers a pixel or two; lift it so it still reads.
    lit = mix(mean, L, far) * win * shape * 1.25 * ML_hgain * (1.0 + ML_far * dist) / ML_gain;
    glassK = 1.0;
  }

  // Frames painted on the farther LODs.
  float solid = 0.0;
  vec3 solidC = vec3(0.0);
  if (home && t5.x > 0.5) {
    float by = (g.y + floor(lmH(vec2(id.x, seed)) * 3.0)) / 3.0;
    float boxed = step(lmH(vec2(id.x, floor(by)) + seed), t1.w);
    solid = max(qCov(g.x, -0.05, 0.05, w.x), qCov(by, -0.025, 0.025, w.y / 3.0)) * boxed;
    lit *= 1.0 - solid * 0.6;
    solidC = vec3(0.13, 0.1, 0.08) * ML_frame;
  }
  if (moFar) { solid = qCov(g.y, -0.1, 0.08, w.y); solidC = vec3(0.06, 0.05, 0.042); }

  // The body of the facade stays readable: slab edges and frames stand out from the glass.
  float dist2 = mlDist(mpp);
  float edge = max(max(spand, mull), home ? solid : 0.0);
  float pane = mix(0.5, home ? lmH(vec2(floor(g.x * 2.0), id.y) + seed) : r1, aa);
  if (home) {
    // Staggered balcony frames, so the unlit facade keeps its pattern at race distance.
    float by2 = (g.y + floor(lmH(vec2(id.x, seed + 2.0)) * 3.0)) / 3.0;
    float bx = step(lmH(vec2(id.x, floor(by2)) + seed + 8.0), 0.6);
    float fr2 = max(qCov(g.x, -0.07, 0.07, w.x), qCov(by2, -0.04, 0.04, w.y / 3.0)) * bx;
    edge = max(edge, max(fr2, 0.6 * qCov(g.y, -0.08, 0.1, w.y)));
  } else if (!core) edge = max(edge, 0.7 * qCov(g.y, -0.12, 0.14, w.y));
  vec3 bodyN = (vec3(0.012, 0.014, 0.018) * ML_pane * (0.7 + 0.6 * pane) * (1.0 - edge) + vec3(0.026, 0.025, 0.025) * (1.0 + ML_edge * (home ? 1.0 : 0.6)) * edge) * mlSide(n)
    * (home ? ML_hbody * (1.0 + ML_fbody * dist2) : ML_body * (1.0 + ML_obody * dist2) * mlFarOff(mpp));
  bodyN *= 0.8 + 0.4 * smoothstep(0.0, 150.0, q.y);
  vec3 em = lit * glassK * ML_gain * 1.5;
  em /= 1.0 + max(em.r, max(em.g, em.b)) * (home ? 0.8 - 0.4 * dist2 : 0.8);

  mlKeep = 1.0 - (1.0 - solid) * mlK;
  mlAdd = (em * mlHold(home ? ML_hold : ML_holdO) + bodyN * mlHold(home ? ML_holdB : ML_holdO * 1.3)) * (1.0 - solid * 0.3) * uLmNight * mlK;
  if (mlDone) {
    diffuseColor.rgb = mix(vec3(0.5), solidC, solid);
    roughnessFactor = 0.5; metalnessFactor = 0.0;
    normal = lmN0;
    totalEmissiveRadiance = vec3(0.0);
    lmScanMask = 0.0; lmOcc = 1.0; lmAO = 1.0; lmBakeLight = vec3(0.0); lmS1.z = 0.0;
    lmProbe = 0.0;
#ifdef SR_LIT
    srSkyVis = 1.0; srWetMask = 0.0; srPorosity = 0.0;
#endif
  }
}
`;

/** Metalwork, soffits and louvres. Runs after the earlier surface pass. */
export const LIGHT_POST = /* glsl */`
if (mlK > 0.0 && (moC == 0 || (moC > 10 && moC < 40))) {
  vec3 q = qLocal(vLmWorld);
  vec3 n = moDir(lmWorldN);
  float px = max(lmMetre, 1e-3), mpp = mlMpp(vLmWorld);
  int role = int(lmU0.x + 0.5);
  float along = abs(n.x) > abs(n.z) ? q.z : q.x;
  float hz = abs(q.z - ${f(MID)});
  float night = uLmNight * mlK;
  if (role == 4 && moC > 10) {
    int mc = moC;
    vec3 c = vLmColor.rgb;
    float rough = 0.5, metal = 0.2, scan = 0.25;
    vec3 bz = mix(vec3(1.0), vec3(1.22, 0.98, 0.80), ML_warm);
    vec3 champ = mix(vec3(0.11), vec3(0.15, 0.11, 0.085), ML_warm);
    bool column = mc == ${C.column} || mc == ${C.homeColumn};
    if (mc == ${C.shade}) { c = vec3(0.06) * bz; metal = 0.4; rough = 0.38; }
    else if (mc == ${C.under}) { c = vec3(0.04) * bz; metal = 0.1; rough = 0.6; }
    else if (mc == ${C.blade}) { c = vec3(0.04) * bz; metal = 0.35; rough = 0.4; }
    else if (mc == ${C.column}) { c = vec3(0.12, 0.122, 0.128) * ML_col; metal = 0.0; rough = 0.55; scan = 0.1; }
    else if (mc == ${C.homeColumn}) { c = vec3(0.14, 0.138, 0.136) * ML_col; metal = 0.0; rough = 0.7; scan = 0.1; }
    else if (mc == ${C.dark} || mc == ${C.notch}) { c = vec3(0.04) * bz * (1.0 - 0.4 * max(qCov(along / 1.5, -0.01, 0.01, px / 1.5), qCov(q.y / 2.4, -0.006, 0.006, px / 2.4))); }
    else if (mc == ${C.frame}) { c = champ * ML_frame; metal = 0.35; rough = 0.42; }
    else if (mc == ${C.frameDark}) { c = vec3(0.045) * bz; metal = 0.15; rough = 0.55; }
    else if (mc == ${C.slab}) { c = vec3(0.11, 0.105, 0.1) * ML_frame; metal = 0.0; rough = 0.7; }
    else if (mc == ${C.ribbon}) { c = vec3(0.065) * bz; metal = 0.35; rough = 0.42; }
    else if (mc == ${C.stair} && q.x > 10.0) { c = champ * 0.8; metal = 0.3; rough = 0.45; }
    else if (mc == ${C.mast} || mc == ${C.stair} || mc == ${C.flute}) {
      bool mast = mc == ${C.mast};
      vec2 o = vec2(q.x, hz) - (mast ? vec2(${f(O.mast[0])}, ${f(O.mast[1])}) : vec2(${f(O.stair[0])}, ${f(O.stair[1])}));
      float hl = mast ? 2.2 : 3.2;
      vec2 e = vec2(o.x, max(abs(o.y) - hl, 0.0) * sign(o.y));
      float s = abs(o.y) < hl ? o.y + (o.x > 0.0 ? 0.0 : 50.0) : atan(e.y, e.x) * 2.2 + 20.0;
      c = mast ? vec3(0.04) * bz : champ * 1.6;
      c *= (1.0 - 0.55 * qCov(s / 0.25, 0.0, 0.45, px / 0.25)) * (1.0 - 0.4 * qCov(q.y / 4.8, -0.006, 0.006, px / 4.8));
      metal = 0.4; rough = 0.4; scan = 0.0;
    }
    else if (mc == ${C.beam}) { c = vec3(0.05) * bz; metal = 0.15; rough = 0.55; }
    else if (mc == ${C.canopy}) { c = vec3(0.06) * bz; metal = 0.35; rough = 0.4; }
    else if (mc == ${C.trim}) { c = vec3(0.035) * bz; }
    else if (mc == ${C.steel}) { c = vec3(0.3); metal = 0.6; rough = 0.4; }
    else if (mc == ${C.pale}) { c = vec3(0.16, 0.155, 0.15); }
    else if (mc == ${C.plinth}) { c = vec3(0.04); metal = 0.0; rough = 0.35; }
    if (column) c *= 1.0 - 0.2 * qCov(q.y / 4.8, -0.003, 0.003, px / 4.8);
    else c *= ML_metal * (0.94 + 0.12 * lmH(vec2(floor(along / 6.0), floor(q.y / 2.4))));
    c *= n.y < -0.5 ? 0.8 : 1.0;
    diffuseColor.rgb = mix(diffuseColor.rgb, c, mlK);
    roughnessFactor = mix(roughnessFactor, rough, mlK); metalnessFactor = mix(metalnessFactor, metal, mlK);
    normal = normalize(mix(normal, lmN0, mlK));
    lmScanMask = mix(lmScanMask, scan, mlK); lmOcc = mix(lmOcc, 1.0, mlK);
    // Body and light spilling from the windows onto the shades.
    float dist = mlDist(mpp);
    vec3 spillN = vec3(0.0);
    vec3 bodyN = max(c, vec3(0.05)) * vec3(0.3, 0.31, 0.34) * (0.6 + 0.6 * (n.y * 0.5 + 0.5)) * mlSide(n) * ML_body * (1.0 + ML_obody * dist) * mlFarOff(mpp);
    // Frames of the residences: each face keeps its own tone, and pale frames stand out from dark ones.
    bool hframe = q.x > 20.0 && mc >= ${C.frame} && mc <= ${C.ribbon};
    if (hframe || (q.x > 20.0 && mc == ${C.stair})) {
      float tone = mc == ${C.frameDark} ? 0.5 : 1.0 + 0.4 * ML_edge;
      // Roof portals above the top floor stay dimmer than the frames around the windows.
      tone *= mix(1.0, ML_roof, smoothstep(125.5, 127.5, q.y));
      bodyN = mix(vec3(max(lmLum(c), 0.06)), max(c, vec3(0.06)), 0.4) * vec3(0.3, 0.3, 0.31) * mlSide(n) * tone * ML_hbody * (1.0 + ML_fbody * dist) * (0.85 + 0.3 * smoothstep(20.0, 130.0, q.y));
      if (hframe) mlKeep = mix(1.0, ML_hkeep, mlK);
    }
    if (mc >= ${C.blade} && mc <= ${C.under} && q.x < 2.0 && q.y > 9.0) {
      bool west = q.x < ${f(O.x0 + 3)}, east = q.x > ${f(O.x1 - 3)} && hz > 53.0;
      float fl = floor((q.y - 1.0) / 4.8);
      if (fl < 21.0 || fl > 22.0) {
        vec2 L = mlOffice(west || east ? q.z : q.x, fl, (q.z > ${f(MID)} ? 0.0 : 17.0) + (west ? 7.0 : east ? 3.0 : 11.0), ML_share * (q.y < 43.0 ? 0.55 : q.y > 190.0 ? ML_top : 1.0));
        spillN += mlLamp(L.y) * L.x * mix(n.y < -0.3 ? 0.08 : 0.02, n.y < -0.3 ? 0.3 : 0.12, dist * ML_ospill) * ML_gain;
      }
    }
    if (hframe && mc <= ${C.slab} && q.y > 17.5 && q.y < 126.3) {
      // Side walls and soffits of the frames beside lit rooms catch their light, so the rows carry on at a slant.
      vec3 fc = mlFace(q);
      vec3 Vh = moDir(normalize(cameraPosition - vLmWorld));
      float face_ = abs(fc.z > 0.5 ? Vh.x : Vh.z) / max(length(Vh.xz), 1e-3);
      float slant = 1.0 - smoothstep(0.3, 0.65, face_);
      bool cheek_ = abs(n.y) < 0.5 && (fc.z > 0.5 ? abs(n.z) > 0.7 : abs(n.x) > 0.7);
      float fy = (q.y - (n.y < -0.5 ? 1.0 : 0.0)) / 3.6;
      vec3 L = mlHome(vec2(floor(fc.x / 2.7), floor(fy)) + fc.y, mlHomes() * (1.0 + ML_slant * slant) * (1.0 + ML_fshare * dist));
      float band = abs(n.y) > 0.5 ? 1.0 : qCov(fy, ML_lo + 0.05, 0.88, mpp / 3.6);
      float nearK = n.y < -0.5 ? 0.06 : cheek_ ? 0.05 + 0.5 * slant : 0.02;
      float farK = ML_cheek * (cheek_ ? 1.0 : n.y < -0.5 ? 0.6 : ML_front);
      vec3 e2 = L * band * mix(nearK, max(nearK, farK), dist) * ML_hgain;
      spillN += e2 / (1.0 + max(e2.r, max(e2.g, e2.b)) * 0.4);
    }
    mlAdd = (q.x > 20.0 ? bodyN * mlHold(ML_holdB) + spillN * mlHold(ML_hold) : (bodyN * mlHold(ML_holdO * 1.3) + spillN * mlHold(ML_holdO))) * night; mlAo = 1.0;
  } else if (role == 6) {
    vec3 c = vLmColor.rgb * 0.7 * (1.0 - 0.3 * max(qCov(q.x / 1.5, -0.01, 0.01, px / 1.5), qCov(q.z / 3.0, -0.005, 0.005, px / 3.0)));
    diffuseColor.rgb = mix(diffuseColor.rgb, c, mlK);
    normal = normalize(mix(normal, lmN0, mlK));
    lmOcc = mix(lmOcc, 1.0, mlK); lmScanMask = mix(lmScanMask, 0.1, mlK);
    mlAdd = vec3(0.015) * ML_body * night * mlHold(ML_holdB); mlAo = 1.0;
  } else if (role == 0 && t7.x < -3.5) {
    diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(1.0), vec3(1.2, 1.0, 0.85), ML_warm), mlK);
    if (t5.z > 0.0) {
      totalEmissiveRadiance *= 1.0 - mlK;
      if (t5.z < 4.0) {
        vec2 hg = vLmUv / vec2(2.7, t5.z);
        mlAdd = mlHome(floor(hg) + t4.y, ML_homeShare) * qCov(hg.x, 0.2, 0.8, px / 2.7) * qCov(hg.y, 0.3, 0.85, px / t5.z) * 0.5 * ML_hgain * night;
      } else {
        vec2 L = mlOffice(vLmUv.x, floor(vLmUv.y / t5.z), t4.y, ML_share * 0.8);
        mlAdd = mlLamp(L.y) * L.x * qCov(vLmUv.y / t5.z, 0.25, 0.75, px / t5.z) * 0.4 * ML_gain * night;
      }
    }
    mlAdd = mlAdd * mlHold(t5.z < 4.0 ? ML_hold : ML_holdO) + diffuseColor.rgb * 0.3 * ML_body * night * mlHold(ML_holdB); mlAo = 1.0;
  }
} else if (mlK > 0.0 && !mlDone && moC <= 10) {
  totalEmissiveRadiance *= 1.0 - mlK;
}
`;

export const LIGHT_LIT = /* glsl */`
if (mlKeep < 1.0 || mlAo > 0.5) {
  reflectedLight.directDiffuse *= mlKeep; reflectedLight.indirectDiffuse *= mlKeep;
  reflectedLight.directSpecular *= mlKeep; reflectedLight.indirectSpecular *= mlKeep;
  totalEmissiveRadiance = totalEmissiveRadiance * mlKeep + mlAdd * lmDisplay() * uLmGlow * lmCalmGain() * mix(1.0, mix(0.7, 1.0, clamp(lmAO, 0.0, 1.0)), mlAo);
}
`;
