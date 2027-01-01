import { headingOf, neutralInput, wrapAngle, type KartInput, type KartState, type KartWorld } from './types';

export interface BotOptions {
  /** Preferred lateral offset as a fraction of half width, + = left. */
  lane?: number;
  /** 0..1 throttle cap while cruising. */
  pace?: number;
  drift?: boolean;
  /** Seconds before GO to press throttle. */
  launchLead?: number;
  tricks?: boolean;
}

export interface Bot {
  readonly opts: BotOptions;
  drive(k: KartState, world: KartWorld): KartInput;
}

/** Small deterministic test driver. The AI team owns the real racers. */
export function createBot(opts: BotOptions = {}): Bot {
  const o = { lane: 0, pace: 1, drift: true, launchLead: 1.7, tricks: true, ...opts };
  let drifting = 0;
  let driftTicks = 0;
  let cooldown = 0;
  let trickHold = 0;
  return {
    opts: o,
    drive(k, world) {
      const inp = neutralInput();
      if (k.mode === 'countdown') {
        inp.throttle = k.timeToGo <= o.launchLead ? 1 : 0;
        return inp;
      }
      inp.throttle = o.pace;
      const p = world.probe?.(k.pos.x, k.pos.y, k.pos.z);
      if (!p || !world.poseAt) return inp;
      const look = 8 + Math.max(0, k.speed) * 0.55;
      const tgt = world.poseAt((p.s + look) % p.length, o.lane * p.halfWidth);
      const far = world.poseAt((p.s + look * 2.2) % p.length, 0);
      const err = wrapAngle(headingOf(tgt.x - k.pos.x, tgt.z - k.pos.z) - k.heading);
      const bend = wrapAngle(far.heading - p.heading);
      const cl = (v: number) => Math.max(-1, Math.min(1, v));

      if (cooldown > 0) cooldown--;
      if (o.drift && drifting === 0 && cooldown === 0 && k.mode === 'ground' && k.speed > 16 && Math.abs(bend) > 0.35 && !k.onOffroad) {
        drifting = Math.sign(bend);
        driftTicks = 0;
      }
      if (drifting !== 0) {
        driftTicks++;
        const bias = (err * drifting - 0.05) * 5;
        inp.steer = cl(driftTicks < 40 ? drifting * 0.8 : drifting * bias);
        inp.drift = true;
        const done = driftTicks > 45 && (k.driftDir === 0 || Math.abs(bend) < 0.1 || bend * drifting < 0 || err * drifting < -0.35);
        if (done) {
          drifting = 0;
          cooldown = 60;
          inp.drift = false;
          inp.steer = cl(err * 3);
        }
      } else {
        inp.steer = cl(err * 3.2);
      }
      if (o.tricks && k.mode === 'air' && k.trickWindow > 0 && k.airTime > 0.03) trickHold = 6;
      if (trickHold > 0) {
        trickHold--;
        inp.drift = true;
        drifting = 0;
      }
      return inp;
    },
  };
}
