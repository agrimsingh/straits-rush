import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SLICE_AREA, TILE_SIZE, toX, toZ } from '../../../core/geo';
import { headingAlong } from '../core/api';
import { SPECIES, SPECIES_IDS, isSpecies, type SpeciesId } from '../core/catalog';
import {
  COVER, FLAG_MEDIAN, FLAG_SURVEYED, coverAt, decodeGround, decodePlants, encodeGround, encodePlants, groundYAt,
  type PlantInstance,
} from '../core/placement';
import canopy from './canopy.json';
import corridor from './corridor.json';
import fx from './fixture/fixture.json';
import fullerton from './layouts/fullerton.json';
import overrides from './overrides.json';
import routes from './routes.json';
import rules from './rules.json';
import speciesMap from './species-map.json';
import verges from './verges.json';

const buf = (b: Uint8Array): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const read = (p: string) => buf(readFileSync(p));
const FIXTURE = join(__dirname, 'fixture');
const BAKED = join(__dirname, '../../../../public/__cursor/assets/vegetation/placement');
// The geo coverage the bake fills (BAKE_AREA in tools/common.py).
const BAKE_AREA = { minX: -2560, minZ: -2048, maxX: 2304, maxZ: 2560 };
const tail = (b: ArrayBuffer) => new Uint8Array(b, 8 + ((new DataView(b).getUint32(4, true) + 3) & ~3));

function checkSane(dir: string) {
  const plants = decodePlants(read(join(dir, 'plants.bin')));
  const ground = decodeGround(read(join(dir, 'ground.bin')));
  for (const s of plants.header.species) expect(isSpecies(s), s).toBe(true);
  let bad = 0, n = 0;
  for (const t of plants.tiles) {
    for (let i = 0; i < t.count; i++) {
      const ok = t.x[i] >= BAKE_AREA.minX - 0.1 && t.x[i] <= BAKE_AREA.maxX + 0.1 && t.z[i] >= BAKE_AREA.minZ - 0.1 && t.z[i] <= BAKE_AREA.maxZ + 0.1
        && (i === 0 || t.rank[i] >= t.rank[i - 1]) && t.scale[i] > 0.3 && t.scale[i] < 2
        && t.variant[i] < SPECIES[SPECIES_IDS[t.species[i]]].variants
        && Math.abs(groundYAt(ground, t.x[i], t.z[i]) - t.y[i]) < 4;
      if (!ok) bad++;
      n++;
    }
  }
  expect(bad).toBe(0);
  return { plants, ground, n };
}

