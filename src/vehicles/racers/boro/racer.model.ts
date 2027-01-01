import { creatureRacer } from '../_creature';

export default creatureRacer('boro', {
  style: { energy: 0.85, tempo: 0.9, headTurn: 0.7, gestures: { select: 'slowNod', win: 'shyPeek', hit: 'curl', cheer: 'smallFistPump' } },
  portrait: { target: [0, 0.92, 0.03], distance: 1.6 },
  motion: {
    tailSway: 0.045, tailLift: 0.05, headDip: 0.45, torsoBend: 0.6, armOut: 0.07, armRise: 0.1,
    // Soft huffs: after the nod, and while peeking out on a win.
    chirps: {
      select: { at: 2.2, count: 2, each: 0.35, amount: 0.7, every: 3.6 },
      win: { at: 3.1, count: 3, each: 0.36, amount: 0.9, every: 5 },
      cheer: { at: 0.5, count: 2, each: 0.35 },
    },
  },
});
