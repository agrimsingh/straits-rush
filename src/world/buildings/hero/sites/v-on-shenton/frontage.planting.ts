// Trees in the planters along the Shenton Way frontage of V on Shenton, drawn by the vegetation system.
import { at, FLOOR, GY, POT_H, POTS } from './frontage';

const plants = POTS.map((p, i) => {
  const [x, z] = at(p.u, p.v);
  return { species: p.species, position: [x, GY + FLOOR + POT_H - 0.05, z], height: p.h, crown: p.crown, variant: i & 1 };
});

export default { plants };
