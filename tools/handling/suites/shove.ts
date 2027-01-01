// Speed-scaled kart shoves. The research targets describe one fixed shove; these cover the range.
import { placeKart } from '../../../src/sim/kart/kart';
import type { Tuning } from '../../../src/sim/kart/tuning';
import { ORIGIN } from '../lib/fixtures';
import { GAS, Rig } from '../lib/rig';
import type { Pt, Suite } from '../lib/suite';

/** Closing speeds (m/s) of a graze, a typical first contact and a hard hit in races. */
export const SHOVE_CLOSING = { graze: 1, typical: 3.8, hard: 10 };

/**
 * One side contact between equal cruising karts closing at `closing` m/s.
 * Returns the shared separation speed and how far the struck kart moved sideways in 1.5 s.
 */
export function shoveAt(closing: number, t: Tuning, speed = t.speed.topSpeed): { impulse: number; shift: number } | null {
  const d = t.bump.radius * 2 - 0.001;
  const r = new Rig(undefined, { tuning: t, speed, spawns: [{ ...ORIGIN, x: -d }, { ...ORIGIN }] });
  const [a, b] = r.s.karts;
  a.knock.x = closing;
  r.step(GAS, GAS);
  if (!r.find('bump')) return null;
  const impulse = b.knock.x - a.knock.x;
  // Take the other kart away so only this one contact counts.
  placeKart(a, { ...ORIGIN, x: -200 }, speed);
  r.run(1.5, [GAS, GAS]);
  return { impulse, shift: b.pos.x - 0.0005 };
}

export const shoveSuite: Suite = {
  id: 'shove',
  stage: 'A',
  keys: [],
  measure(ctx) {
    const top = ctx.topSpeed();
    const at = (c: number) => shoveAt(c, ctx.tuning, top);
    const graze = at(SHOVE_CLOSING.graze), typical = at(SHOVE_CLOSING.typical), hard = at(SHOVE_CLOSING.hard);
    const why = 'shoves grow with closing speed';
    ctx.setDerived('collision.bumpImpulseTypical', { value: 7, unit: 'm/s', tol: 1, confidence: 'medium' }, typical?.impulse ?? null,
      `${why}; a typical first contact (${SHOVE_CLOSING.typical} m/s) keeps the earlier 7 m/s shove`);
    ctx.setDerived('collision.bumpImpulseHard', { value: 15, unit: 'm/s', tol: 1.5, confidence: 'medium' }, hard?.impulse ?? null,
      `${why}; hard side hit at ${SHOVE_CLOSING.hard} m/s, about 1.4 m of shift`);
    ctx.setDerived('collision.bumpHardRatio', { value: 5, unit: 'x', tol: 1, confidence: 'medium' }, graze && hard ? hard.shift / graze.shift : null,
      `${why}; sideways shift of a hard hit over a graze`);
    if (graze && typical && hard) {
      ctx.info.shiftGraze = graze.shift;
      ctx.info.shiftTypical = typical.shift;
      ctx.info.shiftHard = hard.shift;
    }
    if (ctx.record) {
      const pts: Pt[] = [];
      for (let c = 0; c <= 14; c += 1) pts.push([c, at(c)?.impulse ?? 0]);
      ctx.plot('bumpImpulse', pts);
    }
  },
};
