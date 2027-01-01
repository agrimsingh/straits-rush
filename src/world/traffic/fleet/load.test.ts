import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateNow, stripFunctions, transferables, type Generated } from './generate';
import { loadFleet, prepareFleet } from './load';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const hasFunction = (v: any): boolean => typeof v === 'function' || (!!v && typeof v === 'object' && !ArrayBuffer.isView(v) && Object.values(v).some(hasFunction));

describe('fleet loading', () => {
  it('keeps every data field and drops functions at any depth', () => {
    class Shape { size = 2; curve = (x: number) => x; area() { return 4; } }
    const shared = { a: 1 };
    const src: any = { id: 'x', later: { list: [1, { fn() {}, keep: 'y' }], shape: new Shape() }, shared, again: shared, none: undefined, build() {} };
    src.self = src;
    const out: any = stripFunctions(src);
    expect(out.later).toEqual({ list: [1, { keep: 'y' }], shape: { size: 2 } });
    expect(out.again).toBe(out.shared);
    expect(out.self).toBe(out);
    delete out.self;
    expect(hasFunction(out)).toBe(false);
    expect('none' in out).toBe(true);
  });

  it('survives transfer from a worker unchanged and reuses prepared work', async () => {
    const ref = generateNow();
    let made = 0;
    vi.stubGlobal('Worker', class {
      onmessage?: (e: { data: Generated }) => void;
      constructor() {
        made++;
        const g = generateNow();
        const data = structuredClone(g, { transfer: transferables(g) });
        setTimeout(() => this.onmessage?.({ data }), 0);
      }
      terminate() {}
    });
    prepareFleet(); prepareFleet();
    const got = await loadFleet();
    expect(made).toBe(1);
    expect(hasFunction(got.models)).toBe(false);
    expect(got).toEqual(ref);
  });

  it('falls back to the main thread when the worker fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('Worker', class {
      onerror?: (e: { message: string }) => void;
      constructor() { setTimeout(() => this.onerror?.({ message: 'blocked' }), 0); }
      terminate() {}
    });
    const got = await loadFleet();
    expect(warn).toHaveBeenCalledOnce();
    expect(got.models.length).toBeGreaterThan(5);
  });
});
