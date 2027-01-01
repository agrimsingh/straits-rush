import { tuning, type KartEvent, type KartState, type KartWorld, type Vec3 } from '../../../sim/kart';
import type { GreyboxLayout } from '../layout/types';

export interface MoveHint {
  id: string;
  title: string;
  /** `{drift}`, `{pitch}` and `{steer}` are replaced with the active device's keys. */
  text: string;
}

const HINTS: Record<string, [string, string]> = {
  boostPad: ['Surge Strips', 'Drive over the lit strips for a burst of speed.'],
  glide: ['Glide pad', 'Hit it at speed to open your Swiftwing. {pitch} to dive or climb.'],
  rail: ['Rails', 'Drive onto a rail start. {drift} + steer hops to the next rail.'],
  wallRide: ['Wall ride', 'Go up the side ramp and hit the wall in the air. {drift} jumps off for a boost.'],
  water: ['Open water', 'Your kart skims across. Turns slide a little, so lean into drifts.'],
  draft: ['Slipstream', 'Stay tucked behind another kart to charge a slipstream boost.'],
  jump: ['Charge jump', 'Hold {drift} on a straight without steering, then let go to jump.'],
};

interface Zone {
  id: string;
  s: number;
  len: number;
}

const wrap = (s: number, L: number) => ((s % L) + L) % L;

/** Picks a one-time hint per kind of move as the player approaches it. */
export class MoveHints {
  private zones: Zone[] = [];
  private straights: number[] = [];
  private seen = new Set<string>();
  private L: number;
  private racing = 0;

  constructor(layout: GreyboxLayout, world: KartWorld) {
    const main = layout.ribbons[0];
    this.L = main?.length ?? 0;
    for (const f of layout.features) if (HINTS[f.kind]) this.zones.push({ id: f.kind, s: f.s0, len: wrap(f.s1 - f.s0, this.L) });
    const add = (id: string, p: Vec3 | undefined) => {
      if (!p || this.zones.some((z) => z.id === id)) return;
      const q = world.probe?.(p.x, p.y, p.z);
      if (q) this.zones.push({ id, s: q.s, len: 10 });
    };
    add('boostPad', layout.pads.find((p) => p.kind === 'boostPad'));
    add('glide', layout.pads.find((p) => p.kind === 'glidePad'));
    add('rail', layout.rails[0]?.points[0]);
    add('wallRide', layout.walls.find((w) => w.rideable)?.points[0]);
    // Starts of long straights suit a charge jump.
    const S = main?.samples ?? [];
    for (let i = 0; i < S.length; i += 10) {
      const a = S[i];
      const b = S[(i + Math.round((120 / this.L) * S.length)) % S.length];
      if (a.solid && b.solid && a.tangent.x * b.tangent.x + a.tangent.z * b.tangent.z > 0.995 && !this.zones.some((z) => wrap(z.s - a.s + 20, this.L) < 180)) this.straights.push(a.s);
    }
  }

  private take(id: string): MoveHint | null {
    if (this.seen.has(id)) return null;
    this.seen.add(id);
    return { id, title: HINTS[id][0], text: HINTS[id][1] };
  }

  onEvent(e: KartEvent): MoveHint | null {
    return e.type === 'draftStart' ? this.take('draft') : null;
  }

  /** `busy` holds new hints back while another is showing. */
  update(k: KartState, s: number, dt: number, busy: boolean): MoveHint | null {
    if (k.mode === 'countdown' || this.L <= 0) return null;
    this.racing += dt;
    if (busy || k.mode === 'recover') return null;
    const lead = tuning.stage.moveHintLead * k.speedScale;
    for (const z of this.zones) {
      if (this.seen.has(z.id)) continue;
      const d = wrap(z.s - s, this.L);
      if (d < lead || this.L - d < Math.min(z.len, 20)) return this.take(z.id);
    }
    if (!this.seen.has('jump') && tuning.traversal.enabled && this.racing > 12 && k.mode === 'ground' && k.speed > 20 * k.speedScale) {
      if (this.straights.some((q) => wrap(q - s, this.L) < 10)) return this.take('jump');
    }
    return null;
  }
}
