// Evening light of Guoco Tower: office floors lit bay by bay, lit end walls, the hotel's top band and sparse homes.
// It replaces the tower's own light after dusk and leaves daylight as it was.
import { FIT_BODY, FIT_GLASS, FIT_SPILL } from './guoco-fit';
import { HOTEL, OF, RF, Y } from './plan';

const f = (v: number) => v.toFixed(4);

// gain, band height, warmth, end-wall light
const GL_A = [1.6, 0.56, 0.4, 0.85];
// body reflection, home gain, hotel gain
const GL_B = [1.3, 1.5, 0.9, 0];
// spill, standby light in dark bays, facade lines, column width
const GL_C = [0.03, 0.2, 1.0, 1.4];
const v4 = (a: number[]) => `vec4(${a.map(f).join(', ')})`;

// Office floors from the top down, twelve cells from east to west: a narrow corner bay, five bays of two cells and
// the other corner. 0 dark … 3 full. The first plan follows the floors seen lit from Maxwell Road in the evening.
const LATE = [
  '233333333322',
  '211001110022',
  '333333333322',
  '122112200000',
  '000022110011',
  '000000012222',
  '100223333222',
  '333333333322',
  '000000001122',
  '233223333332',
  '233023333322',
  '002200000000',
  '100001100112',
  // below the mid band
  '333333333322',
  '333113333322',
  '233233233221',
  '333323333320',
  '123222233332',
  '000000100221',
  '113312332222',
  '113300133222',
  '222232022111',
  '232112000221',
  '232333300221',
  '333323321000',
  '022000022110',
  '222333333222',
  '333332233332',
  '100110000220',
  '333333322332',
  '222223333002',
];
// The second follows a busier early evening.
const DUSK = [
  '333333333333',
  '333333333333',
  '333333333332',
  '232333233322',
  '000000000330',
  '000000011222',
  '233122223333',
  '333333333333',
  '233330033333',
  '333333333311',
  '100333333333',
  '211003311222',
  '111002211222',
  '333333333333',
  '333333333333',
  '333220033333',
  '233333233333',
  '233003333333',
  '333333333333',
  '222332233222',
  '122222222222',
  '333333333333',
  '222223300110',
  '333333333333',
  '233333300333',
  '333113333333',
  '100330000220',
  '100000033332',
  '333333322333',
  '233330033333',
  '222333333333',
];
const pack = (rows: string[]) => [...rows].reverse().map((r) => [...r].reduce((m, c, i) => m + (Number(c) << (i * 2)), 0));
const PLAN = [...pack(LATE), ...pack(DUSK)];

const HOT_TOP = HOTEL.y0 + Math.floor((HOTEL.top - HOTEL.y0) / HOTEL.f) * HOTEL.f;

