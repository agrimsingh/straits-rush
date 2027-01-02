/** A bounded pool of transcoder workers that many loaders share. Workers stop after sitting idle. */

export interface PoolWorker {
  postMessage(msg: unknown, transfer?: Transferable[]): void;
  addEventListener(type: 'message', fn: (e: MessageEvent) => void): void;
  terminate(): void;
}

/** One loader's share of the pool. */
export interface Client {
  /** Most tasks of this client running at once. */
  limit: number;
  /** Workers started for the same key are interchangeable. */
  key: string;
  create: () => PoolWorker;
}

interface Task { client: Client; msg: unknown; transfer?: Transferable[]; done: (e: MessageEvent) => void; fail: (e: unknown) => void; dropped: boolean }
interface Slot { worker: PoolWorker; key: string; task: Task | null }

export class SharedPool {
  private slots: Slot[] = [];
  private queue: Task[] = [];
  private running = new Map<Client, number>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  readonly stats = { started: 0, peak: 0, tasks: 0, shutdowns: 0 };

  constructor(public size: number, public idleMs: number) {}

  get live() { return this.slots.length; }
  get queued() { return this.queue.length; }

  post(client: Client, msg: unknown, transfer?: Transferable[]): Promise<MessageEvent> {
    return new Promise((done, fail) => {
      this.queue.push({ client, msg, transfer, done, fail, dropped: false });
      this.pump();
    });
  }

  /** Forget a client's tasks. Like a disposed three.js pool, they never settle. */
  drop(client: Client) {
    this.queue = this.queue.filter((t) => t.client !== client);
    for (const s of this.slots) if (s.task?.client === client) s.task.dropped = true;
    this.pump();
  }

  /** Stop every idle worker now. */
  shutdown() {
    this.clearTimer();
    const idle = this.slots.filter((s) => !s.task);
    if (!idle.length) return;
    for (const s of idle) s.worker.terminate();
    this.slots = this.slots.filter((s) => s.task);
    this.stats.shutdowns++;
  }

  private busy(c: Client) { return this.running.get(c) ?? 0; }

  /** The oldest task of the least busy client, so one long batch can't hold up the others. */
  private next(): number {
    let best = -1, load = Infinity;
    for (let i = 0; i < this.queue.length; i++) {
      const c = this.queue[i].client, n = this.busy(c);
      if (n < c.limit && n < load) { best = i; load = n; if (!n) break; }
    }
    return best;
  }

  private slotFor(c: Client): Slot | null {
    let spare = -1;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (s.task) continue;
      if (s.key === c.key) return s;
      if (spare < 0) spare = i;
    }
    if (this.slots.length >= this.size) {
      if (spare < 0) return null;
      this.slots.splice(spare, 1)[0].worker.terminate();
    }
    const s: Slot = { worker: c.create(), key: c.key, task: null };
    s.worker.addEventListener('message', (e) => this.finish(s, e));
    this.slots.push(s);
    this.stats.started++;
    this.stats.peak = Math.max(this.stats.peak, this.slots.length);
    return s;
  }

  private pump() {
    for (let i = this.next(); i >= 0; i = this.next()) {
      const t = this.queue[i];
      let s: Slot | null;
      try { s = this.slotFor(t.client); } catch (e) { this.queue.splice(i, 1); t.fail(e); continue; }
      if (!s) break;
      this.queue.splice(i, 1);
      s.task = t;
      this.running.set(t.client, this.busy(t.client) + 1);
      try { s.worker.postMessage(t.msg, t.transfer); } catch (e) { this.release(s); t.fail(e); }
    }
    if (this.running.size || this.queue.length) this.clearTimer();
    else if (this.slots.length && !this.timer) {
      this.timer = setTimeout(() => { this.timer = null; this.shutdown(); }, this.idleMs);
      (this.timer as { unref?: () => void }).unref?.();
    }
  }

  private release(s: Slot) {
    const c = s.task!.client, n = this.busy(c) - 1;
    if (n) this.running.set(c, n); else this.running.delete(c);
    s.task = null;
  }

  private finish(s: Slot, e: MessageEvent) {
    const t = s.task;
    if (!t) return;
    this.release(s);
    this.stats.tasks++;
    if (!t.dropped) t.done(e);
    this.pump();
  }

  private clearTimer() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } }
}
