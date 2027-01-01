import { defineHuman } from '../_human';
import { reserveKit } from '../_human/reserve';

export default defineHuman(reserveKit('reserve_a', false, { girth: 1.08, shoulders: 1.04, bust: 0.5, muscle: 0.6 }), {
  style: { energy: 0.95, tempo: 0.9, gestures: { cheer: 'fistPump', win: 'armsUp', hit: 'recoil', select: 'thumbsUp' } },
});
