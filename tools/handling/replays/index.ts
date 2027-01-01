import type { Replay } from '../../../src/sim/kart/replay';
import r0 from './accelerate.json';
import r1 from './boost-pad.json';
import r2 from './bump.json';
import r3 from './charge-jump.json';
import r4 from './coins.json';
import r5 from './drift-shape.json';
import r6 from './drift-tiers.json';
import r7 from './glide.json';
import r8 from './grip-turn.json';
import r9 from './hop.json';
import r10 from './item-boost.json';
import r11 from './launch.json';
import r12 from './launch-stall.json';
import r13 from './ledge-drop.json';
import r14 from './offroad.json';
import r15 from './rail.json';
import r16 from './ramp-trick.json';
import r17 from './recovery.json';
import r18 from './wall-glance.json';
import r19 from './wall-headon.json';
import r20 from './wall-ride.json';

/** Scripted replays of the main manoeuvres. Play with `playReplay` from ../lib/rig. */
export const replays: Replay[] = [r0, r1, r2, r3, r4, r5, r6, r7, r8, r9, r10, r11, r12, r13, r14, r15, r16, r17, r18, r19, r20];
