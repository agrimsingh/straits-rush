// Pool podium and east terrace.
import type { MeshBuilder } from '../../_kit/kit';
import { mats } from './mats';
import type { C } from './model';
import { podium } from './podium';
import { rich, richer } from './rich';
import { terrace } from './terrace';

export function grounds(b: MeshBuilder) {
  const c: C = { b, m: mats(b.lod), near: b.near, lod: b.lod };
  terrace(c);
  podium(c);
  // Optional, so this folder still builds on a kit without quality tiers.
  const k = b as { detail?: (tier: 'high' | 'ultra', fn: (d: MeshBuilder) => void) => unknown };
  k.detail?.('high', (d) => rich({ ...c, b: d }));
  k.detail?.('ultra', (d) => richer({ ...c, b: d }));
}
