/** Decides which finer vegetation detail to fetch, from where the camera is. */
import type { Library } from './library';
import type { VegRenderer } from './renderer';
import { Streamer } from './stream';

/** Extra metres ahead of each level's reach at which its detail is requested. */
const AHEAD = [70, 120];
/** The same, for what loads before play. */
const AHEAD_BOOT = 20;

export class DetailStream {
  readonly queue = new Streamer(3);
  private near: Float32Array;
  private x = 1e9;
  private z = 1e9;
  private wait = 0;
  private version = -1;
  private booting = false;
  private dead = false;
  private live = false;

  constructor(private view: VegRenderer, private lib: Library) {
    this.near = new Float32Array(lib.models.length).fill(Infinity);
    const later = lib.later;
    if (later) for (const { model, held, bytes } of later.list) {
      // One step finer at a time, so the second level never queues behind full detail.
      const next = (have: number) => {
        if (have <= 0) return;
        let k = have - 1;
        while (k > 0 && !bytes[k]) k--;
        this.queue.add({
          cost: k > 0 ? bytes[k] : undefined,
          rank: () => {
            const over = this.near[model] - view.reachOf(model, k);
            if (this.booting) return k > 0 && over < AHEAD_BOOT ? over : Infinity;
            return over < AHEAD[k] ? over + (k > 0 ? -60 : 0) : Infinity;
          },
          run: async () => {
            const r = await later.load(model, k);
            this.queue.bytes += r.bytes;
            view.supply(model, k, r.lods);
            next(k);
          },
        });
      };
      next(held);
    }
    // Sharper textures arrive one array at a time, alongside the geometry.
    const maps = [...(lib.sharper ?? [])].sort((a, b) => a.order - b.order);
    const sharpen = () => {
      const m = maps.shift();
      if (!m || this.dead) return;
      this.queue.add({
        rank: () => -30 + m.order * 15,
        run: async () => {
          try {
            const r = await m.load();
            this.queue.bytes += r.bytes;
            view.swapTexture(m.low, r.texture);
          } finally { sharpen(); }
        },
      });
    };
    sharpen();
  }

  private look(x: number, z: number) {
    this.x = x; this.z = z; this.version = this.view.field.version;
    this.view.nearest(x, z, 400, this.near);
  }

  /** Before play: the second level of models around the starting point, within `budget` bytes. */
  async preload(x: number, z: number, budget: number) {
    this.view.field.sync();
    this.look(x, z);
    this.booting = true;
    const done = this.queue.preload(budget);
    this.booting = false;
    await done;
  }

  /** Returns true when the camera jumped far since the last look. */
  update(x: number, z: number, dt: number): boolean {
    if (this.queue.idle) { this.lib.later?.dispose(); return false; }
    const moved = (x - this.x) ** 2 + (z - this.z) ** 2, jump = !this.live || moved > 60 * 60;
    this.live = true;
    this.wait -= dt;
    if (this.wait > 0 && !jump) return false;
    this.wait = 0.5;
    if (moved > 100 || this.version !== this.view.field.version) this.look(x, z);
    this.queue.start();
    return jump;
  }

  dispose() { this.dead = true; this.queue.stop(); this.lib.later?.dispose(); }
}
