// Leaner forms of the host's per-pixel light loop for the pre-lit road below the high tier.
import * as THREE from 'three';
import { CITY_DIRECT } from '../../render/lighting/city/glsl';
import { CELL_CAP, DATA_W, GRID_N, GRID_ROW, MOVING_BASE, STATIC_BASE, STRIDE } from '../../render/lighting/city/layout';

const swap = (s: string, a: string, b: string) => s.replace(a, () => b);
const LOOP = `for (int i = 0; i < ${CELL_CAP}; i++) {`;
const HEAD = '    int base = srCityCell(srWorld);\n    vec4 list = srCityFetch(base);';
const NEXT = `if (i == 8) list = srCityFetch(base + 1);
      float word = list.x, hi = floor(word * (1.0 / 4096.0)), idf = word - hi * 4096.0;
      if (idf < 0.5) break;
      list = (i & 1) == 0 ? vec4(hi, list.yzw) : vec4(list.yzw, 0.0);`;
const ENTER = 'if (srBound && SRC_GRID.w > 0.5 && dot(srWorldN, srWorldN) > 0.25)';
const NEAR = '  if (nearW > 0.0) {';
const FAR = 'if (nearW < 1.0 && SRC_FAR.w > 0.0 && srIndoorMix < 1.0) {';

/** Moving lights evaluated directly; beyond this the grid is read as before. */
export const DIRECT_MAX = 6;

export const leanable = [LOOP, HEAD, NEXT, ENTER, NEAR, FAR].every((a) => CITY_DIRECT.includes(a));

export const MOVE_DECL = 'uniform float uTsMove; uniform vec4 uTsBox;';

/**
 * The moving-only loop with its lights taken from a short list instead of the grid.
 * `uTsMove` holds their count, or -1 to fall back on the grid. `uTsBox` bounds them on the ground.
 */
export function directMoving(loop: string): string {
  const inBox = '(srWorld.x > uTsBox.x && srWorld.z > uTsBox.y && srWorld.x < uTsBox.z && srWorld.z < uTsBox.w)';
  let s = swap(loop, HEAD, `    int base = srCityCell(srWorld);
    vec4 list = uTsMove < 0.0 ? srCityFetch(base) : vec4(0.0);`);
  s = swap(s, NEXT, `float idf;
      if (uTsMove >= 0.0) {
        if (float(i) >= uTsMove) break;
        idf = float(i + ${MOVING_BASE});
      } else {
      ${NEXT.replace('float word = list.x, hi = floor(word * (1.0 / 4096.0)), idf = word - hi * 4096.0;', 'float word = list.x, hi = floor(word * (1.0 / 4096.0)); idf = word - hi * 4096.0;')}
      }`);
  s = swap(s, NEAR, `  if (nearW > 0.0 && ${inBox}) {`);
  // The moving-only loop adds nothing from the distant pools.
  s = swap(s, FAR, 'if (false) {');
  // Outside the box only glossy streaks remain, and those need a smooth or wet surface.
  return swap(s, ENTER, `if ((${inBox} || (material.roughness < 0.85 && (srWetness * srWetMask > 0.0 || material.roughness < 0.4))) && srBound && SRC_GRID.w > 0.5 && dot(srWorldN, srWorldN) > 0.25)`);
}

/** Fill the uniforms of `directMoving` from the light data. */
export function setMoving(D: Float32Array, n: number, count: { value: number }, box: THREE.Vector4) {
  if (n > DIRECT_MAX) { count.value = -1; box.set(-1e9, -1e9, 1e9, 1e9); return; }
  count.value = n;
  box.set(1e9, 1e9, -1e9, -1e9);
  for (let i = MOVING_BASE; i < MOVING_BASE + n; i++) {
    const o = i * STRIDE * 4, x = D[o]!, z = D[o + 2]!, r = 1 / Math.sqrt(Math.abs(D[o + 3]!)) + 0.5;
    box.set(Math.min(box.x, x - r), Math.min(box.y, z - r), Math.max(box.z, x + r), Math.max(box.w, z + r));
  }
}

/** The loop over other systems' lights, reading lists that already leave out the kit's own. */
export function filteredOthers(loop: string): string {
  let s = swap(loop, HEAD, `    int tsCell = (srCityCell(srWorld) - ${GRID_ROW * DATA_W}) / 2;
    ivec2 tsAt = ivec2(tsCell & ${GRID_N - 1}, tsCell >> ${Math.log2(GRID_N)});
    vec4 list = texelFetch(uTsGrid, tsAt, 0);`);
  s = swap(s, 'if (i == 8) list = srCityFetch(base + 1);', `if (i == 8) list = texelFetch(uTsGrid, tsAt + ivec2(0, ${GRID_N}), 0);`);
  return s;
}

