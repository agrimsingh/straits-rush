import { describe, expect, it } from 'vitest';
import { drainAfterJump, finishCaptures, owedCaptures, type ProbeCaptures, type WarmupHost } from './warmup';

function host(over: Partial<WarmupHost> = {}) {
  const s = { t: 0, settles: 0, frames: 0, yields: 0 };
  const h: WarmupHost = {
    settle: async () => { s.settles++; },
    hold: () => { s.frames++; s.t += 5; },
    busy: () => false,
    stamp: () => 'a',
    yieldTask: async () => { s.yields++; },
    pause: async (ms) => { s.t += ms; },
    now: () => s.t,
    ...over,
  };
  return { s, h };
}

describe('drainAfterJump', () => {
  it('settles again and yields after every held frame', async () => {
    const { s, h } = host();
    expect(await drainAfterJump(h)).toBe(30);
    expect(s).toMatchObject({ settles: 1, frames: 30, yields: 30 });
  });
  it('settles once more when a frame starts new loading', async () => {
    let busy = false, started = false;
    const { s, h } = host({ busy: () => busy });
    h.hold = () => { s.frames++; if (s.frames === 5 && !started) started = busy = true; };
    h.settle = async () => { s.settles++; busy = false; };
    await drainAfterJump(h);
    expect(s.settles).toBe(2);
    expect(busy).toBe(false);
  });
  it('keeps drawing while work that advances per frame is pending', async () => {
    const { s, h } = host();
    h.busy = () => s.frames < 25;
    expect(await drainAfterJump(h)).toBe(39);
  });
  it('waits for content to stop arriving', async () => {
    const { s, h } = host();
    h.stamp = () => String(Math.min(s.frames, 40));
    expect(await drainAfterJump(h)).toBe(55);
  });
  it('gives up on work that never ends', async () => {
    const a = host({ busy: () => true });
    expect(await drainAfterJump(a.h)).toBe(150);
    const c = host({ busy: () => true });
    expect(await drainAfterJump(c.h, { timeoutMs: 100 })).toBeLessThan(10);
    const b = host();
    b.h.stamp = () => String(b.s.frames);
    expect(await drainAfterJump(b.h)).toBe(150);
  });
});

describe('finishCaptures', () => {
  const make = (draw = true) => {
    const c = { live: true, sig: null as unknown, next: 0, again: 0, last: 0, probes: [1], members: [{ group: { parent: {} } }] };
    const p = { caps: new Map([['a', c]]), stats: { faces: 0 }, tick: 7 };
    let t = 0, runs = 0;
    const h = {
      now: () => t, sync: () => { t += 10; }, yieldTask: async () => {},
      hold: () => {
        p.tick++;
        if (!draw) return;
        if (!c.sig || c.next >= 6) { if (c.sig && !(c.again && t - c.last > 5000)) return; c.again = c.sig ? 0 : 1; c.sig = [0]; c.next = 0; c.last = t; runs++; }
        if (p.tick % 6 === 0) { c.next += 2; p.stats.faces += 2; }
      },
    };
    return { p: p as ProbeCaptures, h, runs: () => runs };
  };
  it('draws the first capture and its repeat before timing', async () => {
    const m = make();
    expect(await finishCaptures(m.p, m.h)).toBe(12);
    expect(m.runs()).toBe(2);
    expect(owedCaptures(m.p)).toBe(0);
    expect(await finishCaptures(m.p, m.h)).toBe(0);
  });
  it('gives up when probes draw nothing and tolerates missing probes', async () => {
    const m = make(false);
    expect(await finishCaptures(m.p, m.h)).toBe(0);
    expect(await finishCaptures(undefined, m.h)).toBe(0);
    expect(await finishCaptures({ stats: { faces: 0 } }, m.h)).toBe(0);
  });
});
