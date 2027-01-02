/**
 * Switches for the memory savings. All are on in the browser.
 * `?memsave=0` turns every saving off, `?memsave=-a,-b` turns off single topics, `?memsave=1` forces them on.
 * Workers don't see the page query: pass the decision in, or call `setMemSave` there.
 * Outside a browser (unit tests, headless tools) savings are off unless forced.
 */
const OFF = ['0', 'false', 'off', 'no'];

interface Flags { all: boolean; off: Set<string> }

function read(): Flags {
  const g = globalThis as { location?: { search?: string }; process?: { env?: Record<string, string | undefined> } };
  const inNode = typeof g.process?.env === 'object' && typeof (globalThis as { document?: unknown }).document === 'undefined'
    && typeof (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope === 'undefined';
  const v = inNode ? g.process!.env!.MEMSAVE ?? '0' : new URLSearchParams(g.location?.search ?? '').get('memsave') ?? '1';
  if (OFF.includes(v)) return { all: false, off: new Set() };
  return { all: true, off: new Set(v.split(',').filter((s) => s.startsWith('-')).map((s) => s.slice(1))) };
}

let flags = read();

/** Whether the memory saving `topic` is on. */
export const memSave = (topic: string): boolean => flags.all && !flags.off.has(topic);

/** Override the switches, for tests and workers. */
export function setMemSave(all: boolean, off: string[] = []) { flags = { all, off: new Set(off) }; }
