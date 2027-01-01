// A one-kart run of the real simulation, shown on the editor map.
import { createRace, discoverHooks } from '../../../src/sim/registry';
import type { RaceSim } from '../../../src/sim/sim';
import { defineTrack, type CompileOptions, type Track, type TrackSpec } from '../../../src/sim/track';
import { driverHook } from '../../../src/sim/track/driver';
import { SIM_DT } from '../../../src/sim/types';

export class Drive {
  readonly sim: RaceSim;
  readonly keys = new Set<string>();
  trail: [number, number][] = [];
  time = 0;
  private acc = 0;
  private respawn = false;

  constructor(spec: TrackSpec, opts: CompileOptions, readonly auto: boolean, from?: { t: Track; path: number; s: number }) {
    const def = defineTrack(spec, opts);
    const hooks = discoverHooks(def.id).filter((h) => h.slot === 'track');
    if (auto) hooks.push(driverHook(() => ({})));
    this.sim = createRace({ track: def, hooks, useWorld: true, config: { kartCount: 1, items: false, skipCountdown: true, racers: [{ kind: auto ? 'ai' : 'player' }] } });
    if (from) { const { x, y, z, heading } = from.t.poseAt(from.path, from.s); this.sim.teleport(0, { pos: { x, y, z }, heading }); }
  }
  get kart() { return this.sim.karts[0]; }

  key(code: string, down: boolean) {
    if (down) { this.keys.add(code); if (code === 'KeyR') this.respawn = true; } else this.keys.delete(code);
  }

  advance(dt: number) {
    this.acc = Math.min(this.acc + dt, 0.1);
    const on = (...c: string[]) => c.some((k) => this.keys.has(k));
    while (this.acc >= SIM_DT) {
      this.acc -= SIM_DT; this.time += SIM_DT;
      if (!this.auto) this.sim.setInput(0, {
        throttle: on('KeyW', 'ArrowUp') ? 1 : 0, brake: on('KeyS', 'ArrowDown') ? 1 : 0,
        steer: (on('KeyA', 'ArrowLeft') ? 1 : 0) - (on('KeyD', 'ArrowRight') ? 1 : 0),
        drift: on('Space', 'ShiftLeft'), respawn: this.respawn,
      });
      this.respawn = false;
      this.sim.step();
    }
    const p = this.kart.pos, last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(p.x - last[0], p.z - last[1]) > 2) { this.trail.push([p.x, p.z]); if (this.trail.length > 600) this.trail.shift(); }
  }
}
