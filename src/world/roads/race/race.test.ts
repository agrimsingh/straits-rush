import { describe, expect, it } from 'vitest';
import { makeMask } from '../../../core/masks';
import { createRuntime, defineTrack, trackOf } from '../../../sim/track';
import minimal from '../../../sim/track/fixtures/minimal.json';
import { buildTrackside } from '../../trackside';
import { City } from '../kit/city';
import { Clearance } from '../kit/clearance';
import type { LayerDef } from '../kit/layer';
import { MeshBuilder, type MeshData } from '../kit/mesh';
import type { RoadData } from '../kit/types';
import { Composer } from '../runtime/compose';
import { clearanceFromMasks } from '../runtime/masks';
import { maskedRibbons } from './cover';
import { coverRibbons, MARGIN, raceRibbons } from './derive';
import { RaceField } from './field';
import { R_HALF, R_LEFT, R_RIGHT, R_S, R_Y, ROW, RaceClearance, type RaceRibbon } from './spec';

const city = new City({ version: 1, release: 't', coverage: { minX: 0, minZ: 0, maxX: 256, maxZ: 256 }, waterY: 1, sources: [],
  terrain: { x0: -64, z0: -64, step: 64, nx: 8, nz: 8, heights: new Array(64).fill(4) },
  land: [{ ring: [-64, -64, -64, 384, 384, 384, 384, -64], holes: [] }], shores: [], water: [], cover: [], buildings: [], nodes: [], edges: [], junctions: [], signals: [], crossings: [], banned: [],
  walks: [], structures: [], features: [], layers: {} } as unknown as RoadData);

/** Straight ribbon heading north along x = 100. */
const ribbon: RaceRibbon = { rows: [200, 150, 100, 50].flatMap((z) => [100, 4, z, -1, 0, 0, 10, 10, 8, 200 - z]) };

const slab = (id: string, ch: string, y: number): LayerDef => ({ id, build: (c) => c.mesh(ch).use(0).poly([50, 20, 50, 230, 150, 230, 150, 20], y) });

function area(m: MeshData | undefined) {
  let a = 0;
  if (!m) return 0;
  const P = m.position;
  for (let i = 0; i < m.index.length; i += 3) {
    const [p, q, r] = [m.index[i] * 3, m.index[i + 1] * 3, m.index[i + 2] * 3];
    a += Math.abs((P[q] - P[p]) * (P[r + 2] - P[p + 2]) - (P[r] - P[p]) * (P[q + 2] - P[p + 2])) / 2;
  }
  return a;
}

