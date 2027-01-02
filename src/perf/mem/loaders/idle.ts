import { memSave } from '../flags';

/** Workers can't see the page's switches, so savings in shared transport code stay on the page. */
export const saveOnPage = () => memSave('loaders') && typeof (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope === 'undefined';

/** Calls `drop(key)` for every key left untouched for `ms`. A key needed again after that is kept four times longer each time. */
export class IdleDrop<K> {
  private due = new Map<K, number>();
  private drops = new Map<K, number>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private ms: number, private drop: (k: K) => void, private now: () => number = () => Date.now()) {}

  touch(k: K) {
    const ms = this.ms * 4 ** Math.min(3, this.drops.get(k) ?? 0);
    this.due.set(k, this.now() + ms);
    this.arm(ms);
  }

  private armedAt = 0;

  private arm(ms: number) {
    const at = this.now() + ms;
    if (this.timer) { if (at >= this.armedAt) return; clearTimeout(this.timer); }
    this.armedAt = at;
    this.timer = setTimeout(() => { this.timer = null; this.sweep(); }, ms);
    (this.timer as { unref?: () => void }).unref?.();
  }

  sweep() {
    const t = this.now();
    let next = Infinity;
    for (const [k, at] of this.due) {
      const left = at - t;
      if (left <= 0) { this.due.delete(k); this.drops.set(k, (this.drops.get(k) ?? 0) + 1); this.drop(k); } else next = Math.min(next, left);
    }
    if (next < Infinity) this.arm(next);
  }
}

/** Let go of the file bytes a finished glTF parse keeps. The JSON and associations stay. */
export function dropParserBytes(g: { parser?: unknown }) {
  const p = g.parser as any;
  if (!memSave('loaders') || !p) return;
  p.cache?.removeAll?.();
  for (const e of Object.values<any>(p.extensions ?? {})) if (e && typeof e === 'object' && 'body' in e) e.body = null;
}
