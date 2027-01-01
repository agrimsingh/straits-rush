import type { PhonePart } from '../core/part';
import { RACE_SKIPS } from './skip';

export default { skipWorld: Object.keys(RACE_SKIPS) } satisfies PhonePart;
