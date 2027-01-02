import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { liveCanvases, rewrite, wantsSoftCanvas } from '../../../../scripts/softcanvas.mjs';
import { decide, isDesktopChromium, setSoft, softCanvas, tagWorkers, WORKER_TAG } from './soft';

const chrome = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36', userAgentData: { mobile: false, brands: [{ brand: 'Chromium' }] } };
const safari = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15' };
const firefox = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:150.0) Gecko/20100101 Firefox/150.0' };
const android = { userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/150.0.0.0 Mobile Safari/537.36', userAgentData: { mobile: true, brands: [{ brand: 'Chromium' }] } };

afterEach(() => setSoft(undefined));

describe('softcanvas', () => {
  it('applies to desktop Chromium only', () => {
    expect(isDesktopChromium(chrome)).toBe(true);
    for (const n of [safari, firefox, android, undefined]) expect(isDesktopChromium(n)).toBe(false);
    expect(decide({ navigator: chrome }, true)).toBe(true);
    expect(decide({ navigator: chrome }, false)).toBe(false);
  });

  it('follows the page inside workers', () => {
    expect(decide({ WorkerGlobalScope: {}, name: WORKER_TAG, navigator: chrome }, true)).toBe(true);
    expect(decide({ WorkerGlobalScope: {}, name: '', navigator: chrome }, true)).toBe(false);
  });

  it('asks for main memory on large hidden canvases and keeps other settings', () => {
    setSoft(true);
    expect(softCanvas({ width: 2048, height: 2048 })).toEqual({ willReadFrequently: true });
    expect(softCanvas({ width: 2048, height: 1024 }, { alpha: false })).toEqual({ alpha: false, willReadFrequently: true });
    expect(softCanvas({ width: 64, height: 64 })).toBeUndefined();
    expect(softCanvas({ width: 1024, height: 1024, isConnected: true })).toBeUndefined();
    expect(softCanvas(null)).toBeUndefined();
    setSoft(false);
    const o = { alpha: false };
    expect(softCanvas({ width: 2048, height: 2048 }, o)).toBe(o);
  });

  it('names workers it starts', () => {
    class W { constructor(public url: string | URL, public o?: WorkerOptions) {} }
    const g = { Worker: W as unknown as typeof Worker };
    setSoft(true); tagWorkers(g);
    expect((new g.Worker('a', { type: 'module' }) as unknown as W).o).toEqual({ type: 'module', name: WORKER_TAG });
    expect((new g.Worker('a', { name: 'mine' }) as unknown as W).o).toEqual({ name: 'mine' });
  });

  it('rewrites world code and leaves the interface alone', () => {
    expect(rewrite("const g = c.getContext('2d')!;")).toBe("const g = c.getContext('2d', __softCanvas(c))!;");
    expect(rewrite("x = this.canvas?.getContext('2d')")).toBe("x = this.canvas?.getContext('2d', __softCanvas(this.canvas))");
    expect(rewrite("c.getContext('2d', { alpha: false })")).toBe("c.getContext('2d', __softCanvas(c, { alpha: false }))");
    expect(rewrite("c.getContext('2d', { willReadFrequently: true })")).toBeNull();
    expect(rewrite("f().c.getContext('2d')")).toBeNull();
    expect(wantsSoftCanvas('src/world/edge/atlas.ts')).toBe(true);
    for (const f of ['src/ui/hud/minimap.ts', 'src/vehicles/ui.ts', 'src/debug/overlay/overlay.ts', 'src/world/roads/signals/sign-batch.ts', 'src/world/a.test.ts']) expect(wantsSoftCanvas(f)).toBe(false);
  });

  it('names live atlases that exist and create a context', () => {
    for (const f of liveCanvases()) {
      expect(wantsSoftCanvas(f)).toBe(false);
      expect(readFileSync(f, 'utf8')).toMatch(/getContext\('2d'/);
    }
  });
});