export const GL_PARS = /* glsl */`
const vec4 GLK_A = ${v4(GL_A)}, GLK_B = ${v4(GL_B)}, GLK_C = ${v4(GL_C)};
const int GL_PLAN[${PLAN.length}] = int[${PLAN.length}](${PLAN.join(', ')});
float glBody = 1.0;
vec3 glSheen = vec3(0.0);
float glOn() { return smoothstep(0.15, 0.6, uLmNight); }
// Office floor index and height within it; floors 0..17 below the mid band, 18..30 above.
vec2 glFloor(float y) {
  float k = y < ${f(Y.mid0)} ? (y - ${f(Y.base)}) / ${f(OF)} : 18.0 + (y - ${f(Y.mid1)}) / ${f(OF)};
  return vec2(clamp(floor(k), 0.0, 30.0), fract(k));
}
float glLevel(float fl, float h) {
  int c = int(clamp(h, 0.0, 11.0)) * 2;
  float a = float((GL_PLAN[int(fl)] >> c) & 3) / 3.0, b = float((GL_PLAN[int(fl) + 31] >> c) & 3) / 3.0;
  float l = lmH(vec2(floor(fl / 3.0), 8.0)) < 0.6 ? max(b, a * 0.67) : max(a, b * 0.34);
  // Dark bays keep a share of standby light so that no stretch of the tower goes black.
  float r = lmH(vec2(floor((h + 1.0) / 2.0) + 3.0, fl * 2.7));
  return max(l, GLK_C.y * (r < 0.6 ? 0.0 : 0.8 + 0.8 * r));
}
// Mean level of one end of a floor.
float glEnd(float fl, bool west) {
  float o = west ? 9.0 : 0.0;
  return (glLevel(fl, o) + glLevel(fl, o + 1.0) + glLevel(fl, o + 2.0)) / 3.0;
}
vec3 glTone(float fl, float r) {
  float t = lmH(vec2(floor(fl / 2.0) * 1.7, 4.0)) * 0.7 + r * 0.3;
  vec3 cool = mix(vec3(0.92, 0.97, 1.0), vec3(1.0, 0.99, 0.95), t);
  vec3 warm = mix(vec3(1.0, 0.95, 0.84), vec3(1.0, 0.86, 0.7), t);
  return mix(cool, warm, GLK_A.z);
}
// Light across one storey: brightest under the ceiling, broken by desks below. fy in 0..1, w filter width.
float glProfile(float fy, float w) {
  float top = 0.86, bot = top - GLK_A.y;
  float band = gCov(fy, bot, top, w);
  float v = clamp((fy - bot) / GLK_A.y, 0.0, 1.0);
  float aa = 1.0 - smoothstep(0.15, 0.5, w);
  float grad = mix(0.8, 0.45 + 0.75 * smoothstep(0.0, 0.75, v), aa);
  return band * grad;
}
// One office pane. x in metres along the face, fy in the storey, w filter in metres.
float glOffice(float x, float fl, float fy, vec2 w, float lvl, float bayW, float seed) {
  float wy = w.y / ${f(OF)};
  float prof = glProfile(fy, wy);
  float bx = x / bayW;
  float cw = 0.55 * GLK_C.w / bayW;
  float col = gCov(bx, -cw, cw, w.x / bayW);
  float mull = gCov(x / 1.5, -0.04, 0.04, w.x / 1.5);
  float aa = 1.0 - smoothstep(0.6, 2.2, w.x);
  float v = clamp((fy - (0.86 - GLK_A.y)) / GLK_A.y, 0.0, 1.0);
  float detail = 0.85;
  if (aa > 0.0) {
    float pane = lmH(vec2(floor(x / 1.5) + seed, fl * 3.1));
    float pair = lmH(vec2(floor(x / 3.0) + seed * 2.0, fl * 1.3 + 7.0));
    // desks, cabinets and partitions standing against the glass
    float cx = x / 2.2 + lmH(vec2(fl, seed)) * 5.0;
    float k = lmH(vec2(floor(cx), fl + seed));
    float hgt = (0.1 + 0.55 * k * k) * GLK_C.y;
    float clutter = (1.0 - smoothstep(hgt - 0.08, hgt + 0.08, v)) * gIn(fract(cx), 0.1, 0.85, w.x / 2.2);
    float post = step(0.9, k) * gIn(fract(cx), 0.3, 0.7, w.x / 2.2);
    float blind = step(0.82, pair) * smoothstep(0.45, 0.55, v);
    detail = (0.62 + 0.62 * pair) * (0.88 + 0.24 * pane);
    detail *= 1.0 - 0.7 * max(clutter, post);
    detail *= 1.0 - 0.45 * blind;
    // ceiling fittings
    detail += 0.35 * gCov(x / 3.0, 0.2, 0.7, w.x / 3.0) * gIn(v, 0.78, 0.95, wy / GLK_A.y);
    detail = mix(0.85, detail, aa);
  }
  float l = lvl * lvl * 0.5 + lvl * 0.5;
  return l * prof * detail * (1.0 - 0.92 * col) * (1.0 - 0.6 * mull);
}
`;