const marked = (v: number) => { const m = (v * 64) % 4; return m === 1 || m === -3; };

/** What the light system reports about its grid. `stamp` changes whenever the static lists are rebuilt. */
export interface GridState { x0: number; z0: number; inv: number; active: number; moving: number; stamp: number }

const G0 = GRID_ROW * DATA_W * 4, CELLS = GRID_N * GRID_N, HALF = CELLS * 4;

/** Copy of the light grid's lists without the lights the kit baked itself. */
export class FilteredGrid {
  readonly data = new Float32Array(CELLS * 8);
  readonly tex = new THREE.DataTexture(this.data, GRID_N, GRID_N * 2, THREE.RGBAFormat, THREE.FloatType);
  private seen = -1;
  private key = [NaN, NaN, NaN, NaN];
  private last = new Float32Array(CELLS * 8);
  private drop = new Uint8Array(4096);
  private ids = new Uint16Array(CELL_CAP);
  private near: number[] = [];
  constructor() { this.tex.needsUpdate = true; }

  /** Without `st` every cell is checked. */
  sync(src: THREE.DataTexture, st?: GridState) {
    if (src.version === this.seen) return;
    this.seen = src.version;
    const S = src.image.data as Float32Array, drop = this.drop, k = this.key;
    let all = !st || k[0] !== st.x0 || k[1] !== st.z0 || k[2] !== st.active || k[3] !== st.stamp;
    if (st) { k[0] = st.x0; k[1] = st.z0; k[2] = st.active; k[3] = st.stamp; }
    const end = st ? STATIC_BASE + st.active : G0 / (STRIDE * 4);
    let force = false;
    for (let id = STATIC_BASE; id < end; id++) {
      const a = id * STRIDE * 4, m = marked(S[a]!) && marked(S[a + 2]!) ? 1 : 0;
      if (drop[id] !== m) { drop[id] = m; all = force = true; }
    }
    const now: number[] = [];
    if (st) for (let i = MOVING_BASE; i < MOVING_BASE + st.moving; i++) {
      const o = i * STRIDE * 4, e = st.inv / Math.sqrt(Math.abs(S[o + 3]!)) + 1;
      const c = (v: number) => Math.min(GRID_N - 1, Math.max(0, Math.floor(v)));
      const x = (S[o]! - st.x0) * st.inv, z = (S[o + 2]! - st.z0) * st.inv;
      now.push(c(x - e), c(z - e), c(x + e), c(z + e));
    }
    let dirty = false;
    if (all) {
      for (let c = 0; c < CELLS; c++) if (this.cell(S, c, force)) dirty = true;
    } else {
      // Between rebuilds only the cells around moving lights change.
      for (const b of [this.near, now]) for (let i = 0; i < b.length; i += 4)
        for (let j = b[i + 1]!; j <= b[i + 3]!; j++) for (let q = b[i]!; q <= b[i + 2]!; q++) if (this.cell(S, j * GRID_N + q, false)) dirty = true;
    }
    this.near = now;
    if (dirty) this.tex.needsUpdate = true;
  }

  private cell(S: Float32Array, c: number, force: boolean): boolean {
    const o = G0 + c * 8, l = c * 8, last = this.last, D = this.data, ids = this.ids, drop = this.drop;
    let k = 0;
    if (!force) {
      while (k < 8 && S[o + k] === last[l + k]) { if (S[o + k] === 0) return false; k++; }
      if (k === 8) return false;
    } else if (S[o] === 0 && last[l] === 0) return false;
    for (; k < 8; k++) last[l + k] = S[o + k]!;
    let n = 0;
    for (k = 0; k < 8; k++) {
      const w = S[o + k]!;
      if (w === 0) break;
      const hi = Math.floor(w / 4096), lo = w - hi * 4096;
      if (!lo) break;
      if (!drop[lo]) ids[n++] = lo;
      if (!hi) break;
      if (!drop[hi]) ids[n++] = hi;
    }
    let dirty = false;
    for (k = 0; k < 8; k++) {
      const v = (k * 2 < n ? ids[k * 2]! : 0) + (k * 2 + 1 < n ? ids[k * 2 + 1]! : 0) * 4096;
      const at = (k < 4 ? 0 : HALF) + c * 4 + (k & 3);
      if (D[at] !== v) { D[at] = v; dirty = true; }
    }
    return dirty;
  }
  dispose() { this.tex.dispose(); }
}
