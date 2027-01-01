import { heroMika } from '../../hero/heromika2/racer';

export default heroMika({
  style: { energy: 1.0, tempo: 1.0, headTurn: 0.8 },
  portrait: { target: [0, 1.0, 0.08], distance: 1.3 },
  motion: { tailSway: 0.05, tailLift: 0.06 },
});
