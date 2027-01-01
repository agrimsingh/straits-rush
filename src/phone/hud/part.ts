import type { PhonePart } from '../core/part';
import { install } from './install';

export default { before: install } satisfies PhonePart;
