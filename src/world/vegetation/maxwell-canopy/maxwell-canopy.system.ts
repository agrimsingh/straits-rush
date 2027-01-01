import { lightCrowns, type CrownLight } from '../../lookdev/photo/chinatown/field.dusk';
import { StreetFit } from '../sm-night/fit';
import { fixSystem } from '../sm-night/system';
import type { Plan } from '../sm-night/types';
import { PLAN, TRACK } from './plan';

export interface MaxwellPlan extends Plan { light?: CrownLight }

/** Hand-fitted trees on Maxwell Road before the MND Complex. `?maxwell-canopy=0` turns them off. */
export default () => fixSystem<MaxwellPlan>({
  name: 'maxwell-canopy', track: TRACK, plan: PLAN,
  make(p, ctx, d, t) {
    const fit = new StreetFit(ctx, d, t, p);
    if (p.light) lightCrowns(p.light);
    return { get stats() { return fit.stats; }, refresh: () => fit.refresh(), dispose() { fit.dispose(); if (p.light) lightCrowns(null); } };
  },
});
