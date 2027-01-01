import type { TileBuilder, TileBuildOutput } from '../../../core/world-types';
import { meshArrays, prepareOutput } from './prep';
import type { PoolJobMsg, WorkerLike } from './pool';

export type BuilderTable = Record<string, () => Promise<{ default: TileBuilder }>>;

/** Executes build jobs. Shared by the worker and the in-process fallback. */
export class BuildHost {
  private ready = new Map<string, Promise<TileBuilder>>();
  private cancelled = new Set<number>();
  private active = new Set<number>();
  constructor(private table: BuilderTable) {}

  private load(path: string, base: string) {
    let p = this.ready.get(path);
    if (!p) {
      const key = '/src/' + path.replace(/^\/?(src\/)?/, '');
      p = (async () => {
        if (!this.table[key]) throw new Error(`no builder ${path}`);
        const b = (await this.table[key]()).default;
        await b.init?.(base);
        return b;
      })();
      p.catch(() => this.ready.delete(path));
      this.ready.set(path, p);
    }
    return p;
  }
  warm(path: string, base: string) { this.load(path, base).catch(() => {}); }
  cancel(job: number) { if (this.active.has(job)) this.cancelled.add(job); }

  async run(m: PoolJobMsg, started?: () => void): Promise<{ msg: { job: number; out?: TileBuildOutput | null; error?: string; init?: boolean }; transfer: Transferable[] }> {
    const { job, path, input, prep } = m;
    this.active.add(job);
    let loading = true;
    try {
      const b = await this.load(path, input.assetBase);
      loading = false;
      started?.();
      if (this.cancelled.has(job)) return { msg: { job, out: null }, transfer: [] };
      input.cancelled = () => this.cancelled.has(job);
      let out = await b.build(input);
      if (this.cancelled.has(job)) out = null;
      if (out && prep) prepareOutput(out, prep);
      const transfer = new Set<Transferable>(out?.transfer ?? []);
      for (const md of out?.meshes ?? []) for (const a of meshArrays(md)) if (a.buffer instanceof ArrayBuffer) transfer.add(a.buffer);
      if (out) delete out.transfer;
      return { msg: { job, out }, transfer: [...transfer] };
    } catch (err: any) {
      const msg: { job: number; error: string; init?: boolean } = { job, error: String(err?.stack ?? err) };
      if (loading) msg.init = true;
      return { msg, transfer: [] };
    } finally { this.active.delete(job); this.cancelled.delete(job); }
  }
}

/** Worker stand-in for environments without Worker support. */
export function localWorker(table: BuilderTable): WorkerLike {
  const host = new BuildHost(table);
  let alive = true;
  const w: WorkerLike = {
    onmessage: null, onerror: null,
    postMessage(m: any) {
      if (m.type === 'cancel') host.cancel(m.job);
      else void host.run(m).then(({ msg }) => { if (alive) w.onmessage?.({ data: msg }); });
    },
    terminate() { alive = false; },
  };
  return w;
}