/** Runs inside the curtain branch after `em` is known. */
export const GL_CURTAIN = /* glsl */`
float glK = glOn();
if (glK > 0.0 && q.y > 28.0) {
  float sd = t4.y;
  vec3 e = em / max(gate, 1e-4);
  float g2 = uLmNight * uLmGlow * K * vLmInfo.y;
  bool mine = true;
  if (homes < 0.5 && lit > 0.0 && gfLoaded()) {
${FIT_GLASS}    glBody = GLK_B.x;
  } else if (homes < 0.5 && lit > 0.0) {
    vec2 F = glFloor(q.y);
    float fl = F.x, fy = F.y;
    if (abs(sd - 23.0) < 0.5) {
      // End walls: the same floors carry round the corner, dimmer and broken by the fins.
      bool west = q.x < 0.0;
      float seg = floor((q.z + 30.0) / 7.5);
      float r = lmH(vec2(seg, fl * 1.9));
      float lvl = glEnd(fl, west);
      if (q.z > 5.0) lvl = glEnd(mod(fl + 9.0, 31.0), west);
      lvl *= r < 0.2 ? 0.0 : 0.6 + 0.5 * r;
      float o = glOffice(q.z + 30.0, fl, fy, fw, lvl, 7.5, 31.0);
      float fin = gCov(g.x, -0.12, 0.12, w.x);
      e = glTone(fl, r) * o * (1.0 - 0.8 * fin) * GLK_A.x * GLK_A.w;
      e += glTone(fl, r) * lvl * GLK_C.x * 0.5;
    } else if (lit < 0.6) {
      // Slot between the blocks.
      float r = lmH(vec2(floor(uv.x / 4.8), fl));
      float lvl = glEnd(fl, q.x < 0.0) * step(0.45, r);
      e = glTone(fl, r) * glProfile(fy, fw.y / ${f(OF)}) * lvl * GLK_A.x * 0.4;
    } else {
      bool south = n.z > 0.5;
      float pf = south ? mod(fl + 11.0, 31.0) : fl;
      float x = south ? q.x + 30.0 : 30.0 - q.x;
      // five bays of 10.4 m between corner bays of 4 m
      float bx = (x - 4.0) / 10.4;
      float h = clamp(floor(bx * 2.0) + 1.0, 0.0, 11.0);
      float lvl = glLevel(pf, h);
      float r = lmH(vec2(floor((h + 1.0) / 2.0), pf + 3.0));
      lvl *= (0.7 + 0.4 * r) * (0.8 + 0.35 * lmH(vec2(pf, 19.0)));
      float o = glOffice(x - 4.0, pf, fy, fw, lvl, 10.4, south ? 17.0 : 5.0);
      vec3 tone = glTone(pf, r);
      e = tone * o * GLK_A.x;
      // light spilling onto the spandrel and faint standby light on dark floors
      float sp = gCov(fy, 0.86, 1.0, fw.y / ${f(OF)}) * 0.6 + gCov(fy, 0.1, 0.86 - GLK_A.y, fw.y / ${f(OF)});
      e += tone * lvl * sp * GLK_C.x;
    }
    glBody = GLK_B.x;
  } else if (abs(sd - 51.0) < 0.5) {
    if (q.y < 120.0) {
      // Mid band of the north face: a few dim bays behind the columns.
      float x = 30.0 - q.x, b = floor((x - 3.2) / 8.93), bx = fract((x - 3.2) / 8.93);
      float r = lmH(vec2(b, 77.0));
      float lvl = b == 1.0 ? 0.45 : b == 4.0 ? 0.4 : 0.15;
      float fy = (q.y - ${f(Y.mid0)}) / 6.0;
      float o = glOffice(x, 40.0, clamp(fy * 1.1, 0.0, 1.0), fw, lvl, 8.93, 9.0);
      e = glTone(12.0, r) * o * GLK_A.x * 0.8 * gIn(bx, 0.08, 0.92, 0.05);
    } else {
      // Walkways of the residential breaks: a thin warm line broken into cells.
      float c = floor(uv.x / 3.0), r = lmH(vec2(c, floor(q.y / 10.0)));
      float lvl = r < 0.2 ? 0.2 : 0.55 + 0.55 * r;
      float prof = gIn(uv.y, 1.6, 3.6, fw.y) * (0.6 + 0.6 * smoothstep(1.6, 3.4, uv.y));
      e = vec3(1.0, 0.86, 0.7) * lvl * prof * gIn(fract(uv.x / 3.0), 0.06, 0.94, fw.x / 3.0) * GLK_B.y * 0.8;
    }
  } else if (abs(sd - 17.0) < 0.5) {
    // Hotel: scattered warm rooms, with the top floors lit across.
    float fl = floor((q.y - ${f(HOTEL.y0)}) / ${f(HOTEL.f)}), fy = fract((q.y - ${f(HOTEL.y0)}) / ${f(HOTEL.f)});
    float x = abs(n.x) > 0.5 ? q.z : q.x;
    float rm = floor(x / 4.0), rx = fract(x / 4.0);
    float r = lmH(vec2(rm, fl * 2.3 + 1.0)), r2 = lmH(vec2(rm + 9.0, fl));
    float top = step(${f(HOT_TOP - 3 * HOTEL.f - 0.1)}, q.y);
    float p = mix(0.24 + 0.14 * lmH(vec2(fl, 3.0)), 0.85, top);
    float on = step(r, p);
    float aa = 1.0 - smoothstep(1.5, 4.0, fw.x);
    float win = gCov(x / 4.0, 0.1, 0.9, fw.x / 4.0) * gCov(fy, 0.22, 0.82, fw.y / ${f(HOTEL.f)});
    float curt = mix(1.0, 0.45, step(0.5, r2) * gIn(rx, 0.1, 0.1 + 0.5 * r2, 0.05) * aa);
    vec3 tone = mix(vec3(1.0, 0.8, 0.58), vec3(1.0, 0.9, 0.78), r2);
    tone = mix(tone, vec3(1.0, 0.9, 0.78), top * 0.7);
    float lvl = mix(0.6 + 0.7 * r2, 0.9, top);
    e = tone * mix(p * 0.8, on * lvl, aa) * win * curt * (0.7 + 0.5 * smoothstep(0.2, 0.8, fy)) * GLK_B.z;
    glBody = GLK_B.x;
  } else if (homes > 0.5 && q.y > ${f(Y.office - 1)} && q.y < ${f(Y.res1 + 0.5)}) {
    // Homes: few, small and mostly pale windows.
    float x = abs(n.x) > 0.5 ? q.z : q.x;
    float fl = floor((q.y - ${f(Y.res0)}) / ${f(RF)}), fy = fract((q.y - ${f(Y.res0)}) / ${f(RF)});
    float rm = floor(x / 3.2), rx = fract(x / 3.2);
    float grp = lmH(vec2(floor(x / 9.6), fl * 1.3 + (n.z > 0.5 ? 50.0 : 0.0)));
    float r = lmH(vec2(rm, fl * 3.7 + 11.0)), r2 = lmH(vec2(rm + 5.0, fl + 2.0));
    float on = step(grp, 0.34) * step(r, 0.62);
    float aa = 1.0 - smoothstep(1.5, 4.0, fw.x);
    float win = gCov(x / 3.2, 0.15, 0.85, fw.x / 3.2) * gCov(fy, 0.3, 0.8, fw.y / ${f(RF)});
    vec3 tone = r2 < 0.5 ? vec3(1.0, 0.82, 0.62) : r2 < 0.88 ? vec3(1.0, 0.94, 0.86) : vec3(0.88, 0.94, 1.0);
    float lvl = 0.5 + 0.9 * fract(r2 * 7.0);
    e = tone * mix(0.2, on * lvl, aa) * win * (0.6 + 0.6 * (1.0 - abs(rx - 0.5) * 2.0)) * GLK_B.y;
    glBody = GLK_B.x;
  } else mine = false;
  if (mine) {
    em = mix(em, e * g2, glK);
    glBody = mix(1.0, glBody, glK);
    // Unlit glazing keeps a readable body: slab lines and mullions catch the evening sky.
    float line = gCov(g.y, -0.07, 0.07, w.y);
    float mull = gCov(g.x / 2.0, -0.04, 0.04, w.x / 2.0);
    float body = (0.5 + 0.5 * smoothstep(30.0, 220.0, q.y)) * (0.85 + 0.3 * mix(0.5, r1, aa));
    vec3 sky = vec3(0.72, 0.82, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16, 0.18, 0.21) * body, vec3(0.42, 0.44, 0.47), max(line, mull * 0.6)), glK * min(GLK_C.z, 1.0) * 0.8);
    metalnessFactor = mix(metalnessFactor, metalnessFactor * 0.55, glK * min(GLK_C.z, 1.0));
    glSheen = sky * (0.004 + 0.012 * line + 0.004 * mull) * body * GLK_C.z * K * glK;
${FIT_BODY}  }
}
`;

