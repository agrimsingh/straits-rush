/** Lighter index lists over the vertices of the fitted diners and pedestrians, each held to an error of about a pixel where it is used. */
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { VF, type Body } from '../dinefit/data';
import type { Geometry } from '../pedfit/format';

type Steps = [number, number][][];
/** Per level of the bodies: [from this many metres, error in metres]. */
export const STEPS: Steps = [
  [[2, 0.003], [3.5, 0.006]],
  [[6, 0.008], [10, 0.014]],
  [[14, 0.02]],
];
export const PED_STEPS: Steps = [
  [[3, 0.004], [6, 0.008]],
  [[8, 0.01], [14, 0.016]],
  [[20, 0.022]],
];

/** Metres one pixel spans per metre of distance in the 720-line, 55° view the steps were set for. */
const PIXEL = (2 * Math.tan((55 * Math.PI) / 360)) / 720;
/** Factor on distance that keeps the error within about a pixel in sharper or narrower views. */
export const reach = (fov: number, lines: number) => Math.min(1, (2 * Math.tan((fov * Math.PI) / 360)) / Math.max(1, lines) / PIXEL);

/** Milliseconds a frame may spend making lists. */
const SLICE = 1.5;

export async function lighterReady() {
  if (!MeshoptSimplifier.supported) return false;
  await MeshoptSimplifier.ready;
  return true;
}

/** One level of one body: positions, five attributes (normal, uv) and indices into them. */
interface Mesh { pos: Float32Array; attr: Float32Array; index: Uint32Array; ids: Uint32Array }

/** Gathers the vertices `src` uses, so simplifying touches only those. */
function gather(src: ArrayLike<number>, read: (id: number, pos: Float32Array, p: number, attr: Float32Array, a: number) => void): Mesh {
  const seen = new Map<number, number>(), ids: number[] = [], index = new Uint32Array(src.length);
  for (let i = 0; i < src.length; i++) {
    let k = seen.get(src[i]!);
    if (k === undefined) { k = ids.length; seen.set(src[i]!, k); ids.push(src[i]!); }
    index[i] = k;
  }
  const pos = new Float32Array(ids.length * 3), attr = new Float32Array(ids.length * 5);
  ids.forEach((id, k) => read(id, pos, k * 3, attr, k * 5));
  return { pos, attr, index, ids: Uint32Array.from(ids) };
}

function lighten(M: Mesh, err: number): Uint32Array | null {
  const [out] = MeshoptSimplifier.simplifyWithAttributes(M.index, M.pos, 3, M.attr, 5, [0.02, 0.02, 0.02, 0.5, 0.5], null, 0, err, ['ErrorAbsolute']);
  return out.length < 60 || out.length > M.index.length * 0.9 ? null : out.map((k) => M.ids[k]!);
}

/** Lists made the first time they are asked for. Unless `eager`, a frame makes only a few and the rest wait. */
class Lazy<T> {
  private made: (T[] | undefined)[] = [];
  private until = 0;
  constructor(private steps: Steps, private eager: boolean, private mesh: (k: number, l: number) => Mesh, private keep: (list: Uint32Array | null, k: number, l: number, before: T | null) => T | null) {}
  frame() { this.until = performance.now() + SLICE; }
  pick(k: number, l: number, d: number): T | null {
    const S = this.steps[l];
    if (!S || d < S[0]![0]) return null;
    let s = 0;
    while (s + 1 < S.length && d >= S[s + 1]![0]) s++;
    const at = k * 4 + l;
    let L = this.made[at];
    if (!L) {
      if (!this.eager && performance.now() > this.until) return null;
      const M = this.mesh(k, l);
      let before: T | null = null;
      L = this.made[at] = S.map(([, err]) => (before = this.keep(lighten(M, err), k, l, before)) as T);
    }
    return L[s]!;
  }
}

type Range = [number, number];
export interface Lean {
  /** The original indices followed by room for the lighter lists. */
  index: Float32Array;
  /** Whether `index` grew since this was last asked. */
  grew(): boolean;
  frame(): void;
  /** The list to draw body k at level l from d metres. */
  pick(k: number, l: number, d: number): Range;
}

export function leanBodies(bodies: Body[], verts: Float32Array, index: Uint32Array, eager: boolean, steps = STEPS, packed?: ((id: number, pos: Float32Array, p: number, attr: Float32Array, a: number) => void) | null): Lean {
  let room = 0;
  for (const B of bodies) steps.forEach((S, l) => { room += Math.ceil(B.lods[l]![1] * 0.7) * S.length; });
  const all = new Float32Array(Math.ceil((index.length + room) / 1024) * 1024);
  all.set(index);
  let at = index.length, grown = false;
  const src: ArrayLike<number> & { subarray(a: number, b: number): ArrayLike<number> } = packed ? all : index;
  if (packed) verts = new Float32Array(0);
  const read = packed ?? ((id: number, pos: Float32Array, p: number, attr: Float32Array, a: number) => {
    const q = id * VF;
    pos[p] = verts[q]!; pos[p + 1] = verts[q + 1]!; pos[p + 2] = verts[q + 2]!;
    attr[a] = verts[q + 4]!; attr[a + 1] = verts[q + 5]!; attr[a + 2] = verts[q + 6]!; attr[a + 3] = verts[q + 3]! * 4; attr[a + 4] = verts[q + 12]! * 4;
  });
  const lazy = new Lazy<Range | null>(steps, eager, (k, l) => { const [f, c] = bodies[k]!.lods[l]!; return gather(src.subarray(f, f + c), read); }, (list, _k, _l, before) => {
    if (!list || at + list.length > all.length) return before;
    all.set(list, at); at += list.length; grown = true;
    return [at - list.length, list.length];
  });
  return { index: all, grew: () => { const g = grown; grown = false; return g; }, frame: () => lazy.frame(), pick: (k, l, d) => lazy.pick(k, l, d) ?? bodies[k]!.lods[l]! };
}

export interface LeanPeds<P> { frame(): void; pick(i: number, l: number, d: number): P | null }

/** `g` may be a reader that writes position, then normal and texture coordinate. */
export function leanPeds<P extends { index: Uint32Array }>(g: Geometry | ((id: number, pos: Float32Array, p: number, attr: Float32Array, a: number) => void), bodies: P[][], eager: boolean, steps = PED_STEPS): LeanPeds<P> {
  const read = (id: number, pos: Float32Array, p: number, attr: Float32Array, a: number) => {
    if (typeof g === 'function') { g(id, pos, p, attr, a); attr[a + 3] *= 4; attr[a + 4] *= 2; return; }
    for (let c = 0; c < 3; c++) { pos[p + c] = g.pos[id * 3 + c]!; attr[a + c] = g.nrm[id * 4 + c]! / 127; }
    attr[a + 3] = g.uv[id * 2]! * 4; attr[a + 4] = g.uv[id * 2 + 1]! * 2;
  };
  return new Lazy<P | null>(steps, eager, (k, l) => gather(bodies[k]![l]!.index, read), (list, _k, _l, before) => (list ? ({ index: list } as P) : before));
}
