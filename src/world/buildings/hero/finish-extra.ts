// Moves the `finish` settings kept beside the slot table into the copy of the table the shader reads.
import { SLOT_TEXELS } from './format';
import { EXTRA_STRIDE } from './reflections';
import type { HeroFinishExtra } from './reflections';

const F = SLOT_TEXELS * 4;

/** Appends one descriptor per combined surface. Only needed when `extra.surf` is present. */
export function extraTable(table: Float32Array, extra: HeroFinishExtra | undefined) {
  const n = (extra?.surf?.length ?? 0) / EXTRA_STRIDE;
  if (!n) return { table, base: 0 };
  const base = table.length / F, out = new Float32Array(table.length + n * F);
  out.set(table);
  return { table: out, base };
}

/**
 * Writes into the shader's copy, so the stock material never sees these values.
 * Windows: `see` above the bar count in float 17. Clear glass: transmission colour in float 14.
 * Other surfaces: 1 + the descriptor's slot in float 16.
 */
export function applyExtra(a: Float32Array, extra: HeroFinishExtra, base: number) {
  const { see = [], transmit = [], surf = [] } = extra;
  for (let i = 0; i < see.length; i += 2) a[see[i] * F + 17] += 1024 * (1 + Math.round(Math.min(4, Math.max(0, see[i + 1])) * 50));
  for (let i = 0; i < transmit.length; i += 2) a[transmit[i] * F + 14] = Math.max(1, transmit[i + 1]);
  for (let i = 0; i < surf.length; i += EXTRA_STRIDE) {
    const d = base + i / EXTRA_STRIDE;
    a.set(surf.slice(i + 1, i + EXTRA_STRIDE), d * F);
    a[surf[i] * F + 16] = d + 1;
  }
}

/** Whether any combined surface is a modelled mullion. */
export function extraGrid(extra: HeroFinishExtra | undefined) {
  const s = extra?.surf ?? [];
  for (let i = 0; i < s.length; i += EXTRA_STRIDE) if (s[i + 4] % 8 === 1) return true;
  return false;
}

/** The clear-glass triangles that carry a transmission colour. */
export function transmitIndices(idx: ArrayLike<number>, misc: ArrayLike<number>, extra: HeroFinishExtra) {
  const on = new Set<number>(), t = extra.transmit ?? [], out: number[] = [];
  for (let i = 0; i < t.length; i += 2) on.add(t[i]);
  for (let i = 0; i < idx.length; i += 3) if (on.has(misc[idx[i] * 4])) out.push(idx[i], idx[i + 1], idx[i + 2]);
  return Uint32Array.from(out);
}
