// Marks pieces of Marina One's geometry so the material pass can restyle or slim them without moving vertices.
import { surface, type MeshBuilder, type Surface } from '../_kit/kit';

/** Finish classes, read by the shader as lmU1.z. */
export const C = {
  none: 0,
  // glazing
  office: 1, plain: 2, inner: 3, core: 4, recess: 5, ground: 6, homeRecess: 7, homeGround: 8, home: 9, homeInner: 10,
  // solids
  column: 11, homeColumn: 12, blade: 13, shade: 14, under: 15, trim: 16, dark: 17, mast: 18, stair: 19, frame: 20, frameDark: 21,
  slab: 22, ribbon: 23, canopy: 24, glazed: 25, steel: 26, soffit: 27, plinth: 28, beam: 29, notch: 30, flute: 31, louvre: 32, pale: 33,
  // shaded office glazing on the farthest LOD, which has no modelled shades
  officeFar: 34,
  // remodelled podium
  boxGlass: 60, voidGlass: 61, homeGlass: 62, balustrade: 63,
  innerCol: 71, edgeSlab: 72, sheet: 73, backWall: 74, stay: 75, fascia: 76,
  clad: 77, pier: 78, drum: 79, under2: 80, fin2: 81, nose: 82, pale2: 83, barrel: 84,
  // interiors
  wall: 40, feature: 41, shop: 42, floor: 43, ceil: 44, stuff: 45, light: 46,
  // clear glass
  clear: 50, clearUp: 51, rail: 52,
} as const;

/** What happens to a piece by day, read as lmU1.w. */
export const T = { keep: 0, hide: 1, thin: 2, oldA: 3, newA: 4, newB: 6, newC: 7, oldThin: 8, fatA: 9, newD: 10, oldC: 11, farThin: 12, farFat: 13, oldE: 14, newE: 15 } as const;

let classes = new Map<Surface, number>();
let tag = 0, over = 0;
const cache = new Map<string, Surface>();

export function setClasses(m: Map<Surface, number>) { classes = m; }

function retag(s: Surface): Surface {
  if (s.material || !s.uber) return s;
  const cls = over || classes.get(s) || 0;
  if (!cls && !tag) return s;
  const key = `${s.index}:${cls}:${tag}`;
  let r = cache.get(key);
  if (!r) {
    const p = Array.from({ length: 8 }, (_, i) => s.spec.params?.[i] ?? 0);
    p[6] = cls; p[7] = tag;
    // The seed is pinned so the surface keeps the variation it had.
    r = surface({ ...s.spec, seed: s.spec.seed ?? s.index * 7.31, params: p, uber: s.uber });
    cache.set(key, r);
  }
  return r;
}

/** Install the tagging on a builder. */
export function installTags(b: MeshBuilder) {
  const prev = b.remap;
  tag = 0; over = 0;
  b.remap = (s) => retag(prev ? prev(s) : s);
}

/** Whether this build carries the remodelled podium. */
export const remodels = (b: MeshBuilder) => b.near && b.atLeast('medium');

/** Build `fn` with a daytime treatment and, optionally, another finish class. */
export function mark(t: number, fn: () => void, cls = 0) {
  const t0 = tag, o0 = over;
  // Pieces inside a replaced or added group keep that group's treatment.
  if (!(t0 >= 3 && t === 0)) tag = t;
  if (cls) over = cls;
  fn();
  tag = t0; over = o0;
}
