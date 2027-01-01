import type { StepHooks } from '../../sim';
import { registerMode } from '../race';
import { knockoutMode } from './mode';

registerMode('knockout', knockoutMode);

// Registration is the whole job; the race hook runs the mode.
const hook: StepHooks = { id: 'knockout', enabled: () => false };
export default hook;
