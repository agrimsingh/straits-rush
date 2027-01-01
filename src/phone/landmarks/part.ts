import type { PhonePart } from '../core/part';
import { provideLandmarks } from './service';

export default { setup(ctx) { provideLandmarks(ctx); } } satisfies PhonePart;
