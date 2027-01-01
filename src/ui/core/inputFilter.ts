/** Applies player control settings on top of whichever input source is installed. */
import type { InputSource, RawInput, WorldContext } from '../../core/world-types';
import { emptyInput } from '../../sim/types';
import type { Settings } from './settings';

export function installInputFilter(ctx: WorldContext, s: Settings, blocked: () => boolean) {
  const inner: InputSource | undefined = ctx.services.get('input');
  const ki: any = ctx.services.get('kartInput');
  const neutral = emptyInput();
  let latched = false, was = false;
  const native = typeof ki?.applySettings === 'function';
  if (ki?.rumble && !native) {
    const r = ki.rumble.bind(ki);
    try { ki.rumble = (...a: any[]) => { if (s.rumble) r(...a); }; } catch { /* read-only */ }
  }
  const filter: InputSource = {
    poll(dt, base): RawInput {
      const out = inner ? inner.poll(dt, base) : base;
      const race = ctx.race;
      if (!race) return out;
      if (ctx.game.traversal) { if (blocked()) { out.look.x = out.look.y = 0; out.pointer.dx = out.pointer.dy = 0; out.interact = false; } return out; }
      const o = out.kart;
      if (blocked()) { Object.assign(o, neutral); return out; }
      if (native) return out;
      const k = race.sim.karts[race.focus];
      if (out.gamepad && s.steerSensitivity !== 1 && o.steer) o.steer = Math.sign(o.steer) * Math.abs(o.steer) ** (1 / s.steerSensitivity);
      if (s.invertPitch && k?.mode === 'glide') o.pitch = -o.pitch;
      if (!ki) {
        const ready = s.cruiseThrottle && race.sim.status.phase === 'racing';
        if (!ready || o.brake > 0) latched = false; else if (o.throttle > 0 && !was) latched = true;
        was = o.throttle > 0;
        if (latched) o.throttle = 1;
      }
      return out;
    },
  };
  ctx.services.provide('input', filter);
}
