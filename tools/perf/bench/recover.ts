// Reopens benchmark pages that failed to start or lost GPU timer queries, which a GPU reset during loading causes.

export interface PageInfo { timer: string; hasQuery?: boolean; lost?: boolean; renderer?: string }
export interface Opened { info: PageInfo }

export interface RecoverOptions<P extends Opened> {
  open(): Promise<P>;
  close(p: P): Promise<unknown>;
  /** Called before each new attempt. */
  reset?(why: string): Promise<unknown>;
  log?(msg: string): void;
  /** Extra attempts. 0 opens once and accepts whatever comes. */
  retries: number;
  /** Whether timer queries are expected on this machine. */
  wantQuery: boolean;
  pauseMs?: number;
  sleep?(ms: number): Promise<unknown>;
}

const SOFTWARE = /swiftshader|llvmpipe/i;

/** Why a started page is unfit to measure, or null. */
export function unfit(i: PageInfo, wantQuery: boolean): string | null {
  if (i.lost) return 'WebGL context lost while loading';
  if (wantQuery && i.timer !== 'query' && i.hasQuery !== false && !SOFTWARE.test(i.renderer ?? '')) return 'fell back to sync timing';
  return null;
}

/**
 * Opens a page, trying again when it fails to start or is unfit. The last attempt keeps a page with sync timing,
 * so a machine whose queries never work still gets a result. A lost context is never kept.
 */
export async function openHealthy<P extends Opened>(o: RecoverOptions<P>): Promise<P & { recovered?: string[] }> {
  const sleep = o.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const recovered: string[] = [];
  for (let n = 0; ; n++) {
    const last = n >= o.retries;
    let why: string;
    try {
      const p = await o.open();
      const bad = o.retries > 0 ? unfit(p.info, o.wantQuery) : null;
      if (!bad || (last && !p.info.lost)) return recovered.length ? Object.assign(p, { recovered }) : p;
      await o.close(p).catch(() => {});
      if (last) throw new Error(bad);
      why = bad;
    } catch (e) {
      if (last) throw e;
      why = String((e as Error)?.message ?? e).split('\n')[0].slice(0, 200);
    }
    recovered.push(why);
    o.log?.(`${why}; reopening (${n + 1}/${o.retries})`);
    await sleep((o.pauseMs ?? 3000) * (n + 1));
    await o.reset?.(why);
  }
}
