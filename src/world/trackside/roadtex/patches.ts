// Substitutions that hand each road shader's asphalt and paint to the shared baked texture.
import { inkCall, placeLanes, SHADE_AT, shadeGlsl } from './glsl';

/** [find, replace]. A string must occur; a RegExp may match several variants. */
type Sub = [string | RegExp, string];
/**
 * Per-road tuning: asphalt and paint gain, grain strength and scale, yellow saturation,
 * strength of the lane structure by day and at night, red paint gain, yellow paint gain at night,
 * strength of the broad tone, paint gain at night, extra grit in the distance and, on the kit road, the share of slots holding a manhole cover.
 */
export interface Look { tar?: number; ink?: number; grain?: number; scale?: number; sat?: number; lanes?: number; lanesNight?: number; red?: number; yellowNight?: number; tone?: number; covers?: number; inkNight?: number; far?: number }
export interface Host extends Look {
  /** Materials this applies to. */
  names: string[];
  /** Declaration the shared GLSL goes in front of. */
  head: string;
  subs: Sub[];
  /** Needs none of the shared GLSL. */
  own?: boolean;
}

const after = (a: string, b: string): Sub => [a, `${a}\n${b}`];
const before = (a: string, b: string): Sub => [a, `${b}\n${a}`];

const ink = (c: string) => `rtInk(${c})`;

/** The kit road per track. Narrow, well-kept streets get finer and quieter grain. */
export const KIT_LOOK: Record<string, Look> = {
  'river-run': { grain: 0.85, scale: 0.9, far: 0.6, sat: 1.1, lanes: 1.0, tone: 1.4, covers: 0.35 },
  'chinatown-sprint': { tar: 0.94, grain: 0.95, far: 0.6, scale: 0.9, ink: 0.85, lanesNight: 1.5, yellowNight: 0.8, covers: 0.35 },
  'skyline-glide': { grain: 0.9, far: 0.1, ink: 0.95, sat: 1.15, lanes: 1.0, tone: 1.15, covers: 0.35 },
  'marina-night': { grain: 1.0, far: 0.3, ink: 1.3, lanesNight: 1.2, red: 0.8, tone: 1.1, covers: 0.35 },
};

const RUNOFF_A = 'smoothstep(0.3, 0.6, vExt.y) * smoothstep(-0.6, -0.1, grit + 0.2);\n  alb = mix(alb, pc2 * (0.85 + grit * 0.6), cover * 0.85);';

