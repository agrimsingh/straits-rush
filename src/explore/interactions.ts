import { forwardX, forwardZ, type Vec3 } from '../core/math';
import type { ExploreMode, Interaction, Release } from './api';

export const posOf = (i: Interaction): Vec3 => (typeof i.pos === 'function' ? i.pos() : i.pos);
export const labelOf = (i: Interaction): string => (typeof i.label === 'function' ? i.label() : i.label);

export class Interactions {
  private list: Interaction[] = [];
  current: Interaction | null = null;
  constructor(private onError: (id: string, e: unknown) => void = (id, e) => console.error(`[explore] interaction '${id}'`, e)) {}

  add(i: Interaction): Release {
    this.list = this.list.filter((o) => o.id !== i.id);
    this.list.push(i);
    return () => { this.list = this.list.filter((o) => o !== i); if (this.current === i) this.current = null; };
  }

  pick(p: Vec3, heading: number, mode: ExploreMode): Interaction | null {
    let best: Interaction | null = null, bp = -Infinity, bs = Infinity;
    const fx = forwardX(heading), fz = forwardZ(heading);
    for (const i of this.list) {
      try {
        if (!(i.modes ? i.modes.includes(mode) : mode === 'foot')) continue;
        const q = posOf(i), dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        const slack = i === this.current ? 1.1 : 1;
        if (d > i.radius * slack || Math.abs(q.y - p.y) > (i.heightTolerance ?? 2.5)) continue;
        if (i.enabled && !i.enabled()) continue;
        const facing = d > 0.3 ? (dx * fx + dz * fz) / d : 1;
        const pr = i.priority ?? 0, score = d / Math.max(i.radius, 0.5) + (1 - facing) * 0.35 - (i === this.current ? 0.15 : 0);
        if (pr > bp || (pr === bp && score < bs)) { best = i; bp = pr; bs = score; }
      } catch (e) { this.drop(i, e); }
    }
    return (this.current = best);
  }

  label(): string | null {
    const i = this.current;
    if (!i) return null;
    try { return labelOf(i); } catch (e) { this.drop(i, e); return null; }
  }

  activate(): { id: string; pos: Vec3 } | null {
    const i = this.current;
    if (!i) return null;
    try { const pos = { ...posOf(i) }; i.activate(); return { id: i.id, pos }; } catch (e) { this.drop(i, e); return null; }
  }
  private drop(i: Interaction, e: unknown) {
    this.onError(i.id, e);
    this.list = this.list.filter((o) => o !== i);
    if (this.current === i) this.current = null;
  }
}
