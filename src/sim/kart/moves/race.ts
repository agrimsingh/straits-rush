import type { KartMove } from '../kart';
import type { FieldMove } from '../session';
import { draftFieldMove, draftMove } from './race/draft';
import { padMove } from './race/pad';
import { waterMove } from './race/water';

/*
 * Boost pads, slipstream and water driving. Tunables: tuning.race.{pad,draft,water}.
 * Keys in k.ext exist only while relevant; read missing keys as 0 (waterSplashTick as -1).
 * Core clears `ext` on recovery, knock-out and placeKart.
 *
 * EVENTS
 *   boostStart source 'pad'    Once per pad contact. value = duration (s). Held silently while on the pad.
 *                              Eases toward GroundHit.heading when the pad provides one.
 *   draftStart source 'draft'  Entered a wake. value = distance behind leader (m), level = leader id.
 *   boostStart source 'draft'  Slipstream fully charged. value = duration (s).
 *   splash                     value = 0..1 magnitude. level 0 drove in, 1 landed from the air, 2 hop touchdown.
 *
 * STATE
 *   k.draftCharge 0..1, k.drafting (held through a short grace), k.onWater (set by core).
 *
 * EXT KEYS
 *   draftLead        id of the kart being drafted.
 *   draftCooldown    seconds until charging can resume.
 *   padHold          > 0 on a pad and briefly after it.
 *   waterBlend       0..1 eased mix between land and water.
 *   waterContact     1 while touching water.
 *   waterBob         metres, + = up. Add to the model's y only; keep it out of the camera.
 *   waterPitch       radians, + = nose up (three.js rotation.x for a model facing -Z).
 *   waterRoll        radians, + = leaning left. Extra wave roll to add beside k.lean.
 *   waterWake        0..1 strength of wake, spray and water audio.
 *   waterSlip        radians, chassis heading minus travel direction, + = nose left of travel.
 *   waterSlipSpeed   m/s of sideways travel relative to the chassis, + = sliding left.
 *   waterYaw         radians already included in k.slipAngle (travel lag plus wider drift angle).
 *   waterLean        radians already included in k.lean.
 *   waterSplash      0..1 decaying splash envelope.
 *   waterSplashMag   0..1 magnitude of the latest splash (entry, landing, or end of a hop).
 *   waterSplashTick  k.tick of the latest splash, -1 before any. Mirrors the 'splash' event.
 *   Internal: draftGrace, waterTrim, waterDip, waterDipVel, waterTrough, waterRebound.
 */
export const raceMoves: KartMove[] = [padMove, draftMove, waterMove];
export const raceFieldMoves: FieldMove[] = [draftFieldMove];
export { draftDistance } from './race/draft';
