import type { PhonePart } from '../core/part';
import { installMenuStyle } from './style';

/** The menus keep their screens; their art, caches and teardown are swapped in through src/phone/menus. */
export default {
  before() { installMenuStyle(); },
} satisfies PhonePart;
