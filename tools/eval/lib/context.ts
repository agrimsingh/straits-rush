// Detects a lost WebGL context on the game's main canvas. A restored context is no better: textures whose CPU
// copies were dropped after upload come back empty, so every later frame of that page is suspect.
import { log } from './args';

export class ContextLostError extends Error {
  readonly contextLost = true;
  constructor(detail = '') {
    super(`WebGL context lost on the game canvas${detail ? ` (${detail})` : ''}; frames from this page are unreliable, reload the page`);
    this.name = 'ContextLostError';
  }
}

export const isContextLost = (e: unknown): boolean => !!e && ((e as ContextLostError).contextLost === true || /WebGL context lost/.test(String((e as Error).message ?? e)));

/** Init script. Records losses on every canvas; `lost()` reports only the main one, so released probe contexts don't count. */
export function watchContexts() {
  const W = window as any;
  if (W.__evalGl) return;
  const seen = new Map<HTMLCanvasElement, { gl: WebGLRenderingContext; lost: boolean }>();
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: any[]) {
    const c = (orig as any).call(this, type, ...rest);
    if (c && /webgl/.test(type) && !seen.has(this)) {
      const rec = { gl: c as WebGLRenderingContext, lost: false };
      seen.set(this, rec);
      this.addEventListener('webglcontextlost', () => { rec.lost = true; }, true);
    }
    return c;
  } as typeof orig;
  const main = (): HTMLCanvasElement | undefined => {
    const g = W.__game;
    let c: HTMLCanvasElement | undefined;
    try { c = (g?.renderer ?? g?.ctx?.renderer ?? g?.app?.ctx?.renderer)?.domElement; } catch { /* not built yet */ }
    if (c) return c;
    let best: HTMLCanvasElement | undefined;
    for (const k of seen.keys()) if (k.isConnected && (!best || k.width * k.height > best.width * best.height)) best = k;
    return best;
  };
  W.__evalGl = {
    lost() {
      const c = main(), rec = c && seen.get(c);
      if (!rec) return false;
      if (rec.gl.isContextLost()) rec.lost = true;
      return rec.lost;
    },
    /** Test hook: lose and restore the main context. */
    async force() {
      const c = main(), ext = c && seen.get(c)?.gl.getExtension('WEBGL_lose_context');
      if (!ext) return;
      const once = (t: string) => new Promise((r) => { c!.addEventListener(t, r, { once: true }); setTimeout(r, 5000); });
      const gone = once('webglcontextlost');
      ext.loseContext(); await gone;
      await new Promise((r) => setTimeout(r, 50));
      const back = once('webglcontextrestored');
      ext.restoreContext(); await back;
    },
  };
}

/** Test hook EVAL_FORCE_CONTEXT_LOSS=N: lose and restore the context before the Nth capture of the first page. `N!` does it on every page. */
export function forcedLoss(v = process.env.EVAL_FORCE_CONTEXT_LOSS) {
  const m = /^(\d+)(!?)$/.exec(v ?? '');
  return m ? { at: Number(m[1]), always: !!m[2] } : null;
}

export const watchScript = () => `(${watchContexts.toString()})();`;

/** Run `fn`; after a context loss, `reload` and run it once more. */
export async function retryOnLoss<T>(fn: () => Promise<T>, reload: () => Promise<unknown>, what = 'capture'): Promise<T> {
  try { return await fn(); } catch (e) {
    if (!isContextLost(e)) throw e;
    log(`${what}: WebGL context lost; reloading the page and retrying once`);
    await reload();
    try { return await fn(); } catch (e2) {
      if (isContextLost(e2)) throw new ContextLostError(`${what} failed again after a reload`);
      throw e2;
    }
  }
}
