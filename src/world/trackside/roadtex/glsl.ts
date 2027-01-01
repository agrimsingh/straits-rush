// Shared GLSL for asphalt and road paint. Coordinates are metres: x across the road, y along it.
// Grain, lane structure, broad tone and paint wear are all baked (bake.mjs); paint calibration is solved on the CPU.

type V3 = [number, number, number];
export type V4 = [number, number, number, number];
const lum = (c: V3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const unit = (c: V3): V3 => { const l = lum(c); return [c[0] / l, c[1] / l, c[2] / l]; };

/** Layout of the baked lane layer, and how far along the road it is shifted. */
const LANES = 8, LEN = 256, SHIFT = 8;

/** `day` and `night`: albedo of white, yellow and red paint over asphalt, and the share of the host's own level kept. */
export const TUNING = { grain: 0.95, relief: 0.6, day: [3.1, 2.7, 1.4, 0.1] as V4, night: [7.0, 4.0, 1.8, 0.25] as V4 };
export interface RoadLook { grain: number; scale: number; tar: number; ink: number; sat: number; lanes: number; lanesNight: number; red: number; yellowNight: number; tone: number; covers: number; inkNight: number; far: number }

const YEL = unit([1, 0.64, 0.07]), RED = unit([1, 0.22, 0.19]), BRICK = unit([1, 0.17, 0.12]);
/** Typical host colours, used where the host's colour is only known per pixel. */
const TYPICAL: V3[] = [[0.55, 0.545, 0.53], [0.6, 0.36, 0.05], [0.4, 0.07, 0.06]];
const gainOf = (look: RoadLook, night: number) => mix(Math.min(look.ink, 1), look.inkNight, night);

function classOf(c: V3) {
  const mx = Math.max(...c), sat = 1 - Math.min(...c) / Math.max(mx, 1e-3);
  if (lum(c) < 0.03) return -1;
  if (sat < 0.25) return 0;
  if (c[0] >= c[1] && c[1] > c[0] * 0.4 && c[2] < c[1]) return 1;
  return c[0] > c[1] * 2.2 ? 2 : 3;
}

/** Paint colour as an affine function of the asphalt level beneath it: slope * base + off. */
export function inkTerms(c: V3, look: RoadLook, night: number): { slope: V3; off: V3 } {
  const l = lum(c), k = classOf(c);
  if (k < 0) return { slope: [0, 0, 0], off: c };
  const K = TUNING.day.map((v, i) => mix(v, TUNING.night[i]!, night)), keep = K[3]!;
  const g = gainOf(look, night) * (k === 2 ? look.red : k === 1 ? mix(1, look.yellowNight, night) : 1);
  if (k === 3) return { slope: [0, 0, 0], off: c.map((v) => mix(l, v, 0.9) * 0.85 * g) as V3 };
  let tint: V3 = [1, 0.995, 0.975];
  if (k > 0) {
    const h = unit(c);
    // Red deepens toward brick after dark.
    tint = (k === 1 ? YEL : RED.map((v, i) => mix(v, BRICK[i]!, night))).map((v, i) => mix(v, h[i]!, k === 1 ? 0.35 : 0.4)) as V3;
    if (k === 1) {
      tint = tint.map((v) => Math.max(mix(1, v, look.sat), 0)) as V3;
      // Past full strength, deepen the hue, since blue is already spent.
      if (look.sat > 1) tint = unit([tint[0], tint[1] / look.sat, tint[2]]);
    }
  }
  // Cap the brightest channel, judged at a middling asphalt level.
  const at = (0.1 * K[k]! * (1 - keep) + l * keep) * g, cap = g / Math.max(1, (Math.max(...tint) * at) / 0.95);
  return { slope: tint.map((v) => v * K[k]! * (1 - keep) * cap) as V3, off: tint.map((v) => v * l * keep * cap) as V3 };
}

/** Number of vec4 uniforms per host. */
export const UNIFORMS = 9;

/**
 * Fill one host's uniforms. 0..5: slope and offset per unit of host luma for white, yellow and red.
 * 6, 7: the host's own line colour. 8: lane strength, paint retroreflection, paint gain, night.
 */
export function roadUniforms(out: Float32Array, look: RoadLook, night: number, line?: V3) {
  const put = (i: number, c: V3, w = 0) => { out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = w; };
  TYPICAL.forEach((c, i) => {
    const { slope, off } = inkTerms(c, look, night), l = lum(c);
    put(i * 2, slope); put(i * 2 + 1, off.map((v) => v / l) as V3);
  });
  const own = inkTerms(line ?? TYPICAL[0]!, look, night);
  put(6, own.slope); put(7, own.off);
  put(8, [Math.min(1.8, mix(look.lanes, look.lanesNight, night)), look.inkNight > 1.2 ? 0.6 : 0.25, gainOf(look, night)], night);
}

const f = (x: number) => x.toFixed(5);

/** The call that replaces rtInk for a constant colour. */
export function inkCall(v: string): string | null {
  const n = v.split(',').map(Number), c = (n.length === 1 ? [n[0], n[0], n[0]] : n) as V3, k = classOf(c);
  return k >= 0 && k < 3 ? `rtInkK(${k * 2}, ${f(lum(c))})` : null;
}

/**
 * `early`: read the lane layer in rtBegin (`placed`: the host reads it itself). Otherwise the first rtLanes
 * call reads it, and paint outside lanes reads it on demand. `rich` adds a second, turned read of the grain.
 */
export function roadGlsl(look: RoadLook, early: boolean, placed: boolean, rich: boolean): string {
  const gk = 0.36 * TUNING.grain * look.grain, bk = 0.2 * TUNING.relief * look.grain, T = 1 / (2.2 * look.scale);
  const broad = `(1.0 + ${f(0.08 * look.tone)} * rtS.z)`;
  return /* glsl */ `
uniform highp sampler2DArray rtTex;
uniform vec4 rtU[${UNIFORMS}];
#define rtC vec4(1.0, 1.0, ${f(look.tar)}, rtU[8].z)
#define rtN rtU[8].w
float rtP = 1.0, rtG = 0.0, rtBase = 0.1, rtWheel = 0.0, rtLane = 0.0, rtLod = 0.0, rtPainted = 0.0, rtAge = 0.0, rtIron = 0.0;
vec2 rtB2 = vec2(0.0), rtUv = vec2(0.0);
// Lane tone - 1, wheel load, broad tone in deviations, wear threshold.
vec4 rtS = vec4(0.0, 0.0, 0.0, -1.0);
float rtLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void rtRead(float lane) {
  // Every other pass through the layer reads it from another lane pair.
  lane += 6.0 * floor((rtUv.y - ${SHIFT}.0) / ${LEN}.0);
  vec4 s = textureLod(rtTex, vec3(vec2(lane, rtUv.y - ${SHIFT}.0) * vec2(${f(1 / LANES)}, ${f(1 / LEN)}), 1.0), rtLod);
  rtS = vec4(s.r - 0.5, s.g, s.b * 5.0 - 2.5, s.a * 0.625);
}
void rtBegin(vec2 p, vec2 gx, vec2 gy, float night) {
  const float T = ${f(T)}, B = T * 0.9;
  // Each patch of road reads its own window of the scan, so the tile does not repeat in rows.
  vec2 cell = floor(p / 4.3 + 0.15 * sin(p.yx * 2.3));
  vec3 hc = fract(cell.xyx * vec3(0.1031, 0.103, 0.0973)); hc += dot(hc, hc.yzx + 33.33);
  vec2 win = fract((hc.xx + hc.yz) * hc.zy);
  vec4 a = textureGrad(rtTex, vec3(p * T + win, 0.0), gx * B, gy * B);
  rtG = a.r * 6.25 - 3.125; rtB2 = a.gb * ${f(6.25 * bk)} - ${f(3.125 * bk)}; rtP = a.a;
  ${rich ? `const mat2 R = mat2(0.2675, 0.9636, -0.9636, 0.2675) * (T / 1.37);
  float b = textureGrad(rtTex, vec3(R * p + 0.37, 0.0), R * gx, R * gy).r * 6.25 - 3.125;
  float w = smoothstep(-0.4, 0.4, sin(p.x * 0.9 + sin(p.y * 0.7) * 2.0));
  rtG = mix(rtG, b, w) * inversesqrt(w * w + (1.0 - w) * (1.0 - w));` : ''}
  rtUv = p;
  float along = max(abs(gx.y) + abs(gy.y), 1e-3);
  rtLod = max(0.0, log2(along * ${rich ? '1.5' : '2.0'}));
  // Filtering flattens grit down the road, so it gains with the footprint.
  rtG *= 1.0 + ${f(look.far)} * smoothstep(0.006, 0.04, sqrt(length(gx) * length(gy)));
  ${early && !placed ? 'rtRead(p.x / 3.4);' : ''}
}
float rtGrit() { return clamp(rtG * ${f(gk)}, -0.65, 1.2); }
vec2 rtBump() { return rtB2; }
vec3 rtTarOf(vec3 base) {
  rtBase = clamp(rtLum(base) * ${f(look.tar)}, 0.05, 0.16);
  // Older, paler asphalt weathers a touch warmer.
  return (vec3(1.0) + vec3(0.012, 0.0, -0.012) * rtS.z) * (${f(look.tar)} * (1.0 + rtGrit())${early ? ` * ${broad}` : ''});
}
vec3 rtTar() { return rtTarOf(vec3(0.1)); }
float rtRough() { return rtS.z * 0.02 - rtG * 0.02 - rtWheel * 0.03; }
vec3 rtLanes(float lc, float lw, float id, float k) {
  ${early ? '' : 'rtRead(id + clamp(lc / lw, -0.49, 0.49) + 0.5);'}
  rtWheel = rtS.y * k; rtLane = k;
  return vec3((1.0 + rtS.x * k * rtU[8].x)${early ? '' : ` * ${broad}`});
}
vec3 rtLanesAt(float u, float lw, float n, float k) {
  float i = floor(u / lw);
  ${early ? 'if (u < 0.0 || i >= n || k <= 0.0) return vec3(1.0);' : 'k *= step(0.0, u) * step(i + 0.5, n);'}
  return rtLanes(u - (i + 0.5) * lw, lw, i, k);
}
// Paint coverage: never quite opaque, thinner where traffic crosses and on the odd older marking.
// rtAge adds wear for markings such as hatching.
float rtCover(float load) {
  ${early ? '' : 'if (rtS.w < 0.0) rtRead(rtUv.x / 3.4);'}
  rtPainted = 1.0;
  float th = load > 0.3 ? rtS.w : min(rtS.w, 0.35) * step(rtS.y, 0.3);
  th = max(th, 0.0) + rtAge + 0.04 * clamp(rtS.z, 0.0, 2.0);
  float floorC = mix(0.55, 0.3, clamp((th - 0.2) * 4.0, 0.0, 1.0));
  return mix(0.9, 0.95, rtN) * mix(floorC, 1.0, clamp((rtP - th) * 4.0 + 0.75, 0.0, 1.0)) * (1.0 - rtIron);
}
float rtFade() { return (1.0 + 0.05 * rtS.z - 0.1 * rtWheel - 0.3 * clamp(rtS.w - 0.25, 0.0, 0.25)) * (1.0 + clamp(rtG * 0.22, -0.4, 0.6)); }
vec3 rtInkK(int i, float l) { return (rtU[i].rgb * rtBase + rtU[i + 1].rgb * l) * rtFade(); }
vec3 rtInkLine() { return (rtU[6].rgb * rtBase + rtU[7].rgb) * rtFade(); }
vec3 rtInk(vec3 c) {
  float l = rtLum(c);
  if (l < 0.03) return c;
  float mx = max(c.r, max(c.g, c.b));
  if (min(c.r, min(c.g, c.b)) > 0.75 * mx) return rtInkK(0, l);
  if (c.r >= c.g && c.g > c.r * 0.4 && c.b < c.g) return rtInkK(2, l);
  if (c.r > c.g * 2.2) return rtInkK(4, l);
  return mix(vec3(l), c, 0.9) * 0.85 * rtU[8].z * rtFade();
}
vec3 rtRunoff(vec3 c) { return mix(vec3(rtLum(c)), c, 0.72) * 0.72 * (1.0 + 0.06 * rtS.z) * (1.0 + clamp(rtG * 0.16, -0.3, 0.48)); }
${placed && look.covers > 0 ? `// A flush manhole cover in some of the slots the bake keeps clear of repair edges.
// q: position across the lane layer. Returns the offset from the cover's centre, or 9 where there is none.
vec2 rtLidAt(float q, float lw) {
  float id = floor(q), y = rtUv.y - ${14 + SHIFT}.0 - 4.0 * mod(id, 2.0), c = floor(y / 32.0 + 0.5);
  y -= c * 32.0;
  if (abs(y) > 0.5 || rtLod > 0.0) return vec2(9.0);
  vec3 h = fract(vec3(c, id + 13.0, c) * 0.1031); h += dot(h, h.yzx + 33.33);
  float k = fract((h.x + h.y) * h.z);
  vec2 o = vec2((q - id - 0.5) * lw - (fract(k * 97.0) - 0.5) * 0.8, y);
  return k < ${f(look.covers)} && dot(o, o) < 0.25 ? o : vec2(9.0);
}
// Cast iron with a rim and ribs in a slightly darker collar. Returns the multiplier on the asphalt.
float rtLid(vec2 o, vec2 aa) {
  float rr = length(o), e = max(aa.x, aa.y * 0.6);
  if (rr > 0.5) return 1.0;
  rtIron = 1.0 - smoothstep(0.35 - e, 0.35 + e, rr);
  float rib = mix(step(0.5, fract(o.x / 0.07)), 0.5, smoothstep(0.01, 0.04, aa.x)) * step(rr, 0.3);
  float gap = clamp((0.015 - abs(rr - 0.35)) / e * 0.5 + 0.5, 0.0, 1.0) * min(1.0, 0.02 / e);
  return mix(1.0 - 0.08 * (1.0 - smoothstep(0.36, 0.5, rr)), (0.64 + 0.2 * rib) / (1.0 + 0.7 * rtGrit()), rtIron) * (1.0 - 0.3 * gap);
}` : ''}
`;
}

export const SHADE_AT = 'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;';
/**
 * White paint keeps more contrast in shade, where photos show higher ratios than in sun. Fill is raised and
 * direct sun lowered a little, so sunlit paint stays about where it was.
 */
export const shadeGlsl = /* glsl */ `if (rtPainted > 0.0 && rtN < 1.0) {
  vec3 rtAlb = diffuseColor.rgb;
  float rtHi = max(rtAlb.r, max(rtAlb.g, rtAlb.b));
  float rtW = clamp((rtLum(rtAlb) / rtBase - 1.5) * 1.2, 0.0, 1.0) * step(0.75 * rtHi, min(rtAlb.r, min(rtAlb.g, rtAlb.b))) * (1.0 - rtN);
  reflectedLight.indirectDiffuse *= 1.0 + 0.7 * rtW;
  reflectedLight.directDiffuse *= 1.0 - 0.2 * rtW;
  // Coloured paint keeps its hue under a high sun: less grey sheen, a little more body colour.
  float rtY = clamp((rtAlb.r - rtAlb.b) / max(rtAlb.r, 1e-3) * 1.5 - 0.4, 0.0, 1.0) * (1.0 - rtN);
  reflectedLight.directSpecular *= 1.0 - 0.65 * rtY; reflectedLight.indirectSpecular *= 1.0 - 0.65 * rtY;
  reflectedLight.directDiffuse *= 1.0 + 0.25 * rtY; reflectedLight.indirectDiffuse *= 1.0 + 0.1 * rtY;
}
`;

const STREET_PRE = /stRow = vec4\(0\.0\); stRn = 0; stFull = false;[\s\S]*?stFull = stRow\.w > 0\.999[^;]*;\s*\}\s*\}/;