const KIT: Host = {
  names: ['trackside-scan-road'], head: 'uniform sampler2D uWear;', covers: 0.35,
  subs: [
    // The kit shader has no spare sampler: the baked texture takes the place of both tarmac scans.
    ['uniform sampler2D uScanA, uScanD, uRub;', `uniform sampler2D uRub;
#define uScanA 0
#define uScanD 1\n`],
    ['vec4 tsLight; vec4 tsAux;', `vec4 rtScan(int m, vec2 uv, vec2 x, vec2 y) { return m == 0 ? vec4(vec3(uMean * (1.0 + rtGrit())), 1.0) : vec4(rtBump() * 0.5 + 0.5, 0.82, 0.92); }
vec4 rtScanLod(int m, vec2 uv, float l) { return vec4(vec3(uMean * (1.0 + rtS.z * 0.08)), 1.0); }
vec4 tsLight; vec4 tsAux;`],
    [/textureGrad\(uScan([AD]),/g, 'rtScan(uScan$1,'],
    [/textureLod\(uScan([AD]),/g, 'rtScanLod(uScan$1,'],
    after('tsSheen = 0.6;', 'rtBegin(p, gx, gy, uNight);'),
    // The host's value noise gives way to the baked tone.
    ['float broad = tsN(vW.xz / 34.0) * 0.6 + tsN(mat2(0.8, 0.6, -0.6, 0.8) * vW.xz / 9.0 + 7.1) * 0.4;\nfloat mid = tsN(vW.xz / 2.3 + 3.3);', 'float broad = 0.5 + 0.18 * rtS.z, mid = 0.5 + 0.15 * rtS.z;'],
    ['float fib = rub > 0.01 ? tsN(vec2(d * 3.0, t * 0.45)) * 0.7 + mid * 0.3 : 0.5;', 'float fib = mid;'],
    ['float fib = tsN(vec2(d * 5.0, t * 0.6)) * 0.55 + tsN(vec2(d * 1.7, t * 0.3) + 5.0) * 0.45;', 'float fib = mid;'],
    // The shared sample already holds the aggregate.
    [/vec2 o1 = bl0 < 1\.0 \? oa : ob;\s*scan = rtScan[\s\S]*?dat = mix\(dat, db, bl\);\s*\}/,
      'scan = vec3(1.0 + rtGrit()); dat = vec4(rtBump() * 0.5 + 0.5, 0.82 - rtG * 0.03, clamp(0.92 + rtG * 0.1, 0.6, 1.0));'],
    [/vec3 scan2 = rtScan\(uScanA,[^;]*;\s*tsGrit = dot\(scan \* mix\(vec3\(1\.0\), scan2, 0\.55\), vec3\(0\.333\)\) - 1\.0;/, 'tsGrit = grit;'],
    [/float g2 = dot\(rtScan\(uScanA,[^;]*;/, 'float g2 = 0.0;'],
    [/vec3 scan2 = rtScan\(uScanA,[^;]*;/, 'vec3 scan2 = vec3(1.0);'],

    // Plain kit tarmac.
    ['alb = base * mix(vec3(1.0), scan, mot) * (0.8 + 0.4 * broad) * (0.93 + 0.14 * mid) * (1.0 + 0.1 * mot * tsMottle(d, t));', `alb = base * rtTarOf(base) * rtLanesAt(d + hw, 3.4, floor(2.0 * hw / 3.4), onRoad * max(0.6, rtQk));
  if (id <= 1 && rtLane > 0.0 && edgeD > 1.5) alb *= rtLid(rtLidAt(rtQ, rtQw), aa2 * 0.85);`],
    ['ln *= (0.92 - 0.55 * worn) * mix(1.0, smoothstep(-0.6, -0.1, grit + 0.25 - worn * 0.7), closeF) * (1.0 - 0.5 * rub);\n  alb = mix(alb, uLine * (0.9 + grit * 0.5), ln);',
      'if (ln > 0.0) { ln *= rtCover(0.0); alb = mix(alb, rtInkLine(), ln); }'],
    [RUNOFF_A, 'smoothstep(0.3, 0.6, vExt.y);\n  if (cover > 0.0) alb = mix(alb, rtRunoff(pc2), cover * 0.9);'],

    // Chase finish.
    [/float w0 = tsN\([^;]*;\s*float m0 = tsN\([^;]*;\s*float m1 = [^;]*;\s*float lay = tsN\([^;]*;/, 'float w0 = broad, m0 = mid, m1 = 0.5 + rtS.x, lay = 0.5 + 0.3 * rtS.y;'],
    ['float dl = d - vMat.z * 0.8 + (tsN(vec2(t / 35.0, 8.0)) - 0.5) * 1.0;', 'float dl = d - vMat.z * 0.8 + rtS.z * 0.25;'],
    ['alb = base * hue * tone * (1.0 + g);', 'alb = base * hue * mix(1.2, 1.1, uNight) * (1.0 + L.x * mix(0.25, 0.14, uNight)) * rtTarOf(base * mix(1.2, 1.1, uNight)) * rtLanesAt(d + hw, 3.6, 99.0, onRoad * max(0.2, rtQk));'],
    // Off the lanes the circuit keeps one broad band of rubber along the racing line.
    ['float wear = clamp((band * 0.6 + paths * 0.3 + rubRaw * 0.55) * breakup, 0.0, 1.0) * onRoad;', 'float wear = clamp((band * 0.8 + paths * 0.1 + rubRaw * 0.55) * breakup, 0.0, 1.0) * onRoad;'],
    ['float ln = tsBand(edgeD - 0.45 + grit * 0.006, 0.14, max(aa2.x * 0.6, 0.004));', 'float ln = tsBand(edgeD - 0.45 + grit * 0.008, 0.14, max(aa2.x * 0.6, 0.008));'],
    ['ln *= (0.97 - 0.2 * worn) * (1.0 - 0.3 * rub);\n  alb = mix(alb, uLine * (0.95 + grit * 0.25), ln);', 'if (ln > 0.0) { ln *= rtCover(0.0); alb = mix(alb, rtInkLine(), ln); }'],
    ['rgh = mix(rgh, 0.55, ln); retro = max(retro, ln * 0.6); bmp *= 1.0 - ln * 0.8;', 'rgh = mix(rgh, 0.7, ln); retro = max(retro, ln * 0.5); bmp *= 1.0 - ln * 0.4;'],

    // Rebuilt street.
    ['vec3 c = tar * (1.0 + g * 0.75) * (0.93 + 0.14 * broad) * (0.97 + 0.06 * mid);', 'vec3 c = tar * rtTarOf(tar);'],
    ['rt = pa * 0.25;', 'rt = pa * (pr > max(pw, py) ? 0.25 : rtU[8].y);'],
    ['float ro = clamp(0.86 + (broad - 0.5) * 0.08 + (mid - 0.5) * 0.04, 0.75, 0.95);', 'float ro = clamp(0.88 + rtRough(), 0.75, 0.95);'],
    ['float wheel = exp(-sq((abs(lc) - 0.85) / 0.4));\n          c *= 1.0 - 0.11 * wheel;\n          ro -= 0.1 * wheel;',
      'float wheel = exp(-sq((abs(lc) - 0.85) / 0.4));\n          ro -= 0.05 * wheel;'],
    // Traffic carries on through junctions and other stretches left without lane paint.
    ['bool inLanes = u > 0.0 && u < gw;\n      if (open < 0.5) {', `bool inLanes = u > 0.0 && u < gw;
      if (inLanes) {
        c *= rtLanes(lc, lw, lane, 1.0);
        vec2 o2 = rtLidAt(rtQ, rtQw);
        if (o2.x < 1.0 && stBit(F, 16384.0) < 0.5) {
          // Drop covers that a change in the street layout would cut.
          float cs = s - o2.y;
          int r0c = max(int((cs - 1.0) / uStreetN.y), 0), r1c = min(int((cs + 1.0) / uStreetN.y) + 1, int(uStreetN.x) - 1);
          vec4 A0c = stAt(0, r0c), A1c = stAt(0, r1c), B0c = stAt(1, r0c), B1c = stAt(1, r1c);
          // Flags 32, 64 and 16384: lane direction, concrete.
          if (min(A0c.w, A1c.w) > 0.0 && A0c.z == A1c.z && abs(A0c.x - A1c.x) < 0.5 && B0c.xy == B1c.xy && ((int(B0c.z) ^ int(B1c.z)) & 16480) == 0) {
            c *= rtLid(o2, aa); ro = mix(ro, 0.7, rtIron); bm *= 1.0 - rtIron;
          }
        }
      }
      if (open < 0.5) {`],
    // Softer paint edges.
    ['vec2 aa = max(aa2 * 0.75, vec2(0.004));', 'vec2 aa = max(aa2 * 0.85, vec2(0.012));'],
    // The shared repairs and covers replace the street's own.
    ['if (hs < 0.16 && dist < 90.0) {', 'if (false) {'],
    // Grime gathers along the gutter.
    ['if (inside < 1.0', 'c *= 1.0 - 0.16 * (1.0 - smoothstep(0.1, 1.3, inside)) * step(-0.5, inside);\n        if (inside < 1.0'],
    // The flush divider between carriageways takes the same finish as the road.
    ['c = mix(c, vec3(0.13, 0.128, 0.124) * (1.0 + g * 0.4), pv);', 'c = mix(c, tar * 1.08 * rtTarOf(tar), pv);'],
    // Hatching wears harder than lane lines.
    ['pw = max(tsBand(e - 0.08, 0.07, aa.x), S7.w > 0.5 ? 0.0 : hatch * 0.8)', 'rtAge = hatch > 0.0 ? 0.22 : 0.0;\n          pw = max(tsBand(e - 0.08, 0.07, aa.x), S7.w > 0.5 ? 0.0 : hatch * 0.8)'],
    ['pw = max(pw, max(max(tsBand(e - h0, 0.07, aa.x), tsBand(e - h1, 0.07, aa.x)), hs2));', 'pw = max(pw, max(max(tsBand(e - h0, 0.07, aa.x), tsBand(e - h1, 0.07, aa.x)), hs2)); if (hs2 > 0.0) rtAge = 0.22;'],
    ['float wear = (0.92 - 0.18 * smoothstep(0.55, 0.95, mid)) * (1.0 - 0.3 * rub);\n      wear *= mix(1.0, smoothstep(-0.7, -0.2, g + 0.1), closeF);',
      'float wear = 1.0;'],
    // Evaluated here so markings joined in just before this line are weathered too.
    ['c = max(edge, hatch) * along;', 'c = max(edge, hatch) * along; if (hatch * along > 0.0) rtAge = 0.3;'],
    ['c = sdDash(q.y + q.x * 0.8, A.w, 0.5, max(aa.x, aa.y)) * tsBand(q.x, hu, aa.x) * tsBand(q.y, hs, aa.y);', 'c = sdDash(q.y + q.x * 0.8, A.w, 0.5, max(aa.x, aa.y)) * tsBand(q.x, hu, aa.x) * tsBand(q.y, hs, aa.y); if (c > 0.0) rtAge = 0.3;'],
    ['float pa = clamp(max(pw, max(py, pr)), 0.0, 1.0) * wear * keep;', 'float pa = clamp(max(pw, max(py, pr)), 0.0, 1.0) * wear * keep;\n      if (pa > 0.0) pa *= rtCover(rtLane);'],
    ['c = mix(c, pc * (0.95 + g * 0.25), pa);\n      ro = mix(ro, 0.62, pa); bm *= 1.0 - 0.6 * pa;', 'if (pa > 0.0) c = mix(c, rtInkK(pr > max(pw, py) ? 4 : py > pw ? 2 : 0, rtLum(pc)), pa);\n      ro = mix(ro, 0.72, pa); bm *= 1.0 - 0.35 * pa;'],
    ['float edgeL = tsBand(edgeD - 0.22, 0.16 + aa.x * 0.3, aa.x) * lim * 0.92;\n      c = mix(c, uLine * (0.95 + g * 0.3), edgeL);\n      ro = mix(ro, 0.58, edgeL);',
      'float edgeL = tsBand(edgeD - 0.22 + g * 0.008, 0.16 + aa.x * 0.3, aa.x + 0.006) * lim;\n      if (edgeL > 0.0) { rtPainted = 1.0; c = mix(c, rtInkLine(), edgeL * 0.97); }\n      ro = mix(ro, 0.7, edgeL);'],
    ['smoothstep(0.3, 0.6, vExt.y) * smoothstep(-0.6, -0.1, g + 0.2);\n      c = mix(c, pc2 * (0.85 + g * 0.6), cover * 0.85);',
      'smoothstep(0.3, 0.6, vExt.y);\n      if (cover > 0.0) c = mix(c, rtRunoff(pc2), cover * 0.9);'],

    // Decks: the same paint finish. Kerbs, drains and joints stay as the decks drew them.
    ['float wear = w * (0.9 - 0.3 * rub) * (0.82 + 0.3 * mid);', 'float wear = w;'],
    ['wear *= mix(1.0, dkSat((g + 0.75) * 2.2), closeF);', ''],
    ['float paint = 0.0, lanes = K.x; vec3 pc = ST_WHITE;', 'float paint = 0.0, lanes = K.x; vec3 pc = ST_WHITE; bool rtOwn = false; aa = max(aa2 * 0.85, vec2(0.012));'],
    ['if (lim > paint) { paint = lim; pc = circuit ? ST_WHITE : uLine; }', 'if (lim > paint) { paint = lim; pc = circuit ? ST_WHITE : uLine; rtOwn = !circuit; }'],
    ['alb = mix(alb, col * (0.95 + g * 0.4 + (mid - 0.5) * 0.16), a);\n      rgh = mix(rgh, 0.66, a);', 'alb = mix(alb, rtRunoff(col), a);\n      rgh = mix(rgh, 0.7, a);'],
    ['paint = min(paint * wear, 1.0);\n    alb = mix(alb, pc * (0.95 + g * 0.3), paint); rgh = mix(rgh, 0.58, paint); retro = max(retro, paint * 0.45); bmp *= 1.0 - 0.6 * paint;',
      'paint = min(paint * wear, 1.0) * rtCover(lanes > 0.5 ? rtLane : 0.0);\n    alb = mix(alb, rtOwn ? rtInkLine() : rtInkK(pc == ST_YELLOW ? 2 : 0, rtLum(pc)), paint); rgh = mix(rgh, 0.72, paint); retro = max(retro, paint * max(0.45, rtU[8].y)); bmp *= 1.0 - 0.35 * paint;'],

    // Raffles stretch.
    ['alb = tar * (1.0 + g) * (0.95 + 0.1 * broad) * (0.98 + 0.04 * mid) * (1.0 + drift * 0.8);', 'alb = tar * 0.96 * rtTarOf(tar);'],
    ['alb *= 0.97 + 0.06 * tsH2(vec2(pass, floor((t + pass * 37.0) / 120.0)));', 'alb *= rtLanesAt(TM_L - d, TM_W, 4.0, 0.8);'],
    ['* 0.8 + wheel * 0.45)', '* 0.85 + wheel * 0.15)'],
    ['cover *= mix(0.75, 1.0, chip) * (1.0 - 0.2 * rub);\n    alb = mix(alb, pc * tmWear.w * (1.0 + g * 0.4), cover);', 'cover *= rtCover(wheel);\n    alb = mix(alb, rtInk(pc * tmWear.w) / rtC.w * mix(vec3(1.0), c.r > max(c.g, c.b) ? pc.g > pc.r * 0.4 ? vec3(1.8, 1.8, 1.2) : vec3(1.3, 1.0, 1.0) : vec3(1.5), rtN), cover);'],

    // Supertree shore asphalt.
    [/alb = tar \* tone \* \(1\.0 \+ fine \* 0\.45 \+ g0 \* 0\.35\);/, 'alb = tar * tone * rtTarOf(tar);'],
    [/ln \*= \(0\.95 - 0\.4 \* smoothstep\(0\.5, 0\.85, mid \+ fine \* 0\.4\)\) \* \(1\.0 - 0\.4 \* wear\);\s*alb = mix\(alb, (vec3\([^)]*\)) \* \(1\.0 \+ fine \* 0\.3\), ln\);/,
      'if (ln > 0.0) { ln *= rtCover(0.0); alb = mix(alb, rtInk($1), ln); }'],
  ],
};

const DECAL: Host = {
  names: ['trackside-decal'], head: 'vec3 tsBump(',
  subs: [
    after('vec4 mac = texture(uMacro, vW.xz / 11.0);', 'rtBegin(vW.xz, dFdx(vW.xz), dFdy(vW.xz), uNight);'),
    ['alpha = a * wear * vMat.w;\nif (alpha < 0.01) discard;\nalb *= 0.95 + (g1.r - 0.47) * 0.5;',
      `if (retro > 0.0 && a > 0.0) { wear = rtCover(0.0) * (k == 10 ? 0.4 + 0.6 * wear : 1.0); alb = mix(alb, rtInk(alb), 0.6); rgh = max(rgh, 0.72); }
alpha = a * wear * vMat.w;
if (alpha < 0.01) discard;`],
  ],
};

const OVERLAY: Host = {
  names: ['trackside-overlay'], head: 'vec3 tsBump(',
  subs: [
    ['ln *= 0.5 + 0.5 * mix(0.8, chip, 1.0 - smoothstep(25.0, 120.0, dist));', 'rtBegin(tuv, dFdx(tuv), dFdy(tuv), uNight);\nif (ln > 0.0) ln *= rtCover(0.0);'],
    ['alb = mix(alb, uLine * (0.85 + grain * 0.8), ln);', 'alb = rtInkLine();'],
  ],
};

/** Wear multiplied over a city road. */
const WEAR: Host = {
  names: ['trackside-scan-wear'], head: 'uniform sampler2D uWear;',
  subs: [
    ['vec3 m = vec3((0.98 + 0.24 * broad) * (0.95 + 0.1 * mid) * (1.0 + grit * 0.3) * (1.0 + 0.12 * tsMottle(d, t)));', 'vec3 m = 1.1 * rtTar();'],
    ['float broad = tsN(vW.xz / 23.0) * 0.6 + tsN(vW.xz / 7.0 + 7.1) * 0.4, mid = tsN(vW.xz / 2.3 + 3.3);', 'rtBegin(p, gx, gy, uNight);\n  float broad = 0.5 + 0.18 * rtS.z, mid = 0.5 + 0.15 * rtS.z;'],
  ],
};

const ESPLANADE: Host = {
  names: ['esplanade-road'], head: 'uniform highp sampler2DArray eScan;', tar: 1.04, grain: 0.95, ink: 0.82, inkNight: 1.1, sat: 0.95, red: 1.05,
  subs: [
    before('vec3 alb; float rgh; vec2 bmp', 'rtBegin(p, gx, gy, eEnv.x);'),
    [/const float T0 = 1\.9;[\s\S]*?grit = clamp\(s0\.x, -0\.7, 1\.0\);/, 'grit = rtGrit();'],
    [/mot = clamp\(eS\(1\.0,[^;]*;\s*float big = [^;]*;/, ''],
    ['alb = vec3(1.0, 0.995, 1.0) * eTune.x * max(0.35, 1.0 + (grit * 0.75 + mot * 0.35 + big * 0.7) * eTune.y);\n    alb *= 0.9 + 0.2 * n1.r;\n    rgh = 0.86 + (n2.g - 0.5) * 0.1;\n    bmp = s0.yz * eTune.z;',
      'alb = vec3(1.0, 0.995, 1.0) * eTune.x * rtTarOf(vec3(eTune.x));\n    rgh = 0.86 + rtRough();\n    bmp = rtBump() * eTune.z * 1.5;'],
    ['alb *= mix(1.0, 0.95 + 0.1 * eH(vec2(lane, floor((s + lane * 41.0) / 90.0))), inL * on);', 'alb *= rtLanesAt(u, lw, 5.0, on);'],
    ['alb *= 1.0 - 0.13 * wheel;', 'alb *= 1.0 - 0.13 * wheel * (1.0 - rtLane);'],
    [/float chip = smoothstep\(-0\.1, 0\.35,[^;]*;\s*float cover = \(0\.72 \+ 0\.28 \* chip\) \* \(0\.9 \+ 0\.1 \* n1\.b\);/, 'float cover = rtCover(wheel);'],
    ['alb = mix(alb, pc * (1.0 + grit * 0.15), pk);', 'alb = mix(alb, rtInk(pc), pk);'],
  ],
};

const CAUSEWAY: Host = {
  names: ['causeway-road'], head: 'uniform sampler2D cMap;', grain: 0.95, scale: 0.9, far: 0.9, ink: 0.72, inkNight: 1.5, tar: 0.92,
  subs: [
    [/vec4 ga = textureGrad\(cGrain[\s\S]*?vec3 alb = vec3\(0\.1, 0\.099, 0\.097\) \* rel \* \(0\.9 \+ 0\.2 \* n1\.r\) \* \(0\.94 \+ 0\.12 \* n2\.b\);/,
      'vec3 rel; float hgt; vec2 tilt; float rough;\n  rtBegin(uv, dx, dy, on);\n  rel = vec3(1.0 + rtGrit()); hgt = clamp(0.5 + rtGrit(), 0.0, 1.0); tilt = rtBump() * 0.6; rough = 0.86 + rtRough();\n  vec3 alb = vec3(0.1, 0.099, 0.097) * rtTar();'],
    ['alb *= 0.97 + 0.06 * cH(vec2(lane, 3.0));', 'alb *= rtLanes(mod(ld, 3.4) - 1.7, 3.4, lane, 0.55 - 0.55 * step(0.5, ledge));'],
    ['alb *= 1.0 - 0.07 * exp(-wp * wp / 0.12) * (0.6 + 0.8 * streak);', ''],
    ['float keep = 0.78 + 0.22 * smoothstep(0.2, 0.7, n2.a * 0.6 + hgt * 0.4);\n  keep *= 1.0 - 0.3 * rub;', 'float keep = 1.0;'],
    ['alb = mix(alb, paint * mix(vec3(1.0), rel, 0.6), cover * keep);\n  alb = mix(alb, vec3(0.58, 0.38, 0.06), yellow * keep);\n  alb = mix(alb, vec3(0.6, 0.6, 0.58), white * keep);',
      `if (max(max(white, yellow), cover) > 0.0) {
    keep = rtCover(rtWheel);
    alb = mix(alb, rtRunoff(paint), cover);
    alb = mix(alb, ${ink('vec3(0.58, 0.38, 0.06)')}, yellow * keep);
    alb = mix(alb, ${ink('vec3(0.6, 0.6, 0.58)')}, white * keep);
  }`],
  ],
};

const MERCHANT_INK: Sub = [/float fp = sqrt\(length\(gx\) \* length\(gy\)\);\s*float m = pbrNoise[\s\S]*?return vec4\(c \* \(0\.86 \+ 0\.16 \* m \+ fine \* 0\.2\), 0\.93 - 0\.4 \* chip\);/,
  'if (rtS.w < 0.0) rtBegin(p, gx, gy, rtN);\n  return vec4(rtInkK(w.b > max(w.r, w.g) ? 4 : w.g > w.r ? 2 : 0, rtLum(c)), rtCover(wheel));'];

const MERCHANT: Host = {
  names: ['merchant-road', 'merchant-paint'], head: 'vec4 stInk(', ink: 1.3, grain: 0.8, sat: 1.25, red: 1.05,
  subs: [
    MERCHANT_INK,
    [/PbrSample s0 = pbrSample\(PBR_ASPHALT_CITY[^;]*;\s*float grit = [^;]*;\s*float coarse = [^;]*;/, 'rtBegin(p, gx, gy, rtN);\n  float grit = rtGrit();'],
    ['vec3 alb = base * max(0.3, 1.0 + (grit + coarse * 0.8) * stTune.y + (mot * 0.5 + big * 0.6 + (broad - 0.5) * 0.3) * stTune.z);\n  float rgh = 0.88 + (broad - 0.5) * 0.06 + s0.dRough * 0.4;\n  stBmp = s0.normal * stTune.w;',
      'vec3 alb = base * rtTarOf(base);\n  float rgh = 0.88 + rtRough();\n  stBmp = rtBump() * stTune.w;'],
    // This stretch has its own authored wheel paths and repairs, which follow its lanes.
    ['alb *= 1.0 - 0.14 * wheel;', 'alb *= 1.04 - 0.22 * wheel;'],
    ['pbrApplyDecal(pbrDecal(rnd.y > 0.4 ? PBRD_CRACK : PBRD_OIL, cu, gx / 3.0, gy / 3.0), 0.6, alb, rgh);', 'pbrApplyDecal(pbrDecal(PBRD_OIL, cu, gx / 3.0, gy / 3.0), 0.4, alb, rgh);'],
  ],
};

const ROBINSON: Host = {
  names: ['robinson-road'], head: 'uniform sampler2D rNoise, rGrain, rLight;', inkNight: 1.15,
  subs: [
    ['vec3 alb = vec3(0.1, 0.1, 0.1) * clamp(grain, 0.65, 1.45) * (0.86 + 0.28 * n1.r);\n  float rough = 0.86 + (n2.a - 0.5) * 0.1, polish = 0.0;',
      'rtBegin(vR, dx, dy, on);\n  vec3 alb = vec3(0.1) * rtTar();\n  float rough = 0.86 + rtRough(), polish = 0.0;'],
    ['alb *= (1.0 - 0.2 * wheel * (0.5 + streak)) * (1.0 - 0.25 * oil) * (0.9 + 0.2 * streak);', 'alb *= rtLanes(lc, lw, li, max(inRob, inMc));'],
    ['alb *= 0.95 + 0.1 * rH(vec2(li, floor((s + li * 17.0) / 70.0)));', ''],
    ['float keep = 0.58 + 0.36 * smoothstep(0.2, 0.65, n2.a * 0.55 + ga.g * 0.3 + n1.b * 0.15);\n  alb = mix(alb, vec3(0.46, 0.46, 0.45), W * keep);\n  alb = mix(alb, vec3(0.62, 0.36, 0.05), Y * keep);\n  alb = mix(alb, vec3(0.4, 0.1, 0.09), Rd * keep);',
      `float keep = 0.0;
  if (max(W, max(Y, Rd)) > 0.0) {
    keep = rtCover(wheel);
    alb = mix(alb, ${ink('vec3(0.56, 0.56, 0.55)')}, W * keep);
    alb = mix(alb, ${ink('vec3(0.62, 0.36, 0.05)')}, Y * keep);
    alb = mix(alb, ${ink('vec3(0.4, 0.1, 0.09)')}, Rd * keep);
  }`],
    ['vec2 bn = (ga.ba * 2.0 - 1.0) * 0.22 * (1.0 - rPaint);', 'vec2 bn = rtBump() * 0.6 * (1.0 - 0.5 * rPaint);'],
  ],
};

const DRESS: Host = {
  names: ['dress-road', 'southbridge-road'], head: 'uniform float dEnd;', inkNight: 1.15,
  subs: [
    [/vec3 alb = (vec3\([^)]*\)) \* clamp\(sc, 0\.6, 1\.5\);\s*alb \*= 0\.84 \+ 0\.32 \* n1\.r;\s*float rough = 0\.88 \+ \(n2\.a - 0\.5\) \* 0\.12;/,
      'rtBegin(uv, dx, dy, on);\n  sc = 1.0 + rtGrit(); hgt = clamp(0.5 + rtGrit(), 0.0, 1.0); bn = rtBump() * 0.25;\n  vec3 alb = $1 * rtTarOf($1);\n  float rough = 0.88 + rtRough();'],
    ['alb *= 1.0 - 0.12 * smoothstep(0.55, 0.8, n1.b * 0.6 + n2.r * 0.4);', 'alb *= 1.04;'],
    // Scanned finish laid over the shared surface.
    ['alb = mix(alb, vec3(0.105, 0.104, 0.102) * clamp(rel, 0.45, 1.9) * (0.9 + 0.2 * n1.r) * (1.0 + 0.1 * aged), ready);', 'alb = mix(alb, vec3(0.108, 0.107, 0.105) * rtTarOf(vec3(0.108)), ready);'],
    ['bn = mix(bn, A.normal * 0.7, ready); hgt = mix(hgt, A.height, ready);', ''],
    ['alb *= mix(vec3(1.0), clamp(gA.rel, 0.6, 1.6), 0.6 * gReady);', ''],
    ['bn += gA.normal * 0.4 * gReady;', ''],
    [/(gr|rr)\.y < 0\.5 \? PBRD_CRACK : PBRD_OIL/, 'PBRD_OIL'],
    [/float keep = (?!mOn)[^;]*n2\.a[^;]*;/, 'float keep = max(yellow, white) > 0.0 ? rtCover(rtWheel) : 0.0;'],
    ['alb *= 1.0 - 0.1 * track * (0.6 + 0.6 * streak);', 'alb *= rtLanes(lf * LN, LN, floor(lane), inLanes * min(run, 1.0));'],
    // Meadows circuit.
    ['alb = vec3(0.98, 1.0, 1.02) * mOn.y * (1.0 + fine) * (0.92 + 0.16 * n1.r) * (0.96 + 0.08 * n2.r);', 'alb = vec3(0.98, 1.0, 1.02) * mOn.y * rtTarOf(vec3(mOn.y));'],
    ['alb *= (1.0 - 0.1 * wheel) * (1.0 - 0.3 * rub);', 'alb *= rtLanes(lf, LW, li, inLanes) * (1.0 - 0.25 * rub);'],
    ['float keep = mOn.x * (0.8 + 0.2 * smoothstep(0.25, 0.6, n2.a * 0.6 + hgt * 0.4));', 'float keep = mOn.x * max(yellow, white) > 0.0 ? mOn.x * rtCover(wheel) : 0.0;'],
    [/alb = mix\(alb, (vec3\([^)]*\))(?: \* \(0\.8 \+ 0\.4 \* hgt\))?, (yellow|white) \* keep\);/g, 'if (keep > 0.0) alb = mix(alb, rtInk($1), $2 * keep);'],
  ],
};

/** Painted run-off laid as geometry on marina-night: the only glowing rubber-pattern surface. */
const RUNOFF: Host = {
  // This shader has no sampler to spare, so the same treatment runs on its own grain.
  names: ['trackside-scan-solid'], head: 'vec3 tsBump(', own: true,
  subs: [['  em += ec * L;', `  if (pid == 4 && emode == 1) {
    float rg = g1.r - 0.47, rs = mac.r - 0.5;
    ec = mix(vec3(dot(ec, vec3(0.2126, 0.7152, 0.0722))), ec, 0.72) * 0.72 * (1.0 + rs * 0.3 + rg * 1.6);
    alb = ec; bmp = (g1.gb - 0.5) * 0.4 * nearF; rgh = 0.75;
  }
  em += ec * L;`]],
};

const HOKIEN: Host = {
  names: ['hokien-road'], head: 'uniform highp sampler2DArray hScan;', tar: 0.93, grain: 0.85, scale: 0.9, far: 0.8, sat: 0.8, ink: 0.9, inkNight: 1.1, tone: 0.6,
  subs: [
    // This stretch keeps its own broad tone and paver streaks under the shared grain.
    [/vec3 g0 = hS\(0\.0, q, 1\.1, gx, gy\);/, 'rtBegin(q, gx, gy, rtN);\n  vec3 g0 = vec3(rtGrit(), rtBump());'],
    [/vec3 g1 = hS\(2\.0, [^;]*;/, 'vec3 g1 = vec3(0.0);'],
    ['vec3 alb = vec3(0.97, 1.0, 1.04) * hTune.x * max(0.45, 1.0 + (grit * 0.85 + g1.x * 0.6 + g2.x * 0.28) * hTune.y + (nz.r - 0.5) * 0.14 + lay * 0.07 + lay2 * 0.1);\n  float rgh = 0.88 + (nz2.a - 0.5) * 0.08;\n  hBmp = (g0.yz + g1.yz * 0.6) * 0.3;',
      'vec3 alb = vec3(0.97, 1.0, 1.04) * hTune.x * rtTarOf(vec3(hTune.x)) * (1.0 + (nz.r - 0.5) * 0.12 + lay * 0.07 + lay2 * 0.1);\n  float rgh = 0.88 + rtRough();\n  hBmp = g0.yz;'],
    ['float wheel = exp(-pow((abs(lc) - 0.85) / 0.35, 2.0)) * (0.8 + 0.4 * nz.g);\n      alb *= 1.0 - 0.12 * wheel; rgh -= 0.06 * wheel;',
      'alb *= rtLanesAt(lane + LANE, LANE, 2.0, 1.0); rgh -= 0.04 * rtWheel;'],
    [/float chip = smoothstep\(0\.0, 0\.5,[^;]*;\s*float cover = [^;]*;/, 'float cover = max(max(white, yellow), red) > 0.0 ? rtCover(rtWheel) : 0.0;'],
    [/alb = mix\(alb, (vec3\([^)]*\))(?: \* \(1\.0 \+ grit \* [\d.]+\))?, (white|yellow|red) \* cover\);/g, 'if ($2 * cover > 0.0) alb = mix(alb, rtInk($1), $2 * cover);'],
  ],
};

export const HOSTS: Host[] = [KIT, HOKIEN, DECAL, OVERLAY, WEAR, ESPLANADE, CAUSEWAY, MERCHANT, ROBINSON, DRESS, RUNOFF];
export const hostOf = (name: string): Host | undefined => HOSTS.find((h) => h.names.includes(name));

const joined = new Map<string, Host>();
/** One host for materials that share a program, so each member gets the same substitutions. */
export function sharedHostOf(names: readonly string[]): Host | undefined {
  const key = names.join();
  let h = joined.get(key);
  if (!h) {
    const all = names.map(hostOf).filter((x): x is Host => !!x);
    if (!all.length) return undefined;
    joined.set(key, (h = { ...all[0]!, names: [...names], subs: all.flatMap((x) => x.subs) }));
  }
  return h;
}

/** Rewrite one compiled fragment shader. `lib(early, placed)` supplies the shared GLSL; `hits` counts the substitutions that applied. */
export function patchRoadTex(src: string, host: Host, lib: (early: boolean, placed: boolean) => string): { src: string; hits: number } {
  if (!src.includes(host.head) || src.includes('uniform highp sampler2DArray rtTex;')) return { src, hits: 0 };
  let s = src, hits = 0;
  for (const [a, b] of host.subs) {
    const next = typeof a === 'string' ? s.replace(a, () => b) : s.replace(a, b);
    if (next !== s) { hits++; s = next; }
  }
  if (!hits || host.own) return { src: s, hits };
  const kit = host === KIT, early = kit || !s.includes('rtLanes');
  // Constant paint colours resolve their class here.
  s = s.replace(/rtInk\(vec3\(([\d.\s,]+)\)\)/g, (m, v: string) => inkCall(v) ?? m);
  if (kit) s = placeLanes(s);
  if (s.includes('rtCover(')) s = s.replace(SHADE_AT, () => shadeGlsl + SHADE_AT);
  return { src: s.replace(host.head, () => `${lib(early, kit)}\n${host.head}`), hits };
}
