interface Source { binary(path: string): Promise<ArrayBuffer>; release(path: string): void }

/** Reads a model file again when something left undecoded is needed. Concurrent readers share one fetch. */
export function refetcher<F>(assets: Source, path: string, parse: (b: ArrayBuffer) => F): <T>(use: (f: F) => Promise<T> | T) => Promise<T> {
  let open: Promise<F> | null = null, users = 0;
  return async (use) => {
    users++;
    open ??= assets.binary(path).then(parse);
    try { return await use(await open); }
    finally { if (--users === 0) { open = null; assets.release(path); } }
  };
}

/** Mesh levels of a model, some decoded only when first needed. */
export class LazyLods<G> {
  private later = new Map<number, () => Promise<G>>();
  private busy = new Map<number, Promise<void>>();

  constructor(readonly lods: G[]) {}

  defer(i: number, make: () => Promise<G>) { this.later.set(i, make); }

  /** Hand over a level decoded elsewhere. */
  put(i: number, g: G) { if (!this.busy.has(i) && this.later.delete(i)) this.lods[i] = g; }

  async need(i: number): Promise<void> {
    const make = this.later.get(i);
    if (!make) return;
    let p = this.busy.get(i);
    if (!p) {
      p = make().then((g) => { this.lods[i] = g; this.later.delete(i); }).finally(() => this.busy.delete(i));
      this.busy.set(i, p);
    }
    await p;
  }
}

/** Every level of a model; each is decoded from a fresh read of the file on first use. */
export function lazyLevels<F, G>(count: number, read: <T>(use: (f: F) => Promise<T>) => Promise<T>, decode: (f: F, i: number) => Promise<G>): LazyLods<G> {
  const set = new LazyLods<G>(new Array<G>(count));
  for (let i = 0; i < count; i++) set.defer(i, () => read((f) => decode(f, i)));
  return set;
}

/** One value per key, shared by every caller. */
export function shared<T>(map: Map<string, T>, key: string, make: () => T): T {
  let v = map.get(key);
  if (v === undefined) map.set(key, (v = make()));
  return v;
}

/** The level asked for, or the nearest coarser one that is decoded. */
export const levelOr = <G>(lods: readonly G[], i: number): G => lods[i] ?? lods[i + 1] ?? lods[i + 2];
