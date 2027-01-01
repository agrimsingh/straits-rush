// The real street's markings, drawn by the same code and from the same layout as the kit's road.
import * as THREE from 'three';
import { DECK_EDITS, DECK_HEAD, DECK_LEAN } from '../../../trackside/decks/shader';
import { injectDetail } from '../../../trackside/street/detail/shader';
import { STEP, TEXELS, type Layout } from '../../../trackside/street/layout';
import { STREET_BODY, STREET_HEAD, STREET_PRE } from '../../../trackside/street/shader';
import type { Trackside } from '../../../trackside/types';
import { ROAD_PARS, roadUniform } from '../nightfix-road/surface';

/** The uncut packed layout, with deck rows and extra markings, as the street hook shares it. */
export interface Shared { layout: Layout; data: Float32Array; extra: { data: Float32Array; width: number } | null }
export const streetOf = (ts: Trackside): Shared | null => (ts.group.userData.street as { shared?: Shared } | undefined)?.shared ?? null;

/** Short stretches of divider hatching leave a lone stroke between two lines, so they keep only the lines. */
function dropShortHatching(out: Float32Array, W: number, n: number) {
  const hatched = (i: number) => { const o = i * W * 4; return out[o + 3] > 0.5 && out[o + 2] > 0 && out[o + 30] < 0.5 && out[o + 31] < 0.5 && !(out[o + 6] & 1); };
  for (let i = 0; i < n;) {
    if (!hatched(i)) { i++; continue; }
    let j = i; while (j < n && hatched(j)) j++;
    if (j - i < 24) for (let k = i; k < j; k++) out[(k * W + 7) * 4 + 3] = 2;
    i = j;
  }
}

/** Ease lane wear in over the first metres of each laned stretch. Stored in texel 4's spare w. */
function fadeLanes(out: Float32Array, W: number, n: number) {
  const R = W * 4, F = 14;
  const laned = (i: number) => i >= 0 && i < n && out[i * R + 3] > 0 && out[i * R + 2] > -0.5 && !(out[i * R + 6] & 1);
  const same = (i: number, j: number) => laned(j) && out[i * R + 2] === out[j * R + 2] && out[i * R + 4] === out[j * R + 4] && out[i * R + 5] === out[j * R + 5] && Math.abs(out[i * R] - out[j * R]) < 1;
  for (let i = 0; i < n;) {
    if (!laned(i)) { i++; continue; }
    let j = i + 1; while (same(j - 1, j)) j++;
    for (let k = i; k < j; k++) { const t = Math.min(1, Math.min(k - i, j - 1 - k) / F); out[k * R + 19] = t * t * (3 - 2 * t); }
    i = j;
  }
}

