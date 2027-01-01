import { defineHuman } from '../_human';
import { reserveKit } from '../_human/reserve';

export default defineHuman(reserveKit('reserve_b', true, { girth: 0.95, muscle: 0.4 }), {
  style: { energy: 1.1, tempo: 1.1, gestures: { cheer: 'pointAhead', win: 'bothFistsUp', hit: 'duck', select: 'wave', lose: 'headInHand' } },
});
