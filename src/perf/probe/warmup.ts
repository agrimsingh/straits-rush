/** Drains the work a teleport starts before the benchmark begins timing frames. */

export interface WarmupHost {
  /** Wait for tracked loading and streaming. */
  settle(timeoutMs: number): Promise<unknown>;
  /** Draw one frame without advancing the race, so the measured stretch starts where it always did. */
  hold(): void;
  /** True while loading, streaming or compiling is outstanding. */
  busy(): boolean;
  /** Changes whenever new content reached the GPU or the scene. */
  stamp(): string;
  yieldTask(): Promise<void>;
  pause(ms: number): Promise<void>;
  now(): number;
}

export interface WarmupOpts { minFrames?: number; quietFrames?: number; maxFrames?: number; resettleEvery?: number; timeoutMs?: number }

/**
 * Settle again, then draw held frames, yielding between them, until nothing is pending and
 * no new content has appeared for `quietFrames` frames. Returns the number of frames drawn.
 */
export async function drainAfterJump(h: WarmupHost, o: WarmupOpts = {}): Promise<number> {
  const { minFrames = 30, quietFrames = 15, maxFrames = 150, resettleEvery = 10, timeoutMs = 6000 } = o;
  const end = h.now() + timeoutMs;
  const settle = () => h.settle(Math.max(1, end - h.now()));
  await settle();
  let frames = 0, quiet = 0, waited = 0, stamp = h.stamp();
  while (frames < maxFrames && h.now() < end) {
    h.hold(); frames++;
    await h.yieldTask();
    const s = h.stamp(), same = s === stamp; stamp = s;
    if (h.busy()) {
      // Some queues only advance inside frames, so keep drawing while waiting.
      quiet = 0;
      await h.pause(8);
      if (waited++ % resettleEvery === 0) { await settle(); stamp = h.stamp(); }
      continue;
    }
    waited = 0;
    quiet = same ? quiet + 1 : 0;
    if (frames >= minFrames && quiet >= quietFrames) break;
  }
  return frames;
}

/** The parts of the hero buildings' reflection probes (`buildingsRuntime.hero.reflections`) used here. */
export interface ProbeCaptures {
  caps?: Map<string, { live?: boolean; sig?: unknown; next: number; again?: number; last?: number; probes: unknown[]; members?: { group: { parent: unknown } }[] }>;
  stats?: { faces: number };
  tick?: number;
}

/** Number of live reflection captures still owed at the current position, the one delayed repeat included. */
export function owedCaptures(p: ProbeCaptures | null | undefined): number {
  if (!(p?.caps instanceof Map)) return 0;
  let n = 0;
  for (const c of p.caps.values()) {
    if (!c.live || !c.members?.some((m) => m.group.parent)) continue;
    if (!c.sig || c.next < c.probes.length * 6 || (c.again ?? 0) > 0) n++;
  }
  return n;
}

/**
 * Reflection probes skip their capture while the warm-up runs in capture mode, so the one-off
 * captures for a new position would otherwise fill the timed frames. Finish them here, one batch
 * per held frame. Captures that driving sets off later stay in the measurement.
 * Returns the number of faces drawn.
 */
export async function finishCaptures(p: ProbeCaptures | null | undefined, h: Pick<WarmupHost, 'hold' | 'yieldTask' | 'now'> & { sync(): void }, timeoutMs = 8000): Promise<number> {
  if (!p?.stats || !owedCaptures(p)) return 0;
  const f0 = p.stats.faces, end = h.now() + timeoutMs;
  let idle = 0;
  while (owedCaptures(p) && idle < 8 && h.now() < end) {
    for (const c of p.caps!.values()) if ((c.again ?? 0) > 0 && c.sig && c.next >= c.probes.length * 6) c.last = -1e9;
    // Probes draw on every third or sixth tick; 60 is a multiple of both.
    if (typeof p.tick === 'number') p.tick = 59;
    const before = p.stats.faces;
    h.hold(); h.sync();
    idle = p.stats.faces === before ? idle + 1 : 0;
    await h.yieldTask();
  }
  return p.stats.faces - f0;
}
