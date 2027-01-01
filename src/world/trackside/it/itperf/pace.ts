// Spreads trackside builds over frames while the game is on screen, one build at a time.
import type * as THREE from 'three';
import { bootTrace } from '../../../../core/bootTrace';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { denseHolds } from '../../../vegetation/dense/gate';
import { cutTriangles } from '../../cut';
import type { TracksideCut } from '../../types';
import { builds, itperfOn } from './flag';
import { finish, type Steps } from './steps';

/** Milliseconds of building per frame in play. */
export const PACE = { playMs: 10, waitMs: 50 };

/** Thrown inside a build that is no longer wanted. */
export class Dropped extends Error { constructor() { super('build dropped'); } }

export interface Pace {
  /** False when the build runs in one go. */
  readonly on: boolean;
  /** True once the current slice is spent. */
  due(): boolean;
  /** Hands the frame back. Rejects with `Dropped` once the build is unwanted. */
  rest(): Promise<void>;
  /** Call after awaiting something else, so that wait is not counted as work. */
  resume(): void;
  run<T>(g: Steps<T>): T | Promise<T>;
  /** `cutTriangles`, spread over frames. */
  cut(g: THREE.BufferGeometry, c: TracksideCut): ReturnType<typeof cutTriangles> | Promise<ReturnType<typeof cutTriangles>>;
  /** Undone, last first, if the build is dropped. */
  own(undo: (() => void)[]): void;
  /** Milliseconds of work and the longest slice so far. */
  spent(): { workMs: number; sliceMs: number };
}

const AT_ONCE: Pace = {
  on: false, due: () => false, rest: () => Promise.resolve(), resume() {},
  run: finish, cut: cutTriangles, own() {}, spent: () => ({ workMs: 0, sliceMs: 0 }),
};

/** Whether builds for this context are spread over frames. Captures and benchmarks build at once. */
export function paced(ctx: WorldContext): boolean {
  const p = ctx.params;
  if (!p?.raw || !itperfOn(p.raw) || typeof requestAnimationFrame !== 'function') return false;
  if (p.raw.get('it.itperf') === 'pace') return true;
  return !denseHolds(p) && !(ctx.game as { manual?: boolean } | undefined)?.manual;
}

/** Whether a loading screen hides the frames. `?it.itperf=pace` slices everywhere, for checks. */
export function loading(ctx: WorldContext): boolean {
  if (ctx.params?.raw?.get('it.itperf') === 'pace') return false;
  if (bootTrace.on) return true;
  return !!(ctx.services.get('firstDraws') as { loading?: boolean } | undefined)?.loading || !!(ctx.game as { settling?: { active?: boolean } } | undefined)?.settling?.active;
}

const now = () => performance.now();
let since = 0, waiting: Promise<void> | null = null;
const nextFrame = () => new Promise<void>((ok) => {
  const t = setTimeout(ok, PACE.waitMs);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { clearTimeout(t); ok(); });
});

function* cutSteps(g: THREE.BufferGeometry, c: TracksideCut): Steps<ReturnType<typeof cutTriangles>> {
  const P = g.attributes.position, I = g.index;
  if (!P || !I) return null;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = c.box;
  if (!g.boundingBox!.intersectsBox(b)) return null;
  const A = I.array as Uint16Array | Uint32Array, gone: number[] = [], at: number[] = [];
  const undo = () => { at.forEach((i, k) => { A[i + 1] = gone[k * 3 + 1]!; A[i + 2] = gone[k * 3 + 2]!; }); I.needsUpdate = true; };
  let tried = 0, whole = false;
  try {
    for (let i = 0; i < A.length; i += 3) {
      if (tried >= 256 || (i && i % 49152 === 0)) { tried = 0; yield; }
      const p = A[i]!, q = A[i + 1]!, r = A[i + 2]!;
      if (p === q) continue;
      const x = (P.getX(p) + P.getX(q) + P.getX(r)) / 3, z = (P.getZ(p) + P.getZ(q) + P.getZ(r)) / 3;
      if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z) continue;
      tried++;
      if (!c.hit(x, (P.getY(p) + P.getY(q) + P.getY(r)) / 3, z, p, g)) continue;
      at.push(i); gone.push(p, q, r); A[i + 1] = A[i + 2] = p;
    }
    whole = true;
  } finally { if (!whole && at.length) undo(); }
  if (!at.length) return null;
  I.needsUpdate = true;
  return { gone, undo };
}

class Sliced implements Pace {
  readonly on = true;
  owned: (() => void)[][] = [];
  private work = 0; private longest = 0; private from = now();
  constructor(private ctx: WorldContext, private alive: () => boolean) { since = this.from; }
  private mark() { const d = now() - this.from; this.work += d; if (d > this.longest) this.longest = d; }
  own(undo: (() => void)[]) { this.owned.push(undo); }
  resume() { this.from = since = now(); }
  /** Behind a loading screen the build runs straight through, so it is in place when play begins. */
  due() { return now() - since > PACE.playMs && !loading(this.ctx); }
  async rest() {
    this.mark();
    await (waiting ??= nextFrame().then(() => { waiting = null; since = now(); }));
    this.from = now();
    if (!this.alive()) throw new Dropped();
  }
  async run<T>(g: Steps<T>): Promise<T> {
    for (;;) {
      const r = g.next();
      if (r.done) return r.value;
      if (this.due()) try { await this.rest(); } catch (e) { g.return(undefined as T); throw e; }
    }
  }
  cut(g: THREE.BufferGeometry, c: TracksideCut) { return this.run(cutSteps(g, c)); }
  spent() { const d = now() - this.from; return { workMs: Math.round(this.work + d), sliceMs: Math.round(Math.max(this.longest, d)) }; }
}

const line: { rank: number; go: () => void }[] = [];
let busy = false;
const pump = () => {
  if (busy || !line.length) return;
  let k = 0; for (let i = 1; i < line.length; i++) if (line[i]!.rank < line[k]!.rank) k = i;
  busy = true; line.splice(k, 1)[0]!.go();
};

/**
 * Runs one build. In play builds take turns, lowest `rank` first, so each sees the world the one before left.
 * Resolves null when the race ends or `alive` turns false on the way.
 */
export async function inTurn<T>(ctx: WorldContext, race: RaceSession, rank: number, build: (pace: Pace) => Promise<T | null>, alive: () => boolean = () => true): Promise<T | null> {
  if (!paced(ctx)) return build(AT_ONCE);
  const live = () => ctx.race === race && alive();
  builds.pending++;
  // Builds asked for in the same frame line up before the first one starts.
  await new Promise<void>((go) => { line.push({ rank, go }); if (!busy) { if (loading(ctx)) queueMicrotask(pump); else void nextFrame().then(pump); } });
  const pace = new Sliced(ctx, live);
  try {
    if (!live()) return null;
    pace.resume();
    return await build(pace);
  } catch (e) {
    if (!(e instanceof Dropped)) throw e;
    for (const undo of pace.owned.reverse()) for (const f of undo.splice(0).reverse()) f();
    return null;
  } finally {
    builds.pending--;
    // Layers that build on this one ask for their turn on the next frames.
    const free = () => { busy = false; pump(); };
    if (loading(ctx) || ctx.race !== race) free(); else void nextFrame().then(nextFrame).then(free);
  }
}

