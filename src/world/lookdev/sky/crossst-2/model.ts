import { Kit } from './kit';
import { rhb } from './rhb';
import { tpi } from './tpi';

export function build(lod: 0 | 1 | 2, ground = 4): Kit {
  const k = new Kit(lod, ground);
  rhb(k); const a = k.m.tris; tpi(k);
  console.log(`LOD${lod} rhb ${a}, tpi ${k.m.tris - a}`);
  return k;
}
