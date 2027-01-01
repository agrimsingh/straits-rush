import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findChrome, launch, openRecovering, type Harness, type Session } from './browser';
import { ContextLostError, forcedLoss, isContextLost, retryOnLoss } from './context';

// A stand-in game page: one main WebGL canvas plus a probe canvas released on purpose.
const PAGE = `<!doctype html><body style="margin:0"><script>
const probe = document.createElement('canvas').getContext('webgl2');
probe.getExtension('WEBGL_lose_context').loseContext();
const c = document.createElement('canvas'); c.width = 64; c.height = 64; document.body.appendChild(c);
const gl = c.getContext('webgl2', { preserveDrawingBuffer: true });
c.addEventListener('webglcontextlost', (e) => e.preventDefault());
const draw = () => { gl.clearColor(0, 1, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); };
draw();
window.__game = { ready: Promise.resolve(), renderer: { domElement: c, getContext: () => gl }, step: draw, render: draw, getState: () => ({ manual: true }) };
window.lose = async (restore) => {
  const ext = gl.getExtension('WEBGL_lose_context');
  const once = (t) => new Promise((r) => c.addEventListener(t, r, { once: true }));
  const gone = once('webglcontextlost'); ext.loseContext(); await gone;
  if (!restore) return;
  await new Promise((r) => setTimeout(r, 20));
  const back = once('webglcontextrestored'); ext.restoreContext(); await back; draw();
};
</script>`;

let chrome = true;
try { findChrome(); } catch { chrome = false; }

describe('context loss retry', () => {
  it('retries once after a loss and passes other errors through', async () => {
    let runs = 0, reloads = 0;
    const reload = async () => { reloads++; };
    expect(await retryOnLoss(async () => { if (!runs++) throw new ContextLostError(); return 7; }, reload)).toBe(7);
    expect([runs, reloads]).toEqual([2, 1]);
    await expect(retryOnLoss(async () => { throw new ContextLostError(); }, reload, 'shot 3')).rejects.toThrow(/shot 3 failed again/);
    expect(reloads).toBe(2);
    await expect(retryOnLoss(async () => { throw new Error('boom'); }, reload)).rejects.toThrow('boom');
    expect(reloads).toBe(2);
    expect(isContextLost(new Error('x'))).toBe(false);
  });
  it('parses the forced-loss hook', () => {
    expect(forcedLoss('2')).toEqual({ at: 2, always: false });
    expect(forcedLoss('1!')).toEqual({ at: 1, always: true });
    expect(forcedLoss('')).toBeNull();
  });
});

describe.skipIf(!chrome)('context loss in the browser', () => {
  let srv: http.Server, h: Harness;
  const lose = (s: Session, restore: boolean) => s.eval((r) => (window as any).lose(r), restore);
  beforeAll(async () => {
    srv = http.createServer((_, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(PAGE); });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    h = await launch({ url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, width: 64, height: 64, allowSoftware: true });
  });
  afterAll(async () => { await h?.close(); srv?.close(); });

  it('ignores a released probe context', async () => {
    const s = await h.open();
    expect((await s.shot()).length).toBeGreaterThan(0);
    await s.checkContext!();
    await s.close();
  });
  it.each([false, true])('fails captures after a loss (restored: %s)', async (restore) => {
    const s = await h.open();
    await lose(s, restore);
    await expect(s.shot()).rejects.toThrow(/WebGL context lost/);
    await expect(s.checkContext!()).rejects.toThrow(/WebGL context lost/);
    await expect(s.eval(() => { throw new Error('inner'); })).rejects.toThrow(/WebGL context lost/);
    await s.close();
  });
  it('reloads a recovering session once', async () => {
    const s = await openRecovering(h, {});
    const first = s.page;
    await lose(s, true);
    const shot = await s.recover!(() => s.shot());
    expect(shot.length).toBeGreaterThan(0);
    expect(s.page).not.toBe(first);
    await expect(s.recover!(async () => { await lose(s, false); return s.shot(); })).rejects.toThrow(/failed again/);
    await s.close();
  });
});
