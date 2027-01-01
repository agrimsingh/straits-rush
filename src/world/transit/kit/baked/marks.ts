/**
 * Records which procedural geometry a baked hall supersedes, and the layout both share.
 * No rendering dependencies: station builders and the offline exporter use it.
 */
import type { Build } from '../build';
import { P, type MeshBuf } from '../mesh';

export type PartKind = 'shell' | 'bank' | 'screens' | 'bench' | 'stand' | 'guardRail' | 'guide' | 'lift' | 'ceiling' | 'block';
export interface Part { kind: PartKind; [k: string]: unknown }
interface Range { buf: MeshBuf; i0: number; i1: number; glass: boolean }

/** Where one hall's superseded triangles sit in a chunk mesh. */
export interface Split {
  total: number;
  /** Indices before every superseded range of this mesh. */ kept: number;
  /** This hall's range [from, to). */ from: number; to: number;
  verts: number;
  /** Fingerprint of the superseded positions. */ hash: string;
}

export interface MarksOptions {
  /** Name of the hall within its station. */ id: string;
  /** Path of the manifest under `/__cursor/assets/transit/`. */ manifest: string;
  /** Chunk of procedural signs shown only with this hall. */ signs?: string;
  /** Custom patterns, such as artwork, that stay procedural inside marked geometry. */ keep?: number[];
}

/** FNV-1a over the positions of the indexed vertices, to the centimetre. */
export function hashGeometry(pos: ArrayLike<number>, idx: ArrayLike<number>, from: number, to: number) {
  let h = 0x811c9dc5;
  for (let i = from; i < to; i++) for (let k = 0; k < 3; k++) h = Math.imul(h ^ (Math.round(pos[idx[i] * 3 + k] * 100) | 0), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export class Marks {
  parts: Part[] = [];
  ranges: Range[] = [];
  readonly splits = new Map<string, Split>();
  layout: Record<string, unknown> = {};

  constructor(readonly B: Build, readonly opt: MarksOptions) {
    const list = registry.get(B) ?? []; list.push(this); registry.set(B, list);
  }
  get id() { return this.opt.id; }

  /** Run `fn` and mark the geometry it emits as superseded. Signs and artwork inside it are kept. */
  mark<T>(part: Part | null, fn: () => T): T {
    const { o, g } = this.B, i0 = o.idx.n, g0 = g.idx.n;
    const out = fn();
    if (part && part.kind !== 'shell' && part.kind !== 'ceiling' && !(part.kind === 'lift' && this.parts.some((p) => p.kind === 'lift'))) this.parts.push(part);
    if (o.idx.n > i0) this.ranges.push({ buf: o, i0, i1: o.idx.n, glass: false });
    if (g.idx.n > g0) this.ranges.push({ buf: g, i0: g0, i1: g.idx.n, glass: true });
    return out;
  }

  /** Whether a marked triangle stays in the procedural mesh. */
  keeps(r: Range, v: number) {
    if (r.glass) return false;
    const p = r.buf.surf.data[v * 4];
    return p === P.sign || !!this.opt.keep?.includes(p);
  }
}

const registry = new WeakMap<object, Marks[]>();
/** The baked halls a build has marked. */
export const marksOf = (B: object): Marks[] => registry.get(B) ?? [];

/**
 * Moves superseded triangles behind the kept ones in every chunk, one range per hall.
 * The first hall comes last, so hiding it alone only shortens the draw range. Call once the build is complete.
 */
export function finishMarks(B: Build) {
  const all = marksOf(B);
  for (const [name, c] of B.chunks) for (const [buf, tag] of [[c.o, 'o'], [c.g, 'g']] as const) {
    if (!all.some((m) => m.ranges.some((r) => r.buf === buf))) continue;
    const I = buf.idx.data, n = buf.idx.n, owner = new Int16Array(n / 3).fill(-1);
    all.forEach((m, k) => { for (const r of m.ranges) if (r.buf === buf) for (let i = r.i0; i < r.i1; i += 3) if (!m.keeps(r, I[i])) owner[i / 3] = k; });
    const out = new Uint32Array(n);
    let k = 0;
    const take = (who: number) => { for (let t = 0; t < owner.length; t++) if (owner[t] === who) { out[k++] = I[t * 3]; out[k++] = I[t * 3 + 1]; out[k++] = I[t * 3 + 2]; } };
    take(-1);
    const kept = k;
    for (let i = all.length - 1; i >= 0; i--) {
      const from = k; take(i);
      if (k > from || all[i].ranges.some((r) => r.buf === buf)) all[i].splits.set(`${name}/${tag}`, { total: n, kept, from, to: k, verts: buf.count, hash: hashGeometry(buf.pos.data, out, from, k) });
    }
    I.set(out);
  }
  for (const m of all) m.ranges = [];
}
