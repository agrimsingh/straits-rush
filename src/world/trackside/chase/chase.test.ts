import { describe, expect, it } from 'vitest';
import type { Ctx } from '../ctx';
import { fitClear } from './stands';
import { SCAN_PROP, SCAN_ROAD } from '../scan';
import { chaseProps, chaseRoad } from '.';

describe('chase finish', () => {
  it('replaces each section of the kit shaders', () => {
    const road = chaseRoad(SCAN_ROAD);
    // Anchors that lookdev stretch shaders patch.
    for (const a of ['if (fam == 0) {\n  // A coarser second scale', '\nif (fam == 0 || fam == 2) {', 'if (fam == 0 || fam == 2) {\n  // Grit and dust', 'float tile0 = uTile * 0.9;']) expect(road).toContain(a);
    for (const mark of ['chLay(d, t, hw)', 'weathered in', 'fam == 0 && onRoad > 0.5', 'Crisp painted edge line']) expect(road).toContain(mark);
    expect(road).not.toContain('Deck panels');
    expect(road).not.toContain('uMacro');
    expect(road).toContain('} else if (fam == 1) {');
    expect(chaseProps(SCAN_PROP)).toContain('steelC');
  });
});

describe('stand clearance', () => {
  const ctx = { theme: { id: 'night-circuit' } } as unknown as Ctx;
  const fit = (length: number) => ({ s: 0, length, rows: 10, setback: 5 });
  it('prefers the wider gap but keeps the stand when that costs too many seats', () => {
    expect(fitClear(ctx, (gap) => fit(gap ? 50 : 60))!.length).toBe(50);
    expect(fitClear(ctx, (gap) => fit(gap ? 20 : 60))!.length).toBe(60);
    expect(fitClear(ctx, (gap) => (gap ? null : fit(60)))!.length).toBe(60);
  });
});
