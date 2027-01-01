/** Shares one loaded cabin among the trains of a stock type and frees it when the last one goes. */
export interface Usage { bytes: number; tex: number }
interface Entry<T> { users: number; ready: Promise<T | null>; value: T | null; use: Usage }

export class Residency<T> {
  private all = new Map<string, Entry<T>>();
  private extra: Usage = { bytes: 0, tex: 0 };
  /** Called whenever the total changes. */
  changed: (() => void) | null = null;

  constructor(private load: (id: string) => Promise<T | null>, private measure: (v: T) => Usage, private free: (v: T) => void) {}

  acquire(id: string): { ready: Promise<T | null>; release(): void } {
    let e = this.all.get(id);
    if (!e) {
      const n: Entry<T> = { users: 0, ready: null!, value: null, use: { bytes: 0, tex: 0 } };
      n.ready = this.load(id).then((v) => {
        if (!v) return null;
        if (this.all.get(id) !== n) { this.free(v); return null; }
        n.value = v; n.use = this.measure(v); this.changed?.();
        return v;
      });
      this.all.set(id, (e = n));
    }
    const held = e; held.users++;
    let done = false;
    return {
      ready: held.ready,
      release: () => {
        if (done) return;
        done = true;
        if (--held.users > 0) return;
        this.all.delete(id);
        if (held.value) { this.free(held.value); held.value = null; this.changed?.(); }
      },
    };
  }

  /** Memory owned by single trains. */
  add(bytes: number, tex = 0) {
    this.extra.bytes += bytes; this.extra.tex += tex;
    this.changed?.();
  }

  usage(): Usage {
    let { bytes, tex } = this.extra;
    for (const e of this.all.values()) if (e.value) { bytes += e.use.bytes; tex += e.use.tex; }
    return { bytes, tex };
  }

  get resident() { return [...this.all].filter(([, e]) => e.value).map(([id]) => id); }
}