describe('baked vegetation placement', () => {
  it('shares frame and catalog with the game', () => {
    expect(fx.origin[0]).toBeCloseTo(toX(103.86), 6);
    expect(fx.origin[1]).toBeCloseTo(toZ(1.29), 6);
    expect(fx.slice).toEqual([SLICE_AREA.minX, SLICE_AREA.minZ, SLICE_AREA.maxX, SLICE_AREA.maxZ]);
    for (const [id, v] of Object.entries(fx.catalog)) {
      const s = SPECIES[id as SpeciesId];
      expect(v, id).toEqual([s.height, s.crown, s.length, s.variants]);
    }
  });

  it('encodes like core/placement.ts', () => {
    const py = buf(Buffer.from(fx.samplePlants, 'hex'));
    const { header, tiles } = decodePlants(py);
    expect(header.source).toBe('fixture');
    expect(tiles[0].count + tiles[1].count).toBe(3);
    expect(fx.sample[0].heading).toBeCloseTo(headingAlong(0.6, 0.8), 9);
    const sameOrder = header.tiles.flatMap(([tx, tz]) => fx.sample.filter((p) => Math.floor(p.x / TILE_SIZE) === tx && Math.floor(p.z / TILE_SIZE) === tz));
    const ts = buf(encodePlants(sameOrder as PlantInstance[], 'fixture'));
    expect(decodePlants(ts).header.tiles).toEqual(header.tiles);
    if (header.species.join() === SPECIES_IDS.join()) expect(Array.from(tail(py))).toEqual(Array.from(tail(ts)));

    const g = buf(Buffer.from(fx.sampleGround, 'hex'));
    const tg = encodeGround(3, 2, [{ tx: -2, tz: 3, cells: new Uint8Array(fx.ground.cells), heights: Int16Array.from(fx.ground.heights, (h) => Math.round(h * 50)) }]);
    expect(Array.from(new Uint8Array(g))).toEqual(Array.from(tg));
  });

  it('bakes a synthetic city clear of obstacles', () => {
    const { plants, ground, n } = checkSane(FIXTURE);
    expect(n).toBe(fx.count);
    expect(ground.tiles.size).toBe(fx.tiles);
    let trees = 0, flags = 0, beds = 0;
    for (const t of plants.tiles) {
      for (let i = 0; i < t.count; i++) {
        const x = t.x[i], z = t.z[i], s = SPECIES[SPECIES_IDS[t.species[i]]];
        flags |= t.flags[i];
        for (const [x0, z0, x1, z1] of fx.blocked) expect(x > x0 && x < x1 && z > z0 && z < z1).toBe(false);
        if (s.kind === 'tree' || s.kind === 'palm') trees++;
        if (s.kind === 'segment' && (z < 115 || z > 141)) {
          // Roads run along x between z 115 and 141, so a bed's front (-Z) faces them.
          const frontZ = -Math.cos(t.heading[i]);
          expect(Math.sign(frontZ)).toBe(z < 115 ? 1 : -1);
          beds++;
        }
      }
    }
    expect(trees).toBeGreaterThan(10);
    expect(beds).toBeGreaterThan(10);
    expect(flags & (FLAG_SURVEYED | FLAG_MEDIAN)).toBe(FLAG_SURVEYED | FLAG_MEDIAN);
    expect(coverAt(ground, -100, 210) >> 4).not.toBe(COVER.none);
    expect(coverAt(ground, -100, 100) >> 4).toBe(COVER.none); // outside every green polygon
  });

  it('only names catalog species in its rules', () => {
    const check = (ids: Iterable<string>) => { for (const id of ids) if (id !== '_doc') expect(isSpecies(id), id).toBe(true); };
    check(Object.keys(rules.species));
    check(rules.tightSubstitutes);
    for (const m of Object.values(rules.mixes)) check(Object.keys(m));
    for (const m of [speciesMap.species, speciesMap.genus, speciesMap.common, speciesMap.leafType, speciesMap.geoKind]) check(Object.values(m));
    for (const r of Object.values(rules.roads) as { mix?: Record<string, number> | string; bed?: string }[]) {
      if (r.mix && typeof r.mix === 'object') check(Object.keys(r.mix));
      if (r.bed) check([r.bed]);
    }
  });

  it('only names catalog species and known stretches in the corridor plan', () => {
    const beds = corridor.beds as Record<string, { mix: Record<string, number> }>;
    const mixes = new Set(['mix', 'tight', 'accent', 'forms', 'lone']);
    const walk = (v: unknown, key = '') => {
      if (key === 'lone' && typeof v === 'string') { expect(Object.keys(verges.mixes)).toContain(v); return; }
      if (Array.isArray(v)) { v.forEach((q) => walk(q, key)); return; }
      if (typeof v === 'string' && (key === 'beds' || key === 'medianBeds')) expect(isSpecies(v) || v in beds, v).toBe(true);
      if (!v || typeof v !== 'object') return;
      if (mixes.has(key)) { for (const id of Object.keys(v)) expect(isSpecies(id), id).toBe(true); return; }
      for (const [k, q] of Object.entries(v)) walk(q, k);
    };
    walk(corridor);
    const ids = corridor.stretches.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of corridor.palms) expect(ids).toContain(p.stretch);
    for (const s of corridor.strips) for (const l of s.layers) walk(l[1], 'mix');
    for (const o of corridor.open) { expect(o.h[0]).toBeLessThan(o.h[1]); expect(o.w[0]).toBeLessThan(o.w[1]); }
    for (const m of Object.values(rules.bedVariants.lone)) walk(m, 'mix');
  });

  it('applies hand overrides and names only known species in them', () => {
    const { plants } = checkSane(FIXTURE);
    let palm = 0, moved = 0;
    for (const t of plants.tiles) for (let i = 0; i < t.count; i++) {
      if (SPECIES_IDS[t.species[i]] === 'royal-palm' && Math.hypot(t.x[i] + 228, t.z[i] - 192) < 0.1) palm++;
      if (t.flags[i] & FLAG_SURVEYED && Math.hypot(t.x[i] + 196, t.z[i] - 225) < 0.1) moved++;
    }
    expect([palm, moved]).toEqual([1, 1]);
    const zones = overrides.zones as { id: string; op: string; mix?: Record<string, number> }[];
    expect(new Set(zones.map((z) => z.id)).size).toBe(zones.length);
    for (const z of zones) {
      expect(['remove', 'move', 'resize', 'add', 'plant']).toContain(z.op);
      for (const id of Object.keys(z.mix ?? {})) expect(isSpecies(id), id).toBe(true);
    }
    // Boat Quay: trees stand on the river side of the walkway, leaving the paving by the shophouses clear.
    // Beside 60-67 they stand at the walkway's edge, in front of the dining terraces.
    const strip = (id: string) => (overrides.zones as { id: string; points?: number[][] }[]).find((z) => z.id === id)!.points!;
    for (const [x, z] of strip('boat-quay-strip-trees')) expect(x, `${x},${z}`).toBeLessThan(-396.5);
    for (const [x, z] of strip('boat-quay-south-trees')) expect(x > -406.5 && x < -404, `${x},${z}`).toBe(true);
    // Only corrections lookdev asked for reach into an owned stretch, and only after the canopy pass.
    const asked = (overrides.zones as { id: string; op: string; late?: unknown; stretch?: string; variants?: number[]; mix?: Record<string, number> }[]);
    for (const z of asked) {
      if (z.stretch !== undefined) {
        expect(['esplanade', 'causeway', 'raffles'], z.id).toContain(z.stretch);
        expect(canopy.owned.map((o) => o.id), z.id).toContain(z.stretch);
        expect(z.late, z.id).toBe('canopy');
      }
      if (z.op === 'add') for (const id of Object.keys(z.mix ?? {})) for (const v of z.variants ?? []) expect(v, z.id).toBeLessThan(SPECIES[id as SpeciesId].variants);
    }
    for (const v of overrides.sightlines.views) expect(Object.keys(overrides.sightlines.landmarks)).toContain(v.to);
    for (const id of Object.keys(corridor.calmBeds)) expect(corridor.stretches.map((s) => s.id)).toContain(id);
  });

  it('plans every race route with ordinary catalog species', () => {
    const ordinary = (id: string) => { expect(isSpecies(id), id).toBe(true); expect(id.startsWith('hero-'), id).toBe(false); };
    const walk = (v: unknown, key = '') => {
      if (key === 'lone' && typeof v === 'string') { expect(Object.keys(verges.mixes)).toContain(v); return; }
      if (Array.isArray(v)) { v.forEach((q) => walk(q, key)); return; }
      if (typeof v === 'string' && key === 'beds' && !(v in routes.beds)) ordinary(v);
      if (!v || typeof v !== 'object') return;
      if (['mix', 'tight', 'forms'].includes(key)) { Object.keys(v).forEach(ordinary); return; }
      for (const [k, q] of Object.entries(v)) walk(q, k);
    };
    walk(routes);
    for (const z of overrides.zones as { mix?: Record<string, number> }[]) Object.keys(z.mix ?? {}).forEach(ordinary);
    const styles = Object.keys(routes.styles);
    expect(styles).toContain('default'); // routes without an authored stretch
    for (const s of Object.values(routes.trackDefault)) expect(styles).toContain(s);
    const ids = routes.stretches.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of routes.stretches) { expect(styles, s.id).toContain(s.style); expect(s.line.length, s.id).toBeGreaterThan(1); }
    expect([...new Set(routes.stretches.map((s) => s.track))].sort()).toEqual(['chinatown-sprint', 'marina-night', 'river-run', 'skyline-glide', 'supertree-loop']);
  });

  it('fills verges with ordinary catalog species', () => {
    const ordinary = (id: string) => { expect(isSpecies(id), id).toBe(true); expect(id.startsWith('hero-'), id).toBe(false); };
    const walk = (v: unknown, key = '') => {
      if (key === 'layers') { for (const [id] of v as [string, number, number?][]) if (!(id in verges.mixes)) ordinary(id); return; }
      if (key === 'lone' && typeof v === 'string') { expect(Object.keys(verges.mixes)).toContain(v); return; }
      if (Array.isArray(v)) { v.forEach((q) => walk(q, key)); return; }
      if (!v || typeof v !== 'object') return;
      if (['mix', 'tight', 'forms'].includes(key)) { Object.keys(v).forEach(ordinary); return; }
      for (const [k, q] of Object.entries(v)) walk(q, k);
    };
    walk(verges);
    Object.keys(verges.favour).forEach(ordinary);
    for (const [id, m] of Object.entries(verges.lone)) { ordinary(id); expect(Object.keys(verges.mixes)).toContain(m); }
    for (const s of Object.values(verges.tracks)) expect(Object.keys(verges.styles)).toContain(s);
    expect(verges.infill.rank).toBe(3); // medium never draws rank 3
    for (const m of verges.infill.except) expect(Object.keys(verges.mixes)).toContain(m);
    // Drifts rise from the front edge back, and the deepest layer of each graded look is for high and ultra.
    const mixes = verges.mixes as unknown as Record<string, { h?: number[] }>;
    const looks = verges.looks as unknown as Record<string, { layers?: (string | number)[][] }>;
    for (const id of ['lowbed', 'garden']) {
      const layers = looks[id].layers!;
      const top = layers.map(([m]) => mixes[m as string].h![1]);
      expect(top, id).toEqual([...top].sort((a, b) => a - b));
      expect(layers[layers.length - 1][2], id).toBe(3);
    }
  });

  it('bases the verge fill on photos of each street', () => {
    type Side = { look?: string[] };
    const streets = verges.streets as unknown as { id: string; track: string; refs: string[]; seen: string; estimated?: string; left: Side; right: Side; line: number[][] }[];
    expect(new Set(streets.map((s) => s.id)).size).toBe(streets.length);
    expect(streets.length).toBeGreaterThan(0);
    // Fill goes only where a photo shows it.
    expect(Object.keys(verges)).not.toContain('areas');
    for (const s of streets) {
      expect(s.refs.length, s.id).toBeGreaterThan(0);
      expect(s.seen.length, s.id).toBeGreaterThan(0);
      expect(s.estimated, s.id).toBeUndefined();
      expect(routes.stretches.map((q) => q.track), s.id).toContain(s.track);
      expect(s.line.length, s.id).toBeGreaterThan(1);
      for (const l of [...(s.left.look ?? []), ...(s.right.look ?? [])]) expect(Object.keys(verges.looks), s.id).toContain(l);
    }
  });

  it('fits canopy from published or photographed species outside lookdev stretches', () => {
    type Side = { species?: Record<string, number[]>; verge?: string; grown?: { id: string; span: number[]; spacing: number; tall: number; ratio: number; variant: number } };
    type Stretch = Side & { id: string; track: string; s?: number[]; source?: string; url?: string; refs: string[]; seen: string; left?: Side; right?: Side; median?: Side; line: number[][] };
    const stretches = canopy.stretches as unknown as Stretch[], edges = canopy.edges as unknown as Stretch[];
    const all = [...stretches, ...edges];
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    const genus = speciesMap.genus as Record<string, string>, standIn = canopy.standIn as unknown as Record<string, string | (string | [string, number])[]>;
    for (const [name, q] of Object.entries(standIn)) {
      // The last choice must exist, so a species still being grown falls back to a stand-in.
      const ids = (typeof q === 'string' ? [q] : q).map((c) => (typeof c === 'string' ? c : c[0]));
      const id = ids[ids.length - 1];
      expect(isSpecies(id) && SPECIES[id as SpeciesId].family === 'canopy', name).toBe(true);
    }
    for (const [id, g] of Object.entries(canopy.grown)) {
      expect(Object.values(standIn).some((q) => typeof q !== 'string' && q.includes(id)), id).toBe(true);
      expect(g.scale[0] >= 0.8 && g.scale[1] <= 1.4 && g.spread[0] < g.spread[1], id).toBe(true);
    }
    for (const m of Object.values(canopy.beds)) for (const id of Object.keys(m.mix)) expect(isSpecies(id), id).toBe(true);
    for (const v of Object.values(canopy.verges)) for (const [id] of v.layers) expect(isSpecies(id as string) || (id as string) in canopy.beds, String(id)).toBe(true);
    const segDist = ([x, z]: number[], [ax, az]: number[], [bx, bz]: number[]) => {
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - ax - t * dx, z - az - t * dz);
    };
    const owned = (p: number[]) => canopy.owned.some((o) => o.line.slice(1).some((q, i) => segDist(p, o.line[i], q) < o.halfWidth));
    for (const s of all) {
      expect(s.refs.length, s.id).toBeGreaterThan(0);
      expect(s.seen.length, s.id).toBeGreaterThan(0);
      expect(routes.stretches.map((q) => q.track), s.id).toContain(s.track);
      expect(s.line.filter(owned).length, s.id).toBeLessThan(s.line.length / 2);
      for (const side of [s, s.left ?? {}, s.right ?? {}, s.median ?? {}]) {
        if (side.verge) expect(Object.keys(canopy.verges), s.id).toContain(side.verge);
        if (side.grown) {
          // A recorded row keeps to its stretch and to the sizes its grown model allows.
          const g = side.grown, lim = (canopy.grown as Record<string, { scale: number[]; spread: number[] }>)[g.id], sp = SPECIES[g.id as SpeciesId];
          expect(lim, s.id).toBeDefined();
          expect(g.span[0] >= s.s![0] && g.span[1] <= s.s![1] && g.span[0] < g.span[1] && g.spacing >= 5, s.id).toBe(true);
          const sc = g.tall / sp.height, spread = (g.ratio * sp.height) / sp.crown;
          expect(sc >= lim.scale[0] && sc <= lim.scale[1] && spread >= lim.spread[0] && spread <= lim.spread[1], s.id).toBe(true);
          expect([0, 1]).toContain(g.variant);
        }
        for (const [name, [w, h]] of Object.entries(side.species ?? {})) {
          const n = name.toLowerCase();
          expect(isSpecies(name) || n in standIn || n in speciesMap.species || n.split(' ')[0] in genus, name).toBe(true);
          expect(w > 0 && h > 6 && h < 30, name).toBe(true);
        }
      }
    }
    expect(Math.min(...canopy.race.crowd, canopy.race.gate, canopy.race.corner)).toBeGreaterThan(0);
    // New trees stay where the chase camera sees them.
    expect(canopy.seen).toBeLessThanOrEqual(20);
    for (const v of Object.values(canopy.verges) as { accents?: { mix: Record<string, number> } }[]) for (const id of Object.keys(v.accents?.mix ?? {})) expect(isSpecies(id), id).toBe(true);
    for (const s of stretches) {
      expect(['survey', 'published', 'photo', 'guide'], s.id).toContain(s.source);
      if (s.source === 'survey' || s.source === 'published') expect(s.url, s.id).toMatch(/^https:/);
      expect(s.species ?? s.left?.species ?? s.right?.species ?? s.median?.species, s.id).toBeDefined();
    }
  });

  it('ships the reviewed generated planting', () => {
    const base = readFileSync(join(__dirname, 'base.npz'));
    expect(base.subarray(0, 2).toString()).toBe('PK');
    expect(base.length).toBeLessThan(2e6);
  });

  it('keeps the Fullerton layout inside its limits', () => {
    const plants = fullerton.plants as { id: string; species: string; x: number; z: number; height: number; crown: number; variant?: number }[];
    const runs = fullerton.runs as { id: string; species: string; line: number[][]; height: number; depth?: number; variants?: number[] }[];
    const ids = [...plants, ...runs].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const inZone = (x: number, z: number) => {
      let hit = false;
      fullerton.zone.forEach(([ax, az], i) => {
        const [bx, bz] = fullerton.zone[(i + 1) % fullerton.zone.length];
        if ((az > z) !== (bz > z) && x < ax + ((bx - ax) * (z - az)) / (bz - az)) hit = !hit;
      });
      return hit;
    };
    for (const p of plants) {
      const s = SPECIES[p.species as SpeciesId];
      expect(s, p.id).toBeDefined();
      expect(inZone(p.x, p.z), p.id).toBe(true);
      expect(p.height / s.height, p.id).toBeGreaterThanOrEqual(0.4);
      expect(p.height / s.height, p.id).toBeLessThanOrEqual(1.9);
      if (p.variant !== undefined) expect(p.variant, p.id).toBeLessThan(s.variants);
      for (const [cx, cz] of fullerton.cameras) expect(Math.hypot(cx - p.x, cz - p.z), p.id).toBeGreaterThan(4);
    }
    for (const r of runs) {
      const s = SPECIES[r.species as SpeciesId];
      expect(s, r.id).toBeDefined();
      for (const v of r.variants ?? []) expect(v, r.id).toBeLessThan(s.variants);
      if (r.species === 'hero-hedge') expect(r.variants, r.id).toHaveLength(1);
      if (r.species === 'hero-bed') expect(r.height / s.height, r.id).toBeLessThanOrEqual(1.3001);
      for (const [x, z] of r.line) expect(inZone(x, z), r.id).toBe(true);
    }
    // The beds roads hands over are planted here: the northern median, the forecourt row and east-verge-6.
    const within = (x0: number, x1: number, z0: number, z1: number) => ([x, z]: number[]) => x > x0 && x < x1 && z > z0 && z < z1;
    expect(plants.some((p) => within(55, 66, -300, -276)([p.x, p.z]))).toBe(true);
    expect(plants.filter((p) => within(10, 32, -282, -245)([p.x, p.z])).length).toBeGreaterThan(4);
    expect(runs.some((r) => r.line.some(within(102, 111, -384, -355)))).toBe(true);
    // Slim trees stand in the kerb bed along the drum of 21 Collyer Quay.
    expect(plants.filter((p) => within(-3, 7, -246, -229)([p.x, p.z]) && p.crown < p.height / 2).length).toBeGreaterThan(1);
    // Palms line the front of Maybank Tower.
    expect(plants.filter((p) => within(-52, -30, -350, -305)([p.x, p.z]) && p.species.endsWith('palm')).length).toBeGreaterThan(6);
    expect(runs.some((r) => r.line.some(within(-52, -29, -347, -306)))).toBe(true);
    // A tall tree stands in the kerb bed left of the Clifford Square view, north of the hotel's tree clearance.
    expect(plants.some((p) => within(33, 37, -190, -183)([p.x, p.z]) && p.height > 14)).toBe(true);
    // Clifford Square's kerb bed is planted here
    expect(runs.some((r) => r.line.some(([x, z]) => x > 20 && x < 45 && z > -200 && z < -155))).toBe(true);
  });

  it.skipIf(!existsSync(join(BAKED, 'plants.bin')))('decodes the full bake when present', () => {
    const size = readFileSync(join(BAKED, 'plants.bin')).length + readFileSync(join(BAKED, 'ground.bin')).length;
    const { plants, n } = checkSane(BAKED);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(rules.budget.maxPlants);
    expect(size).toBeLessThan(8e6);
    // hero-* ids belong to the Fullerton layout alone
    const xs = fullerton.zone.map((p) => p[0]), zs = fullerton.zone.map((p) => p[1]);
    let stray = 0;
    for (const t of plants.tiles) for (let i = 0; i < t.count; i++) {
      if (SPECIES_IDS[t.species[i]].startsWith('hero-') && (t.x[i] < Math.min(...xs) || t.x[i] > Math.max(...xs) || t.z[i] < Math.min(...zs) || t.z[i] > Math.max(...zs))) stray++;
    }
    expect(stray).toBe(0);
  });
});
