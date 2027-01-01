import { defineBuild } from '../_kit/kit';
import { core, gapCanopies, upper } from './body';
import { disc } from './disc';
import { ground } from './ground';
import { PORCH_END, PORCH_SIDE } from './plan';
import { entrance, podium } from './podium';

export default defineBuild({
  build(b) {
    ground(b);
    podium(b);
    core(b, (m, hw) => entrance(b, m, hw, hw > 7 ? PORCH_END : PORCH_SIDE));
    gapCanopies(b);
    upper(b);
    disc(b);
  },
});
