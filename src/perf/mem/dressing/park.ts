// Lets go of the working storage of geometry builders once their output has been copied out.
import { canRelease } from '../../../core/releaseCopy';
import { dressingSave, dressingStats, noteFreed, tracing } from './stats';

type Typed = Float32Array | Uint32Array;
type Kept = Float32Array | Uint32Array | Uint16Array;

const parked = new WeakMap<object, Set<string>>();
const lengths = new WeakMap<object, number>();
/** Builders that were read after parking keep their storage from then on. */
const reused = new WeakSet<object>();

function plain(o: object, key: string, value: unknown) {
  Object.defineProperty(o, key, { value, writable: true, enumerable: true, configurable: true });
  parked.get(o)?.delete(key);
  if (key === 'idx') lengths.delete(o);
}

function hold(o: object, key: string, bytes: number, what: string, make: () => unknown) {
  let keys = parked.get(o);
  if (!keys) parked.set(o, (keys = new Set()));
  keys.add(key);
  noteFreed(what, bytes);
  Object.defineProperty(o, key, {
    enumerable: true, configurable: true,
    get() {
      const v = make();
      plain(o, key, v);
      reused.add(o);
      dressingStats.restored++; dressingStats.restoredBytes += bytes;
      if (tracing && dressingStats.trace.length < 40) dressingStats.trace.push(`${what}.${key} ${bytes}\n${new Error().stack}`);
      return v;
    },
    set(v) { plain(o, key, v); },
  });
}

const open = (o: object, key: string) => !reused.has(o) && !parked.get(o)?.has(key) && Object.prototype.hasOwnProperty.call(o, key);

interface Attr { array: ArrayLike<number>; data?: Attr; version?: number }
interface Built { attributes: Record<string, Attr>; index: Attr | null }
const bufOf = (a: Attr) => a.data ?? a;

interface Job { o: WeakRef<object>; key: string; src: WeakRef<ArrayLike<number>>; kept: WeakRef<Attr>; orig: WeakRef<ArrayLike<number>>; n: number; what: string; list: boolean }
let jobs: Job[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
/** Builders are often read again in the task that built them, so parking waits a little. */
const DELAY_MS = 1500;

function same(a: ArrayLike<number>, b: ArrayLike<number>, n: number) {
  if (b.length !== n) return false;
  for (let i = 0; i < n; i++) if (a[i] !== b[i] && a[i] === a[i]) return false;
  return true;
}

// Restorers are made in scopes of their own and hold only the attribute, so its array can be let go elsewhere.
const listFrom = (kept: Attr) => () => Array.from(kept.array);
const typedFrom = (kept: Attr, Ctor: new (n: number) => Typed, cap: number, n: number) => () => {
  const b = new Ctor(cap), k = kept.array as Kept;
  b.set(k.subarray(0, Math.min(n, k.length)));
  return b;
};

function park(j: Job) {
  const o = j.o.deref(), src = j.src.deref(), kept = j.kept.deref();
  if (!o || !src || !kept || !open(o, j.key)) return;
  if ((o as Record<string, unknown>)[j.key] !== src) return;
  // A copy already let go after upload is compared through its original, so that it is not fetched back.
  const away = !!Object.getOwnPropertyDescriptor(kept, 'array')?.get, copy = away ? j.orig.deref() : kept.array;
  if (away ? kept.version || (copy && !same(src, copy, j.n)) : !same(src, copy!, j.n)) return;
  if (j.list) {
    lengths.set(o, j.n);
    hold(o, j.key, j.n * 8, j.what, listFrom(kept));
    return;
  }
  const a = src as Typed, Ctor = a.constructor as new (n: number) => Typed, cap = a.length;
  hold(o, j.key, a.byteLength, j.what, typedFrom(kept, Ctor, cap, j.n));
}

/** Park every builder waiting. */
export function flushParked() {
  if (timer) { clearTimeout(timer); timer = null; }
  const now = jobs; jobs = [];
  for (const j of now) park(j);
}

function later(o: object, key: string, n: number, kept: Attr | null, what: string, list = false) {
  if (!kept || !open(o, key)) return;
  const src = (o as Record<string, ArrayLike<number>>)[key]!;
  if (!src.length || (list ? !Array.isArray(src) || src.length !== n : src.length < n)) return;
  jobs.push({ o: new WeakRef(o), key, src: new WeakRef(src), kept: new WeakRef(kept), orig: new WeakRef(kept.array), n, what, list });
  timer ??= setTimeout(flushParked, DELAY_MS);
}

/** Park `o[key]` at once, reading through the attribute of `g` if asked again. */
export function parkNow(o: object, key: string, g: Built, what: string) {
  const kept = bufOf(g.attributes.position!), n = kept.array.length;
  if (!n) return;
  hold(o, key, n * 4, what, typedFrom(kept, Float32Array, n, n));
}

/** Length of the index list `o.idx`, without restoring it. */
export const listLength = (o: { idx: number[] }): number => lengths.get(o) ?? o.idx.length;

/**
 * Drop the builder storage that `g` was copied from, shortly after. Reading a field again yields a private copy
 * at the original capacity. Storage that has diverged from the copy by then is kept.
 */
export function parkBuilder(o: object, g: Built, field: string | null, what: string, index?: 'typed' | 'list') {
  if (!dressingSave()) return;
  const b = bufOf(g.attributes.position!);
  if (field) later(o, field, b.array.length, b, what);
  if (g.index && index) later(o, 'idx', g.index.array.length, g.index, what, index === 'list');
}

const GEO: [string, string][] = [['pos', 'position'], ['nrm', 'normal'], ['uv', 'aUv'], ['col', 'color'], ['m4', 'aMat'], ['e4', 'aExt'], ['lit', 'aLit']];

let throwaway = false;
/** Build geometry from a builder that is discarded right away. */
export function buildOnce<T>(g: { build(): T }): T {
  throwaway = true;
  try { return g.build(); } finally { throwaway = false; }
}

/** Park the per-attribute stores of a trackside builder. */
export function parkGeo(o: object, g: Built) {
  if (!dressingSave()) return;
  if (throwaway) return;
  const r = o as Record<string, object>;
  for (const [f, k] of GEO) later(r[f]!, 'a', g.attributes[k]!.array.length, g.attributes[k]!, 'trackside builder');
  if (g.index) later(o, 'idx', g.index.array.length, g.index, 'trackside builder', true);
}

/** Empty the stores of a trackside builder that will not be filled again. Appending still works. */
export function emptyGeo<T extends object>(o: T): T {
  if (!dressingSave()) return o;
  const r = o as Record<string, { a: Float32Array; n: number }>;
  let n = 0;
  for (const [f] of GEO) { const s = r[f]!; n += s.a.byteLength; s.a = new Float32Array(0); s.n = 0; }
  Object.assign(o, { idx: [], count: 0 });
  noteFreed('trackside builder', n);
  return o;
}

/** Let go of the full-precision light maps of a bake once they are in textures. */
export function dropBakeMaps(b: { light: Float32Array; aux: Float32Array; rubber: Uint8Array } | undefined) {
  if (!b || !dressingSave() || !canRelease()) return;
  noteFreed('trackside bake', b.light.byteLength + b.aux.byteLength + b.rubber.byteLength);
  b.light = new Float32Array(0); b.aux = new Float32Array(0); b.rubber = new Uint8Array(0);
}
