/** Reloads once when a newer deploy has replaced the files this page expects. */
import { wantsLoadGuard } from '../core/loadGuard';
import type { GameParams } from '../core/params';
import { isAutomated } from '../perf/adaptive/select';
import { evaluationGate, type KeyValueStore } from '../perf/adaptive/settings';
import { launchHooks, type LaunchHooks } from './launch';
import { showStaleNotice } from './staleNotice';
import { looksLikeChunkError, staleWatch, watchChunkErrors } from './staleWatch';

export const STALE_KEY = 'straits-rush.staleBuild';
export const STALE = {
  /** Longest a launch waits for the check. */
  launchMs: 1500,
  /** Longest a background check waits. */
  checkMs: 8000,
  /** Least time between checks prompted by errors. The first error after a launch checks at once. */
  gapMs: 10000,
  /** Time between checks while a launch loads. */
  pollMs: 15000,
  /** How long the message shows before the reload. */
  noticeMs: 1500,
  /** No second automatic reload within this time. */
  cooldownMs: 5 * 60 * 1000,
  /** A reload that has not happened by now was refused. */
  stuckMs: 8000,
};

type GateParams = Parameters<typeof wantsLoadGuard>[0];

/** Production live play only. `?staleBuild=0` turns it off and `?staleBuild=1` forces it on. */
export function wantsStaleGuard(p: GateParams, prod: boolean = import.meta.env.PROD, automated = isAutomated()): boolean {
  const f = p.raw.get('staleBuild');
  if (f !== null) return !['0', 'false', 'off', 'no'].includes(f.toLowerCase());
  return prod && !automated && !evaluationGate(p) && wantsLoadGuard(p) && !p.raw.has('demo') && !p.raw.has('screen');
}

export interface StaleEnv {
  /** Id of the build this page runs. */
  id: string;
  /** Id of the deployed build, or null when unknown. */
  fetchId(signal: AbortSignal): Promise<string | null>;
  store: KeyValueStore | null;
  online(): boolean;
  notice(): () => void;
  reload(): void;
  now(): number;
}

export class StaleGuard {
  private pending: Promise<string | null> | null = null;
  private last = -Infinity;
  private poll: ReturnType<typeof setInterval> | null = null;
  private later: ReturnType<typeof setTimeout> | null = null;
  private launching = false;
  /** A race is running; a reload now would take it away. The next launch checks again. */
  private racing = false;
  reloading = false;

  constructor(private env: StaleEnv) {}

  readonly hooks: LaunchHooks = {
    before: async () => {
      if (this.reloading) return false;
      this.racing = false;
      const id = await this.check(STALE.launchMs);
      if (id && this.stale(id) && this.leave(id)) return false;
      this.watch(true);
      // A slow answer still counts once it arrives.
      if (this.pending) this.suspect(true);
      return true;
    },
    started: () => { this.racing = true; this.watch(false); if (this.later) clearTimeout(this.later); this.later = null; },
    failed: () => { this.watch(false); this.suspect(true); },
  };

  private stale(id: string) { return id !== this.env.id && this.mayReload(id); }

  /** One request at a time; a caller that gives up early leaves it running. */
  private check(ms: number): Promise<string | null> {
    if (!this.env.online()) return Promise.resolve(null);
    if (!this.pending) {
      const ac = new AbortController();
      const got = Promise.resolve().then(() => this.env.fetchId(ac.signal)).catch(() => null);
      this.pending = within(got, STALE.checkMs).then((id) => { ac.abort(); this.pending = null; return id; });
    }
    return within(this.pending, ms);
  }

  /** Something failed. Confirm in the background whether a deploy explains it. `sure` marks a likely missing file. */
  suspect(sure: boolean) {
    if (this.reloading || this.racing || (!sure && !this.launching)) return;
    const wait = this.last + STALE.gapMs - this.env.now();
    if (!this.pending && wait > 0) { this.later ??= setTimeout(() => { this.later = null; this.suspect(true); }, wait); return; }
    this.last = this.env.now();
    void this.check(STALE.checkMs).then((id) => { if (id && !this.racing && this.stale(id)) this.leave(id); });
  }

  private watch(on: boolean) {
    this.launching = on;
    if (this.poll) clearInterval(this.poll);
    this.poll = on ? setInterval(() => this.suspect(true), STALE.pollMs) : null;
  }

  /** Without working storage there is no protection from a loop, so the page stays. */
  private mayReload(id: string): boolean {
    try {
      if (!this.env.store) return false;
      const prev = JSON.parse(this.env.store.getItem(STALE_KEY) ?? 'null') as { to?: string; at?: number } | null;
      return !prev || (prev.to !== id && this.env.now() - (prev.at ?? 0) >= STALE.cooldownMs);
    } catch { return false; }
  }

  private leave(id: string): boolean {
    if (this.reloading) return true;
    const mark = JSON.stringify({ to: id, at: this.env.now() });
    try { this.env.store!.setItem(STALE_KEY, mark); if (this.env.store!.getItem(STALE_KEY) !== mark) return false; } catch { return false; }
    this.reloading = true;
    this.watch(false);
    console.warn(`[stale] build ${this.env.id} was replaced by ${id}; reloading`);
    const hide = this.env.notice();
    setTimeout(() => {
      this.env.reload();
      setTimeout(() => { hide(); this.reloading = false; }, STALE.stuckMs);
    }, STALE.noticeMs);
    return true;
  }
}

function within<T>(p: Promise<T | null>, ms: number): Promise<T | null> {
  return new Promise((done) => {
    const t = setTimeout(() => done(null), ms);
    void p.then((v) => { clearTimeout(t); done(v); });
  });
}

/** Reads the deployed build id. Hosts that answer every path with HTML yield null. */
export async function fetchBuildId(url: string, signal: AbortSignal, get: typeof fetch = fetch): Promise<string | null> {
  const r = await get(url, { cache: 'no-store', signal });
  if (!r.ok) return null;
  const id = ((await r.json()) as { id?: unknown } | null)?.id;
  return typeof id === 'string' && id ? id : null;
}

function sessionStore(): KeyValueStore | null { try { return window.sessionStorage; } catch { return null; } }

let installed = false;

/** Called once from the App constructor. */
export function installStaleBuildGuard(params: GameParams): void {
  if (installed || typeof document === 'undefined' || !wantsStaleGuard(params)) return;
  const id = document.querySelector('meta[name="build-id"]')?.getAttribute('content');
  if (!id) return;
  installed = true;
  const url = `${import.meta.env.BASE_URL}build.json`;
  const guard = new StaleGuard({
    id, fetchId: (s) => fetchBuildId(url, s), store: sessionStore(), online: () => navigator.onLine !== false,
    notice: () => showStaleNotice(), reload: () => location.reload(), now: Date.now,
  });
  launchHooks.unshift(guard.hooks);
  staleWatch.suspect = (err) => guard.suspect(looksLikeChunkError(err));
  watchChunkErrors(window, () => guard.suspect(true));
}
