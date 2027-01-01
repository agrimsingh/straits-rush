import type { Building } from '../../../buildings/core/types';
import { conrad } from './conrad';
import { Kit } from './kit';
import { millenia } from './millenia';
import { panPacific } from './panpacific';

export function build(lod: 0 | 1 | 2, b: Building[]): Kit {
  const k = new Kit(lod, b[0].groundY), n: number[] = [];
  const step = (fn: () => void) => { const t = k.m.tris; fn(); n.push(k.m.tris - t); };
  step(() => panPacific(k)); step(() => millenia(k, b[1])); step(() => conrad(k, b[2]));
  console.log(`LOD${lod} pan pacific ${n[0]}, millenia walk ${n[1]}, conrad ${n[2]}`);
  return k;
}