/** The whole layout as a texture. Without one there is a single empty row. */
export function streetTexture(st: Shared | null, s0: number, s1: number) {
  const n = st ? st.layout.rows.length : 1, W = st?.extra?.width ?? TEXELS;
  const out = st?.extra ? st.extra.data.slice() : st ? st.data.slice() : new Float32Array(TEXELS * 4);
  if (st?.extra) for (let i = 0; i < n; i++) out.set(st.data.subarray(i * TEXELS * 4, (i + 1) * TEXELS * 4), i * W * 4);
  dropShortHatching(out, W, n); fadeLanes(out, W, n);
  let rows = 0;
  if (st) for (let i = Math.max(0, Math.floor(s0 / STEP)); i <= Math.min(n - 1, s1 / STEP); i++) if (st.data[i * TEXELS * 4 + 3] > 0) rows++;
  const tex = new THREE.DataTexture(out, W, n, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  return { tex, rows, u: { ...roadUniform(), uBins: { value: tex }, uStreetN: { value: new THREE.Vector3(n, STEP, 0) } } };
}

const MARK = '// One or two paving seams';
const swap = (src: string, a: string | RegExp, b: string) => src.replace(a, () => b);
// Same markings over the shared asphalt and paint. Colours here are in the kit's units.
const joined = ([
  [/ST_WHITE = vec3\([^)]*\), ST_YELLOW = vec3\([^)]*\), ST_RED = vec3\([^)]*\)/, 'ST_WHITE = vec3(1.0), ST_YELLOW = vec3(1.0), ST_RED = vec3(1.0)'],
  [/vec3 tar = [^;]*;\s*vec3 c = [^;]*;/, 'vec3 c = alb;'],
  ['c *= 1.0 - 0.32 * race;', ''],
  [/float wheel = [^;]*;\s*c \*= 1.0 - 0.11 \* wheel;/, 'float wheel = 0.0; float fr4 = clamp(s / uStreetN.y, 0.0, uStreetN.x - 1.0); int r4 = int(fr4); float lw4 = min(S4.w, mix(stAt(4, r4).w, stAt(4, min(r4 + 1, int(uStreetN.x) - 1)).w, fr4 - float(r4))); if (lw4 > 0.0) c *= nrLane(lc, lane + (second ? 8.0 : 0.0), lw, lw4 * smoothstep(0.0, 0.4, min(u, gw - u)));'],
  ['if (hs < 0.16 && dist < 90.0)', 'if (hs < 0.07 && dist < 90.0)'],
  [/float wear = [^;]*;\s*wear \*= [^;]*;/, 'float wear = max(pw, max(py, pr)) > 0.0 ? nrKeep() : 0.0;'],
  ['vec3 pc = pr > max(pw, py) ? ST_RED : py > pw ? ST_YELLOW : ST_WHITE;', 'vec3 pc = nrPaint(pr > max(pw, py) ? NR_RED : py > pw ? NR_YELLOW : NR_WHITE);'],
  ['c = mix(c, pc * (0.95 + g * 0.25), pa);', 'c = mix(c, pc, pa);'],
  ['c = mix(c, uLine * (0.95 + g * 0.3), edgeL);', 'if (edgeL > 0.0) c = mix(c, nrPaint(NR_EDGE), edgeL * nrKeep());'],
  ['vec3 pc = ST_WHITE;', 'vec3 pc = nrPaint(NR_WHITE);'],
  ['pc = ST_YELLOW;', 'pc = nrPaint(NR_YELLOW);'],
  ['pc = circuit ? ST_WHITE : uLine;', 'pc = nrPaint(circuit ? NR_WHITE : NR_EDGE);'],
  ['alb = mix(alb, pc * (0.95 + g * 0.3), paint);', 'alb = mix(alb, pc, min(1.0, paint / 0.9) * nrKeep());'],
] as [string | RegExp, string][]).reduce((src, [a, b]) => swap(src, a, b),
  DECK_EDITS.reduce((src, [a, b]) => src.replace(a, () => b), injectDetail(STREET_HEAD + MARK + '\n' + DECK_HEAD + '\n' + STREET_PRE + STREET_BODY + DECK_LEAN)));
const split = joined.indexOf('stRow = vec4(0.0);');

export const STREET_PARS = ROAD_PARS + /* glsl */ `
uniform highp sampler2D uBins;
float sq(float x) { return x * x; }
float tsH2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float tsN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(tsH2(i), tsH2(i + vec2(1.0, 0.0)), f.x), mix(tsH2(i + vec2(0.0, 1.0)), tsH2(i + 1.0), f.x), f.y); }
float tsBand(float d, float hw, float aa) { return clamp((min(d + aa, hw) - max(d - aa, -hw)) / (2.0 * aa), 0.0, 1.0); }
const vec3 uLine = vec3(0.36, 0.25, 0.07), uPaintA = vec3(0.3), uPaintB = vec3(0.3);
` + joined.slice(0, split);

/** Runs the street shading over `alb` after nrAsphalt(). The kit's asphalt albedo is about 0.075. */
export const STREET_APPLY = /* glsl */ `
{
  float K = 0.075 / nrBase;
  vec3 own = alb; alb *= K;
  float off = 0.0; int fam = 0;
  vec2 gx = dx, gy = dy;
  float dist = length(cameraPosition - vW), closeF = 1.0 - smoothstep(0.02, 0.12, fw), edgeD = hw - abs(d), fp = sqrt(length(dx) * length(dy));
  vec2 aa2 = abs(dx) + abs(dy) + 0.003;
  float broad = 0.5, mid = 0.35 + 0.4 * tsN(vW.xz / 2.3 + 3.3), uNight = 1.0;
  float tsGrit = grain; vec3 base = alb; vec4 dat = vec4(0.5, 0.5, 0.8, 1.0);
  float rub = 0.0; vec4 vMat = vec4(hw, 0.0, line, 0.0), vExt = vec4(0.0);
  float rgh = 0.8, cav = 1.0, retro = 0.0, tsSheen = 0.5; vec2 bmp = vec2(0.0);
  ${joined.slice(split)}
  alb = stRow.w > 0.0 ? alb / K : own;
  street = stRow.w;
}`;