/** Find the kit road's lane before anything else, so one read of the lane layer serves the whole pixel. */
export function placeLanes(src: string): string {
  let s = src, pre = `float rtQ = (d + hw) / ${s.includes('float chSpec') ? '3.6' : '3.4'}, rtQw = ${s.includes('float chSpec') ? '3.6' : '3.4'}, rtQk = 0.0;\n`;
  if (s.includes('TM_L - d, TM_W')) pre += 'if (tmK > 0.0) rtQ = (TM_L - d) / TM_W;\n';
  const m = STREET_PRE.exec(s);
  if (m && m[0].includes('fam == 0')) {
    s = s.replace(m[0], '');
    // Deck rows share the street layout and carry a negative code; follow their lanes.
    const deck = s.includes('bool dkOver()') ? `if (stRow.w > 0.0 && stRow.z < -0.5) {
  int qc = int(-stRow.z);
  float qn = float((qc >> 2) & 7), qh = qn * (3.0 + float((qc >> 13) & 15) * 0.1) * 0.5;
  qh = clamp(hw - (((qc >> 9) & 3) == 2 ? 0.7 : 0.4) - 0.35, qh, qh * 1.3);
  if (qn > 0.5) { rtQw = 2.0 * qh / qn; rtQ = (qh - d) / rtQw + 5.0; rtQk = step(abs(d), qh); }
} else ` : '';
    pre = m[0].replace('fam == 0', '(id <= 2 || id == 9 || id == 14)') + '\n' + pre + deck + `if (stRow.w > 0.0) {
  vec4 q1 = stAt(1, stRn);
  float qa = q1.x * stRow.y, qx = stRow.x - d;
  bool qs = q1.y > 0.0 && qx > qa + stRow.z * 0.5;
  float qn = qs ? q1.y : q1.x, qu = qs ? qx - qa - stRow.z : qx;
  if (stBit(q1.z, qs ? 64.0 : 32.0) > 0.5) qu = qn * stRow.y - qu;
  rtQw = max(stRow.y, 0.5); rtQ = qu / rtQw + (qs ? 1.0 : 3.0);
}\n`;
  }
  return s.replace('rtBegin(p, gx, gy, uNight);', () => `${pre}rtBegin(p, gx, gy, uNight);\nrtRead(rtQ);`);
}
