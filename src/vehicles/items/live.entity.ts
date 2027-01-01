import type { EntityVisual } from '../../core/world-types';
import { ITEMS } from '../core/catalog';
import { ITEM_KIND } from '../core/items';
import { placeholder } from './session';

/** Live items are drawn from itemFeed by items.system; suppress engine placeholders. */
const ids = new Set<string>([...Object.keys(ITEM_KIND), ...ITEMS.flatMap((i) => [i.id, ...(i.variants ?? []).map((v) => v.id)])]);
const vis: EntityVisual = { types: [...ids], create: () => placeholder(), dispose() {} };
export default vis;
