// Rewrites of the kit's shaders that draw the same image for less work below the high tier.
// Every rewrite looks for the exact text it replaces and leaves the source alone when that is missing,
// so shaders patched by other systems keep working.

const swap = (s: string, a: string, b: string) => (s.includes(a) ? s.replace(a, () => b) : s);

/** Index of the brace closing the block opened at `open`, or -1. */
function close(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (c === '/' && s[i + 1] === '/') { i = s.indexOf('\n', i); if (i < 0) return -1; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
}

/** Empty the body of every block that starts with `head`, which ends in '{'. A leading comment stays as an anchor. */
function empty(s: string, head: string): string {
  for (let i = s.indexOf(head); i >= 0; i = s.indexOf(head, i + head.length)) {
    const o = i + head.length - 1, e = close(s, o);
    if (e < 0) break;
    const note = /^\n *\/\/[^\n]*\n/.exec(s.slice(o + 1, e))?.[0] ?? '';
    s = s.slice(0, o + 1) + note + s.slice(e);
  }
  return s;
}

/** Whether a stretch of statements stands on its own, so wrapping it cannot split another patch's block. */
function whole(body: string): boolean {
  const c = body.replace(/\/\/.*$/gm, '');
  if (/^\s*#/m.test(c)) return false;
  let depth = 0;
  for (const ch of c) { if (ch === '{') depth++; else if (ch === '}' && --depth < 0) return false; }
  return depth === 0;
}

/** Run the statements from `a` up to `b` only where `cond` holds. */
function gate(s: string, a: string, b: string, cond: string): string {
  const i = s.indexOf(a), j = i < 0 ? -1 : s.indexOf(b, i + a.length);
  if (j < 0 || !whole(s.slice(i, j))) return s;
  return `${s.slice(0, i)}if (${cond}) {\n${s.slice(i, j)}\n}\n${s.slice(j)}`;
}

/** Surface family of a road id, as SCAN_ROAD derives it. */
export const familyOf = (id: number): number => (id === 14 ? 0 : id >= 13 ? 7 : id <= 2 || id === 9 ? 0 : id === 8 ? 6 : id === 12 || id === 7 ? 1 : id === 5 || id === 10 || id === 11 ? 2 : id === 4 ? 3 : id === 3 ? 4 : 5);

/** Skip noise lookups whose result cannot reach the pixel. */
export function gateNoise(src: string): string {
  let s = src;
  const SEAMS = 'vec4 tsSeams(float d, float t, float hw) {';
  if (s.includes(SEAMS)) {
    s = swap(s, SEAMS, `vec2 tsAA = vec2(1e4);\n${SEAMS}`);
    s = swap(s, 'vec4 sm = tsSeams(d, t, hw);', 'tsAA = aa2; vec4 sm = tsSeams(d, t, hw);');
    s = swap(s, `  float along = abs(d - at - (tsN(vec2(t / 9.0, run + 3.0)) - 0.5) * 0.25);
  float ka = step(0.3, h2) * smoothstep(0.35, 0.6, tsN(vec2(t / 13.0, run))) * smoothstep(0.0, 8.0, min(t - run * 90.0, (run + 1.0) * 90.0 - t));`,
    `  float along = abs(d - at), ka = 0.0;
  if (h2 >= 0.3 && along < 0.7 + tsAA.x) {
    along = abs(d - at - (tsN(vec2(t / 9.0, run + 3.0)) - 0.5) * 0.25);
    ka = smoothstep(0.35, 0.6, tsN(vec2(t / 13.0, run))) * smoothstep(0.0, 8.0, min(t - run * 90.0, (run + 1.0) * 90.0 - t));
  }`);
    s = swap(s, `  float across = abs(t - (ci + 0.15 + 0.7 * fract(c0 * 7.0)) * 55.0 - d * (fract(c0 * 13.0) - 0.5) * 0.12 - (tsN(vec2(d / 2.0, ci)) - 0.5) * 0.12);
  float kc = step(0.55, c0) * smoothstep(0.35, 0.65, tsN(vec2(d / 5.0, ci + 40.0)));`,
    `  float c1 = t - (ci + 0.15 + 0.7 * fract(c0 * 7.0)) * 55.0 - d * (fract(c0 * 13.0) - 0.5) * 0.12, across = abs(c1), kc = 0.0;
  if (c0 >= 0.55 && across < 0.3 + tsAA.y) {
    across = abs(c1 - (tsN(vec2(d / 2.0, ci)) - 0.5) * 0.12);
    kc = smoothstep(0.35, 0.65, tsN(vec2(d / 5.0, ci + 40.0)));
  }`);
    s = swap(s, `  float k = 0.35 + 0.65 * smoothstep(0.3, 0.7, tsN(vec2(t / 11.0, sec * 3.1 + (a0 < a1 ? 0.0 : 9.0))));
  return along < across ? vec4(age, along, 0.5 + 0.5 * smoothstep(0.3, 0.7, tsN(vec2(d / 6.0, ci))), h) : vec4(age, across, k, h);`,
    `  float k = 0.0;
  if (min(along, across) < 0.8 + tsAA.x) k = along < across ? 0.5 + 0.5 * smoothstep(0.3, 0.7, tsN(vec2(d / 6.0, ci))) : 0.35 + 0.65 * smoothstep(0.3, 0.7, tsN(vec2(t / 11.0, sec * 3.1 + (a0 < a1 ? 0.0 : 9.0))));
  return vec4(age, min(along, across), k, h);`);
    s = swap(s, 'vec4 L = chLay(d, t, hw);', 'tsAA = aa2; vec4 L = chLay(d, t, hw);');
  }
  s = s.replace(/(float ln = tsLine\(edgeD - 0\.4 \+ grit \* 0\.02,[^}]*?bmp \*= 1\.0 - ln \* 0\.6;)/, (m) => `if (abs(edgeD - 0.4) < 0.5 + fw * 1.1) {\n  ${m}\n}`);
  s = s.replace(/(float ln = tsBand\(edgeD - 0\.45 \+ grit \* 0\.006,[^}]*?bmp \*= 1\.0 - ln \* 0\.8;)/, (m) => `if (abs(edgeD - 0.45) < 0.3 + aa2.x) {\n  ${m}\n}`);
  // Dust and gutters only reach so far in from the edge.
  const DUST = '  float dust = (1.0 - smoothstep(0.0, 2.6, edgeD + (mid - 0.5) * 1.5)) * (1.0 - rub);';
  const SPECK = '  alb = mix(alb, vec3(0.2, 0.19, 0.17), smoothstep(0.35, 0.7, grit) * dust * 0.6 * closeF);';
  const i = s.indexOf(DUST), j = i < 0 ? -1 : s.indexOf(SPECK, i);
  if (j > i && j - i < 300) s = `${s.slice(0, i)}if (edgeD < 3.4) {\n${s.slice(i, j + SPECK.length)}\n}${s.slice(j + SPECK.length)}`;
  s = gate(s, '    float gut = (1.0 - smoothstep(0.1, 0.16 + aa2.x, edgeD))', '  }\n', 'edgeD < 0.2 + aa2.x');
  s = gate(s, '  float dust = (1.0 - smoothstep(0.0, 2.4, edgeD', '  // Concrete gutter', 'edgeD < 3.2');
  const GUT = '  float gut = (1.0 - smoothstep(0.2, 0.22 + aa2.x, edgeD))', GRATE = 'alb = mix(alb, vec3(0.03), grate * 0.8);';
  const g0 = s.indexOf(GUT), g1 = g0 < 0 ? -1 : s.indexOf(GRATE, g0);
  if (g1 > g0 && whole(s.slice(g0, g1))) s = `${s.slice(0, g0)}if (edgeD < 0.3 + aa2.x) {\n${s.slice(g0, g1 + GRATE.length)}\n}${s.slice(g1 + GRATE.length)}`;
  s = gate(s, '  float margin = (1.0 - smoothstep(0.4, 2.6,', '}', 'edgeD < 4.1');
  return s;
}

/** Drop the shading of surfaces the route does not have. */
export function pruneRoad(src: string, ids: ReadonlySet<number>): string {
  if (!ids.size) return src;
  const fams = new Set([...ids].map(familyOf)), has = (...f: number[]) => f.some((x) => fams.has(x));
  let s = src;
  if (!has(1, 5, 6)) s = empty(s, 'if (fam == 1 || fam == 5 || fam == 6) {');
  if (!has(7)) s = empty(s, '} else if (fam == 7) {');
  if (!has(0, 4)) s = empty(s, '} else if (fam == 0 || fam == 4) {');
  if (!has(0)) s = empty(s, 'if (fam == 0) {');
  for (const f of [1, 7, 6, 2, 3, 4]) if (!has(f)) s = empty(s, `} else if (fam == ${f}) {`);
  if (!has(5)) s = empty(swap(s, '} else {\n  // Turf.', '} else if (fam == 5) {\n  // Turf.'), '} else if (fam == 5) {');
  if (!ids.has(2)) s = empty(s, '  if (id == 2) {');
  if (!ids.has(14)) s = empty(s, '  if (id == 14) {');
  if (!ids.has(2) && !ids.has(9)) s = empty(s, '  if (id == 2 || id == 9) {');
  return s;
}

/** Decal cells the chase finish leaves out. */
export const chaseSkips = (cell: number) => cell > 5 && cell !== 11 && cell !== 12 && cell !== 14;

const MASK_CELLS = 24;
const count = (s: string, a: string) => s.split(a).length - 1;

/**
 * Write a mask into texel `cap * 2 - 1` of each row of decal bins, marking which of 24 strips across
 * the road hold one of the five decals drawn below high. `stride` is the row length in floats, since
 * other layers may widen the texture. With `skip` the kept decals are packed to the front; without
 * it the decals stay as they are.
 */
export function maskBins(bins: Float32Array, nBins: number, cap: number, half: number, skip?: (cell: number) => boolean, stride = cap * 8) {
  const cell = (x: number) => Math.min(MASK_CELLS - 1, Math.max(0, Math.floor(((x + half) / (2 * half)) * MASK_CELLS)));
  for (let b = 0; b < nBins; b++) {
    const o = b * stride;
    let n = 0, mask = 0;
    for (let k = 0; k < 5; k++) {
      const q = o + k * 8, hw = bins[q + 2]!;
      if (hw <= 0) break;
      if (skip?.(Math.round(bins[q + 6]!))) continue;
      if (skip && n !== k) bins.copyWithin(o + n * 8, q, q + 8);
      n++;
      const ext = Math.abs(bins[q + 4]! * hw) + Math.abs(bins[q + 5]! * bins[q + 3]!) + 0.02;
      for (let c = cell(bins[q]! - ext); c <= cell(bins[q]! + ext); c++) mask |= 1 << c;
    }
    if (skip) bins.fill(0, o + n * 8, o + cap * 8);
    bins[o + cap * 8 - 4] = mask;
  }
}

const LOOP = /(if \((?:onRoad > 0\.5 && )?dist < 70\.0)\)( for \(int k = 0; k < 5; k\+\+\) \{)/;
const LOOP_BODY = /vec2 rel0 = p - A\.xy;\s*if \(dot\(rel0, rel0\) > dot\(A\.zw, A\.zw\)\) continue;\s*vec4 B = texelFetch\(uBins, ivec2\(k \* 2 \+ 1, bin\), 0\);\s*mat2 R = mat2\(B\.x, B\.y, -B\.y, B\.x\);\s*vec2 l = \(R \* \(p - A\.xy\)\) \/ A\.zw;\s*if \(abs\(l\.x\) >= 1\.0 \|\| abs\(l\.y\) >= 1\.0\) continue;/;

/** Whether the shader reads decals only through the kit's own loop. */
export function canMask(s: string): boolean {
  const m = LOOP.exec(s);
  if (!m || !s.includes('vec2 buv = vec2((d + uSpan.z) / (2.0 * uSpan.z), t / uSpan.y);')) return false;
  // Declaration, two reads in the loop, and the street layout below the bins.
  if (count(s, 'uBins') !== 3 + count(s, 'texelFetch(uBins, ivec2(i, r + int(uStreetN.z)), 0)')) return false;
  const o = m.index + m[0].length - 1;
  return LOOP_BODY.test(s.slice(o, close(s, o)));
}

/** Enter the decal loop only inside a strip that holds a decal. */
export function maskLoop(s: string, cap: number): string {
  if (!canMask(s)) return s;
  return s.replace(LOOP, (_, a: string, b: string) => `${a} && (int(texelFetch(uBins, ivec2(${cap * 2 - 1}, bin), 0).x) & (1 << clamp(int(floor(buv.x * ${MASK_CELLS}.0)), 0, ${MASK_CELLS - 1}))) != 0)${b}`);
}

/** Whether the shader leaves out the decals `chaseSkips` names. */
export const skipsDecals = (s: string) => s.includes('// Cracks, tar snakes and broken edges stay off a maintained circuit.');

const SLOW = '(row == 0 ? 4513886.0 : row < 3 ? 4526145.0 : row == 3 ? 5574734.0 : row == 4 ? 5574736.0 : row == 5 ? 7147600.0 : 4515791.0)';
const SLOW_DECL = '  const float SLOW[7] = float[7](4513886.0, 4526145.0, 4526145.0, 5574734.0, 5574736.0, 7147600.0, 4515791.0);\n';

/** The same road legends without dynamically indexed constant arrays, which are costly on some GPUs. */
export function leanWords(s: string): string {
  const BUS = '  const float BUS[7] = float[7](123983.0, 5201.0, 5201.0, 58447.0, 66641.0, 66641.0, 62351.0);\n';
  const AT = 'float bits = word < 1.5 ? BUS[row] : SLOW[row];';
  if (s.includes(BUS + SLOW_DECL) && s.includes(AT)) s = swap(swap(s, BUS + SLOW_DECL, ''), AT, `float bits = word < 1.5
    ? (row == 0 ? 123983.0 : row < 3 ? 5201.0 : row == 3 ? 58447.0 : row < 6 ? 66641.0 : 62351.0)
    : ${SLOW};`);
  const DK = 'return stBit(SLOW[int(uv.y * 7.0)], exp2(floor(uv.x * 23.0)));';
  if (s.includes(SLOW_DECL) && s.includes(DK)) s = swap(swap(s, SLOW_DECL, ''), DK, `int row = int(uv.y * 7.0);\n  return stBit(${SLOW}, exp2(floor(uv.x * 23.0)));`);
  return s;
}

/** Fewer hash lookups in the scanned prop shader. */
export function leanProps(src: string): string {
  let s = swap(src, '  float o = 0.0;\n  float c0 = floor(uv.x / cell);', '  float o = 0.0;\n  if (abs(uv.y - yMid) > ySpread * 0.5 + cell * 0.06 + thick * 2.1) return 0.0;\n  float c0 = floor(uv.x / cell);');
  s = swap(s, '      float h0 = tsH2(vec2(ci, fk + 40.0)), h1 = tsH2(vec2(ci, fk + 70.0));\n      if (h0 > 0.4) continue;', '      float h0 = tsH2(vec2(ci, fk + 40.0));\n      if (h0 > 0.4) continue;\n      float h1 = tsH2(vec2(ci, fk + 70.0));');
  return s;
}
