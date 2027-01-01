import type { BuildCtx } from '../../core/kit';
import type { Building, Part } from '../../core/types';
import { M } from './fitted';
import { cathedral, isCathedral } from './cathedral';
import { chambers, isChambers } from './chambers';
import { clan, isClan } from './clan';
import { cinema, isCinema } from './fairfield';
import { gatehouse, isGatehouse } from './gatehouse';
import { isMission, mission } from './mission';
import { isStation, station } from './station';
import { isSuites, suites } from './suites';

/** Whether a hand-fitted hall replaces the generic massing of this part. */
export const isFitted = (b: Building, part: Part) => isCinema(part) || isStation(part) || isMission(part) || isCathedral(b, part) || isChambers(part) || isSuites(part) || isClan(part) || isGatehouse(b, part);

export function fittedHall(ctx: BuildCtx, part: Part, front: number) {
  const h = part.p.x.hall;
  if (h === 'cinema') cinema(ctx, part, front);
  else if (h === 'station') station(ctx, part, front);
  else if (h === 'mission') mission(ctx, part, front);
  else if (h === 'chambers') chambers(ctx, part, front);
  else if (h === 'suites') suites(ctx, part, front);
  else if (h === 'clan') clan(ctx, part, front);
  else if (h === 'gatehouse') gatehouse(ctx, part, front);
  else cathedral(ctx, part);
  M.finish(ctx);
}