/** Runs after the opaque branches: light caught by shades and fins, and the hotel's top band. */
export const GL_OPAQUE = /* glsl */`
float glK = glOn();
if (glK > 0.0 && role == 0 && q.y > 29.0) {
  float g2 = uLmNight * uLmGlow * K * glK;
  if (abs(q.x) < 32.5 && q.y < ${f(Y.plant + 0.5)}) {
    vec2 F = glFloor(q.y - 0.3);
    float hwid = mix(30.9, 29.8, q.y / 283.7);
    if (lmU1.z < 0.5 && abs(q.z) < 28.0 && gfLoaded()) ${FIT_SPILL}    else if (abs(q.x) > hwid - 0.05 && q.y < ${f(Y.plant)}) {
      // Fins on the end walls catch the light of the floor beside them.
      bool west = q.x < 0.0;
      vec2 G = glFloor(q.y);
      float lvl = glEnd(q.z > 5.0 ? mod(G.x + 9.0, 31.0) : G.x, west);
      float seg = floor((q.z + 30.0) / 7.5), r = lmH(vec2(seg, G.x * 1.9));
      lvl *= r < 0.2 ? 0.0 : 0.6 + 0.5 * r;
      float cheek = abs(n.z) > 0.5 ? 1.0 : 0.35;
      float out_ = clamp((abs(q.x) - hwid) / 0.6, 0.0, 1.0);
      totalEmissiveRadiance += glTone(G.x, r) * lvl * glProfile(G.y, max(fw.y, 0.3) / ${f(OF)}) * cheek * mix(1.0, 0.5, out_) * GLK_A.x * GLK_A.w * 0.55 * g2;
    } else if (n.y < -0.5 && lmU1.z < 0.5) {
      // Undersides of the sun shades.
      bool south = q.z > 5.0;
      float pf = south ? mod(F.x + 11.0, 31.0) : F.x;
      float x = south ? q.x + 30.0 : 30.0 - q.x;
      float lvl = glLevel(pf, clamp(floor((x - 4.0) / 5.2) + 1.0, 0.0, 11.0));
      totalEmissiveRadiance += glTone(pf, 0.5) * lvl * GLK_C.x * 3.0 * g2;
    } else if (lmU1.z > 0.5 && q.y < 120.0) {
      totalEmissiveRadiance *= mix(1.0, 0.25, glK);
    }
  } else if (q.x < -32.0 && q.x > -72.0 && q.z < -25.0 && q.z > -26.2 && q.y > ${f(HOT_TOP - 2 * HOTEL.f - 0.05)} && q.y < ${f(HOT_TOP + 0.05)} && n.z < -0.5) {
    // The hotel's top floors glow through the louvres.
    float fy = (q.y - ${f(HOT_TOP - 2 * HOTEL.f)}) / ${f(HOTEL.f)};
    float rows = gCov(fy * 1.5, 0.3, 0.75, fw.y / ${f(HOTEL.f / 1.5)}) * step(0.6, fy);
    float bays = gCov(q.x / 4.0, 0.08, 0.92, fw.x / 4.0);
    float r = 0.6 + 0.5 * lmH(vec2(floor(q.x / 4.0), floor(fy * 1.5)));
    totalEmissiveRadiance += vec3(1.0, 0.9, 0.8) * rows * bays * r * GLK_B.z * 0.8 * g2;
  }
}
`;

export const GL_LIT = /* glsl */`
reflectedLight.indirectSpecular *= glBody;
totalEmissiveRadiance += glSheen;
`;

/** True where the evening light fully replaces the earlier window light. */
export const GL_SKIP = `!(uLmNight >= 0.6 && q.y > 28.0 && ((homes < 0.5 && lit > 0.0) || abs(t4.y - 51.0) < 0.5 || abs(t4.y - 17.0) < 0.5 || (homes > 0.5 && q.y > ${f(Y.office - 1)} && q.y < ${f(Y.res1 + 0.5)})))`;