describe('race surface', () => {
  it('covers road sections only where trackside paints markings', () => {
    const def = defineTrack(minimal), t = trackOf(def)!, rt = createRuntime(def);
    const kit = buildTrackside(t, { inCity: true, roadOverlay: 'markings', quality: 'low', drawCrowd: false });
    const ribbons = raceRibbons(rt, kit);
    expect(ribbons.length).toBeGreaterThan(0);
    const S = t.data.paths[0].samples;
    for (const { rows } of ribbons) for (let o = 0; o < rows.length; o += ROW) {
      const s = rows[o + R_S] % t.data.length;
      expect(s > 65 && s < 195).toBe(false);
      const q = S.reduce((b, c) => (Math.hypot(c.pos.x - rows[o], c.pos.z - rows[o + 2]) < Math.hypot(b.pos.x - rows[o], b.pos.z - rows[o + 2]) ? c : b));
      expect(rows[o + R_Y]).toBeLessThan(q.pos.y + 0.03);
      expect(rows[o + R_LEFT]).toBeGreaterThanOrEqual(rows[o + R_HALF]);
      expect(rows[o + R_LEFT]).toBeLessThanOrEqual(q.halfWidth + q.shoulderL + MARGIN + 0.5);
    }
    kit.dispose();
    const full = buildTrackside(t, { inCity: true, roadOverlay: 'full', quality: 'low', drawCrowd: false });
    expect(raceRibbons(rt, full)).toEqual([]);
    full.dispose();
    expect(raceRibbons(rt, undefined)).toEqual([]);
  });

  it('cuts city paint and ground out of the ribbon', () => {
    const f = new RaceField([ribbon]), m = new MeshBuilder();
    m.poly([50, 20, 50, 230, 150, 230, 150, 20], 4);
    const cut = f.cut(m.build(), { below: 1, above: 1 });
    expect(area(cut)).toBeCloseTo(100 * 210 - 20 * 150, 1);
    const high = new MeshBuilder();
    high.poly([50, 20, 50, 230, 150, 230, 150, 20], 12);
    const g = high.build();
    expect(f.cut(g, { below: 1, above: 1 })).toBe(g);
  });

  it('filters markings and ground in the composer and leaves furniture alone', () => {
    const layers = [slab('ground', 'ground:flat', 4.1), slab('markings', 'markings:flat', 2), slab('furniture', 'furniture', 4)];
    const out = new Composer(city, new RaceClearance({ race: [ribbon] }), layers).build(0, 0, 0);
    expect(area(out.meshes.get('markings:flat'))).toBeCloseTo(18000, 0);
    expect(area(out.meshes.get('ground:flat'))).toBeCloseTo(18000, 0);
    expect(area(out.meshes.get('furniture'))).toBeCloseTo(21000, 0);
    const top = out.meshes.get('solid:flat')!;
    expect(area(top)).toBeGreaterThan(3000);
    for (let i = 0; i < top.index.length; i += 3) {
      const a = top.index[i] * 3, b = top.index[i + 1] * 3, c = top.index[i + 2] * 3, P = top.position;
      const ny = (P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]);
      if (top.normal[a + 1] > 0.9) expect(ny).toBeGreaterThan(0);
    }
    const plain = new Composer(city, new Clearance(), layers).build(0, 0, 0);
    expect(plain.meshes.has('solid:flat')).toBe(false);
  });

  it('clears beneath resurfaced tarmac without cutting structure or opening holes', () => {
    const def = defineTrack(minimal), t = trackOf(def)!;
    const kit = buildTrackside(t, { inCity: true, roadOverlay: 'full', cutGround: true, quality: 'low', drawCrowd: false });
    const masks = kit.groundCuts.map((c) => makeMask('track:minimal:surface', { ...c, appliesTo: ['cutGround'] }));
    expect(masks.length).toBeGreaterThan(0);
    expect(clearanceFromMasks(masks).zones[0].kinds).toEqual(['edges', 'props', 'walks']);
    const cover = coverRibbons(createRuntime(def), masks, kit);
    expect(cover.length).toBeGreaterThan(0);
    expect(cover.every((r) => r.cover)).toBe(true);
    kit.dispose();

    const layers = [slab('ground', 'ground:flat', 4.2), slab('markings', 'markings:flat', 4), slab('structures', 'solid', 4.1)];
    const out = new Composer(city, new RaceClearance({ race: [{ ...ribbon, cover: true }] }), layers).build(0, 0, 0);
    expect(out.meshes.has('solid:flat')).toBe(false);
    expect(area(out.meshes.get('markings:flat'))).toBeCloseTo(18000, 0);
    for (const ch of ['ground:flat', 'solid']) {
      const g = out.meshes.get(ch)!, f = new RaceField([ribbon]);
      expect(area(g)).toBeCloseTo(21000, 0);
      let low = 0;
      for (let i = 0; i < g.position.length; i += 3) if (f.heightAt(g.position[i], g.position[i + 2], 4) !== null && g.position[i + 1] < 4) low++;
      expect(low).toBeGreaterThan(0);
    }
  });

  it('covers deck stretches that ask for cleared ground', () => {
    const def = defineTrack(minimal), t = trackOf(def)!, rt = createRuntime(def);
    const deck = t.data.paths[0].samples.filter((q) => q.kind === 'deck'), s0 = deck[0].s, s1 = deck[deck.length - 1].s;
    const covered = (asked: boolean) => {
      const kit = buildTrackside(t, { inCity: true, roadOverlay: 'full', cutGround: !asked, quality: 'low', drawCrowd: false, dressing: { styles: { 'event-deck': { surface: 'asphalt', cutGround: asked } } } });
      const masks = kit.groundCuts.map((c) => makeMask('track:minimal:surface', { ...c, appliesTo: ['cutGround'] }));
      let len = 0;
      for (const { rows } of coverRibbons(rt, masks, kit)) for (let i = ROW; i < rows.length; i += ROW) {
        const mid = (rows[i - ROW + R_S] + rows[i + R_S]) / 2;
        if (Math.abs(rows[i]) < 1 && mid > s0 && mid < s1) len += rows[i + R_S] - rows[i - ROW + R_S];
      }
      kit.dispose();
      return len;
    };
    expect(covered(true)).toBeGreaterThan((s1 - s0) * 0.95);
    expect(covered(false)).toBe(0);
  });

  it('follows the route under a cover mask and presses the city beneath it', () => {
    const def = defineTrack(minimal), t = trackOf(def)!, rt = createRuntime(def);
    const path = t.data.paths[0].samples.filter((q) => q.s >= 20 && q.s <= 60 && q.solid).map((q) => [q.pos.x, q.pos.z] as [number, number]);
    const mask = makeMask('lookdev:test', { corridor: { path, halfWidth: 6 }, appliesTo: ['cover'] });
    expect(clearanceFromMasks([mask]).zones[0].kinds).toEqual(['paint']);
    const laid = maskedRibbons(rt, [mask]);
    expect(laid.length).toBeGreaterThan(0);
    const mid = Math.floor(laid[0].rows.length / ROW / 2) * ROW;
    expect(laid[0].rows[mid + R_LEFT]).toBeCloseTo(5.85, 0);
    expect(laid[0].rows[mid + R_RIGHT]).toBeCloseTo(5.85, 0);
    expect(maskedRibbons(rt, [makeMask('lookdev:test', { corridor: { path, halfWidth: 6 }, appliesTo: ['cover'], minY: 500 })])).toEqual([]);

    const layers = [slab('ground', 'ground:flat', 4.2), slab('wear', 'wear:flat', 4), slab('structures', 'solid', 4.1)];
    const out = new Composer(city, new RaceClearance({ race: [ribbon], covered: [{ ...ribbon, cover: true }] }), layers).build(0, 0, 0);
    expect(area(out.meshes.get('wear:flat'))).toBeCloseTo(18000, 0);
    const top = out.meshes.get('solid:flat')!, f = new RaceField([ribbon]);
    let low = 0;
    for (let i = 0; i < top.position.length; i += 3) if (f.heightAt(top.position[i], top.position[i + 2], 4) !== null && top.position[i + 1] < 3.8) low++;
    expect(low).toBeGreaterThan(0);
  });
});
