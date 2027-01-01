import type { FleetPart } from '../sim/shared';
import { prepareFleet } from './load';
import { Fleet } from './renderer';

const part: FleetPart = {
  prepare() { prepareFleet(); },
  async create(ctx, root) {
    const f = new Fleet(ctx, root);
    await f.build();
    return f;
  },
};
export default part;
