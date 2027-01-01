import type { EntityVisual } from '../../core/world-types';
import { isPhone } from '../../phone/mode';
import { ITEMS } from '../core/catalog';
import { ITEM_KIND } from '../core/items';
import { placeholder } from './session';

/** Live items are drawn from itemFeed by items.system; suppress engine placeholders. */
const ids = new Set<string>([...Object.keys(ITEM_KIND), ...ITEMS.flatMap((i) => [i.id, ...(i.variants ?? []).map((v) => v.id)])]);
// On phones the kart system also draws the echo and chase karts.
if (isPhone()) { ids.add('echo'); ids.add('errandTarget'); }
const vis: EntityVisual = { types: [...ids], create: () => placeholder(), dispose() {} };
export default vis;
