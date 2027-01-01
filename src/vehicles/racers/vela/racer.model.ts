import { creatureRacer } from '../_creature';

export default creatureRacer('vela', {
  style: { energy: 1, tempo: 1.05, gestures: { select: 'tiltNod', win: 'cackle', hit: 'ruffle', cheer: 'cackle' } },
  portrait: { target: [0, 1.02, 0.02], distance: 1.7 },
  motion: { tailSway: 0.05, tailLift: 0.07, headDip: 0.4 },
});
